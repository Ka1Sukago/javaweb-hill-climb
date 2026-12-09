(function () {
    'use strict';

    const grid = document.getElementById('vehicle-grid');
    const stageRow = document.getElementById('stage-row');
    const coinValue = document.getElementById('coin-value');
    const nickname = document.getElementById('nickname');
    const avatar = document.getElementById('avatar');
    const selection = document.getElementById('selection');
    const playBtn = document.getElementById('play-btn');
    const checkinBtn = document.getElementById('checkin-btn');
    const logoutBtn = document.getElementById('logout-btn');

    const state = {
        me: null,
        vehicles: [],
        stages: [],
        vehicleCode: localStorage.getItem('lastVehicle') || 'jeep',
        stageCode: localStorage.getItem('lastStage') || 'hillside'
    };

    const PART_LABELS = { engine: '引擎', suspension: '悬挂', tire: '轮胎' };
    // 车辆缩略图由 prepare-art.py 合成（车身 + 轮子），换贴图时重新跑一次脚本
    const IMG = {
        jeep: 'assets/thumb-jeep.png',
        truck: 'assets/thumb-truck.png',
        bike: 'assets/thumb-bike.png'
    };

    init();

    async function init() {
        try {
            const results = await Promise.all([
                API.get('/api/auth/me'),
                API.get('/api/garage'),
                API.get('/api/stages')
            ]);
            state.me = results[0];
            state.vehicles = results[1];
            state.stages = results[2];
        } catch (error) {
            UI.toast(error.message, 'error');
            return;
        }

        // 选中的车必须是已拥有的，否则退回第一辆
        const owned = state.vehicles.filter(function (v) {
            return v.owned;
        });
        if (!owned.some(function (v) { return v.code === state.vehicleCode; })) {
            state.vehicleCode = owned.length ? owned[0].code : null;
        }
        if (!state.stages.some(function (s) { return s.code === state.stageCode; })) {
            state.stageCode = state.stages.length ? state.stages[0].code : null;
        }

        renderUser();
        renderVehicles();
        renderStages();
        renderSelection();
    }

    let coinShown = 0;

    function renderUser() {
        if (!state.me) {
            return;
        }
        UI.countUp(coinValue, coinShown, state.me.coins, 520);
        coinShown = state.me.coins;
        nickname.textContent = state.me.nickname;
        avatar.textContent = (state.me.nickname || '?').slice(0, 1).toUpperCase();
        if (state.me.checkedInToday) {
            checkinBtn.disabled = true;
            checkinBtn.textContent = '已签到';
        }
    }

    function renderVehicles() {
        if (!state.vehicles.length) {
            grid.innerHTML = '<div class="empty">没有可用的车辆数据</div>';
            return;
        }
        grid.innerHTML = state.vehicles.map(vehicleCardHtml).join('');

        grid.querySelectorAll('.vehicle-card').forEach(function (card) {
            const code = card.dataset.code;
            const vehicle = findVehicle(code);

            card.addEventListener('click', function (event) {
                if (event.target.closest('button')) {
                    return;
                }
                if (!vehicle.owned) {
                    if (!vehicle.trialAvailable) {
                        UI.toast('今天的免费试用已经用完了', 'error');
                        return;
                    }
                }
                state.vehicleCode = code;
                localStorage.setItem('lastVehicle', code);
                renderVehicles();
                renderSelection();
            });

            const buyBtn = card.querySelector('[data-buy]');
            if (buyBtn) {
                buyBtn.addEventListener('click', function () {
                    buyVehicle(code, buyBtn);
                });
            }

            const trialBtn = card.querySelector('[data-trial]');
            if (trialBtn) {
                trialBtn.addEventListener('click', function () {
                    state.vehicleCode = code;
                    localStorage.setItem('lastVehicle', code);
                    renderVehicles();
                    renderSelection();
                    UI.toast('已选择试用，点"开始跑"即可出发', 'success');
                });
            }

            card.querySelectorAll('[data-upgrade]').forEach(function (button) {
                button.addEventListener('click', function () {
                    upgrade(code, button.dataset.upgrade, button);
                });
            });
        });
    }

    function vehicleCardHtml(v) {
        const selected = v.code === state.vehicleCode ? ' selected' : '';
        const locked = v.owned ? '' : ' locked';
        const topSpeedKmh = Math.round(v.stats.maxSpeed * 3.6);

        const head = ''
            + '<div class="vehicle-banner">'
            + '  <img class="vehicle-icon" src="' + (IMG[v.code] || '') + '" alt=""'
            + '       onerror="this.style.display=\'none\'">'
            + (v.owned
                ? '<span class="tag tag-owned">已拥有</span>'
                : '<span class="tag tag-price">' + v.price + ' 金币</span>')
            + '</div>'
            + '<div class="vehicle-title">'
            + '  <h3 class="vehicle-name">' + UI.escapeHtml(v.name) + '</h3>'
            + '  <p class="vehicle-desc">' + UI.escapeHtml(v.description || '') + '</p>'
            + '</div>';

        const stats = ''
            + '<div class="stat-row">'
            + '  <div class="stat"><span class="stat-label">扭矩</span><span class="stat-value">' + UI.fmt(v.stats.torque, 0) + '</span></div>'
            + '  <div class="stat"><span class="stat-label">极速</span><span class="stat-value">' + topSpeedKmh + '<small style="font-size:11px;color:#8fa0ba"> km/h</small></span></div>'
            + '  <div class="stat"><span class="stat-label">抓地</span><span class="stat-value">' + UI.fmt(v.stats.grip, 2) + '</span></div>'
            + '</div>';

        let bottom;
        if (!v.owned) {
            bottom = '<div class="buy-row">'
                + (v.trialAvailable
                    ? '<button class="btn btn-sm" data-trial type="button">今日试用</button>'
                    : '')
                + '<button class="btn btn-primary" data-buy type="button">'
                + (v.price === 0 ? '免费领取' : '购买 · ' + v.price)
                + '</button>'
                + '</div>';
        } else {
            bottom = '<div class="upgrade-list">'
                + ['engine', 'suspension', 'tire'].map(function (part) {
                    const level = v.levels[part];
                    const cost = v.upgradeCosts[part];
                    const pips = Array.from({ length: v.maxLevel }, function (_, i) {
                        return '<i class="pip' + (i < level ? ' on' : '') + '"></i>';
                    }).join('');
                    const action = cost === null
                        ? '<span class="upgrade-max">满级</span>'
                        : '<button class="btn btn-sm" data-upgrade="' + part + '" type="button">' + cost + '</button>';
                    return '<div class="upgrade-row">'
                        + '<span class="upgrade-name">' + PART_LABELS[part] + '</span>'
                        + '<span class="pips">' + pips + '</span>'
                        + action
                        + '</div>';
                }).join('')
                + '</div>';
        }

        return '<article class="vehicle-card' + selected + locked + '" data-code="' + v.code + '">'
            + head + stats + bottom + '</article>';
    }

    function renderStages() {
        if (!state.stages.length) {
            stageRow.innerHTML = '<div class="empty">没有地图数据</div>';
            return;
        }
        const stageCount = document.getElementById('stage-count');
        if (stageCount) {
            stageCount.textContent = state.stages.length + ' 张';
        }
        stageRow.innerHTML = state.stages.map(function (s) {
            const selected = s.code === state.stageCode ? ' selected' : '';
            const dots = [0, 1, 2].map(function (i) {
                return '<span class="dot' + (i < s.difficulty ? ' on' : '') + '"></span>';
            }).join('');
            const p = s.physics || {};
            const tags = [];
            if (p.gravity < 6) {
                tags.push('低重力');
            }
            if (p.grip < 0.8) {
                tags.push('低抓地');
            }
            if (p.rollingResistance > 0.1) {
                tags.push('高阻力');
            }
            if (p.roughness > 1.5) {
                tags.push('崎岖');
            }
            return '<div class="stage-card' + selected + '" data-code="' + s.code + '">'
                + '<h3 class="stage-name">' + UI.escapeHtml(s.name) + '</h3>'
                + '<div class="stage-meta">难度 <span class="dots">' + dots + '</span></div>'
                + '<div class="stage-tags">' + tags.map(function (tag) {
                    return '<span class="stage-tag">' + tag + '</span>';
                }).join('') + '</div>'
                + '<div class="stage-mult">金币收益 ×' + UI.fmt(s.multiplier, 1) + '</div>'
                + '</div>';
        }).join('');

        stageRow.querySelectorAll('.stage-card').forEach(function (card) {
            card.addEventListener('click', function () {
                state.stageCode = card.dataset.code;
                localStorage.setItem('lastStage', state.stageCode);
                renderStages();
                renderSelection();
            });
        });
    }

    function renderSelection() {
        const vehicle = findVehicle(state.vehicleCode);
        const stage = state.stages.find(function (s) {
            return s.code === state.stageCode;
        });
        if (vehicle && stage) {
            selection.textContent = vehicle.name + ' · ' + stage.name
                + (vehicle.owned ? '' : '（试用，属性按 1 级算）');
            playBtn.disabled = false;
        } else {
            selection.textContent = '请选择车辆和地图';
            playBtn.disabled = true;
        }
    }

    async function buyVehicle(code, button) {
        button.disabled = true;
        try {
            await API.post('/api/garage/' + code + '/buy');
            Sound.play('upgrade');
            UI.toast('购买成功', 'success');
            state.vehicleCode = code;
            localStorage.setItem('lastVehicle', code);
            await reload();
        } catch (error) {
            Sound.play('error');
            UI.toast(error.message, 'error');
            button.disabled = false;
        }
    }

    async function upgrade(code, part, button) {
        button.disabled = true;
        try {
            await API.post('/api/garage/' + code + '/upgrade?part=' + part);
            Sound.play('upgrade');
            UI.toast(PART_LABELS[part] + '升级成功', 'success');
            await reload();
        } catch (error) {
            Sound.play('error');
            UI.toast(error.message, 'error');
            button.disabled = false;
        }
    }

    async function reload() {
        const results = await Promise.all([API.get('/api/auth/me'), API.get('/api/garage')]);
        state.me = results[0];
        state.vehicles = results[1];
        renderUser();
        renderVehicles();
        renderSelection();
    }

    function findVehicle(code) {
        return state.vehicles.find(function (v) {
            return v.code === code;
        });
    }

    playBtn.addEventListener('click', function () {
        if (!state.vehicleCode || !state.stageCode) {
            return;
        }
        const query = 'stage=' + encodeURIComponent(state.stageCode)
            + '&vehicle=' + encodeURIComponent(state.vehicleCode);
        location.href = 'game.html?' + query;
    });

    checkinBtn.addEventListener('click', async function () {
        checkinBtn.disabled = true;
        try {
            const result = await API.post('/api/checkin');
            UI.toast('签到成功，+' + result.reward + ' 金币', 'success');
            await reload();
            checkinBtn.textContent = '已签到';
        } catch (error) {
            UI.toast(error.message, 'error');
            checkinBtn.disabled = false;
        }
    });

    logoutBtn.addEventListener('click', async function () {
        try {
            await API.post('/api/auth/logout');
        } catch (error) {
            /* 退出失败也照样回登录页 */
        }
        location.href = 'login.html';
    });
})();
