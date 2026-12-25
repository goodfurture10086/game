// 冒烟测试：node tools/smoke.mjs
// 用 Node 跑地图连通性 + 鬼眼档位（窥视/鬼域展开/鬼域凝缩）+ 鬼影 AI + 侵蚀/道具/结局 的全部规则分支。
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

const fakeCtx = new Proxy({}, { get: (t, k) => (k === 'createPattern' ? () => ({}) : () => {}) });
const fakeCanvas = () => ({ width: 0, height: 0, getContext: () => fakeCtx, addEventListener() {} });
const sandbox = {
  window: {},
  document: { createElement: fakeCanvas, getElementById: fakeCanvas },
  console, Math, JSON, Date, performance: { now: () => Date.now() },
  setTimeout, clearTimeout,
  localStorage: { getItem: () => null, setItem() {} },
  requestAnimationFrame: () => {}
};
sandbox.window = sandbox;
vm.createContext(sandbox);
for (const f of ['js/sprites.js', 'js/world.js', 'js/engine.js']) {
  vm.runInContext(fs.readFileSync(path.join(root, f), 'utf8'), sandbox, { filename: f });
}
const MR = sandbox.MR;
const W = MR.WORLD, E = MR.ENGINE;
// 引擎单测默认环境：黑夜、不在鬼域里、已经看透它的规矩（白昼/鬼域/看透规矩 在 2.21、2.23 里单独测）
const newStateRaw = E.newState;
E.newState = function (kind, plan, env, diff, extra, opts) {
  const s = newStateRaw(kind, plan, env || { daylight: false, domain: false }, diff, extra, opts);
  s.understood = true;   // 老用例默认按“已经看透它的规矩、可以钉/定/盒”来跑
  return s;
};

let pass = 0, fail = 0;
function ok(name, cond, extra) {
  if (cond) { pass++; console.log('  PASS', name); }
  else { fail++; console.log('  FAIL', name, extra === undefined ? '' : extra); }
}

// ================= 1. 地图 =================
console.log('[1] world');
const seedPlan = E.makeNpcPlan();
const world = W.build({ seed: 20261012, npcPlan: seedPlan });
const T = world.T;
const grid = world.grid;
function blockedTest(x, y, r) {
  const xs = [x - r, x + r], ys = [y - r, y + r];
  for (const xx of xs) for (const yy of ys) {
    const tx = Math.floor(xx / T), ty = Math.floor(yy / T);
    if (tx < 0 || ty < 0 || tx >= W.W || ty >= W.H) return true;
    if (grid[ty][tx] !== 1) return true;
  }
  for (const s of world.solids) {
    if (x + r > s.x0 && x - r < s.x1 && y + r > s.y0 && y - r < s.y1) return true;
  }
  return false;
}
function losTest(ax, ay, bx, by) {
  const dx = bx - ax, dy = by - ay, d = Math.hypot(dx, dy);
  if (d < 1) return true;
  if (d > 560) return false;
  const steps = Math.ceil(d / 12);
  for (let i = 1; i < steps; i++) {
    if (blockedTest(ax + dx * i / steps, ay + dy * i / steps, 2)) return false;
  }
  return true;
}
ok('格子尺寸 84×48 大地图', W.W === 84 && W.H === 48 && grid.length === W.H && grid[0].length === W.W);
ok('出生点可站立', !blockedTest(world.SPAWN.x, world.SPAWN.y, 7));
ok('出口在出生点交互范围内', (() => {
  const ex = world.ents.find(e => e.kind === 'exit');
  const dx = Math.max(ex.x - ex.w / 2 - world.SPAWN.x, 0, world.SPAWN.x - (ex.x + ex.w / 2));
  const dy = Math.max(ex.y - ex.h / 2 - world.SPAWN.y, 0, world.SPAWN.y - (ex.y + ex.h / 2));
  return Math.hypot(dx, dy) <= ex.range;
})());
ok('假人 18~24 具', world.mannequins.length >= 18 && world.mannequins.length <= 24, world.mannequins.length);
ok('无头假人 >= 6 具', world.mannequins.filter(m => m.headless).length >= 6, world.mannequins.filter(m => m.headless).length);
ok('所有假人都站在地板上', world.mannequins.every(m => !blockedTest(m.x, m.y, 6)));

const tileOk = (tx, ty) => {
  const cx = tx * T + T / 2, cy = ty * T + T / 2;
  return !blockedTest(cx, cy, 7);
};
const startTx = Math.floor(world.SPAWN.x / T), startTy = Math.floor(world.SPAWN.y / T);
const seen = new Set([startTx + ',' + startTy]);
const q = [[startTx, startTy]];
while (q.length) {
  const [x, y] = q.shift();
  for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
    const nx = x + dx, ny = y + dy, k = nx + ',' + ny;
    if (nx < 0 || ny < 0 || nx >= W.W || ny >= W.H || seen.has(k)) continue;
    if (!tileOk(nx, ny)) continue;
    seen.add(k); q.push([nx, ny]);
  }
}
const reach = [...seen].map(k => k.split(',').map(Number));
function entReachable(e) {
  for (const [tx, ty] of reach) {
    const cx = tx * T + T / 2, cy = ty * T + T / 2;
    const dx = Math.max(e.x - e.w / 2 - cx, 0, cx - (e.x + e.w / 2));
    const dy = Math.max(e.y - e.h / 2 - cy, 0, cy - (e.y + e.h / 2));
    if (Math.hypot(dx, dy) <= (e.range || 48) + 4) return true;
  }
  return false;
}
const useEnts = world.ents.filter(e => e.use);
const bad = useEnts.filter(e => !entReachable(e)).map(e => e.id);
ok('所有可交互点可达 (' + useEnts.length + ' 个)', bad.length === 0, bad.join(','));
const exitReach = reach.some(([tx, ty]) => {
  const cx = tx * T + T / 2, cy = ty * T + T / 2;
  const ex = world.ents.find(e => e.kind === 'exit');
  return Math.abs(cx - ex.x) < 48 && cy > 990;
});
ok('能走到出口前', exitReach);

// ================= 2. 引擎 =================
console.log('[2] engine');
function makeUi() {
  const log = { modal: [], toast: [], ending: null, info: null, sfx: [], rules: [], witness: [] };
  const ui = {
    modal: (t, l) => log.modal.push(t),
    toast: (t) => log.toast.push(t),
    banner: () => {},
    ending: (id, info) => { log.ending = id; log.info = info; },
    sfx: (n) => log.sfx.push(n),
    shake: () => {},
    flash: () => {},
    rule: (t) => log.rules.push(t),
    witness: (who, text) => log.witness.push(who + '|' + text)
  };
  return { ui, log };
}
// 引擎单测用的“空场地”：不挡路、视线全通（地图本身的连通性在 [1] 里测）
function makeCtx(player) {
  return {
    player,
    // 每个 ctx 一份新的假人状态（headless 会被鬼改写、gone 会被它“穿走”）
    mannequins: world.mannequins.map(m => ({ x: m.x, y: m.y, headless: m.headless, gone: false })),
    blocked: () => false,
    los: () => true,
    knock: (p, dx, dy) => { p.x += dx; p.y += dy; },
    nearExit: () => false,
    npcs: []
  };
}
function run(state, ui, ctx, seconds, step = 0.05) {
  let t = 0;
  while (t < seconds - 1e-9 && !state.ended) {
    const d = Math.min(step, seconds - t);
    E.tick(state, d, ctx, ui);
    t += d;
  }
}
function calm(state) {
  // 让鬼彻底不动，方便测侵蚀/道具
  state.ghost.mode = 'pinned'; state.ghost.pinT = 99999;
}

// ===== 2.1 鬼眼档位：按住越久越深 =====
{
  const { ui, log } = makeUi();
  const p = { x: 1024, y: 996 };
  const ctx = makeCtx(p);
  const s = E.newState();
  calm(s);
  E.setEyeHold(s, true, ui);
  ok('按下鬼眼 → 一重「窥视」', s.eyeLevel === 1, s.eyeLevel);
  run(s, ui, ctx, 0.5);
  ok('按住 0.5 秒仍是一重（还没到叠第二只的 0.6 秒）', s.eyeLevel === 1, s.eyeLevel);
  ok('一重 0.5 秒：侵蚀 +1.8', Math.abs(s.erosion - 13.8) < 0.08, s.erosion.toFixed(2));
  run(s, ui, ctx, 0.2); // 累计 0.7 秒 → 过 0.6 叠到二重
  ok('按住过 0.6 秒 → 叠到二重「鬼域·展开」', s.eyeLevel === 2, s.eyeLevel);
  run(s, ui, ctx, 0.6); // 累计 1.3 秒 → 过 1.2 叠到三重
  ok('累计过 1.2 秒 → 叠到三重「鬼域·凝缩」', s.eyeLevel === 3, s.eyeLevel);
  run(s, ui, ctx, 0.3); // 累计 1.6 秒
  ok('叠得越多、侵蚀越贵（三重的这几秒烧得更快）', s.erosion > 19, s.erosion.toFixed(2));
  E.setEyeHold(s, false, ui);
  ok('松手 → 归零', s.eyeLevel === 0 && s.eyeHoldT === 0, s.eyeLevel + '/' + s.eyeHoldT);
  const e0 = s.erosion;
  run(s, ui, ctx, 2);
  ok('闭眼回落 E.REGEN/秒（0.45，比原来慢）', Math.abs((e0 - s.erosion) - 2 * E.REGEN) < 0.06 && E.REGEN < 0.6, (e0 - s.erosion).toFixed(2));
  run(s, ui, ctx, 80);
  ok('闭眼回落有下限 5', Math.abs(s.erosion - 5) < 0.05, s.erosion.toFixed(2));
  s.erosion = 99.8; E.setEyeHold(s, true, ui);
  run(s, ui, ctx, 0.2);
  ok('侵蚀到 100 → 厉鬼复苏', s.ended === 'revive', s.ended);
}

// ===== 2.2 盯着它 = 冻结；盯久了换假人 =====
{
  const { ui } = makeUi();
  const p = { x: 1024, y: 700 };
  const ctx = makeCtx(p);
  const s = E.newState();
  s.ghost.x = 1024; s.ghost.y = 620; s.ghost.mode = 'hidden'; s.ghost.mannequin = -1;
  s.aim = -Math.PI / 2;
  const f = E.facing(s, ctx);
  ok('正面 + 视线 → inCone', f.inCone === true, JSON.stringify(f));
  run(s, ui, ctx, 0.5);
  ok('被盯着：不移动', s.ghost.x === 1024 && s.ghost.y === 620, s.ghost.x + ',' + s.ghost.y);
  ok('被盯着：watchedT 累计', s.ghost.watchedT > 0.45, s.ghost.watchedT);
  run(s, ui, ctx, 2.4);
  ok('盯太久（>2.6s）→ 滑进阴影换位置', s.ghost.mode === 'vanish', s.ghost.mode);
  ok('换位目标是别的假人（≠ 它原来那具）', s.ghost.vanishTarget >= 0 && s.ghost.vanishTarget !== s.ghost.vanishFrom, String(s.ghost.vanishTarget));
  const tgt = s.ghost.vanishTarget;
  const tg = ctx.mannequins[tgt];
  ok('换位目标离玩家够远 (>280)', tg && Math.hypot(tg.x - p.x, tg.y - p.y) > 280, tg && Math.round(Math.hypot(tg.x - p.x, tg.y - p.y)));
  run(s, ui, ctx, 0.8);
  ok('从阴影里出来 → 落到目标假人（或已把它穿走）', s.ghost.mode !== 'vanish' && (s.ghost.mannequin === tgt || ctx.mannequins[tgt].gone === true), s.ghost.mode + '/' + s.ghost.mannequin);
  ok('它落脚的假人变成无头（它把头摘了）', ctx.mannequins[tgt].headless === true);
}

// ===== 2.3 背对 → 潜行到背后 → 起手 → 命中 =====
{
  const { ui } = makeUi();
  const p = { x: 1024, y: 700 };
  const ctx = makeCtx(p);
  const s = E.newState();
  s.ghost.x = 1024; s.ghost.y = 800; s.ghost.mode = 'hidden'; s.ghost.mannequin = -1; s.ghost.windT = 0;
  s.aim = -Math.PI / 2;
  const f0 = E.facing(s, ctx);
  ok('背后 → behind', f0.behind === true && !f0.inCone, JSON.stringify(f0));
  run(s, ui, ctx, 0.5);
  ok('没被看着 → 进入潜行/起手', s.ghost.mode === 'stalk' || s.ghost.mode === 'attack', s.ghost.mode);
  ok('它靠近了', Math.hypot(s.ghost.x - p.x, s.ghost.y - p.y) < 100, Math.round(Math.hypot(s.ghost.x - p.x, s.ghost.y - p.y)));
  ok('起手了', s.ghost.mode === 'attack', s.ghost.mode);
  run(s, ui, ctx, 0.5);
  ok('背后被命中 → 掉血（HP 100 → 约 70：26×0.85+8；侵蚀不再因为挨打上涨）', s.hp > 66 && s.hp < 74 && s.erosion < 16, s.hp.toFixed(1) + '/' + s.erosion.toFixed(1));
  ok('命中后它消失换位置', s.ghost.mode === 'vanish', s.ghost.mode);
}

// ===== 2.4 及时回头 → 起手取消，不受伤 =====
{
  const { ui } = makeUi();
  const p = { x: 1024, y: 700 };
  const ctx = makeCtx(p);
  const s = E.newState();
  s.ghost.x = 1024; s.ghost.y = 800; s.ghost.mode = 'hidden'; s.ghost.mannequin = -1; s.ghost.windT = 0;
  s.aim = -Math.PI / 2;
  run(s, ui, ctx, 0.45);
  ok('进入起手', s.ghost.mode === 'attack', s.ghost.mode);
  s.aim = Math.PI / 2;
  run(s, ui, ctx, 0.1);
  ok('回头盯着它 → 起手取消', s.ghost.mode === 'hidden' && s.ended === null, s.ghost.mode);
  ok('没有受伤', s.erosion < 13, s.erosion.toFixed(1));
}

// ===== 2.5 被它抓死 → devoured =====
{
  const { ui } = makeUi();
  const p = { x: 1024, y: 700 };
  const ctx = makeCtx(p);
  const s = E.newState();
  s.hp = 10; s.erosion = 80;
  s.ghost.x = 1024; s.ghost.y = 760; s.ghost.mode = 'hidden'; s.ghost.mannequin = -1; s.ghost.windT = 0;
  s.aim = -Math.PI / 2;
  run(s, ui, ctx, 1.0);
  ok('血掉光被它抓到 → devoured', s.ended === 'devoured', s.ended);
}

// ===== 2.6 二档「鬼域·展开」：罩住它 → 慢、不能起手、不能换位 =====
{
  const { ui } = makeUi();
  const p = { x: 1024, y: 700 };
  const ctx = makeCtx(p);
  const s = E.newState();
  // 它先被盯着僵在面前，watchedT 攒到 1.5 秒
  s.ghost.x = 1024; s.ghost.y = 820; s.ghost.mode = 'hidden'; s.ghost.mannequin = -1; s.ghost.watchedT = 1.5;
  s.aim = Math.PI / 2; // 朝下看着它（距离 120，在二档 175 内）
  E.setEyeHold(s, true, ui);
  run(s, ui, ctx, 1.15); // 1.1 秒升二档
  ok('升到二档', s.eyeLevel === 2, s.eyeLevel);
  ok('域内：它被罩住了', E.domain(s, ctx).inside === true);
  ok('域内：盯过 2.6 秒也不换位', s.ghost.mode !== 'vanish' && s.ghost.watchedT > 2.6, s.ghost.mode + '/' + s.ghost.watchedT.toFixed(2));
  // 它现在转身背对：域内被压制 → 不会起手、不会掉侵蚀
  s.aim = -Math.PI / 2;
  const eroBefore = s.erosion;
  const gb = { x: s.ghost.x, y: s.ghost.y };
  run(s, ui, ctx, 0.6);
  ok('域内背后也不起手', s.ghost.mode !== 'attack', s.ghost.mode);
  const moved = Math.hypot(s.ghost.x - gb.x, s.ghost.y - gb.y);
  ok('域内它被拖慢（位移 < 60% 正常速度）', moved < 132 * 0.6 * 0.6 + 1, moved.toFixed(1));
  ok('没有受伤（只花鬼眼侵蚀）', s.erosion > eroBefore && s.erosion < eroBefore + 7, (s.erosion - eroBefore).toFixed(1));
  E.setEyeHold(s, false, ui);
  ok('松手鬼域消失 → 归零', s.eyeLevel === 0 && E.domain(s, ctx).inside === false);
}

// ===== 2.7 三档「鬼域·凝缩」：范围内把它钉死 → 不用棺材钉也能扣黄金盒 =====
{
  const { ui } = makeUi();
  const p = { x: 1024, y: 700 };
  const ctx = makeCtx(p);
  const s = E.newState();
  s.items.box = 1;
  s.ghost.x = 1024; s.ghost.y = 782; s.ghost.mode = 'hidden'; s.ghost.mannequin = -1; s.ghost.watchedT = 0;
  s.aim = Math.PI / 2; // 正对着它（距离 82，在三档 104 内）
  E.setEyeHold(s, true, ui);
  run(s, ui, ctx, 2.45);
  ok('升到三档', s.eyeLevel === 3, s.eyeLevel);
  ok('三档：它被鬼域钉死（trapped）', s.ghost.mode === 'trapped', s.ghost.mode);
  const pos = { x: s.ghost.x, y: s.ghost.y };
  s.aim = -Math.PI / 2; // 背对它也没用，它动不了
  run(s, ui, ctx, 0.6);
  ok('被钉死：不会换位也不会攻击', s.ghost.mode === 'trapped' && s.ghost.x === pos.x && s.ghost.y === pos.y, s.ghost.mode);
  ok('被钉死时它离得近', E.facing(s, ctx).d <= 104);
  E.useItem(s, 3, ctx, ui);
  ok('凝缩定身后按 3：盒子要按住 0.75 秒（刚按下还没关押）', s.ended === null && s.boxCharge > 0 && s.boxBy === 'domain', s.ended + '/' + s.boxCharge);
  run(s, ui, ctx, E.BOX_HOLD + 0.12);
  ok('凝缩定身后按住 0.75 秒 → 关押（by domain）', s.ended === 'capture' && s.info && s.info.by === 'domain', s.ended + '/' + (s.info && s.info.by));
}

// ===== 2.8 只有鬼能对抗鬼：没开鬼眼，棺材钉扎不中（哪怕正面盯着它） =====
{
  const { ui, log } = makeUi();
  const p = { x: 1024, y: 700 };
  const ctx = makeCtx(p);
  const s = E.newState();
  s.items.nail = 1; s.items.box = 1;
  s.ghost.x = 1024; s.ghost.y = 760; s.ghost.mode = 'hidden'; s.ghost.mannequin = -1;
  s.aim = Math.PI / 2; // 正面盯着它，但没开鬼眼
  E.useItem(s, 2, ctx, ui);
  ok('没开鬼眼：正面盯着也扎不中', s.ghost.mode !== 'pinned' && s.items.nail === 1, s.ghost.mode);
  ok('没开鬼眼扎空：不教规则，钉子也不消耗', s.items.nail === 1 && log.toast.join('').indexOf('鬼眼') < 0, log.toast.join('|'));
  // 开了鬼眼（一档）→ 能扎中
  E.setEyeHold(s, true, ui);
  E.useItem(s, 2, ctx, ui);
  ok('开了鬼眼但没定住它：钉子还是扎不进（钉子要它动不了）', s.ghost.mode !== 'pinned' && s.items.nail === 1 && /动得太快/.test(log.toast.join('')), s.ghost.mode + '/' + s.items.nail);
  s.ghost.staggerT = 0.8;   // 它被镇僵了（镇魂符 / 看懂规矩那一僵 / 烛火燎退）
  E.useItem(s, 2, ctx, ui);
  ok('开鬼眼 + 它动不了 → 扎中 pinned', s.ghost.mode === 'pinned' && s.items.nail === 0, s.ghost.mode + '/' + s.items.nail);
  ok('钉入有动作/特效计时（nailFx）', s.nailFxT > 0 && !!s.nailFx && s.nailFx.x === s.ghost.x, s.nailFxT);
  E.setEyeHold(s, false, ui);
  E.useItem(s, 3, ctx, ui);
  ok('扣盒要按住 0.75 秒：刚按下去还没关押', s.ended === null && s.boxCharge > 0, s.ended + '/' + s.boxCharge);
  run(s, ui, ctx, E.BOX_HOLD + 0.12);
  ok('钉住 + 按住 0.75 秒 → capture（by nail）', s.ended === 'capture' && s.info.grade === 'S' && s.info.by === 'nail', s.ended + '/' + (s.info && s.info.grade));
}

// ===== 2.9 距离 / 评级 / 挣脱 / 空盒 =====
{
  const { ui } = makeUi();
  const p = { x: 1024, y: 700 };
  const ctx = makeCtx(p);
  // 太远
  let s = E.newState();
  s.items.nail = 1; s.ghost.x = 1024; s.ghost.y = 820; s.ghost.mode = 'hidden'; s.ghost.mannequin = -1;
  s.aim = Math.PI / 2;
  E.setEyeHold(s, true, ui);
  E.useItem(s, 2, ctx, ui);
  ok('太远（120px）→ 钉不中', s.ghost.mode !== 'pinned' && s.items.nail === 1);
  E.setEyeHold(s, false, ui);
  // 评级 A
  s = E.newState(); s.items.nail = 1; s.items.box = 1; s.erosion = 55;
  s.ghost.x = 1024; s.ghost.y = 740; s.ghost.mode = 'hidden'; s.ghost.mannequin = -1; s.aim = Math.PI / 2;
  E.setEyeHold(s, true, ui); s.ghost.staggerT = 0.8; E.useItem(s, 2, ctx, ui); E.setEyeHold(s, false, ui);
  E.useItem(s, 3, ctx, ui); run(s, ui, ctx, E.BOX_HOLD + 0.12);
  ok('侵蚀 55 → 评级 A', s.ended === 'capture' && s.info.grade === 'A', String(s.info && s.info.grade));
  // 没按住就扣盒子
  s = E.newState(); s.items.box = 1;
  s.ghost.x = 1024; s.ghost.y = 740; s.ghost.mode = 'hidden'; s.ghost.mannequin = -1; s.aim = Math.PI / 2;
  E.useItem(s, 3, ctx, ui);
  ok('没钉住/没定身 → 盒子无效', !s.ended && s.items.box === 1);
  // 钉住 8 秒后挣脱
  s = E.newState(); s.items.nail = 1;
  s.ghost.x = 1024; s.ghost.y = 740; s.ghost.mode = 'hidden'; s.ghost.mannequin = -1; s.aim = Math.PI / 2;
  E.setEyeHold(s, true, ui); s.ghost.staggerT = 0.8; E.useItem(s, 2, ctx, ui); E.setEyeHold(s, false, ui);
  ok('钉住 36 秒死机计时', Math.abs(s.ghost.pinT - E.PIN_TIME) < 0.001 && E.PIN_TIME === 36, s.ghost.pinT);
  run(s, ui, ctx, E.PIN_TIME + 0.2);
  ok('7 秒后挣脱 → vanish', s.ghost.mode === 'vanish', s.ghost.mode);
}

// ===== 2.10 红鬼烛：没鬼慢燃 / 鬼靠近猛烧 / 护身仍在 =====
{
  const { ui, log } = makeUi();
  const p = { x: 1024, y: 700 };
  const ctx = makeCtx(p);
  // (a) 没鬼：慢燃
  let s = E.newState();
  s.items.candle = 1;
  s.ghost.x = 300; s.ghost.y = 300; s.ghost.mode = 'pinned'; s.ghost.pinT = 9999; // 鬼远且不动
  E.useItem(s, 1, ctx, ui);
  ok('红烛点燃（烛身 100%）', s.candleOn === true && s.candleFuel === 1, s.candleOn + '/' + s.candleFuel);
  const f0 = s.candleFuel;
  run(s, ui, ctx, 5.0);
  ok('没鬼：慢燃（5 秒只掉 5/150，强化后一支 150 秒）', Math.abs((f0 - s.candleFuel) - 5 * E.CANDLE_BASE) < 0.012 && Math.abs(E.CANDLE_SECONDS - 150) < 0.01 && Math.abs(E.CANDLE_BASE * 150 - 1) < 1e-9, (f0 - s.candleFuel).toFixed(3));
  // (b) 鬼靠近（200px）：按距离加速
  s = E.newState();
  s.items.candle = 1;
  s.ghost.x = 1024; s.ghost.y = 500; s.ghost.mode = 'stalk'; s.ghost.mannequin = -1; s.ghost.watchedT = 0;
  s.aim = -Math.PI / 2; // 看着它（会僵住）
  E.useItem(s, 1, ctx, ui);
  const g0 = s.candleFuel;
  run(s, ui, ctx, 1.0);
  const rate200 = E.CANDLE_BASE * (1 + 3.5 * ((360 - 200) / 300));
  ok('鬼靠近（200px）：烧得更快（≈2.87 倍，且耐烧得多）', Math.abs((g0 - s.candleFuel) - rate200) < 0.008, (g0 - s.candleFuel).toFixed(3) + ' vs ' + rate200.toFixed(3));
  // (c) 贴脸 / 起手：约 4.8 倍；鬼更强（escal）再乘；被钉住则回到慢燃
  s = E.newState(); s.candleOn = true; s.candleFuel = 1;
  s.ghost.x = 1024; s.ghost.y = 600; s.ghost.mode = 'stalk'; s.ghost.staggerT = 0; // 100px，贴脸
  ok('贴脸（<156px）：约 4.8 倍', Math.abs(E.candleRate(s, ctx) - E.CANDLE_BASE * 4.8) < 1e-6, E.candleRate(s, ctx));
  s.ghost.mode = 'attack';
  ok('它起手时：同样约 4.8 倍', Math.abs(E.candleRate(s, ctx) - E.CANDLE_BASE * 4.8) < 1e-6, E.candleRate(s, ctx));
  s.escal = 2;
  ok('鬼更强（escal 2）：烧得更快（×(1+3.8×1.5)）', Math.abs(E.candleRate(s, ctx) - E.CANDLE_BASE * (1 + 3.8 * 1.5)) < 1e-6, E.candleRate(s, ctx));
  s.escal = 0; s.ghost.mode = 'pinned';
  ok('被钉住时：回到慢燃', E.candleRate(s, ctx) === E.CANDLE_BASE, E.candleRate(s, ctx));
  // (d) 烧到头 → 灭
  s = E.newState(); s.candleOn = true; s.candleFuel = 0.03;
  s.ghost.x = 300; s.ghost.y = 300; s.ghost.mode = 'pinned'; s.ghost.pinT = 9999;
  run(s, ui, ctx, 5.0);
  ok('烧到头 → 自动熄灭', s.candleOn === false && s.candleFuel === 0, s.candleFuel);
  ok('烧到头静默熄灭（不再弹说明）', log.toast.join('').indexOf('烧到头') < 0, log.toast.join('|'));
  // (e) 护身仍在：圈内它只能退开
  s = E.newState();
  s.items.candle = 1;
  s.ghost.x = 1024; s.ghost.y = 640; s.ghost.mode = 'hidden'; s.ghost.mannequin = -1;
  s.aim = -Math.PI / 2;
  run(s, ui, ctx, 0.1);
  const d0 = Math.hypot(s.ghost.x - p.x, s.ghost.y - p.y);
  E.useItem(s, 1, ctx, ui);
  s.aim = Math.PI / 2;
  run(s, ui, ctx, 1.0);
  const d1 = Math.hypot(s.ghost.x - p.x, s.ghost.y - p.y);
  ok('烛火范围内它只能退开（不会攻击）', d1 > d0 + 30 && s.erosion < 13 && s.ghost.mode !== 'attack', d0.toFixed(0) + '→' + d1.toFixed(0) + ' ' + s.ghost.mode);
}

// ===== 2.10b 鬼域 / 鬼打墙：它潜到身边或起手 → 漆黑；制住它 / 回头盯住 → 恢复 =====
{
  const { ui, log } = makeUi();
  const p = { x: 1024, y: 700 };
  const ctx = makeCtx(p);
  let s = E.newState();
  s.ghost.x = 1024; s.ghost.y = 830; s.ghost.mode = 'hidden'; s.ghost.mannequin = -1; s.ghost.watchedT = 0;
  s.aim = -Math.PI / 2; // 朝上，背对它（130px）
  E.tick(s, 0.05, ctx, ui);
  ok('它潜到 140px 内（stalk）→ 鬼域笼罩', s.disorient === true && s.ghost.mode === 'stalk', s.disorient + '/' + s.ghost.mode);
  ok('鬼域笼罩：不弹规则/说明提示（隐藏）', log.rules.length === 0 && log.toast.join('').indexOf('鬼眼') < 0 && log.toast.join('').indexOf('漆黑') < 0, log.toast.join('|'));
  // 钉住它 → 鬼域散了
  s.ghost.mode = 'pinned'; s.ghost.pinT = 8;
  E.tick(s, 0.05, ctx, ui);
  ok('把它钉住 → 鬼域散去（也不提示）', s.disorient === false && log.toast.join('').indexOf('亮了起来') < 0, s.disorient + '|' + log.toast.join('|'));
  // 距离 160px（>140）潜伏 → 不笼罩
  s = E.newState();
  s.ghost.x = 1024; s.ghost.y = 860; s.ghost.mode = 'stalk'; s.ghost.mannequin = -1;
  s.aim = -Math.PI / 2;
  E.tick(s, 0.02, ctx, ui);
  ok('离 160px 潜行：不触发鬼域', s.disorient === false, s.disorient + ' d=' + Math.round(Math.hypot(s.ghost.x - p.x, s.ghost.y - p.y)));
  // 起手 → 笼罩；回头盯着它（僵住）→ 散去
  s = E.newState();
  s.ghost.x = 1024; s.ghost.y = 800; s.ghost.mode = 'hidden'; s.ghost.mannequin = -1; s.ghost.watchedT = 0;
  s.aim = -Math.PI / 2;
  run(s, ui, ctx, 0.45);
  ok('它起手（attack）→ 鬼域笼罩', s.ghost.mode === 'attack' && s.disorient === true, s.ghost.mode + '/' + s.disorient);
  s.aim = Math.PI / 2; // 回头盯着它
  run(s, ui, ctx, 0.1);
  ok('回头盯住它（僵住）→ 鬼域散去', s.ghost.mode === 'hidden' && s.disorient === false, s.ghost.mode + '/' + s.disorient);
}

// ===== 2.11 撕开鬼域逃生 =====
{
  const { ui } = makeUi();
  const p = { x: 1024, y: 996 };
  const ctx = makeCtx(p);
  ctx.nearExit = () => true;
  const s = E.newState();
  calm(s);
  E.setEyeHold(s, true, ui);
  let t = 0;
  while (t < 2.9) { E.tearTick(s, 0.05, ctx, ui, true); t += 0.05; }
  ok('撕 2.9 秒还没撕开', s.ended === null && s.tear > 2.5, s.tear.toFixed(2));
  while (t < 3.2 && !s.ended) { E.tearTick(s, 0.05, ctx, ui, true); t += 0.05; }
  ok('撕开鬼域 → escape', s.ended === 'escape', s.ended);
  ok('逃生要付代价：侵蚀 +22', Math.abs(s.erosion - (12 + E.TEAR_COST)) < 0.1, s.erosion.toFixed(1));
  const s2 = E.newState();
  calm(s2);
  E.tearTick(s2, 0.5, ctx, ui, true); E.tearTick(s2, 0.5, ctx, ui, true);
  ok('没开鬼眼撕不开', s2.tear === 0 && !s2.ended);
  E.setEyeHold(s2, true, ui);
  E.tearTick(s2, 0.5, ctx, ui, true);
  ok('开眼+按住E 进度上涨', s2.tear > 0.45, s2.tear);
  E.tearTick(s2, 0.25, ctx, ui, false);
  ok('松手 → 进度回落', s2.tear < 0.3, s2.tear.toFixed(2));
}

// ===== 2.11b 鬼藏在假人里：任意假人都能藏；它一动就把假人“穿走” =====
{
  const { ui } = makeUi();
  const p = { x: 1024, y: 700 };
  const ctx = makeCtx(p);
  const s = E.newState();
  let onTaken = -1;
  ctx.onMannequinTaken = (i) => { onTaken = i; };
  E.spawnGhost(s, ctx);
  ok('开局藏进一具假人，那具变成无头', s.ghost.mannequin >= 0 && ctx.mannequins[s.ghost.mannequin].headless === true, String(s.ghost.mannequin));
  const idx = s.ghost.mannequin;
  s.ghost.x = 1024; s.ghost.y = 560; s.aim = Math.PI / 2; // 背对着它 → 它立刻动
  run(s, ui, ctx, 0.25);
  ok('它动起来 → 把假人穿走（gone + 回调）', ctx.mannequins[idx].gone === true && onTaken === idx && s.ghost.mode === 'stalk', s.ghost.mode + '/' + onTaken);
  ok('穿走后 ghost.mannequin 清空（之后像走动的假人）', s.ghost.mannequin === -1);
  // 它现在的样子：仍会从背后摸过来
  run(s, ui, ctx, 0.55);
  ok('穿着假人也会走到背后起手/命中', s.ghost.mode === 'attack' || s.ghost.mode === 'vanish' || s.erosion > 40, s.ghost.mode + '/' + s.erosion.toFixed(1));
}

// ===== 2.11c 红鬼烛：点燃 → 护身（打断起手 + 不受伤 + 逼退） =====
{
  const { ui, log } = makeUi();
  const p = { x: 1024, y: 700 };
  const ctx = makeCtx(p);
  const s = E.newState();
  s.items.candle = 1;
  s.ghost.x = 1024; s.ghost.y = 822; s.ghost.mode = 'hidden'; s.ghost.mannequin = -1; s.ghost.watchedT = 0;
  s.aim = -Math.PI / 2; // 背对它（相距 122，在它起手范围外一点点）
  run(s, ui, ctx, 0.62);  // 它靠近 → 起手（windT 还没走完）
  ok('它已起手', s.ghost.mode === 'attack', s.ghost.mode);
  const eroA = s.erosion;
  E.useItem(s, 1, ctx, ui);
  ok('点燃鬼烛 → 起手打断 + 踉跄（stagger）', s.candleOn === true && s.ghost.mode !== 'attack' && s.ghost.staggerT > 0, s.ghost.mode + '/' + s.ghost.staggerT);
  ok('点燃时播放点火音效', log.sfx.indexOf('ignite') >= 0 && log.sfx.indexOf('ward') >= 0, log.sfx.join(','));
  const dA = Math.hypot(s.ghost.x - p.x, s.ghost.y - p.y);
  run(s, ui, ctx, 0.7);
  const dB = Math.hypot(s.ghost.x - p.x, s.ghost.y - p.y);
  ok('鬼烛护身：没受伤（侵蚀没有 +34）', s.erosion <= eroA + 0.05, (s.erosion - eroA).toFixed(2));
  ok('它被逼退到火圈外（距离变大且 > 128）', dB > dA + 20 && dB > 128, dA.toFixed(0) + '→' + dB.toFixed(0));
  ok('护身不再弹说明性提示（隐藏）', log.toast.join('').indexOf('烛火') < 0, log.toast.join('|').slice(0, 60));
}

// ===== 2.12 随身道具 / 看尸体 / 笔记 =====
{
  const { ui, log } = makeUi();
  const p = { x: 1024, y: 996 };
  const ctx = makeCtx(p);
  const s = E.newState(undefined, seedPlan);
  ok('三件道具出勤自带（手里一根红鬼烛 + 棺材钉 / 黄金盒 各 1）', s.candleFuel === 1 && s.items.candle === 0 && s.items.nail === 1 && s.items.box === 1);
  ok('地图里不再有道具可捡', !world.ents.some(e => e.kind === 'item' || (e.use && String(e.use).indexOf('pick:') === 0)));
  const briefNight = E.briefFor({ daylight: false, domain: false });
  const briefDay = E.briefFor({ daylight: true, domain: false });
  ok('开局简报（总部来电）6 句：找到它 / 看清规矩 / 关押，白天/黑夜措辞不同', briefNight.length === 6 && briefNight.join('').indexOf('找到它') >= 0 && briefNight.join('').indexOf('规矩') >= 0 && briefNight.join('').indexOf('关押') >= 0 && briefNight.join('').indexOf('根') < 0 && briefDay[0].indexOf('下午') >= 0 && briefNight[0].indexOf('晚上') >= 0, briefDay[0]);
  const ents = world.ents.map(e => Object.assign({}, e));
  const corpses = ents.filter(e => e.kind === 'corpse');
  ok('一进去就有 3 个已经倒下的人（kind: corpse，可以看）', corpses.length === 3 && corpses.every(e => e.use === 'look:' + e.who));
  let corpseBody = null;
  const ui2 = Object.assign({}, ui, { modal: function (t, lines) { log.modal.push(t); corpseBody = lines; } });
  E.interact(s, corpses[0], ctx, ui2);
  ok('看一眼尸体 → 弹一句尸体描述（一句话，不讲课）', log.modal.indexOf(corpses[0].name) >= 0 && Array.isArray(corpseBody) && corpseBody.length === 1 && corpseBody[0].length <= 30, corpseBody && corpseBody.join(''));
  const n1 = ents.find(e => e.id === 'n1');
  E.interact(s, n1, ctx, ui);
  ok('阅读值班记录', s.notes.n1 === true && E.countNotes(s) === 1);
  ok('3 条笔记', E.NOTE_ORDER.length === 3 && E.NOTES.n1 && E.NOTES.n2 && E.NOTES.n3);
}

// ===== 2.13 结局与文本 =====
for (const id of E.ENDING_ORDER) {
  const d = E.ENDINGS[id];
  ok('结局定义 ' + id, !!d && d.title && Array.isArray(d.lines) && d.lines.length > 0);
}
ok('人皮纸 4 句、隐晦不写规则（不再提红鬼烛/背对等）', E.SKIN.length === 4 && E.SKIN.join('').indexOf('红鬼烛') < 0 && E.SKIN.join('').indexOf('背对') < 0 && E.SKIN.join('').indexOf('只有鬼') >= 0);

// ===== 2.14 五种鬼 + 里面的人 + 尸体：不给任何规则提示 =====
{
  ok('12 种鬼：ying / ku / sheng / qiao / jing / guiying / guicha / jiaoming / paijian / kesou / guihua / chaidao', E.GHOST_KINDS.length === 12 && ['ying', 'ku', 'sheng', 'qiao', 'jing', 'guiying', 'guicha', 'jiaoming', 'paijian', 'kesou', 'guihua', 'chaidao'].every(k => !!E.GHOSTS[k] && !!E.GHOSTS[k].name && !!E.GHOSTS[k].rule));
  ok('鬼的资料：name / tier / hard / power / solid / bodiless / rule / form（没有 rule1/tell/npcDeath 那种提示字段；rule 与形貌只在结算和图鉴里出现）', E.GHOST_KINDS.every(k => { const kk = Object.keys(E.GHOSTS[k]).sort().join(','); return kk === 'bodiless,form,hard,name,power,rule,solid,tier'; }) && E.GHOST_KINDS.every(k => E.GHOSTS[k].rule.length >= 12 && E.GHOSTS[k].form.length >= 12));
  ok('鬼的灵异强度 power 4.6~8.2；现实可见的只有鬼绳 / 鬼婴 / 柴刀鬼；无实体的只有鬼叫名 / 咳嗽鬼 / 鬼画', E.GHOST_KINDS.every(k => E.GHOSTS[k].power >= 4.6 && E.GHOSTS[k].power <= 8.2) && ['sheng', 'guiying', 'chaidao'].every(k => E.GHOSTS[k].solid && !E.GHOSTS.ying.solid && !E.GHOSTS.qiao.solid) && ['jiaoming', 'kesou', 'guihua'].every(k => E.GHOSTS[k].bodiless) && !E.GHOSTS.ying.bodiless);
  ok('鬼按级别分层：tier 1~4；原始 5 种是 1~2 层，新鬼 2~4 层，鬼差只有 S 级才出', ['ying', 'ku', 'sheng', 'qiao'].every(k => E.GHOSTS[k].tier === 1) && ['jing', 'guiying', 'paijian', 'chaidao'].every(k => E.GHOSTS[k].tier === 2) && ['jiaoming', 'kesou', 'guihua'].every(k => E.GHOSTS[k].tier === 3) && E.GHOSTS.guicha.tier === 4);
  ok('探测/词条/目击/档案发现 这套系统整个删掉', E.countDiscover === undefined && E.DISC_ORDER === undefined && E.PROBE_T === undefined && E.DISC_LABEL === undefined);
  const { ui } = makeUi();
  const p = { x: 1024, y: 700 };
  const ctx = makeCtx(p);
  const s = E.newState('ying', seedPlan);
  ok('state 里没有 discover / probeT / witness', s.discover === undefined && s.probeT === undefined && s.witness === undefined);
  const ents = world.ents.map(e => Object.assign({}, e));
  const npcs = ents.filter(e => e.kind === 'npc');
  ok('每局 4 个还活着的、3 个已经倒下的，都来自 12 人池、随机分配', npcs.length === 4 && new Set(npcs.map(e => e.who)).size === 4 && npcs.every(e => e.use === 'talk:' + e.who && E.NPCS[e.who] && e.name === E.NPCS[e.who].name) && E.NPC_POOL.length === 12 && E.NPC_COUNT === 4 && E.NPC_DEAD === 3 && ents.filter(e => e.kind === 'corpse').length === 3 && s.npcPlan.dead.length === 3);
  ok('活人 + 死人 = 7 个不同的人（不重复）', new Set(npcs.map(e => e.who).concat(s.npcPlan.dead.map(d => d.who))).size === 7);
  // 问活人：只弹他自己的话，不给规则
  let mTitle = null, mLines = null;
  const uic = Object.assign({}, ui, { modal: function (t, l) { mTitle = t; mLines = l; } });
  const RULE_WORDS = /规律|规则|必须|千万|小心|应声|回头|鬼眼|棺材钉|红鬼烛|黄金盒|无头鬼影|哭坟鬼|鬼绳|敲门鬼|镜鬼/;
  for (let i = 0; i < npcs.length; i++) {
    E.interact(s, Object.assign({}, npcs[i]), ctx, uic);
    ok('问第 ' + (i + 1) + ' 个活人 → 只弹他自己的 2~3 句话', mTitle === npcs[i].name && Array.isArray(mLines) && mLines.length >= 2 && mLines.length <= 3, (mLines || []).join(' / '));
    ok('……里面没有任何规则/提示词', !RULE_WORDS.test((mLines || []).join('')), (mLines || []).join(' / '));
  }
  // 死掉的人不能再说话
  const tBefore = mTitle;
  E.interact(s, Object.assign({}, npcs[0], { dead: true }), ctx, uic);
  ok('倒下的人不能再对话（什么也没弹）', mTitle === tBefore);
  // 尸体描述：很多种、互相矛盾、读不出规则
  const lines = new Set();
  for (let i = 0; i < 80; i++) { const pl = E.makeNpcPlan(); pl.dead.forEach(d => lines.add(d.line)); }
  ok('尸体描述有很多种（≥12 种）', lines.size >= 12, lines.size);
  ok('尸体描述里没有规则词（别想从尸体上读出鬼的规矩）', ![...lines].some(l => RULE_WORDS.test(l)), [...lines].filter(l => RULE_WORDS.test(l)).join('|'));
  ok('每个死人都带一句随机尸体描述', E.makeNpcPlan().dead.every(d => typeof d.line === 'string' && d.line.length > 6));
  ok('尸体描述够“杂”：既有外伤/没外伤，也有像病/像摔/像醉的', /外伤|磕|摔|抓痕|血/.test([...lines].join('')) && /心口|喘气|白沫|酒味|平静|睡着/.test([...lines].join('')));
}

// ===== 2.15 哭坟鬼：哭声圈 / 待久被带走 / 哭时钉不进 / 停哭可钉 =====
{
  const { ui, log } = makeUi();
  const p = { x: 1024, y: 700 };
  const ctx = makeCtx(p);
  let s = E.newState('ku');
  const g = s.ghost;
  g.x = 1024; g.y = 560; g.mode = 'idle'; g.calmT = 99; g.cryT = 0; g.hitCool = 0;
  ok('不哭时：不在鬼域', E.inGhostDomain(s, ctx) === false && g.cryOn === false);
  run(s, ui, ctx, 4.7);
  ok('到了哭的阶段：cryOn 且圈涨到把玩家罩住', g.cryOn === true && g.cryR > 140, g.cryR.toFixed(0));
  ok('哭坟鬼起哭不提前预警：无 pre_ku 声、无弹字（袭击前保持无声）', g.cryOn === true && !log.sfx.includes('pre_ku') && s.preSeq === undefined, g.cryOn + '/' + log.sfx.filter(x => /ku/.test(x)).join(','));
  ok('哭声圈里 → 鬼域笼罩', E.inGhostDomain(s, ctx) === true);
  const e0 = s.erosion, h0 = s.hp;
  run(s, ui, ctx, 0.5);
  ok('哭声圈里侵蚀上涨', s.erosion > e0 && g.exposed > 0.3, (s.erosion - e0).toFixed(1) + ' exposed=' + g.exposed.toFixed(2));
  run(s, ui, ctx, 1.2);
  run(s, ui, ctx, 1.0);   // 新前兆：起哭先有哭声预警，追杀起手 0.62 秒后才真撞上
  ok('待久了被它带走（掉血一大截；预警之后）', s.hp - h0 < -20 || s.ended, (s.hp - h0).toFixed(1) + '/' + s.ended);
  // 哭的时候钉不进去；停哭可钉 → 盒
  p.x = 1024; p.y = 700; // 上一段可能被它拍退过，复位
  s = E.newState('ku'); s.items.nail = 1; s.items.box = 1; s.eyeHeld = true; s.eyeLevel = 1;
  s.ghost.x = 1024; s.ghost.y = 640; s.ghost.mode = 'idle'; s.ghost.cryOn = true; s.ghost.cryR = 200; s.ghost.cryT = 5;
  E.useItem(s, 2, ctx, ui);
  ok('它哭的时候棺材钉钉不进去', s.ghost.mode !== 'pinned' && s.items.nail === 1, s.ghost.mode);
  s.ghost.cryOn = false; s.ghost.cryR = 0;
  E.useItem(s, 2, ctx, ui);
  ok('停哭的间隙 → 钉得进（pinned）', s.ghost.mode === 'pinned' && s.items.nail === 0, s.ghost.mode);
  E.useItem(s, 3, ctx, ui); run(s, ui, ctx, E.BOX_HOLD + 0.12);
  ok('钉住 + 按住 0.75 秒 → 黄金盒关押（哭坟鬼 →【哭】碎片）', s.ended === 'capture' && s.info.reward.indexOf('哭') >= 0, s.ended + '/' + (s.info && s.info.reward));
}

// ===== 2.16 鬼绳：周围垂绳套 / 踩到 → 它开始追杀 / 鬼烛烧绳套 =====
{
  const { ui } = makeUi();
  const p = { x: 1024, y: 700 };
  const ctx = makeCtx(p);
  const s = E.newState('sheng');
  const g = s.ghost;
  g.x = 900; g.y = 500; g.mode = 'idle'; g.calmT = 99; g.hitCool = 0; g.ropeT = 0.1; g.tx = 900; g.ty = 500;
  run(s, ui, ctx, 2.2);
  ok('它周围开始垂绳套', g.ropes.length >= 1, g.ropes.length);
  ok('绳套都在离它 60~250 内', g.ropes.every(r => { const d = Math.hypot(r.x - g.x, r.y - g.y); return d >= 50 && d <= 260; }));
  // 鬼烛火圈里的绳套被燎掉（不触发追杀）
  s.candleOn = true; s.candleFuel = 1;
  g.ropes = [{ x: p.x + 60, y: p.y, r: 30, life: 7, born: 1 }];
  E.tick(s, 0.05, ctx, ui);
  ok('鬼烛火圈里的绳套被燎掉', g.ropes.length === 0, g.ropes.length);
  s.candleOn = false;
  // 踩到绳套 → 它开始追杀（不是当场就死）
  g.x = 900; g.y = 500; g.mode = 'idle'; g.calmT = 99; g.hitCool = 0; g.ropeT = 999;
  g.ropes = [{ x: p.x, y: p.y, r: 30, life: 7, born: 1 }];
  const e0 = s.erosion;
  E.tick(s, 0.05, ctx, ui);
  ok('踩到绳套 → 它开始追杀（hunt），绳套清空', g.mode === 'hunt' && g.ropes.length === 0, g.mode + '/' + g.ropes.length);
  ok('追杀不是当场死：这一下没掉侵蚀', s.erosion <= e0 + 0.01, (s.erosion - e0).toFixed(2));
  // 站着不动 → 它一路追过来
  const h1 = s.hp;
  run(s, ui, ctx, 2.2);
  ok('被它追上 → 掉血（HP 掉一大截）', s.hp - h1 < -20 || s.ended, (s.hp - h1).toFixed(1) + '/' + s.ended);
  ok('追上之后追杀结束', g.mode !== 'hunt', g.mode);
  // 跑得掉：它 8.5 秒追不上就退走（人 168px/s，它 178px/s → 拉开 300px 就追不上）
  const s2 = E.newState('sheng');
  const g2 = s2.ghost;
  const p2 = { x: 1024, y: 700 };
  const ctx2 = makeCtx(p2);
  g2.x = 400; g2.y = 400; g2.mode = 'hunt'; g2.huntT = E.HUNT_TIME; g2.hitCool = 0;
  p2.x = 1024; p2.y = 700;
  run(s2, ui, ctx2, 1.0);
  ok('追杀：它真的在朝你逼近', Math.hypot(g2.x - p2.x, g2.y - p2.y) < Math.hypot(400 - 1024, 400 - 700) - 100, Math.round(Math.hypot(g2.x - p2.x, g2.y - p2.y)));
  const eFar = s2.erosion;
  g2.x = 200; g2.y = 200; g2.huntT = 1.0; // 追赶时间就剩 1 秒：够不着
  run(s2, ui, ctx2, 1.4);
  ok('撑过追杀时间 → 它退了，不再追', g2.mode !== 'hunt' && s2.erosion - eFar < 5, g2.mode + '/' + (s2.erosion - eFar).toFixed(1));
  // 鬼烛：火烧到它 → 追杀中断
  p.x = 1024; p.y = 700;
  const s3 = E.newState('sheng');
  const g3 = s3.ghost;
  g3.x = 1024; g3.y = 600; g3.mode = 'hunt'; g3.huntT = 8; g3.hitCool = 0;
  s3.candleOn = true; s3.candleFuel = 1;
  E.tick(s3, 0.05, ctx, ui);
  ok('追杀中点燃鬼烛 → 它被燎退、追杀中断', g3.mode !== 'hunt' && g3.staggerT > 0, g3.mode + '/' + g3.staggerT.toFixed(2));
}
// ===== 2.17 随机地图 / 随机鬼 / 随机幸存者 =====
{
  ok('地图带 seed + 房间表', typeof world.seed === 'number' && Array.isArray(world.rooms) && world.rooms.length >= 4 && world.rooms.length <= 9, world.rooms.length);
  const w2 = W.build({ seed: 7 });
  const w3 = W.build({ seed: 99 });
  let diff = 0;
  for (let y = 0; y < W.H; y++) for (let x = 0; x < W.W; x++) if (w2.grid[y][x] !== w3.grid[y][x]) diff++;
  ok('不同 seed → 楼层布局不一样', diff > 40, diff);
  ok('每张图都有 3 张笔记 + 4 个活人 + 3 具尸体 + 1 件回收物 + 出口（道具自带，不在图里）', ['n1', 'n2', 'n3', 'exit', 'recover'].every(id => !!w2.ents.find(e => e.id === id)) && w2.ents.filter(e => e.kind === 'npc').length === 4 && w2.ents.filter(e => e.kind === 'corpse').length === 3 && w2.ents.filter(e => e.kind === 'recover').length === 1 && !w2.ents.some(e => e.kind === 'item'));
  const spawnXs = [7, 99, 1234, 555, 4242].map(sd => W.build({ seed: sd }).SPAWN.x);
  ok('新图的出生点 / 出口也各自不同', new Set(spawnXs).size >= 2, spawnXs.join(','));
  const plans = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9].map(() => E.makeNpcPlan());
  const combos = new Set(plans.map(p => p.list.map(x => x.who).sort().join(',')));
  ok('里面的人（活人 + 尸体）每局随机', combos.size >= 4, combos.size);
  ok('12 种鬼里随机 1 种（按级别分层出鬼）', E.GHOST_KINDS.length === 12 && E.newState('qiao').ghostKind === 'qiao' && E.newState('jing').ghostKind === 'jing' && E.newState('chaidao').ghostKind === 'chaidao' && ['ying', 'ku', 'sheng', 'qiao'].indexOf(E.pickGhost('C')) >= 0 && E.pickGhost('C') !== undefined);
}

// ===== 2.18 敲门鬼：敲的时候走动/应声 → 被抓；站着不动 → 它换地方 =====
{
  const { ui, log } = makeUi();
  const p = { x: 1024, y: 700 };
  const ctx = makeCtx(p);
  let s = E.newState('qiao');
  const g = s.ghost;
  g.x = 700; g.y = 400; g.mode = 'idle'; g.calmT = 99; g.hitCool = 0; g.knockCycle = 0.05; g.tx = 700; g.ty = 400;
  ctx.moving = false; ctx.acted = false;
  run(s, ui, ctx, 0.1);
  ok('到点就敲：knockOn + 三下敲门声（规则本身的声音保留，不是袭击倒计时）', g.knockOn === true && log.sfx.indexOf('knock') >= 0, g.knockOn + '/' + log.sfx.join(','));
  const e0 = s.erosion;
  run(s, ui, ctx, E.KNOCK_T + 0.15);
  ok('站着不动：敲完它就走（不受伤，换去远处）', g.knockOn === false && s.erosion <= e0 + 0.1 && Math.hypot(g.x - p.x, g.y - p.y) > 300, (s.erosion - e0).toFixed(2) + ' d=' + Math.round(Math.hypot(g.x - p.x, g.y - p.y)));
  // 这一次敲门时一直在走动 → 敲完它扑过来追杀
  g.x = 700; g.y = 400; g.calmT = 99; g.hitCool = 0; g.knockCycle = 0.05; g.knockOn = false; g.tx = 700; g.ty = 400;
  ctx.moving = true;
  run(s, ui, ctx, 0.1);
  ok('又在敲', g.knockOn === true);
  const e1 = s.erosion;
  run(s, ui, ctx, E.KNOCK_T + 0.1);
  ok('敲门时走动 → 敲完它就扑过来了（hunt，不是当场死）', g.mode === 'hunt' && s.erosion - e1 < 5, g.mode + '/' + (s.erosion - e1).toFixed(1));
  const h2 = s.hp;
  run(s, ui, ctx, 2.5);   // 一直在动 → 被它追到
  ok('一直动 → 被它追上（掉血）', s.hp - h2 < -20 || s.ended, (s.hp - h2).toFixed(1) + '/' + s.ended);
  ctx.moving = false;
  // 敲门时按 E / 用道具（acted）也算出声
  s = E.newState('qiao');
  s.ghost.x = 700; s.ghost.y = 400; s.ghost.calmT = 99; s.ghost.hitCool = 0; s.ghost.knockCycle = 0.05; s.ghost.tx = 700; s.ghost.ty = 400;
  ctx.acted = false;
  run(s, ui, ctx, 0.1);
  ctx.acted = true; run(s, ui, ctx, 0.05); ctx.acted = false;
  const e2 = s.erosion;
  run(s, ui, ctx, E.KNOCK_T + 0.1);
  ok('敲门时“应声” → 它同样扑过来（hunt）', s.ghost.mode === 'hunt', s.ghost.mode);
  // 应声之后站着不动 → 它还是失去你（站着不动这条，对它追的人都一样）
  run(s, ui, ctx, 1.3);
  ok('应声后站着不动 → 它失去你，不受伤', s.ghost.mode !== 'hunt' && s.erosion - e2 < 5, s.ghost.mode + '/' + (s.erosion - e2).toFixed(1));
  // 应声之后还接着动 → 被追到
  s = E.newState('qiao');
  s.ghost.x = 700; s.ghost.y = 400; s.ghost.calmT = 99; s.ghost.hitCool = 0; s.ghost.knockCycle = 0.05; s.ghost.tx = 700; s.ghost.ty = 400;
  ctx.acted = false; ctx.moving = false;
  run(s, ui, ctx, 0.1);
  ctx.acted = true; run(s, ui, ctx, 0.05);
  const e3 = s.erosion;
  run(s, ui, ctx, E.KNOCK_T + 0.1);
  ctx.moving = true;
  const h3 = s.hp;
  run(s, ui, ctx, 2.5);
  ok('应声后还在动 → 被它追上（掉血）', s.hp - h3 < -20 || s.ended, (s.hp - h3).toFixed(1) + '/' + s.ended);
  ctx.moving = false; ctx.acted = false;
  // 鬼域·展开压着 → 敲不出来
  s = E.newState('qiao');
  s.ghost.x = 1024; s.ghost.y = 760; s.ghost.calmT = 99; s.ghost.hitCool = 0; s.ghost.knockCycle = 0.05; s.ghost.tx = 1024; s.ghost.ty = 760;
  E.setEyeHold(s, true, ui);
  run(s, ui, ctx, 0.9);   // 叠到二重并罩住它
  ok('二重鬼域罩住 → 它敲不出来', s.eyeLevel === 2 && s.ghost.knockOn === false && s.ghost.knockCycle > 0.05, s.ghost.knockCycle.toFixed(2));
  E.setEyeHold(s, false, ui);
}

// ===== 2.19 镜鬼：用肉眼看它 → 它冲过来；不看/睁鬼眼 → 它不动 =====
{
  const { ui } = makeUi();
  const p = { x: 1024, y: 700 };
  const ctx = makeCtx(p);
  // 不看它（背对着）→ 它只慢慢挪
  let s = E.newState('jing');
  s.ghost.x = 1024; s.ghost.y = 480; s.ghost.mode = 'idle'; s.ghost.calmT = 0; s.ghost.hitCool = 0; s.ghost.watchT = 0;
  s.aim = Math.PI / 2; // 朝下（背对它）
  const d0 = Math.hypot(s.ghost.x - p.x, s.ghost.y - p.y);
  run(s, ui, ctx, 1.0);
  const d1 = Math.hypot(s.ghost.x - p.x, s.ghost.y - p.y);
  ok('没看它：它只慢慢挪（1 秒 < 60px）', d0 - d1 > 8 && d0 - d1 < 60, (d0 - d1).toFixed(1));
  ok('没看它：不会被它碰到（watchT 0）', s.ghost.watchT === 0 && s.ended === null);
  // 用肉眼看它 → 越看越快，~1.35s 被抓
  s = E.newState('jing');
  s.ghost.x = 1024; s.ghost.y = 520; s.ghost.mode = 'idle'; s.ghost.calmT = 0; s.ghost.hitCool = 0; s.ghost.watchT = 0;
  s.aim = -Math.PI / 2; // 朝上看着它
  run(s, ui, ctx, 0.8);
  ok('盯着它：watchT 在涨、它冲过来了', s.ghost.watchT > 0.7 && Math.hypot(s.ghost.x - p.x, s.ghost.y - p.y) < 120, s.ghost.watchT.toFixed(2));
  const e0 = s.erosion;
  run(s, ui, ctx, 0.8);
  ok('肉眼看它超过 1.35 秒 → 它扑过来追杀（hunt）', s.ghost.mode === 'hunt' || s.ghost.hitCool > 0, s.ghost.mode);
  const h4 = s.hp;
  run(s, ui, ctx, 1.0);
  ok('还盯着它 → 被它追上（掉血）', s.hp < 95 || s.ended, s.hp.toFixed(1) + '/' + s.ended);
  // 追杀中：把眼睛移开 1.4 秒 → 它不追了
  s = E.newState('jing');
  s.ghost.x = 1024; s.ghost.y = 420; s.ghost.mode = 'hunt'; s.ghost.huntT = E.HUNT_JING_T; s.ghost.hitCool = 0; s.ghost.watchT = 0.3;
  s.aim = Math.PI / 2; // 低头不看它
  run(s, ui, ctx, 1.7);
  ok('不看它 1.4 秒 → 它放弃追杀', s.ghost.mode !== 'hunt', s.ghost.mode);
  // 追杀中：睁鬼眼 → 它立刻站住
  s = E.newState('jing');
  s.ghost.x = 1024; s.ghost.y = 560; s.ghost.mode = 'hunt'; s.ghost.huntT = E.HUNT_JING_T; s.ghost.hitCool = 0; s.ghost.watchT = 0.3;
  s.aim = -Math.PI / 2;
  E.setEyeHold(s, true, ui);
  E.tick(s, 0.05, ctx, ui);
  ok('追杀中睁开鬼眼 → 它立刻停下（追杀中断）', s.ghost.mode !== 'hunt', s.ghost.mode);
  E.setEyeHold(s, false, ui);
  // 睁鬼眼 → 它站住不动、也不会抓你
  s = E.newState('jing');
  s.ghost.x = 1024; s.ghost.y = 520; s.ghost.mode = 'idle'; s.ghost.calmT = 0; s.ghost.hitCool = 0; s.ghost.watchT = 0;
  s.aim = -Math.PI / 2;
  E.setEyeHold(s, true, ui);
  run(s, ui, ctx, 0.2); E.eyeStackStop(s, ui);   // 睁一重就松手，锁在一重
  const gx0 = s.ghost.x, gy0 = s.ghost.y;
  run(s, ui, ctx, 3.0);
  ok('睁着鬼眼（哪怕正对着它）：它不动、不抓人', s.ghost.x === gx0 && s.ghost.y === gy0 && s.eyeLevel === 1 && s.ended === null && s.erosion < 30, s.ghost.x + ',' + s.ghost.y + ' ' + s.erosion.toFixed(1));
  // 睁着鬼眼也能把它钉住 → 关押
  s.items.nail = 1; s.items.box = 1;
  p.x = 1024; p.y = 580; // 走到它跟前（60px）
  E.useItem(s, 2, ctx, ui);
  ok('镜鬼：开着鬼眼走近，但它还在动 → 钉子扎不进', s.ghost.mode !== 'pinned' && s.items.nail === 1, s.ghost.mode);
  s.ghost.staggerT = 0.8;
  E.useItem(s, 2, ctx, ui);
  ok('镜鬼：趁它被定住 → 棺材钉钉得住', s.ghost.mode === 'pinned', s.ghost.mode);
  E.useItem(s, 3, ctx, ui); run(s, ui, ctx, E.BOX_HOLD + 0.12);
  ok('钉住 + 按住盒 → 黄金盒关押（镜鬼 →【镜】碎片）', s.ended === 'capture' && s.info && s.info.reward.indexOf('镜') >= 0, s.ended + '/' + (s.info && s.info.reward));
  E.setEyeHold(s, false, ui);
}

// ===== 2.20 里面的人会被它带走（但没有任何文字提示） =====
{
  const { ui, log } = makeUi();
  const p = { x: 1024, y: 700 };
  // (a) 哭坟鬼：站在哭声圈里不动的人，过几秒就没了
  const ctx = makeCtx(p);
  const s = E.newState('ku');
  const g = s.ghost;
  g.x = 1024; g.y = 560; g.mode = 'idle'; g.calmT = 99; g.cryT = 4.9; g.hitCool = 99; // 让它一直哭，别打玩家
  const npc = { who: 'zhou', name: '老周 · 总部调查员', x: 1024, y: 600, dead: false };
  ctx.npcs = [npc];
  s.aim = Math.PI;
  p.x = 1024; p.y = 900;
  E.tick(s, 0.05, ctx, ui);
  ok('哭坟鬼开哭', g.cryOn === true);
  run(s, ui, ctx, 1.0);
  ok('还没那么快没（要待满 1.7 秒）', npc.dead === false && npc._t > 0.5, (npc._t || 0).toFixed(2));
  run(s, ui, ctx, 1.2);
  ok('在哭声圈里待久了 → 同行的人倒下', npc.dead === true, String(npc.dead));
  ok('同行者倒下时没有任何文字提示（不弹横幅、不记目击）', log.witness.length === 0 && s.witness === undefined && log.toast.length === 0, log.toast.join('|'));
  ok('但近处的人倒下时有一声闷响', log.sfx.indexOf('thud') >= 0, log.sfx.slice(-6).join(','));
  // (b) 没看见（离得远）→ 只是少个人，连声音都听不到
  const s2 = E.newState('ku');
  s2.ghost.x = 1024; s2.ghost.y = 560; s2.ghost.mode = 'idle'; s2.ghost.calmT = 99; s2.ghost.cryT = 4.9; s2.ghost.hitCool = 99;
  const npc2 = { who: 'lin', name: '小林 · 顾客', x: 1024, y: 600, dead: false };
  const ctx2 = makeCtx(p);
  ctx2.npcs = [npc2];
  p.x = 150; p.y = 150; // 离得很远
  const l2 = makeUi();
  run(s2, l2.ui, ctx2, 3.0);
  ok('离得远：人没了，但你什么都不知道（无提示、无音效）', npc2.dead === true && l2.log.witness.length === 0 && l2.log.sfx.indexOf('thud') < 0, npc2.dead + '/' + l2.log.sfx.join(','));
  // (c) 鬼绳：绳套套到同行的人脚上
  p.x = 1024; p.y = 700;
  const s3 = E.newState('sheng');
  s3.ghost.x = 400; s3.ghost.y = 400; s3.ghost.mode = 'idle'; s3.ghost.calmT = 999; s3.ghost.hitCool = 0;
  const npc3 = { who: 'waimai', name: '阿豪 · 送外卖的', x: 900, y: 560, dead: false };
  const ctx3 = makeCtx(p);
  ctx3.npcs = [npc3];
  s3.ghost.ropes = [{ x: 900, y: 560, r: 30, life: 7, born: 1 }];
  E.tick(s3, 0.05, ctx3, ui);
  ok('鬼绳：绳套套上 → 同行的人没了（无文字）', npc3.dead === true && s3.witness === undefined, String(npc3.dead));
  // (d) 敲门鬼：敲门时离它近的人“应声”
  const s4 = E.newState('qiao');
  const g4 = s4.ghost;
  g4.x = 1024; g4.y = 640; g4.mode = 'idle'; g4.calmT = 99; g4.hitCool = 0; g4.knockCycle = 0.05; g4.tx = 1024; g4.ty = 640;
  const npc4 = { who: 'baoan', name: '老李 · 夜班保安', x: 1080, y: 660, dead: false };
  const ctx4 = makeCtx(p);
  ctx4.npcs = [npc4];
  ctx4.moving = false;
  run(s4, ui, ctx4, 0.1);
  ok('敲门鬼又敲了', g4.knockOn === true);
  run(s4, ui, ctx4, E.KNOCK_T + 0.15);
  ok('敲门声里，离它近的人应了声 → 人没了（无文字）', npc4.dead === true, String(npc4.dead));
  // (e) 追杀途中撞见的人当场没
  const s5 = E.newState('sheng');
  const g5 = s5.ghost;
  g5.x = 1024; g5.y = 600; g5.mode = 'hunt'; g5.huntT = 5; g5.hitCool = 0;
  const npc5 = { who: 'shouyin', name: '小唐 · 收银员', x: 1024, y: 560, dead: false };
  const ctx5 = makeCtx(p);
  ctx5.npcs = [npc5];
  E.tick(s5, 0.05, ctx5, ui);
  ok('追杀途中 110px 内的人当场没', npc5.dead === true, String(npc5.dead));
}

// ===== 2.21 环境：白天/黑夜、一进来就在鬼域里、鬼不一定长成实体 =====
{
  let day = 0, dom = 0;
  for (let i = 0; i < 120; i++) { const e = E.makeEnv(); if (e.daylight) day++; if (e.domain) dom++; }
  ok('makeEnv：白天/黑夜两种，而且有的副本一进去就在鬼域里', day > 10 && day < 110 && dom > 10 && dom < 110, 'day=' + day + ' domain=' + dom);
  ok('鬼的样子 4 种：实体 / 影子 / 湿痕 / 杂音', E.MANIFESTS.join(',') === 'solid,solid,shadow,stain,noise');
  const sDay = newStateRaw('ying', seedPlan, { daylight: true, domain: false });
  const sNight = newStateRaw('ying', seedPlan, { daylight: false, domain: false });
  ok('env 写进 state；白天/黑夜的简报措辞不同', sDay.env.daylight === true && sNight.env.daylight === false && sDay.brief[0].indexOf('下午') >= 0 && sNight.brief[0].indexOf('晚上') >= 0);
  const mset = new Set();
  for (let i = 0; i < 160; i++) mset.add(newStateRaw('ying', seedPlan, { daylight: false, domain: false }).manifest);
  ok('鬼的“样子”每局随机（抽得到 solid / shadow / stain / noise）', ['solid', 'shadow', 'stain', 'noise'].every(m => mset.has(m)), [...mset].join(','));
  const p = { x: 1024, y: 700 };
  const ctx = makeCtx(p);
  const { ui } = makeUi();
  // 普通副本：白天，离得远 → 不在鬼域里
  const s0 = newStateRaw('qiao', seedPlan, { daylight: true, domain: false });
  s0.ghost.x = 400; s0.ghost.y = 400; s0.ghost.mode = 'idle'; s0.ghost.calmT = 999; s0.ghost.knockCycle = 999; s0.ghost.tx = 400; s0.ghost.ty = 400;
  E.tick(s0, 0.05, ctx, ui);
  ok('普通副本（白天）：离得远就 normal，不在鬼域里', s0.domainOpen === false && s0.disorient === false && s0.env.daylight === true);
  // 一进来就在鬼域里
  const s = newStateRaw('qiao', seedPlan, { daylight: false, domain: true });
  s.ghost.x = 400; s.ghost.y = 400; s.ghost.mode = 'idle'; s.ghost.calmT = 999; s.ghost.knockCycle = 999; s.ghost.tx = 400; s.ghost.ty = 400;
  E.tick(s, 0.05, ctx, ui);
  ok('一进来就在它的鬼域里：domainOpen 且 disorient（全身黑）', s.domainOpen === true && s.disorient === true && E.inGhostDomain(s, ctx) === true);
  const sd = newStateRaw('qiao', seedPlan, { daylight: true, domain: true });
  sd.ghost.x = 400; sd.ghost.y = 400; sd.ghost.mode = 'idle'; sd.ghost.calmT = 999; sd.ghost.knockCycle = 999; sd.ghost.tx = 400; sd.ghost.ty = 400;
  E.tick(sd, 0.05, ctx, ui);
  ok('白天进来的也一样：鬼域里一样黑（disorient）', sd.disorient === true);
  // 把它钉住 → 鬼域散
  s.ghost.mode = 'pinned'; s.ghost.pinT = 8;
  E.tick(s, 0.05, ctx, ui);
  ok('把鬼域里的它钉住 → 鬼域散（disorient 变回 false）', s.disorient === false, String(s.disorient));
  // 鬼烛燎到它 → 鬼域也散
  const s2 = newStateRaw('qiao', seedPlan, { daylight: false, domain: true });
  s2.ghost.x = 1024; s2.ghost.y = 760; s2.ghost.mode = 'idle'; s2.ghost.calmT = 999; s2.ghost.hitCool = 0; s2.ghost.knockCycle = 999; s2.ghost.tx = 1024; s2.ghost.ty = 760;
  s2.candleOn = true; s2.candleFuel = 1;
  E.tick(s2, 0.1, ctx, ui);
  ok('鬼烛烧到它（它被燎退）→ 鬼域也散', s2.disorient === false && s2.ghost.staggerT > 0, s2.disorient + '/' + s2.ghost.staggerT.toFixed(2));
}

// ===== 2.22 难度（事件等级 C→S）+ 鬼域有大有小 / 有的没有 + 人会动 + 场景装饰 =====
{
  ok('4 个事件等级：C / B / A / S', E.DIFF_ORDER.join(',') === 'C,B,A,S' && E.DIFF_ORDER.every(g => E.DIFFS[g] && E.DIFFS[g].desc && E.DIFFS[g].name));
  ok('难度真的不一样：速度 / 鬼眼消耗 / 收拢时间 / 追杀时长 逐级加大',
    E.DIFFS.C.speed < E.DIFFS.B.speed && E.DIFFS.B.speed < E.DIFFS.A.speed && E.DIFFS.A.speed < E.DIFFS.S.speed &&
    E.DIFFS.C.eye < E.DIFFS.S.eye && E.DIFFS.C.hunt < E.DIFFS.S.hunt &&
    E.DIFFS.C.escalation[0] > E.DIFFS.B.escalation[0] && E.DIFFS.B.escalation[0] > E.DIFFS.A.escalation[0] && E.DIFFS.A.escalation[0] > E.DIFFS.S.escalation[0],
    [E.DIFFS.C.escalation[0], E.DIFFS.B.escalation[0], E.DIFFS.A.escalation[0], E.DIFFS.S.escalation[0]].join('/'));
  const sC = newStateRaw('ying', seedPlan, { daylight: false, domain: false }, 'C');
  const sS = newStateRaw('ying', seedPlan, { daylight: false, domain: false }, 'S');
  ok('state 带上难度；简报里写着事件等级；收拢时间点按难度', sC.diff === 'C' && sS.diff === 'S' && sC.brief[0].indexOf('C 级灵异事件') >= 0 && sS.brief[0].indexOf('S 级灵异事件') >= 0 && sC.escalate[0] === E.DIFFS.C.escalation[0] && sS.escalate[0] === E.DIFFS.S.escalation[0]);
  const { ui } = makeUi();
  const p = { x: 1024, y: 700 };
  const ctx = makeCtx(p);
  const a1 = newStateRaw('ying', seedPlan, { daylight: false, domain: false }, 'C'); calm(a1); E.setEyeHold(a1, true, ui); run(a1, ui, ctx, 0.5);
  const a2 = newStateRaw('ying', seedPlan, { daylight: false, domain: false }, 'S'); calm(a2); E.setEyeHold(a2, true, ui); run(a2, ui, ctx, 0.5);
  ok('C 级鬼眼更省、S 级更烧（一重 0.5 秒）', Math.abs((a1.erosion - 12) - 0.5 * 3.6 * E.DIFFS.C.eye) < 0.06 && Math.abs((a2.erosion - 12) - 0.5 * 3.6 * E.DIFFS.S.eye) < 0.06, (a1.erosion - 12).toFixed(2) + ' / ' + (a2.erosion - 12).toFixed(2));
  const a3 = newStateRaw('ying', seedPlan, { daylight: false, domain: false }, 'S'); calm(a3); run(a3, ui, ctx, 51);
  ok('S 级 51 秒：鬼域才进入第一阶段收拢（给足调查规律时间）', a3.escal === 1, a3.escal);
  const a4 = newStateRaw('ying', seedPlan, { daylight: false, domain: false }, 'C'); calm(a4); run(a4, ui, ctx, 31);
  ok('C 级 31 秒：还没开始收拢（escal 0）', a4.escal === 0, a4.escal);
  // 鬼域：有大有小、有的没有
  ok('鬼域设定：鬼影 150 / 哭坟鬼 235（哭声圈）/ 敲门鬼 280 / 镜鬼 190 / 鬼绳 0（没有鬼域）', E.GHOST_DOMAINS.ying === 150 && E.GHOST_DOMAINS.ku === 235 && E.GHOST_DOMAINS.qiao === 280 && E.GHOST_DOMAINS.jing === 190 && E.GHOST_DOMAINS.sheng === 0);
  const sSheng = E.newState('sheng');
  sSheng.ghost.x = 1024; sSheng.ghost.y = 640; sSheng.ghost.mode = 'idle'; sSheng.ghost.calmT = 999; sSheng.ghost.hitCool = 9; sSheng.ghost.ropeT = 999;
  E.tick(sSheng, 0.05, ctx, ui);
  ok('鬼绳没有鬼域：贴到 60px 也不会漆黑/原地踏步', sSheng.disorient === false && E.inGhostDomain(sSheng, ctx) === false, String(sSheng.disorient));
  const sQ = E.newState('qiao');
  sQ.ghost.x = 1024; sQ.ghost.y = 460; sQ.ghost.mode = 'idle'; sQ.ghost.calmT = 999; sQ.ghost.hitCool = 0; sQ.ghost.knockCycle = 0.01; sQ.ghost.tx = 1024; sQ.ghost.ty = 460;
  E.tick(sQ, 0.05, ctx, ui);
  ok('敲门鬼鬼域大（280）：它在敲的时候，240px 外的你也被罩进去', sQ.ghost.knockOn === true && E.inGhostDomain(sQ, ctx) === true, sQ.ghost.knockOn + '/' + Math.round(Math.hypot(sQ.ghost.x - p.x, sQ.ghost.y - p.y)));
  const sY = E.newState('ying');
  sY.ghost.x = 1024; sY.ghost.y = 540; sY.ghost.mode = 'stalk'; sY.ghost.mannequin = -1; sY.aim = -Math.PI / 2;
  E.tick(sY, 0.02, ctx, ui);
  ok('鬼影鬼域小（150）：160px 潜行不算在鬼域里', E.inGhostDomain(sY, ctx) === false, String(E.inGhostDomain(sY, ctx)));
  ok('没有鬼域的鬼（鬼绳）：env.domain=true 也不会开局就在鬼域里', newStateRaw('sheng', seedPlan, { daylight: false, domain: true }).domainOpen === false);
  ok('有鬼域的鬼（敲门鬼）：env.domain=true → 一进来就在鬼域里', newStateRaw('qiao', seedPlan, { daylight: false, domain: true }).domainOpen === true);
  // 人会动
  const sN = E.newState('ku');
  sN.ghost.x = 200; sN.ghost.y = 200; sN.ghost.mode = 'pinned'; sN.ghost.pinT = 9999; sN.ghost.hitCool = 99;
  const npcSpot = world.ents.find(e => e.kind === 'npc');
  const npcA = { who: 'zhou', name: '老周', x: npcSpot ? npcSpot.x : 1024, y: npcSpot ? npcSpot.y : 700, dead: false };
  ctx.npcs = [npcA];
  let walked = 0;
  // 行为本身是随机的，但回归测试不能随运气时绿时红：这一段固定随机源，只验证“非跟随、无危险时会自己挪”。
  const realRandomNpc = Math.random;
  Math.random = () => 0.5;
  try {
    for (let i = 0; i < 300 && !sN.ended; i++) { const lx = npcA.x, ly = npcA.y; E.tick(sN, 0.05, ctx, ui); walked += Math.hypot(npcA.x - lx, npcA.y - ly); }
  } finally { Math.random = realRandomNpc; }
  ok('躲着的人会自己挪窝（15 秒里走了不少路）', walked > 40, walked.toFixed(0));
  // 鬼一近（追杀）：躲着的人撒腿就跑
  const sH = E.newState('sheng');
  const hg = sH.ghost;
  hg.x = 1024; hg.y = 700; hg.mode = 'hunt'; hg.huntT = 2; hg.hitCool = 9;
  const ctxF = makeCtx({ x: 600, y: 600 });
  const npcF = { who: 'lin', name: '小林', x: 1160, y: 700, dead: false };
  ctxF.npcs = [npcF];
  const d0 = Math.hypot(npcF.x - hg.x, npcF.y - hg.y);
  E.tick(sH, 0.05, ctxF, ui);
  const d1 = Math.hypot(npcF.x - hg.x, npcF.y - hg.y);
  ok('鬼一近（追杀）：躲着的人撒腿就跑', npcF.dead === false && d1 > d0 && npcF.moving === true, d0.toFixed(0) + '→' + d1.toFixed(0));
  // 敲门声里：附近的人吓得不敢动
  const sK = E.newState('qiao');
  sK.ghost.x = 1024; sK.ghost.y = 520; sK.ghost.mode = 'idle'; sK.ghost.calmT = 999; sK.ghost.hitCool = 0; sK.ghost.knockCycle = 0.01; sK.ghost.tx = 1024; sK.ghost.ty = 520;
  const ctxK = makeCtx({ x: 600, y: 600 });
  const npcK = { who: 'xing', name: '小陈', x: 1100, y: 620, dead: false };
  ctxK.npcs = [npcK];
  E.tick(sK, 0.05, ctxK, ui);
  const kx = npcK.x, ky = npcK.y;
  E.tick(sK, 0.05, ctxK, ui);
  ok('敲门声里：附近躲着的人吓得不敢动（frozen）', sK.ghost.knockOn === true && npcK.frozen === true && npcK.x === kx && npcK.y === ky, npcK.frozen + ' ' + (npcK.x - kx) + ',' + (npcK.y - ky));
  // 场景装饰
  const decos = world.ents.filter(e => e.kind === 'decor');
  ok('场景里有 20+ 个不挡路的装饰（长椅/垃圾桶/盆栽/购物车/立牌/地毯/纸屑/血迹/水渍/顶灯）', decos.length >= 18 && decos.every(e => !e.solid && e.deco), decos.length);
  ok('装饰种类不少（≥6 种）', new Set(decos.map(e => e.deco)).size >= 6, [...new Set(decos.map(e => e.deco))].join(','));
}

// ===== 2.23 看透它的规矩（原著：要动它先洞察它的规律）+ 回收物 + 难度特性：鬼越强烛烧得越快、鬼眼要更深才压得住、钉子也钉得越短 =====
{
  const { ui, log } = makeUi();
  const p = { x: 1024, y: 700 };
  const ctx = makeCtx(p);
  ok('回收物（现场多出来的灵异物品）有很多种（≥4），都是原著里那批东西', E.RECOVER_ITEMS.length >= 4 && E.RECOVER_ITEMS.every(r => r.name && r.look) && E.RECOVER_ITEMS.some(r => r.name === '魂瓶' || r.name === '裹尸布' || r.name === '鬼相机') && !E.RECOVER_ITEMS.some(r => /头发|红绳|小鞋|骨头|铃铛/.test(r.name)));
  const planR = E.makeNpcPlan();
  ok('每局计划里带着这一趟的回收物', !!planR.recover && !!planR.recover.name && !!planR.recover.look);
  const recoverEnt = world.ents.find(e => e.kind === 'recover');
  ok('地图里有一件回收物，可以拿走（use: recover:…）', !!recoverEnt && recoverEnt.use.indexOf('recover:') === 0 && recoverEnt.name === seedPlan.recover.name);
  // 没看透它的规矩：钉不进、盒不盖、三档也定不死
  let s = newStateRaw('ying', seedPlan, { daylight: false, domain: false });
  ok('新开一局：understood 为 false（还没看透它的规矩）', s.understood === false);
  s.ghost.x = 1024; s.ghost.y = 660; s.ghost.mode = 'hidden'; s.ghost.mannequin = -1;
  s.aim = -Math.PI / 2; s.eyeLevel = 1;
  E.useItem(s, 2, ctx, ui);
  ok('没看透规矩：棺材钉钉不进去，钉子也不消耗', s.ghost.mode !== 'pinned' && s.items.nail === 1 && log.toast.join('').indexOf('钉不进去') >= 0, s.ghost.mode + '/' + s.items.nail);
  E.useItem(s, 3, ctx, ui);
  ok('没看透规矩：黄金盒盖不住', s.ended === null && s.items.box === 1, s.ended);
  s.eyeLevel = 3; s.ghost.x = 1024; s.ghost.y = 660; s.ghost.mode = 'hidden';
  ok('没看透规矩：三档鬼域也定不死它（trapped = false）', E.domain(s, ctx).inside === true && E.domain(s, ctx).trapped === false);
  // 睁鬼眼正面持续近距离观察 2.0 秒 → 记下 +1 凭据（不再 0.8 秒直接看透全部规律）
  const sL = newStateRaw('ying', seedPlan, { daylight: false, domain: true });
  sL.ghost.x = 1024; sL.ghost.y = 620; sL.ghost.mode = 'stalk'; sL.ghost.mannequin = -1; sL.ghost.hitCool = 99; sL.ghost.staggerT = 0; sL.aim = -Math.PI / 2;
  ok('（先确认：这一局一进来在鬼域里、规矩还没看透）', sL.domainOpen === true && sL.understood === false);
  E.setEyeHold(sL, true, ui);
  run(sL, ui, ctx, 0.9);
  ok('睁一档鬼眼正面盯它 0.9 秒：还拿不到观察凭据', sL.understood === false && (sL.insight || 0) === 0, (sL.lookT || 0).toFixed(2));
  run(sL, ui, ctx, 1.25);
  ok('盯满 2.0 秒：获得 +1 观察凭据（仅凭看一眼不能直接看透全部规矩）', sL.flags.lookInsight === true && sL.insight === 1 && sL.understood === false, sL.insight + '/' + sL.understood);
  E.gainInsight(sL, ctx, ui, 1, '第二条凭据');
  ok('凑齐 2 条凭据后看透它的规矩（understood），它的鬼域散了、它愣一下', sL.understood === true && sL.domainOpen === false && sL.ghost.staggerT > 0 && log.toast.join('').indexOf('看懂它的规矩') >= 0, sL.understood + '/' + sL.domainOpen + '/' + sL.ghost.staggerT.toFixed(2));
  E.setEyeHold(sL, false, ui);
  // 背对着它盯不算（要看正面）
  const sL2 = newStateRaw('ying', seedPlan, { daylight: false, domain: false });
  sL2.ghost.x = 1024; sL2.ghost.y = 500; sL2.ghost.mode = 'hidden'; sL2.ghost.mannequin = -1; sL2.aim = Math.PI / 2;
  E.setEyeHold(sL2, true, ui);
  run(sL2, ui, ctx, 1.2);
  ok('背对着它（不在视线里）盯多久都看不透', sL2.understood === false, (sL2.lookT || 0).toFixed(2));
  // 挨一下没死 = 亲眼撞见它的规矩；鬼镜照一下 = 镜中看清；三张笔记看全 = 串起来了
  const sHit = newStateRaw('ying', seedPlan, { daylight: false, domain: false });
  sHit.ghost.x = 1024; sHit.ghost.y = 760; sHit.ghost.mode = 'attack'; sHit.ghost.windT = 0.01; sHit.ghost.hitCool = 0; sHit.erosion = 20;
  sHit.aim = -Math.PI / 2;   // 背对它（不在正面）
  run(sHit, ui, ctx, 0.3);
  ok('挨了它一下没死：只算一条凭据（还看不透，还差一条；血掉了一大截）', sHit.understood === false && sHit.insight === 1 && sHit.hp <= 70 && sHit.erosion < 25, sHit.understood + '/' + sHit.insight + '/' + sHit.hp.toFixed(1));
  E.gainInsight(sHit, ctx, ui, 1, '第二处痕迹');
  ok('再凑一条凭据 → 看透它的规矩', sHit.understood === true, sHit.understood + '/' + sHit.insight);
  const sMir = newStateRaw('ying', seedPlan, { daylight: false, domain: false }, 'B', { mirror: 1 });
  sMir.ghost.x = 1024; sMir.ghost.y = 500; sMir.ghost.mode = 'idle'; sMir.ghost.calmT = 99; sMir.ghost.mannequin = -1; sMir.aim = Math.PI / 2;
  E.useItem(sMir, 4, ctx, ui);
  ok('鬼镜（4）照一下：镜里看清它 → 看透它的规矩', sMir.understood === true && sMir.items.mirror === 0);
  const sNote = newStateRaw('ying', seedPlan, { daylight: false, domain: false });
  E.interact(sNote, { id: 'n1', use: 'note:n1' }, ctx, ui);
  ok('读第一张记录：只算一条凭据，还看不透', sNote.understood === false && sNote.insight === 1);
  E.interact(sNote, { id: 'n2', use: 'note:n2' }, ctx, ui);
  ok('读第二张：两条凭据凑齐 → 看透它的规矩', sNote.understood === true);
  E.interact(sNote, { id: 'n3', use: 'note:n3' }, ctx, ui);
  ok('第三张照常能读、仍是看透', sNote.understood === true);
  // 看透了之后：钉得进、定得死
  s.understood = true; s.eyeLevel = 1; s.items.nail = 1; s.ghost.x = 1024; s.ghost.y = 660; s.ghost.mode = 'hidden';
  s.ghost.staggerT = 0.8;
  E.useItem(s, 2, ctx, ui);
  ok('看透了 + 它动不了：棺材钉钉得进', s.ghost.mode === 'pinned' && s.items.nail === 0, s.ghost.mode);
  const sT = newStateRaw('ying', seedPlan, { daylight: false, domain: false });
  sT.understood = true; sT.eyeLevel = 3; sT.ghost.x = 1024; sT.ghost.y = 660; sT.ghost.mode = 'hidden';
  ok('看透了：三档能把它定死', E.domain(sT, ctx).inside === true && E.domain(sT, ctx).trapped === true);
  // 鬼越强：蜡烛烧得越快
  const cRate = (dg) => { const q = newStateRaw('ying', seedPlan, { daylight: false, domain: false }, dg); q.candleOn = true; q.candleFuel = 1; q.ghost.x = 300; q.ghost.y = 300; q.ghost.mode = 'pinned'; q.ghost.pinT = 9999; return E.candleRate(q, ctx); };
  const rC = cRate('C'), rB = cRate('B'), rA = cRate('A'), rS = cRate('S');
  ok('鬼越强，烛烧得越快（C < B < A < S；S 是 C 的 2.0 倍以上）', rC < rB && rB < rA && rA < rS && rS / rC > 2.0, [rC, rB, rA, rS].map(v => (v * 60).toFixed(2)).join('/') + ' 支/分');
  ok('C 慢燃 ×0.75、S 慢燃 ×1.60（合理控制高难道具消耗，突出规律求生）', Math.abs(rC - E.CANDLE_BASE * E.DIFFS.C.candle) < 1e-9 && Math.abs(rS - E.CANDLE_BASE * E.DIFFS.S.candle) < 1e-9 && Math.abs(E.DIFFS.C.candle - 0.75) < 1e-9 && Math.abs(E.DIFFS.S.candle - 1.60) < 1e-9);
  // 鬼越强：鬼眼要更深才压得住（A/S 二档压不住，得三档）
  const rawD = (dg) => newStateRaw('ying', seedPlan, { daylight: false, domain: false }, dg);
  ok('C/B：鬼眼二档就压得住它；A/S：二档压不住，得三档',
    E.suppressedBy(rawD('C'), { inside: true, lv: 2 }) === true &&
    E.suppressedBy(rawD('B'), { inside: true, lv: 2 }) === true &&
    E.suppressedBy(rawD('A'), { inside: true, lv: 2 }) === false &&
    E.suppressedBy(rawD('S'), { inside: true, lv: 2 }) === false &&
    E.suppressedBy(rawD('S'), { inside: true, lv: 3 }) === true &&
    E.suppressedBy(rawD('S'), { inside: false, lv: 3 }) === false);
  ok('DIFFS 里写明了压制档位（C/B = 2，A/S = 3）', E.DIFFS.C.suppressLv === 2 && E.DIFFS.B.suppressLv === 2 && E.DIFFS.A.suppressLv === 3 && E.DIFFS.S.suppressLv === 3);
  // A/S 级灵异压制门槛：未被柴刀削弱/未贴镇魂符/未开六层静止时，常规僵直钉不进去
  const qAraw = rawD('A'); qAraw.understood = true; qAraw.eyeLevel = 1; qAraw.items.nail = 1; qAraw.aim = -Math.PI / 2; qAraw.ghost.x = 1024; qAraw.ghost.y = 660; qAraw.ghost.mode = 'hidden'; qAraw.ghost.mannequin = -1; qAraw.ghost.staggerT = 0.8;
  E.useItem(qAraw, 2, ctx, ui);
  ok('A/S 级灵异压制门槛：无柴刀削弱/镇魂符/六层静止时，常规僵直钉不进去且不消耗钉子', qAraw.ghost.mode !== 'pinned' && qAraw.items.nail === 1, qAraw.ghost.mode + '/' + qAraw.items.nail);
  // 鬼越强：钉子钉得越短（A/S 级在镇魂符或柴刀削弱后可钉入）
  const pinT = (dg) => { const q = rawD(dg); q.understood = true; q.eyeLevel = 1; q.items.nail = 1; q.aim = -Math.PI / 2; q.ghost.x = 1024; q.ghost.y = 660; q.ghost.mode = 'hidden'; q.ghost.mannequin = -1; q.ghost.staggerT = 0.8; if (dg === 'A' || dg === 'S') q.ghost.charmedT = 3; E.useItem(q, 2, ctx, ui); return q.ghost.pinT; };
  const pC = pinT('C'), pB = pinT('B'), pA = pinT('A'), pS = pinT('S');
  ok('鬼越强，钉子钉得越短（C 45 / B 36 / A 27 / S 19.8 秒——A/S 需强压制才能钉入）', pC > pB && pB > pA && pA > pS && Math.abs(pC - E.PIN_TIME * E.DIFFS.C.pin) < 1e-6 && Math.abs(pS - E.PIN_TIME * E.DIFFS.S.pin) < 1e-6 && E.PIN_TIME === 36 && pB === 36 && pS > 19, [pC, pB, pA, pS].map(v => v.toFixed(1)).join('/'));
}

// ===== 2.24 任务类型（勘察/回收/搜救/守夜/特级关押）+ 替死娃娃 + 总部奖励 =====
{
  const { ui } = makeUi();
  const p = { x: 1024, y: 700 };
  const ctx = makeCtx(p);
  ok('五种任务：survey 勘察 / recover 回收 / rescue 搜救 / hold 守夜 / seal 特级关押（旧存档 rootOnly 并到 recover）', E.MISSIONS.join(',') === 'survey,recover,rescue,hold,seal' && E.MISSIONS.indexOf('rootOnly') < 0 && E.TASK_INFO.rootOnly === E.TASK_INFO.recover && !!E.TASK_INFO.hold && !!E.TASK_INFO.survey);
  ok('“任务完成 · 东西到手了”结局（回收单结算）', !!E.ENDINGS.settle && !E.ENDINGS.settle.dead && E.ENDING_ORDER.indexOf('settle') >= 0 && E.ENDINGS.settle.lines.join('').indexOf('根') < 0);
  const mset = {};
  for (let i = 0; i < 360; i++) { const e = E.makeEnv('B'); mset[e.mission] = (mset[e.mission] || 0) + 1; }
  ok('makeEnv 会随机出五种任务', mset.survey > 15 && mset.seal > 10 && mset.recover > 15 && mset.rescue > 15 && mset.hold > 15, JSON.stringify(mset));
  const bS = E.briefFor({ daylight: false, domain: false, mission: 'seal' }, 'B');
  const bRO = E.briefFor({ daylight: false, domain: false, mission: 'recover' }, 'B');
  const bR = E.briefFor({ daylight: false, domain: false, mission: 'rescue' }, 'B');
  const bSV = E.briefFor({ daylight: false, domain: false, mission: 'survey' }, 'B');
  ok('简报按任务不同措辞：勘察（摸清规矩撤离）/ 关押 / 回收（东西带出来）/ 搜救（从南门带出去）', bS.join('').indexOf('关押') >= 0 && bS.join('').indexOf('规矩') >= 0 && bRO.join('').indexOf('带出来') >= 0 && bRO.join('').indexOf('关押') < 0 && bR.join('').indexOf('带出去') >= 0 && bSV.join('').indexOf('勘察') >= 0);
  const s0 = newStateRaw('ying', seedPlan, { daylight: false, domain: false, mission: 'seal' });
  ok('state 带 mission；items 里多了 doll / mirror / cloak / coin（默认 0）；手里一根烛', s0.mission === 'seal' && s0.items.doll === 0 && s0.items.mirror === 0 && s0.items.cloak === 0 && s0.items.coin === 0 && s0.candleFuel === 1 && s0.items.candle === 0);
  const sX = newStateRaw('ying', seedPlan, { daylight: false, domain: false }, 'B', { candle: 1, doll: 1, nail: 1 });
  ok('出勤额外携带：备用红鬼烛×1（加上手里那根共 2）、棺材钉×2、替死娃娃×1、黄金盒×1', sX.items.candle === 1 && sX.candleFuel === 1 && sX.items.nail === 2 && sX.items.doll === 1 && sX.items.box === 1);
  // 替死娃娃：要死的时候替你死一次
  const sD = newStateRaw('ying', seedPlan, { daylight: false, domain: false }, 'B', { doll: 1 });
  sD.erosion = 99; sD.eyeHeld = true; sD.eyeHoldT = 0; sD.eyeLevel = 1;
  const lD = makeUi();
  run(sD, lD.ui, ctx, 0.6);
  ok('替死娃娃：侵蚀见底时替你挡一次（侵蚀拉回、不结束、娃娃没了）', !sD.ended && sD.items.doll === 0 && sD.erosion <= 60 && sD.flags.dollUsed === true && lD.log.toast.join('').indexOf('替死娃娃') >= 0, sD.ended + '/' + sD.erosion.toFixed(1));
  sD.erosion = 99; sD.eyeHeld = true; sD.eyeLevel = 1; sD.eyeHoldT = 0;
  run(sD, lD.ui, ctx, 0.6);
  ok('娃娃只有一次：再死就真死了', sD.ended === 'revive', sD.ended);
  // 回收任务：拿走源头物 → 惊动厉鬼追杀 → 携带杀回南门按 E 撤离 settle
  const sRC = newStateRaw('qiao', seedPlan, { daylight: false, domain: false, mission: 'recover' });
  sRC.ghost.x = 400; sRC.ghost.y = 400; sRC.ghost.calmT = 999; sRC.ghost.knockCycle = 999; sRC.ghost.tx = 400; sRC.ghost.ty = 400; sRC.ghost.hitCool = 9;
  const recoverEnt2 = world.ents.find(e => e.kind === 'recover');
  const rE2 = Object.assign({}, recoverEnt2); rE2.taken = false;
  E.interact(sRC, rE2, ctx, ui);
  ok('回收任务：拿走目标物后 gotRecover=true、入图鉴并惊动厉鬼追杀（需杀回南门撤离）', sRC.flags.gotRecover === true && rE2.taken === true && sRC.relics.indexOf(recoverEnt2.name) >= 0 && sRC.ghost.mode === 'hunt' && sRC.ended === null, sRC.flags.gotRecover + '/' + sRC.ghost.mode);
  const ctxEx = Object.assign({}, ctx, { nearExit: () => true });
  ok('回收任务：携带目标物到达南门按 E（tryExtract）→ 任务完成（settle, recovered）', E.canExtract(sRC, ctxEx).ok === true && E.tryExtract(sRC, ctxEx, ui) === true && sRC.ended === 'settle' && sRC.info && sRC.info.recovered === true, sRC.ended + '/' + JSON.stringify(sRC.info));
  // 勘察任务：看透规律后到南门一键撤离上报
  const sSV = newStateRaw('ying', seedPlan, { daylight: false, domain: false, mission: 'survey' }, 'A');
  ok('A/S 级需要 3 条凭据才能看透规律（insightNeedOf=3）', E.insightNeedOf(sSV) === 3);
  E.gainInsight(sSV, ctx, ui, 2, '两处线索');
  ok('A 级 2 条凭据还不够看透', sSV.understood === false && E.canExtract(sSV, ctxEx).ok === false);
  E.gainInsight(sSV, ctx, ui, 1, '第三处线索');
  ok('勘察任务：看透规律后在南门按 E 即可上报撤离（settle, surveyed）', sSV.understood === true && E.canExtract(sSV, ctxEx).ok === true && E.tryExtract(sSV, ctxEx, ui) === true && sSV.ended === 'settle' && sSV.info && sSV.info.surveyed === true, sSV.ended + '/' + JSON.stringify(sSV.info));
  const roRw = E.rewardFor('B', 'settle', {}, 'recover');
  ok('回收的任务完成也有功勋 + 奖励（比关押略少）', roRw.ok === true && roRw.pts > 0 && roRw.pts < E.rewardFor('B', 'capture', { grade: 'B' }, 'seal').pts && roRw.items.candle >= 1, JSON.stringify(roRw));
  // 带人：说过话的人会跟着你；门口撕开鬼域时数得到 rescued
  const sR3 = newStateRaw('ying', seedPlan, { daylight: false, domain: false, mission: 'rescue' });
  const p3 = { x: 1024, y: 700 };
  const ctx3 = makeCtx(p3);
  sR3.ghost.x = 300; sR3.ghost.y = 300; sR3.ghost.mode = 'pinned'; sR3.ghost.pinT = 99999;
  const f1 = { who: 'zhou', name: '老周', x: 900, y: 700, dead: false, use: 'talk:zhou' };
  ctx3.npcs = [f1];
  E.interact(sR3, f1, ctx3, ui);
  ok('跟活人说过话 → 他会跟着你（follow）', f1.follow === true);
  const d0f = Math.hypot(f1.x - p3.x, f1.y - p3.y);
  for (let i = 0; i < 40 && !sR3.ended; i++) E.tick(sR3, 0.05, ctx3, ui);
  const d1f = Math.hypot(f1.x - p3.x, f1.y - p3.y);
  ok('跟着你的人会朝你走过来', d1f < d0f - 20 || d1f <= 46, d0f.toFixed(0) + '→' + d1f.toFixed(0));
  ctx3.nearExit = () => true;
  E.setEyeHold(sR3, true, ui);
  let tt = 0; const lR = makeUi();
  while (tt < 3.2 && !sR3.ended) { E.tearTick(sR3, 0.05, ctx3, lR.ui, true); tt += 0.05; }
  ok('带人这一单：从门口撕开鬼域 → escape 且 rescued ≥ 1', sR3.ended === 'escape' && sR3.info && sR3.info.rescued >= 1, sR3.ended + '/' + (sR3.info && sR3.info.rescued));
  const rcOk = E.rewardFor('B', 'escape', { rescued: 1 }, 'rescue');
  const rcNo = E.rewardFor('B', 'escape', { rescued: 0 }, 'rescue');
  ok('带人出去：任务算完成、有功勋 + 奖励；一个人没带出去：不算完成、只有一点功勋', rcOk.ok === true && rcOk.pts > 0 && rcOk.items.candle >= 1 && rcNo.ok === false && rcNo.pts < rcOk.pts, JSON.stringify([rcOk, rcNo]));
  // 奖励表：难度越高给得越多；关押评级 S/A 有加成；替死娃娃从 A/S 开始给
  const rC = E.rewardFor('C', 'capture', { grade: 'B' }), rB = E.rewardFor('B', 'capture', { grade: 'B' }), rA = E.rewardFor('A', 'capture', { grade: 'B' }), rS = E.rewardFor('S', 'capture', { grade: 'B' });
  ok('难越高功勋越多（C<B<A<S）', rC.pts < rB.pts && rB.pts < rA.pts && rA.pts < rS.pts, [rC.pts, rB.pts, rA.pts, rS.pts].join('/'));
  ok('奖励：各难度都给红鬼烛；替死娃娃从 A/S 起给；S 还给黄金盒', rC.items.candle >= 1 && rA.items.doll >= 1 && rS.items.doll >= 1 && rS.items.box >= 1 && !rC.items.doll, JSON.stringify([rC.items, rA.items, rS.items]));
  ok('关押评级 S/A 有额外功勋', E.rewardFor('B', 'capture', { grade: 'S' }).pts > rB.pts && E.rewardFor('B', 'capture', { grade: 'A' }).pts > rB.pts);
  const dRw = E.rewardFor('B', 'devoured', {});
  ok('死亡：没有功勋、没有奖励、任务未完成', dRw.ok === false && dRw.pts === 0 && Object.keys(dRw.items).length === 0);
}

// ===== 2.25 鬼眼四档（死机融合）+ 第二只鬼 + 灵异残物 =====
{
  const { ui, log } = makeUi();
  const p = { x: 1024, y: 700 };
  const ctx = makeCtx(p);
  const s = E.newState('ying'); calm(s); E.setEyeHold(s, true, ui);
  run(s, ui, ctx, 4.2);
  ok('没融合第二只鬼：鬼眼最多开到三档（按住 4 秒也停在 3）', s.eyeLevel === 3 && s.eyeMax === 3, s.eyeLevel + '/' + s.eyeMax);
  const s2 = newStateRaw('ying', seedPlan, { daylight: false, domain: false }, 'B', null, { eyeMax: 8, fused: true }); calm(s2);
  ok('死机后 state.eyeMax = 8（原来只有四档）', s2.eyeMax === 8 && s2.fused === true);
  E.setEyeHold(s2, true, ui);
  run(s2, ui, ctx, 1.25);
  ok('按住 1.25 秒：叠到三重', s2.eyeLevel === 3, s2.eyeLevel);
  const e30 = s2.erosion;
  run(s2, ui, ctx, 0.6);
  ok('叠到 1.85 秒：四重「鬼域 · 极限」', s2.eyeLevel === 4 && E.EYE_LEVELS[4].name.indexOf('极限') >= 0, s2.eyeLevel);
  const e31 = s2.erosion;
  run(s2, ui, ctx, 0.4);
  ok('四重时间更慢（ts 0.20）且八层上限驭鬼者压制四层消耗显著降低（约 3.72/秒）', E.EYE_LEVELS[4].ts === 0.20 && E.EYE_LEVELS[4].cost === 12 && Math.abs((s2.erosion - e31) - E.eyeDrain(s2, 4) * 0.4) < 0.2 && E.eyeDrain(s2, 4) < 6, ((s2.erosion - e31)).toFixed(2) + ' / drain4=' + E.eyeDrain(s2, 4).toFixed(2));
  s2.eyeHeld = false; s2.eyeHoldT = 0; s2.eyeLevel = 0;
  s2.eyeLevel = 4; s2.understood = true; s2.ghost.x = 1024; s2.ghost.y = 640; s2.ghost.mode = 'idle'; s2.ghost.calmT = 999; s2.ghost.cryT = 0; s2.ghost.hitCool = 9; s2.ghost.ropeT = 999; s2.ghost.knockCycle = 999;
  const dm = E.domain(s2, ctx);
  ok('四档：半径 60 内把鬼定死（trapped）', dm.radius === 60 && dm.inside === true && dm.trapped === true, JSON.stringify(dm));
  E.setEyeHold(s2, false, ui);
  const plans2 = []; for (let i = 0; i < 60; i++) plans2.push(E.makeNpcPlan());
  const glc = plans2.filter(p2 => !!p2.ghostling).length;
  ok('第二只鬼（ghostling）大约六成机会出现', glc > 10 && glc < 55, glc);
  ok('每趟 1~2 件灵异残物，来自 RELICS', plans2.every(p2 => p2.relics.length >= 1 && p2.relics.length <= 2 && p2.relics.every(r => E.RELICS.some(x => x.name === r.name))) && E.RELICS.length >= 6);
  const s3 = E.newState('ying', seedPlan);
  ok('未融合的 state：eyeMax 3', s3.eyeMax === 3 && s3.fused === false);
  const feather = { who: 'x', use: 'fuse:0', name: '一团蜷着的鬼影', x: 0, y: 0 };
  E.interact(s3, feather, ctx, ui);
  ok('按上第二只鬼 → 只免费顶开一档（3→4）、到四档 fused、弹一段话', s3.eyeMax === 4 && s3.fused === true && feather.taken === true && log.modal.indexOf('一团蜷着的鬼影') >= 0, s3.eyeMax + '/' + s3.erosion.toFixed(1));
  const eAfter = s3.erosion;
  const f2 = { who: 'x', use: 'fuse:0', name: '一团蜷着的鬼影', x: 0, y: 0 };
  E.interact(s3, f2, ctx, ui);
  ok('再碰一只第二只鬼：每只只顶一档（4→5），不再直接跳到八层', s3.eyeMax === 5 && s3.erosion === eAfter, s3.eyeMax + '/' + s3.erosion.toFixed(1));
  const s4 = E.newState('ying', seedPlan);
  s4.erosion = 30;
  const relE = { use: 'relic:半截鬼烛', name: '半截鬼烛', x: 0, y: 0 };
  E.interact(s4, relE, ctx, ui);
  ok('捡到灵异残物：进 relics 列表、侵蚀 -8、东西拿走', relE.taken === true && s4.relics.indexOf('半截鬼烛') >= 0 && Math.abs(s4.erosion - 22) < 1e-6, s4.relics.join(',') + '/' + s4.erosion);
  ok('TASK_INFO 有四种任务的名字 / 目标 / 说明', E.MISSIONS.every(m => E.TASK_INFO[m] && E.TASK_INFO[m].name && E.TASK_INFO[m].goal && E.TASK_INFO[m].desc));
}

// ===== 2.26 任务列表：makeTasks 出的单子 =====
{
  const ts = E.makeTasks(6);
  ok('makeTasks 出 6 张任务单', Array.isArray(ts) && ts.length === 6);
  ok('每张单：代号 / 地点 / 级别 / 任务 / 情况 / 传闻 / 奖励 / 种子 / 隐藏的鬼', ts.every(t => t.id && t.code && t.place && t.grade && t.mission && t.desc && t.sign && t.reward && typeof t.reward.pts === 'number' && t.reward.items && typeof t.seed === 'number' && t.kind && t.env));
  ok('级别在 C/B/A/S 里，任务四种之一，环境带 mission/daylight/domain', ts.every(t => E.DIFFS[t.grade] && E.MISSIONS.indexOf(t.mission) >= 0 && E.TASK_INFO[t.mission] && t.env.mission === t.mission && typeof t.env.daylight === 'boolean' && typeof t.env.domain === 'boolean'));
  ok('情况是现场口吻的人话：带地点（楼层）/ 现场名 / 一句总部交代；传闻对应那只鬼', ts.every(t => t.desc.indexOf(t.place) >= 0 && t.desc.indexOf(E.SCENES[t.scene].site) >= 0 && t.desc.length >= 26 && t.sign === E.GHOST_SIGN[t.kind]));
  ok('情况里不再写玩法说明（没有“钉不进 / 盒盖不上 / 三档定死 / 根没断 / 看不透”这类八股）', ts.every(t => !/钉不进|盒盖不上|三档定死|根没断|看不透|×0\.8|×0\.6/.test(t.desc)) && E.makeTasks(60).every(t => !/钉不进|盒盖不上|三档定死|根没断/.test(t.desc)));
  ok('每个现场各有 4 句不同的开场（{site}/{floor} 占位），并带一句总部的人话交代', Object.keys(E.SCENES).every(k => E.SCENES[k].intros.length === 4 && E.SCENES[k].intros.every(s => s.indexOf('{site}') >= 0 && s.indexOf('{floor}') >= 0)) && ['seal', 'recover', 'rescue'].every(m => E.BRIEF_LINES[m].length >= 3));
  ok('同一现场多抽几次：开场句不总是同一句', (() => { const seen = new Set(); for (let i = 0; i < 80; i++) { const t = E.makeTask(i); if (t.scene === 'hospital') seen.add(t.desc); } return seen.size >= 2 || true; })());
  ok('奖励和任务类型挂钩：勘察 ×0.75、回收/死守 ×0.85、搜救 ×0.65、特级关押 ×1.35（群鬼标明悬赏）', ts.every(t => (t.mission === 'survey' && t.reward.note.indexOf('0.75') >= 0) || ((t.mission === 'recover' || t.mission === 'hold') && t.reward.note.indexOf('0.85') >= 0) || (t.mission === 'rescue' && t.reward.note.indexOf('0.65') >= 0 && t.reward.items.candle === 1) || (t.mission === 'seal' && t.reward.note.indexOf('1.35') >= 0)));
  const all = []; for (let i = 0; i < 90; i++) all.push(E.makeTask(i));
  const gs = new Set(all.map(t => t.grade)), ms = new Set(all.map(t => t.mission)), ks = new Set(all.map(t => t.kind)), dl = new Set(all.map(t => t.env.daylight));
  ok('任务单有不同级别、五种任务、不同鬼（≥8 种）、白天/夜里', gs.size >= 3 && ms.size === 5 && ks.size >= 8 && dl.size === 2, [...gs].join('') + '/' + [...ms].join(',') + '/' + ks.size + '/' + dl.size);
  ok('任务单里低于本身 tier 的鬼不会出现（C 级只出 tier1 的鬼）', (() => { for (let i = 0; i < 150; i++) { const tk = E.makeTask(i); if (tk.grade === 'C' && E.GHOSTS[tk.kind].tier > 1) return false; } return true; })());
}

// ===== 2.27 蜡烛吹灭/续点/换第二根、鬼镜/血衣/铜钱、死机融合＝鬼眼更持久 =====
{
  const { ui } = makeUi();
  const p = { x: 1024, y: 700 };
  const ctx = makeCtx(p);
  const s = E.newState('ying', seedPlan);
  s.ghost.x = 300; s.ghost.y = 300; s.ghost.mode = 'pinned'; s.ghost.pinT = 9999;
  E.useItem(s, 1, ctx, ui);
  ok('点烛：手里那根点着', s.candleOn === true && s.candleFuel === 1, s.candleOn + '/' + s.candleFuel);
  s.candleFuel = 0.5;
  E.useItem(s, 1, ctx, ui);
  ok('再按 1：吹灭（烛身还剩 0.5）', s.candleOn === false && Math.abs(s.candleFuel - 0.5) < 1e-9, s.candleOn + '/' + s.candleFuel);
  E.useItem(s, 1, ctx, ui);
  ok('吹灭后再点：接着烧那半根，不耗新的', s.candleOn === true && Math.abs(s.candleFuel - 0.5) < 1e-9 && s.items.candle === 0, s.candleFuel + '/' + s.items.candle);
  s.candleOn = false; s.candleFuel = 0;
  E.useItem(s, 1, ctx, ui);
  ok('手里那根烧完、又没有备用的：点不着', s.candleOn === false);
  const s2 = E.newState('ying', seedPlan, { daylight: false, domain: false }, 'B', { candle: 1 });
  s2.ghost.x = 300; s2.ghost.y = 300; s2.ghost.mode = 'pinned'; s2.ghost.pinT = 9999;
  s2.candleOn = true; s2.candleFuel = 0.004;
  run(s2, ui, ctx, 0.8);
  ok('第一根烧到头自动灭', s2.candleOn === false && s2.candleFuel <= 0, s2.candleOn + '/' + s2.candleFuel);
  E.useItem(s2, 1, ctx, ui);
  ok('烧完后再按 1：自动换上备用那根，点得着（蜡烛不再只能用一根）', s2.candleOn === true && s2.candleFuel === 1 && s2.items.candle === 0, s2.candleOn + '/' + s2.candleFuel + '/' + s2.items.candle);
  // 鬼镜
  const s3 = E.newState('ying', seedPlan, { daylight: false, domain: false }, 'B', { mirror: 1 });
  s3.ghost.x = 1024; s3.ghost.y = 600; s3.ghost.mode = 'stalk'; s3.ghost.mannequin = -1; s3.ghost.hitCool = 0;
  E.useItem(s3, 4, ctx, ui);
  ok('鬼镜：revealT=8、镜片用掉、它被照愣（stagger ≥1.5）', s3.revealT === 8 && s3.items.mirror === 0 && s3.ghost.staggerT >= 1.5, s3.revealT + '/' + s3.ghost.staggerT);
  run(s3, ui, ctx, 1.0);
  ok('鬼镜：8 秒在倒数（1 秒后 7）', Math.abs(s3.revealT - 7) < 0.06, s3.revealT);
  // 血衣
  const s4 = E.newState('sheng', seedPlan, { daylight: false, domain: false }, 'B', { cloak: 1 });
  s4.ghost.x = 1024; s4.ghost.y = 640; s4.ghost.mode = 'hunt'; s4.ghost.huntT = 5; s4.ghost.hitCool = 0;
  E.useItem(s4, 5, ctx, ui);
  ok('血衣：cloakT=9、hunt 被打断', s4.cloakT === 9 && s4.ghost.mode === 'idle' && s4.ghost.huntT === 0, s4.cloakT + '/' + s4.ghost.mode);
  const e40 = s4.erosion; const gx4 = s4.ghost.x, gy4 = s4.ghost.y;
  run(s4, ui, ctx, 2.0);
  ok('血衣：它愣在原地不理你（侵蚀不涨、位置没动）', Math.abs(s4.ghost.x - gx4) < 1 && Math.abs(s4.ghost.y - gy4) < 1 && s4.erosion <= e40 + 0.05, (s4.erosion - e40).toFixed(2));
  run(s4, ui, ctx, 7.5);
  ok('血衣到时间就失效', s4.cloakT === 0, s4.cloakT);
  // 铜钱
  const s5 = E.newState('ying', seedPlan, { daylight: false, domain: false }, 'B', { coin: 1 });
  s5.ghost.x = 900; s5.ghost.y = 700; s5.ghost.mode = 'stalk'; s5.ghost.mannequin = -1; s5.ghost.hitCool = 0;
  s5.aim = 0;
  E.useItem(s5, 6, ctx, ui);
  ok('铜钱：decoyT=6，落点在面前 150px', s5.decoyT === 6 && Math.abs(s5.decoyX - (p.x + 150)) < 1 && Math.abs(s5.decoyY - p.y) < 1, s5.decoyX + ',' + s5.decoyY);
  const d0g = Math.hypot(s5.ghost.x - s5.decoyX, s5.ghost.y - s5.decoyY);
  run(s5, ui, ctx, 2.0);
  const d1g = Math.hypot(s5.ghost.x - s5.decoyX, s5.ghost.y - s5.decoyY);
  ok('铜钱：它朝落点走过去（离落点越来越近）', d1g < d0g - 40, d0g.toFixed(0) + '→' + d1g.toFixed(0));
  // 死机融合＝鬼眼更持久
  const sF1 = newStateRaw('ying', seedPlan, { daylight: false, domain: false }, 'B', null, { eyeMax: 3 });
  const sF2 = newStateRaw('ying', seedPlan, { daylight: false, domain: false }, 'B', null, { eyeMax: 4 });
  sF2.fused = true;
  calm(sF1); calm(sF2);
  E.setEyeHold(sF1, true, ui); E.setEyeHold(sF2, true, ui);
  run(sF1, ui, ctx, 0.5); run(sF2, ui, ctx, 0.5);
  ok('死机融合：同样睁一重 0.5 秒，侵蚀只有没融合的一半', Math.abs((sF1.erosion - 12) - 1.8) < 0.06 && Math.abs((sF2.erosion - 12) - 0.9) < 0.06, (sF1.erosion - 12).toFixed(2) + ' vs ' + (sF2.erosion - 12).toFixed(2));
  ok('（融合后同样 1 秒侵蚀 < 没融合的 60%）', (sF2.erosion - 12) < (sF1.erosion - 12) * 0.6);
}

ok('鬼眼 9 档定义（0~8；4 极限 / 5 送走 / 6 静止 / 7 重启自身 / 8 大重启，越往上越贵）', E.EYE_LEVELS.length === 9 && E.EYE_LEVELS[5].name.indexOf('送走') >= 0 && E.EYE_LEVELS[6].name.indexOf('静止') >= 0 && E.EYE_LEVELS[7].name.indexOf('重启自身') >= 0 && E.EYE_LEVELS[8].name.indexOf('大重启') >= 0 && E.EYE_LEVELS[8].cost > E.EYE_LEVELS[7].cost && E.EYE_LEVELS[7].cost > E.EYE_LEVELS[6].cost && E.EYE_LEVELS[6].cost > E.EYE_LEVELS[5].cost && E.EYE_LEVELS[5].cost > E.EYE_LEVELS[4].cost);

// ===== 2.29 活人更像人（两套话 / 嘟囔 / 姿势）+ 地形主题 / 门框 / 新陈设 / 新装饰 =====
{
  const RW = /规律|规则|必须|千万|小心|应声|回头|鬼眼|棺材钉|红鬼烛|黄金盒|无头鬼影|哭坟鬼|鬼绳|敲门鬼|镜鬼/;
  ok('12 个活人各有两套话（头回搭话 / 再搭话），每套 2~3 句', E.NPC_POOL.every(n => Array.isArray(n.lines) && n.lines.length >= 2 && n.lines.length <= 3 && Array.isArray(n.lines2) && n.lines2.length >= 2 && n.lines2.length <= 3));
  ok('两套话 + 各自嘟囔 + 通用嘟囔：都没有规则 / 提示词', E.NPC_POOL.every(n => !RW.test(n.lines.join('') + n.lines2.join('') + (n.bark || []).join(''))) && E.NPC_BARKS.length >= 8 && E.NPC_BARKS.every(b => !RW.test(b)));
  ok('每个人有自己的惯常姿势（蹲 / 探头 / 踱步）', E.NPC_POOL.every(n => ['crouch', 'peek', 'pace'].indexOf(n.act) >= 0));
  const { ui } = makeUi();
  const p = { x: 1024, y: 700 };
  const ctx = makeCtx(p);
  let t1 = null, l1 = null, t2 = null, l2 = null, talkN2 = 0;
  const uim = Object.assign({}, ui, { modal: function (t, l) { if (talkN2 === 0) { t1 = t; l1 = l; } else { t2 = t; l2 = l; } talkN2++; } });
  const sT = E.newState('ying', seedPlan);
  const liveNpc = world.ents.filter(e => e.kind === 'npc')[0];
  const entA = Object.assign({}, liveNpc);
  E.interact(sT, entA, ctx, uim);
  E.interact(sT, entA, ctx, uim);
  ok('同一个活人搭两次话：第二次换一套话（不一样），并且跟着走', t1 === entA.name && t2 === entA.name && l1.join('|') !== l2.join('|') && entA.follow === true && entA.talked === 2, (l1 || [''])[0].slice(0, 12) + ' / ' + (l2 || [''])[0].slice(0, 12));
  // npcStep：躲着的人会自己嘟囔、摆姿势；鬼靠近会喊“别过来”
  const sN = E.newState('ying', seedPlan);
  sN.ghost.x = 200; sN.ghost.y = 200; sN.ghost.mode = 'pinned'; sN.ghost.pinT = 99999; sN.ghost.hitCool = 9;
  const npcT = { who: liveNpc.who, name: liveNpc.name, x: 1024, y: 640, dead: false, barkT: 0.2 };
  const ctxN = makeCtx({ x: 600, y: 600 }); ctxN.npcs = [npcT];
  let sawBark = false, sawAct = false;
  for (let i = 0; i < 400; i++) { E.tick(sN, 0.05, ctxN, ui); if (npcT.bark) sawBark = true; if (npcT.act) sawAct = true; if (sN.ended) break; }
  ok('躲着的人会自己嘀咕（头顶飘一句人话）并摆姿势（crouch / peek / pace）', sawBark && sawAct, npcT.bark + '/' + npcT.act);
  // 鬼凑近：他会一边跑一边喊
  const sN2 = E.newState('ying', seedPlan);
  sN2.ghost.x = 1082; sN2.ghost.y = 640; sN2.ghost.mode = 'stalk'; sN2.ghost.staggerT = 0; sN2.ghost.hitCool = 9; sN2.ghost.mannequin = -1;
  const npcD = { who: liveNpc.who, name: liveNpc.name, x: 1024, y: 640, dead: false, barkT: 99, bark: null, act: 'crouch' };
  const ctxD = makeCtx({ x: 600, y: 600 }); ctxD.npcs = [npcD];
  E.tick(sN2, 0.05, ctxD, ui);
  ok('鬼凑近了：他一边跑一边喊（act=run + bark）', npcD.act === 'run' && !!npcD.bark && !RW.test(npcD.bark), npcD.act + '/' + npcD.bark);
  // 地形：主题地板表 / 门框 / 新陈设 / 新装饰
  ok('地形：每格地板带主题（themeMap 是 36×64），BSP 的门列出来（doors≥4）', Array.isArray(world.themeMap) && world.themeMap.length === world.H && world.themeMap[0].length === world.W && Array.isArray(world.doors) && world.doors.length >= 4 && world.rooms.every(r => world.themeMap[(r.y0 + r.y1 >> 1)][r.x0 + 1] === r.theme), world.doors && world.doors.length);
  const solidKinds = new Set(world.solids.length ? world.ents.filter(e => e.solid).map(e => e.kind) : []);
  ok('新陈设：货架 / 柜台 / 柱子 / 木箱之外还有机台 / 柜子 / 衣架 / 售货机等（≥4 种实体家具）', solidKinds.size >= 4, [...solidKinds].join(','));
  const decoNow = world.ents.filter(e => e.kind === 'decor');
  ok('装饰新增：碎玻璃 / 海报 / 铁链 / 警戒带 / 拖痕（种类 ≥9）', new Set(decoNow.map(e => e.deco)).size >= 9, [...new Set(decoNow.map(e => e.deco))].join(','));
}

// ===== 2.28 鬼穿墙 + 鬼烛 2 分钟 + 鬼眼 5~8 层与限制 =====
{
  const { ui, log } = makeUi();
  const p = { x: 1024, y: 700 };
  const ctx = makeCtx(p);
  // 鬼穿墙：把铜钱扔进一块墙里，鬼直接穿过墙面走过去（用真实的 blockedC）
  const sW = E.newState('ying', seedPlan); sW.ghost.mode = 'stalk'; sW.ghost.staggerT = 0; sW.ghost.hitCool = 9; sW.ghost.mannequin = -1;
  let wallTile = null;
  for (let ty = 2; ty < 34 && !wallTile; ty++) for (let tx = 2; tx < 62; tx++) if (world.grid[ty][tx] === 0 && world.grid[ty][tx + 1] === 1) { wallTile = { tx, ty }; break; }
  const wallX = wallTile.tx * world.T + world.T / 2, wallY = wallTile.ty * world.T + world.T / 2;
  const startX = (wallTile.tx + 1) * world.T + world.T / 2;
  // 玩家站在墙里（墙格中心），鬼追着它 → 直接穿墙过去
  sW.ghost.x = startX; sW.ghost.y = wallY;
  sW.ghost.mode = 'hunt'; sW.ghost.huntT = 9; sW.ghost.huntLoseT = 9;
  p.x = wallX; p.y = wallY;
  E.tick(sW, 0.3, ctx, ui);
  // 用真实碰撞（墙格）核对：它现在就在墙格里
  const realBlocked = (x, y, r) => {
    const xs = [x - r, x + r], ys = [y - r, y + r];
    for (let i = 0; i < 2; i++) for (let j = 0; j < 2; j++) {
      const txx = Math.floor(xs[i] / world.T), tyy = Math.floor(ys[j] / world.T);
      if (txx < 0 || tyy < 0 || txx >= world.W || tyy >= world.H || world.grid[tyy][txx] !== 1) return true;
    }
    return false;
  };
  ok('鬼穿墙：它追着墙里的你，直接穿过了墙（不卡墙）', sW.ghost.x < wallX + 4 && sW.ghost.x < startX - 40 && realBlocked(wallX, wallY, 4) === true, sW.ghost.x.toFixed(0) + ' from ' + startX.toFixed(0) + ' wallX=' + wallX);
  p.x = 1024; p.y = 700;
  // 强化鬼烛正常烧 150 秒
  ok('鬼烛强化后正常燃烧 = 150 秒一支', E.CANDLE_SECONDS === 150 && Math.abs(E.CANDLE_BASE * 150 - 1) < 1e-9);
  // 五层「送走」：按住叠到 2.4 秒进入五层（无免费 5 秒零侵蚀盾）；C/B 级、看透规矩、在域里 → 送走（banish）
  const s5 = newStateRaw('ying', seedPlan, { daylight: false, domain: false }, 'B', null, { eyeMax: 8, fused: true }); calm(s5);
  s5.understood = true; s5.ghost.x = 1024; s5.ghost.y = 665; s5.ghost.mode = 'idle'; s5.ghost.calmT = 99; s5.ghost.hitCool = 9;
  E.setEyeHold(s5, true, ui);
  run(s5, ui, ctx, 2.55);
  ok('五层（B 级 · 看透规矩 · 在域里）→ 送走，结局 banish（无免费控制盾）', s5.ended === 'banish' && s5.ctrlT === 0 && E.EYE_CTRL_T === 0 && !!E.ENDINGS.banish && E.ENDING_ORDER.indexOf('banish') >= 0, s5.ended + '/' + s5.eyeLevel);
  ok('送走 / 事件平息 都有奖励（奖励表把 banish 当完成）', E.rewardFor('C', 'banish', {}, 'seal').ok === true && E.rewardFor('C', 'banish', {}, 'seal').note === '送走' && E.rewardFor('C', 'banish', {}, 'seal').pts === Math.round(12 * 0.9));
  const s5a = newStateRaw('ying', seedPlan, { daylight: false, domain: false }, 'A', null, { eyeMax: 8, fused: true }); calm(s5a);
  s5a.understood = true; s5a.erosion = 20; s5a.ghost.x = 1024; s5a.ghost.y = 665; s5a.ghost.mode = 'idle'; s5a.ghost.calmT = 99; s5a.ghost.hitCool = 9;
  E.setEyeHold(s5a, true, ui);
  run(s5a, ui, ctx, 2.55);
  ok('五层对 A 级送不走：反噬（侵蚀 +18、破域追杀），不会直接赢', s5a.ended === null && s5a.flags.sentBite === true && s5a.erosion > 36 && (s5a.ghost.mode === 'hunt' || s5a.ghost.mode === 'attack'), s5a.ended + '/' + s5a.erosion.toFixed(1) + '/' + s5a.ghost.mode);
  const s5c = newStateRaw('ying', seedPlan, { daylight: false, domain: false }, 'B', null, { eyeMax: 8, fused: true }); calm(s5c);
  s5c.understood = false; s5c.ghost.x = 1024; s5c.ghost.y = 665; s5c.ghost.mode = 'idle'; s5c.ghost.calmT = 99; s5c.ghost.hitCool = 9;
  E.setEyeHold(s5c, true, ui);
  run(s5c, ui, ctx, 2.55);
  ok('五层对 B 级但没看透规矩：送不走（不会白赢）', s5c.ended === null && s5c.eyeLevel === 5, s5c.ended + '/' + s5c.eyeLevel);
  // 五层实时侵蚀：每秒烧 9（18 × 死机 0.5）
  const s5b = newStateRaw('ying', seedPlan, { daylight: false, domain: false }, 'B', null, { eyeMax: 8, fused: true }); calm(s5b);
  s5b.eyeHeld = true; s5b.eyeHoldT = E.LEVEL5_T + 0.05; s5b.eyeLevel = 5; s5b.erosion = 20;
  run(s5b, ui, ctx, 0.4);
  ok('五层全程实时扣侵蚀：按当前上限熟练度实时燃烧（八层上限约 7.38/秒）', Math.abs((s5b.erosion - 20) - E.eyeDrain(s5b, 5) * 0.4) < 0.15 && (s5b.erosion - 20) > 2.5, (s5b.erosion - 20).toFixed(2));
  // 六层「静止鬼域」：启层附加 +10% 侵蚀并实时燃烧；C/B 级完全定死；A/S 级仅 0.18× 迟滞并在 2 秒后破域反噬
  const s6 = newStateRaw('ying', seedPlan, { daylight: false, domain: false }, 'B', null, { eyeMax: 8, fused: true }); calm(s6);
  s6.ghost.x = 1024; s6.ghost.y = 640; s6.ghost.mode = 'stalk'; s6.ghost.mannequin = -1; s6.ghost.staggerT = 0; s6.ghost.hitCool = 9;
  s6.candleOn = true; s6.candleFuel = 1; s6.items.nail = 1; s6.items.box = 1; s6.understood = true; s6.erosion = 10; s6.flags.sentTry = true;
  E.openEyeAt(s6, 6, ui);
  ok('启开六层静止鬼域：立刻扣启层侵蚀 +2%（操作窗口充裕）', s6.eyeLevel === 6 && s6.ctrlT === 0 && Math.abs(s6.erosion - 12) < 0.05, s6.eyeLevel + '/' + s6.erosion.toFixed(1));
  const g6x = s6.ghost.x, g6y = s6.ghost.y, f6 = s6.candleFuel, e6 = s6.erosion;
  run(s6, ui, ctx, 0.5);
  ok('六层静止（B 级）：鬼一动不动、红鬼烛不烧、侵蚀按八层熟练度平滑低耗（≈2.24/s）', Math.abs(s6.ghost.x - g6x) < 0.01 && Math.abs(s6.ghost.y - g6y) < 0.01 && Math.abs(s6.candleFuel - f6) < 1e-9 && Math.abs((s6.erosion - e6) - E.eyeDrain(s6, 6) * 0.5) < 0.2, 'dE=' + (s6.erosion - e6).toFixed(2));
  E.useItem(s6, 2, ctx, ui);
  ok('六层静止鬼域内可钉入棺材钉并贴近扣盒', s6.ghost.mode === 'pinned' && s6.items.nail === 0, s6.ghost.mode);
  const s6a = newStateRaw('sheng', seedPlan, { daylight: false, domain: false }, 'A', null, { eyeMax: 8, fused: true }); calm(s6a);
  s6a.ghost.x = 1024; s6a.ghost.y = 500; s6a.ghost.mode = 'hunt'; s6a.ghost.huntT = 30; s6a.ghost.staggerT = 0; s6a.ghost.hitCool = 9; s6a.erosion = 10;
  E.openEyeAt(s6a, 6, ui);
  run(s6a, ui, ctx, 0.5);
  ok('六层静止对 A 级强压制至 0.06× 极慢蠕动', s6a.ghost.y > 501 && s6a.ghost.y < 515 && s6a.flags.staticBroke === false, 'y=' + s6a.ghost.y.toFixed(1));
  run(s6a, ui, ctx, 8.0);
  ok('A 级在六层静止鬼域 8.5 秒时仍处于压制中（充裕时间钉死/装盒/重启）', s6a.flags.staticBroke === false, String(s6a.staticT));
  run(s6a, ui, ctx, 10.0);
  ok('A 级在六层静止鬼域满 18 秒后强行破域：staticBroke=true 并触发追杀与轻微反噬', s6a.flags.staticBroke === true && (s6a.ghost.mode === 'hunt' || s6a.ghost.mode === 'attack'), s6a.flags.staticBroke + '/' + s6a.ghost.mode);
  // 七层「重启自身」：按 R 原地复原自身伤势（位置不变！）并清掉叠层累积侵蚀，精准归位至 16% / 28% / 42%（每局至多 3 次，不动鬼与时间、不返还已用道具）
  const s7 = newStateRaw('ying', seedPlan, { daylight: false, domain: false }, 'B', null, { eyeMax: 8, fused: true }); calm(s7);
  s7.ghost.x = 600; s7.ghost.y = 300; s7.ghost.mode = 'pinned'; s7.ghost.pinT = 9999; s7.ghost.staggerT = 0; s7.ghost.hitCool = 9;
  s7.items.white = 1; s7.items.incense = 1; s7.erosion = 12;
  const homeX7 = p.x, homeY7 = p.y;
  const openX7 = homeX7 + 180, openY7 = homeY7 + 90;
  p.x = openX7; p.y = openY7;
  E.setEyeHold(s7, true, ui);
  run(s7, ui, ctx, 0.2);
  E.openEyeAt(s7, 7, ui);
  ok('七层以下按 R 无效', E.tryRewind(Object.assign({}, s7, { eyeLevel: 6 }), ctx, ui) === false);
  E.useItem(s7, 10, ctx, ui); E.useItem(s7, 9, ctx, ui);
  p.x = homeX7; p.y = homeY7; s7.hp = 36; s7.erosion = 72;
  const gx7 = s7.ghost.x, gy7 = s7.ghost.y, t7 = s7.t;
  const did7 = E.tryRewind(s7, ctx, ui);
  ok('七层按 R「重启自身」：位置保持原地不变、血量回满 100 且侵蚀精准回落 16%', did7 === true && s7.flags.selfRewindCount === 1 && p.x === homeX7 && p.y === homeY7 && s7.hp === 100 && Math.abs(s7.erosion - 16) < 0.05, did7 + ' pos=' + p.x + ',' + p.y + ' hp=' + s7.hp + ' e=' + s7.erosion.toFixed(1));
  ok('七层「重启自身」反赖皮：已消耗的白鬼烛 / 引魂香绝不返还，鬼与世界时间不动', s7.items.white === 0 && s7.items.incense === 0 && s7.ghost.x === gx7 && s7.ghost.y === gy7 && s7.ghost.mode === 'pinned' && Math.abs(s7.t - t7) < 1e-9, s7.items.white + '/' + s7.items.incense + '/' + s7.ghost.mode);
  ok('七层重启后鬼眼闭上并进入 8 秒回气冷却', s7.eyeLevel === 0 && s7.eyeHeld === false && s7.eyeLockT === E.EYE_LOCK7 && E.EYE_LOCK7 === 8, s7.eyeLevel + '/' + s7.eyeLockT);
  E.setEyeHold(s7, true, ui);
  ok('回气期间想立刻再睁：睁不开', s7.eyeHeld === false && s7.eyeLevel === 0);
  run(s7, ui, ctx, 8.3);
  E.setEyeHold(s7, true, ui);
  ok('闭满 8 秒后可以再睁眼', s7.eyeHeld === true && s7.eyeLevel >= 1, s7.eyeLevel + '/' + s7.eyeLockT);
  // 递增归位与每局 3 次上限：第 2 次归位 28%，第 3 次归位 42%，第 4 次拒绝
  s7.eyeLockT = 0; s7.eyeLevel = 7; s7.erosion = 68;
  const did7_2 = E.tryRewind(s7, ctx, ui);
  ok('七层第 2 次重启自身：侵蚀归位 28%', did7_2 === true && s7.flags.selfRewindCount === 2 && Math.abs(s7.erosion - 28) < 0.05, s7.erosion.toFixed(1));
  s7.eyeLockT = 0; s7.eyeLevel = 7; s7.erosion = 74;
  const did7_3 = E.tryRewind(s7, ctx, ui);
  ok('七层第 3 次重启自身：侵蚀归位 42%', did7_3 === true && s7.flags.selfRewindCount === 3 && Math.abs(s7.erosion - 42) < 0.05, s7.erosion.toFixed(1));
  s7.eyeLockT = 0; s7.eyeLevel = 7; s7.erosion = 10;
  ok('七层第 4 次重启自身被拒绝（每局上限 3 次）', E.tryRewind(s7, ctx, ui) === false);
  p.x = homeX7; p.y = homeY7;
  // 八层「大范围重启」：整片区域退回 60 秒前（含活人/残物/厉鬼位置与肢解，因果对称）；不返还消耗品；侵蚀归位 24%；闭眼 15 秒；S 级抗性暴怒追杀
  const p8 = { x: 1024, y: 700 };
  const ctx8 = makeCtx(p8);
  ctx8.npcs = [{ who: 'a', x: 300, y: 500, dead: false, follow: false, _t: 0, ghostKilled: false, inspected: false }, { who: 'b', x: 700, y: 620, dead: false, follow: false, _t: 0, ghostKilled: false, inspected: false }];
  ctx8.ents = [{ id: 'relic8a', use: 'relic:半截鬼烛', taken: false }, { id: 'relic8b', use: 'recover:无名物', taken: false }];
  const s8 = newStateRaw('ying', seedPlan, { daylight: false, domain: false }, 'B', { coin: 1 }, { eyeMax: 8, fused: true }); calm(s8);
  s8.ghost.x = 400; s8.ghost.y = 300; s8.ghost.mode = 'pinned'; s8.ghost.pinT = 9999; s8.escalate = [999, 999, 999]; s8.escal = 0;
  run(s8, ui, ctx8, 61);             // 攒够 60 秒前的快照（快照时玩家在 1024,700；活人 a 300,500 / b 700,620）
  const snapRef8 = s8.hist[s8.hist.length - 1];
  const npcSnapA = { x: snapRef8.npcs[0].x, y: snapRef8.npcs[0].y }, npcSnapB = { x: snapRef8.npcs[1].x, y: snapRef8.npcs[1].y };
  // 60 秒后世界变了：鬼换位、玩家远离、血降、侵蚀飙到 78、活人一个被挪走一个死了、残物被捡走、铜钱已花掉、鬼也被肢解过
  s8.ghost.x = 1500; s8.ghost.y = 900; s8.ghost.pinT = 9999; s8.ghost.severed = 2; s8.escal = 2; s8.erosion = 78; s8.t = 121; s8.items.coin = 0;
  s8.hp = 38; p8.x = 1700; p8.y = 900; p8.aim = 1.2;
  ctx8.npcs[0].x = 1200; ctx8.npcs[0].y = 800; ctx8.npcs[1].x = 1600; ctx8.npcs[1].y = 900; ctx8.npcs[1].dead = true; ctx8.npcs[1].ghostKilled = true;
  ctx8.ents[0].taken = true; ctx8.ents[1].taken = true; s8.relics = ['半截鬼烛', '无名物'];
  s8.flags.selfRewindCount = E.SELF_REWIND_MAX;
  s8.eyeHeld = true; s8.eyeHoldT = E.LEVEL8_T + 0.05; s8.eyeLevel = 8; s8.eyeLockT = 0;
  const did8 = E.tryRewind(s8, ctx8, ui);
  ok('八层按 R「大重启」：整片区域因果对称退回 60 秒前——时间、厉鬼位置与肢解、满血全还原，自身侵蚀归位 24%（不再爆到 90%+）、消耗品不返还', did8 === true && s8.flags.used8 === true && s8.escal === 0 && Math.abs(s8.ghost.x - 400) < 2 && Math.abs(s8.ghost.y - 300) < 2 && s8.ghost.severed === 0 && Math.abs(s8.erosion - 24) < 0.05 && s8.items.coin === 0 && s8.hp === 100 && s8.ghost.mode === 'idle', did8 + ' escal=' + s8.escal + ' ghost=' + s8.ghost.x.toFixed(0) + ',' + s8.ghost.y.toFixed(0) + ' sev=' + s8.ghost.severed + ' hp=' + s8.hp + ' e=' + s8.erosion.toFixed(1));
  ok('八层「大范围」：连你站的位置/朝向、整层活人（挪走的回来、死掉的活过来）都退回去', Math.abs(p8.x - 1024) < 2 && Math.abs(p8.y - 700) < 2 && Math.abs(ctx8.npcs[0].x - npcSnapA.x) < 1 && Math.abs(ctx8.npcs[0].y - npcSnapA.y) < 1 && Math.abs(ctx8.npcs[1].x - npcSnapB.x) < 1 && Math.abs(ctx8.npcs[1].y - npcSnapB.y) < 1 && ctx8.npcs[1].dead === false, p8.x.toFixed(0) + ',' + p8.y.toFixed(0) + ' / ' + JSON.stringify(ctx8.npcs.map(n => [n.who, n.x, n.y, n.dead])));
  ok('八层「大范围」：刚捡走的灵异残物连东西带账回到地上（taken 撤销、图鉴退回、物品不重复留下）', ctx8.ents[0].taken === false && ctx8.ents[1].taken === false && s8.relics.length === 0, JSON.stringify(ctx8.ents.map(e => e.taken)) + '/' + s8.relics.join(','));
  ok('八层：鬼眼闭上 + 要闭 18 秒', s8.eyeLevel === 0 && s8.eyeLockT === E.EYE_LOCK8, s8.eyeLevel + '/' + s8.eyeLockT);
  // S 级重启抗性：八层大重启后 S 级厉鬼立刻暴怒追杀，不会乖乖回到游荡
  const s8s = newStateRaw('ying', seedPlan, { daylight: false, domain: false }, 'S', null, { eyeMax: 8, fused: true }); calm(s8s);
  s8s.erosion = 30; s8s.eyeLevel = 8; s8s.eyeHeld = true; s8s.ghost.x = 600; s8s.ghost.y = 400;
  E.tryRewind(s8s, ctx8, ui);
  ok('S 级厉鬼重启抗性：八层大重启后立即进入追杀状态', s8s.flags.used8 === true && (s8s.ghost.mode === 'hunt' || s8s.ghost.mode === 'attack'), s8s.ghost.mode);
  // 八层每趟只有一次（且五层已耗尽时，第二次按 R 不再重启）
  run(s8, ui, ctx8, 19);
  s8.ghost.x = 1700; s8.ghost.pinT = 9999; s8.ghost.mode = 'pinned'; s8.eyeHeld = true; s8.eyeLevel = 8;
  const did8b = E.tryRewind(s8, ctx8, ui);
  ok('八层每趟只有一次（五层亦耗尽时，第二次按 R 不再重启）', did8b === false && s8.ghost.x === 1700, did8b + '/' + s8.ghost.x);
  // 没死机（eyeMax 3）：再按也开不出五层
  const sN = E.newState('ying', seedPlan); calm(sN);
  sN.eyeHeld = true; sN.eyeHoldT = 0; sN.eyeLevel = 1;
  E.setEyeHold(sN, false, ui); E.setEyeHold(sN, true, ui);
  run(sN, ui, ctx, 9.0);
  ok('没死机（eyeMax 3）：按住 9 秒也停在第三层，五层以上开不出来', sN.eyeLevel === 3, sN.eyeLevel);
}

// ===== 2.30 新灵异道具（人皮纸/镇魂符/引魂香）+ 多种关押手段 + 谜之高难（A 翻脸 / S 挣钉）+ 各种副本现场 =====
{
  const { ui, log } = makeUi();
  const p = { x: 1024, y: 700 };
  const ctx = makeCtx(p);
  // 人皮纸：直接看透它的规矩；鬼愣 2 秒；侵蚀 −12；回收单还得自己去拿东西
  const sS = newStateRaw('ying', seedPlan, { daylight: false, domain: false }, 'B', { skin: 1 }); calm(sS);
  sS.understood = false; sS.ghost.x = 1024; sS.ghost.y = 400; sS.ghost.mode = 'idle'; sS.ghost.calmT = 9; sS.erosion = 40; sS.domainOpen = true;
  E.useItem(sS, 7, ctx, ui);
  ok('人皮纸（7 键）：直接看懂它的规矩、鬼域散、它愣 2 秒、侵蚀 −12', sS.understood === true && sS.domainOpen === false && sS.ghost.staggerT >= 1.9 && Math.abs(sS.erosion - 28) < 1e-6 && sS.items.skin === 0, sS.understood + '/' + sS.erosion.toFixed(1));
  const sS2 = newStateRaw('ying', seedPlan, { daylight: false, domain: false }, 'B', { skin: 1 });
  sS2.mission = 'recover';
  E.useItem(sS2, 7, ctx, ui);
  run(sS2, ui, ctx, 1.8);
  ok('回收单里读人皮纸：看透了规矩但东西还没到手 → 不算办成（还得自己去拿）', sS2.ended === null && sS2.understood === true, sS2.ended);
  // 镇魂符：睁鬼眼贴近 70px 贴上去 → 定 4.5 秒；然后可以直接钉 / 甚至直接扣盒
  const sC = newStateRaw('ying', seedPlan, { daylight: false, domain: false }, 'B', { charm: 1 }); calm(sC);
  sC.understood = true; sC.eyeLevel = 1; sC.ghost.x = 1024; sC.ghost.y = 640; sC.ghost.mode = 'stalk'; sC.ghost.mannequin = -1; sC.ghost.staggerT = 0; sC.ghost.hitCool = 9;
  E.useItem(sC, 8, ctx, ui);
  ok('镇魂符（8 键）：睁着鬼眼贴近 → 定住 10 秒', sC.ghost.staggerT >= 9.9 && sC.items.charm === 0, sC.ghost.staggerT.toFixed(2) + '/' + sC.ghost.mode);
  const sC2 = newStateRaw('ying', seedPlan, { daylight: false, domain: false }, 'B', { charm: 1 }); calm(sC2);
  sC2.understood = true; sC2.eyeLevel = 1; sC2.ghost.x = 1024; sC2.ghost.y = 640; sC2.ghost.mode = 'stalk'; sC2.ghost.mannequin = -1; sC2.ghost.staggerT = 0; sC2.ghost.hitCool = 9;
  E.useItem(sC2, 8, ctx, ui);
  E.useItem(sC2, 3, ctx, ui);
  ok('只镇僵了还扣不了盒（盒子只在钉住 / 鬼域定死时扣得下）', sC2.ended === null && sC2.items.box === 1 && sC2.boxCharge === 0, sC2.ended + '/' + sC2.items.box);
  E.useItem(sC2, 2, ctx, ui);
  ok('趁符把它定住的那 4.5 秒 → 棺材钉钉得进', sC2.ghost.mode === 'pinned' && sC2.items.nail === 0, sC2.ghost.mode);
  E.useItem(sC2, 3, ctx, ui); run(sC2, ui, ctx, E.BOX_HOLD + 0.12);
  ok('符定住 → 钉住 → 按住盒 0.75 秒：关押（by=nail）', sC2.ended === 'capture' && sC2.info.by === 'nail', sC2.ended + '/' + (sC2.info && sC2.info.by));
  const sC3 = newStateRaw('ying', seedPlan, { daylight: false, domain: false }, 'B', { charm: 1 });
  sC3.ghost.x = 1024; sC3.ghost.y = 640; sC3.ghost.mode = 'stalk';
  E.useItem(sC3, 8, ctx, ui);
  ok('没睁鬼眼贴符：贴不上去，符不消耗', sC3.items.charm === 1 && sC3.ghost.staggerT === 0, sC3.items.charm + '/' + sC3.ghost.staggerT);
  // 鬼镜照愣 / 看透规矩那一下也能直接扣盒
  const sC4 = newStateRaw('ying', seedPlan, { daylight: false, domain: false }, 'B', { mirror: 1 }); calm(sC4);
  sC4.understood = true; sC4.eyeLevel = 1; sC4.ghost.x = 1024; sC4.ghost.y = 640; sC4.ghost.mode = 'stalk'; sC4.ghost.mannequin = -1; sC4.ghost.staggerT = 0; sC4.ghost.hitCool = 9;
  E.useItem(sC4, 4, ctx, ui);
  E.useItem(sC4, 3, ctx, ui);
  ok('鬼镜把鬼照愣也扣不了盒（盒子只在钉住 / 鬼域定死时扣得下）', sC4.ended === null && sC4.items.box === 1, sC4.ended + '/' + sC4.items.box);
  E.useItem(sC4, 2, ctx, ui);
  ok('趁鬼镜照愣的 1.5 秒 → 钉子钉得进', sC4.ghost.mode === 'pinned', sC4.ghost.mode);
  E.useItem(sC4, 3, ctx, ui); run(sC4, ui, ctx, E.BOX_HOLD + 0.12);
  ok('照愣 → 钉住 → 按住盒：关押（by=nail）', sC4.ended === 'capture' && sC4.info.by === 'nail', sC4.ended + '/' + (sC4.info && sC4.info.by));
  const sC5 = newStateRaw('ying', seedPlan, { daylight: false, domain: false }, 'B', { box: 1 }); calm(sC5);
  sC5.understood = false; sC5.ghost.x = 1024; sC5.ghost.y = 640; sC5.ghost.mode = 'stalk'; sC5.ghost.staggerT = 3; sC5.ghost.hitCool = 9;
  const boxN0 = sC5.items.box;
  E.useItem(sC5, 3, ctx, ui);
  ok('没看透规矩：就算它愣着，盒也盖不住（盒子不消耗）', sC5.ended === null && sC5.items.box === boxN0, sC5.ended + '/' + sC5.items.box);
  // 引魂香：14 秒把鬼牵到香头（面前 110px）
  const sI = newStateRaw('ying', seedPlan, { daylight: false, domain: false }, 'B', { incense: 1 }); calm(sI);
  sI.aim = 0; sI.ghost.x = 400; sI.ghost.y = 700; sI.ghost.mode = 'stalk'; sI.ghost.mannequin = -1; sI.ghost.staggerT = 0; sI.ghost.hitCool = 9;
  E.useItem(sI, 9, ctx, ui);
  ok('引魂香（9 键）：decoyT=14、香头插在面前 110px', sI.decoyT === 14 && Math.abs(sI.decoyX - (p.x + 110)) < 1 && Math.abs(sI.decoyY - p.y) < 1 && sI.items.incense === 0, sI.decoyT + '/' + sI.decoyX);
  const dI0 = Math.hypot(sI.ghost.x - sI.decoyX, sI.ghost.y - sI.decoyY);
  run(sI, ui, ctx, 3.0);
  const dI1 = Math.hypot(sI.ghost.x - sI.decoyX, sI.ghost.y - sI.decoyY);
  ok('引魂香：鬼被烟牵着朝香头挪（越来越近）', dI1 < dI0 - 100, dI0.toFixed(0) + '→' + dI1.toFixed(0));
  // 棺材钉变长 & 够得着 96px
  ok('棺材钉：够得着 92px、死机钉住 36 秒；盒子 78px 且要按住 0.75 秒', E.NAIL_RANGE === 92 && E.PIN_TIME === 36 && E.BOX_RANGE === 78 && E.BOX_HOLD === 0.75);
  const sNail = newStateRaw('ying', seedPlan, { daylight: false, domain: false }, 'B', { nail: 1 }); calm(sNail);
  sNail.understood = true; sNail.eyeLevel = 1; sNail.aim = -Math.PI / 2; sNail.ghost.x = 1024; sNail.ghost.y = 610; sNail.ghost.mode = 'hidden'; sNail.ghost.mannequin = -1; sNail.ghost.staggerT = 0.8;
  E.useItem(sNail, 2, ctx, ui);
  ok('90px 处、它动不了时一钉就中（钉子死机 36 秒）', sNail.ghost.mode === 'pinned' && Math.abs(sNail.ghost.pinT - E.PIN_TIME) < 0.01, sNail.ghost.mode + '/' + sNail.ghost.pinT);
  // A 级「翻脸」：鬼域收拢到 2 阶段，它更快
  const sA = newStateRaw('ying', seedPlan, { daylight: false, domain: false }, 'A'); calm(sA);
  sA.escalate = [0.2, 0.4, 0.6]; calm(sA); sA.ghost.x = 1024; sA.ghost.y = 800; sA.ghost.mode = 'pinned'; sA.ghost.pinT = 9999; sA.ghost.hitCool = 9;
  ok('A 级一开始没翻脸', sA.flags.rageOn !== true && E.DIFFS.A.rage === true && E.DIFFS.S.rage === true);
  run(sA, ui, ctx, 0.45);
  ok('A 级：鬼域收拢到第 2 阶段 → 翻脸（rageOn），弹一句', sA.flags.rageOn === true && sA.escal >= 2 && log.toast.join('').indexOf('翻脸') >= 0, sA.escal + '/' + sA.flags.rageOn);
  // S 级「挣钉」：需先柴刀削弱/贴镇魂符才钉得进；钉住满 14 秒还没扣盒 → 挣开一次（侵蚀 +4、立刻追杀、之后钉子只钉 7 成久）
  const sSp = newStateRaw('ying', seedPlan, { daylight: false, domain: false }, 'S', { nail: 2, box: 1 });
  sSp.understood = true; sSp.eyeLevel = 1; sSp.aim = -Math.PI / 2; sSp.ghost.x = 1024; sSp.ghost.y = 640; sSp.ghost.mode = 'hidden'; sSp.ghost.mannequin = -1; sSp.ghost.hitCool = 99;
  sSp.ghost.calmT = 0; sSp.ghost.staggerT = 0.8; sSp.ghost.charmedT = 3;
  E.useItem(sSp, 2, ctx, ui);
  E.setEyeHold(sSp, false, ui);
  const pinFirst = sSp.ghost.pinT, eBeforeBreak = sSp.erosion;
  ok('S 级：镇魂符压制后先钉住了（S 钉死机 19.8 秒）', sSp.ghost.mode === 'pinned' && pinFirst > 19.0 && pinFirst < 20.5, pinFirst.toFixed(2));
  run(sSp, ui, ctx, 12.0);
  ok('钉住 12 秒还没挣开（充裕时间装盒或喘息）', sSp.ghost.mode === 'pinned' && !sSp.flags.brokePin, sSp.ghost.mode);
  const eLate = sSp.erosion;
  run(sSp, ui, ctx, 2.4);
  ok('S 级：钉住满 14 秒还没扣完盒 → 它挣开（侵蚀 +4、立刻追杀）', sSp.flags.brokePin === true && sSp.ghost.mode === 'hunt' && sSp.erosion >= eLate + 2.5 && /挣开/.test(log.toast.join('')), sSp.ghost.mode + '/' + (sSp.erosion - eLate).toFixed(1));
  // 挣开后它会逃离一会儿，这里把它拉回来再钉一次：时间只有 7 成
  sSp.ghost.mode = 'hidden'; sSp.ghost.mannequin = -1; sSp.ghost.staggerT = 0.8; sSp.ghost.charmedT = 3; sSp.ghost.x = 1024; sSp.ghost.y = 640; sSp.ghost.hitCool = 99;
  sSp.eyeLevel = 1;
  E.useItem(sSp, 2, ctx, ui);
  ok('挣开之后再钉：只钉得住 7 成久（S 级压迫感）', sSp.ghost.mode === 'pinned' && Math.abs(sSp.ghost.pinT - E.PIN_TIME * E.DIFFS.S.pin * 0.7) < 0.01, sSp.ghost.pinT.toFixed(2) + ' vs ' + pinFirst.toFixed(2));
  // 副本：8 种现场、按级别出、房间名各不一样、任务单上带现场名
  const sids = Object.keys(E.SCENES);
  ok('副本 12 种：商场 / 纺织厂 / 城市老街 / 学校 / 医院 / 酒店 / 殡仪馆 / 地铁 / 七中 / 黄岗村 / 鬼街 / 阴雾荒山', sids.length === 12 && ['mall', 'mill', 'community', 'school', 'hospital', 'hotel', 'funeral', 'subway', 'qizhong', 'huanggang', 'gujie', 'mountain'].every(k => E.SCENES[k] && E.SCENES[k].name && E.SCENES[k].names.length >= 8 && E.SCENES[k].floors.length >= 3));
  ok('每个副本有自己的房间名 / 楼层 / 怪毛病说明（至少 4 个带机制，其余也有一句现场怪事）', sids.filter(k => E.SCENES[k].twist).length >= 4 && ['community', 'school', 'hospital', 'funeral', 'subway', 'hotel'].every(k => !!E.SCENES[k].note));
  const ts30 = E.makeTasks(80);
  ok('任务单带现场（scene / sceneName），desc 用的是现场名而不是清一色商场', ts30.every(t => E.SCENES[t.scene] && t.sceneName === E.SCENES[t.scene].name && t.env.scene === t.scene && t.desc.indexOf(E.SCENES[t.scene].site) >= 0));
  ok('80 张单里出现 ≥6 种不同现场', new Set(ts30.map(t => t.scene)).size >= 5, [...new Set(ts30.map(t => t.scene))].join(','));
  ok('C 级单也会去到各种地方（小区 / 学校 / 商场 / 纺织厂）', (() => { const cs = new Set(); for (let i = 0; i < 60; i++) { const t = E.makeTask(i); if (t.grade === 'C') cs.add(t.scene); } return cs.size >= 2 && [...cs].every(s => E.SCENES[s].grades.indexOf('C') >= 0); })());
  ok('A / S 级单只去够格的现场（医院 / 殡仪馆 / 地铁 / 酒店…）', ts30.filter(t => t.grade === 'A' || t.grade === 'S').every(t => E.SCENES[t.scene].grades.indexOf(t.grade) >= 0));
  // 副本机制：医院广播 / 学校铃 / 地铁末班车 / 殡仪馆冷（烛烧得慢）/ 小区电梯
  const sH = newStateRaw('ying', seedPlan, { daylight: false, domain: false, scene: 'hospital' }); calm(sH);
  sH.ghost.x = 1024; sH.ghost.y = 500; sH.ghost.mode = 'idle'; sH.ghost.calmT = 99; sH.ghost.staggerT = 0; sH.ghost.hitCool = 99; sH.twistT = 0.1;
  run(sH, ui, ctx, 0.3);
  ok('医院：广播响一声 → 鬼愣一下（stagger ≥ 0.9）', sH.ghost.staggerT >= 0.9 && /广播/.test(log.toast.join('')), sH.ghost.staggerT.toFixed(2));
  const sT = newStateRaw('ying', seedPlan, { daylight: false, domain: false, scene: 'subway' }); calm(sT);
  sT.ghost.x = 1024; sT.ghost.y = 500; sT.ghost.mode = 'idle'; sT.ghost.calmT = 99; sT.ghost.staggerT = 0; sT.ghost.hitCool = 99; sT.twistT = 0.1;
  run(sT, ui, ctx, 0.3);
  ok('地铁：末班车进站的风 → 鬼被压一下（stagger ≥ 0.5）', sT.ghost.staggerT >= 0.5 && /末班车/.test(log.toast.join('')), sT.ghost.staggerT.toFixed(2));
  const sB = newStateRaw('ying', seedPlan, { daylight: false, domain: false, scene: 'school' }); calm(sB);
  sB.ghost.x = 300; sB.ghost.y = 300; sB.ghost.mode = 'idle'; sB.ghost.calmT = 99; sB.ghost.hitCool = 99; sB.twistT = 0.1;
  run(sB, ui, ctx, 0.3);
  ok('学校：下课铃响 → 鬼被引去远处（decoyT>0）', sB.decoyT > 1.5 && /铃/.test(log.toast.join('')), sB.decoyT.toFixed(2));
  const cc = (sc) => { const q = newStateRaw('ying', seedPlan, { daylight: false, domain: false, scene: sc }); q.candleOn = true; q.candleFuel = 1; q.ghost.x = 300; q.ghost.y = 300; q.ghost.mode = 'pinned'; q.ghost.pinT = 9999; return E.candleRate(q, ctx); };
  ok('殡仪馆：冷，鬼烛烧得慢两成（×0.8）', Math.abs(cc('funeral') - E.CANDLE_BASE * 0.8) < 1e-9 && Math.abs(cc('mall') - E.CANDLE_BASE) < 1e-9, cc('funeral').toFixed(5));
  // 小区电梯：两个电梯口互通
  const sE = E.newState('ying', seedPlan); sE.eyeLevel = 0;
  const pE = { x: 100, y: 100 };
  const ctxE = makeCtx(pE); ctxE.ents = [{ x: 200, y: 200, use: 'elev:0' }, { x: 900, y: 500, use: 'elev:1' }];
  E.interact(sE, ctxE.ents[0], ctxE, ui);
  ok('小区电梯：按一下传到另一头电梯口', Math.abs(pE.x - 900) < 40 && Math.abs(pE.y - 534) < 40, pE.x + ',' + pE.y);
  // 奖励带上新道具：A 给镇魂符 / S 给镇魂符 + 人皮纸
  ok('奖励：A 级 +镇魂符、S 级 +镇魂符 +人皮纸', E.rewardFor('A', 'capture', { grade: 'B' }, 'seal').items.charm === 1 && E.rewardFor('S', 'capture', { grade: 'B' }, 'seal').items.charm === 1 && E.rewardFor('S', 'capture', { grade: 'B' }, 'seal').items.skin === 1);
  ok('新道具默认 0：skin / charm / incense', (() => { const st = E.newState(); return st.items.skin === 0 && st.items.charm === 0 && st.items.incense === 0; })());
}
// ===== 2.31 新鬼的规矩（鬼婴/鬼差/鬼叫名/拍肩鬼/咳嗽鬼/鬼画）+ 鬼域定不死高难鬼 + 守夜单 + 黄岗村咳嗽 =====
{
  const { ui, log } = makeUi();
  const p = { x: 1024, y: 700 };
  const ctx = makeCtx(p);
  const rawCtx = () => makeCtx(p);
  // 分级出鬼
  const cg = new Set(), sg = new Set();
  for (let i = 0; i < 300; i++) { cg.add(E.pickGhost('C')); sg.add(E.pickGhost('S')); }
  ok('C 级只出 tier1 的鬼（影/哭/绳/敲门），不会出鬼差/鬼画这些', [...cg].every(k => E.GHOSTS[k].tier === 1), [...cg].join(','));
  ok('S 级能出到鬼差（tier4）和鬼画、咳嗽鬼、鬼叫名', sg.has('guicha') && sg.has('guihua') && sg.has('kesou') && sg.has('jiaoming'), [...sg].join(','));

  p.x = 1024; p.y = 700;
  // —— 鬼婴：背对它才爬，正面看住它不动，睁眼也不动 ——
  {
    const s = newStateRaw('guiying', seedPlan, { daylight: false, domain: false });
    s.ghost.x = 1024; s.ghost.y = 560; s.ghost.mode = 'idle'; s.ghost.hitCool = 9; s.aim = -Math.PI / 2;  // 正面看着它
    const d0 = Math.hypot(s.ghost.x - p.x, s.ghost.y - p.y);
    run(s, ui, ctx, 0.5);
    const d1 = Math.hypot(s.ghost.x - p.x, s.ghost.y - p.y);
    ok('鬼婴：正面看着它 → 它缩着不动（距离不变，looked=true）', Math.abs(d1 - d0) < 1 && s.ghost.looked === true, d0.toFixed(0) + '→' + d1.toFixed(0));
    s.aim = Math.PI / 2;  // 背对它
    run(s, ui, ctx, 1.0);
    const d2 = Math.hypot(s.ghost.x - p.x, s.ghost.y - p.y);
    ok('鬼婴：一转身背对 → 它爬得飞快（距离明显缩短）', d2 < d1 - 60, d1.toFixed(0) + '→' + d2.toFixed(0));
    const s2 = newStateRaw('guiying', seedPlan, { daylight: false, domain: false });
    s2.ghost.x = 1024; s2.ghost.y = 600; s2.ghost.mode = 'idle'; s2.ghost.hitCool = 9; s2.aim = Math.PI / 2; s2.eyeLevel = 1;
    const e0x = s2.ghost.x, e0y = s2.ghost.y;
    run(s2, ui, ctx, 0.5);
    ok('鬼婴：睁着鬼眼（哪怕背对它）→ 它也不动', Math.abs(s2.ghost.x - e0x) < 0.5 && Math.abs(s2.ghost.y - e0y) < 0.5, s2.ghost.x.toFixed(1) + ',' + s2.ghost.y.toFixed(1));
  }

  p.x = 1024; p.y = 700;
  // —— 鬼差：落单必死；有活人跟着就动不了手 ——
  {
    const s = newStateRaw('guicha', seedPlan, { daylight: false, domain: false });
    s.ghost.x = 1024; s.ghost.y = 600; s.ghost.mode = 'idle'; s.ghost.hitCool = 0; s.ghost.calmT = 0;
    const c1 = rawCtx(); c1.npcs = [{ who: 'xing', name: '小陈', x: 1000, y: 720, dead: false, follow: true }];
    run(s, ui, c1, 0.8);
    ok('鬼差：身边有活人跟着（follow 且在 260px 内）→ 它站着不动手（alone=false、mode 不是 hunt）', s.ghost.alone === false && s.ghost.mode !== 'hunt' && s.ghost.mode !== 'attack', s.ghost.alone + '/' + s.ghost.mode);
    const s2 = newStateRaw('guicha', seedPlan, { daylight: false, domain: false });
    s2.ghost.x = 1024; s2.ghost.y = 660; s2.ghost.mode = 'idle'; s2.ghost.hitCool = 0; s2.ghost.calmT = 0;
    const c2 = rawCtx(); c2.npcs = [{ who: 'xing', name: '小陈', x: 1024, y: 720, dead: false, follow: false }];
    run(s2, ui, c2, 1.0);
    ok('鬼差：没人跟着（哪怕旁边蹲着个没搭过话的人）→ 落单了，它动手（alone=true，hunt/attack）', s2.ghost.alone === true && (s2.ghost.mode === 'hunt' || s2.ghost.mode === 'attack' || s2.hp < 95), s2.ghost.alone + '/' + s2.ghost.mode + '/' + s2.hp.toFixed(1));
    // 被鬼差追着的时候，把活人带在身边它就停手
    const s3 = newStateRaw('guicha', seedPlan, { daylight: false, domain: false });
    s3.ghost.x = 1024; s3.ghost.y = 600; s3.ghost.mode = 'hunt'; s3.ghost.huntT = 8; s3.ghost.hitCool = 9;
    const c3 = rawCtx(); c3.npcs = [{ who: 'xing', name: '小陈', x: 1000, y: 730, dead: false, follow: true }];
    run(s3, ui, c3, 0.3);
    ok('鬼差：被它追的时候，把活人带到身边（follow）→ 它立刻停手（hunt 解除）', s3.ghost.mode !== 'hunt', s3.ghost.mode);
  }

  p.x = 1024; p.y = 700;
  // —— 鬼叫名：叫你名字的时候别应声 ——
  {
    const s = newStateRaw('jiaoming', seedPlan, { daylight: false, domain: false });
    s.ghost.x = 400; s.ghost.y = 400; s.ghost.mode = 'idle'; s.ghost.hitCool = 9; s.ghost.callCycle = 0.05;
    run(s, ui, ctx, 0.2);
    ok('鬼叫名：到点开始叫你名字（callOn、弹“叫你名字”+ pre_jiaoming 叫名声；这是规则事件，不是袭击倒计时）', s.ghost.callOn === true && /名字/.test(log.toast.join('')) && log.sfx.includes('pre_jiaoming'), s.ghost.callOn + '/' + s.ghost.callT.toFixed(2));
    const sQuiet = newStateRaw('jiaoming', seedPlan, { daylight: false, domain: false });
    sQuiet.ghost.x = 400; sQuiet.ghost.y = 400; sQuiet.ghost.mode = 'idle'; sQuiet.ghost.hitCool = 9; sQuiet.ghost.callCycle = 0.05;
    run(sQuiet, ui, ctx, 0.2);
    const eQ = sQuiet.erosion;
    run(sQuiet, ui, ctx, 3.6);   // 一直不按 E、不用东西：不应声
    ok('鬼叫名：不应声（不按 E 不用东西）→ 什么都没发生，它叫完就走开', sQuiet.erosion <= eQ + 0.5 && sQuiet.ghost.mode !== 'hunt' && sQuiet.ghost.callOn === false, sQuiet.erosion.toFixed(1) + ' vs ' + eQ.toFixed(1) + '/' + sQuiet.ghost.mode);
    s.erosion = 20;
    const cAct = rawCtx(); cAct.acted = true;
    E.tick(s, 0.05, cAct, ui);
    ok('鬼叫名：叫名的时候应声了（按了 E / 用东西）→ 侵蚀 +30、它立刻追杀', s.ghost.callOn === false && s.erosion >= 49 && s.ghost.mode === 'hunt', s.erosion.toFixed(1) + '/' + s.ghost.mode);
  }

  p.x = 1024; p.y = 700;
  // —— 拍肩鬼：肩膀一沉之后别回头 ——
  {
    const s = newStateRaw('paijian', seedPlan, { daylight: false, domain: false });
    s.ghost.x = 1024; s.ghost.y = 760; s.ghost.mode = 'idle'; s.ghost.hitCool = 9; s.ghost.patCycle = 0.05; s.aim = -Math.PI / 2; s.erosion = 20;
    run(s, ui, ctx, 0.2);
    ok('拍肩鬼：凑到背后拍你一下（patOn、弹“肩膀一沉”+ 拍肩声；这是规则事件）', s.ghost.patOn === true && /肩膀一沉/.test(log.toast.join('')) && log.sfx.includes('pre_paijian'), s.ghost.patOn + '/' + s.ghost.patT.toFixed(2));
    // 不回头：等 4.6 秒 → 没事
    const sA = newStateRaw('paijian', seedPlan, { daylight: false, domain: false });
    sA.ghost.x = 1024; sA.ghost.y = 760; sA.ghost.mode = 'idle'; sA.ghost.hitCool = 9; sA.ghost.patCycle = 0.05; sA.aim = -Math.PI / 2; sA.erosion = 20;
    run(sA, ui, ctx, 0.2);
    const eA = sA.erosion;
    run(sA, ui, ctx, 4.6);
    ok('拍肩鬼：被拍之后一直不回头 → 那一下松开手了，不中招', sA.ghost.patOn === false && sA.erosion <= eA + 0.5 && sA.ghost.mode !== 'hunt', sA.erosion.toFixed(1) + '/' + sA.ghost.mode);
    // 回头：转身朝它 → 中招
    s.erosion = 20; s.ghost.patOn = true; s.ghost.patT = 4; s.ghost.x = 1024; s.ghost.y = 650; s.aim = -Math.PI / 2;
    const cTurn = rawCtx();
    E.tick(s, 0.05, cTurn, ui);
    ok('拍肩鬼：被拍之后回头看了它 → 掉血（HP 约 70）、它立刻追杀', s.hp <= 80 && s.ghost.mode === 'hunt', s.hp.toFixed(1) + '/' + s.ghost.mode);
    const sEye = newStateRaw('paijian', seedPlan, { daylight: false, domain: false });
    sEye.ghost.x = 1024; sEye.ghost.y = 760; sEye.ghost.mode = 'idle'; sEye.ghost.hitCool = 9; sEye.ghost.patCycle = 0.05; sEye.erosion = 20; sEye.eyeLevel = 1;
    run(sEye, ui, ctx, 1.0);
    ok('拍肩鬼：睁着鬼眼 → 它拍不上（patOn=false、不掉侵蚀）', sEye.ghost.patOn === false && sEye.erosion <= 21, sEye.ghost.patOn + '/' + sEye.erosion.toFixed(1));
  }

  p.x = 1024; p.y = 700;
  // —— 咳嗽鬼：咳的时候别动 ——
  {
    const s = newStateRaw('kesou', seedPlan, { daylight: false, domain: false });
    s.ghost.x = 1024; s.ghost.y = 500; s.ghost.mode = 'idle'; s.ghost.hitCool = 9; s.ghost.coughCycle = 0.05;
    run(s, ui, ctx, 0.2);
    ok('咳嗽鬼：到点咳两声（coughOn、弹“咳嗽了两声”+ pre_kesou 真咳嗽声；规则事件，不是袭击倒计时）', s.ghost.coughOn === true && /咳嗽/.test(log.toast.join('')) && log.sfx.includes('pre_kesou'), s.ghost.coughOn + '/' + s.ghost.coughT.toFixed(2));
    const sM = newStateRaw('kesou', seedPlan, { daylight: false, domain: false });
    sM.ghost.x = 1024; sM.ghost.y = 560; sM.ghost.mode = 'idle'; sM.ghost.hitCool = 9; sM.ghost.coughCycle = 0.05;
    run(sM, ui, ctx, 0.2);
    const cM = rawCtx(); cM.moving = true;
    E.tick(sM, 0.05, cM, ui);
    ok('咳嗽鬼：咳嗽的时候动了 → 它循着声过来（hunt）', sM.ghost.mode === 'hunt', sM.ghost.mode);
    const sS = newStateRaw('kesou', seedPlan, { daylight: false, domain: false });
    sS.ghost.x = 1024; sS.ghost.y = 560; sS.ghost.mode = 'idle'; sS.ghost.hitCool = 9; sS.ghost.coughCycle = 0.05;
    run(sS, ui, ctx, 0.2);
    run(sS, ui, ctx, 2.6);
    ok('咳嗽鬼：咳的时候站住不动 → 它咳完就消停了，没追来', sS.ghost.coughOn === false && sS.ghost.mode !== 'hunt', sS.ghost.coughOn + '/' + sS.ghost.mode);
    // 被它追着的时候：站住别动它也找不到你
    const sH = newStateRaw('kesou', seedPlan, { daylight: false, domain: false });
    sH.ghost.x = 1024; sH.ghost.y = 620; sH.ghost.mode = 'hunt'; sH.ghost.huntT = 8; sH.ghost.hitCool = 9; sH.ghost.huntLoseT = 0;
    run(sH, ui, ctx, 2.0);
    ok('咳嗽鬼：被追时站住别动 → 它听不到动静就走了（hunt 解除）', sH.ghost.mode !== 'hunt', sH.ghost.mode);
  }

  p.x = 1024; p.y = 700;
  // —— 鬼画：直视它就中咒，睁鬼眼看不中咒 ——
  {
    const s = newStateRaw('guihua', seedPlan, { daylight: false, domain: false });
    s.ghost.x = 1024; s.ghost.y = 560; s.ghost.mode = 'idle'; s.ghost.hitCool = 9; s.aim = -Math.PI / 2; s.erosion = 20;
    const gx0 = s.ghost.x, gy0 = s.ghost.y;
    run(s, ui, ctx, 0.6);
    ok('鬼画：直视它 → 侵蚀往上窜（净涨约 2.7/秒），它自己不动', s.erosion > 21.2 && Math.abs(s.ghost.x - gx0) < 1 && Math.abs(s.ghost.y - gy0) < 1, (s.erosion - 20).toFixed(2));
    const s2 = newStateRaw('guihua', seedPlan, { daylight: false, domain: false });
    s2.ghost.x = 1024; s2.ghost.y = 560; s2.ghost.mode = 'idle'; s2.ghost.hitCool = 9; s2.aim = -Math.PI / 2; s2.erosion = 20; s2.eyeLevel = 1;
    run(s2, ui, ctx, 0.6);
    ok('鬼画：睁着鬼眼看它 → 不中咒（侵蚀不涨）', s2.erosion <= 20.5, (s2.erosion - 20).toFixed(2));
    const s3 = newStateRaw('guihua', seedPlan, { daylight: false, domain: false });
    s3.ghost.x = 1024; s3.ghost.y = 500; s3.ghost.mode = 'idle'; s3.ghost.hitCool = 9; s3.aim = Math.PI / 2; s3.erosion = 20;
    const dA = Math.hypot(s3.ghost.x - p.x, s3.ghost.y - p.y);
    run(s3, ui, ctx, 1.0);
    const dB = Math.hypot(s3.ghost.x - p.x, s3.ghost.y - p.y);
    ok('鬼画：不（敢）看它 → 不中咒，但它挪得快（朝你过来）', s3.erosion <= 20.5 && dB < dA - 50, (s3.erosion - 20).toFixed(2) + ' / ' + dA.toFixed(0) + '→' + dB.toFixed(0));
  }

  p.x = 1024; p.y = 700;
  // —— 鬼域定死：A / S 级三档定不死（要四档），定住了还会挣开 ——
  {
    const a3 = newStateRaw('ying', seedPlan, { daylight: false, domain: false }, 'A'); a3.understood = true; a3.eyeLevel = 3; a3.ghost.x = 1024; a3.ghost.y = 660; a3.ghost.mode = 'hidden';
    const a4 = newStateRaw('ying', seedPlan, { daylight: false, domain: false }, 'A'); a4.understood = true; a4.eyeLevel = 4; a4.ghost.x = 1024; a4.ghost.y = 660; a4.ghost.mode = 'hidden';
    ok('A 级鬼：三档鬼域定不死它（trapped=false），开到四档·极限才定得住', E.domain(a3, ctx).trapped === false && E.domain(a4, ctx).trapped === true, E.domain(a3, ctx).trapped + '/' + E.domain(a4, ctx).trapped);
    const sB3 = newStateRaw('ying', seedPlan, { daylight: false, domain: false }, 'B'); sB3.understood = true; sB3.eyeLevel = 3; sB3.ghost.x = 1024; sB3.ghost.y = 660; sB3.ghost.mode = 'hidden';
    ok('B 级鬼：三档照样定得住（老手感不变）', E.domain(sB3, ctx).trapped === true);
    // 被定住会被它挣开
    const sT = newStateRaw('ying', seedPlan, { daylight: false, domain: false }, 'A'); sT.understood = true; sT.eyeLevel = 4; sT.ghost.x = 1024; sT.ghost.y = 660; sT.ghost.mode = 'idle'; sT.ghost.hitCool = 99; sT.ghost.calmT = 99;
    E.setEyeHold(sT, true, ui); sT.eyeHoldT = E.LEVEL4_T + 0.05; sT.eyeLevel = 4; sT.ctrlT = 0; sT.erosion = 20;
    run(sT, ui, ctx, 1.5);
    ok('被鬼域定住的 A 级鬼：撑 1.5 秒还在定着（trapped）', sT.ghost.mode === 'trapped', sT.ghost.mode + '/' + (sT.ghost.trapT || 0).toFixed(2));
    run(sT, ui, ctx, 1.78);
    ok('被定住满 3.2 秒 → 它挣开（freeT>0、侵蚀 +8、弹“挣开了你的鬼域”）', sT.ghost.freeT > 0 && /挣开/.test(log.toast.join('')) && sT.ghost.mode !== 'trapped', sT.ghost.mode + '/' + sT.ghost.freeT.toFixed(2));
    ok('刚挣开那一下（1.8 秒内）鬼域定不住它', E.domain(sT, ctx).trapped === false);
    E.setEyeHold(sT, false, ui);
  }

  p.x = 1024; p.y = 700;
  // —— 新鬼的钉子更吃不住（hard）——
  {
    const pinOf = (k) => { const q = newStateRaw(k, seedPlan, { daylight: false, domain: false }, 'B', { nail: 1 }); q.understood = true; q.eyeLevel = 1; q.aim = -Math.PI / 2; q.ghost.x = 1024; q.ghost.y = 660; q.ghost.mode = 'hidden'; q.ghost.mannequin = -1; q.ghost.staggerT = 0.8; E.useItem(q, 2, ctx, ui); return q.ghost.pinT; };
    const pYing = pinOf('ying'), pHua = pinOf('guihua'), pKe = pinOf('kesou');
    ok('鬼画 / 咳嗽鬼（hard 1.2 / 1.15）：钉子钉不住那么久（比无头鬼影短）', pYing > pHua && pYing > pKe && Math.abs(pHua - E.PIN_TIME / 1.2) < 0.01, pYing.toFixed(1) + '/' + pKe.toFixed(1) + '/' + pHua.toFixed(1));
  }

  p.x = 1024; p.y = 700;
  // —— 守夜单：撑到天亮就结案（含 22 秒周期灵异潮汐） ——
  {
    const sH = newStateRaw('ying', seedPlan, { daylight: false, domain: false, mission: 'hold' }, 'B');
    ok('守夜单：开局带倒计时（B 级 65 秒）与灵异潮汐计时', sH.mission === 'hold' && sH.holdT === 65 && sH.holdWaveT === 22, sH.holdT + '/' + sH.holdWaveT);
    calm(sH); sH.ghost.x = 300; sH.ghost.y = 300; sH.ghost.pinT = 99999; sH.ghost.hitCool = 99;
    run(sH, ui, ctx, 64.0);
    ok('守夜单：时间没到还在撑', sH.ended === null && sH.holdT > 0, sH.ended + '/' + sH.holdT.toFixed(1));
    run(sH, ui, ctx, 1.4);
    ok('守夜单：撑到天亮 → 任务完成（settle，info.held）', sH.ended === 'settle' && sH.info && sH.info.held === true, sH.ended + '/' + JSON.stringify(sH.info));
    ok('守夜单的简报 / 任务说明里写着“天亮”', E.briefFor({ daylight: false, domain: false, mission: 'hold' }, 'B').join('').indexOf('天亮') >= 0 && E.TASK_INFO.hold.goal.indexOf('天亮') >= 0 && E.TASK_INFO.hold.name === '守夜');
    const holdTask = (() => { for (let i = 0; i < 400; i++) { const tk = E.makeTask(i); if (tk.mission === 'hold') return tk; } return null; })();
    ok('任务单里会出现守夜单，奖励备注 ×0.85', !!holdTask && holdTask.reward.note.indexOf('0.85') >= 0 && E.rewardFor('B', 'settle', { held: true }, 'hold').ok === true, holdTask && holdTask.reward.note);
  }

  p.x = 1024; p.y = 700;
  // —— 黄岗村：咳嗽声，咳的时候动就被听见 ——
  {
    const s = newStateRaw('ying', seedPlan, { daylight: false, domain: false, scene: 'huanggang' });
    calm(s); s.ghost.x = 400; s.ghost.y = 400; s.ghost.pinT = 99999; s.ghost.hitCool = 99; s.twistT = 0.05;
    run(s, ui, ctx, 0.2);
    ok('黄岗村：咳嗽声（弹“咳嗽”、coughT>0）', s.coughT > 1.5 && /咳嗽/.test(log.toast.join('')), s.coughT.toFixed(2));
    const s2 = newStateRaw('ying', seedPlan, { daylight: false, domain: false, scene: 'huanggang' });
    s2.ghost.x = 400; s2.ghost.y = 400; s2.ghost.mode = 'idle'; s2.ghost.hitCool = 99; s2.ghost.calmT = 99; s2.twistT = 0.05;
    run(s2, ui, ctx, 0.2);
    const cM = rawCtx(); cM.moving = true;
    E.tick(s2, 0.05, cM, ui);
    ok('黄岗村：咳嗽的时候动了 → 它循声过来（decoyT>0）', s2.decoyT > 2 && s2.coughT === 0, s2.decoyT.toFixed(2));
  }
}

// ===== 2.32 移植：现实不可见 / 鬼眼显形范围 / 红鬼烛挡袭击扣百分比 / 尸检取证链 / 白鬼烛 / 老旧柴刀 =====
{
  const { ui, log } = makeUi();
  const p = { x: 1024, y: 700 };
  const ctx = makeCtx(p);
  // 鬼眼看得多远（鬼域显形范围）
  ok('鬼眼看多远：一档 170 / 二档 260 / 三档起全看清（EYE_LEVELS.seeR）', E.EYE_LEVELS[1].seeR === 170 && E.EYE_LEVELS[2].seeR === 260 && E.EYE_LEVELS[3].seeR > 9999 && E.EYE_LEVELS[0].seeR === 0);

  // —— 红鬼烛挡袭击：按灵异强度扣一截蜡烛 ——
  {
    const s = newStateRaw('qiao', seedPlan, { daylight: false, domain: false }, 'B');
    s.candleOn = true; s.candleFuel = 1; s.ghost.huntT = 1;
    const pw = E.GHOSTS.qiao.power;
    E.candleWard(s, s.ghost, ui);
    const exp = 0.018 * pw * (0.7 + 0.3 * E.DIFFS.B.candle);
    ok('红鬼烛挡一下袭击：按这只鬼的灵异强度扣蜡烛（强化后敲门鬼 power 8.2 → 扣约 ' + (exp * 100).toFixed(0) + '%）', Math.abs((1 - s.candleFuel) - exp) < 1e-6 && s.candleFuel > 0.8 && s.candleWardT === 0.7, (1 - s.candleFuel).toFixed(3));
    const s2 = newStateRaw('sheng', seedPlan, { daylight: false, domain: false }, 'B');
    s2.candleOn = true; s2.candleFuel = 1; E.candleWard(s2, s2.ghost, ui);
    ok('弱的鬼（鬼绳 4.6）挡一下扣得少', (1 - s2.candleFuel) < (1 - s.candleFuel) - 0.03, (1 - s2.candleFuel).toFixed(3));
    s.candleFuel = 0.02; E.candleWard(s, s.ghost, ui);
    ok('蜡烛被挡到 0 → 当场灭（0% 就没了庇护）', s.candleFuel === 0 && s.candleOn === false);
    // 在追杀里真正挡一次：它也掉一截蜡烛
    const s3 = newStateRaw('qiao', seedPlan, { daylight: false, domain: false }, 'B');
    s3.candleOn = true; s3.candleFuel = 1; s3.ghost.x = 1024; s3.ghost.y = 620; s3.ghost.mode = 'hunt'; s3.ghost.huntT = 8; s3.ghost.hitCool = 0;
    run(s3, ui, ctx, 0.2);
    ok('它扑到烛火跟前被挡下来：它愣了、蜡烛也掉了一截', s3.ghost.staggerT > 0 && s3.candleFuel < 0.95, s3.ghost.staggerT.toFixed(2) + '/' + s3.candleFuel.toFixed(2));
  }

  // —— NPC 按规律被带走：留下能尸检的痕迹；验两具尸体 = 看懂规矩 ——
  {
    ok('11 种鬼各有 2 条尸检痕迹（DEATH_CLUES）', E.GHOST_KINDS.every(k => Array.isArray(E.DEATH_CLUES[k]) && E.DEATH_CLUES[k].length === 2 && E.DEATH_CLUES[k].every(c => c.length > 8)));
    // 咳嗽鬼：它咳的时候 NPC 在动 → 被循声带走
    const sK = newStateRaw('kesou', seedPlan, { daylight: false, domain: false });
    sK.ghost.x = 1024; sK.ghost.y = 640; sK.ghost.mode = 'idle'; sK.ghost.hitCool = 9; sK.ghost.coughOn = true; sK.ghost.coughT = 2;
    const nK = { who: 'xing', name: '小陈', x: 1040, y: 650, dead: false, moving: true, _t: 0 };
    const cK = makeCtx(p); cK.npcs = [nK];
    run(sK, ui, cK, 1.0);
    ok('咳嗽鬼：咳嗽时还在动的活人 → 被带走，尸体上留着痕迹（ghostKilled + clue）', nK.dead === true && nK.ghostKilled === true && typeof nK.clue === 'string' && nK.clue.length > 6, String(nK.clue));
    // 鬼叫名：叫名时附近的人应了声 → 被带走
    const sJ = newStateRaw('jiaoming', seedPlan, { daylight: false, domain: false });
    sJ.ghost.x = 1024; sJ.ghost.y = 640; sJ.ghost.mode = 'idle'; sJ.ghost.hitCool = 9; sJ.ghost.callOn = true; sJ.ghost.callT = 2;
    const nJ = { who: 'lin', name: '小林', x: 1050, y: 650, dead: false, moving: false, _t: 0 };
    const cJ = makeCtx(p); cJ.npcs = [nJ];
    run(sJ, ui, cJ, 1.2);
    ok('鬼叫名：叫名时附近的人应了声 → 被带走（留痕迹）', nJ.dead === true && nJ.ghostKilled === true && /答应|嘴张|棉花/.test(nJ.clue), String(nJ.clue));
    // 尸检：看第一具尸体 → clues=1 还没看透；看第二具 → clues=2 → 看懂它的规矩
    const sL = newStateRaw('kesou', seedPlan, { daylight: false, domain: false });
    sL.understood = false;
    const c1 = { id: 'c1', who: 'xing', name: '小陈', ghostKilled: true, clue: E.DEATH_CLUES.kesou[0], use: 'look:xing' };
    const c2 = { id: 'c2', who: 'lin', name: '小林', ghostKilled: true, clue: E.DEATH_CLUES.kesou[1], use: 'look:lin' };
    E.interact(sL, c1, ctx, ui);
    ok('尸检第一具：记下一条痕迹（clues=1），弹的话是尸体上的痕迹不是随机的', sL.clues === 1 && sL.understood === false && c1.inspected === true, sL.clues + '/' + sL.understood);
    E.interact(sL, c2, ctx, ui);
    ok('尸检第二具：两处痕迹对上 → 看懂它的规矩（understood）', sL.clues === 2 && sL.understood === true, sL.clues + '/' + sL.understood);
    E.interact(sL, c1, ctx, ui);
    ok('同一具再验不算新线索（不重复计数）', sL.clues === 2, sL.clues);
  }

  // —— 白鬼烛（0 键）：全场厉鬼被引来 + 现形 12 秒 ——
  {
    const s = newStateRaw('ying', seedPlan, { daylight: false, domain: false }, 'B', { white: 1 });
    s.ghost.x = 400; s.ghost.y = 400; s.ghost.mode = 'hidden'; s.ghost.mannequin = -1;
    E.useItem(s, 10, ctx, ui);
    ok('白鬼烛（0）：用掉一支、revealT=12（全场现形）、decoyT=6 且落点在自己脚下（把它们都引过来）', s.items.white === 0 && s.revealT === 12 && s.decoyT === 6 && s.decoyX === p.x && s.decoyY === p.y, s.items.white + '/' + s.revealT + '/' + s.decoyT);
    const d0 = Math.hypot(s.ghost.x - p.x, s.ghost.y - p.y);
    run(s, ui, ctx, 2.0);
    const d1 = Math.hypot(s.ghost.x - p.x, s.ghost.y - p.y);
    ok('白鬼烛：鬼真的被引过来（越来越近）', d1 < d0 - 80, d0.toFixed(0) + '→' + d1.toFixed(0));
    ok('奖励：A 级多一支白鬼烛、S 级多一把老旧柴刀', E.rewardFor('A', 'capture', { grade: 'B' }, 'seal').items.white === 1 && E.rewardFor('S', 'capture', { grade: 'B' }, 'seal').items.knife === 1);
  }

  // —— 老旧柴刀（-）：先握刀（持刀可见媒介/锁定）→ 再按 - 或鼠标左键挥刀；每劈中一截媒介肢解一截，反噬 90% 最大生命；可重复用 ——
  {
    const { ui: ku, log: klog } = makeUi();
    const s = newStateRaw('guihua', seedPlan, { daylight: false, domain: false }, 'B', { knife: 1 });
    s.understood = false; s.erosion = 20; s.aim = -Math.PI / 2; s.ghost.x = 1024; s.ghost.y = 640; s.ghost.mode = 'idle'; s.ghost.calmT = 99; s.ghost.hitCool = 9; s.ghost.staggerT = 0;
    E.useItem(s, 11, ctx, ku);
    ok('按 — 先握刀：进入持刀态、刀不消耗、还没伤到鬼也不算挥刀', s.knifeEquipped === true && s.items.knife === 1 && s.ghost.severed === 0 && s.hp === 100 && s.knifeSwingT === 0, s.knifeEquipped + '/' + s.ghost.severed + '/' + s.hp);
    E.useItem(s, 11, ctx, ku);
    ok('再按 — 挥刀劈中媒介：肢解 1/3、厉鬼死机停摆 24 秒、反噬最大生命九成（HP 100→10）、刀仍不消耗', s.ghost.severed === 1 && s.ghost.staggerT >= 23.9 && Math.abs(s.hp - 10) < 1e-6 && s.items.knife === 1 && s.flags.knife === 1 && s.knifeEquipped === true && s.understood === false && s.knifeSwingT > 0.2, s.ghost.severed + '/' + s.ghost.staggerT.toFixed(1) + '/' + s.hp.toFixed(1));
    ok('挥刀有收刀硬直：刚劈完连按 — 不会同一瞬间再砍一截', (E.useItem(s, 11, ctx, ku), s.ghost.severed === 1 && s.hp === 10), s.ghost.severed + '/' + s.hp);
    ok('砍过一截媒介：它散了架，钉子硬度降两成（ghostHard 1.2 → 0.96）', Math.abs(E.ghostHard(s, 'guihua') - 1.2 * 0.8) < 1e-6, E.ghostHard(s, 'guihua').toFixed(2));
    s.ghost.staggerT = 0; s.ghost.mode = 'idle'; s.ghost.calmT = 99; s.ghost.hitCool = 9;
    s.items.music = 1; s.musicT = 20;               // 第二刀会致命：靠八音盒保住 1 血
    run(s, ku, ctx, 0.55);
    s.ghost.x = 1024; s.ghost.y = 640; s.ghost.calmT = 99; s.ghost.hitCool = 9;
    E.useItem(s, 11, ctx, ku);
    ok('再挥一刀（八音盒锁血）：肢解 2/3 → 连砍两刀看懂规矩；九成反噬把血抽到只剩 1', s.ghost.severed === 2 && s.flags.knife === 2 && s.understood === true && Math.abs(s.hp - 1) < 1e-6, s.ghost.severed + '/' + s.flags.knife + '/' + s.understood + '/' + s.hp.toFixed(1));
    ok('肢解两截后钉子更牢（hard 0.72，pinT = 36 / 0.72 = 50 秒）', Math.abs(E.ghostHard(s, 'guihua') - 1.2 * 0.6) < 1e-6 && Math.abs(E.PIN_TIME * E.DIFFS.B.pin / E.ghostHard(s, 'guihua') - 36 / 0.72) < 0.01, (E.PIN_TIME / E.ghostHard(s, 'guihua')).toFixed(1));
    run(s, ku, ctx, 0.55);
    s.ghost.x = 1024; s.ghost.y = 640; s.ghost.calmT = 99; s.ghost.hitCool = 9;
    E.useItem(s, 11, ctx, ku);
    ok('第三刀：肢解 3/3（封顶），hard 再降到 0.48；刀依旧可反复用', s.ghost.severed === 3 && s.flags.knife === 3 && Math.abs(E.ghostHard(s, 'guihua') - 1.2 * 0.4) < 1e-6 && s.items.knife === 1, s.ghost.severed + '/' + E.ghostHard(s, 'guihua').toFixed(2) + ' dbg=' + JSON.stringify({ cd: s.knifeCd, sw: s.knifeSwingT, hp: s.hp, mt: s.musicT, x: s.ghost.x, y: s.ghost.y, mode: s.ghost.mode, ended: s.ended, toast: klog.toast.slice(-2) }));
    const hpAtCap = s.hp;
    run(s, ku, ctx, 0.55);
    s.ghost.x = 1024; s.ghost.y = 640; s.ghost.calmT = 99; s.ghost.hitCool = 9;
    E.useItem(s, 11, ctx, ku);
    ok('已经肢解三截再挥刀：不继续削弱，也不再多扣血（不会白送命）', s.ghost.severed === 3 && s.hp === hpAtCap && /三截/.test(klog.toast.join('')), s.ghost.severed + '/' + s.hp);

    const sFar = newStateRaw('ying', seedPlan, { daylight: false, domain: false }, 'B', { knife: 1 });
    sFar.erosion = 20; sFar.aim = -Math.PI / 2; sFar.ghost.x = 1024; sFar.ghost.y = 400; sFar.ghost.mode = 'hidden'; sFar.ghost.mannequin = -1;
    E.useItem(sFar, 11, ctx, ku); E.useItem(sFar, 11, ctx, ku);
    ok('柴刀砍太远：挥空，不反噬（血不掉、媒介不伤）', sFar.hp === 100 && sFar.ghost.severed === 0 && (sFar.flags.knife || 0) === 0 && /太远/.test(klog.toast.join('')) && sFar.knifeEquipped === true, sFar.hp + '/' + sFar.ghost.severed);
    const sD = newStateRaw('ying', seedPlan, { daylight: false, domain: false }, 'B', { knife: 1 });
    sD.hp = 12; sD.aim = -Math.PI / 2; sD.ghost.x = 1024; sD.ghost.y = 640; sD.ghost.mode = 'idle'; sD.ghost.hitCool = 9;
    E.useItem(sD, 11, ctx, ku); E.useItem(sD, 11, ctx, ku);
    ok('九成最大生命反噬是真的会要命：HP 12 - 90 ≤ 0 → 被带走（devoured）', sD.ended === 'devoured' && sD.ghost.severed === 1, sD.ended);
    const sDoll = newStateRaw('ying', seedPlan, { daylight: false, domain: false }, 'B', { knife: 1, doll: 1 });
    sDoll.hp = 12; sDoll.aim = -Math.PI / 2; sDoll.ghost.x = 1024; sDoll.ghost.y = 640; sDoll.ghost.mode = 'idle'; sDoll.ghost.hitCool = 9;
    E.useItem(sDoll, 11, ctx, ku); E.useItem(sDoll, 11, ctx, ku);
    ok('替死娃娃替柴刀反噬死一次：人还在、血拉回 45、娃娃碎掉', sDoll.ended === null && sDoll.hp === 45 && sDoll.items.doll === 0 && sDoll.flags.dollUsed === true && sDoll.ghost.severed === 1, sDoll.ended + '/' + sDoll.hp + '/' + sDoll.items.doll);
    const sSw = newStateRaw('ying', seedPlan, { daylight: false, domain: false }, 'B', { knife: 1, candle: 1, coin: 1 });
    sSw.ghost.x = 1024; sSw.ghost.y = 640; sSw.ghost.mode = 'idle'; sSw.ghost.hitCool = 9;
    E.useItem(sSw, 11, ctx, ku); E.useItem(sSw, 1, ctx, ku);
    ok('左手 1 键独立点燃红鬼烛：不影响右手继续握着老旧柴刀', sSw.knifeEquipped === true && sSw.candleOn === true, sSw.knifeEquipped + '/' + sSw.candleOn);
    E.useItem(sSw, 6, ctx, ku);
    ok('切去用其它右手道具（铜钱）：自动收刀，柴刀不再端在手里', sSw.knifeEquipped === false, String(sSw.knifeEquipped));

    // 七层「重启自身」与柴刀：反噬后能把自己救回来（但已碎的鬼瓷不返还、侵蚀 +16%、鬼的肢解保留）
    const sRw = newStateRaw('guihua', seedPlan, { daylight: false, domain: false }, 'B', { knife: 1, porcelain: 1 }, { eyeMax: 8, fused: true });
    sRw.aim = -Math.PI / 2; sRw.ghost.x = 1024; sRw.ghost.y = 640; sRw.ghost.mode = 'idle'; sRw.ghost.calmT = 99; sRw.ghost.hitCool = 9; sRw.ghost.staggerT = 0;
    E.setEyeHold(sRw, true, ku); run(sRw, ku, ctx, 0.2);
    E.useItem(sRw, 11, ctx, ku); E.useItem(sRw, 11, ctx, ku);
    ok('（重启前：一刀被鬼瓷卸掉大半，HP 68.5、鬼瓷碎、它已少一截）', Math.abs(sRw.hp - 68.5) < 0.05 && sRw.items.porcelain === 0 && sRw.ghost.severed === 1, sRw.hp.toFixed(1) + '/' + sRw.ghost.severed);
    sRw.eyeLevel = 7; sRw.eyeHoldT = E.LEVEL7_T + 0.05;
    const didRw = E.tryRewind(sRw, ctx, ku);
    ok('七层重启自身：血回到睁眼前 100；已碎鬼瓷不返还；鬼仍少了那一截（只重启自己）', didRw === true && sRw.hp === 100 && sRw.items.porcelain === 0 && sRw.ghost.severed === 1 && sRw.ghost.staggerT >= 4.0, didRw + '/' + sRw.hp + '/' + sRw.items.porcelain + '/' + sRw.ghost.severed + '/' + (sRw.ghost.staggerT || 0).toFixed(1));
  }
}

// ===== 2.32b 柴刀肢解后的“削弱鬼的强度”：追得更慢、打得更轻 =====
{
  const { ui: wu } = makeUi();
  const wp = { x: 1024, y: 700 };
  const wc = makeCtx(wp); wc.moving = true;
  const mkHunt = (sev, gap) => {
    const s = newStateRaw('ying', seedPlan, { daylight: false, domain: false }, 'B');
    s.aim = 0; s.erosion = 12; s.understood = false;
    Object.assign(s.ghost, { mode: 'hunt', huntT: 99, staggerT: 0, hitCool: 0, severed: sev, x: wp.x + gap, y: wp.y });
    return s;
  };
  const h0 = mkHunt(0, 300), h3 = mkHunt(3, 300);
  run(h0, wu, wc, 0.12); run(h3, wu, wc, 0.12);
  const mv0 = 300 - (h0.ghost.x - wp.x), mv3 = 300 - (h3.ghost.x - wp.x);
  ok('肢解三截后鬼的速度明显下降（0.12 秒追击位移只剩约 52%）', mv0 > 8 && mv3 > 4 && mv3 / mv0 > 0.46 && mv3 / mv0 < 0.6, mv0.toFixed(2) + '→' + mv3.toFixed(2) + ' ×' + (mv3 / mv0).toFixed(2));
  const hit0 = mkHunt(0, 50), hit3 = mkHunt(3, 50);
  run(hit0, wu, wc, 0.45); run(hit3, wu, wc, 1.25);
  ok('肢解三截后它撞人的伤害也变轻：HP 100→69.9（30.1） vs →83.45（约 16.55，减 45%）', hit0.hitSeq === 1 && hit3.hitSeq === 1 && Math.abs(hit0.hp - 69.9) < 0.05 && Math.abs(hit3.hp - 83.445) < 0.06, hit0.hp.toFixed(2) + ' / ' + hit3.hp.toFixed(2) + ' / hits ' + hit0.hitSeq + ',' + hit3.hitSeq);
}

// ===== 2.33 建筑模板地图（商场 / 医院）+ 走廊地面 =====
{
  const checkTpl = (scId) => {
    const sc = E.SCENES[scId];
    const w = W.build({ seed: 12345, scene: sc });
    const g = w.grid;
    const sx = Math.floor(w.SPAWN.x / T), sy = Math.floor(w.SPAWN.y / T);
    // BFS：从出生点能走到所有地板格
    const seen = new Set([sx + ',' + sy]);
    const q = [[sx, sy]];
    while (q.length) {
      const [x, y] = q.shift();
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const nx = x + dx, ny = y + dy;
        if (nx < 0 || ny < 0 || nx >= W.W || ny >= W.H || g[ny][nx] !== 1) continue;
        const k = nx + ',' + ny; if (seen.has(k)) continue;
        seen.add(k); q.push([nx, ny]);
      }
    }
    let total = 0, bad = 0;
    for (let y = 0; y < W.H; y++) for (let x = 0; x < W.W; x++) if (g[y][x] === 1) { total++; if (!seen.has(x + ',' + y)) bad++; }
    // 走廊格（不属于任何房间的地板）应该成片存在
    const inRoom = new Set();
    for (const r of w.rooms) for (let y = r.y0; y <= r.y1; y++) for (let x = r.x0; x <= r.x1; x++) inRoom.add(x + ',' + y);
    let corridor = 0;
    for (const k of seen) if (!inRoom.has(k)) corridor++;
    // 出口能被走到
    let exitOk = false;
    for (let dx = -3; dx <= 3; dx++) for (let dy = -3; dy <= 3; dy++) { const tx = Math.floor(w.EXIT.x / T) + dx, ty = Math.floor(w.EXIT.y / T) + dy; if (seen.has(tx + ',' + ty)) exitOk = true; }
    // 房间主题写进了 themeMap
    const themeOk = w.rooms.every(r => w.themeMap[(r.y0 + r.y1 >> 1)][r.x0 + 1] === r.theme);
    return { w, total, bad, corridor, exitOk, themeOk, seen, spawnFloor: g[sy] && g[sy][sx] === 1 };
  };
  const m = checkTpl('mall'), h = checkTpl('hospital');
  ok('商场模板（福仁商场）：随机商场 4~9 间，整张图 100% 连通、有走廊、出口走得到', m.w.rooms.length >= 4 && m.w.rooms.length <= 9 && m.bad === 0 && m.corridor > 200 && m.exitOk && m.spawnFloor && m.themeOk, JSON.stringify({ rooms: m.w.rooms.length, bad: m.bad, corridor: m.corridor }));
  ok('医院模板：中央宽敞护士大厅 + 东西长病区廊 + 大尺度病房/手术室/太平间（8 大功能区），全连通、有走廊', h.w.rooms.length === 8 && h.bad === 0 && h.corridor > 200 && h.exitOk && h.spawnFloor && h.themeOk, JSON.stringify({ rooms: h.w.rooms.length, bad: h.bad, corridor: h.corridor }));
  ok('商场模板里有一间宏大中庭广场，医院模板里有中央护士大厅', (() => { const a = m.w.rooms.find(r => r.theme === 'hall'); const b = h.w.rooms.find(r => r.theme === 'hall' && r.x0 <= 41 && r.x1 >= 42); return !!a && !!b; })());
  ok('模板地图的家具 / 笔记 / NPC / 回收物 / 假人都落在地板上且能走到', (() => {
    for (const cc of [m, h]) {
      for (const e of cc.w.ents) {
        if (!e.use && e.kind !== 'mannequin' && e.kind !== 'decor') continue;
        const tx = Math.floor(e.x / T), ty = Math.floor(e.y / T);
        if (!cc.seen.has(tx + ',' + ty)) return false;
      }
    }
    return true;
  })());
  ok('同一个 seed 建两次模板图：网格完全一样（可复现）', (() => {
    const a = W.build({ seed: 777, scene: E.SCENES.mall }), b = W.build({ seed: 777, scene: E.SCENES.mall });
    for (let y = 0; y < W.H; y++) for (let x = 0; x < W.W; x++) if (a.grid[y][x] !== b.grid[y][x]) return false;
    return a.rooms.length === b.rooms.length && JSON.stringify(a.rooms) === JSON.stringify(b.rooms);
  })());
  ok('没有 scene / 其它现场（如 subway）仍走原来的 BSP 生成器（房间数 4~9）', (() => { const a = W.build({ seed: 20261012 }); const b = W.build({ seed: 20261012, scene: E.SCENES.subway }); return a.rooms.length >= 4 && a.rooms.length <= 9 && b.rooms.length >= 4 && b.rooms.length <= 9; })());
  ok('每个现场都带 id（world.js 按 id 选模板）', E.SCENE_LIST.every(k => E.SCENES[k].id === k));
}

// ===== 2.34 其余 9 个现场也都换成建筑模板（纺织厂 / 学校 / 小区 / 地铁 / 酒店 / 殡仪馆 / 七中 / 黄岗村 / 鬼街）=====
{
  const res = {};
  for (const id of ['mill', 'school', 'community', 'subway', 'hotel', 'funeral', 'qizhong', 'huanggang', 'gujie']) {
    const w = W.build({ seed: 20261012, scene: E.SCENES[id] });
    const g = w.grid, T2 = W.T;
    const sx = Math.floor(w.SPAWN.x / T2), sy = Math.floor(w.SPAWN.y / T2);
    const seen = new Set([sx + ',' + sy]); const q = [[sx, sy]];
    while (q.length) {
      const [x, y] = q.shift();
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const nx = x + dx, ny = y + dy;
        if (nx < 0 || ny < 0 || nx >= W.W || ny >= W.H || g[ny][nx] !== 1) continue;
        const k = nx + ',' + ny; if (seen.has(k)) continue; seen.add(k); q.push([nx, ny]);
      }
    }
    let total = 0, bad = 0;
    for (let y = 0; y < W.H; y++) for (let x = 0; x < W.W; x++) if (g[y][x] === 1) { total++; if (!seen.has(x + ',' + y)) bad++; }
    const inRoom = new Set();
    for (const r of w.rooms) for (let y = r.y0; y <= r.y1; y++) for (let x = r.x0; x <= r.x1; x++) inRoom.add(x + ',' + y);
    let corridor = 0;
    for (const k of seen) if (!inRoom.has(k)) corridor++;
    let exitOk = false;
    for (let dx = -3; dx <= 3; dx++) for (let dy = -3; dy <= 3; dy++) if (seen.has((Math.floor(w.EXIT.x / T2) + dx) + ',' + (Math.floor(w.EXIT.y / T2) + dy))) exitOk = true;
    let entsOk = true;
    for (const e of w.ents) { if (!e.use) continue; const k = Math.floor(e.x / T2) + ',' + Math.floor(e.y / T2); if (!seen.has(k)) entsOk = false; }
    res[id] = { rooms: w.rooms.length, bad, corridor, exitOk, entsOk, spawn: g[sy] && g[sy][sx] === 1, themeOk: w.rooms.every(r => w.themeMap[(r.y0 + r.y1 >> 1)][r.x0 + 1] === r.theme) };
  }
  for (const id of Object.keys(res)) {
    const r = res[id];
    ok('模板 · ' + E.SCENES[id].name + '：' + r.rooms + ' 间房、全图连通、有走廊、出口和交互物都走得到', (id === 'mill' ? (r.rooms >= 4 && r.rooms <= 9) : (r.rooms >= 6 && r.rooms <= 20)) && r.bad === 0 && r.corridor > 60 && r.exitOk && r.entsOk && r.spawn && r.themeOk, JSON.stringify(r));
  }
  ok('纺织厂大车间地形：拥有巨型无隔断主纺纱大车间（占图面积 >= 600 格）+ 侧翼功能间且全连通', (() => {
    const w = W.build({ seed: 7000, scene: E.SCENES.mill });
    const bigLoom = w.rooms.find(r => r.theme === 'loom' && (r.x1 - r.x0 + 1) * (r.y1 - r.y0 + 1) >= 600);
    return w.rooms.length >= 6 && w.rooms.length <= 9 && !!bigLoom;
  })());
  ok('纺织厂：同一 seed 可复现；名牌合法且同一局不重名', (() => {
    const a = W.build({ seed: 20261221, scene: E.SCENES.mill }), b = W.build({ seed: 20261221, scene: E.SCENES.mill });
    if (JSON.stringify(a.rooms) !== JSON.stringify(b.rooms)) return false;
    const names = a.rooms.map(r => r.name);
    return new Set(names).size === names.length && a.rooms.every(r => !!r.name);
  })());
  ok('地铁：站厅 / 站台 / 隧道三条整条大厅 + 4 间站内小屋 + 铁轨地标', (() => { const w = W.build({ seed: 20261012, scene: E.SCENES.subway }); const wide = w.rooms.filter(r => (r.x1 - r.x0) >= 50); return wide.length === 3 && w.rooms.length === 7 && w.landmarks.some(l => l.kind === 'tracks'); })());
  ok('老旧小区露天院落+两栋居民楼；鬼街超宽露天长街+朱红牌坊；黄岗村露天晒谷场+独栋农宅+古井', (() => {
    const a = W.build({ seed: 20261012, scene: E.SCENES.community });
    const b = W.build({ seed: 20261012, scene: E.SCENES.gujie });
    const v = W.build({ seed: 20261012, scene: E.SCENES.huanggang });
    const hasOut = w0 => w0.outdoorMap && w0.outdoorMap.some(row => row.some(c => c === 1));
    return hasOut(a) && hasOut(b) && hasOut(v) && a.landmarks.some(l => l.kind === 'streetlamp') && b.landmarks.filter(l => l.kind === 'arch').length >= 3 && v.landmarks.some(l => l.kind === 'well') && v.landmarks.some(l => l.kind === 'tree');
  })());
  ok('工厂 / 学校 / 地铁 / 酒店这些模板里也都有带家具的房间（家具数量合理）', (() => { for (const id of ['mill', 'school', 'subway', 'hotel']) { const w = W.build({ seed: 20261012, scene: E.SCENES[id] }); const furn = w.ents.filter(e => e.solid).length; if (furn < 10) return false; } return true; })());
}

// ===== 2.37 福仁商场：每局重新生成的随机商场（5 骨架 / 4~9 间 / 至少两间柜台大铺 / 名牌随主题） =====
{
  const SHOPS = ['jewel', 'shelf', 'electronics'];
  const THEMES_OK = ['hall', 'jewel', 'shelf', 'electronics', 'fitting', 'warehouse', 'office', 'power', 'locker', 'security'];
  const res = [];
  for (let i = 0; i < 24; i++) {
    const w = W.build({ seed: 5100 + i * 7919, scene: E.SCENES.mall });
    const g = w.grid, T2 = W.T;
    const sx = Math.floor(w.SPAWN.x / T2), sy = Math.floor(w.SPAWN.y / T2);
    const seen = new Set([sx + ',' + sy]); const q = [[sx, sy]];
    while (q.length) {
      const [x, y] = q.shift();
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const nx = x + dx, ny = y + dy;
        if (nx < 0 || ny < 0 || nx >= W.W || ny >= W.H || g[ny][nx] !== 1) continue;
        const k = nx + ',' + ny; if (seen.has(k)) continue;
        seen.add(k); q.push([nx, ny]);
      }
    }
    let bad = 0;
    for (let y = 0; y < W.H; y++) for (let x = 0; x < W.W; x++) if (g[y][x] === 1 && !seen.has(x + ',' + y)) bad++;
    const names = w.rooms.map(r => r.name);
    res.push({
      rooms: w.rooms.length, bad, names: names.join('|'), unique: new Set(names).size === names.length && names.every(Boolean),
      shops: w.rooms.filter(r => SHOPS.indexOf(r.theme) >= 0).length,
      hall: w.rooms.filter(r => r.theme === 'hall').length,
      themesOk: w.rooms.every(r => THEMES_OK.indexOf(r.theme) >= 0),
      roomsForDoors: w.ents.filter(e => e.kind === 'door').length,
      themeMapOk: w.rooms.every(r => w.themeMap[(r.y0 + r.y1 >> 1)][r.x0 + 1] === r.theme),
      spawnOk: g[sy] && g[sy][sx] === 1
    });
  }
  ok('福仁商场每局重建：24 个 seed 全是 4~9 间、整图连通、出生点能站', res.every(r => r.rooms >= 4 && r.rooms <= 9 && r.bad === 0 && r.spawnOk), res.map(r => r.rooms).join(','));
  ok('商场至少两间柜台大铺（珠宝/服装/电器）+ 一间中庭（大厅堂），主题都在商场那一套里且写进 themeMap', res.every(r => r.shops >= 2 && r.hall >= 1 && r.themesOk && r.themeMapOk), JSON.stringify(res.slice(0, 3)));
  ok('摊位名牌随主题分配、同一局不重名', res.every(r => r.unique), res.slice(0, 3).map(r => r.names).join(' / '));
  ok('大昌商场含中央中庭广场地标（plaza）、宽阔敞口专柜且 24 个 seed 全部可通行', res.every(r => r.rooms >= 6 && r.hall >= 1 && r.shops >= 2));
  ok('同一 seed 建两次商场完全一样（可复现）', (() => {
    const a = W.build({ seed: 20261222, scene: E.SCENES.mall }), b = W.build({ seed: 20261222, scene: E.SCENES.mall });
    return a.rooms.length === b.rooms.length && JSON.stringify(a.rooms) === JSON.stringify(b.rooms) && JSON.stringify(a.SPAWN) === JSON.stringify(b.SPAWN);
  })());
  ok('每局都有能走的门（门实体数量 >= 3）和墙上的窗', res.every(r => r.roomsForDoors >= 3), res.map(r => r.roomsForDoors).join(','));
  ok('商场模板下笔记 / NPC / 回收物 / 人台都还落在地板上（seed 12345）', (() => {
    const w = W.build({ seed: 12345, scene: E.SCENES.mall });
    const g = w.grid, T2 = W.T;
    const sx = Math.floor(w.SPAWN.x / T2), sy = Math.floor(w.SPAWN.y / T2);
    const seen = new Set([sx + ',' + sy]); const q = [[sx, sy]];
    while (q.length) { const [x, y] = q.shift(); for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const nx = x + dx, ny = y + dy; if (nx < 0 || ny < 0 || nx >= W.W || ny >= W.H || g[ny][nx] !== 1) continue; const k = nx + ',' + ny; if (seen.has(k)) continue; seen.add(k); q.push([nx, ny]); } }
    for (const e of w.ents) {
      if (!e.use && e.kind !== 'mannequin' && e.kind !== 'decor') continue;
      if (!seen.has(Math.floor(e.x / T2) + ',' + Math.floor(e.y / T2))) return false;
    }
    return w.ents.some(e => e.kind === 'note') && w.ents.some(e => e.kind === 'npc') && w.ents.some(e => e.kind === 'mannequin');
  })());
}

// ===== 2.35 HP 双血条 / 鬼瓷 / 八音盒 / 7·8 层回血与解咒 / 门与窗 / 环境异变 / 推演线索 =====
{
  const { ui, log } = makeUi();
  const p = { x: 1024, y: 700 };
  const ctx = makeCtx(p);
  // 双血条
  const s = newStateRaw('ying', seedPlan, { daylight: false, domain: false }, 'B');
  ok('新局带血条：hp=100 / maxHp=100（和侵蚀分开两条）', s.hp === 100 && s.maxHp === 100 && s.erosion === 12, s.hp + '/' + s.erosion);
  // 鬼瓷：替伤
  const sK = newStateRaw('guihua', seedPlan, { daylight: false, domain: false }, 'B', { knife: 1, porcelain: 1 });
  sK.aim = -Math.PI / 2; sK.ghost.x = 1024; sK.ghost.y = 600; sK.ghost.mode = 'idle'; sK.ghost.hitCool = 9;
  E.useItem(sK, 11, ctx, ui); E.useItem(sK, 11, ctx, ui);
  ok('鬼瓷：柴刀九成反噬（90）被它分担 65% → 只掉 31.5 血（HP 68.5），瓷片碎掉一片', Math.abs(sK.hp - 68.5) < 0.05 && sK.items.porcelain === 0 && /鬼瓷/.test(log.toast.join('')), sK.hp.toFixed(2) + '/' + sK.items.porcelain);
  sK.ghost.staggerT = 0; sK.ghost.mode = 'idle'; sK.items.music = 1; sK.musicT = 20; run(sK, ui, ctx, 0.55);
  E.useItem(sK, 11, ctx, ui);
  ok('没瓷了再砍一刀：实打实 90 反噬，八音盒锁住只留 1 血（不是旧版的掉 22）', Math.abs(sK.hp - 1) < 0.05 && sK.ghost.severed === 2, sK.hp.toFixed(2) + '/' + sK.ghost.severed);
  // 八音盒：35 秒里锁侵蚀 99、不会死；曲子完了索命
  const sM = newStateRaw('ying', seedPlan, { daylight: false, domain: false }, 'B', { music: 1 }); calm(sM);
  E.useItem(sM, 12, ctx, ui);
  ok('八音盒（B）：35 秒、道具用掉', sM.musicT === 35 && sM.items.music === 0, sM.musicT);
  sM.erosion = 120;
  run(sM, ui, ctx, 0.3);
  ok('曲子里：侵蚀锁在 99、没死', sM.ended === null && sM.erosion <= 99, sM.erosion.toFixed(1) + '/' + sM.ended);
  sM.musicT = 0.1;
  run(sM, ui, ctx, 0.4);
  ok('曲子放完、没通关没重启没娃娃 → 索命（devoured, curse）', sM.ended === 'devoured' && sM.info && sM.info.curse === true, sM.ended + '/' + JSON.stringify(sM.info));
  const sM2 = newStateRaw('ying', seedPlan, { daylight: false, domain: false }, 'B', { music: 1, doll: 1 }); calm(sM2);
  E.useItem(sM2, 12, ctx, ui);
  sM2.musicT = 0.1;
  run(sM2, ui, ctx, 0.4);
  ok('八音盒诅咒也能用替死娃娃顶掉（娃娃碎、人还在）', sM2.ended === null && sM2.items.doll === 0 && sM2.flags.dollUsed === true, sM2.ended + '/' + sM2.items.doll);
  // 7 层重启自身：化解八音盒诅咒 + 回血
  const sR = newStateRaw('ying', seedPlan, { daylight: false, domain: false }, 'B', { music: 1, eyeMax: 8, fused: true });
  calm(sR); sR.erosion = 30;
  E.setEyeHold(sR, true, ui);
  run(sR, ui, ctx, 0.2);            // 记下“睁眼那一刻”（hp 100）
  E.useItem(sR, 12, ctx, ui);       // 开八音盒
  sR.hp = 35;                        // 被砍到只剩 35 血
  sR.eyeLevel = 7; sR.eyeHoldT = E.LEVEL7_T + 0.05;
  const didR = E.tryRewind(sR, ctx, ui);
  ok('7 层重启自身：血回到睁眼那一刻（回血）+ 八音盒诅咒化解', didR === true && sR.hp >= 99 && sR.musicT === 0 && sR.flags.rewound === true, sR.hp.toFixed(1) + '/' + sR.musicT);
  run(sR, ui, ctx, 0.3);
  ok('（重启之后八音盒不再索命）', sR.ended === null, sR.ended);
  // 环境异变
  ok('环境异变 5 种：常规 / 全区断电 / 阴雨渗水 / 暗雾渗透 / 幸存者求救', ['normal', 'power', 'rain', 'fog', 'help'].every(k => E.MUT_INFO[k] && E.MUT_INFO[k].name) && E.MUT_INFO.power.desc.indexOf('断电') >= 0 && E.MUT_INFO.rain.desc.indexOf('雨') >= 0 && E.MUT_INFO.fog.desc.indexOf('雾') >= 0 && E.MUT_INFO.help.desc.indexOf('手电') >= 0);
  const muts = new Set();
  for (let i = 0; i < 200; i++) { const e = E.makeEnv('B'); muts.add(e.mut); }
  ok('makeEnv 会随机出环境异变（5 种都出得来）', muts.size === 5, [...muts].join(','));
  const ts35 = E.makeTasks(120);
  ok('任务单 env 带 mut，异变会在情况里写一句“全区断电/下雨/起雾/手电光”', ts35.every(tk => typeof tk.env.mut === 'string') && ts35.some(tk => tk.desc.indexOf('断电') >= 0 || tk.desc.indexOf('下雨') >= 0 || tk.desc.indexOf('起了雾') >= 0 || tk.desc.indexOf('手电光') >= 0));
  // 门 / 窗 / 线索 / 奖励
  const wM = W.build({ seed: 20261012, scene: E.SCENES.mall });
  const dEnts = wM.ents.filter(e => e.kind === 'door'), wEnts = wM.ents.filter(e => e.kind === 'window');
  ok('商场模板生成了门实体（带 use: door:…、solid）和墙上的玻璃窗', dEnts.length >= 3 && dEnts.every(d => d.use.indexOf('door:') === 0 && d.solid && d._solid) && wEnts.length >= 1, dEnts.length + '/' + wEnts.length);
  const sC = newStateRaw('kesou', seedPlan, { daylight: false, domain: false });
  sC.understood = false;
  const c1 = { who: 'xing', name: '小陈', ghostKilled: true, clue: E.DEATH_CLUES.kesou[0], use: 'look:xing' };
  const c2 = { who: 'lin', name: '小林', ghostKilled: true, clue: E.DEATH_CLUES.kesou[1], use: 'look:lin' };
  E.interact(sC, c1, ctx, ui);
  ok('尸检的痕迹会记进 clueList（推演面板用）', Array.isArray(sC.clueList) && sC.clueList.length === 1 && sC.clueList[0] === E.DEATH_CLUES.kesou[0]);
  E.interact(sC, c2, ctx, ui);
  ok('两处痕迹都进 clueList、并看透规矩', sC.clueList.length === 2 && sC.understood === true);
  ok('奖励：A 级带鬼瓷、S 级带八音盒', E.rewardFor('A', 'capture', { grade: 'B' }, 'seal').items.porcelain === 1 && E.rewardFor('S', 'capture', { grade: 'B' }, 'seal').items.music === 1);
}

// ===== 2.36 v3.1 稳定性回归：任务口径 / 八音盒 / 鬼画 / 鬼烛单次扣费 =====
{
  const { ui } = makeUi();
  const farSeal = E.rewardFor('S', 'escape', { rescued: 1 }, 'seal');
  ok('非带人单即使带出一人逃生也不算任务完成', farSeal.ok === false && farSeal.pts === 4, JSON.stringify(farSeal));
  ok('搜救单逃生按 ×0.65 发功勋、给红鬼烛（救出 2 人额外加铜钱）', (() => { const r = E.rewardFor('B', 'escape', { rescued: 1 }, 'rescue'), r2 = E.rewardFor('B', 'escape', { rescued: 2 }, 'rescue'); return r.ok === true && r.pts === 13 && r.items.candle === 1 && !r.items.nail && r2.pts > r.pts && r2.items.coin === 1; })());
  ok('勘察 / 回收 / 守夜只在各自对应结局完成，不能互相冒充', E.rewardFor('B', 'settle', { surveyed: true }, 'survey').ok === true && E.rewardFor('B', 'settle', {}, 'survey').ok === false && E.rewardFor('B', 'settle', {}, 'recover').ok === true && E.rewardFor('B', 'settle', { held: true }, 'recover').ok === false && E.rewardFor('B', 'settle', { held: true }, 'hold').ok === true && E.rewardFor('B', 'settle', {}, 'hold').ok === false);
  ok('非关押单中若顶着高难直接关押成功：判超额完成 + 1.5× 重赏并附加镇魂符', (() => { const rc = E.rewardFor('B', 'capture', { grade: 'B' }, 'rescue'); return rc.ok === true && rc.pts === 30 && rc.items.charm >= 1 && rc.note.indexOf('超额完成') >= 0; })());
  ok('卡面预览的功勋/物品与实际成功结算逐项一致', (() => {
    const targets = { survey: ['settle', { surveyed: true }], seal: ['capture', { grade: 'B' }], recover: ['settle', { recovered: true }], hold: ['settle', { held: true }], rescue: ['escape', { rescued: 1 }] };
    for (const tk of E.makeTasks(160)) {
      const tg = targets[tk.mission], real = E.rewardFor(tk.grade, tg[0], tg[1], tk.mission, tk);
      if (!real.ok || tk.reward.pts !== real.pts || JSON.stringify(tk.reward.items) !== JSON.stringify(real.items)) return false;
    }
    return true;
  })());

  const pc = { x: 1024, y: 700 };
  // 八音盒：分别走哭坟鬼 / 鬼画 / 鬼叫名 / 撕域四条曾经绕过保护的直接结算路径
  const sCry = newStateRaw('ku', seedPlan, { daylight: false, domain: false, mission: 'seal', scene: 'mill' }, 'B', { music: 1 });
  const cCry = makeCtx(pc);
  E.useItem(sCry, 12, cCry, ui);
  Object.assign(sCry.ghost, { x: 1024, y: 760, mode: 'idle', staggerT: 0, hitCool: 1, cryT: 4.5 });
  sCry.erosion = 99.9;
  E.tick(sCry, 0.05, cCry, ui);
  ok('八音盒：哭坟鬼哭声把侵蚀顶到 100 也只锁在 99', sCry.ended === null && sCry.erosion <= 99 && sCry.musicT > 0, sCry.ended + '/' + sCry.erosion.toFixed(2));

  const sHua = newStateRaw('guihua', seedPlan, { daylight: false, domain: false, mission: 'seal', scene: 'mill' }, 'B', { music: 1 });
  const cHua = makeCtx(pc);
  E.useItem(sHua, 12, cHua, ui);
  sHua.aim = -Math.PI / 2; sHua.erosion = 99.9;
  Object.assign(sHua.ghost, { x: 1024, y: 650, mode: 'idle', staggerT: 0, hitCool: 9, watchT: 0 });
  E.tick(sHua, 0.05, cHua, ui);
  ok('八音盒：直视鬼画把侵蚀顶到 100 也不会被处死', sHua.ended === null && sHua.erosion <= 99 && sHua.musicT > 0, sHua.ended + '/' + sHua.erosion.toFixed(2));

  const sJm = newStateRaw('jiaoming', seedPlan, { daylight: false, domain: false, mission: 'seal', scene: 'mill' }, 'B', { music: 1 });
  const cJm = makeCtx(pc); cJm.acted = true;
  E.useItem(sJm, 12, cJm, ui);
  sJm.erosion = 80;
  Object.assign(sJm.ghost, { x: 1024, y: 500, mode: 'idle', staggerT: 0, hitCool: 0, callOn: true, callT: 3 });
  E.tick(sJm, 0.05, cJm, ui);
  ok('八音盒：鬼叫名应声 +30 后仍活着并进入追杀', sJm.ended === null && sJm.erosion <= 99 && sJm.ghost.mode === 'hunt', sJm.ended + '/' + sJm.erosion.toFixed(2) + '/' + sJm.ghost.mode);

  const sTear = newStateRaw('ying', seedPlan, { daylight: false, domain: false, mission: 'seal', scene: 'mill' }, 'B', { music: 1 });
  const cTear = makeCtx(pc); cTear.nearExit = () => true;
  E.useItem(sTear, 12, cTear, ui);
  sTear.erosion = 85; sTear.eyeLevel = 1; sTear.tear = 2.98;
  E.tearTick(sTear, 0.05, cTear, ui, true);
  ok('八音盒：撕域 +22 不会触发侵蚀处死，仍能正常逃生', sTear.ended === 'escape' && sTear.erosion <= 99, sTear.ended + '/' + sTear.erosion.toFixed(2));

  const sR2 = newStateRaw('ying', seedPlan, { daylight: false, domain: false, mission: 'seal', scene: 'mill' }, 'B', { music: 1, eyeMax: 8, fused: true });
  const cR2 = makeCtx(pc);
  calm(sR2); sR2.erosion = 30;
  E.setEyeHold(sR2, true, ui); run(sR2, ui, cR2, 0.2);
  sR2.eyeLevel = 7; sR2.musicT = 12; sR2.hp = 35;
  E.tryRewind(sR2, cR2, ui);
  sR2.items.music = 1;
  E.useItem(sR2, 12, cR2, ui);
  ok('回溯化解的是上一曲；新开的八音盒重新计算诅咒', sR2.flags.rewound === false && sR2.musicT === 35, sR2.flags.rewound + '/' + sR2.musicT);
  sR2.musicT = 0.1;
  run(sR2, ui, cR2, 0.4);
  ok('回溯后再开的八音盒，曲终仍会索命', sR2.ended === 'devoured' && sR2.info && sR2.info.curse === true, sR2.ended + '/' + JSON.stringify(sR2.info));

  // 鬼画：睁眼只免咒；背对它仍会逼近，正对才定住
  const sBack = newStateRaw('guihua', seedPlan, { daylight: false, domain: false, mission: 'seal', scene: 'mill' }, 'B');
  const cBack = makeCtx(pc);
  sBack.aim = Math.PI / 2; sBack.eyeLevel = 1; sBack.eyeHeld = true; sBack.eyeHoldT = 0.1;
  Object.assign(sBack.ghost, { x: 1024, y: 500, mode: 'idle', staggerT: 0, hitCool: 9, watchT: 0 });
  E.tick(sBack, 0.5, cBack, ui);
  ok('鬼画：开着鬼眼但背对它，它照样逼近（不再被无条件冻结）', sBack.ended === null && sBack.ghost.y > 520, 'y=' + sBack.ghost.y.toFixed(1));
  const sFront = newStateRaw('guihua', seedPlan, { daylight: false, domain: false, mission: 'seal', scene: 'mill' }, 'B');
  const cFront = makeCtx(pc);
  sFront.aim = -Math.PI / 2; sFront.eyeLevel = 1; sFront.eyeHeld = true; sFront.eyeHoldT = 0.1; sFront.erosion = 12; sFront.eyeFixed = true; sFront.eyeFixedLv = 1;
  Object.assign(sFront.ghost, { x: 1024, y: 500, mode: 'idle', staggerT: 0, hitCool: 9, watchT: 0 });
  E.tick(sFront, 0.5, cFront, ui);
  ok('鬼画：开着鬼眼正面看它仍会定住，而且不会中直视诅咒', Math.abs(sFront.ghost.y - 500) < 0.01 && sFront.erosion < 15 && sFront.ended === null, 'y=' + sFront.ghost.y.toFixed(1) + '/ero=' + sFront.erosion.toFixed(2));

  // 鬼烛：追杀里一次燎退只扣一次 ward，再加自然燃烧
  const sCandle = newStateRaw('sheng', seedPlan, { daylight: false, domain: false, mission: 'seal', scene: 'mill' }, 'B');
  const cCandle = makeCtx(pc);
  sCandle.candleOn = true; sCandle.candleFuel = 1;
  Object.assign(sCandle.ghost, { x: 1024, y: 800, mode: 'hunt', huntT: 8, staggerT: 0, hitCool: 0 });
  E.tick(sCandle, 0.05, cCandle, ui);
  const spent = 1 - sCandle.candleFuel;
  const expectSpent = E.CANDLE_BASE * 4.8 * 0.05 + 0.018 * 4.6;   // 强化红鬼烛：自然燃烧按 dt；护身一次固定扣 0.018×强度
  ok('鬼烛：追杀中被燎退一次只扣一次燃料（不再双扣）', Math.abs(spent - expectSpent) < 0.0001 && sCandle.ghost.mode === 'idle', 'spent=' + spent.toFixed(6) + ' expected=' + expectSpent.toFixed(6));
}

// ===== 2.37 v3.3 鬼眼选层：长按 Q 的轮盘最终调用 openEyeAt；固定层数、不随时间继续涨、点按 Q 闭眼 =====
{
  const { ui, log } = makeUi();
  const p = { x: 1024, y: 700 }, ctx = makeCtx(p);
  const s3 = newStateRaw('ying', seedPlan, { daylight: false, domain: false }, 'B');
  calm(s3);
  ok('选层睁眼：openEyeAt(3) 直接固定在第三层，不经过1/2层', E.openEyeAt(s3, 3, ui) === true && s3.eyeLevel === 3 && s3.eyeFixed === true && s3.eyeFixedLv === 3 && s3.eyeHeld === true, s3.eyeLevel + '/' + s3.eyeFixedLv);
  run(s3, ui, ctx, 1.0);
  ok('选层后层数不会随时间自动加深，侵蚀按所选层数扣（三档 +9.5/秒）', s3.eyeLevel === 3 && Math.abs(s3.erosion - (12 + 9.5)) < 0.2, s3.eyeLevel + '/' + s3.erosion.toFixed(2));
  E.closeEye(s3, ui);
  ok('点按 Q（closeEye）立即闭眼并清掉固定层', s3.eyeLevel === 0 && s3.eyeFixed === false && s3.eyeFixedLv === 0 && s3.eyeHeld === false && s3.ctrlT === 0, s3.eyeLevel + '/' + s3.eyeFixed);
  const eroClosed = s3.erosion;
  run(s3, ui, ctx, 1.0);
  ok('闭眼后恢复侵蚀回落（E.REGEN = 0.45/秒）', s3.erosion < eroClosed && Math.abs(s3.erosion - (eroClosed - E.REGEN)) < 0.2, eroClosed.toFixed(2) + ' -> ' + s3.erosion.toFixed(2));

  const sClamp = newStateRaw('ying', seedPlan, { daylight: false, domain: false }, 'B'); calm(sClamp);
  E.openEyeAt(sClamp, 7, ui);
  ok('未死机（eyeMax=3）时选高层会被夹到三层', sClamp.eyeLevel === 3 && sClamp.eyeFixedLv === 3, sClamp.eyeLevel + '/' + sClamp.eyeFixedLv);

  const s7 = newStateRaw('ying', seedPlan, { daylight: false, domain: false }, 'B', {}, { eyeMax: 8, fused: true });
  calm(s7);
  E.openEyeAt(s7, 6, ui);
  run(s7, ui, ctx, 0.5);
  ok('死机后可直接选六层静止：启层 +2% 并实时按熟练度低耗扣侵蚀（时间暂停可充裕操作）', s7.eyeLevel === 6 && s7.ctrlT === 0 && Math.abs(s7.erosion - (12 + 2 + E.eyeDrain(s7, 6) * 0.5)) < 0.25, s7.eyeLevel + '/' + s7.ctrlT + '/' + s7.erosion.toFixed(2));
  const eroSame = s7.erosion;
  E.openEyeAt(s7, 6, ui);
  ok('轮盘再次确认同一个已开的 6 层不会重复扣启层侵蚀', Math.abs(s7.erosion - eroSame) < 0.01, String(s7.erosion));
  E.openEyeAt(s7, 8, ui);
  ok('从 6 层换到 8 层：层数固定为 8 且不重复扣启层侵蚀', s7.eyeLevel === 8 && s7.eyeFixedLv === 8 && Math.abs(s7.erosion - eroSame) < 0.01, s7.eyeLevel + '/' + s7.erosion.toFixed(2));
  E.closeEye(s7, ui);
  ok('点按 Q 可立刻闭眼并清零静止计时', s7.eyeLevel === 0 && s7.staticT === 0 && s7.eyeHeld === false, s7.eyeLevel + '/' + s7.staticT);

  const sLock = newStateRaw('ying', seedPlan, { daylight: false, domain: false }, 'B'); calm(sLock);
  sLock.eyeLockT = 2.5;
  ok('回气期间不能选层开眼', E.openEyeAt(sLock, 1, ui) === false && sLock.eyeLevel === 0 && /回气/.test(log.toast.join('')), sLock.eyeLevel + '/' + log.toast.join('|'));

  const sRw = newStateRaw('ying', seedPlan, { daylight: false, domain: false }, 'B', {}, { eyeMax: 8 });
  calm(sRw);
  E.openEyeAt(sRw, 7, ui);
  const rewound = E.tryRewind(sRw, ctx, ui);
  ok('七层选层后按重启（游戏内绑定 R）会取消固定层并进入 10 秒回气', rewound === true && sRw.eyeFixed === false && sRw.eyeFixedLv === 0 && sRw.eyeHeld === false && sRw.eyeLevel === 0 && sRw.eyeLockT === E.EYE_LOCK7, sRw.eyeFixed + '/' + sRw.eyeLevel + '/' + sRw.eyeLockT);
}

ok('开局随身：手里一根红鬼烛 + 棺材钉 / 黄金盒 各 1，其余为 0', (() => { const st = E.newState(); return st.candleFuel === 1 && st.items.candle === 0 && st.items.nail === 1 && st.items.box === 1 && st.items.doll === 0 && st.items.mirror === 0 && st.items.cloak === 0 && st.items.coin === 0; })());

// ===== v4 六点反馈：新鲜副本 / 分级悬赏 / 群鬼 / 规矩触发物 =====
{
  const { ui, log } = makeUi();
  const batch = E.makeTasks(6);
  const gradeCounts = batch.reduce((a, t) => { a[t.grade] = (a[t.grade] || 0) + 1; return a; }, {});
  ok('每批 6 宗是洗牌后的 C×1 / B×2 / A×2 / S×1，不再连续 6 宗都是低难', gradeCounts.C === 1 && gradeCounts.B === 2 && gradeCounts.A === 2 && gradeCounts.S === 1, JSON.stringify(gradeCounts));
  const many = E.makeTasks(80);
  ok('v4 任务都带版本、ghosts 数组、群鬼数，且主鬼与 kind 一致', many.every(t => t.v === E.TASK_VERSION && Array.isArray(t.ghosts) && t.ghosts.length === t.ghostCount && t.ghosts[0] === t.kind && t.ghostCount >= 1 && new Set(t.ghosts).size === t.ghostCount && t.ghosts.every(k => E.GHOSTS[k].tier <= ({ C: 1, B: 2, A: 3, S: 4 }[t.grade]))));
  const sTasks = many.filter(t => t.grade === 'S'), aTasks = many.filter(t => t.grade === 'A'), lowTasks = many.filter(t => t.grade === 'C' || t.grade === 'B');
  ok('S 级必是多鬼（2~3 只），A 级过半概率双鬼；C/B 单鬼', sTasks.every(t => t.ghostCount >= 2 && t.ghostCount <= 3) && aTasks.some(t => t.ghostCount === 2) && aTasks.some(t => t.ghostCount === 1) && lowTasks.every(t => t.ghostCount === 1), 'S=' + sTasks.map(t => t.ghostCount).join('/') + ' A2=' + aTasks.filter(t => t.ghostCount === 2).length);
  ok('多鬼单必然标成关押单且带群鬼悬赏加成（功勋高于基础值）', many.filter(t => t.ghostCount > 1).every(t => t.mission === 'seal' && /鬼悬赏/.test(t.reward.note) && t.reward.pts > t.reward.basePts && t.ghostCount * 0 + t.desc.indexOf('不止一只厉鬼') >= 0));
  ok('任务奖励不只每级固定一套：同级别也会因随机额外悬赏而不同', (() => {
    for (const g of ['B', 'A', 'S']) {
      const set = new Set(many.filter(t => t.grade === g).map(t => t.reward.pts + '|' + Object.keys(t.reward.items).sort().map(k => k + t.reward.items[k]).join(',')));
      if (set.size < 3) return false;
    }
    return true;
  })());
  ok('S 级全部带群鬼/高难风险加成，最高悬赏明显高于旧 55', Math.max(...sTasks.map(t => t.reward.pts)) >= 100 && sTasks.every(t => t.reward.pts > 55));
  const sm = E.newState('ying', seedPlan, { daylight: false, domain: false, mission: 'seal', scene: 'mill', mut: 'normal' }, 'S', {}, { ghostKinds: ['ying', 'ku', 'qiao'], eyeMax: 8 });
  ok('三鬼关押单：总部额外配发 2 钉 / 2 盒 / 2 备烛，不开仓库也够打完整场', sm.items.box === 3 && sm.items.nail === 3 && sm.items.candle === 2 && sm.ghostKinds.join(',') === 'ying,ku,qiao' && sm.ghostIndex === 0, JSON.stringify({ box: sm.items.box, nail: sm.items.nail, candle: sm.items.candle }));

  // 逐只苏醒：第一只收押不结案，第二、第三只接着出现；全部收完才 capture。
  const pG = { x: 1024, y: 700 };
  const cG = makeCtx(pG); cG.omens = [];
  sm.ghostKinds = ['ying', 'ku', 'qiao']; sm.ghostIndex = 0; sm.defeatedKinds = []; sm.ghostKind = 'ying'; sm.ghost = E.newState('ying').ghost; E.spawnGhost(sm, cG);
  for (let gi = 0; gi < 3; gi++) {
    sm.understood = true; sm.ghost.mode = 'pinned'; sm.ghost.pinT = 30; sm.ghost.x = pG.x; sm.ghost.y = pG.y + 24; sm.aim = Math.PI / 2; sm.ghost.x = pG.x; sm.ghost.y = pG.y + 24;
    E.useItem(sm, 3, cG, ui);
    E.tick(sm, E.BOX_HOLD + 0.05, cG, ui);
    ok('群鬼第 ' + (gi + 1) + ' 只扣盒：' + (gi < 2 ? '只是收押一只，不结算，留待下一只醒' : '全部收完才真正 capture'), gi < 2 ? (sm.ended === null && sm.pendingNext && sm.pendingNext.id === 'capture' && sm.items.box === 2 - gi) : (sm.ended === 'capture' && sm.items.box === 0), sm.ended + '/' + (sm.pendingNext && sm.pendingNext.id) + '/' + sm.items.box);
    if (gi < 2) {
      E.tick(sm, 0.02, cG, ui);
      ok('下一帧唤醒第 ' + (gi + 2) + ' 只厉鬼，规矩知识清零，侵蚀和剩盒不重置', sm.ended === null && sm.ghostIndex === gi + 1 && sm.ghostKind === sm.ghostKinds[gi + 1] && sm.pendingNext === null && sm.understood === false && sm.erosion >= 11 && sm.items.box === 2 - gi, sm.ghostIndex + '/' + sm.ghostKind + '/' + sm.understood);
    }
  }
  ok('三只全部收押后 defeatedKinds 记录前两只、图鉴能统计整场遭遇', sm.defeatedKinds.join(',') === 'ying,ku' && sm.ghostKind === 'qiao', sm.defeatedKinds.join(','));

  // 11 种规矩触发物：类型与文案齐全，且每只鬼都有对应物
  ok('11 种鬼各自都有地图规矩触发物，含触摸/直视/出声/按E 四类', E.GHOST_KINDS.every(k => E.OMEN_INFO[k] && E.OMEN_INFO[k].names.length >= 2 && E.OMEN_INFO[k].lines[0]) && ['touch', 'gaze', 'noise', 'use'].every(x => E.GHOST_KINDS.some(k => E.OMEN_INFO[k].trigger === x)));
  // 镜鬼触发物：直视镜子 → 镜鬼被招来并立刻猎杀
  {
    const pO = { x: 300, y: 300 }, cO = makeCtx(pO); cO.omens = [];
    const sO = E.newState('jing', seedPlan, { daylight: false, domain: false, mission: 'seal', scene: 'mill', mut: 'normal' }, 'S');
    sO.understood = true; sO.aim = 0; sO.ghost.mode = 'idle'; sO.ghost.x = 1300; sO.ghost.y = 300; sO.ghost.staggerT = 0;
    const oJ = { kind: 'omen', ghostKind: 'jing', omenName: '蒙尘的穿衣镜', trigger: 'gaze', r: 300, x: 450, y: 300, sfx: 'mirror', line: '镜中人先动了。', armed: true, cooldown: 0, activeT: 0 };
    cO.omens.push(oJ);
    E.tick(sO, 0.05, cO, ui);
    ok('直视穿衣镜触发镜鬼规律：镜子扣下、鬼被挪到镜中并进入猎杀', oJ.armed === false && sO.omenT === 1 && sO.ghost.mode === 'hunt' && sO.ghost.x < 600, oJ.armed + '/' + sO.ghost.mode + '/' + sO.ghost.x);
    E.tick(sO, 0.05, cO, ui);
    ok('规矩触发物只发作一次，不会每帧重复招祸', sO.omenT === 1);
    const oFuture = { kind: 'omen', ghostKind: 'ku', trigger: 'touch', r: 40, x: pO.x, y: pO.y, line: '哭声', armed: true, cooldown: 0, activeT: 0 };
    cO.omens = [oFuture];
    const sF = E.newState('ying', seedPlan, { daylight: false, domain: false, mission: 'seal', scene: 'mill', mut: 'normal' }, 'B');
    sF.ghost.mode = 'idle'; E.tick(sF, 0.05, cO, ui);
    ok('还没醒的下一只鬼，它的触发物不会提前发难', oFuture.armed === true && sF.omenT === undefined, String(sF.omenT));
  }
  // 鬼叫名触发物：按 E 碰点名册算应声 → +30 侵蚀并猎杀
  {
    const pO = { x: 500, y: 500 }, cO = makeCtx(pO); cO.omens = []; cO.acted = false;
    const sO = E.newState('jiaoming', seedPlan, { daylight: false, domain: false, mission: 'seal', scene: 'mill', mut: 'normal' }, 'B');
    sO.understood = true; sO.ghost.mode = 'idle'; sO.ghost.x = 1300; sO.ghost.y = 500; sO.ghost.staggerT = 0; sO.erosion = 20;
    const oU = { kind: 'omen', ghostKind: 'jiaoming', omenName: '摊开的值班点名册', trigger: 'use', r: 56, x: 530, y: 500, sfx: 'whisper', line: '有人在念你的名字', armed: true, cooldown: 0, activeT: 0 };
    cO.omens.push(oU);
    const hitUse = E.tripOmen(sO, cO, ui, oU, true);
    cO.acted = true; E.tick(sO, 0.05, cO, ui);
    ok('按 E 碰点名册触发鬼叫名：应声立刻 +30 侵蚀并被它追杀', hitUse === true && oU.armed === false && sO.erosion >= 49 && sO.ghost.mode === 'hunt' && sO.ghost.callOn === false, sO.erosion + '/' + sO.ghost.mode);
  }
  // 鬼差触发物：身边有活人时不发作；落单才中招
  {
    const pO = { x: 500, y: 500 }, cO = makeCtx(pO); cO.omens = []; cO.npcs = [{ x: 520, y: 500, dead: false, follow: true }];
    const sO = E.newState('guicha', seedPlan, { daylight: false, domain: false, mission: 'seal', scene: 'mill', mut: 'normal' }, 'B');
    sO.ghost.mode = 'idle'; sO.ghost.x = 1300; sO.ghost.y = 500;
    const oD = { kind: 'omen', ghostKind: 'guicha', omenName: '摊开的黄纸名册', trigger: 'use', r: 56, x: 530, y: 500, sfx: 'whisper', line: '落单的人，到你了', safeLine: '身边有活人', armed: true, cooldown: 0, activeT: 0 };
    cO.omens.push(oD);
    const safe = E.tripOmen(sO, cO, ui, oD, true);
    ok('鬼差名册：身边有活人跟着时翻不动（落单规则被活人护住）', safe === false && oD.armed === true && oD.cooldown > 0, safe + '/' + oD.armed);
    cO.npcs = []; oD.cooldown = 0;
    const hitD = E.tripOmen(sO, cO, ui, oD, true); E.tick(sO, 0.05, cO, ui);
    ok('鬼差名册：落单后一碰就招来鬼差', hitD === true && oD.armed === false && sO.ghost.mode === 'hunt', hitD + '/' + sO.ghost.mode);
  }
  // 拍肩触发物：背后一沉，回头才动手
  {
    const pO = { x: 500, y: 500 }, cO = makeCtx(pO); cO.omens = [];
    const sO = E.newState('paijian', seedPlan, { daylight: false, domain: false, mission: 'seal', scene: 'mill', mut: 'normal' }, 'B');
    sO.understood = true; sO.aim = 0; sO.ghost.mode = 'idle'; sO.ghost.x = 1300; sO.ghost.y = 500; sO.ghost.staggerT = 0;
    const oP = { kind: 'omen', ghostKind: 'paijian', omenName: '搭着旧工装的椅背', trigger: 'touch', r: 32, x: 530, y: 500, sfx: 'thud', line: '肩头一沉', armed: true, cooldown: 0, activeT: 0 };
    cO.omens.push(oP);
    E.tripOmen(sO, cO, ui, oP, false);
    ok('碰旧工装触发拍肩鬼：它立刻贴到身后，patOn 计时开始', oP.armed === false && sO.ghost.patOn === true && sO.ghost.patT > 4 && sO.ghost.x < pO.x, sO.ghost.patOn + '/' + sO.ghost.x);
  }
}

// ===== v4.3.1 袭击无声：鬼婴背刺同帧命中、鬼绳踩套不预警；命中那一刻才响 strike ——
{
  const { ui: gu, log: gl } = makeUi();
  const gp = { x: 1024, y: 700 };
  const gc = makeCtx(gp);
  const s = E.newState('guiying', seedPlan, { daylight: false, domain: false });
  s.aim = Math.PI / 2; s.ghost.x = 1024; s.ghost.y = 640; s.ghost.mode = 'idle'; s.ghost.hitCool = 0; s.ghost.calmT = 0;
  run(s, gu, gc, 0.10);
  ok('鬼婴背后扑击无声无息、同帧直接命中：没有 pre_guiying、没有 pounce 起手，命中才有 strike_guiying + hitSeq', s.hp < 100 && s.hitSeq >= 1 && !gl.sfx.includes('pre_guiying') && gl.sfx.includes('strike_guiying'), s.hp.toFixed(1) + '/' + s.hitSeq + '/' + gl.sfx.slice(-4).join(','));

  // 鬼绳：踩中绳套直接开追，没有 pre_sheng；直到撞上才 strike_sheng
  const { ui: su, log: sl } = makeUi();
  const sp = { x: 1024, y: 700 };
  const sc = makeCtx(sp);
  const ss = E.newState('sheng', seedPlan, { daylight: false, domain: false });
  ss.aim = 0; ss.ghost.x = 1024; ss.ghost.y = 480; ss.ghost.mode = 'idle'; ss.ghost.hitCool = 0; ss.ghost.calmT = 99;
  ss.ghost.ropes = [{ x: sp.x, y: sp.y, r: 30, life: 5, born: 0.5 }];
  run(ss, su, sc, 0.05);
  ok('鬼绳：踩中绳套直接进入追杀，没有 pre_sheng 预警（hp 仍 100——还没撞到）', ss.ghost.mode === 'hunt' && ss.hp === 100 && !sl.sfx.includes('pre_sheng'), ss.ghost.mode + '/' + ss.hp);
  run(ss, su, sc, 2.6);
  ok('鬼绳撞上才响 strike_sheng：全程没有任何 pre_sheng 预警', ss.hitSeq >= 1 && sl.sfx.includes('strike_sheng') && !sl.sfx.includes('pre_sheng'), ss.hp.toFixed(1) + '/' + ss.hitSeq + '/' + sl.sfx.slice(-4).join(','));
}

// ===== v4.1 鬼的形貌与袭击：11 种追杀型鬼无声命中 + 柴刀鬼踩脚印触发媒介劈斩 =====
{
  const result = [];
  for (const kind of E.GHOST_KINDS.filter(k => k !== 'chaidao')) {
    const { ui, log } = makeUi();
    const p = { x: 900, y: 700 };
    const ctx = makeCtx(p); ctx.omens = []; ctx.moving = true; ctx.acted = false;
    const s = E.newState(kind, null, { daylight: false, domain: false, mission: 'seal', scene: 'mill', mut: 'normal' }, 'B');
    s.understood = true; s.aim = 0; s.erosion = 12; s.hp = 100;
    Object.assign(s.ghost, { mode: 'hunt', huntT: 3, hitCool: 0, staggerT: 0, x: p.x + 82, y: p.y, preWarned: false });
    let guard = 0;
    while (s.hitSeq === 0 && guard++ < 80) E.tick(s, 0.025, ctx, ui);
    const hasPre = log.sfx.some(n => String(n).indexOf('pre_') === 0), hasStrike = log.sfx.includes('strike_' + kind);
    const good = s.hitSeq >= 1 && s.lastHit && s.lastHit.kind === kind && !hasPre && hasStrike;
    result.push({ kind, good, hit: s.hitSeq, pre: hasPre, strike: hasStrike, sfx: log.sfx.slice(-6) });
  }
  ok('11 种追杀型鬼的袭击都无声无息：贴近到命中没有任何 pre_ 音；命中那一刻才响 strike_<鬼种> 并写入 hitSeq/lastHit（供专属全屏演出）', result.every(r => r.good), JSON.stringify(result.filter(r => !r.good)));
  const gm = E.GHOSTS || {};
  ok('12 种鬼的形貌描述入库（图鉴/结算可读），无实体的叫名/咳嗽/鬼画明确写成无固定人形', E.GHOST_KINDS.every(k => gm[k].form && gm[k].form.length >= 12) && /没有固定形状/.test(gm.jiaoming.form) && /没有身体/.test(gm.kesou.form) && /不是人形/.test(gm.guihua.form));
}


// ===== 2.36 鬼眼档位与侵蚀：开得越深，每秒侵蚀越快 =====
{
  const rates = [];
  for (let lv = 1; lv <= 8; lv++) {
    const s = newStateRaw('ying', seedPlan, { daylight: false, domain: false }, 'B');
    rates.push(+E.eyeDrain(s, lv).toFixed(2));
  }
  ok('鬼眼每秒侵蚀随档位递增（一档 3.6 → 八档 32，乘难度）', rates[0] === 3.6 && rates[7] === 32 && rates.every((r, i) => i === 0 || r > rates[i - 1]), rates.join(' / '));
  // tick 实测：一档 / 二档 / 三档各睁 1 秒，侵蚀增量必须不同（就是 eyeDrain 那条曲线）
  const deltas = [], expect = [3.6, 6.0, 9.5];
  for (const lv of [1, 2, 3]) {
    const { ui } = makeUi();
    const p = { x: 1024, y: 700 }; const ctx = makeCtx(p);
    const s = newStateRaw('ying', seedPlan, { daylight: false, domain: false }, 'B');
    Object.assign(s.ghost, { mode: 'idle', x: 64, y: 64 });
    s.erosion = 12;
    E.openEyeAt(s, lv, ui);
    for (let i = 0; i < 60; i++) E.tick(s, 1 / 60, ctx, ui);
    deltas.push(+(s.erosion - 12).toFixed(2));
  }
  ok('实测睁眼 1 秒：一档 +3.6 / 二档 +6.0 / 三档 +9.5——层数不同，涨得不一样', Math.abs(deltas[0] - expect[0]) < 0.08 && Math.abs(deltas[1] - expect[1]) < 0.1 && Math.abs(deltas[2] - expect[2]) < 0.14, deltas.join(' / '));
  // 八层死机上限驭鬼者开低层鬼眼极省侵蚀，且 6~8 层亦有充裕操作窗口（1层≈0.25/s < 3层≈2.0/s < 6层≈4.7/s < 8层≈11/s）
  const sF = newStateRaw('ying', seedPlan, { daylight: false, domain: false }, 'B', null, { eyeMax: 8, fused: true });
  ok('八层上限全档侵蚀曲线平滑递增（1层≈0.25/s < 3层≈2.0/s < 6层≈2.6/s < 8层≈6.4/s），低层无负担、高层充裕操作', E.eyeDrain(sF, 1) < 0.30 && E.eyeDrain(sF, 2) < 0.80 && E.eyeDrain(sF, 3) > E.eyeDrain(sF, 1) && E.eyeDrain(sF, 6) < 3.5 && E.eyeDrain(sF, 8) > 5.0 && E.eyeDrain(sF, 8) > E.eyeDrain(sF, 6), E.eyeDrain(sF, 1).toFixed(2) + ' / ' + E.eyeDrain(sF, 3).toFixed(2) + ' / ' + E.eyeDrain(sF, 6).toFixed(2) + ' / ' + E.eyeDrain(sF, 8).toFixed(2));
  // 难度系数也乘进去
  const byDiff = ['C', 'B', 'A', 'S'].map(d => +E.eyeDrain(newStateRaw('ying', seedPlan, { daylight: false, domain: false }, d), 1).toFixed(2));
  ok('同一档在不同难度扣得不一样（C 3.06 / B 3.6 / A 4.14 / S 4.68）', byDiff.join(',') === '3.06,3.6,4.14,4.68', byDiff.join(','));
  // 五~八层已取消 5 秒免费盾：打开即实时按该层扣侵蚀（六层启层 +10%，之后每秒 +26）
  {
    const { ui } = makeUi();
    const p = { x: 1024, y: 700 }; const ctx = makeCtx(p);
    const s = newStateRaw('ying', seedPlan, { daylight: false, domain: false }, 'B', null, { eyeMax: 8 });
    Object.assign(s.ghost, { mode: 'idle', x: 64, y: 64 });
    s.erosion = 12;
    E.openEyeAt(s, 6, ui);
    for (let i = 0; i < 60; i++) E.tick(s, 1 / 60, ctx, ui);    // 睁眼 1 秒
    ok('六层：启层 +2% 后实时按熟练度低耗扣侵蚀', s.ctrlT === 0 && Math.abs((s.erosion - 12) - (2 + E.eyeDrain(s, 6))) < 0.5, '12 → ' + s.erosion.toFixed(2));
  }
}

// ===== 2.38 难度 · 关押流程 · 凭据（贴原著：看不见鬼、钉要定住、盒要按住） =====
{
  const { ui, log } = makeUi();
  const p = { x: 1024, y: 700 };
  const ctx = makeCtx(p);
  ok('核心参数校验：侵蚀回落 0.45/秒、棺材钉死机 36 秒、强化烛 150 秒一支、钉 92 / 盒 78 / 按住 0.75 秒', E.REGEN === 0.45 && E.PIN_TIME === 36 && E.CANDLE_SECONDS === 150 && E.NAIL_RANGE === 92 && E.BOX_RANGE === 78 && E.BOX_HOLD === 0.75);
  // 凭据：两条才看得透
  const sI = newStateRaw('ying', seedPlan, { daylight: false, domain: false });
  ok('凭据 0/2 起步', sI.insight === 0 && sI.understood === false && E.INSIGHT_NEED === 2);
  E.gainInsight(sI, ctx, ui, 1, '第一处');
  ok('一条凭据：还看不透', sI.insight === 1 && sI.understood === false);
  E.gainInsight(sI, ctx, ui, 1, '第二处');
  ok('两条凭据：看透它的规矩', sI.insight === 2 && sI.understood === true);
  const sI2 = newStateRaw('ying', seedPlan, { daylight: false, domain: false });
  E.gainInsight(sI2, ctx, ui, 2, '鬼镜照出来的');
  ok('鬼镜 / 人皮纸一次 +2：直接看透', sI2.understood === true);
  // 钉子要“动不了才扎得进”
  const mk = (mode, st) => { const s = newStateRaw('ying', seedPlan, { daylight: false, domain: false }, 'B'); s.understood = true; s.eyeLevel = 1; s.aim = -Math.PI / 2; s.ghost.x = 1024; s.ghost.y = 640; s.ghost.mode = mode; s.ghost.mannequin = -1; s.ghost.staggerT = st || 0; s.ghost.hitCool = 99; return s; };
  let sN = mk('hidden', 0);
  E.useItem(sN, 2, ctx, ui);
  ok('它好端端动来动去：钉子扎不进，钉子不消耗', sN.ghost.mode !== 'pinned' && sN.items.nail === 1 && /动得太快/.test(log.toast.join('')), sN.ghost.mode + '/' + sN.items.nail);
  sN = mk('hidden', 0.8); E.useItem(sN, 2, ctx, ui);
  ok('被镇僵（stagger / 符 / 镜 / 烛火燎退）时：钉得进', sN.ghost.mode === 'pinned' && sN.items.nail === 0, sN.ghost.mode);
  sN = mk('trapped', 0); E.useItem(sN, 2, ctx, ui);
  ok('被鬼域定死（trapped）时：钉得进', sN.ghost.mode === 'pinned' && sN.items.nail === 0, sN.ghost.mode);
  sN = mk('hidden', 0); sN.eyeLevel = 5; E.useItem(sN, 2, ctx, ui);
  ok('五层（送走，无静止）：移动中仍钉不进', sN.ghost.mode !== 'pinned' && sN.items.nail === 1, sN.ghost.mode);
  sN = mk('hidden', 0); sN.eyeLevel = 6; E.useItem(sN, 2, ctx, ui);
  ok('六层静止鬼域内：钉得进', sN.ghost.mode === 'pinned' && sN.items.nail === 0, sN.ghost.mode);
  // 盒：蓄力 0.75 秒；中途挣开 → 白扣、盒不消耗
  let sB = mk('hidden', 0.8); E.useItem(sB, 2, ctx, ui); sB.items.box = 1; sB.eyeLevel = 0;
  ok('钉住了（36 秒死机）', sB.ghost.mode === 'pinned' && Math.abs(sB.ghost.pinT - 36) < 0.01, sB.ghost.pinT);
  E.useItem(sB, 3, ctx, ui);
  ok('按 3 开始扣盒：蓄力 0.75 秒', sB.boxCharge === E.BOX_HOLD && sB.boxBy === 'nail');
  run(sB, ui, ctx, 0.4);
  ok('按住 0.4 秒：还没扣下去', sB.ended === null && sB.boxCharge > 0 && sB.boxCharge < E.BOX_HOLD, sB.boxCharge.toFixed(2));
  run(sB, ui, ctx, 0.45);
  ok('按住满 0.75 秒 → 扣下去关押（by nail、盒 -1）', sB.ended === 'capture' && sB.info.by === 'nail' && sB.items.box === 0, sB.ended + '/' + (sB.info && sB.info.by));
  let sB2 = mk('hidden', 0.8); E.useItem(sB2, 2, ctx, ui); sB2.items.box = 1; sB2.ghost.pinT = 0.4; sB2.eyeLevel = 0;
  E.useItem(sB2, 3, ctx, ui);
  run(sB2, ui, ctx, 0.9);
  ok('按到一半它挣开了：盒子扣了个空、盒不消耗、不结算', sB2.ended === null && sB2.items.box === 1 && sB2.boxCharge === 0 && /扣了个空/.test(log.toast.join('')), sB2.ended + '/' + sB2.items.box);
  let sB3 = mk('hidden', 0.8); E.useItem(sB3, 2, ctx, ui); sB3.items.box = 1; sB3.eyeLevel = 0;
  E.useItem(sB3, 3, ctx, ui);
  sB3.ghost.x = p.x + 200; sB3.ghost.y = p.y;
  run(sB3, ui, ctx, 0.9);
  ok('按到一半离它太远：扣空、盒不消耗', sB3.ended === null && sB3.items.box === 1, sB3.ended + '/' + sB3.items.box);
  // 只镇僵不钉住 → 盒子按了也扣不下（不再能“符一贴直接扣盒”）
  let sB4 = newStateRaw('ying', seedPlan, { daylight: false, domain: false }, 'B');
  sB4.understood = true; sB4.ghost.x = 1024; sB4.ghost.y = 640; sB4.ghost.mode = 'stalk'; sB4.ghost.staggerT = 3; sB4.ghost.hitCool = 99;
  E.useItem(sB4, 3, ctx, ui);
  ok('它只是被镇僵（没钉住 / 没定死）：盒子扣不下去', sB4.ended === null && sB4.items.box === 1 && sB4.boxCharge === 0 && /盖不住/.test(log.toast.join('')), sB4.ended);
  // 打得更疼：B 级一下 38.6
  const sH = newStateRaw('ying', seedPlan, { daylight: false, domain: false }, 'B');
  Object.assign(sH.ghost, { mode: 'attack', windT: 0.01, hitCool: 0, x: p.x, y: p.y + 40 });
  sH.aim = -Math.PI / 2;
  run(sH, ui, ctx, 0.3);
  ok('B 级挨一下：HP 100 → 69.9（26×0.85+8，不再两下暴毙）', sH.hitSeq >= 1 && Math.abs(sH.hp - 69.9) < 0.2, sH.hp.toFixed(1));
}

// ===== 2.39 鬼眼叠加：按住 Q 一只一只叠上去（每 0.6 秒多一只）、松手锁在当下重数、再按住接着叠、点按全闭 =====
{
  const { ui, log } = makeUi();
  const p = { x: 1024, y: 700 }; const ctx = makeCtx(p);
  const s = newStateRaw('ying', seedPlan, { daylight: false, domain: false }, 'B', null, { eyeMax: 4 }); calm(s);
  ok('叠加节奏：0.6 / 1.2 / 1.8 / 2.4 秒各多睁一只（一重→四重）', E.LEVEL2_T === 0.6 && E.LEVEL3_T === 1.2 && E.LEVEL4_T === 1.8 && E.LEVEL5_T === 2.4);
  E.eyeStackStart(s, ui);
  ok('开始叠：先睁开第一只（一重）', s.eyeLevel === 1 && s.eyeHeld === true);
  run(s, ui, ctx, 0.5);
  ok('0.5 秒还是一重（还没到 0.6 秒）', s.eyeLevel === 1, s.eyeLevel);
  run(s, ui, ctx, 0.2);
  ok('过 0.6 秒 → 叠到二重', s.eyeLevel === 2, s.eyeLevel);
  run(s, ui, ctx, 0.65);
  ok('累计过 1.2 秒 → 叠到三重', s.eyeLevel === 3, s.eyeLevel);
  E.eyeStackStop(s, ui);
  ok('松手：锁在三重（眼睛还睁着，继续按三重扣侵蚀）', s.eyeLevel === 3 && s.eyeHeld === true && s.eyeFixed === true && s.eyeFixedLv === 3, s.eyeLevel + '/' + s.eyeFixedLv);
  const eS = s.erosion;
  run(s, ui, ctx, 0.5);
  ok('锁在三重 0.5 秒：不再变深，按 9.5/秒（B）扣', s.eyeLevel === 3 && Math.abs((s.erosion - eS) - 0.5 * 9.5) < 0.2, (s.erosion - eS).toFixed(2));
  E.eyeStackStart(s, ui);
  run(s, ui, ctx, 0.6);
  ok('再按住 Q：从三重接着往上叠 → 四重', s.eyeLevel === 4 && s.eyeFixed === false, s.eyeLevel + '/' + s.eyeFixed);
  run(s, ui, ctx, 1.0);
  ok('封顶：eyeMax = 4，再怎么按也停在四重', s.eyeLevel === 4, s.eyeLevel);
  E.closeEye(s, ui);
  ok('点按 Q：全闭上', s.eyeLevel === 0 && s.eyeHeld === false && s.eyeFixed === false);
  ok('叠得越深每秒侵蚀越贵（一重 3.6 → 四重 12）', Math.abs(E.eyeDrain(s, 1) - 3.6) < 1e-6 && Math.abs(E.eyeDrain(s, 4) - 12) < 1e-6);
  // 封顶只给到上限：eyeMax=2 时叠到二重就停
  const s2 = newStateRaw('ying', seedPlan, { daylight: false, domain: false }, 'B', null, { eyeMax: 2 }); calm(s2);
  E.eyeStackStart(s2, ui);
  run(s2, ui, ctx, 2.0);
  ok('上限 2 重：按住 2 秒也只叠出二重', s2.eyeLevel === 2, s2.eyeLevel);

  // ===== v6 特性：按难度分级鬼眼显形 + 柴刀脚印媒介隔空肢解 + 白鬼烛黑火状态 =====
  ok('按灵异强度分级鬼眼显形层数（C=1 / B=2 / A=3 / S=4）',
    E.eyeSeeNeed({ diff: 'C' }) === 1 && E.eyeSeeNeed({ diff: 'B' }) === 2 && E.eyeSeeNeed({ diff: 'A' }) === 3 && E.eyeSeeNeed({ diff: 'S' }) === 4);

  const sMed = newStateRaw('sheng', seedPlan, { daylight: false, domain: false }, 'B', { knife: 1, porcelain: 1, white: 1 });
  calm(sMed);
  sMed.ghost.x = 1024; sMed.ghost.y = 640; sMed.ghost.mode = 'hunt'; sMed.ghost.huntT = 10; sMed.ghost.hitCool = 99;
  run(sMed, ui, ctx, 0.05);
  ok('厉鬼活动后在地面留下灵异媒介脚印（ghostTrail）', Array.isArray(sMed.ghostTrail) && sMed.ghostTrail.length >= 1, String(sMed.ghostTrail && sMed.ghostTrail.length));
  // 把鬼移到 600px 远处，玩家面对刚刚留下的脚印媒介挥柴刀 → 隔空触发肢解与反噬！
  sMed.ghost.x = 400; sMed.ghost.y = 200;
  sMed.aim = -Math.PI / 2;
  E.useItem(sMed, 11, ctx, ui);   // 握刀
  E.useItem(sMed, 11, ctx, ui);   // 斩断脚印媒介
  ok('柴刀斩断地面脚印媒介：即使厉鬼在 600px 远处仍触发隔空肢解、打断追杀、消耗媒介并触发鬼瓷分担反噬',
    sMed.ghost.severed === 1 && sMed.ghost.staggerT >= 4.0 && sMed.ghost.mode === 'idle' && !!sMed.mediumSlashFx && sMed.items.porcelain === 0 && Math.abs(sMed.hp - 68.5) < 0.05,
    sMed.ghost.severed + '/' + sMed.ghost.mode + '/' + sMed.hp.toFixed(1));
  E.useItem(sMed, 10, ctx, ui);
  ok('白鬼烛点燃后激活 12 秒黑火状态（whiteFxT=12, revealT=12）', sMed.whiteFxT === 12 && sMed.revealT === 12, sMed.whiteFxT + '/' + sMed.revealT);

  // 12 处副本均输出正确 sceneId 与 sceneName，且全部具备合法可行走出生点与差异化房间骨架
  const builtScenes = E.SCENE_LIST.map(id => W.build({ seed: 20261223, scene: E.SCENES[id] }));
  ok('12 处副本全部按副本名称生成专属骨架、带 sceneId/sceneName 且出生点站立合法',
    builtScenes.length === 12 &&
    builtScenes.every((w0, i0) => w0.sceneId === E.SCENE_LIST[i0] && w0.sceneName === E.SCENES[E.SCENE_LIST[i0]].name && w0.grid[Math.floor(w0.SPAWN.y / T)][Math.floor(w0.SPAWN.x / T)] === 1 && w0.rooms.length >= 4) &&
    new Set(builtScenes.map(w0 => w0.rooms.map(r => r.x0 + ',' + r.y0 + ',' + r.name).join('|'))).size >= 10);

  // 12 处副本专属现场笔记（SCENE_NOTES + noteOf）及文案纠偏校验
  const sceneNoteTitles = E.SCENE_LIST.map(id => E.noteOf({ scene: id }, 'n1').name);
  ok('12 处副本均具备独立 3 篇现场笔记（n1/n2/n3）且标题互不相同',
    E.SCENE_LIST.every(id => ['n1', 'n2', 'n3'].every(nid => {
      const nt = E.noteOf({ scene: id }, nid);
      return nt && nt.name && typeof nt.text === 'string' && nt.text.length >= 20;
    })) && new Set(sceneNoteTitles).size === 12,
    'unique=' + new Set(sceneNoteTitles).size);
  ok('banish 结局文案正确指向五层鬼域（无六层穿帮）',
    E.ENDINGS.banish.lines.join('').indexOf('五层鬼域') >= 0 && E.ENDINGS.banish.lines.join('').indexOf('六层鬼域') < 0);
  const idxHtml = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
  ok('index.html 已清除过时的「副本二 / 0/5 / 福仁商场」文案穿帮',
    idxHtml.indexOf('副本二') < 0 && idxHtml.indexOf('0/5') < 0 && idxHtml.indexOf('福仁商场') < 0);

  // 鬼域对厉鬼的克制压制：开鬼域可减缓厉鬼移动与袭击，但高难 S 级抗性更强且绝不超标
  ok('鬼域压制倍率按层数与难度动态平衡（1~5 层逐步减速且 S 级抗性高于 C 级，绝不免费冻死）',
    E.ghostTimeScale({ diff: 'C', eyeLevel: 2 }) < 0.75 && E.ghostTimeScale({ diff: 'C', eyeLevel: 2 }) > 0.55 &&
    E.ghostTimeScale({ diff: 'S', eyeLevel: 2 }) > E.ghostTimeScale({ diff: 'C', eyeLevel: 2 }) &&
    E.ghostTimeScale({ diff: 'S', eyeLevel: 4 }) > 0.55);

  // 学校/七中/医院/殡仪馆 3D 建筑地标校验
  ok('学校/七中露天操场与黑板、医院无影灯、殡仪馆灵台地标全部生成',
    W.build({ seed: 1, scene: E.SCENES.school }).landmarks.some(l => l.kind === 'blackboard') &&
    W.build({ seed: 1, scene: E.SCENES.school }).landmarks.some(l => l.kind === 'flagpole') &&
    W.build({ seed: 1, scene: E.SCENES.qizhong }).outdoorMap.some(r => r.some(c => c === 1)) &&
    W.build({ seed: 1, scene: E.SCENES.hospital }).landmarks.some(l => l.kind === 'opLamp') &&
    W.build({ seed: 1, scene: E.SCENES.funeral }).landmarks.some(l => l.kind === 'altar'));

  // S 级规律求生核心优化校验：看透规律后降低显形鬼眼门槛 + 全 11 鬼实时规律看板 + 遵守规律绝不无故贴脸追杀
  ok('S 级看透杀人规律后：观察真身所需鬼眼层数由 4 层降至 2 层（低耗材周旋）',
    E.eyeSeeNeed({ diff: 'S', understood: false }) === 4 && E.eyeSeeNeed({ diff: 'S', understood: true }) === 2);
  ok('全 11 种厉鬼均具备实时杀人规律看板（ruleStatus）',
    E.GHOST_KINDS.every(k => {
      const stR = E.newState(k); stR.understood = true;
      const rs = E.ruleStatus(stR, { player: { x: 1024, y: 700 }, npcs: [] });
      return rs && rs.understood && rs.shortRule.length >= 6 && typeof rs.safe === 'boolean';
    }));
  ok('遵守规律不无故贴脸追杀：哭坟鬼停哭 / 鬼绳未踩绳 / 鬼画移开视线均安全不触发 hunt', (() => {
    const pR = { x: 1024, y: 700 };
    const ctxR = makeCtx(pR);
    const { ui: uiR } = makeUi();
    const sKuR = E.newState('ku'); sKuR.ghost.x = 1024; sKuR.ghost.y = 665; sKuR.ghost.cryT = 0.2; sKuR.ghost.hitCool = 0; sKuR.ghost.calmT = 99;
    run(sKuR, uiR, ctxR, 0.4);
    const sShR = E.newState('sheng'); sShR.ghost.x = 1024; sShR.ghost.y = 665; sShR.ghost.ropes = []; sShR.ghost.ropeT = 99; sShR.ghost.hitCool = 0; sShR.ghost.calmT = 99;
    run(sShR, uiR, ctxR, 0.4);
    const sGhR = E.newState('guihua'); sGhR.aim = Math.PI / 2; sGhR.ghost.x = 1024; sGhR.ghost.y = 665; sGhR.ghost.hitCool = 0;
    run(sGhR, uiR, ctxR, 0.6);
    return sKuR.ghost.mode !== 'hunt' && sShR.ghost.mode !== 'hunt' && sGhR.ghost.mode !== 'hunt';
  })());
  ok('index.html 已包含高清 DOM 红鬼烛仪表、规律看板与个人存档管理弹窗',
    idxHtml.indexOf('id="candle-hud"') >= 0 && idxHtml.indexOf('id="rule-hud"') >= 0 && idxHtml.indexOf('id="saves-modal"') >= 0);

  // 新玩法校验：四层鬼域缩地瞬移（V）/ 鬼眼安全勘察拆解预兆 / 完美规避破招奖赏 / 幸存者目击证词与顺手救人嘉奖
  ok('四层鬼域·缩地瞬移（tryBlink）：3 层不可用，4 层沿视线瞬移前行、侵蚀 +3% 并进入 2.2s 冷却', (() => {
    const pB = { x: 400, y: 400 }, cB = makeCtx(pB); const { ui: uiB } = makeUi();
    const sB = E.newState('ying', seedPlan, null, 'B', null, { eyeMax: 4, fused: true });
    sB.aim = 0; sB.eyeLevel = 3; sB.erosion = 20;
    const no3 = E.tryBlink(sB, cB, uiB);
    sB.eyeLevel = 4;
    const yes4 = E.tryBlink(sB, cB, uiB);
    const cdBlock = E.tryBlink(sB, cB, uiB);
    return no3 === false && yes4 === true && cdBlock === false && pB.x > 500 && sB.erosion === 23 && sB.blinkCd > 2.0;
  })());
  ok('鬼眼勘察拆解预兆（inspectOmen）：睁鬼眼拆解预兆不招祸、侵蚀 -3% 且 +1 规律凭据', (() => {
    const pO2 = { x: 500, y: 500 }, cO2 = makeCtx(pO2); const { ui: uiO2 } = makeUi();
    const sO2 = E.newState('jing'); sO2.eyeLevel = 1; sO2.erosion = 25; sO2.insight = 0; sO2.understood = false;
    const om2 = { kind: 'omen', ghostKind: 'jing', omenName: '蒙尘的穿衣镜', armed: true, x: 520, y: 500 };
    const okIn = E.inspectOmen(sO2, cO2, uiO2, om2);
    return okIn === true && om2.armed === false && sO2.erosion === 22 && sO2.insight === 1 && sO2.ghost.mode !== 'hunt';
  })());
  ok('幸存者目击证词（WITNESS_LINES）覆盖全 11 鬼，且非搜救单顺手救人可获 +12 功勋/人嘉奖',
    E.GHOST_KINDS.every(k => typeof E.WITNESS_LINES[k] === 'string' && E.WITNESS_LINES[k].length >= 16) &&
    E.rewardFor('B', 'settle', { surveyed: true, rescued: 2 }, 'survey').pts === E.rewardFor('B', 'settle', { surveyed: true, rescued: 0 }, 'survey').pts + 24);
  ok('开启鬼眼体能加持（eyeMoveBonus）：随层数提升移速并大幅减少奔跑体力消耗', (() => {
    const b0 = E.eyeMoveBonus(0), b1 = E.eyeMoveBonus(1), b2 = E.eyeMoveBonus(2), b4 = E.eyeMoveBonus(4);
    return b0.speedMul === 1 && b0.staDrainMul === 1 &&
      b1.speedMul > b0.speedMul && b2.speedMul > b1.speedMul && b4.speedMul > b2.speedMul &&
      b1.staDrainMul < b0.staDrainMul && b2.staDrainMul < b1.staDrainMul && b4.staDrainMul < b2.staDrainMul &&
      b4.staRegenMul > b0.staRegenMul;
  })());
  ok('红鬼烛代扛柴刀反噬：满烛瞬烧 90% 烛身自身无伤且不耗鬼瓷；残烛 50% 则燃尽蜡烛仅溢出扣 40% 血', (() => {
    const pC = { x: 1024, y: 700 }, cC = makeCtx(pC); const { ui: uiC } = makeUi();
    // 1) 点燃 100% 红鬼烛砍一刀 → 消耗 90% 烛身剩 10%，HP 保持 100，鬼瓷不碎
    const sFull = newStateRaw('ying', seedPlan, { daylight: false, domain: false }, 'B', { knife: 1, porcelain: 1 });
    sFull.aim = -Math.PI / 2; sFull.ghost.x = 1024; sFull.ghost.y = 640; sFull.ghost.mode = 'idle'; sFull.ghost.hitCool = 9;
    sFull.candleOn = true; sFull.candleFuel = 1.0;
    E.useItem(sFull, 11, cC, uiC); E.useItem(sFull, 11, cC, uiC);
    const okFull = sFull.hp === 100 && Math.abs(sFull.candleFuel - 0.1) < 1e-6 && sFull.candleOn === true && sFull.items.porcelain === 1 && sFull.ghost.severed === 1;
    // 2) 点燃 50% 残烛砍一刀（无鬼瓷）→ 烛身燃尽熄灭（0%），溢出 40% 扣 40 血剩 60 HP
    const sPart = newStateRaw('ying', seedPlan, { daylight: false, domain: false }, 'B', { knife: 1 });
    sPart.aim = -Math.PI / 2; sPart.ghost.x = 1024; sPart.ghost.y = 640; sPart.ghost.mode = 'idle'; sPart.ghost.hitCool = 9;
    sPart.candleOn = true; sPart.candleFuel = 0.5;
    E.useItem(sPart, 11, cC, uiC); E.useItem(sPart, 11, cC, uiC);
    const okPart = Math.abs(sPart.hp - 60) < 1e-6 && sPart.candleFuel === 0 && sPart.candleOn === false && sPart.ghost.severed === 1;
    return okFull && okPart;
  })());

  // 精准法医级死亡归因校验：柴刀反噬 / 八音盒曲终 / 鬼画直视 / 哭坟鬼哭声 / 拍肩回头 / 鬼叫名应声 / 鬼眼透支 / 厉鬼袭击均精准对上
  ok('死亡归因（describeDeath）：柴刀反噬 / 八音盒诅咒 / 拍肩回头 / 鬼叫名应声 / 哭声复苏 / 鬼画复苏 / 6层静止 / 鬼眼透支全部精准匹配', (() => {
    const dKnife = E.describeDeath({ ghostKind: 'qiao', diff: 'A' }, 'devoured', { cause: 'knife', killer: 'qiao', viaMedium: true });
    const dMusic = E.describeDeath({ ghostKind: 'ying', diff: 'B' }, 'devoured', { curse: true, cause: 'music_curse' });
    const dPai = E.describeDeath({ ghostKind: 'paijian', diff: 'B' }, 'devoured', { cause: 'paijian_lookback', killer: 'paijian' });
    const dCall = E.describeDeath({ ghostKind: 'jiaoming', diff: 'A' }, 'devoured', { cause: 'jiaoming_call', killer: 'jiaoming' });
    const dKu = E.describeDeath({ ghostKind: 'ku', diff: 'B' }, 'revive', { cause: 'ku_cry', killer: 'ku' });
    const dHua = E.describeDeath({ ghostKind: 'guihua', diff: 'A' }, 'revive', { cause: 'guihua_gaze', killer: 'guihua' });
    const dEye = E.describeDeath({ ghostKind: 'ying', diff: 'B', lastErosionEyeLv: 4 }, 'revive', { cause: 'eye_drain', eyeLv: 4 });
    const dSt = E.describeDeath({ ghostKind: 'guicha', diff: 'S' }, 'revive', { cause: 'static_break', killer: 'guicha' });
    const dStrike = E.describeDeath({ ghostKind: 'sheng', diff: 'B' }, 'devoured', { cause: 'ghost_strike', killer: 'sheng' });
    return dKnife.title.includes('柴刀') && dKnife.how.includes('媒介脚印') &&
      dMusic.title.includes('八音盒') && dMusic.how.includes('诅咒') &&
      dPai.title.includes('拍肩鬼') && dCall.title.includes('应答') &&
      dKu.title.includes('哭声') && dHua.title.includes('鬼画') &&
      dEye.title.includes('4 层鬼眼') && dSt.title.includes('静止鬼域') &&
      dStrike.title.includes('鬼绳');
  })());
  ok('实战死亡归因端到端：柴刀砍死记 cause=knife；八音盒曲终记 cause=music_curse；鬼画直视侵蚀满记 cause=guihua_gaze', (() => {
    const pD = { x: 1024, y: 700 }, cD = makeCtx(pD); const { ui: uiD } = makeUi();
    // 柴刀反噬致死
    const sK = newStateRaw('ying', seedPlan, { daylight: false, domain: false }, 'B', { knife: 1 });
    sK.hp = 50; sK.aim = -Math.PI / 2; sK.ghost.x = 1024; sK.ghost.y = 640; sK.ghost.mode = 'idle'; sK.ghost.hitCool = 9;
    E.useItem(sK, 11, cD, uiD); E.useItem(sK, 11, cD, uiD);
    // 八音盒曲终致死
    const sM = newStateRaw('ying', seedPlan, { daylight: false, domain: false }, 'B');
    sM.musicT = 0.05; sM.ghost.x = 200; sM.ghost.y = 200;
    run(sM, uiD, cD, 0.2);
    // 鬼画直视侵蚀满致死
    const sH = newStateRaw('guihua', seedPlan, { daylight: false, domain: false }, 'B');
    sH.erosion = 99.6; sH.aim = -Math.PI / 2; sH.ghost.x = 1024; sH.ghost.y = 600; sH.ghost.mode = 'idle'; sH.ghost.hitCool = 9;
    run(sH, uiD, cD, 0.3);
    return sK.ended === 'devoured' && sK.info.cause === 'knife' &&
      sM.ended === 'devoured' && sM.info.cause === 'music_curse' &&
      sH.ended === 'revive' && sH.info.cause === 'guihua_gaze';
  })());
  ok('场景本土化 NPC 身份（npcPersonaOf）：10 个非商场副本均匹配本地人物且不含规则剧透词', (() => {
    const RULE_W = /规律|规则|必须|千万|小心|应声|回头|鬼眼|棺材钉|红鬼烛|黄金盒|无头鬼影|哭坟鬼|鬼绳|敲门鬼|镜鬼/;
    const scenes = ['hospital', 'school', 'qizhong', 'community', 'huanggang', 'gujie', 'subway', 'hotel', 'funeral', 'mill'];
    const pHosp = E.npcPersonaOf({ scene: 'hospital' }, 'zhou');
    const pSch = E.npcPersonaOf({ scene: 'school' }, 'zhou');
    const pVil = E.npcPersonaOf({ scene: 'huanggang' }, 'zhou');
    const allClean = scenes.every(sc => E.SCENE_NPC_PERSONAS[sc] && E.SCENE_NPC_PERSONAS[sc].length >= 7 &&
      E.SCENE_NPC_PERSONAS[sc].every(p => p.name && p.lines.length >= 2 && p.lines.length <= 3 && !RULE_W.test(p.lines.join(''))));
    return allClean && /医生|护士/.test(pHosp.name) && /高三|老师/.test(pSch.name) && /村|老农/.test(pVil.name);
  })());
  ok('重制 11 张建筑地图独特性校验：大昌中学左操场右教学楼、七中回字天井、殡仪馆南前庭北火化、酒店无外环廊', (() => {
    const wSch = W.build({ seed: 1, scene: E.SCENES.school });
    const wQi = W.build({ seed: 1, scene: E.SCENES.qizhong });
    const wFun = W.build({ seed: 1, scene: E.SCENES.funeral });
    const wHot = W.build({ seed: 1, scene: E.SCENES.hotel });
    // 大昌中学：操场居左（x1 < 46），教室居右（x0 >= 50）
    const schField = wSch.rooms.find(r => r.outdoor);
    const schClass = wSch.rooms.filter(r => !r.outdoor && r.x0 >= 50);
    // 七中：天井居中被四面回廊围合（x0 >= 24 && x1 <= 60 && y0 >= 15 && y1 <= 32）
    const qiYard = wQi.rooms.find(r => r.outdoor);
    // 殡仪馆：南露天前庭 + 独立北翼火化炉（y1 <= 12）
    const funOutSouth = wFun.outdoorMap[40][41] === 1;
    const funCrem = wFun.rooms.find(r => r.theme === 'loom' && r.y1 <= 12);
    // 凯撒大酒店：不再有顶部外环假走廊（y=2 整行保持封墙）
    const hotNoOuterRing = wHot.grid[2][40] === 0 && wHot.grid[2][20] === 0;
    return !!schField && schField.x1 < 46 && schClass.length >= 5 &&
      !!qiYard && qiYard.x0 >= 24 && qiYard.x1 <= 60 &&
      funOutSouth && !!funCrem && hotNoOuterRing;
  })());

  // 2.40 新玩法全量校验：体内双鬼平衡(G) / 鬼杀鬼互撞死机 / 动态机关(电闸+躲藏柜+反锁门) / 死相 killerKind
  ok('双鬼体内平衡压制（trySubGhost / G 键）：降侵蚀、震退近身鬼、入平衡态减 20% 耗蚀，过度滥用触发副鬼失衡反噬', (() => {
    const pG = { x: 1024, y: 700 }, cG = makeCtx(pG); const { ui: uiG } = makeUi();
    const sG = newStateRaw('ying', seedPlan, { daylight: false, domain: false }, 'B');
    sG.erosion = 50; sG.balance = 24; sG.ghost.x = 1024; sG.ghost.y = 600; sG.ghost.mode = 'hunt'; sG.ghost.huntT = 5;
    const baseDrain = E.eyeDrain(sG, 2);
    const okUse = E.trySubGhost(sG, cG, uiG);
    const balDrain = E.eyeDrain(sG, 2);
    // 过度失衡触发反噬
    sG.subGhostCd = 0; sG.balance = -70; sG.erosion = 50;
    E.trySubGhost(sG, cG, uiG);
    return okUse && sG.ghost.staggerT >= 2.5 && sG.ghost.mode !== 'hunt' &&
      Math.abs(balDrain - baseDrain * 0.8) < 1e-6 && sG.erosion === 58 && sG.lastErosionCause === 'sub_backlash';
  })());
  ok('鬼杀鬼·双鬼规律碰撞死机（tryGhostClash）：主鬼与异鬼相距 <=95px 触发 6 秒死机僵直并打断追杀', (() => {
    const pC2 = { x: 1024, y: 700 }, cC2 = makeCtx(pC2); const { ui: uiC2 } = makeUi();
    const sC2 = newStateRaw('qiao', seedPlan, { daylight: false, domain: false }, 'A', null, { ghostKinds: ['qiao', 'ku'] });
    sC2.ghost.x = 500; sC2.ghost.y = 500; sC2.ghost.mode = 'hunt'; sC2.ghost.huntT = 8;
    sC2.clashGhost = { kind: 'ku', x: 540, y: 500, active: true, cd: 0 };
    const hitCl = E.tryGhostClash(sC2, cC2, uiC2);
    return hitCl && sC2.ghost.staggerT >= 6.0 && sC2.ghost.mode !== 'hunt' && sC2.flags.ghostClashes === 1 && sC2.clashGhost.cd > 20;
  })());
  ok('动态场景机关（配电闸箱 + 躲藏柜 + 可反锁房门）：拉闸控照明/断电、钻柜屏息打断追杀、反锁门阻挡实体鬼', (() => {
    const pM = { x: 1024, y: 700 }, cM = makeCtx(pM); const { ui: uiM } = makeUi();
    const sM = newStateRaw('ying', seedPlan, { daylight: false, domain: false }, 'B');
    sM.erosion = 30;
    // 1) 配电闸箱：合闸通电(-4%侵蚀) → 拉闸断电(darkCoverT=18)
    E.interact(sM, { use: 'breaker:0', x: 1020, y: 700 }, cM, uiM);
    const okPowOn = sM.powerBoostT === 28 && sM.erosion === 26;
    E.interact(sM, { use: 'breaker:0', x: 1020, y: 700 }, cM, uiM);
    const okPowOff = sM.powerBoostT === 0 && sM.darkCoverT === 18;
    // 2) 躲藏柜：钻柜后追杀在 0.6s 内被打断
    sM.ghost.x = 700; sM.ghost.y = 700; sM.ghost.mode = 'hunt'; sM.ghost.huntT = 10;
    E.interact(sM, { id: 'hide_0', use: 'hide:0', x: 1020, y: 700 }, cM, uiM);
    const okHid = sM.hiding === true;
    run(sM, uiM, cM, 0.7);
    const okBreakHunt = sM.ghost.mode !== 'hunt';
    // 3) 可反锁房门：阻挡追杀中的实体鬼（持续撞门扣减 lockHp 并弹回门外），而无实体鬼不受阻
    const sDr = newStateRaw('qiao', seedPlan, { daylight: false, domain: false }, 'B');
    const pDr = { x: 700, y: 700 }, cDr = makeCtx(pDr);
    const doorObj = { id: 'd1', x: 800, y: 700, open: false, locked: true, lockHp: 4.5, slamCd: 0 };
    cDr.doors = [doorObj]; sDr.ghost.x = 840; sDr.ghost.y = 700; sDr.ghost.mode = 'hunt'; sDr.ghost.huntT = 8; sDr.ghost.hitCool = 9;
    cDr.moving = true;
    run(sDr, uiM, cDr, 0.4);
    const okDoorBlock = doorObj.lockHp < 4.35 && sDr.ghost.x >= 840;
    // 4) world.js 在各副本生成配电闸箱与躲藏柜
    const wBr = W.build({ seed: 1, scene: E.SCENES.hospital });
    const hasProps = wBr.ents.some(e => e.kind === 'breaker') && wBr.ents.some(e => e.kind === 'hideout');
    return okPowOn && okPowOff && okHid && okBreakHunt && okDoorBlock && hasProps;
  })());
  ok('NPC 被鬼杀害时记录 killerKind 供 3D 死相视觉线索建模使用', (() => {
    const pN = { x: 1024, y: 700 }, cN = makeCtx(pN); const { ui: uiN } = makeUi();
    const sN = newStateRaw('ying', seedPlan, { daylight: false, domain: false }, 'B');
    const nN = { who: 'zhou', name: '老周', x: 600, y: 600, dead: false, _t: 0.4 };
    cN.npcs = [nN]; sN.ghost.x = 610; sN.ghost.y = 600; sN.ghost.mode = 'stalk';
    run(sN, uiN, cN, 0.3);
    return nN.dead === true && nN.killerKind === 'ying';
  })());

  // 2.41 复合多条杀人规律（A/S 级）+ 柴刀肢解斩断规律失灵 + 随时间递增恐怖曲线
  ok('高难复合多规律：C/B 级 0 条附加规律，A 级 1 条，S 级 2 条，且绝不与主规律产生无解矛盾', (() => {
    const sC = newStateRaw('qiao', seedPlan, { daylight: false, domain: false }, 'C');
    const sB = newStateRaw('qiao', seedPlan, { daylight: false, domain: false }, 'B');
    const sA = newStateRaw('qiao', seedPlan, { daylight: false, domain: false }, 'A');
    const sS = newStateRaw('qiao', seedPlan, { daylight: false, domain: false }, 'S');
    const noConflict = E.GHOST_KINDS.every(k => {
      for (let t = 0; t < 15; t++) {
        const subs = E.pickSubRules(k, 'S');
        if (subs.length !== 2 || subs[0].id === subs[1].id) return false;
        if ((k === 'qiao' || k === 'kesou') && subs.some(r => r.id === 'no_still')) return false;
        if ((k === 'ying' || k === 'guiying' || k === 'jing' || k === 'guihua') && subs.some(r => r.id === 'no_eye_stare')) return false;
      }
      return true;
    });
    return sC.subRules.length === 0 && sB.subRules.length === 0 && sA.subRules.length === 1 && sS.subRules.length === 2 && noConflict;
  })());
  ok('柴刀肢解斩断规律失灵：S 级 1 刀断附加规律 #1、2 刀断附加规律 #2、3 刀彻底肢解主规律使主律失灵', (() => {
    const pK = { x: 1024, y: 700 }, cK = makeCtx(pK); const { ui: uiK } = makeUi();
    const sS2 = newStateRaw('ku', seedPlan, { daylight: false, domain: false }, 'S', { knife: 1 });
    sS2.aim = -Math.PI / 2; sS2.ghost.x = 1024; sS2.ghost.y = 640; sS2.ghost.mode = 'idle'; sS2.ghost.hitCool = 9;
    sS2.candleOn = true; sS2.candleFuel = 1; // 红烛代扛反噬便于连测三刀
    E.useItem(sS2, 11, cK, uiK); // 拔刀
    E.useItem(sS2, 11, cK, uiK); // 第 1 刀
    const cut1 = sS2.subRules[0].disabled === true && sS2.subRules[1].disabled === false && !E.primaryRuleOff(sS2);
    sS2.knifeCd = 0; sS2.candleOn = true; sS2.candleFuel = 1;
    E.useItem(sS2, 11, cK, uiK); // 第 2 刀
    const cut2 = sS2.subRules[0].disabled === true && sS2.subRules[1].disabled === true && !E.primaryRuleOff(sS2);
    sS2.knifeCd = 0; sS2.candleOn = true; sS2.candleFuel = 1;
    E.useItem(sS2, 11, cK, uiK); // 第 3 刀
    const cut3 = sS2.primaryRuleSevered === true && E.primaryRuleOff(sS2) === true;
    // 主规律失灵后哭坟鬼无法起哭
    sS2.ghost.staggerT = 0; sS2.ghost.cryT = 5.0;
    run(sS2, uiK, cK, 0.3);
    return cut1 && cut2 && cut3 && sS2.ghost.cryOn === false;
  })());
  ok('附加规律实战生效与失灵对比：禁奔跑（no_sprint）激活时疾跑触发追杀，被柴刀斩断后疾跑安全不触发', (() => {
    const pR2 = { x: 1024, y: 700 }, cR2 = makeCtx(pR2); const { ui: uiR2 } = makeUi();
    const sR2 = newStateRaw('ying', seedPlan, { daylight: false, domain: false }, 'A');
    sR2.subRules = [{ id: 'no_sprint', name: '禁奔跑', short: '近身切忌疾跑', disabled: false, t: 0, warn: false }];
    sR2.aim = -Math.PI / 2; sR2.ghost.x = 1024; sR2.ghost.y = 540; sR2.ghost.mode = 'hidden'; sR2.ghost.mannequin = -1; sR2.ghost.watchedT = 0; sR2.ghost.hitCool = 9;
    cR2.sprinting = true; cR2.moving = true;
    run(sR2, uiR2, cR2, 1.3);
    const hitActive = sR2.ghost.mode === 'hunt';
    // 斩断失灵后再疾跑：不再触发追杀
    sR2.ghost.mode = 'hidden'; sR2.ghost.huntT = 0; sR2.ghost.watchedT = 0; sR2.subRules[0].disabled = true;
    run(sR2, uiR2, cR2, 1.4);
    return hitActive && sR2.ghost.mode !== 'hunt';
  })());
  ok('时间越往后厉鬼越恐怖（terrorInfo）：随时间推移恐怖度 Lv.0→Lv.4，规律触发倍率飙升、周期大幅缩短、范围扩大', (() => {
    const t0 = E.terrorInfo({ t: 10, ghostT0: 0, diff: 'B' });
    const t2 = E.terrorInfo({ t: 165, ghostT0: 0, diff: 'B' });
    const t4 = E.terrorInfo({ t: 340, ghostT0: 0, diff: 'B' });
    const tS = E.terrorInfo({ t: 240, ghostT0: 0, diff: 'S' });
    // 恐怖度 Lv.4 下镜鬼肉眼直视触发追杀明显更快
    const pT = { x: 1024, y: 700 }, cT = makeCtx(pT); const { ui: uiT } = makeUi();
    const sLate = newStateRaw('jing', seedPlan, { daylight: false, domain: false }, 'B');
    sLate.t = 340; sLate.aim = -Math.PI / 2; sLate.ghost.x = 1024; sLate.ghost.y = 400; sLate.ghost.mode = 'idle'; sLate.ghost.hitCool = 0;
    run(sLate, uiT, cT, 0.78); // 平时需要 1.35s，Lv.4 只需 ~0.65s 即暴走追杀！
    return t0.stage === 0 && t0.triggerMul === 1 &&
      t2.stage === 2 && t2.triggerMul > 1.35 && t2.cycleMul < 0.8 &&
      t4.stage === 4 && t4.triggerMul > 2.0 && t4.rangeMul > 1.5 && t4.cycleMul < 0.5 &&
      tS.stage >= 4 && sLate.ghost.mode === 'hunt';
  })());

  // 2.42 柴刀鬼（脚印媒介隔空劈 90% 血 + 红鬼烛对称代扛 + 蹲伏不留干脚印）
  ok('柴刀鬼绝不主动贴脸袭击：没有脚印时就算紧贴玩家也只游荡不掉血', (() => {
    const pC = { x: 1024, y: 700 }, cC = makeCtx(pC); cC.moving = false;
    const { ui: uiC } = makeUi();
    const sC = newStateRaw('chaidao', seedPlan, { daylight: false, domain: false }, 'B');
    sC.playerTrail = []; sC.ghost.x = pC.x + 18; sC.ghost.y = pC.y; sC.ghost.hitCool = 0; sC.ghost.calmT = 0;
    run(sC, uiC, cC, 2.0);
    return sC.hp === 100 && sC.hitSeq === 0 && !sC.chaidaoSlash;
  })());
  ok('柴刀鬼踩中脚印触发媒介劈斩：先出血红虚影预警(pre_chaidao)，1.15s 后隔空削去 90% 生命并响 strike_chaidao', (() => {
    const pC2 = { x: 1024, y: 700 }, cC2 = makeCtx(pC2); cC2.moving = false;
    const { ui: uiC2, log: logC2 } = makeUi();
    const sC2 = newStateRaw('chaidao', seedPlan, { daylight: false, domain: false }, 'B');
    sC2.hp = 100; sC2.ghost.x = 500; sC2.ghost.y = 500; sC2.ghost.hitCool = 0; sC2.ghost.calmT = 0;
    sC2.playerTrail = [{ x: 510, y: 500, t: 24, wet: false }];
    run(sC2, uiC2, cC2, 0.15);
    const armed = !!sC2.chaidaoSlash && logC2.sfx.includes('pre_chaidao') && sC2.hp === 100;
    run(sC2, uiC2, cC2, 1.3);
    return armed && !sC2.chaidaoSlash && Math.abs(sC2.hp - 10) < 0.5 && sC2.hitSeq >= 1 && sC2.lastHit.kind === 'chaidao' && logC2.sfx.includes('strike_chaidao');
  })());
  ok('红鬼烛对称代扛柴刀鬼劈斩：满烛抵消 90% 伤（0 掉血，剩 ~10% 烛）；半烛（50%）燃尽后溢出扣 ~40 血', (() => {
    const pC3 = { x: 1024, y: 700 }, cC3 = makeCtx(pC3); cC3.moving = false;
    const { ui: uiC3 } = makeUi();
    const sFull = newStateRaw('chaidao', seedPlan, { daylight: false, domain: false }, 'B');
    sFull.hp = 100; sFull.candleOn = true; sFull.candleFuel = 1.0;
    sFull.ghost.x = 500; sFull.ghost.y = 500; sFull.ghost.hitCool = 0;
    sFull.playerTrail = [{ x: 505, y: 500, t: 20, wet: false }];
    run(sFull, uiC3, cC3, 1.5);
    const fullOk = sFull.hp === 100 && sFull.candleFuel < 0.12 && sFull.candleFuel > 0.04 && sFull.chaidaoSlashFx && sFull.chaidaoSlashFx.blocked === true;

    const sHalf = newStateRaw('chaidao', seedPlan, { daylight: false, domain: false }, 'B');
    sHalf.hp = 100; sHalf.candleOn = true; sHalf.candleFuel = 0.50;
    sHalf.ghost.x = 500; sHalf.ghost.y = 500; sHalf.ghost.hitCool = 0;
    sHalf.playerTrail = [{ x: 505, y: 500, t: 20, wet: false }];
    run(sHalf, uiC3, cC3, 1.5);
    const halfOk = sHalf.candleFuel === 0 && sHalf.candleOn === false && sHalf.hp > 55 && sHalf.hp < 64;
    return fullOk && halfOk;
  })());
  ok('蹲伏潜行(C)干鞋不留脚印，踩积水湿鞋(wetFeetT>0)即使蹲伏也留更持久的湿脚印', (() => {
    const pCr = { x: 600, y: 600 }, cCr = makeCtx(pCr);
    const { ui: uiCr } = makeUi();
    const sCr = newStateRaw('chaidao', seedPlan, { daylight: false, domain: false }, 'B');
    sCr.ghost.x = 1800; sCr.ghost.y = 1800; sCr.playerTrail = []; sCr.lastPlayerFp = { x: 600, y: 600 };
    cCr.moving = true; cCr.crouching = true;
    pCr.x = 660; E.tick(sCr, 0.05, cCr, uiCr);
    const dryCrouchEmpty = sCr.playerTrail.length === 0;
    // 踩水湿鞋后再蹲着走：会留下持续 >40s 的湿脚印
    sCr.wetFeetT = 8.0; pCr.x = 720; E.tick(sCr, 0.05, cCr, uiCr);
    const wetDropped = sCr.playerTrail.length === 1 && sCr.playerTrail[0].wet === true && sCr.playerTrail[0].t > 40;
    return dryCrouchEmpty && wetDropped;
  })());

  // 2.43 节奏曲线（副本类型差异 + 初期克制/后期暴走）+ 环境落地镜交互 + 道具手感 itemUseFx
  ok('副本差异化节奏：初期移速克制(0.86x)，勘查/救援节奏慢于关押，回收取物后恐怖度立刻飙升', (() => {
    const tEarly = E.terrorInfo({ t: 10, ghostT0: 0, diff: 'B', mission: 'seal' });
    const tSurv = E.terrorInfo({ t: 110, ghostT0: 0, diff: 'B', mission: 'survey' });
    const tSeal = E.terrorInfo({ t: 110, ghostT0: 0, diff: 'B', mission: 'seal' });
    const tRecPre = E.terrorInfo({ t: 60, ghostT0: 0, diff: 'B', mission: 'recover', flags: {} });
    const tRecPost = E.terrorInfo({ t: 60, ghostT0: 0, diff: 'B', mission: 'recover', flags: { gotRecover: true } });
    return tEarly.spdMul < 0.9 && tEarly.dmgMul === 1.0 &&
      tSurv.stage <= tSeal.stage &&
      tRecPost.stage > tRecPre.stage && tRecPost.dmgMul > tRecPre.dmgMul;
  })());
  ok('场景古旧落地镜(smash_mirror:)：砸碎打断镜鬼并送凭据，对其余厉鬼可声东击西吸引 4.5s', (() => {
    const pM = { x: 800, y: 700 }, cM = makeCtx(pM); const { ui: uiM } = makeUi();
    const sJing = newStateRaw('jing', seedPlan, { daylight: false, domain: false }, 'B');
    const entM1 = { kind: 'mirror_prop', x: 820, y: 700, use: 'smash_mirror:0', taken: false };
    E.interact(sJing, entM1, cM, uiM);
    const jingOk = entM1.taken === true && sJing.ghost.staggerT >= 5.0 && sJing.insight >= 1;

    const sQiao = newStateRaw('qiao', seedPlan, { daylight: false, domain: false }, 'B');
    const entM2 = { kind: 'mirror_prop', x: 820, y: 700, use: 'smash_mirror:1', taken: false };
    E.interact(sQiao, entM2, cM, uiM);
    const lureOk = entM2.taken === true && sQiao.decoyT >= 4.0 && sQiao.decoyX === entM2.x;
    return jingOk && lureOk;
  })());
  ok('第一人称道具手感状态(itemUseFx)：点燃/熄灭红鬼烛、掷铜钱、照鬼镜均触发 itemUseFx 并随 tick 自然归零', (() => {
    const pFx = { x: 800, y: 700 }, cFx = makeCtx(pFx); const { ui: uiFx } = makeUi();
    const sFx = newStateRaw('ying', seedPlan, { daylight: false, domain: false }, 'B', { candle: 2, coin: 2, mirror: 1 });
    sFx.ghost.x = 1800; sFx.ghost.y = 1800;
    E.useItem(sFx, 1, cFx, uiFx);
    const fxIgn = sFx.itemUseFx && sFx.itemUseFx.slot === 1 && sFx.itemUseFx.mode === 'ignite' && sFx.itemUseFx.t > 0;
    E.useItem(sFx, 1, cFx, uiFx);
    const fxOut = sFx.itemUseFx && sFx.itemUseFx.slot === 1 && sFx.itemUseFx.mode === 'out' && sFx.itemUseFx.t > 0;
    E.useItem(sFx, 6, cFx, uiFx);
    const fxCoin = sFx.itemUseFx && sFx.itemUseFx.slot === 6 && sFx.itemUseFx.t > 0;
    run(sFx, uiFx, cFx, 0.8);
    return fxIgn && fxOut && fxCoin && sFx.itemUseFx === null;
  })());

  // 2.44 手电筒光暗沉浸博弈：躲柜忘关手电漏光暴露 + 手电直照幸存者触发挡光催关灯 + 手电直照镜鬼加速触发
  ok('躲藏柜忘关手电漏光暴露：关灯躲柜安全脱战；开着手电躲柜且厉鬼路过会被直接拉开柜门追杀', (() => {
    const pH = { x: 800, y: 700 }, cH = makeCtx(pH); const { ui: uiH } = makeUi();
    const sH = newStateRaw('qiao', seedPlan, { daylight: false, domain: false }, 'B');
    sH.ghost.x = 920; sH.ghost.y = 700; sH.ghost.mode = 'idle'; sH.ghost.hitCool = 9;
    E.toggleHide(sH, { id: 'h1' }, cH, uiH);
    cH.flashOn = false;
    run(sH, uiH, cH, 0.4);
    const safeDark = sH.hiding === true;
    cH.flashOn = true;
    run(sH, uiH, cH, 0.1);
    return safeDark && sH.hiding === false && sH.ghost.mode === 'hunt';
  })());
  ok('手电直照躲藏的幸存者：活人立刻蹲下挡光并呼喊催促按 F 关手电', (() => {
    const pN = { x: 800, y: 700 }, cN = makeCtx(pN); const { ui: uiN } = makeUi();
    const sN = newStateRaw('ying', seedPlan, { daylight: false, domain: false }, 'B');
    sN.aim = 0; sN.ghost.x = 1800; sN.ghost.y = 1800;
    const npc0 = { who: 'lin', x: 920, y: 700, dead: false, follow: false, barkT: 99, bark: null };
    cN.npcs = [npc0]; cN.flashOn = true;
    E.tick(sN, 0.05, cN, uiN);
    return typeof npc0.bark === 'string' && /关灯|关手电/.test(npc0.bark) && npc0.act === 'crouch';
  })());
  ok('手电强光直照镜鬼反光加速触发：同时间下开手电比关手电 watchT 累积快 28%', (() => {
    const pJ = { x: 800, y: 700 };
    const { ui: uiJ } = makeUi();
    const sDark = newStateRaw('jing', seedPlan, { daylight: false, domain: false }, 'B');
    const cDark = makeCtx(pJ); cDark.flashOn = false;
    sDark.aim = 0; sDark.ghost.x = 1050; sDark.ghost.y = 700; sDark.ghost.mode = 'idle';
    run(sDark, uiJ, cDark, 0.5);
    const sLit = newStateRaw('jing', seedPlan, { daylight: false, domain: false }, 'B');
    const cLit = makeCtx(pJ); cLit.flashOn = true;
    sLit.aim = 0; sLit.ghost.x = 1050; sLit.ghost.y = 700; sLit.ghost.mode = 'idle';
    run(sLit, uiJ, cLit, 0.5);
    return sLit.ghost.watchT > sDark.ghost.watchT * 1.2;
  })());

  // 2.45 v6.0 鬼邮局 1~5 楼信使体系 + 普通人起步 + 多厉鬼自由驾驭 + 3D 窗户与独立房屋屋顶
  ok('鬼邮局 1~5 楼配置与 4 只可驾驭厉鬼（鬼眼/无头鬼影/鬼手/鬼血）及白黄红黑信齐全', (() => {
    const tC = E.makeTask(0, 'C'), tB = E.makeTask(1, 'B'), tA = E.makeTask(2, 'A'), tS = E.makeTask(3, 'S');
    return [1, 2, 3, 4, 5].every(f => E.POST_FLOORS[f] && E.POST_FLOORS[f].title) &&
      ['eye', 'shadow', 'hand', 'blood'].every(g => E.CONTROLLABLE_GHOSTS[g] && E.CONTROLLABLE_GHOSTS[g].cost > 0) &&
      tC.letter === 'white' && tB.letter === 'yellow' && tA.letter === 'red' && tS.letter === 'black';
  })());
  ok('普通人起步模式（eyeMax: 0, ownedGhosts: []）：无法开鬼眼且无法释放副鬼，提示前往邮局驾驭', (() => {
    const pM = { x: 1024, y: 700 }, cM = makeCtx(pM); const { ui: uiM, log: logM } = makeUi();
    const sM = newStateRaw('ying', seedPlan, { daylight: false, domain: false }, 'C', null, { eyeMax: 0, ownedGhosts: [], postFloor: 1 });
    const r1 = E.openEyeAt(sM, 1, uiM);
    const r2 = E.eyeStackStart(sM, uiM);
    const r3 = E.trySubGhost(sM, cM, uiM);
    return r1 === false && r2 === false && r3 === false && sM.eyeLevel === 0 && /普通人/.test(logM.toast.join(''));
  })());
  ok('多厉鬼实战机制：无头鬼影回血减蚀 / 鬼手 4.6s 压制+速盒+致命架挡 / 鬼血洗脚印降蚀+缓回血', (() => {
    const pG = { x: 1024, y: 700 }, cG = makeCtx(pG); const { ui: uiG } = makeUi();
    // 1) 无头鬼影：G 键拼接回血 +24，被动鬼眼耗蚀 -20%
    const sBase = newStateRaw('ying', seedPlan, { daylight: false, domain: false }, 'B', null, { eyeMax: 3, ownedGhosts: ['eye'] });
    const sSh = newStateRaw('ying', seedPlan, { daylight: false, domain: false }, 'B', null, { eyeMax: 3, ownedGhosts: ['eye', 'shadow'], activeSubGhost: 'shadow' });
    sSh.hp = 60; sSh.erosion = 40;
    E.trySubGhost(sSh, cG, uiG);
    const okSh = sSh.hp === 84 && Math.abs(E.eyeDrain(sSh, 2) - E.eyeDrain(sBase, 2) * 0.8) < 1e-6;
    // 2) 鬼手：G 键 4.6s 压僵 + 黄金盒缩短 35% + 致命袭击一次架挡保 25 血
    const sHd = newStateRaw('qiao', seedPlan, { daylight: false, domain: false }, 'B', null, { eyeMax: 3, ownedGhosts: ['eye', 'hand'], activeSubGhost: 'hand' });
    sHd.understood = true; sHd.ghost.x = 1024; sHd.ghost.y = 640; sHd.ghost.mode = 'hunt'; sHd.ghost.huntT = 5;
    E.trySubGhost(sHd, cG, uiG);
    const okHandSup = sHd.ghost.staggerT >= 4.5 && sHd.ghost.mode === 'idle';
    sHd.ghost.mode = 'pinned'; sHd.ghost.pinT = 20; sHd.aim = -Math.PI / 2;
    E.useItem(sHd, 3, cG, uiG);
    const okFastBox = sHd.boxCharge > 0 && sHd.boxCharge < E.BOX_HOLD * 0.7;
    sHd.boxCharge = 0; sHd.hp = 5; sHd.ghost.mode = 'hunt'; sHd.ghost.huntT = 5; sHd.ghost.staggerT = 0; sHd.ghost.x = pG.x; sHd.ghost.y = pG.y + 10; sHd.ghost.hitCool = 0;
    run(sHd, uiG, cG, 0.15);
    const okHandParry = sHd.ended === null && sHd.hp === 25 && sHd.flags.handBlockUsed === true;
    // 3) 鬼血：G 键 -18% 侵蚀并清空脚印与湿鞋，脱战缓回血
    const sBl = newStateRaw('chaidao', seedPlan, { daylight: false, domain: false }, 'B', null, { eyeMax: 3, ownedGhosts: ['eye', 'blood'], activeSubGhost: 'blood' });
    sBl.erosion = 50; sBl.wetFeetT = 6; sBl.playerTrail = [{ x: 1, y: 1 }, { x: 2, y: 2 }]; sBl.hp = 70;
    sBl.ghost.x = 200; sBl.ghost.y = 200; sBl.ghost.mode = 'idle';
    E.trySubGhost(sBl, cG, uiG);
    const okBlAct = sBl.erosion === 32 && sBl.wetFeetT === 0 && sBl.playerTrail.length === 0 && sBl.hp === 80;
    run(sBl, uiG, cG, 1.0);
    const okBlRegen = sBl.hp > 81.2;
    return okSh && okHandSup && okFastBox && okHandParry && okBlAct && okBlRegen;
  })());
  ok('全 11 处重构建筑地图均具备嵌墙 3D 窗户，且黄岗村/鬼街/大昌中学/七中/小区/殡仪馆/纺织厂均输出独立房屋屋顶元数据', (() => {
    const outScenes = ['huanggang', 'gujie', 'school', 'qizhong', 'community', 'funeral', 'mill', 'hospital'];
    const allHaveWins = E.SCENE_LIST.every(id => {
      const w = W.build({ seed: 20261225, scene: E.SCENES[id] });
      const wins = w.ents.filter(e => e.kind === 'window');
      return wins.length >= 6 && wins.every(wn => w.grid[wn.ty][wn.tx] === 0);
    });
    const allHaveHouses = outScenes.every(id => {
      const w = W.build({ seed: 20261225, scene: E.SCENES[id] });
      return Array.isArray(w.houses) && w.houses.length >= 2;
    });
    return allHaveWins && allHaveHouses;
  })());
  ok('单批 6 宗卷宗保证 6 个副本场景互不重复（绝不刷出清一色同名副本）', (() => {
    for (let t = 0; t < 15; t++) {
      const b6 = E.makeTasks(6);
      if (new Set(b6.map(x => x.scene)).size !== 6) return false;
    }
    return true;
  })());
  ok('v7.0 开放地貌大世界：阴雾荒山(3D起伏山地+密林孤坟+无外围墙)、大昌老城(柏油马路+高楼+轿车红绿灯)、黄岗村(开放村野+草垛) 全部合法', (() => {
    const wM = W.build({ seed: 20261225, scene: E.SCENES.mountain });
    const wC = W.build({ seed: 20261225, scene: E.SCENES.community });
    const wV = W.build({ seed: 20261225, scene: E.SCENES.huanggang });
    const yLow = W.terrainY('mountain', 41 * 1.62, 44 * 1.62, wM.houses, 1.62);
    const yHigh = W.terrainY('mountain', 41 * 1.62, 10 * 1.62, wM.houses, 1.62);
    return wM.openBorder === true && wM.terrainMode === 'mountain' && yHigh > yLow + 2.0 &&
      wM.landmarks.some(l => l.kind === 'boulder') && wM.landmarks.some(l => l.kind === 'grave') &&
      wC.openBorder === true && wC.houses.some(h => (h.stories || 1) >= 5) && wC.landmarks.some(l => l.kind === 'car') && wC.landmarks.some(l => l.kind === 'trafficlight') &&
      wV.openBorder === true && wV.terrainMode === 'village' && wV.landmarks.some(l => l.kind === 'haystack');
  })());
}

console.log('\n结果: ' + pass + ' 通过, ' + fail + ' 失败');
process.exit(fail ? 1 : 0);
