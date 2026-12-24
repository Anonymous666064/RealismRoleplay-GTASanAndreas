/*
 * rr-lantern.js  (Realism Roleplay v30)
 * Lantern lighting & shader pipeline, adapted for the game's runtime renderer.
 *
 * Ported and adapted from Lantern (https://github.com/Nyaughh/lantern):
 *   - temporal reconstruction (Halton 8-phase jitter, reprojected history)
 *   - scatter pass (depth-reconstructed haze, sun in-scatter, god rays, ambient occlusion)
 *   - defocus pass (12-tap golden-angle disk blur with autofocus)
 *   - composite (edge-directed AA, filmic curve, sRGB)
 *   - adaptive quality Budget (tiers 'auto' | 'high' | 'balanced' | 'low')
 * Lantern's baked probe volumes / lightmaps need an offline bake of a fixed scene and do not
 * transfer to this game's streamed world; they are replaced by a runtime hemisphere ambient.
 *
 * Lantern license:
 * MIT License
 * Copyright (c) 2026 Lantern contributors
 * Permission is hereby granted, free of charge, to any person obtaining a copy of this software
 * and associated documentation files (the "Software"), to deal in the Software without
 * restriction, including without limitation the rights to use, copy, modify, merge, publish,
 * distribute, sublicense, and/or sell copies of the Software, and to permit persons to whom the
 * Software is furnished to do so, subject to the following conditions:
 * The above copyright notice and this permission notice shall be included in all copies or
 * substantial portions of the Software.
 * THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR IMPLIED, INCLUDING
 * BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY, FITNESS FOR A PARTICULAR PURPOSE AND
 * NONINFRINGEMENT. IN NO EVENT SHALL THE AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM,
 * DAMAGES OR OTHER LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
 * OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE SOFTWARE.
 */
