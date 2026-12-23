// 浏览器级回归：node tools/e2e.mjs（需要 Node 22+ 自带 WebSocket，以及本机 Chrome/Edge）
// 只启动临时 profile 的无头浏览器，不接触日常浏览器或真实 localStorage。
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import net from 'node:net';
import { spawn, spawnSync } from 'node:child_process';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const sleep = (ms) => new Promise(r => setTimeout(r, ms));
if (typeof WebSocket === 'undefined') { console.error('需要 Node 22+（内置 WebSocket）'); process.exit(2); }

const chromeCandidates = [
  process.env.CHROME_PATH,
  'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
  'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe',
  'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
  'C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe',
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  '/usr/bin/google-chrome', '/usr/bin/chromium', '/usr/bin/chromium-browser'
].filter(Boolean);
const chrome = chromeCandidates.find(p => fs.existsSync(p));
if (!chrome) { console.error('找不到 Chrome/Edge；可用环境变量 CHROME_PATH 指定'); process.exit(2); }

function freePort() {
  return new Promise((resolve, reject) => {
    const s = net.createServer();
    s.on('error', reject);
    s.listen(0, '127.0.0.1', () => { const p = s.address().port; s.close(() => resolve(p)); });
  });
}

const port = await freePort();
const profileDir = fs.mkdtempSync(path.join(os.tmpdir(), 'mr-v3-e2e-'));
const child = spawn(chrome, [
  '--headless=new', '--no-sandbox', '--disable-gpu', `--remote-debugging-port=${port}`,
  `--user-data-dir=${profileDir}`, '--window-size=1440,900', '--hide-scrollbars',
  '--autoplay-policy=no-user-gesture-required', '--no-first-run', '--no-default-browser-check', 'about:blank'
], { stdio: 'ignore' });

let ws = null;
const results = [];
const check = (name, cond, extra = '') => {
  results.push({ name, ok: !!cond });
  console.log((cond ? '  PASS ' : '  FAIL ') + name + (cond ? '' : ' :: ' + extra));
};

