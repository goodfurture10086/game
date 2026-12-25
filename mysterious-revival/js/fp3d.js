/* 神秘复苏 · 真 3D（Three.js / WebGL）渲染器 —— 高清程序贴图场景 + 手绘贴图精灵
   - 场景几何全部从 64×36 网格程序生成：每格地板 / 顶棚 / 每段墙 + 踢脚线；家具是方块（正面/侧面分开贴图）；
     门是能转开的门板 + 门框；吸顶灯是发光灯板 + 光晕；地面还有地毯 / 水洼 / 血迹 / 纸屑等贴花与长椅 / 垃圾桶 / 盆栽 / 立牌
   - 贴图：MR.FP3DTEX 现场生成的 256×256 高清程序贴图（fp3dtex.js）；精灵沿用 fp.js 的手绘 canvas（MR.FP.getLib()）
   - 真光源：环境光 + 手电 SpotLight（带阴影）+ 红鬼烛 PointLight + 吸顶灯池 PointLight + 出口绿光；FogExp2 雾
   - 画面后处理（颗粒 / 扫描线 / 暗角 / 鬼眼红染 / 叠眼 / 红边 / 准星）画在 #game 的 2D 画布上，叠在 WebGL 上面
   依赖：window.THREE（本地 lib/three.min.js）+ MR.FP3DTEX + MR.FP + MR.WORLD / MR.ENGINE
   对外：MR.FP3D.available / MR.FP3D.setWorld(world, ents) / MR.FP3D.render(vctx, view) */
