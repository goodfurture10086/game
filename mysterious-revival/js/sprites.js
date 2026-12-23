/* 神秘复苏 · 第七中学：鬼敲门 —— 程序化像素美术（无任何外部素材） */
window.MR = window.MR || {};

MR.Sprites = (function () {
  'use strict';

  // 把字符网格画成 offscreen canvas
  function make(rows, pal, scale) {
    scale = scale || 2;
    var h = rows.length, w = rows[0].length;
    var c = document.createElement('canvas');
    c.width = w * scale;
    c.height = h * scale;
    var x = c.getContext('2d');
    for (var r = 0; r < h; r++) {
      var row = rows[r];
      if (row.length !== w) console.warn('[sprite] row width mismatch at', r, row.length, '!=', w);
      for (var i = 0; i < row.length; i++) {
        var ch = row[i];
        if (ch === '.' || ch === ' ') continue;
        var col = pal[ch];
        if (!col) continue;
        x.fillStyle = col;
        x.fillRect(i * scale, r * scale, scale, scale);
      }
    }
    return c;
  }

  // 正面（朝下）
  var FRONT = [
    '................',
    '.....hhhhhh.....',
    '....hhhhhhhh....',
    '....hssssssh....',
    '....hsessesh....',
    '....hssssssh....',
    '.....ssssss.....',
    '....cccccccc....',
    '...cwwwwwwwwc...',
    '...cwcwwwwcwc...',
    '...cwwwwwwwwc...',
    '....cccccccc....',
    '.....pppppp.....',
    '.....pp..pp.....',
    '.....pp..pp.....',
    '....ddd..ddd....'
  ];

  // 背面（朝上）
  var BACK = [
    '................',
    '.....hhhhhh.....',
    '....hhhhhhhh....',
    '....hhhhhhhh....',
    '....hhhhhhhh....',
    '....hhhhhhhh....',
    '.....hhhhhh.....',
    '....cccccccc....',
    '...cccccccccc...',
    '...cccccccccc...',
    '...cccccccccc...',
    '....cccccccc....',
    '.....pppppp.....',
    '.....pp..pp.....',
    '.....pp..pp.....',
    '....ddd..ddd....'
  ];

  var PLAYER_PAL = { h: '#0b0c11', s: '#c8b69b', e: '#0e1016', c: '#1d2a46', w: '#ccd3d9', p: '#14161c', d: '#090a0c' };
  var ZHANG_PAL  = { h: '#16130f', s: '#c2ad90', e: '#0e1016', c: '#3c2f4f', w: '#b9c0c7', p: '#191a20', d: '#090a0c' };
  var ZHOU_PAL   = { h: '#1e1410', s: '#d2c0a6', e: '#0e1016', c: '#2e4038', w: '#c9cfd3', p: '#1b1c22', d: '#090a0c' };

  function build(pal) {
    return { down: make(FRONT, pal), up: make(BACK, pal) };
  }

  return {
    make: make,
    player: build(PLAYER_PAL),
    npc: {
      zhang: build(ZHANG_PAL),
      zhou: build(ZHOU_PAL)
    }
  };
})();
