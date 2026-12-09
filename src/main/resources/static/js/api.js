/**
 * 极薄的 fetch 封装：统一带 Session、统一拆 { code, msg, data } 信封、统一错误提示。
 */
(function (global) {
    'use strict';

    class ApiError extends Error {
        constructor(status, message) {
            super(message);
            this.name = 'ApiError';
            this.status = status;
        }
    }

    const REQUEST_TIMEOUT_MS = 8000;

    async function request(method, url, body) {
        const options = {
            method: method,
            credentials: 'same-origin',
            headers: {}
        };
        if (body !== undefined) {
            options.headers['Content-Type'] = 'application/json';
            options.body = JSON.stringify(body);
        }

        let response;
        try {
            // 服务器没起来时 fetch 可能长时间挂着，加个超时避免界面一直"连接中"
            const controller = typeof AbortController === 'function' ? new AbortController() : null;
            const timer = controller ? setTimeout(function () {
                controller.abort();
            }, REQUEST_TIMEOUT_MS) : null;
            if (controller) {
                options.signal = controller.signal;
            }
            try {
                response = await fetch(url, options);
            } finally {
                if (timer) {
                    clearTimeout(timer);
                }
            }
        } catch (e) {
            throw new ApiError(0, e && e.name === 'AbortError'
                ? '连接服务器超时，请确认服务已启动'
                : '网络异常，请检查服务是否启动');
        }

        let payload = null;
        try {
            payload = await response.json();
        } catch (e) {
            payload = null;
        }

        if (!response.ok) {
            // 未登录统一跳转，登录页本身不跳，避免死循环
            if (response.status === 401 && !url.startsWith('/api/auth/')) {
                const back = encodeURIComponent(location.pathname + location.search);
                location.href = 'login.html?redirect=' + back;
            }
            const message = (payload && payload.msg) || ('请求失败 HTTP ' + response.status);
            throw new ApiError(response.status, message);
        }

        return payload && Object.prototype.hasOwnProperty.call(payload, 'data') ? payload.data : payload;
    }

    global.API = {
        get: function (url) {
            return request('GET', url);
        },
        post: function (url, body) {
            return request('POST', url, body);
        },
        ApiError: ApiError
    };
})(window);
