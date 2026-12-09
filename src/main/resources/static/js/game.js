(function () {
    'use strict';

    const canvas = document.getElementById('game-canvas');
    const ctx = canvas.getContext('2d');

    const hud = document.getElementById('hud');
    const hint = document.getElementById('hint');
    const distanceEl = document.getElementById('distance');
    const coinsEl = document.getElementById('coins');
    const speedEl = document.getElementById('speed');
    const timeEl = document.getElementById('time');
    const fuelTextEl = document.getElementById('fuel-text');
    const fuelFillEl = document.getElementById('fuel-fill');
    const fuelNextEl = document.getElementById('fuel-next');
    const fuelNextTextEl = document.getElementById('fuel-next-text');
    const airBadge = document.getElementById('air-badge');

    const startOverlay = document.getElementById('start-overlay');
    const startTitle = document.getElementById('start-title');
    const startSub = document.getElementById('start-sub');
    const startBtn = document.getElementById('start-btn');

    const pauseOverlay = document.getElementById('pause-overlay');
    const resumeBtn = document.getElementById('resume-btn');
    const pauseBackBtn = document.getElementById('pause-back-btn');

    const resultOverlay = document.getElementById('result-overlay');
    const resultTitle = document.getElementById('result-title');
    const resultReason = document.getElementById('result-reason');
    const resultDistance = document.getElementById('result-distance');
    const resultReward = document.getElementById('result-reward');
    const resultRank = document.getElementById('result-rank');
    const resultBest = document.getElementById('result-best');
    const resultBonus = document.getElementById('result-bonus');
    const againBtn = document.getElementById('again-btn');
    const resultBackBtn = document.getElementById('result-back-btn');

    const params = new URLSearchParams(location.search);
    const DEBUG = params.get('debug') === '1';

    // 进游戏页先确认登录状态：未登录直接回登录页，
    // 不然会一直停在"正在连接服务器…"这种语义不清的状态
    (function guardAuth() {
        fetch('/api/auth/me', { credentials: 'same-origin' }).then(function (response) {
            if (response.status === 401) {
                const back = encodeURIComponent(location.pathname + location.search);
                location.replace('login.html?redirect=' + back);
            }
        }).catch(function () {
            // 网络问题交给下面的 loadStage 报错
        });
    })();
    const stageCode = params.get('stage') || 'hillside';
    const vehicleCode = params.get('vehicle') || 'jeep';
    const ghostPosition = parseInt(params.get('ghost') || '0', 10) || 0;

    const VEHICLE_COLORS = {
        jeep: '#e8a33d',
        truck: '#5fbf62',
        bike: '#4aa8ff'
    };

    /** 三张地图的画风。物理参数在服务端，这里只管长什么样。 */
    const THEMES = {
        hillside: {
            sky: ['#4f9fd4', '#96d2ec', '#e9f7ff'],
            hills: ['#8fb5a6', '#6d9c7f'],
            ground: 'assets/terrain-ground.png',
            edge: '#3f7d24',
            edgeLight: '#8ed24a',
            grass: true,
            clouds: 0.6,
            sun: true,
            stars: false
        },
        desert: {
            sky: ['#d98f3f', '#f0c98f', '#fdf0d8'],
            hills: ['#d9b98c', '#c39a63'],
            ground: 'assets/terrain-desert.png',
            edge: '#c9a05c',
            edgeLight: '#efd39a',
            grass: false,
            clouds: 0.22,
            sun: true,
            stars: false,
            dust: {
                color: '#f7e6bd', rate: 62, up: 3.2, spread: 3.0,
                life: [0.8, 1.5], size: [0.2, 0.45], gravity: -5.5, drag: 1.4
            }
        },
        moon: {
            sky: ['#04060c', '#0a0e1a', '#171d2c'],
            hills: ['#3d4250', '#2b2f3b'],
            ground: 'assets/terrain-moon.png',
            edge: '#7d8494',
            edgeLight: '#b3b9c6',
            grass: false,
            clouds: 0,
            sun: false,
            stars: true,
            dust: {
                color: '#c2c5cf', rate: 24, up: 1.6, spread: 1.4,
                life: [1.6, 3.0], size: [0.16, 0.38], gravity: -0.35, drag: 0.4
            }
        }
    };

    let theme = THEMES.hillside;

    // 音效见 js/sound.js：全部用 WebAudio 实时合成，不依赖音频文件

    const STEP = 1 / 60;
    // 油量上限和物理层保持一致，改一处即可
    const MAX_FUEL = (window.HillSim && window.HillSim.FUEL_CAPACITY) || 45;

    const view = { w: 0, h: 0, dpr: 1 };
    const cam = { x: 0, y: 0, scale: 40 };
    const input = { throttle: false, brake: false };
    // 滞空/翻转奖励（必须和服务端 RunService 里的常量保持一致）
    const AIR_TICK_SECONDS = 0.5;
    const AIR_TICK_COINS = 6;
    const FLIP_BONUS = 40;

    const airPops = [];
    let renderAlpha = 0;
    let engineStarted = false;
    let fpsAvg = 60;
    let fpsFrames = 0;
    let fpsTime = 0;
    // 渐变色/星空缓存：必须声明在 init() 之前，否则会撞上 let 的暂时性死区
    let skyCache = null;
    let shadeCache = null;
    let starCache = null;

    // 星空坐标（固定种子生成，纯装饰）
    const stars = [];
    (function buildStars() {
        let seed = 20240301;
        const rnd = function () {
            seed = (seed * 16807) % 2147483647;
            return seed / 2147483647;
        };
        for (let i = 0; i < 130; i++) {
            stars.push({ x: rnd(), y: rnd() * 0.72, r: 0.5 + rnd() * 1.5, a: 0.3 + rnd() * 0.7 });
        }
    })();
    let airTicks = 0;
    let airFlips = 0;
    let earnedAirBonus = 0;
    let airSummary = null;
    const lastHud = { d: -1, c: -1, s: -1, t: -1, f: -1, air: true, coins: 0, fuel: 80, fuelNext: -1 };
    const groundPatterns = {};

    let game = null;
    let runId = null;
    let stage = null;
    let ghost = null;
    let running = false;
    let paused = false;
    let finishing = false;
    let accumulator = 0;
    let sampleClock = 0;
    let lastTs = 0;

    init();

    function init() {
        resize();
        window.addEventListener('resize', resize);
        bindInput();
        loadStage();
        // 提前把素材拉起来，点"开始"时不用等
        GameAssets.loadAll();

        // 调试入口：game.html?...&debug=1 时可以用控制台手动结束一局，
        // 方便演示和自动化测试走完整结算流程
        if (DEBUG) {
            window.__hillDebug = {
                end: function (reason) {
                    if (game && !game.state.over) {
                        game.finish(reason || 'flip');
                    }
                },
                state: function () {
                    return game ? game.state : null;
                },
                // 当前屏幕上有几条滞空/翻转文字，给自动化测试用
                texts: function () {
                    return airPops.length + (airSummary ? 1 : 0);
                },
                airLabel: function () {
                    const label = currentAirLabel();
                    return label ? label.text : null;
                },
                // 把整台车抬到空中，用来测试空中姿态控制
                launch: function (height) {
                    if (!game) {
                        return false;
                    }
                    const lift = height || 6;
                    const bodies = [game.chassis].concat(game.wheels.map(function (w) {
                        return w.body;
                    }));
                    bodies.forEach(function (body) {
                        const p = body.getPosition();
                        body.setTransform(window.planck.Vec2(p.x, p.y + lift), body.getAngle());
                        body.setLinearVelocity(window.planck.Vec2(0, 0));
                        body.setAngularVelocity(0);
                        body.setAwake(true);
                    });
                    return true;
                }
            };
        }
    }

    function resize() {
        view.dpr = Math.min(window.devicePixelRatio || 1, 2);
        view.w = window.innerWidth;
        view.h = window.innerHeight;
        canvas.width = Math.floor(view.w * view.dpr);
        canvas.height = Math.floor(view.h * view.dpr);
        canvas.style.width = view.w + 'px';
        canvas.style.height = view.h + 'px';
        cam.scale = Math.max(26, Math.min(58, view.h / 16));
        if (!running) {
            render();
        }
    }

    async function loadStage() {
        try {
            const stages = await API.get('/api/stages');
            stage = stages.find(function (s) {
                return s.code === stageCode;
            });
            if (!stage) {
                throw new Error('地图不存在：' + stageCode);
            }
            startTitle.textContent = stage.name;
            startSub.textContent = '难度 ' + stage.difficulty + ' / 3　·　金币收益 ×'
                + UI.fmt(stage.multiplier, 1);
            startBtn.disabled = false;
            startBtn.textContent = '开始';
        } catch (error) {
            startSub.textContent = '连不上服务器：' + error.message;
            startBtn.disabled = false;
            startBtn.textContent = '重试连接';
        }
    }

    startBtn.addEventListener('click', function () {
        // 还没拿到地图信息时，点按钮是"重试连接"而不是开局
        if (!stage) {
            startSub.textContent = '正在重新连接服务器…';
            startBtn.disabled = true;
            startBtn.textContent = '连接中…';
            loadStage();
            return;
        }
        startRun();
    });

    async function startRun() {
        startBtn.disabled = true;
        startBtn.textContent = '准备中…';
        let response;
        try {
            response = await API.post('/api/runs/start', {
                stageCode: stageCode,
                vehicleCode: vehicleCode
            });
        } catch (error) {
            UI.toast(error.message, 'error');
            startBtn.disabled = false;
            startBtn.textContent = '重试';
            return;
        }

        runId = response.runId;
        await GameAssets.loadAll();
        theme = THEMES[(response.physics && response.physics.groundTexture) || 'hillside'] || THEMES.hillside;
        // 地形完全由服务端下发的 seed 决定，所有玩家跑的是同一张图
        const terrain = HillSim.createTerrain(response.seed, {
            difficulty: response.difficulty,
            roughness: response.physics ? response.physics.roughness : 1
        });
        game = HillSim.createGame({
            terrain: terrain,
            stats: response.stats,
            physics: response.physics,
            vehicleCode: vehicleCode
        });

        cam.x = game.state.x + 3.5;
        cam.y = game.state.y + 0.6;

        // 引擎不在这里启动：等玩家第一次按前进/后退键，才真正打火
        engineStarted = false;
        if (response.trial) {
            UI.toast('试用车辆 · 属性按 1 级计算', 'success');
        }

        startOverlay.hidden = true;
        hud.hidden = false;
        hint.hidden = false;
        setTimeout(function () {
            hint.style.opacity = '0';
        }, 6500);

        running = true;
        lastTs = 0;
        requestAnimationFrame(loop);

        if (ghostPosition > 0) {
            loadGhost();
        }
    }

    async function loadGhost() {
        try {
            const data = await API.get('/api/rank/' + stageCode + '/ghost/' + ghostPosition);
            ghost = data;
            UI.toast('幽灵车：' + data.nickname + ' · ' + UI.fmt(data.distance, 1) + ' 米', 'success');
        } catch (error) {
            UI.toast('这个名次没有幽灵车轨迹', 'error');
        }
    }

    function loop(timestamp) {
        if (!lastTs) {
            lastTs = timestamp;
        }
        let dt = (timestamp - lastTs) / 1000;
        lastTs = timestamp;
        if (dt > 0.1) {
            dt = 0.1;
        }

        // 调试用的帧率统计（?debug=1 时画在右上角）
        fpsTime += dt;
        fpsFrames++;
        if (fpsTime >= 0.5) {
            fpsAvg = fpsFrames / fpsTime;
            fpsFrames = 0;
            fpsTime = 0;
        }

        if (running && !paused && game && !game.state.over) {
            // 第一次踩油门/倒车才打火，起动机 + 点火约 1.5 秒
            if (!engineStarted && (input.throttle || input.brake)) {
                engineStarted = true;
                Sound.startup();
            }
            accumulator += dt;
            let guard = 0;
            while (accumulator >= STEP && guard < 8) {
                game.update(STEP, input);
                sampleClock += STEP;
                if (sampleClock >= 0.1) {
                    sampleClock -= 0.1;
                    game.recordSample();
                }
                accumulator -= STEP;
                guard++;
            }
            if (accumulator > STEP * 8) {
                accumulator = 0;
            }
        }

        // 注意这里不能写在上面那个 if 里：一局结束可能是物理步进造成的，
        // 也可能是外部调用 finish()（暂停菜单、调试钩子）造成的，必须都能收到
        if (running && !finishing && game && game.state.over) {
            endRun();
        }

        renderAlpha = running && !paused && game && game.state.over === false
            ? Math.min(1, accumulator / STEP)
            : 0;

        updateParticles(dt);
        updateAirReward(dt);
        if (running && !paused && game && !game.state.over) {
            emitDust(dt);
        }
        drainJumpEvents();
        updateCamera(dt);
        render();
        updateHud();
        Sound.updateEngine(
            game ? Math.min(1, game.state.speed / 24) : 0,
            input.throttle,
            running && !paused && !finishing
        );
        // 风噪 + 沙地轮胎摩擦
        Sound.updateAmbience(
            game ? Math.min(1, game.state.speed / 24) : 0,
            game ? game.state.grounded : false,
            stageCode === 'desert',
            input.throttle,
            running && !paused && !finishing
        );
        requestAnimationFrame(loop);
    }

    function updateCamera(dt) {
        if (!game) {
            return;
        }
        const pose = game.samplePose(renderAlpha);
        const state = game.state;
        const k = 1 - Math.exp(-5 * dt);
        cam.x += (pose.x + 3.5 - cam.x) * k;
        cam.y += (pose.y + 0.6 - cam.y) * k;
        // 高速时镜头稍微拉远，速度感的来源之一
        const speedRatio = Math.min(1, Math.abs(state.speed) / 30);
        const targetScale = Math.max(26, Math.min(58, view.h / 16)) * (1 - speedRatio * 0.1);
        cam.scale += (targetScale - cam.scale) * (1 - Math.exp(-2.5 * dt));
    }

    // ---------------- 渲染 ----------------

    function sx(x) {
        return view.w * 0.28 + (x - cam.x) * cam.scale;
    }

    function sy(y) {
        return view.h * 0.62 - (y - cam.y) * cam.scale;
    }

    function drawPerf() {
        if (!DEBUG) {
            return;
        }
        ctx.save();
        ctx.font = '700 13px "PingFang SC", "Microsoft YaHei", sans-serif';
        ctx.textAlign = 'right';
        ctx.fillStyle = 'rgba(0, 0, 0, .55)';
        ctx.fillText(fpsAvg.toFixed(0) + ' FPS · ' + (1000 / Math.max(1, fpsAvg)).toFixed(1) + ' ms', view.w - 22, view.h - 20);
        ctx.restore();
    }

    function render() {
        ctx.setTransform(view.dpr, 0, 0, view.dpr, 0, 0);
        ctx.clearRect(0, 0, view.w, view.h);
        drawSky();
        drawHills();
        if (game) {
            const pose = game.samplePose(renderAlpha);
            drawTerrain();
            drawItems();
            drawParticles();
            drawGhost();
            drawWheels();
            drawVehicle(pose, pose.angle, 1, true);
            drawAirLabel();
        }
        drawPerf();
    }

    function skyGradients() {
        const key = view.w + 'x' + view.h + '|' + theme.sky.join(',') + '|' + (theme.sun ? 1 : 0);
        if (skyCache && skyCache.key === key) {
            return skyCache;
        }
        const sky = ctx.createLinearGradient(0, 0, 0, view.h * 0.85);
        sky.addColorStop(0, theme.sky[0]);
        sky.addColorStop(0.45, theme.sky[1]);
        sky.addColorStop(1, theme.sky[2]);
        let sun = null;
        if (theme.sun) {
            const sunX = view.w * 0.76;
            const sunY = view.h * 0.16;
            sun = ctx.createRadialGradient(sunX, sunY, 6, sunX, sunY, view.h * 0.42);
            sun.addColorStop(0, 'rgba(255, 252, 230, .95)');
            sun.addColorStop(0.12, 'rgba(255, 246, 205, .55)');
            sun.addColorStop(0.45, 'rgba(255, 240, 190, .12)');
            sun.addColorStop(1, 'rgba(255, 240, 190, 0)');
        }
        skyCache = { key: key, sky: sky, sun: sun };
        return skyCache;
    }

    function drawSky() {
        const cache = skyGradients();
        ctx.fillStyle = cache.sky;
        ctx.fillRect(0, 0, view.w, view.h);

        if (theme.stars) {
            drawStars();
        }

        if (cache.sun) {
            ctx.fillStyle = cache.sun;
            ctx.fillRect(0, 0, view.w, view.h);
        }

        drawClouds();
    }

    function drawStars() {
        // 星空是静态的，预渲染成一张图，每帧只做两次 drawImage
        const key = view.w + 'x' + view.h;
        if (!starCache || starCache.key !== key) {
            const canvas = document.createElement('canvas');
            canvas.width = Math.max(1, Math.round(view.w));
            canvas.height = Math.max(1, Math.round(view.h));
            const g = canvas.getContext('2d');
            for (let i = 0; i < stars.length; i++) {
                const star = stars[i];
                g.globalAlpha = star.a;
                g.beginPath();
                g.arc(star.x * view.w, star.y * view.h, star.r, 0, Math.PI * 2);
                g.fillStyle = '#ffffff';
                g.fill();
            }
            starCache = { key: key, canvas: canvas };
        }
        const drift = ((cam.x * cam.scale * 0.012) % view.w + view.w) % view.w;
        ctx.drawImage(starCache.canvas, -drift, 0);
        ctx.drawImage(starCache.canvas, view.w - drift, 0);
    }

    function drawClouds() {
        if (theme.clouds <= 0) {
            return;
        }
        const img = GameAssets.get('assets/cloud.png');
        if (!img) {
            return;
        }
        const span = view.w + 900;
        const drift = (((cam.x * cam.scale * 0.06) % span) + span) % span;
        for (let i = 0; i < 4; i++) {
            const width = 200 + (i % 3) * 110;
            const x = ((((i * 460 - drift) % span) + span) % span) - 420;
            const y = 30 + (i % 3) * 58;
            ctx.save();
            ctx.globalAlpha = theme.clouds * (0.9 - (i % 3) * 0.16);
            ctx.drawImage(img, x, y, width, width * img.height / img.width);
            ctx.restore();
        }
    }

    function drawHills() {
        hillLayer(0.35, view.h * 0.58, 0.9, theme.hills[0], 0.005);
        hillLayer(0.6, view.h * 0.66, 0.7, theme.hills[1], 0.009);
    }

    // ---------------- 轮胎扬尘 ----------------

    const particles = [];
    const MAX_PARTICLES = 220;
    let dustTimer = 0;

    function spawnDust(x, y, vx, vy, config) {
        if (particles.length >= MAX_PARTICLES) {
            return;
        }
        const life = config.life[0] + Math.random() * (config.life[1] - config.life[0]);
        particles.push({
            x: x,
            y: y,
            vx: vx + (Math.random() - 0.5) * config.spread,
            vy: vy * (0.6 + Math.random() * 0.8),
            life: life,
            max: life,
            size: config.size[0] + Math.random() * (config.size[1] - config.size[0]),
            color: config.color,
            gravity: config.gravity,
            drag: config.drag
        });
    }

    function emitDust(dt) {
        const config = theme.dust;
        if (!config || !game || game.state.over || paused) {
            return;
        }
        const state = game.state;
        const speed = Math.abs(state.speed);
        if (!state.grounded || speed < 1.2) {
            dustTimer = 0;
            return;
        }
        const rate = config.rate * Math.min(1, speed / 14) + (input.throttle ? config.rate * 0.45 : 0);
        dustTimer -= dt;
        if (dustTimer > 0) {
            return;
        }
        dustTimer = 1 / Math.max(1, rate);
        for (let i = 0; i < game.wheels.length; i++) {
            const p = game.wheels[i].body.getPosition();
            spawnDust(p.x - 0.3, p.y - 0.26, -state.speed * 0.32, config.up, config);
            spawnDust(p.x - 0.45, p.y - 0.2, -state.speed * 0.24, config.up * 0.7, config);
        }
    }

    function updateParticles(dt) {
        for (let i = particles.length - 1; i >= 0; i--) {
            const p = particles[i];
            p.life -= dt;
            if (p.life <= 0) {
                particles.splice(i, 1);
                continue;
            }
            p.x += p.vx * dt;
            p.y += p.vy * dt;
            p.vy += p.gravity * dt;
            p.vx *= Math.max(0, 1 - p.drag * dt);
            p.vy *= Math.max(0, 1 - p.drag * 0.4 * dt);
            p.size += dt * 0.12;
        }
    }

    function drawParticles() {
        if (!particles.length) {
            return;
        }
        for (let i = 0; i < particles.length; i++) {
            const p = particles[i];
            const fade = Math.min(1, p.life / p.max * 1.6);
            ctx.globalAlpha = fade * 0.75;
            ctx.fillStyle = p.color;
            ctx.beginPath();
            ctx.arc(sx(p.x), sy(p.y), Math.max(1.5, p.size * cam.scale), 0, Math.PI * 2);
            ctx.fill();
        }
        ctx.globalAlpha = 1;
    }

    // ---------------- 滞空 / 翻转结算 ----------------

    function drainJumpEvents() {
        if (!game || !game.jumpEvents || !game.jumpEvents.length) {
            return;
        }
        while (game.jumpEvents.length) {
            const event = game.jumpEvents.shift();
            const ticks = Math.floor(event.airTime / AIR_TICK_SECONDS + 1e-6);
            const coins = ticks * AIR_TICK_COINS + event.flips * FLIP_BONUS;
            let text = '滞空 ' + event.airTime.toFixed(1) + 's  +' + coins;
            if (event.flips > 0) {
                text = '翻转 ×' + event.flips + '　' + text;
            }
            airSummary = { text: text, timer: 1.4 };
            // 落地：悬挂压缩 + 低频撞击，滞空越久越重
            Sound.land(Math.min(1, event.airTime / 1.5));
        }
    }

    /** 每 0.5 秒结算一次，数字按 0.5 秒的台阶往上跳 */
    function updateAirReward(dt) {
        if (airSummary) {
            airSummary.timer -= dt;
            if (airSummary.timer <= 0) {
                airSummary = null;
            }
        }
        for (let i = airPops.length - 1; i >= 0; i--) {
            airPops[i].life -= dt;
            if (airPops[i].life <= 0) {
                airPops.splice(i, 1);
            }
        }
        if (!game || paused || !running) {
            return;
        }
        const state = game.state;
        if (state.grounded) {
            airTicks = 0;
            airFlips = 0;
            return;
        }
        const ticks = Math.floor(state.airTime / AIR_TICK_SECONDS + 1e-6);
        if (ticks > airTicks) {
            const gain = (ticks - airTicks) * AIR_TICK_COINS;
            earnedAirBonus += gain;
            airPops.push({ text: '+' + gain, life: 0.9, max: 0.9 });
            airTicks = ticks;
            Sound.play('coin');
        }
        const flips = Math.floor((state.airRotation || 0) / (Math.PI * 2));
        if (flips > airFlips) {
            const gain = (flips - airFlips) * FLIP_BONUS;
            earnedAirBonus += gain;
            airPops.push({ text: '翻转 +' + gain, life: 1.2, max: 1.2 });
            airFlips = flips;
            Sound.play('coin');
        }
    }

    function currentAirLabel() {
        if (game && !paused && running) {
            const state = game.state;
            if (!state.grounded && state.airTime >= 0.3) {
                const ticks = Math.floor(state.airTime / AIR_TICK_SECONDS + 1e-6);
                const flips = Math.floor((state.airRotation || 0) / (Math.PI * 2));
                const coins = ticks * AIR_TICK_COINS + flips * FLIP_BONUS;
                // 还没攒满 0.5 秒就先只显示时间，免得挂个 +0
                const coinText = coins > 0 ? '  +' + coins : '';
                const text = (flips > 0 ? '翻转 ×' + flips + '　' : '')
                    + '滞空 ' + state.airTime.toFixed(1) + 's' + coinText;
                return { text: text, flips: flips, fading: false };
            }
        }
        if (airSummary) {
            return { text: airSummary.text, flips: 0, fading: true };
        }
        return null;
    }

    /** 固定在屏幕上方偏中间的位置，不再跟着车跑 */
    function drawAirLabel() {
        const label = currentAirLabel();
        if (!label) {
            return;
        }
        const size = Math.max(20, Math.min(32, view.h * 0.032));
        const x = view.w / 2;
        const y = view.h * 0.17;
        ctx.save();
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.font = '800 ' + Math.round(size) + 'px "PingFang SC", "Microsoft YaHei", sans-serif';
        const textWidth = ctx.measureText(label.text).width;
        const padX = size * 0.8;
        const padY = size * 0.42;
        ctx.globalAlpha = label.fading ? Math.max(0, Math.min(1, airSummary.timer / 0.55)) : 1;
        ctx.fillStyle = 'rgba(10, 8, 4, .55)';
        roundRect(x - textWidth / 2 - padX, y - size / 2 - padY, textWidth + padX * 2, size + padY * 2, size * 0.45);
        ctx.fill();
        ctx.lineWidth = Math.max(3, size * 0.16);
        ctx.strokeStyle = 'rgba(10, 8, 4, .85)';
        ctx.strokeText(label.text, x, y + 1);
        ctx.fillStyle = '#ffffff';
        ctx.fillText(label.text, x, y + 1);
        ctx.restore();
        drawAirPops(x, y, size);
    }

    function drawAirPops(x, y, size) {
        if (!airPops.length) {
            return;
        }
        ctx.save();
        ctx.textAlign = 'center';
        ctx.font = '800 ' + Math.round(size * 0.62) + 'px "PingFang SC", "Microsoft YaHei", sans-serif';
        for (let i = 0; i < airPops.length; i++) {
            const pop = airPops[i];
            const t = 1 - pop.life / pop.max;
            ctx.globalAlpha = Math.min(1, pop.life / pop.max * 2.2);
            ctx.lineWidth = 3;
            ctx.strokeStyle = 'rgba(10, 8, 4, .8)';
            ctx.fillStyle = '#ffffff';
            const py = y + size * 1.1 - t * 16 + i * 18;
            ctx.strokeText(pop.text, x, py);
            ctx.fillText(pop.text, x, py);
        }
        ctx.restore();
    }

    function hillLayer(parallax, baseY, amplitude, color, frequency) {
        const offset = cam.x * parallax * 60;
        ctx.beginPath();
        ctx.moveTo(0, view.h);
        for (let x = 0; x <= view.w + 12; x += 12) {
            const waveX = x + offset;
            const y = baseY
                - Math.sin(waveX * frequency) * 46 * amplitude
                - Math.sin(waveX * frequency * 2.7 + 1.7) * 18 * amplitude;
            ctx.lineTo(x, y);
        }
        ctx.lineTo(view.w, view.h);
        ctx.closePath();
        ctx.fillStyle = color;
        ctx.fill();
    }

    function drawTerrain() {
        const points = game.terrain.points;
        const leftWorld = cam.x - (view.w * 0.28) / cam.scale - 3;
        const rightWorld = cam.x + (view.w * 0.72) / cam.scale + 3;
        const first = Math.max(0, Math.floor(leftWorld + 10));
        const last = Math.min(points.length - 1, Math.ceil(rightWorld + 10));
        if (last <= first) {
            return;
        }

        ctx.beginPath();
        ctx.moveTo(sx(points[first].x), sy(points[first].y));
        for (let i = first + 1; i <= last; i++) {
            ctx.lineTo(sx(points[i].x), sy(points[i].y));
        }
        ctx.lineTo(sx(points[last].x), view.h + 200);
        ctx.lineTo(sx(points[first].x), view.h + 200);
        ctx.closePath();

        const texture = GameAssets.get(theme.ground);
        let pattern = groundPatterns[theme.ground];
        if (!pattern && texture) {
            pattern = ctx.createPattern(texture, 'repeat');
            groundPatterns[theme.ground] = pattern;
        }
        if (pattern && texture) {
            // 一张 512px 的贴图代表 13 米，并且按相机位置平移，纹理才会跟着世界走
            if (pattern.setTransform && typeof DOMMatrix === 'function') {
                const k = cam.scale * (13 / texture.width);
                pattern.setTransform(new DOMMatrix([k, 0, 0, k, sx(0), sy(0)]));
            }
            ctx.fillStyle = pattern;
        } else {
            ctx.fillStyle = '#5a4630';
        }
        ctx.fill();

        // 越往下越暗，把地底压暗一点，画面才有层次
        if (!shadeCache || shadeCache.key !== view.w + 'x' + view.h) {
            const shade = ctx.createLinearGradient(0, view.h * 0.42, 0, view.h);
            shade.addColorStop(0, 'rgba(0, 0, 0, 0)');
            shade.addColorStop(1, 'rgba(0, 0, 0, .5)');
            shadeCache = { key: view.w + 'x' + view.h, gradient: shade };
        }
        ctx.fillStyle = shadeCache.gradient;
        ctx.fill();

        if (theme.grass) {
            drawGrassFringe(points, first, last);
        }

        ctx.beginPath();
        ctx.moveTo(sx(points[first].x), sy(points[first].y));
        for (let i = first + 1; i <= last; i++) {
            ctx.lineTo(sx(points[i].x), sy(points[i].y));
        }
        ctx.lineJoin = 'round';
        ctx.lineWidth = Math.max(3, cam.scale * 0.14);
        ctx.strokeStyle = theme.edge;
        ctx.stroke();
        ctx.lineWidth = Math.max(1.5, cam.scale * 0.05);
        ctx.strokeStyle = theme.edgeLight;
        ctx.stroke();
    }

    /**
     * 草皮：把 1024x64 的草皮条切成 1 米一段，按地形坡度旋转着贴上去。
     * 一张贴图正好覆盖 32 米，所以每段 32 像素，永远不会出现半截。
     */
    function drawGrassFringe(points, first, last) {
        const img = GameAssets.get('assets/terrain-surface.png');
        if (!img) {
            return;
        }
        const TEX_METERS = 32;
        const pxPerMeter = img.width / TEX_METERS;
        const vScale = cam.scale * (1.6 / img.height);
        const anchorY = 46;
        let u = (((points[first].x % TEX_METERS) + TEX_METERS) % TEX_METERS) * pxPerMeter;

        for (let i = first; i < last; i++) {
            const p1 = points[i];
            const p2 = points[i + 1];
            const x1 = sx(p1.x);
            const y1 = sy(p1.y);
            const x2 = sx(p2.x);
            const y2 = sy(p2.y);
            const length = Math.hypot(x2 - x1, y2 - y1);
            if (length < 0.5) {
                continue;
            }
            ctx.save();
            ctx.translate(x1, y1);
            ctx.rotate(Math.atan2(y2 - y1, x2 - x1));
            ctx.drawImage(img, u, 0, pxPerMeter, img.height,
                0, -anchorY * vScale, length + 0.8, img.height * vScale);
            ctx.restore();

            u += pxPerMeter;
            if (u >= img.width - 0.01) {
                u = 0;
            }
        }
    }

    function drawItems() {
        const now = performance.now() / 1000;
        const leftWorld = cam.x - (view.w * 0.28) / cam.scale - 4;
        const rightWorld = cam.x + (view.w * 0.72) / cam.scale + 4;
        const coinImg = GameAssets.get('assets/coin.png');
        const fuelImg = GameAssets.get('assets/fuel.png');

        game.terrain.coins.forEach(function (coin) {
            if (coin.taken || coin.x < leftWorld || coin.x > rightWorld) {
                return;
            }
            const bob = Math.sin(now * 3 + coin.x) * 0.1;
            const cx = sx(coin.x);
            const cy = sy(coin.y + bob);
            const size = Math.max(10, cam.scale * 0.62);
            // 用横向压扁模拟旋转
            const spin = 0.34 + 0.66 * Math.abs(Math.cos(now * 2.2 + coin.x * 0.6));

            if (coinImg) {
                ctx.drawImage(coinImg, cx - (size * spin) / 2, cy - size / 2, size * spin, size);
                return;
            }
            const r = Math.max(5, cam.scale * 0.2);
            ctx.beginPath();
            ctx.arc(cx, cy, r, 0, Math.PI * 2);
            ctx.fillStyle = '#ffc63d';
            ctx.fill();
            ctx.lineWidth = Math.max(1.5, r * 0.28);
            ctx.strokeStyle = '#c98a12';
            ctx.stroke();
        });

        game.terrain.fuels.forEach(function (fuel) {
            if (fuel.taken || fuel.x < leftWorld || fuel.x > rightWorld) {
                return;
            }
            const cx = sx(fuel.x);
            const cy = sy(fuel.y);
            const size = Math.max(14, cam.scale * 0.92);
            if (fuelImg) {
                ctx.drawImage(fuelImg, cx - size / 2, cy - size / 2, size, size);
                return;
            }
            const w = Math.max(10, cam.scale * 0.36);
            const h = Math.max(14, cam.scale * 0.5);
            ctx.fillStyle = '#d9453a';
            ctx.fillRect(cx - w / 2, cy - h / 2, w, h);
            ctx.strokeStyle = '#7d1f18';
            ctx.lineWidth = 2;
            ctx.strokeRect(cx - w / 2, cy - h / 2, w, h);
        });
    }

    function drawWheels() {
        if (!game) {
            return;
        }
        const art = GameAssets.art(vehicleCode);
        if (art.hideWheels) {
            return;
        }
        const wheelImg = GameAssets.get(art.wheel);
        const diameter = Math.max(12, HillSim.WHEEL_RADIUS * 2 * cam.scale * (art.wheelScale || 1));

        for (let i = 0; i < game.wheels.length; i++) {
            const position = game.sampleWheel(i, renderAlpha);
            const angle = position.angle;
            ctx.save();
            ctx.translate(sx(position.x), sy(position.y));
            ctx.rotate(-angle);

            if (wheelImg) {
                ctx.drawImage(wheelImg, -diameter / 2, -diameter / 2, diameter, diameter);
                ctx.restore();
                continue;
            }

            const radius = diameter / 2;
            ctx.beginPath();
            ctx.arc(0, 0, radius, 0, Math.PI * 2);
            ctx.fillStyle = '#141a23';
            ctx.fill();
            ctx.beginPath();
            ctx.arc(0, 0, radius * 0.54, 0, Math.PI * 2);
            ctx.fillStyle = '#c3cfdf';
            ctx.fill();
            ctx.strokeStyle = '#74839a';
            ctx.lineWidth = Math.max(1, radius * 0.09);
            for (let k = 0; k < 4; k++) {
                const spoke = (k * Math.PI) / 4;
                ctx.beginPath();
                ctx.moveTo(0, 0);
                ctx.lineTo(Math.cos(spoke) * radius * 0.5, Math.sin(spoke) * radius * 0.5);
                ctx.stroke();
            }
            ctx.restore();
        }
    }

    function drawVehicle(position, angle, alpha, withShadow) {
        const art = GameAssets.art(vehicleCode);
        const image = GameAssets.get(art.body);

        ctx.save();
        ctx.translate(sx(position.x), sy(position.y));
        if (withShadow) {
            ctx.save();
            ctx.globalAlpha = 0.18;
            ctx.beginPath();
            ctx.ellipse(0, cam.scale * 0.62, cam.scale * 1.5, cam.scale * 0.2, 0, 0, Math.PI * 2);
            ctx.fillStyle = '#000';
            ctx.fill();
            ctx.restore();
        }
        ctx.globalAlpha = alpha;
        ctx.rotate(-angle);

        if (image) {
            const metersPerPixel = art.wheelSpan / art.archSpan;
            const sk = metersPerPixel * cam.scale;
            // 图片里的轮轴线要落在物理轮轴上（底盘中心下方 0.42 米），bodyOffset 用来微调
            const dx = (-image.width / 2) * sk;
            const dy = (0.42 - art.axleY * metersPerPixel - (art.bodyOffset || 0)) * cam.scale;
            ctx.drawImage(image, dx, dy, image.width * sk, image.height * sk);
        } else {
            ctx.scale(cam.scale, -cam.scale);
            roundRect(-1.05, -0.22, 2.1, 0.62, 0.16);
            ctx.fillStyle = VEHICLE_COLORS[vehicleCode] || '#e8a33d';
            ctx.fill();
            ctx.lineWidth = 0.05;
            ctx.strokeStyle = 'rgba(0,0,0,.35)';
            ctx.stroke();
            roundRect(-0.52, 0.38, 1.0, 0.44, 0.12);
            ctx.fillStyle = 'rgba(22, 32, 48, .92)';
            ctx.fill();
        }

        ctx.restore();
    }

    function drawGhost() {
        if (!ghost || !game || !ghost.samples || ghost.samples.length === 0) {
            return;
        }
        const sample = ghostSampleAt(game.state.elapsed * 1000);
        if (!sample) {
            return;
        }
        drawVehicle({ x: sample.x, y: sample.y }, sample.a, 0.38, false);
    }

    function ghostSampleAt(time) {
        const list = ghost.samples;
        if (time <= list[0].t) {
            return list[0];
        }
        if (time >= list[list.length - 1].t) {
            return list[list.length - 1];
        }
        let lo = 0;
        let hi = list.length - 1;
        while (lo + 1 < hi) {
            const mid = (lo + hi) >> 1;
            if (list[mid].t <= time) {
                lo = mid;
            } else {
                hi = mid;
            }
        }
        const a = list[lo];
        const b = list[hi];
        const span = b.t - a.t || 1;
        const k = (time - a.t) / span;
        return {
            x: a.x + (b.x - a.x) * k,
            y: a.y + (b.y - a.y) * k,
            a: a.a + (b.a - a.a) * k
        };
    }

    function roundRect(x, y, w, h, r) {
        const radius = Math.min(r, w / 2, h / 2);
        ctx.beginPath();
        ctx.moveTo(x + radius, y);
        ctx.lineTo(x + w - radius, y);
        ctx.quadraticCurveTo(x + w, y, x + w, y + radius);
        ctx.lineTo(x + w, y + h - radius);
        ctx.quadraticCurveTo(x + w, y + h, x + w - radius, y + h);
        ctx.lineTo(x + radius, y + h);
        ctx.quadraticCurveTo(x, y + h, x, y + h - radius);
        ctx.lineTo(x, y + radius);
        ctx.quadraticCurveTo(x, y, x + radius, y);
        ctx.closePath();
    }

    // ---------------- HUD ----------------

    function updateHud() {
        if (!game) {
            return;
        }
        const state = game.state;
        const distance = Math.floor(state.distance);
        if (distance !== lastHud.d) {
            distanceEl.textContent = distance;
            lastHud.d = distance;
        }
        if (state.coins + earnedAirBonus !== lastHud.c) {
            const gained = state.coins - (lastHud.collected || 0);
            lastHud.collected = state.coins;
            lastHud.c = state.coins + earnedAirBonus;
            coinsEl.textContent = lastHud.c;
            // 吃金币的音高会连击递增，掉帧时一次最多补 3 声
            for (let i = 0; i < Math.min(3, Math.max(0, gained)); i++) {
                Sound.play('coin');
            }
        }
        const speed = Math.round(state.speed * 3.6);
        if (speed !== lastHud.s) {
            speedEl.textContent = speed;
            lastHud.s = speed;
        }
        const seconds = Math.floor(state.elapsed);
        if (seconds !== lastHud.t) {
            timeEl.textContent = seconds;
            lastHud.t = seconds;
        }
        const fuelPercent = Math.max(0, Math.min(100, Math.round((state.fuel / MAX_FUEL) * 100)));
        if (fuelPercent !== lastHud.f) {
            fuelTextEl.textContent = fuelPercent + '%';
            fuelFillEl.style.width = fuelPercent + '%';
            fuelFillEl.classList.toggle('low', fuelPercent <= 25);
            lastHud.f = fuelPercent;
        }
        // 腾空时亮一下提示，让玩家知道现在方向键是在调姿态
        if (state.grounded !== lastHud.air) {
            airBadge.hidden = state.grounded;
            lastHud.air = state.grounded;
        }
        if (state.coins > lastHud.coins) {
            Sound.play('coin');
            lastHud.coins = state.coins;
        }
        if (state.fuel > lastHud.fuel + 1) {
            Sound.play('fuel');
        }
        lastHud.fuel = state.fuel;

        // 距离下一个油桶还有多少米
        const nextFuel = game.nextFuelDistance();
        const roundedFuel = nextFuel === null ? null : Math.round(nextFuel);
        if (roundedFuel !== lastHud.fuelNext) {
            lastHud.fuelNext = roundedFuel;
            if (roundedFuel === null) {
                fuelNextTextEl.textContent = '前方已无油桶';
                fuelNextEl.classList.add('empty');
            } else {
                fuelNextTextEl.textContent = '下一个油桶 ' + roundedFuel + ' m';
                fuelNextEl.classList.remove('empty');
            }
        }
    }

    // ---------------- 结算 ----------------

    const REASON_TEXT = {
        flip: '翻车了，车没能翻回来',
        fuel: '油烧光了',
        fell: '掉出地图了',
        stuck: '卡住了，车动不了',
        finish: '跑完了整张地图'
    };

    async function endRun() {
        if (finishing) {
            return;
        }
        finishing = true;
        running = false;

        const state = game.state;
        Sound.stopEngine();
        if (state.overReason === 'flip' || state.overReason === 'fell') {
            Sound.play('crash');
        }
        resultTitle.textContent = '本局结束';
        resultReason.textContent = REASON_TEXT[state.overReason] || '本局结束';
        resultDistance.textContent = UI.fmt(state.distance, 1);
        resultReward.textContent = '结算中…';
        resultRank.textContent = '—';
        resultBest.textContent = '—';
        resultOverlay.hidden = false;

        const payload = {
            distance: UI.round(state.distance, 1),
            coins: state.coins,
            durationMs: Math.round(state.elapsed * 1000),
            maxSpeed: UI.round(state.maxSpeedReached, 2),
            airTimeMs: Math.round(state.totalAirTime * 1000),
            flips: state.flipCount,
            samples: game.samples.slice(0, 2000)
        };

        try {
            const result = await API.post('/api/runs/' + runId + '/finish', payload);
            resultReward.textContent = '+' + result.reward;
            resultRank.textContent = '#' + result.rank;
            resultBest.textContent = UI.fmt(result.bestDistance, 1);
            if (result.airBonus || result.flipBonus) {
                resultBonus.hidden = false;
                resultBonus.textContent = '滞空 ' + (result.airTimeMs / 1000).toFixed(1) + 's 奖励 +'
                    + result.airBonus + '　翻转 ×' + result.flips + ' 奖励 +' + result.flipBonus;
            }
            if (result.newBest) {
                resultTitle.textContent = '新纪录！';
            }
        } catch (error) {
            resultTitle.textContent = '成绩未通过校验';
            resultReason.textContent = error.message;
            resultReward.textContent = '+0';
            resultBest.textContent = '—';
        }
    }

    // ---------------- 交互 ----------------

    function setPaused(value) {
        if (!game || finishing) {
            return;
        }
        paused = value;
        pauseOverlay.hidden = !value;
        if (!value) {
            accumulator = 0;
        }
    }

    function bindInput() {
        window.addEventListener('keydown', function (event) {
            if (['ArrowRight', 'ArrowLeft', 'ArrowUp', 'ArrowDown', 'Space'].indexOf(event.code) >= 0) {
                event.preventDefault();
            }
            if (event.code === 'ArrowRight' || event.code === 'KeyD') {
                input.throttle = true;
            }
            if (event.code === 'ArrowLeft' || event.code === 'KeyA') {
                input.brake = true;
            }
            if ((event.code === 'Space' || event.code === 'Escape') && running) {
                setPaused(!paused);
            }
        });

        window.addEventListener('keyup', function (event) {
            if (event.code === 'ArrowRight' || event.code === 'KeyD') {
                input.throttle = false;
            }
            if (event.code === 'ArrowLeft' || event.code === 'KeyA') {
                input.brake = false;
            }
        });

        // 切到别的标签页时自动暂停，避免回来发现车已经翻了
        document.addEventListener('visibilitychange', function () {
            if (document.hidden && running && !finishing) {
                setPaused(true);
            }
        });

        document.getElementById('pause-btn').addEventListener('click', function () {
            setPaused(!paused);
        });

        const soundBtn = document.getElementById('sound-btn');
        const refreshSoundIcon = function () {
            soundBtn.textContent = Sound.enabled ? '🔊' : '🔇';
        };
        soundBtn.addEventListener('click', function () {
            Sound.setEnabled(!Sound.enabled);
            refreshSoundIcon();
            if (Sound.enabled) {
                // 已经打过火就直接恢复引擎，没打过火就等玩家按键
                if (engineStarted) {
                    Sound.startEngine();
                }
            }
        });
        refreshSoundIcon();
        document.getElementById('restart-btn').addEventListener('click', function () {
            location.reload();
        });
        document.getElementById('back-btn').addEventListener('click', function () {
            location.href = 'garage.html';
        });
        resumeBtn.addEventListener('click', function () {
            setPaused(false);
        });
        pauseBackBtn.addEventListener('click', function () {
            location.href = 'garage.html';
        });
        againBtn.addEventListener('click', function () {
            location.reload();
        });
        resultBackBtn.addEventListener('click', function () {
            location.href = 'garage.html';
        });
    }
})();
