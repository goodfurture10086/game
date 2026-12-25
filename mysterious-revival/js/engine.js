/* 神秘复苏 · 福仁商场（程序生成 · 调查版）——
   5 种鬼（无头鬼影/哭坟鬼/鬼绳/敲门鬼/镜鬼）+ 隐藏规则（探测/问同行的人/看别人怎么死）+ 每局随机的幸存者 */
window.MR = window.MR || {};

MR.ENGINE = (function () {
  'use strict';

  // ---------- 鬼眼档位：窥视 → 鬼域·展开 → 鬼域·凝缩 ----------
  var EYE_LEVELS = [
    { id: 0, name: '闭眼',            ts: 1,    cost: 0,    radius: 0,   seeR: 0 },
    { id: 1, name: '睁眼 · 窥视',      ts: 0.62, cost: 3.6,  radius: 0,   seeR: 170 },
    { id: 2, name: '鬼域 · 展开',      ts: 0.45, cost: 6.0,  radius: 175, seeR: 260 },
    { id: 3, name: '鬼域 · 凝缩',      ts: 0.30, cost: 9.5,  radius: 104, seeR: 99999 },
    { id: 4, name: '鬼域 · 极限',      ts: 0.20, cost: 12.0, radius: 60 },
    { id: 5, name: '鬼域 · 送走',      ts: 0.16, cost: 18.0, radius: 56 },
    { id: 6, name: '鬼域 · 静止',      ts: 0.04, cost: 20.0, radius: 52 },
    { id: 7, name: '鬼域 · 重启自身',  ts: 0.04, cost: 25.0, radius: 48 },
    { id: 8, name: '鬼域 · 大重启',    ts: 0.04, cost: 32.0, radius: 48 }   // 4~8 层：要先“死机”（融合第二只鬼 或 功勋兑换）才开得出来
  ];
  // 鬼眼「叠加」：按住 Q，每 0.6 秒多睁开一只鬼眼（一重→八重）；叠得越深越强，侵蚀也按叠出来的重数扣
  var LEVEL2_T = 0.6;
  var LEVEL3_T = 1.2;
  var LEVEL4_T = 1.8;
  var LEVEL5_T = 2.4;
  var LEVEL6_T = 3.0;
  var LEVEL7_T = 3.6;
  var LEVEL8_T = 4.2;
  var EYE_LOCK7 = 8;      // 用了七层「重启自身」之后：鬼眼要闭 8 秒才能再睁
  var EYE_LOCK5 = EYE_LOCK7; // 兼容别名
  var EYE_LOCK8 = 15;     // 用了八层「大范围重启」之后：鬼眼要闭 15 秒才能再睁
  var SELF_REWIND_COSTS = [16, 28, 42]; // 七层重启自身完成后自身侵蚀归位目标（16% / 28% / 42%，每局至多 3 次）
  var SELF_REWIND_MAX = SELF_REWIND_COSTS.length;
  var BIG_REWIND_COST = 24;   // 八层大范围重启完成后自身侵蚀归位 24%
  var STATIC_OPEN_COST = 2;   // 启开六层静止鬼域瞬间附加侵蚀代价（降至 2%，从容展开静止鬼域）
  var STATIC_RESIST_T = 18.0; // A 级厉鬼挣脱六层静止鬼域所需秒数（S 级 14.0 秒，充裕操作窗口）
  function staticResistLimit(state) { return (state && state.diff === 'S') ? 14.0 : STATIC_RESIST_T; }

  // ---------- 数值 ----------
  var REGEN = 0.45;
  var MIN_EROSION = 5;
  var INSIGHT_NEED = 2;       // 看透规矩要攒够 2 条凭据（尸检一处 / 一张记录 / 挨打没死 / 鬼镜 / 人皮纸 / 鬼眼盯 0.8 秒）
  var HIT_DMG = 34;
  var WATCH_LIMIT = 2.6;
  var GHOST_SPEED = 132;
  var PIN_TIME = 36;         // 棺材钉压制死机时长（秒；×难度 pin ÷鬼的 hard）——钉中后死机数十秒（C 45s / B 36s / A 27s / S 19.8s）
  var NAIL_RANGE = 92;      // 棺材钉够得着的距离（要睁着鬼眼；而且它得先被定住 / 发僵才扎得进）
  var BOX_RANGE = 78;       // 黄金盒扣下去的距离
  var BOX_HOLD = 0.75;      // 盒子扣下去要按住 0.75 秒：期间它挣开 / 你退开就白扣
  var EYE_CTRL_T = 0;       // 取消免费 5 秒零侵蚀控制时间，高层鬼域实时承受真实侵蚀代价
  var S_PIN_BREAK = 14.0;   // S 级：钉住满 14 秒还没扣盒，才会强行挣开一次
  var CANDLE_R = 144;
  var CANDLE_SECONDS = 150;   // 强化红鬼烛：正常燃烧约 150 秒一支（原 75 秒）
  var CANDLE_BASE = 1 / CANDLE_SECONDS;
  var CANDLE_ATTACK = CANDLE_BASE * 4.8;
  var DISOR_R = 140;
  var TEAR_TIME = 3.0;
  var TEAR_COST = 22;
  var ESCALATE = [60, 120, 180];
  var GRADE_S = 45, GRADE_A = 70;
  var CRY_MAX = 235;           // 哭声圈最大半径
  var CRY_CYCLE = 9.0, CRY_IDLE = 3.6;  // 哭 5.4 秒、歇 3.6 秒
  var KNOCK_T = 2.4;           // 敲门鬼一次敲多久
  var KNOCK_CYCLE0 = 7.5;      // 开局多久后第一次敲
  var JING_SLOW = 30, JING_FAST = 150;  // 镜鬼：没被看时慢慢挪 / 被肉眼看时冲过来
  var JING_WATCH_LIMIT = 1.35; // 用肉眼看它超过这么久 → 它开始追杀
  // 追杀：触发规则后它会直接朝你过来，撑过 huntT 或打断它才算活下来（适当压缩追杀时长与速度，避免无止境贴脸连杀）
  var HUNT_TIME = 7.5, HUNT_SPEED = 176;
  var HUNT_QIAO_T = 8.5, QIAO_HUNT_SPEED = 186, HUNT_STILL_LOSE = 1.05;   // 敲门鬼：站着不动 1 秒甩掉它
  var HUNT_JING_T = 8.0, JING_HUNT_SPEED = 194, HUNT_JING_LOSE = 1.1;     // 镜鬼：移开视线 / 睁鬼眼甩掉它

  // ---------- 鬼域：有的鬼有，有的没有；有的大、有的小（半径 px；0 = 没有鬼域） ----------
  var GHOST_DOMAINS = { ying: 150, ku: 235, sheng: 0, qiao: 280, jing: 190, guiying: 170, guicha: 0, jiaoming: 0, paijian: 0, kesou: 0, guihua: 200, chaidao: 0 };

  // ---------- 难度 / 事件等级：C（低危）→ B → A → S（重大）＝“鬼的强度” ----------
  // 鬼越强：蜡烛烧得越快（candle）；鬼眼要开到更深的档位才压得住它（suppressLv：二档压制 / 三档才行）；
  // 棺材钉钉住的时间越短（pin）；它越快、鬼眼越烧人、鬼域收拢越急、追杀越久、一进来就在鬼域里的概率越大
  var DIFF_ORDER = ['C', 'B', 'A', 'S'];
  var DIFFS = {
    C: { grade: 'C', name: '低危', speed: 0.85, eye: 0.85, escalation: [95, 190, 285], hunt: 0.8,  tempo: 1.25, watch: 1.35, candle: 0.75, suppressLv: 2, seeLv: 1, pin: 1.25, domainChance: 0.15, trapExtra: 0, trapHold: 9,
         desc: '总部定级 C 级。灵异强度偏低，一层鬼眼即可看清真身，鬼烛燃烧慢，二层鬼域即可压制。' },
    B: { grade: 'B', name: '常规', speed: 1.0,  eye: 1.0,  escalation: [75, 150, 225], hunt: 1.0,  tempo: 1.0,  watch: 1.0,  candle: 1.0,  suppressLv: 2, seeLv: 2, pin: 1.0,  domainChance: 0.3, trapExtra: 0, trapHold: 5,
         desc: '总部定级 B 级。一层鬼眼仅见模糊波动，须二层鬼眼才看清真身，棺材钉可压制约 7 秒。' },
    A: { grade: 'A', name: '高危', speed: 1.09, eye: 1.15, escalation: [60, 125, 190], hunt: 1.12, tempo: 0.90, watch: 0.85, candle: 1.35, suppressLv: 3, seeLv: 3, pin: 0.75, domainChance: 0.4, trapExtra: 1, trapHold: 3.2, rage: true,
         desc: '总部定级 A 级。未识破规律前须三层鬼眼看清真身（识破规律后二层即可洞悉），遵守规律即可零耗材周旋；若欲强行关押则须柴刀/镇魂符/六层静止配合。' },
    S: { grade: 'S', name: '重大', speed: 1.18, eye: 1.3,  escalation: [50, 105, 165], hunt: 1.24, tempo: 0.82, watch: 0.75, candle: 1.60, suppressLv: 3, seeLv: 4, pin: 0.55, domainChance: 0.5, trapExtra: 1, trapHold: 2.2, rage: true, breakPin: true,
         desc: '总部最高定级 S 级。未摸清规律前灵异压迫极强（须四层鬼眼看清真身）；一旦看透杀人规律即可凭规避铁律低耗材存活，唯有强行关押才须拼重器与高层鬼域。' }
  };
  function diffOf(state) { return DIFFS[state.diff] || DIFFS.B; }
  function eyeSeeNeed(state) {
    var lv = (diffOf(state || {}).seeLv) || 1;
    // 看透杀人规律后，不再强迫高难副本全程烧 3~4 层鬼眼找鬼：二层即可锁定真身轮廓
    if (state && state.understood) return Math.min(lv, 2);
    return lv;
  }
  // 鬼眼睁到第几层，每秒侵蚀就按那一层扣（越深越快：一档 3.6 → 八档 44，再乘难度系数；已死机减半）
  // 还原原著：鬼眼上限越高（5~8 层），压制低层鬼眼越游刃有余（例如八层驭鬼者开一/二层几乎无负担），高层 6~8 层仍保持重压。
  // ---------- 鬼邮局 1~5 楼信使体系 & 自由驾驭厉鬼拼图 ----------
  var POST_FLOORS = {
    1: { floor: 1, title: '一楼信使', role: '普通人 · 新人信使', letter: 'white', letterName: '白信', maxGhosts: 1, upCost: 60,  runsNeed: 1, desc: '初入鬼邮局的普通人，体内尚无厉鬼。依靠观察杀人规律与基础灵异物完成白信任务，攒够功勋即可驾驭第一只厉鬼并踏上二楼。' },
    2: { floor: 2, title: '二楼信使', role: '初入灵异 · 驾驭者', letter: 'yellow', letterName: '黄信', maxGhosts: 2, upCost: 140, runsNeed: 3, desc: '跨过生死线的二楼信使，可同时驾驭 2 只厉鬼形成体内拼图互抑，开始承接黄信与高危灵异现场。' },
    3: { floor: 3, title: '三楼信使', role: '双鬼平衡 · 资深信使', letter: 'red', letterName: '红信', maxGhosts: 3, upCost: 260, runsNeed: 5, desc: '在邮局红信中活下来的资深驭鬼者，可驾驭 3 只厉鬼，鬼域与副鬼拼图协同压制，直面群鬼绝境。' },
    4: { floor: 4, title: '四楼信使', role: '邮局老手 · 深层鬼域', letter: 'red', letterName: '红 / 黑信', maxGhosts: 4, upCost: 450, runsNeed: 8, desc: '邮局四楼的老怪物，开放全部 4 只厉鬼驾驭上限，足以凭借多鬼死机硬撼 S 级恐怖事件。' },
    5: { floor: 5, title: '五楼信使', role: '邮局掌权者 · 黑信执掌', letter: 'black', letterName: '黑信', maxGhosts: 4, upCost: 0,   runsNeed: 12, desc: '鬼邮局五楼掌权者。多鬼死机彻底平衡，黑信尽在掌控，终结大昌市一切灵异源头。' }
  };
  var CONTROLLABLE_ORDER = ['eye', 'shadow', 'hand', 'blood'];
  var CONTROLLABLE_GHOSTS = {
    eye: {
      id: 'eye', name: '鬼眼', tag: '核心鬼域 · Q/V/R', slot: 'main', minFloor: 1, cost: 40,
      summary: '开启 1~8 层猩红鬼域（窥视/展开/凝缩/缩地/送走/静止/重启）',
      active: 'Q 键短按开关、长按叠层；4 层起 V 键缩地瞬移；7/8 层 R 键重启。',
      passive: '随鬼眼上限推进至 4 层死机与 8 层大重启，鬼眼是驾驭体系的核心支柱。'
    },
    shadow: {
      id: 'shadow', name: '无头鬼影', tag: '拼图拼接 · G 键', slot: 'sub', minFloor: 1, cost: 75,
      summary: '主动拼接躯体回血 + 震退厉鬼；被动潜行提速 + 压制鬼眼侵蚀',
      active: 'G 键发动：拼接残躯立即回复 +24 生命、压低侵蚀并震僵近身厉鬼 2.6 秒。',
      passive: '与鬼眼互抑形成拼图平衡（鬼眼侵蚀 -20%），且潜行与移动步速提升。'
    },
    hand: {
      id: 'hand', name: '鬼手', tag: '正面压制 · G 键', slot: 'sub', minFloor: 2, cost: 95,
      summary: '主动 4.6 秒正面强压制；被动黄金盒加速 + 每局一次致命架挡',
      active: 'G 键发动：朝前方 240px 内厉鬼探出阴冷鬼手，强制压僵 4.6 秒打断追杀（极佳钉/盒窗口）。',
      passive: '黄金盒封锁蓄力时间缩短 35%；每局首次濒死袭击自动触发「鬼手架挡」保命留 25 血并震僵厉鬼 3 秒。'
    },
    blood: {
      id: 'blood', name: '鬼血', tag: '冲刷复苏 · G 键', slot: 'sub', minFloor: 2, cost: 115,
      summary: '主动大幅压侵蚀 + 洗净脚印克柴刀鬼；被动全局减蚀 + 脱战缓回血',
      active: 'G 键发动：鬼血冲刷体内，立即压降 -18% 灵异侵蚀，并洗净湿鞋与全部地面脚印媒介（完克柴刀鬼）。',
      passive: '全局鬼眼耗蚀额外 -22%；非追杀状态下持续缓慢止血回血（+1.6 HP/秒）。'
    }
  };
  function hasOwnedGhost(state, id) {
    return !!(state && Array.isArray(state.ownedGhosts) && state.ownedGhosts.indexOf(id) >= 0);
  }

  function eyeDrain(state, lv) {
    var a = (lv == null) ? ((state && state.eyeLevel) || 0) : lv;
    var l = EYE_LEVELS[a];
    if (!l) return 0;
    var maxLv = (state && state.eyeMax) || 3;
    var masteryK = 1;
    if (maxLv >= 5 && a >= 1 && a <= 8) {
      var M = {
        5: [0, 0.52, 0.68, 0.85, 0.95, 1.0,  1.0,  1.0,  1.0],
        6: [0, 0.35, 0.50, 0.70, 0.85, 0.95, 0.42, 1.0,  1.0],
        7: [0, 0.22, 0.36, 0.55, 0.74, 0.85, 0.33, 0.42, 1.0],
        8: [0, 0.14, 0.24, 0.42, 0.62, 0.76, 0.26, 0.34, 0.40]
      }[Math.min(8, maxLv)];
      if (M && M[a] != null) masteryK = M[a];
    }
    var balMul = (state && state.flags && state.flags.balancedActive && Math.abs(state.balance || 0) <= 30) ? 0.80 : 1;
    var ghostMul = (hasOwnedGhost(state, 'shadow') ? 0.80 : 1) * (hasOwnedGhost(state, 'blood') ? 0.78 : 1);
    return l.cost * diffOf(state || {}).eye * (state && state.fused ? 0.5 : 1) * masteryK * balMul * ghostMul;
  }
  // ---------- 高难复合附加杀人规律（A 级 +1 条 / S 级 +2 条；绝不与主规律矛盾；柴刀劈中可直接斩断使其失灵） ----------
  var SUB_RULES = {
    no_sprint:    { id: 'no_sprint',    name: '禁奔跑', short: '近身切忌疾跑（Shift）', exclude: [] },
    no_light:     { id: 'no_light',     name: '熄灯律', short: '切忌用手电直射厉鬼（按 F 关灯）', exclude: [] },
    no_door:      { id: 'no_door',      name: '忌动声', short: '近身切忌开关门或交互操作', exclude: ['jiaoming'] },
    no_still:     { id: 'no_still',     name: '莫驻足', short: '近身切忌原地久停不动', exclude: ['qiao', 'kesou'] },
    no_eye_stare: { id: 'no_eye_stare', name: '忌对目', short: '肉眼切忌直视厉鬼（开鬼眼免除）', exclude: ['ying', 'guiying', 'jing', 'guihua'] },
    no_back:      { id: 'no_back',      name: '忌露背', short: '近身切忌长时间背对厉鬼', exclude: ['ying', 'guiying', 'paijian', 'jing', 'guihua'] }
  };
  var SUB_RULE_ORDER = ['no_sprint', 'no_light', 'no_door', 'no_still', 'no_eye_stare', 'no_back'];
  function pickSubRules(kind, diff, forceCount) {
    var want = forceCount != null ? forceCount : (diff === 'S' ? 2 : diff === 'A' ? 1 : 0);
    if (want <= 0) return [];
    var cands = [];
    for (var i = 0; i < SUB_RULE_ORDER.length; i++) {
      var sr = SUB_RULES[SUB_RULE_ORDER[i]];
      if (sr.exclude.indexOf(kind) >= 0) continue;
      cands.push(sr);
    }
    for (var j = cands.length - 1; j > 0; j--) {
      var k = Math.floor(Math.random() * (j + 1));
      var tmp = cands[j]; cands[j] = cands[k]; cands[k] = tmp;
    }
    var out = [];
    for (var m = 0; m < want && m < cands.length; m++) {
      out.push({ id: cands[m].id, name: cands[m].name, short: cands[m].short, disabled: false, t: 0, warn: false });
    }
    return out;
  }

  // ---------- 随时间推进的恐怖递增曲线（开局留足调查喘息期，越拖延完不成任务厉鬼越凶：伤害/速度/触发灵敏度/范围全线攀升） ----------
  var TERROR_TIERS = [
    { stage: 0, at: 0,   name: '初期潜伏', triggerMul: 1.00, rangeMul: 1.00, cycleMul: 1.00, dmgMul: 1.00, spdMul: 0.86 },
    { stage: 1, at: 75,  name: '灵异复苏', triggerMul: 1.18, rangeMul: 1.12, cycleMul: 0.88, dmgMul: 1.10, spdMul: 0.96 },
    { stage: 2, at: 150, name: '鬼域压境', triggerMul: 1.42, rangeMul: 1.25, cycleMul: 0.76, dmgMul: 1.22, spdMul: 1.08 },
    { stage: 3, at: 230, name: '死寂失控', triggerMul: 1.72, rangeMul: 1.40, cycleMul: 0.62, dmgMul: 1.36, spdMul: 1.20 },
    { stage: 4, at: 320, name: '绝望深渊', triggerMul: 2.08, rangeMul: 1.56, cycleMul: 0.48, dmgMul: 1.52, spdMul: 1.32 }
  ];
  function terrorInfo(state) {
    if (!state) return TERROR_TIERS[0];
    var el = Math.max(0, (state.t || 0) - (state.ghostT0 || 0));
    var dk = state.diff === 'S' ? 0.72 : state.diff === 'A' ? 0.84 : state.diff === 'B' ? 1.0 : 1.18;
    // 按副本类型微调节奏：勘察/搜救前期更从容；回收单拿到目标物后压迫骤增；守夜单稳定递增
    var mk = state.mission === 'survey' ? 1.18 : (state.mission === 'rescue' ? 1.12 : (state.mission === 'recover' ? ((state.flags && state.flags.gotRecover) ? 0.68 : 1.15) : 1.0));
    var tier = TERROR_TIERS[0];
    for (var i = TERROR_TIERS.length - 1; i >= 0; i--) {
      if (el >= TERROR_TIERS[i].at * dk * mk) { tier = TERROR_TIERS[i]; break; }
    }
    return tier;
  }
  function primaryRuleOff(state) {
    return !!(state && (state.primaryRuleSevered || (state.primaryRuleDisabledT || 0) > 0));
  }

  // 鬼的相对时间倍率（鬼域压制：按鬼眼层数与厉鬼定级动态对抗——能明显拖慢厉鬼逼近与袭击节奏，但绝不超标/免费定死）
  function ghostTimeScale(state) {
    var lv = (state && state.eyeLevel) || 0;
    if (lv <= 0) return 1;
    var dlv = cfgDiffLv(state && state.diff);
    if (lv >= 6) {
      if (dlv >= 3) return (state.flags && state.flags.staticBroke) ? 0.78 : 0.06;
      return 0.04;
    }
    var tbl = dlv <= 1
      ? [1, 0.82, 0.68, 0.56, 0.46, 0.40]
      : dlv === 2
        ? [1, 0.86, 0.74, 0.62, 0.52, 0.46]
        : dlv === 3
          ? [1, 0.92, 0.82, 0.72, 0.62, 0.56]
          : [1, 0.95, 0.86, 0.78, 0.68, 0.62];
    return tbl[lv] != null ? tbl[lv] : 1;
  }
  // 鬼眼体能加持：开启鬼眼时体能受灵异增幅——跑得更快、奔跑体力消耗大幅降低、体力恢复加快
  function eyeMoveBonus(lv) {
    var n = Math.max(0, Math.min(8, lv | 0));
    if (n <= 0) return { speedMul: 1, staDrainMul: 1, staRegenMul: 1 };
    if (n === 1) return { speedMul: 1.14, staDrainMul: 0.55, staRegenMul: 1.25 };
    if (n === 2) return { speedMul: 1.22, staDrainMul: 0.38, staRegenMul: 1.35 };
    if (n === 3) return { speedMul: 1.30, staDrainMul: 0.25, staRegenMul: 1.45 };
    return { speedMul: 1.38, staDrainMul: 0.18, staRegenMul: 1.60 };
  }
  function candleAttackOf(state) { return CANDLE_ATTACK * diffOf(state).candle; }
  // 鬼眼的鬼域压不压得住它：看这一难的鬼需要多深的档位（二档 / 三档）
  function suppressedBy(state, dom) { return !!(dom && dom.inside && dom.lv >= diffOf(state).suppressLv); }

  // ---------- 现场笔记（11 处副本各自专属的现场档案/遗书/记录，绝不穿帮） ----------
  var NOTE_ORDER = ['n1', 'n2', 'n3'];
  var NOTES = {
    n1: { name: '保安值班记录', text: '十月十二日，21:20。总闸没跳，但三楼灯自己灭了。监控雪花里站着一个人，背对着镜头。老陈上去查看，对讲机只响了一声盲音。' },
    n2: { name: '仓库盘点单', text: '服装区试衣假人：昨日清点无头 6 具、完整 12 具。今晚巡楼重数，无头多了一具——可多出来的那颗假人头，我找遍整层都没见着。' },
    n3: { name: '珠宝柜台便签', text: '压在柜底的黄金首饰盒不要动。昨晚停电时，只有那只纯金盒旁边没有结霜。写完这行字，卷帘门外头开始响了。' }
  };
  var SCENE_NOTES = {
    mall: NOTES,
    mill: {
      n1: { name: '夜班交接簿', text: '零点零五分，一车间断电停机。可三号织布机自己又转了起来，梭子来回空打，坯布上沾了一层发黑的机油和湿泥。' },
      n2: { name: '配电房检修单', text: '总闸确实拉死并挂了锁。但配电柜后面一直在滴水，水是冰的，顺着墙根往成品仓库里流。' },
      n3: { name: '门卫室遗留字条', text: '夜班表上今晚只有四个人。下工刷卡记录却打出了五条，第五个工号早在三年前就已经注销。' }
    },
    community: {
      n1: { name: '物业值班记录', text: '七号楼两部电梯昨晚同时停在七层。监控里电梯门自己开了三次，每次里面都空无一人，可轿厢载重报警却响了整整两分钟。' },
      n2: { name: '702 门缝纸条', text: '别去按走廊尽头那扇防盗门。刚才有人在门外学我儿子的声音喊我开门，可我儿子明明在屋里睡着。' },
      n3: { name: '水电抄表单', text: '四楼到七楼公共楼道的水表一夜走了三吨。楼梯间干干净净，只有每级台阶中间印着半只发青的湿脚印。' }
    },
    school: {
      n1: { name: '值日生记录本', text: '晚自习停电后，下课铃自己响了三遍。每次铃声一响，走廊里那串脚步声就会停在教室后门窗外。' },
      n2: { name: '教务处失踪登记', text: '三名留校生在晚十点后失联。书包和手机都留在课桌上，黑板擦得一尘不染，右下角却被人用指甲抠出了两道深痕。' },
      n3: { name: '保安巡校日志', text: '教学楼天井中庭起雾了。手电照过去光柱像是被什么东西吞了一截，雾里隐约站着穿旧校服的人影。' }
    },
    qizhong: {
      n1: { name: '高三(7)班点名簿', text: '这页名单最后一栏多了一个用黑墨水反复描粗的名字。把纸对着灯光看，那名字下面还压着更旧的字迹。' },
      n2: { name: '宿管阿姨留言', text: '昨晚十一点半教学楼明明锁了铁门，可二楼走廊一直有敲门声，咚、咚、咚，隔几分钟换一间教室。' },
      n3: { name: '撕下的草稿纸', text: '千万别回头，也别应声。刚才广播里念到我名字的时候，前排的周凯答应了一声，下一秒他座位就空了。' }
    },
    hospital: {
      n1: { name: '夜班护士交接本', text: '三病区夜间巡房记录异常：304 床病人已在傍晚转院，可凌晨一点呼叫铃亮了两次，病床单上有刚压出来的深印。' },
      n2: { name: '太平间温控日志', text: '冷库温度骤降至零下十二度，压缩机其实早已断电。走廊广播反复卡在半句话里，怎么拔电源都关不掉。' },
      n3: { name: '值班医生病历夹', text: '急诊送来的三名昏迷者均无致命外伤，皮肤却呈现死后六小时才有的尸斑。不要把灯关掉，也不要单独走进暗廊。' }
    },
    hotel: {
      n1: { name: '前台入住登记表', text: '404 房一直锁着没对外开过。可今晚十点系统自动刷出一条退房记录，退回来的房卡冰得刺手。' },
      n2: { name: '保洁推车便签', text: '三楼地毯尽头那块暗红污渍洗不掉，越擦面积越大。走廊的声控灯坏了，没人走路的时候反而一盏接一盏自己亮起来。' },
      n3: { name: '撕碎的客房信笺', text: '不要去照卫生间那面半身镜。我低头洗了把脸，再抬头时镜子里的我并没有跟着抬头。' }
    },
    funeral: {
      n1: { name: '火化车间登记表', text: '三号炉昨晚根本没有排班，可炉门缝里往外渗着冷风，骨灰堂里摆着的几只瓷坛全都自己转了半圈，朝向大门。' },
      n2: { name: '入殓师工作笔记', text: '今天送来的无名尸脸色太白，白布盖上去不到十分钟就浸透了黑水。告别厅温度低得反常，连蜡烛火苗都直挺挺的。' },
      n3: { name: '值班室撕页', text: '后半夜千万别听见哭声就过去看。大厅里今天根本没有家属守灵。' }
    },
    subway: {
      n1: { name: '行车调度记录', text: '三号线末班车已于 23:10 回库。但零点零二分隧道风压骤变，站台屏蔽门自己弹开，进站的是一列没有车灯的空车。' },
      n2: { name: '站务员巡站单', text: '换乘通道监控中断前最后一帧，隧道口站着一道瘦长黑影，站台广播开始循环播放早已停用的旧站名。' },
      n3: { name: '失物招领登记', text: '从站台长椅下拾获一部屏幕碎裂的手机，相册里全是同一张黑漆漆的隧道口照片，每张照片里那道影子都离镜头更近一步。' }
    },
    huanggang: {
      n1: { name: '残破黄岗村族谱', text: '纸页发黄发脆，夹着几张受潮的纸钱。村中老祠堂的棺材钉曾被人拔过一次，自那之后村里入夜便起阴雾，活人只进不出。' },
      n2: { name: '失联刑警残页', text: '这座村子本身就在鬼域里面。屋里停着一口黑棺，别在咳嗽声响起时发出动静——它不是在找人，是在听谁还喘气。' },
      n3: { name: '灶房墙上刻字', text: '天黑前锁死木门，熄掉油灯。有人敲门千万别答话，村道上走着的早就不是村里人了。' }
    },
    gujie: {
      n1: { name: '泛黄典当契约', text: '街口当铺的木牌褪成了暗红。契约落款用的不是朱砂，是干涸发黑的血手印：入鬼街者，活物不可久留。' },
      n2: { name: '古玩铺账本残页', text: '铺子里的东西多半沾着灵异。红烛、柴刀、铜钱、寿衣皆有归处，若碰见无人看守的铺面，切莫贪心伸手。' },
      n3: { name: '街尾石碑拓片', text: '阴雾蔽天，红灯照路。鬼街里的路会自己挪动，一旦发觉同一块招牌走了两遍，立刻动用鬼域强行切出。' }
    },
    mountain: {
      n1: { name: '护林员巡山日志', text: '十月十七夜，大雾封山。山神庙香火断了三十年，可今晚半山腰的石阶上飘着纸钱，林子里响着不止一个人的脚步声。' },
      n2: { name: '残破山神庙碑文', text: '此山古称阴雾岭，乱葬岗多无名孤坟。入夜起雾切莫离开青石山道，若听见密林深处有人唤名或哭嚎，立刻定步屏气。' },
      n3: { name: '失联驴友遗留纸条', text: '指南针进了山门就一直在打转。我们绕着那座荒庙走了三个小时，石碑上的名字居然变成了同行人的姓名……' }
    }
  };
  function noteOf(state, nid) {
    var scId = (state && (state.scene || (state.env && state.env.scene))) || 'mall';
    var pool = SCENE_NOTES[scId] || NOTES;
    return pool[nid] || NOTES[nid] || null;
  }

  // ---------- 人皮纸（原著风：冷静、诡异、带诱导） ----------
  var SKIN = [
    '我叫杨间，当你看到这句话的时候我已经死了。',
    '这起灵异事件的恐怖程度超出了总部的定级。',
    '想要活下来，必须先摸清它的杀人规律，别轻信眼睛看到的任何东西。',
    '记住，鬼是杀不死的，能对付鬼的只有鬼。'
  ];

  // ---------- 厉鬼档案（结算/图鉴可见） ----------
  var GHOST_KINDS = ['ying', 'ku', 'sheng', 'qiao', 'jing', 'guiying', 'guicha', 'jiaoming', 'paijian', 'kesou', 'guihua', 'chaidao'];
  var GHOSTS = {
    ying: { name: '无头鬼影', tier: 1, hard: 1, power: 5.2, solid: false, bodiless: false, form: '没有头颅的高大黑影，像从地上站起来的影子，断颈处不断逸散黑气。常钻入无头人台，借其躯壳行动。', rule: '触发条件：背对。切忌将后背暴露给它。它会在人台之间转移，借人台的头移动位置。' },
    ku: { name: '哭坟鬼', tier: 1, hard: 1, power: 5.6, solid: false, bodiless: false, form: '身披麻衣白孝的枯瘦身影，高帽垂下遮脸布，布后是一片深不见底的漆黑。哭声随惨白雾气向四周扩散。', rule: '触发条件：滞留哭声范围。哭声形成周期性涨落的雾圈，久留必死；哭声持续期间棺材钉无法压制。' },
    sheng: { name: '鬼绳', tier: 1, hard: 1, power: 4.6, solid: true, bodiless: false, form: '没有人体轮廓，仅是一截沾灰渗湿的暗红麻绳，半空悬垂着死结绳套，地面盘绕多圈残绳。', rule: '触发条件：踩中绳套。四周会不断垂下绳套，踏入即被锁定追杀；红鬼烛烛火可将其焚断。' },
    qiao: { name: '敲门鬼', tier: 1, hard: 1, power: 8.2, solid: false, bodiless: false, form: '身穿黑色旧式长衫的干瘦老人，面部布满褐色尸斑，双目死灰浑浊。一只枯手悬在半空，有节奏地反复叩击。', rule: '触发条件：敲门声中移动或发出动静。听见敲门声须立刻静止；被追杀时原地停步不出手可脱离锁定。' },
    jing: { name: '镜鬼', tier: 2, hard: 1, power: 6.0, solid: false, bodiless: false, form: '现实中并无实体，仅在镜面与黑水倒影里显现。影中人衣着动作与你完全一致，唯独双目空洞死寂。', rule: '触发条件：肉眼直视。盯视时间越长移动越快；移开视线或开启鬼眼可令其停滞。' },
    guiying: { name: '鬼婴', tier: 2, hard: 1, power: 5.4, solid: true, bodiless: false, form: '通体青黑的畸形婴孩，四肢细长反折，眼眶全黑无瞳孔，指甲尖利如针，贴着墙面与地面高速爬行。', rule: '触发条件：移开视线并背对。正面盯住或开鬼眼时它不会动弹，一旦转身即高速扑杀。' },
    paijian: { name: '拍肩鬼', tier: 2, hard: 1, power: 5.8, solid: false, bodiless: false, form: '没有完整身躯，仅有一截青灰枯瘦的小臂从背后黑暗中探出，掌心湿冷，指甲缝满是黑泥。', rule: '触发条件：被拍肩后回头。感到肩膀一沉时四秒内绝不可回头，背身拉开距离即可化解。' },
    chaidao: { name: '柴刀鬼', tier: 2, hard: 1.15, power: 7.4, solid: true, bodiless: false, form: '身高近两米的腐烂肿胀男尸，身披沾满黑泥与尸水的破旧风衣，右手垂落拖着一把布满铁锈的沉重柴刀。', rule: '触发条件：踩中你的脚印媒介。它不会主动追人，但一旦踩中你留下的脚印就会勾勒你的虚影隔空挥刀，直接斩去九成生命；蹲伏潜行(C)可少留脚印，点燃红鬼烛可代扛刀伤。' },
    jiaoming: { name: '鬼叫名', tier: 3, hard: 1.1, power: 6.8, solid: false, bodiless: true, form: '没有固定形状，鬼眼视野中呈现不断变换男女老幼轮廓的模糊黑影，唯有一张开合的嘴和声波清晰可见。', rule: '触发条件：呼名时应声或操作。听见叫名期间禁止按 E、使用物品或点烛，保持静止沉默即可。' },
    kesou: { name: '咳嗽鬼', tier: 3, hard: 1.15, power: 6.4, solid: false, bodiless: true, form: '没有身体，是一团夹杂棉絮与死灰的浓重灰雾，咳嗽时雾中隐约浮出暗红肺影与枯瘦指节。', rule: '触发条件：咳嗽声中移动或操作。听见两声干咳须立刻停步静止，一旦出声便会循声扑杀。' },
    guihua: { name: '鬼画', tier: 3, hard: 1.2, power: 7.2, solid: false, bodiless: true, form: '不是人形，是一幅嵌在斑驳鎏金画框里的暗褐油画，画中荒野旧宅前立着一名模糊的红衣女子，久视之下画中会睁开双目。', rule: '触发条件：肉眼直视画作。直视会持续加深灵异侵蚀，移开视线则画作快速逼近；仅开鬼眼直视可免受诅咒。' },
    guicha: { name: '鬼差', tier: 4, hard: 1.15, power: 7.6, solid: false, bodiless: false, form: '身着黑色旧制服的僵硬高大身影，帽檐压低，面色死灰，眼窝空洞，手持发黄名册，腰间拖着锈蚀铁链。', rule: '触发条件：落单。当身边没有其他活人同行时即发动必杀压制；带一名活人同行可压制其规律。' }
  };
  function pickGhost(grade, exclude) {
    var lv = cfgDiffLv(grade || 'B');
    var pool = [], weights = [], total = 0;
    exclude = exclude || [];
    for (var gi = 0; gi < GHOST_KINDS.length; gi++) {
      var gk = GHOST_KINDS[gi], gg = GHOSTS[gk];
      if ((gg.tier || 1) <= lv && exclude.indexOf(gk) < 0) {
        // 高难更偏向高层厉鬼：S 容易遇到鬼差/鬼画，而不是永远抽到哭坟鬼
        var w = grade === 'S' ? Math.pow(1.75, gg.tier || 1) : (grade === 'A' ? Math.pow(1.28, gg.tier || 1) : 1);
        pool.push(gk); weights.push(w); total += w;
      }
    }
    if (!pool.length) pool = GHOST_KINDS.slice();
    if (!weights.length) return pool[Math.floor(Math.random() * pool.length)];
    var roll = Math.random() * total;
    for (var wi = 0; wi < pool.length; wi++) { roll -= weights[wi]; if (roll <= 0) return pool[wi]; }
    return pool[pool.length - 1];
  }
  // 它这次以什么样子出现在你面前（不一定是实体）
  var MANIFESTS = ['solid', 'solid', 'shadow', 'stain', 'noise'];

  // ---------- 这一趟的环境：白天还是黑夜；有的副本一踏进去，就已经在它的鬼域里 ----------
  var SITE = '大昌市，福仁商场';       // 副本地点（v2 商场版）
  var CASE_NAME = '福仁商场';        // 结案时的写法
  // 这一单的任务类型：survey 勘察定级 / recover 回收逃杀 / rescue 搜救护送 / hold 死守潮汐 / seal 特级关押
  var MISSIONS = ['survey', 'recover', 'rescue', 'hold', 'seal'];
  // 环境异变：常规 / 全区断电 / 阴雨渗水 / 暗雾渗透 / 幸存者求救
  var MUT_POOL = ['normal', 'normal', 'power', 'rain', 'fog', 'help'];
  var MUT_INFO = {
    normal: { name: '常规封锁', desc: '' },
    power: { name: '全区断电', desc: '全区断电——整栋楼停了电，顶灯全灭，手电也撑不了多久。' },
    rain: { name: '阴雨渗水', desc: '外面下着雨——楼里到处是水，脚下一直有水声。' },
    fog: { name: '暗雾渗透', desc: '起了雾——看不了多远，雾里总像站着什么。' },
    help: { name: '幸存者求救', desc: '每隔一阵，黑暗深处有手电光晃一下——里面还有活人。' }
  };
  function pickMut() { return MUT_POOL[Math.floor(Math.random() * MUT_POOL.length)]; }
  function pickMissionForGrade(diff) {
    var r = Math.random();
    if (diff === 'C') return r < 0.36 ? 'survey' : (r < 0.66 ? 'recover' : (r < 0.88 ? 'rescue' : 'hold'));
    if (diff === 'B') return r < 0.26 ? 'survey' : (r < 0.50 ? 'recover' : (r < 0.72 ? 'rescue' : (r < 0.88 ? 'hold' : 'seal')));
    if (diff === 'A') return r < 0.22 ? 'survey' : (r < 0.46 ? 'recover' : (r < 0.64 ? 'rescue' : (r < 0.80 ? 'hold' : 'seal')));
    return r < 0.30 ? 'recover' : (r < 0.55 ? 'hold' : 'seal');
  }
  function makeEnv(diff) {
    var dc = DIFFS[diff] || DIFFS.B;
    var mission = pickMissionForGrade(diff || 'B');
    return { daylight: Math.random() < 0.4, domain: Math.random() < dc.domainChance, mission: mission, scene: pickScene(diff), mut: pickMut() };
  }
  function briefFor(env, diff) {
    var when = (env && env.daylight) ? '下午两点二十分' : '晚上九点以后';
    var grade = (diff && DIFFS[diff]) ? diff : 'B';
    var mission = (env && env.mission) || 'seal';
    var sc = SCENES[env && env.scene] || SCENES.mall;
    var lines = [
      '「杨间，总部接线员。' + sc.site + '确认爆发 ' + grade + ' 级灵异事件，' + when + '起区域彻底失联。」',
      '「监控画面全部中断，无线电只剩盲音，大概率已经形成了局部鬼域。」',
      '「现场存活人数不明，你作为大昌市负责人立刻介入。」'
    ];
    if (mission === 'survey') {
      lines.push('「总部指令：优先勘察定级——验尸、翻阅现场记录或以鬼眼近距离观察，摸清它的杀人规矩后撤回南门上报。」');
      lines.push('「无需强行关押。若你有把握将其彻底关押进黄金盒，总部将按最高规格追加额外重赏。」');
    } else if (mission === 'hold') {
      lines.push('「总部指令：评估关押风险极高，改为原地死守至天亮。每隔一阵会爆发灵异潮汐，不要死守角落。」');
      lines.push('「撑到天亮即结案；若能强行关押源头厉鬼，总部另发超额重赏。」');
    } else if (mission === 'recover' || mission === 'rootOnly') {
      lines.push('「总部指令：现场出现了一件异常灵异物品。找到并封袋带出来，冲回南门撤离。」');
      lines.push('「警告：取走源头物瞬间极易惊动目标引发追杀，提前规划好回南门的撤离路线。」');
    } else if (mission === 'rescue') {
      lines.push('「总部指令：卫星定位显示里面仍有幸存者信号。找到活人并从南门带出去。」');
      lines.push('「摸清它的杀人规矩再行动，保住自己的命与幸存者比硬拼更重要。」');
    } else {
      lines.push('「总部指令：特级关押行动——找到它，摸清它的杀人规矩，强力压制后钉死并关押进黄金盒。」');
      lines.push('「鬼是杀不死的，能对付鬼的只有鬼。A/S 级厉鬼常规压制极难奏效，务必善用柴刀、镇魂符与高层鬼域。」');
    }
    lines.push('「红鬼烛、棺材钉、黄金盒已配发到位。保持卫星手机畅通。」');
    return lines;
  }

  // ---------- 灵异事件现场（副本）：不同级别去的地方不一样，各有各的房间、陈设和怪毛病 ----------
  // twist：elevator 两部电梯能互通 / bell 铃一响它会被引走 / broadcast 广播响它会愣一下 / train 末班车进站的风 / cold 这里冷，烛烧得慢
  var SCENES = {
    mall: {
      name: '福仁商场', site: '大昌市福仁商场', caseName: '福仁商场', grades: ['C', 'B', 'A', 'S'],
      floors: ['三楼', '四楼', '负一层', '二楼', '五楼', '一楼'],
      names: ['服装区', '珠宝区', '钟表眼镜区', '仓库', '保安室', '试衣间', '电器区', '大厅', '中庭', '收银台', '童装区', '鞋包区'],
      twist: '', note: '',
      intros: [
        '晚上九点多清场以后，{site}{floor}的卷帘门自己落了一半，保安上去看，再没下来。',
        '打烊后的{site}只剩应急灯——可那晚{floor}的灯全亮着，一个人也没有。',
        '{site}{floor}，监控从九点二十起全是雪花。最后一帧里，有人背对着镜头站在那儿。',
        '清场时点过名，一个不少。再点一遍，{site}{floor}多了三个人——没人认得。'
      ]
    },
    mill: {
      name: '旧纺织厂', site: '大昌市城西，旧纺织厂', caseName: '旧纺织厂', grades: ['C', 'B', 'A', 'S'],
      floors: ['一车间', '二车间', '成品仓库', '配电房', '更衣室', '门厅'],
      names: ['纺纱车间', '织布车间', '成品仓库', '配电房', '更衣室', '门厅', '报废车间', '办公室', '锅炉房'],
      twist: '', note: '',
      intros: [
        '夜班下工以后，{site}{floor}的机器又转了一整夜。',
        '传达室的老头说，{site}{floor}里还有人在上工。可班表上那一栏，是空的。',
        '电闸明明拉了，{site}{floor}的灯还亮着，纺车还响着。',
        '巡夜的人打着手电进{site}{floor}，出来的时候手电还亮着，人不见了。'
      ]
    },
    community: {
      name: '大昌老城区 · 城市街景', site: '大昌市老城十字街区', caseName: '大昌老城街区', grades: ['C', 'C', 'B', 'B', 'A'],
      floors: ['十字大道', '西街便利店段', '老居民楼街口', '东街公交站段'],
      names: ['十字马路', '24小时便利店', '老式网吧', '1号楼门厅', '社区诊所', '物业值班室', '五金老店', '地下配电房', '街头人行道'],
      twist: 'elevator', note: '整条城市街道停了车、熄了灯，高楼窗口里偶尔闪过人影',
      intros: [
        '晚上十点以后，{site}{floor}的红绿灯停在了长红，整条马路一辆车也没再开动过。',
        '{site}{floor}两侧的高层居民楼全暗了下去，只有几扇窗里亮着渗人的微光。',
        '便利店监控拍到，{site}{floor}的斑马线上站着一排一动不动的人影。',
        '巡警开车拐进{site}{floor}，大灯扫过人行道，随后彻底失去了无线电信号。'
      ]
    },
    school: {
      name: '第二中学 · 老教学楼', site: '第二中学老教学楼', caseName: '第二中学老教学楼', grades: ['C', 'C', 'B', 'A'],
      floors: ['一楼', '二楼', '三楼', '西侧翼楼'],
      names: ['教室', '办公室', '器材室', '图书室', '化学实验室', '广播室', '厕所', '走廊尽头', '门卫室', '音乐教室'],
      twist: 'bell', note: '走廊尽头那口老铃，隔一阵子还会自己响',
      intros: [
        '晚自习散了以后，{site}{floor}还有一间教室亮着灯。',
        '门卫巡楼到{site}{floor}，听见空教室里有人翻书。推门，粉笔灰还在飘。',
        '{site}{floor}的花名册上多出来一个名字——那个座位已经空了一学期。',
        '放学的铃响过以后，{site}{floor}里还有人在念课文，一遍一遍，念到后半夜。'
      ]
    },
    hospital: {
      name: '市第四人民医院 · 住院部', site: '市第四人民医院住院部', caseName: '市第四人民医院住院部', grades: ['B', 'B', 'A', 'S'],
      floors: ['三楼病区', '五楼病区', '负一层', '急诊留观'],
      names: ['病房', '护士站', '药房', '手术室', '太平间', '值班室', '输液室', 'CT室', '储藏间', '走廊尽头'],
      twist: 'broadcast', note: '广播偶尔会自己响一声，念一段听不清的寻人启事',
      intros: [
        '晚上九点四十，{site}{floor}的呼叫铃响了三遍。值班护士上去看，再没下来。',
        '{site}{floor}，监护仪响了一夜的直线，可那张床是空的。',
        '查房的大夫说，{site}{floor}有两张床的被子是暖的，人不见了。',
        '后门监控拍到有人往{site}{floor}走。走廊的灯，跟着他一步一步灭。'
      ]
    },
    hotel: {
      name: '青云酒店 · 十三层', site: '青云酒店十三层', caseName: '青云酒店十三层', grades: ['B', 'A', 'S', 'B'],
      floors: ['十三层', '十四层', '顶层'],
      names: ['客房', '走廊', '前台', '宴会厅', '后厨', '楼梯间', '布草间', '经理室', '杂物间', '休息区'],
      twist: '', note: '这一层的门，有时候会自己开一条缝',
      intros: [
        '客房服务推着车上去{site}{floor}以后，就没再下来。',
        '后半夜前台接到{site}{floor}打来的内线，接起来只有喘气声。',
        '{site}的登记簿上，{floor}有一间房连住了七天。可那间房，一直是锁着的。',
        '打扫{site}{floor}的阿姨说，有一间房的地毯上，一夜之间多了一圈脚印——从门口走到窗边，没出去。'
      ]
    },
    funeral: {
      name: '城西殡仪馆', site: '城西殡仪馆', caseName: '城西殡仪馆', grades: ['A', 'A', 'S'],
      floors: ['告别厅', '停尸间', '骨灰堂', '冷藏区'],
      names: ['告别厅', '停尸间', '骨灰寄存处', '化妆间', '冷藏室', '走廊', '值班室', '杂物间', '火化间后廊'],
      twist: 'cold', note: '这里冷得邪门，红烛烧得比别处慢',
      intros: [
        '冷藏柜那天夜里自己开了一格——就在{site}{floor}。',
        '守夜的老张说，{site}{floor}的花圈自己挪了位。',
        '{site}{floor}的灯亮着。值班表上写着——今晚没人值班。',
        '{site}火化间的炉子没点火，{floor}的烟囱却在冒烟。'
      ]
    },
    qizhong: {
      name: '大昌市第七中学（已封锁）', site: '大昌市第七中学', caseName: '大昌市第七中学', grades: ['C', 'B', 'A', 'S'],
      floors: ['主教学楼三楼', '实验楼', '体育馆', '操场看台'],
      names: ['教室', '走廊', '器材室', '门卫室', '医务室', '广播室', '楼梯间', '厕所', '实验室', '图书室'],
      twist: 'bell', note: '封了以后，那口电铃隔一阵子还会自己响',
      intros: [
        '{site}{floor}的封条被人从里面撕开了。可这栋楼，上个月就清空了。',
        '门卫巡到{site}{floor}，听见一间锁着的教室里有翻书声。推门，灯自己灭了。',
        '{site}{floor}的花名册上多出来一个名字——那个座位已经空了一学期。',
        '放学的铃早该拆了。可{site}{floor}里，还有人跟着铃念课文。'
      ]
    },
    huanggang: {
      name: '黄岗村', site: '黄岗村', caseName: '黄岗村', grades: ['B', 'A', 'A', 'S'],
      floors: ['村东老屋', '祠堂', '晒谷场', '村西稻田'],
      names: ['堂屋', '灶房', '祠堂', '柴房', '阁楼', '牛棚', '院井', '村口', '晒谷场'],
      twist: 'cough', note: '夜里村子深处隔一阵子传来咳嗽声——咳的时候别动',
      intros: [
        '{site}{floor}的灯亮着。村里人说，那户人家去年就绝了。',
        '进村的人都说，{site}{floor}那边半夜有人咳嗽，咳两声，停一停。',
        '{site}{floor}的狗叫了一夜。天亮了去看，狗还在叫，就是不见人。',
        '{site}{floor}的门是从里面闩上的。可屋里的人，一个也找不着了。'
      ]
    },
    gujie: {
      name: '鬼街 · 旧货市场', site: '老城区鬼街', caseName: '鬼街', grades: ['B', 'A', 'A', 'S'],
      floors: ['棺材铺一条街', '纸扎铺', '香烛行', '当铺后巷'],
      names: ['棺材铺', '纸扎铺', '香烛铺', '当铺', '旧货摊', '裁缝铺', '杂货铺', '后巷', '库房'],
      twist: '', note: '街尾那盏灯笼，夜里自己会晃',
      intros: [
        '{site}{floor}的铺子半夜还开着。灯亮着，柜台后头没人。',
        '打更的经过{site}{floor}，看见一家铺子门口摆着一口新棺材，盖没合严。',
        '{site}{floor}的旧货摊上多了一件东西，摊主说不出是谁摆的。',
        '有人进了{site}{floor}想买点东西。出来的时候，手里攥着东西，人是空的。'
      ]
    },
    subway: {
      name: '地铁三号线 · 末班车', site: '地铁三号线末班车', caseName: '地铁三号线末班车', grades: ['B', 'A', 'A', 'S'],
      floors: ['站厅层', '站台层', '换乘通道'],
      names: ['站厅', '站台', '闸机口', '隧道', '值班室', '站内商铺', '换乘通道', '设备间', '候车区'],
      twist: 'train', note: '隧道里隔一阵子会灌进一股风，像有车要进站',
      intros: [
        '末班车过站没停，{site}{floor}的屏幕还亮着“本站不停靠”。',
        '末班车进站以后，{site}{floor}的车门开了，没见人下来。',
        '{site}{floor}，广播报站报到了终点站，车却一直没进站。',
        '保洁员收车的时候，在{site}{floor}的座椅上捡到一只小孩的鞋。还温的。'
      ]
    },
    mountain: {
      name: '阴雾荒山 · 古庙乱葬岗', site: '大昌城郊阴雾荒山', caseName: '阴雾荒山', grades: ['C', 'B', 'A', 'S'],
      floors: ['青石山道', '乱葬岗山坡', '山顶破败山神庙', '松林猎户木屋'],
      names: ['青石山道', '破败山神庙', '猎户木屋', '荒山古祠', '护林旧屋', '乱葬岗山坡', '松林山谷', '山门石阶', '松林暗溪'],
      twist: 'cough', note: '深山阴雾漫过松林与孤坟，山路起伏蜿蜒，切莫迷失在密林里',
      intros: [
        '夜雾彻底封死了{site}{floor}，上山搜救的三名队员全部失联。',
        '{site}{floor}半夜响起阵阵山风与孤嚎，荒废多年的山神庙自己亮起了油灯。',
        '几名夜爬的驴友误入{site}{floor}，发出的最后一张照片里，松林间立着密密麻麻的新碑。',
        '巡山护林员报告{site}{floor}的山道凭空多出一段青石台阶，上去之后再没下来。'
      ]
    }
  };
  var SCENE_LIST = ['mall', 'mill', 'community', 'school', 'hospital', 'hotel', 'funeral', 'subway', 'qizhong', 'huanggang', 'gujie', 'mountain'];
  for (var _sid in SCENES) SCENES[_sid].id = _sid;   // 给每个现场带上自己的 id（world.js 按 id 选地图模板）
  function sceneOf(state) { return SCENES[state && state.scene] || SCENES.mall; }
  function pickScene(grade, exclude) {
    if (typeof window !== 'undefined' && window.MR_SCENE_LOCK && SCENES[window.MR_SCENE_LOCK]) return window.MR_SCENE_LOCK;
    var ex = Array.isArray(exclude) ? exclude : [];
    var pool = [], fallback = [];
    for (var i = 0; i < SCENE_LIST.length; i++) {
      var sid = SCENE_LIST[i];
      var sc = SCENES[sid];
      if (sc.grades.indexOf(grade || 'B') >= 0) {
        fallback.push(sid);
        if (ex.indexOf(sid) < 0) pool.push(sid);
      }
    }
    if (!pool.length) pool = fallback.length ? fallback : SCENE_LIST.slice();
    return pool[Math.floor(Math.random() * pool.length)];
  }

  // ---------- 任务列表：每趟打开游戏会生成一批“单子”——地点 / 情况 / 级别 / 任务 / 奖励 都写在上面 ----------
  var FLOORS = ['三楼', '四楼', '负一层', '二楼', '五楼', '一楼'];
  // 民间传闻（暗示是哪只鬼——玩家可以根据自己学会的规矩挑单子）
  var GHOST_SIGN = {
    ying: '假人堆里又多了一具没有头的。',
    ku: '半夜有人在走廊里哭，找了半天没找到人。',
    sheng: '门口拖着一根很细的线，谁也没敢去碰。',
    qiao: '有人听见敲门声。敲三下，停一会儿，又三下。',
    jing: '玻璃柜台的反光里站着个人，回头又什么都没有。',
    guiying: '走廊里听见小孩子的哭声，一停一停的。',
    paijian: '有人被从背后拍了一下肩，回头就再没回来。',
    jiaoming: '半夜有人在你耳边叫名字，一声比一声近。',
    kesou: '空屋里有人咳嗽，咳两声，停一停。',
    guihua: '墙上多了一幅画，看久了画里的人会动。',
    guicha: '门上贴着一张发黄的告示：单人不得入内。',
    chaidao: '地板上有一道很深的铁器拖痕，湿脚印一路延伸进暗廊。'
  };
  var TASK_VERSION = 7;
  var TASK_GRADE_BAG = ['C', 'B', 'B', 'A', 'A', 'S'];
  var TASK_BONUS = {
    C: ['coin', 'white', 'incense', 'porcelain'],
    B: ['coin', 'charm', 'mirror', 'white', 'incense', 'porcelain', 'knife'],
    A: ['doll', 'mirror', 'charm', 'white', 'porcelain', 'incense', 'knife', 'music'],
    S: ['doll', 'box', 'cloak', 'knife', 'music', 'white', 'porcelain']
  };
  function makeTask(i, forcedGrade, excludeScenes) {
    var grade = (forcedGrade && DIFFS[forcedGrade]) ? forcedGrade : TASK_GRADE_BAG[Math.floor(Math.random() * TASK_GRADE_BAG.length)];
    // 高危 / 重大更可能一次性醒着 2~3 只不同的厉鬼；群鬼单优先是「特级关押」。
    var ghostCount = 1;
    if (grade === 'S') ghostCount = Math.random() < 0.42 ? 3 : 2;
    else if (grade === 'A') ghostCount = Math.random() < 0.55 ? 2 : 1;
    var mission = ghostCount > 1 ? 'seal' : pickMissionForGrade(grade);
    var kind = pickGhost(grade);
    var ghosts = [kind];
    for (var ge = 1; ge < ghostCount; ge++) ghosts.push(pickGhost(grade, ghosts));
    // 高难更常在夜里：S 只有 20% 是白天，C 有 45%
    var dayChance = grade === 'C' ? 0.45 : (grade === 'B' ? 0.36 : (grade === 'A' ? 0.26 : 0.2));
    var daylight = Math.random() < dayChance;
    var dom = Math.random() < DIFFS[grade].domainChance;
    var ti = TASK_INFO[mission];
    // 卡面报酬与实际结算共用 rewardFor；群鬼/悬赏加成写入 task.reward，结算时按本单实际数字发。
    var previewByMission = {
      survey: { id: 'settle', info: { surveyed: true } },
      seal: { id: 'capture', info: { grade: 'B' } },
      recover: { id: 'settle', info: { recovered: true } },
      hold: { id: 'settle', info: { held: true } },
      rescue: { id: 'escape', info: { rescued: 1 } }
    };
    var pv = previewByMission[mission] || previewByMission.seal;
    var rw = rewardFor(grade, pv.id, pv.info, mission);
    var noteByMission = { survey: '勘察 ×0.75', seal: '特级关押 ×1.35', recover: '回收 ×0.85', hold: '死守 ×0.85', rescue: '搜救 ×0.65' };
    var note = noteByMission[mission] || '', items = {};
    for (var rk in rw.items) items[rk] = rw.items[rk];
    var riskMul = 1 + (ghostCount - 1) * 0.55 + (grade === 'S' ? 0.15 : (grade === 'A' ? 0.06 : 0));
    var pts = Math.round(rw.pts * riskMul);
    // 每张单的额外悬赏不同：刷新副本时不仅等级会变，额外物品也会变。
    var bonuses = [];
    var bpool = TASK_BONUS[grade] || TASK_BONUS.C;
    var bcount = ghostCount > 1 ? 2 : 1;
    for (var bi = 0; bi < bcount; bi++) {
      var bk = bpool[Math.floor(Math.random() * bpool.length)];
      items[bk] = (items[bk] || 0) + 1;
      if (bonuses.indexOf(bk) < 0) bonuses.push(bk);
    }
    var rewardNote = [note, ghostCount > 1 ? ghostCount + ' 鬼悬赏' : ''].filter(function (x) { return !!x; }).join(' · ');
    var sceneId = pickScene(grade, excludeScenes);
    var sc = SCENES[sceneId];
    var mut = pickMut();
    var floor = sc.floors[Math.floor(Math.random() * sc.floors.length)];
    var intro = sc.intros[Math.floor(Math.random() * sc.intros.length)].split('{site}').join(sc.site).split('{floor}').join(floor);
    var blines = BRIEF_LINES[mission] || BRIEF_LINES.seal;
    var br = blines[Math.floor(Math.random() * blines.length)];
    var desc = '「' + intro + '」' + br + (sc.note ? sc.note + '。' : '') + (ghostCount > 1 ? '总部加急：里面不止一只厉鬼，至少要备好 ' + ghostCount + ' 份关押手段。' : '') + (mut !== 'normal' ? MUT_INFO[mut].desc : '');
    var letterMap = { C: { id: 'white', name: '白信', floor: 1 }, B: { id: 'yellow', name: '黄信', floor: 2 }, A: { id: 'red', name: '红信', floor: 3 }, S: { id: 'black', name: '黑信', floor: 4 } };
    var lm = letterMap[grade] || letterMap.B;
    return {
      id: 't' + Date.now().toString(36) + Math.floor(Math.random() * 1e6).toString(36) + i,
      v: TASK_VERSION,
      code: lm.name + ' · ' + floor + ' · ' + (daylight ? '白天' : '夜里') + ' · ' + ti.name + '单',
      grade: grade, mission: mission, kind: kind,
      letter: lm.id, letterName: lm.name, postFloor: lm.floor,
      ghosts: ghosts, ghostCount: ghosts.length,
      env: { daylight: daylight, domain: dom, mission: mission, scene: sceneId, mut: mut },
      seed: Math.floor(Math.random() * 4294967296),
      place: floor, sign: GHOST_SIGN[kind], scene: sceneId, sceneName: sc.name,
      desc: desc,
      reward: { pts: pts, items: items, note: rewardNote, basePts: rw.pts, riskMul: riskMul, bonuses: bonuses }
    };
  }
  function makeTasks(n) {
    n = n || 6;
    if (n === 1) return [makeTask(0)];
    var out = [], bag = [], usedScenes = [];
    while (bag.length < n) bag = bag.concat(TASK_GRADE_BAG);
    for (var b = bag.length - 1; b > 0; b--) { var j = Math.floor(Math.random() * (b + 1)); var tmp = bag[b]; bag[b] = bag[j]; bag[j] = tmp; }
    for (var i = 0; i < n; i++) {
      if (i % 6 === 0) usedScenes = [];
      var tk = makeTask(i, bag[i], usedScenes);
      usedScenes.push(tk.scene);
      out.push(tk);
    }
    return out;
  }

  // ---------- 厂区里的「规矩触发物」：不同鬼对应不同物件与不同触发方式 ----------
  // 巡逻/搜刮时碰到、盯到、弄出声音或伸手去碰，都会按对应厉鬼的杀人规律招来它。
  // 每种物件有 trigger：touch 踩近 / gaze 直视 / noise 在附近移动或出手 / use 按 E。
  var OMEN_INFO = {
    ying: { names: ['断了头的试衣人台', '套着外套的空心假人'], trigger: 'use', r: 56, lines: ['手刚碰上去，身后颈骨位置传来一声脆响。'], sfx: 'creak' },
    ku: { names: ['压在柜脚的纸钱', '半截烧剩的白幡'], trigger: 'touch', r: 30, lines: ['纸钱散了一地，低沉的哭声突然贴到耳后。'], sfx: 'whisper' },
    sheng: { names: ['缠着红线的线轴', '打满死结的拖把布条'], trigger: 'touch', r: 30, lines: ['暗红麻线绷紧，冰冷的绳套顺着脚踝套了上来。'], sfx: 'creak' },
    qiao: { names: ['贴了黄纸的旧门', '停摆的挂钟'], trigger: 'touch', r: 32, lines: ['咚、咚、咚。敲门声在几步之外骤然响起。'], sfx: 'knock' },
    jing: { names: ['蒙尘的穿衣镜', '盛着黑水的搪瓷盆'], trigger: 'gaze', r: 300, lines: ['镜面里的倒影比你先转过了头。'], sfx: 'mirror' },
    guiying: { names: ['褪色的布老虎', '积灰的摇篮'], trigger: 'noise', r: 104, lines: ['暗处响起一声尖细的咯咯声，有东西贴着地爬了过来。'], sfx: 'creak' },
    guicha: { names: ['摊开的黄纸名册', '单人勿入的木牌'], trigger: 'use', r: 56, lines: ['黄纸名册无风自动，你落单了。'], sfx: 'whisper', safeLine: '名册合上了。身边有活人，它的压制没有触发。' },
    jiaoming: { names: ['接通的商场广播', '摊开的值班点名册'], trigger: 'use', r: 56, lines: ['电流杂音里，有个声音清楚地叫出了你的名字。'], sfx: 'whisper' },
    paijian: { names: ['搭着旧制服的椅背', '挂在墙上的褪色外套'], trigger: 'touch', r: 32, lines: ['肩膀一沉，一只冰冷的手搭了上来。'], sfx: 'thud' },
    kesou: { names: ['积满灰尘的通风口', '停转的旧扶梯'], trigger: 'noise', r: 112, lines: ['咳、咳。灰雾深处传来两声压抑的干咳。'], sfx: 'thud' },
    guihua: { names: ['蒙着白布的肖像', '被烟熏黑的油画'], trigger: 'gaze', r: 280, lines: ['画布里那双死灰的眼睛正对着你。'], sfx: 'whisper' },
    chaidao: { names: ['渗血的湿鞋印', '地上拖裂的锈刀痕'], trigger: 'touch', r: 34, lines: ['鞋底刚印上血水，远处走廊传出沉重的铁器拖地声。'], sfx: 'knife_draw' }
  };

  // ---------- 总部任务奖励：按难度 / 结局给功勋 + 灵异物品（红鬼烛 / 棺材钉 / 黄金盒 / 替死娃娃）----------
  function rewardFor(diff, id, info, mission, task) {
    var d = DIFFS[diff] || DIFFS.B;
    var base = { C: 12, B: 20, A: 32, S: 55 }[d.grade] || 20;
    var items = {}, pts = 0, ok = false, note = '';
    var ms = mission || 'seal';
    if (ms === 'rootOnly') ms = 'recover';
    info = info || {};
    var fullItems = {};
    if (d.grade === 'C') { fullItems.candle = 1; }
    else if (d.grade === 'B') { fullItems.candle = 1; fullItems.nail = 1; fullItems.coin = 1; }
    else if (d.grade === 'A') { fullItems.candle = 1; fullItems.doll = 1; fullItems.mirror = 1; fullItems.charm = 1; fullItems.white = 1; fullItems.porcelain = 1; }
    else { fullItems.candle = 1; fullItems.doll = 1; fullItems.box = 1; fullItems.cloak = 1; fullItems.charm = 1; fullItems.skin = 1; fullItems.knife = 1; fullItems.music = 1; }

    // 1）完成本单指定任务即算成功；2）任意非关押单若顶着高难度把源头厉鬼彻底关押，判「超额完成 · 彻底关押」并给 1.5× 功勋重赏！
    var bonusCapture = false;
    if (ms === 'seal' && id === 'capture') {
      ok = true;
      pts = Math.round(base * 1.35) + (info.grade === 'S' ? 15 : (info.grade === 'A' ? 8 : 0));
      items = fullItems; note = '特级关押成功';
    } else if (ms === 'seal' && id === 'banish') {
      ok = true; pts = Math.round(base * 0.9); items = fullItems; note = '送走';
    } else if (ms !== 'seal' && id === 'capture') {
      ok = true; bonusCapture = true;
      pts = Math.round(base * 1.5) + (info.grade === 'S' ? 15 : (info.grade === 'A' ? 8 : 0));
      items = fullItems; items.charm = (items.charm || 0) + 1;
      note = '超额完成 · 彻底关押（+50% 重赏）';
    } else if (ms !== 'seal' && id === 'banish') {
      ok = true;
      pts = Math.round(base * 1.0);
      items = fullItems;
      note = '超额完成 · 五层送走';
    } else if (ms === 'survey' && id === 'settle' && info.surveyed) {
      ok = true; pts = Math.round(base * 0.75); items = fullItems; note = '勘察定级完成';
    } else if (ms === 'recover' && id === 'settle' && !info.held && !info.surveyed) {
      ok = true; pts = Math.round(base * 0.85); items = fullItems; note = '回收并带离封锁区';
    } else if (ms === 'hold' && id === 'settle' && info.held) {
      ok = true; pts = Math.round(base * 0.85); items = fullItems; note = '死守至天亮';
    } else if (ms === 'rescue' && id === 'escape' && (info.rescued || 0) >= 1) {
      ok = true;
      pts = Math.round(base * (0.65 + Math.min(2, info.rescued - 1) * 0.2));
      items.candle = 1;
      if (info.rescued >= 2) items.coin = 1;
      note = '带出 ' + info.rescued + ' 人';
    } else if (id === 'escape') {
      pts = 4; note = '活着出来了，这单没办成';
    } else if (id === 'settle') {
      pts = 4; note = '目标不对，这单没办成';
    } else {
      pts = 0; note = '没回来';
    }
    // 任务单可以带本单专属悬赏（群鬼加成、随机额外物品）；成功时以卡面写明的数字为准，非关押单超额关押再乘 1.5×。
    if (ok && task && task.reward && task.reward.pts != null) {
      pts = bonusCapture ? Math.max(pts, Math.round(task.reward.pts * 1.5)) : task.reward.pts;
      items = {};
      for (var trk in task.reward.items) items[trk] = task.reward.items[trk];
      if (bonusCapture) items.charm = (items.charm || 0) + 1;
    }
    // 任意非搜救单顺手护送活人撤离：每人额外 +12 功勋嘉奖
    if (ok && ms !== 'rescue' && (info.rescued || 0) > 0) {
      var rBonus = Math.min(4, info.rescued) * 12;
      pts += rBonus;
      note += ' · 顺手救出 ' + info.rescued + ' 人(+' + rBonus + ' 功勋)';
    }
    return { ok: ok, pts: pts, items: items, note: note };
  }

  // ---------- 回收单：现场多出来的那件灵异物品（每局随机一样、随机藏在一个房间里） ----------
  // 拿走它：鬼域散一下、它愣 1.2 秒；回收单里拿走它过一会儿就算办成（事件平息）。其它单里拿走算顺手压侵蚀。
  var RECOVER_ITEMS = [
    { name: '裹尸布', look: '一卷发灰的粗布，叠得很整。展开来，正好裹得住一个人。布角绣着半行字，被血糊住了。' },
    { name: '魂瓶', look: '一只旧瓷瓶，瓶口用黄蜡封着。凑近了能听见里面有很轻的响动，像有人在里面翻身。' },
    { name: '被诅咒的八音盒', look: '一只小木盒，盖子上刻着跳舞的小人。没人上弦，它自己转着，转得很慢。' },
    { name: '旧摆钟', look: '一座停了的座钟，钟摆歪在一边。可你凑近的时候，它“嗒”地走了一格。' },
    { name: '鬼相机', look: '一台老式相机，取景器里黑得看不见东西。快门自己“咔”了一声，吐出一张空白相纸。' },
    { name: '坟土', look: '一小袋湿土，扎口扎得很紧。袋子是凉的，贴着掌心，掌心就发麻。' },
    { name: '鬼手指', look: '一截风干的手指，指节还能弯。指甲朝着这边的方向，一直指着什么。' }
  ];

  // ---------- 可以捡走的灵异残物（每趟随机 1~2 件，藏在房间里；捡到入图鉴、能压一点侵蚀） ----------
  var RELICS = [
    { name: '半截鬼烛', look: '烧剩半截的红烛，烛芯还是湿的。' },
    { name: '一枚铜钱', look: '一枚发黑的铜钱，正面刻着头，反面什么也没有。' },
    { name: '鬼镜碎片', look: '指甲盖大的一块镜片。照出来的人总慢半拍。' },
    { name: '血衣布片', look: '沾着干血的一块粗布。闻着有铁锈味。' },
    { name: '一截棺钉', look: '半截生锈的钉子。拿在手里沉得不像铁。' },
    { name: '旧绣花鞋', look: '一只绣花鞋，鞋底沾着黄泥。只有一只。' },
    { name: '半张人皮纸', look: '半张薄纸，摸上去像皮。上面有个字被抠掉了。' }
  ];
  var TASK_INFO = {
    survey: { name: '勘察', goal: '查明厉鬼杀人规律后撤回南门上报（可选极难：关押得 1.5× 重赏）。', desc: '先摸清现场规律与事件定级，无需硬拼关押。' },
    recover: { name: '回收', goal: '找到现场异常灵异物品，突破追杀携带撤回南门。', desc: '取走目标物会惊动厉鬼，带出封锁线即结案。' },
    hold: { name: '守夜', goal: '在灵异潮汐中撑到天亮（可选极难：关押得 1.5× 重赏）。', desc: '稳住局势至天亮，避免鬼域外溢。' },
    rescue: { name: '搜救', goal: '找到幸存者并护送至南门撤离（可选极难：关押得 1.5× 重赏）。', desc: '优先搜救现场幸存人员。' },
    seal: { name: '关押', goal: '查明规律、强力压制并关押进黄金盒（高危重赏）。', desc: '总部下达特级关押令，风险极高、酬劳丰厚。' }
  };
  TASK_INFO.rootOnly = TASK_INFO.recover;     // 旧存档兼容
  var BRIEF_LINES = {
    survey: [
      '先摸清它的杀人规律，收集现场凭据后立刻从南门撤出来上报。',
      '总部目前缺乏这只鬼的档案，你的首要目标是定级取证，不是硬拼关押。',
      '活着把杀人规律带回总部就是功劳；若真有把握关押，总部另算重赏。'
    ],
    seal: [
      '总部下达特级关押令：必须封进黄金盒，带出来。',
      '前一批进场的人已经失联，这只鬼必须彻底关押。',
      '曹延华在通讯里交代过，绝不能让它走出封锁线。',
      '先摸清杀人规律，善用柴刀、镇魂符与高层鬼域创造钉死窗口。'
    ],
    recover: [
      '现场多出了一件高危灵异物品，找到并带回南门撤离。',
      '警告：取走目标物瞬间会惊动源头厉鬼，提前看清回南门的路线。',
      '王教授在档案里注明过，这类灵异物品必须尽快带离现场封存。'
    ],
    hold: [
      '总部评估关押风险过高，任务改为在封锁区内死守至天亮。',
      '灵异潮汐会周期性爆发并引来厉鬼搜寻，切忌死守死角。',
      '接线员转达总部意见：保命第一，撑到天亮即结案。'
    ],
    rescue: [
      '卫星定位显示里面还有活人信号，找到并护送至南门撤离。',
      '把幸存者带到南门按 E 即可安全撤出封锁线，带出越多功勋越高。',
      '尽量避开厉鬼正面冲突，带人撤离。'
    ]
  };

  // ---------- 里面的人：躲着的活人 & 已经倒下的人 ----------
  var NPC_COUNT = 4, NPC_DEAD = 3;
  // 倒在地上的人：说法五花八门，有些跟鬼一点关系都没有 → 别想从尸体上读出什么规则
  var CORPSE_LINES = [
    '脸色发青，嘴唇是紫的。看着像心口出了毛病。',
    '倒在那儿，后脑磕在柜台角上。血不多。',
    '脸上很平静，像是睡着了。',
    '眼睛睁得很大，嘴也张着。吓死的也说不定。',
    '手里攥着手机，屏幕还亮着。',
    '手背上有一道抓痕，已经干了的血。',
    '像是摔了一跤。脚边滚着一只鞋。',
    '凑近了能闻见一股酒味。',
    '看得出挣扎过。指甲缝里全是墙灰。',
    '身体凉透了。旁边的货架被撞歪了一格。',
    '没有外伤。像是忽然就不喘气了。',
    '缩在角落里，膝盖还抱着。',
    '脖子不自然地歪着。',
    '嘴角有一点点白沫。',
    '口袋里的钥匙掉出来半串。',
    '人已经僵了。谁也说不清在这儿躺了多久。'
  ];
  // 每个活人：第一回搭话 / 再搭话 说点不一样的；闲着自己会嘟囔（bark）；act 是平时的姿势
  var NPC_POOL = [
    { id: 'zhou', name: '老周 · 总部调查员', act: 'peek', lines: ['老周把烟头在墙上按灭，手还在抖。「总部派来的，比你早到一天。」', '「我记录用。这单按 C 级记。」', '他顿了顿，压低声音：「你别当 C 级信。」'], lines2: ['「我在这层转过一圈了。别问我看见什么，我写了三页，自己都不敢再念。」', '「你是总部叫来的？……那你走前头。」'], bark: ['这层不对劲。', '我的本子呢……', '别离我太远。'] },
    { id: 'baoan', name: '老李 · 夜班保安', act: 'crouch', lines: ['老李缩在立柱后头，制服上一层墙灰。「我值了十一年夜班。」', '「头一回觉得灯这玩意儿也不牢靠。」', '他把坏掉的对讲机举给你看，声音发干：「就剩这个。」'], lines2: ['「刚才走廊那头有人跑。我喊了一声，没应。」', '「……我钥匙串掉外边了。我不去捡。」'], bark: ['谁在那儿？', '灯呢……灯怎么不亮。', '十一年了……'] },
    { id: 'xing', name: '小陈 · 店员', act: 'crouch', lines: ['小陈蹲在货架后面，工牌摘下来攥在手里，眼圈是红的。「我就上个夜班。」', '「你别站我边上。我腿软。」'], lines2: ['「我妈还等我回去吃饭。」', '她咽了口气，把工牌往兜里塞：「一会儿出去，能带我一段么？」'], bark: ['妈……', '我腿软。', '别过来别过来。'] },
    { id: 'baojie', name: '王阿姨 · 保洁员', act: 'pace', lines: ['王阿姨把拖把横在身前，下巴抬着。「我在这层扫了十年地。」', '「什么脏东西没见过。今晚这个，不脏。」'], lines2: ['「拖把杆上个月才换的。你别说，握着还踏实点。」', '「你们年轻人跑得快，我跟着你走就行。」'], bark: ['地还没拖完呢。', '我这把老骨头。', '慢点……等等我。'] },
    { id: 'waimai', name: '阿豪 · 送外卖的', act: 'peek', lines: ['黄马甲的小哥蹲在柱子后面，头盔还扣在脑袋上，手机屏幕碎了一角。', '「我就上来送个单。电梯门一开，外面黑得跟没电似的。」', '「我电动车还在楼下呢。超时要扣钱的。」'], lines2: ['「单子还剩两分钟……超时了。算了。」', '他把头盔摘下来又扣回去：「你听，是不是有人在哭？」'], bark: ['超时了超时了。', '这单我不送了。', '外卖放门口了啊。'] },
    { id: 'jingli', name: '徐经理 · 楼层值班经理', act: 'pace', lines: ['徐经理把工牌攥得变了形，领带扯松了。「这层打烊以后不该有人。」', '「监控我盯着看的。看到一半，屏幕自己黑了。」'], lines2: ['「我想过去把总闸刀掰下来。走到一半，又走回来了。」', '「……你练过？你眼神不对。」'], bark: ['谁还在这儿？', '打烊了……打烊了。', '我这班是怎么值的。'] },
    { id: 'weixiu', name: '老潘 · 维修工', act: 'pace', lines: ['老潘背着工具包，手电叼在嘴里，说话含糊。', '他把手电拿下来，光柱抖了一下：「配电箱我修了半辈子。今晚那一下，不是跳闸。」', '「该修的我修了。别的不会。」'], lines2: ['「工具包里就剩一卷胶带了。你说能缠住什么？」', '「要不咱俩搭个伴。我走你后头。」'], bark: ['这线不对。', '不是跳闸。', '有扳手吗……'] },
    { id: 'lin', name: '小林 · 顾客', act: 'crouch', lines: ['角落里蹲着个姑娘，手机屏早就黑了，怀里抱着包。「我就进来躲个雨。」', '「雨还没停，灯先停了。」'], lines2: ['「我听见有人在哭，哭一会儿又不哭了。」', '她声音很轻：「我想回家。你能带我出去吗？」'], bark: ['雨停了吗……', '有人吗……', '我不动。我不动。'] },
    { id: 'shouyin', name: '小唐 · 收银员', act: 'crouch', lines: ['小唐缩在收银台底下，零钱撒了一地，手里还捏着一张找零单。', '「我低头数钱。就那么一会儿没抬头，柜台外面就……」'], lines2: ['「外面那个人，我问他话，他没理我。他也没走。」', '「你说……是不是我数错了钱？」'], bark: ['三块五……', '我没抬头。', '有人结账吗……'] },
    { id: 'kefu', name: '小苏 · 客服台', act: 'pace', lines: ['小苏把对讲机按在胸口，里头只剩电流声。', '「广播喊了三遍，让顾客到一楼集合。第三遍，声音不是我们的人。」'], lines2: ['「对讲机我换了三个频道了。每个频道都在喊我名字。」', '「你能带我出去吗？我跟着你，不说话也行。」'], bark: ['试音——试音——', '喂？喂？', '谁在喊我……'] },
    { id: 'wuye', name: '老贺 · 物业电工', act: 'peek', lines: ['老贺拎着一串配电箱的钥匙，抖得叮当响。', '「总闸是我拉的。拉完照样亮。那就不是我这边的事。」', '「我是电工，不是道士。」'], lines2: ['「钥匙在这儿，你要敢去拉你拉。我不去。」', '「我干这行二十年，没见过灯自己亮的。」'], bark: ['总闸！总闸拉了！', '别碰那根线。', '……我的钥匙呢。'] },
    { id: 'zhuangxiu', name: '大刘 · 装修工', act: 'pace', lines: ['大刘握着卷尺靠在墙上，安全帽都歪了。', '「我们下午还在里头干活。晚上就剩我一个了。」', '「我就想出去。」'], lines2: ['「脚手架上那轻钢龙骨是我钉的。现在我不敢抬头看。」', '「你走前头，我给你看着后边。」'], bark: ['图纸在哪儿……', '这墙谁砌的。', '咱出去抽烟。'] }
  ];
  // 吓着/躲着/一个人时自己嘟囔的话（飘在他头顶，不教任何东西）
  var NPC_BARKS = ['别过来……', '谁——？', '……有人吗。', '我没事。我没事。', '听……什么声音。', '灯什么时候亮啊。', '我腿都软了。', '这边，这边有人。', '我不想死在这儿。', '妈呀……', '刚才还在这儿。', '手机怎么没信号。'];
  var NPCS = {};
  for (var _ni = 0; _ni < NPC_POOL.length; _ni++) NPCS[NPC_POOL[_ni].id] = NPC_POOL[_ni];

  // 按不同副本定制本土幸存者身份与对话（医院是医生护士、学校是师生、黄岗村是村民、殡仪馆是入殓师……绝不再全员商场店员穿帮）
  var SCENE_NPC_PERSONAS = {
    hospital: [
      { name: '陈医生 · 急诊值班医生', act: 'pace', lines: ['陈医生的白大褂扣子系错了一颗，听诊器垂在胸前晃荡。「三病区的灯半夜全灭了，应急电源根本没切进来。」', '「刚才走廊那头推进来一张空推床，我追过去看，上面只有一层霜。」'], lines2: ['「你是总部派来的？带我走，我对住院部的病房门熟。」', '「别进手术室太深，里面冷得不像开了空调。」'], bark: ['呼叫铃又响了……', '压缩机明明停了。', '别去太平间那边。'] },
      { name: '林护士 · 夜班护士长', act: 'crouch', lines: ['林护士缩在护士台后面的药柜边，手里攥着一沓湿透的查房单。「凌晨一点后，304 床的铃按了四次。」', '「可那个病房傍晚就已经空了。」'], lines2: ['「我的手机没有信号，内线电话里全是杂音。」', '「你走前头吧，我跟着你。」'], bark: ['304 没人啊……', '谁在推病床？', '药柜怎么结霜了。'] },
      { name: '老赵 · 陪床家属', act: 'peek', lines: ['老赵拎着个空保温桶靠在墙角，脸色发白。「我出来打壶热水，走回病区就找不着原来的门牌了。」', '「广播里老在念半截话，念得人心里发毛。」'], lines2: ['「楼里还有别人吗？咱们一块儿往大门口走。」', '「我腿软，你走慢点儿。」'], bark: ['水房明明在这头……', '广播怎么不关。', '有人吗？'] },
      { name: '小吴 · 实习医生', act: 'crouch', lines: ['小吴抱着病历夹蹲在立柱后，手抖得纸页哗哗响。「带教老师去太平间核对单子，进去半小时没出来。」', '「门缝底下渗出来的不是水，是凉气。」'], lines2: ['「我才值第一个夜班，我只想活着出去。」', '「你眼神好稳……我跟着你走。」'], bark: ['老师……', '冷库门是不是开了。', '我想回家。'] },
      { name: '孙师傅 · 太平间看守', act: 'pace', lines: ['孙师傅把一串铁钥匙死死缠在指缝里。「我守冷库十二年，停电停过三回，没见过门自己弹开的。」', '「今晚这屋里的阴气，比零下二十度还透骨头。」'], lines2: ['「我手里这把铜钥匙没用，锁不住里头的东西。」', '「你走前面，我给你盯着走廊两头。」'], bark: ['冷库门锁死了啊……', '怎么这么冷。', '钥匙还在……'] },
      { name: '周大姐 · 病区护工', act: 'crouch', lines: ['周大姐抓着围裙角，眼眶通红。「刚给病人掖完被子，一转头走廊尽头的灯一盏接一盏全熄了。」', '「我喊了两声，回音听着像贴在耳朵边上。」'], lines2: ['「年轻人，你能带我出急诊大门吗？」', '「我不乱跑，就跟在你后头。」'], bark: ['灯全灭了……', '谁在走廊尽头？', '慢点等等我。'] },
      { name: '老钱 · 药房值班员', act: 'peek', lines: ['老钱缩在发药窗口边，手里捏着半瓶酒精棉。「药架无风自己倒了两排，监控屏幕一片雪花。」', '「外头起大雾了，连急救车顶的红灯都看不见。」'], lines2: ['「总务科的电话打不通，咱们只能靠自己往外冲。」', '「搭个伴吧，一个人待着太瘆人。」'], bark: ['雾进楼里了……', '电话怎么盲音了。', '别分开。'] }
    ],
    school: [
      { name: '周凯 · 高三留校生', act: 'crouch', lines: ['周凯把校服拉链拉到下巴，手里紧攥着一根断掉的圆规。「晚自习停电后，下课铃自己响了三遍。」', '「我往操场看了一眼，旗杆底下站着个穿旧校服的影子。」'], lines2: ['「书包和手机我都不要了，我只想出校门。」', '「你看着像来救人的，我跟着你走！」'], bark: ['下课铃又响了……', '操场起雾了。', '门锁着吗？'] },
      { name: '陈老师 · 晚自习班主任', act: 'pace', lines: ['陈老师扶着眼镜，手里的教案早就捏皱了。「清点人数时明明少了三个，可刚才从窗口扫过去，最后一排全坐满了。」', '「那些人低着头，谁也没动笔。」'], lines2: ['「你是上面派来处理这事的吧？教学楼后面门锁死了，只能走南门。」', '「我们一起走，互相照应。」'], bark: ['都别乱跑……', '怎么多出来人了。', '门卫呢？'] },
      { name: '张阿姨 · 宿管阿姨', act: 'peek', lines: ['张阿姨拎着一把沉甸甸的大手电，光柱一直发抖。「十点半铁门是我亲手落锁的，可走廊里脚步声来回走了一整宿。」', '「操场那边的雾越来越厚，连篮筐都快看不清了。」'], lines2: ['「这学校建了三十年，头一回邪门成这样。」', '「小伙子你带路，我跟紧你。」'], bark: ['铁门明明锁了……', '谁在走廊走？', '手电快没电了。'] },
      { name: '林悦 · 值日生', act: 'crouch', lines: ['林悦蹲在课桌后面，手里还捏着半截黑板擦。「我刚把黑板擦干净，一转身上面就多了几道指甲印。」', '「灯灭的时候，后门玻璃外面好像贴着一张脸。」'], lines2: ['「我腿发软，不敢一个人过操场。」', '「能带我一起出去吗？」'], bark: ['黑板上是什么……', '后门有人！', '别丢下我。'] },
      { name: '老马 · 校门传达室', act: 'pace', lines: ['老马裹着旧棉袄，收音机早就只剩沙沙声。「门房的闸我拉下来又推上去，教学楼的灯根本不听使唤。」', '「外头的路灯全被雾罩住了，像换了个地界。」'], lines2: ['「我在这守了八年大门，今晚这阵仗我是真没见过。」', '「你往前走，我紧跟着。」'], bark: ['收音机没声了……', '外头怎么黑成这样。', '闸刀没跳啊。'] },
      { name: '何老师 · 理化实验员', act: 'peek', lines: ['何老师穿着沾灰的实验服，靠在仪器柜边喘气。「实验室的福尔马林瓶自己震响了十几秒，可外头根本没过车。」', '「空气冷得能看见白气，这绝不是普通停电。」'], lines2: ['「器材室那边我也看过了，根本出不去。」', '「咱俩结伴往南门走吧。」'], bark: ['怎么这么冷……', '瓶子在响。', '手机没信号了。'] },
      { name: '阿明 · 美术生', act: 'crouch', lines: ['阿明怀里抱着一卷画纸，指节发白。「画室里的石膏像明明面朝讲台，刚才手电一扫，全扭头冲着门外。」', '「我连画架都没收就跑出来了。」'], lines2: ['「再待下去我要疯了，你带我出去行不行？」', '「我绝不掉队。」'], bark: ['石膏像动了……', '别往画室看。', '快出去吧。'] }
    ],
    qizhong: [
      { name: '张伟 · 高三(7)班学生', act: 'crouch', lines: ['张伟缩在天井回廊的柱子后，声音发颤。「刚才高三七班的点名簿多了一个黑漆漆的名字。」', '「我明明没看见谁进教室，可广播里一直在念班里人的名字。」'], lines2: ['「杨间？不对……你是来救我们的吧？」', '「这回字楼绕得我头晕，我死跟着你。」'], bark: ['广播别念了……', '天井里有东西。', '七班的门自己开了。'] },
      { name: '王老师 · 政教处主任', act: 'pace', lines: ['王老师扯松了领带，满头冷汗。「教学楼四面围着回廊，我绕着天井走了三圈，每回都回到同一间教室门口。」', '「外面天黑得不正常，连月光都没有。」'], lines2: ['「我打过报警电话，接通了只有电流杂音。」', '「你带路，我听你的。」'], bark: ['又走回来了……', '广播室谁在说话？', '电话打不通。'] },
      { name: '李珊 · 高三(8)班学生', act: 'crouch', lines: ['李珊抱着双膝坐在墙根，眼睛红肿。「刚才教室后门咚咚响了几下，前排同学去开门，门外头空荡荡的。」', '「等我们再看他，他已经倒在讲台边了。」'], lines2: ['「我不敢一个人在回廊里走。」', '「带上我吧，我不出声，就跟着你。」'], bark: ['别去开门……', '天井雾好重。', '我想回家。'] },
      { name: '刘阿姨 · 七中宿管', act: 'peek', lines: ['刘阿姨把一串宿舍钥匙攥在掌心。「晚自习下课铃早过了半小时，一个学生也没回宿舍楼。」', '「我进教学楼找人，刚踏进门洞，身后的铁门就自己合上了。」'], lines2: ['「这教学楼冷得像冰窖。」', '「年轻人你胆子大，我跟着你出去。」'], bark: ['门自己关了……', '学生们都在哪儿？', '太冷了。'] },
      { name: '老方 · 图书馆管理员', act: 'pace', lines: ['老方拿着半截断掉的木尺。「图书馆的灯闪了两下就灭了，黑暗里听见书页自己一页一页翻动。」', '「天井那棵老树底下，刚才站着个人影。」'], lines2: ['「书库里没有后门，只能从南门穿堂出去。」', '「咱俩一起走吧。」'], bark: ['谁在翻书？', '树底下站着人……', '别落单。'] },
      { name: '陈浩 · 广播站学生', act: 'crouch', lines: ['陈浩脸色惨白，耳机线绕在脖子上。「广播台的总电源我亲手拔了！可喇叭里还在放沙沙声和脚步声。」', '「我不敢再回播音室了。」'], lines2: ['「你能不能带我冲出这栋楼？」', '「我跑得动，绝不拖后腿。」'], bark: ['电源明明拔了……', '喇叭又响了。', '别回头看天井。'] },
      { name: '吴老师 · 化学老师', act: 'peek', lines: ['吴老师靠在走廊窗台边喘气。「我在这教了十年书，七中头一回半夜起这么浓的阴雾。」', '「刚才好几个方向同时传出动静，不知道里面到底有几个东西。」'], lines2: ['「走南边穿堂口出去，我给你看着两边。」', '「一定保持冷静。」'], bark: ['雾太浓了……', '哪里在响？', '稳住。'] }
    ],
    community: [
      { name: '老陈 · 702 住户', act: 'peek', lines: ['老陈穿着睡衣外面套了件夹克，拖鞋都跑丢了一只。「门外头有人学我儿子声音敲门，可我儿子明明在屋里睡着。」', '「我跑下楼想找保安，整个小区静得连狗都不叫了。」'], lines2: ['「七号楼那两部电梯邪门得很，按一下能直接串到另一头。」', '「兄弟你带路，我跟着你出小区。」'], bark: ['谁在敲门……', '电梯自己开了。', '保安去哪儿了？'] },
      { name: '王师傅 · 物业夜班保安', act: 'pace', lines: ['王师傅拎着橡皮警棍，手电筒一闪一闪。「十点以后，七号楼的声控灯没人走自己一层层亮起来。」', '「我进楼道查了一圈，每级台阶上都是湿脚印。」'], lines2: ['「小区大门那边全是黑雾，我一个人不敢硬闯。」', '「你是专业来处理这事的吧？我跟你走。」'], bark: ['声控灯又亮了……', '哪来的湿脚印。', '对讲机全是雪花。'] },
      { name: '张阿姨 · 201 住户', act: 'crouch', lines: ['张阿姨怀里抱着个旧布包，声音发抖。「家里水龙头突然流黑水，我出门找物业，刚进院子路灯就暗成了红的。」', '「对面单元楼窗户里好像一直有人往下看。」'], lines2: ['「这小区不能待了，小伙子带我出去吧。」', '「我就跟在你身后两步远。」'], bark: ['楼上有人在看……', '水怎么发黑了。', '快出去吧。'] },
      { name: '小陆 · 加班程序员', act: 'crouch', lines: ['小陆背着双肩包蹲在花坛边，手机屏幕一片无服务。「我刚进小区院子，导航和信号瞬间全断。」', '「刚才走过去个人影，连脚步声都没有。」'], lines2: ['「咱俩一块儿走吧，一个人太毛了。」', '「你往哪儿走我就往哪儿走。」'], bark: ['怎么全无服务了……', '刚才那谁？', '好冷。'] },
      { name: '老刘 · 水电维修工', act: 'pace', lines: ['老刘挎着工具袋，满脸愁容。「三号楼配电房的闸刀拉死了，楼道里的灯照样亮着。」', '「水表一夜走了好几吨，可楼道里一滴积水都没有。」'], lines2: ['「我修了一辈子电线，这绝对不是电路问题。」', '「带我一块儿撤出去吧。」'], bark: ['不是跳闸……', '水表怎么还在转。', '别碰那根线。'] },
      { name: '阿杰 · 夜宵外卖员', act: 'peek', lines: ['阿杰扣着头盔，电动车钥匙攥在手里。「送个夜宵进七号楼，刚进院子大门就雾蒙蒙找不着出路了。」', '「客户电话打不通，单子早超时了，命要紧。」'], lines2: ['「哥们你看着有办法，带我出这片雾吧。」', '「我不乱跑，紧跟你后头。」'], bark: ['大门在哪边……', '电话打不通。', '单子不要了。'] },
      { name: '李奶奶 · 102 住户', act: 'crouch', lines: ['李奶奶扶着墙慢慢喘气。「老伴刚出去倒垃圾，半个钟头没回来，院子里冷飕飕的。」', '「路灯底下的影子看着不对劲，比人高出一大截。」'], lines2: ['「孩子，你领着我往外头走吧。」', '「我慢慢走，不添乱。」'], bark: ['老头子……', '影子不对劲。', '天怎么这么黑。'] }
    ],
    huanggang: [
      { name: '冯老汉 · 村口守夜老农', act: 'crouch', lines: ['冯老汉蹲在土墙根下，旱烟袋早就灭了。「天黑前就说了要关门熄灯，祠堂那口黑棺材一响，全村就起大雾。」', '「路全变了，走着走着又绕回老井边。」'], lines2: ['「外头来的后生，你能带我走出黄岗村不？」', '「村道上走的早就不是熟人了。」'], bark: ['祠堂响了……', '别往老井边靠。', '天怎么还不亮。'] },
      { name: '老周 · 失联调查员', act: 'peek', lines: ['老周把湿透的记录本塞进怀里，脸色铁青。「我比你早进村半天。这整个黄岗村已经被鬼域罩死了。」', '「进村的路在背后彻底消失了，只剩南边村口还有一丝缝隙。」'], lines2: ['「别轻信屋里的咳嗽声和敲门声。」', '「你是大昌市来的吧？我跟你一起杀出去。」'], bark: ['村子不对劲……', '雾越来越浓了。', '别分散。'] },
      { name: '小郑 · 迷路驴友', act: 'crouch', lines: ['小郑背着登山包缩在磨坊墙角，头灯忽明忽暗。「导航把我们导进这条土路，车熄火后同行两人一转眼就没影了。」', '「这村子安静得可怕，连虫叫都没有。」'], lines2: ['「大哥救命，我彻底迷失方向了！」', '「我就跟在你后头，绝不乱逛。」'], bark: ['车打不着火了……', '他们去哪儿了？', '雾里有人！'] },
      { name: '大栓 · 返乡青年', act: 'pace', lines: ['大栓攥着一根木扁担，额头全是冷汗。「回老家扫墓碰上这鬼天气，祠堂大门自己开了。」', '「晒谷场那口枯井，半夜里往外冒白烟。」'], lines2: ['「咱俩靠着走，互相看个后背。」', '「我知道村口朝南，可雾大得辨不清。」'], bark: ['井里冒烟了……', '祠堂门开了。', '别走散。'] },
      { name: '吴大夫 · 乡村赤脚医生', act: 'peek', lines: ['吴大夫背着掉漆的药箱。「村东头倒下那几个人我摸过脉，身上冰凉，一点外伤都没有。」', '「这病我治不了，这根本不是人害的。」'], lines2: ['「留在这村里只有死路一条，带上我一起走吧。」', '「我跟着你走南口。」'], bark: ['没脉了……', '不是病……', '冷得透骨头。'] },
      { name: '赵木匠 · 村里老木匠', act: 'pace', lines: ['赵木匠腰里别着墨斗，脸色难看。「堂屋里停的那口黑棺材，木料沉得邪门，根本不是村里打的。」', '「刚才我听见棺材板响了两声。」'], lines2: ['「后生你胆识过人，我跟你走。」', '「别进荒屋太深。」'], bark: ['棺材响了……', '墨斗不管用。', '快出村吧。'] },
      { name: '阿强 · 货运司机', act: 'crouch', lines: ['阿强缩在粮仓边上，手机举半天没一格信号。「拉货走省道抄近路拐进这村，大灯照出去三米全是白雾。」', '「后视镜里看见车尾站着个人，下车啥也没有。」'], lines2: ['「车我先不要了，带我活着离开这地方。」', '「哥们你走前头。」'], bark: ['雾太厚了……', '后视镜有人。', '没信号了。'] }
    ],
    gujie: [
      { name: '阿福 · 当铺学徒', act: 'crouch', lines: ['阿福躲在朱红柜台后面，手里死死攥着块旧铜钱。「入夜后街口牌坊底下起了一层灰雾，街里的红灯笼自己亮了。」', '「掌柜的交代过，今晚进街的客人多半不是活人。」'], lines2: ['「客官你身上带着阳气，带我出南街口吧。」', '「铺子里的老物件可别乱摸。」'], bark: ['灯笼自己亮了……', '不是活人。', '快出街口吧。'] },
      { name: '马老板 · 古玩行店主', act: 'pace', lines: ['马老板穿着长衫，手里的折扇抖个不停。「我在这条老街开了二十年铺子，头一回碰上整条街的路自己挪窝。」', '「同一块寿衣铺的招牌，我刚才一连路过了三回。」'], lines2: ['「你是懂行的人，我跟着你准没错。」', '「别往窄巷子深处钻。」'], bark: ['怎么又是这招牌……', '路在动！', '阴风好大。'] },
      { name: '沈先生 · 迷路收藏家', act: 'peek', lines: ['沈先生提着皮箱靠在石柱旁。「听说这条古街晚上有奇货，刚过牌坊手机就没了信号，身后的现代马路全变成了青石板。」', '「刚才纸扎铺门口那个纸人，好像转头看了我一眼。」'], lines2: ['「东西我不要了，只想回到正常世界。」', '「带我一起走吧。」'], bark: ['纸人动了……', '马路去哪儿了？', '这什么鬼地方。'] },
      { name: '小七 · 纸扎铺伙计', act: 'crouch', lines: ['小七缩在药材铺屋檐下，脸色发青。「后半夜风一吹，店里扎的纸人全站到街当间去了。」', '「街尾那间冥器库半夜传出敲打声，里头明明没人。」'], lines2: ['「大哥带我出去吧，我再也不守夜了。」', '「我就紧贴着你走。」'], bark: ['纸人出门了……', '街尾在响。', '别离开主街。'] },
      { name: '老孙 · 药材馆掌柜', act: 'pace', lines: ['老孙手里抓着一把干艾草，可一点气味都闻不到。「街上的阴雾把气味都吞了，连灯笼光都照不过两丈远。」', '「刚才有个黑影从牌坊底下飘过去，脚不沾地。」'], lines2: ['「你走前头，我给你看着两边铺门。」', '「保命要紧。」'], bark: ['雾吞光了……', '脚不沾地！', '南口在哪边？'] },
      { name: '二柱 · 茶寮跑堂', act: 'peek', lines: ['二柱把抹布搭在肩上，手一直在抖。「茶寮里半夜坐进来个不点茶的客人，头一直低着，影子拖得老长。」', '「我趁他没抬头，从侧门溜出来了。」'], lines2: ['「客官带我走一段吧，一个人过牌坊太吓人。」', '「我绝不拖累你。」'], bark: ['茶寮里那位……', '影子好长。', '快离开这儿。'] },
      { name: '老陈头 · 街口算命先生', act: 'crouch', lines: ['老陈头收起布幡缩在墙角。「今晚卦象全乱了，整条鬼街都在往里收口子。」', '「红灯笼照不到的巷子，进去就难再出来。」'], lines2: ['「后生你命硬，老头子厚着脸皮跟你走一程。」', '「稳住心神。」'], bark: ['卦象全乱了……', '口子在收。', '别进暗巷。'] }
    ],
    subway: [
      { name: '老郑 · 末班车司机', act: 'pace', lines: ['老郑戴着歪斜的制服帽，对讲机只剩刺耳杂音。「三号线末班车明明已经回库了，可刚才隧道里又开进来一列没开车灯的空车。」', '「站台屏蔽门自己全弹开了，冷风直往站厅里灌。」'], lines2: ['「控制室联络不上地面，只能从南边进站口硬闯出去。」', '「你带路，我跟着你。」'], bark: ['车灯没开……', '屏蔽门自己开了。', '调度听得见吗？'] },
      { name: '小周 · 夜班站务员', act: 'crouch', lines: ['小周躲在检票闸机后面，手里攥着引导荧光棒。「广播突然开始循环播报十年前停用的老站名。」', '「刚才有个瘦长影子顺着铁轨走进隧道，监控画面瞬间全黑。」'], lines2: ['「站台太长了，我一个人不敢往出口走。」', '「带上我一起吧。」'], bark: ['旧站名……', '隧道里有人走。', '荧光棒暗了。'] },
      { name: '林小姐 · 滞留上班族', act: 'crouch', lines: ['林小姐抓着通勤包蹲在长椅后，高跟鞋都脱了拎在手里。「加班赶末班车，进站才发现闸机全停了，出口卷帘门拉了下来。」', '「站台的风越来越冷，像从地底深处吹上来的。」'], lines2: ['「你能带我找到出去的路吗？」', '「我跟着你走，不会乱叫的。」'], bark: ['卷帘门落下来了……', '风好冷。', '手机没信号。'] },
      { name: '老杨 · 隧道检修工', act: 'peek', lines: ['老杨穿着反光背心，安全帽灯一闪一灭。「下轨巡检时听见铁轨嗡嗡震，可区间里根本没排车。」', '「转过身一看，刚才还亮着的站台灯暗了一大半。」'], lines2: ['「配电房那边我也看了，压根没跳闸。」', '「兄弟咱俩结伴往站厅外撤。」'], bark: ['铁轨在震……', '灯暗了一半。', '不是断电。'] },
      { name: '小唐 · 地铁安检员', act: 'crouch', lines: ['小唐缩在安检机传送带旁。「刚才 X 光机自己亮屏，传送带上明明空无一物，屏幕里却扫出个蜷缩的人影。」', '「我吓得直接拔了插头，可屏幕过了十秒又亮了。」'], lines2: ['「这班我没法值了，带我出去吧。」', '「我走你后头。」'], bark: ['传送带没人啊……', '屏幕又亮了。', '谁在那儿？'] },
      { name: '阿哲 · 通宵大学生', act: 'peek', lines: ['阿哲背着吉他包靠在柱子边。「从站台捡了部碎屏手机，相册里全是隧道口的照片，每翻一张里面那团黑影就近一步。」', '「我赶紧把手机扔回长椅底下了。」'], lines2: ['「哥们你看着特别镇定，我跟着你走！」', '「别走轨道那边，太黑了。」'], bark: ['那部手机……', '黑影变近了。', '快出站吧。'] },
      { name: '王阿姨 · 地铁保洁', act: 'pace', lines: ['王阿姨推着半倒的清洁车躲在立柱后。「拖站台地砖的时候，拖把老拖出一道发黑的湿印子，怎么擦都擦不干净。」', '「抬头一看，头顶的灯罩全结了水珠。」'], lines2: ['「小伙子带我一块儿出去吧。」', '「我不拖后腿。」'], bark: ['擦不干净……', '好冷的雾。', '出口在哪边？'] }
    ],
    hotel: [
      { name: '小苏 · 夜班前台', act: 'crouch', lines: ['小苏躲在大堂大理石柜台后面，手里捏着一张冰冷的 404 房卡。「404 号房从来没对外开过，可十点钟系统自己刷出了退房记录。」', '「退回来的房卡冻得直粘手，走廊的红地毯尽头一直在渗黑水。」'], lines2: ['「旋转门被外头的雾顶死了，出不去。」', '「你是来解决这事的吧？我跟着你。」'], bark: ['404 退房了……', '房卡好冰。', '走廊灯在闪。'] },
      { name: '李姐 · 客房保洁员', act: 'pace', lines: ['李姐把清洁推车横在身前。「三楼红毯上那块暗红污渍越擦越大，我转身拿抹布，推车上的毛巾全变成了湿的。」', '「走廊那么长，走到底感觉门牌号全换了一遍。」'], lines2: ['「别乱进没开灯的客房，里头透着邪气。」', '「我跟着你走大堂那边。」'], bark: ['污渍洗不掉……', '门牌号变了。', '走廊好长。'] },
      { name: '赵先生 · 出差住客', act: 'peek', lines: ['赵先生穿着皱巴巴的衬衫，领带挂在脖子上。「在 302 洗脸时低了一下头，再抬头镜子里的影子慢了半拍才抬起来。」', '「我连行李箱都没拿就冲出房间了。」'], lines2: ['「这酒店邪门透顶，能带我离开这里吗？」', '「我紧跟你身后。」'], bark: ['镜子里慢了半拍……', '电梯停了。', '大门打不开。'] },
      { name: '老徐 · 值班大堂经理', act: 'pace', lines: ['老徐攥着失灵的对讲机，脸色惨白。「监控室画面全切成了三楼长廊，每一秒都能看见不同房门自己开一条缝。」', '「整栋酒店的电话线全断了。」'], lines2: ['「你是总部派来的？太好了，大堂朝南，我陪你一块儿走。」', '「红毯走廊里可别分散。」'], bark: ['房门自己开了……', '监控全黑了。', '谁在走廊尽头？'] },
      { name: '老潘 · 工程部电工', act: 'peek', lines: ['老潘拎着工具箱。「三楼声控灯坏了，没人走路的时候反而一盏一盏顺着红毯往大堂亮过来。」', '「就像有什么看不见的东西正一步步走过来。」'], lines2: ['「我修不了这个，咱俩搭个伴撤吧。」', '「我走你后头照应着。」'], bark: ['灯一路亮过来了……', '不是电路故障。', '快离开长廊。'] },
      { name: '林女士 · 308 房客', act: 'crouch', lines: ['林女士裹着酒店浴袍外披大衣，抖得说不成句。「门外头每隔几分钟就有敲门声，透过猫眼看出去，走廊红毯上空无一人。」', '「可门把手一直在轻轻往下压。」'], lines2: ['「求求你带我出去，我不敢回房间了。」', '「我跟着你走。」'], bark: ['门把手在动……', '猫眼外头没人。', '救命……'] },
      { name: '老贺 · 酒店保安队长', act: 'pace', lines: ['老贺把防暴叉紧握在手。「西翼洗衣房里头温度低得像冰库，刚才两个巡楼保安进去就没再回话。」', '「凯撒大酒店今晚怕是出大事了。」'], lines2: ['「兄弟你比我有办法，我听你指挥。」', '「咱们一起往南门突围。」'], bark: ['巡楼的没回话……', '洗衣房好冷。', '稳住阵脚。'] }
    ],
    funeral: [
      { name: '陈师傅 · 夜班入殓师', act: 'pace', lines: ['陈师傅摘下半只乳胶手套，神色凝重。「今天送来的那具无名尸，白布盖上去不到十分钟就浸透了黑水。」', '「灵堂里温度骤降，连供桌前的长明烛火苗都直挺挺的。」'], lines2: ['「我干这行十五年，知道今晚这事压不住了。」', '「你看着是行家，我跟着你走。」'], bark: ['白布透黑水了……', '火苗怎么不动。', '冷库门响了。'] },
      { name: '老周 · 守夜值班员', act: 'peek', lines: ['老周缩在登记室门后，手里攥着值班日志。「今晚告别厅根本没排家属守灵，可后半夜里头一直隐约传出动静。」', '「骨灰堂里摆着的几只瓷坛，自己全转过头冲着门口。」'], lines2: ['「前院石阶外头全是浓雾，我一个人不敢跨出去。」', '「小伙子带我一程吧。」'], bark: ['今天没人守灵啊……', '瓷坛转过去了。', '雾进院子了。'] },
      { name: '王师傅 · 火化炉操作员', act: 'pace', lines: ['王师傅满手灰尘，额头全是冷汗。「三号火化炉根本没点火，炉门缝里却呼呼往外倒灌冷风。」', '「我听见后廊里有人拖着步子来回走。」'], lines2: ['「后廊没有出口，只能穿过中央灵堂走南院大门。」', '「咱俩搭个伴吧。」'], bark: ['三号炉没点啊……', '冷风从炉里吹出来。', '别去北后廊。'] },
      { name: '林小姐 · 守灵家属', act: 'crouch', lines: ['林小姐穿着黑色丧服蹲在长椅后，肩膀直抖。「我只是来灵堂取落下的东西，刚进来大门就被阴风吹合上了。」', '「冰棺冷库那边一直有咚咚的撞击声。」'], lines2: ['「求你带我走出这片院子吧。」', '「我紧跟着你，不乱看。」'], bark: ['冷库里在撞门……', '太冷了……', '大门关上了。'] },
      { name: '小何 · 档案登记员', act: 'crouch', lines: ['小何抱着登记簿缩在桌下。「刚才电脑自己打出来一张火化单，姓名那一栏打的居然是我自己的名字。」', '「拔了网线屏幕还亮着。」'], lines2: ['「我再也不敢待在屋里了，带上我吧！」', '「你走哪儿我跟哪儿。」'], bark: ['单子上是我名字……', '电脑关不掉。', '快离开这里。'] },
      { name: '老刘 · 灵车司机', act: 'peek', lines: ['老刘把车钥匙攥出汗来。「车就停在前庭院子里，可发动机怎么拧都点不着火，仪表盘指针全停在零点。」', '「院墙外头的路灯全灭了。」'], lines2: ['「兄弟你带路，咱们冲出前院大门。」', '「我给你断后。」'], bark: ['车点不着火……', '院墙外全黑了。', '别分开走。'] },
      { name: '小陈 · 花圈店伙计', act: 'crouch', lines: ['小陈缩在东廊柱子边。「送完挽联准备走，一抬头发现院子里的柏树雾蒙蒙的，门楼都快看不清了。」', '「灵堂灵台那边好像多站了个人影。」'], lines2: ['「大哥带我出去吧，我脚软得迈不开步。」', '「我就跟在你背后。」'], bark: ['灵台边站着谁……', '雾越来越厚。', '我想回家。'] }
    ],
    mill: [
      { name: '老孙 · 夜班挡车工', act: 'pace', lines: ['老孙耳朵里还塞着防噪耳塞，满脸灰尘。「零点零五分一车间拉闸停机，可三号织布机自己又转了起来。」', '「梭子来回空打，坯布上全渗出黑乎乎的湿泥。」'], lines2: ['「大车间太旷了，灯一暗啥也看不清。」', '「你带路，我跟着你往装卸坪南门走。」'], bark: ['三号机自己转了……', '坯布渗黑泥了。', '灯怎么全暗了。'] },
      { name: '老潘 · 机修班长', act: 'peek', lines: ['老潘拎着大号扳手。「配电房总闸我亲手拉死并挂了锁，可机器还是在响。」', '「配电柜后头一直在渗冰水，顺着墙根往车间里流。」'], lines2: ['「厂里干了二十年，今晚这事透着邪门。」', '「咱俩一块儿走，互相照应。」'], bark: ['总闸挂了锁啊……', '水是冰的。', '不是机械故障。'] },
      { name: '小梅 · 质检女工', act: 'crouch', lines: ['小梅缩在成品布垛后头，声音发颤。「夜班表上今晚明明只有四个人，打卡机却多打出一条三年前注销工号的记录。」', '「更衣室里头的铁柜门刚才啪啪响了一排。」'], lines2: ['「我不敢一个人穿过那么大的织布车间。」', '「能带我一起出去吗？」'], bark: ['多了一个工号……', '铁柜在响。', '别丢下我。'] },
      { name: '老马 · 门卫大爷', act: 'pace', lines: ['老马披着军大衣站在墙根。「巡夜回来发现厂区装卸坪全被黑雾围住了，大铁门外面寂静无声。」', '「锅炉房烟囱没烧煤，可屋里冷得像冬天。」'], lines2: ['「你是上面派来查这厂子的吧？我跟你走。」', '「装卸坪朝南就是大门。」'], bark: ['厂区起黑雾了……', '锅炉没烧啊。', '谁在车间里？'] },
      { name: '大刘 · 搬运工', act: 'peek', lines: ['大刘攥着铁钩靠在柱子边。「棉纱库那边黑洞洞的，刚才有个穿蓝工装的背影一闪就钻进织布机排里去了。」', '「我喊了两声老张，没人答应。」'], lines2: ['「哥们你眼神稳，我跟着你杀出去。」', '「我给你看着侧面。」'], bark: ['穿蓝工装的谁……', '没人答应。', '别进机排深处。'] },
      { name: '周会计 · 加班财务', act: 'crouch', lines: ['周会计抱着账本蹲在办公桌旁。「留下来核对月底单子，停电后走廊里一直有拖拉铁链的刺耳声音。」', '「办公室窗户外面雾蒙蒙的，连货车轮廓都看不清。」'], lines2: ['「账本我不要了，带我活着离开厂区吧。」', '「我紧紧跟着你。」'], bark: ['拖铁链的声音……', '雾封门了。', '手机打不通。'] },
      { name: '老赵 · 锅炉房师傅', act: 'pace', lines: ['老赵拿着通火钩。「锅炉早熄火两小时了，可管道里一直咕咚咕咚响，像有什么东西在管子里爬。」', '「厂房顶棚掉下来的灰全是湿冷的。」'], lines2: ['「这旧厂子不能再待了，咱们往南门装卸坪撤。」', '「我跟着你走。」'], bark: ['管子里在响……', '灰都是冷的。', '快出去吧。'] }
    ],
    mountain: [
      { name: '老程 · 守山护林员', act: 'pace', lines: ['老程披着迷彩雨衣靠在松树干旁，手电电量只剩最后一格。「守了十五年山，头一回见大雾把整座山头罩死。」', '「山顶那座破山神庙明明塌了半边，今晚里头却透出暗红火光。」'], lines2: ['「山道朝南下山就是山门牌坊，你带路，我跟你一块儿撤。」', '「千万别往东坡乱葬岗深处钻。」'], bark: ['山雾封路了……', '庙里有火光。', '林子里有脚步声！'] },
      { name: '小沈 · 迷路登山客', act: 'crouch', lines: ['小沈背着登山包缩在巨石后面，嘴唇冻得发紫。「天黑前我们明明沿着青石山道往山下走，可走了两小时反而爬到了更高的山脊上。」', '「队友的头灯光刚才还在松林那头晃，一眨眼就灭了。」'], lines2: ['「大哥带我下山吧，我手机完全没信号！」', '「我就紧跟在你身后。」'], bark: ['指南针乱转……', '队友去哪了？', '雾里好像有墓碑。'] },
      { name: '阿林 · 采药山民', act: 'peek', lines: ['阿林背着竹药篓，额头直冒冷汗。「傍晚在半山溪边采草药，听见枯林里有人一板一眼地数步子。」', '「抬头一看，浓雾里站着个影子，离我不到十丈远。」'], lines2: ['「这座荒山入夜沾了邪气，咱俩搭个伴下山门吧。」', '「我给你盯着两侧松林。」'], bark: ['林子里在数步子……', '水声停了。', '快下山吧。'] },
      { name: '赵队长 · 搜救队员', act: 'pace', lines: ['赵队长胸前挂着只剩静电声的对讲机。「进山找失联的登山客，刚过山门所有 GPS 信号就断了。」', '「乱葬岗那边新立了几块没字的石碑，泥土还是湿的。」'], lines2: ['「你是上面派来处理的？好，我听你安排，一起撤回山门。」', '「保持视线，别被山雾冲散。」'], bark: ['对讲机全哑了……', '新立的石碑。', '稳住别跑散。'] },
      { name: '周老伯 · 老猎户', act: 'peek', lines: ['周老伯攥着一把生锈的柴刀柄，脸色发灰。「猎户木屋的门闩刚被人从外头推过，可门槛外的湿泥上连个脚印都没留。」', '「山风一停，整座山安静得连夜鸟都不敢叫。」'], lines2: ['「后生你身上有定力，带老头子一起出山门吧。」', '「山神庙前那块空地邪门得很。」'], bark: ['门槛外没脚印……', '夜鸟全哑了。', '别去山神庙后头。'] },
      { name: '小孟 · 地质勘测员', act: 'crouch', lines: ['小孟抱着测绘仪箱缩在古祠屋檐下。「本来是来测山坡沉降的，结果整座山道的坡度仪器全报错。」', '「雾越浓，树影长得越像人。」'], lines2: ['「我不测了，带我走出这片山林吧！」', '「我走你后头绝不乱跑。」'], bark: ['仪器全乱了……', '树影在动！', '我想下山。'] },
      { name: '王师傅 · 货车抛锚司机', act: 'crouch', lines: ['王师傅裹着棉袄蹲在山门坡道旁。「走盘山公路车子突然熄火，下车找人帮忙，一脚踏进雾里就找不到公路了。」', '「身后那条柏油路凭空变成了青石山阶。」'], lines2: ['「哥们救命，带我回到正常路上吧。」', '「我一步不离跟着你。」'], bark: ['公路不见了……', '好冷的山风。', '那边有灯笼？'] }
    ]
  };
  var _NPC_ID_IDX = {};
  for (var _ni2 = 0; _ni2 < NPC_POOL.length; _ni2++) _NPC_ID_IDX[NPC_POOL[_ni2].id] = _ni2;
  function npcPersonaOf(state, entOrWho) {
    var who = typeof entOrWho === 'string' ? entOrWho : (entOrWho && entOrWho.who);
    var base = NPCS[who] || null;
    var scId = (state && (state.scene || (state.env && state.env.scene))) || 'mall';
    var pool = SCENE_NPC_PERSONAS[scId];
    if (!pool || !pool.length) return base;
    var idx = _NPC_ID_IDX[who];
    if (idx === undefined) idx = 0;
    return pool[idx % pool.length] || base;
  }

  // 从 12 人里抽：4 个还活着（躲着，只会讲自己的话），3 个一进来就已经倒下（留个身份和一句可看的尸体描述）
  // 顺便给这一局随机定一个“根”（它留在这一层的源头，藏在某个房间里，要自己找）
  function makeNpcPlan() {
    var pool = NPC_POOL.slice();
    for (var i = pool.length - 1; i > 0; i--) { var j = Math.floor(Math.random() * (i + 1)); var t = pool[i]; pool[i] = pool[j]; pool[j] = t; }
    var nAlive = Math.min(NPC_COUNT, pool.length);
    var list = [], dead = [];
    for (var q = 0; q < nAlive; q++) list.push({ who: pool[q].id, name: pool[q].name });
    for (var d = 0; d < NPC_DEAD && nAlive + d < pool.length; d++) {
      var pp = pool[nAlive + d];
      dead.push({ who: pp.id, name: pp.name, line: CORPSE_LINES[Math.floor(Math.random() * CORPSE_LINES.length)] });
    }
    var rt = RECOVER_ITEMS[Math.floor(Math.random() * RECOVER_ITEMS.length)];
    // 这一趟盘踞着的“第二只鬼”（60% 出现）：把它按在左眼上 → 两只鬼死机融合 → 鬼眼能开到四档
    var gl = Math.random() < 0.6 ? { name: '一团蜷着的鬼影', look: '它缩成一团，没有脸。你能感觉到左眼里那只在饿。' } : null;
    // 房间里散落的灵异残物 1~2 件
    var rp = RELICS.slice();
    for (var si = rp.length - 1; si > 0; si--) { var sj = Math.floor(Math.random() * (si + 1)); var st = rp[si]; rp[si] = rp[sj]; rp[sj] = st; }
    var relics = [];
    var rn = rint0(1, 2);
    for (var ri = 0; ri < rn && ri < rp.length; ri++) relics.push({ name: rp[ri].name, look: rp[ri].look });
    return { list: list, dead: dead, recover: { name: rt.name, look: rt.look }, root: { name: rt.name, look: rt.look }, ghostling: gl, relics: relics };
  }
  function rint0(a, b) { return a + Math.floor(Math.random() * (b - a + 1)); }

  // ---------- 结局 ----------
  var ENDING_ORDER = ['capture', 'settle', 'banish', 'escape', 'revive', 'devoured'];
  var FRAG = { ying: '影', ku: '哭', sheng: '绳', qiao: '叩', jing: '镜', guiying: '婴', paijian: '肩', jiaoming: '名', kesou: '咳', guihua: '画', guicha: '差', chaidao: '刀' };
  var ENDINGS = {
    capture: {
      dead: false, kind: '关押成功', title: '黄金盒合死了',
      lines: [
        '黄金盒扣死的那一刻，盒壁沉闷地撞了两下，随后彻底安静下来。',
        '纯金隔绝了灵异。那股阴冷的注视感消失了，周围的空气重新开始流动。',
        '你提着沉重的箱子往外走，额头上的鬼眼缓缓闭合，皮下残留着灼烧般的刺痛。',
        '卫星手机恢复了信号。接线员在电话那头登记归档：「' + CASE_NAME + '事件，确认关押，结案。」'
      ],
      linesDomain: [
        '鬼域压制到了极限，猩红光线把厉鬼死死钉在原地。',
        '不需要棺材钉，你直接把黄金盒扣了下去。盒盖合严，里面的撞击声很快停了。',
        '红光散去，现场只剩下断电后的死寂。',
        '卫星手机接通总部，接线员做完记录：「' + CASE_NAME + '事件，确认关押，结案。」'
      ],
      reward: '获得：灵异拼图',
      hint: ''
    },
    settle: {
      dead: false, kind: '任务完成', title: '物品已回收',
      lines: [
        '你将这件阴冷的灵异物品封好带离现场，它表面的异动很快平息了。',
        '身后的黑暗松动下来，笼罩建筑的压抑感随之消退。',
        '灯依然没有亮，但封锁区内的灵异活跃度已经降到安全线以下。',
        '卫星手机响起，总部接线员确认登记：「' + CASE_NAME + '，物品已回收，结案。」'
      ],
      reward: '事件平息',
      hint: ''
    },
    banish: {
      dead: false, kind: '任务完成', title: '鬼域放逐',
      lines: [
        '五层鬼域瞬间扩张，猩红光线将厉鬼彻底吞没。',
        '红光向内一收，那只厉鬼连同它的灵异影响被强行送离了这片空间。',
        '额头皮下滚烫，但封锁区内已经空了。',
        '卫星手机恢复通讯，总部接线员完成归档：「' + CASE_NAME + '，事件平息，结案。」'
      ],
      reward: '事件平息',
      hint: ''
    },
    escape: {
      dead: false, kind: '生还 · 撤离', title: '撕开鬼域',
      lines: [
        '鬼眼的红光硬生生切进了封锁线，厚重的阴霾像幕布一样被撕开一道口子。',
        '你强顶着复苏反噬冲出了缺口，冷风灌进肺里，外面仍是正常的现实世界。',
        '你活下来了，但' + CASE_NAME + '里的灵异事件并没有解决。'
      ],
      reward: '评级：C',
      hint: ''
    },
    revive: {
      dead: true, kind: '死亡 · 厉鬼复苏', title: '厉鬼复苏',
      lines: [
        '体内的平衡彻底崩塌了。',
        '皮肤底下传来撕裂般的剧痛，一只又一只猩红的鬼眼不受控制地睁开，身体迅速变得冰冷僵硬。',
        '意识沉入黑暗前的最后一刻，失控的红光吞没了整片空间。',
        '大昌市负责人杨间，死于厉鬼复苏。'
      ],
      reward: '',
      hint: ''
    },
    devoured: {
      dead: true, kind: '死亡 · 触犯规律', title: '死于灵异袭击',
      lines: [
        '刺骨的阴冷瞬间钻进了骨头缝里。',
        '你触犯了它的杀人规律。几乎没有反抗的余地，灵异力量直接侵入了身体，意识在几秒内彻底中断。',
        '四周重归死寂。卫星手机掉在地上，屏幕上的定位红点闪了两下，灭了。'
      ],
      reward: '',
      hint: ''
    }
  };

  // 精准法医级死亡归因：杜绝“被柴刀反噬死却显示被鬼带走”、“八音盒曲终索命却显示触犯规律”或“鬼画/哭声侵蚀致死却只说鬼眼醒了”等错配。
  function describeDeath(state, id, info) {
    info = info || {};
    var killer = info.killer || (state && state.ghostKind) || 'ying';
    var gh = GHOSTS[killer] || { name: '未知厉鬼' };
    var dk = (state && state.diff) || 'B';
    var cause = info.cause || (info.curse ? 'music_curse' : (id === 'revive' ? ((state && state.lastErosionCause) || 'eye_drain') : 'ghost_strike'));

    if (cause === 'chaidao_footprint') {
      return {
        kind: '死亡 · 媒介隔空斩杀',
        title: '脚印媒介被柴刀鬼隔空斩杀',
        lines: [
          '高大腐烂的男尸在远处踩中了你走过留下的脚印，一具与你一模一样的血红虚影在脚印上方浮现。',
          '生锈的柴刀对着虚影猛然劈下——无视距离与墙体，恐怖的规则斩击瞬间穿透你的身躯，带走九成生命。',
          '没有点燃足够燃烧的红鬼烛抵挡，躯体当场斜裂倒地。下次面对柴刀鬼，切记蹲伏潜行(C)少留脚印、绕开积水，或点烛硬扛。'
        ],
        how: '「柴刀鬼」踩中玩家留下的脚印媒介并隔空劈斩虚影，触发九成生命必中斩击身亡'
      };
    }
    if (cause === 'knife') {
      return {
        kind: '死亡 · 灵异反噬',
        title: '柴刀反噬致死',
        lines: [
          '生锈的柴刀劈中媒介的刹那，恐怖的等价反噬顺着刀柄倒灌进你的身躯。',
          '既无足量红鬼烛代扛，也没有余血承受九成生命的割裂——身体当场被无形规则切开，生机瞬间断绝。',
          '老旧柴刀当啷坠地，刀锋上的锈迹似乎又厚了一分。'
        ],
        how: '挥动老旧柴刀劈中「' + gh.name + '」' + (info.viaMedium ? '地面媒介脚印' : '本体媒介') + '，触发九成生命等价反噬而亡'
      };
    }
    if (cause === 'music_curse') {
      return {
        kind: '死亡 · 必死诅咒',
        title: '八音盒曲终索命',
        lines: [
          '诡异而清脆的八音盒旋律戛然而止，最后一个音符坠进死寂。',
          '三十五秒的续命结束了。你没能在曲终之前结案，也没来得及动用七层或八层鬼域重启自身。',
          '必死诅咒准时兑现。心脏在零点一秒内彻底停跳，脸上还残留着强撑的血丝。'
        ],
        how: '八音盒 35 秒续命旋律播放完毕，未在曲终前结案或以 7/8 层重启化解，死于八音盒必死诅咒'
      };
    }
    if (cause === 'paijian_lookback') {
      return {
        kind: '死亡 · 触犯规律',
        title: '回头直面拍肩鬼',
        lines: [
          '肩膀骤然一沉的那一刻，本能战胜了克制——你还是回了头。',
          '视网膜映出一截青灰枯瘦的小臂，湿冷掌心顺着脖颈瞬间攥碎了你的生机。',
          '拍肩鬼的铁律从未失手：被拍中后四秒内回头者，必死无疑。'
        ],
        how: '肩膀被「拍肩鬼」拍中后忍不住回头直视，触犯杀人规律当场毙命'
      };
    }
    if (cause === 'jiaoming_call') {
      return {
        kind: '死亡 · 触犯规律',
        title: '闻声应答遭勾魂',
        lines: [
          '黑暗里响起呼喊你名字的声音，你下意识按下了回应或动用了物件。',
          '话音未落，无形灵异瞬间灌满全身，意识如坠冰窟，生机在几秒内被彻底抽空。',
          '卫星手机摔落在地，听筒里仿佛还回荡着那一声呼唤。'
        ],
        how: '听见「鬼叫名」唤名时按 E 或操作物品应声，灵异侵蚀瞬间灌满身亡'
      };
    }
    if (id === 'revive' || cause === 'eye_drain' || cause === 'ku_cry' || cause === 'guihua_gaze' || cause === 'static_open' || cause === 'static_break' || cause === 'sent_bite' || cause === 'blink' || cause === 'tear' || cause === 'trap_break' || cause === 'pin_break') {
      if (cause === 'ku_cry') {
        return {
          kind: '死亡 · 灵异侵蚀',
          title: '哭声灌体致鬼眼复苏',
          lines: [
            '凄厉的哭声顺着惨白雾气钻进耳膜，体内本就摇摇欲坠的灵异平衡瞬间失守。',
            '皮肤底下传出撕裂般的剧痛，一只又一只猩红鬼眼不受控制地睁开，盖过了最后一点人的意识。',
            '你没能逃出哭声圈，倒在了鬼眼彻底复苏的红光里。'
          ],
          how: '滞留「哭坟鬼」哭声雾圈过久，灵异侵蚀灌满 100%，引发体内鬼眼失控复苏'
        };
      }
      if (cause === 'guihua_gaze') {
        return {
          kind: '死亡 · 诅咒复苏',
          title: '直视鬼画中咒复苏',
          lines: [
            '你用肉眼直视了那幅暗褐油画太久，画框里的红衣女子缓缓睁开了漆黑双目。',
            '画中诅咒疯狂拉高了灵异侵蚀，压制体内鬼眼的平衡轰然崩塌。',
            '意识沉入黑暗前的最后一刻，视野彻底被血红吞没。'
          ],
          how: '未开鬼眼持续肉眼直视「鬼画」，画中诅咒将灵异侵蚀推至 100% 导致厉鬼复苏'
        };
      }
      if (cause === 'static_open') {
        return {
          kind: '死亡 · 厉鬼复苏',
          title: '强启六层静止鬼域复苏',
          lines: [
            '你强行将鬼域叠至第六层，周遭世界确曾凝滞了一瞬——但这一瞬成了压垮平衡的最后一根稻草。',
            '启层反噬瞬间冲破了极限，皮下鬼眼全面失控睁开，整片空间被失控的猩红淹没。',
            '大昌市负责人杨间，力竭死于六层静止鬼域反噬。'
          ],
          how: '强行开启六层「静止鬼域」承受启层侵蚀代价，侵蚀冲破 100% 导致鬼眼复苏'
        };
      }
      if (cause === 'static_break') {
        return {
          kind: '死亡 · 鬼域反噬',
          title: '静止鬼域被撕裂反噬',
          lines: [
            dk + ' 级「' + gh.name + '」的恐怖灵异硬生生撕开了你的六层静止鬼域。',
            '鬼域崩碎的剧烈反噬回冲全身，体内平衡彻底崩溃，皮肤底下无数鬼眼失控睁开。',
            '面对高危厉鬼，静止鬼域从来只是争分夺秒的窗口。'
          ],
          how: dk + ' 级「' + gh.name + '」强行撕开六层静止鬼域，鬼域破碎反噬令侵蚀冲顶 100% 导致复苏'
        };
      }
      if (cause === 'sent_bite') {
        return {
          kind: '死亡 · 鬼域反噬',
          title: '放逐高危厉鬼遭反噬',
          lines: [
            '五层鬼域试图吞没并送走 ' + dk + ' 级「' + gh.name + '」，但它的灵异级别远超放逐上限。',
            '红光被硬生生顶回体内，猛烈反噬直接将侵蚀推破极限，鬼眼彻底失控复苏。',
            'A / S 级厉鬼送不走——强行放逐只会引火烧身。'
          ],
          how: '试图用五层鬼域送走 ' + dk + ' 级「' + gh.name + '」失败遭剧烈反噬，侵蚀满溢导致厉鬼复苏'
        };
      }
      if (cause === 'trap_break' || cause === 'pin_break') {
        return {
          kind: '死亡 · 压制反噬',
          title: cause === 'pin_break' ? '厉鬼挣钉反噬复苏' : '压制鬼域崩碎复苏',
          lines: [
            cause === 'pin_break'
              ? ('S 级「' + gh.name + '」硬生生挣松了棺材钉，爆开的灵异冲击瞬间震碎了你的压制平衡。')
              : ('「' + gh.name + '」硬生生挣碎了你的压制鬼域，剧烈反噬沿红光倒灌全身。'),
            '侵蚀瞬间冲顶，体内鬼眼全面失控睁开，意识坠入无边血红。'
          ],
          how: cause === 'pin_break'
            ? ('S 级「' + gh.name + '」挣脱棺材钉产生反噬，侵蚀冲顶 100% 导致厉鬼复苏')
            : ('「' + gh.name + '」挣开压制鬼域产生反噬，侵蚀冲顶 100% 导致厉鬼复苏')
        };
      }
      if (cause === 'blink') {
        return {
          kind: '死亡 · 厉鬼复苏',
          title: '缩地成寸透支复苏',
          lines: [
            '施展四层鬼域「缩地成寸」跨出这最后一步时，体内的鬼眼终于挣脱了束缚。',
            '身形刚在前方浮现，皮肤底下便裂开无数猩红鬼眼，失控的红光瞬间吞没了整片区域。'
          ],
          how: '高侵蚀状态下施展四层鬼域「缩地成寸」，侵蚀突破 100% 导致体内鬼眼复苏'
        };
      }
      if (cause === 'tear') {
        return {
          kind: '死亡 · 厉鬼复苏',
          title: '强撕鬼域力竭复苏',
          lines: [
            '你在南门强行催动鬼眼撕扯封锁线，眼看现实世界的风就要灌进来——',
            '但这最后一口力气彻底榨干了体内的平衡。红光失控倒卷，你倒在了离生路仅一步之遥的地方。'
          ],
          how: '在南门强行撕开鬼域撤离时承受 ' + TEAR_COST + '% 侵蚀代价，侵蚀突破 100% 力竭复苏'
        };
      }
      if (cause === 'sub_backlash') {
        return {
          kind: '死亡 · 体内失衡',
          title: '副鬼拼图失衡反噬',
          lines: [
            '你连续催动副鬼拼图压制，体内的天平彻底向阴冷一侧倾覆。',
            '鬼眼没能拉住另一只厉鬼的反扑，冰冷的死气从脊背蔓延至全身，双鬼同时复苏。',
            '以鬼制鬼，终究是一场走钢丝。'
          ],
          how: '副鬼拼图使用过度导致体内双鬼严重失衡，侵蚀突破 100% 引发厉鬼复苏'
        };
      }
      if (cause === 'sub_rule_stare') {
        return {
          kind: '死亡 · 附加规律',
          title: '触犯附加「忌对目」规律复苏',
          lines: [
            '这只高危厉鬼体内拼接着额外的「忌对目」杀人规律。',
            '你用肉眼直视了它太久，复合灵异瞬间灌满身体，鬼眼在剧痛中失控复苏。',
            '面对复合多规律厉鬼，先以老旧柴刀斩断附加拼图才是生路。'
          ],
          how: '触犯「' + gh.name + '」的复合附加规律【忌对目】，肉眼直视致侵蚀满溢复苏'
        };
      }
      var elv = info.eyeLv || (state && (state.lastErosionEyeLv || state.eyeLevel)) || 1;
      return {
        kind: '死亡 · 厉鬼复苏',
        title: elv + ' 层鬼眼透支复苏',
        lines: [
          '体内的平衡彻底崩塌了。',
          '持续开启 ' + elv + ' 层鬼眼榨干了最后一点压制力，皮肤底下传来撕裂般的剧痛，一只又一只猩红鬼眼不受控制地睁开。',
          '意识沉入黑暗前的最后一刻，失控的红光吞没了整片空间。',
          '大昌市负责人杨间，死于厉鬼复苏。'
        ],
        how: '持续开启 ' + elv + ' 层鬼眼超出极限，灵异侵蚀达 100%，体内鬼眼失控复苏'
      };
    }

    // 厉鬼实体/规律袭击致死（精准匹配当前击杀者厉鬼）
    var STRIKE_MAP = {
      ying:     { title: '被无头鬼影摘去头颅', how: '背对「无头鬼影」遭其贴身袭杀，生命耗尽身亡', line: '后颈骤然一凉，你把后背留给了无头鬼影。黑暗里两只冰冷的手搭上双肩，意识在剧痛中戛然而止。' },
      ku:       { title: '葬身哭坟鬼哭声中',   how: '滞留「哭坟鬼」哭声圈触发追杀，遭袭生命耗尽身亡', line: '惨白雾气裹挟着凄厉哭声吞没了你，僵硬的麻衣身影扑到眼前，最后听见的只有无休止的哭嚎。' },
      sheng:    { title: '被鬼绳悬吊窒息',     how: '踩中「鬼绳」悬垂绳套触发追杀，被死结勒毙', line: '脚下踩中绳套的瞬间，暗红麻绳猛然收紧并拖起你的身躯，窒息感迅速剥夺了最后一丝意识。' },
      qiao:     { title: '在敲门声中丧命',     how: '「敲门鬼」叩门期间移动或出声触发追杀，生命耗尽身亡', line: '咚、咚、咚的叩门声贴着耳膜炸开。枯瘦布满尸斑的手穿透空气按在心口，生机瞬间被抽干。' },
      jing:     { title: '被镜鬼拖入死寂倒影', how: '肉眼直视「镜鬼」过久触发高速追杀，命丧其手', line: '你用肉眼盯视它太久，镜鬼贴面扑来。最后映入眼帘的，是那张与你一模一样却毫无生气的脸。' },
      guiying:  { title: '遭鬼婴背刺扑杀',     how: '移开视线背对「鬼婴」，遭其高速扑杀生命耗尽', line: '视线移开的一刹那，青黑瘦小的身影以非人速度扑上后背，尖利指甲轻易撕碎了防线。' },
      guicha:   { title: '落单遭鬼差无解押走', how: '身旁无活人同行触犯「鬼差」落单铁律，遭无解袭杀身亡', line: '身旁再无活人同伴，鬼差的必杀规律彻底触发。沉重的锈链声逼近，你毫无反抗余地地被拖入黑暗。' },
      jiaoming: { title: '应声后遭鬼叫名扑杀', how: '听见「鬼叫名」唤名应声触发追杀，生命耗尽身亡', line: '回应那声呼喊后，扭曲无形的灵异死死咬住了你，在接连重创下彻底失去了意识。' },
      paijian:  { title: '回头后遭拍肩鬼袭杀', how: '被「拍肩鬼」拍肩回头引发追杀，失血过多身亡', line: '回头直面拍肩鬼招致死死追猎，青灰枯手再度拍落时，身体已再也撑不住了。' },
      kesou:    { title: '闻咳异动遭咳嗽鬼抹杀', how: '「咳嗽鬼」干咳期间移动或操作，遭循声追杀毙命', line: '两声干咳后你没能立刻定住身形，灰雾挟带刺骨死气循声扑来，呼吸在几秒内彻底断绝。' },
      guihua:   { title: '直视鬼画遭画中鬼袭杀', how: '肉眼久视「鬼画」触发追杀，生命耗尽身亡', line: '肉眼久视那幅暗褐油画引动了画中厉鬼的追杀，斑驳画框里的红影贴近眼前，世界陷入漆黑。' },
      chaidao:  { title: '遭柴刀鬼斩裂身躯',     how: '脚印媒介被「柴刀鬼」触发隔空劈斩，失血身亡', line: '生锈的柴刀穿透空气落下，无形的裂痕贯穿了你的身躯。' }
    };
    var sm = STRIKE_MAP[killer];
    return {
      kind: '死亡 · 触犯规律',
      title: sm ? sm.title : ('死于「' + gh.name + '」袭击'),
      lines: [
        '刺骨的阴冷瞬间钻进了骨头缝里。',
        sm ? sm.line : ('你触犯了「' + gh.name + '」的杀人规律，灵异力量直接侵入身体，意识在几秒内彻底中断。'),
        '四周重归死寂。卫星手机掉在地上，屏幕上的定位红点闪了两下，灭了。'
      ],
      how: sm ? sm.how : ('遭「' + gh.name + '」袭杀，生命耗尽身亡')
    };
  }

  // ---------- 状态 ----------
  function makeGhostState() {
    return {
      x: 0, y: 0, mode: 'hidden', mannequin: -1,
      watchedT: 0, windT: 0, pinT: 0, vanishT: 0, vanishTarget: -1, vanishFrom: -1,
      staggerT: 0, stuckAcc: 0, stuckCheck: 0,
      cryT: 0, cryOn: false, cryR: 0, exposed: 0, hitCool: 0,
      ropes: [], ropeT: 0.8, wanderT: 0, tx: 0, ty: 0, calmT: 0,
      knockOn: false, knockT: 0, knockCycle: 4.0, marked: false,
      watchT: 0, npcT: 0, huntT: 0, huntLoseT: 0,
      preWarned: false, windGraceT: 0, pounceT: 0, severed: 0,
      cryWarned: false, cryExposedWarned: false, watchWarned: false, watchWarned2: false,
      aloneWarned: false, ropeWarnCd: 0,
      trapT: 0, freeT: 0, looked: false, alone: false, callOn: false, callT: 0, callCycle: undefined, patOn: false, patT: 0, patCycle: undefined, coughOn: false, coughT: 0, coughCycle: undefined
    };
  }
  // extra：仓库里存着的额外灵异物品（红鬼烛 / 棺材钉 / 黄金盒 / 替死娃娃），出勤时各带 1 件
  // opts：{ eyeMax: 3 | 8, ghostKinds: ['ying', ...] } —— ghostKinds 多于一只时是高难「群鬼副本」，逐只苏醒
  function newState(kind, npcPlan, env, diff, extra, opts) {
    kind = (kind && GHOSTS[kind]) ? kind : 'ying';
    diff = (diff && DIFFS[diff]) ? diff : 'B';
    env = env || makeEnv(diff);
    var dcfg = DIFFS[diff];
    // 红鬼烛：手里先拿着的一根（candleFuel=1），items.candle 是“没点的备用烛”
    var items = { candle: 0, nail: 1, box: 1, doll: 0, mirror: 0, cloak: 0, coin: 0, skin: 0, charm: 0, incense: 0, white: 0, knife: 0, music: 0, porcelain: 0 };
    if (extra) for (var ek in items) if (extra[ek] > 0) items[ek] += extra[ek];
    // 群鬼关押单由总部额外配发关押耗材：每多一只鬼，多发 1 钉、1 盒、1 备用烛（不占仓库，不退回）。
    if (opts && opts.ghostKinds && opts.ghostKinds.length > 1) {
      var issue = Math.min(2, opts.ghostKinds.length - 1);
      items.box += issue; items.nail += issue; items.candle += issue;
    }
    var initEyeMax = (opts && opts.eyeMax !== undefined && opts.eyeMax !== null) ? Math.min(8, Math.max(0, opts.eyeMax | 0)) : 3;
    var initOwned = (opts && Array.isArray(opts.ownedGhosts)) ? opts.ownedGhosts.slice() : (initEyeMax > 0 ? ['eye'] : []);
    var initSub = (opts && typeof opts.activeSubGhost === 'string') ? opts.activeSubGhost : '';
    var initFloor = (opts && opts.postFloor) ? Math.min(5, Math.max(1, opts.postFloor | 0)) : 1;
    return {
      t: 0,
      eyeMax: initEyeMax,   // 鬼眼最高层数：0=普通人未驾驭鬼眼，1~8=已驾驭鬼眼；引擎旧单测默认 3
      postFloor: initFloor,
      ownedGhosts: initOwned,
      activeSubGhost: initSub,
      fused: !!(opts && opts.fused),
      eyeLockT: 0,                                   // 用了重启之后鬼眼要闭一会儿（秒）
      ctrlT: 0, ctrlLv: 0,                           // 保留字段兼容旧档（已取消免费控制时间）
      staticT: 0,                                    // 七层静止鬼域持续时长（A/S 级抗性挣脱计时）
      twistT: 14,                                    // 副本怪毛病（广播 / 铃声 / 列车 / 咳嗽）下一次发作的倒计时
      holdT: ((env.mission === 'hold') ? ({ C: 50, B: 65, A: 80, S: 95 }[diff] || 65) : 0),   // 守夜单：撑到天亮还要多久（秒）
      holdWaveT: (env.mission === 'hold') ? 22 : 0,  // 守夜单：灵异潮汐周期计时（逼玩家周旋而非挂机）
      scene: (env && env.scene && SCENES[env.scene]) ? env.scene : 'mall',
      hist: [], histAcc: 0,
      cloakT: 0, decoyT: 0, decoyX: 0, decoyY: 0, revealT: 0, whiteFxT: 0,
      ghostTrail: [], mediumSlashFx: null,           // 厉鬼走过留下的灵异媒介（脚印/残影），供老旧柴刀隔空触发必中肢解
      playerTrail: [], lastPlayerFp: null,           // 玩家走过留下的脚印媒介（供柴刀鬼踩中触发隔空虚影劈斩）
      chaidaoSlash: null, chaidaoSlashFx: null,      // 柴刀鬼踩中脚印勾勒虚影举刀前摇 & 斩击特效
      wetFeetT: 0, itemUseFx: null,                  // 踩水洼湿鞋计时 & 第一人称道具使用手感动画状态
      relics: [],                                    // 这一趟捡到的灵异残物
      diff: diff,                                // 事件等级：C / B / A / S
      escalate: dcfg.escalation.slice(),         // 鬼域收拢的三个时间点（按难度）
      ghostKind: kind,
      env: { daylight: !!env.daylight, domain: !!env.domain, scene: (env && env.scene) || 'mall', mut: (env && env.mut) || 'normal' },
      mut: (env && env.mut) || 'normal',
      hp: 100, maxHp: 100,                             // 血条：被袭击 / 柴刀反噬掉血（侵蚀另算）
      musicT: 0,                                       // 八音盒：还剩多少秒（曲子放完会索命）
      clueList: [],                                    // 尸检记下来的痕迹（推演面板用）
      mission: (env.mission === 'rootOnly' ? 'recover' : (env.mission || 'seal')),   // 这一单的任务：seal 关押 / recover 回收 / rescue 带人
      manifest: MANIFESTS[Math.floor(Math.random() * MANIFESTS.length)],   // 它这次以什么样子出现
      brief: briefFor(env, diff),
      aim: -Math.PI / 2,
      eyeHeld: false, eyeHoldT: 0, eyeLevel: 0,
      eyeFixed: false, eyeFixedLv: 0,                    // 轮盘选层：直接固定在指定层数，不再靠按住时长逐层涨
      erosion: 12,
      items: items,
      notes: {},
      npcPlan: npcPlan || makeNpcPlan(),
      recoverName: (npcPlan && (npcPlan.recover || npcPlan.root)) ? (npcPlan.recover || npcPlan.root).name : RECOVER_ITEMS[0].name,   // 回收单要找的那件东西
      understood: false,                             // 有没有看透它的规矩（没看透：钉不进 / 定不死 / 扣不住盒）
      lookT: 0,                                      // 睁着鬼眼正面盯着它看了多久（0.8 秒 → 看透）
      insight: 0,                                    // 凭据：挨打没死 / 验一具尸 / 读一张记录 各 1 条，满 INSIGHT_NEED 条才看透
      boxCharge: 0, boxBy: '',                       // 黄金盒按住蓄力：还差几秒、靠钉住（nail）还是鬼域定死（domain）
      // 有的副本一进去就已经在它的鬼域里（没有鬼域的鬼不触发）
      domainOpen: !!(env.domain && (GHOST_DOMAINS[kind] || 0) > 0),
      candleOn: false, candleFuel: 1,
      disorient: false,
      tear: 0,
      ghost: makeGhostState(),
      ghostKinds: (function () {
        var list = (opts && opts.ghostKinds && opts.ghostKinds.length) ? opts.ghostKinds.slice() : [kind];
        var out = [];
        for (var gki = 0; gki < list.length && out.length < 3; gki++) {
          var gk2 = list[gki];
          if (GHOSTS[gk2] && out.indexOf(gk2) < 0) out.push(gk2);
        }
        var at = out.indexOf(kind);
        if (at > 0) out.splice(at, 1);
        if (at !== 0) out.unshift(kind);
        return out.slice(0, 3);
      })(),
      ghostIndex: 0, ghostT0: 0, defeatedKinds: [], pendingNext: null,
      hitSeq: 0, lastHit: null,
      lastErosionCause: 'eye_drain', lastErosionEyeLv: 1,
      balance: 0, subGhostCd: 0, powerBoostT: 0, darkCoverT: 0,
      hiding: false, hideId: null, hideBreath: 100,
      clashGhost: null,
      subRules: pickSubRules(kind, diff),
      primaryRuleSevered: false, primaryRuleDisabledT: 0,
      terrorStage: 0,
      nailFxT: 0, nailFx: null,
      knifeEquipped: false, knifeSwingT: 0, knifeSwingDur: 0.42, knifeCd: 0, knifeSwingSeq: 0,
      knifeHitSeq: 0, lastKnifeHit: null, knifeFxT: 0, knifeFx: null,
      escal: 0, ended: null, info: null, flags: {}
    };
  }

  function dist(ax, ay, bx, by) {
    var dx = ax - bx, dy = ay - by;
    return Math.sqrt(dx * dx + dy * dy);
  }

  // 玩家与鬼的相对朝向（鬼影用）
  function facing(state, ctx) {
    var p = ctx.player, g = state.ghost;
    var dx = g.x - p.x, dy = g.y - p.y;
    var d = Math.sqrt(dx * dx + dy * dy) || 0.001;
    var ax = Math.cos(state.aim), ay = Math.sin(state.aim);
    var cos = (dx * ax + dy * ay) / d;
    var los = d < 560 && ctx.los(p.x, p.y, g.x, g.y);
    return { d: d, cos: cos, inCone: cos > 0.3 && los, behind: cos < -0.15 };
  }

  function candleActive(state) { return !!(state.candleOn && state.candleFuel > 0); }
  function clamp01(v) { return v < 0 ? 0 : v > 1 ? 1 : v; }

  // 此刻的燃烧速率（燃料/秒）：没鬼 1/60；鬼靠近按距离+强度；要袭击/贴脸 ×8.5·强度
  function candleRate(state, ctx) {
    if (!candleActive(state)) return 0;
    var g = state.ghost, p = ctx.player;
    var d = dist(g.x, g.y, p.x, p.y);
    var calm = (g.mode === 'pinned' || g.mode === 'trapped' || g.mode === 'vanish' || g.staggerT > 0);
    var cm = diffOf(state).candle * (sceneOf(state).twist === 'cold' ? 0.8 : 1);   // 殡仪馆：冷，烛烧得慢两成
    if (calm) return CANDLE_BASE * cm;
    var strength = 1 + 0.25 * state.escal;
    var menacing = g.mode === 'attack' || g.mode === 'hunt' || d < CANDLE_R + 12;
    if (state.ghostKind === 'ku' && g.cryOn && d < g.cryR + 24) menacing = true;
    if (state.ghostKind === 'sheng') {
      for (var i = 0; i < g.ropes.length; i++) {
        if (dist(g.ropes[i].x, g.ropes[i].y, p.x, p.y) < CANDLE_R + 40) { menacing = true; break; }
      }
    }
    if (state.ghostKind === 'qiao' && g.knockOn) menacing = true;
    if (state.ghostKind === 'jing' && g.watchT > 0.25) menacing = true;
    if (menacing) return CANDLE_BASE * cm * (1 + 3.8 * strength);
    var prox = clamp01((360 - d) / 300);      // 360px 外=0 → 近处的鬼越多越快（强化后燃烧显著更耐烧）
    return CANDLE_BASE * cm * (1 + 3.5 * prox * strength);
  }

  // 鬼域 / 鬼打墙：漆黑 + 原地踏步（只有鬼眼或鬼烛能看清路）
  // 鬼域半径按鬼种不同（GHOST_DOMAINS）：鬼绳没有鬼域；鬼影 150 / 镜鬼 190 / 哭坟鬼 235（哭声圈）/ 敲门鬼 280（敲的时候）
  function inGhostDomain(state, ctx) {
    var g = state.ghost, p = ctx.player;
    var kind = state.ghostKind;
    if (g.mode === 'pinned' || g.mode === 'trapped' || g.mode === 'vanish' || g.staggerT > 0) return false;
    if (state.domainOpen) return true;      // 这一趟一进来就在它的鬼域里：要么点烛/睁眼，要么把它按住
    var r = GHOST_DOMAINS[kind] || 0;
    if (!r) return g.mode === 'attack';     // 没有鬼域的鬼：只有它扑到你那一下眼前一黑
    var d = dist(g.x, g.y, p.x, p.y);
    if (kind === 'ku') return !!(g.cryOn && d < g.cryR);           // 哭声圈就是它的鬼域，会涨会落
    if (kind === 'qiao') return d <= r && (g.knockOn || g.mode === 'hunt' || g.mode === 'attack');
    if (kind === 'jing') return d <= r && (g.watchT > 0.5 || g.mode === 'hunt');
    if (kind === 'ying') return d <= r && (g.mode === 'stalk' || g.mode === 'attack' || g.mode === 'hunt');
    if (kind === 'guiying') return d <= r && !g.looked;
    if (kind === 'guihua') return d <= r && g.watchT > 0.15;
    return d <= r;
  }

  // 回溯用：找 secAgo 秒前的那个快照（没有就用最早的）
  function histAt(state, secAgo) {
    var target = state.t - secAgo;
    var h = state.hist || [];
    if (!h.length) return null;
    var best = null;
    for (var i = 0; i < h.length; i++) if (h[i].t <= target + 0.01) best = h[i];
    return best || h[0];
  }
  // 事件等级的“高低”：C 1 / B 2 / A 3 / S 4（6 层送走只对 ≤2 即 C/B 有效）
  function cfgDiffLv(d) { return d === 'S' ? 4 : d === 'A' ? 3 : d === 'B' ? 2 : 1; }

  // 看懂它的规矩：钉得进、定得死、扣得住盒的前提（原著三句话：鬼杀不死，只有鬼能对付鬼——要动它，先看懂它的规矩）
  function learnGhost(state, ctx, ui) {
    if (!state || state.understood || state.ended) return;
    state.understood = true;
    state.domainOpen = false;
    var g = state.ghost;
    if (g && g.mode !== 'pinned' && g.mode !== 'trapped' && g.mode !== 'vanish') {
      g.staggerT = Math.max(g.staggerT || 0, 1.2);
      if (g.mode === 'hunt' || g.mode === 'attack') { g.mode = 'idle'; g.huntT = 0; g.huntLoseT = 0; g.calmT = 1.2; }
    }
    if (ui && ui.sfx) ui.sfx('whisper');
    if (ui && ui.flash) ui.flash('gold');
    if (ui && ui.toast) ui.toast('你看懂它的规矩了。');
  }
  // 幸存者现场目击证词（纯第一人称口吻，自然隐含当前厉鬼的杀人规律线索）
  var WITNESS_LINES = {
    ying:     '「刚才通道尽头有个没头的假人影……我一直盯着它就不敢动，可老张一转身想跑，背后瞬间就凉了……」',
    ku:       '「别往哭声里钻……方才那片白雾哭起来的时候，有人捂着耳朵站在雾里，没几秒就笑着倒下了……」',
    sheng:    '「走路千万盯紧脚底和头顶！刚才老陈没留神踩进半空垂下来的红绳圈，脖子立马就被吊紧了……」',
    qiao:     '「咚、咚、咚……刚才走廊响起三声敲门，我吓得僵在原地没敢动也没出声，它敲完自己就走了……」',
    jing:     '「走廊里那东西千万别拿肉眼直盯着看！刚才有个人一直瞪着它，它越冲越快……」',
    guiying:  '「地上有个青黑色的矮影子爬得极快，只要正眼看住它就缩着不动，千万别把后背留给它……」',
    guicha:   '「别一个人落单！刚才单独跑进拐角的人全没了声，咱俩靠在一块走，它反倒不敢动手……」',
    jiaoming: '「要是黑暗里听见有人喊你名字，千万别搭腔也别伸手碰东西，假装没听见就能躲过去……」',
    paijian:  '「如果觉得背后肩膀猛地一沉，死也别回头！忍着往前走几步，那只手自己会松开……」',
    kesou:    '「听见屋里有咳嗽声就立刻停步屏气，谁在咳嗽那两秒动一下，它马上就会循声扑过来……」',
    guihua:   '「墙边那幅泛黄的油画邪门得很，千万别拿肉眼直视画里的人，移开视线或者用灵异遮眼才没事……」',
    chaidao:  '「那个拎着生锈柴刀的高大男尸从来不直接追人……可刚才老王跑过的水渍脚印被它踩中了，那东西对着空地砍了一刀，百米外的老王当场裂开了……」'
  };
  // 完美规避破招奖赏：成功遵守并撑过厉鬼的一次主动规则触发 → 回落 4% 侵蚀 + 推进规律凭据
  function rewardRuleSurvive(state, ctx, ui, label) {
    if (!state || state.ended) return;
    state.erosion = Math.max(MIN_EROSION, (state.erosion || 0) - 4);
    state.flags.ruleSurvives = (state.flags.ruleSurvives || 0) + 1;
    if (!state.understood && state.flags.ruleSurvives <= 2) {
      gainInsight(state, ctx, ui, 1, '完美规避「' + label + '」，你摸清了它的杀人铁律');
    } else if (ui && ui.toast) {
      ui.toast('完美规避（' + label + '）——心神定住，鬼眼侵蚀回落 4%。');
    }
  }
  // 四层鬼域专属主动技「缩地成寸」：瞬移前行至多 156px（遇墙安全停步），冷却 2.2s，侵蚀 +3%
  function tryBlink(state, ctx, ui) {
    if (!state || state.ended || !ctx || !ctx.player) return false;
    if ((state.eyeLevel || 0) < 4) {
      if (ui && ui.toast) ui.toast('需开启四层及以上死机鬼域，方能施展「缩地成寸」（V）。');
      return false;
    }
    if ((state.blinkCd || 0) > 0) {
      if (ui && ui.toast) ui.toast('鬼域缩地回气中（剩 ' + state.blinkCd.toFixed(1) + 's）。');
      return false;
    }
    var p = ctx.player, ax = Math.cos(state.aim || 0), ay = Math.sin(state.aim || 0);
    var bx = p.x, by = p.y, moved = 0;
    for (var stp = 8; stp <= 156; stp += 8) {
      var nx = p.x + ax * stp, ny = p.y + ay * stp;
      if (ctx.blocked && ctx.blocked(nx, ny, 7)) break;
      bx = nx; by = ny; moved = stp;
    }
    if (moved < 24) {
      if (ui && ui.toast) ui.toast('前方墙体受阻，无法施展鬼域瞬移。');
      return false;
    }
    p.x = bx; p.y = by;
    state.blinkCd = 2.2;
    state.lastErosionCause = 'blink';
    state.erosion = Math.min(100, (state.erosion || 0) + 3);
    if (ui) {
      if (ui.sfx) ui.sfx('blink');
      if (ui.flash) ui.flash('blood');
      if (ui.shake) ui.shake(2.4, 0.16);
      if (ui.toast) ui.toast('四层鬼域·缩地成寸！');
    }
    guardErosionDeath(state, 'revive', ui, { cause: 'blink' });
    return true;
  }
  // 体内多鬼拼图主动技（G 键）：
  // 若已驾驭并装备指定副鬼（无头鬼影 / 鬼手 / 鬼血），释放对应厉鬼的专属主动能力；
  // 普通人（未驾驭任何副鬼且显式为空）则提示前往鬼邮局驾驭厉鬼；旧单测默认走原双鬼平衡反压制。
  function trySubGhost(state, ctx, ui) {
    if (!state || state.ended || !ctx || !ctx.player) return false;
    var sub = state.activeSubGhost || '';
    var hasSub = !!(sub && hasOwnedGhost(state, sub));
    if (!hasSub && Array.isArray(state.ownedGhosts) && state.ownedGhosts.length === 0) {
      if (ui && ui.toast) ui.toast('你目前仍是普通人，体内尚未驾驭任何厉鬼——先完成鬼邮局任务攒功勋驾驭拼图。');
      return false;
    }
    if ((state.subGhostCd || 0) > 0) {
      if (ui && ui.toast) ui.toast('体内厉鬼拼图尚在平息中（剩 ' + state.subGhostCd.toFixed(1) + 's）。');
      return false;
    }
    var g = state.ghost, p = ctx.player;
    var prevBal = state.balance || 0;
    // 1) 鬼手：4.6 秒正面强压制 + 打断追杀（极佳钉入/装盒窗口）
    if (sub === 'hand' && hasSub) {
      state.subGhostCd = 11.0;
      state.balance = Math.max(-100, prevBal - 26);
      var dH = g ? dist(g.x, g.y, p.x, p.y) : 999;
      if (g && g.mode !== 'pinned' && g.mode !== 'vanish' && dH <= 240) {
        g.staggerT = Math.max(g.staggerT || 0, 4.6);
        if (g.mode === 'hunt' || g.mode === 'attack') { g.mode = 'idle'; g.huntT = 0; g.huntLoseT = 0; }
        g.cryOn = false; g.knockOn = false;
        state.erosion = Math.min(100, (state.erosion || 0) + 4);
        if (ui) {
          if (ui.sfx) ui.sfx('windup');
          if (ui.flash) ui.flash('gold');
          if (ui.shake) ui.shake(3.8, 0.28);
          if (ui.toast) ui.toast('【鬼手压制】阴冷鬼手按住目标——强制压僵 4.6 秒！趁机钉死或装盒！');
        }
        guardErosionDeath(state, 'revive', ui, { cause: 'sub_backlash' });
        return true;
      }
      state.subGhostCd = 4.0;
      if (ui && ui.toast) ui.toast('【鬼手】前方 240px 内未触及厉鬼本体（冷却 4 秒）。');
      return true;
    }
    // 2) 鬼血：大幅压降侵蚀 -18% + 洗净湿鞋与地面全部脚印媒介（完美克制柴刀鬼）
    if (sub === 'blood' && hasSub) {
      state.subGhostCd = 12.0;
      state.balance = Math.max(-100, prevBal - 24);
      state.erosion = Math.max(MIN_EROSION, (state.erosion || 0) - 18);
      state.wetFeetT = 0;
      if (Array.isArray(state.playerTrail)) state.playerTrail.length = 0;
      state.hp = Math.min(state.maxHp || 100, (state.hp || 100) + 10);
      if (state.flags) state.flags.balancedActive = Math.abs(state.balance) <= 30;
      if (ui) {
        if (ui.sfx) ui.sfx('whisper');
        if (ui.flash) ui.flash('blood');
        if (ui.shake) ui.shake(2.4, 0.2);
        if (ui.toast) ui.toast('【鬼血冲刷】体内鬼血奔涌：侵蚀骤降 18%、回复 10 生命，并洗净了地面全部脚印媒介！');
      }
      return true;
    }
    // 3) 无头鬼影（或默认双鬼平衡压制）
    state.subGhostCd = 8.5;
    state.balance = Math.max(-100, prevBal - 34);
    if (prevBal < -55) {
      state.lastErosionCause = 'sub_backlash';
      state.erosion = Math.min(100, (state.erosion || 0) + 8);
      if (state.flags) state.flags.balancedActive = false;
      if (ui) {
        if (ui.sfx) ui.sfx('creak');
        if (ui.flash) ui.flash('blood');
        if (ui.shake) ui.shake(4.5, 0.32);
        if (ui.toast) ui.toast('副鬼拼图压过了鬼眼——体内平衡倾覆（侵蚀 +8%），速开鬼眼对冲！');
      }
      guardErosionDeath(state, 'revive', ui, { cause: 'sub_backlash' });
      return true;
    }
    var eroDrop = prevBal >= 10 ? 12 : 8;
    state.erosion = Math.max(MIN_EROSION, (state.erosion || 0) - eroDrop);
    if (sub === 'shadow' && hasSub) {
      state.hp = Math.min(state.maxHp || 100, (state.hp || 100) + 24);
    }
    if (state.flags) state.flags.balancedActive = Math.abs(state.balance) <= 30;
    var pushed = false;
    if (g && g.mode !== 'pinned' && g.mode !== 'vanish') {
      var d = dist(g.x, g.y, p.x, p.y);
      if (d <= 220) {
        g.staggerT = Math.max(g.staggerT || 0, 2.6);
        if (g.mode === 'hunt' || g.mode === 'attack') { g.mode = 'idle'; g.huntT = 0; g.huntLoseT = 0; }
        pushed = true;
      }
    }
    if (ui) {
      if (ui.sfx) ui.sfx('whisper');
      if (ui.flash) ui.flash('gold');
      if (ui.shake) ui.shake(3.0, 0.25);
      if (ui.toast) {
        ui.toast((sub === 'shadow' && hasSub ? '【无头鬼影·拼接】回复 24 生命、侵蚀回落 ' : '副鬼拼图反压制：鬼眼侵蚀回落 ') + eroDrop + '%' +
          (pushed ? '，并震僵近身厉鬼 2.6 秒！' : '。') +
          (state.flags && state.flags.balancedActive ? '（已入双鬼平衡态：鬼眼耗蚀 -20%）' : ''));
      }
    }
    return true;
  }
  // 鬼杀鬼 · 双鬼规律碰撞死机：群鬼副本或白鬼烛招来异鬼残影时，将主厉鬼引至另一只厉鬼 95px 内触发短暂互相死机（6 秒压制窗口）
  function tryGhostClash(state, ctx, ui) {
    if (!state || state.ended || !state.ghost || !state.clashGhost) return false;
    var g = state.ghost, cg = state.clashGhost;
    if (!cg.active || (cg.cd || 0) > 0) return false;
    if (g.mode === 'pinned' || g.mode === 'vanish') return false;
    if (dist(g.x, g.y, cg.x, cg.y) > 95) return false;
    cg.cd = 28;
    cg.active = false;
    g.staggerT = Math.max(g.staggerT || 0, 6.0);
    if (g.mode === 'hunt' || g.mode === 'attack') { g.mode = 'idle'; g.huntT = 0; g.huntLoseT = 0; }
    g.cryOn = false; g.cryR = 0; g.knockOn = false; g.callOn = false; g.patOn = false; g.coughOn = false; g.ropes = [];
    state.flags.ghostClashes = (state.flags.ghostClashes || 0) + 1;
    if (!state.understood) gainInsight(state, ctx, ui, 1, '双鬼灵异对撞暴露了规律破绽');
    if (ui) {
      if (ui.sfx) ui.sfx('windup');
      if (ui.flash) ui.flash('gold');
      if (ui.shake) ui.shake(6.5, 0.5);
      if (ui.toast) {
        var g1n = (GHOSTS[state.ghostKind] && GHOSTS[state.ghostKind].name) || '主厉鬼';
        var g2n = (GHOSTS[cg.kind] && GHOSTS[cg.kind].name) || '另一只厉鬼';
        ui.toast('鬼杀鬼·规律互撞死机！「' + g1n + '」与「' + g2n + '」爆发灵异对抗，陷入 6 秒死机僵直——趁机钉死或装盒！');
      }
    }
    return true;
  }
  function exitHide(state, ui, reason) {
    if (!state || !state.hiding) return false;
    state.hiding = false;
    state.hideId = null;
    if (ui && ui.sfx) ui.sfx('creak');
    if (reason && ui && ui.toast) ui.toast(reason);
    return true;
  }
  function toggleHide(state, ent, ctx, ui) {
    if (!state || state.ended) return false;
    if (state.hiding) return exitHide(state, ui, '你轻轻推开柜门走了出来。');
    var g = state.ghost, p = ctx && ctx.player;
    if (g && p && g.mode !== 'pinned' && g.mode !== 'vanish' && dist(g.x, g.y, p.x, p.y) < 75) {
      if (ui && ui.toast) ui.toast('它就在眼前——亲眼看见你钻进了柜子，躲不住！');
      return false;
    }
    state.hiding = true;
    state.hideId = ent && ent.id ? ent.id : 'hide';
    state.hideBreath = Math.max(35, state.hideBreath || 100);
    if (ui && ui.sfx) ui.sfx('creak');
    if (ui && ui.toast) ui.toast('钻入躲藏柜屏住呼吸（按 E 或移动即可离开，注意憋气时长）。');
    return true;
  }
  // 按难度分级：C/B 级需要 2 条凭据看透规律，A/S 级需要 3 条凭据（鬼镜/人皮纸直接看透）
  function insightNeedOf(state) {
    return (state && cfgDiffLv(state.diff) >= 3) ? 3 : INSIGHT_NEED;
  }
  // 凭据：挨它一下没死、验一具尸、读一张现场记录、鬼眼正面持续观察 2 秒，各 +1；鬼镜 / 人皮纸直接看透。
  function gainInsight(state, ctx, ui, n, src) {
    if (!state || state.ended) return false;
    if (state.understood) return true;
    var need = insightNeedOf(state);
    state.insight = Math.min(need, (state.insight || 0) + (n == null ? 1 : n));
    if (state.insight >= need) { learnGhost(state, ctx, ui); return true; }
    var left = need - state.insight;
    if (ui && ui.toast) ui.toast((src || '有点眉目了') + '——还差 ' + left + ' 条凭据，仍未完全看透规律。');
    if (ui && ui.sfx) ui.sfx('blip');
    return false;
  }
  // 七层「重启自身」/ 八层「大范围重启」：
  // 七层仅原地回溯自身状态（位置与朝向不变！仅血条回满、侵蚀下降至 16/28/42%、清除八音盒诅咒与点名/拍肩锁定，每局至多 3 次，不动鬼与时间、不退回已消耗道具）；
  // 八层大范围重启将整片区域退回 60 秒前（含活人、残物、鬼域扩张与鬼的肢解/钉住状态），不退回已消耗道具，额外侵蚀 +24%，S 级厉鬼具备重启抗性并立刻暴怒追杀。
  function tryRewind(state, ctx, ui) {
    if (state.ended) return false;
    if (state.eyeLevel < 7) return false;
    var g = state.ghost;
    if (state.eyeLevel >= 8 && !state.flags.used8) {
      state.flags.used8 = true;
      var sn8 = histAt(state, 60);
      state.t = Math.max(0, state.t - 60);
      state.escal = 0;
      if (sn8) {
        if (sn8.hp) state.hp = Math.min(100, Math.max(1, sn8.hp));
        // 大范围重启：位置、整层活人、地上残物、以及厉鬼的位置/肢解状态全部因果对称退回 60 秒前
        if (typeof sn8.x === 'number' && !ctx.blocked(sn8.x, sn8.y, 7)) { ctx.player.x = sn8.x; ctx.player.y = sn8.y; }
        if (typeof sn8.aim === 'number') state.aim = sn8.aim;
        g.x = sn8.gx; g.y = sn8.gy;
        g.mode = 'idle'; g.huntT = 0; g.huntLoseT = 0; g.staggerT = 0; g.calmT = 0.8;
        g.pinT = 0; g.freeT = 0; g.trapT = 0; g.ropes = []; g.cryOn = false; g.cryR = 0; g.knockOn = false;
        g.callOn = false; g.patOn = false; g.coughOn = false; g.preWarned = false; g.severed = sn8.severed || 0;
        g.windGraceT = 0; g.pounceT = 0; g.cryWarned = false; g.cryExposedWarned = false; g.watchWarned = false; g.watchWarned2 = false; g.aloneWarned = false; g.ropeWarnCd = 0;
        // 消耗品不返还：已经用掉的红鬼烛、棺材钉、道具不会凭空变回手里
        // 地上的灵异残物：60 秒前还没拿的，连东西带账一起回到原处（死机融合不撤销，避免无限重复刷档）
        if (sn8.taken && ctx.ents) {
          var takenSet = {};
          for (var ti8 = 0; ti8 < sn8.taken.length; ti8++) takenSet[sn8.taken[ti8]] = true;
          for (var ei8 = 0; ei8 < ctx.ents.length; ei8++) {
            var ee8 = ctx.ents[ei8];
            if (ee8 && ee8.id && ee8.use && /^(relic:|recover:|root:|pick:)/.test(String(ee8.use))) ee8.taken = !!takenSet[ee8.id];
          }
        }
        if (sn8.relics) state.relics = sn8.relics.slice();
        // 活人：死没死、跟没跟着、站在哪儿，全部回到 60 秒前
        if (sn8.npcs && ctx.npcs) {
          for (var ni8 = 0; ni8 < ctx.npcs.length; ni8++) {
            var nn8 = ctx.npcs[ni8], sN8 = null;
            for (var si8 = 0; si8 < sn8.npcs.length; si8++) if (sn8.npcs[si8].who === nn8.who) { sN8 = sn8.npcs[si8]; break; }
            if (sN8) { nn8.x = sN8.x; nn8.y = sN8.y; nn8.dead = sN8.dead; nn8.follow = sN8.follow; nn8._t = sN8._t; nn8.ghostKilled = sN8.ghostKilled; nn8.inspected = sN8.inspected; }
          }
        }
      }
      if (state.hist) for (var hh = 0; hh < state.hist.length; hh++) state.hist[hh].t -= 60;
      state.hp = 100;
      state.musicT = 0; state.flags.rewound = true;     // 重启化解八音盒的必死诅咒
      // 八层大范围重启把自身连同区域一起倒回：清除叠层期间累积的巨额侵蚀，归位至干净基准 24%（绝不残留 70~90%）
      state.erosion = BIG_REWIND_COST;
      state.ctrlT = 0; state.ctrlLv = 0; state.staticT = 0; state.flags.staticBroke = false;
      state.eyeLockT = EYE_LOCK8;
      state.eyeHeld = false; state.eyeHoldT = 0; state.eyeLevel = 0; state.eyeFixed = false; state.eyeFixedLv = 0;
      if (ui && ui.sfx) ui.sfx('eye_off');
      if (ui && ui.flash) ui.flash('gold');
      ui.shake(4, 0.45);
      // S 级厉鬼具备重启抗性：不会乖乖回到游荡，直接锁定玩家暴怒追杀
      if (state.diff === 'S' && g && g.mode !== 'vanish') {
        g.calmT = 0;
        startHunt(state, ctx, ui, HUNT_TIME);
        if (ui && ui.toast) ui.toast('S 级厉鬼抗住了大范围重启的抹除，直接锁定了你的位置！（自身侵蚀归位 ' + BIG_REWIND_COST + '%）');
      } else if (ui && ui.toast) {
        ui.toast('八层鬼域·大范围重启：区域退回六十秒前，自身侵蚀归位 ' + BIG_REWIND_COST + '%（厉鬼与残物同步还原，消耗品不返还）。');
      }
      return true;
    }
    var usedCnt = state.flags.selfRewindCount || 0;
    if (usedCnt < SELF_REWIND_MAX) {
      var targetEro = SELF_REWIND_COSTS[usedCnt] || 42;
      state.flags.selfRewindCount = usedCnt + 1;
      state.flags.used5 = state.flags.selfRewindCount >= SELF_REWIND_MAX;
      state.flags.used7 = state.flags.used5;
      // 仅原地重启自身状态（位置与朝向完全不变！）：伤势满血复原，体内平衡归零，侵蚀回落至 16% / 28% / 42%
      state.hp = 100;
      state.balance = 0;
      // 清除加诸于自身的诅咒与点名/拍肩/直视锁定；绝不触碰自身位置、鬼的位置、肢解/定身状态、世界时间、活人或已耗道具
      if (g) { g.patOn = false; g.callOn = false; g.watchT = 0; }
      state.musicT = 0; state.flags.rewound = true;
      state.erosion = targetEro;
      state.ctrlT = 0; state.ctrlLv = 0; state.staticT = 0; state.flags.staticBroke = false;
      state.eyeLockT = EYE_LOCK7;
      state.eyeHeld = false; state.eyeHoldT = 0; state.eyeLevel = 0; state.eyeFixed = false; state.eyeFixedLv = 0;
      if (ui && ui.sfx) ui.sfx('eye_off');
      if (ui && ui.flash) ui.flash('gold');
      ui.shake(3, 0.3);
      if (ui && ui.toast) ui.toast('七层鬼域·重启自身（' + state.flags.selfRewindCount + '/' + SELF_REWIND_MAX + '）：原地满血复原，侵蚀回落至 ' + targetEro + '%（位置不变，消耗品不返还）。');
      return true;
    }
    return false;
  }

  // 鬼眼鬼域对鬼的压制
  function domain(state, ctx) {
    var p = ctx.player, g = state.ghost;
    var lv = state.eyeLevel;
    if (lv < 2) return { lv: lv, radius: 0, inside: false, trapped: false };
    var radius = EYE_LEVELS[lv].radius;
    var d = dist(g.x, g.y, p.x, p.y);
    var inside = d <= radius;
    // 三档起能把它定死（A/S 级要四档）——但得先看懂它的规矩；定住了它还会挣（见 trapHoldTick）
    var needLv = 3 + (diffOf(state).trapExtra || 0);     // A / S 级：三档定不死，得开到四档（极限）
    var trapped = lv >= needLv && inside && state.understood === true && !(g.freeT > 0) && g.mode !== 'vanish' && g.mode !== 'pinned';
    return { lv: lv, radius: radius, inside: inside, trapped: trapped };
  }

  // 侵蚀到 100 的统一死亡入口：八音盒曲子里只锁在 99，绝不能被某只鬼的分支绕过直接处死。
  // 返回 true 表示本次已结算死亡；false 表示还没到 100，或八音盒把侵蚀压回了 99。
  function guardErosionDeath(state, id, ui, info) {
    if (state.erosion < 100) return false;
    if (state.musicT > 0) { state.erosion = 99; return false; }
    state.erosion = 100;
    end(state, id || 'revive', ui, info || {});
    return true;
  }

  function end(state, id, ui, info) {
    if (state.ended) return;
    // 高难「群鬼副本」：关押/送走一只并不结案，下一只会接着醒来；所有鬼都处理完才真正结束。
    if ((id === 'capture' || id === 'banish') && !(info && info._final) && state.ghostKinds &&
        state.ghostIndex < state.ghostKinds.length - 1 && !state.pendingNext && !state.ended) {
      state.defeatedKinds = state.defeatedKinds || [];
      state.defeatedKinds.push(state.ghostKind);
      state.pendingNext = { id: id, info: info || {} };
      if (state.ghost) state.ghost.mode = 'vanish';
      if (ui && ui.sfx) ui.sfx('whisper');
      return;
    }
    // 替死娃娃：要死的时候替你死一次（侵蚀拉回 55、它被弹开、娃娃碎掉）
    if ((id === 'revive' || id === 'devoured') && state.items && state.items.doll > 0 && !state.flags.dollUsed) {
      state.flags.dollUsed = true;
      state.items.doll--;
      state.erosion = Math.min(state.erosion, 55);
      state.hp = Math.max(state.hp || 0, 45);
      var dg2 = state.ghost;
      if (dg2) {
        dg2.staggerT = Math.max(dg2.staggerT || 0, 3);
        if (dg2.mode === 'hunt' || dg2.mode === 'attack') { dg2.mode = 'idle'; dg2.huntT = 0; dg2.huntLoseT = 0; }
        dg2.calmT = 2;
      }
      if (state.eyeHeld) { state.eyeHeld = false; state.eyeHoldT = 0; state.eyeLevel = 0; state.eyeFixed = false; state.eyeFixedLv = 0; }
      if (ui && ui.toast) ui.toast('替死娃娃干裂碎开了，替你挡下一次必死袭击。');
      if (ui && ui.sfx) ui.sfx('item_doll');
      if (ui && ui.flash) ui.flash('gold');
      return;
    }
    state.ended = id;
    var normInfo = Object.assign({}, info || {});
    if (id === 'revive' && !normInfo.cause) {
      normInfo.cause = state.lastErosionCause || 'eye_drain';
      if (normInfo.cause === 'eye_drain' && !normInfo.eyeLv) normInfo.eyeLv = state.lastErosionEyeLv || state.eyeLevel || 1;
    }
    if (id === 'devoured' && !normInfo.cause) normInfo.cause = normInfo.curse ? 'music_curse' : 'ghost_strike';
    if (!normInfo.killer) normInfo.killer = state.ghostKind;
    state.info = normInfo;
    ui.ending(id, state.info);
  }

  // 上一只被收押后：清掉它的规则状态，让下一只完整厉鬼在远处重新现世。
  // 侵蚀、血、剩余道具、环境、任务都不重置——这就是群鬼副本真正的压力。
  function awakenNextGhost(state, ctx, ui) {
    state.pendingNext = null;
    state.ghostIndex++;
    var nextKind = state.ghostKinds[state.ghostIndex];
    if (!GHOSTS[nextKind]) { state.ghostIndex = state.ghostKinds.length - 1; end(state, 'capture', ui, { _final: true }); return; }
    state.ghostKind = nextKind;
    state.ghost = makeGhostState();
    state.manifest = MANIFESTS[Math.floor(Math.random() * MANIFESTS.length)];
    state.understood = false; state.lookT = 0; state.insight = 0; state.clueList = [];
    state.escal = 0; state.ghostT0 = state.t;
    state.domainOpen = false;
    state.subRules = pickSubRules(nextKind, state.diff);
    state.primaryRuleSevered = false; state.primaryRuleDisabledT = 0; state.terrorStage = 0;
    state.hist = []; state.histAcc = 0; state.ghostTrail = []; state.mediumSlashFx = null;
    state.flags.sentTry = false; state.flags.sentBite = false; state.flags.rageOn = false; state.flags.lookInsight = false;
    state.flags.pinStart = 0; state.flags.eyeStart = null;
    spawnGhost(state, ctx);
    if (ui && ui.toast) ui.toast('关押并未结束，现场还有下一只厉鬼苏醒。（' + (state.ghostIndex + 1) + ' / ' + state.ghostKinds.length + '）');
    if (ui && ui.sfx) ui.sfx('windup');
    if (ui && ui.flash) ui.flash('blood');
    if (ui && ui.shake) ui.shake(6, 0.6);
  }

  // ---------- 出生 ----------
  function spawnGhost(state, ctx) {
    var g = state.ghost, p = ctx.player, ms = ctx.mannequins || [];
    var kind = state.ghostKind;
    g.calmT = 0.5; g.ropes = []; g.cryT = 0; g.cryOn = false; g.cryR = 0; g.exposed = 0; g.hitCool = 0;
    g.preWarned = false; g.windGraceT = 0; g.pounceT = 0;
    g.cryWarned = false; g.cryExposedWarned = false; g.watchWarned = false; g.watchWarned2 = false;
    g.aloneWarned = false; g.ropeWarnCd = 0;
    g.wanderT = 0; g.tx = 0; g.ty = 0;
    g.knockOn = false; g.knockT = 0; g.knockCycle = KNOCK_CYCLE0 * (0.5 + Math.random() * 0.5) * diffOf(state).tempo; g.marked = false;
    g.watchT = 0; g.npcT = 0; g.huntT = 0; g.huntLoseT = 0;
    if (kind !== 'ying') {
      // 哭坟鬼 / 鬼绳：在远处的空地上
      var c2 = [];
      for (var k = 0; k < ms.length; k++) {
        var d2 = dist(ms[k].x, ms[k].y, p.x, p.y);
        if (d2 > 320 && d2 < 900) c2.push(ms[k]);
      }
      var pick2 = c2.length ? c2[Math.floor(Math.random() * c2.length)] : (ms[0] || { x: p.x + 300, y: p.y - 300 });
      g.x = pick2.x; g.y = pick2.y; g.tx = g.x; g.ty = g.y;
      g.mannequin = -1; g.mode = 'idle'; g.watchedT = 0; g.pinT = 0; g.staggerT = 0; g.windT = 0;
      return;
    }
    // 无头鬼影：藏进假人
    var cand = [];
    for (var i = 0; i < ms.length; i++) {
      if (ms[i].gone) continue;
      var d = dist(ms[i].x, ms[i].y, p.x, p.y);
      if (d > 340 && d < 860) cand.push(i);
    }
    if (!cand.length) for (var j = 0; j < ms.length; j++) if (!ms[j].gone) cand.push(j);
    var idx = cand.length ? cand[Math.floor(Math.random() * cand.length)] : -1;
    g.mannequin = idx;
    if (idx >= 0 && ms[idx]) { ms[idx].headless = true; g.x = ms[idx].x; g.y = ms[idx].y; }
    else { g.x = p.x + 220; g.y = p.y - 220; }
    g.mode = 'hidden'; g.watchedT = 0; g.windT = 0; g.pinT = 0; g.staggerT = 0;
    g.vanishTarget = -1; g.vanishFrom = -1; g.stuckAcc = 0; g.stuckCheck = 0;
  }

  function takeMannequin(state, ctx) {
    var g = state.ghost;
    if (g.mannequin < 0) return;
    var m = ctx.mannequins[g.mannequin];
    if (m) m.gone = true;
    if (ctx.onMannequinTaken) ctx.onMannequinTaken(g.mannequin);
    g.mannequin = -1;
  }

  function pickMannequin(state, ctx) {
    var g = state.ghost, p = ctx.player, ms = ctx.mannequins || [];
    var ax = Math.cos(state.aim), ay = Math.sin(state.aim);
    var best = -1, bestScore = -1e9;
    for (var i = 0; i < ms.length; i++) {
      var m = ms[i];
      if (m.gone || i === g.mannequin) continue;
      var dx = m.x - p.x, dy = m.y - p.y, d = Math.sqrt(dx * dx + dy * dy);
      if (d < 280) continue;
      if (candleActive(state) && d < CANDLE_R + 40) continue;
      var cos = (dx * ax + dy * ay) / (d || 1);
      var score = Math.min(d, 700) - (cos > 0.2 ? 340 : 0) + Math.random() * 180;
      if (score > bestScore) { bestScore = score; best = i; }
    }
    if (best < 0) {
      for (var j = 0; j < ms.length; j++) {
        if (!ms[j].gone && j !== g.mannequin) { best = j; break; }
      }
    }
    return best;
  }

  function startVanish(state, ctx, ui, dur) {
    var g = state.ghost;
    g.vanishFrom = g.mannequin;
    g.vanishTarget = pickMannequin(state, ctx);
    g.mannequin = -1;
    g.mode = 'vanish';
    g.vanishT = dur;
    g.watchedT = 0;
    g.stuckAcc = 0; g.stuckCheck = 0;
    g.preWarned = false; g.windGraceT = 0; g.pounceT = 0;
  }

  function emerge(state, ctx) {
    var g = state.ghost, ms = ctx.mannequins || [];
    var idx = g.vanishTarget;
    if (idx < 0 || !ms[idx]) idx = pickMannequin(state, ctx);
    g.mannequin = idx;
    if (idx >= 0 && ms[idx]) { ms[idx].headless = true; g.x = ms[idx].x; g.y = ms[idx].y; }
    g.mode = 'hidden';
    g.staggerT = 0;
    g.watchedT = 0; g.stuckAcc = 0; g.stuckCheck = 0; g.vanishTarget = -1; g.vanishFrom = -1;
  }

  function worldMaxX() { return (MR.WORLD ? MR.WORLD.W * MR.WORLD.T : 2688) - 40; }
  function worldMaxY() { return (MR.WORLD ? MR.WORLD.H * MR.WORLD.T : 1536) - 40; }
  // 鬼是穿墙的：不撞墙、不走门，直接穿过去（只在世界边界内）
  function moveGhost(g, mx, my, ctx) {
    // 被柴刀肢解过的媒介撑不住 —— 它整个都慢下来（每肢解一处约慢 16%，最多三处）
    var slow = Math.max(0.52, 1 - 0.16 * ((g && g.severed) || 0));
    g.x = Math.max(40, Math.min(worldMaxX(), g.x + mx * slow));
    g.y = Math.max(40, Math.min(worldMaxY(), g.y + my * slow));
  }

  // 记录一次“它真的碰到你了”：给 game 层做鬼种专属袭击演出/音效，不参与规则判定。
  function noteAttack(state, kind, g, p) {
    state.hitSeq = (state.hitSeq || 0) + 1;
    state.lastHit = {
      seq: state.hitSeq, kind: kind, x: g.x, y: g.y, px: p.x, py: p.y,
      dx: p.x - g.x, dy: p.y - g.y, t: state.t, hp: state.hp
    };
  }

  // 鬼被肢解/镇僵/燎退期间的位移：点着红鬼烛时退到火圈外，无烛时只退开到安全身距（110px）即原地死机停摆，不会一路滑进地图角落导致钉不到/扣不到盒
  function staggerRetreat(g, p, speed, gdt, ctx, keepDist) {
    var sdx = g.x - p.x, sdy = g.y - p.y, sdl = Math.sqrt(sdx * sdx + sdy * sdy) || 1;
    if (sdl < (keepDist || 110)) moveGhost(g, (sdx / sdl) * speed * gdt, (sdy / sdl) * speed * gdt, ctx);
  }

  // ---------- 被它抓到（同一套结算，按鬼的种类收尾） ----------
  function hitPlayer(state, ctx, ui) {
    var g = state.ghost, p = ctx.player;
    var kind = state.ghostKind;
    g.huntT = 0; g.huntLoseT = 0;
    if (candleActive(state)) {
      g.staggerT = 2.2;
      candleWard(state, g, ui);
      ui.sfx('ward'); ui.flash('gold');
      if (kind === 'ying') startVanish(state, ctx, ui, 1.8);
      else { g.mode = 'idle'; g.cryOn = false; g.cryR = 0; g.cryT = 0; g.knockOn = false; g.knockT = 0; g.watchT = 0; }
      return;
    }
    // 掉血（HP）：随时间恐怖度递增（开局稳定 30.1，拖延越久越致命）
    var dmg = (26 * (diffOf(state).hunt || 1) * 0.85 + 8) * Math.max(0.55, 1 - 0.15 * ((g && g.severed) || 0)) * (terrorInfo(state).dmgMul || 1);
    if (state.items && state.items.porcelain > 0) {
      state.items.porcelain--;
      dmg *= 0.35;
      if (ui && ui.toast) ui.toast('怀中鬼瓷咔嚓裂开，替你分担了大部分伤害。');
      if (ui && ui.sfx) ui.sfx('item_porcelain');
    }
    state.hp = (state.hp === undefined ? 100 : state.hp) - dmg;
    if (state.musicT > 0) state.hp = Math.max(1, state.hp);      // 曲子里不会死
    var dx = p.x - g.x, dy = p.y - g.y, d = Math.sqrt(dx * dx + dy * dy) || 1;
    if (ctx.knock) ctx.knock(p, (dx / d) * 64, (dy / d) * 64);
    noteAttack(state, kind, g, p);
    if (ui.sfx) ui.sfx('strike_' + kind);
    ui.shake(7, 0.45); ui.flash('blood');
    if (state.erosion < 100 && state.hp > 0 && !state.understood) gainInsight(state, ctx, ui, 1, '挨了这一下，你摸到一点门道');   // 挨了一下没死：只算一条凭据，还看不透
    if (state.hp <= 0) {
      if (hasOwnedGhost(state, 'hand') && state.flags && !state.flags.handBlockUsed) {
        state.flags.handBlockUsed = true;
        state.hp = 25;
        g.staggerT = Math.max(g.staggerT || 0, 3.0);
        g.mode = 'idle'; g.huntT = 0; g.huntLoseT = 0; g.calmT = 2.6; g.hitCool = 3.2;
        if (ui && ui.flash) ui.flash('gold');
        if (ui && ui.toast) ui.toast('【鬼手被动·架挡】鬼手本能抬起硬扛致命一击！保住 25 生命并震僵厉鬼 3 秒（每局一次）。');
        return;
      }
      state.hp = 0;
      end(state, 'devoured', ui, { cause: 'ghost_strike', killer: kind });
      return;
    }
    // 受击后给予 2.4~3.6 秒安全喘息期，杜绝贴脸连击秒杀
    if (kind === 'ku') {
      g.cryT = 0; g.cryOn = false; g.cryR = 0; g.exposed = 0; g.hitCool = 3.6; g.staggerT = 2.4; g.calmT = 3.0; g.mode = 'idle';
    } else if (kind === 'sheng') {
      g.ropes = []; g.ropeT = 3.6; g.hitCool = 3.5; g.staggerT = 2.4; g.calmT = 3.0; g.mode = 'idle';
    } else if (kind === 'qiao') {
      g.knockOn = false; g.knockT = 0; g.knockCycle = 8.0; g.marked = false; g.hitCool = 3.6; g.staggerT = 2.4; g.calmT = 3.0; g.mode = 'idle';
    } else if (kind === 'jing') {
      g.watchT = 0; g.hitCool = 3.6; g.staggerT = 2.4; g.calmT = 3.2; g.mode = 'idle';
    } else if (kind === 'ying') {
      startVanish(state, ctx, ui, 3.0);
    } else {
      g.hitCool = 3.6; g.staggerT = 2.4; g.calmT = 3.2; g.mode = 'idle';
    }
  }

  // 红鬼烛挡下一次袭击：按这只鬼的灵异强度扣掉一截蜡烛（强化后更耐烧，单支可稳抗 6~10 次袭击）
  function candleWard(state, g, ui) {
    var G = GHOSTS[state.ghostKind] || {};
    var pw = G.power || 5.2;
    var cost = 0.018 * pw * (0.7 + 0.3 * diffOf(state).candle);
    state.candleFuel = Math.max(0, (state.candleFuel || 0) - cost);
    state.candleWardT = 0.7;
    if (state.candleFuel <= 0) { state.candleFuel = 0; state.candleOn = false; }
  }
  // 柴刀肢解过媒介之后：它散了架，钉子好钉了（每肢解一处 hard -20%，最低四成）
  function ghostHard(state, kind) {
    var h = (GHOSTS[kind] && GHOSTS[kind].hard) || 1;
    var k = (state.ghost && state.ghost.severed) || 0;
    return h * Math.max(0.4, 1 - 0.2 * k);
  }

  // A / S 级「翻脸」：鬼域收拢到一半之后加速（克制幅度，避免数值碾压覆盖规律博弈）
  function rageMul(state) {
    if (!(state.flags && state.flags.rageOn)) return 1;
    return state.diff === 'S' ? 1.16 : 1.10;
  }

  // ---------- 追杀：规则被触发后，它会真的朝你扑过来 ----------
  function startHunt(state, ctx, ui, dur) {
    var g = state.ghost;
    g.mode = 'hunt'; g.huntT = (dur || HUNT_TIME) * diffOf(state).hunt; g.huntLoseT = 0; g.marked = false; g.staggerT = 0;
    g.preWarned = false; g.windGraceT = 0; g.pounceT = 0;
    // 袭击本身无声无息：不给泛用 windup 提示音、不震屏、不预警；命中那一刻才有 strike_ 与 hitFx。
  }

  function endHunt(state, ctx, ui) {
    var g = state.ghost, p = ctx.player, kind = state.ghostKind;
    g.huntT = 0; g.huntLoseT = 0; g.mode = 'idle'; g.watchT = 0; g.knockOn = false; g.knockT = 0;
    g.preWarned = false; g.windGraceT = 0; g.pounceT = 0;
    if (kind === 'ku') { g.cryT = 0; g.cryOn = false; g.cryR = 0; g.exposed = 0; }
    if (kind === 'sheng') { g.ropes = []; g.ropeT = 1.6; }
    if (kind === 'qiao') g.knockCycle = 4.5 + Math.random() * 2;
    // 它退走，换去远处
    var cs = ctx.mannequins || [], far = null;
    for (var t = 0; t < 10; t++) {
      var c = cs[Math.floor(Math.random() * cs.length)];
      if (c && dist(c.x, c.y, p.x, p.y) > 320) { far = c; break; }
    }
    if (far) { g.x = far.x; g.y = far.y; g.tx = far.x; g.ty = far.y; }
    g.calmT = 3.5;
    g.hitCool = Math.max(g.hitCool || 0, 2.6);
    if (ui.sfx) ui.sfx('vanish');
  }

  // 追杀的每一帧（哭坟鬼 / 鬼绳 / 敲门鬼 / 镜鬼共用；鬼影有自己的潜行-起手）
  function huntStep(state, dt, ctx, ui, dom) {
    var g = state.ghost, p = ctx.player, kind = state.ghostKind;
    var ts = ghostTimeScale(state);
    var gdt = dt * ts;
    var dP = dist(g.x, g.y, p.x, p.y);
    var candle = candleActive(state);
    if (g.staggerT > 0) {
      g.staggerT -= dt; g.huntT = 0; g.huntLoseT = 0; g.mode = 'idle';
      staggerRetreat(g, p, 150, gdt, ctx);
      return;
    }
    // 鬼烛的火烧到它 → 它被燎退，追杀中断
    if (candle && dP < CANDLE_R + 12) {
      g.staggerT = 1.25; g.mode = 'idle'; g.huntT = 0; g.huntLoseT = 0;
      candleWard(state, g, ui);
      ui.sfx('ward'); ui.flash('gold');
      return;
    }
    if (kind === 'ku') {
      g.cryOn = false; g.cryR = 0;
      if (dP > 260) {
        g.huntLoseT += dt;
        if (g.huntLoseT > 1.35) { endHunt(state, ctx, ui); return; }
      } else g.huntLoseT = 0;
    }
    if (kind === 'guicha' && hasCompanion(state, ctx)) { endHunt(state, ctx, ui); return; }
    if (kind === 'kesou') {
      if (!ctx.moving && !ctx.acted) {
        g.huntLoseT += dt;
        if (g.huntLoseT > 1.4) { endHunt(state, ctx, ui); return; }
      } else g.huntLoseT = 0;
    }
    if (kind === 'guihua') {
      if (state.eyeLevel >= 1 || !facing(state, ctx).inCone) {
        g.huntLoseT += dt;
        if (g.huntLoseT > 1.35) { endHunt(state, ctx, ui); return; }
      } else g.huntLoseT = 0;
    }
    if (kind === 'paijian') {
      if (!facing(state, ctx).inCone) {
        g.huntLoseT += dt;
        if (g.huntLoseT > 1.55) { endHunt(state, ctx, ui); return; }
      } else g.huntLoseT = 0;
    }
    if (state.hiding) {
      // 躲在柜子/衣柜内屏息：必须关手电！忘了关手电会从柜缝漏光暴露，关灯才可 3 倍速脱战
      if (ctx.flashOn && dP < 210) {
        g.huntLoseT = 0;
        exitHide(state, ui, '忘了按 F 关手电！光柱从柜缝漏了出去，厉鬼直接拉开了柜门！');
      } else {
        g.huntLoseT += dt * 3.0;
        if (g.huntLoseT > 1.35) { endHunt(state, ctx, ui); return; }
      }
    }
    if (!ctx.flashOn && ctx.crouching && dP > 130 && !candleActive(state)) {
      g.huntLoseT += dt * 0.55;
      if (g.huntLoseT > 2.2) { endHunt(state, ctx, ui); return; }
    }
    var suppressed = suppressedBy(state, dom);
    g.huntT -= gdt;
    if (g.huntT <= 0) { endHunt(state, ctx, ui); return; }

    var dspd = diffOf(state).speed * rageMul(state) * (terrorInfo(state).spdMul || 1) * (ctx.flashOn ? 1.05 : 1.0);
    var speed = HUNT_SPEED * dspd;
    if (kind === 'qiao') {
      speed = QIAO_HUNT_SPEED * dspd;
      // 敲门鬼靠“动静”找你：站着不动 1 秒，它就失去你
      if (!ctx.moving && !ctx.acted) {
        g.huntLoseT += dt;
        if (g.huntLoseT > HUNT_STILL_LOSE) { endHunt(state, ctx, ui); return; }
      } else {
        g.huntLoseT = 0;
      }
    } else if (kind === 'jing') {
      speed = JING_HUNT_SPEED * dspd;
      if (state.eyeLevel >= 1) { g.watchT = 0; endHunt(state, ctx, ui); return; }   // 鬼眼一开，它就站住
      var f = facing(state, ctx);
      if (f.inCone) { g.watchT += dt; g.huntLoseT = 0; }
      else {
        g.watchT = Math.max(0, g.watchT - dt * 2);
        g.huntLoseT += dt;
        if (g.huntLoseT > HUNT_JING_LOSE) { endHunt(state, ctx, ui); return; }
        speed = 0;   // 你不看它，它就不动
      }
    }
    speed *= (suppressed ? 0.4 : 1) * (1 + 0.1 * state.escal);
    if (speed > 0) {
      var dx = p.x - g.x, dy = p.y - g.y, dl = Math.sqrt(dx * dx + dy * dy) || 1;
      moveGhost(g, (dx / dl) * speed * gdt, (dy / dl) * speed * gdt, ctx);
      dP = dist(g.x, g.y, p.x, p.y);
    }
    // 被它够到：若玩家开着鬼域，提供短暂灵异对抗缓冲（0.14s~0.48s，A/S 级打折），给玩家一点拉扯反应时间但绝不无敌
    if (dP < 46 && !suppressed && !candle && g.hitCool <= 0) {
      var elvH = state.eyeLevel || 0;
      if (elvH >= 1) {
        var resistNeed = Math.min(0.48, 0.14 + 0.085 * Math.min(4, elvH - 1)) * (cfgDiffLv(state.diff) >= 3 ? 0.62 : 1);
        g.domResistT = (g.domResistT || 0) + dt;
        if (g.domResistT < resistNeed) return;
        g.domResistT = 0;
      }
      hitPlayer(state, ctx, ui);
      return;
    } else if (g.domResistT > 0) {
      g.domResistT = Math.max(0, g.domResistT - dt * 1.6);
    }
  }

  // 铜钱引路：鬼慢悠悠朝落点挪过去看
  function ghostLure(state, dt, ctx) {
    var g = state.ghost;
    if (g.mode === 'pinned' || g.mode === 'trapped' || g.mode === 'vanish') return;
    g.mode = 'idle';
    var dx = state.decoyX - g.x, dy = state.decoyY - g.y;
    var d = Math.sqrt(dx * dx + dy * dy);
    if (d < 26) return;
    var sp = 95 * dt;
    moveGhost(g, (dx / d) * sp, (dy / d) * sp, ctx);
  }

  // ---------- 鬼的调度 ----------
  function ghostStep(state, dt, ctx, ui) {
    if (state.ghostKind === 'ku') return ghostKu(state, dt, ctx, ui);
    if (state.ghostKind === 'sheng') return ghostSheng(state, dt, ctx, ui);
    if (state.ghostKind === 'qiao') return ghostQiao(state, dt, ctx, ui);
    if (state.ghostKind === 'jing') return ghostJing(state, dt, ctx, ui);
    if (state.ghostKind === 'guiying') return ghostGuiying(state, dt, ctx, ui);
    if (state.ghostKind === 'guicha') return ghostGuicha(state, dt, ctx, ui);
    if (state.ghostKind === 'jiaoming') return ghostJiaoming(state, dt, ctx, ui);
    if (state.ghostKind === 'paijian') return ghostPaijian(state, dt, ctx, ui);
    if (state.ghostKind === 'kesou') return ghostKesou(state, dt, ctx, ui);
    if (state.ghostKind === 'guihua') return ghostGuihua(state, dt, ctx, ui);
    if (state.ghostKind === 'chaidao') return ghostChaidao(state, dt, ctx, ui);
    return ghostYing(state, dt, ctx, ui);
  }

  // 被鬼按规矩带走的人：身上留下的痕迹（尸检）
  var DEATH_CLUES = {
    ying: ['倒下去的时候是脸朝下、背朝天的——它是从背后被按倒的。', '后颈上一圈发青的指印，衣服后背全湿透了。'],
    ku: ['耳朵和鼻子都渗着血，嘴角还挂着笑。像是听着什么走的。', '人缩成一团，两手捂着耳朵。'],
    sheng: ['脚踝上一道很深的勒痕，皮都翻开了。', '双手死死抓着自己的脖子，指缝里缠着几根黑线。'],
    qiao: ['死的时候手还搭在门把上，指节敲得发白。', '嘴张着，像刚应了门外那一声。'],
    jing: ['眼睛瞪得很大，瞳孔里还映着一点碎镜似的反光。', '脸朝着反光的那一侧，僵住了。'],
    guiying: ['膝盖和手肘都磨破了，是被人从背后拖着走的。', '背上有几道小小的手印，像小孩的。'],
    guicha: ['倒下的时候身边一个人也没有——孤零零的。', '手里攥着半截没来得及递给别人的东西。'],
    jiaoming: ['嘴张着，像刚答应过谁一声。', '耳朵里塞着棉花，还是没听见有谁走近。'],
    paijian: ['肩头一个发黑的手印，指印陷进肉里。', '人是往前扑倒的——像是被谁在背后拍了一下、回了头。'],
    kesou: ['死时手还压在胸口，像想忍住咳。', '鞋底在灰里蹭出一道痕——死之前动过。'],
    guihua: ['眼睛瞪得极大，瞳孔缩成一点，像看见了什么不该看的。', '脸朝着墙那一侧，表情定在惊骇上。'],
    chaidao: ['躯干斜斜裂开一道齐整的恐怖刀口，可周围墙上却连半滴飞溅血迹都没有——像是隔空被劈中的。', '尸体身旁延伸出一串潮湿脚印，最远处那个脚印被人重重踩碎过。']
  };
  // ---------- 里面的人被它带走了（只留一声闷响 + 地上多一具；尸体会留下痕迹） ----------
  function killNpc(state, ctx, ui, npc, clue) {
    if (!npc || npc.dead) return;
    npc.dead = true;
    npc.ghostKilled = true;
    npc.killerKind = state.ghostKind;
    var arr = DEATH_CLUES[state.ghostKind];
    npc.clue = clue || (arr ? arr[Math.floor(Math.random() * arr.length)] : '');
    var p = ctx.player;
    if (p && ui && ui.sfx && dist(npc.x, npc.y, p.x, p.y) < 560) ui.sfx('thud', npc.x, npc.y);
  }

  // ---------- 里面的人会自己动：结合当前厉鬼规律做出真实避险与同行预警 ----------
  function npcStep(state, dt, ctx) {
    var list = ctx.npcs || [];
    if (!list.length) return;
    var g = state.ghost, kind = state.ghostKind, p = ctx.player;
    var calmG = (g.mode === 'pinned' || g.mode === 'trapped' || g.mode === 'vanish' || g.staggerT > 0);
    for (var i = 0; i < list.length; i++) {
      var n = list[i];
      if (n.dead) continue;
      var dx = n.x - g.x, dy = n.y - g.y;
      var d = Math.sqrt(dx * dx + dy * dy);
      var persona = npcPersonaOf(state, n);
      // 自己嘟囔（头顶飘一句，过几秒散掉）——结合副本身份与现场危机
      if (n.barkT === undefined) n.barkT = 2 + Math.random() * 6;
      if (n.barkT > 0) n.barkT -= dt;
      if (n.warnCd > 0) n.warnCd -= dt;
      if (n.lightWarnCd > 0) n.lightWarnCd -= dt;
      // 手电直照躲藏的幸存者：活人会抬手挡光并惊呼提醒关灯（最自然的沉浸教程）
      if (ctx.flashOn && p && !n.follow && (!n.lightWarnCd || n.lightWarnCd <= 0)) {
        var ndxP = n.x - p.x, ndyP = n.y - p.y, ndP = Math.sqrt(ndxP * ndxP + ndyP * ndyP) || 1;
        if (ndP < 220) {
          var nCos = (ndxP * Math.cos(state.aim) + ndyP * Math.sin(state.aim)) / ndP;
          if (nCos > 0.86) {
            n.bark = (i % 2 === 0) ? '别拿灯晃我！快按 F 关手电，会引来那东西！' : '快关灯！光柱太显眼了！';
            n.barkA = 0; n.lightWarnCd = 10; n.act = 'crouch';
          }
        }
      }
      if (n.barkT <= 0 && !n.bark) {
        n.barkT = 6 + Math.random() * 9;
        var bpool = (persona && persona.bark && Math.random() < 0.72) ? persona.bark : NPC_BARKS;
        n.bark = bpool[Math.floor(Math.random() * bpool.length)];
        n.barkA = 0;
      }
      if (n.bark) { n.barkA = (n.barkA || 0) + dt; if (n.barkA > 2.8) { n.bark = null; n.barkA = 0; } }

      // 同行幸存者实时规则感知预警（活人会观察局势并喊话提醒，增强带入感与规则推演）
      if (n.follow && !calmG && (!n.warnCd || n.warnCd <= 0)) {
        var warnLine = '';
        if (kind === 'qiao' && g.knockOn) warnLine = '嘘——敲门了！别动！';
        else if (kind === 'kesou' && g.coughOn) warnLine = '别出声！屏住气站定！';
        else if (kind === 'ku' && g.cryOn && d < g.cryR + 85) warnLine = '哭声雾圈扩过来了，快退！';
        else if (kind === 'paijian' && g.patOn) warnLine = '别转头，闷头往前走！';
        else if (kind === 'jiaoming' && g.callOn) warnLine = '别搭腔！装没听见！';
        else if (kind === 'guicha' && d < 260) warnLine = '靠紧点！咱俩绝不能分开！';
        else if (kind === 'chaidao' && d < 260) warnLine = '别踩水留脚印！快蹲下慢走！';
        else if ((kind === 'jing' || kind === 'guihua') && d < 260 && state.eyeLevel === 0) warnLine = '快移开眼睛，别直盯着它！';
        else if ((kind === 'ying' || kind === 'guiying') && d < 220) warnLine = '盯着它！别把后背亮过去！';
        if (warnLine) { n.bark = warnLine; n.barkA = 0; n.warnCd = 5.5; }
      }

      // 敲门声 / 咳嗽声中：附近冷静或同行的人会立刻蹲下屏息静止（只有个别惊慌路人可能乱跑撞枪口）
      if ((kind === 'qiao' && g.knockOn && d < 420) || (kind === 'kesou' && g.coughOn && d < 360 && (n.follow || i % 3 !== 0))) {
        n.moving = false; n.walk = 0; n.t = 0; n.frozen = true; n.act = 'crouch'; continue;
      }
      n.frozen = false;

      // 同行幸存者才会主动协同避险（未汇合的落单路人仍可能因惊慌误触杀人规律惨死，留下现场验尸线索）
      var cryDanger = (n.follow && kind === 'ku' && !calmG && g.cryOn && d < g.cryR + 55);
      // 鬼绳垂落绳套时：同行幸存者贴近绳套会主动绕开并大喊提醒
      var ropePushX = 0, ropePushY = 0;
      if (n.follow && kind === 'sheng' && !calmG && g.ropes && g.ropes.length) {
        for (var rpi = 0; rpi < g.ropes.length; rpi++) {
          var rp0 = g.ropes[rpi], rdx = n.x - rp0.x, rdy = n.y - rp0.y, rd0 = Math.sqrt(rdx * rdx + rdy * rdy) || 1;
          if (rd0 < (rp0.r || 30) + 42) {
            ropePushX += (rdx / rd0) * 1.4; ropePushY += (rdy / rd0) * 1.4;
            if (n.follow && (!n.warnCd || n.warnCd <= 0)) { n.bark = '头顶垂着红绳，绕开！'; n.barkA = 0; n.warnCd = 4.5; }
          }
        }
      }

      var danger = cryDanger || d < 70 || g.mode === 'hunt' || g.mode === 'attack';
      if ((danger || ropePushX || ropePushY) && !calmG) {
        var al = d || 1;
        var sp = (cryDanger ? 108 : 96) * dt;
        var vx0 = ropePushX ? ropePushX : (dx / al);
        var vy0 = ropePushY ? ropePushY : (dy / al);
        var vl0 = Math.sqrt(vx0 * vx0 + vy0 * vy0) || 1;
        var mx = (vx0 / vl0) * sp, my = (vy0 / vl0) * sp;
        var moved = false;
        if (!ctx.blocked(n.x + mx, n.y, 9)) { n.x += mx; moved = true; }
        else if (!ctx.blocked(n.x, n.y + (i % 2 ? sp : -sp), 9)) { n.y += (i % 2 ? sp : -sp); moved = true; }
        if (!ctx.blocked(n.x, n.y + my, 9)) { n.y += my; moved = true; }
        n.moving = moved; n.walk = 0; n.t = 0; n.act = 'run';
        if (!n.barkRunT || n.barkRunT <= 0) { n.bark = cryDanger ? '雾圈过来了，快退！' : '别过来——！'; n.barkA = 0; n.barkRunT = 5; }
        n.barkRunT -= dt;
      } else if (n.follow) {
        // 跟在你后面（说过话的人会跟着走）：遇鬼差时贴得更紧
        var pdx = p.x - n.x, pdy = p.y - n.y;
        var pd = Math.sqrt(pdx * pdx + pdy * pdy);
        var keepDist = (kind === 'guicha') ? 34 : 46;
        if (pd > keepDist) {
          var fsp = Math.min(pd - (keepDist - 6), (kind === 'guicha' ? 96 : 84) * dt);
          var ox2 = n.x, oy2 = n.y;
          if (!ctx.blocked(n.x + (pdx / pd) * fsp, n.y, 9)) n.x += (pdx / pd) * fsp;
          if (!ctx.blocked(n.x, n.y + (pdy / pd) * fsp, 9)) n.y += (pdy / pd) * fsp;
          n.moving = (n.x !== ox2 || n.y !== oy2);
        } else { n.moving = false; }
        n.act = n.moving ? 'pace' : 'peek';
        n.walk = 0; n.t = 0;
      } else {
        // 平时：隔几秒走一小段，或者蹲着不动
        if (n.t === undefined) { n.t = 1 + Math.random() * 2.5; n.walk = 0; }
        n.t -= dt;
        if (n.t <= 0) {
          n.t = 2.0 + Math.random() * 3.5;
          n.ta = Math.random() * Math.PI * 2;
          n.walk = Math.random() < 0.6 ? 50 + Math.random() * 90 : 0;
          var ar = Math.random();
          n.act = ar < 0.42 ? 'crouch' : (ar < 0.78 ? 'peek' : 'pace');
          if (ar < 0.42 && !n.bark && Math.random() < 0.5) {
            var bpool2 = (persona && persona.bark && Math.random() < 0.65) ? persona.bark : NPC_BARKS;
            n.bark = bpool2[Math.floor(Math.random() * bpool2.length)]; n.barkA = 0;
          }
        }
        if (n.walk > 0) {
          var st = 30 * dt;
          var tx = Math.cos(n.ta || 0) * st, ty = Math.sin(n.ta || 0) * st;
          var ox = n.x, oy = n.y;
          if (!ctx.blocked(n.x + tx, n.y, 9)) n.x += tx;
          if (!ctx.blocked(n.x, n.y + ty, 9)) n.y += ty;
          n.walk -= st;
          n.moving = (n.x !== ox || n.y !== oy);
          if (!n.moving) n.walk = 0;
        } else {
          n.moving = false;
        }
      }
    }
  }

  function decayNpcT(npc, dt) {
    if (npc._t === undefined) npc._t = 0;
    npc._t = Math.max(0, npc._t - dt);
  }

  function npcDeaths(state, dt, ctx, ui) {
    var list = ctx.npcs || [];
    if (!list.length) return;
    var g = state.ghost, kind = state.ghostKind;
    var calm = (g.mode === 'pinned' || g.mode === 'trapped' || g.mode === 'vanish' || g.staggerT > 0);
    for (var i = 0; i < list.length; i++) {
      var npc = list[i];
      if (npc.dead) continue;
      if (npc._t === undefined) npc._t = 0;
      var d = dist(npc.x, npc.y, g.x, g.y);
      // 它正在追杀：路上撞见的人，顺手就没了
      if (g.mode === 'hunt' && d < 110) { killNpc(state, ctx, ui, npc); return; }
      if (kind === 'ying') {
        if (!calm && (g.mode === 'stalk' || g.mode === 'attack') && d < 150) npc._t += dt; else decayNpcT(npc, dt);
        if (npc._t > 0.45) { killNpc(state, ctx, ui, npc); return; }
      } else if (kind === 'ku') {
        if (!calm && g.cryOn && d < g.cryR * 0.95) npc._t += dt; else decayNpcT(npc, dt);
        if (npc._t > 1.7) { killNpc(state, ctx, ui, npc); return; }
      } else if (kind === 'sheng') {
        if (!calm) {
          for (var r = 0; r < g.ropes.length; r++) {
            var rp = g.ropes[r];
            if (rp.born > 0.35 && dist(npc.x, npc.y, rp.x, rp.y) < rp.r * 0.9) { killNpc(state, ctx, ui, npc); return; }
          }
        }
      } else if (kind === 'jing') {
        if (!calm && d < 340 && g.hitCool <= 0) npc._t += dt; else decayNpcT(npc, dt);
        if (npc._t > 2.2) { killNpc(state, ctx, ui, npc); return; }
      } else if (kind === 'guiying') {
        if (!calm && d < 130 && !g.looked) npc._t += dt; else decayNpcT(npc, dt);
        if (npc._t > 0.5) { killNpc(state, ctx, ui, npc); return; }
      } else if (kind === 'guicha') {
        if (!calm && d < 80) npc._t += dt; else decayNpcT(npc, dt);
        if (npc._t > 2.6) { killNpc(state, ctx, ui, npc); return; }
      } else if (kind === 'jiaoming') {
        if (!calm && g.callOn && d < 220) npc._t += dt; else decayNpcT(npc, dt);
        if (npc._t > 0.8) { killNpc(state, ctx, ui, npc); return; }
      } else if (kind === 'paijian') {
        if (!calm && g.patOn && d < 150) npc._t += dt; else decayNpcT(npc, dt);
        if (npc._t > 0.6) { killNpc(state, ctx, ui, npc); return; }
      } else if (kind === 'kesou') {
        if (!calm && g.coughOn && d < 240 && npc.moving) npc._t += dt; else decayNpcT(npc, dt);
        if (npc._t > 0.4) { killNpc(state, ctx, ui, npc); return; }
      } else if (kind === 'guihua') {
        if (!calm && d < 180) npc._t += dt; else decayNpcT(npc, dt);
        if (npc._t > 1.4) { killNpc(state, ctx, ui, npc); return; }
      } else if (kind === 'chaidao') {
        if (!calm && d < 150 && npc.moving) npc._t += dt; else decayNpcT(npc, dt);
        if (npc._t > 1.1) { killNpc(state, ctx, ui, npc); return; }
      }
      // qiao：在 ghostQiao 敲完的那一刻结算（应声的人）
    }
  }

  // ============================================================
  // 无头鬼影：藏在假人里、套着假人走；只杀背对着它的人
  // ============================================================
  function ghostYing(state, dt, ctx, ui) {
    var g = state.ghost, p = ctx.player;
    var ts = ghostTimeScale(state);
    var gdt = dt * ts;
    var f = facing(state, ctx);
    var speedMul = 1 + 0.12 * state.escal;
    var dom = domain(state, ctx);
    var candle = candleActive(state);
    var dP = dist(g.x, g.y, p.x, p.y);

    if (dom.trapped) {
      g.mode = 'trapped'; g.watchedT = 0; g.stuckAcc = 0; g.stuckCheck = 0;
      trapHoldTick(state, dt, ctx, ui, g);
      return;
    }
    if (g.mode === 'trapped') { g.mode = 'stalk'; g.trapT = 0; } else if (g.mode !== 'pinned') g.trapT = 0;

    if (g.mode === 'pinned') {
      g.pinT -= dt;
      if (g.pinT <= 0) {
        ui.sfx('vanish');
        startVanish(state, ctx, ui, 0.7);
      }
      return;
    }

    if (g.mode === 'vanish') {
      g.vanishT -= gdt;
      if (g.vanishT <= 0) { emerge(state, ctx); ui.sfx('whisper'); }
      return;
    }

    // 它也会“追杀”（比如 S 级挣钉之后）
    if (g.mode === 'hunt') { huntStep(state, dt, ctx, ui, dom); return; }

    if (g.staggerT > 0) {
      g.staggerT -= dt;
      g.mode = 'stalk';
      takeMannequin(state, ctx);
      g.watchedT = 0; g.stuckAcc = 0; g.stuckCheck = 0;
      staggerRetreat(g, p, 170, gdt, ctx, candle ? CANDLE_R + 14 : 110);
      if (g.staggerT <= 0) g.staggerT = 0;
      return;
    }

    var suppressed = suppressedBy(state, dom);

    if (g.mode === 'attack') {
      if (f.inCone) { g.mode = 'hidden'; g.mannequin = -1; g.watchedT = 0; ui.sfx('vanish'); return; }
      if (candle) {
        g.staggerT = 1.2; g.mode = 'stalk';
        candleWard(state, g, ui);
        ui.sfx('ward'); ui.flash('gold'); ui.shake(3, 0.25);
        return;
      }
      if (suppressed) { g.mode = 'hidden'; g.mannequin = -1; g.watchedT = 0; ui.sfx('vanish'); return; }
      g.windT -= gdt;
      if (g.windT <= 0) {
        if (f.behind && dP < 92) { hitPlayer(state, ctx, ui); return; }
        g.mode = 'stalk';
      }
      return;
    }

    if (f.inCone) {
      g.mode = 'hidden';
      g.watchedT += dt;
      g.stuckAcc = 0; g.stuckCheck = 0;
      if (g.watchedT > WATCH_LIMIT && !suppressed) { ui.sfx('vanish'); startVanish(state, ctx, ui, 0.75); }
      return;
    }

    g.watchedT = 0;
    g.mode = 'stalk';
    takeMannequin(state, ctx);

    var ax = Math.cos(state.aim), ay = Math.sin(state.aim);
    var tx = p.x - ax * 34, ty = p.y - ay * 34;
    var dx = tx - g.x, dy = ty - g.y, dl = Math.sqrt(dx * dx + dy * dy) || 1;
    var vx = dx / dl, vy = dy / dl;
    var sp = GHOST_SPEED * speedMul * (suppressed ? 0.45 : 1) * diffOf(state).speed * rageMul(state);

    var ox = g.x, oy = g.y;
    if (candle && dP < CANDLE_R + 14) {
      vx = (g.x - p.x) / (dP || 1); vy = (g.y - p.y) / (dP || 1);
      moveGhost(g, vx * 150 * gdt, vy * 150 * gdt, ctx);
    } else if (candle && dP < CANDLE_R + 90) {
      vx = -(g.y - p.y) / (dP || 1); vy = (g.x - p.x) / (dP || 1);
      moveGhost(g, vx * sp * gdt, vy * sp * gdt, ctx);
    } else {
      moveGhost(g, vx * sp * gdt, vy * sp * gdt, ctx);
    }

    var moved = Math.sqrt((g.x - ox) * (g.x - ox) + (g.y - oy) * (g.y - oy));
    g.stuckAcc += moved;
    g.stuckCheck += dt;
    if (g.stuckCheck > 1.0) {
      if (g.stuckAcc < 10 && !suppressed) { ui.sfx('vanish'); startVanish(state, ctx, ui, 0.7); return; }
      g.stuckAcc = 0; g.stuckCheck = 0;
    }

    dP = dist(g.x, g.y, p.x, p.y);
    var tfY = terrorInfo(state);
    if (!primaryRuleOff(state) && !candle && !suppressed && f.behind && dP < 62 * Math.min(1.45, tfY.rangeMul)) {
      g.mode = 'attack';
      g.windT = 0.34 / tfY.triggerMul;
      g.preWarned = false;
    }
  }

  // ============================================================
  // 哭坟鬼：不追人，周期性“哭”——哭声是一圈会涨会落的雾；
  // 在哭声圈里待久了会被它带走；它哭的时候棺材钉钉不进去
  // ============================================================
  function ghostKu(state, dt, ctx, ui) {
    var g = state.ghost, p = ctx.player;
    var ts = ghostTimeScale(state);
    var gdt = dt * ts;
    var dom = domain(state, ctx);
    var dP = dist(g.x, g.y, p.x, p.y);
    var held = pinHold(state, dt, ctx, ui, g, dom, 'ku');
    if (held) return;
    if (g.mode === 'hunt') { huntStep(state, dt, ctx, ui, dom); return; }
    if (g.staggerT > 0) {
      g.staggerT -= dt; g.mode = 'idle'; g.cryOn = false; g.cryR = 0;
      staggerRetreat(g, p, 120, gdt, ctx);
      return;
    }
    if (g.hitCool > 0) g.hitCool -= dt;
    var candle = candleActive(state);
    if (candle && dP < 92 && (g.cryOn || g.mode === 'attack')) {
      g.staggerT = 1.0; g.mode = 'idle'; g.cryOn = false; g.cryR = 0; g.cryT = 0;
      candleWard(state, g, ui);
      ui.sfx('ward'); ui.flash('gold');
      return;
    }
    var suppressed = suppressedBy(state, dom);   // 鬼域·展开压着 → 哭不出来
    var tfKu = terrorInfo(state);
    var kuRuleOff = primaryRuleOff(state);

    // 哭声循环（随恐怖度推进，歇息变短、哭声雾圈变大、暴露致死阈值缩紧；若主规律被柴刀劈残则暂时失灵）
    if (!suppressed && !kuRuleOff) g.cryT += dt;
    var cryIdle = CRY_IDLE * tfKu.cycleMul;
    var cryCycle = cryIdle + (CRY_CYCLE - CRY_IDLE);
    var phase = g.cryT % cryCycle;
    if (suppressed || kuRuleOff || phase < cryIdle) { g.cryOn = false; g.cryR = 0; g.cryWarned = false; g.cryExposedWarned = false; }
    else {
      g.cryOn = true;
      var cp = (phase - cryIdle) / (cryCycle - cryIdle);
      g.cryR = CRY_MAX * Math.min(1.45, tfKu.rangeMul) * Math.pow(Math.sin(Math.min(1, cp) * Math.PI), 0.55);
    }
    // 听到哭声：待在圈里 → 侵蚀 + 被带走
    if (g.cryOn && dP < g.cryR && !candle) {
      g.exposed += dt;
      state.lastErosionCause = 'ku_cry';
      state.erosion += (5.5 + 2.0 * state.escal) * tfKu.triggerMul * dt;
      if (state.erosion >= 100) {
        if (guardErosionDeath(state, 'revive', ui, { cause: 'ku_cry', killer: 'ku' }) || state.musicT > 0) return;
      }
      if (g.hitCool <= 0 && g.exposed > (1.25 / tfKu.triggerMul)) {
        g.exposed = 0;
        startHunt(state, ctx, ui, HUNT_TIME);
        return;
      }
    } else {
      g.exposed = Math.max(0, g.exposed - dt * 2);
    }
    // 遵守规律（不哭或待在哭声圈外）时，哭坟鬼绝不无故贴脸追杀

    // 停哭的时候慢慢挪一点
    if (g.mode !== 'pinned' && g.mode !== 'trapped' && g.mode !== 'vanish') g.mode = 'idle';
    if (!g.cryOn && g.calmT <= 0) {
      var cands = ctx.mannequins || [];
      if (!g.tx && !g.ty) { g.tx = g.x; g.ty = g.y; }
      g.wanderT += gdt;
      if (dist(g.x, g.y, g.tx, g.ty) < 20 || g.wanderT > 8) {
        if (cands.length) { var pick = cands[Math.floor(Math.random() * cands.length)]; g.tx = pick.x; g.ty = pick.y; }
        g.wanderT = 0;
      }
      var dx = g.tx - g.x, dy = g.ty - g.y, dl = Math.sqrt(dx * dx + dy * dy) || 1;
      var sp = 24 * (1 + 0.12 * state.escal) * (suppressed ? 0.45 : 1) * diffOf(state).speed * rageMul(state);
      moveGhost(g, (dx / dl) * sp * gdt, (dy / dl) * sp * gdt, ctx);
    }
  }

  // ============================================================
  // 鬼绳：周围垂下一圈绳套（红线，睁鬼眼才看得清）；碰到绳套瞬间被吊
  // ============================================================
  function ghostSheng(state, dt, ctx, ui) {
    var g = state.ghost, p = ctx.player;
    var ts = ghostTimeScale(state);
    var gdt = dt * ts;
    var dom = domain(state, ctx);
    var dP = dist(g.x, g.y, p.x, p.y);
    var candle = candleActive(state);
    var held = pinHold(state, dt, ctx, ui, g, dom, 'sheng');
    if (held) return;
    if (g.mode === 'hunt') { huntStep(state, dt, ctx, ui, dom); return; }
    if (g.staggerT > 0) {
      g.staggerT -= dt; g.mode = 'idle';
      staggerRetreat(g, p, 140, gdt, ctx);
      return;
    }
    if (g.hitCool > 0) g.hitCool -= dt;
    if (candle && dP < 92) {
      g.staggerT = 1.0; g.mode = 'idle'; g.ropes = [];
      candleWard(state, g, ui);
      ui.sfx('ward'); ui.flash('gold');
      return;
    }
    var suppressed = suppressedBy(state, dom);
    var tfSh = terrorInfo(state);
    var shOff = primaryRuleOff(state);

    // 绳套：在它周围刷新（恐怖度越高绳套越密、刷新越快；主规律被柴刀劈残则不再垂绳）
    g.ropeT -= gdt;
    var maxRopes = Math.min(11, 7 + tfSh.stage);
    if (!shOff && g.ropeT <= 0 && g.ropes.length < maxRopes) {
      g.ropeT = (1.7 / (1 + 0.15 * state.escal)) * tfSh.cycleMul;
      var rmx = worldMaxX(), rmy = worldMaxY();
      for (var tries = 0; tries < 6; tries++) {
        var ang = Math.random() * Math.PI * 2, rd = 60 + Math.random() * 190;
        var rx = g.x + Math.cos(ang) * rd, ry = g.y + Math.sin(ang) * rd;
        if (rx < 30 || ry < 30 || rx > rmx || ry > rmy) continue;
        if (ctx.blocked(rx, ry, 14)) continue;
        if (candle && dist(rx, ry, p.x, p.y) < CANDLE_R + 24) continue;
        if (dist(rx, ry, p.x, p.y) < 50) continue;
        g.ropes.push({ x: rx, y: ry, r: 30 * Math.min(1.28, tfSh.rangeMul), life: 7.5, born: 0 });
        break;
      }
    }
    if (shOff && g.ropes.length) g.ropes = [];
    // 更新绳套并检查“碰到绳套”
    var keep = [];
    for (var i = 0; i < g.ropes.length; i++) {
      var rp = g.ropes[i];
      rp.life -= dt; rp.born += dt;
      if (rp.life <= 0) continue;
      if (candle && dist(rp.x, rp.y, p.x, p.y) < CANDLE_R) continue;    // 烛火把绳套燎掉了
      if (rp.born > 0.45 && dist(rp.x, rp.y, p.x, p.y) < rp.r && g.hitCool <= 0) {
        g.ropes = [];
        startHunt(state, ctx, ui, HUNT_TIME);
        return;
      }
      keep.push(rp);
    }
    g.ropes = keep;
    // 遵守规律（绕开绳套）时，鬼绳本体不无故贴脸追杀

    g.mode = 'idle';
    if (g.calmT > 0) { g.calmT -= dt; return; }
    var cands = ctx.mannequins || [];
    if (!g.tx && !g.ty) { g.tx = g.x; g.ty = g.y; }
    g.wanderT += gdt;
    if (dist(g.x, g.y, g.tx, g.ty) < 20 || g.wanderT > 7) {
      if (cands.length) { var pick = cands[Math.floor(Math.random() * cands.length)]; g.tx = pick.x; g.ty = pick.y; }
      g.wanderT = 0;
    }
    var dx = g.tx - g.x, dy = g.ty - g.y, dl = Math.sqrt(dx * dx + dy * dy) || 1;
    var sp = 36 * (1 + 0.12 * state.escal) * (suppressed ? 0.45 : 1) * diffOf(state).speed * rageMul(state);
    moveGhost(g, (dx / dl) * sp * gdt, (dy / dl) * sp * gdt, ctx);
  }

  // ============================================================
  // 敲门鬼：不追人，隔一阵就敲一次。敲门声里走动 / 应声的人会被它听见；
  // 站着不动的人，它敲完就走。鬼域·展开压着 → 它敲不出来
  // ============================================================
  function ghostQiao(state, dt, ctx, ui) {
    var g = state.ghost, p = ctx.player;
    var ts = ghostTimeScale(state);
    var gdt = dt * ts;
    var dom = domain(state, ctx);
    var dP = dist(g.x, g.y, p.x, p.y);
    var candle = candleActive(state);
    var held = pinHold(state, dt, ctx, ui, g, dom, 'qiao');
    if (held) return;
    if (g.mode === 'hunt') { huntStep(state, dt, ctx, ui, dom); return; }
    if (g.staggerT > 0) {
      g.staggerT -= dt; g.knockOn = false; g.knockT = 0; g.mode = 'idle';
      staggerRetreat(g, p, 130, gdt, ctx);
      return;
    }
    if (g.hitCool > 0) g.hitCool -= dt;
    if (candle && dP < CANDLE_R + 10) {
      g.staggerT = 1.0; g.mode = 'idle'; g.knockOn = false; g.knockT = 0; g.knockCycle = 2.2;
      candleWard(state, g, ui);
      ui.sfx('ward'); ui.flash('gold');
      return;
    }
    var suppressed = suppressedBy(state, dom);   // 鬼域展开压着 → 它敲不出来
    if (suppressed && g.knockOn) { g.knockOn = false; g.knockT = 0; g.marked = false; }
    if (suppressed) g.knockCycle = Math.max(g.knockCycle, 0.6);

    g.mode = 'idle';
    if (!suppressed && g.calmT > 0) g.calmT -= dt;
    // 不敲的时候慢慢挪步
    if (!g.knockOn && g.calmT <= 0) {
      var cands = ctx.mannequins || [];
      if (!g.tx && !g.ty) { g.tx = g.x; g.ty = g.y; }
      g.wanderT += gdt;
      if (dist(g.x, g.y, g.tx, g.ty) < 20 || g.wanderT > 8) {
        if (cands.length) { var pk = cands[Math.floor(Math.random() * cands.length)]; g.tx = pk.x; g.ty = pk.y; }
        g.wanderT = 0;
      }
      var dx = g.tx - g.x, dy = g.ty - g.y, dl = Math.sqrt(dx * dx + dy * dy) || 1;
      var sp = 26 * (1 + 0.12 * state.escal) * (suppressed ? 0.45 : 1) * diffOf(state).speed * rageMul(state);
      moveGhost(g, (dx / dl) * sp * gdt, (dy / dl) * sp * gdt, ctx);
    }

    if (g.hitCool > 0) return;
    var tfQ = terrorInfo(state);
    if (primaryRuleOff(state)) { g.knockOn = false; g.knockT = 0; g.marked = false; return; }
    if (!g.knockOn) {
      if (suppressed) return;
      g.knockCycle -= gdt;
      if (g.knockCycle <= 0) {
        g.knockOn = true; g.knockT = KNOCK_T; g.marked = false;
        ui.sfx('knock'); ui.shake(1.5, 0.35);
      }
      return;
    }
    // 正在敲：走动 / 应声 / 弄出动静都会被它记住
    g.knockT -= dt;
    if (ctx.moving || ctx.acted) g.marked = true;
    if (g.knockT > 0) return;
    g.knockOn = false;
    g.knockCycle = (Math.max(5.0, 11 - 1.3 * state.escal) + Math.random() * 2.5) * diffOf(state).tempo * tfQ.cycleMul;
    // 应声的同行者
    var list = ctx.npcs || [];
    for (var i = 0; i < list.length; i++) {
      var n = list[i];
      if (n.dead) continue;
      if (dist(n.x, n.y, g.x, g.y) < 360) { killNpc(state, ctx, ui, n); break; }
    }
    if (g.marked) {
      if (candle) { g.staggerT = 1.0; candleWard(state, g, ui); ui.sfx('ward'); return; }
      // 它循着动静扑过来：先落在你附近（~300px 外，够你反应过来“站住”），然后一路追
      var base = Math.atan2(g.y - p.y, g.x - p.x);
      var placed = false;
      for (var ta = 0; ta < 8 && !placed; ta++) {
        var ang = base + (ta === 0 ? 0 : (Math.random() - 0.5) * 2.4);
        var tx2 = p.x + Math.cos(ang) * 300, ty2 = p.y + Math.sin(ang) * 300;
        if (!ctx.blocked(tx2, ty2, 10)) { g.x = tx2; g.y = ty2; placed = true; }
      }
      if (!placed) {
        var ang2 = base + Math.PI;   // 退而求其次：放到另一边
        var nx2 = p.x + Math.cos(ang2) * 220, ny2 = p.y + Math.sin(ang2) * 220;
        if (!ctx.blocked(nx2, ny2, 10)) { g.x = nx2; g.y = ny2; }
      }
      startHunt(state, ctx, ui, HUNT_QIAO_T);
      return;
    }
    // 没人应声：它换去别的地方，并奖赏完美规避
    rewardRuleSurvive(state, ctx, ui, '敲门静止');
    var cs = ctx.mannequins || [];
    var far = null;
    for (var t = 0; t < 8; t++) {
      var c2 = cs[Math.floor(Math.random() * cs.length)];
      if (c2 && dist(c2.x, c2.y, p.x, p.y) > 300) { far = c2; break; }
    }
    if (far) { g.x = far.x; g.y = far.y; g.tx = far.x; g.ty = far.y; }
    ui.sfx('vanish');
    g.calmT = 1.2;
  }

  // ============================================================
  // 镜鬼：只在你“用肉眼看它”的时候过来；睁着鬼眼它就不动
  // ============================================================
  function ghostJing(state, dt, ctx, ui) {
    var g = state.ghost, p = ctx.player;
    var ts = ghostTimeScale(state);
    var gdt = dt * ts;
    var dom = domain(state, ctx);
    var dP = dist(g.x, g.y, p.x, p.y);
    var candle = candleActive(state);
    var held = pinHold(state, dt, ctx, ui, g, dom, 'jing');
    if (held) return;
    if (g.mode === 'hunt') { huntStep(state, dt, ctx, ui, dom); return; }
    if (g.staggerT > 0) {
      g.staggerT -= dt; g.watchT = 0; g.mode = 'idle';
      staggerRetreat(g, p, 140, gdt, ctx);
      return;
    }
    if (g.hitCool > 0) g.hitCool -= dt;
    if (candle && dP < CANDLE_R + 10) {
      g.staggerT = 1.0; g.watchT = 0; g.mode = 'idle';
      candleWard(state, g, ui);
      ui.sfx('ward'); ui.flash('gold');
      return;
    }
    var suppressed = suppressedBy(state, dom);
    g.mode = 'idle';
    if (state.eyeLevel >= 1 || suppressed) {
      // 鬼眼看见它，不算“被它看见”：它只是站在那儿
      g.watchT = Math.max(0, g.watchT - dt * 3);
      g.watchWarned = false;
      return;
    }
    var f = facing(state, ctx);
    var tfJg = terrorInfo(state);
    if (primaryRuleOff(state)) { g.watchT = 0; return; }
    if (f.inCone) {
      // 被肉眼盯着：它朝你过来，越看越快（开手电强光直照镜面反射会加速 28% 触发）
      g.watchT += dt * (ctx.flashOn ? 1.28 : 1.0);
      var dx = p.x - g.x, dy = p.y - g.y, dl = Math.sqrt(dx * dx + dy * dy) || 1;
      var jf = JING_FAST * diffOf(state).speed * rageMul(state);
      var stepJ = Math.min(Math.max(0, dl - 24), jf * gdt);
      if (stepJ > 0) moveGhost(g, (dx / dl) * stepJ, (dy / dl) * stepJ, ctx);
      if (g.watchT > (JING_WATCH_LIMIT * diffOf(state).watch / tfJg.triggerMul) && g.hitCool <= 0 && !candle) {
        startHunt(state, ctx, ui, HUNT_JING_T);
        return;
      }
    } else {
      g.watchT = Math.max(0, g.watchT - dt * 1.4);
      if (g.calmT > 0) { g.calmT -= dt; return; }
      // 没被看：只在较远处慢慢挪近营造压迫感，但只要你不看它，它绝不会越过安全线无故追杀
      if (dP > 90) {
        var ax2 = p.x - g.x, ay2 = p.y - g.y, al = Math.sqrt(ax2 * ax2 + ay2 * ay2) || 1;
        var jsp = JING_SLOW * (1 + 0.1 * state.escal) * diffOf(state).speed * rageMul(state);
        moveGhost(g, (ax2 / al) * jsp * gdt, (ay2 / al) * jsp * gdt, ctx);
      }
    }
  }

  // ============================================================
  // 鬼婴：只在你背对它的时候爬过来；正面看住它 / 睁开鬼眼，它就不动
  // ============================================================
  function ghostGuiying(state, dt, ctx, ui) {
    var g = state.ghost, p = ctx.player;
    var ts = ghostTimeScale(state);
    var gdt = dt * ts;
    var dom = domain(state, ctx);
    var dP = dist(g.x, g.y, p.x, p.y);
    var candle = candleActive(state);
    var held = pinHold(state, dt, ctx, ui, g, dom, 'guiying');
    if (held) return;
    if (g.mode === 'hunt') { huntStep(state, dt, ctx, ui, dom); return; }
    if (g.staggerT > 0) {
      g.staggerT -= dt; g.mode = 'idle'; g.looked = false;
      staggerRetreat(g, p, 130, gdt, ctx);
      return;
    }
    if (g.hitCool > 0) g.hitCool -= dt;
    if (candle && dP < CANDLE_R + 10) { g.staggerT = 1.0; g.mode = 'idle'; candleWard(state, g, ui); ui.sfx('ward'); ui.flash('gold'); return; }
    var suppressed = suppressedBy(state, dom);
    var f = facing(state, ctx);
    g.mode = 'idle';
    var rawWatch = f.inCone && state.eyeLevel === 0;
    g.looked = rawWatch || state.eyeLevel >= 1 || suppressed;   // 被看着 / 睁着鬼眼：它缩着不动
    if (g.looked) return;
    // 没被看住：朝你爬——背对时爬得最快，从背后扑上来直接带走
    var tfGy = terrorInfo(state);
    if (primaryRuleOff(state)) return;
    var dx = p.x - g.x, dy = p.y - g.y, dl = Math.sqrt(dx * dx + dy * dy) || 1;
    var sp = (f.behind ? 152 : 72) * (1 + 0.12 * state.escal) * diffOf(state).speed * rageMul(state) * (suppressed ? 0.45 : 1);
    moveGhost(g, (dx / dl) * sp * gdt, (dy / dl) * sp * gdt, ctx);
    dP = dist(g.x, g.y, p.x, p.y);
    // 背刺不预警：没看住的时候它爬到背后，同一帧直接带走
    if (g.hitCool <= 0 && dP < 52 * Math.min(1.4, tfGy.rangeMul) && !candle) {
      if (f.behind) hitPlayer(state, ctx, ui);
      else startHunt(state, ctx, ui, HUNT_TIME);
      return;
    }
  }

  // ============================================================
  // 鬼差：落单必死——身边没有活人同行的时候它才动手（按 E 让任一活人跟随并在 340px 内即免死）
  // ============================================================
  function hasCompanion(state, ctx) {
    var p = ctx.player, list = ctx.npcs || [];
    var safeR = 340 / Math.min(1.38, terrorInfo(state).rangeMul);
    for (var i = 0; i < list.length; i++) {
      var nn = list[i];
      if (nn && !nn.dead && nn.follow && dist(nn.x, nn.y, p.x, p.y) < safeR) return true;
    }
    return false;
  }
  function ghostGuicha(state, dt, ctx, ui) {
    var g = state.ghost, p = ctx.player;
    var ts = ghostTimeScale(state);
    var gdt = dt * ts;
    var dom = domain(state, ctx);
    var dP = dist(g.x, g.y, p.x, p.y);
    var candle = candleActive(state);
    var held = pinHold(state, dt, ctx, ui, g, dom, 'guicha');
    if (held) return;
    if (g.mode === 'hunt') { huntStep(state, dt, ctx, ui, dom); return; }
    if (g.staggerT > 0) {
      g.staggerT -= dt; g.mode = 'idle';
      staggerRetreat(g, p, 130, gdt, ctx);
      return;
    }
    if (g.hitCool > 0) g.hitCool -= dt;
    if (candle && dP < CANDLE_R + 10) { g.staggerT = 1.0; g.mode = 'idle'; candleWard(state, g, ui); ui.sfx('ward'); ui.flash('gold'); return; }
    var suppressed = suppressedBy(state, dom);
    g.mode = 'idle';
    if (state.eyeLevel >= 1 || suppressed || primaryRuleOff(state)) { g.alone = false; g.aloneWarned = false; return; }
    var withSomeone = hasCompanion(state, ctx);
    g.alone = !withSomeone;
    if (withSomeone) {
      g.aloneWarned = false;
      // 你身边有活人：按它的规矩它不能动手——只远远跟着
      if (g.calmT > 0) { g.calmT -= dt; return; }
      var fx = p.x - g.x, fy = p.y - g.y, fl = Math.sqrt(fx * fx + fy * fy) || 1;
      if (fl > 320) moveGhost(g, (fx / fl) * 60 * gdt, (fy / fl) * 60 * gdt, ctx);
      return;
    }
    // 落单：它真的会过来（速度克制，给玩家寻找并靠近幸存者破局的空间）
    var dx = p.x - g.x, dy = p.y - g.y, dl = Math.sqrt(dx * dx + dy * dy) || 1;
    var sp = 114 * (1 + 0.08 * state.escal) * diffOf(state).speed * rageMul(state);
    moveGhost(g, (dx / dl) * sp * gdt, (dy / dl) * sp * gdt, ctx);
    dP = dist(g.x, g.y, p.x, p.y);
    if (g.hitCool <= 0 && dP < 52 && !candle) { startHunt(state, ctx, ui, HUNT_TIME); return; }
  }

  // ============================================================
  // 鬼叫名：它喊你名字的时候不要应声（按 E / 用东西都算）——应了它就扑过来
  // ============================================================
  function ghostJiaoming(state, dt, ctx, ui) {
    var g = state.ghost, p = ctx.player;
    var ts = ghostTimeScale(state);
    var gdt = dt * ts;
    var dom = domain(state, ctx);
    var dP = dist(g.x, g.y, p.x, p.y);
    var candle = candleActive(state);
    var held = pinHold(state, dt, ctx, ui, g, dom, 'jiaoming');
    if (held) { g.callOn = false; return; }
    if (g.mode === 'hunt') { g.callOn = false; huntStep(state, dt, ctx, ui, dom); return; }
    if (g.staggerT > 0) {
      g.staggerT -= dt; g.mode = 'idle'; g.callOn = false; g.callT = 0;
      staggerRetreat(g, p, 130, gdt, ctx);
      return;
    }
    if (g.hitCool > 0) g.hitCool -= dt;
    if (candle && dP < 90 && g.callOn) { g.staggerT = 1.0; g.mode = 'idle'; g.callOn = false; candleWard(state, g, ui); ui.sfx('ward'); ui.flash('gold'); return; }
    var suppressed = suppressedBy(state, dom);
    g.mode = 'idle';
    if (g.callCycle === undefined) g.callCycle = 5.5 + Math.random() * 3;
    if (!g.callOn) {
      if (primaryRuleOff(state)) return;
      g.callCycle -= dt;
      if (g.callCycle <= 0 && !suppressed && state.eyeLevel === 0) {
        g.callOn = true; g.callT = 3.4;
        if (ui && ui.toast) ui.toast('有人在叫你的名字……（切勿按 E 或使用道具应声）');
        if (ui && ui.sfx) ui.sfx('pre_jiaoming');
      } else {
        // 平时在各房间漫游，不无脑贴脸粘着玩家
        var jcs = ctx.mannequins || [];
        if (!g.tx && !g.ty) { g.tx = g.x; g.ty = g.y; }
        g.wanderT = (g.wanderT || 0) + gdt;
        if (dist(g.x, g.y, g.tx, g.ty) < 22 || g.wanderT > 7) {
          if (jcs.length) { var jpk = jcs[Math.floor(Math.random() * jcs.length)]; g.tx = jpk.x; g.ty = jpk.y; }
          g.wanderT = 0;
        }
        var ax = g.tx - g.x, ay = g.ty - g.y, al = Math.sqrt(ax * ax + ay * ay) || 1;
        moveGhost(g, (ax / al) * 32 * diffOf(state).speed * gdt, (ay / al) * 32 * diffOf(state).speed * gdt, ctx);
      }
      return;
    }
    g.callT -= dt;
    if (ctx.acted) {            // 应声了
      g.callOn = false; g.callT = 0; g.callCycle = 8 + Math.random() * 4;
      state.lastErosionCause = 'jiaoming_call';
      state.erosion = Math.min(100, state.erosion + 30);
      noteAttack(state, 'jiaoming', g, p);
      if (ui && ui.sfx) ui.sfx('strike_jiaoming');
      ui.shake(6, 0.4); ui.flash('blood');
      if (guardErosionDeath(state, 'devoured', ui, { cause: 'jiaoming_call', killer: 'jiaoming' })) return;
      startHunt(state, ctx, ui, HUNT_TIME);
      return;
    }
    if (g.callT <= 0) { g.callOn = false; g.callCycle = (8 + Math.random() * 4) * diffOf(state).tempo * terrorInfo(state).cycleMul; rewardRuleSurvive(state, ctx, ui, '闻名不应'); }
  }

  // ============================================================
  // 拍肩鬼：它总在你背后；每隔一阵拍你一下——被拍上了千万别回头看它，背着它走开
  // ============================================================
  function ghostPaijian(state, dt, ctx, ui) {
    var g = state.ghost, p = ctx.player;
    var ts = ghostTimeScale(state);
    var gdt = dt * ts;
    var dom = domain(state, ctx);
    var dP = dist(g.x, g.y, p.x, p.y);
    var candle = candleActive(state);
    var held = pinHold(state, dt, ctx, ui, g, dom, 'paijian');
    if (held) { g.patOn = false; return; }
    if (g.mode === 'hunt') { g.patOn = false; huntStep(state, dt, ctx, ui, dom); return; }
    if (g.staggerT > 0) {
      g.staggerT -= dt; g.mode = 'idle'; g.patOn = false;
      staggerRetreat(g, p, 130, gdt, ctx);
      return;
    }
    if (g.hitCool > 0) g.hitCool -= dt;
    if (candle && dP < 90 && g.patOn) { g.staggerT = 1.0; g.mode = 'idle'; g.patOn = false; candleWard(state, g, ui); ui.sfx('ward'); ui.flash('gold'); return; }
    var suppressed = suppressedBy(state, dom);
    g.mode = 'idle';
    if (suppressed || state.eyeLevel >= 1 || primaryRuleOff(state)) { g.patOn = false; return; }   // 鬼眼开着或主规律失灵：它拍不上
    if (g.patCycle === undefined) g.patCycle = 7 + Math.random() * 3;
    var f = facing(state, ctx);
    var tfPj = terrorInfo(state);
    if (!g.patOn) {
      g.patCycle -= dt;
      // 平时它总往你背后那个点挪
      var bx = p.x - Math.cos(state.aim) * 78, by = p.y - Math.sin(state.aim) * 78;
      var ax = bx - g.x, ay = by - g.y, al = Math.sqrt(ax * ax + ay * ay) || 1;
      if (al > 14) moveGhost(g, (ax / al) * 82 * diffOf(state).speed * gdt, (ay / al) * 82 * diffOf(state).speed * gdt, ctx);
      if (g.patCycle <= 0 && dist(g.x, g.y, p.x, p.y) < 155 * Math.min(1.4, tfPj.rangeMul)) {
        g.patOn = true; g.patT = 4.2;
        if (ui && ui.toast) ui.toast('肩膀一沉——千万别回头！');
        if (ui && ui.sfx) ui.sfx('pre_paijian');
        if (ui && ui.shake) ui.shake(2, 0.2);
      }
      return;
    }
    g.patT -= dt;
    if (f.inCone && dist(g.x, g.y, p.x, p.y) < 320) {   // 回头了
      g.patOn = false; g.patCycle = (11 + Math.random() * 4) * diffOf(state).tempo;
      var pdmg = 32;
      if (state.items && state.items.porcelain > 0) { state.items.porcelain--; pdmg *= 0.35; if (ui && ui.sfx) ui.sfx('item_porcelain'); if (ui && ui.toast) ui.toast('怀中鬼瓷咔嚓裂开，替你分担了大部分伤害。'); }
      state.hp = (state.hp === undefined ? 100 : state.hp) - pdmg;
      if (state.musicT > 0) state.hp = Math.max(1, state.hp);
      if (state.hp <= 0) { state.hp = 0; end(state, 'devoured', ui, { cause: 'paijian_lookback', killer: 'paijian' }); return; }
      noteAttack(state, 'paijian', g, p);
      if (ui && ui.sfx) ui.sfx('strike_paijian');
      ui.shake(7, 0.45); ui.flash('blood');
      if (guardErosionDeath(state, 'revive', ui, {})) return;
      startHunt(state, ctx, ui, HUNT_TIME);
      return;
    }
    if (g.patT <= 0) { g.patOn = false; g.patCycle = (11 + Math.random() * 4) * diffOf(state).tempo * tfPj.cycleMul; rewardRuleSurvive(state, ctx, ui, '拍肩不回'); }
  }

  // ============================================================
  // 咳嗽鬼：它咳的那两声是在听动静——咳的时候别动、别出手
  // ============================================================
  function ghostKesou(state, dt, ctx, ui) {
    var g = state.ghost, p = ctx.player;
    var ts = ghostTimeScale(state);
    var gdt = dt * ts;
    var dom = domain(state, ctx);
    var dP = dist(g.x, g.y, p.x, p.y);
    var candle = candleActive(state);
    var held = pinHold(state, dt, ctx, ui, g, dom, 'kesou');
    if (held) { g.coughOn = false; return; }
    if (g.mode === 'hunt') { g.coughOn = false; huntStep(state, dt, ctx, ui, dom); return; }
    if (g.staggerT > 0) {
      g.staggerT -= dt; g.mode = 'idle'; g.coughOn = false;
      staggerRetreat(g, p, 130, gdt, ctx);
      return;
    }
    if (g.hitCool > 0) g.hitCool -= dt;
    if (candle && dP < 90 && g.coughOn) { g.staggerT = 1.0; g.mode = 'idle'; g.coughOn = false; candleWard(state, g, ui); ui.sfx('ward'); ui.flash('gold'); return; }
    var suppressed = suppressedBy(state, dom);
    g.mode = 'idle';
    if (g.coughCycle === undefined) g.coughCycle = 5 + Math.random() * 3;
    if (!g.coughOn) {
      if (primaryRuleOff(state)) return;
      g.coughCycle -= dt;
      if (g.coughCycle <= 0 && !suppressed && state.eyeLevel === 0) {
        g.coughOn = true; g.coughT = 2.4;
        if (ui && ui.toast) ui.toast('屋里有人咳嗽了两声……（立刻静止别动！）');
        if (ui && ui.sfx) ui.sfx('pre_kesou');
      } else {
        var kcs = ctx.mannequins || [];
        if (!g.tx && !g.ty) { g.tx = g.x; g.ty = g.y; }
        g.wanderT = (g.wanderT || 0) + gdt;
        if (dist(g.x, g.y, g.tx, g.ty) < 22 || g.wanderT > 7) {
          if (kcs.length) { var kpk = kcs[Math.floor(Math.random() * kcs.length)]; g.tx = kpk.x; g.ty = kpk.y; }
          g.wanderT = 0;
        }
        var ax = g.tx - g.x, ay = g.ty - g.y, al = Math.sqrt(ax * ax + ay * ay) || 1;
        moveGhost(g, (ax / al) * 28 * diffOf(state).speed * gdt, (ay / al) * 28 * diffOf(state).speed * gdt, ctx);
      }
      return;
    }
    g.coughT -= dt;
    if (ctx.moving || ctx.acted) {       // 它听见了
      g.coughOn = false; g.coughT = 0; g.coughCycle = (6 + Math.random() * 4) * diffOf(state).tempo;
      ui.sfx('creak');
      if (g.mode !== 'pinned' && g.mode !== 'trapped') startHunt(state, ctx, ui, HUNT_TIME);
      return;
    }
    if (g.coughT <= 0) { g.coughOn = false; g.coughCycle = (7 + Math.random() * 4) * diffOf(state).tempo * terrorInfo(state).cycleMul; rewardRuleSurvive(state, ctx, ui, '闻咳屏息'); }
  }

  // ============================================================
  // 鬼画：直视那幅画就中咒（侵蚀往上涨）；不看它，它挪得快；睁鬼眼看不中咒
  // ============================================================
  function ghostGuihua(state, dt, ctx, ui) {
    var g = state.ghost, p = ctx.player;
    var ts = ghostTimeScale(state);
    var gdt = dt * ts;
    var dom = domain(state, ctx);
    var dP = dist(g.x, g.y, p.x, p.y);
    var candle = candleActive(state);
    var held = pinHold(state, dt, ctx, ui, g, dom, 'guihua');
    if (held) return;
    if (g.mode === 'hunt') { huntStep(state, dt, ctx, ui, dom); return; }
    if (g.staggerT > 0) {
      g.staggerT -= dt; g.mode = 'idle'; g.watchT = 0;
      staggerRetreat(g, p, 130, gdt, ctx);
      return;
    }
    if (g.hitCool > 0) g.hitCool -= dt;
    var f = facing(state, ctx);
    if (candle && dP < 92 && f.inCone) { g.staggerT = 1.0; g.mode = 'idle'; g.watchT = 0; candleWard(state, g, ui); ui.sfx('ward'); ui.flash('gold'); return; }
    var suppressed = suppressedBy(state, dom);
    g.mode = 'idle';
    if (suppressed || primaryRuleOff(state)) { g.watchT = 0; return; }
    var tfGh = terrorInfo(state);
    if (f.inCone) {
      g.watchT += dt;
      // 鬼眼免直视诅咒；肉眼直视鬼画则持续中咒并引来追杀（随恐怖度加深更易触发）
      if (state.eyeLevel >= 1) { g.watchT = 0; return; }
      state.lastErosionCause = 'guihua_gaze';
      state.erosion = Math.min(100, state.erosion + 3.6 * diffOf(state).eye * tfGh.triggerMul * dt);
      if (guardErosionDeath(state, 'revive', ui, { cause: 'guihua_gaze', killer: 'guihua' })) return;
      if (g.watchT > (6.5 * diffOf(state).watch / tfGh.triggerMul) && g.hitCool <= 0) startHunt(state, ctx, ui, HUNT_TIME);
      return;
    }
    // 遵守规律（移开视线不直视鬼画）：安全规避！它仅在远处缓缓游移营造压迫，不会贴脸无故追杀强迫拼道具
    g.watchT = Math.max(0, g.watchT - dt * 1.5);
    if (dP > 95) {
      var dx = p.x - g.x, dy = p.y - g.y, dl = Math.sqrt(dx * dx + dy * dy) || 1;
      var sp = 62 * (1 + 0.08 * state.escal) * diffOf(state).speed * rageMul(state);
      moveGhost(g, (dx / dl) * sp * gdt, (dy / dl) * sp * gdt, ctx);
    }
  }

  // ============================================================
  // 柴刀鬼（高大男尸）：不主动追人，只漫步游荡；一旦踩中玩家留下的脚印媒介，
  // 立刻在脚印处勾勒出玩家血红虚影，1.15 秒后举柴刀隔空劈下——无视距离直接削去 90% 生命！
  // 点燃红鬼烛可与自挥柴刀完全对称地瞬烧 90% 烛身代扛（不足则溢出扣血）；蹲伏(C)少留脚印可从根源规避。
  // ============================================================
  function ghostChaidao(state, dt, ctx, ui) {
    var g = state.ghost, p = ctx.player;
    var ts = ghostTimeScale(state);
    var gdt = dt * ts;
    var dom = domain(state, ctx);
    var held = pinHold(state, dt, ctx, ui, g, dom, 'chaidao');
    if (held) { state.chaidaoSlash = null; return; }
    if (g.staggerT > 0) {
      g.staggerT -= dt; g.mode = 'idle'; state.chaidaoSlash = null;
      staggerRetreat(g, p, 120, gdt, ctx, candleActive(state) ? CANDLE_R + 14 : 110);
      return;
    }
    if (g.hitCool > 0) g.hitCool -= dt;
    if (g.calmT > 0) g.calmT -= dt;
    var suppressed = suppressedBy(state, dom);
    var tf = terrorInfo(state);

    // 正在脚印处勾勒玩家虚影举刀劈斩（1.15 秒前摇窗口：给玩家开红鬼烛/鬼域压制的反应机会）
    if (state.chaidaoSlash) {
      if (suppressed || primaryRuleOff(state)) { state.chaidaoSlash = null; g.mode = 'idle'; return; }
      g.mode = 'attack';
      state.chaidaoSlash.t -= dt;
      if (state.chaidaoSlash.t <= 0) {
        var sl = state.chaidaoSlash;
        state.chaidaoSlash = null;
        g.mode = 'idle';
        g.hitCool = 4.2;
        g.calmT = 4.0;
        // 结算柴刀隔空必中劈斩：默认扣 90% 最大生命；左手红鬼烛点燃可瞬烧 90% 烛身代扛，不足则溢出扣血
        var needFrac = 0.90, candleAbsorbed = 0;
        if (candleActive(state)) {
          var curFuel = Math.max(0, state.candleFuel || 0);
          candleAbsorbed = Math.min(needFrac, curFuel);
          state.candleFuel = Math.max(0, curFuel - needFrac);
          if (state.candleFuel <= 0.0001) { state.candleFuel = 0; state.candleOn = false; }
          state.candleWardT = 0.95;
        }
        var remFrac = Math.max(0, needFrac - candleAbsorbed);
        var dmg = (state.maxHp || 100) * remFrac * Math.max(0.55, 1 - 0.15 * (g.severed || 0));
        var porcelainHit = false;
        if (dmg > 0.001 && state.items && state.items.porcelain > 0) {
          state.items.porcelain--; dmg *= 0.35; porcelainHit = true;
        }
        state.hp = (state.hp === undefined ? 100 : state.hp) - dmg;
        if (dmg > 0.001 && state.musicT > 0) state.hp = Math.max(1, state.hp);
        state.chaidaoSlashFx = { x: sl.x, y: sl.y, gx: g.x, gy: g.y, t: 0.95, maxT: 0.95, blocked: candleAbsorbed >= needFrac - 1e-6 };
        noteAttack(state, 'chaidao', g, p);
        if (ui) {
          if (ui.sfx) {
            ui.sfx('strike_chaidao', sl.x, sl.y);
            if (candleAbsorbed > 0) ui.sfx('ward');
            if (porcelainHit) ui.sfx('item_porcelain');
          }
          ui.shake(dmg > 0.001 ? 9 : 4.5, dmg > 0.001 ? 0.58 : 0.32);
          ui.flash(dmg > 0.001 ? 'blood' : 'gold');
        }
        if (state.hp <= 0) {
          state.hp = 0;
          end(state, 'devoured', ui, { cause: 'chaidao_footprint', killer: 'chaidao' });
          return;
        }
        if (!state.understood) gainInsight(state, ctx, ui, 1, '脚印媒介被柴刀隔空劈中');
        if (ui && ui.toast) {
          if (candleAbsorbed >= needFrac - 1e-6) ui.toast('柴刀鬼劈中了你的脚印虚影！左手红鬼烛幽火暴涨，瞬烧九成烛身替你硬扛下了必死一刀！');
          else if (candleAbsorbed > 0) ui.toast('柴刀鬼劈中你的脚印虚影！红鬼烛燃尽残余 ' + Math.round(candleAbsorbed * 100) + '% 烛身抵消部分刀伤，溢出余波削去 ' + Math.round(dmg) + ' 点生命！');
          else ui.toast('柴刀鬼对着你的脚印虚影劈下——恐怖灵异隔空传导，削去了你 ' + Math.round(dmg) + ' 点生命！');
        }
      }
      return;
    }

    // 平时绝不主动贴脸追人：只在房间之间缓缓拖刀漫步（高恐怖阶段才会略微嗅向旧脚印区）
    g.mode = 'idle';
    if (!suppressed && !primaryRuleOff(state) && g.hitCool <= 0 && state.playerTrail && state.playerTrail.length) {
      var stepR = 42 * Math.min(1.4, tf.rangeMul);
      for (var fi = state.playerTrail.length - 1; fi >= 0; fi--) {
        var fp = state.playerTrail[fi];
        if (!fp) continue;
        if (dist(g.x, g.y, fp.x, fp.y) <= stepR) {
          state.playerTrail.splice(fi, 1);
          state.chaidaoSlash = { x: fp.x, y: fp.y, t: Math.max(0.75, 1.15 / Math.sqrt(tf.triggerMul)), maxT: Math.max(0.75, 1.15 / Math.sqrt(tf.triggerMul)) };
          g.mode = 'attack';
          if (ui && ui.sfx) ui.sfx('pre_chaidao', fp.x, fp.y);
          if (ui && ui.toast) ui.toast('柴刀鬼踩中了你留下的脚印！远处血红虚影浮现，高大男尸举起了柴刀——速点红鬼烛抵挡！');
          return;
        }
      }
    }
    var cs = ctx.mannequins || [];
    if (!g.tx && !g.ty) { g.tx = g.x; g.ty = g.y; }
    g.wanderT = (g.wanderT || 0) + gdt;
    if (dist(g.x, g.y, g.tx, g.ty) < 24 || g.wanderT > 7.5) {
      // 高恐怖阶段（Lv.2+）有概率往你较早留下的脚印方向徘徊，但仍绝不直接追身贴脸
      if (tf.stage >= 2 && state.playerTrail && state.playerTrail.length && Math.random() < 0.45) {
        var oldFp = state.playerTrail[0];
        g.tx = oldFp.x; g.ty = oldFp.y;
      } else if (cs.length) {
        var pk = cs[Math.floor(Math.random() * cs.length)];
        g.tx = pk.x; g.ty = pk.y;
      }
      g.wanderT = 0;
    }
    var ax = g.tx - g.x, ay = g.ty - g.y, al = Math.sqrt(ax * ax + ay * ay) || 1;
    var sp = 42 * diffOf(state).speed * (tf.spdMul || 1) * (suppressed ? 0.45 : 1);
    moveGhost(g, (ax / al) * sp * gdt, (ay / al) * sp * gdt, ctx);
  }

  // 钉住 / 定身 的通用前置（哭坟鬼、鬼绳、敲门鬼、镜鬼 + 新鬼共用）：返回 true 表示这一帧已被占用
  // 被鬼域定住的时候：定满 trapHold 秒它会挣开（A 3.2s / S 2.2s / B 5s / C 9s），然后 1.8 秒内定不住
  function trapHoldTick(state, dt, ctx, ui, g) {
    var hold = (diffOf(state).trapHold || 5) / Math.max(0.7, 1 - 0.12 * ((g && g.severed) || 0));
    g.trapT = (g.trapT || 0) + dt;
    if (g.trapT < hold) return true;
    g.trapT = 0; g.freeT = 1.8; g.mode = 'idle'; g.staggerT = 0; g.calmT = 0.2;
    state.lastErosionCause = 'trap_break';
    state.erosion = Math.min(100, state.erosion + 8);
    if (ui && ui.toast) ui.toast('它挣开了你的鬼域。');
    if (ui && ui.sfx) ui.sfx('creak');
    if (ui && ui.shake) ui.shake(4, 0.35);
    var p = ctx.player, dx = g.x - p.x, dy = g.y - p.y, dl = Math.sqrt(dx * dx + dy * dy) || 1;
    moveGhost(g, (dx / dl) * 180, (dy / dl) * 180, ctx);
    return false;
  }

  function pinHold(state, dt, ctx, ui, g, dom, kind) {
    if (dom.trapped) {
      g.mode = 'trapped'; g.watchedT = 0; g.cryOn = false; g.cryR = 0;
      if (kind === 'sheng') g.ropes = [];
      if (kind === 'qiao') { g.knockOn = false; g.knockT = 0; }
      if (kind === 'jing' || kind === 'gua' || kind === 'guihua') g.watchT = 0;
      g.callOn = false; g.patOn = false; g.coughOn = false; g.looked = false;
      if (!trapHoldTick(state, dt, ctx, ui, g)) return false;
      return true;
    }
    if (g.mode === 'trapped') { g.mode = 'idle'; g.trapT = 0; }
    else if (g.mode !== 'pinned') g.trapT = 0;
    if (g.mode === 'pinned') {
      g.pinT -= dt;
      if (g.pinT <= 0) {
        g.mode = 'idle'; g.calmT = 1.2; ui.sfx('vanish');
        if (kind === 'ku') { g.cryT = 0; }
        else if (kind === 'sheng') { g.ropes = []; g.ropeT = 1.0; }
        else if (kind === 'qiao') { g.knockCycle = 1.6; g.knockOn = false; g.knockT = 0; }
        else if (kind === 'jing') { g.watchT = 0; }
      }
      return true;
    }
    return false;
  }

  function eyeStopPrev(state) { return false; }

  // ---------- 规矩触发物 ----------
  function placeGhostAt(ctx, g, x, y) {
    if (!ctx.blocked(x, y, 12)) { g.x = x; g.y = y; }
    g.tx = x; g.ty = y; g.calmT = 0; g.hitCool = 0; g.staggerT = 0;
  }
  // 鬼眼安全勘察并拆解地图上的灵异预兆（开启 >=1 层鬼眼按 E 交互）：化陷阱为规律凭据
  function inspectOmen(state, ctx, ui, o) {
    if (!state || state.ended || !o || o.armed === false) return false;
    if ((state.eyeLevel || 0) < 1) return false;
    o.armed = false; o.activeT = 0; o.cooldown = 0;
    state.erosion = Math.max(MIN_EROSION, (state.erosion || 0) - 3);
    if (ui && ui.sfx) ui.sfx('blip');
    if (o.ghostKind === state.ghostKind && !state.understood) {
      gainInsight(state, ctx, ui, 1, '鬼眼勘察拆解了「' + (o.omenName || '灵异旧物') + '」');
    } else if (ui && ui.toast) {
      ui.toast('已借鬼眼安全拆解「' + (o.omenName || '灵异旧物') + '」，消除触发隐患（侵蚀 -3%）。');
    }
    return true;
  }
  function tripOmen(state, ctx, ui, o, fromUse) {
    if (!state || state.ended || !o || o.armed === false) return false;
    if (o.ghostKind !== state.ghostKind) return false;
    if (state.eyeLevel >= 6 && !(state.flags && state.flags.staticBroke)) return false;          // 六层静止鬼域里物件也静止
    var g = state.ghost, p = ctx.player, kind = state.ghostKind;
    if (!g || g.mode === 'pinned' || g.mode === 'trapped' || g.mode === 'vanish' || g.mode === 'hunt' || g.mode === 'attack' || g.staggerT > 0) return false;
    if (state.cloakT > 0) return false;
    if (kind === 'guicha' && hasCompanion(state, ctx)) {
      if (ui && ui.toast) ui.toast(o.safeLine || '身边有活人，它没有动。');
      o.cooldown = 2.2;
      return false;
    }
    o.armed = false; o.activeT = 2.4; o.cooldown = 0;
    state.omenT = (state.omenT || 0) + 1;
    if (ui && ui.toast) ui.toast(o.line || '有什么东西被触动了。');
    if (ui && ui.sfx) ui.sfx(o.sfx || 'creak');
    if (ui && ui.shake) ui.shake(3, 0.25);
    g.mode = 'idle';
    if (kind === 'ying') {
      startHunt(state, ctx, ui, HUNT_TIME * 0.8);
    } else if (kind === 'ku') {
      placeGhostAt(ctx, g, o.x, o.y); g.cryT = CRY_IDLE + 0.25; g.cryOn = false; g.cryR = 0;
    } else if (kind === 'sheng') {
      placeGhostAt(ctx, g, o.x, o.y);
      g.ropes = [{ x: p.x + Math.cos(state.aim + 1.2) * 26, y: p.y + Math.sin(state.aim + 1.2) * 26, r: 36, life: 8, born: 0 }];
      g.ropeT = 1.2;
    } else if (kind === 'qiao') {
      placeGhostAt(ctx, g, o.x, o.y); g.knockOn = false; g.knockT = 0; g.knockCycle = 0.08;
    } else if (kind === 'jing') {
      placeGhostAt(ctx, g, o.x, o.y); g.watchT = JING_WATCH_LIMIT * diffOf(state).watch + 0.08;
    } else if (kind === 'guiying') {
      var gx2 = p.x - Math.cos(state.aim) * 88, gy2 = p.y - Math.sin(state.aim) * 88;
      if (!ctx.blocked(gx2, gy2, 12)) { g.x = gx2; g.y = gy2; } else placeGhostAt(ctx, g, o.x, o.y);
      g.looked = false; g.calmT = 0; g.hitCool = 0;
    } else if (kind === 'guicha') {
      placeGhostAt(ctx, g, o.x, o.y); g.alone = true;
    } else if (kind === 'jiaoming') {
      g.callOn = true; g.callT = 3.4; g.callCycle = 6;
    } else if (kind === 'paijian') {
      var px2 = p.x - Math.cos(state.aim) * 74, py2 = p.y - Math.sin(state.aim) * 74;
      if (!ctx.blocked(px2, py2, 12)) { g.x = px2; g.y = py2; } else placeGhostAt(ctx, g, o.x, o.y);
      g.patOn = true; g.patT = 4.5; g.patCycle = 0; g.hitCool = 0;
    } else if (kind === 'kesou') {
      g.coughOn = true; g.coughT = 2.4;
    } else if (kind === 'guihua') {
      placeGhostAt(ctx, g, o.x, o.y); g.watchT = 6.5 * diffOf(state).watch;
    } else if (kind === 'chaidao') {
      state.wetFeetT = Math.max(state.wetFeetT || 0, 12);
      state.playerTrail = state.playerTrail || [];
      state.playerTrail.push({ x: p.x, y: p.y, t: 38, maxT: 38, wet: true });
      g.tx = p.x; g.ty = p.y; g.wanderT = 0;
    }
    return true;
  }

  function omensStep(state, dt, ctx, ui) {
    var list = ctx.omens || [];
    if (!list.length) return;
    var p = ctx.player, kind = state.ghostKind;
    for (var i = 0; i < list.length; i++) {
      var o = list[i];
      if (o.activeT > 0) o.activeT = Math.max(0, o.activeT - dt);
      if (o.cooldown > 0) { o.cooldown -= dt; continue; }
      if (!o.armed || o.ghostKind !== kind || o.trigger === 'use') continue;
      var dx = o.x - p.x, dy = o.y - p.y, d = Math.sqrt(dx * dx + dy * dy);
      var hit = false;
      if (o.trigger === 'touch') hit = d <= (o.r || 30);
      else if (o.trigger === 'noise') hit = d <= (o.r || 100) && (ctx.moving || ctx.acted);
      else if (o.trigger === 'gaze' && d <= (o.r || 280)) {
        var dot = (dx * Math.cos(state.aim) + dy * Math.sin(state.aim)) / (d || 1);
        if (dot > 0.48) hit = true;
      }
      if (hit) tripOmen(state, ctx, ui, o, false);
    }
  }

  // ---------- 高难复合附加杀人规律结算（A/S 级厉鬼的额外规律，受时间恐怖递增影响，被柴刀肢解后永久失灵） ----------
  function subRulesStep(state, dt, ctx, ui) {
    var list = state.subRules;
    if (!list || !list.length || state.ended) return;
    var g = state.ghost, p = ctx.player;
    if (!g || !p || g.mode === 'pinned' || g.mode === 'trapped' || g.mode === 'vanish' || g.mode === 'hunt' || g.mode === 'attack' || g.staggerT > 0) {
      for (var ci = 0; ci < list.length; ci++) list[ci].warn = false;
      return;
    }
    var dom = domain(state, ctx);
    if (suppressedBy(state, dom) || candleActive(state) || state.cloakT > 0 || state.hiding) {
      for (var ci2 = 0; ci2 < list.length; ci2++) { list[ci2].t = Math.max(0, (list[ci2].t || 0) - dt * 2); list[ci2].warn = false; }
      return;
    }
    var tf = terrorInfo(state);
    var f = facing(state, ctx);
    var dP = f.d;
    for (var i = 0; i < list.length; i++) {
      var r = list[i];
      if (r.disabled) { r.warn = false; r.t = 0; continue; }
      r.warn = false;
      var rad = 320 * Math.min(1.45, tf.rangeMul);
      if (r.id === 'no_sprint') {
        if (ctx.sprinting && dP < rad && state.eyeLevel === 0) {
          r.warn = true; r.t = (r.t || 0) + dt;
          if (r.t >= 1.1 / tf.triggerMul) {
            r.t = 0;
            if (ui && ui.toast) ui.toast('触犯附加规律【禁奔跑】——疾跑脚步声引来了厉鬼追杀！');
            startHunt(state, ctx, ui, HUNT_TIME);
            return;
          }
        } else r.t = Math.max(0, (r.t || 0) - dt * 1.6);
      } else if (r.id === 'no_light') {
        if (ctx.flashOn && f.inCone && dP < rad && state.eyeLevel === 0) {
          r.warn = true; r.t = (r.t || 0) + dt;
          if (r.t >= 1.2 / tf.triggerMul) {
            r.t = 0;
            if (ui && ui.toast) ui.toast('触犯附加规律【熄灯律】——手电光照射激怒了厉鬼！');
            startHunt(state, ctx, ui, HUNT_TIME);
            return;
          }
        } else r.t = Math.max(0, (r.t || 0) - dt * 1.6);
      } else if (r.id === 'no_door') {
        if (ctx.acted && dP < 300 * Math.min(1.45, tf.rangeMul) && state.eyeLevel === 0) {
          r.warn = true;
          if (ui && ui.toast) ui.toast('触犯附加规律【忌动声】——近身操作声响惊动了厉鬼！');
          startHunt(state, ctx, ui, HUNT_TIME);
          return;
        }
      } else if (r.id === 'no_still') {
        if (!ctx.moving && dP < 300 * Math.min(1.45, tf.rangeMul) && state.eyeLevel === 0) {
          r.warn = true; r.t = (r.t || 0) + dt;
          if (r.t >= 2.8 / tf.triggerMul) {
            r.t = 0;
            if (ui && ui.toast) ui.toast('触犯附加规律【莫驻足】——原地停顿过久触发厉鬼追杀！');
            startHunt(state, ctx, ui, HUNT_TIME);
            return;
          }
        } else r.t = Math.max(0, (r.t || 0) - dt * 2.0);
      } else if (r.id === 'no_eye_stare') {
        if (f.inCone && dP < rad && state.eyeLevel === 0) {
          r.warn = true; r.t = (r.t || 0) + dt;
          state.lastErosionCause = 'sub_rule_stare';
          state.erosion = Math.min(100, state.erosion + 4.2 * tf.triggerMul * dt);
          if (guardErosionDeath(state, 'revive', ui, { cause: 'sub_rule_stare', killer: state.ghostKind })) return;
          if (r.t >= 2.4 / tf.triggerMul) {
            r.t = 0;
            if (ui && ui.toast) ui.toast('触犯附加规律【忌对目】——肉眼直视触发追杀！');
            startHunt(state, ctx, ui, HUNT_TIME);
            return;
          }
        } else r.t = Math.max(0, (r.t || 0) - dt * 1.8);
      } else if (r.id === 'no_back') {
        if (f.behind && dP < 240 * Math.min(1.45, tf.rangeMul) && state.eyeLevel === 0) {
          r.warn = true; r.t = (r.t || 0) + dt;
          if (r.t >= 1.6 / tf.triggerMul) {
            r.t = 0;
            if (ui && ui.toast) ui.toast('触犯附加规律【忌露背】——背对厉鬼过久引来袭杀！');
            startHunt(state, ctx, ui, HUNT_TIME);
            return;
          }
        } else r.t = Math.max(0, (r.t || 0) - dt * 1.8);
      }
    }
  }

  // ---------- 每帧 ----------
  function tick(state, dt, ctx, ui) {
    if (state.ended) return;
    state.t += dt;
    if (state.pendingNext) { awakenNextGhost(state, ctx, ui); if (state.ended) return; }
    if (state.knifeSwingT > 0) state.knifeSwingT = Math.max(0, state.knifeSwingT - dt);
    if (state.knifeCd > 0) state.knifeCd = Math.max(0, state.knifeCd - dt);
    if (state.blinkCd > 0) state.blinkCd = Math.max(0, state.blinkCd - dt);
    if (state.subGhostCd > 0) state.subGhostCd = Math.max(0, state.subGhostCd - dt);
    if (state.powerBoostT > 0) state.powerBoostT = Math.max(0, state.powerBoostT - dt);
    if (state.darkCoverT > 0) state.darkCoverT = Math.max(0, state.darkCoverT - dt);
    if (state.wetFeetT > 0) state.wetFeetT = Math.max(0, state.wetFeetT - dt);
    if (state.primaryRuleDisabledT > 0) state.primaryRuleDisabledT = Math.max(0, state.primaryRuleDisabledT - dt);
    if (state.itemUseFx) {
      state.itemUseFx.t -= dt;
      if (state.itemUseFx.t <= 0) state.itemUseFx = null;
    }
    if (state.chaidaoSlashFx) {
      state.chaidaoSlashFx.t -= dt;
      if (state.chaidaoSlashFx.t <= 0) state.chaidaoSlashFx = null;
    }
    // 玩家走过留下的脚印媒介（供柴刀鬼踩中生成虚影劈斩；按 C 蹲伏潜行可避免留下干燥脚印；踩水洼湿鞋会留下持续更久的湿脚印）
    if (ctx && ctx.player) {
      var pt = state.playerTrail || (state.playerTrail = []);
      for (var pti = pt.length - 1; pti >= 0; pti--) {
        pt[pti].t -= dt;
        if (pt[pti].t <= 0) pt.splice(pti, 1);
      }
      if (ctx.moving && !state.hiding && (!ctx.crouching || state.wetFeetT > 0)) {
        var plNow = ctx.player;
        var lastFp = state.lastPlayerFp;
        var gapFp = state.wetFeetT > 0 ? 36 : 48;
        if (!lastFp || dist(plNow.x, plNow.y, lastFp.x, lastFp.y) >= gapFp) {
          var lifeFp = state.wetFeetT > 0 ? 44 : 26;
          pt.push({ x: plNow.x, y: plNow.y, t: lifeFp, maxT: lifeFp, wet: state.wetFeetT > 0 });
          if (pt.length > 18) pt.shift();
          state.lastPlayerFp = { x: plNow.x, y: plNow.y };
        }
      }
    }
    if (state.hiding) {
      state.hideBreath = Math.max(0, (state.hideBreath == null ? 100 : state.hideBreath) - 13 * dt);
      var hg = state.ghost, hp0 = ctx && ctx.player;
      if (ctx && ctx.flashOn && hg && hp0 && hg.mode !== 'pinned' && hg.mode !== 'trapped' && hg.mode !== 'vanish' && dist(hg.x, hg.y, hp0.x, hp0.y) < 185) {
        exitHide(state, ui, '柜子里没关手电！漏出的光束把厉鬼直接引到了柜门前！');
        startHunt(state, ctx, ui, HUNT_TIME * 0.8);
      } else if (state.hideBreath <= 0) {
        exitHide(state, ui, '憋气到了极限——你猛地喘出一口气，被迫推开了柜门！');
        if (ui && ui.sfx) ui.sfx('pre_kesou');
      }
    } else {
      state.hideBreath = Math.min(100, (state.hideBreath == null ? 100 : state.hideBreath) + 22 * dt);
    }
    if (hasOwnedGhost(state, 'blood') && state.hp > 0 && state.hp < (state.maxHp || 100) && state.ghost && state.ghost.mode !== 'hunt' && state.ghost.mode !== 'attack') {
      state.hp = Math.min(state.maxHp || 100, state.hp + 1.6 * dt);
    }
    // 黄金盒扣下去要按住 BOX_HOLD 秒：期间它得一直被钉住 / 被鬼域定死，你也得贴在跟前；它一挣开这盒就白扣
    if (state.boxCharge > 0 && !state.ended) {
      var gbx = state.ghost, pbx = ctx.player;
      var dbx = Math.sqrt((gbx.x - pbx.x) * (gbx.x - pbx.x) + (gbx.y - pbx.y) * (gbx.y - pbx.y));
      var boxHeld = (state.boxBy === 'domain')
        ? (gbx.mode === 'trapped' && dbx <= EYE_LEVELS[3].radius + 16)
        : (gbx.mode === 'pinned' && dbx < BOX_RANGE + 14);
      if (boxHeld && state.items.box > 0) {
        state.boxCharge -= dt;
        if (state.boxCharge <= 0) {
          state.boxCharge = 0;
          state.items.box--;
          var bxGrade = state.erosion <= GRADE_S ? 'S' : state.erosion <= GRADE_A ? 'A' : 'B';
          end(state, 'capture', ui, { grade: bxGrade, by: state.boxBy, reward: '获得：拼图碎片【' + (FRAG[state.ghostKind] || '影') + '·残】' });
          return;
        }
      } else {
        state.boxCharge = 0; state.boxBy = '';
        if (ui && ui.toast) ui.toast('盒子扣了个空——它挣开了。');
        if (ui && ui.sfx) ui.sfx('vanish');
      }
    }

    // 守夜单：撑到天亮（期间每 22 秒爆发一次灵异潮汐，把厉鬼引向玩家当前区域，避免站角落挂机）
    if (state.mission === 'hold' && state.holdT > 0) {
      state.holdT -= dt;
      if (state.holdT <= 0) { state.holdT = 0; end(state, 'settle', ui, { held: true }); return; }
      if (state.holdWaveT > 0) {
        state.holdWaveT -= dt;
        if (state.holdWaveT <= 0) {
          state.holdWaveT = 22;
          if (ui && ui.sfx) ui.sfx('creak');
          if (ui && ui.shake) ui.shake(3, 0.35);
          if (ui && ui.toast) ui.toast('灵异潮汐翻涌——鬼域异动，它正在向你的方向搜寻！');
          var hg = state.ghost;
          if (hg && hg.mode !== 'pinned' && hg.mode !== 'trapped' && hg.mode !== 'vanish' && state.cloakT <= 0) {
            state.decoyX = ctx.player.x; state.decoyY = ctx.player.y; state.decoyT = Math.max(state.decoyT || 0, 3.5);
          }
        }
      }
    }
    if (state.ghost.freeT > 0) state.ghost.freeT = Math.max(0, state.ghost.freeT - dt);
    if (state.ghost.charmedT > 0) state.ghost.charmedT = Math.max(0, state.ghost.charmedT - dt);
    // 八音盒：曲子里侵蚀锁 99（不涨死）；曲子放完 → 索命（除非这期间已经通关、用了 7/8 层重启、或替死娃娃）
    if (state.musicT > 0) {
      state.musicT = Math.max(0, state.musicT - dt);
      if (state.erosion >= 100) state.erosion = 99;
      if (state.musicT <= 0 && !state.flags.rewound && !state.ended) {
        state.hp = 0;
        end(state, 'devoured', ui, { curse: true, cause: 'music_curse', killer: state.ghostKind });
        return;
      }
    }
    // 黄岗村：咳嗽声——咳的时候你动了/出手了，它就循声过来
    if (state.coughT > 0) {
      state.coughT -= dt;
      if (ctx.moving || ctx.acted) {
        state.coughT = 0;
        var cg = state.ghost;
        if (cg.mode !== 'pinned' && cg.mode !== 'trapped' && cg.mode !== 'vanish') {
          state.decoyX = ctx.player.x; state.decoyY = ctx.player.y; state.decoyT = 3.0;
          cg.staggerT = 0; cg.calmT = 0;
        }
        if (ui && ui.toast) ui.toast('它听见了。');
      }
    }
    // 回收单：那件东西被拿走之后过一会儿，楼里就静下来了
    if (state.flags.rootDoneT > 0) {
      state.flags.rootDoneT -= dt;
      if (state.flags.rootDoneT <= 0) { state.flags.rootDoneT = 0; end(state, 'settle', ui, {}); return; }
    }
    // 睁着鬼眼、正面近距离持续观察 2.0 秒 → 记下 1 条观察凭据（不再白盯 0.8 秒直接秒懂全部规律）
    if (!state.understood && !state.flags.lookInsight && state.eyeHeld && state.eyeLevel >= 1 && !eyeStopPrev(state)) {
      var lg = state.ghost, lp = ctx.player;
      var ldx = lg.x - lp.x, ldy = lg.y - lp.y, ld = Math.sqrt(ldx * ldx + ldy * ldy) || 1;
      var lax = Math.cos(state.aim), lay = Math.sin(state.aim);
      var lcos = (ldx * lax + ldy * lay) / ld;
      var lrange = state.eyeLevel >= 3 ? 240 : (state.eyeLevel === 2 ? EYE_LEVELS[2].radius : 150);
      var lseen = lcos > 0.25 && ld <= lrange && lg.mode !== 'vanish' && (!ctx.los || ctx.los(lp.x, lp.y, lg.x, lg.y));
      if (lseen) {
        state.lookT = (state.lookT || 0) + dt;
        if (state.lookT >= 2.0) {
          state.lookT = 0;
          state.flags.lookInsight = true;
          gainInsight(state, ctx, ui, 1, '鬼眼近距离看清了它的行动规律');
        }
      } else {
        state.lookT = 0;
      }
    }

    // 记住“睁开这只眼睛之前的那一刻”——七层「回溯自身」就是回到这里（位置 / 侵蚀 / 手里的东西）
    if (state.eyeHeld && !state.flags.eyeStart) {
      var esItems = {};
      for (var esi in state.items) esItems[esi] = state.items[esi];
      state.flags.eyeStart = {
        t: state.t, x: ctx.player.x, y: ctx.player.y, erosion: state.erosion, hp: state.hp, fuse: state.candleFuel,
        aim: state.aim, items: esItems
      };
    } else if (!state.eyeHeld && state.ctrlT <= 0 && !state.eyeLockT) {
      state.flags.eyeStart = null;
    }
    // 鬼眼
    if (state.eyeLockT > 0) {            // 用了七 / 八层重启之后：鬼眼要闭一会儿才能再睁
      state.eyeLockT = Math.max(0, state.eyeLockT - dt);
      if (state.eyeHeld) { state.eyeHeld = false; state.eyeHoldT = 0; state.eyeLevel = 0; state.eyeFixed = false; state.eyeFixedLv = 0; }
    }
    state.ctrlT = 0; state.ctrlLv = 0;
    var prevEyeLv = state.eyeLevel;
    if (state.eyeHeld) {
      if (state.eyeFixed) {
        // 锁层：层数固定，不随时间继续加深；侵蚀照常按所选那层扣。
        state.eyeLevel = Math.min(state.eyeMax || 3, state.eyeFixedLv || 1);
      } else {
        state.eyeHoldT += dt;
        var lv = state.eyeHoldT >= LEVEL8_T ? 8 : state.eyeHoldT >= LEVEL7_T ? 7 : state.eyeHoldT >= LEVEL6_T ? 6 : state.eyeHoldT >= LEVEL5_T ? 5 : state.eyeHoldT >= LEVEL4_T ? 4 : state.eyeHoldT >= LEVEL3_T ? 3 : state.eyeHoldT >= LEVEL2_T ? 2 : 1;
        if (lv > state.eyeMax) lv = state.eyeMax;        // 没死机：最多三层
        if (lv > state.eyeLevel) {
          state.eyeLevel = lv; ui.sfx('eye_up');
          if (lv >= 5) {
            if (ui && ui.flash) ui.flash('gold');
            if (ui && ui.toast) ui.toast(['', '', '', '', '',
              '五层鬼域·送走——看透规律即可将域内 C/B 级厉鬼放逐。',
              '六层鬼域·静止——周遭瞬间凝滞（启层侵蚀 +' + STATIC_OPEN_COST + '%，A/S 级即将挣脱）。',
              '七层鬼域·重启自身——按 R 仅倒回自身状态（不返还道具）。',
              '八层鬼域·大重启——按 R 将整片区域倒回六十秒前（因果同步还原）。'
            ][lv] || '鬼域已叠至高层。');
          }
        }
      }
      // 刚跨入六层静止鬼域：扣除一次性启层侵蚀代价并重置挣脱计时
      if (state.eyeLevel >= 6 && prevEyeLv < 6) {
        state.staticT = 0;
        state.flags.staticBroke = false;
        state.lastErosionCause = 'static_open';
        state.erosion = Math.min(100, state.erosion + STATIC_OPEN_COST);
        if (guardErosionDeath(state, 'revive', ui, { cause: 'static_open' })) return;
      }
      // 每秒侵蚀严格按当前档位实时扣除（不再有 5 秒免费免侵蚀盾），同时将双鬼平衡推向鬼眼侧（+）
      state.lastErosionCause = 'eye_drain';
      state.lastErosionEyeLv = state.eyeLevel;
      var edr = eyeDrain(state);
      state.erosion += edr * dt;
      state.balance = Math.min(100, (state.balance || 0) + edr * 0.45 * dt);
      if (state.flags && Math.abs(state.balance) > 30) state.flags.balancedActive = false;
    } else {
      state.staticT = 0;
      state.flags.staticBroke = false;
      state.erosion = Math.max(MIN_EROSION, state.erosion - REGEN * dt);
      if (state.balance > 0) state.balance = Math.max(0, state.balance - 5 * dt);
      else if (state.balance < 0) state.balance = Math.min(0, state.balance + 5 * dt);
    }
    if (state.eyeLevel < 6) { state.staticT = 0; state.flags.staticBroke = false; }
    // 六层起「静止鬼域」：C/B 级完全静止；A/S 级大幅迟滞（0.18×），A 级 5.5 秒 / S 级 4.5 秒后强行破开静止并反噬追杀
    var highDiff = cfgDiffLv(state.diff) >= 3;
    var eyeStatic = state.eyeLevel >= 6 && !state.flags.staticBroke;
    if (eyeStatic && highDiff) {
      state.staticT = (state.staticT || 0) + dt;
      if (state.staticT >= staticResistLimit(state)) {
        state.flags.staticBroke = true;
        eyeStatic = false;
        state.lastErosionCause = 'static_break';
        state.erosion = Math.min(100, state.erosion + 4);
        if (ui && ui.toast) ui.toast(state.diff === 'S' ? 'S 级厉鬼硬生生撕开了静止鬼域！' : 'A 级厉鬼挣脱了静止压制，开始追杀！');
        if (ui && ui.shake) ui.shake(6, 0.45);
        if (ui && ui.flash) ui.flash('blood');
        var gsb = state.ghost;
        if (gsb && gsb.mode !== 'pinned' && gsb.mode !== 'vanish') {
          gsb.staggerT = 0; gsb.trapT = 0; gsb.calmT = 0; gsb.freeT = Math.max(gsb.freeT || 0, 4.0);
          startHunt(state, ctx, ui, HUNT_TIME);
        }
        if (guardErosionDeath(state, 'revive', ui, { cause: 'static_break', killer: state.ghostKind })) return;
      }
    }
    var eyeStop = eyeStatic;

    // ---- 5 层「送走」（自动）：只对 A 级以下（C / B 级）有效——看透规律、它就在收拢的域里 → 直接送走 ----
    if (state.eyeLevel >= 5) {
      var dm6 = domain(state, ctx);
      if (!state.flags.sentTry && state.understood && cfgDiffLv(state.diff) <= 2) {
        if (dm6.inside) { state.flags.sentTry = true; end(state, 'banish', ui, { sent: true }); return; }
      }
      // 送不走的（A / S 级）：反噬——侵蚀 +18、破域挣脱并立刻追杀。每趟只咬一次
      if (!state.flags.sentBite && cfgDiffLv(state.diff) >= 3 && dm6.inside) {
        state.flags.sentBite = true;
        state.lastErosionCause = 'sent_bite';
        state.erosion = Math.min(100, state.erosion + 18);
        if (ui && ui.toast) ui.toast('……送不走。');
        var gs6 = state.ghost;
        if (gs6.mode !== 'pinned' && gs6.mode !== 'vanish') {
          gs6.mode = 'idle'; gs6.staggerT = 0; gs6.calmT = 0; gs6.freeT = Math.max(gs6.freeT || 0, 4.0);
          startHunt(state, ctx, ui, HUNT_TIME);
        }
      }
    }
    // 每 0.5 秒记一个快照（位置 / 侵蚀 / 鬼在哪 / 手里的东西），给 7、8 层回溯用；最多留 75 秒
    state.histAcc = (state.histAcc || 0) + dt;
    if (state.histAcc >= 0.5) {
      state.histAcc = 0;
      if (!state.hist) state.hist = [];
      var snapItems = {};
      for (var hik in state.items) snapItems[hik] = state.items[hik];
      var pickTaken = [];
      if (ctx.ents) for (var pei = 0; pei < ctx.ents.length; pei++) {
        var pee = ctx.ents[pei];
        if (pee && pee.id && pee.taken && pee.use && /^(relic:|recover:|root:|pick:)/.test(String(pee.use))) pickTaken.push(pee.id);
      }
      state.hist.push({
        t: state.t, x: ctx.player.x, y: ctx.player.y, erosion: state.erosion, hp: state.hp, gx: state.ghost.x, gy: state.ghost.y,
        aim: state.aim, items: snapItems, fuse: state.candleFuel, severed: state.ghost.severed || 0,
        taken: pickTaken, relics: (state.relics || []).slice(),
        npcs: (ctx.npcs || []).map(function (nn) { return { who: nn.who, x: nn.x, y: nn.y, dead: !!nn.dead, follow: !!nn.follow, _t: nn._t || 0, ghostKilled: !!nn.ghostKilled, inspected: !!nn.inspected }; })
      });
      if (state.hist.length > 150) state.hist.shift();
    }

    // 红鬼烛（停时里火也定住了，不烧）
    if (state.candleOn && !eyeStop) {
      state.candleFuel -= candleRate(state, ctx) * dt;
      if (state.candleFuel <= 0) {
        state.candleFuel = 0;
        state.candleOn = false;
        ui.sfx('eye_off');
      }
    }
    if (state.nailFxT > 0) state.nailFxT = Math.max(0, state.nailFxT - dt);
    if (state.candleWardT > 0) state.candleWardT = Math.max(0, state.candleWardT - dt);
    if (state.knifeFxT > 0) state.knifeFxT = Math.max(0, state.knifeFxT - dt);
    if (state.whiteFxT > 0) state.whiteFxT = Math.max(0, state.whiteFxT - dt);
    if (state.mediumSlashFx) {
      state.mediumSlashFx.t -= dt;
      if (state.mediumSlashFx.t <= 0) state.mediumSlashFx = null;
    }
    // 厉鬼留下的灵异媒介（脚印 / 残影）：持柴刀时可见，挥刀斩中媒介可隔空触发柴刀必中肢解
    if (!eyeStop && state.ghost) {
      var gt = state.ghostTrail || (state.ghostTrail = []);
      for (var gti = gt.length - 1; gti >= 0; gti--) {
        gt[gti].t -= dt;
        if (gt[gti].t <= 0) gt.splice(gti, 1);
      }
      var ggT = state.ghost;
      if (ggT.mode !== 'pinned' && ggT.mode !== 'vanish' && (ggT.x || ggT.y)) {
        var lastTr = gt.length ? gt[gt.length - 1] : null;
        if (!lastTr || dist(ggT.x, ggT.y, lastTr.x, lastTr.y) >= 56) {
          gt.push({ x: ggT.x, y: ggT.y, t: 28, maxT: 28, kind: state.ghostKind });
          if (gt.length > 10) gt.shift();
        }
      }
    }

    // 鬼域收拢（时间点按难度：state.escalate）+ 随时间递增的恐怖度阶段（terrorStage 0→4）——停时里也停住
    var stage = 0;
    var escT = state.escalate || ESCALATE;
    if (!eyeStop) {
      for (var i = 0; i < escT.length; i++) if ((state.t - (state.ghostT0 || 0)) >= escT[i]) stage = i + 1;
      if (stage > state.escal) {
        state.escal = stage;
        ui.sfx('creak');
        ui.shake(3, 0.5);
        // A / S 级「翻脸」：收拢到第二阶段起它更快（S 级还会挣钉）
        if (stage >= 2 && diffOf(state).rage && !state.flags.rageOn) {
          state.flags.rageOn = true;
          if (ui && ui.toast) ui.toast(state.diff === 'S' ? '它不装了。' : '它翻脸了。');
          ui.shake(5, 0.55);
        }
      }
      var tfNow = terrorInfo(state);
      if (tfNow.stage > (state.terrorStage || 0)) {
        state.terrorStage = tfNow.stage;
        if (ui && ui.sfx) ui.sfx('creak');
        if (ui && ui.shake) ui.shake(2.6 + tfNow.stage * 0.5, 0.4);
        if (ui && ui.toast) ui.toast('【恐怖升级 · Lv.' + tfNow.stage + ' ' + tfNow.name + '】时间拖延令厉鬼越发凶戾——杀人规律更易触发、覆盖范围扩大！');
      }
    }

    // 副本的怪毛病：广播 / 铃 / 末班车
    var scn = sceneOf(state);
    if (!eyeStop && scn.twist && scn.twist !== 'elevator' && scn.twist !== 'cold') {
      state.twistT -= dt;
      if (state.twistT <= 0) {
        var gg = state.ghost;
        var freeGhost = gg.mode !== 'pinned' && gg.mode !== 'trapped' && gg.mode !== 'vanish' && gg.mode !== 'hunt' && gg.mode !== 'attack';
        if (scn.twist === 'broadcast') {
          state.twistT = 16 + Math.random() * 8;
          if (ui && ui.toast) ui.toast('医院的广播响了一声：「请……到……。」');
          if (freeGhost) gg.staggerT = Math.max(gg.staggerT || 0, 1.2);
        } else if (scn.twist === 'train') {
          state.twistT = 22 + Math.random() * 8;
          if (ui && ui.toast) ui.toast('隧道里灌进来一股风——末班车进站了。');
          ui.shake(3, 0.5);
          if (freeGhost) gg.staggerT = Math.max(gg.staggerT || 0, 0.8);
        } else if (scn.twist === 'cough') {
          state.twistT = 16 + Math.random() * 8;
          if (ui && ui.toast) ui.toast('村子深处传来两声咳嗽。');
          state.coughT = 2.4;
        } else if (scn.twist === 'bell') {
          state.twistT = 18 + Math.random() * 8;
          if (ui && ui.toast) ui.toast('下课铃响了。');
          if (freeGhost) {
            // 它被铃声叫走了：朝远处铃响的方向挪一会儿
            var p0 = ctx.player;
            var ang = Math.atan2(gg.y - p0.y, gg.x - p0.x) || 0.7;
            state.decoyX = Math.max(60, Math.min(worldMaxX() - 20, p0.x + Math.cos(ang) * 300));
            state.decoyY = Math.max(60, Math.min(worldMaxY() - 20, p0.y + Math.sin(ang) * 300));
            state.decoyT = 2.4;
          }
        }
      }
    }

    // S 级「挣钉」：钉住满 5 秒还没扣盒，它会自己挣开（一趟一次；挣开后再钉时间 ×0.7）
    if (!eyeStop && diffOf(state).breakPin && !state.flags.brokePin && state.ghost.mode === 'pinned' && state.flags.pinStart != null && (state.t - state.flags.pinStart) >= S_PIN_BREAK) {
      state.flags.brokePin = true;
      state.flags.pinWeak = true;
      var gb = state.ghost;
      gb.mode = 'idle'; gb.pinT = 0; gb.staggerT = 0; gb.calmT = 0;
      state.lastErosionCause = 'pin_break';
      state.erosion = Math.min(100, state.erosion + 4);
      if (ui && ui.toast) ui.toast('钉子松了——它挣开了。');
      ui.shake(5, 0.4);
      startHunt(state, ctx, ui, 6);
    }

    if (state.erosion >= 100) {
      if (state.musicT > 0) { state.erosion = 99; }
      else {
        state.erosion = 100;
        end(state, 'revive', ui, {});
        return;
      }
    }

    if (state.revealT > 0 && !eyeStop) state.revealT = Math.max(0, state.revealT - dt);
    if (!eyeStop) {
      omensStep(state, dt, ctx, ui);
      if (state.ended) return;
      if (state.cloakT > 0 || state.hiding) {
        // 血衣或躲藏柜内屏息：常规状态它找不到你（若已处于追杀，huntStep 会以 3 倍速脱战）
        if (state.cloakT > 0) {
          state.cloakT = Math.max(0, state.cloakT - dt);
          if (state.ghost.mode === 'hunt' || state.ghost.mode === 'attack') { state.ghost.mode = 'idle'; state.ghost.huntT = 0; state.ghost.huntLoseT = 0; }
          if (state.ghost.mode !== 'pinned' && state.ghost.mode !== 'trapped') { state.ghost.mode = 'idle'; state.ghost.calmT = Math.max(state.ghost.calmT || 0, 0.4); }
        } else {
          if (state.ghost.mode === 'hunt') {
            ghostStep(state, dt, ctx, ui);
            if (state.ended) return;
          } else if (state.ghost.mode !== 'pinned' && state.ghost.mode !== 'trapped' && state.ghost.mode !== 'vanish') {
            state.ghost.mode = 'idle';
          }
        }
      } else if (state.decoyT > 0) {
        // 铜钱：它被引去查看
        state.decoyT = Math.max(0, state.decoyT - dt);
        ghostLure(state, dt, ctx);
      } else {
        ghostStep(state, dt, ctx, ui);
        if (state.ended) return;
        subRulesStep(state, dt, ctx, ui);
        if (state.ended) return;
      }
      // 鬼杀鬼 · 群鬼副本或白鬼烛期间，另一只潜伏厉鬼游荡并可与主厉鬼发生规律对撞死机
      var hasSecond = (state.ghostKinds && state.ghostIndex < state.ghostKinds.length - 1) || (state.whiteFxT > 0);
      if (hasSecond) {
        if (!state.clashGhost) {
          var nextK2 = (state.ghostKinds && state.ghostKinds[state.ghostIndex + 1]) || GHOST_KINDS[(GHOST_KINDS.indexOf(state.ghostKind) + 3) % GHOST_KINDS.length];
          var mcs = ctx.mannequins || [];
          var spC = mcs.length ? mcs[Math.floor(Math.random() * mcs.length)] : { x: (ctx.player.x + 360), y: Math.max(120, ctx.player.y - 260) };
          state.clashGhost = { kind: nextK2, x: spC.x, y: spC.y, tx: spC.x, ty: spC.y, active: true, cd: 0 };
        }
        var cg2 = state.clashGhost;
        if (cg2.cd > 0) { cg2.cd = Math.max(0, cg2.cd - dt); if (cg2.cd <= 0) cg2.active = true; }
        if (cg2.active) {
          var gdx2 = (state.whiteFxT > 0 ? ctx.player.x : state.ghost.x) - cg2.x;
          var gdy2 = (state.whiteFxT > 0 ? ctx.player.y : state.ghost.y) - cg2.y;
          var gd2 = Math.sqrt(gdx2 * gdx2 + gdy2 * gdy2) || 1;
          var csp = (state.whiteFxT > 0 ? 78 : 34) * dt;
          cg2.x = Math.max(40, Math.min(worldMaxX(), cg2.x + (gdx2 / gd2) * csp));
          cg2.y = Math.max(40, Math.min(worldMaxY(), cg2.y + (gdy2 / gd2) * csp));
          tryGhostClash(state, ctx, ui);
        }
      }
      // 可反锁房门阻挡非无实体厉鬼（拖延 4.5 秒，撞门声 3D 空间回响）
      if (ctx.doors && ctx.doors.length && state.ghost && !(GHOSTS[state.ghostKind] && GHOSTS[state.ghostKind].bodiless)) {
        var gd0 = state.ghost;
        if (gd0.mode !== 'pinned' && gd0.mode !== 'trapped' && gd0.mode !== 'vanish') {
          for (var dli = 0; dli < ctx.doors.length; dli++) {
            var ld0 = ctx.doors[dli];
            if (!ld0 || !ld0.locked || ld0.open) continue;
            if (dist(gd0.x, gd0.y, ld0.x, ld0.y) < 46) {
              ld0.lockHp = (ld0.lockHp == null ? 4.5 : ld0.lockHp) - dt;
              ld0.slamCd = (ld0.slamCd || 0) - dt;
              // 把厉鬼暂时挡在门板外侧
              var pdx0 = gd0.x - ld0.x, pdy0 = gd0.y - ld0.y, pdl0 = Math.sqrt(pdx0 * pdx0 + pdy0 * pdy0) || 1;
              gd0.x = ld0.x + (pdx0 / pdl0) * 48;
              gd0.y = ld0.y + (pdy0 / pdl0) * 48;
              if (ld0.slamCd <= 0) {
                ld0.slamCd = 0.88;
                if (ui && ui.sfx) ui.sfx('knock', ld0.x, ld0.y);
                if (ui && ui.shake) ui.shake(2.6, 0.22);
              }
              if (ld0.lockHp <= 0) {
                ld0.locked = false; ld0.lockHp = 0;
                if (ctx.setDoor) ctx.setDoor(ld0, true); else ld0.open = true;
                if (ui && ui.sfx) ui.sfx('creak', ld0.x, ld0.y);
                if (ui && ui.toast) ui.toast('反锁的房门被厉鬼硬生生撞开了！');
              }
              break;
            }
          }
        }
      }
      npcStep(state, dt, ctx);
      npcDeaths(state, dt, ctx, ui);
    } else if (highDiff && state.cloakT <= 0 && state.decoyT <= 0) {
      // A/S 级厉鬼无法被七层静止完全冻死：由 ghostTimeScale(state) 压至 0.18× 缓缓逼近
      ghostStep(state, dt, ctx, ui);
      if (state.ended) return;
    }

    // 鬼域 / 鬼打墙（无声切换，只留一点音效）
    var dom2 = inGhostDomain(state, ctx);
    if (dom2 !== state.disorient) {
      state.disorient = dom2;
      if (dom2) ui.sfx('whisper');
    }
  }

  // ---------- 鬼眼开关 ----------
  // 新操作：长按 Q 打开选层轮盘，松开后把鬼眼直接固定到选中的层数；点按 Q 闭眼。
  // 下面的 setEyeHold 保留为旧的“按住逐层加深”引擎接口（旧规则测试仍会使用）。
  function openEyeAt(state, level, ui) {
    if (!state || state.ended) return false;
    if ((state.eyeMax || 0) <= 0) {
      if (ui && ui.toast) ui.toast('你目前仍是普通人，尚未驾驭「鬼眼」——先在鬼邮局攒功勋驾驭厉鬼。');
      return false;
    }
    if (state.eyeLockT > 0) {
      if (ui && ui.toast) ui.toast('鬼眼还在回气，再等 ' + Math.ceil(state.eyeLockT) + ' 秒。');
      return false;
    }
    var maxLv = Math.min(8, Math.max(1, state.eyeMax));
    var lv = Math.max(1, Math.min(maxLv, level | 0));
    var prevLv = state.eyeLevel || 0;
    var sameActive = !!(state.eyeHeld && state.eyeFixed && state.eyeLevel === lv);
    state.eyeHeld = true;
    state.eyeFixed = true;
    state.eyeFixedLv = lv;
    state.eyeHoldT = 0;
    state.eyeLevel = lv;
    state.ctrlT = 0; state.ctrlLv = 0;
    if (!sameActive) {
      if (ui && ui.sfx) ui.sfx('eye_up');
      if (lv >= 6 && prevLv < 6) {
        state.staticT = 0;
        state.flags.staticBroke = false;
        state.lastErosionCause = 'static_open';
        state.erosion = Math.min(100, state.erosion + STATIC_OPEN_COST);
        guardErosionDeath(state, 'revive', ui, { cause: 'static_open' });
      }
      if (lv < 6) { state.staticT = 0; state.flags.staticBroke = false; }
      if (lv >= 5 && !state.ended) {
        if (ui && ui.flash) ui.flash('gold');
        if (ui && ui.toast) ui.toast(['', '', '', '', '',
          '五层鬼域·送走——看透规律即可将域内 C/B 级厉鬼放逐。',
          '六层鬼域·静止——周遭瞬间凝滞（启层侵蚀 +' + STATIC_OPEN_COST + '%，A/S 级即将挣脱）。',
          '七层鬼域·重启自身——按 R 仅倒回自身状态（不返还道具）。',
          '八层鬼域·大重启——按 R 将整片区域倒回六十秒前（因果同步还原）。'
        ][lv] || '鬼域已叠至高层。');
      }
    }
    return true;
  }

  // ===== 鬼眼叠加（游戏里按住 Q 用）=====
  // 开始叠：闭着就睁开第一只；已经睁着（松手锁住过）就接着往上叠（eyeHoldT 接到当前重数的阈值上）。
  function eyeStackStart(state, ui) {
    if (!state || state.ended) return false;
    if ((state.eyeMax || 0) <= 0) {
      if (ui && ui.toast) ui.toast('你目前仍是普通人，尚未驾驭「鬼眼」——先完成邮局送信攒功勋驾驭厉鬼。');
      return false;
    }
    if (state.eyeLockT > 0) {
      if (ui && ui.toast) ui.toast('鬼眼还在回气，再等 ' + Math.ceil(state.eyeLockT) + ' 秒。');
      return false;
    }
    if (state.eyeHeld && state.eyeLevel >= 1) {
      if (state.eyeFixed) {
        state.eyeFixed = false; state.eyeFixedLv = 0;
        state.eyeHoldT = state.eyeLevel >= 8 ? LEVEL8_T : state.eyeLevel >= 7 ? LEVEL7_T : state.eyeLevel >= 6 ? LEVEL6_T : state.eyeLevel >= 5 ? LEVEL5_T : state.eyeLevel >= 4 ? LEVEL4_T : state.eyeLevel >= 3 ? LEVEL3_T : state.eyeLevel >= 2 ? LEVEL2_T : 0;
      }
      return true;
    }
    if (state.eyeHeld) return true;
    state.eyeHeld = true; state.eyeFixed = false; state.eyeFixedLv = 0;
    state.eyeHoldT = 0; state.eyeLevel = 1;
    if (ui && ui.sfx) ui.sfx('eye_on');
    return true;
  }
  // 松手：停在当前叠出来的重数（眼睛还睁着，继续按这一重的速度扣侵蚀）；要继续叠再按住 Q，要全闭点按 Q。
  function eyeStackStop(state, ui) {
    if (!state || state.ended) return;
    if (!state.eyeHeld || state.eyeLevel < 1) return;
    state.eyeFixed = true; state.eyeFixedLv = state.eyeLevel;
  }

  function closeEye(state, ui) {
    if (!state || state.ended) return;
    if (!state.eyeHeld && state.eyeLevel <= 0) return;
    state.eyeHeld = false;
    state.eyeFixed = false;
    state.eyeFixedLv = 0;
    state.eyeHoldT = 0;
    state.eyeLevel = 0;
    state.ctrlT = 0;
    state.ctrlLv = 0;
    state.staticT = 0;
    if (state.flags) state.flags.staticBroke = false;
    if (ui && ui.sfx) ui.sfx('eye_off');
  }

  function setEyeHold(state, held, ui) {
    if (state.ended) return;
    if (held && (state.eyeMax || 0) <= 0) return;
    if (held && state.eyeLockT > 0) return;      // 用了七 / 八层回溯之后：鬼眼要先闭一会儿才能再睁
    if (state.eyeHeld === held) return;
    state.eyeHeld = held;
    state.eyeFixed = false; state.eyeFixedLv = 0;
    if (held) {
      state.eyeHoldT = 0;
      state.eyeLevel = 1;
      if (ui && ui.sfx) ui.sfx('eye_on');
    } else {
      state.eyeHoldT = 0;
      state.eyeLevel = 0;
      if (ui && ui.sfx) ui.sfx('eye_off');
    }
  }

  // ---------- 道具 ----------
  // 老旧柴刀：可重复使用；持刀时能看见鬼的“媒介”（本体媒介与地面脚印/残影媒介），劈中任意媒介＝隔空肢解厉鬼（削弱它），代价是九成血反噬。
  function knifeSwing(state, ctx, ui) {
    var p = ctx.player, g = state.ghost, kind = state.ghostKind;
    state.knifeSwingT = state.knifeSwingDur || 0.42;
    state.knifeCd = 0.46;
    state.knifeSwingSeq = (state.knifeSwingSeq || 0) + 1;
    if (ui && ui.sfx) ui.sfx('knife_swing');
    var f = facing(state, ctx);
    if (g.mode === 'vanish') { if (ui && ui.toast) ui.toast('……刀从影子里穿了过去。'); return; }
    var directHit = (f.d <= 108 && f.cos >= 0.12);
    var medHit = null, medIdx = -1;
    if (!directHit && state.ghostTrail && state.ghostTrail.length) {
      var ax = Math.cos(state.aim), ay = Math.sin(state.aim), bestD = 122;
      for (var mi = state.ghostTrail.length - 1; mi >= 0; mi--) {
        var m0 = state.ghostTrail[mi];
        var mdx = m0.x - p.x, mdy = m0.y - p.y, md = Math.sqrt(mdx * mdx + mdy * mdy) || 1;
        var mcos = (mdx * ax + mdy * ay) / md;
        if (md <= bestD && mcos >= 0.34) { bestD = md; medHit = m0; medIdx = mi; }
      }
    }
    if (!directHit && !medHit) {
      if (ui && ui.toast) ui.toast(f.d > 108 ? '太远了——靠近厉鬼或对准它留下的媒介脚印挥刀。' : '刀锋落空——朝它的媒介或脚印劈。');
      return;
    }
    if ((g.severed || 0) >= 3) { if (ui && ui.toast) ui.toast('它的媒介已经碎成三截，再砍只剩空壳。'); return; }
    if (medHit && medIdx >= 0) {
      state.ghostTrail.splice(medIdx, 1);
      state.mediumSlashFx = { x: medHit.x, y: medHit.y, gx: g.x, gy: g.y, t: 0.85, maxT: 0.85 };
    }
    g.severed = (g.severed || 0) + 1;
    state.flags.knife = (state.flags.knife || 0) + 1;
    // 柴刀肢解厉鬼拼图：优先永久斩断一条复合附加杀人规律使其彻底失灵；若附加规律已清空，则重创/永久斩断主杀人规律！
    var severedRuleMsg = '';
    var srList = state.subRules || [];
    var cutSub = null;
    for (var sri = 0; sri < srList.length; sri++) {
      if (!srList[sri].disabled) { cutSub = srList[sri]; break; }
    }
    if (cutSub) {
      cutSub.disabled = true;
      cutSub.t = 0;
      cutSub.warn = false;
      severedRuleMsg = '【附加规律「' + cutSub.name + '」已被斩断彻底失灵！】';
    } else if (g.severed >= 3) {
      state.primaryRuleSevered = true;
      severedRuleMsg = '【核心主规律已被彻底肢解失灵！】';
    } else {
      state.primaryRuleDisabledT = Math.max(state.primaryRuleDisabledT || 0, 18);
      severedRuleMsg = '【核心主规律被劈残失灵 18 秒！】';
    }
    // 柴刀肢解触发「厉鬼死机停摆」：第一刀死机 24 秒、第二刀 30 秒、第三刀 36 秒，彻底压制反扑并提供充裕装盒/喘息时间！
    var cutDeadlockT = g.severed === 1 ? 24 : (g.severed === 2 ? 30 : 36);
    g.staggerT = Math.max(g.staggerT || 0, cutDeadlockT);
    if (g.mode === 'hunt' || g.mode === 'attack') { g.mode = 'idle'; g.huntT = 0; g.huntLoseT = 0; g.preWarned = false; }
    state.knifeFxT = 0.62; state.knifeFx = { x: medHit ? medHit.x : g.x, y: medHit ? medHit.y : g.y, cut: g.severed, kind: kind, viaMedium: !!medHit };
    state.knifeHitSeq = (state.knifeHitSeq || 0) + 1;
    state.lastKnifeHit = { seq: state.knifeHitSeq, kind: kind, x: g.x, y: g.y, cut: g.severed, px: p.x, py: p.y, t: state.t, viaMedium: !!medHit };
    // 反噬：默认扣最大生命的九成；若左手正点燃红鬼烛，则优先由红鬼烛代扛（满额消耗 90% 烛身，自身无伤；若烛身不足 90%，则燃尽残烛并仅将溢出部分折算扣血）。剩余伤害再由鬼瓷分担 65%、八音盒锁血、替死娃娃替死。
    var needFrac = 0.9, candleAbsorbed = 0;
    if (candleActive(state)) {
      var curFuel = Math.max(0, state.candleFuel || 0);
      candleAbsorbed = Math.min(needFrac, curFuel);
      state.candleFuel = Math.max(0, curFuel - needFrac);
      if (state.candleFuel <= 0.0001) { state.candleFuel = 0; state.candleOn = false; }
      state.candleWardT = 0.85;
    }
    var remFrac = Math.max(0, needFrac - candleAbsorbed);
    var dmg = (state.maxHp || 100) * remFrac, porcelainHit = false, musicSaved = false;
    if (dmg > 0.001 && state.items && state.items.porcelain > 0) { state.items.porcelain--; dmg *= 0.35; porcelainHit = true; }
    state.hp = (state.hp === undefined ? 100 : state.hp) - dmg;
    if (dmg > 0.001 && state.musicT > 0) { musicSaved = true; state.hp = Math.max(1, state.hp); }
    if (ui) {
      if (ui.sfx) {
        ui.sfx('knife_cut');
        if (candleAbsorbed > 0) ui.sfx('ward');
        if (dmg > 0.001) ui.sfx('knife_backlash');
        if (porcelainHit) ui.sfx('item_porcelain');
      }
      ui.shake(dmg > 0.001 ? 8 : 4.5, dmg > 0.001 ? 0.55 : 0.32);
      ui.flash(dmg > 0.001 ? 'blood' : 'gold');
    }
    if (state.hp <= 0) { state.hp = 0; end(state, 'devoured', ui, { cause: 'knife', killer: kind, viaMedium: !!medHit }); return; }
    var learned = false;
    if (state.flags.knife >= 2 && !state.understood) { learnGhost(state, ctx, ui); learned = true; }
    if (ui && ui.toast) {
      var msg = medHit
        ? ('柴刀斩断厉鬼媒介脚印，目标陷入死机停摆 ' + cutDeadlockT + ' 秒（' + g.severed + '/3）！' + severedRuleMsg)
        : ('柴刀斩中媒介（' + g.severed + '/3），目标陷入死机停摆 ' + cutDeadlockT + ' 秒。' + severedRuleMsg);
      if (candleAbsorbed >= needFrac - 1e-6) {
        msg += '左手红鬼烛幽火暴涨，瞬烧九成烛身替你硬扛下了全部反噬（自身无伤）！';
      } else if (candleAbsorbed > 0) {
        msg += '红鬼烛燃尽残余 ' + Math.round(candleAbsorbed * 100) + '% 烛身抵消部分反噬，溢出余波扣去 ' + Math.round(dmg) + ' 点生命。';
        if (porcelainHit) msg += '怀中鬼瓷裂开，再为你分担了大半余伤。';
        else if (musicSaved) msg += '八音盒的旋律死死吊住了你的命。';
      } else if (porcelainHit) {
        msg += '怀中鬼瓷裂开，分担了大半反噬。';
      } else if (musicSaved) {
        msg += '八音盒的旋律死死吊住了你的命。';
      } else {
        msg += '等价反噬带走了你九成生命。';
      }
      if (learned) msg += '同时你已看透它的杀人规律。';
      ui.toast(msg);
    }
  }

  function useItem(state, slot, ctx, ui) {
    if (state.ended) return;
    var p = ctx.player, g = state.ghost;
    var f = facing(state, ctx);
    var kind = state.ghostKind;
    if (slot !== 1 && slot !== 11 && state.knifeEquipped) state.knifeEquipped = false;

    if (slot === 1) { // 红鬼烛：点着 / 按一下吹灭（没烧完还能再点） / 烧完了自动换下一根
      if (state.candleOn) {          // 熄灭：把火吹灭，剩下的烛身留着
        state.candleOn = false;
        state.itemUseFx = { slot: 1, mode: 'out', t: 0.36, maxT: 0.36 };
        ui.sfx('candle_out');
        return;
      }
      if (state.candleFuel <= 0) {   // 手里那根烧完了：从备用里拿一根新的
        if (state.items.candle <= 0) return;
        state.items.candle--;
        state.candleFuel = 1;
      }
      state.candleOn = true;
      state.flags.candleBlock = false;
      state.itemUseFx = { slot: 1, mode: 'ignite', t: 0.55, maxT: 0.55 };
      ui.sfx('ignite'); ui.flash('gold'); ui.shake(2, 0.2);
      if (g.mode === 'attack') {
        g.staggerT = 1.1;
        if (kind === 'ying') g.mode = 'stalk'; else { g.mode = 'idle'; g.cryOn = false; g.cryR = 0; g.cryT = 0; g.knockOn = false; g.knockT = 0; g.watchT = 0; }
        state.flags.candleBlock = true;
        ui.sfx('ward');
      }
      return;
    }

    if (slot === 2) { // 棺材钉：睁着鬼眼 → 贴近 96px → 根断了才钉得进
      if (state.items.nail <= 0) return;
      if (g.mode === 'pinned') return;
      if (g.mode === 'vanish') return;
      if (state.eyeLevel < 1) { ui.toast('……扎了个空。'); return; }
      if (f.d > NAIL_RANGE) { ui.toast('太远了。'); return; }
      if (kind === 'ku' && g.cryOn) { ui.toast('……钉不进去。'); return; }
      // 没看懂它的规矩之前钉不住它：钉子像扎进一团雾里（不消耗）
      if (!state.understood) { ui.toast('……看不透它，钉不进去。'); return; }
      // 它动得飞快的时候钉子扎不进：得先把它定住 / 镇僵 / 处于有效六层静止鬼域内（哭坟鬼不哭的那一刻是窗口）
      var nailWin = (g.staggerT || 0) >= 0.3 || g.mode === 'trapped' || (g.trapT || 0) > 0 || (state.eyeLevel >= 6 && !(state.flags && state.flags.staticBroke));
      if (kind === 'ku') nailWin = !g.cryOn;
      if (!nailWin) { ui.toast('钉不进去——它动得太快。先把它定住（鬼域定身 / 镇魂符 / 烛火燎退 / 看懂规矩那一僵 / 六层静止）再钉。'); return; }
      // A/S 级厉鬼「灵异强度压制门槛」：未被柴刀肢解削弱，且未处于镇魂符/六层静止强压制下时，常规僵直与普通鬼域钉不进去
      if (cfgDiffLv(state.diff) >= 3) {
        var strongHold = (g.severed || 0) >= 1 || (g.charmedT || 0) > 0 || (state.eyeLevel >= 6 && !(state.flags && state.flags.staticBroke));
        if (!strongHold) {
          ui.toast('A/S 级厉鬼灵异过强，常规压制钉不进去——先用柴刀肢解削弱、贴镇魂符或开六层静止压制！');
          if (ui.sfx) ui.sfx('creak');
          if (ui.shake) ui.shake(3, 0.22);
          return;
        }
      }
      state.items.nail--;
      g.mode = 'pinned'; g.pinT = PIN_TIME * diffOf(state).pin * (state.flags.pinWeak ? 0.7 : 1) / ghostHard(state, kind); g.watchedT = 0; g.patOn = false; g.callOn = false; g.coughOn = false; g.coughT = 0; g.freeT = 0; g.trapT = 0;
      state.flags.pinStart = state.t;
      g.cryOn = false; g.cryR = 0; g.ropes = [];
      g.knockOn = false; g.knockT = 0; g.watchT = 0;
      state.nailFxT = 0.55;
      state.nailFx = { x: g.x, y: g.y, ang: Math.atan2(g.y - p.y, g.x - p.x) };
      state.itemUseFx = { slot: 2, t: 0.55, maxT: 0.55 };
      ui.sfx('stab'); ui.shake(5, 0.35); ui.flash('white');
      return;
    }

    if (slot === 4) { // 鬼镜：照一下——镜子里看清它（看懂它的规矩）、无视距离看见它 8 秒，它被照得愣 1.5 秒
      if (state.items.mirror <= 0) return;
      state.items.mirror--;
      state.revealT = 8;
      state.itemUseFx = { slot: 4, t: 0.72, maxT: 0.72 };
      if (g.mode === 'hunt' || g.mode === 'attack') { g.mode = 'idle'; g.huntT = 0; g.huntLoseT = 0; }
      g.staggerT = Math.max(g.staggerT || 0, 1.5);
      learnGhost(state, ctx, ui);
      ui.sfx('mirror'); ui.flash('white');
      return;
    }
    if (slot === 5) { // 血衣：披上 9 秒——它闻不到 / 看不见你
      if (state.items.cloak <= 0) return;
      state.items.cloak--;
      state.cloakT = 9;
      state.itemUseFx = { slot: 5, t: 0.75, maxT: 0.75 };
      if (g.mode === 'hunt' || g.mode === 'attack') { g.mode = 'idle'; g.huntT = 0; g.huntLoseT = 0; }
      g.calmT = 2;
      ui.sfx('item_cloak'); ui.flash('gold');
      if (ui.toast) ui.toast('披上血衣，阴冷气息暂时遮蔽了活人特征（9 秒）。');
      return;
    }
    if (slot === 6) { // 铜钱：朝面前扔出去——它会被引过去看 6 秒
      if (state.items.coin <= 0) return;
      state.items.coin--;
      state.decoyT = 6;
      state.itemUseFx = { slot: 6, t: 0.52, maxT: 0.52 };
      state.decoyX = p.x + Math.cos(state.aim) * 150;
      state.decoyY = p.y + Math.sin(state.aim) * 150;
      if (g.mode === 'hunt' || g.mode === 'attack') { g.mode = 'idle'; g.huntT = 0; g.huntLoseT = 0; }
      ui.sfx('item_coin'); ui.shake(1.5, 0.2);
      if (ui.toast) ui.toast('古铜钱掷向前方，清脆响声引走了厉鬼（6 秒）。');
      return;
    }
    if (slot === 7) { // 人皮纸：读一行字——直接看懂它的规矩（它愣 2 秒、侵蚀退一点）
      if (state.items.skin <= 0) return;
      state.items.skin--;
      state.itemUseFx = { slot: 7, t: 0.78, maxT: 0.78 };
      var hadKnown = state.understood;
      learnGhost(state, ctx, ui);
      state.domainOpen = false;
      var gs7 = state.ghost;
      if (gs7.mode !== 'pinned' && gs7.mode !== 'trapped' && gs7.mode !== 'vanish') gs7.staggerT = Math.max(gs7.staggerT || 0, 2.0);
      if (gs7.mode === 'hunt' || gs7.mode === 'attack') { gs7.mode = 'idle'; gs7.huntT = 0; gs7.huntLoseT = 0; }
      state.erosion = Math.max(MIN_EROSION, state.erosion - 12);
      ui.flash('gold'); ui.sfx('item_skin'); ui.shake(3, 0.3);
      if (ui.toast) ui.toast(hadKnown ? '人皮纸上的墨迹淡去了。' : '人皮纸渗出一行歪斜字迹，你摸清了它的杀人规律。');
      return;
    }
    if (slot === 8) { // 镇魂符：睁着鬼眼、贴近 70px 贴在它身上 → 定住 10 秒（能上去钉 / 扣盒）
      if (state.items.charm <= 0) return;
      if (state.eyeLevel < 1) { ui.toast('未开鬼眼，符纸贴了个空。'); return; }
      if (f.d > 70) { ui.toast('距离太远，贴不上。'); return; }
      if (g.mode === 'pinned' || g.mode === 'trapped' || g.mode === 'vanish') { ui.toast('当前状态无法贴符。'); return; }
      state.items.charm--;
      g.staggerT = Math.max(g.staggerT || 0, 10.0);
      g.charmedT = Math.max(g.charmedT || 0, 10.0);
      if (g.mode === 'hunt' || g.mode === 'attack') { g.mode = 'idle'; g.huntT = 0; g.huntLoseT = 0; }
      state.charmFxT = 0.7; state.charmFx = { x: g.x, y: g.y };
      state.itemUseFx = { slot: 8, t: 0.62, maxT: 0.62 };
      ui.sfx('item_charm'); ui.flash('gold'); ui.shake(3, 0.3);
      if (ui.toast) ui.toast('镇魂符贴实，厉鬼行动停滞 10 秒。');
      return;
    }
    if (slot === 9) { // 引魂香：插在面前 110px——烟把鬼引过去 14 秒，这期间它不追你
      if (state.items.incense <= 0) return;
      state.items.incense--;
      state.decoyT = 14;
      state.itemUseFx = { slot: 9, t: 0.65, maxT: 0.65 };
      state.decoyX = Math.max(40, Math.min(worldMaxX(), p.x + Math.cos(state.aim) * 110));
      state.decoyY = Math.max(40, Math.min(worldMaxY(), p.y + Math.sin(state.aim) * 110));
      if (g.mode === 'hunt' || g.mode === 'attack') { g.mode = 'idle'; g.huntT = 0; g.huntLoseT = 0; }
      ui.sfx('item_incense'); ui.flash('gold');
      if (ui.toast) ui.toast('引魂香燃起青烟，厉鬼被吸引至前方（14 秒）。');
      return;
    }
    if (slot === 12) { // 八音盒：35 秒内不会死、侵蚀锁 99%、硬开到 6 层；曲子放完会索命（通关 / 7·8 层重启 / 替死娃娃化解）
      if (state.items.music <= 0) return;
      state.items.music--;
      state.musicT = 35;
      state.itemUseFx = { slot: 12, t: 0.85, maxT: 0.85 };
      state.flags.rewound = false;              // 每次开曲独立计算；上一次回溯化解不了这一次
      if (ui.toast) ui.toast('八音盒打开了，诡异的旋律替你吊住了性命（35 秒，曲终索命）。');
      ui.sfx('item_musicbox'); ui.flash('gold');
      return;
    }
    if (slot === 13) { // 鬼瓷：被动挡伤，不用按
      if (ui.toast) ui.toast(state.items.porcelain > 0 ? '鬼瓷随身携带，受到袭击或反噬时自动开裂分担伤害。' : '身上没有鬼瓷。');
      return;
    }
    if (slot === 10) { // 白鬼烛：黑火苗——把全场厉鬼都引过来、逼它们现形（12 秒）
      if (state.items.white <= 0) return;
      state.items.white--;
      state.revealT = Math.max(state.revealT || 0, 12);
      state.whiteFxT = 12;
      state.itemUseFx = { slot: 10, t: 0.62, maxT: 0.62 };
      state.decoyT = 6; state.decoyX = p.x; state.decoyY = p.y;
      if (g.mode === 'hunt' || g.mode === 'attack') { g.mode = 'idle'; g.huntT = 0; g.huntLoseT = 0; }
      ui.sfx('item_white_candle'); ui.flash('gold'); if (ui.toast) ui.toast('白鬼烛点燃，漆黑火苗正在吸引周围所有厉鬼现形（12 秒）。');
      return;
    }
    if (slot === 11) { // 老旧柴刀：可重复使用。按一次握刀（看见并锁定鬼的媒介），再按 / 左键挥刀；劈中媒介肢解鬼、自身反噬 90% 血
      if (state.items.knife <= 0) { if (ui && ui.toast) ui.toast('身上没有老旧柴刀。'); return; }
      if (!state.knifeEquipped) {
        state.knifeEquipped = true;
        state.knifeSwingT = 0; state.knifeCd = 0;
        if (ui && ui.sfx) ui.sfx('knife_draw');
        if (ui && ui.toast) ui.toast('握紧老旧柴刀，已能窥见厉鬼媒介。左键挥刀，反噬极重。');
        return;
      }
      if (state.knifeCd > 0) return;
      knifeSwing(state, ctx, ui);
      return;
    }
    if (slot === 3) { // 黄金盒：只扣得下被钉住 / 被鬼域定死的鬼，而且要按住 0.75 秒（驾驭鬼手时加速 35%）
      if (state.items.box <= 0) return;
      if (state.boxCharge > 0) return;
      var holdNeed = hasOwnedGhost(state, 'hand') ? +(BOX_HOLD * 0.65).toFixed(3) : BOX_HOLD;
      if (g.mode === 'pinned' && f.d < BOX_RANGE) {
        state.boxCharge = holdNeed; state.boxBy = 'nail';
        if (ui.toast) ui.toast('黄金盒正在合盖封锁，按住别松手。');
        ui.sfx('box_hold');
        return;
      }
      if (g.mode === 'trapped' && f.d <= EYE_LEVELS[3].radius + 12) {
        state.boxCharge = holdNeed; state.boxBy = 'domain';
        if (ui.toast) ui.toast('黄金盒正在合盖封锁，按住别松手。');
        ui.sfx('box_hold');
        return;
      }
      if (g.mode === 'pinned' || g.mode === 'trapped') { ui.toast('距离太远，贴近后按住扣盒。'); return; }
      ui.toast('盖不住。必须先用棺材钉钉死或鬼域定身才能装盒。');
      return;
    }
  }

  // ---------- 拾取 / 阅读 / 说话 ----------
  function interact(state, ent, ctx, ui) {
    if (state.ended || !ent || !ent.use) return;
    if (ent.dead && String(ent.use).indexOf('look:') !== 0) return;   // 倒下的人还能看一眼（尸检）
    var u = ent.use;
    if (u.indexOf('pick:') === 0) {
      var id = u.slice(5);
      if (!(id in state.items)) return;
      state.items[id]++;
      ent.taken = true;
      var names = { candle: '红鬼烛', nail: '棺材钉', box: '黄金盒' };
      ui.sfx('blip');
      ui.toast('拿到：' + names[id]);
      return;
    }
    if (u.indexOf('note:') === 0) {
      var nid = u.slice(5);
      var n = noteOf(state, nid);
      if (!n) return;
      state.notes[nid] = true;
      ui.modal(n.name, [n.text], '按 E / Enter 关闭（时间已暂停）');
      if (!state.understood) gainInsight(state, ctx, ui, 1, '这份现场档案里的线索');
      return;
    }
    if (u.indexOf('breaker:') === 0) {
      // 配电闸箱：在「强启照明（28s）」与「主动断电遮眼（18s）」之间切换
      if ((state.powerBoostT || 0) <= 0) {
        state.powerBoostT = 28; state.darkCoverT = 0;
        state.erosion = Math.max(MIN_EROSION, (state.erosion || 0) - 4);
        var bg = state.ghost;
        if (bg && (state.ghostKind === 'ying' || state.ghostKind === 'guiying') && bg.mode !== 'pinned' && bg.mode !== 'vanish') {
          bg.staggerT = Math.max(bg.staggerT || 0, 1.2);
        }
        if (ui && ui.sfx) ui.sfx('click', ent.x, ent.y);
        if (ui && ui.flash) ui.flash('white');
        if (ui && ui.toast) ui.toast('合上配电闸刀！区域顶灯强行亮起 28 秒（侵蚀 -4%）。');
      } else {
        state.powerBoostT = 0; state.darkCoverT = 18;
        if (state.ghost && (state.ghostKind === 'jing' || state.ghostKind === 'guihua')) state.ghost.watchT = 0;
        if (ui && ui.sfx) ui.sfx('click', ent.x, ent.y);
        if (ui && ui.toast) ui.toast('拉下配电总闸！区域陷入漆黑 18 秒，打断视觉系厉鬼锁定。');
      }
      return;
    }
    if (u.indexOf('hide:') === 0) {
      toggleHide(state, ent, ctx, ui);
      return;
    }
    if (u.indexOf('smash_mirror:') === 0) {
      if (ent.taken) return;
      ent.taken = true;
      if (ui && ui.sfx) ui.sfx('mirror', ent.x, ent.y);
      if (ui && ui.shake) ui.shake(3.2, 0.25);
      var mg = state.ghost;
      if (state.ghostKind === 'jing' || state.ghostKind === 'guihua') {
        if (mg && mg.mode !== 'pinned' && mg.mode !== 'vanish') {
          mg.staggerT = Math.max(mg.staggerT || 0, 5.5);
          mg.watchT = 0;
          if (mg.mode === 'hunt' || mg.mode === 'attack') { mg.mode = 'idle'; mg.huntT = 0; mg.huntLoseT = 0; }
        }
        if (!state.understood) gainInsight(state, ctx, ui, 1, '砸碎落地镜切断了视觉厉鬼媒介');
        if (ui && ui.toast) ui.toast('哗啦一声砸碎落地镜！镜面媒介破碎，视觉系厉鬼陷入 5.5 秒停滞！');
      } else {
        // 脆响吸引附近厉鬼去查看碎玻璃点（但别在敲门/咳嗽时砸！）
        if (mg && mg.mode !== 'pinned' && mg.mode !== 'trapped' && mg.mode !== 'vanish') {
          state.decoyX = ent.x; state.decoyY = ent.y; state.decoyT = Math.max(state.decoyT || 0, 4.5);
        }
        if (ui && ui.toast) ui.toast('砸碎落地镜！碎裂脆响暂时将厉鬼引向了碎镜处（4.5 秒）。');
      }
      return;
    }
    if (u.indexOf('elev:') === 0) {
      // 小区的电梯：按一下，直接到另一头那部电梯口
      var side = u.slice(5) === '0' ? 'elev:1' : 'elev:0';
      var target = null, list = ctx.ents || [];
      for (var ei = 0; ei < list.length; ei++) if (list[ei] && list[ei].use === side && !list[ei].dead) { target = list[ei]; break; }
      if (!target) return;
      var px2 = target.x, py2 = target.y + 34;
      if (ctx.blocked(px2, py2, 7)) py2 = target.y - 34;
      if (ctx.blocked(px2, py2, 7)) { px2 = target.x + 34; py2 = target.y; }
      if (ctx.blocked(px2, py2, 7)) { px2 = target.x - 34; py2 = target.y; }
      ctx.player.x = px2; ctx.player.y = py2;
      ui.sfx('blip'); ui.toast('电梯到了——门开在另一头。');
      return;
    }
    if (u.indexOf('fuse:') === 0) {
      // 第二只鬼：把手按上去 → 两只鬼死机融合 → 鬼眼往前顶开一档（每趟只此一次；存进档案后长期有效）
      if (ent.taken) return;
      ent.taken = true;
      if (state.eyeMax < 8) {
        var oldMax = state.eyeMax;
        state.eyeMax = Math.min(8, state.eyeMax + 1);
        state.fused = state.eyeMax >= 4;
        var tierNames = ['', '一', '二', '三', '四', '五', '六', '七', '八'];
        var gainLines = ['它很快就凉了。', '左眼里那两只鬼互相掐住了——谁也动不了，这叫死机。'];
        gainLines.push('鬼眼往前顶开一档：从' + (tierNames[oldMax] || oldMax) + '档到' + (tierNames[state.eyeMax] || state.eyeMax) + '档。');
        if (state.eyeMax >= 4) gainLines.push('睁眼侵蚀减半；再攒功勋，一步步把它推到第八层。');
        else gainLines.push('还没到四档死机——继续做副本攒功勋，把鬼眼一层层解开。');
        ui.modal(ent.name || '一团蜷着的鬼影', gainLines, '按 E / Enter 关闭');
        ui.sfx('eye_on'); ui.shake(3, 0.4); ui.flash('gold');
      } else {
        state.erosion = Math.max(5, state.erosion - 12);
        ui.modal(ent.name || '一团蜷着的鬼影', ['左眼里的两只东西又咬了一口。', '侵蚀退回去一点。'], '按 E / Enter 关闭');
        ui.sfx('blip');
      }
      return;
    }
    if (u.indexOf('relic:') === 0) {
      // 灵异残物：捡走 → 入图鉴（存档），顺手压一点侵蚀
      if (ent.taken) return;
      ent.taken = true;
      var rnm = ent.name || '灵异残物';
      if (state.relics.indexOf(rnm) < 0) state.relics.push(rnm);
      state.erosion = Math.max(5, state.erosion - 8);
      ui.sfx('blip');
      ui.toast('拿到：' + rnm);
      return;
    }
    if (u.indexOf('recover:') === 0 || u.indexOf('root:') === 0) {
      // 现场多出来的那件灵异物品：拿走
      if (ent.taken) return;
      var rname = ent.name || '一件东西';
      var rlook = '看不出是什么。';
      for (var ri = 0; ri < RECOVER_ITEMS.length; ri++) if (RECOVER_ITEMS[ri].name === rname) { rlook = RECOVER_ITEMS[ri].look; break; }
      ent.taken = true;
      if (state.relics.indexOf(rname) < 0) state.relics.push(rname);
      state.domainOpen = false;
      var rg = state.ghost;
      if (state.mission === 'recover' || state.mission === 'rootOnly') {
        state.flags.gotRecover = true;
        // 回收单核心张力：取走源头物瞬间惊动厉鬼暴怒搜猎，必须携带目标物杀回南门按 E 撤离！
        if (rg && rg.mode !== 'pinned' && rg.mode !== 'vanish') {
          rg.mode = 'idle'; rg.staggerT = 0; rg.calmT = 0;
          startHunt(state, ctx, ui, HUNT_TIME * 1.1);
        }
        ui.modal(rname, [rlook, '你将它封进黄金袋。阴冷气息骤然爆发——源头厉鬼已经察觉，立刻携带目标物杀回南门按 E 撤离！'], '按 E / Enter 关闭');
        ui.sfx('whisper'); ui.shake(5, 0.45);
      } else {
        if (rg && rg.mode !== 'pinned' && rg.mode !== 'trapped' && rg.mode !== 'vanish') {
          rg.staggerT = Math.max(rg.staggerT || 0, 1.2);
          if (rg.mode === 'hunt') { rg.mode = 'idle'; rg.huntT = 0; rg.huntLoseT = 0; rg.calmT = 1.2; }
        }
        state.erosion = Math.max(MIN_EROSION, state.erosion - 8);
        ui.modal(rname, [rlook, '你顺手封存了这件异常旧物，周围的灵异压迫感退去了一些。'], '按 E / Enter 关闭');
        ui.sfx('whisper'); ui.shake(3, 0.4);
      }
      return;
    }
    if (u.indexOf('look:') === 0) {
      // 已经倒下的人：只能看看，问不出话了
      var lw = u.slice(5);
      var lb = null, planD = state.npcPlan && state.npcPlan.dead;
      if (planD) for (var dd = 0; dd < planD.length; dd++) if (planD[dd].who === lw) lb = planD[dd];
      var lp = npcPersonaOf(state, lw);
      var lname = (lp && lp.name) || (lb && lb.name) || ent.name || '不认识的人';
      var lline = ent.clue || (lb && lb.line) || CORPSE_LINES[0];
      var exLines = [];
      if (ent.ghostKilled && ent.clue && !ent.inspected) {
        ent.inspected = true;
        state.clues = (state.clues || 0) + 1;
        if (!state.clueList) state.clueList = [];
        state.clueList.push(lline);
        exLines.push('（尸体上的痕迹你记下了。这是第 ' + state.clues + ' 处。按 Tab 打开档案可以在「推演」里对一遍。）');
        if (!state.understood) { var learnedNow = gainInsight(state, ctx, ui, 1, '这一处痕迹对上了'); if (learnedNow) exLines.push('（痕迹对上了——你看透了它的规矩。）'); }
      }
      ui.modal(lname, [lline].concat(exLines), '按 E / Enter 关闭（时间已暂停）');
      return;
    }
    if (u.indexOf('talk:') === 0) {
      // 活人幸存者：按当前副本呈现本土身份对话 + 首次对话附带针对当前厉鬼的现场目击证词（帮助推理杀人规律）
      var who = u.slice(5);
      var npc = npcPersonaOf(state, who);
      if (!npc) return;
      var firstTalk = !ent.talked;
      if (!ent.dead) {
        ent.follow = true;                  // 说上话之后，他会跟着你走（带出封锁区可得额外嘉奖，也能克制鬼差）
        ent.talked = (ent.talked || 0) + 1;
        ent.bark = null;
        ent.barkT = 0;
      }
      var tlines = ((ent.talked > 1 && npc.lines2) ? npc.lines2 : npc.lines).slice();
      var wline = WITNESS_LINES[state.ghostKind];
      if (firstTalk && wline) {
        if (tlines.length >= 3) tlines[tlines.length - 1] = tlines[tlines.length - 1] + ' ' + wline;
        else tlines.push(wline);
        if (!state.flags.witnessInsight && !state.understood) {
          state.flags.witnessInsight = true;
          gainInsight(state, ctx, ui, 1, '幸存者的现场目击证词');
        }
      }
      ui.modal(npc.name, tlines, '按 E / Enter 关闭（时间已暂停）');
    }
  }

  // ---------- 达成主目标后的南门快速撤离 ----------
  function canExtract(state, ctx) {
    if (!state || state.ended) return { ok: false, label: '', rescued: 0 };
    var ms = state.mission === 'rootOnly' ? 'recover' : state.mission;
    if (ms === 'survey') {
      return { ok: !!state.understood, label: '携带规律档案撤离结案', rescued: 0 };
    }
    if (ms === 'recover') {
      return { ok: !!(state.flags && state.flags.gotRecover), label: '携带「' + (state.recoverName || '源头物') + '」撤离结案', rescued: 0 };
    }
    if (ms === 'rescue') {
      var rescued = 0, nl = (ctx && ctx.npcs) || [], pl = ctx && ctx.player;
      if (pl) {
        for (var ri = 0; ri < nl.length; ri++) {
          var nn = nl[ri];
          if (!nn.dead && nn.follow && dist(nn.x, nn.y, pl.x, pl.y) < 360) rescued++;
        }
      }
      return { ok: rescued >= 1, label: '护送幸存者撤离封锁区（' + rescued + ' 人）', rescued: rescued };
    }
    return { ok: false, label: '', rescued: 0 };
  }
  function tryExtract(state, ctx, ui) {
    if (!state || state.ended || !ctx || !ctx.nearExit || !ctx.nearExit()) return false;
    var ex = canExtract(state, ctx);
    if (!ex.ok) return false;
    var ms = state.mission === 'rootOnly' ? 'recover' : state.mission;
    var rescuedNear = 0, nl2 = (ctx && ctx.npcs) || [], pl2 = ctx && ctx.player;
    if (pl2) {
      for (var ri3 = 0; ri3 < nl2.length; ri3++) {
        var nn2 = nl2[ri3];
        if (!nn2.dead && nn2.follow && dist(nn2.x, nn2.y, pl2.x, pl2.y) < 360) rescuedNear++;
      }
    }
    if (ui && ui.sfx) ui.sfx('seal');
    if (ms === 'survey') { end(state, 'settle', ui, { surveyed: true, rescued: rescuedNear }); return true; }
    if (ms === 'recover') { end(state, 'settle', ui, { recovered: true, rescued: rescuedNear }); return true; }
    if (ms === 'rescue') { end(state, 'escape', ui, { rescued: ex.rescued }); return true; }
    return false;
  }

  // ---------- 撕开鬼域（逃生） ----------
  function tearTick(state, dt, ctx, ui, holdingE) {
    if (state.ended) return;
    var canTear = (state.eyeLevel >= 1) || ((state.eyeMax || 0) <= 0 && candleActive(state));
    if (holdingE && canTear && ctx.nearExit()) {
      state.tear += dt;
      if (state.tear >= TEAR_TIME) {
        state.tear = 0;
        state.lastErosionCause = 'tear';
        state.erosion += TEAR_COST;
        if (guardErosionDeath(state, 'revive', ui, { cause: 'tear' })) return;
        // 数一数：跟着你、还活着、就在门口附近的活人（带人这一单要看这个）
        var rescued = 0, nl = ctx.npcs || [];
        var pl = ctx.player;
        for (var ri2 = 0; ri2 < nl.length; ri2++) {
          var nn = nl[ri2];
          if (!nn.dead && nn.follow && dist(nn.x, nn.y, pl.x, pl.y) < 320) rescued++;
        }
        end(state, 'escape', ui, { rescued: rescued });
      }
    } else {
      state.tear = Math.max(0, state.tear - dt * 1.6);
    }
  }

  // 实时杀人规律看板状态（供 HUD 清晰展示「规律已明 / 规避中安全 / 触发警告」）
  var SHORT_RULES = {
    ying: '切忌背对它 · 保持面向即可令其停滞',
    ku: '远离哭声扩散雾圈 · 停哭时安全通过',
    sheng: '绕开地面悬吊绳套 · 不踩绳即安全',
    qiao: '敲门声响立刻静止 · 绝不动弹或交互',
    jing: '切勿肉眼直视 · 移开视线或开鬼眼即安全',
    guiying: '正面盯住它 · 切忌背对（开鬼眼亦定身）',
    guicha: '绝不落单 · 按 E 带上任一活人同行即免死',
    jiaoming: '听见唤名切勿按 E 或使用道具应声',
    paijian: '肩膀一沉切勿回头 · 径直向前走开',
    kesou: '听见咳嗽声立刻停步 · 切勿移动或操作',
    guihua: '绝不肉眼直视画作 · 移开视线或开鬼眼即安全',
    chaidao: '绝不让它踩中你的脚印 · 按 C 蹲伏少留脚印 / 红鬼烛可代扛刀伤'
  };
  function ruleStatus(state, ctx) {
    if (!state || !state.ghost) return null;
    var kind = state.ghostKind, g = state.ghost, p = ctx && ctx.player;
    var need = insightNeedOf(state), ins = state.insight || 0;
    var G = GHOSTS[kind] || {};
    var tf = terrorInfo(state);
    var pOff = primaryRuleOff(state);
    var subOut = (state.subRules || []).map(function (r) {
      return { id: r.id, name: r.name, short: r.short, disabled: !!r.disabled, warn: !!r.warn };
    });
    var subWarn = null;
    for (var swi = 0; swi < subOut.length; swi++) if (!subOut[swi].disabled && subOut[swi].warn) { subWarn = subOut[swi]; break; }
    var out = {
      understood: !!state.understood,
      insight: ins,
      need: need,
      ghostName: G.name || '未知厉鬼',
      shortRule: SHORT_RULES[kind] || G.rule || '',
      primaryOff: pOff,
      primarySevered: !!state.primaryRuleSevered,
      primaryOffT: Math.ceil(state.primaryRuleDisabledT || 0),
      subRules: subOut,
      terror: tf,
      safe: true,
      warn: false,
      reason: pOff ? (state.primaryRuleSevered ? '主规律已肢解失灵' : ('主规律失灵中（' + Math.ceil(state.primaryRuleDisabledT || 0) + 's）')) : '遵守规律 · 安全'
    };
    if (subWarn) {
      out.safe = false; out.warn = true;
      out.reason = '触犯附加律【' + subWarn.name + '】！';
    }
    if (!p) return out;
    if (g.mode === 'pinned') { out.reason = '棺材钉死机压制（剩 ' + Math.ceil(g.pinT || 0) + 's）'; return out; }
    if (g.mode === 'trapped') { out.reason = '已被鬼域定身'; return out; }
    if ((g.staggerT || 0) >= 2.0) { out.reason = '厉鬼死机停摆中（剩 ' + Math.ceil(g.staggerT) + 's）'; return out; }
    if (g.mode === 'hunt' || g.mode === 'attack') {
      out.safe = false; out.warn = true;
      out.reason = '触发规律 · 正在追杀！';
      return out;
    }
    if (pOff && !subWarn) return out;
    var f = facing(state, ctx);
    var dP = dist(g.x, g.y, p.x, p.y);
    if (kind === 'ying' || kind === 'guiying') {
      if (f.behind && dP < 260 && state.eyeLevel === 0) { out.safe = false; out.warn = true; out.reason = '背后露空！速转身正视'; }
      else out.reason = f.inCone ? '正面盯住 · 安全' : '保持警觉 · 莫留后背';
    } else if (kind === 'ku') {
      if (g.cryOn && dP < g.cryR) { out.safe = false; out.warn = true; out.reason = '身处哭声圈内！速撤离'; }
      else out.reason = g.cryOn ? '在哭声圈外 · 安全' : '停哭间隙 · 安全';
    } else if (kind === 'sheng') {
      var nearR = false;
      for (var ri = 0; ri < (g.ropes || []).length; ri++) if (dist(g.ropes[ri].x, g.ropes[ri].y, p.x, p.y) < g.ropes[ri].r + 22) { nearR = true; break; }
      if (nearR) { out.safe = false; out.warn = true; out.reason = '脚下临近绳套！绕行'; }
      else out.reason = '避开绳套 · 安全';
    } else if (kind === 'qiao') {
      if (g.knockOn) { out.safe = false; out.warn = true; out.reason = '正在敲门！立刻站定勿动'; }
      else out.reason = '未敲门 · 可安全行动';
    } else if (kind === 'jing' || kind === 'guihua') {
      if (f.inCone && state.eyeLevel === 0) { out.safe = false; out.warn = true; out.reason = '正在肉眼直视！移开视线或开鬼眼'; }
      else out.reason = state.eyeLevel >= 1 ? '鬼眼护目 · 安全' : '避开视线 · 安全';
    } else if (kind === 'guicha') {
      var comp = hasCompanion(state, ctx);
      if (!comp && state.eyeLevel === 0) { out.safe = false; out.warn = true; out.reason = '当前落单！速寻找附近活人结伴'; }
      else out.reason = comp ? '有活人同行 · 铁律免死' : '鬼眼遮蔽 · 安全';
    } else if (kind === 'jiaoming') {
      if (g.callOn) { out.safe = false; out.warn = true; out.reason = '正在唤名！切勿按 E 或用道具'; }
      else out.reason = '未唤名 · 可安全行动';
    } else if (kind === 'paijian') {
      if (g.patOn) { out.safe = false; out.warn = true; out.reason = '肩膀被拍！绝对不要回头'; }
      else out.reason = '未触发拍肩 · 安全';
    } else if (kind === 'kesou') {
      if (g.coughOn) { out.safe = false; out.warn = true; out.reason = '咳嗽声响！立刻静止勿动'; }
      else out.reason = '未咳嗽 · 可安全行动';
    } else if (kind === 'chaidao') {
      if (state.chaidaoSlash) { out.safe = false; out.warn = true; out.reason = '脚印被踩中！柴刀举起——速点红鬼烛！'; }
      else if (state.wetFeetT > 0) { out.reason = '鞋底沾水易留湿脚印 · 谨慎绕行'; }
      else out.reason = (ctx && ctx.crouching) ? '蹲伏潜行不留脚印 · 安全' : '不主动追人 · 谨防脚印被踩';
    }
    return out;
  }

  function countNotes(state) {
    var n = 0;
    for (var k in state.notes) if (state.notes[k]) n++;
    return n;
  }
  return {
    POST_FLOORS: POST_FLOORS, CONTROLLABLE_GHOSTS: CONTROLLABLE_GHOSTS, CONTROLLABLE_ORDER: CONTROLLABLE_ORDER, hasOwnedGhost: hasOwnedGhost,
    EYE_LEVELS: EYE_LEVELS, LEVEL2_T: LEVEL2_T, LEVEL3_T: LEVEL3_T,
    REGEN: REGEN, HIT_DMG: HIT_DMG, WATCH_LIMIT: WATCH_LIMIT,
    PIN_TIME: PIN_TIME, CANDLE_R: CANDLE_R, CANDLE_SECONDS: CANDLE_SECONDS, CANDLE_BASE: CANDLE_BASE, CANDLE_ATTACK: CANDLE_ATTACK,
    BOX_HOLD: BOX_HOLD, INSIGHT_NEED: INSIGHT_NEED,
    DISOR_R: DISOR_R, CRY_MAX: CRY_MAX, CRY_CYCLE: CRY_CYCLE, CRY_IDLE: CRY_IDLE,
    candleActive: candleActive, candleRate: candleRate, inGhostDomain: inGhostDomain,
    TEAR_TIME: TEAR_TIME, TEAR_COST: TEAR_COST, GRADE_S: GRADE_S, GRADE_A: GRADE_A,
    NOTE_ORDER: NOTE_ORDER, NOTES: NOTES, SCENE_NOTES: SCENE_NOTES, noteOf: noteOf, SKIN: SKIN,
    GHOST_KINDS: GHOST_KINDS, GHOSTS: GHOSTS, GHOST_DOMAINS: GHOST_DOMAINS, MANIFESTS: MANIFESTS,
    DIFF_ORDER: DIFF_ORDER, DIFFS: DIFFS, diffOf: diffOf, eyeSeeNeed: eyeSeeNeed, eyeDrain: eyeDrain, eyeMoveBonus: eyeMoveBonus, ghostTimeScale: ghostTimeScale, candleAttackOf: candleAttackOf, suppressedBy: suppressedBy, ESCALATE: ESCALATE, SUB_RULES: SUB_RULES, pickSubRules: pickSubRules, TERROR_TIERS: TERROR_TIERS, terrorInfo: terrorInfo, primaryRuleOff: primaryRuleOff, ruleStatus: ruleStatus,
    RECOVER_ITEMS: RECOVER_ITEMS, ROOTS: RECOVER_ITEMS, learnGhost: learnGhost, gainInsight: gainInsight, insightNeedOf: insightNeedOf, canExtract: canExtract, tryExtract: tryExtract, DEATH_CLUES: DEATH_CLUES, ghostHard: ghostHard, candleWard: candleWard, RELICS: RELICS, TASK_INFO: TASK_INFO, MISSIONS: MISSIONS, GHOST_SIGN: GHOST_SIGN, makeTask: makeTask, makeTasks: makeTasks, TASK_VERSION: TASK_VERSION,
    SCENES: SCENES, SCENE_LIST: SCENE_LIST, sceneOf: sceneOf, pickScene: pickScene, BRIEF_LINES: BRIEF_LINES, pickGhost: pickGhost, MUT_INFO: MUT_INFO, pickMut: pickMut,
    rewardFor: rewardFor, makeEnv: makeEnv, briefFor: briefFor,
    LEVEL4_T: LEVEL4_T, LEVEL5_T: LEVEL5_T, LEVEL6_T: LEVEL6_T, LEVEL7_T: LEVEL7_T, LEVEL8_T: LEVEL8_T,
    EYE_LOCK5: EYE_LOCK5, EYE_LOCK7: EYE_LOCK7, EYE_LOCK8: EYE_LOCK8, EYE_CTRL_T: EYE_CTRL_T,
    SELF_REWIND_COSTS: SELF_REWIND_COSTS, SELF_REWIND_MAX: SELF_REWIND_MAX, BIG_REWIND_COST: BIG_REWIND_COST, STATIC_OPEN_COST: STATIC_OPEN_COST, STATIC_RESIST_T: STATIC_RESIST_T, staticResistLimit: staticResistLimit,
    NAIL_RANGE: NAIL_RANGE, BOX_RANGE: BOX_RANGE, S_PIN_BREAK: S_PIN_BREAK,
    tryRewind: tryRewind, tryBlink: tryBlink, trySubGhost: trySubGhost, tryGhostClash: tryGhostClash, toggleHide: toggleHide, exitHide: exitHide, inspectOmen: inspectOmen, WITNESS_LINES: WITNESS_LINES,
    NPCS: NPCS, NPC_POOL: NPC_POOL, SCENE_NPC_PERSONAS: SCENE_NPC_PERSONAS, npcPersonaOf: npcPersonaOf, NPC_COUNT: NPC_COUNT, NPC_DEAD: NPC_DEAD, CORPSE_LINES: CORPSE_LINES, NPC_BARKS: NPC_BARKS, makeNpcPlan: makeNpcPlan,
    KNOCK_T: KNOCK_T, JING_WATCH_LIMIT: JING_WATCH_LIMIT,
    HUNT_TIME: HUNT_TIME, HUNT_SPEED: HUNT_SPEED, HUNT_QIAO_T: HUNT_QIAO_T, HUNT_JING_T: HUNT_JING_T, startHunt: startHunt, endHunt: endHunt,
    ENDING_ORDER: ENDING_ORDER, ENDINGS: ENDINGS, describeDeath: describeDeath,
    newState: newState, spawnGhost: spawnGhost, facing: facing, domain: domain,
    tick: tick, setEyeHold: setEyeHold, openEyeAt: openEyeAt, eyeStackStart: eyeStackStart, eyeStackStop: eyeStackStop, closeEye: closeEye, useItem: useItem, interact: interact,
    tearTick: tearTick, countNotes: countNotes, OMEN_INFO: OMEN_INFO, tripOmen: tripOmen, omensStep: omensStep
  };
})();
