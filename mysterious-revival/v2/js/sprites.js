/* 神秘复苏 · 福仁商场：无头鬼影 —— 程序化像素美术（无任何外部素材） */
window.MR = window.MR || {};

MR.Sprites = (function () {
  'use strict';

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

  // 杨间：深色外套、黑发、脸色发白、左眼一点暗红（朝下 / 正面）
  var FRONT = [
    '................',
    '.....hhhhhh.....',
    '....hhhhhhhh....',
    '....hssssssh....',
    '....hsrsessh....',
    '....hssssssh....',
    '.....ssssss.....',
    '....jccjjccj....',
    '...jccccccccj...',
    '...jcwjccjwcj...',
    '...jccccccccj...',
    '....jjjjjjjj....',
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
    '....jccccccj....',
    '...jccccccccj...',
    '...jccccccccj...',
    '...jccccccccj...',
    '....jjjjjjjj....',
    '.....pppppp.....',
    '.....pp..pp.....',
    '.....pp..pp.....',
    '....ddd..ddd....'
  ];

  var PLAYER_PAL = {
    h: '#0a0b0f', s: '#cdb9a0', e: '#0e1016', r: '#b3453a',
    c: '#20293a', j: '#121824', w: '#d7d6cf', p: '#15171d', d: '#08090b'
  };

  // 腿的三帧：站立 / 迈左 / 迈右（换掉最后 4 行）
  var LEG_ROWS = {
    stand: ['.....pppppp.....', '.....pp..pp.....', '.....pp..pp.....', '....ddd..ddd....'],
    a: ['.....pppppp.....', '....pp....pp....', '....pp....pp....', '...ddd....ddd...'],
    b: ['.....pppppp.....', '......pppp......', '......pppp......', '.....ddddd......']
  };
  function withLegs(rows, legs) { return rows.slice(0, rows.length - 4).concat(legs); }
  function build(pal) {
    return {
      down: make(withLegs(FRONT, LEG_ROWS.stand), pal), downA: make(withLegs(FRONT, LEG_ROWS.a), pal), downB: make(withLegs(FRONT, LEG_ROWS.b), pal),
      up: make(withLegs(BACK, LEG_ROWS.stand), pal), upA: make(withLegs(BACK, LEG_ROWS.a), pal), upB: make(withLegs(BACK, LEG_ROWS.b), pal)
    };
  }

  return {
    make: make,
    player: build(PLAYER_PAL)
  };
})();
