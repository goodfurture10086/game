/* 神秘复苏 · 第一人称 3D（2.5D 光线投射）渲染器 —— 纯 Canvas 2D，零外部素材
   - 逐列 DDA 打墙（墙 / 家具 / 门都是材质格）+ 逐行地板/顶棚投射 + 精灵 billboard（带深度裁剪）
   - 手电光锥 / 红鬼烛 / 鬼眼红光 / 吸顶灯池 / 鬼御里世界全黑 / 雾
   - 内部分辨率 640×360，最近邻放大到 960×540（老式恐怖游戏那种颗粒感）
   对外：MR.FP.setWorld(world, ents) / MR.FP.syncDoors(ents) / MR.FP.render(vctx, view) */
window.MR = window.MR || {};
MR.FP = (function () {
  'use strict';

  var FW = 480, FH = 270, TEX = 64, TS = 32;   // 内部画面 / 纹理边长 / 每格像素
  var PLANE = 0.70;                            // 视平面长度（≈ 70° 视场）

  // 材质格编号
  var M_PLASTER = 1, M_CONCRETE = 2, M_TILE = 3, M_STEEL = 4, M_WOOD = 5, M_BRICK = 6, M_GREEN = 7, M_GLASS = 8;
  var M_SHELF = 20, M_MACHINE = 21, M_CABINET = 22, M_CRATE = 23, M_COUNTER = 24, M_LOCKER = 25, M_VENDING = 26, M_PILLAR = 27, M_RACK = 28;
  var M_DOOR = 30, M_DOOR_METAL = 31;

  var fpC = null, fctx = null, img = null, buf = null, zbuf = null;
  var matW = 0, matH = 0, mat = null;
  var lampGrid = null;
  var tex = {};                 // 纹理（64×64 RGBA Uint8）
  var matTex = [];              // 材质编号 → 纹理
  var spr = {};                 // 精灵 canvas
  var sprInfo = {};             // 精灵 {w,h}
  var rngS = 12345;
  function rnd() { rngS = (rngS * 1664525 + 1013904223) >>> 0; return rngS / 4294967296; }

  function mk(w, h) { var c = document.createElement('canvas'); c.width = w; c.height = h; return c; }
  function rgb(r, g, b) { return [r | 0, g | 0, b | 0]; }

  // ---------- 程序纹理 ----------
  function mkTex(draw) {
    var c = mk(TEX, TEX), x = c.getContext('2d');
    draw(x);
    return x.getImageData(0, 0, TEX, TEX).data;
  }
  function noiseOn(x, n, a, col) {
    for (var i = 0; i < n; i++) {
      x.fillStyle = 'rgba(' + (col ? col : '0,0,0') + ',' + (rnd() * a).toFixed(3) + ')';
      var s = 1 + (rnd() * 3 | 0);
      x.fillRect(rnd() * TEX | 0, rnd() * TEX | 0, s, s);
    }
  }
  function buildTextures() {
    rngS = 777;
    // 旧灰绿抹灰墙 + 墨绿墙裙
    tex.plaster = mkTex(function (x) {
      x.fillStyle = '#6f7468'; x.fillRect(0, 0, TEX, TEX);
      for (var i = 0; i < 30; i++) { x.fillStyle = 'rgba(' + (rnd() < 0.5 ? '40,44,38' : '128,132,118') + ',' + (0.06 + rnd() * 0.10).toFixed(2) + ')'; x.fillRect(rnd() * TEX | 0, rnd() * TEX | 0, 4 + rnd() * 22 | 0, 2 + rnd() * 10 | 0); }
      x.fillStyle = '#3d5248'; x.fillRect(0, 40, TEX, 24);
      x.fillStyle = 'rgba(20,28,24,0.55)'; x.fillRect(0, 39, TEX, 2);
      x.fillStyle = 'rgba(190,196,170,0.10)'; x.fillRect(0, 41, TEX, 2);
      // 水渍往下淌
      for (var j = 0; j < 6; j++) { var sx = rnd() * TEX | 0; x.fillStyle = 'rgba(24,30,22,0.20)'; x.fillRect(sx, 16 + rnd() * 14 | 0, 2, 16 + rnd() * 18 | 0); }
      noiseOn(x, 60, 0.16);
    });
    tex.concrete = mkTex(function (x) {
      x.fillStyle = '#5d605d'; x.fillRect(0, 0, TEX, TEX);
      for (var i = 0; i < 26; i++) { x.fillStyle = 'rgba(' + (rnd() < 0.5 ? '34,36,34' : '112,114,110') + ',' + (0.06 + rnd() * 0.10).toFixed(2) + ')'; x.fillRect(rnd() * TEX | 0, rnd() * TEX | 0, 6 + rnd() * 26 | 0, 2 + rnd() * 8 | 0); }
      x.strokeStyle = 'rgba(24,26,24,0.45)'; x.lineWidth = 1;
      x.beginPath(); x.moveTo(32, 0); x.lineTo(32, TEX); x.moveTo(0, 32); x.lineTo(TEX, 32); x.stroke();
      noiseOn(x, 70, 0.18);
    });
    tex.tile = mkTex(function (x) {
      x.fillStyle = '#9a917c'; x.fillRect(0, 0, TEX, TEX);
      x.fillStyle = 'rgba(60,52,36,0.55)';
      x.fillRect(0, 31, TEX, 2); x.fillRect(0, 63, TEX, 1); x.fillRect(31, 0, 2, TEX); x.fillRect(63, 0, 1, TEX);
      x.fillStyle = 'rgba(224,214,188,0.22)'; x.fillRect(0, 0, 31, 2); x.fillRect(0, 0, 2, 31);
      x.fillStyle = '#87806d'; x.fillRect(0, 0, 1, TEX); x.fillRect(0, 0, TEX, 1);
      noiseOn(x, 40, 0.12);
    });
    tex.steel = mkTex(function (x) {
      x.fillStyle = '#4c5457'; x.fillRect(0, 0, TEX, TEX);
      x.strokeStyle = 'rgba(22,26,28,0.7)'; x.lineWidth = 2; x.strokeRect(1, 1, TEX - 2, TEX - 2);
      x.strokeStyle = 'rgba(120,132,134,0.22)'; x.lineWidth = 1; x.strokeRect(4, 4, TEX - 8, TEX - 8);
      for (var i = 0; i < 4; i++) { x.fillStyle = '#2c3235'; x.beginPath(); x.arc(i % 2 ? 56 : 8, i < 2 ? 8 : 56, 2, 0, 6.3); x.fill(); }
      noiseOn(x, 30, 0.12);
    });
    tex.wood = mkTex(function (x) {
      x.fillStyle = '#5b452c'; x.fillRect(0, 0, TEX, TEX);
      for (var i = 0; i < 14; i++) { x.fillStyle = 'rgba(' + (rnd() < 0.5 ? '38,26,14' : '110,88,56') + ',' + (0.10 + rnd() * 0.14).toFixed(2) + ')'; x.fillRect(0, i * 5 | 0, TEX, 1 + rnd() * 2 | 0); }
      x.fillStyle = 'rgba(24,16,8,0.55)'; x.fillRect(31, 0, 1, TEX);
      noiseOn(x, 26, 0.14);
    });
    tex.brick = mkTex(function (x) {
      x.fillStyle = '#4a3229'; x.fillRect(0, 0, TEX, TEX);
      for (var row = 0; row < 8; row++) {
        for (var col = 0; col < 4; col++) {
          var off = row % 2 ? 8 : 0;
          var v = 0.86 + rnd() * 0.24;
          x.fillStyle = 'rgb(' + (92 * v | 0) + ',' + (56 * v | 0) + ',' + (42 * v | 0) + ')';
          x.fillRect(col * 16 + off + 1, row * 8 + 1, 14, 6);
        }
      }
      noiseOn(x, 40, 0.16);
    });
    tex.greenpaint = mkTex(function (x) {
      x.fillStyle = '#44584c'; x.fillRect(0, 0, TEX, TEX);
      x.fillStyle = 'rgba(24,32,26,0.55)'; x.fillRect(0, 0, TEX, 3); x.fillRect(0, 61, TEX, 3);
      // 上半截剥落的灰泥
      x.fillStyle = '#7b7d6e'; x.fillRect(0, 0, TEX, 15);
      x.fillStyle = '#5b6c5c'; x.fillRect(0, 15, TEX, 2);
      for (var i = 0; i < 7; i++) { x.fillStyle = 'rgba(60,74,62,0.85)'; x.fillRect(rnd() * TEX | 0, 12 + rnd() * 6 | 0, 4 + rnd() * 9 | 0, 2 + rnd() * 7 | 0); }
      for (var j = 0; j < 5; j++) { x.fillStyle = 'rgba(20,26,20,0.25)'; x.fillRect(rnd() * TEX | 0, 20 + rnd() * 30 | 0, 2, 12 + rnd() * 20 | 0); }
      noiseOn(x, 46, 0.14);
    });
    tex.glass = mkTex(function (x) {
      x.fillStyle = '#2d4044'; x.fillRect(0, 0, TEX, TEX);
      x.fillStyle = 'rgba(150,176,170,0.20)'; x.beginPath(); x.moveTo(4, 60); x.lineTo(28, 4); x.lineTo(40, 4); x.lineTo(16, 60); x.closePath(); x.fill();
      x.fillStyle = 'rgba(150,176,170,0.10)'; x.beginPath(); x.moveTo(30, 60); x.lineTo(54, 4); x.lineTo(60, 4); x.lineTo(36, 60); x.closePath(); x.fill();
      x.strokeStyle = '#141c1e'; x.lineWidth = 4; x.strokeRect(2, 2, TEX - 4, TEX - 4);
      x.fillStyle = '#0f1517'; x.fillRect(30, 0, 4, TEX);
      noiseOn(x, 20, 0.10);
    });

    // ---- 家具块 ----
    tex.shelf = mkTex(function (x) {
      x.fillStyle = '#2c2a25'; x.fillRect(0, 0, TEX, TEX);
      x.fillStyle = '#3a362e'; x.fillRect(0, 0, TEX, 5);
      var cols = ['#8a4b3a', '#7d7448', '#3d5f6b', '#6c5a3f', '#7a3c4a', '#4c6b50', '#8a7a4c', '#5a4a6a'];
      for (var s = 0; s < 3; s++) {
        var y0 = 8 + s * 18;
        x.fillStyle = '#1c1a16'; x.fillRect(2, y0, TEX - 4, 14);
        for (var i = 0; i < 8; i++) {
          if (rnd() < 0.18) continue;
          x.fillStyle = cols[rnd() * cols.length | 0];
          x.globalAlpha = 0.55 + rnd() * 0.35;
          var bw = 4 + rnd() * 4 | 0, bh = 5 + rnd() * 7 | 0;
          x.fillRect(3 + i * 7.5, y0 + 14 - bh, bw, bh);
          x.globalAlpha = 1;
        }
        x.fillStyle = '#4a4438'; x.fillRect(2, y0 + 14, TEX - 4, 2);
      }
    });
    tex.machine = mkTex(function (x) {
      x.fillStyle = '#30332f'; x.fillRect(0, 0, TEX, TEX);
      x.fillStyle = '#474c44'; x.fillRect(4, 6, TEX - 8, 30);
      x.fillStyle = '#22241f'; x.fillRect(8, 10, 18, 22); x.fillRect(34, 10, 22, 22);
      x.fillStyle = '#b9ad8c'; x.fillRect(30, 16, 22, 3); x.fillRect(10, 22, 16, 2);
      x.fillStyle = '#8a6a34'; x.beginPath(); x.arc(16, 20, 5, 0, 6.3); x.fill();
      x.fillStyle = '#2a2c27'; x.fillRect(0, 40, TEX, 24);
      x.fillStyle = '#3d4038'; for (var i = 0; i < 4; i++) x.fillRect(3, 43 + i * 6, TEX - 6, 3);
      noiseOn(x, 26, 0.16);
    });
    tex.cabinet = mkTex(function (x) {
      x.fillStyle = '#3f474a'; x.fillRect(0, 0, TEX, TEX);
      x.strokeStyle = '#1d2224'; x.lineWidth = 3; x.strokeRect(2, 2, TEX - 4, TEX - 4);
      x.strokeStyle = 'rgba(140,150,150,0.25)'; x.lineWidth = 1; x.strokeRect(6, 6, TEX - 12, TEX - 12);
      x.fillStyle = '#b08a3e'; x.fillRect(30, 28, 4, 10);
      x.fillStyle = '#c94a3a'; x.beginPath(); x.arc(14, 12, 2.2, 0, 6.3); x.fill();
      x.fillStyle = '#3fbf6a'; x.beginPath(); x.arc(22, 12, 2.2, 0, 6.3); x.fill();
      x.fillStyle = 'rgba(210,200,140,0.55)'; x.fillRect(36, 44, 18, 8);
      noiseOn(x, 20, 0.14);
    });
    tex.crate = mkTex(function (x) {
      x.fillStyle = '#5a442b'; x.fillRect(0, 0, TEX, TEX);
      x.strokeStyle = '#332416'; x.lineWidth = 3; x.strokeRect(2, 2, TEX - 4, TEX - 4);
      x.beginPath(); x.moveTo(2, 2); x.lineTo(TEX - 2, TEX - 2); x.moveTo(TEX - 2, 2); x.lineTo(2, TEX - 2); x.stroke();
      x.fillStyle = '#6e5636'; x.fillRect(15, 15, TEX - 30, TEX - 30);
      noiseOn(x, 22, 0.18);
    });
    tex.counter = mkTex(function (x) {
      x.fillStyle = '#5e4a30'; x.fillRect(0, 0, TEX, TEX);
      x.fillStyle = '#7a6140'; x.fillRect(0, 0, TEX, 10);
      x.fillStyle = 'rgba(210,180,120,0.12)'; x.fillRect(0, 10, TEX, 2);
      for (var i = 0; i < 4; i++) { x.fillStyle = '#4a3824'; x.fillRect(6 + i * 15, 14, 10, TEX - 22); }
      x.fillStyle = '#b08a3e'; x.fillRect(28, 34, 8, 3);
      noiseOn(x, 18, 0.12);
    });
    tex.locker = mkTex(function (x) {
      x.fillStyle = '#33403f'; x.fillRect(0, 0, TEX, TEX);
      for (var i = 0; i < 3; i++) {
        x.fillStyle = '#3e4d4b'; x.fillRect(3 + i * 20, 3, 18, TEX - 6);
        x.fillStyle = 'rgba(18,24,24,0.7)'; x.fillRect(3 + i * 20, 3, 18, 2);
        x.fillStyle = '#20292a'; x.fillRect(8 + i * 20, 12, 8, 2); x.fillRect(8 + i * 20, 16, 8, 2);
        x.fillStyle = '#9a8a5a'; x.fillRect(17 + i * 20, 34, 2, 6);
      }
      noiseOn(x, 24, 0.14);
    });
    tex.vending = mkTex(function (x) {
      x.fillStyle = '#5a2724'; x.fillRect(0, 0, TEX, TEX);
      x.fillStyle = '#1a2226'; x.fillRect(6, 6, 34, 40);
      var cols = ['#c9a04a', '#4a8a9a', '#b04a3a', '#6a9a4a', '#d0d0b0'];
      for (var r = 0; r < 4; r++) for (var c = 0; c < 3; c++) { x.fillStyle = cols[(r + c) % cols.length]; x.globalAlpha = 0.65; x.fillRect(9 + c * 10, 9 + r * 9, 7, 6); x.globalAlpha = 1; }
      x.fillStyle = '#e8dcc0'; x.fillRect(9, 36, 28, 6);
      x.fillStyle = '#141a1a'; x.fillRect(44, 20, 14, 22);
      x.fillStyle = '#3a1a18'; x.fillRect(44, 46, 14, 12);
      noiseOn(x, 14, 0.12);
    });
    tex.pillar = mkTex(function (x) {
      x.fillStyle = '#6e6a5e'; x.fillRect(0, 0, TEX, TEX);
      for (var i = 0; i < 8; i++) { x.fillStyle = 'rgba(' + (rnd() < 0.5 ? '40,38,32' : '126,120,106') + ',' + (0.10 + rnd() * 0.10).toFixed(2) + ')'; x.fillRect(0, i * 8, TEX, 2); }
      x.fillStyle = 'rgba(20,18,14,0.5)'; x.fillRect(0, 30, TEX, 2); x.fillRect(0, 58, TEX, 2);
      noiseOn(x, 20, 0.12);
    });
    tex.rack = mkTex(function (x) {
      x.fillStyle = '#3a3f3f'; x.fillRect(0, 0, TEX, TEX);
      x.fillStyle = '#15191a'; x.fillRect(4, 8, TEX - 8, 3); x.fillRect(4, 28, TEX - 8, 3); x.fillRect(4, 48, TEX - 8, 3);
      var cols = ['#3c4a46', '#42383a', '#3f4248', '#4a4436', '#34504a'];
      for (var i = 0; i < 7; i++) { x.fillStyle = cols[rnd() * cols.length | 0]; var hx = 6 + i * 8; x.fillRect(hx, 11 + (rnd() * 4 | 0), 6, 16 + rnd() * 4 | 0); x.fillRect(hx, 31 + (rnd() * 4 | 0), 6, 16 + rnd() * 4 | 0); }
      noiseOn(x, 18, 0.14);
    });
    tex.door = mkTex(function (x) {
      x.fillStyle = '#3a2c1a'; x.fillRect(0, 0, TEX, TEX);
      x.fillStyle = '#5f482b'; x.fillRect(4, 2, TEX - 8, TEX - 4);
      x.fillStyle = 'rgba(30,20,10,0.6)'; x.fillRect(14, 10, 16, 20); x.fillRect(34, 10, 16, 20); x.fillRect(14, 36, 16, 20); x.fillRect(34, 36, 16, 20);
      x.fillStyle = '#c9a45c'; x.beginPath(); x.arc(51, 34, 2.6, 0, 6.3); x.fill();
      x.fillStyle = 'rgba(232,214,170,0.35)'; x.fillRect(24, 6, 14, 5);
      noiseOn(x, 20, 0.14);
    });
    tex.doormetal = mkTex(function (x) {
      x.fillStyle = '#2f383b'; x.fillRect(0, 0, TEX, TEX);
      x.fillStyle = '#465458'; x.fillRect(4, 2, TEX - 8, TEX - 4);
      x.fillStyle = 'rgba(16,22,24,0.6)'; x.fillRect(10, 10, TEX - 20, 18);
      x.fillStyle = '#c9a45c'; x.fillRect(50, 32, 4, 10);
      x.fillStyle = 'rgba(200,210,210,0.14)'; x.fillRect(10, 40, TEX - 20, 14);
      noiseOn(x, 16, 0.12);
    });

    matTex = [];
    matTex[M_PLASTER] = tex.plaster; matTex[M_CONCRETE] = tex.concrete; matTex[M_TILE] = tex.tile; matTex[M_STEEL] = tex.steel;
    matTex[M_WOOD] = tex.wood; matTex[M_BRICK] = tex.brick; matTex[M_GREEN] = tex.greenpaint; matTex[M_GLASS] = tex.glass;
    matTex[M_SHELF] = tex.shelf; matTex[M_MACHINE] = tex.machine; matTex[M_CABINET] = tex.cabinet; matTex[M_CRATE] = tex.crate;
    matTex[M_COUNTER] = tex.counter; matTex[M_LOCKER] = tex.locker; matTex[M_VENDING] = tex.vending; matTex[M_PILLAR] = tex.pillar; matTex[M_RACK] = tex.rack;
    matTex[M_DOOR] = tex.door; matTex[M_DOOR_METAL] = tex.doormetal;
  }

  // ---------- 主题 → 墙/地 材质 ----------
  function themeWall(th, mill) {
    switch (th) {
      case 'loom': return mill ? M_GREEN : M_BRICK;
      case 'warehouse': return mill ? M_BRICK : M_PLASTER;
      case 'power': return M_STEEL;
      case 'locker': return M_PLASTER;
      case 'office': return M_PLASTER;
      case 'security': return M_CONCRETE;
      case 'jewel': return M_TILE;
      case 'electronics': return M_TILE;
      case 'shelf': return M_TILE;
      case 'fitting': return M_PLASTER;
      case 'hall': return M_TILE;
      default: return mill ? M_PLASTER : M_TILE;
    }
  }
  function themeFloor(th, mill) {
    switch (th) {
      case 'loom': return M_WOOD;
      case 'warehouse': return M_CONCRETE;
      case 'power': return M_STEEL;
      case 'locker': return M_CONCRETE;
      case 'office': return M_WOOD;
      case 'security': return M_CONCRETE;
      case 'jewel': return M_TILE;
      case 'electronics': return M_WOOD;
      case 'shelf': return M_TILE;
      case 'fitting': return M_WOOD;
      case 'hall': return M_TILE;
      default: return M_PLASTER;   // 走廊：水磨石（用抹灰贴图偏暗版）
    }
  }
  function themeFloorTex(th, mill) {
    // 地板用与墙分开的一套纹理（复用纹理但换样式）
    if (th === 'loom') return floortex.wood2;
    if (th === 'warehouse' || th === 'locker' || th === 'security') return floortex.concrete2;
    if (th === 'power') return floortex.steel2;
    if (th === 'office' || th === 'electronics' || th === 'fitting') return floortex.wood2;
    if (th === 'hall' || th === 'jewel' || th === 'shelf') return floortex.tile2;
    return mill ? floortex.terrazzo : floortex.tile2;
  }
  var floortex = {};
  function buildFloorTextures() {
    rngS = 4242;
    floortex.tile2 = mkTex(function (x) {
      x.fillStyle = '#8f8672'; x.fillRect(0, 0, TEX, TEX);
      x.fillStyle = 'rgba(40,34,24,0.55)'; x.fillRect(0, 31, TEX, 2); x.fillRect(31, 0, 2, TEX);
      x.fillStyle = 'rgba(216,206,180,0.18)'; x.fillRect(0, 0, TEX, 2); x.fillRect(0, 0, 2, TEX);
      for (var i = 0; i < 20; i++) { x.fillStyle = 'rgba(' + (rnd() < 0.5 ? '60,52,38' : '150,140,118') + ',' + (0.06 + rnd() * 0.08).toFixed(2) + ')'; x.fillRect(rnd() * TEX | 0, rnd() * TEX | 0, 3 + rnd() * 10 | 0, 2 + rnd() * 6 | 0); }
      noiseOn(x, 30, 0.10);
    });
    floortex.wood2 = mkTex(function (x) {
      x.fillStyle = '#4f3d28'; x.fillRect(0, 0, TEX, TEX);
      for (var i = 0; i < 8; i++) {
        x.fillStyle = 'rgba(' + (rnd() < 0.5 ? '30,22,12' : '104,84,54') + ',' + (0.10 + rnd() * 0.14).toFixed(2) + ')';
        x.fillRect(0, i * 8, TEX, 7);
        x.fillStyle = 'rgba(18,12,6,0.65)'; x.fillRect(0, i * 8 + 7, TEX, 1);
        x.fillStyle = 'rgba(16,10,6,0.6)'; x.fillRect((i % 2 ? 16 : 48), i * 8, 1, 7);
      }
      noiseOn(x, 20, 0.12);
    });
    floortex.concrete2 = mkTex(function (x) {
      x.fillStyle = '#4d504d'; x.fillRect(0, 0, TEX, TEX);
      for (var i = 0; i < 28; i++) { x.fillStyle = 'rgba(' + (rnd() < 0.5 ? '28,30,28' : '96,98,94') + ',' + (0.06 + rnd() * 0.10).toFixed(2) + ')'; x.fillRect(rnd() * TEX | 0, rnd() * TEX | 0, 4 + rnd() * 18 | 0, 2 + rnd() * 8 | 0); }
      x.strokeStyle = 'rgba(20,22,20,0.5)'; x.lineWidth = 1; x.strokeRect(0, 0, TEX, TEX);
      noiseOn(x, 40, 0.14);
    });
    floortex.steel2 = mkTex(function (x) {
      x.fillStyle = '#3d4447'; x.fillRect(0, 0, TEX, TEX);
      x.strokeStyle = 'rgba(18,22,24,0.6)'; x.lineWidth = 1;
      for (var i = 0; i < 4; i++) { x.strokeRect(i * 16 + 0.5, 0.5, 15, TEX); }
      x.fillStyle = 'rgba(130,140,142,0.10)'; for (var j = 0; j < 6; j++) x.fillRect(4 + j * 10, 4, 2, TEX - 8);
      noiseOn(x, 16, 0.10);
    });
    floortex.terrazzo = mkTex(function (x) {
      x.fillStyle = '#7c7767'; x.fillRect(0, 0, TEX, TEX);
      for (var i = 0; i < 90; i++) { x.fillStyle = 'rgba(' + (rnd() < 0.5 ? '40,38,30' : '170,162,140') + ',' + (0.15 + rnd() * 0.3).toFixed(2) + ')'; x.fillRect(rnd() * TEX | 0, rnd() * TEX | 0, 2, 2); }
      x.fillStyle = 'rgba(180,140,70,0.35)'; x.fillRect(0, 30, TEX, 2); x.fillRect(30, 0, 2, TEX);
      noiseOn(x, 20, 0.10);
    });
  }

  // ---------- 精灵（canvas）----------
  function trimSprite(c) {
    var w = c.width, h = c.height, x = c.getContext('2d'), d = x.getImageData(0, 0, w, h).data;
    var x0 = w, y0 = h, x1 = 0, y1 = 0;
    for (var yy = 0; yy < h; yy++) for (var xx = 0; xx < w; xx++) {
      if (d[(yy * w + xx) * 4 + 3] > 8) { if (xx < x0) x0 = xx; if (xx > x1) x1 = xx; if (yy < y0) y0 = yy; if (yy > y1) y1 = yy; }
    }
    if (x1 < x0) return c;
    var out = mk(x1 - x0 + 1, y1 - y0 + 1);
    out.getContext('2d').drawImage(c, -x0, -y0);
    return out;
  }
  function figureSprite(kind, red, mode) {
    mode = mode || 0;
    var c = mk(300, 320), x = c.getContext('2d');
    try {
      x.save(); x.translate(150, 280); x.scale(3.1, 3.1);
      MR.GHOSTART.drawFigure(x, kind, 0, 0, {
        red: !!red, alpha: 1,
        g: { mode: mode === 2 ? 'attack' : 'idle', cryOn: true, knockOn: true, watchT: 0.2, patOn: false, callOn: false, coughOn: false, severed: 0 },
        time: 1.7 + mode * 0.9, player: null, hunt: mode === 1
      });
      x.restore();
    } catch (e) { x.fillStyle = red ? 'rgba(200,50,40,0.9)' : 'rgba(8,8,10,0.95)'; x.beginPath(); x.ellipse(150, 200, 40, 90, 0, 0, 6.3); x.fill(); }
    return trimSprite(c);
  }
  // 鬼的多帧（mode：0 待机 / 1 追杀 / 2 扑击）；头像帧另外按需生成，不拖慢启动
  function figureFrame(kind, red, mode) {
    var k = (red ? 'gr_' : 'g_') + kind + (mode ? '_' + mode : '');
    if (!spr[k]) spr[k] = figureSprite(kind, red, mode);
    return spr[k];
  }
  function makePerson(o, pose) {
    pose = pose || 0;
    var w = 64, h = 128, c = mk(w, h), x = c.getContext('2d');
    var coat = o.coat || '#1f2329', pants = o.pants || '#16181c', skin = o.skin || '#8a7462';
    // 腿（pose 1/2 = 迈左 / 迈右）
    x.fillStyle = pants;
    var l1 = pose === 1 ? 31 : 36, l2 = pose === 2 ? 31 : 36;
    x.fillRect(22, 84, 8, l1); x.fillRect(34, 84, 8, l2);
    x.fillStyle = '#0c0d0f'; x.fillRect(20, 84 + l1, 11, 6); x.fillRect(33, 84 + l2, 11, 6);
    // 身子（旧外套，走动时微微起伏）
    var tY = pose ? -1 : 0;
    x.fillStyle = coat; x.beginPath(); x.moveTo(18, 44 + tY); x.lineTo(46, 44 + tY); x.lineTo(50, 90); x.lineTo(14, 90); x.closePath(); x.fill();
    x.fillStyle = 'rgba(255,255,255,0.06)'; x.fillRect(20, 46 + tY, 6, 40);
    // 手（走动时前后摆）
    x.fillStyle = coat; x.fillRect(10 - (pose === 1 ? 2 : 0), 50 + (pose === 1 ? -4 : pose === 2 ? 3 : 0), 8, 36); x.fillRect(46 + (pose === 2 ? 2 : 0), 50 + (pose === 2 ? -4 : pose === 1 ? 3 : 0), 8, 36);
    x.fillStyle = skin; x.fillRect(10 - (pose === 1 ? 2 : 0), 84 + (pose === 1 ? -4 : pose === 2 ? 3 : 0), 8, 9); x.fillRect(46 + (pose === 2 ? 2 : 0), 84 + (pose === 2 ? -4 : pose === 1 ? 3 : 0), 8, 9);
    // 头
    x.fillStyle = skin; x.beginPath(); x.ellipse(32, 30 + tY, 11, 13, 0, 0, 6.3); x.fill();
    x.fillStyle = o.hair || '#15120f'; x.beginPath(); x.ellipse(32, 24 + tY, 12, 9, 0, Math.PI, 0); x.fill();
    x.fillStyle = 'rgba(0,0,0,0.55)'; x.fillRect(25, 29 + tY, 4, 2); x.fillRect(35, 29 + tY, 4, 2);
    if (o.lamp) { x.fillStyle = '#ffe9b0'; x.fillRect(40, 62 + tY, 4, 6); }
    return trimSprite(c);
  }
  function makeCorpse() {
    var w = 120, h = 64, c = mk(w, h), x = c.getContext('2d');
    x.fillStyle = 'rgba(10,8,8,0.85)'; x.beginPath(); x.ellipse(60, 48, 48, 10, 0, 0, 6.3); x.fill();
    x.fillStyle = '#2a2c30'; x.beginPath(); x.ellipse(58, 36, 42, 13, -0.06, 0, 6.3); x.fill();
    x.fillStyle = '#8a7462'; x.beginPath(); x.arc(16, 34, 10, 0, 6.3); x.fill();
    x.fillStyle = '#14110e'; x.beginPath(); x.arc(14, 30, 9, Math.PI, 0); x.fill();
    x.fillStyle = 'rgba(110,18,14,0.8)'; x.beginPath(); x.ellipse(40, 46, 22, 5, 0.06, 0, 6.3); x.fill();
    x.fillStyle = '#1c1e22'; x.fillRect(84, 30, 26, 8);
    return trimSprite(c);
  }
  function makeMannequin(headless) {
    var w = 64, h = 128, c = mk(w, h), x = c.getContext('2d');
    x.fillStyle = '#b9b6ad'; x.fillRect(26, 86, 5, 34); x.fillRect(35, 86, 5, 34);
    x.fillStyle = '#d2cfc4'; x.beginPath(); x.moveTo(20, 40); x.lineTo(44, 40); x.lineTo(48, 88); x.lineTo(16, 88); x.closePath(); x.fill();
    x.fillStyle = 'rgba(255,255,255,0.25)'; x.fillRect(22, 44, 5, 40);
    if (!headless) { x.fillStyle = '#cfccc2'; x.beginPath(); x.ellipse(32, 24, 9, 12, 0, 0, 6.3); x.fill(); }
    else { x.fillStyle = '#8e8a80'; x.fillRect(26, 36, 12, 6); }
    return trimSprite(c);
  }
  function makeSimple(kind) {
    var w = 96, h = 96, c = mk(w, h), x = c.getContext('2d');
    if (kind === 'note') { x.fillStyle = '#d9d0b6'; x.save(); x.translate(48, 70); x.rotate(-0.25); x.fillRect(-16, -11, 32, 22); x.fillStyle = 'rgba(60,50,30,0.55)'; for (var i = 0; i < 4; i++) x.fillRect(-10, -6 + i * 4, 20 - (i % 2) * 6, 1.4); x.restore(); }
    else if (kind === 'relic' || kind === 'recover') { x.fillStyle = kind === 'recover' ? '#7a3c2a' : '#5a4a3a'; x.beginPath(); x.ellipse(48, 66, 18, 22, 0, 0, 6.3); x.fill(); x.fillStyle = 'rgba(220,200,150,0.35)'; x.fillRect(34, 56, 28, 3); x.fillStyle = 'rgba(0,0,0,0.6)'; x.beginPath(); x.ellipse(48, 58, 10, 5, 0, 0, 6.3); x.fill(); }
    else if (kind === 'omen') { x.fillStyle = '#4c4438'; x.beginPath(); x.ellipse(48, 68, 22, 16, 0, 0, 6.3); x.fill(); x.fillStyle = 'rgba(196,170,120,0.25)'; x.fillRect(30, 60, 36, 4); x.fillStyle = '#2a241c'; x.beginPath(); x.ellipse(48, 56, 12, 8, 0, 0, 6.3); x.fill(); }
    else if (kind === 'ghostling') { x.fillStyle = 'rgba(6,6,8,0.95)'; x.beginPath(); x.ellipse(48, 68, 20, 18, 0, 0, 6.3); x.fill(); x.beginPath(); x.ellipse(40, 58, 10, 12, 0.4, 0, 6.3); x.fill(); x.fillStyle = 'rgba(180,40,34,0.7)'; x.fillRect(41, 62, 3, 2); x.fillRect(51, 62, 3, 2); }
    else if (kind === 'elevator') { x.fillStyle = '#2a3236'; x.fillRect(24, 26, 48, 62); x.fillStyle = '#3c4a50'; x.fillRect(28, 30, 19, 56); x.fillRect(49, 30, 19, 56); x.fillStyle = '#c9a45c'; x.fillRect(46, 56, 4, 8); }
    else if (kind === 'exit') { x.fillStyle = '#0e1a14'; x.fillRect(20, 24, 56, 64); x.fillStyle = 'rgba(70,200,130,0.85)'; x.fillRect(26, 34, 44, 14); x.fillStyle = '#e8f6e8'; x.font = 'bold 11px sans-serif'; x.textAlign = 'center'; x.fillText('安全出口', 48, 45); x.fillStyle = 'rgba(70,200,130,0.25)'; x.fillRect(30, 52, 36, 30); }
    return trimSprite(c);
  }
  function buildSprites() {
    var pdefs = [{ coat: '#22262c' }, { coat: '#2c2622', hair: '#0e0c0a' }, { coat: '#1d2a2c' }, { coat: '#34302a', lamp: true }, { coat: '#3a3140' }];
    spr.person = []; spr.personF = [];
    for (var pi2 = 0; pi2 < pdefs.length; pi2++) {
      var f0 = makePerson(pdefs[pi2], 0), f1 = makePerson(pdefs[pi2], 1), f2 = makePerson(pdefs[pi2], 2);
      spr.person.push(f0); spr.personF.push([f0, f1, f2]);
    }
    spr.corpse = makeCorpse();
    spr.mannequin = makeMannequin(false); spr.mannequinH = makeMannequin(true);
    spr.note = makeSimple('note'); spr.relic = makeSimple('relic'); spr.recover = makeSimple('recover');
    spr.omen = makeSimple('omen'); spr.ghostling = makeSimple('ghostling'); spr.elevator = makeSimple('elevator'); spr.exit = makeSimple('exit');
    var kinds = (MR.ENGINE && MR.ENGINE.GHOST_KINDS) || [];
    for (var i = 0; i < kinds.length; i++) {
      spr['g_' + kinds[i]] = figureSprite(kinds[i], false);
      spr['gr_' + kinds[i]] = figureSprite(kinds[i], true);
    }
  }

  // ---------- 世界 → 材质格 ----------
  function isFurnKind(k) {
    return { shelf: M_SHELF, machine: M_MACHINE, cabinet: M_CABINET, crate: M_CRATE, counter: M_COUNTER, locker: M_LOCKER, vending: M_VENDING, pillar: M_PILLAR, rack: M_RACK }[k] || 0;
  }
  function fillRectMat(cx, cy, x0, y0, x1, y1, v) {
    var t0 = Math.floor(x0 / TS), t1 = Math.floor((x1 - 0.01) / TS), r0 = Math.floor(y0 / TS), r1 = Math.floor((y1 - 0.01) / TS);
    for (var r = r0; r <= r1; r++) for (var c = t0; c <= t1; c++) {
      if (c < 0 || r < 0 || c >= matW || r >= matH) continue;
      mat[r * matW + c] = v;
    }
  }
  function buildMat(world, ents) {
    var W = MR.WORLD, grid = world.grid, tm = world.themeMap;
    matW = W.W; matH = W.H; mat = new Uint8Array(matW * matH);
    var mill = false;
    for (var i = 0; i < world.rooms.length; i++) if (world.rooms[i].theme === 'loom') { mill = true; break; }
    world._mill = mill;
    for (var y = 0; y < matH; y++) {
      for (var x = 0; x < matW; x++) {
        if (grid[y][x] === 1) continue;
        // 墙：取周围一格地板的主题
        var th = '';
        if (x + 1 < matW && grid[y][x + 1] === 1) th = tm[y][x + 1] || '';
        else if (x - 1 >= 0 && grid[y][x - 1] === 1) th = tm[y][x - 1] || '';
        else if (y + 1 < matH && grid[y + 1][x] === 1) th = tm[y + 1][x] || '';
        else if (y - 1 >= 0 && grid[y - 1][x] === 1) th = tm[y - 1][x] || '';
        mat[y * matW + x] = themeWall(th, mill);
      }
    }
    // 灯具光池（按格）
    lampGrid = new Float32Array(matW * matH);
    for (var ei = 0; ei < ents.length; ei++) {
      var e = ents[ei];
      if (e.solid && e.kind !== 'door' && e.kind !== 'exit') {
        var fv = isFurnKind(e.kind);
        if (fv) fillRectMat(null, null, e.x - e.w / 2, e.y - e.h / 2, e.x + e.w / 2, e.y + e.h / 2, fv);
      }
      if (e.kind === 'decor' && e.deco === 'lamp') {
        var lx = Math.floor(e.x / TS), ly = Math.floor(e.y / TS);
        for (var dy = -5; dy <= 5; dy++) for (var dx = -5; dx <= 5; dx++) {
          var gx = lx + dx, gy = ly + dy;
          if (gx < 0 || gy < 0 || gx >= matW || gy >= matH) continue;
          var dd = Math.sqrt(dx * dx + dy * dy);
          var v = Math.max(0, 1 - dd / 5.2);
          lampGrid[gy * matW + gx] = Math.max(lampGrid[gy * matW + gx], v * v);
        }
      }
    }
    // 门：先都按关着（材质格盖上门）；每帧 syncDoors 会按实际开关更新
    syncDoors(ents);
  }
  function syncDoors(ents) {
    if (!mat) return;
    for (var i = 0; i < ents.length; i++) {
      var e = ents[i];
      if (e.kind !== 'door') continue;
      var v = e.open ? 0 : M_DOOR;
      fillRectMat(0, 0, e.x - e.w / 2, e.y - e.h / 2, e.x + e.w / 2, e.y + e.h / 2, v);
    }
  }

  // ---------- 初始化 ----------
  function ensure() {
    if (fpC) return;
    fpC = mk(FW, FH); fctx = fpC.getContext('2d');
    img = fctx.createImageData(FW, FH); buf = new Uint32Array(img.data.buffer);
    zbuf = new Float32Array(FW);
    buildTextures(); buildFloorTextures(); buildSprites();
  }

  // ---------- 渲染 ----------
  var grainC = null, scanC = null;

  function render(vctx, v) {
    var VW = vctx.canvas.width, VH = vctx.canvas.height;
    ensure();
    if (!mat) { vctx.fillStyle = '#050608'; vctx.fillRect(0, 0, 960, 540); return; }
    var st = v.state;
    var px = v.player.x / TS, py = v.player.y / TS;
    var yaw = v.yaw;
    var dirX = Math.cos(yaw), dirY = Math.sin(yaw);
    var planeX = -dirY * PLANE, planeY = dirX * PLANE;
    var horizon = FH / 2;
    var mill = !!v.world._mill;
    var eyeLv = v.eyeLevel || 0;
    var daylight = !!v.daylight;
    var disor = !!v.disorient;
    var candle = !!v.candleOn && !disor ? true : !!v.candleOn;
    var eyeSee = eyeLv > 0 ? ((MR.ENGINE.EYE_LEVELS[eyeLv] && MR.ENGINE.EYE_LEVELS[eyeLv].seeR) || (eyeLv >= 3 ? 99999 : 170)) / TS : 0;
    var flick = 0.9 + 0.1 * Math.sin(v.time * 13) + 0.04 * Math.sin(v.time * 31);
    var flashK = (v.flashOn ? v.flashPow : 0) * (disor && eyeLv === 0 && !v.candleOn ? 0 : 1);
    var cosHalf = 0.84, cosIn = 0.975;
    var candleR = (v.candleR || 128) / TS;
    var lampsOn = !(st && st.env && st.env.mut === 'power');
    var nearFog = 0.0;
    var ambBase = daylight ? 0.34 : 0.085;
    if (disor && eyeLv === 0 && !v.candleOn) ambBase = 0.028;
    var tintR = 1, tintG = 0.97, tintB = 0.92;
    var eyeRed = eyeLv > 0;
    if (eyeRed) { tintR = 1.06; tintG = 0.62; tintB = 0.56; }
    var lampMul = lampsOn ? (daylight ? 0.10 : 0.34) : 0;
    var shx = 0, shy = 0;
    if (v.shake && v.shake[0] > 0) { var kk = v.shake[0]; shx = (Math.random() * 2 - 1) * kk * 1.4; shy = (Math.random() * 2 - 1) * kk * 1.2; }

    // 逐像素光照（写到 _L / _F，不分配对象）
    var _L = 0, _F = 0;
    var eyeAmb = eyeRed ? (0.11 + 0.035 * eyeLv) : 0;
    function lightAt(wx, wy, d) {
      var L = ambBase;
      // 眼睛适应：离自己一两步内总还能看见一点（夜里手电灭了也不至于全黑）
      var nearR = 1 - d / 2.3;
      if (nearR > 0) L += nearR * nearR * 0.42;
      if (flashK > 0.01 && d > 0.001) {
        var c = (dirX * (wx - px) + dirY * (wy - py)) / d;
        if (c > cosHalf) {
          var t = (c - cosHalf) / (cosIn - cosHalf); if (t > 1) t = 1;
          L += flashK * t * 2.2 / (1 + d * d * 0.12);
        }
      }
      if (candle) {
        var r = 1 - d / candleR;
        if (r > 0 && r < 1) L += r * r * 1.5 * flick;
      }
      if (lampMul > 0) {
        var tcx = wx | 0, tcy = wy | 0;
        if (tcx >= 0 && tcy >= 0 && tcx < matW && tcy < matH) {
          var lg = lampGrid[tcy * matW + tcx];
          if (lg > 0) L += lg * lampMul;
        }
      }
      if (eyeRed) {
        L += eyeAmb;
        if (eyeSee > 0 && d > eyeSee) L *= 0.10;
      }
      var fog = 1 - Math.exp(-d * 0.075);
      _L = L; _F = fog * 0.86;
    }
    function shadeWrite(idx, tr, tg, tb, L, fog, warm) {
      var f = 1 - fog;
      var r = (tr * L * tintR + warm.r * fog) * (f * 0.94 + 0.06);
      var g = (tg * L * tintG + warm.g * fog) * (f * 0.94 + 0.06);
      var b = (tb * L * tintB + warm.b * fog) * (f * 0.94 + 0.06);
      if (r > 255) r = 255; if (g > 255) g = 255; if (b > 255) b = 255;
      buf[idx] = (255 << 24) | ((b | 0) << 16) | ((g | 0) << 8) | (r | 0);
    }
    var warm = eyeRed ? { r: 46, g: 6, b: 5 } : (daylight ? { r: 14, g: 14, b: 13 } : { r: 3, g: 5, b: 4 });
    var LR = dirX - planeX, LG = dirY - planeY, RR = dirX + planeX, RG = dirY + planeY;

    // ---- 地板（下半屏，逐行）----
    for (var y = horizon + 1; y < FH; y++) {
      var dy = y - horizon;
      if (dy < 0.45) { for (var x00 = 0; x00 < FW; x00++) buf[y * FW + x00] = eyeRed ? 0xff05050c : 0xff050505; continue; }
      var rowDist = (0.5 * FH) / dy;
      if (rowDist > 40) rowDist = 40;
      var stepX = rowDist * (RR - LR) / FW, stepY = rowDist * (RG - LG) / FW;
      var wx = px + rowDist * LR, wy = py + rowDist * LG;
      var rowOff = y * FW;
      for (var x = 0; x < FW; x++, wx += stepX, wy += stepY) {
        var cxi = wx | 0, cyi = wy | 0;
        var th2 = (cxi >= 0 && cyi >= 0 && cxi < matW && cyi < matH) ? ((v.themeMap[cyi] || [])[cxi] || '') : '';
        var ft = themeFloorTex(th2, mill);
        var tx = ((wx - cxi) * TEX) | 0, ty = ((wy - cyi) * TEX) | 0;
        if (tx < 0) tx = 0; if (tx > 63) tx = 63; if (ty < 0) ty = 0; if (ty > 63) ty = 63;
        var ti = (ty * TEX + tx) * 4;
        lightAt(wx, wy, rowDist);
        shadeWrite(rowOff + x, ft[ti], ft[ti + 1], ft[ti + 2], _L, _F, warm);
      }
    }
    // ---- 顶棚（上半屏，逐行）：暗顶 + 吸顶灯暖光池 ----
    for (var ty2 = 0; ty2 < horizon - 1; ty2++) {
      var dyy = horizon - ty2;
      if (dyy < 0.45) { for (var x01 = 0; x01 < FW; x01++) buf[ty2 * FW + x01] = 0xff050505; continue; }
      var rd2 = (0.5 * FH) / dyy; if (rd2 > 40) rd2 = 40;
      var sX2 = rd2 * (RR - LR) / FW, sY2 = rd2 * (RG - LG) / FW;
      var wxx = px + rd2 * LR, wyy = py + rd2 * LG;
      var off2 = ty2 * FW;
      for (var xx2 = 0; xx2 < FW; xx2++, wxx += sX2, wyy += sY2) {
        var gx2 = wxx | 0, gy2 = wyy | 0;
        var lgg = (lampsOn && gx2 >= 0 && gy2 >= 0 && gx2 < matW && gy2 < matH) ? lampGrid[gy2 * matW + gx2] : 0;
        lightAt(wxx, wyy, rd2);
        var bb = 20 + lgg * 70 * flick;
        var rr3 = (bb * 0.95 * _L) * (1 - _F * 0.86) + warm.r * _F, gg3 = (bb * 0.86 * _L) * (1 - _F * 0.86) + warm.g * _F, bbb = (bb * 0.72 * _L) * (1 - _F * 0.86) + warm.b * _F;
        if (rr3 > 255) rr3 = 255; if (gg3 > 255) gg3 = 255; if (bbb > 255) bbb = 255;
        buf[off2 + xx2] = (255 << 24) | ((bbb | 0) << 16) | ((gg3 | 0) << 8) | (rr3 | 0);
      }
    }

    // ---- 墙（逐列 DDA）----
    for (var x3 = 0; x3 < FW; x3++) {
      var camX = 2 * x3 / FW - 1;
      var rdx = dirX + planeX * camX, rdy = dirY + planeY * camX;
      var mapX = px | 0, mapY = py | 0;
      var ddx = rdx === 0 ? 1e30 : Math.abs(1 / rdx), ddy = rdy === 0 ? 1e30 : Math.abs(1 / rdy);
      var stepXm, stepYm, sdx, sdy;
      if (rdx < 0) { stepXm = -1; sdx = (px - mapX) * ddx; } else { stepXm = 1; sdx = (mapX + 1 - px) * ddx; }
      if (rdy < 0) { stepYm = -1; sdy = (py - mapY) * ddy; } else { stepYm = 1; sdy = (mapY + 1 - py) * ddy; }
      var side = 0, hitM = 0, guard = 0;
      while (guard++ < 96) {
        if (sdx < sdy) { sdx += ddx; mapX += stepXm; side = 0; } else { sdy += ddy; mapY += stepYm; side = 1; }
        if (mapX < 0 || mapY < 0 || mapX >= matW || mapY >= matH) { hitM = M_CONCRETE; break; }
        hitM = mat[mapY * matW + mapX];
        if (hitM) break;
      }
      var perp = side === 0 ? (sdx - ddx) : (sdy - ddy);
      if (perp < 0.03) perp = 0.03;
      zbuf[x3] = perp;
      var lineH = FH / perp;
      var top = horizon - lineH * 0.5, bot = horizon + lineH * 0.5;
      var y0 = Math.floor(top), y1 = Math.ceil(bot);
      if (y1 < 0 || y0 >= FH) continue;
      var txWall = 0;
      if (side === 0) txWall = py + perp * rdy; else txWall = px + perp * rdx;
      txWall -= Math.floor(txWall);
      var texX = (txWall * TEX) | 0;
      if (side === 0 && rdx < 0) texX = TEX - 1 - texX;
      if (side === 1 && rdy > 0) texX = TEX - 1 - texX;
      if (texX < 0) texX = 0; if (texX > TEX - 1) texX = TEX - 1;
      var tdata = matTex[hitM] || tex.concrete;
      var hx = px + perp * rdx, hy = py + perp * rdy;
      lightAt(hx, hy, perp);
      var sideMul = side === 1 ? 0.76 : 1;
      var Lw = _L * sideMul, fw = _F;
      var colR = texX * 4;
      var yyA = y0 < 0 ? 0 : y0, yyB = y1 > FH ? FH : y1;
      for (var yw = yyA; yw < yyB; yw++) {
        var tv = (yw - top) / lineH;
        var tyy = (tv * TEX) | 0; if (tyy < 0) tyy = 0; if (tyy > TEX - 1) tyy = TEX - 1;
        var tiw = (tyy * TEX) * 4 + colR;
        shadeWrite(yw * FW + x3, tdata[tiw], tdata[tiw + 1], tdata[tiw + 2], Lw, fw, warm);
      }
    }
    fctx.putImageData(img, 0, 0);

    // ---- 精灵 billboard ----
    var sprites = [];
    function addS(x, y, im, w, h, z, alpha, selfLit, noZ) {
      if (!im) return;
      sprites.push({ x: x, y: y, im: im, w: w, h: h, z: z || 0, a: alpha == null ? 1 : alpha, self: !!selfLit, noZ: !!noZ });
    }
    var i, e;
    for (i = 0; i < v.ents.length; i++) {
      e = v.ents[i];
      if (!e || e.taken) continue;
      var ex = e.x / TS, ey = e.y / TS;
      if (e.kind === 'note') addS(ex, ey, spr.note, 0.34, 0.26, 0.0, 1);
      else if (e.kind === 'relic' || e.kind === 'recover') addS(ex, ey, e.kind === 'relic' ? spr.relic : spr.recover, 0.36, 0.36, 0.0, 1);
      else if (e.kind === 'omen') addS(ex, ey, spr.omen, 0.5, 0.34, 0.0, 1);
      else if (e.kind === 'ghostling') addS(ex, ey, spr.ghostling, 0.46, 0.4, 0.0, 1);
      else if (e.kind === 'elevator') addS(ex, ey, spr.elevator, 0.7, 0.9, 0.05, 1);
      else if (e.kind === 'corpse') addS(ex, ey, spr.corpse, 1.0, 0.5, 0.0, 1);
      else if (e.kind === 'exit') addS(ex, ey, spr.exit, 1.1, 1.15, 0.22, 1, true);
    }
    // 活人 / 倒下的活人（ctx.npcs）
    if (v.npcs) {
      for (i = 0; i < v.npcs.length; i++) {
        var nn = v.npcs[i];
        if (!nn) continue;
        var nx = nn.x / TS, ny = nn.y / TS;
        if (nn.dead) addS(nx, ny, spr.corpse, 1.0, 0.5, 0, 1);
        else addS(nx, ny, spr.person[(i + (nn.who ? nn.who.length : 0)) % spr.person.length], 0.62, 1.25, 0, 1);
      }
    }
    // 假人
    if (v.mannequins) {
      for (i = 0; i < v.mannequins.length; i++) {
        var mq = v.mannequins[i];
        if (!mq || mq.gone) continue;
        addS(mq.x / TS, mq.y / TS, mq.headless ? spr.mannequinH : spr.mannequin, 0.55, 1.2, 0, 1);
      }
    }
    // 鬼
    if (v.ghost && v.ghostKind && v.ghost.mode !== 'vanish') {
      var g = v.ghost, sm = v.seeMode;
      var gx = g.x / TS, gy = g.y / TS;
      var seenByEye = sm === 'eye' && (eyeLv > 0);
      if (seenByEye) {
        var gd = Math.sqrt((g.x - v.player.x) * (g.x - v.player.x) + (g.y - v.player.y) * (g.y - v.player.y));
        if (gd <= ((MR.ENGINE.EYE_LEVELS[eyeLv] && MR.ENGINE.EYE_LEVELS[eyeLv].seeR) || 170) || g.mode === 'pinned' || g.mode === 'trapped') {
          addS(gx, gy, spr['gr_' + v.ghostKind], 0.95, 1.35, 0.0, 1, true);
        }
      } else if (sm === 'real') {
        addS(gx, gy, spr['g_' + v.ghostKind], 0.95, 1.35, 0.0, 1, false, !!v.revealT);
      } else if (sm === 'medium' && v.knifeSight) {
        addS(gx, gy, spr['g_' + v.ghostKind], 0.95, 1.35, 0.0, 0.92, false, true);
      }
    }
    // 投影排序（远→近）
    for (i = 0; i < sprites.length; i++) {
      var sp = sprites[i];
      var relX = sp.x - px, relY = sp.y - py;
      var invDet = 1 / (planeX * dirY - dirX * planeY);
      sp.tx = invDet * (dirY * relX - dirX * relY);
      sp.ty = invDet * (-planeY * relX + planeX * relY);
    }
    sprites.sort(function (a, b) { return b.ty - a.ty; });
    for (i = 0; i < sprites.length; i++) {
      var s2 = sprites[i];
      if (s2.ty <= 0.16) continue;
      var sx = (FW / 2) * (1 + s2.tx / s2.ty);
      var scaleD = FH / s2.ty;
      var sh2 = s2.h * scaleD, sw2 = s2.w * scaleD;
      var floorY = horizon + 0.5 * scaleD;
      var yBot = floorY - s2.z * scaleD * 0.5;
      var yTop = yBot - sh2;
      var xL = Math.round(sx - sw2 / 2), xR = Math.round(sx + sw2 / 2);
      if (xR < 0 || xL >= FW) continue;
      var imW = s2.im.width, imH = s2.im.height;
      var d2 = s2.ty;
      var fa;
      if (s2.self) fa = 1;
      else {
        lightAt(s2.x, s2.y, d2);
        fa = Math.max(0.07, Math.min(1, _L * 1.35)) * (1 - _F * 0.8);
      }
      if (s2.noZ) fa = Math.max(fa, 0.92);
      fctx.save();
      fctx.imageSmoothingEnabled = true;
      for (var cx2 = xL; cx2 < xR; cx2++) {
        if (cx2 < 0 || cx2 >= FW) continue;
        if (d2 >= zbuf[cx2]) continue;
        var u = (cx2 - (sx - sw2 / 2)) / sw2;
        if (u < 0 || u >= 1) continue;
        var sxcol = Math.floor(u * imW);
        fctx.globalAlpha = s2.a * fa;
        fctx.drawImage(s2.im, sxcol, 0, 1, imH, cx2, yTop, 1, sh2);
      }
      fctx.restore();
    }

    // ---- 近景贴图感：四周暗角/烛光/手电余光都在后处理里 ----
    // 放大到主画布（点采样：老式颗粒感）
    vctx.save();
    vctx.imageSmoothingEnabled = false;
    vctx.setTransform(1, 0, 0, 1, 0, 0);
    if (shx || shy) vctx.drawImage(fpC, shx, shy, VW, VH);
    else vctx.drawImage(fpC, 0, 0, VW, VH);

    // ---- 后处理（在 960×540 上做）----
    var w = VW, h = VH;
    // 颗粒
    if (!grainC) {
      grainC = mk(240, 135);
      var gx = grainC.getContext('2d'), gi = gx.createImageData(240, 135);
      for (var k = 0; k < gi.data.length; k += 4) { var gv = 90 + Math.random() * 130; gi.data[k] = gi.data[k + 1] = gi.data[k + 2] = gv; gi.data[k + 3] = 255; }
      gx.putImageData(gi, 0, 0);
    }
    vctx.globalCompositeOperation = 'overlay';
    vctx.globalAlpha = 0.085;
    var gxo = -(Math.random() * 240 | 0), gyo = -(Math.random() * 135 | 0);
    for (var gy2 = gyo; gy2 < h; gy2 += 135) for (var gx2 = gxo; gx2 < w; gx2 += 240) vctx.drawImage(grainC, gx2, gy2);
    vctx.globalAlpha = 1;
    vctx.globalCompositeOperation = 'source-over';
    // 扫描线
    if (!scanC) {
      scanC = mk(4, 3);
      var sx2 = scanC.getContext('2d');
      sx2.fillStyle = 'rgba(0,0,0,0)'; sx2.fillRect(0, 0, 4, 3);
      sx2.fillStyle = 'rgba(0,0,0,0.5)'; sx2.fillRect(0, 2, 4, 1);
    }
    var pat = vctx.createPattern(scanC, 'repeat');
    vctx.globalAlpha = 0.10; vctx.fillStyle = pat; vctx.fillRect(0, 0, w, h); vctx.globalAlpha = 1;

    // 鬼眼：整片红光 + 叠出来的小眼睛（准星上方）+ 飘字
    if (eyeLv > 0) {
      vctx.fillStyle = 'rgba(150,16,14,' + (0.06 + 0.022 * eyeLv) + ')';
      vctx.fillRect(0, 0, w, h);
      var eN = Math.min(8, eyeLv);
      var bx = w / 2, by = h - 128;
      for (var sk = 1; sk <= eN; sk++) {
        var sxp = bx + (sk - (eN + 1) / 2) * 30, syp = by + Math.abs(sk - (eN + 1) / 2) * 5;
        var pop = (v.eyePopT && v.eyePopT[sk]) ? v.eyePopT[sk] / 0.35 : 0;
        vctx.save();
        vctx.fillStyle = 'rgba(18,3,4,0.92)';
        vctx.beginPath(); vctx.ellipse(sxp, syp, 13 * (1 + pop * 0.8), 7.5 * (1 + pop * 0.8), 0, 0, Math.PI * 2); vctx.fill();
        vctx.fillStyle = 'rgba(255,70,52,' + (0.82 + 0.18 * Math.sin(v.time * 7 + sk)) + ')';
        vctx.beginPath(); vctx.arc(sxp, syp, 3.6 * (1 + pop * 0.6), 0, Math.PI * 2); vctx.fill();
        if (pop > 0) { vctx.strokeStyle = 'rgba(255,120,90,' + (0.8 * pop) + ')'; vctx.lineWidth = 2; vctx.beginPath(); vctx.arc(sxp, syp, 16 + (1 - pop) * 30, 0, Math.PI * 2); vctx.stroke(); }
        vctx.restore();
      }
      if (v.stackFx) {
        for (var sfi = 0; sfi < v.stackFx.length; sfi++) {
          var sfx = v.stackFx[sfi], fa2 = Math.max(0, 1 - sfx.t);
          vctx.save();
          vctx.font = 'bold 22px "Songti SC","SimSun",serif'; vctx.textAlign = 'center';
          var txt = ['', '一重', '二重', '三重', '四重', '五重', '六重', '七重', '八重'][sfx.lv] + ' · 鬼眼';
          vctx.fillStyle = 'rgba(8,4,4,' + (0.55 * fa2) + ')';
          var tw = vctx.measureText(txt).width + 18;
          vctx.fillRect(w / 2 - tw / 2, h * 0.42 - sfx.t * 34 - 16, tw, 26);
          vctx.fillStyle = 'rgba(255,120,92,' + fa2 + ')';
          vctx.fillText(txt, w / 2, h * 0.42 - sfx.t * 34);
          vctx.restore();
        }
      }
    }
    // 红鬼烛：脚下一点暖光
    if (candle) {
      var cg = vctx.createRadialGradient(w / 2, h * 0.86, 10, w / 2, h * 0.86, 210);
      cg.addColorStop(0, 'rgba(255,170,90,' + (0.16 * flick) + ')');
      cg.addColorStop(1, 'rgba(255,170,90,0)');
      vctx.fillStyle = cg; vctx.fillRect(0, h * 0.6, w, h * 0.4);
    }
    // 暗角
    var vg = vctx.createRadialGradient(w / 2, h / 2, h * 0.34, w / 2, h / 2, h * 0.92);
    vg.addColorStop(0, 'rgba(0,0,0,0)');
    vg.addColorStop(1, 'rgba(0,0,0,0.62)');
    vctx.fillStyle = vg; vctx.fillRect(0, 0, w, h);
    // 低血 / 高侵蚀：红边
    var danger = 0;
    if (st) {
      danger = Math.max(0, Math.min(1, (st.erosion - 55) / 45));
      if (st.hp !== undefined) danger = Math.max(danger, Math.max(0, Math.min(1, (45 - st.hp) / 45)) * 0.9);
    }
    if (danger > 0.01) {
      var rg = vctx.createRadialGradient(w / 2, h / 2, h * 0.42, w / 2, h / 2, h * 0.96);
      rg.addColorStop(0, 'rgba(120,10,10,0)');
      rg.addColorStop(1, 'rgba(156,14,12,' + (0.5 * danger) + ')');
      vctx.fillStyle = rg; vctx.fillRect(0, 0, w, h);
    }
    // 准星
    vctx.fillStyle = 'rgba(232,224,204,0.5)';
    vctx.beginPath(); vctx.arc(w / 2, h / 2, 1.6, 0, Math.PI * 2); vctx.fill();
    // 静音/手电失灵提示（手电失灵时四周更黑一点）
    if (v.flashOn && v.flashState === 'dead') { vctx.fillStyle = 'rgba(0,0,0,0.35)'; vctx.fillRect(0, 0, w, h); }
    vctx.restore();
  }

  return { render: render, setWorld: function (world, ents) { ensure(); buildMat(world, ents); }, syncDoors: syncDoors, getLib: function () { ensure(); return { tex: tex, floortex: floortex, matTex: matTex, spr: spr, figureFrame: figureFrame, figureSprite: figureSprite, M: { PLASTER: M_PLASTER, CONCRETE: M_CONCRETE, TILE: M_TILE, STEEL: M_STEEL, WOOD: M_WOOD, BRICK: M_BRICK, GREEN: M_GREEN, GLASS: M_GLASS, SHELF: M_SHELF, MACHINE: M_MACHINE, CABINET: M_CABINET, CRATE: M_CRATE, COUNTER: M_COUNTER, LOCKER: M_LOCKER, VENDING: M_VENDING, PILLAR: M_PILLAR, RACK: M_RACK, DOOR: M_DOOR, DOOR_METAL: M_DOOR_METAL }, themeWall: themeWall, themeFloorTex: themeFloorTex, isFurnKind: isFurnKind }; }, matAt: function (wx, wy) { var cx = Math.floor(wx / TS), cy = Math.floor(wy / TS); if (!mat || cx < 0 || cy < 0 || cx >= matW || cy >= matH) return 255; return mat[cy * matW + cx]; }, FW: FW, FH: FH };
})();
