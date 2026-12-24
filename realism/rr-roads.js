/* rr-roads.js v1.0 - texture/model mod importer ("IMG overrides").
 * Lets the player import PC GTA:SA mod files (.txd / .dff), e.g. the "GTA 5 style roads" texture pack,
 * from a .zip, a loose file selection, a folder, or a .img archive. Files are kept in IndexedDB
 * (rr-img-overrides / files, key = lower-case IMG entry name). The game's IMG reader (main thread and
 * workers) checks this store first, so an imported lae2roads.txd replaces the one in your gta3.img.
 * Nothing from the mod is bundled with the game: you import your own download. Reload after changes.
 * Terminal: roads | roads import | roads folder | roads list | roads on | roads off | roads clear | roads remove <name>
 */
(function () {
  'use strict';
  var DB = 'rr-img-overrides', ST = 'files', META = '__meta__';
  var MAX_FILE = 64 * 1024 * 1024, OK_EXT = /\.(txd|dff)$/i;

  function toast(m, k) { try { if (window.RRUI && window.RRUI.toast) return window.RRUI.toast(m, k); } catch (e) { } console.log('[RR roads] ' + m); }

  // ---------- IndexedDB ----------
  var dbp = null;
  function idb() {
    if (dbp) return dbp;
    dbp = new Promise(function (res, rej) {
      try {
        var r = indexedDB.open(DB, 1);
        r.onupgradeneeded = function () { try { r.result.createObjectStore(ST); } catch (e) { } };
        r.onsuccess = function () { res(r.result); };
        r.onerror = function () { rej(r.error || new Error('IndexedDB open failed')); };
      } catch (e) { rej(e); }
    });
    return dbp;
  }
  function run(mode, fn) {
    return idb().then(function (d) {
      return new Promise(function (res, rej) {
        var tx = d.transaction(ST, mode), st = tx.objectStore(ST), out;
        var r = fn(st); if (r) r.onsuccess = function () { out = r.result; };
        tx.oncomplete = function () { res(out); };
        tx.onerror = tx.onabort = function () { rej(tx.error || new Error('IndexedDB error')); };
      });
    });
  }
  function put(k, v) { return run('readwrite', function (s) { return s.put(v, k); }); }
  function get(k) { return run('readonly', function (s) { return s.get(k); }); }
  function del(k) { return run('readwrite', function (s) { return s.delete(k); }); }
  function keys() { return run('readonly', function (s) { return s.getAllKeys(); }).then(function (k) { return (k || []).filter(function (x) { return x !== META; }); }); }
  function clearAll() { return run('readwrite', function (s) { return s.clear(); }); }
  function setEnabled(on) { return put(META, { enabled: !!on, at: Date.now() }); }
  function enabled() { return get(META).then(function (m) { return !(m && m.enabled === false); }); }

  // ---------- validation ----------
  function cleanName(n) {
    n = String(n || '').replace(/\\/g, '/').split('/').pop().trim().toLowerCase();
    if (!n || n.length > 23 || !OK_EXT.test(n) || /[^a-z0-9_.\-]/.test(n)) return null; // IMG names are max 23 chars + NUL
    return n;
  }
  function u32(b, o) { return (b[o] | (b[o + 1] << 8) | (b[o + 2] << 16) | (b[o + 3] << 24)) >>> 0; }
  // RenderWare chunk ids: 0x16 texture dictionary, 0x10 clump
  function validFor(name, b) {
    if (!b || b.length < 12 || b.length > MAX_FILE) return false;
    var id = u32(b, 0), size = u32(b, 4);
    if (size > b.length - 12 + 16) return false;
    return /\.txd$/i.test(name) ? id === 0x16 : id === 0x10;
  }

  // ---------- zip reader (stored + deflate, via DecompressionStream) ----------
  function inflateRaw(bytes) {
    if (typeof DecompressionStream === 'undefined') return Promise.reject(new Error('This browser cannot unzip; extract the zip and import the .txd files instead'));
    var ds = new DecompressionStream('deflate-raw');
    var stream = new Blob([bytes]).stream().pipeThrough(ds);
    return new Response(stream).arrayBuffer().then(function (ab) { return new Uint8Array(ab); });
  }
  function readZip(buf) {
    var b = new Uint8Array(buf), eocd = -1;
    for (var i = b.length - 22; i >= Math.max(0, b.length - 65557); i--) { if (u32(b, i) === 0x06054b50) { eocd = i; break; } }
    if (eocd < 0) return Promise.reject(new Error('Not a zip file'));
    var count = b[eocd + 10] | (b[eocd + 11] << 8), off = u32(b, eocd + 16), list = [];
    for (var n = 0; n < count && off + 46 <= b.length; n++) {
      if (u32(b, off) !== 0x02014b50) break;
      var method = b[off + 10] | (b[off + 11] << 8), csize = u32(b, off + 20), flags = b[off + 8] | (b[off + 9] << 8);
      var nlen = b[off + 28] | (b[off + 29] << 8), xlen = b[off + 30] | (b[off + 31] << 8), clen = b[off + 32] | (b[off + 33] << 8);
      var lho = u32(b, off + 42), name = new TextDecoder().decode(b.subarray(off + 46, off + 46 + nlen));
      off += 46 + nlen + xlen + clen;
      var clean = cleanName(name); if (!clean) continue;
      if (flags & 1) { list.push({ name: clean, err: 'encrypted' }); continue; }
      if (u32(b, lho) !== 0x04034b50) continue;
      var ds = lho + 30 + (b[lho + 26] | (b[lho + 27] << 8)) + (b[lho + 28] | (b[lho + 29] << 8));
      list.push({ name: clean, method: method, data: b.subarray(ds, ds + csize) });
    }
    return list.reduce(function (p, e) {
      return p.then(function (acc) {
        if (e.err) { acc.push(e); return acc; }
        if (e.method === 0) { acc.push({ name: e.name, bytes: e.data.slice() }); return acc; }
        if (e.method !== 8) { acc.push({ name: e.name, err: 'unsupported compression' }); return acc; }
        return inflateRaw(e.data).then(function (u) { acc.push({ name: e.name, bytes: u }); return acc; }, function () { acc.push({ name: e.name, err: 'could not unzip' }); return acc; });
      });
    }, Promise.resolve([]));
  }

  // ---------- IMG VER2 reader ----------
  function readImg(buf) {
    var b = new Uint8Array(buf);
    if (b.length < 8 || String.fromCharCode(b[0], b[1], b[2], b[3]) !== 'VER2') return Promise.reject(new Error('Only VER2 (San Andreas PC) .img archives are supported'));
    var n = u32(b, 4), out = [];
    for (var i = 0; i < n; i++) {
      var o = 8 + i * 32; if (o + 32 > b.length) break;
      var off = u32(b, o) * 2048, sz = (b[o + 4] | (b[o + 5] << 8)) * 2048, raw = '';
      for (var j = 8; j < 32 && b[o + j]; j++) raw += String.fromCharCode(b[o + j]);
      var name = cleanName(raw); if (!name || !sz || off + sz > b.length) continue;
      out.push({ name: name, bytes: b.slice(off, off + sz) });
    }
    return Promise.resolve(out);
  }

  // ---------- import ----------
  function readFile(f) { return f.arrayBuffer ? f.arrayBuffer() : new Response(f).arrayBuffer(); }
  function expand(f) {
    var nm = String(f.name || '').toLowerCase();
    if (/\.zip$/.test(nm)) return readFile(f).then(readZip);
    if (/\.img$/.test(nm)) return readFile(f).then(readImg);
    if (/\.(rar|7z)$/.test(nm)) return Promise.resolve([{ name: f.name, err: 'rar/7z cannot be opened in the browser: extract it first, then use "roads folder"' }]);
    var c = cleanName(nm); if (!c) return Promise.resolve([]);
    if (f.size > MAX_FILE) return Promise.resolve([{ name: c, err: 'too large' }]);
    return readFile(f).then(function (ab) { return [{ name: c, bytes: new Uint8Array(ab) }]; });
  }
  function importFiles(files) {
    files = Array.prototype.slice.call(files || []);
    var rep = { saved: [], skipped: [] };
    return files.reduce(function (p, f) {
      return p.then(function () { return expand(f); }).then(function (items) {
        return items.reduce(function (q, it) {
          return q.then(function () {
            if (it.err) { rep.skipped.push(it.name + ' (' + it.err + ')'); return; }
            if (!validFor(it.name, it.bytes)) { rep.skipped.push(it.name + ' (not a PC RenderWare file)'); return; }
            return put(it.name, it.bytes).then(function () { rep.saved.push(it.name); });
          });
        }, Promise.resolve());
      }, function (e) { rep.skipped.push((f && f.name) + ' (' + (e && e.message || e) + ')'); });
    }, Promise.resolve()).then(function () { return setEnabled(true); }).then(function () { return rep; });
  }
  function pick(folder) {
    return new Promise(function (res) {
      var inp = document.createElement('input'); inp.type = 'file'; inp.multiple = true;
      if (folder) { inp.webkitdirectory = true; inp.setAttribute('webkitdirectory', ''); }
      else inp.accept = '.zip,.txd,.dff,.img';
      inp.style.display = 'none';
      inp.onchange = function () { res(inp.files); try { inp.remove(); } catch (e) { } };
      document.body.appendChild(inp); inp.click();
    });
  }
  function report(rep, print) {
    var msg = 'Imported ' + rep.saved.length + ' file(s)' + (rep.skipped.length ? ', skipped ' + rep.skipped.length : '') + '. Reload the page to see the new textures.';
    print(msg, rep.saved.length ? 'ok' : 'err');
    if (rep.skipped.length) print('Skipped: ' + rep.skipped.slice(0, 12).join(', ') + (rep.skipped.length > 12 ? ' ...' : ''), 'm');
    toast(msg, rep.saved.length ? 'ok' : 'err');
  }

  // ---------- terminal ----------
  (function reg(tries) {
    var TT = window.RRTerminal; if (!TT || !TT.cmd) { if (tries < 60) setTimeout(function () { reg(tries + 1); }, 500); return; }
    TT.cmd(['roads', 'texmod'], 'roads [import|folder|list|on|off|clear|remove <name>]', 'Import a texture mod (e.g. GTA 5 style roads .txd files) over your gta3.img', function (args) {
      var sub = (args[0] || 'status').toLowerCase(), pr = function (t, k) { TT.print(t, k); };
      var fail = function (e) { pr('Error: ' + (e && e.message || e), 'err'); };
      if (sub === 'import' || sub === 'folder') { pr('Pick the mod ' + (sub === 'folder' ? 'folder' : '.zip / .txd files') + '...', 'm'); return pick(sub === 'folder').then(importFiles).then(function (r) { report(r, pr); }, fail); }
      if (sub === 'list') return keys().then(function (k) { pr(k.length ? k.sort().join(', ') : 'No imported files.', 'm'); }, fail);
      if (sub === 'on' || sub === 'off') return setEnabled(sub === 'on').then(function () { pr('Texture mod ' + sub + '. Reload the page to apply.', 'ok'); }, fail);
      if (sub === 'clear') return clearAll().then(function () { pr('All imported files removed. Reload to go back to your original textures.', 'ok'); }, fail);
      if (sub === 'remove') { var n = cleanName(args[1]); if (!n) return pr('Usage: roads remove <name.txd>', 'err'); return del(n).then(function () { pr('Removed ' + n + '. Reload to apply.', 'ok'); }, fail); }
      return Promise.all([keys(), enabled()]).then(function (r) {
        pr('Texture mod: ' + (r[1] ? 'on' : 'off') + ', ' + r[0].length + ' file(s) imported' + (window.__rrImgOvHits ? ', ' + window.__rrImgOvHits + ' used this session' : '') + '. "roads import" to add files.', 'm');
      }, fail);
    });
  })(0);

  window.RRRoads = { version: '1.0', importFiles: importFiles, readZip: readZip, readImg: readImg, list: keys, enable: setEnabled, enabled: enabled, clear: clearAll, remove: function (n) { return del(cleanName(n)); }, _cleanName: cleanName, _valid: validFor };
})();