(function () {
  'use strict';
  if (window.RRLantern) return;

  var KEY = 'rr.lantern.v1';
  var PRESETS = {
    off:       { enabled: false },
    low:       { enabled: true, quality: 'low',      taa: true,  ao: 0,    shafts: 0.35, haze: 0.25, dof: false, ambient: 0.25, aa: 0.8 },
    balanced:  { enabled: true, quality: 'balanced', taa: true,  ao: 0.6,  shafts: 0.5,  haze: 0.35, dof: false, ambient: 0.35, aa: 0.7 },
    high:      { enabled: true, quality: 'high',     taa: true,  ao: 0.85, shafts: 0.65, haze: 0.4,  dof: false, ambient: 0.4,  aa: 0.6 },
    cinematic: { enabled: true, quality: 'auto',     taa: true,  ao: 1,    shafts: 0.8,  haze: 0.45, dof: true,  ambient: 0.45, aa: 0.6, aperture: 0.35 }
  };
  var D = {
    enabled: false, preset: 'off', quality: 'auto', taa: true, ao: 0.85, aoRadius: 1.4, shafts: 0.65, haze: 0.4,
    dof: false, aperture: 0.25, focus: 0, ambient: 0.4, exposure: 1, aa: 0.6, contrast: 1.04, saturation: 1.05, vignette: 0.25
  };
  var S = Object.assign({}, D);
  try { var raw = localStorage.getItem(KEY); if (raw) Object.assign(S, JSON.parse(raw)); } catch (e) { }
  function save() { try { localStorage.setItem(KEY, JSON.stringify(S)); } catch (e) { } }

  // ---------- Budget (from Lantern quality.ts) ----------
  var QUALITIES = ['auto', 'high', 'balanced', 'low'];
  var SCALES = [1, 0.8, 0.68, 0.55];
  function Budget() { this.tier = 0; this.samples = []; this.period = 0; this.slow = 0; this.fast = 0; this.ignore = 0; this.last = 0; }
  Budget.prototype.reset = function () { this.tier = 0; this.samples = []; this.period = 0; this.slow = 0; this.fast = 0; this.ignore = 5; };
  // dt: frame time in ms. Returns true when the tier changed.
  Budget.prototype.frame = function (dt) {
    if (!(dt > 0) || dt > 250) return false;
    if (this.ignore > 0) { this.ignore--; return false; }
    if (!this.period) {
      this.samples.push(dt);
      if (this.samples.length < 6) return false;
      var s = this.samples.slice().sort(function (a, b) { return a - b; });
      this.period = s[Math.floor(s.length / 4)]; // lower quartile = display refresh period
    }
    var cost = dt, high = Math.max(13.7, this.period * 1.15), limit = Math.max(18.8, this.period * 1.6), prev = this.tier;
    if (cost > limit) { this.fast = 0; if (++this.slow >= 3 || cost > 30) { this.tier = Math.min(3, cost > 30 ? Math.max(2, this.tier + 1) : this.tier + 1); this.slow = 0; } }
    else if (cost < high) { this.slow = 0; if (++this.fast >= 12 && this.tier > 0) { this.tier--; this.fast = 0; } }
    else { this.slow = 0; this.fast = 0; }
    if (this.tier !== prev) { this.ignore = 5; return true; }
    return false;
  };
  Budget.prototype.scale = function () { return SCALES[this.tier]; };

  // Halton(2,3) 8-phase offsets, in pixels (Lantern temporal.ts)
  var HALTON = [[0, -1 / 6], [-0.25, 1 / 6], [0.25, -7 / 18], [-0.375, -1 / 18], [0.125, 5 / 18], [-0.125, -5 / 18], [0.375, 1 / 18], [-0.4375, 7 / 18]];

  // ---------- shaders ----------
  var VS = 'varying vec2 st;\nvoid main(){ st = uv; gl_Position = vec4(position.xy, 0., 1.); }';
  var DEPTH = [
    'uniform sampler2D depths; uniform mat4 invProj; uniform float logDepth; uniform float logFar;',
    'vec3 viewPos(vec2 uv){',
    '  float d = texture2D(depths, uv).x;',
    '  if (logDepth > .5) { float w = exp2(d * logFar) - 1.; vec4 c = invProj * vec4(uv * 2. - 1., .5, 1.); vec3 r = c.xyz / c.w; return r * (w / max(-r.z, 1e-5)); }',
    '  vec4 v = invProj * vec4(uv * 2. - 1., d * 2. - 1., 1.); return v.xyz / v.w;',
    '}'
  ].join('\n');
  var SCATTER = [DEPTH,
    'varying vec2 st;',
    'uniform vec2 sunUV; uniform float sunVis; uniform vec3 sunColor; uniform vec3 sunDirV; uniform vec3 fogColor; uniform float fogDensity;',
    'uniform float haze; uniform float shafts; uniform float ao; uniform float aoRadius; uniform float aoScale; uniform float aspect; uniform float frame; uniform float farSky;',
    'float hash(vec2 p){ return fract(sin(dot(p, vec2(12.9898, 78.233)) + frame * .618) * 43758.5453); }',
    'void main(){',
    '  vec3 p = viewPos(st); float dist = length(p); float sky = step(farSky, dist); dist = min(dist, farSky);',
    '  float occl = 1.;',
    '  if (ao > 0. && sky < .5) {',
    '    vec3 n = normalize(cross(dFdx(p), dFdy(p))); float acc = 0.; float a = hash(st) * 6.2831853;',
    '    for (int i = 0; i < 8; i++) {',
    '      float fi = float(i) + .5; float ang = a + fi * 2.39996; float rad = sqrt(fi / 8.) * aoRadius;',
    '      vec2 off = vec2(cos(ang) / aspect, sin(ang)) * rad * aoScale / max(-p.z, .1);',
    '      vec3 d = viewPos(st + off) - p; float l = length(d);',
    '      acc += max(dot(n, d / max(l, 1e-4)) - .1, 0.) * (1. - smoothstep(aoRadius * .5, aoRadius * 1.6, l));',
    '    }',
    '    occl = clamp(1. - acc / 8. * ao * 1.6, 0., 1.);',
    '  }',
    '  float fogAmt = 1. - exp(-dist * fogDensity);',
    '  vec3 v = normalize(p); float mu = max(dot(v, sunDirV), 0.);',
    '  vec3 light = fogColor * fogAmt * haze * .5 + sunColor * pow(mu, 8.) * fogAmt * haze * .6;',
    '  if (shafts > 0. && sunVis > 0.) {',
    '    vec2 dlt = (sunUV - st) / 16.; vec2 q = st + dlt * hash(st + .37); float w = 1., sum = 0.;',
    '    for (int i = 0; i < 16; i++) { q += dlt; vec2 c = clamp(q, 0., 1.); sum += step(farSky, length(viewPos(c))) * w; w *= .93; }',
    '    light += sunColor * (sum / 16.) * shafts * sunVis * (1. - sky * .6) * .45;',
    '  }',
    '  gl_FragColor = vec4(light, occl);',
    '}'
  ].join('\n');
  var TEMPORAL = [DEPTH,
    'varying vec2 st;',
    'uniform sampler2D frame; uniform sampler2D history; uniform mat4 oldFromView; uniform float valid; uniform vec2 pixel; uniform float blend;',
    'void main(){',
    '  vec3 c = texture2D(frame, st).rgb; vec3 mn = c, mx = c;',
    '  vec3 n0 = texture2D(frame, st + vec2(pixel.x, 0.)).rgb; vec3 n1 = texture2D(frame, st - vec2(pixel.x, 0.)).rgb;',
    '  vec3 n2 = texture2D(frame, st + vec2(0., pixel.y)).rgb; vec3 n3 = texture2D(frame, st - vec2(0., pixel.y)).rgb;',
    '  mn = min(mn, min(min(n0, n1), min(n2, n3))); mx = max(mx, max(max(n0, n1), max(n2, n3)));',
    '  vec4 o = oldFromView * vec4(viewPos(st), 1.); vec2 puv = o.xy / o.w * .5 + .5;',
    '  if (valid < .5 || o.w <= 0. || puv.x < 0. || puv.y < 0. || puv.x > 1. || puv.y > 1.) { gl_FragColor = vec4(c, 1.); return; }',
    '  vec3 h = clamp(texture2D(history, puv).rgb, mn, mx);',
    '  gl_FragColor = vec4(mix(c, h, blend), 1.);',
    '}'
  ].join('\n');
  var DEFOCUS = [DEPTH,
    'varying vec2 st;',
    'uniform sampler2D color; uniform float aperture; uniform float focusDist; uniform vec2 pixel;',
    'float coc(vec2 uv, float f){ float z = -viewPos(uv).z; return clamp(abs(z - f) / max(z, .001) * aperture, 0., 1.); }',
    'void main(){',
    '  float f = focusDist;',
    '  if (f <= 0.) { f = -viewPos(vec2(.5)).z; f = min(f, -viewPos(vec2(.5, .47)).z); f = min(f, -viewPos(vec2(.5, .53)).z); }',
    '  vec4 base = texture2D(color, st); float r = coc(st, f) * 8.;',
    '  if (r < .5) { gl_FragColor = base; return; }',
    '  mat2 rot = mat2(-.73737, .67549, -.67549, -.73737); vec2 dir = vec2(0., 1.); vec3 acc = base.rgb; float wsum = 1.;',
    '  for (int i = 0; i < 12; i++) { dir = rot * dir; float rr = sqrt((float(i) + .5) / 12.) * r; vec2 uv = st + dir * rr * pixel;',
    '    float w = clamp(coc(uv, f) * 8. / max(rr, .5), 0., 1.); acc += texture2D(color, uv).rgb * w; wsum += w; }',
    '  gl_FragColor = vec4(acc / wsum, 1.);',
    '}'
  ].join('\n');
  var COMPOSITE = [DEPTH,
    'varying vec2 st;',
    'uniform sampler2D color; uniform sampler2D haze; uniform float useHaze; uniform vec2 pixel; uniform float aa; uniform float exposure;',
    'uniform vec3 skyColor; uniform vec3 groundColor; uniform float ambient; uniform mat3 viewToWorld; uniform float farSky;',
    'uniform float contrast; uniform float saturation; uniform float vignette;',
    'vec3 fetch(vec2 uv){ return texture2D(color, uv).rgb; }',
    'float L(vec3 c){ return dot(c, vec3(.2126, .7152, .0722)); }',
    'vec3 srgb(vec3 c){ return mix(c * 12.92, 1.055 * pow(c, vec3(1. / 2.4)) - .055, step(.0031308, c)); }',
    'void main(){',
    '  vec2 h = pixel * .54; vec3 c0 = fetch(st);',
    '  float nw = L(fetch(st + vec2(-h.x, h.y))), ne = L(fetch(st + h)), sw = L(fetch(st - h)), se = L(fetch(st + vec2(h.x, -h.y)));',
    '  vec2 dir = vec2((sw + se) - (nw + ne), (nw + sw) - (ne + se));',
    '  float red = max((nw + ne + sw + se) * .03, 1e-3); float m = 1. / (min(abs(dir.x), abs(dir.y)) + red);',
    '  dir = clamp(dir * m, -2., 2.) * pixel;',
    '  vec3 c = mix(c0, .5 * (fetch(st - dir / 6.) + fetch(st + dir / 6.)), aa);',
    '  vec3 p = viewPos(st);',
    '  if (length(p) < farSky && ambient > 0.) {',
    '    vec3 n = normalize(viewToWorld * normalize(cross(dFdx(p), dFdy(p))));',
    '    vec3 hemi = mix(groundColor, skyColor, n.y * .5 + .5); c *= mix(vec3(1.), .6 + .8 * hemi, ambient);',
    '  }',
    '  if (useHaze > .5) { vec4 hz = texture2D(haze, st); c = c * hz.a + hz.rgb; }',
    '  c *= exposure;',
    '  c = clamp((c * (2.51 * c + .03)) / (c * (2.43 * c + .59) + .14), 0., 1.);',
    '  c = (c - .5) * contrast + .5; c = mix(vec3(L(c)), c, saturation);',
    '  vec2 vq = st - .5; c *= 1. - vignette * dot(vq, vq) * 1.6;',
    '  gl_FragColor = vec4(srgb(clamp(c, 0., 1.)), 1.);',
    '}'
  ].join('\n');

  // ---------- GPU state ----------
  var T = null, failed = false, reason = '', budget = new Budget(), frameNo = 0, lastT = 0, lastDt = 0;
  var qScene, qCam, quad, hdr, hazeRT, histA, histB, dofRT, mScatter, mTemporal, mDefocus, mComposite, hdrType;
  var prevViewProj = null, histValid = false, sun = null, sunScan = 0, invProj, unjittered, size, logDepth = false;

  function supported(r) {
    var caps = r && r.capabilities; if (!caps) return false;
    if (caps.isWebGL2 === false) { reason = 'needs WebGL2'; return false; }
    return true;
  }
  function depthUniforms() {
    return { depths: { value: null }, invProj: { value: new T.Matrix4() }, logDepth: { value: 0 }, logFar: { value: 1 } };
  }
  function mat(frag, extra) {
    return new T.ShaderMaterial({ vertexShader: VS, fragmentShader: frag, uniforms: Object.assign(depthUniforms(), extra), depthTest: false, depthWrite: false });
  }
  function target(w, h, depth) {
    var o = { type: hdrType, minFilter: T.LinearFilter, magFilter: T.LinearFilter, depthBuffer: !!depth };
    if (depth) o.depthTexture = new T.DepthTexture(w, h);
    return new T.WebGLRenderTarget(w, h, o);
  }
  function build(r) {
    T = window.__WG_THREE; if (!T) { reason = 'three.js not ready'; return false; }
    if (!supported(r)) { T = null; return false; }
    var ext = r.extensions;
    hdrType = (ext && ext.has && (ext.has('EXT_color_buffer_half_float') || ext.has('EXT_color_buffer_float'))) ? T.HalfFloatType : T.UnsignedByteType;
    logDepth = !!r.capabilities.logarithmicDepthBuffer;
    qScene = new T.Scene(); qCam = new T.OrthographicCamera(-1, 1, 1, -1, 0, 1);
    quad = new T.Mesh(new T.PlaneGeometry(2, 2)); quad.frustumCulled = false; qScene.add(quad);
    hdr = target(1, 1, true); hazeRT = target(1, 1); histA = target(1, 1); histB = target(1, 1); dofRT = target(1, 1);
    var V2 = function () { return { value: new T.Vector2() }; }, V3 = function () { return { value: new T.Vector3() }; }, F = function (v) { return { value: v || 0 }; };
    mScatter = mat(SCATTER, { sunUV: V2(), sunVis: F(), sunColor: { value: new T.Color(1, 1, 1) }, sunDirV: V3(), fogColor: { value: new T.Color(0.6, 0.65, 0.7) },
      fogDensity: F(0.002), haze: F(), shafts: F(), ao: F(), aoRadius: F(1.4), aoScale: F(1), aspect: F(1), frame: F(), farSky: F(600) });
    mTemporal = mat(TEMPORAL, { frame: { value: null }, history: { value: null }, oldFromView: { value: new T.Matrix4() }, valid: F(), pixel: V2(), blend: F(0.88) });
    mDefocus = mat(DEFOCUS, { color: { value: null }, aperture: F(0.25), focusDist: F(), pixel: V2() });
    mComposite = mat(COMPOSITE, { color: { value: null }, haze: { value: null }, useHaze: F(), pixel: V2(), aa: F(0.6), exposure: F(1),
      skyColor: { value: new T.Color(0.75, 0.82, 0.95) }, groundColor: { value: new T.Color(0.35, 0.32, 0.28) }, ambient: F(), viewToWorld: { value: new T.Matrix3() },
      farSky: F(600), contrast: F(1), saturation: F(1), vignette: F() });
    invProj = new T.Matrix4(); unjittered = new T.Matrix4(); size = new T.Vector2();
    return true;
  }
  function pass(r, m, out) { quad.material = m; r.setRenderTarget(out); r.render(qScene, qCam); }

  function findSun(scene) {
    var best = null, hemi = null;
    scene.traverse(function (o) {
      if (o.isDirectionalLight && o.visible !== false && (!best || o.intensity > best.intensity)) best = o;
      if (o.isHemisphereLight && !hemi) hemi = o;
    });
    sun = { light: best, hemi: hemi };
  }
  function sceneInputs(scene, camera, far) {
    if (!sun || ++sunScan % 30 === 0) findSun(scene);
    var u = mScatter.uniforms, c = mComposite.uniforms, L = sun.light;
    var dir = new T.Vector3(0.4, 0.8, 0.3);
    if (L) {
      var a = new T.Vector3(), b = new T.Vector3(); L.getWorldPosition(a); if (L.target) L.target.getWorldPosition(b);
      dir.copy(a).sub(b); if (dir.lengthSq() < 1e-8) dir.set(0.4, 0.8, 0.3);
      u.sunColor.value.copy(L.color).multiplyScalar(Math.min(L.intensity, 3) / 3 + 0.25);
    }
    dir.normalize();
    u.sunDirV.value.copy(dir).transformDirection(camera.matrixWorldInverse);
    var camPos = new T.Vector3().setFromMatrixPosition(camera.matrixWorld);
    var fwd = new T.Vector3(0, 0, -1).transformDirection(camera.matrixWorld);
    var sp = camPos.clone().addScaledVector(dir, far * 0.5).applyMatrix4(camera.matrixWorldInverse).applyMatrix4(unjittered);
    var facing = fwd.dot(dir);
    u.sunUV.value.set(sp.x * 0.5 + 0.5, sp.y * 0.5 + 0.5);
    var edge = Math.max(Math.abs(sp.x), Math.abs(sp.y));
    u.sunVis.value = facing > 0 ? Math.max(0, Math.min(1, facing * 3)) * Math.max(0, Math.min(1, (1.6 - edge) / 0.6)) : 0;
    var fog = scene.fog;
    if (fog) {
      if (fog.color) u.fogColor.value.copy(fog.color);
      u.fogDensity.value = fog.density != null ? fog.density : (fog.far ? 2.3 / Math.max(fog.far, 1) : 0.002);
    } else if (scene.background && scene.background.isColor) { u.fogColor.value.copy(scene.background); u.fogDensity.value = 0.0015; }
    if (sun.hemi) { c.skyColor.value.copy(sun.hemi.color); c.groundColor.value.copy(sun.hemi.groundColor); }
    else if (scene.background && scene.background.isColor) { c.skyColor.value.copy(scene.background); }
  }

  function scaleNow() {
    var qi = QUALITIES.indexOf(S.quality);
    return qi <= 0 ? budget.scale() : SCALES[qi];
  }
  function setDepth(m, far) {
    m.uniforms.depths.value = hdr.depthTexture; m.uniforms.invProj.value.copy(invProj);
    m.uniforms.logDepth.value = logDepth ? 1 : 0; m.uniforms.logFar.value = Math.log2(far + 1);
  }

  function render(r, scene, camera) {
    if (!S.enabled || failed) return false;
    if (r.xr && r.xr.enabled) return false;
    if (!camera || !camera.isPerspectiveCamera) return false;
    if (!T && !build(r)) { failed = true; return false; }
    var now = (window.performance && performance.now()) || Date.now();
    if (lastT) { lastDt = now - lastT; if (S.quality === 'auto' && budget.frame(lastDt)) histValid = false; }
    lastT = now; frameNo++;

    r.getDrawingBufferSize(size);
    var sc = scaleNow(), w = Math.max(1, Math.round(size.x * sc)), h = Math.max(1, Math.round(size.y * sc));
    if (hdr.width !== w || hdr.height !== h) {
      hdr.setSize(w, h); histA.setSize(w, h); histB.setSize(w, h); dofRT.setSize(w, h);
      hazeRT.setSize(Math.max(1, w >> 1), Math.max(1, h >> 1)); histValid = false;
    }
    var prevTarget = r.getRenderTarget(), prevAuto = r.autoClear;
    r.autoClear = true;

    // 1. scene -> HDR target (with temporal jitter)
    unjittered.copy(camera.projectionMatrix);
    var pe = camera.projectionMatrix.elements, j = HALTON[frameNo & 7];
    if (S.taa) { pe[8] += 2 * j[0] / w; pe[9] += 2 * j[1] / h; }
    try { r.setRenderTarget(hdr); r.render(scene, camera); }
    finally { camera.projectionMatrix.copy(unjittered); }
    invProj.copy(unjittered).invert();
    var far = camera.far || 650, farSky = far * 0.92;
    sceneInputs(scene, camera, far);

    // 2. scatter (half res): haze, sun in-scatter, god rays, AO
    var useHaze = S.haze > 0 || S.shafts > 0 || S.ao > 0;
    if (useHaze) {
      var u = mScatter.uniforms; setDepth(mScatter, far);
      u.haze.value = S.haze; u.shafts.value = S.shafts; u.ao.value = S.ao; u.aoRadius.value = S.aoRadius;
      u.aoScale.value = unjittered.elements[5] * 0.5; u.aspect.value = w / h; u.frame.value = frameNo & 255; u.farSky.value = farSky;
      pass(r, mScatter, hazeRT);
    }

    // 3. temporal resolve
    var color = hdr.texture;
    var viewProj = new T.Matrix4().multiplyMatrices(unjittered, camera.matrixWorldInverse);
    if (S.taa) {
      var tu = mTemporal.uniforms; setDepth(mTemporal, far);
      tu.frame.value = hdr.texture; tu.history.value = histA.texture; tu.pixel.value.set(1 / w, 1 / h);
      tu.valid.value = histValid && prevViewProj ? 1 : 0;
      if (prevViewProj) tu.oldFromView.value.multiplyMatrices(prevViewProj, camera.matrixWorld);
      pass(r, mTemporal, histB);
      var t = histA; histA = histB; histB = t; color = histA.texture; histValid = true;
    } else histValid = false;
    prevViewProj = viewProj;

    // 4. defocus (autofocus DoF)
    if (S.dof && S.aperture > 0) {
      var du = mDefocus.uniforms; setDepth(mDefocus, far);
      du.color.value = color; du.aperture.value = S.aperture; du.focusDist.value = S.focus || 0; du.pixel.value.set(1 / w, 1 / h);
      pass(r, mDefocus, dofRT); color = dofRT.texture;
    }

    // 5. composite to screen
    var cu = mComposite.uniforms; setDepth(mComposite, far);
    cu.color.value = color; cu.haze.value = hazeRT.texture; cu.useHaze.value = useHaze ? 1 : 0; cu.pixel.value.set(1 / w, 1 / h);
    cu.aa.value = S.aa; cu.exposure.value = S.exposure; cu.ambient.value = S.ambient; cu.farSky.value = farSky;
    cu.viewToWorld.value.setFromMatrix4(camera.matrixWorld); cu.contrast.value = S.contrast; cu.saturation.value = S.saturation; cu.vignette.value = S.vignette;
    pass(r, mComposite, prevTarget || null);
    r.autoClear = prevAuto;
    return true;
  }

  // ---------- hook into the renderer's post slot, falling back to the previous handler (RRGfx) ----------
  var prior = typeof window.__RR_POST === 'function' ? window.__RR_POST : null;
  function hook(r, s, c) {
    if (S.enabled && !failed) {
      try { if (render(r, s, c)) return true; }
      catch (e) { failed = true; reason = String(e && e.message || e); console.warn('[RRLantern] disabled, falling back:', e); try { r.setRenderTarget(null); } catch (e2) { } }
    }
    if (prior) { try { return !!prior(r, s, c); } catch (e) { return false; } }
    return false;
  }
  window.__RR_POST = hook;
  setTimeout(function () { if (window.__RR_POST !== hook) { if (typeof window.__RR_POST === 'function') prior = window.__RR_POST; window.__RR_POST = hook; } }, 2000);

  // ---------- API ----------
  function set(k, v) {
    if (k === 'preset') return applyPreset(v);
    if (!(k in D)) return false;
    if (k === 'quality') { if (QUALITIES.indexOf(v) < 0) return false; budget.reset(); }
    S[k] = typeof D[k] === 'number' ? +v : typeof D[k] === 'boolean' ? !!v : v;
    if (k === 'enabled' && S.enabled) { failed = false; reason = ''; histValid = false; }
    save(); return true;
  }
  function applyPreset(name) {
    var p = PRESETS[name]; if (!p) return false;
    Object.assign(S, p, { preset: name }); failed = false; reason = ''; histValid = false; budget.reset(); save(); return true;
  }
  function status() {
    return {
      enabled: S.enabled, active: S.enabled && !failed && !!T, failed: failed, reason: reason, preset: S.preset, quality: S.quality,
      scale: scaleNow(), tier: budget.tier, frameMs: Math.round(lastDt * 10) / 10, logDepth: logDepth,
      hdr: T ? (hdrType === T.HalfFloatType ? 'half-float' : '8-bit') : 'n/a', fallback: prior ? 'RRGfx' : 'none'
    };
  }
  window.RRLantern = {
    version: '1.0', defaults: D, presets: Object.keys(PRESETS), qualities: QUALITIES,
    get: function (k) { return k ? S[k] : Object.assign({}, S); }, set: set, preset: applyPreset, status: status,
    reset: function () { S = Object.assign({}, D); failed = false; budget.reset(); save(); },
    active: function () { return S.enabled && !failed && !!T; },
    sliders: [['exposure', 'Exposure', 0.5, 2, 0.02], ['ambient', 'Sky ambient', 0, 1, 0.05], ['ao', 'Ambient occlusion', 0, 1.5, 0.05],
      ['aoRadius', 'AO radius', 0.3, 4, 0.1], ['shafts', 'God rays', 0, 1.5, 0.05], ['haze', 'Atmospheric haze', 0, 1.2, 0.05],
      ['aperture', 'Depth of field strength', 0, 1, 0.05], ['aa', 'Edge smoothing', 0, 1, 0.05], ['contrast', 'Contrast', 0.8, 1.4, 0.02],
      ['saturation', 'Saturation', 0.5, 1.6, 0.02], ['vignette', 'Vignette', 0, 1, 0.05]],
    toggles: [['enabled', 'Lantern lighting'], ['taa', 'Temporal anti-aliasing'], ['dof', 'Depth of field (autofocus)']],
    _internals: { Budget: Budget, HALTON: HALTON, SCALES: SCALES, shaders: { VS: VS, SCATTER: SCATTER, TEMPORAL: TEMPORAL, DEFOCUS: DEFOCUS, COMPOSITE: COMPOSITE }, hook: hook, getPrior: function () { return prior; } }
  };

  // ---------- terminal ----------
  function term(args) {
    var P = function (t) { if (window.RRTerminal && window.RRTerminal.print) window.RRTerminal.print(t); return t; };
    var a = (args && args[0] || 'status').toLowerCase();
    if (a === 'on') { set('enabled', true); if (S.preset === 'off') applyPreset('high'); return P('Lantern lighting on (' + S.preset + ').'); }
    if (a === 'off') { set('enabled', false); return P('Lantern lighting off.'); }
    if (PRESETS[a]) { applyPreset(a); return P('Lantern preset: ' + a + '.'); }
    if (a === 'quality') { var q = (args[1] || '').toLowerCase(); return P(set('quality', q) ? 'Lantern quality: ' + q + '.' : 'Usage: lantern quality <auto|high|balanced|low>'); }
    var st = status();
    return P('Lantern: ' + (st.active ? 'active' : st.enabled ? (st.failed ? 'failed (' + st.reason + ')' : 'waiting for renderer') : 'off') +
      ' | preset ' + st.preset + ' | quality ' + st.quality + ' x' + st.scale + ' | ' + st.hdr + ' | fallback ' + st.fallback);
  }
  var TERM = [['lantern'], 'lantern [on|off|low|balanced|high|cinematic|status|quality <q>]', 'Lantern lighting & shaders (GI ambient, AO, god rays, TAA, DoF)', term];
  if (window.RRTerminal && window.RRTerminal.cmd) window.RRTerminal.cmd.apply(null, TERM);
  else (window.__RR_TERM_QUEUE = window.__RR_TERM_QUEUE || []).push(TERM);
})();
