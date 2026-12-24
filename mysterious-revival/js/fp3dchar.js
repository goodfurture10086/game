/* 神秘复苏 · 真 3D 低模人物 / 假人 / 尸体 / 11 种厉鬼实体（纯 Three.js 几何体拼，零外部素材）
   给 fp3d.js 用：
   - 12 种职业 NPC 独立配色与随身道具（保安大盖帽、外卖黄马甲+头盔、装修安全帽、经理领带西装、保洁拖把、维修工具包+手电、调查员风衣+本子等）
   - 尸体支持 3 种不同死相（仰倒 / 扑倒 / 侧蜷）+ 贴地血泊
   - 11 种厉鬼按原著设定独立建模（无头鬼影真无头+断颈黑雾、鬼婴青黑低矮爬行、哭坟鬼麻衣遮脸布+哭声雾圈、鬼绳悬套+盘绳、敲门鬼干瘦长衫叩击、镜鬼铜框镜面+影中空洞双眼、鬼差高大制服+名册+铁链、拍肩鬼浮空枯臂、鬼叫名变幻轮廓+巨口声波、咳嗽鬼灰雾+暗红肺影、鬼画鎏金画框+探出红衣女影）
   - 支持柴刀肢解状态（severed 1..3）：肢体/躯干错位倾斜 + 猩红灵异断口光环
   对外：MR.FP3DCHAR.build(kind, opts) → { grp, ... }；MR.FP3DCHAR.update(obj, t, dt, opts)；MR.FP3DCHAR.dispose(obj) */
