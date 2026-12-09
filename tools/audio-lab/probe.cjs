/**
 * 用 CDP 打开分析页，等它跑完，把 JSON 结果读出来。
 * 用法：node probe.cjs <调试端口> <页面地址>
 */
const http = require('http');

const debugPort = parseInt(process.argv[2] || '9334', 10);
const pageUrl = process.argv[3] || 'http://127.0.0.1:8899/analyze.html';

function getJson(url) {
    return new Promise(function (resolve, reject) {
        http.get(url, function (res) {
            let body = '';
            res.on('data', function (c) { body += c; });
            res.on('end', function () {
                try {
                    resolve(JSON.parse(body));
                } catch (e) {
                    reject(e);
                }
            });
        }).on('error', reject);
    });
}

function wait(ms) {
    return new Promise(function (r) { setTimeout(r, ms); });
}

(async function () {
    let targets = null;
    for (let i = 0; i < 30; i++) {
        try {
            targets = await getJson('http://127.0.0.1:' + debugPort + '/json/list');
            break;
        } catch (e) {
            await wait(300);
        }
    }
    if (!targets) {
        console.error('CDP 未就绪');
        process.exit(1);
    }
    const page = targets.find(function (t) { return t.type === 'page'; });
    if (!page) {
        console.error('没有 page 目标');
        process.exit(1);
    }

    const ws = new WebSocket(page.webSocketDebuggerUrl);
    let id = 0;
    const pending = new Map();
    ws.addEventListener('message', function (event) {
        const msg = JSON.parse(event.data);
        if (msg.id && pending.has(msg.id)) {
            const p = pending.get(msg.id);
            pending.delete(msg.id);
            if (msg.error) {
                p.reject(new Error(msg.error.message));
            } else {
                p.resolve(msg.result);
            }
        }
    });
    function send(method, params) {
        return new Promise(function (resolve, reject) {
            const msgId = ++id;
            pending.set(msgId, { resolve: resolve, reject: reject });
            ws.send(JSON.stringify({ id: msgId, method: method, params: params || {} }));
        });
    }
    await new Promise(function (r) { ws.addEventListener('open', r, { once: true }); });
    await send('Page.enable', {});
    await send('Page.navigate', { url: pageUrl });

    let result = null;
    for (let i = 0; i < 120; i++) {
        await wait(500);
        const r = await send('Runtime.evaluate', {
            expression: 'document.title + "|" + document.getElementById("out").textContent',
            returnByValue: true
        });
        const value = r.result && r.result.value;
        if (typeof value === 'string') {
            const idx = value.indexOf('|');
            const title = value.slice(0, idx);
            if (title === 'done' || title === 'error') {
                result = value.slice(idx + 1);
                break;
            }
        }
    }
    ws.close();
    if (!result) {
        console.error('超时');
        process.exit(1);
    }
    console.log(result);
})();
