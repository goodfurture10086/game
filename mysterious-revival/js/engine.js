/* 神秘复苏 · 第七中学：鬼敲门 —— 规则、时间线、线索与结局（纯逻辑，可单独测试） */
window.MR = window.MR || {};

MR.ENGINE = (function () {
  'use strict';

  // ---------- 时间线（单位：游戏内秒，从 21:30:00 起算） ----------
  var SEC = 3;        // 现实 1 秒 = 游戏 3 秒（21:30 → 21:45 共 5 分钟现实时间）
  var T1 = 600;       // 21:40:00 第一声
  var T2 = 660;       // 21:41:00 第二声（危险窗口开始）
  var T3 = 720;       // 21:42:00 第三声
  var T4 = 745;       // 21:42:25 结算（门开之后）
  var EYE_RATE = 3.2; // 开鬼眼时每秒复苏值
  var SAN_RATE = 2.0; // 开鬼眼时每秒理智

  // ---------- 线索 ----------
  var CLUE_ORDER = ['c_chalk', 'c_npc_zhang', 'c_npc_zhou', 'c_log', 'c_schedule', 'c_notice', 'c_mirror', 'c_door'];
  var CLUES = {
    c_chalk: {
      name: '黑板上的字',
      text: '黑板擦压住的灰被抹开，露出几个歪斜的粉笔字：「别应声。」下面还有一行被擦掉了一半：「……三下之后，门就开了。」'
    },
    c_npc_zhang: {
      name: '张伟的话',
      text: '三层尽头那扇门没有编号，每晚 21:40 会敲三下。敲门时别应声、别回头、别开门；把门顶住，它敲不满三下就会走。门是从四楼搬下来的，门框上原本嵌着一块金子的东西。'
    },
    c_npc_zhou: {
      name: '周晓的话',
      text: '值班老师把楼梯门的锁换了，要 21:45 才会上来巡查。她说刚才走廊的灯闪了一下。'
    },
    c_log: {
      name: '校工值班日志',
      text: '「10 月 12 日。三层尽头的门没有编号，是早年间从四楼拆下来的。每晚 21:40 它会响，每晚三下。敲满三下，门就开了。」「门框上原本嵌着一块金质奖牌，后来被撬走了。要是还在，钉回去，门就敲不满三下。」'
    },
    c_schedule: {
      name: '值班表',
      text: '「21:30 锁闭三层楼梯间铁门。21:45 巡查三层教学楼。」在那之前，楼梯间是出不去的。'
    },
    c_notice: {
      name: '寻人启事',
      text: '张强、刘洋，男，高二（3）班，10 月 12 日晚 21:41—21:44 间于教学楼三层失踪。次日于三层走廊尽头发现遗体，头颅呈 180° 反转。备注：两名学生失踪时，均独自一人。'
    },
    c_mirror: {
      name: '镜子上的字',
      text: '镜面里的走廊尽头，那扇门是反着开的。镜子右下角有一行暗红色的字：「它敲门的时候，别照门缝。」'
    },
    c_door: {
      name: '门框上的旧痕（鬼眼）',
      text: '左眼看到的东西比肉眼多：门框下沿有一道金色的旧痕，形状像一块奖牌；门板背面，有五个发暗的指印。'
    }
  };

  // ---------- 结局 ----------
  var ENDING_ORDER = ['seal_gold', 'seal_eye', 'survive', 'answer', 'open_door', 'flashlight', 'turn', 'alone', 'lost'];
  var ENDINGS = {
    seal_gold: {
      dead: false, grade: 'S', kind: '生还 · 封印',
      title: '金牌镇门',
      lines: [
        '21:40，门后传来一声沉闷的撞击，像有什么东西扑在了门板上。',
        '然后是一阵指甲抓挠木头的声音，很长，很慢。你背对着门，没有回头。',
        '那晚的三下敲门，只响了一下。剩下的两下，被一张课桌和一块金牌，钉在了门里。',
        '21:45，值班老师上来巡查，只看见走廊尽头那扇门上，多了一道金色的门缝。'
      ],
      reward: '获得：拼图碎片【门】',
      hint: '你找到了故事里的破绽：鬼敲门，需要有“门”。'
    },
    seal_eye: {
      dead: false, grade: 'A', kind: '生还 · 以鬼制鬼',
      title: '打断',
      lines: [
        '第二下刚响，你转过身，左眼里的东西替你看见了——',
        '门板背面，一只青灰色的手正按在门内侧，指节一下，一下地叩着。',
        '你抓住了它。敲击声戛然而止，像是被谁掐住了喉咙。',
        '门没再响。回到教室时，张伟问你去了哪。你张了张嘴，发现自己不太想说话。'
      ],
      reward: '获得：拼图碎片【手】 · 代价：鬼眼复苏 +15、理智 −10',
      hint: '只有鬼能对抗鬼。但每一次动用它，它都会更靠近醒来一点。'
    },
    survive: {
      dead: false, grade: 'B', kind: '生还',
      title: '熬到值班老师上来',
      lines: [
        '第三下敲完，门开了一条缝。走廊的灯一盏一盏地灭下去。',
        '你和张伟、周晓挤在讲台后面，谁也没有出声。门外的脚步声在走廊里来回走了三趟，停在教室门口，停了很久。',
        '21:45，值班老师的钥匙声在楼梯口响起来。门外的脚步声不见了。',
        '没有人知道，那扇门今晚为什么没有进来。'
      ],
      reward: '什么也没得到，但你还活着。',
      hint: '它找的是独自一人的人。下次试试找出它的破绽——封印它。'
    },
    answer: {
      dead: true, grade: '—', kind: '死亡',
      title: '你应了一声',
      lines: [
        '走廊里，你应了一声。',
        '门外安静了半秒。',
        '然后，那扇门认出了你的声音。',
        '（死亡档案：它在敲第二下和第三下之间，记住了每一个应声的人。）'
      ],
      reward: '',
      hint: '黑板上写着：别应声。'
    },
    open_door: {
      dead: true, grade: '—', kind: '死亡',
      title: '你开了门',
      lines: [
        '你握住了把手。',
        '门没有锁——它从来没有锁过。',
        '门开了一条缝。缝里有什么东西，也在看你。',
        '（死亡档案：敲门声停下来之前，不要碰那扇门。）'
      ],
      reward: '',
      hint: '门不是让你开的。'
    },
    flashlight: {
      dead: true, grade: '—', kind: '死亡',
      title: '你照了门缝',
      lines: [
        '你把手电凑近门缝，光束挤进那条窄窄的黑里。',
        '门缝里，也有一只眼睛。',
        '它眨了一下。',
        '（死亡档案：它敲门的时候，别照门缝。）'
      ],
      reward: '',
      hint: '镜子上的字写得很清楚。'
    },
    turn: {
      dead: true, grade: '—', kind: '死亡',
      title: '你回头了',
      lines: [
        '第二声还在走廊里回荡，你回了头。',
        '你看见那扇没有编号的门正在看着你。',
        '它敲门的时候不需要你开门。它只需要你回头。',
        '（死亡档案：第二声到第三声之间，面向那扇门的人会被“应门”。）'
      ],
      reward: '',
      hint: '背对着它。用鬼眼的话，是另一回事。'
    },
    alone: {
      dead: true, grade: '—', kind: '死亡',
      title: '独处',
      lines: [
        '第三下敲完，门开了。走廊的灯全灭了。',
        '你一个人站在走廊里。',
        '寻人启事上那句话是对的：它们失踪的时候，都独自一人。',
        '（死亡档案：门开之后，不在教室、不和同学待在一起的人，都会被找到。）'
      ],
      reward: '',
      hint: '听到第三声之后，回教室去。和人待在一起。'
    },
    lost: {
      dead: true, grade: '—', kind: '死亡 · 失控',
      title: '它醒了',
      lines: [
        '左眼里有什么东西醒了过来。',
        '你听见有人在你身后轻声说：现在，换我看着。',
        '理智：——',
        '（死亡档案：鬼眼复苏到 100，它就会接管这具身体。关掉它，或者少用它。）'
      ],
      reward: '',
      hint: 'G 可以关掉鬼眼。复苏值到 100 就再也关不掉了。'
    }
  };

  // ---------- 状态 ----------
  function newState() {
    return {
      t: 0,                 // 已流逝的现实秒数（暂停时不计）
      phase: 0,             // 0 平静 / 1 第一声后 / 2 第二声后（危险窗口） / 3 第三声后
      knocks: 0,
      flags: {},
      items: { gold: false },
      carrying: null,       // 'desk'
      doorBlocked: false,
      goldUsed: false,
      sealed: false,
      clues: {},
      sanity: 100,
      eye: 0,
      eyeOn: false,
      flashlight: true,
      exposure: 0,          // 面向门的暴露时间
      ended: null,
      pendingEnding: null,
      endAt: 0
    };
  }

  function pad(n) { return n < 10 ? '0' + n : '' + n; }

  function clock(state) {
    var total = 21 * 3600 + 30 * 60 + Math.floor(state.t * SEC);
    var h = Math.floor(total / 3600) % 24;
    var m = Math.floor((total % 3600) / 60);
    var s = total % 60;
    return pad(h) + ':' + pad(m) + ':' + pad(s);
  }

  function gameSec(state) { return state.t * SEC; }

  // ---------- 规则推断（档案里显示） ----------
  function inferredRules(state) {
    var c = state.clues;
    var out = [];
    if (c.c_chalk || c.c_npc_zhang || c.c_log) {
      out.push({ name: '显现', text: '它每晚 21:40 敲门，每晚三下。敲满三下，门就开了。' });
    }
    if (c.c_chalk || c.c_npc_zhang) {
      out.push({ name: '杀人', text: '敲门时，别应声、别回头、别开门——被“应门”的人会死。' });
    }
    if (c.c_mirror) {
      out.push({ name: '禁忌', text: '它敲门的时候，别用手电照门缝。' });
    }
    if (c.c_notice) {
      out.push({ name: '目标', text: '它找的是独自一人的人。' });
    }
    if ((c.c_npc_zhang || c.c_log) && c.c_door) {
      out.push({ name: '破绽', text: '鬼敲门需要有“门”：在第三下敲完之前，用课桌顶住门，把金牌嵌回门框——它就敲不满三下。' });
    }
    return out;
  }

  // ---------- 内部工具 ----------
  function addClue(state, id, ui) {
    if (state.clues[id]) return;
    state.clues[id] = true;
    ui.clue(id);
    ui.toast('已记入档案：' + CLUES[id].name + '（Tab 查看）');
  }

  function end(state, id, ui) {
    if (state.ended) return;
    state.ended = id;
    ui.ending(id);
  }

  function modal(ui, title, lines) {
    ui.modal(title, lines, '按 E / Enter 关闭（时间已暂停）');
  }

  // ---------- 每帧时间线 ----------
  function tick(state, dt, ctx, ui) {
    if (state.ended) return;
    state.t += dt;
    var gs = gameSec(state);

    // 鬼眼消耗
    if (state.eyeOn) {
      state.eye += EYE_RATE * dt;
      state.sanity = Math.max(0, state.sanity - SAN_RATE * dt);
      if (state.eye >= 60 && !state.flags.eye60) {
        state.flags.eye60 = true;
        ui.toast('左眼里有什么东西翻了个身。');
        ui.sfx('warn');
      }
      if (state.eye >= 85 && !state.flags.eye85) {
        state.flags.eye85 = true;
        ui.toast('它快醒了——把左眼关上！（G）');
        ui.sfx('warn');
      }
      if (state.eye >= 100) {
        state.eye = 100;
        end(state, 'lost', ui);
        return;
      }
    }

    // 延迟结算（金牌封门）
    if (state.endAt && state.t >= state.endAt) {
      end(state, state.pendingEnding, ui);
      return;
    }

    // 敲门时间线
    if (!state.flags.k1 && gs >= T1) {
      state.flags.k1 = true;
      state.knocks = 1;
      state.phase = 1;
      ui.onKnock(1);
    }
    if (!state.flags.k2 && gs >= T2) {
      state.flags.k2 = true;
      state.knocks = 2;
      state.phase = 2;
      ui.onKnock(2);
    }
    if (!state.flags.k3 && gs >= T3) {
      state.flags.k3 = true;
      state.knocks = 3;
      state.phase = 3;
      ui.onKnock(3);
    }
    if (!state.flags.res && gs >= T4) {
      state.flags.res = true;
      if (ctx.inClassroom()) end(state, 'survive', ui);
      else end(state, 'alone', ui);
    }
  }

  // ---------- 第二声~第三声之间的“回头”判定 ----------
  function facingCheck(state, dt, ctx, ui) {
    if (state.ended || state.phase !== 2) {
      state.exposure = Math.max(0, state.exposure - dt * 2);
      return;
    }
    var p = ctx.player;
    var nearDoor = p.x > 52 * 32;              // 走廊靠门一侧
    var facingDoor = p.face === 'right';
    if (nearDoor && facingDoor && !state.eyeOn) {
      state.exposure += dt;
      if (state.exposure > 0.02 && !state.flags.faceWarn) {
        state.flags.faceWarn = true;
        ui.toast('它在看着你——背对它！（往左走）');
        ui.sfx('warn');
      }
      if (state.exposure > 0.45) {
        end(state, 'turn', ui);
      }
    } else {
      state.exposure = Math.max(0, state.exposure - dt * 2);
    }
  }

  // ---------- 交互 ----------
  function interact(state, ent, ctx, ui) {
    if (state.ended || !ent || !ent.use) return;
    switch (ent.use) {

      // ===== 教室 =====
      case 'blackboard':
        addClue(state, 'c_chalk', ui);
        modal(ui, '黑板', [
          '你抹开黑板擦压住的那层灰。几个歪斜的粉笔字露出来：',
          '「别应声。」',
          '下面还有一行，被擦掉了一半：「……三下之后，门就开了。」'
        ]);
        break;

      case 'podium':
        modal(ui, '讲台', [
          '讲台抽屉里只有半截粉笔和一张皱巴巴的课程表。',
          '10 月 12 日，晚自习，21:30 结束。'
        ]);
        break;

      case 'npc_zhang':
        addClue(state, 'c_npc_zhang', ui);
        modal(ui, '张伟', [
          '「你也听到了吧？」张伟压低声音，「我奶奶以前讲过这栋楼的事。」',
          '「三层尽头那扇门没有编号。晚上九点四十，它会敲门，每晚三下。」',
          '「敲门的时候，别应声，别回头，别开门。还有——」他顿了顿，「把门顶住。它敲不满三下，就走了。」',
          '「对了，那扇门是从四楼搬下来的。门框上原本嵌着一块金子的东西，后来被人撬走了。要是能找回来嵌回去……」'
        ]);
        break;

      case 'npc_zhou':
        addClue(state, 'c_npc_zhou', ui);
        modal(ui, '周晓', [
          '「值班老师把楼梯门的锁换了，说 21:45 才会上来巡查。」',
          '她看了一眼走廊的方向：「刚才……走廊的灯是不是闪了一下？」'
        ]);
        break;

      case 'desk_pick':
        if (state.carrying) { ui.toast('你手里已经抱着一张课桌了。'); break; }
        state.carrying = 'desk';
        ent.taken = true;
        ui.sfx('step2');
        ui.toast('你抱起一张课桌——走得更慢了。把它搬到走廊尽头那扇门前（对着门按 E）。');
        break;

      // ===== 办公室 =====
      case 'log':
        addClue(state, 'c_log', ui);
        modal(ui, '校工值班日志', [
          '摊开的值班日志上，有一页被翻得很旧：',
          '「10 月 12 日。三层尽头的门没有编号，是早年间从四楼拆下来的。每晚 21:40 它会响，每晚三下。敲满三下，门就开了。」',
          '「门框上原本嵌着一块金质奖牌，后来被撬走了。要是还在，钉回去，门就敲不满三下。」'
        ]);
        break;

      case 'schedule':
        addClue(state, 'c_schedule', ui);
        modal(ui, '值班表', [
          '墙上贴着一张打印的值班表：',
          '「21:30 锁闭三层楼梯间铁门。」',
          '「21:45 巡查三层教学楼。」',
          '所以在那之前，楼梯间是出不去的。'
        ]);
        break;

      case 'cabinet':
        if (!state.items.gold) {
          state.items.gold = true;
          ui.sfx('seal');
          modal(ui, '文件柜', [
            '最底下的抽屉卡了一下，然后开了。',
            '里面躺着一枚沉甸甸的奖牌，背面刻着：大昌市第七中学 · 校长奖。',
            '你掂了掂。是真金。'
          ]);
          ui.toast('获得：黄金奖牌');
        } else {
          modal(ui, '文件柜', ['柜子里只剩一摞受潮的试卷。', '没有别的东西了。']);
        }
        break;

      case 'cooler':
        modal(ui, '饮水机', [
          '水桶早就空了。',
          '出水口下面压着一小滩暗色的水渍，一直流到门边。'
        ]);
        break;

      // ===== 厕所 =====
      case 'mirror':
        addClue(state, 'c_mirror', ui);
        modal(ui, '镜子', [
          '洗手台上方的镜子里，映着走廊。镜面里的走廊尽头，那扇门是反着开的。',
          '镜子右下角，有人用指尖蘸着暗红色的东西写了一行字：',
          '「它敲门的时候，别照门缝。」'
        ]);
        break;

      case 'sink':
        ui.toast('水龙头拧不紧，一滴，一滴。');
        break;

      case 'stall':
        modal(ui, '隔间', ['隔间里很黑。', '没有人。']);
        break;

      // ===== 走廊 =====
      case 'notice':
        addClue(state, 'c_notice', ui);
        modal(ui, '布告栏', [
          '一张寻人启事被图钉钉在最上面：',
          '「张强、刘洋，男，高二（3）班，10 月 12 日晚 21:41—21:44 间于教学楼三层失踪。」',
          '「次日于三层走廊尽头发现遗体，头颅呈 180° 反转。」',
          '备注栏有一行小字：两名学生失踪时，均独自一人。'
        ]);
        break;

      case 'hydrant':
        modal(ui, '消防栓', [
          '玻璃后面的水带已经干了。',
          '玻璃上映着走廊尽头的门。你不想多看。'
        ]);
        break;

      case 'lswitch':
        ui.sfx('click');
        modal(ui, '灯开关', [
          '你按了一下开关。',
          '开关纹丝不动，像被什么东西从里面黏住了。'
        ]);
        break;

      case 'gate':
        modal(ui, '楼梯间铁门', [
          '铁门上挂着一把崭新的挂锁。',
          '值班老师 21:45 才会上来开门。'
        ]);
        break;

      case 'door':
        useDoor(state, ui);
        break;

      default:
        break;
    }
  }

  // ---------- 无编号的门：所有分支都在这里 ----------
  function useDoor(state, ui) {
    if (state.ended) return;

    // 第二声 ~ 第三声（危险窗口）
    if (state.phase === 2) {
      if (state.eyeOn) {
        state.eye += 15;
        state.sanity = Math.max(0, state.sanity - 10);
        end(state, 'seal_eye', ui);
        return;
      }
      if (state.flashlight) { end(state, 'flashlight', ui); return; }
      end(state, 'open_door', ui);
      return;
    }
    if (state.phase >= 3) {
      ui.toast('门轴正在转动——太晚了。');
      return;
    }

    // 平静期 / 第一声之后
    if (state.carrying === 'desk') {
      state.carrying = null;
      state.doorBlocked = true;
      ui.sfx('thud');
      ui.shake(2, 0.25);
      modal(ui, '无编号的门', [
        '你把课桌斜着顶在门板后面。',
        '门后安静了一瞬，像是在听。'
      ]);
      return;
    }
    if (state.doorBlocked && state.items.gold && !state.goldUsed) {
      state.goldUsed = true;
      state.sealed = true;
      ui.sfx('seal');
      ui.flash('gold');
      modal(ui, '无编号的门', [
        '你把金牌按进门框下沿的凹槽——正正好好，像是它本来就该在那里。',
        '金牌嵌进去的一瞬间，门后传来细碎的刮擦声，像是有什么东西在往后退。',
        '你退后两步，背对着那扇门。'
      ]);
      state.pendingEnding = 'seal_gold';
      state.endAt = state.t + 1.6;
      return;
    }
    if (state.doorBlocked && !state.items.gold) {
      modal(ui, '无编号的门', [
        '门被课桌顶住了。你低头看了看门框下沿——那里有一道浅浅的长方形凹痕，像是原本嵌着什么金子的东西。',
        '（还差一块能嵌进去的东西。）'
      ]);
      return;
    }
    if (state.eyeOn && !state.clues.c_door) {
      addClue(state, 'c_door', ui);
      modal(ui, '无编号的门（鬼眼）', [
        '左眼看到的东西比肉眼多。',
        '门框下沿有一道金色的旧痕，形状像一块奖牌。',
        '门板背面，有五个发暗的指印。'
      ]);
      return;
    }
    if (state.phase === 1) {
      modal(ui, '无编号的门', [
        '第一声已经响过了。',
        '门后安静得过分。你隐约觉得，第二声响起之前，不该碰这扇门。'
      ]);
      return;
    }
    modal(ui, '无编号的门', [
      '一扇没有编号的门，锁着。',
      '门板上有很多细细的划痕，都是从里面抓出来的。'
    ]);
  }

  // ---------- 玩家动作 ----------
  function respond(state, ui) {
    if (state.ended) return;
    if (state.flags.k1 && !state.flags.res) {
      end(state, 'answer', ui);
      return;
    }
    ui.sfx('blip');
    ui.toast('你喊了一声。走廊里只有回音。');
  }

  function toggleEye(state, ui) {
    if (state.ended) return;
    state.eyeOn = !state.eyeOn;
    ui.sfx(state.eyeOn ? 'eye_on' : 'eye_off');
    ui.toast(state.eyeOn
      ? '左眼发烫——走廊里的东西变清楚了。（鬼眼复苏在涨，理智在掉）'
      : '左眼慢慢冷了下来。');
  }

  function toggleFlash(state, ui) {
    if (state.ended) return;
    state.flashlight = !state.flashlight;
    ui.sfx('click');
  }

  return {
    SEC: SEC, T1: T1, T2: T2, T3: T3, T4: T4,
    CLUES: CLUES, CLUE_ORDER: CLUE_ORDER,
    ENDINGS: ENDINGS, ENDING_ORDER: ENDING_ORDER,
    newState: newState,
    clock: clock,
    inferredRules: inferredRules,
    tick: tick,
    facingCheck: facingCheck,
    interact: interact,
    useDoor: useDoor,
    respond: respond,
    toggleEye: toggleEye,
    toggleFlash: toggleFlash
  };
})();
