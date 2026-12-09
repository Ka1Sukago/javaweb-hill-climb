(function () {
    'use strict';

    const tabsBox = document.getElementById('rank-tabs');
    const myRankBox = document.getElementById('my-rank');
    const body = document.getElementById('rank-body');
    const coinValue = document.getElementById('coin-value');
    const nickname = document.getElementById('nickname');
    const avatar = document.getElementById('avatar');

    const state = {
        stages: [],
        vehicles: [],
        stageCode: null
    };

    init();

    async function init() {
        try {
            const results = await Promise.all([
                API.get('/api/auth/me'),
                API.get('/api/stages'),
                API.get('/api/garage')
            ]);
            state.stages = results[1];
            state.vehicles = results[2];
            coinValue.textContent = results[0].coins;
            nickname.textContent = results[0].nickname;
            if (avatar) {
                avatar.textContent = (results[0].nickname || '?').slice(0, 1).toUpperCase();
            }
        } catch (error) {
            UI.toast(error.message, 'error');
            return;
        }

        const params = new URLSearchParams(location.search);
        const wanted = params.get('stage');
        state.stageCode = state.stages.some(function (s) { return s.code === wanted; })
            ? wanted
            : (state.stages.length ? state.stages[0].code : null);

        renderTabs();
        await loadRank();

        // Esc 回车库，符合游戏里的肌肉记忆
        document.addEventListener('keydown', function (event) {
            if (event.code === 'Escape') {
                location.href = 'garage.html';
            }
        });
    }

    function renderTabs() {
        tabsBox.innerHTML = state.stages.map(function (stage) {
            const active = stage.code === state.stageCode ? ' active' : '';
            return '<button class="chip' + active + '" data-code="' + stage.code + '" type="button">'
                + UI.escapeHtml(stage.name) + '</button>';
        }).join('');

        tabsBox.querySelectorAll('.chip').forEach(function (chip) {
            chip.addEventListener('click', function () {
                state.stageCode = chip.dataset.code;
                history.replaceState(null, '', 'rank.html?stage=' + state.stageCode);
                renderTabs();
                loadRank();
            });
        });
    }

    async function loadRank() {
        if (!state.stageCode) {
            body.innerHTML = '<div class="empty">没有可用的地图</div>';
            return;
        }
        body.innerHTML = '<div class="empty">正在加载…</div>';
        let rows;
        let mine;
        try {
            const results = await Promise.all([
                API.get('/api/rank/' + state.stageCode + '?limit=20'),
                API.get('/api/rank/' + state.stageCode + '/me')
            ]);
            rows = results[0];
            mine = results[1];
        } catch (error) {
            body.innerHTML = '<div class="empty">' + UI.escapeHtml(error.message) + '</div>';
            return;
        }

        renderMyRank(mine);
        renderTable(rows);
    }

    function renderMyRank(mine) {
        if (!mine || mine.rank === 0) {
            myRankBox.innerHTML = '<div class="my-rank-card">'
                + '<div class="my-rank-no">—</div>'
                + '<div class="my-rank-info"><strong>还没有成绩</strong><br>跑一局就能上榜，地图共 '
                + (mine ? mine.totalPlayers : 0) + ' 名玩家</div>'
                + '</div>';
            return;
        }
        myRankBox.innerHTML = '<div class="my-rank-card">'
            + '<div class="my-rank-no">#' + mine.rank + '</div>'
            + '<div class="my-rank-info"><strong>最好成绩 ' + UI.fmt(mine.bestDistance, 1) + ' 米</strong><br>'
            + '地图共 ' + mine.totalPlayers + ' 名玩家有成绩</div>'
            + '</div>';
    }

    function renderTable(rows) {
        if (!rows || rows.length === 0) {
            body.innerHTML = '<div class="empty">这张图还没有人留下成绩，去跑第一局吧</div>';
            return;
        }
        const vehicleName = function (code) {
            const found = state.vehicles.find(function (v) {
                return v.code === code;
            });
            return found ? found.name : code;
        };

        const html = rows.map(function (row) {
            const cls = row.rank === 1 ? ' top1' : (row.rank === 2 ? ' top2' : (row.rank === 3 ? ' top3' : ''));
            const ghostUrl = 'game.html?stage=' + encodeURIComponent(state.stageCode)
                + '&vehicle=' + encodeURIComponent(currentVehicle())
                + '&ghost=' + row.rank;
            return '<tr>'
                + '<td><span class="rank-no' + cls + '">' + row.rank + '</span></td>'
                + '<td>' + UI.escapeHtml(row.nickname) + '</td>'
                + '<td class="num">' + UI.fmt(row.distance, 1) + ' 米</td>'
                + '<td>' + UI.escapeHtml(vehicleName(row.vehicleCode)) + '</td>'
                + '<td class="num">' + UI.duration(row.durationMs) + '</td>'
                + '<td><a class="btn btn-sm" href="' + ghostUrl + '">追幽灵车</a></td>'
                + '</tr>';
        }).join('');

        body.innerHTML = '<table class="table">'
            + '<thead><tr>'
            + '<th style="width:70px">名次</th><th>玩家</th><th>距离</th><th>车辆</th><th>用时</th><th style="width:110px"></th>'
            + '</tr></thead>'
            + '<tbody>' + html + '</tbody>'
            + '</table>';
    }

    function currentVehicle() {
        const saved = localStorage.getItem('lastVehicle');
        if (saved && state.vehicles.some(function (v) { return v.code === saved && v.owned; })) {
            return saved;
        }
        const owned = state.vehicles.find(function (v) {
            return v.owned;
        });
        return owned ? owned.code : 'jeep';
    }
})();
