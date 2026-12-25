/* 神秘复苏 —— 写实中式恐怖 WebAudio 物理建模音频引擎（零外部素材 · 港诡实录/纸嫁衣声景） */
window.MR = window.MR || {};

MR.Audio = (function () {
  'use strict';
  var ctx = null, master = null, busIn = null, masterLP = null, comp = null, shaper = null;
  var noiseBuf = null, pinkBuf = null, brownBuf = null, crackleBuf = null;
  var muted = false, tensionNode = null, droneGain = null, droneLP = null;
  var outNode = null;        // 当前发声目标（默认 busIn；playAt / play3D 时接空间总线）
  var ambGain = null, ambLP = null, sceneEnvF1 = null, sceneEnvG1 = null, sceneEnvF2 = null, sceneEnvG2 = null;
  var weatherKind = 'normal';
  var weatherLayers = null, weatherBus = null;
  var musicState = { mode: 'off', scene: 'hub', ghost: null, candle: false, day: false };
  var musicNear = 0;
  var music = null;
  var masterVol = 0.88, revConv = null, revIn = null, revWet = null;
  var listener = { x: 0, y: 0, yaw: 0 };
  var vitals = { hp: 1, er: 0, nextHb: 0, nextBr: 0 }, vitalTimer = null;
  var candleLayer = null, candleOn = false;
  var lastConcuss = 0;

  function now() { return ctx ? ctx.currentTime : 0; }
  function clampV(v, a, b) { return v < a ? a : v > b ? b : v; }
  function jit(base, pct) { return base * (1 + (Math.random() * 2 - 1) * (pct == null ? 0.035 : pct)); }
  function dest() { return outNode || busIn || master; }

  function makeSaturationCurve(drive) {
    var n = 1024, c = new Float32Array(n), k = drive || 1.35;
    for (var i = 0; i < n; i++) {
      var x = (i * 2) / (n - 1) - 1;
      c[i] = Math.tanh ? Math.tanh(x * k) / Math.tanh(k) : (x * (1 + k * 0.4)) / (1 + Math.abs(x) * k * 0.4);
    }
    return c;
  }

  // 构建 4 种基础物理质感噪声缓冲（白噪 / 粉噪 / 棕噪 / 颗粒爆裂噪），杜绝干涩塑料味
  function buildNoiseBuffers() {
    var sr = ctx.sampleRate;
    // 1. 白噪声（2.5s）
    noiseBuf = ctx.createBuffer(1, Math.floor(sr * 2.5), sr);
    var w = noiseBuf.getChannelData(0);
    for (var i = 0; i < w.length; i++) w[i] = Math.random() * 2 - 1;

    // 2. 粉红噪声（3.0s，Paul Kellet 滤波：风声、雨声、布料、呼吸、肉体碰撞、底噪核心）
    pinkBuf = ctx.createBuffer(1, Math.floor(sr * 3.0), sr);
    var p = pinkBuf.getChannelData(0);
    var b0 = 0, b1 = 0, b2 = 0, b3 = 0, b4 = 0, b5 = 0, b6 = 0;
    for (var j = 0; j < p.length; j++) {
      var wh = Math.random() * 2 - 1;
      b0 = 0.99886 * b0 + wh * 0.0555179;
      b1 = 0.99332 * b1 + wh * 0.0750759;
      b2 = 0.96900 * b2 + wh * 0.1538520;
      b3 = 0.86650 * b3 + wh * 0.3104856;
      b4 = 0.55000 * b4 + wh * 0.5329522;
      b5 = -0.7616 * b5 - wh * 0.0168980;
      p[j] = (b0 + b1 + b2 + b3 + b4 + b5 + b6 + wh * 0.5362) * 0.11;
      b6 = wh * 0.115926;
    }

    // 3. 棕色噪声（3.0s，-6dB/oct：深沉建筑震动、闷击、血液涌动、远雷）
    brownBuf = ctx.createBuffer(1, Math.floor(sr * 3.0), sr);
    var br = brownBuf.getChannelData(0), last = 0;
    for (var k = 0; k < br.length; k++) {
      var r = Math.random() * 2 - 1;
      last = (last + 0.025 * r) / 1.025;
      br[k] = clampV(last * 3.8, -1, 1);
    }

    // 4. 颗粒爆裂/砂砾噪（3.0s：碎玻璃、鞋底砂砾、烛芯噼啪、木刺断裂、老广播爆豆）
    crackleBuf = ctx.createBuffer(1, Math.floor(sr * 3.0), sr);
    var cr = crackleBuf.getChannelData(0);
    for (var m = 0; m < cr.length; m++) {
      var u = Math.random();
      if (u < 0.018) cr[m] = (Math.random() * 2 - 1) * (0.45 + Math.random() * 0.55);
      else if (u < 0.075) cr[m] = (Math.random() * 2 - 1) * 0.22;
      else cr[m] = (Math.random() * 2 - 1) * 0.03;
    }
  }

  // 构建阴暗潮湿水泥走廊混响脉冲响应：早期离散壁面反射 + 高频衰减的暗沉尾音
  function buildCorridorIR() {
    var sr = ctx.sampleRate, irLen = Math.floor(sr * 2.35);
    var ir = ctx.createBuffer(2, irLen, sr);
    var earlyMs = [11, 23, 37, 54, 73, 96, 124];
    for (var ch = 0; ch < 2; ch++) {
      var d = ir.getChannelData(ch);
      // 早期反射（左右声道轻微错位营造真实走廊宽度）
      for (var e = 0; e < earlyMs.length; e++) {
        var idx = Math.floor(((earlyMs[e] + (ch ? 3.5 : 0) + (e % 2 ? 2.1 : -1.4)) / 1000) * sr);
        if (idx > 0 && idx < irLen - 8) {
          var amp = (0.42 / (1 + e * 0.55)) * (e % 2 === ch ? 1 : -0.82);
          d[idx] += amp;
          d[idx + 1] += amp * 0.55;
          d[idx + 2] += amp * 0.25;
        }
      }
      // 后期扩散：一阶低通随时间越收越暗（真实潮湿墙面会吸掉刺耳高频）
      var lp = 0;
      for (var i = 0; i < irLen; i++) {
        var tt = i / irLen;
        var raw = (Math.random() * 2 - 1);
        var coef = 0.28 * (1 - tt * 0.72) + 0.05;
        lp += coef * (raw - lp);
        var env = Math.pow(1 - tt, 2.75) * (i < 240 ? i / 240 : 1);
        d[i] += lp * env * 0.52;
      }
    }
    return ir;
  }

  function init() {
    if (ctx) {
      if (ctx.state === 'suspended') { try { ctx.resume(); } catch (e) {} }
      return;
    }
    var AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    try { ctx = new AC(); } catch (e) { ctx = null; return; }

    master = ctx.createGain();
    master.gain.value = muted ? 0 : masterVol;
    master.connect(ctx.destination);

    // 母带级联：动态总压限 → 轻微模拟磁带饱和 → 空气低通（兼做受击耳鸣闷糊）
    try {
      comp = ctx.createDynamicsCompressor();
      comp.threshold.value = -15;
      comp.knee.value = 14;
      comp.ratio.value = 4.2;
      comp.attack.value = 0.005;
      comp.release.value = 0.16;
      comp.connect(master);

      shaper = ctx.createWaveShaper();
      shaper.curve = makeSaturationCurve(1.22);
      shaper.oversample = '2x';
      shaper.connect(comp);

      masterLP = ctx.createBiquadFilter();
      masterLP.type = 'lowpass';
      masterLP.frequency.value = 13800;
      masterLP.Q.value = 0.65;
      masterLP.connect(shaper);

      busIn = ctx.createGain();
      busIn.gain.value = 1.0;
      busIn.connect(masterLP);
    } catch (e) {
      busIn = master;
      masterLP = null;
    }

    buildNoiseBuffers();

    // 潮湿阴暗走廊卷积混响总线
    try {
      revConv = ctx.createConvolver();
      revConv.buffer = buildCorridorIR();
      revIn = ctx.createGain(); revIn.gain.value = 1;
      revWet = ctx.createGain(); revWet.gain.value = 0.44;
      revIn.connect(revConv); revConv.connect(revWet); revWet.connect(masterLP || master);
    } catch (e) { revConv = null; revIn = null; revWet = null; }

    startDrone();

    // 真实建筑底噪：按副本实时切换的专属空间声场（商场空厅风道 / 医院氧管灯嗡 / 地铁隧道暗风 / 村落夜风 / 酒店地毯静音等）
    ambGain = ctx.createGain(); ambGain.gain.value = 0.024; ambGain.connect(busIn);
    var anz = ctx.createBufferSource(); anz.buffer = pinkBuf; anz.loop = true;
    ambLP = ctx.createBiquadFilter(); ambLP.type = 'bandpass'; ambLP.frequency.value = 260; ambLP.Q.value = 0.7;
    anz.connect(ambLP); ambLP.connect(ambGain); anz.start();
    var abz = ctx.createBufferSource(); abz.buffer = brownBuf; abz.loop = true;
    sceneEnvF1 = ctx.createBiquadFilter(); sceneEnvF1.type = 'lowpass'; sceneEnvF1.frequency.value = 125; sceneEnvF1.Q.value = 0.9;
    sceneEnvG1 = ctx.createGain(); sceneEnvG1.gain.value = 0.55;
    abz.connect(sceneEnvF1); sceneEnvF1.connect(sceneEnvG1); sceneEnvG1.connect(ambGain); abz.start();
    var acz = ctx.createBufferSource(); acz.buffer = crackleBuf; acz.loop = true;
    sceneEnvF2 = ctx.createBiquadFilter(); sceneEnvF2.type = 'bandpass'; sceneEnvF2.frequency.value = 1800; sceneEnvF2.Q.value = 1.6;
    sceneEnvG2 = ctx.createGain(); sceneEnvG2.gain.value = 0.06;
    acz.connect(sceneEnvF2); sceneEnvF2.connect(sceneEnvG2); sceneEnvG2.connect(ambGain); acz.start();

    try { startWeather(); applyWeather(weatherKind, false); } catch (e) { weatherLayers = null; weatherBus = null; }
    try { startMusic(); applyMusic({ mode: 'off', scene: 'hub', ghost: null, candle: false, day: false }); } catch (e) { music = null; }
  }

  function sendRev(node, amt) {
    if (!revIn || !ctx || outNode) return; // playAt/play3D 已有独立空间混响发送
    if (!amt || amt <= 0) return;
    try {
      var rg = ctx.createGain();
      rg.gain.value = amt;
      node.connect(rg);
      rg.connect(revIn);
    } catch (e) {}
  }

  // 受击耳鸣脑震荡闷糊效果：瞬间把世界高频压暗再缓慢恢复，彻底摆脱卡通感
  function duckConcussion(dur, depthHz) {
    if (!ctx || !masterLP) return;
    var t = now();
    if (t - lastConcuss < 0.15) return;
    lastConcuss = t;
    var d = dur || 0.95;
    var lo = depthHz || 520;
    try {
      masterLP.frequency.cancelScheduledValues(t);
      masterLP.frequency.setValueAtTime(Math.min(masterLP.frequency.value || 13800, 13800), t);
      masterLP.frequency.exponentialRampToValueAtTime(Math.max(180, lo), t + 0.045);
      masterLP.frequency.exponentialRampToValueAtTime(13800, t + d);
    } catch (e) {}
  }

  function setAmbience(kind) {
    if (!ambGain) return;
    var v = kind === 'other' ? 0.062 : kind === 'day' ? 0.024 : 0.032;
    try {
      ambGain.gain.setTargetAtTime(v, now(), 0.7);
      if (ambLP) ambLP.frequency.setTargetAtTime(kind === 'other' ? 165 : kind === 'day' ? 380 : 250, now(), 0.7);
    } catch (e) { ambGain.gain.value = v; }
  }

  function setListener(x, y, yaw) {
    listener.x = x; listener.y = y; listener.yaw = yaw;
    if (!ctx || !ctx.listener) return;
    try {
      var L = ctx.listener, px = x / 64, pz = y / 64, fx = Math.cos(yaw), fz = Math.sin(yaw);
      if (L.positionX) {
        L.positionX.value = px; L.positionY.value = 1.6; L.positionZ.value = pz;
        L.forwardX.value = fx; L.forwardY.value = 0; L.forwardZ.value = fz;
        L.upX.value = 0; L.upY.value = 1; L.upZ.value = 0;
      } else if (L.setPosition && L.setOrientation) {
        L.setPosition(px, 1.6, pz);
        L.setOrientation(fx, 0, fz, 0, 1, 0);
      }
    } catch (e) {}
  }

  function playAt(name, pan, vol) {
    if (!ctx) return;
    try {
      var g = ctx.createGain(); g.gain.value = Math.max(0, Math.min(1.3, vol == null ? 1 : vol));
      var target = busIn || master;
      if (ctx.createStereoPanner) {
        var sp = ctx.createStereoPanner(); sp.pan.value = clampV(pan || 0, -1, 1);
        g.connect(sp); sp.connect(target);
        if (revIn) { var rs2 = ctx.createGain(); rs2.gain.value = 0.48; sp.connect(rs2); rs2.connect(revIn); }
      } else {
        g.connect(target);
      }
      outNode = g;
      play(name);
      outNode = null;
      setTimeout(function () { try { g.disconnect(); } catch (e) {} }, 3600);
    } catch (e) { outNode = null; play(name); }
  }

  function play3D(name, wx, wy, volMul) {
    if (!ctx) return;
    var dx = wx - listener.x, dy = wy - listener.y;
    var d = Math.sqrt(dx * dx + dy * dy) || 1;
    var fwdDot = (dx * Math.cos(listener.yaw) + dy * Math.sin(listener.yaw)) / d;
    var pan = clampV((dx * -Math.sin(listener.yaw) + dy * Math.cos(listener.yaw)) / d * 0.92, -1, 1);
    var vol = clampV(1.16 / (1 + d / 260), 0.06, 1.22) * (volMul == null ? 1 : volMul);
    try {
      var g = ctx.createGain(); g.gain.value = vol;
      var chain = g;
      // 距离空气吸声 + 背后耳廓遮蔽，让远处声音自然变闷
      var airHz = clampV(11500 - d * 16, 1600, 11500);
      if (fwdDot < -0.1) airHz = Math.min(airHz, Math.max(780, 2500 + fwdDot * 1550));
      if (ctx.createBiquadFilter && airHz < 10500) {
        var airLp = ctx.createBiquadFilter();
        airLp.type = 'lowpass';
        airLp.frequency.value = airHz;
        chain.connect(airLp);
        chain = airLp;
      }
      var out = chain;
      if (ctx.createPanner) {
        var pn = ctx.createPanner();
        pn.panningModel = 'HRTF';
        pn.distanceModel = 'inverse';
        pn.refDistance = 1.6;
        pn.maxDistance = 28;
        pn.rolloffFactor = 0.85;
        if (pn.positionX) { pn.positionX.value = wx / 64; pn.positionY.value = 1.5; pn.positionZ.value = wy / 64; }
        else if (pn.setPosition) pn.setPosition(wx / 64, 1.5, wy / 64);
        chain.connect(pn);
        out = pn;
      } else if (ctx.createStereoPanner) {
        var sp = ctx.createStereoPanner(); sp.pan.value = pan; chain.connect(sp); out = sp;
      }
      out.connect(busIn || master);
      if (revIn) { var rs = ctx.createGain(); rs.gain.value = clampV(0.36 + d / 650, 0.36, 0.78); out.connect(rs); rs.connect(revIn); }
      outNode = g;
      play(name);
      outNode = null;
      setTimeout(function () { try { g.disconnect(); out.disconnect(); } catch (e) {} }, 4500);
    } catch (e) { outNode = null; play(name); }
  }

  // 红鬼烛持续燃烧：真实油蜡火焰呼呼抖动 + 烛芯细微爆裂噼啪
  function setCandle(on) {
    on = !!on;
    if (on === candleOn && (candleLayer || !on)) { candleOn = on; return; }
    candleOn = on;
    if (!ctx) return;
    if (on && !candleLayer) {
      try {
        var g = ctx.createGain(); g.gain.value = 0.001; g.connect(busIn || master);
        if (revIn) { var rs = ctx.createGain(); rs.gain.value = 0.22; g.connect(rs); rs.connect(revIn); }
        var s1 = ctx.createBufferSource(); s1.buffer = brownBuf; s1.loop = true;
        var f1 = ctx.createBiquadFilter(); f1.type = 'bandpass'; f1.frequency.value = 190; f1.Q.value = 0.9;
        var g1 = ctx.createGain(); g1.gain.value = 0.65;
        s1.connect(f1); f1.connect(g1); g1.connect(g); s1.start();

        var s2 = ctx.createBufferSource(); s2.buffer = crackleBuf; s2.loop = true;
        var f2 = ctx.createBiquadFilter(); f2.type = 'bandpass'; f2.frequency.value = 2800; f2.Q.value = 1.4;
        var g2 = ctx.createGain(); g2.gain.value = 0.28;
        s2.connect(f2); f2.connect(g2); g2.connect(g); s2.start();

        candleLayer = { s1: s1, s2: s2, f1: f1, g: g };
      } catch (e) { candleLayer = null; }
    }
    if (!on && candleLayer) {
      var L = candleLayer; candleLayer = null;
      try { L.g.gain.setTargetAtTime(0.0001, now(), 0.08); } catch (e) {}
      setTimeout(function () { try { L.s1.stop(); L.s2.stop(); L.g.disconnect(); } catch (e) {} }, 600);
    }
  }

  // 血量低 / 侵蚀高：沉闷胸腔心跳 + 颤抖吸气呼气
  function setVitals(hp01, er01) {
    vitals.hp = clampV(hp01 == null ? 1 : hp01, 0, 1);
    vitals.er = clampV(er01 == null ? 0 : er01, 0, 1);
    if (!ctx || vitalTimer) return;
    vitalTimer = setInterval(function () {
      if (!ctx || ctx.state !== 'running' || muted) return;
      var t = ctx.currentTime;
      if (candleOn && candleLayer) {
        try {
          candleLayer.f1.frequency.setTargetAtTime(155 + Math.random() * 145, t, 0.04);
          candleLayer.g.gain.setTargetAtTime(0.032 + Math.random() * 0.026, t, 0.05);
        } catch (e) {}
      }
      var stress = Math.max(1 - vitals.hp, vitals.er * 0.82);
      if (stress < 0.28) { vitals.nextHb = 0; vitals.nextBr = 0; return; }
      if (t >= vitals.nextHb) {
        vitals.nextHb = t + (1.06 - stress * 0.56);
        try {
          var g0 = ctx.createGain(); g0.gain.value = 0.26 + stress * 0.44; g0.connect(busIn || master);
          outNode = g0; play('heartbeat'); outNode = null;
          setTimeout(function () { try { g0.disconnect(); } catch (e) {} }, 2200);
        } catch (e) { outNode = null; }
      }
      if (vitals.er > 0.40 && t >= vitals.nextBr) {
        vitals.nextBr = t + 2.2 + Math.random() * 1.4;
        // 真实颤抖呼吸：先吸气（高频收窄）后颤声呼气（低频松弛）
        try {
          noiseBufAt(pinkBuf, 0.52, 0.03 + vitals.er * 0.048, 'bandpass', 720, 1180, 2.2, t, 0.16, 0.06, 0.12);
          noiseBufAt(pinkBuf, 0.92, 0.035 + vitals.er * 0.058, 'bandpass', 620, 360, 1.8, t + 0.58, 0.12, 0.18, 0.18);
        } catch (e) {}
      }
    }, 60);
  }

  // 深层暗室空气压迫底噪（用棕噪/粉噪极低通滤波，告别嗡嗡正弦振荡器感）
  function startDrone() {
    droneGain = ctx.createGain();
    droneGain.gain.value = 0.048;
    droneGain.connect(busIn || master);

    var br = ctx.createBufferSource(); br.buffer = brownBuf; br.loop = true;
    droneLP = ctx.createBiquadFilter(); droneLP.type = 'lowpass'; droneLP.frequency.value = 92; droneLP.Q.value = 1.2;
    var bg = ctx.createGain(); bg.gain.value = 0.85;
    br.connect(droneLP); droneLP.connect(bg); bg.connect(droneGain); br.start();

    var lfo = ctx.createOscillator(); lfo.type = 'sine'; lfo.frequency.value = 0.055;
    var lg = ctx.createGain(); lg.gain.value = 26;
    lfo.connect(lg); lg.connect(droneLP.frequency); lfo.start();

    var sub = ctx.createOscillator(); sub.type = 'sine'; sub.frequency.value = 41.2;
    var sg = ctx.createGain(); sg.gain.value = 0.22;
    sub.connect(sg); sg.connect(droneGain); sub.start();

    // 紧张层：近鬼时的低频压迫震颤（不再是刺耳锯齿蜂鸣，而是胸腔共振低浪 + 暗金属摩擦）
    tensionNode = ctx.createGain(); tensionNode.gain.value = 0;
    tensionNode.connect(busIn || master);

    var tb = ctx.createBufferSource(); tb.buffer = brownBuf; tb.loop = true;
    var tlp = ctx.createBiquadFilter(); tlp.type = 'bandpass'; tlp.frequency.value = 64; tlp.Q.value = 2.4;
    var tg = ctx.createGain(); tg.gain.value = 0.9;
    tb.connect(tlp); tlp.connect(tg); tg.connect(tensionNode); tb.start();

    var tp = ctx.createBufferSource(); tp.buffer = pinkBuf; tp.loop = true;
    var tbp = ctx.createBiquadFilter(); tbp.type = 'bandpass'; tbp.frequency.value = 340; tbp.Q.value = 6.5;
    var tpg = ctx.createGain(); tpg.gain.value = 0.24;
    tp.connect(tbp); tbp.connect(tpg); tpg.connect(tensionNode); tp.start();

    var lfo3 = ctx.createOscillator(); lfo3.type = 'sine'; lfo3.frequency.value = 1.85;
    var lg3 = ctx.createGain(); lg3.gain.value = 0.22;
    lfo3.connect(lg3); lg3.connect(tg.gain); lfo3.start();
  }

  function setTension(v) {
    v = clampV(v, 0, 1.4);
    if (tensionNode) {
      try {
        tensionNode.gain.cancelScheduledValues(now());
        tensionNode.gain.linearRampToValueAtTime(0.085 * v, now() + 0.45);
      } catch (e) {}
    }
  }

  function toggleMute() {
    muted = !muted;
    if (master) master.gain.value = muted ? 0 : masterVol;
    return muted;
  }

  function setVolume(v) {
    masterVol = clampV(v == null ? 0.88 : v, 0, 1.5);
    if (master) { try { master.gain.setTargetAtTime(muted ? 0 : masterVol, now(), 0.05); } catch (e) { master.gain.value = muted ? 0 : masterVol; } }
  }

  // =========================================================================
  // 核心物理建模音频原语（替代干涩裸振荡器，所有声音带自然材质与空间混响）
  // =========================================================================
  function noiseBufAt(buf, dur, peak, fType, f0, f1, q, when, atk, hold, revAmt) {
    if (!ctx || !buf) return;
    var t = when == null ? now() : when;
    var a = Math.min(Math.max(0.001, atk == null ? 0.006 : atk), Math.max(0.001, dur * 0.48));
    var h = Math.max(0, hold == null ? 0 : hold);
    if (a + h > dur - 0.008) h = Math.max(0, dur - 0.008 - a);
    var src = ctx.createBufferSource();
    src.buffer = buf; src.loop = true;
    var f = ctx.createBiquadFilter();
    f.type = fType || 'bandpass';
    f.frequency.setValueAtTime(Math.max(20, f0 || 600), t);
    if (f1 && f1 !== f0) f.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + dur);
    f.Q.value = q == null ? 1 : q;
    var g = ctx.createGain();
    g.gain.value = 0.0001;
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(Math.max(0.0002, peak || 0.1), t + a);
    if (h > 0.001) {
      g.gain.exponentialRampToValueAtTime(Math.max(0.0002, (peak || 0.1) * 0.82), t + a + h);
    }
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    src.connect(f); f.connect(g); g.connect(dest());
    if (revAmt) sendRev(g, revAmt);
    src.start(t, Math.random() * Math.max(0.2, buf.duration - 0.25));
    src.stop(t + dur + 0.04);
  }

  function clockOut() { return dest(); }

  function clockTone(type, f0, f1, dur, peak, when, attack, hold, cutoff0, cutoff1, q, revAmt) {
    if (!ctx) return;
    var t = when == null ? now() : when;
    var a = Math.min(Math.max(0.001, attack == null ? 0.006 : attack), Math.max(0.001, dur * 0.45));
    var h = Math.max(0, hold == null ? 0 : hold);
    if (a + h > dur - 0.012) h = Math.max(0, dur - 0.012 - a);
    var o = ctx.createOscillator();
    o.type = type;
    o.frequency.setValueAtTime(Math.max(1, f0), t);
    if (f1 && f1 !== f0) o.frequency.exponentialRampToValueAtTime(Math.max(1, f1), t + dur);
    var g = ctx.createGain();
    g.gain.value = 0.0001;
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(Math.max(0.0002, peak), t + a);
    if (h > 0.001) {
      g.gain.exponentialRampToValueAtTime(Math.max(0.0002, peak * 0.82), t + a + h);
      g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    } else {
      g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    }
    if (cutoff0) {
      var f = ctx.createBiquadFilter();
      f.type = 'lowpass';
      f.frequency.setValueAtTime(Math.max(20, cutoff0), t);
      if (cutoff1 && cutoff1 !== cutoff0) f.frequency.exponentialRampToValueAtTime(Math.max(20, cutoff1), t + dur);
      f.Q.value = q || 0.8;
      o.connect(f); f.connect(g);
    } else {
      o.connect(g);
    }
    g.connect(dest());
    if (revAmt) sendRev(g, revAmt);
    o.start(t); o.stop(t + dur + 0.05);
  }

  function clockNoise(dur, peak, type, f0, f1, q, when, attack, hold, revAmt) {
    noiseBufAt(noiseBuf, dur, peak, type, f0, f1, q, when, attack, hold, revAmt);
  }

  // 物理模态共振器：金属、铁链、铜锣、铜钱、陶瓷、玻璃、棺材钉、黄金盒的真实共鸣
  function modalHit(when, freqs, amps, decays, jitterAmt, revAmt, strikeNoiseHz, strikePeak) {
    if (!ctx) return;
    var t = when == null ? now() : when;
    var j = jitterAmt == null ? 0.015 : jitterAmt;
    if (strikePeak) {
      noiseBufAt(crackleBuf, 0.024, strikePeak, 'bandpass', strikeNoiseHz || 2800, (strikeNoiseHz || 2800) * 0.65, 1.4, t, 0.001, 0, revAmt || 0.25);
    }
    for (var i = 0; i < freqs.length; i++) {
      var f = jit(freqs[i], j);
      clockTone('sine', f, f * 0.996, decays[i], amps[i], t + i * 0.0008, 0.0015, 0, 0, 0, 0.7, revAmt);
    }
  }

  // 真实粘滑摩擦（Stick-Slip）：木门合页吱呀、老梁承重、麻绳拉紧、假人关节
  // 用不规则微小冲击脉冲激发木/铁共振腔，彻底消灭卡通锯齿波滑音
  function stickSlipCreak(when, dur, rate0, rate1, bodyHz, peak, revAmt) {
    if (!ctx) return;
    var t = when == null ? now() : when;
    var bus = ctx.createGain(); bus.gain.value = 1;
    // 三个木腔/锈铁共振峰
    var f1 = ctx.createBiquadFilter(); f1.type = 'bandpass'; f1.frequency.value = bodyHz || 380; f1.Q.value = 6.5;
    var f2 = ctx.createBiquadFilter(); f2.type = 'bandpass'; f2.frequency.value = (bodyHz || 380) * 2.42; f2.Q.value = 8.0;
    var f3 = ctx.createBiquadFilter(); f3.type = 'bandpass'; f3.frequency.value = (bodyHz || 380) * 4.85; f3.Q.value = 9.5;
    var g1 = ctx.createGain(); g1.gain.value = 0.72;
    var g2 = ctx.createGain(); g2.gain.value = 0.45;
    var g3 = ctx.createGain(); g3.gain.value = 0.22;
    var out = ctx.createGain(); out.gain.value = peak || 0.22;
    bus.connect(f1); f1.connect(g1); g1.connect(out);
    bus.connect(f2); f2.connect(g2); g2.connect(out);
    bus.connect(f3); f3.connect(g3); g3.connect(out);
    out.connect(dest());
    sendRev(out, revAmt == null ? 0.42 : revAmt);

    // 随时间变化的不均匀粘滑颗粒脉冲
    var cur = 0, stepN = 0;
    while (cur < dur && stepN < 90) {
      var u = cur / dur;
      var rate = rate0 + (rate1 - rate0) * u + Math.sin(u * 13.7) * 4.5;
      rate = Math.max(9, Math.min(75, rate));
      var env = Math.sin(Math.PI * Math.pow(u, 0.85)) * (0.65 + 0.35 * Math.random());
      var src = ctx.createBufferSource(); src.buffer = crackleBuf;
      var pg = ctx.createGain();
      pg.gain.setValueAtTime(0.0001, t + cur);
      pg.gain.exponentialRampToValueAtTime(Math.max(0.001, env * 0.9), t + cur + 0.002);
      pg.gain.exponentialRampToValueAtTime(0.0001, t + cur + 0.016);
      src.connect(pg); pg.connect(bus);
      src.start(t + cur, Math.random() * 2.2);
      src.stop(t + cur + 0.022);
      cur += (1 / rate) * (0.78 + Math.random() * 0.46);
      stepN++;
    }
    setTimeout(function () { try { bus.disconnect(); out.disconnect(); } catch (e) {} }, (dur + 0.9) * 1000);
  }

  // 真实水滴声（Minnaert 气泡声学：频率必须向上急挑，绝不向下滑！）
  function realWaterDrop(when, pitch, vol, revAmt) {
    if (!ctx) return;
    var t = when == null ? now() : when;
    var p = jit(pitch || 980, 0.08);
    var v = vol == null ? 0.14 : vol;
    // 瞬间水面微小溅击
    noiseBufAt(pinkBuf, 0.014, v * 0.45, 'bandpass', p * 2.2, p * 3.1, 2.2, t, 0.001, 0, revAmt || 0.55);
    // Minnaert 上挑气泡声
    clockTone('sine', p, p * 2.48, 0.036, v, t + 0.002, 0.002, 0, 0, 0, 0.7, revAmt == null ? 0.65 : revAmt);
    clockTone('sine', p * 1.42, p * 2.95, 0.024, v * 0.28, t + 0.003, 0.002, 0, 0, 0, 0.7, revAmt == null ? 0.55 : revAmt);
  }

  // 物理肉体/骨裂/重物撞击发生器（彻底替代卡通下坠锯齿波）
  function visceralImpact(when, weight, wet, bone, revAmt) {
    if (!ctx) return;
    var t = when == null ? now() : when;
    var w = weight == null ? 1.0 : weight;
    var r = revAmt == null ? 0.38 : revAmt;
    // 1. 极短胸腔超低频实心冲击（<95ms，扎实不拖尾成“咚嗡”卡通音）
    clockTone('sine', jit(76, 0.06), 27, 0.14, 0.48 * w, t, 0.002, 0.012, 0, 0, 0.7, r * 0.4);
    noiseBufAt(brownBuf, 0.22, 0.46 * w, 'lowpass', 240, 58, 0.85, t, 0.002, 0.018, r);
    // 2. 衣物/皮肉中低频闷拍
    noiseBufAt(pinkBuf, 0.11, 0.34 * w, 'bandpass', 420, 160, 1.1, t, 0.002, 0.008, r);
    // 3. 湿冷撕裂层
    if (wet) {
      noiseBufAt(crackleBuf, 0.22, 0.26 * wet, 'bandpass', 1450, 420, 1.8, t + 0.012, 0.004, 0.025, r);
      noiseBufAt(pinkBuf, 0.26, 0.19 * wet, 'bandpass', 780, 290, 2.4, t + 0.018, 0.006, 0.02, r);
    }
    // 4. 错落干脆的骨节/颈椎错位脆裂
    if (bone) {
      var bn = [0.004, 0.024, 0.052];
      for (var i = 0; i < bn.length; i++) {
        noiseBufAt(crackleBuf, 0.026, (0.32 - i * 0.06) * bone, 'bandpass', jit(2350 - i * 320, 0.12), 1100, 2.4, t + bn[i], 0.001, 0, r * 0.9);
        noiseBufAt(pinkBuf, 0.018, (0.20 - i * 0.04) * bone, 'highpass', 2600, 1400, 0.9, t + bn[i], 0.001, 0, r * 0.8);
      }
    }
  }

  // 三共振峰人声/阴灵声道建模（真实气声 + 声带颤动 + 三个声道共振峰 + 走廊回声）
  // 彻底取代“锯齿波滑音像特雷门琴/卡通幽灵”的旧 fxCry
  function vocalFormant(when, dur, f0, fMid, fEnd, peak, breathiness, vowel, vibRate, vibDepth, revAmt) {
    if (!ctx) return;
    var t = when == null ? now() : when;
    var br = breathiness == null ? 0.58 : breathiness;
    // 元音共振峰组（a / u / ee / gasp）
    var formants = vowel === 'u' ? [340, 740, 2250]
      : vowel === 'ee' ? [310, 2150, 2850]
      : vowel === 'gasp' ? [560, 1380, 2520]
      : [680, 1180, 2620]; // 哀号 'a/o'

    var srcBus = ctx.createGain(); srcBus.gain.value = 1;

    // 声带脉冲源：低通滤波后的软削波锯齿波（比裸锯齿温暖得多，像真声带）
    var osc = ctx.createOscillator();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(Math.max(45, f0), t);
    osc.frequency.exponentialRampToValueAtTime(Math.max(45, fMid), t + dur * 0.42);
    osc.frequency.exponentialRampToValueAtTime(Math.max(45, fEnd), t + dur);
    if (vibDepth) {
      var lfo = ctx.createOscillator(); lfo.type = 'sine'; lfo.frequency.value = vibRate || 5.2;
      var lg = ctx.createGain(); lg.gain.value = vibDepth;
      lfo.connect(lg); lg.connect(osc.frequency);
      lfo.start(t); lfo.stop(t + dur + 0.05);
    }
    var glotLP = ctx.createBiquadFilter(); glotLP.type = 'lowpass'; glotLP.frequency.value = 1450; glotLP.Q.value = 0.7;
    var glotG = ctx.createGain(); glotG.gain.value = 1 - br * 0.55;
    osc.connect(glotLP); glotLP.connect(glotG); glotG.connect(srcBus);

    // 真实气声摩擦源（粉噪，让声音有“漏风、沙哑、干枯喉咙”的恐怖实感）
    var nz = ctx.createBufferSource(); nz.buffer = pinkBuf; nz.loop = true;
    var nzG = ctx.createGain(); nzG.gain.value = br * 1.45;
    nz.connect(nzG); nzG.connect(srcBus);

    // 并联三共振峰滤波腔体
    var env = ctx.createGain(); env.gain.value = 0.0001;
    var fGains = [0.95, 0.58, 0.24], fQs = [5.2, 6.8, 8.5];
    for (var i = 0; i < 3; i++) {
      var bp = ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.setValueAtTime(formants[i], t);
      bp.frequency.linearRampToValueAtTime(formants[i] * (i === 0 ? 0.88 : 1.08), t + dur);
      bp.Q.value = fQs[i];
      var fg = ctx.createGain(); fg.gain.value = fGains[i];
      srcBus.connect(bp); bp.connect(fg); fg.connect(env);
    }

    var atk = Math.min(dur * 0.35, 0.075);
    env.gain.setValueAtTime(0.0001, t);
    env.gain.exponentialRampToValueAtTime(Math.max(0.0002, peak), t + atk);
    env.gain.exponentialRampToValueAtTime(Math.max(0.0002, peak * 0.65), t + dur * 0.62);
    env.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    env.connect(dest());
    sendRev(env, revAmt == null ? 0.68 : revAmt);

    osc.start(t); osc.stop(t + dur + 0.05);
    nz.start(t, Math.random() * 2.2); nz.stop(t + dur + 0.05);
    setTimeout(function () { try { srcBus.disconnect(); env.disconnect(); } catch (e) {} }, (dur + 0.4) * 1000);
  }

  // 贴耳沙哑低语音节（鬼叫名用：纯气声共振峰 + 极弱沙哑浊音，恐怖贴耳）
  function fxMurmurSyllable(t, dur, amp, f0, formant) {
    noiseBufAt(pinkBuf, dur * 0.92, amp * 0.82, 'bandpass', (formant || 1650) * 1.15, (formant || 1650) * 0.68, 3.8, t, Math.min(0.028, dur * 0.32), dur * 0.16, 0.45);
    noiseBufAt(noiseBuf, dur * 0.38, amp * 0.35, 'bandpass', 4600, 3100, 3.2, t, 0.008, 0.02, 0.35); // 齿音 s/sh
    vocalFormant(t + 0.008, dur * 0.88, f0 * 1.05, f0 * 0.96, f0 * 0.84, amp * 0.42, 0.82, 'gasp', 4.5, 4, 0.42);
  }

  // 真实木门敲击/猛撞（空心木门板低腔 + 指节硬拍 + 门框震颤 + 走廊回声）
  function fxDoorKnock(t, s, pitch) {
    var p = jit(pitch || 1, 0.04);
    var v = s || 1;
    // 指节/手掌瞬间硬拍
    noiseBufAt(crackleBuf, 0.022, 0.24 * v, 'bandpass', 1850 * p, 920 * p, 1.5, t, 0.001, 0, 0.55);
    // 空心木门板共振峰（两个木板模态 + 门框低闷）
    noiseBufAt(pinkBuf, 0.095, 0.34 * v, 'bandpass', 360 * p, 195 * p, 2.6, t, 0.0015, 0.004, 0.6);
    noiseBufAt(brownBuf, 0.18, 0.38 * v, 'lowpass', 210 * p, 78 * p, 1.1, t, 0.002, 0.006, 0.55);
    modalHit(t, [118 * p, 238 * p, 412 * p], [0.18 * v, 0.09 * v, 0.045 * v], [0.14, 0.085, 0.05], 0.02, 0.55);
  }

  // 真实干咳/湿咳（噪声主导的喉部气流爆破 + 胸腔共鸣，绝不出现电子音）
  function fxCough(t, s, pitch) {
    var p = jit(pitch || 1, 0.06), v = s || 1;
    noiseBufAt(pinkBuf, 0.085, 0.32 * v, 'bandpass', 820 * p, 390 * p, 1.8, t, 0.003, 0.008, 0.5);
    noiseBufAt(crackleBuf, 0.068, 0.24 * v, 'bandpass', 1950 * p, 980 * p, 2.2, t + 0.003, 0.002, 0.006, 0.45);
    noiseBufAt(brownBuf, 0.13, 0.24 * v, 'lowpass', 340 * p, 110 * p, 0.9, t + 0.005, 0.004, 0, 0.45);
    vocalFormant(t + 0.004, 0.088, 175 * p, 138 * p, 92 * p, 0.15 * v, 0.85, 'gasp', 18, 14, 0.45);
    // 尾音喉部抽气咔一声
    noiseBufAt(pinkBuf, 0.07, 0.14 * v, 'bandpass', 1280 * p, 640 * p, 2.6, t + 0.068, 0.004, 0, 0.4);
  }

  // 真实生锈铁链环碰撞（多阶非谐金属模态 + 锈铁刮擦颗粒）
  function fxChainTick(when, v, pitch) {
    var p = jit(pitch || 1, 0.05), s = v || 1;
    noiseBufAt(crackleBuf, 0.032, 0.18 * s, 'bandpass', 3600 * p, 2100 * p, 2.2, when, 0.001, 0, 0.55);
    modalHit(when, [940 * p, 1485 * p, 2210 * p, 3190 * p, 4520 * p, 6180 * p],
      [0.065 * s, 0.058 * s, 0.046 * s, 0.034 * s, 0.022 * s, 0.014 * s],
      [0.24, 0.19, 0.14, 0.10, 0.07, 0.045], 0.025, 0.55);
  }

  // 真实玻璃裂纹与爆碎
  function fxGlassCrack(t, v) {
    var s = v || 1;
    noiseBufAt(crackleBuf, 0.018, 0.18 * s, 'highpass', 4800, 3200, 1.0, t, 0.001, 0, 0.5);
    modalHit(t, [4920, 6480, 8140], [0.042 * s, 0.032 * s, 0.022 * s], [0.065, 0.048, 0.032], 0.04, 0.5);
  }

  function fxGlassBurst(t, s) {
    var v = s || 1;
    noiseBufAt(crackleBuf, 0.12, 0.38 * v, 'highpass', 3600, 1600, 0.9, t, 0.001, 0.012, 0.65);
    noiseBufAt(pinkBuf, 0.28, 0.24 * v, 'bandpass', 4400, 1400, 1.2, t + 0.006, 0.002, 0.02, 0.65);
    // 镜框爆裂低闷底
    noiseBufAt(brownBuf, 0.16, 0.22 * v, 'lowpass', 260, 85, 0.9, t, 0.002, 0, 0.45);
    // 错落飞溅落地碎玻璃
    var fs = [2840, 3690, 4480, 5310, 6240, 7380, 8620, 9850];
    for (var i = 0; i < fs.length; i++) {
      var dt = i * 0.007 + Math.random() * 0.008;
      modalHit(t + dt, [fs[i], fs[i] * 1.37], [0.038 * v, 0.022 * v], [0.16 + Math.random() * 0.18, 0.11], 0.05, 0.6);
    }
    // 落地散落玻璃渣回响
    for (var k = 0; k < 7; k++) {
      var lt = t + 0.08 + k * 0.042 + Math.random() * 0.02;
      fxGlassCrack(lt, 0.35 * v * (1 - k * 0.09));
    }
  }

  // =========================================================================
  // 停时 / 回溯钟表音效（保留玩家喜爱的 JOJO 巨钟风，经走廊混响与压限后更厚重震撼）
  // =========================================================================
  function duckForStop(durSec) {
    if (!ctx) return;
    var t = now(), d = durSec || 1.2;
    try {
      if (droneGain) {
        droneGain.gain.cancelScheduledValues(t);
        droneGain.gain.setValueAtTime(droneGain.gain.value, t);
        droneGain.gain.linearRampToValueAtTime(0.003, t + 0.14);
        droneGain.gain.linearRampToValueAtTime(0.048, t + d);
      }
      if (ambGain) {
        ambGain.gain.cancelScheduledValues(t);
        ambGain.gain.setValueAtTime(ambGain.gain.value, t);
        ambGain.gain.linearRampToValueAtTime(0.002, t + 0.12);
        ambGain.gain.linearRampToValueAtTime(0.028, t + d);
      }
    } catch (e) {}
  }

  function sendClockReverb(node, amt) {
    if (!revIn || !ctx) return;
    try {
      var rg = ctx.createGain(); rg.gain.value = amt == null ? 0.56 : amt;
      node.connect(rg); rg.connect(revIn);
    } catch (e) {}
  }

  function clockStrike(when, o) {
    var p = o.pitch, lo = o.low, v = o.vol * 1.22;
    var ring = o.ring == null ? 0.095 : o.ring;
    var body = o.body == null ? 0.22 : o.body;
    var snap = (o.snap == null ? v * 0.92 : o.snap * 1.15);
    var thump = (o.thump == null ? v * 0.88 : o.thump * 1.2);
    var echoAt = o.echoAt == null ? 0.032 : o.echoAt;
    var bus = ctx.createGain(); bus.gain.value = 1; bus.connect(clockOut());
    sendClockReverb(bus, o.rev == null ? 0.6 : o.rev);
    var prevOut = outNode; outNode = bus;
    noiseBufAt(crackleBuf, 0.022, snap, 'bandpass', p * 2.1, p * 1.7, 1.4, when, 0.001);
    clockNoise(0.052, snap * 0.42, 'highpass', 3300, 2500, 0.85, when + 0.0005, 0.001);
    clockTone('triangle', p, p * 0.72, ring, v, when, 0.0015);
    clockTone('sine', p * 1.50, p * 1.44, ring * 1.65, v * 0.36, when + 0.0008, 0.0015);
    clockTone('sine', p * 2.38, p * 2.28, ring * 1.15, v * 0.18, when, 0.0012);
    clockTone('sine', lo, lo * 0.58, body, thump, when + 0.002, 0.0022);
    clockTone('sine', lo * 0.52, lo * 0.38, body * 1.35, thump * 0.55, when + 0.003, 0.004);
    noiseBufAt(brownBuf, body * 0.65, thump * 0.55, 'lowpass', lo * 4.2, lo * 1.8, 0.9, when + 0.001, 0.002);
    if (o.echo !== false) {
      noiseBufAt(crackleBuf, 0.014, snap * 0.36, 'bandpass', p * 1.56, p * 1.38, 1.7, when + echoAt, 0.0012);
      clockTone('triangle', p * 0.8, p * 0.68, ring * 0.65, v * 0.30, when + echoAt, 0.0015);
    }
    outNode = prevOut;
    setTimeout(function () { try { bus.disconnect(); } catch (e) {} }, 2200);
  }

  function clockStart(t) {
    duckForStop(1.8);
    var bus = ctx.createGain(); bus.gain.value = 1; bus.connect(clockOut());
    sendClockReverb(bus, 0.72);
    var prevOut = outNode; outNode = bus;
    clockTone('sawtooth', 165, 29, 0.92, 0.32, t, 0.004, 0.06, 2200, 62, 4.8);
    clockTone('square', 92, 24, 0.86, 0.18, t + 0.004, 0.006, 0.05, 980, 48, 3.6);
    clockTone('sine', 112, 26, 1.05, 0.54, t, 0.004, 0.08);
    clockTone('sine', 64, 22, 1.12, 0.28, t + 0.01, 0.01, 0.08);
    noiseBufAt(pinkBuf, 0.45, 0.28, 'bandpass', 1800, 85, 2.0, t + 0.002, 0.004);
    var mtl = [152, 236, 388, 542, 796, 1188, 1690, 2420];
    var mamp = [0.12, 0.095, 0.078, 0.06, 0.048, 0.036, 0.024, 0.014];
    var mdur = [1.32, 1.18, 1.02, 0.88, 0.72, 0.58, 0.44, 0.32];
    for (var i = 0; i < mtl.length; i++) {
      clockTone(i < 3 ? 'triangle' : 'sine', mtl[i], mtl[i] * 0.94, mdur[i], mamp[i], t + 0.014 + i * 0.005, 0.006);
    }
    var at = t + 0.10, n = 10;
    for (var k = 0; k < n; k++) {
      var u = k / (n - 1), v = 0.11 + 0.10 * u, p = (k % 2 ? 1260 : 1520) - 240 * u;
      noiseBufAt(crackleBuf, 0.014, v * 1.1, 'bandpass', p * 2.0, p * 1.6, 1.6, at, 0.001);
      clockTone('triangle', p, p * 0.68, 0.045, v, at, 0.0014);
      at += 0.055 * (1 - 0.55 * u);
    }
    outNode = prevOut;
    setTimeout(function () { try { bus.disconnect(); } catch (e) {} }, 2800);
  }

  function clockTickFinal(t) {
    clockStrike(t, { pitch: 2120, low: 146, vol: 0.34, snap: 0.35, thump: 0.28, body: 0.18, ring: 0.09, echoAt: 0.024, rev: 0.65 });
    clockTone('sine', 88, 38, 0.36, 0.34, t, 0.004, 0.025);
    var ft = t + 0.12;
    noiseBufAt(crackleBuf, 0.016, 0.18, 'bandpass', 4400, 3600, 1.4, ft, 0.0012);
    clockTone('triangle', 2320, 1740, 0.055, 0.19, ft, 0.0016);
    ft = t + 0.22;
    noiseBufAt(crackleBuf, 0.014, 0.13, 'bandpass', 5100, 4200, 1.6, ft, 0.0012);
    clockTone('triangle', 2540, 1980, 0.05, 0.13, ft, 0.0016);
  }

  function clockEnd(t) {
    noiseBufAt(crackleBuf, 0.026, 0.19, 'bandpass', 2500, 1700, 1.3, t, 0.0015, 0, 0.55);
    clockTone('triangle', 900, 620, 0.09, 0.18, t, 0.0018, 0, 0, 0, 0.8, 0.55);
    clockTone('sine', 154, 84, 0.52, 0.22, t + 0.012, 0.01, 0.05, 0, 0, 0.8, 0.55);
    noiseBufAt(pinkBuf, 0.56, 0.09, 'lowpass', 760, 150, 0.85, t + 0.035, 0.06, 0.12, 0.5);
    modalHit(t + 0.018, [392, 587.33, 803, 1174.66, 1568], [0.09, 0.065, 0.044, 0.03, 0.018], [0.95, 0.88, 0.74, 0.58, 0.42], 0.004, 0.65);
    var at = t + 0.065;
    for (var k = 0; k < 7; k++) {
      var u = k / 6, p = 1380 - 560 * u, lo = 150 - 48 * u, v = 0.145 - 0.065 * u;
      noiseBufAt(crackleBuf, 0.015, v * 1.02, 'bandpass', p * 2.0, p * 1.72, 1.5, at, 0.0012, 0, 0.45);
      clockTone('triangle', p, p * 0.68, 0.058, v, at, 0.0016, 0, 0, 0, 0.8, 0.45);
      clockTone('sine', lo, lo * 0.64, 0.085, v * 0.82, at + 0.002, 0.002);
      at += 0.044 + 0.055 * u;
    }
    var ct = t + 0.645;
    noiseBufAt(crackleBuf, 0.03, 0.14, 'bandpass', 1800, 1050, 1.4, ct, 0.0015, 0, 0.5);
    clockTone('sine', 150, 74, 0.34, 0.21, ct + 0.004, 0.004, 0.02, 0, 0, 0.8, 0.5);
  }

  function clockRewindSelf(t) {
    duckForStop(1.5);
    var bus = ctx.createGain(); bus.gain.value = 1; bus.connect(clockOut());
    sendClockReverb(bus, 0.68);
    var prevOut = outNode; outNode = bus;
    var dur = 1.18;
    clockTone('sawtooth', 72, 680, dur, 0.20, t + 0.01, dur * 0.82, 0.04, 240, 2400, 3.0);
    clockTone('triangle', 54, 320, dur, 0.22, t + 0.01, dur * 0.80, 0.04);
    noiseBufAt(pinkBuf, dur, 0.24, 'bandpass', 220, 3400, 2.0, t + 0.02, dur * 0.84, 0.04);
    var at = t + 0.03, n = 30;
    for (var i = 0; i < n; i++) {
      var u = i / (n - 1), p = (840 + 1380 * u) * (i % 2 ? 0.78 : 1), lo = 96 + 98 * u, v = 0.095 + 0.16 * u;
      noiseBufAt(crackleBuf, 0.014, v * 1.15, 'bandpass', p * 2.0, p * 1.7, 1.5, at, 0.001);
      clockTone('triangle', p, p * 0.68, 0.048, v, at, 0.0014);
      clockTone('sine', lo, lo * 0.65, 0.07, v * 0.85, at + 0.002, 0.002);
      at += 0.062 * (1 - 0.68 * u);
    }
    var lt = t + 1.22;
    noiseBufAt(crackleBuf, 0.03, 0.24, 'bandpass', 1800, 800, 1.2, lt, 0.0012);
    clockTone('triangle', 840, 320, 0.18, 0.22, lt, 0.0015);
    clockTone('sine', 130, 36, 0.48, 0.42, lt + 0.003, 0.004, 0.03);
    outNode = prevOut;
    setTimeout(function () { try { bus.disconnect(); } catch (e) {} }, 2600);
  }

  function clockRewindBig(t) {
    duckForStop(2.2);
    var bus = ctx.createGain(); bus.gain.value = 1; bus.connect(clockOut());
    sendClockReverb(bus, 0.78);
    var prevOut = outNode; outNode = bus;
    clockTone('sine', 96, 26, 0.82, 0.48, t, 0.004, 0.06);
    clockTone('sawtooth', 148, 34, 0.56, 0.22, t, 0.004, 0.03, 1600, 75, 3.8);
    noiseBufAt(brownBuf, 0.34, 0.28, 'lowpass', 720, 72, 0.9, t + 0.002, 0.003);
    var dur = 1.68;
    clockTone('sawtooth', 52, 740, dur, 0.22, t + 0.05, dur * 0.84, 0.05, 180, 3000, 3.6);
    clockTone('triangle', 42, 360, dur, 0.26, t + 0.05, dur * 0.82, 0.05);
    noiseBufAt(pinkBuf, dur, 0.26, 'bandpass', 180, 4000, 1.8, t + 0.06, dur * 0.85, 0.05);
    var at = t + 0.06, n = 44;
    for (var i = 0; i < n; i++) {
      var u = i / (n - 1), p = (680 + 1620 * u) * (i % 2 ? 0.77 : 1), lo = 88 + 112 * u, v = 0.10 + 0.17 * u;
      noiseBufAt(crackleBuf, 0.013, v * 1.15, 'bandpass', p * 2.0, p * 1.7, 1.5, at, 0.001);
      clockTone('triangle', p, p * 0.65, 0.048, v, at, 0.0014);
      clockTone('sine', lo, lo * 0.64, 0.072, v * 0.88, at + 0.002, 0.002);
      at += 0.058 * (1 - 0.68 * u);
    }
    var lt = t + 1.76;
    noiseBufAt(crackleBuf, 0.035, 0.28, 'bandpass', 1600, 720, 1.2, lt, 0.0012);
    clockTone('sine', 124, 32, 0.62, 0.52, lt + 0.003, 0.004, 0.04);
    modalHit(lt + 0.008, [138, 224, 348, 512, 742], [0.12, 0.10, 0.08, 0.06, 0.04], [1.1, 0.95, 0.8, 0.65, 0.5], 0.008, 0.72);
    outNode = prevOut;
    setTimeout(function () { try { bus.disconnect(); } catch (e) {} }, 3400);
  }

  // =========================================================================
  // 12 种鬼 · 写实恐怖预警 pre_<kind> & 命中 strike_<kind>
  // 全材质物理建模 + 受击耳鸣闷糊 + 走廊混响，彻底消除电子卡通感
  // =========================================================================
  function preYing(t) {
    // 贴着后颈掠过的阴风 + 重布料摩擦 + 颈骨极细咔哒
    noiseBufAt(pinkBuf, 0.48, 0.18, 'bandpass', 2400, 680, 1.2, t, 0.11, 0.06, 0.55);
    noiseBufAt(pinkBuf, 0.34, 0.16, 'bandpass', 620, 1420, 1.8, t + 0.05, 0.06, 0.03, 0.45);
    noiseBufAt(crackleBuf, 0.025, 0.22, 'bandpass', 2400, 1400, 2.5, t + 0.24, 0.001, 0, 0.5);
    noiseBufAt(crackleBuf, 0.028, 0.18, 'bandpass', 1980, 1200, 2.8, t + 0.35, 0.001, 0, 0.5);
    noiseBufAt(brownBuf, 0.52, 0.19, 'lowpass', 110, 48, 0.9, t, 0.12, 0.08, 0.45);
  }

  function preKu(t) {
    // 压抑抽噎吸气 + 走廊深处女声哀泣（三共振峰气声人声，非电子滑音）
    noiseBufAt(pinkBuf, 0.24, 0.09, 'bandpass', 740, 1240, 2.2, t + 0.01, 0.07, 0.02, 0.6);
    vocalFormant(t + 0.06, 0.46, 290, 470, 310, 0.28, 0.62, 'u', 5.4, 7, 0.78);
    vocalFormant(t + 0.16, 0.34, 415, 560, 360, 0.14, 0.72, 'a', 6.1, 6, 0.82);
    noiseBufAt(brownBuf, 0.50, 0.11, 'lowpass', 95, 45, 0.9, t + 0.02, 0.12, 0.06, 0.5);
  }

  function preSheng(t) {
    // 真实粗麻绳受力粘滑吱嘎 + 窒息倒吸气
    stickSlipCreak(t + 0.01, 0.32, 22, 48, 420, 0.24, 0.5);
    noiseBufAt(crackleBuf, 0.22, 0.16, 'bandpass', 1650, 2600, 2.6, t + 0.04, 0.04, 0.03, 0.4);
    noiseBufAt(pinkBuf, 0.28, 0.24, 'bandpass', 1100, 2100, 3.0, t + 0.24, 0.07, 0.04, 0.45);
    noiseBufAt(brownBuf, 0.44, 0.20, 'lowpass', 120, 52, 0.9, t + 0.04, 0.1, 0.05, 0.4);
  }

  function preQiao(t) {
    fxDoorKnock(t + 0.01, 0.72, 1.0);
    fxDoorKnock(t + 0.135, 0.85, 0.96);
    fxDoorKnock(t + 0.265, 1.02, 0.91);
  }

  function preJing(t) {
    // 冷镜面共鸣嗡响 + 三道细微玻璃裂纹 + 背后冷气
    modalHit(t + 0.01, [2420, 3480, 4890], [0.045, 0.036, 0.022], [0.55, 0.48, 0.36], 0.01, 0.68);
    fxGlassCrack(t + 0.12, 0.85);
    fxGlassCrack(t + 0.24, 0.68);
    fxGlassCrack(t + 0.34, 0.55);
    noiseBufAt(pinkBuf, 0.36, 0.12, 'bandpass', 920, 1680, 1.8, t + 0.08, 0.08, 0.04, 0.55);
  }

  function preGuiying(t) {
    // 湿冷地面手掌拍地爬行 + 喉咙发干的诡异短促咯咯（无卡通高频哨声）
    var wt = [0.02, 0.11, 0.21, 0.31, 0.41];
    for (var i = 0; i < wt.length; i++) {
      noiseBufAt(pinkBuf, 0.048, 0.16, 'bandpass', 620 - i * 45, 240, 1.8, t + wt[i], 0.003, 0, 0.5);
      noiseBufAt(crackleBuf, 0.035, 0.11, 'bandpass', 1800, 820, 2.2, t + wt[i] + 0.004, 0.002, 0, 0.45);
    }
    for (var g = 0; g < 4; g++) {
      vocalFormant(t + 0.05 + g * 0.085, 0.068, 490 + (g % 2) * 85, 680 + (g % 2) * 90, 420, 0.20, 0.72, 'ee', 11, 14, 0.62);
    }
  }

  function prePaijian(t) {
    // 沉重死手轻拍肩头闷响 + 紧贴耳畔的冰冷长呼气
    visceralImpact(t + 0.015, 0.58, 0, 0, 0.35);
    noiseBufAt(pinkBuf, 0.44, 0.17, 'bandpass', 580, 320, 2.2, t + 0.09, 0.10, 0.06, 0.42);
    noiseBufAt(pinkBuf, 0.36, 0.11, 'bandpass', 1650, 820, 1.8, t + 0.12, 0.09, 0.04, 0.38);
  }

  function preJiaoming(t) {
    // 贴耳沙哑念名四音节 + 细微耳鸣
    noiseBufAt(pinkBuf, 0.55, 0.09, 'bandpass', 1400, 780, 1.6, t + 0.01, 0.06, 0.04, 0.5);
    fxMurmurSyllable(t + 0.02, 0.09, 0.22, 148, 1780);
    fxMurmurSyllable(t + 0.12, 0.08, 0.19, 178, 2050);
    fxMurmurSyllable(t + 0.21, 0.11, 0.24, 136, 1520);
    fxMurmurSyllable(t + 0.34, 0.16, 0.26, 118, 1280);
    clockTone('sine', 4950, 4820, 0.32, 0.028, t + 0.32, 0.05, 0.04, 0, 0, 0.7, 0.3);
  }

  function preKesou(t) {
    fxCough(t + 0.02, 1.15, 1.0);
    fxCough(t + 0.22, 1.38, 0.90);
    noiseBufAt(pinkBuf, 0.42, 0.08, 'bandpass', 720, 440, 1.4, t + 0.05, 0.10, 0, 0.45);
  }

  function preGuihua(t) {
    // 粗糙画布摩擦 + 真实浓稠颜料滴落（上挑气泡声）+ 压抑低频墙震
    noiseBufAt(pinkBuf, 0.38, 0.18, 'bandpass', 360, 820, 1.6, t + 0.01, 0.05, 0.04, 0.5);
    noiseBufAt(crackleBuf, 0.32, 0.14, 'bandpass', 1350, 620, 2.0, t + 0.04, 0.04, 0.02, 0.45);
    realWaterDrop(t + 0.22, 620, 0.18, 0.62);
    realWaterDrop(t + 0.36, 510, 0.15, 0.62);
    noiseBufAt(brownBuf, 0.55, 0.26, 'lowpass', 120, 48, 1.0, t + 0.02, 0.14, 0.08, 0.55);
  }

  function preGuicha(t) {
    // 沉重锈铁链拖地三响 + 干枯阴纸翻页
    fxChainTick(t + 0.02, 1.15, 0.96);
    fxChainTick(t + 0.10, 0.92, 1.08);
    fxChainTick(t + 0.17, 0.75, 0.90);
    noiseBufAt(crackleBuf, 0.24, 0.18, 'bandpass', 2400, 3800, 1.5, t + 0.24, 0.03, 0.03, 0.48);
    noiseBufAt(pinkBuf, 0.22, 0.16, 'bandpass', 1100, 2200, 1.6, t + 0.26, 0.04, 0.02, 0.48);
  }

  function preChaidao(t) {
    // 锈铁刀刃贴着水泥地拖出的砂砾刮擦 + 冷铁泛音 + 沉重举刀破风
    noiseBufAt(crackleBuf, 0.44, 0.24, 'bandpass', 2100, 4600, 2.6, t + 0.01, 0.04, 0.08, 0.58);
    noiseBufAt(pinkBuf, 0.40, 0.15, 'bandpass', 1450, 3200, 3.4, t + 0.03, 0.05, 0.06, 0.55);
    modalHit(t + 0.04, [1740, 2580, 3640, 4910], [0.042, 0.034, 0.022, 0.014], [0.38, 0.30, 0.22, 0.15], 0.02, 0.62);
    noiseBufAt(brownBuf, 0.55, 0.24, 'lowpass', 130, 52, 1.0, t + 0.03, 0.08, 0.10, 0.48);
    noiseBufAt(pinkBuf, 0.24, 0.18, 'bandpass', 380, 1080, 1.5, t + 0.32, 0.06, 0.02, 0.45);
  }

  // ---- 12 种鬼 · 真实恐怖命中 strike_<kind> ----
  function strikeYing(t) {
    duckConcussion(1.05, 480);
    noiseBufAt(pinkBuf, 0.38, 0.26, 'bandpass', 3600, 480, 1.1, t, 0.04, 0.02, 0.55);
    visceralImpact(t + 0.04, 1.15, 0.55, 1.25, 0.52);
    visceralImpact(t + 0.19, 0.72, 0.35, 0.95, 0.48);
    // 黑影吞没的胸腔窒息深低浪
    noiseBufAt(brownBuf, 0.98, 0.36, 'lowpass', 175, 42, 1.1, t + 0.08, 0.08, 0.18, 0.65);
    clockTone('sine', 54, 24, 0.95, 0.24, t + 0.08, 0.08, 0.14);
  }

  function strikeKu(t) {
    duckConcussion(1.15, 540);
    visceralImpact(t + 0.02, 0.9, 0, 0, 0.5);
    // 凄厉撕裂的女声丧哭在水泥走廊回荡 + 刺耳耳鸣
    vocalFormant(t + 0.01, 0.64, 340, 740, 360, 0.36, 0.52, 'a', 6.4, 13, 0.85);
    vocalFormant(t + 0.08, 0.58, 285, 610, 310, 0.22, 0.65, 'u', 5.8, 10, 0.88);
    vocalFormant(t + 0.44, 0.42, 420, 590, 290, 0.16, 0.72, 'u', 6.2, 9, 0.85);
    clockTone('sine', 4580, 4380, 0.95, 0.036, t + 0.06, 0.05, 0.22, 0, 0, 0.7, 0.35);
    noiseBufAt(brownBuf, 0.82, 0.28, 'lowpass', 190, 48, 0.9, t + 0.03, 0.06, 0.12, 0.6);
  }

  function strikeSheng(t) {
    duckConcussion(1.0, 460);
    stickSlipCreak(t + 0.01, 0.48, 26, 62, 390, 0.30, 0.55);
    visceralImpact(t + 0.05, 0.95, 0.45, 0.65, 0.45);
    // 扼喉窒息抽气与喉骨压迫
    vocalFormant(t + 0.12, 0.34, 175, 132, 86, 0.26, 0.84, 'gasp', 8.5, 9, 0.52);
    noiseBufAt(pinkBuf, 0.36, 0.22, 'bandpass', 1450, 620, 2.8, t + 0.32, 0.03, 0.04, 0.48);
    noiseBufAt(brownBuf, 0.92, 0.32, 'lowpass', 180, 46, 0.95, t + 0.05, 0.08, 0.14, 0.55);
  }

  function strikeQiao(t) {
    duckConcussion(1.1, 500);
    // 门板轰然撞裂 + 木屑崩飞 + 沉重震响
    fxDoorKnock(t + 0.01, 1.35, 0.78);
    visceralImpact(t + 0.02, 1.25, 0, 0.85, 0.6);
    noiseBufAt(crackleBuf, 0.34, 0.34, 'bandpass', 1650, 520, 1.4, t + 0.04, 0.004, 0.03, 0.65);
    fxDoorKnock(t + 0.14, 0.68, 0.72);
    noiseBufAt(brownBuf, 0.86, 0.34, 'lowpass', 220, 48, 1.0, t + 0.03, 0.01, 0.12, 0.68);
  }

  function strikeJing(t) {
    duckConcussion(1.0, 560);
    fxGlassBurst(t + 0.01, 1.05);
    fxGlassBurst(t + 0.18, 0.52);
    visceralImpact(t + 0.02, 0.92, 0.55, 0, 0.55);
    clockTone('sine', 5120, 4720, 0.72, 0.03, t + 0.12, 0.06, 0.15, 0, 0, 0.7, 0.45);
  }

  function strikeGuiying(t) {
    duckConcussion(0.95, 520);
    vocalFormant(t + 0.01, 0.42, 480, 960, 580, 0.34, 0.60, 'ee', 9.2, 24, 0.72);
    visceralImpact(t + 0.14, 0.95, 1.05, 0.75, 0.5);
    noiseBufAt(crackleBuf, 0.28, 0.28, 'bandpass', 2200, 620, 1.8, t + 0.18, 0.006, 0.03, 0.55);
    for (var g = 0; g < 3; g++) {
      vocalFormant(t + 0.30 + g * 0.085, 0.075, 540 + g * 45, 760, 460, 0.18, 0.75, 'ee', 10, 16, 0.68);
    }
    noiseBufAt(brownBuf, 0.75, 0.26, 'lowpass', 160, 48, 0.9, t + 0.08, 0.06, 0.1, 0.52);
  }

  function strikePaijian(t) {
    duckConcussion(1.05, 480);
    visceralImpact(t + 0.01, 1.32, 0.25, 1.15, 0.48);
    // 颈椎强行扭转喀啦声 + 贴耳冷气
    stickSlipCreak(t + 0.09, 0.28, 28, 54, 620, 0.24, 0.48);
    noiseBufAt(pinkBuf, 0.45, 0.16, 'bandpass', 620, 290, 2.0, t + 0.12, 0.06, 0.06, 0.5);
    noiseBufAt(brownBuf, 0.88, 0.34, 'lowpass', 185, 44, 0.95, t + 0.04, 0.04, 0.12, 0.55);
  }

  function strikeJiaoming(t) {
    duckConcussion(1.2, 460);
    visceralImpact(t + 0.02, 1.0, 0, 0, 0.5);
    fxMurmurSyllable(t + 0.01, 0.12, 0.28, 155, 1780);
    fxMurmurSyllable(t + 0.12, 0.10, 0.30, 192, 2020);
    fxMurmurSyllable(t + 0.22, 0.15, 0.32, 134, 1480);
    fxMurmurSyllable(t + 0.37, 0.22, 0.28, 102, 980);
    fxMurmurSyllable(t + 0.56, 0.24, 0.20, 86, 740);
    // 灵异耳鸣穿透感
    clockTone('sine', 5480, 5140, 1.0, 0.048, t + 0.18, 0.03, 0.26, 0, 0, 0.7, 0.32);
    noiseBufAt(brownBuf, 0.95, 0.34, 'lowpass', 210, 44, 0.95, t + 0.04, 0.05, 0.14, 0.6);
  }

  function strikeKesou(t) {
    duckConcussion(1.0, 500);
    fxCough(t + 0.01, 1.38, 0.96);
    fxCough(t + 0.14, 1.55, 1.04);
    fxCough(t + 0.28, 1.72, 0.88);
    visceralImpact(t + 0.44, 1.15, 0.72, 0.65, 0.52);
    noiseBufAt(crackleBuf, 0.28, 0.22, 'bandpass', 2100, 680, 2.2, t + 0.46, 0.01, 0.03, 0.5);
  }

  function strikeGuihua(t) {
    duckConcussion(1.15, 450);
    // 浓稠湿冷颜料泼溅（粘稠粉噪 + 多颗上挑水滴）+ 沉重空间轰压
    noiseBufAt(pinkBuf, 0.42, 0.38, 'bandpass', 1350, 290, 1.3, t + 0.01, 0.008, 0.03, 0.6);
    noiseBufAt(crackleBuf, 0.36, 0.28, 'bandpass', 2600, 740, 1.8, t + 0.02, 0.012, 0.02, 0.58);
    var pp = [0.04, 0.11, 0.19, 0.28, 0.39];
    for (var i = 0; i < pp.length; i++) realWaterDrop(t + pp[i], 520 + i * 75, 0.18, 0.65);
    visceralImpact(t + 0.02, 1.15, 0.85, 0, 0.65);
    noiseBufAt(brownBuf, 1.05, 0.40, 'lowpass', 165, 38, 1.1, t + 0.04, 0.08, 0.18, 0.7);
  }

  function strikeGuicha(t) {
    duckConcussion(1.15, 440);
    var ct = [0.01, 0.055, 0.10, 0.145, 0.19];
    for (var i = 0; i < ct.length; i++) fxChainTick(t + ct[i], 0.55 + 0.11 * i, 0.9 + 0.04 * i);
    // 铁链抽击破风 + 沉闷压制落印
    noiseBufAt(pinkBuf, 0.16, 0.26, 'bandpass', 1800, 4200, 1.3, t + 0.12, 0.04, 0, 0.55);
    visceralImpact(t + 0.24, 1.38, 0, 0.55, 0.65);
    modalHit(t + 0.24, [132, 248, 412, 680], [0.15, 0.10, 0.06, 0.035], [0.65, 0.48, 0.32, 0.20], 0.015, 0.7);
    fxChainTick(t + 0.44, 0.36, 0.88);
    fxChainTick(t + 0.62, 0.26, 0.96);
  }

  function strikeChaidao(t) {
    duckConcussion(1.25, 420);
    // 锈刀破风劈落 + 重铁切肉斩骨 + 媒介断裂灵异震荡
    noiseBufAt(pinkBuf, 0.16, 0.30, 'bandpass', 340, 1550, 1.4, t, 0.02, 0.02, 0.5);
    visceralImpact(t + 0.05, 1.35, 1.1, 1.15, 0.6);
    modalHit(t + 0.05, [1320, 2140, 3280, 4680], [0.085, 0.065, 0.042, 0.024], [0.46, 0.36, 0.25, 0.16], 0.02, 0.68, 3400, 0.32);
    noiseBufAt(brownBuf, 0.95, 0.36, 'lowpass', 240, 46, 1.0, t + 0.06, 0.01, 0.14, 0.65);
    clockTone('sine', 4820, 4350, 0.88, 0.034, t + 0.12, 0.04, 0.18, 0, 0, 0.7, 0.35);
  }

  // =========================================================================
  // 柴刀（出鞘 / 空挥 / 斩中媒介 / 诅咒反噬）
  // =========================================================================
  function knifeDraw(t) {
    // 握紧粗糙木柄 + 生锈铁刀擦出布套 + 冷暗钢鸣
    visceralImpact(t + 0.005, 0.42, 0, 0, 0.25);
    noiseBufAt(crackleBuf, 0.28, 0.22, 'bandpass', 1900, 4300, 2.2, t + 0.03, 0.04, 0.05, 0.45);
    noiseBufAt(pinkBuf, 0.26, 0.16, 'bandpass', 950, 2700, 2.8, t + 0.03, 0.05, 0.03, 0.42);
    modalHit(t + 0.06, [2180, 3040, 4190, 5520], [0.038, 0.030, 0.020, 0.012], [0.28, 0.22, 0.16, 0.11], 0.018, 0.55);
    noiseBufAt(pinkBuf, 0.04, 0.14, 'bandpass', 1800, 950, 1.8, t + 0.27, 0.002, 0, 0.35);
  }

  function knifeSwing(t) {
    // 重型铁刀抡圆劈开潮湿空气的低沉破风声
    noiseBufAt(pinkBuf, 0.34, 0.36, 'bandpass', 180, 740, 1.2, t + 0.01, 0.075, 0.05, 0.38);
    noiseBufAt(brownBuf, 0.32, 0.28, 'lowpass', 380, 120, 0.9, t + 0.015, 0.07, 0.05, 0.35);
    noiseBufAt(pinkBuf, 0.22, 0.12, 'bandpass', 1100, 480, 2.0, t + 0.08, 0.04, 0.02, 0.38);
  }

  function knifeCut(t) {
    // 重刃斩入湿冷厉鬼实体 + 锈铁颤鸣 + 灵异裂帛尖啸尾
    visceralImpact(t + 0.008, 1.22, 1.15, 0.95, 0.55);
    modalHit(t + 0.01, [1680, 2540, 3690, 4980], [0.068, 0.052, 0.034, 0.020], [0.34, 0.26, 0.18, 0.12], 0.02, 0.62, 3200, 0.28);
    noiseBufAt(brownBuf, 0.72, 0.32, 'lowpass', 260, 52, 1.0, t + 0.03, 0.015, 0.08, 0.58);
    // 被肢解厉鬼短促压抑的阴灵嘶鸣
    vocalFormant(t + 0.16, 0.48, 520, 1120, 480, 0.20, 0.68, 'ee', 8.5, 22, 0.78);
  }

  function knifeBacklash(t) {
    // 柴刀诅咒反噬：自己胸口/手臂同步受创 + 耳鸣脑震荡 + 沉重双心跳
    duckConcussion(1.2, 460);
    visceralImpact(t + 0.01, 1.28, 0.85, 0.75, 0.5);
    noiseBufAt(brownBuf, 0.95, 0.34, 'lowpass', 210, 42, 0.95, t + 0.06, 0.04, 0.14, 0.55);
    // 沉重血脉搏动
    clockTone('sine', 56, 36, 0.22, 0.24, t + 0.34, 0.012, 0.02);
    clockTone('sine', 52, 34, 0.24, 0.18, t + 0.60, 0.014, 0.02);
    clockTone('sine', 5150, 4780, 0.95, 0.042, t + 0.06, 0.04, 0.22, 0, 0, 0.7, 0.32);
  }

  // =========================================================================
  // 环境随机单次声（全部带真实走廊混响与材质细节）
  // =========================================================================
  function ambPipe(t) {
    // 远处空心铁水管/暖气管冷不丁「当」一响 + 漫长空洞余振
    noiseBufAt(crackleBuf, 0.06, 0.15, 'bandpass', 1100, 520, 1.8, t + 0.01, 0.002, 0, 0.75);
    modalHit(t + 0.012, [218, 374, 589, 892, 1340, 1960],
      [0.075, 0.065, 0.052, 0.036, 0.022, 0.012],
      [1.45, 1.28, 1.08, 0.85, 0.62, 0.42], 0.03, 0.82);
    noiseBufAt(brownBuf, 0.42, 0.12, 'lowpass', 240, 95, 0.9, t + 0.015, 0.006, 0.02, 0.75);
  }

  function ambDrip(t) {
    // 真实潮湿走廊滴水：主滴 + 轻微二次溅滴 + 远回声（全为上挑 Minnaert 气泡声）
    realWaterDrop(t + 0.01, 1040, 0.18, 0.78);
    realWaterDrop(t + 0.11, 1480, 0.065, 0.72);
    realWaterDrop(t + 0.28, 920, 0.038, 0.85);
  }

  function ambBuzz(t) {
    // 老化日光灯镇流器 50Hz/100Hz 接触不良打火闪烁（低通柔和 + 真实火花噼啪）
    var starts = [0.01, 0.095, 0.19, 0.30, 0.41, 0.49];
    var durs = [0.055, 0.065, 0.06, 0.07, 0.05, 0.48];
    for (var i = 0; i < starts.length; i++) {
      var at = t + starts[i], d = durs[i], v = i === starts.length - 1 ? 0.78 : 0.55 + 0.1 * (i % 3);
      clockTone('sawtooth', 100, 99.2, d, 0.065 * v, at, 0.004, Math.max(0, d - 0.02), 680, 420, 1.3, 0.45);
      clockTone('sine', 50, 49.6, d, 0.05 * v, at, 0.005, Math.max(0, d - 0.02), 0, 0, 0.7, 0.45);
      noiseBufAt(crackleBuf, d, 0.085 * v, 'bandpass', 2600, 1700, 2.2, at, 0.003, Math.max(0, d - 0.02), 0.45);
    }
    noiseBufAt(crackleBuf, 0.02, 0.18, 'highpass', 3400, 2400, 1.2, t + 0.045, 0.001, 0, 0.5);
  }

  function ambCreak(t) {
    // 老房梁木/旧地板承重粘滑吱哑（绝无卡通锯齿波滑音）
    stickSlipCreak(t + 0.02, 0.62, 16, 36, 260, 0.22, 0.72);
    stickSlipCreak(t + 0.36, 0.44, 24, 14, 340, 0.15, 0.75);
    noiseBufAt(brownBuf, 0.85, 0.15, 'lowpass', 120, 52, 0.9, t + 0.05, 0.18, 0.1, 0.65);
  }

  function ambRadio(t) {
    // 远处旧收音机/老电视雪花底噪 + 断续短波载波 + 含糊失真阴灵残音
    noiseBufAt(pinkBuf, 1.75, 0.095, 'bandpass', 1650, 1050, 1.8, t + 0.04, 0.14, 0.18, 0.75);
    noiseBufAt(crackleBuf, 1.65, 0.12, 'bandpass', 2800, 1600, 1.6, t + 0.08, 0.12, 0.15, 0.72);
    clockTone('sine', 1620, 2180, 0.28, 0.022, t + 0.22, 0.07, 0.04, 0, 0, 0.7, 0.65);
    clockTone('sine', 2360, 1840, 0.25, 0.018, t + 0.78, 0.06, 0.03, 0, 0, 0.7, 0.65);
    // 一闪而过的极模糊失真老广播叹息
    vocalFormant(t + 0.45, 0.38, 168, 152, 128, 0.065, 0.85, 'u', 4.2, 5, 0.82);
    vocalFormant(t + 1.02, 0.32, 146, 134, 112, 0.055, 0.88, 'gasp', 3.8, 4, 0.82);
  }

  // ---- 新增 6 种副本专属环境单次声（医院/学校/地铁/民俗/酒店商场/夜村） ----
  function ambMonitor(t) {
    // 城郊医院：隔墙病房传来的微弱心电监护脉冲，末声突然拉长成死寂直线
    var beeps = [0.02, 0.68, 1.38];
    for (var i = 0; i < beeps.length; i++) {
      var isFlat = (i === 2);
      clockTone('sine', isFlat ? 1140 : 1165, isFlat ? 1132 : 1160, isFlat ? 1.15 : 0.09, isFlat ? 0.026 : 0.022, t + beeps[i], 0.004, isFlat ? 0.85 : 0.04, 1800, 1400, 1.0, 0.85);
    }
    noiseBufAt(pinkBuf, 0.65, 0.045, 'bandpass', 2600, 1800, 2.2, t + 0.12, 0.12, 0.1, 0.72); // 氧气阀嘶声
  }

  function ambBell(t) {
    // 大昌中学/七中：远处生锈旧铜铃/风吹铁窗铃铛微鸣 + 空操场掠风
    modalHit(t + 0.02, [620, 1185, 1940, 2980], [0.052, 0.038, 0.022, 0.012], [1.65, 1.28, 0.92, 0.55], 0.015, 0.88, 2600, 0.08);
    modalHit(t + 0.52, [616, 1178, 1920], [0.036, 0.026, 0.014], [1.35, 1.05, 0.72], 0.015, 0.88);
    noiseBufAt(pinkBuf, 1.4, 0.055, 'bandpass', 480, 760, 2.4, t + 0.06, 0.35, 0.25, 0.75);
  }

  function ambRail(t) {
    // 废弃地铁站：极深处地下隧道幽灵列车隆隆闷雷 + 铁轨拐弯刺耳摩擦回音
    noiseBufAt(brownBuf, 2.1, 0.24, 'lowpass', 145, 58, 1.2, t, 0.55, 0.55, 0.85);
    noiseBufAt(pinkBuf, 1.6, 0.085, 'bandpass', 420, 190, 1.6, t + 0.18, 0.45, 0.3, 0.82);
    noiseBufAt(crackleBuf, 1.05, 0.09, 'bandpass', 2850, 3900, 5.2, t + 0.42, 0.22, 0.18, 0.88);
    modalHit(t + 0.48, [1680, 2490, 3420], [0.022, 0.018, 0.011], [0.95, 0.78, 0.55], 0.02, 0.88);
  }

  function ambOpera(t) {
    // 民国鬼街/荒郊殡仪馆：极远处雾中飘来的一缕孤凄洞箫/丧乐长气声 + 轻铜钹
    vocalFormant(t + 0.05, 1.45, 330, 392, 311, 0.062, 0.68, 'u', 4.4, 5, 0.92);
    noiseBufAt(pinkBuf, 1.35, 0.055, 'bandpass', 1080, 760, 4.2, t + 0.04, 0.35, 0.25, 0.88);
    noiseBufAt(crackleBuf, 0.42, 0.055, 'highpass', 3800, 2600, 1.2, t + 0.85, 0.01, 0.04, 0.85);
  }

  function ambElevator(t) {
    // 凯撒大酒店/福仁商场：远端停运电梯钢缆嘎吱下沉 + 走音空旷电梯到达叮一声
    noiseBufAt(brownBuf, 1.2, 0.16, 'lowpass', 135, 62, 1.1, t, 0.28, 0.32, 0.78);
    stickSlipCreak(t + 0.12, 0.58, 16, 30, 440, 0.14, 0.78);
    modalHit(t + 0.82, [880, 1764, 2652], [0.045, 0.022, 0.010], [1.45, 0.88, 0.48], 0.008, 0.88, 2800, 0.06);
  }

  function ambNightwind(t) {
    // 黄岗村/老旧小区：穿过竹林与破窗的寒风呼啸 + 极远处一声空心打更木梆
    noiseBufAt(pinkBuf, 1.85, 0.09, 'bandpass', 320, 680, 2.8, t, 0.55, 0.35, 0.82);
    noiseBufAt(crackleBuf, 1.1, 0.045, 'bandpass', 2400, 1500, 2.2, t + 0.22, 0.3, 0.2, 0.75);
    mPerc('clapper', t + 0.78, 0.032, 0.96);
    mPerc('clapper', t + 1.08, 0.024, 0.86);
  }

  // =========================================================================
  // 天气声景层（粉/棕/颗粒噪声建模，潮湿写实）
  // =========================================================================
  var WEATHER_KINDS = { normal: 1, power: 1, rain: 1, fog: 1, help: 1 };

  function wLfo(freq, depth, param) {
    var o = ctx.createOscillator();
    o.type = 'sine'; o.frequency.value = freq;
    var g = ctx.createGain(); g.gain.value = depth;
    o.connect(g); g.connect(param);
    o.start(0);
    return o;
  }

  function wOsc(type, freq, gainVal, destNode) {
    var o = ctx.createOscillator();
    o.type = type; o.frequency.value = freq;
    var g = ctx.createGain(); g.gain.value = gainVal;
    o.connect(g); g.connect(destNode);
    o.start(0);
    return g;
  }

  function wNoiseBed(buf, type, freq, q, gainVal, destNode) {
    var nz = ctx.createBufferSource();
    nz.buffer = buf || pinkBuf; nz.loop = true;
    var f = ctx.createBiquadFilter();
    f.type = type; f.frequency.value = freq; f.Q.value = q;
    var g = ctx.createGain(); g.gain.value = gainVal;
    nz.connect(f); f.connect(g); g.connect(destNode);
    nz.start(0, Math.random() * 1.7);
    return { src: nz, filter: f, gain: g };
  }

  // 真实屋檐滴水循环缓冲（全部使用上挑 Minnaert 气泡声）
  function makeDripBuffer() {
    var sr = ctx.sampleRate, seconds = 4.6;
    var len = Math.floor(sr * seconds);
    var buf = ctx.createBuffer(1, len, sr);
    var d = buf.getChannelData(0);
    var evs = [
      [0.34, 960, 0.065, 0.042], [0.98, 1220, 0.048, 0.036], [1.62, 860, 0.058, 0.046],
      [2.18, 1380, 0.052, 0.034], [2.88, 1080, 0.042, 0.040], [3.42, 920, 0.060, 0.044],
      [4.05, 1180, 0.046, 0.038]
    ];
    for (var e = 0; e < evs.length; e++) {
      var at = evs[e][0], f0 = evs[e][1], amp = evs[e][2], dur = evs[e][3];
      var start = Math.floor(at * sr), n = Math.floor(dur * sr), ph = 0;
      for (var i = 0; i < n && start + i < len; i++) {
        var tt = i / sr, u = tt / dur;
        var f = f0 * Math.pow(2.35, Math.min(1, u * 1.35)); // 上挑气泡共振
        ph += 2 * Math.PI * f / sr;
        var env = Math.exp(-tt / (dur * 0.34)) * Math.min(1, tt / 0.002);
        d[start + i] += amp * env * Math.sin(ph);
      }
      for (var c = 0; c < Math.min(Math.floor(0.010 * sr), len - start); c++) {
        d[start + c] += amp * 0.35 * (Math.random() * 2 - 1) * Math.exp(-c / (0.002 * sr));
      }
    }
    return buf;
  }

  function makeBreathBuffer() {
    var sr = ctx.sampleRate, seconds = 6.8;
    var len = Math.floor(sr * seconds);
    var buf = ctx.createBuffer(1, len, sr);
    var d = buf.getChannelData(0);
    var evs = [
      [0.6, 1.35, 0.65, 152], [2.7, 1.12, 0.54, 144], [4.55, 1.52, 0.62, 136]
    ];
    for (var e = 0; e < evs.length; e++) {
      var at = evs[e][0], dur = evs[e][1], amp = evs[e][2], f0 = evs[e][3];
      var start = Math.floor(at * sr), n = Math.floor(dur * sr), ph = 0;
      for (var i = 0; i < n && start + i < len; i++) {
        var tt = i / sr, u = tt / dur;
        var env = Math.pow(Math.sin(Math.PI * Math.pow(u, 0.72)), 1.35);
        ph += 2 * Math.PI * (f0 * (1 - 0.14 * u)) / sr;
        var vo = 0.09 * Math.sin(ph) * Math.sin(Math.PI * Math.min(1, u * 1.2));
        d[start + i] += ((Math.random() * 2 - 1) * amp + vo * amp) * env;
      }
    }
    return buf;
  }

  function startWeather() {
    weatherLayers = {};
    weatherBus = ctx.createGain();
    weatherBus.gain.value = 1;
    weatherBus.connect(busIn || master);

    // rain：真实湿润雨幕（粉噪中频雨帘 + 颗粒噪细雨打叶 + 上挑屋檐滴水）
    var rain = ctx.createGain(); rain.gain.value = 0; rain.connect(weatherBus); weatherLayers.rain = rain;
    var rainMix = ctx.createGain(); rainMix.gain.value = 0.92; rainMix.connect(rain);
    wLfo(0.062, 0.11, rainMix.gain);
    wNoiseBed(pinkBuf, 'bandpass', 1180, 0.55, 0.075, rainMix);
    wNoiseBed(brownBuf, 'lowpass', 320, 0.75, 0.055, rainMix);
    wNoiseBed(crackleBuf, 'bandpass', 3800, 1.1, 0.036, rainMix);
    var dripSrc = ctx.createBufferSource();
    dripSrc.buffer = makeDripBuffer(); dripSrc.loop = true;
    var dripG = ctx.createGain(); dripG.gain.value = 0.76;
    dripSrc.connect(dripG); dripG.connect(rainMix);
    if (revIn) { var drs = ctx.createGain(); drs.gain.value = 0.55; dripG.connect(drs); drs.connect(revIn); }
    dripSrc.start(0);

    // power：断电建筑沉寂 + 地下配电房低频交流嗡鸣 + 缓慢机械震颤
    var power = ctx.createGain(); power.gain.value = 0; power.connect(weatherBus); weatherLayers.power = power;
    wNoiseBed(brownBuf, 'lowpass', 95, 0.75, 0.11, power);
    wNoiseBed(pinkBuf, 'bandpass', 1240, 2.8, 0.018, power);
    var h50 = wOsc('sine', 50, 0.026, power);
    wLfo(0.17, 0.004, h50.gain);
    wOsc('sine', 100, 0.007, power);

    // fog：浓雾压迫低频气压 + 穿过旧楼道缝隙的幽风
    var fog = ctx.createGain(); fog.gain.value = 0; fog.connect(weatherBus); weatherLayers.fog = fog;
    wNoiseBed(brownBuf, 'lowpass', 110, 0.85, 0.14, fog);
    var windF = ctx.createBiquadFilter(); windF.type = 'bandpass'; windF.frequency.value = 340; windF.Q.value = 3.2;
    var windG = ctx.createGain(); windG.gain.value = 0.18;
    var windVca = ctx.createGain(); windVca.gain.value = 0.42;
    var wn1 = ctx.createBufferSource(); wn1.buffer = pinkBuf; wn1.loop = true;
    wn1.connect(windF); windF.connect(windG); windG.connect(windVca); windVca.connect(fog);
    wn1.start(0, Math.random() * 1.7);
    wLfo(0.036, 90, windF.frequency);
    wLfo(0.058, 0.28, windVca.gain);

    // help：极远处含糊人声呼气 + 微微静电嘶声
    var help = ctx.createGain(); help.gain.value = 0; help.connect(weatherBus); weatherLayers.help = help;
    var breathSrc = ctx.createBufferSource();
    breathSrc.buffer = makeBreathBuffer(); breathSrc.loop = true;
    var hBp = ctx.createBiquadFilter(); hBp.type = 'bandpass'; hBp.frequency.value = 880; hBp.Q.value = 1.1;
    var hBg = ctx.createGain(); hBg.gain.value = 0.14;
    breathSrc.connect(hBp); hBp.connect(hBg); hBg.connect(help);
    if (revIn) { var hrs = ctx.createGain(); hrs.gain.value = 0.65; hBg.connect(hrs); hrs.connect(revIn); }
    breathSrc.start(0);
    wNoiseBed(crackleBuf, 'bandpass', 2900, 3.2, 0.022, help);
  }

  function applyWeather(kind, smooth) {
    if (!weatherLayers || !ctx) return;
    var t = now();
    for (var k in weatherLayers) {
      if (!weatherLayers.hasOwnProperty(k)) continue;
      var g = weatherLayers[k];
      var v = k === kind ? 1 : 0;
      try {
        if (!smooth) {
          g.gain.cancelScheduledValues(t);
          g.gain.setValueAtTime(v, t);
        } else {
          if (g.gain.cancelAndHoldAtTime) g.gain.cancelAndHoldAtTime(t);
          else { g.gain.cancelScheduledValues(t); g.gain.setValueAtTime(g.gain.value, t); }
          g.gain.linearRampToValueAtTime(v, t + 1.0);
        }
      } catch (e) { try { g.gain.value = v; } catch (e2) {} }
    }
  }

  function setWeather(mut) {
    if (!WEATHER_KINDS[mut]) return weatherKind;
    weatherKind = mut;
    if (weatherLayers && ctx) applyWeather(mut, true);
    return weatherKind;
  }

  // =========================================================================
  // 中式阴暗恐怖声景配乐（《港诡实录 / 纸嫁衣》风）
  // 彻底废除 8-bit 16步循环电子小调，改为：
  //   - 极克制、留白深广的走廊混响暗黑氛围
  //   - 哀怨微走音拉弦（二胡/水琴/大提琴松香摩擦）、远寺引磬/古琴泛音、打更木梆、丧鼓
  //   - 追逐时切入震撼实感丧鼓/铁门闷撞/刺耳金属拉弦（waterphone），绝无电子舞曲感
  // =========================================================================
  var MUSIC_MODES = { off: 1, hub: 1, explore: 1, hunt: 1, attack: 1, ending: 1 };
  var MUSIC_SCENES = { mill: 1, mall: 1, community: 1, school: 1, hospital: 1, hotel: 1, funeral: 1, qizhong: 1, huanggang: 1, gujie: 1, subway: 1, mountain: 1, hub: 1 };
  var MUSIC_GHOSTS = { ying: 1, ku: 1, sheng: 1, qiao: 1, jing: 1, guiying: 1, paijian: 1, jiaoming: 1, kesou: 1, guihua: 1, guicha: 1, chaidao: 1 };
  var MUSIC_LOOK = 2.6, MUSIC_PRIME = 10.5;
  var GHOST_STEP = { ying: 0.72, ku: 0.85, sheng: 0.64, qiao: 0.58, jing: 0.74, guiying: 0.42, paijian: 0.78, jiaoming: 0.66, kesou: 0.72, guihua: 0.76, guicha: 0.64, chaidao: 0.78 };
  var HUNT_STEP = { ying: 0.34, ku: 0.40, sheng: 0.32, qiao: 0.28, jing: 0.36, guiying: 0.26, paijian: 0.34, jiaoming: 0.32, kesou: 0.30, guihua: 0.38, guicha: 0.30, chaidao: 0.34 };
  var GHOST_GAIN = { ying: 1.0, ku: 1.35, sheng: 1.4, qiao: 1.8, jing: 1.0, guiying: 1.25, paijian: 1.8, jiaoming: 1.5, kesou: 1.5, guihua: 1.25, guicha: 1.2, chaidao: 1.35 };

  // 12 个场景深度定制暗黑声景与底噪参数（每张地图听觉辨识度完全独立，彻底替换旧通用循环）
  var SCENE_ENV = {
    hub:       { pHz: 310, pQ: 0.7, bHz: 110, bG: 0.48, cHz: 2200, cG: 0.04 }, // 总部深夜雨窗静室
    mall:      { pHz: 420, pQ: 0.8, bHz: 130, bG: 0.56, cHz: 1900, cG: 0.05 }, // 空旷商场风道低嗡
    mill:      { pHz: 280, pQ: 1.4, bHz: 115, bG: 0.68, cHz: 2600, cG: 0.09 }, // 废弃钢架厂房穿堂风
    hospital:  { pHz: 680, pQ: 1.5, bHz: 105, bG: 0.45, cHz: 3200, cG: 0.07 }, // 城郊医院冷白灯管与氧管嘶声
    school:    { pHz: 360, pQ: 1.6, bHz: 95,  bG: 0.44, cHz: 2400, cG: 0.06 }, // 大昌中学空旷操场夜风
    qizhong:   { pHz: 240, pQ: 1.9, bHz: 92,  bG: 0.58, cHz: 1850, cG: 0.05 }, // 七中天井阴沉回风
    community: { pHz: 260, pQ: 1.1, bHz: 120, bG: 0.52, cHz: 1750, cG: 0.07 }, // 老旧居民楼管道水声与楼道风
    hotel:     { pHz: 195, pQ: 0.9, bHz: 90,  bG: 0.46, cHz: 2500, cG: 0.11 }, // 凯撒大酒店厚地毯死寂+老黑胶微噪
    funeral:   { pHz: 220, pQ: 2.0, bHz: 86,  bG: 0.62, cHz: 2100, cG: 0.08 }, // 荒郊殡仪馆停尸厅阴冷穿风
    subway:    { pHz: 165, pQ: 1.2, bHz: 148, bG: 0.82, cHz: 2900, cG: 0.06 }, // 废弃地铁深层隧道压迫风鸣
    huanggang: { pHz: 390, pQ: 2.3, bHz: 100, bG: 0.54, cHz: 3400, cG: 0.10 }, // 黄岗村荒夜竹风与远虫枯叶
    gujie:     { pHz: 330, pQ: 1.8, bHz: 105, bG: 0.56, cHz: 2700, cG: 0.09 }, // 民国鬼街湿润冷巷与纸灯风声
    mountain:  { pHz: 460, pQ: 2.6, bHz: 88,  bG: 0.62, cHz: 3600, cG: 0.12 }  // 阴雾荒山松林呼啸山风与枯枝声
  };

  function applySceneEnv(sceneKey) {
    var cfg = SCENE_ENV[sceneKey] || SCENE_ENV.mall;
    var t = now();
    try {
      if (ambLP) { ambLP.frequency.setTargetAtTime(cfg.pHz, t, 0.8); ambLP.Q.setTargetAtTime(cfg.pQ, t, 0.8); }
      if (sceneEnvF1) sceneEnvF1.frequency.setTargetAtTime(cfg.bHz, t, 0.8);
      if (sceneEnvG1) sceneEnvG1.gain.setTargetAtTime(cfg.bG, t, 0.8);
      if (sceneEnvF2) sceneEnvF2.frequency.setTargetAtTime(cfg.cHz, t, 0.8);
      if (sceneEnvG2) sceneEnvG2.gain.setTargetAtTime(cfg.cG, t, 0.8);
    } catch (e) {}
  }

  var SCENES = {
    mill:      { bpm: 42, root: 65.41, scale: [0, 1, 6, 7, 8, 12], lead: 'waterphone', leadLo: 3, leadDur: 3.4, leadGain: 0.030,
      leadPat: [0, null, null, null, null, 2, null, null, null, 1, null, null, null, null, null, null],
      bass: 'sub', bassLo: 0.5, bassDur: 4.8, bassGain: 0.056, bassPat: [0, null, null, null, null, null, null, null, 1, null, null, null, null, null, null, null],
      percGain: 0.030, percPat: [null, null, null, null, 'clank', null, null, null, null, null, null, 'drum', null, null, 'clank', null],
      pad: { inst: 'drone', lo: 1, notes: [0, 6], every: 16, dur: 8.5, gain: 0.018 } },
    mall:      { bpm: 40, root: 77.78, scale: [0, 2, 3, 7, 8, 12], lead: 'pa_chime', leadLo: 4, leadDur: 2.8, leadGain: 0.026,
      leadPat: [0, null, 3, null, 2, null, null, null, null, null, null, null, 4, null, null, null],
      bass: 'sub', bassLo: 0.5, bassDur: 4.8, bassGain: 0.044, bassPat: [0, null, null, null, null, null, null, null, 3, null, null, null, null, null, null, null],
      percGain: 0.020, percPat: [null, null, null, null, null, 'brush', null, null, null, null, null, null, null, null, 'qing', null],
      pad: { inst: 'gramophone', lo: 2, notes: [0, 7], every: 16, dur: 8.0, gain: 0.014 } },
    community: { bpm: 38, root: 73.42, scale: [0, 2, 3, 7, 10, 12], lead: 'erhu', leadLo: 4, leadDur: 3.6, leadGain: 0.032,
      leadPat: [2, null, null, null, null, 1, null, null, null, null, 0, null, null, null, null, null],
      bass: 'sub', bassLo: 0.5, bassDur: 5.0, bassGain: 0.042, bassPat: [0, null, null, null, null, null, null, null, null, null, 3, null, null, null, null, null],
      percGain: 0.022, percPat: [null, null, null, null, null, null, 'clapper', null, null, null, null, null, 'brush', null, null, null],
      pad: { inst: 'drone', lo: 2, notes: [0, 5], every: 16, dur: 8.5, gain: 0.013 } },
    school:    { bpm: 44, root: 87.31, scale: [0, 2, 3, 7, 8, 12], lead: 'piano', leadLo: 4, leadDur: 2.4, leadGain: 0.030,
      leadPat: [0, null, null, 2, null, null, 1, null, null, null, 4, null, 3, null, null, null],
      bass: 'sub', bassLo: 0.5, bassDur: 4.2, bassGain: 0.040, bassPat: [0, null, null, null, null, null, null, null, 1, null, null, null, null, null, null, null],
      percGain: 0.020, percPat: [null, null, null, null, null, null, 'clapper', null, null, null, null, null, null, 'brush', null, null],
      pad: { inst: 'xiao', lo: 4, notes: [0], every: 16, dur: 6.5, gain: 0.016 } },
    hospital:  { bpm: 38, root: 61.74, scale: [0, 1, 6, 7, 8, 12], lead: 'waterphone', leadLo: 4, leadDur: 4.0, leadGain: 0.024,
      leadPat: [0, null, null, null, null, null, null, 2, null, null, null, null, null, null, 1, null],
      bass: 'sub', bassLo: 0.5, bassDur: 5.2, bassGain: 0.052, bassPat: [0, null, null, null, null, null, null, null, 1, null, null, null, null, null, null, null],
      percGain: 0.022, percPat: ['ecg', null, null, null, 'ecg', null, 'drum', null, null, null, null, 'ecg', null, null, null, null],
      pad: { inst: 'drone', lo: 2, notes: [0, 6], every: 16, dur: 9.0, gain: 0.016 } },
    hotel:     { bpm: 36, root: 82.41, scale: [0, 1, 4, 7, 8, 12], lead: 'gramophone', leadLo: 4, leadDur: 3.8, leadGain: 0.034,
      leadPat: [0, null, null, null, 2, null, null, null, 1, null, null, null, 3, null, null, null],
      bass: 'sub', bassLo: 0.5, bassDur: 5.0, bassGain: 0.044, bassPat: [0, null, null, null, null, null, null, null, 3, null, null, null, null, null, null, null],
      percGain: 0.020, percPat: [null, null, null, null, null, null, 'qing', null, null, null, null, null, 'brush', null, null, null],
      pad: { inst: 'piano', lo: 2, notes: [0, 7], every: 16, dur: 7.5, gain: 0.018 } },
    funeral:   { bpm: 34, root: 65.41, scale: [0, 1, 3, 7, 8, 12], lead: 'suona', leadLo: 4, leadDur: 4.4, leadGain: 0.032,
      leadPat: [0, null, null, null, null, null, null, null, 2, null, null, null, null, null, null, null],
      bass: 'sub', bassLo: 0.5, bassDur: 5.6, bassGain: 0.052, bassPat: [0, null, null, null, null, null, null, null, 1, null, null, null, null, null, null, null],
      percGain: 0.032, percPat: ['drum', null, null, null, 'cymbal', null, null, 'qing', null, null, null, null, 'drum', null, 'qing', null],
      pad: { inst: 'gong', lo: 2, notes: [0], every: 16, dur: 8.5, gain: 0.032 } },
    qizhong:   { bpm: 42, root: 61.74, scale: [0, 1, 5, 6, 8, 12], lead: 'piano', leadLo: 3, leadDur: 3.0, leadGain: 0.030,
      leadPat: [0, null, null, null, 3, null, null, null, null, 1, null, null, null, null, 4, null],
      bass: 'sub', bassLo: 0.5, bassDur: 4.4, bassGain: 0.054, bassPat: [0, null, null, null, null, null, 1, null, 0, null, null, null, null, null, null, null],
      percGain: 0.028, percPat: ['drum', null, null, null, null, 'clank', null, null, null, null, null, 'clapper', null, null, null, null],
      pad: { inst: 'erhu', lo: 2, notes: [0, 6], every: 16, dur: 8.5, gain: 0.017 } },
    huanggang: { bpm: 36, root: 73.42, scale: [0, 2, 5, 7, 10, 12], lead: 'xiao', leadLo: 4, leadDur: 4.0, leadGain: 0.034,
      leadPat: [0, null, null, null, null, null, 3, null, null, null, null, 2, null, null, null, null],
      bass: 'sub', bassLo: 0.5, bassDur: 5.4, bassGain: 0.048, bassPat: [0, null, null, null, null, null, null, null, 2, null, null, null, null, null, null, null],
      percGain: 0.028, percPat: [null, null, null, 'clapper', null, null, null, null, null, null, 'clapper', null, 'drum', null, null, null],
      pad: { inst: 'erhu', lo: 2, notes: [0, 7], every: 16, dur: 9.0, gain: 0.016 } },
    gujie:     { bpm: 40, root: 82.41, scale: [0, 2, 5, 7, 9, 12], lead: 'guqin', leadLo: 2, leadDur: 3.0, leadGain: 0.040,
      leadPat: [0, null, null, 2, null, null, null, 3, null, null, null, null, 1, null, null, null],
      bass: 'sub', bassLo: 0.5, bassDur: 4.6, bassGain: 0.042, bassPat: [0, null, null, null, null, null, null, null, 2, null, null, null, null, null, null, null],
      percGain: 0.028, percPat: [null, null, null, null, 'clapper', null, null, 'cymbal', null, null, 'qing', null, null, null, null, null],
      pad: { inst: 'xiao', lo: 4, notes: [0, 7], every: 16, dur: 8.5, gain: 0.018 } },
    subway:    { bpm: 44, root: 51.91, scale: [0, 1, 6, 7, 10, 12], lead: 'pa_chime', leadLo: 4, leadDur: 3.2, leadGain: 0.022,
      leadPat: [0, null, null, null, null, null, 2, null, null, null, null, null, 1, null, null, null],
      bass: 'sub', bassLo: 0.5, bassDur: 4.6, bassGain: 0.062, bassPat: [0, null, null, null, null, null, null, null, 1, null, null, null, null, null, null, null],
      percGain: 0.030, percPat: ['drum', null, null, null, null, 'clank', null, null, null, null, null, null, 'clank', null, null, null],
      pad: { inst: 'waterphone', lo: 2, notes: [0, 6], every: 16, dur: 8.0, gain: 0.018 } },
    mountain:  { bpm: 34, root: 69.30, scale: [0, 2, 5, 7, 10, 12], lead: 'xiao', leadLo: 4, leadDur: 4.6, leadGain: 0.036,
      leadPat: [0, null, null, null, null, null, null, 2, null, null, null, null, null, 1, null, null],
      bass: 'sub', bassLo: 0.5, bassDur: 5.8, bassGain: 0.052, bassPat: [0, null, null, null, null, null, null, null, 2, null, null, null, null, null, null, null],
      percGain: 0.024, percPat: [null, null, null, null, 'qing', null, null, null, null, null, 'clapper', null, null, null, null, null],
      pad: { inst: 'guqin', lo: 2, notes: [0, 5], every: 16, dur: 9.0, gain: 0.020 } },
    hub:       { bpm: 36, root: 73.42, scale: [0, 2, 5, 7, 10, 12], lead: 'guqin', leadLo: 2, leadDur: 3.4, leadGain: 0.034,
      leadPat: [0, null, null, null, 3, null, null, null, null, 2, null, null, null, null, null, null],
      bass: 'sub', bassLo: 0.5, bassDur: 5.2, bassGain: 0.040, bassPat: [0, null, null, null, null, null, null, null, 2, null, null, null, null, null, null, null],
      percGain: 0.018, percPat: [null, null, null, null, null, null, 'qing', null, null, null, null, null, null, null, null, null],
      pad: { inst: 'drone', lo: 2, notes: [0, 7], every: 16, dur: 9.0, gain: 0.012 } }
  };

  // 追逐/压迫层：丧鼓/铁撞 + 不协和金属拉弦 + 低频震压（绝非电子舞曲）
  var HUNT_CFG = {
    ying:     { root: 55.0,  drum: [2, 0, 0, 1, 0, 0, 1, 0], scrape: [null, null, 6, null, null, null, 1, null], inst: 'waterphone' },
    ku:       { root: 61.74, drum: [2, 0, 1, 0, 0, 1, 0, 0], scrape: [null, 6, null, null, 7, null, null, 1],    inst: 'erhu' },
    sheng:    { root: 49.0,  drum: [1, 0, 0, 2, 0, 0, 1, 0], scrape: [null, null, 7, null, null, null, 6, null], inst: 'waterphone' },
    qiao:     { root: 58.27, drum: [2, 1, 0, 1, 2, 0, 1, 0], scrape: [null, 6, null, null, 1, null, null, null], inst: 'gong' },
    jing:     { root: 65.41, drum: [1, 0, 0, 0, 2, 0, 1, 0], scrape: [null, null, 6, 7, null, null, 1, null],    inst: 'waterphone' },
    guiying:  { root: 69.3,  drum: [1, 0, 1, 0, 2, 0, 1, 1], scrape: [null, 6, null, 1, null, 7, null, null],    inst: 'box' },
    paijian:  { root: 55.0,  drum: [2, 0, 0, 0, 2, 0, 0, 1], scrape: [null, null, null, 6, null, null, 1, null], inst: 'erhu' },
    jiaoming: { root: 73.42, drum: [1, 0, 0, 2, 0, 1, 0, 0], scrape: [null, 7, 6, null, null, null, 1, null],    inst: 'waterphone' },
    kesou:    { root: 65.41, drum: [1, 0, 1, 0, 0, 2, 0, 1], scrape: [null, null, 6, null, 1, null, null, 7],    inst: 'erhu' },
    guihua:   { root: 51.91, drum: [2, 0, 0, 0, 1, 0, 0, 0], scrape: [null, null, 1, 6, null, null, null, 7],    inst: 'gong' },
    guicha:   { root: 49.0,  drum: [2, 1, 0, 1, 2, 1, 0, 1], scrape: [null, 6, null, 7, null, 6, null, 1],       inst: 'gong' },
    chaidao:  { root: 46.25, drum: [2, 0, 0, 1, 2, 0, 1, 0], scrape: [null, null, 6, null, null, 1, null, 7],    inst: 'gong' }
  };

  function mHz(base, semis) { return base * Math.pow(2, (semis || 0) / 12); }

  // 中式写实恐怖器乐声源（全部接入走廊混响，柔化高频刺耳毛刺）
  function mNote(inst, t, f, dur, gain) {
    gain = gain == null ? 0.032 : gain;
    switch (inst) {
      case 'erhu': // 阴冷二胡拉弦：双共振峰木筒共鸣 + 慢滑音颤吟 + 弓毛松香噪声
        vocalFormant(t, dur, f * 0.992, f * 1.006, f * 0.986, gain * 1.65, 0.36, 'a', 4.6, f * 0.014, 0.72);
        noiseBufAt(pinkBuf, dur * 0.9, gain * 0.28, 'bandpass', f * 3.1, f * 2.4, 3.5, t + 0.05, dur * 0.25, dur * 0.2, 0.68);
        break;
      case 'guqin': // 暗沉古琴散音/泛音：指甲擦弦起音 + 温润木腔衰减
        noiseBufAt(crackleBuf, 0.022, gain * 0.65, 'bandpass', f * 3.5, f * 1.8, 2.2, t, 0.002, 0, 0.65);
        clockTone('triangle', f, f * 0.992, dur, gain, t, 0.008, Math.min(0.14, dur * 0.16), 1150, 340, 1.2, 0.7);
        clockTone('sine', f * 0.5, f * 0.498, dur * 1.15, gain * 0.45, t + 0.006, 0.015, 0, 0, 0, 0.7, 0.68);
        break;
      case 'waterphone': // 恐怖片标志性金属水琴擦弦：非谐高Q泛音慢起慢落
        modalHit(t, [f * 1.0, f * 1.414, f * 2.17, f * 2.89], [gain * 0.75, gain * 0.52, gain * 0.32, gain * 0.18],
          [dur, dur * 0.88, dur * 0.72, dur * 0.55], 0.012, 0.82);
        noiseBufAt(pinkBuf, dur * 0.75, gain * 0.32, 'bandpass', f * 2.2, f * 3.6, 5.5, t + 0.04, dur * 0.32, dur * 0.12, 0.8);
        break;
      case 'gong': // 远寺/灵堂大铜锣：非谐金属集群 + 沉闷低频推浪
        modalHit(t, [f, f * 1.47, f * 2.13, f * 2.86, f * 3.74],
          [gain * 1.0, gain * 0.58, gain * 0.36, gain * 0.20, gain * 0.10],
          [dur, dur * 0.92, dur * 0.75, dur * 0.58, dur * 0.42], 0.01, 0.85);
        noiseBufAt(brownBuf, Math.min(0.85, dur * 0.4), gain * 0.55, 'lowpass', 240, 85, 0.9, t, 0.02, 0.06, 0.75);
        break;
      case 'box': // 锈蚀微走音旧铁片八音盒
        noiseBufAt(crackleBuf, 0.012, gain * 0.4, 'highpass', 3600, 2600, 1.0, t, 0.001, 0, 0.65);
        modalHit(t, [f, f * 2.756, f * 5.4], [gain * 0.82, gain * 0.22, gain * 0.08], [dur, dur * 0.45, dur * 0.2], 0.006, 0.75);
        break;
      case 'drone': // 暗沉管腔长鸣
        clockTone('sine', f, f * 0.996, dur, gain * 0.85, t, dur * 0.28, dur * 0.25, 0, 0, 0.7, 0.75);
        clockTone('triangle', f * 1.5, f * 1.494, dur, gain * 0.32, t + 0.04, dur * 0.32, dur * 0.2, 620, 320, 1.0, 0.75);
        break;
      case 'xiao': // 幽冷竹洞箫：明显管口吹气风声 + 苍凉木管共振峰（鬼街/黄岗村/夜校核心音色）
        noiseBufAt(pinkBuf, dur * 0.95, gain * 0.72, 'bandpass', f * 1.95, f * 2.15, 4.8, t, dur * 0.24, dur * 0.26, 0.82);
        clockTone('sine', f * 0.994, f * 1.003, dur, gain * 0.76, t + 0.04, dur * 0.28, dur * 0.22, 0, 0, 0.7, 0.82);
        clockTone('triangle', f * 2.0, f * 1.99, dur * 0.85, gain * 0.14, t + 0.08, dur * 0.3, 0, 1800, 1100, 1.0, 0.78);
        break;
      case 'suona': // 极远处雾里压抑阴冷的丧事长鸣（重低通柔化 + 走廊大混响，苍凉绝不尖锐刺耳）
        vocalFormant(t, dur, f * 0.985, f * 1.012, f * 0.978, gain * 1.45, 0.44, 'a', 5.4, f * 0.016, 0.90);
        noiseBufAt(pinkBuf, dur * 0.85, gain * 0.32, 'bandpass', f * 2.6, f * 1.9, 4.2, t + 0.08, dur * 0.25, dur * 0.18, 0.88);
        break;
      case 'piano': // 受潮微走音旧教室/老酒店立式钢琴单键（微弱木槌击弦 + 走音双弦余响）
        noiseBufAt(crackleBuf, 0.018, gain * 0.55, 'bandpass', 1450, 720, 1.8, t, 0.001, 0, 0.72);
        clockTone('triangle', f * 0.996, f * 0.993, dur, gain * 0.72, t, 0.005, 0.06, 1380, 320, 1.0, 0.78);
        clockTone('sine', f * 1.005, f * 1.002, dur * 0.95, gain * 0.45, t + 0.003, 0.006, 0.04, 0, 0, 0.7, 0.78);
        break;
      case 'gramophone': // 民国老酒店/旧商场远端留声机黑胶残弦（带窄带电话滤波与细微黑胶爆豆）
        vocalFormant(t, dur, f * 0.99, f * 1.008, f * 0.982, gain * 1.35, 0.42, 'u', 4.8, f * 0.015, 0.82);
        noiseBufAt(crackleBuf, dur * 0.85, gain * 0.42, 'bandpass', 2200, 1400, 2.4, t + 0.02, 0.12, 0.2, 0.65);
        break;
      case 'pa_chime': // 空旷商场/地铁站远端老广播柔和三音残响（高度混响、微走音）
        modalHit(t, [f, f * 1.994, f * 3.01], [gain * 0.72, gain * 0.26, gain * 0.10], [dur, dur * 0.65, dur * 0.35], 0.006, 0.90);
        noiseBufAt(pinkBuf, dur * 0.6, gain * 0.25, 'bandpass', 1500, 900, 2.2, t, 0.08, 0.1, 0.82);
        break;
      default:
        clockTone('sine', f, f * 0.995, dur, gain, t, 0.04, 0, 0, 0, 0.7, 0.65);
    }
  }

  function mBass(kind, t, f, dur, gain) {
    clockTone('sine', f, f * 0.995, dur, gain * 0.9, t, 0.12, dur * 0.25, 0, 0, 0.7, 0.4);
    noiseBufAt(brownBuf, dur * 0.85, gain * 0.55, 'lowpass', Math.max(85, f * 2.4), 55, 0.9, t, 0.14, dur * 0.2, 0.45);
  }

  function mPerc(kind, t, gain, pitch) {
    var p = jit(pitch || 1, 0.04);
    switch (kind) {
      case 'drum': // 沉闷皮面大丧鼓（深沉胸腔共振）
        clockTone('sine', 78 * p, 36 * p, 0.34, gain * 1.5, t, 0.004, 0.018, 0, 0, 0.7, 0.72);
        noiseBufAt(brownBuf, 0.22, gain * 1.2, 'lowpass', 240 * p, 70 * p, 1.0, t, 0.003, 0.012, 0.72);
        noiseBufAt(pinkBuf, 0.06, gain * 0.6, 'bandpass', 420 * p, 220 * p, 1.5, t, 0.002, 0, 0.6);
        break;
      case 'clapper': // 深夜打更空心木梆（港诡/中式民俗极有氛围）
        noiseBufAt(crackleBuf, 0.018, gain * 0.85, 'bandpass', 2200 * p, 1200 * p, 2.0, t, 0.001, 0, 0.75);
        modalHit(t, [680 * p, 1185 * p, 1940 * p], [gain * 1.1, gain * 0.55, gain * 0.24], [0.09, 0.06, 0.035], 0.02, 0.78);
        break;
      case 'qing': // 寺庙/灵堂引磬（清冷细长铜钵余音）
        modalHit(t, [1180 * p, 2860 * p, 4920 * p], [gain * 0.95, gain * 0.42, gain * 0.18], [1.6, 1.05, 0.55], 0.008, 0.85, 3800, gain * 0.35);
        break;
      case 'clank': // 远处铁门/铁链闷响
        fxChainTick(t, gain * 16, p * 0.82);
        break;
      case 'brush': // 暗处衣角/扫帚拂过
        noiseBufAt(pinkBuf, 0.28, gain * 0.8, 'bandpass', 1100 * p, 480 * p, 1.6, t, 0.05, 0.04, 0.65);
        break;
      case 'ecg': // 医院远端微弱心电监护滴声
        clockTone('sine', 1150 * p, 1146 * p, 0.075, gain * 0.72, t, 0.003, 0.03, 1800, 1500, 1.0, 0.85);
        break;
      case 'cymbal': // 灵堂/鬼街极轻暗铜钹擦响
        noiseBufAt(crackleBuf, 0.55, gain * 0.85, 'highpass', 3600, 2200, 1.1, t, 0.015, 0.06, 0.85);
        modalHit(t, [2140 * p, 3480 * p, 5120 * p], [gain * 0.42, gain * 0.28, gain * 0.16], [0.65, 0.45, 0.28], 0.03, 0.88);
        break;
      default:
        noiseBufAt(brownBuf, 0.16, gain * 0.8, 'lowpass', 200 * p, 70 * p, 0.9, t, 0.006, 0, 0.6);
    }
  }

  function mPad(pad, t, root) {
    for (var i = 0; i < pad.notes.length; i++) {
      mNote(pad.inst, t + i * 0.06, mHz(root * (pad.lo || 1), pad.notes[i]), pad.dur, pad.gain);
    }
  }

  function mSceneStep(name, t, step) {
    var c = SCENES[name];
    if (!c) return;
    var lv = c.leadPat[step % c.leadPat.length];
    if (lv != null) mNote(c.lead, t, mHz(c.root * (c.leadLo || 2), c.scale[lv % c.scale.length]), c.leadDur, c.leadGain);
    var bv = c.bassPat[step % c.bassPat.length];
    if (bv != null) mBass(c.bass, t, mHz(c.root * (c.bassLo || 1), c.scale[bv % c.scale.length]), c.bassDur || 3.8, c.bassGain);
    var pv = c.percPat[step % c.percPat.length];
    if (pv) mPerc(pv, t, c.percGain || 0.024, c.percPitch || 1);
    if (c.pad && step % c.pad.every === 0) mPad(c.pad, t, c.root);
  }

  // 12 个鬼的环境压迫动机（稀疏、阴寒、物理质感，不再循环卡通节拍）
  function mGhostStep(ghost, t, step, hard) {
    switch (ghost) {
      case 'ying':
        if (step % 6 === 0) mNote('waterphone', t, hard ? 146.8 : 110, hard ? 1.1 : 2.8, hard ? 0.036 : 0.024);
        if (step % 4 === 2) noiseBufAt(pinkBuf, hard ? 0.25 : 0.65, hard ? 0.05 : 0.035, 'bandpass', 1400, 480, 1.8, t, 0.14, 0, 0.68);
        break;
      case 'ku':
        if (step % (hard ? 4 : 7) === 0) vocalFormant(t, hard ? 0.72 : 1.35, hard ? 340 : 280, hard ? 540 : 420, hard ? 290 : 240, hard ? 0.075 : 0.048, 0.72, 'u', 5.2, 8, 0.85);
        break;
      case 'sheng':
        if (step % (hard ? 3 : 6) === 0) stickSlipCreak(t, hard ? 0.28 : 0.48, 18, 38, 380, hard ? 0.075 : 0.048, 0.68);
        if (step % (hard ? 4 : 8) === 2) mPerc('drum', t, hard ? 0.055 : 0.032, 0.78);
        break;
      case 'qiao':
        if (step % (hard ? 4 : 8) === 0) {
          fxDoorKnock(t, hard ? 0.36 : 0.22, 0.96);
          fxDoorKnock(t + 0.15, hard ? 0.32 : 0.20, 0.92);
          fxDoorKnock(t + 0.31, hard ? 0.40 : 0.24, 0.88);
        }
        break;
      case 'jing':
        if (step % (hard ? 3 : 6) === 0) mNote('waterphone', t, mHz(392, [0, 6, 1, 7][(step / (hard ? 3 : 6)) % 4 | 0]), hard ? 0.8 : 2.0, hard ? 0.028 : 0.020);
        if (step % 6 === 3) fxGlassCrack(t, hard ? 0.35 : 0.18);
        break;
      case 'guiying':
        var gm = [0, null, 3, null, 1, null, 6, null, 0, null, 3, 2, null, null, 1, null];
        var gv = gm[step % gm.length];
        if (gv != null) {
          var gdet = [-0.24, 0.21, 0.31, -0.19][step % 4];
          mNote('box', t, mHz(440, gv + gdet), hard ? 0.45 : 0.95, hard ? 0.036 : 0.026);
        }
        break;
      case 'paijian':
        if (step % (hard ? 3 : 6) === 0) noiseBufAt(pinkBuf, hard ? 0.38 : 0.72, hard ? 0.065 : 0.042, 'bandpass', 540, 290, 2.2, t, 0.14, 0.06, 0.62);
        if (step % (hard ? 4 : 8) === 2) mPerc('drum', t, hard ? 0.06 : 0.035, 0.84);
        break;
      case 'jiaoming':
        if (step % (hard ? 5 : 10) === 0) {
          fxMurmurSyllable(t, 0.11, hard ? 0.08 : 0.055, 144, 1720);
          fxMurmurSyllable(t + 0.15, 0.13, hard ? 0.085 : 0.058, 128, 1460);
        }
        break;
      case 'kesou':
        if (step % (hard ? 4 : 8) === 0) { fxCough(t, hard ? 0.46 : 0.30, 0.98); fxCough(t + 0.24, hard ? 0.42 : 0.26, 0.9); }
        break;
      case 'guihua':
        if (step % (hard ? 4 : 8) === 0) {
          mNote('erhu', t, 110, hard ? 1.0 : 2.6, hard ? 0.038 : 0.026);
          realWaterDrop(t + 0.32, 540, hard ? 0.08 : 0.05, 0.78);
        }
        break;
      case 'guicha':
        if (step % (hard ? 3 : 6) === 0) fxChainTick(t, hard ? 0.48 : 0.30, 0.92);
        if (step % (hard ? 4 : 8) === 2) mPerc('drum', t, hard ? 0.065 : 0.042, 0.72);
        break;
      case 'chaidao':
        if (step % (hard ? 3 : 6) === 0) mPerc('drum', t, hard ? 0.068 : 0.044, 0.66);
        if (step % (hard ? 4 : 8) === 2) noiseBufAt(crackleBuf, hard ? 0.26 : 0.46, hard ? 0.065 : 0.042, 'bandpass', 2100, 3800, 3.0, t, 0.06, 0.04, 0.68);
        break;
      default: break;
    }
  }

  function mHuntStep(ghost, t, step) {
    var c = HUNT_CFG[ghost];
    if (!c) return;
    var i = step % 8, dur = HUNT_STEP[ghost];
    if (c.drum[i]) mPerc('drum', t, c.drum[i] === 2 ? 0.072 : 0.046, c.drum[i] === 2 ? 0.78 : 0.96);
    if (c.scrape[i] != null) {
      mNote(c.inst, t, mHz(c.root * 4, c.scrape[i]), dur * 2.2, 0.026);
    }
    if (i === 0) mBass('sub', t, c.root, dur * 3.8, 0.052);
    mGhostStep(ghost, t, step, true);
  }

  // 烛火护身层：沉静肃穆的护身氛围（微弱铜磬余韵 + 暖暗低鸣，去掉欢快风琴琶音）
  function mCandleStep(t, step) {
    var s = step % 16;
    if (s === 0) mNote('drone', t, 73.42, 5.2, 0.028);
    if (s === 8) mNote('drone', t, 65.41, 5.2, 0.026);
    if (s === 2) mPerc('qing', t, 0.018, 0.78);
    if (s === 10) mPerc('qing', t, 0.015, 0.68);
  }

  function mCandleStinger() {
    if (!ctx || !music || !music.sums.candle) return;
    var t = now() + 0.02, prevOut = outNode;
    var g = ctx.createGain(); g.gain.value = 1; g.connect(music.sums.candle);
    outNode = g;
    try {
      mNote('gong', t, 73.42, 3.4, 0.042);
      mPerc('qing', t + 0.25, 0.028, 0.76);
    } catch (e) {}
    outNode = prevOut;
    setTimeout(function () { try { g.disconnect(); } catch (e) {} }, 4600);
  }

  function mEndingStep(t, step) {
    var s = step % 12;
    if (step === 0) {
      mNote('gong', t, 65.41, 4.8, 0.052);
      mPerc('qing', t + 0.45, 0.026, 0.75);
    }
    if (s === 0) mNote('drone', t, 65.41, 4.8, 0.026);
    if (s === 4) mNote('guqin', t, 196, 3.2, 0.024);
    if (s === 8) mPerc('qing', t, 0.018, 0.72);
  }

  function mAttackStinger(ghost) {
    if (!ctx || !music || !music.sums.attack) return;
    var t = now() + 0.015;
    var g = ctx.createGain(); g.gain.value = 0; g.connect(music.sums.attack);
    try {
      g.gain.setValueAtTime(0, t);
      g.gain.linearRampToValueAtTime(0.75, t + 0.012);
      g.gain.setValueAtTime(0.75, t + 0.75);
      g.gain.linearRampToValueAtTime(0.0001, t + 1.15);
    } catch (e) { g.gain.value = 0.75; }
    if (music.lastAttackGain) {
      try { music.lastAttackGain.gain.cancelScheduledValues(now()); music.lastAttackGain.gain.setTargetAtTime(0.0001, now(), 0.04); } catch (e) {}
    }
    music.lastAttackGain = g;
    var prevOut = outNode;
    outNode = g;
    try {
      // 一声沉重的丧鼓/金属水琴低鸣定音（由对应 strike_<kind> 承担主冲击，这里只做恐怖和声托底）
      mPerc('drum', t, 0.14, 0.72);
      mNote('waterphone', t + 0.02, ghost === 'ku' ? 293.6 : ghost === 'jing' ? 440 : 196, 1.0, 0.055);
      noiseBufAt(brownBuf, 0.95, 0.18, 'lowpass', 180, 46, 0.95, t + 0.02, 0.04, 0.18, 0.65);
    } catch (e) {}
    outNode = prevOut;
    setTimeout(function () { try { g.disconnect(); } catch (e) {} }, 1800);
  }

  // ---- 音乐图 / 声部调度 ----
  function startMusic() {
    music = { bus: null, sums: {}, voices: {}, timer: null, toneLow: null, toneHigh: null, lastAttackGain: null };
    var bus = ctx.createGain();
    bus.gain.value = 1.05;
    bus.connect(busIn || master);
    music.bus = bus;
    var names = ['scene', 'ghost', 'hunt', 'candle', 'ending', 'attack'];
    for (var i = 0; i < names.length; i++) {
      var g = ctx.createGain(); g.gain.value = 0; g.connect(bus); music.sums[names[i]] = g;
    }
    var lo = ctx.createBiquadFilter(); lo.type = 'lowshelf'; lo.frequency.value = 180; lo.gain.value = 0;
    var hi = ctx.createBiquadFilter(); hi.type = 'highshelf'; hi.frequency.value = 2400; hi.gain.value = -2.0;
    try { music.sums.scene.disconnect(); } catch (e) {}
    music.sums.scene.connect(lo); lo.connect(hi); hi.connect(bus);
    music.toneLow = lo; music.toneHigh = hi;
    music.timer = setInterval(musicTick, 200);
  }

  function mSetParam(param, v, sec) {
    if (!param) return;
    var t = now();
    try {
      if (param.cancelAndHoldAtTime) param.cancelAndHoldAtTime(t);
      else { param.cancelScheduledValues(t); param.setValueAtTime(param.value, t); }
      param.linearRampToValueAtTime(v, t + sec);
    } catch (e) { try { param.value = v; } catch (e2) {} }
  }

  function mSetSum(name, v, sec) {
    if (!music || !music.sums[name]) return;
    mSetParam(music.sums[name].gain, v, sec);
  }

  function mScheduleVoice(v, until) {
    var prevOut = outNode;
    outNode = v.gain;
    try {
      var guard = 0;
      while (v.seq.next < until && guard++ < 4000) {
        try { v.seq.fn(v.seq.next, v.seq.step); } catch (e) {}
        v.seq.next += v.seq.dur;
        v.seq.step++;
      }
    } finally {
      outNode = prevOut;
    }
  }

  function mStartVoice(slot, sumNode, stepDur, fn, fadeIn) {
    if (!ctx || !music) return null;
    if (music.voices[slot]) mStopVoice(slot, 0.32);
    var g = ctx.createGain(); g.gain.value = 0; g.connect(sumNode);
    var t = now();
    try {
      g.gain.setValueAtTime(0, t);
      g.gain.linearRampToValueAtTime(1, t + (fadeIn == null ? 0.55 : fadeIn));
    } catch (e) { g.gain.value = 1; }
    var v = { gain: g, name: '', seq: { next: t + 0.06, step: 0, dur: stepDur, fn: fn } };
    music.voices[slot] = v;
    mScheduleVoice(v, t + MUSIC_PRIME);
    return v;
  }

  function mStopVoice(slot, fade) {
    if (!music) return;
    var v = music.voices[slot];
    if (!v) return;
    delete music.voices[slot];
    var t = now(), f = fade == null ? 0.42 : fade;
    try {
      if (v.gain.gain.cancelAndHoldAtTime) v.gain.gain.cancelAndHoldAtTime(t);
      else { v.gain.gain.cancelScheduledValues(t); v.gain.gain.setValueAtTime(v.gain.gain.value, t); }
      v.gain.gain.linearRampToValueAtTime(0, t + f);
    } catch (e) { try { v.gain.gain.value = 0; } catch (e2) {} }
    setTimeout(function () { try { v.gain.disconnect(); } catch (e) {} }, (f + 0.25) * 1000);
  }

  function musicTick() {
    if (!music || !ctx || !music.voices) return;
    var until = now() + MUSIC_LOOK;
    for (var slot in music.voices) {
      if (music.voices.hasOwnProperty(slot)) mScheduleVoice(music.voices[slot], until);
    }
  }

  function applyMusic(prev) {
    if (!music || !ctx) return;
    var mode = musicState.mode, ghost = musicState.ghost, near = musicNear, candle = !!musicState.candle, day = !!musicState.day;
    var sceneKey = mode === 'hub' ? 'hub' : musicState.scene;
    var sceneActive = mode === 'hub' || mode === 'explore' || mode === 'hunt' || mode === 'attack';
    var ghostActive = !!ghost && (mode === 'explore' || mode === 'hunt' || mode === 'attack');
    var huntActive = !!ghost && (mode === 'hunt' || mode === 'attack');
    var candleActive = candle && (mode === 'explore' || mode === 'hunt' || mode === 'attack');
    var endingActive = mode === 'ending';

    if (sceneActive) {
      applySceneEnv(sceneKey);
      if (!music.voices.scene || music.voices.scene.name !== sceneKey) {
        var vsc = mStartVoice('scene', music.sums.scene, 30 / SCENES[sceneKey].bpm,
          (function (key) { return function (t, step) { mSceneStep(key, t, step); }; })(sceneKey), 0.55);
        if (vsc) vsc.name = sceneKey;
      }
    } else if (music.voices.scene) mStopVoice('scene', 0.45);

    if (ghostActive) {
      if (!music.voices.ghost || music.voices.ghost.name !== ghost) {
        var vgh = mStartVoice('ghost', music.sums.ghost, GHOST_STEP[ghost],
          (function (g) { return function (t, step) { mGhostStep(g, t, step, false); }; })(ghost), 0.55);
        if (vgh) vgh.name = ghost;
      }
    } else if (music.voices.ghost) mStopVoice('ghost', 0.45);

    if (huntActive) {
      if (!music.voices.hunt || music.voices.hunt.name !== ghost) {
        var vhu = mStartVoice('hunt', music.sums.hunt, HUNT_STEP[ghost],
          (function (g) { return function (t, step) { mHuntStep(g, t, step); }; })(ghost), 0.35);
        if (vhu) vhu.name = ghost;
      }
    } else if (music.voices.hunt) mStopVoice('hunt', 0.35);

    if (candleActive) {
      if (!music.voices.candle) mStartVoice('candle', music.sums.candle, 0.56, mCandleStep, 0.55);
    } else if (music.voices.candle) mStopVoice('candle', 0.5);

    if (endingActive) {
      if (!music.voices.ending) mStartVoice('ending', music.sums.ending, 0.55, mEndingStep, 0.55);
    } else if (music.voices.ending) mStopVoice('ending', 0.5);

    if (prev && !prev.candle && candleActive) mCandleStinger();
    var sceneT = 0, ghostT = 0, huntT = 0, candleT = 0, endingT = 0, attackT = 0;
    if (mode === 'hub') sceneT = 0.95;
    else if (mode === 'explore') sceneT = (candle ? 0.38 : 0.95) * (1 - 0.1 * near);
    else if (mode === 'hunt') sceneT = candle ? 0.10 : 0.22;
    else if (mode === 'attack') sceneT = candle ? 0.08 : 0.16;
    if (mode === 'explore' && ghost) ghostT = (candle ? 0.08 : 1.0) * GHOST_GAIN[ghost] * (0.45 + 0.95 * near);
    if (huntActive) huntT = candle ? 0.14 : 1.18;
    if (candleActive) candleT = 1.05;
    if (endingActive) endingT = 1.0;
    if (mode === 'attack') attackT = 1;
    else if (candle && (mode === 'hunt' || mode === 'explore')) attackT = 0.25;

    mSetSum('scene', sceneT, 0.5);
    mSetSum('ghost', ghostT, 0.4);
    mSetSum('hunt', huntT, 0.3);
    mSetSum('candle', candleT, 0.55);
    mSetSum('ending', endingT, 0.55);
    mSetSum('attack', attackT, 0.3);

    mSetParam(music.toneLow.gain, day ? -4.5 : 0.5, 0.45);
    mSetParam(music.toneHigh.gain, day ? 1.0 : -2.5, 0.45);

    if (prev && mode === 'attack' && ghost && (prev.mode !== 'attack' || prev.ghost !== ghost)) {
      mAttackStinger(ghost);
    }
  }

  function setMusic(opts) {
    opts = opts || {};
    var base = musicState;
    var mode = ('mode' in opts) ? (MUSIC_MODES[opts.mode] ? opts.mode : 'off') : base.mode;
    var scene = ('scene' in opts) ? (MUSIC_SCENES[opts.scene] ? opts.scene : 'hub') : base.scene;
    var ghost = ('ghost' in opts) ? (MUSIC_GHOSTS[opts.ghost] ? opts.ghost : null) : base.ghost;
    var candle = ('candle' in opts) ? !!opts.candle : base.candle;
    var day = ('day' in opts) ? !!opts.day : base.day;
    var near = musicNear;
    if ('near' in opts) {
      var nn = Number(opts.near);
      if (!isFinite(nn)) nn = 0;
      nn = clampV(nn, 0, 1);
      near = Math.round(nn * 20) / 20;
    }
    if (mode === base.mode && scene === base.scene && ghost === base.ghost && candle === base.candle && day === base.day && near === musicNear) {
      return getMusicState();
    }
    var prev = { mode: base.mode, scene: base.scene, ghost: base.ghost, candle: base.candle, day: base.day };
    musicState = { mode: mode, scene: scene, ghost: ghost, candle: candle, day: day };
    musicNear = near;
    if (music && ctx) applyMusic(prev);
    return getMusicState();
  }

  function getMusicState() {
    return { mode: musicState.mode, scene: musicState.scene, ghost: musicState.ghost, candle: musicState.candle, day: musicState.day };
  }

  // =========================================================================
  // 真实双阶段物理脚步声（鞋跟落地 → 42ms 后鞋掌碾压材质，带轻微随机与房间混响）
  // =========================================================================
  function footstep(mat, t) {
    var r = 0.24;
    if (mat === 'wet') {
      // 湿鞋踩地 / 踩水洼：低闷靴底 + 湿水溅开 + 粘腻水声
      noiseBufAt(brownBuf, 0.055, 0.14, 'lowpass', 240, 90, 0.9, t, 0.002, 0, r);
      noiseBufAt(pinkBuf, 0.085, 0.16, 'bandpass', jit(1850, 0.14), 720, 1.3, t + 0.005, 0.004, 0.01, 0.38);
      noiseBufAt(crackleBuf, 0.075, 0.14, 'bandpass', jit(3600, 0.15), 1900, 1.8, t + 0.025, 0.003, 0, 0.35);
      realWaterDrop(t + 0.045, jit(1150, 0.18), 0.045, 0.45);
    } else if (mat === 'tile') {
      // 硬瓷砖：清脆冷硬鞋跟敲击 + 短促走廊反射 + 轻鞋底擦声
      noiseBufAt(crackleBuf, 0.022, 0.13, 'bandpass', jit(2900, 0.12), 1800, 1.6, t, 0.001, 0, 0.36);
      noiseBufAt(pinkBuf, 0.042, 0.11, 'bandpass', jit(1180, 0.1), 540, 1.5, t, 0.002, 0, 0.34);
      noiseBufAt(brownBuf, 0.048, 0.10, 'lowpass', 220, 95, 0.85, t, 0.002, 0, 0.28);
      noiseBufAt(pinkBuf, 0.036, 0.068, 'bandpass', jit(1680, 0.12), 920, 1.8, t + 0.044, 0.003, 0, 0.30);
    } else if (mat === 'wood') {
      // 旧木地板：空心木腔闷响 + 偶发真实木板粘滑轻吱
      noiseBufAt(brownBuf, 0.075, 0.16, 'bandpass', jit(135, 0.1), 85, 1.8, t, 0.003, 0, 0.32);
      noiseBufAt(pinkBuf, 0.055, 0.12, 'bandpass', jit(460, 0.12), 230, 1.6, t, 0.002, 0, 0.30);
      noiseBufAt(pinkBuf, 0.048, 0.075, 'bandpass', jit(680, 0.12), 340, 1.8, t + 0.046, 0.004, 0, 0.28);
      if (Math.random() < 0.26) stickSlipCreak(t + 0.02, 0.16, 18, 34, jit(320, 0.15), 0.075, 0.42);
    } else if (mat === 'carpet') {
      // 地毯/蹲伏轻步：极轻的厚织物闷压 + 微弱裤脚摩擦
      noiseBufAt(brownBuf, 0.052, 0.075, 'lowpass', 180, 72, 0.75, t, 0.004, 0, 0.14);
      noiseBufAt(pinkBuf, 0.048, 0.042, 'bandpass', jit(620, 0.12), 340, 1.2, t + 0.035, 0.006, 0, 0.12);
    } else {
      // 水泥地：鞋底实心闷落 + 细碎灰尘砂砾碾磨
      noiseBufAt(brownBuf, 0.062, 0.14, 'lowpass', 210, 82, 0.85, t, 0.002, 0, 0.30);
      noiseBufAt(pinkBuf, 0.048, 0.11, 'bandpass', jit(920, 0.14), 420, 1.3, t, 0.002, 0, 0.28);
      noiseBufAt(crackleBuf, 0.045, 0.082, 'bandpass', jit(2450, 0.16), 1350, 1.8, t + 0.038, 0.003, 0, 0.26);
    }
  }

  function step(mat) {
    if (!ctx) return;
    play(mat === 'wet' ? 'step_wet' : mat === 'carpet' ? 'step_carpet' : mat === 'tile' ? 'step_tile' : mat === 'wood' ? 'step_wood' : mat === 'conc' ? 'step_conc' : 'step');
  }

  // =========================================================================
  // 全部游戏音效分发（零卡通电子音，全写实物理材质）
  // =========================================================================
  function play(name) {
    if (!ctx) return;
    var t = now();
    switch (name) {
      case 'step':        footstep('conc', t); break;
      case 'step_carpet': footstep('carpet', t); break;
      case 'step_tile':   footstep('tile', t); break;
      case 'step_wood':   footstep('wood', t); break;
      case 'step_conc':   footstep('conc', t); break;
      case 'step_wet':    footstep('wet', t); break;
      case 'jump':
        // 起跳：布料发力摩擦 + 鞋底蹬地轻推
        noiseBufAt(pinkBuf, 0.14, 0.11, 'bandpass', 420, 920, 1.3, t, 0.015, 0.02, 0.22);
        noiseBufAt(brownBuf, 0.09, 0.12, 'lowpass', 180, 70, 0.9, t, 0.004, 0, 0.2);
        break;
      case 'land':
        // 落地：双靴实心落地震动 + 砂砾布料闷响
        noiseBufAt(brownBuf, 0.14, 0.34, 'lowpass', 220, 58, 0.9, t, 0.002, 0.012, 0.36);
        noiseBufAt(pinkBuf, 0.09, 0.19, 'bandpass', 640, 240, 1.3, t, 0.002, 0, 0.32);
        noiseBufAt(crackleBuf, 0.06, 0.11, 'bandpass', 2200, 1100, 1.6, t + 0.01, 0.002, 0, 0.28);
        break;
      case 'paper':
        // 泛黄档案纸翻页沙沙声
        noiseBufAt(pinkBuf, 0.18, 0.11, 'bandpass', 1900, 3400, 1.2, t, 0.018, 0.02, 0.22);
        noiseBufAt(crackleBuf, 0.16, 0.085, 'highpass', 2800, 1900, 0.9, t + 0.04, 0.012, 0, 0.22);
        break;
      case 'stamp':
        // 总部木质/橡胶朱砂印章重重盖在档案纸上
        noiseBufAt(brownBuf, 0.12, 0.38, 'lowpass', 240, 75, 0.9, t, 0.002, 0.008, 0.35);
        noiseBufAt(pinkBuf, 0.06, 0.24, 'bandpass', 880, 380, 1.5, t, 0.002, 0, 0.32);
        noiseBufAt(crackleBuf, 0.025, 0.14, 'bandpass', 2400, 1400, 1.8, t + 0.004, 0.001, 0, 0.28);
        break;
      case 'blip':
        // 质感档案木质/铜扣轻触（彻底替换卡通正弦滴声）
        noiseBufAt(crackleBuf, 0.016, 0.10, 'bandpass', 2600, 1500, 1.8, t, 0.001, 0, 0.16);
        noiseBufAt(pinkBuf, 0.024, 0.085, 'bandpass', 820, 460, 2.4, t, 0.001, 0, 0.16);
        break;
      case 'ui_tick':
        // 怀表/铜齿轮微细一格拨动
        noiseBufAt(crackleBuf, 0.012, 0.095, 'highpass', 3400, 2200, 1.1, t, 0.001, 0, 0.14);
        modalHit(t, [2420, 3960], [0.022, 0.012], [0.022, 0.015], 0.03, 0.14);
        break;
      case 'click':
        // 老式黄铜墙壁开关/铁锁咔哒一拨
        noiseBufAt(crackleBuf, 0.022, 0.22, 'bandpass', 2800, 1500, 1.4, t, 0.001, 0, 0.32);
        modalHit(t, [1420, 2680], [0.042, 0.026], [0.032, 0.022], 0.03, 0.30);
        break;
      case 'warn':
        // 冷冽低沉警讯（继电器咔嗒 + 胸口沉闷提醒，彻底替换 880Hz 电子方波滴滴）
        noiseBufAt(crackleBuf, 0.018, 0.14, 'bandpass', 2400, 1400, 1.8, t, 0.001, 0, 0.32);
        noiseBufAt(brownBuf, 0.14, 0.22, 'lowpass', 180, 68, 1.0, t, 0.003, 0.01, 0.35);
        modalHit(t + 0.01, [540, 825], [0.036, 0.022], [0.16, 0.11], 0.01, 0.42);
        break;
      case 'torch_click':
        // 金属手电尾盖两段机械弹簧开关
        noiseBufAt(crackleBuf, 0.014, 0.26, 'highpass', 3200, 1900, 1.0, t, 0.001, 0, 0.25);
        modalHit(t, [2350, 4120], [0.045, 0.024], [0.024, 0.016], 0.02, 0.25);
        noiseBufAt(crackleBuf, 0.016, 0.20, 'bandpass', 2500, 1400, 1.6, t + 0.026, 0.001, 0, 0.25);
        modalHit(t + 0.026, [1860, 3380], [0.038, 0.02], [0.028, 0.018], 0.02, 0.25);
        break;
      case 'torch_slap':
        // 拍打老式铝合金手电筒身两下 + 钨丝接触滋啦重亮
        noiseBufAt(brownBuf, 0.08, 0.32, 'lowpass', 280, 95, 1.0, t, 0.002, 0, 0.32);
        modalHit(t, [620, 1340, 2480], [0.07, 0.045, 0.025], [0.06, 0.045, 0.03], 0.03, 0.35, 1600, 0.24);
        noiseBufAt(brownBuf, 0.075, 0.26, 'lowpass', 290, 100, 1.0, t + 0.13, 0.002, 0, 0.32);
        modalHit(t + 0.13, [650, 1390, 2540], [0.06, 0.038, 0.022], [0.055, 0.04, 0.028], 0.03, 0.35, 1700, 0.20);
        noiseBufAt(crackleBuf, 0.18, 0.14, 'bandpass', 2900, 1600, 2.0, t + 0.18, 0.01, 0.02, 0.32);
        break;
      case 'glass_step':
        // 靴底碾碎地面玻璃渣（多片错落清脆爆裂）
        noiseBufAt(crackleBuf, 0.075, 0.34, 'highpass', 3600, 1900, 0.9, t, 0.001, 0.008, 0.55);
        for (var gs = 0; gs < 5; gs++) fxGlassCrack(t + gs * 0.018 + Math.random() * 0.01, 0.65 - gs * 0.08);
        noiseBufAt(pinkBuf, 0.09, 0.16, 'bandpass', 2400, 950, 1.6, t + 0.01, 0.004, 0, 0.45);
        break;
      case 'eye_on':
        // 鬼眼初睁：潮湿眼眶渗血闷震 + 阴寒低频压耳 + 细微耳鸣
        noiseBufAt(brownBuf, 0.48, 0.34, 'lowpass', 145, 48, 1.1, t, 0.018, 0.06, 0.48);
        noiseBufAt(pinkBuf, 0.32, 0.16, 'bandpass', 420, 1180, 2.4, t + 0.01, 0.04, 0.03, 0.52);
        clockTone('sine', 64, 38, 0.42, 0.28, t, 0.01, 0.04);
        clockTone('sine', 2280, 2180, 0.45, 0.018, t + 0.04, 0.06, 0.08, 0, 0, 0.7, 0.4);
        break;
      case 'eye_up':
        // 鬼眼叠层：更沉的血肉搏动 + 不协和低沉压迫浪 + 湿冷空间收紧
        noiseBufAt(brownBuf, 0.52, 0.42, 'lowpass', 170, 44, 1.2, t, 0.012, 0.08, 0.55);
        clockTone('sine', 78, 34, 0.38, 0.36, t, 0.008, 0.04);
        noiseBufAt(pinkBuf, 0.36, 0.20, 'bandpass', 580, 1750, 2.6, t + 0.01, 0.035, 0.04, 0.58);
        modalHit(t + 0.02, [146.8, 207.6], [0.055, 0.042], [0.46, 0.42], 0.008, 0.62);
        break;
      case 'eye_off':
        // 鬼眼闭合：低沉气压骤然松弛回落
        noiseBufAt(pinkBuf, 0.34, 0.14, 'bandpass', 880, 180, 1.6, t, 0.02, 0.02, 0.42);
        noiseBufAt(brownBuf, 0.36, 0.20, 'lowpass', 160, 46, 0.9, t, 0.02, 0.03, 0.38);
        break;
      case 'blink':
        // 四层鬼域·缩地成寸：空气骤然真空内爆 + 空间折返低浪（绝无激光嗡声）
        noiseBufAt(pinkBuf, 0.22, 0.26, 'bandpass', 1900, 220, 1.8, t, 0.006, 0.01, 0.58);
        noiseBufAt(brownBuf, 0.28, 0.38, 'lowpass', 260, 44, 1.1, t, 0.004, 0.02, 0.55);
        clockTone('sine', 96, 32, 0.22, 0.34, t, 0.003, 0.01);
        break;
      case 'heartbeat':
        // 真实深沉闷糊的胸腔血脉双搏（低通棕噪包裹，绝不发空）
        clockTone('sine', 54, 34, 0.14, 0.42, t, 0.012, 0.012);
        noiseBufAt(brownBuf, 0.13, 0.28, 'lowpass', 120, 48, 1.0, t, 0.008, 0.01, 0.12);
        clockTone('sine', 49, 31, 0.16, 0.30, t + 0.25, 0.014, 0.012);
        noiseBufAt(brownBuf, 0.14, 0.20, 'lowpass', 110, 44, 1.0, t + 0.25, 0.01, 0.01, 0.12);
        break;
      case 'whisper':
        // 贴耳潮湿阴冷气声耳语（双层共振峰气声 + 走廊远回音）
        fxMurmurSyllable(t + 0.02, 0.32, 0.16, 138, 1520);
        fxMurmurSyllable(t + 0.34, 0.42, 0.14, 118, 1180);
        noiseBufAt(pinkBuf, 0.92, 0.09, 'bandpass', 620, 1380, 3.6, t, 0.12, 0.1, 0.68);
        break;
      case 'vanish':
        // 厉鬼凭空散去：冷风倒抽 + 衣摆消散
        noiseBufAt(pinkBuf, 0.52, 0.16, 'bandpass', 1250, 210, 1.8, t, 0.04, 0.04, 0.65);
        noiseBufAt(brownBuf, 0.48, 0.18, 'lowpass', 190, 48, 0.9, t + 0.02, 0.05, 0.04, 0.6);
        break;
      case 'windup':
        // 袭击前兆：空气猛然倒吸真空 + 胸口发沉（彻底替换上滑锯齿激光音）
        noiseBufAt(pinkBuf, 0.36, 0.24, 'bandpass', 240, 1680, 1.8, t, 0.26, 0.03, 0.55);
        noiseBufAt(brownBuf, 0.38, 0.28, 'lowpass', 95, 220, 1.1, t, 0.25, 0.03, 0.5);
        break;
      case 'stab':
        // 棺材钉：沉重锈铁长钉狠狠贯入躯体 + 钝铁闷鸣 + 灵异死机真空沉降
        visceralImpact(t, 1.28, 0.9, 0.85, 0.52);
        modalHit(t + 0.005, [385, 792, 1360, 2140], [0.10, 0.075, 0.05, 0.028], [0.48, 0.36, 0.25, 0.16], 0.018, 0.65, 2400, 0.30);
        noiseBufAt(brownBuf, 0.62, 0.32, 'lowpass', 220, 42, 1.0, t + 0.02, 0.01, 0.1, 0.55);
        break;
      case 'box_hold':
        // 黄金盒蓄力扣盖：厚重沉闷纯金盒身摩擦按压（纯金声闷而沉，绝不发亮叮）
        noiseBufAt(pinkBuf, 0.26, 0.18, 'bandpass', 480, 760, 2.2, t, 0.03, 0.04, 0.42);
        noiseBufAt(crackleBuf, 0.22, 0.12, 'bandpass', 1350, 920, 2.4, t + 0.02, 0.02, 0.02, 0.4);
        modalHit(t, [212, 368, 590], [0.075, 0.045, 0.022], [0.22, 0.16, 0.10], 0.015, 0.42);
        break;
      case 'seal':
        // 黄金盒合盖焊封：沉重纯金盖砸合 + 双道重锁咔哒落栓 + 盒内沉闷压制余震
        visceralImpact(t, 1.05, 0, 0, 0.55);
        modalHit(t, [196, 342, 588, 920], [0.12, 0.08, 0.045, 0.024], [0.58, 0.42, 0.28, 0.16], 0.012, 0.62, 1900, 0.26);
        noiseBufAt(crackleBuf, 0.024, 0.26, 'bandpass', 2600, 1500, 1.6, t + 0.10, 0.001, 0, 0.48);
        modalHit(t + 0.10, [1180, 1920], [0.055, 0.032], [0.09, 0.06], 0.02, 0.48);
        noiseBufAt(crackleBuf, 0.026, 0.28, 'bandpass', 2900, 1700, 1.5, t + 0.19, 0.001, 0, 0.5);
        modalHit(t + 0.19, [980, 1680], [0.06, 0.035], [0.12, 0.08], 0.02, 0.5);
        // 盒内厉鬼闷撞一下旋即死寂
        noiseBufAt(brownBuf, 0.35, 0.26, 'lowpass', 160, 52, 1.1, t + 0.28, 0.01, 0.04, 0.58);
        break;
      case 'item_cloak':
        // 血衣：湿重旧布料甩开披身 + 压抑低沉包覆
        noiseBufAt(pinkBuf, 0.36, 0.26, 'bandpass', 380, 880, 1.1, t, 0.04, 0.05, 0.45);
        noiseBufAt(brownBuf, 0.45, 0.24, 'lowpass', 260, 110, 0.9, t + 0.07, 0.06, 0.06, 0.48);
        break;
      case 'item_coin':
        // 古铜钱弹指掷出 + 水泥地三连真实铜钱弹跳叮当
        noiseBufAt(crackleBuf, 0.022, 0.15, 'highpass', 3400, 2200, 0.9, t, 0.001, 0, 0.45);
        var cp = [0.09, 0.22, 0.32];
        for (var ci = 0; ci < cp.length; ci++) {
          var cv = 1 - ci * 0.24;
          modalHit(t + cp[ci], [3120, 4890, 7140], [0.07 * cv, 0.045 * cv, 0.022 * cv], [0.24 * cv, 0.16 * cv, 0.09 * cv], 0.015, 0.58, 4200, 0.12 * cv);
        }
        break;
      case 'item_skin':
        // 人皮纸：干枯暗黄羊皮卷沙沙展开 + 阴冷渗墨低鸣
        noiseBufAt(pinkBuf, 0.36, 0.18, 'bandpass', 1750, 3200, 1.3, t, 0.03, 0.05, 0.45);
        noiseBufAt(crackleBuf, 0.32, 0.14, 'bandpass', 2800, 1600, 1.8, t + 0.08, 0.02, 0.04, 0.42);
        noiseBufAt(brownBuf, 0.62, 0.18, 'lowpass', 180, 68, 1.1, t + 0.14, 0.12, 0.08, 0.52);
        break;
      case 'item_charm':
        // 镇魂符：黄符啪地贴合 + 纸面阴火嗤燃定身
        noiseBufAt(pinkBuf, 0.045, 0.38, 'bandpass', 1250, 520, 1.1, t, 0.001, 0.004, 0.48);
        visceralImpact(t, 0.65, 0, 0, 0.42);
        noiseBufAt(crackleBuf, 0.38, 0.20, 'bandpass', 2600, 980, 1.4, t + 0.04, 0.015, 0.06, 0.52);
        modalHit(t + 0.05, [480, 735], [0.048, 0.028], [0.42, 0.30], 0.01, 0.6);
        break;
      case 'item_incense':
        // 引魂香：火折细碎点火星 + 细烟缭绕阴风
        noiseBufAt(crackleBuf, 0.12, 0.24, 'highpass', 3000, 1800, 1.0, t, 0.004, 0.01, 0.42);
        noiseBufAt(pinkBuf, 0.92, 0.13, 'bandpass', 420, 1020, 2.8, t + 0.08, 0.16, 0.14, 0.65);
        mPerc('qing', t + 0.12, 0.025, 0.88);
        break;
      case 'item_white_candle':
        // 白鬼烛：黑烟倒吸骤燃 + 远处群鬼响应低沉共振
        noiseBufAt(pinkBuf, 0.28, 0.34, 'bandpass', 1450, 240, 1.5, t, 0.015, 0.04, 0.6);
        noiseBufAt(brownBuf, 1.05, 0.32, 'lowpass', 190, 48, 1.1, t + 0.05, 0.08, 0.16, 0.68);
        vocalFormant(t + 0.18, 0.72, 195, 165, 124, 0.10, 0.82, 'u', 4.4, 5, 0.82);
        break;
      case 'item_musicbox':
        // 诅咒八音盒：发条上紧金属咔哒 + 锈蚀走音冰冷音梳
        noiseBufAt(crackleBuf, 0.028, 0.22, 'bandpass', 2900, 1800, 1.5, t, 0.001, 0, 0.45);
        noiseBufAt(crackleBuf, 0.024, 0.18, 'bandpass', 3200, 2000, 1.5, t + 0.045, 0.001, 0, 0.45);
        var mbSeq = [1042, 1249, 1561, 1485, 1239, 982];
        for (var mi = 0; mi < mbSeq.length; mi++) {
          mNote('box', t + 0.10 + mi * 0.19, mbSeq[mi], 0.68, 0.068);
        }
        break;
      case 'item_porcelain':
        // 鬼瓷替伤：青花厚瓷胎脆裂咔嚓 + 瓷片震颤崩落
        noiseBufAt(crackleBuf, 0.032, 0.42, 'highpass', 3200, 1800, 0.8, t, 0.001, 0, 0.58);
        modalHit(t, [2180, 3420, 4960, 6820], [0.095, 0.072, 0.048, 0.025], [0.24, 0.18, 0.12, 0.07], 0.03, 0.62);
        fxGlassCrack(t + 0.055, 0.72);
        fxGlassCrack(t + 0.11, 0.45);
        break;
      case 'item_doll':
        // 替死娃娃：干枯草偶/布偶撕裂代死 + 沉闷气爆震退厉鬼
        noiseBufAt(crackleBuf, 0.22, 0.34, 'bandpass', 1450, 480, 1.4, t, 0.004, 0.02, 0.55);
        visceralImpact(t + 0.03, 1.2, 0.55, 0.6, 0.58);
        noiseBufAt(brownBuf, 0.58, 0.34, 'lowpass', 240, 52, 1.0, t + 0.05, 0.02, 0.08, 0.62);
        break;
      case 'candle':
        // 火柴轻擦 + 烛火低沉续燃（绝无欢快大五度叮当）
        noiseBufAt(crackleBuf, 0.07, 0.24, 'bandpass', 2800, 1700, 1.2, t, 0.004, 0.01, 0.42);
        noiseBufAt(pinkBuf, 0.32, 0.18, 'bandpass', 420, 960, 1.4, t + 0.04, 0.03, 0.04, 0.45);
        mPerc('qing', t + 0.06, 0.028, 0.74);
        break;
      case 'ignite':
        // 红鬼烛点燃：磷火柴擦燃（嚓）→ 尸油蜡烛轰然窜起阴绿火焰（呼）→ 低沉古铜余鸣
        noiseBufAt(crackleBuf, 0.085, 0.38, 'bandpass', 3200, 1900, 1.1, t, 0.003, 0.015, 0.45);
        noiseBufAt(pinkBuf, 0.34, 0.34, 'bandpass', 260, 1280, 1.4, t + 0.055, 0.028, 0.05, 0.52);
        noiseBufAt(brownBuf, 0.45, 0.32, 'lowpass', 280, 95, 0.9, t + 0.05, 0.025, 0.06, 0.5);
        noiseBufAt(crackleBuf, 0.55, 0.14, 'bandpass', 2400, 1400, 1.8, t + 0.14, 0.04, 0.08, 0.45);
        modalHit(t + 0.08, [146.8, 220, 311.1], [0.065, 0.038, 0.022], [0.85, 0.62, 0.45], 0.008, 0.65);
        break;
      case 'candle_out':
        // 吹灭鬼烛：短促气流吹息 + 烫烛芯嗤一声余烟
        noiseBufAt(pinkBuf, 0.34, 0.28, 'bandpass', 580, 240, 1.2, t, 0.02, 0.03, 0.38);
        noiseBufAt(crackleBuf, 0.22, 0.15, 'highpass', 2400, 1400, 1.0, t + 0.08, 0.015, 0, 0.35);
        break;
      case 'ward':
        // 鬼烛猛烈护体逼退厉鬼：阴火轰然爆燃 + 蜡油剧烈嘶响 + 沉重古寺铜钟震荡（绝无大五度升级音！）
        noiseBufAt(brownBuf, 0.46, 0.46, 'lowpass', 340, 82, 0.9, t, 0.008, 0.06, 0.62);
        noiseBufAt(pinkBuf, 0.48, 0.36, 'bandpass', 380, 1650, 1.3, t, 0.012, 0.05, 0.62);
        noiseBufAt(crackleBuf, 0.42, 0.24, 'bandpass', 3100, 1400, 1.5, t + 0.02, 0.01, 0.06, 0.58);
        modalHit(t + 0.01, [164.8, 246.9, 349.2, 523.2], [0.095, 0.062, 0.038, 0.020], [0.95, 0.72, 0.52, 0.35], 0.01, 0.72);
        break;
      case 'clock_start':       clockStart(t); break;
      case 'clock_tick':        clockStrike(t, { pitch: 1720, low: 176, vol: 0.245, snap: 0.25, thump: 0.185, body: 0.15, ring: 0.085, echoAt: 0.032 }); break;
      case 'clock_tock':        clockStrike(t, { pitch: 1080, low: 132, vol: 0.275, snap: 0.225, thump: 0.21, body: 0.2, ring: 0.11, echoAt: 0.038 }); break;
      case 'clock_tick_final':  clockTickFinal(t); break;
      case 'clock_end':         clockEnd(t); break;
      case 'clock_rewind_self': clockRewindSelf(t); break;
      case 'clock_rewind_big':  clockRewindBig(t); break;
      case 'mcreak':
        // 商场假人塑料/木关节干涩粘滑挪动（无卡通滑音）
        stickSlipCreak(t, 0.18, 28, 52, jit(580, 0.15), 0.14, 0.45);
        noiseBufAt(crackleBuf, 0.03, 0.09, 'bandpass', 2200, 1200, 2.2, t + 0.02, 0.002, 0, 0.42);
        break;
      case 'tear':
        // 撕裂鬼域逃脱：空间重压撕开 + 剧烈风啸泄压（无卡通上滑正弦波）
        noiseBufAt(pinkBuf, 1.35, 0.28, 'bandpass', 280, 1950, 1.8, t, 0.25, 0.18, 0.72);
        noiseBufAt(brownBuf, 1.25, 0.36, 'lowpass', 240, 62, 1.0, t, 0.12, 0.22, 0.7);
        noiseBufAt(crackleBuf, 0.65, 0.18, 'bandpass', 2400, 880, 1.5, t + 0.22, 0.06, 0.08, 0.65);
        break;
      case 'hit':
        // 通用受击：实心重撞 + 湿闷冲击 + 脑震荡耳鸣闷糊（彻底消灭下坠锯齿波）
        duckConcussion(0.95, 480);
        visceralImpact(t, 1.25, 0.75, 0.85, 0.52);
        clockTone('sine', 4680, 4420, 0.75, 0.028, t + 0.06, 0.04, 0.15, 0, 0, 0.7, 0.3);
        break;
      case 'death':
        // 死亡：致命钝击倒地 + 世界瞬间闷糊死寂 + 漫长沉重低浪与远耳鸣
        duckConcussion(1.9, 320);
        visceralImpact(t, 1.45, 0.95, 1.15, 0.68);
        noiseBufAt(brownBuf, 1.65, 0.42, 'lowpass', 165, 36, 1.0, t + 0.04, 0.06, 0.35, 0.75);
        clockTone('sine', 52, 24, 1.55, 0.32, t + 0.05, 0.06, 0.28);
        clockTone('sine', 4350, 4120, 1.55, 0.036, t + 0.12, 0.14, 0.45, 0, 0, 0.7, 0.35);
        break;
      case 'creak':
        // 老旧木门/生锈铁门合页真实粘滑吱呀（彻底消灭 3 条下行锯齿波）
        stickSlipCreak(t, 0.56, 18, 42, jit(350, 0.12), 0.22, 0.52);
        noiseBufAt(brownBuf, 0.14, 0.15, 'lowpass', 180, 72, 0.9, t + 0.02, 0.01, 0, 0.42);
        break;
      case 'thud':
        // 远处普通人倒地 / 重物砸地闷响
        visceralImpact(t, 0.92, 0, 0.25, 0.55);
        break;
      case 'knock':
        // 规则敲门三声（沉重空心木门 + 走廊回音）
        fxDoorKnock(t, 0.88, 1.0);
        fxDoorKnock(t + 0.31, 0.84, 0.97);
        fxDoorKnock(t + 0.62, 0.96, 0.92);
        break;
      case 'mirror':
        // 鬼镜：冰冷古铜镜嗡鸣 + 镜面水波气压 + 细微裂响（无科幻激光感）
        modalHit(t, [312, 588, 946, 1640], [0.065, 0.048, 0.032, 0.018], [0.92, 0.72, 0.54, 0.38], 0.01, 0.75);
        noiseBufAt(pinkBuf, 0.52, 0.15, 'bandpass', 1650, 480, 2.2, t, 0.06, 0.06, 0.68);
        fxGlassCrack(t + 0.22, 0.72);
        break;
      // 12 种鬼预警
      case 'pre_ying':     preYing(t); break;
      case 'pre_ku':       preKu(t); break;
      case 'pre_sheng':    preSheng(t); break;
      case 'pre_qiao':     preQiao(t); break;
      case 'pre_jing':     preJing(t); break;
      case 'pre_guiying':  preGuiying(t); break;
      case 'pre_paijian':  prePaijian(t); break;
      case 'pre_jiaoming': preJiaoming(t); break;
      case 'pre_kesou':    preKesou(t); break;
      case 'pre_guihua':   preGuihua(t); break;
      case 'pre_guicha':   preGuicha(t); break;
      case 'pre_chaidao':  preChaidao(t); break;
      // 12 种鬼命中袭击
      case 'strike_ying':     strikeYing(t); break;
      case 'strike_ku':       strikeKu(t); break;
      case 'strike_sheng':    strikeSheng(t); break;
      case 'strike_qiao':     strikeQiao(t); break;
      case 'strike_jing':     strikeJing(t); break;
      case 'strike_guiying':  strikeGuiying(t); break;
      case 'strike_paijian':  strikePaijian(t); break;
      case 'strike_jiaoming': strikeJiaoming(t); break;
      case 'strike_kesou':    strikeKesou(t); break;
      case 'strike_guihua':   strikeGuihua(t); break;
      case 'strike_guicha':   strikeGuicha(t); break;
      case 'strike_chaidao':  strikeChaidao(t); break;
      // 环境随机单次声
      case 'amb_pipe':      ambPipe(t); break;
      case 'amb_drip':      ambDrip(t); break;
      case 'amb_buzz':      ambBuzz(t); break;
      case 'amb_creak':     ambCreak(t); break;
      case 'amb_radio':     ambRadio(t); break;
      case 'amb_monitor':   ambMonitor(t); break;
      case 'amb_bell':      ambBell(t); break;
      case 'amb_rail':      ambRail(t); break;
      case 'amb_opera':     ambOpera(t); break;
      case 'amb_elevator':  ambElevator(t); break;
      case 'amb_nightwind': ambNightwind(t); break;
      // 柴刀
      case 'knife_draw':     knifeDraw(t); break;
      case 'knife_swing':    knifeSwing(t); break;
      case 'knife_cut':      knifeCut(t); break;
      case 'knife_backlash': knifeBacklash(t); break;
      default: break;
    }
  }

  // ---- 八音盒持续诅咒旋律（老式铁片音梳 + 细微机械齿轮转声；<=8s 走音变慢混入沉重搏动） ----
  var mbTimer = null, mbStep = 0, mbRemain = 0, mbOn = false;
  var MB_NOTES = [1046.5, 1244.5, 1568.0, 1480.0, 1244.5, 987.8, 1174.7, 1046.5, 880.0, 987.8, 1244.5, 1174.7];
  function mbPluck() {
    if (!mbOn || !ctx || muted) return;
    var t = now();
    var urgent = mbRemain > 0 && mbRemain <= 8;
    var f0 = MB_NOTES[mbStep % MB_NOTES.length];
    mbStep++;
    var det = urgent ? (0.952 + Math.sin(mbStep * 1.7) * 0.03) : (0.992 + Math.sin(mbStep * 0.9) * 0.008);
    mNote('box', t, f0 * det, urgent ? 0.72 : 0.56, urgent ? 0.062 : 0.048);
    if (urgent && (mbStep % 2 === 0)) {
      noiseBufAt(brownBuf, 0.24, 0.22, 'lowpass', 120, 44, 1.0, t, 0.01, 0.02, 0.25);
    }
  }
  function setMusicBox(active, remainSec) {
    mbRemain = remainSec || 0;
    var on = !!(active && remainSec > 0);
    if (on === mbOn) return;
    mbOn = on;
    if (mbTimer) { clearInterval(mbTimer); mbTimer = null; }
    if (on) {
      mbStep = 0;
      mbTimer = setInterval(mbPluck, 440);
    }
  }

  return {
    init: init,
    play: play,
    playAt: playAt,
    step: step,
    setAmbience: setAmbience,
    setTension: setTension,
    setWeather: setWeather,
    setMusic: setMusic,
    setMusicBox: setMusicBox,
    getMusicState: getMusicState,
    toggleMute: toggleMute,
    isMuted: function () { return muted; },
    setVolume: setVolume,
    setListener: setListener,
    play3D: play3D,
    setVitals: setVitals,
    setCandle: setCandle,
    debugMusic: function () { var o = null; if (music && music.sums) { o = {}; for (var k in music.sums) o[k] = +music.sums[k].gain.value.toFixed(3); } return { state: getMusicState(), voices: music ? Object.keys(music.voices) : [], sums: o, ctx: ctx ? ctx.state : null, near: musicNear }; }
  };
})();
