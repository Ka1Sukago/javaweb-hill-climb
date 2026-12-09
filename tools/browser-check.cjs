/**
 * 用无头 Chrome 做真实的端到端检查：登录 → 车库 → 跑一局 → 排行榜，并截图。
 * 需要先启动服务，再启动带 --remote-debugging-port 的 Chrome。
 *
 * 用法：node tools/browser-check.cjs [debugPort] [outDir]
 */
const fs = require('fs');
const path = require('path');
const http = require('http');

const PORT = Number(process.argv[2] || 9333);
const OUT_DIR = process.argv[3] || path.join(__dirname, '..', 'screenshots');

const events = [];
let nextId = 0;
const pending = new Map();
let ws;

function sleep(ms) {
    return new Promise(function (resolve) {
        setTimeout(resolve, ms);
    });
}

function httpJson(method, urlPath) {
    return new Promise(function (resolve, reject) {
        const request = http.request({
            host: '127.0.0.1',
            port: PORT,
            path: urlPath,
            method: method
        }, function (response) {
            let data = '';
            response.on('data', function (chunk) {
                data += chunk;
            });
            response.on('end', function () {
                try {
                    resolve(JSON.parse(data));
                } catch (e) {
                    resolve(data);
                }
            });
        });
        request.on('error', reject);
        request.end();
    });
}

function send(method, params) {
    return new Promise(function (resolve, reject) {
        const id = ++nextId;
        pending.set(id, { resolve: resolve, reject: reject });
        ws.send(JSON.stringify({ id: id, method: method, params: params || {} }));
        setTimeout(function () {
            if (pending.has(id)) {
                pending.delete(id);
                reject(new Error('CDP 超时: ' + method));
            }
        }, 20000);
    });
}

async function evaluate(expression) {
    const result = await send('Runtime.evaluate', {
        expression: expression,
        awaitPromise: true,
        returnByValue: true
    });
    if (result.exceptionDetails) {
        throw new Error('页面执行异常: ' + JSON.stringify(result.exceptionDetails.exception));
    }
    return result.result.value;
}

function check(label, condition, detail) {
    if (condition) {
        console.log('  \u2713 ' + label);
        return true;
    }
    console.log('  \u2717 ' + label + (detail !== undefined ? '  -> ' + detail : ''));
    return false;
}

async function shot(name) {
    const result = await send('Page.captureScreenshot', { format: 'png', captureBeyondViewport: false });
    const file = path.join(OUT_DIR, name);
    fs.mkdirSync(OUT_DIR, { recursive: true });
    fs.writeFileSync(file, Buffer.from(result.data, 'base64'));
    console.log('  \u2713 截图 ' + name + ' (' + Math.round(fs.statSync(file).size / 1024) + ' KB)');
}

async function navigate(url, waitMs) {
    await send('Page.navigate', { url: url });
    await sleep(waitMs || 1500);
}

