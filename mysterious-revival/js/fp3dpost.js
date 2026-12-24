/* 神秘复苏 · 真 3D 后处理管线（WebGL RenderTarget ping-pong，只依赖 three 核心）
   - 场景先渲进线性 RenderTarget（带 DepthTexture）
   - 亮度提取 → 半分辨率高斯模糊 → 1/4 分辨率宽模糊（两级泛光）
   - 合成 pass：色散 / 鬼眼边缘揉动 / 停时·回溯·袭击撕裂 / 远景景深 / 泛光 / 鬼眼压红 /
     ACES 色调映射 + sRGB / 暖调 + 暗部偏青 / 烛光 / 危险红边 / 暗角 / 颗粒 / 扫描线
   对外：MR.FP3DPOST.create(renderer, THREE, W, H) → { render(scene, camera, params), ok } */
window.MR = window.MR || {};
MR.FP3DPOST = (function () {
  'use strict';

  var VS = 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }';

  function create(renderer, THREE, W, H) {
    var isGL2 = !!(renderer.capabilities && renderer.capabilities.isWebGL2);

    function mkRT(w, h, depth) {
      var t = new THREE.WebGLRenderTarget(w, h, {
        minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, format: THREE.RGBAFormat,
        stencilBuffer: false, depthBuffer: !!depth
      });
      if (depth && isGL2) {
        try { t.depthTexture = new THREE.DepthTexture(w, h); t.depthTexture.type = THREE.UnsignedIntType; } catch (e) { t.depthTexture = null; }
      }
      return t;
    }
    var rtScene = mkRT(W, H, true);
    var bw = W >> 1, bh = H >> 1, qw = W >> 2, qh = H >> 2;
    var bA = mkRT(bw, bh), bB = mkRT(bw, bh), cA = mkRT(qw, qh), cB = mkRT(qw, qh);

    var qscene = new THREE.Scene();
    var qcam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
    var quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), null);
    quad.frustumCulled = false;
    qscene.add(quad);

    var matBright = new THREE.ShaderMaterial({
      uniforms: { tDiffuse: { value: null }, uThresh: { value: 0.62 }, uKnee: { value: 0.38 } },
      vertexShader: VS,
      fragmentShader: [
        'varying vec2 vUv; uniform sampler2D tDiffuse; uniform float uThresh; uniform float uKnee;',
        'void main(){',
        '  vec3 c = texture2D(tDiffuse, vUv).rgb;',
        '  float l = max(max(c.r, c.g), c.b);',
        '  float w = smoothstep(uThresh, uThresh + uKnee, l);',
        '  gl_FragColor = vec4(c * w, 1.0);',
        '}'
      ].join('\n'),
      depthTest: false, depthWrite: false
    });
    var matBlur = new THREE.ShaderMaterial({
      uniforms: { tDiffuse: { value: null }, uDir: { value: new THREE.Vector2(1 / bw, 0) } },
      vertexShader: VS,
      fragmentShader: [
        'varying vec2 vUv; uniform sampler2D tDiffuse; uniform vec2 uDir;',
        'void main(){',
        '  vec3 s = texture2D(tDiffuse, vUv).rgb * 0.227027;',
        '  s += (texture2D(tDiffuse, vUv + uDir * 1.3846).rgb + texture2D(tDiffuse, vUv - uDir * 1.3846).rgb) * 0.316216;',
        '  s += (texture2D(tDiffuse, vUv + uDir * 3.2308).rgb + texture2D(tDiffuse, vUv - uDir * 3.2308).rgb) * 0.070270;',
        '  gl_FragColor = vec4(s, 1.0);',
        '}'
      ].join('\n'),
      depthTest: false, depthWrite: false
    });

    var compU = {
      tScene: { value: null }, tBloom1: { value: null }, tBloom2: { value: null }, tDepth: { value: null },
      uRes: { value: new THREE.Vector2(W, H) },
      uTime: { value: 0 }, uExposure: { value: 1.0 }, uBloom: { value: 0.85 },
      uEye: { value: 0 }, uDanger: { value: 0 }, uCA: { value: 0 },
      uStop: { value: 0 }, uRewind: { value: 0 }, uAttack: { value: 0 },
      uCandle: { value: 0 }, uVig: { value: 0.72 }, uGrain: { value: 0.055 }, uScan: { value: 0.022 },
      uWob: { value: 0 }, uDarkAdapt: { value: 0 }, uHasDepth: { value: 0 }, uNear: { value: 0.06 }, uFar: { value: 90 },
      uDomK: { value: 0 }, uDomCol: { value: new THREE.Vector3(0.18, 0.28, 0.26) }, uDomDesat: { value: 0 }, uDomMode: { value: 0 }
    };
    var matComp = new THREE.ShaderMaterial({
      uniforms: compU,
      vertexShader: VS,
      fragmentShader: [
        'varying vec2 vUv;',
        'uniform sampler2D tScene, tBloom1, tBloom2, tDepth;',
        'uniform vec2 uRes;',
        'uniform float uTime, uExposure, uBloom, uEye, uDanger, uCA, uStop, uRewind, uAttack, uCandle, uVig, uGrain, uScan, uWob, uDarkAdapt, uHasDepth, uNear, uFar, uDomK, uDomDesat, uDomMode;',
        'uniform vec3 uDomCol;',
        'float hash(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123); }',
        'vec3 aces(vec3 x){ return clamp((x * (2.51 * x + 0.03)) / (x * (2.43 * x + 0.59) + 0.14), 0.0, 1.0); }',
        'float linD(float d){ float z = d * 2.0 - 1.0; return 2.0 * uNear * uFar / (uFar + uNear - z * (uFar - uNear)); }',
        'void main(){',
        '  vec2 uv = vUv;',
        '  vec2 cc = uv - 0.5;',
        '  float rad = length(cc);',
        '  float r2 = dot(cc, cc);',
        // 鬼眼：视野边缘像在呼吸
        '  if (uWob > 0.001) {',
        '    float e = smoothstep(0.05, 0.26, r2);',
        '    float ang = atan(cc.y, cc.x);',
        '    uv += normalize(cc + vec2(1e-5)) * e * uWob * (0.005 + 0.004 * sin(uTime * 5.1 + ang * 5.0));',
        '  }',
        // 停时 / 回溯 / 袭击 + 厉鬼专属鬼域空间畸变（镜鬼裂纹 / 鬼叫名信号撕裂）
        '  float shk = uStop * 0.5 + uRewind + uAttack;',
        '  if (uDomK > 0.02 && abs(uDomMode - 2.0) < 0.25) shk += uDomK * 0.42;',
        '  if (shk > 0.001) {',
        '    vec2 cell = vec2(floor(uv.y * 90.0), floor(uTime * 24.0));',
        '    float band = step(0.972 - 0.02 * shk, hash(cell));',
        '    uv.x += band * (hash(cell + 7.3) - 0.5) * 0.05 * shk;',
        '    uv.x += sin(uv.y * 34.0 + uTime * 26.0) * 0.005 * uRewind;',
        '    uv.y += (uRewind + uAttack) * 0.004 * sin(uTime * 61.0);',
        '  }',
        '  float mirrorCrack = 0.0;',
        '  if (uDomK > 0.02 && abs(uDomMode - 1.0) < 0.25) {',
        '    float c1 = abs((uv.x - 0.5) * 1.45 - (uv.y - 0.5) * 0.85 - 0.14);',
        '    float c2 = abs((uv.x - 0.5) * 0.92 + (uv.y - 0.5) * 1.35 + 0.18);',
        '    mirrorCrack = (smoothstep(0.0045, 0.0006, c1) + smoothstep(0.0040, 0.0005, c2)) * uDomK;',
        '    uv += vec2(step(0.0, (uv.x - 0.5) * 1.45 - (uv.y - 0.5) * 0.85 - 0.14) - 0.5, 0.0) * 0.008 * uDomK;',
        '  }',
        // 色散
        '  vec2 dir = cc / max(rad, 1e-4);',
        '  float ca = (0.0011 + uCA) * (0.3 + r2 * 3.0);',
        '  vec3 col;',
        '  col.r = texture2D(tScene, uv + dir * ca).r;',
        '  col.g = texture2D(tScene, uv).g;',
        '  col.b = texture2D(tScene, uv - dir * ca).b;',
        // 远景景深 + 轻量深度 SSAO（给墙角、门框、家具底面压出真实建筑接触阴影）
        '  if (uHasDepth > 0.5) {',
        '    float dist = linD(texture2D(tDepth, uv).x);',
        '    if (dist < 18.0) {',
        '      float ao = 0.0;',
        '      vec2 px = vec2(4.2, 4.2) / uRes;',
        '      vec2 px2 = vec2(9.0, 9.0) / uRes;',
        '      float d1 = linD(texture2D(tDepth, uv + vec2(px.x, 0.0)).x);',
        '      float d2 = linD(texture2D(tDepth, uv - vec2(px.x, 0.0)).x);',
        '      float d3 = linD(texture2D(tDepth, uv + vec2(0.0, px.y)).x);',
        '      float d4 = linD(texture2D(tDepth, uv - vec2(0.0, px.y)).x);',
        '      float d5 = linD(texture2D(tDepth, uv + vec2(px2.x, px2.y)).x);',
        '      float d6 = linD(texture2D(tDepth, uv - vec2(px2.x, px2.y)).x);',
        '      float d7 = linD(texture2D(tDepth, uv + vec2(px2.x, -px2.y)).x);',
        '      float d8 = linD(texture2D(tDepth, uv - vec2(px2.x, -px2.y)).x);',
        '      ao += smoothstep(0.02, 0.42, dist - d1) * step(dist - d1, 1.3);',
        '      ao += smoothstep(0.02, 0.42, dist - d2) * step(dist - d2, 1.3);',
        '      ao += smoothstep(0.02, 0.42, dist - d3) * step(dist - d3, 1.3);',
        '      ao += smoothstep(0.02, 0.42, dist - d4) * step(dist - d4, 1.3);',
        '      ao += smoothstep(0.03, 0.55, dist - d5) * step(dist - d5, 1.6);',
        '      ao += smoothstep(0.03, 0.55, dist - d6) * step(dist - d6, 1.6);',
        '      ao += smoothstep(0.03, 0.55, dist - d7) * step(dist - d7, 1.6);',
        '      ao += smoothstep(0.03, 0.55, dist - d8) * step(dist - d8, 1.6);',
        '      col *= 1.0 - clamp(ao * 0.075, 0.0, 0.40) * (1.0 - smoothstep(10.0, 18.0, dist));',
        '    }',
        '    float dof = smoothstep(11.0, 26.0, dist) * 0.65;',
        '    if (dof > 0.01) {',
        '      vec3 bl = col;',
        '      bl += texture2D(tScene, uv + vec2(0.0026, 0.0)).rgb;',
        '      bl += texture2D(tScene, uv - vec2(0.0026, 0.0)).rgb;',
        '      bl += texture2D(tScene, uv + vec2(0.0, 0.0026)).rgb;',
        '      bl += texture2D(tScene, uv - vec2(0.0, 0.0026)).rgb;',
        '      col = mix(col, bl * 0.2, dof);',
        '    }',
        '  }',
        // 泛光
        '  vec3 b1 = texture2D(tBloom1, vUv).rgb;',
        '  vec3 b2 = texture2D(tBloom2, vUv).rgb;',
        '  col += (b1 * 0.55 + b2 * 0.95) * uBloom * vec3(1.0, 0.95, 0.88);',
        // 鬼域专属后处理渲染（一鬼一域：青黑阴霾 / 灰败油画 / 碎镜寒裂 / 绝对黑暗 / 死讯重影 / 锈血残影）
        // 若玩家同时开启自身猩红鬼眼，视野中心由玩家鬼眼强行撑开、边缘保留厉鬼鬼域对抗拉扯！
        '  if (uDomK > 0.005) {',
        '    float contest = uEye > 0.01 ? mix(0.28, 1.0, smoothstep(0.06, 0.44, r2)) : 1.0;',
        '    float dk2 = uDomK * contest;',
        '    float dlum = dot(col, vec3(0.2126, 0.7152, 0.0722));',
        '    col = mix(col, vec3(dlum), dk2 * uDomDesat);',
        '    col = mix(col, col * (vec3(0.55) + uDomCol * 1.05) + uDomCol * 0.065, dk2 * 0.58);',
        '    if (mirrorCrack > 0.01) col += vec3(0.55, 0.78, 0.92) * mirrorCrack * 0.42;',
        '    if (abs(uDomMode - 2.0) < 0.25) {',
        '      vec3 ghostEcho = texture2D(tScene, uv + vec2(0.012 * dk2, 0.0)).rgb;',
        '      col = mix(col, ghostEcho * vec3(0.92, 0.90, 0.82), dk2 * 0.26);',
        '    }',
        '    if (abs(uDomMode - 3.0) < 0.25) {',
        '      float weave = (sin(vUv.x * uRes.x * 0.75) * sin(vUv.y * uRes.y * 0.75)) * 0.045 * dk2;',
        '      col += vec3(weave);',
        '    }',
        '    if (abs(uDomMode - 4.0) < 0.25) {',
        '      float crush = smoothstep(0.07, 0.34, r2) * dk2;',
        '      col *= 1.0 - crush * 0.74;',
        '      col += vec3(0.14, 0.01, 0.015) * crush * (0.5 + 0.5 * sin(uTime * 3.8));',
        '    }',
        '    if (abs(uDomMode - 5.0) < 0.25) {',
        '      float rustE = smoothstep(0.14, 0.52, r2) * dk2;',
        '      col += vec3(0.22, 0.03, 0.02) * rustE * (0.65 + 0.35 * sin(uTime * 6.2));',
        '    }',
        '  }',
        // 鬼眼渐进红染：1 层清透微红绝不挡视野，随层数（uEye 0.14→1.0）层层加深至浓烈血红
        '  if (uEye > 0.001) {',
        '    float edgeR = smoothstep(0.18, 0.56, r2);',
        '    vec3 redMul = vec3(1.14 + 0.22 * uEye, 0.88 - 0.44 * uEye, 0.86 - 0.46 * uEye);',
        '    col = mix(col, col * redMul + vec3(0.032 * uEye, 0.0, 0.0), 0.28 + 0.58 * uEye);',
        '    col += vec3(0.24, 0.015, 0.012) * edgeR * uEye * (0.48 + 0.32 * sin(uTime * 3.4));',
        '  }',
        // 曝光 + 暗适应冷月提亮 + ACES 电影色调映射 + sRGB
        '  if (uDarkAdapt > 0.001) {',
        '    float l0 = dot(col, vec3(0.2126, 0.7152, 0.0722));',
        '    float lift = (1.0 - smoothstep(0.0, 0.28, l0)) * uDarkAdapt;',
        '    col = mix(col, vec3(l0) * vec3(0.86, 0.96, 1.12), uDarkAdapt * 0.24);',
        '    col += vec3(0.018, 0.028, 0.038) * lift;',
        '  }',
        '  col = aces(col * uExposure);',
        '  col = pow(col, vec3(1.0 / 2.2));',
        // 《港诡实录 / 纸嫁衣》中式阴暗写实胶片调色：
        // 暗部沉入潮湿墨绿/阴蓝，保留朱砂红/血红/灯笼红高饱和穿透力，高光带泛黄老钨丝/纸钱暖调
        '  float lum = dot(col, vec3(0.2126, 0.7152, 0.0722));',
        '  float redDom = clamp((col.r - max(col.g, col.b)) * 2.4, 0.0, 1.0);',
        '  col = mix(vec3(lum), col, mix(0.84, 1.18, redDom));',
        '  col = mix(col, col * vec3(1.06, 0.99, 0.90), smoothstep(0.24, 0.80, lum) * 0.58);',
        '  col += vec3(-0.020, 0.011, 0.014) * (1.0 - smoothstep(0.0, 0.40, lum));',
        '  col.r += redDom * 0.035;',
        '  col = clamp((col - 0.5) * 1.09 + 0.5, 0.0, 1.0);',
        // 红鬼烛幽绿火光（偏向左手持烛方位，鬼靠近时随 uCandle 暴涨）
        '  if (uCandle > 0.001) {',
        '    float d = length((vUv - vec2(0.28, 0.88)) * vec2(1.15, 2.2));',
        '    col += vec3(0.20, 0.96, 0.52) * uCandle * 0.18 * exp(-d * 2.8);',
        '  }',
        // 危险红边
        '  float dk = max(uDanger, uAttack * 0.8);',
        '  if (dk > 0.01) {',
        '    float ed = smoothstep(0.16, 0.46, r2);',
        '    col = mix(col, vec3(0.42, 0.03, 0.025) + col * 0.35, ed * dk * 0.72);',
        '  }',
        // 暗角（暗适应时略微放松边缘压暗，视野更通透）
        '  col *= 1.0 - max(0.25, uVig - uDarkAdapt * 0.14) * smoothstep(0.12, 0.55, r2);',
        // 原生高清细腻电影胶片颗粒（告别 480×270 粗大马赛克噪点）+ 极轻扫描线
        '  float n = hash(floor(vUv * uRes) + floor(uTime * 18.0) * 17.3);',
        '  col += (n - 0.5) * uGrain * 0.62;',
        '  col *= 1.0 - uScan * 0.42 * (0.5 + 0.5 * sin(vUv.y * uRes.y * 3.14159));',
        '  gl_FragColor = vec4(clamp(col, 0.0, 1.0), 1.0);',
        '}'
      ].join('\n'),
      depthTest: false, depthWrite: false
    });

    function draw(mat, target) {
      quad.material = mat;
      renderer.setRenderTarget(target || null);
      renderer.render(qscene, qcam);
    }

    function render(scene, camera, p) {
      p = p || {};
      // 1) 场景 → 线性 RT
      renderer.setRenderTarget(rtScene);
      renderer.clear(true, true, true);
      renderer.render(scene, camera);
      // 2) 亮度提取
      matBright.uniforms.tDiffuse.value = rtScene.texture;
      matBright.uniforms.uThresh.value = p.thresh == null ? 0.60 : p.thresh;
      draw(matBright, bA);
      // 3) 半分辨率两向模糊
      matBlur.uniforms.tDiffuse.value = bA.texture; matBlur.uniforms.uDir.value.set(1.5 / bw, 0); draw(matBlur, bB);
      matBlur.uniforms.tDiffuse.value = bB.texture; matBlur.uniforms.uDir.value.set(0, 1.5 / bh); draw(matBlur, bA);
      // 4) 降采样到 1/4 再模糊一圈（宽光晕）
      matBlur.uniforms.tDiffuse.value = bA.texture; matBlur.uniforms.uDir.value.set(0, 0); draw(matBlur, cA);
      matBlur.uniforms.tDiffuse.value = cA.texture; matBlur.uniforms.uDir.value.set(2.2 / qw, 0); draw(matBlur, cB);
      matBlur.uniforms.tDiffuse.value = cB.texture; matBlur.uniforms.uDir.value.set(0, 2.2 / qh); draw(matBlur, cA);
      // 5) 合成
      compU.tScene.value = rtScene.texture;
      compU.tBloom1.value = bA.texture;
      compU.tBloom2.value = cA.texture;
      compU.tDepth.value = rtScene.depthTexture || null;
      compU.uHasDepth.value = (rtScene.depthTexture && isGL2) ? 1 : 0;
      compU.uTime.value = p.time || 0;
      compU.uExposure.value = p.exposure == null ? 1.0 : p.exposure;
      compU.uBloom.value = p.bloom == null ? 0.85 : p.bloom;
      compU.uEye.value = p.eye || 0;
      compU.uDanger.value = p.danger || 0;
      compU.uCA.value = p.ca || 0;
      compU.uStop.value = p.stop || 0;
      compU.uRewind.value = p.rewind || 0;
      compU.uAttack.value = p.attack || 0;
      compU.uCandle.value = p.candle || 0;
      compU.uVig.value = p.vig == null ? 0.72 : p.vig;
      compU.uGrain.value = p.grain == null ? 0.055 : p.grain;
      compU.uScan.value = p.scan == null ? 0.022 : p.scan;
      compU.uWob.value = p.wob || 0;
      compU.uDarkAdapt.value = p.darkAdapt || 0;
      compU.uDomK.value = p.domK || 0;
      if (p.domCol) compU.uDomCol.value.set(p.domCol[0], p.domCol[1], p.domCol[2]);
      compU.uDomDesat.value = p.domDesat || 0;
      compU.uDomMode.value = p.domMode || 0;
      compU.uNear.value = camera.near; compU.uFar.value = camera.far;
      draw(matComp, null);
      renderer.setRenderTarget(null);
    }

    return { render: render, ok: true };
  }

  return { create: create };
})();
