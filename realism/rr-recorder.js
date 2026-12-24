// Realism Roleplay recorder (RRRecorder): Rockstar-Editor style clip recording.
// F9 starts/stops recording the game canvas, F10 opens the editor (clip library, playback, trim, rename,
// export/download, delete). Clips are kept in the browser (IndexedDB) so they survive a reload.
(function () {
  'use strict';
  var R = window.RRUI; if (!R || window.RRRecorder) return;
  var h = R.h;
  var DB = 'rr-recorder', STORE = 'clips';
  var cfg = Object.assign({ fps: 60, bitrate: 10, hideHud: false, maxMin: 10, res: 1080, codec: 'auto' }, R.store.get ? (R.store.get('rec') || {}) : {});
  // v6: older saves used 12 Mbps VP9 at native size, the main cause of laggy clips; move them to the new defaults once.
  if (!cfg.v6) { cfg.v6 = 1; cfg.bitrate = Math.min(cfg.bitrate, 10); if (!cfg.res) cfg.res = 1080; cfg.codec = 'auto'; }
  function saveCfg() { try { R.store.set && R.store.set('rec', cfg); } catch (e) { } }

  R.css('rr-rec-css', [
    '#rr-rec-ind{position:fixed;top:14px;left:50%;transform:translateX(-50%);z-index:9500;background:rgba(0,0,0,.7);color:#fff;font:700 13px/1 "Segoe UI",Arial,sans-serif;padding:7px 12px;border-radius:3px;display:none;align-items:center;gap:8px;letter-spacing:.05em;pointer-events:none}',
    '#rr-rec-ind.on{display:flex}#rr-rec-ind i{width:11px;height:11px;border-radius:50%;background:#e03131;animation:rrrec 1s infinite}',
    '@keyframes rrrec{50%{opacity:.25}}',
    'body.rr-rec-clean [id*="hud" i],body.rr-rec-clean .hud,body.rr-rec-clean #rr-toasts{opacity:0!important}',
    '#rr-ed{background:#0b0d10;display:flex;flex-direction:column}',
    '#rr-ed .top{height:56px;display:flex;align-items:center;justify-content:space-between;padding:0 22px;background:linear-gradient(90deg,#111,#1b1f24);border-bottom:2px solid #e8a33d}',
    '#rr-ed .top b{font:900 italic 24px/1 Impact,"Arial Black",sans-serif;letter-spacing:.03em}#rr-ed .top b span{color:#e8a33d}',
    '#rr-ed .main{flex:1;display:flex;min-height:0}',
    '#rr-ed .lib{width:330px;overflow:auto;background:#121519;border-right:1px solid #222}',
    '#rr-ed .clip{display:flex;gap:10px;padding:10px;cursor:pointer;border-bottom:1px solid #1d2126}',
    '#rr-ed .clip:hover,#rr-ed .clip.sel{background:#e8a33d;color:#000}',
    '#rr-ed .clip img{width:112px;height:63px;object-fit:cover;background:#000;flex:none}',
    '#rr-ed .clip small{display:block;opacity:.7;font-size:11px;margin-top:3px}',
    '#rr-ed .stage{flex:1;display:flex;flex-direction:column;padding:16px;gap:10px;min-width:0}',
    '#rr-ed video{flex:1;min-height:0;width:100%;background:#000;object-fit:contain}',
    '#rr-ed .tl{position:relative;height:34px;background:#1b1f24;cursor:pointer}',
    '#rr-ed .tl .rg{position:absolute;top:0;bottom:0;background:rgba(232,163,61,.35);border-left:2px solid #e8a33d;border-right:2px solid #e8a33d}',
    '#rr-ed .tl .ph{position:absolute;top:-3px;bottom:-3px;width:2px;background:#fff}',
    '#rr-ed .row{display:flex;gap:8px;flex-wrap:wrap;align-items:center}',
    '#rr-ed .row input[type=text]{background:#1b1f24;border:1px solid #333;color:#fff;padding:7px 9px;font:inherit;width:220px}',
    '#rr-ed .empty{margin:auto;opacity:.6;text-align:center;max-width:420px}'
  ].join('\n'));

  // ------------------------------------------------------------ storage
  var memClips = []; // fallback if IndexedDB is unavailable
  function db() {
    return new Promise(function (res, rej) {
      if (!window.indexedDB) return rej(new Error('no idb'));
      var rq = indexedDB.open(DB, 1);
      rq.onupgradeneeded = function () { rq.result.createObjectStore(STORE, { keyPath: 'id' }); };
      rq.onsuccess = function () { res(rq.result); }; rq.onerror = function () { rej(rq.error); };
    });
  }
  function tx(mode, fn) {
    return db().then(function (d) {
      return new Promise(function (res, rej) {
        var t = d.transaction(STORE, mode), s = t.objectStore(STORE), out = fn(s);
        t.oncomplete = function () { res(out && out.result !== undefined ? out.result : out); };
        t.onerror = function () { rej(t.error); };
      });
    });
  }
  function putClip(c) { return tx('readwrite', function (s) { return s.put(c); }).catch(function () { memClips = memClips.filter(function (x) { return x.id !== c.id; }); memClips.push(c); }); }
  function delClip(id) { return tx('readwrite', function (s) { return s.delete(id); }).catch(function () { memClips = memClips.filter(function (x) { return x.id !== id; }); }); }
  function allClips() {
    return tx('readonly', function (s) { return s.getAll(); })
      .then(function (l) { return (l || []).concat(memClips); }, function () { return memClips.slice(); })
      .then(function (l) { return l.sort(function (a, b) { return b.created - a.created; }); });
  }

  // ------------------------------------------------------------ recording
  var rec = null, chunks = [], t0 = 0, timer = 0, thumb = null, mime = '';
  var ind = null;
  // v6: hardware-encodable H.264 first (GPU encoder on most PCs/phones = no stutter), then VP8 (cheap), VP9 last
  // (software VP9 at 60 fps was what made clips lag while driving).
  function pickMime() {
    if (typeof MediaRecorder === 'undefined') return null;
    var l = cfg.codec === 'vp9' ? ['video/webm;codecs=vp9'] : cfg.codec === 'vp8' ? ['video/webm;codecs=vp8'] : [];
    l = l.concat(['video/mp4;codecs=avc1.640028', 'video/webm;codecs=h264', 'video/mp4;codecs=avc1', 'video/mp4', 'video/webm;codecs=vp8', 'video/webm', 'video/webm;codecs=vp9']);
    for (var i = 0; i < l.length; i++) if (!MediaRecorder.isTypeSupported || MediaRecorder.isTypeSupported(l[i])) return l[i];
    return '';
  }
  function canvas() { var a = R.api(); return (a && a.canvas && a.canvas()) || document.querySelector('canvas'); }
  function fmt(s) { s = Math.max(0, Math.floor(s)); var m = Math.floor(s / 60); return m + ':' + ('0' + (s % 60)).slice(-2); }
  function indicator() {
    if (!ind) { ind = h('div', { id: 'rr-rec-ind' }, [h('i'), h('span', { text: 'REC 0:00' })]); document.body.appendChild(ind); }
    return ind;
  }
  function grabThumb(c) {
    try { var t = document.createElement('canvas'); t.width = 224; t.height = 126; t.getContext('2d').drawImage(c, 0, 0, 224, 126); var u = t.toDataURL('image/jpeg', 0.7); if (u.length > 2000) thumb = u; } catch (e) { }
  }
  // v6 capture: the game canvas is copied once per frame into a fixed-size recording canvas (1080p/720p, or native)
  // at an even frame rate, and only that canvas is encoded. A 4K/HiDPI canvas no longer goes to the encoder, frames
  // are paced evenly (no judder when the game's frame time varies), and the copy is a single GPU blit.
  var cap = null, capCtx = null, capTrack = null, raf = 0, lastFrame = 0, srcCanvas = null;
  // v6: when the game offers an after-draw hook, copy there (same task as the WebGL draw, so never a blank or stale
  // frame); otherwise fall back to our own requestAnimationFrame.
  var afterDraw = false, prevAfter = null;
  function pumpAfter(now) { try { prevAfter && prevAfter(now); } catch (e) { } copy(now || performance.now()); }
  function pump(now) {
    if (!rec) return;
    raf = requestAnimationFrame(pump);
    copy(now);
  }
  function copy(now) {
    if (!rec || !cap) return;
    var step = 1000 / cfg.fps;
    if (now - lastFrame < step - 2) return;
    lastFrame = now - ((now - lastFrame) % step);
    try {
      if (cap.width !== targetW(srcCanvas) || cap.height !== targetH(srcCanvas)) { cap.width = targetW(srcCanvas); cap.height = targetH(srcCanvas); capCtx.imageSmoothingQuality = 'high'; }
      capCtx.drawImage(srcCanvas, 0, 0, cap.width, cap.height);
      if (capTrack && capTrack.requestFrame) capTrack.requestFrame();
    } catch (e) { }
  }
  function targetH(c) { var hgt = c.height || 720; return cfg.res && hgt > cfg.res ? cfg.res : hgt & ~1; }
  function targetW(c) { var hh = targetH(c); return Math.round((c.width || 1280) * hh / (c.height || 720)) & ~1; }
  function start() {
    if (rec) return true;
    var c = canvas();
    mime = pickMime();
    if (mime === null || !c || !c.captureStream) { R.toast('Recording is not supported in this browser', 'err'); return false; }
    var stream;
    srcCanvas = c;
    try {
      cap = document.createElement('canvas'); cap.width = targetW(c); cap.height = targetH(c);
      capCtx = cap.getContext('2d', { alpha: false, desynchronized: true });
      capCtx.imageSmoothingEnabled = true; capCtx.imageSmoothingQuality = 'high';
      stream = cap.captureStream(0); capTrack = stream.getVideoTracks()[0];
      if (!capTrack || !capTrack.requestFrame) { stream = cap.captureStream(cfg.fps); capTrack = null; }
    } catch (e) {
      cap = null; capCtx = null; capTrack = null;
      try { stream = c.captureStream(cfg.fps); } catch (e2) { R.toast('Could not capture the game screen', 'err'); return false; }
    }
    if (capTrack && capTrack.contentHint !== undefined) capTrack.contentHint = 'motion';
    // Bitrate scaled to the clip size: the setting is for 1080p60; 720p30 gets far less, so the encoder keeps up.
    var px = cap ? cap.width * cap.height : (c.width * c.height), bps = cfg.bitrate * 1e6 * Math.min(1.6, Math.max(0.3, px / (1920 * 1080))) * (cfg.fps >= 50 ? 1 : 0.65);
    try { rec = new MediaRecorder(stream, mime ? { mimeType: mime, videoBitsPerSecond: Math.round(bps) } : { videoBitsPerSecond: Math.round(bps) }); }
    catch (e) { try { rec = new MediaRecorder(stream); } catch (e2) { R.toast('Could not start the recorder', 'err'); return false; } }
    chunks = []; thumb = null; t0 = performance.now(); lastFrame = 0;
    rec.ondataavailable = function (e) { if (e.data && e.data.size) chunks.push(e.data); };
    rec.onstop = finish;
    rec.start(2000);
    if (cap) {
      if (window.__RR_AFTER_DRAW_OK) { afterDraw = true; prevAfter = window.__RR_AFTER_DRAW || null; window.__RR_AFTER_DRAW = pumpAfter; }
      else raf = requestAnimationFrame(pump);
    }
    if (cfg.hideHud) document.body.classList.add('rr-rec-clean');
    try { window.RRPerf && window.RRPerf.setRecording(true); } catch (e) { }
    var el = indicator(); el.classList.add('on');
    timer = setInterval(function () {
      var s = (performance.now() - t0) / 1000;
      el.lastChild.textContent = 'REC ' + fmt(s);
      if (!thumb && s > 1.5) grabThumb(cap || c);
      if (s > cfg.maxMin * 60) stop();
    }, 500);
    R.toast('Recording ' + (cap ? cap.width + 'x' + cap.height : 'native') + ' @ ' + cfg.fps + ' fps, ' + (/mp4|h264|avc/.test(mime) ? 'H.264' : /vp9/.test(mime) ? 'VP9' : 'VP8') + ' (F9 to stop)', 'ok');
    return true;
  }
  function stop() {
    if (!rec) return;
    clearInterval(timer); cancelAnimationFrame(raf);
    if (afterDraw) { if (window.__RR_AFTER_DRAW === pumpAfter) window.__RR_AFTER_DRAW = prevAfter; afterDraw = false; prevAfter = null; }
    try { rec.state !== 'inactive' && rec.stop(); } catch (e) { finish(); }
    if (ind) ind.classList.remove('on');
    document.body.classList.remove('rr-rec-clean');
    try { window.RRPerf && window.RRPerf.setRecording(false); } catch (e) { }
  }
  function finish() {
    var r = rec; rec = null; if (!r) return;
    cap = null; capCtx = null; capTrack = null; srcCanvas = null;
    var dur = (performance.now() - t0) / 1000;
    if (!chunks.length) { R.toast('Nothing was recorded', 'err'); return; }
    var blob = new Blob(chunks, { type: (mime || 'video/webm').split(';')[0] }); chunks = [];
    var d = new Date(), n = 0;
    var clip = { id: 'c' + d.getTime(), name: 'Clip ' + d.toLocaleDateString() + ' ' + d.toLocaleTimeString(), created: d.getTime(), dur: dur, type: blob.type, size: blob.size, thumb: thumb, blob: blob, tin: 0, tout: dur };
    putClip(clip).then(function () { R.toast('Clip saved (' + fmt(dur) + '). F10 opens the editor.', 'ok', 4000); if (R.isOpen('editor')) refresh(); });
    n++;
  }
  function toggle() { return rec ? (stop(), false) : start(); }
  function recording() { return !!rec; }

  // ------------------------------------------------------------ editor
  var root = null, lib = null, stage = null, video = null, sel = null, url = null, wasPaused = false;
  function openEditor() {
    if (R.isOpen('editor')) return;
    if (rec) stop();
    var a = R.api(); wasPaused = !!(a && a.isPaused && a.isPaused());
    try { a && a.pause && a.pause(); } catch (e) { }
    root = h('div', { id: 'rr-ed', class: 'rr-ov' }, [
      h('div', { class: 'top' }, [h('b', { html: 'ROCKSTAR <span>EDITOR</span>' }),
        h('div', { class: 'row' }, [
          h('button', { class: 'rr-btn', onclick: function () { close(); setTimeout(start, 150); } }, '● Record new clip'),
          settingsBtn('hideHud', 'Hide HUD while recording'),
          settingsSel('fps', [[30, '30 fps'], [60, '60 fps']]),
          settingsSel('res', [[720, '720p'], [1080, '1080p'], [1440, '1440p'], [0, 'Native size']]),
          settingsSel('bitrate', [[5, '5 Mbps'], [8, '8 Mbps'], [10, '10 Mbps'], [16, '16 Mbps'], [25, '25 Mbps']]),
          settingsSel('codec', [['auto', 'Codec: auto (H.264)'], ['vp8', 'VP8'], ['vp9', 'VP9 (slow)']]),
          h('button', { class: 'rr-btn', onclick: close }, 'Close (Esc)')])]),
      h('div', { class: 'main' }, [lib = h('div', { class: 'lib' }), stage = h('div', { class: 'stage' })])
    ]);
    document.body.appendChild(root);
    R.open('editor', { onClose: teardown });
    refresh();
  }
  function settingsBtn(k, label) {
    var b = h('button', { class: 'rr-btn' + (cfg[k] ? ' on' : ''), onclick: function () { cfg[k] = !cfg[k]; saveCfg(); b.classList.toggle('on', cfg[k]); } }, label);
    return b;
  }
  function settingsSel(k, opts) {
    return h('select', { class: 'rr-btn', onchange: function (e) { var v = e.target.value; cfg[k] = isNaN(+v) ? v : +v; saveCfg(); } },
      opts.map(function (o) { var el = h('option', { value: o[0], text: o[1] }); if (String(cfg[k]) === String(o[0])) el.selected = true; return el; }));
  }
  function teardown() {
    if (video) { try { video.pause(); } catch (e) { } }
    if (url) { URL.revokeObjectURL(url); url = null; }
    if (root) root.remove(); root = null; video = null; sel = null;
    var a = R.api(); if (a && !wasPaused && a.play) try { a.play(); } catch (e) { }
  }
  function close() { R.close('editor'); }
  function refresh() {
    if (!lib) return;
    allClips().then(function (l) {
      lib.innerHTML = '';
      if (!l.length) { stage.innerHTML = ''; stage.appendChild(h('div', { class: 'empty', html: '<h2>No clips yet</h2>Press <b>F9</b> in game to start recording, and F9 again to stop. Your clips appear here.' })); return; }
      l.forEach(function (c) {
        lib.appendChild(h('div', { class: 'clip' + (sel && sel.id === c.id ? ' sel' : ''), onclick: function () { pick(c); } }, [
          c.thumb ? h('img', { src: c.thumb }) : h('img'),
          h('div', null, [h('b', { text: c.name }), h('small', { text: fmt(c.dur) + ' · ' + (c.size / 1048576).toFixed(1) + ' MB' })])]));
      });
      if (!sel || !l.some(function (c) { return c.id === sel.id; })) pick(l[0]); else { var s = l.find(function (c) { return c.id === sel.id; }); sel = s; }
    });
  }
  function pick(c) {
    sel = c;
    Array.prototype.forEach.call(lib.children, function (el, i) { el.classList.toggle('sel', el.querySelector('b') && el.querySelector('b').textContent === c.name); });
    if (url) URL.revokeObjectURL(url);
    url = URL.createObjectURL(c.blob);
    stage.innerHTML = '';
    video = h('video', { src: url, controls: true, playsinline: true });
    var tl = h('div', { class: 'tl' }), rg = h('div', { class: 'rg' }), ph = h('div', { class: 'ph' });
    tl.appendChild(rg); tl.appendChild(ph);
    var name = h('input', { type: 'text', value: c.name });
    var info = h('span', { class: 'rr-muted' });
    function D() { return isFinite(video.duration) && video.duration > 0 ? video.duration : c.dur; }
    function paint() {
      var d = D(); rg.style.left = (c.tin / d * 100) + '%'; rg.style.width = Math.max(0, (c.tout - c.tin) / d * 100) + '%';
      ph.style.left = (video.currentTime / d * 100) + '%';
      info.textContent = 'In ' + fmt(c.tin) + '  Out ' + fmt(c.tout) + '  Length ' + fmt(c.tout - c.tin);
    }
    video.addEventListener('timeupdate', function () { if (!video.paused && video.currentTime >= c.tout) { video.pause(); video.currentTime = c.tin; } paint(); });
    video.addEventListener('loadedmetadata', function () {
      // webm from MediaRecorder often reports Infinity until seeked
      if (!isFinite(video.duration)) { video.currentTime = 1e7; video.addEventListener('seeked', function f() { video.removeEventListener('seeked', f); video.currentTime = c.tin || 0; paint(); }); }
      if (c.tout > D()) c.tout = D(); paint();
    });
    tl.addEventListener('click', function (e) { var r = tl.getBoundingClientRect(); video.currentTime = (e.clientX - r.left) / r.width * D(); paint(); });
    stage.appendChild(video); stage.appendChild(tl);
    stage.appendChild(h('div', { class: 'row' }, [
      h('button', { class: 'rr-btn', onclick: function () { video.currentTime = c.tin; video.play(); } }, '▶ Play range'),
      h('button', { class: 'rr-btn', onclick: function () { c.tin = Math.min(video.currentTime, c.tout - 0.2); paint(); putClip(c); } }, '[ Set in'),
      h('button', { class: 'rr-btn', onclick: function () { c.tout = Math.max(video.currentTime, c.tin + 0.2); paint(); putClip(c); } }, 'Set out ]'),
      h('button', { class: 'rr-btn', onclick: function () { c.tin = 0; c.tout = D(); paint(); putClip(c); } }, 'Reset trim'),
      [0.25, 0.5, 1, 2].map ? h('select', { class: 'rr-btn', onchange: function (e) { video.playbackRate = +e.target.value; } },
        [0.25, 0.5, 1, 2].map(function (r) { var o = h('option', { value: r, text: r + 'x speed' }); if (r === 1) o.selected = true; return o; })) : null,
      info]));
    stage.appendChild(h('div', { class: 'row' }, [
      name,
      h('button', { class: 'rr-btn', onclick: function () { c.name = name.value.trim() || c.name; putClip(c).then(refresh); R.toast('Renamed', 'ok'); } }, 'Rename'),
      h('button', { class: 'rr-btn', onclick: function () { download(c.blob, c.name); } }, '⬇ Download full'),
      h('button', { class: 'rr-btn', onclick: function () { exportTrim(c); } }, '⬇ Export trimmed'),
      h('button', { class: 'rr-btn', onclick: function () { if (confirm('Delete "' + c.name + '"?')) delClip(c.id).then(function () { sel = null; refresh(); }); } }, '🗑 Delete')]));
  }
  function download(blob, name) {
    var ext = /mp4/.test(blob.type) ? 'mp4' : 'webm';
    var a = h('a', { href: URL.createObjectURL(blob), download: name.replace(/[^\w\- ]+/g, '_') + '.' + ext });
    document.body.appendChild(a); a.click(); setTimeout(function () { URL.revokeObjectURL(a.href); a.remove(); }, 2000);
  }
  // Re-records the in..out range of the clip in real time (keeps the original untouched).
  function exportTrim(c) {
    if (!video || !video.captureStream && !video.mozCaptureStream) { R.toast('Trimmed export needs Chrome, Edge or Firefox; downloading the full clip instead', 'err'); return download(c.blob, c.name); }
    var st = (video.captureStream || video.mozCaptureStream).call(video), m = pickMime() || '', out = [], mr;
    try { mr = new MediaRecorder(st, m ? { mimeType: m, videoBitsPerSecond: cfg.bitrate * 1e6 } : undefined); } catch (e) { return download(c.blob, c.name); }
    mr.ondataavailable = function (e) { if (e.data.size) out.push(e.data); };
    mr.onstop = function () { var b = new Blob(out, { type: (m || 'video/webm').split(';')[0] }); download(b, c.name + ' (trim)'); R.toast('Trimmed clip exported', 'ok'); };
    video.playbackRate = 1; video.muted = true; video.currentTime = c.tin;
    video.addEventListener('seeked', function f() {
      video.removeEventListener('seeked', f); mr.start(500); video.play();
      var iv = setInterval(function () { if (!video || video.currentTime >= c.tout || video.ended) { clearInterval(iv); try { video && video.pause(); } catch (e) { } mr.state !== 'inactive' && mr.stop(); } }, 50);
    });
    R.toast('Exporting ' + fmt(c.tout - c.tin) + ' (plays through once)…', 'ok', 3000);
  }

  // ------------------------------------------------------------ keys
  R.key('F9', function () { toggle(); }, { when: function () { return R.started() && !R.isOpen('editor'); } });
  R.key('F10', function () { R.isOpen('editor') ? close() : openEditor(); }, { when: function () { return R.started() && (!R.top() || R.top() === 'editor'); } });

  window.RRRecorder = { toggle: toggle, start: start, stop: stop, recording: recording, openEditor: openEditor, close: close, clips: allClips, config: cfg, save: saveCfg };
  try {
    window.RRTerminal && window.RRTerminal.cmd && window.RRTerminal.cmd('rec', 'rec [fps 30|60] [res 720|1080|1440|0] [bitrate N] [codec auto|vp8|vp9]', 'Recorder settings (F9 record, F10 editor)', function (a) {
      var T = window.RRTerminal;
      for (var i = 0; i + 1 < a.length; i += 2) { var k = a[i], v = a[i + 1]; if (k in cfg) cfg[k] = isNaN(+v) ? v : +v; }
      saveCfg(); T.print('Recorder: ' + cfg.fps + ' fps, ' + (cfg.res || 'native') + 'p, ' + cfg.bitrate + ' Mbps, codec ' + cfg.codec, 'c');
    });
  } catch (e) { }
})();
