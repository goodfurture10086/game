/* 神秘复苏 · 第七中学：鬼敲门 —— 地图与实体数据（想改地图/加线索就改这里） */
window.MR = window.MR || {};

MR.WORLD = (function () {
  'use strict';

  var T = 32;            // 单个格子的像素
  var W = 62, H = 30;    // 地图格数（62*32 = 1984, 30*32 = 960）

  // 格子值：0 墙 / 1 普通房间地面 / 2 走廊地面 / 3 厕所地面
  function buildGrid() {
    var g = [];
    for (var y = 0; y < H; y++) { g.push(new Array(W).fill(0)); }
    function carve(x0, y0, x1, y1, v) {
      for (var y = y0; y <= y1; y++) {
        for (var x = x0; x <= x1; x++) {
          if (y >= 0 && y < H && x >= 0 && x < W) g[y][x] = v;
        }
      }
    }
    carve(4, 3, 26, 11, 1);    // 教室
    carve(34, 3, 45, 11, 1);   // 办公室
    carve(48, 3, 58, 11, 3);   // 厕所
    carve(3, 13, 59, 16, 2);   // 走廊
    // 三个门洞（第 12 行是墙，挖出通道）
    carve(15, 12, 16, 12, 2);  // 教室门
    carve(42, 12, 43, 12, 2);  // 办公室门
    carve(52, 12, 53, 12, 2);  // 厕所门
    return g;
  }

  // 实体：x,y 为矩形中心；w,h 为尺寸（也用作交互判定范围）；range 为可交互距离
  function buildEnts() {
    var ents = [];
    function add(e) {
      if (e.w === undefined) e.w = 20;
      if (e.h === undefined) e.h = 20;
      if (e.range === undefined) e.range = 48;
      ents.push(e);
      return e;
    }

    // ===== 教室（x 128..864, y 96..384）=====
    add({ id: 'blackboard', kind: 'blackboard', x: 500, y: 80, w: 280, h: 28, range: 80, use: 'blackboard' });
    add({ id: 'podium', kind: 'podium', x: 600, y: 160, w: 60, h: 30, solid: true, range: 46, use: 'podium' });

    var cols = [268, 428, 588, 748];
    var rows = [229, 297, 353];
    for (var r = 0; r < 3; r++) {
      for (var c = 0; c < 4; c++) {
        var cx = cols[c], cy = rows[r];
        if (r === 2 && c === 0) {
          // 左下角那张课桌可以搬走
          add({ id: 'desk_pick', kind: 'desk', x: cx, y: cy, w: 56, h: 30, solid: false, range: 44, use: 'desk_pick' });
        } else {
          add({ id: 'desk_' + r + '_' + c, kind: 'desk', x: cx, y: cy, w: 56, h: 30, solid: true });
        }
      }
    }

    add({ id: 'npc_zhang', kind: 'npc', who: 'zhang', x: 736, y: 256, w: 24, h: 24, range: 44, use: 'npc_zhang' });
    add({ id: 'npc_zhou', kind: 'npc', who: 'zhou', x: 420, y: 258, w: 24, h: 24, range: 44, use: 'npc_zhou' });

    // ===== 办公室（x 1088..1472, y 96..384）=====
    add({ id: 'schedule', kind: 'schedule', x: 1130, y: 80, w: 58, h: 26, range: 74, use: 'schedule' });
    add({ id: 'officedesk', kind: 'officedesk', x: 1270, y: 200, w: 108, h: 42, solid: true, range: 52, use: 'log' });
    add({ id: 'cabinet', kind: 'cabinet', x: 1432, y: 158, w: 38, h: 62, solid: true, range: 50, use: 'cabinet' });
    add({ id: 'cooler', kind: 'cooler', x: 1108, y: 320, w: 28, h: 40, solid: true, range: 42, use: 'cooler' });

    // ===== 厕所（x 1536..1856, y 96..384）=====
    add({ id: 'mirror', kind: 'mirror', x: 1520, y: 190, w: 24, h: 74, range: 64, use: 'mirror' });
    add({ id: 'sink', kind: 'sink', x: 1562, y: 228, w: 46, h: 24, solid: true, range: 36, use: 'sink' });
    add({ id: 'stall1', kind: 'stall', x: 1808, y: 176, w: 84, h: 54, solid: true, range: 40, use: 'stall' });
    add({ id: 'stall2', kind: 'stall', x: 1808, y: 246, w: 84, h: 54, solid: true, range: 40, use: 'stall' });
    add({ id: 'stall3', kind: 'stall', x: 1808, y: 316, w: 84, h: 54, solid: true, range: 40, use: 'stall' });

    // ===== 走廊（x 96..1920, y 416..544）=====
    add({ id: 'notice', kind: 'notice', x: 945, y: 397, w: 130, h: 24, range: 76, use: 'notice' });
    add({ id: 'hydrant', kind: 'hydrant', x: 1175, y: 558, w: 34, h: 30, range: 58, use: 'hydrant' });
    add({ id: 'lswitch', kind: 'lswitch', x: 252, y: 412, w: 14, h: 18, range: 46, use: 'lswitch' });
    add({ id: 'gate', kind: 'gate', x: 80, y: 482, w: 26, h: 68, range: 62, use: 'gate' });
    add({ id: 'door', kind: 'door', x: 1936, y: 480, w: 26, h: 64, range: 66, use: 'door' });

    return ents;
  }

  function build() {
    var grid = buildGrid();
    var ents = buildEnts();
    var solids = [];
    for (var i = 0; i < ents.length; i++) {
      var e = ents[i];
      if (!e.solid) continue;
      solids.push({
        id: e.id,
        x0: e.x - e.w / 2, y0: e.y - e.h / 2,
        x1: e.x + e.w / 2, y1: e.y + e.h / 2
      });
    }
    return {
      T: T, W: W, H: H,
      grid: grid,
      ents: ents,
      solids: solids,
      rooms: {
        classroom: { x0: 4 * T, y0: 3 * T, x1: 27 * T, y1: 12.4 * T },
        office:    { x0: 34 * T, y0: 3 * T, x1: 46 * T, y1: 12.4 * T },
        toilet:    { x0: 48 * T, y0: 3 * T, x1: 59 * T, y1: 12.4 * T },
        corridor:  { x0: 3 * T, y0: 13 * T, x1: 59.5 * T, y1: 17 * T }
      }
    };
  }

  return {
    T: T, W: W, H: H,
    buildGrid: buildGrid,
    buildEnts: buildEnts,
    build: build
  };
})();