window.MR = window.MR || {};
MR.FP3D = (function () {
  'use strict';
  var T = 32, WS = 1.62, TP = T / WS, EYE = 0.96, VW = 960, VH = 540, WALL_H = 2.35;   // WS：每格 1.62 单位配合 84×48 大网格，整体空间扩大至约 2.2 倍！

  var available = false;
  try {
    available = !!(window.THREE && document.getElementById('gl'));
    if (available) { var tc = document.createElement('canvas'); available = !!(tc.getContext('webgl') || tc.getContext('experimental-webgl')); }
  } catch (e) { available = false; }

  var glCanvas = null, renderer = null, scene = null, camera = null, lib = null, TX = null, maxAniso = 4;
  var worldRef = null, entsRef = null, mill = false, curSceneId = 'mall';
  // 11 处灵异副本专属 3D 建筑视觉主题：墙/地/顶色调、层高、顶灯色温、雾色、管线、露天夜空
  var SCENE_THEMES = {
    mall:      { wall: 0xc2c8bd, floor: 0xb6bcb0, ceil: 0x9ea89e, skirt: 0x202b27, wallH: 2.52, lamp: 0xc8f0d8, glow: 0x9cd8b8, nAmb: 0x769288, nFog: 0x050b09, dAmb: 0xcad6cc, dFog: 0x0d1714, pipes: false, openSky: false },
    mill:      { wall: 0x98a08e, floor: 0x80867a, ceil: 0x6a7266, skirt: 0x1e2620, wallH: 2.72, lamp: 0xc2d88e, glow: 0xb0c874, nAmb: 0x748674, nFog: 0x060b07, dAmb: 0xbac4b2, dFog: 0x101710, pipes: true,  openSky: false },
    hospital:  { wall: 0xbadcd4, floor: 0x9ec2bc, ceil: 0xb0ccca, skirt: 0x1e3c36, wallH: 2.38, lamp: 0xaef6e2, glow: 0x7ce6cc, nAmb: 0x6c9c94, nFog: 0x030c0b, dAmb: 0xbcdad4, dFog: 0x0a1816, pipes: false, openSky: false },
    school:    { wall: 0xc6ccb2, floor: 0xa4a490, ceil: 0xb8b8a6, skirt: 0x283c2c, wallH: 2.46, lamp: 0xf4d28c, glow: 0xe6bc6c, nAmb: 0x828c78, nFog: 0x080a06, dAmb: 0xccd0ba, dFog: 0x12150e, pipes: false, openSky: false },
    qizhong:   { wall: 0xb8c6ac, floor: 0x98a090, ceil: 0xadb8a8, skirt: 0x223828, wallH: 2.48, lamp: 0xedd288, glow: 0xdcb864, nAmb: 0x768874, nFog: 0x050a07, dAmb: 0xc2ccb8, dFog: 0x0e150f, pipes: false, openSky: false },
    community: { wall: 0xaba89a, floor: 0x8e8c80, ceil: 0x969488, skirt: 0x242822, wallH: 2.18, lamp: 0xe8bc76, glow: 0xd89e50, nAmb: 0x7c8274, nFog: 0x070a07, dAmb: 0xc0bcb0, dFog: 0x121510, pipes: false, openSky: false },
    hotel:     { wall: 0xa8766e, floor: 0x782428, ceil: 0x8a6860, skirt: 0x28100e, wallH: 2.16, lamp: 0xff8c52, glow: 0xe66634, nAmb: 0x8c5e56, nFog: 0x100505, dAmb: 0xbc9488, dFog: 0x1a0c0b, pipes: false, openSky: false },
    funeral:   { wall: 0xa4b0b8, floor: 0x76808a, ceil: 0x8e9aa4, skirt: 0x1a222a, wallH: 2.76, lamp: 0xbcd8f4, glow: 0x92bae6, nAmb: 0x6e8296, nFog: 0x04080e, dAmb: 0xb0c0ce, dFog: 0x0c131c, pipes: false, openSky: false },
    subway:    { wall: 0x8296a2, floor: 0x66727c, ceil: 0x58646e, skirt: 0x182228, wallH: 2.86, lamp: 0x92c4dc, glow: 0x6ca4c4, nAmb: 0x607a8e, nFog: 0x03080c, dAmb: 0x8ea6b6, dFog: 0x091218, pipes: true,  openSky: false },
    huanggang: { wall: 0xb49a74, floor: 0x72664e, ceil: 0x242822, skirt: 0x2c2016, wallH: 2.72, lamp: 0xea7e42, glow: 0xd45c2c, nAmb: 0x746c56, nFog: 0x0a0805, dAmb: 0xb2aa8e, dFog: 0x14140d, pipes: false, openSky: true  },
    gujie:     { wall: 0xac6860, floor: 0x645656, ceil: 0x220e10, skirt: 0x281210, wallH: 2.95, lamp: 0xff4e3a, glow: 0xe22c20, nAmb: 0x885650, nFog: 0x120405, dAmb: 0xb88078, dFog: 0x1c0a0b, pipes: false, openSky: true  },
    mountain:  { wall: 0x8c8472, floor: 0x4c5844, ceil: 0x1a221c, skirt: 0x242018, wallH: 2.55, lamp: 0xdca058, glow: 0xc27e38, nAmb: 0x5c7262, nFog: 0x070d0a, dAmb: 0x98aa9a, dFog: 0x121c16, pipes: false, openSky: true  }
  };
  function sceneTheme() { return SCENE_THEMES[curSceneId] || SCENE_THEMES.mall; }
  function groundY(wx, wz) {
    if (!worldRef || !worldRef.terrainMode || worldRef.terrainMode === 'flat' || !MR.WORLD || !MR.WORLD.terrainY) return 0;
    return MR.WORLD.terrainY(worldRef.terrainMode, wx, wz, worldRef.houses, WS);
  }
  // 一鬼一域：12 种厉鬼各自独立的鬼域光照、雾效、粒子形态、空间异象与后处理色彩
  var GHOST_DOMAINS_3D = {
    ying:     { name: '暗影死域',     ambI: 0.045, ambC: 0x3a404c, hemiI: 0.08, hemiC: 0x2a303c, hemiG: 0x050608, fogC: 0x040508, fogD: 0.34, postCol: [0.10, 0.12, 0.18], desat: 0.88, mode: 0, ca: 0.002, vig: 0.22, scan: 0.01, pCol: [0.08, 0.09, 0.12], pShape: 3, pDens: 0.72, prop: 'tendril' },
    ku:       { name: '坟土阴霾域',   ambI: 0.09,  ambC: 0x9c987e, hemiI: 0.15, hemiC: 0x86846c, hemiG: 0x1a1912, fogC: 0x1e1e15, fogD: 0.28, postCol: [0.46, 0.44, 0.30], desat: 0.58, mode: 0, ca: 0.002, vig: 0.16, scan: 0.01, pCol: [0.92, 0.90, 0.80], pShape: 0, pDens: 0.95, prop: '' },
    sheng:    { name: '吊绳枯林域',   ambI: 0.08,  ambC: 0x946e5a, hemiI: 0.14, hemiC: 0x7c5848, hemiG: 0x180e0a, fogC: 0x18100c, fogD: 0.26, postCol: [0.44, 0.28, 0.20], desat: 0.48, mode: 0, ca: 0.002, vig: 0.20, scan: 0.01, pCol: [0.76, 0.62, 0.44], pShape: 0, pDens: 0.50, prop: 'noose' },
    qiao:     { name: '尸斑朽域',     ambI: 0.07,  ambC: 0x5c6c56, hemiI: 0.12, hemiC: 0x485844, hemiG: 0x0e140d, fogC: 0x0f150e, fogD: 0.32, postCol: [0.24, 0.34, 0.22], desat: 0.65, mode: 0, ca: 0.003, vig: 0.22, scan: 0.02, pCol: [0.56, 0.60, 0.48], pShape: 3, pDens: 0.78, prop: '' },
    jing:     { name: '碎镜寒域',     ambI: 0.11,  ambC: 0x7ca6c2, hemiI: 0.18, hemiC: 0x6a96b4, hemiG: 0x101c24, fogC: 0x0e1a24, fogD: 0.24, postCol: [0.34, 0.54, 0.72], desat: 0.42, mode: 1, ca: 0.008, vig: 0.14, scan: 0.01, pCol: [0.76, 0.92, 1.00], pShape: 2, pDens: 0.85, prop: 'shard' },
    guiying:  { name: '青黑阴霾域',   ambI: 0.09,  ambC: 0x3c766e, hemiI: 0.16, hemiC: 0x2c645c, hemiG: 0x071614, fogC: 0x091d1b, fogD: 0.32, postCol: [0.16, 0.46, 0.42], desat: 0.56, mode: 0, ca: 0.003, vig: 0.18, scan: 0.01, pCol: [0.24, 0.56, 0.52], pShape: 3, pDens: 0.92, prop: 'tendril' },
    paijian:  { name: '熄灯幽暗域',   ambI: 0.06,  ambC: 0x484472, hemiI: 0.10, hemiC: 0x36325c, hemiG: 0x080714, fogC: 0x0a0916, fogD: 0.33, postCol: [0.20, 0.18, 0.44], desat: 0.52, mode: 0, ca: 0.003, vig: 0.30, scan: 0.01, pCol: [0.58, 0.78, 1.00], pShape: 1, pDens: 0.74, prop: 'wisp' },
    jiaoming: { name: '死讯噪波域',   ambI: 0.09,  ambC: 0x8e8a78, hemiI: 0.15, hemiC: 0x767264, hemiG: 0x161510, fogC: 0x151410, fogD: 0.25, postCol: [0.42, 0.40, 0.34], desat: 0.68, mode: 2, ca: 0.007, vig: 0.16, scan: 0.07, pCol: [0.76, 0.74, 0.66], pShape: 3, pDens: 0.65, prop: '' },
    kesou:    { name: '瘟疫黄瘴域',   ambI: 0.095, ambC: 0x9c8848, hemiI: 0.16, hemiC: 0x826e36, hemiG: 0x1c1608, fogC: 0x1f190a, fogD: 0.31, postCol: [0.52, 0.42, 0.16], desat: 0.42, mode: 0, ca: 0.003, vig: 0.20, scan: 0.01, pCol: [0.78, 0.70, 0.34], pShape: 3, pDens: 0.94, prop: '' },
    guihua:   { name: '灰败油画世界', ambI: 0.10,  ambC: 0x868a8e, hemiI: 0.16, hemiC: 0x72767a, hemiG: 0x161718, fogC: 0x18191b, fogD: 0.28, postCol: [0.34, 0.36, 0.38], desat: 0.86, mode: 3, ca: 0.002, vig: 0.22, scan: 0.01, pCol: [0.68, 0.70, 0.72], pShape: 0, pDens: 0.98, prop: '' },
    guicha:   { name: '绝对无光域',   ambI: 0.025, ambC: 0x421c1e, hemiI: 0.05, hemiC: 0x321214, hemiG: 0x040203, fogC: 0x030203, fogD: 0.42, postCol: [0.16, 0.04, 0.05], desat: 0.76, mode: 4, ca: 0.004, vig: 0.34, scan: 0.02, pCol: [0.58, 0.22, 0.20], pShape: 1, pDens: 0.62, prop: 'chain' },
    chaidao:  { name: '锈血媒介域',   ambI: 0.075, ambC: 0x8c3c36, hemiI: 0.13, hemiC: 0x742a26, hemiG: 0x180807, fogC: 0x1a0808, fogD: 0.29, postCol: [0.54, 0.16, 0.14], desat: 0.45, mode: 5, ca: 0.005, vig: 0.20, scan: 0.02, pCol: [0.92, 0.34, 0.24], pShape: 1, pDens: 0.80, prop: 'shard' }
  };
  var domPropGrp = null, domPropKind = '', domPropItems = [], domSmooth = 0;
  var geomGroup = null;
  var doorObjs = [], lampPos = [], lampPool = [], sPool = [], sPoolSelf = [];
  var lampMeshes = [], lampGlows = [], lampFixtureMat = null, lampGlowMat = null, animProps = [];
  var amb = null, hemi = null, dayLight = null, spot = null, spotFill = null, nearLight = null, candleLight = null, exitGlow = null, ghostLight = null;
  var matCache = {}, texCache = new Map();
  var ready = false;
  var post = null, lastT = 0, fxTime = 0, revealT = 0, seenGhost = false;
  var coneMesh = null, coneMat = null, dustPts = null, dustMat = null, jossPts = null, jossMat = null, _tmpV = null;
  var set = { fov: 74, exp: 1, bloom: 1, quality: 2 };
  var vmGrp = null, vmLight = null, vmTorch = null, vmCandle = null, vmWax = null, vmWick = null, vmKnife = null, vmFlame = null, vmFlameMat = null, vmFlameHalo = null, vmFlameHaloMat = null, vmTorchLens = null, vmArmR = null, vmArmL = null, vmSlash = null, vmSlashMat = null;
  var vmNail = null, vmBox = null, vmBoxLid = null, vmMusicBox = null, vmMbKey = null, vmMbCyl = null, vmCharm = null, vmMirror = null, vmMirrorGlass = null, vmWhiteCandle = null, vmWhiteFlame = null, vmSkin = null, vmCoin = null, vmIncense = null, vmCloak = null;
  var shPool = [], shGeo = null, shMat = null;
  var medPool = [], medGeo = null, medMat = null, medWorld = null, medTrailWorld = null, ghostSuppressHint = null;
  var pTrailPool = [], pTrailMat = null, slashGhostMesh = null, slashWorldHint = null;
  var charGroup = null, charObjs = {}, ghostBody = null, ghostBodyKey = '', lastCharT = 0;
  var propGroup = null, propObjs = {};
  var lastPx = -1, lastPz = -1, walkPhase = 0, moveAmt = 0, lastYawS = null, lastPitchS = 0, swayX = 0, swayY = 0;
  var warmSeq = 0;
  function applySettings(o) {
    if (!o) return;
    if (o.fov) set.fov = Math.max(55, Math.min(100, +o.fov));
    if (o.exp) set.exp = Math.max(0.3, Math.min(2.2, +o.exp));
    if (o.bloom != null) set.bloom = Math.max(0, Math.min(2, +o.bloom));
    if (o.quality != null) set.quality = +o.quality;
  }

  function mk(w, h) { var c = document.createElement('canvas'); c.width = w; c.height = h; return c; }

  // 高清贴图：线性过滤 + mipmap + 各向异性 + sRGB
  function texHi(c, aniso) {
    var t = new THREE.CanvasTexture(c);
    t.magFilter = THREE.LinearFilter;
    t.minFilter = THREE.LinearMipmapLinearFilter;
    t.generateMipmaps = true;
    t.wrapS = THREE.RepeatWrapping; t.wrapT = THREE.RepeatWrapping;
    if (THREE.sRGBEncoding !== undefined) t.encoding = THREE.sRGBEncoding;
    t.anisotropy = Math.min(aniso || 4, maxAniso);
    return t;
  }
  function texLin(c, aniso) {
    if (!c) return null;
    var t = new THREE.CanvasTexture(c);
    t.magFilter = THREE.LinearFilter;
    t.minFilter = THREE.LinearMipmapLinearFilter;
    t.generateMipmaps = true;
    t.wrapS = THREE.RepeatWrapping; t.wrapT = THREE.RepeatWrapping;
    t.anisotropy = Math.min(aniso || 4, maxAniso);
    return t;
  }
  function texOfCanvas(c) {
    if (c.__fptex) return c.__fptex;
    var t = texHi(c, 2);
    c.__fptex = t; return t;
  }
  // 没装 fp3dtex 时的老贴图兜底（64×64 像素风）
  function texOfData(d) {
    if (texCache.has(d)) return texCache.get(d);
    var c = mk(64, 64), x = c.getContext('2d'), id = x.createImageData(64, 64); id.data.set(d); x.putImageData(id, 0, 0);
    var t = new THREE.CanvasTexture(c);
    t.magFilter = THREE.NearestFilter; t.minFilter = THREE.NearestFilter; t.generateMipmaps = false;
    t.wrapS = THREE.RepeatWrapping; t.wrapT = THREE.RepeatWrapping;
    if (THREE.sRGBEncoding !== undefined) t.encoding = THREE.sRGBEncoding;
    texCache.set(d, t); return t;
  }

  function wallMat(id) {
    var k = 'w' + id + '_' + curSceneId;
    if (!matCache[k]) {
      var st0 = sceneTheme();
      if (TX) {
        var info = TX.wall(id);
        var wt = texHi(info.cv, 8);
        var wn = TX.normalFrom ? texLin(TX.normalFrom(info.cv, 2.6), 8) : null;
        var wr = TX.roughFrom ? texLin(TX.roughFrom(info.cv, info.rough, 0.34, id === 1 || id === 2), 4) : null;
        var opts = { color: st0.wall, map: wt, roughness: wr ? 1.0 : info.rough, metalness: info.metal, side: THREE.DoubleSide, vertexColors: true };
        if (wn) { opts.normalMap = wn; opts.normalScale = new THREE.Vector2(1.05, 1.05); }
        else { opts.bumpMap = wt; opts.bumpScale = 0.036; }
        if (wr) opts.roughnessMap = wr;
        matCache[k] = new THREE.MeshStandardMaterial(opts);
      } else {
        matCache[k] = new THREE.MeshLambertMaterial({ color: st0.wall, map: texOfData(lib.matTex[id] || lib.tex.concrete), side: THREE.DoubleSide, vertexColors: true });
      }
    }
    return matCache[k];
  }
  // 家具：三张材质（正面 / 侧面 / 顶面），按长边方向分配
  function wallUpMat(id) {
    var k = 'wu' + id + '_' + curSceneId;
    if (!matCache[k]) {
      var st0 = sceneTheme();
      if (TX && TX.wallUpper) {
        var wuc = TX.wallUpper(id);
        var wut = texHi(wuc, 8);
        var wun = TX.normalFrom ? texLin(TX.normalFrom(wuc, 2.2), 8) : null;
        var opts2 = { color: st0.wall, map: wut, roughness: 0.90, metalness: 0.05, side: THREE.DoubleSide, vertexColors: true };
        if (wun) { opts2.normalMap = wun; opts2.normalScale = new THREE.Vector2(0.95, 0.95); }
        else { opts2.bumpMap = wut; opts2.bumpScale = 0.03; }
        matCache[k] = new THREE.MeshStandardMaterial(opts2);
      } else matCache[k] = wallMat(id);
    }
    return matCache[k];
  }
  function furnMats(id) {
    var k = 'fm' + id;
    if (!matCache[k]) {
      var metal = (id === 21 || id === 22 || id === 25 || id === 28) ? 0.38 : (id === 20 ? 0.24 : 0.06);
      var face, side, top;
      if (TX) {
        var fCv = TX.furn(id, 'face'), sCv = TX.furn(id, 'side'), tCv = TX.furn(id, 'top');
        var fTx = texHi(fCv, 4), sTx = texHi(sCv, 4), tTx = texHi(tCv, 4);
        var fNm = TX.normalFrom ? texLin(TX.normalFrom(fCv, 2.2), 4) : null;
        var sNm = TX.normalFrom ? texLin(TX.normalFrom(sCv, 1.8), 4) : null;
        var fRg = TX.roughFrom ? texLin(TX.roughFrom(fCv, 0.52, 0.34, false), 4) : null;
        var fOpt = { map: fTx, roughness: fRg ? 1.0 : 0.56, metalness: metal };
        if (fNm) { fOpt.normalMap = fNm; fOpt.normalScale = new THREE.Vector2(0.85, 0.85); }
        if (fRg) fOpt.roughnessMap = fRg;
        var sOpt = { map: sTx, roughness: 0.68, metalness: metal, color: 0xc8c8c8 };
        if (sNm) { sOpt.normalMap = sNm; sOpt.normalScale = new THREE.Vector2(0.7, 0.7); }
        face = new THREE.MeshStandardMaterial(fOpt);
        side = new THREE.MeshStandardMaterial(sOpt);
        top = new THREE.MeshStandardMaterial({ map: tTx, roughness: 0.70, metalness: metal, color: 0xeeeeee });
      } else {
        na(face, side, top, id);
      }
      matCache[k] = { face: face, side: side, top: top };
    }
    return matCache[k];
  }
  function na(face, side, top, id) {
    // 兜底：全部用 64×64 老贴图
    if (!face) face = new THREE.MeshLambertMaterial({ map: texOfData(lib.matTex[id] || lib.tex.crate), side: THREE.DoubleSide });
    if (!side) side = face;
    if (!top) top = face;
    return { face: face, side: side, top: top };
  }
  function doorMats(id) {
    var k = 'dm' + id;
    if (!matCache[k]) {
      if (TX) {
        var dCv = TX.door(id, 'face'), dsCv = TX.door(id, 'side');
        var dTx = texHi(dCv, 4), dsTx = texHi(dsCv, 4);
        var dNm = TX.normalFrom ? texLin(TX.normalFrom(dCv, 2.5), 4) : null;
        var dRg = TX.roughFrom ? texLin(TX.roughFrom(dCv, id === 30 ? 0.62 : 0.44, 0.30, false), 4) : null;
        var dOpt = { map: dTx, roughness: dRg ? 1.0 : (id === 30 ? 0.66 : 0.46), metalness: id === 30 ? 0.04 : 0.42 };
        if (dNm) { dOpt.normalMap = dNm; dOpt.normalScale = new THREE.Vector2(0.95, 0.95); }
        if (dRg) dOpt.roughnessMap = dRg;
        matCache[k] = {
          face: new THREE.MeshStandardMaterial(dOpt),
          side: new THREE.MeshStandardMaterial({ map: dsTx, roughness: 0.74, metalness: 0.12 })
        };
      } else {
        var m = new THREE.MeshLambertMaterial({ map: texOfData(lib.matTex[id] || lib.tex.door), side: THREE.DoubleSide });
        matCache[k] = { face: m, side: m };
      }
    }
    return matCache[k];
  }
  function solidMat(key, color, rough, metal) {
    if (!matCache[key]) matCache[key] = new THREE.MeshStandardMaterial({ color: color, roughness: rough == null ? 0.8 : rough, metalness: metal || 0 });
    return matCache[key];
  }
  function decalTex(kind) {
    var k = 'dc' + kind;
    if (!matCache[k]) {
      var isWet = (kind === 'puddle' || kind === 'blood' || kind === 'bloodtrail');
      var isGlass = (kind === 'glass');
      matCache[k] = new THREE.MeshStandardMaterial({
        map: texHi(TX.decal(kind), 4), transparent: true,
        roughness: isWet ? 0.10 : (isGlass ? 0.14 : 0.72),
        metalness: isWet ? 0.34 : (isGlass ? 0.65 : 0.0),
        depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2
      });
    }
    return matCache[k];
  }

  // ---------- 几何批处理 ----------
  function Batch() { this.p = []; this.n = []; this.uv = []; this.i = []; this.col = []; }
  // c0..c3：四个角的顶点色亮度（不传 = 1；同一批里只要有一个带色，整批都补顶点色）
  Batch.prototype.quad = function (ax, ay, az, bx, by, bz, cx, cy, cz, dx, dy, dz, nx, ny, nz, u0, v0, u1, v1, c0, c1, c2, c3) {
    var b = this.p.length / 3;
    this.p.push(ax, ay, az, bx, by, bz, cx, cy, cz, dx, dy, dz);
    for (var k = 0; k < 4; k++) this.n.push(nx, ny, nz);
    this.uv.push(u0, v0, u1, v0, u1, v1, u0, v1);
    if (c0 != null || this.col.length) {
      while (this.col.length < b * 3) this.col.push(1, 1, 1);
      var cs = [c0 == null ? 1 : c0, c1 == null ? 1 : c1, c2 == null ? 1 : c2, c3 == null ? 1 : c3];
      for (var q = 0; q < 4; q++) { var cv = cs[q]; this.col.push(cv, cv * 0.985, cv * 0.95); }
    }
    this.i.push(b, b + 1, b + 2, b, b + 2, b + 3);
  };
  Batch.prototype.mesh = function (mat, receiveShadow) {
    if (!this.p.length) return null;
    var g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.p, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.n, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(this.uv, 2));
    if (this.col.length >= this.p.length) g.setAttribute('color', new THREE.Float32BufferAttribute(this.col, 3));
    g.setIndex(this.i);
    g.computeBoundingSphere();
    var m = new THREE.Mesh(g, mat);
    if (receiveShadow) m.receiveShadow = true;
    return m;
  };

  // ---------- 建世界 ----------
  function clearGroup() {
    if (!geomGroup) { geomGroup = new THREE.Group(); scene.add(geomGroup); return; }
    geomGroup.traverse(function (o) { if (o.geometry) o.geometry.dispose(); });
    while (geomGroup.children.length) geomGroup.remove(geomGroup.children[0]);
    doorObjs = []; lampPos = []; lampMeshes = []; lampGlows = []; animProps = [];
    // 3D 低模人物也一起清掉（几何体是共享缓存，不 dispose）
    charObjs = {};
    if (charGroup) { while (charGroup.children.length) charGroup.remove(charGroup.children[0]); }
    propObjs = {};
    if (propGroup) { while (propGroup.children.length) propGroup.remove(propGroup.children[0]); }
    if (ghostBody) { try { if (ghostBody.grp.parent) ghostBody.grp.parent.remove(ghostBody.grp); } catch (e) {} ghostBody = null; ghostBodyKey = ''; }
    lastCharT = 0;
  }

  // 11 场景专属 3D 复合家具：让医院/酒店/学校/殡仪馆/黄岗村/鬼街/地铁一眼可辨
  function addSceneFurn(e, fk2, fw, fdpt, fh) {
    var cx = e.x / TP, cz = e.y / TP;
    var longX = fw >= fdpt;
    var rotY = longX ? 0 : Math.PI / 2;
    var len = Math.max(fw, fdpt), wid = Math.min(fw, fdpt);
    function bx(g, w, h, d, mat, x, y, z) {
      var m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
      m.position.set(x, y, z); m.castShadow = true; m.receiveShadow = true; g.add(m); return m;
    }
    function cy(g, rt, rb, h, mat, x, y, z) {
      var m = new THREE.Mesh(new THREE.CylinderGeometry(rt, rb, h, 10), mat);
      m.position.set(x, y, z); m.castShadow = true; g.add(m); return m;
    }

    // 1. 医院：病床 + 输液架（替换 counter / crate / cabinet）
    if (curSceneId === 'hospital' && (fk2 === 24 || fk2 === 23 || fk2 === 22)) {
      var gH = new THREE.Group(); gH.position.set(cx, 0, cz); gH.rotation.y = rotY;
      var steel = solidMat('hosp_steel', 0xa8bab8, 0.35, 0.72);
      var sheet = solidMat('hosp_sheet', 0xcadbd6, 0.88, 0);
      var pillow = solidMat('hosp_pil', 0xdde8e4, 0.92, 0);
      var L = Math.min(len, 1.85), W2 = Math.min(wid, 0.92);
      bx(gH, L, 0.14, W2, sheet, 0, 0.48, 0);
      bx(gH, L + 0.04, 0.06, W2 + 0.04, steel, 0, 0.38, 0);
      bx(gH, 0.32, 0.10, W2 * 0.65, pillow, -L * 0.34, 0.59, 0);
      bx(gH, 0.05, 0.78, W2 + 0.02, steel, -L * 0.5, 0.39, 0);
      bx(gH, 0.05, 0.62, W2 + 0.02, steel, L * 0.5, 0.31, 0);
      for (var hx = -1; hx <= 1; hx += 2) for (var hz = -1; hz <= 1; hz += 2) {
        cy(gH, 0.025, 0.025, 0.38, steel, hx * (L * 0.45), 0.19, hz * (W2 * 0.42));
      }
      // 旁边输液架
      cy(gH, 0.014, 0.014, 1.56, steel, -L * 0.42, 0.78, W2 * 0.52);
      bx(gH, 0.08, 0.14, 0.04, solidMat('hosp_iv', 0x8ad6c8, 0.35, 0.1), -L * 0.42, 1.40, W2 * 0.52);
      geomGroup.add(gH);
      return true;
    }

    // 2. 酒店：暗红床品双人床 + 实木床头板
    if (curSceneId === 'hotel' && (fk2 === 24 || fk2 === 23 || fk2 === 20)) {
      var gHt = new THREE.Group(); gHt.position.set(cx, 0, cz); gHt.rotation.y = rotY;
      var wood = solidMat('htl_wood', 0x3b2019, 0.7, 0.05);
      var quilt = solidMat('htl_quilt', 0x6b1e22, 0.9, 0);
      var pil = solidMat('htl_pil', 0xd8cec0, 0.92, 0);
      var L2 = Math.min(len, 1.88), W3 = Math.min(wid, 1.15);
      bx(gHt, L2, 0.24, W3, wood, 0, 0.22, 0);
      bx(gHt, L2 * 0.96, 0.18, W3 * 0.96, quilt, 0.03, 0.42, 0);
      bx(gHt, 0.08, 0.96, W3 + 0.06, wood, -L2 * 0.48, 0.48, 0);
      bx(gHt, 0.28, 0.10, W3 * 0.38, pil, -L2 * 0.32, 0.54, -W3 * 0.22);
      bx(gHt, 0.28, 0.10, W3 * 0.38, pil, -L2 * 0.32, 0.54, W3 * 0.22);
      geomGroup.add(gHt);
      return true;
    }

    // 3. 学校 / 七中：木制课桌 + 课椅 + 摊开书本
    if ((curSceneId === 'school' || curSceneId === 'qizhong') && (fk2 === 24 || fk2 === 23 || fk2 === 22)) {
      var gS = new THREE.Group(); gS.position.set(cx, 0, cz); gS.rotation.y = rotY;
      var oak = solidMat('sch_oak', 0x7a5c3a, 0.78, 0);
      var leg = solidMat('sch_leg', 0x262a2c, 0.55, 0.5);
      var L3 = Math.min(len, 1.25), W4 = Math.min(wid, 0.68);
      bx(gS, L3, 0.05, W4, oak, 0, 0.72, 0);
      bx(gS, L3 * 0.9, 0.11, W4 * 0.85, oak, 0, 0.63, 0);
      for (var sx = -1; sx <= 1; sx += 2) for (var sz = -1; sz <= 1; sz += 2) {
        bx(gS, 0.04, 0.70, 0.04, leg, sx * (L3 * 0.44), 0.35, sz * (W4 * 0.42));
      }
      // 课椅
      bx(gS, 0.36, 0.04, 0.34, oak, 0, 0.42, W4 * 0.55);
      bx(gS, 0.36, 0.34, 0.04, oak, 0, 0.60, W4 * 0.70);
      // 桌上旧书本
      bx(gS, 0.24, 0.025, 0.18, solidMat('sch_book', 0xc9bfa2, 0.92, 0), -0.14, 0.755, -0.04);
      geomGroup.add(gS);
      return true;
    }

    // 4. 殡仪馆：冷白冰棺 / 停尸台
    if (curSceneId === 'funeral' && (fk2 === 24 || fk2 === 23 || fk2 === 21)) {
      var gF = new THREE.Group(); gF.position.set(cx, 0, cz); gF.rotation.y = rotY;
      var plinth = solidMat('fun_plinth', 0x283038, 0.65, 0.25);
      var trim = solidMat('fun_trim', 0x627280, 0.32, 0.68);
      var ice = new THREE.MeshStandardMaterial({ color: 0x9ec4d8, roughness: 0.18, metalness: 0.15, transparent: true, opacity: 0.68 });
      var L4 = Math.min(len, 1.92), W5 = Math.min(wid, 0.86);
      bx(gF, L4, 0.48, W5, plinth, 0, 0.24, 0);
      bx(gF, L4 * 0.94, 0.05, W5 * 0.94, trim, 0, 0.50, 0);
      bx(gF, L4 * 0.90, 0.36, W5 * 0.84, ice, 0, 0.70, 0);
      bx(gF, L4 * 0.92, 0.04, W5 * 0.88, trim, 0, 0.89, 0);
      geomGroup.add(gF);
      return true;
    }

    // 5. 黄岗村：老旧黑木棺材 / 供桌神龛
    if (curSceneId === 'huanggang' && (fk2 === 24 || fk2 === 23 || fk2 === 22)) {
      var gV = new THREE.Group(); gV.position.set(cx, groundY(cx, cz), cz); gV.rotation.y = rotY;
      var darkW = solidMat('vil_wood', 0x241a12, 0.88, 0);
      var trimW = solidMat('vil_trim', 0x3b2a1c, 0.84, 0);
      var L5 = Math.min(len, 1.85), W6 = Math.min(wid, 0.78);
      if (fk2 === 23) {
        // 黑漆老棺材
        bx(gV, L5, 0.52, W6 * 0.86, darkW, 0, 0.28, 0);
        bx(gV, L5 + 0.08, 0.12, W6, trimW, 0, 0.59, 0);
        bx(gV, L5 * 0.72, 0.08, W6 * 0.72, darkW, 0, 0.68, 0);
      } else {
        // 农村老供桌 + 牌位
        bx(gV, L5, 0.07, W6, darkW, 0, 0.82, 0);
        for (var vx = -1; vx <= 1; vx += 2) for (var vz = -1; vz <= 1; vz += 2) {
          bx(gV, 0.07, 0.80, 0.07, darkW, vx * (L5 * 0.44), 0.40, vz * (W6 * 0.40));
        }
        bx(gV, 0.14, 0.34, 0.05, trimW, 0, 1.02, -W6 * 0.25);
        cy(gV, 0.018, 0.02, 0.16, solidMat('vil_cnd', 0x7c1814, 0.7, 0), -0.22, 0.93, -W6 * 0.18);
        cy(gV, 0.018, 0.02, 0.16, solidMat('vil_cnd', 0x7c1814, 0.7, 0), 0.22, 0.93, -W6 * 0.18);
      }
      geomGroup.add(gV);
      return true;
    }

    // 6. 鬼街：暗红雕花古铺柜台
    if (curSceneId === 'gujie' && (fk2 === 24 || fk2 === 23)) {
      var gG = new THREE.Group(); gG.position.set(cx, 0, cz); gG.rotation.y = rotY;
      var lacq = solidMat('gj_lacq', 0x3b1210, 0.56, 0.08);
      var goldT = solidMat('gj_gold', 0x8e6b2e, 0.42, 0.65);
      var L6 = Math.min(len, 1.75), W7 = Math.min(wid, 0.72);
      bx(gG, L6, 0.92, W7, lacq, 0, 0.46, 0);
      bx(gG, L6 + 0.08, 0.06, W7 + 0.08, lacq, 0, 0.95, 0);
      bx(gG, L6 + 0.02, 0.04, W7 + 0.02, goldT, 0, 0.82, 0);
      bx(gG, L6 + 0.02, 0.04, W7 + 0.02, goldT, 0, 0.14, 0);
      geomGroup.add(gG);
      return true;
    }

    // 7. 地铁站：不锈钢候车排椅 / 检票闸机
    if (curSceneId === 'subway' && (fk2 === 24 || fk2 === 23 || fk2 === 21)) {
      var gSub = new THREE.Group(); gSub.position.set(cx, 0, cz); gSub.rotation.y = rotY;
      var stM = solidMat('sub_st', 0x707e8c, 0.34, 0.76);
      var dkM = solidMat('sub_dk', 0x262e36, 0.52, 0.55);
      var L7 = Math.min(len, 1.65), W8 = Math.min(wid, 0.62);
      if (fk2 === 21) {
        // 闸机通道体
        bx(gSub, L7, 0.96, W8 * 0.52, stM, 0, 0.48, 0);
        bx(gSub, L7 * 0.92, 0.08, W8 * 0.56, dkM, 0, 0.96, 0);
        bx(gSub, 0.12, 0.06, W8 * 0.58, solidMat('sub_led', 0x8a1e1a, 0.3, 0.2), L7 * 0.36, 0.86, 0);
      } else {
        // 候车冷金属长椅
        bx(gSub, L7, 0.06, W8, stM, 0, 0.42, 0);
        bx(gSub, L7, 0.36, 0.05, stM, 0, 0.62, -W8 * 0.46);
        for (var ux = -1; ux <= 1; ux++) bx(gSub, 0.08, 0.40, W8 * 0.78, dkM, ux * (L7 * 0.38), 0.20, 0);
      }
      geomGroup.add(gSub);
      return true;
    }
    return false;
  }

  // 通用精细 3D 立体家具/橱柜建模（彻底淘汰 6 面纯方块盒：货架/织布机/橱柜/木箱/柜台/铁皮柜/售货机/方柱/衣架）
  function addSculptedFurn(e, fk2, fw, fdpt, fh) {
    var cx = e.x / TP, cz = e.y / TP;
    var longX = fw >= fdpt;
    var rotY = longX ? 0 : Math.PI / 2;
    var L = Math.max(fw, fdpt), D = Math.min(fw, fdpt);
    var fm = furnMats(fk2);
    var g = new THREE.Group();
    g.position.set(cx, groundY(cx, cz), cz);
    g.rotation.y = rotY;
    function bx(w, h, d, mat, x, y, z) {
      var m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
      m.position.set(x, y, z); m.castShadow = true; m.receiveShadow = true; g.add(m); return m;
    }
    function cy(rt, rb, h, mat, x, y, z, seg) {
      var m = new THREE.Mesh(new THREE.CylinderGeometry(rt, rb, h, seg || 10), mat);
      m.position.set(x, y, z); m.castShadow = true; g.add(m); return m;
    }
    var steelDk = solidMat('sf_stDk', 0x262c30, 0.44, 0.72);
    var steelMd = solidMat('sf_stMd', 0x525c64, 0.38, 0.76);
    var brassM = solidMat('sf_brass', 0x9c8044, 0.34, 0.82);
    var woodDk = solidMat('sf_wdDk', 0x2e1f16, 0.76, 0.06);
    var woodMd = solidMat('sf_wdMd', 0x4c3525, 0.72, 0.05);
    var seamM = solidMat('sf_seam', 0x101012, 0.95, 0.0);

    if (fk2 === 20) {
      // 开放式多层钢木货架 + 隔板 + 陈列货箱/瓶罐
      var postW = 0.045;
      for (var px = -1; px <= 1; px += 2) for (var pz = -1; pz <= 1; pz += 2) {
        bx(postW, fh, postW, steelDk, px * (L * 0.5 - postW * 0.6), fh * 0.5, pz * (D * 0.5 - postW * 0.6));
      }
      if (L > 1.8) {
        for (var mpz = -1; mpz <= 1; mpz += 2) bx(postW, fh, postW, steelDk, 0, fh * 0.5, mpz * (D * 0.5 - postW * 0.6));
      }
      // 4 层隔板 + 前缘封边
      var tiers = [0.10, fh * 0.34, fh * 0.62, fh * 0.90];
      var itemCols = [0x6e543a, 0x3b4e58, 0x5c302c, 0x4c5442, 0x7c6a46];
      var seedS = Math.abs(Math.round(e.x * 7 + e.y * 13));
      for (var ti = 0; ti < tiers.length; ti++) {
        bx(L, 0.036, D, fm.top, 0, tiers[ti], 0);
        bx(L, 0.046, 0.018, steelMd, 0, tiers[ti] - 0.005, D * 0.5);
        bx(L, 0.046, 0.018, steelMd, 0, tiers[ti] - 0.005, -D * 0.5);
        if (ti < 3) {
          var slots = Math.max(2, Math.min(5, Math.floor(L / 0.42)));
          for (var si = 0; si < slots; si++) {
            var hs = (seedS + ti * 11 + si * 7) % 17;
            if (hs % 5 === 0) continue; // 留几格空位更自然
            var ix = -L * 0.42 + (si + 0.5) * (L * 0.84 / slots);
            var iw = 0.16 + (hs % 3) * 0.06, ih = 0.14 + (hs % 4) * 0.045, id2 = Math.min(D * 0.68, 0.18 + (hs % 2) * 0.08);
            bx(iw, ih, id2, solidMat('sf_it_' + (hs % 5), itemCols[hs % 5], 0.78, 0.12), ix, tiers[ti] + 0.02 + ih * 0.5, ((hs % 3) - 1) * 0.03);
          }
        }
      }
      // 顶帽横梁
      bx(L + 0.02, 0.05, D + 0.02, steelDk, 0, fh, 0);
      geomGroup.add(g); return true;
    }

    if (fk2 === 22 || fk2 === 25) {
      // 立体多门橱柜 / 档案柜 / 钢制更衣柜（底座踢脚 + 顶帽檐 + 凹陷双开门板 + 百叶通风孔 + 金属拉手）
      var isLocker = (fk2 === 25);
      var bodyMat = isLocker ? fm.face : (curSceneId === 'gujie' || curSceneId === 'huanggang' || curSceneId === 'hotel' ? woodDk : fm.face);
      var trimMat = isLocker ? steelDk : woodMd;
      var hdlMat = isLocker ? steelMd : brassM;
      bx(L * 0.98, 0.09, D * 0.94, trimMat, 0, 0.045, 0);                        // 底座踢脚
      bx(L * 0.96, fh - 0.16, D * 0.90, bodyMat, 0, 0.09 + (fh - 0.16) * 0.5, 0); // 柜体主箱
      bx(L + 0.05, 0.075, D + 0.06, trimMat, 0, fh - 0.035, 0);                  // 挑出顶帽檐
      var bays = Math.max(2, Math.min(4, Math.round(L / 0.48)));
      var bayW = (L * 0.92) / bays;
      for (var bi = 0; bi < bays; bi++) {
        var bx0 = -L * 0.46 + (bi + 0.5) * bayW;
        // 门板浮雕框（双面可见）
        for (var fz = -1; fz <= 1; fz += 2) {
          var zFace = fz * (D * 0.45 + 0.014);
          bx(bayW - 0.026, fh - 0.24, 0.024, fm.face, bx0, 0.09 + (fh - 0.16) * 0.5, zFace);
          // 门框立体压线（上下左右边条）
          bx(bayW - 0.026, 0.026, 0.034, trimMat, bx0, fh - 0.14, zFace);
          bx(bayW - 0.026, 0.026, 0.034, trimMat, bx0, 0.17, zFace);
          // 通风百叶缝（上部 3 条）
          for (var vi = 0; vi < 3; vi++) {
            bx(bayW * 0.56, 0.016, 0.036, seamM, bx0, fh - 0.28 - vi * 0.045, zFace);
          }
          // 金属拉手 + 锁孔片
          bx(0.022, 0.13, 0.036, hdlMat, bx0 + bayW * 0.30, fh * 0.52, zFace + fz * 0.018);
          bx(0.032, 0.032, 0.02, brassM, bx0 + bayW * 0.30, fh * 0.62, zFace + fz * 0.01);
        }
        if (bi > 0) bx(0.016, fh - 0.18, D * 0.96, seamM, -L * 0.46 + bi * bayW, 0.09 + (fh - 0.16) * 0.5, 0);
      }
      geomGroup.add(g); return true;
    }

    if (fk2 === 24) {
      // 立体柜台 / 办公桌（挑出桌面 + 抽屉组 + 金属拉手 + 桌下踢脚退进 + 桌面积灰账本）
      bx(L * 0.94, 0.10, D * 0.84, woodDk, 0, 0.05, 0);                          // 踢脚退进
      bx(L * 0.96, fh - 0.18, D * 0.90, fm.face, 0, 0.10 + (fh - 0.18) * 0.5, 0);
      bx(L + 0.09, 0.075, D + 0.10, woodMd, 0, fh - 0.035, 0);                   // 挑出厚实桌面
      var drN = Math.max(2, Math.min(4, Math.round(L / 0.55)));
      var drW = (L * 0.90) / drN;
      for (var di = 0; di < drN; di++) {
        var dx0 = -L * 0.45 + (di + 0.5) * drW;
        for (var dSide = -1; dSide <= 1; dSide += 2) {
          var zD = dSide * (D * 0.45 + 0.015);
          // 上下两层立体抽屉面 + 拉手
          bx(drW - 0.04, (fh - 0.28) * 0.44, 0.022, woodMd, dx0, fh * 0.68, zD);
          bx(0.11, 0.022, 0.032, brassM, dx0, fh * 0.68, zD + dSide * 0.016);
          bx(drW - 0.04, (fh - 0.28) * 0.44, 0.022, woodMd, dx0, fh * 0.34, zD);
          bx(0.11, 0.022, 0.032, brassM, dx0, fh * 0.34, zD + dSide * 0.016);
        }
      }
      // 桌上摆放旧账本/文件夹
      bx(0.28, 0.032, 0.20, solidMat('sf_book', 0x5c241e, 0.85, 0), -L * 0.22, fh + 0.018, 0.04);
      geomGroup.add(g); return true;
    }

    if (fk2 === 23) {
      // 加强筋工业木箱（底托木栈板 + 凹陷箱板 + 边角加固木条 + 斜撑木档）
      var slatM = woodMd;
      for (var sk = -1; sk <= 1; sk++) bx(L, 0.06, 0.08, woodDk, 0, 0.03, sk * (D * 0.40));
      bx(L * 0.90, fh - 0.12, D * 0.90, fm.face, 0, 0.06 + (fh - 0.12) * 0.5, 0);
      // 4 根垂直角柱 + 上下横木框
      for (var cx2 = -1; cx2 <= 1; cx2 += 2) for (var cz2 = -1; cz2 <= 1; cz2 += 2) {
        bx(0.065, fh - 0.06, 0.065, slatM, cx2 * (L * 0.46), 0.06 + (fh - 0.06) * 0.5, cz2 * (D * 0.46));
      }
      bx(L, 0.06, D, slatM, 0, fh - 0.03, 0);
      bx(L, 0.055, D, slatM, 0, 0.09, 0);
      // 侧面斜木撑
      for (var ds = -1; ds <= 1; ds += 2) {
        var diag = bx(Math.sqrt(L * L + (fh - 0.18) * (fh - 0.18)) * 0.78, 0.055, 0.025, slatM, 0, fh * 0.52, ds * (D * 0.47));
        diag.rotation.z = ds * Math.atan2(fh - 0.24, L - 0.18);
      }
      geomGroup.add(g); return true;
    }

    if (fk2 === 26) {
      // 老式荧光售货机（外机壳 + 凹入暗淡微亮陈列玻璃窗 + 货道罐饮 + 底部取货槽）
      bx(L, fh, D * 0.88, fm.side, 0, fh * 0.5, -D * 0.04);
      bx(L + 0.03, 0.07, D + 0.02, steelDk, 0, fh - 0.035, 0);
      bx(L + 0.03, 0.08, D + 0.02, steelDk, 0, 0.04, 0);
      var vGlass = new THREE.MeshStandardMaterial({ color: 0x8eb8c4, emissive: 0x26444e, emissiveIntensity: 0.42, roughness: 0.15, metalness: 0.25 });
      bx(L * 0.68, fh * 0.54, 0.04, vGlass, -L * 0.10, fh * 0.62, D * 0.42);
      // 取货槽凹口 + 按键区
      bx(L * 0.64, fh * 0.16, 0.06, seamM, -L * 0.10, fh * 0.20, D * 0.42);
      bx(L * 0.20, fh * 0.36, 0.05, steelMd, L * 0.34, fh * 0.56, D * 0.42);
      bx(0.05, 0.04, 0.06, new THREE.MeshBasicMaterial({ color: 0xe64a38 }), L * 0.34, fh * 0.68, D * 0.43);
      geomGroup.add(g); return true;
    }

    if (fk2 === 21) {
      // 工业纺纱/织布机（铸铁重底座 + 左右机箱 + 金属滚轴 + 顶梁龙门架 + 纱锭布卷）
      bx(L, 0.22, D, steelDk, 0, 0.11, 0);
      bx(0.22, fh * 0.72, D * 0.92, fm.side, -L * 0.42, fh * 0.42, 0);
      bx(0.22, fh * 0.72, D * 0.92, fm.side, L * 0.42, fh * 0.42, 0);
      bx(L * 0.88, 0.26, D * 0.74, fm.face, 0, 0.48, 0);
      var roll1 = cy(0.09, 0.09, L * 0.80, solidMat('sf_cloth', 0xb6ae9c, 0.92, 0), 0, 0.86, 0.10, 10);
      roll1.rotation.z = Math.PI / 2;
      var roll2 = cy(0.045, 0.045, L * 0.84, steelMd, 0, 1.12, -0.08, 8);
      roll2.rotation.z = Math.PI / 2;
      bx(L * 0.94, 0.09, 0.12, steelDk, 0, fh * 0.88, 0);
      var wheel = cy(0.22, 0.22, 0.05, steelMd, L * 0.52, 0.62, 0, 12);
      wheel.rotation.z = Math.PI / 2;
      geomGroup.add(g); return true;
    }

    if (fk2 === 27) {
      // 立体建筑承重柱（阶梯石墩底座 + 柱身 + 顶部柱帽线脚）
      var pilMat = fm.face;
      var capMat = solidMat('sf_pilcap', 0x3b3e42, 0.82, 0.08);
      var pH = Math.min(WALL_H, Math.max(fh, WALL_H));
      bx(L + 0.14, 0.18, D + 0.14, capMat, 0, 0.09, 0);
      bx(L + 0.06, 0.12, D + 0.06, capMat, 0, 0.24, 0);
      bx(L * 0.92, pH - 0.48, D * 0.92, pilMat, 0, 0.30 + (pH - 0.48) * 0.5, 0);
      bx(L + 0.08, 0.12, D + 0.08, capMat, 0, pH - 0.18, 0);
      bx(L + 0.16, 0.12, D + 0.16, capMat, 0, pH - 0.06, 0);
      geomGroup.add(g); return true;
    }

    if (fk2 === 28) {
      // 镀铬挂衣架 / 物料架（底架 + 双立杆 + 顶横杠 + 悬挂衣物布帘）
      bx(L, 0.04, D * 0.9, steelDk, 0, 0.03, 0);
      cy(0.022, 0.024, fh - 0.06, steelMd, -L * 0.46, fh * 0.5, 0, 8);
      cy(0.022, 0.024, fh - 0.06, steelMd, L * 0.46, fh * 0.5, 0, 8);
      var bar = cy(0.02, 0.02, L * 0.94, steelMd, 0, fh - 0.06, 0, 8);
      bar.rotation.z = Math.PI / 2;
      var clothCols = [0x3c4048, 0x563834, 0x384a40, 0x4e483c];
      var gCnt = Math.max(3, Math.min(7, Math.floor(L / 0.26)));
      for (var gi = 0; gi < gCnt; gi++) {
        var gx = -L * 0.38 + (gi + 0.5) * (L * 0.76 / gCnt);
        bx(0.08, 0.78 + (gi % 2) * 0.14, Math.max(0.24, D * 0.7), solidMat('sf_cl_' + (gi % 4), clothCols[gi % 4], 0.92, 0), gx, fh - 0.52, 0);
      }
      geomGroup.add(g); return true;
    }

    return false;
  }

  // 3D 嵌入式建筑窗户（实墙透光窗框 + 凸出窗台 + 中式木格/铁栏/老式窗棂 + 幽冷磨砂月光玻璃）
  function addWindow3D(e) {
    var cx = e.x / TP, cz = e.y / TP;
    var gy = groundY(cx, cz);
    var horiz = !!e.horiz;
    var winW = 1.06, winH = 0.98, sillY = 0.92;
    var depth = WS + 0.08;
    var g = new THREE.Group();
    g.position.set(cx, gy, cz);
    if (!horiz) g.rotation.y = Math.PI / 2;
    var isFolk = (e.style === 'lattice');
    var frmM = solidMat(isFolk ? 'win_wd' : 'win_st', isFolk ? 0x2f1c14 : 0x2e353a, isFolk ? 0.76 : 0.48, isFolk ? 0.06 : 0.52);
    var sillM = solidMat('win_sill', isFolk ? 0x3b2c22 : 0x52585c, 0.84, 0.08);
    var glassCol = e.isExterior
      ? (curSceneId === 'gujie' ? 0x6c2420 : (curSceneId === 'huanggang' ? 0x424a58 : 0x4e6678))
      : (curSceneId === 'hospital' ? 0x4a7068 : 0x38464c);
    var glassEmi = e.isExterior
      ? (curSceneId === 'gujie' ? 0x3a0c0a : 0x1a2a3c)
      : 0x0e181c;
    var glassM = new THREE.MeshStandardMaterial({
      color: glassCol, emissive: glassEmi, emissiveIntensity: e.isExterior ? 0.72 : 0.38,
      roughness: 0.14, metalness: 0.36
    });
    function bx(w, h, d, mat, x, y, z) {
      var m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
      m.position.set(x, y, z); g.add(m); return m;
    }
    // 窗台石/木板（向内外两侧挑出）
    bx(winW + 0.18, 0.075, depth + 0.14, sillM, 0, sillY, 0);
    // 外窗框（上梁 + 左右竖梃）
    bx(winW + 0.14, 0.08, depth + 0.06, frmM, 0, sillY + winH, 0);
    bx(0.075, winH, depth + 0.06, frmM, -winW * 0.5 - 0.02, sillY + winH * 0.5, 0);
    bx(0.075, winH, depth + 0.06, frmM, winW * 0.5 + 0.02, sillY + winH * 0.5, 0);
    // 嵌于墙面两侧的磨砂冷光玻璃 + 窗棂
    for (var side = -1; side <= 1; side += 2) {
      var gz = side * (WS * 0.5 + 0.015);
      bx(winW - 0.04, winH - 0.04, 0.022, glassM, 0, sillY + winH * 0.5, gz);
      var mz = gz + side * 0.018;
      if (e.style === 'lattice') {
        // 中式「田/回」字木格窗棂
        bx(winW - 0.04, 0.032, 0.026, frmM, 0, sillY + winH * 0.5, mz);
        bx(0.032, winH - 0.04, 0.026, frmM, 0, sillY + winH * 0.5, mz);
        bx(winW * 0.54, 0.022, 0.024, frmM, 0, sillY + winH * 0.72, mz);
        bx(winW * 0.54, 0.022, 0.024, frmM, 0, sillY + winH * 0.28, mz);
        bx(0.022, winH * 0.44, 0.024, frmM, -winW * 0.26, sillY + winH * 0.5, mz);
        bx(0.022, winH * 0.44, 0.024, frmM, winW * 0.26, sillY + winH * 0.5, mz);
      } else if (e.style === 'bar') {
        // 医院/旧厂房/老小区防盗铁栏 + 顶亮窗横杠
        bx(winW - 0.04, 0.034, 0.028, frmM, 0, sillY + winH * 0.72, mz);
        for (var bi = -2; bi <= 2; bi++) {
          bx(0.018, winH - 0.04, 0.022, frmM, bi * (winW * 0.18), sillY + winH * 0.5, mz);
        }
      } else {
        // 学校/商场老式双开玻璃窗（上亮窗 + 中竖梃）
        bx(winW - 0.04, 0.036, 0.028, frmM, 0, sillY + winH * 0.68, mz);
        bx(0.036, winH - 0.04, 0.028, frmM, 0, sillY + winH * 0.5, mz);
        bx(winW - 0.04, 0.02, 0.022, frmM, 0, sillY + winH * 0.34, mz);
      }
    }
    geomGroup.add(g);
  }

  // 3D 独立建筑外立面（支持 1~6 层真实高楼、二层古街雕花回廊、发光/漆黑楼层窗）与屋顶（青瓦硬山/歇山飞檐/锯齿厂房/女儿墙平顶）
  function addHouseRoof3D(h) {
    if (!h) return;
    var x0 = h.x0 * WS, x1 = (h.x1 + 1) * WS;
    var z0 = h.y0 * WS, z1 = (h.y1 + 1) * WS;
    var bw = x1 - x0, bd = z1 - z0;
    if (bw < 1.5 || bd < 1.5) return;
    var cx = (x0 + x1) * 0.5, cz = (z0 + z1) * 0.5;
    var baseY = groundY(cx, cz);
    var stories = Math.max(1, h.stories | 0);
    var floorH = (curSceneId === 'gujie') ? 2.55 : 2.85;
    var upperH = (stories - 1) * floorH;
    var g = new THREE.Group();
    g.position.set(cx, baseY + WALL_H, cz);

    var roofCol = curSceneId === 'gujie' ? 0x261a1c : (curSceneId === 'huanggang' || curSceneId === 'mountain' ? 0x2a2c2e : (curSceneId === 'funeral' ? 0x1e242c : 0x30363c));
    var tileM = solidMat('rf_tile_' + curSceneId, roofCol, 0.84, 0.10);
    var ridgeM = solidMat('rf_ridge_' + curSceneId, 0x1a1c20, 0.78, 0.16);
    var eaveM = solidMat('rf_eave_' + (h.eavesCol || curSceneId), h.eavesCol || (curSceneId === 'gujie' ? 0x3b1210 : 0x2b221a), 0.82, 0.08);
    var gableM = solidMat('rf_gbl_' + curSceneId, sceneTheme().wall, 0.90, 0.04);

    // 若为多层建筑（城市 4~6 层高楼 / 学校 2~3 层教学楼 / 医院 3~4 层住院楼 / 鬼街 2 层木楼）：在 1F 之上搭建真实上层外立面与成排楼层窗！
    if (stories > 1) {
      var facCol = curSceneId === 'community' ? 0x565a5e : (curSceneId === 'gujie' ? 0x46221e : (curSceneId === 'hospital' ? 0x7c9690 : (curSceneId === 'school' || curSceneId === 'qizhong' ? 0x7a7e6e : 0x5c6062)));
      var facM = solidMat('bldg_fac_' + curSceneId, facCol, 0.86, 0.06);
      var ledgeM = solidMat('bldg_ldg_' + curSceneId, curSceneId === 'gujie' ? 0x2c1210 : 0x363a3e, 0.78, 0.12);
      var winDarkM = new THREE.MeshStandardMaterial({ color: 0x182228, roughness: 0.14, metalness: 0.45 });
      var winLitA = new THREE.MeshStandardMaterial({ color: 0xdcb46c, emissive: 0x9c7228, emissiveIntensity: 0.85, roughness: 0.2, metalness: 0.1 });
      var winLitB = new THREE.MeshStandardMaterial({ color: 0x8cc8c4, emissive: 0x3a7a78, emissiveIntensity: 0.65, roughness: 0.2, metalness: 0.1 });
      var winLitR = new THREE.MeshStandardMaterial({ color: 0xd44a3a, emissive: 0x881a14, emissiveIntensity: 0.78, roughness: 0.2, metalness: 0.1 });
      var upperBox = new THREE.Mesh(new THREE.BoxGeometry(bw, upperH, bd), facM);
      upperBox.position.y = upperH * 0.5;
      g.add(upperBox);

      var seedB = Math.abs(Math.round(h.x0 * 31 + h.y0 * 17));
      for (var fl = 0; fl < stories - 1; fl++) {
        var fy = fl * floorH;
        // 层间混凝土挑檐/木雕栏杆腰线
        var ledge = new THREE.Mesh(new THREE.BoxGeometry(bw + 0.34, 0.16, bd + 0.34), ledgeM);
        ledge.position.y = fy + 0.08;
        g.add(ledge);
        // 鬼街二楼外挑红木栏杆
        if (curSceneId === 'gujie') {
          var railN = new THREE.Mesh(new THREE.BoxGeometry(bw + 0.46, 0.58, 0.06), eaveM);
          railN.position.set(0, fy + 0.42, bd * 0.5 + 0.20); g.add(railN);
          var railS = railN.clone(); railS.position.z = -bd * 0.5 - 0.20; g.add(railS);
        }
        // 南北两面成排楼层窗
        var colsX = Math.max(2, Math.floor(bw / 2.6));
        for (var cx2 = 0; cx2 < colsX; cx2++) {
          var wx2 = -bw * 0.44 + (cx2 + 0.5) * (bw * 0.88 / colsX);
          var hh1 = (seedB + fl * 13 + cx2 * 7) % 19;
          var wMat = (hh1 === 0) ? (curSceneId === 'gujie' ? winLitR : winLitA) : ((hh1 === 7) ? winLitB : winDarkM);
          var wMeshS = new THREE.Mesh(new THREE.BoxGeometry(1.18, 1.32, 0.08), wMat);
          wMeshS.position.set(wx2, fy + floorH * 0.54, bd * 0.5 + 0.02); g.add(wMeshS);
          var wMeshN = wMeshS.clone(); wMeshN.position.z = -bd * 0.5 - 0.02; g.add(wMeshN);
        }
        // 东西两面成排楼层窗
        var colsZ = Math.max(2, Math.floor(bd / 2.6));
        for (var cz2 = 0; cz2 < colsZ; cz2++) {
          var wz2 = -bd * 0.44 + (cz2 + 0.5) * (bd * 0.88 / colsZ);
          var hh2 = (seedB + fl * 11 + cz2 * 5 + 3) % 19;
          var wMat2 = (hh2 === 2) ? (curSceneId === 'gujie' ? winLitR : winLitA) : ((hh2 === 9) ? winLitB : winDarkM);
          var wMeshE = new THREE.Mesh(new THREE.BoxGeometry(0.08, 1.32, 1.18), wMat2);
          wMeshE.position.set(bw * 0.5 + 0.02, fy + floorH * 0.54, wz2); g.add(wMeshE);
          var wMeshW = wMeshE.clone(); wMeshW.position.x = -bw * 0.5 - 0.02; g.add(wMeshW);
        }
      }
    }

    var roofGrp = new THREE.Group();
    roofGrp.position.y = upperH;
    g.add(roofGrp);

    if (h.roofStyle === 'flat_parapet') {
      // 九十年代板楼/医院/城市高楼：挑檐压顶 + 四周女儿墙 + 顶层水箱/电梯机房剪影
      var pH = 0.68, pT = 0.24, ov = 0.22;
      var slab = new THREE.Mesh(new THREE.BoxGeometry(bw + ov * 2, 0.16, bd + ov * 2), ridgeM);
      slab.position.y = 0.08; roofGrp.add(slab);
      var nW = new THREE.Mesh(new THREE.BoxGeometry(bw + 0.06, pH, pT), gableM); nW.position.set(0, 0.16 + pH * 0.5, -bd * 0.5 + pT * 0.5); roofGrp.add(nW);
      var sW = nW.clone(); sW.position.z = bd * 0.5 - pT * 0.5; roofGrp.add(sW);
      var wW = new THREE.Mesh(new THREE.BoxGeometry(pT, pH, bd + 0.06), gableM); wW.position.set(-bw * 0.5 + pT * 0.5, 0.16 + pH * 0.5, 0); roofGrp.add(wW);
      var eW = wW.clone(); eW.position.x = bw * 0.5 - pT * 0.5; roofGrp.add(eW);
      var capN = new THREE.Mesh(new THREE.BoxGeometry(bw + 0.18, 0.09, pT + 0.12), ridgeM); capN.position.set(0, 0.16 + pH + 0.04, -bd * 0.5 + pT * 0.5); roofGrp.add(capN);
      var capS = capN.clone(); capS.position.z = bd * 0.5 - pT * 0.5; roofGrp.add(capS);
      if (bw > 8 && bd > 6) {
        var tank = new THREE.Mesh(new THREE.BoxGeometry(2.8, 1.85, 2.2), ridgeM);
        tank.position.set(-bw * 0.18, 1.05, -bd * 0.15); roofGrp.add(tank);
      }
      geomGroup.add(g); return;
    }

    if (h.roofStyle === 'sawtooth') {
      var spans = Math.max(2, Math.min(5, Math.round(bd / 6.0)));
      var spanD = bd / spans, sH = 1.45;
      var skyM = new THREE.MeshStandardMaterial({ color: 0x4c626e, emissive: 0x162228, roughness: 0.2, metalness: 0.3 });
      for (var si = 0; si < spans; si++) {
        var sz = -bd * 0.5 + (si + 0.5) * spanD;
        var slopeL = Math.sqrt(spanD * spanD + sH * sH);
        var slp = new THREE.Mesh(new THREE.BoxGeometry(bw + 0.5, 0.14, slopeL), tileM);
        slp.position.set(0, sH * 0.5, sz);
        slp.rotation.x = Math.atan2(sH, spanD);
        roofGrp.add(slp);
        var glass = new THREE.Mesh(new THREE.BoxGeometry(bw + 0.2, sH, 0.12), skyM);
        glass.position.set(0, sH * 0.5, sz - spanD * 0.5);
        roofGrp.add(glass);
      }
      geomGroup.add(g); return;
    }

    // 中式硬山青瓦顶（gable_tile）与歇山飞檐瓦顶（hip_tile）
    var alongX = (h.ridgeAxis === 'x') || (h.ridgeAxis !== 'z' && bw >= bd);
    if (!alongX) { roofGrp.rotation.y = Math.PI / 2; var tmp = bw; bw = bd; bd = tmp; }
    var ovX = 0.55, ovZ = 0.62;
    var roofH = Math.max(1.35, Math.min(3.4, bd * 0.24));
    var halfSpan = bd * 0.5 + ovZ;
    var slopeLen = Math.sqrt(halfSpan * halfSpan + roofH * roofH);
    var pitch = Math.atan2(roofH, halfSpan);
    var fascia = new THREE.Mesh(new THREE.BoxGeometry(bw + ovX * 1.6, 0.16, bd + ovZ * 1.4), eaveM);
    fascia.position.y = -0.06; roofGrp.add(fascia);
    var slopeF = new THREE.Mesh(new THREE.BoxGeometry(bw + ovX * 2, 0.15, slopeLen), tileM);
    slopeF.position.set(0, roofH * 0.5 - 0.04, halfSpan * 0.5);
    slopeF.rotation.x = pitch;
    roofGrp.add(slopeF);
    var slopeB = new THREE.Mesh(new THREE.BoxGeometry(bw + ovX * 2, 0.15, slopeLen), tileM);
    slopeB.position.set(0, roofH * 0.5 - 0.04, -halfSpan * 0.5);
    slopeB.rotation.x = -pitch;
    roofGrp.add(slopeB);
    var ridge = new THREE.Mesh(new THREE.BoxGeometry(bw + ovX * 2.1, 0.24, 0.26), ridgeM);
    ridge.position.y = roofH + 0.06; roofGrp.add(ridge);
    if (h.roofStyle === 'hip_tile') {
      for (var fin = -1; fin <= 1; fin += 2) {
        var horn = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.42, 0.28), ridgeM);
        horn.position.set(fin * (bw * 0.5 + ovX * 0.95), roofH + 0.20, 0);
        horn.rotation.z = -fin * 0.28;
        roofGrp.add(horn);
      }
    }
    var gblH = roofH * 0.72;
    for (var gx = -1; gx <= 1; gx += 2) {
      var gWall = new THREE.Mesh(new THREE.BoxGeometry(0.24, gblH, bd * 0.62), gableM);
      gWall.position.set(gx * (bw * 0.5 - 0.12), gblH * 0.5, 0);
      roofGrp.add(gWall);
    }
    var raftStep = 1.6;
    for (var rx = -bw * 0.48; rx <= bw * 0.48; rx += raftStep) {
      var rft = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.11, bd + ovZ * 1.9), eaveM);
      rft.position.set(rx, -0.02, 0);
      roofGrp.add(rft);
    }
    geomGroup.add(g);
  }

  // 3D 远景大世界（彻底消灭「四面高墙封闭方盒」：远山群峰 / 苍茫外围松林 / 城市夜空摩天楼群 / 延伸雾中长街）
  function addHorizonWorld3D(W, H) {
    var midX = W * WS * 0.5, midZ = H * WS * 0.5;
    var spanX = W * WS, spanZ = H * WS;
    var g = new THREE.Group();
    // 1) 超大延展地表裙边（避免看透外边界露出虚空）
    var skirtCol = curSceneId === 'community' ? 0x1e2226 : (curSceneId === 'gujie' ? 0x201818 : (curSceneId === 'mountain' || curSceneId === 'huanggang' ? 0x1d241a : 0x202422));
    var skirt = new THREE.Mesh(new THREE.PlaneGeometry(spanX + 260, spanZ + 260), new THREE.MeshStandardMaterial({ color: skirtCol, roughness: 0.96, metalness: 0 }));
    skirt.rotation.x = -Math.PI / 2;
    skirt.position.set(midX, -0.18, midZ);
    g.add(skirt);

    // 2) 山区 / 村庄 / 殡仪馆：360° 连绵起伏暗黑远山群峰 + 外围密林剪影
    if (curSceneId === 'mountain' || curSceneId === 'huanggang' || curSceneId === 'funeral') {
      var mtnM = new THREE.MeshStandardMaterial({ color: curSceneId === 'mountain' ? 0x16201a : 0x1c1e1a, roughness: 0.96, metalness: 0 });
      var mtnM2 = new THREE.MeshStandardMaterial({ color: curSceneId === 'mountain' ? 0x101814 : 0x141614, roughness: 0.98, metalness: 0 });
      for (var pi = 0; pi < 32; pi++) {
        var ang = (pi / 32) * Math.PI * 2;
        var rx = spanX * 0.5 + (curSceneId === 'mountain' ? 16 : 26) + (pi % 3) * 12;
        var rz = spanZ * 0.5 + (curSceneId === 'mountain' ? 14 : 24) + ((pi + 1) % 3) * 11;
        var mh = (curSceneId === 'mountain' ? 28 : 18) + (pi * 7 % 22);
        var mr = 16 + (pi * 5 % 12);
        var peak = new THREE.Mesh(new THREE.ConeGeometry(mr, mh, 6), (pi % 2 === 0) ? mtnM : mtnM2);
        peak.position.set(midX + Math.cos(ang) * rx, mh * 0.44 - 1.0, midZ + Math.sin(ang) * rz);
        peak.rotation.y = pi * 0.7;
        g.add(peak);
      }
      // 外围一圈苍松密林
      var pineM = solidMat('hor_pine', 0x162416, 0.95, 0);
      var trkM = solidMat('hor_trk', 0x221a14, 0.95, 0);
      for (var ti = 0; ti < 56; ti++) {
        var ang2 = (ti / 56) * Math.PI * 2;
        var tx = midX + Math.cos(ang2) * (spanX * 0.5 + 2 + (ti % 4) * 3.5);
        var tz = midZ + Math.sin(ang2) * (spanZ * 0.5 + 2 + ((ti + 2) % 4) * 3.5);
        var th = 6.2 + (ti % 4) * 2.0;
        var tTrk = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.28, th * 0.45, 6), trkM);
        tTrk.position.set(tx, th * 0.22, tz); g.add(tTrk);
        var tCan = new THREE.Mesh(new THREE.ConeGeometry(1.9 + (ti % 3) * 0.45, th * 0.82, 7), pineM);
        tCan.position.set(tx, th * 0.65, tz); g.add(tCan);
      }
    }

    // 3) 城市街区 / 大昌中学 / 纺织厂：夜雾远景城市高楼天际线 + 稀疏亮灯窗口 + 延伸马路
    if (curSceneId === 'community' || curSceneId === 'school' || curSceneId === 'mill') {
      var skyM = solidMat('hor_sky', 0x1a1e24, 0.9, 0.1);
      var winGlow = new THREE.MeshBasicMaterial({ color: 0xc8a45c });
      var winGlow2 = new THREE.MeshBasicMaterial({ color: 0x6ea8a4 });
      for (var bi = 0; bi < 26; bi++) {
        var ba = (bi / 26) * Math.PI * 2 + 0.12;
        var bx = midX + Math.cos(ba) * (spanX * 0.5 + 22 + (bi % 4) * 12);
        var bz = midZ + Math.sin(ba) * (spanZ * 0.5 + 20 + ((bi + 1) % 3) * 12);
        var bw2 = 8 + (bi * 3 % 9), bd2 = 8 + (bi * 5 % 7), bh2 = 18 + (bi * 11 % 28);
        var tower = new THREE.Mesh(new THREE.BoxGeometry(bw2, bh2, bd2), skyM);
        tower.position.set(bx, bh2 * 0.5 - 0.2, bz);
        g.add(tower);
        // 远景高楼点缀几扇微亮窗口
        for (var wi = 0; wi < 4; wi++) {
          var wBox = new THREE.Mesh(new THREE.BoxGeometry(1.0, 1.1, bd2 + 0.15), (wi % 2 === 0) ? winGlow : winGlow2);
          wBox.position.set(bx + ((wi - 1.5) * 1.8), 5 + wi * (bh2 * 0.20), bz);
          g.add(wBox);
        }
      }
    }

    // 4) 鬼街：街口外继续向浓雾深处延伸的古老青瓦屋脊与血红灯笼剪影
    if (curSceneId === 'gujie') {
      var silM = solidMat('hor_gj', 0x1c1214, 0.92, 0.05);
      var redDot = new THREE.MeshBasicMaterial({ color: 0xd83228 });
      for (var gi = 0; gi < 18; gi++) {
        var side = (gi % 2 === 0) ? -1 : 1;
        var distOut = 10 + Math.floor(gi / 2) * 11;
        // 南北与东西街口外各延展古铺剪影
        var hx = (gi < 10) ? (midX + side * 12) : (midX + (gi < 14 ? -(spanX * 0.5 + distOut * 0.7) : (spanX * 0.5 + distOut * 0.7)));
        var hz = (gi < 10) ? (gi < 6 ? -(distOut) : (spanZ + distOut)) : (midZ + side * 12);
        var sh = new THREE.Mesh(new THREE.BoxGeometry(9, 7.5, 9), silM);
        sh.position.set(hx, 3.6, hz); g.add(sh);
        var lant = new THREE.Mesh(new THREE.SphereGeometry(0.28, 6, 6), redDot);
        lant.position.set(hx - side * 4.7, 3.1, hz); g.add(lant);
      }
    }
    geomGroup.add(g);
  }

  // 地面可交互物件 3D 建模（纸质笔记 / 回收目标物 / 灵异遗物 / 拼图残影）
  function buildProp3D(kind) {
    var g = new THREE.Group();
    if (kind === 'note') {
      // 泛黄现场笔记文件 + 红色回形针 + 微弱反光环
      var paper = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.012, 0.36), solidMat('prop_note', 0xd6c89c, 0.88, 0));
      paper.position.set(0, 0.022, 0); paper.rotation.y = 0.24; g.add(paper);
      var paper2 = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.010, 0.34), solidMat('prop_note2', 0xc4b588, 0.9, 0));
      paper2.position.set(0.02, 0.012, -0.01); paper2.rotation.y = -0.14; g.add(paper2);
      var inkM = solidMat('prop_ink', 0x2b241d, 0.9, 0);
      for (var li = 0; li < 4; li++) {
        var ln = new THREE.Mesh(new THREE.BoxGeometry(0.18 - (li % 2) * 0.04, 0.004, 0.014), inkM);
        ln.position.set(0, 0.030, -0.09 + li * 0.06); ln.rotation.y = 0.24; g.add(ln);
      }
      var clip = new THREE.Mesh(new THREE.BoxGeometry(0.035, 0.008, 0.07), solidMat('prop_clip', 0x9e2420, 0.4, 0.5));
      clip.position.set(-0.08, 0.031, -0.12); clip.rotation.y = 0.24; g.add(clip);
      var halo = new THREE.Mesh(new THREE.RingGeometry(0.19, 0.24, 20), new THREE.MeshBasicMaterial({ color: 0xe6cf8a, transparent: true, opacity: 0.48, side: THREE.DoubleSide, depthWrite: false }));
      halo.rotation.x = -Math.PI / 2; halo.position.y = 0.016; g.add(halo);
      g._halo = halo;
      return g;
    }
    if (kind === 'recover') {
      // 灵异回收目标：密封铜罐 + 猩红符纸封条 + 脉动警示光环
      var jar = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.16, 0.36, 12), solidMat('prop_rec', 0x5c4a2e, 0.42, 0.68));
      jar.position.y = 0.20; g.add(jar);
      var lid = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.14, 0.07, 12), solidMat('prop_reclid', 0x7c6236, 0.38, 0.72));
      lid.position.y = 0.41; g.add(lid);
      var seal = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.30, 0.30), new THREE.MeshBasicMaterial({ color: 0xd4a442 }));
      seal.position.y = 0.26; g.add(seal);
      var sealR = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.22, 0.31), new THREE.MeshBasicMaterial({ color: 0x9e1818 }));
      sealR.position.y = 0.26; g.add(sealR);
      var rHalo = new THREE.Mesh(new THREE.RingGeometry(0.24, 0.32, 24), new THREE.MeshBasicMaterial({ color: 0xffb858, transparent: true, opacity: 0.62, side: THREE.DoubleSide, depthWrite: false }));
      rHalo.rotation.x = -Math.PI / 2; rHalo.position.y = 0.018; g.add(rHalo);
      g._spin = jar; g._halo = rHalo; g._bob = 1;
      return g;
    }
    if (kind === 'relic') {
      // 灵异遗物箱：黑木鎏金匣 + 微微悬浮
      var box = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.16, 0.22), solidMat('prop_rel', 0x3b261c, 0.55, 0.25));
      box.position.y = 0.14; g.add(box);
      var trim = new THREE.Mesh(new THREE.BoxGeometry(0.275, 0.03, 0.235), solidMat('prop_relg', 0xc89e44, 0.32, 0.82));
      trim.position.y = 0.18; g.add(trim);
      var clasp = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.06, 0.02), solidMat('prop_relg', 0xc89e44, 0.32, 0.82));
      clasp.position.set(0, 0.16, 0.12); g.add(clasp);
      var gHalo = new THREE.Mesh(new THREE.RingGeometry(0.18, 0.24, 20), new THREE.MeshBasicMaterial({ color: 0xd4b66a, transparent: true, opacity: 0.5, side: THREE.DoubleSide, depthWrite: false }));
      gHalo.rotation.x = -Math.PI / 2; gHalo.position.y = 0.016; g.add(gHalo);
      g._halo = gHalo; g._bob = 1;
      return g;
    }
    if (kind === 'ghostling') {
      // 可融合拼图 / 游荡残灵：翻涌黑影核心 + 猩红竖瞳
      var core = new THREE.Mesh(new THREE.IcosahedronGeometry(0.18, 1), new THREE.MeshStandardMaterial({ color: 0x0a080c, emissive: 0x3a0608, roughness: 0.9 }));
      core.position.y = 0.42; g.add(core);
      var eye = new THREE.Mesh(new THREE.SphereGeometry(0.045, 8, 8), new THREE.MeshBasicMaterial({ color: 0xff3b30 }));
      eye.position.set(0, 0.42, 0.16); g.add(eye);
      var ring = new THREE.Mesh(new THREE.TorusGeometry(0.28, 0.018, 6, 20), new THREE.MeshBasicMaterial({ color: 0xb81d24, transparent: true, opacity: 0.72 }));
      ring.position.y = 0.42; ring.rotation.x = Math.PI / 2.6; g.add(ring);
      g._spin = ring; g._bob = 1;
      return g;
    }
    if (kind === 'breaker') {
      // 配电闸箱：工业铁箱 + 红黄警示条 + 发光状态指示灯 + 拉闸手柄
      var cab = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.72, 0.24), solidMat('prop_brk', 0x3b444a, 0.55, 0.55));
      cab.position.y = 0.88; g.add(cab);
      var post = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.56, 0.14), solidMat('prop_brkp', 0x262c30, 0.7, 0.4));
      post.position.y = 0.28; g.add(post);
      var warn = new THREE.Mesh(new THREE.BoxGeometry(0.30, 0.08, 0.25), new THREE.MeshBasicMaterial({ color: 0xd8a828 }));
      warn.position.set(0, 1.08, 0); g.add(warn);
      var led = new THREE.Mesh(new THREE.SphereGeometry(0.036, 8, 8), new THREE.MeshBasicMaterial({ color: 0x4cff88 }));
      led.position.set(0.11, 0.92, 0.13); g.add(led);
      var lever = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.18, 0.08), solidMat('prop_brkl', 0xa82824, 0.4, 0.4));
      lever.position.set(-0.08, 0.82, 0.14); g.add(lever);
      var bHalo = new THREE.Mesh(new THREE.RingGeometry(0.24, 0.30, 20), new THREE.MeshBasicMaterial({ color: 0x62e89a, transparent: true, opacity: 0.42, side: THREE.DoubleSide, depthWrite: false }));
      bHalo.rotation.x = -Math.PI / 2; bHalo.position.y = 0.016; g.add(bHalo);
      g._halo = bHalo;
      return g;
    }
    if (kind === 'hideout') {
      // 躲藏衣柜 / 储物铁柜：深木/铁质高柜 + 百叶通风缝 + 双金属拉手
      var body = new THREE.Mesh(new THREE.BoxGeometry(0.76, 1.78, 0.54), solidMat('prop_hide', 0x332822, 0.78, 0.12));
      body.position.y = 0.89; g.add(body);
      var seam = new THREE.Mesh(new THREE.BoxGeometry(0.018, 1.66, 0.552), solidMat('prop_hides', 0x120f0d, 0.95, 0));
      seam.position.y = 0.89; g.add(seam);
      for (var si = 0; si < 4; si++) {
        var sl = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.025, 0.555), solidMat('prop_hides', 0x120f0d, 0.95, 0));
        sl.position.set(-0.18, 1.44 - si * 0.06, 0); g.add(sl);
        var sr = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.025, 0.555), solidMat('prop_hides', 0x120f0d, 0.95, 0));
        sr.position.set(0.18, 1.44 - si * 0.06, 0); g.add(sr);
      }
      var hMat = solidMat('prop_hideh', 0x988864, 0.35, 0.75);
      var hL = new THREE.Mesh(new THREE.BoxGeometry(0.026, 0.16, 0.04), hMat); hL.position.set(-0.06, 0.92, 0.28); g.add(hL);
      var hR = new THREE.Mesh(new THREE.BoxGeometry(0.026, 0.16, 0.04), hMat); hR.position.set(0.06, 0.92, 0.28); g.add(hR);
      return g;
    }
    if (kind === 'mirror_prop') {
      // 古旧立式落地镜：胡桃木底座 + 铜锈雕花边框 + 冷银反光镜面（按 E 可砸碎打断镜鬼/鬼画或声东击西）
      var mBase = new THREE.Mesh(new THREE.BoxGeometry(0.66, 0.10, 0.34), solidMat('prop_mirb', 0x35251a, 0.8, 0.1));
      mBase.position.y = 0.05; g.add(mBase);
      var mFrm = solidMat('prop_mirf', 0x5c462c, 0.42, 0.65);
      var postL = new THREE.Mesh(new THREE.BoxGeometry(0.06, 1.56, 0.08), mFrm); postL.position.set(-0.30, 0.86, 0); g.add(postL);
      var postR = new THREE.Mesh(new THREE.BoxGeometry(0.06, 1.56, 0.08), mFrm); postR.position.set(0.30, 0.86, 0); g.add(postR);
      var barT = new THREE.Mesh(new THREE.BoxGeometry(0.66, 0.08, 0.09), mFrm); barT.position.set(0, 1.62, 0); g.add(barT);
      var barB = new THREE.Mesh(new THREE.BoxGeometry(0.66, 0.07, 0.09), mFrm); barB.position.set(0, 0.16, 0); g.add(barB);
      var mGlass = new THREE.Mesh(new THREE.BoxGeometry(0.54, 1.38, 0.03), new THREE.MeshStandardMaterial({ color: 0x9cb8c4, roughness: 0.12, metalness: 0.88, emissive: 0x1c2c34, emissiveIntensity: 0.35 }));
      mGlass.position.set(0, 0.89, 0); g.add(mGlass);
      var mHalo = new THREE.Mesh(new THREE.RingGeometry(0.34, 0.42, 20), new THREE.MeshBasicMaterial({ color: 0x98d8ec, transparent: true, opacity: 0.38, side: THREE.DoubleSide, depthWrite: false }));
      mHalo.rotation.x = -Math.PI / 2; mHalo.position.y = 0.016; g.add(mHalo);
      g._halo = mHalo;
      return g;
    }
    return null;
  }

  // 家具材质编号与 fp.js 的 M_* 一致（20..28）；门 = 30
  var FURN_IDS = { shelf: 20, machine: 21, cabinet: 22, crate: 23, counter: 24, locker: 25, vending: 26, pillar: 27, rack: 28 };
  var FURN_H = { 20: 1.72, 21: 1.6, 22: 1.72, 23: 0.94, 24: 1.1, 25: 1.72, 26: 1.6, 27: 2.25, 28: 1.6 };
  function isFurn(k) { return FURN_IDS[k] || 0; }

  var SKH = 0.15;   // 踢脚线高度

  function floorProps(th) {
    switch (th) {
      case 'loom': case 'office': case 'electronics': case 'fitting': return { r: 0.62, m: 0.0 };
      case 'power': return { r: 0.42, m: 0.42 };
      case 'hall': case 'jewel': case 'shelf': return { r: 0.38, m: 0.0 };
      default: return mill ? { r: 0.5, m: 0.0 } : { r: 0.4, m: 0.0 };
    }
  }

  // 场景专属 3D 建筑地标（枯树 / 古井 / 朱红牌坊 / 旗杆 / 篮球架 / 黑板 / 街灯 / 手术无影灯 / 商场二层挑高 / 地铁幽灵列车 / 城市轿车红绿灯公交亭 / 荒山巨石孤坟草垛 / 鬼街灯笼串）
  function addLandmark3D(lm) {
    if (!lm || !lm.kind) return;
    var cx = lm.x / TP, cz = lm.y / TP;
    var gy = groundY(cx, cz);
    var g = new THREE.Group();
    g.position.set(cx, gy, cz);
    if (lm.rot) g.rotation.y = lm.rot;
    function bx(w, h, d, mat, x, y, z) { var m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat); m.position.set(x, y, z); g.add(m); return m; }
    function cy(rt, rb, h, mat, x, y, z, seg) { var m = new THREE.Mesh(new THREE.CylinderGeometry(rt, rb, h, seg || 10), mat); m.position.set(x, y, z); g.add(m); return m; }

    if (lm.kind === 'car') {
      var bodyM = solidMat('lm_car_' + (lm.col || 0), lm.col || 0x3a4854, 0.36, 0.65);
      var glassM = solidMat('lm_cgl', 0x162028, 0.12, 0.72);
      var tireM = solidMat('lm_tire', 0x141516, 0.92, 0.05);
      var headM = new THREE.MeshBasicMaterial({ color: 0xeedca8 });
      var tailM = new THREE.MeshBasicMaterial({ color: 0xc82420 });
      bx(3.8, 0.62, 1.68, bodyM, 0, 0.56, 0);
      bx(2.05, 0.56, 1.48, bodyM, -0.15, 1.12, 0);
      bx(2.10, 0.44, 1.50, glassM, -0.15, 1.12, 0);
      for (var wx3 = -1; wx3 <= 1; wx3 += 2) for (var wz3 = -1; wz3 <= 1; wz3 += 2) {
        var wh = cy(0.32, 0.32, 0.22, tireM, wx3 * 1.18, 0.32, wz3 * 0.80, 12);
        wh.rotation.x = Math.PI / 2;
      }
      for (var lz3 = -1; lz3 <= 1; lz3 += 2) {
        bx(0.08, 0.16, 0.30, headM, 1.90, 0.60, lz3 * 0.54);
        bx(0.08, 0.15, 0.32, tailM, -1.90, 0.62, lz3 * 0.54);
      }
      geomGroup.add(g); return;
    }
    if (lm.kind === 'trafficlight') {
      var poleM = solidMat('lm_tfp', 0x2e3438, 0.5, 0.72);
      var boxM = solidMat('lm_tfb', 0x181a1c, 0.6, 0.45);
      cy(0.07, 0.10, 4.6, poleM, 0, 2.3, 0, 8);
      bx(2.2, 0.11, 0.11, poleM, 1.05, 4.42, 0);
      bx(0.36, 0.95, 0.28, boxM, 1.95, 4.08, 0);
      var rL = new THREE.Mesh(new THREE.SphereGeometry(0.11, 8, 8), new THREE.MeshBasicMaterial({ color: 0xff2820 }));
      rL.position.set(1.95, 4.35, 0.15); g.add(rL);
      var rL2 = rL.clone(); rL2.position.z = -0.15; g.add(rL2);
      geomGroup.add(g); return;
    }
    if (lm.kind === 'busstop') {
      var stM = solidMat('lm_bsst', 0x323b42, 0.45, 0.7);
      var adM = new THREE.MeshStandardMaterial({ color: 0x8ea8b0, emissive: 0x243a40, emissiveIntensity: 0.55, roughness: 0.25 });
      bx(3.6, 0.12, 1.35, stM, 0, 2.55, 0);
      cy(0.055, 0.055, 2.55, stM, -1.65, 1.28, -0.52, 8);
      cy(0.055, 0.055, 2.55, stM, 1.65, 1.28, -0.52, 8);
      bx(3.2, 1.65, 0.08, adM, 0, 1.48, -0.52);
      bx(2.4, 0.08, 0.42, stM, 0, 0.48, -0.16);
      geomGroup.add(g); return;
    }
    if (lm.kind === 'boulder') {
      var rkM = solidMat('lm_rock', 0x3b403c, 0.94, 0.04);
      var rkM2 = solidMat('lm_rock2', 0x2d322e, 0.96, 0.02);
      var scB = lm.scale || 1;
      var r1 = new THREE.Mesh(new THREE.DodecahedronGeometry(0.95 * scB, 0), rkM);
      r1.scale.set(1.25, 0.82, 1.05); r1.position.set(0, 0.55 * scB, 0); g.add(r1);
      var r2 = new THREE.Mesh(new THREE.DodecahedronGeometry(0.62 * scB, 0), rkM2);
      r2.position.set(0.75 * scB, 0.36 * scB, 0.35 * scB); g.add(r2);
      geomGroup.add(g); return;
    }
    if (lm.kind === 'grave') {
      var soilM = solidMat('lm_soil', 0x2e2820, 0.96, 0);
      var stnM = solidMat('lm_tomb', 0x525654, 0.88, 0.05);
      var mnd = new THREE.Mesh(new THREE.SphereGeometry(0.92, 10, 7), soilM);
      mnd.scale.set(1.0, 0.58, 1.35); mnd.position.set(0, 0.22, -0.35); g.add(mnd);
      bx(0.56, 1.08, 0.14, stnM, 0, 0.54, 0.52);
      bx(0.66, 0.16, 0.24, stnM, 0, 0.08, 0.52);
      var inc = cy(0.01, 0.01, 0.22, solidMat('lm_inc', 0x6a5034, 0.9, 0), 0, 0.22, 0.72, 6);
      inc.rotation.x = 0.15;
      geomGroup.add(g); return;
    }
    if (lm.kind === 'haystack') {
      var hayM = solidMat('lm_hay', 0x766238, 0.96, 0);
      var logM = solidMat('lm_log', 0x3b281a, 0.92, 0);
      cy(0.42, 1.05, 1.55, hayM, 0, 0.78, 0, 10);
      var topH = new THREE.Mesh(new THREE.ConeGeometry(0.65, 0.65, 10), hayM);
      topH.position.y = 1.82; g.add(topH);
      for (var li4 = 0; li4 < 3; li4++) {
        var lg4 = cy(0.11, 0.12, 1.15, logM, 1.15, 0.12 + (li4 === 2 ? 0.16 : 0), (li4 - 1) * 0.22, 7);
        lg4.rotation.z = Math.PI / 2;
      }
      geomGroup.add(g); return;
    }
    if (lm.kind === 'lantern_wire') {
      var spL = (lm.span || 12) * WS;
      var wireM = solidMat('lm_lwire', 0x141010, 0.9, 0.2);
      var lBodyM = new THREE.MeshBasicMaterial({ color: 0xe03228 });
      var lCapM = solidMat('lm_lcap', 0x26120e, 0.7, 0.1);
      bx(spL, 0.025, 0.025, wireM, 0, 4.15, 0);
      for (var lwi = -2; lwi <= 2; lwi++) {
        var lx = lwi * (spL * 0.18);
        var sag = 0.35 * (1 - (lwi * lwi) / 5);
        cy(0.01, 0.01, 0.45, wireM, lx, 3.92 - sag, 0, 6);
        var lb = new THREE.Mesh(new THREE.SphereGeometry(0.22, 10, 8), lBodyM);
        lb.scale.set(1, 1.18, 1); lb.position.set(lx, 3.55 - sag, 0); g.add(lb);
        cy(0.12, 0.14, 0.05, lCapM, lx, 3.78 - sag, 0, 8);
      }
      geomGroup.add(g); return;
    }
    if (lm.kind === 'train') {
      var trLen = (lm.len || 24) * WS;
      var trM = solidMat('lm_trn', 0x4c5862, 0.36, 0.78);
      var trStripe = solidMat('lm_trst', 0x7c1c1e, 0.5, 0.25);
      var trWin = new THREE.MeshStandardMaterial({ color: 0x7eb6c4, emissive: 0x28545e, emissiveIntensity: 0.75, roughness: 0.15, metalness: 0.35 });
      var trHead = new THREE.MeshBasicMaterial({ color: 0xffe8b0 });
      bx(trLen, 2.32, 2.35, trM, 0, 1.32, 0);
      bx(trLen + 0.04, 0.26, 2.39, trStripe, 0, 1.18, 0);
      bx(trLen * 0.96, 0.24, 2.05, solidMat('lm_trf', 0x282e34, 0.7, 0.5), 0, 2.52, 0);
      // 车窗与车门
      var wCnt = Math.floor(trLen / 2.2);
      for (var twi = 0; twi < wCnt; twi++) {
        var twx = -trLen * 0.46 + (twi + 0.5) * (trLen * 0.92 / wCnt);
        bx(1.35, 0.82, 2.40, trWin, twx, 1.72, 0);
      }
      // 车头双大灯
      bx(0.10, 0.24, 0.34, trHead, trLen * 0.5 + 0.03, 0.92, -0.68);
      bx(0.10, 0.24, 0.34, trHead, trLen * 0.5 + 0.03, 0.92, 0.68);
      geomGroup.add(g); return;
    }
    if (lm.kind === 'mallAtrium2F') {
      // 商场中央挑高二层回廊（高出地面 2.6~5.4m，彻底告别单层矮顶压抑感）
      var aw = ((lm.x1 - lm.x0) || 32) * WS, ad = ((lm.y1 - lm.y0) || 18) * WS;
      var slabM = solidMat('lm_m2s', 0x7a7e78, 0.65, 0.12);
      var railG = new THREE.MeshStandardMaterial({ color: 0x86a8aa, roughness: 0.14, metalness: 0.45, transparent: true, opacity: 0.52 });
      var brsM = solidMat('lm_m2b', 0x9c8244, 0.34, 0.82);
      var h2 = WALL_H + 0.25, band = 2.4;
      // 四周二层挑台悬挑边与玻璃护栏
      bx(aw, 0.26, band, slabM, 0, h2, -ad * 0.5 + band * 0.5);
      bx(aw, 0.26, band, slabM, 0, h2, ad * 0.5 - band * 0.5);
      bx(band, 0.26, ad - band * 2, slabM, -aw * 0.5 + band * 0.5, h2, 0);
      bx(band, 0.26, ad - band * 2, slabM, aw * 0.5 - band * 0.5, h2, 0);
      bx(aw - band * 2, 0.88, 0.06, railG, 0, h2 + 0.56, -ad * 0.5 + band);
      bx(aw - band * 2, 0.88, 0.06, railG, 0, h2 + 0.56, ad * 0.5 - band);
      bx(aw - band * 2, 0.06, 0.10, brsM, 0, h2 + 1.02, -ad * 0.5 + band);
      bx(aw - band * 2, 0.06, 0.10, brsM, 0, h2 + 1.02, ad * 0.5 - band);
      geomGroup.add(g); return;
    }

    if (lm.kind === 'tree') {
      var bark = solidMat('lm_bark', 0x2a1f18, 0.94, 0);
      var foliage = solidMat('lm_fol', curSceneId === 'huanggang' ? 0x1a2016 : 0x1e2c1c, 0.95, 0);
      cy(0.14, 0.24, 2.8, bark, 0, 1.4, 0, 8);
      var b1 = cy(0.05, 0.11, 1.4, bark, 0.35, 2.6, 0.15, 7); b1.rotation.z = -0.58; b1.rotation.x = 0.2;
      var b2 = cy(0.05, 0.10, 1.3, bark, -0.32, 2.5, -0.18, 7); b2.rotation.z = 0.62; b2.rotation.x = -0.25;
      var b3 = cy(0.04, 0.08, 1.1, bark, 0.05, 2.8, -0.35, 6); b3.rotation.x = -0.6;
      for (var ti = 0; ti < 4; ti++) {
        var c = new THREE.Mesh(new THREE.IcosahedronGeometry(0.68 + (ti % 2) * 0.22, 0), foliage);
        c.position.set((ti - 1.5) * 0.42, 3.2 + (ti % 2) * 0.38, ((ti % 3) - 1) * 0.36);
        g.add(c);
      }
      geomGroup.add(g); return;
    }
    if (lm.kind === 'well') {
      var stone = solidMat('lm_stone', 0x52524e, 0.92, 0);
      var wood = solidMat('lm_wood', 0x3b2a1c, 0.88, 0);
      var water = new THREE.MeshBasicMaterial({ color: 0x060c10 });
      var rim = new THREE.Mesh(new THREE.TorusGeometry(0.56, 0.14, 8, 18), stone); rim.rotation.x = Math.PI / 2; rim.position.y = 0.64; g.add(rim);
      cy(0.66, 0.70, 0.64, stone, 0, 0.32, 0, 14);
      cy(0.48, 0.48, 0.04, water, 0, 0.56, 0, 14);
      bx(0.09, 1.85, 0.09, wood, -0.62, 0.92, 0);
      bx(0.09, 1.85, 0.09, wood, 0.62, 0.92, 0);
      bx(1.48, 0.12, 0.14, wood, 0, 1.86, 0);
      cy(0.015, 0.015, 1.25, solidMat('lm_rope', 0x5c4632, 0.95, 0), 0, 1.24, 0, 6);
      geomGroup.add(g); return;
    }
    if (lm.kind === 'arch') {
      var redP = solidMat('lm_archR', 0x5c1412, 0.65, 0.08);
      var goldP = solidMat('lm_archG', 0x9c762e, 0.42, 0.65);
      var roofP = solidMat('lm_archRoof', 0x222024, 0.85, 0.1);
      var span = 3.6;
      cy(0.16, 0.19, 3.6, redP, -span / 2, 1.8, 0, 10);
      cy(0.16, 0.19, 3.6, redP, span / 2, 1.8, 0, 10);
      bx(span + 0.8, 0.24, 0.28, redP, 0, 3.1, 0);
      bx(span + 1.2, 0.22, 0.52, roofP, 0, 3.72, 0);
      bx(span * 0.7, 0.18, 0.44, roofP, 0, 4.02, 0);
      bx(1.36, 0.54, 0.12, goldP, 0, 3.24, 0);
      var acv = mk(256, 96), actx = acv.getContext('2d');
      actx.fillStyle = '#220808'; actx.fillRect(0, 0, 256, 96);
      actx.strokeStyle = '#d4a648'; actx.lineWidth = 6; actx.strokeRect(6, 6, 244, 84);
      actx.fillStyle = '#ffd88c'; actx.font = 'bold 46px "Songti SC","SimSun",serif'; actx.textAlign = 'center'; actx.textBaseline = 'middle';
      actx.fillText(lm.text || '鬼 街', 128, 50);
      var plq = new THREE.Mesh(new THREE.PlaneGeometry(1.26, 0.46), new THREE.MeshBasicMaterial({ map: texHi(acv, 2), side: THREE.DoubleSide }));
      plq.position.set(0, 3.24, 0.08); g.add(plq);
      var plq2 = plq.clone(); plq2.position.z = -0.08; g.add(plq2);
      geomGroup.add(g); return;
    }
    if (lm.kind === 'flagpole') {
      var conc = solidMat('lm_conc', 0x626668, 0.88, 0);
      var steel = solidMat('lm_st', 0x9aa4ac, 0.3, 0.8);
      bx(1.4, 0.28, 1.4, conc, 0, 0.14, 0);
      bx(0.86, 0.32, 0.86, conc, 0, 0.44, 0);
      cy(0.035, 0.06, 6.2, steel, 0, 3.5, 0, 10);
      bx(0.92, 0.56, 0.02, solidMat('lm_flag', 0x7c1d1a, 0.9, 0), 0.48, 6.1, 0);
      geomGroup.add(g); return;
    }
    if (lm.kind === 'hoop') {
      var pole = solidMat('lm_hp', 0x3b4852, 0.5, 0.6);
      var brd = solidMat('lm_hb', 0xd6dcd8, 0.4, 0.1);
      var rimM = solidMat('lm_hr', 0xc8481e, 0.4, 0.5);
      cy(0.06, 0.08, 3.1, pole, 0, 1.55, 0, 8);
      bx(0.08, 0.08, 0.65, pole, 0, 2.95, 0.30);
      bx(1.25, 0.84, 0.05, brd, 0, 3.05, 0.64);
      var hr = new THREE.Mesh(new THREE.TorusGeometry(0.22, 0.022, 6, 16), rimM); hr.rotation.x = Math.PI / 2; hr.position.set(0, 2.75, 0.86); g.add(hr);
      geomGroup.add(g); return;
    }
    if (lm.kind === 'blackboard') {
      var bb = solidMat('lm_bb', 0x163628, 0.88, 0);
      var fr = solidMat('lm_bfr', 0x5c4228, 0.78, 0);
      bx(3.2, 1.18, 0.06, fr, 0, 1.38, 0);
      bx(3.04, 1.04, 0.075, bb, 0, 1.38, 0.008);
      bx(3.2, 0.06, 0.14, fr, 0, 0.78, 0.06);
      geomGroup.add(g); return;
    }
    if (lm.kind === 'streetlamp') {
      var pM = solidMat('lm_slp', 0x262a2e, 0.52, 0.65);
      var bulbCol = curSceneId === 'huanggang' ? 0xffb85c : 0xffc86a;
      cy(0.045, 0.075, 3.8, pM, 0, 1.9, 0, 8);
      bx(0.75, 0.055, 0.055, pM, 0.34, 3.76, 0);
      var head = new THREE.Mesh(new THREE.SphereGeometry(0.14, 10, 8), new THREE.MeshBasicMaterial({ color: bulbCol }));
      head.position.set(0.66, 3.68, 0); g.add(head);
      lampPos.push({ x: cx + 0.66, z: cz });
      geomGroup.add(g); return;
    }
    if (lm.kind === 'opLamp') {
      var armM = solidMat('lm_opA', 0x8ea2a0, 0.3, 0.8);
      var podM = new THREE.MeshBasicMaterial({ color: 0xb8fff2 });
      cy(0.04, 0.04, 0.65, armM, 0, WALL_H - 0.32, 0, 8);
      cy(0.52, 0.44, 0.10, armM, 0, WALL_H - 0.65, 0, 16);
      cy(0.42, 0.42, 0.04, podM, 0, WALL_H - 0.71, 0, 16);
      lampPos.push({ x: cx, z: cz });
      geomGroup.add(g); return;
    }
    if (lm.kind === 'plaza') {
      var marb = solidMat('lm_marb', 0xbdb5a6, 0.36, 0.1);
      var trim = solidMat('lm_ptr', 0x8c7036, 0.35, 0.72);
      var pw = lm.w || 3.8, pd = lm.h || 2.4;
      bx(pw, 0.36, pd, marb, 0, 0.18, 0);
      bx(pw * 0.78, 0.24, pd * 0.74, trim, 0, 0.48, 0);
      cy(0.32, 0.38, WALL_H - 0.4, marb, 0, WALL_H / 2, 0, 14);
      geomGroup.add(g); return;
    }
    if (lm.kind === 'tracks') {
      var lenM = (lm.len || 54) * WS;
      var railM = solidMat('lm_rail', 0x5c6670, 0.35, 0.85);
      var tieM = solidMat('lm_tie', 0x26201c, 0.92, 0);
      var warnM = new THREE.MeshBasicMaterial({ color: 0xc8a428 });
      bx(lenM, 0.06, 0.09, railM, 0, 0.05, -0.78);
      bx(lenM, 0.06, 0.09, railM, 0, 0.05, 0.78);
      bx(lenM, 0.02, 0.18, warnM, 0, 0.02, 2.85);
      for (var txi = -lenM / 2 + 1; txi < lenM / 2 - 1; txi += 1.25) {
        bx(0.24, 0.035, 2.2, tieM, txi, 0.018, 0);
      }
      geomGroup.add(g); return;
    }
    if (lm.kind === 'altar') {
      var drp = solidMat('lm_drp', 0x242830, 0.9, 0);
      var wht = solidMat('lm_wht', 0xc8ccd0, 0.85, 0);
      var gld = solidMat('lm_agld', 0xb89644, 0.4, 0.65);
      bx(3.2, 0.85, 1.4, drp, 0, 0.425, 0);
      bx(3.26, 0.12, 1.46, wht, 0, 0.88, 0);
      bx(0.9, 1.15, 0.08, drp, 0, 1.56, -0.32);
      bx(0.76, 1.0, 0.10, wht, 0, 1.56, -0.31);
      for (var ws = -1; ws <= 1; ws += 2) {
        var wr = new THREE.Mesh(new THREE.TorusGeometry(0.46, 0.10, 8, 16), wht);
        wr.position.set(ws * 1.95, 1.05, 0.1); g.add(wr);
        var wrIn = new THREE.Mesh(new THREE.TorusGeometry(0.32, 0.05, 6, 14), gld);
        wrIn.position.set(ws * 1.95, 1.05, 0.12); g.add(wrIn);
      }
      geomGroup.add(g); return;
    }
  }

  function buildWorld(world, ents) {
    var Wd = MR.WORLD;
    var grid = world.grid, tm = world.themeMap, om = world.outdoorMap, smMap = world.surfaceMap, W = Wd.W, H = Wd.H;
    var isOpenBorder = !!world.openBorder;
    curSceneId = world.sceneId || 'mall';
    var st0 = sceneTheme();
    WALL_H = st0.wallH || 2.35;
    mill = (curSceneId === 'mill');
    if (!mill) for (var ri = 0; ri < world.rooms.length; ri++) if (world.rooms[ri].theme === 'loom') { mill = true; break; }
    clearGroup();
    var wallBatches = {}, wallUpBatches = {}, floorBatches = {}, surfBatches = {}, fenceB = new Batch(), ceilB = new Batch(), skirtB = new Batch(), trimB = new Batch(), beamB = new Batch(), eaveB = new Batch(), dadoB = new Batch(), deadB = new Batch(), deadCells = [], pipeB = new Batch();
    var hasOutdoor = false;
    function gyAt(gx, gz) { return groundY(gx, gz); }
    function isMapOuterWall(tx, ty) {
      if (!isOpenBorder) return false;
      return tx <= 1 || ty <= 1 || tx >= W - 2 || ty >= H - 2;
    }
    function addBorderFence(xA, zA, xB, zB, nx, nz) {
      // 大山/鬼街外边界保持完全通透开放，直望群峰与雾街；村庄建矮木栏，城市建道路护栏，学校建操场铁丝网框
      if (curSceneId === 'mountain' || curSceneId === 'gujie') return;
      var yA = gyAt(xA, zA), yB = gyAt(xB, zB);
      var fH = (curSceneId === 'school') ? 1.55 : (curSceneId === 'community' ? 0.72 : 0.88);
      var rH = 0.09;
      // 顶横栏 + 中横栏 + 立柱
      fenceB.quad(xA, yA + fH - rH, zA, xB, yB + fH - rH, zB, xB, yB + fH, zB, xA, yA + fH, zA, nx, 0, nz, 0, 0, 1, 1);
      fenceB.quad(xA, yA + fH * 0.45, zA, xB, yB + fH * 0.45, zB, xB, yB + fH * 0.45 + rH, zB, xA, yA + fH * 0.45 + rH, zA, nx, 0, nz, 0, 0, 1, 1);
      var mx = (xA + xB) * 0.5, mz = (zA + zB) * 0.5, my = (yA + yB) * 0.5;
      var dpx = (xB - xA) * 0.04, dpz = (zB - zA) * 0.04;
      fenceB.quad(mx - dpx, my, mz - dpz, mx + dpx, my, mz + dpz, mx + dpx, my + fH + 0.08, mz + dpz, mx - dpx, my + fH + 0.08, mz - dpz, nx, 0, nz, 0, 0, 1, 1);
    }
    // 沿 x / z 方向的一小段顶棚管线（盒子只画朝下的三面；双面材质，绕序无所谓）
    function pipeX(x0, x1, z, yy, w, h) {
      var yb = yy - h / 2;
      pipeB.quad(x0, yb, z - w, x0, yb, z + w, x1, yb, z + w, x1, yb, z - w, 0, -1, 0, 0, 0, 1, 1);
      pipeB.quad(x0, yb, z + w, x1, yb, z + w, x1, yy, z + w, x0, yy, z + w, 0, 0, 1, 0, 0, 1, 1);
      pipeB.quad(x1, yb, z - w, x0, yb, z - w, x0, yy, z - w, x1, yy, z - w, 0, 0, -1, 0, 0, 1, 1);
    }
    function pipeZ(z0, z1, x, yy, w, h) {
      var yb = yy - h / 2;
      pipeB.quad(x - w, yb, z0, x - w, yb, z1, x + w, yb, z1, x + w, yb, z0, 0, -1, 0, 0, 0, 1, 1);
      pipeB.quad(x + w, yb, z0, x + w, yb, z1, x + w, yy, z1, x + w, yy, z0, 1, 0, 0, 0, 0, 1, 1);
      pipeB.quad(x - w, yb, z1, x - w, yb, z0, x - w, yy, z0, x - w, yy, z1, -1, 0, 0, 0, 0, 1, 1);
    }
    var posterBatches = {};
    function hash3(a, b, c) { var h = ((a * 73856093) ^ (b * 19349663) ^ (c * 83492791)) >>> 0; h = (h ^ (h >>> 13)) >>> 0; h = (h * 2654435761) >>> 0; return h; }
    function addPoster(nn, cx, cz, hsh) {
      if (!TX) return;
      var idx = (hsh >>> 0) % 6, key = (mill ? 'm' : 's') + idx;
      var pb = posterBatches[key] || (posterBatches[key] = { idx: idx, b: new Batch() });
      var pw = 0.54, y0 = 1.0, y1 = 1.78;
      if (nn === 0) pb.b.quad(cx - pw / 2, y0, cz, cx + pw / 2, y0, cz, cx + pw / 2, y1, cz, cx - pw / 2, y1, cz, 0, 0, 1, 0, 0, 1, 1);
      else if (nn === 1) pb.b.quad(cx + pw / 2, y0, cz, cx - pw / 2, y0, cz, cx - pw / 2, y1, cz, cx + pw / 2, y1, cz, 0, 0, -1, 0, 0, 1, 1);
      else if (nn === 2) pb.b.quad(cx, y0, cz + pw / 2, cx, y0, cz - pw / 2, cx, y1, cz - pw / 2, cx, y1, cz + pw / 2, 1, 0, 0, 0, 0, 1, 1);
      else pb.b.quad(cx, y0, cz - pw / 2, cx, y0, cz + pw / 2, cx, y1, cz + pw / 2, cx, y1, cz - pw / 2, -1, 0, 0, 0, 0, 1, 1);
    }
    // 顶点 AO：网格顶点 (vx, vy) 周围 4 格里每多一格不是地板就暗一点（墙脚 / 墙角 / 柜子边自然变暗）
    function isFloorCell(cx, cy) { return cx >= 0 && cy >= 0 && cx < W && cy < H && grid[cy][cx] === 1; }
    function aoAt(vx, vy) {
      var cnt = 0;
      if (!isFloorCell(vx - 1, vy - 1)) cnt++; if (!isFloorCell(vx, vy - 1)) cnt++;
      if (!isFloorCell(vx - 1, vy)) cnt++; if (!isFloorCell(vx, vy)) cnt++;
      return 1 - 0.56 * (cnt / 4);
    }
    var i, x, y, th;
    for (y = 0; y < H; y++) {
      for (x = 0; x < W; x++) {
        if (grid[y][x] !== 1) continue;
        th = (tm[y] && tm[y][x]) || '';
        var isOut = !!(om && om[y] && om[y][x]);
        if (isOut) hasOutdoor = true;
        var wx = x * WS, wx1 = (x + 1) * WS, wz = y * WS, wz1 = (y + 1) * WS;
        var y00 = gyAt(wx, wz), y10 = gyAt(wx1, wz), y11 = gyAt(wx1, wz1), y01 = gyAt(wx, wz1);
        var yc = (y00 + y10 + y11 + y01) * 0.25;
        // 地板：露天区域按真实地表材质分批渲染（柏油马路/斑马线/人行道/山坡野草/黄土村道/青石古道/红土跑道/山谷溪水），并支持 3D 山地起伏！
        if (isOut) {
          var sk = (smMap && smMap[y] && smMap[y][x]) || (curSceneId === 'huanggang' ? 'dirt' : (curSceneId === 'gujie' ? 'stone_path' : 'sidewalk'));
          var sb = surfBatches[sk] || (surfBatches[sk] = new Batch());
          sb.quad(wx, y01, wz1, wx1, y11, wz1, wx1, y10, wz, wx, y00, wz, 0, 1, 0, 0, 0, 1, 1,
            aoAt(x, y + 1), aoAt(x + 1, y + 1), aoAt(x + 1, y), aoAt(x, y));
        } else {
          var fk = th + (mill ? '|m' : '|s');
          var fb = floorBatches[fk] || (floorBatches[fk] = { th: th, b: new Batch() });
          fb.b.quad(wx, y01, wz1, wx1, y11, wz1, wx1, y10, wz, wx, y00, wz, 0, 1, 0, 0, 0, 1, 1,
            aoAt(x, y + 1), aoAt(x + 1, y + 1), aoAt(x + 1, y), aoAt(x, y));
          // 室内才封顶棚 + 顶棚结构横梁与阴角压条（打破纯平板格子感）
          var cyH = yc + WALL_H;
          ceilB.quad(wx, cyH, wz, wx1, cyH, wz, wx1, cyH, wz1, wx, cyH, wz1, 0, -1, 0, 0, 0, 1, 1,
            0.6 + 0.4 * aoAt(x, y), 0.6 + 0.4 * aoAt(x + 1, y), 0.6 + 0.4 * aoAt(x + 1, y + 1), 0.6 + 0.4 * aoAt(x, y + 1));
          if (!st0.openSky && (y % 4 === 0)) {
            var by0 = cyH - 0.11, bw0 = 0.09;
            beamB.quad(wx, by0, wz + bw0, wx1, by0, wz + bw0, wx1, by0, wz + WS * 0.18, wx, by0, wz + WS * 0.18, 0, -1, 0, 0, 0, 1, 1);
            beamB.quad(wx, by0, wz + WS * 0.18, wx1, by0, wz + WS * 0.18, wx1, cyH, wz + WS * 0.18, wx, cyH, wz + WS * 0.18, 0, 0, 1, 0, 0, 1, 1);
            beamB.quad(wx1, by0, wz + bw0, wx, by0, wz + bw0, wx, cyH, wz + bw0, wx1, cyH, wz + bw0, 0, 0, -1, 0, 0, 1, 1);
          }
          if (TX && !st0.openSky && (x & 3) === 2 && (y & 3) === 2) deadCells.push(x, y);
          if ((mill || st0.pipes) && TX) {
            if ((y & 3) === 1 && (x & 1) === 0 && x + 1 < W && grid[y][x + 1] === 1) pipeX(wx, wx1, wz + 0.30 * WS, cyH - 0.14, 0.055, 0.05);
            if ((x & 3) === 2 && (y & 1) === 0 && y + 1 < H && grid[y + 1][x] === 1) pipeZ(wz, wz1, wx + 0.32 * WS, cyH - 0.20, 0.04, 0.04);
          }
        }
        // 四面墙 + 踢脚线 + 立体护墙腰线/顶角压条/壁柱 + 露天外墙斜屋檐（开放式室外地图的外缘彻底拆除方盒围墙，改为低栏/自然边界！）
        var wid = lib.themeWall(th, mill);
        var wb = wallBatches[wid] || (wallBatches[wid] = new Batch());
        var wub = wallUpBatches[wid] || (wallUpBatches[wid] = new Batch());
        var eaveOut = 0.38, eaveDrop = 0.26;
        function addWallTrim(dir, xA, zA, xB, zB, nx, nz, putPilaster, yBase) {
          var o1 = 0.028, o2 = 0.042, yR0 = yBase + 0.98, yR1 = yBase + 1.045, yC0 = yBase + WALL_H - 0.105, yC1 = yBase + WALL_H;
          trimB.quad(xA + nx * o1, yR0, zA + nz * o1, xB + nx * o1, yR0, zB + nz * o1, xB + nx * o1, yR1, zB + nz * o1, xA + nx * o1, yR1, zA + nz * o1, nx, 0, nz, 0, 0, 1, 1);
          trimB.quad(xA, yR1, zA, xB, yR1, zB, xB + nx * o1, yR1, zB + nz * o1, xA + nx * o1, yR1, zA + nz * o1, 0, 1, 0, 0, 0, 1, 1);
          trimB.quad(xA + nx * o2, yC0, zA + nz * o2, xB + nx * o2, yC0, zB + nz * o2, xB + nx * o2, yC1, zB + nz * o2, xA + nx * o2, yC1, zA + nz * o2, nx, 0, nz, 0, 0, 1, 1);
          trimB.quad(xA, yC0, zA, xB, yC0, zB, xB + nx * o2, yC0, zB + nz * o2, xA + nx * o2, yC0, zA + nz * o2, 0, -1, 0, 0, 0, 1, 1);
          if (putPilaster) {
            var pw = 0.13, pd = 0.055;
            var mx = (xA + xB) * 0.5, mz = (zA + zB) * 0.5;
            var tx = (xB - xA), tz = (zB - zA), tl = Math.sqrt(tx * tx + tz * tz) || 1;
            tx = (tx / tl) * (pw * 0.5); tz = (tz / tl) * (pw * 0.5);
            var p1x = mx - tx, p1z = mz - tz, p2x = mx + tx, p2z = mz + tz;
            trimB.quad(p1x + nx * pd, yBase, p1z + nz * pd, p2x + nx * pd, yBase, p2z + nz * pd, p2x + nx * pd, yBase + WALL_H, p2z + nz * pd, p1x + nx * pd, yBase + WALL_H, p1z + nz * pd, nx, 0, nz, 0, 0, 1, 1);
            trimB.quad(p1x, yBase, p1z, p1x + nx * pd, yBase, p1z + nz * pd, p1x + nx * pd, yBase + WALL_H, p1z + nz * pd, p1x, yBase + WALL_H, p1z, -tx / (pw * 0.5), 0, -tz / (pw * 0.5), 0, 0, 1, 1);
            trimB.quad(p2x + nx * pd, yBase, p2z + nz * pd, p2x, yBase, p2z, p2x, yBase + WALL_H, p2z, p2x + nx * pd, yBase + WALL_H, p2z + nz * pd, tx / (pw * 0.5), 0, tz / (pw * 0.5), 0, 0, 1, 1);
          }
        }
        if (y === 0 || grid[y - 1][x] !== 1) {
          if (isOut && isMapOuterWall(x, y - 1)) {
            addBorderFence(wx, wz, wx1, wz, 0, 1);
          } else {
            var ybN = Math.min(y00, y10);
            wb.quad(wx, ybN, wz, wx1, ybN, wz, wx1, ybN + 1, wz, wx, ybN + 1, wz, 0, 0, 1, 0, 0, 1, 1, 0.60, 0.60, 0.86, 0.86);
            wub.quad(wx, ybN + 1, wz, wx1, ybN + 1, wz, wx1, ybN + WALL_H, wz, wx, ybN + WALL_H, wz, 0, 0, 1, 0, 0, 1, 0.62, 0.86, 0.86, 0.93, 0.93);
            skirtB.quad(wx, ybN, wz + 0.014, wx1, ybN, wz + 0.014, wx1, ybN + SKH, wz + 0.014, wx, ybN + SKH, wz + 0.014, 0, 0, 1, 0, 0, 1, 1);
            if (!isOut) addWallTrim(0, wx, wz, wx1, wz, 0, 1, (x & 3) === 0, ybN);
            if (curSceneId === 'hospital' && !isOut) dadoB.quad(wx, ybN + 0.94, wz + 0.016, wx1, ybN + 0.94, wz + 0.016, wx1, ybN + 1.07, wz + 0.016, wx, ybN + 1.07, wz + 0.016, 0, 0, 1, 0, 0, 1, 1);
            if (isOut && y > 1) eaveB.quad(wx, ybN + WALL_H + 0.16, wz - 0.04, wx1, ybN + WALL_H + 0.16, wz - 0.04, wx1, ybN + WALL_H - eaveDrop, wz + eaveOut, wx, ybN + WALL_H - eaveDrop, wz + eaveOut, 0, 0.8, 0.6, 0, 0, 1, 1);
            var hp0 = hash3(x, y, 1);
            if (!isOut && (hp0 % 100) < 10) addPoster(0, wx + (0.5 + (((hp0 >> 7) % 9) - 4) * 0.05) * WS, wz + 0.016, hp0 >>> 3);
          }
        }
        if (y === H - 1 || grid[y + 1][x] !== 1) {
          if (isOut && isMapOuterWall(x, y + 1)) {
            addBorderFence(wx1, wz1, wx, wz1, 0, -1);
          } else {
            var ybS = Math.min(y01, y11);
            wb.quad(wx1, ybS, wz1, wx, ybS, wz1, wx, ybS + 1, wz1, wx1, ybS + 1, wz1, 0, 0, -1, 0, 0, 1, 1, 0.60, 0.60, 0.86, 0.86);
            wub.quad(wx1, ybS + 1, wz1, wx, ybS + 1, wz1, wx, ybS + WALL_H, wz1, wx1, ybS + WALL_H, wz1, 0, 0, -1, 0, 0, 1, 0.62, 0.86, 0.86, 0.93, 0.93);
            skirtB.quad(wx1, ybS, wz1 - 0.014, wx, ybS, wz1 - 0.014, wx, ybS + SKH, wz1 - 0.014, wx1, ybS + SKH, wz1 - 0.014, 0, 0, -1, 0, 0, 1, 1);
            if (!isOut) addWallTrim(1, wx1, wz1, wx, wz1, 0, -1, (x & 3) === 0, ybS);
            if (curSceneId === 'hospital' && !isOut) dadoB.quad(wx1, ybS + 0.94, wz1 - 0.016, wx, ybS + 0.94, wz1 - 0.016, wx, ybS + 1.07, wz1 - 0.016, wx1, ybS + 1.07, wz1 - 0.016, 0, 0, -1, 0, 0, 1, 1);
            if (isOut && y < H - 2) eaveB.quad(wx1, ybS + WALL_H + 0.16, wz1 + 0.04, wx, ybS + WALL_H + 0.16, wz1 + 0.04, wx, ybS + WALL_H - eaveDrop, wz1 - eaveOut, wx1, ybS + WALL_H - eaveDrop, wz1 - eaveOut, 0, 0.8, -0.6, 0, 0, 1, 1);
            var hp1 = hash3(x, y, 2);
            if (!isOut && (hp1 % 100) < 10) addPoster(1, wx + (0.5 + (((hp1 >> 7) % 9) - 4) * 0.05) * WS, wz1 - 0.016, hp1 >>> 3);
          }
        }
        if (x === 0 || grid[y][x - 1] !== 1) {
          if (isOut && isMapOuterWall(x - 1, y)) {
            addBorderFence(wx, wz1, wx, wz, 1, 0);
          } else {
            var ybW = Math.min(y00, y01);
            wb.quad(wx, ybW, wz1, wx, ybW, wz, wx, ybW + 1, wz, wx, ybW + 1, wz1, 1, 0, 0, 0, 0, 1, 1, 0.60, 0.60, 0.86, 0.86);
            wub.quad(wx, ybW + 1, wz1, wx, ybW + 1, wz, wx, ybW + WALL_H, wz, wx, ybW + WALL_H, wz1, 1, 0, 0, 0, 0, 1, 0.62, 0.86, 0.86, 0.93, 0.93);
            skirtB.quad(wx + 0.014, ybW, wz1, wx + 0.014, ybW, wz, wx + 0.014, ybW + SKH, wz, wx + 0.014, ybW + SKH, wz1, 1, 0, 0, 0, 0, 1, 1);
            if (!isOut) addWallTrim(2, wx, wz1, wx, wz, 1, 0, (y & 3) === 0, ybW);
            if (curSceneId === 'hospital' && !isOut) dadoB.quad(wx + 0.016, ybW + 0.94, wz1, wx + 0.016, ybW + 0.94, wz, wx + 0.016, ybW + 1.07, wz, wx + 0.016, ybW + 1.07, wz1, 1, 0, 0, 0, 0, 1, 1);
            if (isOut && x > 1) eaveB.quad(wx - 0.04, ybW + WALL_H + 0.16, wz1, wx - 0.04, ybW + WALL_H + 0.16, wz, wx + eaveOut, ybW + WALL_H - eaveDrop, wz, wx + eaveOut, ybW + WALL_H - eaveDrop, wz1, 0.6, 0.8, 0, 0, 0, 1, 1);
            var hp2 = hash3(x, y, 3);
            if (!isOut && (hp2 % 100) < 10) addPoster(2, wx + 0.016, wz + (0.5 + (((hp2 >> 7) % 9) - 4) * 0.05) * WS, hp2 >>> 3);
          }
        }
        if (x === W - 1 || grid[y][x + 1] !== 1) {
          if (isOut && isMapOuterWall(x + 1, y)) {
            addBorderFence(wx1, wz, wx1, wz1, -1, 0);
          } else {
            var ybE = Math.min(y10, y11);
            wb.quad(wx1, ybE, wz, wx1, ybE, wz1, wx1, ybE + 1, wz1, wx1, ybE + 1, wz, -1, 0, 0, 0, 0, 1, 1, 0.60, 0.60, 0.86, 0.86);
            wub.quad(wx1, ybE + 1, wz, wx1, ybE + 1, wz1, wx1, ybE + WALL_H, wz1, wx1, ybE + WALL_H, wz, -1, 0, 0, 0, 0, 1, 0.62, 0.86, 0.86, 0.93, 0.93);
            skirtB.quad(wx1 - 0.014, ybE, wz, wx1 - 0.014, ybE, wz1, wx1 - 0.014, ybE + SKH, wz1, wx1 - 0.014, ybE + SKH, wz, -1, 0, 0, 0, 0, 1, 1);
            if (!isOut) addWallTrim(3, wx1, wz, wx1, wz1, -1, 0, (y & 3) === 0, ybE);
            if (curSceneId === 'hospital' && !isOut) dadoB.quad(wx1 - 0.016, ybE + 0.94, wz, wx1 - 0.016, ybE + 0.94, wz1, wx1 - 0.016, ybE + 1.07, wz1, wx1 - 0.016, ybE + 1.07, wz, -1, 0, 0, 0, 0, 1, 1);
            if (isOut && x < W - 2) eaveB.quad(wx1 + 0.04, ybE + WALL_H + 0.16, wz, wx1 + 0.04, ybE + WALL_H + 0.16, wz1, wx1 - eaveOut, ybE + WALL_H - eaveDrop, wz1, wx1 - eaveOut, ybE + WALL_H - eaveDrop, wz, -0.6, 0.8, 0, 0, 0, 1, 1);
            var hp3 = hash3(x, y, 4);
            if (!isOut && (hp3 % 100) < 10) addPoster(3, wx1 - 0.016, wz + (0.5 + (((hp3 >> 7) % 9) - 4) * 0.05) * WS, hp3 >>> 3);
          }
        }
      }
    }
    var k;
    for (k in wallBatches) { var wmh = wallBatches[k].mesh(wallMat(+k), true); if (wmh) geomGroup.add(wmh); }
    for (k in wallUpBatches) { var wuh = wallUpBatches[k].mesh(wallUpMat(+k), true); if (wuh) geomGroup.add(wuh); }
    for (k in floorBatches) {
      var fb2 = floorBatches[k], fp = floorProps(fb2.th);
      var fcv = TX ? TX.floor(fb2.th, mill) : null;
      var ftx = fcv ? texHi(fcv, 8) : null;
      var fnm = (fcv && TX.normalFrom) ? texLin(TX.normalFrom(fcv, 2.0), 8) : null;
      var frg = (fcv && TX.roughFrom) ? texLin(TX.roughFrom(fcv, Math.max(0.28, fp.r), 0.42, true), 4) : null;
      var fopts = ftx ? { color: st0.floor, map: ftx, roughness: frg ? 1.0 : fp.r, metalness: fp.m, side: THREE.DoubleSide, vertexColors: true } : null;
      if (fopts && fnm) { fopts.normalMap = fnm; fopts.normalScale = new THREE.Vector2(0.95, 0.95); }
      else if (fopts) { fopts.bumpMap = ftx; fopts.bumpScale = 0.024; }
      if (fopts && frg) fopts.roughnessMap = frg;
      var fmat = fopts
        ? new THREE.MeshStandardMaterial(fopts)
        : new THREE.MeshLambertMaterial({ color: st0.floor, map: texOfData(lib.themeFloorTex(fb2.th, mill)), side: THREE.DoubleSide, vertexColors: true });
      var fm = fb2.b.mesh(fmat, true); if (fm) geomGroup.add(fm);
    }
    // 露天多地表专属程序贴图（告别木板纹路：真实柏油颗粒 / 斑马线 / 荒山野草 / 黄土村道 / 青石古道 / 红土跑道 / 山谷暗溪）
    function makeSurfTex(kind) {
      var tk = 'surftex_' + kind;
      if (matCache[tk]) return matCache[tk];
      var c = mk(256, 256), g2 = c.getContext('2d');
      var bg = { asphalt: '#2a2e32', crosswalk: '#2a2e32', sidewalk: '#606466', dirt: '#5c4b34', grass: '#2d3a26', stone_path: '#4e5052', courtyard: '#5b564c', track: '#6c3830', water: '#162830' }[kind] || '#484a4c';
      g2.fillStyle = bg; g2.fillRect(0, 0, 256, 256);
      // 有机颗粒噪点（无木板直缝）
      var sd = kind.charCodeAt(0) * 97 + kind.length * 31;
      for (var n = 0; n < 1600; n++) {
        sd = (sd * 1664525 + 1013904223) >>> 0;
        var px2 = sd & 255, py2 = (sd >>> 8) & 255, sz2 = 1 + ((sd >>> 16) % 3);
        var dk = ((sd >>> 20) & 1) ? 'rgba(0,0,0,0.16)' : 'rgba(255,255,255,0.09)';
        if (kind === 'grass') dk = ((sd >>> 20) & 1) ? 'rgba(18,28,12,0.28)' : 'rgba(92,116,66,0.18)';
        else if (kind === 'dirt') dk = ((sd >>> 20) & 1) ? 'rgba(42,30,18,0.24)' : 'rgba(148,122,84,0.16)';
        g2.fillStyle = dk;
        g2.fillRect(px2, py2, sz2, kind === 'grass' ? sz2 + 2 : sz2);
      }
      if (kind === 'crosswalk') {
        g2.fillStyle = 'rgba(215,215,205,0.72)';
        for (var zi = 16; zi < 256; zi += 48) g2.fillRect(zi, 12, 26, 232);
      } else if (kind === 'sidewalk') {
        g2.strokeStyle = 'rgba(20,22,24,0.32)'; g2.lineWidth = 2;
        for (var s2 = 0; s2 <= 256; s2 += 64) { g2.beginPath(); g2.moveTo(s2, 0); g2.lineTo(s2, 256); g2.stroke(); g2.beginPath(); g2.moveTo(0, s2); g2.lineTo(256, s2); g2.stroke(); }
      } else if (kind === 'stone_path' || kind === 'courtyard') {
        g2.strokeStyle = 'rgba(16,18,16,0.42)'; g2.lineWidth = 3;
        for (var r2 = 0; r2 < 4; r2++) {
          var yy2 = r2 * 64; g2.beginPath(); g2.moveTo(0, yy2); g2.lineTo(256, yy2); g2.stroke();
          var off = (r2 % 2) * 42;
          for (var c2 = off; c2 < 256; c2 += 85) { g2.beginPath(); g2.moveTo(c2, yy2); g2.lineTo(c2, yy2 + 64); g2.stroke(); }
        }
      } else if (kind === 'asphalt') {
        g2.strokeStyle = 'rgba(12,14,16,0.28)'; g2.lineWidth = 1.5;
        g2.beginPath(); g2.moveTo(30, 12); g2.lineTo(95, 78); g2.lineTo(148, 165); g2.lineTo(210, 240); g2.stroke();
      }
      var txS = texHi(c, 8);
      matCache[tk] = txS;
      return txS;
    }
    var SURF_STYLES = {
      asphalt:    { rough: 0.46, metal: 0.14 },
      crosswalk:  { rough: 0.58, metal: 0.06 },
      sidewalk:   { rough: 0.80, metal: 0.04 },
      dirt:       { rough: 0.95, metal: 0.00 },
      grass:      { rough: 0.96, metal: 0.00 },
      stone_path: { rough: 0.72, metal: 0.08 },
      courtyard:  { rough: 0.80, metal: 0.04 },
      track:      { rough: 0.86, metal: 0.02 },
      water:      { rough: 0.12, metal: 0.48 }
    };
    for (var sk2 in surfBatches) {
      var stS = SURF_STYLES[sk2] || SURF_STYLES.sidewalk;
      var sTex = makeSurfTex(sk2);
      var sMat = new THREE.MeshStandardMaterial({ color: 0xffffff, map: sTex, bumpMap: sTex, bumpScale: sk2 === 'water' ? 0.008 : 0.028, roughness: stS.rough, metalness: stS.metal, side: THREE.DoubleSide, vertexColors: true });
      var smh = surfBatches[sk2].mesh(sMat, true); if (smh) geomGroup.add(smh);
    }
    if (fenceB.p.length) {
      var fnCol = curSceneId === 'community' ? 0x525860 : (curSceneId === 'school' ? 0x36443e : 0x3a2c1e);
      var fnm = fenceB.mesh(new THREE.MeshStandardMaterial({ color: fnCol, roughness: 0.72, metalness: curSceneId === 'huanggang' ? 0.05 : 0.45, side: THREE.DoubleSide }), true);
      if (fnm) geomGroup.add(fnm);
    }
    if (isOpenBorder) addHorizonWorld3D(W, H);
    if (eaveB.p.length) {
      var eaveCol = curSceneId === 'gujie' ? 0x2c1414 : (curSceneId === 'huanggang' ? 0x282624 : 0x363a3e);
      var evm = eaveB.mesh(new THREE.MeshStandardMaterial({ color: eaveCol, roughness: 0.88, metalness: 0.08, side: THREE.DoubleSide }), false);
      if (evm) geomGroup.add(evm);
    }
    if (dadoB.p.length) {
      var dmh = dadoB.mesh(new THREE.MeshStandardMaterial({ color: 0x3c7d72, roughness: 0.45, metalness: 0.08, side: THREE.DoubleSide }), false);
      if (dmh) geomGroup.add(dmh);
    }
    if (hasOutdoor) {
      var moonCol = curSceneId === 'gujie' ? 0xd9483b : 0xd6d2be;
      var moonM = new THREE.Mesh(new THREE.SphereGeometry(3.2, 16, 12), new THREE.MeshBasicMaterial({ color: moonCol, fog: false }));
      moonM.position.set((W * 0.5) * WS, 34, -18);
      geomGroup.add(moonM);
    }
    // 顶棚（室内格封顶；露天格抬头直见夜空与残月）
    var ck = 'ceil_' + curSceneId;
    if (!matCache[ck]) {
      matCache[ck] = TX
        ? new THREE.MeshStandardMaterial({ color: st0.ceil, map: texHi(TX.ceil(mill), 4), roughness: 0.96, metalness: 0, side: THREE.DoubleSide, vertexColors: true })
        : new THREE.MeshLambertMaterial({ color: st0.ceil, side: THREE.DoubleSide, vertexColors: true });
    }
    var cm = ceilB.mesh(matCache[ck], false); if (cm) geomGroup.add(cm);
    // 踢脚线 + 立体墙壁护墙线脚/壁柱 + 室内立体顶棚横梁
    var skm = skirtB.mesh(solidMat('skirt_' + curSceneId, st0.skirt, 0.72, 0.05), true); if (skm) geomGroup.add(skm);
    if (trimB.p.length) {
      var trimCol = curSceneId === 'hotel' ? 0x3b1a14 : (curSceneId === 'hospital' ? 0x2c4e48 : (curSceneId === 'gujie' ? 0x3a1814 : st0.skirt));
      var tmh = trimB.mesh(solidMat('wtrim_' + curSceneId, trimCol, 0.72, 0.08), true);
      if (tmh) geomGroup.add(tmh);
    }
    if (beamB.p.length) {
      var bmh = beamB.mesh(solidMat('beam_' + curSceneId, st0.skirt, 0.85, 0.08), true);
      if (bmh) geomGroup.add(bmh);
    }
    // 3D 独立建筑屋顶（青瓦硬山顶 / 歇山飞檐顶 / 锯齿厂房顶 / 老式混凝土女儿墙）
    if (world.houses && world.houses.length) {
      for (var hri2 = 0; hri2 < world.houses.length; hri2++) addHouseRoof3D(world.houses[hri2]);
    }
    // 3D 场景建筑地标（枯树 / 古井 / 朱红牌坊 / 旗杆 / 篮球架 / 黑板 / 街灯 / 手术灯 / 铁轨 / 祭台）
    if (world.landmarks && world.landmarks.length) {
      for (var lmi = 0; lmi < world.landmarks.length; lmi++) addLandmark3D(world.landmarks[lmi]);
    }
    // 3D 房间悬挂指示牌（室内挂顶棚下，露天广场不悬空乱飘）
    if (world.rooms && world.rooms.length) {
      for (var sri = 0; sri < world.rooms.length; sri++) {
        var srm = world.rooms[sri];
        if (!srm || !srm.name || srm.outdoor) continue;
        var scv = mk(256, 72), sctx = scv.getContext('2d');
        sctx.fillStyle = (curSceneId === 'hospital') ? '#0d2624' : (curSceneId === 'gujie' || curSceneId === 'hotel' ? '#240b0b' : (curSceneId === 'funeral' ? '#10161e' : '#141714'));
        sctx.fillRect(0, 0, 256, 72);
        sctx.strokeStyle = (curSceneId === 'hospital') ? 'rgba(130,235,215,0.72)' : (curSceneId === 'gujie' ? 'rgba(235,96,76,0.78)' : 'rgba(220,186,118,0.68)');
        sctx.lineWidth = 3; sctx.strokeRect(4, 4, 248, 64);
        sctx.fillStyle = (curSceneId === 'hospital') ? '#d8fff6' : (curSceneId === 'gujie' ? '#ffd4c8' : '#f0e4c8');
        sctx.font = 'bold 28px "Songti SC","SimSun",serif'; sctx.textAlign = 'center'; sctx.textBaseline = 'middle';
        sctx.fillText(srm.name.slice(0, 8), 128, 38);
        var signMat = new THREE.MeshBasicMaterial({ map: texHi(scv, 2), side: THREE.DoubleSide });
        var signM = new THREE.Mesh(new THREE.PlaneGeometry(1.18, 0.34), signMat);
        var rcx = ((srm.x0 + srm.x1 + 1) * 0.5) * WS, rcz = ((srm.y0 + srm.y1 + 1) * 0.5) * WS;
        signM.position.set(rcx, WALL_H - 0.34, rcz);
        geomGroup.add(signM);
      }
    }
    // 顶棚管线
    if (pipeB.p.length) {
      var pmat2 = new THREE.MeshStandardMaterial({ color: 0x3b4144, roughness: 0.5, metalness: 0.55, side: THREE.DoubleSide });
      var pmh = pipeB.mesh(pmat2, false); if (pmh) geomGroup.add(pmh);
    }
    // 墙上的旧标语 / 告示
    for (k in posterBatches) {
      var pbo = posterBatches[k];
      var pmat = new THREE.MeshStandardMaterial({ map: texHi(TX.poster(pbo.idx, mill), 4), roughness: 0.9, metalness: 0, side: THREE.DoubleSide });
      var pmesh = pbo.b.mesh(pmat, true); if (pmesh) geomGroup.add(pmesh);
    }

    // 家具 / 窗 / 门 / 出口 / 灯位 / 贴花与小件
    for (i = 0; i < ents.length; i++) {
      var e = ents[i];
      if (!e) continue;
      if (e.kind === 'decor') { addDecor(e); continue; }
      if (e.kind === 'window') { addWindow3D(e); continue; }
      var fk2 = e.solid ? isFurn(e.kind) : 0;
      if (fk2) {
        var fw = e.w / TP, fdpt = e.h / TP, fh = FURN_H[fk2] || 1.1;
        if (addSceneFurn(e, fk2, fw, fdpt, fh)) continue;
        if (addSculptedFurn(e, fk2, fw, fdpt, fh)) continue;
        var fmats = furnMats(fk2);
        var longX = fw >= fdpt;
        var arr = longX
          ? [fmats.side, fmats.side, fmats.top, fmats.side, fmats.face, fmats.face]
          : [fmats.face, fmats.face, fmats.top, fmats.side, fmats.side, fmats.side];
        var box = new THREE.Mesh(new THREE.BoxGeometry(fw, fh, fdpt), arr);
        box.position.set(e.x / TP, fh / 2, e.y / TP);
        box.castShadow = true; box.receiveShadow = true;
        geomGroup.add(box);
        continue;
      }
      if (e.kind === 'door') {
        var horiz = e.w > e.h;
        var dw = horiz ? e.w / TP : e.h / TP, dth = 0.095, dh = 1.76;
        var dm = doorMats(30);
        var darr = horiz ? [dm.side, dm.side, dm.side, dm.side, dm.face, dm.face] : [dm.face, dm.face, dm.side, dm.side, dm.side, dm.side];
        var piv = new THREE.Group();
        var panel = new THREE.Mesh(new THREE.BoxGeometry(horiz ? dw : dth, dh, horiz ? dth : dw), darr);
        var dgy = groundY(e.x / TP, e.y / TP);
        if (horiz) { piv.position.set(e.x / TP - e.w / 2 / TP, dgy, e.y / TP); panel.position.set(e.w / 2 / TP, dh / 2, 0); }
        else { piv.position.set(e.x / TP, dgy, e.y / TP - e.h / 2 / TP); panel.position.set(0, dh / 2, e.h / 2 / TP); }
        panel.castShadow = true;
        piv.add(panel);
        // 3D 凹凸雕花门板 + 上部磨砂小视窗 + 合页 + 黄铜拉手（双面精细建模）
        var dTrimM = solidMat('door_trim', 0x261a14, 0.76, 0.08);
        var dGlassM = new THREE.MeshStandardMaterial({ color: 0x5c7278, emissive: 0x162226, roughness: 0.16, metalness: 0.35 });
        var knobM = solidMat('door_brass', 0x9e8242, 0.34, 0.82);
        var kOff = dw * 0.36;
        for (var ks = -1; ks <= 1; ks += 2) {
          var zOut = ks * (dth * 0.5 + 0.008);
          var upWin = new THREE.Mesh(new THREE.BoxGeometry(horiz ? dw * 0.52 : 0.012, 0.42, horiz ? 0.012 : dw * 0.52), dGlassM);
          var loRec = new THREE.Mesh(new THREE.BoxGeometry(horiz ? dw * 0.62 : 0.014, 0.54, horiz ? 0.014 : dw * 0.62), dTrimM);
          var plate = new THREE.Mesh(new THREE.BoxGeometry(horiz ? 0.048 : 0.014, 0.15, horiz ? 0.014 : 0.048), knobM);
          var lever = new THREE.Mesh(new THREE.BoxGeometry(horiz ? 0.11 : 0.022, 0.022, horiz ? 0.022 : 0.11), knobM);
          if (horiz) {
            upWin.position.set(dw * 0.5, 1.32, zOut);
            loRec.position.set(dw * 0.5, 0.44, zOut);
            plate.position.set(dw * 0.5 + kOff, 0.88, zOut);
            lever.position.set(dw * 0.5 + kOff - 0.03, 0.88, ks * (dth * 0.5 + 0.038));
          } else {
            upWin.position.set(zOut, 1.32, dw * 0.5);
            loRec.position.set(zOut, 0.44, dw * 0.5);
            plate.position.set(zOut, 0.88, dw * 0.5 + kOff);
            lever.position.set(ks * (dth * 0.5 + 0.038), 0.88, dw * 0.5 + kOff - 0.03);
          }
          piv.add(upWin); piv.add(loRec); piv.add(plate); piv.add(lever);
        }
        // 门轴合页
        for (var hi = 0; hi < 2; hi++) {
          var hng = new THREE.Mesh(new THREE.BoxGeometry(0.032, 0.11, 0.032), knobM);
          if (horiz) hng.position.set(0.02, 0.36 + hi * 1.02, 0);
          else hng.position.set(0, 0.36 + hi * 1.02, 0.02);
          piv.add(hng);
        }
        geomGroup.add(piv);
        doorObjs.push({ id: e.id, piv: piv, horiz: horiz, ang: 0, target: 0, dir: 1 });
        // 门框（两侧门柱 + 石质门槛 + 上梁，随地形基准高度 dgy 自动抬升）
        var fmat2 = solidMat('dframe', 0x2b2622, 0.82, 0.05);
        var sillDoorM = solidMat('dsill', 0x484a4c, 0.86, 0.06);
        var jw = 0.075, jd = 0.18, jh = 1.80;
        var cx = e.x / TP, cz = e.y / TP;
        var thresh = new THREE.Mesh(new THREE.BoxGeometry(horiz ? dw + jw * 2 : jd + 0.12, 0.035, horiz ? jd + 0.12 : dw + jw * 2), sillDoorM);
        thresh.position.set(cx, dgy + 0.0175, cz); geomGroup.add(thresh);
        if (horiz) {
          for (var sgn = -1; sgn <= 1; sgn += 2) {
            var jamb = new THREE.Mesh(new THREE.BoxGeometry(jw, jh, jd), fmat2);
            jamb.position.set(cx + sgn * (dw / 2 + jw / 2), dgy + jh / 2, cz); geomGroup.add(jamb);
          }
          var lh = WALL_H - jh;
          var lintel = new THREE.Mesh(new THREE.BoxGeometry(dw + jw * 2, lh, jd), fmat2);
          lintel.position.set(cx, dgy + jh + lh / 2, cz); geomGroup.add(lintel);
          var head = new THREE.Mesh(new THREE.BoxGeometry(dw + jw * 2, lh, 0.26), wallMat(30));
          head.position.set(cx, dgy + jh + lh / 2, cz); geomGroup.add(head);
          var talH = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.30, 0.008), solidMat('door_tal', 0xcfb45c, 0.85, 0));
          talH.position.set(cx, dgy + jh + 0.04, cz + 0.14); geomGroup.add(talH);
          var talH2 = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.20, 0.012), solidMat('door_talr', 0x981a16, 0.7, 0));
          talH2.position.set(cx, dgy + jh + 0.04, cz + 0.142); geomGroup.add(talH2);
        } else {
          for (var sgn2 = -1; sgn2 <= 1; sgn2 += 2) {
            var jamb2 = new THREE.Mesh(new THREE.BoxGeometry(jd, jh, jw), fmat2);
            jamb2.position.set(cx, dgy + jh / 2, cz + sgn2 * (dw / 2 + jw / 2)); geomGroup.add(jamb2);
          }
          var lh2 = WALL_H - jh;
          var lintel2 = new THREE.Mesh(new THREE.BoxGeometry(jd, lh2, dw + jw * 2), fmat2);
          lintel2.position.set(cx, dgy + jh + lh2 / 2, cz); geomGroup.add(lintel2);
          var head2 = new THREE.Mesh(new THREE.BoxGeometry(0.26, lh2, dw + jw * 2), wallMat(30));
          head2.position.set(cx, dgy + jh + lh2 / 2, cz); geomGroup.add(head2);
          var talV = new THREE.Mesh(new THREE.BoxGeometry(0.008, 0.30, 0.11), solidMat('door_tal', 0xcfb45c, 0.85, 0));
          talV.position.set(cx + 0.14, dgy + jh + 0.04, cz); geomGroup.add(talV);
          var talV2 = new THREE.Mesh(new THREE.BoxGeometry(0.012, 0.20, 0.04), solidMat('door_talr', 0x981a16, 0.7, 0));
          talV2.position.set(cx + 0.142, dgy + jh + 0.04, cz); geomGroup.add(talV2);
        }
        continue;
      }
      if (e.kind === 'decor' && e.deco === 'lamp') { lampPos.push({ x: e.x / TP, z: e.y / TP }); continue; }
      if (e.kind === 'exit') {
        var ec = lib.spr.exit;
        var em = new THREE.Mesh(new THREE.PlaneGeometry(1.15, 1.2), new THREE.MeshBasicMaterial({ map: texOfCanvas(ec), transparent: true, side: THREE.DoubleSide }));
        em.position.set(e.x / TP, 0.72, e.y / TP - 0.06);
        geomGroup.add(em);
        if (!exitGlow) { exitGlow = new THREE.PointLight(0x66e0a0, 0.8, 3.6, 1.6); scene.add(exitGlow); }
        exitGlow.position.set(e.x / TP, 0.8, e.y / TP);
      }
    }

    // 没亮的旧灯盘（剔除和亮灯重叠的）
    if (TX && deadCells.length) {
      for (var dci = 0; dci < deadCells.length; dci += 2) {
        var dxx = (deadCells[dci] + 0.5) * WS, dyy = (deadCells[dci + 1] + 0.5) * WS, nearLamp = false;
        for (var lpi = 0; lpi < lampPos.length; lpi++) if (Math.abs(lampPos[lpi].x - dxx) + Math.abs(lampPos[lpi].z - dyy) < 1.4 * WS) { nearLamp = true; break; }
        if (nearLamp) continue;
        deadB.quad(dxx - 0.26, WALL_H - 0.012, dyy + 0.42, dxx + 0.26, WALL_H - 0.012, dyy + 0.42, dxx + 0.26, WALL_H - 0.012, dyy - 0.42, dxx - 0.26, WALL_H - 0.012, dyy - 0.42, 0, -1, 0, 0, 0, 1, 1);
      }
      var deadMat = new THREE.MeshStandardMaterial({ map: texHi(TX.lampOff(), 4), roughness: 0.62, metalness: 0.35, side: THREE.DoubleSide });
      var dmesh = deadB.mesh(deadMat, false); if (dmesh) geomGroup.add(dmesh);
    }

    // 吸顶灯：发光灯板 + 加色光晕（按副本专属灯色更新）
    if (lampPos.length) {
      if (!lampFixtureMat) lampFixtureMat = new THREE.MeshBasicMaterial({ color: st0.lamp, side: THREE.DoubleSide });
      else lampFixtureMat.color.setHex(st0.lamp);
      if (!lampGlowMat) {
        lampGlowMat = new THREE.SpriteMaterial({ map: texHi(TX ? TX.glow() : mk(8, 8), 1), color: st0.glow, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, opacity: 0.85 });
      } else lampGlowMat.color.setHex(st0.glow);
      for (var lpi2 = 0; lpi2 < lampPool.length; lpi2++) lampPool[lpi2].color.setHex(st0.lamp);
      var fixGeo = new THREE.PlaneGeometry(0.42, 0.62);
      var fixCaseM = solidMat('lamp_case', 0x262a2e, 0.55, 0.58);
      var fixCaseGeo = new THREE.BoxGeometry(0.50, 0.065, 0.72);
      var fixBarGeo = new THREE.CylinderGeometry(0.018, 0.018, 0.58, 8);
      var lantCapM = solidMat('gj_lcap', 0x26120e, 0.7, 0.1);
      var lantBodyM = new THREE.MeshBasicMaterial({ color: 0xdc2c24 });
      var lantWhiteM = new THREE.MeshBasicMaterial({ color: 0xd6e2ec });
      var lantTasM = solidMat('gj_ltas', 0xc89a38, 0.5, 0.4);
      var lantWhiteTasM = solidMat('fun_wtas', 0xb8c2cc, 0.85, 0);
      var isRedLanternScene = (curSceneId === 'gujie' || curSceneId === 'huanggang' || curSceneId === 'hotel');
      var isWhiteLanternScene = (curSceneId === 'funeral');
      for (var li = 0; li < lampPos.length; li++) {
        if (isRedLanternScene || isWhiteLanternScene) {
          // 纸嫁衣 / 港诡实录：鬼街·黄岗村·老酒店悬垂猩红纸灯笼，殡仪馆悬垂素白「奠」字灵堂灯笼
          var lg = new THREE.Group();
          var dropY = isRedLanternScene ? 0.52 : 0.48;
          lg.position.set(lampPos[li].x, WALL_H - dropY, lampPos[li].z);
          var wire = new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.008, dropY, 6), lantCapM); wire.position.y = dropY * 0.5; lg.add(wire);
          var capT = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.13, 0.04, 10), lantCapM); capT.position.y = 0.14; lg.add(capT);
          var bodyL = new THREE.Mesh(new THREE.SphereGeometry(0.18, 12, 9), isWhiteLanternScene ? lantWhiteM : lantBodyM); bodyL.scale.set(1, 1.18, 1); lg.add(bodyL);
          var capB = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.09, 0.04, 10), lantCapM); capB.position.y = -0.15; lg.add(capB);
          var tas = new THREE.Mesh(new THREE.CylinderGeometry(0.015, 0.025, 0.18, 6), isWhiteLanternScene ? lantWhiteTasM : lantTasM); tas.position.y = -0.26; lg.add(tas);
          lg._swayPh = li * 1.37;
          geomGroup.add(lg); lampMeshes.push(lg);
        } else {
          // 立体 3D 荧光灯盘铁盒 + 双发光灯管（替代原本扁平贴片）
          var fg = new THREE.Group();
          fg.position.set(lampPos[li].x, WALL_H - 0.035, lampPos[li].z);
          var fCase = new THREE.Mesh(fixCaseGeo, fixCaseM); fg.add(fCase);
          var fx = new THREE.Mesh(fixGeo, lampFixtureMat); fx.rotation.x = Math.PI / 2; fx.position.y = -0.036; fg.add(fx);
          var tbL = new THREE.Mesh(fixBarGeo, lampFixtureMat); tbL.rotation.x = Math.PI / 2; tbL.position.set(-0.09, -0.042, 0); fg.add(tbL);
          var tbR = new THREE.Mesh(fixBarGeo, lampFixtureMat); tbR.rotation.x = Math.PI / 2; tbR.position.set(0.09, -0.042, 0); fg.add(tbR);
          geomGroup.add(fg); lampMeshes.push(fg);
        }
        var gs = new THREE.Sprite(lampGlowMat);
        gs.position.set(lampPos[li].x, (isRedLanternScene || isWhiteLanternScene) ? WALL_H - 0.50 : WALL_H - 0.18, lampPos[li].z);
        gs.scale.set(2.9, 2.9, 1);
        geomGroup.add(gs); lampGlows.push(gs);
      }
      // 民俗场景额外添置 2~3 只冥纸铁火盆 / 香炉（带余烬红光与残香）
      if (world.rooms && world.rooms.length && (isRedLanternScene || isWhiteLanternScene || curSceneId === 'community')) {
        var bIron = solidMat('braz_iron', 0x24201e, 0.72, 0.65);
        var bAsh = solidMat('braz_ash', 0x363432, 0.96, 0);
        var bEmber = new THREE.MeshBasicMaterial({ color: 0xe84820 });
        var bCount = 0;
        for (var bri = 0; bri < world.rooms.length && bCount < 3; bri++) {
          var brm = world.rooms[bri];
          if (!brm || (brm.x1 - brm.x0) < 4) continue;
          var bx2 = (brm.x0 + 1.4) * WS, bz2 = (brm.y0 + 1.4) * WS;
          var bg = new THREE.Group(); bg.position.set(bx2, 0, bz2);
          var pot = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.16, 0.24, 12), bIron); pot.position.y = 0.14; bg.add(pot);
          var ash = new THREE.Mesh(new THREE.CylinderGeometry(0.21, 0.21, 0.04, 12), bAsh); ash.position.y = 0.25; bg.add(ash);
          var emb = new THREE.Mesh(new THREE.SphereGeometry(0.09, 8, 6), bEmber); emb.scale.set(1.4, 0.35, 1.4); emb.position.y = 0.27; bg.add(emb);
          for (var sbi = -1; sbi <= 1; sbi++) {
            var stk = new THREE.Mesh(new THREE.CylinderGeometry(0.005, 0.005, 0.20, 6), solidMat('braz_inc', 0x6a5234, 0.9, 0));
            stk.position.set(sbi * 0.04, 0.35, 0); stk.rotation.z = sbi * 0.08; bg.add(stk);
            var tip = new THREE.Mesh(new THREE.SphereGeometry(0.009, 6, 6), bEmber);
            tip.position.set(sbi * 0.048, 0.45, 0); bg.add(tip);
          }
          geomGroup.add(bg);
          bCount++;
        }
      }
      // ---- 深度美术建模精雕：《港诡实录 / 纸嫁衣》中式纸人、红布供桌香案、老式挂墙摆钟、残破霓虹灯牌、医院输液架与地铁吊环 ----
      if (world.rooms && world.rooms.length) {
        var darkWoodM = solidMat('prop_dwood', 0x2a1812, 0.78, 0.06);
        var altarClothM = solidMat('prop_altar', 0x7c1414, 0.88, 0.04);
        var goldTrimM = solidMat('prop_gold', 0xc49c44, 0.36, 0.78);
        var palePaperM = solidMat('prop_paper', 0xdcd6c4, 0.90, 0.0);
        var blushM = solidMat('prop_blush', 0xb82e2a, 0.82, 0.0);
        var inkM = solidMat('prop_ink', 0x0a0a0c, 0.92, 0.0);
        var chromeM = solidMat('prop_chrome', 0x9aa4aa, 0.28, 0.86);
        var flameDotM = new THREE.MeshBasicMaterial({ color: 0xffaa44 });

        // 1) 中式民俗纸人 & 红布供桌香案（殡仪馆 / 黄岗村 / 鬼街 / 凯撒酒店）
        if (curSceneId === 'funeral' || curSceneId === 'huanggang' || curSceneId === 'gujie' || curSceneId === 'hotel') {
          var effN = 0;
          for (var eri = 0; eri < world.rooms.length && effN < 3; eri++) {
            var erm = world.rooms[eri];
            if (!erm || erm.outdoor || (erm.x1 - erm.x0) < 4 || (erm.y1 - erm.y0) < 4) continue;
            var ex3 = (erm.x1 - 0.65) * WS, ez3 = (erm.y0 + 0.65) * WS;
            if (effN === 0) {
              // 红布供桌香案 + 牌位 + 一对红烛
              var shG = new THREE.Group(); shG.position.set(ex3, 0, ez3);
              var tbl = new THREE.Mesh(new THREE.BoxGeometry(0.96, 0.08, 0.44), darkWoodM); tbl.position.y = 0.76; shG.add(tbl);
              var cloth = new THREE.Mesh(new THREE.BoxGeometry(0.98, 0.56, 0.46), altarClothM); cloth.position.y = 0.46; shG.add(cloth);
              var trimB = new THREE.Mesh(new THREE.BoxGeometry(0.99, 0.04, 0.47), goldTrimM); trimB.position.y = 0.22; shG.add(trimB);
              for (var lxi = -1; lxi <= 1; lxi += 2) for (var lzi = -1; lzi <= 1; lzi += 2) {
                var tleg = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.74, 0.06), darkWoodM);
                tleg.position.set(lxi * 0.42, 0.37, lzi * 0.16); shG.add(tleg);
              }
              // 灵位牌位
              var tabB = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.05, 0.10), darkWoodM); tabB.position.set(0, 0.825, -0.06); shG.add(tabB);
              var tabP = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.36, 0.03), darkWoodM); tabP.position.set(0, 1.02, -0.06); shG.add(tabP);
              var tabG = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.26, 0.036), goldTrimM); tabG.position.set(0, 1.02, -0.06); shG.add(tabG);
              // 一对高脚红烛
              for (var csi = -1; csi <= 1; csi += 2) {
                var cBase = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.05, 0.06, 8), goldTrimM); cBase.position.set(csi * 0.30, 0.83, 0.04); shG.add(cBase);
                var cWax = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.02, 0.18, 8), altarClothM); cWax.position.set(csi * 0.30, 0.94, 0.04); shG.add(cWax);
                var cFlm = new THREE.Mesh(new THREE.SphereGeometry(0.018, 6, 6), flameDotM); cFlm.scale.set(0.7, 1.5, 0.7); cFlm.position.set(csi * 0.30, 1.05, 0.04); shG.add(cFlm);
              }
              geomGroup.add(shG);
            } else {
              // 3D 中式纸人（苍白纸面 + 红腮 + 漆黑纸眼 + 翠绿/暗红纸袍 + 僵直双臂）
              var peG = new THREE.Group(); peG.position.set(ex3, 0, ez3);
              peG.rotation.y = -Math.PI * 0.25 - effN * 0.5;
              var robeM = solidMat('pe_robe_' + effN, effN === 1 ? 0x204238 : 0x6e1a1c, 0.86, 0.0);
              var skirt = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.22, 0.74, 8), robeM); skirt.position.y = 0.38; peG.add(skirt);
              var upper = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.42, 0.14), robeM); upper.position.y = 0.92; peG.add(upper);
              var collar = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.08, 0.15), palePaperM); collar.position.y = 1.12; peG.add(collar);
              var pHead = new THREE.Mesh(new THREE.SphereGeometry(0.105, 10, 8), palePaperM); pHead.scale.set(0.92, 1.15, 0.86); pHead.position.y = 1.28; peG.add(pHead);
              var pHair = new THREE.Mesh(new THREE.SphereGeometry(0.11, 10, 8), inkM); pHair.scale.set(0.95, 0.75, 0.92); pHair.position.set(0, 1.33, -0.02); peG.add(pHair);
              for (var peS = -1; peS <= 1; peS += 2) {
                var pEye = new THREE.Mesh(new THREE.SphereGeometry(0.014, 6, 6), inkM); pEye.position.set(peS * 0.036, 1.29, 0.082); peG.add(pEye);
                var pChk = new THREE.Mesh(new THREE.SphereGeometry(0.022, 6, 6), blushM); pChk.scale.set(1, 0.8, 0.4); pChk.position.set(peS * 0.052, 1.255, 0.078); peG.add(pChk);
                var pArm = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.38, 0.07), robeM); pArm.position.set(peS * 0.20, 0.86, 0.05); pArm.rotation.z = peS * 0.22; pArm.rotation.x = -0.35; peG.add(pArm);
              }
              var pMouth = new THREE.Mesh(new THREE.BoxGeometry(0.034, 0.012, 0.01), blushM); pMouth.position.set(0, 1.225, 0.088); peG.add(pMouth);
              geomGroup.add(peG);
            }
            effN++;
          }
        }

        // 2) 老式立式/挂墙摆钟（酒店 / 小区 / 中学 / 七中 / 商场 —— 带实时摆动黄铜钟摆！）
        if (curSceneId === 'hotel' || curSceneId === 'community' || curSceneId === 'school' || curSceneId === 'qizhong' || curSceneId === 'mall') {
          var clkN = 0;
          for (var cki = 0; cki < world.rooms.length && clkN < 2; cki++) {
            var crm = world.rooms[cki];
            if (!crm || crm.outdoor || (crm.x1 - crm.x0) < 4) continue;
            var clx = (crm.x0 + 0.55) * WS, clz = (crm.y1 - 0.55) * WS;
            var cg = new THREE.Group(); cg.position.set(clx, 0, clz); cg.rotation.y = Math.PI * 0.25;
            var cBody = new THREE.Mesh(new THREE.BoxGeometry(0.42, 1.72, 0.26), darkWoodM); cBody.position.y = 0.86; cg.add(cBody);
            var cTop = new THREE.Mesh(new THREE.BoxGeometry(0.48, 0.14, 0.30), darkWoodM); cTop.position.y = 1.76; cg.add(cTop);
            var cDial = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.14, 0.02, 16), palePaperM); cDial.rotation.x = Math.PI / 2; cDial.position.set(0, 1.48, 0.132); cg.add(cDial);
            var cRim = new THREE.Mesh(new THREE.TorusGeometry(0.145, 0.014, 6, 16), goldTrimM); cRim.position.set(0, 1.48, 0.142); cg.add(cRim);
            var hHand = new THREE.Mesh(new THREE.BoxGeometry(0.014, 0.08, 0.01), inkM); hHand.position.set(0, 1.51, 0.146); hHand.rotation.z = -0.7; cg.add(hHand);
            var mHand = new THREE.Mesh(new THREE.BoxGeometry(0.010, 0.11, 0.01), inkM); mHand.position.set(0.03, 1.48, 0.148); mHand.rotation.z = 1.1; cg.add(mHand);
            // 摆动钟摆
            var pPivot = new THREE.Group(); pPivot.position.set(0, 1.24, 0.135);
            var pRod = new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.008, 0.44, 6), goldTrimM); pRod.position.y = -0.22; pPivot.add(pRod);
            var pBob = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.055, 0.018, 12), goldTrimM); pBob.rotation.x = Math.PI / 2; pBob.position.y = -0.45; pPivot.add(pBob);
            cg.add(pPivot);
            animProps.push({ kind: 'pendulum', obj: pPivot, ph: clkN * 1.9 });
            geomGroup.add(cg);
            clkN++;
          }
        }

        // 3) 港风残破闪烁霓虹灯管招牌（鬼街 / 商场 / 酒店 / 地铁）
        if (curSceneId === 'gujie' || curSceneId === 'mall' || curSceneId === 'hotel' || curSceneId === 'subway') {
          var neoCol = (curSceneId === 'subway') ? 0x38b6d4 : (curSceneId === 'mall' ? 0x3ad698 : 0xe82c28);
          var neoN = 0;
          for (var nri = 0; nri < world.rooms.length && neoN < 3; nri++) {
            var nrm = world.rooms[nri];
            if (!nrm || nrm.outdoor || (nrm.x1 - nrm.x0) < 5) continue;
            var nx3 = ((nrm.x0 + nrm.x1 + 1) * 0.5) * WS, nz3 = (nrm.y0 + 0.45) * WS;
            var ng = new THREE.Group(); ng.position.set(nx3, WALL_H - 0.52, nz3);
            var nBack = new THREE.Mesh(new THREE.BoxGeometry(1.14, 0.34, 0.04), solidMat('neo_bg', 0x161214, 0.7, 0.4)); ng.add(nBack);
            var nMat = new THREE.MeshBasicMaterial({ color: neoCol });
            var nTop = new THREE.Mesh(new THREE.BoxGeometry(1.08, 0.025, 0.055), nMat); nTop.position.y = 0.14; ng.add(nTop);
            var nBot = new THREE.Mesh(new THREE.BoxGeometry(1.08, 0.025, 0.055), nMat); nBot.position.y = -0.14; ng.add(nBot);
            var nL = new THREE.Mesh(new THREE.BoxGeometry(0.025, 0.28, 0.055), nMat); nL.position.x = -0.53; ng.add(nL);
            var nR = new THREE.Mesh(new THREE.BoxGeometry(0.025, 0.28, 0.055), nMat); nR.position.x = 0.53; ng.add(nR);
            animProps.push({ kind: 'neon', mat: nMat, hex: neoCol, ph: neoN * 2.3 });
            geomGroup.add(ng);
            neoN++;
          }
        }

        // 4) 医院输液架（城郊旧医院）
        if (curSceneId === 'hospital') {
          var ivN = 0;
          for (var hri = 0; hri < world.rooms.length && ivN < 4; hri++) {
            var hrm = world.rooms[hri];
            if (!hrm || hrm.outdoor || (hrm.x1 - hrm.x0) < 3) continue;
            var ivx = (hrm.x0 + 0.8) * WS, ivz = (hrm.y0 + 0.8) * WS;
            var ivG = new THREE.Group(); ivG.position.set(ivx, 0, ivz);
            var ivBase = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.24, 0.03, 10), chromeM); ivBase.position.y = 0.04; ivG.add(ivBase);
            var ivPole = new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.018, 1.62, 8), chromeM); ivPole.position.y = 0.84; ivG.add(ivPole);
            var ivCross = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.016, 0.016), chromeM); ivCross.position.y = 1.62; ivG.add(ivCross);
            var ivBag = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.16, 0.035), solidMat('iv_bag', 0xb8d4cc, 0.35, 0.05)); ivBag.position.set(0.10, 1.48, 0); ivG.add(ivBag);
            geomGroup.add(ivG);
            ivN++;
          }
        }

        // 5) 地铁悬垂吊环拉手（废弃地铁站 —— 微风晃动）
        if (curSceneId === 'subway') {
          var strapM = solidMat('sub_strap', 0x363c40, 0.85, 0.1);
          var ringM = solidMat('sub_ring', 0xb8c0c4, 0.52, 0.25);
          for (var sui = 0; sui < Math.min(8, lampPos.length); sui++) {
            var slp = lampPos[sui];
            var sg2 = new THREE.Group(); sg2.position.set(slp.x + 0.35, WALL_H - 0.12, slp.z);
            var stp = new THREE.Mesh(new THREE.BoxGeometry(0.025, 0.42, 0.012), strapM); stp.position.y = -0.21; sg2.add(stp);
            var rng = new THREE.Mesh(new THREE.TorusGeometry(0.075, 0.014, 6, 12), ringM); rng.position.y = -0.48; sg2.add(rng);
            animProps.push({ kind: 'strap', obj: sg2, ph: sui * 0.9 });
            geomGroup.add(sg2);
          }
        }
      }
    }
  }

  // 装饰：贴花（地毯/水洼/血迹/纸屑/拖痕）与小件（长椅/垃圾桶/立牌/盆栽）
  function addDecor(e) {
    var cx = e.x / TP, cz = e.y / TP, rot = e.rot || 0;
    switch (e.deco) {
      case 'lamp': lampPos.push({ x: cx, z: cz }); return;
      case 'rug': case 'puddle': case 'blood': case 'papers': case 'bloodtrail': case 'glass': case 'tape': {
        if (!TX) return;
        var size = { rug: [0.95, 0.62], puddle: [0.72, 0.58], blood: [0.85, 0.62], papers: [0.62, 0.5], bloodtrail: [1.05, 0.42], glass: [0.5, 0.4], tape: [0.95, 0.28] }[e.deco];
        var m = new THREE.Mesh(new THREE.PlaneGeometry(size[0], size[1]), decalTex(e.deco));
        m.rotation.x = -Math.PI / 2; m.rotation.z = rot;
        m.position.set(cx, 0.012 + (e.deco === 'puddle' || e.deco === 'blood' ? 0.002 : 0), cz);
        geomGroup.add(m);
        return;
      }
      case 'bench': {
        var b = new THREE.Mesh(new THREE.BoxGeometry(0.92, 0.16, 0.3), solidMat('bench', 0x4a3a26, 0.8, 0));
        b.rotation.y = rot; b.position.set(cx, 0.2, cz); b.castShadow = true; geomGroup.add(b);
        var legMat = solidMat('iron', 0x22262a, 0.5, 0.5);
        for (var s1 = -1; s1 <= 1; s1 += 2) { var lg = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.2, 0.26), legMat); lg.rotation.y = rot; lg.position.set(cx + Math.cos(rot) * s1 * 0.36, 0.1, cz - Math.sin(rot) * s1 * 0.36); geomGroup.add(lg); }
        var back = new THREE.Mesh(new THREE.BoxGeometry(0.92, 0.24, 0.05), solidMat('bench', 0x4a3a26, 0.8, 0));
        back.rotation.y = rot; back.position.set(cx - Math.sin(rot) * 0.14, 0.42, cz - Math.cos(rot) * 0.14); geomGroup.add(back);
        return;
      }
      case 'trash': {
        var tr = new THREE.Mesh(new THREE.CylinderGeometry(0.13, 0.11, 0.36, 10), solidMat('trash', 0x2e3538, 0.55, 0.5));
        tr.position.set(cx, 0.18, cz); tr.castShadow = true; geomGroup.add(tr);
        var lid = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.14, 0.03, 10), solidMat('iron', 0x22262a, 0.5, 0.5));
        lid.position.set(cx, 0.37, cz); geomGroup.add(lid);
        return;
      }
      case 'sign': {
        var sg = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.52, 0.04), solidMat('sign', 0xb9ab84, 0.7, 0.05));
        sg.rotation.y = rot; sg.position.set(cx, 0.32, cz); sg.castShadow = true; geomGroup.add(sg);
        var sb = new THREE.Mesh(new THREE.BoxGeometry(0.38, 0.05, 0.3), solidMat('iron', 0x22262a, 0.5, 0.5));
        sb.rotation.y = rot; sb.position.set(cx, 0.03, cz); geomGroup.add(sb);
        return;
      }
      case 'plant': {
        var pot = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.1, 0.24, 10), solidMat('pot', 0x4a3a30, 0.85, 0));
        pot.position.set(cx, 0.12, cz); pot.castShadow = true; geomGroup.add(pot);
        var leaf = solidMat('leaf', 0x24331f, 0.9, 0);
        for (var q = 0; q < 3; q++) {
          var bl = new THREE.Mesh(new THREE.IcosahedronGeometry(0.16 + q * 0.03, 0), leaf);
          bl.position.set(cx + (q - 1) * 0.09, 0.42 + q * 0.07, cz + (q % 2 ? 0.05 : -0.04)); geomGroup.add(bl);
        }
        return;
      }
      default: return;
    }
  }

  // 载入遮罩（贴图是现场画的，1~2 秒；分片生成并显示进度）
  function loadEl() {
    if (loadEl.el) return loadEl.el;
    var d = document.createElement('div');
    d.id = 'gl-load';
    d.style.cssText = 'position:absolute;inset:0;z-index:40;background:radial-gradient(ellipse at 50% 45%,#171a17 0%,#070908 70%);display:none;align-items:center;justify-content:center;flex-direction:column;gap:14px;font-family:"Songti SC","SimSun",serif;color:#cfc4a4;letter-spacing:.14em';
    d.innerHTML = '<div style="font-size:13px;opacity:.72">国际刑警总部 · 封锁区重建中</div><div style="font-size:22px;color:#e7dcc0" data-scene-title>正在介入现场…</div><div style="width:280px;height:3px;background:rgba(255,255,255,.09);overflow:hidden"><i style="display:block;height:100%;width:0%;background:linear-gradient(90deg,#9c8a58,#e6d6a4);transition:width .1s linear"></i></div><div style="font-size:11px;opacity:.5;letter-spacing:.28em">构建场景建筑 · 布置陈设 · 校准灵异信号</div>';
    (document.getElementById('app') || document.body).appendChild(d);
    loadEl.el = d;
    return d;
  }
  function showLoad(on, frac, title) {
    var d = loadEl();
    if (!on) { d.style.display = 'none'; return; }
    d.style.display = 'flex';
    if (title) { var tt = d.querySelector('[data-scene-title]'); if (tt) tt.textContent = title; }
    var bar = d.querySelector('i'); if (bar) bar.style.width = Math.round(Math.max(0, Math.min(1, frac || 0)) * 100) + '%';
  }
  function collectTasks(world, ents) {
    var tasks = [], seenW = {}, seenT = {}, seenF = {}, seenD = {};
    var grid = world.grid, tm = world.themeMap, W = MR.WORLD.W, H = MR.WORLD.H;
    var millL = false, ri;
    for (ri = 0; ri < world.rooms.length; ri++) if (world.rooms[ri].theme === 'loom') { millL = true; break; }
    for (var y = 0; y < H; y++) for (var x = 0; x < W; x++) {
      if (grid[y][x] !== 1) continue;
      var th = (tm[y] && tm[y][x]) || '';
      var wid = lib.themeWall(th, millL);
      if (!seenW[wid]) { seenW[wid] = 1; (function (id) { tasks.push(function () { TX.wall(id); }); tasks.push(function () { if (TX.wallUpper) TX.wallUpper(id); }); })(wid); }
      if (!seenT[th]) { seenT[th] = 1; (function (t2) { tasks.push(function () { TX.floor(t2, millL); }); })(th); }
    }
    tasks.push(function () { TX.ceil(millL); });
    for (var i = 0; i < ents.length; i++) {
      var e = ents[i]; if (!e) continue;
      var fk = e.solid ? isFurn(e.kind) : 0;
      if (fk && !seenF[fk]) { seenF[fk] = 1; (function (id) { tasks.push(function () { TX.furn(id, 'face'); }); tasks.push(function () { TX.furn(id, 'side'); }); tasks.push(function () { TX.furn(id, 'top'); }); })(fk); }
      if (e.kind === 'door' && !seenD.door) { seenD.door = 1; tasks.push(function () { TX.door(30, 'face'); TX.door(30, 'side'); }); }
      if (e.kind === 'decor' && e.deco && { rug: 1, puddle: 1, blood: 1, papers: 1, bloodtrail: 1, glass: 1, tape: 1 }[e.deco] && !seenD[e.deco]) {
        seenD[e.deco] = 1; (function (k) { tasks.push(function () { TX.decal(k); }); })(e.deco);
      }
    }
    tasks.push(function () { TX.lampOff(); });
    tasks.push(function () { TX.glow(); });
    for (var pi = 0; pi < 6; pi++) (function (k) { tasks.push(function () { TX.poster(k, millL); }); })(pi);
    return tasks;
  }
  function setWorld(world, ents) {
    if (!available) return;
    if (!init()) return;
    lib = MR.FP.getLib();
    TX = MR.FP3DTEX || null;
    worldRef = world; entsRef = ents;
    var seq = ++warmSeq;
    ready = false;
    if (!TX || !TX.wall) { buildWorld(world, ents); ready = true; return; }
    var tasks = collectTasks(world, ents);
    var loadTitle = world && world.sceneName ? ('封锁现场 · ' + world.sceneName) : '正在介入现场…';
    showLoad(true, 0, loadTitle);
    var ti = 0;
    function stepFn() {
      if (seq !== warmSeq) return;
      var t0 = performance.now();
      while (ti < tasks.length && performance.now() - t0 < 10) { try { tasks[ti](); } catch (e) {} ti++; }
      showLoad(true, tasks.length ? ti / tasks.length : 1);
      if (ti < tasks.length) { setTimeout(stepFn, 0); return; }
      try { buildWorld(world, ents); } catch (e) { console.warn('buildWorld', e); }
      ready = true;
      setTimeout(function () { if (seq === warmSeq) showLoad(false); }, 60);
    }
    setTimeout(stepFn, 24);
  }

  function init() {
    if (renderer) return true;
    try {
      glCanvas = document.getElementById('gl');
      if (!glCanvas) return false;
      renderer = new THREE.WebGLRenderer({ canvas: glCanvas, antialias: true, alpha: false });
      // 高清自适应渲染分辨率（在 1080p/2K/Retina 屏上提升至 ~1440×810，彻底告别 540p 拉伸发糊）
      var dpr = set.quality === 0 ? 1 : Math.min(Math.max(window.devicePixelRatio || 1.5, 1.4), 1.65);
      var rw = Math.round(VW * dpr), rh = Math.round(VH * dpr);
      renderer.setPixelRatio(1);
      renderer.setSize(rw, rh, false);
      if (renderer.outputEncoding !== undefined && THREE.sRGBEncoding !== undefined) renderer.outputEncoding = THREE.sRGBEncoding;
      maxAniso = Math.min(8, (renderer.capabilities && renderer.capabilities.getMaxAnisotropy) ? renderer.capabilities.getMaxAnisotropy() : 4);
      if (MR.FP3DPOST) { try { post = MR.FP3DPOST.create(renderer, THREE, rw, rh); } catch (e) { console.warn('post init failed', e); post = null; } }
      // 手电投影：只让手电投影（家具 / 门 / 小件会在地上拖一道影子）
      try {
        renderer.shadowMap.enabled = true;
        renderer.shadowMap.type = THREE.PCFSoftShadowMap || THREE.PCFShadowMap;
      } catch (e) { renderer.shadowMap.enabled = false; }
      scene = new THREE.Scene();
      scene.background = new THREE.Color(0x04060a);
      scene.fog = new THREE.FogExp2(0x04060a, 0.05);
      // 程序化暗夜环境反射贴图（港诡阴绿顶光 + 纸嫁衣朱红灯笼侧映）
      try {
        var ec2 = mk(128, 64), ex2 = ec2.getContext('2d');
        var eg2 = ex2.createLinearGradient(0, 0, 0, 64);
        eg2.addColorStop(0.0, '#1e3630');
        eg2.addColorStop(0.28, '#142220');
        eg2.addColorStop(0.50, '#3a1c18');
        eg2.addColorStop(0.70, '#0e1312');
        eg2.addColorStop(1.0, '#050706');
        ex2.fillStyle = eg2; ex2.fillRect(0, 0, 128, 64);
        ex2.fillStyle = 'rgba(170,242,216,0.68)'; ex2.fillRect(14, 6, 26, 4); ex2.fillRect(78, 6, 26, 4);
        ex2.fillStyle = 'rgba(235,88,68,0.52)'; ex2.fillRect(46, 28, 20, 6);
        var envTex = new THREE.CanvasTexture(ec2);
        envTex.mapping = THREE.EquirectangularReflectionMapping;
        if (THREE.sRGBEncoding !== undefined) envTex.encoding = THREE.sRGBEncoding;
        if (THREE.PMREMGenerator) {
          var pm = new THREE.PMREMGenerator(renderer);
          scene.environment = pm.fromEquirectangular(envTex).texture;
          pm.dispose(); envTex.dispose();
        } else {
          scene.environment = envTex;
        }
      } catch (e) {}
      ghostLight = new THREE.PointLight(0xaa2824, 0, 4.6, 1.8);
      scene.add(ghostLight);
      camera = new THREE.PerspectiveCamera(74, VW / VH, 0.06, 90);
      camera.rotation.order = 'YXZ';
      scene.add(camera);
      amb = new THREE.AmbientLight(0xffffff, 1); scene.add(amb);
      hemi = new THREE.HemisphereLight(0x39424d, 0x1a1612, 0.3); scene.add(hemi);
      dayLight = new THREE.DirectionalLight(0xdfe8dc, 0); scene.add(dayLight); scene.add(dayLight.target);
      spot = new THREE.SpotLight(0xfff0d4, 2.3, 24, 0.62, 0.62, 1.15);
      spot.position.set(0.10, -0.10, -0.54);
      spot.target.position.set(0, 0, -2.0);
      camera.add(spot); camera.add(spot.target);
      if (renderer.shadowMap.enabled) {
        spot.castShadow = true;
        spot.shadow.mapSize.set(1024, 1024);
        spot.shadow.camera.near = 0.25; spot.shadow.camera.far = 19;
        spot.shadow.bias = -0.0022;
      }
      // 手电的补光（置于双手之前，避免贴脸 1/r² 强光把第一人称手部与柴刀过曝冲白）
      spotFill = new THREE.SpotLight(0xffe6c2, 0.34, 16, 1.05, 0.9, 1.35);
      spotFill.position.set(0.05, -0.06, -0.50);
      spotFill.target.position.set(0, -0.04, -2.0);
      camera.add(spotFill); camera.add(spotFill.target);
      // 眼睛适应：离自己两步内总还能看见一点（对应 2.5D 版的 nearR 补光）
      nearLight = new THREE.PointLight(0xb6c0cc, 0.5, 3.4, 1.7); nearLight.position.set(0, 0.12, 0); camera.add(nearLight);
      _tmpV = new THREE.Vector3();
      // 手电光柱：加色锥体，挂在相机上（随 flashK 亮灭）
      try {
        var coneGeo = new THREE.ConeGeometry(2.3, 6.0, 26, 1, true);
        coneGeo.translate(0, -3.0, 0);
        coneGeo.rotateX(Math.PI / 2);
        coneMat = new THREE.ShaderMaterial({
          uniforms: { uK: { value: 0 }, uTime: { value: 0 } },
          vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
          fragmentShader: 'varying vec2 vUv; uniform float uK; uniform float uTime; void main(){ float a = pow(vUv.y, 2.4) * uK * (0.62 + 0.38 * sin(vUv.x * 62.8 + uTime * 2.3)); gl_FragColor = vec4(vec3(1.0, 0.93, 0.80) * a, 1.0); }',
          transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, fog: false
        });
        coneMesh = new THREE.Mesh(coneGeo, coneMat);
        coneMesh.position.set(0.1, -0.1, 0.02);
        coneMesh.frustumCulled = false;
        coneMesh.renderOrder = 5;
        camera.add(coneMesh);
      } catch (e) { coneMesh = null; }
      // 光里的浮尘：世界空间里固定的小颗粒，围着相机取模循环；只在手电光锥 / 烛光附近显出来
      try {
        var DN = 520, dpos = new Float32Array(DN * 3), dseed = new Float32Array(DN * 2);
        for (var di = 0; di < DN; di++) {
          dpos[di * 3] = Math.random(); dpos[di * 3 + 1] = Math.random(); dpos[di * 3 + 2] = Math.random();
          dseed[di * 2] = Math.random(); dseed[di * 2 + 1] = Math.random();
        }
        var dgeo = new THREE.BufferGeometry();
        dgeo.setAttribute('position', new THREE.Float32BufferAttribute(dpos, 3));
        dgeo.setAttribute('aSeed', new THREE.Float32BufferAttribute(dseed, 2));
        dustMat = new THREE.ShaderMaterial({
          uniforms: { uTime: { value: 0 }, uCam: { value: new THREE.Vector3() }, uFwd: { value: new THREE.Vector3() }, uFlash: { value: 0 }, uCandle: { value: 0 }, uProj: { value: 360 } },
          vertexShader: [
            'attribute vec2 aSeed;',
            'uniform float uTime, uProj, uFlash, uCandle;',
            'uniform vec3 uCam, uFwd;',
            'varying float vI;',
            'void main(){',
            '  vec3 box = vec3(9.0, 3.2, 10.0);',
            '  vec3 p = position * box;',
            '  p.x += sin(uTime * 0.33 + aSeed.x * 41.0) * 0.10 + uTime * 0.04 * (aSeed.y - 0.5);',
            '  p.y += sin(uTime * 0.27 + aSeed.y * 57.0) * 0.07 + uTime * 0.03 * (aSeed.x - 0.5);',
            '  p.z += cos(uTime * 0.21 + aSeed.x * 23.0) * 0.10;',
            '  vec3 rel = mod(p - uCam, box) - box * 0.5;',
            '  vec3 wp = uCam + rel;',
            '  float dist = length(rel);',
            '  vec3 dn = rel / max(dist, 0.001);',
            '  float beam = smoothstep(0.78, 0.985, dot(dn, uFwd)) * smoothstep(11.0, 2.0, dist);',
            '  float nearF = smoothstep(0.18, 0.6, dist);',
            '  vI = (beam * uFlash * 1.0 + 0.16 * nearF + uCandle * 0.55 * (1.0 - smoothstep(0.4, 2.2, dist))) * nearF;',
            '  vec4 mv = viewMatrix * vec4(wp, 1.0);',
            '  gl_Position = projectionMatrix * mv;',
            '  gl_PointSize = clamp((0.9 + aSeed.y * 1.9) * uProj / max(dist, 0.3) * 0.012, 1.0, 6.0);',
            '}'
          ].join('\n'),
          fragmentShader: [
            'varying float vI;',
            'void main(){',
            '  float a = smoothstep(0.5, 0.08, length(gl_PointCoord - 0.5));',
            '  float k = a * vI;',
            '  if (k < 0.002) discard;',
            '  gl_FragColor = vec4(vec3(1.0, 0.94, 0.82) * k, 1.0);',
            '}'
          ].join('\n'),
          transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, depthTest: true, fog: false
        });
        dustPts = new THREE.Points(dgeo, dustMat);
        dustPts.frustumCulled = false;
        dustPts.renderOrder = 6;
        scene.add(dustPts);
      } catch (e) { dustPts = null; }
      // 3D 飘落冥纸 / 纸钱粒子（《纸嫁衣 / 港诡实录》核心中式民俗氛围：黄纸漫天缓落，鬼域或民俗场景更浓）
      try {
        var JN = 150, jpos = new Float32Array(JN * 3), jseed = new Float32Array(JN * 2);
        for (var ji = 0; ji < JN; ji++) {
          jpos[ji * 3] = Math.random(); jpos[ji * 3 + 1] = Math.random(); jpos[ji * 3 + 2] = Math.random();
          jseed[ji * 2] = Math.random(); jseed[ji * 2 + 1] = Math.random();
        }
        var jgeo = new THREE.BufferGeometry();
        jgeo.setAttribute('position', new THREE.Float32BufferAttribute(jpos, 3));
        jgeo.setAttribute('aSeed', new THREE.Float32BufferAttribute(jseed, 2));
        jossMat = new THREE.ShaderMaterial({
          uniforms: {
            uTime: { value: 0 }, uCam: { value: new THREE.Vector3() }, uDensity: { value: 0.3 }, uEye: { value: 0 }, uProj: { value: 360 },
            uDomK: { value: 0 }, uDomCol: { value: new THREE.Vector3(0.84, 0.72, 0.44) }, uDomShape: { value: 0 }
          },
          vertexShader: [
            'attribute vec2 aSeed;',
            'uniform float uTime, uProj, uDensity, uEye, uDomK, uDomShape;',
            'uniform vec3 uCam;',
            'varying float vA, vRot, vKind;',
            'void main(){',
            '  vec3 box = vec3(11.0, 3.0, 11.0);',
            '  vec3 p = position * box;',
            '  float rise = step(0.5, uDomShape) * step(uDomShape, 1.5) * uDomK;',
            '  p.x += sin(uTime * (0.55 + aSeed.x * 0.6) + aSeed.y * 31.0) * (0.42 + uDomK * 0.22);',
            '  p.y += mix(-uTime * (0.18 + aSeed.y * 0.22), uTime * (0.24 + aSeed.y * 0.26), rise);',
            '  p.z += cos(uTime * (0.48 + aSeed.y * 0.5) + aSeed.x * 27.0) * (0.42 + uDomK * 0.22);',
            '  vec3 rel = mod(p - uCam, box) - box * 0.5;',
            '  vec3 wp = uCam + rel;',
            '  float dist = length(rel);',
            '  float show = step(aSeed.x, uDensity);',
            '  vA = show * smoothstep(9.5, 1.8, dist) * smoothstep(0.35, 0.9, dist);',
            '  vRot = uTime * (1.2 + aSeed.y * 2.1) + aSeed.x * 6.28;',
            '  vKind = aSeed.y;',
            '  vec4 mv = viewMatrix * vec4(wp, 1.0);',
            '  gl_Position = projectionMatrix * mv;',
            '  float sz = (3.2 + aSeed.y * 3.8) * (1.0 + step(2.5, uDomShape) * uDomK * 0.85);',
            '  gl_PointSize = clamp(sz * uProj / max(dist, 0.4) * 0.015, 2.0, 18.0) * show;',
            '}'
          ].join('\n'),
          fragmentShader: [
            'varying float vA, vRot, vKind;',
            'uniform float uEye, uDomK, uDomShape;',
            'uniform vec3 uDomCol;',
            'void main(){',
            '  if (vA < 0.01) discard;',
            '  vec2 uv = gl_PointCoord - 0.5;',
            '  float c = cos(vRot), s = sin(vRot);',
            '  vec2 ruv = vec2(uv.x * c - uv.y * s, uv.x * s + uv.y * c);',
            '  float alpha = 0.62;',
            '  if (uDomK > 0.25 && uDomShape > 2.5) {',
            '    float d = length(uv);',
            '    alpha = smoothstep(0.5, 0.05, d) * 0.44;',
            '    if (alpha < 0.02) discard;',
            '  } else if (uDomK > 0.25 && uDomShape > 1.5) {',
            '    float dia = step(abs(ruv.x) * 1.45 + abs(ruv.y) * 0.85, 0.36);',
            '    if (dia < 0.5) discard;',
            '    alpha = 0.78;',
            '  } else if (uDomK > 0.25 && uDomShape > 0.5) {',
            '    float d = length(uv);',
            '    alpha = smoothstep(0.45, 0.04, d) * 0.86;',
            '    if (alpha < 0.03) discard;',
            '  } else {',
            '    float rect = step(abs(ruv.x), 0.36) * step(abs(ruv.y), 0.24);',
            '    float hole = 1.0 - step(abs(ruv.x), 0.11) * step(abs(ruv.y), 0.09);',
            '    float shape = rect * mix(1.0, hole, step(0.45, vKind));',
            '    if (shape < 0.5) discard;',
            '  }',
            '  vec3 paper = mix(vec3(0.84, 0.72, 0.44), vec3(0.92, 0.88, 0.78), step(0.75, vKind));',
            '  paper = mix(paper, uDomCol, uDomK * 0.88);',
            '  paper = mix(paper, vec3(0.95, 0.34, 0.26), uEye * 0.65);',
            '  gl_FragColor = vec4(paper, vA * alpha);',
            '}'
          ].join('\n'),
          transparent: true, depthWrite: false, depthTest: true, fog: false
        });
        jossPts = new THREE.Points(jgeo, jossMat);
        jossPts.frustumCulled = false;
        jossPts.renderOrder = 7;
        scene.add(jossPts);
      } catch (e) { jossPts = null; }
      candleLight = new THREE.PointLight(0x5aff9c, 0, 6.2, 1.5); scene.add(candleLight);
      for (var i = 0; i < 9; i++) { var pl = new THREE.PointLight(0xffd9a0, 0, 9.6, 1.65); scene.add(pl); lampPool.push(pl); }
      // ---------- 第一人称手部（雕塑级关节手指 + PBR 微光材质 + 全部 12 种灵异道具模型）----------
      try {
        vmGrp = new THREE.Group();
        camera.add(vmGrp);
        // 镜头柔光：只轻扫近处双手与手持法器，让黄金盒/铜镜/柴刀/红蜡呈现真实 3D 体积感与金属高光而不爆白
        vmLight = new THREE.PointLight(0xd8ccb4, 0.34, 1.35, 2.0);
        vmLight.position.set(0.06, 0.14, -0.14);
        camera.add(vmLight);
        function vmMat(col, rough, metal, emis, emisI) {
          return new THREE.MeshStandardMaterial({
            color: col,
            roughness: rough == null ? 0.78 : rough,
            metalness: metal || 0,
            emissive: emis == null ? col : emis,
            emissiveIntensity: (emisI == null ? 0.22 : emisI) * 0.32
          });
        }
        var skinM = vmMat(0x523c2c, 0.74, 0.03, 0x261a12, 0.20);
        var clothMicro = (MR.FP3DTEX && MR.FP3DTEX.microTex) ? texLin(MR.FP3DTEX.microTex('cloth'), 2) : null;
        var metalMicro = (MR.FP3DTEX && MR.FP3DTEX.microTex) ? texLin(MR.FP3DTEX.microTex('metal'), 2) : null;
        var sleeveM = vmMat(0x161a1e, 0.88, 0.04, 0x080a0c, 0.18);
        if (clothMicro) { sleeveM.bumpMap = clothMicro; sleeveM.bumpScale = 0.012; }
        var cuffM = vmMat(0x282d32, 0.82, 0.06, 0x101316, 0.18);
        if (clothMicro) { cuffM.bumpMap = clothMicro; cuffM.bumpScale = 0.010; }
        var metalM = vmMat(0x1c2126, 0.34, 0.78, 0x0a0d10, 0.14);
        if (metalMicro) { metalM.bumpMap = metalMicro; metalM.bumpScale = 0.008; }
        var steelM = vmMat(0x5a636a, 0.38, 0.84, 0x242a2e, 0.16);
        if (metalMicro) { steelM.bumpMap = metalMicro; steelM.bumpScale = 0.010; }
        function vmMesh(geo, mat, x, y, z) { var m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); m.frustumCulled = false; return m; }
        // 写实关节手部（修正 Three.js 右手系：rotX=+PI/2 时 top=+Z 靠肩、bottom=-Z 靠腕，小臂从屏幕下角自然斜伸向前）
        // mode: 'vert' 竖握（柴刀/红鬼烛/白鬼烛/鬼镜/符/香） | 'horiz' 水平前指（手电/棺材钉） | 'palm' 托举（黄金盒/八音盒/人皮纸/铜钱/血衣）
        function addArticulatedHand(parent, side, mode) {
          var s = side || 1; // 1 = 右手, -1 = 左手
          var m = mode || 'horiz';
          // 小臂风衣袖（宽端 top=+Z 靠肘、窄端 bottom=-Z 靠腕，rotX=+PI/2+0.26、rotY=+s*0.22 让肘部自然落向屏幕底角、腕端无缝接掌）
          var arm = vmMesh(new THREE.CylinderGeometry(0.048, 0.034, 0.36, 12), sleeveM, s * 0.052, -0.102, 0.19);
          arm.rotation.set(Math.PI / 2 + 0.26, s * 0.22, 0);
          parent.add(arm);
          // 卷边袖口（紧贴手腕）
          var cuff = vmMesh(new THREE.CylinderGeometry(0.038, 0.035, 0.042, 12), cuffM, s * 0.016, -0.054, 0.032);
          cuff.rotation.set(Math.PI / 2 + 0.22, s * 0.18, 0);
          parent.add(cuff);
          if (m === 'vert') {
            // 竖握拳头：手掌立在器身外侧，四根手指水平横扣在器身正面，拇指从内侧顶住
            parent.add(vmMesh(new THREE.BoxGeometry(0.044, 0.072, 0.068), skinM, s * 0.022, -0.022, -0.008));
            for (var fi = 0; fi < 4; fi++) {
              var fy = 0.008 - fi * 0.0175;
              var fn = vmMesh(new THREE.CylinderGeometry(0.0085, 0.008, 0.054, 8), skinM, 0, fy, -0.034);
              fn.rotation.z = Math.PI / 2;
              parent.add(fn);
            }
            var thV = vmMesh(new THREE.CylinderGeometry(0.0095, 0.011, 0.048, 8), skinM, -s * 0.024, 0.016, -0.014);
            thV.rotation.set(-0.35, 0, -s * 0.42);
            parent.add(thV);
          } else if (m === 'palm') {
            // 托举手掌：掌心朝上托在器物底部
            parent.add(vmMesh(new THREE.BoxGeometry(0.078, 0.032, 0.086), skinM, 0, -0.042, -0.038));
            for (var pi = 0; pi < 4; pi++) {
              var px2 = -0.024 + pi * 0.016;
              var pf = vmMesh(new THREE.CylinderGeometry(0.0075, 0.0085, 0.048, 7), skinM, px2, -0.034, -0.095);
              pf.rotation.x = Math.PI / 2 - 0.25;
              parent.add(pf);
            }
            var thP = vmMesh(new THREE.CylinderGeometry(0.009, 0.010, 0.046, 7), skinM, -s * 0.042, -0.026, -0.042);
            thP.rotation.set(Math.PI / 2 - 0.2, 0, -s * 0.45);
            parent.add(thP);
          } else {
            // 水平握持（手电/棺材钉）：手掌托住筒身，四指绕侧向上扣紧
            parent.add(vmMesh(new THREE.BoxGeometry(0.062, 0.048, 0.084), skinM, s * 0.006, -0.032, -0.012));
            for (var hi = 0; hi < 4; hi++) {
              var hz = -0.046 + hi * 0.017;
              var hf = vmMesh(new THREE.CylinderGeometry(0.0082, 0.009, 0.050, 7), skinM, -s * 0.022, -0.014, hz);
              hf.rotation.z = -s * 0.42;
              parent.add(hf);
            }
            var thH = vmMesh(new THREE.CylinderGeometry(0.0095, 0.011, 0.050, 7), skinM, s * 0.028, 0.002, -0.022);
            thH.rotation.set(Math.PI / 2 - 0.35, 0, s * 0.38);
            parent.add(thH);
          }
        }
        // —— 右手：战术手电（防滑筒身 + 朝前扩口灯头 + 暖光反光碗）——
        vmTorch = new THREE.Group();
        vmTorch.position.set(0.27, -0.245, -0.44); vmTorch.rotation.set(0.04, -0.18, -0.04); vmTorch.scale.set(0.84, 0.84, 0.84);
        vmArmR = new THREE.Group();
        addArticulatedHand(vmArmR, 1, 'horiz');
        var torchBody = vmMesh(new THREE.CylinderGeometry(0.023, 0.026, 0.17, 14), metalM, 0.0, -0.002, -0.075); torchBody.rotation.x = Math.PI / 2; vmArmR.add(torchBody);
        // top=+Z(靠筒身窄 0.025), bottom=-Z(朝前灯口宽 0.036)
        var torchHead = vmMesh(new THREE.CylinderGeometry(0.025, 0.036, 0.046, 14), steelM, 0.0, -0.002, -0.178); torchHead.rotation.x = Math.PI / 2; vmArmR.add(torchHead);
        var torchGrip = vmMesh(new THREE.CylinderGeometry(0.0265, 0.0265, 0.068, 12), cuffM, 0.0, -0.002, -0.055); torchGrip.rotation.x = Math.PI / 2; vmArmR.add(torchGrip);
        vmTorchLens = vmMesh(new THREE.CircleGeometry(0.031, 14), new THREE.MeshBasicMaterial({ color: 0xb09e76 }), 0.0, -0.002, -0.202);
        vmArmR.add(vmTorchLens);
        vmTorch.add(vmArmR);
        vmGrp.add(vmTorch);
        // —— 右手：老旧柴刀（标准竖握持刀姿势：木柄竖握于拳心、厚重刀身向上前探、锋刃朝前(-Z)、锈背朝己(+Z)、侧面微微内偏显露宽阔血刃！）——
        vmKnife = new THREE.Group();
        vmKnife.position.set(0.26, -0.22, -0.44); vmKnife.rotation.set(-0.22, 0.26, 0.10); vmKnife.scale.set(0.90, 0.90, 0.90);
        var kArm = new THREE.Group();
        addArticulatedHand(kArm, 1, 'vert');
        var kWoodM = vmMat(0x4e3522, 0.88, 0.04, 0x20140c, 0.24);
        var kClothM = vmMat(0x746554, 0.94, 0.02, 0x2d261e, 0.24);
        var kRustM = vmMat(0x643222, 0.80, 0.38, 0x2a120a, 0.24);
        var kEdgeM = vmMat(0xb8c2ca, 0.22, 0.90, 0x525d66, 0.26);
        var kBloodM = vmMat(0x881418, 0.38, 0.14, 0x52090b, 0.36);
        // 竖直圆木刀柄（握于右手拳中，下方挂铁尾环）
        kArm.add(vmMesh(new THREE.CylinderGeometry(0.017, 0.020, 0.155, 10), kWoodM, 0, -0.010, -0.012));
        for (var kbi = 0; kbi < 3; kbi++) {
          var kb = vmMesh(new THREE.CylinderGeometry(0.0205, 0.0205, 0.017, 10), kClothM, 0, -0.052 + kbi * 0.032, -0.012);
          kb.rotation.z = 0.16 * (kbi % 2 ? 1 : -1);
          kArm.add(kb);
        }
        kArm.add(vmMesh(new THREE.BoxGeometry(0.026, 0.016, 0.058), kRustM, 0, 0.068, -0.016)); // 铁护手
        var kRing = vmMesh(new THREE.TorusGeometry(0.018, 0.0048, 8, 14), kRustM, 0, -0.098, -0.012); kRing.rotation.y = Math.PI / 2; kArm.add(kRing);
        // 竖立宽阔柴刀身：高 0.31 (+Y)、宽 0.098 (沿 Z：刀背在 +Z，寒光锋刃朝前 -Z！)、厚 0.010 (沿 X)
        kArm.add(vmMesh(new THREE.BoxGeometry(0.010, 0.30, 0.096), steelM, 0, 0.222, -0.036));
        kArm.add(vmMesh(new THREE.BoxGeometry(0.016, 0.31, 0.020), kRustM, 0, 0.222, 0.012));   // 厚实锻打锈刀背（朝向玩家 +Z）
        kArm.add(vmMesh(new THREE.BoxGeometry(0.005, 0.295, 0.018), kEdgeM, 0, 0.222, -0.084)); // 寒光开锋刀刃（正朝前方 -Z）
        // 柴刀顶部标志性厚重前探勾头
        kArm.add(vmMesh(new THREE.BoxGeometry(0.012, 0.052, 0.118), kRustM, 0, 0.362, -0.046));
        kArm.add(vmMesh(new THREE.BoxGeometry(0.006, 0.044, 0.022), kEdgeM, 0, 0.360, -0.104));
        // 刀身两侧干涸血斑与锈迹
        kArm.add(vmMesh(new THREE.BoxGeometry(0.012, 0.105, 0.038), kBloodM, 0, 0.275, -0.062));
        kArm.add(vmMesh(new THREE.BoxGeometry(0.012, 0.072, 0.028), kBloodM, 0, 0.155, -0.056));
        kArm.add(vmMesh(new THREE.BoxGeometry(0.013, 0.064, 0.026), kRustM, 0, 0.195, -0.012));
        vmKnife.add(kArm);
        vmKnife.visible = false;
        vmGrp.add(vmKnife);
        // 刀光：一道淡蓝白的弧形残影（挥刀中段亮一下）
        try {
          var sc2 = mk(128, 64), sx2 = sc2.getContext('2d');
          var sg2 = sx2.createLinearGradient(0, 0, 128, 0);
          sg2.addColorStop(0, 'rgba(210,235,255,0)'); sg2.addColorStop(0.5, 'rgba(232,244,255,0.9)'); sg2.addColorStop(1, 'rgba(255,255,255,0)');
          sx2.strokeStyle = sg2; sx2.lineWidth = 8; sx2.lineCap = 'round';
          sx2.beginPath(); sx2.arc(12, 52, 92, -1.05, -0.25); sx2.stroke();
          var slTex = new THREE.CanvasTexture(sc2);
          vmSlashMat = new THREE.SpriteMaterial({ map: slTex, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, opacity: 0.9, fog: false });
          vmSlash = new THREE.Sprite(vmSlashMat); vmSlash.visible = false; vmSlash.scale.set(0.66, 0.3, 1);
          vmGrp.add(vmSlash);
        } catch (e) { vmSlash = null; }
        // —— 左手：红鬼烛（端正竖直举烛姿势：左手拳心紧握烛底、红蜡垂直向上、残烛永不沉入手心、阴绿幽火稳立烛芯正上方）——
        vmCandle = new THREE.Group();
        vmCandle.position.set(-0.245, -0.235, -0.43); vmCandle.rotation.set(0.02, -0.08, -0.03); vmCandle.scale.set(0.90, 0.90, 0.90);
        vmArmL = new THREE.Group();
        addArticulatedHand(vmArmL, -1, 'vert');
        var waxM = vmMat(0xa61d1c, 0.42, 0.06, 0x560c0b, 0.36);
        var dripM = vmMat(0xcc2c26, 0.30, 0.08, 0x6c1210, 0.38);
        var waxRimM = vmMat(0xe24a3c, 0.26, 0.06, 0x58c480, 0.28);
        // 拳心内的固定底座蜡蒂（保证即便烧到 6% 残烛也不会缩进手掌里）
        vmArmL.add(vmMesh(new THREE.CylinderGeometry(0.022, 0.024, 0.065, 14), waxM, 0, -0.022, -0.012));
        // 可变高度红蜡柱（底部固定在拳头上沿 y=+0.010，随燃料 1:1 垂直缩短！）
        vmWax = new THREE.Group(); vmWax.position.set(0, 0.095, -0.012);
        vmWax.add(vmMesh(new THREE.CylinderGeometry(0.019, 0.022, 0.17, 16), waxM, 0, 0, 0));
        // 顶部熔蜡环沿 + 多层挂泪蜡滴
        var rim = vmMesh(new THREE.TorusGeometry(0.0165, 0.0042, 8, 16), waxRimM, 0, 0.084, 0); rim.rotation.x = Math.PI / 2; vmWax.add(rim);
        vmWax.add(vmMesh(new THREE.CylinderGeometry(0.0048, 0.0032, 0.075, 8), dripM, 0.018, 0.038, 0.006));
        vmWax.add(vmMesh(new THREE.SphereGeometry(0.0050, 8, 8), dripM, 0.018, 0.001, 0.006));
        vmWax.add(vmMesh(new THREE.CylinderGeometry(0.0042, 0.0030, 0.10, 8), dripM, -0.016, 0.024, 0.011));
        vmWax.add(vmMesh(new THREE.SphereGeometry(0.0044, 8, 8), dripM, -0.016, -0.026, 0.011));
        vmWax.add(vmMesh(new THREE.CylinderGeometry(0.0046, 0.0032, 0.06, 8), dripM, 0.006, 0.048, -0.018));
        vmArmL.add(vmWax);
        vmWick = vmMesh(new THREE.CylinderGeometry(0.0032, 0.0042, 0.024, 8), new THREE.MeshBasicMaterial({ color: 0x8effb8 }), 0, 0.188, -0.012);
        vmArmL.add(vmWick);
        vmCandle.add(vmArmL);
        var greenFlameTex = texHi((function () {
          var c = mk(64, 96), x = c.getContext('2d');
          var g = x.createRadialGradient(32, 62, 2, 32, 52, 34);
          g.addColorStop(0, 'rgba(235,255,244,1)');
          g.addColorStop(0.24, 'rgba(110,255,168,0.92)');
          g.addColorStop(0.56, 'rgba(28,195,102,0.45)');
          g.addColorStop(1, 'rgba(0,0,0,0)');
          x.fillStyle = g; x.fillRect(0, 0, 64, 96);
          return c;
        })(), 1);
        vmFlameMat = new THREE.SpriteMaterial({
          map: greenFlameTex,
          color: 0x8cffbe, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, opacity: 0.96, fog: false
        });
        vmFlame = new THREE.Sprite(vmFlameMat);
        vmFlame.position.set(0, 0.24, -0.012); vmFlame.scale.set(0.095, 0.155, 1);
        vmCandle.add(vmFlame);
        vmFlameHaloMat = new THREE.SpriteMaterial({
          map: greenFlameTex,
          color: 0x3eff8a, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, opacity: 0.35, fog: false
        });
        vmFlameHalo = new THREE.Sprite(vmFlameHaloMat);
        vmFlameHalo.position.set(0, 0.25, -0.012); vmFlameHalo.scale.set(0.22, 0.28, 1);
        vmCandle.add(vmFlameHalo);
        vmCandle.visible = false;
        vmGrp.add(vmCandle);
        // —— 其他灵异物品右手第一人称 3D 模型（按各自真实持握姿态：水平前指 / 竖握 / 托举）——
        function mkHandBase(mode) {
          var g0 = new THREE.Group();
          g0.position.set(0.26, -0.24, -0.43); g0.rotation.set(0.04, -0.14, -0.04); g0.scale.set(0.88, 0.88, 0.88);
          addArticulatedHand(g0, 1, mode || 'palm');
          g0.visible = false;
          vmGrp.add(g0);
          return g0;
        }
        // 棺材钉：水平前指！top(+Z)=粗尾 0.018，bottom(-Z)=尖锐钉尖 0.003（修复此前尖头朝向自己的倒置问题）
        vmNail = mkHandBase('horiz');
        var rustM = vmMat(0x623f32, 0.70, 0.58, 0x28140e, 0.26);
        var rustDkM = vmMat(0x3e241b, 0.76, 0.66, 0x1a0c08, 0.24);
        var nailRod = vmMesh(new THREE.CylinderGeometry(0.018, 0.003, 0.38, 4), rustM, 0, 0.018, -0.19); nailRod.rotation.set(Math.PI / 2 - 0.06, Math.PI / 4, 0); vmNail.add(nailRod);
        var nailBand = vmMesh(new THREE.CylinderGeometry(0.019, 0.016, 0.055, 6), rustDkM, 0, 0.012, -0.085); nailBand.rotation.x = Math.PI / 2 - 0.06; vmNail.add(nailBand);
        vmNail.add(vmMesh(new THREE.BoxGeometry(0.050, 0.050, 0.020), rustDkM, 0, 0.006, 0.002));
        vmNail.add(vmMesh(new THREE.BoxGeometry(0.034, 0.034, 0.008), vmMat(0x88221c, 0.48, 0.3, 0x621210, 0.45), 0, 0.006, 0.014));

        vmBox = mkHandBase('palm');
        var goldM = vmMat(0xd4a842, 0.28, 0.86, 0x5c4412, 0.26);
        var goldDarkM = vmMat(0x7e5c1a, 0.42, 0.78, 0x322208, 0.22);
        var goldBrightM = vmMat(0xf4d678, 0.22, 0.92, 0x765a1c, 0.28);
        var velvetM = vmMat(0x280c10, 0.94, 0.02, 0x120406, 0.2);
        vmBox.add(vmMesh(new THREE.BoxGeometry(0.165, 0.096, 0.145), goldM, -0.01, 0.022, -0.085));
        vmBox.add(vmMesh(new THREE.BoxGeometry(0.145, 0.012, 0.125), velvetM, -0.01, 0.067, -0.085));
        vmBox.add(vmMesh(new THREE.BoxGeometry(0.172, 0.014, 0.152), goldDarkM, -0.01, 0.063, -0.085));
        vmBox.add(vmMesh(new THREE.BoxGeometry(0.172, 0.014, 0.152), goldDarkM, -0.01, -0.021, -0.085));
        vmBox.add(vmMesh(new THREE.BoxGeometry(0.036, 0.042, 0.014), goldBrightM, -0.01, 0.041, -0.010));
        vmBoxLid = new THREE.Group(); vmBoxLid.position.set(-0.01, 0.071, -0.157);
        vmBoxLid.add(vmMesh(new THREE.BoxGeometry(0.168, 0.024, 0.148), goldBrightM, 0, 0.012, 0.074));
        vmBoxLid.add(vmMesh(new THREE.BoxGeometry(0.174, 0.010, 0.014), goldDarkM, 0, 0.024, 0.074));
        vmBox.add(vmBoxLid);

        vmMusicBox = mkHandBase('palm');
        var woodMbM = vmMat(0x582c20, 0.62, 0.12, 0x26100c, 0.26);
        var brassMbM = vmMat(0xe8c064, 0.26, 0.88, 0x624a18, 0.28);
        var mbInnerM = vmMat(0x2e0e14, 0.88, 0.04, 0x160508, 0.24);
        vmMusicBox.add(vmMesh(new THREE.BoxGeometry(0.140, 0.088, 0.118), woodMbM, -0.01, 0.024, -0.08));
        vmMusicBox.add(vmMesh(new THREE.BoxGeometry(0.146, 0.010, 0.124), brassMbM, -0.01, -0.018, -0.08));
        vmMusicBox.add(vmMesh(new THREE.BoxGeometry(0.120, 0.012, 0.100), mbInnerM, -0.01, 0.066, -0.08));
        var mbLid = vmMesh(new THREE.BoxGeometry(0.140, 0.014, 0.118), woodMbM, -0.01, 0.102, -0.134); mbLid.rotation.x = -0.85; vmMusicBox.add(mbLid);
        vmMbCyl = vmMesh(new THREE.CylinderGeometry(0.017, 0.017, 0.078, 12), brassMbM, -0.01, 0.074, -0.08); vmMbCyl.rotation.z = Math.PI / 2; vmMusicBox.add(vmMbCyl);
        vmMusicBox.add(vmMesh(new THREE.BoxGeometry(0.078, 0.005, 0.026), steelM, -0.01, 0.072, -0.052));
        vmMbKey = vmMesh(new THREE.BoxGeometry(0.052, 0.018, 0.008), brassMbM, 0.072, 0.024, -0.08); vmMusicBox.add(vmMbKey);

        vmCharm = mkHandBase('vert');
        vmCharm.add(vmMesh(new THREE.BoxGeometry(0.074, 0.20, 0.005), vmMat(0xe2bc52, 0.86, 0.02, 0x6c541a, 0.34), 0, 0.105, -0.022));
        var inkRedM = vmMat(0xb01e18, 0.72, 0.04, 0x72120e, 0.42);
        vmCharm.add(vmMesh(new THREE.BoxGeometry(0.038, 0.022, 0.008), inkRedM, 0, 0.162, -0.024));
        vmCharm.add(vmMesh(new THREE.BoxGeometry(0.016, 0.128, 0.008), inkRedM, 0, 0.095, -0.024));
        vmCharm.add(vmMesh(new THREE.BoxGeometry(0.050, 0.014, 0.008), inkRedM, 0, 0.085, -0.024));
        vmCharm.add(vmMesh(new THREE.BoxGeometry(0.042, 0.012, 0.008), inkRedM, 0, 0.125, -0.024));

        vmMirror = mkHandBase('vert');
        var mFrameM = vmMat(0x765e3a, 0.36, 0.78, 0x2e2314, 0.24);
        vmMirror.add(vmMesh(new THREE.CylinderGeometry(0.015, 0.019, 0.12, 10), mFrameM, 0, -0.005, -0.016));
        var mRim = vmMesh(new THREE.TorusGeometry(0.084, 0.013, 10, 22), mFrameM, 0, 0.125, -0.018); vmMirror.add(mRim);
        vmMirrorGlass = vmMesh(new THREE.CircleGeometry(0.075, 22), vmMat(0xb6d2dc, 0.14, 0.92, 0x4a6872, 0.32), 0, 0.125, -0.015); vmMirror.add(vmMirrorGlass);

        vmWhiteCandle = mkHandBase('vert');
        var ivM = vmMat(0xe6e2d6, 0.48, 0.04, 0x5c5850, 0.28);
        vmWhiteCandle.add(vmMesh(new THREE.CylinderGeometry(0.019, 0.023, 0.19, 14), ivM, 0, 0.075, -0.014));
        vmWhiteCandle.add(vmMesh(new THREE.CylinderGeometry(0.0045, 0.0032, 0.065, 8), ivM, 0.017, 0.10, -0.008));
        var darkFlameTex = texHi((function () {
          var c = mk(64, 96), x = c.getContext('2d');
          var g = x.createRadialGradient(32, 58, 3, 32, 52, 30);
          g.addColorStop(0, 'rgba(8,4,14,1)');
          g.addColorStop(0.45, 'rgba(38,16,58,0.88)');
          g.addColorStop(0.76, 'rgba(130,96,195,0.45)');
          g.addColorStop(1, 'rgba(0,0,0,0)');
          x.fillStyle = g; x.fillRect(0, 0, 64, 96);
          return c;
        })(), 1);
        vmWhiteFlame = new THREE.Sprite(new THREE.SpriteMaterial({ map: darkFlameTex, transparent: true, depthWrite: false, fog: false }));
        vmWhiteFlame.position.set(0, 0.215, -0.014); vmWhiteFlame.scale.set(0.11, 0.17, 1);
        vmWhiteCandle.add(vmWhiteFlame);

        // 血衣（5）：暗红渗血破旧布褶
        vmCloak = mkHandBase('palm');
        var cloakM = vmMat(0x7c1218, 0.88, 0.04, 0x42080a, 0.34);
        var cloakDkM = vmMat(0x4a090d, 0.92, 0.04, 0x240406, 0.30);
        var cFold1 = vmMesh(new THREE.BoxGeometry(0.13, 0.17, 0.035), cloakM, -0.01, 0.035, -0.075); cFold1.rotation.set(0.22, 0.16, 0.12); vmCloak.add(cFold1);
        var cFold2 = vmMesh(new THREE.BoxGeometry(0.10, 0.15, 0.028), cloakDkM, 0.02, 0.005, -0.090); cFold2.rotation.set(0.32, -0.14, -0.18); vmCloak.add(cFold2);
        var cFold3 = vmMesh(new THREE.BoxGeometry(0.08, 0.13, 0.022), cloakM, -0.04, -0.005, -0.070); cFold3.rotation.set(0.18, 0.25, 0.24); vmCloak.add(cFold3);

        // 人皮纸（7）/ 铜钱（6）/ 引魂香（9）手持 3D 模型
        vmSkin = mkHandBase('vert');
        vmSkin.add(vmMesh(new THREE.BoxGeometry(0.145, 0.185, 0.005), vmMat(0xb69668, 0.88, 0.02, 0x4c3c24, 0.28), -0.01, 0.10, -0.022));
        var skInk = vmMat(0x3a1410, 0.8, 0.02, 0x220806, 0.35);
        vmSkin.add(vmMesh(new THREE.BoxGeometry(0.095, 0.008, 0.007), skInk, -0.01, 0.135, -0.018));
        vmSkin.add(vmMesh(new THREE.BoxGeometry(0.082, 0.008, 0.007), skInk, -0.01, 0.102, -0.018));
        vmSkin.add(vmMesh(new THREE.BoxGeometry(0.072, 0.008, 0.007), skInk, -0.01, 0.070, -0.018));

        vmCoin = mkHandBase('palm');
        var coinM = vmMat(0xc49c46, 0.34, 0.84, 0x4c3a14, 0.28);
        vmCoin.add(vmMesh(new THREE.TorusGeometry(0.040, 0.012, 10, 20), coinM, 0, 0.028, -0.065));
        vmCoin.add(vmMesh(new THREE.BoxGeometry(0.024, 0.024, 0.008), vmMat(0x281e0c, 0.8, 0.2, 0x0a0804, 0.2), 0, 0.028, -0.065));

        vmIncense = mkHandBase('vert');
        var incM = vmMat(0x6c5638, 0.86, 0.04, 0x261c10, 0.24);
        var embM = new THREE.MeshBasicMaterial({ color: 0xff622e });
        vmIncense.add(vmMesh(new THREE.CylinderGeometry(0.022, 0.022, 0.016, 10), vmMat(0x9a1e1a, 0.8, 0.04, 0x4c0c0a, 0.3), 0, 0.018, -0.016));
        for (var ii = -1; ii <= 1; ii++) {
          vmIncense.add(vmMesh(new THREE.CylinderGeometry(0.0042, 0.0042, 0.23, 8), incM, ii * 0.014, 0.115, -0.016));
          vmIncense.add(vmMesh(new THREE.SphereGeometry(0.0065, 8, 8), embM, ii * 0.014, 0.232, -0.016));
        }
      } catch (e) { console.warn('vmGrp init failed', e); vmGrp = null; }
      // 柴刀媒介脚印地面贴花（持刀时显现厉鬼留下的灵异媒介）
      try {
        medGeo = new THREE.PlaneGeometry(1, 1);
        var mc = mk(96, 96), mx2 = mc.getContext('2d');
        var mg2 = mx2.createRadialGradient(48, 48, 4, 48, 48, 44);
        mg2.addColorStop(0, 'rgba(165,245,255,0.92)');
        mg2.addColorStop(0.32, 'rgba(220,58,64,0.68)');
        mg2.addColorStop(0.68, 'rgba(120,24,42,0.28)');
        mg2.addColorStop(1, 'rgba(0,0,0,0)');
        mx2.fillStyle = mg2; mx2.fillRect(0, 0, 96, 96);
        mx2.strokeStyle = 'rgba(210,250,255,0.85)'; mx2.lineWidth = 2.4;
        mx2.beginPath(); mx2.ellipse(38, 44, 7, 15, -0.18, 0, Math.PI * 2); mx2.stroke();
        mx2.beginPath(); mx2.ellipse(58, 54, 7, 15, 0.16, 0, Math.PI * 2); mx2.stroke();
        medMat = new THREE.MeshBasicMaterial({ map: texHi(mc, 2), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false });
      } catch (e) { medMat = null; }
      // 玩家自身脚印贴花（柴刀鬼副本或湿鞋时显现在地上）+ 柴刀鬼踩中脚印时生成的血红玩家虚影媒介
      try {
        var pc = mk(96, 96), px2 = pc.getContext('2d');
        var pg2 = px2.createRadialGradient(48, 48, 4, 48, 48, 42);
        pg2.addColorStop(0, 'rgba(255,112,86,0.78)');
        pg2.addColorStop(0.42, 'rgba(180,36,36,0.48)');
        pg2.addColorStop(1, 'rgba(0,0,0,0)');
        px2.fillStyle = pg2; px2.fillRect(0, 0, 96, 96);
        px2.fillStyle = 'rgba(255,196,174,0.82)';
        px2.beginPath(); px2.ellipse(38, 42, 6, 13, -0.12, 0, Math.PI * 2); px2.fill();
        px2.beginPath(); px2.ellipse(58, 54, 6, 13, 0.12, 0, Math.PI * 2); px2.fill();
        pTrailMat = new THREE.MeshBasicMaterial({ map: texHi(pc, 2), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false });
        slashGhostMesh = new THREE.Group();
        var sSilM = new THREE.MeshBasicMaterial({ color: 0xff3228, transparent: true, opacity: 0.72, depthWrite: false, fog: false });
        var sTor = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.24, 1.05, 10), sSilM); sTor.position.y = 0.78; slashGhostMesh.add(sTor);
        var sHd = new THREE.Mesh(new THREE.SphereGeometry(0.16, 10, 8), sSilM); sHd.position.y = 1.46; slashGhostMesh.add(sHd);
        var sRing = new THREE.Mesh(new THREE.RingGeometry(0.36, 0.48, 22), new THREE.MeshBasicMaterial({ color: 0xff5a42, transparent: true, opacity: 0.85, side: THREE.DoubleSide, depthWrite: false, fog: false }));
        sRing.rotation.x = -Math.PI / 2; sRing.position.y = 0.03; slashGhostMesh.add(sRing);
        slashGhostMesh.visible = false;
        scene.add(slashGhostMesh);
      } catch (e) { pTrailMat = null; slashGhostMesh = null; }
      // 脚底投影（贴地黑椭圆）：让人 / 鬼 / 假人「踩在地上」
      try {
        shGeo = new THREE.PlaneGeometry(1, 1);
        var bc = mk(64, 64), bx2 = bc.getContext('2d');
        var bg2 = bx2.createRadialGradient(32, 32, 2, 32, 32, 31);
        bg2.addColorStop(0, 'rgba(0,0,0,0.85)'); bg2.addColorStop(0.55, 'rgba(0,0,0,0.45)'); bg2.addColorStop(1, 'rgba(0,0,0,0)');
        bx2.fillStyle = bg2; bx2.fillRect(0, 0, 64, 64);
        var bt = new THREE.CanvasTexture(bc);
        shMat = new THREE.MeshBasicMaterial({ map: bt, transparent: true, depthWrite: false, opacity: 0.78, fog: false });
      } catch (e) { shMat = null; }
      glCanvas.style.display = 'block';
      return true;
    } catch (e) { console.warn('WebGL init failed', e); available = false; renderer = null; return false; }
  }

  // ---------- 光：给精灵算亮度（和环境 / 手电 / 烛一致）----------
  function lightAtPx(view, wxPx, wyPx, dirX, dirY, px, py, cfg) {
    var d = Math.hypot(wxPx / TP - px, wyPx / TP - py);
    var L = cfg.amb;
    if (cfg.flashK > 0.01 && d > 0.01) {
      var c = (dirX * (wxPx / TP - px) + dirY * (wyPx / TP - py)) / d;
      if (c > 0.84) { var t = (c - 0.84) / (0.975 - 0.84); if (t > 1) t = 1; L += cfg.flashK * t * 2.4 / (1 + d * d * 0.16); }
    }
    if (cfg.candle) { var r = 1 - d / cfg.candleR; if (r > 0 && r < 1) L += r * r * 1.7 * cfg.flick; }
    if (cfg.lampMul > 0) {
      var best = 0;
      for (var i = 0; i < lampPos.length; i++) {
        var ld = Math.hypot(lampPos[i].x - wxPx / TP, lampPos[i].z - wyPx / TP);
        var v = 1 - ld / 5.2; if (v > best) best = v;
      }
      L += best * best * cfg.lampMul;
    }
    if (cfg.eyeRed) { L += 0.45 + 0.06 * cfg.eyeLv; }
    // 距离雾里压暗
    L *= Math.max(0.05, 1 - Math.max(0, d - 2.2) * 0.05);
    return L;
  }

  // ---------- 每帧 ----------
  function render(vctx, v) {
    if (!available || !ready || !renderer) return;
    var st = v.state, p = v.player;
    var px = p.x / TP, pz = p.y / TP;
    var yaw = v.yaw, pitch = v.pitch || 0;
    var dirX = Math.cos(yaw), dirY = Math.sin(yaw);
    var eyeLv = v.eyeLevel || 0, eyeRed = eyeLv > 0;
    var daylight = !!v.daylight, disor = !!v.disorient;
    var candle = !!v.candleOn;
    var candleFuel = v.candleFuel == null ? 1 : Math.max(0.05, Math.min(1, v.candleFuel));
    var candleHot = v.candleHot == null ? 0 : Math.max(0, Math.min(1, v.candleHot));
    var fxv0 = v.fx || {};
    var dtt = Math.min(0.05, Math.max(0, v.time - lastT)); lastT = v.time;
    // 5~8 层停时冻结空间浮尘与光影时间，7/8 层回溯时令时间倒流！
    if (fxv0.rewind > 0.05) fxTime -= dtt * 3.8;
    else if (!(fxv0.stop > 0.1)) fxTime += dtt;
    var lampsOn = !(st && st.env && st.env.mut === 'power');
    if (st && st.powerBoostT > 0) lampsOn = true;
    else if (st && st.darkCoverT > 0) lampsOn = false;
    var flick = 0.9 + (0.1 + 0.14 * candleHot) * Math.sin(fxTime * (13 + 22 * candleHot)) + (0.04 + 0.08 * candleHot) * Math.sin(fxTime * (31 + 29 * candleHot));
    var flashK = (v.flashOn ? v.flashPow : 0) * ((disor && eyeLv === 0 && !candle) ? 0 : 1);
    if (v.flashOn && v.flashState === 'dead') flashK *= 0.0;

    // 相机（支持 C 键平滑蹲伏压低视野 + 跳跃高度）
    var jumpY = v.jump || 0;
    var crouchY = (v.crouch || 0) * 0.42;
    var eyeNow = groundY(px, pz) + EYE - crouchY + jumpY;
    camera.position.set(px, eyeNow, pz);
    camera.rotation.x = pitch;
    camera.rotation.y = -(yaw + Math.PI / 2);
    camera.rotation.z = 0;
    if (v.shake && v.shake[0] > 0) {
      camera.position.x += (Math.random() * 2 - 1) * v.shake[0] * 0.03;
      camera.position.y += (Math.random() * 2 - 1) * v.shake[0] * 0.03;
    }

    // 一鬼一域：计算当前厉鬼的专属鬼域强度（陷入鬼域时全开，近距离/追杀/触发规律时亦缓缓渗透出专属鬼域异象）
    var gKindDom = (st && st.ghostKind) || 'ying';
    var domProf = GHOST_DOMAINS_3D[gKindDom] || GHOST_DOMAINS_3D.ying;
    var domTarget = 0;
    if (disor) {
      domTarget = (eyeLv === 0 && !candle) ? 1.0 : 0.48;
    } else if (v.ghost && v.ghost.mode !== 'pinned' && v.ghost.mode !== 'trapped' && v.ghost.mode !== 'vanish') {
      var gDomD = Math.hypot(v.ghost.x - p.x, v.ghost.y - p.y);
      var gRuleOn = !!(v.ghost.cryOn || v.ghost.knockOn || v.ghost.callOn || v.ghost.patOn || v.ghost.coughOn || v.ghost.watchT > 0.25 || (st && st.chaidaoSlash && st.chaidaoSlash.t > 0));
      if (v.ghost.mode === 'hunt' || v.ghost.mode === 'attack' || gRuleOn) domTarget = Math.max(0.32, Math.min(0.62, (280 - gDomD) / 260));
      else if (gDomD < 210) domTarget = Math.max(0, (210 - gDomD) / 210) * 0.36;
    }
    domSmooth += (domTarget - domSmooth) * Math.min(1, dtt * 3.8);

    // 3D 鬼域空间异象（鬼绳悬垂吊绳 / 镜鬼悬浮碎镜 / 拍肩鬼幽蓝鬼火 / 无头鬼影·鬼婴升腾黑影柱 / 鬼差垂落锈铁链）
    if (domProf.prop) {
      if (!domPropGrp || domPropKind !== gKindDom) {
        if (domPropGrp) { scene.remove(domPropGrp); domPropGrp = null; domPropItems = []; }
        domPropGrp = new THREE.Group();
        domPropKind = gKindDom;
        var dpN = 10;
        for (var dpi = 0; dpi < dpN; dpi++) {
          var angP = (dpi / dpN) * Math.PI * 2 + (dpi % 2) * 0.28;
          var radP = 2.4 + (dpi % 3) * 1.45;
          var itG = new THREE.Group();
          if (domProf.prop === 'noose') {
            var rMat = new THREE.MeshStandardMaterial({ color: 0x5c3628, roughness: 0.95, emissive: 0x240c08, emissiveIntensity: 0.3 });
            var stem = new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.014, 1.35, 6), rMat); stem.position.y = WALL_H - 0.68; itG.add(stem);
            var loopN = new THREE.Mesh(new THREE.TorusGeometry(0.14, 0.018, 6, 14), rMat); loopN.position.y = WALL_H - 1.46; itG.add(loopN);
          } else if (domProf.prop === 'shard') {
            var sCol = gKindDom === 'chaidao' ? 0x8e2420 : 0x9ad0e8;
            var sMat = new THREE.MeshStandardMaterial({ color: sCol, roughness: 0.14, metalness: 0.9, emissive: sCol, emissiveIntensity: 0.38, side: THREE.DoubleSide });
            var sMesh = new THREE.Mesh(new THREE.ConeGeometry(0.12 + (dpi % 3) * 0.04, 0.38 + (dpi % 2) * 0.16, 3), sMat);
            sMesh.position.y = 0.65 + (dpi % 4) * 0.38; itG.add(sMesh);
          } else if (domProf.prop === 'wisp') {
            var wMat = new THREE.MeshBasicMaterial({ color: 0x7cb4ff, transparent: true, opacity: 0.72 });
            var wMesh = new THREE.Mesh(new THREE.SphereGeometry(0.065, 8, 8), wMat);
            wMesh.position.y = 0.75 + (dpi % 4) * 0.32; itG.add(wMesh);
          } else if (domProf.prop === 'chain') {
            var cMat = new THREE.MeshStandardMaterial({ color: 0x3b2620, roughness: 0.68, metalness: 0.75, emissive: 0x1e0808, emissiveIntensity: 0.25 });
            for (var cli = 0; cli < 7; cli++) {
              var cl = new THREE.Mesh(new THREE.TorusGeometry(0.055, 0.014, 6, 10), cMat);
              cl.position.y = WALL_H - 0.15 - cli * 0.16;
              if (cli % 2) cl.rotation.y = Math.PI / 2;
              itG.add(cl);
            }
          } else {
            var tCol = gKindDom === 'guiying' ? 0x12322e : 0x050608;
            var tMat = new THREE.MeshBasicMaterial({ color: tCol, transparent: true, opacity: 0.62 });
            var tMesh = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.16, 1.55, 7), tMat);
            tMesh.position.y = 0.76; itG.add(tMesh);
          }
          domPropGrp.add(itG);
          domPropItems.push({ grp: itG, ang: angP, rad: radP, ph: dpi * 1.13 });
        }
        scene.add(domPropGrp);
      }
      if (domPropGrp) {
        domPropGrp.visible = domSmooth > 0.14 && set.quality > 0;
        if (domPropGrp.visible) {
          for (var dpi2 = 0; dpi2 < domPropItems.length; dpi2++) {
            var it = domPropItems[dpi2];
            var aNow = it.ang + (domProf.prop === 'shard' || domProf.prop === 'wisp' ? fxTime * 0.22 : 0);
            it.grp.position.set(px + Math.cos(aNow) * it.rad, 0, pz + Math.sin(aNow) * it.rad);
            if (domProf.prop === 'noose' || domProf.prop === 'chain') {
              it.grp.rotation.z = Math.sin(fxTime * 1.6 + it.ph) * 0.09;
              it.grp.rotation.x = Math.cos(fxTime * 1.2 + it.ph) * 0.05;
            } else if (domProf.prop === 'shard') {
              it.grp.rotation.y = fxTime * 1.1 + it.ph;
              it.grp.position.y = Math.sin(fxTime * 1.8 + it.ph) * 0.16;
            } else if (domProf.prop === 'wisp') {
              it.grp.position.y = Math.sin(fxTime * 2.2 + it.ph) * 0.22;
            } else {
              it.grp.scale.set(1, 0.45 + 0.55 * domSmooth + 0.15 * Math.sin(fxTime * 2.4 + it.ph), 1);
            }
          }
        }
      }
    } else if (domPropGrp) {
      domPropGrp.visible = false;
    }

    // 环境 / 雾（支持一鬼一域的专属环境色与雾浓度，不再千篇一律暗红）
    var mixHex = function (a, b, t) {
      var ar = (a >> 16) & 255, ag = (a >> 8) & 255, ab = a & 255;
      var br = (b >> 16) & 255, bg = (b >> 8) & 255, bb = b & 255;
      return ((Math.round(ar + (br - ar) * t) << 16) | (Math.round(ag + (bg - ag) * t) << 8) | Math.round(ab + (bb - ab) * t));
    };
    var ambI, ambC, fogC, fogD;
    var hemiI, hemiC, hemiG, dayI = 0;
    if (disor && eyeLv === 0 && !candle) {
      ambI = domProf.ambI; ambC = domProf.ambC; fogC = domProf.fogC; fogD = domProf.fogD;
      hemiI = domProf.hemiI; hemiC = domProf.hemiC; hemiG = domProf.hemiG;
    } else if (eyeRed) {
      // 1~8 层鬼域：视野始终保持通透不挡路（fogD 仅 0.056→0.044），层数越高环境与雾色越血红；若身处厉鬼鬼域则混合对抗！
      var lvK = (Math.min(8, Math.max(1, eyeLv)) - 1) / 7;
      ambI = 0.42 + 0.08 * lvK;
      ambC = mixHex(0xeed6d2, 0xff7062, lvK);
      fogC = mixHex(0x14090b, 0x640505, lvK);
      fogD = 0.056 - 0.012 * lvK;
      hemiI = 0.46 + 0.08 * lvK;
      hemiC = mixHex(0xecd0cc, 0xff5a4e, lvK);
      hemiG = mixHex(0x1c0c0c, 0x420606, lvK);
      if (disor) {
        fogC = mixHex(fogC, domProf.fogC, 0.34);
        fogD += 0.035;
      }
    } else if (daylight) {
      var sthD = sceneTheme();
      ambI = 0.40; ambC = sthD.dAmb; fogC = sthD.dFog; fogD = 0.038; hemiI = 0.62; hemiC = sthD.dAmb; hemiG = 0x3a3630; dayI = 0.55;
    } else {
      var sthN = sceneTheme();
      ambI = 0.13; ambC = sthN.nAmb; fogC = sthN.nFog; fogD = sthN.openSky ? 0.042 : 0.050; hemiI = 0.34; hemiC = sthN.nAmb; hemiG = 0x1a1612;
    }
    // 非完全陷入鬼域但厉鬼迫近时，让场景雾色平滑向该鬼专属鬼域渗透
    if (!(disor && eyeLv === 0 && !candle) && !eyeRed && domSmooth > 0.03) {
      var bleed = domSmooth * 0.65;
      ambC = mixHex(ambC, domProf.ambC, bleed);
      fogC = mixHex(fogC, domProf.fogC, bleed);
      fogD = fogD + (domProf.fogD * 0.48 - fogD) * bleed;
      hemiC = mixHex(hemiC, domProf.hemiC, bleed);
    }
    amb.intensity = ambI; amb.color.setHex(ambC);
    if (hemi) { hemi.intensity = hemiI; hemi.color.setHex(hemiC); hemi.groundColor.setHex(hemiG); }
    if (dayLight) { dayLight.intensity = dayI; if (dayI > 0) { dayLight.position.set(px + 1.6, 3.4, pz - 1.4); dayLight.target.position.set(px, 0, pz); } }
    scene.fog.color.setHex(fogC); scene.fog.density = fogD;
    scene.background.setHex(fogC);

    // 手电（支持过热发黄衰减 + 拍手电重亮瞬冲）
    var fHeat = v.flashHeat || 0;
    var fWarm = fHeat > 0.65 ? Math.min(1, (fHeat - 0.65) / 0.35) : 0;
    var fDim = 1 - fWarm * 0.32;
    spot.color.setRGB(1.0, 0.94 - fWarm * 0.22, 0.83 - fWarm * 0.42);
    spot.intensity = 4.15 * flashK * fDim;
    spot.visible = flashK > 0.01;
    if (spotFill) { spotFill.intensity = 0.32 * flashK * fDim; spotFill.visible = flashK > 0.01; }
    if (coneMat) { coneMat.uniforms.uK.value = flashK * fDim * 0.018 * (0.72 + 0.28 * flick); coneMat.uniforms.uTime.value = fxTime; }
    if (coneMesh) coneMesh.visible = flashK > 0.02;
    if (dustPts) dustPts.visible = set.quality > 0;
    if (dustMat) {
      dustMat.uniforms.uTime.value = fxTime;
      dustMat.uniforms.uCam.value.set(px, eyeNow, pz);
      camera.getWorldDirection(_tmpV);
      dustMat.uniforms.uFwd.value.copy(_tmpV);
      dustMat.uniforms.uFlash.value = flashK;
      dustMat.uniforms.uCandle.value = candle ? flick * (1 + candleHot * 0.9) : 0;
      dustMat.uniforms.uProj.value = (VH * 0.5) / Math.tan((camera.fov || 74) * Math.PI / 360);
    }
    // 飘落纸钱 / 鬼域专属粒子：按当前鬼域形态切换为白冥纸、鬼画灰烬、青黑阴霾、碎镜冷芒、幽蓝鬼火或锈血火星
    if (jossPts && jossMat) {
      var folkHeavy = (curSceneId === 'funeral' || curSceneId === 'huanggang' || curSceneId === 'gujie' || curSceneId === 'hotel');
      var jDens = (folkHeavy ? 0.68 : 0.16) + domSmooth * (domProf.pDens || 0.45) + (eyeRed ? 0.18 : 0);
      jossPts.visible = set.quality > 0;
      jossMat.uniforms.uTime.value = fxTime;
      jossMat.uniforms.uCam.value.set(px, eyeNow, pz);
      jossMat.uniforms.uDensity.value = Math.min(1, jDens);
      jossMat.uniforms.uEye.value = eyeRed ? Math.min(1, eyeLv / 6) : 0;
      jossMat.uniforms.uDomK.value = domSmooth;
      jossMat.uniforms.uDomCol.value.set(domProf.pCol[0], domProf.pCol[1], domProf.pCol[2]);
      jossMat.uniforms.uDomShape.value = domProf.pShape || 0;
      jossMat.uniforms.uProj.value = (VH * 0.5) / Math.tan((camera.fov || 74) * Math.PI / 360);
    }
    // 悬垂纸灯笼微风轻轻摇晃 + 挂墙摆钟 / 港风霓虹闪烁 / 地铁吊环摇摆
    for (var lmi2 = 0; lmi2 < lampMeshes.length; lmi2++) {
      var lm2 = lampMeshes[lmi2];
      if (lm2 && lm2._swayPh != null) {
        lm2.rotation.z = Math.sin(fxTime * 1.35 + lm2._swayPh) * 0.055;
        lm2.rotation.x = Math.cos(fxTime * 1.05 + lm2._swayPh) * 0.035;
      }
    }
    for (var api = 0; api < animProps.length; api++) {
      var ap = animProps[api];
      if (ap.kind === 'pendulum' && ap.obj) {
        ap.obj.rotation.z = Math.sin(fxTime * 2.1 + ap.ph) * 0.24;
      } else if (ap.kind === 'strap' && ap.obj) {
        ap.obj.rotation.z = Math.sin(fxTime * 1.45 + ap.ph) * 0.08;
        ap.obj.rotation.x = Math.cos(fxTime * 1.1 + ap.ph) * 0.04;
      } else if (ap.kind === 'neon' && ap.mat) {
        var nf = lampsActive ? (Math.sin(fxTime * 17.3 + ap.ph) * Math.sin(fxTime * 5.7 + ap.ph) > -0.62 ? 1.0 : 0.14) : 0.05;
        var nh = ap.hex;
        ap.mat.color.setRGB(((nh >> 16) & 255) / 255 * nf, ((nh >> 8) & 255) / 255 * nf, (nh & 255) / 255 * nf);
      }
    }
    // 眼睛适应补光（鬼眼 / 停电时压暗）
    if (nearLight) nearLight.intensity = (disor && eyeLv === 0 && !candle) ? 0.12 : (eyeRed ? 0.3 : 0.52);
    // 红鬼烛（幽绿火光前探半步：照亮眼前走廊与厉鬼，避免贴脸 1/r² 过曝把双手和柴刀冲白）
    candleLight.position.set(px + dirX * 0.54, eyeNow - 0.04, pz + dirY * 0.54);
    candleLight.distance = 5.6 + candleHot * 2.8;
    candleLight.intensity = candle ? (1.28 + candleHot * 1.55) * flick : 0;
    // 吸顶灯池：取最近的 7 盏
    var lampsActive = lampsOn && !(disor && eyeLv === 0 && !candle);
    if (lampsActive && lampPos.length) {
      var best = [];
      for (var i = 0; i < lampPos.length; i++) {
        var d2 = Math.hypot(lampPos[i].x - px, lampPos[i].z - pz);
        if (d2 < 11.5) best.push({ d: d2, l: lampPos[i] });
      }
      best.sort(function (a, b) { return a.d - b.d; });
      var lampI = (daylight ? 0.30 : 0.78) * flick * (eyeRed ? 0.2 : 1);
      for (var li = 0; li < lampPool.length; li++) {
        var pl = lampPool[li];
        if (li < best.length) { pl.position.set(best[li].l.x, WALL_H - 0.22, best[li].l.z); pl.intensity = lampI; pl.visible = true; }
        else { pl.intensity = 0; pl.visible = false; }
      }
    } else { for (var li2 = 0; li2 < lampPool.length; li2++) { lampPool[li2].intensity = 0; lampPool[li2].visible = false; } }
    // 灯板与光晕（保留各副本专属灯色）
    if (lampFixtureMat) {
      var fixK = lampsActive ? (daylight ? 0.75 : 0.95) * flick : 0.03;
      if (eyeRed) fixK *= 0.4;
      var lhex = sceneTheme().lamp;
      lampFixtureMat.color.setRGB(((lhex >> 16) & 255) / 255 * fixK, ((lhex >> 8) & 255) / 255 * fixK, (lhex & 255) / 255 * fixK);
    }
    if (lampGlowMat) {
      var glK = lampsActive ? (daylight ? 0.35 : 0.85) * flick : 0.0;
      if (eyeRed) glK *= 0.25;
      lampGlowMat.opacity = glK;
      for (var gi = 0; gi < lampGlows.length; gi++) lampGlows[gi].visible = glK > 0.01;
    }

    // 门：推开的转、关上的回
    for (var di = 0; di < doorObjs.length; di++) {
      var dj = doorObjs[di], tgt = 0;
      for (var ei = 0; ei < entsRef.length; ei++) { if (entsRef[ei] && entsRef[ei].id === dj.id) { tgt = entsRef[ei].open ? 1.25 : 0; break; } }
      dj.ang += (tgt - dj.ang) * 0.22;
      dj.piv.rotation.y = dj.dir * dj.ang;
    }

    // ---- 精灵（手绘贴图：鬼 / 道具 / 触发物）+ 3D 低模（活人 / 假人 / 尸体）----
    var desc = [];
    function add(xp, yp, cv, w, h, self, lumK, extra) {
      if (!cv && !(extra && extra.sh)) return;
      var r0 = { x: xp / TP, z: yp / TP, cv: cv, w: w, h: h, self: !!self, lumK: lumK == null ? 1 : lumK };
      if (extra) for (var ek in extra) r0[ek] = extra[ek];
      desc.push(r0);
    }
    var cdt = Math.min(0.05, Math.max(0.001, (v.time - lastCharT) || 0.016)); lastCharT = v.time;
    var charUsed = null;
    function useChar(key, buildFn) {
      if (!MR.FP3DCHAR) return null;
      if (!charGroup) { charGroup = new THREE.Group(); scene.add(charGroup); }
      if (!charUsed) { charUsed = {}; for (var ck in charObjs) charObjs[ck].obj.grp.visible = false; }
      var rec = charObjs[key];
      if (!rec) { var ob = buildFn(); if (!ob) return null; rec = charObjs[key] = { obj: ob }; charGroup.add(ob.grp); }
      charUsed[key] = 1; rec.obj.grp.visible = true;
      return rec.obj;
    }
    var pcx = p.x / TP, pcz = p.y / TP;
    if (!propGroup) { propGroup = new THREE.Group(); scene.add(propGroup); }
    for (var pk0 in propObjs) propObjs[pk0].visible = false;
    function useProp(key, kind, ex, ey) {
      var po = propObjs[key];
      if (!po) { po = buildProp3D(kind); if (!po) return null; propObjs[key] = po; propGroup.add(po); }
      po.visible = true;
      var pgy = groundY(ex / TP, ey / TP);
      po.position.set(ex / TP, pgy + (po._bob ? (0.02 + 0.025 * Math.sin(v.time * 2.6 + ex)) : 0), ey / TP);
      if (po._spin) po._spin.rotation.y = v.time * 1.4;
      if (po._halo) po._halo.material.opacity = 0.36 + 0.24 * Math.sin(v.time * 3.8 + ex);
      return po;
    }
    var ents = v.ents || [];
    for (var k = 0; k < ents.length; k++) {
      var e = ents[k];
      if (!e || e.taken) continue;
      if (e.kind === 'note' || e.kind === 'relic' || e.kind === 'recover' || e.kind === 'ghostling' || e.kind === 'breaker' || e.kind === 'hideout' || e.kind === 'mirror_prop') {
        useProp('p_' + (e.id || k) + '_' + e.kind, e.kind, e.x, e.y);
      }
      else if (e.kind === 'omen') add(e.x, e.y, lib.spr.omen, 0.48, 0.35);
      else if (e.kind === 'elevator') add(e.x, e.y, lib.spr.elevator, 0.68, 0.9);
      else if (e.kind === 'corpse') {
        var ce = useChar('c_e' + k + '_' + (e.name || ''), function () { return MR.FP3DCHAR.build('corpse', { variant: k, who: e.who, name: e.name, ghostKilled: false }); });
        if (ce) { ce.grp.position.set(e.x / TP, groundY(e.x / TP, e.y / TP), e.y / TP); ce.grp.rotation.y = 0.6 + (k % 5) * 0.55; }
        add(e.x, e.y, null, 0, 0, false, 1, { sh: 0.95 });
      }
    }
    if (v.npcs) {
      for (var ni = 0; ni < v.npcs.length; ni++) {
        var nn = v.npcs[ni];
        if (!nn) continue;
        if (nn.dead) {
          var cn = useChar('c_n' + ni + '_' + (nn.who || '') + '_' + (nn.killerKind || ''), function () { return MR.FP3DCHAR.build('corpse', { variant: ni + 1, who: nn.who, name: nn.name, killerKind: nn.killerKind, ghostKilled: true }); });
          if (cn) { cn.grp.position.set(nn.x / TP, groundY(nn.x / TP, nn.y / TP), nn.y / TP); cn.grp.rotation.y = 0.8 + (ni % 4) * 0.6; }
          add(nn.x, nn.y, null, 0, 0, false, 1, { sh: 0.95 });
          continue;
        }
        var pvari = (ni + (nn.who ? nn.who.length : 0)) % lib.spr.person.length;
        var act = nn.act || '';
        var ch = useChar('n' + ni + '_' + (nn.who || '') + '_' + (nn.name || '') + act, function () { return MR.FP3DCHAR.build('person', { variant: pvari, who: nn.who, name: nn.name, act: act }); });
        if (ch) {
          ch.grp.position.set(nn.x / TP, groundY(nn.x / TP, nn.y / TP), nn.y / TP);
          var pdx = pcx - nn.x / TP, pdz = pcz - nn.y / TP, pd2 = pdx * pdx + pdz * pdz;
          var nearP = pd2 < 49;
          MR.FP3DCHAR.update(ch, v.time, cdt, {
            faceYaw: nearP ? Math.atan2(pdx, pdz) : (ch._yaw != null ? ch._yaw : 0.4 + ni * 1.15),
            walk: nearP ? 0.85 : (ch._pace || 0) * 0.6,
            crouch: ch._crouch || 0, peek: ch._peek || 0,
            lookPlayer: pd2 < 10,
            walkPhase: v.time * (nearP ? 4.7 : 3.1) + ni * 1.7
          });
        }
        add(nn.x, nn.y, null, 0, 0, false, 1, { sh: 0.66 });
      }
    }
    if (v.mannequins) {
      for (var mi = 0; mi < v.mannequins.length; mi++) {
        var mq = v.mannequins[mi];
        if (!mq || mq.gone) continue;
        var mn = useChar('m' + mi, function () { return MR.FP3DCHAR.build('mannequin', { headless: !!mq.headless }); });
        if (mn) {
          mn.grp.position.set(mq.x / TP, groundY(mq.x / TP, mq.y / TP), mq.y / TP);
          MR.FP3DCHAR.update(mn, v.time, cdt, { walk: 0, faceYaw: 0.5 + mi * 1.9 });
        }
        add(mq.x, mq.y, null, 0, 0, false, 1, { sh: 0.6 });
      }
    }
    // 群鬼副本 / 白鬼烛引出的第二只潜伏异鬼残影（开鬼眼或白鬼烛可见，引到主鬼附近触发「鬼杀鬼」互撞死机）
    if (st && st.clashGhost && st.clashGhost.active && (eyeLv >= 1 || st.whiteFxT > 0 || v.revealT)) {
      var cg3 = st.clashGhost;
      var chC = useChar('clash_' + cg3.kind, function () { return MR.FP3DCHAR.build('ghost', { kind: cg3.kind, red: true }); });
      if (chC) {
        chC.grp.position.set(cg3.x / TP, groundY(cg3.x / TP, cg3.y / TP), cg3.y / TP);
        chC.grp.rotation.y = Math.atan2(pcx - cg3.x / TP, pcz - cg3.y / TP);
        MR.FP3DCHAR.update(chC, v.time, cdt, { hunt: st.whiteFxT > 0, hover: 0.04 });
      }
      add(cg3.x, cg3.y, null, 0, 0, false, 1, { sh: 0.72 });
    }
    // 鬼（多帧：0 待机 / 1 追杀 / 2 扑击 + 呼吸摆动 + 现身放大 + 受击闪亮；高难厉鬼需要更高层鬼眼才能看清真身）
    var ghostVisibleNow = false;
    var atkK = (v.fx && v.fx.attack) || 0;
    medWorld = null; medTrailWorld = null; ghostSuppressHint = null;
    if (v.ghost && v.ghostKind && v.ghost.mode !== 'vanish') {
      var g = v.ghost, sm = v.seeMode;
      var wantG = false, gRed = false, selfGhost = false, medK = 0, gAlpha = 1, gBlurOnly = false;
      var needSeeLv = (MR.ENGINE && MR.ENGINE.eyeSeeNeed) ? MR.ENGINE.eyeSeeNeed(st) : 1;
      if (sm === 'eye' && eyeLv > 0) {
        var gd = Math.hypot(g.x - p.x, g.y - p.y);
        var seePx = (MR.ENGINE.EYE_LEVELS[eyeLv] && MR.ENGINE.EYE_LEVELS[eyeLv].seeR) || (eyeLv >= 3 ? 99999 : 170);
        if (eyeLv >= needSeeLv || g.mode === 'pinned' || g.mode === 'trapped') {
          if (gd <= seePx || g.mode === 'pinned' || g.mode === 'trapped') { wantG = true; gRed = true; selfGhost = true; gAlpha = 1; }
        } else if (gd <= 215) {
          // 鬼眼层数低于该级厉鬼所需显形层数：仅在近处显现扭曲残影，提示需叠高鬼眼或借道具破隐
          wantG = true; gRed = true; selfGhost = true; gAlpha = 0.22 + 0.08 * Math.sin(v.time * 9); gBlurOnly = true;
          ghostSuppressHint = { x: g.x / TP, y: 1.48, z: g.y / TP, need: needSeeLv };
        }
      } else if (sm === 'real') {
        wantG = true; selfGhost = !!v.revealT;
      } else if (sm === 'medium' && v.knifeSight) {
        wantG = true; selfGhost = true; medK = 1;
      }
      if (wantG) {
        var gmode = 0;
        if (g.mode === 'hunt') gmode = 1;
        if (atkK > 0.3 || g.mode === 'attack') gmode = 2;
        var gcv = (lib.figureFrame && lib.figureFrame(v.ghostKind, gRed, gmode)) || lib.spr[(gRed ? 'gr_' : 'g_') + v.ghostKind];
        if (gcv) {
          var gh = v.ghostKind === 'guiying' ? 0.78 : (v.ghostKind === 'guicha' ? 1.48 : 1.26);
          var gw = Math.min(1.65, gh * (gcv.width / gcv.height));
          var gph = v.time * (g.mode === 'hunt' ? 6.4 : 2.2) + 0.7;
          var gsy = 1 + 0.018 * Math.sin(gph) * (g.mode === 'hunt' ? 2 : 1) + revealT * 0.05;
          var gox = Math.sin(gph * 0.5) * (g.mode === 'hunt' ? 0.014 : 0.006);
          // 有独立 3D 建模（FP3DCHAR）且非残影时，只渲染纯 3D 鬼体+脚底投影，彻底告别“2D 纸片 + 3D 建模”重叠穿帮！
          var usePure3D = !!(MR.FP3DCHAR && !gBlurOnly);
          add(g.x, g.y, usePure3D ? null : gcv, gw, gh, selfGhost, 1, { sy: gsy, ox: gox, flash: atkK + revealT * 0.45, sh: gBlurOnly ? 0 : 0.86, med: medK, alpha: gAlpha });
          if (medK) medWorld = { x: g.x / TP, y: gh + 0.22, z: g.y / TP, cut: (g.severed || 0) };
          ghostVisibleNow = !gBlurOnly;
          if (usePure3D) {
            var gkey = v.ghostKind + (gRed ? '|r' : '');
            if (!ghostBody || ghostBodyKey !== gkey) {
              if (ghostBody) { try { if (ghostBody.grp.parent) ghostBody.grp.parent.remove(ghostBody.grp); } catch (e) {} ghostBody = null; }
              ghostBody = MR.FP3DCHAR.build('ghost', { kind: v.ghostKind, red: gRed });
              if (ghostBody) { scene.add(ghostBody.grp); ghostBodyKey = gkey; }
            }
            if (ghostBody) {
              var gx3 = g.x / TP, gz3 = g.y / TP;
              ghostBody.grp.visible = true;
              ghostBody.grp.position.set(gx3 + gox, groundY(gx3, gz3), gz3);
              var gface = Math.atan2(pcx - gx3, pcz - gz3);
              var gdY = gface - (ghostBody._yaw || 0);
              while (gdY > Math.PI) gdY -= Math.PI * 2; while (gdY < -Math.PI) gdY += Math.PI * 2;
              ghostBody._yaw = (ghostBody._yaw || 0) + gdY * 0.14;
              ghostBody.grp.rotation.y = ghostBody._yaw;
              var gsc = (g.mode === 'hunt' ? 1.04 + 0.03 * Math.sin(v.time * 19) : 1.02) * (0.96 + 0.08 * (revealT || 0));
              ghostBody.grp.scale.setScalar(gsc);
              MR.FP3DCHAR.update(ghostBody, v.time, cdt, {
                walk: (g.mode === 'hunt' || (v.ghostKind === 'chaidao' && g.mode === 'idle')) ? 1 : 0,
                hunt: g.mode === 'hunt' || g.mode === 'attack',
                pinned: g.mode === 'pinned' || g.mode === 'trapped',
                severed: g.severed || 0,
                hover: (g.mode === 'hunt' ? 0.05 : 0) + 0.018 * Math.sin(v.time * 2.1)
              });
              // 动态鬼影轮廓补光：让 3D 厉鬼在暗处透出阴森血红/冷青边缘光，并照亮周围墙面
              if (ghostLight) {
                ghostLight.position.set(gx3, gh * 0.72, gz3);
                ghostLight.color.setHex(gRed || g.mode === 'hunt' || g.mode === 'attack' ? 0xc82620 : (medK ? 0x62d8ec : 0x526e78));
                ghostLight.intensity = (g.mode === 'hunt' || g.mode === 'attack' ? 1.45 : (gRed ? 0.95 : 0.55)) * (0.88 + 0.12 * Math.sin(v.time * 9));
              }
            }
          }
        }
      }
    }

    if (!ghostVisibleNow) {
      if (ghostBody) ghostBody.grp.visible = false;
      if (ghostLight) ghostLight.intensity = 0;
    }

    // 写入精灵池
    var cfgLight = { amb: ambI * 0.5 + (eyeRed ? 0.25 : 0.06), flashK: flashK, candle: candle, candleR: (v.candleR || 128) / TP, flick: flick, lampMul: (lampsActive) ? (daylight ? 0.2 : 0.72) : 0, eyeRed: eyeRed, eyeLv: eyeLv };
    var useFog = 0, useSelf = 0;
    for (var si = 0; si < desc.length; si++) {
      var dsc = desc[si];
      if (!dsc.cv) continue;
      var s, sArr = dsc.self ? sPoolSelf : sPool, sIdx = dsc.self ? useSelf++ : useFog++;
      if (!sArr[sIdx]) {
        var smat = new THREE.SpriteMaterial({ map: null, transparent: true, depthWrite: false, fog: !dsc.self });
        s = new THREE.Sprite(smat); scene.add(s); sArr[sIdx] = s;
      }
      s = sArr[sIdx];
      var tx = texOfCanvas(dsc.cv);
      if (s.material.map !== tx) { s.material.map = tx; s.material.needsUpdate = true; }
      s.visible = true;
      var ssy = dsc.sy || 1;
      s.position.set(dsc.x + (dsc.ox || 0), dsc.h * ssy / 2 + (dsc.oy || 0), dsc.z);
      s.scale.set(dsc.w * (1 + (dsc.sy ? (ssy - 1) * 0.35 : 0)), dsc.h * ssy, 1);
      var fl = 1 + (dsc.flash || 0) * 2.2;
      if (dsc.med) {
        var mp = 0.95 + 0.16 * Math.sin(v.time * 5.2);
        s.material.color.setRGB(0.72 * fl * mp, 0.96 * fl * mp, 1.22 * fl * mp);
      } else if (dsc.self) {
        var fk2 = dsc.flash || 0;
        if (eyeRed) s.material.color.setRGB(1.0 * fl, 0.62 * fl + fk2 * 0.5, 0.56 * fl + fk2 * 0.45);
        else s.material.color.setRGB(1 * fl, 0.97 * fl, 0.9 * fl);
      } else {
        var br = Math.max(0.06, Math.min(1.25, lightAtPx(v, dsc.x * TP, dsc.z * TP, dirX, dirY, px, pz, cfgLight) * dsc.lumK)) * fl;
        s.material.color.setRGB(br, br * 0.985, br * 0.94);
      }
      s.material.opacity = dsc.alpha == null ? 1 : dsc.alpha;
    }
    for (var si2 = useFog; si2 < sPool.length; si2++) sPool[si2].visible = false;
    for (var si3 = useSelf; si3 < sPoolSelf.length; si3++) sPoolSelf[si3].visible = false;
    // ---- 柴刀「媒介脚印」地面 3D 渲染（握刀态显现厉鬼走过的灵异媒介）----
    if (medMat) {
      var mList = (st && st.knifeEquipped && st.ghostTrail) ? st.ghostTrail : [];
      var mBestD = 122, mI = 0;
      for (var mi3 = 0; mi3 < mList.length; mi3++) {
        var mt = mList[mi3];
        if (!mt) continue;
        if (!medPool[mI]) {
          var mm = new THREE.Mesh(medGeo, medMat.clone());
          mm.rotation.x = -Math.PI / 2; mm.renderOrder = 2; scene.add(mm); medPool[mI] = mm;
        }
        var mm3 = medPool[mI];
        mm3.visible = true;
        var lifeK = Math.min(1, (mt.t || 1) / 6);
        var pulse = 0.88 + 0.14 * Math.sin(v.time * 5.6 + mi3);
        mm3.position.set(mt.x / TP, 0.025, mt.y / TP);
        mm3.scale.set(0.85 * pulse, 0.85 * pulse, 1);
        mm3.material.opacity = 0.82 * lifeK;
        var mdx3 = mt.x - p.x, mdy3 = mt.y - p.y, md3 = Math.hypot(mdx3, mdy3);
        var mcos3 = (mdx3 * dirX + mdy3 * dirY) / (md3 || 1);
        if (md3 <= mBestD && mcos3 >= 0.34) {
          mBestD = md3;
          medTrailWorld = { x: mt.x / TP, y: 0.58, z: mt.y / TP, cut: (st.ghost && st.ghost.severed) || 0 };
        }
        mI++;
      }
      for (var mi4 = mI; mi4 < medPool.length; mi4++) medPool[mi4].visible = false;
    }
    // ---- 玩家脚印媒介 & 柴刀鬼脚印虚影媒介渲染（柴刀鬼副本或湿鞋时显现在地面）----
    slashWorldHint = null;
    if (pTrailMat && medGeo) {
      var showPT = !!(st && st.playerTrail && st.playerTrail.length && (st.ghostKind === 'chaidao' || st.wetFeetT > 0 || eyeLv >= 1));
      var ptList = showPT ? st.playerTrail : [];
      var ptI = 0;
      for (var pti = 0; pti < ptList.length; pti++) {
        var ptf = ptList[pti];
        if (!ptf) continue;
        if (!pTrailPool[ptI]) {
          var pm3 = new THREE.Mesh(medGeo, pTrailMat.clone());
          pm3.rotation.x = -Math.PI / 2; pm3.renderOrder = 2; scene.add(pm3); pTrailPool[ptI] = pm3;
        }
        var pmCur = pTrailPool[ptI];
        pmCur.visible = true;
        var ptLife = Math.min(1, (ptf.t || 1) / 8);
        pmCur.position.set(ptf.x / TP, 0.021, ptf.y / TP);
        pmCur.scale.set(ptf.wet ? 0.72 : 0.56, ptf.wet ? 0.72 : 0.56, 1);
        pmCur.material.opacity = (st.ghostKind === 'chaidao' ? 0.68 : 0.42) * ptLife;
        ptI++;
      }
      for (var ptj = ptI; ptj < pTrailPool.length; ptj++) pTrailPool[ptj].visible = false;
    }
    if (slashGhostMesh) {
      var cs0 = st && st.chaidaoSlash;
      slashGhostMesh.visible = !!cs0;
      if (cs0) {
        var csProg = 1 - Math.max(0, cs0.t / (cs0.maxT || 1.15));
        slashGhostMesh.position.set(cs0.x / TP, 0, cs0.y / TP);
        slashGhostMesh.rotation.y = v.time * 2.2;
        var scS = 1 + 0.12 * Math.sin(v.time * 24) + csProg * 0.14;
        slashGhostMesh.scale.set(scS, 1 + csProg * 0.08, scS);
        slashWorldHint = { x: cs0.x / TP, y: 1.72, z: cs0.y / TP, rem: Math.max(0, cs0.t) };
      }
    }

    // ---- 现身演出：第一次在画面里看到鬼（或被袭击），镜头“顿”一下 ----
    if (ghostVisibleNow && !seenGhost) revealT = 1;
    seenGhost = ghostVisibleNow;
    if (revealT > 0) revealT = Math.max(0, revealT - dtt * 2.4);
    // 推镜 & 现身：稍微收一点视野（每帧改 FOV 要对齐 2D 叠层的投影——叠层只用屏幕中心，无影响）
    var camPush = v.camPush || 0;
    var fovNow = set.fov - camPush * 2.6 - revealT * 6.0;
    if (Math.abs(camera.fov - fovNow) > 0.01) { camera.fov = fovNow; camera.updateProjectionMatrix(); }

    // ---- 第一人称手部（手电 / 红鬼烛 / 柴刀）：走路摆动 + 呼吸 + 受击晃动 ----
    if (vmGrp) {
      var dvx = px - lastPx, dvz = pz - lastPz;
      if (lastPx < 0) { dvx = 0; dvz = 0; }
      lastPx = px; lastPz = pz;
      var spd = Math.min(1, Math.sqrt(dvx * dvx + dvz * dvz) / Math.max(0.0001, dtt || 0.016) / 3.2);
      moveAmt += (spd - moveAmt) * 0.12;
      walkPhase += dtt * (4.5 + moveAmt * 5.5);
      var bobY = Math.sin(walkPhase * 2) * 0.011 * moveAmt + Math.sin(v.time * 1.35) * 0.0035;
      var bobX = Math.cos(walkPhase) * 0.012 * moveAmt + Math.sin(v.time * 0.9) * 0.002;
      // 视角转动惯性晃动（Weapon Sway）：转头时手部与法器有自然重量延迟
      var dYawS = 0, dPitS = 0;
      if (lastYawS != null) {
        dYawS = yaw - lastYawS;
        while (dYawS > Math.PI) dYawS -= Math.PI * 2;
        while (dYawS < -Math.PI) dYawS += Math.PI * 2;
        dPitS = pitch - lastPitchS;
      }
      lastYawS = yaw; lastPitchS = pitch;
      if (!isFinite(swayX)) swayX = 0;
      if (!isFinite(swayY)) swayY = 0;
      swayX += (Math.max(-0.042, Math.min(0.042, -dYawS * 0.55)) - swayX) * Math.min(1, dtt * 11);
      swayY += (Math.max(-0.032, Math.min(0.032, -dPitS * 0.45)) - swayY) * Math.min(1, dtt * 11);
      var jit = atkK * 0.05 + (v.shake && v.shake[0] > 0 ? Math.min(0.04, v.shake[0] * 0.02) : 0);
      vmGrp.position.set(bobX + swayX + (Math.random() - 0.5) * jit, bobY + swayY + (Math.random() - 0.5) * jit, 0);
      vmGrp.rotation.set(swayY * 0.85, swayX * 0.95, Math.sin(walkPhase) * 0.02 * moveAmt - swayX * 0.7);
      var uFx = (st && st.itemUseFx) || null;
      var uProg = uFx ? Math.max(0, Math.min(1, 1 - uFx.t / (uFx.maxT || 0.55))) : 0;
      var uSin = uFx ? Math.sin(uProg * Math.PI) : 0;
      var knifeOn = !!(st && st.knifeEquipped);
      var selSlot = v.itemSel || 1;
      var showNail = !knifeOn && ((st && st.nailFxT > 0) || (uFx && uFx.slot === 2) || (selSlot === 2 && st && st.items && st.items.nail > 0));
      var showBox = !knifeOn && ((st && st.boxCharge > 0) || (selSlot === 3 && st && st.items && st.items.box > 0));
      var showMb = !knifeOn && ((uFx && uFx.slot === 12) || (selSlot === 12 && st && st.items && st.items.music > 0) || (st && st.musicT > 0 && !showBox && !showNail && selSlot === 12));
      var showCharm = !knifeOn && ((st && st.charmFxT > 0) || (uFx && uFx.slot === 8) || (selSlot === 8 && st && st.items && st.items.charm > 0));
      var showMirror = !knifeOn && ((st && st.revealT > 7.2) || (uFx && uFx.slot === 4) || (selSlot === 4 && st && st.items && st.items.mirror > 0));
      var showWhite = !knifeOn && ((uFx && uFx.slot === 10) || (st && st.whiteFxT > 0 && selSlot === 10) || (selSlot === 10 && st && st.items && st.items.white > 0));
      var showSkin = !knifeOn && ((uFx && uFx.slot === 7) || (selSlot === 7 && st && st.items && st.items.skin > 0));
      var showCoin = !knifeOn && ((uFx && uFx.slot === 6) || (selSlot === 6 && st && st.items && st.items.coin > 0));
      var showIncense = !knifeOn && ((uFx && uFx.slot === 9) || (selSlot === 9 && st && st.items && st.items.incense > 0));
      var showCloak = !knifeOn && ((uFx && uFx.slot === 5) || (selSlot === 5 && st && st.items && st.items.cloak > 0));
      var anyPropR = knifeOn || showNail || showBox || showMb || showCharm || showMirror || showWhite || showSkin || showCoin || showIncense || showCloak;
      if (vmLight) {
        vmLight.color.setHex(candle ? 0x7ce6a6 : (eyeRed ? 0xe0786c : 0xc4b89e));
        vmLight.intensity = daylight ? 0.06 : (candle ? (0.14 + candleHot * 0.12) : 0.14);
      }
      if (vmTorch) {
        var tClick = v.flashClickT || 0;
        var tSlap = v.flashSlapT || 0;
        vmTorch.visible = !anyPropR && (flashK > 0.02 || tClick > 0 || tSlap > 0);
        if (vmTorch.visible) {
          var ckS = tClick > 0 ? Math.sin(Math.min(1, tClick / 0.22) * Math.PI) : 0;
          var slS = tSlap > 0 ? Math.sin(Math.min(1, tSlap / 0.36) * Math.PI * 2) : 0;
          vmTorch.position.set(0.27 - slS * 0.06, -0.245 - ckS * 0.032 + Math.abs(slS) * 0.055, -0.44 + ckS * 0.025);
          vmTorch.rotation.set(0.04 - ckS * 0.16 + slS * 0.34, -0.18 + slS * 0.28, -0.04 - slS * 0.38);
        }
      }
      if (vmNail) {
        vmNail.visible = showNail;
        if (showNail) {
          // 棺材钉两段式手感：先向后蓄力回拉，再全力向前贯刺钉入，最后微震回位
          var np = (uFx && uFx.slot === 2) ? uProg : ((st && st.nailFxT > 0) ? (1 - Math.min(1, st.nailFxT / 0.55)) : 0);
          var nX = 0, nY = 0, nZ = 0, nRx = 0, nRy = 0;
          if (np > 0 && np < 1) {
            if (np < 0.28) {
              var a1 = np / 0.28; a1 = a1 * a1;
              nX = 0.04 * a1; nY = 0.04 * a1; nZ = 0.08 * a1; nRx = 0.22 * a1;
            } else if (np < 0.62) {
              var a2 = (np - 0.28) / 0.34; a2 = 1 - Math.pow(1 - a2, 3);
              nX = 0.04 - 0.22 * a2; nY = 0.04 + 0.07 * a2; nZ = 0.08 - 0.34 * a2; nRx = 0.22 - 0.56 * a2; nRy = 0.24 * a2;
            } else {
              var a3 = (np - 0.62) / 0.38; a3 = a3 * a3 * (3 - 2 * a3);
              nX = -0.18 * (1 - a3); nY = 0.11 * (1 - a3); nZ = -0.26 * (1 - a3); nRx = -0.34 * (1 - a3); nRy = 0.24 * (1 - a3);
            }
          }
          vmNail.position.set(0.26 + nX, -0.24 + nY, -0.43 + nZ);
          vmNail.rotation.set(0.06 + nRx, -0.14 + nRy, -0.06);
        }
      }
      if (vmBox) {
        vmBox.visible = showBox;
        if (showBox && st && st.boxCharge > 0) {
          // 黄金盒扣盖封锁手感：先掀开金盖前伸震颤吞噬，最后 22% 猛然合盖压死！
          var bTot2 = (MR.ENGINE && MR.ENGINE.BOX_HOLD) || 0.75;
          var bProg = Math.max(0, Math.min(1, 1 - st.boxCharge / bTot2));
          var bVib = 0.008 + 0.014 * bProg;
          var slam = bProg > 0.78 ? (bProg - 0.78) / 0.22 : 0;
          vmBox.position.set(0.16 + (Math.random() - 0.5) * bVib, -0.15 - slam * 0.04 + (Math.random() - 0.5) * bVib, -0.31 - (1 - slam) * 0.04);
          vmBox.rotation.set(0.14 + slam * 0.20, -0.06, -0.02);
          if (vmBoxLid) vmBoxLid.rotation.x = bProg < 0.78 ? (-1.42 + 0.16 * Math.sin(v.time * 24)) : (-1.42 * (1 - slam * slam));
        } else if (showBox) {
          vmBox.position.set(0.26, -0.24, -0.43);
          vmBox.rotation.set(0.04, -0.14, -0.04);
          if (vmBoxLid) vmBoxLid.rotation.x = -0.10 + 0.03 * Math.sin(v.time * 2.1);
        }
      }
      if (vmMusicBox) {
        vmMusicBox.visible = showMb;
        if (showMb) {
          var mPlay = !!(st && st.musicT > 0);
          var mWind = (uFx && uFx.slot === 12) ? uSin : 0;
          vmMusicBox.position.set(0.26 - mWind * 0.14, -0.24 + mWind * 0.09, -0.43 + mWind * 0.05);
          vmMusicBox.rotation.set(0.04 + mWind * 0.18, -0.14 + mWind * 0.22, -0.04);
          if (vmMbKey) vmMbKey.rotation.x = v.time * (mPlay ? 6.4 : 1.0) + (uFx && uFx.slot === 12 ? uProg * 22 : 0);
          if (vmMbCyl) vmMbCyl.rotation.x = v.time * (mPlay ? 4.8 : 0.4);
        }
      }
      if (vmCharm) {
        vmCharm.visible = showCharm;
        if (showCharm) {
          var cf = (uFx && uFx.slot === 8) ? uSin : ((st && st.charmFxT > 0) ? Math.sin(Math.min(1, st.charmFxT / 0.7) * Math.PI) : 0);
          vmCharm.position.set(0.26 - cf * 0.17, -0.24 + cf * 0.12, -0.43 - cf * 0.24);
          vmCharm.rotation.set(0.06 - cf * 0.36, -0.14 + cf * 0.16, -0.06 + Math.sin(v.time * 4.2) * 0.04);
        }
      }
      if (vmMirror) {
        vmMirror.visible = showMirror;
        if (showMirror) {
          var mf = (uFx && uFx.slot === 4) ? uSin : ((st && st.revealT > 7.2) ? Math.sin(((st.revealT - 7.2) / 0.8) * Math.PI) : 0);
          vmMirror.position.set(0.26 - mf * 0.20, -0.24 + mf * 0.16, -0.43 - mf * 0.06);
          vmMirror.rotation.set(0.04 - mf * 0.12, -0.14 + mf * 0.14, -0.04);
          if (vmMirrorGlass) vmMirrorGlass.material.color.setHex(mf > 0.1 ? 0xdff8ff : 0x9ab4be);
        }
      }
      if (vmWhiteCandle) {
        vmWhiteCandle.visible = showWhite;
        if (showWhite) {
          var wLift = (uFx && uFx.slot === 10) ? uSin : 0;
          vmWhiteCandle.position.set(0.26 - wLift * 0.12, -0.24 + wLift * 0.11, -0.43 - wLift * 0.08);
          if (vmWhiteFlame) {
            var wfOn = !!(st && st.whiteFxT > 0) || wLift > 0.05;
            vmWhiteFlame.visible = wfOn;
            if (wfOn) vmWhiteFlame.scale.set((0.12 + 0.08 * wLift) + 0.03 * Math.sin(v.time * 18), (0.19 + 0.12 * wLift) + 0.05 * Math.cos(v.time * 23), 1);
          }
        }
      }
      if (vmSkin) {
        vmSkin.visible = showSkin;
        if (showSkin) {
          var skU = (uFx && uFx.slot === 7) ? uSin : 0;
          vmSkin.position.set(0.26 - skU * 0.19, -0.24 + skU * 0.14, -0.43 + skU * 0.08);
          vmSkin.rotation.set(0.04 + skU * 0.16, -0.14 + skU * 0.18, -0.04);
        }
      }
      if (vmCoin) {
        vmCoin.visible = showCoin;
        if (showCoin) {
          var cnU = (uFx && uFx.slot === 6) ? uSin : 0;
          var cnP = (uFx && uFx.slot === 6) ? uProg : 0;
          vmCoin.position.set(0.26 - cnU * 0.12, -0.24 + cnU * 0.24, -0.43 - cnU * 0.08);
          vmCoin.rotation.set(0.04 + cnP * 18, -0.14 + Math.sin(v.time * 2.4) * 0.18, -0.04);
        }
      }
      if (vmIncense) {
        vmIncense.visible = showIncense;
        if (showIncense) {
          var icU = (uFx && uFx.slot === 9) ? uSin : 0;
          vmIncense.position.set(0.26 - icU * 0.14, -0.24 - icU * 0.05, -0.43 - icU * 0.16);
          vmIncense.rotation.set(0.04 - icU * 0.42, -0.14, -0.04);
        }
      }
      if (vmCloak) {
        vmCloak.visible = showCloak;
        if (showCloak) {
          var clU = (uFx && uFx.slot === 5) ? uSin : 0;
          vmCloak.position.set(0.26 - clU * 0.28, -0.24 + clU * 0.22, -0.43 + clU * 0.14);
          vmCloak.rotation.set(0.04 + clU * 0.45, -0.14 + clU * 0.35, -0.06 + Math.sin(v.time * 2.6) * 0.04 - clU * 0.4);
        }
      }
      if (vmTorchLens) { var lk2 = flashK > 0.02 ? (0.35 + 0.65 * flashK) : 0.03; vmTorchLens.material.color.setRGB(0.55 * lk2 * (0.8 + 0.2 * flashK), 0.48 * lk2, 0.34 * lk2); }
      if (vmKnife) {
        vmKnife.visible = knifeOn;
        if (knifeOn) {
          // 竖握柴刀挥砍（加重起手蓄力 + 迅猛斜斩 + 命中瞬间顿挫反震，提升挥刀斩击手感）
          var swP = 0;
          if (st.knifeSwingT > 0 && st.knifeSwingDur > 0) swP = 1 - Math.max(0, st.knifeSwingT / st.knifeSwingDur);
          var kAng = 0, kAngY = 0, kAngZ = 0, kOffX = 0, kOffY = 0, kOffZ = 0, slK = 0;
          if (swP > 0) {
            var e2;
            if (swP < 0.24) {
              e2 = swP / 0.24; e2 = e2 * e2 * (3 - 2 * e2);
              kAng = 0.64 * e2; kAngZ = -0.26 * e2; kOffX = 0.05 * e2; kOffY = 0.09 * e2; kOffZ = 0.05 * e2;
            } else if (swP < 0.56) {
              e2 = (swP - 0.24) / 0.32; e2 = 1 - Math.pow(1 - e2, 3);
              var hitStopVib = (swP > 0.44 && swP < 0.54) ? ((Math.random() - 0.5) * 0.018) : 0;
              kAng = 0.64 - 2.12 * e2; kAngY = 0.52 * e2; kAngZ = -0.26 + 1.06 * e2;
              kOffX = 0.05 - 0.24 * e2 + hitStopVib; kOffY = 0.09 - 0.17 * e2 + hitStopVib; kOffZ = 0.05 - 0.15 * e2;
              slK = Math.sin(e2 * Math.PI);
            } else {
              e2 = (swP - 0.56) / 0.44; e2 = e2 * e2 * (3 - 2 * e2);
              kAng = -1.48 * (1 - e2); kAngY = 0.52 * (1 - e2); kAngZ = 0.80 * (1 - e2);
              kOffX = -0.19 * (1 - e2); kOffY = -0.08 * (1 - e2); kOffZ = -0.10 * (1 - e2);
            }
          }
          vmKnife.rotation.set(-0.22 + kAng, 0.26 + kAngY, 0.10 + kAngZ);
          vmKnife.position.set(0.26 + kOffX, -0.22 + kOffY, -0.44 + kOffZ);
          if (vmSlash) {
            vmSlash.visible = slK > 0.04;
            if (slK > 0.04) {
              vmSlash.material.opacity = 0.92 * slK;
              vmSlash.material.rotation = -1.05 + (swP - 0.24) * 3.4;
              vmSlash.scale.set(0.76 * (0.75 + slK * 0.44), 0.36 * (0.75 + slK * 0.44), 1);
              vmSlash.position.set(-0.08 - (swP - 0.24) * 0.42, 0.06 - (swP - 0.24) * 0.3, -0.32);
            }
          }
        } else {
          vmKnife.rotation.set(-0.22, 0.26, 0.10); vmKnife.position.set(0.26, -0.22, -0.44);
          if (vmSlash) vmSlash.visible = false;
        }
      }
      if (vmCandle) {
        var cIgnite = !!(uFx && uFx.slot === 1 && uFx.mode === 'ignite');
        var cOut = !!(uFx && uFx.slot === 1 && uFx.mode === 'out');
        vmCandle.visible = candle || cOut;
        if (candle || cOut) {
          // 1:1 物理等长燃烧 + 点燃举烛起火暴涨 / 熄灭垂手收烛手感
          var fuel01 = Math.max(0, Math.min(1, v.candleFuel == null ? 1 : v.candleFuel));
          var waxK = 0.06 + 0.94 * fuel01;
          var waxBaseY = 0.010;
          var waxTopY = waxBaseY + 0.17 * waxK;
          if (vmWax) { vmWax.scale.y = waxK; vmWax.position.y = waxBaseY + 0.085 * waxK; }
          if (vmWick) vmWick.position.y = waxTopY + 0.008;
          var cDrop = cOut ? (uProg * 0.18) : (cIgnite ? ((1 - uProg) * 0.14 - uSin * 0.04) : 0);
          var cTilt = cOut ? (uProg * 0.45) : (cIgnite ? ((1 - uProg) * 0.32) : 0);
          var cFlare = cIgnite ? (1 + 0.95 * uSin) : (cOut ? Math.max(0, 1 - uProg * 2.2) : 1);
          var hotF = (1 + candleHot * 1.45) * cFlare;
          var fl = 1 + (0.14 + 0.22 * candleHot) * Math.sin(fxTime * (21 + 26 * candleHot)) + (0.08 + 0.14 * candleHot) * Math.sin(fxTime * (39 + 33 * candleHot) + 1.3);
          var flameSwayX = Math.sin(fxTime * (15 + 24 * candleHot)) * (0.003 + 0.014 * candleHot);
          vmCandle.position.set(-0.245 + (cIgnite ? uSin * 0.03 : 0), -0.235 + bobY * 1.2 - cDrop, -0.43 - (cIgnite ? uSin * 0.04 : 0));
          vmCandle.rotation.set(0.02 + cTilt, -0.08, -0.03 + (cIgnite ? uSin * 0.08 : 0));
          if (vmFlame) {
            vmFlame.visible = cFlare > 0.02;
            var fh3 = (0.145 * hotF) * fl;
            vmFlame.position.set(flameSwayX, waxTopY + 0.022 + fh3 * 0.36, -0.012);
            vmFlame.scale.set((0.095 + 0.06 * candleHot) * fl * Math.sqrt(Math.max(0.05, cFlare)), fh3, 1);
            vmFlame.material.opacity = Math.min(1, (0.82 + 0.16 * Math.sin(fxTime * 17) + candleHot * 0.18) * Math.min(1, cFlare));
            vmFlame.material.color.setRGB(0.54 + 0.44 * candleHot, 1.0, 0.74 + 0.22 * candleHot);
          }
          if (vmFlameHalo) {
            vmFlameHalo.visible = cFlare > 0.02;
            vmFlameHalo.position.set(flameSwayX * 0.7, waxTopY + 0.045 + 0.07 * candleHot, -0.012);
            vmFlameHalo.scale.set((0.20 + 0.28 * candleHot) * fl * cFlare, (0.26 + 0.38 * candleHot) * fl * cFlare, 1);
            vmFlameHalo.material.opacity = Math.min(0.88, (0.26 + 0.48 * candleHot) * flick * Math.min(1.2, cFlare));
          }
        }
      }
    }
    // ---- 脚底投影（贴地黑椭圆，pool）----
    if (shMat) {
      var shI = 0;
      for (var si4 = 0; si4 < desc.length; si4++) {
        var dsc4 = desc[si4];
        if (!dsc4.sh) continue;
        var sm4;
        if (!shPool[shI]) { sm4 = new THREE.Mesh(shGeo, shMat); sm4.rotation.x = -Math.PI / 2; sm4.renderOrder = 1; scene.add(sm4); shPool[shI] = sm4; }
        sm4 = shPool[shI];
        sm4.visible = true;
        var sw4 = dsc4.sh * (dsc4.sy ? 1 : 1);
        sm4.position.set(dsc4.x + (dsc4.ox || 0), 0.013, dsc4.z);
        sm4.scale.set(sw4 * 1.05, sw4 * 0.72, 1);
        shI++;
      }
      for (var si5 = shI; si5 < shPool.length; si5++) shPool[si5].visible = false;
    }

    // ---- 渲染：GL 后处理管线（泛光 / ACES / 色散 / 景深 / 暗角 / 颗粒 / 撕裂…）----
    var danger = 0;
    if (st) {
      danger = Math.max(0, Math.min(1, (st.erosion - 55) / 45));
      if (st.hp !== undefined) danger = Math.max(danger, Math.max(0, Math.min(1, (45 - st.hp) / 45)) * 0.9);
    }
    var fxv = v.fx || {};
    var eyeK = eyeLv > 0 ? (0.14 + 0.86 * ((Math.min(8, eyeLv) - 1) / 7)) : 0;
    if (post) {
      var deadK = (v.flashOn && v.flashState === 'dead') ? 0.74 : 1;
      post.render(scene, camera, {
        time: v.time,
        exposure: (daylight ? 1.02 : 1.18) * deadK * (v.expK == null ? 1 : v.expK) * set.exp,
        bloom: ((daylight ? 0.6 : 0.95) + (candle ? 0.22 : 0) + revealT * 0.7 + (fxv.attack || 0) * 0.5) * set.bloom,
        thresh: daylight ? 0.72 : 0.58,
        eye: eyeK, wob: eyeK * 0.72,
        danger: danger,
        ca: 0.0014 * (0.35 + eyeK) + domSmooth * (domProf.ca || 0) + revealT * 0.011 + (fxv.attack || 0) * 0.015 + (fxv.rewind || 0) * 0.006 + camPush * 0.0008,
        stop: fxv.stop || 0, rewind: fxv.rewind || 0, attack: fxv.attack || 0,
        candle: candle ? flick * (1 + candleHot * 1.25) : 0,
        darkAdapt: v.darkAdapt || 0,
        domK: domSmooth,
        domCol: domProf.postCol,
        domDesat: domProf.desat || 0,
        domMode: domProf.mode || 0,
        vig: 0.58 + eyeK * 0.22 + domSmooth * (domProf.vig || 0.14),
        grain: 0.048 + domSmooth * (domProf.mode === 2 ? 0.05 : 0.016),
        scan: 0.018 + domSmooth * (domProf.scan || 0)
      });
    } else {
      renderer.render(scene, camera);
    }

    // ---- 2D 叠加层（只留 UI 味的东西：叠眼小眼睛 / 飘字 / 准星）----
    var w = VW, h = VH;
    vctx.setTransform(1, 0, 0, 1, 0, 0);
    vctx.globalAlpha = 1; vctx.globalCompositeOperation = 'source-over';
    vctx.clearRect(0, 0, w, h);
    if (eyeLv > 0) {
      var eN = Math.min(8, eyeLv), bx = w / 2, by = h - 76;
      for (var sk = 1; sk <= eN; sk++) {
        var sxp = bx + (sk - (eN + 1) / 2) * 26, syp = by + Math.abs(sk - (eN + 1) / 2) * 3;
        var pop = (v.eyePopT && v.eyePopT[sk]) ? v.eyePopT[sk] / 0.35 : 0;
        vctx.save();
        vctx.fillStyle = 'rgba(18,3,4,0.82)';
        vctx.beginPath(); vctx.ellipse(sxp, syp, 10.5 * (1 + pop * 0.65), 6 * (1 + pop * 0.65), 0, 0, Math.PI * 2); vctx.fill();
        vctx.fillStyle = 'rgba(255,66,48,' + (0.82 + 0.18 * Math.sin(v.time * 7 + sk)) + ')';
        vctx.beginPath(); vctx.arc(sxp, syp, 3.0 * (1 + pop * 0.5), 0, Math.PI * 2); vctx.fill();
        if (pop > 0) { vctx.strokeStyle = 'rgba(255,120,90,' + (0.8 * pop) + ')'; vctx.lineWidth = 2; vctx.beginPath(); vctx.arc(sxp, syp, 14 + (1 - pop) * 26, 0, Math.PI * 2); vctx.stroke(); }
        vctx.restore();
      }
      if (v.stackFx) {
        for (var sfi = 0; sfi < v.stackFx.length; sfi++) {
          var sfx = v.stackFx[sfi], fa2 = Math.max(0, 1 - sfx.t);
          vctx.save();
          vctx.font = 'bold 22px "Songti SC","SimSun",serif'; vctx.textAlign = 'center';
          var txt = ['', '一重', '二重', '三重', '四重', '五重', '六重', '七重', '八重'][sfx.lv] + ' · 鬼眼';
          vctx.fillStyle = 'rgba(8,4,4,' + (0.55 * fa2) + ')';
          var tw = vctx.measureText(txt).width + 18;
          vctx.fillRect(w / 2 - tw / 2, h * 0.42 - sfx.t * 34 - 16, tw, 26);
          vctx.fillStyle = 'rgba(255,120,92,' + fa2 + ')';
          vctx.fillText(txt, w / 2, h * 0.42 - sfx.t * 34);
          vctx.restore();
        }
      }
    }
    if (medWorld && _tmpV) {
      _tmpV.set(medWorld.x, medWorld.y, medWorld.z).project(camera);
      if (_tmpV.z < 1 && Math.abs(_tmpV.x) < 1.08 && Math.abs(_tmpV.y) < 1.08) {
        var lx = (_tmpV.x * 0.5 + 0.5) * w, ly = (-_tmpV.y * 0.5 + 0.5) * h;
        vctx.save(); vctx.font = 'bold 15px "Songti SC","SimSun",serif'; vctx.textAlign = 'center';
        var mtxt = '媒 介' + (medWorld.cut ? ' · ' + medWorld.cut + '/3' : ' · 左键挥刀');
        var mwid = vctx.measureText(mtxt).width + 16;
        vctx.fillStyle = 'rgba(8,10,10,.66)'; vctx.fillRect(lx - mwid / 2, ly - 12, mwid, 20);
        vctx.fillStyle = 'rgba(190,226,238,.94)'; vctx.fillText(mtxt, lx, ly + 3.5);
        vctx.restore();
      }
    }
    if (medTrailWorld && !medWorld && _tmpV) {
      _tmpV.set(medTrailWorld.x, medTrailWorld.y, medTrailWorld.z).project(camera);
      if (_tmpV.z < 1 && Math.abs(_tmpV.x) < 1.05 && Math.abs(_tmpV.y) < 1.05) {
        var tlx = (_tmpV.x * 0.5 + 0.5) * w, tly = (-_tmpV.y * 0.5 + 0.5) * h;
        vctx.save(); vctx.font = 'bold 14px "Songti SC","SimSun",serif'; vctx.textAlign = 'center';
        var ttxt = '媒介脚印 · 左键隔空肢解（' + medTrailWorld.cut + '/3）';
        var twid = vctx.measureText(ttxt).width + 16;
        vctx.fillStyle = 'rgba(22,8,12,.76)'; vctx.fillRect(tlx - twid / 2, tly - 12, twid, 20);
        vctx.strokeStyle = 'rgba(228,110,120,.65)'; vctx.lineWidth = 1; vctx.strokeRect(tlx - twid / 2, tly - 12, twid, 20);
        vctx.fillStyle = 'rgba(205,244,252,.96)'; vctx.fillText(ttxt, tlx, tly + 3.5);
        vctx.restore();
      }
    }
    if (ghostSuppressHint && _tmpV) {
      _tmpV.set(ghostSuppressHint.x, ghostSuppressHint.y, ghostSuppressHint.z).project(camera);
      if (_tmpV.z < 1 && Math.abs(_tmpV.x) < 1.05 && Math.abs(_tmpV.y) < 1.05) {
        var slx = (_tmpV.x * 0.5 + 0.5) * w, sly = (-_tmpV.y * 0.5 + 0.5) * h;
        vctx.save(); vctx.font = '13px "Songti SC","SimSun",serif'; vctx.textAlign = 'center';
        var stxt = '灵异波动 · 需 ' + ghostSuppressHint.need + ' 层鬼眼看清真身';
        var swid = vctx.measureText(stxt).width + 14;
        vctx.fillStyle = 'rgba(20,4,6,.68)'; vctx.fillRect(slx - swid / 2, sly - 11, swid, 19);
        vctx.fillStyle = 'rgba(244,152,138,.92)'; vctx.fillText(stxt, slx, sly + 3);
        vctx.restore();
      }
    }
    // 柴刀鬼踩中脚印虚影媒介倒计时警报 + 隔空劈斩闪光
    if (slashWorldHint) {
      var cwTxt = '⚠ 柴刀鬼踩中脚印！血红虚影即将斩落（' + slashWorldHint.rem.toFixed(2) + 's · 速按 1 点红鬼烛代扛）';
      vctx.save();
      vctx.font = 'bold 13.5px "Songti SC","SimSun",serif'; vctx.textAlign = 'center';
      var cww = vctx.measureText(cwTxt).width + 26;
      var cwY = 78;
      vctx.fillStyle = 'rgba(42,6,8,' + (0.78 + 0.16 * Math.sin(v.time * 18)) + ')';
      vctx.fillRect(w / 2 - cww / 2, cwY - 14, cww, 24);
      vctx.strokeStyle = 'rgba(255,96,82,0.92)'; vctx.lineWidth = 1.2; vctx.strokeRect(w / 2 - cww / 2, cwY - 14, cww, 24);
      vctx.fillStyle = '#ffd0c4'; vctx.fillText(cwTxt, w / 2, cwY + 2);
      if (_tmpV) {
        _tmpV.set(slashWorldHint.x, slashWorldHint.y, slashWorldHint.z).project(camera);
        if (_tmpV.z < 1 && Math.abs(_tmpV.x) < 1.08 && Math.abs(_tmpV.y) < 1.08) {
          var shx = (_tmpV.x * 0.5 + 0.5) * w, shy = (-_tmpV.y * 0.5 + 0.5) * h;
          vctx.fillStyle = 'rgba(38,4,6,0.82)'; vctx.fillRect(shx - 54, shy - 12, 108, 20);
          vctx.fillStyle = '#ff9886'; vctx.fillText('你的虚影媒介', shx, shy + 3);
        }
      }
      vctx.restore();
    }
    if (st && st.chaidaoSlashFx && st.chaidaoSlashFx.t > 0) {
      var csK = st.chaidaoSlashFx.t / (st.chaidaoSlashFx.maxT || 0.95);
      vctx.save();
      vctx.strokeStyle = st.chaidaoSlashFx.blocked ? ('rgba(105,255,172,' + (0.85 * csK) + ')') : ('rgba(235,38,32,' + (0.92 * csK) + ')');
      vctx.lineWidth = 6.5 * csK;
      vctx.beginPath(); vctx.moveTo(w * 0.86, h * 0.12); vctx.lineTo(w * 0.14, h * 0.84); vctx.stroke();
      vctx.strokeStyle = 'rgba(255,235,210,' + (0.72 * csK) + ')';
      vctx.lineWidth = 1.8 * csK;
      vctx.beginPath(); vctx.moveTo(w * 0.84, h * 0.14); vctx.lineTo(w * 0.16, h * 0.82); vctx.stroke();
      vctx.restore();
    }
    // 柴刀隔空斩中媒介：猩红因果斩击闪光
    if (st && st.mediumSlashFx && st.mediumSlashFx.t > 0) {
      var msK = st.mediumSlashFx.t / (st.mediumSlashFx.maxT || 0.85);
      vctx.save();
      vctx.strokeStyle = 'rgba(255,90,96,' + (0.85 * msK) + ')';
      vctx.lineWidth = 3.5 * msK;
      vctx.beginPath(); vctx.moveTo(w * 0.16, h * 0.72); vctx.lineTo(w * 0.84, h * 0.24); vctx.stroke();
      vctx.strokeStyle = 'rgba(210,248,255,' + (0.75 * msK) + ')';
      vctx.lineWidth = 1.4 * msK;
      vctx.beginPath(); vctx.moveTo(w * 0.18, h * 0.70); vctx.lineTo(w * 0.82, h * 0.26); vctx.stroke();
      vctx.restore();
    }
    // 八音盒诅咒旋律氛围（边缘金紫脉动 + 顶部旋律进度条，最后 8 秒转血红警示）
    if (st && st.musicT > 0) {
      var mbUrg = st.musicT <= 8;
      var mbPulse = 0.55 + 0.45 * Math.sin(v.time * (mbUrg ? 9.5 : 4.2));
      vctx.save();
      var mbg = vctx.createRadialGradient(w / 2, h / 2, h * 0.36, w / 2, h / 2, h * 0.86);
      mbg.addColorStop(0, 'rgba(0,0,0,0)');
      mbg.addColorStop(1, mbUrg ? ('rgba(175,26,38,' + (0.34 * mbPulse) + ')') : ('rgba(178,136,78,' + (0.18 * mbPulse) + ')'));
      vctx.fillStyle = mbg; vctx.fillRect(0, 0, w, h);
      var mbFrac = Math.max(0, Math.min(1, st.musicT / 35));
      var bw = 210, bx0 = w / 2 - bw / 2, by0 = 14;
      vctx.fillStyle = 'rgba(10,8,12,0.72)'; vctx.fillRect(bx0, by0, bw, 22);
      vctx.strokeStyle = mbUrg ? 'rgba(235,88,78,0.85)' : 'rgba(218,184,112,0.65)'; vctx.lineWidth = 1; vctx.strokeRect(bx0, by0, bw, 22);
      vctx.fillStyle = mbUrg ? 'rgba(212,56,48,0.85)' : 'rgba(214,174,98,0.75)'; vctx.fillRect(bx0 + 2, by0 + 16, (bw - 4) * mbFrac, 4);
      vctx.font = '11px "Songti SC","SimSun",serif'; vctx.textAlign = 'center';
      vctx.fillStyle = mbUrg ? '#ffb2a4' : '#f0e2be';
      vctx.fillText((mbUrg ? '♪ 八音盒将终（索命！） ' : '♪ 八音盒诅咒护命 ') + st.musicT.toFixed(1) + 's', w / 2, by0 + 11.5);
      vctx.restore();
    }
    // 血衣遮蔽氛围（暗红血纱边纹）
    if (st && st.cloakT > 0) {
      vctx.save();
      var clg = vctx.createRadialGradient(w / 2, h / 2, h * 0.34, w / 2, h / 2, h * 0.82);
      clg.addColorStop(0, 'rgba(0,0,0,0)');
      clg.addColorStop(1, 'rgba(110,12,18,0.34)');
      vctx.fillStyle = clg; vctx.fillRect(0, 0, w, h);
      vctx.restore();
    }
    // 白鬼烛黑火氛围（阴冷暗紫光晕）
    if (st && st.whiteFxT > 0) {
      vctx.save();
      var wfg = vctx.createRadialGradient(w / 2, h / 2, h * 0.4, w / 2, h / 2, h * 0.9);
      wfg.addColorStop(0, 'rgba(0,0,0,0)');
      wfg.addColorStop(1, 'rgba(42,18,68,' + (0.24 + 0.08 * Math.sin(v.time * 8)) + ')');
      vctx.fillStyle = wfg; vctx.fillRect(0, 0, w, h);
      vctx.restore();
    }
    // 阴冷寒意 + 呼出白雾（未见厉鬼但距离极近时，边缘渗出淡蓝寒霜并随呼吸呼出白气——还原「气温骤降」）
    if (v.ghost && v.ghost.mode !== 'vanish' && !ghostVisibleNow && !eyeRed) {
      var cgDist = Math.hypot(v.ghost.x - p.x, v.ghost.y - p.y);
      if (cgDist < 190) {
        var cgK = Math.max(0, Math.min(1, (190 - cgDist) / 145)) * (0.65 + 0.35 * Math.sin(v.time * 4.5));
        vctx.save();
        var cgg = vctx.createRadialGradient(w / 2, h / 2, h * 0.34, w / 2, h / 2, h * 0.88);
        cgg.addColorStop(0, 'rgba(0,0,0,0)');
        cgg.addColorStop(1, 'rgba(128,188,220,' + (0.24 * cgK) + ')');
        vctx.fillStyle = cgg; vctx.fillRect(0, 0, w, h);
        // 镜头底部随呼吸周期飘散的淡白冷气
        var brCyc = (v.time * 0.52) % 1;
        var brA = Math.sin(brCyc * Math.PI) * cgK * 0.22;
        if (brA > 0.01) {
          var brY = h * (0.98 - brCyc * 0.22);
          var brR = 110 + brCyc * 120;
          var brG = vctx.createRadialGradient(w * 0.5, brY, 12, w * 0.5, brY, brR);
          brG.addColorStop(0, 'rgba(205,226,238,' + brA + ')');
          brG.addColorStop(1, 'rgba(205,226,238,0)');
          vctx.fillStyle = brG; vctx.fillRect(w * 0.5 - brR, brY - brR, brR * 2, brR * 2);
        }
        vctx.restore();
      }
    }
    // 重伤濒死心跳血雾（例如挥动老旧柴刀反噬 90% 血后的强烈濒死压迫）
    if (st && st.hp !== undefined && st.hp <= 30 && !st.ended) {
      var hpK = Math.max(0, Math.min(1, (32 - st.hp) / 30));
      var beat = Math.pow(Math.max(0, Math.sin(v.time * 5.2)), 4);
      vctx.save();
      var hpg = vctx.createRadialGradient(w / 2, h / 2, h * 0.32, w / 2, h / 2, h * 0.85);
      hpg.addColorStop(0, 'rgba(0,0,0,0)');
      hpg.addColorStop(1, 'rgba(160,12,18,' + (hpK * (0.22 + 0.24 * beat)) + ')');
      vctx.fillStyle = hpg; vctx.fillRect(0, 0, w, h);
      vctx.restore();
    }
    // （红鬼烛竖向进度条已迁移至高清 DOM+SVG 组件 #candle-hud，彻底告别 960×540 画布缩放模糊）
    // 六~八层静止鬼域实时倒计时 / 重启快捷提示条（让玩家清晰掌握剩余暂停时间）
    if (st && st.eyeLevel >= 6 && !st.ended) {
      var stBroke = !!(st.flags && st.flags.staticBroke);
      var isHighS = st.diff === 'A' || st.diff === 'S';
      var limS = (MR.ENGINE && MR.ENGINE.staticResistLimit) ? MR.ENGINE.staticResistLimit(st) : 5.5;
      var remS = Math.max(0, limS - (st.staticT || 0));
      var sy0 = st.musicT > 0 ? 44 : 14;
      var sbw = 276, sbx = w / 2 - sbw / 2;
      vctx.save();
      vctx.fillStyle = 'rgba(14,8,10,0.78)'; vctx.fillRect(sbx, sy0, sbw, 26);
      vctx.strokeStyle = stBroke ? 'rgba(235,78,68,0.85)' : 'rgba(236,192,110,0.78)'; vctx.lineWidth = 1; vctx.strokeRect(sbx, sy0, sbw, 26);
      if (!stBroke && isHighS) {
        var sFrac = Math.max(0, Math.min(1, remS / limS));
        vctx.fillStyle = remS < 1.5 ? 'rgba(232,76,68,0.86)' : 'rgba(224,186,104,0.82)';
        vctx.fillRect(sbx + 2, sy0 + 20, (sbw - 4) * sFrac, 4);
      }
      vctx.font = 'bold 11.5px "Songti SC","SimSun",serif'; vctx.textAlign = 'center';
      vctx.fillStyle = stBroke ? '#ff9e92' : '#f5e4be';
      var sLabel = stBroke
        ? '！高难厉鬼已破开静止鬼域'
        : (isHighS ? ('⏸ 静止鬼域压制中 · 剩 ' + remS.toFixed(1) + 's') : '⏸ 静止鬼域生效中 · 万物凝滞');
      if (st.eyeLevel >= 8 && !(st.flags && st.flags.used8)) sLabel += ' · [R 大重启]';
      else if (st.eyeLevel >= 7 && ((st.flags && st.flags.selfRewindCount) || 0) < ((MR.ENGINE && MR.ENGINE.SELF_REWIND_MAX) || 3)) sLabel += ' · [R 重启自身]';
      vctx.fillText(sLabel, w / 2, sy0 + 14.5);
      vctx.restore();
    }
    // 黄金盒 0.75 秒扣盖蓄力环（按住 3 / 左键 / 右键时在准星中央实时走满）
    if (st && st.boxCharge > 0) {
      var bTot = (MR.ENGINE && MR.ENGINE.BOX_HOLD) || 0.75;
      var bFrac = Math.max(0, Math.min(1, 1 - st.boxCharge / bTot));
      vctx.save();
      vctx.strokeStyle = 'rgba(200,168,96,0.28)'; vctx.lineWidth = 3;
      vctx.beginPath(); vctx.arc(w / 2, h / 2, 22, 0, Math.PI * 2); vctx.stroke();
      vctx.strokeStyle = 'rgba(242,208,122,0.95)'; vctx.lineWidth = 3;
      vctx.beginPath(); vctx.arc(w / 2, h / 2, 22, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * bFrac); vctx.stroke();
      vctx.font = 'bold 12px "Songti SC","SimSun",serif'; vctx.textAlign = 'center';
      vctx.fillStyle = 'rgba(246,226,164,0.95)';
      vctx.fillText('黄金封锁 ' + Math.max(0, st.boxCharge).toFixed(2) + 's', w / 2, h / 2 + 38);
      vctx.restore();
    }
    // 陷入厉鬼专属鬼域时的顶部暗纹提示（明确体现一鬼一域与鬼眼对抗）
    if (disor && st && !st.ended) {
      var dTopY = (st.musicT > 0 ? 44 : 14) + (st.eyeLevel >= 6 ? 32 : 0);
      var dTitle = '「' + domProf.name + '」' + (eyeLv > 0 ? ' · 猩红鬼域对抗中' : (candle ? ' · 红鬼烛庇护中' : ' · 已陷入厉鬼鬼域'));
      vctx.save();
      vctx.font = 'bold 12px "Songti SC","SimSun",serif'; vctx.textAlign = 'center';
      var dw = vctx.measureText(dTitle).width + 26;
      vctx.fillStyle = 'rgba(10,12,14,0.72)'; vctx.fillRect(w / 2 - dw / 2, dTopY, dw, 22);
      var dR = Math.round(domProf.pCol[0] * 255), dG = Math.round(domProf.pCol[1] * 255), dB = Math.round(domProf.pCol[2] * 255);
      vctx.strokeStyle = eyeLv > 0 ? 'rgba(232,74,64,0.78)' : ('rgba(' + dR + ',' + dG + ',' + dB + ',0.72)');
      vctx.lineWidth = 1; vctx.strokeRect(w / 2 - dw / 2, dTopY, dw, 22);
      vctx.fillStyle = eyeLv > 0 ? '#ffb8ae' : ('rgb(' + Math.min(255, dR + 70) + ',' + Math.min(255, dG + 70) + ',' + Math.min(255, dB + 70) + ')');
      vctx.fillText(dTitle, w / 2, dTopY + 15);
      vctx.restore();
    }
    vctx.fillStyle = eyeLv > 0 ? 'rgba(255,112,92,0.72)' : 'rgba(232,224,204,0.55)';
    vctx.beginPath(); vctx.arc(w / 2, h / 2, eyeLv > 0 ? 2.1 : 1.7, 0, Math.PI * 2); vctx.fill();
  }

  return {
    available: available, setWorld: setWorld, render: render, applySettings: applySettings,
    ready: function () { return ready; },
    debugInfo: function () { return { ready: ready, doors: doorObjs.length, lamps: lampMeshes.length, ws: WS, tp: TP }; }
  };
})();