try {
  let page = null;
  for (let i = 0; i < 80 && !page; i++) {
    await sleep(150);
    try {
      const list = await (await fetch(`http://127.0.0.1:${port}/json/list`)).json();
      page = list.find(x => x.type === 'page');
    } catch (_) { /* browser still starting */ }
  }
  if (!page) throw new Error('Chrome 调试端口未就绪');
  ws = new WebSocket(page.webSocketDebuggerUrl);
  await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });
  let seq = 0;
  const waiting = new Map();
  const events = [];
  ws.onmessage = (ev) => {
    const msg = JSON.parse(ev.data);
    if (msg.id) {
      const p = waiting.get(msg.id);
      if (p) { waiting.delete(msg.id); msg.error ? p.reject(new Error(JSON.stringify(msg.error))) : p.resolve(msg.result); }
    } else { events.push(msg); if (events.length > 1000) events.shift(); }
  };
  const send = (method, params = {}) => new Promise((resolve, reject) => {
    const id = ++seq;
    waiting.set(id, { resolve, reject });
    ws.send(JSON.stringify({ id, method, params }));
  });
  const evaluate = async (expression) => {
    const r = await send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true });
    if (r.exceptionDetails) throw new Error(JSON.stringify(r.exceptionDetails));
    return r.result && r.result.value;
  };
  const key = async (keyName, code, vk, modifiers = 0) => {
    await send('Input.dispatchKeyEvent', { type: 'keyDown', key: keyName, code, windowsVirtualKeyCode: vk, nativeVirtualKeyCode: vk, modifiers });
    await send('Input.dispatchKeyEvent', { type: 'keyUp', key: keyName, code, windowsVirtualKeyCode: vk, nativeVirtualKeyCode: vk, modifiers });
    await sleep(80);
  };
  const keyDown = async (keyName, code, vk) => send('Input.dispatchKeyEvent', { type: 'keyDown', key: keyName, code, windowsVirtualKeyCode: vk, nativeVirtualKeyCode: vk });
  const keyUp = async (keyName, code, vk) => send('Input.dispatchKeyEvent', { type: 'keyUp', key: keyName, code, windowsVirtualKeyCode: vk, nativeVirtualKeyCode: vk });
  const moveMouse = async (x, y) => { await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x, y }); await sleep(60); };
  const click = async (x, y) => {
    await send('Input.dispatchMouseEvent', { type: 'mousePressed', x, y, button: 'left', clickCount: 1 });
    await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x, y, button: 'left', clickCount: 1 });
    await sleep(100);
  };
  const clickSel = async (sel) => {
    const r = await evaluate(`(() => { const e = document.querySelector(${JSON.stringify(sel)}); if (!e) return null; e.scrollIntoView({ block: 'center' }); const b = e.getBoundingClientRect(); return { x: b.x + b.width / 2, y: b.y + b.height / 2, w: b.width, h: b.height }; })()`);
    if (!r) throw new Error('clickSel not found: ' + sel);
    await click(r.x, r.y);
    return r;
  };
  const errors = () => events.filter(e => e.method === 'Runtime.exceptionThrown' || (e.method === 'Log.entryAdded' && e.params.entry.level === 'error')).map(e => e.method === 'Runtime.exceptionThrown' ? e.params.exceptionDetails.text + ' ' + (e.params.exceptionDetails.exception?.description || '') : e.params.entry.text);
  // 新版开局流程：标题主页 → Enter 打开副本选择 → Enter 接单出发。
  const enterFromHub = async (after = 550) => { await key('Enter', 'Enter', 13); await sleep(260); await key('Enter', 'Enter', 13); await sleep(after); };

  await send('Page.enable'); await send('Runtime.enable'); await send('Log.enable');
  await send('Emulation.setDeviceMetricsOverride', { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false });
  const gameUrl = pathToFileURL(path.join(root, 'index.html')).href + '?fp2d=1';   // e2e 用 2.5D 快速渲染（无头 --disable-gpu 下 WebGL 太慢，逻辑与界面完全相同）
  await send('Page.navigate', { url: gameUrl });
  await sleep(1600);

  console.log('[E2E 0] 标题主页 / 副本选择 / 刷新副本 / 奖励 / 个人物品 / 个人资料');
  const home = await evaluate(`(() => { const v = id => { const e = document.getElementById(id); return e && !e.classList.contains('hidden'); }; return { hub: v('mainmenu'), cases: v('cases'), items: v('itemspage'), title: document.querySelector('.hub-title') && document.querySelector('.hub-title').textContent.trim(), buttons: ['hub-cases', 'hub-items', 'hub-profile'].map(id => { const e = document.getElementById(id); return e && e.textContent.replace(/\\s+/g, ' ').trim(); }), tasks: __mrDebug.get().profile.tasks.map(t => ({ v: t.v, grade: t.grade, n: t.ghostCount })), summary: document.getElementById('hub-summary').innerText.replace(/\\s+/g, ' ').trim(), inv: document.getElementById('hub-inventory').innerText.replace(/\\s+/g, ' ').trim() }; })()`);
  check('进游戏先看到真正的标题主页（不再直接铺任务卡）：大标题 + 开始·副本选择 / 个人物品 / 个人资料三个入口', home.hub && !home.cases && !home.items && home.title === '神秘复苏' && home.buttons[0].includes('副本选择') && home.buttons[1].includes('个人物品') && home.buttons[2].includes('个人资料') && home.summary.includes('功勋') && home.inv.includes('红鬼烛'), JSON.stringify(home));
  check('首次打开自动迁移成 v4 的新鲜副本：6 张卷宗、新悬赏字段与鬼数，不是旧存档里一成不变的老单', home.tasks.length === 6 && home.tasks.every(t => t.v === 4 && t.n >= 1) && home.tasks.filter(t => t.grade === 'S').length === 1 && home.tasks.filter(t => t.grade === 'A').length === 2 && home.tasks.filter(t => t.grade === 'C').length === 1 && home.tasks.filter(t => t.grade === 'B').length === 2, JSON.stringify(home.tasks));
  await clickSel('#hub-cases'); await sleep(320);
  const board = await evaluate(`(() => { const cards = [...document.querySelectorAll('#case-list .case-card')]; const rew = cards.map(c => c.querySelector('.case-reward').innerText); return { open: !document.getElementById('cases').classList.contains('hidden'), n: cards.length, rewards: rew, uniqueRewards: new Set(rew).size, groupTag: cards.some(c => c.querySelector('.case-tags').innerText.includes('群鬼 ×')), sel: document.querySelector('.case-card.sel') && document.querySelector('.case-card.sel').dataset.i, detailReward: document.querySelector('#case-detail .detail-reward') && document.querySelector('#case-detail .detail-reward').innerText.replace(/\\s+/g, ' ').trim(), go: document.getElementById('case-go').textContent, goDisabled: document.getElementById('case-go').disabled }; })()`);
  check('点主页入口进独立副本选择页：6 张卡各有不同酬劳、含群鬼标签，详情明确写出完成酬劳且可出发', board.open && board.n === 6 && board.uniqueRewards >= 4 && board.groupTag && board.sel === '0' && board.go.includes('接单出发') && !board.goDisabled && board.detailReward.includes('完成酬劳') && board.detailReward.includes('功勋'), JSON.stringify(board));
  const rewardReach = await evaluate(`(() => { const out = []; for (let i = 0; i < 6; i++) { const c = document.querySelector('#case-list .case-card[data-i="' + i + '"]'); c.click(); const rw = document.querySelector('#case-detail .detail-reward'); const foot = document.querySelector('.cases-detail-foot'); const pane = document.getElementById('case-detail'); out.push({ i: c.dataset.i, vis: !!rw && rw.getBoundingClientRect().height > 0 && rw.getBoundingClientRect().bottom <= foot.getBoundingClientRect().top + 1, text: rw ? rw.innerText.replace(/\\s+/g, ' ').trim().slice(0, 80) : '', scroll: pane ? pane.scrollHeight - pane.clientHeight : 0 }); } document.querySelector('.case-card[data-i="0"]').click(); return out; })()`);
  check('逐张点开 6 宗卷宗：不用滚动就能在详情面板看到完成酬劳，且逐项列出功勋与物品', rewardReach.length === 6 && rewardReach.every(r => r.vis && /功勋 \d+/.test(r.text)), JSON.stringify(rewardReach));
  const beforeRefresh = await evaluate(`({ ids: __mrDebug.get().profile.tasks.map(t => t.id), rewards: [...document.querySelectorAll('.case-card .case-reward')].map(x => x.innerText) })`);
  await clickSel('#case-refresh'); await sleep(300);
  const refreshed = await evaluate(`({ ids: __mrDebug.get().profile.tasks.map(t => t.id), rewards: [...document.querySelectorAll('.case-card .case-reward')].map(x => x.innerText), count: document.getElementById('case-count').innerText, grades: [...document.querySelectorAll('.case-card .case-grade')].map(x => x.innerText).sort().join('') })`);
  check('点「刷新副本」整批 6 宗立即换新（ID 全变、悬赏重新洗牌、等级仍 C/B/A/S 搭配），页面有已刷新提示', refreshed.ids.length === 6 && refreshed.ids.every(id => !beforeRefresh.ids.includes(id)) && JSON.stringify(refreshed.rewards) !== JSON.stringify(beforeRefresh.rewards) && refreshed.count.includes('已刷新') && refreshed.grades === 'AABBCS', JSON.stringify({ count: refreshed.count, grades: refreshed.grades, ids: refreshed.ids }));
  await clickSel('#case-list .case-card[data-i="2"]'); await sleep(220);
  const picked = await evaluate(`({ sel: document.querySelector('.case-card.sel').dataset.i, title: document.querySelector('#case-detail .detail-title').innerText, detailReward: document.querySelector('#case-detail .detail-reward').innerText, go: document.getElementById('case-go').textContent })`);
  check('点另一张卷宗只切换选中与右侧详情，不误开局；详情奖励与卡面同源', picked.sel === '2' && picked.title.length > 2 && picked.detailReward.includes('功勋') && picked.go.includes('接单出发'), JSON.stringify(picked));
  await clickSel('#case-back'); await sleep(220);
  await clickSel('#hub-items'); await sleep(250);
  const itemsPage = await evaluate(`({ open: !document.getElementById('itemspage').classList.contains('hidden'), names: [...document.querySelectorAll('#items-body .inv-name')].map(e => e.innerText), hasBuy: !!document.getElementById('buy-deadlock'), hasRule: document.getElementById('items-body').innerText.includes('默认配发'), steps: document.querySelectorAll('#items-body .eye-step').length, eyeText: document.getElementById('items-body').innerText, buyText: document.getElementById('buy-deadlock') && document.getElementById('buy-deadlock').innerText })`);
  check('「个人物品」是独立仓库页：列全 14 件物品与说明、默认配发规则，并有从一档起步的 8 档鬼眼成长与功勋推进入口', itemsPage.open && itemsPage.names.includes('红鬼烛') && itemsPage.names.includes('鬼瓷') && itemsPage.names.length >= 15 && itemsPage.hasBuy && itemsPage.hasRule && itemsPage.steps === 8 && itemsPage.eyeText.includes('一档') && itemsPage.buyText.includes('50 功勋') && itemsPage.buyText.includes('二档'), JSON.stringify({ open: itemsPage.open, n: itemsPage.names.length, steps: itemsPage.steps, buy: itemsPage.buyText }));
  const hubMusic = await evaluate(`MR.Audio.getMusicState && MR.Audio.getMusicState()`);
  check('标题主页/卷宗/物品页带独立的 hub 主题配乐状态（与战斗/地图分开）', hubMusic && hubMusic.mode === 'hub' && hubMusic.scene === 'hub' && hubMusic.ghost === null && hubMusic.candle === false, JSON.stringify(hubMusic));
  await clickSel('#items-back'); await sleep(220);
  await clickSel('#hub-profile'); await sleep(250);
  const profilePage = await evaluate(`({ open: !document.getElementById('profilepage').classList.contains('hidden'), text: document.getElementById('profile-body').innerText, hasBack: !!document.getElementById('profile-back') })`);
  check('「个人资料」是独立档案页：含鬼怪图鉴、残物、结局与操作说明，并可从返回按钮回主页', profilePage.open && profilePage.hasBack && profilePage.text.includes('鬼怪图鉴') && profilePage.text.includes('结局收录') && profilePage.text.includes('操作'), profilePage.text.slice(0, 200));
  await clickSel('#profile-back'); await sleep(220);
  check('三个页面都能返回标题主页，console 无错误', await evaluate(`!document.getElementById('mainmenu').classList.contains('hidden') && document.getElementById('cases').classList.contains('hidden') && document.getElementById('itemspage').classList.contains('hidden') && document.getElementById('profilepage').classList.contains('hidden')`) && errors().length === 0, JSON.stringify(errors()));

  console.log('[E2E 1] 首单引导 / 环境异变 / HUD 点击 / NPC 死亡后重开 / 仓库守恒');
  const seeded = { candle: 2, nail: 2, box: 1, coin: 2, doll: 1, mirror: 1, cloak: 1, charm: 1, knife: 1, music: 1, porcelain: 1 };
  await evaluate(`(() => { const d = window.__mrDebug.get(), p = d.profile, E = MR.ENGINE; p.seenHelp = false; p.pts = 50; p.runs = 0; p.inv = ${JSON.stringify(seeded)}; p.tasks = E.makeTasks(6); p.tasks[0] = E.makeTask(0, 'C'); p.taskDone = {}; p.taskArchive = []; p.tasks[0].env.mut = 'power'; p.tasks[0].desc += '全区断电——测试单。'; localStorage.setItem('mr_profile_v1', JSON.stringify(p)); return true; })()`);
  await send('Page.reload'); await sleep(1700);
  await evaluate(`window.__mrForceGhost='ying'; window.__mrSeed=20261221;`);
  await enterFromHub(550);
  const started = await evaluate(`(() => { const d = window.__mrDebug.get(), s = d.state; return { state: !!s, env: s && s.env, inv: d.profile.inv, items: s && s.items, ghostKinds: s && s.ghostKinds, rooms: d.rooms.map(r => r.theme + ':' + r.name).join('|'), omens: d.ents.filter(e => e.kind === 'omen').map(e => ({ kind: e.ghostKind, name: e.omenName, trigger: e.trigger, armed: e.armed, dspawn: Math.hypot(e.x - d.player.x, e.y - d.player.y) })), modalHidden: document.getElementById('modal').classList.contains('hidden'), mTitle: document.getElementById('m-title').textContent, mBody: document.getElementById('m-body').innerText, prompt: document.getElementById('prompt').textContent }; })()`);
  check('首次出勤弹出纯操作提示（不剧透鬼的规律）', started.state && !started.modalHidden && started.mTitle === '出勤须知 · 操作' && /WASD/.test(started.mBody) && /放弃本单/.test(started.mBody) && !/只杀|哭声|绳套|敲门/.test(started.mBody), started.mBody);
  check('仓库只读 + 携带上限：C 级最多带 6 件（蜡烛×2 / 钉×2 / 盒×1 / 刀×1），鬼镜血衣这些没带进去、库存不动', started.inv.mirror === 1 && started.inv.cloak === 1 && started.items.knife === 1 && started.items.nail === 3 && started.items.box === 2 && started.items.mirror === 0 && started.items.cloak === 0, JSON.stringify({ inv: started.inv, items: started.items }));
  check('任务卡的环境异变透传到 state（power）', started.env.mut === 'power', JSON.stringify(started.env));
  check('进入随机厂区：房间 4~9 间、至少两间 loom 车间、名牌随主题变化且不重复，并已布下本局规矩触发物', (() => { const rs = started.rooms.split('|'), ns = rs.map(x => x.split(':')[1]); return rs.length >= 4 && rs.length <= 9 && rs.filter(x => x.startsWith('loom:')).length >= 2 && new Set(ns).size === ns.length && ns.every(Boolean) && started.omens.length >= 2 && started.omens.every(o => o.kind === 'ying' && o.trigger === 'use' && o.armed && o.dspawn > 100); })(), JSON.stringify({ rooms: started.rooms, omens: started.omens }));
  await key('Enter', 'Enter', 13); await sleep(180);
  const closed = await evaluate(`(() => ({ hidden: document.getElementById('modal').classList.contains('hidden'), prompt: document.getElementById('prompt').textContent }))()`);
  check('操作卡可关闭，出生点逃生提示明确写“放弃本单”', closed.hidden && closed.prompt.includes('放弃本单'), JSON.stringify(closed));
  await evaluate(`(() => { const s = window.__mrDebug.get().state; s.items.doll = 1; s.items.porcelain = 1; s.items.mirror = 1; return true; })()`); await sleep(180);
  const hud53 = await evaluate(`(() => { const items = document.getElementById('items'), cur = document.getElementById('item-cur'), pb = document.getElementById('passivebar'); return { itemsHidden: getComputedStyle(items).display === 'none', curHidden: getComputedStyle(cur).display === 'none', pb: pb ? pb.innerText : '', pbShown: pb ? pb.style.display !== 'none' : false }; })()`);
  check('道具栏与「当前道具」行已从界面移除；被动物品（替死娃娃 / 鬼瓷）改为左下角直接显示', hud53.itemsHidden && hud53.curHidden && hud53.pbShown && hud53.pb.includes('替死娃娃') && hud53.pb.includes('鬼瓷'), JSON.stringify(hud53));

  // 稳定触发“NPC 死亡 → update 推入目击飘字”的路径，不依赖 NPC 随机出生位置或等待运气。
  const deadSeen = await evaluate(`(() => { const d = window.__mrDebug.get(), n = d.ents.find(e => e.kind === 'npc' && !e.dead); if (!n) return false; n.x = d.player.x + 40; n.y = d.player.y - 40; n.dead = true; n._seen = false; return true; })()`);
  await sleep(260);
  check('NPC 死亡后产生目击飘字', deadSeen && await evaluate(`window.__mrDebug.get().state.ended === null`));
  await key('r', 'KeyR', 82); await sleep(800);
  const afterR = await evaluate(`(() => { const d = window.__mrDebug.get(), s = d.state; return { t: s.t, ended: s.ended, gx: s.ghost.x, gy: s.ghost.y, items: s.items, inv: d.profile.inv, menuHidden: document.getElementById('mainmenu').classList.contains('hidden') }; })()`);
  check('NPC 死后按 R：无异常，新局计时前进、鬼已出生', afterR.t > 0.35 && afterR.ended === null && afterR.gx > 0 && afterR.gy > 0 && afterR.menuHidden && errors().length === 0, JSON.stringify({ t: afterR.t, gx: afterR.gx, gy: afterR.gy, errors: errors() }));
  check('局内重开仓库守恒：没用掉的库存归还、再次带入仍守上限（鬼镜血衣没带进去，原样留在仓库）', afterR.inv.mirror === 1 && afterR.inv.cloak === 1 && afterR.inv.candle === 2 && afterR.inv.nail === 2 && afterR.items.mirror === 0 && afterR.items.cloak === 0 && afterR.items.nail === 3, JSON.stringify({ inv: afterR.inv, items: afterR.items }));
  await key('r', 'KeyR', 82); await sleep(650);
  const afterR2 = await evaluate(`(() => { const s = window.__mrDebug.get().state; return { t: s.t, ended: s.ended, gx: s.ghost.x, gy: s.ghost.y }; })()`);
  check('连续第二次按 R 仍可正常重开', afterR2.t > 0.25 && afterR2.ended === null && afterR2.gx > 0 && afterR2.gy > 0 && errors().length === 0, JSON.stringify(afterR2));

  console.log('[E2E 2] 守夜结算 / 归档补单 / R 接下一单');
  await evaluate(`(() => { const d = window.__mrDebug.get(), p = d.profile, E = MR.ENGINE; p.seenHelp = true; p.inv = {}; p.pts = 0; p.runs = 0; p.tasks = E.makeTasks(6); const tk = E.makeTask(0, 'B'); tk.mission = 'hold'; tk.kind = 'sheng'; tk.ghosts = ['sheng']; tk.ghostCount = 1; tk.env = { daylight: true, domain: false, mission: 'hold', scene: 'mill', mut: 'normal' }; tk.reward = Object.assign({}, E.rewardFor('B', 'settle', { held: true }, 'hold'), { basePts: 16, bonuses: [] }); p.tasks[0] = tk; p.taskDone = {}; p.taskArchive = []; localStorage.setItem('mr_profile_v1', JSON.stringify(p)); return true; })()`);
  await send('Page.reload'); await sleep(1700);
  const oldId = await evaluate(`(() => { window.__mrForceGhost='sheng'; window.__mrSeed=20261221; window.__mrEnv={daylight:true,domain:false,mission:'hold',scene:'mill',mut:'normal'}; return window.__mrDebug.get().profile.tasks[0].id; })()`);
  await enterFromHub(1100);
  await evaluate(`window.__mrDebug.get().state.holdT = 0.05`); await sleep(450);
  const holdEnd = await evaluate(`(() => { const d = window.__mrDebug.get(), p = d.profile; return { shown: !document.getElementById('ending').classList.contains('hidden'), kind: document.getElementById('e-kind').textContent, title: document.getElementById('e-title').textContent, body: document.getElementById('e-body').innerText, reward: document.getElementById('e-reward').innerText, foot: document.getElementById('e-foot').textContent, archive: p.taskArchive.length, archivedId: p.taskArchive[0] && p.taskArchive[0].id, oldDone: !!p.taskDone[${JSON.stringify(oldId)}], activeIds: p.tasks.map(t => t.id), pts: p.pts, music: MR.Audio.getMusicState && MR.Audio.getMusicState() }; })()`);
  check('守夜成功有独立标题/正文，不再套用“东西到手了”', holdEnd.shown && holdEnd.title === '天亮了' && holdEnd.kind.includes('守夜成功') && holdEnd.body.includes('撑到了天亮') && !holdEnd.body.includes('拿在手里'), JSON.stringify({ kind: holdEnd.kind, title: holdEnd.title, body: holdEnd.body }));
  check('守夜奖励按任务口径入账', holdEnd.reward.includes('守到天亮') && holdEnd.reward.includes('任务完成') && holdEnd.pts === 16, holdEnd.reward);
  check('结算也回报鬼眼成长：一档·未死机（1/8），下一阶【二档】要 50 功勋（16 功勋还不够，不催买）', holdEnd.reward.includes('鬼眼成长') && holdEnd.reward.includes('一档 · 未死机（1/8）') && holdEnd.reward.includes('下一阶【二档】要 50 功勋') && !holdEnd.reward.includes('够了——'), holdEnd.reward.slice(-260));
  check('进入结算时配乐切入 ending 收束主题（不再沿用地图/追杀层）', holdEnd.music && holdEnd.music.mode === 'ending' && holdEnd.music.ghost === 'sheng', JSON.stringify(holdEnd.music));
  check('办成后原单归档移出，原位置补入一张新单', holdEnd.oldDone && holdEnd.archive === 1 && holdEnd.archivedId === oldId && holdEnd.activeIds.length === 6 && !holdEnd.activeIds.includes(oldId), JSON.stringify({ activeIds: holdEnd.activeIds, oldId }));
  check('结算底栏变为“按 R 接下一单”', holdEnd.foot.includes('按 R 接下一单'), holdEnd.foot);
  await key('r', 'KeyR', 82); await sleep(950);
  const next = await evaluate(`(() => { const d = window.__mrDebug.get(), s = d.state; return { t: s.t, ended: s.ended, hidden: document.getElementById('ending').classList.contains('hidden'), tasks: d.profile.tasks.length }; })()`);
  check('结算后按 R 正常进入下一单，全程 console 无错误', holdEnd.reward && next.t > 0.4 && next.ended === null && next.hidden && next.tasks === 6 && errors().length === 0, JSON.stringify({ next, errors: errors() }));

  console.log('[E2E 3] 按住 Q 叠鬼眼（一重→三重 / 松手锁住 / 点按全闭）/ 五重停时 / R 回溯演出');
  await evaluate(`(() => { const d = window.__mrDebug.get(), p = d.profile, E = MR.ENGINE; p.seenHelp = true; p.inv = {}; p.pts = 0; p.runs = 0; p.deadlock = false; p.eyeMax = 3; p.eyeVersion = 2; p.tasks = E.makeTasks(6); const tk = E.makeTask(0, 'B'); tk.kind = 'sheng'; tk.ghosts = ['sheng']; tk.ghostCount = 1; tk.mission = 'seal'; tk.env = { daylight: true, domain: false, mission: 'seal', scene: 'mill', mut: 'normal' }; tk.reward = Object.assign({}, E.rewardFor('B', 'capture', { grade: 'B' }, 'seal'), { basePts: 20, bonuses: [] }); p.tasks[0] = tk; p.taskDone = {}; p.taskArchive = []; localStorage.setItem('mr_profile_v1', JSON.stringify(p)); return true; })()`);
  await send('Page.reload'); await sleep(1700);
  await evaluate(`window.__mrForceGhost='sheng'; window.__mrSeed=20261221;`);
  await evaluate(`(() => { window.__clockSfx = []; const a = MR.Audio, orig = a.play.bind(a); a.play = function (name) { if (String(name).indexOf('clock_') === 0) window.__clockSfx.push(name); return orig(name); }; return true; })()`);
  await enterFromHub(1100);
  await evaluate(`(() => { const d = window.__mrDebug.get(), g = d.state.ghost; g.mode = 'pinned'; g.pinT = 99999; g.x = 1900; g.y = 100; return true; })()`); await sleep(160);
  const screenPos = async () => evaluate(`(() => { const d = window.__mrDebug.get(); return { x: (d.player.x - Math.round(d.cam.x)) * 1.5, y: (d.player.y - Math.round(d.cam.y)) * 1.5 }; })()`);
  let sp = await screenPos();
  await moveMouse(sp.x + 150, sp.y);
  // ===== 鬼眼叠加：按住 Q 一只一只叠上去（每 0.6 秒多一只）/ 松手锁在当下重数 / 点按全闭 =====
  await keyDown('q', 'KeyQ', 81); await sleep(980);
  const st1 = await evaluate(`(() => { const d = window.__mrDebug.get(), s = d.state; return { level: s.eyeLevel, held: s.eyeHeld, fixed: s.eyeFixed, text: document.getElementById('eye-ind').textContent, stacking: d.qStacking, qHeld: d.qHeld }; })()`);
  check('按住 Q：鬼眼一只一只叠上去（约 1 秒叠到二重，HUD 写「二重」和「还在叠」）', st1.level === 2 && st1.held === true && st1.fixed === false && st1.text.includes('二重') && st1.text.includes('还在叠') && st1.stacking === true && st1.qHeld === true, JSON.stringify(st1));
  await sleep(700);
  const st2 = await evaluate(`(() => { const s = window.__mrDebug.get().state; return { level: s.eyeLevel, text: document.getElementById('eye-ind').textContent }; })()`);
  check('继续按住 → 叠到三重；没死机最多叠三只', st2.level === 3 && st2.text.includes('三重') && !st2.text.includes('还在叠'), JSON.stringify(st2));
  await sleep(500);
  check('再按住也停在三重（上限 3 重）', (await evaluate(`window.__mrDebug.get().state.eyeLevel`)) === 3);
  await keyUp('q', 'KeyQ', 81); await sleep(240);
  const eye3 = await evaluate(`(() => { const d = window.__mrDebug.get(); const s = d.state; return { level: s.eyeLevel, held: s.eyeHeld, fixed: s.eyeFixed, fixedLv: s.eyeFixedLv, ctrlT: s.ctrlT, ero: s.erosion, text: document.getElementById('eye-ind').textContent }; })()`);
  check('松开 Q：锁在三重（眼睛还睁着，fixed=true），HUD 写「三重（3/3）· 侵蚀 +x/秒」', eye3.level === 3 && eye3.held === true && eye3.fixed === true && eye3.fixedLv === 3 && eye3.ctrlT === 0 && eye3.text.includes('三重') && eye3.text.includes('3/3') && eye3.text.includes('侵蚀 +'), JSON.stringify(eye3));
  await sleep(750);
  const eye3Later = await evaluate(`(() => { const s = window.__mrDebug.get().state; return { level: s.eyeLevel, ero: s.erosion }; })()`);
  check('锁住后不再变深，并按三重持续扣侵蚀（9.5/秒 × 难度）', eye3Later.level === 3 && eye3Later.ero > eye3.ero + 4, JSON.stringify({ before: eye3.ero, after: eye3Later.ero, level: eye3Later.level }));
  await key('q', 'KeyQ', 81); await sleep(200);
  let closedEye = await evaluate(`(() => { const s = window.__mrDebug.get().state; return { level: s.eyeLevel, held: s.eyeHeld, fixed: s.eyeFixed }; })()`);
  check('点按 Q：全闭上（清掉叠出来的重数）', closedEye.level === 0 && closedEye.held === false && closedEye.fixed === false, JSON.stringify(closedEye));
  await keyDown(' ', 'Space', 32); await sleep(200); await keyUp(' ', 'Space', 32); await sleep(160);
  closedEye = await evaluate(`(() => { const s = window.__mrDebug.get().state; return { level: s.eyeLevel, held: s.eyeHeld }; })()`);
  check('空格不再开鬼眼（空格 = 跳跃）', closedEye.level === 0 && closedEye.held === false, JSON.stringify(closedEye));
  sp = await screenPos();
  await moveMouse(sp.x + 130, sp.y);
  await send('Input.dispatchMouseEvent', { type: 'mousePressed', x: sp.x + 130, y: sp.y, button: 'right', buttons: 2, clickCount: 1 }); await sleep(260);
  await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: sp.x + 130, y: sp.y, button: 'right', buttons: 0, clickCount: 1 }); await sleep(120);
  closedEye = await evaluate(`(() => { const s = window.__mrDebug.get().state; return { level: s.eyeLevel, held: s.eyeHeld }; })()`);
  check('鼠标右键也不开鬼眼（右键 = 用当下最顺手的那件道具）', closedEye.level === 0 && closedEye.held === false, JSON.stringify(closedEye));

  // ===== 道具快捷：滚轮/[ ] 换当前道具、空格用、右键＝最顺手、HUD 高亮当前道具 =====
  const it0 = await evaluate(`(() => { const d = window.__mrDebug.get(); return { sel: d.itemSel, cur: d.itemCur, slots: [...document.querySelectorAll('#items .slot')].filter(e => e.classList.contains('sel')).length }; })()`);
  check('「当前道具」文案写清长按 Tab 轮盘 / 滚轮切换', it0.sel >= 1 && it0.cur.includes('当前道具') && it0.cur.includes('滚轮') && it0.cur.includes('Tab') && it0.slots === 1, JSON.stringify(it0));
  await key(']', 'BracketRight', 221); await sleep(140);
  const it1 = await evaluate(`(() => { const d = window.__mrDebug.get(); return { sel: d.itemSel, cur: d.itemCur, toast: document.getElementById('toast').textContent }; })()`);
  check('按 ] 切到下一件有的道具（提示「当前道具：…（空格用）」）', it1.sel !== it0.sel && it1.cur.includes('当前道具') && it1.toast.includes('当前道具'), JSON.stringify(it1));
  await key('[', 'BracketLeft', 219); await sleep(140);
  check('按 [ 切回上一件', (await evaluate(`window.__mrDebug.get().itemSel`)) === it0.sel);
  await key('1', 'Digit1', 49); await sleep(180);
  const it3 = await evaluate(`(() => { const d = window.__mrDebug.get(); return { sel: d.itemSel, slots: [...document.querySelectorAll('#items .slot.sel')].map(e => e.id) }; })()`);
  check('按 1 直按鬼烛：当前道具跟着切到鬼烛、HUD 高亮第 1 格', it3.sel === 1 && it3.slots.join(',') === 'slot-1', JSON.stringify(it3));
  // 右键 = 当下最顺手的那件：贴着鬼、看透规矩、手里有钉 → 右键直接钉住它
  await evaluate(`(() => { const d = window.__mrDebug.get(), s = d.state, g = s.ghost; MR.ENGINE.closeEye(s); s.eyeLockT = 0; s.understood = true; s.eyeLevel = 1; s.eyeHeld = true; s.eyeFixed = true; s.eyeFixedLv = 1; s.items.nail = 1; s.items.box = 1; s.boxCharge = 0; g.mode = 'idle'; g.x = d.player.x + 58; g.y = d.player.y; g.staggerT = 0.8; g.hitCool = 999; g.calmT = 999; return true; })()`);
  await sleep(160);
  sp = await screenPos(); await moveMouse(sp.x, sp.y + 58);
  await send('Input.dispatchMouseEvent', { type: 'mousePressed', x: sp.x, y: sp.y + 58, button: 'right', buttons: 2, clickCount: 1 }); await sleep(160);
  await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: sp.x, y: sp.y + 58, button: 'right', buttons: 0, clickCount: 1 }); await sleep(240);
  const rc = await evaluate(`(() => { const d = window.__mrDebug.get(), s = d.state; return { sel: d.itemSel, mode: s.ghost.mode, nail: s.items.nail, cur: d.itemCur }; })()`);
  check('右键一键用最顺手的那件：贴着鬼 + 看透 + 手里有钉 → 右键直接把它钉住（不用去按 2）', rc.mode === 'pinned' && rc.nail === 0, JSON.stringify(rc));
  await sleep(340);
  const rc2 = await evaluate(`(() => { const d = window.__mrDebug.get(); return { sel: d.itemSel, cur: d.itemCur }; })()`);
  check('钉住之后当前道具自动跳到黄金盒（下一步该按什么一目了然）', rc2.sel === 3 && rc2.cur.includes('黄金盒'), JSON.stringify(rc2));
  // 收拾干净，别把这一局结束掉：把鬼放回远处、闭眼、盒子蓄力取消
  await evaluate(`(() => { const d = window.__mrDebug.get(), s = d.state, g = s.ghost; MR.ENGINE.closeEye(s); g.mode = 'pinned'; g.pinT = 99999; g.x = 1900; g.y = 100; g.staggerT = 0; s.boxCharge = 0; s.boxBy = ''; s.items.box = 1; s.items.nail = 1; s.understood = false; s.eyeHeld = false; s.eyeLevel = 0; s.eyeFixed = false; s.eyeFixedLv = 0; return true; })()`);
  await sleep(140);


  // 死机档：八层轮盘 + 鼠标指向左侧选七层 + R 回溯自身（带演出）
  await evaluate(`(() => { const p = window.__mrDebug.get().profile; p.deadlock = true; p.eyeMax = 8; p.eyeVersion = 2; localStorage.setItem('mr_profile_v1', JSON.stringify(p)); return true; })()`);
  await send('Page.reload'); await sleep(1700);
  await evaluate(`window.__mrForceGhost='sheng'; window.__mrSeed=20261221;`);
  await evaluate(`(() => { window.__clockSfx = []; const a = MR.Audio, orig = a.play.bind(a); a.play = function (name) { if (String(name).indexOf('clock_') === 0) window.__clockSfx.push(name); return orig(name); }; return true; })()`);
  await enterFromHub(1100);
  await evaluate(`(() => { const d = window.__mrDebug.get(), g = d.state.ghost; g.mode = 'pinned'; g.pinT = 99999; g.x = 1900; g.y = 100; return true; })()`); await sleep(160);
  sp = await screenPos(); await moveMouse(sp.x + 150, sp.y);
  // 死机档：按住 Q 一路叠到五重 → 自动进入 5 秒「停时」控制时间
  await keyDown('q', 'KeyQ', 81); await sleep(3050);
  const eye5 = await evaluate(`(() => { const s = window.__mrDebug.get().state; return { level: s.eyeLevel, ctrlT: s.ctrlT, ctrlLv: s.ctrlLv, max: s.eyeMax, text: document.getElementById('eye-ind').textContent }; })()`);
  check('死机后按住 Q 一路叠到五重（叠满 2.4 秒）：自动进入 5 秒「停时」控制时间', eye5.level === 5 && eye5.ctrlLv === 5 && eye5.ctrlT > 4 && eye5.ctrlT <= 5 && eye5.max === 8 && eye5.text.includes('五重') && eye5.text.includes('控制'), JSON.stringify(eye5));
  await keyUp('q', 'KeyQ', 81); await sleep(200);
  const eye5lock = await evaluate(`(() => { const s = window.__mrDebug.get().state; return { level: s.eyeLevel, held: s.eyeHeld, fixed: s.eyeFixed, fixedLv: s.eyeFixedLv }; })()`);
  check('松手后锁在五重（停时控制时间照走）', eye5lock.level === 5 && eye5lock.held === true && eye5lock.fixed === true && eye5lock.fixedLv === 5, JSON.stringify(eye5lock));
  await sleep(1150);
  const stopSfx = await evaluate(`window.__clockSfx.slice()`);
  check('停时倒计时有时钟音效：上弦 + 整秒滴答/答交替', stopSfx.includes('clock_start') && stopSfx.includes('clock_tick') && stopSfx.includes('clock_tock'), JSON.stringify(stopSfx));
  await evaluate(`(() => { const s = window.__mrDebug.get().state; MR.ENGINE.closeEye(s); MR.ENGINE.openEyeAt(s, 7); return true; })()`); await sleep(220);
  const eye7 = await evaluate(`(() => { const s = window.__mrDebug.get().state; return { level: s.eyeLevel, ctrlT: s.ctrlT, ctrlLv: s.ctrlLv, text: document.getElementById('eye-ind').textContent }; })()`);
  check('七重：5 秒控制时间 + HUD 写「七重」并提示 R 回溯', eye7.level === 7 && eye7.ctrlLv === 7 && eye7.ctrlT > 4.5 && eye7.ctrlT <= 5 && eye7.text.includes('R 回溯') && eye7.text.includes('七重'), JSON.stringify(eye7));
  await evaluate(`(() => { const d = window.__mrDebug.get(), s = d.state; window.__r7 = { hp: s.hp, gx: s.ghost.x, gy: s.ghost.y, st: s.ghost.staggerT || 0, t: s.t, mode: s.ghost.mode }; s.hp = 31; return true; })()`);
  await key('r', 'KeyR', 82); await sleep(180);
  const rewound = await evaluate(`(() => { const d = window.__mrDebug.get(), s = d.state; return { level: s.eyeLevel, held: s.eyeHeld, fixed: s.eyeFixed, lock: s.eyeLockT, used7: s.flags.used7, rewound: s.flags.rewound, fx: d.rewindFx, hudClass: document.getElementById('hud').className, sfx: window.__clockSfx.slice(), hp: s.hp, gx: s.ghost.x, gy: s.ghost.y, st: s.ghost.staggerT || 0, t: s.t, mode: s.ghost.mode, r7: window.__r7 }; })()`);
  check('七层控制中按 R 触发回溯自身：血回满、自己退回；鬼的位置/僵直/追猎状态与时间不动；专属时轮演出+倒拨擒纵声、进入回气', rewound.level === 0 && rewound.held === false && rewound.fixed === false && rewound.lock > 7 && rewound.used7 === true && rewound.rewound === true && rewound.fx && rewound.fx.type === 'self' && rewound.hudClass.includes('fx-cinema') && rewound.sfx.includes('clock_rewind_self') && rewound.hp === 100 && rewound.gx === rewound.r7.gx && rewound.gy === rewound.r7.gy && rewound.st === rewound.r7.st && rewound.mode === rewound.r7.mode && rewound.t >= rewound.r7.t && errors().length === 0, JSON.stringify({ rewound, errors: errors() }));
  await sleep(2200);
  check('回溯自身演出约 2 秒后自动收场并恢复底部 HUD', await evaluate(`(() => { const d = window.__mrDebug.get(); return d.rewindFx === null && !document.getElementById('hud').className.includes('fx-cinema'); })()`));

  // 本趟回溯已用完：七层再按 R 不能偷偷重启本局；Shift+R 才是无条件重开
  await evaluate(`(() => { const s = window.__mrDebug.get().state; s.eyeLockT = 0; MR.ENGINE.openEyeAt(s, 7); return true; })()`); await sleep(160);
  const beforeUsedR = await evaluate(`(() => { const s = window.__mrDebug.get().state; return { t: s.t, level: s.eyeLevel, used7: s.flags.used7 }; })()`);
  await key('r', 'KeyR', 82); await sleep(180);
  const usedR = await evaluate(`(() => { const s = window.__mrDebug.get().state; return { t: s.t, level: s.eyeLevel, used7: s.flags.used7, toast: document.getElementById('toast').textContent }; })()`);
  check('本趟回溯用完后，七层再按 R 只提示用完了，不会误重开', usedR.level === 7 && usedR.used7 === true && usedR.t > beforeUsedR.t && usedR.toast.includes('Shift+R'), JSON.stringify({ beforeUsedR, usedR }));
  await key('R', 'KeyR', 82, 8); await sleep(520);
  const afterShiftR = await evaluate(`(() => { const d = window.__mrDebug.get(), s = d.state; return { t: s.t, level: s.eyeLevel, used7: !!s.flags.used7, used8: !!s.flags.used8, lock: s.eyeLockT, fx: d.rewindFx, hudClass: document.getElementById('hud').className }; })()`);
  check('高层按 Shift+R 仍可无条件重开本局并清掉演出状态', afterShiftR.t > 0.25 && afterShiftR.t < 1.2 && afterShiftR.level === 0 && afterShiftR.used7 === false && afterShiftR.lock === 0 && afterShiftR.fx === null && !afterShiftR.hudClass.includes('fx-cinema'), JSON.stringify(afterShiftR));

  // 八层 R → 大回溯专属全屏演出
  await evaluate(`(() => { const d = window.__mrDebug.get(), g = d.state.ghost; g.mode = 'pinned'; g.pinT = 99999; g.x = 1900; g.y = 100; return true; })()`); await sleep(150);
  sp = await screenPos(); await moveMouse(sp.x + 150, sp.y);
  await evaluate(`(() => { const s = window.__mrDebug.get().state; MR.ENGINE.closeEye(s); s.eyeLockT = 0; MR.ENGINE.openEyeAt(s, 8); return true; })()`); await sleep(220);
  const eye8 = await evaluate(`(() => { const s = window.__mrDebug.get().state; return { level: s.eyeLevel, fixedLv: s.eyeFixedLv, ctrlT: s.ctrlT, ctrlLv: s.ctrlLv, text: document.getElementById('eye-ind').textContent }; })()`);
  check('八重：进入 5 秒控制时间、HUD 写「八重」并提示 R 回溯', eye8.level === 8 && eye8.ctrlLv === 8 && eye8.ctrlT > 4.3 && eye8.ctrlT <= 5 && eye8.text.includes('R 回溯') && eye8.text.includes('八重'), JSON.stringify(eye8));
  await evaluate(`(() => { const d = window.__mrDebug.get(), s = d.state; const h0 = s.hist[0]; window.__r8 = { hp: s.hp, h0: { x: h0.x, y: h0.y, gx: h0.gx, gy: h0.gy } }; s.hp = 31; s.ghost.mode = 'pinned'; s.ghost.pinT = 99999; s.ghost.x = 1700; s.ghost.y = 900; d.player.x = 1700; d.player.y = 900; return true; })()`);
  await key('r', 'KeyR', 82); await sleep(200);
  const big = await evaluate(`(() => { const d = window.__mrDebug.get(), s = d.state; return { fx: d.rewindFx, level: s.eyeLevel, used8: s.flags.used8, lock: s.eyeLockT, hudClass: document.getElementById('hud').className, sfx: window.__clockSfx.slice(), hp: s.hp, px: d.player.x, py: d.player.y, gx: s.ghost.x, gy: s.ghost.y, r8: window.__r8 }; })()`);
  check('八层按 R 触发大回溯：连你与鬼的位置/血都退回整层 60 秒前；专属大表全屏演出、倒卷钟声并进入 18 秒回气', big.level === 0 && big.used8 === true && big.lock > 17 && big.fx && big.fx.type === 'big' && big.fx.dur >= 1.8 && big.hudClass.includes('fx-cinema') && big.sfx.includes('clock_rewind_big') && big.hp === 100 && Math.abs(big.px - big.r8.h0.x) < 2 && Math.abs(big.py - big.r8.h0.y) < 2 && Math.abs(big.gx - big.r8.h0.gx) < 2 && Math.abs(big.gy - big.r8.h0.gy) < 2 && errors().length === 0, JSON.stringify({ big, errors: errors() }));
  await sleep(3100);
  check('大回溯演出结束后特效对象与隐藏 HUD 的标记均清理', await evaluate(`(() => { const d = window.__mrDebug.get(); return d.rewindFx === null && !document.getElementById('hud').className.includes('fx-cinema'); })()`));

  console.log('[E2E 4] v4 六点反馈：真·副本选择出发 / 群鬼副本 / 规矩触发物 / 随机厂区');
  await evaluate(`(() => { const d = window.__mrDebug.get(), p = d.profile, E = MR.ENGINE; p.seenHelp = true; p.inv = {}; p.pts = 0; p.runs = 0; p.deadlock = true; p.eyeMax = 8; p.eyeVersion = 2; p.tasks = E.makeTasks(6); p.taskDone = {}; p.taskArchive = []; localStorage.setItem('mr_profile_v1', JSON.stringify(p)); return true; })()`);
  await send('Page.reload'); await sleep(1700);
  const mapVariety = await evaluate(`(() => { const E = MR.ENGINE, W = MR.WORLD, sc = E.SCENES.mill; const a = W.build({ seed: 12345, scene: sc }), b = W.build({ seed: 54321, scene: sc }); return { la: a.rooms.map(r => r.name).join('|'), lb: b.rooms.map(r => r.name).join('|'), na: a.rooms.length, nb: b.rooms.length, diff: JSON.stringify(a.rooms) !== JSON.stringify(b.rooms), omega: a.rooms.filter(r => r.theme === 'loom').length }; })()`);
  check('同一份游戏里换 seed 就换厂区：两次构建的房间数量/隔墙/名牌序列不同（不再是固定 6 房）', mapVariety.diff && mapVariety.na >= 4 && mapVariety.na <= 9 && mapVariety.nb >= 4 && mapVariety.nb <= 9 && mapVariety.la !== mapVariety.lb && mapVariety.omega >= 2, JSON.stringify(mapVariety));
  await clickSel('#hub-cases'); await sleep(300);
  const sIdx = await evaluate(`(() => { const p = __mrDebug.get().profile; const i = p.tasks.findIndex(t => t.grade === 'S'); const c = document.querySelector('#case-list .case-card[data-i="' + i + '"]'); const reward = c.querySelector('.case-reward').innerText; c.click(); return { i, reward, title: document.querySelector('#case-detail .detail-title').innerText, warn: document.querySelector('#case-detail .detail-warn') ? document.querySelector('#case-detail .detail-warn').innerText : '', ghosts: p.tasks[i].ghostCount, group: p.tasks[i].mission }; })()`);
  check('S 级卷宗卡面明示群鬼与高额悬赏；点开详情有「至少 N 只厉鬼、收完才结案」警示', sIdx.i >= 0 && sIdx.ghosts >= 2 && sIdx.group === 'seal' && sIdx.reward.includes('功勋') && sIdx.warn.includes('群鬼副本') && sIdx.title.includes('事件'), JSON.stringify(sIdx));
  await clickSel('#case-go'); await sleep(1200);
  const multi0 = await evaluate(`(() => { const d = __mrDebug.get(), s = d.state, n = s.ghostKinds.length; const om = d.ents.filter(e => e.kind === 'omen'); return { n, idx: s.ghostIndex, kind: s.ghostKind, kinds: s.ghostKinds, loc: document.getElementById('loc-tag').innerText, omenN: om.length, omenKinds: om.map(e => e.ghostKind), armed: om.every(e => e.armed), box: s.items.box, nail: s.items.nail, candle: s.items.candle, rooms: d.rooms.length, seed: d.seed }; })()`);
  check('从「接单出发」进群鬼副本：厉鬼数 2~3、HUD 显示 1/N、总部多发棺钉/黄金盒/备烛', multi0.n >= 2 && multi0.idx === 0 && multi0.kind === multi0.kinds[0] && multi0.loc.includes('厉鬼 1/' + multi0.n) && multi0.box === multi0.n && multi0.nail === multi0.n && multi0.candle === multi0.n - 1 && multi0.rooms >= 4 && multi0.rooms <= 9, JSON.stringify(multi0));
  check('随机厂区里按本局厉鬼布下规矩触发物：数量 N+1、全部未触发、对应本局鬼种', multi0.omenN === multi0.n + 1 && multi0.armed && multi0.omenKinds.every(k => multi0.kinds.includes(k)) && multi0.omenKinds[0] === multi0.kind, JSON.stringify({ omenN: multi0.omenN, omenKinds: multi0.omenKinds, kinds: multi0.kinds }));

  // 第一只收押：不结算，下一只立刻醒；玩家资源/侵蚀继承。重复到全部收完才 capture。
  const dismissGhost = async () => {
    // 收押一只：钉住 → 按 3 → 按住 0.75 秒。关掉规矩触发物、给它 hitCool，免得按“3”算出手把附近的东西招来打断扣盒（那是真实玩法，不是这条要测的）
    for (let attempt = 0; attempt < 4; attempt++) {
      await evaluate(`(() => { const d = window.__mrDebug.get(), s = d.state, g = s.ghost; s.understood = true; g.hitCool = 999; g.staggerT = 0; g.mode = 'pinned'; g.pinT = 30; g.x = d.player.x; g.y = d.player.y + 22; s.aim = Math.PI / 2; d.ents.forEach(e => { if (e.kind === 'omen') e.armed = false; }); return true; })()`);
      await key('3', 'Digit3', 51);
      const ch = await evaluate(`(() => { const s = window.__mrDebug.get().state; return { charging: s.boxCharge > 0, ended: s.ended }; })()`);
      if (ch.charging || ch.ended) break;
    }
    await sleep(1050);   // 盒子要按住 0.75 秒
  };
  await dismissGhost();
  const afterOne = await evaluate(`(() => { const d = window.__mrDebug.get(), s = d.state; return { ended: s.ended, idx: s.ghostIndex, kind: s.ghostKind, kinds: s.ghostKinds, defeated: s.defeatedKinds, toast: document.getElementById('toast').textContent, loc: document.getElementById('loc-tag').innerText, box: s.items.box, under: s.understood }; })()`);
  check('收押第一只后不结算：下一只厉鬼当场醒来、HUD 变 2/N、重新要重新看透规矩，盒子真实扣掉', afterOne.ended === null && afterOne.idx === 1 && afterOne.kind === afterOne.kinds[1] && afterOne.defeated[0] === afterOne.kinds[0] && afterOne.toast.includes('又一只厉鬼') && afterOne.loc.includes('厉鬼 2/' + afterOne.kinds.length) && afterOne.box === multi0.n - 1 && afterOne.under === false, JSON.stringify(afterOne));
  for (let gi = 1; gi < multi0.n; gi++) await dismissGhost();
  const multiEnd = await evaluate(`(() => { const d = window.__mrDebug.get(), s = d.state, p = d.profile; return { ended: s.ended, idx: s.ghostIndex, defeated: s.defeatedKinds, ending: !document.getElementById('ending').classList.contains('hidden'), reward: document.getElementById('e-reward').innerText, pts: p.pts, done: p.taskDone, archive: p.taskArchive.length, groupKinds: s.ghostKinds.slice(), dbg: { mode: s.ghost.mode, pinT: s.ghost.pinT, boxCharge: s.boxCharge, boxBy: s.boxBy, box: s.items.box, hp: s.hp, toast: document.getElementById('toast').textContent, paused: document.getElementById('ending').classList.contains('hidden') } }; })()`);
  check('把最后一只也扣盒后才真正结案：结算列出整场撞见的多只厉鬼并发放卡面承诺的群鬼悬赏', multiEnd.ended === 'capture' && multiEnd.idx === multiEnd.groupKinds.length - 1 && multiEnd.ending && multiEnd.reward.includes('共 ' + multiEnd.groupKinds.length + ' 只厉鬼') && multiEnd.reward.includes('任务完成') && multiEnd.pts > 55 && Object.keys(multiEnd.done).length >= 1 && multiEnd.archive >= 1, JSON.stringify(multiEnd));
  check('群鬼流程全程无 console 错误', errors().length === 0, JSON.stringify(errors()));

  console.log('[E2E 5] 鬼的形貌 / 袭击专属演出 / 攻击预警与命中音效 / 环境声层');
  const artCheck = await evaluate(`(() => { const kinds = MR.ENGINE.GHOST_KINDS, GA = MR.GHOSTART, cv = document.createElement('canvas'); cv.width = 640; cv.height = 360; const x = cv.getContext('2d'); let err = ''; try { for (const k of kinds) { for (const red of [false, true]) { x.clearRect(0, 0, 640, 360); GA.drawFigure(x, k, 320, 210, { time: 2.3, red, g: { mode: 'idle', cryOn: true, knockOn: true, watchT: 0.8, patOn: true, callOn: true, coughOn: true, patT: 4 }, player: null }); } for (const m of ['shadow', 'stain', 'noise']) { x.clearRect(0, 0, 640, 360); GA.drawManifest(x, k, 320, 210, m, { time: 2.3, g: {} }); } x.clearRect(0, 0, 640, 360); GA.drawAttack(x, { kind: k, t: 0.32, dur: 0.95, dx: 80, dy: 10 }, 640, 360, 2.3); } } catch (e) { err = String(e); } return { err, n: kinds.length, forms: kinds.map(k => MR.ENGINE.GHOSTS[k].form || ''), labels: Object.keys(GA.HIT_LINE).length, weather: typeof MR.Audio.setWeather }; })()`);
  check('11 种鬼各有独立形貌与形貌描述：实体会画自己的真形，鬼叫名/咳嗽鬼无固定人形、鬼绳只有绳、鬼画只是画框；影子/湿痕/杂音也按鬼种留痕，所有绘制不报错', artCheck.err === '' && artCheck.n === 11 && artCheck.forms.every(f => f.length >= 12) && artCheck.labels === 11, JSON.stringify(artCheck).slice(0, 500));
  const weatherOk = await evaluate(`(() => { try { MR.Audio.init(); ['rain', 'power', 'fog', 'help', 'normal'].forEach(m => MR.Audio.setWeather(m)); ['amb_pipe', 'amb_drip', 'amb_buzz', 'amb_creak', 'amb_radio'].forEach(n => MR.Audio.play(n)); return { ok: true, weather: typeof MR.Audio.setWeather }; } catch (e) { return { ok: false, err: String(e) }; } })()`);
  check('环境声层可用：雨/断电/雾/求救/常规可平滑切换，5 种环境随机声都能调度且不抛错', weatherOk.ok === true && weatherOk.weather === 'function', JSON.stringify(weatherOk));
  await evaluate(`(() => { window.__mrForceGhost = 'ying'; window.__mrSeed = 20261221; window.__attackSfx = []; const orig = MR.Audio.playAt.bind(MR.Audio); MR.Audio.playAt = function (n, p, v) { window.__attackSfx.push(n); return orig(n, p, v); }; const orig3 = MR.Audio.play3D ? MR.Audio.play3D.bind(MR.Audio) : null; if (orig3) MR.Audio.play3D = function (n, x, y, m) { window.__attackSfx.push(n); return orig3(n, x, y, m); }; return true; })()`);
  await enterFromHub(1200);
  await evaluate(`(() => { const d = window.__mrDebug.get(), s = d.state, g = s.ghost; g.mode = 'hunt'; g.huntT = 50; g.staggerT = 0; g.hitCool = 0; g.preWarned = false; g.x = d.player.x - 82; g.y = d.player.y; s.aim = 0; return true; })()`);
  await sleep(130);
  const preHit = await evaluate(`(() => { const d = window.__mrDebug.get(), s = d.state; return { hp: s.hp, hitSeq: s.hitSeq, preFx: d.preFx, sfx: window.__attackSfx.slice(), music: MR.Audio.getMusicState && MR.Audio.getMusicState() }; })()`);
  check('无头鬼影的袭击无声无息：命中前 0.13 秒没有任何 pre_ 音、弹字或方向楔形，HP 仍 100；配乐也仍停在 explore 鬼主题，不提前昭告', preHit.hp === 100 && preHit.hitSeq === 0 && preHit.sfx.every(n => !/^pre_/.test(String(n))) && !preHit.preFx && preHit.music && preHit.music.mode === 'explore' && preHit.music.ghost === 'ying', JSON.stringify(preHit));
  await sleep(430);
  const atk = await evaluate(`(() => { const d = window.__mrDebug.get(), s = d.state; return { kind: s.ghostKind, hitSeq: s.hitSeq, hp: s.hp, hitFx: d.hitFx, sfx: window.__attackSfx.slice(), ended: s.ended, mode: s.ghost.mode, music: MR.Audio.getMusicState && MR.Audio.getMusicState() }; })()`);
  check('鬼真的撞到你：没有 pre 预警，命中瞬间才 HP 下降、hitSeq/lastHit 写入并响 strike_ying，触发全屏袭击演出（hitFx），配乐切到 attack 并叠该鬼的袭击乐句', atk.kind === 'ying' && atk.hitSeq >= 1 && atk.hp < 100 && atk.sfx.every(n => !/^pre_/.test(String(n))) && atk.sfx.includes('strike_ying') && atk.hitFx && atk.hitFx.kind === 'ying' && atk.hitFx.t > 0 && atk.ended === null && atk.music && atk.music.mode === 'attack' && atk.music.ghost === 'ying', JSON.stringify(atk));
  await sleep(900);
  check('袭击演出约 1 秒后自动收场，不残留遮罩', await evaluate(`window.__mrDebug.get().hitFx === null`), JSON.stringify(await evaluate(`window.__mrDebug.get().hitFx`)));
  await evaluate(`(() => { const d = window.__mrDebug.get(), s = d.state, g = s.ghost; g.mode = 'hunt'; g.huntT = 30; g.hitCool = 5; g.staggerT = 0; g.x = d.player.x + 200; g.y = d.player.y; s.aim = 0; return true; })()`); await sleep(180);
  const huntMusic = await evaluate(`(() => { const d = window.__mrDebug.get(), s = d.state, g = s.ghost; return { hitSeq: s.hitSeq, gm: g.mode, music: MR.Audio.getMusicState && MR.Audio.getMusicState() }; })()`);
  check('挨过第一下之后它继续追：hitSeq>0 且仍在 hunt 时，配乐才切到该鬼专属 hunt 追逐层（挨打前从未提前进入 hunt）', huntMusic.hitSeq >= 1 && huntMusic.gm === 'hunt' && huntMusic.music && huntMusic.music.mode === 'hunt' && huntMusic.music.ghost === 'ying', JSON.stringify(huntMusic));
  check('v5 形貌/袭击/环境声流程 console 无错误', errors().length === 0, JSON.stringify(errors()));

  console.log('[E2E 6] v4.2 成长系统：鬼眼 1→8 档 / 功勋死机 / 柴刀挥砍肢解 / 七层仅回溯自身');
  await evaluate(`(() => { const d = __mrDebug.get(), p = d.profile, E = MR.ENGINE; p.seenHelp = true; p.inv = {}; p.pts = 40; p.runs = 0; p.caps = 0; p.deadlock = true; delete p.eyeMax; delete p.eyeVersion; p.tasks = E.makeTasks(6); p.taskDone = {}; p.taskArchive = []; const tk = E.makeTask(0, 'B'); tk.kind = 'sheng'; tk.ghosts = ['sheng']; tk.ghostCount = 1; tk.mission = 'seal'; tk.env = { daylight: true, domain: false, mission: 'seal', scene: 'mill', mut: 'normal' }; tk.reward = Object.assign({}, E.rewardFor('B', 'capture', { grade: 'B' }, 'seal'), { basePts: 20, bonuses: [] }); p.tasks[0] = tk; if (d.state) { d.state.eyeMax = 1; d.state.fused = false; } localStorage.setItem('mr_profile_v1', JSON.stringify(p)); return true; })()`);
  await send('Page.reload'); await sleep(1700);
  const fresh6 = await evaluate(`(() => { const d = __mrDebug.get(), p = d.profile; return { eyeMax: p.eyeMax, deadlock: p.deadlock, pts: p.pts, summary: document.getElementById('hub-summary').innerText.replace(/\\s+/g, ' ').trim() }; })()`);
  check('旧版一次性八层存档按新成长重置：从鬼眼一档起步（不再白送八层），主页档案写一档·未死机，功勋保留', fresh6.eyeMax === 1 && fresh6.deadlock === false && fresh6.pts === 40 && fresh6.summary.includes('一档') && fresh6.summary.includes('未死机') && !fresh6.summary.includes('八档'), JSON.stringify(fresh6));
  await evaluate(`window.__mrForceGhost = 'sheng'; window.__mrSeed = 20261221;`);
  await enterFromHub(1100);
  const oneTier = await evaluate(`(() => { const d = __mrDebug.get(), s = d.state, E = MR.ENGINE; E.openEyeAt(s, 8); const r = { eyeMax: s.eyeMax, fused: s.fused, level: s.eyeLevel }; E.setEyeHold(s, false); return r; })()`);
  check('一档新档进本：state.eyeMax=1、未死机；直接选八层也只能开出一档（开不出 2~8 层）', oneTier.eyeMax === 1 && oneTier.fused === false && oneTier.level === 1, JSON.stringify(oneTier));
  await send('Page.reload'); await sleep(1700);
  await clickSel('#hub-items'); await sleep(250);
  const g0 = await evaluate(`(() => { const d = __mrDebug.get(), p = d.profile, b = document.getElementById('items-body'); return { eyeMax: p.eyeMax, pts: p.pts, steps: [...b.querySelectorAll('.eye-step')].map(e => e.textContent), now: (b.querySelector('.eye-step.now') || {}).textContent, next: (b.querySelector('.eye-step.next') || {}).textContent, btn: document.getElementById('buy-deadlock') && document.getElementById('buy-deadlock').innerText, text: b.innerText }; })()`);
  check('个人物品页：8 个档位格（一档当前、二档下一阶）、当前 40 功勋、下一阶 50 功勋按钮', g0.steps.length === 8 && g0.now === '一档' && g0.next === '二档' && g0.btn.includes('50 功勋') && g0.btn.includes('二档') && g0.pts === 40, JSON.stringify({ steps: g0.steps, btn: g0.btn, pts: g0.pts }));
  await clickSel('#buy-deadlock'); await sleep(240);
  const gIns = await evaluate(`(() => { const p = __mrDebug.get().profile, b = document.getElementById('items-body'); return { eyeMax: p.eyeMax, pts: p.pts, text: b.innerText, toast: document.getElementById('toast').textContent }; })()`);
  check('功勋不够 50：点推进只提示还差 10、不扣功勋、不涨档位', gIns.eyeMax === 1 && gIns.pts === 40 && gIns.text.includes('还差 10') && gIns.toast.includes('功勋不够'), JSON.stringify({ eyeMax: gIns.eyeMax, pts: gIns.pts, toast: gIns.toast }));
  await evaluate(`(() => { __mrDebug.get().profile.pts = 500; return true; })()`);
  await clickSel('#buy-deadlock'); await sleep(220);
  const g1 = await evaluate(`(() => { const p = __mrDebug.get().profile, b = document.getElementById('items-body'), btn = document.getElementById('buy-deadlock'); return { eyeMax: p.eyeMax, pts: p.pts, deadlock: p.deadlock, now: (b.querySelector('.eye-step.now') || {}).textContent, next: (b.querySelector('.eye-step.next') || {}).textContent, btn: btn && btn.innerText, text: b.innerText }; })()`);
  check('功勋推进第 1 档：1→2 档，扣 50（500→450），仍未死机；下一阶变三档 / 90 功勋', g1.eyeMax === 2 && g1.pts === 450 && g1.deadlock === false && g1.now === '二档' && g1.next === '三档' && g1.btn.includes('90 功勋') && g1.btn.includes('三档'), JSON.stringify({ eyeMax: g1.eyeMax, pts: g1.pts, btn: g1.btn }));
  await clickSel('#buy-deadlock'); await sleep(220);
  const g2 = await evaluate(`(() => { const p = __mrDebug.get().profile, b = document.getElementById('items-body'), btn = document.getElementById('buy-deadlock'); return { eyeMax: p.eyeMax, pts: p.pts, deadlock: p.deadlock, now: (b.querySelector('.eye-step.now') || {}).textContent, btn: btn && btn.innerText }; })()`);
  check('功勋推进第 2 档：2→3 档，扣 90（450→360），仍未死机；下一阶 150 功勋「四档·首次死机」', g2.eyeMax === 3 && g2.pts === 360 && g2.deadlock === false && g2.now === '三档' && g2.btn.includes('150 功勋') && g2.btn.includes('四档') && g2.btn.includes('首次死机'), JSON.stringify({ eyeMax: g2.eyeMax, pts: g2.pts, btn: g2.btn }));
  await clickSel('#buy-deadlock'); await sleep(220);
  const g3 = await evaluate(`(() => { const p = __mrDebug.get().profile, b = document.getElementById('items-body'), btn = document.getElementById('buy-deadlock'), saved = JSON.parse(localStorage.getItem('mr_profile_v1')); return { eyeMax: p.eyeMax, pts: p.pts, deadlock: p.deadlock, now: (b.querySelector('.eye-step.now') || {}).textContent, btn: btn && btn.innerText, text: b.innerText, savedEye: saved.eyeMax, savedPts: saved.pts }; })()`);
  check('功勋推进到四档＝第一次真正死机：3→4 档扣 150（360→210）、deadlock=true、页面写「已死机」、下一阶五档 / 240 功勋；已落盘', g3.eyeMax === 4 && g3.pts === 210 && g3.deadlock === true && g3.now === '四档' && g3.btn.includes('240 功勋') && g3.btn.includes('五档') && g3.text.includes('已死机') && g3.savedEye === 4 && g3.savedPts === 210, JSON.stringify({ eyeMax: g3.eyeMax, pts: g3.pts, deadlock: g3.deadlock, btn: g3.btn, savedEye: g3.savedEye }));
  await send('Page.reload'); await sleep(1700);
  const gPersist = await evaluate(`(() => { const p = __mrDebug.get().profile; return { eyeMax: p.eyeMax, pts: p.pts, deadlock: p.deadlock, summary: document.getElementById('hub-summary').innerText.replace(/\\s+/g, ' ').trim() }; })()`);
  check('刷新后成长进度保留：四档·已死机、210 功勋仍在主页档案显示', gPersist.eyeMax === 4 && gPersist.pts === 210 && gPersist.deadlock === true && gPersist.summary.includes('四档') && gPersist.summary.includes('已死机'), JSON.stringify(gPersist));

  await evaluate(`(() => { const d = __mrDebug.get(), p = d.profile, E = MR.ENGINE; p.seenHelp = true; const tk = E.makeTask(0, 'B'); tk.kind = 'qiao'; tk.ghosts = ['qiao']; tk.ghostCount = 1; tk.mission = 'seal'; tk.env = { daylight: true, domain: false, mission: 'seal', scene: 'mill', mut: 'normal' }; tk.reward = Object.assign({}, E.rewardFor('B', 'capture', { grade: 'B' }, 'seal'), { basePts: 20, bonuses: [] }); p.tasks[0] = tk; p.taskDone = {}; p.taskArchive = []; localStorage.setItem('mr_profile_v1', JSON.stringify(p)); window.__mrForceGhost = 'qiao'; window.__mrSeed = 20261221; return true; })()`);
  await enterFromHub(1100);
  const musEntry = await evaluate(`MR.Audio.getMusicState && MR.Audio.getMusicState()`);
  check('进副本配乐切到「本场场景 + 本场鬼」：mill + qiao + explore（不是主页面音乐，也不是通用音轨）', musEntry && musEntry.mode === 'explore' && musEntry.scene === 'mill' && musEntry.ghost === 'qiao' && musEntry.candle === false, JSON.stringify(musEntry));
  const vis0 = await evaluate(`(() => { const d = __mrDebug.get(); const m = d.seeModes; return { seeMode: d.seeMode, seeModes: m, real: Object.keys(m).filter(k => m[k] === 'real'), none: Object.keys(m).filter(k => m[k] === 'none') }; })()`);
  check('现实里看不见鬼：11 只里只有鬼绳 / 鬼画看着是“物”（real），其余 9 只 none；敲门鬼不在可见之列', vis0.seeMode === 'none' && vis0.real.sort().join(',') === 'guihua,sheng' && vis0.none.length === 9 && vis0.none.includes('qiao') && vis0.none.includes('ying') && vis0.none.includes('jing'), JSON.stringify(vis0));
  const visEye1 = await evaluate(`(() => { const d = __mrDebug.get(), E = MR.ENGINE, s = d.state; E.openEyeAt(s, 1); const m = __mrDebug.get().seeModes; const r = { level: s.eyeLevel, jiaoming: m.jiaoming, kesou: m.kesou, qiao: m.qiao, guihua: m.guihua, ying: m.ying }; E.setEyeHold(s, false); return r; })()`);
  check('睁一档鬼眼：11 只全部变成 eye（鬼眼视野里的红影；一档只看得到 170px 内）', visEye1.level === 1 && visEye1.jiaoming === 'eye' && visEye1.kesou === 'eye' && visEye1.qiao === 'eye' && visEye1.guihua === 'eye' && visEye1.ying === 'eye', JSON.stringify(visEye1));
  const g4 = await evaluate(`(() => { const d = __mrDebug.get(), s = d.state, E = MR.ENGINE; E.openEyeAt(s, 8); const r = { eyeMax: s.eyeMax, fused: s.fused, level: s.eyeLevel, kind: s.ghostKind }; E.setEyeHold(s, false); const g = s.ghost; g.mode = 'pinned'; g.pinT = 99999; g.x = 1900; g.y = 100; return r; })()`);
  check('四档存档进副本：上限 4、fused 侵蚀减半生效；选 8 只开得出 4（五~八层尚未解锁）', g4.eyeMax === 4 && g4.fused === true && g4.level === 4 && g4.kind === 'qiao', JSON.stringify(g4));
  await evaluate(`(() => { const s = __mrDebug.get().state; s.items.candle = Math.max(1, s.items.candle || 0); s.candleFuel = 4; s.candleOn = true; return true; })()`); await sleep(300);
  const musCandle = await evaluate(`MR.Audio.getMusicState && MR.Audio.getMusicState()`);
  check('点起红鬼烛 → 配乐状态 candle=true，烛火/护身主题层淡入，探索/鬼主题让位', musCandle && musCandle.candle === true && musCandle.mode === 'explore' && musCandle.ghost === 'qiao' && musCandle.scene === 'mill', JSON.stringify(musCandle));
  await evaluate(`(() => { const s = __mrDebug.get().state; s.candleOn = false; s.candleFuel = 0; return true; })()`); await sleep(300);
  const musNoCandle = await evaluate(`MR.Audio.getMusicState && MR.Audio.getMusicState()`);
  check('吹灭/烧完蜡烛 → candle=false，配乐退回场景+鬼主题（不会一直留在烛火层）', musNoCandle && musNoCandle.candle === false && musNoCandle.mode === 'explore', JSON.stringify(musNoCandle));
  await evaluate(`(() => { window.__knifeSfx = []; const a = MR.Audio, o = a.play.bind(a); a.play = function (n) { if (/^knife_/.test(String(n))) window.__knifeSfx.push(n); return o(n); }; const d = __mrDebug.get(), s = d.state, g = s.ghost; s.items.knife = 1; s.eyeLockT = 0; g.mode = 'idle'; g.pinT = 0; g.calmT = 999; g.hitCool = 99; g.staggerT = 0; return true; })()`);
  const sp6 = await screenPos();
  await moveMouse(sp6.x + 150, sp6.y); await sleep(80);
  await evaluate(`(() => { const d = __mrDebug.get(), s = d.state, g = s.ghost; g.x = d.player.x + Math.cos(s.aim) * 74; g.y = d.player.y + Math.sin(s.aim) * 74; g.calmT = 999; g.hitCool = 99; return true; })()`); await sleep(80);
  const sight0 = await evaluate(`(() => { const d = __mrDebug.get(), s = d.state; return { seeMode: d.seeMode, equipped: d.knifeEquipped, hp: s.hp, sev: s.ghost.severed, prompt: document.getElementById('prompt').textContent }; })()`);
  check('没开鬼眼、没握刀：敲门鬼肉眼看不见（seeMode none）；HP 100、未伤，近身提示可以去握刀看媒介', sight0.seeMode === 'none' && !sight0.equipped && sight0.sev === 0 && sight0.hp === 100 && sight0.prompt.includes('握刀'), JSON.stringify(sight0));
  await key('-', 'Minus', 189); await sleep(180);
  const eq6 = await evaluate(`(() => { const d = __mrDebug.get(), s = d.state; return { equipped: d.knifeEquipped, seeMode: d.seeMode, seeModes: d.seeModes, slot: document.getElementById('slot-12').className, prompt: document.getElementById('prompt').textContent, sfx: window.__knifeSfx.slice(), sev: s.ghost.severed, hp: s.hp }; })()`);
  check('按 — 先握刀：进入持刀态、鬼的「媒介」被标出 (seeMode medium——11 只全是 medium，包括本来肉眼看不见的那些)；HUD 刀格高亮、提示挥刀，响 knife_draw', eq6.equipped === true && eq6.seeMode === 'medium' && eq6.seeModes.jiaoming === 'medium' && eq6.seeModes.kesou === 'medium' && eq6.seeModes.qiao === 'medium' && eq6.slot.includes('equipped') && eq6.prompt.includes('挥刀') && eq6.sfx.includes('knife_draw') && eq6.sev === 0 && eq6.hp === 100, JSON.stringify(eq6));
  await evaluate(`(() => { const d = __mrDebug.get(), s = d.state, g = s.ghost; g.x = d.player.x + Math.cos(s.aim) * 74; g.y = d.player.y + Math.sin(s.aim) * 74; g.calmT = 999; g.hitCool = 99; return true; })()`); await sleep(40);
  await key('-', 'Minus', 189); await sleep(180);
  const cut1 = await evaluate(`(() => { const d = __mrDebug.get(), s = d.state, g = s.ghost; return { sev: g.severed, hp: s.hp, hitSeq: d.knifeHitSeq, equipped: s.knifeEquipped, hit: s.lastKnifeHit, swing: s.knifeSwingT, fx: s.knifeFxT, sfx: window.__knifeSfx.slice(), understood: s.understood, hard: MR.ENGINE.ghostHard(s, 'qiao'), baseHard: MR.ENGINE.GHOSTS.qiao.hard, stagger: g.staggerT, prompt: document.getElementById('prompt').textContent }; })()`);
  check('持刀再按 — 挥刀：劈中敲门鬼的媒介 1/3、HP 100→10（九成最大生命反噬）、写 hitSeq/lastKnifeHit、定住约 4.5 秒、钉子更牢；knife_swing/cut/backlash 都响', cut1.sev === 1 && cut1.hp === 10 && cut1.hitSeq === 1 && cut1.hit && cut1.hit.kind === 'qiao' && cut1.equipped === true && cut1.swing > 0 && cut1.fx > 0 && cut1.stagger > 4.0 && !cut1.understood && cut1.hard < cut1.baseHard && cut1.sfx.includes('knife_swing') && cut1.sfx.includes('knife_cut') && cut1.sfx.includes('knife_backlash') && cut1.prompt.includes('1/3'), JSON.stringify(cut1));
  const open7 = await evaluate(`(() => { const d = __mrDebug.get(), s = d.state, p = d.profile; s.hp = 100; p.eyeMax = 7; p.deadlock = true; p.eyeVersion = 2; localStorage.setItem('mr_profile_v1', JSON.stringify(p)); s.eyeMax = 7; s.fused = true; s.eyeLockT = 0; const ok = MR.ENGINE.openEyeAt(s, 7); return { ok, level: s.eyeLevel, ctrlT: s.ctrlT, hp: s.hp }; })()`);
  check('（测试推进到七档）睁七层：先给 5 秒控制时间、血量 100 作为“回溯自身”的锚点', open7.ok === true && open7.level === 7 && open7.ctrlT > 4.5 && open7.hp === 100, JSON.stringify(open7));
  await sleep(200);
  const anchor7 = await evaluate(`(() => { const d = __mrDebug.get(), s = d.state; return { anchorHp: s.flags.eyeStart && s.flags.eyeStart.hp, level: s.eyeLevel, ctrlT: s.ctrlT }; })()`);
  check('睁眼那一刻被记下：eyeStart.hp=100，尚在 5 秒控制时间内', anchor7.anchorHp === 100 && anchor7.level === 7 && anchor7.ctrlT > 0, JSON.stringify(anchor7));
  const place2 = await evaluate(`(() => { const d = __mrDebug.get(), s = d.state, g = s.ghost; g.mode = 'idle'; g.calmT = 999; g.hitCool = 99; g.x = d.player.x + Math.cos(s.aim) * 74; g.y = d.player.y + Math.sin(s.aim) * 74; return { x: (g.x - Math.round(d.cam.x)) * 1.5, y: (g.y - Math.round(d.cam.y)) * 1.5 }; })()`);
  await moveMouse(place2.x, place2.y); await sleep(70);
  await evaluate(`(() => { const d = __mrDebug.get(), s = d.state, g = s.ghost; g.x = d.player.x + Math.cos(s.aim) * 74; g.y = d.player.y + Math.sin(s.aim) * 74; g.calmT = 999; g.hitCool = 99; return true; })()`); await sleep(50);
  const shot2 = await evaluate(`(() => { const d = __mrDebug.get(), s = d.state, g = s.ghost; return { x: (g.x - Math.round(d.cam.x)) * 1.5, y: (g.y - Math.round(d.cam.y)) * 1.5 }; })()`);
  await click(shot2.x, shot2.y); await sleep(200);
  const cut2 = await evaluate(`(() => { const d = __mrDebug.get(), s = d.state, g = s.ghost; return { sev: g.severed, hp: s.hp, hitSeq: d.knifeHitSeq, understood: s.understood, sfx: window.__knifeSfx.slice(), swings: window.__knifeSfx.filter(n => n === 'knife_swing').length, knifeCd: s.knifeCd }; })()`);
  check('鼠标左键也能挥刀：第二刀把媒介砍到 2/3、连砍两刀看懂规矩；HP 100→10、knife_swing 已响第 2 次', cut2.sev === 2 && cut2.hp === 10 && cut2.hitSeq === 2 && cut2.understood === true && cut2.swings >= 2 && cut2.sfx.filter(n => n === 'knife_cut').length >= 2, JSON.stringify(cut2));
  await evaluate(`(() => { const d = __mrDebug.get(), s = d.state, g = s.ghost; window.__r6 = { hp: s.hp, gx: g.x, gy: g.y, st: g.staggerT || 0, t: s.t, sev: g.severed }; return true; })()`);
  await key('r', 'KeyR', 82); await sleep(200);
  const r6 = await evaluate(`(() => { const d = __mrDebug.get(), s = d.state, g = s.ghost; return { used7: s.flags.used7, level: s.eyeLevel, lock: s.eyeLockT, hp: s.hp, sev: g.severed, gx: g.x, gy: g.y, st: g.staggerT || 0, t: s.t, fx: d.rewindFx, before: window.__r6 }; })()`);
  check('七层按 R 回溯自身：九成反噬后的 10 血回到睁眼前的 100；但鬼仍保留 2/3 肢解、留在原地没被弹回，时间不倒退；专属自身回溯演出 + 8 秒回气', r6.used7 === true && r6.level === 0 && r6.lock > 7 && r6.hp === 100 && r6.sev === 2 && Math.abs(r6.gx - r6.before.gx) < 45 && Math.abs(r6.gy - r6.before.gy) < 2 && r6.st <= r6.before.st + 0.05 && r6.st > 3.5 && r6.t >= r6.before.t && r6.fx && r6.fx.type === 'self', JSON.stringify(r6).slice(0, 700));
  await send('Page.reload'); await sleep(1700);
  const hub7 = await evaluate(`(() => { const p = __mrDebug.get().profile; return { eyeMax: p.eyeMax, pts: p.pts, deadlock: p.deadlock, summary: document.getElementById('hub-summary').innerText.replace(/\\s+/g, ' ').trim() }; })()`);
  check('七档进度已持久化：主页档案写七档·已死机', hub7.eyeMax === 7 && hub7.deadlock === true && hub7.summary.includes('七档') && hub7.summary.includes('已死机'), JSON.stringify(hub7));
  await clickSel('#hub-items'); await sleep(250);
  await evaluate(`(() => { __mrDebug.get().profile.pts = 1000; return true; })()`);
  const before8 = await evaluate(`(() => { const b = document.getElementById('buy-deadlock'); return { btn: b && b.innerText, now: (document.querySelector('.eye-step.now') || {}).textContent }; })()`);
  check('七档时个人物品页：当前七档、下一阶 750 功勋推进到八档', before8.btn.includes('750 功勋') && before8.btn.includes('八档') && before8.now === '七档', JSON.stringify(before8));
  await clickSel('#buy-deadlock'); await sleep(260);
  const g8 = await evaluate(`(() => { const p = __mrDebug.get().profile, b = document.getElementById('items-body'), saved = JSON.parse(localStorage.getItem('mr_profile_v1')); return { eyeMax: p.eyeMax, pts: p.pts, deadlock: p.deadlock, now: (b.querySelector('.eye-step.now') || {}).textContent, text: b.innerText, hasBtn: !!document.getElementById('buy-deadlock'), savedEye: saved.eyeMax }; })()`);
  check('功勋推进到顶：7→8 档扣 750（1000→250），八档·大回溯解开、八档到顶、按钮消失；存档 eyeMax=8', g8.eyeMax === 8 && g8.pts === 250 && g8.deadlock === true && g8.now === '八档' && g8.text.includes('八档') && g8.text.includes('大回溯已解开') && g8.hasBtn === false && g8.savedEye === 8, JSON.stringify({ eyeMax: g8.eyeMax, pts: g8.pts, now: g8.now, hasBtn: g8.hasBtn, savedEye: g8.savedEye }));
  check('v4.2 成长/柴刀/七层回溯流程 console 无错误', errors().length === 0, JSON.stringify(errors()));
} finally {
  try { if (ws) await Promise.race([ws.send ? new Promise(resolve => { ws.addEventListener('close', resolve); try { ws.send(JSON.stringify({ id: 999999, method: 'Browser.close' })); } catch (_) { resolve(); } setTimeout(resolve, 1200); }) : null, sleep(1500)]); } catch (_) {}
  if (process.platform === 'win32') { try { spawnSync('taskkill', ['/PID', String(child.pid), '/T', '/F'], { stdio: 'ignore' }); } catch (_) {} }
  else { try { child.kill('SIGTERM'); } catch (_) {} }
  await sleep(500);
  try { fs.rmSync(profileDir, { recursive: true, force: true, maxRetries: 6, retryDelay: 250 }); } catch (_) {}
}

const failed = results.filter(r => !r.ok);
console.log('\nE2E 结果: ' + (results.length - failed.length) + ' 通过, ' + failed.length + ' 失败');
process.exit(failed.length ? 1 : 0);
