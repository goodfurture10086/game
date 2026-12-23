/* 神秘复苏 · 第七中学：鬼敲门 —— 主循环、渲染、输入、界面 */
(function () {
  'use strict';

  var W = MR.WORLD, E = MR.ENGINE, A = MR.Audio, S = MR.Sprites;
  var T = W.T, VW = 960, VH = 540;

  var canvas = document.getElementById('game');
  var ctx = canvas.getContext('2d');
  ctx.imageSmoothingEnabled = false;

  var world = W.build();
  var grid = world.grid;
  var worldPxW = W.W * T, worldPxH = W.H * T;

  var lightC = document.createElement('canvas');
  lightC.width = VW; lightC.height = VH;
  var lctx = lightC.getContext('2d');

  // ---------- DOM ----------
  function $(id) { return document.getElementById(id); }
  var wrap = $('wrap'), elModal = $('modal'), elArchive = $('archive'), elTitle = $('title'), elEnding = $('ending');
  var elClock = $('clock'), elObjective = $('objective'), elPrompt = $('prompt');
  var elBarSan = $('bar-sanity'), elBarEye = $('bar-eye'), elValSan = $('val-sanity'), elValEye = $('val-eye');
  var elStFlash = $('st-flash'), elStEye = $('st-eye'), elStInv = $('st-inv'), elStArch = $('st-arch');
  var elToast = $('toast'), elBanner = $('banner');
  var elMTitle = $('m-title'), elMBody = $('m-body'), elMFoot = $('m-foot');
  var elABody = $('a-body');
  var elEKind = $('e-kind'), elETitle = $('e-title'), elEBody = $('e-body'), elEReward = $('e-reward'), elEFoot = $('e-foot');
  var elTProgress = $('t-progress');

  // ---------- 运行时状态 ----------
  var state = null, ents = [], player = null;
  var cam = { x: 0, y: 0 };
  var held = new Set();
  var time = 0, last = 0;
  var titleOpen = true, modalOpen = false, archiveOpen = false, endingOpen = false;
  var modalAt = 0, bannerTimer = 0, toastTimer = 0, hbAcc = 0;
  var shakeT = 0, shakeDur = 0, shakeAmp = 0;
  var flashes = [];
  var unlocked = loadUnlocked();
  var promptCache = '';
  var moving = false;

  // ---------- 工具 ----------
  function clamp(v, a, b) { return v < a ? a : v > b ? b : v; }
  function esc(s) { return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;'); }
  function pad2(n) { return n < 10 ? '0' + n : '' + n; }

  function loadUnlocked() {
    try { return JSON.parse(localStorage.getItem('mr_endings_v1') || '{}') || {}; } catch (e) { return {}; }
  }
  function saveUnlocked() {
    try { localStorage.setItem('mr_endings_v1', JSON.stringify(unlocked)); } catch (e) {}
  }
  function countUnlocked() {
    var n = 0;
    for (var i = 0; i < E.ENDING_ORDER.length; i++) if (unlocked[E.ENDING_ORDER[i]]) n++;
    return n;
  }

  // ---------- 预渲染：暗角与噪点 ----------
  var vignette = (function () {
    var c = document.createElement('canvas'); c.width = VW; c.height = VH;
    var x = c.getContext('2d');
    var g = x.createRadialGradient(VW / 2, VH / 2, VH * 0.34, VW / 2, VH / 2, VH * 0.86);
    g.addColorStop(0, 'rgba(0,0,0,0)');
    g.addColorStop(1, 'rgba(0,0,0,0.62)');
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

  // ---------- 暂停 / 流程 ----------
  function isPaused() {
    return titleOpen || modalOpen || archiveOpen || endingOpen || !state || !!state.ended;
  }

  function fit() {
    wrap.style.fontSize = (wrap.clientWidth / 960 * 16) + 'px';
  }

  function refreshTitleProgress() {
    elTProgress.textContent = '已收录结局 ' + countUnlocked() + '/' + E.ENDING_ORDER.length;
  }

  function showTitle() {
    titleOpen = true;
    endingOpen = false;
    modalOpen = false;
    archiveOpen = false;
    elEnding.classList.add('hidden');
    elModal.classList.add('hidden');
    elArchive.classList.add('hidden');
    elTitle.classList.remove('hidden');
    elPrompt.classList.remove('show');
    promptCache = '';
    refreshTitleProgress();
  }

  function startRun() {
    A.init();
    titleOpen = false; endingOpen = false; modalOpen = false; archiveOpen = false;
    elTitle.classList.add('hidden');
    elEnding.classList.add('hidden');
    elModal.classList.add('hidden');
    elArchive.classList.add('hidden');
    elPrompt.classList.remove('show');
    elToast.classList.remove('show');
    elBanner.classList.remove('show');
    promptCache = '';

    state = E.newState();
    ents = world.ents.map(function (e) { return Object.assign({}, e); });
    player = { x: 496, y: 330, face: 'down', moveT: 0, stepAcc: 0 };
    cam.x = clamp(player.x - VW / 2, 0, worldPxW - VW);
    cam.y = clamp(player.y - VH / 2, 0, worldPxH - VH);
    held.clear();
    moving = false;
    hbAcc = 0;
    flashes.length = 0;
    shakeT = 0;
    A.setTension(0);
    updateHud();

    openModal('21:30 · 教学楼三层', [
      '晚自习结束，教学楼三层的灯只剩走廊里还亮着两盏。',
      '张伟和周晓还在教室里磨蹭。楼梯间的铁门被人从外面锁上了——值班老师说 21:45 才会上来。',
      '你有一种说不清的感觉：今晚，三层尽头那扇没有编号的门，会响。'
    ], '按 E / Enter 关闭，开始探索');
  }

  // ---------- 弹层 ----------
  function openModal(title, lines, foot) {
    modalOpen = true;
    modalAt = performance.now();
    elMTitle.textContent = title;
    var html = '';
    for (var i = 0; i < lines.length; i++) {
      var l = lines[i];
      var quote = (l.charAt(0) === '「' || l.charAt(0) === '“') ? ' class="quote"' : '';
      html += '<p' + quote + '>' + esc(l) + '</p>';
    }
    elMBody.innerHTML = html;
    elMFoot.textContent = foot || '按 E / Enter 关闭（时间已暂停）';
    elModal.classList.remove('hidden');
  }
  function closeModal() {
    modalOpen = false;
    elModal.classList.add('hidden');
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
    var n = countClues();
    var html = '<div class="a-sec">线索（' + n + '/' + E.CLUE_ORDER.length + '）</div>';
    for (var i = 0; i < E.CLUE_ORDER.length; i++) {
      var id = E.CLUE_ORDER[i];
      if (state.clues[id]) {
        html += '<div class="clue"><b>' + esc(E.CLUES[id].name) + '</b><p>' + esc(E.CLUES[id].text) + '</p></div>';
      } else {
        html += '<div class="clue unknown">？？？ —— 尚未发现</div>';
      }
    }
    html += '<div class="a-sec">已推断的规则</div>';
    var rules = E.inferredRules(state);
    if (!rules.length) html += '<div class="clue unknown">线索还不够……</div>';
    for (var j = 0; j < rules.length; j++) {
      html += '<div class="clue rule"><b>' + esc(rules[j].name) + '</b><p>' + esc(rules[j].text) + '</p></div>';
    }
    elABody.innerHTML = html;
    elArchive.classList.remove('hidden');
  }
  function closeArchive() {
    archiveOpen = false;
    elArchive.classList.add('hidden');
  }
  function countClues() {
    var n = 0;
    for (var k in state.clues) if (state.clues[k]) n++;
    return n;
  }

  // ---------- 结局 ----------
  function onEnding(id) {
    var def = E.ENDINGS[id];
    if (!def) return;
    endingOpen = true;
    unlocked[id] = true;
    saveUnlocked();
    A.setTension(0);
    A.play(def.dead ? 'death' : 'seal');
    elEKind.textContent = def.kind + (def.grade && def.grade !== '—' ? ' · 评级 ' + def.grade : '');
    elEKind.className = 'e-kind' + (def.dead ? ' dead' : '');
    elETitle.textContent = def.title;
    elETitle.className = 'e-title' + (def.dead ? ' dead' : '');
    var html = '';
    for (var i = 0; i < def.lines.length; i++) html += '<p>' + esc(def.lines[i]) + '</p>';
    elEBody.innerHTML = html;
    var rw = '';
    if (def.reward) rw += '<div>' + esc(def.reward) + '</div>';
    if (def.hint) rw += '<div class="cost">' + esc(def.hint) + '</div>';
    elEReward.innerHTML = rw;
    elEFoot.textContent = '按 R 重新开始 · Esc 回到标题 · 已收录结局 ' + countUnlocked() + '/' + E.ENDING_ORDER.length;
    elEnding.classList.remove('hidden');
    elPrompt.classList.remove('show');
    promptCache = '';
  }

  // ---------- HUD ----------
  function setTxt(el, t) {
    if (el._t !== t) { el._t = t; el.textContent = t; }
  }
  function updateHud() {
    if (!state) return;
    setTxt(elClock, E.clock(state));
    var obj;
    if (state.phase === 0) obj = '21:45 前活下去 · 调查三层（Tab 看档案）';
    else if (state.phase === 1) obj = '第一声已经响过了……';
    else if (state.phase === 2) obj = '第二声。别应声、别回头、别开门。';
    else obj = '第三声敲完了……';
    setTxt(elObjective, obj);
    elBarSan.style.width = clamp(state.sanity, 0, 100) + '%';
    elBarEye.style.width = clamp(state.eye, 0, 100) + '%';
    setTxt(elValSan, String(Math.round(state.sanity)));
    setTxt(elValEye, String(Math.round(state.eye)));
    setTxt(elStFlash, '手电 ' + (state.flashlight ? '● 开' : '○ 关'));
    elStFlash.className = state.flashlight ? 'on' : '';
    setTxt(elStEye, '鬼眼 ' + (state.eyeOn ? '● 开' : '○ 闭'));
    elStEye.className = state.eyeOn ? 'eye-on' : '';
    var arr = [];
    if (state.carrying === 'desk') arr.push('课桌');
    if (state.items.gold && !state.goldUsed) arr.push('黄金奖牌');
    setTxt(elStInv, '持有：' + (arr.length ? arr.join(' / ') : '无'));
    setTxt(elStArch, '档案 ' + countClues() + '/' + E.CLUE_ORDER.length);
  }

  // ---------- 交互判定 ----------
  var PROMPT_STATIC = {
    blackboard: '查看 黑板', podium: '翻看 讲台',
    npc_zhang: '和张伟说话', npc_zhou: '和周晓说话',
    log: '翻看 值班日志', schedule: '查看 值班表', cabinet: '打开 文件柜', cooler: '查看 饮水机',
    mirror: '查看 镜子', sink: '查看 洗手台', stall: '查看 隔间',
    notice: '查看 布告栏', hydrant: '查看 消防栓', lswitch: '按 灯开关',
    gate: '查看 铁门', desk_pick: '搬起 课桌'
  };
  function doorPrompt() {
    if (!state) return '';
    if (state.phase === 2) return state.eyeOn ? 'E 打断它' : 'E 查看 门';
    if (state.phase >= 3) return '查看 门';
    if (state.carrying === 'desk') return 'E 用课桌堵门';
    if (state.doorBlocked && state.items.gold && !state.goldUsed) return 'E 把金牌嵌进门框';
    return 'E 查看 无编号的门';
  }
  function promptFor(e) {
    if (e.use === 'door') return doorPrompt();
    if (e.use === 'cabinet' && state && state.items.gold) return '查看 文件柜';
    return PROMPT_STATIC[e.use] || '交互';
  }
  function distToRect(px, py, e) {
    var x0 = e.x - e.w / 2, x1 = e.x + e.w / 2;
    var y0 = e.y - e.h / 2, y1 = e.y + e.h / 2;
    var dx = Math.max(x0 - px, 0, px - x1);
    var dy = Math.max(y0 - py, 0, py - y1);
    return Math.sqrt(dx * dx + dy * dy);
  }
  function nearestEnt() {
    if (!state || state.ended) return null;
    var best = null, bd = 1e9;
    for (var i = 0; i < ents.length; i++) {
      var e = ents[i];
      if (e.taken || !e.use) continue;
      var d = distToRect(player.x, player.y, e);
      var r = e.range || 44;
      if (d <= r && d < bd) { bd = d; best = e; }
    }
    return best;
  }
  function updatePrompt() {
    var e = nearestEnt();
    var txt = e ? promptFor(e) : '';
    if (txt !== promptCache) {
      promptCache = txt;
      if (txt) { elPrompt.textContent = '[ ' + txt + ' ]'; elPrompt.classList.add('show'); }
      else elPrompt.classList.remove('show');
    }
  }
  function doInteract() {
    var ent = nearestEnt();
    if (!ent) return;
    E.interact(state, ent, ctxObj, ui);
  }

  // ---------- 引擎回调 ----------
  var ui = {
    modal: function (title, lines, foot) { openModal(title, lines, foot); },
    toast: showToast,
    clue: function () {},
    ending: onEnding,
    sfx: function (name) { A.play(name); },
    shake: function (amp, dur) { shakeAmp = amp; shakeT = dur; shakeDur = dur; },
    flash: function (c) { flashes.push({ t: 0.55, max: 0.55, c: c }); },
    onKnock: function (n) {
      A.knock(n);
      ui.shake(n === 1 ? 3 : n === 2 ? 5 : 7, 0.55);
      if (n === 1) {
        showBanner('21:40', '一声闷响从走廊尽头传来。');
        showToast('走廊的灯灭了。');
      } else if (n === 2) {
        showBanner('21:41', '第二下。别应声，别回头，别开门。');
        if (state) state.flags.faceWarn = false;
      } else if (n === 3) {
        showBanner('21:42', '第三下敲完了。门轴发出一声长长的叹息。');
        A.play('creak');
        ui.flash('white');
      }
    }
  };

  var ctxObj = {
    player: null,
    inClassroom: function () {
      if (!player) return true;
      return player.x > 4 * T - 8 && player.x < 27 * T && player.y > 3 * T && player.y < 12.6 * T;
    }
  };

  // ---------- 输入 ----------
  var MOVE_KEYS = { w: 1, a: 1, s: 1, d: 1, arrowup: 1, arrowdown: 1, arrowleft: 1, arrowright: 1 };

  function normKey(e) {
    var k = e.key;
    if (k === ' ') return 'space';
    return k.toLowerCase();
  }

  function onKeyDown(e) {
    var k = normKey(e);
    if (k === 'arrowup' || k === 'arrowdown' || k === 'arrowleft' || k === 'arrowright' ||
        k === 'space' || k === 'tab' || k === 'enter') {
      e.preventDefault();
    }
    if (e.repeat) return;

    if (titleOpen) {
      if (k === 'enter' || k === 'space') { A.init(); startRun(); }
      return;
    }
    if (endingOpen) {
      if (k === 'r' || k === 'enter' || k === 'space') startRun();
      else if (k === 'escape') showTitle();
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
    if (!state || state.ended) return;

    if (MOVE_KEYS[k]) { held.add(k); return; }
    if (k === 'tab') { openArchive(); return; }
    if (k === 'r') { startRun(); return; }
    if (k === 'm') { var m = A.toggleMute(); showToast(m ? '已静音' : '已取消静音'); return; }
    if (k === 'e' || k === 'enter') { doInteract(); return; }
    if (k === 'space') { E.respond(state, ui); return; }
    if (k === 'f') { E.toggleFlash(state, ui); return; }
    if (k === 'g') { E.toggleEye(state, ui); return; }
  }

  function onKeyUp(e) {
    var k = normKey(e);
    if (held.has(k)) held.delete(k);
  }

  function bindInput() {
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    window.addEventListener('blur', function () { held.clear(); });
    elTitle.addEventListener('click', function () {
      if (titleOpen) { A.init(); startRun(); }
    });
  }

  // ---------- 碰撞 ----------
  function blocked(x, y) {
    var hw = 7, hh = 6;
    var xs = [x - hw, x + hw], ys = [y - hh, y + hh];
    for (var i = 0; i < 2; i++) {
      for (var j = 0; j < 2; j++) {
        var tx = Math.floor(xs[i] / T), ty = Math.floor(ys[j] / T);
        if (tx < 0 || ty < 0 || tx >= W.W || ty >= W.H) return true;
        if (grid[ty][tx] === 0) return true;
      }
    }
    for (var k = 0; k < world.solids.length; k++) {
      var s = world.solids[k];
      if (x + hw > s.x0 && x - hw < s.x1 && y + hh > s.y0 && y - hh < s.y1) return true;
    }
    return false;
  }

  // ---------- 更新 ----------
  function update(dt) {
    time += dt;
    if (shakeT > 0) shakeT = Math.max(0, shakeT - dt);
    for (var i = flashes.length - 1; i >= 0; i--) {
      flashes[i].t -= dt;
      if (flashes[i].t <= 0) flashes.splice(i, 1);
    }
    if (isPaused()) return;

    ctxObj.player = player;

    // 移动
    var dx = 0, dy = 0;
    if (held.has('w') || held.has('arrowup')) dy -= 1;
    if (held.has('s') || held.has('arrowdown')) dy += 1;
    if (held.has('a') || held.has('arrowleft')) dx -= 1;
    if (held.has('d') || held.has('arrowright')) dx += 1;
    moving = (dx !== 0 || dy !== 0);
    if (moving) {
      var len = Math.sqrt(dx * dx + dy * dy);
      dx /= len; dy /= len;
      var sp = state.carrying === 'desk' ? 92 : 150;
      if (state.eyeOn) sp *= 0.9;
      var nx = player.x + dx * sp * dt;
      if (!blocked(nx, player.y)) player.x = nx;
      var ny = player.y + dy * sp * dt;
      if (!blocked(player.x, ny)) player.y = ny;
      if (Math.abs(dx) >= Math.abs(dy)) player.face = dx > 0 ? 'right' : 'left';
      else player.face = dy > 0 ? 'down' : 'up';
      player.moveT += dt;
      player.stepAcc += sp * dt;
      if (player.stepAcc > 30) {
        player.stepAcc = 0;
        A.play(state.carrying === 'desk' ? 'step2' : 'step');
      }
    }
    player.x = clamp(player.x, 8, worldPxW - 8);
    player.y = clamp(player.y, 8, worldPxH - 8);
    cam.x = clamp(player.x - VW / 2, 0, worldPxW - VW);
    cam.y = clamp(player.y - VH / 2, 0, worldPxH - VH);

    // 引擎时间线
    E.tick(state, dt, ctxObj, ui);
    if (state.ended) return;
    E.facingCheck(state, dt, ctxObj, ui);
    if (state.ended) return;

    // 音频紧张度 & 心跳
    var ph = state.phase;
    A.setTension(ph === 0 ? 0 : ph === 1 ? 0.3 : (ph === 2 ? 0.85 : 1));
    if (ph >= 2) {
      hbAcc += dt;
      if (hbAcc > (ph === 3 ? 0.5 : (state.exposure > 0.05 ? 0.42 : 0.78))) {
        hbAcc = 0;
        A.play('heartbeat');
      }
    }

    updatePrompt();
    updateHud();
  }

  // ---------- 渲染：地面与墙 ----------
  function drawTiles(camX, camY) {
    var x0 = Math.max(0, Math.floor(camX / T) - 1);
    var x1 = Math.min(W.W - 1, Math.floor((camX + VW) / T) + 1);
    var y0 = Math.max(0, Math.floor(camY / T) - 1);
    var y1 = Math.min(W.H - 1, Math.floor((camY + VH) / T) + 1);
    for (var ty = y0; ty <= y1; ty++) {
      for (var tx = x0; tx <= x1; tx++) {
        var v = grid[ty][tx];
        var px = tx * T, py = ty * T;
        if (v === 0) {
          ctx.fillStyle = '#1b2128';
          ctx.fillRect(px, py, T, T);
          // 砖缝
          ctx.fillStyle = 'rgba(255,255,255,0.024)';
          ctx.fillRect(px, py + ((tx + ty) % 2 ? 8 : 16), T, 1);
          ctx.fillStyle = 'rgba(0,0,0,0.18)';
          ctx.fillRect(px + ((tx * 7 + ty * 13) % T), py, 1, T);
          var below = ty + 1 < W.H ? grid[ty + 1][tx] : 0;
          if (below > 0) {
            ctx.fillStyle = 'rgba(0,0,0,0.4)';
            ctx.fillRect(px, py + T - 12, T, 2);
            ctx.fillStyle = '#252e35';
            ctx.fillRect(px, py + T - 10, T, 10);
            ctx.fillStyle = '#3b464e';
            ctx.fillRect(px, py + T - 2, T, 2);
          }
        } else {
          var base = v === 2 ? '#2a2c2b' : v === 3 ? '#2e3a40' : '#2c332e';
          ctx.fillStyle = base;
          ctx.fillRect(px, py, T, T);
          ctx.strokeStyle = 'rgba(0,0,0,0.16)';
          ctx.lineWidth = 1;
          ctx.strokeRect(px + 0.5, py + 0.5, T - 1, T - 1);
          var h = ((tx * 73856093) ^ (ty * 19349663)) >>> 0;
          if ((h & 7) === 0) {
            ctx.fillStyle = 'rgba(255,255,255,0.04)';
            ctx.fillRect(px + (h % 24) + 4, py + ((h >> 3) % 24) + 4, 2, 2);
          }
          if ((h & 31) === 1) {
            ctx.fillStyle = 'rgba(0,0,0,0.22)';
            ctx.fillRect(px + ((h >> 5) % 26) + 2, py + ((h >> 9) % 26) + 2, 3, 2);
          }
        }
      }
    }
  }

  function fillR(x, y, w, h, c) {
    ctx.fillStyle = c;
    ctx.fillRect(Math.round(x), Math.round(y), w, h);
  }

  // ---------- 渲染：实体 ----------
  function drawEnts(camX, camY) {
    for (var i = 0; i < ents.length; i++) {
      var e = ents[i];
      if (e.taken) continue;
      if (e.x + 160 < camX || e.x - 160 > camX + VW || e.y + 120 < camY || e.y - 120 > camY + VH) continue;
      drawEntity(e);
    }
  }

  function drawEntity(e) {
    var x0 = e.x - e.w / 2, y0 = e.y - e.h / 2;
    switch (e.kind) {

      case 'blackboard': {
        fillR(x0, y0, e.w, e.h, '#4a3826');
        fillR(x0 + 3, y0 + 3, e.w - 6, e.h - 6, '#123a2c');
        ctx.textAlign = 'left';
        ctx.textBaseline = 'middle';
        ctx.font = '12px "Microsoft YaHei", sans-serif';
        ctx.fillStyle = 'rgba(235,235,225,0.45)';
        ctx.fillText('值日：张 · 10月12日', x0 + 14, y0 + 11);
        ctx.fillStyle = 'rgba(235,235,225,0.68)';
        ctx.fillText('别 应 声', x0 + e.w - 80, y0 + 17);
        ctx.fillStyle = 'rgba(235,235,225,0.26)';
        ctx.fillText('……三下之后，门就开了', x0 + 104, y0 + 18);
        break;
      }

      case 'podium': {
        fillR(x0, y0, e.w, e.h, '#4e3823');
        fillR(x0, y0, e.w, 4, '#6b4f33');
        fillR(x0 + 6, y0 + e.h - 6, e.w - 12, 6, '#2e2114');
        break;
      }

      case 'desk': {
        fillR(x0, y0, e.w, e.h, '#5f4229');
        fillR(x0, y0, e.w, 4, '#7a5837');
        fillR(x0 + 4, y0 + 8, e.w - 8, 2, 'rgba(0,0,0,0.25)');
        fillR(x0, y0 + e.h - 5, e.w, 5, '#33241a');
        if (e.use === 'desk_pick' && state && !state.doorBlocked) {
          ctx.strokeStyle = 'rgba(226,180,92,0.28)';
          ctx.lineWidth = 1;
          ctx.strokeRect(x0 - 1.5, y0 - 1.5, e.w + 3, e.h + 3);
        }
        break;
      }

      case 'npc': {
        var s = S.npc[e.who] || S.npc.zhang;
        ctx.fillStyle = 'rgba(0,0,0,0.45)';
        ctx.beginPath(); ctx.ellipse(e.x, e.y + 10, 11, 4, 0, 0, Math.PI * 2); ctx.fill();
        var bob = Math.sin(time * 2 + e.x) * 0.6;
        ctx.drawImage(s.down, Math.round(e.x - 16), Math.round(e.y + 11 - 32 + bob));
        break;
      }

      case 'schedule': {
        ctx.save();
        ctx.translate(e.x, e.y);
        ctx.rotate(-0.03);
        fillR(-e.w / 2, -e.h / 2, e.w, e.h, '#c9c4b4');
        fillR(-e.w / 2 + 4, -e.h / 2 + 4, e.w - 8, 2, '#6b665a');
        fillR(-e.w / 2 + 4, -e.h / 2 + 10, e.w - 14, 2, '#6b665a');
        fillR(-e.w / 2 + 4, -e.h / 2 + 16, e.w - 20, 2, '#6b665a');
        ctx.restore();
        break;
      }

      case 'officedesk': {
        fillR(x0, y0, e.w, e.h, '#4e3823');
        fillR(x0, y0, e.w, 5, '#6f5335');
        fillR(x0 + 8, y0 + 12, 28, 18, '#d6d0bf');
        fillR(x0 + 38, y0 + 12, 24, 18, '#c9c4b4');
        fillR(x0 + 14, y0 + 17, 16, 2, '#7d776a');
        fillR(x0 + 14, y0 + 22, 12, 2, '#7d776a');
        fillR(x0 + e.w - 28, y0 + 13, 16, 16, '#8a8f93');
        fillR(x0 + e.w - 22, y0 + 6, 4, 10, '#9aa1a6');
        break;
      }

      case 'cabinet': {
        fillR(x0, y0, e.w, e.h, '#4d575d');
        fillR(x0, y0, e.w, 2, '#6c777e');
        for (var d = 0; d < 3; d++) {
          fillR(x0 + 3, y0 + 5 + d * 18, e.w - 6, 15, '#3e474d');
          fillR(x0 + e.w / 2 - 4, y0 + 11 + d * 18, 8, 2, '#9aa4aa');
        }
        break;
      }

      case 'cooler': {
        fillR(x0 + 4, y0 + 12, e.w - 8, e.h - 12, '#aab3b8');
        fillR(x0 + 6, y0, e.w - 12, 14, '#6f8b9c');
        fillR(x0 + 10, y0 + 22, 4, 4, '#4f6d7d');
        break;
      }

      case 'mirror': {
        fillR(x0, y0, e.w, e.h, '#3a3f45');
        fillR(x0 + 2, y0 + 2, e.w - 4, e.h - 4, '#5f7480');
        fillR(x0 + 4, y0 + 6, e.w - 12, e.h - 22, 'rgba(200,220,230,0.14)');
        fillR(x0 + 4, y0 + e.h - 22, 12, 2, 'rgba(170,34,28,0.85)');
        fillR(x0 + 5, y0 + e.h - 17, 9, 2, 'rgba(170,34,28,0.7)');
        fillR(x0 + 4, y0 + e.h - 12, 11, 2, 'rgba(170,34,28,0.6)');
        break;
      }

      case 'sink': {
        fillR(x0, y0, e.w, e.h, '#9aa3a8');
        ctx.fillStyle = '#c9d2d6';
        ctx.beginPath(); ctx.ellipse(e.x, e.y + 2, e.w / 2 - 6, e.h / 2 - 6, 0, 0, Math.PI * 2); ctx.fill();
        ctx.fillStyle = '#55636c';
        ctx.beginPath(); ctx.ellipse(e.x, e.y + 2, e.w / 2 - 10, e.h / 2 - 9, 0, 0, Math.PI * 2); ctx.fill();
        fillR(e.x - 2, y0 - 8, 4, 10, '#7e8a92');
        break;
      }

      case 'stall': {
        fillR(x0, y0, e.w, e.h, '#4a5258');
        fillR(x0, y0, e.w, 3, '#6a737a');
        fillR(x0 + e.w - 12, y0 + 10, 3, e.h - 26, '#22282c');
        fillR(x0 + 8, y0 + 8, e.w - 30, 2, 'rgba(255,255,255,0.06)');
        break;
      }

      case 'notice': {
        fillR(x0, y0, e.w, e.h, '#5f4a2c');
        fillR(x0 + 2, y0 + 2, e.w - 4, e.h - 4, '#775c37');
        fillR(x0 + 10, y0 + 5, 32, e.h - 10, '#d0cabb');
        fillR(x0 + 48, y0 + 6, 26, e.h - 12, '#c5bfae');
        fillR(x0 + 80, y0 + 5, 36, e.h - 9, '#d8d2c2');
        fillR(x0 + 14, y0 + 9, 22, 2, '#6b665a');
        fillR(x0 + 14, y0 + 13, 18, 2, '#6b665a');
        break;
      }

      case 'hydrant': {
        fillR(x0, y0, e.w, e.h, '#8d2a24');
        fillR(x0 + 4, y0 + 5, e.w - 8, 10, 'rgba(210,220,225,0.6)');
        fillR(x0 + 6, y0 + 20, e.w - 12, 4, '#5c1a16');
        break;
      }

      case 'lswitch': {
        fillR(x0, y0, e.w, e.h, '#c6ccd0');
        fillR(x0 + 4, y0 + 5, 6, 8, '#7d878d');
        break;
      }

      case 'gate': {
        fillR(x0, y0, e.w, e.h, '#2a3138');
        for (var g = 0; g < 4; g++) fillR(x0 + 3 + g * 6, y0 + 3, 3, e.h - 6, '#59636b');
        fillR(x0 + e.w / 2 - 5, y0 + e.h / 2, 10, 12, '#c9a441');
        fillR(x0 + e.w / 2 - 2, y0 + e.h / 2 + 3, 4, 5, '#3a2f14');
        break;
      }

      case 'door': {
        fillR(x0 - 4, y0 - 4, e.w + 8, e.h + 8, '#241d18');
        fillR(x0, y0, e.w, e.h, '#3a3129');
        fillR(x0 + 3, y0 + 6, e.w - 6, 20, '#2e2620');
        fillR(x0 + 3, y0 + e.h - 28, e.w - 6, 22, '#2e2620');
        fillR(x0, y0 + 2, 2, e.h - 4, '#0a0b0d');
        fillR(x0 + 6, y0 + 34, 12, 1, 'rgba(200,190,170,0.22)');
        fillR(x0 + 8, y0 + 38, 10, 1, 'rgba(200,190,170,0.18)');
        fillR(x0 + 5, y0 + 42, 13, 1, 'rgba(200,190,170,0.2)');
        break;
      }

      default: break;
    }
  }

  // 门口的附加物：堵门的课桌、嵌进门框的金牌
  function drawDoorExtras() {
    if (!state) return;
    if (state.doorBlocked) {
      var dx = 1902, dy = 480;
      fillR(dx - 9, dy - 24, 20, 48, '#5f4229');
      fillR(dx - 9, dy - 24, 20, 4, '#7a5837');
      fillR(dx - 9, dy + 19, 20, 5, '#33241a');
    }
    if (state.goldUsed) {
      fillR(1924, 474, 10, 12, '#d9a441');
      fillR(1926, 476, 6, 3, '#f3d68a');
    }
  }

  // ---------- 渲染：玩家 ----------
  function drawPlayer() {
    var p = player;
    ctx.fillStyle = 'rgba(0,0,0,0.5)';
    ctx.beginPath(); ctx.ellipse(p.x, p.y + 11, 12, 4.5, 0, 0, Math.PI * 2); ctx.fill();
    var sp = (p.face === 'up') ? S.player.up : S.player.down;
    var bob = 0;
    if (moving) bob = Math.sin(p.moveT * 11) * 1.6;
    var dy = Math.round(p.y + 11 - 32 + bob);
    if (p.face === 'left') {
      ctx.save();
      ctx.translate(p.x, 0);
      ctx.scale(-1, 1);
      ctx.drawImage(sp, -16, dy);
      ctx.restore();
    } else {
      ctx.drawImage(sp, Math.round(p.x - 16), dy);
    }
    if (state && state.carrying === 'desk') {
      fillR(p.x - 13, p.y - 42 + bob, 26, 10, '#5f4229');
      fillR(p.x - 13, p.y - 42 + bob, 26, 3, '#7a5837');
      fillR(p.x - 13, p.y - 35 + bob, 26, 3, '#33241a');
    }
  }

  // ---------- 渲染：光照 ----------
  function cutCircle(c, x, y, r, a) {
    var g = c.createRadialGradient(x, y, r * 0.12, x, y, r);
    g.addColorStop(0, 'rgba(0,0,0,' + a + ')');
    g.addColorStop(0.55, 'rgba(0,0,0,' + (a * 0.55) + ')');
    g.addColorStop(1, 'rgba(0,0,0,0)');
    c.fillStyle = g;
    c.beginPath();
    c.arc(x, y, r, 0, Math.PI * 2);
    c.fill();
  }

  function drawLighting(shx, shy, camX, camY) {
    lctx.setTransform(1, 0, 0, 1, 0, 0);
    lctx.globalCompositeOperation = 'source-over';
    lctx.clearRect(0, 0, VW, VH);
    var dark = 0.88;
    if (state && state.phase >= 1) dark = 0.935;
    lctx.fillStyle = 'rgba(3,4,7,' + dark + ')';
    lctx.fillRect(0, 0, VW, VH);
    lctx.globalCompositeOperation = 'destination-out';

    var px = player.x - camX + shx, py = player.y - camY + shy;
    cutCircle(lctx, px, py, 92, 0.5);
    if (state && state.flashlight) {
      var fl = 0.86 + 0.14 * Math.sin(time * 29) * Math.sin(time * 7.3);
      cutCircle(lctx, px, py - 4, 262 * fl, 0.96);
    }
    if (state && state.eyeOn) cutCircle(lctx, px, py, 178, 0.8);
    if (state && state.phase === 2) {
      var dxp = 1936 - camX + shx, dyp = 480 - camY + shy;
      cutCircle(lctx, dxp, dyp, 66 + 10 * Math.sin(time * 9), 0.55);
    }

    lctx.globalCompositeOperation = 'source-over';
    ctx.drawImage(lightC, 0, 0);
  }

  function drawGhostHand(cx, cy) {
    var pulse = 0.55 + 0.35 * Math.sin(time * 7);
    var g = ctx.createRadialGradient(cx - 14, cy, 2, cx - 14, cy, 48);
    g.addColorStop(0, 'rgba(190,34,26,' + (0.5 * pulse) + ')');
    g.addColorStop(1, 'rgba(120,10,10,0)');
    ctx.fillStyle = g;
    ctx.beginPath(); ctx.arc(cx - 14, cy, 48, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = 'rgba(196,204,196,0.92)';
    ctx.fillRect(cx - 22, cy - 10, 14, 24);
    for (var i = 0; i < 4; i++) ctx.fillRect(cx - 27, cy - 14 + i * 8, 9, 5);
    ctx.fillStyle = 'rgba(255,255,255,0.28)';
    for (var j = 0; j < 4; j++) ctx.fillRect(cx - 20, cy - 12 + j * 8, 3, 2);
  }

  // ---------- 渲染：光照之后（鬼眼视野等） ----------
  function drawAfterLight(shx, shy, camX, camY) {
    if (!state || !player) return;
    var px = player.x - camX + shx, py = player.y - camY + shy;

    if (state.eyeOn) {
      ctx.fillStyle = 'rgba(140,18,18,0.075)';
      ctx.fillRect(0, 0, VW, VH);
      // 左眼光点
      var eg = ctx.createRadialGradient(px, py - 7, 1, px, py - 7, 26);
      eg.addColorStop(0, 'rgba(255,120,90,0.85)');
      eg.addColorStop(0.4, 'rgba(220,40,30,0.5)');
      eg.addColorStop(1, 'rgba(140,10,10,0)');
      ctx.fillStyle = eg;
      ctx.beginPath(); ctx.arc(px, py - 7, 26, 0, Math.PI * 2); ctx.fill();

      // 灵异痕迹：标出可调查点
      var marks = { blackboard: 1, notice: 1, mirror: 1, schedule: 1, cabinet: 1, door: 1 };
      for (var i = 0; i < ents.length; i++) {
        var e = ents[i];
        if (!marks[e.use] || e.taken) continue;
        if (e.use === 'cabinet' && state.items.gold) continue;
        if (e.use === 'door' && (state.clues.c_door || state.doorBlocked)) continue;
        var sx = e.x - camX + shx, sy = e.y - camY + shy;
        if (sx < -40 || sx > VW + 40 || sy < -40 || sy > VH + 40) continue;
        var rr = 8 + 3 * Math.sin(time * 5 + e.x);
        var mg = ctx.createRadialGradient(sx, sy, 1, sx, sy, rr * 2);
        mg.addColorStop(0, 'rgba(255,110,80,0.7)');
        mg.addColorStop(1, 'rgba(160,20,20,0)');
        ctx.fillStyle = mg;
        ctx.beginPath(); ctx.arc(sx, sy, rr * 2, 0, Math.PI * 2); ctx.fill();
      }

      // 门后的手
      if (state.phase >= 1 && state.phase <= 3) {
        drawGhostHand(1936 - camX + shx, 480 - camY + shy);
      }
    }

    // 面向门的暴露警告
    if (state.exposure > 0.05) {
      var a = Math.min(0.34, state.exposure * 0.8);
      ctx.fillStyle = 'rgba(120,16,14,' + a + ')';
      ctx.fillRect(0, 0, VW, VH);
    }
  }

  // ---------- 渲染：后期 ----------
  function drawPost() {
    ctx.drawImage(vignette, 0, 0);
    ctx.save();
    ctx.globalAlpha = 0.5;
    ctx.translate(-(Math.random() * 128 | 0), -(Math.random() * 128 | 0));
    ctx.fillStyle = noisePat;
    ctx.fillRect(0, 0, VW + 128, VH + 128);
    ctx.restore();
    for (var i = 0; i < flashes.length; i++) {
      var f = flashes[i];
      var k = Math.max(0, f.t / f.max);
      ctx.fillStyle = f.c === 'gold'
        ? 'rgba(226,180,92,' + (0.34 * k) + ')'
        : 'rgba(200,220,230,' + (0.3 * k) + ')';
      ctx.fillRect(0, 0, VW, VH);
    }
  }

  // ---------- 总渲染 ----------
  function render() {
    var shx = 0, shy = 0;
    if (shakeT > 0 && shakeDur > 0) {
      var k = shakeT / shakeDur;
      var a = shakeAmp * k;
      shx = (Math.random() * 2 - 1) * a;
      shy = (Math.random() * 2 - 1) * a;
    }
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.fillStyle = '#050608';
    ctx.fillRect(0, 0, VW, VH);
    if (!player) return;

    var camX = Math.round(cam.x), camY = Math.round(cam.y);
    ctx.save();
    ctx.translate(-camX + shx, -camY + shy);
    drawTiles(camX, camY);
    drawEnts(camX, camY);
    if (state) drawDoorExtras();
    drawPlayer();
    ctx.restore();

    drawLighting(shx, shy, camX, camY);
    drawAfterLight(shx, shy, camX, camY);
    drawPost();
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

  // 调试 / 自动化测试用（不改游戏行为）
  window.__mrDebug = {
    get: function () { return { player: player, state: state, ents: ents }; }
  };

  function init() {
    fit();
    window.addEventListener('resize', fit);
    bindInput();
    refreshTitleProgress();
    requestAnimationFrame(loop);
  }

  init();
})();