(async function main() {
    // 找到一个可调试的页面
    let targets = await httpJson('GET', '/json/list');
    let page = targets.find(function (t) {
        return t.type === 'page';
    });
    if (!page) {
        page = await httpJson('PUT', '/json/new?about:blank');
    }

    ws = new WebSocket(page.webSocketDebuggerUrl);
    await new Promise(function (resolve, reject) {
        ws.onopen = resolve;
        ws.onerror = reject;
    });
    ws.onmessage = function (event) {
        const message = JSON.parse(event.data);
        if (message.id && pending.has(message.id)) {
            const entry = pending.get(message.id);
            pending.delete(message.id);
            if (message.error) {
                entry.reject(new Error(message.error.message));
            } else {
                entry.result = message.result;
                entry.resolve(message.result);
            }
        } else if (message.method) {
            events.push(message);
        }
    };

    await send('Page.enable');
    await send('Runtime.enable');
    await send('Log.enable');

    console.log('\n== 登录与注册 ==');
    const username = 'web' + Date.now().toString().slice(-6);
    await navigate('http://localhost:8080/login.html', 1800);
    const title = await evaluate('document.title');
    check('登录页标题正确', String(title).indexOf('登山赛车') >= 0, title);
    check('样式已生效', await evaluate("getComputedStyle(document.querySelector('.auth-card')).borderRadius") === '24px');
    await shot('00-login.png');

    const registerStatus = await evaluate(
        "fetch('/api/auth/register',{method:'POST',headers:{'Content-Type':'application/json'}," +
        "body:JSON.stringify({username:'" + username + "',password:'123456',nickname:'网页测试'})})" +
        ".then(function(r){return r.status})"
    );
    check('页面内注册成功', registerStatus === 200, registerStatus);

    console.log('\n== 车库 ==');
    await navigate('http://localhost:8080/garage.html', 2200);
    const cards = await evaluate("document.querySelectorAll('.vehicle-card').length");
    check('渲染出 3 张车辆卡', cards === 3, cards);
    const coinText = await evaluate("document.getElementById('coin-value').textContent");
    check('金币显示正常', Number(coinText) >= 500, coinText);
    const selected = await evaluate("document.querySelectorAll('.vehicle-card.selected').length");
    check('默认选中一辆车', selected === 1, selected);
    await shot('01-garage.png');

    // 像真人那样开：地上给油，腾空就松（一直踩死会在空中后空翻）
    async function drivePulse(totalMs) {
        const started = Date.now();
        while (Date.now() - started < totalMs) {
            const state = await evaluate('window.__hillDebug ? window.__hillDebug.state() : null');
            const gas = state ? (state.grounded || state.angle < -0.12) : true;
            await evaluate(gas
                ? "window.dispatchEvent(new KeyboardEvent('keydown',{code:'ArrowRight'}))"
                : "window.dispatchEvent(new KeyboardEvent('keyup',{code:'ArrowRight'}))");
            await sleep(120);
        }
        await evaluate("window.dispatchEvent(new KeyboardEvent('keyup',{code:'ArrowRight'}))");
        await sleep(200);
    }

    console.log('\n== 跑一局 ==');
    await navigate('http://localhost:8080/game.html?stage=hillside&vehicle=jeep&debug=1', 2000);
    const startEnabled = await evaluate("!document.getElementById('start-btn').disabled");
    check('开始按钮已就绪（已拿到地图信息）', startEnabled === true);

    await evaluate("document.getElementById('start-btn').click()");
    await sleep(320);
    const dropState = await evaluate('window.__hillDebug.state()');
    check('开局从空中开始下落', !!(dropState && !dropState.grounded),
        dropState ? 'y=' + dropState.y.toFixed(1) : 'no state');
    await shot('02a-drop.png');
    await sleep(1300);
    const hudVisible = await evaluate("!document.getElementById('hud').hidden");
    check('开局后 HUD 显示', hudVisible === true);

    // 按住油门 6 秒
    await drivePulse(6000);
    await shot('02-game-running.png');

    const distance = Number(await evaluate("document.getElementById('distance').textContent"));
    const speed = Number(await evaluate("document.getElementById('speed').textContent"));
    check('车确实前进了', distance > 30, '前进 ' + distance + ' 米');
    check('速度表有读数', speed > 0, speed + ' km/h');

    const canvasInfo = await evaluate(
        "(function(){var c=document.getElementById('game-canvas');" +
        "var d=c.getContext('2d').getImageData(0,0,c.width,c.height).data;" +
        "var n=0;for(var i=0;i<d.length;i+=4000){if(d[i]>20||d[i+1]>20||d[i+2]>20)n++;}" +
        "return {w:c.width,h:c.height,lit:n};})()"
    );
    check('Canvas 已绘制内容', canvasInfo.lit > 100, JSON.stringify(canvasInfo));

    console.log('\n== 结算 ==');
    await evaluate("window.__hillDebug.end('flip')");
    await sleep(2500);
    const overlayVisible = await evaluate("!document.getElementById('result-overlay').hidden");
    check('结算面板弹出', overlayVisible === true);
    const reward = await evaluate("document.getElementById('result-reward').textContent");
    const rank = await evaluate("document.getElementById('result-rank').textContent");
    const resultTitleText = await evaluate("document.getElementById('result-title').textContent");
    check('奖励已到账（+N）', /^\+\d+$/.test(String(reward)), reward);
    check('名次已返回', /^#\d+$/.test(String(rank)), rank);
    check('结算标题正常', String(resultTitleText).length > 0, resultTitleText);
    await shot('04-result.png');

    console.log('\n== 排行榜 ==');
    await navigate('http://localhost:8080/rank.html?stage=hillside', 2200);
    const rows = await evaluate("document.querySelectorAll('.table tbody tr').length");
    check('榜单有记录', rows >= 1, rows);
    await shot('03-rank.png');

    console.log('\n== 三张地图 ==');
    const stages = ['desert', 'moon'];
    for (const stage of stages) {
        await navigate('http://localhost:8080/game.html?stage=' + stage + '&vehicle=jeep&debug=1', 2000);
        await evaluate("document.getElementById('start-btn').click()");
        await sleep(1500);
        await drivePulse(3600);
        const travelled = await evaluate("document.getElementById('distance').textContent");
        // 月球低重力 + 开局 1 秒下落，3.6 秒只挪几米是正常的
        check(stage + ' 能正常行驶', Number(travelled) > 2, travelled + ' 米');
        await shot(stage === 'moon' ? '06-moon.png' : '05-desert.png');
    }

    // 草地起跳频繁，空中实时飘字
    console.log('\n== 滞空飘字 ==');
    await navigate('http://localhost:8080/game.html?stage=hillside&vehicle=jeep&debug=1', 2000);
    await evaluate("document.getElementById('start-btn').click()");
    await sleep(1200);
    let captured = false;
    let capturedText = null;
    for (let i = 0; i < 320 && !captured; i++) {
        const state = await evaluate('window.__hillDebug.state()');
        if (!state) {
            break;
        }
        const label = await evaluate('window.__hillDebug.airLabel()');
        if (label && label.indexOf('+') >= 0) {
            capturedText = label;
            await shot('07-airtime.png');
            captured = true;
            break;
        }
        if (state.over) {
            break;
        }
        const gas = state.grounded || state.angle < -0.12;
        await evaluate(gas
            ? "window.dispatchEvent(new KeyboardEvent('keydown',{code:'ArrowRight'}))"
            : "window.dispatchEvent(new KeyboardEvent('keyup',{code:'ArrowRight'}))");
        await sleep(80);
    }
    check('滞空过程中实时显示飘字', captured === true, capturedText);

    const errors = events.filter(function (e) {
        return e.method === 'Runtime.exceptionThrown'
            || (e.method === 'Log.entryAdded' && e.params.entry.level === 'error')
            || (e.method === 'Runtime.consoleAPICalled' && e.params.type === 'error');
    });
    console.log('\n浏览器错误 ' + errors.length + ' 条');
    errors.slice(0, 5).forEach(function (e) {
        console.log('  ! ' + JSON.stringify(e.params).slice(0, 300));
    });

    process.exit(0);
})().catch(function (error) {
    console.error('检查失败：', error.message);
    process.exit(1);
});
