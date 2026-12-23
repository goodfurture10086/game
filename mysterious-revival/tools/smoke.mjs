// 冒烟测试：node tools/smoke.mjs
// 用 Node 跑引擎规则与地图连通性，不需要浏览器。
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

// 假的浏览器环境
const fakeCtx = new Proxy({}, { get: (t, k) => (k === 'createPattern' ? () => ({}) : () => {}) });
const fakeCanvas = () => ({ width: 0, height: 0, getContext: () => fakeCtx, addEventListener() {} });
const sandbox = {
  window: {},
  document: { createElement: fakeCanvas, getElementById: fakeCanvas },
  console,
  Math, JSON, Date, performance: { now: () => Date.now() },
  setTimeout, clearTimeout,
  localStorage: { getItem: () => null, setItem() {} },
  requestAnimationFrame: () => {}
};
sandbox.window = sandbox;
vm.createContext(sandbox);

for (const f of ['js/sprites.js', 'js/world.js', 'js/engine.js']) {
  const code = fs.readFileSync(path.join(root, f), 'utf8');
  vm.runInContext(code, sandbox, { filename: f });
}

const MR = sandbox.MR;
let pass = 0, fail = 0;
function ok(name, cond, extra) {
  if (cond) { pass++; console.log('  PASS', name); }
  else { fail++; console.log('  FAIL', name, extra === undefined ? '' : extra); }
}

// ---------- 1. 精灵 ----------
console.log('[1] sprites');
(function () {
  const p = MR.Sprites.player;
  ok('player down 32x32', p.down.width === 32 && p.down.height === 32, p.down.width + 'x' + p.down.height);
  ok('player up 32x32', p.up.width === 32 && p.up.height === 32);
  ok('npc zhang', MR.Sprites.npc.zhang.down.width === 32);
  ok('npc zhou', MR.Sprites.npc.zhou.down.width === 32);
})();

// ---------- 2. 地图 ----------
console.log('[2] world');
const world = MR.WORLD.build();
const T = world.T;
ok('grid size', world.grid.length === world.H && world.grid[0].length === world.W);
// BFS：格子可走 + 不在实体矩形里（按格子中心采样）
function tileBlocked(x, y) {
  if (world.grid[y][x] === 0) return true;
  const cx = x * T + T / 2, cy = y * T + T / 2;
  for (const s of world.solids) {
    if (cx > s.x0 - 8 && cx < s.x1 + 8 && cy > s.y0 - 8 && cy < s.y1 + 8) return true;
  }
  return false;
}
function reachable(sx, sy) {
  const seen = new Set([sx + ',' + sy]);
  const q = [[sx, sy]];
  while (q.length) {
    const [x, y] = q.shift();
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const nx = x + dx, ny = y + dy, k = nx + ',' + ny;
      if (nx < 0 || ny < 0 || nx >= world.W || ny >= world.H || seen.has(k)) continue;
      if (tileBlocked(nx, ny)) continue;
      seen.add(k); q.push([nx, ny]);
    }
  }
  return seen;
}
const reach = reachable(15, 10); // 出生点所在格
[
  ['教室门口(15,12)', 15, 12],
  ['走廊中段(30,14)', 30, 14],
  ['走廊尽头(59,15)', 59, 15],
  ['办公室门(42,12)', 42, 12],
  ['办公室内(40,8)', 40, 8],
  ['厕所门(52,12)', 52, 12],
  ['厕所内(52,6)', 52, 6],
  ['讲台前(16,6)', 16, 6],
  ['黑板前(15,4)', 15, 4]
].forEach(([name, x, y]) => ok('可达 ' + name, reach.has(x + ',' + y)));

