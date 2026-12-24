/* RealismRoleplay · Clothing v1.0 (v14)
 * SA-MP roleplay style clothing stores and wardrobe, plugged into the roleplay core (RRRP).
 * - Clothing stores around San Andreas (Binco, SubUrban, Pro-Laps, Victim, ZIP, Didier Sachs): walk into the
 *   pink marker and press \ to browse, try on (free preview) and buy outfits.
 * - Wardrobe: every outfit you bought, 5 saved outfit slots, change at any of your homes or in a store.
 * - Your current outfit is saved on your character, so it comes back on load.
 * Honest limit: an "outfit" is a full character model swap (the game has no per-piece clothing layers yet).
 * Terminal: clothes [list|wear <skin>|stores|status]
 */
(function () {
  'use strict';
  if (window.RRClothing) return;
  var R = function () { return window.RRUI; };
  var A = function () { return window.__WG_API; };

  function boot(n) {
    if (!window.RRRP || !window.RRUI) { if (n < 120) setTimeout(function () { boot(n + 1); }, 500); return; }
    init();
  }

  function init() {
    var rp = window.RRRP, toast = rp.toast, money = rp.money;
    var NAMES = {}; (R().SKINS || []).forEach(function (s) { NAMES[s[0]] = s[1]; });
    function nm(k) { return NAMES[k] || (R().skinName ? R().skinName(k) : k); }
    function D() {
      var d = rp.data();
      if (!d.clothes || typeof d.clothes !== 'object') d.clothes = { owned: ['cj'], outfits: [], bought: 0, spent: 0 };
      if (!Array.isArray(d.clothes.owned)) d.clothes.owned = ['cj'];
      if (d.clothes.owned.indexOf('cj') < 0) d.clothes.owned.unshift('cj');
      if (!Array.isArray(d.clothes.outfits)) d.clothes.outfits = [];
      return d.clothes;
    }
    function cur() { try { return (A().skin && A().skin()) || 'cj'; } catch (e) { return 'cj'; } }
    function remember(k) {
      try { var ch = R().activeCharacter(); if (ch) { ch.skin = k; R().saveProfile(); } } catch (e) { }
    }
    function wear(k, quiet) {
      if (rp.inCar && rp.inCar()) { toast('Get out of the vehicle to change clothes', 'err'); return Promise.resolve(false); }
      if (window.RRJobs) { try { var dd = rp.data(); if (dd.duty) toast('You are on duty: your uniform comes off when you go off duty', 'warn'); } catch (e) { } }
      return Promise.resolve(R().applySkin(k)).then(function (ok) {
        if (ok) { remember(k); if (!quiet) toast('Now wearing: ' + nm(k), 'ok', 1800); }
        return ok;
      });
    }

    // ------------------------------------------------------------------ stores (San Andreas map coords)
    var STORES = [
      { id: 'binco_ls', brand: 'Binco', area: 'Ganton', x: 2244, y: -1665 },
      { id: 'suburban_ls', brand: 'SubUrban', area: 'Jefferson', x: 2112, y: -1211 },
      { id: 'prolaps_ls', brand: 'Pro-Laps', area: 'Rodeo', x: 499, y: -1360 },
      { id: 'victim_ls', brand: 'Victim', area: 'Rodeo', x: 461, y: -1500 },
      { id: 'didier_ls', brand: 'Didier Sachs', area: 'Rodeo', x: 454, y: -1478 },
      { id: 'zip_ls', brand: 'ZIP', area: 'Downtown LS', x: 1456, y: -1137 },
      { id: 'binco_sf', brand: 'Binco', area: 'Juniper Hollow', x: -2374, y: 910 },
      { id: 'zip_sf', brand: 'ZIP', area: 'Downtown SF', x: -1882, y: 866 },
      { id: 'victim_sf', brand: 'Victim', area: 'Downtown SF', x: -1694, y: 951 },
      { id: 'binco_lv', brand: 'Binco', area: 'Emerald Isle', x: 2101, y: 2257 },
      { id: 'zip_lv', brand: 'ZIP', area: 'Emerald Isle', x: 2090, y: 2224 },
      { id: 'victim_lv', brand: 'Victim', area: 'Creek', x: 2802, y: 2430 }
    ];
    // brand catalogues: [skin, price]
    var CAT = {
      'Binco': [['wmyst', 180], ['bmyst', 180], ['wfyst', 180], ['wmost', 220], ['hfyri', 260], ['bfyri', 260]],
      'SubUrban': [['fam1', 450], ['ballas1', 450], ['vla1', 450], ['bmydj', 600], ['bmyst', 240]],
      'Pro-Laps': [['wmybmx', 520], ['bmyri', 680], ['wmyst', 300], ['wfyst', 300]],
      'Victim': [['wmyri', 900], ['omyri', 900], ['hfyri', 850], ['bfyri', 850], ['bmydj', 950]],
      'ZIP': [['bmyri', 700], ['wmyri', 700], ['omyri', 700], ['wfyst', 520], ['wmost', 560]],
      'Didier Sachs': [['bmori', 4800], ['wfyri', 5600], ['wmyri', 2400], ['bmyri', 2400]]
    };
    var COLOR = '#e86ab8';

    var trying = null; // { prev }
    function endTry() {
      if (!trying) return;
      var prev = trying.prev; trying = null;
      if (prev && prev !== cur()) R().applySkin(prev);
    }

    function storeMenu(s) {
      var items = CAT[s.brand] || [];
      rp.page({ title: s.brand + ' · ' + s.area, build: function () {
        var c = D();
        return {
          text: 'Wearing: ' + nm(cur()) + '\nTry on is free. Bought outfits go to your wardrobe.\nCash ' + money(R().cash()) + ' · Bank ' + money(R().profile.bank),
          items: items.map(function (it) {
            var k = it[0], own = c.owned.indexOf(k) >= 0;
            return { label: nm(k), right: own ? 'owned' : money(it[1]), fn: function () { itemMenu(s, k, it[1]); } };
          }).concat([{ label: 'My wardrobe', fn: wardrobe }])
        };
      } });
    }
    function itemMenu(s, k, price) {
      var c = D(), own = c.owned.indexOf(k) >= 0;
      rp.page({ title: nm(k), text: (own ? 'You own this outfit.' : 'Price ' + money(price) + ' (cash first, then bank).') + '\nTrying on reverts when you leave without buying.',
        items: [
          { label: 'Try on', fn: function () {
            if (!trying) trying = { prev: cur() };
            R().applySkin(k).then(function (ok) { if (ok) toast('Trying on ' + nm(k), 'ok', 1500); });
          } },
          own ? { label: 'Wear it', fn: function () { trying = null; wear(k); } }
            : { label: 'Buy · ' + money(price), fn: function () {
              if (!R().pay(price, s.brand + ': ' + nm(k))) return;
              var cc = D(); cc.owned.push(k); cc.bought++; cc.spent += price; rp.save();
              trying = null; wear(k, true); toast('Bought ' + nm(k) + ' at ' + s.brand, 'ok', 2500); rp.back();
            } },
          { label: 'Back', fn: function () { endTry(); rp.back(); } }
        ] });
    }

    function atHome() { try { return !!(window.RRSleep && window.RRSleep.atBed()); } catch (e) { return false; } }
    function nearStore() {
      if (nearHere()) return true;
      try { var p = rp.me(); return STORES.some(function (s) { return Math.hypot(s.x - p.x, s.y - p.y) < 25; }); } catch (e) { return false; }
    }
    function wardrobe(force) {
      var here = force === true || atHome() || nearStore() || (window.RRHousing && window.RRHousing.inside && window.RRHousing.inside());
      if (!here) return toast('Your wardrobe is at home. Go to one of your houses or a clothing store.', 'warn', 3500);
      rp.page({ title: 'Wardrobe', build: function () {
        var c = D(), now = cur();
        var items = c.owned.map(function (k) { return { label: (k === now ? '● ' : '') + nm(k), fn: function () { trying = null; wear(k); rp.refresh(); } }; });
        items.push({ label: 'Saved outfits (' + c.outfits.length + '/5)', fn: outfits });
        return { text: 'Wearing: ' + nm(now) + ' · ' + c.owned.length + ' outfits owned', items: items };
      } });
    }
    function outfits() {
      rp.page({ title: 'Saved outfits', build: function () {
        var c = D();
        var items = c.outfits.map(function (o, i) {
          return { label: o.name, right: nm(o.skin), fn: function () {
            rp.page({ title: o.name, items: [
              { label: 'Wear', fn: function () { wear(o.skin); rp.back(); } },
              { label: 'Rename', fn: function () { rp.ask('Rename outfit', 'Name', o.name, function (v) { if (v) { o.name = String(v).slice(0, 24); rp.save(); rp.refresh(); } }); } },
              { label: 'Delete', fn: function () { c.outfits.splice(i, 1); rp.save(); rp.back(); } }
            ] });
          } };
        });
        if (c.outfits.length < 5) items.push({ label: '+ Save what I wear now', fn: function () {
          rp.ask('Save outfit', 'Name', 'Outfit ' + (c.outfits.length + 1), function (v) { c.outfits.push({ name: String(v || 'Outfit').slice(0, 24), skin: cur() }); rp.save(); rp.refresh(); });
        } });
        return { text: 'Quick outfit slots (for example: work, street, formal).', items: items };
      } });
    }

    // ------------------------------------------------------------------ v1.1 full clothing store UI (DOM overlay)
    var STYLE_OF = { wmyst: 'Street', bmyst: 'Street', wfyst: 'Street', wmost: 'Casual', hfyri: 'Smart', bfyri: 'Smart', fam1: 'Gang colours', ballas1: 'Gang colours', vla1: 'Gang colours', bmydj: 'Street', wmybmx: 'Sport', bmyri: 'Smart', wmyri: 'Smart', omyri: 'Smart', bmori: 'Formal', wfyri: 'Formal', cj: 'Casual' };
    var BRAND_COL = { 'Binco': '#4caf50', 'SubUrban': '#ff9800', 'Pro-Laps': '#03a9f4', 'Victim': '#e91e63', 'ZIP': '#ffeb3b', 'Didier Sachs': '#b388ff' };
    var here = null; // { brand, x, y, area } set while the player shops inside a store interior
    function nearHere() {
      if (!here) return false;
      try { var p = rp.me(), a = rp.area ? rp.area() : 0; return (a | 0) === (here.area | 0) && Math.hypot(here.x - p.x, here.y - p.y) < 40; } catch (e) { return false; }
    }
    (function css() {
      var s = document.createElement('style'); s.id = 'rr-cstore-css';
      s.textContent = [
        '#rr-cstore{position:fixed;inset:0;z-index:2500;display:none;align-items:center;justify-content:center;background:rgba(0,0,0,.55);font:13px/1.35 system-ui,sans-serif;color:#fff}',
        '#rr-cstore .win{width:min(860px,94vw);height:min(560px,88vh);background:linear-gradient(180deg,#14171c,#0d0f13);border:1px solid #2a2f38;border-radius:10px;display:flex;flex-direction:column;overflow:hidden;box-shadow:0 18px 60px rgba(0,0,0,.6)}',
        '#rr-cstore .hd{display:flex;align-items:center;gap:12px;padding:12px 16px;border-bottom:1px solid #232831}',
        '#rr-cstore .brand{font:900 22px/1 system-ui;letter-spacing:.5px}',
        '#rr-cstore .money{margin-left:auto;font-size:12px;opacity:.85;text-align:right}',
        '#rr-cstore .x{background:#2a2f38;border:0;color:#fff;border-radius:6px;padding:6px 10px;cursor:pointer}',
        '#rr-cstore .body{flex:1;display:flex;min-height:0}',
        '#rr-cstore .tabs{width:150px;border-right:1px solid #232831;padding:8px;display:flex;flex-direction:column;gap:4px;overflow:auto}',
        '#rr-cstore .tab{background:none;border:0;color:#cfd6dc;text-align:left;padding:8px 10px;border-radius:6px;cursor:pointer;font:inherit}',
        '#rr-cstore .tab.on,#rr-cstore .tab:hover{background:#232831;color:#fff}',
        '#rr-cstore .grid{flex:1;overflow:auto;padding:12px;display:grid;grid-template-columns:repeat(auto-fill,minmax(180px,1fr));gap:10px;align-content:start}',
        '#rr-cstore .card{background:#1a1e25;border:1px solid #262b34;border-radius:8px;padding:10px;display:flex;flex-direction:column;gap:6px}',
        '#rr-cstore .card.on{border-color:#ffd23f}',
        '#rr-cstore .sw{height:64px;border-radius:6px;display:flex;align-items:flex-end;padding:6px;font:700 11px system-ui;color:#000}',
        '#rr-cstore .nm{font-weight:700}#rr-cstore .meta{font-size:11px;opacity:.7}',
        '#rr-cstore .row{display:flex;gap:6px}#rr-cstore .row button{flex:1;border:0;border-radius:5px;padding:6px 4px;cursor:pointer;font:600 12px system-ui;background:#2a2f38;color:#fff}',
        '#rr-cstore .row button.buy{background:#2e7d32}#rr-cstore .row button.buy[disabled]{background:#3a3f48;opacity:.6;cursor:default}',
        '#rr-cstore .ft{padding:8px 16px;border-top:1px solid #232831;font-size:12px;opacity:.8;display:flex;gap:12px}'
      ].join('\n');
      document.head.appendChild(s);
    })();
    var ui = null, uiBrand = null, uiTab = 'All';
    function closeStore() {
      if (!ui || ui.style.display === 'none') return;
      ui.style.display = 'none'; endTry();
      try { R().close('rr-cstore', true); } catch (e) { }
    }
    function renderStore() {
      if (!ui) return;
      var c = D(), now = cur(), brand = uiBrand, items = (CAT[brand] || []).slice();
      var tabs = ['All'].concat(items.map(function (i) { return STYLE_OF[i[0]] || 'Other'; }).filter(function (v, i, a) { return a.indexOf(v) === i; })).concat(['My wardrobe', 'Saved outfits']);
      if (tabs.indexOf(uiTab) < 0) uiTab = 'All';
      var h = '<div class="win"><div class="hd"><div class="brand" style="color:' + (BRAND_COL[brand] || '#fff') + '">' + brand + '</div><div class="meta">Wearing: <b>' + nm(now) + '</b>' + (trying ? ' · trying on' : '') + '</div>' +
        '<div class="money">Cash ' + money(R().cash()) + '<br>Bank ' + money(R().profile.bank) + '</div><button class="x" data-a="close">Close (Esc)</button></div><div class="body"><div class="tabs">';
      tabs.forEach(function (t) { h += '<button class="tab' + (t === uiTab ? ' on' : '') + '" data-tab="' + t + '">' + t + '</button>'; });
      h += '</div><div class="grid">';
      if (uiTab === 'My wardrobe') {
        if (!c.owned.length) h += '<div class="meta">You own no outfits yet.</div>';
        c.owned.forEach(function (k) {
          h += '<div class="card' + (k === now ? ' on' : '') + '"><div class="sw" style="background:#90a4ae">' + (STYLE_OF[k] || 'Outfit') + '</div><div class="nm">' + nm(k) + '</div>' +
            '<div class="row"><button data-a="wear" data-k="' + k + '">' + (k === now ? 'Wearing' : 'Wear') + '</button><button data-a="sell" data-k="' + k + '">Return</button></div></div>';
        });
      } else if (uiTab === 'Saved outfits') {
        c.outfits.forEach(function (o, i) {
          h += '<div class="card"><div class="sw" style="background:#b0bec5">Slot ' + (i + 1) + '</div><div class="nm">' + o.name + '</div><div class="meta">' + nm(o.skin) + '</div>' +
            '<div class="row"><button data-a="wear" data-k="' + o.skin + '">Wear</button><button data-a="delo" data-i="' + i + '">Delete</button></div></div>';
        });
        if (c.outfits.length < 5) h += '<div class="card"><div class="nm">Save current outfit</div><div class="meta">' + nm(now) + '</div><div class="row"><button data-a="saveo">Save slot ' + (c.outfits.length + 1) + '</button></div></div>';
      } else {
        items.filter(function (it) { return uiTab === 'All' || (STYLE_OF[it[0]] || 'Other') === uiTab; }).forEach(function (it) {
          var k = it[0], own = c.owned.indexOf(k) >= 0, afford = R().cash() + R().profile.bank >= it[1];
          h += '<div class="card' + (k === now ? ' on' : '') + '"><div class="sw" style="background:' + (BRAND_COL[brand] || '#888') + '">' + (STYLE_OF[k] || 'Outfit') + '</div>' +
            '<div class="nm">' + nm(k) + '</div><div class="meta">' + (own ? 'Owned' : money(it[1])) + '</div><div class="row">' +
            '<button data-a="try" data-k="' + k + '">Try on</button>' +
            (own ? '<button data-a="wear" data-k="' + k + '">Wear</button>' : '<button class="buy" data-a="buy" data-k="' + k + '" data-p="' + it[1] + '"' + (afford ? '' : ' disabled') + '>Buy</button>') + '</div></div>';
        });
      }
      h += '</div></div><div class="ft"><span>Try-on is free and reverts when you close without buying.</span><span>Return gives back 50%.</span><span>Owned ' + c.owned.length + ' · spent ' + money(c.spent || 0) + '</span></div></div>';
      ui.innerHTML = h;
    }
    function store(brand, at) {
      if (rp.inCar && rp.inCar()) return toast('Get out of the vehicle first', 'warn');
      uiBrand = CAT[brand] ? brand : 'Binco'; uiTab = 'All';
      if (at) here = { brand: uiBrand, x: at.x, y: at.y, area: at.area | 0 };
      if (!ui) {
        ui = document.createElement('div'); ui.id = 'rr-cstore'; document.body.appendChild(ui);
        ui.addEventListener('click', function (e) {
          var b = e.target.closest('button'); if (!b) return;
          if (b.dataset.tab) { uiTab = b.dataset.tab; return renderStore(); }
          var a = b.dataset.a, k = b.dataset.k, c = D();
          if (a === 'close') return closeStore();
          if (a === 'try') { if (!trying) trying = { prev: cur() }; R().applySkin(k).then(function () { renderStore(); }); return; }
          if (a === 'wear') { trying = null; Promise.resolve(wear(k)).then(renderStore); return; }
          if (a === 'buy') {
            var p = +b.dataset.p; if (!R().pay(p, uiBrand + ': ' + nm(k))) return;
            c.owned.push(k); c.bought++; c.spent += p; rp.save(); trying = null;
            Promise.resolve(wear(k, true)).then(renderStore); toast('Bought ' + nm(k) + ' at ' + uiBrand, 'ok', 2200); return;
          }
          if (a === 'sell') {
            if (c.owned.length <= 1) return toast('Keep at least one outfit', 'warn');
            var price = 0; Object.keys(CAT).forEach(function (br) { CAT[br].forEach(function (it) { if (it[0] === k) price = Math.max(price, it[1]); }); });
            c.owned.splice(c.owned.indexOf(k), 1); var back = Math.round(price * 0.5);
            if (back) R().addCash(back, 'Returned ' + nm(k));
            if (cur() === k) wear(c.owned[0], true); rp.save(); toast('Returned ' + nm(k) + (back ? ' · +' + money(back) : ''), 'ok'); return renderStore();
          }
          if (a === 'saveo') { c.outfits.push({ name: 'Outfit ' + (c.outfits.length + 1), skin: cur() }); rp.save(); return renderStore(); }
          if (a === 'delo') { c.outfits.splice(+b.dataset.i, 1); rp.save(); return renderStore(); }
        });
      }
      try { R().open('rr-cstore', { onClose: function () { if (ui) ui.style.display = 'none'; endTry(); } }); } catch (e) { }
      ui.style.display = 'flex'; renderStore();
    }

    STORES.forEach(function (s) {
      rp.point({ id: 'cloth_' + s.id, x: s.x, y: s.y, z: null, color: COLOR, label: s.brand + ' clothing (' + s.area + ')', use: function () { store(s.brand); } });
    });
    rp.addMenu('Clothes / wardrobe', function () { wardrobe(); }, 30);
    rp.addGps(function () { return STORES.map(function (s) { return { name: s.brand + ' · ' + s.area, x: s.x, y: s.y, z: null }; }); });

    // revert a try-on if the player walks away from the store
    setInterval(function () { if (trying && !nearStore()) { endTry(); toast('Try-on ended', 'warn', 1500); } }, 2000);

    (function term(n) {
      var TT = window.RRTerminal; if (!TT || !TT.cmd) { if (n < 60) setTimeout(function () { term(n + 1); }, 1000); return; }
      TT.cmd('clothes', 'clothes [list|wear <skin>|stores|status]', 'Clothing and wardrobe', function (a) {
        var c = (a[0] || 'status').toLowerCase(), cl = D();
        if (c === 'list') return cl.owned.map(function (k) { return k + ' · ' + nm(k); }).join('\n');
        if (c === 'stores') return STORES.map(function (s) { return s.brand + ' · ' + s.area + ' (gps ' + s.brand.toLowerCase() + ')'; }).join('\n');
        if (c === 'wear') { var k = (a[1] || '').toLowerCase(); if (cl.owned.indexOf(k) < 0) return 'You do not own "' + k + '". Try: clothes list'; wear(k); return 'Changing…'; }
        return 'Wearing ' + nm(cur()) + ' · owned ' + cl.owned.length + ' · spent ' + money(cl.spent || 0);
      });
    })(0);

    window.RRClothing = { version: '1.1', store: store, closeStore: closeStore, storeMenu: storeMenu, stores: STORES, catalogue: CAT, wardrobe: function () { wardrobe(true); }, wear: wear, owned: function () { return D().owned.slice(); } };
  }
  boot(0);
})();
