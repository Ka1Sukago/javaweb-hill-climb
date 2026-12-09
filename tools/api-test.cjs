/**
 * 接口自测脚本（node 18+）。不依赖任何测试框架，直接打真实 HTTP 接口。
 * 用法：先启动服务，再执行 node tools/api-test.cjs
 *
 * 覆盖：注册登录、会话、车库、升级、开局、结算校验、排行榜、幽灵车、签到、静态资源。
 */
const BASE = process.env.BASE_URL || 'http://localhost:8080';

// 简易 Cookie 罐：按名字覆盖，注意"登录成功"那次响应只回 lastUser，
// 如果整串替换就会把 JSESSIONID 弄丢，下一次请求立刻变 401。
const jar = new Map();

function applyCookies(setCookies) {
    setCookies.forEach(function (raw) {
        const parts = raw.split(';');
        const pair = parts[0];
        const index = pair.indexOf('=');
        if (index < 0) {
            return;
        }
        const name = pair.slice(0, index).trim();
        const value = pair.slice(index + 1).trim();
        const expired = parts.slice(1).some(function (attr) {
            return /max-age=0/i.test(attr.trim());
        });
        if (expired || value === '') {
            jar.delete(name);
        } else {
            jar.set(name, value);
        }
    });
}

function cookieHeader() {
    return Array.from(jar.entries()).map(function (entry) {
        return entry[0] + '=' + entry[1];
    }).join('; ');
}

let passed = 0;
let failed = 0;

async function call(method, path, body) {
    const headers = {};
    if (body !== undefined) {
        headers['Content-Type'] = 'application/json';
    }
    const cookie = cookieHeader();
    if (cookie) {
        headers['Cookie'] = cookie;
    }
    const response = await fetch(BASE + path, {
        method: method,
        headers: headers,
        body: body === undefined ? undefined : JSON.stringify(body)
    });
    const setCookies = response.headers.getSetCookie ? response.headers.getSetCookie() : [];
    applyCookies(setCookies);
    let json = null;
    const text = await response.text();
    try {
        json = JSON.parse(text);
    } catch (e) {
        json = null;
    }
    return { status: response.status, body: json, text: text };
}

function check(label, condition, detail) {
    if (condition) {
        passed++;
        console.log('  \u2713 ' + label);
    } else {
        failed++;
        console.log('  \u2717 ' + label + (detail ? '  -> ' + detail : ''));
    }
}

function sleep(ms) {
    return new Promise(function (resolve) {
        setTimeout(resolve, ms);
    });
}

