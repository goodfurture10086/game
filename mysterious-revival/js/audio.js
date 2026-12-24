/* 神秘复苏 · 福仁商场：无头鬼影 —— WebAudio 实时合成音频（无任何音频文件） */
window.MR = window.MR || {};

MR.Audio = (function () {
  'use strict';
  var ctx = null, master = null, noiseBuf = null;
  var muted = false, tensionNode = null, droneGain = null;
  var outNode = null;        // 当前这次发声往哪儿接（默认 master；playAt 时接一个带声像/音量的临时 bus）
  var ambNode = null, ambGain = null;   // 房间底噪
  var weatherKind = 'normal';           // v4 当前天气声景：normal | power | rain | fog | help
  var weatherLayers = null, weatherBus = null;   // v4 天气层：rain/power/fog/help 各一个增益节点
  var musicState = { mode: 'off', scene: 'hub', ghost: null, candle: false, day: false };   // v4.3 背景音乐公开状态
  var musicNear = 0;                  // 与鬼距离强度 0..1（仅内部，不进 getMusicState）
  var music = null;                   // v4.3 音乐图（init 后建立）
  var masterVol = 0.85, revConv = null, revIn = null, revWet = null;   // 主音量 / 混响总线
  var listener = { x: 0, y: 0, yaw: 0 };                              // 3D 声像用的听者（世界像素坐标 + 朝向）
  var vitals = { hp: 1, er: 0, nextHb: 0, nextBr: 0 }, vitalTimer = null;   // 血量 / 侵蚀 → 心跳 + 呼吸层
  var candleLayer = null, candleOn = false;                                 // 红鬼烛的持续火苗声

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
    // 混响：程序生成的脉冲响应（2.2 秒指数衰减噪声）→ send 总线
    try {
      var irLen = Math.floor(ctx.sampleRate * 2.2), ir = ctx.createBuffer(2, irLen, ctx.sampleRate);
      for (var ich = 0; ich < 2; ich++) {
        var dch = ir.getChannelData(ich);
        for (var ii = 0; ii < irLen; ii++) { var tt = ii / irLen; dch[ii] = (Math.random() * 2 - 1) * Math.pow(1 - tt, 2.6) * (ii < 180 ? ii / 180 : 1); }
      }
      revConv = ctx.createConvolver(); revConv.buffer = ir;
      revIn = ctx.createGain(); revIn.gain.value = 1;
      revWet = ctx.createGain(); revWet.gain.value = 0.42;
      revIn.connect(revConv); revConv.connect(revWet); revWet.connect(master);
    } catch (e) { revConv = null; revIn = null; revWet = null; }

    noiseBuf = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
    var d = noiseBuf.getChannelData(0);
    for (var i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;

    startDrone();
    // 房间底噪：远处的电流嗡鸣 / 水管声，音量随环境变
    ambGain = ctx.createGain(); ambGain.gain.value = 0.02; ambGain.connect(master);
    var anz = ctx.createBufferSource(); anz.buffer = noiseBuf; anz.loop = true;
    var alp = ctx.createBiquadFilter(); alp.type = 'bandpass'; alp.frequency.value = 520; alp.Q.value = 0.7;
    anz.connect(alp); alp.connect(ambGain); anz.start();
    var ao = ctx.createOscillator(); ao.type = 'sine'; ao.frequency.value = 100; ao.connect(ambGain); ao.start();
    // v4 天气声景层：与 setAmbience 的房间底噪并行叠加，不覆盖 day/night/other
    try { startWeather(); applyWeather(weatherKind, false); } catch (e) { weatherLayers = null; weatherBus = null; }
    // v4.3 背景音乐：与底噪/天气/事件并行；init 前 setMusic 的状态在这里落地
    try { startMusic(); applyMusic({ mode: 'off', scene: 'hub', ghost: null, candle: false, day: false }); } catch (e) { music = null; }
  }
  function setAmbience(kind) {
    if (!ambGain) return;
    var v = kind === 'other' ? 0.055 : kind === 'day' ? 0.032 : 0.022;
    try { ambGain.gain.setTargetAtTime(v, now(), 0.6); } catch (e) { ambGain.gain.value = v; }
  }
  // 空间化发声：pan -1(左)~1(右)，vol 0~1.2
  function playAt(name, pan, vol) {
    if (!ctx) return;
    try {
      var g = ctx.createGain(); g.gain.value = Math.max(0, Math.min(1.3, vol == null ? 1 : vol));
      if (ctx.createStereoPanner) { var sp = ctx.createStereoPanner(); sp.pan.value = Math.max(-1, Math.min(1, pan || 0)); g.connect(sp); sp.connect(master); if (revIn) { var rs2 = ctx.createGain(); rs2.gain.value = 0.45; sp.connect(rs2); rs2.connect(revIn); } }
      else g.connect(master);
      outNode = g;
      play(name);
      outNode = null;
      setTimeout(function () { try { g.disconnect(); } catch (e) {} }, 3200);
    } catch (e) { outNode = null; play(name); }
  }

  function now() { return ctx ? ctx.currentTime : 0; }
  function clampV(v, a, b) { return v < a ? a : v > b ? b : v; }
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
  // 红鬼烛烧着的时候：一层持续的火苗呼噜声（带通噪声，随 60ms 调度忽大忽小）
  function setCandle(on) {
    on = !!on;
    if (on === candleOn && (candleLayer || !on)) { candleOn = on; return; }
    candleOn = on;
    if (!ctx) return;
    if (on && !candleLayer) {
      try {
        var src = ctx.createBufferSource(); src.buffer = noiseBuf; src.loop = true;
        var f = ctx.createBiquadFilter(); f.type = 'bandpass'; f.frequency.value = 760; f.Q.value = 0.8;
        var g = ctx.createGain(); g.gain.value = 0.001;
        src.connect(f); f.connect(g); g.connect(master);
        if (revIn) { var rs = ctx.createGain(); rs.gain.value = 0.25; g.connect(rs); rs.connect(revIn); }
        src.start();
        candleLayer = { src: src, f: f, g: g };
      } catch (e) { candleLayer = null; }
    }
    if (!on && candleLayer) {
      var L = candleLayer; candleLayer = null;
      try { L.g.gain.setTargetAtTime(0.0001, now(), 0.08); } catch (e) {}
      setTimeout(function () { try { L.src.stop(); L.src.disconnect(); L.g.disconnect(); } catch (e) {} }, 600);
    }
  }
  // 真 3D 双耳空间定位发声：优先使用 WebAudio PannerNode (HRTF) + 后脑低通遮蔽，耳机可清晰辨别前后左右与远近
  function play3D(name, wx, wy, volMul) {
    if (!ctx) return;
    var dx = wx - listener.x, dy = wy - listener.y;
    var d = Math.sqrt(dx * dx + dy * dy) || 1;
    var fwdDot = (dx * Math.cos(listener.yaw) + dy * Math.sin(listener.yaw)) / d;
    var pan = clampV((dx * -Math.sin(listener.yaw) + dy * Math.cos(listener.yaw)) / d * 0.92, -1, 1);
    var vol = clampV(1.16 / (1 + d / 260), 0.05, 1.22) * (volMul == null ? 1 : volMul);
    try {
      var g = ctx.createGain(); g.gain.value = vol;
      var chain = g;
      // 声源在身后时压暗高频（模拟人耳耳廓对背后声音的自然遮蔽，听声辨前后立竿见影）
      if (fwdDot < -0.1 && ctx.createBiquadFilter) {
        var rearLp = ctx.createBiquadFilter();
        rearLp.type = 'lowpass';
        rearLp.frequency.value = Math.max(750, 2600 + fwdDot * 1600);
        chain.connect(rearLp);
        chain = rearLp;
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
      out.connect(master);
      if (revIn) { var rs = ctx.createGain(); rs.gain.value = clampV(0.32 + d / 700, 0.32, 0.72); out.connect(rs); rs.connect(revIn); }
      outNode = g;
      play(name);
      outNode = null;
      setTimeout(function () { try { g.disconnect(); out.disconnect(); } catch (e) {} }, 4200);
    } catch (e) { outNode = null; play(name); }
  }
  // 血量低 / 侵蚀高时的持续层：心跳 + 呼吸（60ms 调度一次）
  function setVitals(hp01, er01) {
    vitals.hp = clampV(hp01 == null ? 1 : hp01, 0, 1);
    vitals.er = clampV(er01 == null ? 0 : er01, 0, 1);
    if (!ctx || vitalTimer) return;
    vitalTimer = setInterval(function () {
      if (!ctx || ctx.state !== 'running' || muted) return;
      var t = ctx.currentTime;
      if (candleOn && candleLayer) { try { candleLayer.f.frequency.setTargetAtTime(680 + Math.random() * 420, t, 0.03); candleLayer.g.gain.setTargetAtTime(0.035 + Math.random() * 0.03, t, 0.05); } catch (e) {} }
      var stress = Math.max(1 - vitals.hp, vitals.er * 0.82);
      if (stress < 0.28) { vitals.nextHb = 0; vitals.nextBr = 0; return; }
      if (t >= vitals.nextHb) {
        vitals.nextHb = t + (1.05 - stress * 0.58);
        try {
          var g0 = ctx.createGain(); g0.gain.value = 0.22 + stress * 0.45; g0.connect(master);
          outNode = g0; play('heartbeat'); outNode = null;
          setTimeout(function () { try { g0.disconnect(); } catch (e) {} }, 2400);
        } catch (e) { outNode = null; }
      }
      if (vitals.er > 0.42 && t >= vitals.nextBr) {
        vitals.nextBr = t + 2.1 + Math.random() * 1.5;
        try {
          var src = ctx.createBufferSource(); src.buffer = noiseBuf; src.loop = true;
          var bf = ctx.createBiquadFilter(); bf.type = 'bandpass'; bf.frequency.value = 560 + Math.random() * 180; bf.Q.value = 0.9;
          var bg2 = ctx.createGain(); bg2.gain.value = 0;
          var dur = 1.5;
          bg2.gain.setValueAtTime(0.0001, t);
          bg2.gain.linearRampToValueAtTime(0.045 + vitals.er * 0.08, t + dur * 0.42);
          bg2.gain.linearRampToValueAtTime(0.0001, t + dur);
          src.connect(bf); bf.connect(bg2); bg2.connect(master);
          src.start(t); src.stop(t + dur + 0.05);
        } catch (e) {}
      }
    }, 60);
  }

  function startDrone() {
    droneGain = ctx.createGain();
    droneGain.gain.value = 0.05;
    droneGain.connect(master);

    var o1 = ctx.createOscillator(); o1.type = 'sine'; o1.frequency.value = 46;
    var g1 = ctx.createGain(); g1.gain.value = 0.5; o1.connect(g1); g1.connect(droneGain); o1.start();

    var o2 = ctx.createOscillator(); o2.type = 'sine'; o2.frequency.value = 69.2;
    var g2 = ctx.createGain(); g2.gain.value = 0.22; o2.connect(g2); g2.connect(droneGain); o2.start();

    var lfo = ctx.createOscillator(); lfo.type = 'sine'; lfo.frequency.value = 0.07;
    var lg = ctx.createGain(); lg.gain.value = 0.028;
    lfo.connect(lg); lg.connect(droneGain.gain); lfo.start();

    var nz = ctx.createBufferSource(); nz.buffer = noiseBuf; nz.loop = true;
    var lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 240;
    var ng = ctx.createGain(); ng.gain.value = 0.05;
    nz.connect(lp); lp.connect(ng); ng.connect(droneGain); nz.start();

    // 紧张层
    tensionNode = ctx.createGain(); tensionNode.gain.value = 0;
    tensionNode.connect(master);
    var o3 = ctx.createOscillator(); o3.type = 'sawtooth'; o3.frequency.value = 37;
    var lp3 = ctx.createBiquadFilter(); lp3.type = 'lowpass'; lp3.frequency.value = 160;
    var g3 = ctx.createGain(); g3.gain.value = 0.35;
    o3.connect(lp3); lp3.connect(g3); g3.connect(tensionNode); o3.start();
    var lfo3 = ctx.createOscillator(); lfo3.type = 'sine'; lfo3.frequency.value = 3.1;
    var lg3 = ctx.createGain(); lg3.gain.value = 0.12;
    lfo3.connect(lg3); lg3.connect(g3.gain); lfo3.start();
  }

  function setTension(v) {
    v = Math.max(0, Math.min(1.4, v));
    if (tensionNode) {
      try {
        tensionNode.gain.cancelScheduledValues(now());
        tensionNode.gain.linearRampToValueAtTime(0.055 * v, now() + 0.5);
      } catch (e) {}
    }
  }

  function toggleMute() {
    muted = !muted;
    if (master) master.gain.value = muted ? 0 : masterVol;
    return muted;
  }
  function setVolume(v) {
    masterVol = Math.max(0, Math.min(1.5, v == null ? 0.85 : v));
    if (master) { try { master.gain.setTargetAtTime(muted ? 0 : masterVol, now(), 0.05); } catch (e) { master.gain.value = muted ? 0 : masterVol; } }
  }

  function tone(type, f0, f1, dur, peak, when) {
    if (!ctx) return;
    var t = (when || now());
    var o = ctx.createOscillator(); o.type = type;
    o.frequency.setValueAtTime(f0, t);
    if (f1 && f1 !== f0) o.frequency.exponentialRampToValueAtTime(Math.max(1, f1), t + dur);
    var g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(Math.max(0.0002, peak), t + 0.012);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g); g.connect(outNode || master);
    o.start(t); o.stop(t + dur + 0.05);
  }

  function noise(dur, peak, filtType, freq, q, when, sweepTo) {
    if (!ctx) return;
    var t = (when || now());
    var nz = ctx.createBufferSource(); nz.buffer = noiseBuf; nz.loop = true;
    var f = ctx.createBiquadFilter();
    f.type = filtType || 'bandpass';
    f.frequency.setValueAtTime(freq || 600, t);
    if (sweepTo) f.frequency.exponentialRampToValueAtTime(sweepTo, t + dur);
    f.Q.value = q || 1;
    var g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(Math.max(0.0002, peak || 0.2), t + 0.01);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    nz.connect(f); f.connect(g); g.connect(outNode || master);
    nz.start(t); nz.stop(t + dur + 0.05);
  }

  function creak() {
    if (!ctx) return;
    var t = now();
    for (var i = 0; i < 3; i++) tone('sawtooth', 90 + i * 8, 58 + i * 5, 0.5 + i * 0.1, 0.06, t + i * 0.3);
    noise(0.8, 0.07, 'bandpass', 380, 2.5, t, 240);
  }

  // =========================================================================
  // 停时 / 回溯钟表音效（全部 WebAudio 现场合成，不使用任何录音或现成旋律）
  // 声音语言：低频“压耳”冲击 → 黄铜余响 → 擒纵加速；倒计时 tick/tock；
  // 回溯用下行回卷带 + 由疏到密的倒拨擒纵，最后落锁收束。
  // 钟表声部全部在创建时接入 clockOut()，因此照常受 playAt 的声像/音量影响。
  // =========================================================================
  function clockOut() { return outNode || master; }

  // 带起音/保持/释放的振荡音。f1 为终止频率（可省）；cutoff0/cutoff1 给低通扫频（可省）。
  function clockTone(type, f0, f1, dur, peak, when, attack, hold, cutoff0, cutoff1, q) {
    if (!ctx) return;
    var t = when;
    var a = Math.min(Math.max(0.001, attack == null ? 0.006 : attack), Math.max(0.001, dur * 0.45));
    var h = Math.max(0, hold == null ? 0 : hold);
    if (a + h > dur - 0.012) h = Math.max(0, dur - 0.012 - a);
    var o = ctx.createOscillator();
    o.type = type;
    o.frequency.setValueAtTime(Math.max(1, f0), t);
    if (f1 && f1 !== f0) o.frequency.exponentialRampToValueAtTime(Math.max(1, f1), t + dur);
    var g = ctx.createGain();
    g.gain.value = 0.0001;   // 先压到静音，避免起音节拍与自动化首事件错位时的起始爆音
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
    g.connect(clockOut());
    o.start(t); o.stop(t + dur + 0.05);
  }

  // 带起音/保持的滤波噪声：气声“嗒”、低频“咚”和下行回卷气流都用它。
  function clockNoise(dur, peak, type, f0, f1, q, when, attack, hold) {
    if (!ctx) return;
    var t = when;
    var a = Math.min(Math.max(0.001, attack == null ? 0.004 : attack), Math.max(0.001, dur * 0.45));
    var h = Math.max(0, hold == null ? 0 : hold);
    if (a + h > dur - 0.012) h = Math.max(0, dur - 0.012 - a);
    var nz = ctx.createBufferSource();
    nz.buffer = noiseBuf; nz.loop = true;
    var f = ctx.createBiquadFilter();
    f.type = type || 'bandpass';
    f.frequency.setValueAtTime(Math.max(20, f0 || 900), t);
    if (f1 && f1 !== f0) f.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + dur);
    f.Q.value = q == null ? 1 : q;
    var g = ctx.createGain();
    g.gain.value = 0.0001;   // 高通过滤器首样本会直通，初始增益先压到静音才能避免起始“啪”声
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(Math.max(0.0002, peak || 0.1), t + a);
    if (h > 0.001) {
      g.gain.exponentialRampToValueAtTime(Math.max(0.0002, (peak || 0.1) * 0.82), t + a + h);
      g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    } else {
      g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    }
    nz.connect(f); f.connect(g); g.connect(clockOut());
    nz.start(t, Math.random() * 1.7);
    nz.stop(t + dur + 0.04);
  }

  // 时停瞬间短时压低底噪与背景乐，制造 JOJO 停时「重低音砸落 → 万物陷入真空死寂」的听觉反差
  function duckForStop(durSec) {
    if (!ctx) return;
    var t = now(), d = durSec || 1.2;
    try {
      if (droneGain) {
        droneGain.gain.cancelScheduledValues(t);
        droneGain.gain.setValueAtTime(droneGain.gain.value, t);
        droneGain.gain.linearRampToValueAtTime(0.004, t + 0.14);
        droneGain.gain.linearRampToValueAtTime(0.05, t + d);
      }
      if (ambGain) {
        ambGain.gain.cancelScheduledValues(t);
        ambGain.gain.setValueAtTime(ambGain.gain.value, t);
        ambGain.gain.linearRampToValueAtTime(0.002, t + 0.12);
        ambGain.gain.linearRampToValueAtTime(0.025, t + d);
      }
    } catch (e) {}
  }

  // 带大厅混响送出的钟表输出（让每一声座钟秒针在静止空间里带出冰冷空旷回声）
  function sendClockReverb(node, amt) {
    if (!revIn || !ctx) return;
    try {
      var rg = ctx.createGain(); rg.gain.value = amt == null ? 0.52 : amt;
      node.connect(rg); rg.connect(revIn);
    } catch (e) {}
  }

  // 一记完整巨钟/座钟报时（JOJO 风格：清脆金属擒纵 + 沉重座钟木腔共鸣 + 空旷大厅回声）
  function clockStrike(when, o) {
    var p = o.pitch, lo = o.low, v = o.vol * 1.24;
    var ring = o.ring == null ? 0.095 : o.ring;
    var body = o.body == null ? 0.22 : o.body;
    var snap = (o.snap == null ? v * 0.92 : o.snap * 1.18);
    var thump = (o.thump == null ? v * 0.88 : o.thump * 1.22);
    var echoAt = o.echoAt == null ? 0.032 : o.echoAt;
    // 路由一个局部总线，顺带送一份给大厅混响
    var bus = ctx.createGain(); bus.gain.value = 1; bus.connect(clockOut());
    sendClockReverb(bus, o.rev == null ? 0.58 : o.rev);
    var prevOut = outNode; outNode = bus;
    // 极短高频金属咔哒：座钟棘轮落齿瞬间
    clockNoise(0.022, snap, 'bandpass', p * 2.1, p * 1.7, 1.4, when, 0.001);
    clockNoise(0.055, snap * 0.45, 'highpass', 3300, 2500, 0.85, when + 0.0005, 0.001);
    // 黄铜钟锤 + 非谐金属泛音
    clockTone('triangle', p, p * 0.72, ring, v, when, 0.0015);
    clockTone('sine', p * 1.50, p * 1.44, ring * 1.65, v * 0.36, when + 0.0008, 0.0015);
    clockTone('sine', p * 2.38, p * 2.28, ring * 1.15, v * 0.18, when, 0.0012);
    // 巨型老式座钟低频箱体轰鸣（压迫感核心）
    clockTone('sine', lo, lo * 0.58, body, thump, when + 0.002, 0.0022);
    clockTone('sine', lo * 0.52, lo * 0.38, body * 1.35, thump * 0.55, when + 0.003, 0.004);
    clockNoise(body * 0.65, thump * 0.5, 'lowpass', lo * 4.2, lo * 1.8, 0.9, when + 0.001, 0.002);
    // 擒纵回弹轻第二拍
    if (o.echo !== false) {
      clockNoise(0.014, snap * 0.36, 'bandpass', p * 1.56, p * 1.38, 1.7, when + echoAt, 0.0012);
      clockTone('triangle', p * 0.8, p * 0.68, ring * 0.65, v * 0.30, when + echoAt, 0.0015);
    }
    outNode = prevOut;
    setTimeout(function () { try { bus.disconnect(); } catch (e) {} }, 2200);
  }

  // 进入六层静止鬼域（JOJO「时间暂停」风格：锯齿共振重低音坠落 + 扭曲频潜 + 钟楼巨鸣 + 真空死寂）
  function clockStart(t) {
    duckForStop(1.8);
    var bus = ctx.createGain(); bus.gain.value = 1; bus.connect(clockOut());
    sendClockReverb(bus, 0.68);
    var prevOut = outNode; outNode = bus;
    // 1) 标志性 JOJO 时停重低音坠落（共振低通扫频 + 双层 sub-bass 压耳重力波）
    clockTone('sawtooth', 165, 29, 0.92, 0.34, t, 0.004, 0.06, 2600, 62, 5.2);
    clockTone('square', 92, 24, 0.86, 0.22, t + 0.004, 0.006, 0.05, 1100, 48, 3.8);
    clockTone('sine', 112, 26, 1.05, 0.56, t, 0.004, 0.08);
    clockTone('sine', 64, 22, 1.12, 0.28, t + 0.01, 0.01, 0.08);
    clockNoise(0.45, 0.28, 'bandpass', 1800, 85, 2.2, t + 0.002, 0.004);
    clockNoise(0.07, 0.24, 'highpass', 2800, 1200, 0.8, t, 0.001);
    // 2) 巨型古董座钟锁死金属巨鸣（非谐铜钟泛音簇）
    var mtl = [152, 236, 388, 542, 796, 1188, 1690, 2420];
    var mamp = [0.13, 0.10, 0.082, 0.064, 0.05, 0.038, 0.026, 0.016];
    var mdur = [1.32, 1.18, 1.02, 0.88, 0.72, 0.58, 0.44, 0.32];
    for (var i = 0; i < mtl.length; i++) {
      clockTone(i < 3 ? 'triangle' : 'sine', mtl[i], mtl[i] * 0.94, mdur[i], mamp[i], t + 0.014 + i * 0.005, 0.006);
    }
    // 3) 急速收束的钟表擒纵锁止（像秒针戛然而止）
    var at = t + 0.10, n = 10;
    for (var k = 0; k < n; k++) {
      var u = k / (n - 1);
      var v = 0.11 + 0.10 * u;
      var p = (k % 2 ? 1260 : 1520) - 240 * u;
      clockNoise(0.014, v * 1.1, 'bandpass', p * 2.0, p * 1.6, 1.6, at, 0.001);
      clockTone('triangle', p, p * 0.68, 0.045, v, at, 0.0014);
      at += 0.055 * (1 - 0.55 * u);
    }
    outNode = prevOut;
    setTimeout(function () { try { bus.disconnect(); } catch (e) {} }, 2800);
  }

  // 最后两秒：急促三连沉重座钟警鸣 + 心口低频搏动 + 紧绷金属高频弦颤
  function clockTickFinal(t) {
    clockStrike(t, { pitch: 2120, low: 146, vol: 0.34, snap: 0.35, thump: 0.28, body: 0.18, ring: 0.09, echoAt: 0.024, rev: 0.65 });
    clockTone('sine', 88, 38, 0.36, 0.34, t, 0.004, 0.025);
    clockTone('sawtooth', 190, 275, 0.28, 0.06, t + 0.005, 0.03, 0.04, 1500, 680, 1.4);
    var ft = t + 0.12;
    clockNoise(0.016, 0.18, 'bandpass', 4400, 3600, 1.4, ft, 0.0012);
    clockTone('triangle', 2320, 1740, 0.055, 0.19, ft, 0.0016);
    clockTone('sine', 168, 110, 0.08, 0.10, ft + 0.002, 0.002);
    ft = t + 0.22;
    clockNoise(0.014, 0.13, 'bandpass', 5100, 4200, 1.6, ft, 0.0012);
    clockTone('triangle', 2540, 1980, 0.05, 0.13, ft, 0.0016);
    clockTone('sine', 188, 128, 0.07, 0.07, ft + 0.002, 0.002);
    clockTone('sine', 3180, 3040, 0.36, 0.036, t + 0.01, 0.02, 0.08);
  }

  // 时间恢复：松闸“嗒” + 柔和黄铜余韵 + 越来越慢的擒纵回落 + 合盖“笃”。
  function clockEnd(t) {
    clockNoise(0.026, 0.19, 'bandpass', 2500, 1700, 1.3, t, 0.0015);
    clockTone('triangle', 900, 620, 0.09, 0.21, t, 0.0018);
    clockTone('sine', 300, 210, 0.14, 0.11, t + 0.002, 0.003);
    clockTone('sine', 154, 84, 0.52, 0.22, t + 0.012, 0.01, 0.05);
    clockNoise(0.56, 0.085, 'lowpass', 760, 150, 0.85, t + 0.035, 0.06, 0.12);
    // 柔和铜钟：G/D 空五度泛音，只作一记余韵，不成旋律。
    var bell = [392, 587.33, 803, 1174.66, 1568, 2349.32];
    var bamp = [0.1, 0.07, 0.048, 0.034, 0.022, 0.012];
    var bdur = [0.95, 0.9, 0.78, 0.62, 0.46, 0.32];
    for (var i = 0; i < bell.length; i++) {
      clockTone('sine', bell[i], bell[i] * 0.992, bdur[i], bamp[i], t + 0.018 + i * 0.004, 0.008);
    }
    clockTone('sine', 590.5, 586.8, 0.86, 0.028, t + 0.04, 0.02);
    // 擒纵减速：7 记，从 0.044s 间隔渐疏到 0.099s，音高与响度同步落低。
    var at = t + 0.065;
    for (var k = 0; k < 7; k++) {
      var u = k / 6;
      var p = 1380 - 560 * u;
      var lo = 150 - 48 * u;
      var v = 0.145 - 0.065 * u;
      clockNoise(0.015, v * 1.02, 'bandpass', p * 2.0, p * 1.72, 1.5, at, 0.0012);
      clockTone('triangle', p, p * 0.68, 0.058, v, at, 0.0016);
      clockTone('sine', lo, lo * 0.64, 0.085, v * 0.82, at + 0.002, 0.002);
      at += 0.044 + 0.055 * u;
    }
    // 合盖：一记低而轻的“笃”，把空间合上。
    var ct = t + 0.645;
    clockNoise(0.03, 0.14, 'bandpass', 1800, 1050, 1.4, ct, 0.0015);
    clockTone('triangle', 640, 430, 0.13, 0.15, ct, 0.002);
    clockTone('sine', 150, 74, 0.34, 0.21, ct + 0.004, 0.004, 0.02);
    clockNoise(0.13, 0.085, 'lowpass', 480, 210, 0.9, ct + 0.003, 0.004);
    clockTone('sine', 396, 388, 0.42, 0.055, ct + 0.008, 0.012);
  }

  // 七层回溯自身（JOJO 倒转时钟风格：倒放磁带抽吸上升 + 30 记狂转倒拨座钟齿轮 + 重锤落锁）
  function clockRewindSelf(t) {
    duckForStop(1.5);
    var bus = ctx.createGain(); bus.gain.value = 1; bus.connect(clockOut());
    sendClockReverb(bus, 0.65);
    var prevOut = outNode; outNode = bus;
    var dur = 1.18;
    // 倒放磁带抽吸感（由弱急剧爬升至顶峰后瞬间截断）
    clockTone('sawtooth', 72, 680, dur, 0.22, t + 0.01, dur * 0.82, 0.04, 240, 2600, 3.2);
    clockTone('triangle', 54, 320, dur, 0.24, t + 0.01, dur * 0.80, 0.04);
    clockNoise(dur, 0.22, 'bandpass', 220, 3400, 2.0, t + 0.02, dur * 0.84, 0.04);
    // 30 记加速倒拨钟表齿轮（叮嗒频率越转越密）
    var at = t + 0.03, n = 30;
    for (var i = 0; i < n; i++) {
      var u = i / (n - 1);
      var p = (840 + 1380 * u) * (i % 2 ? 0.78 : 1);
      var lo = 96 + 98 * u;
      var v = 0.095 + 0.16 * u;
      clockNoise(0.014, v * 1.15, 'bandpass', p * 2.0, p * 1.7, 1.5, at, 0.001);
      clockTone('triangle', p, p * 0.68, 0.048, v, at, 0.0014);
      clockTone('sine', lo, lo * 0.65, 0.07, v * 0.85, at + 0.002, 0.002);
      at += 0.062 * (1 - 0.68 * u);
    }
    // 瞬间真空截断 → 重铜钟落锁一击
    var lt = t + 1.22;
    clockNoise(0.03, 0.24, 'bandpass', 1800, 800, 1.2, lt, 0.0012);
    clockTone('triangle', 840, 320, 0.18, 0.24, lt, 0.0015);
    clockTone('sine', 130, 36, 0.48, 0.42, lt + 0.003, 0.004, 0.03);
    outNode = prevOut;
    setTimeout(function () { try { bus.disconnect(); } catch (e) {} }, 2600);
  }

  // 八层大范围重启（约 2 秒：巨型钟楼重力坍缩 + 强倒放吸卷 + 44 记大棘轮狂转 + 宏大钟鸣重锁）
  function clockRewindBig(t) {
    duckForStop(2.2);
    var bus = ctx.createGain(); bus.gain.value = 1; bus.connect(clockOut());
    sendClockReverb(bus, 0.78);
    var prevOut = outNode; outNode = bus;
    // 开场大钟重力砸落
    clockTone('sine', 96, 26, 0.82, 0.48, t, 0.004, 0.06);
    clockTone('sawtooth', 148, 34, 0.56, 0.24, t, 0.004, 0.03, 1800, 75, 4.0);
    clockNoise(0.32, 0.24, 'lowpass', 720, 72, 0.9, t + 0.002, 0.003);
    // 强力倒放回卷抽吸（1.68 秒从低频深渊一路拉升到尖锐顶点）
    var dur = 1.68;
    clockTone('sawtooth', 52, 740, dur, 0.24, t + 0.05, dur * 0.84, 0.05, 180, 3200, 3.8);
    clockTone('triangle', 42, 360, dur, 0.28, t + 0.05, dur * 0.82, 0.05);
    clockNoise(dur, 0.24, 'bandpass', 180, 4200, 1.8, t + 0.06, dur * 0.85, 0.05);
    // 44 记大座钟狂暴倒卷擒纵
    var at = t + 0.06, n = 44;
    for (var i = 0; i < n; i++) {
      var u = i / (n - 1);
      var p = (680 + 1620 * u) * (i % 2 ? 0.77 : 1);
      var lo = 88 + 112 * u;
      var v = 0.10 + 0.17 * u;
      clockNoise(0.013, v * 1.15, 'bandpass', p * 2.0, p * 1.7, 1.5, at, 0.001);
      clockTone('triangle', p, p * 0.65, 0.048, v, at, 0.0014);
      clockTone('sine', lo, lo * 0.64, 0.072, v * 0.88, at + 0.002, 0.002);
      if (i % 4 === 2) clockNoise(0.018, v * 0.5, 'bandpass', 1100, 520, 2.2, at + 0.01, 0.0014);
      at += 0.058 * (1 - 0.68 * u);
    }
    // 宏大钟楼重锁归位
    var lt = t + 1.76;
    clockNoise(0.035, 0.28, 'bandpass', 1600, 720, 1.2, lt, 0.0012);
    clockTone('triangle', 740, 280, 0.24, 0.26, lt, 0.0016);
    clockTone('sine', 124, 32, 0.62, 0.52, lt + 0.003, 0.004, 0.04);
    var gong = [138, 224, 348, 512, 742];
    for (var gi = 0; gi < gong.length; gi++) {
      clockTone('sine', gong[gi], gong[gi] * 0.985, 1.1 - gi * 0.15, 0.12 - gi * 0.018, lt + 0.008 + gi * 0.005, 0.006);
    }
    outNode = prevOut;
    setTimeout(function () { try { bus.disconnect(); } catch (e) {} }, 3400);
  }

  // =========================================================================
  // v4：11 种鬼的袭击预警 / 命中，以及环境随机单次声、天气声景层
  // 仍全部为 WebAudio 现场合成（零外部素材）。带起音/保持/低通扫频的发生器
  // 复用 clockTone / clockNoise（不改 7 个 clock_* 声部），所有新声音都经
  // clockOut() = outNode || master 出声，所以照常受 playAt 声像/音量影响。
  // =========================================================================
  var fxTone = clockTone, fxNoise = clockNoise;

  // 一组非谐金属泛音（铁链、管道、玻璃用）。cutoff 可省。
  function fxMetalRing(when, fs, amps, durs, cutoff) {
    for (var i = 0; i < fs.length; i++) {
      fxTone(i < 2 ? 'triangle' : 'sine', fs[i], fs[i] * 0.992, durs[i], amps[i],
        when + i * 0.003, 0.0022, i < 2 ? 0.015 : 0, cutoff || 0, 0, 0.7);
    }
  }

  // 玻璃细裂的一下：极短高频脆响 + 两三条细亮泛音。
  function fxGlassCrack(t, v) {
    fxNoise(0.012, 0.10 * v, 'bandpass', 6200, 5200, 3.5, t, 0.001);
    fxTone('sine', 5800, 5580, 0.075, 0.045 * v, t, 0.001, 0, 0, 0, 0.7);
    fxTone('sine', 7450, 7200, 0.055, 0.028 * v, t + 0.002, 0.001);
    fxTone('triangle', 3900, 3650, 0.04, 0.02 * v, t + 0.001, 0.001);
  }

  // 镜面炸裂：一堆错开几毫秒的高频玻璃片 + 短促碎渣噪声 + 一记木头/镜框的闷底。
  function fxGlassBurst(t, s) {
    var fs = [2140, 2630, 3170, 3760, 4390, 5070, 5810, 6620, 7490, 8380, 9410, 10600];
    var am = [0.072, 0.064, 0.058, 0.052, 0.046, 0.040, 0.035, 0.030, 0.025, 0.020, 0.016, 0.012];
    var du = [0.55, 0.50, 0.45, 0.40, 0.35, 0.31, 0.27, 0.23, 0.20, 0.17, 0.14, 0.11];
    for (var i = 0; i < fs.length; i++) {
      fxTone('sine', fs[i], fs[i] * 0.982, du[i], am[i] * s, t + i * 0.006,
        0.0012, 0, 0, 0, 0.7);
    }
    fxNoise(0.055, 0.28 * s, 'highpass', 4200, 1800, 0.8, t, 0.0012);
    fxNoise(0.28, 0.19 * s, 'bandpass', 3600, 1100, 1.1, t + 0.004, 0.002, 0.015);
    fxNoise(0.35, 0.085 * s, 'bandpass', 6200, 2500, 2.0, t + 0.02, 0.01);
    fxTone('triangle', 186, 82, 0.24, 0.13 * s, t, 0.002, 0.01);
    var et = [0.03, 0.055, 0.09, 0.12, 0.16, 0.2, 0.25, 0.31];
    var ef = [6640, 8120, 5340, 9180, 7310, 4930, 8850, 6180];
    for (var k = 0; k < et.length; k++) {
      fxTone('sine', ef[k], ef[k] * 0.97, 0.09 + 0.03 * (k % 3), 0.03 * s, t + et[k], 0.0012);
    }
  }

  // 女哭/尖笑/婴啼的“人声”发生器：锯齿波 + 声门颤动 + 共振峰扫掠，
  // 只做一声上挑再跌落的哭腔，不给任何旋律音阶。
  function fxCry(when, dur, f0, fMid, fEnd, peak, formant, vibRate, vibDepth, attack) {
    if (!ctx) return;
    var t = when;
    var osc = ctx.createOscillator();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(Math.max(20, f0), t);
    osc.frequency.exponentialRampToValueAtTime(Math.max(20, fMid), t + dur * 0.46);
    osc.frequency.exponentialRampToValueAtTime(Math.max(20, fEnd), t + dur);
    if (vibDepth) {
      var lfo = ctx.createOscillator();
      lfo.type = 'sine';
      lfo.frequency.value = vibRate || 5.4;
      var lg = ctx.createGain();
      lg.gain.value = vibDepth;
      lfo.connect(lg); lg.connect(osc.frequency);
      lfo.start(t); lfo.stop(t + dur + 0.03);
    }
    // 低通主体 + 一条在共振峰上的带通，合起来像含在喉咙里的哭/笑
    var lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.setValueAtTime(1900, t);
    lp.frequency.linearRampToValueAtTime(900, t + dur);
    lp.Q.value = 0.9;
    var bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.setValueAtTime(formant || 800, t);
    bp.frequency.linearRampToValueAtTime((formant || 800) * 1.18, t + dur * 0.55);
    bp.Q.value = 1.7;
    var gl = ctx.createGain(); gl.gain.value = 0.5;
    var gb = ctx.createGain(); gb.gain.value = 0.95;
    var mix = ctx.createGain(); mix.gain.value = 0.0001;
    osc.connect(lp); lp.connect(gl); gl.connect(mix);
    osc.connect(bp); bp.connect(gb); gb.connect(mix);
    var a = Math.min(Math.max(0.004, attack == null ? 0.04 : attack), Math.max(0.006, dur * 0.42));
    mix.gain.setValueAtTime(0.0001, t);
    mix.gain.exponentialRampToValueAtTime(Math.max(0.0002, peak), t + a);
    mix.gain.exponentialRampToValueAtTime(Math.max(0.0002, peak * 0.72), t + a + (dur - a) * 0.36);
    mix.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    mix.connect(clockOut());
    osc.start(t); osc.stop(t + dur + 0.03);
  }

  // 含混低语的“音节”：气声带通 + 一点压在低通里的浊音，不构成任何清晰字词。
  function fxMurmurSyllable(t, dur, amp, f0, formant) {
    var a = Math.min(0.03, dur * 0.35);
    fxNoise(dur * 0.9, amp * 0.72, 'bandpass', (formant || 1500) * 1.25, (formant || 1500) * 0.62,
      2.4, t, a, dur * 0.18);
    fxNoise(dur, amp * 0.42, 'bandpass', 640, 380, 3.2, t + 0.004, a, dur * 0.1);
    fxTone('sawtooth', f0 * 1.22, f0 * 0.92, dur, amp * 0.62, t + 0.006, a, dur * 0.2, 900, 520, 3.2);
    fxTone('triangle', f0 * 0.5, f0 * 0.46, dur, amp * 0.25, t + 0.01, a, 0, 500, 300, 1.0);
  }

  // 短促的婴儿咯咯：几个快速上下滑的高频气声小音节。
  function fxGiggle(when, count, gap, pitch, vol) {
    for (var i = 0; i < count; i++) {
      var tt = when + i * gap;
      var f = pitch * (0.93 + 0.1 * Math.sin(i * 1.9));
      var d = 0.068 + (i % 2) * 0.014;
      fxCry(tt, d, f * 0.92, f * 1.42, f * 0.8, vol * (0.82 + 0.18 * Math.sin(i * 2.3)),
        1080 + (i % 2) * 200, 9.2, 28, d * 0.32);
      fxNoise(d * 0.7, vol * 0.16, 'bandpass', 2500, 1500, 2.2, tt, 0.006);
    }
  }

  // 木门被敲/被撞的一记：低频门腔 + 木头中频 + 高频拍击 + 一点点门板余振。
  function fxDoorKnock(t, s, pitch) {
    var p = pitch || 1;
    fxTone('sine', 96 * p, 50 * p, 0.2, 0.25 * s, t, 0.002, 0.007, 360, 120, 0.9);
    fxNoise(0.115, 0.28 * s, 'lowpass', 620 * p, 210 * p, 1.0, t, 0.0015, 0.004);
    fxTone('triangle', 212 * p, 128 * p, 0.08, 0.11 * s, t, 0.002, 0.004);
    fxNoise(0.024, 0.15 * s, 'bandpass', 1750 * p, 1050 * p, 1.8, t, 0.001);
    fxTone('sine', 62 * p, 42 * p, 0.17, 0.09 * s, t + 0.004, 0.004);
    fxTone('triangle', 164 * p, 96 * p, 0.19, 0.055 * s, t + 0.012, 0.006, 0.02, 520, 220, 1.1);
  }

  // 干咳：短促的喉部噪声“咳”+ 第二截“咔”+ 喉咙的粗糙浊音 + 一点点胸腔闷响。
  function fxCough(t, s, pitch) {
    var p = pitch || 1;
    fxNoise(0.085, 0.26 * s, 'bandpass', 760 * p, 400 * p, 1.4, t, 0.002, 0.006);
    fxNoise(0.06, 0.20 * s, 'bandpass', 2100 * p, 950 * p, 2.4, t, 0.002, 0.004);
    fxNoise(0.12, 0.15 * s, 'lowpass', 500 * p, 170 * p, 0.9, t + 0.01, 0.003);
    fxNoise(0.07, 0.14 * s, 'bandpass', 1200 * p, 620 * p, 2.5, t + 0.065, 0.004);
    fxTone('sawtooth', 250 * p, 95 * p, 0.095, 0.11 * s, t, 0.004, 0.008, 950, 360, 1.4);
    fxTone('sine', 118 * p, 64 * p, 0.13, 0.11 * s, t + 0.004, 0.004);
    fxTone('triangle', 440 * p, 180 * p, 0.05, 0.05 * s, t + 0.005, 0.003);
  }

  // 一记铁链环的碰响：细碎高频噪声 + 几条非谐金属泛音 + 低一点的链环当量。
  function fxChainTick(when, v, pitch) {
    var p = pitch || 1;
    fxNoise(0.028, 0.12 * v, 'bandpass', 3200 * p, 1900 * p, 2.6, when, 0.001);
    var fs = [1040, 1470, 2090, 2910, 3860, 5210];
    var am = [0.095, 0.078, 0.056, 0.042, 0.028, 0.018];
    var du = [0.19, 0.16, 0.125, 0.1, 0.075, 0.055];
    for (var i = 0; i < fs.length; i++) {
      fxTone(i < 2 ? 'triangle' : 'sine', fs[i] * p, fs[i] * p * 0.992, du[i], am[i] * v,
        when + 0.001 + i * 0.002, 0.0012, 0, 0, 0, 0.7);
    }
    fxTone('sine', 380 * p, 310 * p, 0.055, 0.07 * v, when, 0.0015);
  }

  // -------------------------------------------------------------------------
  // 11 种鬼 · 袭击预警 pre_<kind>（约 0.35 ~ 0.58 秒，短促、可区分）
  // -------------------------------------------------------------------------
  // ying 无头鬼影：冷气贴着后颈掠过 + 衣料擦过 + 颈骨轻响
  function preYing(t) {
    fxNoise(0.5, 0.14, 'bandpass', 4200, 1400, 1.1, t + 0.01, 0.14, 0.05);
    fxNoise(0.42, 0.105, 'highpass', 3400, 1900, 0.8, t + 0.07, 0.1, 0.02);
    fxNoise(0.3, 0.133, 'bandpass', 760, 1900, 1.5, t + 0.05, 0.06, 0.03);
    fxNoise(0.22, 0.084, 'bandpass', 520, 1200, 2.0, t + 0.16, 0.05);
    fxTone('triangle', 1450, 880, 0.045, 0.119, t + 0.25, 0.0012, 0.006);
    fxNoise(0.02, 0.154, 'bandpass', 2600, 1700, 2.6, t + 0.25, 0.0012);
    fxTone('triangle', 1180, 720, 0.055, 0.098, t + 0.36, 0.0012, 0.006);
    fxNoise(0.025, 0.126, 'bandpass', 2200, 1500, 2.8, t + 0.36, 0.0012);
    fxTone('sawtooth', 290, 190, 0.14, 0.042, t + 0.28, 0.03, 0, 900, 500, 1.6);
    fxTone('sine', 62, 44, 0.5, 0.126, t, 0.12, 0.05);
  }

  // ku 哭坟鬼：先压住的一口抽噎，随后突然拔高的一声女哭（不是旋律）
  function preKu(t) {
    fxNoise(0.26, 0.032, 'bandpass', 650, 1000, 1.8, t + 0.02, 0.08);
    fxCry(t + 0.035, 0.4, 215, 590, 360, 0.29, 760, 5.3, 9, 0.065);
    fxCry(t + 0.13, 0.3, 405, 720, 430, 0.135, 920, 6.1, 7, 0.035);
    fxNoise(0.32, 0.05, 'bandpass', 900, 1850, 1.4, t + 0.07, 0.09, 0.05);
    fxNoise(0.2, 0.03, 'bandpass', 320, 620, 2.2, t + 0.31, 0.04);
    fxTone('sine', 64, 43, 0.5, 0.06, t + 0.02, 0.12, 0.08);
  }

  // sheng 鬼绳：麻绳绷紧的吱嘎 + 一口抽气
  function preSheng(t) {
    fxTone('sawtooth', 120, 185, 0.24, 0.145, t + 0.02, 0.035, 0.03, 780, 1300, 2.8);
    fxNoise(0.28, 0.26, 'bandpass', 360, 720, 5.0, t + 0.02, 0.035, 0.05);
    fxNoise(0.045, 0.195, 'bandpass', 1300, 1900, 3.0, t + 0.1, 0.002);
    fxNoise(0.05, 0.22, 'bandpass', 1600, 2200, 3.0, t + 0.19, 0.002);
    fxTone('triangle', 290, 420, 0.2, 0.13, t + 0.06, 0.05, 0, 1000, 1400, 2.2);
    fxNoise(0.27, 0.25, 'bandpass', 1200, 2350, 3.2, t + 0.24, 0.075, 0.035);
    fxNoise(0.2, 0.12, 'highpass', 2600, 4000, 1.2, t + 0.3, 0.06);
    fxTone('sine', 58, 40, 0.46, 0.21, t + 0.04, 0.11, 0.06);
  }

  // qiao 敲门鬼：急促三下敲木门
  function preQiao(t) {
    fxDoorKnock(t + 0.01, 0.6, 1.0);
    fxDoorKnock(t + 0.125, 0.72, 0.97);
    fxDoorKnock(t + 0.245, 0.88, 0.9);
    fxTone('sine', 55, 42, 0.2, 0.046, t + 0.25, 0.015, 0.02);
  }

  // jing 镜鬼：镜面高频鸣响 + 玻璃细裂 + 一口气
  function preJing(t) {
    fxTone('sine', 3160, 3090, 0.5, 0.083, t + 0.015, 0.06, 0.1);
    fxTone('sine', 4270, 4180, 0.46, 0.068, t + 0.03, 0.08, 0.1);
    fxTone('sine', 5570, 5480, 0.38, 0.048, t + 0.04, 0.09, 0.08);
    fxTone('sine', 6940, 6820, 0.3, 0.03, t + 0.05, 0.1);
    fxTone('triangle', 2680, 2530, 0.34, 0.027, t + 0.02, 0.12, 0.06);
    fxGlassCrack(t + 0.13, 0.63);
    fxGlassCrack(t + 0.25, 0.45);
    fxGlassCrack(t + 0.34, 0.33);
    fxNoise(0.32, 0.105, 'bandpass', 720, 1320, 1.4, t + 0.1, 0.07, 0.04);
    fxNoise(0.2, 0.068, 'highpass', 2800, 4200, 1.0, t + 0.16, 0.05);
    fxTone('sine', 54, 42, 0.45, 0.075, t + 0.03, 0.12);
  }

  // guiying 鬼婴：青黑婴儿的短促咯咯 + 湿冷地面的爬动
  function preGuiying(t) {
    fxGiggle(t + 0.035, 4, 0.083, 780, 0.26);
    fxCry(t + 0.4, 0.12, 560, 880, 520, 0.28, 1120, 9, 22, 0.02);
    fxNoise(0.45, 0.1, 'bandpass', 430, 250, 1.8, t + 0.02, 0.08, 0.04);
    var wt = [0.06, 0.14, 0.23, 0.31, 0.42];
    for (var i = 0; i < wt.length; i++) {
      fxNoise(0.055, 0.085, 'bandpass', 720 - i * 70, 320, 3.2, t + wt[i], 0.008);
    }
    fxTone('sine', 190, 90, 0.09, 0.11, t + 0.08, 0.004);
    fxTone('sine', 150, 70, 0.1, 0.095, t + 0.26, 0.004);
    fxTone('sine', 64, 45, 0.45, 0.09, t + 0.03, 0.1);
  }

  // paijian 拍肩鬼：拍肩的闷响 + 近耳呼气
  function prePaijian(t) {
    fxTone('sine', 84, 47, 0.23, 0.275, t + 0.015, 0.003, 0.01, 360, 120, 0.9);
    fxNoise(0.13, 0.2, 'lowpass', 520, 150, 1.0, t + 0.015, 0.002, 0.01);
    fxNoise(0.085, 0.092, 'bandpass', 850, 380, 1.8, t + 0.02, 0.004);
    fxTone('triangle', 190, 110, 0.08, 0.055, t + 0.02, 0.003);
    fxNoise(0.4, 0.092, 'bandpass', 520, 310, 1.9, t + 0.09, 0.1, 0.05);
    fxNoise(0.32, 0.07, 'bandpass', 1300, 700, 1.5, t + 0.12, 0.09, 0.03);
    fxNoise(0.3, 0.037, 'highpass', 2400, 1300, 1.0, t + 0.16, 0.08);
    fxTone('sine', 58, 44, 0.42, 0.06, t + 0.04, 0.1);
  }

  // jiaoming 鬼叫名：含混低语（无清晰词、只有念名的节奏）+ 耳鸣
  function preJiaoming(t) {
    fxNoise(0.56, 0.085, 'bandpass', 1500, 900, 1.5, t + 0.02, 0.06);
    fxMurmurSyllable(t + 0.015, 0.085, 0.17, 150, 1850);
    fxMurmurSyllable(t + 0.115, 0.07, 0.147, 190, 2150);
    fxMurmurSyllable(t + 0.205, 0.11, 0.2, 140, 1600);
    fxMurmurSyllable(t + 0.335, 0.17, 0.232, 120, 1350);
    fxNoise(0.2, 0.07, 'bandpass', 900, 500, 2.0, t + 0.32, 0.06);
    fxTone('sine', 5300, 5100, 0.26, 0.07, t + 0.32, 0.04, 0.02);
    fxTone('sine', 6500, 6300, 0.2, 0.034, t + 0.36, 0.06);
    fxTone('sine', 58, 44, 0.5, 0.108, t + 0.03, 0.12);
  }

  // kesou 咳嗽鬼：两声干咳
  function preKesou(t) {
    fxCough(t + 0.02, 1.16, 1.0);
    fxCough(t + 0.22, 1.4, 0.9);
    fxNoise(0.42, 0.054, 'bandpass', 800, 550, 1.2, t + 0.04, 0.12);
    fxTone('sine', 58, 44, 0.44, 0.093, t + 0.05, 0.12);
  }

  // guihua 鬼画：油画布摩擦 + 湿颜料滴落 + 低频压迫
  function preGuihua(t) {
    fxNoise(0.36, 0.15, 'bandpass', 310, 720, 1.1, t + 0.01, 0.05, 0.04);
    fxNoise(0.28, 0.098, 'bandpass', 900, 260, 2.0, t + 0.06, 0.06, 0.02);
    fxTone('sawtooth', 88, 142, 0.3, 0.053, t + 0.03, 0.06, 0.02, 420, 780, 2.2);
    fxTone('sine', 820, 230, 0.12, 0.165, t + 0.24, 0.003, 0.008);
    fxNoise(0.03, 0.105, 'bandpass', 1500, 700, 2.2, t + 0.24, 0.0015);
    fxTone('sine', 680, 190, 0.13, 0.128, t + 0.37, 0.003, 0.008);
    fxNoise(0.035, 0.083, 'bandpass', 1300, 600, 2.4, t + 0.37, 0.0015);
    fxTone('sine', 49, 34, 0.52, 0.195, t + 0.02, 0.14, 0.06);
    fxNoise(0.5, 0.12, 'lowpass', 160, 55, 0.9, t + 0.03, 0.12, 0.06);
  }

  // guicha 鬼差：铁链一响 + 纸页翻动
  function preGuicha(t) {
    fxChainTick(t + 0.02, 1.18, 1.0);
    fxChainTick(t + 0.095, 0.9, 1.12);
    fxChainTick(t + 0.155, 0.68, 0.94);
    fxTone('sine', 430, 380, 0.3, 0.1, t + 0.02, 0.006, 0.02);
    fxNoise(0.3, 0.165, 'bandpass', 1500, 2900, 1.2, t + 0.22, 0.05, 0.04);
    fxNoise(0.2, 0.11, 'highpass', 3000, 4200, 1.0, t + 0.3, 0.04);
    fxNoise(0.16, 0.154, 'bandpass', 700, 1500, 1.6, t + 0.34, 0.04);
    fxNoise(0.04, 0.132, 'bandpass', 2400, 1400, 1.8, t + 0.42, 0.003);
    fxTone('sine', 58, 43, 0.46, 0.143, t + 0.06, 0.12);
  }

  // chaidao 柴刀鬼：锈刀拖地尖锐摩擦 + 脚印媒介锁定低沉共鸣 + 举刀破风
  function preChaidao(t) {
    fxNoise(0.42, 0.22, 'bandpass', 1900, 4400, 3.2, t + 0.01, 0.04, 0.08);
    fxNoise(0.34, 0.11, 'highpass', 3400, 5600, 1.2, t + 0.04, 0.04, 0.05);
    fxMetalRing(t + 0.03, [1860, 2640, 3720, 4980], [0.045, 0.036, 0.024, 0.014], [0.36, 0.30, 0.22, 0.16], 4600);
    fxTone('sawtooth', 94, 58, 0.56, 0.12, t + 0.02, 0.06, 0.08, 460, 180, 2.2);
    fxTone('sine', 64, 38, 0.62, 0.19, t + 0.04, 0.08, 0.10);
    fxNoise(0.24, 0.14, 'bandpass', 420, 1100, 1.8, t + 0.30, 0.06, 0.03);
  }

  // -------------------------------------------------------------------------
  // 11 种鬼 · 命中 strike_<kind>（约 0.85 ~ 1.12 秒，比 pre 重、各鬼手段不同）
  // -------------------------------------------------------------------------
  // ying 无头鬼影：颈骨扭断 + 黑影吞没的低频下潜
  function strikeYing(t) {
    fxNoise(0.45, 0.16, 'bandpass', 5200, 700, 1.0, t, 0.06, 0.03);
    fxNoise(0.35, 0.108, 'bandpass', 900, 2400, 1.4, t + 0.03, 0.05);
    fxNoise(0.04, 0.253, 'highpass', 3000, 1400, 0.8, t + 0.05, 0.0012);
    fxNoise(0.06, 0.235, 'bandpass', 1900, 1100, 2.2, t + 0.05, 0.0012);
    fxTone('triangle', 1900, 620, 0.09, 0.155, t + 0.052, 0.0012);
    fxTone('sawtooth', 210, 74, 0.38, 0.085, t + 0.09, 0.02, 0, 1100, 360, 2.2);
    fxNoise(0.32, 0.136, 'bandpass', 1400, 380, 2.4, t + 0.09, 0.02);
    fxNoise(0.022, 0.216, 'bandpass', 2500, 1400, 2.6, t + 0.18, 0.0012);
    fxTone('triangle', 1350, 760, 0.05, 0.104, t + 0.18, 0.0012);
    fxNoise(0.024, 0.188, 'bandpass', 2100, 1300, 2.8, t + 0.31, 0.0012);
    fxTone('sine', 76, 28, 1.0, 0.21, t + 0.06, 0.09, 0.12);
    fxTone('sine', 54, 24, 0.98, 0.076, t + 0.1, 0.16, 0.15);
    fxNoise(0.95, 0.162, 'lowpass', 300, 48, 0.9, t + 0.08, 0.08, 0.14);
    fxNoise(0.92, 0.06, 'bandpass', 180, 60, 1.3, t + 0.12, 0.18, 0.1);
    fxTone('triangle', 120, 44, 0.9, 0.104, t + 0.08, 0.06, 0.1, 480, 90, 1.0);
  }

  // ku 哭坟鬼：哭声炸开 + 抽噎回响 + 耳鸣
  function strikeKu(t) {
    fxCry(t + 0.015, 0.58, 320, 930, 390, 0.19, 860, 6.2, 14, 0.035);
    fxCry(t + 0.065, 0.56, 255, 770, 350, 0.105, 980, 5.7, 11, 0.05);
    fxNoise(0.42, 0.09, 'bandpass', 1100, 2300, 1.1, t + 0.02, 0.04, 0.05);
    fxNoise(0.3, 0.055, 'lowpass', 620, 240, 0.9, t + 0.03, 0.05);
    fxCry(t + 0.4, 0.42, 470, 760, 300, 0.088, 800, 6.8, 12, 0.045);
    fxCry(t + 0.55, 0.28, 320, 520, 250, 0.044, 700, 5.5, 8, 0.04);
    fxCry(t + 0.64, 0.36, 690, 880, 340, 0.048, 900, 6.0, 10, 0.06);
    fxTone('sine', 4700, 4450, 0.9, 0.04, t + 0.06, 0.05, 0.2);
    fxTone('sine', 6100, 5900, 0.8, 0.02, t + 0.1, 0.08, 0.14);
    fxTone('sine', 4700, 4680, 0.85, 0.018, t + 0.14, 0.15);
    fxTone('sine', 72, 34, 0.75, 0.165, t + 0.03, 0.04, 0.08);
    fxNoise(0.7, 0.08, 'lowpass', 250, 60, 0.9, t + 0.03, 0.06, 0.1);
  }

  // sheng 鬼绳：绳勒紧 + 窒息抽气
  function strikeSheng(t) {
    fxTone('sawtooth', 130, 260, 0.5, 0.056, t + 0.01, 0.03, 0.08, 800, 1500, 3.0);
    fxNoise(0.5, 0.112, 'bandpass', 330, 900, 5.0, t + 0.01, 0.02, 0.08);
    fxNoise(0.06, 0.11, 'bandpass', 1200, 2100, 3.4, t + 0.08, 0.002);
    fxNoise(0.07, 0.125, 'bandpass', 1400, 2300, 3.4, t + 0.19, 0.002);
    fxTone('triangle', 300, 470, 0.3, 0.047, t + 0.02, 0.04, 0.02, 1100, 1700, 2.0);
    fxCry(t + 0.12, 0.24, 190, 150, 90, 0.22, 600, 4.8, 6, 0.03);
    fxNoise(0.22, 0.086, 'bandpass', 950, 1500, 2.2, t + 0.18, 0.035, 0.03);
    fxNoise(0.3, 0.1, 'bandpass', 1600, 650, 3.0, t + 0.46, 0.02, 0.03);
    fxTone('sine', 66, 34, 0.95, 0.18, t + 0.04, 0.08, 0.1);
    fxTone('sine', 49, 30, 0.92, 0.07, t + 0.1, 0.14, 0.12);
    fxNoise(0.9, 0.086, 'lowpass', 260, 70, 0.9, t + 0.06, 0.08, 0.12);
    fxTone('triangle', 110, 42, 0.85, 0.078, t + 0.05, 0.06, 0.08, 420, 90, 1.0);
  }

  // qiao 敲门鬼：门板猛撞 + 门框木屑震响
  function strikeQiao(t) {
    fxNoise(0.28, 0.055, 'bandpass', 320, 900, 2.4, t, 0.08);
    fxDoorKnock(t + 0.035, 1.08, 0.83);
    fxDoorKnock(t + 0.115, 0.44, 0.72);
    fxDoorKnock(t + 0.185, 0.32, 0.9);
    fxTone('sine', 58, 30, 0.9, 0.08, t + 0.04, 0.01, 0.08);
    fxTone('sine', 42, 26, 0.92, 0.04, t + 0.06, 0.04, 0.1);
    fxNoise(0.6, 0.09, 'lowpass', 500, 90, 0.9, t + 0.04, 0.008, 0.06);
    fxNoise(0.3, 0.09, 'bandpass', 1400, 500, 1.5, t + 0.06, 0.01);
    fxNoise(0.18, 0.05, 'highpass', 2500, 1200, 0.8, t + 0.075, 0.005);
    fxTone('triangle', 190, 74, 0.5, 0.06, t + 0.07, 0.01, 0.05, 900, 200, 1.0);
  }

  // jing 镜鬼：玻璃碎裂 + 镜像回响
  function strikeJing(t) {
    fxGlassBurst(t + 0.015, 0.8);
    fxGlassBurst(t + 0.19, 0.34);
    fxGlassBurst(t + 0.34, 0.235);
    fxNoise(0.65, 0.069, 'bandpass', 6200, 1100, 1.1, t + 0.03, 0.02, 0.12);
    fxNoise(0.8, 0.05, 'highpass', 3600, 1800, 0.8, t + 0.22, 0.12, 0.12);
    fxTone('sine', 5200, 3500, 0.55, 0.029, t + 0.22, 0.08, 0.1);
    fxTone('sine', 4100, 2700, 0.7, 0.024, t + 0.34, 0.12, 0.12);
    fxTone('sine', 680, 1450, 0.5, 0.037, t + 0.16, 0.06, 0.08);
    fxTone('sine', 92, 38, 0.55, 0.175, t + 0.02, 0.01, 0.04);
    fxNoise(0.45, 0.1, 'lowpass', 360, 80, 0.9, t + 0.02, 0.01, 0.05);
  }

  // guiying 鬼婴：婴儿尖笑 + 抓咬撕扯
  function strikeGuiying(t) {
    fxCry(t + 0.02, 0.42, 520, 1280, 740, 0.41, 1250, 8.8, 38, 0.025);
    fxTone('triangle', 1320, 1820, 0.26, 0.06, t + 0.05, 0.02, 0.05);
    fxNoise(0.3, 0.075, 'bandpass', 2500, 3900, 1.6, t + 0.03, 0.02, 0.03);
    fxGiggle(t + 0.28, 5, 0.072, 900, 0.15);
    fxNoise(0.3, 0.13, 'bandpass', 1900, 480, 2.1, t + 0.22, 0.015, 0.03);
    fxNoise(0.16, 0.085, 'bandpass', 3100, 1100, 2.6, t + 0.31, 0.008);
    fxNoise(0.045, 0.18, 'lowpass', 900, 260, 1.1, t + 0.36, 0.002);
    fxTone('sine', 92, 46, 0.28, 0.2, t + 0.35, 0.004, 0.02);
    fxNoise(0.2, 0.075, 'lowpass', 420, 100, 0.9, t + 0.36, 0.004);
    for (var i = 0; i < 4; i++) {
      fxNoise(0.012, 0.05, 'bandpass', 4200, 3200, 3.0, t + 0.3 + i * 0.035, 0.001);
    }
    fxTone('sine', 68, 36, 0.8, 0.13, t + 0.05, 0.08, 0.08);
  }

  // paijian 拍肩鬼：肩颈重拍 + 颈椎扭响
  function strikePaijian(t) {
    fxTone('sine', 90, 40, 0.34, 0.32, t + 0.015, 0.004, 0.015, 380, 110, 0.9);
    fxNoise(0.18, 0.275, 'lowpass', 560, 120, 1.0, t + 0.015, 0.002, 0.012);
    fxNoise(0.1, 0.15, 'bandpass', 750, 300, 1.8, t + 0.02, 0.004);
    fxTone('triangle', 200, 100, 0.1, 0.08, t + 0.02, 0.003);
    fxNoise(0.03, 0.21, 'bandpass', 2400, 1500, 2.8, t + 0.075, 0.0012);
    fxTone('triangle', 1320, 660, 0.07, 0.105, t + 0.076, 0.0012);
    fxTone('sawtooth', 190, 66, 0.48, 0.085, t + 0.12, 0.025, 0, 1200, 340, 2.4);
    fxNoise(0.45, 0.15, 'bandpass', 1500, 420, 2.6, t + 0.12, 0.025);
    fxNoise(0.025, 0.14, 'bandpass', 2300, 1400, 2.8, t + 0.29, 0.0012);
    fxTone('sine', 68, 33, 0.85, 0.19, t + 0.08, 0.07, 0.1);
    fxTone('sine', 49, 30, 0.88, 0.075, t + 0.13, 0.12, 0.1);
    fxNoise(0.85, 0.08, 'lowpass', 280, 70, 0.9, t + 0.1, 0.08, 0.12);
    fxTone('sine', 3900, 3600, 0.55, 0.018, t + 0.1, 0.1);
  }

  // jiaoming 鬼叫名：回声扭曲的念名低语 + 尖锐耳鸣
  function strikeJiaoming(t) {
    fxNoise(0.6, 0.095, 'bandpass', 1600, 700, 1.4, t, 0.04);
    fxMurmurSyllable(t + 0.015, 0.12, 0.228, 160, 1750);
    fxMurmurSyllable(t + 0.125, 0.09, 0.247, 200, 2000);
    fxMurmurSyllable(t + 0.215, 0.15, 0.276, 140, 1500);
    fxMurmurSyllable(t + 0.36, 0.22, 0.257, 105, 980);
    fxMurmurSyllable(t + 0.54, 0.24, 0.18, 85, 760);
    fxMurmurSyllable(t + 0.66, 0.22, 0.133, 78, 640);
    fxTone('sawtooth', 130, 58, 0.68, 0.138, t + 0.32, 0.08, 0.08, 720, 260, 3.0);
    fxTone('sine', 5600, 5200, 0.9, 0.08, t + 0.22, 0.03, 0.22);
    fxTone('sine', 6840, 6420, 0.8, 0.038, t + 0.27, 0.05, 0.18);
    fxTone('sine', 5600, 5560, 0.8, 0.03, t + 0.33, 0.15);
    fxTone('sine', 72, 32, 0.85, 0.25, t + 0.03, 0.04, 0.1);
    fxNoise(0.9, 0.135, 'lowpass', 280, 60, 0.9, t + 0.04, 0.05, 0.12);
    fxNoise(0.34, 0.12, 'bandpass', 3600, 900, 1.4, t + 0.22, 0.12);
    fxNoise(0.12, 0.115, 'bandpass', 950, 1600, 2.2, t + 0.47, 0.02);
  }

  // kesou 咳嗽鬼：咳嗽喷发 + 一只冷手抓上来
  function strikeKesou(t) {
    fxCough(t + 0.01, 1.4, 0.95);
    fxCough(t + 0.14, 1.6, 1.05);
    fxCough(t + 0.29, 1.8, 0.9);
    fxNoise(0.7, 0.11, 'bandpass', 1400, 420, 1.2, t + 0.02, 0.02);
    fxTone('sine', 95, 45, 0.28, 0.29, t + 0.46, 0.003, 0.012);
    fxNoise(0.16, 0.24, 'lowpass', 600, 150, 1.0, t + 0.46, 0.002);
    fxNoise(0.3, 0.15, 'bandpass', 1600, 420, 2.4, t + 0.48, 0.012, 0.03);
    fxNoise(0.2, 0.11, 'bandpass', 2600, 700, 2.8, t + 0.56, 0.02);
    var gt = [0.5, 0.54, 0.59, 0.65, 0.72];
    for (var i = 0; i < gt.length; i++) {
      fxNoise(0.03, 0.1, 'bandpass', 3400, 1900, 3.0, t + gt[i], 0.0015);
    }
    fxTone('sawtooth', 220, 80, 0.3, 0.095, t + 0.44, 0.03, 0.03, 700, 280, 2.6);
    fxTone('sine', 60, 38, 0.62, 0.15, t + 0.42, 0.08, 0.08);
    fxNoise(0.58, 0.08, 'lowpass', 300, 70, 0.9, t + 0.42, 0.08, 0.1);
  }

  // guihua 鬼画：湿颜料泼溅 + 低沉的轰隆
  function strikeGuihua(t) {
    fxNoise(0.06, 0.35, 'lowpass', 1100, 320, 1.1, t + 0.01, 0.003);
    fxNoise(0.42, 0.38, 'bandpass', 1500, 280, 1.2, t + 0.02, 0.008, 0.03);
    fxNoise(0.36, 0.24, 'bandpass', 3200, 900, 1.9, t + 0.04, 0.02, 0.02);
    var pp = [0.03, 0.09, 0.15, 0.22, 0.3, 0.4];
    for (var i = 0; i < pp.length; i++) {
      fxTone('sine', 700 - i * 55, 150, 0.14, 0.17, t + pp[i], 0.003, 0.006);
      fxNoise(0.04, 0.12, 'bandpass', 1300, 500, 2.5, t + pp[i], 0.0015);
    }
    fxTone('sine', 66, 30, 1.08, 0.215, t + 0.03, 0.07, 0.12);
    fxTone('sine', 46, 26, 1.02, 0.075, t + 0.1, 0.14, 0.14);
    fxTone('sawtooth', 52, 34, 1.0, 0.08, t + 0.04, 0.08, 0.12, 150, 70, 1.6);
    fxNoise(1.0, 0.11, 'lowpass', 240, 50, 0.9, t + 0.04, 0.08, 0.16);
    fxNoise(0.55, 0.06, 'bandpass', 420, 1100, 2.0, t + 0.38, 0.18, 0.05);
  }

  // guicha 鬼差：铁链抽击 + 沉闷“落印”
  function strikeGuicha(t) {
    var ct = [0.01, 0.055, 0.1, 0.14, 0.18, 0.215];
    for (var i = 0; i < ct.length; i++) {
      fxChainTick(t + ct[i], 0.43 + 0.067 * i, 0.9 + 0.035 * i);
    }
    fxNoise(0.16, 0.15, 'bandpass', 2600, 5200, 1.1, t + 0.1, 0.05);
    fxNoise(0.035, 0.25, 'highpass', 4800, 2400, 0.8, t + 0.225, 0.001);
    fxNoise(0.06, 0.18, 'bandpass', 3100, 1700, 2.0, t + 0.225, 0.001);
    fxTone('sine', 2100, 900, 0.08, 0.065, t + 0.228, 0.001);
    fxTone('sine', 82, 34, 0.5, 0.275, t + 0.3, 0.004, 0.02, 260, 80, 1.0);
    fxTone('sine', 54, 28, 0.82, 0.092, t + 0.31, 0.03, 0.1);
    fxNoise(0.22, 0.24, 'lowpass', 620, 120, 1.1, t + 0.3, 0.003, 0.02);
    fxNoise(0.78, 0.088, 'lowpass', 260, 55, 0.9, t + 0.31, 0.03, 0.14);
    fxTone('triangle', 150, 48, 0.6, 0.054, t + 0.31, 0.006, 0.06, 600, 130, 1.0);
    fxChainTick(t + 0.42, 0.26, 0.86);
    fxChainTick(t + 0.57, 0.22, 0.94);
    fxChainTick(t + 0.72, 0.165, 1.03);
    fxChainTick(t + 0.86, 0.12, 0.9);
    fxNoise(0.35, 0.045, 'bandpass', 1900, 900, 1.4, t + 0.48, 0.12);
  }

  // chaidao 柴刀鬼：沉重锈刀隔空劈断媒介（锋刃破风 + 金属斩入 + 剧烈灵异震荡）
  function strikeChaidao(t) {
    fxNoise(0.18, 0.28, 'bandpass', 360, 1650, 1.4, t, 0.025, 0.03);
    fxNoise(0.045, 0.34, 'highpass', 3200, 1400, 0.8, t + 0.05, 0.001);
    fxNoise(0.09, 0.28, 'bandpass', 2400, 820, 2.0, t + 0.05, 0.0015);
    fxMetalRing(t + 0.052, [1420, 2260, 3440, 4820], [0.08, 0.06, 0.04, 0.022], [0.42, 0.34, 0.24, 0.16], 4800);
    fxTone('sawtooth', 175, 42, 0.72, 0.16, t + 0.05, 0.008, 0.05, 920, 160, 1.8);
    fxTone('sine', 84, 24, 0.98, 0.34, t + 0.05, 0.006, 0.10);
    fxNoise(0.75, 0.18, 'lowpass', 480, 68, 0.9, t + 0.06, 0.01, 0.10);
    fxTone('sine', 4900, 4420, 0.82, 0.036, t + 0.12, 0.04, 0.18);
  }

  // -------------------------------------------------------------------------
  // 柴刀（v4.1）：出鞘 / 空挥 / 砍入媒介 / 重反噬
  // 全部现场合成，经 clockOut() = outNode || master 出声，playAt 声像/音量照常生效。
  // -------------------------------------------------------------------------
  // 出鞘/握紧：一记握刀的闷响 + 刀身拖出刀鞘的金属摩擦 + 薄刀身余振 + 归位的轻“嗒”
  function knifeDraw(t) {
    fxTone('sine', 96, 54, 0.16, 0.24, t + 0.005, 0.004, 0.02, 320, 110, 0.9);
    fxNoise(0.11, 0.16, 'lowpass', 480, 160, 1.0, t + 0.006, 0.003, 0.01);
    fxNoise(0.07, 0.07, 'bandpass', 850, 420, 1.8, t + 0.012, 0.004);
    fxNoise(0.3, 0.2, 'bandpass', 1700, 4300, 2.4, t + 0.035, 0.045, 0.05);
    fxNoise(0.21, 0.09, 'highpass', 3200, 5200, 1.0, t + 0.06, 0.04, 0.03);
    fxNoise(0.26, 0.1, 'bandpass', 900, 2600, 3.2, t + 0.03, 0.06, 0.03);
    fxMetalRing(t + 0.07, [2380, 3160, 4270, 5680], [0.04, 0.032, 0.022, 0.013], [0.24, 0.2, 0.15, 0.11], 4800);
    fxNoise(0.035, 0.1, 'bandpass', 2600, 1800, 2.2, t + 0.27, 0.0015);
    fxTone('triangle', 980, 620, 0.06, 0.06, t + 0.272, 0.0015);
    fxTone('sine', 135, 86, 0.11, 0.12, t + 0.272, 0.003, 0.01, 360, 140, 1.0);
    fxNoise(0.17, 0.09, 'lowpass', 620, 220, 1.0, t + 0.274, 0.002);
    fxTone('triangle', 610, 540, 0.2, 0.022, t + 0.29, 0.02, 0.02);
    fxNoise(0.18, 0.035, 'bandpass', 1400, 700, 2.2, t + 0.3, 0.03);
  }

  // 空挥：短促低频破风 whoosh（滤波最高只到 1kHz 左右，不刺耳）
  function knifeSwing(t) {
    fxNoise(0.38, 0.34, 'bandpass', 210, 760, 1.3, t + 0.01, 0.085, 0.07);
    fxNoise(0.37, 0.22, 'lowpass', 540, 150, 0.9, t + 0.015, 0.08, 0.07);
    fxNoise(0.31, 0.085, 'bandpass', 900, 420, 1.8, t + 0.075, 0.06, 0.03);
    fxTone('sine', 95, 42, 0.33, 0.2, t + 0.015, 0.085, 0.06);
    fxTone('triangle', 150, 70, 0.29, 0.08, t + 0.03, 0.07, 0.04, 400, 140, 1.2);
    fxNoise(0.26, 0.06, 'bandpass', 320, 180, 1.4, t + 0.2, 0.055, 0.05);
  }

  // 砍进鬼的媒介：湿冷金属切入 + 低沉撕裂 + 短促尖啸尾
  function knifeCut(t) {
    fxNoise(0.035, 0.255, 'highpass', 3000, 1400, 0.8, t + 0.008, 0.0012);
    fxNoise(0.07, 0.235, 'bandpass', 2600, 950, 2.0, t + 0.008, 0.0015);
    fxTone('triangle', 2500, 820, 0.08, 0.098, t + 0.01, 0.0012);
    fxNoise(0.15, 0.182, 'bandpass', 1100, 360, 2.2, t + 0.02, 0.003, 0.025);
    fxTone('sine', 300, 86, 0.13, 0.14, t + 0.02, 0.003, 0.006);
    fxNoise(0.05, 0.098, 'bandpass', 1800, 700, 2.8, t + 0.045, 0.002);
    fxNoise(0.68, 0.26, 'lowpass', 620, 110, 1.0, t + 0.02, 0.008, 0.03);
    fxTone('sawtooth', 150, 46, 0.6, 0.098, t + 0.025, 0.012, 0.03, 620, 150, 1.2);
    fxTone('sine', 76, 30, 0.78, 0.23, t + 0.03, 0.015, 0.06);
    fxNoise(0.76, 0.14, 'lowpass', 200, 52, 0.9, t + 0.05, 0.02, 0.08);
    fxCry(t + 0.21, 0.46, 700, 1600, 860, 0.19, 1450, 9.5, 32, 0.03);
    fxNoise(0.36, 0.09, 'bandpass', 3600, 1500, 1.6, t + 0.22, 0.03);
    fxTone('sine', 4200, 2800, 0.38, 0.028, t + 0.24, 0.04);
    fxTone('triangle', 1900, 700, 0.1, 0.066, t + 0.012, 0.0015);
  }

  // 重反噬：胸口重击 + 第二下心跳 + 骤降的低频 + 耳鸣
  function knifeBacklash(t) {
    fxTone('sine', 92, 34, 0.44, 0.3, t + 0.01, 0.004, 0.03, 380, 95, 0.9);
    fxNoise(0.2, 0.2, 'lowpass', 520, 100, 1.0, t + 0.012, 0.003, 0.015);
    fxTone('triangle', 170, 62, 0.22, 0.08, t + 0.02, 0.006, 0.03, 600, 160, 1.1);
    fxNoise(0.1, 0.09, 'bandpass', 760, 260, 1.8, t + 0.016, 0.004);
    fxTone('sine', 72, 24, 0.92, 0.19, t + 0.05, 0.03, 0.1);
    fxTone('sawtooth', 64, 26, 0.86, 0.07, t + 0.06, 0.05, 0.08, 180, 60, 1.4);
    fxNoise(0.92, 0.105, 'lowpass', 260, 45, 0.9, t + 0.08, 0.04, 0.12);
    fxTone('sine', 58, 38, 0.26, 0.17, t + 0.33, 0.02, 0.03, 300, 90, 0.9);
    fxNoise(0.15, 0.075, 'lowpass', 400, 110, 1.0, t + 0.33, 0.01);
    fxTone('sine', 58, 36, 0.28, 0.13, t + 0.58, 0.02, 0.03, 300, 90, 0.9);
    fxNoise(0.17, 0.06, 'lowpass', 380, 100, 1.0, t + 0.58, 0.012);
    fxTone('sine', 50, 28, 0.9, 0.1, t + 0.14, 0.1, 0.14);
    fxNoise(0.9, 0.075, 'lowpass', 200, 42, 0.9, t + 0.12, 0.12, 0.15);
    fxTone('sine', 5200, 4800, 0.95, 0.042, t + 0.06, 0.04, 0.18);
    fxTone('sine', 6480, 6120, 0.78, 0.02, t + 0.12, 0.08, 0.1);
    fxTone('sine', 5200, 5160, 0.85, 0.016, t + 0.14, 0.12);
    fxNoise(0.3, 0.065, 'bandpass', 1800, 420, 1.6, t + 0.02, 0.02, 0.03);
    fxTone('triangle', 900, 260, 0.26, 0.04, t + 0.02, 0.004, 0.02, 1800, 400, 1.0);
  }

  // -------------------------------------------------------------------------
  // 环境随机单次声（短、克制，约 1 ~ 1.8 秒；经 play() 调用，同样受 playAt 声像影响）
  // -------------------------------------------------------------------------
  // 远处管道金属一响：闷敲 + 一串非谐余振 + 被距离吃掉高频的回声
  function ambPipe(t) {
    fxNoise(0.12, 0.09, 'bandpass', 820, 480, 2.2, t + 0.01, 0.004);
    fxTone('triangle', 172, 112, 0.35, 0.085, t + 0.01, 0.004, 0.03, 700, 300, 0.9);
    var fs = [236, 389, 562, 817, 1180, 1603, 2154];
    var am = [0.07, 0.06, 0.05, 0.04, 0.028, 0.018, 0.011];
    var du = [1.35, 1.2, 1.02, 0.86, 0.68, 0.52, 0.38];
    fxMetalRing(t + 0.012, fs, am, du, 1500);
    fxNoise(0.55, 0.04, 'bandpass', 1400, 500, 3.0, t + 0.02, 0.02);
    var et = t + 0.3;
    for (var i = 0; i < 5; i++) {
      fxTone('sine', fs[i] * 0.995, fs[i] * 0.99, du[i] * 0.55, am[i] * 0.32,
        et + i * 0.008, 0.012, 0, 1000, 0, 0.7);
    }
    fxNoise(0.5, 0.03, 'lowpass', 700, 260, 0.8, et + 0.02, 0.03);
  }

  // 一滴水落铁皮的回声：主滴 + 小回弹 + 渐远的三次回声 + 铁皮低鸣
  function ambDrip(t) {
    fxTone('sine', 1650, 520, 0.13, 0.16, t + 0.01, 0.002, 0.006);
    fxNoise(0.022, 0.085, 'bandpass', 2800, 1600, 2.6, t + 0.01, 0.001);
    fxTone('sine', 371, 342, 0.55, 0.045, t + 0.012, 0.003, 0.02);
    fxTone('sine', 742, 694, 0.4, 0.03, t + 0.012, 0.003, 0.02);
    fxTone('triangle', 2480, 2380, 0.16, 0.028, t + 0.012, 0.002);
    fxTone('sine', 1980, 880, 0.07, 0.055, t + 0.085, 0.002, 0.005);
    fxTone('sine', 1320, 560, 0.13, 0.045, t + 0.22, 0.004, 0.006, 2200, 900, 0.8);
    fxTone('sine', 371, 342, 0.4, 0.02, t + 0.23, 0.008);
    fxTone('sine', 1120, 520, 0.13, 0.022, t + 0.42, 0.008, 0.006, 1600, 700, 0.8);
    fxTone('sine', 980, 470, 0.15, 0.01, t + 0.68, 0.012, 0.006, 1400, 600, 0.8);
    fxNoise(0.4, 0.018, 'bandpass', 1200, 600, 2.0, t + 0.2, 0.03);
    fxTone('sine', 58, 44, 0.4, 0.04, t + 0.03, 0.08);
  }

  // 日光灯镇流器嗡嗡一闪：接触不良的几次闪烁 + 一段持续嗡鸣 + 灯管细鸣
  function ambBuzz(t) {
    var starts = [0.01, 0.09, 0.18, 0.29, 0.385, 0.45];
    var durs = [0.06, 0.07, 0.065, 0.07, 0.06, 0.42];
    for (var i = 0; i < starts.length; i++) {
      var at = t + starts[i], d = durs[i];
    var v = i === starts.length - 1 ? 0.8 : 0.6 + 0.08 * (i % 3);
      fxTone('sawtooth', 100, 98.5, d, 0.09 * v, at, 0.004, Math.max(0, d - 0.02), 1400, 950, 1.4);
      fxTone('square', 50, 49.3, d, 0.045 * v, at, 0.005, Math.max(0, d - 0.02), 500, 350, 1.0);
      fxTone('sine', 200, 198, d, 0.033 * v, at, 0.004);
      fxNoise(d, 0.068 * v, 'bandpass', 2300, 1700, 2.0, at, 0.004, Math.max(0, d - 0.02));
    }
    fxNoise(0.018, 0.135, 'bandpass', 3600, 2600, 2.5, t + 0.048, 0.001);
    fxNoise(0.014, 0.105, 'bandpass', 3000, 2400, 2.5, t + 0.245, 0.001);
    fxTone('sine', 2980, 2960, 0.5, 0.018, t + 0.48, 0.06);
  }

  // 老厂房梁木/铁皮低哑一响：几段被重量挤出来的吱哑 + 铁皮轻颤
  function ambCreak(t) {
    fxNoise(0.5, 0.126, 'bandpass', 360, 200, 3.4, t + 0.02, 0.08, 0.1);
    fxTone('sawtooth', 82, 58, 0.55, 0.098, t + 0.03, 0.1, 0.08, 440, 260, 2.2);
    fxTone('sawtooth', 64, 47, 0.5, 0.077, t + 0.21, 0.09, 0.12, 360, 210, 2.4);
    fxNoise(0.34, 0.098, 'bandpass', 470, 280, 4.0, t + 0.28, 0.08, 0.07);
    fxTone('triangle', 148, 112, 0.6, 0.07, t + 0.04, 0.08, 0.08, 520, 240, 1.4);
    fxTone('sine', 690, 610, 0.45, 0.035, t + 0.35, 0.08);
    fxNoise(0.28, 0.049, 'bandpass', 1800, 900, 2.4, t + 0.45, 0.08);
    fxTone('sine', 54, 39, 0.9, 0.098, t + 0.08, 0.22, 0.08);
  }

  // 很远处的旧广播：电流底噪、调谐啸叫、断续载波与爆裂 —— 没有人声、没有词句
  function ambRadio(t) {
    fxNoise(1.7, 0.075, 'bandpass', 1700, 1100, 1.6, t + 0.04, 0.12, 0.15);
    fxNoise(0.5, 0.098, 'bandpass', 2400, 1700, 1.1, t + 0.2, 0.05, 0.08);
    fxNoise(0.42, 0.105, 'bandpass', 1300, 1900, 1.3, t + 0.82, 0.06, 0.08);
    fxNoise(0.3, 0.075, 'bandpass', 900, 1400, 2.0, t + 1.3, 0.07, 0.05);
    fxTone('sine', 1480, 2240, 0.35, 0.045, t + 0.17, 0.08, 0.04);
    fxTone('sine', 2540, 1760, 0.32, 0.036, t + 0.72, 0.06, 0.04);
    fxTone('triangle', 720, 1080, 0.3, 0.03, t + 1.1, 0.08);
    fxTone('sine', 100, 99, 1.65, 0.042, t + 0.05, 0.15, 0.2);
    fxTone('sawtooth', 50, 49.5, 1.6, 0.027, t + 0.05, 0.15, 0.2, 300, 220, 1.0);
    var ct = [0.11, 0.37, 0.63, 0.69, 1.08, 1.43, 1.55];
    for (var i = 0; i < ct.length; i++) {
      fxNoise(0.014, 0.105, 'highpass', 2600, 2000, 0.9, t + ct[i], 0.0012);
    }
    fxNoise(1.7, 0.068, 'lowpass', 260, 160, 1.0, t + 0.08, 0.2);
  }

  // =========================================================================
  // 环境天气层（与 setAmbience 并行叠加，不覆盖 day/night/other）
  // setWeather('normal'|'power'|'rain'|'fog'|'help')，四层共用 master 前的
  // weatherBus；每层一个增益节点，切换时 linearRamp 1.0s 渐入渐出，不截断别的声。
  // 全部节点在 init 时一次性建好并常驻（未选中的层增益为 0），不使用计时器，
  // 离线渲染与真实播放都能确定地听到；init 前调用 setWeather 会先记下，init 后应用。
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

  function wOsc(type, freq, gainVal, dest) {
    var o = ctx.createOscillator();
    o.type = type; o.frequency.value = freq;
    var g = ctx.createGain(); g.gain.value = gainVal;
    o.connect(g); g.connect(dest);
    o.start(0);
    return g;
  }

  function wNoiseBed(type, freq, q, gainVal, dest) {
    var nz = ctx.createBufferSource();
    nz.buffer = noiseBuf; nz.loop = true;
    var f = ctx.createBiquadFilter();
    f.type = type; f.frequency.value = freq; f.Q.value = q;
    var g = ctx.createGain(); g.gain.value = gainVal;
    nz.connect(f); f.connect(g); g.connect(dest);
    nz.start(0, Math.random() * 1.7);
    return { src: nz, filter: f, gain: g };
  }

  // 屋檐滴水循环：4.4s 里七滴错落的“嗒”，每滴是一小段下潜正弦 + 一点水花 click。
  function makeDripBuffer() {
    var sr = ctx.sampleRate, seconds = 4.4;
    var len = Math.floor(sr * seconds);
    var buf = ctx.createBuffer(1, len, sr);
    var d = buf.getChannelData(0);
    var evs = [
      [0.32, 1760, 0.055, 0.19], [0.93, 1290, 0.038, 0.22], [1.51, 2200, 0.046, 0.14],
      [2.06, 1580, 0.06, 0.2], [2.79, 2470, 0.032, 0.12], [3.24, 1390, 0.046, 0.24],
      [3.85, 1930, 0.04, 0.16]
    ];
    for (var e = 0; e < evs.length; e++) {
      var at = evs[e][0], f0 = evs[e][1], amp = evs[e][2], dur = evs[e][3];
      var start = Math.floor(at * sr), n = Math.floor(dur * sr), ph = 0;
      for (var i = 0; i < n && start + i < len; i++) {
        var tt = i / sr, u = tt / dur;
        var f = f0 * Math.pow(0.5, Math.min(1, u * 1.8));
        ph += 2 * Math.PI * f / sr;
        var env = Math.exp(-tt / (dur * 0.24)) * Math.min(1, tt / 0.0018);
        d[start + i] += amp * env * Math.sin(ph);
      }
      for (var c = 0; c < Math.min(Math.floor(0.012 * sr), len - start); c++) {
        d[start + c] += amp * 0.55 * (Math.random() * 2 - 1) * Math.exp(-c / (0.0022 * sr));
      }
    }
    return buf;
  }

  // 远处的人声气声循环：6.6s 里三次很轻的呼气（气声 + 一点点浊音低谷），
  // 另有一记极轻的手电开关“嗒”；含糊、不构成字词。
  function makeBreathBuffer() {
    var sr = ctx.sampleRate, seconds = 6.6;
    var len = Math.floor(sr * seconds);
    var buf = ctx.createBuffer(1, len, sr);
    var d = buf.getChannelData(0);
    var evs = [
      [0.55, 1.25, 0.72, 172], [2.55, 1.05, 0.58, 158], [4.3, 1.45, 0.68, 146]
    ];
    for (var e = 0; e < evs.length; e++) {
      var at = evs[e][0], dur = evs[e][1], amp = evs[e][2], f0 = evs[e][3];
      var start = Math.floor(at * sr), n = Math.floor(dur * sr), ph = 0;
      for (var i = 0; i < n && start + i < len; i++) {
        var tt = i / sr, u = tt / dur;
        var env = Math.pow(Math.sin(Math.PI * Math.pow(u, 0.72)), 1.25);
        env *= 0.82 + 0.18 * Math.sin(2 * Math.PI * 2.1 * tt + e * 1.3);
        ph += 2 * Math.PI * (f0 * (1 - 0.16 * u)) / sr;
        var vo = 0.13 * Math.sin(ph) * Math.sin(Math.PI * Math.min(1, u * 1.2));
        d[start + i] += ((Math.random() * 2 - 1) * amp + vo * amp) * env;
      }
      if (e === 0) {
        // 手电开关极轻的一下“嗒”
        var cs = Math.max(0, start - Math.floor(0.012 * sr));
        for (var c = 0; c < Math.floor(0.012 * sr) && cs + c < len; c++) {
          d[cs + c] += 0.16 * (Math.random() * 2 - 1) * Math.exp(-c / (0.0016 * sr));
        }
      }
    }
    return buf;
  }

  // 一次性把四层天气节点建好。各层内部电平压得很低，只做底噪；层增益由 applyWeather 控制。
  function startWeather() {
    weatherLayers = {};
    weatherBus = ctx.createGain();
    weatherBus.gain.value = 1;
    weatherBus.connect(master);

    // --- rain：细密雨声 + 屋檐滴水（filtered noise 为主） ---
    var rain = ctx.createGain(); rain.gain.value = 0; rain.connect(weatherBus); weatherLayers.rain = rain;
    var rainMix = ctx.createGain(); rainMix.gain.value = 0.9; rainMix.connect(rain);
    wLfo(0.067, 0.09, rainMix.gain);
    wNoiseBed('highpass', 2900, 0.55, 0.03, rainMix);
    wNoiseBed('bandpass', 1050, 0.6, 0.062, rainMix);
    wNoiseBed('lowpass', 360, 0.75, 0.05, rainMix);
    wNoiseBed('bandpass', 4500, 1.5, 0.018, rainMix);
    var dripSrc = ctx.createBufferSource();
    dripSrc.buffer = makeDripBuffer(); dripSrc.loop = true;
    var dripG = ctx.createGain(); dripG.gain.value = 0.72;
    dripSrc.connect(dripG); dripG.connect(rainMix); dripSrc.start(0);

    // --- power：断电后的低电流嗡 + 偶尔机械低鸣（缓慢起伏，不用计时器） ---
    var power = ctx.createGain(); power.gain.value = 0; power.connect(weatherBus); weatherLayers.power = power;
    wNoiseBed('lowpass', 95, 0.75, 0.085, power);
    wNoiseBed('bandpass', 1320, 2.2, 0.022, power);
    var h50 = wOsc('sine', 50, 0.032, power);
    wLfo(0.19, 0.004, h50.gain);
    wOsc('triangle', 100, 0.008, power);
    wOsc('sine', 150, 0.0025, power);
    var moanLp = ctx.createBiquadFilter();
    moanLp.type = 'lowpass'; moanLp.frequency.value = 115; moanLp.Q.value = 2.6;
    var moanVca = ctx.createGain(); moanVca.gain.value = 0.42;
    var moanLevel = ctx.createGain(); moanLevel.gain.value = 0.1;
    moanLp.connect(moanVca); moanVca.connect(moanLevel); moanLevel.connect(power);
    var m1 = ctx.createOscillator(); m1.type = 'sawtooth'; m1.frequency.value = 41.3;
    var m1g = ctx.createGain(); m1g.gain.value = 0.28; m1.connect(m1g); m1g.connect(moanLp); m1.start(0);
    var m2 = ctx.createOscillator(); m2.type = 'sawtooth'; m2.frequency.value = 43.7;
    var m2g = ctx.createGain(); m2g.gain.value = 0.24; m2.connect(m2g); m2g.connect(moanLp); m2.start(0);
    wLfo(0.107, 0.28, moanVca.gain);
    wLfo(0.069, 0.12, moanVca.gain);

    // --- fog：更闷的低频雾压 + 极轻的空风 ---
    var fog = ctx.createGain(); fog.gain.value = 0; fog.connect(weatherBus); weatherLayers.fog = fog;
    var fogSub = wOsc('sine', 38, 0.048, fog);
    wLfo(0.057, 0.014, fogSub.gain);
    var fogSub2 = wOsc('sine', 52, 0.018, fog);
    wLfo(0.083, 0.005, fogSub2.gain);
    wNoiseBed('lowpass', 120, 0.8, 0.12, fog);
    wNoiseBed('lowpass', 240, 0.7, 0.035, fog);
    var windF = ctx.createBiquadFilter();
    windF.type = 'bandpass'; windF.frequency.value = 380; windF.Q.value = 2.6;
    var windG = ctx.createGain(); windG.gain.value = 0.22;
    var windVca = ctx.createGain(); windVca.gain.value = 0.4;
    var wn1 = ctx.createBufferSource(); wn1.buffer = noiseBuf; wn1.loop = true;
    wn1.connect(windF); windF.connect(windG); windG.connect(windVca); windVca.connect(fog);
    wn1.start(0, Math.random() * 1.7);
    wLfo(0.038, 85, windF.frequency);
    wLfo(0.063, 0.3, windVca.gain);
    var wind2F = ctx.createBiquadFilter();
    wind2F.type = 'bandpass'; wind2F.frequency.value = 620; wind2F.Q.value = 3.4;
    var wind2G = ctx.createGain(); wind2G.gain.value = 0.12;
    var wind2Vca = ctx.createGain(); wind2Vca.gain.value = 0.26;
    var wn2 = ctx.createBufferSource(); wn2.buffer = noiseBuf; wn2.loop = true;
    wn2.connect(wind2F); wind2F.connect(wind2G); wind2G.connect(wind2Vca); wind2Vca.connect(fog);
    wn2.start(0, Math.random() * 1.7);
    wLfo(0.052, 70, wind2F.frequency);
    wLfo(0.047, 0.18, wind2Vca.gain);

    // --- help：远处极轻的手电气声 / 不清晰的人声呼气 + 手电高频细鸣 ---
    var help = ctx.createGain(); help.gain.value = 0; help.connect(weatherBus); weatherLayers.help = help;
    var breathSrc = ctx.createBufferSource();
    breathSrc.buffer = makeBreathBuffer(); breathSrc.loop = true;
    var hLp = ctx.createBiquadFilter(); hLp.type = 'lowpass'; hLp.frequency.value = 430; hLp.Q.value = 0.8;
    var hLg = ctx.createGain(); hLg.gain.value = 0.09;
    breathSrc.connect(hLp); hLp.connect(hLg); hLg.connect(help);
    var hHp = ctx.createBiquadFilter(); hHp.type = 'highpass'; hHp.frequency.value = 280;
    var hBp = ctx.createBiquadFilter(); hBp.type = 'bandpass'; hBp.frequency.value = 1000; hBp.Q.value = 0.8;
    var hBg = ctx.createGain(); hBg.gain.value = 0.14;
    breathSrc.connect(hHp); hHp.connect(hBp); hBp.connect(hBg); hBg.connect(help);
    breathSrc.start(0);
    var hw = wOsc('sine', 2880, 0.0042, help);
    wLfo(0.27, 0.0012, hw.gain);
    var hw2 = wOsc('sine', 4310, 0.0015, help);
    wLfo(0.19, 0.0004, hw2.gain);
    wNoiseBed('bandpass', 3300, 5.0, 0.03, help);
  }

  // 天气层交叉淡入淡出：1.0 秒线性 ramp；只动天气层自身，不碰 ambGain/drone/tension。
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
          if (g.gain.cancelAndHoldAtTime) {
            g.gain.cancelAndHoldAtTime(t);
          } else {
            g.gain.cancelScheduledValues(t);
            g.gain.setValueAtTime(g.gain.value, t);
          }
          g.gain.linearRampToValueAtTime(v, t + 1.0);
        }
      } catch (e) {
        try { g.gain.value = v; } catch (e2) {}
      }
    }
  }

  function setWeather(mut) {
    if (!WEATHER_KINDS[mut]) return weatherKind;
    weatherKind = mut;
    if (weatherLayers && ctx) applyWeather(mut, true);
    return weatherKind;
  }

  // =========================================================================
  // v4.3 成体系背景音乐：12 个场景主题（含 hub）+ 11 个鬼主题 + 11 个鬼追逐层
  // + 11 个短 attack stinger + 烛火护身层 + ending 尾声。全部 WebAudio 现场合成。
  // 复音经临时 outNode 进入各自 voice gain → 层总和 → 独立 music.bus → master，
  // 不改现有 SFX/时钟/环境/天气路径。首次激活预排 10.5s；实时只用一个 200ms
  // 定时器做 2.5s lookahead（离线渲染不依赖定时器推进）。
  // =========================================================================
  var MUSIC_MODES = { off: 1, hub: 1, explore: 1, hunt: 1, attack: 1, ending: 1 };
  var MUSIC_SCENES = { mill: 1, mall: 1, community: 1, school: 1, hospital: 1, hotel: 1, funeral: 1, qizhong: 1, huanggang: 1, gujie: 1, subway: 1, hub: 1 };
  var MUSIC_GHOSTS = { ying: 1, ku: 1, sheng: 1, qiao: 1, jing: 1, guiying: 1, paijian: 1, jiaoming: 1, kesou: 1, guihua: 1, guicha: 1, chaidao: 1 };
  var MUSIC_LOOK = 2.5, MUSIC_PRIME = 10.5;
  var GHOST_STEP = { ying: 0.44, ku: 0.55, sheng: 0.36, qiao: 0.34, jing: 0.48, guiying: 0.27, paijian: 0.5, jiaoming: 0.35, kesou: 0.46, guihua: 0.44, guicha: 0.37, chaidao: 0.52 };
  var HUNT_STEP = { ying: 0.29, ku: 0.36, sheng: 0.25, qiao: 0.23, jing: 0.3, guiying: 0.21, paijian: 0.28, jiaoming: 0.26, kesou: 0.24, guihua: 0.34, guicha: 0.27, chaidao: 0.30 };
  var GHOST_GAIN = { ying: 1.0, ku: 1.5, sheng: 1.7, qiao: 2.5, jing: 1.0, guiying: 1.4, paijian: 2.8, jiaoming: 2.0, kesou: 2.1, guihua: 1.4, guicha: 1.25, chaidao: 1.5 };

  // 12 个场景主题：调式 / 速度 / 主奏音色 / 低音 / 节奏 / 和声垫各不同。
  var SCENES = {
    mill: { bpm: 72, root: 73.42, scale: [0, 3, 5, 7, 10, 12, 15, 17],
      lead: 'guqin', leadLo: 2, leadDur: 1.35, leadGain: 0.048,
      leadPat: [3, null, 4, null, 2, null, 0, null, 3, null, 5, null, 4, null, null, null],
      bass: 'bow', bassLo: 1, bassDur: 1.8, bassGain: 0.055,
      bassPat: [0, null, null, 0, null, null, 3, null, 0, null, null, 2, null, null, 0, null],
      percGain: 0.032, percPat: [null, null, 'clank', null, null, null, null, null, 'drum', null, null, null, null, 'clank', null, 'drum'],
      pad: { inst: 'bowed', lo: 1, notes: [0, 7], every: 16, dur: 6.0, gain: 0.012 } },
    mall: { bpm: 92, root: 87.31, scale: [0, 2, 4, 7, 9, 12, 14, 16],
      lead: 'box', leadLo: 4, leadDur: 0.85, leadGain: 0.032,
      leadPat: [0, 2, 4, 2, 5, 4, 2, 4, 0, 2, 4, 5, 7, 5, 4, 2],
      bass: 'sine', bassLo: 1, bassDur: 1.25, bassGain: 0.044,
      bassPat: [0, null, null, 0, null, null, 3, null, 0, null, null, 2, null, null, 1, null],
      percGain: 0.022, percPat: [null, null, 'rim', null, 'brush', null, null, null, null, null, 'rim', null, 'brush', null, null, null] },
    community: { bpm: 68, root: 98, scale: [0, 2, 3, 5, 7, 9, 10, 12],
      lead: 'flute', leadLo: 2, leadDur: 1.6, leadGain: 0.038,
      leadPat: [4, null, 3, null, 2, 3, 4, null, 5, null, 4, 3, 2, null, 0, null],
      bass: 'pluck', bassLo: 1, bassDur: 1.5, bassGain: 0.048,
      bassPat: [0, null, null, 0, null, null, 3, null, 0, null, null, 2, null, null, 0, null],
      percGain: 0.018, percPat: [null, null, null, 'brush', null, null, null, null, 'brush', null, null, null, null, null, 'brush', null] },
    school: { bpm: 100, root: 110, scale: [0, 2, 3, 5, 7, 8, 10, 12],
      lead: 'reed', leadLo: 2, leadDur: 0.56, leadGain: 0.032,
      leadPat: [0, 2, 4, 2, 3, 1, 0, null, 0, 2, 4, 5, 4, 3, 2, null],
      bass: 'pluck', bassLo: 1, bassDur: 0.9, bassGain: 0.045,
      bassPat: [0, null, 0, null, 2, null, 1, null],
      percGain: 0.027, percPat: [null, null, 'wood', null, null, 'wood', null, 'rim'] },
    hospital: { bpm: 60, root: 130.81, scale: [0, 1, 5, 7, 8, 12, 13, 17],
      lead: 'glass', leadLo: 4, leadDur: 2.3, leadGain: 0.022,
      leadPat: [0, null, null, null, 3, null, null, null, 2, null, null, null, 4, null, 5, null],
      bass: 'bow', bassLo: 0.5, bassDur: 2.8, bassGain: 0.052,
      bassPat: [0, null, null, null, null, null, 0, null, 3, null, null, null, null, null, 2, null],
      percGain: 0.028, percPat: [null, null, null, null, 'drum', null, null, null, null, null, null, null, 'drum', null, 'brush', null],
      pad: { inst: 'organ', lo: 2, notes: [0, 7, 13], every: 16, dur: 6.0, gain: 0.009 } },
    hotel: { bpm: 66, root: 82.41, scale: [0, 1, 4, 5, 7, 8, 11, 12],
      lead: 'bowed', leadLo: 4, leadDur: 2.0, leadGain: 0.034,
      leadPat: [0, null, 3, null, 2, null, 4, null, 3, null, 2, null],
      bass: 'sine', bassLo: 1, bassDur: 1.6, bassGain: 0.048,
      bassPat: [0, null, null, 3, null, null, 2, null, null, 0, null, null],
      percGain: 0.022, percPat: [null, null, 'brush', null, null, 'brush', null, null, 'brush', null, 'rim', null],
      pad: { inst: 'cello', lo: 2, notes: [0, 7], every: 12, dur: 5.0, gain: 0.016 } },
    funeral: { bpm: 54, root: 73.42, scale: [0, 1, 3, 5, 7, 8, 10, 12],
      lead: 'gong', leadLo: 2, leadDur: 3.2, leadGain: 0.048,
      leadPat: [0, null, null, null, 3, null, null, null, 2, null, null, null, 0, null, null, null],
      bass: 'bow', bassLo: 1, bassDur: 2.6, bassGain: 0.052,
      bassPat: [0, null, null, null, 0, null, null, null, 3, null, null, null, 2, null, 1, null],
      percGain: 0.03, percPat: ['drum', null, null, null, null, null, 'bell', null, 'drum', null, null, null, null, 'bell', null, null],
      pad: { inst: 'organ', lo: 2, notes: [0, 7, 12], every: 8, dur: 4.4, gain: 0.012 } },
    qizhong: { bpm: 84, root: 61.74, scale: [0, 1, 3, 5, 7, 8, 10, 12],
      lead: 'brass', leadLo: 4, leadDur: 0.62, leadGain: 0.028,
      leadPat: [0, null, 3, 1, 0, 4, 3, 1, 0, null, 5, 3, 4, 3, 1, 0],
      bass: 'saw', bassLo: 1, bassDur: 0.72, bassGain: 0.058,
      bassPat: [0, null, 0, 1, 0, null, 2, 1],
      percGain: 0.031, percPat: ['drum', null, 'clank', null, 'drum', 'clank', null, 'clank'] },
    huanggang: { bpm: 58, root: 82.41, scale: [0, 2, 5, 7, 9, 12, 14, 17],
      lead: 'cello', leadLo: 2, leadDur: 2.4, leadGain: 0.036,
      leadPat: [0, null, null, 3, null, null, 2, null, 1, null, 0, null],
      bass: 'sine', bassLo: 1, bassDur: 2.2, bassGain: 0.048,
      bassPat: [0, null, null, null, 0, null, 2, null, null, null, 1, null],
      percGain: 0.016, percPat: [null, null, null, null, 'brush', null, null, null, null, null, null, null, null, null, 'brush', null],
      pad: { inst: 'bowed', lo: 2, notes: [0, 7], every: 12, dur: 5.5, gain: 0.014 } },
    gujie: { bpm: 80, root: 98, scale: [0, 2, 5, 7, 9, 12, 14, 17],
      lead: 'pluck', leadLo: 4, leadDur: 0.85, leadGain: 0.038,
      leadPat: [0, 2, 3, 2, 4, 3, 2, 0, 3, 4, 5, 4, 3, 2, 0, null],
      bass: 'pluck', bassLo: 1, bassDur: 0.85, bassGain: 0.044,
      bassPat: [0, null, 0, null, 2, null, 1, null],
      percGain: 0.021, percPat: [null, null, 'wood', null, null, 'wood', null, null, 'bell', null, null, null, null, 'wood', null, null] },
    subway: { bpm: 104, root: 55, scale: [0, 3, 5, 7, 10, 12, 15, 17],
      lead: 'organ', leadLo: 4, leadDur: 1.8, leadGain: 0.028,
      leadPat: [0, null, null, null, null, null, 3, null, null, null, 2, null, null, null, 1, null],
      bass: 'saw', bassLo: 1, bassDur: 0.6, bassGain: 0.056,
      bassPat: [0, 0, null, 0, 1, null, 0, null],
      percGain: 0.03, percPat: ['kick', null, 'rim', null, 'kick', 'rim', null, 'rim'],
      pad: { inst: 'organ', lo: 2, notes: [0, 7, 12], every: 8, dur: 2.2, gain: 0.012 } },
    hub: { bpm: 62, root: 87.31, scale: [0, 2, 4, 6, 7, 9, 11, 12],
      lead: 'pluck', leadLo: 4, leadDur: 1.6, leadGain: 0.03,
      leadPat: [0, null, 2, null, 4, null, 2, null, 3, null, 2, null, 0, null, null, null],
      bass: 'sine', bassLo: 1, bassDur: 2.2, bassGain: 0.044,
      bassPat: [0, null, null, null, null, null, 2, null, 0, null, null, null, 3, null, null, null],
      percGain: 0.016, percPat: [null, null, null, null, null, null, 'bell', null, null, null, null, null, 'rim', null, null, null],
      pad: { inst: 'organ', lo: 2, notes: [0, 7, 11], every: 16, dur: 6.0, gain: 0.009 } }
  };

  // 11 个鬼的追逐/战斗底层节奏（root/semitone 取模板、kick、不协和弦、主奏音色均不同）。
  var HUNT_CFG = {
    ying:     { root: 55, bass: [0, null, 0, 6, 0, null, 1, null], kick: [2, 0, 0, 1, 0, 0, 1, 0], stab: [null, null, 6, null, null, null, 7, null], inst: 'bowed' },
    ku:       { root: 61.74, bass: [0, 0, 0, 1, 0, 0, 3, 1], kick: [2, 0, 1, 0, 0, 1, 0, 0], stab: [null, 6, null, null, 7, null, null, 6], inst: 'cello' },
    sheng:    { root: 49, bass: [0, null, 0, 0, 7, null, 0, 1], kick: [1, 0, 0, 1, 0, 0, 1, 0], stab: [null, null, 7, null, null, null, 6, null], inst: 'reed' },
    qiao:     { root: 58.27, bass: [0, 0, 0, 1, 0, 0, 0, 6], kick: [2, 1, 0, 1, 2, 0, 1, 0], stab: [null, 6, null, null, 1, null, null, null], inst: 'brass' },
    jing:     { root: 65.41, bass: [0, null, 6, null, 0, null, 7, null], kick: [1, 0, 0, 0, 1, 0, 1, 0], stab: [null, null, 6, 7, null, null, 1, null], inst: 'glass' },
    guiying:  { root: 69.3, bass: [0, 0, 1, 0, 0, 6, 0, 1], kick: [1, 0, 1, 0, 1, 0, 1, 1], stab: [null, 7, null, 6, null, 7, null, null], inst: 'box' },
    paijian:  { root: 55, bass: [0, null, null, 0, 1, null, 0, null], kick: [2, 0, 0, 0, 2, 0, 0, 1], stab: [null, null, null, 6, null, null, 7, null], inst: 'bowed' },
    jiaoming: { root: 73.42, bass: [0, 0, null, 6, 0, 1, null, 0], kick: [1, 0, 0, 1, 0, 1, 0, 0], stab: [null, 7, 6, null, null, null, 7, null], inst: 'organ' },
    kesou:    { root: 65.41, bass: [0, 0, 0, 1, 0, 0, 7, 0], kick: [1, 0, 1, 0, 0, 1, 0, 1], stab: [null, null, 6, null, 7, null, null, 1], inst: 'reed' },
    guihua:   { root: 51.91, bass: [0, null, 0, 3, 0, null, 6, 0], kick: [2, 0, 0, 0, 1, 0, 0, 0], stab: [null, null, 1, 7, null, null, null, 6], inst: 'organ' },
    guicha:   { root: 49, bass: [0, 0, 6, 0, 7, 0, 0, 1], kick: [2, 1, 0, 1, 2, 1, 0, 1], stab: [null, 6, null, 7, null, 6, null, 1], inst: 'brass' },
    chaidao:  { root: 46.25, bass: [0, null, 0, 1, null, 0, 6, null], kick: [2, 0, 0, 1, 2, 0, 1, 0], stab: [null, null, 6, null, null, 1, null, 7], inst: 'gong' }
  };

  function mHz(base, semis) { return base * Math.pow(2, (semis || 0) / 12); }

  // 主奏音色库：每个音色频谱/包络/起音都不同。
  function mNote(inst, t, f, dur, gain) {
    gain = gain == null ? 0.04 : gain;
    switch (inst) {
      case 'guqin':
        fxTone('triangle', f, f * 0.995, dur, gain, t, 0.008, Math.min(0.12, dur * 0.2), 1700, 600, 1.3);
        fxTone('sine', f * 0.5, f * 0.5, dur * 1.15, gain * 0.4, t + 0.004, 0.012);
        fxNoise(0.025, gain * 0.25, 'bandpass', f * 3.2, f * 1.7, 2.4, t, 0.002);
        break;
      case 'pluck':
        fxTone('triangle', f, f * 0.992, dur, gain, t, 0.004, 0.04, 2600, 900, 1.2);
        fxTone('sine', f * 2, f * 1.99, dur * 0.45, gain * 0.22, t, 0.003);
        fxNoise(0.02, gain * 0.2, 'bandpass', f * 4, f * 2.4, 2.8, t, 0.0015);
        break;
      case 'flute':
        fxTone('sine', f, f * 0.997, dur, gain, t, 0.09, dur * 0.25);
        fxTone('triangle', f * 2, f * 1.996, dur, gain * 0.14, t + 0.03, 0.12);
        fxNoise(dur * 0.8, gain * 0.22, 'bandpass', f * 2.1, f * 2.4, 2.4, t + 0.03, 0.1, dur * 0.2);
        break;
      case 'reed':
        fxTone('square', f, f * 0.997, dur, gain, t, 0.025, dur * 0.25, 1400, 700, 1.4);
        fxTone('triangle', f * 0.5, f * 0.5, dur, gain * 0.4, t + 0.01, 0.04, 0, 600, 400, 1.0);
        break;
      case 'box':
        fxTone('sine', f, f * 0.998, dur, gain, t, 0.003, 0.02);
        fxTone('sine', f * 2.76, f * 2.75, dur * 0.55, gain * 0.25, t + 0.002, 0.003);
        fxTone('triangle', f * 4.2, f * 4.18, dur * 0.3, gain * 0.1, t + 0.002, 0.002);
        fxNoise(0.02, gain * 0.15, 'bandpass', f * 3.4, f * 2.2, 3.0, t, 0.0015);
        break;
      case 'glass':
        fxTone('sine', f, f * 0.998, dur, gain, t, Math.min(0.12, dur * 0.35), dur * 0.2);
        fxTone('sine', f * 2.76, f * 2.75, dur * 0.7, gain * 0.3, t + 0.005, 0.06);
        fxTone('sine', f * 5.4, f * 5.38, dur * 0.4, gain * 0.12, t + 0.01, 0.05);
        break;
      case 'bowed':
        fxTone('sawtooth', f, f * 0.996, dur, gain, t, 0.12, dur * 0.3, 900, 650, 1.6);
        fxTone('triangle', f * 0.5, f * 0.5, dur, gain * 0.35, t + 0.02, 0.15);
        break;
      case 'cello':
        fxTone('sawtooth', f, f * 0.996, dur, gain, t, 0.1, dur * 0.35, 1100, 700, 1.2);
        fxTone('sine', f * 0.5, f * 0.5, dur * 1.05, gain * 0.4, t + 0.02, 0.12);
        fxTone('triangle', f * 1.005, f * 1.001, dur, gain * 0.25, t + 0.03, 0.12);
        break;
      case 'organ':
        fxTone('sine', f, f, dur, gain, t, 0.06, dur * 0.35);
        fxTone('sine', f * 2, f * 2, dur, gain * 0.35, t + 0.01, 0.07);
        fxTone('triangle', f * 1.5, f * 1.5, dur, gain * 0.28, t + 0.02, 0.08);
        fxTone('sine', f * 3, f * 3, dur, gain * 0.12, t + 0.02, 0.08);
        break;
      case 'gong':
        fxTone('sine', f, f * 0.99, dur, gain, t, 0.01, 0.04);
        fxTone('sine', f * 1.48, f * 1.47, dur * 0.9, gain * 0.45, t + 0.004, 0.015);
        fxTone('triangle', f * 2.13, f * 2.1, dur * 0.7, gain * 0.3, t + 0.006, 0.02);
        fxNoise(0.25, gain * 0.3, 'lowpass', 700, 200, 1.0, t, 0.01);
        break;
      case 'brass':
        fxTone('sawtooth', f, f * 0.997, dur, gain, t, 0.045, dur * 0.3, 1250, 700, 1.8);
        fxTone('triangle', f * 0.5, f * 0.5, dur, gain * 0.4, t + 0.01, 0.06);
        fxTone('square', f * 2, f * 2, dur * 0.75, gain * 0.12, t + 0.02, 0.05);
        break;
      default:
        fxTone('sine', f, f, dur, gain, t, 0.01);
    }
  }

  function mBass(kind, t, f, dur, gain) {
    switch (kind) {
      case 'saw':
        fxTone('sawtooth', f, f * 0.995, dur, gain * 0.55, t, 0.015, 0.03, 260, 120, 1.2);
        fxTone('sine', f, f, dur, gain, t, 0.012, 0.02);
        break;
      case 'pluck':
        fxTone('triangle', f, f * 0.99, dur, gain, t, 0.006, 0.04, 700, 300, 1.1);
        fxTone('sine', f * 0.5, f * 0.5, dur, gain * 0.5, t, 0.01);
        break;
      case 'bow':
        fxTone('sawtooth', f, f * 0.997, dur, gain * 0.5, t, 0.08, dur * 0.3, 360, 180, 1.4);
        fxTone('sine', f, f, dur, gain, t, 0.06, dur * 0.2);
        break;
      default:
        fxTone('sine', f, f * 0.998, dur, gain, t, 0.02, 0.03);
        fxTone('triangle', f * 2, f * 2, dur * 0.6, gain * 0.18, t + 0.005, 0.02);
    }
  }

  function mPerc(kind, t, gain, pitch) {
    var p = pitch || 1;
    switch (kind) {
      case 'clank':
        fxNoise(0.045, gain * 0.8, 'bandpass', 2100 * p, 1200 * p, 2.6, t, 0.0015);
        fxTone('triangle', 780 * p, 520 * p, 0.22, gain, t, 0.002);
        fxTone('sine', 1320 * p, 1180 * p, 0.16, gain * 0.5, t + 0.002, 0.002);
        fxTone('sine', 320 * p, 260 * p, 0.12, gain * 0.5, t, 0.003);
        break;
      case 'wood':
        fxTone('triangle', 980 * p, 720 * p, 0.07, gain, t, 0.002, 0.008);
        fxNoise(0.03, gain * 0.6, 'bandpass', 1900 * p, 1300 * p, 2.4, t, 0.0015);
        fxTone('sine', 240 * p, 180 * p, 0.08, gain * 0.35, t, 0.002);
        break;
      case 'rim':
        fxNoise(0.025, gain * 0.7, 'bandpass', 3000 * p, 1900 * p, 2.8, t, 0.0012);
        fxTone('triangle', 1500 * p, 1100 * p, 0.05, gain * 0.9, t, 0.0015);
        break;
      case 'brush':
        fxNoise(0.12, gain, 'bandpass', 1500 * p, 700 * p, 1.4, t, 0.006);
        break;
      case 'drum':
        fxTone('sine', 88 * p, 48 * p, 0.22, gain, t, 0.003, 0.012, 280, 90, 0.9);
        fxNoise(0.09, gain * 0.45, 'lowpass', 420, 130, 0.9, t + 0.002, 0.002);
        break;
      case 'thud':
        fxTone('sine', 70 * p, 36 * p, 0.3, gain, t, 0.006, 0.02);
        fxNoise(0.12, gain * 0.4, 'lowpass', 280, 90, 0.9, t, 0.004);
        break;
      case 'bell':
        fxTone('sine', 1260 * p, 1250 * p, 0.5, gain, t, 0.002);
        fxTone('sine', 1890 * p, 1880 * p, 0.36, gain * 0.4, t + 0.002, 0.002);
        break;
      case 'kick':
        fxTone('sine', 95 * p, 42 * p, 0.2, gain, t, 0.002, 0.012);
        fxNoise(0.05, gain * 0.35, 'lowpass', 300, 100, 0.9, t, 0.002);
        break;
      case 'glass':
        fxTone('sine', 2800 * p, 2760 * p, 0.25, gain, t, 0.002);
        fxTone('sine', 4300 * p, 4200 * p, 0.16, gain * 0.4, t + 0.001, 0.002);
        break;
      default:
        fxNoise(0.08, gain, 'bandpass', 900 * p, 500 * p, 1.6, t, 0.004);
    }
  }

  function mPad(pad, t, root) {
    for (var i = 0; i < pad.notes.length; i++) {
      mNote(pad.inst, t + i * 0.03, mHz(root * (pad.lo || 1), pad.notes[i]), pad.dur, pad.gain);
    }
  }

  function mSceneStep(name, t, step) {
    var c = SCENES[name];
    if (!c) return;
    var i;
    var lp = c.leadPat, lv = lp[step % lp.length];
    if (lv != null) mNote(c.lead, t, mHz(c.root * (c.leadLo || 2), c.scale[lv % c.scale.length]), c.leadDur, c.leadGain);
    var bp = c.bassPat, bv = bp[step % bp.length];
    if (bv != null) mBass(c.bass, t, mHz(c.root * (c.bassLo || 1), c.scale[bv % c.scale.length]), c.bassDur || 1.4, c.bassGain);
    var pp = c.percPat, pv = pp[step % pp.length];
    if (pv) mPerc(pv, t, c.percGain || 0.025, c.percPitch || 1);
    if (c.pad && step % c.pad.every === 0) mPad(c.pad, t, c.root);
  }

  // 11 个鬼的探索主题：每个鬼的音色、节奏、动机都不同（hard=true 时更急更响，供追逐层复用）。
  function mGhostStep(ghost, t, step, hard) {
    switch (ghost) {
      case 'ying': // 无头鬼影：低弓滑音 + 衣料/冷气
        if (step % 6 === 0) mNote('bowed', t, hard ? 73.42 : 61.74, hard ? 0.9 : 2.6, hard ? 0.06 : 0.052);
        if (step % 6 === 3) mNote('bowed', t, mHz(61.74, hard ? 1 : 3), hard ? 0.8 : 2.2, hard ? 0.045 : 0.04);
        if (step % 4 === 1) fxNoise(hard ? 0.22 : 0.6, hard ? 0.045 : 0.036, 'bandpass', 1600, 560, 1.5, t, 0.12);
        if (step % 8 === 5) { fxTone('sine', 55, 44, 1.8, 0.042, t, 0.25); fxNoise(0.5, 0.028, 'lowpass', 220, 90, 0.9, t, 0.15); }
        break;
      case 'ku': // 哭坟鬼：压着的女声哀泣，一高一低
        if (step % (hard ? 3 : 5) === 0) fxCry(t, hard ? 0.62 : 1.25, hard ? 390 : 320, hard ? 660 : 520, hard ? 330 : 290, hard ? 0.085 : 0.062, 820, 5.4, 10, 0.08);
        if (step % 8 === 6) fxCry(t, 0.7, 300, 430, 250, 0.038, 700, 4.8, 7, 0.08);
        if (step % 6 === 2) fxNoise(0.4, 0.024, 'bandpass', 900, 1400, 1.6, t, 0.12);
        break;
      case 'sheng': // 鬼绳：麻绳绷紧的拨弦 + 双心跳 + 纤维吱嘎
        if (step % (hard ? 2 : 4) === 0) mNote('pluck', t, mHz(146.83, [0, 3, 7, 5][(step / (hard ? 2 : 4)) % 4 | 0]), hard ? 0.3 : 0.55, hard ? 0.062 : 0.052);
        if (step % (hard ? 4 : 8) === 0) { fxTone('sine', 64, 40, 0.22, 0.065, t, 0.004, 0.015); fxTone('sine', 58, 38, 0.2, 0.045, t + 0.32, 0.01, 0.02); }
        if (step % 6 === 2) fxNoise(0.45, 0.026, 'bandpass', 380, 640, 5.2, t, 0.08);
        break;
      case 'qiao': // 敲门鬼：木鱼/木门三连敲
        if (step % (hard ? 4 : 8) === 0) {
          mPerc('wood', t, hard ? 0.075 : 0.062, 1.05);
          mPerc('wood', t + 0.13, hard ? 0.07 : 0.055, 1.0);
          mPerc('wood', t + 0.26, hard ? 0.08 : 0.062, 0.94);
        }
        if (step % (hard ? 4 : 8) === 3) mPerc('thud', t + 0.12, hard ? 0.075 : 0.052, 0.9);
        break;
      case 'jing': // 镜鬼：玻璃泛音簇 + 倒放式长起音 + 玻璃细响
        if (step % (hard ? 2 : 4) === 0) {
          var gs = [0, 7, 12, 18];
          for (var gi = 0; gi < 4; gi++) mNote('glass', t + gi * 0.06, mHz(523.25, gs[(step / (hard ? 2 : 4) + gi) % 4 | 0]), hard ? 0.6 : 1.6, hard ? 0.032 : 0.026);
        }
        if (step % 6 === 3) mPerc('glass', t, hard ? 0.038 : 0.024, 0.9);
        if (step % 8 === 4) fxNoise(1.0, 0.026, 'highpass', 4000, 6000, 1.0, t, 0.4);
        break;
      case 'guiying': // 鬼婴：走音八音盒童谣（每个音都偏 10~20 cents）
        var gm = [0, 2, 4, 2, 5, 4, 2, 0, 3, 4, 5, 7, 5, 4, 2, 0];
        var gix = step % gm.length;
        if (gix !== 15) {
          var gdet = [-0.22, 0.18, 0.28, -0.16][gix % 4];
          mNote('box', t, mHz(523.25, gm[gix] + gdet), hard ? 0.16 : 0.25, hard ? 0.048 : 0.042);
        }
        if (step % 8 === 6) mPerc('thud', t, hard ? 0.055 : 0.032, 0.9);
        if (step % 4 === 1) fxNoise(0.05, 0.018, 'bandpass', 2600, 1800, 2.5, t, 0.002);
        break;
      case 'paijian': // 拍肩鬼：近耳呼吸 + 闷拍
        if (step % (hard ? 2 : 4) === 0) {
          fxNoise(hard ? 0.35 : 0.7, hard ? 0.048 : 0.04, 'bandpass', 560, 320, 1.9, t, 0.12);
          fxNoise(0.3, 0.024, 'bandpass', 1200, 700, 1.5, t + 0.1, 0.1);
        }
        if (step % (hard ? 4 : 8) === 2) mPerc('thud', t, hard ? 0.078 : 0.058, 0.95);
        if (step % 8 === 5) fxTone('sine', 58, 42, 0.6, 0.032, t, 0.2);
        break;
      case 'jiaoming': // 鬼叫名：四音节含混低语 + 高频耳鸣
        var j0 = step % (hard ? 6 : 12);
        if (j0 === 0) {
          var jfs = [150, 180, 130, 115];
          for (var ji = 0; ji < 4; ji++) fxMurmurSyllable(t + ji * (hard ? 0.13 : 0.17), 0.12, hard ? 0.078 : 0.064, jfs[ji], 1750 - ji * 180);
        }
        if (j0 === 2 || j0 === 4) fxTone('sine', 5400 + j0 * 180, 5100, hard ? 0.5 : 0.8, 0.016, t, 0.06);
        if (step % 8 === 5) { fxTone('sine', 70, 45, 0.7, 0.036, t, 0.15); fxNoise(0.3, 0.026, 'bandpass', 1000, 600, 2.0, t, 0.08); }
        break;
      case 'kesou': // 咳嗽鬼：两声干咳脉冲 + 灰尘气声
        if (step % (hard ? 4 : 8) === 0) { fxCough(t, hard ? 0.6 : 0.46, 1.0); fxCough(t + (hard ? 0.2 : 0.26), hard ? 0.54 : 0.4, 0.9); }
        if (step % 8 === 5) fxNoise(0.7, 0.028, 'bandpass', 1200, 500, 1.2, t, 0.15);
        if (step % 8 === 3) fxTone('sine', 58, 38, 0.6, 0.036, t, 0.08);
        break;
      case 'guihua': // 鬼画：旧画框管风琴 + 扭曲圆舞曲低音
        var gw = step % (hard ? 4 : 8);
        if (gw === 0) {
          mNote('organ', t, 110, hard ? 0.9 : 2.2, hard ? 0.042 : 0.036);
          mNote('organ', t + 0.03, 130.81, hard ? 0.8 : 1.8, 0.024);
          mNote('organ', t + 0.06, 164.81, hard ? 0.8 : 1.8, 0.022);
        }
        if (gw === 2 && !hard) mBass('pluck', t, 110 * 0.75, 0.7, 0.042);
        if (gw === 4 && !hard) mBass('pluck', t, 110 * 0.667, 0.7, 0.038);
        if (gw === 3) mPerc('bell', t, 0.018, 0.8);
        if (hard && gw === 2) mPerc('kick', t, 0.06, 0.9);
        break;
      case 'guicha': // 鬼差：黑管/铜管低音 + 铁链 + 名册官印
        var q0 = step % (hard ? 4 : 8);
        if (q0 === 0) { mNote('reed', t, 98, hard ? 0.35 : 0.55, hard ? 0.056 : 0.05); mNote('brass', t + 0.02, 65.4, 0.45, 0.04); }
        if (q0 === 2) fxChainTick(t, hard ? 0.62 : 0.44, 1.0);
        if (q0 === 3 && !hard) fxChainTick(t + 0.1, 0.3, 1.12);
        if (step % (hard ? 4 : 8) === 4) mPerc('thud', t, hard ? 0.08 : 0.062, 0.82);
        if (hard && q0 === 2) mPerc('kick', t, 0.055, 0.8);
        break;
      case 'chaidao': // 柴刀鬼：沉重步履闷响 + 生铁拖地细刮声 + 极克制的深低音
        var cd0 = step % (hard ? 4 : 8);
        if (cd0 === 0) mPerc('thud', t, hard ? 0.085 : 0.065, 0.72);
        if (cd0 === 2) {
          fxNoise(hard ? 0.24 : 0.45, hard ? 0.042 : 0.032, 'bandpass', 1800, 3200, 3.6, t, 0.06);
          mPerc('clank', t + 0.08, hard ? 0.048 : 0.032, 0.78);
        }
        if (cd0 === 4 && !hard) mPerc('thud', t, 0.055, 0.68);
        if (cd0 === 6) mNote('gong', t, 55, hard ? 0.8 : 1.8, hard ? 0.04 : 0.03);
        break;
      default: break;
    }
  }

  function mHuntStep(ghost, t, step) {
    var c = HUNT_CFG[ghost];
    if (!c) return;
    var i = step % 8, dur = HUNT_STEP[ghost];
    if (c.kick[i]) mPerc(c.kick[i] === 2 ? 'thud' : 'kick', t, c.kick[i] === 2 ? 0.08 : 0.065, 0.88);
    if (c.bass[i] != null) mBass('saw', t, mHz(c.root, c.bass[i]), dur * 1.8, 0.058);
    if (c.stab[i] != null) {
      mNote(c.inst, t, mHz(c.root * 4, c.stab[i]), dur * 1.3, 0.034);
      mNote(c.inst, t + 0.015, mHz(c.root * 4, c.stab[i] + 1), dur * 1.2, 0.022);
    }
    if (i === 7) fxTone('sine', 5200, 4800, dur * 1.4, 0.012, t, 0.08);
    mGhostStep(ghost, t, step, true);
  }

  // 烛火护身层：暖色管风琴/钟/低频共振 + 火苗噼啪（有仪式感，压住鬼与追击）。
  function mCandleStep(t, step) {
    var s = step % 16;
    // 前半句 C 小调（C-Eb-G），后半句降 A（Ab-C-Eb）：16 步 ≈ 6.7 秒一循环
    if (s === 0) {
      mNote('organ', t, 146.83, 3.2, 0.032); mNote('organ', t + 0.04, 220, 3.1, 0.02); mNote('organ', t + 0.08, 293.66, 3.0, 0.016);
      mNote('sine', t, 73.42, 3.2, 0.046, 0.06); mNote('sine', t, 110, 3.0, 0.026, 0.06);
    }
    if (s === 8) {
      mNote('organ', t, 103.83, 3.2, 0.03); mNote('organ', t + 0.04, 155.56, 3.1, 0.02); mNote('organ', t + 0.08, 207.65, 3.0, 0.016);
      mNote('sine', t, 51.91, 3.2, 0.046, 0.06); mNote('sine', t, 77.78, 3.0, 0.024, 0.06);
    }
    if (s === 2) mNote('bell', t, 587.33, 2.2, 0.028);
    if (s === 4) mNote('bell', t, 880, 1.8, 0.018);
    if (s === 6) mNote('bell', t, 698.46, 1.9, 0.022);
    if (s === 10) mNote('bell', t, 523.25, 2.0, 0.026);
    if (s === 12) mNote('bell', t, 830.61, 1.8, 0.018);
    if (s === 14) mNote('bell', t, 1046.5, 1.5, 0.014);
    // 火苗：每步一粒细碎噼啪；每 4 步一声小爆
    fxNoise(0.03 + (step % 3) * 0.012, 0.02, 'bandpass', 2400 + (step * 173) % 1800, 900 + (step * 97) % 600, 2.8, t + 0.05, 0.002);
    if (step % 4 === 2) { fxNoise(0.05, 0.03, 'bandpass', 1200, 500, 1.6, t, 0.002); fxTone('sine', 190, 110, 0.07, 0.026, t, 0.002); }
  }
  // 点燃那一瞬的起势：管风琴和弦 + 远钟 + 一口火风（进 sums.candle）
  function mCandleStinger() {
    if (!ctx || !music || !music.sums.candle) return;
    var t = now() + 0.03, prevOut = outNode;
    var g = ctx.createGain(); g.gain.value = 1; g.connect(music.sums.candle);
    outNode = g;
    try {
      mNote('organ', t, 73.42, 3.6, 0.05);
      mNote('organ', t + 0.05, 146.83, 3.4, 0.05);
      mNote('organ', t + 0.10, 220, 3.3, 0.036);
      mNote('organ', t + 0.16, 293.66, 3.1, 0.03);
      mNote('gong', t, 65.41, 3.0, 0.06);
      mNote('bell', t + 0.42, 587.33, 2.4, 0.05);
      mNote('bell', t + 0.9, 880, 2.0, 0.03);
      fxNoise(0.9, 0.07, 'bandpass', 500, 1.2, 0.8, t, 1800);
    } catch (e) {}
    outNode = prevOut;
    setTimeout(function () { try { g.disconnect(); } catch (e) {} }, 5200);
  }

  // 结局尾声：一记远钟+低音收束，随后 3.2s 一轮安静循环（低音管风琴 + 稀疏钟）。
  function mEndingStep(t, step) {
    var s = step % 8;
    if (step === 0) {
      mNote('gong', t, 65.41, 4.2, 0.055);
      mNote('bell', t + 0.3, 392, 3.2, 0.03);
    }
    if (s === 0) { mNote('organ', t, 65.41, 3.2, 0.032); mNote('organ', t, 98, 3.2, 0.018); }
    if (s === 2) mNote('bell', t, 293.66, 2.4, 0.022);
    if (s === 4) mNote('bell', t, 440, 2.4, 0.018);
    if (s === 6) mNote('bell', t, 392, 2.2, 0.02);
    if (s === 5) fxNoise(1.0, 0.012, 'lowpass', 180, 80, 0.8, t, 0.3);
  }

  // 进入 attack 的一次性短促 stinger（0.7~1.1s）；每鬼不同；经 attackSum → bus。
  function mAttackStinger(ghost) {
    if (!ctx || !music || !music.sums.attack) return;
    var t = now() + 0.02;
    var g = ctx.createGain();
    g.gain.value = 0;
    g.connect(music.sums.attack);
    try {
      g.gain.setValueAtTime(0, t);
      g.gain.linearRampToValueAtTime(0.82, t + 0.012);
      g.gain.setValueAtTime(0.82, t + 0.82);
      g.gain.linearRampToValueAtTime(0.0001, t + 1.15);
    } catch (e) { g.gain.value = 0.82; }
    if (music.lastAttackGain) {
      try { music.lastAttackGain.gain.cancelScheduledValues(now()); music.lastAttackGain.gain.setTargetAtTime(0.0001, now(), 0.04); } catch (e) {}
    }
    music.lastAttackGain = g;
    var prevOut = outNode;
    outNode = g;
    try {
      switch (ghost) {
        case 'ying':
          fxNoise(0.5, 0.12, 'bandpass', 5200, 700, 1.0, t, 0.05, 0.03);
          fxTone('sine', 80, 28, 0.85, 0.22, t + 0.03, 0.06, 0.1);
          fxNoise(0.04, 0.24, 'highpass', 3000, 1400, 0.8, t + 0.08, 0.0012);
          fxNoise(0.06, 0.22, 'bandpass', 1900, 1100, 2.2, t + 0.08, 0.0012);
          fxTone('triangle', 1900, 620, 0.09, 0.12, t + 0.082, 0.0012);
          fxNoise(0.6, 0.12, 'lowpass', 300, 48, 0.9, t + 0.1, 0.06, 0.1);
          break;
        case 'ku':
          fxCry(t, 0.6, 380, 940, 380, 0.26, 880, 6.2, 14, 0.03);
          fxCry(t + 0.08, 0.5, 280, 760, 340, 0.14, 980, 5.7, 11, 0.04);
          fxTone('sine', 70, 34, 0.75, 0.18, t + 0.03, 0.04, 0.08);
          fxTone('sine', 4800, 4500, 0.7, 0.035, t + 0.06, 0.05, 0.15);
          fxNoise(0.6, 0.08, 'lowpass', 250, 60, 0.9, t + 0.03, 0.05);
          break;
        case 'sheng':
          fxTone('sawtooth', 130, 265, 0.48, 0.055, t + 0.01, 0.03, 0.08, 800, 1500, 3.0);
          fxNoise(0.48, 0.13, 'bandpass', 330, 920, 5.0, t + 0.01, 0.02, 0.08);
          fxCry(t + 0.12, 0.24, 190, 150, 90, 0.22, 600, 4.8, 6, 0.03);
          fxTone('sine', 66, 34, 0.85, 0.2, t + 0.04, 0.08, 0.1);
          fxNoise(0.5, 0.1, 'bandpass', 1600, 650, 3.0, t + 0.46, 0.02, 0.03);
          break;
        case 'qiao':
          fxDoorKnock(t + 0.02, 0.95, 0.85);
          fxDoorKnock(t + 0.13, 0.78, 0.76);
          fxDoorKnock(t + 0.24, 0.98, 0.9);
          fxTone('sine', 58, 30, 0.8, 0.22, t + 0.03, 0.01, 0.06);
          fxNoise(0.55, 0.14, 'lowpass', 500, 90, 0.9, t + 0.03, 0.008, 0.05);
          break;
        case 'jing':
          fxGlassBurst(t, 0.5);
          fxGlassBurst(t + 0.16, 0.26);
          fxNoise(0.55, 0.07, 'bandpass', 6200, 1100, 1.1, t + 0.03, 0.02, 0.1);
          fxTone('sine', 5200, 3500, 0.55, 0.032, t + 0.22, 0.08, 0.1);
          fxTone('sine', 92, 38, 0.55, 0.16, t + 0.02, 0.01, 0.04);
          break;
        case 'guiying':
          fxCry(t + 0.01, 0.38, 520, 1260, 740, 0.3, 1250, 8.8, 38, 0.025);
          fxGiggle(t + 0.24, 4, 0.072, 900, 0.13);
          fxNoise(0.28, 0.15, 'bandpass', 1900, 480, 2.1, t + 0.22, 0.015, 0.03);
          fxTone('sine', 92, 46, 0.26, 0.22, t + 0.34, 0.004, 0.02);
          fxTone('sine', 68, 36, 0.7, 0.12, t + 0.05, 0.08, 0.08);
          break;
        case 'paijian':
          fxTone('sine', 90, 40, 0.34, 0.3, t + 0.02, 0.004, 0.015, 380, 110, 0.9);
          fxNoise(0.17, 0.26, 'lowpass', 560, 120, 1.0, t + 0.02, 0.002, 0.012);
          fxNoise(0.38, 0.085, 'bandpass', 560, 310, 1.9, t + 0.1, 0.09, 0.04);
          fxTone('sawtooth', 190, 66, 0.42, 0.07, t + 0.13, 0.025, 0, 1200, 340, 2.4);
          fxTone('sine', 68, 33, 0.8, 0.18, t + 0.09, 0.07, 0.1);
          fxNoise(0.5, 0.1, 'lowpass', 280, 70, 0.9, t + 0.1, 0.08, 0.1);
          break;
        case 'jiaoming':
          fxMurmurSyllable(t + 0.01, 0.11, 0.2, 160, 1750);
          fxMurmurSyllable(t + 0.13, 0.09, 0.22, 200, 2000);
          fxMurmurSyllable(t + 0.23, 0.14, 0.23, 140, 1500);
          fxMurmurSyllable(t + 0.39, 0.2, 0.2, 105, 980);
          fxTone('sine', 5600, 5200, 0.85, 0.055, t + 0.22, 0.03, 0.2);
          fxTone('sine', 6840, 6420, 0.7, 0.028, t + 0.27, 0.05, 0.16);
          fxTone('sine', 72, 32, 0.8, 0.2, t + 0.03, 0.04, 0.1);
          fxNoise(0.7, 0.1, 'lowpass', 280, 60, 0.9, t + 0.04, 0.05, 0.1);
          break;
        case 'kesou':
          fxCough(t + 0.01, 1.05, 0.95);
          fxCough(t + 0.14, 1.15, 1.05);
          fxCough(t + 0.29, 1.2, 0.9);
          fxNoise(0.5, 0.09, 'bandpass', 1400, 420, 1.2, t + 0.02, 0.02);
          fxTone('sine', 60, 38, 0.72, 0.16, t + 0.36, 0.06, 0.08);
          fxNoise(0.5, 0.09, 'lowpass', 300, 70, 0.9, t + 0.36, 0.06, 0.08);
          break;
        case 'guihua':
          fxNoise(0.52, 0.18, 'bandpass', 1500, 280, 1.2, t + 0.02, 0.008, 0.03);
          fxNoise(0.45, 0.11, 'bandpass', 3200, 900, 1.9, t + 0.04, 0.02, 0.02);
          mNote('organ', t + 0.02, 55, 1.0, 0.13);
          mNote('organ', t + 0.05, 65.41, 0.95, 0.085);
          mNote('organ', t + 0.08, 82.41, 0.9, 0.065);
          fxTone('sine', 66, 30, 1.0, 0.18, t + 0.03, 0.07, 0.1);
          fxNoise(0.9, 0.11, 'lowpass', 240, 50, 0.9, t + 0.04, 0.08, 0.14);
          break;
        case 'guicha':
          fxChainTick(t, 0.68, 0.92);
          fxChainTick(t + 0.06, 0.58, 1.0);
          fxChainTick(t + 0.12, 0.72, 1.08);
          fxNoise(0.16, 0.12, 'bandpass', 2600, 5200, 1.1, t + 0.1, 0.05);
          fxNoise(0.035, 0.22, 'highpass', 4800, 2400, 0.8, t + 0.18, 0.001);
          fxDoorKnock(t + 0.18, 0.95, 0.82);
          fxTone('sine', 82, 34, 0.5, 0.24, t + 0.24, 0.004, 0.02, 260, 80, 1.0);
          fxTone('sine', 54, 28, 0.8, 0.09, t + 0.25, 0.03, 0.1);
          fxNoise(0.7, 0.1, 'lowpass', 260, 55, 0.9, t + 0.25, 0.03, 0.12);
          fxChainTick(t + 0.5, 0.3, 0.86);
          fxChainTick(t + 0.68, 0.22, 0.94);
          break;
        case 'chaidao':
          fxNoise(0.16, 0.26, 'bandpass', 420, 1800, 1.4, t, 0.02, 0.03);
          fxNoise(0.045, 0.32, 'highpass', 3200, 1500, 0.8, t + 0.05, 0.001);
          fxMetalRing(t + 0.05, [1520, 2380, 3560], [0.07, 0.05, 0.03], [0.4, 0.3, 0.22], 4600);
          fxTone('sine', 82, 26, 0.9, 0.3, t + 0.05, 0.006, 0.08);
          break;
        default: break;
      }
      // 共同的余震拖尾：每鬼 stinger 可听时长稳定在约 0.75~1.0s
      fxTone('sine', 58, 30, 1.0, 0.085, t + 0.16, 0.06, 0.22);
      fxNoise(0.94, 0.05, 'lowpass', 260, 70, 0.9, t + 0.2, 0.06, 0.24);
      fxTone('sine', 4200, 3500, 0.72, 0.015, t + 0.26, 0.06, 0.16);
      fxNoise(0.66, 0.025, 'bandpass', 1800, 600, 1.6, t + 0.25, 0.08, 0.1);
    } catch (e) {}
    outNode = prevOut;
    setTimeout(function () { try { g.disconnect(); } catch (e) {} }, 1900);
  }

  // ---- 音乐图 / 声部调度 --------------------------------------------------
  function startMusic() {
    music = { bus: null, sums: {}, voices: {}, timer: null, toneLow: null, toneHigh: null, lastAttackGain: null };
    var bus = ctx.createGain();
    bus.gain.value = 1.1;
    bus.connect(master);
    music.bus = bus;
    var names = ['scene', 'ghost', 'hunt', 'candle', 'ending', 'attack'];
    for (var i = 0; i < names.length; i++) {
      var g = ctx.createGain(); g.gain.value = 0; g.connect(bus); music.sums[names[i]] = g;
    }
    // 仅场景层走白天/夜晚音色：白天少低频更亮，夜晚冷一点。
    var lo = ctx.createBiquadFilter(); lo.type = 'lowshelf'; lo.frequency.value = 190; lo.gain.value = 0;
    var hi = ctx.createBiquadFilter(); hi.type = 'highshelf'; hi.frequency.value = 2200; hi.gain.value = 0;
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
    if (music.voices[slot]) mStopVoice(slot, 0.28);
    var g = ctx.createGain();
    g.gain.value = 0;
    g.connect(sumNode);
    var t = now();
    try {
      g.gain.setValueAtTime(0, t);
      g.gain.linearRampToValueAtTime(1, t + (fadeIn == null ? 0.42 : fadeIn));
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
    var t = now();
    var f = fade == null ? 0.35 : fade;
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

  // 按状态变化更新声部与层增益；幂等（同状态重复调用不重启任何声部）。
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
      if (!music.voices.scene || music.voices.scene.name !== sceneKey) {
        var vsc = mStartVoice('scene', music.sums.scene, 30 / SCENES[sceneKey].bpm,
          (function (key) { return function (t, step) { mSceneStep(key, t, step); }; })(sceneKey), 0.45);
        if (vsc) vsc.name = sceneKey;
      }
    } else if (music.voices.scene) mStopVoice('scene', 0.4);

    if (ghostActive) {
      if (!music.voices.ghost || music.voices.ghost.name !== ghost) {
        var vgh = mStartVoice('ghost', music.sums.ghost, GHOST_STEP[ghost],
          (function (g) { return function (t, step) { mGhostStep(g, t, step, false); }; })(ghost), 0.45);
        if (vgh) vgh.name = ghost;
      }
    } else if (music.voices.ghost) mStopVoice('ghost', 0.4);

    if (huntActive) {
      if (!music.voices.hunt || music.voices.hunt.name !== ghost) {
        var vhu = mStartVoice('hunt', music.sums.hunt, HUNT_STEP[ghost],
          (function (g) { return function (t, step) { mHuntStep(g, t, step); }; })(ghost), 0.35);
        if (vhu) vhu.name = ghost;
      }
    } else if (music.voices.hunt) mStopVoice('hunt', 0.35);

    if (candleActive) {
      if (!music.voices.candle) mStartVoice('candle', music.sums.candle, 0.42, mCandleStep, 0.5);
    } else if (music.voices.candle) mStopVoice('candle', 0.5);

    if (endingActive) {
      if (!music.voices.ending) mStartVoice('ending', music.sums.ending, 0.4, mEndingStep, 0.5);
    } else if (music.voices.ending) mStopVoice('ending', 0.5);

    if (prev && !prev.candle && candleActive) mCandleStinger();
    var sceneT = 0, ghostT = 0, huntT = 0, candleT = 0, endingT = 0, attackT = 0;
    if (mode === 'hub') sceneT = 1.0;
    else if (mode === 'explore') sceneT = (candle ? 0.4 : 1.0) * (1 - 0.05 * near);
    else if (mode === 'hunt') sceneT = candle ? 0.10 : 0.22;
    else if (mode === 'attack') sceneT = candle ? 0.08 : 0.17;
    if (mode === 'explore' && ghost) ghostT = (candle ? 0.06 : 1.0) * GHOST_GAIN[ghost] * (0.5 + 1.0 * near);
    if (huntActive) huntT = candle ? 0.13 : 1.25;
    if (candleActive) candleT = 1.2;
    if (endingActive) endingT = 1.05;
    if (mode === 'attack') attackT = 1;
    else if (candle && (mode === 'hunt' || mode === 'explore')) attackT = 0.3;

    mSetSum('scene', sceneT, 0.45);
    mSetSum('ghost', ghostT, 0.35);
    mSetSum('hunt', huntT, 0.3);
    mSetSum('candle', candleT, 0.5);
    mSetSum('ending', endingT, 0.5);
    mSetSum('attack', attackT, 0.3);

    mSetParam(music.toneLow.gain, day ? -5.5 : 0, 0.4);
    mSetParam(music.toneHigh.gain, day ? 2.5 : -1.5, 0.4);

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
      nn = Math.max(0, Math.min(1, nn));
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

  function play(name) {
    if (!ctx) return;
    var t = now();
    switch (name) {
      case 'step':      footstep('conc', t); break;
      case 'step_carpet': footstep('carpet', t); break;
      case 'step_tile':   footstep('tile', t); break;
      case 'step_wood':   footstep('wood', t); break;
      case 'step_conc':   footstep('conc', t); break;
      case 'jump':        noise(0.14, 0.085, 'bandpass', 300, 1.2, t, 560); tone('sine', 120, 80, 0.1, 0.05, t); break;
      case 'land':        tone('sine', 92, 46, 0.13, 0.24, t); noise(0.07, 0.16, 'lowpass', 300, 0.8, t); break;
      case 'paper':       noise(0.22, 0.07, 'bandpass', 2200, 0.9, t, 3800); noise(0.16, 0.05, 'highpass', 3400, 0.7, t + 0.05); break;
      case 'stamp':       tone('sine', 160, 52, 0.15, 0.5, t); noise(0.07, 0.22, 'bandpass', 900, 1.2, t); break;
      case 'blip':      tone('sine', 660, 520, 0.09, 0.09, t); break;
      case 'ui_tick':    tone('sine', 900, 760, 0.045, 0.032, t); noise(0.018, 0.03, 'highpass', 3600, 0.8, t); break;
      case 'click':     noise(0.035, 0.2, 'highpass', 2400, 0.8, t); break;
      case 'torch_click':
        // 手电尾盖机械开关清脆两段咔哒
        noise(0.018, 0.24, 'highpass', 3200, 0.9, t);
        tone('triangle', 1850, 1240, 0.028, 0.08, t);
        noise(0.016, 0.16, 'bandpass', 2400, 1.8, t + 0.022);
        break;
      case 'torch_slap':
        // 拍打金属手电筒身 + 钨丝接触重亮滋啦声
        tone('sine', 138, 64, 0.11, 0.42, t);
        noise(0.045, 0.34, 'bandpass', 880, 1.2, t);
        tone('sine', 142, 68, 0.09, 0.32, t + 0.12);
        noise(0.04, 0.28, 'bandpass', 960, 1.3, t + 0.12);
        noise(0.18, 0.12, 'bandpass', 2600, 2.4, t + 0.16, 1600);
        break;
      case 'glass_step':
        // 踩碎地面玻璃渣的清脆刺耳声
        noise(0.055, 0.28, 'highpass', 4200, 0.9, t);
        tone('sine', 6400, 5800, 0.07, 0.05, t);
        tone('sine', 7900, 7200, 0.055, 0.04, t + 0.015);
        noise(0.09, 0.18, 'bandpass', 5200, 2.2, t + 0.025, 2800);
        break;
      case 'eye_on':
        // 鬼眼睁开：阴冷心跳闷震 + 潮湿渗骨低频颤鸣 + 尖细耳鸣
        tone('sine', 78, 42, 0.38, 0.34, t);
        noise(0.42, 0.16, 'bandpass', 320, 2.4, t, 1180);
        tone('triangle', 196, 184, 0.46, 0.07, t + 0.02);
        tone('sine', 1840, 1790, 0.38, 0.025, t + 0.04);
        break;
      case 'eye_up':
        // 鬼眼叠加：多睁一只眼——更沉的血肉搏动 + 不协和三全音阴寒共鸣
        tone('sine', 96, 36, 0.34, 0.40, t);
        tone('sawtooth', 146.8, 138.6, 0.38, 0.09, t + 0.01);
        tone('sine', 207.6, 198, 0.42, 0.075, t + 0.02);
        noise(0.32, 0.18, 'bandpass', 580, 2.8, t, 1850);
        break;
      case 'eye_off':
        noise(0.30, 0.10, 'bandpass', 960, 1.8, t, 160);
        tone('sine', 260, 74, 0.32, 0.12, t);
        break;
      case 'blink':
        // 四层鬼域·缩地成寸：猩红空间折叠瞬移
        tone('sine', 120, 42, 0.24, 0.38, t);
        noise(0.22, 0.22, 'bandpass', 1800, 2.2, t, 280);
        tone('triangle', 420, 140, 0.18, 0.12, t + 0.01);
        break;
      case 'heartbeat':
        tone('sine', 62, 40, 0.16, 0.55, t);
        tone('sine', 56, 36, 0.18, 0.4, t + 0.24);
        break;
      case 'whisper':
        // 贴耳阴冷低语：双层带通气声 + 冰冷耳鸣底音
        noise(0.95, 0.11, 'bandpass', 560, 4.2, t, 1480);
        noise(0.75, 0.075, 'bandpass', 1920, 4.8, t + 0.12, 680);
        tone('sine', 2480, 2360, 0.68, 0.018, t + 0.06);
        break;
      case 'vanish':
        noise(0.5, 0.08, 'bandpass', 900, 2.2, t, 220);
        tone('sine', 240, 90, 0.4, 0.07, t);
        break;
      case 'windup':
        tone('sawtooth', 130, 420, 0.32, 0.16, t);
        noise(0.32, 0.12, 'bandpass', 500, 1.2, t, 1700);
        break;
      case 'stab':
        // 棺材钉：沉重铁钉贯体闷击 + 生铁锐鸣 + 灵异死机低频余震
        tone('sine', 112, 34, 0.42, 0.65, t);
        noise(0.055, 0.46, 'highpass', 2400, 0.7, t);
        tone('triangle', 1480, 420, 0.18, 0.14, t);
        tone('sine', 2140, 1890, 0.34, 0.055, t + 0.02);
        noise(0.14, 0.24, 'bandpass', 620, 1.3, t + 0.01, 220);
        break;
      case 'box_hold':
        // 黄金盒蓄力扣盖：厚重纯金盒盖摩擦按压声
        noise(0.24, 0.15, 'bandpass', 540, 2.2, t, 860);
        tone('sine', 148, 122, 0.26, 0.14, t);
        tone('triangle', 460, 410, 0.18, 0.05, t + 0.03);
        break;
      case 'item_cloak':
        // 血衣：厚重湿冷布料甩开披身 + 压抑低频包覆
        noise(0.34, 0.24, 'bandpass', 420, 1.1, t, 920);
        noise(0.42, 0.14, 'lowpass', 320, 0.9, t + 0.08, 150);
        tone('sine', 105, 62, 0.45, 0.18, t + 0.04);
        break;
      case 'item_coin':
        // 古铜钱：弹指掷出 + 落地三连清脆金属弹跳叮当
        noise(0.04, 0.12, 'highpass', 3400, 0.8, t);
        tone('sine', 3420, 3360, 0.22, 0.09, t + 0.09);
        tone('triangle', 5180, 5020, 0.14, 0.045, t + 0.09);
        tone('sine', 3480, 3410, 0.17, 0.07, t + 0.22);
        tone('triangle', 5260, 5140, 0.10, 0.035, t + 0.22);
        tone('sine', 3440, 3390, 0.13, 0.045, t + 0.31);
        break;
      case 'item_skin':
        // 人皮纸：干枯羊皮卷沙沙展开 + 阴冷渗墨低频蠕动
        noise(0.32, 0.16, 'bandpass', 2100, 1.1, t, 3600);
        noise(0.24, 0.10, 'highpass', 3200, 0.8, t + 0.12);
        noise(0.65, 0.08, 'bandpass', 480, 3.8, t + 0.14, 1280);
        tone('sine', 168, 124, 0.55, 0.09, t + 0.16);
        break;
      case 'item_charm':
        // 镇魂符：黄纸“啪”贴合闷拍 + 阴火嗤燃定身震颤
        noise(0.04, 0.42, 'bandpass', 1400, 1.0, t);
        tone('sine', 150, 58, 0.22, 0.34, t);
        noise(0.36, 0.18, 'highpass', 2200, 1.2, t + 0.04, 900);
        tone('triangle', 640, 520, 0.32, 0.08, t + 0.05);
        break;
      case 'item_incense':
        // 引魂香：火星点香细碎噼啪 + 青烟阴风升腾
        noise(0.08, 0.28, 'highpass', 3200, 0.9, t);
        noise(0.14, 0.14, 'bandpass', 1900, 1.4, t + 0.06, 2800);
        noise(0.95, 0.11, 'bandpass', 380, 2.8, t + 0.12, 920);
        tone('sine', 246, 218, 0.75, 0.055, t + 0.14);
        break;
      case 'item_white_candle':
        // 白鬼烛：阴冷倒吸黑火骤燃 + 远处群鬼共鸣低嗡
        noise(0.26, 0.36, 'bandpass', 1200, 1.5, t, 260);
        tone('sawtooth', 92, 54, 0.85, 0.16, t + 0.05);
        tone('sine', 66, 48, 1.1, 0.26, t + 0.08);
        noise(0.75, 0.12, 'lowpass', 520, 1.2, t + 0.12, 180);
        break;
      case 'item_musicbox':
        // 八音盒：发条拧紧咔哒 + 略微走音的冰冷金属音梳六音起调
        noise(0.03, 0.24, 'highpass', 2800, 0.9, t);
        tone('sine', 1046.5, 1040, 0.42, 0.085, t + 0.07);
        tone('sine', 1244.5, 1236, 0.42, 0.08, t + 0.25);
        tone('sine', 1568.0, 1556, 0.48, 0.08, t + 0.43);
        tone('sine', 1480.0, 1468, 0.44, 0.075, t + 0.63);
        tone('sine', 1244.5, 1235, 0.52, 0.075, t + 0.81);
        tone('sine', 987.8, 976, 0.85, 0.085, t + 1.01);
        tone('triangle', 2093, 2070, 0.24, 0.025, t + 0.07);
        tone('triangle', 3136, 3100, 0.24, 0.02, t + 0.43);
        break;
      case 'item_porcelain':
        // 鬼瓷替伤：青花瓷胎清脆开裂“咔嚓” + 高频瓷片震颤
        noise(0.03, 0.45, 'highpass', 3600, 0.7, t);
        tone('triangle', 2860, 2240, 0.16, 0.11, t);
        tone('sine', 4120, 3680, 0.26, 0.075, t + 0.02);
        noise(0.08, 0.22, 'bandpass', 4800, 2.0, t + 0.04, 2400);
        tone('sine', 1940, 1620, 0.18, 0.055, t + 0.07);
        break;
      case 'item_doll':
        // 替死娃娃：干裂木偶/布偶撕碎 + 沉闷气爆震退厉鬼
        noise(0.18, 0.34, 'bandpass', 1100, 1.4, t, 460);
        tone('sawtooth', 260, 92, 0.34, 0.16, t);
        tone('sine', 88, 36, 0.55, 0.44, t + 0.04);
        noise(0.45, 0.16, 'lowpass', 620, 1.2, t + 0.08, 160);
        break;
      case 'candle':
        noise(0.08, 0.22, 'highpass', 2100, 0.8, t);
        tone('sine', 392, 392, 0.9, 0.07, t + 0.05);
        tone('sine', 587, 587, 1.1, 0.05, t + 0.12);
        break;
      case 'ignite':
        // 红鬼烛点燃：火柴擦燃（嚓）+ 幽绿阴火骤然窜起（呼）+ 阴森小二度低鸣（去掉欢快大三和弦感）
        noise(0.08, 0.52, 'highpass', 2800, 0.8, t);
        noise(0.32, 0.36, 'bandpass', 280, 1.5, t + 0.05, 1420);
        noise(0.95, 0.13, 'bandpass', 740, 1.1, t + 0.14, 420);
        tone('sine', 146.8, 138.6, 0.72, 0.11, t + 0.07);
        tone('triangle', 311.1, 293.7, 0.65, 0.045, t + 0.14);
        break;
      case 'candle_out':
        // 吹灭：一口气 + 余烟
        noise(0.4, 0.3, 'bandpass', 520, 1.1, t, 220);
        noise(0.22, 0.12, 'highpass', 1900, 0.8, t + 0.06);
        break;
      case 'ward':
        // 鬼烛护体：火苗爆开 + 钟鸣
        noise(0.4, 0.24, 'bandpass', 480, 1.4, t, 1900);
        tone('sine', 523, 523, 0.6, 0.12, t);
        tone('sine', 784, 784, 0.9, 0.09, t + 0.05);
        tone('sine', 135, 60, 0.4, 0.35, t);
        break;
      case 'clock_start':
        // 五层停时：低频冲击 + 金属余响 + 上弦 + 擒纵加速；随后由 updateClockAudio 每秒报时。
        clockStart(t);
        break;
      case 'clock_tick':
        clockStrike(t, { pitch: 1720, low: 176, vol: 0.245, snap: 0.25, thump: 0.185, body: 0.15, ring: 0.085, echoAt: 0.032 });
        break;
      case 'clock_tock':
        clockStrike(t, { pitch: 1080, low: 132, vol: 0.275, snap: 0.225, thump: 0.21, body: 0.2, ring: 0.11, echoAt: 0.038 });
        break;
      case 'clock_tick_final':
        clockTickFinal(t);
        break;
      case 'clock_end':
        clockEnd(t);
        break;
      case 'clock_rewind_self':
        // 回溯自身：约 1.45 秒的倒拨擒纵 + 下行回卷 + 落锁。
        clockRewindSelf(t);
        break;
      case 'clock_rewind_big':
        // 大回溯：约 2 秒的重型倒卷擒纵 + 下行回卷 + 重落锁。
        clockRewindBig(t);
        break;
      case 'mcreak':
        // 假人挪动：塑料/木头 嘎吱
        tone('sawtooth', 760, 520, 0.09, 0.05, t);
        noise(0.1, 0.06, 'bandpass', 950, 3.5, t);
        break;
      case 'tear':
        noise(1.6, 0.16, 'bandpass', 300, 2.5, t, 2200);
        tone('sine', 220, 660, 1.4, 0.12, t);
        break;
      case 'seal':
        // 黄金盒落锁焊封：沉重金属盖合死 + 锁扣咔哒 + 灵异真空收敛
        tone('sine', 120, 44, 0.36, 0.48, t);
        noise(0.045, 0.32, 'bandpass', 1800, 1.2, t);
        tone('triangle', 580, 410, 0.18, 0.11, t + 0.08);
        noise(0.035, 0.28, 'highpass', 2900, 0.9, t + 0.11);
        tone('sine', 330, 220, 0.65, 0.09, t + 0.14);
        tone('sine', 495, 488, 0.75, 0.055, t + 0.18);
        break;
      case 'hit':
        tone('sawtooth', 180, 45, 0.5, 0.34, t);
        tone('sine', 60, 30, 0.7, 0.58, t);
        noise(0.45, 0.3, 'lowpass', 900, 1, t, 140);
        break;
      case 'death':
        tone('sawtooth', 230, 42, 1.3, 0.3, t);
        tone('sine', 60, 30, 1.4, 0.5, t);
        noise(0.9, 0.15, 'lowpass', 500, 1, t, 120);
        break;
      case 'creak':     creak(); break;
      case 'warn':      tone('square', 880, 660, 0.10, 0.05, t); break;
      case 'thud':      tone('sine', 110, 45, 0.3, 0.7, t); noise(0.12, 0.2, 'lowpass', 300, 1, t); break;
      case 'knock':
        // 敲门：三下闷响
        tone('sine', 96, 54, 0.16, 0.5, t);
        noise(0.08, 0.22, 'lowpass', 420, 1.2, t);
        tone('sine', 96, 54, 0.16, 0.45, t + 0.3);
        noise(0.08, 0.2, 'lowpass', 420, 1.2, t + 0.3);
        tone('sine', 100, 56, 0.18, 0.5, t + 0.6);
        noise(0.1, 0.24, 'lowpass', 400, 1.2, t + 0.6);
        break;
      case 'mirror':
        // 鬼镜：冰冷古镜嗡鸣 + 镜面水纹倒流泛音 + 玻璃细裂
        tone('sine', 1440, 620, 0.58, 0.085, t);
        tone('triangle', 880, 1380, 0.46, 0.065, t + 0.1);
        tone('sine', 2640, 2410, 0.34, 0.04, t + 0.18);
        noise(0.42, 0.09, 'highpass', 3000, 1.5, t, 1600);
        noise(0.04, 0.16, 'highpass', 4600, 0.8, t + 0.22);
        break;
      // ---- v4：11 种鬼的袭击预警 pre_<kind>（0.25~0.6s，可区分） ----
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
      // ---- v4：12 种鬼的命中袭击 strike_<kind>（0.5~1.2s，比 pre 重） ----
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
      // ---- v4：环境随机单次声（短、克制） ----
      case 'amb_pipe':  ambPipe(t); break;
      case 'amb_drip':  ambDrip(t); break;
      case 'amb_buzz':  ambBuzz(t); break;
      case 'amb_creak': ambCreak(t); break;
      case 'amb_radio': ambRadio(t); break;
      // ---- 柴刀（v4.1）：出鞘 / 空挥 / 砍入媒介 / 反噬 ----
      case 'knife_draw':     knifeDraw(t); break;
      case 'knife_swing':    knifeSwing(t); break;
      case 'knife_cut':      knifeCut(t); break;
      case 'knife_backlash': knifeBacklash(t); break;
      default: break;
    }
  }

  // 脚步：鞋底闷响 + 地面材质反射 + 高频擦地；随材质/随机微差
  function footstep(mat, t) {
    if (mat === 'tile') {
      noise(0.045, 0.11, 'bandpass', 1450 + Math.random() * 320, 1.4, t);
      noise(0.03, 0.055, 'highpass', 3200 + Math.random() * 600, 0.8, t);
      tone('sine', 195 + Math.random() * 30, 110, 0.05, 0.05, t);
    } else if (mat === 'wood') {
      noise(0.08, 0.11, 'bandpass', 420 + Math.random() * 120, 1.6, t);
      tone('sine', 96 + Math.random() * 16, 62, 0.10, 0.09, t);
      if (Math.random() < 0.24) noise(0.18, 0.032, 'bandpass', 860 + Math.random() * 220, 7, t + 0.02);
    } else if (mat === 'carpet') {
      noise(0.055, 0.05, 'lowpass', 230, 0.7, t);
      tone('sine', 70, 50, 0.05, 0.035, t);
    } else {
      noise(0.065, 0.10, 'bandpass', 760 + Math.random() * 220, 1.0, t);
      tone('sine', 72, 46, 0.09, 0.07, t);
    }
  }
  function step(mat) {
    if (!ctx) return;
    play(mat === 'carpet' ? 'step_carpet' : mat === 'tile' ? 'step_tile' : mat === 'wood' ? 'step_wood' : mat === 'conc' ? 'step_conc' : 'step');
  }
  // ---- 八音盒持续诅咒旋律（金属音梳循环；剩余 <=8 秒时走音变慢并混入压迫心跳） ----
  var mbTimer = null, mbStep = 0, mbRemain = 0, mbOn = false;
  var MB_NOTES = [1046.5, 1244.5, 1568.0, 1480.0, 1244.5, 987.8, 1174.7, 1046.5, 880.0, 987.8, 1244.5, 1174.7];
  function mbPluck() {
    if (!mbOn || !ctx || muted) return;
    var t = now();
    var urgent = mbRemain > 0 && mbRemain <= 8;
    var f0 = MB_NOTES[mbStep % MB_NOTES.length];
    mbStep++;
    var det = urgent ? (0.955 + Math.sin(mbStep * 1.7) * 0.028) : (0.994 + Math.sin(mbStep * 0.9) * 0.006);
    var freq = f0 * det;
    tone('sine', freq, freq * (urgent ? 0.985 : 0.996), urgent ? 0.62 : 0.45, urgent ? 0.068 : 0.052, t);
    tone('triangle', freq * 2.0, freq * 1.98, 0.22, 0.016, t);
    if (urgent && (mbStep % 2 === 0)) tone('sine', 58, 38, 0.32, 0.14, t);
  }
  function setMusicBox(active, remainSec) {
    mbRemain = remainSec || 0;
    var on = !!(active && remainSec > 0);
    if (on === mbOn) return;
    mbOn = on;
    if (mbTimer) { clearInterval(mbTimer); mbTimer = null; }
    if (on) {
      mbStep = 0;
      mbTimer = setInterval(mbPluck, 430);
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
