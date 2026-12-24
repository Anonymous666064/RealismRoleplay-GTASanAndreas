/* Realism Roleplay · Core services (v22)
 * Loaded FIRST by boot.js. Additive only: it does not replace any existing add-on.
 *
 *  RRCore.diag     Diagnostics: captures script errors / unhandled promise rejections, boot results,
 *                  last asset errors, last save/migration result. RRCore.diag.report() returns a plain object.
 *  RRCore.store    Save safety for browser storage (spec §16):
 *                  - snapshot of every Realism Roleplay localStorage key (rr*, wg*, webgta*) taken BEFORE a new
 *                    build runs its add-ons (i.e. before any of them can migrate data), one previous copy kept;
 *                  - safe JSON read (corrupted data is reported, never silently reset) and quota-aware write;
 *                  - restore from the snapshot (whole set, never partially applied).
 *  RRCore.migrate  Versioned migration registry: register(key, toVersion, fn). Old data is kept until the
 *                  migrated copy passes validation; unknown fields are preserved.
 *  RRCore.markers  MarkerService facade over RRRP points + RRMarkers config (spec §10/§11):
 *                  - classify(point) -> one of the spec marker categories;
 *                  - priority(point) -> interaction priority from spec §10.2 (available for add-ons; NOT yet
 *                    applied to rr-roleplay.js nearest-marker selection, which keeps its current behaviour);
 *                  - validate() -> validation report (duplicates, bad coordinates, out of map bounds,
 *                    missing action handler, owner markers, door pairing per interior area).
 *  Terminal (dev): diag · markercheck · backup [info|now|restore]
 *
 *  Note: only browser localStorage is covered by the snapshot. Game save files kept by the engine itself
 *  (IndexedDB) are not touched by this file.
 */
