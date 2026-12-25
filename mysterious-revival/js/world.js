/* 神秘复苏 · 福仁商场（程序生成版）—— 每次出勤都是新的厂区布局、新的幸存者；鬼由引擎随机 */
window.MR = window.MR || {};

MR.WORLD = (function () {
  'use strict';

  var T = 32;            // 格子像素
  var W = 84, H = 48;    // 84*32 = 2688, 48*32 = 1536（大尺度地图，面积较旧版扩大 75%）

  // 可挖成房间的区域（格子坐标，外面留 2 格墙）
  var PX0 = 2, PY0 = 2, PX1 = W - 3, PY1 = H - 3;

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
    var isTpl = ['mall', 'hospital', 'mill', 'school', 'community', 'subway', 'hotel', 'funeral', 'qizhong', 'huanggang', 'gujie', 'mountain'].indexOf(tplId) >= 0;
    var grid = [];
    var outdoorMap = [];
    var surfaceMap = [];
    for (var gy = 0; gy < H; gy++) { grid.push(new Array(W).fill(0)); outdoorMap.push(new Array(W).fill(0)); surfaceMap.push(new Array(W).fill('')); }
    var leaves = [], doors = [], landmarks = [], houses = [];
    var openBorder = false;
    var terrainMode = 'flat';
    var millInfo = null;
    function setSurf(x0, y0, x1, y1, kind) {
      for (var yy = y0; yy <= y1; yy++) for (var xx = x0; xx <= x1; xx++) if (xx >= 0 && yy >= 0 && xx < W && yy < H) surfaceMap[yy][xx] = kind;
    }
    function addHouse(x0, y0, x1, y1, roofStyle, opt) {
      var h = { x0: x0, y0: y0, x1: x1, y1: y1, roofStyle: roofStyle || 'gable_tile', stories: 1 };
      if (opt) for (var hk in opt) h[hk] = opt[hk];
      houses.push(h);
      return h;
    }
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
        // 大昌福仁商场（84×48）：挑高星翼中庭 + 四向宽阔商业长廊 + 退界玻璃橱窗专柜 + 独立后勤配电翼
        carveR(24, 13, 59, 32);                                              // 环绕中庭的宽阔商业连廊
        carveR(37, 32, 46, 45);                                              // 南门旋转门大入口大厅
        carveR(36, 4, 47, 13);                                               // 北翼扶梯厅
        carveR(4, 20, 24, 25); carveR(59, 20, 80, 25);                       // 东西商业长廊
        carveR(16, 12, 23, 20); carveR(60, 25, 67, 34);                      // 错落侧翼采光连廊（打破死板对称）
        tplRoom(29, 16, 54, 29, 'hall');                                     // 中央挑高中庭广场
        addLandmark('plaza', 41.5, 22.5, { w: 5.6, h: 3.6 });
        addLandmark('mallAtrium2F', 41.5, 22.5, { x0: 25, y0: 13, x1: 58, y1: 31 });
        addLandmark('streetlamp', 31.5, 17.5); addLandmark('streetlamp', 51.5, 27.5);
        tplRoom(14, 4, 34, 11, 'jewel'); tplDoorH(12, 28); tplDoorV(35, 7);
        tplRoom(49, 4, 70, 11, 'electronics'); tplDoorH(12, 54); tplDoorV(48, 7);
        tplRoom(4, 4, 14, 18, 'shelf'); tplDoorH(19, 9); tplDoorV(15, 14);
        tplRoom(72, 4, 80, 18, 'shelf'); tplDoorH(19, 75); tplDoorV(71, 8);
        tplRoom(4, 27, 22, 43, 'fitting'); tplDoorH(26, 12); tplDoorV(23, 30);
        tplRoom(25, 34, 35, 44, 'security'); tplDoorH(33, 30); tplDoorV(36, 39);
        tplRoom(48, 34, 62, 44, 'warehouse'); tplDoorH(33, 53); tplDoorV(47, 39);
        tplRoom(64, 27, 80, 44, 'power'); tplDoorH(26, 72); tplDoorV(63, 39);
        leaves[0].name = '中央挑高中庭广场'; leaves[1].name = '黄金珠宝旗舰店'; leaves[2].name = '大型家电数码城';
        leaves[3].name = '西翼鞋包精品区'; leaves[4].name = '东翼生活超市'; leaves[5].name = '品牌服装试衣区';
        leaves[6].name = '保安监控指挥中心'; leaves[7].name = '后勤冷链货梯间'; leaves[8].name = '配电与中央空调机房';
      } else if (tplId === 'mill') {
        openBorder = true;
        // 旧纺织厂（84×48）：锯齿屋顶主纺纱大车间 + 露天货车装卸院坪 + 独立门房/澡堂/调度办公楼 + 东翼印染锅炉车间
        carveOut(24, 32, 60, 45); setSurf(24, 32, 60, 45, 'asphalt');        // 南侧宽阔露天水泥装卸院坪
        carveR(4, 28, 79, 31);                                               // 横贯南北厂区的物流主干道
        carveOut(52, 28, 60, 31);                                            // 东侧露天通道口
        tplRoom(4, 4, 51, 26, 'loom');                                       // 一号巨型锯齿顶纺纱大车间
        carveR(14, 27, 17, 27); carveR(38, 27, 42, 27); tplDoorH(27, 27);    // 双卷帘货门 + 车间中门
        addHouse(3, 3, 52, 27, 'sawtooth', { ridgeAxis: 'x', name: '一号纺纱主厂房' });
        tplRoom(54, 4, 79, 14, 'warehouse'); tplDoorV(53, 9);
        tplRoom(54, 16, 79, 26, 'power'); tplDoorV(53, 21); tplDoorH(15, 67); tplDoorH(27, 67);
        addHouse(53, 3, 80, 27, 'sawtooth', { ridgeAxis: 'x', name: '东翼印染锅炉房' });
        tplRoom(4, 33, 14, 44, 'locker'); tplDoorH(32, 9);
        tplRoom(16, 33, 22, 44, 'office'); tplDoorH(32, 19); tplDoorV(15, 38); tplDoorV(23, 38);
        addHouse(3, 32, 23, 45, 'flat_parapet', { name: '西翼办公与澡堂楼' });
        tplRoom(28, 34, 56, 43, 'hall', true);                               // 厂区露天装卸坪
        addLandmark('streetlamp', 27.0, 35.0); addLandmark('streetlamp', 57.0, 35.0);
        addLandmark('streetlamp', 36.0, 42.0); addLandmark('tree', 26.0, 42.0); addLandmark('tree', 58.0, 42.0);
        tplRoom(62, 33, 71, 44, 'warehouse'); tplDoorH(32, 66); tplDoorV(61, 38);
        tplRoom(73, 33, 80, 44, 'security'); tplDoorH(32, 76); tplDoorV(72, 38);
        addHouse(61, 32, 81, 45, 'gable_tile', { ridgeAxis: 'x', name: '东门保卫与原料库' });
        leaves[0].name = '一号巨型纺纱大车间'; leaves[1].name = '成品坯布大仓库'; leaves[2].name = '印染锅炉配电房';
        leaves[3].name = '工人更衣澡堂'; leaves[4].name = '厂长调度办公室'; leaves[5].name = '厂区露天装卸坪';
        leaves[6].name = '棉纱原料后仓'; leaves[7].name = '厂区保卫门房';
      } else if (tplId === 'hospital') {
        // 康宁医院（84×48）：南侧露天急诊落客院落 + 「工」字主住院楼 + 东西病房纵翼 + 北翼隔离手术/太平间
        carveOut(48, 28, 61, 44);                                            // 东南露天急救车停靠院落
        carveOut(36, 41, 47, 45);                                            // 南门露天急诊落客檐廊
        carveR(4, 22, 79, 25);                                               // 东西向主住院长廊
        carveR(37, 13, 46, 41);                                              // 急诊大厅至北翼手术廊中轴
        carveR(18, 5, 20, 42);                                               // 西住院翼纵廊
        carveR(63, 5, 65, 42);                                               // 东住院翼纵廊
        carveR(47, 34, 47, 38); tplDoorV(62, 34);
        addLandmark('streetlamp', 51.0, 31.0); addLandmark('streetlamp', 58.0, 40.0);
        addLandmark('tree', 58.0, 31.0); addLandmark('tree', 50.0, 41.0);
        tplRoom(32, 19, 51, 26, 'hall');                                     // 中央护士分诊大厅
        tplRoom(4, 5, 16, 20, 'fitting'); tplDoorV(17, 12); tplDoorH(21, 10);
        tplRoom(4, 27, 16, 43, 'fitting'); tplDoorV(17, 35); tplDoorH(26, 10);
        tplRoom(67, 5, 79, 20, 'fitting'); tplDoorV(66, 12); tplDoorH(21, 73);
        tplRoom(67, 27, 79, 43, 'warehouse'); tplDoorV(66, 35); tplDoorH(26, 73);
        tplRoom(22, 4, 40, 12, 'electronics'); tplDoorH(13, 38); tplDoorV(21, 8);
        addLandmark('opLamp', 28.0, 8.0); addLandmark('opLamp', 35.0, 8.0);
        tplRoom(43, 4, 61, 12, 'power'); tplDoorH(13, 44); tplDoorV(62, 8);
        tplRoom(22, 27, 35, 42, 'security'); tplDoorH(26, 28); tplDoorV(36, 34); tplDoorV(21, 34);
        addHouse(3, 4, 36, 43, 'flat_parapet', { stories: 3, name: '西翼住院大楼' });
        addHouse(66, 4, 80, 44, 'flat_parapet', { stories: 3, name: '东翼住院与药房楼' });
        addHouse(21, 3, 62, 26, 'flat_parapet', { stories: 4, name: '门诊手术主楼' });
        leaves[0].name = '中央护士分诊大厅'; leaves[1].name = '西一重症住院病区'; leaves[2].name = '西二急诊观察区';
        leaves[3].name = '东一隔离住院病区'; leaves[4].name = '中心药房与血库'; leaves[5].name = '一号无影手术室';
        leaves[6].name = '地下太平间冷库'; leaves[7].name = '急诊挂号与值班大厅';
      } else if (tplId === 'school') {
        openBorder = true;
        // 大昌中学（84×48）：西半区开放铁丝网露天田径操场（红土跑道+绿草内场）+ 西南独栋门房 + 东侧 3 层教学主楼
        carveOut(3, 3, 46, 45); setSurf(3, 3, 46, 45, 'sidewalk');
        setSurf(6, 5, 43, 34, 'track');
        setSurf(11, 9, 38, 30, 'grass');                                     // 操场中心草坪内场
        carveR(47, 4, 50, 44);                                               // 东侧教学楼单面通透风雨连廊
        carveR(46, 10, 46, 12); carveR(46, 24, 46, 27); carveR(46, 38, 46, 42); // 三处风雨连廊入口
        // 西南角独栋门卫传达室（打破操场空荡感，有屋顶和窗户！）
        for (var sy0 = 36; sy0 <= 44; sy0++) for (var sx0 = 4; sx0 <= 15; sx0++) {
          if (sy0 === 36 || sy0 === 44 || sx0 === 4 || sx0 === 15) { grid[sy0][sx0] = 0; outdoorMap[sy0][sx0] = 0; }
          else { grid[sy0][sx0] = 1; outdoorMap[sy0][sx0] = 0; }
        }
        tplDoorV(15, 39);
        addHouse(4, 36, 15, 44, 'flat_parapet', { name: '校门值班门房' });
        tplRoom(8, 6, 42, 33, 'hall', true);                                 // 露天田径大操场
        addLandmark('flagpole', 25.0, 20.0);
        addLandmark('hoop', 15.0, 20.0); addLandmark('hoop', 35.0, 20.0);
        addLandmark('tree', 7.0, 8.0); addLandmark('tree', 41.0, 8.0);
        addLandmark('tree', 7.0, 31.0); addLandmark('tree', 41.0, 33.0);
        addLandmark('streetlamp', 20.0, 40.0); addLandmark('streetlamp', 36.0, 40.0); addLandmark('streetlamp', 44.5, 20.0);
        tplRoom(52, 4, 80, 11, 'fitting'); tplDoorV(51, 7); addLandmark('blackboard', 66.0, 4.3);
        tplRoom(52, 13, 80, 20, 'fitting'); tplDoorV(51, 16); addLandmark('blackboard', 66.0, 13.3);
        tplRoom(52, 22, 80, 29, 'electronics'); tplDoorV(51, 25); addLandmark('blackboard', 66.0, 22.3);
        tplRoom(52, 31, 80, 38, 'fitting'); tplDoorV(51, 34); addLandmark('blackboard', 66.0, 31.3);
        tplRoom(52, 40, 66, 45, 'security'); tplDoorV(51, 42);
        tplRoom(68, 40, 80, 45, 'warehouse'); tplDoorH(39, 74); tplDoorV(67, 42);
        leaves.push({ x0: 5, y0: 37, x1: 14, y1: 43, theme: 'office', name: '校门传达值班室', outdoor: false });
        addHouse(51, 3, 81, 46, 'gable_tile', { ridgeAxis: 'z', stories: 3, name: '东翼三层主教学大楼' });
        leaves[0].name = '露天田径大操场'; leaves[1].name = '高一(1)班教室'; leaves[2].name = '高一(2)班教室';
        leaves[3].name = '理化阶梯实验室'; leaves[4].name = '高二合班大教室'; leaves[5].name = '教务与年级办公室'; leaves[6].name = '体育器材与广播室';
      } else if (tplId === 'qizhong') {
        // 大昌七中（84×48）：原著经典封闭式「回」字形青瓦天井老教学楼 —— 中央阴雾露天天井 + 四面回廊 + 四翼老式瓦顶教学楼
        carveOut(25, 16, 58, 31);                                            // 中央下沉露天阴雾天井
        carveR(20, 12, 63, 14); carveR(20, 33, 63, 35);                      // 南北封闭回廊
        carveR(20, 12, 22, 35); carveR(61, 12, 63, 35);                      // 东西封闭回廊
        carveR(40, 15, 43, 15); carveR(40, 32, 43, 32);                      // 南北通向天井的拱门
        carveR(23, 22, 24, 25); carveR(59, 22, 60, 25);                      // 东西通向天井的拱门
        carveR(39, 36, 44, 45);                                              // 南大门穿堂门洞
        tplRoom(27, 18, 56, 29, 'hall', true);                               // 回字露天天井中庭
        addLandmark('flagpole', 41.5, 23.5);
        addLandmark('tree', 29.0, 19.5); addLandmark('tree', 54.0, 19.5);
        addLandmark('tree', 29.0, 27.5); addLandmark('tree', 54.0, 27.5);
        addLandmark('streetlamp', 35.0, 23.5); addLandmark('streetlamp', 48.0, 23.5);
        tplRoom(4, 4, 28, 10, 'fitting'); tplDoorH(11, 22); addLandmark('blackboard', 16.0, 4.3);
        tplRoom(30, 4, 53, 10, 'fitting'); tplDoorH(11, 41); addLandmark('blackboard', 41.5, 4.3);
        tplRoom(55, 4, 79, 10, 'electronics'); tplDoorH(11, 60); addLandmark('blackboard', 67.0, 4.3);
        tplRoom(4, 12, 18, 35, 'warehouse'); tplDoorV(19, 18); tplDoorV(19, 29);
        tplRoom(65, 12, 79, 35, 'jewel'); tplDoorV(64, 18); tplDoorV(64, 29);
        tplRoom(4, 37, 37, 44, 'security'); tplDoorH(36, 26); tplDoorV(38, 40);
        tplRoom(46, 37, 79, 44, 'office'); tplDoorH(36, 56); tplDoorV(45, 40);
        addHouse(3, 3, 80, 14, 'gable_tile', { ridgeAxis: 'x', stories: 2, name: '北翼高三教学楼' });
        addHouse(3, 33, 38, 45, 'gable_tile', { ridgeAxis: 'x', stories: 2, name: '南西翼政教楼' });
        addHouse(45, 33, 80, 45, 'gable_tile', { ridgeAxis: 'x', stories: 2, name: '南东翼办公楼' });
        addHouse(3, 12, 22, 35, 'gable_tile', { ridgeAxis: 'z', stories: 2, name: '西翼旧图书馆' });
        addHouse(61, 12, 80, 35, 'gable_tile', { ridgeAxis: 'z', stories: 2, name: '东翼自习楼' });
        leaves[0].name = '回字露天天井中庭'; leaves[1].name = '高三(7)班教室'; leaves[2].name = '高三(8)班教室';
        leaves[3].name = '校园广播播音室'; leaves[4].name = '西翼旧书图书馆'; leaves[5].name = '东翼晚自习大楼';
        leaves[6].name = '政教处与宿管室'; leaves[7].name = '高三教师办公室';
      } else if (tplId === 'community') {
        openBorder = true;
        // 大昌老城区 · 城市街景（84×48）：开放式城市十字柏油大道 + 斑马线 + 人行道 + 停放汽车/红绿灯/公交亭 + 4 栋 4~6 层高耸城市商住楼
        carveOut(2, 19, 81, 29);                                             // 11 格宽东西向城市主干道与两侧人行道
        carveOut(36, 2, 47, 45);                                             // 12 格宽南北向城市中轴大道
        carveOut(2, 2, 81, 4);                                               // 北侧城市背街巷道
        setSurf(2, 19, 81, 29, 'sidewalk'); setSurf(36, 2, 47, 45, 'sidewalk'); setSurf(2, 2, 81, 4, 'sidewalk');
        setSurf(2, 21, 81, 27, 'asphalt'); setSurf(38, 2, 45, 45, 'asphalt');
        // 十字路口四向斑马线
        setSurf(38, 19, 45, 20, 'crosswalk'); setSurf(38, 28, 45, 29, 'crosswalk');
        setSurf(36, 21, 37, 27, 'crosswalk'); setSurf(46, 21, 47, 27, 'crosswalk');
        tplRoom(14, 21, 34, 27, 'hall', true);                               // 城市十字大道与西街口
        // 城市路灯 / 红绿灯 / 公交站亭 / 停放轿车 / 行道树
        addLandmark('trafficlight', 36.6, 19.6); addLandmark('trafficlight', 46.4, 28.4, { rot: Math.PI });
        addLandmark('busstop', 24.0, 19.5); addLandmark('busstop', 58.0, 28.5, { rot: Math.PI });
        addLandmark('car', 14.0, 22.3, { rot: 0, col: 0x3a4854 });
        addLandmark('car', 62.0, 25.8, { rot: Math.PI, col: 0x5c2c28 });
        addLandmark('car', 44.2, 11.0, { rot: Math.PI / 2, col: 0x484e4a });
        addLandmark('car', 39.2, 36.5, { rot: -Math.PI / 2, col: 0x2e3640 });
        addLandmark('streetlamp', 18.0, 19.4); addLandmark('streetlamp', 64.0, 19.4);
        addLandmark('streetlamp', 36.4, 11.0); addLandmark('streetlamp', 46.6, 36.0);
        addLandmark('tree', 8.0, 19.6); addLandmark('tree', 31.0, 19.6);
        addLandmark('tree', 53.0, 28.4); addLandmark('tree', 74.0, 28.4);
        // 西北商住高楼（5 层）：24小时便利店 + 1号楼西单元大厅
        tplRoom(5, 6, 19, 17, 'shelf'); tplDoorH(18, 11);
        tplRoom(21, 6, 34, 17, 'fitting'); tplDoorH(18, 27); tplDoorV(20, 11); tplDoorV(35, 11);
        addHouse(4, 5, 35, 18, 'flat_parapet', { stories: 5, name: '西北商住高楼' });
        // 东北商住高楼（6 层）：1号楼东单元大厅 + 城西老式网吧
        tplRoom(49, 6, 62, 17, 'fitting'); tplDoorH(18, 55); tplDoorV(48, 11);
        tplRoom(64, 6, 78, 17, 'electronics'); tplDoorH(18, 70); tplDoorV(63, 11);
        addHouse(48, 5, 79, 18, 'flat_parapet', { stories: 6, name: '东北高层公寓' });
        // 西南临街楼（4 层）：社区诊所 + 物业值班室
        tplRoom(5, 31, 20, 43, 'fitting'); tplDoorH(30, 12);
        tplRoom(22, 31, 34, 43, 'security'); tplDoorH(30, 28); tplDoorV(21, 37); tplDoorV(35, 37);
        addHouse(4, 30, 35, 44, 'flat_parapet', { stories: 4, name: '西南临街居民楼' });
        // 东南临街楼（5 层）：老街五金仓库 + 街区高压配电房
        tplRoom(49, 31, 62, 43, 'warehouse'); tplDoorH(30, 55); tplDoorV(48, 37);
        tplRoom(64, 31, 78, 43, 'power'); tplDoorH(30, 71); tplDoorV(63, 37);
        addHouse(48, 30, 79, 44, 'flat_parapet', { stories: 5, name: '东南商住楼' });
        leaves[0].name = '大昌老城十字大道'; leaves[1].name = '24小时便利店'; leaves[2].name = '1号楼西单元门厅';
        leaves[3].name = '1号楼东单元门厅'; leaves[4].name = '城西老式网吧'; leaves[5].name = '老街社区诊所';
        leaves[6].name = '街区物业值班室'; leaves[7].name = '老街五金后仓'; leaves[8].name = '街区高压配电房';
      } else if (tplId === 'huanggang') {
        openBorder = true;
        terrainMode = 'village';
        // 黄岗村（84×48）：开放山谷野草荒村（彻底拆掉外围方盒墙！）—— 蜿蜒黄土村道 + 青石晒谷场 + 草垛树林 + 7 栋独立青瓦泥砖老宅
        carveOut(2, 2, 81, 45);
        setSurf(2, 2, 81, 45, 'grass');                                      // 整片村野默认野草荒地
        setSurf(37, 29, 46, 45, 'dirt');                                     // 南村口进村黄土主道
        setSurf(20, 17, 58, 22, 'dirt');                                     // 村中横贯土路
        setSurf(20, 17, 25, 34, 'dirt'); setSurf(53, 17, 58, 34, 'dirt');    // 村东西土巷
        setSurf(28, 21, 52, 31, 'courtyard');                                // 古井青石晒谷场
        function villageHouse(x0, y0, x1, y1, theme, doorSide, name, roofStyle) {
          for (var vy = y0 - 1; vy <= y1 + 1; vy++) for (var vx = x0 - 1; vx <= x1 + 1; vx++) {
            if (vy === y0 - 1 || vy === y1 + 1 || vx === x0 - 1 || vx === x1 + 1) { grid[vy][vx] = 0; outdoorMap[vy][vx] = 0; }
            else { grid[vy][vx] = 1; outdoorMap[vy][vx] = 0; }
          }
          var midX = (x0 + x1) >> 1, midY = (y0 + y1) >> 1;
          if (doorSide === 'S') tplDoorH(y1 + 1, midX);
          else if (doorSide === 'N') tplDoorH(y0 - 1, midX);
          else if (doorSide === 'E') tplDoorV(x1 + 1, midY);
          else if (doorSide === 'W') tplDoorV(x0 - 1, midY);
          addHouse(x0 - 1, y0 - 1, x1 + 1, y1 + 1, roofStyle || 'gable_tile', { stories: 1, ridgeAxis: (x1 - x0) >= (y1 - y0) ? 'x' : 'z', name: name });
          leaves.push({ x0: x0, y0: y0, x1: x1, y1: y1, theme: theme, name: name, outdoor: false });
        }
        leaves.push({ x0: 27, y0: 19, x1: 53, y1: 31, theme: 'hall', name: '黄岗村古井晒谷场', outdoor: true });
        addLandmark('well', 40.5, 25.0);
        addLandmark('arch', 41.5, 41.5, { text: '黄 岗 村' });
        addLandmark('haystack', 29.0, 29.5); addLandmark('haystack', 50.5, 29.5); addLandmark('haystack', 22.0, 33.5);
        addLandmark('tree', 25.0, 17.0); addLandmark('tree', 55.0, 17.0);
        addLandmark('tree', 24.0, 32.0); addLandmark('tree', 51.0, 33.0);
        addLandmark('tree', 21.0, 26.0); addLandmark('tree', 57.0, 23.0);
        addLandmark('tree', 32.0, 39.0); addLandmark('tree', 50.0, 39.0);
        addLandmark('streetlamp', 36.0, 38.0); addLandmark('streetlamp', 46.5, 38.0);
        // 7 栋错落独栋北方农村老宅（每栋都有完整四面外墙、木门、木格窗与坡面瓦顶！）
        villageHouse(26, 3, 55, 13, 'jewel', 'S', '黄岗村百年老祠堂', 'hip_tile');
        villageHouse(4, 5, 18, 16, 'fitting', 'E', '村长泥砖大宅', 'gable_tile');
        villageHouse(61, 4, 78, 14, 'warehouse', 'S', '停棺阴冷堂屋', 'gable_tile');
        villageHouse(5, 21, 18, 30, 'electronics', 'E', '荒废老灶房', 'gable_tile');
        villageHouse(60, 19, 77, 29, 'shelf', 'W', '村东破败牛棚', 'gable_tile');
        villageHouse(7, 35, 26, 43, 'warehouse', 'N', '村西石磨坊', 'gable_tile');
        villageHouse(55, 34, 76, 43, 'fitting', 'N', '村尾旧粮仓', 'gable_tile');
        // 曲折村巷泥土院墙
        for (var mw1 = 14; mw1 <= 18; mw1++) { grid[mw1][22] = 0; outdoorMap[mw1][22] = 0; }
        for (var mw2 = 30; mw2 <= 32; mw2++) { grid[mw2][56] = 0; outdoorMap[mw2][56] = 0; }
      } else if (tplId === 'gujie') {
        openBorder = true;
        // 鬼街（84×48）：开放尽头青石红灯古长街 + 4 座朱红牌坊 + 2 层雕花飞檐古铺 + 凌空红灯笼串 + 阴暗纸人后巷
        carveOut(2, 18, 81, 29); setSurf(2, 18, 81, 29, 'stone_path');       // 12 格宽露天青石主长街
        carveOut(37, 30, 46, 45); setSurf(37, 30, 46, 45, 'stone_path');     // 南街口入街大道
        carveOut(37, 2, 46, 17); setSurf(37, 2, 46, 17, 'stone_path');       // 北巷通幽处
        carveOut(19, 3, 21, 17); setSurf(19, 3, 21, 17, 'stone_path');       // 西北狭暗纸人侧巷
        carveOut(62, 30, 64, 44); setSurf(62, 30, 64, 44, 'stone_path');     // 东南阴冷后巷
        tplRoom(14, 19, 69, 28, 'hall', true);                               // 阴雾鬼街青石长街
        addLandmark('arch', 41.5, 30.0, { text: '鬼 街' });
        addLandmark('arch', 21.0, 23.5, { text: '当 铺 坊', rot: Math.PI / 2 });
        addLandmark('arch', 61.5, 23.5, { text: '寿 衣 巷', rot: Math.PI / 2 });
        addLandmark('arch', 41.5, 17.0, { text: '阴 司 街' });
        addLandmark('lantern_wire', 28.0, 23.5, { span: 12 });
        addLandmark('lantern_wire', 54.0, 23.5, { span: 12 });
        addLandmark('lantern_wire', 41.5, 37.0, { span: 10, rot: Math.PI / 2 });
        addLandmark('streetlamp', 31.0, 20.0); addLandmark('streetlamp', 52.0, 27.0);
        tplRoom(3, 3, 17, 16, 'jewel'); tplDoorH(17, 9); tplDoorV(18, 9);
        addHouse(2, 2, 18, 17, 'hip_tile', { stories: 2, ridgeAxis: 'x', eavesCol: 0x3b1210, name: '朱红老当铺' });
        tplRoom(23, 4, 35, 16, 'shelf'); tplDoorH(17, 28); tplDoorV(22, 10);
        addHouse(22, 3, 36, 17, 'gable_tile', { stories: 2, ridgeAxis: 'x', eavesCol: 0x341010, name: '寿衣扎纸铺' });
        tplRoom(48, 3, 63, 16, 'warehouse'); tplDoorH(17, 54);
        addHouse(47, 2, 64, 17, 'hip_tile', { stories: 2, ridgeAxis: 'x', eavesCol: 0x261214, name: '黑木棺材老铺' });
        tplRoom(65, 5, 80, 16, 'fitting'); tplDoorH(17, 71);
        addHouse(64, 4, 81, 17, 'gable_tile', { stories: 2, ridgeAxis: 'x', eavesCol: 0x341010, name: '古玩冥器阁' });
        tplRoom(3, 31, 20, 44, 'shelf'); tplDoorH(30, 10);
        addHouse(2, 30, 21, 45, 'gable_tile', { stories: 2, ridgeAxis: 'x', eavesCol: 0x341010, name: '西街旧货杂铺' });
        tplRoom(22, 31, 35, 43, 'fitting'); tplDoorH(30, 28);
        addHouse(21, 30, 36, 44, 'hip_tile', { stories: 2, ridgeAxis: 'x', eavesCol: 0x3b1210, name: '阴山老茶寮' });
        tplRoom(48, 31, 60, 44, 'warehouse'); tplDoorH(30, 53); tplDoorV(61, 37);
        addHouse(47, 30, 61, 45, 'gable_tile', { stories: 2, ridgeAxis: 'x', eavesCol: 0x2c1012, name: '百年药材老馆' });
        tplRoom(66, 31, 80, 44, 'electronics'); tplDoorH(30, 72); tplDoorV(65, 37);
        addHouse(65, 30, 81, 45, 'hip_tile', { stories: 2, ridgeAxis: 'x', eavesCol: 0x3b1210, name: '街尾纸人暗库' });
        leaves[0].name = '阴雾鬼街青石长街'; leaves[1].name = '朱红老当铺'; leaves[2].name = '寿衣扎纸铺';
        leaves[3].name = '黑木棺材老铺'; leaves[4].name = '古玩冥器阁'; leaves[5].name = '西街旧货杂铺';
        leaves[6].name = '阴山老茶寮'; leaves[7].name = '百年药材老馆'; leaves[8].name = '街尾纸人暗库';
      } else if (tplId === 'mountain') {
        openBorder = true;
        terrainMode = 'mountain';
        // 阴雾荒山 · 古庙乱葬岗（84×48）：真正无围墙的 3D 起伏大山！蜿蜒青石山道 + 苍茫密林 + 乱葬岗孤坟巨石 + 山顶破败山神庙 + 猎户木屋
        carveOut(2, 2, 81, 45);
        setSurf(2, 2, 81, 45, 'grass');                                      // 漫山野草枯坡
        // 蜿蜒 S 型青石登山古道（从南山门一路盘旋爬向北侧山顶山神庙）
        for (var my = 12; my <= 45; my++) {
          var cxp = Math.round(41 + Math.sin((my - 12) * 0.16) * 8);
          setSurf(cxp - 2, my, cxp + 2, my, 'stone_path');
        }
        // 东西两条林间支路通向猎户木屋与荒山古祠
        setSurf(15, 22, 46, 25, 'dirt');
        setSurf(42, 18, 67, 21, 'dirt');
        setSurf(20, 36, 43, 38, 'dirt');
        // 山谷暗溪
        for (var wy0 = 26; wy0 <= 44; wy0++) {
          var wx0 = Math.round(62 + Math.sin(wy0 * 0.22) * 4);
          setSurf(wx0 - 1, wy0, wx0 + 1, wy0, 'water');
        }
        function mountainHut(x0, y0, x1, y1, theme, doorSide, name, roofStyle) {
          for (var vy = y0 - 1; vy <= y1 + 1; vy++) for (var vx = x0 - 1; vx <= x1 + 1; vx++) {
            if (vy === y0 - 1 || vy === y1 + 1 || vx === x0 - 1 || vx === x1 + 1) { grid[vy][vx] = 0; outdoorMap[vy][vx] = 0; }
            else { grid[vy][vx] = 1; outdoorMap[vy][vx] = 0; }
          }
          var midX = (x0 + x1) >> 1, midY = (y0 + y1) >> 1;
          if (doorSide === 'S') tplDoorH(y1 + 1, midX);
          else if (doorSide === 'N') tplDoorH(y0 - 1, midX);
          else if (doorSide === 'E') tplDoorV(x1 + 1, midY);
          else if (doorSide === 'W') tplDoorV(x0 - 1, midY);
          addHouse(x0 - 1, y0 - 1, x1 + 1, y1 + 1, roofStyle || 'gable_tile', { stories: 1, ridgeAxis: (x1 - x0) >= (y1 - y0) ? 'x' : 'z', name: name });
          leaves.push({ x0: x0, y0: y0, x1: x1, y1: y1, theme: theme, name: name, outdoor: false });
        }
        // 露天荒山区域注册为可刷新点位（保持开阔不塞货架）
        leaves.push({ x0: 26, y0: 20, x1: 56, y1: 35, theme: 'hall', name: '阴雾青石山道', outdoor: true });
        leaves.push({ x0: 50, y0: 26, x1: 76, y1: 42, theme: 'hall', name: '东坡乱葬岗', outdoor: true });
        // 4 座散落山间的建筑（占比不到全图 18%，82% 都是真正的开放山林荒野！）
        mountainHut(30, 3, 52, 11, 'jewel', 'S', '山顶破败山神庙', 'hip_tile');
        addLandmark('altar', 41.0, 6.2);
        mountainHut(6, 17, 17, 27, 'fitting', 'E', '西林猎户木屋', 'gable_tile');
        mountainHut(64, 10, 77, 19, 'warehouse', 'W', '荒山无名古祠', 'hip_tile');
        mountainHut(8, 33, 21, 41, 'office', 'E', '山脚护林旧屋', 'gable_tile');
        // 山门牌坊 + 漫山苍松枯树 + 乱葬岗孤坟石碑 + 苔藓巨石堆
        addLandmark('arch', 41.5, 42.5, { text: '阴 雾 岭' });
        addLandmark('streetlamp', 37.5, 40.5); addLandmark('streetlamp', 45.5, 40.5);
        addLandmark('streetlamp', 36.0, 14.0); addLandmark('streetlamp', 46.0, 14.0);
        var mTrees = [
          [10, 7], [18, 9], [23, 6], [58, 6], [70, 5], [78, 8],
          [22, 15], [27, 18], [55, 15], [60, 22], [75, 25], [8, 12],
          [12, 29], [25, 29], [31, 33], [52, 31], [59, 36], [72, 34],
          [78, 41], [16, 44], [28, 42], [54, 43], [67, 41], [5, 24]
        ];
        for (var mti = 0; mti < mTrees.length; mti++) addLandmark('tree', mTrees[mti][0], mTrees[mti][1]);
        var mBoulders = [
          [20, 13], [56, 11], [29, 25], [50, 23], [66, 29], [33, 38], [55, 39], [14, 31], [74, 22]
        ];
        for (var mbi = 0; mbi < mBoulders.length; mbi++) addLandmark('boulder', mBoulders[mbi][0], mBoulders[mbi][1], { scale: 0.9 + (mbi % 3) * 0.35 });
        var mGraves = [
          [54, 29], [57, 31], [61, 28], [68, 33], [71, 37], [65, 38], [58, 35], [24, 35], [27, 38], [52, 19]
        ];
        for (var mgi = 0; mgi < mGraves.length; mgi++) addLandmark('grave', mGraves[mgi][0], mGraves[mgi][1], { rot: ((mgi % 5) - 2) * 0.14 });
      } else if (tplId === 'subway') {
        // 三号线地铁站（84×48）：80 格漆黑双轨隧道 + 停靠幽灵地铁列车 + 岛式长站台 + 3 座扶梯换乘井 + 闸机大厅 + 南翼站务设备间
        tplRoom(2, 3, 81, 10, 'loom');                                       // 80 格地下铁轨隧道
        addLandmark('tracks', 41.5, 6.5, { len: 76 });
        addLandmark('train', 32.0, 6.5, { len: 26 });
        carveR(2, 11, 81, 13);                                               // 站台安全线敞开边沿
        tplRoom(2, 14, 81, 21, 'fitting');                                   // 地下岛式候车站台
        carveR(10, 22, 16, 24); carveR(38, 22, 45, 24); carveR(66, 22, 72, 24); // 三座扶梯楼梯换乘井
        tplRoom(6, 25, 77, 32, 'hall');                                      // 地下检票闸机大厅
        carveR(4, 33, 79, 34);                                               // 站务通廊
        carveR(38, 33, 45, 45);                                              // 进站主出口通道
        tplRoom(4, 36, 21, 44, 'security'); tplDoorH(35, 12);
        tplRoom(23, 36, 36, 44, 'warehouse'); tplDoorH(35, 29);
        tplRoom(47, 36, 61, 44, 'electronics'); tplDoorH(35, 54);
        tplRoom(63, 36, 79, 44, 'power'); tplDoorH(35, 71);
        leaves[0].name = '三号线地下铁轨隧道'; leaves[1].name = '地下岛式候车站台'; leaves[2].name = '地下检票闸机大厅';
        leaves[3].name = '地铁安检监控室'; leaves[4].name = '失物招领寄存库'; leaves[5].name = '行车信号调度室'; leaves[6].name = '牵引高压变电房';
      } else if (tplId === 'hotel') {
        // 凯撒大酒店（84×48）：压抑的「丁」字形错折红毯长廊 + 绝无外环逃生道的封闭灵异套房群 + 退界玄关门厅 + 前厅大堂
        carveR(4, 19, 79, 23);                                               // 76 格深邃暗红地毯主长廊
        carveR(38, 24, 45, 30);                                              // 大堂电梯厅纵廊
        carveR(37, 42, 46, 45);                                              // 南门旋转门前厅通道
        tplRoom(24, 31, 59, 41, 'hall');                                     // 凯撒大酒店前厅大堂
        carveR(38, 41, 45, 42);
        tplRoom(4, 4, 17, 17, 'shelf'); tplDoorH(18, 10);
        tplRoom(19, 4, 32, 17, 'shelf'); tplDoorH(18, 25); tplDoorV(18, 10);
        tplRoom(34, 4, 49, 17, 'jewel'); tplDoorH(18, 41);
        tplRoom(51, 4, 64, 17, 'shelf'); tplDoorH(18, 57);
        tplRoom(66, 4, 79, 17, 'shelf'); tplDoorH(18, 72); tplDoorV(65, 10);
        tplRoom(4, 25, 22, 43, 'fitting'); tplDoorH(24, 12); tplDoorV(23, 35);
        tplRoom(61, 25, 79, 43, 'security'); tplDoorH(24, 70); tplDoorV(60, 35);
        leaves[0].name = '凯撒大酒店前厅大堂'; leaves[1].name = '301 豪华客房'; leaves[2].name = '302 暗红客房';
        leaves[3].name = '404 灵异禁闭房'; leaves[4].name = '306 客房'; leaves[5].name = '308 总统套房';
        leaves[6].name = '西翼布草洗衣房'; leaves[7].name = '东翼总控监控室';
      } else if (tplId === 'funeral') {
        openBorder = true;
        // 阴冷殡仪馆（84×48）：南侧露天石阶礼仪前庭 + 歇山青瓦中央告别灵堂 + 东西对称停尸冷库翼 + 独立北翼锯齿顶火化炉车间
        carveOut(22, 33, 61, 45); setSurf(22, 33, 61, 45, 'stone_path');     // 南侧露天石阶礼仪前庭
        carveR(39, 30, 44, 32);                                              // 灵堂宽大仪仗门洞
        carveR(20, 4, 22, 37);                                               // 西侧停尸冷库通廊
        carveR(61, 4, 63, 37);                                               // 东侧停尸冷库通廊
        carveR(23, 11, 60, 12);                                              // 北翼火化车间后廊
        addLandmark('tree', 26.0, 36.0); addLandmark('tree', 57.0, 36.0);
        addLandmark('tree', 26.0, 42.0); addLandmark('tree', 57.0, 42.0);
        addLandmark('streetlamp', 36.0, 38.0); addLandmark('streetlamp', 47.0, 38.0);
        addLandmark('arch', 41.5, 43.0, { text: '永 安 殡 仪' });
        tplRoom(24, 14, 59, 29, 'hall');                                     // 中央告别灵堂
        addLandmark('altar', 41.5, 18.0);
        tplDoorH(13, 30); tplDoorH(13, 52); tplDoorV(23, 21); tplDoorV(60, 21);
        addHouse(23, 13, 60, 30, 'hip_tile', { ridgeAxis: 'x', eavesCol: 0x202630, name: '中央告别灵堂' });
        tplRoom(24, 3, 59, 9, 'loom'); tplDoorH(10, 41);                     // 独立北翼火化炉车间
        addHouse(23, 2, 60, 10, 'sawtooth', { ridgeAxis: 'x', name: '北翼火化炉车间' });
        tplRoom(4, 11, 18, 29, 'warehouse'); tplDoorV(19, 17); tplDoorV(19, 25);
        tplRoom(65, 11, 79, 29, 'warehouse'); tplDoorV(64, 17); tplDoorV(64, 25);
        tplRoom(4, 31, 18, 43, 'fitting'); tplDoorV(19, 34);
        tplRoom(65, 31, 79, 43, 'security'); tplDoorV(64, 34);
        addHouse(3, 10, 19, 44, 'gable_tile', { ridgeAxis: 'z', eavesCol: 0x202630, name: '西翼冰棺与整容楼' });
        addHouse(64, 10, 80, 44, 'gable_tile', { ridgeAxis: 'z', eavesCol: 0x202630, name: '东翼停尸与值班楼' });
        tplRoom(4, 3, 18, 9, 'office'); tplDoorV(19, 6);
        tplRoom(65, 3, 79, 9, 'power'); tplDoorV(64, 6);
        leaves[0].name = '中央告别灵堂'; leaves[1].name = '北翼火化炉车间'; leaves[2].name = '西翼冰棺冷库';
        leaves[3].name = '东翼无名停尸间'; leaves[4].name = '遗体整容化妆室'; leaves[5].name = '守夜值班登记室';
        leaves[6].name = '骨灰堂寄存室'; leaves[7].name = '冷库压缩机房';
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
        if (rr.y1 >= H - 4 && (!spawnRoom || rr.y1 > spawnRoom.y1 || (rr.y1 === spawnRoom.y1 && rng() < 0.5))) spawnRoom = rr;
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
    var exitY = (H - 3) * T + 20, spawnY = (H - 4) * T + 16;
    if ((tplId === 'mill' || tplId === 'mall') && millInfo) {
      EXIT = { x: millInfo.spawnX, y: exitY };
      SPAWN = { x: millInfo.spawnX, y: spawnY };
    } else if (isTpl) {
      var exCol = 41;
      EXIT = { x: exCol * T + T / 2, y: exitY };
      SPAWN = { x: exCol * T + T / 2, y: spawnY };
    } else {
      var exTile = rint(spawnRoom.x0 + 2, spawnRoom.x1 - 2);
      EXIT = { x: exTile * T + T / 2, y: exitY };
      SPAWN = { x: exTile * T + T / 2, y: spawnY - 24 };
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
      // 智能建筑窗户扫描：在真实 1 格实墙（优先建筑外墙，其次室内隔墙）上精准嵌入 3D 窗户，远离门框且互不重叠
      var winStyle = (tplId === 'huanggang' || tplId === 'gujie' || tplId === 'funeral' || tplId === 'hotel' || tplId === 'mountain')
        ? 'lattice'
        : ((tplId === 'hospital' || tplId === 'mill' || tplId === 'subway' || tplId === 'community') ? 'bar' : 'casement');
      var winCands = [];
      function nearDoorOrWin(tx, ty, placedList) {
        for (var di3 = 0; di3 < doors.length; di3++) {
          var dr3 = doors[di3];
          var dtx = dr3.v ? dr3.c : (dr3.d + (dr3.len || 2) * 0.5);
          var dty = dr3.v ? (dr3.d + (dr3.len || 2) * 0.5) : dr3.r;
          if (Math.abs(tx - dtx) + Math.abs(ty - dty) < 3.4) return true;
        }
        for (var wi3 = 0; wi3 < placedList.length; wi3++) {
          if (Math.abs(tx - placedList[wi3].tx) + Math.abs(ty - placedList[wi3].ty) < 4.5) return true;
        }
        return false;
      }
      for (var wy2 = 3; wy2 < H - 3; wy2++) {
        for (var wx2 = 3; wx2 < W - 3; wx2++) {
          if (grid[wy2][wx2] !== 0) continue;
          // 水平墙（上下都是地板，左右是墙）
          if (grid[wy2 - 1][wx2] === 1 && grid[wy2 + 1][wx2] === 1 && grid[wy2][wx2 - 1] === 0 && grid[wy2][wx2 + 1] === 0) {
            var extH = (outdoorMap[wy2 - 1][wx2] !== outdoorMap[wy2 + 1][wx2]);
            winCands.push({ tx: wx2, ty: wy2, horiz: true, isExterior: extH, outDir: outdoorMap[wy2 + 1][wx2] ? 1 : (outdoorMap[wy2 - 1][wx2] ? -1 : 0) });
          } else if (grid[wy2][wx2 - 1] === 1 && grid[wy2][wx2 + 1] === 1 && grid[wy2 - 1][wx2] === 0 && grid[wy2 + 1][wx2] === 0) {
            var extV = (outdoorMap[wy2][wx2 - 1] !== outdoorMap[wy2][wx2 + 1]);
            winCands.push({ tx: wx2, ty: wy2, horiz: false, isExterior: extV, outDir: outdoorMap[wy2][wx2 + 1] ? 1 : (outdoorMap[wy2][wx2 - 1] ? -1 : 0) });
          }
        }
      }
      // 优先铺设建筑外墙窗户，再补室内走廊/病房观测窗
      var extWins = shuffle(winCands.filter(function (c) { return c.isExterior; }));
      var intWins = shuffle(winCands.filter(function (c) { return !c.isExterior; }));
      var orderedWins = extWins.concat(intWins);
      var placedWins = [];
      for (var wci = 0; wci < orderedWins.length && placedWins.length < 30; wci++) {
        var wc = orderedWins[wci];
        if (nearDoorOrWin(wc.tx, wc.ty, placedWins)) continue;
        placedWins.push(wc);
        add({
          id: 'win_' + placedWins.length,
          kind: 'window',
          x: wc.tx * T + T / 2,
          y: wc.ty * T + T / 2,
          tx: wc.tx,
          ty: wc.ty,
          w: wc.horiz ? 36 : 14,
          h: wc.horiz ? 14 : 36,
          horiz: wc.horiz,
          isExterior: wc.isExterior,
          outDir: wc.outDir,
          style: winStyle
        });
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

    // 动态场景机关：配电闸箱（1~2 处：拉闸控照明 / 断电打断视觉系鬼）+ 躲藏衣柜（3~4 处：钻柜屏息打断追杀）
    var indoorRooms = shuffle(rooms.filter(function (r) { return !r.outdoor; }));
    if (indoorRooms.length) {
      var brN = Math.min(2, indoorRooms.length);
      for (var bri = 0; bri < brN; bri++) {
        var bsp = freeSpot(indoorRooms[bri], 14, 38, 28);
        if (!bsp) continue;
        add({ id: 'breaker_' + bri, kind: 'breaker', name: '配电闸箱', x: bsp.x, y: bsp.y, w: 22, h: 18, range: 50, use: 'breaker:' + bri });
        spots.push({ x: bsp.x, y: bsp.y, r: 22 });
      }
      var hdN = Math.min(4, Math.max(2, indoorRooms.length));
      for (var hdi = 0; hdi < hdN; hdi++) {
        var hRoom = indoorRooms[(hdi + 1) % indoorRooms.length];
        var hsp = freeSpot(hRoom, 16, 40, 30);
        if (!hsp) continue;
        add({ id: 'hide_' + hdi, kind: 'hideout', name: '躲藏柜', x: hsp.x, y: hsp.y, w: 26, h: 22, range: 52, use: 'hide:' + hdi });
        spots.push({ x: hsp.x, y: hsp.y, r: 24 });
      }
      var mrN = Math.min(2, indoorRooms.length);
      for (var mri = 0; mri < mrN; mri++) {
        var mRoom = indoorRooms[(mri + 2) % indoorRooms.length];
        var msp = freeSpot(mRoom, 14, 38, 28);
        if (!msp) continue;
        add({ id: 'mirror_prop_' + mri, kind: 'mirror_prop', name: '古旧落地镜', x: msp.x, y: msp.y, w: 22, h: 16, range: 50, use: 'smash_mirror:' + mri });
        spots.push({ x: msp.x, y: msp.y, r: 20 });
      }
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

    // 人台（18~24 具，随机散布大地图各房间；至少 7 具无头）——无头鬼影会藏在里面
    var mCount = rint(18, 24);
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
      mountain: ['puddle', 'papers', 'blood', 'chain', 'plant', 'bloodtrail'],
      community: ['trash', 'plant', 'puddle', 'papers', 'lamp', 'bench', 'glass'],
      mill: ['chain', 'tape', 'puddle', 'trash', 'papers', 'lamp', 'glass', 'blood'],
      mall: ['bench', 'trash', 'plant', 'cart', 'sign', 'rug', 'papers', 'lamp', 'glass']
    };
    var DECOR_KINDS = SCENE_DECOR[tplId] || ['bench', 'trash', 'plant', 'cart', 'sign', 'rug', 'papers', 'blood', 'puddle', 'lamp', 'glass', 'poster', 'chain', 'tape', 'bloodtrail'];
    var decorN = rint(48, 66);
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
      themeMap: themeMap, outdoorMap: outdoorMap, surfaceMap: surfaceMap,
      openBorder: openBorder, terrainMode: terrainMode,
      landmarks: landmarks, doors: doors, houses: houses
    };
  }

  // 真实 3D 山地/乡村地形起伏高度（单位：米，用于 fp3d 渲染地表、建筑基座、植被、人物与第一人称摄像机高度）
  function terrainY(mode, wx, wz, houses, WS) {
    if (!mode || mode === 'flat') return 0;
    WS = WS || 1.62;
    var tx = wx / WS, tz = wz / WS;
    var raw = 0;
    if (mode === 'mountain') {
      // 从南山门（tz=45）向北山顶山神庙（tz=6）稳步爬升 + 自然起伏山坡山脊
      var climb = Math.max(0, Math.min(1, (44 - tz) / 36)) * 3.4;
      var hill = Math.sin(tx * 0.14 + 0.5) * Math.cos(tz * 0.13) * 0.85 + Math.sin((tx + tz) * 0.09) * 0.45;
      // 保留南门出生区平缓落地
      var southFade = Math.max(0, Math.min(1, (44.5 - tz) / 6.0));
      raw = Math.max(0, (climb + hill * 0.7) * southFade);
    } else if (mode === 'village') {
      var vFade = Math.max(0, Math.min(1, (44.5 - tz) / 5.0));
      raw = Math.max(0, (0.35 + Math.sin(tx * 0.12) * Math.cos(tz * 0.14) * 0.38 + Math.sin(tz * 0.08) * 0.22) * vFade);
    }
    // 房屋内部及周边 1 格平稳过渡到房屋中心基座高度，保证室内地板完全水平不倾斜
    if (houses && houses.length) {
      for (var i = 0; i < houses.length; i++) {
        var h = houses[i];
        var dx = tx < h.x0 ? (h.x0 - tx) : (tx > h.x1 + 1 ? (tx - (h.x1 + 1)) : 0);
        var dz = tz < h.y0 ? (h.y0 - tz) : (tz > h.y1 + 1 ? (tz - (h.y1 + 1)) : 0);
        var d = Math.sqrt(dx * dx + dz * dz);
        if (d < 2.2) {
          var hcx = (h.x0 + h.x1 + 1) * 0.5, hcz = (h.y0 + h.y1 + 1) * 0.5;
          var hBase = terrainY(mode, hcx * WS, hcz * WS, null, WS);
          var blend = d <= 0.4 ? 1 : (1 - (d - 0.4) / 1.8);
          raw = raw * (1 - blend) + hBase * blend;
        }
      }
    }
    return raw;
  }

  return { T: T, W: W, H: H, build: build, terrainY: terrainY };
})();
