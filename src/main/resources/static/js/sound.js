/**
 * 程序合成音效 —— 不依赖任何音频文件。
 *
 * 为什么不用现成的 .ogg：
 * 1) 引擎音原始采样只有 0.6 秒，用 <audio loop> 播会在接缝处爆音、并且循环不准；
 * 2) 仓库里不带第三方音频，方便直接公开。
 *
 * 引擎是"转速驱动"的，并且刻意做了三件让它更写实的事：
 *   1. 振荡器按点火频率做振幅调制（怠速 22Hz、高转 150Hz），听感是"突突突"而不是持续嗡嗡
 *   2. 叠加二次谐波与进气噪声，高转时变亮、变糙
 *   3. 放松油门时涡轮喘振"咔咔咔"、排气回火"啪啪"
 *
 * 节点图：
 *   saw(基频) ─┐
 *   三角(二次谐波) ─┤
 *   square(半频) ───┼→ lowpass → soft-clip → engineGain ─┐
 *   排气噪声 → bandpass ─────────────────────────────────┤
 *   进气噪声 → bandpass ─────────────────────────────────┤
 *   高转嘶声 → bandpass(2.2k) ───────────────────────────┤
 *   风噪 / 沙地摩擦 ─────────────────────────────────────┴→ 限幅器 → master
 */