// 所有可交互实体都有一格可站的位置
let entOk = 0, entBad = [];
for (const e of world.ents) {
  if (!e.use) continue;
  let found = false;
  for (const key of reach) {
    const [tx, ty] = key.split(',').map(Number);
    const dx = Math.max(e.x - e.w / 2 - tx * T, 0, tx * T - (e.x + e.w / 2));
    const dy = Math.max(e.y - e.h / 2 - ty * T, 0, ty * T - (e.y + e.h / 2));
    if (Math.hypot(dx, dy) <= (e.range || 44) + T) { found = true; break; }
  }
  if (found) entOk++; else entBad.push(e.id);
}
ok('所有交互点可达 (' + entOk + ' 个)', entBad.length === 0, entBad.join(','));

// ---------- 3. 引擎 ----------
function makeUi() {
  const log = { modal: [], toast: [], ending: null, knocks: [], sfx: [] };
  const ui = {
    modal: (t, l) => log.modal.push(t),
    toast: (t) => log.toast.push(t),
    clue: () => {},
    ending: (id) => { log.ending = id; },
    sfx: (n) => log.sfx.push(n),
    shake: () => {},
    flash: () => {},
    onKnock: (n) => log.knocks.push(n)
  };
  return { ui, log };
}
const E = MR.ENGINE;
function runTo(state, ui, targetSec, ctx, step = 0.05) {
  const c = ctx || { player: { x: 496, y: 330, face: 'down' }, inClassroom: () => true };
  while (state.t * E.SEC < targetSec && !state.ended) E.tick(state, step, c, ui);
}
const inClass = () => true;
const ctxClass = { player: { x: 496, y: 330, face: 'down' }, inClassroom: inClass };
const ctxCorridor = { player: { x: 1700, y: 480, face: 'left' }, inClassroom: () => false };

