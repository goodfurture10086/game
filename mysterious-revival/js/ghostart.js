/* 神秘复苏 · 旧纺织厂 —— 厉鬼形貌与袭击演出（纯 Canvas 2D，无外部素材）
 * 形貌参考原作给出的意象：
 *  - 无头鬼影：一片没有头的人形黑影，藏在人台里，会夺取头/身体；
 *  - 哭坟鬼：白孝服、白孝帽，垂下的遮脸布后不是五官，而是一片空荡黑暗；
 *  - 鬼绳：没有身体，只有一根带死结的暗红麻绳与悬着的绳套；
 *  - 敲门鬼：黑色旧长衫、满脸褐色尸斑、死灰眼珠的瘦高老人；
 *  - 镜鬼：镜中与你一模一样的人，只有眼睛空洞冰冷；
 *  - 鬼婴：青黑色、无瞳孔、指甲尖黑、贴地如蜘蛛爬行的婴儿；
 *  - 鬼画：不是人形，是旧鎏金画框里的欧洲油画，红衣女人五官模糊；
 *  - 鬼差：瘦长、僵硬、脸色死灰的黑色旧制服身影，配名册与铁链；
 *  - 鬼叫名/咳嗽鬼：没有固定形状，只是声、尘与不断变幻的轮廓；
 *  - 拍肩鬼：看不到完整形体，只有背后伸来的一截灰白小臂和手。
 * 本作里的鬼叫名/咳嗽鬼/拍肩鬼是为玩法设计的原创衍生；形貌按原著“灵异无形/日常异物”的写法来。
 */
