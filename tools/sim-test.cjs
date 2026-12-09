/**
 * 物理回归测试：不开浏览器，直接在 node 里跑，检查车能跑、能爬坡、不会乱翻。
 * 用法： node tools/sim-test.cjs
 *
 * 说明：现在空中可以用油门/刹车控制俯仰，所以"全程踩死油门"会因为在空中
 * 一直抬头而摔车——这是设计如此（和原版一致）。回归测试用"空中会自动调平"
 * 的驾驶策略来判断车本身是否正常。
 */
const path = require('path');
const planck = require(path.join(__dirname, '..', 'src', 'main', 'resources', 'static', 'lib', 'planck.min.js'));
const createSim = require(path.join(__dirname, '..', 'src', 'main', 'resources', 'static', 'js', 'sim.js'));

const sim = createSim(planck);
const DT = 1 / 60;
const JEEP = { torque: 24, grip: 1.05, maxSpeed: 22, suspension: 1 };
const TRUCK = { torque: 34, grip: 1.15, maxSpeed: 25, suspension: 1 };
const BIKE = { torque: 20, grip: 0.95, maxSpeed: 30, suspension: 1 };

let failed = 0;

function check(label, condition, detail) {
    if (condition) {
        console.log('  \u2713 ' + label + (detail ? '  (' + detail + ')' : ''));
    } else {
        failed++;
        console.log('  \u2717 ' + label + (detail ? '  -> ' + detail : ''));
    }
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
        return { brake: true };
    }
    if (angle < -0.15) {
        return { throttle: true };
    }
    return {};
}

function run(stats, difficulty, seconds, pilot) {
    const terrain = sim.createTerrain(1301, { difficulty: difficulty });
    const game = sim.createGame({ terrain: terrain, stats: stats });
    let t = 0;
    while (t < seconds && !game.state.over) {
        game.update(DT, pilot === 'smart' ? smartInput(game.state) : { throttle: true });
        t += DT;
    }
    return { game: game, time: t };
}

console.log('\n== 正常驾驶（空中自动调平）==');
[[['jeep', JEEP]], [['truck', TRUCK]], [['bike', BIKE]]].forEach(function (entry) {
    const name = entry[0][0];
    const stats = entry[0][1];
    const r = run(stats, 1, 90, 'smart');
    check(name + ' 90 秒内跑过 500 米', r.game.state.distance > 500,
        r.game.state.distance.toFixed(0) + ' m / ' + r.time.toFixed(0) + ' s / ' + (r.game.state.overReason || '进行中'));
    check(name + ' 数值没有发散', Number.isFinite(r.game.state.x) && Number.isFinite(r.game.state.angle));
});

console.log('\n== 硬地形 ==');
const hard = run(JEEP, 3, 60, 'smart');
check('难度 3 也能前进', hard.game.state.distance > 200,
    hard.game.state.distance.toFixed(0) + ' m / ' + (hard.game.state.overReason || '进行中'));

console.log('\n== 静止与滑行 ==');
(function idle() {
    const terrain = sim.createTerrain(1301, { difficulty: 1 });
    const game = sim.createGame({ terrain: terrain, stats: JEEP });
    for (let i = 0; i < 600; i++) {
        game.update(DT, {});
    }
    check('不踩油门不会自己跑', game.state.distance < 3, game.state.distance.toFixed(2) + ' m');
})();

(function coast() {
    const terrain = sim.createTerrain(1301, { difficulty: 1 });
    const game = sim.createGame({ terrain: terrain, stats: JEEP });
    let t = 0;
    while (t < 5) {
        game.update(DT, { throttle: true });
        t += DT;
    }
    const atGas = game.state.distance;
    while (t < 10) {
        game.update(DT, { throttle: false });
        t += DT;
    }
    check('松油门后车还能滑行一段', game.state.distance > atGas + 20,
        atGas.toFixed(0) + ' m -> ' + game.state.distance.toFixed(0) + ' m');
})();

console.log('\n== 空中姿态控制 ==');
(function air() {
    function toAir() {
        const terrain = sim.createTerrain(2711, { difficulty: 2 });
        const game = sim.createGame({ terrain: terrain, stats: JEEP });
        let frames = 0;
        while (frames < 60 * 120 && !game.state.over) {
            game.update(DT, { throttle: true });
            frames++;
            if (game.state.elapsed > 3 && !game.state.grounded) {
                return game;
            }
        }
        return null;
    }

    const gas = toAir();
    const brake = toAir();
    if (!gas || !brake) {
        check('能找到腾空时刻', false);
        return;
    }
    const gasStart = gas.state.angle;
    const brakeStart = brake.state.angle;
    for (let i = 0; i < 42; i++) {
        gas.update(DT, { throttle: true });
        brake.update(DT, { brake: true });
    }
    check('空中按油门会抬头', gas.state.angle - gasStart > 0.5,
        (gas.state.angle - gasStart).toFixed(2) + ' rad');
    check('空中按刹车会压头', brake.state.angle - brakeStart < -0.5,
        (brake.state.angle - brakeStart).toFixed(2) + ' rad');
})();

console.log('\n== 确定性 ==');
(function deterministic() {
    const a = sim.createTerrain(1301, { difficulty: 2 });
    const b = sim.createTerrain(1301, { difficulty: 2 });
    const same = a.points.length === b.points.length
        && a.points.every(function (p, i) {
            return p.y === b.points[i].y;
        });
    check('同一个种子生成同一张图', same, a.points.length + ' 个采样点');
    const c = sim.createTerrain(1302, { difficulty: 2 });
    const different = c.points.some(function (p, i) {
        return p.y !== a.points[i].y;
    });
    check('不同种子生成不同地形', different);
})();

console.log('\n结果：' + (failed === 0 ? '全部通过' : failed + ' 项失败'));
process.exit(failed === 0 ? 0 : 1);
