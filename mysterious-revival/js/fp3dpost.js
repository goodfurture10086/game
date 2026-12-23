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
      uWob: { value: 0 }, uHasDepth: { value: 0 }, uNear: { value: 0.06 }, uFar: { value: 90 }
    };
    var matComp = new THREE.ShaderMaterial({
      uniforms: compU,
      vertexShader: VS,
      fragmentShader: [
        'varying vec2 vUv;',
        'uniform sampler2D tScene, tBloom1, tBloom2, tDepth;',
        'uniform vec2 uRes;',
        'uniform float uTime, uExposure, uBloom, uEye, uDanger, uCA, uStop, uRewind, uAttack, uCandle, uVig, uGrain, uScan, uWob, uHasDepth, uNear, uFar;',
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
        // 停时 / 回溯 / 袭击：横向撕裂 + 抖动
        '  float shk = uStop * 0.5 + uRewind + uAttack;',
        '  if (shk > 0.001) {',
        '    vec2 cell = vec2(floor(uv.y * 90.0), floor(uTime * 24.0));',
        '    float band = step(0.972 - 0.02 * shk, hash(cell));',
        '    uv.x += band * (hash(cell + 7.3) - 0.5) * 0.05 * shk;',
        '    uv.x += sin(uv.y * 34.0 + uTime * 26.0) * 0.005 * uRewind;',
        '    uv.y += (uRewind + uAttack) * 0.004 * sin(uTime * 61.0);',
        '  }',
        // 色散
        '  vec2 dir = cc / max(rad, 1e-4);',
        '  float ca = (0.0011 + uCA) * (0.3 + r2 * 3.0);',
        '  vec3 col;',
        '  col.r = texture2D(tScene, uv + dir * ca).r;',
        '  col.g = texture2D(tScene, uv).g;',
        '  col.b = texture2D(tScene, uv - dir * ca).b;',
        // 远景景深
        '  if (uHasDepth > 0.5) {',
        '    float dist = linD(texture2D(tDepth, uv).x);',
        '    float dof = smoothstep(9.0, 24.0, dist) * 0.85;',
        '    if (dof > 0.01) {',
        '      vec3 bl = col;',
        '      bl += texture2D(tScene, uv + vec2(0.0034, 0.0)).rgb;',
        '      bl += texture2D(tScene, uv - vec2(0.0034, 0.0)).rgb;',
        '      bl += texture2D(tScene, uv + vec2(0.0, 0.0034)).rgb;',
        '      bl += texture2D(tScene, uv - vec2(0.0, 0.0034)).rgb;',
        '      col = mix(col, bl * 0.2, dof);',
        '    }',
        '  }',
        // 泛光
        '  vec3 b1 = texture2D(tBloom1, vUv).rgb;',
        '  vec3 b2 = texture2D(tBloom2, vUv).rgb;',
        '  col += (b1 * 0.55 + b2 * 0.95) * uBloom * vec3(1.0, 0.95, 0.88);',
        // 鬼眼渐进红染：1 层清透微红绝不挡视野，随层数（uEye 0.14→1.0）层层加深至浓烈血红
        '  if (uEye > 0.001) {',
        '    float edgeR = smoothstep(0.18, 0.56, r2);',
        '    vec3 redMul = vec3(1.14 + 0.22 * uEye, 0.88 - 0.44 * uEye, 0.86 - 0.46 * uEye);',
        '    col = mix(col, col * redMul + vec3(0.032 * uEye, 0.0, 0.0), 0.28 + 0.58 * uEye);',
        '    col += vec3(0.24, 0.015, 0.012) * edgeR * uEye * (0.48 + 0.32 * sin(uTime * 3.4));',
        '  }',
        // 曝光 + ACES + sRGB
        '  col = aces(col * uExposure);',
        '  col = pow(col, vec3(1.0 / 2.2));',
        // 调色
        '  float lum = dot(col, vec3(0.2126, 0.7152, 0.0722));',
        '  col = mix(col, col * vec3(1.045, 1.0, 0.93), 0.5);',
        '  col += vec3(-0.012, 0.004, 0.012) * (1.0 - smoothstep(0.0, 0.35, lum));',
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
        // 暗角
        '  col *= 1.0 - uVig * smoothstep(0.10, 0.52, r2);',
        // 颗粒 + 扫描线
        '  float n = hash(floor(vUv * vec2(480.0, 270.0)) + floor(uTime * 11.0) * 17.3);',
        '  col += (n - 0.5) * uGrain;',
        '  col *= 1.0 - uScan * (0.5 + 0.5 * sin(vUv.y * uRes.y * 3.14159));',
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
      compU.uNear.value = camera.near; compU.uFar.value = camera.far;
      draw(matComp, null);
      renderer.setRenderTarget(null);
    }

    return { render: render, ok: true };
  }

  return { create: create };
})();
