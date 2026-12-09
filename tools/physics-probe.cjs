/**
 * 手感探针：不靠肉眼，用数字看车的加速、极速、下坡滑行和空中姿态控制。
 * 用法：node tools/physics-probe.cjs
 *
 * 里面有两个"自动驾驶"：
 *   dumb  —— 全程踩死油门，用来测极限（会因为在空中乱翻而摔车，这是正常现象）
 *   smart —— 地上踩油门，空中自动调平，模拟一个正常玩家的操作
 */
const path = require('path');
const planck = require(path.join(__dirname, '..', 'src', 'main', 'resources', 'static', 'lib', 'planck.min.js'));
const createSim = require(path.join(__dirname, '..', 'src', 'main', 'resources', 'static', 'js', 'sim.js'));
const sim = createSim(planck);

const JEEP = { torque: 24, grip: 1.05, maxSpeed: 22, suspension: 1 };
const TRUCK = { torque: 34, grip: 1.15, maxSpeed: 25, suspension: 1 };
const BIKE = { torque: 20, grip: 0.95, maxSpeed: 30, suspension: 1 };
const DT = 1 / 60;

function newGame(stats, difficulty, seed) {
    const terrain = sim.createTerrain(seed || 1301, { difficulty: difficulty });
    return sim.createGame({ terrain: terrain, stats: stats });
}

function normalizeAngle(a) {
    return Math.atan2(Math.sin(a), Math.cos(a));
}

function smartInput(state) {
    if (state.grounded) {
        return { throttle: true };
    }
    const angle = normalizeAngle(state.angle);
    if (angle > 0.15) {
        return { brake: true };      // 车头朝上，压头
    }
    if (angle < -0.15) {
        return { throttle: true };   // 车头朝下，抬头
    }
    return {};
}

function run(stats, difficulty, seconds, pilot, seed) {
    const game = newGame(stats, difficulty, seed);
    let t = 0;
    while (t < seconds && !game.state.over) {
        game.update(DT, pilot === 'smart' ? smartInput(game.state) : { throttle: true });
        t += DT;
    }
    return { game: game, time: t };
}

console.log('--- 加速（难度 1，平地起步）---');
[['jeep', JEEP], ['truck', TRUCK], ['bike', BIKE]].forEach(function (entry) {
    const game = newGame(entry[1], 1);
    let t = 0;
    let half = null;
    let ninety = null;
    while (t < 20 && !game.state.over) {
        game.update(DT, { throttle: true });
        t += DT;
        if (half === null && game.state.speed >= entry[1].maxSpeed * 0.5) {
            half = t;
        }
        if (ninety === null && game.state.speed >= entry[1].maxSpeed * 0.9) {
            ninety = t;
        }
    }
    console.log('  ' + entry[0].padEnd(6)
        + '0→50% ' + (half === null ? '--' : half.toFixed(2)) + 's'
        + '   0→90% ' + (ninety === null ? '--' : ninety.toFixed(2)) + 's');
});

console.log('\n--- 正常玩家（空中会调平）能跑多远 ---');
[['jeep', JEEP], ['truck', TRUCK], ['bike', BIKE]].forEach(function (entry) {
    const line = [1, 2, 3].map(function (difficulty) {
        const r = run(entry[1], difficulty, 150, 'smart');
        return '难度' + difficulty + ' ' + r.game.state.distance.toFixed(0) + 'm/' + r.time.toFixed(0) + 's'
            + '(' + (r.game.state.overReason || '未结束') + ')';
    });
    console.log('  ' + entry[0].padEnd(6) + line.join('  '));
});

console.log('\n--- 全程踩死油门（极限测试）---');
[['jeep', JEEP], ['truck', TRUCK]].forEach(function (entry) {
    const line = [1, 2, 3].map(function (difficulty) {
        const r = run(entry[1], difficulty, 150, 'dumb');
        return '难度' + difficulty + ' ' + r.game.state.distance.toFixed(0) + 'm';
    });
    console.log('  ' + entry[0].padEnd(6) + line.join('  '));
});

console.log('\n--- 下坡会不会被电机当刹车拽住 ---');
(function downhill() {
    const game = newGame(JEEP, 1);
    let overMaxFrames = 0;
    let peak = 0;
    for (let i = 0; i < 60 * 60 && !game.state.over; i++) {
        game.update(DT, smartInput(game.state));
        if (game.state.grounded && game.state.speed > JEEP.maxSpeed * 1.03) {
            overMaxFrames++;
        }
        peak = Math.max(peak, game.state.speed);
    }
    console.log('  超过标称极速的帧数 ' + overMaxFrames + '，最高 ' + peak.toFixed(1) + ' m/s');
})();

console.log('\n--- 空中姿态控制 ---');

function runToAir(difficulty) {
    const game = newGame(JEEP, difficulty, 2711);
    let frames = 0;
    while (frames < 60 * 180 && !game.state.over) {
        game.update(DT, { throttle: true });
        frames++;
        if (game.state.elapsed > 3 && !game.state.grounded) {
            return game;
        }
    }
    return null;
}

function airDelta(input, seconds) {
    const game = runToAir(2);
    if (!game) {
        return null;
    }
    const angle0 = game.state.angle;
    const steps = Math.round(seconds / DT);
    for (let i = 0; i < steps && !game.state.over; i++) {
        game.update(DT, input);
    }
    return game.state.angle - angle0;
}

const gas = airDelta({ throttle: true }, 0.7);
const brake = airDelta({ brake: true }, 0.7);
const coast = airDelta({}, 0.7);
console.log('  油门 0.7s  Δ角度 ' + gas.toFixed(2) + ' rad（正数 = 抬头）');
console.log('  刹车 0.7s  Δ角度 ' + brake.toFixed(2) + ' rad（负数 = 压头）');
console.log('  不操作 0.7s Δ角度 ' + coast.toFixed(2) + ' rad');
