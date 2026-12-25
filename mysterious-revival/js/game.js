/* 神秘复苏 · 福仁商场：无头鬼影 —— 主循环、输入（鼠标朝向）、渲染、光照、HUD */
(function () {
  'use strict';

  var W = MR.WORLD, E = MR.ENGINE, A = MR.Audio, S = MR.Sprites, GA = MR.GHOSTART;
  var T = W.T, VW = 960, VH = 540;

  var canvas = document.getElementById('game');
  var vctx = canvas.getContext('2d');           // 最终画面（调色 / 颗粒 / 扫描线 / 暗角 / 雾）
  vctx.imageSmoothingEnabled = false;
  var sceneC = document.createElement('canvas'); sceneC.width = VW; sceneC.height = VH;
  var ctx = sceneC.getContext('2d');            // 场景先画在这张离屏画布上
  ctx.imageSmoothingEnabled = false;
  var PIXEL_SCALE = 1;                           // >1 时做低分辨率像素化（复古 PS1 味），默认 1（暗黑手绘）

  var world = W.build();
  var grid = world.grid, solids = world.solids;
  var mannequins = world.mannequins;
  var worldPxW = W.W * T, worldPxH = W.H * T;
  var worldSeed = 0;
  var acted = false;

  var lightC = document.createElement('canvas');
  lightC.width = VW; lightC.height = VH;
  var lctx = lightC.getContext('2d');

  // ---------- DOM ----------
  function $(id) { return document.getElementById(id); }
  var wrap = $('wrap'), elHud = $('hud'), elModal = $('modal'), elArchive = $('archive'), elTitle = $('title'), elEnding = $('ending');
  var elSelect = $('select'), elDiffList = $('diff-list');
  var elMainMenu = $('mainmenu'), elMenuList = $('menu-list'), elMenuProfile = $('menu-profile');
  var elTasks = $('tasks'), elTasksBody = $('tasks-body');
  var elProfilePage = $('profilepage'), elProfileBody = $('profile-body');
  var elCases = $('cases'), elCaseList = $('case-list'), elCaseDetail = $('case-detail'), elCaseRefresh = $('case-refresh'), elCaseBack = $('case-back'), elCaseGo = $('case-go'), elCaseCount = $('case-count'), elCasesProfile = $('cases-profile');
  var elHubCases = $('hub-cases'), elHubItems = $('hub-items'), elHubProfile = $('hub-profile'), elHubSummary = $('hub-summary'), elHubInventory = $('hub-inventory');
  var elItemsPage = $('itemspage'), elItemsBody = $('items-body'), elItemsBack = $('items-back'), elProfileBack = $('profile-back');
  var elBriefing = $('briefing'), elBrTitle = $('br-title'), elBrBody = $('br-body'), elBrFoot = $('br-foot');
  var elBarEro = $('bar-ero'), elValEro = $('val-ero'), elEyeInd = $('eye-ind'), elFlashInd = $('flash-ind');
  var elBarHp = $('bar-hp'), elValHp = $('val-hp');
  var elBarSta = $('bar-sta'), elValSta = $('val-sta');
  var elClock = $('clock'), elLocTag = $('loc-tag'), elItemCur = $('item-cur');
  var elSlots = [$('slot-1'), $('slot-2'), $('slot-3'), $('slot-4'), $('slot-5'), $('slot-6'), $('slot-7'), $('slot-8'), $('slot-9'), $('slot-10'), $('slot-11'), $('slot-12'), $('slot-13'), $('slot-14')], elCnts = [$('cnt-1'), $('cnt-2'), $('cnt-3'), $('cnt-4'), $('cnt-5'), $('cnt-6'), $('cnt-7'), $('cnt-8'), $('cnt-9'), $('cnt-10'), $('cnt-11'), $('cnt-12'), $('cnt-13'), $('cnt-14')];
  var elTitleProfile = $('title-profile'), elSelectProfile = $('select-profile'), elMenuItem = $('menu-items');
  var elTearWrap = $('tear-wrap'), elBarTear = $('bar-tear');
  var elPrompt = $('prompt'), elBanner = $('banner'), elToast = $('toast');
  var elCandleHud = $('candle-hud'), elChWax = $('ch-wax'), elChPct = $('ch-pct'), elChStatus = $('ch-status'), elChRes = $('ch-res'), elChHint = $('ch-hint');
  var elRuleHud = $('rule-hud'), elRhTag = $('rh-tag'), elRhRule = $('rh-rule'), elRhState = $('rh-state');
  var elSavesModal = $('saves-modal'), elSvSlots = $('sv-slots'), elSvMsg = $('sv-msg');
  var elMTitle = $('m-title'), elMBody = $('m-body'), elMFoot = $('m-foot');
  var elABody = $('a-body'), elTProgress = $('t-progress');
  var elEKind = $('e-kind'), elETitle = $('e-title'), elEBody = $('e-body'), elEReward = $('e-reward'), elEFoot = $('e-foot');

  // ---------- 运行时 ----------
  var state = null, ents = [], player = null;
  var cam = { x: 0, y: 0 };
  var held = new Set();
  var mouse = { x: VW / 2, y: VH / 2 - 120, active: false };
  // ===== 第一人称 3D（2.5D 光线投射）=====
  var FP_ON = true, fpYaw = -Math.PI / 2, fpPitch = 0, fpLocked = false, fpSens = 0.0024;
  // ---------- 设置（localStorage: mr_settings_v1）：灵敏度 / 视野 / 亮度 / 音量 / 画质 ----------
  var gset = (function () {
    var d = { sens: 1, fov: 74, bright: 1, vol: 0.9, quality: 'high' };
    try { var s = JSON.parse(localStorage.getItem('mr_settings_v1') || 'null'); if (s) for (var k in d) if (s[k] != null) d[k] = s[k]; } catch (e) {}
    return d;
  })();
  function applyGSettings() {
    try { localStorage.setItem('mr_settings_v1', JSON.stringify(gset)); } catch (e) {}
    var qn = gset.quality === 'high' ? 2 : gset.quality === 'mid' ? 1 : 0;
    if (window.MR && MR.FP3D && MR.FP3D.applySettings) MR.FP3D.applySettings({ fov: +gset.fov, exp: +gset.bright, bloom: qn === 2 ? 1 : qn === 1 ? 0.55 : 0, quality: qn });
    if (A && A.setVolume) A.setVolume(+gset.vol);
    var ge = function (id) { return document.getElementById(id); };
    var sv = ge('st-sens'), fv = ge('st-fov'), br = ge('st-bright'), vo = ge('st-vol');
    if (sv) sv.value = gset.sens;
    if (fv) fv.value = gset.fov;
    if (br) br.value = gset.bright;
    if (vo) vo.value = gset.vol;
    if (ge('st-sens-v')) ge('st-sens-v').textContent = (+gset.sens).toFixed(2) + '×';
    if (ge('st-fov-v')) ge('st-fov-v').textContent = gset.fov + '°';
    if (ge('st-bright-v')) ge('st-bright-v').textContent = (+gset.bright).toFixed(2) + '×';
    if (ge('st-vol-v')) ge('st-vol-v').textContent = Math.round(gset.vol * 100) + '%';
    if (ge('st-q-v')) ge('st-q-v').textContent = qn === 2 ? '高 · 泛光 + 浮尘 + 阴影' : qn === 1 ? '中 · 弱泛光' : '低 · 关泛光';
    var qb2 = document.querySelectorAll('#settings [data-q]');
    for (var qi2 = 0; qi2 < qb2.length; qi2++) qb2[qi2].classList.toggle('on', qb2[qi2].getAttribute('data-q') === gset.quality);
  }
  try { if (window.MR_TOPDOWN) FP_ON = false; } catch (e) {}
  // 真 3D（Three.js / WebGL）；不可用或被要求时退回 2.5D 光线投射（MR_FP2D / ?fp2d=1）/ 俯视（MR_TOPDOWN）
  try { if (/[?&]fp2d=1/.test(location.search)) window.MR_FP2D = true; } catch (e) {}
  var FP3D_ON = !!(FP_ON && window.MR && MR.FP3D && MR.FP3D.available && !window.MR_FP2D);
  var elGlCanvas = document.getElementById('gl');
  var eHeld = false;
  // 鬼眼叠加：按住 Q 一只一只叠上去（eye_up）；松手停在当前重数；点按 Q 闭眼。
  var EYE_HOLD_OPEN = 0.26;
  var qDown = false, qHoldT = 0, qStacking = false, EYE_TAP_T = 0.22;   // 按住 Q 叠鬼眼（qStacking=正在叠）；点按 Q = 闭眼
  var eyePopT = [0, 0, 0, 0, 0, 0, 0, 0, 0], stackFx = [];               // 鬼眼叠加：每只鬼眼弹出动画 / “二重 · 鬼眼”飘字
  var itemSel = 2, itemSelManualT = 0;                                     // 当前右手道具（长按 Tab 轮盘 / 滚轮 / [ ] / 2~9 换；1 键独立开关左手红鬼烛）
  var pauseOpen = false, savesOpen = false, jumpZ = 0, jumpV = 0;          // Esc 暂停菜单 / 个人存档管理 / 空格跳跃
  var wheelOpen = false, wheelEl = null, wheelSel = 0, wheelMx = 0, wheelMy = 0, medWorld = null;
  var tabDown = false, tabHoldT = 0, tabWheel = false, lastEyeLv = 1, passiveEl = null;   // 长按 Tab = 右手道具轮盘；短按 Tab = 档案
  var CYCLE_SLOTS = [2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12];
  var SLOT_DOM = { 1: 0, 2: 1, 3: 2, 4: 4, 5: 5, 6: 6, 7: 7, 8: 8, 9: 9, 10: 10, 11: 11, 12: 12, 13: 13 };
  var SLOT_KEY = { 1: 'candle', 2: 'nail', 3: 'box', 4: 'mirror', 5: 'cloak', 6: 'coin', 7: 'skin', 8: 'charm', 9: 'incense', 10: 'white', 11: 'knife', 12: 'music', 13: 'porcelain' };
  var flashOn = true;
  var flashPow = 1, flashState = 'ok', flashFlickT = 0, flashWarned = false;
  var flashHeat = 0, flashClickT = 0, flashSlapT = 0, flashBoostT = 0, flashSlapCd = 0, darkAdapt = 0, glassStepCd = 0;
  var time = 0, last = 0;
  var titleOpen = true, modalOpen = false, archiveOpen = false, endingOpen = false;
  var selectOpen = false, selIdx = 1, chosenDiff = 'B';   // 开始界面的“事件等级”选择：C / B / A / S
  var menuOpen = false, menuIdx = 0, tasksOpen = false, profileOpen = false, briefOpen = false, casesOpen = false, itemsOpen = false;
  var taskIdx = 0, currentTask = null, hubIdx = 0, activeEndingClaimId = null;     // 任务列表：选中的单子 / 正在做的单子 / 结算待领酬劳 ID
  var shopMsg = '';
  var runExtra = {};                        // 这一趟从仓库带进来的东西（没用完的按消耗差额回写仓库；老旧柴刀永久不消耗）
  var PERM_ITEMS = { knife: true };         // 永久灵异武器：不会消耗、不占副本消耗品携带上限
  var GRADE_CARRY = { C: 6, B: 4, A: 3, S: 2 }; // 副本难度越高，允许带入的仓库消耗品上限越严
  var runLoadout = null, runLoadoutGrade = '';
  var debugFreeze = false;
  var mcAcc = 0;
  var igniteT = -1, candleWas = false, ruleTimer = 0;
  var modalAt = 0, bannerTimer = 0, toastTimer = 0, hbAcc = 0, stepAcc = 0;
  var shakeT = 0, shakeDur = 0, shakeAmp = 0;
  var flashes = [];
  var rewindFx = null;                    // 七层「回溯自身」/ 八层「大回溯」的全屏演出
  var clockWasCtrl = false, clockLastTick = null;   // 五~八层停时的机械表报时跟踪
  var hitFx = null, seenHitSeq = 0;                  // 鬼撞到你时的专属袭击演出
  var ambT = 6, weatherSet = null;                   // 环境随机声景计时 / 环境异变天气层去重
  var promptCache = '';
  var moving = false;
  var crouching = false, crouchK = 0;                    // C 键蹲伏潜行：压低视野与脚步声，干燥地面不留脚印
  var stamina = 100, staExhaustT = 0, staRegenDelay = 0;   // 体力条：Shift 奔跑加速消耗，耗尽后短暂喘息恢复
  // 画面小效果
  var fadeT = 0;
  var camPushT = 0, prevOverlayG = false, prevEndedG = false, candleOnPrevG = false;   // 交互 / 弹层 / 结局时的镜头轻推
  var prints = [], bloods = [], motes = [], flyTexts = [];
  // 光里的浮尘：只做成极细的暖色微粒，数量克制；它们在光锥/烛光/鬼眼里才显出来
  for (var mi0 = 0; mi0 < 42; mi0++) motes.push({ x: Math.random() * VW, y: Math.random() * VH, vx: (Math.random() - 0.5) * 7, vy: -2 - Math.random() * 5, r: 0.55 + Math.random() * 1.1, ph: Math.random() * 6.28 });

  // ---------- 工具 ----------
  function clamp(v, a, b) { return v < a ? a : v > b ? b : v; }
  function esc(s) { return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;'); }
  function pad2(n) { return n < 10 ? '0' + n : '' + n; }

  // ---------- 个人存档（多槽位 localStorage + 纯净新档分享 ?fresh=1）：功勋 / 仓库 / 出勤记录 / 结局收录 ----------
  var PROFILE_KEY = 'mr_profile_v1';
  var ACTIVE_SLOT_KEY = 'mr_active_slot_v1';
  var SAVE_SLOTS = [
    { id: 1, key: 'mr_profile_v1',       label: '档案一 · 主档',       defName: '一楼信使' },
    { id: 2, key: 'mr_profile_slot2_v1', label: '档案二 · 备用档',     defName: '备用信使' },
    { id: 3, key: 'mr_profile_slot3_v1', label: '档案三 · 普通人开荒', defName: '新人信使' }
  ];
  function getSlotMeta(id) {
    for (var i = 0; i < SAVE_SLOTS.length; i++) if (SAVE_SLOTS[i].id === id) return SAVE_SLOTS[i];
    return SAVE_SLOTS[0];
  }
  var activeSlotId = (function () {
    try {
      if (typeof location !== 'undefined' && /[?&](fresh|new)=1/i.test(location.search || '')) return 3;
      var savedId = Number(localStorage.getItem(ACTIVE_SLOT_KEY) || '1');
      if (savedId === 1 || savedId === 2 || savedId === 3) return savedId;
    } catch (e) {}
    return 1;
  })();
  var ITEM_NAMES = { candle: '红鬼烛', nail: '棺材钉', box: '黄金盒', doll: '替死娃娃', mirror: '鬼镜', cloak: '血衣', coin: '铜钱', skin: '人皮纸', charm: '镇魂符', incense: '引魂香', white: '白鬼烛', knife: '老旧柴刀', music: '八音盒', porcelain: '鬼瓷' };
  var ITEM_SHOP_COST = { candle: 8, nail: 12, box: 12, coin: 10, incense: 12, white: 16, charm: 18, cloak: 20, mirror: 22, skin: 24, porcelain: 28, doll: 35, music: 40, knife: 45 };
  function defaultProfile(nameOpt) { return { name: nameOpt || '一楼信使', pts: 0, inv: { knife: 1, porcelain: 1, music: 1 }, v6Starter: true, postVersion: 6, postFloor: 1, ownedGhosts: [], activeSubGhost: '', endings: {}, best: { C: '', B: '', A: '', S: '' }, runs: 0, caps: 0, deaths: 0, esc: 0, deadlock: false, eyeMax: 0, eyeVersion: 2, relics: {}, ghosts: {}, tasks: [], taskDone: {}, pendingRewards: {}, taskArchive: [], seenHelp: false }; }
  // 鬼眼成长：驾驭鬼眼后从一档起步，用送信功勋逐档推进死机，最高八档（四档起首次死机，睁眼侵蚀减半）
  var EYE_UP_COST = { 1: 50, 2: 90, 3: 150, 4: 240, 5: 360, 6: 520, 7: 750 };
  var EYE_NUM = ['', '一', '二', '三', '四', '五', '六', '七', '八'];
  function postFloorNow() { return Math.min(5, Math.max(1, Math.floor(Number(profile && profile.postFloor) || 1))); }
  function postFloorInfo() { return (E.POST_FLOORS && E.POST_FLOORS[postFloorNow()]) || { floor: 1, title: '一楼信使', role: '普通人', letterName: '白信', maxGhosts: 1, upCost: 60, runsNeed: 1, desc: '' }; }
  function ownedGhostsNow() { return (profile && Array.isArray(profile.ownedGhosts)) ? profile.ownedGhosts : []; }
  function hasGhostOwned(id) { return ownedGhostsNow().indexOf(id) >= 0; }
  function activeSubGhostNow() {
    var cur = (profile && profile.activeSubGhost) || '';
    if (cur && cur !== 'eye' && hasGhostOwned(cur)) return cur;
    var og = ownedGhostsNow();
    for (var i = 0; i < og.length; i++) if (og[i] !== 'eye') return og[i];
    return '';
  }
  function ghostsSummaryText() {
    var og = ownedGhostsNow();
    if (!og.length) return '普通人（尚未驾驭厉鬼）';
    var out = [];
    for (var i = 0; i < og.length; i++) {
      var cg = E.CONTROLLABLE_GHOSTS && E.CONTROLLABLE_GHOSTS[og[i]];
      if (!cg) continue;
      out.push(og[i] === 'eye' ? (cg.name + '(' + eyeMaxNow() + '层)') : cg.name);
    }
    return out.join(' · ') || '普通人';
  }
  function eyeMaxNow() {
    if (!hasGhostOwned('eye')) return 0;
    return Math.min(8, Math.max(1, Math.floor(Number(profile && profile.eyeMax) || 1)));
  }
  function eyeNextCost() { var n = eyeMaxNow(); return (n >= 1 && n < 8) ? EYE_UP_COST[n] : 0; }
  function eyeStateLabel() { var n = eyeMaxNow(); return n <= 0 ? '未驾驭 · 普通人' : (EYE_NUM[n] + '档 · ' + (n >= 4 ? '已死机' : '未死机')); }
  function eyeNextLabel() { var n = eyeMaxNow() + 1; return EYE_NUM[n] + '档' + (n === 4 ? ' · 首次死机' : ''); }
  function normalizeProfile(p, slotId) {
    var meta = getSlotMeta(slotId || activeSlotId);
    var d = defaultProfile(meta.defName);
    var isLegacy = !!(p && typeof p === 'object' && !p.postVersion);
    if (!p || typeof p !== 'object') p = d;
    for (var k in d) if (!(k in p) || p[k] === undefined || p[k] === null) p[k] = d[k];
    if (!p.name || !String(p.name).trim()) p.name = meta.defName;
    if (!p.inv) p.inv = {};
    if (!p.endings) p.endings = {};
    if (!p.best) p.best = { C: '', B: '', A: '', S: '' };
    if (!p.pendingRewards || typeof p.pendingRewards !== 'object') p.pendingRewards = {};
    if (!Array.isArray(p.taskArchive)) p.taskArchive = [];
    if (!Array.isArray(p.tasks)) p.tasks = [];
    if (!Array.isArray(p.ownedGhosts)) p.ownedGhosts = [];
    if (!p.v6Starter) {
      p.v6Starter = true;
      if (!p.inv.knife) p.inv.knife = 1;
      if (!p.inv.porcelain) p.inv.porcelain = 1;
      if (!p.inv.music) p.inv.music = 1;
    }
    if (isLegacy) {
      // 平滑迁移旧版存档：已有进度者保留鬼眼上限与对应邮局楼层，全新零进度档按普通人一楼信使起步
      var hadProg = (p.runs > 0 || p.pts > 0 || (Number(p.eyeMax) || 0) >= 2);
      if (hadProg) {
        if (p.ownedGhosts.indexOf('eye') < 0) p.ownedGhosts.push('eye');
        var em0 = Math.min(8, Math.max(1, Math.floor(Number(p.eyeMax) || 1)));
        p.eyeMax = em0;
        p.postFloor = em0 >= 7 ? 5 : (em0 >= 5 ? 4 : (em0 >= 3 ? 3 : 2));
      } else {
        p.ownedGhosts = [];
        p.eyeMax = 0;
        p.postFloor = 1;
      }
      p.postVersion = 6;
    }
    p.postFloor = Math.min(5, Math.max(1, Math.floor(Number(p.postFloor) || 1)));
    if (p.ownedGhosts.indexOf('eye') >= 0) p.eyeMax = Math.min(8, Math.max(1, Math.floor(Number(p.eyeMax) || 1)));
    else p.eyeMax = 0;
    p.eyeVersion = 2;
    p.deadlock = p.eyeMax >= 4;
    return p;
  }
  function loadProfileSlot(slotId) {
    var meta = getSlotMeta(slotId || activeSlotId);
    var p = null;
    try { p = JSON.parse(localStorage.getItem(meta.key) || 'null'); } catch (e) { p = null; }
    p = normalizeProfile(p, meta.id);
    if (meta.id === 1) {
      // 迁移旧版存档（mr_ghost_v1 的 endings）
      try {
        var old = JSON.parse(localStorage.getItem('mr_ghost_v1') || 'null');
        if (old && old.endings) for (var ok in old.endings) if (old.endings[ok]) p.endings[ok] = true;
      } catch (e) {}
    }
    return p;
  }
  function loadProfile() {
    // 若通过 ?fresh=1 / ?new=1 纯净新档链接打开，自动在槽位 3 开启全新 1 层开荒档（绝不覆盖槽位 1 主档）
    try {
      if (typeof location !== 'undefined' && /[?&](fresh|new)=1/i.test(location.search || '')) {
        activeSlotId = 3;
        var fresh = defaultProfile('新调查员');
        localStorage.setItem(getSlotMeta(3).key, JSON.stringify(fresh));
        localStorage.setItem(ACTIVE_SLOT_KEY, '3');
        if (window.history && window.history.replaceState) {
          var cleanUrl = location.pathname + (location.hash || '');
          window.history.replaceState(null, '', cleanUrl);
        }
        return fresh;
      }
    } catch (e) {}
    return loadProfileSlot(activeSlotId);
  }
  function saveProfile() {
    try {
      var meta = getSlotMeta(activeSlotId);
      localStorage.setItem(meta.key, JSON.stringify(profile));
      localStorage.setItem(ACTIVE_SLOT_KEY, String(activeSlotId));
    } catch (e) {}
  }
  function peekSlotRaw(slotId) {
    var meta = getSlotMeta(slotId);
    try {
      var raw = localStorage.getItem(meta.key);
      if (!raw) return null;
      return normalizeProfile(JSON.parse(raw), slotId);
    } catch (e) { return null; }
  }
  function countEndingsOf(p) {
    var n = 0, ends = (p && p.endings) || {};
    for (var i = 0; i < E.ENDING_ORDER.length; i++) if (ends[E.ENDING_ORDER[i]]) n++;
    return n;
  }
  function countEndings() { return countEndingsOf(profile); }
  var profile = loadProfile();
  function invText() {
    var parts = [];
    for (var k in ITEM_NAMES) if (profile.inv && profile.inv[k] > 0) parts.push(ITEM_NAMES[k] + ' ×' + profile.inv[k]);
    return parts.length ? parts.join('　') : '空';
  }
  function refreshProfileStrip() {
    var meta = getSlotMeta(activeSlotId);
    var pName = (profile && profile.name) || meta.defName || '一楼信使';
    var pf = postFloorInfo();
    var t = '[' + pf.title + '] ' + pName + '　·　' + ghostsSummaryText() + '　·　功勋 ' + (profile.pts || 0) + '　·　送信 ' + (profile.runs || 0) + ' 次（关押 ' + (profile.caps || 0) + '）';
    if (elTitleProfile) elTitleProfile.textContent = t;
    if (elSelectProfile) elSelectProfile.textContent = t;
    var hdName = document.querySelector('.hub-dossier-name b');
    if (hdName) hdName.textContent = pName;
    var hdSub = document.querySelector('.hub-dossier-name span');
    if (hdSub) hdSub.textContent = '鬼邮局 · ' + pf.title + '（' + pf.letterName + '）';
  }
  var svResetArm = 0;
  function setSvMsg(txt) { if (elSvMsg) elSvMsg.textContent = txt || ''; }
  function renderSavesModal() {
    if (!elSvSlots) return;
    var h = '';
    for (var i = 0; i < SAVE_SLOTS.length; i++) {
      var m = SAVE_SLOTS[i];
      var isAct = m.id === activeSlotId;
      var p = isAct ? profile : peekSlotRaw(m.id);
      var pfM = (E.POST_FLOORS && p && E.POST_FLOORS[p.postFloor || 1]) ? E.POST_FLOORS[p.postFloor || 1].title : '一楼信使';
      var ogN = (p && Array.isArray(p.ownedGhosts)) ? p.ownedGhosts.length : 0;
      var metaLine = p
        ? (pfM + ' · 已驾驭 ' + ogN + ' 鬼 · 鬼眼 ' + Math.min(8, Math.max(0, p.eyeMax | 0)) + '/8 档 · 功勋 ' + (p.pts || 0) + ' · 送信 ' + (p.runs || 0) + ' 次 · 结局 ' + countEndingsOf(p) + '/' + E.ENDING_ORDER.length)
        : '空存档（点击「新建并切换」以普通人·一楼信使白手起家开荒）';
      var dispName = p ? p.name : m.defName;
      var armed = (svResetArm === m.id);
      h += '<div class="sv-slot' + (isAct ? ' active' : '') + '">' +
        '<div class="sv-slot-info">' +
          '<div class="sv-slot-title"><span>' + esc(dispName) + '</span><span class="sv-badge">' + esc(isAct ? '当前使用 · ' + m.label : m.label) + '</span></div>' +
          '<div class="sv-slot-meta">' + esc(metaLine) + '</div>' +
        '</div>' +
        '<div class="sv-slot-acts">' +
          (isAct ? '' : '<button type="button" class="sv-primary" data-sv-use="' + m.id + '">' + (p ? '切换此档' : '新建并切换') + '</button>') +
          '<button type="button" data-sv-ren="' + m.id + '">改名</button>' +
          '<button type="button" class="sv-danger" data-sv-rst="' + m.id + '">' + (armed ? '再次点击确认重置' : '重置为普通人一楼档') + '</button>' +
        '</div></div>';
    }
    elSvSlots.innerHTML = h;
  }
  function openSavesModal() {
    if (!elSavesModal) return;
    svResetArm = 0; savesOpen = true;
    setSvMsg('');
    renderSavesModal();
    elSavesModal.classList.remove('hidden');
    if (A && A.play) A.play('blip');
  }
  function closeSavesModal() {
    if (!elSavesModal) return;
    svResetArm = 0; savesOpen = false;
    elSavesModal.classList.add('hidden');
  }
  function applySwitchedProfile() {
    runLoadout = null; runLoadoutGrade = ''; taskIdx = 0; currentTask = null;
    refreshProfileStrip();
    if (elTProgress) elTProgress.textContent = '已收录结局 ' + countEndings() + '/' + E.ENDING_ORDER.length;
    renderMenu();
    if (casesOpen) renderCaseBoard();
    if (itemsOpen) renderItemsPage();
    if (profileOpen) renderProfilePage();
    renderSavesModal();
  }
  function switchSaveSlot(id) {
    var m = getSlotMeta(id);
    activeSlotId = m.id;
    profile = loadProfileSlot(m.id);
    saveProfile();
    svResetArm = 0;
    applySwitchedProfile();
    setSvMsg('已切换至【' + m.label + ' · ' + profile.name + '】（鬼眼 ' + eyeMaxNow() + ' 档 · 功勋 ' + (profile.pts || 0) + '）。');
    if (A && A.play) A.play('blip');
  }
  function resetSaveSlot(id) {
    var m = getSlotMeta(id);
    if (svResetArm !== m.id) {
      svResetArm = m.id;
      renderSavesModal();
      setSvMsg('警告：再次点击「确认重置」将清空【' + m.label + '】的全部功勋与鬼眼进度，回到 1 层重新开荒（不影响其他槽位）。');
      return;
    }
    svResetArm = 0;
    var fresh = defaultProfile(m.defName);
    try { localStorage.setItem(m.key, JSON.stringify(fresh)); } catch (e) {}
    if (activeSlotId === m.id) {
      profile = fresh;
      saveProfile();
    }
    applySwitchedProfile();
    setSvMsg('【' + m.label + '】已重置为全新 1 层开荒档。');
    if (A && A.play) A.play('blip');
  }
  function renameSaveSlot(id) {
    var m = getSlotMeta(id);
    var cur = (id === activeSlotId ? profile : (peekSlotRaw(id) || defaultProfile(m.defName)));
    var nn = typeof prompt === 'function' ? prompt('输入该档案的负责人代号（最多 12 字）：', cur.name || m.defName) : null;
    if (nn == null) return;
    nn = String(nn).trim().slice(0, 12);
    if (!nn) return;
    cur.name = nn;
    try { localStorage.setItem(m.key, JSON.stringify(cur)); } catch (e) {}
    if (id === activeSlotId) profile = cur;
    applySwitchedProfile();
    setSvMsg('已将【' + m.label + '】更名为「' + nn + '」。');
  }
  function exportCurrentSave() {
    try {
      var blob = new Blob([JSON.stringify({ format: 'mr-save-v1', slot: activeSlotId, exportedAt: new Date().toISOString(), profile: profile }, null, 2)], { type: 'application/json' });
      var url = URL.createObjectURL(blob);
      var a = document.createElement('a');
      a.href = url;
      a.download = 'mysterious-revival-' + (profile.name || 'save') + '-lv' + eyeMaxNow() + '.json';
      document.body.appendChild(a); a.click(); document.body.removeChild(a);
      setTimeout(function () { URL.revokeObjectURL(url); }, 1000);
      setSvMsg('已导出当前存档 JSON 文件，可用于备份或在其他电脑导入。');
    } catch (e) { setSvMsg('导出失败：' + e.message); }
  }
  function importSaveFile(file) {
    if (!file) return;
    var reader = new FileReader();
    reader.onload = function () {
      try {
        var obj = JSON.parse(String(reader.result || ''));
        var p = (obj && obj.profile && typeof obj.profile === 'object') ? obj.profile : obj;
        if (!p || typeof p !== 'object' || (p.pts === undefined && !p.inv)) throw new Error('非有效存档格式');
        profile = normalizeProfile(p, activeSlotId);
        saveProfile();
        applySwitchedProfile();
        setSvMsg('存档导入成功！已覆盖当前槽位【' + getSlotMeta(activeSlotId).label + '】（鬼眼 ' + eyeMaxNow() + ' 档 · 功勋 ' + (profile.pts || 0) + '）。');
      } catch (err) { setSvMsg('导入失败：' + err.message); }
    };
    reader.readAsText(file);
  }
  function copyFreshShareLink() {
    var base = (typeof location !== 'undefined' && location.href) ? location.href.split('?')[0].split('#')[0] : '';
    var link = base + '?fresh=1';
    if (navigator && navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(link).then(function () {
        setSvMsg('已复制纯净新档链接：' + link + '（打开即自动在访客槽以 1 层新档开局，不覆盖主档）。');
      }).catch(function () {
        setSvMsg('纯净新档链接：' + link);
      });
    } else {
      setSvMsg('纯净新档链接：' + link);
    }
  }

  // ---------- 预渲染 ----------
  var vignette = (function () {
    var c = document.createElement('canvas'); c.width = VW; c.height = VH;
    var x = c.getContext('2d');
    var g = x.createRadialGradient(VW / 2, VH / 2, VH * 0.33, VW / 2, VH / 2, VH * 0.88);
    g.addColorStop(0, 'rgba(0,0,0,0)');
    g.addColorStop(1, 'rgba(0,0,0,0.58)');
    x.fillStyle = g; x.fillRect(0, 0, VW, VH);
    return c;
  })();

  var noisePat = (function () {
    var c = document.createElement('canvas'); c.width = 128; c.height = 128;
    var x = c.getContext('2d');
    var img = x.createImageData(128, 128);
    for (var i = 0; i < img.data.length; i += 4) {
      var v = Math.random() * 255 | 0;
      img.data[i] = v; img.data[i + 1] = v; img.data[i + 2] = v;
      img.data[i + 3] = Math.random() * 46 | 0;
    }
    x.putImageData(img, 0, 0);
    return ctx.createPattern(c, 'repeat');
  })();

  // ---------- 后处理：扫描线 / 颗粒（3 张轮换）/ 调色 / 雾 / 暗角泛红 ----------
  var scanC = document.createElement('canvas'); scanC.width = 4; scanC.height = 3;
  (function () { var sx = scanC.getContext('2d'); sx.fillStyle = 'rgba(0,0,0,0.55)'; sx.fillRect(0, 0, 4, 1); })();
  var scanPat = null;
  var grainC = (function () {
    var arr = [];
    for (var k = 0; k < 3; k++) {
      var c = document.createElement('canvas'); c.width = 256; c.height = 256;
      var x = c.getContext('2d'); var img = x.createImageData(256, 256);
      for (var i = 0; i < img.data.length; i += 4) {
        var v = Math.random() * 255 | 0;
        img.data[i] = v; img.data[i + 1] = v; img.data[i + 2] = v; img.data[i + 3] = Math.random() * 84 | 0;
      }
      x.putImageData(img, 0, 0); arr.push(c);
    }
    return arr;
  })();
  var lowC = null;
  function present() {
    vctx.setTransform(1, 0, 0, 1, 0, 0);
    vctx.globalAlpha = 1;
    vctx.globalCompositeOperation = 'source-over';
    vctx.imageSmoothingEnabled = false;
    if (PIXEL_SCALE > 1) {
      var lw = Math.round(VW / PIXEL_SCALE), lh = Math.round(VH / PIXEL_SCALE);
      if (!lowC) { lowC = document.createElement('canvas'); lowC.width = lw; lowC.height = lh; }
      var lx = lowC.getContext('2d'); lx.imageSmoothingEnabled = true;
      lx.drawImage(sceneC, 0, 0, lw, lh);
      vctx.drawImage(lowC, 0, 0, VW, VH);
    } else {
      vctx.drawImage(sceneC, 0, 0);
    }
    // 电影调色前先“补底光”：白天保留可读的中暗部，夜晚给一点冷色月光，不再让精心画的材质沉进纯黑。
    if (state && state.env && !otherWorld()) {
      vctx.globalCompositeOperation = 'screen';
      vctx.fillStyle = state.env.daylight ? 'rgba(126,139,128,0.14)' : 'rgba(58,72,86,0.085)';
      vctx.fillRect(0, 0, VW, VH);
      vctx.globalCompositeOperation = 'source-over';
    }
    // 统一色调：soft-light 一层墨绿冷调，把散色收到同一个色系
    vctx.globalCompositeOperation = 'soft-light';
    vctx.fillStyle = 'rgba(27,43,38,0.15)';
    vctx.fillRect(0, 0, VW, VH);
    var dangerK = state ? clamp((state.erosion - 55) / 45, 0, 1) : 0;
    if (state && state.hp !== undefined) dangerK = Math.max(dangerK, clamp((45 - state.hp) / 45, 0, 1) * 0.85);
    var otherW = !!(state && state.disorient);
    // 雾带：几条极慢横移的冷雾（里世界换成暗红雾）
    vctx.globalCompositeOperation = 'source-over';
    // 雾只在「里世界」或者这一点本来就是阴雾异变时才有（平时不糊画面）
    var mutK2 = state && state.env ? state.env.mut : '';
    var fogA = otherW ? 0.10 : (mutK2 === 'fog' ? 0.11 : 0);
    if (fogA > 0.001) {
      var fogCol = otherW ? '150,40,34' : '150,172,164';
      for (var fi = 0; fi < 4; fi++) {
        var fy = VH * (0.16 + fi * 0.23) + Math.sin(time * 0.22 + fi * 1.7) * 28;
        var fx = ((time * (8 + fi * 4) + fi * 340) % (VW + 520)) - 260;
        var fg = vctx.createRadialGradient(fx, fy, 20, fx, fy, 380);
        fg.addColorStop(0, 'rgba(' + fogCol + ',' + fogA + ')');
        fg.addColorStop(1, 'rgba(' + fogCol + ',0)');
        vctx.fillStyle = fg;
        vctx.beginPath(); vctx.ellipse(fx, fy, 440, 150, 0, 0, Math.PI * 2); vctx.fill();
      }
    }
    // 阴雨渗水：斜着落的雨丝（屏幕层）
    if (mutK2 === 'rain') {
      vctx.strokeStyle = 'rgba(170,190,205,0.16)'; vctx.lineWidth = 1;
      for (var rn = 0; rn < 46; rn++) {
        var rx = ((rn * 97 + time * 60) % (VW + 80)) - 40;
        var ry = ((rn * 53 + time * 520) % (VH + 60)) - 30;
        vctx.beginPath(); vctx.moveTo(rx, ry); vctx.lineTo(rx - 5, ry + 16); vctx.stroke();
      }
    }
    // 胶片颗粒：每帧换一张 + 随机位移；侵蚀高/里世界更粗
    var gimg = grainC[(Math.random() * 3) | 0];
    vctx.globalAlpha = 0.045 + 0.075 * dangerK + (otherW ? 0.03 : 0);
    vctx.globalCompositeOperation = 'overlay';
    var gx0 = -(Math.random() * 256 | 0), gy0 = -(Math.random() * 256 | 0);
    for (var gy = gy0; gy < VH; gy += 256) for (var gx = gx0; gx < VW; gx += 256) vctx.drawImage(gimg, gx, gy);
    vctx.globalAlpha = 1;
    vctx.globalCompositeOperation = 'source-over';
    // 扫描线（很淡，像旧监控）
    if (!scanPat) scanPat = vctx.createPattern(scanC, 'repeat');
    vctx.globalAlpha = 0.05;
    vctx.fillStyle = scanPat;
    vctx.fillRect(0, 0, VW, VH);
    vctx.globalAlpha = 1;
    // 受惊色散：追杀 / 高侵蚀时叠一层错开的红影
    if (state && state.ghost && (state.ghost.mode === 'hunt' || dangerK > 0.75)) {
      vctx.globalCompositeOperation = 'lighter';
      vctx.globalAlpha = 0.055 + 0.03 * Math.sin(time * 30);
      vctx.drawImage(sceneC, 2, 0);
      vctx.globalAlpha = 1;
      vctx.globalCompositeOperation = 'source-over';
    }
    // 侵蚀越高，画面四角泛红
    if (dangerK > 0.01) {
      var rg = vctx.createRadialGradient(VW / 2, VH / 2, VH * 0.42, VW / 2, VH / 2, VH * 0.94);
      rg.addColorStop(0, 'rgba(120,10,10,0)');
      rg.addColorStop(1, 'rgba(156,14,12,' + (0.42 * dangerK) + ')');
      vctx.fillStyle = rg; vctx.fillRect(0, 0, VW, VH);
    }
    // 鬼眼开到 5 层以上（停时/回溯）：上下压电影黑边
    if (state && state.eyeLevel >= 5) {
      vctx.fillStyle = 'rgba(2,3,4,0.85)';
      vctx.fillRect(0, 0, VW, 26); vctx.fillRect(0, VH - 26, VW, 26);
    }
  }

  // ---------- 静态层：整张地图只画一次（地砖 / 墙 / 门框 / 招牌 / 房间名 / 手绘脏污） ----------
  var staticC = null, lampList = [];
  function buildStaticLayer() {
    var c = document.createElement('canvas'); c.width = worldPxW; c.height = worldPxH;
    var stx = c.getContext('2d'); stx.imageSmoothingEnabled = false;
    var real = ctx; ctx = stx;
    try {
      for (var ox = 0; ox < worldPxW; ox += VW) {
        for (var oy = 0; oy < worldPxH; oy += VH) {
          // drawTiles 直接用世界坐标画 px=tx*T；这里按 960×540 的视野分块只是为了覆盖整张静态画布。
          // 之前误加 translate(-ox,-oy)，导致每一块都叠回左上角并互相覆盖，地图大多数区域实际是透明黑底。
          drawTiles(ox, oy);
        }
      }
      stx.save(); drawRoomNames(0, 0, true); stx.restore();
      // —— 手绘脏污：大块污渍、水渍、划痕（按世界种子固定）——
      var s = (worldSeed >>> 0) ^ 0x9E3779B9;
      function sr() { s |= 0; s = (s + 0x6D2B79F5) | 0; var q = Math.imul(s ^ (s >>> 15), 1 | s); q = (q + Math.imul(q ^ (q >>> 7), 61 | q)) ^ q; return ((q ^ (q >>> 14)) >>> 0) / 4294967296; }
      for (var i = 0; i < 300; i++) {
        var x = sr() * worldPxW, y = sr() * worldPxH, r = 26 + sr() * 110;
        var dark = sr() < 0.72;
        var g = stx.createRadialGradient(x, y, 1, x, y, r);
        g.addColorStop(0, dark ? 'rgba(0,0,0,0.17)' : 'rgba(128,148,136,0.05)');
        g.addColorStop(1, 'rgba(0,0,0,0)');
        stx.fillStyle = g; stx.beginPath(); stx.arc(x, y, r, 0, Math.PI * 2); stx.fill();
      }
      for (var i2 = 0; i2 < 150; i2++) {
        var x2 = sr() * worldPxW, y2 = sr() * worldPxH, a2 = sr() * Math.PI, l2 = 8 + sr() * 22;
        stx.strokeStyle = sr() < 0.6 ? 'rgba(0,0,0,0.20)' : 'rgba(170,185,175,0.05)';
        stx.lineWidth = 1;
        stx.beginPath(); stx.moveTo(x2, y2); stx.lineTo(x2 + Math.cos(a2) * l2, y2 + Math.sin(a2) * l2); stx.stroke();
      }
      // 福仁商场的现场痕迹：安全通道虚线、库位编号、配电房警示带、褪色的班组标语。
      drawMillDressing();
    } finally {
      ctx = real;
    }
    staticC = c;
    // 顶灯点位：每间房 2~3 个，随机有一盏接触不良（在画面上投一片暖黄光池）
    lampList = [];
    if (world.rooms) {
      for (var ri = 0; ri < world.rooms.length; ri++) {
        var rm = world.rooms[ri];
        var cnt = 2 + (ri % 2);
        for (var k = 0; k < cnt; k++) {
          lampList.push({
            x: ((rm.x0 + rm.x1 + 1) / 2) * T + (k === 0 ? 0 : (k === 1 ? -1 : 1)) * (T * 3.2),
            y: ((rm.y0 + rm.y1 + 1) / 2) * T + (k === 0 ? 0 : (k === 1 ? 1 : -1)) * (T * 2.2),
            r: 110 + ((ri * 37 + k * 53) % 50),
            ph: ri * 1.7 + k * 2.3,
            flaky: ((ri * 7 + k * 3) % 5) === 0
          });
        }
      }
      // 拍肩鬼：一只灰白的手已经搭在“你”肩上（不显示完整身体）
      if (state.ghostKind === 'paijian' && state.ghost && state.ghost.patOn && GA && GA.drawShoulderHand) {
        GA.drawShoulderHand(ctx, p.x, p.y - 15, time);
      }
    }
  }

  function lampFlicker(lp) {
    if (lp.flaky) return Math.sin(time * 17 + lp.ph) > 0.25 ? 0.25 : 1;
    return 0.82 + 0.18 * Math.sin(time * 1.6 + lp.ph);
  }

  function drawLampPools(camX, camY) {
    if (state && state.env && state.env.mut === 'power') return;   // 全区断电：顶灯全灭
    for (var i = 0; i < lampList.length; i++) {
      var lp = lampList[i];
      var sx = lp.x - camX, sy = lp.y - camY;
      if (sx < -lp.r || sx > VW + lp.r || sy < -lp.r || sy > VH + lp.r) continue;
      var fk = lampFlicker(lp);
      var lr = lp.r * 0.94;
      var g = ctx.createRadialGradient(sx, sy, 6, sx, sy, lr);
      g.addColorStop(0, 'rgba(246,211,144,' + (0.16 * fk) + ')');
      g.addColorStop(0.36, 'rgba(234,186,110,' + (0.07 * fk) + ')');
      g.addColorStop(1, 'rgba(226,190,116,0)');
      ctx.fillStyle = g; ctx.beginPath(); ctx.arc(sx, sy, lr, 0, Math.PI * 2); ctx.fill();
      // 灯罩下沿一点更亮的暖芯，让“光池”有来源
      var core = ctx.createRadialGradient(sx, sy, 0, sx, sy, 24);
      core.addColorStop(0, 'rgba(255,236,188,' + (0.22 * fk) + ')');
      core.addColorStop(0.4, 'rgba(246,194,114,' + (0.075 * fk) + ')');
      core.addColorStop(1, 'rgba(240,190,110,0)');
      ctx.fillStyle = core; ctx.beginPath(); ctx.arc(sx, sy, 24, 0, Math.PI * 2); ctx.fill();
    }
  }

  // ---------- 暂停 / 流程 ----------
  // 里世界（鬼域）状态：既没睁鬼眼、也没点鬼烛 → 人在里世界里（暗红、龟速、手电不亮）
  function otherWorld() {
    return !!(state && state.disorient && state.eyeLevel === 0 && !E.candleActive(state));
  }

  function isPaused() {
    return titleOpen || selectOpen || menuOpen || tasksOpen || profileOpen || briefOpen || modalOpen || archiveOpen || endingOpen || casesOpen || itemsOpen || pauseOpen || !state || !!state.ended;
  }
  // 只有真正需要鼠标点击的界面才解除指针锁定；按 E 弹出的阅读/对话/尸检框与 Tab 档案保持锁定，关闭即无感回到视角
  function needsCursorUi() {
    return titleOpen || selectOpen || menuOpen || tasksOpen || profileOpen || briefOpen || endingOpen || casesOpen || itemsOpen || pauseOpen || !state || !!state.ended;
  }
  function relockFp() {
    if (FP_ON && !fpLocked && canvas && canvas.requestPointerLock && state && !state.ended && !isPaused()) {
      try { var pr = canvas.requestPointerLock(); if (pr && pr.catch) pr.catch(function () {}); } catch (err) {}
    }
  }

  // ---------- 主菜单＝任务列表（这一趟打开游戏给出的几单：地点 / 情况 / 级别 / 奖励） ----------
  function ensureTasks() {
    // 旧存档里的“断根单”并到“回收单”
    if (profile && profile.tasks) {
      for (var ti0 = 0; ti0 < profile.tasks.length; ti0++) {
        var tk0 = profile.tasks[ti0];
        if (tk0.mission === 'rootOnly') tk0.mission = 'recover';
        if (tk0.env && tk0.env.mission === 'rootOnly') tk0.env.mission = 'recover';
        if (tk0.reward && String(tk0.reward.note || '').indexOf('断根') >= 0) tk0.reward.note = '回收 ×0.8';
      }
    }
    if (!profile.taskDone) profile.taskDone = {};
    if (!profile.pendingRewards || typeof profile.pendingRewards !== 'object') profile.pendingRewards = {};
    if (!Array.isArray(profile.taskArchive)) profile.taskArchive = [];
    if (!profile.tasks || !profile.tasks.length) { profile.tasks = E.makeTasks(6); taskIdx = 0; }
    // 旧版任务单（缺少 v6.0 邮局信件字段，或因历史锁图导致多个栏位全撞同一场景名）自动整批换新（保留待领奖励项不动）
    var uniqScenes = {};
    for (var us = 0; us < (profile.tasks || []).length; us++) if (profile.tasks[us] && profile.tasks[us].scene) uniqScenes[profile.tasks[us].scene] = true;
    var needUpgrade = profile.tasks && profile.tasks.length && (
      profile.tasks.some(function (tk) { return !tk || tk.v !== E.TASK_VERSION || !tk.letter || !Array.isArray(tk.ghosts) || !tk.reward || tk.reward.basePts == null; }) ||
      Object.keys(uniqScenes).length < Math.min(4, profile.tasks.length)
    );
    if (needUpgrade) {
      var keepPending = (profile.tasks || []).filter(function (tk) { return tk && profile.pendingRewards && profile.pendingRewards[tk.id]; });
      var freshBatch = E.makeTasks(6);
      var usedS = keepPending.map(function (tk) { return tk.scene; });
      for (var fi2 = 0; fi2 < freshBatch.length && keepPending.length < 6; fi2++) {
        if (usedS.indexOf(freshBatch[fi2].scene) < 0) { keepPending.push(freshBatch[fi2]); usedS.push(freshBatch[fi2].scene); }
      }
      while (keepPending.length < 6) {
        var extraT = E.makeTask(Math.floor(Math.random() * 1000000), null, usedS);
        keepPending.push(extraT); usedS.push(extraT.scene);
      }
      profile.tasks = keepPending; taskIdx = 0; currentTask = null;
      saveProfile();
    }
    // 旧存档迁移：已结案且已领奖的卡归档并补新单；若仍有待领取奖励则保留在列表中等待玩家点击领取。
    var active = [];
    for (var ti1 = 0; ti1 < profile.tasks.length; ti1++) {
      var tk1 = profile.tasks[ti1];
      if (tk1 && profile.taskDone[tk1.id] && !(profile.pendingRewards && profile.pendingRewards[tk1.id])) {
        if (!profile.taskArchive.some(function (a) { return a && a.id === tk1.id; })) profile.taskArchive.push(tk1);
      } else if (tk1) active.push(tk1);
    }
    profile.tasks = active;
    var actScenes = profile.tasks.map(function (tk) { return tk && tk.scene; }).filter(Boolean);
    while (profile.tasks.length < 6) {
      var addT = E.makeTask(Math.floor(Math.random() * 1000000), null, actScenes);
      profile.tasks.push(addT); actScenes.push(addT.scene);
    }
    saveProfile();
  }
  // 领取副本酬劳并自动把该栏位更换为全新卷宗
  function claimTaskReward(taskId) {
    if (!taskId || !profile.pendingRewards || !profile.pendingRewards[taskId]) return null;
    var claim = profile.pendingRewards[taskId];
    profile.pts = (profile.pts || 0) + (claim.pts || 0);
    if (!profile.inv) profile.inv = {};
    for (var ik in (claim.items || {})) {
      if (claim.items[ik] > 0) profile.inv[ik] = (profile.inv[ik] || 0) + claim.items[ik];
    }
    delete profile.pendingRewards[taskId];
    if (profile.taskDone && profile.taskDone[taskId]) delete profile.taskDone[taskId];
    profile.tasks = profile.tasks || [];
    profile.taskArchive = profile.taskArchive || [];
    var idx = -1;
    for (var i = 0; i < profile.tasks.length; i++) if (profile.tasks[i] && profile.tasks[i].id === taskId) { idx = i; break; }
    var curScenes = profile.tasks.map(function (tk) { return tk && tk.scene; }).filter(Boolean);
    var nt = E.makeTask(Math.floor(Math.random() * 1000000), null, curScenes);
    nt.id += 'x' + Date.now().toString(36);
    if (idx >= 0) {
      profile.taskArchive.push(Object.assign({}, profile.tasks[idx], { doneAt: Date.now() }));
      profile.tasks[idx] = nt;
    } else if (profile.tasks.length < 6) {
      profile.tasks.push(nt);
    }
    curScenes.push(nt.scene);
    while (profile.tasks.length < 6) {
      var nt2 = E.makeTask(Math.floor(Math.random() * 1000000), null, curScenes);
      profile.tasks.push(nt2); curScenes.push(nt2.scene);
    }
    currentTask = nt;
    if (activeEndingClaimId === taskId) activeEndingClaimId = null;
    saveProfile();
    refreshProfileStrip();
    if (A && A.play) { A.play('stamp'); A.play('blip'); }
    return { claim: claim, nextTask: nt, slotIndex: idx };
  }
  function renderMenu() {
    ensureTasks();
    refreshProfileStrip();
    if (elHubSummary) {
      var pfH = postFloorInfo();
      elHubSummary.innerHTML =
        '<div class="hs-row"><span>邮局楼层</span><b>' + esc(pfH.title) + '（' + esc(pfH.letterName) + '）</b></div>' +
        '<div class="hs-row"><span>体内厉鬼</span><b>' + esc(ghostsSummaryText()) + '</b></div>' +
        '<div class="hs-row"><span>功勋 / 送信</span><b>' + (profile.pts || 0) + ' · ' + (profile.runs || 0) + ' 次</b></div>' +
        '<div class="hs-row"><span>厉鬼图鉴</span><b>' + Object.keys(profile.ghosts || {}).length + ' / ' + E.GHOST_KINDS.length + '</b></div>';
    }
    if (elHubInventory) {
      var chips = [], baseGo = { candle: 1, nail: 1, box: 1 };
      for (var ik in ITEM_NAMES) {
        var num = ((profile.inv && profile.inv[ik]) || 0) + (baseGo[ik] || 0);
        if (num > 0) chips.push('<span class="hub-chip">' + esc(ITEM_NAMES[ik]) + ' ×' + num + '</span>');
      }
      elHubInventory.innerHTML = chips.join('');
    }
    var hb = [elHubCases, elHubItems, elHubProfile];
    if (hubIdx < 0) hubIdx = 2;
    if (hubIdx > 2) hubIdx = 0;
    for (var hi = 0; hi < hb.length; hi++) if (hb[hi]) { hb[hi].classList.toggle('sel', hi === hubIdx); hb[hi].classList.toggle('is-sel', hi === hubIdx); }
  }
  var ITEM_DESC = {
    candle: '1 键（左手独立开关）：红鬼烛。按一下点燃、再按熄灭留残烛，不占右手槽；点燃时挥动老旧柴刀可瞬烧 90% 烛身代扛反噬（烛身不足 90% 则仅溢出部分扣血）！',
    nail: '2 键：棺材钉。须先看透杀人规律并开启鬼眼，趁目标被鬼域、镇魂符、烛火或停时定身时近身刺入（<92px），强行压制死机。',
    box: '3 键：黄金盒。目标被棺材钉钉死或鬼域定身时，贴近（<78px）按住 0.75 秒扣合封锁，中途挣脱或移开则失败。',
    doll: '被动：替死娃娃。濒临死亡或厉鬼复苏时自动碎裂，替你承受一次必死袭击并将侵蚀拉回安全线。',
    mirror: '4 键：鬼镜。照出目标轮廓并直接洞察杀人规律，同时使其停滞 1.5 秒、无视距离显形 8 秒。',
    cloak: '5 键：血衣。披上后 9 秒内隔绝活人气息，中断厉鬼锁定与追杀。',
    coin: '6 键：古铜钱。掷向前方 150px，清脆落声将厉鬼引离 6 秒。',
    skin: '7 键：人皮纸。渗出字迹直接揭示杀人规律，迫使目标停滞 2 秒并小幅压低侵蚀（−12）。',
    charm: '8 键：镇魂符。开启鬼眼贴近（<70px）贴合目标，使其停滞 4.5 秒，制造钉死或装盒窗口。',
    incense: '9 键：引魂香。插于前方 110px 处燃起青烟，持续吸引厉鬼 14 秒。',
    white: '0 键：白鬼烛。燃起漆黑火苗，强行吸引周围厉鬼并迫使其显形 12 秒，风险极高。',
    knife: '— 键：老旧柴刀。首次按下握刀并窥见厉鬼本体与地面「媒介脚印」，再按或左键劈砍。斩中本体或隔空斩断脚印媒介皆可肢解削弱目标（至多 3 次，连斩 2 次看透规律），反噬九成生命——左手点燃红鬼烛可瞬烧 90% 烛身代扛反噬（不足则溢出扣血），亦可借鬼瓷、八音盒或七层重启自身对抗。',
    music: 'B 键：八音盒。旋律持续 35 秒：免疫致死伤、侵蚀锁在 99%。曲终必遭诅咒索命，须提前结案、用 7/8 层重启或替死娃娃化解。',
    porcelain: '被动：鬼瓷。随身携带，承受袭击或柴刀反噬时自动开裂，替你分担 65% 伤害。'
  };
  function renderItemsBasket() {
    if (!elMenuItem) return;
    var html = '<div class="mm-chips">';
    for (var k in ITEM_NAMES) {
      var n = (profile.inv && profile.inv[k]) || 0;
      html += '<div class="bk-chip' + (n > 0 ? '' : ' zero') + '" title="' + esc(ITEM_NAMES[k] + '：' + (ITEM_DESC[k] || '')) + '"><b>' + esc(ITEM_NAMES[k]) + '</b><em>×' + n + '</em></div>';
    }
    html += '</div><div class="basket-note">默认随身：红鬼烛×1、棺材钉×1、黄金盒×1（不占仓库）。仓库里的出勤全带上，没花完退回；鼠标停在物品上能看效果。</div>';
    html += '<div class="basket-shop">' + (eyeMaxNow() >= 8
      ? '<b>鬼眼八档已满</b> · 侵蚀减半 · 5 送走 / 6 静止 / 7 重启自身 / 8 大重启'
      : '<b>鬼眼 · ' + eyeStateLabel() + '（' + eyeMaxNow() + '/8）</b> · 下一阶【' + eyeNextLabel() + '】需 ' + eyeNextCost() + ' 功勋（当前 ' + (profile.pts || 0) + '）') + '</div>';
    elMenuItem.innerHTML = html;
  }
  // 鬼邮局楼层晋升（1F → 5F）+ 自由驾驭多种厉鬼（鬼眼 / 无头鬼影 / 鬼手 / 鬼血）
  function tryPromotePostFloor() {
    var cur = postFloorNow();
    if (cur >= 5) { shopMsg = '你已登临鬼邮局五楼——成为邮局顶层掌权者。'; if (itemsOpen) renderItemsPage(); return; }
    var info = postFloorInfo();
    if ((profile.pts || 0) < info.upCost) {
      shopMsg = '功勋不足：踏上鬼邮局 ' + (cur + 1) + ' 楼需要 ' + info.upCost + ' 功勋（当前 ' + (profile.pts || 0) + '）。先多接几封邮局送信任务！';
      if (itemsOpen) renderItemsPage();
      showToast('功勋不够（需 ' + info.upCost + '）');
      return;
    }
    profile.pts -= info.upCost;
    profile.postFloor = cur + 1;
    var nf = postFloorInfo();
    shopMsg = '晋升成功！你踏上了【鬼邮局 · ' + nf.title + '】，可同时驾驭上限提升至 ' + nf.maxGhosts + ' 只厉鬼！';
    saveProfile(); renderMenu(); if (itemsOpen) renderItemsPage();
    if (A && A.play) A.play('stamp');
    showToast('已晋升为鬼邮局·' + nf.title + '！');
  }
  function tryBindGhost(id) {
    var cg = E.CONTROLLABLE_GHOSTS && E.CONTROLLABLE_GHOSTS[id];
    if (!cg) return;
    if (hasGhostOwned(id)) {
      shopMsg = '你体内已经驾驭了【' + cg.name + '】。';
      if (itemsOpen) renderItemsPage(); return;
    }
    var pf = postFloorInfo();
    if (postFloorNow() < cg.minFloor) {
      shopMsg = '楼层不足：驾驭【' + cg.name + '】至少须晋升为鬼邮局 ' + cg.minFloor + ' 楼信使。';
      if (itemsOpen) renderItemsPage(); showToast('须先升至 ' + cg.minFloor + ' 楼信使'); return;
    }
    if (ownedGhostsNow().length >= pf.maxGhosts) {
      shopMsg = '驾驭上限已满（' + pf.title + ' 最多驾驭 ' + pf.maxGhosts + ' 只厉鬼）——请先晋升更高楼层扩容！';
      if (itemsOpen) renderItemsPage(); showToast('当前楼层驾驭上限已满'); return;
    }
    if ((profile.pts || 0) < cg.cost) {
      shopMsg = '功勋不足：在邮局驾驭【' + cg.name + '】需要 ' + cg.cost + ' 功勋（当前 ' + (profile.pts || 0) + '）。';
      if (itemsOpen) renderItemsPage(); showToast('功勋不足（需 ' + cg.cost + '）'); return;
    }
    profile.pts -= cg.cost;
    profile.ownedGhosts = ownedGhostsNow().concat([id]);
    if (id === 'eye') { profile.eyeMax = Math.max(1, profile.eyeMax || 0); }
    else { profile.activeSubGhost = id; }
    shopMsg = '驾驭成功！冰冷的灵异与你融为一体——你已驾驭【' + cg.name + '】！' + (id === 'eye' ? '（已解锁 Q 键鬼眼，可继续推进 1→8 层死机）' : '（已自动设为 G 键主动拼图，且被动常驻生效）');
    saveProfile(); renderMenu(); if (itemsOpen) renderItemsPage();
    if (A && A.play) { A.play('whisper'); A.play('stamp'); }
    showToast('成功驾驭厉鬼：' + cg.name + '！');
  }
  function tryEquipSubGhost(id) {
    if (!hasGhostOwned(id) || id === 'eye') return;
    profile.activeSubGhost = id;
    var cg = E.CONTROLLABLE_GHOSTS[id];
    shopMsg = '已将【' + (cg ? cg.name : id) + '】设为局内 G 键主动发动拼图（其余已驾驭厉鬼的被动效果仍全部同时生效）。';
    saveProfile(); renderMenu(); if (itemsOpen) renderItemsPage();
    if (A && A.play) A.play('blip');
  }

  // 功勋推进鬼眼死机：每次提升一档上限，四档起为第一次死机（侵蚀减半），逐档到八层
  function tryBuyDeadlock() {
    if (!hasGhostOwned('eye')) {
      shopMsg = '你尚未驾驭「鬼眼」——请先在上方【体内厉鬼 · 自由驾驭】栏中驾驭鬼眼。';
      if (itemsOpen) renderItemsPage(); showToast('请先驾驭鬼眼'); return;
    }
    var cur = eyeMaxNow();
    if (cur >= 8) { shopMsg = '鬼眼已经走到第八档——八层大范围重启已经解开了。'; if (itemsOpen) renderItemsPage(); showToast('鬼眼已经八档了。'); return; }
    var cost = EYE_UP_COST[cur];
    if ((profile.pts || 0) < cost) { shopMsg = '功勋不够：下一阶【' + eyeNextLabel() + '】要 ' + cost + ' 功勋，还差 ' + (cost - (profile.pts || 0)) + '。去接几单悬赏更高、带额外酬劳的副本。'; if (itemsOpen) renderItemsPage(); showToast('功勋不够（要 ' + cost + '）。'); return; }
    profile.pts -= cost;
    profile.eyeMax = cur + 1;
    profile.eyeVersion = 2;
    profile.deadlock = profile.eyeMax >= 4;
    if (profile.eyeMax === 4) shopMsg = '第一次死机完成：鬼眼能开到四档，睁眼侵蚀减半。后面还有五档送走、六档静止鬼域、七档重启自身、八档大范围重启——继续攒功勋。';
    else if (profile.eyeMax === 8) shopMsg = '鬼眼八档：五档送走、六档静止鬼域、七档重启自身、八档大范围重启全部解开。';
    else shopMsg = '鬼眼推进到' + EYE_NUM[profile.eyeMax] + '档（' + profile.eyeMax + '/8）——下一阶要 ' + (eyeNextCost() || 0) + ' 功勋。' + (profile.eyeMax >= 4 ? '侵蚀减半仍在。' : '四档起第一次死机、侵蚀减半。');
    saveProfile();
    renderMenu();
    if (itemsOpen) renderItemsPage();
    showToast('鬼眼推进到' + EYE_NUM[profile.eyeMax] + '档。');
  }

  // ---------- 新的标题主页 / 副本选择 / 个人物品 ----------
  function playHubMusic() { if (A && A.setMusic) A.setMusic({ mode: 'hub', scene: 'hub', ghost: null, candle: false, day: false, near: 0 }); }
  function openProfilePage() {
    A.init();
    playHubMusic();
    titleOpen = false; selectOpen = false; menuOpen = false; casesOpen = false; itemsOpen = false; tasksOpen = false; briefOpen = false; profileOpen = true;
    elTitle.classList.add('hidden'); elSelect.classList.add('hidden'); elMainMenu.classList.add('hidden'); elCases.classList.add('hidden'); elItemsPage.classList.add('hidden'); elTasks.classList.add('hidden'); elBriefing.classList.add('hidden');
    elHud.classList.add('hud-off');
    renderProfilePage();
    elProfilePage.classList.remove('hidden');
  }
  function openCases() {
    A.init();
    playHubMusic();
    titleOpen = false; selectOpen = false; menuOpen = false; casesOpen = true; itemsOpen = false; profileOpen = false; tasksOpen = false; briefOpen = false;
    elTitle.classList.add('hidden'); elSelect.classList.add('hidden'); elMainMenu.classList.add('hidden'); elItemsPage.classList.add('hidden'); elProfilePage.classList.add('hidden'); elTasks.classList.add('hidden'); elBriefing.classList.add('hidden');
    elHud.classList.add('hud-off');
    ensureTasks();
    if (taskIdx >= profile.tasks.length) taskIdx = 0;
    if (taskIdx < 0) taskIdx = 0;
    elCases.classList.remove('hidden');
    renderCaseBoard();
  }
  function closeCases() { casesOpen = false; elCases.classList.add('hidden'); openMenu(); }
  function refreshTasks() {
    // 若有尚未手动领取的酬劳，刷新前先自动代领入库，绝不让玩家白打
    var autoPts = 0;
    if (profile.pendingRewards) {
      var pKeys = Object.keys(profile.pendingRewards);
      for (var pi = 0; pi < pKeys.length; pi++) {
        var resC = claimTaskReward(pKeys[pi]);
        if (resC && resC.claim) autoPts += (resC.claim.pts || 0);
      }
    }
    profile.tasks = E.makeTasks(6);
    profile.taskDone = {};
    profile.pendingRewards = {};
    taskIdx = 0; currentTask = null;
    saveProfile();
    renderCaseBoard();
    if (elCaseCount) elCaseCount.textContent = '已刷新 · 6 宗新卷宗';
    if (autoPts > 0) showToast('已自动为你领取未领酬劳（功勋 +' + autoPts + '），并刷新 6 宗新卷宗。');
    A.play('blip');
  }
  function caseTagsHtml(t) {
    var tags = ['<span class="detail-tag">' + esc(E.TASK_INFO[t.mission].name) + '</span>',
      '<span class="detail-tag">' + (t.env.daylight ? '白昼班' : '夜班') + '</span>'];
    if (t.ghostCount > 1) tags.push('<span class="detail-tag danger">厉鬼 ×' + t.ghostCount + '</span>');
    if (t.env.mut && t.env.mut !== 'normal' && E.MUT_INFO[t.env.mut]) tags.push('<span class="detail-tag">' + esc(E.MUT_INFO[t.env.mut].name) + '</span>');
    if (t.env.domain) tags.push('<span class="detail-tag danger">开局鬼域</span>');
    return tags.join('');
  }
  function renderCaseBoard() {
    ensureTasks();
    if (!profile.tasks || !profile.tasks.length) profile.tasks = E.makeTasks(6);
    if (taskIdx >= profile.tasks.length) taskIdx = 0;
    if (taskIdx < 0) taskIdx = 0;
    var cards = '';
    for (var i = 0; i < profile.tasks.length; i++) {
      var t = profile.tasks[i], ti = E.TASK_INFO[t.mission] || E.TASK_INFO.seal;
      var pending = !!(profile.pendingRewards && profile.pendingRewards[t.id]);
      var done = !pending && !!(profile.taskDone && profile.taskDone[t.id]);
      var lId = t.letter || ({ C: 'white', B: 'yellow', A: 'red', S: 'black' }[t.grade] || 'yellow');
      var lName = t.letterName || ({ white: '白信', yellow: '黄信', red: '红信', black: '黑信' }[lId] || '黄信');
      cards += '<button type="button" class="case-card' + (i === taskIdx ? ' sel' : '') + (pending ? ' claimable' : '') + (done ? ' done' : '') + '" data-i="' + i + '">' +
        '<span class="case-grade g-' + esc(t.grade) + '">' + esc(t.grade) + '</span>' +
        '<span class="case-code"><i class="po-letter l-' + esc(lId) + '">' + esc(lName) + '</i> 卷宗 ' + (i < 9 ? '0' : '') + (i + 1) + ' · ' + esc(t.place || '大昌市') + ' · ' + (t.env.daylight ? '白班' : '夜班') + '</span>' +
        '<span class="case-title">' + esc(t.sceneName || '封锁区') + ' · ' + esc(ti.name) + '送信</span>' +
        '<span class="case-tags"><span class="case-tag">' + esc(lName) + '</span><span class="case-tag">' + esc(ti.name) + '</span><span class="case-tag">' + esc(t.grade) + ' 级</span>' + (t.ghostCount > 1 ? '<span class="case-tag">群鬼 ×' + t.ghostCount + '</span>' : '') + (t.env.mut && t.env.mut !== 'normal' && E.MUT_INFO[t.env.mut] ? '<span class="case-tag">' + esc(E.MUT_INFO[t.env.mut].name) + '</span>' : '') + '</span>' +
        '<span class="case-reward">' + (pending ? '★ 已完成 · 点击领取酬劳并换新信' : ('酬劳：功勋 ' + t.reward.pts + ' · ' + esc(itemsToText(t.reward.items)))) + '</span>' +
        '<span class="case-stamp">' + (pending ? '待领奖励' : (done ? '已结案' : (t.ghostCount > 1 ? '群鬼' : esc(lName)))) + '</span>' +
        '</button>';
    }
    elCaseList.innerHTML = cards;
    if (elCaseCount) elCaseCount.textContent = profile.tasks.length + ' 封待送';
    var pfC = postFloorInfo();
    if (elCasesProfile) elCasesProfile.innerHTML = '<span>' + esc(pfC.title) + '</span> · 功勋 <b>' + (profile.pts || 0) + '</b> · ' + esc(ghostsSummaryText());
    renderCaseDetail();
  }
  function defaultLoadoutFor(grade) {
    var cap = GRADE_CARRY[grade] || 4;
    var inv = profile.inv || {};
    var out = {}, used = 0;
    if ((inv.knife || 0) > 0) out.knife = 1;
    var specialOrder = ['music', 'porcelain', 'mirror', 'charm', 'doll', 'white', 'cloak', 'skin', 'coin', 'incense'];
    for (var i = 0; i < specialOrder.length && used < cap; i++) {
      var k = specialOrder[i];
      if ((inv[k] || 0) > 0) { out[k] = 1; used++; }
    }
    var fillOrder = ['candle', 'nail', 'box', 'charm', 'mirror', 'porcelain', 'doll', 'music', 'white', 'cloak', 'coin', 'skin', 'incense'];
    for (var j = 0; j < fillOrder.length && used < cap; j++) {
      var fk = fillOrder[j];
      var have = inv[fk] || 0, cur = out[fk] || 0;
      if (have <= cur) continue;
      var take = Math.min(have - cur, cap - used);
      out[fk] = cur + take; used += take;
    }
    return out;
  }
  function loadoutConsumableCount(lo) {
    var sum = 0;
    for (var k in lo) if (!PERM_ITEMS[k] && lo[k] > 0) sum += lo[k];
    return sum;
  }
  function ensureLoadoutFor(grade) {
    var cap = GRADE_CARRY[grade] || 4;
    var inv = profile.inv || {};
    if (!runLoadout || runLoadoutGrade !== grade) {
      runLoadout = defaultLoadoutFor(grade);
      runLoadoutGrade = grade;
      return runLoadout;
    }
    if (PERM_ITEMS.knife) runLoadout.knife = ((inv.knife || 0) > 0 && runLoadout.knife !== 0) ? 1 : 0;
    var sum = 0;
    for (var k in runLoadout) {
      if (PERM_ITEMS[k]) continue;
      var v = Math.max(0, Math.min(inv[k] || 0, runLoadout[k] | 0));
      if (sum + v > cap) v = Math.max(0, cap - sum);
      runLoadout[k] = v; sum += v;
    }
    return runLoadout;
  }
  function renderLoadoutHtml(grade) {
    var cap = GRADE_CARRY[grade] || 4;
    var inv = profile.inv || {};
    var lo = ensureLoadoutFor(grade);
    var used = loadoutConsumableCount(lo);
    var h = '<div class="detail-loadout">';
    h += '<div class="lo-head"><div><b>出勤配装</b> · 消耗品限带 <em class="' + (used >= cap ? 'full' : '') + '">' + used + '/' + cap + '</em> 件 <span>（难度限额：C6 / B4 / A3 / S2）</span></div>' +
      '<div class="lo-acts"><button type="button" data-lo-auto="1">推荐</button><button type="button" data-lo-clear="1">清空</button></div></div>';
    h += '<div class="lo-sub">总部默认配发：红鬼烛×1、棺材钉×1、黄金盒×1（不占限额）</div>';
    var hasKnife = (inv.knife || 0) > 0;
    h += '<div class="lo-perm">' +
      '<span><b>老旧柴刀</b> <em>永久灵异武器 · 挥砍不消耗 · 不占消耗品名额</em></span>' +
      (hasKnife
        ? '<button type="button" class="' + (lo.knife ? 'on' : '') + '" data-lo-knife="1">' + (lo.knife ? '✓ 已随身携带' : '点击携带') + '</button>'
        : '<span class="lo-none">未拥有（可于个人物品兑换）</span>') +
      '</div>';
    var rows = '';
    for (var k in ITEM_NAMES) {
      if (PERM_ITEMS[k]) continue;
      var stock = inv[k] || 0;
      if (stock <= 0) continue;
      var cur = lo[k] || 0;
      var canAdd = cur < stock && used < cap;
      rows += '<div class="lo-item' + (cur > 0 ? ' active' : '') + '">' +
        '<span class="lo-name">' + esc(ITEM_NAMES[k]) + ' <i>库×' + stock + '</i></span>' +
        '<span class="lo-ctrl">' +
          '<button type="button" data-lo-dec="' + esc(k) + '"' + (cur <= 0 ? ' disabled' : '') + '>−</button>' +
          '<b>' + cur + '</b>' +
          '<button type="button" data-lo-inc="' + esc(k) + '"' + (!canAdd ? ' disabled' : '') + '>+</button>' +
        '</span></div>';
    }
    h += rows ? ('<div class="lo-grid">' + rows + '</div>') : '<div class="lo-empty">仓库暂无额外消耗品（可在主菜单「个人物品」用功勋兑换）。</div>';
    h += '</div>';
    return h;
  }
  function renderCaseDetail() {
    var prevScroll = elCaseDetail ? elCaseDetail.scrollTop : 0;
    var t = profile.tasks[taskIdx];
    if (!t) { elCaseDetail.innerHTML = '<div class="detail-empty">卷宗是空的。点右上角「刷新副本」重新下发。</div>'; if (elCaseGo) elCaseGo.disabled = true; return; }
    var ti = E.TASK_INFO[t.mission] || E.TASK_INFO.seal;
    var d = E.DIFFS[t.grade] || E.DIFFS.B;
    var pending = profile.pendingRewards && profile.pendingRewards[t.id];
    var done = !pending && !!(profile.taskDone && profile.taskDone[t.id]);
    var rewardItems = '';
    var srcItems = pending ? (pending.items || {}) : (t.reward.items || {});
    for (var rk in srcItems) if (srcItems[rk] > 0) rewardItems += '<span>' + esc(ITEM_NAMES[rk] || rk) + ' ×' + srcItems[rk] + '</span>';
    var ghostLine = t.ghostCount > 1 ? ('已确认 <b>' + t.ghostCount + ' 只厉鬼</b>。收押一只后还会再醒；全部处理完才算结案。') : '一只厉鬼，种类不明——先进去验尸、观察，看透它的规律。';
    var html = '';
    html += '<div class="detail-kicker">' + (pending ? '大昌市总部 · 已结案待领酬劳' : ('大昌市总部 · 未办结卷宗 ' + (taskIdx < 9 ? '0' : '') + (taskIdx + 1))) + '</div>';
    html += '<div class="detail-head"><span class="detail-grade g-' + esc(t.grade) + '">' + esc(t.grade) + '</span><div><div class="detail-title">' + esc(t.sceneName || '封锁区') + ' · ' + esc(ti.name) + '送信</div><div class="detail-code">' + esc(t.code) + '</div></div></div>';
    html += '<div class="detail-tags">' + caseTagsHtml(t) + '</div>';
    if (pending) {
      html += '<div class="detail-claim-banner"><b>✓ 副本已完成（' + esc(pending.note || '总部核验通过') + '）</b><br>点击下方「领取奖励并更换新副本」，功勋与灵异物品立即入库，该栏位自动下发一宗全新卷宗。</div>';
    }
    html += '<div class="detail-desc">' + esc(t.desc) + '</div>';
    if (!pending) html += renderLoadoutHtml(t.grade);
    html += '<div class="detail-reward"><div class="detail-kicker">' + (pending ? '待领取酬劳 · 点击下方按钮入库' : '完成酬劳 · 总部结算') + '</div><div class="detail-reward-item"><b>功勋 ' + (pending ? pending.pts : t.reward.pts) + '</b>' + (rewardItems || '<span>无额外物品</span>') + '</div>' +
      (t.reward.note ? '<div class="detail-note">' + esc(t.reward.note) + (t.grade === 'A' || t.grade === 'S' ? ' · 含高难悬赏加成' : '') + '</div>' : '') + '</div>';
    if (t.ghostCount > 1 || t.grade === 'A' || t.grade === 'S') html += '<div class="detail-warn">高风险：带够棺材钉与黄金盒。群鬼副本总部会额外配发关押耗材；每收押一只，下一只会立刻醒来。</div>';
    html += '<div class="detail-grid">' +
      '<div class="detail-row"><span class="detail-label">任务目标</span><span class="detail-value"><b>' + esc(ti.name) + '</b>：' + esc(ti.goal) + '</span></div>' +
      '<div class="detail-row"><span class="detail-label">厉鬼情报</span><span class="detail-value">' + ghostLine + '</span></div>' +
      '<div class="detail-row"><span class="detail-label">现场传闻</span><span class="detail-value">' + esc(t.sign) + '</span></div>' +
      '<div class="detail-row"><span class="detail-label">环境</span><span class="detail-value">' + (t.env.daylight ? '白昼班' : '夜班') + ' · ' + esc((t.sceneName || '福仁商场') + (t.place ? ' / ' + t.place : '')) + (t.env.mut && t.env.mut !== 'normal' && E.MUT_INFO[t.env.mut] ? ' · ' + esc(E.MUT_INFO[t.env.mut].name) : '') + '</span></div>' +
      '<div class="detail-row"><span class="detail-label">事件等级</span><span class="detail-value">' + esc(t.grade) + ' 级 · ' + esc(d.name) + ' · 鬼烛消耗 ×' + d.candle + ' · 鬼眼压制需 ' + d.suppressLv + ' 档 · 棺材钉 ' + (E.PIN_TIME * d.pin).toFixed(1) + ' 秒</span></div>' +
      '</div>';
    html += '<div class="detail-note">现场散落着与厉鬼规矩相合的旧物：踩近、直视、弄出声响或伸手去碰，都可能立刻招来它。看清了再去碰。</div>';
    elCaseDetail.innerHTML = html;
    elCaseDetail.scrollTop = prevScroll;
    if (elCaseGo) {
      elCaseGo.disabled = done;
      elCaseGo.classList.toggle('claim-mode', !!pending);
      elCaseGo.textContent = pending
        ? ('★ 领取奖励并更换新副本（+' + pending.pts + ' 功勋）')
        : (done ? '这单已结案' : '接单出发 · 进入' + (t.sceneName || '封锁区'));
    }
  }
  function tryBuyItem(k) {
    var cost = ITEM_SHOP_COST[k];
    if (!cost || !ITEM_NAMES[k]) return;
    if (PERM_ITEMS[k] && profile.inv && (profile.inv[k] || 0) > 0) {
      shopMsg = '【' + ITEM_NAMES[k] + '】为永久灵异武器，你已拥有，挥砍不消耗，无需重复申领。';
      if (itemsOpen) renderItemsPage();
      showToast('已永久拥有老旧柴刀，无需重复购买。');
      return;
    }
    if ((profile.pts || 0) < cost) {
      shopMsg = '功勋不够：兑换【' + ITEM_NAMES[k] + '】需 ' + cost + ' 功勋，当前 ' + (profile.pts || 0) + '。';
      if (itemsOpen) renderItemsPage();
      showToast('功勋不够（需 ' + cost + '）。');
      return;
    }
    profile.pts -= cost;
    profile.inv = profile.inv || {};
    profile.inv[k] = (profile.inv[k] || 0) + 1;
    shopMsg = '已从总部灵异库申领【' + ITEM_NAMES[k] + '】×1（当前库存 ×' + profile.inv[k] + '，剩余功勋 ' + profile.pts + '）。';
    saveProfile();
    renderMenu();
    if (itemsOpen) renderItemsPage();
    if (A && A.play) A.play('blip');
    showToast('已兑换：' + ITEM_NAMES[k]);
  }
  function openItemsPage() {
    A.init();
    playHubMusic();
    titleOpen = false; selectOpen = false; menuOpen = false; casesOpen = false; profileOpen = false; tasksOpen = false; briefOpen = false; itemsOpen = true;
    elTitle.classList.add('hidden'); elSelect.classList.add('hidden'); elMainMenu.classList.add('hidden'); elCases.classList.add('hidden'); elProfilePage.classList.add('hidden'); elTasks.classList.add('hidden'); elBriefing.classList.add('hidden');
    elHud.classList.add('hud-off');
    elItemsPage.classList.remove('hidden');
    renderItemsPage();
  }
  function renderItemsPage() {
    if (!elItemsBody) return;
    var prevScroll = elItemsBody.scrollTop, keepBuyFocus = !!(document.activeElement && document.activeElement.id === 'buy-deadlock');
    var baseGo = { candle: 1, nail: 1, box: 1 };
    var pfNow = postFloorNow(), pfInf = postFloorInfo();
    var flSteps = '';
    for (var fi = 1; fi <= 5; fi++) {
      var fcl = fi < pfNow ? 'done' : (fi === pfNow ? 'now' : (fi === pfNow + 1 ? 'next' : 'lock'));
      flSteps += '<span class="eye-step ' + fcl + '">' + fi + 'F·' + (E.POST_FLOORS[fi] ? E.POST_FLOORS[fi].letterName : '') + '</span>';
    }
    var html = '<div class="inv-section"><h3>鬼邮局 · 信使楼层晋升（' + pfNow + ' / 5 楼）</h3><div class="inv-grid"><div class="inv-item ready" style="grid-column:1/-1">' +
      '<div class="inv-name">当前身份：鬼邮局 · ' + esc(pfInf.title) + '（' + esc(pfInf.role) + '）</div>' +
      '<div class="inv-count">当前功勋 ' + (profile.pts || 0) + ' · 体内厉鬼容量 ' + ownedGhostsNow().length + ' / ' + pfInf.maxGhosts + (pfNow < 5 ? ' · 登临 ' + (pfNow + 1) + ' 楼需 ' + pfInf.upCost + ' 功勋' : ' · 已登顶五楼') + '</div>' +
      '<div class="inv-desc">' + esc(pfInf.desc) + '</div>' +
      '<div class="eye-steps">' + flSteps + '</div>' +
      '<div class="inv-shop">' + (pfNow < 5 ? '<button type="button" id="btn-post-up">' + pfInf.upCost + ' 功勋 · 踏上鬼邮局 ' + (pfNow + 1) + ' 楼（扩容至 ' + (E.POST_FLOORS[pfNow + 1] ? E.POST_FLOORS[pfNow + 1].maxGhosts : 4) + ' 鬼）</button>' : '<span>★ 五楼掌权者 · 全部驾驭槽位已解锁</span>') + '</div>' +
      '</div></div></div>';

    // 自由驾驭厉鬼大厅（鬼眼 / 无头鬼影 / 鬼手 / 鬼血）
    var curSubG = activeSubGhostNow();
    html += '<div class="inv-section"><h3>体内厉鬼 · 自由驾驭与拼图平衡（已驾驭 ' + ownedGhostsNow().length + ' / ' + pfInf.maxGhosts + '）</h3><div class="inv-grid">';
    var gOrder = E.CONTROLLABLE_ORDER || ['eye', 'shadow', 'hand', 'blood'];
    for (var gi2 = 0; gi2 < gOrder.length; gi2++) {
      var gid = gOrder[gi2], cg = E.CONTROLLABLE_GHOSTS[gid];
      if (!cg) continue;
      var owned = hasGhostOwned(gid);
      var isActSub = (owned && gid !== 'eye' && curSubG === gid);
      var actHtml = '';
      if (owned) {
        if (gid === 'eye') actHtml = '<div class="inv-shop" style="margin-top:6px"><button type="button" class="disabled" disabled>✓ 核心已驾驭（Q / V / R 操控）</button></div>';
        else if (isActSub) actHtml = '<div class="inv-shop" style="margin-top:6px"><button type="button" class="disabled" disabled>★ 当前 G 键主动拼图</button></div>';
        else actHtml = '<div class="inv-shop" style="margin-top:6px"><button type="button" data-equip-ghost="' + esc(gid) + '">设为 G 键主动技能</button></div>';
      } else {
        actHtml = '<div class="inv-shop" style="margin-top:6px"><button type="button" data-bind-ghost="' + esc(gid) + '">' + cg.cost + ' 功勋 · 驾驭「' + esc(cg.name) + '」（需 ' + cg.minFloor + ' 楼）</button></div>';
      }
      html += '<div class="inv-item ' + (owned ? 'ready' : 'zero') + '">' +
        '<div class="inv-name">' + esc(cg.name) + ' <em style="font-size:11px;color:#c9a66b">[' + esc(cg.tag) + ']</em></div>' +
        '<div class="inv-count">' + (owned ? (gid === 'eye' ? ('已驾驭 · 当前 ' + eyeMaxNow() + '/8 层') : '已驾驭 · 被动常驻生效') : ('未驾驭 · 需 ' + cg.minFloor + ' 楼 · ' + cg.cost + ' 功勋')) + '</div>' +
        '<div class="inv-desc"><b>主动：</b>' + esc(cg.active) + '<br><b>被动：</b>' + esc(cg.passive) + '</div>' +
        actHtml + '</div>';
    }
    html += '</div></div>';

    html += '<div class="inv-section"><h3>出勤与配装规则</h3><div class="inv-item ready" style="grid-column:1/-1"><div class="inv-desc">出发前可在卷宗详情里自由勾选本局要带入的仓库道具；<b>副本难度越高，消耗品限带数量越严（C 级 6 件 / B 级 4 件 / A 级 3 件 / S 级 2 件）</b>，未用完的消耗品结算自动归还仓库。<br><b>老旧柴刀</b>为永久灵异武器，挥砍不消耗、不占消耗品携带名额；<b>红鬼烛×1、棺材钉×1、黄金盒×1</b> 由邮局基础配发。</div></div></div>';
    html += '<div class="inv-section"><h3>仓库物品（' + (Object.keys(ITEM_NAMES).filter(function (k) { return (profile.inv && profile.inv[k]) > 0; }).length) + ' 种有库存）</h3><div class="inv-grid">';
    for (var k in ITEM_NAMES) {
      var n = (profile.inv && profile.inv[k]) || 0;
      var isPerm = !!PERM_ITEMS[k];
      var total = n + (baseGo[k] || 0);
      var scost = ITEM_SHOP_COST[k] || 0;
      var cntTxt = isPerm ? (n > 0 ? '永久持有 · 挥砍不消耗' : '未拥有') : ('仓库 ×' + n + (baseGo[k] ? '　·　出勤配发 ×' + baseGo[k] : ''));
      var buyBtn = '';
      if (scost) {
        if (isPerm && n > 0) buyBtn = '<div class="inv-shop" style="margin-top:6px"><button type="button" class="disabled" disabled>已永久持有</button></div>';
        else buyBtn = '<div class="inv-shop" style="margin-top:6px"><button type="button" data-buy="' + esc(k) + '">' + scost + ' 功勋 · 申领 ×1</button></div>';
      }
      html += '<div class="inv-item ' + (total > 0 ? 'ready' : 'zero') + '">' +
        '<div class="inv-name">' + esc(ITEM_NAMES[k]) + '</div>' +
        '<div class="inv-count">' + cntTxt + '</div>' +
        '<div class="inv-desc">' + esc(ITEM_DESC[k] || '') + '</div>' +
        buyBtn +
        '</div>';
    }
    html += '</div></div>';
    var em = eyeMaxNow(), ec = eyeNextCost();
    var eyeSteps = '';
    for (var esi2 = 1; esi2 <= 8; esi2++) {
      var scl = esi2 < em ? 'done' : esi2 === em ? 'now' : esi2 === em + 1 ? 'next' : 'lock';
      eyeSteps += '<span class="eye-step ' + scl + '">' + EYE_NUM[esi2] + '档</span>';
    }
    html += '<div class="inv-section"><h3>鬼眼 · 死机成长（' + em + ' / 8 档）</h3><div class="inv-grid"><div class="inv-item ready" style="grid-column:1/-1">' +
      '<div class="inv-name">鬼眼 · ' + eyeStateLabel() + '</div>' +
      '<div class="inv-count">当前功勋 ' + (profile.pts || 0) + (em < 8 ? '　·　下一阶要 ' + ec + ' 功勋' : '　·　八档已到顶') + '</div>' +
      '<div class="inv-desc">从<b>一档</b>起步：做副本拿功勋，一档一档把鬼眼推进到死机。四档＝第一次真正死机（睁眼侵蚀减半）；五档送走、六档静止鬼域、七档重启自身、八档大范围重启逐层解开。也可以在副本里碰到第二只鬼时按 E「死机融合」，免费顶开一档。</div>' +
      '<div class="inv-desc"><b>开得越深，每秒侵蚀越快</b>：一档 3.6 / 二档 6.0 / 三档 9.5 / 四档 12 / 五档 18 / 六档 26 / 七档 34 / 八档 44（每秒，再乘难度系数 C 0.85 / B 1 / A 1.15 / S 1.3；已死机减半）。高层鬼域无免费盾，须实时承受侵蚀代价。</div>' +
      '<div class="eye-steps">' + eyeSteps + '</div>' +
      '<div class="inv-shop">' + (em <= 0 ? '<span>尚未驾驭鬼眼（请先在上方驾驭「鬼眼」）</span>' : (em < 8 ? '<button type="button" id="buy-deadlock">' + ec + ' 功勋 · 推进到' + eyeNextLabel() + '</button>' : '<span>八档 · 大重启已解开</span>')) + '</div>' +
      '</div></div></div>';
    if (shopMsg) html += '<div class="detail-note" style="margin-top:8px">' + esc(shopMsg) + '</div>';
    elItemsBody.innerHTML = html;
    elItemsBody.scrollTop = prevScroll;
    if (keepBuyFocus) {
      var nb = document.getElementById('buy-deadlock');
      if (nb) nb.focus(); else if (elItemsBack) elItemsBack.focus();
    }
  }
  function openMenuFromItems() { itemsOpen = false; elItemsPage.classList.add('hidden'); openMenu(); }
  function openMenuFromProfile() { profileOpen = false; elProfilePage.classList.add('hidden'); openMenu(); }
  function openMenu() {
    A.init();
    playHubMusic();
    selectOpen = false; titleOpen = false; tasksOpen = false; profileOpen = false; briefOpen = false; casesOpen = false; itemsOpen = false;
    elTitle.classList.add('hidden'); elSelect.classList.add('hidden'); elTasks.classList.add('hidden'); elProfilePage.classList.add('hidden'); elBriefing.classList.add('hidden'); elCases.classList.add('hidden'); elItemsPage.classList.add('hidden');
    elHud.classList.add('hud-off');
    menuOpen = true;
    hubIdx = 0;
    elMainMenu.classList.remove('hidden');
    renderMenu();
  }
  // 接单：直接进这单的副本（不再有确认页）
  function startTask(i) {
    ensureTasks();
    if (i < 0 || i >= profile.tasks.length) return;
    taskIdx = i;
    currentTask = profile.tasks[i];
    chosenDiff = currentTask.grade;
    menuOpen = false;
    A.init();
    prepareRun();
    enterGame();
  }
  function closeSidePanels() {
    tasksOpen = false; profileOpen = false;
    elTasks.classList.add('hidden'); elProfilePage.classList.add('hidden');
  }
  function itemsToText(items) {
    var a = [];
    for (var k in items) if (items[k] > 0) a.push(ITEM_NAMES[k] + '×' + items[k]);
    return a.length ? a.join('、') : '无';
  }
  function renderTasks() {
    var html = '<div class="a-sec">这栋楼里有三种单子（每局随机分到一种，出发前的简报里会写）</div>';
    for (var i = 0; i < E.MISSIONS.length; i++) {
      var m = E.MISSIONS[i], ti = E.TASK_INFO[m];
      html += '<div class="task-card"><b>【' + esc(ti.name) + '】</b><p class="tk-goal">' + esc(ti.goal) + '</p><p class="tk-desc">' + esc(ti.desc) + '</p></div>';
    }
    html += '<div class="a-sec">事件等级 · 鬼的强度 &amp; 完成奖励（关押成功时）</div>';
    for (var di = 0; di < E.DIFF_ORDER.length; di++) {
      var g = E.DIFF_ORDER[di], d = E.DIFFS[g], rw = E.rewardFor(g, 'capture', { grade: 'B' });
      html += '<div class="task-card"><b><span class="diff-grade g-' + g + '">' + g + '</span> ' + esc(d.name) + '级</b>' +
        '<p class="tk-goal">烛 ×' + d.candle + '　·　鬼眼压制：' + (d.suppressLv === 2 ? '二档就压得住' : '二档压不住，要三档') + '　·　棺材钉 ' + (E.PIN_TIME * d.pin).toFixed(1) + ' 秒　·　鬼速 ×' + d.speed + '　·　鬼域收拢 ' + d.escalation.join('/') + ' 秒　·　开局在鬼域 ' + Math.round(d.domainChance * 100) + '%</p>' +
        '<p class="tk-desc">' + esc(d.desc) + '</p>' +
        '<p class="tk-reward">奖励：功勋 ' + rw.pts + '（关押评级 A +8 / S +15）　·　' + esc(itemsToText(rw.items)) + '</p></div>';
    }
    html += '<div class="a-sec">其它</div><div class="task-card"><p class="tk-desc">回收（把现场多出来的那件灵异物品找出来、带走就完事）：功勋 ×0.8，奖励同上。守夜（撑到天亮就行）：功勋 ×0.8，奖励同上。带人（带出 ≥1 个活人）：功勋 ×0.6，奖励 红鬼烛×1。活着出来但没带人：只有 4 点。死亡：0。</p>' +
      '<p class="tk-desc"><b>鬼有 11 种</b>，各有各的规矩（背对着才杀人的、落单才动手的、叫你名字不能应的、咳的时候不能动的、不能直视的……）。级别越高，出的鬼越凶：C 级只出影/哭/绳/敲门，A·S 级才遇得到鬼叫名、咳嗽鬼、鬼画、鬼差。每只鬼的规律<b>结算和图鉴（P）</b>里会写清楚。</p>' +
      '<p class="tk-desc">副本里还能捡到<b>灵异残物</b>（入图鉴、压侵蚀），运气好能遇到<b>第二只鬼</b>（把手按上去 → 死机融合 → 鬼眼上限免费顶开一档）；鬼眼从一档起步，做副本攒功勋，在个人物品页逐档推进死机，直到八档。</p>' +
      '<p class="tk-desc">原著三句话：鬼杀不死，能对付鬼的只有鬼，要动它先看懂它的规矩。现实里几乎看不见鬼——睁鬼眼才看得到红影（一档 150px、二档 260px、三档全看清；开得越深侵蚀越快），红鬼烛的火光照到它也会现形，鬼绳和鬼画看着就是绳和画。看透规矩要攒两条凭据（验尸 / 读现场记录 / 挨它一下没死；鬼镜、人皮纸直接看透）。关押的门路：① 趁它动不了（鬼域定身 / 镇魂符 / 鬼镜 / 烛火燎退 / 停时）钉棺材钉，再按住黄金盒 0.75 秒 ② 三档鬼域定死 + 黄金盒 ③ 鬼眼六层「送走」（只对 C·B 级）。红鬼烛、血衣、铜钱、引魂香能帮你脱身。</p></div>' +
      '<div class="a-sec">灵异事件现场（8 种副本，按级别随机）</div>';
    for (var scK in E.SCENES) { var sc = E.SCENES[scK]; html += '<div class="task-card"><b>' + esc(sc.name) + '</b> <span class="tk-reward">' + (sc.twist ? '怪毛病：' + esc(sc.twist) : '') + '</span><p class="tk-goal">' + sc.grades.join(' / ') + ' 级　·　' + esc(sc.floors.join(' / ')) + '</p><p class="tk-desc">' + esc(sc.note || '和别处一样，只是黑。') + '</p></div>'; }
    elTasksBody.innerHTML = html;
  }
  function renderProfilePage() {
    var html = '<div class="a-sec">驭鬼者 杨间</div>' +
      '<div class="clue"><p>功勋 ' + (profile.pts || 0) + '　·　出勤 ' + (profile.runs || 0) + ' 次　·　关押 ' + (profile.caps || 0) + '　·　没回来 ' + (profile.deaths || 0) + '　·　逃生 ' + (profile.esc || 0) + '</p></div>' +
      '<div class="a-sec">仓库（下次出勤全部带上，没用完的带回来）</div><div class="clue"><p>' + esc(invText()) + '</p></div>';
    html += '<div class="a-sec">鬼眼 · 死机成长</div><div class="clue"><p>' +
      '当前 <b>' + eyeStateLabel() + '（' + eyeMaxNow() + ' / 8）</b>。初始只有一档，做副本攒功勋，在「个人物品」里一档一档推进；副本里碰到第二只鬼按 E 死机融合，也能免费顶开一档。四档＝第一次真正死机（睁眼侵蚀减半），之后五档送走、六档静止鬼域、七档重启自身、八档大范围重启逐层解开。' +
      (eyeMaxNow() < 8 ? ' 下一阶【' + eyeNextLabel() + '】要 <b>' + eyeNextCost() + ' 功勋</b>。' : ' <b>八档已到顶。</b>') +
      '</p><p><b>鬼眼档位 → 每秒侵蚀</b>：一档 3.6 / 二档 6.0 / 三档 9.5 / 四档 12 / 五档 18 / 六档 20 / 七档 25 / 八档 32（每秒，再乘难度系数；四档死机后减半，高上限驭鬼者开各层均有显著减免）。按住 Q 每 0.6 秒多睁一只，松手停在当前重数。</p>' +
      '<p><b>五层·鬼域送走</b>：看透规律后可直接放逐域内 C/B 级厉鬼；对 A/S 级无效并触发反噬追杀。<br>' +
      '<b>六层·静止鬼域</b>：启层仅附加 +2% 侵蚀，定住 C/B 级厉鬼与环境；A/S 级亦会被迟滞至 0.06× 长达 14~18 秒，留足时间钉死装盒或衔接重启。<br>' +
      '<b>七层·重启自身（R）</b>：原地回溯自身状态（位置不变）——血量回满、侵蚀回落（16% / 28% / 42%）、清除八音盒诅咒与鬼的锁定状态，但厉鬼、时间、活人与已消耗道具绝不退回；每局至多 3 次，重启后闭眼回气 8 秒。<br>' +
      '<b>八层·大范围重启（R）</b>：每局 1 次，将整片区域倒回 60 秒前（含活人生死、地上残物、鬼域扩张与厉鬼的位置/肢解状态，因果对称），消耗品不返还，附加 +24% 侵蚀并闭眼 18 秒；S 级厉鬼具备重启抗性，重启后会立刻锁定玩家暴怒追杀。</p></div>';
    html += '<div class="a-sec">灵异残物图鉴（' + Object.keys(profile.relics || {}).length + '/' + E.RELICS.length + '）</div><div class="clue"><p>';
    var rp = [];
    for (var i = 0; i < E.RELICS.length; i++) rp.push(profile.relics && profile.relics[E.RELICS[i].name] ? ('<b>' + esc(E.RELICS[i].name) + '</b>') : '？？？');
    html += rp.join('　·　') + '</p></div>';
    var gseen = Object.keys(profile.ghosts || {}).length;
    html += '<div class="a-sec">鬼怪图鉴（' + gseen + '/' + E.GHOST_KINDS.length + '）</div><div class="clue"><p>';
    var gnames = [];
    for (var gk2 = 0; gk2 < E.GHOST_KINDS.length; gk2++) { var kk2 = E.GHOST_KINDS[gk2]; gnames.push(profile.ghosts && profile.ghosts[kk2] ? '<b>' + esc(E.GHOSTS[kk2].name) + '</b>' : '？？？'); }
    html += gnames.join('　·　') + '</p>';
    for (var gk3 = 0; gk3 < E.GHOST_KINDS.length; gk3++) { var kk3 = E.GHOST_KINDS[gk3], sg3 = profile.ghosts && profile.ghosts[kk3]; if (sg3) html += '<p><b>' + esc(E.GHOSTS[kk3].name) + '</b>（' + E.GHOSTS[kk3].tier + ' 级起 · 见过 ' + (sg3.seen || 0) + ' 回 · 收住 ' + (sg3.caught || 0) + ' 回）：' + esc(E.GHOSTS[kk3].rule) + (E.GHOSTS[kk3].form ? '<br><span style="color:#8c7a5a">形貌：' + esc(E.GHOSTS[kk3].form) + '</span>' : '') + '</p>'; }
    html += '</div>';
    html += '<div class="a-sec">操作 &amp; 鬼眼</div><div class="clue"><p>第一人称：点一下画面锁鼠标转头（Esc 放开）· WASD 走 / 横移 · 鼠标 转头/手电 · 按住 Q 叠鬼眼（一只只叠上去；松手停在当前重数；点按 Q 全闭）· E 交互/问人/翻看/捡东西/坐电梯 · 滚轮或 [ ] 换当前道具 · 空格 / 左键用、右键用最顺手的 · 1 红鬼烛 · 2 棺材钉 · 3 黄金盒 · 4 鬼镜 · 5 血衣 · 6 铜钱 · 7 人皮纸 · 8 镇魂符 · 9 引魂香 · R 七层重启自身 / 八层大重启 · Shift+R 重开 · F 手电 · Tab 档案 · M 静音（HUD 的道具格子也能点）<br>' +
      '一层 窥视（150px 内看见它）· 二层 展开（C/B 级压得住）· 三层 凝缩（按得住、能定死）· 四层 极限（首次死机 · V 缩地）· 五层 送走（仅 C/B 级）· 六层 静止鬼域（启层 +2% 侵蚀，A/S 级可持续压制 14~18 秒）· 七层 重启自身（按 R 原地回血降侵蚀）· 八层 大范围重启（按 R，因果对称）—— 4~8 层要死机后才开得出来</p></div>' +
      '<div class="a-sec">怎么钉 / 怎么盖</div><div class="clue"><p><b>先看透规矩</b>：C/B 级需 2 条凭据，A/S 级需 3 条——验一具尸 / 读一张现场记录 / 挨它一下没死 / 睁鬼眼正面近距离持续观察 2 秒，各算一条；鬼镜（4）、人皮纸（7）直接看透。<br><b>关押是高难挑战</b>：移动中的厉鬼钉子扎不进，须先定身压制；<b>A/S 级厉鬼具备灵异强度门槛</b>，必须先用柴刀肢解削弱、贴镇魂符或开六层静止鬼域，普通僵直无法钉入。<br><b>棺材钉死机压制 36 秒</b>（C 45 / B 36 / A 27 / S 19.8 秒；S 级钉满 14 秒后才挣开一次），充裕时间安全扣盒或撤离。<br><b>扣盒</b>：贴着它按 3，<b>按住 0.75 秒</b>别松手——这 0.75 秒里它挣开、或者你退开，盒子就扣了个空。在任意非关押单中若能彻底关押厉鬼，总部额外发放 1.5× 功勋重赏。<br><b>现实里看不见鬼</b>：睁鬼眼才看得到红影（一档 150px / 二档 260px / 三档全看清）；点着红鬼烛时火光 144px 范围内的鬼会现形；白鬼烛 / 鬼镜逼它现形；握柴刀近身能看见它的「媒介」。鬼绳、鬼画看着就是绳和画。<br><b>袭击无预兆</b>：没有预兆音、没有弹字、没有起手硬直，命中那一瞬才发作——看不见它的时候，它扑到脸上也只是一片黑。规则本身的声音仍保留（敲门、叫名、咳嗽、拍肩、哭声、画框），那是它在触发规矩。<br><b>柴刀（—）</b>：握刀后按 — / 鼠标左键挥刀，看见并斩鬼的「媒介」——每劈中一截令厉鬼<b>原地死机停摆 24~36 秒</b>，并直接斩断一条杀人规律使其失灵（连砍两刀看懂规矩）；反噬 90% 生命，可用左手点燃的红鬼烛瞬烧 90% 烛身代扛，或借鬼瓷 / 八音盒 / 七层重启自身化解。</p></div>';
    html += '<div class="a-sec">结局收录（' + countEndings() + '/' + E.ENDING_ORDER.length + '）</div>';
    for (var j = 0; j < E.ENDING_ORDER.length; j++) {
      var id = E.ENDING_ORDER[j], def = E.ENDINGS[id];
      html += profile.endings[id] ? '<div class="clue"><b>' + esc(def.kind) + '</b><p>' + esc(def.title) + '</p></div>' : '<div class="clue unknown">？？？</div>';
    }
    elProfileBody.innerHTML = html;
  }
  function showBriefing() {
    briefOpen = true;
    var ti = E.TASK_INFO[state.mission] || E.TASK_INFO.seal;
    var env = state.env;
    var rw = E.rewardFor(state.diff, 'capture', { grade: 'B' });
    elBrTitle.textContent = state.diff + ' 级灵异事件 · ' + (world && world.siteName ? world.siteName : (state.brief[0].match(/。([^，]+)，/) || [])[1] || '副本');
    var h = '';
    h += '<div class="br-row"><b>任务</b>【' + esc(ti.name) + '】' + esc(ti.goal) + '</div>';
    h += '<div class="br-row"><b>情况</b>' + (env.daylight ? '白天' : '夜里') + '　·　' + (state.ghostKind ? '里头的东西情况不明' : '') + '</div>';
    h += '<div class="br-row"><b>装备</b>红鬼烛 ×' + state.items.candle + '　·　棺材钉 ×' + state.items.nail + '　·　黄金盒 ×' + state.items.box + (state.items.doll > 0 ? '　·　替死娃娃 ×' + state.items.doll : '') + '</div>';
    h += '<div class="br-row"><b>酬劳</b>功勋 ' + rw.pts + ' 起（评级加成）　·　' + esc(itemsToText(rw.items)) + '</div>';
    h += '<div class="a-sec">总部 · 来电</div>';
    for (var i = 0; i < state.brief.length; i++) h += '<div class="clue"><p>' + esc(state.brief[i]) + '</p></div>';
    elBrBody.innerHTML = h;
    elBrFoot.textContent = '按 Enter 出发 · Esc 返回重选等级（' + state.diff + ' 级 · 鬼眼上限 ' + EYE_NUM[state.eyeMax] + '层）';
    elBriefing.classList.remove('hidden');
  }

  // ---------- 开始界面：选事件等级（C 低危 → B 常规 → A 高危 → S 重大） ----------
  function renderDiffList() {
    var html = '';
    for (var i = 0; i < E.DIFF_ORDER.length; i++) {
      var g = E.DIFF_ORDER[i], d = E.DIFFS[g];
      var best = (profile.best && profile.best[g]) ? ('　· 最佳关押 ' + profile.best[g]) : '';
      var rw = E.rewardFor(g, 'capture', { grade: 'B' });
      html += '<div class="diff-row' + (i === selIdx ? ' sel' : '') + '" data-i="' + i + '">' +
        '<span class="diff-grade g-' + g + '">' + g + '</span>' +
        '<span class="diff-name">' + esc(d.name) + '级</span>' +
        '<span class="diff-desc">' + esc(d.desc) +
        '<br><span class="diff-reward">功勋 ' + rw.pts + ' 起　·　奖励 ' + esc(itemsToText(rw.items)) + best + '</span></span></div>';
    }
    elDiffList.innerHTML = html;
  }
  function openSelect() {
    A.init();
    selectOpen = true; titleOpen = false; menuOpen = false; tasksOpen = false; profileOpen = false; briefOpen = false;
    elTitle.classList.add('hidden'); elMainMenu.classList.add('hidden'); elTasks.classList.add('hidden'); elProfilePage.classList.add('hidden'); elBriefing.classList.add('hidden');
    elSelect.classList.remove('hidden');
    renderDiffList();
  }
  // 选定难度 → 先把这一趟准备好 → 弹“出发前简报”（Enter 出发 / Esc 返回选择）
  function chooseDiff(i) {
    if (i < 0 || i >= E.DIFF_ORDER.length) return;
    selIdx = i;
    chosenDiff = E.DIFF_ORDER[i];
    selectOpen = false;
    elSelect.classList.add('hidden');
    prepareRun();
    showBriefing();
  }
  function fit() { wrap.style.fontSize = (wrap.clientWidth / 960 * 16) + 'px'; }

  function refreshTitleProgress() {
    var best = profile.bestCapture ? (' · 最佳关押评级 ' + profile.bestCapture) : '';
    elTProgress.textContent = '已收录结局 ' + countEndings() + '/' + E.ENDING_ORDER.length + best;
    refreshProfileStrip();
  }

  // 回任务列表（不再有独立的标题页）
  function showTitle() {
    endingOpen = false; modalOpen = false; archiveOpen = false;
    elEnding.classList.add('hidden');
    elModal.classList.add('hidden');
    elArchive.classList.add('hidden');
    elPrompt.classList.remove('show');
    elTearWrap.classList.remove('show');
    promptCache = '';
    openMenu();
  }

  // 仓库在出勤期间保持原样不清零；结算/局内重开时再按“还剩多少”把未消耗的库存写回。
  // 这样局内 R 或刷新最多是退还本次消耗，不会把跨局积累的稀有物品吞掉。
  function returnableCount(runState, carried, key) {
    if (!runState || !runState.items) return 0;
    var ret = Math.min(runState.items[key] || 0, (carried && carried[key]) || 0);
    if (key === 'candle' && ((carried && carried.candle) || 0) > ret && runState.candleFuel > 0.25) ret += 1;
    return ret;
  }
  function commitRunInventory(runState, carried) {
    if (!profile.inv) profile.inv = {};
    for (var bk in ITEM_NAMES) {
      if (PERM_ITEMS[bk]) continue;                  // 老旧柴刀等永久武器永不消耗、不扣库存
      if (!carried || !(carried[bk] > 0)) continue;  // 留在仓库未带入的库存原样不动
      var ret = returnableCount(runState, carried, bk);
      var used = Math.max(0, carried[bk] - ret);
      profile.inv[bk] = Math.max(0, (profile.inv[bk] || 0) - used);
    }
  }
  function releaseRunInventory() {
    if (!state || state.ended || !runExtra) return;
    commitRunInventory(state, runExtra);
    runExtra = {};
    saveProfile();
  }

  // ---------- 地图里的规矩触发物 ----------
  // 每局按本趟的厉鬼种类，在随机房间里放 2~4 件厂区旧物。踩近 / 直视 / 在旁移动 / 按 E 会按该鬼的规律招祸。
  function makeRunRng(seed) {
    var s = (seed >>> 0) || 1;
    return function () { s = (Math.imul(s, 1664525) + 1013904223) >>> 0; return s / 4294967296; };
  }
  function buildRunOmens(ghostKinds, seed) {
    var rnd = makeRunRng(seed || 1), out = [], used = {}, usedRooms = [], placed = [];
    var rooms = (world.rooms || []).filter(function (r) { return r && r.x1 > r.x0 && r.y1 > r.y0; });
    if (!rooms.length) return out;
    for (var gi = 0; gi < ghostKinds.length; gi++) {
      var gk = ghostKinds[gi], info = E.OMEN_INFO[gk];
      if (!info) continue;
      var cnt = gi === 0 ? 3 : 1;
      for (var oi = 0; oi < cnt; oi++) {
        var chosen = null, chosenRoom = -1;
        for (var tries = 0; tries < 80 && !chosen; tries++) {
          var ri = Math.floor(rnd() * rooms.length);
          if (rooms.length > ghostKinds.length + 1 && usedRooms.indexOf(ri) >= 0 && tries < 55) continue;
          var rm = rooms[ri];
          var xmin = (rm.x0 + 1.55) * T, xmax = (rm.x1 - 0.55) * T;
          var ymin = (rm.y0 + 1.55) * T, ymax = (rm.y1 - 0.55) * T;
          if (xmax <= xmin || ymax <= ymin) continue;
          for (var at = 0; at < 14; at++) {
            var ox = xmin + rnd() * (xmax - xmin), oy = ymin + rnd() * (ymax - ymin);
            if (blockedC(ox, oy, 25)) continue;
            if (Math.hypot(ox - world.SPAWN.x, oy - world.SPAWN.y) < 175) continue;
            var bad = false;
            for (var pp = 0; pp < placed.length; pp++) if (Math.hypot(ox - placed[pp].x, oy - placed[pp].y) < 150) { bad = true; break; }
            if (!bad) { chosen = { x: ox, y: oy }; chosenRoom = ri; break; }
          }
        }
        if (!chosen) continue;
        usedRooms.push(chosenRoom);
        var nm = info.names[oi % info.names.length];
        if (gi === 0 && oi === 1 && info.names.length > 1) nm = info.names[1];
        var om = {
          kind: 'omen', id: 'omen_' + gi + '_' + oi, ghostKind: gk, omenName: nm,
          x: chosen.x, y: chosen.y, w: 30, h: 36,
          trigger: info.trigger, r: info.r, sfx: info.sfx,
          line: info.lines[0], safeLine: info.safeLine || '',
          armed: true, cooldown: 0, activeT: 0,
          use: info.trigger === 'use' ? 'omen' : undefined, range: 52
        };
        out.push(om); placed.push(chosen);
      }
    }
    return out;
  }

  // 准备一趟出勤：新的楼层布局 + 新的人 + 随机一只鬼 + 环境/难度/自带/仓库携带（不负责切界面）
  function prepareRun() {
    // 有“正在做的任务”就按任务单来（同一单：同一张图、同一只鬼、同一时间/任务/等级）；没有就随机（调试 / 兼容）
    var kind = null, env = null, diff = null, seed = null;
    if (currentTask) {
      kind = currentTask.kind;
      env = Object.assign({}, currentTask.env, { daylight: !!currentTask.env.daylight, domain: !!currentTask.env.domain, mission: currentTask.env.mission, scene: currentTask.env.scene || currentTask.scene || 'mall' });
      diff = currentTask.grade;
      seed = currentTask.seed;
    } else {
      kind = E.pickGhost(chosenDiff || 'B');
      diff = chosenDiff;
      env = E.makeEnv(diff);
    }
    // 调试覆盖
    if (window.__mrForceGhost && E.GHOSTS[window.__mrForceGhost]) kind = window.__mrForceGhost;
    if (window.__mrDiff && E.DIFFS[window.__mrDiff]) diff = window.__mrDiff;
    if (window.__mrEnv && typeof window.__mrEnv === 'object') env = window.__mrEnv;
    if (window.__mrSeed != null) seed = window.__mrSeed;
    var ghostKinds = (currentTask && currentTask.ghosts && currentTask.ghosts.length) ? currentTask.ghosts.slice() : [kind];
    ghostKinds[0] = kind;
    if (window.__mrForceGhost && E.GHOSTS[window.__mrForceGhost]) ghostKinds = [kind];
    var plan = E.makeNpcPlan();
    var sceneDef = (env && env.scene && E.SCENES[env.scene]) ? E.SCENES[env.scene] : (window.MR_SCENE_LOCK && E.SCENES[window.MR_SCENE_LOCK] ? E.SCENES[window.MR_SCENE_LOCK] : E.SCENES.mall);
    if (!env.scene) env.scene = 'mall';
    world = W.build({ seed: seed != null ? seed : undefined, npcPlan: plan, scene: sceneDef });
    grid = world.grid; solids = world.solids; mannequins = world.mannequins;
    resetWorldEnts();
    worldSeed = world.seed;
    staticC = null;
    // 读取玩家在出勤配装里勾选的携带方案（受当前副本难度消耗品限额约束：C 6 / B 4 / A 3 / S 2；老旧柴刀为永久武器不占消耗品名额）
    var carryMax = GRADE_CARRY[diff] || 4;
    var loSel = ensureLoadoutFor(diff);
    var extra = {};
    for (var lki in loSel) if (loSel[lki] > 0) extra[lki] = loSel[lki];
    runExtra = extra;
    state = E.newState(kind, plan, env, diff, extra, {
      eyeMax: eyeMaxNow(),
      fused: eyeMaxNow() >= 4,
      ghostKinds: ghostKinds,
      postFloor: postFloorNow(),
      ownedGhosts: ownedGhostsNow(),
      activeSubGhost: activeSubGhostNow()
    });
    var ex = [];
    for (var ek2 in extra) if (extra[ek2] > 0 && ITEM_NAMES[ek2]) ex.push(ITEM_NAMES[ek2] + (PERM_ITEMS[ek2] ? '（永久）' : ('×' + extra[ek2])));
    state.brief.push('「这单是 ' + diff + ' 级：消耗品限带 ' + carryMax + ' 件（C6 / B4 / A3 / S2，柴刀不占名额）。' + (ex.length ? '本局携带：' + ex.join('、') + '。」' : '未额外携带仓库消耗品。」'));
    fadeT = 1.1; prints.length = 0; bloods.length = 0; flyTexts.length = 0;
    ents = world.ents.map(function (e) { return Object.assign({}, e); });
    var runOmens = buildRunOmens(state.ghostKinds, world.seed);
    for (var omi = 0; omi < runOmens.length; omi++) ents.push(runOmens[omi]);
    // 活人：结合当前副本赋予本土身份姓名与惯常姿势（医院是医生护士、学校是师生、黄岗村是村民……）
    for (var ai2 = 0; ai2 < ents.length; ai2++) {
      if (ents[ai2].kind === 'npc' || ents[ai2].kind === 'corpse') {
        var npd = E.npcPersonaOf ? E.npcPersonaOf(state, ents[ai2]) : E.NPCS[ents[ai2].who];
        if (npd && npd.act) ents[ai2].act = npd.act;
        if (npd && npd.name) ents[ai2].name = npd.name;
      }
    }
    // 给假人实体记上序号（和 world.mannequins 对应）
    var mi = 0;
    for (var i = 0; i < ents.length; i++) if (ents[i].kind === 'mannequin') ents[i]._mi = mi++;
    for (var mj = 0; mj < ents.length; mj++) {
      if (ents[mj].kind === 'mannequin' && mannequins[ents[mj]._mi]) {
        mannequins[ents[mj]._mi].headless = !ents[mj].head;
        mannequins[ents[mj]._mi].gone = false;
      }
    }
    mcAcc = 0; jumpZ = 0; jumpV = 0; tabDown = false; tabHoldT = 0; tabWheel = false; lastEyeLv = 1;
    if (wheelOpen) closeWheel(false);
    if (pauseOpen) closePause(false);
    igniteT = -1; candleWas = false; candleOnPrevG = false;
    acted = false; cam = cam || { x: 0, y: 0 };

    player = { x: world.SPAWN.x, y: world.SPAWN.y, face: 'up' };
    cam.x = clamp(player.x - VW / 2, 0, worldPxW - VW);
    cam.y = clamp(player.y - VH / 2, 0, worldPxH - VH);
    state.aim = -Math.PI / 2;
    fpYaw = -Math.PI / 2; fpPitch = 0;
    if (FP_ON && MR.FP) MR.FP.setWorld(world, ents);
    if (FP3D_ON && MR.FP3D) { MR.FP3D.setWorld(world, ents); if (elGlCanvas) elGlCanvas.style.display = 'block'; if (vctx) { vctx.canvas.style.background = 'transparent'; } }

    var defaultRightSlot = (state.items && state.items.knife > 0) ? 11 : 2;
    held.clear(); eHeld = false; qDown = false; qHoldT = 0; qStacking = false; eyePopT = [0, 0, 0, 0, 0, 0, 0, 0, 0]; stackFx = []; itemSel = defaultRightSlot; itemSelManualT = 0; elHud.classList.remove('wheel-open'); elHud.classList.remove('fx-cinema');
    moving = false; crouching = false; crouchK = 0; stamina = 100; staExhaustT = 0; staRegenDelay = 0; hbAcc = 0; stepAcc = 0; flashes.length = 0; rewindFx = null; clockWasCtrl = false; clockLastTick = null; hitFx = null; seenHitSeq = state.hitSeq || 0; ambT = 5.5 + Math.random() * 6; weatherSet = null; shakeT = 0; flashOn = true;
    flashPow = 1; flashState = 'ok'; flashFlickT = 0; flashWarned = false;
    flashHeat = 0; flashClickT = 0; flashSlapT = 0; flashBoostT = 0; flashSlapCd = 0; darkAdapt = 0; glassStepCd = 0;

    ctxObj.player = player;
    // 门：走到门口自动推开（也能按 E 手动开关）；被鬼带着风撞上的门自己会开
    for (var di5 = 0; di5 < ents.length; di5++) {
      var de5 = ents[di5];
      if (de5.kind !== 'door' || de5.open) continue;
      if (distToRect(player.x, player.y, de5) <= 44) setDoor(de5, true);
    }
    ctxObj.mannequins = mannequins;
    ctxObj.npcs = [];
    for (var ni2 = 0; ni2 < ents.length; ni2++) if (ents[ni2].kind === 'npc') ctxObj.npcs.push(ents[ni2]);
    ctxObj.moving = false; ctxObj.acted = false;
    ctxObj.ents = ents;
    ctxObj.omens = runOmens;
    E.spawnGhost(state, ctxObj);
  }

  // 关掉所有界面，真正进入游戏
  function enterGame() {
    titleOpen = false; endingOpen = false; modalOpen = false; archiveOpen = false; selectOpen = false;
    menuOpen = false; tasksOpen = false; profileOpen = false; briefOpen = false; casesOpen = false; itemsOpen = false;
    elTitle.classList.add('hidden'); elSelect.classList.add('hidden'); elMainMenu.classList.add('hidden');
    elTasks.classList.add('hidden'); elProfilePage.classList.add('hidden'); elBriefing.classList.add('hidden');
    elCases.classList.add('hidden'); elItemsPage.classList.add('hidden');
    elEnding.classList.add('hidden');
    elModal.classList.add('hidden');
    elArchive.classList.add('hidden');
    elPrompt.classList.remove('show');
    elToast.classList.remove('show');
    elBanner.classList.remove('show');
    elHud.classList.remove('hud-off');
    promptCache = '';
    fadeT = 1.1;
    A.setTension(0.2);
    updateHud();
    updatePrompt();
    maybeShowHelp();
    if (!modalOpen) relockFp();
  }

  // 第一次出勤只教“怎么操作”，不剧透任何鬼的规律；看过后写入档案，不再重复打扰。
  function maybeShowHelp() {
    if (profile.seenHelp) return;
    profile.seenHelp = true;
    saveProfile();
    openModal('出勤须知 · 操作', [
      '基础移动：WASD / 方向键移动，Shift 奔跑，空格跳跃，鼠标控制视角与手电。点击画面锁定鼠标，按 Esc 呼出暂停菜单。',
      '鬼眼（Q）：短按 Q 开关鬼眼，长按 Q 逐层叠加，松手停在当前重数。闭眼后存在短暂回气冷却，开得越深、侵蚀增速越快。',
      '灵异物品：长按 Tab 呼出道具轮盘，短按 Tab 查阅档案；滚轮或 [ / ] 切换当前物品。左键使用当前物品，右键自动调用当下最急需的物品，1~0 / - / B 也可直按。左下角常驻当前选中项与被动件状态。',
      '现场交互：靠近尸体、笔记、幸存者或异常旧物按 E 查看/交互。按 F 开关手电，七层鬼眼按 R 重启自身、八层按 R 大范围重启，Shift+R 重开本局。',
      '紧急撤离：退回南门后开启鬼眼并按住 E 可撕开鬼域强行撤出，但这会视作放弃本单。',
      '处置流程：多数厉鬼在现实中不可见，需靠鬼眼红影、红鬼烛火光、白鬼烛或鬼镜察觉。先攒够两条凭据（验尸/记录/受袭未死）看透规律，趁目标被定身时钉入棺材钉，再贴近按住黄金盒 0.75 秒完成关押。'
    ], '按 E / Enter 关闭（时间已暂停）');
  }

  // 直接开一局（重开 R 用：跳过菜单和简报，沿用上一个难度）
  function startRun() {
    A.init();
    releaseRunInventory();
    prepareRun();
    enterGame();
  }

  // ---------- 弹层 ----------
  function openModal(title, lines, foot, cls) {
    if (A && A.play) A.play('paper');
    held.clear(); eHeld = false;
    modalOpen = true;
    modalAt = performance.now();
    elMTitle.textContent = title;
    var html = '';
    for (var i = 0; i < lines.length; i++) {
      var l = lines[i];
      var c = cls || ((l.charAt(0) === '「' || l.charAt(0) === '“') ? 'quote' : '');
      html += '<p' + (c ? ' class="' + c + '"' : '') + '>' + esc(l) + '</p>';
    }
    elMBody.innerHTML = html;
    elMFoot.textContent = foot || '按 E / Enter 关闭（时间已暂停）';
    elModal.classList.remove('hidden');
  }
  function closeModal(wantLock) {
    modalOpen = false;
    held.clear(); eHeld = false;
    elModal.classList.add('hidden');
    if (wantLock !== false) relockFp();
  }

  function showToast(text) {
    elToast.textContent = text;
    elToast.classList.add('show');
    if (toastTimer) clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { elToast.classList.remove('show'); }, 3600);
  }
  function showBanner(main, sub) {
    elBanner.querySelector('.b-main').textContent = main;
    elBanner.querySelector('.b-sub').textContent = sub;
    elBanner.classList.add('show');
    if (bannerTimer) clearTimeout(bannerTimer);
    bannerTimer = setTimeout(function () { elBanner.classList.remove('show'); }, 2700);
  }

  function openArchive() {
    archiveOpen = true;
    var html = '<div class="a-sec">总部 · 来电</div>';
    for (var b = 0; b < state.brief.length; b++) html += '<div class="clue"><p>' + esc(state.brief[b]) + '</p></div>';
    html += '<div class="a-sec">现场笔记（' + E.countNotes(state) + '/' + E.NOTE_ORDER.length + '）</div>';
    for (var j = 0; j < E.NOTE_ORDER.length; j++) {
      var id = E.NOTE_ORDER[j];
      var nt0 = E.noteOf ? E.noteOf(state, id) : E.NOTES[id];
      if (state.notes[id] && nt0) html += '<div class="clue"><b>' + esc(nt0.name) + '</b><p>' + esc(nt0.text) + '</p></div>';
      else html += '<div class="clue unknown">？？？ —— 尚未发现</div>';
    }
    var mutK = state.env && state.env.mut;
    if (mutK && E.MUT_INFO && E.MUT_INFO[mutK] && E.MUT_INFO[mutK].desc) html += '<div class="a-sec">环境异变 · ' + esc(E.MUT_INFO[mutK].name) + '</div><div class="clue"><p>' + esc(E.MUT_INFO[mutK].desc) + '</p></div>';
    html += '<div class="a-sec">推演 · 尸体上记下的痕迹（' + ((state.clueList && state.clueList.length) || 0) + '/2）</div>';
    if (state.clueList && state.clueList.length) {
      for (var ci9 = 0; ci9 < state.clueList.length; ci9++) html += '<div class="clue"><p>' + esc(state.clueList[ci9]) + '</p></div>';
    } else html += '<div class="clue unknown">还没验过尸。靠近倒下的人按 E。</div>';
    var needIns = E.insightNeedOf ? E.insightNeedOf(state) : (E.INSIGHT_NEED || 2);
    html += '<div class="clue ' + (state.understood ? 'rule' : 'unknown') + '"><p>' + (state.understood ? '凭据凑齐了 —— 你已经看透它的规矩（可上报定级，或尝试压制关押）。' : '凭据 ' + ((state.insight || 0)) + '/' + needIns + '：验尸 / 现场笔记 / 受袭存活 / 鬼眼持续观察 2 秒各 +1；鬼镜、人皮纸直接看透。') + '</p></div>';
    html += '<div class="a-sec">人皮纸</div>';
    for (var i = 0; i < E.SKIN.length; i++) html += '<div class="clue skin"><p>' + esc(E.SKIN[i]) + '</p></div>';
    elABody.innerHTML = html;
    elArchive.classList.remove('hidden');
  }
  function closeArchive(wantLock) {
    archiveOpen = false;
    elArchive.classList.add('hidden');
    if (wantLock !== false) relockFp();
  }

  // ---------- 结局 + 总部结算（功勋 / 奖励物品入仓 / 存档） ----------
  function onEnding(id, info) {
    var def = E.ENDINGS[id];
    if (!def) return;
    endingOpen = true;
    profile.endings[id] = true;
    // 鬼怪图鉴：见过的鬼记下来（名字 + 它的规律），关住的记一笔
    profile.ghosts = profile.ghosts || {};
    var seenKinds = (state.defeatedKinds || []).slice();
    if (seenKinds.indexOf(state.ghostKind) < 0) seenKinds.push(state.ghostKind);
    for (var gsi = 0; gsi < seenKinds.length; gsi++) {
      var gk = seenKinds[gsi];
      if (!E.GHOSTS[gk]) continue;
      var gr = profile.ghosts[gk] || { seen: 0, caught: 0 };
      gr.seen = (gr.seen || 0) + 1;
      if (id === 'capture' || id === 'settle' || id === 'banish') gr.caught = (gr.caught || 0) + 1;
      profile.ghosts[gk] = gr;
    }
    var grade = info && info.grade;
    var order = { S: 3, A: 2, B: 1 };
    var dk = state.diff || 'B';
    // 总部评定 + 奖励
    var rwInfo = E.rewardFor(dk, id, info, state.mission, currentTask);
    profile.runs = (profile.runs || 0) + 1;
    if (id === 'capture' || id === 'settle' || id === 'banish') profile.caps = (profile.caps || 0) + 1;
    else if (def.dead) profile.deaths = (profile.deaths || 0) + 1;
    else profile.esc = (profile.esc || 0) + 1;
    if (grade && id === 'capture') {
      if (!profile.bestCapture || order[grade] > order[profile.bestCapture]) profile.bestCapture = grade;
      if (!profile.best) profile.best = { C: '', B: '', A: '', S: '' };
      if (!profile.best[dk] || order[grade] > order[profile.best[dk]]) profile.best[dk] = grade;
    }
    if (!profile.inv) profile.inv = {};
    // 仓库出勤期间未被消耗的部分先写回仓库
    commitRunInventory(state, runExtra);
    // 融合过第二只鬼：它免费顶开的那一档当场生效/持久化；捡到的灵异残物入图鉴
    if (state.eyeMax && state.eyeMax > eyeMaxNow()) profile.eyeMax = Math.min(8, state.eyeMax);
    profile.eyeVersion = 2; profile.deadlock = eyeMaxNow() >= 4;
    if (state.relics && state.relics.length) {
      profile.relics = profile.relics || {};
      for (var rri = 0; rri < state.relics.length; rri++) profile.relics[state.relics[rri]] = true;
    }
    // 奖励机制：完成副本时生成「待领取奖励」，玩家在结算页或卷宗页点击「领取奖励」后入库并自动更换新副本！
    activeEndingClaimId = null;
    if (rwInfo.ok) {
      var claimTid = (currentTask && currentTask.id) ? currentTask.id : ('run_' + Date.now().toString(36));
      profile.pendingRewards = profile.pendingRewards || {};
      profile.pendingRewards[claimTid] = {
        taskId: claimTid,
        pts: rwInfo.pts,
        items: Object.assign({}, rwInfo.items || {}),
        note: rwInfo.note,
        grade: dk
      };
      if (currentTask) {
        profile.taskDone = profile.taskDone || {};
        profile.taskDone[currentTask.id] = true;
      }
      activeEndingClaimId = claimTid;
    } else {
      // 未完成主目标但活着逃出等安慰功勋直接入账，本单保留在列表可供重试
      profile.pts = (profile.pts || 0) + (rwInfo.pts || 0);
      for (var ikF in rwInfo.items) if (rwInfo.items[ikF] > 0) profile.inv[ikF] = (profile.inv[ikF] || 0) + rwInfo.items[ikF];
    }
    saveProfile();
    refreshProfileStrip();

    A.setTension(0);
    A.play(def.dead ? 'death' : (id === 'capture' || id === 'settle' || id === 'banish' ? 'seal' : 'tear'));
    var shownKind = def.kind, shownTitle = def.title;
    var deathDesc = (def.dead && E.describeDeath) ? E.describeDeath(state, id, info) : null;
    if (deathDesc) {
      shownKind = deathDesc.kind;
      shownTitle = deathDesc.title;
    } else if (id === 'settle' && info && info.held) {
      shownKind = '任务完成 · 死守成功';
      shownTitle = '天亮了';
    } else if (id === 'settle' && info && info.surveyed) {
      shownKind = '任务完成 · 勘察定级';
      shownTitle = '规律已上报总部';
    } else if (id === 'settle' && info && info.recovered) {
      shownKind = '任务完成 · 灵异回收';
      shownTitle = '目标物已带离封锁区';
    } else if (id === 'capture' && state.mission !== 'seal') {
      shownKind = '超额完成 · 彻底关押';
      shownTitle = '黄金盒合死了（+50% 重赏）';
    }
    elEKind.textContent = shownKind + (grade ? ' · 评级 ' + grade : '') + (dk ? ' · ' + dk + ' 级事件' : '');
    elEKind.className = 'e-kind' + (def.dead ? ' dead' : '');
    elETitle.textContent = shownTitle;
    elETitle.className = 'e-title' + (def.dead ? ' dead' : '');
    var lines = deathDesc ? deathDesc.lines : ((id === 'capture' && info && info.by === 'domain' && def.linesDomain) ? def.linesDomain : def.lines);
    if (!deathDesc && id === 'settle' && info && info.held) lines = [
      '窗缝里透进一点灰白。你撑到了天亮。',
      '楼里的动静停了。那东西不在这里了。',
      '你站起来的时候，腿已经麻了。',
      '手机响了。总部的接线员只说了一句：「' + ((E.SCENES[state.scene] && E.SCENES[state.scene].caseName) || '现场') + '，结案。」'
    ];
    else if (!deathDesc && id === 'settle' && info && info.surveyed) lines = [
      '你跨出南门封锁线，身后的阴冷气息被挡在了卷帘门内。',
      '卫星手机重新接通，你把这只厉鬼的杀人规律与现场痕迹逐条口述给了接线员。',
      '「收到，大昌市档案已定级入库。后续关押方案将由总部统筹。」',
      '你关掉手电回头看了一眼——楼里黑洞洞的，它还在里面。'
    ];
    else if (!deathDesc && id === 'settle' && info && info.recovered) lines = [
      '你提着封死的黄金袋冲出南门，身后的追杀声戛然而止。',
      '袋子里的异常旧物沉得发寒，但它的灵异已经被彻底隔绝。',
      '卫星手机接通总部：「目标灵异物品确认回收，现场外溢风险解除，结案。」'
    ];
    var scNow = E.SCENES[state.scene];
    if (scNow && scNow.caseName) lines = lines.map(function (l) { return l.split('福仁商场').join(scNow.caseName).split('旧纺织厂').join(scNow.caseName); });
    if (id === 'escape' && info && info.rescued >= 1) lines = lines.concat(['你身后跟着 ' + info.rescued + ' 个人，一起跌出了那道口子。']);
    var html = '';
    for (var i = 0; i < lines.length; i++) html += '<p>' + esc(lines[i]) + '</p>';
    elEBody.innerHTML = html;
    var rw = '';
    var gh = E.GHOSTS[state.ghostKind] || { name: '？', rule: '' };
    var how = '';
    if (deathDesc) how = deathDesc.how;
    else if (id === 'capture') how = info && info.by === 'nail' ? '棺材钉钉住，扣进黄金盒' : info && info.by === 'domain' ? '鬼域定死，扣进黄金盒' : info && info.by === 'stagger' ? '被镇得发僵，直接扣进黄金盒' : '扣进黄金盒';
    else if (id === 'banish') how = '鬼眼五层「送走」';
    else if (id === 'settle') how = (info && info.held) ? '死守至天亮，灵异回落' : (info && info.surveyed) ? '查明杀人规律并撤回南门上报定级' : '回收现场灵异物品并杀出南门撤离';
    else if (id === 'escape') how = '从南门撕开鬼域逃出来' + (info && info.rescued ? '（带出 ' + info.rescued + ' 人）' : '');
    else if (id === 'revive') how = '侵蚀满了——眼里的东西醒了';
    else if (id === 'devoured') how = '被它带走了';
    var allSeen = (state.defeatedKinds || []).slice(); if (allSeen.indexOf(state.ghostKind) < 0) allSeen.push(state.ghostKind);
    var namesSeen = allSeen.map(function (kk) { return E.GHOSTS[kk] ? E.GHOSTS[kk].name : '？'; });
    var subSummary = '';
    if (state.subRules && state.subRules.length) {
      subSummary = '复合附加规律：' + state.subRules.map(function (r) { return '【' + r.name + (r.disabled ? '·已柴刀斩断失灵' : '·' + r.short) + '】'; }).join('、') + '<br>';
    }
    var tfEnd = E.terrorInfo ? E.terrorInfo(state) : null;
    var terrorTxt = tfEnd ? ('终局恐怖度：Lv.' + tfEnd.stage + ' ' + tfEnd.name + '（触发灵敏度 ×' + tfEnd.triggerMul.toFixed(2) + '）<br>') : '';
    rw += '<div class="rw-ghost"><b>这东西叫「' + esc(gh.name) + '」</b><span class="rw-note">' + esc(dk) + ' 级事件' + (allSeen.length > 1 ? ' · 共 ' + allSeen.length + ' 只厉鬼' : '') + '</span><br>' +
      (allSeen.length > 1 ? '这一趟撞见的：' + esc(namesSeen.join('、')) + '<br>' : '') +
      (gh.form ? '它的形貌：' + esc(gh.form) + '<br>' : '') +
      '它的主规律：' + esc(gh.rule || '——') + (state.primaryRuleSevered ? '（已被柴刀彻底肢解失灵）' : '') + '<br>' +
      subSummary + terrorTxt +
      '这一趟：' + esc(how) + '</div>';
    rw += '<div class="' + (rwInfo.ok ? 'rw-ok' : 'rw-fail') + '">总部评定：' + esc(rwInfo.note) + (rwInfo.ok ? ' · 任务完成' : ' · 任务未完成') + '</div>';
    var got = [];
    for (var ik2 in rwInfo.items) if (rwInfo.items[ik2] > 0) got.push(ITEM_NAMES[ik2] + ' ×' + rwInfo.items[ik2]);
    if (rwInfo.ok && activeEndingClaimId) {
      rw += '<div id="ending-claim-box">' +
        '<div>待领取酬劳：功勋 <b>+' + rwInfo.pts + '</b>' + (got.length ? ('　·　' + esc(got.join('、'))) : '') + '</div>' +
        '<div>鬼眼成长：<b>' + eyeStateLabel() + '（' + eyeMaxNow() + '/8）</b>' + (eyeMaxNow() < 8 ? '　·　下一阶【' + eyeNextLabel() + '】需 <b>' + eyeNextCost() + '</b> 功勋（当前 ' + (profile.pts || 0) + '）' : '　·　八档已到顶') + '</div>' +
        '<div>结算：侵蚀 ' + Math.round(state.erosion) + ' / 100　·　仓库：' + esc(invText()) + '</div>' +
        '<div class="ending-acts">' +
          '<button type="button" id="btn-claim-ending" class="ending-btn-claim">★ 领取奖励并更换新副本（+' + rwInfo.pts + ' 功勋）</button>' +
          '<button type="button" id="btn-ending-cases" class="ending-btn-sub">先返回副本卷宗</button>' +
        '</div></div>';
    } else {
      rw += '<div>功勋 <b>+' + rwInfo.pts + '</b>　（累计 ' + profile.pts + '）</div>';
      rw += '<div>鬼眼成长：<b>' + eyeStateLabel() + '（' + eyeMaxNow() + '/8）</b>' + (eyeMaxNow() < 8 ? '　·　下一阶【' + eyeNextLabel() + '】要 <b>' + eyeNextCost() + '</b> 功勋' + ((profile.pts || 0) >= eyeNextCost() ? '　<span class="rw-note">够了——可回主页推进</span>' : '') : '　·　八档已到顶') + '</div>';
      rw += '<div>奖励：' + (got.length ? esc(got.join('、')) + '　<span class="rw-note">已入库</span>' : '<span class="rw-note">无</span>') + '</div>';
      rw += '<div>结算：侵蚀 ' + Math.round(state.erosion) + ' / 100　·　仓库：' + esc(invText()) + '</div>';
      rw += '<div class="ending-acts">' +
        '<button type="button" id="btn-ending-retry" class="ending-btn-claim">再接一次这单（R）</button>' +
        '<button type="button" id="btn-ending-cases" class="ending-btn-sub">返回副本卷宗（Esc）</button>' +
      '</div>';
    }
    elEReward.innerHTML = rw;
    elEFoot.textContent = (rwInfo.ok && activeEndingClaimId)
      ? ('按 Enter 点击「领取奖励」入库并自动更换新副本 · Esc 返回副本卷宗 · 已收录结局 ' + countEndings() + '/' + E.ENDING_ORDER.length)
      : ('按 R 再接一次这单 · Esc 返回副本卷宗 · 已收录结局 ' + countEndings() + '/' + E.ENDING_ORDER.length);
    if (A && A.play) A.play('stamp');
    elEnding.classList.remove('hidden');
    if (A.setMusic) A.setMusic({ mode: 'ending', scene: state.scene || 'mall', ghost: state.ghostKind || null, candle: false, day: !!(state.env && state.env.daylight), near: 0 });
    elPrompt.classList.remove('show');
    elTearWrap.classList.remove('show');
    promptCache = '';
  }

  // ---------- HUD ----------
  function setTxt(el, t) { if (!el) return; if (el._t !== t) { el._t = t; el.textContent = t; } }

  function clockStr() {
    // 陷入鬼域时电子表时间乱码/停在 00:00 或倒走闪烁（替代生硬的弹窗提醒）
    if (state && state.disorient) {
      var gl = Math.floor(time * 2.5) % 4;
      return gl === 0 ? '00:00' : (gl === 1 ? '--:--' : (gl === 2 ? '04:44' : '00:00'));
    }
    var day = state.env && state.env.daylight;
    var total = (day ? 14 * 3600 + 20 * 60 : 21 * 3600 + 47 * 60) + Math.floor(state.t / 6) * 60;
    return pad2(Math.floor(total / 3600) % 24) + ':' + pad2(Math.floor((total % 3600) / 60));
  }

  function updateHud() {
    if (!state) return;
    var ero = clamp(state.erosion, 0, 100);
    elBarEro.style.width = ero + '%';
    elBarEro.parentNode.className = 'bar big' + (ero >= 60 ? ' danger' : '');
    setTxt(elValEro, String(Math.round(ero)));
    var hp = clamp(state.hp === undefined ? 100 : state.hp, 0, 100);
    if (elBarHp) {
      elBarHp.style.width = hp + '%';
      elBarHp.parentNode.className = 'bar big hp' + (hp <= 40 ? ' danger' : '');
      if (elValHp) setTxt(elValHp, String(Math.round(hp)));
    }
    var lv = state.eyeLevel;
    var sta = clamp(stamina, 0, 100);
    if (elBarSta) {
      elBarSta.style.width = sta + '%';
      elBarSta.parentNode.className = 'bar big sta' + (staExhaustT > 0 || sta <= 18 ? ' exhaust' : (lv > 0 ? ' boost' : ''));
      if (elValSta) setTxt(elValSta, Math.round(sta) + (lv > 0 ? ' ⚡' : ''));
    }
    elEyeInd.className = lv > 0 ? 'on' : '';
    var CN_STACK = ['', '一重', '二重', '三重', '四重', '五重', '六重', '七重', '八重'];
    var stackMax = eyeTierCount();
    var selfCnt = (state.flags && state.flags.selfRewindCount) || 0;
    var rTag = '';
    if (lv >= 8 && !(state.flags && state.flags.used8)) rTag = '（R 大重启）';
    else if (lv >= 7 && selfCnt < E.SELF_REWIND_MAX) rTag = '（R 重启自身）';
    var staticTag = '';
    if (lv >= 6) {
      if (state.diff === 'A' || state.diff === 'S') {
        staticTag = (state.flags && state.flags.staticBroke)
          ? ' · 静止已破'
          : (' · 静止 ' + Math.max(0, E.staticResistLimit(state) - (state.staticT || 0)).toFixed(1) + 's');
      } else {
        staticTag = ' · 静止中';
      }
    }
    var embHud = E.eyeMoveBonus ? E.eyeMoveBonus(lv) : { speedMul: 1, staDrainMul: 1 };
    var spdTag = lv > 0 ? (' · 移速+' + Math.round((embHud.speedMul - 1) * 100) + '% · 省体力' + Math.round((1 - embHud.staDrainMul) * 100) + '%') : '';
    var subG = state.activeSubGhost && E.CONTROLLABLE_GHOSTS && E.CONTROLLABLE_GHOSTS[state.activeSubGhost] && E.hasOwnedGhost && E.hasOwnedGhost(state, state.activeSubGhost)
      ? E.CONTROLLABLE_GHOSTS[state.activeSubGhost] : null;
    var subTag = subG ? ('　|　G ' + subG.name + ((state.subGhostCd || 0) > 0 ? ('(' + Math.ceil(state.subGhostCd) + 's)') : '就绪')) : '';
    var eyeHtml;
    if ((state.eyeMax || 0) <= 0) {
      eyeHtml = '身份 <b>○ 普通人 · ' + (E.POST_FLOORS && E.POST_FLOORS[state.postFloor || 1] ? E.POST_FLOORS[state.postFloor || 1].title : '一楼信使') + '（未驾驭鬼眼）' + subTag + '</b>';
    } else {
      eyeHtml = '鬼眼 <b>' + (lv > 0
        ? '● ' + CN_STACK[lv] + '（' + lv + '/' + stackMax + '）' +
          ' · 侵蚀 +' + E.eyeDrain(state).toFixed(1) + '/秒' + spdTag + staticTag + rTag +
          (state.eyeHeld && !state.eyeFixed && lv < stackMax ? ' · 还在叠…' : '')
        : (state.eyeLockT > 0 ? '○ 回气 ' + Math.ceil(state.eyeLockT) + 's' : '○ 闭 · Q 开/叠')) + subTag + '</b>';
    }
    if (elEyeInd._h !== eyeHtml) { elEyeInd._h = eyeHtml; elEyeInd.innerHTML = eyeHtml; }

    // 手电：鬼靠近时闪 / 失灵（按 F 拍手电可硬重启；关灯 2.5s 进入暗适应）
    var fLabel = !flashOn
      ? (darkAdapt > 0.45 ? '○ 关 · 暗适应' : '○ 关')
      : (flashBoostT > 0 ? '● 拍亮应急' : (flashState === 'ok' ? (flashHeat > 0.72 ? '● 发烫变暗' : '● 正常') : (flashState === 'flicker' ? '◐ 闪烁(按F拍亮)' : '○ 失灵(按F拍亮)')));
    setTxt(elFlashInd, '手电 ' + fLabel);
    elFlashInd.className = !flashOn ? '' : (flashState === 'ok' ? 'ok' : (flashState === 'flicker' ? 'flicker' : 'dead'));

    setTxt(elClock, clockStr() + ((state.mission === 'hold' && state.holdT > 0) ? ' · 天亮 ' + Math.ceil(state.holdT) + 's' : '') + ((state.musicT > 0) ? ' · 曲子 ' + Math.ceil(state.musicT) + 's' : ''));
    if (elLocTag) {
      var scLoc = (E.SCENES[state.scene] && E.SCENES[state.scene].caseName) || '大昌市封锁区';
      var locTxt = scLoc + ' · ' + (state.env && state.env.daylight ? '白昼班' : '夜班');
      if (state.ghostKinds && state.ghostKinds.length > 1) locTxt += ' · 厉鬼 ' + ((state.ghostIndex || 0) + 1) + '/' + state.ghostKinds.length;
      setTxt(elLocTag, locTxt);
    }
    var elObjBox = document.getElementById('obj-box');
    if (elObjBox) {
      var ms0 = state.mission === 'rootOnly' ? 'recover' : (state.mission || 'seal');
      var ti0 = E.TASK_INFO[ms0] || E.TASK_INFO.seal;
      var needN = E.insightNeedOf ? E.insightNeedOf(state) : (E.INSIGHT_NEED || 2);
      var insNow = state.understood ? needN : Math.min(needN, state.insight || 0);
      var objLines = [];
      if (ms0 === 'survey') {
        objLines.push({ cls: state.understood ? 'done' : '', txt: (state.understood ? '☑ ' : '☐ ') + '查明厉鬼规律（凭据 ' + insNow + '/' + needN + '）' });
        objLines.push({ cls: state.understood ? 'ready' : '', txt: (state.understood ? '▶ ' : '☐ ') + '返回南门按 E 上报撤离' });
      } else if (ms0 === 'recover') {
        var gotR = !!(state.flags && state.flags.gotRecover);
        objLines.push({ cls: gotR ? 'done' : '', txt: (gotR ? '☑ ' : '☐ ') + '搜寻「' + (state.recoverName || '异常物品') + '」' });
        objLines.push({ cls: gotR ? 'ready' : '', txt: (gotR ? '▶ 厉鬼已惊动！携带目标杀回南门按 E 撤离' : '☐ 取物后携带撤离南门') });
      } else if (ms0 === 'rescue') {
        var exR = E.canExtract ? E.canExtract(state, ctxObj) : { ok: false, rescued: 0 };
        var folN = 0, nList = ctxObj.npcs || [];
        for (var fi = 0; fi < nList.length; fi++) if (!nList[fi].dead && nList[fi].follow) folN++;
        objLines.push({ cls: folN >= 1 ? 'done' : '', txt: (folN >= 1 ? '☑ ' : '☐ ') + '找到幸存者并按 E 带上同行（已跟随 ' + folN + ' 人）' });
        objLines.push({ cls: exR.ok ? 'ready' : '', txt: (exR.ok ? '▶ ' : '☐ ') + '护送幸存者至南门按 E 撤离' });
      } else if (ms0 === 'hold') {
        objLines.push({ cls: '', txt: '☐ 撑到天亮（剩余 ' + Math.ceil(state.holdT || 0) + ' 秒）' });
        objLines.push({ cls: '', txt: '· 下次灵异潮汐：' + Math.ceil(state.holdWaveT || 0) + ' 秒' });
      } else {
        objLines.push({ cls: state.understood ? 'done' : '', txt: (state.understood ? '☑ ' : '☐ ') + '查明厉鬼规律（凭据 ' + insNow + '/' + needN + '）' });
        var needStrong = (state.diff === 'A' || state.diff === 'S');
        objLines.push({ cls: state.understood ? 'ready' : '', txt: '☐ ' + (needStrong ? '柴刀削弱/镇魂符/六层静止 → 钉死封盒' : '压制定身 → 棺材钉钉死 → 黄金盒封锁') });
      }
      var oh = '<div class="obj-head">【' + esc(ti0.name) + '任务 · ' + esc(state.diff || 'B') + ' 级】</div>';
      for (var oi = 0; oi < objLines.length; oi++) oh += '<div class="obj-line ' + objLines[oi].cls + '">' + esc(objLines[oi].txt) + '</div>';
      if (ms0 !== 'seal') oh += '<div class="obj-opt">◇ 高难可选：关押源头厉鬼（+50% 功勋重赏）</div>';
      if (elObjBox._h !== oh) { elObjBox._h = oh; elObjBox.innerHTML = oh; }
    }

    var counts = [state.items.candle + (state.candleFuel > 0 ? 1 : 0), state.items.nail, state.items.box, state.items.doll || 0, state.items.mirror || 0, state.items.cloak || 0, state.items.coin || 0, state.items.skin || 0, state.items.charm || 0, state.items.incense || 0, state.items.white || 0, state.items.knife || 0, state.items.music || 0, state.items.porcelain || 0];
    for (var i = 0; i < 14; i++) {
      var ct = '×' + counts[i];
      if (i === 0 && state.candleOn) ct = Math.max(0, Math.round(state.candleFuel * 100)) + '%';
      setTxt(elCnts[i], ct);
      if (elSlots[i]) {
        elSlots[i].classList.toggle('empty', i === 0 ? (!state.candleOn && counts[i] <= 0) : counts[i] <= 0);
        elSlots[i].classList.toggle('use', i === 0 && state.candleOn);
        elSlots[i].classList.toggle('sel', SLOT_DOM[itemSel] === i && counts[i] > 0);
      }
    }
    if (elSlots[11]) elSlots[11].classList.toggle('equipped', !!state.knifeEquipped);
    if (passiveEl) {
      var pz = [];
      var curKey2 = SLOT_KEY[itemSel] || 'nail';
      var curCnt2 = itemCountOf(itemSel) || 0;
      var curStat = (itemSel === 11 && state.knifeEquipped) ? '已握' : ('×' + curCnt2);
      pz.push({ main: true, txt: '右手：' + (ITEM_NAMES[curKey2] || '') + ' ' + curStat + ' · [Tab] 轮盘 · 左键用' });
      if (state.knifeEquipped && itemSel !== 11) pz.push({ txt: '柴刀已握' });
      if (crouching) pz.push({ txt: '蹲伏潜行 (C) · 无干脚印' });
      if (darkAdapt > 0.45 && !flashOn) pz.push({ txt: '暗适应 · 夜视微光' });
      if (state.wetFeetT > 0) pz.push({ txt: '湿鞋印 ' + Math.ceil(state.wetFeetT) + 's' });
      if (state.chaidaoSlash) pz.push({ txt: '⚠ 柴刀锁脚印！速点红烛' });
      if (state.cloakT > 0) pz.push({ txt: '血衣 ' + Math.ceil(state.cloakT) + 's' });
      if (state.musicT > 0) pz.push({ txt: '八音盒 ' + Math.ceil(state.musicT) + 's' });
      if (state.whiteFxT > 0) pz.push({ txt: '白鬼烛 ' + Math.ceil(state.whiteFxT) + 's' });
      if ((state.items.doll || 0) > 0) pz.push({ txt: '替死娃娃 ×' + state.items.doll });
      if ((state.items.porcelain || 0) > 0) pz.push({ txt: '鬼瓷 ×' + state.items.porcelain });
      var ph = '';
      for (var pzi = 0; pzi < pz.length; pzi++) {
        var it2 = pz[pzi];
        var stChip = it2.main
          ? 'padding:2px 9px;border:1px solid rgba(218,188,116,.52);background:rgba(28,24,14,.74);color:#f0e3be'
          : 'padding:2px 7px;border:1px solid rgba(190,170,120,.26);background:rgba(10,12,10,.58)';
        ph += '<span style="' + stChip + '">' + it2.txt + '</span>';
      }
      if (passiveEl._h !== ph) { passiveEl._h = ph; passiveEl.innerHTML = ph; passiveEl.style.display = pz.length ? 'flex' : 'none'; }
    }
    // 高清 DOM+SVG 红鬼烛竖向仪表（1:1 匹配左手 3D 红蜡烛长度，彻底告别画布缩放模糊）
    if (elCandleHud) {
      var showCH = !!(state && !state.ended);
      elCandleHud.classList.toggle('hidden', !showCH);
      if (showCH) {
        var cf0 = Math.max(0, Math.min(1, state.candleFuel || 0));
        var resC = (state.items && state.items.candle) || 0;
        var litC = !!state.candleOn && cf0 > 0;
        var cRateNow = litC ? E.candleRate(state, ctxObj) : 0;
        var cHot = litC ? clamp((cRateNow / E.CANDLE_BASE - 1.3) / 6.2, 0, 1) : 0;
        elCandleHud.classList.toggle('is-lit', litC);
        elCandleHud.classList.toggle('is-hot', litC && cHot > 0.25);
        elCandleHud.classList.toggle('is-low', cf0 > 0 && cf0 <= 0.22);
        elCandleHud.classList.toggle('is-empty', cf0 <= 0 && resC <= 0);
        if (elChWax) {
          var wPct = cf0 > 0 ? Math.max(4, Math.round(cf0 * 96)) : 0;
          var wStr = wPct + '%';
          if (elChWax._h !== wStr) { elChWax._h = wStr; elChWax.style.height = wStr; }
        }
        setTxt(elChPct, Math.round(cf0 * 100) + '%');
        var stTxt = litC
          ? (cHot > 0.25 ? '▲ 剧烈燃烧!' : '● 阴火护身')
          : (cf0 > 0 && cf0 < 0.995 ? '○ 熄灭·留残烛' : (cf0 > 0 || resC > 0 ? '○ 未点燃' : '× 已燃尽'));
        setTxt(elChStatus, stTxt);
        setTxt(elChRes, '备用 ×' + resC);
        setTxt(elChHint, litC ? '按 1 熄灭' : ((cf0 > 0 || resC > 0) ? '按 1 点燃' : '无可用'));
      }
    }
    // 高清 DOM 杀人规律实时看板（凸显「多条规律 / 柴刀斩断失灵 / 随时间递增恐怖度」）
    if (elRuleHud && E.ruleStatus) {
      var showRH = !!(state && !state.ended);
      elRuleHud.classList.toggle('hidden', !showRH);
      if (showRH) {
        var rs = E.ruleStatus(state, ctxObj);
        var tfH = (rs && rs.terror) || { stage: 0, name: '初期潜伏' };
        var tTag = tfH.stage > 0 ? (' · 恐怖Lv.' + tfH.stage + ' ' + tfH.name) : '';
        elRuleHud.classList.toggle('shift-down', !!(state.musicT > 0 || state.eyeLevel >= 6));
        elRuleHud.classList.toggle('is-known', !!(rs && rs.understood));
        elRuleHud.classList.toggle('is-warn', !!(rs && (rs.warn || tfH.stage >= 3)));
        if (rs && rs.understood) {
          setTxt(elRhTag, rs.ghostName + tTag);
          var rParts = [(rs.primaryOff ? '[主律已失灵] ' : '') + rs.shortRule];
          if (rs.subRules && rs.subRules.length) {
            for (var sbi = 0; sbi < rs.subRules.length; sbi++) {
              var sb = rs.subRules[sbi];
              rParts.push(sb.disabled ? ('✗[' + sb.name + '·已斩断失灵]') : ('+[' + sb.name + '] ' + sb.short));
            }
          }
          setTxt(elRhRule, rParts.join('  |  '));
          setTxt(elRhState, (rs.warn ? '⚠ ' : '✓ ') + rs.reason);
        } else {
          var ins0 = (rs && rs.insight) || 0, need0 = (rs && rs.need) || 2;
          var subCnt = (rs && rs.subRules) ? rs.subRules.length : 0;
          var cutCnt = (rs && rs.subRules) ? rs.subRules.filter(function (x) { return x.disabled; }).length : 0;
          setTxt(elRhTag, '规律推演 ' + ins0 + '/' + need0 + tTag);
          setTxt(elRhRule, subCnt > 0
            ? ('高危复合多规律厉鬼（含 ' + subCnt + ' 条附加规律' + (cutCnt ? '，已柴刀斩断 ' + cutCnt + ' 条' : '，柴刀可斩断使其失灵') + '）')
            : '验尸 / 翻笔记 / 观察同伴死法以识破杀人规律');
          setTxt(elRhState, tfH.stage >= 2 ? ('⚠ 恐怖Lv.' + tfH.stage) : '尚未明朗');
        }
      }
    }
    if (elItemCur) {
      var curKey = SLOT_KEY[itemSel] || 'candle';
      var curTxt = '当前选中：' + (ITEM_NAMES[curKey] || '') + '　·　左键 使用　·　滚轮 / 数字键 / 长按 Tab 切换　·　E 场景交互';
      if (elItemCur._h !== curTxt) { elItemCur._h = curTxt; elItemCur.textContent = curTxt; }
    }

    // 撕开鬼域进度
    var showTear = state.tear > 0.005 || (state.eyeLevel >= 1 && eHeld && ctxObj.nearExit());
    elTearWrap.classList.toggle('show', !!showTear);
    if (showTear) elBarTear.style.width = clamp(state.tear / E.TEAR_TIME * 100, 0, 100) + '%';
  }

  // ---------- 交互 / 提示 ----------
  function distToRect(px, py, e) {
    var x0 = e.x - e.w / 2, x1 = e.x + e.w / 2;
    var y0 = e.y - e.h / 2, y1 = e.y + e.h / 2;
    var dx = Math.max(x0 - px, 0, px - x1);
    var dy = Math.max(y0 - py, 0, py - y1);
    return Math.sqrt(dx * dx + dy * dy);
  }
  var PICK_NAMES = { candle: '红鬼烛', nail: '棺材钉', box: '黄金盒' };

  function nearestEnt() {
    if (!state || state.ended) return null;
    var best = null, bd = 1e9;
    for (var i = 0; i < ents.length; i++) {
      var e = ents[i];
      if (e.taken || !e.use) continue;
      if (e.kind === 'omen' && !e.armed) continue;
    if (e.dead && !(e.ghostKilled && !e.inspected)) continue;   // 被鬼带走的人还能验尸一次
      var d = distToRect(player.x, player.y, e);
      if (d <= (e.range || 48) && d < bd) { bd = d; best = e; }
    }
    return best;
  }

  function promptFor(e) {
    var u = e.use;
    if (u.indexOf('pick:') === 0) return '拾取 ' + (PICK_NAMES[u.slice(5)] || '物品');
    if (u.indexOf('note:') === 0) {
      var ntP = E.noteOf ? E.noteOf(state, u.slice(5)) : E.NOTES[u.slice(5)];
      return '查看 ' + (ntP ? ntP.name : '现场记录');
    }
    if (u.indexOf('talk:') === 0) {
      var npc = E.npcPersonaOf ? E.npcPersonaOf(state, u.slice(5)) : E.NPCS[u.slice(5)];
      return '和 ' + (npc ? npc.name.split(' · ')[0] : '人') + ' 说话';
    }
    if (u.indexOf('look:') === 0) {
      var per = E.npcPersonaOf ? E.npcPersonaOf(state, u.slice(5)) : E.NPCS[u.slice(5)];
      if (e.ghostKilled && !e.inspected) return '尸检 ' + (per ? per.name.split(' · ')[0] : '这人');
      return '看看 ' + (per ? per.name.split(' · ')[0] : '这人');
    }
    if (u.indexOf('door:') === 0) return e.locked ? '解锁并推开房门（已反锁）' : (e.open ? '把门带上（按 X 反锁）' : '推开房门（按 X 反锁阻鬼）');
    if (u.indexOf('breaker:') === 0) return (state && state.powerBoostT > 0) ? '拉下配电总闸（断电 18 秒遮蔽视线）' : '合上配电闸刀（强启照明 28 秒 · 侵蚀 -4%）';
    if (u.indexOf('hide:') === 0) return (state && state.hiding) ? '推开柜门离开' : '钻入躲藏柜屏息（打断追杀）';
    if (u.indexOf('smash_mirror:') === 0) return '砸碎古旧落地镜（打断镜鬼/鬼画，或声东击西吸引厉鬼）';
    if (u.indexOf('recover:') === 0 || u.indexOf('root:') === 0) return '拿走 ' + (e.name || '它');
    if (u.indexOf('fuse:') === 0) return '把手按上去（' + (e.name || '它') + '）';
    if (u.indexOf('relic:') === 0) return '捡起 ' + (e.name || '它');
    if (u === 'omen') return (state && state.eyeLevel >= 1) ? ('鬼眼勘察拆解 ' + (e.omenName || '它') + '（安全得凭据）') : ('伸手碰 ' + (e.omenName || '它') + '（危险·开鬼眼可勘察）');
    return '交互';
  }

  // 钉子扎得进的前提时机：它被定住 / 镇僵 / 处于有效六层静止鬼域内 / 哭坟鬼不哭的时候
  function nailWindowNow(g) {
    if (!g) return false;
    if (state.ghostKind === 'ku') return !g.cryOn;
    return (g.staggerT || 0) >= 0.3 || g.mode === 'trapped' || (g.trapT || 0) > 0 || (state.eyeLevel >= 6 && !(state.flags && state.flags.staticBroke));
  }

  function updatePrompt() {
    if (!state || state.ended) {
      if (promptCache !== '') { promptCache = ''; elPrompt.classList.remove('show'); }
      return;
    }
    var txt = '';
    var gg = state.ghost;
    var gDist = player ? Math.hypot(gg.x - player.x, gg.y - player.y) : 999;
    // 对着鬼现在能按什么（钉 / 符 / 盒 / R 重启）——和 E 交互提示并排显示
    var gHint = '';
    var calmGhost = (gg.mode === 'stalk' || gg.mode === 'idle' || gg.mode === 'attack' || gg.mode === 'hunt' || gg.mode === 'hidden');
    var selfUsedN = (state.flags && state.flags.selfRewindCount) || 0;
    if (state.eyeLevel >= 8 && !(state.flags && state.flags.used8)) {
      gHint = 'R  大范围重启（整片区域退回 60 秒前 · 自身侵蚀归位 ' + E.BIG_REWIND_COST + '% · 厉鬼同步还原）';
    } else if (state.eyeLevel >= 7 && selfUsedN < E.SELF_REWIND_MAX) {
      gHint = 'R  重启自身（原地满血复原 · 位置不变 · 侵蚀回落至 ' + (E.SELF_REWIND_COSTS[selfUsedN] || 42) + '% · 剩 ' + (E.SELF_REWIND_MAX - selfUsedN) + ' 次）';
    } else if (state.knifeEquipped) {
      var nearMed = false;
      if (state.ghostTrail && state.ghostTrail.length && player) {
        var kax = Math.cos(state.aim), kay = Math.sin(state.aim);
        for (var kmi = 0; kmi < state.ghostTrail.length; kmi++) {
          var kmt = state.ghostTrail[kmi];
          var kdx = kmt.x - player.x, kdy = kmt.y - player.y, kd = Math.hypot(kdx, kdy) || 1;
          if (kd <= 122 && (kdx * kax + kdy * kay) / kd >= 0.34) { nearMed = true; break; }
        }
      }
      if (gg.mode !== 'vanish' && gDist < 110) gHint = '— / 左键  挥刀斩媒介（已肢解 ' + (gg.severed || 0) + '/3 · 反噬 90% 血）';
      else if (nearMed) gHint = '— / 左键  斩断脚印媒介（隔空肢解 ' + (gg.severed || 0) + '/3 · 反噬 90% 血）';
      else gHint = '— / 左键  挥刀（持刀可见地面媒介脚印 · 左键隔空斩）';
    } else if (state.boxCharge > 0) {
      gHint = '3  按住，别松手（还差 ' + Math.max(0, state.boxCharge).toFixed(1) + 's）';
    } else if (state.eyeLevel >= 1 && gDist < 72 && calmGhost && state.items.charm > 0) {
      gHint = '8  镇魂符定住它（定住 10 秒，趁机钉死）';
    } else if (state.eyeLevel >= 1 && gDist < E.NAIL_RANGE && calmGhost && state.understood && state.items.nail > 0) {
      gHint = nailWindowNow(gg) ? '2  棺材钉钉住它' : '2  钉不进——先把它定住（鬼域 / 符 / 烛火 / 六层静止）';
    } else if ((gg.mode === 'pinned' || gg.mode === 'trapped') && gDist < E.BOX_RANGE && state.items.box > 0) {
      gHint = '3  黄金盒扣下去（按住 0.75 秒）';
    } else if (!state.understood && state.eyeLevel >= 1 && gDist < E.NAIL_RANGE && calmGhost && state.items.nail > 0) {
      var needN2 = E.insightNeedOf ? E.insightNeedOf(state) : (E.INSIGHT_NEED || 2);
      gHint = '2  还看不透它——凭据 ' + (state.insight || 0) + '/' + needN2 + '（验尸 / 笔记 / 受袭 / 鬼眼观察 2 秒）';
    } else if (!state.knifeEquipped && state.items.knife > 0 && gg.mode !== 'vanish' && gDist < 110) {
      gHint = '—  握刀（持刀就能看见并斩它的媒介）';
    }
    if (state && state.hiding) {
      txt = '躲藏屏息中 · 憋气 ' + Math.ceil(state.hideBreath || 0) + '%（按 E 或移动离开）';
    } else if (ctxObj.nearExit()) {
      var exNow = E.canExtract ? E.canExtract(state, ctxObj) : { ok: false };
      if (exNow.ok) txt = 'E  ' + exNow.label + '（任务已达成！）';
      else if ((state.eyeMax || 0) <= 0) txt = E.candleActive(state) ? (eHeld ? '……借红鬼烛火冲出封锁区（放弃本单）' : '按住 E · 借红鬼烛火强行撤离（放弃本单）') : '完成任务目标后返回南门按 E 撤离（或按 1 点燃红鬼烛强行撤退）';
      else txt = state.eyeLevel >= 1 ? (eHeld ? '……撕开鬼域中（放弃本单）' : '按住 E · 撕开鬼域离开（放弃本单）') : '按住 Q 叠鬼眼，再按住 E · 撕开鬼域离开（放弃本单）';
    } else {
      var e = nearestEnt();
      if (e) txt = 'E  ' + promptFor(e);
    }
    if (gHint) txt = txt ? (txt + '　|　' + gHint) : gHint;
    if (txt !== promptCache) {
      promptCache = txt;
      if (txt) { elPrompt.textContent = txt; elPrompt.classList.add('show'); }
      else elPrompt.classList.remove('show');
    }
  }

  function setDoor(e, open) {
    if (!e || e.kind !== 'door') return;
    if (!open && e._solid && player) {
      var pr = 11;
      if (player.x + pr > e._solid.x0 && player.x - pr < e._solid.x1 && player.y + pr > e._solid.y0 && player.y - pr < e._solid.y1) {
        showToast('站在门框里，先迈出一步再把门带上。');
        return;
      }
    }
    e.open = open;
    if (e._solid) {
      var i = solids.indexOf(e._solid);
      if (open) { if (i >= 0) solids.splice(i, 1); }
      else if (i < 0) solids.push(e._solid);
    }
  }
  function toggleDoorLock() {
    if (!state || state.ended || !player) return false;
    var best = null, bd = 62;
    for (var i = 0; i < ents.length; i++) {
      var e = ents[i];
      if (!e || e.kind !== 'door') continue;
      var d = distToRect(player.x, player.y, e);
      if (d <= bd) { bd = d; best = e; }
    }
    if (!best) { showToast('附近没有可反锁的房门。'); return false; }
    if (best.locked) {
      best.locked = false;
      A.play3D ? A.play3D('click', best.x, best.y, 0.9) : A.play('click');
      showToast('已解开门栓。');
      return true;
    }
    setDoor(best, false);
    best.locked = true;
    best.lockHp = 4.5;
    best.slamCd = 0;
    A.play3D ? A.play3D('click', best.x, best.y, 1.0) : A.play('click');
    showToast('已反锁房门！可阻挡实体厉鬼约 4.5 秒（无实体鬼不受阻）。');
    return true;
  }
  function doInteract() {
    camPushT = Math.max(camPushT, 0.55);
    if (state && state.hiding && E.exitHide) { E.exitHide(state, ui, '你轻轻推开柜门走了出来。'); return; }
    if (ctxObj.nearExit() && E.tryExtract && E.tryExtract(state, ctxObj, ui)) return;
    var ent = nearestEnt();
    if (!ent) return; // E 键专注场景交互，不再误触点燃红鬼烛或消耗道具（道具统一用鼠标左键使用）
    if (ent.kind === 'omen') {
      acted = true;
      if (state.eyeLevel >= 1 && E.inspectOmen) {
        if (E.inspectOmen(state, ctxObj, ui, ent)) return;
      }
      var hitOmen = E.tripOmen(state, ctxObj, ui, ent, true);
      if (!hitOmen && !state.ended) showToast('它现在没有反应。');
      return;
    }
    if (ent.use && String(ent.use).indexOf('door:') === 0) {
      if (ent.locked) { ent.locked = false; setDoor(ent, true); A.play3D ? A.play3D('creak', ent.x, ent.y, 1.0) : A.play('creak'); showToast('已解锁并推开房门。'); return; }
      setDoor(ent, !ent.open);
      A.play3D ? A.play3D('creak', ent.x, ent.y, 1.0) : A.play('creak');
      return;
    }
    E.interact(state, ent, ctxObj, ui);
  }

  // ---------- 引擎回调 ----------
  var ui = {
    modal: function (title, lines, foot) { openModal(title, lines, foot); },
    toast: showToast,
    banner: showBanner,
    ending: onEnding,
    sfx: function (name, sx, sy) {
      // 鬼眼叠加：每多睁开一只，弹出一下 + 飘一个「二重 · 鬼眼」字样
      if ((name === 'eye_up' || name === 'eye_on') && state && state.eyeLevel >= 1) {
        var slv = state.eyeLevel;
        eyePopT[slv] = 0.35;
        stackFx.push({ t: 0, lv: slv });
        if (stackFx.length > 6) stackFx.shift();
      }
      if (typeof sx === 'number' && typeof sy === 'number' && A.play3D) {
        A.play3D(name, sx, sy, 1.05);
        return;
      }
      var ghostSfx = { knock: 1, mcreak: 1, vanish: 1, windup: 1, whisper: 1, creak: 1 };
      var attackSfx = name && (String(name).indexOf('pre_') === 0 || String(name).indexOf('strike_') === 0);
      if (state && player && state.ghost && (ghostSfx[name] || attackSfx) && A.playAt) {
        var gdx = state.ghost.x - player.x, gdy = state.ghost.y - player.y;
        var gd = Math.sqrt(gdx * gdx + gdy * gdy);
        var pan = clamp(gdx / 420, -1, 1);
        var vol = clamp(1.08 - gd / 600, 0.24, 1.15);
        if (A.play3D) A.play3D(name, state.ghost.x, state.ghost.y, vol); else A.playAt(name, pan, vol);
        return;
      }
      A.play(name);
    },
    shake: function (amp, dur) { shakeAmp = amp; shakeT = dur; shakeDur = dur; },
    flash: function (c) {
      flashes.push({ t: 0.55, max: 0.55, c: c });
      if (c === 'blood' && player) {
        for (var bi2 = 0; bi2 < 5; bi2++) bloods.push({ x: player.x + (Math.random() * 46 - 23), y: player.y + (Math.random() * 30 - 15), r: 4 + Math.random() * 8, t: 0, a: 0.45 + Math.random() * 0.25 });
        if (bloods.length > 40) bloods.splice(0, bloods.length - 40);
      }
    },
    rule: function () {}
  };

  // ---------- 碰撞 / 视线 ----------
  function blockedC(x, y, r) {
    var xs = [x - r, x + r], ys = [y - r, y + r];
    for (var i = 0; i < 2; i++) {
      for (var j = 0; j < 2; j++) {
        var tx = Math.floor(xs[i] / T), ty = Math.floor(ys[j] / T);
        if (tx < 0 || ty < 0 || tx >= W.W || ty >= W.H) return true;
        if (grid[ty][tx] !== 1) return true;
      }
    }
    for (var k = 0; k < solids.length; k++) {
      var s = solids[k];
      if (x + r > s.x0 && x - r < s.x1 && y + r > s.y0 && y - r < s.y1) return true;
    }
    return false;
  }

  function nearWindow(x, y) {
    for (var i = 0; i < ents.length; i++) {
      var e = ents[i];
      if (e.kind !== 'window' || e.taken) continue;
      if (Math.abs(x - e.x) < 26 && Math.abs(y - e.y) < 26) return true;
    }
    return false;
  }
  function los(ax, ay, bx, by) {
    var dx = bx - ax, dy = by - ay;
    var d = Math.sqrt(dx * dx + dy * dy);
    if (d < 1) return true;
    if (d > 720) return false;
    var steps = Math.ceil(d / 12);
    for (var i = 1; i < steps; i++) {
      var x = ax + dx * i / steps, y = ay + dy * i / steps;
      if (blockedC(x, y, 2) && !nearWindow(x, y)) return false;
    }
    return true;
  }

  var exitEnt = null;

  function nearExit() {
    if (!player || !exitEnt) return false;
    return distToRect(player.x, player.y, exitEnt) <= (exitEnt.range || 96);
  }

  function knockPlayer(p, dx, dy) {
    var steps = 6;
    for (var i = 0; i < steps; i++) {
      var nx = p.x + dx / steps;
      if (!blockedC(nx, p.y, 7)) p.x = nx;
      var ny = p.y + dy / steps;
      if (!blockedC(p.x, ny, 7)) p.y = ny;
    }
  }

  var ctxObj = {
    player: null,
    mannequins: mannequins,
    omens: [],
    doors: [],
    setDoor: setDoor,
    blocked: blockedC,
    los: los,
    knock: knockPlayer,
    nearExit: nearExit,
    onMannequinTaken: function (idx) {
      for (var i = 0; i < ents.length; i++) {
        if (ents[i].kind === 'mannequin' && ents[i]._mi === idx) { ents[i].taken = true; break; }
      }
    }
  };

  // ---------- 输入 ----------
  var MOVE_KEYS = { w: 1, a: 1, s: 1, d: 1, arrowup: 1, arrowdown: 1, arrowleft: 1, arrowright: 1 };

  function normKey(e) {
    var k = e.key;
    if (k === ' ') return 'space';
    return k.toLowerCase();
  }

  function eyeTierCount() { return Math.min(8, Math.max(1, (state && state.eyeMax) || 3)); }

  // ===== 鬼眼叠加输入 =====
  // 按住 Q：一只一只往上叠（引擎 eyeHoldT 到阈值就多睁一只鬼眼，响 eye_up）；松手 = 停在当前重数（眼睛还睁着，按这重扣侵蚀）；
  // 点按 Q（< 0.22 秒）= 全闭上。要继续叠再按住 Q。
  function eyeStackRelease() {
    if (!qDown) return;
    var wasStack = qStacking;
    qDown = false; qHoldT = 0; qStacking = false;
    if (!state || state.ended || isPaused()) return;
    if (!wasStack) {
      if (state.eyeLevel > 0 || state.eyeHeld) {
        // 短按 Q：闭眼 —— 闭眼后进入短暂回气冷却，并重置 lastEyeLv 为 1，防止下次开眼直接跳回高层
        var closedLv = state.eyeLevel || 1;
        lastEyeLv = 1;
        E.closeEye(state, ui);
        var lockBase = ((state.eyeMax || 3) >= 6 && closedLv <= 2) ? 0.75 : (1.3 + 0.22 * closedLv);
        state.eyeLockT = Math.max(state.eyeLockT || 0, lockBase);
        return;
      }
      // 短按 Q：始终从一层鬼眼平稳睁开（长按 Q 才逐层叠加至 2~8 层；绝不在重启或七层后直接跳七层）
      if (E.openEyeAt(state, 1, ui)) lastEyeLv = 1;
      return;
    }
    E.eyeStackStop(state, ui);
    lastEyeLv = 1;
  }

  // ===== 道具：滚轮 / [ ] / 长按 Tab 轮盘切当前道具；鼠标左键使用当前道具；E 专注场景交互 =====
  function itemCountOf(slot) {
    if (!state) return 0;
    if (slot === 1) return state.candleOn ? 1 : ((state.candleFuel > 0 ? 1 : 0) + (state.items.candle || 0));
    return (state.items[SLOT_KEY[slot]] || 0);
  }
  function selectItemSlot(slot, silent) {
    if (!state || state.ended || !slot) return false;
    if (itemCountOf(slot) <= 0) return false;
    itemSel = slot;
    itemSelManualT = 999; // 尊重玩家手动选择的道具，不再自动跳回红鬼烛
    if (slot === 11) {
      if (!state.knifeEquipped && (state.items.knife || 0) > 0) {
        state.knifeEquipped = true; state.knifeSwingT = 0; state.knifeCd = 0;
        if (A && A.play) A.play('knife_draw');
      }
    } else if (state.knifeEquipped) {
      state.knifeEquipped = false;
    }
    if (!silent) {
      if (A && A.play) A.play('ui_tick');
      showToast('已切换：' + (ITEM_NAMES[SLOT_KEY[slot]] || '') + (slot === 11 ? '（已握刀 · 左键挥砍媒介）' : '（鼠标左键使用）'));
    }
    return true;
  }
  // 红鬼烛独立左手开关：按 1 立刻点燃 / 再按 1 立刻熄灭保留残烛，完全不切换右手道具也不收刀
  function toggleRedCandle() {
    if (!state || state.ended || isPaused()) return;
    if (state.candleOn) {
      acted = true;
      E.useItem(state, 1, ctxObj, ui);
      showToast('红鬼烛已熄灭（保留 ' + Math.round((state.candleFuel || 0) * 100) + '% 残烛）。');
      return;
    }
    if ((state.candleFuel || 0) <= 0 && ((state.items && state.items.candle) || 0) <= 0) {
      showToast('身上已无可用红鬼烛。');
      return;
    }
    acted = true;
    E.useItem(state, 1, ctxObj, ui);
  }
  function useItemSlot(slot, keepManual) {
    if (!state || state.ended || isPaused() || !slot) return;
    if (slot === 1) { toggleRedCandle(); return; }
    itemSel = slot;
    if (keepManual) itemSelManualT = 999;
    acted = true;
    E.useItem(state, slot, ctxObj, ui);
  }
  function cycleItem(dir) {
    if (!state || state.ended || isPaused()) return;
    var cur = CYCLE_SLOTS.indexOf(itemSel); if (cur < 0) cur = 0;
    for (var n2 = 1; n2 <= CYCLE_SLOTS.length; n2++) {
      var nx = (cur + (dir >= 0 ? n2 : CYCLE_SLOTS.length - n2)) % CYCLE_SLOTS.length;
      var sl = CYCLE_SLOTS[nx];
      if (itemCountOf(sl) > 0) {
        selectItemSlot(sl, false);
        return;
      }
    }
  }
  // 当下最顺手的那件（右键一键用；也用来把当前道具自动切过去）
  function bestItemSlot() {
    if (!state || !player) return 0;
    var gg = state.ghost;
    var gd = Math.hypot(gg.x - player.x, gg.y - player.y);
    var has = function (sl) { return itemCountOf(sl) > 0; };
    if (state.boxCharge > 0) return 0;
    if ((gg.mode === 'pinned' || gg.mode === 'trapped') && gd < 190 && has(3)) return 3;
    if (state.eyeLevel >= 1 && gd < 120 && gg.mode !== 'pinned' && gg.mode !== 'trapped' && state.understood && has(2)) return 2;
    if (state.eyeLevel >= 1 && gd < 80 && has(8) && (gg.staggerT || 0) < 1) return 8;
    if (!state.candleOn && gd < 300 && has(1)) return 1;
    if (!state.understood && gd < 280 && has(7)) return 7;
    if (!state.understood && has(4)) return 4;
    return 0;
  }

  // ===== 长按 Q：道具轮盘（鼠标往哪边移就选哪件；松手选定）=====
  function wheelSlots() { var a = []; for (var i = 0; i < CYCLE_SLOTS.length; i++) { var sl = CYCLE_SLOTS[i]; if (itemCountOf(sl) > 0) a.push(sl); } return a; }
  var wheelCells = [], wheelLabel = null, wheelHideT = 0, wheelTickT = 0;
  function wheelPick() {
    var L = wheelSlots(); if (!L.length) return 0;
    var vx = fpLocked ? wheelMx : (mouse.x - VW / 2), vy = fpLocked ? wheelMy : (mouse.y - VH / 2);
    var dd = Math.sqrt(vx * vx + vy * vy);
    if (dd < 24 || !wheelSel) return wheelSel || itemSel;
    var ang = Math.atan2(vy, vx) + Math.PI / 2;
    if (ang < 0) ang += Math.PI * 2;
    var f = ang / (Math.PI * 2) * L.length;
    var idx = Math.round(f) % L.length;
    // 回滞：跨扇区要越过边界 12%，免得鼠标停在两格中间来回抖
    var curIdx = L.indexOf(wheelSel);
    if (curIdx >= 0 && idx !== curIdx) {
      var frac = f - Math.floor(f);
      if (curIdx === (idx - 1 + L.length) % L.length && frac < 0.12) idx = curIdx;
      else if (curIdx === (idx + 1) % L.length && frac > 0.88) idx = curIdx;
    }
    return L[idx];
  }
  function wheelBuildDom(L) {
    // 一次性建 DOM；之后只改 class/内联样式，过渡交给 CSS → 不再每帧重建 innerHTML
    var R0 = L.length <= 6 ? 128 : 160, nn = L.length;
    wheelEl.innerHTML = '';
    var bg = document.createElement('div');
    bg.className = 'w-bg';
    bg.style.cssText = 'position:absolute;left:-172px;top:-172px;width:344px;height:344px;border-radius:50%;background:radial-gradient(circle,rgba(8,10,9,.9) 0%,rgba(8,10,9,.64) 56%,rgba(8,10,9,0) 72%);border:1px solid rgba(190,170,120,.24);opacity:0;transform:scale(.84);transition:opacity .15s ease-out,transform .18s cubic-bezier(.2,.9,.3,1.12)';
    wheelEl.appendChild(bg);
    var ring = document.createElement('div');
    ring.style.cssText = 'position:absolute;left:-150px;top:-150px;width:300px;height:300px;border-radius:50%;border:1px dashed rgba(190,170,120,.14);opacity:0;transition:opacity .18s ease-out';
    wheelEl.appendChild(ring);
    var WHEEL_KEY = { 1: '1', 2: '2', 3: '3', 4: '4', 5: '5', 6: '6', 7: '7', 8: '8', 9: '9', 10: '0', 11: '-', 12: 'B' };
    wheelCells = [];
    for (var i = 0; i < nn; i++) {
      var sl = L[i], a = -Math.PI / 2 + i * Math.PI * 2 / nn;
      var x = Math.cos(a) * R0, y = Math.sin(a) * R0;
      var cell = document.createElement('div');
      cell.className = 'w-cell';
      cell.style.cssText = 'position:absolute;left:' + (x - 50).toFixed(1) + 'px;top:' + (y - 24).toFixed(1) + 'px;width:100px;height:48px;box-sizing:border-box;padding:5px 5px;text-align:center;border:1px solid rgba(190,170,120,.26);background:rgba(12,14,12,.84);color:#b9ae90;font-size:12px;line-height:1.3;letter-spacing:.04em;opacity:0;transform:scale(.78);transition:transform .15s cubic-bezier(.2,.9,.3,1.25),opacity .13s ease-out,border-color .12s,background .12s,color .12s,box-shadow .12s;will-change:transform';
      var cnt = sl === 1 && state && state.candleOn
        ? ('燃 ' + Math.max(0, Math.round(state.candleFuel * 100)) + '%')
        : (sl === 11 && state && state.knifeEquipped ? '已握' : ('×' + itemCountOf(sl)));
      var hk = WHEEL_KEY[sl] || '';
      cell.innerHTML = (hk ? '<em style="position:absolute;left:5px;top:3px;font-style:normal;font-size:10px;opacity:.5">' + hk + '</em>' : '')
        + '<b style="display:block;font-size:13px;font-weight:600">' + (ITEM_NAMES[SLOT_KEY[sl]] || SLOT_KEY[sl]) + '</b><span style="opacity:.72;font-size:11px">' + cnt + '</span>';
      wheelEl.appendChild(cell);
      wheelCells.push({ cell: cell, slot: sl, x: x, y: y });
    }
    wheelLabel = document.createElement('div');
    wheelLabel.style.cssText = 'position:absolute;left:-95px;top:-22px;width:190px;text-align:center;color:#e9dec2;font-size:13px;letter-spacing:.14em;line-height:1.5;opacity:0;transition:opacity .14s ease-out';
    wheelEl.appendChild(wheelLabel);
    wheelEl._bg = bg; wheelEl._ring = ring;
  }
  function wheelPaint() {
    for (var i = 0; i < wheelCells.length; i++) {
      var c = wheelCells[i], on = c.slot === wheelSel;
      c.cell.style.borderColor = on ? 'rgba(236,204,122,.95)' : 'rgba(190,170,120,.26)';
      c.cell.style.background = on ? 'rgba(78,62,31,.95)' : 'rgba(12,14,12,.82)';
      c.cell.style.color = on ? '#f8ecca' : '#b9ae90';
      c.cell.style.boxShadow = on ? '0 0 16px rgba(220,180,90,.3), inset 0 0 10px rgba(240,210,140,.1)' : 'none';
      c.cell.style.transform = on ? 'translate(' + (-c.x * 0.1).toFixed(1) + 'px,' + (-c.y * 0.1).toFixed(1) + 'px) scale(1.13)' : 'scale(.94)';
    }
    if (wheelLabel) wheelLabel.innerHTML = (ITEM_NAMES[SLOT_KEY[wheelSel]] || '') + '<br><span style="font-size:10px;opacity:.55">松开 Tab 选定 · 滚轮也可切换</span>';
  }
  function wheelShow(on) {
    if (!wheelEl) return;
    var el = wheelEl;
    if (on) {
      clearTimeout(wheelHideT);
      el.style.display = 'block';
      if (el._bg) { el._bg.style.opacity = '1'; el._bg.style.transform = 'scale(1)'; }
      if (el._ring) el._ring.style.opacity = '1';
      if (wheelLabel) wheelLabel.style.opacity = '1';
      wheelPaint();
      for (var i = 0; i < wheelCells.length; i++) { wheelCells[i].cell.style.opacity = '1'; }
    } else {
      if (el._bg) { el._bg.style.opacity = '0'; el._bg.style.transform = 'scale(.86)'; }
      if (el._ring) el._ring.style.opacity = '0';
      if (wheelLabel) wheelLabel.style.opacity = '0';
      for (var j = 0; j < wheelCells.length; j++) { wheelCells[j].cell.style.opacity = '0'; wheelCells[j].cell.style.transform = 'scale(.8)'; }
      wheelHideT = setTimeout(function () { if (!wheelOpen) el.style.display = 'none'; }, 180);
    }
  }
  function openWheel() {
    if (!state || state.ended || isPaused()) return;
    if (!wheelEl) {
      wheelEl = document.createElement('div'); wheelEl.id = 'itemwheel';
      wheelEl.style.cssText = 'position:absolute;left:50%;top:47%;width:0;height:0;z-index:30;pointer-events:none;display:none;font-family:"Songti SC","SimSun",serif';
      (document.getElementById('app') || document.body).appendChild(wheelEl);
    }
    var L = wheelSlots(); if (!L.length) { showToast('身上没有能用的道具'); return; }
    wheelOpen = true; wheelMx = 0; wheelMy = 0; wheelSel = itemSel; wheelTickT = 0;
    if (L.indexOf(wheelSel) < 0) wheelSel = L[0];
    wheelBuildDom(L);
    // 下一帧再加过渡目标，确保从 0 开始过渡
    requestAnimationFrame(function () { if (wheelOpen) wheelShow(true); });
    if (A && A.play) A.play('ui_tick');
  }
  function closeWheel(apply) {
    if (!wheelOpen) return;
    wheelOpen = false;
    var pick = apply ? wheelPick() : 0;
    wheelShow(false);
    wheelSel = 0; wheelCells = []; wheelLabel = null;
    if (apply && pick) {
      selectItemSlot(pick, false);
    }
  }
  function tabRelease() {
    if (!tabDown) return;
    var wasWheel = tabWheel;
    tabDown = false; tabHoldT = 0; tabWheel = false;
    if (!state || state.ended || isPaused()) return;
    if (wasWheel) { closeWheel(true); return; }
    openArchive();
  }
  // ===== Esc 暂停菜单 =====
  var pauseEl = null;
  function showHelpModal() {
    openModal('操作说明 · 键位', [
      '移动与视角：WASD / 方向键移动，鼠标控制视角与手电，Shift 奔跑，空格跳跃，Esc 暂停并释放鼠标。',
      '鬼眼（Q）：短按 Q 从一层平稳开关鬼眼（绝不直跳高层），长按 Q 逐层叠加并松手锁层；高上限驭鬼者开低层几乎无消耗。七层按 R 重启自身，八层按 R 大范围重启。',
      '道具与档案：底部栏展示全部已携带灵异物品（老旧柴刀随身必带）。鼠标滚轮 / 数字键 / 长按 Tab 轮盘切换道具，鼠标左键使用当前道具，右键快捷使用当下最顺手的一件，短按 Tab 打开档案。',
      '现场操作：E 专注场景交互（开门 / 验尸 / 对话 / 翻看笔记 / 撤离，绝不误触点蜡烛）；F 手电，M 静音，Shift+R 重开本局。'
    ], '按 E / Enter 关闭（时间已暂停）');
  }
  function ensurePauseDom() {
    if (pauseEl) return;
    pauseEl = document.createElement('div'); pauseEl.id = 'pausemenu';
    pauseEl.style.cssText = 'position:fixed;inset:0;z-index:44;display:none;align-items:center;justify-content:center;background:rgba(4,6,6,.64);font-family:"Songti SC","SimSun",serif;color:#e0d6ba';
    var bS = 'display:block;width:100%;margin:8px 0;padding:10px;font:inherit;font-size:14px;letter-spacing:.14em;cursor:pointer;';
    pauseEl.innerHTML = '<div style="width:min(360px,84vw);padding:22px 24px 16px;background:linear-gradient(180deg,#111512,#0a0d0b);border:1px solid rgba(190,170,120,.3);box-shadow:0 24px 70px rgba(0,0,0,.7)">'
      + '<div style="font-size:11px;letter-spacing:.3em;color:#9a8f70">行动暂停</div>'
      + '<h2 style="margin:6px 0 14px;font-size:24px;letter-spacing:.24em;color:#f0e6ca;font-weight:600">暂 停</h2>'
      + '<button data-act="resume" style="' + bS + 'background:#c8a860;border:0;color:#17150f;font-size:15px;letter-spacing:.2em">继 续（Esc）</button>'
      + '<button data-act="settings" style="' + bS + 'background:rgba(255,255,255,.05);border:1px solid rgba(190,170,120,.28);color:#d8cfb6">设 置</button>'
      + '<button data-act="help" style="' + bS + 'background:rgba(255,255,255,.05);border:1px solid rgba(190,170,120,.28);color:#d8cfb6">操作说明</button>'
      + '<button data-act="restart" style="' + bS + 'background:rgba(255,255,255,.05);border:1px solid rgba(190,170,120,.28);color:#d8cfb6">重新开始本局（Shift+R）</button>'
      + '<button data-act="menu" style="' + bS + 'background:rgba(255,255,255,.03);border:1px solid rgba(190,170,120,.2);color:#b0a58a;font-size:13px">回到主菜单</button>'
      + '<div style="margin-top:8px;font-size:11px;color:#8d8266;line-height:1.75">WASD 移动 · Shift 奔跑 · 空格 跳跃 · E 交互 · Q 开关/叠鬼眼<br>长按 Tab 道具轮盘 · 短按 Tab 档案 · 左键/右键 用道具 · F 手电 · R 重启（七/八层）</div>'
      + '</div>';
    document.body.appendChild(pauseEl);
    pauseEl.addEventListener('click', function (ev) {
      var b = ev.target && ev.target.closest ? ev.target.closest('[data-act]') : null; if (!b) return;
      var act = b.getAttribute('data-act'); if (A && A.play) A.play('click');
      if (act === 'resume') closePause(true);
      else if (act === 'settings') { var elSet = document.getElementById('settings'); if (elSet) { applyGSettings(); elSet.classList.remove('hidden'); } }
      else if (act === 'help') showHelpModal();
      else if (act === 'restart') { closePause(false); startRun(); }
      else if (act === 'menu') { closePause(false); try { if (document.exitPointerLock) document.exitPointerLock(); } catch (e) {} if (A && A.setCandle) A.setCandle(false); releaseRunInventory(); openMenu(); }
    });
  }
  function openPause() {
    if (!state || state.ended) return;
    if (isPaused() && !pauseOpen) return;
    ensurePauseDom();
    pauseOpen = true; pauseEl.style.display = 'flex';
    if (document.exitPointerLock && document.pointerLockElement) { try { document.exitPointerLock(); } catch (e) {} }
    if (A && A.play) A.play('blip');
  }
  function closePause(relock) {
    if (!pauseOpen) return;
    pauseOpen = false; if (pauseEl) pauseEl.style.display = 'none';
    if (relock && FP_ON && canvas && canvas.requestPointerLock) { try { var pr = canvas.requestPointerLock(); if (pr && pr.catch) pr.catch(function () {}); } catch (e) {} }
  }

  function onKeyDown(e) {
    var k = normKey(e);
    if (k === 'arrowup' || k === 'arrowdown' || k === 'arrowleft' || k === 'arrowright' ||
        k === 'space' || k === 'enter') {
      e.preventDefault();
    }
    if (k === 'tab' && !(menuOpen || casesOpen || itemsOpen || profileOpen)) e.preventDefault();
    if (e.repeat) return;

    if (briefOpen) {
      if (k === 'enter' || k === 'space' || k === 'e') { enterGame(); return; }
      if (k === 'escape') { briefOpen = false; elBriefing.classList.add('hidden'); openSelect(); return; }
      return;
    }
    if (savesOpen) {
      if (k === 'escape') { closeSavesModal(); return; }
      return;
    }
    if (tasksOpen || profileOpen) {
      if (k === 'escape' || k === 'enter' || k === 'e' || k === 'space') { closeSidePanels(); openMenu(); return; }
      return;
    }
    if (menuOpen) {
      if (k === 'arrowup' || k === 'w' || k === 'arrowleft' || k === 'a') { hubIdx = (hubIdx + 2) % 3; renderMenu(); A.play('blip'); return; }
      if (k === 'arrowdown' || k === 's' || k === 'arrowright' || k === 'd') { hubIdx = (hubIdx + 1) % 3; renderMenu(); A.play('blip'); return; }
      if (k === 'enter' || k === 'space') {
        A.play('blip');
        if (hubIdx === 0) openCases(); else if (hubIdx === 1) openItemsPage(); else openProfilePage();
        return;
      }
      if (k === '1' || k === 'c') { openCases(); return; }
      if (k === '2' || k === 'i') { openItemsPage(); return; }
      if (k === '3' || k === 'p') { openProfilePage(); return; }
      if (k === 'r') { openCases(); refreshTasks(); return; }
      return;
    }
    if (casesOpen) {
      var tn = (profile.tasks || []).length || 1;
      var cae = document.activeElement;
      if (k === 'escape' || k === 'backspace') { closeCases(); return; }
      if (k === 'arrowleft' || k === 'a' || k === 'arrowup' || k === 'w') { taskIdx = (taskIdx + tn - 1) % tn; renderCaseBoard(); A.play('blip'); return; }
      if (k === 'arrowright' || k === 'd' || k === 'arrowdown' || k === 's') { taskIdx = (taskIdx + 1) % tn; renderCaseBoard(); A.play('blip'); return; }
      if (k === 'r') { refreshTasks(); return; }
      if (k === 'enter' || k === 'space') {
        if (cae && cae.id === 'case-refresh') { refreshTasks(); return; }
        if (cae && cae.id === 'case-back') { closeCases(); return; }
        if (cae && cae.classList && cae.classList.contains('case-card')) taskIdx = +cae.getAttribute('data-i') || 0;
        var curT = profile.tasks && profile.tasks[taskIdx];
        if (curT && profile.pendingRewards && profile.pendingRewards[curT.id]) {
          var crk = claimTaskReward(curT.id);
          if (crk) { renderCaseBoard(); showToast('已领取总部酬劳（功勋 +' + crk.claim.pts + '），已更换为新副本！'); }
          return;
        }
        if (curT && !(profile.taskDone && profile.taskDone[curT.id])) startTask(taskIdx);
        return;
      }
      if (k === 'p') { openProfilePage(); return; }
      if (k >= '1' && k <= '6') { taskIdx = Math.min(tn - 1, +k - 1); renderCaseBoard(); A.play('blip'); return; }
      return;
    }
    if (itemsOpen) {
      if (k === 'enter' && document.activeElement && document.activeElement.id === 'buy-deadlock') { tryBuyDeadlock(); return; }
      if (k === 'escape' || k === 'backspace' || k === 'enter' || k === 'space') { openMenuFromItems(); return; }
      if (k === 'e') { tryBuyDeadlock(); return; }
      return;
    }
    if (selectOpen) {
      var dn = E.DIFF_ORDER.length;
      if (k === 'arrowup' || k === 'w' || k === 'arrowleft' || k === 'a') { selIdx = (selIdx + dn - 1) % dn; renderDiffList(); A.play('blip'); return; }
      if (k === 'arrowdown' || k === 's' || k === 'arrowright' || k === 'd') { selIdx = (selIdx + 1) % dn; renderDiffList(); A.play('blip'); return; }
      if (k === 'enter' || k === 'space') { chooseDiff(selIdx); return; }
      if (k === 'escape') { openMenu(); return; }
      if (k === '1' || k === '2' || k === '3' || k === '4') { chooseDiff(+k - 1); return; }
      return;
    }
    if (titleOpen) {
      if (k === 'enter' || k === 'space') { openMenu(); }
      return;
    }
    if (endingOpen) {
      if (k === 'enter' || k === 'space') {
        if (activeEndingClaimId) { handleClaimInEnding(); return; }
        startRun();
        return;
      }
      if (k === 'r') {
        if (activeEndingClaimId) { handleClaimInEnding(); return; }
        startRun();
        return;
      }
      if (k === 'escape') { endingOpen = false; elEnding.classList.add('hidden'); openCases(); return; }
      return;
    }
    if (modalOpen) {
      if (performance.now() - modalAt < 220) return;
      if (k === 'e' || k === 'enter' || k === 'space' || k === 'escape') closeModal();
      return;
    }
    if (archiveOpen) {
      if (k === 'tab' || k === 'escape' || k === 'e' || k === 'enter') closeArchive();
      return;
    }
    if (pauseOpen) {
      if (k === 'escape') { closePause(true); }
      return;
    }
    if (!state || state.ended) return;
    if (k === 'escape') { e.preventDefault && e.preventDefault(); openPause(); return; }

    if (k === 'shift') { held.add('shift'); return; }
    if (MOVE_KEYS[k]) { held.add(k); return; }
    if (k === 'q') { if (!qDown) { qDown = true; qHoldT = 0; qStacking = false; } return; }
    if (k === 'e') { eHeld = true; acted = true; doInteract(); return; }
    if (k === 'tab') { if (!tabDown) { tabDown = true; tabHoldT = 0; tabWheel = false; } return; }
    if (k === 'r') {
      if (e.shiftKey) { startRun(); return; }
      if (state.eyeLevel >= 7) {
        // 七层重启自身 / 八层大范围重启：单按 R 永不误触重开本局，重开严格限定在 Shift+R 或暂停菜单
        var rwKind = (state.eyeLevel >= 8 && !(state.flags && state.flags.used8)) ? 'big' : 'self';
        acted = true;
        if (E.tryRewind(state, ctxObj, ui)) {
          lastEyeLv = 1; qDown = false; qHoldT = 0; qStacking = false;
          triggerRewindFx(rwKind);
        }
        else showToast('本局重启次数已耗尽；重开本局请按 Shift+R。');
        return;
      }
      showToast('需叠至七层鬼眼才可重启自身（八层为大重启）；重开本局请按 Shift+R。');
      return;
    }
    if (k === 'm') { var m = A.toggleMute(); showToast(m ? '已静音' : '已取消静音'); return; }
    if (k === 'v') { acted = true; E.tryBlink(state, ctxObj, ui); return; }
    if (k === 'g') { acted = true; E.trySubGhost(state, ctxObj, ui); return; }
    if (k === 'x') { acted = true; toggleDoorLock(); return; }
    if (k === 'c') {
      crouching = !crouching;
      if (A && A.play) A.play('ui_tick');
      showToast(crouching ? '已蹲伏潜行（C）：脚步压轻，干燥地面不留脚印。' : '已起身。');
      return;
    }
    if (k === 'f') {
      acted = true;
      if (flashOn && (flashState === 'dead' || flashState === 'flicker') && flashSlapCd <= 0) {
        // 灵异干扰下按 F 拍打手电筒身，强行拍亮 2.6 秒应急！
        flashSlapT = 0.36; flashBoostT = 2.6; flashSlapCd = 5.5; flashPow = 0.96; flashState = 'ok';
        A.play('torch_slap');
        showToast('啪！你用力拍了两下手电筒身，灯丝滋啦重亮了 2.6 秒！');
      } else {
        flashOn = !flashOn;
        flashClickT = 0.22;
        A.play('torch_click');
      }
      return;
    }
    if (k === 'space') { if (!state.ended && jumpZ <= 0.001) { crouching = false; jumpV = 2.7; if (A && A.play) A.play('jump'); } return; }
    if (k === '[') { cycleItem(-1); return; }
    if (k === ']') { cycleItem(1); return; }
    if (k === '1') { toggleRedCandle(); return; }
    var DIGIT_SLOT = { '2': 2, '3': 3, '4': 4, '5': 5, '6': 6, '7': 7, '8': 8, '9': 9, '0': 10, '-': 11, 'b': 12 };
    if (DIGIT_SLOT[k]) {
      var dsl = DIGIT_SLOT[k];
      if (dsl === 13) { useItemSlot(13, true); return; }
      if (itemCountOf(dsl) <= 0) { showToast('身上没有「' + (ITEM_NAMES[SLOT_KEY[dsl]] || '该道具') + '」。'); return; }
      if (itemSel !== dsl) selectItemSlot(dsl, false);
      else useItemSlot(dsl, true);
      return;
    }
  }

  function onKeyUp(e) {
    var k = normKey(e);
    if (held.has(k)) held.delete(k);
    if (k === 'q') eyeStackRelease();
    if (k === 'tab') tabRelease();
    if (k === 'e') eHeld = false;
  }

  function onMouseMove(e) {
    var r = canvas.getBoundingClientRect();
    if (!r.width) return;
    mouse.x = (e.clientX - r.left) / r.width * VW;
    mouse.y = (e.clientY - r.top) / r.height * VH;
    mouse.active = true;
    if (fpLocked && !isPaused()) {
      fpYaw += (e.movementX || 0) * fpSens * (+gset.sens || 1);
      fpPitch = clamp(fpPitch - (e.movementY || 0) * fpSens * (+gset.sens || 1), -1.0, 1.0);
      if (wheelOpen) { wheelMx += (e.movementX || 0); wheelMy += (e.movementY || 0); }
    }
    if (wheelOpen) { var wp = wheelPick(); if (wp && wp !== wheelSel) { wheelSel = wp; wheelPaint(); var nowT = performance.now(); if (nowT - wheelTickT > 45) { wheelTickT = nowT; if (A && A.play) A.play('ui_tick'); } } }
  }
  function onMouseDown(e) {
    if (e.button === 2) e.preventDefault();
  }

  function bindInput() {
    // —— 设置面板 ——
    (function () {
      var ge = function (id) { return document.getElementById(id); };
      var elSet = ge('settings'), elBtn = ge('hub-settings');
      if (elBtn && elSet) {
        elBtn.addEventListener('click', function () { A.play('blip'); applyGSettings(); elSet.classList.remove('hidden'); });
        Array.prototype.forEach.call(elSet.querySelectorAll('[data-close]'), function (b) { b.addEventListener('click', function () { elSet.classList.add('hidden'); }); });
        [['st-sens', 'sens'], ['st-fov', 'fov'], ['st-bright', 'bright'], ['st-vol', 'vol']].forEach(function (pr) {
          var el = ge(pr[0]); if (el) el.addEventListener('input', function () { gset[pr[1]] = +el.value; applyGSettings(); });
        });
        Array.prototype.forEach.call(elSet.querySelectorAll('[data-q]'), function (b) {
          b.addEventListener('click', function () { gset.quality = b.getAttribute('data-q'); applyGSettings(); A.play('blip'); });
        });
      }
      applyGSettings();
      // 界面：进副本保持简洁，不铺底部整排物品栏——统一用长按 Tab 轮盘 / 滚轮 / 数字键切换，左下保留极简当前道具与状态标签
      if (!document.getElementById('hud-v53-style')) {
        var st5 = document.createElement('style'); st5.id = 'hud-v53-style';
        st5.textContent = '#items, #item-cur { display: none !important; }';
        document.head.appendChild(st5);
      }
      if (!passiveEl) {
        passiveEl = document.createElement('div'); passiveEl.id = 'passivebar';
        passiveEl.style.cssText = 'position:absolute;left:22px;bottom:22px;z-index:20;display:none;gap:6px;flex-wrap:wrap;max-width:74%;font-family:"Songti SC","SimSun",serif;font-size:11px;letter-spacing:.08em;color:#cfc4a4;pointer-events:none';
        (document.getElementById('hud') || document.body).appendChild(passiveEl);
      }
    })();
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    window.addEventListener('blur', function () { held.clear(); eHeld = false; qDown = false; qHoldT = 0; qStacking = false; tabDown = false; tabHoldT = 0; tabWheel = false; closeWheel(false); });
    window.addEventListener('mousemove', onMouseMove);
    document.addEventListener('pointerlockchange', function () {
      var wasLocked = fpLocked;
      fpLocked = (document.pointerLockElement === canvas);
      // 按 Esc 被浏览器放开了鼠标锁定（游戏里按 Esc 也会）：弹出暂停菜单
      if (wasLocked && !fpLocked && state && !state.ended && !isPaused() && FP_ON) openPause();
    });
    window.addEventListener('mousedown', onMouseDown);
    wrap.addEventListener('contextmenu', function (e) { e.preventDefault(); });
    // 鼠标：左键 = 握刀时挥刀、没握刀时用当前道具；右键 = 用当下最顺手的那件
    canvas.addEventListener('mousedown', function (e) {
      if (!state || state.ended || isPaused()) return;
      if (FP_ON && e.button === 0 && !fpLocked && !state.knifeEquipped) {
        // 第一人称：点一下画面先锁鼠标（转头）；Esc 放开。握着刀时左键仍然是挥刀
        if (canvas.requestPointerLock) { try { var pr = canvas.requestPointerLock(); if (pr && pr.catch) pr.catch(function () {}); } catch (err) {} }
        return;
      }
      if (e.button === 0) {
        if (state.knifeEquipped) { acted = true; E.useItem(state, 11, ctxObj, ui); return; }
        useItemSlot(itemSel, false);
        return;
      }
      if (e.button === 2) { var bs0 = bestItemSlot(); if (bs0) useItemSlot(bs0, false); return; }
    });
    // 滚轮：在“身上有的道具”之间切当前道具
    window.addEventListener('wheel', function (e) {
      if (!state || state.ended || isPaused()) return;
      if (e.target && e.target.closest && e.target.closest('.overlay, #archive, #ending, #briefing, #modal')) return;
      e.preventDefault();
      if (wheelOpen) {
        var wl = wheelSlots(); if (wl.length) {
          var wci = wl.indexOf(wheelSel); wci = (wci + (e.deltaY > 0 ? 1 : -1) + wl.length) % wl.length;
          wheelSel = wl[wci]; wheelPaint(); if (A && A.play) A.play('ui_tick');
        }
        return;
      }
      cycleItem(e.deltaY > 0 ? 1 : -1);
    }, { passive: false });
    elModal.addEventListener('click', function () {
      if (modalOpen && performance.now() - modalAt >= 180) closeModal(true);
    });
    elTitle.addEventListener('click', function (ev) {
      if (ev.target && ev.target.closest && ev.target.closest('#title-saves')) return;
      if (titleOpen) { openMenu(); }
    });
    // 个人存档管理按钮与弹窗事件
    var btnTitleSaves = $('title-saves'), btnHubSaves = $('hub-saves'), btnSvClose = $('sv-close');
    var btnSvExport = $('sv-export'), btnSvImport = $('sv-import'), btnSvShare = $('sv-share'), inpSvFile = $('sv-file');
    if (btnTitleSaves) btnTitleSaves.addEventListener('click', function (ev) { ev.stopPropagation(); openSavesModal(); });
    if (btnHubSaves) btnHubSaves.addEventListener('click', function () { openSavesModal(); });
    if (btnSvClose) btnSvClose.addEventListener('click', closeSavesModal);
    if (btnSvExport) btnSvExport.addEventListener('click', exportCurrentSave);
    if (btnSvImport && inpSvFile) btnSvImport.addEventListener('click', function () { inpSvFile.value = ''; inpSvFile.click(); });
    if (inpSvFile) inpSvFile.addEventListener('change', function () { if (inpSvFile.files && inpSvFile.files[0]) importSaveFile(inpSvFile.files[0]); });
    if (btnSvShare) btnSvShare.addEventListener('click', copyFreshShareLink);
    if (elSvSlots) elSvSlots.addEventListener('click', function (ev) {
      var bUse = ev.target && ev.target.closest ? ev.target.closest('[data-sv-use]') : null;
      if (bUse) { switchSaveSlot(+bUse.getAttribute('data-sv-use')); return; }
      var bRen = ev.target && ev.target.closest ? ev.target.closest('[data-sv-ren]') : null;
      if (bRen) { renameSaveSlot(+bRen.getAttribute('data-sv-ren')); return; }
      var bRst = ev.target && ev.target.closest ? ev.target.closest('[data-sv-rst]') : null;
      if (bRst) { resetSaveSlot(+bRst.getAttribute('data-sv-rst')); return; }
    });
    [elHubCases, elHubItems, elHubProfile].forEach(function (btn, hbi) {
      if (!btn) return;
      btn.addEventListener('click', function () {
        A.play('blip');
        if (hbi === 0) openCases(); else if (hbi === 1) openItemsPage(); else openProfilePage();
      });
      btn.addEventListener('focus', function () { if (menuOpen && hubIdx !== hbi) { hubIdx = hbi; renderMenu(); } });
    });
    if (elCaseList) {
      elCaseList.addEventListener('click', function (ev) {
        var card = ev.target && ev.target.closest ? ev.target.closest('.case-card') : null;
        if (!card) return;
        taskIdx = +card.getAttribute('data-i') || 0;
        renderCaseBoard();
        A.play('blip');
      });
      elCaseList.addEventListener('dblclick', function (ev) {
        var card = ev.target && ev.target.closest ? ev.target.closest('.case-card') : null;
        if (!card) return;
        taskIdx = +card.getAttribute('data-i') || 0;
        var dt0 = profile.tasks && profile.tasks[taskIdx];
        if (dt0 && profile.pendingRewards && profile.pendingRewards[dt0.id]) {
          var crd = claimTaskReward(dt0.id);
          if (crd) { renderCaseBoard(); showToast('已领取总部酬劳（功勋 +' + crd.claim.pts + '），已更换为新副本！'); }
          return;
        }
        startTask(taskIdx);
      });
      elCaseList.addEventListener('focusin', function (ev) {
        var card = ev.target && ev.target.closest ? ev.target.closest('.case-card') : null;
        if (!card) return;
        var idx = +card.getAttribute('data-i') || 0;
        if (idx !== taskIdx && casesOpen) {
          taskIdx = idx; renderCaseBoard();
          var nc = elCaseList.querySelector('.case-card[data-i="' + idx + '"]'); if (nc) nc.focus();
        }
      });
    }
    if (elCaseRefresh) elCaseRefresh.addEventListener('click', refreshTasks);
    if (elCaseBack) elCaseBack.addEventListener('click', closeCases);
    if (elCaseDetail) elCaseDetail.addEventListener('click', function (ev) {
      var t = profile.tasks && profile.tasks[taskIdx]; if (!t) return;
      var lo = ensureLoadoutFor(t.grade);
      var cap = GRADE_CARRY[t.grade] || 4;
      var inv = profile.inv || {};
      var bAuto = ev.target && ev.target.closest ? ev.target.closest('[data-lo-auto]') : null;
      if (bAuto) { runLoadout = defaultLoadoutFor(t.grade); runLoadoutGrade = t.grade; A.play('ui_tick'); renderCaseDetail(); return; }
      var bClr = ev.target && ev.target.closest ? ev.target.closest('[data-lo-clear]') : null;
      if (bClr) { runLoadout = { knife: lo.knife ? 1 : 0 }; runLoadoutGrade = t.grade; A.play('ui_tick'); renderCaseDetail(); return; }
      var bKn = ev.target && ev.target.closest ? ev.target.closest('[data-lo-knife]') : null;
      if (bKn && (inv.knife || 0) > 0) { lo.knife = lo.knife ? 0 : 1; A.play('ui_tick'); renderCaseDetail(); return; }
      var bInc = ev.target && ev.target.closest ? ev.target.closest('[data-lo-inc]') : null;
      if (bInc) {
        var k1 = bInc.getAttribute('data-lo-inc');
        if (k1 && !PERM_ITEMS[k1] && (lo[k1] || 0) < (inv[k1] || 0) && loadoutConsumableCount(lo) < cap) {
          lo[k1] = (lo[k1] || 0) + 1; A.play('ui_tick'); renderCaseDetail();
        }
        return;
      }
      var bDec = ev.target && ev.target.closest ? ev.target.closest('[data-lo-dec]') : null;
      if (bDec) {
        var k2 = bDec.getAttribute('data-lo-dec');
        if (k2 && !PERM_ITEMS[k2] && (lo[k2] || 0) > 0) {
          lo[k2] = (lo[k2] || 0) - 1; A.play('ui_tick'); renderCaseDetail();
        }
        return;
      }
    });
    if (elCaseGo) elCaseGo.addEventListener('click', function () {
      if (elCaseGo.disabled) return;
      var tNow = profile.tasks && profile.tasks[taskIdx];
      if (tNow && profile.pendingRewards && profile.pendingRewards[tNow.id]) {
        var cr0 = claimTaskReward(tNow.id);
        if (cr0) {
          renderCaseBoard();
          showToast('已领取总部酬劳（功勋 +' + cr0.claim.pts + '），已为你换上全新副本！');
        }
        return;
      }
      startTask(taskIdx);
    });
    function handleClaimInEnding() {
      if (!activeEndingClaimId) return;
      var resE = claimTaskReward(activeEndingClaimId);
      if (!resE) return;
      var cBox = document.getElementById('ending-claim-box');
      var nt0 = resE.nextTask;
      var nti = nt0 ? (E.TASK_INFO[nt0.mission] || E.TASK_INFO.seal) : null;
      var ntLabel = nt0 ? (nt0.grade + ' 级 · ' + (nti ? nti.name : '') + '事件 · ' + (nt0.sceneName || '封锁区')) : '全新卷宗';
      var got2 = [];
      for (var ik3 in (resE.claim.items || {})) if (resE.claim.items[ik3] > 0) got2.push(ITEM_NAMES[ik3] + ' ×' + resE.claim.items[ik3]);
      if (cBox) {
        cBox.innerHTML =
          '<div class="rw-claimed">✓ 酬劳已领取入库：功勋 <b>+' + resE.claim.pts + '</b>（累计 ' + profile.pts + '）' + (got2.length ? (' · ' + esc(got2.join('、'))) : '') + '</div>' +
          '<div>已为你更换新副本：<b>' + esc(ntLabel) + '</b></div>' +
          '<div>鬼眼成长：<b>' + eyeStateLabel() + '（' + eyeMaxNow() + '/8）</b>' + (eyeMaxNow() < 8 ? '　·　下一阶【' + eyeNextLabel() + '】需 <b>' + eyeNextCost() + '</b> 功勋' + ((profile.pts || 0) >= eyeNextCost() ? '　<span class="rw-note">够了——可回主页推进</span>' : '') : '　·　八档已到顶') + '</div>' +
          '<div class="ending-acts">' +
            '<button type="button" id="btn-ending-next" class="ending-btn-claim">直接出勤新副本（R / Enter）</button>' +
            '<button type="button" id="btn-ending-cases" class="ending-btn-sub">返回副本卷宗挑选（Esc）</button>' +
          '</div>';
      }
      elEFoot.textContent = '按 R / Enter 直接出勤新副本 · Esc 返回副本卷宗 · 已收录结局 ' + countEndings() + '/' + E.ENDING_ORDER.length;
      showToast('已领取总部酬劳（功勋 +' + resE.claim.pts + '），已更换新副本！');
    }
    if (elEReward) elEReward.addEventListener('click', function (ev) {
      var bClaim = ev.target && ev.target.closest ? ev.target.closest('#btn-claim-ending') : null;
      if (bClaim) { handleClaimInEnding(); return; }
      var bNext = ev.target && ev.target.closest ? ev.target.closest('#btn-ending-next, #btn-ending-retry') : null;
      if (bNext) { startRun(); return; }
      var bCases = ev.target && ev.target.closest ? ev.target.closest('#btn-ending-cases') : null;
      if (bCases) { endingOpen = false; elEnding.classList.add('hidden'); openCases(); return; }
    });
    if (elItemsBack) elItemsBack.addEventListener('click', openMenuFromItems);
    if (elItemsBody) elItemsBody.addEventListener('click', function (ev) {
      var pu = ev.target && ev.target.closest ? ev.target.closest('#btn-post-up') : null;
      if (pu) { tryPromotePostFloor(); return; }
      var bg = ev.target && ev.target.closest ? ev.target.closest('[data-bind-ghost]') : null;
      if (bg) { tryBindGhost(bg.getAttribute('data-bind-ghost')); return; }
      var eg = ev.target && ev.target.closest ? ev.target.closest('[data-equip-ghost]') : null;
      if (eg) { tryEquipSubGhost(eg.getAttribute('data-equip-ghost')); return; }
      var b = ev.target && ev.target.closest ? ev.target.closest('#buy-deadlock') : null;
      if (b) { tryBuyDeadlock(); return; }
      var bi = ev.target && ev.target.closest ? ev.target.closest('[data-buy]') : null;
      if (bi) tryBuyItem(bi.getAttribute('data-buy'));
    });
    if (elProfileBack) elProfileBack.addEventListener('click', openMenuFromProfile);
    for (var sci = 0; sci < elSlots.length; sci++) {
      (function (idx) {
        if (!elSlots[idx]) return;
        elSlots[idx].style.cursor = 'pointer';
        elSlots[idx].addEventListener('click', function () {
          if (!state || state.ended || isPaused()) return;
          // DOM 第 4 格是被动的替死娃娃，引擎的 slot 4 却是鬼镜；用物品 key 对应的显式映射，不能传 idx+1。
          var engineSlot = [1, 2, 3, 0, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13][idx];
          if (engineSlot === 0) { showToast('替死娃娃会自己替你挡一次——不用主动使用。'); return; }
          if (engineSlot === 13) { useItemSlot(13, true); return; }
          if (itemSel !== engineSlot) selectItemSlot(engineSlot, false);
          else useItemSlot(engineSlot, true);
        });
      })(sci);
    }
    elTasks.addEventListener('click', function () { closeSidePanels(); openMenu(); });
    elSelect.addEventListener('click', function (ev) {
      var row = ev.target && ev.target.closest ? ev.target.closest('.diff-row') : null;
      if (!row) return;
      chooseDiff(+row.getAttribute('data-i'));
    });
  }

  // ---------- 手电：鬼靠近就闪 / 失灵 + 过热衰减 / 关灯回缓 / 拍手电应急 + 暗适应 ----------
  function computeFlash(dt) {
    if (!state) return;
    if (flashClickT > 0) flashClickT = Math.max(0, flashClickT - dt);
    if (flashSlapT > 0) flashSlapT = Math.max(0, flashSlapT - dt);
    if (flashBoostT > 0) flashBoostT = Math.max(0, flashBoostT - dt);
    if (flashSlapCd > 0) flashSlapCd = Math.max(0, flashSlapCd - dt);
    if (glassStepCd > 0) glassStepCd = Math.max(0, glassStepCd - dt);
    // 过热与关灯冷却回缓（不逼玩家捡电池，但鼓励适时开关）
    if (flashOn && flashState !== 'dead') flashHeat = Math.min(1, flashHeat + dt / 46);
    else flashHeat = Math.max(0, flashHeat - dt / 8.5);
    // 关灯暗适应：熄灯 2.5s 后瞳孔放开，冷月夜视微光逐渐显现
    var canDarkAdapt = !flashOn && !(state.env && state.env.daylight) && state.eyeLevel === 0 && !state.disorient;
    if (canDarkAdapt) darkAdapt = Math.min(1, darkAdapt + dt / 2.6);
    else darkAdapt = Math.max(0, darkAdapt - dt * 2.4);

    if (flashBoostT > 0) {
      flashPow = 0.92 + 0.08 * Math.sin(time * 28);
      flashState = 'ok';
      return;
    }
    var g = state.ghost;
    var d = Math.sqrt((g.x - player.x) * (g.x - player.x) + (g.y - player.y) * (g.y - player.y));
    var calm = (g.mode === 'pinned' || g.mode === 'trapped' || g.mode === 'vanish');
    if (calm || d > 260) {
      flashPow = 1; flashState = 'ok'; flashWarned = 0;
      return;
    }
    flashFlickT -= dt;
    if (g.mode === 'attack' || d < 150) {
      if (flashFlickT <= 0) {
        flashFlickT = 0.1 + Math.random() * 0.5;
        flashPow = Math.random() < 0.18 ? 0.5 : 0.03;
      }
      flashState = 'dead';
      if (flashWarned < 2) {
        flashWarned = 2;
        showToast('手电闪了两下，灭了——它就在附近（按 F 拍手电可硬亮片刻）。');
        A.play('click');
      }
    } else {
      if (flashFlickT <= 0) {
        flashFlickT = 0.07 + Math.random() * 0.22;
        flashPow = 0.25 + Math.random() * 0.6;
      }
      flashState = 'flicker';
      if (flashWarned < 1) {
        flashWarned = 1;
        showToast('手电开始闪了——有东西在靠近（按 F 可关灯藏匿或拍亮应急）。');
      }
    }
  }

  // 六~八层「静止鬼域」生效时播放低沉怀表报时（A/S 级倒计时临近破域时加速）
  function updateClockAudio() {
    var active = !!(state && !state.ended && state.eyeLevel >= 6 && !(state.flags && state.flags.staticBroke));
    if (active) {
      var highD = state.diff === 'A' || state.diff === 'S';
      var limR = E.staticResistLimit ? E.staticResistLimit(state) : (E.STATIC_RESIST_T || 5.5);
      var tickN = highD ? Math.ceil(Math.max(0.01, limR - (state.staticT || 0))) : Math.floor(time);
      if (!clockWasCtrl) { A.play('clock_start'); clockLastTick = null; }
      if (clockLastTick !== tickN) {
        if (highD && tickN <= 1) A.play('clock_tick_final');
        else A.play(tickN % 2 === 0 ? 'clock_tock' : 'clock_tick');
        clockLastTick = tickN;
      }
      clockWasCtrl = true;
    } else if (clockWasCtrl) {
      clockWasCtrl = false; clockLastTick = null;
      // 是重启/重开打断了静止就不再敲“恢复”音；重启有自己的倒拨擒纵声。
      if (!rewindFx && state && !state.ended) A.play('clock_end');
    }
  }

  // ---------- 更新 ----------
  function update(dt) {
    if (fpLocked && needsCursorUi() && document.exitPointerLock) { try { document.exitPointerLock(); } catch (err) {} }
    time += dt;
    if (rewindFx) {
      rewindFx.t += dt;
      if (rewindFx.t >= rewindFx.dur) { rewindFx = null; elHud.classList.remove('fx-cinema'); }
    }
    updateClockAudio();
    if (state && (state.hitSeq || 0) !== seenHitSeq) {
      seenHitSeq = state.hitSeq || 0;
      var hh = state.lastHit;
      if (hh) {
        hitFx = { kind: hh.kind, t: 0, dur: hh.kind === 'guihua' ? 1.15 : 0.95, dx: hh.dx || 0, dy: hh.dy || 0, seq: hh.seq || 0, line: (GA.HIT_LINE && GA.HIT_LINE[hh.kind]) || '' };
      }
    }
    if (hitFx) { hitFx.t += dt; if (hitFx.t >= hitFx.dur) hitFx = null; }
    // 副本里“第二只鬼·死机融合”顶开的一档：立刻写进档案，哪怕之后重开本局也不丢
    if (state && state.eyeMax && state.eyeMax > eyeMaxNow()) {
      profile.eyeMax = Math.min(8, state.eyeMax); profile.eyeVersion = 2; profile.deadlock = profile.eyeMax >= 4;
      saveProfile();
    }
    // 按住 Q：过 0.22 秒就开始叠第一只；之后引擎按 eyeHoldT 一只一只往上叠（eye_up → 弹出 + 飘字）；松手锁在当下重数。
    if (qDown && state && !state.ended && !isPaused()) {
      qHoldT += dt;
      if (!qStacking && qHoldT >= EYE_TAP_T) { qStacking = true; E.eyeStackStart(state, ui); }
    } else if (qDown && (isPaused() || !state || state.ended)) { qDown = false; qHoldT = 0; qStacking = false; }
    if (tabDown && state && !state.ended && !isPaused()) {
      tabHoldT += dt;
      if (!tabWheel && tabHoldT >= 0.2) { tabWheel = true; openWheel(); }
    } else if (tabDown && (isPaused() || !state || state.ended)) { tabDown = false; tabHoldT = 0; tabWheel = false; }
    for (var epi = 1; epi <= 8; epi++) if (eyePopT[epi] > 0) eyePopT[epi] = Math.max(0, eyePopT[epi] - dt);
    for (var sfi0 = stackFx.length - 1; sfi0 >= 0; sfi0--) { stackFx[sfi0].t += dt; if (stackFx[sfi0].t > 1.0) stackFx.splice(sfi0, 1); }
    if (itemSelManualT > 0) itemSelManualT = Math.max(0, itemSelManualT - dt);
    else if (state && !state.ended && itemCountOf(itemSel) <= 0) {
      var autoSel = bestItemSlot();
      if (autoSel && itemCountOf(autoSel) > 0) itemSel = autoSel;
    }
    if (shakeT > 0) shakeT = Math.max(0, shakeT - dt);
    if (camPushT > 0) camPushT = Math.max(0, camPushT - dt * 2.2);
    for (var i = flashes.length - 1; i >= 0; i--) {
      flashes[i].t -= dt;
      if (flashes[i].t <= 0) flashes.splice(i, 1);
    }
    // 小效果：淡入、光里的浮尘、脚印、血迹
    if (fadeT > 0) fadeT = Math.max(0, fadeT - dt * 0.9);
    for (var mi = 0; mi < motes.length; mi++) {
      var mo = motes[mi];
      mo.x += mo.vx * dt; mo.y += mo.vy * dt; mo.ph += dt * 2;
      if (mo.y < -6) { mo.y = VH + 6; mo.x = Math.random() * VW; }
      if (mo.x < -6) mo.x = VW + 6;
      if (mo.x > VW + 6) mo.x = -6;
    }
    for (var pi = prints.length - 1; pi >= 0; pi--) { prints[pi].t += dt; if (prints[pi].t > 6) prints.splice(pi, 1); }
    for (var bi3 = 0; bi3 < bloods.length; bi3++) bloods[bi3].t += dt;
    if (isPaused()) return;
    if (debugFreeze) return;

    ctxObj.player = player;
    ctxObj.doors = ents.filter(function (e0) { return e0 && e0.kind === 'door'; });
    // 门：走到门口自动推开（已反锁的门不会自动开，须按 E / X 解锁）
    for (var di5 = 0; di5 < ents.length; di5++) {
      var de5 = ents[di5];
      if (de5.kind !== 'door' || de5.open || de5.locked) continue;
      if (distToRect(player.x, player.y, de5) <= 44) setDoor(de5, true);
    }
    // 目击弹幕：看见有人被带走 → 飘一句
    if (ctxObj.npcs) {
      for (var ni9 = 0; ni9 < ctxObj.npcs.length; ni9++) {
        var np9 = ctxObj.npcs[ni9];
        if (np9.dead && !np9._seen) {
          np9._seen = true;
          if (Math.hypot(np9.x - player.x, np9.y - player.y) < 640) flyTexts.push({ x: np9.x, y: np9.y - 26, text: ((np9.name || '有人').split(' · ')[0]) + ' 被带走了', t: 0 });
        }
      }
    }
    for (var fi5 = flyTexts.length - 1; fi5 >= 0; fi5--) { flyTexts[fi5].t += dt; if (flyTexts[fi5].t > 2.4) flyTexts.splice(fi5, 1); }

    // 朝向：第一人称 3D 下只由锁定鼠标的 movementX 转动镜头，绝不再用旧 2D 俯视屏幕坐标覆写 fpYaw（避免关弹层或未锁鼠标时镜头瞬间反转 180° 导致 WASD 方向相反）
    if (!FP_ON && !fpLocked && mouse.active) {
      var wx = cam.x + mouse.x, wy = cam.y + mouse.y;
      fpYaw = Math.atan2(wy - player.y, wx - player.x);
    }
    state.aim = fpYaw;

    // 环境底噪：白天 / 夜里 / 里世界 三档
    if (A.setAmbience) A.setAmbience(state.disorient ? 'other' : (state.env && state.env.daylight ? 'day' : 'night'));
    if (A.setWeather && state.env) {
      var wm = state.env.mut || 'normal';
      if (weatherSet !== wm) { weatherSet = wm; A.setWeather(wm); }
    }
    // 鬼眼由按住 Q 一层层叠上去（eyeHeld + eyeHoldT）；松手由 eyeStackStop 锁住当前重数。
    computeFlash(dt);

    // 移动（若正躲在躲藏柜中，按方向键即推门出来）
    var dx = 0, dy = 0;
    if (held.has('w') || held.has('arrowup')) dy -= 1;
    if (held.has('s') || held.has('arrowdown')) dy += 1;
    if (held.has('a') || held.has('arrowleft')) dx -= 1;
    if (held.has('d') || held.has('arrowright')) dx += 1;
    moving = (dx !== 0 || dy !== 0);
    if (moving && state && state.hiding && E.exitHide) E.exitHide(state, ui, '你推开柜门走了出来。');
    // 鬼域 = 进了它的“里世界”：还能走，但脚下发沉（慢一半多）、手电不亮、四周暗红一片。
    // 睁鬼眼 / 点鬼烛 才恢复本来速度；把鬼制住/燎退 才会从里世界跌回现实
    var warped = otherWorld();
    var emb = (E.eyeMoveBonus && state) ? E.eyeMoveBonus(state.eyeLevel) : { speedMul: 1, staDrainMul: 1, staRegenMul: 1 };
    if (state && E.hasOwnedGhost && E.hasOwnedGhost(state, 'shadow')) emb = { speedMul: emb.speedMul * 1.15, staDrainMul: emb.staDrainMul, staRegenMul: emb.staRegenMul };
    if (staExhaustT > 0) staExhaustT = Math.max(0, staExhaustT - dt);
    var sprinting = moving && !warped && held.has('shift') && stamina > 0.5 && staExhaustT <= 0;
    if (sprinting && crouching) crouching = false;
    crouchK += ((crouching ? 1 : 0) - crouchK) * Math.min(1, dt * 10);
    if (sprinting) {
      stamina = Math.max(0, stamina - 28 * emb.staDrainMul * dt);
      staRegenDelay = 0.65;
      if (stamina <= 0) {
        staExhaustT = 1.8;
        showToast('体力耗尽，喘息恢复中……');
      }
    } else {
      if (staRegenDelay > 0) staRegenDelay = Math.max(0, staRegenDelay - dt);
      else stamina = Math.min(100, stamina + (moving ? 13 : 21) * emb.staRegenMul * dt);
    }
    if (moving) {
      var len = Math.sqrt(dx * dx + dy * dy);
      dx /= len; dy /= len;
      if (FP_ON) {
        // 第一人称：W 朝镜头方向走、S 退、A/D 左右平移
        var ffx = Math.cos(fpYaw), ffy = Math.sin(fpYaw);
        var rrx = -ffy, rry = ffx;
        var fwd = -dy, str = dx;
        dx = ffx * fwd + rrx * str; dy = ffy * fwd + rry * str;
      }
      var sp = warped ? 17 : Math.round((sprinting ? 268 : (crouching ? 98 : 168)) * emb.speedMul);   // 开启鬼眼同步提速并大幅节省奔跑体力；蹲伏压慢减噪不留干脚印
      var nx = player.x + dx * sp * dt;
      if (!blockedC(nx, player.y, 7)) player.x = nx;
      var ny = player.y + dy * sp * dt;
      if (!blockedC(player.x, ny, 7)) player.y = ny;
      // 踩过积水洼或雨夜露天行走：鞋底沾水 8 秒，即使蹲伏也会留下更持久的湿脚印（柴刀鬼极易触发）
      var onWet = false;
      if (state.env && state.env.mut === 'rain' && world.outdoorMap && world.outdoorMap[Math.floor(player.y / T)] && world.outdoorMap[Math.floor(player.y / T)][Math.floor(player.x / T)]) onWet = true;
      if (!onWet) {
        for (var wi0 = 0; wi0 < ents.length; wi0++) {
          var we0 = ents[wi0];
          if (we0 && we0.kind === 'decor' && we0.deco === 'puddle' && Math.hypot(we0.x - player.x, we0.y - player.y) < 28) { onWet = true; break; }
        }
      }
      if (onWet) {
        var wasDry = !(state.wetFeetT > 0.2);
        state.wetFeetT = 8.0;
        if (wasDry) {
          if (A && A.play) A.play('step_wet');
          if (state.ghostKind === 'chaidao') showToast('踩过积水打湿鞋底——接下来几秒哪怕蹲伏也会留下长久湿脚印！');
        }
      }
      // 踩过地面碎玻璃：站立走过会咔嚓作响惊动附近厉鬼；按 C 蹲伏慢步则可无声通过！
      if (!crouching && glassStepCd <= 0) {
        for (var gi0 = 0; gi0 < ents.length; gi0++) {
          var ge0 = ents[gi0];
          if (ge0 && ge0.kind === 'decor' && ge0.deco === 'glass' && Math.hypot(ge0.x - player.x, ge0.y - player.y) < 26) {
            glassStepCd = 2.8;
            if (A && A.play) A.play('glass_step');
            if (state.ghost && state.ghost.mode !== 'pinned' && state.ghost.mode !== 'trapped' && state.ghost.mode !== 'vanish') {
              state.decoyX = player.x; state.decoyY = player.y; state.decoyT = Math.max(state.decoyT || 0, 3.2);
            }
            showToast('咔嚓！踩响了地上的碎玻璃，脆响惊动了附近的厉鬼（按 C 蹲伏可无声绕过）！');
            break;
          }
        }
      }
      stepAcc += sp * dt;
      if (stepAcc > (crouching ? 46 : 32)) {
        stepAcc = 0; if (A.step) { var thStep = (world.themeMap ? (world.themeMap[Math.floor(player.y / T)] || [])[Math.floor(player.x / T)] : '') || ''; A.step(state.wetFeetT > 0.2 ? 'wet' : (crouching ? 'carpet' : (thStep === 'shelf' || thStep === 'fitting' ? 'carpet' : thStep === 'jewel' || thStep === 'hall' ? 'tile' : thStep === 'electronics' ? 'wood' : 'conc'))); } else A.play('step');
        // 留下一串很快会淡掉的脚印（蹲伏且干鞋时不留）
        if (!crouching || state.wetFeetT > 0) {
          prints.push({ x: player.x + (Math.random() * 4 - 2), y: player.y + 8 + (Math.random() * 4 - 2), t: 0 });
          if (prints.length > 80) prints.shift();
        }
      }
    }
    // 跳跃（空格）：只影响镜头高度，不改变碰撞
    if (jumpZ > 0 || jumpV > 0) {
      jumpV -= 9.0 * dt; jumpZ += jumpV * dt;
      if (jumpZ <= 0) { jumpZ = 0; jumpV = 0; if (A && A.play) A.play('land'); }
    }
    player.x = clamp(player.x, 8, worldPxW - 8);
    player.y = clamp(player.y, 8, worldPxH - 8);
    cam.x = clamp(player.x - VW / 2, 0, worldPxW - VW);
    cam.y = clamp(player.y - VH / 2, 0, worldPxH - VH);

    // 引擎
    ctxObj.moving = moving;
    ctxObj.sprinting = sprinting;
    ctxObj.crouching = crouching;
    ctxObj.flashOn = !!(flashOn && flashPow > 0.05 && flashState !== 'dead');
    ctxObj.acted = acted;
    acted = false;
    E.tick(state, dt, ctxObj, ui);
    ctxObj.acted = false;
    if (state.ended) return;
    E.tearTick(state, dt, ctxObj, ui, eHeld);
    if (state.ended) return;

    // 音频紧张度 & 心跳
    var f = E.facing(state, ctxObj);
    var gm = state.ghost.mode;
    var tension = 0.22 + state.escal * 0.14 + (state.eyeLevel > 0 ? 0.16 + 0.07 * state.eyeLevel : 0);
    if (gm === 'attack' || gm === 'hunt') tension += 0.55;
    else if (gm === 'stalk') tension += (f.d < 320 ? 0.5 : 0.25);
    if (E.candleActive(state)) tension *= 0.65;
    // 刚点燃 / 刚熄灭的检测
    if (state.candleOn && !candleWas) igniteT = time;
    if (!state.candleOn) igniteT = igniteT;
    candleWas = state.candleOn;
    // 自适应配乐：场景 BGM + 鬼主题 + 追杀/袭击层 + 红鬼烛层；audio.js 内部按变化交叉淡入淡出
    if (A.setMusic) {
      // 袭击前保持 map+鬼主题（不提前切战斗层）；命中才切 attack；刚挨过打（4.5 秒内）且它还在追时才是 hunt。
      var recentHit = state.lastHit && (state.t - state.lastHit.t) >= 0 && (state.t - state.lastHit.t) < 4.5;
      var musMode = hitFx ? 'attack' : ((recentHit && (gm === 'hunt' || gm === 'attack')) ? 'hunt' : 'explore');
      A.setMusic({
        mode: musMode, scene: state.scene || 'mall', ghost: state.ghostKind || null,
        candle: E.candleActive(state), day: !!(state.env && state.env.daylight),
        near: clamp(1 - f.d / 440, 0, 1)
      });
    }
    A.setTension(tension);
    if (gm !== 'pinned' && gm !== 'vanish' && (gm === 'attack' || gm === 'hunt' || (gm === 'stalk' && f.d < 240))) {
      hbAcc += dt;
      if (hbAcc > (gm === 'attack' || gm === 'hunt' ? 0.48 : 0.78)) { hbAcc = 0; A.play('heartbeat'); }
    }
    // 它套着假人走路的声音（3D 空间定位，清晰听出假人在哪一侧挪动）
    if (gm === 'stalk' && f.d < 460) {
      mcAcc += dt;
      if (mcAcc > 0.54) {
        mcAcc = 0;
        if (A.play3D && state.ghost) A.play3D('mcreak', state.ghost.x, state.ghost.y, 0.95);
        else A.play('mcreak');
      }
    } else {
      mcAcc = 0;
    }
    // 环境随机声景：按当前副本类型适配专属 3D 远景异响（医院心电监护 / 地铁幽灵铁轨 / 学校铜铃 / 鬼街戏箫 / 酒店电梯 / 村落夜风打更）
    if (gm !== 'hunt' && gm !== 'attack' && !E.candleActive(state)) {
      ambT -= dt;
      if (ambT <= 0) {
        var scAmb = state.scene || 'mall';
        var scenePools = {
          hospital:  ['amb_monitor', 'amb_monitor', 'amb_buzz', 'amb_drip'],
          school:    ['amb_bell', 'amb_bell', 'amb_creak', 'amb_nightwind'],
          qizhong:   ['amb_bell', 'amb_creak', 'amb_nightwind', 'amb_pipe'],
          subway:    ['amb_rail', 'amb_rail', 'amb_pipe', 'amb_drip', 'amb_radio'],
          funeral:   ['amb_opera', 'amb_opera', 'amb_creak', 'amb_nightwind'],
          gujie:     ['amb_opera', 'amb_nightwind', 'amb_drip', 'amb_creak'],
          huanggang: ['amb_nightwind', 'amb_nightwind', 'amb_creak', 'amb_opera'],
          hotel:     ['amb_elevator', 'amb_elevator', 'amb_creak', 'amb_radio'],
          mall:      ['amb_elevator', 'amb_buzz', 'amb_pipe', 'amb_drip'],
          mill:      ['amb_pipe', 'amb_pipe', 'amb_creak', 'amb_drip'],
          community: ['amb_pipe', 'amb_radio', 'amb_creak', 'amb_nightwind']
        };
        var apool = (scenePools[scAmb] || ['amb_pipe', 'amb_drip', 'amb_creak']).slice();
        if (wm === 'power') apool.push('amb_buzz', 'amb_creak');
        else if (wm === 'rain') apool.push('amb_drip', 'amb_drip');
        else if (wm === 'fog') apool.push('amb_nightwind', 'amb_creak');
        else if (wm === 'help') apool.push('amb_radio', 'amb_radio');
        if (state.env.daylight) apool.push('amb_buzz');
        var anm = apool[Math.floor(Math.random() * apool.length)];
        if (A.play3D && player) {
          var aAng = Math.random() * Math.PI * 2;
          var aDist = 150 + Math.random() * 260;
          A.play3D(anm, player.x + Math.cos(aAng) * aDist, player.y + Math.sin(aAng) * aDist, 0.95);
        } else {
          A.play(anm);
        }
        ambT = 7.2 + Math.random() * 8.8;
      }
    } else {
      ambT = Math.max(ambT, 4.5);
    }

    updatePrompt();
    updateHud();
  }

  // ---------- 绘制工具 ----------
  function fillR(x, y, w, h, c) {
    ctx.fillStyle = c;
    ctx.fillRect(Math.round(x), Math.round(y), w, h);
  }

  // ---------- 地面与墙 ----------
  // 每家店的地板 / 招牌颜色（按房间主题）
  var THEME_ACCENT = {
    shelf: '#b8743e', jewel: '#d4b45c', warehouse: '#8a8f92', security: '#5b86a8',
    fitting: '#b06a86', electronics: '#5aa6a0', hall: '#c9a25b',
    loom: '#8a7f66', office: '#6e8a6a', power: '#b08a3e', locker: '#7c8a94'
  };
  function drawTiles(camX, camY) {
    var x0 = Math.max(0, Math.floor(camX / T) - 1);
    var x1 = Math.min(W.W - 1, Math.floor((camX + VW) / T) + 1);
    var y0 = Math.max(0, Math.floor(camY / T) - 1);
    var y1 = Math.min(W.H - 1, Math.floor((camY + VH) / T) + 1);
    var tm = world.themeMap;
    for (var ty = y0; ty <= y1; ty++) {
      for (var tx = x0; tx <= x1; tx++) {
        var v = grid[ty][tx];
        var px = tx * T, py = ty * T;
        if (v !== 1) {
          // 墙：深灰混凝土 + 接缝 + 斑驳；如果下面就是地板，画墙脚/踢脚线
          ctx.fillStyle = '#14181c';
          ctx.fillRect(px, py, T, T);
          ctx.fillStyle = 'rgba(255,255,255,0.03)';
          ctx.fillRect(px, py, T, 2);
          ctx.fillStyle = 'rgba(255,255,255,0.022)';
          ctx.fillRect(px, py + ((tx + ty) % 2 ? 9 : 18), T, 1);
          ctx.fillStyle = 'rgba(0,0,0,0.24)';
          ctx.fillRect(px + ((tx * 7 + ty * 13) % T), py, 1, T);
          var hW = ((tx * 2654435761) ^ (ty * 40503)) >>> 0;
          if ((hW & 15) === 3) { ctx.fillStyle = 'rgba(0,0,0,0.22)'; ctx.fillRect(px + (hW % 20) + 4, py + ((hW >> 4) % 18) + 4, 8, 5); }
          // 每隔几格一根立管 / 消防栓箱
          if ((tx % 6 === 0 && ty % 2 === 0)) { ctx.fillStyle = '#232a30'; ctx.fillRect(px + 12, py, 5, T); ctx.fillStyle = 'rgba(255,255,255,0.05)'; ctx.fillRect(px + 13, py, 1, T); }
          var below = ty + 1 < W.H ? grid[ty + 1][tx] : 0;
          if (below === 1) {
            ctx.fillStyle = 'rgba(0,0,0,0.5)';
            ctx.fillRect(px, py + T - 13, T, 3);
            ctx.fillStyle = '#222930';
            ctx.fillRect(px, py + T - 10, T, 10);
            ctx.fillStyle = '#39434c';
            ctx.fillRect(px, py + T - 10, T, 2);
            ctx.fillStyle = '#1a2026';
            ctx.fillRect(px, py + T - 2, T, 2);
            // 踢脚线的接缝
            ctx.fillStyle = 'rgba(0,0,0,0.3)';
            ctx.fillRect(px, py + T - 8, 1, 8);
          }
        } else {
          var th = tm ? tm[ty][tx] : '';
          // 地板：按主题分——大理石 / 地毯 / 木地板 / 水泥 / 小方砖
          if (th === 'jewel' || th === 'hall') {
            var chk = (((tx >> 1) + (ty >> 1)) & 1) === 0;
            ctx.fillStyle = chk ? '#3d4249' : '#343940';
            ctx.fillRect(px, py, T, T);
            // 大理石纹
            var hM = ((tx * 374761393) ^ (ty * 668265263)) >>> 0;
            if ((hM & 7) === 1) {
              ctx.strokeStyle = 'rgba(200,205,210,0.07)'; ctx.lineWidth = 1;
              ctx.beginPath(); ctx.moveTo(px + (hM % 20) + 4, py + 2); ctx.lineTo(px + ((hM >> 5) % 20) + 8, py + T - 2); ctx.stroke();
            }
            ctx.fillStyle = 'rgba(0,0,0,0.16)';
            ctx.fillRect(px, py, T, 1); ctx.fillRect(px, py, 1, T);
            if (((tx + ty) & 3) === 0) { ctx.fillStyle = 'rgba(255,255,255,0.035)'; ctx.fillRect(px + 4, py + 4, 2, 2); }
          } else if (th === 'shelf' || th === 'fitting') {
            ctx.fillStyle = '#3d2f31';
            ctx.fillRect(px, py, T, T);
            // 地毯：细密斜纹 + 菱形
            ctx.strokeStyle = 'rgba(0,0,0,0.18)'; ctx.lineWidth = 1;
            for (var dgi = 0; dgi < 2; dgi++) {
              ctx.beginPath(); ctx.moveTo(px + dgi * 16, py); ctx.lineTo(px + dgi * 16 + 16, py + 16); ctx.stroke();
              ctx.beginPath(); ctx.moveTo(px + dgi * 16 + 16, py); ctx.lineTo(px + dgi * 16, py + 16); ctx.stroke();
            }
            ctx.fillStyle = 'rgba(160,120,110,0.05)'; ctx.fillRect(px + 2, py + 2, T - 4, 1);
            ctx.fillStyle = 'rgba(0,0,0,0.25)'; ctx.fillRect(px, py, T, 1);
          } else if (th === 'electronics') {
            ctx.fillStyle = '#42372a';
            ctx.fillRect(px, py, T, T);
            // 木地板：横向板条
            ctx.fillStyle = 'rgba(0,0,0,0.3)';
            ctx.fillRect(px, py + 10, T, 1); ctx.fillRect(px, py + 22, T, 1);
            var hP = ((tx * 97 + ty * 131) >>> 0) % 4;
            ctx.fillStyle = 'rgba(0,0,0,0.28)'; ctx.fillRect(px + 8 + hP * 6, py, 1, 10); ctx.fillRect(px + 22 - hP * 4, py + 11, 1, 11); ctx.fillRect(px + 6 + hP * 5, py + 23, 1, 9);
            ctx.fillStyle = 'rgba(255,220,170,0.03)'; ctx.fillRect(px, py, T, 1);
          } else if (th === 'warehouse' || th === 'security') {
            ctx.fillStyle = '#465055';
            ctx.fillRect(px, py, T, T);
            var hC = ((tx * 73856093) ^ (ty * 19349663)) >>> 0;
            // 老仓库的水泥地：粗骨料点 + 拖车轮胎留下的深色弧痕
            ctx.fillStyle = 'rgba(255,255,255,0.035)'; ctx.fillRect(px + (hC % 21) + 3, py + ((hC >> 4) % 21) + 3, 2, 2);
            if ((hC & 15) === 2) { ctx.fillStyle = 'rgba(0,0,0,0.22)'; ctx.fillRect(px + (hC % 18) + 4, py + ((hC >> 4) % 20) + 4, 6, 4); }
            if ((hC & 31) === 5) {
              ctx.strokeStyle = 'rgba(0,0,0,0.34)'; ctx.lineWidth = 1;
              ctx.beginPath(); ctx.moveTo(px + 4, py + 6); ctx.lineTo(px + 13, py + 15); ctx.lineTo(px + 15, py + 26); ctx.stroke();
            }
            ctx.fillStyle = 'rgba(0,0,0,0.19)'; ctx.fillRect(px, py, T, 1); ctx.fillRect(px, py, 1, T);
            ctx.fillStyle = 'rgba(255,255,255,0.035)'; ctx.fillRect(px, py + 1, T, 1);
          } else if (th === 'power') {
            // 配电房：深色防滑钢板 + 铆钉 + 绝缘胶垫的方格
            ctx.fillStyle = '#353e42';
            ctx.fillRect(px, py, T, T);
            ctx.fillStyle = ((tx + ty) & 1) ? '#323b3f' : '#394348';
            ctx.fillRect(px + 1, py + 1, T - 2, T - 2);
            ctx.strokeStyle = 'rgba(0,0,0,0.3)'; ctx.lineWidth = 1;
            ctx.strokeRect(px + 0.5, py + 0.5, T - 1, T - 1);
            ctx.fillStyle = 'rgba(184,199,196,0.22)';
            ctx.fillRect(px + 3, py + 3, 1.5, 1.5); ctx.fillRect(px + T - 5, py + 3, 1.5, 1.5);
            ctx.fillRect(px + 3, py + T - 5, 1.5, 1.5); ctx.fillRect(px + T - 5, py + T - 5, 1.5, 1.5);
            ctx.fillStyle = 'rgba(255,255,255,0.035)'; ctx.fillRect(px + 2, py + 2, T - 4, 1);
          } else if (th === 'loom') {
            // 织布车间：被机油与鞋底磨亮的旧木地板 + 细纤维飞絮
            ctx.fillStyle = '#544739';
            ctx.fillRect(px, py, T, T);
            var hL = ((tx * 2654435761) ^ (ty * 40503)) >>> 0;
            ctx.fillStyle = 'rgba(20,15,11,0.34)'; ctx.fillRect(px, py + 7, T, 1); ctx.fillRect(px, py + 15, T, 1); ctx.fillRect(px, py + 23, T, 1);
            ctx.fillStyle = 'rgba(255,225,176,0.055)'; ctx.fillRect(px, py + 8, T, 1); ctx.fillRect(px, py + 24, T, 1);
            ctx.fillStyle = 'rgba(18,14,11,0.32)';
            ctx.fillRect(px + (hL % 25) + 3, py, 1, 7); ctx.fillRect(px + ((hL >> 5) % 25) + 3, py + 8, 1, 7); ctx.fillRect(px + ((hL >> 9) % 25) + 3, py + 16, 1, 7);
            ctx.fillStyle = 'rgba(223,203,162,0.05)'; ctx.fillRect(px + (hL % 20) + 4, py + 3, 7, 1);
            if ((hL & 7) === 3) { ctx.fillStyle = 'rgba(238,229,206,0.14)'; ctx.fillRect(px + ((hL >> 7) % 24) + 4, py + ((hL >> 12) % 26) + 3, 1, 1); }
          } else if (th === 'office') {
            // 办公室：铺了几十年的米灰拼花地胶
            ctx.fillStyle = ((tx + ty) & 1) ? '#4d4b43' : '#45473f';
            ctx.fillRect(px, py, T, T);
            ctx.strokeStyle = 'rgba(0,0,0,0.2)'; ctx.lineWidth = 1;
            ctx.strokeRect(px + 0.5, py + 0.5, T - 1, T - 1);
            ctx.fillStyle = 'rgba(240,220,170,0.055)'; ctx.fillRect(px + ((tx * 11 + ty * 7) % 20) + 4, py + ((tx * 5 + ty * 13) % 20) + 4, 2, 1);
          } else if (th === 'locker') {
            // 更衣室：冷青色小方砖 + 一点水痕反光
            ctx.fillStyle = ((tx + ty) & 1) ? '#44545a' : '#3d4c53';
            ctx.fillRect(px, py, T, T);
            ctx.strokeStyle = 'rgba(190,215,214,0.075)'; ctx.lineWidth = 1;
            ctx.strokeRect(px + 0.5, py + 0.5, T - 1, T - 1);
            ctx.fillStyle = 'rgba(255,255,255,0.035)'; ctx.fillRect(px + 4, py + 4, 6, 1);
            if (((tx * 17 + ty * 29) & 15) === 3) { ctx.fillStyle = 'rgba(150,205,205,0.08)'; ctx.beginPath(); ctx.ellipse(px + 17, py + 18, 8, 3, 0.3, 0, Math.PI * 2); ctx.fill(); }
          } else if (th === 'jewel') {
            ctx.fillStyle = '#3d4249';
            ctx.fillRect(px, py, T, T);
            ctx.strokeStyle = 'rgba(0,0,0,0.2)'; ctx.lineWidth = 1;
            ctx.strokeRect(px + 0.5, py + 0.5, T - 1, T - 1);
            ctx.fillStyle = 'rgba(255,255,255,0.03)'; ctx.fillRect(px + 3, py + 3, T - 6, 1);
          } else if (!th) {
            // 走廊 / 公共区域：老厂水磨石 + 黄铜分隔条，给动线一点方向感
            ctx.fillStyle = '#344244';
            ctx.fillRect(px, py, T, T);
            ctx.fillStyle = 'rgba(8,16,18,0.25)'; ctx.fillRect(px, py, T, 1); ctx.fillRect(px, py, 1, T);
            ctx.fillStyle = 'rgba(190,210,190,0.045)'; ctx.fillRect(px, py + 1, T, 1);
            var hC2 = ((tx * 40503) ^ (ty * 2654435761)) >>> 0;
            if ((hC2 & 7) === 3) { ctx.fillStyle = 'rgba(235,225,190,0.10)'; ctx.fillRect(px + (hC2 % 23) + 4, py + ((hC2 >> 4) % 23) + 4, 2, 1); }
            if ((hC2 & 31) === 7) { ctx.fillStyle = 'rgba(190,205,185,0.07)'; ctx.fillRect(px + ((hC2 >> 5) % 24) + 3, py + ((hC2 >> 9) % 24) + 3, 3, 2); }
            if ((hC2 & 31) === 11) { ctx.fillStyle = 'rgba(0,0,0,0.2)'; ctx.fillRect(px + ((hC2 >> 5) % 24) + 3, py + ((hC2 >> 9) % 24) + 3, 4, 2); }
          } else {
            ctx.fillStyle = '#272c31';
            ctx.fillRect(px, py, T, T);
            ctx.strokeStyle = 'rgba(0,0,0,0.17)';
            ctx.lineWidth = 1;
            ctx.strokeRect(px + 0.5, py + 0.5, T - 1, T - 1);
            var h = ((tx * 73856093) ^ (ty * 19349663)) >>> 0;
            if ((h & 7) === 0) { ctx.fillStyle = 'rgba(255,255,255,0.035)'; ctx.fillRect(px + (h % 24) + 4, py + ((h >> 3) % 24) + 4, 2, 2); }
          }
          // 墙根投影：地板上沿被墙挡住的那一条暗影
          var up = ty > 0 ? grid[ty - 1][tx] : 0;
          if (up !== 1) { ctx.fillStyle = 'rgba(0,0,0,0.28)'; ctx.fillRect(px, py, T, 5); }
          var lf = tx > 0 ? grid[ty][tx - 1] : 0;
          if (lf !== 1) { ctx.fillStyle = 'rgba(0,0,0,0.14)'; ctx.fillRect(px, py, 3, T); }
        }
      }
    }
    drawArchitecture(camX, camY);
  }

  // 门框 + 店面招牌（商场味道：每间铺子上方一块招牌 + 玻璃门面；门洞画个门框）
  function drawArchitecture(camX, camY) {
    if (!world.rooms) return;
    ctx.save();
    // 门框
    if (world.doors) {
      for (var di = 0; di < world.doors.length; di++) {
        var dr = world.doors[di];
        var fx, fy, fw, fh;
        if (dr.v) { fx = dr.c * T - 3; fy = dr.d * T; fw = T + 6; fh = dr.len * T; }
        else { fx = dr.d * T; fy = dr.r * T - 3; fw = dr.len * T; fh = T + 6; }
        if (fx > camX + VW + 40 || fx + fw < camX - 40 || fy > camY + VH + 40 || fy + fh < camY - 40) continue;
        ctx.fillStyle = 'rgba(74,64,50,0.85)';
        if (dr.v) {
          ctx.fillRect(fx, fy, 4, fh); ctx.fillRect(fx + fw - 4, fy, 4, fh);
          ctx.fillStyle = 'rgba(190,160,110,0.35)'; ctx.fillRect(fx, fy, fw, 3);
        } else {
          ctx.fillRect(fx, fy, fw, 4); ctx.fillRect(fx, fy + fh - 4, 4, 0);
          ctx.fillStyle = 'rgba(190,160,110,0.35)'; ctx.fillRect(fx, fy, fw, 3);
        }
      }
    }
    // 招牌：每间铺子最上面那条墙上，一块褪色的灯箱招牌
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.font = 'bold 12px "Songti SC", "SimSun", serif';
    for (var ri = 0; ri < world.rooms.length; ri++) {
      var r = world.rooms[ri];
      var cx = ((r.x0 + r.x1 + 1) / 2) * T, wy = r.y0 * T - 24;
      if (cx < camX - 120 || cx > camX + VW + 120 || wy < camY - 30 || wy > camY + VH + 30) continue;
      var rw = (r.x1 - r.x0 + 1) * T;
      var bw = Math.min(150, rw - 44);
      if (bw < 60) continue;
      var acc = THEME_ACCENT[r.theme] || '#9a927e';
      var flick = (r.theme === 'hall') ? 1 : (0.72 + 0.22 * Math.sin(time * (2 + (ri % 3)) + ri * 1.7));
      ctx.globalAlpha = 0.94 * flick;
      ctx.fillStyle = 'rgba(0,0,0,0.42)';
      ctx.fillRect(cx - bw / 2 - 6, wy - 2, bw + 12, 28);
      ctx.fillStyle = '#161b1c';
      ctx.fillRect(cx - bw / 2 - 3, wy - 3, bw + 6, 24);
      var sg = ctx.createLinearGradient(0, wy, 0, wy + 20);
      sg.addColorStop(0, '#172023'); sg.addColorStop(0.48, '#0d1417'); sg.addColorStop(1, '#080b0d');
      ctx.fillStyle = sg;
      ctx.fillRect(cx - bw / 2, wy, bw, 20);
      ctx.strokeStyle = acc; ctx.lineWidth = 1; ctx.globalAlpha = 0.62 * flick;
      ctx.strokeRect(cx - bw / 2 + 0.5, wy + 0.5, bw - 1, 19);
      ctx.globalAlpha = 0.22 * flick; ctx.strokeStyle = '#fff1d2';
      ctx.strokeRect(cx - bw / 2 + 2.5, wy + 2.5, bw - 5, 15);
      // 灯箱两端的铆钉 + 上沿一道旧黄铜反光
      ctx.globalAlpha = 0.68 * flick; ctx.fillStyle = acc;
      ctx.fillRect(cx - bw / 2 + 4, wy + 3, 2, 2); ctx.fillRect(cx + bw / 2 - 6, wy + 3, 2, 2);
      ctx.globalAlpha = 0.28 * flick; ctx.fillStyle = '#f1dba9'; ctx.fillRect(cx - bw / 2 + 4, wy + 1, bw - 8, 1);
      // 铭牌字：暖象牙白，灯管欠压时轻微发虚
      ctx.globalAlpha = 0.92 * flick;
      ctx.fillStyle = '#ecdbb6';
      ctx.shadowColor = acc; ctx.shadowBlur = 6 * flick;
      ctx.fillText(r.name, cx, wy + 10.5);
      ctx.shadowBlur = 0;
      // 招牌下沿漫出来的一缕光
      var halo = ctx.createLinearGradient(0, wy + 20, 0, wy + 42);
      halo.addColorStop(0, acc); halo.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.globalAlpha = 0.095 * flick; ctx.fillStyle = halo;
      ctx.fillRect(cx - bw / 2, wy + 20, bw, 22);
    }
    ctx.restore();
  }

  // 地上的房间名牌（很淡，只给个方位感；每次布局名字都不一样）
  function drawRoomNames(camX, camY, all) {
    if (!world.rooms) return;
    ctx.save();
    ctx.font = '13px "Microsoft YaHei", sans-serif';
    ctx.textAlign = 'center';
    for (var i = 0; i < world.rooms.length; i++) {
      var r = world.rooms[i];
      var cx = ((r.x0 + r.x1 + 1) / 2) * T, cy = ((r.y0 + r.y1 + 1) / 2) * T;
      if (!all && (cx < camX - 80 || cx > camX + VW + 80 || cy < camY - 40 || cy > camY + VH + 40)) continue;
      ctx.fillStyle = 'rgba(190,205,215,0.10)';
      ctx.fillText(r.name, cx, cy - 26);
    }
    ctx.restore();
  }

  // 福仁商场静态场景彩蛋：都画进预渲染层，不增加每帧开销。低对比、像被鞋底和机油磨掉的颜色。
  function drawMillDressing() {
    if (!world.rooms) return;
    ctx.save();
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    function hazardBand(x, y, w, h, a) {
      ctx.save();
      ctx.beginPath(); ctx.rect(x, y, w, h); ctx.clip();
      ctx.fillStyle = 'rgba(30, 26, 18, ' + (a * 0.9) + ')'; ctx.fillRect(x, y, w, h);
      ctx.strokeStyle = 'rgba(229, 182, 86, ' + a + ')'; ctx.lineWidth = 5;
      for (var hx = x - h - 16; hx < x + w + h; hx += 16) {
        ctx.beginPath(); ctx.moveTo(hx, y + h); ctx.lineTo(hx + h, y); ctx.stroke();
      }
      ctx.restore();
    }
    for (var ri = 0; ri < world.rooms.length; ri++) {
      var r = world.rooms[ri];
      var x0 = r.x0 * T, y0 = r.y0 * T, x1 = (r.x1 + 1) * T, y1 = (r.y1 + 1) * T;
      var w = x1 - x0, h = y1 - y0, cx = (x0 + x1) / 2, cy = (y0 + y1) / 2;
      if (r.theme === 'loom') {
        // 两排织布机之间的安全通道线，磨得只剩一点暗黄。
        ctx.save();
        ctx.strokeStyle = 'rgba(235, 204, 139, 0.15)'; ctx.lineWidth = 1.6; ctx.setLineDash([15, 12]);
        for (var side = -1; side <= 1; side += 2) {
          ctx.beginPath(); ctx.moveTo(x0 + 34, cy + side * 49); ctx.lineTo(x1 - 34, cy + side * 49); ctx.stroke();
        }
        ctx.setLineDash([]);
        // 通道两端的地面箭头
        ctx.strokeStyle = 'rgba(235, 204, 139, 0.2)'; ctx.lineWidth = 2;
        for (var ar = 0; ar < 2; ar++) {
          var ax = ar ? x1 - 78 : x0 + 78;
          for (var q = 0; q < 3; q++) {
            var qx = ax + (ar ? -1 : 1) * q * 10;
            ctx.beginPath(); ctx.moveTo(qx - (ar ? -7 : 7), cy - 10); ctx.lineTo(qx, cy); ctx.lineTo(qx - (ar ? -7 : 7), cy + 10); ctx.stroke();
          }
        }
        ctx.restore();
        // 墙角的旧安全标语：被踩褪了色，却还留着那个年代的字形
        ctx.font = 'bold 19px "Songti SC", "SimSun", serif';
        ctx.fillStyle = 'rgba(241, 219, 173, 0.16)';
        ctx.fillText(r.name + '　·　安全生产　质量第一', cx, y1 - 22);
        ctx.font = '11px Georgia, serif';
        ctx.fillStyle = 'rgba(232, 190, 112, 0.16)';
        ctx.fillText('MILL FLOOR  /  SHIFT ' + (ri === 0 ? 'A' : 'B'), cx, y1 - 8);
      } else if (r.theme === 'warehouse') {
        // 地面划出的成品库位：A-01 / A-02，只剩粉笔漆的边。
        ctx.save();
        ctx.strokeStyle = 'rgba(231, 207, 151, 0.16)'; ctx.lineWidth = 1.2; ctx.setLineDash([7, 7]);
        ctx.strokeRect(x0 + 38, y0 + 34, w / 2 - 50, h - 102);
        ctx.strokeRect(cx + 12, y0 + 34, w / 2 - 50, h - 102);
        ctx.restore();
        ctx.font = 'bold 17px "Courier New", monospace';
        ctx.fillStyle = 'rgba(230, 211, 170, 0.2)';
        ctx.fillText('A-01', x0 + 38 + (w / 2 - 50) / 2, y0 + 50);
        ctx.fillText('A-02', cx + 12 + (w / 2 - 50) / 2, y0 + 50);
        ctx.font = 'bold 14px "Songti SC", "SimSun", serif';
        ctx.fillStyle = 'rgba(230, 211, 170, 0.15)';
        ctx.fillText('成品堆放区　·　严禁烟火', cx, y1 - 18);
      } else if (r.theme === 'power') {
        // 配电房：上下两条黑黄警示带 + 褪色红字。夜里只有走进光池才看得清。
        hazardBand(x0 + 24, y0 + 20, w - 48, 9, 0.30);
        hazardBand(x0 + 24, y1 - 29, w - 48, 9, 0.30);
        ctx.font = 'bold 13px "Songti SC", "SimSun", serif';
        ctx.fillStyle = 'rgba(219, 100, 79, 0.30)';
        ctx.fillText('高压危险　非工作人员禁止入内', cx, y1 - 14);
        ctx.font = '10px Georgia, serif'; ctx.fillStyle = 'rgba(220, 197, 150, 0.23)';
        ctx.fillText('DANGER  ·  380V', cx, y0 + 13);
      } else if (r.theme === 'locker') {
        // 更衣室：地砖缝旁的一排褪色箭头，指向门口。
        ctx.font = 'bold 14px "Songti SC", "SimSun", serif';
        ctx.fillStyle = 'rgba(210, 229, 227, 0.15)';
        ctx.fillText('更 衣 室　·　随手关灯', cx, y1 - 20);
        ctx.strokeStyle = 'rgba(210, 229, 227, 0.10)'; ctx.lineWidth = 1.3; ctx.setLineDash([5, 9]);
        ctx.beginPath(); ctx.moveTo(cx, y0 + 38); ctx.lineTo(cx, y1 - 44); ctx.stroke(); ctx.setLineDash([]);
      } else if (r.theme === 'office') {
        // 办公室：旧地毯边线与一张褪色的“生产进度表”粉笔字。
        ctx.save();
        ctx.strokeStyle = 'rgba(190, 143, 86, 0.22)'; ctx.lineWidth = 1.5;
        ctx.strokeRect(x0 + w * 0.24, cy + 4, w * 0.52, h * 0.24);
        ctx.strokeStyle = 'rgba(190, 143, 86, 0.12)'; ctx.strokeRect(x0 + w * 0.24 + 6, cy + 10, w * 0.52 - 12, h * 0.24 - 12);
        ctx.restore();
        ctx.font = 'bold 14px "Songti SC", "SimSun", serif';
        ctx.fillStyle = 'rgba(214, 224, 208, 0.17)';
        ctx.fillText('办 公 室　·　生产进度', cx, cy + 4 + h * 0.12 + 1);
      }
    }
    ctx.restore();
  }

  // ---------- 实体 ----------
  function drawEnts(camX, camY) {
    // 先画地上的装饰（地毯、纸屑、血迹…），再画实体
    for (var pass = 0; pass < 2; pass++) {
      for (var i = 0; i < ents.length; i++) {
        var e = ents[i];
        if (e.taken) continue;
        if ((e.kind === 'decor') !== (pass === 0)) continue;
        if (e.x + 170 < camX || e.x - 170 > camX + VW || e.y + 130 < camY || e.y - 130 > camY + VH) continue;
        drawEntity(e);
      }
    }
  }

  function drawMannequin(x, y, head, seed) {
    ctx.fillStyle = 'rgba(0,0,0,0.45)';
    ctx.beginPath(); ctx.ellipse(x, y + 10, 10, 4, 0, 0, Math.PI * 2); ctx.fill();
    var c = (seed & 1) ? '#c6c2b8' : '#bcb8ae';
    var d = (seed & 1) ? '#9d998f' : '#949086';
    fillR(x - 5, y - 4, 4, 14, d);
    fillR(x + 1, y - 4, 4, 14, d);
    fillR(x - 7, y - 24, 14, 21, c);
    fillR(x - 7, y - 24, 14, 4, '#d6d2c8');
    fillR(x - 10, y - 23, 3, 18, c);
    fillR(x + 7, y - 23, 3, 18, c);
    if (head) {
      ctx.fillStyle = c;
      ctx.beginPath(); ctx.arc(x, y - 30, 5.2, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = 'rgba(0,0,0,0.22)';
      ctx.fillRect(x - 4, y - 32, 8, 1);
    } else {
      fillR(x - 2, y - 28, 4, 5, '#33363a');
      fillR(x - 2, y - 28, 4, 1, '#5a1d1a');
    }
  }

  function drawEntity(e) {
    var x0 = e.x - e.w / 2, y0 = e.y - e.h / 2;
    switch (e.kind) {
      case 'shelf': {
        // 仓库货架：不是一排彩色糖块，而是一匹匹卷好的坯布/染布，卷口朝外，灰也落了一层。
        ctx.fillStyle = 'rgba(0, 0, 0, 0.4)'; ctx.fillRect(x0 + 3, y0 + 6, e.w + 2, e.h);
        fillR(x0 - 2, y0 - 2, e.w + 4, e.h + 4, '#161c20');
        fillR(x0, y0, e.w, e.h, '#303a40');
        var rail = ctx.createLinearGradient(0, y0, 0, y0 + 6);
        rail.addColorStop(0, '#7a858b'); rail.addColorStop(0.45, '#515d64'); rail.addColorStop(1, '#262e33');
        ctx.fillStyle = rail; ctx.fillRect(x0, y0 - 1, e.w, 5);
        fillR(x0, y0 + e.h - 5, e.w, 5, '#1b2226');
        fillR(x0 + 2, y0 + e.h - 5, e.w - 4, 1, 'rgba(162, 180, 184, 0.15)');
        var cols = ['#8b4c43', '#3c6f82', '#8d8549', '#a07e45', '#715a86', '#4a7a70', '#a89472', '#694c3e'];
        var rolls = Math.max(5, Math.floor((e.w - 12) / 16));
        var rollW = (e.w - 12) / rolls;
        for (var i = 0; i < rolls; i++) {
          var ch = ((i * 2654435761 + (e.x | 0) * 97) >>> 0);
          var cxr = x0 + 6 + i * rollW + rollW * 0.48;
          var col = cols[ch % cols.length];
          var rw2 = Math.max(8, rollW - 4);
          var rh2 = e.h - 14 - (ch % 3 === 0 ? 1 : 0);
          fillR(cxr - rw2 / 2, y0 + 6, rw2, rh2, col);
          fillR(cxr - rw2 / 2 + 1, y0 + 7, Math.max(2, rw2 - 2), 2, 'rgba(255, 248, 226, 0.2)');
          fillR(cxr - rw2 / 2, y0 + 6 + rh2 - 2, rw2, 2, 'rgba(18, 14, 12, 0.35)');
          // 布卷两端的圆口与捆扎线
          ctx.fillStyle = 'rgba(18, 15, 13, 0.34)';
          ctx.beginPath(); ctx.ellipse(cxr - rw2 / 2 + 0.6, y0 + 6 + rh2 / 2, 1.4, rh2 / 2 - 1, 0, 0, Math.PI * 2); ctx.fill();
          fillR(cxr - 0.5, y0 + 6, 1, rh2, 'rgba(236, 219, 181, 0.26)');
          fillR(cxr - rw2 / 2 + 2, y0 + 6 + rh2 - 5, rw2 - 4, 1, 'rgba(238, 221, 183, 0.25)');
        }
        // 立柱
        fillR(x0, y0 - 1, 3, e.h + 1, '#6a767d'); fillR(x0 + e.w - 3, y0 - 1, 3, e.h + 1, '#414c53');
        break;
      }
      case 'counter': {
        fillR(x0, y0, e.w, e.h, '#343b43');
        fillR(x0, y0, e.w, 5, '#5a646f');
        fillR(x0 + 4, y0 + e.h - 8, e.w - 8, 3, '#22282d');
        fillR(x0 + e.w * 0.2, y0 + 8, e.w * 0.28, 6, 'rgba(190,210,220,0.16)');
        break;
      }
      case 'escalator': {
        // 停住的扶梯：台阶齿 + 两侧扶手 + 黄色警示边
        fillR(x0 - 4, y0 - 6, e.w + 8, e.h + 14, '#171b20');
        fillR(x0, y0, e.w, e.h, '#2c333a');
        for (var st = 0; st < e.w; st += 10) {
          fillR(x0 + st, y0 + 3, 8, e.h - 6, (Math.floor(st / 10) % 2) ? '#3a424b' : '#323941');
          fillR(x0 + st, y0 + 3, 8, 2, 'rgba(255,255,255,0.09)');
        }
        fillR(x0 - 2, y0 - 4, 6, e.h + 8, '#4c545c');
        fillR(x0 + e.w - 4, y0 - 4, 6, e.h + 8, '#4c545c');
        fillR(x0, y0 - 2, e.w, 2, 'rgba(214,180,70,0.55)');
        fillR(x0, y0 + e.h, e.w, 2, 'rgba(214,180,70,0.45)');
        break;
      }
      case 'vending': {
        // 自动售货机：暗着的灯箱里还亮着一格
        fillR(x0, y0, e.w, e.h, '#1c2830');
        fillR(x0 + 2, y0 + 2, e.w - 4, e.h - 12, 'rgba(120,170,190,0.25)');
        var vflick = Math.sin(time * 9 + e.x) > -0.85 ? 0.5 : 0.1;
        fillR(x0 + 3, y0 + 3, e.w - 6, 4, 'rgba(180,220,235,' + vflick + ')');
        for (var vy = 0; vy < 3; vy++) for (var vx = 0; vx < 4; vx++) fillR(x0 + 5 + vx * 7, y0 + 10 + vy * 6, 4, 4, 'rgba(200,200,180,0.25)');
        fillR(x0 + e.w - 9, y0 + e.h - 10, 4, 8, '#0c1014');
        fillR(x0, y0 + e.h - 3, e.w, 3, '#0f1418');
        break;
      }
      case 'glasscase': {
        // 珠宝玻璃柜：暗玻璃 + 里面几件反光的小东西 + 台座
        fillR(x0, y0, e.w, e.h, '#22272c');
        fillR(x0 + 2, y0 + 2, e.w - 4, e.h - 8, 'rgba(140,170,180,0.16)');
        var gsh = 0.10 + 0.06 * Math.sin(time * 1.7 + e.x);
        fillR(x0 + 4, y0 + 4, e.w * 0.34, 3, 'rgba(230,240,245,' + (gsh + 0.12) + ')');
        for (var gk = 0; gk < 4; gk++) fillR(x0 + 12 + gk * (e.w - 24) / 3, y0 + e.h / 2 - 4, 4, 4, (gk % 2 ? 'rgba(220,190,110,0.7)' : 'rgba(190,205,215,0.6)'));
        fillR(x0, y0 + e.h - 6, e.w, 6, '#171b1f');
        fillR(x0, y0, e.w, 1, 'rgba(200,220,230,0.35)');
        break;
      }
      case 'rack': {
        // 衣架：一排挂着的衣服
        fillR(x0, y0 + 2, e.w, 3, '#5a626a');
        fillR(x0 + 2, y0 - 4, 3, e.h + 6, '#3b4248');
        fillR(x0 + e.w - 5, y0 - 4, 3, e.h + 6, '#3b4248');
        var cl = ['#7a3b3b', '#3b4a6a', '#5b5b3e', '#4a3b5a', '#6a5a3a', '#3a5a56'];
        for (var ci = 0; ci < 8; ci++) fillR(x0 + 8 + ci * (e.w - 16) / 8, y0 + 3, 8, e.h - 2, cl[(ci + (e.x | 0)) % cl.length]);
        fillR(x0, y0 + e.h, e.w, 2, 'rgba(0,0,0,0.35)');
        break;
      }
      case 'locker': {
        // 更衣柜 / 配电柜：一排铁皮柜门
        fillR(x0, y0, e.w, e.h, '#303a42');
        fillR(x0, y0, e.w, 3, '#4b5762');
        for (var li = 0; li < 5; li++) {
          var lx = x0 + 3 + li * (e.w - 6) / 5;
          fillR(lx, y0 + 5, (e.w - 6) / 5 - 2, e.h - 9, '#3a4650');
          fillR(lx + 1, y0 + 7, (e.w - 6) / 5 - 4, 2, 'rgba(255,255,255,0.08)');
          fillR(lx + (e.w - 6) / 5 - 5, y0 + e.h / 2, 2, 4, '#8a949c');
        }
        fillR(x0, y0 + e.h - 3, e.w, 3, '#151a1e');
        break;
      }
      case 'tvwall': {
        // 电器区的电视墙：一排黑屏，偶尔有一块亮着雪花
        fillR(x0, y0, e.w, e.h, '#191d22');
        for (var ti2 = 0; ti2 < 4; ti2++) {
          var txx = x0 + 5 + ti2 * (e.w - 10) / 4, tww = (e.w - 10) / 4 - 4;
          fillR(txx, y0 + 4, tww, e.h - 8, '#0b0e11');
          if (((ti2 + Math.floor(e.x / 37)) % 4) === 1) {
            fillR(txx + 2, y0 + 6, tww - 4, e.h - 12, 'rgba(180,190,200,' + (0.08 + 0.07 * Math.sin(time * 23 + ti2)) + ')');
          }
        }
        break;
      }
      case 'machine': {
        // 织布机（福仁商场）：铸铁机架 + 黄铜经轴 + 织到一半的米色坯布 + 往复的梭子
        ctx.fillStyle = 'rgba(0, 0, 0, 0.48)';
        ctx.fillRect(x0 - 4, y0 + 4, e.w + 12, e.h + 8);
        fillR(x0 - 5, y0 - 5, e.w + 10, e.h + 10, '#111417');
        var mg = ctx.createLinearGradient(0, y0, 0, y0 + e.h);
        mg.addColorStop(0, '#5a625f'); mg.addColorStop(0.34, '#363d3e'); mg.addColorStop(1, '#202426');
        ctx.fillStyle = mg; ctx.fillRect(x0 - 2, y0 - 2, e.w + 4, e.h + 4);
        fillR(x0 - 2, y0 - 2, e.w + 4, 2, 'rgba(245, 226, 188, 0.16)');
        fillR(x0 - 2, y0 + e.h - 2, e.w + 4, 2, '#131618');
        // 后梁上的黄铜经轴（两端轴承）
        var wb = ctx.createLinearGradient(0, y0 + 5, 0, y0 + 17);
        wb.addColorStop(0, '#c2a06d'); wb.addColorStop(0.42, '#8b7048'); wb.addColorStop(1, '#3a2d20');
        ctx.fillStyle = wb; ctx.fillRect(x0 + 8, y0 + 5, e.w - 16, 10);
        fillR(x0 + 8, y0 + 6, e.w - 16, 2, 'rgba(255, 232, 181, 0.24)');
        for (var mc = 0; mc < 2; mc++) {
          var mgx = mc ? x0 + e.w - 6 : x0 + 6;
          ctx.fillStyle = '#241e18'; ctx.beginPath(); ctx.arc(mgx, y0 + 10, 5.4, 0, Math.PI * 2); ctx.fill();
          ctx.strokeStyle = '#bd965b'; ctx.lineWidth = 1.4; ctx.beginPath(); ctx.arc(mgx, y0 + 10, 3.2, 0, Math.PI * 2); ctx.stroke();
        }
        // 经线：一束束拉到织口
        for (var ml = 0; ml < 18; ml++) {
          var mxx = x0 + 12 + ml * (e.w - 24) / 17;
          fillR(mxx, y0 + 15, 1, 9, ml % 3 === 0 ? 'rgba(238, 221, 181, 0.42)' : 'rgba(181, 160, 118, 0.32)');
        }
        // 坯布：暖米色经线布面，两道褪色的暗红/铜色提花条
        var clothH = e.h - 29;
        var cg = ctx.createLinearGradient(0, y0 + 21, 0, y0 + 21 + clothH);
        cg.addColorStop(0, '#e4d2aa'); cg.addColorStop(0.5, '#c7b489'); cg.addColorStop(1, '#8e7e60');
        ctx.fillStyle = cg; ctx.fillRect(x0 + 7, y0 + 21, e.w - 14, clothH);
        for (var mh2 = 0; mh2 < clothH; mh2 += 2) {
          fillR(x0 + 7, y0 + 21 + mh2, e.w - 14, 1, mh2 % 4 === 0 ? 'rgba(75, 58, 38, 0.19)' : 'rgba(255, 248, 222, 0.09)');
        }
        for (var mw = 0; mw < 14; mw++) fillR(x0 + 11 + mw * (e.w - 22) / 13, y0 + 21, 1, clothH, 'rgba(82, 66, 44, 0.2)');
        fillR(x0 + 7, y0 + 21 + clothH - 10, e.w - 14, 4, 'rgba(142, 58, 42, 0.48)');
        fillR(x0 + 7, y0 + 21 + clothH - 15, e.w - 14, 1, 'rgba(181, 133, 70, 0.45)');
        // 织口筘座：密密的钢筘 + 动态梭子（旧机器还在慢慢空转）
        fillR(x0 + 4, y0 + e.h - 20, e.w - 8, 6, '#252b2e');
        for (var mk = 0; mk < 22; mk++) fillR(x0 + 7 + mk * (e.w - 14) / 21, y0 + e.h - 20, 1, 6, 'rgba(186, 181, 161, 0.42)');
        var shuttleX = x0 + 15 + (e.w - 46) * (0.5 + 0.5 * Math.sin(time * 1.65 + e.x * 0.13));
        ctx.fillStyle = '#6e3529'; ctx.fillRect(shuttleX, y0 + e.h - 23, 18, 5);
        fillR(shuttleX + 2, y0 + e.h - 23, 14, 1, 'rgba(244, 196, 139, 0.5)');
        fillR(shuttleX + 15, y0 + e.h - 22, 3, 2, '#dcb66e');
        // 前胸踏板梁 + 齿轮箱 + 铭牌
        var fb = ctx.createLinearGradient(0, y0 + e.h - 13, 0, y0 + e.h);
        fb.addColorStop(0, '#6b5035'); fb.addColorStop(0.4, '#453325'); fb.addColorStop(1, '#201814');
        ctx.fillStyle = fb; ctx.fillRect(x0 + 2, y0 + e.h - 13, e.w - 4, 10);
        fillR(x0 + 6, y0 + e.h - 12, e.w - 12, 1, 'rgba(255, 220, 160, 0.19)');
        fillR(x0 + 12, y0 + e.h - 9, 18, 4, 'rgba(207, 166, 88, 0.6)');
        fillR(x0 + 14, y0 + e.h - 8, 5, 1, '#302418'); fillR(x0 + 21, y0 + e.h - 8, 5, 1, '#302418');
        fillR(x0 + 2, y0 + e.h - 5, 5, 6, '#131619'); fillR(x0 + e.w - 7, y0 + e.h - 5, 5, 6, '#131619');
        // 右上方状态灯：绿色呼吸点，带一小圈光晕
        var mt = 0.42 + 0.28 * Math.sin(time * 1.4 + e.x);
        var lg2 = ctx.createRadialGradient(x0 + e.w - 12, y0 + 11, 0, x0 + e.w - 12, y0 + 11, 11);
        lg2.addColorStop(0, 'rgba(124, 220, 177,' + (0.55 * mt) + ')'); lg2.addColorStop(1, 'rgba(90, 190, 150, 0)');
        ctx.fillStyle = lg2; ctx.beginPath(); ctx.arc(x0 + e.w - 12, y0 + 11, 11, 0, Math.PI * 2); ctx.fill();
        fillR(x0 + e.w - 14, y0 + 9, 4, 4, 'rgba(152, 235, 195,' + mt + ')');
        break;
      }
      case 'cabinet': {
        // 配电柜：掉漆的军绿铁皮 + 两扇门 + 仪表/指示灯 + 黄底警示牌 + 底部电缆
        ctx.fillStyle = 'rgba(0, 0, 0, 0.46)'; ctx.fillRect(x0 + 4, y0 + 5, e.w, e.h);
        fillR(x0 - 2, y0 - 2, e.w + 4, e.h + 4, '#131b18');
        var cg2 = ctx.createLinearGradient(x0, y0, x0 + e.w, y0 + e.h);
        cg2.addColorStop(0, '#4c5b4e'); cg2.addColorStop(0.45, '#34443a'); cg2.addColorStop(1, '#24322b');
        ctx.fillStyle = cg2; ctx.fillRect(x0, y0, e.w, e.h);
        fillR(x0, y0, 3, e.h, '#687668'); fillR(x0 + e.w - 3, y0, 3, e.h, '#18231e');
        fillR(x0 + 3, y0, e.w - 6, 2, 'rgba(244, 236, 205, 0.17)');
        for (var cd = 0; cd < 2; cd++) {
          var doorX = x0 + 4 + cd * (e.w - 8) / 2, doorW = (e.w - 8) / 2 - 3;
          fillR(doorX, y0 + 5, doorW, e.h - 10, cd ? '#37483e' : '#3d4f44');
          fillR(doorX + 1, y0 + 6, doorW - 2, 1, 'rgba(255,255,255,0.1)');
          ctx.strokeStyle = 'rgba(11, 19, 15, 0.65)'; ctx.lineWidth = 1; ctx.strokeRect(doorX + 0.5, y0 + 5.5, doorW - 1, e.h - 11);
          for (var vv = 0; vv < 4; vv++) fillR(doorX + 5, y0 + e.h - 24 + vv * 3, doorW - 10, 1, 'rgba(10, 16, 13, 0.54)');
        }
        fillR(x0 + e.w / 2 - 5, y0 + e.h / 2 + 3, 2, 8, '#b6ad8b'); fillR(x0 + e.w / 2 + 3, y0 + e.h / 2 + 3, 2, 8, '#b6ad8b');
        var redP = Math.sin(time * 3.2 + e.x) > 0.15;
        fillR(x0 + 8, y0 + 11, 4, 4, redP ? 'rgba(235, 86, 62, 0.95)' : 'rgba(90, 34, 25, 0.86)');
        if (redP) { ctx.fillStyle = 'rgba(240, 90, 62, 0.18)'; ctx.beginPath(); ctx.arc(x0 + 10, y0 + 13, 7, 0, Math.PI * 2); ctx.fill(); }
        fillR(x0 + 15, y0 + 11, 4, 4, 'rgba(120, 205, 142, 0.75)');
        ctx.strokeStyle = '#a6b3a4'; ctx.lineWidth = 1; ctx.beginPath(); ctx.arc(x0 + e.w - 14, y0 + 14, 4, Math.PI, 0); ctx.stroke();
        ctx.beginPath(); ctx.moveTo(x0 + e.w - 14, y0 + 14); ctx.lineTo(x0 + e.w - 12, y0 + 11); ctx.stroke();
        fillR(x0 + e.w / 2 + 7, y0 + 21, 12, 10, 'rgba(215, 169, 68, 0.86)');
        ctx.fillStyle = '#1d1a13'; ctx.beginPath(); ctx.moveTo(x0 + e.w / 2 + 13, y0 + 22.5); ctx.lineTo(x0 + e.w / 2 + 17, y0 + 29); ctx.lineTo(x0 + e.w / 2 + 9, y0 + 29); ctx.closePath(); ctx.fill();
        fillR(x0 + e.w / 2 + 12, y0 + 24, 2, 3, '#d8b158');
        ctx.strokeStyle = 'rgba(13, 17, 17, 0.9)'; ctx.lineWidth = 1.5;
        ctx.beginPath(); ctx.moveTo(x0 + 8, y0 + e.h - 1); ctx.quadraticCurveTo(x0 + 5, y0 + e.h + 4, x0 + 11, y0 + e.h + 7); ctx.stroke();
        ctx.beginPath(); ctx.moveTo(x0 + e.w - 11, y0 + e.h - 1); ctx.quadraticCurveTo(x0 + e.w - 4, y0 + e.h + 3, x0 + e.w - 12, y0 + e.h + 6); ctx.stroke();
        break;
      }
      case 'pillar': {
        fillR(x0, y0, e.w, e.h, '#232a31');
        fillR(x0, y0, e.w, 3, '#3a444d');
        fillR(x0, y0 + e.h - 3, e.w, 3, '#12161a');
        fillR(x0, y0, 3, e.h, 'rgba(255,255,255,0.06)');
        fillR(x0 + e.w - 3, y0, 3, e.h, 'rgba(0,0,0,0.3)');
        break;
      }
      case 'crate': {
        // 老木箱：盖板木条 + 斜撑 + 铁角 + 一张褪色标签
        ctx.fillStyle = 'rgba(0,0,0,0.42)'; ctx.fillRect(x0 + 3, y0 + 5, e.w + 2, e.h + 1);
        var wg = ctx.createLinearGradient(x0, y0, x0 + e.w, y0 + e.h);
        if (e.x % 3 < 1) { wg.addColorStop(0, '#815f38'); wg.addColorStop(0.55, '#67492b'); wg.addColorStop(1, '#49311d'); }
        else { wg.addColorStop(0, '#6f5434'); wg.addColorStop(0.55, '#5a4026'); wg.addColorStop(1, '#3f2c1b'); }
        ctx.fillStyle = wg; ctx.fillRect(x0, y0, e.w, e.h);
        fillR(x0, y0, e.w, 3, '#917046');
        fillR(x0, y0 + 3, e.w, 1, 'rgba(20, 12, 6, 0.42)');
        for (var cpl = 1; cpl < 3; cpl++) fillR(x0 + 2, y0 + cpl * e.h / 3, e.w - 4, 1, 'rgba(24, 15, 8, 0.36)');
        // 对角木撑与铁角
        ctx.strokeStyle = 'rgba(38, 25, 13, 0.58)'; ctx.lineWidth = 3;
        ctx.beginPath(); ctx.moveTo(x0 + 4, y0 + e.h - 4); ctx.lineTo(x0 + e.w - 4, y0 + 4); ctx.stroke();
        ctx.strokeStyle = 'rgba(189, 145, 88, 0.16)'; ctx.lineWidth = 1;
        ctx.beginPath(); ctx.moveTo(x0 + 5, y0 + e.h - 6); ctx.lineTo(x0 + e.w - 5, y0 + 3); ctx.stroke();
        fillR(x0 + 1, y0 + 1, 5, 5, '#2f3537'); fillR(x0 + e.w - 6, y0 + 1, 5, 5, '#2f3537');
        fillR(x0 + 1, y0 + e.h - 6, 5, 5, '#242a2c'); fillR(x0 + e.w - 6, y0 + e.h - 6, 5, 5, '#242a2c');
        fillR(x0 + 2, y0 + 2, 2, 2, 'rgba(202, 177, 134, 0.42)'); fillR(x0 + e.w - 5, y0 + 2, 2, 2, 'rgba(202, 177, 134, 0.42)');
        // 木箱标签：泛黄的小纸条 + 盖上半个红章
        fillR(x0 + e.w * 0.24, y0 + e.h * 0.33, e.w * 0.32, e.h * 0.26, 'rgba(221, 205, 170, 0.36)');
        fillR(x0 + e.w * 0.28, y0 + e.h * 0.39, e.w * 0.18, 1, 'rgba(55, 38, 22, 0.55)');
        fillR(x0 + e.w * 0.28, y0 + e.h * 0.47, e.w * 0.23, 1, 'rgba(55, 38, 22, 0.42)');
        fillR(x0 + e.w * 0.58, y0 + e.h * 0.42, 4, 4, 'rgba(143, 48, 38, 0.45)');
        break;
      }
      case 'mannequin': {
        var g = state ? state.ghost : null;
        if (g && g.mode === 'hidden' && g.mannequin === e._mi) break; // 它就在这里，由鬼自己来画
        if (g && g.mode === 'vanish' && g.vanishFrom === e._mi) break; // 它从这个假人里滑走了
        var mm = mannequins[e._mi];
        var mhead = mm ? !mm.headless : e.head;
        // 没被看着的假人，偶尔会自己轻轻挪一下（纯氛围）
        var twx = 0;
        if (g && state && state.eyeLevel === 0) {
          var tax = Math.cos(state.aim), tay = Math.sin(state.aim);
          var tvx = e.x - player.x, tvy = e.y - player.y, tvd = Math.sqrt(tvx * tvx + tvy * tvy) || 1;
          var tcos = (tvx * tax + tvy * tay) / tvd;
          if (tcos < -0.1 && Math.sin(time * 0.8 + (e._mi || 0) * 1.7) > 0.93) {
            twx = Math.round(Math.sin(time * 23) * 1.6);
          }
        }
        drawMannequin(e.x + twx, e.y, mhead, e._mi || 0);
        break;
      }
      case 'item': {
        var it = e.item;
        var bob = Math.sin(time * 3 + e.x) * 1.2;
        if (it === 'nail') {
          ctx.save();
          ctx.translate(e.x, e.y + bob); ctx.rotate(-0.5);
          fillR(-1.5, -12, 3, 20, '#cfd6da');
          fillR(-4, -14, 8, 3, '#9aa4aa');
          ctx.restore();
        } else if (it === 'candle') {
          fillR(e.x - 3, e.y - 8 + bob, 6, 14, '#b43a32');
          fillR(e.x - 2, e.y - 12 + bob, 4, 4, '#f0c35a');
          ctx.fillStyle = 'rgba(240,195,90,0.25)';
          ctx.beginPath(); ctx.arc(e.x, e.y - 10 + bob, 10, 0, Math.PI * 2); ctx.fill();
        } else if (it === 'box') {
          fillR(e.x - 8, e.y - 5 + bob, 16, 12, '#c9a441');
          fillR(e.x - 8, e.y - 7 + bob, 16, 3, '#e8c25a');
          fillR(e.x - 1, e.y - 5 + bob, 2, 12, '#8a6a24');
        }
        break;
      }
      case 'note': {
        ctx.save();
        ctx.translate(e.x, e.y); ctx.rotate(0.06);
        fillR(-8, -6, 16, 12, '#cfc9b8');
        fillR(-5, -3, 10, 1, '#6b665a');
        fillR(-5, 0, 8, 1, '#6b665a');
        fillR(-5, 3, 9, 1, '#6b665a');
        ctx.restore();
        break;
      }
      case 'npc': {
        // 还活着的人：在发抖；倒下的：侧躺在地上的躯壳
        var who = e.who;
        var palIdx = 0;
        for (var pk = 0; pk < E.NPC_POOL.length; pk++) if (E.NPC_POOL[pk].id === who) { palIdx = pk; break; }
        var pals = [['#2b3550', '#d9cfc0', '#1a1c22'], ['#4a4030', '#cfc2a8', '#20222a'], ['#3a4a3c', '#e0d2bc', '#1c1e24'], ['#50364a', '#dccfba', '#1b1c21'], ['#5a4a1c', '#e2d4bc', '#1e1f24']];
        var pal = pals[palIdx % pals.length];
        if (e.dead) {
          ctx.fillStyle = 'rgba(0,0,0,0.5)';
          ctx.beginPath(); ctx.ellipse(e.x, e.y + 6, 18, 6, 0, 0, Math.PI * 2); ctx.fill();
          ctx.save();
          ctx.translate(e.x, e.y + 2);
          ctx.rotate((e.x % 7 < 3.5 ? 1 : -1) * 0.32);
          fillR(-17, -5, 24, 11, pal[0]);
          fillR(-17, -5, 24, 3, 'rgba(0,0,0,0.25)');
          fillR(6, -5, 13, 4, pal[2]);
          fillR(6, 0, 13, 4, pal[2]);
          ctx.fillStyle = pal[1];
          ctx.beginPath(); ctx.arc(22, -1, 5, 0, Math.PI * 2); ctx.fill();
          ctx.restore();
          fillR(e.x - 8, e.y + 10, 16, 1, 'rgba(120,20,16,0.35)');
          break;
        }
        // 活人：姿态跟着 act 走——蹲着缩成一团 / 探着头听动静 / 走动或逃跑；被敲门声吓住时整个人僵住
        var act = e.frozen ? 'crouch' : (e.act || 'peek');
        var crouch = act === 'crouch' ? 5 : 0;
        var nbob = e.moving ? Math.abs(Math.sin(time * 13 + e.x * 0.11)) * 2.2 : 0;
        var legA = e.moving ? Math.sin(time * 15 + e.x * 0.1) * 2.5 : 0;
        var hunch = (e.frozen ? 3.5 : 0) + (act === 'crouch' ? 1.5 : 0);
        var shiver = (act === 'crouch' || e.frozen) ? Math.sin(time * 34 + e.x) * 0.8 : 0;
        var bx = e.x + shiver;
        ctx.fillStyle = 'rgba(0,0,0,0.45)';
        ctx.beginPath(); ctx.ellipse(e.x, e.y + 11, 11, 4, 0, 0, Math.PI * 2); ctx.fill();
        // 腿（蹲着的时候收起来）
        fillR(bx - 5 - legA * 0.6, e.y - 2 + crouch * 0.4, 4, 13 - crouch, pal[2]);
        fillR(bx + 1 + legA * 0.6, e.y - 2 + crouch * 0.4, 4, 13 - crouch, pal[2]);
        // 上身（外套 + 领口 + 手臂）
        fillR(bx - 7, e.y - 22 + hunch + crouch - nbob, 14, 20 - hunch * 0.5 - crouch, pal[0]);
        fillR(bx - 7, e.y - 22 + hunch + crouch - nbob, 14, 4, 'rgba(255,255,255,0.12)');
        fillR(bx - 2, e.y - 21 + hunch + crouch - nbob, 4, 9, 'rgba(0,0,0,0.28)');
        if (act === 'crouch') {
          // 抱着膝盖的手臂
          fillR(bx - 9, e.y - 16 + hunch + crouch - nbob, 4, 11, pal[0]);
          fillR(bx + 5, e.y - 16 + hunch + crouch - nbob, 4, 11, pal[0]);
          fillR(bx - 7, e.y - 8 + crouch, 14, 2, 'rgba(255,255,255,0.08)');
        } else if (act === 'peek') {
          // 一手扶着边上探出去听
          fillR(bx - 10, e.y - 21 + hunch - nbob, 3, 13, pal[0]);
          fillR(bx + 7, e.y - 23 + hunch - nbob, 6, 3, pal[0]);
        } else {
          fillR(bx - 10, e.y - 21 + hunch - nbob, 3, 16 - hunch, pal[0]);
          fillR(bx + 7, e.y - 21 + hunch - nbob, 3, 16 - hunch, pal[0]);
        }
        // 头：蹲着时更低、往边上偏一点；peek 时稍微探出去
        var hdx = act === 'peek' ? (e.facing === -1 ? -2 : 2) * (Math.sin(time * 0.9 + e.y) > 0 ? 1 : 0.4) : 0;
        var hy = e.y - 28 + hunch * 1.4 + crouch - nbob;
        ctx.fillStyle = pal[1];
        ctx.beginPath(); ctx.arc(bx + hdx, hy, 5.2, 0, Math.PI * 2); ctx.fill();
        // 头发 / 衣领
        fillR(bx + hdx - 4, hy - 5, 8, 3, '#15161a');
        fillR(bx - 3, hy + 5, 6, 2, 'rgba(0,0,0,0.35)');
        // 眼睛（慌张时左右瞟）
        var eyeDx = (act === 'run' || e.frozen) ? 0 : Math.sin(time * 2.2 + e.x) * 1.2;
        fillR(bx + hdx - 2 + eyeDx, hy - 0.5, 1.4, 1.4, '#101216');
        fillR(bx + hdx + 1 + eyeDx, hy - 0.5, 1.4, 1.4, '#101216');
        // 发抖时的抖动线
        if ((act === 'crouch' || e.frozen) && Math.sin(time * 11 + e.x) > 0.8) fillR(bx - 7, e.y - 30 + hunch - nbob, 14, 1, 'rgba(255,255,255,0.12)');
        // 头顶飘一句人话（自己嘟囔的 / 吓着的）
        if (e.bark) {
          ctx.save();
          ctx.font = '11px "Microsoft YaHei", sans-serif';
          ctx.textAlign = 'center';
          var bw = ctx.measureText(e.bark).width + 12;
          var by = e.y - 46 - crouch;
          var ba = e.barkA === undefined ? 1 : Math.max(0, Math.min(1, (2.8 - e.barkA) / 0.4));
          ctx.globalAlpha = 0.9 * ba;
          ctx.fillStyle = 'rgba(10,12,16,0.78)';
          ctx.fillRect(e.x - bw / 2, by - 11, bw, 16);
          ctx.fillStyle = 'rgba(210,205,190,0.9)';
          ctx.fillText(e.bark, e.x, by + 1);
          // 小尾巴
          ctx.fillStyle = 'rgba(10,12,16,0.78)';
          ctx.beginPath(); ctx.moveTo(e.x - 3, by + 5); ctx.lineTo(e.x + 3, by + 5); ctx.lineTo(e.x, by + 9); ctx.closePath(); ctx.fill();
          ctx.restore();
        }
        break;
      }
      case 'corpse': {
        // 一进来就已经倒下的人：侧躺在地上的躯壳
        var chw = e.who;
        var cIdx = 0;
        for (var ck = 0; ck < E.NPC_POOL.length; ck++) if (E.NPC_POOL[ck].id === chw) { cIdx = ck; break; }
        var cpals = [['#2b3550', '#d9cfc0', '#1a1c22'], ['#4a4030', '#cfc2a8', '#20222a'], ['#3a4a3c', '#e0d2bc', '#1c1e24'], ['#50364a', '#dccfba', '#1b1c21'], ['#5a4a1c', '#e2d4bc', '#1e1f24']];
        var cpal = cpals[cIdx % cpals.length];
        ctx.fillStyle = 'rgba(0,0,0,0.5)';
        ctx.beginPath(); ctx.ellipse(e.x, e.y + 7, 19, 6, 0, 0, Math.PI * 2); ctx.fill();
        ctx.save();
        ctx.translate(e.x, e.y + 2);
        ctx.rotate((cIdx % 2 ? 1 : -1) * 0.3);
        fillR(-18, -5, 25, 11, cpal[0]);
        fillR(-18, -5, 25, 3, 'rgba(0,0,0,0.25)');
        fillR(7, -5, 13, 4, cpal[2]);
        fillR(7, 0, 13, 4, cpal[2]);
        ctx.fillStyle = cpal[1];
        ctx.beginPath(); ctx.arc(23, -1, 5, 0, Math.PI * 2); ctx.fill();
        ctx.restore();
        fillR(e.x - 9, e.y + 11, 18, 1, 'rgba(120,20,16,0.35)');
        break;
      }
      case 'ghostling': {
        // 第二只鬼：蜷在地上的一小团黑影，偶尔抽一下
        ctx.fillStyle = 'rgba(0,0,0,0.45)';
        ctx.beginPath(); ctx.ellipse(e.x, e.y + 7, 14, 5, 0, 0, Math.PI * 2); ctx.fill();
        var gtw = Math.sin(time * 1.7 + e.x) * 1.5;
        ctx.fillStyle = 'rgba(8,9,12,0.85)';
        ctx.beginPath(); ctx.ellipse(e.x, e.y - 2, 11, 9, 0.2, 0, Math.PI * 2); ctx.fill();
        ctx.fillStyle = 'rgba(18,20,26,0.9)';
        ctx.beginPath(); ctx.ellipse(e.x - 5, e.y - 6 + gtw * 0.4, 7, 6, -0.3, 0, Math.PI * 2); ctx.fill();
        ctx.fillStyle = 'rgba(150,160,170,' + (0.3 + 0.25 * Math.sin(time * 3 + e.y)) + ')';
        ctx.fillRect(e.x + 2, e.y - 4, 2, 1.4);
        if (Math.sin(time * 9) > 0.92) fillR(e.x - 8, e.y - 12, 16, 1.5, 'rgba(255,110,90,0.35)');
        break;
      }
      case 'relic': {
        // 灵异残物：一小点泛着旧光的物件
        var rgl = ctx.createRadialGradient(e.x, e.y - 2, 1, e.x, e.y - 2, 16);
        rgl.addColorStop(0, 'rgba(226,190,120,' + (0.32 + 0.14 * Math.sin(time * 3 + e.x)) + ')');
        rgl.addColorStop(1, 'rgba(226,190,120,0)');
        ctx.fillStyle = rgl; ctx.beginPath(); ctx.arc(e.x, e.y - 2, 16, 0, Math.PI * 2); ctx.fill();
        fillR(e.x - 5, e.y - 2, 10, 7, '#6a5a44');
        fillR(e.x - 5, e.y - 4, 10, 3, '#9a8663');
        fillR(e.x - 1, e.y - 5, 2, 3, '#d8c08a');
        break;
      }
      case 'root':
      case 'recover': {
        // 现场多出来的那件灵异物品：泛着旧光的一小件东西
        ctx.fillStyle = 'rgba(0,0,0,0.4)';
        ctx.beginPath(); ctx.ellipse(e.x, e.y + 6, 12, 4, 0, 0, Math.PI * 2); ctx.fill();
        var rg2 = ctx.createRadialGradient(e.x, e.y, 1, e.x, e.y, 18);
        rg2.addColorStop(0, 'rgba(170,40,30,0.22)'); rg2.addColorStop(1, 'rgba(170,40,30,0)');
        ctx.fillStyle = rg2; ctx.beginPath(); ctx.arc(e.x, e.y, 18, 0, Math.PI * 2); ctx.fill();
        ctx.fillStyle = '#2d2822';
        ctx.beginPath(); ctx.ellipse(e.x - 2, e.y + 1, 8, 6, 0.3, 0, Math.PI * 2); ctx.fill();
        ctx.fillStyle = '#3d352c';
        ctx.beginPath(); ctx.ellipse(e.x + 4, e.y - 3, 6, 5, -0.3, 0, Math.PI * 2); ctx.fill();
        ctx.strokeStyle = 'rgba(70,60,50,0.9)'; ctx.lineWidth = 1;
        for (var rs = 0; rs < 4; rs++) {
          ctx.beginPath();
          ctx.moveTo(e.x - 3 + rs, e.y);
          ctx.quadraticCurveTo(e.x - 8 + rs * 3, e.y - 8 - rs, e.x - 2 + rs * 4, e.y - 12 - (rs % 2) * 3);
          ctx.stroke();
        }
        break;
      }
      case 'decor': {
        var dc = e.deco;
        if (dc === 'rug') {
          ctx.save(); ctx.translate(e.x, e.y); ctx.rotate(e.rot || 0);
          fillR(-38, -24, 76, 48, 'rgba(90,38,34,0.5)');
          fillR(-33, -19, 66, 38, 'rgba(120,54,44,0.45)');
          fillR(-28, -14, 56, 28, 'rgba(60,28,26,0.42)');
          ctx.restore();
        } else if (dc === 'papers') {
          for (var pi = 0; pi < 5; pi++) {
            var ppx = e.x + ((pi * 37) % 30) - 15, ppy = e.y + ((pi * 53) % 20) - 10;
            ctx.save(); ctx.translate(ppx, ppy); ctx.rotate(pi * 0.9);
            fillR(-4, -3, 8, 6, 'rgba(190,186,170,0.5)');
            ctx.restore();
          }
        } else if (dc === 'blood') {
          ctx.fillStyle = 'rgba(96,16,14,0.5)';
          ctx.beginPath(); ctx.ellipse(e.x, e.y, 16 + (Math.abs(e.x) % 8), 8, e.rot || 0, 0, Math.PI * 2); ctx.fill();
          ctx.fillStyle = 'rgba(70,10,10,0.42)';
          for (var bi = 0; bi < 4; bi++) { ctx.beginPath(); ctx.arc(e.x + Math.cos(bi * 1.9) * 22, e.y + Math.sin(bi * 2.3) * 12, 2.6, 0, Math.PI * 2); ctx.fill(); }
          fillR(e.x - 30, e.y + 2, 34, 2, 'rgba(80,12,12,0.28)');
        } else if (dc === 'puddle') {
          ctx.fillStyle = 'rgba(52,66,78,0.5)';
          ctx.beginPath(); ctx.ellipse(e.x, e.y, 20, 10, e.rot || 0, 0, Math.PI * 2); ctx.fill();
          ctx.fillStyle = 'rgba(150,170,190,0.12)';
          ctx.beginPath(); ctx.ellipse(e.x - 5, e.y - 2, 8, 3, 0.3, 0, Math.PI * 2); ctx.fill();
        } else if (dc === 'lamp') {
          // 残破的顶灯在地上投的一圈光
          var lg = ctx.createRadialGradient(e.x, e.y, 4, e.x, e.y, 46);
          lg.addColorStop(0, 'rgba(210,205,170,0.09)'); lg.addColorStop(1, 'rgba(210,205,170,0)');
          ctx.fillStyle = lg; ctx.beginPath(); ctx.arc(e.x, e.y, 46, 0, Math.PI * 2); ctx.fill();
          fillR(e.x - 9, e.y - 2, 18, 4, 'rgba(40,46,52,0.7)');
        } else if (dc === 'bench') {
          ctx.save(); ctx.translate(e.x, e.y); ctx.rotate((e.rot || 0) * 0.25);
          fillR(-20, -4, 40, 6, '#6a5138'); fillR(-20, -10, 40, 5, '#7a5f42');
          fillR(-17, 2, 4, 8, '#2a2d31'); fillR(13, 2, 4, 8, '#2a2d31');
          ctx.restore();
        } else if (dc === 'trash') {
          fillR(e.x - 7, e.y - 8, 14, 16, '#2f353b'); fillR(e.x - 9, e.y - 11, 18, 4, '#4a5259');
          fillR(e.x - 4, e.y - 5, 2, 10, 'rgba(255,255,255,0.06)');
        } else if (dc === 'plant') {
          fillR(e.x - 6, e.y - 2, 12, 10, '#503a2a');
          ctx.fillStyle = 'rgba(44,84,48,0.9)';
          for (var li = 0; li < 5; li++) { ctx.beginPath(); ctx.ellipse(e.x + Math.cos(li * 1.3) * 6, e.y - 8 - (li % 2) * 4, 5, 8, li * 0.6, 0, Math.PI * 2); ctx.fill(); }
        } else if (dc === 'cart') {
          ctx.save(); ctx.translate(e.x, e.y); ctx.rotate((e.rot || 0) * 0.2);
          fillR(-13, -12, 26, 20, 'rgba(150,160,170,0.16)');
          ctx.strokeStyle = 'rgba(170,180,190,0.6)'; ctx.lineWidth = 1.5;
          ctx.strokeRect(-13, -12, 26, 20);
          fillR(-15, -15, 22, 2, 'rgba(200,210,220,0.6)');
          fillR(-11, 9, 3, 3, '#222'); fillR(8, 9, 3, 3, '#222');
          fillR(-9, 8, 18, 2, 'rgba(180,190,200,0.4)');
          ctx.restore();
        } else if (dc === 'sign') {
          ctx.save(); ctx.translate(e.x, e.y);
          ctx.fillStyle = 'rgba(0,0,0,0.35)'; ctx.beginPath(); ctx.ellipse(0, 4, 12, 4, 0, 0, Math.PI * 2); ctx.fill();
          fillR(-9, -18, 18, 20, '#4a3f2c'); fillR(-7, -16, 14, 6, '#d9cfb4'); fillR(-7, -8, 10, 2, '#b7ad94'); fillR(-7, -4, 12, 2, '#b7ad94');
          fillR(-2, 2, 4, 4, '#2a2a2a');
          ctx.restore();
        } else if (dc === 'glass') {
          // 碎玻璃
          for (var gi2 = 0; gi2 < 9; gi2++) {
            var ggx = e.x + ((gi2 * 53) % 34) - 17, ggy = e.y + ((gi2 * 29) % 22) - 11;
            ctx.save(); ctx.translate(ggx, ggy); ctx.rotate(gi2 * 1.1);
            ctx.fillStyle = 'rgba(180,205,215,' + (0.25 + 0.2 * Math.sin(time * 2 + gi2 + e.x)) + ')';
            ctx.beginPath(); ctx.moveTo(-4, 0); ctx.lineTo(3, -3); ctx.lineTo(4, 3); ctx.closePath(); ctx.fill();
            ctx.restore();
          }
        } else if (dc === 'poster') {
          // 贴在墙上/掉在地上的海报
          ctx.save(); ctx.translate(e.x, e.y); ctx.rotate((e.rot || 0) * 0.8);
          fillR(-14, -20, 28, 40, 'rgba(226,218,198,0.14)');
          fillR(-11, -17, 22, 16, 'rgba(180,60,50,0.18)');
          fillR(-11, 2, 22, 2, 'rgba(226,218,198,0.16)'); fillR(-11, 7, 16, 2, 'rgba(226,218,198,0.12)');
          ctx.restore();
        } else if (dc === 'chain') {
          // 拉下来的卷帘门半截铁链
          fillR(e.x - 22, e.y - 2, 44, 3, 'rgba(80,88,96,0.8)');
          for (var ch = 0; ch < 6; ch++) fillR(e.x - 22 + ch * 8, e.y - 4, 3, 7, 'rgba(110,120,128,0.7)');
          fillR(e.x - 24, e.y - 2, 5, 3, 'rgba(200,190,140,0.6)');
        } else if (dc === 'tape') {
          // 警戒带
          ctx.save(); ctx.translate(e.x, e.y); ctx.rotate((e.rot || 0) * 0.9);
          fillR(-40, -3, 80, 6, 'rgba(200,170,50,0.5)');
          for (var tp = 0; tp < 6; tp++) fillR(-36 + tp * 14, -3, 5, 6, 'rgba(20,20,20,0.6)');
          ctx.restore();
        } else if (dc === 'bloodtrail') {
          // 有人被拖过去的一道拖痕
          ctx.save(); ctx.translate(e.x, e.y); ctx.rotate((e.rot || 0) * 0.5);
          fillR(-46, -4, 92, 8, 'rgba(88,14,12,0.34)');
          for (var bt = 0; bt < 5; bt++) fillR(-40 + bt * 18, -7 + (bt % 2) * 8, 10, 3, 'rgba(96,16,14,0.4)');
          ctx.restore();
        }
        break;
      }
      case 'door': {
        if (e.open) {
          // 开着的门：只剩门框 + 靠边一片门板
          fillR(x0 - 2, y0 - 2, e.w + 4, 4, '#4a3c26');
          if (e.w > e.h) { fillR(x0, y0 + 2, 5, e.h, '#5a4630'); } else { fillR(x0 + e.w - 5, y0, 5, e.h, '#5a4630'); }
        } else {
          // 关着的木门：门框 + 门板 + 把手
          fillR(x0 - 2, y0 - 2, e.w + 4, e.h + 4, '#3d3220');
          fillR(x0, y0, e.w, e.h, '#6b5334');
          fillR(x0 + 2, y0 + 2, e.w - 4, e.h - 4, '#7a5f3b');
          if (e.w > e.h) { fillR(x0 + 3, y0 + 3, (e.w - 6) / 2 - 2, e.h - 6, '#6b5334'); fillR(x0 + e.w / 2 + 1, y0 + 3, (e.w - 6) / 2 - 2, e.h - 6, '#6b5334'); fillR(x0 + e.w / 2 - 3, y0 + e.h / 2 - 1, 4, 3, '#c9a45c'); }
          else { fillR(x0 + 3, y0 + e.h / 2 - 2, e.w - 6, 2, '#3d3220'); fillR(x0 + e.w / 2 - 2, y0 + e.h - 8, 4, 4, '#c9a45c'); }
        }
        break;
      }
      case 'omen': {
        var oc = e.x, oy = e.y, act = e.activeT > 0, ar = e.armed !== false;
        ctx.save();
        ctx.fillStyle = 'rgba(0,0,0,0.42)';
        ctx.beginPath(); ctx.ellipse(oc, oy + 16, 17, 5, 0, 0, Math.PI * 2); ctx.fill();
        if (act) {
          var og = ctx.createRadialGradient(oc, oy, 3, oc, oy, 40);
          og.addColorStop(0, 'rgba(160,34,28,0.34)'); og.addColorStop(1, 'rgba(160,34,28,0)');
          ctx.fillStyle = og; ctx.beginPath(); ctx.arc(oc, oy, 40, 0, Math.PI * 2); ctx.fill();
          ctx.strokeStyle = 'rgba(185,66,50,' + (0.35 + 0.35 * Math.abs(Math.sin(time * 7))) + ')'; ctx.lineWidth = 1.2;
          ctx.beginPath(); ctx.arc(oc, oy + 2, 22 + 3 * Math.sin(time * 5), 0, Math.PI * 2); ctx.stroke();
        }
        // 所有触发物共用：一件裹着旧棉布的厂区旧物，只露关键轮廓；不发光、不贴标签。
        var gr = e.ghostKind;
        if (gr === 'ying') {
          fillR(oc - 9, oy - 8, 18, 21, ar ? '#9e9a8e' : '#565750');
          fillR(oc - 11, oy - 6, 4, 17, ar ? '#bab5a8' : '#60615a'); fillR(oc + 7, oy - 6, 4, 17, ar ? '#928e82' : '#50514b');
          fillR(oc - 3, oy - 14, 6, 6, ar ? '#4d4f4a' : '#2f302d');
          fillR(oc - 2, oy - 14, 4, 1, ar ? '#6e2a24' : '#31211e');
        } else if (gr === 'ku') {
          ctx.fillStyle = ar ? '#bdb59f' : '#69665b';
          for (var kp = 0; kp < 4; kp++) { ctx.save(); ctx.translate(oc - 8 + kp * 5, oy + 5); ctx.rotate(-0.2 + kp * 0.14); ctx.fillRect(-4, -9, 8, 17); ctx.restore(); }
          fillR(oc - 1, oy - 18, 3, 16, ar ? '#c9c1aa' : '#69665b');
          fillR(oc - 2, oy + 7, 5, 2, ar ? '#9b3c31' : '#45302b');
        } else if (gr === 'sheng') {
          fillR(oc - 6, oy - 12, 12, 19, ar ? '#7b5c3e' : '#494137');
          fillR(oc - 8, oy - 12, 16, 3, ar ? '#a78255' : '#554a3b');
          ctx.strokeStyle = ar ? '#aa463b' : '#57342f'; ctx.lineWidth = 1.5;
          for (var sr = 0; sr < 4; sr++) { ctx.beginPath(); ctx.ellipse(oc - 1, oy - 2 + sr * 3, 9, 2.2, 0.18 * sr, 0, Math.PI * 2); ctx.stroke(); }
          ctx.beginPath(); ctx.moveTo(oc + 6, oy + 6); ctx.quadraticCurveTo(oc + 15, oy + 10, oc + 10, oy + 16); ctx.stroke();
        } else if (gr === 'qiao') {
          fillR(oc - 10, oy - 10, 20, 25, ar ? '#6e5337' : '#453c30');
          fillR(oc - 8, oy - 8, 16, 7, ar ? '#c8ad72' : '#746952');
          fillR(oc - 6, oy - 7, 12, 1, '#5e3928'); fillR(oc - 5, oy - 4, 8, 1, '#5e3928');
          ctx.fillStyle = ar ? '#b69a5e' : '#625b4a'; ctx.beginPath(); ctx.arc(oc + 5, oy + 5, 2, 0, Math.PI * 2); ctx.fill();
        } else if (gr === 'jing') {
          ctx.fillStyle = ar ? '#2a302f' : '#202321';
          ctx.beginPath(); ctx.ellipse(oc, oy - 1, 11, 15, 0, 0, Math.PI * 2); ctx.fill();
          ctx.strokeStyle = ar ? '#9e8150' : '#554c3c'; ctx.lineWidth = 2;
          ctx.beginPath(); ctx.ellipse(oc, oy - 1, 11, 15, 0, 0, Math.PI * 2); ctx.stroke();
          ctx.strokeStyle = 'rgba(185,205,205,' + (ar ? 0.3 : 0.12) + ')'; ctx.lineWidth = 1;
          ctx.beginPath(); ctx.moveTo(oc - 6, oy - 7); ctx.lineTo(oc + 2, oy - 12); ctx.stroke();
          fillR(oc - 10, oy + 14, 20, 3, ar ? '#74613f' : '#484236');
        } else if (gr === 'guiying') {
          ctx.fillStyle = ar ? '#8a6b3e' : '#4e4534';
          ctx.beginPath(); ctx.ellipse(oc, oy + 2, 12, 11, 0, 0, Math.PI * 2); ctx.fill();
          ctx.beginPath(); ctx.arc(oc - 8, oy - 7, 5, 0, Math.PI * 2); ctx.fill();
          ctx.beginPath(); ctx.arc(oc + 8, oy - 7, 5, 0, Math.PI * 2); ctx.fill();
          fillR(oc - 7, oy - 2, 3, 3, '#25231e'); fillR(oc + 4, oy - 2, 3, 3, '#25231e');
          fillR(oc - 1, oy + 3, 3, 4, '#3a2f21');
          ctx.strokeStyle = ar ? '#a58b5d' : '#5c5342'; ctx.lineWidth = 1.2;
          for (var tg = 0; tg < 3; tg++) { ctx.beginPath(); ctx.moveTo(oc - 7 + tg * 7, oy - 4); ctx.lineTo(oc - 10 + tg * 8, oy - 12); ctx.stroke(); }
        } else if (gr === 'guicha') {
          ctx.save(); ctx.translate(oc, oy + 1); ctx.rotate(-0.12);
          fillR(-13, -11, 26, 22, ar ? '#c4b58c' : '#6a6452');
          fillR(-11, -9, 22, 3, ar ? '#8c6e42' : '#554b38'); fillR(-1, -10, 1.4, 22, ar ? '#8c6e42' : '#554b38');
          for (var gl = 0; gl < 3; gl++) { fillR(-9, -4 + gl * 4, 7, 1, ar ? '#6b5637' : '#4a4335'); fillR(3, -4 + gl * 4, 7, 1, ar ? '#6b5637' : '#4a4335'); }
          ctx.restore();
          fillR(oc + 9, oy - 10, 4, 18, ar ? '#7f5c3b' : '#4a4033');
        } else if (gr === 'jiaoming') {
          fillR(oc - 5, oy - 11, 10, 11, ar ? '#4e5352' : '#343736');
          fillR(oc - 9, oy - 5, 18, 15, ar ? '#5e6462' : '#3b3e3d');
          ctx.fillStyle = ar ? '#2d3231' : '#242726'; ctx.beginPath(); ctx.arc(oc, oy + 2, 4.5, 0, Math.PI * 2); ctx.fill();
          ctx.fillStyle = ar ? '#a69c83' : '#5e5a4e'; ctx.beginPath(); ctx.arc(oc, oy + 2, 1.8, 0, Math.PI * 2); ctx.fill();
          fillR(oc - 1, oy + 11, 2, 5, ar ? '#8f805d' : '#4f493c');
        } else if (gr === 'paijian') {
          fillR(oc - 13, oy - 11, 26, 3, ar ? '#6b6457' : '#423f38');
          fillR(oc - 1, oy - 16, 3, 30, ar ? '#6b6457' : '#423f38');
          ctx.fillStyle = ar ? '#5e4c42' : '#3e3832';
          ctx.beginPath(); ctx.moveTo(oc - 10, oy - 7); ctx.lineTo(oc + 10, oy - 7); ctx.lineTo(oc + 8, oy + 10); ctx.lineTo(oc - 8, oy + 10); ctx.closePath(); ctx.fill();
          fillR(oc - 1, oy - 7, 2, 16, ar ? '#7f6552' : '#463e36');
        } else if (gr === 'kesou') {
          fillR(oc - 11, oy - 10, 22, 22, ar ? '#444b4c' : '#313536');
          fillR(oc - 8, oy - 7, 16, 16, ar ? '#232a2b' : '#1d2121');
          ctx.fillStyle = ar ? '#7e8a87' : '#4e5654';
          for (var kg = 0; kg < 4; kg++) for (var kv = 0; kv < 3; kv++) ctx.fillRect(oc - 6 + kg * 4, oy - 5 + kv * 5, 2.4, 2.4);
          fillR(oc - 2, oy - 14, 4, 5, ar ? '#7f7255' : '#4a4539');
        } else if (gr === 'guihua') {
          fillR(oc - 12, oy - 13, 24, 28, ar ? '#5c503d' : '#3e3930');
          fillR(oc - 9, oy - 10, 18, 22, ar ? '#b8b09c' : '#626052');
          fillR(oc - 1, oy - 10, 1.5, 22, ar ? '#8f876f' : '#514e43');
          ctx.fillStyle = 'rgba(50,48,40,0.4)'; ctx.beginPath(); ctx.arc(oc - 4, oy - 3, 2, 0, Math.PI * 2); ctx.fill(); ctx.beginPath(); ctx.arc(oc + 4, oy - 3, 2, 0, Math.PI * 2); ctx.fill();
        }
        // 触发过：红线松开，物件暗下去
        if (!ar) {
          ctx.strokeStyle = 'rgba(32,26,24,0.72)'; ctx.lineWidth = 1.4;
          ctx.beginPath(); ctx.moveTo(oc - 10, oy - 14); ctx.lineTo(oc + 10, oy + 12); ctx.stroke();
        } else {
          fillR(oc - 4, oy + 18, 8, 2, 'rgba(148,58,46,0.75)');
        }
        if (ar && player && Math.hypot(player.x - oc, player.y - oy) < 132) {
          var olab = e.omenName || '旧物';
          ctx.font = '10px "Songti SC", "SimSun", serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
          var olw = ctx.measureText(olab).width + 10;
          ctx.fillStyle = 'rgba(8,10,12,0.76)'; ctx.fillRect(oc - olw / 2, oy - 40, olw, 15);
          ctx.fillStyle = 'rgba(225,205,168,0.92)'; ctx.fillText(olab, oc, oy - 32);
        }
        ctx.restore();
        break;
      }
      case 'window': {
        // 墙上的玻璃窗：发灰的光（夜里能透出一点外面的月色）
        fillR(x0 - 4, y0 - 6, e.w + 8, e.h + 12, '#1a1f24');
        fillR(x0, y0 - 3, e.w, e.h + 6, 'rgba(120,150,165,' + (0.22 + 0.06 * Math.sin(time * 0.8 + e.x)) + ')');
        fillR(x0 + e.w / 2 - 1, y0 - 3, 2, e.h + 6, '#1a1f24');
        ctx.strokeStyle = 'rgba(190,210,220,0.25)'; ctx.lineWidth = 1;
        ctx.beginPath(); ctx.moveTo(x0 + 3, y0 + 2); ctx.lineTo(x0 + e.w * 0.4, y0 - 1); ctx.stroke();
        break;
      }
      case 'elevator': {
        // 电梯口：两扇铁门 + 亮着的按钮
        fillR(x0 - 5, y0 - 6, e.w + 10, e.h + 12, '#14181c');
        fillR(x0, y0, e.w, e.h, '#3a444c');
        fillR(x0 + e.w / 2 - 1, y0, 2, e.h, '#1c2228');
        fillR(x0 + 3, y0 + 3, e.w / 2 - 5, e.h - 6, 'rgba(190,205,215,0.10)');
        fillR(x0 + e.w / 2 + 2, y0 + 3, e.w / 2 - 5, e.h - 6, 'rgba(190,205,215,0.08)');
        var elP = 0.55 + 0.4 * Math.sin(time * 4 + e.x);
        fillR(x0 + e.w / 2 - 3, y0 - 9, 6, 5, 'rgba(232,190,90,' + elP + ')');
        break;
      }
      case 'exit': break; // 在 drawExit 里画
      default: break;
    }
  }

  function drawExit() {
    var e = exitEnt;
    if (!e) return;
    var x0 = e.x - 32, y0 = 1038;
    fillR(x0 - 4, y0 - 4, 72, 34, '#0c0f12');
    fillR(x0, y0, 64, 26, '#39424a');
    fillR(x0 + 4, y0 + 4, 26, 18, 'rgba(140,170,185,0.28)');
    fillR(x0 + 34, y0 + 4, 26, 18, 'rgba(140,170,185,0.28)');
    fillR(x0 + 30, y0, 4, 26, '#39424a');
    // 鬼域的封条
    fillR(x0 + 2, y0 + 10, 60, 3, 'rgba(170,40,34,0.75)');
    fillR(x0 + 2, y0 + 16, 60, 2, 'rgba(170,40,34,0.5)');
    // 撕裂进度
    if (state && state.tear > 0.01) {
      var k = Math.min(1, state.tear / E.TEAR_TIME);
      ctx.strokeStyle = 'rgba(255,220,160,' + (0.4 + 0.5 * k) + ')';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(e.x - 20, y0 + 2);
      ctx.lineTo(e.x - 6, y0 + 10);
      ctx.lineTo(e.x + 4, y0 + 8);
      ctx.lineTo(e.x + 18, y0 + 16);
      ctx.lineTo(e.x + 26, y0 + 22);
      ctx.stroke();
    }
    // 门楣上的应急灯牌：泛绿的“安全出口”，是这栋黑楼里唯一还在工作的东西
    var pulse = 0.55 + 0.25 * Math.sin(time * 2.5);
    ctx.save();
    var eg2 = ctx.createRadialGradient(e.x, y0 + 10, 3, e.x, y0 + 10, 54);
    eg2.addColorStop(0, 'rgba(86, 210, 157,' + (0.16 * pulse) + ')'); eg2.addColorStop(1, 'rgba(86, 210, 157, 0)');
    ctx.fillStyle = eg2; ctx.beginPath(); ctx.arc(e.x, y0 + 10, 54, 0, Math.PI * 2); ctx.fill();
    fillR(x0 + 10, y0 - 18, 44, 13, '#0a1512');
    fillR(x0 + 11, y0 - 17, 42, 11, 'rgba(31, 92, 70, 0.82)');
    ctx.strokeStyle = 'rgba(131, 221, 176,' + (0.42 * pulse) + ')'; ctx.lineWidth = 1; ctx.strokeRect(x0 + 11.5, y0 - 16.5, 41, 10);
    ctx.font = 'bold 8px "Microsoft YaHei", sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillStyle = 'rgba(198, 245, 215,' + (0.72 + 0.22 * pulse) + ')'; ctx.shadowColor = '#5bd9a1'; ctx.shadowBlur = 7;
    ctx.fillText('安全出口', e.x, y0 - 11);
    ctx.restore();
  }

  // ---------- 鬼影 / 玩家 ----------
  function drawGhostShape(x, y, red, alpha) {
    ctx.save();
    ctx.globalAlpha = alpha === undefined ? 1 : alpha;
    ctx.fillStyle = 'rgba(0,0,0,0.55)';
    ctx.beginPath(); ctx.ellipse(x, y + 12, 13, 5, 0, 0, Math.PI * 2); ctx.fill();
    var body = red ? '#3a110e' : '#07080a';
    fillR(x - 7, y - 6, 6, 18, body);
    fillR(x + 1, y - 6, 6, 18, body);
    fillR(x - 11, y - 34, 22, 30, body);
    ctx.fillStyle = body;
    ctx.beginPath(); ctx.ellipse(x, y - 33, 12, 6, 0, 0, Math.PI * 2); ctx.fill();
    fillR(x - 15, y - 32, 4, 34, body);
    fillR(x + 11, y - 32, 4, 34, body);
    fillR(x - 15, y + 1, 2, 5, body);
    fillR(x - 12, y + 1, 2, 5, body);
    fillR(x + 11, y + 1, 2, 5, body);
    fillR(x + 13, y + 1, 2, 5, body);
    fillR(x - 3, y - 38, 6, 5, body);
    if (red) {
      var g = ctx.createRadialGradient(x, y - 18, 4, x, y - 18, 50);
      g.addColorStop(0, 'rgba(200,40,30,0.34)');
      g.addColorStop(1, 'rgba(120,10,10,0)');
      ctx.fillStyle = g;
      ctx.beginPath(); ctx.arc(x, y - 18, 50, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = 'rgba(255,130,105,0.95)';
      ctx.lineWidth = 1.5;
      ctx.strokeRect(x - 11.5, y - 34.5, 23, 31);
      ctx.strokeRect(x - 15.5, y - 32.5, 4, 34);
      ctx.strokeRect(x + 11.5, y - 32.5, 4, 34);
    }
    ctx.restore();
  }

  function drawPinnedNail(g) {
    if (!(state && state.nailFxT > 0)) {
      var tr = Math.sin(time * 40) * 0.8;
      fillR(g.x - 1.5 + tr, g.y - 46, 3, 56, '#e2e8ec');
      fillR(g.x - 5 + tr, g.y - 50, 10, 4, '#9aa4aa');
      fillR(g.x - 1 + tr, g.y - 40, 2, 44, 'rgba(255,90,70,0.7)');
    }
    if (Math.sin(time * 31) > 0.86) fillR(g.x - 12, g.y - 34, 24, 2, 'rgba(255,110,90,0.5)');
  }

  function drawRopes(g, hi, ox, oy) {
    ox = ox || 0; oy = oy || 0;
    for (var i = 0; i < g.ropes.length; i++) {
      var rp = g.ropes[i];
      var fade = Math.min(1, rp.born / 0.4) * Math.min(1, rp.life / 0.9);
      var sw = Math.sin(time * 2.2 + i) * 2;
      var x = rp.x + ox, y = rp.y + oy;
      if (!hi) {
        ctx.strokeStyle = 'rgba(86,80,76,' + (0.55 * fade) + ')';
        ctx.lineWidth = 2.5;
        ctx.beginPath(); ctx.ellipse(x + sw, y - 8, 12, 17, 0.15, 0, Math.PI * 2); ctx.stroke();
        ctx.fillStyle = 'rgba(0,0,0,' + (0.28 * fade) + ')';
        ctx.beginPath(); ctx.ellipse(x, y + 5, 16, 5, 0, 0, Math.PI * 2); ctx.fill();
      } else {
        ctx.strokeStyle = 'rgba(255,90,70,' + (0.92 * fade) + ')';
        ctx.lineWidth = 2.2;
        ctx.beginPath(); ctx.ellipse(x + sw, y - 8, 13, 18, 0.15, 0, Math.PI * 2); ctx.stroke();
        ctx.strokeStyle = 'rgba(255,90,70,' + (0.32 * fade) + ')';
        ctx.lineWidth = 1.2;
        ctx.beginPath(); ctx.arc(x, y, rp.r, 0, Math.PI * 2); ctx.stroke();
      }
    }
  }

  function drawKuWorld(g) {
    var pinnedLike = (g.mode === 'pinned' || g.mode === 'trapped');
    if (pinnedLike) { drawGhostShape(g.x, g.y, false, 1); drawPinnedNail(g); return; }
    ctx.fillStyle = 'rgba(0,0,0,0.4)';
    ctx.beginPath(); ctx.ellipse(g.x, g.y + 8, 15, 6, 0, 0, Math.PI * 2); ctx.fill();
    // 哭声的雾纹（哭声圈不是硬边：几圈往外荡的浅色波纹）
    if (g.cryOn && g.cryR > 6) {
      for (var i = 0; i < 4; i++) {
        var ph = ((time * 0.55 + i / 4) % 1);
        var rr = g.cryR * ph;
        ctx.strokeStyle = 'rgba(190,200,206,' + (0.2 * (1 - ph)) + ')';
        ctx.lineWidth = 1.6;
        ctx.beginPath(); ctx.arc(g.x, g.y - 10, Math.max(4, rr), 0, Math.PI * 2); ctx.stroke();
      }
    }
    // 身子：披着灰白布、低着头
    var sway = g.cryOn ? Math.sin(time * 9) * 1.6 : Math.sin(time * 1.6) * 0.6;
    fillR(g.x - 13 + sway * 0.5, g.y - 18, 26, 26, '#3b4046');
    fillR(g.x - 10 + sway * 0.6, g.y - 30, 20, 14, '#565c63');
    ctx.fillStyle = '#6a7076';
    ctx.beginPath(); ctx.arc(g.x + sway, g.y - 34, 8, 0, Math.PI * 2); ctx.fill();
    fillR(g.x - 16, g.y - 14, 4, 18, '#3b4046');
    fillR(g.x + 12, g.y - 14, 4, 18, '#3b4046');
    if (g.cryOn) {
      fillR(g.x - 4 + sway, g.y - 31, 1.6, 5, 'rgba(200,220,235,0.75)');
      fillR(g.x + 3 + sway, g.y - 31, 1.6, 4, 'rgba(200,220,235,0.55)');
    }
  }

  function drawShengWorld(g) {
    var pinnedLike = (g.mode === 'pinned' || g.mode === 'trapped');
    if (pinnedLike) { drawGhostShape(g.x, g.y, false, 1); drawPinnedNail(g); return; }
    drawGhostShape(g.x, g.y, false, 1);
    // 从它身上垂出去的细线
    for (var i = 0; i < g.ropes.length; i++) {
      var rp = g.ropes[i];
      var fade = Math.min(1, rp.born / 0.4) * Math.min(1, rp.life / 0.9);
      ctx.strokeStyle = 'rgba(130,120,112,' + (0.32 * fade) + ')';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(g.x, g.y - 30);
      ctx.quadraticCurveTo((g.x + rp.x) / 2, Math.min(g.y, rp.y) - 42, rp.x, rp.y - 24);
      ctx.stroke();
    }
    drawRopes(g, false, 0, 0);
  }

  // 敲门鬼：瘦长的黑影，一只手抬在门前；敲的时候身边荡出一圈一圈的“叩叩”波纹
  function drawQiaoWorld(g) {
    var pinnedLike = (g.mode === 'pinned' || g.mode === 'trapped');
    if (pinnedLike) { drawGhostShape(g.x, g.y, false, 1); drawPinnedNail(g); return; }
    ctx.fillStyle = 'rgba(0,0,0,0.45)';
    ctx.beginPath(); ctx.ellipse(g.x, g.y + 9, 12, 4.5, 0, 0, Math.PI * 2); ctx.fill();
    var sway = g.knockOn ? Math.sin(time * 16) * 1.4 : Math.sin(time * 1.5) * 0.8;
    fillR(g.x - 8, g.y - 12, 6, 20, '#1b1d22');
    fillR(g.x + 2, g.y - 12, 6, 20, '#1b1d22');
    fillR(g.x - 11, g.y - 36, 22, 26, '#24272d');
    fillR(g.x - 11, g.y - 36, 22, 4, 'rgba(255,255,255,0.08)');
    var armUp = g.knockOn ? -18 - Math.abs(Math.sin(time * 13)) * 10 : -8;
    fillR(g.x + 10 + sway * 0.4, g.y - 34, 4, 18, '#24272d');
    fillR(g.x + 10 + sway * 0.4, g.y - 34 + armUp, 6, 6, '#c9c2b4');
    ctx.fillStyle = '#3a3e46';
    ctx.beginPath(); ctx.arc(g.x, g.y - 42, 7, 0, Math.PI * 2); ctx.fill();
    fillR(g.x - 3, g.y - 45, 2, 2, 'rgba(220,60,46,0.75)');
    if (g.knockOn) {
      for (var i = 0; i < 3; i++) {
        var ph = ((time * 1.5 + i / 3) % 1);
        ctx.strokeStyle = 'rgba(225,222,205,' + (0.26 * (1 - ph)) + ')';
        ctx.lineWidth = 1.6;
        ctx.beginPath(); ctx.arc(g.x, g.y - 20, 18 + ph * 90, 0, Math.PI * 2); ctx.stroke();
      }
    }
  }

  // 镜鬼：半透明的水光人形，身边像隔了一层镜面
  function drawJingWorld(g) {
    var pinnedLike = (g.mode === 'pinned' || g.mode === 'trapped');
    if (pinnedLike) { drawGhostShape(g.x, g.y, false, 1); drawPinnedNail(g); return; }
    ctx.fillStyle = 'rgba(0,0,0,0.35)';
    ctx.beginPath(); ctx.ellipse(g.x, g.y + 9, 12, 4.5, 0, 0, Math.PI * 2); ctx.fill();
    var shim = Math.sin(time * 2.6) * 2.2;
    var ag = g.watchT > 0.25 ? 0.62 : 0.4;
    ctx.save();
    ctx.globalAlpha = ag;
    fillR(g.x - 9 + shim, g.y - 14, 6, 21, '#8fa3b0');
    fillR(g.x + 3 + shim, g.y - 14, 6, 21, '#8fa3b0');
    fillR(g.x - 11 + shim, g.y - 38, 22, 26, '#a9bcc8');
    fillR(g.x - 11 + shim, g.y - 38, 22, 5, 'rgba(255,255,255,0.35)');
    ctx.fillStyle = '#c5d6e0';
    ctx.beginPath(); ctx.arc(g.x + shim, g.y - 45, 7.2, 0, Math.PI * 2); ctx.fill();
    ctx.restore();
    // 镜面的竖条高光
    ctx.strokeStyle = 'rgba(200,225,240,' + (0.16 + 0.1 * Math.sin(time * 3.1)) + ')';
    ctx.lineWidth = 1;
    ctx.beginPath(); ctx.ellipse(g.x, g.y - 22, 15, 30, 0, 0, Math.PI * 2); ctx.stroke();
    if (g.watchT > 0.25) {
      ctx.strokeStyle = 'rgba(230,245,255,' + (0.3 + 0.2 * Math.sin(time * 14)) + ')';
      ctx.beginPath(); ctx.moveTo(g.x - 18 + shim, g.y - 48); ctx.lineTo(g.x - 10 + shim, g.y + 6); ctx.stroke();
    }
  }

  // 它这次不一定是“实体”：影子 / 地上的湿痕 / 空气里的杂音
  function drawManifest(g) {
    var m = state.manifest || 'solid';
    if (m === 'shadow') {
      // 一团不成形的黑影，往上飘，没有脸也没有脚
      ctx.fillStyle = 'rgba(4,5,8,0.72)';
      for (var i = 0; i < 5; i++) {
        var ph = time * (0.6 + i * 0.13) + i * 1.7;
        var bx = g.x + Math.sin(ph) * (5 + i * 1.6);
        var by = g.y - 6 - i * 7 + Math.cos(ph * 1.3) * 3 - 6;
        ctx.beginPath(); ctx.ellipse(bx, by, 15 - i * 2.2, 11 - i * 1.4, 0, 0, Math.PI * 2); ctx.fill();
      }
      ctx.fillStyle = 'rgba(0,0,0,0.5)';
      ctx.beginPath(); ctx.ellipse(g.x, g.y + 8, 15, 5, 0, 0, Math.PI * 2); ctx.fill();
      if (Math.sin(time * 7.3) > 0.9) fillR(g.x - 2 + Math.sin(time * 30) * 2, g.y - 30, 2, 6, 'rgba(200,210,215,0.5)');
      return;
    }
    if (m === 'stain') {
      // 地上一块湿痕，会慢慢挪——像有什么东西贴着地面走
      ctx.fillStyle = 'rgba(6,9,11,0.78)';
      var n = 7;
      for (var k = 0; k < n; k++) {
        var a = k * (Math.PI * 2 / n) + Math.sin(time * 0.7 + k) * 0.3;
        var rd = 12 + 6 * Math.sin(time * 1.9 + k * 1.3) + (k % 2 ? 5 : 0);
        ctx.beginPath(); ctx.ellipse(g.x + Math.cos(a) * rd * 0.9, g.y + 2 + Math.sin(a) * rd * 0.45, 10 + (k % 3) * 3, 6 + (k % 2) * 2, a, 0, Math.PI * 2); ctx.fill();
      }
      ctx.fillStyle = 'rgba(150,170,180,' + (0.05 + 0.04 * Math.sin(time * 2.2)) + ')';
      ctx.beginPath(); ctx.ellipse(g.x - 4, g.y - 1, 7, 2.4, 0.3, 0, Math.PI * 2); ctx.fill();
      return;
    }
    if (m === 'noise') {
      // 看不见东西，只有一圈一圈扭动的“杂音”和抖动的小点
      for (var r = 0; r < 3; r++) {
        var pp = ((time * 0.7 + r / 3) % 1);
        ctx.strokeStyle = 'rgba(190,200,205,' + (0.22 * (1 - pp)) + ')';
        ctx.lineWidth = 1.2;
        ctx.beginPath(); ctx.ellipse(g.x, g.y - 12, 8 + pp * 34, 6 + pp * 24, 0, 0, Math.PI * 2); ctx.stroke();
      }
      for (var s = 0; s < 9; s++) {
        var sa = s * 2.399 + time * 0.9;
        var sr = 6 + (s % 4) * 6;
        var sx = g.x + Math.cos(sa) * sr + Math.sin(time * 23 + s) * 2;
        var sy = g.y - 12 + Math.sin(sa * 1.3) * sr * 0.7 + Math.cos(time * 19 + s) * 2;
        ctx.fillStyle = 'rgba(210,220,225,' + (0.25 + 0.3 * Math.abs(Math.sin(time * 9 + s))) + ')';
        ctx.fillRect(sx - 1, sy - 1, 2, 2);
      }
      return;
    }
    // solid：交回给各鬼自己的画法
    return false;
  }

  // 现实里几乎看不见鬼：只有 ① 鬼眼（任何一档；红影，有距离上限）② 红鬼烛点着、它进了烛火 128px 里
  // ③ 白鬼烛 / 鬼镜逼它现形（revealT）④ 握紧柴刀近身看「媒介」⑤ 它被钉住 / 定死时现形。
  // 鬼绳、鬼画本来看着就是“一截绳、一幅画”，所以肉眼算 real。
  var GHOST_REAL_OBJECT = { sheng: 1, guihua: 1, chaidao: 1 };
  // 'real' 肉眼现形 / 'eye' 鬼眼视野里的红影（只在这个距离内）/ 'medium' 持刀看见媒介 / 'none' 看不见
  function ghostSeeModeFor(kind) {
    if (!state) return 'none';
    var g = state.ghost;
    if (state.revealT > 0) return 'real';
    if (state.eyeLevel >= 1) return 'eye';
    if (g && player && E.candleActive(state) && Math.hypot(g.x - player.x, g.y - player.y) <= E.CANDLE_R + 22) return 'real';
    if (state.knifeEquipped) return 'medium';
    if (GHOST_REAL_OBJECT[kind]) return 'real';
    if (g && (g.mode === 'pinned' || g.mode === 'trapped')) return 'real';
    return 'none';
  }
  function ghostSeeMode() { return ghostSeeModeFor(state && state.ghostKind); }

  // 鬼的剪影：老 5 种沿用原画法，新 6 种各画各的（不再共用同一条黑块）
  function drawKindShape(kind, x, y, red, alpha) {
    if (GA && GA.drawFigure) {
      GA.drawFigure(ctx, kind || 'ying', x, y, { red: !!red, alpha: alpha === undefined ? 1 : alpha, g: state && state.ghost, time: time, player: player, severed: (state && state.ghost && state.ghost.severed) || 0 });
      return;
    }
    if (!kind || kind === 'ying' || kind === 'ku' || kind === 'sheng' || kind === 'qiao' || kind === 'jing') { drawGhostShape(x, y, red, alpha); return; }
    ctx.save();
    ctx.globalAlpha = alpha === undefined ? 1 : alpha;
    var body = red ? '#3a110e' : '#07080a';
    var edge = red ? 'rgba(255,90,70,0.55)' : 'rgba(160,170,175,0.22)';
    if (kind === 'guiying') {
      ctx.fillStyle = 'rgba(0,0,0,0.5)'; ctx.beginPath(); ctx.ellipse(x, y + 8, 12, 4, 0, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = body; ctx.beginPath(); ctx.ellipse(x, y - 2, 9, 6, 0.1, 0, Math.PI * 2); ctx.fill();
      ctx.beginPath(); ctx.arc(x - 8, y + 2, 5, 0, Math.PI * 2); ctx.fill();
      fillR(x - 13, y + 2, 5, 3, body); fillR(x + 6, y + 2, 5, 3, body);
      fillR(x - 3, y - 4, 6, 1.4, edge);
    } else if (kind === 'guicha') {
      ctx.fillStyle = 'rgba(0,0,0,0.55)'; ctx.beginPath(); ctx.ellipse(x, y + 10, 14, 5, 0, 0, Math.PI * 2); ctx.fill();
      fillR(x - 8, y - 8, 6, 20, body); fillR(x + 2, y - 8, 6, 20, body);
      fillR(x - 12, y - 40, 24, 34, body);
      ctx.fillStyle = body; ctx.beginPath(); ctx.ellipse(x, y - 42, 11, 7, 0, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = edge; ctx.lineWidth = 1.4;
      ctx.beginPath(); ctx.moveTo(x + 12, y - 30); ctx.quadraticCurveTo(x + 24, y - 16, x + 16, y + 2); ctx.stroke();
      ctx.fillStyle = 'rgba(220,60,50,' + (0.4 + 0.3 * Math.sin(time * 6)) + ')'; ctx.fillRect(x - 4, y - 44, 2, 2); ctx.fillRect(x + 2, y - 44, 2, 2);
    } else if (kind === 'paijian') {
      ctx.fillStyle = body; ctx.beginPath(); ctx.ellipse(x, y - 6, 7, 5, -0.3, 0, Math.PI * 2); ctx.fill();
      fillR(x - 9, y - 9, 4, 9, body); fillR(x - 3, y - 12, 4, 10, body); fillR(x + 2, y - 11, 4, 9, body);
      ctx.strokeStyle = edge; ctx.lineWidth = 1; ctx.beginPath(); ctx.arc(x, y - 7, 10, 0.2, 2.4); ctx.stroke();
    } else if (kind === 'jiaoming') {
      for (var r = 0; r < 3; r++) {
        var rr = 12 + r * 9 + ((time * 22 + r * 8) % 9);
        ctx.strokeStyle = red ? 'rgba(255,90,70,' + (0.5 - r * 0.13) + ')' : 'rgba(190,200,205,' + (0.16 - r * 0.04) + ')';
        ctx.lineWidth = 1.4; ctx.beginPath(); ctx.arc(x, y - 10, rr, -0.9, 0.9); ctx.stroke(); ctx.beginPath(); ctx.arc(x, y - 10, rr, Math.PI - 0.9, Math.PI + 0.9); ctx.stroke();
      }
      ctx.fillStyle = body; ctx.beginPath(); ctx.ellipse(x, y - 12, 5, 7 + Math.sin(time * 9) * 1.2, 0, 0, Math.PI * 2); ctx.fill();
    } else if (kind === 'kesou') {
      for (var k = 0; k < 5; k++) {
        var ox = Math.sin(time * 1.3 + k * 1.9) * 8, oy = Math.cos(time * 1.1 + k * 1.4) * 5;
        ctx.fillStyle = red ? 'rgba(160,40,30,' + (0.35 - k * 0.05) + ')' : 'rgba(30,34,36,' + (0.5 - k * 0.07) + ')';
        ctx.beginPath(); ctx.arc(x + ox, y - 8 + oy, 12 - k * 1.4, 0, Math.PI * 2); ctx.fill();
      }
    } else if (kind === 'guihua') {
      ctx.strokeStyle = red ? 'rgba(210,60,44,0.9)' : 'rgba(120,90,52,0.9)'; ctx.lineWidth = 2;
      ctx.strokeRect(x - 16, y - 34, 32, 26);
      ctx.fillStyle = red ? 'rgba(60,12,10,0.9)' : 'rgba(18,16,14,0.92)'; ctx.fillRect(x - 14, y - 32, 28, 22);
      var bl = 0.5 + 0.5 * Math.sin(time * 2.2);
      ctx.fillStyle = red ? 'rgba(255,120,90,' + bl + ')' : 'rgba(200,190,160,' + (0.35 + 0.3 * bl) + ')';
      ctx.beginPath(); ctx.ellipse(x - 6, y - 22, 3, 1.6, 0, 0, Math.PI * 2); ctx.fill();
      ctx.beginPath(); ctx.ellipse(x + 7, y - 20, 3, 1.6, 0, 0, Math.PI * 2); ctx.fill();
    } else {
      drawGhostShape(x, y, red, alpha);
    }
    ctx.restore();
  }

  // 持刀时才看得见的「媒介」标记：它的形体就是它的媒介，劈这里才会真正伤到它
  function drawKnifeMark(g) {
    if (!state || !state.knifeEquipped) return;
    ctx.save();
    ctx.strokeStyle = 'rgba(228,210,168,' + (0.28 + 0.12 * Math.sin(time * 4)) + ')';
    ctx.lineWidth = 1; ctx.setLineDash([4, 4]);
    ctx.beginPath(); ctx.ellipse(g.x, g.y - 24, 27, 34, 0, 0, Math.PI * 2); ctx.stroke();
    ctx.setLineDash([]);
    for (var kq = 0; kq < 4; kq++) {
      var kx = g.x + (kq % 2 ? 27 : -27), ky = g.y - 24 + (kq > 1 ? 22 : -22);
      ctx.beginPath(); ctx.moveTo(kx - 4, ky); ctx.lineTo(kx + 4, ky); ctx.moveTo(kx, ky - 4); ctx.lineTo(kx, ky + 4); ctx.stroke();
    }
    ctx.font = '600 11px "Songti SC", "SimSun", serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillStyle = 'rgba(8,10,12,0.72)'; ctx.fillRect(g.x - 36, g.y - 76, 72, 16);
    ctx.fillStyle = 'rgba(235,217,178,0.9)'; ctx.fillText('媒 介' + (g.severed ? ' · ' + g.severed + '/3' : ''), g.x, g.y - 68);
    ctx.restore();
  }

  function drawGhostWorld() {
    if (!state) return;
    var g = state.ghost;
    var kind = state.ghostKind;
    var sm = ghostSeeMode();
    var knifeSight = !!state.knifeEquipped && g.mode !== 'vanish' && Math.hypot(player.x - g.x, player.y - g.y) <= 280 && los(player.x, player.y, g.x, g.y);
    // 无头鬼影藏身/借人台走路时，先看到的是那具人台（头被它借走了）
    if (kind === 'ying' && (g.mode === 'hidden' || g.mode === 'stalk') && !knifeSight) {
      if (g.mode === 'stalk') drawMannequin(g.x, g.y - Math.abs(Math.sin(time * 9.5)) * 1.8, false, 0);
      else drawMannequin(g.x, g.y, false, 1);
      return;
    }
    // 追杀 / 起手 / 被制住：真形毕露——但只在你此刻看得见它的时候；看不见的时候，它扑到脸上也只是一片黑
    if (g.mode === 'hunt' || g.mode === 'attack' || g.mode === 'pinned' || g.mode === 'trapped') {
      if (sm === 'none' || sm === 'eye') {
        if (sm === 'none' && state.manifest && state.manifest !== 'solid' && GA.drawManifest(ctx, kind, g.x, g.y, state.manifest, { g: g, time: time, player: player })) { /* 只留一点残迹 */ }
        return;
      }
      if (sm === 'medium' && !knifeSight) return;
      var hjx = g.mode === 'hunt' ? Math.sin(time * 42) * 1.3 : 0, hjy = g.mode === 'hunt' ? Math.cos(time * 37) * 1.1 : 0;
      var ha = Math.atan2(player.y - g.y, player.x - g.x);
      if (g.mode === 'hunt' || g.mode === 'attack') {
        for (var hi = 1; hi <= 3; hi++) {
          ctx.fillStyle = 'rgba(175,35,28,' + (0.14 / hi) + ')';
          ctx.beginPath(); ctx.arc(g.x - Math.cos(ha) * hi * 14, g.y - 17 - Math.sin(ha) * hi * 14, 13 - hi, 0, Math.PI * 2); ctx.fill();
        }
      }
      GA.drawFigure(ctx, kind, g.x + hjx, g.y + hjy, { g: g, time: time, player: player, hunt: g.mode === 'hunt' || g.mode === 'attack', severed: g.severed || 0 });
      if (kind === 'sheng') drawRopes(g, false, 0, 0);
      if (g.mode === 'pinned') drawPinnedNail(g);
      if (g.mode === 'attack' && kind === 'ying') fillR(g.x - 1, g.y - 54, 3, 10, 'rgba(255,80,60,' + (0.5 + 0.5 * Math.sin(time * 30)) + ')');
      if (knifeSight) drawKnifeMark(g);
      return;
    }
    if (g.mode === 'vanish') return;
    // 现实里看不见的鬼（none），或者在鬼眼视野里（eye——由红影去画）：都不画真形；带残迹的只在地上留一点线索
    if (sm === 'none' || sm === 'eye') {
      if (sm === 'none' && state.manifest && state.manifest !== 'solid' && GA.drawManifest(ctx, kind, g.x, g.y, state.manifest, { g: g, time: time, player: player })) {
        if (kind === 'sheng') drawRopes(g, false, 0, 0);
      }
      return;
    }
    // 持刀时：只有近处 + 有视线才现出「媒介」（打准星）；太远、隔墙的看不见
    if (sm === 'medium' && !knifeSight) return;
    GA.drawFigure(ctx, kind, g.x, g.y, { g: g, time: time, player: player, severed: g.severed || 0 });
    if (kind === 'sheng') drawRopes(g, false, 0, 0);
    if (g.mode === 'pinned') drawPinnedNail(g);
    if (knifeSight) drawKnifeMark(g);
  }

  // 柴刀劈中媒介那一瞬的旧铁冷光与黑雾（世界坐标里画，跟着镜头）
  function drawKnifeHitFx() {
    if (!state || state.knifeFxT <= 0 || !state.knifeFx) return;
    var fx = state.knifeFx, k = Math.max(0, Math.min(1, state.knifeFxT / 0.62));
    ctx.save(); ctx.translate(fx.x, fx.y - 24);
    for (var i = 0; i < 7; i++) {
      var a = i * 0.9 + 0.3, r0 = 13 + (1 - k) * 18, r1 = r0 + 17 + (i % 3) * 8;
      ctx.strokeStyle = 'rgba(242,232,207,' + (0.65 * k) + ')'; ctx.lineWidth = i % 2 ? 1.4 : 2.2;
      ctx.beginPath(); ctx.moveTo(Math.cos(a) * r0, Math.sin(a) * r0 * 0.8); ctx.lineTo(Math.cos(a) * r1, Math.sin(a) * r1 * 0.8); ctx.stroke();
    }
    var dg = ctx.createRadialGradient(0, 0, 4, 0, 0, 42);
    dg.addColorStop(0, 'rgba(120,26,20,' + (0.25 * k) + ')'); dg.addColorStop(1, 'rgba(30,5,5,0)');
    ctx.fillStyle = dg; ctx.beginPath(); ctx.arc(0, 0, 42, 0, Math.PI * 2); ctx.fill();
    ctx.restore();
  }

  function drawPlayer() {
    var p = player;
    ctx.fillStyle = 'rgba(0,0,0,0.5)';
    ctx.beginPath(); ctx.ellipse(p.x, p.y + 11, 12, 4.5, 0, 0, Math.PI * 2); ctx.fill();
    var ax = Math.cos(state ? state.aim : -Math.PI / 2), ay = Math.sin(state ? state.aim : -Math.PI / 2);
    // 走路三帧：站立 / 迈左 / 迈右（移动时按节奏轮换）
    var wf = !moving ? '' : (((time * 8) % 2) < 1 ? 'A' : 'B');
    var frames = S.player.down && S.player.downA ? {
      down: S.player['down' + wf] || S.player.down,
      up: S.player['up' + wf] || S.player.up
    } : { down: S.player.down, up: S.player.up };
    var horiz = Math.abs(ax) >= Math.abs(ay);
    var flip = horiz && ax < 0;
    var dy = Math.round(p.y + 11 - 32 + (moving ? Math.sin(time * 16) * 1.2 : Math.sin(time * 1.8) * 0.5));
    var sideSp = frames.down;
    if (horiz) {
      if (flip) {
        ctx.save(); ctx.translate(p.x, 0); ctx.scale(-1, 1); ctx.drawImage(sideSp, -16, dy); ctx.restore();
      } else {
        ctx.drawImage(sideSp, Math.round(p.x - 16), dy);
      }
    } else if (ay < 0) {
      ctx.drawImage(frames.up, Math.round(p.x - 16), dy);
    } else {
      ctx.drawImage(frames.down, Math.round(p.x - 16), dy);
    }
    // 手里提着的：柴刀 / 手电（按朝向甩一点）
    if (state) {
      if (state.items && state.items.knife > 0 && state.knifeEquipped) {
        var ksd = state.knifeSwingDur || 0.42, ksp = state.knifeSwingT > 0 ? 1 - state.knifeSwingT / ksd : 0;
        var kswing = 0;
        if (ksp > 0) kswing = ksp < 0.42 ? (-1.25 + (ksp / 0.42) * 2.0) : (0.75 - ((ksp - 0.42) / 0.58) * 1.45);
        ctx.save(); ctx.translate(p.x + Math.cos(state.aim) * 9, p.y - 5 + Math.sin(state.aim) * 4 + (moving ? Math.sin(time * 16) * 1.0 : 0));
        ctx.rotate(state.aim + 0.42 + kswing);
        fillR(-8, -2.1, 7, 4.2, '#5b3d24'); fillR(-9, -2.1, 2, 4.2, '#332114'); fillR(-7, -1.2, 5, 1.2, '#8a6038');
        fillR(-1, -2.4, 18, 4.8, '#adb8ba'); fillR(16, -2.2, 4, 4.4, '#e6eded'); fillR(0, 0.7, 14, 1.2, '#65747a');
        ctx.restore();
        // 挥刀弧光：只在出刀前半段掠出，不发光，只是一道旧铁冷光
        if (ksp > 0 && ksp < 0.62) {
          var ka = state.aim - 0.95 + ksp * 1.55;
          ctx.save(); ctx.strokeStyle = 'rgba(232,238,230,' + (0.58 * (1 - ksp / 0.62)) + ')'; ctx.lineWidth = 3.2; ctx.lineCap = 'round';
          ctx.beginPath(); ctx.arc(p.x, p.y - 6, 43, ka - 0.52, ka + 0.15); ctx.stroke();
          ctx.strokeStyle = 'rgba(210,190,155,' + (0.25 * (1 - ksp / 0.62)) + ')'; ctx.lineWidth = 1.4;
          ctx.beginPath(); ctx.arc(p.x, p.y - 6, 50, ka - 0.46, ka + 0.1); ctx.stroke(); ctx.restore();
        }
      }
      if (flashOn) {
        ctx.save(); ctx.translate(p.x + 9, p.y - 4 + (moving ? Math.cos(time * 16) * 1.2 : 0)); ctx.rotate(state.aim);
        fillR(0, -1.6, 9, 3.2, '#343b43'); fillR(8, -2.2, 3, 4.4, '#dfe6e8');
        ctx.restore();
      }
    }
    // 朝向指示
    if (state) {
      ctx.strokeStyle = 'rgba(226,220,200,0.42)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(p.x + ax * 14, p.y - 6 + ay * 14);
      ctx.lineTo(p.x + ax * 30, p.y - 6 + ay * 30);
      ctx.stroke();
      ctx.fillStyle = 'rgba(226,220,200,0.6)';
      ctx.fillRect(p.x + ax * 31 - 1.5, p.y - 6 + ay * 31 - 1.5, 3, 3);
      // 红烛：一支手边的烛，火苗随“鬼的强度”窜高、变白、摇晃（不是圆）
      if (E.candleActive(state)) {
        var hot = clamp(E.candleRate(state, ctxObj) / E.candleAttackOf(state), 0, 1);
        var fuel = clamp(state.candleFuel, 0, 1);
        var cxp = p.x + 12, cyp = p.y - 8;
        var fh = (4.5 + 12 * hot) * (0.7 + 0.3 * fuel);
        var sway = Math.sin(time * (8 + 12 * hot)) * (0.6 + 1.8 * hot);
        var flick = 0.82 + 0.18 * Math.sin(time * (17 + 15 * hot));
        // 烛身（被烧得越来越短）
        fillR(cxp - 2.5, cyp - 2, 5, 7 * (0.55 + 0.45 * fuel) + 3, '#b8352e');
        fillR(cxp - 2.5, cyp + 6 * (0.55 + 0.45 * fuel) + 1, 5, 2, '#7a221d');
        // 火光
        var gr = ctx.createRadialGradient(cxp + sway * 0.4, cyp - 3 - fh * 0.55, 0.5, cxp + sway * 0.4, cyp - 3 - fh * 0.55, fh * 2.0 + 8);
        gr.addColorStop(0, hot > 0.3 ? ('rgba(255,248,224,' + (0.85 * flick) + ')') : ('rgba(214,255,228,' + (0.8 * flick) + ')'));
        gr.addColorStop(0.4, hot > 0.3 ? ('rgba(255,' + Math.round(200 + 40 * hot) + ',' + Math.round(120 + 60 * hot) + ',' + (0.5 * flick) + ')') : ('rgba(120,210,150,' + (0.45 * flick) + ')'));
        gr.addColorStop(1, hot > 0.3 ? 'rgba(255,130,50,0)' : 'rgba(70,170,110,0)');
        ctx.fillStyle = gr;
        ctx.beginPath(); ctx.arc(cxp + sway * 0.4, cyp - 3 - fh * 0.55, fh * 2.0 + 8, 0, Math.PI * 2); ctx.fill();
        // 火苗（水滴形：焰心白、外焰橙）
        ctx.fillStyle = hot > 0.55 ? 'rgba(255,225,160,' + flick + ')' : (hot > 0.3 ? 'rgba(255,186,92,' + flick + ')' : 'rgba(168,228,182,' + flick + ')');
        ctx.beginPath();
        ctx.moveTo(cxp + sway * 0.9, cyp - 2 - fh * 1.55);
        ctx.quadraticCurveTo(cxp + 4.6 + sway * 0.3, cyp - 2 - fh * 0.45, cxp, cyp - 1);
        ctx.quadraticCurveTo(cxp - 4.6 + sway * 0.3, cyp - 2 - fh * 0.45, cxp + sway * 0.9, cyp - 2 - fh * 1.55);
        ctx.fill();
        ctx.fillStyle = 'rgba(255,252,240,' + (0.75 * flick) + ')';
        ctx.beginPath();
        ctx.ellipse(cxp + sway * 0.35, cyp - 2 - fh * 0.55, 1.5 + 1.2 * hot, fh * 0.42, 0, 0, Math.PI * 2);
        ctx.fill();
        // 剧烈燃烧：往上喷的大火舌 + 火星
        if (hot > 0.45) {
          for (var lk = 0; lk < 3; lk++) {
            var lx = cxp + (lk - 1) * 4 + sway * 1.4;
            var lh = fh * (0.9 + 0.6 * Math.abs(Math.sin(time * 14 + lk * 2.2 + hot * 4))) * hot;
            var lg = ctx.createRadialGradient(lx, cyp - 3 - fh - lh, 0.5, lx, cyp - 3 - fh - lh, lh * 0.9 + 4);
            lg.addColorStop(0, 'rgba(255,244,205,' + (0.75 * hot) + ')');
            lg.addColorStop(1, 'rgba(255,140,60,0)');
            ctx.fillStyle = lg;
            ctx.beginPath(); ctx.arc(lx, cyp - 3 - fh - lh, lh * 0.9 + 4, 0, Math.PI * 2); ctx.fill();
          }
          for (var sk = 0; sk < Math.round(10 * hot); sk++) {
            var sph = (time * (1.2 + hot) + sk * 0.37) % 1;
            ctx.fillStyle = 'rgba(255,228,160,' + ((1 - sph) * 0.8 * hot) + ')';
            ctx.fillRect(cxp + (sk - 4.5) * 2.4 + Math.sin(time * 6 + sk) * 3, cyp - 8 - fh - sph * (30 + 30 * hot), 1.8, 1.8);
          }
        }
      }
    }
  }

  // ---------- 光照 ----------
  function cutCircle(c, x, y, r, a) {
    var g = c.createRadialGradient(x, y, r * 0.12, x, y, r);
    g.addColorStop(0, 'rgba(0,0,0,' + a + ')');
    g.addColorStop(0.55, 'rgba(0,0,0,' + (a * 0.55) + ')');
    g.addColorStop(1, 'rgba(0,0,0,0)');
    c.fillStyle = g;
    c.beginPath(); c.arc(x, y, r, 0, Math.PI * 2); c.fill();
  }

  function drawLighting(shx, shy, camX, camY) {
    lctx.setTransform(1, 0, 0, 1, 0, 0);
    lctx.globalCompositeOperation = 'source-over';
    lctx.clearRect(0, 0, VW, VH);
    // 白天：很薄的冷色暗罩；夜晚：近黑但保留灯池和脚边的环境光（不再整屏纯黑）；鬼域里＝“里世界”
    var inOther = !!(state && otherWorld());
    var day = !!(state && state.env && state.env.daylight && !inOther);
    lctx.fillStyle = inOther ? 'rgba(48,8,11,0.46)' : (day ? 'rgba(8,13,17,0.03)' : 'rgba(5,9,14,0.895)');
    lctx.fillRect(0, 0, VW, VH);
    var px = player.x - camX + shx, py = player.y - camY + shy;
    if (!state) { ctx.drawImage(lightC, 0, 0); return; }

    // 里世界：没睁鬼眼也没点鬼烛 → 手电不亮（就这样暗红地看着它，别再一片漆黑了）
    var blind = state.disorient && state.eyeLevel === 0 && !E.candleActive(state);
    if (blind) { ctx.drawImage(lightC, 0, 0); return; }

    // 手电：只有一个方向的光锥，被墙/货架挡住就断；鬼靠近时会闪/灭；鬼域笼罩时手电不亮
    if (flashOn && flashPow > 0.02 && !state.disorient) {
      var ang = state.aim;
      var half = 0.43; // 略宽的光锥：仍会被墙/机器截断，但不再只照亮一条缝
      var range = 400 * (0.5 + 0.5 * flashPow);
      var rays = 38;
      lctx.globalCompositeOperation = 'destination-out';
      lctx.beginPath();
      lctx.moveTo(px, py - 4);
      for (var i = 0; i <= rays; i++) {
        var a = ang - half + (2 * half) * (i / rays);
        var dxr = Math.cos(a), dyr = Math.sin(a);
        var distR = 0;
        while (distR < range) {
          var nx = player.x + dxr * (distR + 8), ny = player.y - 4 + dyr * (distR + 8);
          if (blockedC(nx, ny, 2)) break;
          distR += 8;
        }
        lctx.lineTo(px + dxr * distR, py - 4 + dyr * distR);
      }
      lctx.closePath();
      var pw = 0.35 + 0.65 * flashPow;
      var grad = lctx.createRadialGradient(px, py - 4, 14, px, py - 4, Math.max(40, range));
      grad.addColorStop(0, 'rgba(0,0,0,' + (0.985 * pw) + ')');
      grad.addColorStop(0.62, 'rgba(0,0,0,' + (0.9 * pw) + ')');
      grad.addColorStop(1, 'rgba(0,0,0,' + (0.42 * pw) + ')');
      lctx.fillStyle = grad;
      lctx.fill();
    }

    lctx.globalCompositeOperation = 'destination-out';
    // 顶灯真的照亮地面：在光照蒙版上抠出暖色灯池（断电异变时全部熄灭）
    if (!(state.env && state.env.mut === 'power')) {
      for (var li2 = 0; li2 < lampList.length; li2++) {
        var lp2 = lampList[li2];
        var lsx = lp2.x - camX + shx, lsy = lp2.y - camY + shy;
        if (lsx < -lp2.r || lsx > VW + lp2.r || lsy < -lp2.r || lsy > VH + lp2.r) continue;
        cutCircle(lctx, lsx, lsy, lp2.r * 0.94, (day ? 0.26 : 0.48) * lampFlicker(lp2));
      }
    }
    // 脚边一圈很弱的反射光：让玩家在夜里看得清自己与近身轮廓，远处仍然是黑的
    cutCircle(lctx, px, py, 96, day ? 0.15 : 0.64);

    // 鬼眼：自己周围的一圈视界
    if (state.eyeLevel > 0) {
      cutCircle(lctx, px, py, state.eyeLevel >= 2 ? 140 : 126, 0.72);
    }

    // 红鬼烛：点燃瞬间扩开；没鬼时火光小，鬼靠近/起手时火光变亮变大
    if (E.candleActive(state)) {
      var cHot = clamp(E.candleRate(state, ctxObj) / E.candleAttackOf(state), 0, 1);
      var cEl = igniteT >= 0 ? (time - igniteT) : 9;
      var ck = Math.min(1, cEl / 0.35) * (0.85 + 0.15 * Math.sin(time * (13 + 14 * cHot)));
      cutCircle(lctx, px, py, E.CANDLE_R * Math.max(0.15, ck) * (0.93 + 0.12 * cHot), 0.95);
    }
    lctx.globalCompositeOperation = 'source-over';
    ctx.drawImage(lightC, 0, 0);
  }

  // ---------- 光照之后：鬼眼视野 / 警告 ----------
  function drawAfterLight(shx, shy, camX, camY) {
    if (!state || !player) return;
    drawLampPools(camX, camY);   // 各房间顶灯投下的暖黄光池（有几盏接触不良）
    // 目击弹幕：谁被带走了（往上飘、淡出）
    for (var fy9 = 0; fy9 < flyTexts.length; fy9++) {
      var ft9 = flyTexts[fy9];
      var fa = Math.min(1, (2.4 - ft9.t) / 0.6);
      ctx.save();
      ctx.font = '13px "Songti SC", "SimSun", serif';
      ctx.textAlign = 'center';
      ctx.fillStyle = 'rgba(8,10,12,0.7)';
      var fw = ctx.measureText(ft9.text).width + 14;
      var fx9 = ft9.x - camX + shx, fyY = ft9.y - camY + shy - ft9.t * 16;
      ctx.fillRect(fx9 - fw / 2, fyY - 13, fw, 19);
      ctx.fillStyle = 'rgba(230,220,200,' + (0.9 * fa) + ')';
      ctx.fillText(ft9.text, fx9, fyY + 1);
      ctx.restore();
    }
    // 幸存者求救：隔一阵远处有手电光晃一下
    if (state.env && state.env.mut === 'help') {
      var hp2 = (time % 11);
      if (hp2 < 1.1) {
        var hseed = Math.floor(time / 11);
        var hx9 = (hseed * 733 + 260) % VW, hy9 = 90 + ((hseed * 337) % 300);
        var hg9 = ctx.createRadialGradient(hx9, hy9, 2, hx9, hy9, 58);
        var ha9 = Math.sin(hp2 / 1.1 * Math.PI);
        hg9.addColorStop(0, 'rgba(255,240,200,' + (0.5 * ha9) + ')');
        hg9.addColorStop(1, 'rgba(255,240,200,0)');
        ctx.fillStyle = hg9; ctx.beginPath(); ctx.arc(hx9, hy9, 58, 0, Math.PI * 2); ctx.fill();
      }
    }
    var g = state.ghost;
    var gsx = g.x - camX + shx, gsy = g.y - camY + shy;
    var px = player.x - camX + shx, py = player.y - camY + shy;

    // 里世界（鬼域）：暗红滤镜 + 往上飘的灰烬 + 偶尔一条横向撕裂；它就在这片红里隐约站着
    if (otherWorld()) {
      ctx.fillStyle = 'rgba(120,10,12,' + (0.10 + 0.04 * Math.sin(time * 2.6)) + ')';
      ctx.fillRect(0, 0, VW, VH);
      for (var oi = 0; oi < 26; oi++) {
        var oph = ((time * (0.06 + oi * 0.004) + oi * 0.137) % 1);
        var ox = (oi * 173 + Math.sin(time * 0.7 + oi) * 30 + VW * 2) % VW;
        var oy = VH - oph * (VH + 40);
        ctx.fillStyle = 'rgba(210,80,60,' + (0.10 + 0.14 * (1 - oph)) + ')';
        ctx.fillRect(ox, oy, 1.6 + (oi % 3), 1.6 + (oi % 2));
      }
      if (Math.sin(time * 1.3) > 0.96) fillR(0, Math.floor((time * 917) % VH), VW, 2, 'rgba(255,90,70,0.18)');
      if (g.mode !== 'pinned' && g.mode !== 'trapped') GA.drawFigure(ctx, state.ghostKind, gsx, gsy, { red: true, alpha: 0.22 + 0.08 * Math.sin(time * 4), g: g, time: time, player: player, severed: g.severed || 0 });
    } else if (state.revealT > 0) {
      // 鬼镜照出来的：无视距离看见它（8 秒）
      GA.drawFigure(ctx, state.ghostKind, gsx, gsy, { red: true, alpha: 0.85, g: g, time: time, player: player, severed: g.severed || 0 });
    }
    // 看不见它的时候：红鬼烛的烛火一歪、脚边水洼一圈圈涟漪——它在附近
    if (ghostSeeMode() === 'none' || ghostSeeMode() === 'eye') {
      var gd2 = Math.hypot(g.x - player.x, g.y - player.y);
      if (E.candleActive(state) && gd2 < E.CANDLE_R + 70) {
        for (var ri2 = 0; ri2 < 3; ri2++) {
          var rp2 = ((time * 0.9 + ri2 * 0.33) % 1);
          ctx.strokeStyle = 'rgba(190,215,200,' + (0.22 * (1 - rp2)) + ')';
          ctx.lineWidth = 1.2;
          ctx.beginPath(); ctx.ellipse(gsx, gsy + 8, 10 + rp2 * 26, 4 + rp2 * 10, 0, 0, Math.PI * 2); ctx.stroke();
        }
      }
    }
    // 铜钱落点：它正被引过去看
    if (state.decoyT > 0) {
      var dcx = state.decoyX - camX + shx, dcy = state.decoyY - camY + shy;
      ctx.strokeStyle = 'rgba(226,190,120,' + (0.35 + 0.25 * Math.sin(time * 9)) + ')';
      ctx.lineWidth = 1.4;
      ctx.beginPath(); ctx.arc(dcx, dcy, 16 + 4 * Math.sin(time * 5), 0, Math.PI * 2); ctx.stroke();
      fillR(dcx - 3, dcy - 3, 6, 6, '#c9a85a');
    }
    // 血衣披着：身上泛一层灰白
    if (state.cloakT > 0) {
      ctx.fillStyle = 'rgba(220,220,210,' + (0.10 + 0.04 * Math.sin(time * 5)) + ')';
      ctx.beginPath(); ctx.arc(px, py - 8, 22, 0, Math.PI * 2); ctx.fill();
    }

    if (state.eyeLevel > 0) {
      var eLv = state.eyeLevel;
      ctx.fillStyle = 'rgba(140,18,18,' + (0.06 + 0.02 * eLv) + ')';
      ctx.fillRect(0, 0, VW, VH);

      // 左眼光点
      var eg = ctx.createRadialGradient(px + 6, py - 8, 1, px + 6, py - 8, 24);
      eg.addColorStop(0, 'rgba(255,120,90,0.85)');
      eg.addColorStop(0.4, 'rgba(220,40,30,0.5)');
      eg.addColorStop(1, 'rgba(140,10,10,0)');
      ctx.fillStyle = eg;
      ctx.beginPath(); ctx.arc(px + 6, py - 8, 24, 0, Math.PI * 2); ctx.fill();

      // ===== 鬼眼叠加：叠了几重就在身周睁着几只小猩红眼（从左往上排开），每叠一只弹一下 =====
      var stN = Math.min(8, eLv);
      for (var sk = 1; sk <= stN; sk++) {
        var ska = -Math.PI * 0.5 - (sk - 1) * 0.66;
        var skr = 24 + sk * 1.4;
        var skx = px + Math.cos(ska) * skr, sky = py - 10 + Math.sin(ska) * skr;
        var popK = eyePopT[sk] > 0 ? (eyePopT[sk] / 0.35) : 0;
        var skS = 1 + popK * 0.9;
        ctx.save();
        ctx.fillStyle = 'rgba(18,3,4,0.9)';
        ctx.beginPath(); ctx.ellipse(skx, sky, 5.4 * skS, 3.1 * skS, 0, 0, Math.PI * 2); ctx.fill();
        ctx.fillStyle = 'rgba(255,64,48,' + (0.8 + 0.2 * Math.sin(time * 8 + sk * 1.7)) + ')';
        ctx.beginPath(); ctx.arc(skx, sky, 1.75 * skS, 0, Math.PI * 2); ctx.fill();
        if (popK > 0) {
          ctx.strokeStyle = 'rgba(255,110,80,' + (0.7 * popK) + ')'; ctx.lineWidth = 1.4;
          ctx.beginPath(); ctx.arc(skx, sky, 10 + (1 - popK) * 20, 0, Math.PI * 2); ctx.stroke();
        }
        ctx.restore();
      }
      // 鬼域也是一层压一层：叠了几重就多画几圈红环
      for (var rk = 2; rk <= stN; rk++) {
        ctx.strokeStyle = 'rgba(255,86,64,' + (0.045 + 0.035 * rk) + ')';
        ctx.lineWidth = 1.2;
        ctx.beginPath(); ctx.arc(px, py, 46 + rk * 22 + Math.sin(time * 2 + rk) * 2, 0, Math.PI * 2); ctx.stroke();
      }
      // 每叠一只飘一句「二重 · 鬼眼」
      for (var sfi2 = 0; sfi2 < stackFx.length; sfi2++) {
        var sfx2 = stackFx[sfi2], fa2 = Math.max(0, 1 - sfx2.t / 1.0);
        ctx.save();
        ctx.font = 'bold 16px "Songti SC", "SimSun", serif';
        ctx.textAlign = 'center';
        var sft = ['', '一重', '二重', '三重', '四重', '五重', '六重', '七重', '八重'][sfx2.lv] + ' · 鬼眼';
        var sfw = ctx.measureText(sft).width + 14;
        ctx.fillStyle = 'rgba(8,4,4,' + (0.55 * fa2) + ')';
        ctx.fillRect(px - sfw / 2, py - 62 - sfx2.t * 22 - 14, sfw, 20);
        ctx.fillStyle = 'rgba(255,120,92,' + fa2 + ')';
        ctx.fillText(sft, px, py - 62 - sfx2.t * 22);
        ctx.restore();
      }

      // 它在哪：红影真身——但鬼眼也就看得清眼前这么远（一档 150 / 二档 240 / 三档全看清），
      // 想找它得自己一间间房摸过去，没有“屏幕外红箭头”指路了
      var gDist = Math.sqrt((player.x - g.x) * (player.x - g.x) + (player.y - g.y) * (player.y - g.y));
      var gVis = (E.EYE_LEVELS[eLv] && E.EYE_LEVELS[eLv].seeR) || (eLv >= 3 ? 99999 : (eLv === 2 ? 260 : 170));
      var gSeen = gDist <= gVis || g.mode === 'pinned' || g.mode === 'trapped';
      var gInfo = E.GHOSTS[state.ghostKind] || {};
      if (gSeen && gInfo.bodiless && g.mode !== 'pinned' && g.mode !== 'trapped') {
        // 鬼入侵：鬼眼一开，红光盖不到的那一小块漆黑盲区里就会浮出它——无论一档还是三档
        var br = 26 + 4 * Math.sin(time * 4);
        var bg = ctx.createRadialGradient(gsx, gsy - 8, 2, gsx, gsy - 8, br * 1.8);
        bg.addColorStop(0, 'rgba(0,0,0,0.96)'); bg.addColorStop(0.55, 'rgba(0,0,0,0.82)'); bg.addColorStop(1, 'rgba(0,0,0,0)');
        ctx.fillStyle = bg; ctx.beginPath(); ctx.arc(gsx, gsy - 8, br * 1.8, 0, Math.PI * 2); ctx.fill();
        ctx.strokeStyle = 'rgba(255,70,60,' + (0.33 + 0.2 * Math.sin(time * 5)) + ')'; ctx.lineWidth = 1.2;
        ctx.beginPath(); ctx.arc(gsx, gsy - 8, br, 0, Math.PI * 2); ctx.stroke();
        // 无实体不是“没有样子”：鬼眼下，黑影里会浮出它此刻借来的形（不断变幻的人影 / 尘雾 / 画框）
        if (g.mode !== 'vanish') GA.drawFigure(ctx, state.ghostKind, gsx, gsy, { red: true, alpha: 0.92, g: g, time: time, player: player, severed: g.severed || 0 });
      } else if (gSeen) {
        if (g.mode === 'vanish') {
          // 阴影在移动：终点假人发红
          var tg = (g.vanishTarget >= 0 && mannequins[g.vanishTarget]) ? mannequins[g.vanishTarget] : null;
          if (tg && Math.hypot(tg.x - player.x, tg.y - player.y) <= gVis) {
            var tx = tg.x - camX + shx;
            var ty = tg.y - camY + shy;
            var pr = 0.5 + 0.4 * Math.sin(time * 14);
            var mg = ctx.createRadialGradient(tx, ty - 16, 2, tx, ty - 16, 40);
            mg.addColorStop(0, 'rgba(255,90,70,' + (0.65 * pr) + ')');
            mg.addColorStop(1, 'rgba(160,20,20,0)');
            ctx.fillStyle = mg;
            ctx.beginPath(); ctx.arc(tx, ty - 16, 40, 0, Math.PI * 2); ctx.fill();
          }
        } else if (g.mode === 'trapped') {
          // 被鬼域凝缩钉死：挣扎的红影
          var jx = Math.sin(time * 46) * 1.6, jy = Math.cos(time * 39) * 1.2;
          GA.drawFigure(ctx, state.ghostKind, gsx + jx, gsy + jy, { red: true, alpha: 1, g: g, time: time, player: player, severed: g.severed || 0 });
        } else {
          drawKindShape(state.ghostKind, gsx, gsy, true, g.mode === 'pinned' ? 0.95 : 1);
        }
        // 鬼绳：红线绳套（鬼眼里才发红，也得走近才看得见）；哭坟鬼：哭声圈的边界
        if (state.ghostKind === 'sheng') drawRopes(g, true, -camX + shx, -camY + shy);
        if (state.ghostKind === 'ku' && g.cryOn && g.cryR > 4) {
          ctx.strokeStyle = 'rgba(255,90,70,' + (0.45 + 0.25 * Math.sin(time * 8)) + ')';
          ctx.lineWidth = 1.6;
          ctx.beginPath(); ctx.arc(gsx, gsy - 10, g.cryR, 0, Math.PI * 2); ctx.stroke();
        }
      }

      // 鬼眼发亮的东西：它的“根”（就在附近 230px 内才会有微光——要自己找）
      for (var i = 0; i < ents.length; i++) {
        var e = ents[i];
        if (e.taken || (e.kind !== 'recover' && e.kind !== 'root' && e.kind !== 'relic')) continue;
        if (Math.hypot(e.x - player.x, e.y - player.y) > 230) continue;
        if (Math.hypot(e.x - player.x, e.y - player.y) > 230) continue;
        var sx = e.x - camX + shx, sy = e.y - camY + shy;
        if (sx < -30 || sx > VW + 30 || sy < -30 || sy > VH + 30) continue;
        var rr = 7 + 2 * Math.sin(time * 6 + e.x);
        var ig = ctx.createRadialGradient(sx, sy, 1, sx, sy, rr * 2);
        ig.addColorStop(0, 'rgba(240,200,120,0.6)');
        ig.addColorStop(1, 'rgba(160,120,40,0)');
        ctx.fillStyle = ig;
        ctx.beginPath(); ctx.arc(sx, sy, rr * 2, 0, Math.PI * 2); ctx.fill();
      }

      // 鬼域：二档「展开」/ 三档「凝缩」
      if (eLv >= 2) {
        var rad = E.EYE_LEVELS[eLv].radius;
        var dg = ctx.createRadialGradient(px, py, rad * 0.5, px, py, rad);
        dg.addColorStop(0, 'rgba(150,20,16,0)');
        dg.addColorStop(0.82, eLv >= 3 ? 'rgba(200,44,32,0.22)' : 'rgba(160,26,20,0.03)');
        dg.addColorStop(0.97, eLv >= 3 ? 'rgba(255,105,80,0.5)' : 'rgba(220,70,55,0.28)');
        dg.addColorStop(1, 'rgba(255,120,95,0)');
        ctx.fillStyle = dg;
        ctx.beginPath(); ctx.arc(px, py, rad, 0, Math.PI * 2); ctx.fill();
        ctx.save();
        ctx.strokeStyle = eLv >= 3 ? 'rgba(255,120,95,0.9)' : 'rgba(220,80,62,0.6)';
        ctx.lineWidth = eLv >= 3 ? 2 : 1.5;
        if (eLv === 2) { ctx.setLineDash([9, 7]); ctx.lineDashOffset = -time * 26; }
        ctx.beginPath(); ctx.arc(px, py, rad, 0, Math.PI * 2); ctx.stroke();
        ctx.restore();
        // 域内飘动的红雾
        for (var q = 0; q < 7; q++) {
          var qa = time * (eLv >= 3 ? 0.9 : 0.5) + q * 0.9;
          var qr = rad * (0.22 + 0.15 * q);
          var qx = px + Math.cos(qa) * qr, qy = py + Math.sin(qa * 1.3) * qr;
          var qg = ctx.createRadialGradient(qx, qy, 1, qx, qy, 26);
          qg.addColorStop(0, 'rgba(180,30,24,0.10)');
          qg.addColorStop(1, 'rgba(120,10,10,0)');
          ctx.fillStyle = qg;
          ctx.beginPath(); ctx.arc(qx, qy, 26, 0, Math.PI * 2); ctx.fill();
        }
      }
    }

    // 它要下手了：屏幕边缘朝它的方向闪红（不需要鬼眼也看得到）
    if (g.mode === 'attack') {
      var a2 = Math.atan2(g.y - player.y, g.x - player.x);
      var ex2 = clamp(VW / 2 + Math.cos(a2) * (VW / 2 - 22), 16, VW - 16);
      var ey2 = clamp(VH / 2 + Math.sin(a2) * (VH / 2 - 22), 16, VH - 16);
      var pa = 0.45 + 0.45 * Math.sin(time * 36);
      ctx.save();
      ctx.translate(ex2, ey2); ctx.rotate(a2);
      ctx.fillStyle = 'rgba(255,70,50,' + pa + ')';
      ctx.beginPath(); ctx.moveTo(16, 0); ctx.lineTo(-8, -9); ctx.lineTo(-3, 0); ctx.lineTo(-8, 9); ctx.closePath(); ctx.fill();
      ctx.restore();
      // 背后逼近的红色脉动
      ctx.fillStyle = 'rgba(140,20,16,' + (0.16 + 0.14 * pa) + ')';
      ctx.fillRect(0, 0, VW, VH);
    }

    // 它正在追杀：屏幕边缘一圈跳动的红
    if (g.mode === 'hunt') {
      var hpp = 0.5 + 0.5 * Math.sin(time * 10);
      var hrg = ctx.createRadialGradient(VW / 2, VH / 2, VH * 0.3, VW / 2, VH / 2, VH * 0.86);
      hrg.addColorStop(0, 'rgba(150,16,14,0)');
      hrg.addColorStop(1, 'rgba(180,22,16,' + (0.2 + 0.2 * hpp) + ')');
      ctx.fillStyle = hrg;
      ctx.fillRect(0, 0, VW, VH);
    }

    // 侵蚀越高，画面边缘越红
    if (state.erosion > 25) {
      var ea = clamp((state.erosion - 25) / 75, 0, 1) * 0.42;
      var rg = ctx.createRadialGradient(VW / 2, VH / 2, VH * 0.32, VW / 2, VH / 2, VH * 0.86);
      rg.addColorStop(0, 'rgba(120,10,10,0)');
      rg.addColorStop(1, 'rgba(150,16,14,' + ea + ')');
      ctx.fillStyle = rg;
      ctx.fillRect(0, 0, VW, VH);
    }

    // 鬼烛护身特效 + 棺材钉钉入特效
    if (E.candleActive(state)) drawCandleFire(px, py);
    drawNailFx(shx, shy, camX, camY);
  }

  // ---------- 红鬼烛：就一簇火散出来的光（不是圆环，也不在周围摆一圈火焰）----------
  // 文火时只是一小团暖光；鬼靠近/起手时火光变亮变大、烛苗窜高、火星变多
  function drawCandleFire(px, py) {
    var rate = E.candleRate(state, ctxObj);                   // 燃料/秒
    var hot = clamp(rate / E.candleAttackOf(state), 0, 1);            // 0 文火慢燃 → 1 猛烈燃烧
    var fuel = clamp(state.candleFuel, 0, 1);
    var R = E.CANDLE_R;
    var fl = 0.9 + 0.1 * Math.sin(time * (6.5 + 9 * hot)) * (0.5 + 0.5 * Math.sin(time * 15.3));
    var sizeF = 0.72 + 0.28 * fuel;                           // 燃料越少，火越小
    var rr = R * sizeF * (0.94 + 0.1 * hot) * fl;

    // 1) 火光：几团叠在一起的暖色光晕（火散出来的范围，边缘不规则，不是几何圆）
    var glows = [[0, 0, 1.0], [0.3, -0.2, 0.74], [-0.26, 0.24, 0.68], [0.06, 0.32, 0.6], [-0.3, -0.18, 0.55]];
    for (var i = 0; i < glows.length; i++) {
      var wx = Math.sin(time * (2.3 + i) + i * 2.1) * 0.08;
      var wy = Math.cos(time * (1.9 + i) + i * 1.3) * 0.08;
      var gxr = px + (glows[i][0] + wx) * rr;
      var gyr = py + (glows[i][1] + wy) * rr;
      var gr = rr * glows[i][2] * (0.94 + 0.08 * Math.sin(time * 6.1 + i));
      var gg = ctx.createRadialGradient(gxr, gyr, gr * 0.1, gxr, gyr, gr);
      var cR = Math.round(150 + 105 * hot), cG = Math.round(222 - 57 * hot), cB = Math.round(168 - 95 * hot);
      gg.addColorStop(0, 'rgba(' + cR + ',' + cG + ',' + cB + ',' + (0.20 + 0.17 * hot) + ')');
      gg.addColorStop(0.55, 'rgba(' + Math.round(cR * 0.9) + ',' + Math.round(cG * 0.82) + ',' + Math.round(cB * 0.8) + ',' + (0.085 + 0.075 * hot) + ')');
      gg.addColorStop(1, 'rgba(' + cR + ',' + cG + ',' + cB + ',0)');
      ctx.fillStyle = gg;
      ctx.beginPath(); ctx.arc(gxr, gyr, gr, 0, Math.PI * 2); ctx.fill();
    }

    // 2) 火星：从烛苗那里往上飘（只有零星几颗，猛烧时变多、飘得更高）
    var em = 4 + Math.round(14 * hot);
    for (var m = 0; m < em; m++) {
      var ph = (time * (0.4 + 0.6 * hot) + m * 0.37) % 1;
      var ex = px + 12 + Math.sin(time * 2.3 + m * 1.9) * (3 + 10 * ph);
      var ey = py - 18 - ph * (18 + 34 * hot);
      var al = (1 - ph) * (0.45 + 0.45 * hot);
      ctx.fillStyle = hot > 0.55 ? 'rgba(255,242,205,' + al + ')' : 'rgba(255,196,110,' + al + ')';
      ctx.fillRect(ex - 1.1, ey - 1.1, 2.2, 2.2);
    }
    // 3) 猛烧时的黑烟：一缕缕往上卷
    if (hot > 0.45) {
      for (var sm2 = 0; sm2 < 5; sm2++) {
        var sp2 = (time * 0.9 + sm2 * 0.23) % 1;
        ctx.fillStyle = 'rgba(22,24,22,' + (0.34 * (1 - sp2) * hot) + ')';
        ctx.beginPath(); ctx.arc(px + 12 + Math.sin(time * 3 + sm2 * 2) * 8, py - 22 - sp2 * 46, 3 + sp2 * 6, 0, Math.PI * 2); ctx.fill();
      }
    }
  }

  // ---------- 棺材钉：飞出 → 钉入 + 冲击环 + 裂纹闪光 ----------
  function drawNailFx(shx, shy, camX, camY) {
    var nfx = state.nailFx;
    if (state.nailFxT <= 0 || !nfx) return;
    var k = 1 - state.nailFxT / 0.55;          // 0 → 1
    var gx = nfx.x - camX + shx, gy = nfx.y - camY + shy;
    var sx = player.x - camX + shx, sy = player.y - camY - 6 + shy;

    if (k < 0.5) {
      // 钉子从你手里飞出去
      var t2 = k / 0.5;
      var fx = sx + (gx - sx) * t2, fy = sy + (gy - 8 - sy) * t2 - Math.sin(t2 * Math.PI) * 14;
      ctx.strokeStyle = 'rgba(232,242,250,' + (0.5 * (1 - t2)) + ')';
      ctx.lineWidth = 1.5;
      ctx.beginPath(); ctx.moveTo(sx, sy); ctx.lineTo(fx, fy); ctx.stroke();
      ctx.save();
      ctx.translate(fx, fy);
      ctx.rotate(nfx.ang + Math.PI / 2);
      ctx.fillStyle = '#eef3f6';
      ctx.fillRect(-1.5, -16, 3, 30);
      ctx.fillStyle = '#9aa4aa';
      ctx.fillRect(-5, -18, 10, 4);
      ctx.restore();
    } else {
      // 钉入：竖着的棺材钉 + 冲击环 + 放射裂纹
      var k2 = (k - 0.5) / 0.5;
      var jx = Math.sin(time * 60) * 1.2 * (1 - k2 * 0.5);
      ctx.save();
      ctx.fillStyle = '#f2f6f8';
      ctx.fillRect(gx - 1.5 + jx, gy - 66, 3, 74);
      ctx.fillStyle = '#aab3b9';
      ctx.fillRect(gx - 6 + jx, gy - 70, 12, 5);
      ctx.fillStyle = 'rgba(255,90,70,0.85)';
      ctx.fillRect(gx - 1 + jx, gy - 60, 2, 62);
      var rr = 16 + 64 * k2;
      ctx.strokeStyle = 'rgba(255,235,200,' + (0.8 * (1 - k2)) + ')';
      ctx.lineWidth = 3 * (1 - k2) + 0.6;
      ctx.beginPath(); ctx.arc(gx, gy - 10, rr, 0, Math.PI * 2); ctx.stroke();
      ctx.strokeStyle = 'rgba(255,90,70,' + (0.7 * (1 - k2)) + ')';
      ctx.lineWidth = 1.5;
      ctx.beginPath(); ctx.arc(gx, gy - 10, rr * 0.62, 0, Math.PI * 2); ctx.stroke();
      ctx.strokeStyle = 'rgba(255,240,215,' + (0.85 * (1 - k2 * 0.7)) + ')';
      ctx.lineWidth = 1;
      for (var i = 0; i < 8; i++) {
        var a = i * Math.PI / 4 + 0.3;
        var r1 = 12, r2 = 22 + 26 * k2;
        ctx.beginPath();
        ctx.moveTo(gx + Math.cos(a) * r1, gy - 8 + Math.sin(a) * r1);
        ctx.lineTo(gx + Math.cos(a) * r2, gy - 8 + Math.sin(a) * r2);
        ctx.stroke();
      }
      ctx.restore();
    }
  }

  // =========================================================================
  // 鬼眼时计演出：克制的旧怀表 / 倒计时时钟
  // 五层起控制时间 → 表盘倒计时；七/八层回溯 → 指针倒转。全画在最终 vctx 上。
  // =========================================================================
  function triggerRewindFx(kind) {
    var big = kind === 'big';
    rewindFx = { type: big ? 'big' : 'self', t: 0, dur: big ? 2.0 : 1.45 };
    elHud.classList.add('fx-cinema');
    A.play(big ? 'clock_rewind_big' : 'clock_rewind_self');
  }

  // 一只旧式黄铜怀表：煤黑表盘、氧化铜边、60 格刻度。没有霓虹、没有光污染。
  function drawAgedWatch(c, cx, cy, R, a) {
    c.save();
    c.fillStyle = 'rgba(0, 0, 0, ' + (0.44 * a) + ')';
    c.beginPath(); c.arc(cx, cy + 3, R + 4, 0, Math.PI * 2); c.fill();
    var face = c.createRadialGradient(cx - R * 0.28, cy - R * 0.32, 2, cx, cy, R);
    face.addColorStop(0, 'rgba(46, 47, 42, ' + (0.97 * a) + ')');
    face.addColorStop(0.55, 'rgba(21, 25, 26, ' + (0.97 * a) + ')');
    face.addColorStop(1, 'rgba(7, 10, 12, ' + (0.98 * a) + ')');
    c.fillStyle = face; c.beginPath(); c.arc(cx, cy, R, 0, Math.PI * 2); c.fill();
    // 铜壳、内圈、压花点
    c.strokeStyle = 'rgba(203, 164, 108, ' + (0.92 * a) + ')'; c.lineWidth = 2.2;
    c.beginPath(); c.arc(cx, cy, R - 1, 0, Math.PI * 2); c.stroke();
    c.strokeStyle = 'rgba(113, 89, 57, ' + (0.9 * a) + ')'; c.lineWidth = 1;
    c.beginPath(); c.arc(cx, cy, R - 6.5, 0, Math.PI * 2); c.stroke();
    c.strokeStyle = 'rgba(217, 180, 121, ' + (0.22 * a) + ')'; c.lineWidth = 1;
    c.beginPath(); c.arc(cx, cy, R - 10, 0, Math.PI * 2); c.stroke();
    // 60 格刻度：五分钟一大格，略长、略亮
    var tickR1 = R - 9.5;
    for (var i = 0; i < 60; i++) {
      var an = i * Math.PI / 30 - Math.PI / 2, major = i % 5 === 0;
      var r2 = tickR1 - (major ? (R > 50 ? 8 : 7) : 3);
      c.strokeStyle = major ? ('rgba(236, 216, 178, ' + (0.76 * a) + ')') : ('rgba(205, 186, 150, ' + (0.34 * a) + ')');
      c.lineWidth = major ? 1.3 : 0.8;
      c.beginPath(); c.moveTo(cx + Math.cos(an) * tickR1, cy + Math.sin(an) * tickR1); c.lineTo(cx + Math.cos(an) * r2, cy + Math.sin(an) * r2); c.stroke();
    }
    // 四个方位的小菱形时标
    for (var q = 0; q < 4; q++) {
      var qa = q * Math.PI / 2 - Math.PI / 2;
      c.save(); c.translate(cx + Math.cos(qa) * (tickR1 - 11), cy + Math.sin(qa) * (tickR1 - 11)); c.rotate(Math.PI / 4);
      c.fillStyle = 'rgba(213, 180, 126, ' + (0.5 * a) + ')'; c.fillRect(-1.4, -1.4, 2.8, 2.8); c.restore();
    }
    c.restore();
  }

  function drawTimeStopFx() {
    if (!state || !player || state.ended || state.eyeLevel < 6 || (state.flags && state.flags.staticBroke)) return;
    var c = vctx, highD = state.diff === 'A' || state.diff === 'S';
    var remain = highD ? Math.max(0, E.STATIC_RESIST_T - (state.staticT || 0)) : 1;
    var a = 0.92;
    var cx = VW / 2, cy = 72, R = 46, frac = highD ? clamp(remain / E.STATIC_RESIST_T, 0, 1) : 1, urgent = highD && remain <= 0.85;
    c.save();
    c.setTransform(1, 0, 0, 1, 0, 0);
    c.globalAlpha = 1; c.globalCompositeOperation = 'source-over';
    // 七层静止鬼域：压冷画面，A/S 级临近挣脱时泛出暗朱砂警示
    if (urgent) c.fillStyle = 'rgba(24, 12, 13, ' + (0.14 * a) + ')';
    else c.fillStyle = 'rgba(8, 15, 18, ' + (0.13 * a) + ')';
    c.fillRect(0, 0, VW, VH);
    var edge = c.createRadialGradient(VW / 2, VH / 2, 170, VW / 2, VH / 2, 560);
    edge.addColorStop(0, 'rgba(2, 7, 10, 0)');
    edge.addColorStop(0.62, 'rgba(2, 7, 10, ' + (0.12 * a) + ')');
    edge.addColorStop(1, 'rgba(1, 5, 8, ' + (0.36 * a) + ')');
    c.fillStyle = edge; c.fillRect(0, 0, VW, VH);
    drawAgedWatch(c, cx, cy, R, a);
    c.save();
    c.lineCap = 'butt';
    c.strokeStyle = 'rgba(132, 107, 71, ' + (0.62 * a) + ')'; c.lineWidth = 2.4;
    c.beginPath(); c.arc(cx, cy, R + 4.5, 0, Math.PI * 2); c.stroke();
    c.strokeStyle = urgent ? ('rgba(196, 94, 76, ' + (0.95 * a) + ')') : ('rgba(221, 186, 124, ' + (0.94 * a) + ')');
    c.lineWidth = 2.8;
    c.beginPath(); c.arc(cx, cy, R + 4.5, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * frac); c.stroke();
    c.fillStyle = urgent ? 'rgba(208, 112, 90, ' + a + ')' : 'rgba(232, 202, 148, ' + a + ')';
    var tip = -Math.PI / 2 + Math.PI * 2 * frac;
    c.save(); c.translate(cx + Math.cos(tip) * (R + 4.5), cy + Math.sin(tip) * (R + 4.5)); c.rotate(tip + Math.PI / 4); c.fillRect(-2, -2, 4, 4); c.restore();
    c.restore();
    var handA = -Math.PI / 2 + (highD ? Math.floor((state.staticT || 0) * 2) : Math.floor(time)) * Math.PI / 30 + 0.42;
    c.strokeStyle = 'rgba(219, 195, 151, ' + (0.62 * a) + ')'; c.lineWidth = 1;
    c.beginPath(); c.moveTo(cx + Math.cos(handA) * 8, cy + Math.sin(handA) * 8); c.lineTo(cx + Math.cos(handA) * (R - 12), cy + Math.sin(handA) * (R - 12)); c.stroke();
    c.fillStyle = 'rgba(206, 168, 109, ' + (0.9 * a) + ')'; c.beginPath(); c.arc(cx, cy, 2.4, 0, Math.PI * 2); c.fill();
    c.textAlign = 'center'; c.textBaseline = 'middle';
    if (highD) {
      c.font = 'bold 21px Georgia, "Times New Roman", serif';
      c.fillStyle = urgent ? ('rgba(238, 182, 155, ' + a + ')') : ('rgba(243, 234, 213, ' + a + ')');
      c.fillText(remain.toFixed(1), cx, cy - 5);
      c.font = '9px "Songti SC", "SimSun", serif'; c.fillStyle = 'rgba(207, 183, 141, ' + (0.85 * a) + ')';
      c.fillText('将破域', cx, cy + 12);
    } else {
      c.font = 'bold 16px "Songti SC", "SimSun", serif';
      c.fillStyle = 'rgba(243, 234, 213, ' + a + ')';
      c.fillText('静 止', cx, cy - 3);
      c.font = '9px "Songti SC", "SimSun", serif'; c.fillStyle = 'rgba(207, 183, 141, ' + (0.8 * a) + ')';
      c.fillText('六层鬼域', cx, cy + 13);
    }
    c.restore();
  }

  function drawRewindFx() {
    if (!rewindFx || !state || !player) return;
    var c = vctx, fx = rewindFx, big = fx.type === 'big', p = clamp(fx.t / fx.dur, 0, 1);
    var a = clamp(p / 0.06, 0, 1) * (1 - clamp((p - 0.86) / 0.14, 0, 1));
    if (a <= 0.0005) return;
    c.save();
    c.setTransform(1, 0, 0, 1, 0, 0);
    c.globalAlpha = 1; c.globalCompositeOperation = 'source-over';
    var back = p;
    if (!big) {
      // 七层「回溯自身」：只退自己。没有全屏压暗、没有鬼域回卷，只有你身上的旧表和你自己的时间倒流。
      var psx = player.x - cam.x, psy = player.y - cam.y;
      // 只围着玩家一圈的浅金余辉与两道收拢的细环
      var sg = c.createRadialGradient(psx, psy - 12, 4, psx, psy - 12, 78);
      sg.addColorStop(0, 'rgba(214,184,124,' + (0.15 * a) + ')');
      sg.addColorStop(0.55, 'rgba(170,142,95,' + (0.06 * a) + ')');
      sg.addColorStop(1, 'rgba(140,115,75,0)');
      c.fillStyle = sg; c.beginPath(); c.arc(psx, psy - 12, 78, 0, Math.PI * 2); c.fill();
      for (var si = 0; si < 2; si++) {
        c.strokeStyle = 'rgba(214,184,130,' + ((0.34 - si * 0.12) * a) + ')'; c.lineWidth = 1.2;
        c.beginPath(); c.arc(psx, psy - 12, 34 + p * 22 + si * 12, 0, Math.PI * 2); c.stroke();
      }
      // 一小截旧表悬在玩家头顶上：比大回溯的表小一半，只属你一人
      var cx = psx, cy = psy - 62, R = 28;
      drawAgedWatch(c, cx, cy, R, a);
      var angHour = -Math.PI / 2 - back * Math.PI * 0.42 + 0.8;
      var angMin = -Math.PI / 2 - back * Math.PI * 1.05 - 0.55;
      var angSec = -Math.PI / 2 - back * Math.PI * 5.4 + 0.18;
      c.save();
      c.strokeStyle = 'rgba(231,216,183,' + (0.94 * a) + ')'; c.lineWidth = 2.2; c.lineCap = 'round';
      c.beginPath(); c.moveTo(cx - Math.cos(angHour) * 4, cy - Math.sin(angHour) * 4); c.lineTo(cx + Math.cos(angHour) * R * 0.43, cy + Math.sin(angHour) * R * 0.43); c.stroke();
      c.lineWidth = 1.7; c.beginPath(); c.moveTo(cx - Math.cos(angMin) * 4, cy - Math.sin(angMin) * 4); c.lineTo(cx + Math.cos(angMin) * R * 0.66, cy + Math.sin(angMin) * R * 0.66); c.stroke();
      c.strokeStyle = 'rgba(186,91,72,' + (0.95 * a) + ')'; c.lineWidth = 1.1;
      c.beginPath(); c.moveTo(cx - Math.cos(angSec) * 4, cy - Math.sin(angSec) * 4); c.lineTo(cx + Math.cos(angSec) * R * 0.79, cy + Math.sin(angSec) * R * 0.79); c.stroke();
      c.fillStyle = 'rgba(203,164,108,' + (0.96 * a) + ')'; c.beginPath(); c.arc(cx, cy, 3, 0, Math.PI * 2); c.fill();
      c.fillStyle = 'rgba(22,24,24,' + (0.95 * a) + ')'; c.beginPath(); c.arc(cx, cy, 1.2, 0, Math.PI * 2); c.fill();
      c.restore();
      c.strokeStyle = 'rgba(213,179,121,' + (0.88 * a) + ')'; c.lineWidth = 2; c.lineCap = 'round';
      c.beginPath(); c.arc(cx, cy, R + 4.5, Math.PI / 2, Math.PI / 2 - Math.PI * 2 * p, true); c.stroke();
      // 时间只在你身上倒流：一缕从胸口往回收的细光
      c.strokeStyle = 'rgba(236,224,196,' + (0.24 * a) + ')'; c.lineWidth = 1;
      c.beginPath(); c.moveTo(psx, psy - 26); c.quadraticCurveTo(psx + 26, psy - 62, psx + 6, psy - 94); c.stroke();
      c.font = '600 13px "Songti SC", "SimSun", serif'; c.textAlign = 'center'; c.textBaseline = 'middle';
      c.fillStyle = 'rgba(233,218,186,' + (0.92 * a) + ')';
      c.shadowColor = 'rgba(0,0,0,0.85)'; c.shadowBlur = 4;
      c.fillText('回 溯 自 身 · 只退回你自己', VW / 2, 34);
      c.shadowBlur = 0;
    } else {
      // 八层「大回溯」：整层退回六十秒前。整块画面被旧胶片似的暗色压住，巨大旧表占满中央，
      // 画面带着几层倒退残像；这道表不是只照你，是把整座厂区一起拨回去。
      c.fillStyle = 'rgba(10, 8, 6, ' + (0.38 * a) + ')';
      c.fillRect(0, 0, VW, VH);
      var ve = c.createRadialGradient(VW / 2, VH / 2, 150, VW / 2, VH / 2, 590);
      ve.addColorStop(0, 'rgba(8, 6, 4, 0)');
      ve.addColorStop(0.6, 'rgba(8, 6, 4, ' + (0.2 * a) + ')');
      ve.addColorStop(1, 'rgba(3, 2, 2, ' + (0.58 * a) + ')');
      c.fillStyle = ve; c.fillRect(0, 0, VW, VH);
      // 旧胶片的横向拖影：整幅场景向左/右轻轻拖出三层残像，让人明白“回去的不只是你”
      if (sceneC) {
        c.save();
        c.globalCompositeOperation = 'lighter';
        for (var ei = 1; ei <= 3; ei++) {
          c.globalAlpha = (0.11 - ei * 0.022) * a;
          c.drawImage(sceneC, -ei * 11 * p, 0);
          c.drawImage(sceneC, ei * 8 * p, 0);
        }
        c.restore();
      }
      // 三道向中心收束的旧铜环
      var ccx = VW / 2, ccy = VH / 2 - 4;
      for (var ri = 0; ri < 3; ri++) {
        c.strokeStyle = 'rgba(203,164,108,' + ((0.2 - ri * 0.045) * a) + ')'; c.lineWidth = ri === 0 ? 2.2 : 1.2;
        c.beginPath(); c.arc(ccx, ccy, 150 + ri * 46 - p * 26, 0, Math.PI * 2); c.stroke();
      }
      // 横贯全屏的一道时间裂线，随回溯倒刷
      var ly = VH * (0.14 + 0.72 * ((p * 1.4) % 1));
      var lg = c.createLinearGradient(0, 0, VW, 0);
      lg.addColorStop(0, 'rgba(190,150,95,0)'); lg.addColorStop(0.5, 'rgba(221,195,146,' + (0.28 * a) + ')'); lg.addColorStop(1, 'rgba(190,150,95,0)');
      c.fillStyle = lg; c.fillRect(0, ly, VW, 1.6);
      // 大旧表（半径 82），三针倒走，外沿逆时针回拨
      var cx = VW / 2, cy = VH / 2 - 4, R = 82;
      drawAgedWatch(c, cx, cy, R, a);
      var angHour = -Math.PI / 2 - back * Math.PI * 1.45 + 0.8;
      var angMin = -Math.PI / 2 - back * Math.PI * 4.4 - 0.55;
      var angSec = -Math.PI / 2 - back * Math.PI * 15.5 + 0.18;
      c.save();
      c.shadowColor = 'rgba(0,0,0,0.55)'; c.shadowBlur = 2; c.shadowOffsetY = 1;
      c.strokeStyle = 'rgba(231, 216, 183, ' + (0.94 * a) + ')'; c.lineWidth = 4.4; c.lineCap = 'round';
      c.beginPath(); c.moveTo(cx - Math.cos(angHour) * 10, cy - Math.sin(angHour) * 10); c.lineTo(cx + Math.cos(angHour) * R * 0.43, cy + Math.sin(angHour) * R * 0.43); c.stroke();
      c.lineWidth = 2.7;
      c.beginPath(); c.moveTo(cx - Math.cos(angMin) * 10, cy - Math.sin(angMin) * 10); c.lineTo(cx + Math.cos(angMin) * R * 0.66, cy + Math.sin(angMin) * R * 0.66); c.stroke();
      c.strokeStyle = 'rgba(186, 91, 72, ' + (0.95 * a) + ')'; c.lineWidth = 1.5;
      c.beginPath(); c.moveTo(cx - Math.cos(angSec) * 10, cy - Math.sin(angSec) * 10); c.lineTo(cx + Math.cos(angSec) * R * 0.79, cy + Math.sin(angSec) * R * 0.79); c.stroke();
      c.shadowBlur = 0; c.shadowOffsetY = 0;
      c.fillStyle = 'rgba(203, 164, 108, ' + (0.96 * a) + ')'; c.beginPath(); c.arc(cx, cy, 6.2, 0, Math.PI * 2); c.fill();
      c.fillStyle = 'rgba(22, 24, 24, ' + (0.95 * a) + ')'; c.beginPath(); c.arc(cx, cy, 2.2, 0, Math.PI * 2); c.fill();
      c.restore();
      var ringR = R + 8;
      c.strokeStyle = 'rgba(124, 101, 69, ' + (0.6 * a) + ')'; c.lineWidth = 2.4;
      c.beginPath(); c.arc(cx, cy, ringR, 0, Math.PI * 2); c.stroke();
      c.strokeStyle = 'rgba(182, 103, 83, ' + (0.9 * a) + ')'; c.lineWidth = 2.8; c.lineCap = 'round';
      c.beginPath(); c.arc(cx, cy, ringR, -Math.PI / 2, -Math.PI / 2 - Math.PI * 2 * p * 1.5, true); c.stroke();
      c.font = '600 16px "Songti SC", "SimSun", serif'; c.textAlign = 'center'; c.textBaseline = 'middle';
      c.fillStyle = 'rgba(233,218,186,' + (0.94 * a) + ')'; c.shadowColor = 'rgba(0,0,0,0.9)'; c.shadowBlur = 5;
      c.fillText('大 回 溯 · 整层退回六十秒前', VW / 2, VH - 42);
      c.shadowBlur = 0;
    }
    c.restore();
  }

  // 鬼撞到你：该鬼种专属的全屏袭击演出（GA.drawAttack，画在最终画面上；短、冷、不解释）
  function drawAttackFx() {
    if (!hitFx || !GA || !GA.drawAttack) return;
    try { GA.drawAttack(vctx, hitFx, VW, VH, time); } catch (err) { console.warn('drawAttack failed', err); }
  }

  function drawPost() {
    // 光里的浮尘：只在被照亮的地方显出来（手电锥 / 烛光 / 鬼眼视野 / 白天）
    if (state && player && !state.disorient) {
      var pxs = player.x - Math.round(cam.x), pys = player.y - 4 - Math.round(cam.y);
      var candleOn = E.candleActive(state);
      var day2 = state.env && state.env.daylight;
      for (var mi2 = 0; mi2 < motes.length; mi2++) {
        var mo2 = motes[mi2];
        var mdx = mo2.x - pxs, mdy = mo2.y - pys;
        var md = Math.sqrt(mdx * mdx + mdy * mdy);
        var lit = 0;
        if (state.eyeLevel > 0 && md < 150) lit = 0.9;
        else if (candleOn && md < E.CANDLE_R) lit = 0.7;
        else if (day2 && md < 260) lit = 0.3;
        else if (flashOn && flashPow > 0.3 && md > 10 && md < 330) {
          var da = Math.atan2(mdy, mdx) - state.aim;
          while (da > Math.PI) da -= Math.PI * 2;
          while (da < -Math.PI) da += Math.PI * 2;
          if (Math.abs(da) < 0.34) lit = 0.55 * flashPow;
        }
        if (lit > 0.02) {
          ctx.fillStyle = 'rgba(235,225,200,' + (lit * (0.35 + 0.3 * Math.sin(mo2.ph))) + ')';
          ctx.fillRect(mo2.x, mo2.y, mo2.r, mo2.r);
        }
      }
    }
    // ---------- 氛围：低处游雾、雨丝、断电闪断、濒危/追杀时的压迫暗角 ----------
    if (state && player) {
      var envp = state.env || {}, mutp = envp.mut || 'normal', gmp = state.ghost ? state.ghost.mode : 'idle';
      var fogA = mutp === 'fog' ? 0.2 : (state.disorient ? 0.055 : (envp.daylight ? 0.035 : 0.06));
      if (fogA > 0.004) {
        for (var fi = 0; fi < 3; fi++) {
          var fcx = ((time * (4.5 + fi * 2.4) + fi * 337) % (VW + 420)) - 210;
          var fcy = VH * (0.57 + fi * 0.11) + Math.sin(time * 0.27 + fi * 1.7) * 18;
          var fg = ctx.createRadialGradient(fcx, fcy, 20, fcx, fcy, 280 + fi * 50);
          fg.addColorStop(0, 'rgba(145,165,166,' + fogA + ')');
          fg.addColorStop(0.55, 'rgba(125,145,148,' + (fogA * 0.45) + ')');
          fg.addColorStop(1, 'rgba(120,140,143,0)');
          ctx.fillStyle = fg; ctx.fillRect(0, 0, VW, VH);
        }
      }
      if (mutp === 'rain' && !state.disorient) {
        ctx.save(); ctx.strokeStyle = 'rgba(172,194,202,0.15)'; ctx.lineWidth = 1;
        for (var ri = 0; ri < 42; ri++) {
          var rxr = (ri * 71 + time * (210 + (ri % 3) * 65)) % (VW + 40) - 20;
          var ryr = (ri * 47 + time * (330 + (ri % 4) * 40)) % (VH + 30) - 15;
          ctx.beginPath(); ctx.moveTo(rxr, ryr); ctx.lineTo(rxr - 4.5, ryr + 17 + (ri % 3) * 3); ctx.stroke();
        }
        ctx.restore();
        var wetg = ctx.createLinearGradient(0, VH * 0.55, 0, VH);
        wetg.addColorStop(0, 'rgba(110,140,150,0)'); wetg.addColorStop(1, 'rgba(110,140,150,0.08)');
        ctx.fillStyle = wetg; ctx.fillRect(0, 0, VW, VH);
      }
      if (mutp === 'power') {
        var pq = time % 11.3, pdip = 0;
        if (pq < 0.045) pdip = 0.28; else if (pq < 0.13) pdip = 0.09;
        else if (pq > 6.1 && pq < 6.18) pdip = 0.18; else if (pq > 6.3 && pq < 6.37) pdip = 0.1;
        if (pdip > 0) { ctx.fillStyle = 'rgba(1,2,4,' + pdip + ')'; ctx.fillRect(0, 0, VW, VH); }
      }
      // 黑暗里偶发的一点视神经噪点，不要抢画面
      if (Math.sin(time * 0.43) > 0.985) {
        ctx.fillStyle = 'rgba(185,195,190,0.035)'; ctx.fillRect(0, 0, VW, VH);
      }
      var hpv = state.hp === undefined ? 100 : clamp(state.hp, 0, 100);
      var huntEdge = (gmp === 'hunt' || gmp === 'attack') ? (0.42 + 0.25 * Math.sin(time * 8.5)) : 0;
      var lowEdge = hpv < 45 ? ((1 - hpv / 45) * 0.42 * (0.62 + 0.38 * Math.sin(time * (hpv < 25 ? 7 : 4.2)))) : 0;
      var danger = Math.max(huntEdge, lowEdge);
      if (danger > 0.015) {
        var dgrad = ctx.createRadialGradient(VW / 2, VH / 2, 150, VW / 2, VH / 2, 570);
        dgrad.addColorStop(0, 'rgba(65,4,4,0)');
        dgrad.addColorStop(0.68, 'rgba(65,4,4,' + (0.15 * danger) + ')');
        dgrad.addColorStop(1, 'rgba(26,0,0,' + (0.62 * danger) + ')');
        ctx.fillStyle = dgrad; ctx.fillRect(0, 0, VW, VH);
      }
    }
    ctx.drawImage(vignette, 0, 0);
    ctx.save();
    ctx.globalAlpha = 0.1;
    ctx.translate(-(Math.random() * 128 | 0), -(Math.random() * 128 | 0));
    ctx.fillStyle = noisePat;
    ctx.fillRect(0, 0, VW + 128, VH + 128);
    ctx.restore();
    for (var i = 0; i < flashes.length; i++) {
      var f = flashes[i];
      var k = Math.max(0, f.t / f.max);
      ctx.fillStyle = f.c === 'gold'
        ? 'rgba(226,180,92,' + (0.32 * k) + ')'
        : f.c === 'blood'
          ? 'rgba(150,20,16,' + (0.42 * k) + ')'
          : f.c === 'rule'
            ? 'rgba(170,24,20,' + (0.22 * k) + ')'
            : 'rgba(200,220,230,' + (0.28 * k) + ')';
      ctx.fillRect(0, 0, VW, VH);
    }
    // 进场淡入 / 结束前的黑
    if (fadeT > 0.01) {
      ctx.fillStyle = 'rgba(3,4,6,' + Math.min(1, fadeT) + ')';
      ctx.fillRect(0, 0, VW, VH);
    }
  }

  // ---------- 总渲染 ----------
  function render() {
    if (!FP3D_ON) { if (elGlCanvas && elGlCanvas.style.display !== 'none') elGlCanvas.style.display = 'none'; if (vctx && vctx.canvas.style.background !== '') vctx.canvas.style.background = ''; }
    if (FP_ON && player && MR.FP) {
      var fsh = 0;
      if (shakeT > 0 && shakeDur > 0) fsh = shakeAmp * (shakeT / shakeDur);
      if (state && state.ghost && state.ghost.mode === 'hunt') fsh += 0.6;
      if (A && A.setListener && player) A.setListener(player.x, player.y, fpYaw);
      if (A && A.setCandle) A.setCandle(!!(state && E.candleActive(state)));
      if (A && A.setMusicBox) A.setMusicBox(!!(state && !state.ended && !isPaused() && state.musicT > 0), state ? state.musicT : 0);
      if (state) { if (!state.candleOn && candleOnPrevG && A && A.play) A.play('candle_out'); candleOnPrevG = !!state.candleOn; }
      if (A && A.setVitals && state) A.setVitals((state.hp != null ? state.hp : 100) / (state.maxHp || 100), (state.erosion || 0) / 100);
      // 屏幕级演出强度（给 3D 后处理用）：六层静止 / 重启 / 被袭击
      var fxStop = (state && state.eyeLevel >= 6 && !(state.flags && state.flags.staticBroke)) ? 1 : 0;
      var fxRew = (rewindFx && rewindFx.dur) ? Math.min(1, rewindFx.t / 0.22) : 0;
      var fxAtk = 0;
      if (hitFx && hitFx.dur) fxAtk = hitFx.t < 0.1 ? hitFx.t / 0.1 : Math.max(0, 1 - (hitFx.t - 0.1) / (hitFx.dur - 0.1));
      if (state && state.overlay && !prevOverlayG) camPushT = Math.max(camPushT, 0.9);
      prevOverlayG = !!(state && state.overlay);
      if (state && state.ended && !prevEndedG) camPushT = 1;
      prevEndedG = !!(state && state.ended);
      var fxObj = { stop: fxStop, rewind: fxRew, attack: fxAtk };
      var cRate3 = (E.candleRate && state && ctxObj) ? E.candleRate(state, ctxObj) : 0;
      var cHot3 = (cRate3 > 0 && E.CANDLE_BASE) ? Math.max(0, Math.min(1, (cRate3 / E.CANDLE_BASE - 1) / 3.8)) : 0;
      var fv = {
        player: player, yaw: fpYaw, time: time, state: state, ents: ents, npcs: ctxObj.npcs || [], mannequins: mannequins,
        fx: fxObj, camPush: camPushT, jump: jumpZ, crouch: crouchK, itemSel: itemSel,
        world: world, themeMap: world.themeMap,
        ghost: state.ghost, ghostKind: state.ghostKind, seeMode: ghostSeeMode(),
        eyeLevel: state.eyeLevel, eyePopT: eyePopT, stackFx: stackFx,
        candleOn: E.candleActive(state), candleR: E.CANDLE_R, candleFuel: state.candleFuel, candleHot: cHot3,
        flashOn: flashOn, flashPow: flashPow, flashState: flashState,
        flashHeat: flashHeat, flashClickT: flashClickT, flashSlapT: flashSlapT, darkAdapt: darkAdapt,
        daylight: !!(state.env && state.env.daylight), disorient: !!state.disorient,
        revealT: state.revealT > 0,
        knifeSight: !!(state.knifeEquipped && player && state.ghost && Math.hypot(player.x - state.ghost.x, player.y - state.ghost.y) <= 430),
        shake: [fsh]
      };
      fv.pitch = fpPitch;
      if (FP3D_ON && MR.FP3D) {
        MR.FP3D.render(vctx, fv);
      } else {
        MR.FP.syncDoors(ents);
        MR.FP.render(vctx, fv);
      }
      drawTimeStopFx();
      drawRewindFx();
      drawAttackFx();
      return;
    }
    var shx = 0, shy = 0;
    if (shakeT > 0 && shakeDur > 0) {
      var k = shakeT / shakeDur;
      var a = shakeAmp * k;
      shx = (Math.random() * 2 - 1) * a;
      shy = (Math.random() * 2 - 1) * a;
    }
    // 它正在追杀：画面跟着轻轻发抖
    if (state && state.ghost && state.ghost.mode === 'hunt') {
      shx += (Math.random() * 2 - 1) * 1.7;
      shy += (Math.random() * 2 - 1) * 1.7;
    }
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.fillStyle = '#050608';
    ctx.fillRect(0, 0, VW, VH);
    if (!player) return;

    var camX = Math.round(cam.x), camY = Math.round(cam.y);
    if (!staticC) buildStaticLayer();
    ctx.save();
    ctx.translate(-camX + shx, -camY + shy);
    if (staticC) ctx.drawImage(staticC, 0, 0);
    else { drawTiles(camX, camY); drawRoomNames(camX, camY); }
    // 地上的：脚印、血迹（压在装饰/实体下面）
    for (var pi2 = 0; pi2 < prints.length; pi2++) {
      var pr2 = prints[pi2];
      var pa = 0.26 * (1 - pr2.t / 6);
      ctx.fillStyle = 'rgba(8,10,12,' + pa + ')';
      ctx.beginPath(); ctx.ellipse(pr2.x, pr2.y, 3.4, 2, 0.2, 0, Math.PI * 2); ctx.fill();
    }
    for (var bi4 = 0; bi4 < bloods.length; bi4++) {
      var bl = bloods[bi4];
      var ba = bl.a * Math.max(0.35, 1 - bl.t / 40);
      ctx.fillStyle = 'rgba(96,14,12,' + ba + ')';
      ctx.beginPath(); ctx.ellipse(bl.x, bl.y, bl.r, bl.r * 0.55, bl.x * 0.3, 0, Math.PI * 2); ctx.fill();
    }
    drawEnts(camX, camY);
    drawExit();
    drawGhostWorld();
    drawKnifeHitFx();
    drawPlayer();
    ctx.restore();

    drawLighting(shx, shy, camX, camY);
    drawAfterLight(shx, shy, camX, camY);
    drawPost();
    present();
    drawTimeStopFx();
    drawRewindFx();
    drawAttackFx();
  }

  // ---------- 主循环 ----------
  function loop(ts) {
    if (!last) last = ts;
    var dt = Math.min(0.05, (ts - last) / 1000);
    last = ts;
    try {
      update(dt);
      render();
    } catch (err) {
      console.error(err);
    }
    requestAnimationFrame(loop);
  }

  // 调试 / 自动化测试用
  window.__mrDebug = {
    setYaw: function (v) { fpYaw = v; },
    setPitch: function (v) { fpPitch = v; },
    get: function () { var sms = null; if (state) { sms = {}; for (var ski = 0; ski < E.GHOST_KINDS.length; ski++) sms[E.GHOST_KINDS[ski]] = ghostSeeModeFor(E.GHOST_KINDS[ski]); } return { player: player, state: state, ents: ents, cam: cam, mouse: mouse, mannequins: mannequins, rooms: world.rooms, seed: world.seed, chosenDiff: chosenDiff, selectOpen: selectOpen, selIdx: selIdx, profile: profile, flash: { pow: flashPow, state: flashState, on: flashOn }, qHeld: qDown, qStacking: qStacking, itemSel: itemSel, yaw: fpYaw, pitch: fpPitch, fpLocked: fpLocked, fpOn: FP_ON, fp3d: FP3D_ON, itemCur: elItemCur ? elItemCur.textContent : '', rewindFx: rewindFx ? { type: rewindFx.type, t: rewindFx.t, dur: rewindFx.dur } : null, hitFx: hitFx ? { kind: hitFx.kind, t: hitFx.t, dur: hitFx.dur } : null, hitSeq: (state && state.hitSeq) || 0, seeMode: state ? ghostSeeMode() : null, seeModes: sms, knifeEquipped: !!(state && state.knifeEquipped), knifeHitSeq: (state && state.knifeHitSeq) || 0 }; },
    freeze: function (v) { debugFreeze = !!v; }
  };

  function init() {
    resetWorldEnts();
    fit();
    window.addEventListener('resize', fit);
    bindInput();
    refreshTitleProgress();
    openMenu();          // 打开游戏直接进任务列表（没有“点击开始”的标题页）
    requestAnimationFrame(loop);
  }

  // 找到出口实体（startRun 之前的世界静态数据即可，用来判断 nearExit）
  function resetWorldEnts() {
    for (var i = 0; i < world.ents.length; i++) if (world.ents[i].kind === 'exit') exitEnt = world.ents[i];
  }

  init();
})();