console.log('[3] engine');
// 3.1 金牌封门
{
  const { ui, log } = makeUi();
  const s = E.newState();
  s.items.gold = true;
  const door = world.ents.find(e => e.id === 'door');
  const deskPick = world.ents.find(e => e.id === 'desk_pick');
  E.interact(s, deskPick, ctxClass, ui);
  ok('搬起课桌', s.carrying === 'desk' && deskPick.taken === true);
  E.interact(s, door, ctxClass, ui);
  ok('课桌堵门', s.doorBlocked === true && s.carrying === null);
  E.interact(s, door, ctxClass, ui);
  ok('金牌嵌入 → 触发延迟结算', s.sealed === true && s.goldUsed === true && s.pendingEnding === 'seal_gold');
  runTo(s, ui, 800, ctxClass);
  ok('结局 seal_gold', log.ending === 'seal_gold' && s.ended === 'seal_gold', log.ending);
  ok('封门后不再触发敲门', log.knocks.length === 0, JSON.stringify(log.knocks));
}
// 3.2 鬼眼打断（第二声~第三声之间）
{
  const { ui, log } = makeUi();
  const s = E.newState();
  runTo(s, ui, E.T2 + 1, ctxClass);
  ok('进入第二声窗口', s.phase === 2 && log.knocks.join(',') === '1,2', 'phase=' + s.phase + ' knocks=' + log.knocks.join(','));
  s.eyeOn = true;
  E.useDoor(s, ui);
  ok('结局 seal_eye', log.ending === 'seal_eye', log.ending);
  ok('鬼眼复苏 +15 / 理智 -10', Math.abs(s.eye - 15) < 0.001 && Math.abs(s.sanity - 90) < 0.001, s.eye + '/' + s.sanity);
}
// 3.3 应声
{
  const { ui, log } = makeUi();
  const s = E.newState();
  E.respond(s, ui);
  ok('没敲门时应声不死', !s.ended && log.toast.length === 1);
  runTo(s, ui, E.T1 + 1, ctxClass);
  E.respond(s, ui);
  ok('结局 answer', log.ending === 'answer', log.ending);
}
// 3.4 照门缝 / 开门
{
  const { ui, log } = makeUi();
  const s = E.newState();
  runTo(s, ui, E.T2 + 1, ctxClass);
  E.useDoor(s, ui);
  ok('开着手电 → 结局 flashlight', log.ending === 'flashlight', log.ending);
}
{
  const { ui, log } = makeUi();
  const s = E.newState();
  runTo(s, ui, E.T2 + 1, ctxClass);
  s.flashlight = false;
  E.useDoor(s, ui);
  ok('关着手电 → 结局 open_door', log.ending === 'open_door', log.ending);
}
// 3.5 回头
{
  const { ui, log } = makeUi();
  const s = E.newState();
  runTo(s, ui, E.T2 + 1, ctxClass);
  const ctx = { player: { x: 1750, y: 480, face: 'right' }, inClassroom: () => false };
  for (let i = 0; i < 20 && !s.ended; i++) E.facingCheck(s, 0.05, ctx, ui);
  ok('窗口内面向门 → 结局 turn', log.ending === 'turn', log.ending);
}
{
  const { ui, log } = makeUi();
  const s = E.newState();
  runTo(s, ui, E.T2 + 1, ctxClass);
  const ctx = { player: { x: 1750, y: 480, face: 'left' }, inClassroom: () => false };
  for (let i = 0; i < 20 && !s.ended; i++) E.facingCheck(s, 0.05, ctx, ui);
  ok('背对门 → 安全', !s.ended && s.exposure === 0);
  // 开鬼眼面向门也安全
  s.eyeOn = true;
  const ctx2 = { player: { x: 1750, y: 480, face: 'right' }, inClassroom: () => false };
  for (let i = 0; i < 20 && !s.ended; i++) E.facingCheck(s, 0.05, ctx2, ui);
  ok('开鬼眼面向门 → 安全', !s.ended);
}
// 3.6 独处 / 熬过去
{
  const { ui, log } = makeUi();
  const s = E.newState();
  runTo(s, ui, E.T4 + 1, ctxCorridor);
  ok('第三声后不在教室 → alone', log.ending === 'alone', log.ending);
}
{
  const { ui, log } = makeUi();
  const s = E.newState();
  runTo(s, ui, E.T4 + 1, ctxClass);
  ok('第三声后在教室 → survive', log.ending === 'survive', log.ending);
  ok('三声都响了', log.knocks.join(',') === '1,2,3', log.knocks.join(','));
}
// 3.7 鬼眼复苏到 100
{
  const { ui, log } = makeUi();
  const s = E.newState();
  s.eyeOn = true;
  runTo(s, ui, 400, ctxClass, 0.05);
  ok('鬼眼一直开着 → lost', log.ending === 'lost', log.ending);
  ok('失控时理智约 37.5', Math.abs(s.sanity - 37.5) < 0.5, s.sanity);
}
// 3.8 线索 / 档案
{
  const { ui, log } = makeUi();
  const s = E.newState();
  for (const id of ['blackboard', 'npc_zhang', 'mirror', 'notice', 'cabinet']) {
    E.interact(s, world.ents.find(e => e.id === id), ctxClass, ui);
  }
  ok('获得线索数', Object.keys(s.clues).length === 4, Object.keys(s.clues).join(','));
  ok('获得金牌', s.items.gold === true);
  const r = E.inferredRules(s);
  ok('推断出破绽规则(无门痕迹时应为 4 条)', r.length === 4, r.map(x => x.name).join(','));
  s.eyeOn = true;
  E.useDoor(s, ui);
  ok('鬼眼查看门 → c_door', s.clues.c_door === true);
  ok('再看 → 5 条规则含破绽', E.inferredRules(s).some(x => x.name === '破绽'));
}
// 3.9 时钟
{
  const s = E.newState();
  ok('初始 21:30:00', E.clock(s) === '21:30:00', E.clock(s));
  s.t = 200; // 200*3=600s → 21:40:00
  ok('t=200 时 21:40:00', E.clock(s) === '21:40:00', E.clock(s));
}
// 3.10 所有结局都有文案
for (const id of E.ENDING_ORDER) {
  const d = E.ENDINGS[id];
  ok('结局定义 ' + id, !!d && d.title && Array.isArray(d.lines) && d.lines.length > 0);
}

console.log('\n结果: ' + pass + ' 通过, ' + fail + ' 失败');
process.exit(fail ? 1 : 0);
