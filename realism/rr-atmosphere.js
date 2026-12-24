/* RealismRoleplay-sa v33: Atmosphere
 * (B) time-of-day ambient + atmospheric sky lighting (horizon glow, sun halo, fog tint)
 * (C) ray-marched volumetric clouds (camera-following sky layer, follows weather)
 * (D) screen-space sun rays (god rays) from the real sun position
 * (E) darker, high-contrast grade ("10x darker" setting, tunable 0..10)
 * Works on top of RRGfx / RRLantern through the window.__RR_POST chain.
 * Terminal: atmo | atmo on|off | atmo dark 0-10 | atmo clouds auto|0-1 | atmo rays 0-1.5 |
 *           atmo ambient 0-1 | atmo sky 0-1 | atmo quality auto|low|medium|high|ultra | atmo reset */
(function () {
  'use strict';
  if (window.RRAtmosphere) return;
  var VERSION = '1.0';
  var KEY = 'rr.atmo.v1';
  var CFG = window.RRAtmosphereConfig || {};
  var BASE = {
    enabled: true, quality: 'auto', darkness: 10, nightDarkness: 0.55, saturation: 1.08, vignette: 0.28,
    ambient: 0.7, atmosphere: 0.65, clouds: 'auto', cloudDensity: 1, cloudBase: 520, cloudTop: 1050, cloudSpeed: 1,
    rays: 0.75, raySamples: 48, adaptive: true
  };
  var D = {}; var k;
  for (k in BASE) D[k] = (CFG[k] !== undefined) ? CFG[k] : BASE[k];
  var S = {};
  function load() {
    var saved = {};
    try { saved = JSON.parse(localStorage.getItem(KEY) || '{}') || {}; } catch (e) { saved = {}; }
    for (var key in D) S[key] = (saved[key] !== undefined) ? saved[key] : D[key];
  }
  function save() {
    var o = {};
    for (var key in D) if (S[key] !== D[key]) o[key] = S[key];
    try { localStorage.setItem(KEY, JSON.stringify(o)); } catch (e) {}
  }
  load();

  var QUALITY = { low: { steps: 12, light: 2, rayDiv: 3 }, medium: { steps: 20, light: 3, rayDiv: 2 },
    high: { steps: 32, light: 4, rayDiv: 2 }, ultra: { steps: 48, light: 6, rayDiv: 1 } };
  var LEVELS = ['low', 'medium', 'high', 'ultra'];
  var autoLevel = 2; // starts at "high" in auto mode, adaptive moves it

  function clamp(v, a, b) { return v < a ? a : v > b ? b : v; }
  function num(v, d) { v = +v; return isFinite(v) ? v : d; }
  function smooth(a, b, x) { var t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); }
  function api() { return window.__WG_API || null; }
  function qualityName() {
    if (S.quality && S.quality !== 'auto' && QUALITY[S.quality]) return S.quality;
    return LEVELS[autoLevel];
  }

  // ---- time of day + weather --------------------------------------------------------------
  function hours() {
    var A = api(), m = 720;
    try { if (A && typeof A.time === 'function') { var t = A.time(); if (isFinite(t)) m = t; } } catch (e) {}
    return (((m % 1440) + 1440) % 1440) / 60;
  }
  function dayness(h) { return smooth(5, 7, h) * (1 - smooth(19.5, 21.5, h)); }
  function golden(h) { // 0..1, peaks around sunrise and sunset
    var a = 1 - clamp(Math.abs(h - 6.6) / 1.6, 0, 1), b = 1 - clamp(Math.abs(h - 19.6) / 1.6, 0, 1);
    return Math.max(a, b);
  }
  // SA weather ids -> cloud coverage
  var WEATHER_COVER = { 0: 0.22, 1: 0.38, 2: 0.25, 3: 0.4, 4: 0.78, 5: 0.4, 6: 0.22, 7: 0.78, 8: 0.92, 9: 0.6,
    10: 0.35, 11: 0.2, 12: 0.75, 13: 0.2, 14: 0.38, 15: 0.78, 16: 0.92, 17: 0.12, 18: 0.28, 19: 0.5, 20: 0 };
  function coverage() {
    if (S.clouds !== 'auto') return clamp(num(S.clouds, 0.4), 0, 1);
    var A = api(), w = 1;
    try { if (A && typeof A.weather === 'function') { var v = A.weather(); if (v != null && isFinite(v)) w = v | 0; } } catch (e) {}
    return WEATHER_COVER[w] !== undefined ? WEATHER_COVER[w] : 0.4;
  }
  function lighting(scene) {
    var out = { sun: null, hemi: null }, A = api();
    try { var R = A && A.render && A.render(); var L = R && R.lighting; if (L) { out.sun = L.sun || null; out.hemi = L.ambient || null; } } catch (e) {}
    if ((!out.sun || !out.hemi) && scene && scene.traverse) {
      var best = -1;
      scene.traverse(function (o) {
        if (o.isDirectionalLight && o.visible !== false && (o.intensity || 0) > best) { best = o.intensity || 0; if (!out.sun) out.sun = o; }
        if (o.isHemisphereLight && !out.hemi) out.hemi = o;
      });
    }
    return out;
  }

  // ---- (B) ambient / atmospheric tint applied to the game's own lights every frame ----------
  // The game rewrites its lights, fog and sky colour every frame before rendering, and __RR_POST
  // runs right after that update, so changes here last exactly one frame and never accumulate.
  // If the game did NOT rewrite a value since our last frame, start from the game's value again
  // instead of what we wrote, so tints never stack up frame after frame.
  function baseOf(c) {
    var m = c.__rrAtmo;
    if (m && c.r === m.or && c.g === m.og && c.b === m.ob) return m;
    return { r: c.r, g: c.g, b: c.b };
  }
  function tintColor(c, r, g, b, amt) {
    if (!c || typeof c.r !== 'number') return;
    var s = baseOf(c), base = { r: s.r, g: s.g, b: s.b };
    c.r = base.r + (base.r * r - base.r) * amt; c.g = base.g + (base.g * g - base.g) * amt; c.b = base.b + (base.b * b - base.b) * amt;
    try { Object.defineProperty(c, '__rrAtmo', { value: { r: base.r, g: base.g, b: base.b, or: c.r, og: c.g, ob: c.b }, configurable: true, writable: true, enumerable: false }); } catch (e) {}
  }
  function scaleNum(o, f) {
    var m = o.__rrAtmoI, base = (m && o.intensity === m.out) ? m.base : o.intensity;
    o.intensity = base * f;
    try { Object.defineProperty(o, '__rrAtmoI', { value: { base: base, out: o.intensity }, configurable: true, writable: true, enumerable: false }); } catch (e) {}
  }
  var lastTint = { day: 1, gold: 0, night: 0 };
  function applyLights(scene, L, h) {
    var day = dayness(h), gold = golden(h), night = 1 - day, amb = clamp(num(S.ambient, 0.7), 0, 1);
    lastTint = { day: day, gold: gold, night: night };
    if (amb <= 0) return;
    var hemi = L.hemi, sun = L.sun;
    if (hemi) {
      // warm golden-hour bounce, cool moonlit blue at night, slightly deeper ambient overall
      var r = 1 + 0.22 * gold - 0.25 * night, g = 1 + 0.06 * gold - 0.12 * night, b = 1 - 0.12 * gold + 0.18 * night;
      tintColor(hemi.color, r, g, b, amb);
      if (hemi.groundColor) tintColor(hemi.groundColor, 1 + 0.15 * gold - 0.3 * night, 1 - 0.05 * gold - 0.2 * night, 1 - 0.2 * gold, amb);
      if (typeof hemi.intensity === 'number') scaleNum(hemi, 1 - amb * (0.18 + 0.32 * night));
    }
    if (sun) {
      if (sun.color) tintColor(sun.color, 1 + 0.18 * gold, 1 - 0.04 * gold, 1 - 0.3 * gold, amb);
      if (typeof sun.intensity === 'number') scaleNum(sun, 1 + amb * 0.12 * day - amb * 0.35 * night);
    }
    var atm = clamp(num(S.atmosphere, 0.65), 0, 1);
    var fog = scene && scene.fog;
    if (fog && fog.color && atm > 0) {
      // aerial perspective: distance haze picks up blue by day, amber at golden hour, deep navy at night
      tintColor(fog.color, 0.92 + 0.25 * gold - 0.35 * night, 0.97 + 0.05 * gold - 0.3 * night, 1.06 - 0.2 * gold - 0.15 * night, atm * 0.6);
    }
  }

  // ---- three.js resources --------------------------------------------------------------------
  var T = null, failed = false, reason = '';
  var dome = null, domeMat = null, rt = null, rayA = null, rayB = null, qScene, qCam, quad, mMask, mBlur, mFinal, size, tmpV, tmpV2;

  var DOME_VS = 'varying vec3 vDir; void main(){ vDir = (modelMatrix * vec4(position,1.0)).xyz - cameraPosition; vec4 p = projectionMatrix * modelViewMatrix * vec4(position,1.0); gl_Position = p.xyww; }';
  var DOME_FS = [
    'uniform vec3 sunDir; uniform vec3 sunCol; uniform vec3 skyCol; uniform vec3 horizonCol; uniform vec3 camPos;',
    'uniform float time; uniform float coverage; uniform float density; uniform float steps; uniform float lightSteps;',
    'uniform float atmo; uniform float night; uniform float base; uniform float top; uniform float wind; uniform float gold;',
    'varying vec3 vDir;',
    'float hash(vec3 p){ p = fract(p*0.3183099 + 0.1); p *= 17.0; return fract(p.x*p.y*p.z*(p.x+p.y+p.z)); }',
    'float noise(vec3 x){ vec3 i = floor(x); vec3 f = fract(x); f = f*f*(3.0-2.0*f);',
    ' return mix(mix(mix(hash(i),hash(i+vec3(1.,0.,0.)),f.x),mix(hash(i+vec3(0.,1.,0.)),hash(i+vec3(1.,1.,0.)),f.x),f.y),',
    '  mix(mix(hash(i+vec3(0.,0.,1.)),hash(i+vec3(1.,0.,1.)),f.x),mix(hash(i+vec3(0.,1.,1.)),hash(i+vec3(1.,1.,1.)),f.x),f.y),f.z); }',
    'float fbm(vec3 p){ float a = 0.5, s = 0.0; for(int i=0;i<5;i++){ s += a*noise(p); p = p*2.03 + vec3(1.7,9.2,3.1); a *= 0.5; } return s; }',
    'float dens(vec3 p){',
    ' float h = (p.y - base) / (top - base); if(h < 0.0 || h > 1.0) return 0.0;',
    ' vec3 q = p*0.0011 + vec3(time*wind, 0.0, time*wind*0.6);',
    ' float n = fbm(q);',
    ' float prof = smoothstep(0.0,0.18,h) * (1.0 - smoothstep(0.55,1.0,h));',
    ' float d = n*prof - (1.0 - coverage)*0.62;',
    ' return smoothstep(0.0, 0.22, d) * density; }',
    'float hg(float c, float g){ float g2 = g*g; return (1.0-g2) / (12.566 * pow(1.0 + g2 - 2.0*g*c, 1.5)); }',
    'void main(){',
    ' vec3 d = normalize(vDir); float mu = dot(d, sunDir); float up = max(d.y, 0.0);',
    ' float sunUp = smoothstep(-0.12, 0.08, sunDir.y);',
    // atmospheric scattering layer: horizon glow (Rayleigh-ish) + sun halo (Mie)
    ' float hor = pow(1.0 - up, 5.0); float mie = pow(max(mu,0.0), 10.0)*0.6 + pow(max(mu,0.0), 90.0)*1.4;',
    ' vec3 glowCol = mix(horizonCol, sunCol, 0.35 + 0.4*gold);',
    ' vec3 atmC = glowCol*hor*(0.5 + 0.6*gold) + sunCol*mie*sunUp;',
    ' float atmA = clamp(atmo*(hor*(0.28 + 0.3*gold)*(1.0 - 0.6*night) + mie*0.35*sunUp), 0.0, 0.65) * smoothstep(-0.08, 0.0, d.y);',
    ' vec3 col = vec3(0.0); float T = 1.0;',
    ' if(d.y > 0.015 && coverage > 0.01 && steps > 0.5 && camPos.y < top){',
    '  float t0 = max((base - camPos.y) / d.y, 0.0); float t1 = (top - camPos.y) / d.y; t1 = min(t1, t0 + 4000.0);',
    '  float dt = (t1 - t0) / steps; float j = hash(vec3(gl_FragCoord.xy, time));',
    '  float ph = mix(hg(mu, 0.62), hg(mu, -0.25), 0.3);',
    '  vec3 sunL = sunCol * sunUp * 2.4; vec3 ambL = mix(skyCol, horizonCol, 0.3) * (0.9 - 0.5*night);',
    '  for(int i=0;i<64;i++){ if(float(i) >= steps) break;',
    '   vec3 p = camPos + d*(t0 + dt*(float(i) + j)); float den = dens(p);',
    '   if(den > 0.002){',
    '    float ld = 0.0; for(int s=0;s<6;s++){ if(float(s) >= lightSteps) break; ld += dens(p + sunDir*(float(s)+0.5)*70.0); }',
    '    float lt = exp(-ld*70.0*0.012); float powder = 1.0 - exp(-den*2.0);',
    '    float hgt = clamp((p.y - base)/(top - base), 0.0, 1.0);',
    '    vec3 L = sunL*lt*ph*powder*6.0 + ambL*(0.45 + 0.55*hgt);',
    '    float sig = den*0.012; float a = 1.0 - exp(-sig*dt);',
    '    col += T*a*L; T *= 1.0 - a; if(T < 0.02) break; }',
    '  }',
    '  float fade = smoothstep(0.015, 0.14, d.y); col *= fade; T = mix(1.0, T, fade);',
    ' }',
    ' float ca = 1.0 - T;',
    ' gl_FragColor = vec4(col + atmC*atmA*T, ca + atmA*T);',
    '}'
  ].join('\n');

  var VS = 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }';
  var MASK_FS = [
    'uniform sampler2D tColor; uniform vec2 sunUV; uniform float aspect; varying vec2 vUv;',
    'void main(){ vec3 c = texture2D(tColor, vUv).rgb; float l = dot(c, vec3(0.299,0.587,0.114));',
    ' float bright = smoothstep(0.62, 0.98, l); float sky = smoothstep(0.0, 0.15, c.b - c.r*0.6);',
    ' vec2 dv = (vUv - sunUV)*vec2(aspect,1.0); float near = 1.0 - smoothstep(0.0, 0.85, length(dv));',
    ' gl_FragColor = vec4(c * bright * mix(0.55, 1.0, sky) * near, 1.0); }'
  ].join('\n');
  var BLUR_FS = [
    'uniform sampler2D tMask; uniform vec2 sunUV; uniform float samples; uniform float decay; uniform float spread; varying vec2 vUv;',
    'void main(){ vec2 dlt = (vUv - sunUV) * spread / samples; vec2 uv = vUv; float w = 1.0; vec3 acc = vec3(0.0); float tot = 0.0;',
    ' for(int i=0;i<64;i++){ if(float(i) >= samples) break; uv -= dlt; acc += texture2D(tMask, uv).rgb * w; tot += w; w *= decay; }',
    ' gl_FragColor = vec4(acc / max(tot, 1.0) * 2.2, 1.0); }'
  ].join('\n');
  var FINAL_FS = [
    'uniform sampler2D tColor; uniform sampler2D tRays; uniform float rays; uniform vec3 rayCol;',
    'uniform float exposure; uniform float contrast; uniform float toe; uniform float saturation; uniform float vignette; uniform vec3 grade;',
    'varying vec2 vUv;',
    'void main(){ vec3 c = texture2D(tColor, vUv).rgb;',
    ' c += texture2D(tRays, vUv).rgb * rayCol * rays;',
    ' vec3 lin = pow(max(c, vec3(0.0)), vec3(2.2)) * exposure * grade;',
    ' vec3 lg = log2(max(lin, vec3(1e-5)) / 0.18) * contrast; lin = 0.18 * exp2(lg);',
    ' lin = lin*lin / (lin + vec3(toe));',
    ' lin = lin / (1.0 + lin*0.12) * 1.12;',
    ' float l = dot(lin, vec3(0.2126,0.7152,0.0722)); lin = max(mix(vec3(l), lin, saturation), vec3(0.0));',
    ' vec2 v = vUv - 0.5; lin *= 1.0 - vignette * smoothstep(0.25, 0.85, dot(v,v)*2.2);',
    ' gl_FragColor = vec4(pow(clamp(lin, 0.0, 1.0), vec3(1.0/2.2)), 1.0); }'
  ].join('\n');

  function build(r) {
    T = window.__WG_THREE;
    if (!T) { reason = 'three.js not ready'; return false; }
    var V3 = function (x, y, z) { return { value: new T.Vector3(x || 0, y || 0, z || 0) }; };
    var C = function (x, y, z) { return { value: new T.Color(x, y, z) }; };
    var F = function (v) { return { value: v || 0 }; };
    domeMat = new T.ShaderMaterial({
      vertexShader: DOME_VS, fragmentShader: DOME_FS, side: T.BackSide, transparent: true, depthWrite: false, depthTest: true,
      fog: false, lights: false, premultipliedAlpha: true,
      uniforms: { sunDir: V3(0, 1, 0), sunCol: C(1, 0.95, 0.85), skyCol: C(0.5, 0.6, 0.75), horizonCol: C(0.7, 0.72, 0.75), camPos: V3(),
        time: F(), coverage: F(0.4), density: F(1), steps: F(20), lightSteps: F(3), atmo: F(0.6), night: F(), base: F(520), top: F(1050), wind: F(0.01), gold: F() }
    });
    dome = new T.Mesh(new T.SphereGeometry(1, 48, 24), domeMat);
    dome.name = 'rr-atmosphere-sky'; dome.frustumCulled = false; dome.renderOrder = -10; dome.matrixAutoUpdate = true;
    dome.userData.rrAtmosphere = true; dome.castShadow = false; dome.receiveShadow = false;
    qScene = new T.Scene(); qCam = new T.OrthographicCamera(-1, 1, 1, -1, 0, 1);
    quad = new T.Mesh(new T.PlaneGeometry(2, 2)); quad.frustumCulled = false; qScene.add(quad);
    var pm = function (fs, u) { return new T.ShaderMaterial({ vertexShader: VS, fragmentShader: fs, uniforms: u, depthTest: false, depthWrite: false }); };
    mMask = pm(MASK_FS, { tColor: { value: null }, sunUV: { value: new T.Vector2(0.5, 0.5) }, aspect: F(1) });
    mBlur = pm(BLUR_FS, { tMask: { value: null }, sunUV: { value: new T.Vector2(0.5, 0.5) }, samples: F(48), decay: F(0.965), spread: F(0.9) });
    mFinal = pm(FINAL_FS, { tColor: { value: null }, tRays: { value: null }, rays: F(), rayCol: C(1, 0.9, 0.75), exposure: F(1), contrast: F(1),
      toe: F(0.0001), saturation: F(1), vignette: F(), grade: C(1, 1, 1) });
    size = new T.Vector2(); tmpV = new T.Vector3(); tmpV2 = new T.Vector3();
    return true;
  }
  function target(w, h, depth) {
    return new T.WebGLRenderTarget(w, h, { minFilter: T.LinearFilter, magFilter: T.LinearFilter, depthBuffer: !!depth });
  }
  function ensureTargets(r) {
    r.getDrawingBufferSize(size);
    var w = Math.max(1, size.x | 0), h = Math.max(1, size.y | 0), div = QUALITY[qualityName()].rayDiv + 1;
    if (!rt) { rt = target(w, h, true); rayA = target(1, 1); rayB = target(1, 1); }
    if (rt.width !== w || rt.height !== h) rt.setSize(w, h);
    var rw = Math.max(1, (w / div) | 0), rh = Math.max(1, (h / div) | 0);
    if (rayA.width !== rw || rayA.height !== rh) { rayA.setSize(rw, rh); rayB.setSize(rw, rh); }
  }
  function pass(r, m, out) { quad.material = m; r.setRenderTarget(out); r.render(qScene, qCam); }

  // ---- (E) grade numbers from the darkness setting -------------------------------------------
  function gradeParams(night) {
    var d = clamp(num(S.darkness, 10), 0, 10) / 10, nd = clamp(num(S.nightDarkness, 0.55), 0, 1) * night;
    return {
      exposure: (1 - 0.25 * d) * (1 - 0.35 * nd),
      contrast: 1 + 0.3 * d,
      toe: 0.0001 + 0.03 * d + 0.02 * nd,
      saturation: 1 + (num(S.saturation, 1.08) - 1) * Math.max(d, 0.3),
      vignette: clamp(num(S.vignette, 0.28), 0, 1) * Math.max(d, 0.3)
    };
  }

  // ---- per-frame ------------------------------------------------------------------------------
  var frame = 0, lastT = 0, slowFor = 0, fastFor = 0, fpsAvg = 60, sunInfo = { vis: 0 };
  function adapt() {
    var now = (typeof performance !== 'undefined' && performance.now) ? performance.now() : Date.now();
    if (lastT) {
      var dt = now - lastT;
      if (dt > 0 && dt < 500) fpsAvg = fpsAvg * 0.95 + (1000 / dt) * 0.05;
      if (S.adaptive && S.quality === 'auto') {
        if (fpsAvg < 42) { slowFor += dt; fastFor = 0; } else if (fpsAvg > 57) { fastFor += dt; slowFor = 0; } else { slowFor = fastFor = 0; }
        if (slowFor > 2500 && autoLevel > 0) { autoLevel--; slowFor = 0; }
        if (fastFor > 9000 && autoLevel < 2) { autoLevel++; fastFor = 0; }
      }
    }
    lastT = now;
  }
  function updateDome(scene, camera, L, h) {
    if (!dome) return;
    if (dome.parent !== scene) { if (dome.parent && dome.parent.remove) dome.parent.remove(dome); scene.add(dome); }
    var cov = coverage(), q = QUALITY[qualityName()], u = domeMat.uniforms, day = lastTint.day;
    var far = (camera && camera.far) || 1000;
    dome.visible = true;
    camera.getWorldPosition ? camera.getWorldPosition(tmpV) : tmpV.copy(camera.position);
    dome.position.copy(tmpV); dome.scale.setScalar(far * 0.9);
    u.camPos.value.copy(tmpV);
    var sun = L.sun;
    if (sun && sun.position) {
      tmpV2.copy(sun.position); if (sun.target && sun.target.position) tmpV2.sub(sun.target.position);
      if (tmpV2.lengthSq() > 1e-6) u.sunDir.value.copy(tmpV2.normalize());
    } else { // fallback: sun arc from the clock
      var a = (h - 6) / 12 * Math.PI; u.sunDir.value.set(Math.cos(a) * 0.8, Math.sin(a), 0.35).normalize();
    }
    if (sun && sun.color) { var si = Math.min(1.5, (sun.intensity || 1)); u.sunCol.value.setRGB(sun.color.r * si, sun.color.g * si, sun.color.b * si); }
    if (L.hemi && L.hemi.color) u.skyCol.value.copy(L.hemi.color);
    var hc = (scene.fog && scene.fog.color) || (scene.background && scene.background.isColor && scene.background);
    if (hc) u.horizonCol.value.copy(hc);
    var t = ((typeof performance !== 'undefined' && performance.now) ? performance.now() : Date.now()) / 1000;
    u.time.value = t % 100000;
    u.coverage.value = cov; u.density.value = clamp(num(S.cloudDensity, 1), 0.1, 3) * (0.85 + 0.3 * cov);
    u.steps.value = cov > 0.01 ? q.steps : 0; u.lightSteps.value = q.light;
    u.atmo.value = clamp(num(S.atmosphere, 0.65), 0, 1); u.night.value = 1 - day; u.gold.value = lastTint.gold;
    u.base.value = num(S.cloudBase, 520); u.top.value = Math.max(u.base.value + 100, num(S.cloudTop, 1050));
    u.wind.value = 0.004 * clamp(num(S.cloudSpeed, 1), 0, 10);
  }
  function hideDome() { if (dome) dome.visible = false; }
  function sunScreen(camera) {
    sunInfo.vis = 0;
    if (!domeMat || !camera) return sunInfo;
    var sd = domeMat.uniforms.sunDir.value;
    tmpV2.copy(domeMat.uniforms.camPos.value).addScaledVector(sd, 1000);
    if (!tmpV2.project) return sunInfo;
    tmpV2.project(camera);
    var x = tmpV2.x * 0.5 + 0.5, y = tmpV2.y * 0.5 + 0.5, behind = tmpV2.z > 1;
    var cd = camera.getWorldDirection ? camera.getWorldDirection(tmpV).dot(sd) : 1;
    var onScreen = 1 - smooth(0.0, 0.45, Math.max(Math.abs(x - 0.5), Math.abs(y - 0.5)) - 0.5);
    sunInfo.x = x; sunInfo.y = y;
    sunInfo.vis = (behind || cd <= 0) ? 0 : clamp(cd, 0, 1) * onScreen * smooth(-0.05, 0.12, sd.y) * lastTint.day;
    return sunInfo;
  }

  var prior = null, installed = false, busy = false, hookFn = null;
  function runFrame(r, scene, camera) {
    frame++; adapt();
    var h = hours(), L = lighting(scene);
    applyLights(scene, L, h);
    if (!T && !failed) { if (!build(r)) return prior ? !!prior(r, scene, camera) : false; }
    if (!T) return prior ? !!prior(r, scene, camera) : false;
    if (r.xr && r.xr.isPresenting) { hideDome(); return prior ? !!prior(r, scene, camera) : false; }
    updateDome(scene, camera, L, h);

    var g = gradeParams(1 - lastTint.day), rays = clamp(num(S.rays, 0.75), 0, 1.5);
    var lanternRays = window.RRLantern && window.RRLantern.active && window.RRLantern.active();
    if (lanternRays) rays *= 0.35; // Lantern already draws its own shafts
    var sn = sunScreen(camera), wantRays = rays > 0.01 && sn.vis > 0.01;
    var wantGrade = num(S.darkness, 10) > 0 || num(S.nightDarkness, 0) > 0 || wantRays;
    if (!wantGrade) return prior ? !!prior(r, scene, camera) : false;

    ensureTargets(r);
    var prevTarget = r.getRenderTarget(), prevAuto = r.autoClear;
    r.setRenderTarget(rt);
    var done = false;
    if (prior) { done = !!prior(r, scene, camera); }
    if (!done) { r.setRenderTarget(rt); r.autoClear = true; r.clear(); r.render(scene, camera); }
    r.autoClear = false;
    var aspect = rt.width / Math.max(1, rt.height);
    if (wantRays) {
      mMask.uniforms.tColor.value = rt.texture; mMask.uniforms.sunUV.value.set(sn.x, sn.y); mMask.uniforms.aspect.value = aspect;
      pass(r, mMask, rayA);
      var smp = clamp(num(S.raySamples, 48), 8, 64) / (qualityName() === 'low' ? 2 : 1);
      mBlur.uniforms.tMask.value = rayA.texture; mBlur.uniforms.sunUV.value.set(sn.x, sn.y); mBlur.uniforms.samples.value = smp;
      pass(r, mBlur, rayB);
    }
    var fu = mFinal.uniforms, day = lastTint.day, gold = lastTint.gold, amb = clamp(num(S.ambient, 0.7), 0, 1);
    fu.tColor.value = rt.texture; fu.tRays.value = rayB.texture; fu.rays.value = wantRays ? rays * sn.vis : 0;
    var sc = domeMat.uniforms.sunCol.value; fu.rayCol.value.setRGB(Math.min(1, sc.r), Math.min(1, sc.g), Math.min(1, sc.b));
    fu.exposure.value = g.exposure; fu.contrast.value = g.contrast; fu.toe.value = g.toe; fu.saturation.value = g.saturation; fu.vignette.value = g.vignette;
    // ambient colour grade: warm at golden hour, cool blue at night
    var night = 1 - day;
    fu.grade.value.setRGB(1 + amb * (0.08 * gold - 0.12 * night), 1 + amb * (0.01 * gold - 0.05 * night), 1 + amb * (-0.08 * gold + 0.12 * night));
    pass(r, mFinal, prevTarget);
    r.autoClear = prevAuto;
    return true;
  }
  function hook(r, scene, camera) {
    if (busy) return false; // never re-enter (protects against hook loops)
    if (!S.enabled || failed || !scene || !camera) { hideDome(); return prior ? !!prior(r, scene, camera) : false; }
    busy = true;
    try { return runFrame(r, scene, camera); }
    catch (e) {
      failed = true; reason = String(e && e.message || e); hideDome();
      console.warn('[RR atmosphere] disabled after error', e);
      try { r.setRenderTarget(null); } catch (e2) {}
      try { return prior ? !!prior(r, scene, camera) : false; } catch (e3) { return false; }
    } finally { busy = false; }
  }
  function install() {
    if (installed) return;
    installed = true;
    prior = (typeof window.__RR_POST === 'function') ? window.__RR_POST : null;
    hookFn = hook; window.__RR_POST = hookFn;
  }
  // Install after rr-lantern's own 2 s re-hook check, so the chain is gfx -> lantern -> atmosphere.
  setTimeout(install, 2600);
  setInterval(function () { // if the game dropped the hook (it unsets it after an error), put ours back
    if (installed && typeof window.__RR_POST !== 'function' && !failed) window.__RR_POST = hookFn;
  }, 3000);

  // ---- public API + terminal ------------------------------------------------------------------
  function set(key, v) {
    if (!(key in D)) return false;
    if (key === 'clouds') v = (v === 'auto') ? 'auto' : clamp(num(v, 0.4), 0, 1);
    else if (key === 'quality') { if (v !== 'auto' && !QUALITY[v]) return false; }
    else if (typeof D[key] === 'boolean') v = (v === true || v === 'on' || v === 'true' || v === 1);
    else v = num(v, D[key]);
    S[key] = v; if (key === 'enabled' && v) failed = false;
    if (key === 'enabled' && !v) hideDome();
    save(); return true;
  }
  function status() {
    return { version: VERSION, enabled: !!S.enabled, installed: installed, active: !!(S.enabled && T && !failed), failed: failed, reason: reason,
      quality: qualityName(), fps: Math.round(fpsAvg), coverage: coverage(), darkness: S.darkness, rays: S.rays, ambient: S.ambient,
      atmosphere: S.atmosphere, clouds: S.clouds, sunVisible: +(sunInfo.vis || 0).toFixed(2), grade: gradeParams(1 - lastTint.day) };
  }
  window.RRAtmosphere = {
    version: VERSION, get: function (key) { return S[key]; }, set: set, status: status,
    enable: function () { return set('enabled', true); }, disable: function () { return set('enabled', false); },
    reset: function () { try { localStorage.removeItem(KEY); } catch (e) {} load(); failed = false; return true; },
    grade: gradeParams, coverage: coverage,
    _install: install, _hook: function () { return hookFn; }, _frame: hook, _applyLights: applyLights, _lighting: lighting,
    _shaders: { dome: DOME_FS, final: FINAL_FS, blur: BLUR_FS, mask: MASK_FS }
  };

  var MAP = { dark: 'darkness', darkness: 'darkness', clouds: 'clouds', rays: 'rays', ambient: 'ambient', sky: 'atmosphere', atmosphere: 'atmosphere',
    quality: 'quality', density: 'cloudDensity', speed: 'cloudSpeed', night: 'nightDarkness', vignette: 'vignette', adaptive: 'adaptive' };
  function term(a) {
    a = a || [];
    var p = function (s) { if (window.RRTerminal && window.RRTerminal.print) window.RRTerminal.print(s); return s; };
    var c = String(a[0] || '').toLowerCase();
    if (!c || c === 'status') { var st = status(); return p('atmosphere ' + (st.active ? 'ON' : st.enabled ? 'waiting (' + (st.reason || 'starting') + ')' : 'OFF') + ' | dark ' + st.darkness + '/10 | clouds ' + st.clouds + ' (' + st.coverage.toFixed(2) + ') | rays ' + st.rays + ' | ambient ' + st.ambient + ' | sky ' + st.atmosphere + ' | quality ' + st.quality + ' | ' + st.fps + ' fps'); }
    if (c === 'on' || c === 'off') { set('enabled', c === 'on'); return p('atmosphere ' + c); }
    if (c === 'reset') { window.RRAtmosphere.reset(); return p('atmosphere settings reset to defaults'); }
    if (MAP[c] && a[1] !== undefined) { var ok = set(MAP[c], String(a[1]).toLowerCase() === 'auto' ? 'auto' : (MAP[c] === 'quality' ? String(a[1]).toLowerCase() : a[1])); return p(ok ? ('atmo ' + c + ' = ' + S[MAP[c]]) : 'bad value'); }
    return p('usage: atmo [on|off|reset|dark 0-10|clouds auto|0-1|rays 0-1.5|ambient 0-1|sky 0-1|quality auto|low|medium|high|ultra|density 0.2-2|speed 0-5|night 0-1]');
  }
  var TERM = [['atmo', 'atmosphere'], 'atmo [on|off|dark 0-10|clouds auto|0-1|rays 0-1.5|ambient 0-1|sky 0-1|quality ...|reset]', 'Sky lighting, volumetric clouds, sun rays and darker shading', term];
  if (window.RRTerminal && window.RRTerminal.cmd) window.RRTerminal.cmd.apply(null, TERM);
  else (window.__RR_TERM_QUEUE = window.__RR_TERM_QUEUE || []).push(TERM);
})();
