(function () {
    'use strict';

    const form = document.getElementById('auth-form');
    const usernameInput = document.getElementById('username');
    const passwordInput = document.getElementById('password');
    const nicknameInput = document.getElementById('nickname');
    const nicknameField = document.getElementById('nickname-field');
    const errorBox = document.getElementById('form-error');
    const submitBtn = document.getElementById('submit-btn');
    const tabs = Array.from(document.querySelectorAll('.tab'));

    let mode = 'login';

    // 上次登录的用户名由服务端写进 Cookie，这里读出来自动填充
    const lastUser = UI.getCookie('lastUser');
    if (lastUser) {
        usernameInput.value = lastUser;
    }

    const params = new URLSearchParams(location.search);
    const redirect = safeRedirect(params.get('redirect'));

    tabs.forEach(function (tab) {
        tab.addEventListener('click', function () {
            mode = tab.dataset.mode;
            tabs.forEach(function (t) {
                t.classList.toggle('active', t === tab);
            });
            nicknameField.hidden = mode !== 'register';
            submitBtn.textContent = mode === 'login' ? '进入游戏' : '注册并进入';
            const titleEl = document.getElementById('auth-title');
            if (titleEl) {
                titleEl.textContent = mode === 'login' ? '登录' : '注册';
            }
            const descEl = document.querySelector('.auth-desc');
            if (descEl) {
                descEl.textContent = mode === 'login'
                    ? '还没有账号？切到「注册」，30 秒就能开跑。'
                    : '注册即送 500 金币和一辆入门车。';
            }
            errorBox.textContent = '';
            passwordInput.autocomplete = mode === 'login' ? 'current-password' : 'new-password';
        });
    });

    form.addEventListener('submit', async function (event) {
        event.preventDefault();
        errorBox.textContent = '';
        const username = usernameInput.value.trim();
        const password = passwordInput.value;
        const nickname = nicknameInput.value.trim();

        if (!username || !password) {
            errorBox.textContent = '请填写用户名和密码';
            return;
        }

        submitBtn.disabled = true;
        submitBtn.textContent = '请稍候…';
        try {
            if (mode === 'login') {
                await API.post('/api/auth/login', { username: username, password: password });
            } else {
                await API.post('/api/auth/register', {
                    username: username,
                    password: password,
                    nickname: nickname
                });
            }
            location.href = redirect || 'garage.html';
        } catch (error) {
            errorBox.textContent = error.message;
            errorBox.classList.remove('shake');
            void errorBox.offsetWidth;
            errorBox.classList.add('shake');
            if (window.Sound) {
                Sound.play('error');
            }
            submitBtn.disabled = false;
            submitBtn.textContent = mode === 'login' ? '进入游戏' : '注册并进入';
        }
    });

    // 已经登录过就直接进车库
    fetch('/api/auth/me', { credentials: 'same-origin' })
        .then(function (response) {
            if (response.ok && !params.has('force')) {
                location.replace(redirect || 'garage.html');
            }
        })
        .catch(function () {
            /* 未登录，保持在登录页 */
        });

    function safeRedirect(value) {
        if (!value) {
            return null;
        }
        // 只允许站内路径，避免开放重定向
        return value.startsWith('/') && !value.startsWith('//') ? value : null;
    }
})();