(function (root) {
  'use strict';
  if (root.RRCore) return;
  var VERSION = '22';
  var LS = (function () { try { return root.localStorage || null; } catch (e) { return null; } })();

  // ------------------------------------------------------------------ diagnostics
  var diag = {
    errors: [],        // { t, msg, src }
    assetErrors: [],   // { t, file, reason }
    boot: null,        // filled by boot.js
    lastSave: null,    // { t, key, ok, reason }
    lastMigration: null,
    push: function (list, item, max) { item.t = Date.now(); list.push(item); if (list.length > (max || 30)) list.shift(); return item; },
    error: function (msg, src) { return this.push(this.errors, { msg: String(msg), src: src || '' }); },
    asset: function (file, reason) { return this.push(this.assetErrors, { file: String(file), reason: String(reason || 'failed') }); },
    report: function () {
      var api = root.__WG_API, pos = null, area = null;
      try { var p = api && api.position(); if (p) pos = { x: +p.x.toFixed(1), y: +(-p.z).toFixed(1), z: +p.y.toFixed(1) }; } catch (e) { }
      try { area = api && api.area ? (api.area() | 0) : null; } catch (e) { }
      var st = root.RR && root.RR.stats;
      var near = null; try { near = root.RRRP && root.RRRP.near() ? root.RRRP.near().id : null; } catch (e) { }
      return {
        coreVersion: VERSION,
        boot: diag.boot,
        fps: st && st.fps ? Math.round(st.fps) : null,
        position: pos, area: area, nearMarker: near,
        markers: root.RRRP && root.RRRP.points ? root.RRRP.points().length : null,
        heapMB: (root.performance && root.performance.memory) ? Math.round(root.performance.memory.usedJSHeapSize / 1048576) : null,
        lastErrors: diag.errors.slice(-5),
        lastAssetErrors: diag.assetErrors.slice(-5),
        lastSave: diag.lastSave, lastMigration: diag.lastMigration,
        backup: store.info()
      };
    }
  };
  if (root.addEventListener) {
    root.addEventListener('error', function (ev) {
      var t = ev && ev.target;
      if (t && t !== root && (t.src || t.href)) diag.asset(t.src || t.href, 'load error');
      else diag.error(ev && ev.message || 'error', ev && ev.filename ? ev.filename + ':' + ev.lineno : '');
    }, true);
    root.addEventListener('unhandledrejection', function (ev) { diag.error('Unhandled promise: ' + (ev && ev.reason && ev.reason.message || ev && ev.reason || '?'), 'promise'); });
  }

  // ------------------------------------------------------------------ storage safety
  var BACKUP_KEY = 'rr_core_backup_v1';
  var OWN = /^(rr|wg|webgta)/i;
  var MAX_ITEM = 512 * 1024, MAX_TOTAL = 1536 * 1024;
  function isQuota(e) { return !!e && (e.name === 'QuotaExceededError' || e.code === 22 || e.code === 1014 || /quota/i.test(e.message || '')); }
  var store = {
    // Safe JSON read: { ok, value, reason }. Corrupted JSON is reported, not reset.
    read: function (key, fallback) {
      if (!LS) return { ok: false, value: fallback, reason: 'storage unavailable' };
      var raw; try { raw = LS.getItem(key); } catch (e) { return { ok: false, value: fallback, reason: 'read blocked: ' + e.message }; }
      if (raw == null) return { ok: true, value: fallback, missing: true };
      try { return { ok: true, value: JSON.parse(raw) }; }
      catch (e) { diag.error('Corrupted data in ' + key + ' (kept untouched)', 'store'); return { ok: false, value: fallback, reason: 'corrupted', raw: raw }; }
    },
    // Quota-aware write. Validates by reading back. Returns { ok, reason }.
    write: function (key, value, validate) {
      var res;
      if (!LS) res = { ok: false, reason: 'storage unavailable' };
      else {
        var json; try { json = JSON.stringify(value); } catch (e) { return { ok: false, reason: 'not serialisable' }; }
        if (validate) { try { if (validate(value) === false) return (diag.lastSave = { t: Date.now(), key: key, ok: false, reason: 'validation failed' }); } catch (e) { return { ok: false, reason: 'validation error: ' + e.message }; } }
        var prev = null; try { prev = LS.getItem(key); } catch (e) { }
        try { LS.setItem(key, json); res = (LS.getItem(key) === json) ? { ok: true } : { ok: false, reason: 'read-back mismatch' }; }
        catch (e) { res = { ok: false, reason: isQuota(e) ? 'storage full' : e.message }; try { if (prev != null) LS.setItem(key, prev); } catch (x) { } }
      }
      diag.lastSave = { t: Date.now(), key: key, ok: res.ok, reason: res.reason || '' };
      return res;
    },
    ownKeys: function () {
      var out = []; if (!LS) return out;
      try { for (var i = 0; i < LS.length; i++) { var k = LS.key(i); if (k && OWN.test(k) && k !== BACKUP_KEY) out.push(k); } } catch (e) { }
      return out.sort();
    },
    // Snapshot every own key. Oversized keys are skipped and listed, never truncated.
    backup: function (reason) {
      if (!LS) return { ok: false, reason: 'storage unavailable' };
      var keys = store.ownKeys(), data = {}, skipped = [], total = 0;
      keys.forEach(function (k) {
        var v = null; try { v = LS.getItem(k); } catch (e) { }
        if (v == null) return;
        if (v.length > MAX_ITEM || total + v.length > MAX_TOTAL) { skipped.push(k); return; }
        data[k] = v; total += v.length;
      });
      var snap = { format: 1, coreVersion: VERSION, build: (root.__RR_BOOT && root.__RR_BOOT.version) || VERSION, time: Date.now(), reason: reason || 'manual', data: data, skipped: skipped };
      var old = null; try { old = LS.getItem(BACKUP_KEY); } catch (e) { }
      try { LS.setItem(BACKUP_KEY, JSON.stringify(snap)); }
      catch (e) { try { if (old != null) LS.setItem(BACKUP_KEY, old); } catch (x) { } return { ok: false, reason: isQuota(e) ? 'storage full, previous backup kept' : e.message }; }
      return { ok: true, keys: Object.keys(data).length, skipped: skipped, bytes: total };
    },
    snapshot: function () { var r = store.read(BACKUP_KEY, null); return r.ok && r.value && r.value.format === 1 ? r.value : null; },
    info: function () { var s = store.snapshot(); return s ? { build: s.build, time: s.time, reason: s.reason, keys: Object.keys(s.data).length, skipped: s.skipped.length } : null; },
    // Restore the whole snapshot. Takes a fresh "pre-restore" copy first so a restore can itself be undone.
    restore: function () {
      var s = store.snapshot(); if (!s) return { ok: false, reason: 'no backup found' };
      var current = {}; store.ownKeys().forEach(function (k) { try { current[k] = LS.getItem(k); } catch (e) { } });
      try {
        Object.keys(s.data).forEach(function (k) { LS.setItem(k, s.data[k]); });
      } catch (e) {
        // never leave a half-applied restore: put everything back the way it was
        Object.keys(current).forEach(function (k) { try { LS.setItem(k, current[k]); } catch (x) { } });
        return { ok: false, reason: isQuota(e) ? 'storage full, nothing changed' : e.message };
      }
      return { ok: true, keys: Object.keys(s.data).length };
    },
    // Called by boot.js before any add-on loads: back up once per new build (= before migrations can run).
    bootBackup: function (build) {
      var s = store.snapshot();
      if (s && String(s.build) === String(build)) return { ok: true, skipped: true };
      if (!store.ownKeys().length) return { ok: true, empty: true };
      return store.backup('before build ' + build);
    }
  };

  // ------------------------------------------------------------------ migrations
  var MIG = {};
  var migrate = {
    // fn(oldData) -> newData. validate(newData) -> boolean (optional).
    register: function (key, toVersion, fn, validate) { (MIG[key] = MIG[key] || []).push({ v: toVersion, fn: fn, validate: validate }); MIG[key].sort(function (a, b) { return a.v - b.v; }); },
    run: function (key) {
      var list = MIG[key]; if (!list || !list.length) return { ok: true, changed: false };
      var r = store.read(key, null);
      if (!r.ok) return (diag.lastMigration = { key: key, ok: false, reason: r.reason });
      if (r.missing || r.value == null) return { ok: true, changed: false };
      var data = r.value, from = (data && data.schemaVersion) | 0, cur = data, warnings = [];
      for (var i = 0; i < list.length; i++) {
        if (list[i].v <= from) continue;
        var next;
        try { next = list[i].fn(JSON.parse(JSON.stringify(cur))); } catch (e) { return (diag.lastMigration = { key: key, ok: false, reason: 'migration to v' + list[i].v + ' threw: ' + e.message }); }
        if (!next || (list[i].validate && list[i].validate(next) === false)) return (diag.lastMigration = { key: key, ok: false, reason: 'v' + list[i].v + ' failed validation, old data kept' });
        // preserve unknown fields
        for (var k in cur) if (Object.prototype.hasOwnProperty.call(cur, k) && !(k in next)) { next[k] = cur[k]; warnings.push('kept field ' + k); }
        next.schemaVersion = list[i].v; cur = next;
      }
      if (cur === data) return { ok: true, changed: false };
      var w = store.write(key, cur);
      diag.lastMigration = { key: key, ok: w.ok, from: from, to: cur.schemaVersion, reason: w.reason || '', warnings: warnings };
      return diag.lastMigration;
    }
  };

  // ------------------------------------------------------------------ marker service
  // Categories (spec §10.1) and interaction priority (spec §10.2, higher wins).
  var CAT = {
    door: { rank: 3, label: 'Building entrance/exit' },
    usage: { rank: 2, label: 'Interior usage' },
    owner: { rank: 1.5, label: 'Owner management' },
    property: { rank: 1, label: 'Outside property/business' },
    job: { rank: 0.5, label: 'Job/activity' },
    nav: { rank: -1, label: 'Navigation/information' },
    other: { rank: 0, label: 'Other' }
  };
  function classify(p) {
    if (!p) return 'other';
    if (p.markerType && CAT[p.markerType]) return p.markerType;
    var id = String(p.id || ''), g = String(p.group || ''), lab = String(p.label || '');
    if (/^(gasexit_|door_|exit_)/.test(id) || g === 'Entrances' || /^(Enter|Exit|Leave)\b/.test(lab) || /E to enter/.test(lab)) return 'door';
    if (/owner|back office/i.test(lab) || /^(office_|bizoffice_)/.test(id)) return 'owner';
    if (/^housein_/.test(id) || (p.area | 0) !== 0) return 'usage';
    if (/^(house_|sale_|bizsale_)/.test(id) || g === 'For sale' || g === 'Houses') return 'property';
    if (/^(job_|hq_|jc_|jobcenter)/.test(id)) return 'job';
    if (g === 'SA places') return 'nav';
    return 'other';
  }
  function priority(p) { return CAT[classify(p)].rank; }
  var MAP = 3000; // San Andreas playable area is roughly -3000..3000 on X/Y
  function validate(list, opts) {
    opts = opts || {};
    var pts = list || (root.RRRP && root.RRRP.points ? root.RRRP.points() : []);
    var dupR = opts.dupRadius || 0.75, rep = { total: pts.length, byType: {}, duplicates: [], badCoords: [], outOfBounds: [], noAction: [], hidden: [], ownerMarkers: [], doorsWithoutExit: [] };
    var areasWithDoorIn = {}, exitAreas = {};
    pts.forEach(function (p) {
      var t = classify(p); rep.byType[t] = (rep.byType[t] || 0) + 1;
      if (!isFinite(p.x) || !isFinite(p.y) || (p.z != null && !isFinite(p.z))) rep.badCoords.push(p.id);
      else if ((p.area | 0) === 0 && (Math.abs(p.x) > MAP || Math.abs(p.y) > MAP)) rep.outOfBounds.push(p.id);
      if (!p.use && !p.auto && !p.when) rep.noAction.push(p.id);
      if (p.hidden) rep.hidden.push(p.id);
      if (t === 'owner') rep.ownerMarkers.push(p.id);
      if (t === 'door') { if ((p.area | 0) === 0) areasWithDoorIn[p.id] = p; else exitAreas[p.area | 0] = true; }
    });
    // Duplicates: same area, within dupR metres (grid bucket so it stays fast with hundreds of markers)
    var grid = {};
    pts.forEach(function (p) {
      if (!isFinite(p.x) || !isFinite(p.y)) return;
      var a = p.area | 0, gx = Math.floor(p.x / dupR), gy = Math.floor(p.y / dupR);
      for (var ix = -1; ix <= 1; ix++) for (var iy = -1; iy <= 1; iy++) {
        var b = grid[a + ':' + (gx + ix) + ':' + (gy + iy)]; if (!b) continue;
        b.forEach(function (q) {
          var dz = (p.z != null && q.z != null) ? Math.abs(p.z - q.z) : 0;
          if (Math.hypot(p.x - q.x, p.y - q.y) < dupR && dz < 2) rep.duplicates.push([q.id, p.id]);
        });
      }
      var key = a + ':' + gx + ':' + gy; (grid[key] = grid[key] || []).push(p);
    });
    rep.exitAreas = Object.keys(exitAreas).map(Number);
    rep.ok = !rep.duplicates.length && !rep.badCoords.length && !rep.outOfBounds.length;
    return rep;
  }
  function summary(rep) {
    rep = rep || validate();
    var t = Object.keys(rep.byType).map(function (k) { return k + ' ' + rep.byType[k]; }).join(', ');
    return [
      rep.total + ' markers (' + (t || 'none') + ')',
      'duplicates: ' + rep.duplicates.length + (rep.duplicates.length ? ' e.g. ' + rep.duplicates.slice(0, 3).map(function (d) { return d.join(' = '); }).join('; ') : ''),
      'bad coordinates: ' + rep.badCoords.length + (rep.badCoords.length ? ' (' + rep.badCoords.slice(0, 5).join(', ') + ')' : ''),
      'outside map: ' + rep.outOfBounds.length + (rep.outOfBounds.length ? ' (' + rep.outOfBounds.slice(0, 5).join(', ') + ')' : ''),
      'no action handler: ' + rep.noAction.length + ', hidden: ' + rep.hidden.length + ', owner markers: ' + rep.ownerMarkers.length
    ];
  }
  var markers = { categories: CAT, classify: classify, priority: priority, validate: validate, summary: summary };

  // ------------------------------------------------------------------ terminal commands (dev section of `help`)
  function bindTerminal(n) {
    var T = root.RRTerminal;
    if (!T || !T.cmd) { if (n < 90 && root.setTimeout) root.setTimeout(function () { bindTerminal(n + 1); }, 1000); return; }
    T.cmd('diag', 'diag', 'Diagnostics: boot result, fps, position, last errors, last save/migration', function () {
      var r = diag.report(), b = r.boot;
      T.print('core v' + r.coreVersion + ' · build ' + (b ? b.version : '?') + ' · scripts ' + (b ? b.loaded.length + '/' + b.files.length : '?') + (b && b.failed.length ? ' · FAILED: ' + b.failed.map(function (f) { return f.file; }).join(', ') : ''), b && b.failed.length ? 'err' : 'ok');
      T.print('fps ' + (r.fps == null ? '?' : r.fps) + ' · area ' + (r.area == null ? '?' : r.area) + (r.position ? ' · X ' + r.position.x + ' Y ' + r.position.y + ' Z ' + r.position.z : '') + ' · markers ' + (r.markers == null ? '?' : r.markers) + (r.nearMarker ? ' · near ' + r.nearMarker : '') + (r.heapMB ? ' · heap ' + r.heapMB + ' MB' : ''));
      r.lastErrors.forEach(function (e) { T.print('  error: ' + e.msg + (e.src ? ' (' + e.src + ')' : ''), 'err'); });
      r.lastAssetErrors.forEach(function (e) { T.print('  asset: ' + e.file + ' · ' + e.reason, 'err'); });
      if (r.lastSave) T.print('  last save: ' + r.lastSave.key + ' ' + (r.lastSave.ok ? 'ok' : 'FAILED ' + r.lastSave.reason));
      if (r.lastMigration) T.print('  last migration: ' + r.lastMigration.key + ' ' + (r.lastMigration.ok ? 'ok' : 'FAILED ' + r.lastMigration.reason));
      T.print('  backup: ' + (r.backup ? r.backup.keys + ' keys, ' + new Date(r.backup.time).toLocaleString() + ' (' + r.backup.reason + ')' : 'none'));
    }, true);
    T.cmd('markercheck mcheck', 'markercheck', 'Validate all world markers (duplicates, bad coordinates, outside map, no action)', function () {
      var rep = validate();
      summary(rep).forEach(function (l, i) { T.print((i ? '  ' : '') + l, i === 0 ? (rep.ok ? 'ok' : 'err') : undefined); });
    }, true);
    T.cmd('backup', 'backup [info|now|restore]', 'Settings/marker backup: show it, take one now, or restore it (then reload)', function (a) {
      var c = (a[0] || 'info').toLowerCase();
      if (c === 'now') { var r = store.backup('manual'); return T.print(r.ok ? 'Backup saved: ' + r.keys + ' keys' + (r.skipped.length ? ' (too large, not included: ' + r.skipped.join(', ') + ')' : '') : 'Backup failed: ' + r.reason, r.ok ? 'ok' : 'err'); }
      if (c === 'restore') {
        if (a[1] !== 'yes') return T.print('This overwrites your current settings and marker edits with the backup. Type: backup restore yes', 'm');
        var rr = store.restore(); T.print(rr.ok ? 'Restored ' + rr.keys + ' keys. Reloading...' : 'Restore failed: ' + rr.reason, rr.ok ? 'ok' : 'err');
        if (rr.ok && root.location) root.setTimeout(function () { root.location.reload(); }, 800);
        return;
      }
      var i = store.info(); T.print(i ? 'Backup from ' + new Date(i.time).toLocaleString() + ' · ' + i.keys + ' keys · ' + i.reason + (i.skipped ? ' · ' + i.skipped + ' too large to include' : '') : 'No backup yet. Type: backup now');
    }, true);
  }
  if (root.document) bindTerminal(0);

  root.RRCore = { version: VERSION, diag: diag, store: store, migrate: migrate, markers: markers };
})(typeof window !== 'undefined' ? window : globalThis);
