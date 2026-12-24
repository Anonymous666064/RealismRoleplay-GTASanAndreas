/*RR-SUBTLE-POLYFILL*/(function(g){try{var c=g.crypto;if(!c){c={};try{g.crypto=c}catch(e){}}if(typeof c.randomUUID!=='function'){var ru=function(){var a=new Uint8Array(16);if(typeof c.getRandomValues==='function')c.getRandomValues(a);else for(var i=0;i<16;i++)a[i]=Math.random()*256|0;a[6]=(a[6]&15)|64;a[8]=(a[8]&63)|128;var h=[];for(i=0;i<16;i++)h.push((a[i]+256).toString(16).slice(1));return h.slice(0,4).join('')+'-'+h.slice(4,6).join('')+'-'+h.slice(6,8).join('')+'-'+h.slice(8,10).join('')+'-'+h.slice(10).join('')};try{Object.defineProperty(c,'randomUUID',{value:ru,configurable:true,writable:true})}catch(e){try{Object.defineProperty(Object.getPrototypeOf(c),'randomUUID',{value:ru,configurable:true,writable:true})}catch(e2){}}}if(c.subtle&&c.subtle.digest)return;function b(d){return d instanceof ArrayBuffer?new Uint8Array(d):new Uint8Array(d.buffer,d.byteOffset,d.byteLength)}function pad(m,le){var l=m.length,n=((l+9+63)>>6)<<6,p=new Uint8Array(n);p.set(m);p[l]=128;var bits=l*8,dv=new DataView(p.buffer);dv.setUint32(n-4,bits>>>0);dv.setUint32(n-8,Math.floor(bits/4294967296));return p}function r(x,n){return(x<<n)|(x>>>(32-n))}function s1(m){var p=pad(m),dv=new DataView(p.buffer),h=[1732584193,4023233417,2562383102,271733878,3285377520],w=new Array(80);for(var o=0;o<p.length;o+=64){for(var i=0;i<16;i++)w[i]=dv.getUint32(o+i*4);for(i=16;i<80;i++)w[i]=r(w[i-3]^w[i-8]^w[i-14]^w[i-16],1);var a=h[0],B=h[1],C=h[2],D=h[3],E=h[4];for(i=0;i<80;i++){var f,k;if(i<20){f=(B&C)|(~B&D);k=1518500249}else if(i<40){f=B^C^D;k=1859775393}else if(i<60){f=(B&C)|(B&D)|(C&D);k=2400959708}else{f=B^C^D;k=3395469782}var t=(r(a,5)+f+E+k+w[i])|0;E=D;D=C;C=r(B,30);B=a;a=t}h[0]=(h[0]+a)|0;h[1]=(h[1]+B)|0;h[2]=(h[2]+C)|0;h[3]=(h[3]+D)|0;h[4]=(h[4]+E)|0}var out=new DataView(new ArrayBuffer(20));h.forEach(function(v,i){out.setUint32(i*4,v>>>0)});return out.buffer}var K=[];(function(){var n=2,c=0;while(c<64){var pr=true;for(var d=2;d*d<=n;d++)if(n%d==0){pr=false;break}if(pr){K[c++]=(Math.pow(n,1/3)%1)*4294967296|0}n++}})();function R(x,n){return(x>>>n)|(x<<(32-n))}function s256(m){var p=pad(m),dv=new DataView(p.buffer),h=[1779033703,3144134277,1013904242,2773480762,1359893119,2600822924,528734635,1541459225],w=new Array(64);for(var o=0;o<p.length;o+=64){for(var i=0;i<16;i++)w[i]=dv.getUint32(o+i*4);for(i=16;i<64;i++){var x=w[i-15],y=w[i-2];w[i]=(w[i-16]+(R(x,7)^R(x,18)^(x>>>3))+w[i-7]+(R(y,17)^R(y,19)^(y>>>10)))|0}var a=h[0],B=h[1],C=h[2],D=h[3],E=h[4],F=h[5],G=h[6],H=h[7];for(i=0;i<64;i++){var t1=(H+(R(E,6)^R(E,11)^R(E,25))+((E&F)^(~E&G))+K[i]+w[i])|0,t2=((R(a,2)^R(a,13)^R(a,22))+((a&B)^(a&C)^(B&C)))|0;H=G;G=F;F=E;E=(D+t1)|0;D=C;C=B;B=a;a=(t1+t2)|0}h[0]=(h[0]+a)|0;h[1]=(h[1]+B)|0;h[2]=(h[2]+C)|0;h[3]=(h[3]+D)|0;h[4]=(h[4]+E)|0;h[5]=(h[5]+F)|0;h[6]=(h[6]+G)|0;h[7]=(h[7]+H)|0}var out=new DataView(new ArrayBuffer(32));h.forEach(function(v,i){out.setUint32(i*4,v>>>0)});return out.buffer}var sub={digest:function(al,d){var n=String(al&&al.name||al).toUpperCase().replace('-','');try{if(n==='SHA1')return Promise.resolve(s1(b(d)));if(n==='SHA256')return Promise.resolve(s256(b(d)))}catch(e){return Promise.reject(e)}return Promise.reject(new Error('RR polyfill: '+al+' not supported'))}};try{Object.defineProperty(c,'subtle',{value:sub,configurable:true})}catch(e){try{Object.defineProperty(Object.getPrototypeOf(c),'subtle',{get:function(){return sub},configurable:true})}catch(e2){}}}catch(e){}})(typeof self!=='undefined'?self:globalThis);
// Realism Roleplay "RTX" graphics (RRGfx): a light WebGL post-processing chain plus texture sharpening.
// Bloom (quarter resolution), filmic tone curve, exposure, contrast, saturation/vibrance, warmth, sharpening,
// vignette, subtle chromatic edge and film grain, optional 4x MSAA and max anisotropic filtering.
// It watches the frame rate and steps quality down by itself so the game stays near 60 fps.
// This is post-processing, not hardware ray tracing.
(function () {
  'use strict';
  if (window.RRGfx) return;
  var KEY = 'rr.gfx.v2'; // v31: v1 saved grain/lens-edge/heavy-sharpen values that made the image grainy; start clean
  var PRESETS = {
    off: { enabled: false },
    lowend: { enabled: true, msaa: false, bloom: 0, bloomRes: 0.5, sharpen: 0.1, aberration: 0, grain: 0, vignette: 0.08, anisotropy: 8, contrast: 1.03, saturation: 1.04 },
    clean: { enabled: true, msaa: true, bloom: 0.3, bloomRes: 0.5, bloomThreshold: 0.82, sharpen: 0.15, aberration: 0, grain: 0, vignette: 0.1, anisotropy: 16, contrast: 1.04, saturation: 1.05 },
    performance: { enabled: true, msaa: false, bloom: 0.3, bloomRes: 0.5, sharpen: 0.12, aberration: 0, grain: 0, vignette: 0.12, anisotropy: 8, contrast: 1.04, saturation: 1.05 },
    rtx: { enabled: true, msaa: true, bloom: 0.4, bloomRes: 0.5, bloomThreshold: 0.78, sharpen: 0.18, aberration: 0, grain: 0, vignette: 0.15, anisotropy: 16, contrast: 1.05, saturation: 1.07 },
    ultra: { enabled: true, msaa: true, bloom: 0.45, bloomRes: 0.5, bloomThreshold: 0.76, sharpen: 0.2, aberration: 0, grain: 0, vignette: 0.15, anisotropy: 16, contrast: 1.06, saturation: 1.08 }
  };
  var D = { enabled: true, preset: 'clean', adaptive: true, msaa: true, bloom: 0.3, bloomThreshold: 0.82, bloomRes: 0.5, exposure: 1.0,
    contrast: 1.04, saturation: 1.05, vibrance: 0.15, warmth: 0.02, sharpen: 0.15, vignette: 0.1, aberration: 0, grain: 0,
    filmic: true, anisotropy: 16 };
  var S = Object.assign({}, D);
  try {
    var old = JSON.parse(localStorage.getItem('rr.gfx.v1') || 'null');
    if (old && !localStorage.getItem(KEY) && old.enabled === false) S.enabled = false; // keep only an explicit "off"
  } catch (e) { }
  try { Object.assign(S, JSON.parse(localStorage.getItem(KEY) || '{}')); } catch (e) { }
  function save() { try { localStorage.setItem(KEY, JSON.stringify(S)); } catch (e) { } }

  var T = null, gl = null, rt = null, bA = null, bB = null, scene = null, cam = null, quad = null;
  var mBright = null, mBlur = null, mComp = null, size = { w: 0, h: 0, s: 0, ms: -1 };
  var level = 0; // adaptive step-down: 0 full, 1 no MSAA, 2 lower bloom, 3 bypass
  var lowSince = 0, highSince = 0, frame = 0, failed = false, recOn = false;

  var VS = 'varying vec2 vUv; void main(){ vUv=uv; gl_Position=vec4(position.xy,0.0,1.0); }';
  var BRIGHT = 'uniform sampler2D tDiffuse; uniform float threshold; varying vec2 vUv;' +
    'void main(){ vec3 c=texture2D(tDiffuse,vUv).rgb; float l=dot(c,vec3(0.2126,0.7152,0.0722));' +
    ' float k=smoothstep(threshold,threshold+0.25,l); gl_FragColor=vec4(c*k,1.0); }';
  var BLUR = 'uniform sampler2D tDiffuse; uniform vec2 dir; varying vec2 vUv;' +
    'void main(){ vec3 s=texture2D(tDiffuse,vUv).rgb*0.227;' +
    ' s+=texture2D(tDiffuse,vUv+dir*1.385).rgb*0.316; s+=texture2D(tDiffuse,vUv-dir*1.385).rgb*0.316;' +
    ' s+=texture2D(tDiffuse,vUv+dir*3.231).rgb*0.070; s+=texture2D(tDiffuse,vUv-dir*3.231).rgb*0.070;' +
    ' gl_FragColor=vec4(s,1.0); }';
  var COMP = 'uniform sampler2D tDiffuse; uniform sampler2D tBloom; uniform vec2 px; uniform float bloom, exposure, contrast,' +
    ' saturation, vibrance, warmth, sharpen, vignette, aberration, grain, time, filmic; varying vec2 vUv;' +
    'float hash(vec2 p){ return fract(sin(dot(p,vec2(12.9898,78.233)))*43758.5453); }' +
    'vec3 aces(vec3 x){ return clamp((x*(2.51*x+0.03))/(x*(2.43*x+0.59)+0.14),0.0,1.0); }' +
    'void main(){ vec2 d=vUv-0.5; float r2=dot(d,d);' +
    ' vec3 c; if(aberration>0.0){ vec2 o=d*aberration*0.012; c=vec3(texture2D(tDiffuse,vUv+o).r,texture2D(tDiffuse,vUv).g,texture2D(tDiffuse,vUv-o).b); } else c=texture2D(tDiffuse,vUv).rgb;' +
    ' if(sharpen>0.0){ vec3 n=texture2D(tDiffuse,vUv+vec2(px.x,0.0)).rgb+texture2D(tDiffuse,vUv-vec2(px.x,0.0)).rgb+texture2D(tDiffuse,vUv+vec2(0.0,px.y)).rgb+texture2D(tDiffuse,vUv-vec2(0.0,px.y)).rgb;' +
    '   c=max(c+(c*4.0-n)*sharpen*0.25,0.0); }' +
    ' c+=texture2D(tBloom,vUv).rgb*bloom;' +
    ' c*=exposure;' +
    ' if(filmic>0.5){ vec3 lin=pow(max(c,0.0),vec3(2.2)); c=pow(aces(lin*1.15),vec3(1.0/2.2)); }' +
    ' c=(c-0.5)*contrast+0.5;' +
    ' float l=dot(c,vec3(0.2126,0.7152,0.0722)); float mx=max(c.r,max(c.g,c.b)), mn=min(c.r,min(c.g,c.b));' +
    ' c=mix(vec3(l),c,saturation+vibrance*(1.0-(mx-mn)));' +
    ' c+=vec3(warmth,warmth*0.35,-warmth);' +
    ' c*=1.0-vignette*smoothstep(0.12,0.62,r2*1.6);' +
    ' if(grain>0.0) c+=(hash(vUv*vec2(1920.0,1080.0)+time)-0.5)*grain;' +
    ' gl_FragColor=vec4(clamp(c,0.0,1.0),1.0); }';

  function build(renderer) {
    T = window.__WG_THREE; if (!T) return false;
    gl = renderer;
    scene = new T.Scene(); cam = new T.OrthographicCamera(-1, 1, 1, -1, 0, 1);
    function mat(fs, u) { return new T.ShaderMaterial({ vertexShader: VS, fragmentShader: fs, uniforms: u, depthTest: false, depthWrite: false }); }
    mBright = mat(BRIGHT, { tDiffuse: { value: null }, threshold: { value: S.bloomThreshold } });
    mBlur = mat(BLUR, { tDiffuse: { value: null }, dir: { value: new T.Vector2(1, 0) } });
    mComp = mat(COMP, { tDiffuse: { value: null }, tBloom: { value: null }, px: { value: new T.Vector2() }, bloom: { value: 0 }, exposure: { value: 1 },
      contrast: { value: 1 }, saturation: { value: 1 }, vibrance: { value: 0 }, warmth: { value: 0 }, sharpen: { value: 0 }, vignette: { value: 0 },
      aberration: { value: 0 }, grain: { value: 0 }, time: { value: 0 }, filmic: { value: 1 } });
    quad = new T.Mesh(new T.PlaneGeometry(2, 2), mComp); quad.frustumCulled = false; scene.add(quad);
    return true;
  }
  function target(w, h, ms) {
    var t = new T.WebGLRenderTarget(w, h, { type: T.HalfFloatType || T.UnsignedByteType, minFilter: T.LinearFilter, magFilter: T.LinearFilter, depthBuffer: !!ms, samples: ms || 0 });
    t.texture.colorSpace = T.LinearSRGBColorSpace; return t;
  }
  function ensure(renderer) {
    var v = new T.Vector2(); renderer.getDrawingBufferSize(v);
    var w = Math.max(2, v.x | 0), hh = Math.max(2, v.y | 0);
    var ms = (S.msaa && level < 1 && renderer.capabilities && renderer.capabilities.isWebGL2 !== false) ? 4 : 0;
    var bs = level >= 2 ? Math.min(S.bloomRes, 0.25) : S.bloomRes;
    if (w === size.w && hh === size.h && ms === size.ms && bs === size.s && rt) return;
    [rt, bA, bB].forEach(function (t) { if (t) t.dispose(); });
    rt = target(w, hh, ms); rt.depthBuffer = true;
    var bw = Math.max(2, Math.round(w * bs)), bh = Math.max(2, Math.round(hh * bs));
    bA = target(bw, bh, 0); bB = target(bw, bh, 0);
    size = { w: w, h: hh, s: bs, ms: ms };
  }
  function pass(renderer, m, out) { quad.material = m; renderer.setRenderTarget(out); renderer.render(scene, cam); }

  function post(renderer, sc, camera) {
    if (!S.enabled || failed || level >= 3) return false;
    if (!T && !build(renderer)) return false;
    ensure(renderer);
    var prevT = renderer.getRenderTarget(), prevAuto = renderer.autoClear;
    var prevXr = renderer.xr && renderer.xr.enabled; if (prevXr) return false;
    renderer.autoClear = true;
    renderer.setRenderTarget(rt); renderer.render(sc, camera);
    var useBloom = S.bloom > 0.001;
    if (useBloom) {
      mBright.uniforms.tDiffuse.value = rt.texture; mBright.uniforms.threshold.value = S.bloomThreshold; pass(renderer, mBright, bA);
      mBlur.uniforms.tDiffuse.value = bA.texture; mBlur.uniforms.dir.value.set(1 / bA.width, 0); pass(renderer, mBlur, bB);
      mBlur.uniforms.tDiffuse.value = bB.texture; mBlur.uniforms.dir.value.set(0, 1 / bA.height); pass(renderer, mBlur, bA);
      mBlur.uniforms.tDiffuse.value = bA.texture; mBlur.uniforms.dir.value.set(2 / bA.width, 0); pass(renderer, mBlur, bB);
      mBlur.uniforms.tDiffuse.value = bB.texture; mBlur.uniforms.dir.value.set(0, 2 / bA.height); pass(renderer, mBlur, bA);
    }
    var u = mComp.uniforms;
    u.tDiffuse.value = rt.texture; u.tBloom.value = bA.texture; u.px.value.set(1 / size.w, 1 / size.h);
    u.bloom.value = useBloom ? S.bloom * (level >= 2 ? 0.8 : 1) : 0; u.exposure.value = S.exposure; u.contrast.value = S.contrast;
    u.saturation.value = S.saturation; u.vibrance.value = S.vibrance; u.warmth.value = S.warmth; u.sharpen.value = S.sharpen;
    u.vignette.value = S.vignette; u.aberration.value = recOn ? 0 : S.aberration; u.grain.value = recOn ? 0 : S.grain; u.time.value = (performance.now() / 1000) % 100;
    u.filmic.value = S.filmic ? 1 : 0;
    pass(renderer, mComp, prevT);
    renderer.autoClear = prevAuto;
    return true;
  }

  // ---- anisotropic filtering on every texture the world streams in
  var seen = typeof WeakSet !== 'undefined' ? new WeakSet() : null, lastAniso = 0;
  function aniso() {
    var a = window.__WG_API, r = a && a.render && a.render(), sc = r && r.scene, ren = r && r.renderer;
    if (!sc || !seen) return;
    var max = 16; try { max = ren.capabilities.getMaxAnisotropy(); } catch (e) { }
    var want = Math.max(1, Math.min(max, S.anisotropy | 0));
    if (want !== lastAniso) { seen = new WeakSet(); lastAniso = want; }
    var n = 0;
    sc.traverse(function (o) {
      if (n > 4000) return; var ms = o.material; if (!ms) return;
      (Array.isArray(ms) ? ms : [ms]).forEach(function (m) {
        ['map', 'normalMap', 'roughnessMap', 'emissiveMap'].forEach(function (k) {
          var t = m[k]; if (!t || seen.has(t)) return; seen.add(t);
          if (t.anisotropy !== want && !t.isDataTexture) { t.anisotropy = want; t.needsUpdate = true; n++; }
        });
      });
    });
  }

  // ---- adaptive quality: keeps the frame rate near the target by stepping effects down, and back up when there is headroom
  function adapt() {
    var st = window.RR && window.RR.stats, fps = st && st.fps; if (!fps || !S.enabled || !S.adaptive || recOn) return;
    var cap = window.__RR_FPS_CAP || 60, target = Math.min(60, cap || 60) * 0.9, now = performance.now();
    if (fps < target) { highSince = 0; if (!lowSince) lowSince = now; if (now - lowSince > 4000 && level < 3) { level++; lowSince = now; if (level === 3) console.info('[RRGfx] effects paused to hold the frame rate'); } }
    else if (fps > target + 4) { lowSince = 0; if (!highSince) highSince = now; if (now - highSince > 15000 && level > 0) { level--; highSince = now; } }
  }
  setInterval(function () { try { adapt(); } catch (e) { } }, 1000);
  setInterval(function () { try { aniso(); } catch (e) { } }, 4000);

  window.__RR_POST = function (r, s, c) {
    try { return post(r, s, c); } catch (e) { failed = true; console.warn('[RRGfx] post-processing disabled:', e); return false; }
  };

  function set(k, v) {
    if (k === 'preset') { applyPreset(v); return true; }
    if (!(k in D)) return false; S[k] = typeof D[k] === 'number' ? +v : typeof D[k] === 'boolean' ? !!v : v;
    if (k === 'enabled' && v) { failed = false; level = 0; }
    save(); return true;
  }
  function applyPreset(name) { var p = PRESETS[name]; if (!p) return false; Object.assign(S, p, { preset: name }); failed = false; level = 0; save(); return true; }
  window.RRGfx = {
    version: '2.0', defaults: D, presets: Object.keys(PRESETS),
    get: function (k) { return k ? S[k] : Object.assign({}, S); }, set: set, preset: applyPreset,
    reset: function () { S = Object.assign({}, D); level = 0; failed = false; save(); },
    level: function () { return level; },
    recording: function (on) { recOn = !!on; if (recOn && level > 1) level = 1; lowSince = highSince = 0; }, active: function () { return S.enabled && !failed && level < 3 && !!T; },
    // UI rows used by the pause menu: [key, label, min, max, step]
    sliders: [['exposure', 'Exposure', 0.6, 1.6, 0.02], ['bloom', 'Bloom', 0, 1.5, 0.05], ['bloomThreshold', 'Bloom threshold', 0.3, 1, 0.02],
      ['contrast', 'Contrast', 0.8, 1.4, 0.02], ['saturation', 'Saturation', 0.5, 1.6, 0.02], ['vibrance', 'Vibrance', 0, 1, 0.05],
      ['warmth', 'Warmth', -0.1, 0.12, 0.01], ['sharpen', 'Sharpen', 0, 1, 0.05], ['vignette', 'Vignette', 0, 1, 0.05],
      ['aberration', 'Lens edge', 0, 1, 0.05], ['grain', 'Film grain', 0, 0.12, 0.01], ['anisotropy', 'Texture filtering', 1, 16, 1]],
    toggles: [['enabled', 'RTX effects'], ['adaptive', 'Hold 60 fps automatically'], ['msaa', 'Anti-aliasing (MSAA 4x)'], ['filmic', 'Filmic tone curve']]
  };
})();
