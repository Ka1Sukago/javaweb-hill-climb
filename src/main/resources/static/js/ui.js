/**
 * 小工具：提示条、数字格式化、转义。
 */
(function (global) {
    'use strict';

    function ensureToastBox() {
        let box = document.querySelector('.toast-box');
        if (!box) {
            box = document.createElement('div');
            box.className = 'toast-box';
            document.body.appendChild(box);
        }
        return box;
    }

    function toast(message, type) {
        const box = ensureToastBox();
        const el = document.createElement('div');
        el.className = 'toast' + (type ? ' ' + type : '');
        el.textContent = message;
        box.appendChild(el);
        setTimeout(function () {
            el.style.transition = 'opacity .25s';
            el.style.opacity = '0';
            setTimeout(function () {
                el.remove();
            }, 260);
        }, 2200);
    }

    function round(value, digits) {
        const p = Math.pow(10, digits || 1);
        return Math.round((Number(value) || 0) * p) / p;
    }

    function fmt(value, digits) {
        return round(value, digits === undefined ? 1 : digits).toFixed(digits === undefined ? 1 : digits);
    }

    function fmtInt(value) {
        return String(Math.round(Number(value) || 0));
    }

    function escapeHtml(text) {
        return String(text === null || text === undefined ? '' : text)
            .replace(/&/g, '&amp;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;');
    }

    function getCookie(name) {
        const parts = ('; ' + document.cookie).split('; ' + name + '=');
        if (parts.length === 2) {
            return parts.pop().split(';').shift();
        }
        return null;
    }

    function duration(ms) {
        const total = Math.max(0, Math.round(ms / 1000));
        const m = Math.floor(total / 60);
        const s = total % 60;
        return m > 0 ? m + ' 分 ' + s + ' 秒' : s + ' 秒';
    }

    global.UI = {
        toast: toast,
        fmt: fmt,
        fmtInt: fmtInt,
        round: round,
        escapeHtml: escapeHtml,
        getCookie: getCookie,
        duration: duration,
        countUp: countUp
    };

    /** 数值滚动动画，用于金币变化。 */
    function countUp(element, from, to, duration) {
        if (!element) {
            return;
        }
        const start = Number(from) || 0;
        const end = Number(to) || 0;
        if (start === end) {
            element.textContent = Math.round(end);
            return;
        }
        const total = duration || 420;
        const began = performance.now();
        function frame(now) {
            const t = Math.min(1, (now - began) / total);
            const eased = 1 - Math.pow(1 - t, 3);
            element.textContent = Math.round(start + (end - start) * eased);
            if (t < 1) {
                requestAnimationFrame(frame);
            }
        }
        requestAnimationFrame(frame);
    }

    // 所有可点元素统一播放"咔"一声（Sound 不存在时自动跳过）
    document.addEventListener('click', function (event) {
        const target = event.target.closest('.btn, .chip, .tab, .icon-btn, .stage-card, .vehicle-card');
        if (target && global.Sound && global.Sound.enabled) {
            global.Sound.play('click');
        }
    });
})(window);
