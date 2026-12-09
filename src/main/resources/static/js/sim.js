/**
 * 地形与车辆物理。这个文件不碰 DOM，可以在浏览器里跑，也可以用 node 做无头回归测试。
 *
 * 浏览器： <script src="lib/planck.min.js"></script> 之后 HillSim 会自动挂到 window
 * node：   const createSim = require('./sim.js'); const sim = createSim(planck);
 *
 * 手感相关的数字都集中在 TUNING 里，改那几个值就能调整整车表现。
 */
(function (root, factory) {
    if (typeof module === 'object' && module.exports) {
        module.exports = factory;
    } else {
        root.HillSim = factory(root.planck);
    }
})(typeof self !== 'undefined' ? self : this, function (planck) {
    'use strict';

    const MAP_LENGTH = 4000;        // 地图总长度（米），一局基本跑不完，靠油耗和翻车结束
    const SAMPLE_STEP = 1.0;        // 地形采样间隔
    const TERRAIN_CHUNK = 80;       // 地形分段数量：每一段单独一个 Chain，broadphase 才不会退化
    const START_FLAT = 32;          // 出发后这段距离保持平坦
    const SPAWN_X = 8;
    const WHEEL_RADIUS = 0.36;
    const FUEL_CAPACITY = 45;

    /**
     * 手感调参表。改这里，不用动逻辑。
     */
    const TUNING = {
        terrainAmplitude: 1.7,      // 地形起伏基准（越小越平缓，直接决定"颠不颠"）
        torqueFactor: 8.5,          // 电机最大扭矩 = 车辆基础扭矩 × 系数（越大起步越猛）
        idleMotorFactor: 0.06,      // 松油门时的拖拽力（模拟滚阻）
        suspensionHzBase: 2.0,      // 悬挂频率基准（越小越软）
        suspensionHzPerLevel: 0.85,
        suspensionDamping: 0.58,    // 悬挂阻尼，越大越不容易弹
        chassisAngularDamping: 0.12,
        airSpinRate: 2.4,           // 空中按键时目标自转角速度（rad/s，约 137°/s）
        airAngularAccel: 18,        // 空中姿态调整的角加速度（越大越跟手）
        airGrace: 0.22,             // 四轮离地超过这个时间才算腾空，小颠簸不触发空中控制
        flipAngle: 2.2,             // 车身翻过来超过这个角度
        flipTime: 1.5               // 且持续这么久，判定翻车
    };

    /** 每辆车的轮距。要跟 assets.js 里的 wheelSpan 保持一致，否则轮子会对不上轮拱。 */
    const VEHICLE_GEOMETRY = {
        jeep: { wheelbase: 1.84 },
        truck: { wheelbase: 1.84 },
        bike: { wheelbase: 1.84 }
    };

    /** 确定性伪随机：同一个 seed 一定生成同一张图。 */
    function mulberry32(seed) {
        let a = seed >>> 0;
        return function () {
            a = (a + 0x6D2B79F5) >>> 0;
            let t = a;
            t = Math.imul(t ^ (t >>> 15), t | 1);
            t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
            return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
        };
    }

    /**
     * 生成地形。坡度由几个不同频率的正弦叠加而成，
     * 难度越高振幅越大；出发区强制拍平，避免一出生就翻车。
     */
    function createTerrain(seed, options) {
        const opts = Object.assign({ length: MAP_LENGTH, step: SAMPLE_STEP, difficulty: 1, roughness: 1 }, options || {});
        const rnd = mulberry32(seed);
        const p1 = rnd() * Math.PI * 2;
        const p2 = rnd() * Math.PI * 2;
        const p3 = rnd() * Math.PI * 2;
        const p4 = rnd() * Math.PI * 2;
        const p5 = rnd() * Math.PI * 2;
        const p6 = rnd() * Math.PI * 2;
        const p7 = rnd() * Math.PI * 2;
        const amplitude = TUNING.terrainAmplitude * (1 + 0.45 * (opts.difficulty - 1));
        const roughness = opts.roughness || 1;

        function wave(x) {
            let height = amplitude * (
                3.0 * Math.sin(x * 0.021 + p1) +
                1.8 * Math.sin(x * 0.047 + p2) +
                0.85 * Math.sin(x * 0.103 + p3) +
                3.6 * Math.sin(x * 0.0085 + p4)
            );
            // roughness > 1 的地图（月球）叠高频起伏，跑起来更颠、更容易起飞
            if (roughness > 1) {
                const extra = roughness - 1;
                height += extra * (
                    1.6 * Math.sin(x * 0.29 + p5) +
                    0.9 * Math.sin(x * 0.67 + p6) +
                    0.5 * Math.sin(x * 1.31 + p7)
                );
            }
            return height;
        }

        const flatHeight = wave(0);

        function heightAt(x) {
            if (x <= START_FLAT) {
                return flatHeight;
            }
            const t = Math.min(1, (x - START_FLAT) / 28);
            const smooth = t * t * (3 - 2 * t);
            return flatHeight * (1 - smooth) + wave(x) * smooth;
        }

        const points = [];
        for (let x = -10; x <= opts.length; x += opts.step) {
            points.push({ x: x, y: heightAt(x) });
        }

        // 金币成串生成：一串 4~8 个，中间隔一段距离再来下一串
        const coins = [];
        const fuels = [];
        let cursor = 45;
        while (cursor < opts.length - 40) {
            const count = 4 + Math.floor(rnd() * 5);
            for (let i = 0; i < count; i++) {
                const x = cursor + i * 2.6;
                if (x < opts.length - 20) {
                    coins.push({ x: x, y: heightAt(x) + 1.5, taken: false });
                }
            }
            cursor += count * 2.6 + 18 + rnd() * 22;
        }
        // 油桶：间隔短、每次加得少，形成"少量多次"的补给节奏
        for (let x = 150; x < opts.length - 30; x += 180) {
            const fx = x + rnd() * 30;
            fuels.push({ x: fx, y: heightAt(fx) + 1.3, taken: false });
        }

        return {
            seed: seed,
            length: opts.length,
            points: points,
            coins: coins,
            fuels: fuels,
            heightAt: heightAt
        };
    }

    /**
     * 创建一局游戏（世界 + 车 + 补给）。返回的对象里 step() 负责推进一帧。
     */
    function createGame(options) {
        if (!planck) {
            throw new Error('planck 未加载');
        }
        const terrain = options.terrain;
        const stats = options.stats || {};
        const torque = stats.torque || 24;
        const grip = stats.grip || 1;
        const maxSpeed = stats.maxSpeed || 22;
        const suspension = stats.suspension || 1;

        // 关卡物理：重力、抓地、滚动阻力都由服务端下发
        const physics = Object.assign({
            gravity: 9.8,
            grip: 1,
            rollingResistance: 0.03,
            roughness: 1
        }, options.physics || {});
        // 低重力时重量转移更明显：油门抬头、刹车压头。
        // 车轮马达本身的反扭矩已经会抬头，这里只补一点点，多了会直接后空翻。
        const pitchBoost = Math.max(0, (9.8 - physics.gravity)) * 2.4;
        // 重力越小球越"抓不住"，能用的扭矩也越小，否则马达反扭矩会把车直接掀翻
        // 低重力下电机反扭矩会把车掀翻，所以按重力比例压电机扭矩：
        // 地球 1.0 全功率，月球只剩 ~0.17（否则油门一踩就后空翻）
        const gravityRatio = physics.gravity / 9.8;
        const torqueScale = Math.min(1, Math.max(0.24, Math.pow(gravityRatio, 1.15)));
        // 低重力滞空太久，空中转速太高会连续后空翻，按重力收一点
        const airSpinScale = Math.min(1, 0.6 + 0.4 * (physics.gravity / 9.8));

        const world = new planck.World({ gravity: planck.Vec2(0, -physics.gravity) });

        // ---- 地形 ----
        const groundBody = world.createBody({ type: 'static' });
        const vertices = terrain.points.map(function (p) {
            return planck.Vec2(p.x, p.y);
        });
        for (let i = 0; i < vertices.length - 1; i += TERRAIN_CHUNK) {
            const slice = vertices.slice(i, Math.min(i + TERRAIN_CHUNK + 1, vertices.length));
            if (slice.length < 2) {
                break;
            }
            groundBody.createFixture(planck.Chain(slice, false), {
                friction: 0.95,
                restitution: 0
            });
        }

        // ---- 车身 ----
        // 开局从空中落下：自由落体约 1 秒，落地后才算正式开始
        const dropHeight = 0.5 * physics.gravity * 1.0 * 1.0;
        const spawnY = terrain.heightAt(SPAWN_X) + 0.88 + dropHeight;
        const chassis = world.createDynamicBody({
            type: 'dynamic',
            position: planck.Vec2(SPAWN_X, spawnY),
            linearDamping: 0.02,
            angularDamping: TUNING.chassisAngularDamping,
            bullet: true
        });
        chassis.createFixture(planck.Box(1.05, 0.32, planck.Vec2(0, -0.1), 0), {
            density: 55,
            friction: 0.35,
            restitution: 0.05,
            filterGroup: -1
        });

        // ---- 两个轮子 + 悬挂（WheelJoint 自带弹簧和马达）----
        const geometry = VEHICLE_GEOMETRY[options.vehicleCode] || VEHICLE_GEOMETRY.jeep;
        const halfBase = geometry.wheelbase / 2;
        const wheelOffsets = [-halfBase, halfBase];
        const maxMotorTorque = torque * TUNING.torqueFactor * torqueScale;
        const suspensionHz = TUNING.suspensionHzBase + TUNING.suspensionHzPerLevel * suspension;

        const wheels = wheelOffsets.map(function (offsetX) {
            const wheel = world.createDynamicBody({
                type: 'dynamic',
                position: planck.Vec2(SPAWN_X + offsetX, spawnY - 0.42),
                angularDamping: 0.01
            });
            wheel.createFixture(planck.Circle(WHEEL_RADIUS), {
                density: 22,
                friction: 1.5 * grip * physics.grip,
                restitution: 0.02,
                filterGroup: -1
            });
            const joint = world.createJoint(new planck.WheelJoint({
                motorSpeed: 0,
                maxMotorTorque: maxMotorTorque,
                enableMotor: true,
                frequencyHz: suspensionHz,
                dampingRatio: TUNING.suspensionDamping
            }, chassis, wheel, wheel.getPosition(), planck.Vec2(0, 1)));
            return { body: wheel, joint: joint, offset: offsetX };
        });

        const wheelBodies = wheels.map(function (w) {
            return w.body;
        });

        // 渲染插值用：记录上一步的姿态，渲染时在两步之间插值，60Hz 物理也能丝滑
        const posePrev = {
            x: chassis.getPosition().x,
            y: chassis.getPosition().y,
            angle: chassis.getAngle()
        };
        const wheelPrev = wheels.map(function (w) {
            const p = w.body.getPosition();
            return { x: p.x, y: p.y, angle: w.body.getAngle() };
        });

        const state = {
            x: SPAWN_X,
            y: spawnY,
            angle: 0,
            angularVelocity: 0,
            speed: 0,
            distance: 0,
            maxSpeedReached: 0,
            coins: 0,
            fuel: FUEL_CAPACITY,
            elapsed: 0,
            over: false,
            overReason: null,
            grounded: false,
            wheelSlip: 0,
            airTime: 0,
            totalAirTime: 0,
            flipCount: 0
        };

        let airGraceTimer = TUNING.airGrace + 1;
        let airRotation = 0;
        let hasLanded = false;
        let upsideDownTime = 0;
        let emptyFuelTime = 0;
        let stuckTime = 0;
        const samples = [];
        /** 每次落地生成一条记录，游戏层拿去做飘字和结算 */
        const jumpEvents = [];

        /** 轮子和地形之间有没有真实接触点。 */
        function wheelsOnGround() {
            for (let contact = world.getContactList(); contact; contact = contact.getNext()) {
                if (!contact.isTouching()) {
                    continue;
                }
                const bodyA = contact.getFixtureA().getBody();
                const bodyB = contact.getFixtureB().getBody();
                const other = bodyA === groundBody ? bodyB : (bodyB === groundBody ? bodyA : null);
                if (other && wheelBodies.indexOf(other) >= 0) {
                    return true;
                }
            }
            return false;
        }

        /**
         * 驱动。这里刻意用"只给油、不反向制动"的策略：
         * 下坡时轮子已经比目标转速快，就断开电机，让车自己滑下去。
         * 否则速度马达会一直把车速拽回 maxSpeed，开起来像贴地飞行。
         */
        function drive(throttle, brake) {
            if (!state.grounded) {
                for (let i = 0; i < wheels.length; i++) {
                    wheels[i].joint.enableMotor(false);
                }
                return;
            }
            const target = throttle ? maxSpeed : (brake ? -maxSpeed * 0.45 : 0);
            const motorSpeed = -target / WHEEL_RADIUS;
            for (let i = 0; i < wheels.length; i++) {
                const wheel = wheels[i];
                const omega = wheel.body.getAngularVelocity();
                const overspeed = throttle && omega < motorSpeed;
                if (overspeed) {
                    wheel.joint.enableMotor(false);
                    continue;
                }
                wheel.joint.enableMotor(true);
                wheel.joint.setMotorSpeed(motorSpeed);
                wheel.joint.setMaxMotorTorque(throttle || brake
                    ? maxMotorTorque
                    : maxMotorTorque * TUNING.idleMotorFactor);
            }
        }

        /**
         * 腾空时的姿态控制：油门抬头，刹车压头，和原版一致。
         *
         * 这里不用 applyTorque，而是直接把角速度往目标值推：
         * 施加扭矩时，如果车本来就在往前翻，按油门只能"少翻一点"，短跳里根本看不出来；
         * 直接改角速度则是左右对称的——按哪个键，车就往哪个方向转，转多快只和按键时长有关。
         */
        function airControl(throttle, brake, dt) {
            const direction = throttle ? 1 : (brake ? -1 : 0);
            if (direction === 0) {
                return;
            }
            const omega = chassis.getAngularVelocity();
            const aim = direction * TUNING.airSpinRate * airSpinScale;
            const maxDelta = TUNING.airAngularAccel * dt;
            const delta = Math.max(-maxDelta, Math.min(maxDelta, aim - omega));
            chassis.setAngularVelocity(omega + delta);
        }

        function update(dt, input) {
            // 记录"上一步"姿态，供渲染插值
            posePrev.x = state.x;
            posePrev.y = state.y;
            posePrev.angle = state.angle;
            for (let i = 0; i < wheels.length; i++) {
                const p = wheels[i].body.getPosition();
                wheelPrev[i].x = p.x;
                wheelPrev[i].y = p.y;
                wheelPrev[i].angle = wheels[i].body.getAngle();
            }
            if (state.over) {
                return;
            }
            const throttle = !!(input && input.throttle) && state.fuel > 0;
            const brake = !!(input && input.brake) && state.fuel > 0;

            // 用上一帧的接触状态判断是否离地
            if (wheelsOnGround()) {
                airGraceTimer = 0;
                hasLanded = true;
            } else {
                airGraceTimer += dt;
            }
            const wasGrounded = state.grounded;
            state.grounded = airGraceTimer <= TUNING.airGrace;
            const previousAngle = chassis.getAngle();

            drive(throttle, brake);
            // 刚开局的下落阶段不给空中控制，也不计滞空奖励
            if (!state.grounded && hasLanded) {
                airControl(throttle, brake, dt);
            } else if (state.grounded) {
                // 滚动阻力：沙地明显，草地几乎可以忽略
                if (physics.rollingResistance > 0) {
                    const velocity = chassis.getLinearVelocity();
                    const resist = -velocity.x * physics.rollingResistance * chassis.getMass();
                    chassis.applyForce(planck.Vec2(resist, 0), chassis.getWorldCenter(), true);
                }
                // 低重力下油门/刹车带来的车身俯仰
                if (pitchBoost > 0) {
                    const direction = throttle ? 1 : (brake ? -1 : 0);
                    if (direction !== 0) {
                        chassis.applyTorque(direction * pitchBoost);
                    }
                }
            }

            world.step(dt);

            const position = chassis.getPosition();
            const velocity = chassis.getLinearVelocity();
            const angle = chassis.getAngle();
            const normalized = Math.atan2(Math.sin(angle), Math.cos(angle));

            state.x = position.x;
            state.y = position.y;
            state.angle = angle;
            state.angularVelocity = chassis.getAngularVelocity();
            state.speed = Math.hypot(velocity.x, velocity.y);
            state.maxSpeedReached = Math.max(state.maxSpeedReached, Math.abs(velocity.x));
            state.distance = Math.max(0, position.x - SPAWN_X);
            state.elapsed += dt;

            // 滞空统计：记录这一跳持续多久、转了多少度（开局那次下落不算）
            if (!state.grounded && hasLanded) {
                state.airTime += dt;
                airRotation += Math.abs(angle - previousAngle);
            } else if (!wasGrounded && hasLanded) {
                if (state.airTime > 0.35) {
                    const flips = Math.floor(airRotation / (Math.PI * 2));
                    jumpEvents.push({
                        airTime: state.airTime,
                        flips: flips,
                        x: position.x,
                        y: position.y + 1.3
                    });
                    state.totalAirTime += state.airTime;
                    state.flipCount += flips;
                }
                state.airTime = 0;
                airRotation = 0;
            }
            // 供 HUD 实时显示"滞空 x.xs / 翻转 ×n"
            state.airRotation = airRotation;

            // 油耗按时间算：松油门也照烧，只是少一点
            const burn = (physics.fuelBurn != null ? physics.fuelBurn : 2) * (throttle ? 1 : 0.6);
            state.fuel = Math.max(0, state.fuel - burn * dt);

            // 拾取金币和油桶
            collect(terrain.coins, 1.6, function () {
                state.coins += 1;
            });
            collect(terrain.fuels, 1.8, function () {
                state.fuel = Math.min(FUEL_CAPACITY, state.fuel + 16);
            });

            // 翻车判定：必须是"贴着地面还倒着"才算。
            // 在空中翻到一半（哪怕停在 180°）不算，落地后还翻不过来才判负。
            const clearance = position.y - terrain.heightAt(position.x);
            const nearGround = clearance < 1.3;
            if (nearGround && Math.abs(normalized) > TUNING.flipAngle) {
                upsideDownTime += dt;
            } else {
                upsideDownTime = 0;
            }
            if (upsideDownTime > TUNING.flipTime) {
                finish('flip');
                return;
            }

            // 掉出地形
            if (position.y < terrain.heightAt(position.x) - 3) {
                finish('fell');
                return;
            }

            // 没油了：滑行 2.5 秒后结束
            if (state.fuel <= 0) {
                emptyFuelTime += dt;
                if (emptyFuelTime > 2.5) {
                    finish('fuel');
                }
            }

            // 卡住判定：踩着油门却 3.5 秒几乎没动（侧翻、被陡坡顶住）
            if (throttle && Math.abs(velocity.x) < 0.6 && state.elapsed > 2) {
                stuckTime += dt;
                if (stuckTime > 3.5) {
                    finish('stuck');
                    return;
                }
            } else {
                stuckTime = 0;
            }

            // 到达地图终点
            if (position.x > terrain.length - 10) {
                finish('finish');
            }
        }

        function collect(list, radius, onPick) {
            for (let i = 0; i < list.length; i++) {
                const item = list[i];
                if (item.taken) {
                    continue;
                }
                if (Math.abs(item.x - state.x) < radius && Math.abs(item.y - state.y) < radius * 1.2) {
                    item.taken = true;
                    onPick(item);
                }
            }
        }

        function finish(reason) {
            if (state.over) {
                return;
            }
            state.over = true;
            state.overReason = reason;
        }

        function recordSample() {
            samples.push({
                t: Math.round(state.elapsed * 1000),
                x: Math.round(state.x * 10) / 10,
                y: Math.round(state.y * 10) / 10,
                a: Math.round(state.angle * 100) / 100
            });
        }

        /** 下一个还没吃到的油桶，用来在 HUD 上显示"还有多少米"。 */
        function nextFuelDistance() {
            let best = null;
            for (let i = 0; i < terrain.fuels.length; i++) {
                const item = terrain.fuels[i];
                if (item.taken || item.x <= state.x) {
                    continue;
                }
                if (best === null || item.x < best) {
                    best = item.x;
                }
            }
            return best === null ? null : Math.max(0, best - state.x);
        }

        return {
            world: world,
            chassis: chassis,
            wheels: wheels,
            terrain: terrain,
            state: state,
            tuning: TUNING,
            physics: physics,
            update: update,
            finish: finish,
            recordSample: recordSample,
            nextFuelDistance: nextFuelDistance,
            jumpEvents: jumpEvents,
            /** 渲染插值：alpha=0 是上一步姿态，alpha=1 是当前姿态 */
            samplePose: function (alpha) {
                const a = Math.max(0, Math.min(1, alpha));
                return {
                    x: posePrev.x + (state.x - posePrev.x) * a,
                    y: posePrev.y + (state.y - posePrev.y) * a,
                    angle: posePrev.angle + (state.angle - posePrev.angle) * a
                };
            },
            sampleWheel: function (index, alpha) {
                const a = Math.max(0, Math.min(1, alpha));
                const prev = wheelPrev[index];
                const body = wheels[index].body;
                const now = body.getPosition();
                return {
                    x: prev.x + (now.x - prev.x) * a,
                    y: prev.y + (now.y - prev.y) * a,
                    angle: prev.angle + (body.getAngle() - prev.angle) * a
                };
            },
            samples: samples,
            stats: { torque: torque, grip: grip, maxSpeed: maxSpeed, suspension: suspension }
        };
    }

    return {
        MAP_LENGTH: MAP_LENGTH,
        WHEEL_RADIUS: WHEEL_RADIUS,
        FUEL_CAPACITY: FUEL_CAPACITY,
        TUNING: TUNING,
        VEHICLE_GEOMETRY: VEHICLE_GEOMETRY,
        mulberry32: mulberry32,
        createTerrain: createTerrain,
        createGame: createGame
    };
});