(function (global) {
    'use strict';

    const Sound = {
        enabled: localStorage.getItem('soundEnabled') !== '0',
        ctx: null,
        master: null,
        limiter: null,
        noise: null,
        engine: null,
        combo: { count: 0, time: 0 },
        engineState: {
            rpm: 0,
            gear: 1,
            shiftTimer: 0,
            blowCooldown: 0,
            backfireCooldown: 0,
            lastThrottle: false,
            lastTime: 0,
            started: false
        }
    };

    // 虚拟转速参数
    const IDLE_RPM = 900;
    const REDLINE_RPM = 7000;
    const SHIFT_COOLDOWN = 0.28;

    function ensureContext() {
        if (!Sound.ctx) {
            const Ctx = global.AudioContext || global.webkitAudioContext;
            if (!Ctx) {
                return null;
            }
            Sound.ctx = new Ctx();
            Sound.master = Sound.ctx.createGain();
            Sound.master.gain.value = Sound.enabled ? 0.9 : 0;

            // 引擎 + 喘振 + 回火 + 碰撞叠在一起容易削波，用压缩器当限幅器
            const limiter = Sound.ctx.createDynamicsCompressor();
            limiter.threshold.value = -4;
            limiter.knee.value = 8;
            limiter.ratio.value = 3;
            limiter.attack.value = 0.003;
            limiter.release.value = 0.2;
            Sound.limiter = limiter;

            Sound.master.connect(limiter);
            limiter.connect(Sound.ctx.destination);

            const length = Math.floor(Sound.ctx.sampleRate * 1.2);
            const buffer = Sound.ctx.createBuffer(1, length, Sound.ctx.sampleRate);
            const data = buffer.getChannelData(0);
            for (let i = 0; i < length; i++) {
                data[i] = Math.random() * 2 - 1;
            }
            Sound.noise = buffer;
        }
        if (Sound.ctx.state === 'suspended') {
            Sound.ctx.resume().catch(function () {
            });
        }
        return Sound.ctx;
    }

    function envGain(ctx, start, peak, attack, decay) {
        const gain = ctx.createGain();
        gain.gain.setValueAtTime(0.0001, start);
        gain.gain.exponentialRampToValueAtTime(Math.max(0.0002, peak), start + attack);
        gain.gain.exponentialRampToValueAtTime(0.0001, start + attack + decay);
        return gain;
    }

    function tone(freq, endFreq, duration, type, volume, delay) {
        const ctx = ensureContext();
        if (!ctx) {
            return;
        }
        const start = ctx.currentTime + (delay || 0);
        const osc = ctx.createOscillator();
        osc.type = type || 'sine';
        osc.frequency.setValueAtTime(freq, start);
        if (endFreq && endFreq !== freq) {
            osc.frequency.exponentialRampToValueAtTime(endFreq, start + duration);
        }
        const gain = envGain(ctx, start, volume || 0.15, Math.min(0.02, duration * 0.2), duration);
        osc.connect(gain).connect(Sound.master);
        osc.onended = function () {
            try {
                osc.disconnect();
                gain.disconnect();
            } catch (e) {
                /* 已断开 */
            }
        };
        osc.start(start);
        osc.stop(start + duration + 0.05);
    }

    /**
     * 噪声爆发。filterType 默认 lowpass，喘振用 bandpass。
     * attack 可以给到 0.001 做出"爆破"的起音。
     */
    function noiseBurst(duration, fromFreq, toFreq, volume, filterType, delay, attack) {
        const ctx = ensureContext();
        if (!ctx) {
            return;
        }
        const start = ctx.currentTime + (delay || 0);
        const source = ctx.createBufferSource();
        source.buffer = Sound.noise;
        source.loop = true;
        const filter = ctx.createBiquadFilter();
        filter.type = filterType || 'lowpass';
        filter.Q.value = filterType === 'bandpass' ? 0.85 : 0.7;
        filter.frequency.setValueAtTime(fromFreq, start);
        filter.frequency.exponentialRampToValueAtTime(Math.max(80, toFreq), start + duration);
        const gain = envGain(ctx, start, volume || 0.3, attack || 0.008, duration);
        source.connect(filter).connect(gain).connect(Sound.master);
        source.onended = function () {
            try {
                source.disconnect();
                filter.disconnect();
                gain.disconnect();
            } catch (e) {
                /* 已断开 */
            }
        };
        source.start(start);
        source.stop(start + duration + 0.05);
    }

    function makeDistortionCurve(amount) {
        const samples = 1024;
        const curve = new Float32Array(samples);
        for (let i = 0; i < samples; i++) {
            const x = (i * 2) / samples - 1;
            curve[i] = Math.tanh(x * amount);
        }
        return curve;
    }

    // ---------------- 引擎 ----------------

    function startEngine() {
        const ctx = ensureContext();
        if (!ctx || Sound.engine) {
            return;
        }
        const now = ctx.currentTime;

        const osc = ctx.createOscillator();
        osc.type = 'sawtooth';
        osc.frequency.value = 44;

        // 二次谐波：让声音有"厚度"，不是一根锯齿
        const harmonic = ctx.createOscillator();
        harmonic.type = 'triangle';
        harmonic.frequency.value = 88;
        const harmonicGain = ctx.createGain();
        harmonicGain.gain.value = 0.18;

        const sub = ctx.createOscillator();
        sub.type = 'square';
        sub.frequency.value = 22;
        const subGain = ctx.createGain();
        subGain.gain.value = 0.32;

        const filter = ctx.createBiquadFilter();
        filter.type = 'lowpass';
        filter.frequency.value = 320;
        filter.Q.value = 2.0;

        // 软削波：让波形不那么"电子"
        const shaper = ctx.createWaveShaper();
        shaper.curve = makeDistortionCurve(2.6);
        shaper.oversample = '2x';

        // 排气噪声
        const exhaust = ctx.createBufferSource();
        exhaust.buffer = Sound.noise;
        exhaust.loop = true;
        const exhaustFilter = ctx.createBiquadFilter();
        exhaustFilter.type = 'bandpass';
        exhaustFilter.frequency.value = 520;
        exhaustFilter.Q.value = 0.9;
        const exhaustGain = ctx.createGain();
        exhaustGain.gain.value = 0.16;

        // 进气噪声：油门越大越明显
        const intake = ctx.createBufferSource();
        intake.buffer = Sound.noise;
        intake.loop = true;
        const intakeFilter = ctx.createBiquadFilter();
        intakeFilter.type = 'bandpass';
        intakeFilter.frequency.value = 1100;
        intakeFilter.Q.value = 0.7;
        const intakeGain = ctx.createGain();
        intakeGain.gain.value = 0.0001;

        // 高转速时的"嘶声"层
        const growl = ctx.createBufferSource();
        growl.buffer = Sound.noise;
        growl.loop = true;
        const growlFilter = ctx.createBiquadFilter();
        growlFilter.type = 'bandpass';
        growlFilter.frequency.value = 2300;
        growlFilter.Q.value = 1.1;
        const growlGain = ctx.createGain();
        growlGain.gain.value = 0.0001;

        // 点火脉冲：按转速调频，怠速 ~22Hz，高转 ~150Hz
        const lfo = ctx.createOscillator();
        lfo.type = 'sawtooth';
        lfo.frequency.value = 22;
        const lfoGain = ctx.createGain();
        lfoGain.gain.value = 0.02;

        // 沙地轮胎摩擦
        const sand = ctx.createBufferSource();
        sand.buffer = Sound.noise;
        sand.loop = true;
        const sandFilter = ctx.createBiquadFilter();
        sandFilter.type = 'bandpass';
        sandFilter.frequency.value = 1000;
        sandFilter.Q.value = 1.4;
        const sandGain = ctx.createGain();
        sandGain.gain.value = 0.0001;

        const gain = ctx.createGain();
        gain.gain.value = 0.0001;

        osc.connect(filter);
        harmonic.connect(harmonicGain).connect(filter);
        sub.connect(subGain).connect(filter);
        filter.connect(shaper).connect(gain);
        exhaust.connect(exhaustFilter).connect(exhaustGain).connect(gain);
        intake.connect(intakeFilter).connect(intakeGain).connect(gain);
        growl.connect(growlFilter).connect(growlGain).connect(gain);
        lfo.connect(lfoGain).connect(gain.gain);
        sand.connect(sandFilter).connect(sandGain).connect(Sound.master);
        gain.connect(Sound.master);

        osc.start(now);
        harmonic.start(now);
        sub.start(now);
        exhaust.start(now);
        intake.start(now);
        growl.start(now);
        lfo.start(now);
        sand.start(now);

        Sound.engine = {
            osc: osc,
            harmonic: harmonic,
            sub: sub,
            filter: filter,
            shaper: shaper,
            exhaust: exhaust,
            exhaustFilter: exhaustFilter,
            exhaustGain: exhaustGain,
            intake: intake,
            intakeFilter: intakeFilter,
            intakeGain: intakeGain,
            growl: growl,
            growlFilter: growlFilter,
            growlGain: growlGain,
            lfo: lfo,
            lfoGain: lfoGain,
            sand: sand,
            sandFilter: sandFilter,
            sandGain: sandGain,
            gain: gain
        };
        Sound.engineState.lastTime = now;
    }

    function stopEngine() {
        if (!Sound.engine || !Sound.ctx) {
            return;
        }
        const engine = Sound.engine;
        const t = Sound.ctx.currentTime;
        engine.gain.gain.cancelScheduledValues(t);
        engine.gain.gain.setTargetAtTime(0.0001, t, 0.06);
        try {
            engine.osc.stop(t + 0.4);
            engine.harmonic.stop(t + 0.4);
            engine.sub.stop(t + 0.4);
            engine.exhaust.stop(t + 0.4);
            engine.intake.stop(t + 0.4);
            engine.growl.stop(t + 0.4);
            engine.lfo.stop(t + 0.4);
            engine.sand.stop(t + 0.4);
        } catch (e) {
            /* 已经停过 */
        }
        Sound.engine = null;
        Sound.engineState.rpm = 0;
        Sound.engineState.started = false;
    }

    /**
     * 启动引擎：起动机空转 3 下 → 点火 → 转速拉高再回落到怠速，约 1.5 秒。
     */
    function startup() {
        const ctx = ensureContext();
        if (!ctx) {
            return;
        }
        startEngine();
        const engine = Sound.engine;
        if (!engine) {
            return;
        }
        const state = Sound.engineState;
        state.rpm = 320;
        state.gear = 1;
        state.shiftTimer = 0;
        state.lastThrottle = false;
        state.started = true;

        const t0 = ctx.currentTime;

        // 1) 起动机：三下"嗒—嗒—嗒"
        for (let i = 0; i < 3; i++) {
            const delay = i * 0.17;
            tone(46, 40, 0.11, 'square', 0.07, delay);
            noiseBurst(0.09, 2400, 1800, 0.07, 'bandpass', delay);
        }

        // 2) 点火爆发
        noiseBurst(0.14, 420, 120, 0.30, 'lowpass', 0.58);
        tone(72, 44, 0.16, 'sine', 0.22, 0.58);

        // 3) 点燃后转速先冲高，再交给 updateEngine 的惯性落回怠速
        engine.gain.gain.cancelScheduledValues(t0);
        engine.gain.gain.setValueAtTime(0.0001, t0 + 0.55);
        engine.gain.gain.setTargetAtTime(0.11, t0 + 0.6, 0.05);
        engine.osc.frequency.setValueAtTime(38, t0 + 0.6);
        engine.osc.frequency.exponentialRampToValueAtTime(74, t0 + 0.78);
        engine.sub.frequency.setValueAtTime(19, t0 + 0.6);
        engine.sub.frequency.exponentialRampToValueAtTime(37, t0 + 0.78);
        engine.filter.frequency.setValueAtTime(300, t0 + 0.6);
        engine.filter.frequency.exponentialRampToValueAtTime(900, t0 + 0.78);

        setTimeout(function () {
            if (Sound.engineState.started) {
                Sound.engineState.rpm = Math.max(Sound.engineState.rpm, 2400);
            }
        }, 620);
    }

    /**
     * 泄压阀：松油门瞬间，增压从旁通阀排到大气。
     * 按采样分析的结果做：持续的宽频高频"嘶——"，频谱重心约 2200Hz，时长约 0.7 秒。
     */
    function blowOff(strength) {
        const ctx = ensureContext();
        if (!ctx || !Sound.enabled) {
            return;
        }
        const s = Math.max(0, Math.min(1, strength));
        const vol = 0.055 + s * 0.02;
        // 起手：更尖的高频"呲"
        noiseBurst(0.05, 9000, 6000, vol, 'highpass', 0, 0.002);
        // 主体：宽频气流，泄得更快
        noiseBurst(0.45, 7500, 3200, vol, 'bandpass', 0, 0.008);
        // 底层：5k → 1.8k，加厚度
        noiseBurst(0.55, 5000, 1800, vol * 0.5, 'bandpass', 0.03, 0.015);
    }

    /**
     * 涡轮喘振：泄压阀泄不完的增压倒灌回叶片 —— "咔咔咔"。
     * 延迟 50ms 起手，让泄压阀的"啾"先出来。
     */
    function surge(strength) {
        const ctx = ensureContext();
        if (!ctx || !Sound.enabled) {
            return;
        }
        const s = Math.max(0, Math.min(1, strength));
        const hits = 5 + Math.floor(s * 3); // 5~8 声，密集的一串
        for (let i = 0; i < hits; i++) {
            // 间隔更短，连得更紧
            const delay = 0.03 + i * (0.032 + Math.random() * 0.009);
            const volume = Math.max(0.20, (0.50 - i * 0.038) * (0.85 + s * 0.15));
            // 每声都很短：30ms 左右，脆而硬
            noiseBurst(0.030, 4200, 900, volume, 'lowpass', delay, 0.001);
            // 高频脆音，负责"咔"的锋利
            noiseBurst(0.022, 6500, 2400, volume * 0.5, 'bandpass', delay, 0.001);
            // 低频冲击，每声都有"砸"的感觉
            tone(140, 62, 0.035, 'square', volume * 0.75, delay);
        }
        // 起手：一声更响的爆点
        noiseBurst(0.026, 7000, 1800, 0.34 + s * 0.10, 'lowpass', 0.03, 0.001);
        tone(62, 32, 0.09, 'sine', 0.34 + s * 0.10, 0.03);
        // 一点点尾巴，别散掉
        noiseBurst(0.20, 700, 250, 0.15 + s * 0.05, 'lowpass', 0.03, 0.006);
    }

    /**
     * 回火：松油门时未燃烧的燃油在排气里爆燃，"啪—啪"的低频脆响。
     */
    function backfire(strength) {
        const ctx = ensureContext();
        if (!ctx || !Sound.enabled) {
            return;
        }
        const s = Math.max(0, Math.min(1, strength));
        const pops = 2 + Math.floor(Math.random() * 3);
        for (let i = 0; i < pops; i++) {
            const delay = i * (0.045 + Math.random() * 0.035);
            const volume = (0.13 + Math.random() * 0.06) * (0.7 + s * 0.3);
            noiseBurst(0.045, 1100 + Math.random() * 500, 240, volume, 'lowpass', delay);
            noiseBurst(0.03, 3200, 1600, volume * 0.45, 'bandpass', delay);
        }
        tone(72, 46, 0.09, 'sine', 0.09 + s * 0.06, 0.02);
    }

    /** 换挡：短暂的机械"哒" + 一点点低频撞感 */
    function shiftClunk() {
        noiseBurst(0.05, 900, 320, 0.13, 'lowpass', 0);
        tone(120, 70, 0.06, 'sine', 0.09, 0);
    }

    /** 落地：悬挂压缩 + 低频撞击 + 一点金属 */
    function land(intensity) {
        const i = Math.max(0, Math.min(1, intensity));
        noiseBurst(0.16, 1000, 200, 0.26 + i * 0.22, 'lowpass', 0);
        tone(76, 40, 0.18, 'sine', 0.24 + i * 0.14, 0);
        noiseBurst(0.06, 2400, 1000, 0.10 + i * 0.06, 'bandpass', 0.02);
    }

    /**
     * 吃金币：连续吃时音高逐个升高，形成连击感；超过 0.9 秒断开就重置。
     */
    function coinCombo() {
        if (!Sound.enabled) {
            return;
        }
        const now = (global.performance && performance.now) ? performance.now() : Date.now();
        if (now - Sound.combo.time > 900) {
            Sound.combo.count = 0;
        }
        Sound.combo.time = now;
        const step = Math.min(12, Sound.combo.count);
        Sound.combo.count += 1;
        const freq = 1046 * Math.pow(2, step / 12);
        tone(freq, freq, 0.07, 'sine', 0.18, 0);
        tone(freq * 1.5, freq * 1.5, 0.08, 'sine', 0.14, 0.05);
    }

    Sound.unlock = function () {
        ensureContext();
    };

    Sound.setEnabled = function (value) {
        Sound.enabled = !!value;
        localStorage.setItem('soundEnabled', Sound.enabled ? '1' : '0');
        if (Sound.master && Sound.ctx) {
            Sound.master.gain.setTargetAtTime(Sound.enabled ? 0.9 : 0, Sound.ctx.currentTime, 0.05);
        }
        if (!Sound.enabled) {
            stopEngine();
        }
    };

    Sound.play = function (name) {
        if (!Sound.enabled) {
            return;
        }
        switch (name) {
            case 'click':
                tone(560, 380, 0.06, 'square', 0.09);
                break;
            case 'coin':
                coinCombo();
                break;
            case 'fuel':
                tone(260, 620, 0.18, 'triangle', 0.17);
                break;
            case 'crash':
                noiseBurst(0.34, 2200, 180, 0.40);
                tone(90, 45, 0.28, 'sine', 0.30);
                break;
            case 'upgrade':
                tone(523, 523, 0.08, 'triangle', 0.14, 0);
                tone(659, 659, 0.08, 'triangle', 0.14, 0.07);
                tone(784, 784, 0.12, 'triangle', 0.14, 0.14);
                break;
            case 'error':
                tone(220, 160, 0.14, 'square', 0.11);
                break;
            case 'shift':
                shiftClunk();
                break;
            case 'land':
                land(0.6);
                break;
            default:
                break;
        }
    };

    /**
     * 每帧调用。speedRatio: 0~1 车速占比；throttle: 是否踩油门；active: 是否在跑。
     * 转速在内部模拟：踩油门快速逼近目标，松油门缓慢回落。
     */
    Sound.updateEngine = function (speedRatio, throttle, active) {
        const state = Sound.engineState;
        const engine = Sound.engine;
        if (!engine || !Sound.ctx) {
            return;
        }
        const ctx = Sound.ctx;
        const t = ctx.currentTime;
        const dt = Math.min(0.1, Math.max(0.001, t - (state.lastTime || t)));
        state.lastTime = t;

        if (!active) {
            engine.gain.gain.setTargetAtTime(0.0001, t, 0.1);
            engine.sandGain.gain.setTargetAtTime(0.0001, t, 0.1);
            state.lastThrottle = false;
            return;
        }

        let target = throttle
            ? IDLE_RPM + (REDLINE_RPM - IDLE_RPM) * (0.35 + 0.65 * speedRatio)
            : IDLE_RPM;

        // 换挡：到该档位的转速上限就升一档
        state.shiftTimer = Math.max(0, state.shiftTimer - dt);
        if (throttle && state.started && state.shiftTimer <= 0 && state.gear < 6
            && state.rpm > state.gear * 1500 + 1200) {
            state.gear += 1;
            state.rpm *= 0.72;
            state.shiftTimer = SHIFT_COOLDOWN;
            if (Sound.enabled) {
                shiftClunk();
            }
        }

        // 转速惯性：升转快（0.12s），落转慢（0.40s）
        const tau = throttle ? 0.12 : 0.40;
        state.rpm += (target - state.rpm) * (1 - Math.exp(-dt / tau));
        state.rpm = Math.max(IDLE_RPM * 0.7, Math.min(REDLINE_RPM, state.rpm));

        // 松油门瞬间：泄压阀"啾" + 喘振"咔咔" + 排气回火，每次都响
        state.blowCooldown = Math.max(0, state.blowCooldown - dt);
        state.backfireCooldown = Math.max(0, state.backfireCooldown - dt);
        if (state.lastThrottle && !throttle && state.rpm > 1000 && state.started) {
            const strength = (state.rpm - 1000) / (REDLINE_RPM - 1000);
            if (state.blowCooldown <= 0) {
                blowOff(strength);
                surge(strength);
                state.blowCooldown = 0.34;
            }
            if (state.backfireCooldown <= 0) {
                backfire(strength);
                state.backfireCooldown = 0.36;
            }
        }
        state.lastThrottle = throttle;

        // ---- 用转速驱动音频参数 ----
        const r = Math.max(0, Math.min(1, (state.rpm - IDLE_RPM) / (REDLINE_RPM - IDLE_RPM)));
        const base = 42 + r * 118;
        engine.osc.frequency.setTargetAtTime(base, t, 0.06);
        engine.harmonic.frequency.setTargetAtTime(base * 2, t, 0.06);
        engine.sub.frequency.setTargetAtTime(base * 0.5, t, 0.06);
        // 点火脉冲频率跟着转速走：怠速 22Hz → 高转 150Hz
        engine.lfo.frequency.setTargetAtTime(base * 0.5, t, 0.08);
        engine.filter.frequency.setTargetAtTime(320 + r * 1600 + (throttle ? 160 : 0), t, 0.07);
        engine.exhaustFilter.frequency.setTargetAtTime(480 + r * 1500, t, 0.08);
        engine.exhaustGain.gain.setTargetAtTime(0.10 + r * 0.16, t, 0.08);
        engine.intakeGain.gain.setTargetAtTime(0.02 + r * 0.06 + (throttle ? 0.03 : 0), t, 0.08);
        engine.intakeFilter.frequency.setTargetAtTime(900 + r * 1200, t, 0.1);

        const growl = r > 0.55 ? (r - 0.55) * 0.28 : 0.0001;
        engine.growlGain.gain.setTargetAtTime(Math.max(0.0001, growl), t, 0.09);

        const volume = 0.08 + r * 0.13 + (throttle ? 0.02 : 0);
        engine.gain.gain.setTargetAtTime(volume, t, 0.09);
    };

    /**
     * 环境层：沙地轮胎摩擦（风噪已去掉，太吵）。
     * grounded: 是否贴地；isSand: 当前是不是沙地地图。
     */
    Sound.updateAmbience = function (speedRatio, grounded, isSand, throttle, active) {
        const engine = Sound.engine;
        if (!engine || !Sound.ctx) {
            return;
        }
        const t = Sound.ctx.currentTime;
        const sandOn = active && isSand && grounded;
        if (!sandOn) {
            engine.sandGain.gain.setTargetAtTime(0.0001, t, 0.1);
            return;
        }
        const speed = Math.max(0, Math.min(1, speedRatio));
        const grip = throttle ? 1 : 0.55;
        const sand = (0.06 + speed * 0.16) * grip;
        engine.sandGain.gain.setTargetAtTime(Math.max(0.0001, sand), t, 0.09);
        engine.sandFilter.frequency.setTargetAtTime(900 + speed * 800, t, 0.2);
    };

    Sound.startEngine = startEngine;
    Sound.stopEngine = stopEngine;
    Sound.startup = startup;
    Sound.blowOff = blowOff;
    Sound.surge = surge;
    Sound.backfire = backfire;
    Sound.land = land;
    Sound.coinCombo = coinCombo;

    // 页面切走时静音，避免后台还在响
    document.addEventListener('visibilitychange', function () {
        if (document.hidden) {
            stopEngine();
        }
    });

    global.Sound = Sound;
})(window);
