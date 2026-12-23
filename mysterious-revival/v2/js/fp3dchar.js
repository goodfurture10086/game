/* 神秘复苏 · 真 3D 低模人物 / 假人 / 尸体 / 鬼的影体（纯 Three.js 几何体拼，零外部素材）
   给 fp3d.js 用：把原先的 2D 纸片人（NPC、假人、尸体）换成有体积的 3D 低模；鬼保留手绘 2D 立绘做「脸面」，
   身后加一层 3D 影体（按鬼种调身高 / 耸肩 / 手臂姿势）撑出体积。
   对外：MR.FP3DCHAR.build(kind, opts) → { grp, ... }；MR.FP3DCHAR.update(obj, t, dt, opts)；MR.FP3DCHAR.dispose(obj) */
window.MR = window.MR || {};
MR.FP3DCHAR = (function () {
  'use strict';
  var geoCache = {}, matCache = {};

  var DIM = 0.46;   // 手电 + 眼睛补光离得近，材质整体压暗一点，别被照成白块
  function lin(hex, noDim) {
    var n = parseInt(hex.replace('#', ''), 16);
    var k = noDim ? 1 : DIM;
    return [Math.pow(((n >> 16) & 255) / 255, 2.2) * k, Math.pow(((n >> 8) & 255) / 255, 2.2) * k, Math.pow((n & 255) / 255, 2.2) * k];
  }
  function M(hex, rough, metal, emis) {
    var k = hex + '|' + rough + '|' + (metal || 0) + '|' + (emis || '');
    if (!matCache[k]) {
      var c = lin(hex);
      var o = { color: new THREE.Color(c[0], c[1], c[2]), roughness: rough == null ? 0.82 : rough, metalness: metal || 0 };
      if (emis) { var e = lin(emis); o.emissive = new THREE.Color(e[0], e[1], e[2]); }
      matCache[k] = new THREE.MeshStandardMaterial(o);
    }
    return matCache[k];
  }
  function G(k, f) { if (!geoCache[k]) geoCache[k] = f(); return geoCache[k]; }
  // 共用单位几何体（靠 scale 调尺寸，省内存）
  function geoOf(t) {
    if (t === 'box') return G('box', function () { return new THREE.BoxGeometry(1, 1, 1); });
    if (t === 'cyl') return G('cyl', function () { return new THREE.CylinderGeometry(0.5, 0.5, 1, 12); });
    if (t === 'cylT') return G('cylT', function () { return new THREE.CylinderGeometry(0.5, 0.38, 1, 12); });   // 上宽下窄（躯干）
    if (t === 'cylL') return G('cylL', function () { return new THREE.CylinderGeometry(0.36, 0.5, 1, 12); });   // 上窄下宽（衣摆）
    if (t === 'sph') return G('sph', function () { return new THREE.SphereGeometry(0.5, 12, 9); });
    if (t === 'torus') return G('torus', function () { return new THREE.TorusGeometry(0.5, 0.18, 8, 16); });
    if (t === 'cone') return G('cone', function () { return new THREE.ConeGeometry(0.5, 1, 12); });
    return G('box', function () { return new THREE.BoxGeometry(1, 1, 1); });
  }
  function part(parent, t, hex, x, y, z, sx, sy, sz, rough, metal, emis) {
    var m = new THREE.Mesh(geoOf(t), M(hex, rough, metal, emis));
    m.position.set(x, y, z); m.scale.set(sx, sy, sz);
    parent.add(m); return m;
  }
  function grp(parent, x, y, z) { var g = new THREE.Group(); g.position.set(x, y, z); if (parent) parent.add(g); return g; }

  // ---------- 活人配色（和 fp.js 的 makePerson 五套一一对应）----------
  var PERSON_PAL = [
    { coat: '#2a2f36', pants: '#1a1c20', skin: '#8a7462', hair: '#15120f', shirt: '#3a4048' },
    { coat: '#332c27', pants: '#18191c', skin: '#93795f', hair: '#0e0c0a', shirt: '#47403a' },
    { coat: '#243436', pants: '#181c1e', skin: '#8c7663', hair: '#141210', shirt: '#34474a' },
    { coat: '#3e392f', pants: '#1c1a16', skin: '#917a64', hair: '#17130f', shirt: '#4c463a', lamp: true },
    { coat: '#443a4b', pants: '#1b1a21', skin: '#8e7565', hair: '#110f13', shirt: '#4a4052' }
  ];

  // 通用人形：返回带关节引用的小人（身高 ≈ 1.14 世界单位，脚底在 y=0，面朝 +z）
  function buildHuman(pal, opt) {
    opt = opt || {};
    var slim = opt.slim ? 0.9 : 1;
    var root = new THREE.Group();
    var rig = { grp: root, kind: 'char' };

    // 腿：髋关节 → 大腿 → 膝关节 → 小腿 + 鞋
    function leg(sx) {
      var hip = grp(root, sx * 0.085 * slim, 0.56, 0);
      part(hip, 'cyl', pal.pants, 0, -0.14, 0, 0.13 * slim, 0.29, 0.135 * slim);
      var knee = grp(hip, 0, -0.285, 0);
      part(knee, 'cyl', pal.pants, 0, -0.115, 0, 0.108 * slim, 0.24, 0.115 * slim);
      part(knee, 'box', pal.shoe || '#0d0e10', 0, -0.238, 0.045, 0.115, 0.075, 0.22);
      return { hip: hip, knee: knee };
    }
    var L = leg(-1), R = leg(1);
    rig.hipL = L.hip; rig.kneeL = L.knee; rig.hipR = R.hip; rig.kneeR = R.knee;

    // 躯干（挂在根上，呼吸时轻微缩放）
    var torso = grp(root, 0, 0.56, 0);
    rig.torso = torso;
    part(torso, 'box', pal.pants, 0, 0.03, 0, 0.3 * slim, 0.13, 0.2 * slim, 0.85);            // 胯
    part(torso, 'cylT', pal.coat, 0, 0.29, 0, 0.37 * slim, 0.44, 0.235 * slim, 0.86);          // 上身（肩宽腰窄）
    if (opt.longCoat) part(torso, 'cylL', pal.coat, 0, 0.02, 0, 0.36 * slim, 0.26, 0.235 * slim, 0.86);   // 长外套下摆
    part(torso, 'sph', pal.coat, -0.175 * slim, 0.45, 0, 0.13, 0.12, 0.185, 0.86);              // 肩
    part(torso, 'sph', pal.coat, 0.175 * slim, 0.45, 0, 0.13, 0.12, 0.185, 0.86);
    part(torso, 'box', pal.shirt || '#3a3a3a', 0, 0.33, 0.108, 0.072, 0.36, 0.02, 0.8);        // 敞开的衣襟
    part(torso, 'box', '#15130f', 0, 0.075, 0, 0.31 * slim, 0.045, 0.212 * slim, 0.7);          // 腰带
    part(torso, 'box', '#8a7a4a', 0, 0.075, 0.108, 0.045, 0.045, 0.012, 0.4, 0.6);              // 带扣
    if (!opt.noButtons) {
      part(torso, 'sph', '#c8b070', -0.022, 0.46, 0.112, 0.022, 0.022, 0.016, 0.4, 0.5);
      part(torso, 'sph', '#c8b070', -0.022, 0.37, 0.116, 0.022, 0.022, 0.016, 0.4, 0.5);
      part(torso, 'sph', '#c8b070', -0.022, 0.28, 0.118, 0.022, 0.022, 0.016, 0.4, 0.5);
    }
    // 领口
    part(torso, 'cyl', pal.coat, 0, 0.5, 0, 0.14, 0.06, 0.13, 0.85);

    // 头（脖子 → 头 → 头发 → 五官）
    var head = grp(torso, 0, 0.495, 0);
    rig.head = head;
    part(head, 'cyl', pal.skin, 0, -0.012, 0, 0.078, 0.065, 0.078, 0.75);
    part(head, 'sph', pal.skin, 0, 0.105, 0.004, 0.158, 0.185, 0.168, 0.72);
    if (!opt.bald) {
      part(head, 'sph', pal.hair, 0, 0.15, -0.014, 0.17, 0.125, 0.176, 0.9);
      part(head, 'box', pal.hair, 0, 0.1, -0.07, 0.155, 0.13, 0.062, 0.9);
      if (opt.cap) part(head, 'cyl', pal.capColor || '#2c2a26', 0, 0.195, 0.01, 0.182, 0.032, 0.19, 0.85);
    }
    if (!opt.noFace) {
      part(head, 'box', '#0b0a09', -0.032, 0.108, 0.08, 0.024, 0.012, 0.012, 0.6);
      part(head, 'box', '#0b0a09', 0.032, 0.108, 0.08, 0.024, 0.012, 0.012, 0.6);
      part(head, 'box', '#5a3a32', 0, 0.054, 0.078, 0.036, 0.008, 0.012, 0.6);
    }

    // 手臂：肩 → 上臂 → 肘 → 前臂 → 手
    function arm(sx) {
      var sh = grp(torso, sx * 0.185 * slim, 0.44, 0);
      part(sh, 'cyl', pal.coat, 0, -0.135, 0, 0.086, 0.28, 0.092, 0.86);
      var el = grp(sh, 0, -0.27, 0);
      part(el, 'cyl', pal.coat, 0, -0.12, 0, 0.086, 0.25, 0.09, 0.86);
      part(el, 'sph', pal.skin, 0, -0.265, 0, 0.088, 0.095, 0.085, 0.75);
      return { sh: sh, el: el };
    }
    var AL = arm(-1), AR = arm(1);
    rig.armL = AL.sh; rig.elbowL = AL.el; rig.armR = AR.sh; rig.elbowR = AR.el;
    rig.armL.rotation.z = 0.1; rig.armR.rotation.z = -0.1;

    if (pal.lamp) {
      var lm = part(rig.elbowR, 'box', '#ffe9b0', 0, -0.33, 0.04, 0.055, 0.075, 0.055, 0.4, 0, '#c8a860');
      rig.lamp = lm;
    }
    rig.grp.traverse(function (o) { if (o.isMesh && o.material && o.material.isMeshStandardMaterial) { o.castShadow = false; } });
    rig._yaw = 0; rig._ph = opt.phase || 0; rig._t = 0;
    return rig;
  }

  // ---------- 假人（白塑料模特，可选无头）----------
  function buildMannequin(headless) {
    var pal = { coat: '#d8d5cc', pants: '#cfccc3', skin: '#dedbd2', hair: '#d8d5cc', shoe: '#bdb9ae' };
    var r = buildHuman(pal, { slim: 1, bald: headless, noFace: true, noButtons: true, phase: 1.3 });
    if (headless) {
      // 去掉头，留颈口断面
      while (r.head.children.length) r.head.remove(r.head.children[0]);
      part(r.head, 'cyl', '#8e8a80', 0, 0.0, 0, 0.1, 0.07, 0.1, 0.8);
    }
    // 塑料反光 & 收臂
    r.grp.traverse(function (o) { if (o.isMesh) { o.material = o.material.clone(); o.material.roughness = 0.32; o.material.metalness = 0.05; } });
    r.armL.rotation.z = 0.04; r.armR.rotation.z = -0.04;
    r.kind = 'mannequin';
    return r;
  }

  // ---------- 尸体（躺地的低模）----------
  function buildCorpse() {
    var pal = { coat: '#2c2f34', pants: '#1a1c20', skin: '#8a7462', hair: '#14110e', shirt: '#3a3d42', shoe: '#0d0e10' };
    var r = buildHuman(pal, { bald: false, phase: 2.1 });
    // 仰面躺下：整个人绕脚底向后倒，再摆开手脚
    r.grp.rotation.x = -Math.PI / 2;
    r.grp.position.y = 0.13;
    r.hipL.rotation.x = -0.16; r.hipR.rotation.x = 0.2; r.kneeL.rotation.x = 0.25; r.kneeR.rotation.x = 0.5;
    r.armL.rotation.z = 0.9; r.armR.rotation.z = -1.05; r.armL.rotation.x = -0.3; r.armR.rotation.x = 0.35;
    r.elbowL.rotation.x = -0.4; r.elbowR.rotation.x = -0.2;
    r.head.rotation.y = 0.5;
    r.kind = 'corpse';
    return r;
  }

  // ---------- 鬼的影体（按鬼种：身高 / 宽窄 / 佝偻 / 手臂姿势 / 特殊物）----------
  var GHOST_CFG = {
    ying:     { h: 1.3,  w: 0.30, hunch: 0.05, arm: 'long' },
    ku:       { h: 0.98, w: 0.32, hunch: 0.5,  arm: 'face' },
    sheng:    { h: 1.34, w: 0.0,  hunch: 0,    arm: 'rope' },
    qiao:     { h: 1.2,  w: 0.29, hunch: 0.14, arm: 'knock' },
    jing:     { h: 1.05, w: 0.0,  hunch: 0,    arm: 'mirror' },
    guiying:  { h: 1.34, w: 0.32, hunch: 0.08, arm: 'spread' },
    guicha:   { h: 1.46, w: 0.42, hunch: 0.0,  arm: 'down', hat: true },
    jiaoming: { h: 1.24, w: 0.3,  hunch: 0.32, arm: 'down', mouth: true },
    paijian:  { h: 1.22, w: 0.3,  hunch: 0.1,  arm: 'reach' },
    kesou:    { h: 1.06, w: 0.29, hunch: 0.55, arm: 'knee' },
    guihua:   { h: 1.12, w: 0.34, hunch: 0.18, arm: 'down', frame: true }
  };

  function buildGhostBody(kind, red) {
    var cfg = GHOST_CFG[kind] || GHOST_CFG.ying;
    var col = red ? '#230807' : '#0a0b0d', col2 = red ? '#3a0d0b' : '#111316';
    var mat = new THREE.MeshStandardMaterial({
      color: new THREE.Color(lin(col)[0], lin(col)[1], lin(col)[2]), roughness: 1, metalness: 0,
      transparent: true, opacity: red ? 0.72 : 0.8, emissive: new THREE.Color(lin(red ? '#3c0c0a' : '#050607')[0], lin(red ? '#3c0c0a' : '#050607')[1], lin(red ? '#3c0c0a' : '#050607')[2])
    });
    function gm(parent, t, x, y, z, sx, sy, sz) { var m = new THREE.Mesh(geoOf(t), mat); m.position.set(x, y, z); m.scale.set(sx, sy, sz); parent.add(m); return m; }
    var root = new THREE.Group();
    var o = { grp: root, kind: 'ghost', cfg: cfg, red: !!red, _ph: 0.7, _yaw: 0 };

    if (cfg.arm === 'rope') {
      // 吊绳：上头一根绳 + 下面一个绳套
      var rope = new THREE.Group(); root.add(rope); o.body = rope;
      gm(rope, 'cyl', 0, 1.03, 0, 0.03, 1.0, 0.03);
      gm(rope, 'torus', 0, 0.46, 0, 0.36, 0.42, 0.36).rotation.x = Math.PI / 2;
      o.h = cfg.h;
      return o;
    }
    if (cfg.arm === 'mirror') {
      // 镜子：一个立着的椭圆镜面
      var mir = new THREE.Group(); root.add(mir); o.body = mir;
      gm(mir, 'sph', 0, 0.55, 0, 0.56, 1.05, 0.07);
      gm(mir, 'cyl', 0, 0.03, 0, 0.2, 0.06, 0.16);
      o.h = cfg.h;
      return o;
    }

    var h = cfg.h, w = cfg.w, hunch = cfg.hunch;
    var body = grp(root, 0, 0, 0); o.body = body;
    // 下摆（拖地的袍 / 雾状躯干）
    gm(body, 'cylL', 0, 0.3, 0, w * 1.05, 0.62, w * 0.8);
    // 躯干
    var tor = grp(body, 0, 0.62, 0);
    tor.rotation.x = hunch * 0.55; o.torso = tor;
    gm(tor, 'cylT', 0, h * 0.24, 0, w * 1.0, h * 0.46, w * 0.72);
    // 肩
    gm(tor, 'sph', -w * 0.5, h * 0.45, 0, w * 0.5, w * 0.42, w * 0.55);
    gm(tor, 'sph', w * 0.5, h * 0.45, 0, w * 0.5, w * 0.42, w * 0.55);
    // 头
    var hd = grp(tor, 0, h * 0.5, 0); o.head = hd; hd.rotation.x = hunch * 0.5;
    gm(hd, 'cyl', 0, 0.02, 0, 0.075, 0.09, 0.075);
    gm(hd, 'sph', 0, h * 0.1, 0.01, w * 0.62, h * 0.17, w * 0.64);
    if (cfg.hat) gm(hd, 'cyl', 0, h * 0.19, 0, w * 0.95, 0.09, w * 0.95);      // 鬼差的高帽
    if (cfg.mouth) gm(hd, 'sph', 0, h * 0.065, w * 0.18, w * 0.42, h * 0.13, w * 0.3);   // 鬼叫名的大嘴
    if (cfg.frame) { gm(body, 'box', 0, 0.62, 0, 0.62, 0.86, 0.06); }
    // 手臂
    function gArm(sx, pose) {
      var sh = grp(tor, sx * w * 0.52, h * 0.42, 0);
      var upLen = h * 0.3, foLen = h * 0.3;
      gm(sh, 'cyl', 0, -upLen / 2, 0, 0.085, upLen, 0.085);
      var el = grp(sh, 0, -upLen, 0);
      gm(el, 'cyl', 0, -foLen / 2, 0, 0.07, foLen, 0.07);
      // 手：细长指爪
      for (var fi = -1; fi <= 1; fi++) gm(el, 'cyl', fi * 0.035, -foLen - 0.07, 0.01, 0.022, 0.17, 0.022);
      return { sh: sh, el: el };
    }
    var aL = gArm(-1, cfg.arm), aR = gArm(1, cfg.arm);
    o.armL = aL.sh; o.armR = aR.sh; o.elbowL = aL.el; o.elbowR = aR.el;
    if (cfg.arm === 'long') { o.armL.rotation.z = 0.14; o.armR.rotation.z = -0.14; o.elbowL.rotation.x = -0.15; o.elbowR.rotation.x = -0.15; }
    else if (cfg.arm === 'spread') { o.armL.rotation.z = 0.95; o.armR.rotation.z = -0.95; }
    else if (cfg.arm === 'face') { o.armL.rotation.x = -1.5; o.armR.rotation.x = -1.5; o.armL.rotation.z = -0.3; o.armR.rotation.z = 0.3; o.elbowL.rotation.x = -1.4; o.elbowR.rotation.x = -1.4; }
    else if (cfg.arm === 'knock') { o.armR.rotation.x = -1.5; o.elbowR.rotation.x = -0.6; o.armL.rotation.z = 0.18; o.elbowL.rotation.x = -0.2; }
    else if (cfg.arm === 'reach') { o.armL.rotation.x = -1.25; o.elbowL.rotation.x = -0.25; o.armR.rotation.z = -0.16; }
    else if (cfg.arm === 'knee') { o.armL.rotation.x = -0.85; o.armR.rotation.x = -0.85; o.elbowL.rotation.x = -1.3; o.elbowR.rotation.x = -1.3; }
    else { o.armL.rotation.z = 0.12; o.armR.rotation.z = -0.12; }
    o.h = h;
    return o;
  }

  // ---------- 动画 ----------
  function update(o, t, dt, opt) {
    if (!o) return;
    opt = opt || {};
    dt = Math.min(0.05, dt || 0.016);
    var ph = o._ph || (o._ph = 0);
    if (o.kind === 'ghost') {
      var b = o.body, cfg = o.cfg;
      if (!b) return;
      b.position.y = Math.sin(t * 2.0 + ph) * 0.012 + (opt.hover || 0);
      b.rotation.z = Math.sin(t * 1.3 + ph) * 0.018;
      if (o.torso) o.torso.rotation.x = cfg.hunch * 0.55 + Math.sin(t * 1.7 + ph) * 0.03;
      if (o.armR && cfg.arm === 'knock') o.armR.rotation.x = -1.5 + Math.sin(t * 9) * 0.25 * (opt.walk ? 1 : 0.35);
      if (o.armL && cfg.arm === 'reach') o.armL.rotation.x = -1.25 + Math.sin(t * 2.2) * 0.1;
      if (o.head) o.head.rotation.z = Math.sin(t * 1.1 + ph) * 0.06;
      return;
    }
    // 人形（活人 / 假人 / 尸体）
    var g = o.grp;
    if (o.kind === 'corpse') return;                      // 躺地的静止
    var walk = opt.walk || 0, crouch = opt.crouch || 0, peek = opt.peek || 0;
    var phw = (opt.walkPhase != null) ? opt.walkPhase : (t * 5.0 + ph);
    ph += dt * 1.5;
    // 朝向（缓动转到目标）
    if (opt.faceYaw != null) {
      var dy = opt.faceYaw - (o._yaw || 0);
      while (dy > Math.PI) dy -= Math.PI * 2;
      while (dy < -Math.PI) dy += Math.PI * 2;
      o._yaw = (o._yaw || 0) + dy * Math.min(1, dt * 5.5);
      g.rotation.y = o._yaw;
    }
    // 呼吸 / 驼背 / 蹲
    var br = Math.sin(ph * 1.1) * 0.012;
    o.torso.scale.y = 1 + br;
    o.torso.rotation.x = crouch * 0.42 + peek * 0.34 + Math.sin(ph * 0.7) * 0.012;
    g.position.y = -crouch * 0.22 + walk * Math.abs(Math.sin(phw)) * 0.022;
    // 腿
    var swing = Math.sin(phw) * 0.62 * walk;
    var cHip = crouch * 1.15, cKnee = crouch * 1.65;
    o.hipL.rotation.x = swing - cHip; o.hipR.rotation.x = -swing - cHip;
    o.kneeL.rotation.x = Math.max(0, -Math.sin(phw) * 0.7 * walk) + cKnee;
    o.kneeR.rotation.x = Math.max(0, Math.sin(phw) * 0.7 * walk) + cKnee;
    // 手臂（反向摆）
    var idle = Math.sin(ph * 1.1) * 0.03;
    o.armL.rotation.x = -swing * 0.7 + idle - peek * 0.2; o.armR.rotation.x = swing * 0.7 + idle - peek * 0.2;
    o.elbowL.rotation.x = -0.12 - Math.max(0, swing) * 0.5 - peek * 0.3;
    o.elbowR.rotation.x = -0.12 - Math.max(0, -swing) * 0.5 - peek * 0.3;
    // 头：没人看的时候轻轻左右张望；近处看着玩家
    var hd = o.head;
    if (opt.lookPlayer) { hd.rotation.y = 0; hd.rotation.x = -0.05 + Math.sin(ph * 0.9) * 0.02; }
    else { hd.rotation.y = Math.sin(t * 0.42 + ph) * 0.32; hd.rotation.x = Math.sin(ph * 0.8) * 0.04; }
  }

  function build(kind, opts) {
    if (kind === 'mannequin') return buildMannequin(!!(opts && opts.headless));
    if (kind === 'corpse') return buildCorpse();
    if (kind === 'ghost') return buildGhostBody(opts && opts.kind, opts && opts.red);
    var v = (opts && opts.variant) | 0;
    var pal = PERSON_PAL[((v % PERSON_PAL.length) + PERSON_PAL.length) % PERSON_PAL.length];
    var r = buildHuman(pal, { longCoat: v === 4, cap: v === 1, phase: 0.7 + v * 1.3, bald: false });
    if (opts && opts.act) {
      if (opts.act === 'crouch' || opts.act === 'squat') r._crouch = 1;
      else if (opts.act === 'peek') r._peek = 1;
      else if (opts.act === 'pace') r._pace = 1;
    }
    return r;
  }

  function dispose(o) {
    if (!o || !o.grp) return;
    if (o.grp.parent) o.grp.parent.remove(o.grp);
  }

  return { build: build, update: update, dispose: dispose };
})();
