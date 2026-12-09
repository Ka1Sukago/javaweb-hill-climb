/**
 * 空中姿态控制的浏览器实测：用真实的键盘事件（CDP Input.dispatchKeyEvent），
 * 而不是 JS 里伪造 KeyboardEvent，确保"按键 -> input -> 物理"整条链路是通的。
 *
 * 用法：先启动服务，再启动带 --remote-debugging-port=9333 的 Chrome
 *       node tools/air-check.cjs 9333
 */
const path = require('path');
const fs = require('fs');
const http = require('http');

const PORT = Number(process.argv[2] || 9333);
const OUT_DIR = path.join(__dirname, '..', 'screenshots');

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
        const request = http.request({ host: '127.0.0.1', port: PORT, path: urlPath, method: method }, function (response) {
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
    const result = await send('Runtime.evaluate', { expression: expression, awaitPromise: true, returnByValue: true });
    if (result.exceptionDetails) {
        throw new Error('页面执行异常: ' + JSON.stringify(result.exceptionDetails));
    }
    return result.result.value;
}

async function press(key, down) {
    await send('Input.dispatchKeyEvent', {
        type: down ? 'keyDown' : 'keyUp',
        windowsVirtualKeyCode: key.vk,
        nativeVirtualKeyCode: key.vk,
        code: key.code,
        key: key.key,
        text: down && key.text ? key.text : undefined
    });
}

async function navigate(url) {
    await send('Page.navigate', { url: url });
    await sleep(2000);
}

let failed = 0;

function check(label, condition, detail) {
    if (condition) {
        console.log('  \u2713 ' + label + (detail ? '  (' + detail + ')' : ''));
    } else {
        failed++;
        console.log('  \u2717 ' + label + (detail ? '  -> ' + detail : ''));
    }
}

async function startRun() {
    await navigate('http://localhost:8080/game.html?stage=hillside&vehicle=jeep&debug=1');
    await evaluate("document.getElementById('start-btn').click()");
    await sleep(1200);
}

async function measure(label, key) {
    await startRun();
    const launched = await evaluate('window.__hillDebug.launch(6)');
    if (!launched) {
        check(label + ' 能抬到空中', false);
        return null;
    }
    await sleep(240);
    const before = await evaluate(
        '({ angle: __hillDebug.state().angle, grounded: __hillDebug.state().grounded,'
        + ' omega: __hillDebug.state().angularVelocity,'
        + ' badge: !document.getElementById("air-badge").hidden })'
    );
    await press(key, true);
    await sleep(350);
    await press(key, false);
    const after = await evaluate(
        '({ angle: __hillDebug.state().angle, omega: __hillDebug.state().angularVelocity,'
        + ' grounded: __hillDebug.state().grounded })'
    );
    const delta = after.angle - before.angle;
    console.log('  ' + label + '：Δ角度 ' + delta.toFixed(2) + ' rad，结束时角速度 '
        + after.omega.toFixed(2) + ' rad/s');
    return { before: before, after: after, delta: delta };
}

(async function main() {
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
                entry.resolve(message.result);
            }
        }
    };

    await send('Page.enable');
    await send('Runtime.enable');

    const username = 'air' + Date.now().toString().slice(-6);
    await navigate('http://localhost:8080/login.html');
    await evaluate(
        "fetch('/api/auth/register',{method:'POST',headers:{'Content-Type':'application/json'},"
        + "body:JSON.stringify({username:'" + username + "',password:'123456',nickname:'空中测试'})})"
        + '.then(function(r){return r.status})'
    );

    console.log('\n== 空中姿态控制（真实键盘事件）==');
    const d = await measure('按 D（油门）', { code: 'KeyD', key: 'd', vk: 68, text: 'd' });
    const a = await measure('按 A（刹车）', { code: 'KeyA', key: 'a', vk: 65, text: 'a' });
    const right = await measure('按 →（油门）', { code: 'ArrowRight', key: 'ArrowRight', vk: 39 });

    if (d) {
        check('D 能让车抬头（正角度）', d.delta > 0.4, d.delta.toFixed(2) + ' rad');
        check('腾空时 HUD 有提示', d.before.badge === true);
        check('腾空判定生效', d.before.grounded === false);
    }
    if (a) {
        check('A 能让车压头（负角度）', a.delta < -0.4, a.delta.toFixed(2) + ' rad');
    }
    if (right) {
        check('方向键 → 和 D 等效', right.delta > 0.4, right.delta.toFixed(2) + ' rad');
    }
    if (d && a) {
        check('两个方向力度对称', Math.abs(Math.abs(d.delta) - Math.abs(a.delta)) < 0.6,
            '|' + d.delta.toFixed(2) + '| vs |' + a.delta.toFixed(2) + '|');
    }

    // 补一张空中的截图
    await startRun();
    await evaluate('window.__hillDebug.launch(6)');
    await sleep(220);
    await press({ code: 'KeyD', key: 'd', vk: 68, text: 'd' }, true);
    await sleep(260);
    const shot = await send('Page.captureScreenshot', { format: 'png' });
    fs.writeFileSync(path.join(OUT_DIR, '05-air-control.png'), Buffer.from(shot.data, 'base64'));
    console.log('  \u2713 截图 05-air-control.png');

    console.log('\n结果：' + (failed === 0 ? '全部通过' : failed + ' 项失败'));
    process.exit(failed === 0 ? 0 : 1);
})().catch(function (error) {
    console.error('检查失败：', error.message);
    process.exit(1);
});
