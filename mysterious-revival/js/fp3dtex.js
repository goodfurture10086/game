/* 神秘复苏 · 真 3D 高清程序贴图（256×256）—— 只给 fp3d.js 用
   不引任何外部素材：全部用 Canvas 2D + 周期性噪声现场生成，可无缝平铺。
   对外：MR.FP3DTEX.wall(id) / furn(id, part) / floor(theme, mill) / ceil() / door(id, part) / glow() */
window.MR = window.MR || {};
MR.FP3DTEX = (function () {
  'use strict';
  var S = 256;

  function mk(w, h) { var c = document.createElement('canvas'); c.width = w || S; c.height = h || S; return c; }
  function c8(v) { return v < 0 ? 0 : v > 255 ? 255 : v; }
  function RNG(seed) { var s = (seed >>> 0) || 1; return function () { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; }; }
  function rgb(r, g, b) { return 'rgb(' + (r | 0) + ',' + (g | 0) + ',' + (b | 0) + ')'; }
  function rgba(r, g, b, a) { return 'rgba(' + (r | 0) + ',' + (g | 0) + ',' + (b | 0) + ',' + a + ')'; }

  // 周期性 value-noise fbm → Float32Array(S*S)，值域约 0..1，无缝
  function fbm(seed, octs, baseN) {
    var out = new Float32Array(S * S), amp = 1, tot = 0, n = baseN || 4, rnd = RNG(seed), o, i;
    for (o = 0; o < octs; o++) {
      var g = new Float32Array(n * n);
      for (i = 0; i < g.length; i++) g[i] = rnd();
      var step = n / S;
      for (var y = 0; y < S; y++) {
        var fy = y * step, y0 = Math.floor(fy), ty = fy - y0; ty = ty * ty * (3 - 2 * ty);
        var y0m = y0 % n, y1m = (y0 + 1) % n;
        for (var x = 0; x < S; x++) {
          var fx = x * step, x0 = Math.floor(fx), tx = fx - x0; tx = tx * tx * (3 - 2 * tx);
          var x0m = x0 % n, x1m = (x0 + 1) % n;
          var a = g[y0m * n + x0m], b = g[y0m * n + x1m], c = g[y1m * n + x0m], d = g[y1m * n + x1m];
          out[y * S + x] += (a + (b - a) * tx + (c - a) * ty + (a - b - c + d) * tx * ty) * amp;
        }
      }
      tot += amp; amp *= 0.55; n *= 2;
      if (n >= S) break;
    }
    for (i = 0; i < out.length; i++) out[i] /= tot;
    return out;
  }

  // 用噪声场调制整张图：m = 1 + (f-0.5)*strength + bias；再叠细颗粒
  function shade(x, field, strength, bias, seed, grain) {
    var im = x.getImageData(0, 0, S, S), d = im.data, rnd = RNG(seed || 7);
    for (var p = 0; p < S * S; p++) {
      var f = field ? field[p] : 0.5;
      var m = 1 + (f - 0.5) * strength + (bias || 0);
      var gr = grain ? (rnd() - 0.5) * grain : 0;
      d[p * 4] = c8(d[p * 4] * m + gr); d[p * 4 + 1] = c8(d[p * 4 + 1] * m + gr); d[p * 4 + 2] = c8(d[p * 4 + 2] * m + gr * 0.9);
    }
    x.putImageData(im, 0, 0);
  }

  // 渐变叠层：y0→y1 之间从 alpha a0 渐变到 a1
  function vgrad(x, y0, y1, r, g, b, a0, a1) {
    var lg = x.createLinearGradient(0, y0, 0, y1);
    lg.addColorStop(0, rgba(r, g, b, a0)); lg.addColorStop(1, rgba(r, g, b, a1));
    x.fillStyle = lg; x.fillRect(0, Math.min(y0, y1), S, Math.abs(y1 - y0));
  }
  function hgrad(x, x0, x1, r, g, b, a0, a1) {
    var lg = x.createLinearGradient(x0, 0, x1, 0);
    lg.addColorStop(0, rgba(r, g, b, a0)); lg.addColorStop(1, rgba(r, g, b, a1));
    x.fillStyle = lg; x.fillRect(Math.min(x0, x1), 0, Math.abs(x1 - x0), S);
  }
  function blotch(x, rnd, n, col, aMin, aMax, rMin, rMax) {
    for (var i = 0; i < n; i++) {
      var px = rnd() * S, py = rnd() * S, rr = rMin + rnd() * (rMax - rMin), a = aMin + rnd() * (aMax - aMin);
      var g = x.createRadialGradient(px, py, 0, px, py, rr);
      g.addColorStop(0, rgba(col[0], col[1], col[2], a)); g.addColorStop(1, rgba(col[0], col[1], col[2], 0));
      x.fillStyle = g; x.fillRect(px - rr, py - rr, rr * 2, rr * 2);
    }
  }
  function crack(x, rnd, x0, y0, len, col, lw) {
    x.strokeStyle = col || 'rgba(16,18,14,0.55)'; x.lineWidth = lw || 0.8;
    x.beginPath(); x.moveTo(x0, y0);
    var cx = x0, cy = y0, steps = Math.max(3, len / 12 | 0);
    for (var i = 0; i < steps; i++) { cx += (rnd() - 0.5) * 14; cy += len / steps * (0.6 + rnd() * 0.6); x.lineTo(cx, cy); }
    x.stroke();
  }
  function drips(x, rnd, n, col, aMax) {
    for (var i = 0; i < n; i++) {
      var sx = rnd() * S, sy = rnd() * S * 0.5, len = 20 + rnd() * 110, w = 1 + rnd() * 4;
      var lg = x.createLinearGradient(0, sy, 0, sy + len);
      lg.addColorStop(0, rgba(col[0], col[1], col[2], aMax)); lg.addColorStop(1, rgba(col[0], col[1], col[2], 0));
      x.fillStyle = lg; x.fillRect(sx, sy, w, len);
    }
  }

  var cache = {};
  function C(key, fn) { if (!cache[key]) cache[key] = fn(); return cache[key]; }

  // =====================================================================
  //  墙（1 格 = 1×1 世界单位，整面贴一张 256×256）
  // =====================================================================
  var wallInfo = {}; // id → { cv, rough, metal, color }

  function wallPlaster() {
    return C('w1', function () {
      var c = mk(), x = c.getContext('2d'), r = RNG(101), i;
      x.fillStyle = '#727769'; x.fillRect(0, 0, S, S);
      // 抹灰批刀痕
      for (i = 0; i < 46; i++) {
        x.save(); x.translate(r() * S, r() * S); x.rotate((r() - 0.5) * 1.0);
        x.fillStyle = rgba(r() < 0.5 ? 54 : 138, r() < 0.5 ? 60 : 142, r() < 0.5 ? 52 : 126, (0.035 + r() * 0.06).toFixed(3));
        x.fillRect(-40 - r() * 50, -5 - r() * 9, 80 + r() * 90, 6 + r() * 14);
        x.restore();
      }
      // 墙裙（下 38%）
      var wy = Math.round(S * 0.62);
      x.fillStyle = '#3c5147'; x.fillRect(0, wy, S, S - wy);
      for (i = 0; i < 34; i++) { x.fillStyle = rgba(r() < 0.5 ? 26 : 76, r() < 0.5 ? 40 : 100, r() < 0.5 ? 34 : 86, (0.05 + r() * 0.09).toFixed(3)); x.fillRect(0, wy + 2 + r() * (S - wy - 6), S, 1 + r() * 3); }
      // 墙裙上沿压条 + 阴影
      x.fillStyle = 'rgba(18,26,22,0.8)'; x.fillRect(0, wy - 5, S, 5);
      x.fillStyle = 'rgba(178,192,166,0.22)'; x.fillRect(0, wy, S, 2);
      x.fillStyle = 'rgba(14,22,18,0.55)'; x.fillRect(0, wy + 2, S, 3);
      // 墙裙掉漆小口
      for (i = 0; i < 16; i++) { x.fillStyle = 'rgba(118,120,106,0.55)'; var px = r() * S, py = wy + 6 + r() * (S - wy - 12); x.beginPath(); x.ellipse(px, py, 2 + r() * 6, 1 + r() * 3, r() * 3, 0, 6.3); x.fill(); }
      // 水渍往下淌（停在墙裙上沿）
      for (i = 0; i < 9; i++) {
        var sx = r() * S, sy = 2 + r() * 24, len = 40 + r() * 110, w = 1.5 + r() * 5, ey = Math.min(wy - 2, sy + len);
        var lg = x.createLinearGradient(0, sy, 0, ey);
        lg.addColorStop(0, 'rgba(20,26,20,0.42)'); lg.addColorStop(1, 'rgba(20,26,20,0)');
        x.fillStyle = lg; x.fillRect(sx, sy, w, ey - sy);
      }
      // 裂缝
      for (i = 0; i < 4; i++) crack(x, r, r() * S, r() * wy * 0.55, 40 + r() * 80, 'rgba(16,20,16,0.5)', 0.7 + r() * 0.8);
      // 顶 / 底积灰
      vgrad(x, 0, 54, 8, 10, 8, 0.46, 0);
      vgrad(x, S - 52, S, 8, 12, 9, 0, 0.66);
      hgrad(x, 0, 16, 0, 0, 0, 0.22, 0); hgrad(x, S - 16, S, 0, 0, 0, 0.22, 0);
      shade(x, fbm(11, 4, 4), 0.24, -0.07, 3, 10);
      return c;
    });
  }

  function wallConcrete() {
    return C('w2', function () {
      var c = mk(), x = c.getContext('2d'), r = RNG(202), i;
      x.fillStyle = '#5d605c'; x.fillRect(0, 0, S, S);
      // 模板缝
      x.fillStyle = 'rgba(24,26,24,0.6)'; x.fillRect(0, S / 2 - 1, S, 2); x.fillRect(S / 2 - 1, 0, 2, S);
      x.fillStyle = 'rgba(160,162,156,0.14)'; x.fillRect(0, S / 2 + 1, S, 1); x.fillRect(S / 2 + 1, 0, 1, S);
      // 对拉螺栓孔
      for (i = 0; i < 4; i++) {
        var hx = (i % 2 ? 0.76 : 0.24) * S, hy = (i < 2 ? 0.24 : 0.76) * S;
        x.fillStyle = 'rgba(20,22,20,0.75)'; x.beginPath(); x.arc(hx, hy, 5, 0, 6.3); x.fill();
        x.fillStyle = 'rgba(120,122,118,0.35)'; x.beginPath(); x.arc(hx, hy, 7, 0, 6.3); x.fill();
        x.fillStyle = 'rgba(20,22,20,0.75)'; x.beginPath(); x.arc(hx, hy, 4, 0, 6.3); x.fill();
        // 孔下锈痕
        var lg = x.createLinearGradient(0, hy, 0, hy + 46); lg.addColorStop(0, 'rgba(84,50,30,0.34)'); lg.addColorStop(1, 'rgba(84,50,30,0)');
        x.fillStyle = lg; x.fillRect(hx - 3, hy, 6, 46);
      }
      // 大块水渍 / 泛碱
      blotch(x, r, 10, [30, 32, 30], 0.06, 0.16, 24, 80);
      blotch(x, r, 8, [150, 152, 146], 0.05, 0.12, 20, 70);
      for (i = 0; i < 6; i++) crack(x, r, r() * S, r() * S * 0.6, 60 + r() * 90, 'rgba(18,20,18,0.5)', 0.7 + r());
      // 底 / 顶
      vgrad(x, S - 64, S, 10, 12, 10, 0, 0.62);
      vgrad(x, 0, 48, 8, 10, 8, 0.42, 0);
      hgrad(x, 0, 14, 0, 0, 0, 0.24, 0); hgrad(x, S - 14, S, 0, 0, 0, 0.24, 0);
      shade(x, fbm(22, 5, 4), 0.34, -0.05, 5, 14);
      return c;
    });
  }

  function wallTile() {
    return C('w3', function () {
      var c = mk(), x = c.getContext('2d'), r = RNG(303), i, j;
      var n = 4, ts = S / n;
      x.fillStyle = '#4a4234'; x.fillRect(0, 0, S, S);
      for (j = 0; j < n; j++) for (i = 0; i < n; i++) {
        var v = 0.9 + r() * 0.18, cr = 162 * v, cg = 152 * v, cb = 128 * v;
        if (r() < 0.12) { cr *= 0.9; cg *= 0.9; cb *= 0.88; }
        x.fillStyle = rgb(cr, cg, cb);
        x.fillRect(i * ts + 2, j * ts + 2, ts - 3, ts - 3);
        // 釉面高光（左上）与阴影（右下）
        x.fillStyle = 'rgba(255,250,232,0.20)'; x.fillRect(i * ts + 2, j * ts + 2, ts - 3, 2); x.fillRect(i * ts + 2, j * ts + 2, 2, ts - 3);
        x.fillStyle = 'rgba(40,32,20,0.30)'; x.fillRect(i * ts + 2, j * ts + ts - 3, ts - 3, 3); x.fillRect(i * ts + ts - 3, j * ts + 2, 3, ts - 3);
        // 瓷砖上的釉色深浅与细裂纹
        if (r() < 0.3) { x.strokeStyle = 'rgba(60,52,38,0.35)'; x.lineWidth = 0.8; x.beginPath(); var cx = i * ts + 8 + r() * (ts - 20), cy = j * ts + 4; x.moveTo(cx, cy); x.lineTo(cx + (r() - 0.5) * 18, cy + ts - 10); x.stroke(); }
        // 下沿污渍
        var g = x.createLinearGradient(0, j * ts + ts - 22, 0, j * ts + ts - 2);
        g.addColorStop(0, 'rgba(46,38,24,0)'); g.addColorStop(1, 'rgba(46,38,24,' + (0.10 + r() * 0.20).toFixed(2) + ')');
        x.fillStyle = g; x.fillRect(i * ts + 2, j * ts + ts - 22, ts - 3, 20);
      }
      // 砖缝霉点
      for (i = 0; i < 60; i++) { x.fillStyle = 'rgba(30,26,18,0.35)'; x.fillRect(Math.floor(r() * n) * ts + (r() < 0.5 ? 0 : 2) - 1, r() * S, 3, 3); }
      // 水渍沿砖缝往下
      drips(x, r, 7, [86, 76, 54], 0.28);
      vgrad(x, S - 56, S, 20, 18, 12, 0, 0.5);
      vgrad(x, 0, 30, 10, 10, 8, 0.34, 0);
      shade(x, fbm(33, 4, 4), 0.16, -0.04, 8, 8);
      return c;
    });
  }

  function wallSteel() {
    return C('w4', function () {
      var c = mk(), x = c.getContext('2d'), r = RNG(404), i;
      x.fillStyle = '#4d565a'; x.fillRect(0, 0, S, S);
      // 钢板拼缝（2×2）
      var n = 2, ts = S / n;
      for (i = 0; i <= n; i++) { x.fillStyle = 'rgba(16,20,22,0.75)'; x.fillRect(i * ts - 1, 0, 2, S); x.fillRect(0, i * ts - 1, S, 2); x.fillStyle = 'rgba(150,164,168,0.18)'; x.fillRect(i * ts + 1, 0, 1, S); x.fillRect(0, i * ts + 1, S, 1); }
      // 铆钉
      for (i = 0; i < S; i += 32) {
        rivet(x, i + 8, 8); rivet(x, i + 8, ts - 8); rivet(x, i + 8, ts + 8); rivet(x, i + 8, S - 8);
      }
      function rivet(x, x0, y0) { x.fillStyle = 'rgba(16,20,22,0.8)'; x.beginPath(); x.arc(x0, y0, 3.2, 0, 6.3); x.fill(); x.fillStyle = 'rgba(170,184,186,0.45)'; x.beginPath(); x.arc(x0 - 0.9, y0 - 0.9, 1.5, 0, 6.3); x.fill(); }
      // 锈迹（沿缝往下）
      for (i = 0; i < 8; i++) {
        var sx = (r() < 0.5 ? 8 + r() * 6 : ts + 8 + r() * 6) + (r() < 0.5 ? 0 : S / 2), sy = r() * S * 0.7, len = 26 + r() * 80;
        var lg = x.createLinearGradient(0, sy, 0, sy + len); lg.addColorStop(0, 'rgba(116,62,32,0.38)'); lg.addColorStop(1, 'rgba(116,62,32,0)');
        x.fillStyle = lg; x.fillRect(sx, sy, 3 + r() * 6, len);
      }
      // 划痕
      for (i = 0; i < 26; i++) { x.strokeStyle = 'rgba(190,200,202,' + (0.08 + r() * 0.12).toFixed(2) + ')'; x.lineWidth = 0.7; x.beginPath(); var ax = r() * S, ay = r() * S; x.moveTo(ax, ay); x.lineTo(ax + (r() - 0.5) * 60, ay + (r() - 0.5) * 16); x.stroke(); }
      // 警示条（靠下）
      x.save(); x.globalAlpha = 0.82;
      x.fillStyle = '#b8902c'; x.fillRect(0, S - 22, S, 14); x.fillStyle = '#1a1a16';
      for (i = -1; i < 9; i++) { x.beginPath(); x.moveTo(i * 32, S - 8); x.lineTo(i * 32 + 16, S - 22); x.lineTo(i * 32 + 30, S - 22); x.lineTo(i * 32 + 14, S - 8); x.closePath(); x.fill(); }
      x.restore();
      for (i = 0; i < 26; i++) { x.fillStyle = 'rgba(60,56,44,0.55)'; x.fillRect(r() * S, S - 22 + r() * 12, 4 + r() * 16, 2 + r() * 4); }
      vgrad(x, S - 20, S, 8, 10, 10, 0, 0.5);
      vgrad(x, 0, 34, 6, 9, 10, 0.42, 0);
      shade(x, fbm(44, 4, 4), 0.2, -0.04, 12, 8);
      return c;
    });
  }

  function wallWood() {
    return C('w5', function () {
      var c = mk(), x = c.getContext('2d'), r = RNG(505), i;
      x.fillStyle = '#5b452c'; x.fillRect(0, 0, S, S);
      var n = 6, pw = S / n;
      for (i = 0; i < n; i++) {
        var v = 0.86 + r() * 0.26;
        x.fillStyle = rgb(92 * v, 69 * v, 44 * v); x.fillRect(i * pw + 1, 0, pw - 2, S);
        // 木纹
        for (var k = 0; k < 26; k++) {
          x.strokeStyle = rgba(r() < 0.5 ? 36 : 120, r() < 0.5 ? 26 : 96, r() < 0.5 ? 14 : 60, (0.10 + r() * 0.18).toFixed(2));
          x.lineWidth = 0.6 + r() * 1.2; x.beginPath();
          var gx = i * pw + 3 + r() * (pw - 6), gy = r() * S;
          x.moveTo(gx, gy); x.bezierCurveTo(gx + (r() - 0.5) * 6, gy + 30, gx + (r() - 0.5) * 6, gy + 60, gx + (r() - 0.5) * 4, gy + 90);
          x.stroke();
        }
        // 板缝
        x.fillStyle = 'rgba(18,12,6,0.7)'; x.fillRect(i * pw, 0, 2, S);
        x.fillStyle = 'rgba(160,132,88,0.16)'; x.fillRect(i * pw + 2, 0, 1, S);
        // 钉子
        x.fillStyle = 'rgba(20,16,10,0.8)'; x.beginPath(); x.arc(i * pw + pw / 2, 18, 2, 0, 6.3); x.fill(); x.beginPath(); x.arc(i * pw + pw / 2, S - 18, 2, 0, 6.3); x.fill();
      }
      // 节疤
      for (i = 0; i < 3; i++) { var kx = r() * S, ky = r() * S; for (var q = 4; q > 0; q--) { x.strokeStyle = 'rgba(30,20,10,0.4)'; x.lineWidth = 1; x.beginPath(); x.ellipse(kx, ky, q * 2.6, q * 4, 0.4, 0, 6.3); x.stroke(); } }
      // 下沿返潮 / 发黑
      vgrad(x, S - 70, S, 14, 10, 6, 0, 0.62);
      vgrad(x, 0, 40, 8, 6, 4, 0.42, 0);
      blotch(x, r, 6, [24, 18, 10], 0.08, 0.2, 20, 60);
      shade(x, fbm(55, 4, 4), 0.22, -0.04, 15, 10);
      return c;
    });
  }

  function wallBrick() {
    return C('w6', function () {
      var c = mk(), x = c.getContext('2d'), r = RNG(606), i, j;
      x.fillStyle = '#3a3029'; x.fillRect(0, 0, S, S);   // 灰浆
      var rows = 10, bh = S / rows, bw = S / 4;
      for (j = 0; j < rows; j++) {
        var off = (j % 2) ? bw / 2 : 0;
        for (i = -1; i < 5; i++) {
          var bx = i * bw + off + 2, by = j * bh + 2, w = bw - 4, h = bh - 4;
          var v = 0.78 + r() * 0.42, cr = 104 * v, cg = 62 * v, cb = 46 * v;
          if (r() < 0.16) { cr *= 0.7; cg *= 0.72; cb *= 0.72; }
          if (r() < 0.1) { cr *= 1.15; cg *= 1.08; cb *= 1.0; }
          x.fillStyle = rgb(cr, cg, cb); x.fillRect(bx, by, w, h);
          // 砖面斑驳
          for (var q = 0; q < 5; q++) { x.fillStyle = rgba(r() < 0.5 ? 40 : 150, r() < 0.5 ? 24 : 96, r() < 0.5 ? 18 : 70, (0.06 + r() * 0.1).toFixed(2)); x.fillRect(bx + r() * w * 0.8, by + r() * h * 0.8, 3 + r() * w * 0.3, 1 + r() * h * 0.4); }
          // 上沿亮、下沿暗
          x.fillStyle = 'rgba(230,190,150,0.10)'; x.fillRect(bx, by, w, 1.5);
          x.fillStyle = 'rgba(16,10,8,0.34)'; x.fillRect(bx, by + h - 2, w, 2);
          // 缺角
          if (r() < 0.12) { x.fillStyle = '#3a3029'; x.fillRect(bx + w - 8 - r() * 8, by, 10, 4 + r() * 4); }
        }
      }
      // 灰浆里的草筋 / 缝
      for (i = 0; i < 24; i++) { x.fillStyle = 'rgba(90,82,72,0.35)'; x.fillRect(r() * S, Math.floor(r() * rows) * bh, 4 + r() * 14, 1.5); }
      // 顶 / 底
      vgrad(x, 0, 60, 10, 8, 7, 0.5, 0);
      vgrad(x, S - 70, S, 8, 7, 5, 0, 0.66);
      blotch(x, r, 8, [24, 18, 14], 0.10, 0.24, 26, 90);
      shade(x, fbm(66, 4, 4), 0.24, -0.05, 18, 12);
      return c;
    });
  }

  function wallGreen() {
    return C('w7', function () {
      var c = mk(), x = c.getContext('2d'), r = RNG(707), i;
      x.fillStyle = '#44584c'; x.fillRect(0, 0, S, S);
      // 上半截剥落的灰泥
      var top = 52;
      x.fillStyle = '#787a6c'; x.fillRect(0, 0, S, top);
      x.beginPath(); x.moveTo(0, top); x.lineTo(S, top);
      for (i = S; i >= 0; i -= 16) x.lineTo(i, top + Math.sin(i * 0.13) * 7 + r() * 9);
      x.closePath(); x.fillStyle = '#787a6c'; x.fill();
      x.fillStyle = 'rgba(40,58,48,0.85)';
      for (i = 0; i < 26; i++) { x.beginPath(); x.ellipse(r() * S, top + 4 + r() * 16, 4 + r() * 12, 2 + r() * 6, r(), 0, 6.3); x.fill(); }
      // 上半截的抹灰斑驳
      for (i = 0; i < 16; i++) { x.fillStyle = rgba(r() < 0.5 ? 48 : 152, r() < 0.5 ? 52 : 152, r() < 0.5 ? 44 : 136, (0.05 + r() * 0.08).toFixed(2)); x.fillRect(r() * S, r() * top, 12 + r() * 40, 3 + r() * 9); }
      // 绿漆刷痕 / 反光
      for (i = 0; i < 40; i++) { x.fillStyle = rgba(r() < 0.5 ? 26 : 92, r() < 0.5 ? 38 : 116, r() < 0.5 ? 32 : 100, (0.04 + r() * 0.08).toFixed(2)); x.fillRect(0, top + r() * (S - top), S, 1 + r() * 4); }
      // 掉漆露出的灰泥
      for (i = 0; i < 26; i++) { var px = r() * S, py = top + 10 + r() * (S - top - 20); x.fillStyle = 'rgba(112,114,102,' + (0.5 + r() * 0.4).toFixed(2) + ')'; x.beginPath(); x.ellipse(px, py, 1.5 + r() * 5, 1 + r() * 3, r() * 3, 0, 6.3); x.fill(); }
      // 压条 / 接缝
      x.fillStyle = 'rgba(20,30,26,0.7)'; x.fillRect(0, top - 2, S, 3);
      x.fillStyle = 'rgba(170,186,164,0.18)'; x.fillRect(0, top + 1, S, 1.5);
      x.fillStyle = 'rgba(18,28,24,0.65)'; x.fillRect(0, S / 2, S, 2);
      // 流痕
      drips(x, r, 8, [18, 26, 22], 0.34);
      // 顶 / 底
      vgrad(x, S - 70, S, 10, 14, 12, 0, 0.62);
      vgrad(x, 0, 30, 12, 12, 10, 0.36, 0);
      shade(x, fbm(77, 4, 4), 0.22, -0.05, 21, 11);
      return c;
    });
  }

  function wallGlass() {
    return C('w8', function () {
      var c = mk(), x = c.getContext('2d'), r = RNG(808), i;
      x.fillStyle = '#2a3d42'; x.fillRect(0, 0, S, S);
      // 玻璃上的夜色反光
      for (i = 0; i < 3; i++) { x.fillStyle = 'rgba(150,178,172,' + (0.10 + i * 0.04) + ')'; x.beginPath(); x.moveTo(S * (0.1 + i * 0.28), S); x.lineTo(S * (0.42 + i * 0.28), 0); x.lineTo(S * (0.52 + i * 0.28), 0); x.lineTo(S * (0.2 + i * 0.28), S); x.closePath(); x.fill(); }
      x.strokeStyle = '#10181a'; x.lineWidth = 8; x.strokeRect(4, 4, S - 8, S - 8);
      x.fillStyle = '#0e1416'; x.fillRect(S / 2 - 4, 0, 8, S);
      x.fillStyle = 'rgba(180,200,196,0.10)'; x.fillRect(S / 2 + 4, 0, 2, S);
      // 水汽 / 雨痕
      for (i = 0; i < 20; i++) { x.fillStyle = 'rgba(190,206,200,' + (0.05 + r() * 0.08).toFixed(2) + ')'; x.fillRect(r() * S, r() * S * 0.5, 1 + r() * 2, 10 + r() * 60); }
      shade(x, fbm(88, 3, 4), 0.14, 0, 24, 6);
      return c;
    });
  }

  // =====================================================================
  //  地板（整格一张，按主题）
  // =====================================================================
  function floorTile(seed, base) {
    return function () {
      var c = mk(), x = c.getContext('2d'), r = RNG(seed), i, j, n = 4, ts = S / n;
      x.fillStyle = '#3e3628'; x.fillRect(0, 0, S, S);
      for (j = 0; j < n; j++) for (i = 0; i < n; i++) {
        var v = 0.88 + r() * 0.2, cr = base[0] * v, cg = base[1] * v, cb = base[2] * v;
        if (r() < 0.1) { cr *= 0.86; cg *= 0.86; cb *= 0.84; }
        x.fillStyle = rgb(cr, cg, cb); x.fillRect(i * ts + 1.5, j * ts + 1.5, ts - 3, ts - 3);
        x.fillStyle = 'rgba(240,232,206,0.13)'; x.fillRect(i * ts + 1.5, j * ts + 1.5, ts - 3, 1.5); x.fillRect(i * ts + 1.5, j * ts + 1.5, 1.5, ts - 3);
        x.fillStyle = 'rgba(24,18,10,0.34)'; x.fillRect(i * ts + 1.5, j * ts + ts - 3, ts - 3, 2); x.fillRect(i * ts + ts - 3, j * ts + 1.5, 2, ts - 3);
        // 磨损 + 脏
        if (r() < 0.4) { x.fillStyle = 'rgba(40,34,24,' + (0.08 + r() * 0.14).toFixed(2) + ')'; x.beginPath(); x.ellipse(i * ts + ts / 2 + (r() - 0.5) * 20, j * ts + ts / 2 + (r() - 0.5) * 20, 8 + r() * 16, 5 + r() * 10, r() * 3, 0, 6.3); x.fill(); }
        if (r() < 0.16) { x.strokeStyle = 'rgba(34,28,18,0.4)'; x.lineWidth = 0.8; x.beginPath(); var cx = i * ts + 6 + r() * (ts - 16), cy = j * ts + 4; x.moveTo(cx, cy); x.lineTo(cx + (r() - 0.5) * 22, cy + ts - 8); x.stroke(); }
      }
      // 大块污渍 / 水印
      blotch(x, r, 10, [34, 28, 18], 0.08, 0.2, 20, 70);
      blotch(x, r, 4, [206, 198, 176], 0.04, 0.08, 24, 60);
      shade(x, fbm(seed + 3, 4, 4), 0.2, -0.05, seed + 1, 9);
      return c;
    };
  }

  function floorWood(seed) {
    return function () {
      var c = mk(), x = c.getContext('2d'), r = RNG(seed), i;
      x.fillStyle = '#35281a'; x.fillRect(0, 0, S, S);
      var n = 8, ph = S / n;
      for (i = 0; i < n; i++) {
        var v = 0.84 + r() * 0.3;
        x.fillStyle = rgb(84 * v, 64 * v, 40 * v); x.fillRect(0, i * ph + 1, S, ph - 2);
        // 木纹（横向）
        for (var k = 0; k < 14; k++) { x.strokeStyle = rgba(r() < 0.5 ? 34 : 116, r() < 0.5 ? 24 : 92, r() < 0.5 ? 12 : 56, (0.10 + r() * 0.16).toFixed(2)); x.lineWidth = 0.6 + r(); x.beginPath(); var gy = i * ph + 3 + r() * (ph - 6), gx = r() * S; x.moveTo(gx, gy); x.bezierCurveTo(gx + 40, gy + (r() - 0.5) * 4, gx + 80, gy + (r() - 0.5) * 4, gx + 120, gy + (r() - 0.5) * 3); x.stroke(); }
        // 板缝 / 端缝
        x.fillStyle = 'rgba(14,10,6,0.78)'; x.fillRect(0, i * ph, S, 2);
        x.fillStyle = 'rgba(150,120,80,0.13)'; x.fillRect(0, i * ph + 2, S, 1);
        var jx = (i % 2 ? 64 : 178) + (r() - 0.5) * 20; x.fillStyle = 'rgba(14,10,6,0.72)'; x.fillRect(jx, i * ph, 2, ph);
        // 钉眼
        x.fillStyle = 'rgba(16,12,8,0.75)'; x.beginPath(); x.arc(jx + 8, i * ph + ph / 2, 1.6, 0, 6.3); x.fill(); x.beginPath(); x.arc(jx - 6, i * ph + ph / 2, 1.6, 0, 6.3); x.fill();
      }
      // 磨损（中间走道亮、污渍）
      blotch(x, r, 10, [32, 24, 14], 0.08, 0.2, 24, 80);
      blotch(x, r, 5, [128, 104, 68], 0.05, 0.10, 30, 90);
      shade(x, fbm(seed + 5, 4, 4), 0.22, -0.05, seed + 2, 10);
      return c;
    };
  }

  function floorConcrete(seed) {
    return function () {
      var c = mk(), x = c.getContext('2d'), r = RNG(seed), i;
      x.fillStyle = '#4e514d'; x.fillRect(0, 0, S, S);
      // 伸缩缝（半格十字）
      x.fillStyle = 'rgba(18,20,18,0.7)'; x.fillRect(0, S / 2 - 1.5, S, 3); x.fillRect(S / 2 - 1.5, 0, 3, S);
      x.fillStyle = 'rgba(140,142,136,0.14)'; x.fillRect(0, S / 2 + 1.5, S, 1.5); x.fillRect(S / 2 + 1.5, 0, 1.5, S);
      // 大块色差
      blotch(x, r, 12, [26, 28, 26], 0.06, 0.16, 30, 90);
      blotch(x, r, 8, [122, 124, 118], 0.04, 0.10, 24, 70);
      // 裂缝
      for (i = 0; i < 4; i++) crack(x, r, r() * S, r() * S * 0.5, 70 + r() * 90, 'rgba(16,18,16,0.5)', 0.8 + r());
      // 油渍 / 水洼
      for (i = 0; i < 4; i++) { var ox = r() * S, oy = r() * S, orr = 14 + r() * 34; var g = x.createRadialGradient(ox, oy, 0, ox, oy, orr); g.addColorStop(0, 'rgba(12,12,10,0.46)'); g.addColorStop(0.7, 'rgba(12,12,10,0.24)'); g.addColorStop(1, 'rgba(12,12,10,0)'); x.fillStyle = g; x.fillRect(ox - orr, oy - orr, orr * 2, orr * 2); }
      // 轮胎印 / 划痕
      for (i = 0; i < 8; i++) { x.strokeStyle = 'rgba(20,20,18,' + (0.10 + r() * 0.14).toFixed(2) + ')'; x.lineWidth = 2 + r() * 5; x.beginPath(); var ax = r() * S, ay = r() * S; x.moveTo(ax, ay); x.quadraticCurveTo(ax + 40, ay + (r() - 0.5) * 30, ax + 90 + r() * 40, ay + (r() - 0.5) * 30); x.stroke(); }
      shade(x, fbm(seed + 7, 5, 4), 0.3, -0.05, seed + 3, 13);
      return c;
    };
  }

  function floorSteel(seed) {
    return function () {
      var c = mk(), x = c.getContext('2d'), r = RNG(seed), i;
      x.fillStyle = '#3c4346'; x.fillRect(0, 0, S, S);
      var n = 2, ts = S / n;
      for (i = 0; i <= n; i++) { x.fillStyle = 'rgba(14,18,20,0.8)'; x.fillRect(i * ts - 1.5, 0, 3, S); x.fillRect(0, i * ts - 1.5, S, 3); x.fillStyle = 'rgba(140,152,156,0.14)'; x.fillRect(i * ts + 1.5, 0, 1.5, S); x.fillRect(0, i * ts + 1.5, S, 1.5); }
      // 菱形防滑花纹
      for (var yy = 8; yy < S; yy += 16) for (var xx = ((yy / 16) % 2 ? 8 : 16); xx < S; xx += 16) {
        x.save(); x.translate(xx, yy); x.rotate((yy + xx) % 32 ? 0.78 : 0.78);
        x.fillStyle = 'rgba(150,162,166,0.20)'; x.fillRect(-5, -1.2, 10, 2.4);
        x.fillStyle = 'rgba(10,14,16,0.5)'; x.fillRect(-5, 1.2, 10, 1.6);
        x.restore();
      }
      // 螺栓
      for (var a = 0; a < 2; a++) for (var b = 0; b < 2; b++) { var bx = a * ts + 10, by = b * ts + 10; x.fillStyle = 'rgba(12,16,18,0.85)'; x.beginPath(); x.arc(bx, by, 4, 0, 6.3); x.fill(); x.fillStyle = 'rgba(170,182,186,0.4)'; x.beginPath(); x.arc(bx - 1, by - 1, 1.8, 0, 6.3); x.fill(); }
      // 锈 / 油
      blotch(x, r, 8, [96, 56, 32], 0.06, 0.16, 14, 46);
      blotch(x, r, 6, [10, 12, 12], 0.08, 0.18, 20, 60);
      for (i = 0; i < 20; i++) { x.strokeStyle = 'rgba(170,182,186,' + (0.06 + r() * 0.1).toFixed(2) + ')'; x.lineWidth = 0.7; x.beginPath(); var sx = r() * S, sy = r() * S; x.moveTo(sx, sy); x.lineTo(sx + (r() - 0.5) * 70, sy + (r() - 0.5) * 20); x.stroke(); }
      shade(x, fbm(seed + 9, 4, 4), 0.24, -0.05, seed + 4, 10);
      return c;
    };
  }

  function floorTerrazzo(seed) {
    return function () {
      var c = mk(), x = c.getContext('2d'), r = RNG(seed), i;
      x.fillStyle = '#7b7767'; x.fillRect(0, 0, S, S);
      // 水磨石石子
      var cols = ['#4a463a', '#9a9482', '#b8b09a', '#5c5240', '#8a6c52', '#3a362c', '#c8c0a8', '#6e6a58'];
      for (i = 0; i < 2100; i++) {
        x.fillStyle = cols[r() * cols.length | 0]; x.globalAlpha = 0.22 + r() * 0.44;
        var sx = r() * S, sy = r() * S, sr = 1 + r() * 3.6;
        x.beginPath(); x.ellipse(sx, sy, sr, sr * (0.55 + r() * 0.5), r() * 3, 0, 6.3); x.fill();
      }
      x.globalAlpha = 1;
      // 铜条（整格边界 + 十字）
      x.fillStyle = 'rgba(186,148,72,0.9)'; x.fillRect(0, 0, S, 5); x.fillRect(0, 0, 5, S);
      x.fillRect(0, S / 2 - 2, S, 4); x.fillRect(S / 2 - 2, 0, 4, S);
      x.fillStyle = 'rgba(60,44,18,0.5)'; x.fillRect(0, 5, S, 2); x.fillRect(5, 0, 2, S); x.fillRect(0, S / 2 + 2, S, 2); x.fillRect(S / 2 + 2, 0, 2, S);
      // 污渍 / 磨痕
      blotch(x, r, 10, [34, 30, 22], 0.06, 0.16, 24, 80);
      blotch(x, r, 4, [200, 194, 172], 0.04, 0.08, 30, 70);
      shade(x, fbm(seed + 11, 4, 4), 0.18, -0.04, seed + 5, 9);
      return c;
    };
  }

  // =====================================================================
  //  顶棚（矿棉板 / 水泥顶）
  // =====================================================================
  function ceilTex(mill) {
    return C('c' + (mill ? 1 : 0), function () {
      var c = mk(), x = c.getContext('2d'), r = RNG(mill ? 901 : 902), i, j, n = 2, ts = S / n;
      x.fillStyle = mill ? '#26241f' : '#34322b'; x.fillRect(0, 0, S, S);
      for (j = 0; j < n; j++) for (i = 0; i < n; i++) {
        var v = 0.9 + r() * 0.2;
        x.fillStyle = rgb(58 * v, 56 * v, 48 * v); x.fillRect(i * ts + 2, j * ts + 2, ts - 4, ts - 4);
        // 矿棉板针孔
        for (var k = 0; k < 90; k++) { x.fillStyle = 'rgba(20,20,16,0.5)'; x.fillRect(i * ts + 4 + r() * (ts - 10), j * ts + 4 + r() * (ts - 10), 1.6, 1.6); }
        // 板边压条
        x.strokeStyle = 'rgba(16,16,12,0.7)'; x.lineWidth = 2; x.strokeRect(i * ts + 2, j * ts + 2, ts - 4, ts - 4);
        x.fillStyle = 'rgba(120,116,98,0.10)'; x.fillRect(i * ts + 4, j * ts + 4, ts - 8, 2);
      }
      // 水渍圈
      for (i = 0; i < 4; i++) { var ox = r() * S, oy = r() * S, orr = 16 + r() * 40; var g = x.createRadialGradient(ox, oy, orr * 0.5, ox, oy, orr); g.addColorStop(0, 'rgba(18,14,8,0)'); g.addColorStop(0.78, 'rgba(30,24,12,0.4)'); g.addColorStop(1, 'rgba(30,24,12,0)'); x.fillStyle = g; x.beginPath(); x.arc(ox, oy, orr, 0, 6.3); x.fill(); }
      // 霉斑
      blotch(x, r, 8, [16, 16, 10], 0.10, 0.24, 16, 56);
      shade(x, fbm(mill ? 91 : 92, 4, 4), 0.3, -0.1, 30, 12);
      return c;
    });
  }

  // =====================================================================
  //  家具（正面 + 侧面）
  // =====================================================================
  function furnTex(id, part) {
    // part: 'face' | 'side'
    return C('f' + id + part, function () {
      var c = mk(), x = c.getContext('2d'), r = RNG(1200 + id * 13 + (part === 'side' ? 7 : 0)), i;
      if (part === 'side' || part === 'top') {
        // 侧面 / 顶面：素色 + 暗角 + 噪声（不带正面的图案）；顶面稍亮、多几道接缝和磨痕
        var scol = { 20: '#22201c', 21: '#33372f', 22: '#3f474a', 23: '#4f3b26', 24: '#54422c', 25: '#33403f', 26: '#5a2724', 27: '#6c685c', 28: '#34393a' }[id] || '#3a3f3f';
        if (part === 'top') {
          x.fillStyle = scol; x.fillRect(0, 0, S, S);
          x.fillStyle = 'rgba(230,226,210,0.10)'; x.fillRect(0, 0, S, S);
          // 顶面：几道拼缝 + 磨痕 + 积灰
          x.fillStyle = 'rgba(10,10,8,0.5)'; x.fillRect(0, S / 2 - 1, S, 2); x.fillRect(S / 2 - 1, 0, 2, S);
          x.fillStyle = 'rgba(220,214,196,0.10)'; x.fillRect(0, S / 2 + 1, S, 1); x.fillRect(S / 2 + 1, 0, 1, S);
          for (var ti = 0; ti < 18; ti++) { x.strokeStyle = 'rgba(' + (r() < 0.5 ? '20,20,16' : '170,166,150') + ',' + (0.06 + r() * 0.1).toFixed(2) + ')'; x.lineWidth = 0.7 + r(); x.beginPath(); var tx0 = r() * S, ty0 = r() * S; x.moveTo(tx0, ty0); x.lineTo(tx0 + (r() - 0.5) * 90, ty0 + (r() - 0.5) * 30); x.stroke(); }
          blotch(x, r, 8, [14, 14, 12], 0.08, 0.2, 16, 54);
          blotch(x, r, 4, [150, 144, 126], 0.05, 0.1, 20, 60);
          shade(x, fbm(id * 5 + 9, 4, 4), 0.26, -0.06, 8, 10);
          return c;
        }
        var sc = scol;
        x.fillStyle = sc; x.fillRect(0, 0, S, S);
        shade(x, fbm(id * 3 + 5, 4, 4), 0.34, -0.2, 5, 10);
        hgrad(x, 0, 30, 0, 0, 0, 0.36, 0); hgrad(x, S - 30, S, 0, 0, 0, 0.36, 0);
        vgrad(x, S - 46, S, 0, 0, 0, 0, 0.42); vgrad(x, 0, 30, 0, 0, 0, 0.34, 0);
        return c;
      }
      function base(col, edge) {
        x.fillStyle = col; x.fillRect(0, 0, S, S);
        if (part === 'side') {
          shade(x, fbm(id * 3 + 5, 4, 4), 0.3, -0.22, 5, 10);
          hgrad(x, 0, 30, 0, 0, 0, 0.34, 0); hgrad(x, S - 30, S, 0, 0, 0, 0.34, 0);
          vgrad(x, S - 46, S, 0, 0, 0, 0, 0.4); vgrad(x, 0, 30, 0, 0, 0, 0.32, 0);
          if (edge) { x.fillStyle = 'rgba(0,0,0,0.35)'; x.fillRect(0, 0, S, 4); }
          return;
        }
      }
      switch (id) {
        case 20: { // 货架
          base('#2b2925', 1);
          // 顶板 / 立柱
          x.fillStyle = '#1b1a17'; x.fillRect(0, 0, S, 14); x.fillRect(0, 0, 12, S); x.fillRect(S - 12, 0, 12, S); x.fillRect(0, S - 10, S, 10);
          x.fillStyle = 'rgba(140,134,112,0.16)'; x.fillRect(0, 0, S, 2); x.fillRect(12, 0, 2, S);
          var cols = ['#8a4b3a', '#7d7448', '#3d5f6b', '#6c5a3f', '#7a3c4a', '#4c6b50', '#8a7a4c', '#5a4a6a', '#a08a58'];
          for (var s2 = 0; s2 < 4; s2++) {
            var y0 = 16 + s2 * 58, hh = 46;
            x.fillStyle = '#161512'; x.fillRect(12, y0, S - 24, hh);
            for (i = 0; i < 10; i++) {
              if (r() < 0.16) continue;
              var cc = cols[r() * cols.length | 0]; x.fillStyle = cc; x.globalAlpha = 0.5 + r() * 0.4;
              var bw = 8 + r() * 10, bh = 14 + r() * 28; x.fillRect(16 + i * 23 + r() * 4, y0 + hh - bh, bw, bh);
              x.globalAlpha = 0.12; x.fillStyle = '#fff'; x.fillRect(16 + i * 23, y0 + hh - bh, 3, bh); x.globalAlpha = 1;
            }
            // 层板边 + 标签条
            x.fillStyle = '#5a5344'; x.fillRect(12, y0 + hh, S - 24, 5);
            x.fillStyle = 'rgba(216,204,160,0.5)'; x.fillRect(20 + (s2 % 2) * 90, y0 + hh + 1, 34, 3);
          }
          break;
        }
        case 21: { // 机器
          base('#30332f', 1);
          x.fillStyle = '#474c44'; x.fillRect(10, 14, S - 20, 112); x.strokeStyle = '#1b1e1b'; x.lineWidth = 4; x.strokeRect(10, 14, S - 20, 112);
          x.fillStyle = '#1e211e'; x.fillRect(20, 26, 86, 86); x.fillRect(120, 26, 112, 86);
          // 表盘 / 指示
          x.fillStyle = '#b9ad8c'; x.beginPath(); x.arc(63, 69, 28, 0, 6.3); x.fill(); x.fillStyle = '#22241f'; x.beginPath(); x.arc(63, 69, 22, 0, 6.3); x.fill();
          x.strokeStyle = '#c9a45c'; x.lineWidth = 3; x.beginPath(); x.moveTo(63, 69); x.lineTo(63 + 14 * Math.cos(-0.9), 69 + 14 * Math.sin(-0.9)); x.stroke();
          for (i = 0; i < 7; i++) x.fillRect(66 + i * 9, 66, 3, 10);
          x.fillStyle = '#b9ad8c'; x.fillRect(126, 34, 98, 6); x.fillRect(126, 48, 74, 4); x.fillRect(126, 60, 90, 4);
          x.fillStyle = '#c94a3a'; x.beginPath(); x.arc(136, 88, 7, 0, 6.3); x.fill(); x.fillStyle = '#3fbf6a'; x.beginPath(); x.arc(158, 88, 7, 0, 6.3); x.fill(); x.fillStyle = '#e0b84a'; x.beginPath(); x.arc(180, 88, 7, 0, 6.3); x.fill();
          // 黄黑警示条
          x.fillStyle = '#c9a02c'; x.fillRect(10, 134, S - 20, 12); x.fillStyle = '#17170f';
          for (i = -1; i < 12; i++) { x.beginPath(); x.moveTo(i * 28, 146); x.lineTo(i * 28 + 14, 134); x.lineTo(i * 28 + 28, 134); x.lineTo(i * 28 + 14, 146); x.closePath(); x.fill(); }
          // 下半：散热格栅 + 管线
          x.fillStyle = '#272a27'; x.fillRect(10, 152, S - 20, 94);
          x.fillStyle = '#3b3f38'; for (i = 0; i < 6; i++) x.fillRect(24, 162 + i * 13, S - 48, 6);
          for (i = 0; i < 5; i++) { x.fillStyle = 'rgba(10,12,10,0.7)'; x.fillRect(24 + i * 44, 152, 5, 94); }
          x.fillStyle = 'rgba(120,128,120,0.25)'; x.fillRect(10, 152, S - 20, 2);
          // 油污 + 标识贴纸
          x.fillStyle = 'rgba(224,216,186,0.62)'; x.fillRect(160, 166, 56, 40); x.fillStyle = 'rgba(40,36,28,0.75)'; x.fillRect(166, 174, 44, 4); x.fillRect(166, 184, 36, 4); x.fillRect(166, 194, 40, 3);
          blotch(x, r, 6, [12, 12, 10], 0.10, 0.22, 14, 40);
          break;
        }
        case 22: { // 配电柜 / 柜子
          base('#3f474a', 1);
          x.strokeStyle = '#191e20'; x.lineWidth = 6; x.strokeRect(6, 6, S - 12, S - 12);
          x.strokeStyle = 'rgba(150,162,162,0.22)'; x.lineWidth = 2; x.strokeRect(14, 14, S - 28, S - 28);
          // 双门缝
          x.fillStyle = '#161a1c'; x.fillRect(S / 2 - 2, 14, 4, S - 28);
          // 指示 / 把手
          x.fillStyle = '#b08a3e'; x.fillRect(S / 2 - 16, 118, 7, 28); x.fillRect(S / 2 + 9, 118, 7, 28);
          for (i = 0; i < 3; i++) { x.fillStyle = ['#c94a3a', '#3fbf6a', '#e0c04a'][i]; x.beginPath(); x.arc(40 + i * 22, 40, 6, 0, 6.3); x.fill(); x.fillStyle = 'rgba(0,0,0,0.35)'; x.beginPath(); x.arc(40 + i * 22, 40, 6, 0, 6.3); x.lineWidth = 1.5; x.stroke(); }
          // 警示牌 / 铭牌
          x.fillStyle = 'rgba(226,212,160,0.7)'; x.fillRect(156, 70, 64, 40); x.fillStyle = 'rgba(30,26,18,0.8)'; x.fillRect(162, 78, 52, 4); x.fillRect(162, 88, 40, 4); x.fillRect(162, 98, 46, 3);
          x.fillStyle = '#c9a02c'; x.fillRect(156, 30, 6 + 34, 22); x.fillStyle = '#17170f'; for (i = 0; i < 9; i++) { x.beginPath(); x.moveTo(156 + i * 8, 52); x.lineTo(160 + i * 8, 30); x.lineTo(164 + i * 8, 30); x.lineTo(160 + i * 8, 52); x.closePath(); x.fill(); }
          // 百叶
          for (i = 0; i < 6; i++) { x.fillStyle = '#22292c'; x.fillRect(28, 190 + i * 8, 84, 4); }
          blotch(x, r, 5, [16, 20, 20], 0.08, 0.18, 14, 40);
          break;
        }
        case 23: { // 木箱
          base('#5a442b', 1);
          x.strokeStyle = '#2c1f12'; x.lineWidth = 10; x.strokeRect(5, 5, S - 10, S - 10);
          x.strokeStyle = 'rgba(40,28,14,0.8)'; x.lineWidth = 6; x.beginPath(); x.moveTo(12, 12); x.lineTo(S - 12, S - 12); x.moveTo(S - 12, 12); x.lineTo(12, S - 12); x.stroke();
          x.fillStyle = '#6e5636'; x.fillRect(36, 36, S - 72, S - 72);
          // 木板缝（横向）
          for (i = 1; i < 4; i++) { x.fillStyle = 'rgba(26,18,10,0.7)'; x.fillRect(12, i * 64 - 2, S - 24, 3); x.fillStyle = 'rgba(160,130,84,0.12)'; x.fillRect(12, i * 64 + 1, S - 24, 1.5); }
          // 木纹
          for (i = 0; i < 24; i++) { x.strokeStyle = rgba(r() < 0.5 ? 36 : 118, r() < 0.5 ? 26 : 92, r() < 0.5 ? 14 : 58, (0.10 + r() * 0.16).toFixed(2)); x.lineWidth = 0.8 + r(); x.beginPath(); var gy = r() * S, gx = r() * S; x.moveTo(gx, gy); x.bezierCurveTo(gx + 60, gy + (r() - 0.5) * 8, gx + 120, gy + (r() - 0.5) * 8, gx + 180, gy + (r() - 0.5) * 6); x.stroke(); }
          // 喷字
          x.save(); x.globalAlpha = 0.55; x.fillStyle = '#d8ccae';
          x.fillRect(74, 86, 44, 6); x.fillRect(74, 100, 100, 6); x.fillRect(74, 114, 76, 6); x.fillRect(74, 128, 92, 6); x.fillRect(74, 146, 10, 34); x.fillRect(96, 146, 10, 34); x.fillRect(118, 146, 10, 34);
          x.restore();
          blotch(x, r, 6, [20, 14, 8], 0.08, 0.2, 16, 44);
          break;
        }
        case 24: { // 柜台
          base('#5e4a30', 1);
          // 台面
          x.fillStyle = '#7d6543'; x.fillRect(0, 0, S, 34);
          x.fillStyle = 'rgba(224,196,132,0.16)'; x.fillRect(0, 0, S, 3); x.fillStyle = 'rgba(16,10,4,0.6)'; x.fillRect(0, 34, S, 5);
          // 前脸木板 + 嵌板
          for (i = 0; i < 3; i++) { x.fillStyle = '#4e3c25'; x.fillRect(14 + i * 80, 54, 66, S - 82); x.strokeStyle = 'rgba(20,12,4,0.7)'; x.lineWidth = 4; x.strokeRect(14 + i * 80, 54, 66, S - 82); x.fillStyle = 'rgba(200,164,104,0.10)'; x.fillRect(18 + i * 80, 58, 58, 2); }
          // 把手
          x.fillStyle = '#c9a45c'; for (i = 0; i < 3; i++) x.fillRect(14 + i * 80 + 28, 74, 22, 5);
          // 踢脚
          x.fillStyle = '#241a10'; x.fillRect(0, S - 20, S, 20);
          blotch(x, r, 6, [16, 12, 6], 0.08, 0.2, 16, 50);
          break;
        }
        case 25: { // 更衣柜
          base('#33403f', 1);
          for (i = 0; i < 3; i++) {
            var x0 = 10 + i * 80, w0 = 72;
            x.fillStyle = '#3e4d4b'; x.fillRect(x0, 10, w0, S - 20);
            x.strokeStyle = '#141b1b'; x.lineWidth = 4; x.strokeRect(x0, 10, w0, S - 20);
            x.fillStyle = 'rgba(150,164,160,0.10)'; x.fillRect(x0 + 3, 13, w0 - 6, 3);
            // 通风百叶
            for (var k = 0; k < 5; k++) { x.fillStyle = '#1c2526'; x.fillRect(x0 + 14, 26 + k * 9, w0 - 28, 4); x.fillStyle = 'rgba(130,146,144,0.16)'; x.fillRect(x0 + 14, 30 + k * 9, w0 - 28, 1.5); }
            // 门把 / 锁 / 号牌
            x.fillStyle = '#9a8a5a'; x.fillRect(x0 + w0 - 16, 128, 5, 18);
            x.fillStyle = 'rgba(214,204,160,0.6)'; x.fillRect(x0 + 22, 70, 28, 14); x.fillStyle = 'rgba(30,26,18,0.7)'; x.fillRect(x0 + 26, 75, 8, 4); x.fillRect(x0 + 38, 75, 8, 4);
            // 凹痕 / 锈
            x.fillStyle = 'rgba(110,60,32,0.28)'; x.beginPath(); x.ellipse(x0 + 20 + r() * 30, 190 + r() * 30, 10 + r() * 14, 4 + r() * 8, r(), 0, 6.3); x.fill();
          }
          vgrad(x, S - 30, S, 0, 0, 0, 0, 0.5);
          blotch(x, r, 5, [14, 20, 20], 0.08, 0.2, 14, 44);
          break;
        }
        case 26: { // 自动售货机
          base('#5a2724', 1);
          // 顶部灯箱
          x.fillStyle = '#e8dcc0'; x.fillRect(14, 12, S - 28, 30); x.fillStyle = '#5a2724'; x.fillRect(26, 22, 40, 10); x.fillStyle = '#3a6a7a'; x.fillRect(80, 22, 30, 10); x.fillStyle = '#8a3a2a'; x.fillRect(124, 22, 44, 10); x.fillStyle = '#b8923a'; x.fillRect(180, 22, 40, 10);
          // 玻璃橱窗
          x.fillStyle = '#10181c'; x.fillRect(14, 48, 154, 168);
          var cols = ['#c9a04a', '#4a8a9a', '#b04a3a', '#6a9a4a', '#d0d0b0', '#8a6a9a'];
          for (var rr = 0; rr < 5; rr++) for (var cc = 0; cc < 5; cc++) { x.fillStyle = cols[(rr + cc) % cols.length]; x.globalAlpha = 0.78; x.fillRect(22 + cc * 29, 56 + rr * 32, 18, 24); x.globalAlpha = 0.2; x.fillStyle = '#fff'; x.fillRect(22 + cc * 29, 56 + rr * 32, 4, 24); x.globalAlpha = 1; x.fillStyle = '#2a2e30'; x.fillRect(22 + cc * 29, 80 + rr * 32, 18, 4); }
          x.fillStyle = 'rgba(150,180,190,0.12)'; x.beginPath(); x.moveTo(20, 216); x.lineTo(70, 48); x.lineTo(92, 48); x.lineTo(42, 216); x.closePath(); x.fill();
          // 右列：投币 / 选货 / 取货口
          x.fillStyle = '#2c3234'; x.fillRect(174, 48, 68, 90); x.fillStyle = '#c9a45c'; x.fillRect(186, 62, 44, 8); x.fillStyle = '#141a1c'; x.fillRect(196, 78, 24, 10); x.fillStyle = '#c94a3a'; x.fillRect(186, 100, 44, 10); x.fillStyle = '#3fbf6a'; x.fillRect(186, 116, 44, 10);
          x.fillStyle = '#161c1e'; x.fillRect(174, 150, 68, 40);
          x.fillStyle = '#1a1210'; x.fillRect(30, 228, 140, 20); x.fillStyle = 'rgba(200,190,160,0.35)'; x.fillRect(30, 228, 140, 3);
          break;
        }
        case 27: { // 柱
          base('#6c685c', 1);
          // 抹灰斑驳 + 接缝
          for (i = 0; i < 20; i++) { x.fillStyle = rgba(r() < 0.5 ? 44 : 130, r() < 0.5 ? 42 : 126, r() < 0.5 ? 36 : 112, (0.06 + r() * 0.09).toFixed(2)); x.fillRect(r() * S, r() * S, 20 + r() * 60, 4 + r() * 14); }
          x.fillStyle = 'rgba(20,18,14,0.55)'; x.fillRect(0, 126, S, 3); x.fillRect(0, 250, S, 6); x.fillRect(0, 0, S, 6);
          x.fillStyle = 'rgba(190,186,168,0.14)'; x.fillRect(0, 129, S, 2); x.fillRect(0, 6, S, 2);
          // 警示色带
          x.fillStyle = 'rgba(168,128,44,0.85)'; x.fillRect(0, 132, S, 26); x.fillStyle = '#191812'; for (i = -1; i < 12; i++) { x.beginPath(); x.moveTo(i * 28, 158); x.lineTo(i * 28 + 16, 132); x.lineTo(i * 28 + 30, 132); x.lineTo(i * 28 + 14, 158); x.closePath(); x.fill(); }
          // 剥落 / 污渍
          blotch(x, r, 8, [26, 24, 18], 0.08, 0.2, 16, 52);
          vgrad(x, S - 40, S, 0, 0, 0, 0, 0.45); vgrad(x, 0, 26, 0, 0, 0, 0.34, 0);
          break;
        }
        case 28: { // 挂架 / 衣架
          base('#34393a', 1);
          // 横杆
          x.fillStyle = '#15191a'; x.fillRect(14, 30, S - 28, 8); x.fillStyle = 'rgba(170,180,182,0.25)'; x.fillRect(14, 30, S - 28, 2);
          x.fillStyle = '#15191a'; x.fillRect(14, 0, 8, 46); x.fillRect(S - 22, 0, 8, 46);
          // 衣服
          var cl = ['#3c4a46', '#42383a', '#3f4248', '#4a4436', '#34504a', '#5a3c3c', '#2f3a4a', '#4a3f2f'];
          for (i = 0; i < 8; i++) {
            var hx = 26 + i * 27, cc2 = cl[r() * cl.length | 0], top = 38 + r() * 6, len = 120 + r() * 42;
            x.fillStyle = cc2; x.beginPath(); x.moveTo(hx, top); x.lineTo(hx + 22, top); x.lineTo(hx + 26, top + 30); x.lineTo(hx + 24, top + len); x.lineTo(hx - 2, top + len); x.lineTo(hx - 4, top + 30); x.closePath(); x.fill();
            x.fillStyle = 'rgba(255,255,255,0.06)'; x.fillRect(hx + 1, top + 6, 5, len - 14);
            x.fillStyle = 'rgba(0,0,0,0.34)'; x.fillRect(hx + 17, top + 6, 4, len - 14);
            x.strokeStyle = '#9a9488'; x.lineWidth = 2; x.beginPath(); x.arc(hx + 11, top - 6, 5, -1.2, 2.4); x.stroke();
          }
          x.fillStyle = '#c9a45c'; x.fillRect(56, 124, 26, 10);
          blotch(x, r, 4, [12, 14, 14], 0.08, 0.16, 14, 40);
          break;
        }
        default:
          base('#3a3f3f', 1);
      }
      if (part === 'face') { vgrad(x, S - 26, S, 0, 0, 0, 0, 0.36); vgrad(x, 0, 18, 0, 0, 0, 0.26, 0); shade(x, fbm(id * 7 + 3, 3, 4), 0.16, -0.03, id, 6); }
      return c;
    });
  }

  // 门（木门 / 铁门）
  function doorTex(id, part) {
    return C('d' + id + part, function () {
      var c = mk(), x = c.getContext('2d'), r = RNG(1500 + id * 5), i;
      if (part === 'side') { x.fillStyle = id === 31 ? '#262e30' : '#2e2214'; x.fillRect(0, 0, S, S); shade(x, fbm(id, 3, 4), 0.2, -0.12, 3, 8); return c; }
      if (id === 30) {
        x.fillStyle = '#3a2c1a'; x.fillRect(0, 0, S, S);
        x.fillStyle = '#5f482b'; x.fillRect(12, 8, S - 24, S - 16);
        // 木纹
        for (i = 0; i < 26; i++) { x.strokeStyle = rgba(r() < 0.5 ? 36 : 118, r() < 0.5 ? 26 : 90, r() < 0.5 ? 14 : 56, (0.10 + r() * 0.14).toFixed(2)); x.lineWidth = 0.7 + r(); x.beginPath(); var gx = 14 + r() * (S - 28), gy = r() * S; x.moveTo(gx, gy); x.bezierCurveTo(gx + 4, gy + 40, gx - 4, gy + 80, gx + 3, gy + 120); x.stroke(); }
        // 四块嵌板
        for (i = 0; i < 4; i++) { var px = 34 + (i % 2) * 102, py = 28 + ((i / 2) | 0) * 108; x.fillStyle = '#3a2c1a'; x.fillRect(px, py, 82, 86); x.strokeStyle = 'rgba(18,12,6,0.7)'; x.lineWidth = 4; x.strokeRect(px, py, 82, 86); x.strokeStyle = 'rgba(170,136,84,0.16)'; x.lineWidth = 2; x.strokeRect(px + 6, py + 6, 70, 74); }
        // 把手 + 锁孔
        x.fillStyle = '#c9a45c'; x.beginPath(); x.arc(216, 130, 11, 0, 6.3); x.fill(); x.fillStyle = '#7a5c2a'; x.beginPath(); x.arc(216, 130, 5, 0, 6.3); x.fill();
        x.fillStyle = '#c9a45c'; x.fillRect(212, 150, 8, 18);
        // 门牌
        x.fillStyle = 'rgba(222,210,170,0.75)'; x.fillRect(80, 10, 64, 24); x.fillStyle = 'rgba(30,24,16,0.8)'; x.fillRect(88, 18, 30, 4); x.fillRect(88, 25, 44, 3);
        // 踢 / 脏污
        vgrad(x, S - 60, S, 12, 8, 4, 0, 0.55);
        blotch(x, r, 8, [20, 14, 8], 0.08, 0.2, 16, 50);
        shade(x, fbm(31, 4, 4), 0.22, -0.05, 9, 9);
      } else {
        x.fillStyle = '#2f383b'; x.fillRect(0, 0, S, S);
        x.fillStyle = '#465458'; x.fillRect(10, 8, S - 20, S - 16);
        x.strokeStyle = '#12181a'; x.lineWidth = 8; x.strokeRect(10, 8, S - 20, S - 16);
        x.fillStyle = 'rgba(20,28,30,0.75)'; x.fillRect(30, 34, S - 60, 92); x.strokeStyle = 'rgba(150,164,166,0.2)'; x.lineWidth = 3; x.strokeRect(30, 34, S - 60, 92);
        x.fillStyle = '#c9a45c'; x.fillRect(208, 120, 12, 46); x.fillStyle = 'rgba(20,16,8,0.5)'; x.fillRect(210, 128, 8, 30);
        x.fillStyle = 'rgba(200,210,210,0.12)'; x.fillRect(30, 150, S - 60, 70);
        // 警示 / 铆钉
        x.fillStyle = 'rgba(198,162,60,0.8)'; x.fillRect(30, 150, S - 60, 22); x.fillStyle = '#15150f'; for (i = -1; i < 12; i++) { x.beginPath(); x.moveTo(30 + i * 26, 172); x.lineTo(44 + i * 26, 150); x.lineTo(58 + i * 26, 150); x.lineTo(44 + i * 26, 172); x.closePath(); x.fill(); }
        for (i = 0; i < 6; i++) { x.fillStyle = 'rgba(16,20,22,0.8)'; x.beginPath(); x.arc(26 + (i % 2) * (S - 52), 26 + ((i / 2) | 0) * 90, 4, 0, 6.3); x.fill(); }
        vgrad(x, S - 50, S, 0, 0, 0, 0, 0.5);
        blotch(x, r, 6, [90, 50, 26], 0.06, 0.14, 12, 40);
        shade(x, fbm(41, 4, 4), 0.24, -0.05, 12, 9);
      }
      return c;
    });
  }

  // 灯的光晕贴图：白→透明径向渐变（SpriteMaterial 用颜色相乘，加色混合）
  function glowCanvas() {
    return C('glowC', function () {
      var s = 128, c = mk(s, s), x = c.getContext('2d');
      var g = x.createRadialGradient(s / 2, s / 2, 0, s / 2, s / 2, s / 2);
      g.addColorStop(0, 'rgba(255,255,255,1)'); g.addColorStop(0.16, 'rgba(255,246,224,0.66)');
      g.addColorStop(0.42, 'rgba(255,224,176,0.20)'); g.addColorStop(1, 'rgba(0,0,0,0)');
      x.fillStyle = g; x.fillRect(0, 0, s, s);
      return c;
    });
  }

  // 材质属性（粗糙度 / 金属度）
  var MAT = {
    1: { rough: 0.92, metal: 0.0 }, 2: { rough: 0.95, metal: 0.0 }, 3: { rough: 0.42, metal: 0.0 }, 4: { rough: 0.5, metal: 0.35 },
    5: { rough: 0.82, metal: 0.0 }, 6: { rough: 0.94, metal: 0.0 }, 7: { rough: 0.68, metal: 0.05 }, 8: { rough: 0.2, metal: 0.1 }
  };
  function wall(id) {
    var m = { 1: wallPlaster, 2: wallConcrete, 3: wallTile, 4: wallSteel, 5: wallWood, 6: wallBrick, 7: wallGreen, 8: wallGlass };
    var info = MAT[id] || MAT[1];
    return { cv: (m[id] || wallPlaster)(), rough: info.rough, metal: info.metal };
  }
  var fcache = {};
  function floor(th, mill) {
    var key = (th || '') + (mill ? '|m' : '|s');
    if (fcache[key]) return fcache[key];
    switch (th) {
      case 'loom': fcache[key] = floorWood(2101)(); break;
      case 'warehouse': case 'locker': case 'security': fcache[key] = floorConcrete(2102)(); break;
      case 'power': fcache[key] = floorSteel(2103)(); break;
      case 'office': case 'electronics': case 'fitting': fcache[key] = floorWood(2104)(); break;
      case 'hall': case 'jewel': case 'shelf': fcache[key] = floorTile(2105, [143, 134, 114])(); break;
      default: fcache[key] = mill ? floorTerrazzo(2106)() : floorTile(2107, [140, 132, 112])(); break;
    }
    return fcache[key];
  }

  // =====================================================================
  //  地面贴花（带透明）：地毯 / 水洼 / 血迹 / 纸屑 / 拖痕 / 碎玻璃 / 警戒胶带
  // =====================================================================
  function decal(kind) {
    return C('dc' + kind, function () {
      var c = mk(), x = c.getContext('2d'), r = RNG(1700 + kind.length * 31 + kind.charCodeAt(0)), i;
      switch (kind) {
        case 'rug': {
          var w0 = 22, h0 = 56;
          x.fillStyle = 'rgba(70,24,22,0.97)'; x.fillRect(w0, h0, S - w0 * 2, S - h0 * 2);
          x.strokeStyle = 'rgba(168,130,74,0.82)'; x.lineWidth = 5; x.strokeRect(w0 + 12, h0 + 12, S - (w0 + 12) * 2, S - (h0 + 12) * 2);
          x.strokeStyle = 'rgba(38,14,12,0.85)'; x.lineWidth = 2; x.strokeRect(w0 + 22, h0 + 22, S - (w0 + 22) * 2, S - (h0 + 22) * 2);
          for (i = 0; i < 3; i++) {
            x.save(); x.translate(S / 2 + (i - 1) * 66, S / 2); x.rotate(Math.PI / 4);
            x.strokeStyle = 'rgba(186,150,90,0.55)'; x.lineWidth = 4; x.strokeRect(-24, -24, 48, 48);
            x.strokeStyle = 'rgba(56,18,14,0.9)'; x.lineWidth = 2; x.strokeRect(-14, -14, 28, 28);
            x.restore();
          }
          x.fillStyle = 'rgba(172,154,118,0.85)'; for (i = 0; i < 26; i++) { x.fillRect(w0 + i * 8.2, h0 - 12, 3, 12); x.fillRect(w0 + i * 8.2, S - h0, 3, 12); }
          blotch(x, r, 8, [18, 12, 8], 0.10, 0.26, 16, 60);
          break;
        }
        case 'puddle': {
          var g = x.createRadialGradient(S / 2, S / 2, 10, S / 2, S / 2, S * 0.46);
          g.addColorStop(0, 'rgba(6,10,12,0.80)'); g.addColorStop(0.7, 'rgba(8,12,14,0.56)'); g.addColorStop(1, 'rgba(8,12,14,0)');
          x.save(); x.translate(S / 2, S / 2); x.scale(1, 0.72); x.translate(-S / 2, -S / 2);
          x.fillStyle = g; x.beginPath(); x.arc(S / 2, S / 2, S * 0.46, 0, 6.3); x.fill(); x.restore();
          x.fillStyle = 'rgba(150,170,180,0.16)'; x.beginPath(); x.ellipse(S * 0.4, S * 0.42, 26, 8, -0.4, 0, 6.3); x.fill();
          x.fillStyle = 'rgba(150,170,180,0.09)'; x.beginPath(); x.ellipse(S * 0.6, S * 0.56, 16, 5, -0.4, 0, 6.3); x.fill();
          break;
        }
        case 'blood': {
          var ox = S / 2, oy = S / 2;
          for (i = 0; i < 26; i++) { var ang = r() * 6.3, dd = r() * 70, rr = 8 + r() * 30; x.fillStyle = 'rgba(' + (70 + r() * 24 | 0) + ',' + (10 + r() * 8 | 0) + ',' + (8 + r() * 6 | 0) + ',' + (0.5 + r() * 0.4).toFixed(2) + ')'; x.beginPath(); x.ellipse(ox + Math.cos(ang) * dd, oy + Math.sin(ang) * dd * 0.7, rr, rr * (0.5 + r() * 0.5), ang, 0, 6.3); x.fill(); }
          x.fillStyle = 'rgba(52,8,6,0.85)'; x.beginPath(); x.ellipse(ox, oy, 46, 30, 0.2, 0, 6.3); x.fill();
          for (i = 0; i < 14; i++) { var a2 = r() * 6.3, d2 = 60 + r() * 50; x.beginPath(); x.ellipse(ox + Math.cos(a2) * d2, oy + Math.sin(a2) * d2 * 0.7, 2 + r() * 4, 2 + r() * 3, 0, 0, 6.3); x.fill(); }
          break;
        }
        case 'papers': {
          for (i = 0; i < 22; i++) {
            var px = 20 + r() * (S - 60), py = 20 + r() * (S - 60), pw = 12 + r() * 22, ph = 8 + r() * 16;
            x.save(); x.translate(px, py); x.rotate(r() * 3);
            x.fillStyle = 'rgba(' + (168 + r() * 50 | 0) + ',' + (160 + r() * 44 | 0) + ',' + (138 + r() * 40 | 0) + ',' + (0.55 + r() * 0.4).toFixed(2) + ')';
            x.fillRect(0, 0, pw, ph);
            x.fillStyle = 'rgba(40,36,28,0.4)'; x.fillRect(2, 2, pw - 5, 1.5); x.fillRect(2, 5, pw - 8, 1.2);
            x.restore();
          }
          break;
        }
        case 'bloodtrail': {
          for (i = 0; i < 16; i++) { var t2 = i / 16, px2 = 22 + t2 * (S - 60), py2 = S / 2 + Math.sin(i * 0.7) * 14; x.fillStyle = 'rgba(' + (64 + r() * 20 | 0) + ',10,8,' + (0.5 + r() * 0.35).toFixed(2) + ')'; x.beginPath(); x.ellipse(px2, py2, 12 + r() * 14, 6 + r() * 10, r() * 0.6 - 0.3, 0, 6.3); x.fill(); }
          break;
        }
        case 'glass': {
          for (i = 0; i < 24; i++) { var gx = S * 0.5 + (r() - 0.5) * 130, gy = S * 0.5 + (r() - 0.5) * 100; x.fillStyle = 'rgba(' + (140 + r() * 60 | 0) + ',' + (170 + r() * 50 | 0) + ',' + (176 + r() * 50 | 0) + ',' + (0.25 + r() * 0.35).toFixed(2) + ')'; x.beginPath(); x.moveTo(gx, gy); x.lineTo(gx + (r() - 0.5) * 26, gy + 4 + r() * 10); x.lineTo(gx + (r() - 0.5) * 14, gy + 14 + r() * 8); x.closePath(); x.fill(); }
          break;
        }
        case 'tape': {
          x.fillStyle = 'rgba(196,158,40,0.92)'; x.fillRect(0, S * 0.32, S, S * 0.36);
          x.fillStyle = 'rgba(20,18,12,0.9)'; for (i = -2; i < 14; i++) { x.beginPath(); x.moveTo(i * 34, S * 0.68); x.lineTo(i * 34 + 22, S * 0.32); x.lineTo(i * 34 + 38, S * 0.32); x.lineTo(i * 34 + 16, S * 0.68); x.closePath(); x.fill(); }
          for (i = 0; i < 24; i++) { x.fillStyle = 'rgba(92,84,60,0.35)'; x.fillRect(r() * S, S * 0.32 + r() * S * 0.36, 4 + r() * 18, 2 + r() * 3); }
          break;
        }
      }
      return c;
    });
  }

  // =====================================================================
  //  天花板上没亮的旧日光灯盘（只做视觉，不发光）
  // =====================================================================
  function lampOffTex() {
    return C('lampoff', function () {
      var W = 128, H = 160, c = mk(W, H), x = c.getContext('2d'), r = RNG(1881), i;
      x.fillStyle = '#3a3d3a'; x.fillRect(0, 0, W, H);
      x.strokeStyle = '#1a1d1d'; x.lineWidth = 6; x.strokeRect(4, 4, W - 8, H - 8);
      x.fillStyle = '#262a29'; x.fillRect(13, 13, W - 26, H - 26);
      for (i = 0; i < 2; i++) {
        var gx = 28 + i * 46;
        var g = x.createLinearGradient(gx, 0, gx + 16, 0);
        g.addColorStop(0, '#4a504c'); g.addColorStop(0.45, '#98a098'); g.addColorStop(1, '#424844');
        x.fillStyle = g; x.fillRect(gx, 24, 16, H - 48);
        x.fillStyle = 'rgba(16,20,18,0.55)'; x.fillRect(gx, 48, 16, 4); x.fillRect(gx, H - 52, 16, 4);
        x.fillStyle = 'rgba(150,160,150,0.18)'; x.fillRect(gx + 4, 24, 3, H - 48);
      }
      for (i = 0; i < 16; i++) { x.fillStyle = 'rgba(116,106,80,0.16)'; x.beginPath(); x.ellipse(r() * W, r() * H, 4 + r() * 8, 2 + r() * 4, r() * 3, 0, 6.3); x.fill(); }
      for (i = 0; i < 8; i++) { var bx = r() * W, by = r() * H, br = 10 + r() * 24; var bg = x.createRadialGradient(bx, by, 0, bx, by, br); bg.addColorStop(0, 'rgba(12,14,12,0.45)'); bg.addColorStop(1, 'rgba(12,14,12,0)'); x.fillStyle = bg; x.fillRect(bx - br, by - br, br * 2, br * 2); }
      return c;
    });
  }

  // =====================================================================
  //  墙上贴的旧标语 / 告示 / 民俗朱砂符 / 残页老黄历（港诡实录 / 纸嫁衣 中式阴暗写实风）
  // =====================================================================
  var POSTER_MILL = [
    { bg: '#cdb86a', band: '#8e1b18', title: '敕 令', sub: '镇 宅 封 煞', body: 0, talisman: 1 },
    { bg: '#c9bc96', band: '#961e18', title: '午夜禁行', sub: '封锁区域 · 严禁回头', body: 4, stamp: 1 },
    { bg: '#d4c8a6', band: '#1e2622', title: '七月十四', sub: '忌出行 · 忌应声 · 忌照镜', body: 0, calendar: 1 },
    { bg: '#a41c1a', band: '#1c0c0a', title: '囍', sub: '', body: 0, folkChar: '囍' },
    { bg: '#c4ba9a', band: '#283e38', title: '夜班守则', sub: '闻叩勿开 · 听名勿应', body: 5, stamp: 1 },
    { bg: '#d0c28e', band: '#7a1c18', title: '急 敕', sub: '封 门 镇 邪', body: 0, talisman: 1 }
  ];
  var POSTER_MALL = [
    { bg: '#cdb86a', band: '#8e1b18', title: '敕 令', sub: '百 邪 退 避', body: 0, talisman: 1 },
    { bg: '#c8bc98', band: '#961e18', title: '封 锁 令', sub: '大昌市刑警队 · 严禁入内', body: 4, stamp: 1 },
    { bg: '#d4c8a6', band: '#1c2420', title: '七月十四', sub: '诸事不宜 · 勿视暗角', body: 0, calendar: 1 },
    { bg: '#c6bc9e', band: '#243a36', title: '夜间值班', sub: '停电勿乘梯 · 见影即退', body: 5, stamp: 1 },
    { bg: '#cfc29e', band: '#6c1e1a', title: '寻 人 启 事', sub: '最后出现于深夜走廊', body: 3, photo: 1 },
    { bg: '#d6d2c6', band: '#181a1c', title: '奠', sub: '', body: 0, folkChar: '奠' }
  ];
  function posterTex(idx, mill) {
    return C('po' + (mill ? 'm' : 's') + idx, function () {
      var W = 160, H = 216, c = mk(W, H), x = c.getContext('2d'), r = RNG(1900 + idx * 17 + (mill ? 0 : 5)), i;
      var d = (mill ? POSTER_MILL : POSTER_MALL)[idx % 6];
      // 纸底 + 泛黄水渍潮斑
      x.fillStyle = '#5e5646'; x.fillRect(0, 0, W, H);
      x.fillStyle = d.bg; x.fillRect(2, 2, W - 4, H - 4);
      for (i = 0; i < 14; i++) {
        x.fillStyle = 'rgba(72,56,34,' + (0.05 + r() * 0.09).toFixed(2) + ')';
        x.beginPath(); x.ellipse(r() * W, r() * H, 10 + r() * 34, 6 + r() * 20, r() * 3, 0, 6.3); x.fill();
      }
      if (d.talisman) {
        // 中式黄纸朱砂镇宅符：暗红双边 + 敕令符头 + 折曲朱砂咒纹 + 镇煞印章
        x.strokeStyle = 'rgba(148,24,20,0.88)'; x.lineWidth = 4; x.strokeRect(14, 10, W - 28, H - 20);
        x.lineWidth = 1.5; x.strokeRect(20, 16, W - 40, H - 32);
        x.fillStyle = '#9c1b16'; x.textAlign = 'center'; x.textBaseline = 'middle';
        x.font = 'bold 28px "Songti SC","STSong","SimSun",serif';
        x.fillText(d.title, W / 2, 42);
        // 曲折朱砂符胆笔画
        x.strokeStyle = 'rgba(154,22,18,0.92)'; x.lineWidth = 4.2; x.lineCap = 'round'; x.lineJoin = 'round';
        x.beginPath();
        x.moveTo(W / 2, 62); x.lineTo(W / 2, 168);
        x.moveTo(W / 2 - 28, 78); x.lineTo(W / 2 + 28, 78);
        x.moveTo(W / 2 - 22, 96); x.bezierCurveTo(W / 2 + 34, 104, W / 2 - 36, 124, W / 2 + 24, 134);
        x.moveTo(W / 2 + 24, 134); x.bezierCurveTo(W / 2 - 30, 144, W / 2 + 30, 158, W / 2 - 18, 166);
        x.stroke();
        // 底部朱砂方印
        x.strokeStyle = 'rgba(166,24,20,0.86)'; x.lineWidth = 2.5; x.strokeRect(W / 2 - 18, 174, 36, 20);
        x.font = 'bold 12px "Songti SC","SimSun",serif'; x.fillText('镇煞', W / 2, 184);
      } else if (d.folkChar) {
        // 纸嫁衣风格：褪色暗红「囍」字剪纸 / 惨白灵堂「奠」字挂纸
        var isXi = d.folkChar === '囍';
        x.strokeStyle = isXi ? 'rgba(220,170,74,0.68)' : 'rgba(24,26,28,0.82)';
        x.lineWidth = 4; x.strokeRect(10, 10, W - 20, H - 20);
        x.lineWidth = 1.5; x.strokeRect(17, 17, W - 34, H - 34);
        x.fillStyle = isXi ? 'rgba(235,192,102,0.88)' : 'rgba(20,22,24,0.92)';
        x.textAlign = 'center'; x.textBaseline = 'middle';
        x.font = 'bold 104px "Songti SC","STSong","SimSun",serif';
        x.fillText(d.folkChar, W / 2, H / 2 + 6);
        // 潮湿裂痕与血渍暗斑
        for (i = 0; i < 6; i++) crack(x, r, r() * W, r() * H * 0.5, 40 + r() * 70, 'rgba(18,10,8,0.45)', 1.0);
      } else if (d.calendar) {
        // 港式撕页老黄历：中元七月十四
        x.fillStyle = '#8e1b18'; x.fillRect(8, 8, W - 16, 44);
        x.fillStyle = '#e6d8b4'; x.textAlign = 'center'; x.textBaseline = 'middle';
        x.font = 'bold 18px "Songti SC","SimSun",serif'; x.fillText('农历 · 中元', W / 2, 30);
        x.fillStyle = '#8a1614'; x.font = 'bold 62px "Songti SC","SimSun",serif'; x.fillText('十四', W / 2, 106);
        x.fillStyle = '#202420'; x.font = 'bold 13px "Songti SC","SimSun",serif'; x.fillText(d.sub, W / 2, 162);
        x.strokeStyle = 'rgba(140,24,20,0.6)'; x.lineWidth = 1.5; x.strokeRect(16, 176, W - 32, 24);
        x.fillStyle = '#7e1a16'; x.font = 'bold 12px "Songti SC","SimSun",serif'; x.fillText('诸事不宜 · 夜勿出门', W / 2, 188);
      } else {
        // 港式旧公屋/封锁区告示与寻人启事
        x.fillStyle = d.band; x.fillRect(10, 10, W - 20, 48);
        x.fillStyle = 'rgba(240,230,200,0.92)'; x.textAlign = 'center'; x.textBaseline = 'middle';
        x.font = 'bold ' + (d.title.length > 5 ? 22 : 26) + 'px "Songti SC","SimSun","STSong",serif';
        x.fillText(d.title, W / 2, 35);
        if (d.sub) { x.fillStyle = d.band; x.font = 'bold 11.5px "Songti SC","SimSun",serif'; x.fillText(d.sub, W / 2, 72); }
        var y = 88;
        if (d.photo) {
          x.fillStyle = '#2b261e'; x.fillRect(W / 2 - 34, 86, 68, 76); x.fillStyle = '#564f42'; x.fillRect(W / 2 - 30, 90, 60, 68);
          x.fillStyle = '#181512'; x.beginPath(); x.arc(W / 2, 118, 14, 0, 6.3); x.fill(); x.beginPath(); x.ellipse(W / 2, 148, 22, 16, 0, 0, 6.3); x.fill();
          y = 172;
        }
        for (i = 0; i < d.body; i++) {
          var lw = (i === d.body - 1) ? (W - 40) * 0.5 : (W - 36) * (0.72 + r() * 0.26);
          x.fillStyle = 'rgba(28,24,18,0.68)'; x.fillRect(16, y, lw, 4);
          x.fillStyle = 'rgba(28,24,18,0.34)'; x.fillRect(16, y + 8, lw * (0.6 + r() * 0.35), 2.5);
          y += 17;
        }
        if (d.stamp) {
          x.save(); x.translate(W - 38, H - 36); x.rotate(-0.22);
          x.strokeStyle = 'rgba(154,24,20,0.84)'; x.lineWidth = 3; x.strokeRect(-22, -14, 44, 28);
          x.fillStyle = 'rgba(154,24,20,0.84)'; x.font = 'bold 14px "Songti SC","SimSun",serif'; x.fillText('封锁', 0, 1); x.restore();
        }
      }
      // 纸边卷起 / 潮湿霉斑 / 撕角
      var eg = x.createLinearGradient(0, H - 28, 0, H); eg.addColorStop(0, 'rgba(26,20,12,0)'); eg.addColorStop(1, 'rgba(26,20,12,0.52)');
      x.fillStyle = eg; x.fillRect(2, H - 28, W - 4, 26);
      var tg = x.createLinearGradient(0, 0, 0, 18); tg.addColorStop(0, 'rgba(22,18,12,0.40)'); tg.addColorStop(1, 'rgba(22,18,12,0)');
      x.fillStyle = tg; x.fillRect(2, 2, W - 4, 16);
      if (r() < 0.55) { x.fillStyle = '#4a4336'; x.beginPath(); x.moveTo(W, 0); x.lineTo(W - 22, 0); x.lineTo(W, 20); x.closePath(); x.fill(); }
      for (i = 0; i < 8; i++) { x.fillStyle = 'rgba(54,42,22,0.18)'; x.fillRect(r() * W, r() * H, 18 + r() * 38, 2 + r() * 4); }
      return c;
    });
  }

  // 墙的上半截（1.0 → WALL_H）：同材质去掉墙裙 / 踢脚那一截，竖直方向往上接着铺
  function wallUpper(id) {
    return C('wu' + id, function () {
      var src = wall(id).cv, c = mk(), x = c.getContext('2d');
      if (id === 1) x.drawImage(src, 0, 70, S, 86, 0, 0, S, S);
      else if (id === 7) x.drawImage(src, 0, 58, S, 198, 0, 0, S, S);
      else x.drawImage(src, 0, 0, S, S, 0, 0, S, S);
      return c;
    });
  }

  // =====================================================================
  //  真 PBR 贴图派生：Sobel 法线贴图（NormalMap）+ 干湿粗糙度贴图（RoughnessMap）
  //  让手电扫过砖缝、湿洼、木纹、铁板铆钉时出现真实凹凸阴影与湿润镜面高光
  // =====================================================================
  function normalFrom(src, strength) {
    if (!src) return null;
    var s = strength == null ? 2.4 : strength;
    var key = 'nm_' + (src.__cid || (src.__cid = Math.random().toString(36).slice(2))) + '_' + s;
    return C(key, function () {
      var w = src.width, h = src.height;
      var c = mk(w, h), x = c.getContext('2d');
      var sd = src.getContext('2d').getImageData(0, 0, w, h).data;
      var lum = new Float32Array(w * h);
      for (var i = 0; i < w * h; i++) {
        lum[i] = (sd[i * 4] * 0.299 + sd[i * 4 + 1] * 0.587 + sd[i * 4 + 2] * 0.114) / 255;
      }
      var out = x.createImageData(w, h), od = out.data;
      for (var y = 0; y < h; y++) {
        var ym = (y - 1 + h) % h, yp = (y + 1) % h;
        for (var xx = 0; xx < w; xx++) {
          var xm = (xx - 1 + w) % w, xp = (xx + 1) % w;
          var tl = lum[ym * w + xm], tc = lum[ym * w + xx], tr = lum[ym * w + xp];
          var ml = lum[y * w + xm],                         mr = lum[y * w + xp];
          var bl = lum[yp * w + xm], bc = lum[yp * w + xx], br = lum[yp * w + xp];
          var gx = (tr + 2 * mr + br) - (tl + 2 * ml + bl);
          var gy = (bl + 2 * bc + br) - (tl + 2 * tc + tr);
          var nx = -gx * s, ny = -gy * s, nz = 1.0;
          var inv = 1 / Math.sqrt(nx * nx + ny * ny + nz * nz);
          var idx = (y * w + xx) * 4;
          od[idx] = c8((nx * inv * 0.5 + 0.5) * 255);
          od[idx + 1] = c8((ny * inv * 0.5 + 0.5) * 255);
          od[idx + 2] = c8((nz * inv * 0.5 + 0.5) * 255);
          od[idx + 3] = 255;
        }
      }
      x.putImageData(out, 0, 0);
      return c;
    });
  }

  function roughFrom(src, baseR, contrast, wetPatch) {
    if (!src) return null;
    var br = baseR == null ? 0.72 : baseR, ct = contrast == null ? 0.35 : contrast;
    var key = 'rg_' + (src.__cid || (src.__cid = Math.random().toString(36).slice(2))) + '_' + br + '_' + ct + (wetPatch ? '_w' : '');
    return C(key, function () {
      var w = src.width, h = src.height;
      var c = mk(w, h), x = c.getContext('2d');
      var sd = src.getContext('2d').getImageData(0, 0, w, h).data;
      var out = x.createImageData(w, h), od = out.data;
      var wf = wetPatch ? fbm(771, 3, 4) : null;
      for (var i = 0; i < w * h; i++) {
        var l = (sd[i * 4] * 0.299 + sd[i * 4 + 1] * 0.587 + sd[i * 4 + 2] * 0.114) / 255;
        // 暗缝/霉斑更粗糙，亮釉/磨损面更光滑
        var rv = br + (0.5 - l) * ct;
        if (wf && wf[i] > 0.62) rv *= 0.42; // 局部潮湿水膜反光
        rv = Math.max(0.08, Math.min(0.98, rv));
        var v = c8(rv * 255);
        od[i * 4] = v; od[i * 4 + 1] = v; od[i * 4 + 2] = v; od[i * 4 + 3] = 255;
      }
      x.putImageData(out, 0, 0);
      return c;
    });
  }

  // 第一人称风衣布纹 & 磨损金属微纹理（消除手部纯色塑料感）
  function microTex(kind) {
    return C('mc_' + kind, function () {
      var c = mk(128, 128), x = c.getContext('2d'), r = RNG(kind === 'cloth' ? 911 : 922), i;
      if (kind === 'cloth') {
        x.fillStyle = '#808080'; x.fillRect(0, 0, 128, 128);
        for (i = 0; i < 128; i += 2) {
          x.fillStyle = i % 4 === 0 ? 'rgba(255,255,255,0.08)' : 'rgba(0,0,0,0.12)';
          x.fillRect(0, i, 128, 1);
          x.fillRect(i, 0, 1, 128);
        }
        for (i = 0; i < 60; i++) {
          x.fillStyle = r() < 0.5 ? 'rgba(0,0,0,0.08)' : 'rgba(255,255,255,0.05)';
          x.fillRect(r() * 128, r() * 128, 8 + r() * 18, 2 + r() * 5);
        }
      } else {
        x.fillStyle = '#888888'; x.fillRect(0, 0, 128, 128);
        for (i = 0; i < 140; i++) {
          x.strokeStyle = r() < 0.5 ? 'rgba(255,255,255,0.14)' : 'rgba(12,10,8,0.18)';
          x.lineWidth = 0.6 + r() * 1.1;
          var ax = r() * 128, ay = r() * 128;
          x.beginPath(); x.moveTo(ax, ay); x.lineTo(ax + (r() - 0.5) * 44, ay + (r() - 0.5) * 8); x.stroke();
        }
      }
      return c;
    });
  }

  return {
    wall: wall, wallUpper: wallUpper, furn: furnTex, floor: floor, ceil: ceilTex, door: doorTex, decal: decal, glow: glowCanvas,
    lampOff: lampOffTex, poster: posterTex, normalFrom: normalFrom, roughFrom: roughFrom, microTex: microTex, S: S
  };
})();