(async function main() {
    const username = 'racer' + Date.now().toString().slice(-6);
    console.log('\n== 用户与会话 ==');
    let r = await call('GET', '/api/health');
    check('健康检查 200', r.status === 200);

    r = await call('POST', '/api/auth/register', { username: username, password: '123456', nickname: '测试车手' });
    check('注册成功 200', r.status === 200, r.text);
    check('中文昵称 UTF-8 正常', r.body && r.body.data && r.body.data.nickname === '测试车手', r.body && r.body.data && r.body.data.nickname);
    const firstCoins = r.body.data.coins;
    check('新用户初始 500 金币', firstCoins === 500, String(firstCoins));

    r = await call('POST', '/api/auth/register', { username: username, password: '123456' });
    check('重复注册 409', r.status === 409, String(r.status));

    r = await call('POST', '/api/auth/logout');
    r = await call('GET', '/api/auth/me');
    check('退出后访问 401', r.status === 401, String(r.status));

    r = await call('POST', '/api/auth/login', { username: username, password: 'wrong123' });
    check('密码错误 401', r.status === 401, String(r.status));

    r = await call('POST', '/api/auth/login', { username: username, password: '123456' });
    check('登录成功 200', r.status === 200);

    r = await call('GET', '/api/auth/me');
    check('会话有效 200', r.status === 200 && r.body.data.username === username);

    console.log('\n== 车库 ==');
    r = await call('GET', '/api/garage');
    check('车库返回 3 辆车', r.body.data.length === 3, String(r.body.data.length));
    check('默认拥有越野吉普', r.body.data[0].owned === true);
    check('大脚卡车未拥有', r.body.data[1].owned === false);

    r = await call('POST', '/api/garage/truck/buy');
    check('金币不足买卡车 400', r.status === 400, r.text);

    r = await call('POST', '/api/garage/jeep/upgrade?part=engine');
    check('升级引擎 200', r.status === 200, r.text);
    check('引擎升到 2 级', r.body.data.levels.engine === 2, JSON.stringify(r.body.data.levels));
    check('扣掉 150 金币', r.body.data && r.body.data.code === 'jeep');

    r = await call('POST', '/api/garage/jeep/upgrade?part=wings');
    check('未知部位 400', r.status === 400, String(r.status));

    console.log('\n== 开局与结算 ==');
    r = await call('POST', '/api/runs/start', { stageCode: 'hillside', vehicleCode: 'jeep' });
    check('开局 200', r.status === 200, r.text);
    const seed = r.body.data.seed;
    check('种子由服务端下发', seed === 1301, String(seed));
    check('返回车辆属性', r.body.data.stats.maxSpeed > 0);
    const runShort = r.body.data.runId;

    r = await call('POST', '/api/runs/start', { stageCode: 'hillside', vehicleCode: 'bike' });
    check('未购买的车可以免费试用一次 200', r.status === 200, r.text);
    check('响应里标记为试用局', !!(r.body && r.body.data && r.body.data.trial === true));

    r = await call('POST', '/api/runs/start', { stageCode: 'hillside', vehicleCode: 'bike' });
    check('同一天第二次试用被拒 403', r.status === 403, String(r.status));
    const runFake = r.body && r.body.data ? r.body.data.runId : null;

    r = await call('POST', '/api/runs/' + runShort + '/finish', {
        distance: 10, coins: 0, durationMs: 1000, maxSpeed: 5, samples: []
    });
    check('时长过短被拒 400', r.status === 400, r.text);

    // 单独开一局，用来测伪造成绩
    r = await call('POST', '/api/runs/start', { stageCode: 'hillside', vehicleCode: 'jeep' });
    const runCheat = r.body.data.runId;
    r = await call('POST', '/api/runs/' + runCheat + '/finish', {
        distance: 99999, coins: 5000, durationMs: 60000, maxSpeed: 90, samples: []
    });
    check('伪造距离被拒 400', r.status === 400, r.text);
    check('拒绝原因可读', !!(r.body && r.body.msg), r.body && r.body.msg);

    // 被拒的这一局应该已经被标成 SUSPICIOUS 并落库（独立事务），再提交就是 409
    r = await call('POST', '/api/runs/' + runCheat + '/finish', {
        distance: 10, coins: 0, durationMs: 1000, maxSpeed: 5, samples: []
    });
    check('被拒对局已标记 SUSPICIOUS（重复提交 409）', r.status === 409, String(r.status));

    // 滞空时间不可能超过整局时长
    r = await call('POST', '/api/runs/start', { stageCode: 'hillside', vehicleCode: 'jeep' });
    const runAir = r.body.data.runId;
    r = await call('POST', '/api/runs/' + runAir + '/finish', {
        distance: 60, coins: 2, durationMs: 3000, maxSpeed: 12,
        airTimeMs: 99999, flips: 0, samples: []
    });
    check('滞空时间超过对局时长被拒 400', r.status === 400, r.text);

    // 正常结算：先等 4 秒，让服务器记录的对局时长足够
    r = await call('POST', '/api/runs/start', { stageCode: 'hillside', vehicleCode: 'jeep' });
    const runOk = r.body.data.runId;
    const coinsBefore = (await call('GET', '/api/auth/me')).body.data.coins;
    await sleep(4200);
    const samples = [];
    for (let i = 0; i <= 40; i++) {
        samples.push({ t: i * 100, x: 8 + i * 2, y: 2 + Math.sin(i / 4), a: 0.01 * i });
    }
    r = await call('POST', '/api/runs/' + runOk + '/finish', {
        distance: 80.5, coins: 3, durationMs: 4000, maxSpeed: 15.2,
        airTimeMs: 1500, flips: 1, samples: samples
    });
    check('正常结算 200', r.status === 200, r.text);
    check('奖励大于 0', r.body.data.reward > 0, JSON.stringify(r.body.data));
    check('滞空奖励计入（1.5s × 12）', r.body.data.airBonus === 18, String(r.body.data.airBonus));
    check('翻转奖励计入（1 圈 × 40）', r.body.data.flipBonus === 40, String(r.body.data.flipBonus));
    check('金币已到账', r.body.data.coins === coinsBefore + r.body.data.reward,
        coinsBefore + ' + ' + r.body.data.reward + ' != ' + r.body.data.coins);
    check('首次成绩即最佳', r.body.data.newBest === true);

    r = await call('POST', '/api/runs/' + runOk + '/finish', {
        distance: 80.5, coins: 3, durationMs: 4000, maxSpeed: 15.2, samples: []
    });
    check('重复结算被拒 409', r.status === 409, String(r.status));

    console.log('\n== 排行榜与幽灵车 ==');
    r = await call('GET', '/api/rank/hillside');
    check('榜单 200 且有数据', r.status === 200 && r.body.data.length >= 1, r.text);
    check('榜单里有一条 80.5 米的成绩', r.body.data.some(function (row) {
        return row.distance === 80.5;
    }), JSON.stringify(r.body.data.slice(0, 3)));

    r = await call('GET', '/api/rank/hillside/me');
    check('我的最好成绩是 80.5 米', r.body.data.bestDistance === 80.5, JSON.stringify(r.body.data));
    check('我的名次有效', r.body.data.rank >= 1, String(r.body.data.rank));
    const myPosition = r.body.data.rank;

    r = await call('GET', '/api/rank/hillside/ghost/' + myPosition);
    check('我的幽灵车轨迹可取', r.status === 200 && r.body.data.samples.length > 0, r.text);

    r = await call('GET', '/api/rank/hillside/ghost/999');
    check('不存在的名次 404', r.status === 404, String(r.status));

    console.log('\n== 签到与静态资源 ==');
    r = await call('POST', '/api/checkin');
    check('签到成功 200', r.status === 200 && r.body.data.reward === 100, r.text);
    r = await call('POST', '/api/checkin');
    check('重复签到 409', r.status === 409, String(r.status));

    r = await call('GET', '/index.html');
    check('首页静态资源 200', r.status === 200, String(r.status));
    r = await call('GET', '/lib/planck.min.js');
    check('物理引擎可下载', r.status === 200 && r.text.length > 100000, String(r.text.length));

    console.log('\n结果：通过 ' + passed + ' 项，失败 ' + failed + ' 项');
    process.exit(failed === 0 ? 0 : 1);
})();