window.MR = window.MR || {};
MR.GHOSTART = (function () {
  'use strict';

  function R(c, x, y, w, h, col) { c.fillStyle = col; c.fillRect(Math.round(x), Math.round(y), Math.round(w), Math.round(h)); }
  function O(c, x, y, rx, ry, col, rot) {
    c.fillStyle = col; c.beginPath(); c.ellipse(x, y, Math.max(0.1, rx), Math.max(0.1, ry), rot || 0, 0, Math.PI * 2); c.fill();
  }
  function poly(c, pts, col) {
    c.fillStyle = col; c.beginPath();
    for (var i = 0; i < pts.length; i++) { if (i === 0) c.moveTo(pts[i][0], pts[i][1]); else c.lineTo(pts[i][0], pts[i][1]); }
    c.closePath(); c.fill();
  }
  function stroke(c, pts, col, w, a) {
    c.save(); if (a != null) c.globalAlpha *= a;
    c.strokeStyle = col; c.lineWidth = w || 1; c.lineCap = 'round'; c.lineJoin = 'round';
    c.beginPath();
    for (var i = 0; i < pts.length; i++) { if (i === 0) c.moveTo(pts[i][0], pts[i][1]); else c.lineTo(pts[i][0], pts[i][1]); }
    c.stroke(); c.restore();
  }
  function curve(c, pts, col, w, a) {
    c.save(); if (a != null) c.globalAlpha *= a;
    c.strokeStyle = col; c.lineWidth = w || 1; c.lineCap = 'round';
    c.beginPath(); c.moveTo(pts[0][0], pts[0][1]);
    for (var i = 1; i + 2 < pts.length; i += 3) c.bezierCurveTo(pts[i][0], pts[i][1], pts[i + 1][0], pts[i + 1][1], pts[i + 2][0], pts[i + 2][1]);
    c.stroke(); c.restore();
  }
  function withAlpha(c, a, fn) { c.save(); c.globalAlpha *= (a == null ? 1 : a); fn(); c.restore(); }
  function softGlow(c, x, y, r, rgb, a) {
    var g = c.createRadialGradient(x, y, 1, x, y, r);
    g.addColorStop(0, 'rgba(' + rgb + ',' + a + ')'); g.addColorStop(1, 'rgba(' + rgb + ',0)');
    c.fillStyle = g; c.beginPath(); c.arc(x, y, r, 0, Math.PI * 2); c.fill();
  }

  // 各鬼的固有色板；red=鬼眼/鬼域中的红影，mono=只有影子、湿痕或杂音时的不成形剪影
  var RED = { ink: '#230907', mid: '#4b1410', light: '#7d261f', pale: '#c77762', accent: '#ff6e55', eye: '#ffd0b8', paper: '#d48b74' };
  var MONO = { ink: '#050709', mid: '#0a0e11', light: '#12181c', pale: '#1d282e', accent: '#243138', eye: '#2c3b42', paper: '#1b2429' };
  var PAL = {
    ying: { ink: '#05080b', mid: '#11171d', light: '#35434b', pale: '#8e9aa0', accent: '#b9382b', eye: '#ed9b80', paper: '#7b8488' },
    ku: { ink: '#3b4143', mid: '#6c7677', light: '#aeb9b7', pale: '#dfe4df', accent: '#723136', eye: '#090c0e', paper: '#c9d0cb' },
    sheng: { ink: '#281710', mid: '#57301f', light: '#8f583d', pale: '#b77a57', accent: '#9d3c2e', eye: '#d0a181', paper: '#5c3524' },
    qiao: { ink: '#0a0d10', mid: '#171c21', light: '#2e353b', pale: '#9da69f', accent: '#765039', eye: '#c3cbc1', paper: '#777c74' },
    jing: { ink: '#14252d', mid: '#364e5a', light: '#8daab5', pale: '#d5e3e6', accent: '#eaf6f8', eye: '#04090c', paper: '#a8c2ca' },
    guiying: { ink: '#0a1518', mid: '#153035', light: '#2c5153', pale: '#6f9691', accent: '#9bbbb2', eye: '#020506', paper: '#355b59' },
    paijian: { ink: '#232724', mid: '#666c63', light: '#989f92', pale: '#bfc4b6', accent: '#684f60', eye: '#090b0a', paper: '#777c6f' },
    jiaoming: { ink: '#07090c', mid: '#171d23', light: '#2d3740', pale: '#77858e', accent: '#a6b5bd', eye: '#a9bfc9', paper: '#64747e' },
    kesou: { ink: '#1b2020', mid: '#3b423f', light: '#6e746b', pale: '#a0a497', accent: '#7f3f32', eye: '#0c0e0d', paper: '#555d55' },
    guihua: { ink: '#21170f', mid: '#3e2a1c', light: '#8c6b3d', pale: '#c6b389', accent: '#9d372c', eye: '#f1dfb4', paper: '#a4834b' },
    guicha: { ink: '#090c0f', mid: '#15191e', light: '#2c3239', pale: '#979d97', accent: '#a58950', eye: '#050809', paper: '#c6b783' },
    chaidao: { ink: '#141715', mid: '#2c312b', light: '#555d52', pale: '#8f9885', accent: '#9c2c22', eye: '#1c1816', paper: '#7d4a30' }
  };
  function pal(kind, opt) {
    opt = opt || {};
    var p = PAL[kind] || PAL.ying;
    if (opt.red) p = RED;
    else if (opt.mono) p = MONO;
    if (opt.hunt && !opt.red && !opt.mono) {
      // 追杀的现形：保留鬼种特征，但整体被凶性染红
      p = Object.assign({}, p, { ink: '#1d0707', mid: '#42110f', light: '#79231d', pale: '#b96652', accent: '#ff7259', eye: '#ffd1ba' });
    }
    return p;
  }

  // ---------- 1. 无头鬼影：没有头的一片影子 ----------
  function drawYing(c, x, y, t, g, p, o) {
    var sway = Math.sin(t * 1.8) * 2.0;
    O(c, x + 2, y + 10, 24, 6.5, 'rgba(0,0,0,0.55)');
    softGlow(c, x, y - 20, 46, o.red ? '125,23,18' : '5,8,11', 0.32);
    // 不规则的黑影躯干：没有头，肩颈处只剩一团向上散的黑雾
    c.fillStyle = p.ink;
    c.beginPath();
    c.moveTo(x - 16, y + 8);
    c.quadraticCurveTo(x - 22, y - 12, x - 14 + sway, y - 35);
    c.quadraticCurveTo(x - 20, y - 43, x - 6, y - 45);
    c.quadraticCurveTo(x - 1, y - 51, x + 4, y - 45);
    c.quadraticCurveTo(x + 18, y - 43, x + 14 + sway, y - 32);
    c.quadraticCurveTo(x + 22, y - 10, x + 16, y + 8);
    c.quadraticCurveTo(x + 10, y + 14, x + 7, y + 5);
    c.quadraticCurveTo(x + 3, y + 12, x - 1, y + 4);
    c.quadraticCurveTo(x - 6, y + 13, x - 10, y + 4);
    c.quadraticCurveTo(x - 13, y + 11, x - 16, y + 8);
    c.closePath(); c.fill();
    // 两肩像被撕开的纸边，勾一点点灰边让它在黑里也有形
    stroke(c, [[x - 16, y - 33], [x - 10, y - 39], [x - 2, y - 42], [x + 5, y - 42], [x + 13, y - 34]], p.light, 1.0, 0.42);
    // 颈口：一团还在往上冒的黑雾（头不在这里）
    var wisp = 2 + Math.sin(t * 3.4) * 1.4;
    for (var i = 0; i < 4; i++) {
      var wx = x - 5 + i * 3.2 + Math.sin(t * (2.2 + i * 0.5) + i) * 2.3;
      var wy = y - 48 - i * 4 - ((t * 7 + i * 3) % 7);
      O(c, wx, wy, 5.6 - i * 0.9, 8 - i * 1.1, i ? p.mid : p.ink, -0.1 + i * 0.1);
    }
    // 过长的双臂垂下；追杀时朝你伸出来
    var arm = o.hunt ? 12 : 0;
    c.fillStyle = p.ink;
    c.beginPath();
    c.moveTo(x - 13, y - 34); c.quadraticCurveTo(x - 22, y - 18, x - 20 - arm * 0.2, y + 8 + arm);
    c.lineTo(x - 15 - arm * 0.25, y + 12 + arm);
    c.quadraticCurveTo(x - 13, y - 8, x - 8, y - 25); c.closePath(); c.fill();
    c.beginPath();
    c.moveTo(x + 13, y - 34); c.quadraticCurveTo(x + 22, y - 15, x + 20 + arm * 0.2, y + 9 + arm);
    c.lineTo(x + 14 + arm * 0.25, y + 13 + arm);
    c.quadraticCurveTo(x + 13, y - 8, x + 8, y - 25); c.closePath(); c.fill();
    // 指尖像从暗处伸出的黑钩
    for (var f = 0; f < 3; f++) {
      stroke(c, [[x - 20 + f * 2.4 - arm * 0.25, y + 10 + arm], [x - 23 + f * 2.6 - arm * 0.35, y + 16 + arm]], p.light, 1.1, 0.35);
      stroke(c, [[x + 20 - f * 2.4 + arm * 0.25, y + 10 + arm], [x + 23 - f * 2.6 + arm * 0.35, y + 16 + arm]], p.light, 1.1, 0.35);
    }
    // 没有脸；只有肩背偶尔泛起一点极冷的灰光
    stroke(c, [[x - 3, y - 34], [x - 7, y - 20], [x + 1, y - 8]], p.mid, 5, 0.55);
    if (g && g.windT > 0) {
      // 起手：颈后那团黑雾突然收紧
      O(c, x, y - 46, 11, 7, 'rgba(0,0,0,0.45)');
      for (var k = 0; k < 3; k++) stroke(c, [[x - 10 + k * 7, y - 47], [x - 7 + k * 7, y - 33]], p.accent, 1, 0.5);
    }
  }

  // ---------- 2. 哭坟鬼：白孝服 / 白孝帽 / 遮脸布后的空洞 ----------
  function drawKu(c, x, y, t, g, p, o) {
    var cry = g && g.cryOn;
    var sway = Math.sin(t * 1.25) * 1.3 + (cry ? Math.sin(t * 11) * 1.6 : 0);
    O(c, x + 1, y + 11, 19, 6, 'rgba(0,0,0,0.46)');
    softGlow(c, x, y - 25, 48, o.red ? '125,23,18' : '170,185,190', 0.2);
    // 白色孝袍：宽袖、下摆破成几条
    c.fillStyle = p.pale;
    c.beginPath();
    c.moveTo(x - 13 + sway * 0.2, y - 41);
    c.quadraticCurveTo(x - 22, y - 20, x - 18, y + 9);
    c.lineTo(x - 12, y + 4); c.lineTo(x - 8, y + 12); c.lineTo(x - 3, y + 5);
    c.lineTo(x + 2, y + 13); c.lineTo(x + 6, y + 5); c.lineTo(x + 12, y + 11);
    c.quadraticCurveTo(x + 21, y - 16, x + 12 + sway * 0.2, y - 41);
    c.closePath(); c.fill();
    // 袍褶暗部
    poly(c, [[x - 12 + sway * 0.2, y - 34], [x - 8, y - 2], [x - 3, y + 8], [x - 6, y - 18]], p.mid);
    poly(c, [[x + 6, y - 30], [x + 11, y - 5], [x + 7, y + 7], [x + 3, y - 14]], p.mid);
    // 两条长袖：一边垂下，一边随哭声抬起
    var armLift = cry ? -8 - Math.abs(Math.sin(t * 8)) * 5 : -3;
    c.fillStyle = p.light;
    c.beginPath(); c.moveTo(x - 12, y - 39); c.quadraticCurveTo(x - 25, y - 27, x - 19, y - 3); c.lineTo(x - 12, y - 5); c.quadraticCurveTo(x - 16, y - 24, x - 8, y - 34); c.closePath(); c.fill();
    c.fillStyle = p.pale;
    c.beginPath(); c.moveTo(x + 12, y - 39); c.quadraticCurveTo(x + 24, y - 34 + armLift, x + 22, y - 19 + armLift); c.lineTo(x + 16, y - 18 + armLift); c.quadraticCurveTo(x + 16, y - 30, x + 8, y - 34); c.closePath(); c.fill();
    // 苍白的手（半露在袖口外）
    O(c, x - 18, y - 4, 3.4, 5.2, p.pale, 0.15);
    O(c, x + 20, y - 18 + armLift, 3.2, 5, p.pale, -0.25);
    stroke(c, [[x - 21, y - 1], [x - 21, y + 4]], p.mid, 1.2); stroke(c, [[x + 21, y - 14 + armLift], [x + 22, y - 8 + armLift]], p.mid, 1.2);
    // 白孝帽：高帽 + 垂下的白布
    poly(c, [[x - 9 + sway * 0.3, y - 44], [x - 6 + sway * 0.3, y - 61], [x + 7 + sway * 0.3, y - 61], [x + 10 + sway * 0.3, y - 44]], p.pale);
    R(c, x - 12 + sway * 0.3, y - 45, 24, 3, p.light);
    // 遮脸布：中间留一道黑缝；布面沾着隐约的人脸轮廓
    var vx = x + sway * 0.6;
    poly(c, [[vx - 10, y - 43], [vx - 7, y - 27], [vx - 2, y - 24], [vx - 1, y - 43]], p.paper);
    poly(c, [[vx + 1, y - 43], [vx + 2, y - 25], [vx + 8, y - 28], [vx + 10, y - 43]], p.paper);
    // 布后空荡的黑暗（不是五官）
    O(c, vx, y - 35.5, 4.6, 8.5, p.eye);
    if (cry) {
      // 哭的时候，空洞被拉长，几道冷泪一样的灰痕从布角滑下
      O(c, vx, y - 32.5, 3.8, 7.6, '#000');
      O(c, vx - 3.6, y - 28.5, 1, 3.2, 'rgba(215,230,235,0.75)');
      O(c, vx + 3.2, y - 29, 1, 2.6, 'rgba(215,230,235,0.6)');
    }
    // 布面人脸轮廓
    curve(c, [[vx - 6, y - 40], [vx - 8, y - 34], [vx - 5, y - 30], [vx - 4, y - 33]], p.mid, 0.9, 0.55);
    curve(c, [[vx + 6, y - 40], [vx + 8, y - 34], [vx + 5, y - 30], [vx + 4, y - 33]], p.mid, 0.9, 0.55);
    if (cry && g.cryR > 8) {
      for (var i = 0; i < 3; i++) {
        var rr = g.cryR * ((t * 0.55 + i / 3) % 1);
        c.strokeStyle = (o.red ? 'rgba(255,120,95,' : 'rgba(220,231,232,') + (0.24 * (1 - (rr / g.cryR))) + ')';
        c.lineWidth = 1.3; c.beginPath(); c.arc(x, y - 12, Math.max(4, rr), 0, Math.PI * 2); c.stroke();
      }
    }
  }

  // ---------- 3. 鬼绳：根本没有身体，只有绳与绳套 ----------
  function drawSheng(c, x, y, t, g, p, o) {
    var sway = Math.sin(t * 1.7) * 1.6;
    O(c, x + 1, y + 10, 22, 6, 'rgba(0,0,0,0.5)');
    softGlow(c, x, y - 18, 40, o.red ? '125,23,18' : '90,52,32', 0.22);
    function rope(pts, w, col, a) { curve(c, pts, col, w || 3, a); }
    // 地上盘着的一圈圈麻绳
    for (var i = 0; i < 3; i++) {
      c.save(); c.strokeStyle = i === 1 ? p.pale : p.mid; c.globalAlpha = 0.95; c.lineWidth = i === 1 ? 2.4 : 2.8;
      c.beginPath(); c.ellipse(x - 3 + i * 2, y + 5 + i * 1.5, 18 - i * 2.5, 7 - i * 1.1, -0.08 + i * 0.05, 0, Math.PI * 2); c.stroke(); c.restore();
    }
    // 绳子纤维：短小刺毛
    for (var s = 0; s < 12; s++) {
      var a = s / 12 * Math.PI * 2, rr = 16 + (s % 3) * 2;
      stroke(c, [[x + Math.cos(a) * rr, y + 4 + Math.sin(a) * 5], [x + Math.cos(a) * (rr + 3), y + 3 + Math.sin(a) * (5 + 2)]], p.pale, 0.8, 0.55);
    }
    // 从上方垂下的主绳 + 绳套
    var topX = x + sway * 0.6 - 2, topY = y - 60;
    rope([[topX, topY], [topX + 3, topY + 18], [topX - 2, topY + 31], [x + sway, y - 17]], 2.4, p.mid, 0.95);
    rope([[topX - 0.5, topY], [topX + 2.5, topY + 18], [topX - 2.5, topY + 31], [x + sway - 0.5, y - 17]], 1.1, p.pale, 0.6);
    // 绳套（套口朝下，像在等人把脖子伸进去）
    var nx = x + sway, ny = y - 18;
    c.save(); c.strokeStyle = p.light; c.lineWidth = 3.0; c.globalAlpha = 0.98;
    c.beginPath(); c.ellipse(nx, ny, 9.2, 13.5, 0.14, 0, Math.PI * 2); c.stroke();
    c.strokeStyle = p.pale; c.lineWidth = 1.0; c.globalAlpha = 0.6;
    c.beginPath(); c.ellipse(nx - 0.4, ny - 0.5, 9.2, 13.5, 0.14, 0, Math.PI * 2); c.stroke(); c.restore();
    // 死结
    O(c, nx - 1, y - 33, 4.6, 3.7, p.mid, 0.3);
    O(c, nx - 2.2, y - 34, 2.2, 2.0, p.pale, 0.3);
    stroke(c, [[nx - 5, y - 31], [nx - 10, y - 24], [nx - 7, y - 16]], p.accent, 2.2, 0.9);
    // 多余的一截绳头垂着滴灰水
    curve(c, [[x - 15, y + 3], [x - 22, y - 2], [x - 18, y - 10], [x - 24, y - 14]], p.mid, 2.1, 0.9);
    // 追杀：绳子抽起来，红线绷紧
    if (o.hunt) {
      curve(c, [[x + 8, y - 10], [x + 28, y - 28], [x + 49, y - 19], [x + 62, y + 8]], p.accent, 2.2, 0.9);
      curve(c, [[x - 10, y + 2], [x - 30, y - 18], [x - 48, y - 32], [x - 60, y - 22]], p.accent, 1.6, 0.6);
      O(c, x, y - 18, 14, 20, 'rgba(150,30,24,0.10)');
    }
  }

  // ---------- 4. 敲门鬼：黑色旧长衫、褐色尸斑、死灰眼珠的老人 ----------
  function drawQiao(c, x, y, t, g, p, o) {
    var sway = Math.sin(t * 1.35) * 0.9;
    var knocking = g && g.knockOn;
    var kt = knocking ? Math.abs(Math.sin(t * 15)) : 0;
    var lean = o.hunt ? 1.25 : 1;
    O(c, x + 1, y + 11, 17, 5.2, 'rgba(0,0,0,0.52)');
    softGlow(c, x, y - 26, 44, o.red ? '125,23,18' : '9,12,16', 0.24);
    // 布鞋
    R(c, x - 9, y + 5, 7, 5, p.ink); R(c, x + 2, y + 5, 7, 5, p.ink);
    // 黑色长衫：瘦高、下摆宽，略驼背
    c.fillStyle = p.ink;
    c.beginPath();
    c.moveTo(x - 11 + sway, y - 38);
    c.quadraticCurveTo(x - 15, y - 15, x - 18, y + 8);
    c.lineTo(x - 8, y + 6); c.lineTo(x - 4, y + 9); c.lineTo(x + 1, y + 6); c.lineTo(x + 8, y + 9);
    c.lineTo(x + 16, y + 6);
    c.quadraticCurveTo(x + 13 + sway, y - 16, x + 9 + sway, y - 39);
    c.closePath(); c.fill();
    // 斜襟、立领、盘扣
    stroke(c, [[x - 6 + sway, y - 37], [x + 1 + sway, y - 30], [x + 7 + sway, y - 21], [x + 9, y - 10]], p.light, 1.4, 0.75);
    stroke(c, [[x - 10 + sway, y - 39], [x + 10 + sway, y - 39]], p.light, 1.5, 0.6);
    O(c, x + 2.2 + sway, y - 26, 1.1, 1.1, p.pale); O(c, x + 3.8 + sway, y - 21, 1.1, 1.1, p.pale); O(c, x + 4.8 + sway, y - 16, 1.1, 1.1, p.pale);
    // 长衫下摆的旧折痕
    stroke(c, [[x - 11, y - 3], [x - 12, y + 6]], p.mid, 1.1, 0.65);
    stroke(c, [[x + 8, y - 4], [x + 12, y + 6]], p.mid, 1.1, 0.65);
    // 垂着的那条胳膊
    c.fillStyle = p.ink;
    c.beginPath(); c.moveTo(x - 11 + sway, y - 36); c.quadraticCurveTo(x - 19, y - 22, x - 17, y - 5); c.lineTo(x - 12, y - 4); c.quadraticCurveTo(x - 13, y - 21, x - 7 + sway, y - 31); c.closePath(); c.fill();
    O(c, x - 15.5, y - 1.5, 3, 4.4, p.pale, 0.1);
    stroke(c, [[x - 18, y + 1], [x - 19, y + 5]], p.mid, 1.1); stroke(c, [[x - 15, y + 2], [x - 15, y + 6]], p.mid, 1.1);
    // 抬起来敲门的手：一伸一缩，指节发白
    var hx = x + 19 + kt * 5 + (o.hunt ? 12 : 0), hy = y - 34 - (knocking ? kt * 4 : 0) - (o.hunt ? 4 : 0);
    c.fillStyle = p.ink;
    c.beginPath(); c.moveTo(x + 8 + sway, y - 37); c.quadraticCurveTo(x + 16, y - 41, hx - 2, hy + 2); c.lineTo(hx - 1, hy + 9); c.quadraticCurveTo(x + 15, y - 30, x + 8 + sway, y - 29); c.closePath(); c.fill();
    R(c, hx - 1, hy - 1, 2.2, 9, p.mid);
    O(c, hx + 1, hy, 4.2, 4.8, p.pale, 0.1);
    for (var f = 0; f < 3; f++) { R(c, hx + 2 + f * 1.6, hy - 5 + f * 0.8, 1.4, 5, p.paper); }
    // 脖子与脸：灰绿、瘦削、眼窝深
    R(c, x - 3 + sway, y - 42, 6, 7, p.pale);
    O(c, x + sway, y - 46, 7.2, 9, p.pale);
    // 黑色小帽 + 稀疏灰发
    c.fillStyle = p.ink; c.beginPath(); c.ellipse(x + sway, y - 54, 8, 5.2, 0, 0, Math.PI * 2); c.fill();
    R(c, x - 8 + sway, y - 53, 16, 2, p.mid);
    stroke(c, [[x - 7 + sway, y - 52], [x - 10 + sway, y - 43]], p.pale, 1, 0.65);
    stroke(c, [[x + 7 + sway, y - 52], [x + 10 + sway, y - 44]], p.pale, 1, 0.55);
    // 满脸褐色尸斑
    var spots = [[-3, -49, 1.3], [2.6, -45, 1.7], [-1, -43, 1.0], [4, -50, 0.9], [-4, -45, 1.4]];
    for (var sp = 0; sp < spots.length; sp++) O(c, x + sway + spots[sp][0], y + spots[sp][1], spots[sp][2], spots[sp][2] * 1.15, p.accent, 0.45);
    // 死灰的眼珠，一眨不眨
    O(c, x - 2.7 + sway, y - 48, 2.2, 2.0, p.eye, 0); O(c, x + 2.9 + sway, y - 48.2, 2.2, 2.0, p.eye, 0);
    O(c, x - 2.7 + sway, y - 48, 0.85, 0.85, '#5b645f'); O(c, x + 2.9 + sway, y - 48.2, 0.85, 0.85, '#5b645f');
    R(c, x - 2.2 + sway, y - 41.8, 4.6, 1.1, p.eye);
    if (o.hunt) { O(c, x + sway, y - 40.3, 2.2, 2.4, '#160403'); }
    if (knocking) {
      for (var i = 0; i < 3; i++) {
        var ph = ((t * 1.7 + i / 3) % 1);
        c.strokeStyle = (o.red ? 'rgba(255,120,95,' : 'rgba(228,225,214,') + (0.28 * (1 - ph)) + ')';
        c.lineWidth = 1.6; c.beginPath(); c.arc(hx + 4, hy + 2, 9 + ph * 58, -1.1, 1.1); c.stroke();
      }
    }
  }

  // ---------- 5. 镜鬼：不在现实，只有镜面里那个和你一模一样的人 ----------
  function drawJing(c, x, y, t, g, p, o) {
    var cx = x, cy = y - 22, rx = 18, ry = 30;
    O(c, x, y + 10, 18, 5.2, 'rgba(0,0,0,0.42)');
    softGlow(c, cx, cy, 48, o.red ? '125,23,18' : '120,160,175', 0.22);
    // 镜框 / 水面
    c.save();
    c.fillStyle = p.mid; c.beginPath(); c.ellipse(cx, cy, rx + 2.2, ry + 2.2, 0, 0, Math.PI * 2); c.fill();
    c.fillStyle = p.ink; c.beginPath(); c.ellipse(cx, cy, rx, ry, 0, 0, Math.PI * 2); c.fill();
    var gg = c.createLinearGradient(cx - rx, cy - ry, cx + rx, cy + ry);
    gg.addColorStop(0, o.red ? 'rgba(110,30,24,0.75)' : 'rgba(65,92,102,0.7)');
    gg.addColorStop(0.48, o.red ? 'rgba(45,10,9,0.7)' : 'rgba(18,33,39,0.75)');
    gg.addColorStop(1, o.red ? 'rgba(80,20,16,0.7)' : 'rgba(32,52,60,0.7)');
    c.fillStyle = gg; c.beginPath(); c.ellipse(cx, cy, rx - 2, ry - 2, 0, 0, Math.PI * 2); c.fill();
    c.beginPath(); c.ellipse(cx, cy, rx - 2, ry - 2, 0, 0, Math.PI * 2); c.clip();
    // 镜中的“你”：同款深色外套、短发、同样的站姿；只有眼睛不对
    c.save(); c.translate(cx + Math.sin(t * 2.6) * 1.3, cy);
    // 腿
    R(c, -8, 9, 5.5, 16, o.red ? '#3a110f' : '#1c262d'); R(c, 2.2, 9, 5.5, 16, o.red ? '#3a110f' : '#1c262d');
    R(c, -9, 23, 7, 3.2, o.red ? '#5b1d18' : '#0c1114'); R(c, 2.3, 23, 7, 3.2, o.red ? '#5b1d18' : '#0c1114');
    // 外套 & 手臂
    c.fillStyle = o.red ? '#5d1b16' : '#304554';
    c.beginPath(); c.moveTo(-11, -6); c.quadraticCurveTo(-12, -25, -6, -28); c.lineTo(7, -28); c.quadraticCurveTo(12, -22, 10, -4); c.lineTo(7, 12); c.lineTo(-8, 12); c.closePath(); c.fill();
    c.fillStyle = o.red ? '#742820' : '#41586a';
    c.fillRect(-12, -25, 4, 20); c.fillRect(8.5, -25, 4, 20);
    c.strokeStyle = p.light; c.globalAlpha = 0.38; c.lineWidth = 0.9;
    c.beginPath(); c.moveTo(-10, -4); c.quadraticCurveTo(-11, -23, -5, -27); c.lineTo(6, -27); c.quadraticCurveTo(10, -21, 9, -4); c.stroke();
    c.globalAlpha = 1;
    // 脖子上那颗头
    O(c, 0, -36, 5.2, 6.4, o.red ? '#c57c67' : '#b8ad97');
    // 黑色短发
    c.fillStyle = o.red ? '#220908' : '#171a1c';
    c.beginPath(); c.arc(0, -40, 6.2, Math.PI * 0.92, Math.PI * 2.01); c.lineTo(5.8, -35); c.lineTo(-5.8, -35); c.closePath(); c.fill();
    // 空洞的眼睛：两团没有反光的黑
    O(c, -2.1, -36.3, 1.7, 2.1, p.eye); O(c, 2.3, -36.4, 1.7, 2.1, p.eye);
    if (g && g.watchT > 0.25) {
      O(c, -2.1, -36.3, 0.8, 1.1, o.red ? '#ffd6c0' : '#d8e7e8'); O(c, 2.3, -36.4, 0.8, 1.1, o.red ? '#ffd6c0' : '#d8e7e8');
      // 贴在镜面内侧的一只手掌
      O(c, 8.5, -17, 3.5, 4.4, p.pale, 0.15);
      for (var f = 0; f < 3; f++) R(c, 6.8 + f * 1.8, -22.5, 1.2, 6, p.pale);
      // 镜面被呵出的雾
      withAlpha(c, Math.min(0.35, g.watchT * 0.3), function () { O(c, 8, -18, 7, 9, 'rgba(215,235,238,0.5)'); });
    }
    c.restore();
    // 镜面反光 / 水纹
    stroke(c, [[cx - 10, cy - 21], [cx - 6, cy - 25], [cx - 2, cy - 27]], p.accent, 1.2, 0.45);
    for (var w = 0; w < 3; w++) {
      var wy = cy - 16 + w * 13 + Math.sin(t * 2 + w) * 1.5;
      c.strokeStyle = p.light; c.globalAlpha = 0.2; c.lineWidth = 0.9;
      c.beginPath(); c.moveTo(cx - rx + 6, wy); c.quadraticCurveTo(cx, wy + Math.sin(t * 3 + w) * 2.5, cx + rx - 6, wy); c.stroke();
    }
    c.restore();
    // 椭圆镜框的铜边
    c.strokeStyle = p.light; c.lineWidth = 1.8; c.globalAlpha = 0.82;
    c.beginPath(); c.ellipse(cx, cy, rx, ry, 0, 0, Math.PI * 2); c.stroke();
    c.strokeStyle = p.paper; c.lineWidth = 0.8; c.globalAlpha = 0.5;
    c.beginPath(); c.ellipse(cx, cy, rx - 4, ry - 4, 0, 0, Math.PI * 2); c.stroke();
    c.globalAlpha = 1;
    // 顶部的小提环
    O(c, cx, cy - ry - 2.5, 2.6, 2.6, p.light, 0); O(c, cx, cy - ry - 2.5, 1.4, 1.4, p.ink, 0);
    // 镜面裂开：它要出来了
    if (o.hunt || (g && g.mode === 'attack')) {
      c.strokeStyle = p.accent; c.lineWidth = 1.2; c.globalAlpha = 0.8;
      var crk = [[[-3, -8], [5, -19], [2, -27], [9, -34]], [[4, -4], [11, -8], [13, -18], [16, -22]], [[-2, 2], [-10, -7], [-11, -19], [-16, -25]]];
      for (var k = 0; k < crk.length; k++) { c.beginPath(); for (var j = 0; j < crk[k].length; j++) { var pt = crk[k][j]; if (j === 0) c.moveTo(cx + pt[0], cy + pt[1]); else c.lineTo(cx + pt[0], cy + pt[1]); } c.stroke(); }
    }
    c.globalAlpha = 1;
  }

  // ---------- 6. 鬼婴：青黑、没瞳孔、像蜘蛛一样贴地爬 ----------
  function drawGuiying(c, x, y, t, g, p, o) {
    var crawl = Math.sin(t * (o.hunt ? 15 : 5.5));
    var reach = o.hunt ? 1.7 : 1;
    O(c, x + 1, y + 10, 18, 5.2, 'rgba(0,0,0,0.52)');
    softGlow(c, x, y - 8, 35, o.red ? '125,23,18' : '30,66,70', 0.22);
    // 四肢：像蜘蛛一样从身体两侧撑开（前臂、后腿各自反向用力）
    var limbs = [
      [[x - 5, y - 10], [x - 16 - reach * 3, y - 5 + crawl * 1.6], [x - 21 - reach * 4, y + 4], [x - 24 - reach * 5, y + 2 - crawl * 2]],
      [[x + 6, y - 10], [x + 15 + reach * 3, y - 8 - crawl * 1.5], [x + 21 + reach * 4, y + 1], [x + 24 + reach * 5, y - 2 + crawl * 2]],
      [[x - 3, y - 3], [x - 12, y + 2], [x - 19, y + 7], [x - 23, y + 9 + crawl]],
      [[x + 5, y - 3], [x + 13, y + 1], [x + 19, y + 7], [x + 22 + crawl, y + 9]]
    ];
    for (var i = 0; i < limbs.length; i++) {
      var l = limbs[i];
      stroke(c, [l[0], l[1], l[2], l[3]], p.mid, i < 2 ? 3.2 : 3.8, 1);
      stroke(c, [l[0], l[1], l[2], l[3]], p.light, 1.0, 0.38);
      // 小而尖的手/脚趾
      for (var f = 0; f < 3; f++) {
        var tipX = l[3][0], tipY = l[3][1];
        stroke(c, [[tipX, tipY], [tipX + (i % 2 ? 3.5 : -3.5), tipY + 2 + f]], p.paper, 1.2, 0.9);
      }
    }
    // 弓起的青黑小身子
    O(c, x + 1, y - 8, 12.5, 8.2, p.ink, 0.08);
    O(c, x + 1, y - 9, 8.5, 5.4, p.mid, 0.08);
    // 脊背上一节节的骨影
    for (var r = 0; r < 4; r++) O(c, x - 5 + r * 3.5, y - 12 - Math.sin(r * 1.1) * 1.3, 1.5, 1.1, p.light, 0.15);
    // 不成比例的大头，歪着
    var hx = x - 4 + crawl * 1.3, hy = y - 19;
    O(c, hx, hy, 9.2, 8.4, p.ink, -0.1);
    O(c, hx - 1.5, hy - 1, 6.4, 5.6, p.mid, -0.1);
    // 两只圆溜溜的漆黑眼睛——没有瞳孔，也没有活人的光
    O(c, hx - 4.2, hy - 0.4, 3.1, 3.4, p.eye, 0); O(c, hx + 3.0, hy - 0.7, 3.1, 3.4, p.eye, 0);
    O(c, hx - 5.2, hy - 1.8, 0.8, 0.9, 'rgba(190,220,215,0.38)'); O(c, hx + 2.0, hy - 2.1, 0.8, 0.9, 'rgba(190,220,215,0.32)');
    // 小嘴
    O(c, hx - 0.5, hy + 4.5, 1.8, 1.2, '#3a1714', 0);
    if (o.hunt) { O(c, hx - 0.5, hy + 4.7, 2.8, 2.2, '#230606', 0); R(c, hx - 2.4, hy + 4.1, 1.0, 1.3, '#c9c6ae'); R(c, hx + 1.6, hy + 4.1, 1.0, 1.3, '#c9c6ae'); }
    // 胎发似的一圈细线
    for (var hr = 0; hr < 5; hr++) stroke(c, [[hx - 5 + hr * 2.5, hy - 7], [hx - 6.5 + hr * 2.9, hy - 10]], p.light, 0.9, 0.6);
  }

  // ---------- 7. 拍肩鬼：只有背后伸来的一截手和折枝似的手指 ----------
  function drawPaijian(c, x, y, t, g, p, o) {
    var pat = g && g.patOn;
    var sway = Math.sin(t * 2.2) * 1.8 + (pat ? Math.sin(t * 14) * 0.8 : 0);
    softGlow(c, x + 4, y - 28, 34, o.red ? '125,23,18' : '92,98,90', 0.18);
    // 破旧袖口从上方垂下来（没有肩膀，没有身体）
    c.fillStyle = p.ink;
    c.beginPath();
    c.moveTo(x + 9 + sway, y - 66); c.lineTo(x + 25 + sway, y - 60);
    c.quadraticCurveTo(x + 22 + sway, y - 50, x + 18, y - 43);
    c.lineTo(x + 7, y - 47);
    c.quadraticCurveTo(x + 10 + sway, y - 56, x + 9 + sway, y - 66);
    c.closePath(); c.fill();
    stroke(c, [[x + 10 + sway, y - 65], [x + 14 + sway * 0.6, y - 52], [x + 9, y - 46]], p.mid, 1.2, 0.7);
    // 露出来的灰白小臂：瘦、发青、像在水里泡过
    var wx = x + 7 + sway * 0.4, wy = y - 38;
    c.fillStyle = p.mid;
    c.beginPath(); c.moveTo(x + 18 + sway * 0.3, y - 48); c.quadraticCurveTo(x + 19 + sway * 0.5, y - 39, wx + 5, wy + 1); c.lineTo(x + 2, wy - 4); c.quadraticCurveTo(x + 10, y - 39, x + 8, y - 47); c.closePath(); c.fill();
    c.fillStyle = p.pale;
    c.beginPath(); c.moveTo(x + 17 + sway * 0.3, y - 46); c.quadraticCurveTo(x + 17 + sway * 0.5, y - 38, wx + 4, wy - 1); c.lineTo(x + 2, wy - 4); c.quadraticCurveTo(x + 9, y - 39, x + 8, y - 46); c.closePath(); c.fill();
    // 手背上的青筋
    stroke(c, [[x + 12, y - 43], [x + 10, y - 37], [x + 6, y - 33]], p.mid, 0.9, 0.75);
    stroke(c, [[x + 15, y - 40], [x + 13, y - 34], [x + 9, y - 31]], p.mid, 0.7, 0.55);
    // 发青的掌心
    O(c, x + 1 + sway * 0.25, y - 30, 7.3, 8.2, p.pale, -0.2);
    O(c, x + 1, y - 30, 4.4, 5.2, p.light, -0.2);
    // 五根过长的手指：垂下来，指尖发黑
    var fingers = [[-7, -25, -1.6, 12], [-4.2, -23, -1.0, 15], [-1.2, -22, 0.0, 17], [2.2, -23, 1.0, 15], [5.4, -25, 2.0, 12]];
    for (var f = 0; f < fingers.length; f++) {
      var fg = fingers[f], bx = x + 1 + fg[0] + sway * 0.25, by = y + fg[1];
      var bend = pat ? 2.2 : 0;
      c.strokeStyle = p.pale; c.lineWidth = 2.7; c.lineCap = 'round';
      c.beginPath(); c.moveTo(bx, by); c.quadraticCurveTo(bx + fg[2] * 1.8, by + fg[3] * 0.45, bx + fg[2] * 2.2 + bend * 0.4, by + fg[3] - bend * 0.5); c.stroke();
      O(c, bx + fg[2] * 2.2 + bend * 0.4, by + fg[3] - 0.5 - bend * 0.5, 1.7, 2.1, p.ink, 0.2);
      O(c, bx + fg[2] * 2.2 + bend * 0.4, by + fg[3] - 1 - bend * 0.5, 0.7, 0.8, p.accent, 0.7);
    }
    // 拇指
    c.strokeStyle = p.pale; c.lineWidth = 3; c.beginPath(); c.moveTo(x - 4 + sway * 0.2, y - 29); c.quadraticCurveTo(x - 12, y - 27, x - 13, y - 20); c.stroke();
    O(c, x - 13, y - 19.5, 1.9, 2.2, p.ink, 0.2);
    // 指尖滴下的一点水渍
    if (Math.sin(t * 1.7) > 0.2) O(c, x - 3, y - 4 + ((t * 9) % 5), 0.8, 1.6, 'rgba(120,140,140,0.35)');
  }

  // ---------- 8. 鬼叫名：没有固定形状，只是不断变幻的轮廓和一张嘴 ----------
  function drawJiaoming(c, x, y, t, g, p, o) {
    var ph = [0.5 + 0.5 * Math.sin(t * 1.6), 0.5 + 0.5 * Math.sin(t * 2.1 + 2.1), 0.5 + 0.5 * Math.sin(t * 1.85 + 4.2)];
    // 忽而女人（长发），忽而老人（驼背），忽而孩子（矮小）：重叠的模糊轮廓，没有一个能站稳
    withAlpha(c, 0.14 + ph[0] * 0.22, function () {
      O(c, x - 3, y - 28, 7, 8, p.mid, 0.1);
      poly(c, [[x - 12, y - 22], [x - 7, y - 27], [x + 2, y - 27], [x + 8, y - 18], [x + 12, y + 6], [x - 11, y + 8], [x - 15, y - 8]], p.ink);
      stroke(c, [[x - 9, y - 31], [x - 13, y - 18], [x - 15, y - 5], [x - 12, y + 5]], p.ink, 4.2, 0.9);
      stroke(c, [[x + 3, y - 32], [x + 9, y - 19], [x + 9, y - 5], [x + 8, y + 6]], p.ink, 4, 0.9);
    });
    withAlpha(c, 0.12 + ph[1] * 0.22, function () {
      O(c, x + 5 + Math.sin(t * 2) * 1.5, y - 36, 6, 6.2, p.mid, 0.1);
      poly(c, [[x - 1, y - 30], [x + 4, y - 36], [x + 10, y - 29], [x + 8, y - 10], [x + 9, y + 8], [x - 5, y + 8], [x - 4, y - 11]], p.ink);
    });
    withAlpha(c, 0.1 + ph[2] * 0.23, function () {
      O(c, x - 5, y - 17, 6.4, 6.3, p.mid, 0.1);
      poly(c, [[x - 11, y - 12], [x - 5, y - 17], [x + 3, y - 12], [x + 5, y + 4], [x - 9, y + 6]], p.ink);
    });
    // 唯一真实的东西：那张无声开合的嘴
    var mx = x + Math.sin(t * 2.3) * 2.1, my = y - 27;
    var open = (g && g.callOn ? 1 : 0.35) * (0.55 + 0.45 * Math.abs(Math.sin(t * 3.1)));
    O(c, mx, my, 3.2 + open * 2.6, 1.4 + open * 4.4, '#020305', 0);
    c.strokeStyle = p.pale; c.globalAlpha = 0.38; c.lineWidth = 1;
    c.beginPath(); c.ellipse(mx, my, 4 + open * 3.4, 2 + open * 5.2, 0, 0, Math.PI * 2); c.stroke(); c.globalAlpha = 1;
    // 声波：一圈圈从嘴里荡出去（叫名时更急）
    var waves = g && g.callOn ? 5 : 3;
    for (var i = 0; i < waves; i++) {
      var q = ((t * (g && g.callOn ? 1.5 : 0.68) + i / waves) % 1);
      var rr = 9 + q * (g && g.callOn ? 62 : 36);
      c.strokeStyle = (o.red ? 'rgba(255,120,95,' : 'rgba(190,205,213,') + (0.32 * (1 - q)) + ')';
      c.lineWidth = 1.4; c.beginPath(); c.arc(mx, my, rr, -0.82, 0.82); c.stroke();
      c.beginPath(); c.arc(mx, my, rr, Math.PI - 0.82, Math.PI + 0.82); c.stroke();
    }
    // 名字听不清，只有耳膜里的细鸣和错位重影
    for (var k = 0; k < 2; k++) {
      stroke(c, [[x - 9 + k * 6 + Math.sin(t * 19 + k) * 2.2, y - 14], [x - 3 + k * 7 + Math.sin(t * 23 + k) * 2.2, y - 22]], p.light, 1, 0.35);
      stroke(c, [[x + 2 + k * 3, y - 7], [x + 7 + k * 4 + Math.sin(t * 21) * 1.5, y - 17]], p.pale, 1, 0.25);
    }
  }

  // ---------- 9. 咳嗽鬼：没有身体，只有一团积着棉絮与尘土的灰雾 ----------
  function drawKesou(c, x, y, t, g, p, o) {
    var cou = g && g.coughOn;
    O(c, x + 1, y + 9, 21, 6, 'rgba(0,0,0,0.4)');
    softGlow(c, x, y - 16, 46, o.red ? '125,23,18' : '73,80,74', 0.2);
    // 一团不断翻卷的灰黑尘雾（不是固定身体）
    for (var i = 0; i < 11; i++) {
      var a = i * 2.19 + t * (0.22 + (i % 3) * 0.08);
      var rr = 6 + (i % 4) * 5 + Math.sin(t * 1.4 + i) * 2;
      var px = x + Math.cos(a) * rr * 1.24 + Math.sin(t * 0.8 + i) * 3;
      var py = y - 17 + Math.sin(a * 1.2) * rr * 0.72 + Math.cos(t * 1.1 + i) * 2.2;
      O(c, px, py, 9 + (i % 3) * 3.5, 7 + (i % 2) * 3, i % 3 ? p.mid : p.ink, a * 0.15);
    }
    // 尘雾里若隐若现的两团肺影
    withAlpha(c, 0.46, function () {
      O(c, x - 6, y - 18, 6, 8, p.accent, -0.22); O(c, x + 5, y - 18, 6, 8, p.accent, 0.22);
      R(c, x - 1.5, y - 31, 3, 12, p.mid);
      stroke(c, [[x - 1, y - 29], [x - 5, y - 24]], p.mid, 2.4, 0.8); stroke(c, [[x + 1, y - 29], [x + 5, y - 24]], p.mid, 2.4, 0.8);
    });
    // 咳的时候，雾中露出发尖似的枯瘦指影和一张黑洞洞的嘴
    var mouthOpen = cou ? 0.55 + 0.45 * Math.abs(Math.sin(t * 7.5)) : 0.12;
    O(c, x + Math.sin(t * 2.2) * 2, y - 27, 4 + mouthOpen * 2.5, 2 + mouthOpen * 4, p.eye, 0);
    if (cou || o.hunt) {
      for (var f = 0; f < 3; f++) {
        var fx = x - 11 + f * 9, fy = y - 12 + f * 2;
        stroke(c, [[fx, fy], [fx - 3 + f * 2, fy + 7], [fx - 5 + f * 2.2, fy + 12]], p.pale, 1.7, 0.78);
        O(c, fx - 5 + f * 2.2, fy + 12.5, 1.5, 1.8, p.ink, 0.2);
      }
    }
    // 飞散的棉絮与灰点
    for (var s = 0; s < 14; s++) {
      var sx = x + Math.sin(s * 2.7 + t * 0.6) * 27 + Math.sin(t * 3 + s) * 2;
      var sy = y - 18 + Math.cos(s * 1.9 + t * 0.8) * 18 - ((t * 5 + s * 3) % 10);
      O(c, sx, sy, 0.9 + (s % 3) * 0.55, 0.8 + (s % 2) * 0.5, s % 4 ? p.light : p.pale, 0.55);
    }
    if (cou) {
      for (var i2 = 0; i2 < 3; i2++) {
        var q = ((t * 1.6 + i2 / 3) % 1);
        c.strokeStyle = (o.red ? 'rgba(255,120,95,' : 'rgba(190,190,170,') + (0.28 * (1 - q)) + ')';
        c.lineWidth = 1.4; c.beginPath(); c.arc(x, y - 27, 8 + q * 44, -0.7, 0.7); c.stroke();
      }
    }
  }

  // ---------- 10. 鬼画：不是人形，是旧鎏金画框里的欧洲油画 ----------
  function drawGuihua(c, x, y, t, g, p, o) {
    var tilt = Math.sin(t * 1.1) * 0.025 + (o.hunt ? Math.sin(t * 22) * 0.012 : 0);
    O(c, x + 2, y + 12, 23, 6, 'rgba(0,0,0,0.55)');
    softGlow(c, x, y - 24, 54, o.red ? '125,23,18' : '112,80,42', 0.22);
    c.save(); c.translate(x, y - 24); c.rotate(tilt); c.translate(-x, -(y - 24));
    var fx = x - 24, fy = y - 55, fw = 48, fh = 61;
    // 旧鎏金画框：外深内亮，四角有钉头和小卷草
    R(c, fx - 3, fy - 3, fw + 6, fh + 6, 'rgba(0,0,0,0.5)');
    R(c, fx, fy, fw, fh, p.ink);
    R(c, fx + 1, fy + 1, fw - 2, fh - 2, p.frameDark || p.mid);
    R(c, fx + 3, fy + 3, fw - 6, fh - 6, p.light);
    R(c, fx + 5, fy + 5, fw - 10, fh - 10, p.ink);
    R(c, fx + 7, fy + 7, fw - 14, fh - 14, p.dark || '#1e1611');
    // 画布：暗褐色荒原、旧宅轮廓、红衣女人
    var gx = fx + 7, gy = fy + 7, gw = fw - 14, gh = fh - 14;
    var grad = c.createLinearGradient(gx, gy, gx + gw, gy + gh);
    grad.addColorStop(0, o.red ? '#3b100d' : '#5b4130'); grad.addColorStop(0.52, o.red ? '#2a0a08' : '#35261e'); grad.addColorStop(1, o.red ? '#190605' : '#16110e');
    c.fillStyle = grad; c.fillRect(gx, gy, gw, gh);
    // 远处荒原与枯树
    poly(c, [[gx, gy + gh * 0.58], [gx + gw * 0.28, gy + gh * 0.48], [gx + gw * 0.5, gy + gh * 0.55], [gx + gw * 0.75, gy + gh * 0.46], [gx + gw, gy + gh * 0.57], [gx + gw, gy + gh], [gx, gy + gh]], o.red ? '#240808' : '#1b1310');
    stroke(c, [[gx + gw * 0.22, gy + gh * 0.56], [gx + gw * 0.22, gy + 9], [gx + gw * 0.18, gy + 6]], p.ink, 1.3, 0.9);
    stroke(c, [[gx + gw * 0.22, gy + 15], [gx + gw * 0.31, gy + 10]], p.ink, 1, 0.85);
    stroke(c, [[gx + gw * 0.22, gy + 19], [gx + gw * 0.14, gy + 14]], p.ink, 1, 0.85);
    // 红衣女人：五官模糊、头微歪；只有那双眼睛是清楚的
    var wcx = gx + gw * 0.62, wcy = gy + gh * 0.46;
    poly(c, [[wcx - 5, wcy + 2], [wcx - 8, wcy + 21], [wcx + 8, wcy + 23], [wcx + 6, wcy + 2]], o.red ? '#b44c39' : '#8e3325');
    O(c, wcx, wcy - 4, 4.8, 5.8, o.red ? '#d5ae94' : '#bfa98b', 0.08);
    // 黑色长发
    c.fillStyle = o.red ? '#260a09' : '#1c1612';
    c.beginPath(); c.arc(wcx, wcy - 7, 5.7, Math.PI * 0.92, Math.PI * 2.05); c.lineTo(wcx + 5.5, wcy + 4); c.lineTo(wcx + 2, wcy - 2); c.lineTo(wcx - 3, wcy - 1); c.lineTo(wcx - 5.8, wcy + 5); c.closePath(); c.fill();
    // 脸上模糊的五官：没有嘴，只有两点越来越清楚的眼睛
    var ey = 0.4 + 0.35 * Math.sin(t * 2.2) + (g && g.watchT > 0.4 ? 0.35 : 0);
    O(c, wcx - 1.9, wcy - 4.2, 1.15, 0.9, o.red ? '#ffe1bd' : p.eye, 0);
    O(c, wcx + 2.2, wcy - 4.0, 1.15, 0.9, o.red ? '#ffe1bd' : p.eye, 0);
    if (ey > 0.55) { O(c, wcx - 1.9, wcy - 4.2, 0.5, 0.5, '#1b0706', 0); O(c, wcx + 2.2, wcy - 4.0, 0.5, 0.5, '#1b0706', 0); }
    // 画面裂纹 / 反光
    stroke(c, [[gx + 3, gy + gh - 12], [gx + 8, gy + gh - 6]], p.light, 1, 0.25);
    stroke(c, [[gx + gw - 5, gy + 9], [gx + gw - 9, gy + 15]], p.light, 1, 0.22);
    if (g && g.watchT > 0.4) {
      O(c, wcx - 1.9, wcy - 4.2, 2.4, 1.7, 'rgba(255,205,165,' + (0.16 + 0.12 * Math.sin(t * 8)) + ')');
      O(c, wcx + 2.2, wcy - 4.0, 2.4, 1.7, 'rgba(255,205,165,' + (0.16 + 0.12 * Math.sin(t * 8 + 1)) + ')');
    }
    // 画框四角钉与木纹
    for (var k = 0; k < 4; k++) {
      var cxr = k % 2 ? fx + fw - 8 : fx + 8, cyr = k > 1 ? fy + fh - 8 : fy + 8;
      O(c, cxr, cyr, 1.4, 1.4, p.ink, 0); O(c, cxr - 0.4, cyr - 0.5, 0.5, 0.5, p.paper, 0);
    }
    stroke(c, [[fx + 3, fy + 12], [fx + 3, fy + fh - 12]], p.ink, 0.8, 0.55);
    stroke(c, [[fx + fw - 3, fy + 12], [fx + fw - 3, fy + fh - 12]], p.ink, 0.8, 0.55);
    // 追杀时油画边缘渗出暗红的颜料，像画布在往下淌
    if (o.hunt || (g && g.mode === 'attack')) {
      for (var d = 0; d < 4; d++) {
        var dxp = fx + 6 + d * 11, len = 6 + ((Math.sin(t * 3 + d) + 1) * 0.5) * 12;
        curve(c, [[dxp, fy + fh - 2], [dxp - 2, fy + fh + len * 0.5], [dxp + 2, fy + fh + len * 0.8], [dxp, fy + fh + len]], p.accent, 1.8, 0.8);
        O(c, dxp, fy + fh + len, 1.4, 2.2, p.accent, 0.3);
      }
    }
    c.restore();
  }

  // ---------- 11. 鬼差：瘦长僵硬的黑色旧制服身影，配名册与铁链 ----------
  function drawGuicha(c, x, y, t, g, p, o) {
    var sway = Math.sin(t * 0.9) * 0.6;
    O(c, x + 1, y + 11, 18, 5.5, 'rgba(0,0,0,0.55)');
    softGlow(c, x, y - 28, 45, o.red ? '125,23,18' : '8,11,15', 0.24);
    // 黑色旧皮鞋与笔直的长裤
    R(c, x - 8, y - 4, 6, 15, p.ink); R(c, x + 2, y - 4, 6, 15, p.ink);
    R(c, x - 10, y + 9, 8, 3, '#050607'); R(c, x + 3, y + 9, 8, 3, '#050607');
    // 旧制服长外套：肩平、身窄、扣到领口，僵直得像一具站着的尸
    c.fillStyle = p.ink;
    c.beginPath();
    c.moveTo(x - 12 + sway, y - 44); c.lineTo(x - 16, y + 8); c.lineTo(x + 15, y + 8); c.lineTo(x + 12 + sway, y - 44); c.closePath(); c.fill();
    // 衣襟双排铜扣
    stroke(c, [[x - 1 + sway, y - 43], [x - 1, y - 10], [x, y + 7]], p.light, 1.3, 0.7);
    for (var b = 0; b < 4; b++) { O(c, x - 6.5, y - 36 + b * 9, 1.2, 1.2, p.accent, 0); O(c, x + 4.5, y - 36 + b * 9, 1.2, 1.2, p.accent, 0); }
    // 两肩的肩章
    R(c, x - 14 + sway, y - 44, 7, 2.2, p.mid); R(c, x + 7 + sway, y - 44, 7, 2.2, p.mid);
    // 立领
    R(c, x - 5 + sway, y - 46, 11, 4, p.mid); R(c, x - 4 + sway, y - 47, 8, 1.4, p.light);
    // 左臂端着一本摊开的黄纸名册
    c.fillStyle = p.ink;
    c.beginPath(); c.moveTo(x - 12 + sway, y - 42); c.quadraticCurveTo(x - 23, y - 28, x - 17, y - 12); c.lineTo(x - 11, y - 14); c.quadraticCurveTo(x - 15, y - 28, x - 8 + sway, y - 37); c.closePath(); c.fill();
    O(c, x - 15.5, y - 12, 3.5, 4.2, p.pale, 0.05);
    // 摊开的黄纸名册（红线、墨字、生死簿感）
    c.save(); c.translate(x - 14, y - 19); c.rotate(-0.14);
    poly(c, [[-11, -4], [-1, -7], [-1, 7], [-11, 9]], p.paper);
    poly(c, [[1, -7], [11, -4], [11, 9], [1, 7]], p.paper);
    R(c, -1, -7, 2, 14, p.ink);
    for (var l = 0; l < 4; l++) { stroke(c, [[-9, -2 + l * 2.2], [-3, -3 + l * 2.2]], p.ink, 0.7, 0.6); stroke(c, [[3, -3 + l * 2.2], [9, -2 + l * 2.2]], p.ink, 0.7, 0.6); }
    O(c, 6, 1, 2.2, 2.2, p.accent, 0); R(c, 5.4, 0.4, 1.2, 1.2, p.paper);
    c.restore();
    // 右臂垂着，手里牵着铁链
    c.fillStyle = p.ink;
    c.beginPath(); c.moveTo(x + 12 + sway, y - 42); c.quadraticCurveTo(x + 22, y - 29, x + 20, y - 10); c.lineTo(x + 15, y - 10); c.quadraticCurveTo(x + 16, y - 26, x + 9 + sway, y - 37); c.closePath(); c.fill();
    O(c, x + 17.5, y - 9, 3.2, 4, p.pale, 0.05);
    // 铁链：从手边垂下来，在脚边拖出一截；追杀时像蛇一样甩起
    function chain(px, py, dx, dy, n, sz) {
      for (var i = 0; i < n; i++) {
        var qx = px + dx * i + Math.sin(t * 2.2 + i * 0.9) * (1 + i * 0.4), qy = py + dy * i + Math.cos(t * 1.7 + i) * 1.2;
        c.strokeStyle = p.pale; c.lineWidth = 1.4; c.globalAlpha = 0.78;
        c.beginPath(); c.ellipse(qx, qy, sz, sz * 1.65, i % 2 ? 0.35 : -0.35, 0, Math.PI * 2); c.stroke();
      }
      c.globalAlpha = 1;
    }
    chain(x + 17, y - 6, 1.6, 5.2, 5, 2.4);
    if (o.hunt) chain(x + 17, y - 12, -10, 4.5, 8, 3.2);
    // 脖子：过长、僵直；头戴压低的旧帽
    R(c, x - 3 + sway, y - 52, 6, 9, p.pale);
    O(c, x + sway, y - 55, 6.8, 8.2, p.pale, 0);
    c.fillStyle = p.ink; c.beginPath(); c.ellipse(x + sway, y - 62, 8.4, 4.7, 0, Math.PI, Math.PI * 2); c.fill();
    R(c, x - 9 + sway, y - 62, 18, 2.2, p.mid);
    R(c, x - 2.5 + sway, y - 59, 5, 1.3, p.accent); // 帽徽
    // 死灰的脸：眼窝空、颧骨高、嘴闭成一条线
    O(c, x - 2.6 + sway, y - 56.2, 2.2, 2.3, p.eye, 0); O(c, x + 2.8 + sway, y - 56.2, 2.2, 2.3, p.eye, 0);
    O(c, x - 2.6 + sway, y - 56.2, 0.7, 0.8, 'rgba(160,170,165,0.35)'); O(c, x + 2.8 + sway, y - 56.2, 0.7, 0.8, 'rgba(160,170,165,0.35)');
    R(c, x - 2.4 + sway, y - 51.2, 5.2, 0.9, p.eye);
    // 领口别着的一张黄纸签
    poly(c, [[x - 7 + sway, y - 45], [x - 2 + sway, y - 46], [x - 2, y - 38], [x - 7, y - 37]], p.paper);
    R(c, x - 6 + sway, y - 42, 3, 1, p.accent);
    if (o.red || o.hunt) {
      // 红影里，鬼差的纸签上像被划了一道
      stroke(c, [[x - 7, y - 41], [x - 3, y - 38]], p.eye, 1.1, 0.9);
    }
  }

  // ---------- 12. 柴刀鬼：高大腐烂男尸，破旧沾泥风衣，右手拖着一把沉重生锈柴刀 ----------
  function drawChaidao(c, x, y, t, g, p, o) {
    var sway = Math.sin(t * 1.1) * 1.0;
    var raising = !!(o.hunt || (g && g.mode === 'attack'));
    O(c, x + 2, y + 11, 22, 6, 'rgba(0,0,0,0.58)');
    softGlow(c, x, y - 28, 48, o.red ? '145,25,20' : '22,26,20', 0.28);
    // 沉重沾泥靴子
    R(c, x - 11, y + 3, 8, 8, p.ink); R(c, x + 3, y + 3, 8, 8, p.ink);
    // 宽大破旧风衣：下摆残破滴着黑水，肩宽体肿
    c.fillStyle = p.ink;
    c.beginPath();
    c.moveTo(x - 16 + sway, y - 45);
    c.lineTo(x - 20, y + 6); c.lineTo(x - 12, y + 3); c.lineTo(x - 6, y + 9);
    c.lineTo(x + 2, y + 4); c.lineTo(x + 11, y + 9); c.lineTo(x + 19, y + 5);
    c.lineTo(x + 16 + sway, y - 45);
    c.closePath(); c.fill();
    // 翻领与风衣裂褶
    poly(c, [[x - 11 + sway, y - 45], [x - 4 + sway, y - 30], [x - 14 + sway, y - 34]], p.mid);
    poly(c, [[x + 11 + sway, y - 45], [x + 4 + sway, y - 30], [x + 14 + sway, y - 34]], p.mid);
    stroke(c, [[x - 1 + sway, y - 38], [x - 1, y + 4]], p.light, 1.3, 0.55);
    // 左臂僵直垂落
    c.fillStyle = p.ink;
    c.beginPath(); c.moveTo(x - 15 + sway, y - 43); c.lineTo(x - 22, y - 10); c.lineTo(x - 15, y - 9); c.lineTo(x - 11 + sway, y - 36); c.closePath(); c.fill();
    O(c, x - 18.5, y - 7, 3.8, 4.8, p.pale, 0.1);
    // 右臂与沉重锈迹柴刀（平时垂地拖行，踩中脚印触发媒介时高举过肩！）
    var hx = raising ? x + 20 : x + 19, hy = raising ? y - 48 : y - 8;
    c.fillStyle = p.ink;
    c.beginPath(); c.moveTo(x + 14 + sway, y - 43); c.lineTo(hx + 3, hy); c.lineTo(hx - 4, hy + 4); c.lineTo(x + 11 + sway, y - 34); c.closePath(); c.fill();
    O(c, hx, hy + 2, 4, 4.5, p.pale, -0.1);
    // 柴刀刀柄 + 宽阔锈迹刀身 + 血刃
    c.save();
    c.translate(hx, hy + 2);
    c.rotate(raising ? -1.15 : 0.42);
    R(c, -2, -2, 4, 12, '#4a3020'); // 木柄
    poly(c, [[-3, 9], [8, 11], [10, 34], [-4, 32]], p.paper); // 锈蚀厚背
    poly(c, [[4, 11], [8, 11], [10, 34], [5, 33]], raising ? '#e25444' : p.accent); // 血锈锋刃
    stroke(c, [[8, 11], [10, 34]], '#d8d2c6', 1.1, 0.72);
    c.restore();
    // 肿胀青灰头颅：歪着颈，半腐面容，浑浊空洞双眼
    R(c, x - 4 + sway, y - 50, 8, 7, p.pale);
    O(c, x + sway, y - 56, 8.6, 9.8, p.pale, 0.08);
    O(c, x - 3 + sway, y - 57, 2.3, 2.2, p.eye); O(c, x + 3.2 + sway, y - 57, 2.3, 2.2, p.eye);
    O(c, x + 2.5 + sway, y - 53, 2.4, 1.8, p.accent, 0.4); // 腐斑
    R(c, x - 3.2 + sway, y - 50.5, 6.4, 1.4, p.eye);
    if (raising) {
      // 踩中脚印触发媒介劈斩时的血红因果涟漪
      c.strokeStyle = 'rgba(235,62,48,0.68)'; c.lineWidth = 1.6;
      c.beginPath(); c.arc(x, y - 28, 28 + Math.sin(t * 14) * 5, 0, Math.PI * 2); c.stroke();
    }
  }

  // 柴刀劈中“媒介”后留下的肢解痕：斜向旧铁刀口 + 被打散的碎块；每多一截，碎片多一撮
  function drawSevered(c, kind, x, y, p, opt) {
    var n = Math.min(3, opt.severed | 0), t = opt.time || 0;
    for (var i = 0; i < n; i++) {
      var yy = y - 38 + i * 17;
      stroke(c, [[x - 19, yy + 9], [x + 19, yy - 10]], '#160807', 4.2, 0.42);
      stroke(c, [[x - 18, yy + 8], [x + 18, yy - 9]], p.pale, 1.5, 0.74);
      stroke(c, [[x - 15, yy + 8], [x + 14, yy - 6]], '#ffd9bd', 0.7, 0.55);
    }
    // 从鬼身上被砍下来的媒介碎块，慢慢往外浮
    for (var k = 0; k < n; k++) {
      var side = k % 2 ? 1 : -1;
      var fx = x + side * (27 + k * 8) + Math.sin(t * 1.7 + k * 2.1) * 3;
      var fy = y - 30 + k * 9 + Math.cos(t * 1.2 + k) * 3;
      c.save(); c.translate(fx, fy); c.rotate(side * 0.3 + Math.sin(t * 0.9 + k) * 0.2);
      if (kind === 'sheng') {
        c.strokeStyle = p.light; c.lineWidth = 2.2; c.lineCap = 'round';
        c.beginPath(); c.arc(0, 0, 5, 0.2, Math.PI * 1.7); c.stroke();
        O(c, 3, 3, 1.2, 2.4, p.accent, 0.4);
      } else if (kind === 'jing') {
        poly(c, [[-3, -5], [4, -2], [1, 5], [-4, 2]], p.pale);
        c.strokeStyle = p.accent; c.lineWidth = 0.8; c.beginPath(); c.moveTo(-2, -4); c.lineTo(2, 3); c.stroke();
      } else if (kind === 'guihua') {
        poly(c, [[-4, -5], [4, -4], [3, 5], [-2, 6]], p.light);
        poly(c, [[-2, -3], [2, -2], [1, 3], [-1, 3]], opt.red ? '#b64735' : '#8d3528');
      } else {
        poly(c, [[-4, -4], [2, -5], [4, 0], [1, 3], [-3, 4], [-5, 1]], k % 2 ? p.ink : p.mid);
        stroke(c, [[-3, -3], [2, -4]], p.pale, 0.8, 0.55);
      }
      c.restore();
      // 一点点往下滴的黑灰
      O(c, fx + 1, fy + 8 + ((t * 7 + k * 3) % 5), 0.8, 1.6, 'rgba(10,10,10,0.36)');
    }
  }

  function drawFigure(c, kind, x, y, opt) {
    opt = opt || {};
    if (!kind) kind = 'ying';
    var p = pal(kind, opt);
    var t = opt.time || 0, g = opt.g || null;
    c.save();
    if (opt.alpha != null) c.globalAlpha *= opt.alpha;
    if (opt.hunt) {
      // 追杀时脚下拖出的淡红残影（各鬼都有自己的形状，不再统一人形）
      c.save(); c.globalAlpha *= 0.22; c.translate(x - 11, y + 2); drawOne(c, kind, 0, 0, t, g, p, Object.assign({}, opt, { hunt: false })); c.restore();
      c.save(); c.globalAlpha *= 0.12; c.translate(x - 21, y + 4); drawOne(c, kind, 0, 0, t, g, p, Object.assign({}, opt, { hunt: false })); c.restore();
    }
    drawOne(c, kind, x, y, t, g, p, opt);
    if ((opt.severed || 0) > 0) drawSevered(c, kind, x, y, p, opt);
    c.restore();
  }
  function drawOne(c, kind, x, y, t, g, p, opt) {
    switch (kind) {
      case 'ku': drawKu(c, x, y, t, g, p, opt); break;
      case 'sheng': drawSheng(c, x, y, t, g, p, opt); break;
      case 'qiao': drawQiao(c, x, y, t, g, p, opt); break;
      case 'jing': drawJing(c, x, y, t, g, p, opt); break;
      case 'guiying': drawGuiying(c, x, y, t, g, p, opt); break;
      case 'paijian': drawPaijian(c, x, y, t, g, p, opt); break;
      case 'jiaoming': drawJiaoming(c, x, y, t, g, p, opt); break;
      case 'kesou': drawKesou(c, x, y, t, g, p, opt); break;
      case 'guihua': drawGuihua(c, x, y, t, g, p, opt); break;
      case 'guicha': drawGuicha(c, x, y, t, g, p, opt); break;
      case 'chaidao': drawChaidao(c, x, y, t, g, p, opt); break;
      default: drawYing(c, x, y, t, g, p, opt); break;
    }
  }

  // ---------- 非实体形态：影子 / 湿痕 / 杂音，仍带本鬼的形貌特征 ----------
  function drawManifest(c, kind, x, y, mode, opt) {
    opt = opt || {};
    var t = opt.time || 0, g = opt.g || null;
    var p = (opt.red ? RED : (mode === 'shadow' ? MONO : PAL[kind] || PAL.ying));
    if (mode === 'shadow') {
      // 只有影子时仍保留各鬼轮廓：绳是绳，画是画，镜中仍是个人
      softGlow(c, x, y - 18, 46, opt.red ? '125,23,18' : '0,0,0', 0.3);
      drawFigure(c, kind, x, y, { time: t, g: g, mono: true, alpha: 0.78, red: !!opt.red });
      return true;
    }
    if (mode === 'stain') {
      // 地上的湿痕 / 污迹：每个鬼留下不同的痕迹
      O(c, x + 1, y + 8, 23, 8, 'rgba(0,0,0,0.42)');
      O(c, x - 3, y + 8, 15, 5.2, 'rgba(12,16,19,0.62)');
      if (kind === 'ying') {
        poly(c, [[x - 27, y + 9], [x + 4, y + 2], [x + 13, y + 7], [x - 5, y + 13], [x - 22, y + 14]], 'rgba(4,6,8,0.7)');
        stroke(c, [[x + 7, y + 4], [x + 21, y + 8], [x + 26, y + 12]], p.light, 1.2, 0.35);
      } else if (kind === 'ku') {
        poly(c, [[x - 14, y + 2], [x - 4, y - 2], [x + 10, y + 2], [x + 17, y + 10], [x + 2, y + 13], [x - 14, y + 10]], 'rgba(185,195,190,0.36)');
        O(c, x - 2, y + 8, 5, 2.4, 'rgba(205,215,210,0.35)');
      } else if (kind === 'sheng') {
        for (var a = 0; a < 3; a++) { c.strokeStyle = 'rgba(135,78,52,0.72)'; c.lineWidth = 2.1; c.beginPath(); c.ellipse(x - 2 + a * 2, y + 8 + a, 16 - a * 2, 6 - a, 0.1, 0, Math.PI * 2); c.stroke(); }
        O(c, x + 12, y + 12, 5, 3, 'rgba(80,43,30,0.72)', 0.2);
      } else if (kind === 'qiao') {
        O(c, x - 7, y + 10, 5, 2.4, 'rgba(70,55,40,0.55)', 0.2); O(c, x + 3, y + 12, 4.4, 2, 'rgba(70,55,40,0.45)', -0.2);
        for (var qi = 0; qi < 3; qi++) { c.strokeStyle = 'rgba(210,200,180,' + (0.2 - qi * 0.04) + ')'; c.lineWidth = 1; c.beginPath(); c.arc(x - 2, y, 8 + qi * 8, 0, Math.PI * 2); c.stroke(); }
      } else if (kind === 'jing') {
        c.fillStyle = 'rgba(140,175,184,0.28)'; c.beginPath(); c.ellipse(x, y + 8, 15, 8, 0, 0, Math.PI * 2); c.fill();
        c.strokeStyle = 'rgba(200,230,235,0.36)'; c.lineWidth = 1; c.beginPath(); c.ellipse(x, y + 8, 15, 8, 0, 0, Math.PI * 2); c.stroke();
        stroke(c, [[x - 5, y + 4], [x - 8, y + 10]], 'rgba(220,240,242,0.4)', 1);
      } else if (kind === 'guiying') {
        for (var f = 0; f < 3; f++) { var qx = x - 10 + f * 9, qy = y + 7 + (f % 2) * 3; O(c, qx, qy, 2.4, 2, 'rgba(8,18,20,0.75)', 0.2); for (var d = 0; d < 3; d++) stroke(c, [[qx - 1.5 + d * 1.4, qy], [qx - 3 + d * 2.6, qy - 4]], 'rgba(8,18,20,0.7)', 0.9); }
      } else if (kind === 'paijian') {
        O(c, x - 1, y + 7, 5.6, 4.6, 'rgba(135,140,126,0.52)', 0.2);
        for (var pf = 0; pf < 4; pf++) stroke(c, [[x - 4 + pf * 2.4, y + 6], [x - 5 + pf * 3.2, y + 1]], 'rgba(135,140,126,0.48)', 1.2);
        stroke(c, [[x - 6, y + 9], [x - 10, y + 5]], 'rgba(135,140,126,0.46)', 1.2);
      } else if (kind === 'jiaoming') {
        O(c, x, y + 8, 10, 4.6, 'rgba(5,7,9,0.68)');
        for (var ji = 0; ji < 3; ji++) { c.strokeStyle = 'rgba(170,185,195,' + (0.25 - ji * 0.05) + ')'; c.lineWidth = 1; c.beginPath(); c.ellipse(x, y + 8, 12 + ji * 9, 5 + ji * 4, 0, 0, Math.PI * 2); c.stroke(); }
      } else if (kind === 'kesou') {
        for (var kd = 0; kd < 6; kd++) O(c, x - 12 + kd * 4.5, y + 7 + Math.sin(kd) * 3, 7, 3, 'rgba(95,100,90,0.36)', kd * 0.2);
        stroke(c, [[x - 8, y + 11], [x + 7, y + 5]], 'rgba(160,155,135,0.32)', 0.9);
      } else if (kind === 'guihua') {
        for (var gd = 0; gd < 4; gd++) { O(c, x - 12 + gd * 8, y + 8 + (gd % 2) * 2, 4.6, 2.6, 'rgba(105,38,28,0.55)', 0.1); O(c, x - 12 + gd * 8, y + 10 + (gd % 2) * 2, 1.2, 1, 'rgba(180,120,70,0.5)'); }
        stroke(c, [[x - 17, y + 5], [x + 16, y + 5]], 'rgba(160,125,72,0.42)', 1.6);
      } else if (kind === 'chaidao') {
        // 柴刀鬼：地面一道生铁拖痕 + 沾血重靴印
        stroke(c, [[x - 22, y + 6], [x + 18, y + 11]], 'rgba(130,52,38,0.62)', 2.4, 0.8);
        O(c, x - 7, y + 8, 6, 2.8, 'rgba(26,12,10,0.72)', 0.15); O(c, x + 7, y + 10, 6, 2.8, 'rgba(26,12,10,0.72)', -0.1);
      } else {
        // guicha：黑靴印与链子拖痕
        O(c, x - 8, y + 8, 5.5, 2.4, 'rgba(4,6,8,0.7)', 0.2); O(c, x + 5, y + 10, 5, 2.2, 'rgba(4,6,8,0.65)', -0.2);
        for (var ch = 0; ch < 5; ch++) { c.strokeStyle = 'rgba(155,155,140,0.42)'; c.lineWidth = 1; c.beginPath(); c.ellipse(x + 13 + ch * 3.4, y + 9 - ch * 0.6, 2, 1.4, 0.3, 0, Math.PI * 2); c.stroke(); }
      }
      return true;
    }
    if (mode === 'noise') {
      // 只有杂音/气息：保留该鬼最具辨识度的声源或气息
      O(c, x, y + 7, 14, 4, 'rgba(0,0,0,0.28)');
      var col = opt.red ? 'rgba(255,120,95,' : 'rgba(196,208,212,';
      if (kind === 'ying') {
        for (var yi = 0; yi < 5; yi++) { var yp = y - 8 - yi * 8 + Math.sin(t * 2 + yi) * 2; O(c, x + Math.sin(t * 2.4 + yi * 1.7) * 8, yp, 9 - yi * 1.1, 5 - yi * 0.6, 'rgba(4,7,9,' + (0.42 - yi * 0.055) + ')'); }
      } else if (kind === 'ku') {
        for (var ki = 0; ki < 4; ki++) { var kq = ((t * 0.55 + ki / 4) % 1); c.strokeStyle = (opt.red ? 'rgba(255,120,95,' : 'rgba(215,225,225,') + (0.26 * (1 - kq)) + ')'; c.lineWidth = 1.4; c.beginPath(); c.arc(x, y - 8, 7 + kq * 42, 0, Math.PI * 2); c.stroke(); }
        O(c, x, y - 10, 3, 6.5, 'rgba(220,228,225,0.22)');
      } else if (kind === 'sheng') {
        for (var si = 0; si < 4; si++) stroke(c, [[x - 21 + si * 4, y + 6 + si % 2 * 2], [x - 10 + si * 7, y - 2], [x + 3 + si * 5, y + 8], [x + 14 + si * 3, y + 2]], 'rgba(150,86,55,0.55)', 1.6, 0.8);
        O(c, x + 3, y + 6, 6, 7.5, 'rgba(130,75,48,0.35)', 0.15);
      } else if (kind === 'qiao') {
        for (var qi2 = 0; qi2 < 3; qi2++) { var qp = ((t * 1.25 + qi2 / 3) % 1); c.strokeStyle = (opt.red ? 'rgba(255,120,95,' : 'rgba(228,222,205,') + (0.32 * (1 - qp)) + ')'; c.lineWidth = 1.7; c.beginPath(); c.arc(x, y - 18, 10 + qp * 52, -0.9, 0.9); c.stroke(); }
        // 木门被敲时的尘屑
        for (var qd = 0; qd < 6; qd++) O(c, x + 10 + Math.sin(t * 3 + qd) * 10, y - 18 + Math.cos(t * 2 + qd) * 9, 1, 1, 'rgba(205,190,160,0.4)');
      } else if (kind === 'jing') {
        for (var jg = 0; jg < 5; jg++) { var jx = x - 16 + jg * 7 + Math.sin(t * 1.2 + jg) * 3; c.strokeStyle = 'rgba(190,225,235,' + (0.2 + 0.12 * Math.sin(t * 4 + jg)) + ')'; c.lineWidth = 1; c.beginPath(); c.moveTo(jx, y - 26 + jg * 4); c.lineTo(jx + 2, y - 2 + jg * 2); c.stroke(); }
      } else if (kind === 'guiying') {
        for (var gi2 = 0; gi2 < 4; gi2++) { var ga = -0.7 + gi2 * 0.42; c.strokeStyle = 'rgba(140,175,168,' + (0.24 + 0.12 * Math.sin(t * 7 + gi2)) + ')'; c.lineWidth = 1.1; c.beginPath(); c.arc(x, y - 14, 10 + gi2 * 5, ga, ga + 0.25); c.stroke(); }
        O(c, x - 10, y + 6, 2.2, 1.7, 'rgba(10,22,24,0.55)', 0.2); O(c, x + 8, y + 7, 2.4, 1.8, 'rgba(10,22,24,0.5)', -0.2);
      } else if (kind === 'paijian') {
        for (var pi2 = 0; pi2 < 3; pi2++) O(c, x + Math.sin(t * 1.5 + pi2) * 9, y - 20 - pi2 * 7 - ((t * 4 + pi2 * 4) % 9), 6 + pi2 * 1.6, 4.6 + pi2, 'rgba(185,190,178,0.15)');
      } else if (kind === 'jiaoming') {
        for (var jmi = 0; jmi < 4; jmi++) {
          var jq = ((t * 0.9 + jmi / 4) % 1); c.strokeStyle = (opt.red ? 'rgba(255,120,95,' : 'rgba(190,205,213,') + (0.28 * (1 - jq)) + ')'; c.lineWidth = 1.3;
          c.beginPath(); c.arc(x, y - 18, 8 + jq * 50, -0.85, 0.85); c.stroke(); c.beginPath(); c.arc(x, y - 18, 8 + jq * 50, Math.PI - 0.85, Math.PI + 0.85); c.stroke();
        }
        O(c, x + Math.sin(t * 2.2) * 1.6, y - 18, 2.6, 1.4 + 2.8 * Math.abs(Math.sin(t * 3)), 'rgba(3,5,7,0.8)', 0);
      } else if (kind === 'kesou') {
        for (var kci = 0; kci < 7; kci++) { var ka = kci * 1.9 + t * 0.4; O(c, x + Math.cos(ka) * (8 + kci * 1.2), y - 14 + Math.sin(ka * 1.2) * 10, 7 + kci % 3 * 3, 5 + kci % 2 * 3, 'rgba(100,105,94,0.2)', ka * 0.2); }
        for (var kd2 = 0; kd2 < 9; kd2++) O(c, x + Math.sin(kd2 * 3.7 + t * 1.2) * 22, y - 17 + Math.cos(kd2 * 2.3) * 13, 1, 1, 'rgba(190,185,165,0.4)');
      } else if (kind === 'guihua') {
        for (var gh2 = 0; gh2 < 3; gh2++) { O(c, x - 10 + gh2 * 10, y - 14 + Math.sin(t + gh2) * 4, 5, 3.4, 'rgba(126,60,35,0.3)', gh2 * 0.7); O(c, x - 9 + gh2 * 11, y - 4 + gh2 * 2, 1.3, 1.3, 'rgba(210,160,95,0.45)'); }
        O(c, x, y - 18, 15, 18, 'rgba(130,105,58,0.12)', 0);
      } else {
        for (var gci = 0; gci < 5; gci++) { var gx2 = x - 16 + gci * 8, gy2 = y - 2 + Math.sin(t * 2.3 + gci) * 3; c.strokeStyle = 'rgba(180,170,145,' + (0.32 - gci * 0.03) + ')'; c.lineWidth = 1.2; c.beginPath(); c.ellipse(gx2, gy2, 2.2, 3.4, gci * 0.6, 0, Math.PI * 2); c.stroke(); }
        poly(c, [[x + 12, y - 14], [x + 20, y - 16], [x + 21, y - 7], [x + 13, y - 5]], 'rgba(196,180,130,0.4)');
      }
      return true;
    }
    return false;
  }

  // ---------- 袭击瞬间的全屏演出（不靠像素级血腥，靠“它碰到你”的形与声） ----------
  var HIT_LINE = {
    ying: '后颈一凉——它一直在你背后。', ku: '哭声钻进耳朵里，像有人贴着你的脸。', sheng: '脚踝被什么勒紧了。',
    qiao: '咚。门开了。', jing: '镜子里那个你，笑了一下。', guiying: '一只青黑的小手抓住了你的脚踝。',
    paijian: '肩膀一沉。', jiaoming: '你应了一声。', kesou: '灰尘呛进喉咙里。', guihua: '画里的眼睛转向了你。', guicha: '名册上，你的名字被划了一道。',
    chaidao: '远处一刀落下——你身上的血口同时裂开了。'
  };
  function drawAttack(c, fx, VW, VH, t) {
    if (!fx) return;
    var kind = fx.kind || 'ying', p = Math.max(0, Math.min(1, fx.t / fx.dur));
    var a = Math.min(1, p * 16) * Math.min(1, (1 - p) * 3.4);
    if (a <= 0.002) return;
    var cx = VW / 2, cy = VH / 2;
    var col = { ying: '32,6,5', ku: '170,184,188', sheng: '130,62,37', qiao: '42,33,25', jing: '148,195,211', guiying: '20,62,64', paijian: '150,151,136', jiaoming: '128,144,154', kesou: '102,102,84', guihua: '115,52,28', guicha: '27,28,32', chaidao: '152,28,22' }[kind] || '80,20,18';
    c.save();
    // 边缘压暗 + 鬼种底色的短暂涌起
    var vg = c.createRadialGradient(cx, cy, 120, cx, cy, 590);
    vg.addColorStop(0, 'rgba(0,0,0,0)');
    vg.addColorStop(0.58, 'rgba(' + col + ',' + (0.13 * a) + ')');
    vg.addColorStop(1, 'rgba(' + col + ',' + (0.67 * a) + ')');
    c.fillStyle = vg; c.fillRect(0, 0, VW, VH);
    // 起始的白闪 / 反色冲击
    if (p < 0.16) { c.fillStyle = 'rgba(236,220,200,' + (0.16 * (1 - p / 0.16) * a) + ')'; c.fillRect(0, 0, VW, VH); }
    // 方向冲击线：从被袭击的方向来
    var ang = Math.atan2(fx.dy || 0, fx.dx || 0);
    c.save(); c.translate(cx, cy); c.rotate(ang);
    c.strokeStyle = 'rgba(' + col + ',' + (0.22 * a) + ')'; c.lineWidth = 2;
    for (var i = 0; i < 12; i++) {
      var q = (i - 5.5) * 0.145 + Math.sin(t * 13 + i) * 0.018;
      var r0 = 70 + (i % 3) * 35, r1 = 340 + (i % 4) * 70;
      c.beginPath(); c.moveTo(Math.cos(q) * r0, Math.sin(q) * r0); c.lineTo(Math.cos(q) * r1, Math.sin(q) * r1); c.stroke();
    }
    c.restore();
    if (kind === 'ying') {
      // 从上下边缘伸进来的两只巨大黑影手
      c.fillStyle = 'rgba(2,4,6,' + (0.82 * a) + ')';
      for (var s = 0; s < 2; s++) {
        var dir = s ? 1 : -1, bx = cx + dir * (86 + p * 50), by = s ? VH + 28 : -28;
        c.beginPath(); c.moveTo(bx - 136, by); c.quadraticCurveTo(bx - 90, by - dir * 76, bx - 42, by - dir * 100);
        c.quadraticCurveTo(bx - 15, by - dir * 176, bx + 24, by - dir * 150);
        c.quadraticCurveTo(bx + 42, by - dir * 108, bx + 62, by - dir * 102);
        c.lineTo(bx + 78, by - dir * 182); c.quadraticCurveTo(bx + 102, by - dir * 132, bx + 88, by - dir * 94);
        c.lineTo(bx + 142, by - dir * 116); c.quadraticCurveTo(bx + 130, by - dir * 70, bx + 92, by - dir * 60);
        c.lineTo(bx + 180, by); c.closePath(); c.fill();
      }
      stroke(c, [[cx - 34, cy - 44], [cx + 2, cy - 16], [cx - 12, cy + 10], [cx + 28, cy + 46]], 'rgba(238,222,200,' + (0.32 * a) + ')', 1.6);
      stroke(c, [[cx + 38, cy - 36], [cx + 8, cy - 5], [cx + 26, cy + 25]], 'rgba(238,222,200,' + (0.22 * a) + ')', 1.3);
    } else if (kind === 'ku') {
      // 白孝布一样的宽幅阴影从两侧抹过 + 哭声圈
      c.fillStyle = 'rgba(205,215,212,' + (0.16 * a) + ')';
      c.beginPath(); c.moveTo(-40, VH * 0.24); c.quadraticCurveTo(cx, VH * (0.08 + 0.06 * Math.sin(t * 4)), VW + 40, VH * 0.2); c.lineTo(VW + 40, VH * 0.48); c.quadraticCurveTo(cx, VH * (0.36 + 0.05 * Math.sin(t * 5)), -40, VH * 0.5); c.closePath(); c.fill();
      c.strokeStyle = 'rgba(216,226,226,' + (0.28 * a) + ')'; c.lineWidth = 1.6;
      for (var r = 0; r < 4; r++) { var q2 = ((p * 1.2 + r / 4) % 1); c.beginPath(); c.arc(cx, VH * 0.42, 50 + q2 * 320, 0, Math.PI * 2); c.stroke(); }
      c.fillStyle = 'rgba(4,6,8,' + (0.72 * a) + ')'; c.beginPath(); c.ellipse(cx + 148, VH * 0.42, 30 + 8 * Math.sin(t * 10), 58 + 20 * Math.abs(Math.sin(t * 7)), -0.16, 0, Math.PI * 2); c.fill();
    } else if (kind === 'sheng') {
      // 麻绳从画面四周绕进来、抽紧
      c.strokeStyle = 'rgba(115,59,37,' + (0.85 * a) + ')'; c.lineWidth = 5.2; c.lineCap = 'round';
      for (var sr = 0; sr < 4; sr++) {
        var rr = 150 - p * 80 + sr * 34;
        c.beginPath(); c.ellipse(cx + Math.sin(t * 5 + sr) * 22, cy + Math.cos(t * 4 + sr) * 14, rr * 1.35, rr * 0.62, sr * 0.52, 0, Math.PI * 2); c.stroke();
      }
      c.strokeStyle = 'rgba(203,132,88,' + (0.35 * a) + ')'; c.lineWidth = 1.2;
      for (var sr2 = 0; sr2 < 4; sr2++) { var rr2 = 150 - p * 80 + sr2 * 34; c.beginPath(); c.ellipse(cx + Math.sin(t * 5 + sr2) * 22, cy + Math.cos(t * 4 + sr2) * 14, rr2 * 1.35, rr2 * 0.62, sr2 * 0.52, 0, Math.PI * 2); c.stroke(); }
      c.strokeStyle = 'rgba(190,80,55,' + (0.8 * a) + ')'; c.lineWidth = 3.4;
      c.beginPath(); c.moveTo(0, cy + 20); c.quadraticCurveTo(cx, cy - 10, VW, cy - 26); c.stroke();
    } else if (kind === 'qiao') {
      // 门板横拍过来 + 三下叩击波纹
      c.fillStyle = 'rgba(17,13,10,' + (0.82 * a) + ')';
      c.fillRect(0, 0, VW * (0.28 + 0.24 * Math.min(1, p * 2.2)), VH);
      c.fillStyle = 'rgba(90,70,44,' + (0.35 * a) + ')';
      for (var wd = 0; wd < 5; wd++) c.fillRect(VW * (0.05 + wd * 0.04), 0, 1.4, VH);
      R(c, VW * 0.52, cy - 4, 46, 7, 'rgba(190,165,110,' + (0.6 * a) + ')');
      c.strokeStyle = 'rgba(228,221,202,' + (0.36 * a) + ')'; c.lineWidth = 2.2;
      for (var qr = 0; qr < 3; qr++) { var qq = ((p * 1.4 + qr / 3) % 1); c.beginPath(); c.arc(VW * 0.54, cy, 18 + qq * 190, -0.8, 0.8); c.stroke(); }
    } else if (kind === 'jing') {
      // 从屏幕中心裂开的玻璃；映出半张与你一样的脸
      var sx = cx, sy = cy + 4;
      c.strokeStyle = 'rgba(222,241,247,' + (0.7 * a) + ')'; c.lineWidth = 1.8;
      for (var cr = 0; cr < 13; cr++) {
        var ca = cr * 2.399 + 0.22, cr0 = 24 + (cr % 4) * 18, cr1 = 260 + (cr % 5) * 82;
        c.beginPath(); c.moveTo(sx + Math.cos(ca) * cr0, sy + Math.sin(ca) * cr0 * 0.72); c.lineTo(sx + Math.cos(ca + 0.08) * cr1, sy + Math.sin(ca + 0.08) * cr1 * 0.72); c.stroke();
      }
      c.strokeStyle = 'rgba(180,220,230,' + (0.28 * a) + ')'; c.lineWidth = 1;
      c.beginPath(); c.ellipse(sx, sy, 105 + p * 30, 74 + p * 20, 0.05, 0, Math.PI * 2); c.stroke();
      for (var sh = 0; sh < 7; sh++) { var sa = sh * 1.2 + t; poly(c, [[sx + Math.cos(sa) * 180, sy + Math.sin(sa) * 120], [sx + Math.cos(sa) * 180 + 16, sy + Math.sin(sa) * 120 + 4], [sx + Math.cos(sa) * 214, sy + Math.sin(sa) * 120 + 12], [sx + Math.cos(sa) * 196, sy + Math.sin(sa) * 120 - 6]], 'rgba(208,236,242,' + (0.18 * a) + ')'); }
      O(c, sx - 10, sy - 20, 5, 4, 'rgba(4,10,12,' + (0.9 * a) + ')'); O(c, sx + 18, sy - 22, 5, 4, 'rgba(4,10,12,' + (0.9 * a) + ')');
    } else if (kind === 'guiying') {
      // 青黑的小手印从四周爬进来
      for (var hp = 0; hp < 8; hp++) {
        var ha = hp * 1.9 + 0.4, hr = 300 - p * 70 + (hp % 3) * 26;
        var hx = cx + Math.cos(ha) * hr, hy = cy + Math.sin(ha) * hr * 0.62;
        O(c, hx, hy, 18, 13, 'rgba(5,16,18,' + (0.68 * a) + ')', ha);
        for (var hf = 0; hf < 4; hf++) { c.strokeStyle = 'rgba(5,16,18,' + (0.7 * a) + ')'; c.lineWidth = 5; c.lineCap = 'round'; c.beginPath(); c.moveTo(hx - 10 + hf * 7, hy); c.lineTo(hx - 16 + hf * 10, hy - 20 - hf * 2); c.stroke(); }
      }
      c.strokeStyle = 'rgba(134,175,168,' + (0.25 * a) + ')'; c.lineWidth = 1;
      for (var sc = 0; sc < 5; sc++) { c.beginPath(); c.arc(cx, cy, 140 + sc * 26, 0.2 + sc * 0.4, 0.5 + sc * 0.4); c.stroke(); }
    } else if (kind === 'paijian') {
      // 屏幕右肩位置按下一只发青的手印
      var hx2 = cx + 168, hy2 = cy - 6;
      O(c, hx2, hy2, 48, 58, 'rgba(186,190,176,' + (0.5 * a) + ')', 0.16);
      O(c, hx2 - 2, hy2 - 2, 30, 38, 'rgba(122,128,118,' + (0.36 * a) + ')', 0.16);
      for (var pf2 = 0; pf2 < 5; pf2++) {
        var fx2 = hx2 - 39 + pf2 * 19 + pf2 * pf2 * 0.7, fy2 = hy2 - 56 - (pf2 % 2) * 14;
        c.strokeStyle = 'rgba(190,194,180,' + (0.55 * a) + ')'; c.lineWidth = 13; c.lineCap = 'round';
        c.beginPath(); c.moveTo(hx2 - 24 + pf2 * 12, hy2 - 24); c.lineTo(fx2, fy2); c.stroke();
        O(c, fx2, fy2 - 2, 7, 8, 'rgba(56,40,54,' + (0.65 * a) + ')');
      }
      c.strokeStyle = 'rgba(235,225,205,' + (0.28 * a) + ')'; c.lineWidth = 2;
      for (var pl = 0; pl < 3; pl++) { c.beginPath(); c.moveTo(VW * 0.18, cy - 40 + pl * 32); c.lineTo(VW * 0.42, cy - 32 + pl * 32); c.stroke(); }
    } else if (kind === 'jiaoming') {
      // 看不见名字，只有声波、错位的脸和耳膜里的尖鸣
      for (var jq2 = 0; jq2 < 5; jq2++) {
        var jr = 60 + jq2 * 52 + p * 40;
        c.strokeStyle = 'rgba(198,212,218,' + (0.22 * a * (1 - jq2 * 0.14)) + ')'; c.lineWidth = 2 - jq2 * 0.2;
        c.beginPath(); c.ellipse(cx + 100, cy - 20, jr * 1.5, jr * 0.78, -0.2, 0, Math.PI * 2); c.stroke();
      }
      for (var hd = 0; hd < 3; hd++) {
        var dxh = cx - 230 + hd * 180, dyh = cy - 20 + (hd % 2) * 48;
        O(c, dxh, dyh, 40, 52, 'rgba(12,15,19,' + (0.4 * a * (0.5 + 0.5 * Math.sin(t * 9 + hd))) + ')', hd * 0.12);
        O(c, dxh - 14, dyh - 10, 5, 5, 'rgba(205,220,225,' + (0.35 * a) + ')', 0); O(c, dxh + 14, dyh - 10, 5, 5, 'rgba(205,220,225,' + (0.35 * a) + ')', 0);
        O(c, dxh, dyh + 18, 8 + 5 * Math.abs(Math.sin(t * 8 + hd)), 20 + 9 * Math.abs(Math.sin(t * 6 + hd)), 'rgba(2,4,6,' + (0.7 * a) + ')', 0);
      }
      c.strokeStyle = 'rgba(225,235,240,' + (0.32 * a) + ')'; c.lineWidth = 2;
      c.beginPath(); c.moveTo(cx + 100, 10); c.lineTo(cx + 100, VH - 10); c.stroke();
    } else if (kind === 'kesou') {
      // 灰尘与棉絮涌满画面 + 枯手从雾里抓出
      for (var kc = 0; kc < 16; kc++) {
        var ka2 = kc * 1.73 + t * 0.5, kr = 80 + (kc % 5) * 58 + p * 40;
        O(c, cx + Math.cos(ka2) * kr * 1.4, cy + Math.sin(ka2 * 1.2) * kr * 0.55, 48 + (kc % 4) * 22, 28 + (kc % 3) * 18, 'rgba(' + (kc % 3 ? '97,99,86' : '143,145,128') + ',' + (0.16 * a) + ')', ka2 * 0.2);
      }
      for (var kf = 0; kf < 4; kf++) {
        var kx = cx - 190 + kf * 112, ky = cy + (kf % 2) * 50;
        c.strokeStyle = 'rgba(159,164,148,' + (0.66 * a) + ')'; c.lineWidth = 8; c.lineCap = 'round';
        c.beginPath(); c.moveTo(kx, VH + 40); c.quadraticCurveTo(kx + 30, cy + 70, kx + 14, ky + 42); c.stroke();
        for (var kfing = 0; kfing < 3; kfing++) { c.lineWidth = 4; c.beginPath(); c.moveTo(kx + 10 + kfing * 4, ky + 44); c.lineTo(kx - 4 + kfing * 12, ky + 14 - kfing * 4); c.stroke(); }
      }
      for (var kcu = 0; kcu < 3; kcu++) { c.strokeStyle = 'rgba(205,200,178,' + (0.25 * a * (1 - kcu / 3)) + ')'; c.lineWidth = 1.6; c.beginPath(); c.arc(cx + 30, cy - 20, 50 + kcu * 70 + p * 30, -0.8, 0.8); c.stroke(); }
    } else if (kind === 'guihua') {
      // 暗红 / 赭石油彩像湿布一样抹过画面；画里的眼睛从边缘睁开
      c.save(); c.globalAlpha = a * 0.8;
      for (var pb = 0; pb < 4; pb++) {
        var yy = VH * (0.16 + pb * 0.2) + Math.sin(t * 2.2 + pb) * 26;
        c.strokeStyle = ['rgba(132,45,29,0.59)', 'rgba(92,61,32,0.55)', 'rgba(169,73,42,0.42)', 'rgba(62,42,28,0.62)'][pb];
        c.lineWidth = 34 + pb * 9; c.lineCap = 'round';
        c.beginPath(); c.moveTo(-40, yy + 40); c.quadraticCurveTo(cx - 80 + pb * 30, yy - 100, cx, yy); c.quadraticCurveTo(cx + 130, yy + 95, VW + 40, yy - 50); c.stroke();
      }
      for (var eb = 0; eb < 4; eb++) {
        var ex = eb % 2 ? VW - 136 : 136, ey = eb < 2 ? 118 : VH - 130;
        var eo = 0.55 + 0.35 * Math.sin(t * 3 + eb);
        O(c, ex, ey, 30, 13 + eo * 6, 'rgba(232,220,188,0.72)', eb === 1 ? 0.12 : -0.12);
        O(c, ex + Math.sin(t * 2 + eb) * 5, ey, 9, 10, 'rgba(12,8,6,0.95)', 0);
      }
      c.restore();
    } else if (kind === 'guicha') {
      // 铁链斜抽过画面；黄纸名册在正中翻开，名字被红笔划去
      c.strokeStyle = 'rgba(186,184,165,' + (0.75 * a) + ')'; c.lineWidth = 5; c.lineCap = 'round';
      for (var ck = 0; ck < 17; ck++) {
        var u = ck / 16, lx = -50 + u * (VW + 100), ly = 80 + u * (VH - 110) + Math.sin(u * 10 + p * 2) * 24;
        c.beginPath(); c.ellipse(lx, ly, 8, 15, -0.52 + Math.sin(u * 8) * 0.2, 0, Math.PI * 2); c.stroke();
      }
      // 名册
      c.save(); c.translate(cx, cy + 4); c.rotate(-0.06);
      poly(c, [[-128, -72], [-7, -86], [-7, 80], [-120, 88]], 'rgba(198,183,131,' + (0.9 * a) + ')');
      poly(c, [[7, -86], [128, -72], [120, 88], [7, 80]], 'rgba(183,168,118,' + (0.9 * a) + ')');
      R(c, -7, -86, 14, 166, 'rgba(30,20,13,' + (0.8 * a) + ')');
      for (var ln = 0; ln < 6; ln++) {
        stroke(c, [[-111, -58 + ln * 21], [-22, -66 + ln * 21]], 'rgba(35,28,19,' + (0.5 * a) + ')', 1.4, 0.9);
        stroke(c, [[22, -66 + ln * 21], [111, -58 + ln * 21]], 'rgba(35,28,19,' + (0.5 * a) + ')', 1.4, 0.9);
      }
      var sl = Math.min(1, p * 2);
      stroke(c, [[-98, 42], [-30, -12 + sl * 10]], 'rgba(168,44,33,' + (0.92 * a) + ')', 5);
      O(c, -22, 42, 15, 15, 'rgba(160,42,32,' + (0.8 * a) + ')', 0);
      c.restore();
    } else if (kind === 'chaidao') {
      // 柴刀鬼：斜贯全屏的沉重锈刀血裂斩痕 + 破碎的血红脚印媒介残影
      var sw = Math.min(1, p * 4.5);
      stroke(c, [[VW * 0.88, VH * 0.08], [VW * (0.88 - 0.76 * sw), VH * (0.08 + 0.82 * sw)]], 'rgba(18,4,4,' + (0.88 * a) + ')', 26);
      stroke(c, [[VW * 0.88, VH * 0.08], [VW * (0.88 - 0.76 * sw), VH * (0.08 + 0.82 * sw)]], 'rgba(220,42,34,' + (0.94 * a) + ')', 10);
      stroke(c, [[VW * 0.86, VH * 0.10], [VW * (0.86 - 0.72 * sw), VH * (0.10 + 0.78 * sw)]], 'rgba(255,216,184,' + (0.82 * a) + ')', 2.4);
      O(c, cx - 22, cy + 8, 16, 30, 'rgba(180,28,24,' + (0.34 * a) + ')', -0.2);
      O(c, cx + 22, cy - 8, 16, 30, 'rgba(180,28,24,' + (0.34 * a) + ')', 0.2);
    }
    // 袭击者的一句话：短、冷、不解释
    var line = HIT_LINE[kind] || '它碰到你了。';
    var la = Math.min(1, p * 8) * Math.min(1, (1 - p) * 3);
    c.font = '600 17px "Songti SC", "SimSun", serif'; c.textAlign = 'center'; c.textBaseline = 'middle';
    var tw = c.measureText(line).width + 46;
    c.fillStyle = 'rgba(4,6,8,' + (0.78 * la) + ')'; c.fillRect(cx - tw / 2, VH * 0.8 - 18, tw, 34);
    c.strokeStyle = 'rgba(178,126,72,' + (0.45 * la) + ')'; c.lineWidth = 1; c.strokeRect(cx - tw / 2 + 0.5, VH * 0.8 - 17.5, tw - 1, 33);
    c.fillStyle = 'rgba(236,225,205,' + la + ')'; c.fillText(line, cx, VH * 0.8 + 1);
    c.restore();
  }

  // 被拍肩时，搭在“你”肩上的那只手
  function drawShoulderHand(c, x, y, t) {
    O(c, x - 12, y - 3, 6.2, 5.4, 'rgba(188,193,178,0.9)', -0.25);
    for (var f = 0; f < 4; f++) {
      var fx = x - 15 + f * 2.7, fy = y - 6 - (f === 1 || f === 2 ? 2 : 0);
      c.strokeStyle = 'rgba(188,193,178,0.88)'; c.lineWidth = 2.1; c.lineCap = 'round';
      c.beginPath(); c.moveTo(fx, y - 2); c.quadraticCurveTo(fx - 2, fy, fx - 3 + f * 0.8, fy - 4); c.stroke();
    }
    c.strokeStyle = 'rgba(68,52,63,0.9)'; c.lineWidth = 1.2;
    c.beginPath(); c.moveTo(x - 15, y - 7); c.lineTo(x - 17, y - 10); c.stroke();
  }

  return { drawFigure: drawFigure, drawManifest: drawManifest, drawAttack: drawAttack, drawShoulderHand: drawShoulderHand, HIT_LINE: HIT_LINE };
})();
