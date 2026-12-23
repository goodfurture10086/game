/* 神秘复苏 · 福仁商场（程序生成版）—— 每次出勤都是新的厂区布局、新的幸存者；鬼由引擎随机 */
window.MR = window.MR || {};

MR.WORLD = (function () {
  'use strict';

  var T = 32;            // 格子像素
  var W = 64, H = 36;    // 64*32 = 2048, 36*32 = 1152

  // 可挖成房间的区域（格子坐标，外面留 2 格墙）
  var PX0 = 2, PY0 = 2, PX1 = 61, PY1 = 33;

  // 可复现随机（mulberry32）：传 seed 可固定布局（测试 / 调试）；不传每次都不一样
  function mulberry32(a) {
    return function () {
      a |= 0; a = (a + 0x6D2B79F5) | 0;
      var t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  var THEME_NAMES = {
    loom: ['纺纱车间', '织布车间', '细纱车间', '整理车间'],
    warehouse: ['成品仓库', '原料仓库', '后仓', '杂物间'],
    office: ['办公室', '财务室', '值班室', '档案室'],
    power: ['配电房', '锅炉房', '泵房', '机房'],
    locker: ['更衣室', '澡堂', '休息室', '工具间'],
    hall: ['门厅', '传达室', '过道', '大厅']
  };
  var THEME_POOL = ['loom', 'loom', 'warehouse', 'office', 'power', 'locker', 'hall'];

  // 福仁商场的厂区名牌：只跟房间主题走，同一主题可以有多间（名字不重复）。
  // 每种主题都留足了名字，9 间房的厂区也不会重名。
  var MILL_NAMES = {
    loom: ['细纱车间', '织布车间', '整理车间', '纺纱车间'],
    warehouse: ['成品仓库', '原料仓库', '坯布仓库', '后仓'],
    office: ['办公室', '值班室', '财务室', '档案室'],
    power: ['配电房', '锅炉房', '泵房', '机修间'],
    locker: ['更衣室', '休息室', '工具间', '浴室'],
    hall: ['门厅', '前厅', '过道', '传达室']
  };

  // 福仁商场的专柜名牌：只跟房间主题走，同一主题有几间就取几个不重名的
  var MALL_NAMES = {
    hall: ['中庭', '一层大厅', '门厅', '主通道'],
    jewel: ['珠宝柜台', '黄金柜台', '钟表眼镜柜', '首饰专柜'],
    shelf: ['服装区', '超市货架区', '鞋包区', '童装区'],
    electronics: ['电器城', '家电区', '数码专柜', '手机柜台'],
    fitting: ['试衣间', '收银台', '休息区', '母婴室'],
    warehouse: ['仓库', '后仓', '货梯间', '杂物间'],
    office: ['办公室', '财务室', '值班室', '档案室'],
    power: ['配电间', '空调机房', '水泵房', '监控机房'],
    locker: ['更衣室', '洗手间', '员工休息室', '保洁间'],
    security: ['保安室', '监控室', '消防控制室', '门卫室']
  };

  function build(opts) {
    opts = opts || {};
    var seed = opts.seed != null ? (opts.seed >>> 0) : ((Math.random() * 4294967296) >>> 0);
    var rng = mulberry32(seed);
    function rint(a, b) { return a + Math.floor(rng() * (b - a + 1)); }
    function shuffle(arr) {
      for (var i = arr.length - 1; i > 0; i--) {
        var j = Math.floor(rng() * (i + 1));
        var t = arr[i]; arr[i] = arr[j]; arr[j] = t;
      }
      return arr;
    }

    // ================= 1. 地图骨架：商场 / 医院走「建筑模板」；其余走 BSP =================
    var tplId = (opts.scene && opts.scene.id) || opts.template || '';
    var isTpl = ['mall', 'hospital', 'mill', 'school', 'community', 'subway', 'hotel', 'funeral', 'qizhong', 'huanggang', 'gujie'].indexOf(tplId) >= 0;
    var grid = [];
    var outdoorMap = [];
    for (var gy = 0; gy < H; gy++) { grid.push(new Array(W).fill(0)); outdoorMap.push(new Array(W).fill(0)); }
    var leaves = [], doors = [], landmarks = [];
    var millInfo = null;
    function carveR(x0, y0, x1, y1) { for (var yy = y0; yy <= y1; yy++) for (var xx = x0; xx <= x1; xx++) if (xx >= 0 && yy >= 0 && xx < W && yy < H) grid[yy][xx] = 1; }
    function markOutdoor(x0, y0, x1, y1) { for (var yy = y0; yy <= y1; yy++) for (var xx = x0; xx <= x1; xx++) if (xx >= 0 && yy >= 0 && xx < W && yy < H) outdoorMap[yy][xx] = 1; }
    function carveOut(x0, y0, x1, y1) { carveR(x0, y0, x1, y1); markOutdoor(x0, y0, x1, y1); }
    function addLandmark(kind, tx, ty, opt) {
      var lm = { kind: kind, x: tx * T + T / 2, y: ty * T + T / 2 };
      if (opt) for (var ok2 in opt) lm[ok2] = opt[ok2];
      landmarks.push(lm);
    }
    function tplDoorV(col, y) { carveR(col, y, col, y + 1); doors.push({ v: true, c: col, d: y, len: 2 }); }
    function tplDoorH(row, x) { carveR(x, row, x + 1, row); doors.push({ v: false, r: row, d: x, len: 2 }); }
    function tplRoom(x0, y0, x1, y1, theme, outdoor) {
      carveR(x0, y0, x1, y1);
      if (outdoor) markOutdoor(x0, y0, x1, y1);
      leaves.push({ x0: x0, y0: y0, x1: x1, y1: y1, theme: theme, name: '', outdoor: !!outdoor });
    }

    // ================= 1a. 福仁商场：每局重建的随机厂区 =================
    // 5 种厂房骨架（十字廊 / 双车间横廊 / 中庭回廊 / 脊骨廊 / 隔间式 BSP）按 seed 抽取；
    // 房间数 4~9、隔墙位置、房间主题与厂区名牌都在骨架里随机。
    // 门统一由「墙缝扫描 + 随机生成树」挑选：先保证每间房都有一扇门能从走廊/外环打开，
    // 再补 0~2 扇近道。门全部落在 1 格厚的墙里，不占房间、不压家具，也不会堵住出生点。
    function millLayout() {
      var info = { variant: '', spawnX: 0, hallLeaf: null, loomLeaves: [], entryLeaf: null };
      // 外圈走廊（四面各 2 格）+ 一圈隔墙 —— 出生点/出口永远落在南侧外环上
      carveR(2, 2, 61, 3); carveR(2, 32, 61, 33); carveR(2, 2, 3, 33); carveR(60, 2, 61, 33);

      function addRoom(x0, y0, x1, y1, kind) {
        carveR(x0, y0, x1, y1);
        var leaf = { x0: x0, y0: y0, x1: x1, y1: y1, theme: null, name: '', kind: kind || '' };
        leaves.push(leaf);
        return leaf;
      }
      // 把 [a,b] 切成 n 段，每段至少 minW，段与段之间留 1 格墙
      function cutSpans(a, b, n, minW) {
        var total = b - a + 1;
        if (n <= 1) return [[a, b]];
        var space = total - n * minW - (n - 1);
        if (space < 0) return null;
        var extra = [];
        for (var i = 0; i < n; i++) extra.push(0);
        for (var k = 0; k < space; k++) extra[Math.floor(rng() * n)]++;
        var out = [], cur = a;
        for (var j = 0; j < n; j++) {
          var w = minW + extra[j];
          out.push([cur, cur + w - 1]);
          cur += w + 1; // 1 格隔墙
        }
        return out;
      }
      // 竖着堆 n 间房：最上面一间尽量大（留给 loom 大车间），下面几间随机分剩下的高度
      function stackSpans(a, b, n, topMin, minH) {
        if (n <= 1) return [[a, b]];
        var total = b - a + 1;
        var roomRows = total - (n - 1);
        var maxTop = roomRows - (n - 1) * minH;
        var top = rint(Math.min(topMin, maxTop), maxTop);
        var rest = roomRows - top;
        var out = [[a, a + top - 1]];
        var cur = a + top + 1;
        var extra = rest - (n - 1) * minH;
        for (var i = 0; i < n - 1; i++) {
          var w = minH;
          if (i === n - 2) w += extra;
          else { var e = Math.floor(rng() * (extra + 1)); w += e; extra -= e; }
          out.push([cur, cur + w - 1]);
          cur += w + 1;
        }
        return out;
      }
      function addSideRooms(xa, xb, y0, y1, n, minW, kind, out) {
        var spans = cutSpans(xa, xb, n, minW);
        if (!spans || !spans.length) spans = [[xa, xb]];
        for (var i = 0; i < spans.length; i++) {
          var L = addRoom(spans[i][0], y0, spans[i][1], y1, kind);
          if (out) out.push(L);
        }
        return spans;
      }
      // 底部房间当门厅：优先离南门入口最近的两间之一（随机二选一）
      function pickHallLeaf(cands, spawnX) {
        if (!cands || !cands.length) return null;
        var sorted = cands.slice().sort(function (a, b) {
          var da = Math.abs((a.x0 + a.x1 + 1) * T / 2 - spawnX);
          var db = Math.abs((b.x0 + b.x1 + 1) * T / 2 - spawnX);
          return da - db;
        });
        var pool = sorted.slice(0, Math.min(2, sorted.length));
        return pool[Math.floor(rng() * pool.length)];
      }

      // ---------- 骨架 1：十字廊（位置随机的横廊 + 竖廊，四角分房，4~9 间） ----------
      function crossVariant() {
        info.variant = 'cross';
        var vw = rng() < 0.55 ? 3 : 2;
        var vc = rint(25, 33);
        if (vc + vw > 36) vc = 36 - vw;
        var hh = rng() < 0.6 ? 3 : 2;
        var hr = rint(14, 18);
        if (hr + hh > 21) hr = 21 - hh;
        carveR(4, hr, 59, hr + hh - 1);                 // 横廊（两端接外环）
        carveR(vc, 4, vc + vw - 1, 31);                 // 竖廊（上下接外环）
        info.spawnX = (vc + vw / 2) * T;
        var topLw = vc - 6, topRw = 56 - vc - vw;
        var topN_L = (topLw >= 20 && rng() < 0.35) ? 2 : 1;
        var topN_R = (topRw >= 20 && rng() < 0.35) ? 2 : 1;
        var botN_L = topLw >= 26 && rng() < 0.32 ? 3 : (topLw >= 17 && rng() < 0.68 ? 2 : 1);
        var botN_R = topRw >= 26 && rng() < 0.32 ? 3 : (topRw >= 17 && rng() < 0.68 ? 2 : 1);
        var total = topN_L + topN_R + botN_L + botN_R;
        while (total > 9) {
          if (botN_L === 3) { botN_L = 2; total--; }
          else if (botN_R === 3) { botN_R = 2; total--; }
          else if (topN_L === 2) { topN_L = 1; total--; }
          else if (topN_R === 2) { topN_R = 1; total--; }
          else if (botN_L === 2) { botN_L = 1; total--; }
          else if (botN_R === 2) { botN_R = 1; total--; }
          else break;
        }
        var topLeaves = [], botLeaves = [];
        addSideRooms(5, vc - 2, 5, hr - 2, topN_L, 9, 'loom', topLeaves);
        addSideRooms(vc + vw + 1, 58, 5, hr - 2, topN_R, 9, 'loom', topLeaves);
        addSideRooms(5, vc - 2, hr + hh + 1, 30, botN_L, 8, 'small', botLeaves);
        addSideRooms(vc + vw + 1, 58, hr + hh + 1, 30, botN_R, 8, 'small', botLeaves);
        info.loomLeaves = topLeaves.slice();
        info.hallLeaf = pickHallLeaf(botLeaves, info.spawnX);
      }

      // ---------- 骨架 2：双车间横廊（上排两间大车间 + 横廊 + 入口竖廊把下排切成左右小间，4~7 间） ----------
      function twinVariant() {
        info.variant = 'twin';
        var hh = rng() < 0.55 ? 3 : 2;
        var th = rint(9, 11);
        var cy0 = th + 6;
        var botY0 = cy0 + hh + 1;
        var ew = rng() < 0.5 ? 2 : 3;
        var lw = rint(13, 28);
        var ec = 6 + lw;
        carveR(4, cy0, 59, cy0 + hh - 1);
        carveR(ec, cy0, ec + ew - 1, 33);
        info.spawnX = (ec + ew / 2) * T;
        var tc = 5 + rint(18, 33);
        addRoom(5, 5, tc - 1, cy0 - 2, 'loom');
        addRoom(tc + 1, 5, 58, cy0 - 2, 'loom');
        var topLeaves = [leaves[leaves.length - 2], leaves[leaves.length - 1]];
        var lwBot = ec - 6, rwBot = 52 - lw - ew;
        var nL = lwBot >= 26 && rng() < 0.3 ? 3 : (lwBot >= 17 && rng() < 0.65 ? 2 : 1);
        var nR = rwBot >= 26 && rng() < 0.35 ? 3 : (rwBot >= 17 && rng() < 0.7 ? 2 : 1);
        var botLeaves = [];
        addSideRooms(5, ec - 2, botY0, 30, nL, 8, 'small', botLeaves);
        addSideRooms(ec + ew + 1, 58, botY0, 30, nR, 8, 'small', botLeaves);
        info.loomLeaves = topLeaves;
        info.hallLeaf = pickHallLeaf(botLeaves, info.spawnX);
      }

      // ---------- 骨架 3：中庭回廊（中央一块敞亮中庭，四周都是房：上 2 大车间 / 下 2 门厅 / 左右各 1~3 间，6~9 间） ----------
      function ringVariant() {
        info.variant = 'ring';
        var lx = rint(18, 21), rx = rint(43, 46);
        var ty = rint(14, 16);
        var by = rint(Math.max(18, ty + 4), 20);
        carveR(lx, ty, rx + 1, by + 1);                 // 中庭/回廊整块
        var ew = rng() < 0.5 ? 2 : 3;
        var wb = rx - lx + 2;
        var blw = rint(10, wb - ew - 1 - 10);
        var ec = lx + blw + 1;
        carveR(ec, by, ec + ew - 1, 33);                // 南入口竖廊
        info.spawnX = (ec + ew / 2) * T;
        var topLeaves = [], botLeaves = [];
        addSideRooms(lx, rx + 1, 5, ty - 2, 2, 10, 'loom', topLeaves);
        addSideRooms(lx, ec - 2, by + 3, 30, 1, 8, 'small', botLeaves);
        addSideRooms(ec + ew + 1, rx + 1, by + 3, 30, 1, 8, 'small', botLeaves);
        var nL = rng() < 0.28 ? 3 : (rng() < 0.7 ? 2 : 1);
        var maxR = Math.min(3, 5 - nL);
        var nR = maxR >= 3 && rng() < 0.3 ? 3 : (maxR >= 2 && rng() < 0.7 ? 2 : 1);
        var lsp = cutSpans(5, 30, nL, nL >= 3 ? 7 : 8) || [[5, 30]];
        for (var i = 0; i < lsp.length; i++) addRoom(5, lsp[i][0], lx - 2, lsp[i][1], 'small');
        var rsp = cutSpans(5, 30, nR, nR >= 3 ? 7 : 8) || [[5, 30]];
        for (var j = 0; j < rsp.length; j++) addRoom(rx + 3, rsp[j][0], 58, rsp[j][1], 'small');
        info.loomLeaves = topLeaves;
        info.hallLeaf = pickHallLeaf(botLeaves, info.spawnX);
      }

      // ---------- 骨架 4：脊骨廊（一条偏置竖廊贯穿南北，左右各叠 2~3 间；上排两间大车间，4~6 间） ----------
      function spineVariant() {
        info.variant = 'spine';
        var vw = rng() < 0.55 ? 3 : 2;
        var vc = rint(25, 33);
        carveR(vc, 4, vc + vw - 1, 31);
        info.spawnX = (vc + vw / 2) * T;
        var nL = rng() < 0.36 ? 3 : 2;
        var nR = rng() < 0.36 ? 3 : 2;
        var leftLeaves = [], rightLeaves = [];
        var lsp = stackSpans(5, 30, nL, nL === 2 ? 13 : 10, nL === 2 ? 8 : 6) || [[5, 30]];
        for (var i = 0; i < lsp.length; i++) leftLeaves.push(addRoom(5, lsp[i][0], vc - 2, lsp[i][1], i === 0 ? 'loom' : 'small'));
        var rsp = stackSpans(5, 30, nR, nR === 2 ? 13 : 10, nR === 2 ? 8 : 6) || [[5, 30]];
        for (var j = 0; j < rsp.length; j++) rightLeaves.push(addRoom(vc + vw + 1, rsp[j][0], 58, rsp[j][1], j === 0 ? 'loom' : 'small'));
        info.loomLeaves = [leftLeaves[0], rightLeaves[0]];
        info.hallLeaf = pickHallLeaf([leftLeaves[leftLeaves.length - 1], rightLeaves[rightLeaves.length - 1]], info.spawnX);
      }

      // ---------- 骨架 5：隔间式 BSP（内区随机二分，4~8 间；南墙开一个敞口接南门，入口那间是门厅） ----------
      function bspVariant() {
        info.variant = 'bsp';
        (function split(x0, y0, x1, y1, depth) {
          var w = x1 - x0 + 1, h = y1 - y0 + 1;
          var canV = w >= 17, canH = h >= 15;
          var stop = (!canV && !canH) || depth >= 3 || (depth >= 2 && rng() < 0.28);
          if (stop) { addRoom(x0, y0, x1, y1, ''); return; }
          var vertical;
          if (canV && canH) vertical = (w >= h + 4) ? true : (h >= w + 4) ? false : rng() < 0.5;
          else vertical = (h >= w + 4) ? false : true;
          if (vertical) {
            var c = rint(x0 + 8, x1 - 8);
            split(x0, y0, c - 1, y1, depth + 1);
            split(c + 1, y0, x1, y1, depth + 1);
          } else {
            var r = rint(y0 + 7, y1 - 7);
            split(x0, y0, x1, r - 1, depth + 1);
            split(x0, r + 1, x1, y1, depth + 1);
          }
        })(5, 5, 58, 30, 0);
        var bottoms = [];
        for (var i = 0; i < leaves.length; i++) if (leaves[i].y1 === 30) bottoms.push(leaves[i]);
        if (!bottoms.length) bottoms = leaves.slice();
        var ent = bottoms[Math.floor(rng() * bottoms.length)];
        var ec = rint(ent.x0 + 3, ent.x1 - 4);
        carveR(ec, 31, ec + 1, 31);                     // 南墙敞口（不设门，出生点正前方）
        info.spawnX = (ec + 1) * T;
        info.entryLeaf = ent;
        info.hallLeaf = ent;
        info.loomLeaves = leaves.filter(function (L2) { return L2 !== ent; });
      }

      // ---------- 墙缝扫描 + 随机生成树选门 ----------
      function autoDoors(di) {
        var n = leaves.length;
        var owner = [];
        for (var oy = 0; oy < H; oy++) {
          var rowO = [];
          for (var ox = 0; ox < W; ox++) rowO.push(grid[oy][ox] === 1 ? -1 : -2);
          owner.push(rowO);
        }
        for (var li = 0; li < n; li++) {
          var L = leaves[li];
          for (var ly = L.y0; ly <= L.y1; ly++) for (var lx2 = L.x0; lx2 <= L.x1; lx2++) owner[ly][lx2] = li;
        }
        var runs = [];
        // 横墙：行 4..30（第 31 行是南墙，留给出入口，不在那里开门）
        for (var r = 4; r <= 30; r++) {
          var x = 4;
          while (x <= 59) {
            if (grid[r][x] === 0 && grid[r - 1][x] === 1 && grid[r + 1][x] === 1) {
              var up = owner[r - 1][x], dn = owner[r + 1][x];
              if (up !== dn) {
                var xe = x;
                while (xe + 1 <= 59 && grid[r][xe + 1] === 0 && grid[r - 1][xe + 1] === 1 && grid[r + 1][xe + 1] === 1 && owner[r - 1][xe + 1] === up && owner[r + 1][xe + 1] === dn) xe++;
                runs.push({ v: false, r: r, a: x, b: xe, n1: up, n2: dn });
                x = xe + 1;
              } else x++;
            } else x++;
          }
        }
        // 竖墙：列 4..59（左右外环那两道墙也可以直接开门）
        for (var c = 4; c <= 59; c++) {
          var y = 4;
          while (y <= 31) {
            if (grid[y][c] === 0 && grid[y][c - 1] === 1 && grid[y][c + 1] === 1) {
              var lf = owner[y][c - 1], rt = owner[y][c + 1];
              if (lf !== rt) {
                var ye = y;
                while (ye + 1 <= 31 && grid[ye + 1][c] === 0 && grid[ye + 1][c - 1] === 1 && grid[ye + 1][c + 1] === 1 && owner[ye + 1][c - 1] === lf && owner[ye + 1][c + 1] === rt) ye++;
                runs.push({ v: true, c: c, a: y, b: ye, n1: lf, n2: rt });
                y = ye + 1;
              } else y++;
            } else y++;
          }
        }
        function nodeOf(o) { return o < 0 ? n : o; }
        function rectAt(run, start, len) {
          if (run.v) return { x: run.c * T + T / 2, y: (start + len / 2) * T, w: 26, h: len * T - 6 };
          return { x: (start + len / 2) * T, y: run.r * T + T / 2, w: len * T - 6, h: 26 };
        }
        // 门离出生点至少 82px：开局不会误触自动开门，出生点也绝不会被门压住
        function farFromSpawn(run, start, len) {
          var rc = rectAt(run, start, len);
          var dx = Math.max(rc.x - rc.w / 2 - di.spawnX, 0, di.spawnX - (rc.x + rc.w / 2));
          var dy = Math.max(rc.y - rc.h / 2 - 1024, 0, 1024 - (rc.y + rc.h / 2));
          return Math.sqrt(dx * dx + dy * dy) > 82;
        }
        var cands = [];
        for (var ri = 0; ri < runs.length; ri++) {
          var R = runs[ri], span = R.b - R.a + 1, opts = [];
          if (span >= 2) for (var s2 = R.a; s2 <= R.b - 1; s2++) if (farFromSpawn(R, s2, 2)) opts.push({ start: s2, len: 2 });
          if (!opts.length) for (var s1 = R.a; s1 <= R.b; s1++) if (farFromSpawn(R, s1, 1)) opts.push({ start: s1, len: 1 });
          if (opts.length) cands.push({ run: R, opts: opts });
        }
        shuffle(cands);
        var parent = [];
        for (var pi = 0; pi <= n; pi++) parent.push(pi);
        function find(a) { while (parent[a] !== a) { parent[a] = parent[parent[a]]; a = parent[a]; } return a; }
        function unite(a, b) { a = find(a); b = find(b); if (a === b) return false; parent[b] = a; return true; }
        // BSP 的入口房间和南门外环之间是一个敞口，不设门；先把它和走廊并成一组
        if (di.entryLeaf) { var eIdx = leaves.indexOf(di.entryLeaf); if (eIdx >= 0) unite(n, eIdx); }
        function put(run, opt) {
          if (run.v) { carveR(run.c, opt.start, run.c, opt.start + opt.len - 1); doors.push({ v: true, c: run.c, d: opt.start, len: opt.len }); }
          else { carveR(opt.start, run.r, opt.start + opt.len - 1, run.r); doors.push({ v: false, r: run.r, d: opt.start, len: opt.len }); }
        }
        // 生成树：随机顺序挑“原本还没连上”的墙缝开门
        for (var ci = 0; ci < cands.length; ci++) {
          var cd = cands[ci];
          if (find(nodeOf(cd.run.n1)) === find(nodeOf(cd.run.n2))) continue;
          var opt = cd.opts[Math.floor(rng() * cd.opts.length)];
          put(cd.run, opt); unite(nodeOf(cd.run.n1), nodeOf(cd.run.n2)); cd.used = true;
        }
        // 兜底：万一有房间因为安全距离被漏掉，把所有剩余候选再走一遍（只会接上还没连通的）
        for (var ci2 = 0; ci2 < cands.length; ci2++) {
          var cd2 = cands[ci2]; if (cd2.used) continue;
          if (find(nodeOf(cd2.run.n1)) !== find(nodeOf(cd2.run.n2))) {
            var opt2 = cd2.opts[Math.floor(rng() * cd2.opts.length)];
            put(cd2.run, opt2); unite(nodeOf(cd2.run.n1), nodeOf(cd2.run.n2)); cd2.used = true;
          }
        }
        // 近道：所有房间都连通后，从没选过的墙缝里随机补 0~2 扇门
        var loops = 0;
        for (var ci3 = 0; ci3 < cands.length && loops < 2; ci3++) {
          var cd3 = cands[ci3]; if (cd3.used) continue;
          if (rng() < 0.38) {
            var opt3 = cd3.opts[Math.floor(rng() * cd3.opts.length)];
            put(cd3.run, opt3); cd3.used = true; loops++;
          }
        }
      }

      // ---------- 主题 / 名牌 ----------
      function assignMillThemesNames() {
        var n = leaves.length;
        var mallStyle = (tplId === 'mall');
        if (!n) return;
        var hallIdx = info.hallLeaf ? leaves.indexOf(info.hallLeaf) : -1;
        if (hallIdx < 0) {
          var hb = 0;
          for (var hi2 = 0; hi2 < n; hi2++) if (leaves[hi2].y1 > leaves[hb].y1) hb = hi2;
          hallIdx = hb; info.hallLeaf = leaves[hb];
        }
        function area(L) { return (L.x1 - L.x0 + 1) * (L.y1 - L.y0 + 1); }
        var loomIdx = [];
        for (var li2 = 0; li2 < n; li2++) {
          if (li2 === hallIdx) continue;
          if (info.loomLeaves.indexOf(leaves[li2]) >= 0) loomIdx.push(li2);
        }
        // 候选不够 2 间时按面积补上，保证厂区至少有两间织造车间
        if (loomIdx.length < 2) {
          var rest = [];
          for (var ri2 = 0; ri2 < n; ri2++) if (ri2 !== hallIdx && loomIdx.indexOf(ri2) < 0) rest.push(ri2);
          rest.sort(function (a, b) { return area(leaves[b]) - area(leaves[a]); });
          for (var k2 = 0; k2 < rest.length && loomIdx.length < 2; k2++) loomIdx.push(rest[k2]);
        }
        loomIdx.sort(function (a, b) { return area(leaves[b]) - area(leaves[a]); });
        var loomN = Math.min(loomIdx.length, n >= 8 ? 3 : 2);
        loomIdx = loomIdx.slice(0, loomN);
        var themeOf = [];
        for (var ti2 = 0; ti2 < n; ti2++) themeOf.push('');
        themeOf[hallIdx] = 'hall';
        for (var lj = 0; lj < loomIdx.length; lj++) themeOf[loomIdx[lj]] = mallStyle ? ['jewel', 'shelf', 'electronics'][lj % 3] : 'loom';
        // 剩下的厂区功能间：成品仓库必有一间；office / power / locker 随机顺位；房间多了再补 hall / 第二间仓库等
        var deck = ['warehouse'].concat(shuffle(mallStyle ? ['office', 'power', 'locker', 'security', 'fitting'] : ['office', 'power', 'locker']));
        var extras = shuffle(mallStyle ? ['hall', 'shelf', 'jewel', 'electronics', 'fitting', 'security'] : ['hall', 'warehouse', 'office', 'power', 'locker']);
        var nonLoom = [];
        for (var ni3 = 0; ni3 < n; ni3++) if (themeOf[ni3] === '') nonLoom.push(ni3);
        shuffle(nonLoom);
        for (var t2 = 0; t2 < nonLoom.length; t2++) {
          themeOf[nonLoom[t2]] = t2 < deck.length ? deck[t2] : extras[t2 - deck.length];
        }
        // 每个主题从自己的厂区名池里随机取一个还没用过的；主题和名牌严格对应
        var namePools = {};
        var srcNames = mallStyle ? MALL_NAMES : MILL_NAMES;
        for (var nk in srcNames) namePools[nk] = shuffle(srcNames[nk].slice());
        var used = {};
        for (var t3 = 0; t3 < n; t3++) {
          var th2 = themeOf[t3];
          var pool = namePools[th2] || [mallStyle ? '专柜' : '厂房'];
          var pick = pool[0];
          for (var p2 = 0; p2 < pool.length; p2++) if (!used[pool[p2]]) { pick = pool[p2]; break; }
          used[pick] = true;
          leaves[t3].theme = th2;
          leaves[t3].name = pick;
        }
      }

      var choice = rng();
      if (choice < 0.24) crossVariant();
      else if (choice < 0.48) twinVariant();
      else if (choice < 0.68) ringVariant();
      else if (choice < 0.83) spineVariant();
      else bspVariant();
      autoDoors(info);
      // 房间列表按先上后下、先左后右排（布局不同，主题/名牌序列自然跟着不同）
      leaves.sort(function (a, b) { return (a.y0 - b.y0) || (a.x0 - b.x0); });
      assignMillThemesNames();
      info.hallIndex = info.hallLeaf ? leaves.indexOf(info.hallLeaf) : 0;
      if (info.hallIndex < 0) info.hallIndex = 0;
      return info;
    }

    if (isTpl) {
      if (tplId === 'mall') {
        // 大昌商场：宏大中央挑高中庭广场 + 环形商业连廊 + 敞口旗舰专柜（绝非小房间迷宫）
        carveR(2, 2, 61, 4); carveR(2, 31, 61, 33); carveR(2, 2, 4, 33); carveR(59, 2, 61, 33);
        carveR(16, 10, 47, 25);                                              // 宽阔环形商业连廊与中央广场
        carveR(29, 25, 34, 33);                                              // 南门大入口通道
        carveR(29, 4, 34, 10);                                               // 北通道
        carveR(4, 16, 16, 19); carveR(47, 16, 59, 19);                       // 东西通道
        tplRoom(20, 12, 43, 23, 'hall');                                     // 中央宏大中庭广场
        addLandmark('plaza', 31.5, 17.5, { w: 4.2, h: 2.8 });
        // 四周大型敞口专柜（3~4 格宽店面入口）
        tplRoom(5, 5, 26, 14, 'jewel'); carveR(14, 15, 17, 15);
        tplRoom(37, 5, 58, 14, 'electronics'); carveR(46, 15, 49, 15);
        tplRoom(5, 21, 26, 30, 'shelf'); carveR(14, 20, 17, 20);
        tplRoom(37, 21, 58, 30, 'fitting'); carveR(46, 20, 49, 20);
        // 东西端辅助间（配电 / 保安 / 仓库，各配实门便于周旋躲避）
        tplRoom(5, 5, 14, 14, 'security'); tplDoorV(15, 8);
        tplRoom(49, 21, 58, 30, 'warehouse'); tplDoorV(48, 25);
        tplDoorH(15, 42);
        // 覆盖调整避免房间坐标重叠
        leaves[1].x0 = 16; leaves[4].x1 = 47;
        leaves[0].name = '中央中庭广场'; leaves[1].name = '珠宝首饰专柜'; leaves[2].name = '大型电器城';
        leaves[3].name = '服装大卖场'; leaves[4].name = '试衣休闲区'; leaves[5].name = '保安监控室'; leaves[6].name = '后勤仓库';
      } else if (tplId === 'mill') {
        // 废弃纺纱厂：巨型无隔断工业大车间（占全图 60%+）+ 东/南侧功能间，告别格子小房间
        carveR(2, 2, 61, 3); carveR(2, 32, 61, 33); carveR(2, 2, 3, 33); carveR(60, 2, 61, 33);
        carveR(29, 24, 33, 33);                                              // 厂区主大门入口道
        tplRoom(5, 5, 44, 22, 'loom');                                       // 巨型主织造大车间
        carveR(29, 23, 33, 23);                                              // 宽厂房大门敞口
        tplRoom(46, 5, 58, 13, 'warehouse'); tplDoorV(45, 8);
        tplRoom(46, 15, 58, 22, 'power'); tplDoorV(45, 18);
        tplRoom(5, 24, 17, 30, 'locker'); tplDoorH(23, 10);
        tplRoom(19, 24, 27, 30, 'office'); tplDoorH(23, 22);
        tplRoom(35, 24, 45, 30, 'hall'); tplDoorH(23, 40);
        tplRoom(47, 24, 58, 30, 'warehouse'); tplDoorH(23, 52);
        leaves[0].name = '一号巨型纺纱大车间'; leaves[1].name = '成品大仓库'; leaves[2].name = '配电锅炉房';
        leaves[3].name = '工人更衣室'; leaves[4].name = '车间主任室'; leaves[5].name = '厂区门厅'; leaves[6].name = '原料后仓';
      } else if (tplId === 'hospital') {
        // 康宁医院：中央宽敞护士大厅 + 东西笔直长廊 + 4 间敞亮多床大病房 + 北翼急诊手术室与太平间冷库
        carveR(2, 15, 61, 19);                                               // 5 格宽医院东西主干廊（通透长视野）
        carveR(28, 12, 35, 33);                                              // 南门急诊大厅纵廊
        carveR(2, 2, 61, 3); carveR(2, 32, 61, 33); carveR(2, 2, 3, 33); carveR(60, 2, 61, 33);
        tplRoom(24, 13, 39, 21, 'hall');                                     // 中央护士大厅中庭
        // 4 间大尺度开放式住院病区（不再是 16 个小隔间）
        tplRoom(5, 5, 22, 13, 'fitting'); tplDoorH(14, 12); tplDoorH(14, 18);
        tplRoom(41, 5, 58, 13, 'fitting'); tplDoorH(14, 46); tplDoorH(14, 52);
        tplRoom(5, 21, 22, 30, 'fitting'); tplDoorH(20, 12); tplDoorH(20, 18);
        tplRoom(41, 21, 58, 30, 'warehouse'); tplDoorH(20, 46); tplDoorH(20, 52);
        // 北翼：手术室（配 3D 无影灯）+ 太平间冷库
        tplRoom(24, 5, 31, 11, 'electronics'); tplDoorH(12, 27);
        addLandmark('opLamp', 27.5, 8.0);
        tplRoom(33, 5, 39, 11, 'power'); tplDoorH(12, 36);
        leaves[0].name = '中央护士大厅'; leaves[1].name = '西一住院大病房'; leaves[2].name = '东二住院大病房';
        leaves[3].name = '急诊观察大病房'; leaves[4].name = '药房与器械库'; leaves[5].name = '一号无影手术室'; leaves[6].name = '地下太平间冷库';
      } else if (tplId === 'school') {
        // 大昌中学：巨型露天中央操场中庭（outdoor=1，配旗杆/篮球架/树木）+ 四周教学楼宽敞黑板大教室
        carveR(2, 2, 61, 3); carveR(2, 32, 61, 33); carveR(2, 2, 3, 33); carveR(60, 2, 61, 33);
        carveOut(13, 10, 50, 24);                                            // 露天操场中庭与露天回廊
        carveR(30, 24, 33, 33);                                              // 南大门穿堂直望操场
        carveR(30, 4, 33, 10); carveR(4, 16, 13, 18); carveR(50, 16, 59, 18);
        tplRoom(16, 12, 47, 22, 'hall', true);                               // 露天中央操场
        addLandmark('flagpole', 31.5, 17.0);
        addLandmark('hoop', 21.0, 17.0);
        addLandmark('hoop', 42.0, 17.0);
        addLandmark('tree', 17.5, 13.5); addLandmark('tree', 45.5, 13.5);
        addLandmark('tree', 17.5, 20.5); addLandmark('tree', 45.5, 20.5);
        // 环绕操场的 6 间宽敞大教室（各配 3D 绿黑板）
        tplRoom(5, 4, 28, 9, 'fitting'); tplDoorH(10, 16); addLandmark('blackboard', 16.5, 4.3);
        tplRoom(35, 4, 58, 9, 'electronics'); tplDoorH(10, 46); addLandmark('blackboard', 46.5, 4.3);
        tplRoom(5, 26, 28, 31, 'fitting'); tplDoorH(25, 16); addLandmark('blackboard', 16.5, 26.3);
        tplRoom(35, 26, 58, 31, 'security'); tplDoorH(25, 46); addLandmark('blackboard', 46.5, 26.3);
        tplRoom(5, 11, 11, 24, 'warehouse'); tplDoorV(12, 13); tplDoorV(12, 21);
        tplRoom(52, 11, 58, 24, 'fitting'); tplDoorV(51, 13); tplDoorV(51, 21);
        leaves[0].name = '露天中央操场'; leaves[1].name = '高一(1)大教室'; leaves[2].name = '微机与实验室';
        leaves[3].name = '高二(3)大教室'; leaves[4].name = '教务值班室'; leaves[5].name = '西翼器材图书室'; leaves[6].name = '东翼阶梯教室';
      } else if (tplId === 'qizhong') {
        // 大昌七中：南侧露天升旗大广场（outdoor=1）+ U 型环抱教学楼 + 笔直二层感长连廊 + 黑板教室
        carveOut(15, 18, 48, 33);                                            // 南侧大尺度露天校园升旗广场
        carveR(2, 14, 61, 16);                                               // 教学楼东西主连廊
        carveR(2, 2, 61, 3); carveR(2, 2, 3, 33); carveR(60, 2, 61, 33);
        carveR(4, 31, 15, 33); carveR(48, 31, 59, 33);
        tplRoom(18, 19, 45, 30, 'hall', true);                               // 露天升旗广场
        addLandmark('flagpole', 31.5, 23.0);
        addLandmark('tree', 20.5, 21.0); addLandmark('tree', 42.5, 21.0);
        addLandmark('tree', 20.5, 28.5); addLandmark('tree', 42.5, 28.5);
        addLandmark('streetlamp', 26.0, 27.0); addLandmark('streetlamp', 37.0, 27.0);
        // 北翼主教学楼（4 间大教室 + 绿黑板）
        tplRoom(5, 5, 17, 13, 'fitting'); tplDoorH(14, 11); addLandmark('blackboard', 11.0, 5.3);
        tplRoom(19, 5, 31, 13, 'fitting'); tplDoorH(14, 25); addLandmark('blackboard', 25.0, 5.3);
        tplRoom(33, 5, 45, 13, 'electronics'); tplDoorH(14, 39); addLandmark('blackboard', 39.0, 5.3);
        tplRoom(47, 5, 58, 13, 'security'); tplDoorH(14, 52);
        // 东西两翼实验/图书/教职工室
        tplRoom(5, 18, 13, 30, 'warehouse'); tplDoorV(14, 22); tplDoorV(14, 27);
        tplRoom(50, 18, 58, 30, 'jewel'); tplDoorV(49, 22); tplDoorV(49, 27);
        leaves[0].name = '七中露天升旗广场'; leaves[1].name = '高三(7)班教室'; leaves[2].name = '高三(8)班教室';
        leaves[3].name = '校园广播室'; leaves[4].name = '政教处办公室'; leaves[5].name = '西翼老图书馆'; leaves[6].name = '东翼晚自习室';
      } else if (tplId === 'community') {
        // 老旧小区：城市露天中央院落与行车道（outdoor=1，配橙黄钠灯街灯与枯树）分隔南北两栋居民楼
        carveOut(2, 14, 61, 22);                                             // 横贯东西的城市小区露天大院
        carveOut(28, 22, 35, 33);                                            // 南大门进出院落主车道
        carveR(2, 2, 61, 3); carveR(2, 2, 3, 33); carveR(60, 2, 61, 33);
        tplRoom(16, 15, 47, 21, 'hall', true);                               // 露天小区中庭绿化院落
        addLandmark('streetlamp', 20.0, 16.0); addLandmark('streetlamp', 43.0, 16.0);
        addLandmark('streetlamp', 31.5, 26.5);
        addLandmark('tree', 12.0, 18.0); addLandmark('tree', 51.0, 18.0);
        addLandmark('tree', 24.0, 19.5); addLandmark('tree', 39.0, 19.5);
        // 1 号居民楼（北栋 3 户大户型）
        tplRoom(5, 4, 20, 12, 'fitting'); tplDoorH(13, 12);
        tplRoom(22, 4, 41, 12, 'shelf'); tplDoorH(13, 31);
        tplRoom(43, 4, 58, 12, 'fitting'); tplDoorH(13, 50);
        // 2 号/3 号居民楼（南侧两翼 + 物业门卫）
        tplRoom(5, 24, 26, 31, 'shelf'); tplDoorH(23, 15);
        tplRoom(37, 24, 58, 31, 'warehouse'); tplDoorH(23, 47);
        tplRoom(5, 14, 14, 22, 'security', true);                            // 西侧露天停车区
        leaves[0].name = '小区露天中庭院落'; leaves[1].name = '1号楼 101 室'; leaves[2].name = '1号楼 电梯大堂';
        leaves[3].name = '1号楼 102 室'; leaves[4].name = '2号楼 住户单元'; leaves[5].name = '3号楼 杂物地下口'; leaves[6].name = '小区西侧停车坪';
      } else if (tplId === 'huanggang') {
        // 黄岗村：真正的露天荒村地形！全村泥土路与大晒谷场均露天（outdoor=1），6 栋独立瓦顶农宅散布其间
        carveOut(2, 2, 61, 33);                                              // 先全图铺开露天村野泥土路
        // 在露天村野上砌起 6 栋独立封闭农宅（每栋自带四面外墙与院门，外面抬头见夜空、绕屋可走泥土巷！）
        function villageHouse(x0, y0, x1, y1, theme, doorSide, name) {
          for (var vy = y0 - 1; vy <= y1 + 1; vy++) for (var vx = x0 - 1; vx <= x1 + 1; vx++) {
            if (vy === y0 - 1 || vy === y1 + 1 || vx === x0 - 1 || vx === x1 + 1) { grid[vy][vx] = 0; outdoorMap[vy][vx] = 0; }
            else { grid[vy][vx] = 1; outdoorMap[vy][vx] = 0; }
          }
          var midX = (x0 + x1) >> 1, midY = (y0 + y1) >> 1;
          if (doorSide === 'S') tplDoorH(y1 + 1, midX);
          else if (doorSide === 'N') tplDoorH(y0 - 1, midX);
          else if (doorSide === 'E') tplDoorV(x1 + 1, midY);
          else if (doorSide === 'W') tplDoorV(x0 - 1, midY);
          leaves.push({ x0: x0, y0: y0, x1: x1, y1: y1, theme: theme, name: name, outdoor: false });
        }
        // 中央露天晒谷场（不砌墙，直接在开阔村野广场上活动！）
        leaves.push({ x0: 21, y0: 16, x1: 42, y1: 27, theme: 'hall', name: '黄岗村露天晒谷场', outdoor: true });
        addLandmark('well', 31.5, 20.5);
        addLandmark('tree', 24.0, 17.5); addLandmark('tree', 39.0, 17.5);
        addLandmark('tree', 25.0, 29.0); addLandmark('tree', 38.0, 29.0);
        addLandmark('tree', 18.0, 16.0); addLandmark('tree', 45.0, 16.0);
        // 6 栋独栋农村老宅（中间是宽阔土路与晒谷场）
        villageHouse(22, 4, 41, 11, 'jewel', 'S', '黄岗村老祠堂');
        villageHouse(5, 4, 16, 12, 'fitting', 'S', '村长老泥宅');
        villageHouse(47, 4, 58, 12, 'warehouse', 'S', '停棺老堂屋');
        villageHouse(5, 19, 16, 28, 'electronics', 'E', '阴暗老灶房');
        villageHouse(47, 19, 58, 28, 'shelf', 'W', '荒废牛棚柴房');
        // 村口两盏昏黄灯笼木桩
        addLandmark('streetlamp', 28.0, 30.5); addLandmark('streetlamp', 35.0, 30.5);
      } else if (tplId === 'gujie') {
        // 鬼街：横贯东西的 10 格超宽露天古街（outdoor=1）+ 三座朱红牌坊 + 两侧敞门古玩/寿衣/当铺
        carveOut(2, 13, 61, 22);                                             // 10 格超宽露天青石古长街
        carveOut(28, 23, 35, 33);                                            // 南街口入街大道
        carveOut(28, 2, 35, 12);                                             // 北巷通幽处
        tplRoom(14, 14, 49, 21, 'hall', true);                               // 露天鬼街主长街
        addLandmark('arch', 31.5, 22.5, { text: '鬼 街' });
        addLandmark('arch', 18.0, 17.5, { text: '古 玩 坊', rot: Math.PI / 2 });
        addLandmark('arch', 45.0, 17.5, { text: '寿 衣 巷', rot: Math.PI / 2 });
        // 街两侧 6 间宽敞古铺（大敞门，不逼仄）
        tplRoom(4, 4, 15, 11, 'jewel'); carveR(8, 12, 11, 12);
        tplRoom(17, 4, 26, 11, 'shelf'); carveR(20, 12, 23, 12);
        tplRoom(37, 4, 47, 11, 'warehouse'); carveR(41, 12, 44, 12);
        tplRoom(49, 4, 59, 11, 'fitting'); carveR(53, 12, 56, 12);
        tplRoom(4, 24, 25, 31, 'shelf'); carveR(13, 23, 16, 23);
        tplRoom(38, 24, 59, 31, 'electronics'); carveR(47, 23, 50, 23);
        leaves[0].name = '阴雾鬼街主长街'; leaves[1].name = '朱红老当铺'; leaves[2].name = '寿衣扎纸铺';
        leaves[3].name = '黑木棺材铺'; leaves[4].name = '古玩旧货店'; leaves[5].name = '西街杂货老铺'; leaves[6].name = '东街药材旧馆';
      } else if (tplId === 'subway') {
        // 地铁站：通透宽阔站厅 + 检票柱廊 + 60 格超长站台 + 真实 3D 铁轨隧道
        tplRoom(2, 3, 61, 9, 'loom');                                        // 贯通全长的黑暗地铁铁轨隧道
        addLandmark('tracks', 31.5, 6.0, { len: 56 });
        carveR(2, 10, 61, 11);                                               // 站台安全线敞开边沿（不设堵墙，直接望见铁轨！）
        tplRoom(2, 12, 61, 18, 'fitting');                                   // 超长宽阔候车站台
        carveR(8, 19, 13, 19); carveR(28, 19, 34, 19); carveR(49, 19, 54, 19);
        tplRoom(2, 20, 61, 25, 'hall');                                      // 宽阔检票站厅大厅
        carveR(29, 26, 33, 33);                                              // 进站主入口通道
        tplRoom(4, 27, 17, 32, 'security'); tplDoorH(26, 10);
        tplRoom(19, 27, 27, 32, 'warehouse'); tplDoorH(26, 23);
        tplRoom(35, 27, 45, 32, 'electronics'); tplDoorH(26, 40);
        tplRoom(47, 27, 59, 32, 'power'); tplDoorH(26, 53);
        leaves[0].name = '地下铁轨隧道'; leaves[1].name = '1号线长站台'; leaves[2].name = '检票大厅';
        leaves[3].name = '站务安检室'; leaves[4].name = '失物寄存间'; leaves[5].name = '机电控制室'; leaves[6].name = '牵引配电房';
      } else if (tplId === 'hotel') {
        // 凯撒大酒店：南侧宽敞大堂 → 原著标志性狭长暗红地毯长廊 + 两侧对称客房（带房间号）
        carveR(2, 15, 61, 17);                                               // 标志性极长酒店红毯廊道
        carveR(2, 2, 61, 3); carveR(2, 2, 3, 33); carveR(60, 2, 61, 33);
        tplRoom(20, 20, 43, 32, 'hall');                                     // 酒店前厅大堂
        carveR(30, 18, 33, 19);                                              // 大堂直通主长廊
        var hColsTop = [[5, 16, 10, '301 客房'], [18, 29, 23, '302 客房'], [31, 42, 36, '404 禁闭室'], [44, 58, 50, '308 总统套房']];
        for (var ht = 0; ht < hColsTop.length; ht++) {
          tplRoom(hColsTop[ht][0], 4, hColsTop[ht][1], 13, 'shelf'); tplDoorH(14, hColsTop[ht][2]);
          leaves[leaves.length - 1].name = hColsTop[ht][3];
        }
        tplRoom(5, 19, 18, 31, 'fitting'); tplDoorH(18, 11); leaves[leaves.length - 1].name = '西翼员工洗衣房';
        tplRoom(45, 19, 58, 31, 'security'); tplDoorH(18, 51); leaves[leaves.length - 1].name = '东翼监控值班室';
        leaves[0].name = '凯撒大酒店前厅';
      } else if (tplId === 'funeral') {
        // 殡仪馆：宏大中央告别灵堂（配 3D 灵台花圈）+ 东西冷库停尸翼 + 后勤火化间
        carveR(2, 19, 61, 21);
        carveR(2, 2, 61, 3); carveR(2, 32, 61, 33); carveR(2, 2, 3, 33); carveR(60, 2, 61, 33);
        carveR(30, 22, 33, 33);                                              // 仪仗入口大道
        tplRoom(17, 4, 46, 17, 'hall');                                      // 巨型中央告别灵堂
        carveR(29, 18, 34, 18);                                              // 宽大门洞直望灵台
        addLandmark('altar', 31.5, 8.5);
        tplRoom(5, 4, 15, 17, 'warehouse'); tplDoorV(16, 10);
        tplRoom(48, 4, 58, 17, 'warehouse'); tplDoorV(47, 10);
        tplRoom(5, 23, 28, 30, 'fitting'); tplDoorH(22, 16);
        tplRoom(35, 23, 46, 30, 'security'); tplDoorH(22, 40);
        tplRoom(48, 23, 58, 30, 'loom'); tplDoorH(22, 53);
        leaves[0].name = '中央告别灵堂'; leaves[1].name = '西翼冰棺冷库'; leaves[2].name = '东翼停尸间';
        leaves[3].name = '遗体整容化妆室'; leaves[4].name = '守夜值班室'; leaves[5].name = '火化后廊';
      }
    } else {
    function split(x0, y0, x1, y1, depth) {
      var w = x1 - x0 + 1, h = y1 - y0 + 1;
      var canV = w >= 17, canH = h >= 15;
      var stop = (!canV && !canH) || depth >= 3 || (depth >= 2 && rng() < 0.28);
      if (stop) { leaves.push({ x0: x0, y0: y0, x1: x1, y1: y1 }); return; }
      var vertical;
      if (canV && canH) vertical = (w >= h + 4) ? true : (h >= w + 4) ? false : rng() < 0.5;
      else vertical = canV;
      if (vertical) {
        var c = rint(x0 + 8, x1 - 8);                        // 隔墙所在列
        var dy = rint(y0, y1 - 1);
        var dlen = rng() < 0.4 ? 2 : 1;
        if (dy + dlen - 1 > y1) dlen = 1;
        doors.push({ v: true, c: c, d: dy, len: dlen });
        split(x0, y0, c - 1, y1, depth + 1);
        split(c + 1, y0, x1, y1, depth + 1);
      } else {
        var r = rint(y0 + 7, y1 - 7);                        // 隔墙所在行
        var dx = rint(x0, x1 - 1);
        var dlen2 = rng() < 0.4 ? 2 : 1;
        if (dx + dlen2 - 1 > x1) dlen2 = 1;
        doors.push({ v: false, r: r, d: dx, len: dlen2 });
        split(x0, y0, x1, r - 1, depth + 1);
        split(x0, r + 1, x1, y1, depth + 1);
      }
    }
    split(PX0, PY0, PX1, PY1, 0);

    // 房间内部铺地板
    for (var li = 0; li < leaves.length; li++) {
      var L = leaves[li];
      for (var ty = L.y0; ty <= L.y1; ty++) for (var tx = L.x0; tx <= L.x1; tx++) grid[ty][tx] = 1;
    }
    // 门洞
    function carveDoor(v, line, start, len) {
      for (var k = 0; k < len; k++) {
        if (v) grid[start + k][line] = 1; else grid[line][start + k] = 1;
      }
    }
    for (var di = 0; di < doors.length; di++) {
      var dd = doors[di];
      if (dd.v) carveDoor(true, dd.c, dd.d, dd.len); else carveDoor(false, dd.r, dd.d, dd.len);
    }
    // 额外的近道（相邻的两个房间之间再凿 1~3 个门，少走冤枉路）
    var loops = 0;
    for (var a = 0; a < leaves.length && loops < 4; a++) {
      for (var b = 0; b < leaves.length && loops < 4; b++) {
        if (a === b) continue;
        var ra = leaves[a], rb = leaves[b];
        // 左右相邻：ra.x1 + 2 === rb.x0 → 中间一列墙
        if (ra.x1 + 2 === rb.x0) {
          var oy0 = Math.max(ra.y0, rb.y0), oy1 = Math.min(ra.y1, rb.y1);
          if (oy1 - oy0 >= 3 && rng() < 0.35) {
            var y2 = rint(oy0 + 1, oy1 - 1);
            grid[y2][ra.x1 + 1] = 1; loops++;
          }
        }
        // 上下相邻
        if (ra.y1 + 2 === rb.y0) {
          var ox0 = Math.max(ra.x0, rb.x0), ox1 = Math.min(ra.x1, rb.x1);
          if (ox1 - ox0 >= 3 && rng() < 0.35) {
            var x2 = rint(ox0 + 1, ox1 - 1);
            grid[ra.y1 + 1][x2] = 1; loops++;
          }
        }
      }
    }

    // ================= 1b. 连通性修复 =================
    // BSP 的门有可能正好落在子房间的隔墙上；这里用 BFS 找漏掉的地板，用 1 格宽的近道接回主区域
    function connectAll(sx, sy) {
      var dirs = [[1, 0], [-1, 0], [0, 1], [0, -1]];
      for (var guard = 0; guard < 16; guard++) {
        var seen = new Uint8Array(W * H);
        var q = [sx + sy * W];
        seen[sx + sy * W] = 1;
        var head = 0, seenCount = 1;
        while (head < q.length) {
          var cur = q[head++], cx = cur % W, cy = (cur - cx) / W;
          for (var d = 0; d < 4; d++) {
            var nx = cx + dirs[d][0], ny = cy + dirs[d][1];
            if (nx < 0 || ny < 0 || nx >= W || ny >= H) continue;
            var ni = nx + ny * W;
            if (seen[ni] || grid[ny][nx] !== 1) continue;
            seen[ni] = 1; seenCount++; q.push(ni);
          }
        }
        var total = 0;
        for (var y = 0; y < H; y++) for (var x = 0; x < W; x++) if (grid[y][x] === 1) total++;
        if (seenCount >= total) return;
        // 全图 BFS（可以穿墙）从主区域往外扩，记录每个格子的父节点
        var prev = new Int32Array(W * H).fill(-1);
        var dist = new Int32Array(W * H).fill(-1);
        var q2 = [];
        for (var i = 0; i < W * H; i++) if (seen[i]) { dist[i] = 0; q2.push(i); }
        var h2 = 0;
        while (h2 < q2.length) {
          var cu = q2[h2++], ux = cu % W, uy = (cu - ux) / W;
          for (var d2 = 0; d2 < 4; d2++) {
            var nx2 = ux + dirs[d2][0], ny2 = uy + dirs[d2][1];
            if (nx2 < 0 || ny2 < 0 || nx2 >= W || ny2 >= H) continue;
            var ni2 = nx2 + ny2 * W;
            if (dist[ni2] >= 0) continue;
            dist[ni2] = dist[cu] + 1; prev[ni2] = cu;
            q2.push(ni2);
          }
        }
        // 找离主区域最近的“没连上”的地板格，沿父节点一路凿回来
        var best = -1, bestD = 1e9;
        for (var yy = 0; yy < H; yy++) for (var xx = 0; xx < W; xx++) {
          if (grid[yy][xx] === 1 && !seen[xx + yy * W] && dist[xx + yy * W] >= 0) {
            if (dist[xx + yy * W] < bestD) { bestD = dist[xx + yy * W]; best = xx + yy * W; }
          }
        }
        if (best < 0) return;
        var walk = best;
        while (walk >= 0 && dist[walk] > 0) {
          var wx = walk % W, wy = (walk - wx) / W;
          grid[wy][wx] = 1;
          walk = prev[walk];
        }
      }
    }
    connectAll(leaves[0].x0 + 1, leaves[0].y0 + 1);
    }

    // ================= 2. 房间主题 / 名字 =================
    var rooms = leaves.map(function (L) { return { x0: L.x0, y0: L.y0, x1: L.x1, y1: L.y1, theme: L.theme || null, name: L.name || '', outdoor: !!L.outdoor }; });
    var spawnRoom = null;
    if ((tplId === 'mill' || tplId === 'mall') && millInfo) {
      // 商场 / 纺织厂的主题与名牌已经在 millLayout() 里按 seed 随机分好了（名牌严格跟主题走）。
      spawnRoom = rooms[millInfo.hallIndex] || rooms[0];
    } else if (!isTpl) {
      for (var si = 0; si < rooms.length; si++) {
        var rr = rooms[si];
        if (rr.y1 >= 32 && (!spawnRoom || rr.y1 > spawnRoom.y1 || (rr.y1 === spawnRoom.y1 && rng() < 0.5))) spawnRoom = rr;
      }
      if (!spawnRoom) spawnRoom = rooms[0];
      spawnRoom.theme = 'hall';
      var pool = shuffle(THEME_POOL.slice());
      var pi = 0;
      for (var ti = 0; ti < rooms.length; ti++) {
        if (rooms[ti] === spawnRoom) continue;
        rooms[ti].theme = pool[pi % pool.length]; pi++;
      }
    } else spawnRoom = rooms[0];
    // 副本（现场）自带的房间名：比如医院是病房 / 护士站 / 太平间……，不再是清一色商场柜台
    var scene = (opts.scene && opts.scene.names && opts.scene.names.length) ? opts.scene : null;
    var usedNames = {};
    if (tplId !== 'mill' && tplId !== 'mall') {
      if (scene) {
        var scNames = shuffle(scene.names.slice());
        for (var sn = 0; sn < rooms.length; sn++) rooms[sn].name = rooms[sn].name || scNames[sn % scNames.length];
      } else {
        for (var ni = 0; ni < rooms.length; ni++) {
          var th = rooms[ni].theme;
          var names = shuffle(THEME_NAMES[th].slice());
          var nm = names[0];
          for (var k2 = 0; k2 < names.length; k2++) { if (!usedNames[names[k2]]) { nm = names[k2]; break; } }
          usedNames[nm] = true;
          rooms[ni].name = nm;
        }
      }
    }

    // 每格地板属于哪个主题（渲染时按主题铺地砖 / 地毯 / 水泥 / 木地板）
    var themeMap = [];
    for (var tmy = 0; tmy < H; tmy++) themeMap.push(new Array(W).fill(''));
    for (var ri3 = 0; ri3 < rooms.length; ri3++) {
      var rr3 = rooms[ri3];
      for (var yy3 = rr3.y0; yy3 <= rr3.y1; yy3++) for (var xx3 = rr3.x0; xx3 <= rr3.x1; xx3++) themeMap[yy3][xx3] = rr3.theme;
    }

    // ================= 3. 南门 / 出生点 =================
    var EXIT, SPAWN;
    if ((tplId === 'mill' || tplId === 'mall') && millInfo) {
      // 入口是随机位置的一条竖廊/敞口：出生点与出口都落在能站人的南侧外环上
      EXIT = { x: millInfo.spawnX, y: 1052 };
      SPAWN = { x: millInfo.spawnX, y: 1024 };
    } else if (isTpl) {
      var exCol = 31;
      EXIT = { x: exCol * T + T / 2, y: 1052 };
      SPAWN = { x: exCol * T + T / 2, y: 1024 };
    } else {
      var exTile = rint(spawnRoom.x0 + 2, spawnRoom.x1 - 2);
      EXIT = { x: exTile * T + T / 2, y: 1052 };
      SPAWN = { x: exTile * T + T / 2, y: 1000 };
    }

    // ================= 4. 实体与碰撞 =================
    var ents = [], solids = [];
    var reserved = [{ x: SPAWN.x, y: SPAWN.y, r: 54 }, { x: EXIT.x, y: EXIT.y, r: 44 }];
    var spots = [];          // 已经放好的小东西（互不重叠）

    function add(e) {
      if (e.w === undefined) e.w = 20;
      if (e.h === undefined) e.h = 20;
      if (e.range === undefined) e.range = 48;
      if (e.solid) solids.push({ id: e.id, x0: e.x - e.w / 2, y0: e.y - e.h / 2, x1: e.x + e.w / 2, y1: e.y + e.h / 2 });
      ents.push(e);
      return e;
    }
    function rectHitsSolid(x, y, w, h, gap) {
      var a0 = x - w / 2 - gap, a1 = x + w / 2 + gap, b0 = y - h / 2 - gap, b1 = y + h / 2 + gap;
      for (var i = 0; i < solids.length; i++) {
        var s = solids[i];
        if (a1 > s.x0 && a0 < s.x1 && b1 > s.y0 && b0 < s.y1) return true;
      }
      return false;
    }
    function hitsReserved(x, y, w, h) {
      for (var i = 0; i < reserved.length; i++) {
        var rv = reserved[i];
        var dx = Math.max(x - w / 2 - rv.x, 0, rv.x - (x + w / 2));
        var dy = Math.max(y - h / 2 - rv.y, 0, rv.y - (y + h / 2));
        if (dx * dx + dy * dy < rv.r * rv.r) return true;
      }
      return false;
    }
    function tilesFloor(x, y, w, h) {
      var tx0 = Math.floor((x - w / 2) / T), tx1 = Math.floor((x + w / 2) / T);
      var ty0 = Math.floor((y - h / 2) / T), ty1 = Math.floor((y + h / 2) / T);
      for (var yy = ty0; yy <= ty1; yy++) for (var xx = tx0; xx <= tx1; xx++) {
        if (xx < 0 || yy < 0 || xx >= W || yy >= H || grid[yy][xx] !== 1) return false;
      }
      return true;
    }
    function insideRoom(room, x, y, w, h, pad) {
      return x - w / 2 >= room.x0 * T + pad && x + w / 2 <= (room.x1 + 1) * T - pad &&
             y - h / 2 >= room.y0 * T + pad && y + h / 2 <= (room.y1 + 1) * T - pad;
    }
    function placeSolid(room, id, kind, x, y, w, h, gap) {
      if (!insideRoom(room, x, y, w, h, 24)) return false;
      if (!tilesFloor(x, y, w, h)) return false;
      if (hitsReserved(x, y, w, h)) return false;
      if (rectHitsSolid(x, y, w, h, gap == null ? 46 : gap)) return false;
      add({ id: id, kind: kind, x: Math.round(x), y: Math.round(y), w: Math.round(w), h: Math.round(h), solid: true });
      return true;
    }
    function pointFree(x, y, r) {
      if (!tilesFloor(x, y, r * 2, r * 2)) return false;
      if (rectHitsSolid(x, y, r * 2, r * 2, 10)) return false;
      if (hitsReserved(x, y, r * 2, r * 2)) return false;
      return true;
    }
    function farFromSpots(x, y, r, gap) {
      for (var i = 0; i < spots.length; i++) {
        var s = spots[i];
        var dx = x - s.x, dy = y - s.y;
        if (dx * dx + dy * dy < (r + s.r + gap) * (r + s.r + gap)) return false;
      }
      return true;
    }
    function freeSpot(room, r, margin, gap) {
      gap = gap || 26;
      for (var t = 0; t < 90; t++) {
        var x = rint(room.x0 * T + margin, (room.x1 + 1) * T - margin);
        var y = rint(room.y0 * T + margin, (room.y1 + 1) * T - margin);
        if (!pointFree(x, y, r)) continue;
        if (!farFromSpots(x, y, r, gap)) continue;
        return { x: x, y: y };
      }
      return null;
    }

    // ================= 5. 按主题摆织布机 / 货架 / 配电柜 / 木箱 / 柱子 =================
    function fillMachines(room, prefix) {
      var ix0 = room.x0 * T + 30, ix1 = (room.x1 + 1) * T - 30;
      var iy0 = room.y0 * T + 34, iy1 = (room.y1 + 1) * T - 34;
      var cxm = (ix0 + ix1) / 2, cym = (iy0 + iy1) / 2, n = 0;
      // 摆一排 / 两排织布机，排与排之间留 ≥ 90px 过道
      var rows = (iy1 - iy0) >= 380 ? [-96, 96] : [0];
      for (var r = 0; r < rows.length; r++) {
        for (var x = ix0; x <= ix1 - 150; x += 254) {
          var w = rint(130, 150);
          if (x + w > ix1) continue;
          if (placeSolid(room, prefix + (n++), 'machine', x + w / 2 + rint(0, 8), cym + rows[r] + rint(-10, 10), w, 46, 88)) { /* ok */ }
        }
      }
      return n;
    }
    function fillShelves(room, prefix) {
      var ix0 = room.x0 * T + 30, ix1 = (room.x1 + 1) * T - 30;
      var iy0 = room.y0 * T + 34, iy1 = (room.y1 + 1) * T - 34;
      var n = 0;
      for (var y = iy0 + 14; y <= iy1 - 18; y += 80) {
        for (var x = ix0; x <= ix1; x += 212) {
          var w = rint(136, 158), h = 26;
          if (x + w > ix1) continue;
          if (placeSolid(room, prefix + (n++), 'shelf', x + w / 2 + rint(0, 6), y + rint(-3, 3), w, h, 44)) { /* ok */ }
        }
      }
      return n;
    }
    function scatterCabinets(room, prefix, count) {
      var made = 0;
      for (var i = 0; i < count * 4 && made < count; i++) {
        var x = rint(room.x0 * T + 50, (room.x1 + 1) * T - 50);
        var y = rint(room.y0 * T + 56, (room.y1 + 1) * T - 56);
        if (placeSolid(room, prefix + made, 'cabinet', x, y, 44, rint(52, 76), 52)) made++;
      }
    }
    function scatterCrates(room, prefix, count) {
      for (var i = 0; i < count; i++) {
        for (var t = 0; t < 30; t++) {
          var x = rint(room.x0 * T + 46, (room.x1 + 1) * T - 46);
          var y = rint(room.y0 * T + 46, (room.y1 + 1) * T - 46);
          var s = rint(36, 48);
          if (placeSolid(room, prefix + i, 'crate', x, y, s, s, 52)) break;
        }
      }
    }
    function scatterPillars(room, prefix, count) {
      var made = 0;
      for (var i = 0; i < count * 3 && made < count; i++) {
        var x = rint(room.x0 * T + 56, (room.x1 + 1) * T - 56);
        var y = rint(room.y0 * T + 56, (room.y1 + 1) * T - 56);
        if (placeSolid(room, prefix + made, 'pillar', x, y, 30, 30, 68)) made++;
      }
    }
    function fillDesk(room, prefix) {
      var cxp = ((room.x0 + room.x1 + 1) / 2) * T, cyp = ((room.y0 + room.y1 + 1) / 2) * T;
      var rwPx = (room.x1 - room.x0 + 1) * T;
      placeSolid(room, prefix + 'desk', 'counter', cxp, cyp - 6, Math.min(116, rwPx - 110), 36, 54);
      scatterCrates(room, prefix + 'c', 2);
    }

    function placeMisc3(room3, id, kind, w, h, gap) {
      for (var t = 0; t < 26; t++) {
        var x = rint(room3.x0 * T + 54, (room3.x1 + 1) * T - 54);
        var y = rint(room3.y0 * T + 54, (room3.y1 + 1) * T - 54);
        if (placeSolid(room3, id, kind, x, y, w, h, gap)) return true;
      }
      return false;
    }

    for (var ri = 0; ri < rooms.length; ri++) {
      var room = rooms[ri];
      if (room.outdoor) continue; // 露天操场 / 晒谷场 / 鬼街主街 / 小区院落保持开阔，不乱塞室内货架和售货机！
      var rw = room.x1 - room.x0 + 1, rh = room.y1 - room.y0 + 1;
      var theme = room.theme;
      if (theme === 'loom') { fillMachines(room, 'mc' + ri + '_'); scatterCrates(room, 'cr' + ri + '_', 2); }
      else if (theme === 'warehouse') { fillShelves(room, 'sh' + ri + '_'); scatterCrates(room, 'cr' + ri + '_', 4); }
      else if (theme === 'office') fillDesk(room, 'dk' + ri);
      else if (theme === 'power') { scatterCabinets(room, 'cb' + ri + '_', Math.max(3, Math.min(6, Math.floor(rw * rh / 24)))); scatterCrates(room, 'cr' + ri + '_', 1); }
      else if (theme === 'locker') scatterCrates(room, 'cr' + ri + '_', Math.max(3, Math.min(7, Math.floor(rw * rh / 26))));
      else if (theme === 'hall') {
        scatterPillars(room, 'pl' + ri + '_', (rw >= 12 && rh >= 9) ? 4 : 1);
        if (rw >= 14 && rh >= 10) fillShelves(room, 'sh' + ri + '_');
      }
      else if (theme === 'shelf' || theme === 'jewel' || theme === 'electronics' || theme === 'fitting') fillShelves(room, 'sh' + ri + '_');
      else if (theme === 'security') fillDesk(room, 'dk' + ri);
      if (rw * rh >= 170 && theme !== 'hall' && rng() < 0.5) scatterPillars(room, 'plx' + ri + '_', 1);

      // 厂区里的陈设：更衣柜 / 售货机 / 衣架
      if (theme === 'locker') { placeMisc3(room, 'lk' + ri + '_0', 'locker', 84, 22, 46); placeMisc3(room, 'lk' + ri + '_1', 'locker', 84, 22, 46); }
      else if (theme === 'office') { placeMisc3(room, 'lk' + ri + '_0', 'locker', 78, 22, 46); placeMisc3(room, 'vd' + ri + '_0', 'vending', 34, 26, 60); }
      else if (theme === 'power') { placeMisc3(room, 'lk' + ri + '_0', 'locker', 78, 22, 46); placeMisc3(room, 'lk' + ri + '_1', 'locker', 78, 22, 46); }
      else if (theme === 'warehouse') { placeMisc3(room, 'rk' + ri + '_0', 'rack', 104, 16, 46); placeMisc3(room, 'rk' + ri + '_1', 'rack', 104, 16, 46); }
      else if (theme === 'hall') { placeMisc3(room, 'vd' + ri + '_0', 'vending', 34, 26, 60); placeMisc3(room, 'vd' + ri + '_1', 'vending', 34, 26, 60); }
      else if (theme === 'loom') { placeMisc3(room, 'rk' + ri + '_0', 'rack', 104, 16, 46); }
      else if (theme === 'jewel' || theme === 'shelf' || theme === 'electronics') { placeMisc3(room, 'vd' + ri + '_0', 'vending', 34, 26, 60); }
      else if (theme === 'fitting') { placeMisc3(room, 'lk' + ri + '_0', 'locker', 78, 22, 46); }
    }

    // 出口
    add({ id: 'exit', kind: 'exit', x: EXIT.x, y: EXIT.y, w: 64, h: 26, range: 96 });

    // 模板地图：门（关着挡路挡视线，走到跟前自动推开，也能按 E 开关）+ 玻璃窗（墙上看出去透一点光）
    if (isTpl) {
      for (var tdi = 0; tdi < doors.length; tdi++) {
        var td = doors[tdi];
        var dLen = td.len || 2;
        var de;
        if (td.v) de = { id: 'door_' + tdi, kind: 'door', x: td.c * T + T / 2, y: (td.d + dLen / 2) * T, w: 26, h: dLen * T - 6, range: 52, use: 'door:' + tdi };
        else de = { id: 'door_' + tdi, kind: 'door', x: (td.d + dLen / 2) * T, y: td.r * T + T / 2, w: dLen * T - 6, h: 26, range: 52, use: 'door:' + tdi };
        de.solid = true;
        add(de);
        de._solid = solids[solids.length - 1];
        spots.push({ x: de.x, y: de.y, r: 20 });
      }
      var wCount = 0;
      for (var wri = 0; wri < rooms.length && wCount < 8; wri++) {
        var wr0 = rooms[wri];
        if (wr0.y0 < 4 || rng() < 0.35) continue;
        var wx0 = Math.round((wr0.x0 + 0.35 + rng() * 0.3) * T);
        add({ id: 'win_' + wCount, kind: 'window', x: wx0, y: wr0.y0 * T - T / 2, w: 34, h: 12 });
        wCount++;
      }
    }

    // 小区的两部电梯（副本机制）：按一下直接到另一头那部电梯口
    if (scene && scene.twist === 'elevator') {
      var eRooms = shuffle(rooms.filter(function (r) { return r !== spawnRoom; })).concat(shuffle(rooms.slice()));
      var eSpots = [];
      for (var er = 0; er < eRooms.length && eSpots.length < 2; er++) {
        var esp = freeSpot(eRooms[er], 18, 46, 40);
        if (esp) eSpots.push({ room: eRooms[er], x: esp.x, y: esp.y });
      }
      for (var ee = 0; ee < eSpots.length; ee++) {
        add({ id: 'elev_' + ee, kind: 'elevator', x: eSpots[ee].x, y: eSpots[ee].y, w: 30, h: 24, range: 58, use: 'elev:' + ee });
        spots.push({ x: eSpots[ee].x, y: eSpots[ee].y, r: 26 });
      }
    }

    // ================= 6. 笔记 / 回收物 / NPC / 人台 =================
    var otherRooms = shuffle(rooms.filter(function (r) { return r !== spawnRoom; }));
    function pickRooms(n) {
      var out = otherRooms.slice(0, n);
      var extra = shuffle(rooms.slice());
      for (var i = 0; out.length < n && i < extra.length; i++) out.push(extra[i]);
      return out;
    }
    function placePick(room, r, margin, make) {
      var sp = freeSpot(room, r, margin, 30) || freeSpot(spawnRoom, r, margin, 30);
      if (!sp) return false;
      add(make(sp));
      spots.push({ x: sp.x, y: sp.y, r: r + 6 });
      return true;
    }
    // 红鬼烛 / 棺材钉 / 黄金盒 由出勤的驭鬼者自带，不再放在地图里

    // 笔记（3 张，随机屋子）
    var noteRooms = shuffle(rooms.slice()).concat(shuffle(rooms.slice()));
    var noteIds = ['n1', 'n2', 'n3'];
    for (var ni2 = 0; ni2 < noteIds.length; ni2++) {
      var nr = noteRooms[ni2 % noteRooms.length];
      var sp2 = freeSpot(nr, 13, 38, 24) || freeSpot(spawnRoom, 13, 38, 24);
      if (!sp2) continue;
      add({ id: noteIds[ni2], kind: 'note', x: sp2.x, y: sp2.y, w: 20, h: 16, range: 48, use: 'note:' + noteIds[ni2] });
      spots.push({ x: sp2.x, y: sp2.y, r: 18 });
    }

    // NPC：这一局出现的 3 个幸存者（由引擎的 npcPlan 决定是谁、知道哪一句）
    var npcPlan = opts.npcPlan;
    if (!npcPlan && MR.ENGINE && MR.ENGINE.makeNpcPlan) npcPlan = MR.ENGINE.makeNpcPlan();
    var planList = (npcPlan && npcPlan.list) ? npcPlan.list : [];

    // 现场多出来的那件灵异物品（回收单要找的；每局随机一样，藏在某个房间里——得自己一间间找）
    var rootDef = (npcPlan && (npcPlan.recover || npcPlan.root)) ? (npcPlan.recover || npcPlan.root) : { name: '魂瓶' };
    var rootRooms = pickRooms(1).concat(shuffle(rooms.slice()));
    var rootSpot = null;
    for (var rr2 = 0; rr2 < rootRooms.length && !rootSpot; rr2++) rootSpot = freeSpot(rootRooms[rr2], 14, 40, 28);
    if (rootSpot) {
      add({ id: 'recover', kind: 'recover', name: rootDef.name, x: rootSpot.x, y: rootSpot.y, w: 20, h: 16, range: 46, use: 'recover:' + rootDef.name });
      spots.push({ x: rootSpot.x, y: rootSpot.y, r: 20 });
    }

    // 第二只鬼（蜷着的鬼影）：按上左眼 → 死机融合 → 鬼眼四档
    if (npcPlan && npcPlan.ghostling) {
      var gr = pickRooms(1).concat(shuffle(rooms.slice()));
      var gsp = null;
      for (var gi = 0; gi < gr.length && !gsp; gi++) gsp = freeSpot(gr[gi], 16, 42, 28);
      if (gsp) {
        add({ id: 'ghostling', kind: 'ghostling', name: npcPlan.ghostling.name, x: gsp.x, y: gsp.y, w: 22, h: 18, range: 46, use: 'fuse:' + gsp.x });
        spots.push({ x: gsp.x, y: gsp.y, r: 22 });
      }
    }

    // 灵异残物（1~2 件，藏在房间里；捡到入图鉴）
    var rlist = (npcPlan && npcPlan.relics) ? npcPlan.relics : [];
    var rr3 = pickRooms(Math.max(1, rlist.length)).concat(shuffle(rooms.slice()));
    for (var rix = 0; rix < rlist.length; rix++) {
      var rel = rlist[rix];
      var rspot = null;
      for (var rj = 0; rj < rr3.length && !rspot; rj++) rspot = freeSpot(rr3[rj], 13, 40, 24);
      if (!rspot) continue;
      add({ id: 'relic_' + rix, kind: 'relic', name: rel.name, x: rspot.x, y: rspot.y, w: 18, h: 16, range: 44, use: 'relic:' + rel.name });
      spots.push({ x: rspot.x, y: rspot.y, r: 18 });
    }
    var npcRooms = pickRooms(Math.max(1, planList.length));
    for (var pi2 = 0; pi2 < planList.length; pi2++) {
      var pe = planList[pi2];
      var who = pe.who;
      var sp3 = freeSpot(npcRooms[pi2 % npcRooms.length], 22, 42, 30) || freeSpot(spawnRoom, 22, 42, 30);
      if (!sp3) continue;
      add({ id: 'npc_' + who, kind: 'npc', who: who, name: pe.name || who, x: sp3.x, y: sp3.y, w: 22, h: 22, range: 46, use: 'talk:' + who });
      spots.push({ x: sp3.x, y: sp3.y, r: 26 });
    }

    // 一进来就已经倒下的人（由引擎的 npcPlan.dead 决定是谁、倒在哪）
    var deadList = (npcPlan && npcPlan.dead) ? npcPlan.dead : [];
    var deadRooms = pickRooms(Math.max(1, deadList.length));
    for (var di2 = 0; di2 < deadList.length; di2++) {
      var de = deadList[di2];
      var spd = freeSpot(deadRooms[di2 % deadRooms.length], 20, 40, 26) || freeSpot(spawnRoom, 20, 40, 26);
      if (!spd) continue;
      add({ id: 'corpse_' + de.who, kind: 'corpse', who: de.who, name: de.name || de.who, x: spd.x, y: spd.y, w: 30, h: 18, range: 44, use: 'look:' + de.who });
      spots.push({ x: spd.x, y: spd.y, r: 24 });
    }

    // 人台（服装打版用的假人模特；13~18 具，随机散布；至少 6 具无头）——无头鬼影会藏在里面
    var mCount = rint(13, 18);
    var headFlags = [];
    for (var hf = 0; hf < mCount; hf++) headFlags.push(hf < 6 ? true : rng() < 0.45);
    shuffle(headFlags);
    var mannequins = [];
    var mi = 0;
    for (var k3 = 0; k3 < mCount; k3++) {
      var placed = false;
      for (var t3 = 0; t3 < 40 && !placed; t3++) {
        var mr = rooms[rint(0, rooms.length - 1)];
        var sp4 = freeSpot(mr, 11, 24, 30);
        if (!sp4) continue;
        var headless = headFlags[k3];
        add({ id: 'm_' + mi, kind: 'mannequin', x: sp4.x, y: sp4.y, w: 18, h: 18, head: !headless });
        mannequins.push({ x: sp4.x, y: sp4.y, headless: headless, gone: false });
        spots.push({ x: sp4.x, y: sp4.y, r: 16 });
        mi++; placed = true;
      }
    }

    // 场景装饰（按副本类型挑选专属道具池，让不同副本风格鲜明）
    var SCENE_DECOR = {
      hospital: ['bench', 'trash', 'papers', 'blood', 'puddle', 'lamp', 'glass', 'bloodtrail'],
      hotel: ['rug', 'plant', 'lamp', 'papers', 'glass', 'blood', 'sign'],
      school: ['bench', 'trash', 'papers', 'sign', 'lamp', 'poster', 'glass'],
      qizhong: ['bench', 'trash', 'papers', 'sign', 'lamp', 'poster', 'blood'],
      subway: ['bench', 'trash', 'sign', 'puddle', 'papers', 'lamp', 'tape'],
      funeral: ['bench', 'plant', 'lamp', 'papers', 'blood', 'puddle', 'bloodtrail'],
      huanggang: ['puddle', 'papers', 'blood', 'chain', 'plant', 'bloodtrail', 'lamp'],
      gujie: ['sign', 'papers', 'blood', 'chain', 'lamp', 'poster', 'bloodtrail'],
      community: ['trash', 'plant', 'puddle', 'papers', 'lamp', 'bench', 'glass'],
      mill: ['chain', 'tape', 'puddle', 'trash', 'papers', 'lamp', 'glass', 'blood'],
      mall: ['bench', 'trash', 'plant', 'cart', 'sign', 'rug', 'papers', 'lamp', 'glass']
    };
    var DECOR_KINDS = SCENE_DECOR[tplId] || ['bench', 'trash', 'plant', 'cart', 'sign', 'rug', 'papers', 'blood', 'puddle', 'lamp', 'glass', 'poster', 'chain', 'tape', 'bloodtrail'];
    var decorN = rint(30, 42);
    for (var dk = 0; dk < decorN; dk++) {
      var dr = rooms[rint(0, rooms.length - 1)];
      var dkind = DECOR_KINDS[rint(0, DECOR_KINDS.length - 1)];
      var sd5 = freeSpot(dr, 12, 26, 12);
      if (!sd5) continue;
      add({ id: 'deco_' + dk, kind: 'decor', deco: dkind, x: sd5.x, y: sd5.y, w: 20, h: 14, rot: (rng() * 2 - 1) * 0.6 });
    }

    // 把假人实体和 world.mannequins 的序号对应起来（game 会按 _mi 重排，这里给个初始值）
    var mi2 = 0;
    for (var ei = 0; ei < ents.length; ei++) if (ents[ei].kind === 'mannequin') ents[ei]._mi = mi2++;

    return {
      T: T, W: W, H: H, seed: seed,
      sceneId: tplId || 'mall',
      sceneName: (opts.scene && opts.scene.name) || '福仁商场',
      grid: grid, ents: ents, solids: solids, mannequins: mannequins,
      rooms: rooms, SPAWN: SPAWN, EXIT: EXIT,
      themeMap: themeMap, outdoorMap: outdoorMap, landmarks: landmarks, doors: doors
    };
  }

  return { T: T, W: W, H: H, build: build };
})();