window.MR = window.MR || {};
MR.FP3DCHAR = (function () {
  'use strict';
  var geoCache = {}, matCache = {};

  var DIM = 0.48;   // 手电 + 眼睛补光离得近，材质整体压暗一点，别被照成白块
  function lin(hex, noDim) {
    var n = parseInt(hex.replace('#', ''), 16);
    var k = noDim ? 1 : DIM;
    return [Math.pow(((n >> 16) & 255) / 255, 2.2) * k, Math.pow(((n >> 8) & 255) / 255, 2.2) * k, Math.pow((n & 255) / 255, 2.2) * k];
  }
  function M(hex, rough, metal, emis, extra) {
    var exk = extra ? ((extra.opacity != null ? extra.opacity : '') + '|' + (extra.side || '')) : '';
    var k = hex + '|' + (rough == null ? 0.82 : rough) + '|' + (metal || 0) + '|' + (emis || '') + '|' + exk;
    if (!matCache[k]) {
      var c = lin(hex);
      var o = { color: new THREE.Color(c[0], c[1], c[2]), roughness: rough == null ? 0.82 : rough, metalness: metal || 0 };
      if (emis) { var e = lin(emis, true); o.emissive = new THREE.Color(e[0] * 0.65, e[1] * 0.65, e[2] * 0.65); }
      if (extra) {
        if (extra.opacity != null && extra.opacity < 1) { o.transparent = true; o.opacity = extra.opacity; o.depthWrite = false; }
        if (extra.side) o.side = extra.side;
      }
      matCache[k] = new THREE.MeshStandardMaterial(o);
    }
    return matCache[k];
  }
  function G(k, f) { if (!geoCache[k]) geoCache[k] = f(); return geoCache[k]; }
  function geoOf(t) {
    if (t === 'box') return G('box', function () { return new THREE.BoxGeometry(1, 1, 1); });
    if (t === 'cyl') return G('cyl', function () { return new THREE.CylinderGeometry(0.5, 0.5, 1, 12); });
    if (t === 'cylT') return G('cylT', function () { return new THREE.CylinderGeometry(0.5, 0.38, 1, 12); });
    if (t === 'cylL') return G('cylL', function () { return new THREE.CylinderGeometry(0.36, 0.5, 1, 12); });
    if (t === 'sph') return G('sph', function () { return new THREE.SphereGeometry(0.5, 12, 9); });
    if (t === 'torus') return G('torus', function () { return new THREE.TorusGeometry(0.5, 0.14, 8, 18); });
    if (t === 'torusThin') return G('torusThin', function () { return new THREE.TorusGeometry(0.5, 0.055, 6, 20); });
    if (t === 'cone') return G('cone', function () { return new THREE.ConeGeometry(0.5, 1, 12); });
    return G('box', function () { return new THREE.BoxGeometry(1, 1, 1); });
  }
  function part(parent, t, hex, x, y, z, sx, sy, sz, rough, metal, emis, extra) {
    var m = new THREE.Mesh(geoOf(t), M(hex, rough, metal, emis, extra));
    m.position.set(x, y, z); m.scale.set(sx, sy, sz);
    parent.add(m); return m;
  }
  function grp(parent, x, y, z) { var g = new THREE.Group(); g.position.set(x, y, z); if (parent) parent.add(g); return g; }

  // ---------- 活人配色 & 12 职业 NPC 特征配置 ----------
  var PERSON_PAL = [
    { coat: '#2a2f36', pants: '#1a1c20', skin: '#8a7462', hair: '#15120f', shirt: '#3a4048' },
    { coat: '#332c27', pants: '#18191c', skin: '#93795f', hair: '#0e0c0a', shirt: '#47403a' },
    { coat: '#243436', pants: '#181c1e', skin: '#8c7663', hair: '#141210', shirt: '#34474a' },
    { coat: '#3e392f', pants: '#1c1a16', skin: '#917a64', hair: '#17130f', shirt: '#4c463a', lamp: true },
    { coat: '#443a4b', pants: '#1b1a21', skin: '#8e7565', hair: '#110f13', shirt: '#4a4052' }
  ];

  var ROLE_PROFILES = {
    zhou:      { pal: { coat: '#25292d', pants: '#17191c', skin: '#8a7462', hair: '#1a1816', shirt: '#52565c' }, longCoat: true, notebook: true },
    baoan:     { pal: { coat: '#1e2c42', pants: '#141b26', skin: '#8f7763', hair: '#141210', shirt: '#6a7c92', capColor: '#172236' }, cap: true, badge: true, radio: true },
    xing:      { pal: { coat: '#542a2e', pants: '#1b1b20', skin: '#947c6a', hair: '#120f0e', shirt: '#766b64' }, slim: true, longHair: true, apron: '#3c1e22' },
    baojie:    { pal: { coat: '#264446', pants: '#1a2426', skin: '#8c7462', hair: '#2a2826', shirt: '#456062' }, apron: '#1f3638', mop: true },
    waimai:    { pal: { coat: '#b88e22', pants: '#1a1c20', skin: '#927962', hair: '#13110e', shirt: '#2b2d30' }, helmet: '#c89b24', vestStripe: '#d8d4b8' },
    jingli:    { pal: { coat: '#24262b', pants: '#181a1e', skin: '#8d7564', hair: '#131110', shirt: '#888a8c' }, tie: '#6e1d20', badge: true },
    weixiu:    { pal: { coat: '#313d46', pants: '#20262c', skin: '#8b715c', hair: '#171411', shirt: '#48545c', lamp: true }, backpack: '#3b3328', cap: true },
    lin:       { pal: { coat: '#4c3846', pants: '#1e1c24', skin: '#967e6d', hair: '#141013', shirt: '#6c5a64' }, slim: true, longHair: true, purse: '#3a2428' },
    shouyin:   { pal: { coat: '#263d30', pants: '#1a1d1c', skin: '#937b68', hair: '#141210', shirt: '#56645a' }, slim: true, longHair: true, apron: '#1d2f24' },
    kefu:      { pal: { coat: '#283246', pants: '#191d28', skin: '#947d6b', hair: '#121012', shirt: '#7c828c' }, slim: true, longHair: true, radio: true },
    wuye:      { pal: { coat: '#394036', pants: '#1e201c', skin: '#8b745f', hair: '#1f1d1a', shirt: '#50564b', lamp: true, capColor: '#282d26' }, cap: true, vestStripe: '#8b8a78' },
    zhuangxiu: { pal: { coat: '#4a4640', pants: '#252422', skin: '#8a6f59', hair: '#171410', shirt: '#5c5850' }, hardhat: '#c89828', vestStripe: '#c45824' }
  };

  // 按场景本土 NPC 职业自动匹配 3D 服装、帽子与随身物件（医生白大褂、护士燕尾帽、学生校服书包、老农棉袄、入殓师黑西装口罩……）
  function profileFromName(name) {
    if (!name) return null;
    if (/医生|大夫|实习/.test(name)) return { pal: { coat: '#c8ced2', pants: '#232830', skin: '#907a66', hair: '#141210', shirt: '#547c96' }, longCoat: true, stethoscope: true, mask: '#b8d0dc', badge: true };
    if (/护士/.test(name)) return { pal: { coat: '#9cb8c4', pants: '#8aa4b0', skin: '#96806e', hair: '#151210', shirt: '#d6dcde' }, slim: true, longHair: true, nurseCap: true, mask: '#d6e2e6', badge: true };
    if (/学生|留校生|值日生|美术生|大学生|广播站/.test(name)) return { pal: { coat: '#243c64', pants: '#1c2436', skin: '#947c6a', hair: '#121010', shirt: '#cfd4da' }, slim: true, backpack: '#2d3340', vestStripe: '#d0d6de' };
    if (/老农|木匠|返乡|驴友|村/.test(name)) return { pal: { coat: '#46382a', pants: '#241e18', skin: '#8a6d56', hair: '#2a2622', shirt: '#5a4a3a' }, strawHat: '#9c844c', longCoat: true };
    if (/入殓师|守灵|殡|花圈/.test(name)) return { pal: { coat: '#181a1e', pants: '#101216', skin: '#88766a', hair: '#121010', shirt: '#b8bcc0' }, longCoat: true, mask: '#cfd6da', tie: '#161618' };
    if (/保安|门卫|安检|司机|站务/.test(name)) return { pal: { coat: '#1e2c42', pants: '#141b26', skin: '#8f7763', hair: '#141210', shirt: '#6a7c92', capColor: '#172236' }, cap: true, badge: true, radio: true };
    if (/老师|主任|经理|会计|前台|掌柜|老板|收藏家|先生/.test(name)) return { pal: { coat: '#282b34', pants: '#191b20', skin: '#8e7664', hair: '#151312', shirt: '#9aa0a8' }, tie: '#642024', notebook: true };
    if (/工|电工|维修|锅炉|火化|搬运|保洁|护工/.test(name)) return { pal: { coat: '#38444c', pants: '#22262a', skin: '#8a705a', hair: '#171410', shirt: '#4c5860', lamp: true }, hardhat: '#c69624', vestStripe: '#c46424' };
    return null;
  }

  // 通用人形：返回带关节引用的小人（身高 ≈ 1.16 世界单位，脚底在 y=0，面朝 +z）
  function buildHuman(pal, opt) {
    opt = opt || {};
    var slim = opt.slim ? 0.88 : 1;
    var root = new THREE.Group();
    var rig = { grp: root, kind: 'char' };

    // 腿：髋关节 → 大腿 → 膝关节 → 小腿 + 鞋
    function leg(sx) {
      var hip = grp(root, sx * 0.085 * slim, 0.56, 0);
      part(hip, 'cyl', pal.pants, 0, -0.14, 0, 0.128 * slim, 0.29, 0.132 * slim);
      var knee = grp(hip, 0, -0.285, 0);
      part(knee, 'cyl', pal.pants, 0, -0.115, 0, 0.106 * slim, 0.24, 0.112 * slim);
      part(knee, 'box', pal.shoe || '#0d0e10', 0, -0.238, 0.045, 0.112, 0.072, 0.22);
      return { hip: hip, knee: knee };
    }
    var L = leg(-1), R = leg(1);
    rig.hipL = L.hip; rig.kneeL = L.knee; rig.hipR = R.hip; rig.kneeR = R.knee;

    // 躯干
    var torso = grp(root, 0, 0.56, 0);
    rig.torso = torso;
    part(torso, 'box', pal.pants, 0, 0.03, 0, 0.295 * slim, 0.13, 0.195 * slim, 0.85);
    part(torso, 'cylT', pal.coat, 0, 0.29, 0, 0.365 * slim, 0.44, 0.23 * slim, 0.86);
    if (opt.longCoat) part(torso, 'cylL', pal.coat, 0, -0.02, 0, 0.365 * slim, 0.30, 0.24 * slim, 0.86);
    part(torso, 'sph', pal.coat, -0.172 * slim, 0.45, 0, 0.128, 0.118, 0.18, 0.86);
    part(torso, 'sph', pal.coat, 0.172 * slim, 0.45, 0, 0.128, 0.118, 0.18, 0.86);
    part(torso, 'box', pal.shirt || '#3a3a3a', 0, 0.33, 0.106, 0.078, 0.35, 0.02, 0.8);
    // 领口翻领
    var lapL = part(torso, 'box', pal.coat, -0.052, 0.42, 0.11, 0.042, 0.15, 0.022, 0.84); lapL.rotation.z = -0.18;
    var lapR = part(torso, 'box', pal.coat, 0.052, 0.42, 0.11, 0.042, 0.15, 0.022, 0.84); lapR.rotation.z = 0.18;
    part(torso, 'box', '#15130f', 0, 0.075, 0, 0.305 * slim, 0.044, 0.21 * slim, 0.7);
    part(torso, 'box', '#8a7a4a', 0, 0.075, 0.106, 0.044, 0.044, 0.012, 0.4, 0.6);

    // 职业特色服装细节
    if (opt.tie) {
      part(torso, 'box', opt.tie, 0, 0.34, 0.118, 0.026, 0.24, 0.012, 0.75);
      part(torso, 'cone', opt.tie, 0, 0.20, 0.118, 0.032, 0.04, 0.012, 0.75).rotation.x = Math.PI;
    }
    if (opt.apron) {
      part(torso, 'box', opt.apron, 0, 0.14, 0.112, 0.24 * slim, 0.38, 0.022, 0.88);
    }
    if (opt.vestStripe) {
      part(torso, 'box', opt.vestStripe, 0, 0.20, 0, 0.355 * slim, 0.036, 0.238 * slim, 0.45, 0.2);
      part(torso, 'box', opt.vestStripe, 0, 0.34, 0, 0.375 * slim, 0.036, 0.242 * slim, 0.45, 0.2);
    }
    if (opt.badge) {
      part(torso, 'box', '#c8c4b4', 0.082 * slim, 0.38, 0.116, 0.042, 0.056, 0.01, 0.45, 0.2);
    }
    if (opt.stethoscope) {
      part(torso, 'torusThin', '#1a1e22', 0, 0.44, 0.04, 0.17, 0.15, 0.14, 0.5, 0.4).rotation.x = 0.55;
      part(torso, 'cyl', '#aeb6bc', 0.04, 0.28, 0.125, 0.036, 0.012, 0.036, 0.3, 0.8).rotation.x = Math.PI / 2;
    }
    if (opt.backpack) {
      part(torso, 'box', opt.backpack, 0, 0.29, -0.155, 0.26, 0.34, 0.13, 0.88);
      part(torso, 'box', '#201c16', 0, 0.22, -0.222, 0.20, 0.11, 0.03, 0.85);
    }
    if (opt.purse) {
      part(torso, 'box', opt.purse, -0.165 * slim, 0.12, 0.04, 0.075, 0.18, 0.22, 0.72);
    }
    if (!opt.noButtons && !opt.tie && !opt.apron) {
      part(torso, 'sph', '#c8b070', -0.022, 0.45, 0.112, 0.02, 0.02, 0.014, 0.4, 0.5);
      part(torso, 'sph', '#c8b070', -0.022, 0.36, 0.116, 0.02, 0.02, 0.014, 0.4, 0.5);
      part(torso, 'sph', '#c8b070', -0.022, 0.27, 0.118, 0.02, 0.02, 0.014, 0.4, 0.5);
    }
    part(torso, 'cyl', pal.coat, 0, 0.5, 0, 0.14, 0.06, 0.13, 0.85);

    // 头（脖子 → 头 → 头发 / 头盔 / 安全帽 / 大盖帽 → 立体五官）
    var head = grp(torso, 0, 0.495, 0);
    rig.head = head;
    part(head, 'cyl', pal.skin, 0, -0.012, 0, 0.076, 0.065, 0.076, 0.75);
    part(head, 'sph', pal.skin, 0, 0.105, 0.004, 0.156, 0.184, 0.166, 0.72);
    if (!opt.bald) {
      part(head, 'sph', pal.hair, 0, 0.152, -0.014, 0.168, 0.122, 0.174, 0.9);
      part(head, 'box', pal.hair, 0, 0.098, -0.068, 0.152, 0.128, 0.062, 0.9);
      if (opt.longHair) {
        part(head, 'box', pal.hair, 0, 0.01, -0.074, 0.164, 0.17, 0.056, 0.9);
        part(head, 'box', pal.hair, -0.078, 0.06, -0.02, 0.032, 0.15, 0.08, 0.9);
        part(head, 'box', pal.hair, 0.078, 0.06, -0.02, 0.032, 0.15, 0.08, 0.9);
      }
      if (opt.cap) {
        var cc = pal.capColor || '#26282a';
        part(head, 'cyl', cc, 0, 0.19, 0, 0.184, 0.05, 0.188, 0.82);
        part(head, 'box', '#141618', 0, 0.165, 0.092, 0.155, 0.014, 0.088, 0.7);
      }
      if (opt.helmet) {
        part(head, 'sph', opt.helmet, 0, 0.145, -0.005, 0.215, 0.195, 0.225, 0.34, 0.12);
        part(head, 'box', '#161a1e', 0, 0.11, 0.098, 0.15, 0.062, 0.032, 0.2, 0.3);
      }
      if (opt.hardhat) {
        var hh = grp(head, 0, 0.16, 0); hh.rotation.z = 0.09; // 歪戴的安全帽
        part(hh, 'sph', opt.hardhat, 0, 0.01, 0, 0.205, 0.135, 0.215, 0.36, 0.08);
        part(hh, 'cyl', opt.hardhat, 0, -0.02, 0.012, 0.235, 0.018, 0.25, 0.4, 0.08);
      }
      if (opt.nurseCap) {
        part(head, 'box', '#e2e6ea', 0, 0.22, -0.01, 0.16, 0.065, 0.045, 0.85);
        part(head, 'box', '#a42228', 0, 0.22, 0.014, 0.036, 0.012, 0.008, 0.6);
        part(head, 'box', '#a42228', 0, 0.22, 0.014, 0.012, 0.036, 0.008, 0.6);
      }
      if (opt.strawHat) {
        part(head, 'cone', opt.strawHat, 0, 0.21, 0, 0.38, 0.11, 0.38, 0.92);
      }
    }
    if (opt.mask) {
      part(head, 'box', opt.mask, 0, 0.064, 0.082, 0.115, 0.056, 0.022, 0.85);
    }
    if (!opt.noFace) {
      // 双耳 + 眉骨 + 眼窝 + 鼻梁 + 嘴
      part(head, 'sph', pal.skin, -0.078, 0.102, -0.002, 0.022, 0.042, 0.028, 0.75);
      part(head, 'sph', pal.skin, 0.078, 0.102, -0.002, 0.022, 0.042, 0.028, 0.75);
      part(head, 'box', pal.hair, -0.032, 0.124, 0.078, 0.032, 0.008, 0.012, 0.85);
      part(head, 'box', pal.hair, 0.032, 0.124, 0.078, 0.032, 0.008, 0.012, 0.85);
      part(head, 'sph', '#dedad2', -0.031, 0.106, 0.075, 0.025, 0.014, 0.012, 0.45);
      part(head, 'sph', '#dedad2', 0.031, 0.106, 0.075, 0.025, 0.014, 0.012, 0.45);
      part(head, 'sph', '#0b0a09', -0.031, 0.106, 0.080, 0.014, 0.012, 0.010, 0.3);
      part(head, 'sph', '#0b0a09', 0.031, 0.106, 0.080, 0.014, 0.012, 0.010, 0.3);
      part(head, 'box', pal.skin, 0, 0.084, 0.084, 0.018, 0.032, 0.02, 0.72);
      part(head, 'box', '#56362e', 0, 0.052, 0.076, 0.036, 0.009, 0.012, 0.65);
    }

    // 手臂：肩 → 上臂 → 肘 → 前臂 → 袖口 → 手
    function arm(sx) {
      var sh = grp(torso, sx * 0.184 * slim, 0.44, 0);
      part(sh, 'cyl', pal.coat, 0, -0.135, 0, 0.084, 0.28, 0.09, 0.86);
      var el = grp(sh, 0, -0.27, 0);
      part(el, 'cyl', pal.coat, 0, -0.115, 0, 0.082, 0.23, 0.086, 0.86);
      part(el, 'cyl', pal.shirt || '#3a3d42', 0, -0.228, 0, 0.076, 0.026, 0.078, 0.82);
      part(el, 'sph', pal.skin, 0, -0.265, 0, 0.080, 0.090, 0.078, 0.75);
      return { sh: sh, el: el };
    }
    var AL = arm(-1), AR = arm(1);
    rig.armL = AL.sh; rig.elbowL = AL.el; rig.armR = AR.sh; rig.elbowR = AR.el;
    rig.armL.rotation.z = 0.1; rig.armR.rotation.z = -0.1;

    // 随身手持道具
    if (pal.lamp) {
      var lm = part(rig.elbowR, 'cyl', '#22262a', 0, -0.31, 0.05, 0.04, 0.14, 0.04, 0.45, 0.4);
      lm.rotation.x = Math.PI / 2;
      part(rig.elbowR, 'sph', '#ffe9b0', 0, -0.31, 0.12, 0.044, 0.044, 0.02, 0.2, 0, '#ffe090');
      rig.lamp = lm;
    }
    if (opt.radio) {
      part(rig.elbowL, 'box', '#181b1e', 0, -0.28, 0.045, 0.042, 0.095, 0.028, 0.5, 0.3);
      part(rig.elbowL, 'cyl', '#101214', 0.012, -0.20, 0.045, 0.008, 0.09, 0.008, 0.4, 0.5);
    }
    if (opt.notebook) {
      part(rig.elbowL, 'box', '#5a4a36', 0, -0.28, 0.055, 0.095, 0.125, 0.02, 0.82);
    }
    if (opt.mop) {
      var pole = part(rig.elbowR, 'cyl', '#6c583c', 0, -0.14, 0.06, 0.026, 1.05, 0.026, 0.82);
      pole.rotation.x = 0.18;
      part(rig.elbowR, 'box', '#9a988e', 0, -0.64, 0.15, 0.22, 0.08, 0.10, 0.92);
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
      while (r.head.children.length) r.head.remove(r.head.children[0]);
      part(r.head, 'cyl', '#8e8a80', 0, 0.0, 0, 0.1, 0.068, 0.1, 0.8);
      part(r.head, 'cyl', '#1c1816', 0, 0.036, 0, 0.072, 0.012, 0.072, 0.95);
    }
    r.grp.traverse(function (o) { if (o.isMesh) { o.material = o.material.clone(); o.material.roughness = 0.32; o.material.metalness = 0.05; } });
    r.armL.rotation.z = 0.04; r.armR.rotation.z = -0.04;
    r.kind = 'mannequin';
    return r;
  }

  // ---------- 尸体（按击杀厉鬼种类呈现真实「死相线索」+ 职业服装延续 + 血泊）----------
  function buildCorpse(opts) {
    opts = opts || {};
    var prof = profileFromName(opts.name) || (opts.who && ROLE_PROFILES[opts.who]);
    var pal = prof ? prof.pal : { coat: '#2c2f34', pants: '#1a1c20', skin: '#7c6d62', hair: '#14110e', shirt: '#3a3d42', shoe: '#0d0e10' };
    var kk = opts.killerKind || '';
    var wrap = new THREE.Group();
    var r = buildHuman(pal, {
      bald: false, phase: 2.1,
      slim: prof && prof.slim, longCoat: prof && prof.longCoat,
      longHair: prof && prof.longHair, apron: prof && prof.apron,
      vestStripe: prof && prof.vestStripe, tie: prof && prof.tie,
      stethoscope: prof && prof.stethoscope, mask: prof && prof.mask
    });
    var pose = Math.abs((opts.variant || 0) % 3);
    if (kk === 'ku') pose = 0;
    else if (kk === 'ying' || kk === 'guiying') pose = 1;
    else if (kk === 'paijian') pose = 1;
    if (pose === 0) {
      // 仰面倒地，双臂张开，头歪向一侧
      r.grp.rotation.x = -Math.PI / 2;
      r.grp.position.y = 0.12;
      r.hipL.rotation.x = -0.14; r.hipR.rotation.x = 0.22; r.kneeL.rotation.x = 0.24; r.kneeR.rotation.x = 0.56;
      r.armL.rotation.z = 0.95; r.armR.rotation.z = -1.08; r.armL.rotation.x = -0.25; r.armR.rotation.x = 0.32;
      r.elbowL.rotation.x = -0.35; r.elbowR.rotation.x = -0.22;
      r.head.rotation.y = 0.58; r.head.rotation.z = 0.16;
    } else if (pose === 1) {
      // 面朝下扑倒，一臂前伸挣扎
      r.grp.rotation.x = Math.PI / 2;
      r.grp.position.y = 0.12;
      r.hipL.rotation.x = 0.18; r.hipR.rotation.x = -0.10; r.kneeL.rotation.x = 0.35; r.kneeR.rotation.x = 0.15;
      r.armL.rotation.z = 0.35; r.armL.rotation.x = -2.45; r.elbowL.rotation.x = -0.32;
      r.armR.rotation.z = -0.95; r.armR.rotation.x = -0.6; r.elbowR.rotation.x = -0.75;
      r.head.rotation.y = -0.72;
    } else {
      // 侧卧蜷缩（死前惊恐护胸）
      r.grp.rotation.z = Math.PI / 2;
      r.grp.position.y = 0.15;
      r.torso.rotation.x = 0.32;
      r.hipL.rotation.x = -0.95; r.hipR.rotation.x = -0.72;
      r.kneeL.rotation.x = 1.25; r.kneeR.rotation.x = 1.05;
      r.armL.rotation.x = -1.0; r.armR.rotation.x = -0.85;
      r.elbowL.rotation.x = -1.2; r.elbowR.rotation.x = -1.1;
      r.head.rotation.x = 0.36;
    }
    // 厉鬼专属 3D 死相视觉线索（走近验尸前就能直接凭死相推理杀人规律！）
    if (kk === 'ying') {
      // 无头鬼影：无头断颈 + 暗黑雾气
      while (r.head.children.length) r.head.remove(r.head.children[0]);
      part(r.head, 'cyl', '#260608', 0, 0.0, 0, 0.088, 0.05, 0.088, 0.85, 0, '#44080a');
      part(r.head, 'sph', '#0c0c10', 0, 0.08, 0, 0.13, 0.13, 0.13, 1, 0, '#180608', { opacity: 0.65 });
    } else if (kk === 'sheng') {
      // 鬼绳：暗红麻绳勒颈 + 散落残绳
      part(r.head, 'torus', '#5a1614', 0, -0.015, 0, 0.115, 0.115, 0.09, 0.92, 0, '#2a0808').rotation.x = Math.PI / 2;
      part(wrap, 'torusThin', '#521814', 0.24, 0.02, -0.18, 0.36, 0.36, 0.36, 0.95).rotation.x = Math.PI / 2;
    } else if (kk === 'ku') {
      // 哭坟鬼：双手死死捂耳 + 惨白寒霜圈
      r.armL.rotation.set(-2.35, 0, -0.35); r.armR.rotation.set(-2.35, 0, 0.35);
      r.elbowL.rotation.x = -1.3; r.elbowR.rotation.x = -1.3;
      part(wrap, 'cyl', '#9eb4be', 0, 0.014, 0.12, 0.92, 0.008, 0.92, 0.7, 0, '#2a3a42', { opacity: 0.34 });
    } else if (kk === 'paijian') {
      // 拍肩鬼：头颅 180° 诡异拧向背后
      r.head.rotation.y = Math.PI; r.head.rotation.z = 0.22;
    } else if (kk === 'jing' || kk === 'guihua') {
      // 镜鬼 / 鬼画：双目空洞漆黑死睁
      part(r.head, 'sph', '#020203', -0.032, 0.106, 0.084, 0.036, 0.032, 0.022, 0.2);
      part(r.head, 'sph', '#020203', 0.032, 0.106, 0.084, 0.036, 0.032, 0.022, 0.2);
    } else if (kk === 'guicha') {
      // 鬼差：双腕缠暗红锈链印
      part(r.elbowL, 'torus', '#4a221c', 0, -0.22, 0, 0.095, 0.095, 0.095, 0.7, 0.6).rotation.x = Math.PI / 2;
      part(r.elbowR, 'torus', '#4a221c', 0, -0.22, 0, 0.095, 0.095, 0.095, 0.7, 0.6).rotation.x = Math.PI / 2;
    } else if (kk === 'chaidao') {
      // 柴刀鬼：胸腹一道贯穿斜斩血口，死前仿佛被隔空劈成两截
      var gash = part(r.torso, 'box', '#5c080a', 0, 0.24, 0.11, 0.34, 0.036, 0.04, 0.3, 0.05, '#7c0c10');
      gash.rotation.z = 0.62;
    }
    wrap.add(r.grp);
    // 贴地暗红血泊 + 散落随身物（掉落手机 / 钥匙），增强现场查验代入感
    var br = opts.ghostKilled ? 0.78 : 0.54;
    part(wrap, 'cyl', '#3c0608', 0.04, 0.011, 0.16, br, 0.008, br * 0.78, 0.32, 0.08, '#1a0203');
    part(wrap, 'cyl', '#260305', -0.12, 0.013, 0.28, br * 0.55, 0.008, br * 0.48, 0.28, 0.1);
    part(wrap, 'box', '#161a1e', 0.32, 0.018, 0.24, 0.075, 0.012, 0.13, 0.25, 0.4, '#1a2834'); // 屏幕微暗的掉落手机
    part(wrap, 'torusThin', '#9c8a58', -0.28, 0.016, 0.14, 0.07, 0.07, 0.07, 0.4, 0.7).rotation.x = Math.PI / 2;
    r.grp = wrap;
    r.kind = 'corpse';
    return r;
  }

  // ---------- 11 种厉鬼独立 3D 建模 ----------
  var GHOST_CFG = {
    ying:     { h: 1.40, w: 0.32, hunch: 0.06, arm: 'long' },
    ku:       { h: 1.02, w: 0.29, hunch: 0.42, arm: 'face' },
    sheng:    { h: 1.38, w: 0.0,  hunch: 0,    arm: 'rope' },
    qiao:     { h: 1.24, w: 0.27, hunch: 0.22, arm: 'knock' },
    jing:     { h: 1.12, w: 0.0,  hunch: 0,    arm: 'mirror' },
    guiying:  { h: 0.56, w: 0.22, hunch: 0.9,  arm: 'crawl' },
    guicha:   { h: 1.68, w: 0.46, hunch: 0.0,  arm: 'down' },
    jiaoming: { h: 1.26, w: 0.31, hunch: 0.26, arm: 'mouth' },
    paijian:  { h: 1.08, w: 0.0,  hunch: 0,    arm: 'hand' },
    kesou:    { h: 1.14, w: 0.0,  hunch: 0,    arm: 'mist' },
    guihua:   { h: 1.24, w: 0.0,  hunch: 0,    arm: 'frame' },
    chaidao:  { h: 1.72, w: 0.44, hunch: 0.14, arm: 'cleaver' }
  };

  function makeGhostMat(hex, red, op, emisHex, rough, metal) {
    var c = lin(hex);
    var e = lin(emisHex || (red ? '#420c0a' : '#050608'), true);
    return new THREE.MeshStandardMaterial({
      color: new THREE.Color(c[0], c[1], c[2]),
      roughness: rough == null ? 0.96 : rough,
      metalness: metal || 0,
      transparent: op != null && op < 1,
      opacity: op == null ? 0.88 : op,
      emissive: new THREE.Color(e[0] * 0.55, e[1] * 0.55, e[2] * 0.55)
    });
  }

  // 给任意鬼体挂 3 道柴刀灵异断口光环（severed 1/2/3 时依次点亮）
  function attachSeverRings(o, root, h) {
    var ringMat = new THREE.MeshBasicMaterial({ color: 0xff3b3b, transparent: true, opacity: 0.85, side: THREE.DoubleSide });
    var innerMat = new THREE.MeshBasicMaterial({ color: 0xaef6ff, transparent: true, opacity: 0.72, side: THREE.DoubleSide });
    o.severRings = [];
    var ys = [h * 0.42, h * 0.64, h * 0.82];
    for (var i = 0; i < 3; i++) {
      var rg = new THREE.Group();
      rg.position.set(0, ys[i], 0);
      rg.rotation.x = Math.PI / 2 + (i - 1) * 0.16;
      rg.rotation.y = i * 0.45;
      var m1 = new THREE.Mesh(geoOf('torusThin'), ringMat); m1.scale.set(0.46 - i * 0.04, 0.46 - i * 0.04, 0.8);
      var m2 = new THREE.Mesh(geoOf('torusThin'), innerMat); m2.scale.set(0.36 - i * 0.03, 0.36 - i * 0.03, 0.6);
      rg.add(m1); rg.add(m2);
      rg.visible = false;
      root.add(rg);
      o.severRings.push(rg);
    }
  }

  function buildGhostBody(kind, red) {
    var cfg = GHOST_CFG[kind] || GHOST_CFG.ying;
    var root = new THREE.Group();
    var o = { grp: root, kind: 'ghost', gKind: kind, cfg: cfg, red: !!red, _ph: 0.7, _yaw: 0, h: cfg.h };
    var baseCol = red ? '#260807' : '#090a0d';
    var mat = makeGhostMat(baseCol, red, red ? 0.78 : 0.86, red ? '#4c0d0a' : '#050608');
    function gm(parent, t, x, y, z, sx, sy, sz, customMat) {
      var m = new THREE.Mesh(geoOf(t), customMat || mat);
      m.position.set(x, y, z); m.scale.set(sx, sy, sz);
      parent.add(m); return m;
    }

    // 1. 鬼绳：暗红渗湿麻绳 + 半空死结绳套 + 地面盘绕残绳
    if (kind === 'sheng') {
      var ropeM = makeGhostMat(red ? '#4e1210' : '#4a1f1a', red, 0.94, red ? '#5a100c' : '#1c0806', 0.95);
      var body = grp(root, 0, 0, 0); o.body = body;
      gm(body, 'cyl', 0, 1.32, 0, 0.038, 1.38, 0.038, ropeM);
      gm(body, 'cyl', 0.06, 1.18, -0.04, 0.022, 1.05, 0.022, ropeM);
      gm(body, 'cyl', -0.05, 1.24, 0.04, 0.02, 0.92, 0.02, ropeM);
      // 死结 + 绳套（多层绞缠麻绳结 + 垂落毛躁麻丝）
      var noose = grp(body, 0, 0.66, 0); o.noose = noose;
      for (var kn = 0; kn < 4; kn++) {
        var nk = gm(noose, 'torus', 0, 0.08 + kn * 0.034, 0, 0.085, 0.085, 0.09, ropeM);
        nk.rotation.x = Math.PI / 2 + 0.15;
      }
      var loop = gm(noose, 'torus', 0, -0.10, 0, 0.42, 0.48, 0.34, ropeM); loop.rotation.y = 0.2;
      gm(noose, 'cyl', 0.14, -0.12, 0.02, 0.012, 0.26, 0.012, makeGhostMat('#621414', red, 0.92, '#3a0808', 0.9)).rotation.z = 0.35;
      // 地面盘绕残绳
      for (var ri = 0; ri < 3; ri++) {
        var coil = gm(body, 'torusThin', (ri - 1) * 0.08, 0.03 + ri * 0.02, (ri % 2 ? 0.05 : -0.04), 0.68 - ri * 0.14, 0.68 - ri * 0.14, 0.65, ropeM);
        coil.rotation.x = Math.PI / 2;
      }
      attachSeverRings(o, root, cfg.h);
      return o;
    }

    // 2. 镜鬼：立式古旧青铜椭圆镜 + 暗银镜面 + 镜内空洞双眼影人
    if (kind === 'jing') {
      var bronzeM = makeGhostMat(red ? '#4d2018' : '#4a3d28', red, 0.96, red ? '#320a06' : '#100c06', 0.45, 0.72);
      var glassM = makeGhostMat(red ? '#2b1214' : '#3a464e', red, 0.88, red ? '#4c1418' : '#18242a', 0.16, 0.85);
      var voidM = makeGhostMat('#040507', red, 0.96, '#000000', 1);
      var bodyM = grp(root, 0, 0, 0); o.body = bodyM;
      // 底座 + 椭圆铜框 + 顶饰
      gm(bodyM, 'cyl', 0, 0.04, 0, 0.36, 0.08, 0.24, bronzeM);
      gm(bodyM, 'box', 0, 0.14, 0, 0.10, 0.16, 0.08, bronzeM);
      var frame = gm(bodyM, 'torusThin', 0, 0.74, 0, 0.68, 1.06, 0.7, bronzeM);
      gm(bodyM, 'sph', 0, 1.28, 0, 0.12, 0.10, 0.06, bronzeM);
      // 镜面
      gm(bodyM, 'sph', 0, 0.74, 0, 0.60, 0.98, 0.04, glassM);
      // 镜中影人与漆黑空洞双眼 + 镜面裂纹 + 贴在镜面内侧的苍白鬼掌
      var ref = grp(bodyM, 0, 0.68, 0.032); o.head = ref;
      gm(ref, 'cylT', 0, -0.14, 0, 0.28, 0.36, 0.03, voidM);
      var paleRefM = makeGhostMat(red ? '#7e3834' : '#889498', red, 0.88, red ? '#4a1210' : '#1e282c', 0.5);
      gm(ref, 'sph', 0, 0.16, 0, 0.17, 0.21, 0.03, paleRefM);
      gm(ref, 'sph', -0.038, 0.18, 0.02, 0.032, 0.028, 0.02, voidM);
      gm(ref, 'sph', 0.038, 0.18, 0.02, 0.032, 0.028, 0.02, voidM);
      gm(ref, 'box', -0.16, -0.04, 0.012, 0.09, 0.11, 0.015, paleRefM); // 左手按镜
      gm(ref, 'box', 0.16, 0.04, 0.012, 0.09, 0.11, 0.015, paleRefM);  // 右手按镜
      var crkM = makeGhostMat('#0a0d10', red, 0.72, '#000000', 0.3);
      var cr1 = gm(bodyM, 'box', 0.06, 0.86, 0.026, 0.008, 0.42, 0.006, crkM); cr1.rotation.z = 0.45;
      var cr2 = gm(bodyM, 'box', -0.08, 0.64, 0.026, 0.007, 0.34, 0.006, crkM); cr2.rotation.z = -0.62;
      // 镜周悬浮环绕碎镜片（随动画慢速公转反射冷光）
      o.shards = [];
      for (var jsi = 0; jsi < 4; jsi++) {
        var jsh = gm(bodyM, 'cone', Math.cos(jsi * 1.57) * 0.46, 0.55 + (jsi % 2) * 0.34, Math.sin(jsi * 1.57) * 0.28, 0.08, 0.20, 0.02, glassM);
        o.shards.push(jsh);
      }
      attachSeverRings(o, root, cfg.h);
      return o;
    }

    // 3. 拍肩鬼：没有身躯，仅从暗雾中探出一截青灰枯瘦小臂 + 渗泥黑甲五指
    if (kind === 'paijian') {
      var armM = makeGhostMat(red ? '#4d2c2a' : '#586266', red, 0.94, red ? '#380e0c' : '#101618', 0.85);
      var mistM = makeGhostMat(red ? '#260808' : '#0b0d10', red, 0.62, red ? '#440a0a' : '#080a0d', 1);
      var nailM = makeGhostMat('#090808', red, 0.96, '#000000', 0.4);
      var bodyP = grp(root, 0, 0, 0); o.body = bodyP;
      o.mist = [];
      for (var pi = 0; pi < 5; pi++) {
        var ms = gm(bodyP, 'sph', (pi - 2) * 0.08, 0.90 + (pi % 2) * 0.08, -0.22 - (pi % 3) * 0.06, 0.24 + (pi % 2) * 0.08, 0.24, 0.24, mistM);
        o.mist.push(ms);
      }
      var handG = grp(bodyP, 0, 0.92, -0.14); o.hand = handG;
      var fArm = gm(handG, 'cyl', 0, 0, 0.16, 0.072, 0.36, 0.072, armM); fArm.rotation.x = Math.PI / 2;
      gm(handG, 'box', 0, 0.005, 0.38, 0.115, 0.038, 0.125, armM);
      for (var fi = -2; fi <= 2; fi++) {
        var flen = fi === 0 ? 0.17 : (Math.abs(fi) === 1 ? 0.15 : 0.12);
        var fg = gm(handG, 'cyl', fi * 0.026, -0.008, 0.44 + flen * 0.5, 0.018, flen, 0.018, armM);
        fg.rotation.x = Math.PI / 2 + 0.18;
        var fn = gm(handG, 'cone', fi * 0.026, -0.022, 0.45 + flen, 0.016, 0.045, 0.016, nailM);
        fn.rotation.x = Math.PI / 2 + 0.28;
      }
      attachSeverRings(o, root, cfg.h);
      return o;
    }

    // 4. 咳嗽鬼：无身体，一团夹杂棉絮与死灰的浓重灰雾，内部隐约浮出暗红肺影与枯瘦指节
    if (kind === 'kesou') {
      var ashM = makeGhostMat(red ? '#482424' : '#4a4e52', red, 0.52, red ? '#380c0c' : '#141618', 1);
      var coreM = makeGhostMat('#6c1014', red, 0.78, '#8a1418', 0.8);
      var boneM = makeGhostMat('#7c766e', red, 0.85, '#1e1a18', 0.8);
      var bodyK = grp(root, 0, 0, 0); o.body = bodyK;
      o.mist = [];
      var coords = [[0, 0.72, 0, 0.56], [-0.18, 0.88, 0.08, 0.36], [0.20, 0.84, -0.06, 0.38], [0, 1.04, 0.05, 0.34], [-0.16, 0.52, -0.08, 0.38], [0.15, 0.54, 0.10, 0.34], [0, 0.32, 0, 0.42]];
      for (var ci = 0; ci < coords.length; ci++) {
        var cc = coords[ci];
        o.mist.push(gm(bodyK, 'sph', cc[0], cc[1], cc[2], cc[3], cc[3] * 0.92, cc[3], ashM));
      }
      // 暗红双肺核心 + 灰白肋骨笼 + 探出的枯指
      var lungs = grp(bodyK, 0, 0.76, 0.02); o.lungs = lungs;
      gm(lungs, 'sph', -0.075, 0, 0, 0.13, 0.23, 0.11, coreM);
      gm(lungs, 'sph', 0.075, 0, 0, 0.13, 0.23, 0.11, coreM);
      for (var rbi = 0; rbi < 3; rbi++) {
        var rib = gm(lungs, 'torusThin', 0, -0.06 + rbi * 0.07, 0.01, 0.30, 0.24, 0.22, boneM);
        rib.rotation.x = Math.PI / 2;
      }
      for (var kf = -1; kf <= 1; kf++) {
        var kn = gm(lungs, 'cyl', kf * 0.055, -0.05, 0.18, 0.02, 0.14, 0.02, boneM);
        kn.rotation.x = Math.PI / 2 - 0.3;
      }
      attachSeverRings(o, root, cfg.h);
      return o;
    }

    // 5. 鬼画：斑驳鎏金四边框 + 暗褐油画底面 + 浮雕探出的红衣女子 + 睁开的双目
    if (kind === 'guihua') {
      var goldFM = makeGhostMat(red ? '#8a5226' : '#8e6d2c', red, 0.96, red ? '#421608' : '#261a08', 0.42, 0.76);
      var canvasM = makeGhostMat('#241812', red, 0.96, '#0c0604', 0.94);
      var dressM = makeGhostMat('#7d1216', red, 0.92, '#640c10', 0.85);
      var paleM = makeGhostMat('#8e7e76', red, 0.9, '#241816', 0.78);
      var eyeM = makeGhostMat('#ff4838', red, 0.95, '#ff3a28', 0.2);
      var bodyH = grp(root, 0, 0, 0); o.body = bodyH;
      var fw = 0.78, fh = 1.08, cy = 0.74;
      gm(bodyH, 'box', 0, cy + fh / 2, 0, fw + 0.10, 0.07, 0.07, goldFM);
      gm(bodyH, 'box', 0, cy - fh / 2, 0, fw + 0.10, 0.07, 0.07, goldFM);
      gm(bodyH, 'box', -fw / 2, cy, 0, 0.07, fh, 0.07, goldFM);
      gm(bodyH, 'box', fw / 2, cy, 0, 0.07, fh, 0.07, goldFM);
      gm(bodyH, 'box', 0, cy, -0.012, fw - 0.02, fh - 0.02, 0.024, canvasM);
      // 鎏金画框四角雕花与画底渗落暗红颜料
      for (var fcx = -1; fcx <= 1; fcx += 2) for (var fcy = -1; fcy <= 1; fcy += 2) {
        gm(bodyH, 'box', fcx * (fw * 0.5 + 0.01), cy + fcy * (fh * 0.5 + 0.01), 0.022, 0.11, 0.11, 0.04, goldFM);
      }
      for (var ddi = -2; ddi <= 2; ddi++) {
        gm(bodyH, 'cyl', ddi * 0.14, cy - fh * 0.5 - 0.07 - (Math.abs(ddi) % 2) * 0.05, 0.015, 0.018, 0.14 + (Math.abs(ddi) % 2) * 0.09, 0.018, dressM);
      }
      // 画中探身而出的红衣女子 + 垂出画框的乌黑长发 + 伸出画外的苍白双臂
      var fig = grp(bodyH, 0, cy - 0.10, 0.04); o.torso = fig;
      gm(fig, 'cylL', 0, -0.16, 0.02, 0.30, 0.44, 0.14, dressM);
      gm(fig, 'cylT', 0, 0.12, 0.05, 0.22, 0.26, 0.12, dressM);
      // 伸出画框抓向现实的苍白双臂
      var ghaL = gm(fig, 'cyl', -0.16, 0.12, 0.22, 0.042, 0.32, 0.042, paleM); ghaL.rotation.set(Math.PI / 2 - 0.18, 0, 0.14);
      var ghaR = gm(fig, 'cyl', 0.16, 0.12, 0.22, 0.042, 0.32, 0.042, paleM); ghaR.rotation.set(Math.PI / 2 - 0.18, 0, -0.14);
      var hHd = grp(fig, 0, 0.31, 0.08); o.head = hHd;
      gm(hHd, 'sph', 0, 0, 0, 0.15, 0.18, 0.13, paleM);
      var hairHM = makeGhostMat('#0a0808', red, 0.96, '#000000', 0.95);
      gm(hHd, 'box', 0, 0.01, -0.03, 0.19, 0.28, 0.08, hairHM);
      gm(hHd, 'box', -0.085, -0.18, 0.02, 0.045, 0.42, 0.04, hairHM); // 披落长发
      gm(hHd, 'box', 0.085, -0.18, 0.02, 0.045, 0.42, 0.04, hairHM);
      var eL = gm(hHd, 'sph', -0.032, 0.01, 0.068, 0.024, 0.016, 0.014, eyeM);
      var eR = gm(hHd, 'sph', 0.032, 0.01, 0.068, 0.024, 0.016, 0.014, eyeM);
      o.eyes = [eL, eR];
      attachSeverRings(o, root, cfg.h);
      return o;
    }

    // 6. 鬼婴：通体青黑的矮小畸形婴孩，四肢细长反折贴地爬行，硕大头颅 + 全黑眼眶 + 尖利爪指
    if (kind === 'guiying') {
      var infantM = makeGhostMat(red ? '#3c141c' : '#2a3a44', red, 0.95, red ? '#440c10' : '#0b141a', 0.72);
      var eyeVoid = makeGhostMat('#030405', red, 1, '#000000', 0.2);
      var bodyI = grp(root, 0, 0, 0); o.body = bodyI;
      var torI = grp(bodyI, 0, 0.24, 0); o.torso = torI;
      torI.rotation.x = 0.88; // 俯身爬行
      gm(torI, 'sph', 0, 0, 0, 0.22, 0.30, 0.18, infantM);
      // 青黑脊背突出骨节
      for (var sp = 0; sp < 4; sp++) {
        gm(torI, 'sph', 0, -0.08 + sp * 0.065, -0.095, 0.055, 0.042, 0.055, eyeVoid);
      }
      var hdI = grp(torI, 0, 0.22, 0.04); o.head = hdI; hdI.rotation.x = -0.68;
      gm(hdI, 'sph', 0, 0.06, 0, 0.23, 0.25, 0.23, infantM); // 畸形硕大头颅
      gm(hdI, 'sph', -0.052, 0.075, 0.098, 0.048, 0.052, 0.03, eyeVoid);
      gm(hdI, 'sph', 0.052, 0.075, 0.098, 0.048, 0.052, 0.03, eyeVoid);
      gm(hdI, 'box', 0, -0.01, 0.096, 0.072, 0.022, 0.025, eyeVoid);
      // 四肢反折着地
      function crawlLimb(sx, zOff, isFront) {
        var sh = grp(bodyI, sx * 0.15, 0.24, zOff);
        var u = gm(sh, 'cyl', sx * 0.06, 0.04, isFront ? 0.08 : -0.08, 0.048, 0.26, 0.048, infantM);
        u.rotation.z = sx * -0.55; u.rotation.x = isFront ? 0.45 : -0.45;
        var el = grp(sh, sx * 0.14, 0.04, isFront ? 0.18 : -0.18);
        gm(el, 'cyl', 0, -0.12, 0, 0.04, 0.26, 0.04, infantM);
        for (var cfi = -1; cfi <= 1; cfi++) gm(el, 'cone', cfi * 0.022, -0.25, 0.04, 0.014, 0.075, 0.014, eyeVoid).rotation.x = Math.PI / 2;
        return { sh: sh, el: el };
      }
      var cFL = crawlLimb(-1, 0.10, true), cFR = crawlLimb(1, 0.10, true);
      crawlLimb(-1, -0.14, false); crawlLimb(1, -0.14, false);
      o.armL = cFL.sh; o.armR = cFR.sh; o.elbowL = cFL.el; o.elbowR = cFR.el;
      attachSeverRings(o, root, 0.72);
      return o;
    }

    // 7–11. 人形系厉鬼：无头鬼影(ying) / 哭坟鬼(ku) / 敲门鬼(qiao) / 鬼差(guicha) / 鬼叫名(jiaoming)
    var h = cfg.h, w = cfg.w, hunch = cfg.hunch;
    var bodyMat = mat;
    if (kind === 'ku') bodyMat = makeGhostMat(red ? '#4c1816' : '#bab4a4', red, 0.90, red ? '#4c100e' : '#1c1b18', 0.96);
    else if (kind === 'qiao') bodyMat = makeGhostMat(red ? '#2b0b0a' : '#141518', red, 0.94, red ? '#3e0c0a' : '#060708', 0.94);
    else if (kind === 'guicha') bodyMat = makeGhostMat(red ? '#220606' : '#0b0d10', red, 0.96, red ? '#440808' : '#050608', 0.88, 0.12);
    else if (kind === 'jiaoming') bodyMat = makeGhostMat(red ? '#2b090a' : '#0e1014', red, 0.68, red ? '#4e0d0c' : '#090b10', 1);
    else if (kind === 'chaidao') bodyMat = makeGhostMat(red ? '#2c0a08' : '#181c18', red, 0.97, red ? '#4c0e0a' : '#080b08', 0.95, 0.04);

    var body2 = grp(root, 0, 0, 0); o.body = body2;
    gm(body2, 'cylL', 0, 0.32, 0, w * 1.06, 0.66, w * 0.82, bodyMat);
    var tor = grp(body2, 0, 0.62, 0);
    tor.rotation.x = hunch * 0.55; o.torso = tor;
    gm(tor, 'cylT', 0, h * 0.24, 0, w * 1.02, h * 0.48, w * 0.74, bodyMat);
    gm(tor, 'sph', -w * 0.50, h * 0.45, 0, w * 0.48, w * 0.40, w * 0.52, bodyMat);
    gm(tor, 'sph', w * 0.50, h * 0.45, 0, w * 0.48, w * 0.40, w * 0.52, bodyMat);

    if (kind === 'ying') {
      // 无头鬼影：真正无头！断颈断面 + 破损黑纱肩带 + 不断上升翻涌的黑红鬼气球
      var stump = grp(tor, 0, h * 0.49, 0); o.head = stump;
      gm(stump, 'cyl', 0, 0.01, 0, 0.11, 0.05, 0.11, makeGhostMat('#040406', red, 0.98, '#000000', 1));
      gm(stump, 'cyl', 0, 0.03, 0, 0.045, 0.05, 0.045, makeGhostMat('#2a080a', red, 0.94, '#420a0c', 0.8)); // 暗红颈椎断口
      var ragM = makeGhostMat(red ? '#260606' : '#08090c', red, 0.72, red ? '#420908' : '#050608', 1);
      gm(tor, 'box', -w * 0.44, h * 0.18, -0.06, 0.06, h * 0.44, 0.04, ragM).rotation.z = 0.12;
      gm(tor, 'box', w * 0.44, h * 0.18, -0.06, 0.06, h * 0.44, 0.04, ragM).rotation.z = -0.12;
      var mistM2 = makeGhostMat(red ? '#380909' : '#08090c', red, 0.58, red ? '#560d0b' : '#0a0b10', 1);
      o.mist = [];
      for (var yi = 0; yi < 6; yi++) {
        o.mist.push(gm(stump, 'sph', Math.sin(yi * 1.7) * 0.07, 0.07 + yi * 0.068, Math.cos(yi * 1.9) * 0.06, 0.14 - yi * 0.014, 0.14 - yi * 0.012, 0.14 - yi * 0.014, mistM2));
      }
    } else {
      var hd = grp(tor, 0, h * 0.50, 0); o.head = hd; hd.rotation.x = hunch * 0.45;
      var headMat = bodyMat;
      if (kind === 'qiao') headMat = makeGhostMat(red ? '#5c2824' : '#7a7266', red, 0.95, red ? '#320d0a' : '#141210', 0.88);
      else if (kind === 'guicha') headMat = makeGhostMat(red ? '#4d2220' : '#686b6e', red, 0.95, red ? '#2e0a0a' : '#101214', 0.9);
      else if (kind === 'chaidao') headMat = makeGhostMat(red ? '#5c2620' : '#6a7464', red, 0.96, red ? '#380c0a' : '#121810', 0.92);
      gm(hd, 'cyl', 0, 0.02, 0, 0.075, 0.09, 0.075, headMat);
      gm(hd, 'sph', 0, h * 0.10, 0.01, w * 0.62, h * 0.17, w * 0.64, headMat);

      if (kind === 'ku') {
        // 哭坟鬼：高白孝帽 + 垂落遮脸布 + 渗血泪痕 + 漆黑空洞 + 扩散哭声雾圈
        var clothM = makeGhostMat(red ? '#7c3430' : '#d6d2c6', red, 0.92, red ? '#4c1412' : '#24221e', 0.95);
        var tearM = makeGhostMat('#5a0a0c', red, 0.92, '#4a080a', 0.4);
        gm(hd, 'cyl', 0, h * 0.22, 0, w * 0.56, 0.24, w * 0.56, clothM);
        gm(hd, 'box', 0, h * 0.08, w * 0.34, w * 0.56, 0.28, 0.024, clothM);
        gm(hd, 'box', -0.045, h * 0.06, w * 0.356, 0.016, 0.16, 0.008, tearM); // 渗出布面的血泪
        gm(hd, 'box', 0.045, h * 0.05, w * 0.356, 0.016, 0.18, 0.008, tearM);
        gm(tor, 'box', 0, 0.08, 0, w * 1.06, 0.075, w * 0.80, clothM); // 麻布孝带
        gm(hd, 'box', 0, h * 0.09, w * 0.29, w * 0.42, 0.20, 0.03, makeGhostMat('#040406', red, 0.98, '#000000', 1));
        o.rings = [];
        var cryM = makeGhostMat(red ? '#8a2622' : '#b8c0c4', red, 0.26, red ? '#6c1814' : '#3a4246', 1);
        for (var kri = 0; kri < 3; kri++) {
          var cr = gm(body2, 'torusThin', 0, 0.24 + kri * 0.36, 0, 0.95, 0.95, 0.5, cryM);
          cr.rotation.x = Math.PI / 2;
          o.rings.push(cr);
        }
      } else if (kind === 'qiao') {
        // 敲门鬼：民国旧长衫立领 + 褐色尸斑 + 死灰浑浊双目 + 阴冷叩门涟漪环
        var spotM = makeGhostMat('#422e20', red, 0.95, '#120a06', 0.9);
        var deadEyeM = makeGhostMat('#9aa09e', red, 0.95, '#343a38', 0.4);
        gm(tor, 'cyl', 0, h * 0.47, 0, w * 0.52, 0.085, w * 0.52, bodyMat); // 旧长衫立领
        gm(hd, 'sph', -0.042, h * 0.11, w * 0.30, 0.036, 0.032, 0.02, deadEyeM);
        gm(hd, 'sph', 0.042, h * 0.11, w * 0.30, 0.036, 0.032, 0.02, deadEyeM);
        gm(hd, 'sph', -0.055, h * 0.075, w * 0.27, 0.038, 0.026, 0.02, spotM);
        gm(hd, 'sph', 0.048, h * 0.14, w * 0.26, 0.034, 0.022, 0.02, spotM);
        var qRing = gm(body2, 'torusThin', 0, 0.12, 0, 0.92, 0.92, 0.4, makeGhostMat(red ? '#6e1a18' : '#3e444a', red, 0.30, red ? '#4c1010' : '#181c20', 0.8));
        qRing.rotation.x = Math.PI / 2;
        o.rings = [qRing];
      } else if (kind === 'guicha') {
        // 鬼差：压低大檐黑制服帽 + 肩章黄铜扣 + 空洞眼窝 + 双层压制暗红光环 + 双侧摇晃铁链
        var capM = makeGhostMat(red ? '#2b0707' : '#0f1216', red, 0.96, red ? '#3e0808' : '#06080a', 0.75, 0.2);
        var brassG = makeGhostMat('#a4843e', red, 0.95, '#3c2c10', 0.36, 0.82);
        var voidE = makeGhostMat('#020203', red, 1, '#000000', 1);
        gm(tor, 'box', -w * 0.44, h * 0.47, 0, 0.16, 0.03, 0.12, brassG); // 肩章
        gm(tor, 'box', w * 0.44, h * 0.47, 0, 0.16, 0.03, 0.12, brassG);
        for (var gbi = 0; gbi < 3; gbi++) gm(tor, 'sph', 0, h * (0.18 + gbi * 0.09), w * 0.36, 0.028, 0.028, 0.018, brassG);
        gm(hd, 'cyl', 0, h * 0.19, 0, w * 0.72, 0.12, w * 0.74, capM);
        gm(hd, 'box', 0, h * 0.155, w * 0.34, w * 0.64, 0.022, 0.16, capM);
        gm(hd, 'sph', -0.056, h * 0.105, w * 0.28, 0.044, 0.044, 0.03, voidE);
        gm(hd, 'sph', 0.056, h * 0.105, w * 0.28, 0.044, 0.044, 0.03, voidE);
        var chainM = makeGhostMat('#3b2820', red, 0.95, '#180c08', 0.65, 0.72);
        var chG = grp(tor, w * 0.46, 0.04, 0.04); o.chain = chG;
        for (var li = 0; li < 6; li++) {
          var lk = gm(chG, 'torus', 0, -li * 0.11, 0, 0.095, 0.115, 0.095, chainM);
          if (li % 2) lk.rotation.y = Math.PI / 2;
        }
        // 左侧对称短铁链与暗红铁颈环
        var chG2 = grp(tor, -w * 0.46, 0.04, 0.02);
        for (var li2 = 0; li2 < 4; li2++) {
          var lk2 = gm(chG2, 'torus', 0, -li2 * 0.11, 0, 0.088, 0.105, 0.088, chainM);
          if (li2 % 2) lk2.rotation.y = Math.PI / 2;
        }
        gm(tor, 'torus', 0, h * 0.48, 0, 0.26, 0.26, 0.22, makeGhostMat('#5a1414', red, 0.95, '#3e0a0a', 0.55, 0.65)).rotation.x = Math.PI / 2;
        var supR1 = gm(body2, 'torusThin', 0, 0.08, 0, 1.18, 1.18, 0.6, makeGhostMat('#8c1012', true, 0.48, '#a41418', 0.4));
        var supR2 = gm(body2, 'torusThin', 0, 0.18, 0, 0.76, 0.76, 0.5, makeGhostMat('#b41c1e', true, 0.36, '#cc2224', 0.4));
        supR1.rotation.x = Math.PI / 2; supR2.rotation.x = Math.PI / 2;
        o.rings = [supR1, supR2];
      } else if (kind === 'jiaoming') {
        // 鬼叫名：张合漆黑血口 + 声波涟漪环
        var jawG = grp(hd, 0, h * 0.06, w * 0.28); o.jaw = jawG;
        gm(jawG, 'sph', 0, 0, 0, w * 0.44, h * 0.13, w * 0.24, makeGhostMat('#1a0204', red, 0.96, '#5a080c', 0.6));
        o.rings = [];
        var wavM = makeGhostMat(red ? '#a82824' : '#7a8a92', red, 0.34, red ? '#8c1c18' : '#3a4a54', 0.6);
        for (var wi = 0; wi < 2; wi++) {
          var wr = gm(hd, 'torusThin', 0, h * 0.07, w * 0.38 + wi * 0.18, 0.32 + wi * 0.24, 0.32 + wi * 0.24, 0.4, wavM);
          o.rings.push(wr);
        }
      } else if (kind === 'chaidao') {
        // 柴刀鬼：翻起破旧风衣领口 + 腐败尸斑 + 死寂空洞眼眶
        var rotSpotM = makeGhostMat('#36221c', red, 0.96, '#140806', 0.95);
        var cdEyeM = makeGhostMat('#08080a', red, 1, '#000000', 0.8);
        gm(tor, 'box', -w * 0.34, h * 0.46, w * 0.26, 0.12, 0.18, 0.06, bodyMat).rotation.z = 0.22;
        gm(tor, 'box', w * 0.34, h * 0.46, w * 0.26, 0.12, 0.18, 0.06, bodyMat).rotation.z = -0.22;
        gm(hd, 'sph', -0.055, h * 0.105, w * 0.28, 0.042, 0.036, 0.025, cdEyeM);
        gm(hd, 'sph', 0.055, h * 0.105, w * 0.28, 0.042, 0.036, 0.025, cdEyeM);
        gm(hd, 'sph', 0.06, h * 0.065, w * 0.26, 0.048, 0.034, 0.024, rotSpotM);
      }
    }

    // 手臂
    function gArm(sx) {
      var sh = grp(tor, sx * w * 0.52, h * 0.42, 0);
      var upLen = h * (kind === 'ying' ? 0.36 : 0.30);
      var foLen = h * (kind === 'ying' ? 0.36 : 0.30);
      gm(sh, 'cyl', 0, -upLen / 2, 0, 0.082, upLen, 0.082, bodyMat);
      var el = grp(sh, 0, -upLen, 0);
      gm(el, 'cyl', 0, -foLen / 2, 0, 0.068, foLen, 0.068, bodyMat);
      for (var fi = -1; fi <= 1; fi++) gm(el, 'cyl', fi * 0.032, -foLen - 0.068, 0.01, 0.02, 0.16, 0.02, bodyMat);
      return { sh: sh, el: el };
    }
    var aL = gArm(-1), aR = gArm(1);
    o.armL = aL.sh; o.armR = aR.sh; o.elbowL = aL.el; o.elbowR = aR.el;

    if (kind === 'ying') { o.armL.rotation.z = 0.14; o.armR.rotation.z = -0.14; o.elbowL.rotation.x = -0.18; o.elbowR.rotation.x = -0.18; }
    else if (kind === 'ku') { o.armL.rotation.x = -1.55; o.armR.rotation.x = -1.55; o.armL.rotation.z = -0.32; o.armR.rotation.z = 0.32; o.elbowL.rotation.x = -1.45; o.elbowR.rotation.x = -1.45; }
    else if (kind === 'qiao') { o.armR.rotation.x = -1.52; o.elbowR.rotation.x = -0.58; o.armL.rotation.z = 0.16; o.elbowL.rotation.x = -0.22; }
    else if (kind === 'guicha') {
      o.armL.rotation.x = -0.78; o.elbowL.rotation.x = -0.52; o.armR.rotation.z = -0.10;
      // 鬼差左手发黄名册
      gm(o.elbowL, 'box', 0, -h * 0.30 - 0.04, 0.07, 0.16, 0.22, 0.032, makeGhostMat('#9e8c5c', red, 0.94, '#2c2210', 0.85));
    } else if (kind === 'chaidao') {
      // 柴刀鬼右手垂拖一把布满铁锈与干血的巨型柴刀
      o.armL.rotation.z = 0.12; o.armR.rotation.z = -0.10; o.elbowR.rotation.x = -0.14;
      var clGrp = grp(o.elbowR, 0, -h * 0.30 - 0.03, 0.04); o.cleaver = clGrp;
      var clWood = makeGhostMat('#4c3020', red, 0.96, '#180c06', 0.9);
      var clRust = makeGhostMat(red ? '#6e2218' : '#5e3222', red, 0.96, red ? '#420c08' : '#1c0c06', 0.72, 0.55);
      var clEdge = makeGhostMat('#b4bab8', red, 0.96, red ? '#7a2018' : '#343838', 0.28, 0.85);
      gm(clGrp, 'cyl', 0, -0.06, 0.02, 0.034, 0.22, 0.034, clWood);
      gm(clGrp, 'box', 0, -0.44, 0.05, 0.024, 0.62, 0.16, clRust);
      gm(clGrp, 'box', 0, -0.44, 0.135, 0.012, 0.60, 0.032, clEdge);
      gm(clGrp, 'box', 0, -0.72, 0.07, 0.026, 0.10, 0.19, clRust);
      // 刀背铆钉与渗血锈斑
      var clBlood = makeGhostMat('#6c1010', red, 0.94, '#440808', 0.4, 0.2);
      gm(clGrp, 'box', 0, -0.58, 0.09, 0.028, 0.18, 0.08, clBlood);
      gm(clGrp, 'cyl', 0, -0.10, 0.02, 0.042, 0.03, 0.042, clRust);
    } else {
      o.armL.rotation.z = 0.14; o.armR.rotation.z = -0.14;
    }

    attachSeverRings(o, root, h);
    return o;
  }

  // ---------- 动画（含柴刀肢解 sever 视觉错位）----------
  function update(o, t, dt, opt) {
    if (!o) return;
    opt = opt || {};
    dt = Math.min(0.05, dt || 0.016);
    var ph = o._ph || (o._ph = 0);
    if (o.kind === 'ghost') {
      var b = o.body, cfg = o.cfg, gk = o.gKind;
      if (!b) return;
      var sev = Math.max(0, Math.min(3, opt.severed || 0));
      var hunt = !!opt.hunt;
      var pinned = !!opt.pinned;
      var animT = pinned ? 0.2 : t;
      b.position.y = (gk === 'guiying' ? 0 : Math.sin(animT * 2.0 + ph) * 0.016) + (opt.hover || 0);
      b.rotation.z = Math.sin(animT * 1.3 + ph) * 0.02 + (sev >= 1 ? 0.10 : 0);
      b.position.x = sev >= 1 ? 0.05 : 0;

      // 各鬼专属动画
      if (gk === 'sheng' && o.noose) {
        o.noose.rotation.z = Math.sin(animT * 2.4 + ph) * (hunt ? 0.26 : 0.10);
        o.noose.rotation.x = Math.cos(animT * 1.8 + ph) * 0.08;
      } else if (gk === 'jing' && o.shards) {
        for (var js2 = 0; js2 < o.shards.length; js2++) {
          var ja = animT * (hunt ? 2.2 : 0.9) + js2 * 1.57;
          o.shards[js2].position.set(Math.cos(ja) * 0.48, 0.62 + Math.sin(animT * 2.1 + js2) * 0.14, Math.sin(ja) * 0.30);
          o.shards[js2].rotation.y = ja * 1.4;
          o.shards[js2].rotation.z = Math.sin(ja) * 0.35;
        }
      } else if (gk === 'paijian' && o.hand) {
        o.hand.position.z = -0.14 + Math.sin(animT * (hunt ? 6.5 : 2.6)) * (hunt ? 0.12 : 0.04);
        o.hand.rotation.z = Math.sin(animT * 2.2) * 0.08;
      } else if (gk === 'kesou' && o.lungs) {
        var heave = 1 + (hunt ? 0.24 : 0.10) * Math.abs(Math.sin(animT * (hunt ? 7.5 : 3.2)));
        o.lungs.scale.set(heave, heave, heave);
      } else if (gk === 'guihua' && o.torso) {
        o.torso.position.z = 0.04 + (hunt ? 0.16 : 0.05) * (0.5 + 0.5 * Math.sin(animT * 2.8));
        if (o.eyes) {
          var es = hunt ? 1.45 : (0.7 + 0.35 * Math.sin(animT * 2.1));
          o.eyes[0].scale.set(0.024 * es, 0.016 * es, 0.014);
          o.eyes[1].scale.set(0.024 * es, 0.016 * es, 0.014);
        }
      } else if (gk === 'guiying') {
        var cSpd = hunt ? 11.0 : 3.4;
        var cw = Math.sin(animT * cSpd + ph) * (hunt ? 0.55 : 0.14);
        if (o.armL) o.armL.rotation.x = cw;
        if (o.armR) o.armR.rotation.x = -cw;
        if (o.head) o.head.rotation.z = Math.sin(animT * 3.8 + ph) * 0.16;
      } else if (gk === 'jiaoming') {
        var morph = 1 + 0.12 * Math.sin(animT * 4.5 + ph);
        b.scale.set(morph, 1 / Math.sqrt(morph), 1);
        if (o.jaw) o.jaw.scale.set(1, 0.75 + 0.65 * Math.abs(Math.sin(animT * (hunt ? 9 : 3.5))), 1);
      } else {
        if (o.torso) o.torso.rotation.x = cfg.hunch * 0.55 + Math.sin(animT * 1.7 + ph) * 0.03;
        if (o.armR && gk === 'qiao') o.armR.rotation.x = -1.52 + Math.sin(animT * (hunt ? 12 : 6.2)) * (hunt ? 0.34 : 0.20);
        if (o.armR && gk === 'chaidao') {
          var tgtRaise = hunt ? -2.35 : -0.12;
          o.armR.rotation.x += (tgtRaise - o.armR.rotation.x) * 0.18;
          if (o.elbowR) o.elbowR.rotation.x = hunt ? -0.45 : -0.14;
        }
        if (o.head) o.head.rotation.z = Math.sin(animT * 1.1 + ph) * 0.06;
        if (o.chain) o.chain.rotation.z = Math.sin(animT * 2.1 + ph) * 0.12;
      }

      // 雾气粒子 / 声波环动画
      if (o.mist) {
        for (var mi = 0; mi < o.mist.length; mi++) {
          var ms = o.mist[mi];
          ms.position.y += Math.sin(animT * 3.1 + mi * 1.4) * 0.0012;
          var msc = 1 + 0.14 * Math.sin(animT * 2.8 + mi * 1.9);
          ms.scale.y = ms.scale.x * msc;
        }
      }
      if (o.rings) {
        for (var ri = 0; ri < o.rings.length; ri++) {
          var rg = o.rings[ri];
          var rp = ((animT * (hunt ? 1.4 : 0.65) + ri * 0.5) % 1);
          var rsc = gk === 'guicha' ? (1.05 + 0.14 * Math.sin(animT * 3.2)) : (0.45 + rp * 1.15);
          rg.scale.set(rsc, rsc, 0.5);
        }
      }

      // 柴刀肢解效果（severed 1/2/3：躯干/头部错位倾斜 + 猩红灵异断口光环）
      if (o.torso) {
        o.torso.position.x = sev >= 2 ? -0.09 : (sev === 1 ? 0.04 : 0);
        o.torso.rotation.z = sev >= 2 ? -0.18 : (sev === 1 ? 0.09 : 0);
      }
      if (o.head && gk !== 'jing') {
        o.head.position.x = sev >= 3 ? 0.13 : 0;
        o.head.position.y = (cfg.h * 0.50) + (sev >= 3 ? 0.07 : 0);
        if (gk === 'guiying') o.head.position.y = 0.22 + (sev >= 3 ? 0.05 : 0);
        else if (gk === 'guihua') o.head.position.y = 0.31 + (sev >= 3 ? 0.05 : 0);
        o.head.rotation.z = Math.sin(animT * 1.1 + ph) * 0.06 + (sev >= 3 ? 0.42 : (sev >= 2 ? -0.14 : 0));
      }
      if (o.severRings) {
        for (var sri = 0; sri < o.severRings.length; sri++) {
          var sr = o.severRings[sri];
          sr.visible = sev > sri;
          if (sr.visible) {
            sr.rotation.z = t * (1.8 + sri * 0.7);
            var sp = 0.94 + 0.12 * Math.sin(t * 9 + sri * 2);
            sr.scale.set(sp, sp, 1);
          }
        }
      }
      return;
    }

    // 人形（活人 / 假人 / 尸体）
    var g = o.grp;
    if (o.kind === 'corpse') return;
    var walk = opt.walk || 0, crouch = opt.crouch || 0, peek = opt.peek || 0;
    var phw = (opt.walkPhase != null) ? opt.walkPhase : (t * 5.0 + ph);
    ph += dt * 1.5;
    if (opt.faceYaw != null) {
      var dy = opt.faceYaw - (o._yaw || 0);
      while (dy > Math.PI) dy -= Math.PI * 2;
      while (dy < -Math.PI) dy += Math.PI * 2;
      o._yaw = (o._yaw || 0) + dy * Math.min(1, dt * 5.5);
      g.rotation.y = o._yaw;
    }
    var br = Math.sin(ph * 1.1) * 0.012;
    o.torso.scale.y = 1 + br;
    o.torso.rotation.x = crouch * 0.42 + peek * 0.34 + Math.sin(ph * 0.7) * 0.012;
    g.position.y = -crouch * 0.22 + walk * Math.abs(Math.sin(phw)) * 0.022;
    var swing = Math.sin(phw) * 0.62 * walk;
    var cHip = crouch * 1.15, cKnee = crouch * 1.65;
    o.hipL.rotation.x = swing - cHip; o.hipR.rotation.x = -swing - cHip;
    o.kneeL.rotation.x = Math.max(0, -Math.sin(phw) * 0.7 * walk) + cKnee;
    o.kneeR.rotation.x = Math.max(0, Math.sin(phw) * 0.7 * walk) + cKnee;
    var idle = Math.sin(ph * 1.1) * 0.03;
    o.armL.rotation.x = -swing * 0.7 + idle - peek * 0.2; o.armR.rotation.x = swing * 0.7 + idle - peek * 0.2;
    o.elbowL.rotation.x = -0.12 - Math.max(0, swing) * 0.5 - peek * 0.3;
    o.elbowR.rotation.x = -0.12 - Math.max(0, -swing) * 0.5 - peek * 0.3;
    var hd2 = o.head;
    if (opt.lookPlayer) { hd2.rotation.y = 0; hd2.rotation.x = -0.05 + Math.sin(ph * 0.9) * 0.02; }
    else { hd2.rotation.y = Math.sin(t * 0.42 + ph) * 0.32; hd2.rotation.x = Math.sin(ph * 0.8) * 0.04; }
  }

  function build(kind, opts) {
    opts = opts || {};
    if (kind === 'mannequin') return buildMannequin(!!opts.headless);
    if (kind === 'corpse') return buildCorpse(opts);
    if (kind === 'ghost') return buildGhostBody(opts.kind, opts.red);
    var v = opts.variant | 0;
    var prof = profileFromName(opts.name) || (opts.who && ROLE_PROFILES[opts.who]);
    var pal = prof ? prof.pal : PERSON_PAL[((v % PERSON_PAL.length) + PERSON_PAL.length) % PERSON_PAL.length];
    var hOpt = prof ? {
      slim: prof.slim, longCoat: prof.longCoat, cap: prof.cap, helmet: prof.helmet,
      hardhat: prof.hardhat, nurseCap: prof.nurseCap, strawHat: prof.strawHat,
      stethoscope: prof.stethoscope, mask: prof.mask,
      longHair: prof.longHair, tie: prof.tie, apron: prof.apron,
      vestStripe: prof.vestStripe, badge: prof.badge, backpack: prof.backpack,
      purse: prof.purse, radio: prof.radio, notebook: prof.notebook, mop: prof.mop,
      phase: 0.7 + v * 1.3, bald: false
    } : { longCoat: v === 4, cap: v === 1, phase: 0.7 + v * 1.3, bald: false };
    var r = buildHuman(pal, hOpt);
    if (opts.act) {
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
