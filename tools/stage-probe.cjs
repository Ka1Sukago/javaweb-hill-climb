/**
 * 关卡物理对比：把三张图的手感用数字摆出来。
 * 用法：node tools/stage-probe.cjs
 */
const path = require('path');
const planck = require(path.join(__dirname, '..', 'src', 'main', 'resources', 'static', 'lib', 'planck.min.js'));
const createSim = require(path.join(__dirname, '..', 'src', 'main', 'resources', 'static', 'js', 'sim.js'));
const sim = createSim(planck);

const DT = 1 / 60;
const JEEP = { torque: 24, grip: 1.05, maxSpeed: 22, suspension: 1 };

const STAGES = {
    hillside: { gravity: 9.8, grip: 1.0, rollingResistance: 0.03, roughness: 1.0, seed: 1301, difficulty: 1 },
    desert: { gravity: 9.8, grip: 0.7, rollingResistance: 0.16, roughness: 1.3, seed: 2711, difficulty: 2 },
    moon: { gravity: 3.2, grip: 0.85, rollingResistance: 0.02, roughness: 1.6, seed: 4409, difficulty: 3 }
};

function build(stage) {
    const terrain = sim.createTerrain(stage.seed, { difficulty: stage.difficulty, roughness: stage.roughness });
    return sim.createGame({ terrain: terrain, stats: JEEP, physics: stage });
}

console.log('=== 加速与滑行 ===');
for (const [name, stage] of Object.entries(STAGES)) {
    const game = build(stage);
    let t = 0;
    let ninety = null;
    while (t < 8) {
        game.update(DT, { throttle: true });
        t += DT;
        if (ninety === null && game.state.speed >= 22 * 0.9) ninety = t;
    }
    const atGas = game.state.speed;
    for (let i = 0; i < 60 * 3; i++) game.update(DT, {});
    const afterCoast = game.state.speed;
    console.log(
        name.padEnd(9),
        '0→90% ' + (ninety === null ? '--' : ninety.toFixed(2) + 's').padStart(6),
        '油门 8s 末速 ' + atGas.toFixed(1).padStart(5),
        '滑行 3s 后 ' + afterCoast.toFixed(1).padStart(5),
        '掉速 ' + (atGas - afterCoast).toFixed(1).padStart(5)
    );
}

console.log('\n=== 滞空 ===');
for (const [name, stage] of Object.entries(STAGES)) {
    const game = build(stage);
    let air = 0;
    let maxAir = 0;
    let jumps = 0;
    let wasGrounded = true;
    let peak = game.state.y;
    for (let i = 0; i < 60 * 12; i++) {
        game.update(DT, { throttle: true });
        if (!game.state.grounded) {
            air += DT;
            if (wasGrounded) jumps++;
            peak = Math.max(peak, game.state.y - game.terrain.heightAt(game.state.x));
        } else {
            maxAir = Math.max(maxAir, air);
            air = 0;
        }
        wasGrounded = game.state.grounded;
    }
    console.log(
        name.padEnd(9),
        '12s 内起跳 ' + String(jumps).padStart(2) + ' 次',
        '最长滞空 ' + maxAir.toFixed(2).padStart(5) + 's',
        '最大离地高度 ' + peak.toFixed(1) + 'm'
    );
}

console.log('\n=== 起伏程度（同一段路的垂直落差）===');
for (const [name, stage] of Object.entries(STAGES)) {
    const terrain = sim.createTerrain(stage.seed, { difficulty: stage.difficulty, roughness: stage.roughness });
    let min = Infinity;
    let max = -Infinity;
    let path = 0;
    let prev = terrain.heightAt(0);
    for (let x = 0; x <= 600; x += 1) {
        const h = terrain.heightAt(x);
        min = Math.min(min, h);
        max = Math.max(max, h);
        path += Math.abs(h - prev);
        prev = h;
    }
    console.log(name.padEnd(9), '600m 内高差 ' + (max - min).toFixed(1).padStart(5) + 'm',
        '累计起伏 ' + path.toFixed(0).padStart(5) + 'm');
}

console.log('\n=== 加速时的车身抬头（平地，2 秒油门）===');
for (const [name, stage] of Object.entries(STAGES)) {
    const game = build(stage);
    let t = 0;
    let sum = 0;
    let samples = 0;
    while (t < 2) {
        game.update(DT, { throttle: true });
        t += DT;
        if (game.state.grounded) {
            sum += game.state.angle;
            samples++;
        }
    }
    console.log(name.padEnd(9), '平均车身角 ' + (samples ? (sum / samples).toFixed(3) : '--') + ' rad');
}
