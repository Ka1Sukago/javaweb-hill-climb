/**
 * 临时静态服务器：把分析页和桌面上的 mp3 一起提供给无头 Chrome。
 * 用法：node server.cjs <端口> <音频路径>
 */
const http = require('http');
const fs = require('fs');
const path = require('path');

const port = parseInt(process.argv[2] || '8899', 10);
const audioPath = process.argv[3];

const server = http.createServer(function (req, res) {
    const url = req.url.split('?')[0];
    if (url === '/' || url === '/analyze.html') {
        const file = path.join(__dirname, 'analyze.html');
        fs.readFile(file, function (err, buf) {
            if (err) {
                res.writeHead(500);
                res.end('read error');
                return;
            }
            res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
            res.end(buf);
        });
        return;
    }
    if (url === '/audio.mp3') {
        fs.stat(audioPath, function (err, stat) {
            if (err) {
                res.writeHead(404);
                res.end('audio not found');
                return;
            }
            res.writeHead(200, {
                'Content-Type': 'audio/mpeg',
                'Content-Length': stat.size,
                'Accept-Ranges': 'bytes'
            });
            fs.createReadStream(audioPath).pipe(res);
        });
        return;
    }
    res.writeHead(404);
    res.end('not found');
});

server.listen(port, '127.0.0.1', function () {
    console.log('READY http://127.0.0.1:' + port + '/analyze.html');
});
