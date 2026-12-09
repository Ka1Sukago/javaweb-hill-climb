/**
 * 素材加载与车辆美术参数。
 *
 * 车身图来自原版图集（vehicles-0 / vehicles-1），已经按 plist 切好放在 assets/ 下。
 * archSpan / axleY 是从图片 alpha 通道量出来的：两轮拱中心的像素距离、轮轴线的像素高度。
 * 有了这两个数，就能把车身按"轮拱对齐物理轮距"缩放，轮子不会跑到车壳外面。
 */
(function (global) {
    'use strict';

    const ART = {
        jeep: {
            body: 'assets/jeep-body.png',
            wheel: 'assets/wheel.png',
            archSpan: 392,      // 两轮拱中心距离（像素）
            axleY: 296,         // 轮轴线在车身图里的 y（像素）
            wheelSpan: 1.84,    // 对应的物理轮距（米），必须和 sim.js 里的设置一致
            wheelScale: 0.86,   // 画出来的轮子缩放，用来贴合轮拱大小
            bodyOffset: 0,
            hideWheels: false
        },
        truck: {
            body: 'assets/truck-body.png',
            wheel: 'assets/wheel-truck.png',
            archSpan: 363,
            axleY: 243,
            wheelSpan: 1.84,
            wheelScale: 1,
            bodyOffset: 0,
            hideWheels: false
        },
        bike: {
            body: 'assets/bike-body.png',
            wheel: 'assets/wheel.png',
            archSpan: 495,
            axleY: 337,
            wheelSpan: 1.84,
            wheelScale: 1,
            bodyOffset: 0,
            hideWheels: false
        }
    };

    const COMMON = [
        'assets/coin.png',
        'assets/fuel.png',
        'assets/terrain-ground.png',
        'assets/terrain-desert.png',
        'assets/terrain-moon.png',
        'assets/terrain-surface.png',
        'assets/cloud.png'
    ];

    const images = {};
    let loaded = null;

    function loadOne(path) {
        return new Promise(function (resolve) {
            const image = new Image();
            image.onload = function () {
                images[path] = image;
                resolve(image);
            };
            image.onerror = function () {
                console.warn('[素材] 加载失败：' + path);
                resolve(null);
            };
            image.src = path;
        });
    }

    function loadAll() {
        if (loaded) {
            return loaded;
        }
        const paths = COMMON.slice();
        Object.keys(ART).forEach(function (code) {
            paths.push(ART[code].body, ART[code].wheel);
        });
        loaded = Promise.all(paths.map(loadOne));
        return loaded;
    }

    global.GameAssets = {
        ART: ART,
        images: images,
        loadAll: loadAll,
        get: function (path) {
            return images[path] || null;
        },
        art: function (code) {
            return ART[code] || ART.jeep;
        }
    };
})(window);
