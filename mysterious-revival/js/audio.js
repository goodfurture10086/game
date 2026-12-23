/* 神秘复苏 · 第七中学：鬼敲门 —— WebAudio 实时合成音频（无任何音频文件） */
window.MR = window.MR || {};

MR.Audio = (function () {
  'use strict';
  var ctx = null, master = null, noiseBuf = null;
  var muted = false, tension = 0, tensionNode = null, droneGain = null;

  function init() {
    if (ctx) {
      if (ctx.state === 'suspended') { try { ctx.resume(); } catch (e) {} }
      return;
    }
    var AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    try {
      ctx = new AC();
    } catch (e) { ctx = null; return; }
    master = ctx.createGain();
    master.gain.value = muted ? 0 : 0.85;
    master.connect(ctx.destination);

    noiseBuf = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
    var d = noiseBuf.getChannelData(0);
    for (var i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;

    startDrone();
  }

  function now() { return ctx ? ctx.currentTime : 0; }

  function startDrone() {
    droneGain = ctx.createGain();
    droneGain.gain.value = 0.055;
    droneGain.connect(master);

    // 两个低频振荡 + 低频噪声
    var o1 = ctx.createOscillator(); o1.type = 'sine'; o1.frequency.value = 46;
    var g1 = ctx.createGain(); g1.gain.value = 0.5; o1.connect(g1); g1.connect(droneGain); o1.start();

    var o2 = ctx.createOscillator(); o2.type = 'sine'; o2.frequency.value = 69.2;
    var g2 = ctx.createGain(); g2.gain.value = 0.22; o2.connect(g2); g2.connect(droneGain); o2.start();

    // 缓慢呼吸
    var lfo = ctx.createOscillator(); lfo.type = 'sine'; lfo.frequency.value = 0.07;
    var lg = ctx.createGain(); lg.gain.value = 0.03;
    lfo.connect(lg); lg.connect(droneGain.gain); lfo.start();

    // 暗噪声
    var nz = ctx.createBufferSource(); nz.buffer = noiseBuf; nz.loop = true;
    var lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 240;
    var ng = ctx.createGain(); ng.gain.value = 0.05;
    nz.connect(lp); lp.connect(ng); ng.connect(droneGain); nz.start();

    // 紧张层（敲门开始后逐渐出现）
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
    tension = Math.max(0, Math.min(1, v));
    if (tensionNode) {
      try {
        tensionNode.gain.cancelScheduledValues(now());
        tensionNode.gain.linearRampToValueAtTime(0.055 * tension, now() + 0.6);
      } catch (e) {}
    }
  }

  function toggleMute() {
    muted = !muted;
    if (master) master.gain.value = muted ? 0 : 0.85;
    return muted;
  }

  // ---- 基础音色 ----
  function tone(type, f0, f1, dur, peak, when, curve) {
    if (!ctx) return;
    var t = (when || now());
    var o = ctx.createOscillator(); o.type = type;
    o.frequency.setValueAtTime(f0, t);
    if (f1 && f1 !== f0) o.frequency.exponentialRampToValueAtTime(Math.max(1, f1), t + dur);
    var g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(Math.max(0.0002, peak), t + 0.012);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g); g.connect(master);
    o.start(t); o.stop(t + dur + 0.05);
  }

  function noise(dur, peak, filtType, freq, q, when, sweepTo) {
    if (!ctx) return;
    var t = (when || now());
    var nz = ctx.createBufferSource(); nz.buffer = noiseBuf;
    nz.loop = true;
    var f = ctx.createBiquadFilter();
    f.type = filtType || 'bandpass';
    f.frequency.setValueAtTime(freq || 600, t);
    if (sweepTo) f.frequency.exponentialRampToValueAtTime(sweepTo, t + dur);
    f.Q.value = q || 1;
    var g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(Math.max(0.0002, peak || 0.2), t + 0.01);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    nz.connect(f); f.connect(g); g.connect(master);
    nz.start(t); nz.stop(t + dur + 0.05);
  }

  // 敲门：主声 + 回声
  function knock(n) {
    if (!ctx) return;
    var t = now();
    for (var k = 0; k < 2; k++) {
      var tt = t + k * 0.27;
      var g = ctx.createGain();
      g.gain.setValueAtTime(0.0001, tt);
      g.gain.exponentialRampToValueAtTime(k ? 0.30 : 0.88, tt + 0.012);
      g.gain.exponentialRampToValueAtTime(0.0001, tt + 0.40);
      g.connect(master);
      var o = ctx.createOscillator(); o.type = 'sine';
      o.frequency.setValueAtTime(150, tt);
      o.frequency.exponentialRampToValueAtTime(52, tt + 0.16);
      o.connect(g); o.start(tt); o.stop(tt + 0.5);

      var nz = ctx.createBufferSource(); nz.buffer = noiseBuf; nz.loop = true;
      var bf = ctx.createBiquadFilter(); bf.type = 'bandpass'; bf.frequency.value = 185; bf.Q.value = 1.2;
      var ng = ctx.createGain();
      ng.gain.setValueAtTime(0.0001, tt);
      ng.gain.exponentialRampToValueAtTime(k ? 0.10 : 0.38, tt + 0.008);
      ng.gain.exponentialRampToValueAtTime(0.0001, tt + 0.15);
      nz.connect(bf); bf.connect(ng); ng.connect(master);
      nz.start(tt); nz.stop(tt + 0.2);
    }
    if (n >= 2) {
      tone('triangle', 36, 30, 1.1, 0.5, t);
    }
  }

  // 门轴 / 木板呻吟
  function creak() {
    if (!ctx) return;
    var t = now();
    for (var i = 0; i < 3; i++) {
      tone('sawtooth', 90 + i * 8, 58 + i * 5, 0.55 + i * 0.1, 0.07, t + i * 0.34);
    }
    noise(0.9, 0.08, 'bandpass', 380, 2.5, t, 240);
  }

  function play(name) {
    if (!ctx) return;
    var t = now();
    switch (name) {
      case 'step':      noise(0.07, 0.09, 'lowpass', 420, 0.8, t); break;
      case 'step2':     noise(0.09, 0.07, 'lowpass', 300, 0.8, t); break;
      case 'blip':      tone('sine', 660, 520, 0.09, 0.10, t); break;
      case 'click':     noise(0.035, 0.22, 'highpass', 2400, 0.8, t); break;
      case 'eye_on':
        noise(0.45, 0.14, 'bandpass', 240, 1.6, t, 1600);
        tone('sine', 170, 760, 0.45, 0.10, t);
        break;
      case 'eye_off':
        noise(0.3, 0.09, 'bandpass', 1200, 1.6, t, 200);
        tone('sine', 520, 140, 0.3, 0.08, t);
        break;
      case 'heartbeat':
        tone('sine', 62, 40, 0.16, 0.55, t);
        tone('sine', 56, 36, 0.18, 0.42, t + 0.24);
        break;
      case 'creak':     creak(); break;
      case 'warn':      tone('square', 880, 660, 0.10, 0.05, t); break;
      case 'thud':      tone('sine', 110, 45, 0.3, 0.7, t); noise(0.12, 0.2, 'lowpass', 300, 1, t); break;
      case 'seal':
        tone('sine', 392, 392, 0.7, 0.12, t);
        tone('sine', 523, 523, 0.9, 0.10, t + 0.14);
        tone('sine', 784, 784, 1.2, 0.06, t + 0.3);
        noise(0.6, 0.04, 'highpass', 3000, 0.7, t + 0.2);
        break;
      case 'death':
        tone('sawtooth', 230, 42, 1.3, 0.32, t);
        tone('sine', 60, 30, 1.4, 0.5, t);
        noise(0.9, 0.16, 'lowpass', 500, 1, t, 120);
        break;
      default: break;
    }
  }

  return {
    init: init,
    play: play,
    knock: knock,
    setTension: setTension,
    toggleMute: toggleMute,
    isMuted: function () { return muted; }
  };
})();
