// Realism Roleplay UI core (RRUI): shared data, styles, overlay stack, keys, profiles and saves.
// Every Realism Roleplay screen (start screen, pause menu, phone, terminal, mod shop, recorder) builds on this.
(function () {
  'use strict';
  if (window.RRUI) return;
  var VEH = [[400,"landstal","car","Landstalker"],[401,"bravura","car","Bravura"],[402,"buffalo","car","Buffalo"],[403,"linerun","car","Linerunner"],[404,"peren","car","Perennial"],[405,"sentinel","car","Sentinel"],[406,"dumper","car","Dumper"],[407,"firetruk","car","Fire Truck"],[408,"trash","car","Trashmaster"],[409,"stretch","car","Stretch"],[410,"manana","car","Manana"],[411,"infernus","car","Infernus"],[412,"voodoo","car","Voodoo"],[413,"pony","car","Pony"],[414,"mule","car","Mule"],[415,"cheetah","car","Cheetah"],[416,"ambulan","car","Ambulance"],[417,"leviathn","heli","Leviathan"],[418,"moonbeam","car","Moonbeam"],[419,"esperant","car","Esperanto"],[420,"taxi","car","Taxi"],[421,"washing","car","Washington"],[422,"bobcat","car","Bobcat"],[423,"mrwhoop","car","Mr Whoopee"],[424,"bfinject","car","BF Injection"],[425,"hunter","heli","Hunter"],[426,"premier","car","Premier"],[427,"enforcer","car","Enforcer"],[428,"securica","car","Securicar"],[429,"banshee","car","Banshee"],[430,"predator","boat","Predator"],[431,"bus","car","Bus"],[432,"rhino","car","Rhino"],[433,"barracks","car","Barracks"],[434,"hotknife","car","Hotknife"],[435,"artict1","trailer","Article Trailer"],[436,"previon","car","Previon"],[437,"coach","car","Coach"],[438,"cabbie","car","Cabbie"],[439,"stallion","car","Stallion"],[440,"rumpo","car","Rumpo"],[441,"rcbandit","car","RC Bandit"],[442,"romero","car","Romero"],[443,"packer","car","Packer"],[444,"monster","car","Monster"],[445,"admiral","car","Admiral"],[446,"squalo","boat","Squalo"],[447,"seaspar","heli","Seasparrow"],[448,"pizzaboy","bike","Pizzaboy"],[449,"tram","train","Tram"],[450,"artict2","trailer","Article Trailer 2"],[451,"turismo","car","Turismo"],[452,"speeder","boat","Speeder"],[453,"reefer","boat","Reefer"],[454,"tropic","boat","Tropic"],[455,"flatbed","car","Flatbed"],[456,"yankee","car","Yankee"],[457,"caddy","car","Caddy"],[458,"solair","car","Solair"],[459,"topfun","car","Berkley RC Van"],[460,"skimmer","plane","Skimmer"],[461,"pcj600","bike","PCJ-600"],[462,"faggio","bike","Faggio"],[463,"freeway","bike","Freeway"],[464,"rcbaron","plane","RC Baron"],[465,"rcraider","heli","RC Raider"],[466,"glendale","car","Glendale"],[467,"oceanic","car","Oceanic"],[468,"sanchez","bike","Sanchez"],[469,"sparrow","heli","Sparrow"],[470,"patriot","car","Patriot"],[471,"quad","bike","Quad"],[472,"coastg","boat","Coastguard"],[473,"dinghy","boat","Dinghy"],[474,"hermes","car","Hermes"],[475,"sabre","car","Sabre"],[476,"rustler","plane","Rustler"],[477,"zr350","car","ZR-350"],[478,"walton","car","Walton"],[479,"regina","car","Regina"],[480,"comet","car","Comet"],[481,"bmx","bike","BMX"],[482,"burrito","car","Burrito"],[483,"camper","car","Camper"],[484,"marquis","boat","Marquis"],[485,"baggage","car","Baggage"],[486,"dozer","car","Dozer"],[487,"maverick","heli","Maverick"],[488,"vcnmav","heli","News Chopper"],[489,"rancher","car","Rancher"],[490,"fbiranch","car","FBI Rancher"],[491,"virgo","car","Virgo"],[492,"greenwoo","car","Greenwood"],[493,"jetmax","boat","Jetmax"],[494,"hotring","car","Hotring Racer"],[495,"sandking","car","Sandking"],[496,"blistac","car","Blista Compact"],[497,"polmav","heli","Police Maverick"],[498,"boxville","car","Boxville"],[499,"benson","car","Benson"],[500,"mesa","car","Mesa"],[501,"rcgoblin","heli","RC Goblin"],[502,"hotrina","car","Hotring Racer A"],[503,"hotrinb","car","Hotring Racer B"],[504,"bloodra","car","Bloodring Banger"],[505,"rnchlure","car","Rancher Lure"],[506,"supergt","car","Super GT"],[507,"elegant","car","Elegant"],[508,"journey","car","Journey"],[509,"bike","bike","Bike"],[510,"mtbike","bike","Mountain Bike"],[511,"beagle","plane","Beagle"],[512,"cropdust","plane","Cropduster"],[513,"stunt","plane","Stuntplane"],[514,"petro","car","Tanker"],[515,"rdtrain","car","Roadtrain"],[516,"nebula","car","Nebula"],[517,"majestic","car","Majestic"],[518,"buccanee","car","Buccaneer"],[519,"shamal","plane","Shamal"],[520,"hydra","plane","Hydra"],[521,"fcr900","bike","FCR-900"],[522,"nrg500","bike","NRG-500"],[523,"copbike","bike","HPV1000 (Police Bike)"],[524,"cement","car","Cement Truck"],[525,"towtruck","car","Tow Truck"],[526,"fortune","car","Fortune"],[527,"cadrona","car","Cadrona"],[528,"fbitruck","car","FBI Truck"],[529,"willard","car","Willard"],[530,"forklift","car","Forklift"],[531,"tractor","car","Tractor"],[532,"combine","car","Combine"],[533,"feltzer","car","Feltzer"],[534,"remingtn","car","Remington"],[535,"slamvan","car","Slamvan"],[536,"blade","car","Blade"],[537,"freight","train","Freight"],[538,"streak","train","Streak"],[539,"vortex","plane","Vortex"],[540,"vincent","car","Vincent"],[541,"bullet","car","Bullet"],[542,"clover","car","Clover"],[543,"sadler","car","Sadler"],[544,"firela","car","Fire Truck (Ladder)"],[545,"hustler","car","Hustler"],[546,"intruder","car","Intruder"],[547,"primo","car","Primo"],[548,"cargobob","heli","Cargobob"],[549,"tampa","car","Tampa"],[550,"sunrise","car","Sunrise"],[551,"merit","car","Merit"],[552,"utility","car","Utility Van"],[553,"nevada","plane","Nevada"],[554,"yosemite","car","Yosemite"],[555,"windsor","car","Windsor"],[556,"monstera","car","Monster A"],[557,"monsterb","car","Monster B"],[558,"uranus","car","Uranus"],[559,"jester","car","Jester"],[560,"sultan","car","Sultan"],[561,"stratum","car","Stratum"],[562,"elegy","car","Elegy"],[563,"raindanc","heli","Raindance"],[564,"rctiger","car","RC Tiger"],[565,"flash","car","Flash"],[566,"tahoma","car","Tahoma"],[567,"savanna","car","Savanna"],[568,"bandito","car","Bandito"],[569,"freiflat","train","Freight Flat"],[570,"streakc","train","Streak Carriage"],[571,"kart","car","Kart"],[572,"mower","car","Mower"],[573,"duneride","car","Dune"],[574,"sweeper","car","Sweeper"],[575,"broadway","car","Broadway"],[576,"tornado","car","Tornado"],[577,"at400","plane","AT-400"],[578,"dft30","car","DFT-30"],[579,"huntley","car","Huntley"],[580,"stafford","car","Stafford"],[581,"bf400","bike","BF-400"],[582,"newsvan","car","Newsvan"],[583,"tug","car","Tug"],[584,"petrotr","trailer","Tanker Trailer"],[585,"emperor","car","Emperor"],[586,"wayfarer","bike","Wayfarer"],[587,"euros","car","Euros"],[588,"hotdog","car","Hotdog"],[589,"club","car","Club"],[590,"freibox","train","Freight Box"],[591,"artict3","trailer","Article Trailer 3"],[592,"androm","plane","Andromada"],[593,"dodo","plane","Dodo"],[594,"rccam","car","RC Cam"],[595,"launch","boat","Launch"],[596,"copcarla","car","Police Car (LSPD)"],[597,"copcarsf","car","Police Car (SFPD)"],[598,"copcarvg","car","Police Car (LVPD)"],[599,"copcarru","car","Police Ranger"],[600,"picador","car","Picador"],[601,"swatvan","car","S.W.A.T. Van"],[602,"alpha","car","Alpha"],[603,"phoenix","car","Phoenix"],[604,"glenshit","car","Glendale (Damaged)"],[605,"sadlshit","car","Sadler (Damaged)"],[606,"bagboxa","trailer","Baggage Trailer A"],[607,"bagboxb","trailer","Baggage Trailer B"],[608,"tugstair","trailer","Stairs Trailer"],[609,"boxburg","car","Boxville (Burglary)"],[610,"farmtr1","trailer","Farm Trailer"],[611,"utiltr1","trailer","Utility Trailer"]]; // [id, dff, type, name]
  var LOCS = {"grove":["Grove Street (LS)",2495,-1688,13.5],"cj":["CJ's House (LS)",2495,-1688,13.5],"lspd":["Los Santos Police Dept",1543,-1675,13.6],"pershing":["Pershing Square (LS)",1479,-1640,14.1],"airportls":["LS International Airport",1682,-2286,13.5],"beach":["Santa Maria Beach (LS)",368,-1810,4.5],"vinewood":["Vinewood Sign (LS)",1418,-810,85],"ganton":["Ganton Gym (LS)",2229,-1722,13.6],"idlewood":["Idlewood Pizza (LS)",2105,-1806,13.6],"allsaints":["All Saints Hospital (LS)",1172,-1323,15.4],"dillimore":["Dillimore Police (Sheriff)",627,-571,16.3],"palomino":["Palomino Creek",2266,33,26.5],"montgomery":["Montgomery",1305,270,19.5],"angelpine":["Angel Pine",-2160,-2385,30.6],"chiliad":["Mount Chiliad",-2321,-1636,483.7],"sfdowntown":["San Fierro Downtown",-1990,150,27.5],"sfpd":["San Fierro Police Dept",-1605,716,13],"sfairport":["SF International Airport",-1422,-287,14.1],"doherty":["Doherty Garage (SF)",-2027,157,28.8],"bayside":["Bayside",-2465,2333,4.8],"elquebrados":["El Quebrados (Sheriff)",-1390,2630,55.9],"fortcarson":["Fort Carson (Sheriff)",-217,979,19.5],"area69":["Area 69 (outside)",213,1866,17.6],"lvstrip":["Las Venturas Strip",2030,1300,10.8],"lvpd":["Las Venturas Police Dept",2287,2432,10.8],"lvairport":["LV Airport",1477,1180,10.8],"fourdragons":["Four Dragons Casino (LV)",2027,1008,10.8],"caligulas":["Caligula's Casino (LV)",2196,1677,12.4],"motel":["Jefferson Motel (LS)",2229,-1159,25.8],"sh_red":["Red County Sheriff (Dillimore)",627,-571,16.3],"sh_flint":["Flint/Red County Sheriff post (Palomino Creek)",2266,33,26.5],"sh_whet":["Whetstone County Sheriff (Angel Pine)",-2160,-2385,30.6],"sh_tierra":["Tierra Robada Sheriff (El Quebrados)",-1390,2630,55.9],"sh_bayside":["Tierra Robada Sheriff post (Bayside)",-2465,2333,4.8],"sh_bone":["Bone County Sheriff (Fort Carson)",-217,979,19.5],"sh_lv":["Las Venturas PD / Sheriff",2287,2432,10.8],"sh_mont":["Red County Sheriff post (Montgomery)",1305,270,19.5],"fib_ls":["FIB Field Office (LS City Hall)",1481,-1771,18.8],"fib_sf":["FIB Office (San Fierro City Hall)",-2766,375,6.3],"fib_lv":["FIB Office (Las Venturas Strip)",2030,1300,10.8]}; // key: [name, x, y, z] (San Andreas map coordinates, z up)
  var PREFIX = 'rr.ui.';
  var api = function () { return window.__WG_API || null; };

  // ---------------------------------------------------------------- storage
  var store = {
    get: function (k, d) { try { var v = localStorage.getItem(PREFIX + k); return v == null ? d : JSON.parse(v); } catch (e) { return d; } },
    set: function (k, v) { try { localStorage.setItem(PREFIX + k, JSON.stringify(v)); } catch (e) { } return v; },
    del: function (k) { try { localStorage.removeItem(PREFIX + k); } catch (e) { } }
  };

  // ---------------------------------------------------------------- dom helpers
  function h(tag, attrs, kids) {
    var e = document.createElement(tag);
    if (attrs) for (var k in attrs) {
      var v = attrs[k];
      if (v == null || v === false) continue;
      if (k === 'class') e.className = v;
      else if (k === 'style' && typeof v === 'object') Object.assign(e.style, v);
      else if (k === 'html') e.innerHTML = v;
      else if (k === 'text') e.textContent = v;
      else if (k.slice(0, 2) === 'on' && typeof v === 'function') e.addEventListener(k.slice(2), v);
      else e.setAttribute(k, v === true ? '' : v);
    }
    if (kids != null) (Array.isArray(kids) ? kids : [kids]).forEach(function (c) { if (c == null || c === false) return; e.appendChild(typeof c === 'object' ? c : document.createTextNode(String(c))); });
    return e;
  }
  function css(id, text) { if (document.getElementById(id)) return; var s = document.createElement('style'); s.id = id; s.textContent = text; document.head.appendChild(s); }
  function money(n) { n = Math.floor(+n || 0); return (n < 0 ? '-$' : '$') + Math.abs(n).toString().replace(/\B(?=(\d{3})+(?!\d))/g, ','); }
  function clamp(v, a, b) { return Math.max(a, Math.min(b, v)); }

  var LOGO = '<svg viewBox="0 0 120 120" xmlns="http://www.w3.org/2000/svg"><defs><linearGradient id="rrg" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#ffd23f"/><stop offset="1" stop-color="#ff7a18"/></linearGradient></defs>' +
    '<path d="M60 4 108 30v60L60 116 12 90V30Z" fill="#0d0f14" stroke="url(#rrg)" stroke-width="5"/>' +
    '<path d="M30 84V36h20c10 0 16 6 16 14 0 7-4 11-10 13l12 21H56L46 65h-5v19Zm11-29h8c4 0 6-2 6-5s-2-5-6-5h-8Z" fill="#fff"/>' +
    '<path d="M62 84V36h20c10 0 16 6 16 14 0 7-4 11-10 13l12 21H88L78 65h-5v19Zm11-29h8c4 0 6-2 6-5s-2-5-6-5h-8Z" fill="url(#rrg)"/></svg>';

  css('rr-ui-core-css', [
    'html.rr-ui #game-menu{visibility:hidden!important;pointer-events:none!important}',
    'html.rr-ui.rr-classic #game-menu{visibility:visible!important;pointer-events:auto!important}',
    '.rr-ov{position:fixed;inset:0;z-index:9000;font:14px/1.35 "Segoe UI",Roboto,Arial,sans-serif;color:#fff;user-select:none;-webkit-user-select:none}',
    '.rr-ov *{box-sizing:border-box}',
    '.rr-btn{background:rgba(255,255,255,.08);color:#fff;border:1px solid rgba(255,255,255,.18);padding:8px 14px;border-radius:3px;cursor:pointer;font:inherit;text-align:left}',
    '.rr-btn:hover,.rr-btn:focus{background:#fff;color:#000;outline:none}',
    '.rr-btn.on{background:#2f9e5b;border-color:#2f9e5b;color:#fff}',
    '.rr-btn[disabled]{opacity:.4;pointer-events:none}',
    '.rr-in{background:rgba(0,0,0,.5);color:#fff;border:1px solid rgba(255,255,255,.25);padding:7px 10px;border-radius:3px;font:inherit}',
    '.rr-row{display:flex;gap:8px;align-items:center;flex-wrap:wrap}',
    '.rr-grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(170px,1fr));gap:6px}',
    '.rr-muted{opacity:.65}',
    '.rr-h{font-weight:700;letter-spacing:.06em;text-transform:uppercase;font-size:12px;opacity:.75;margin:14px 0 6px}',
    '#rr-toasts{position:fixed;left:18px;top:18px;z-index:9600;display:flex;flex-direction:column;gap:6px;pointer-events:none;font:14px "Segoe UI",Arial,sans-serif}',
    '.rr-toast{background:rgba(12,14,18,.92);color:#fff;border-left:4px solid #ffb02e;padding:9px 14px;min-width:220px;max-width:360px;box-shadow:0 4px 18px rgba(0,0,0,.5);animation:rrT .25s ease-out}',
    '.rr-toast.ok{border-color:#2f9e5b}.rr-toast.err{border-color:#e5484d}',
    '@keyframes rrT{from{transform:translateX(-30px);opacity:0}to{transform:none;opacity:1}}',
    '.rr-scroll{overflow:auto;scrollbar-width:thin;scrollbar-color:rgba(255,255,255,.3) transparent}',
    '.rr-logo svg{width:100%;height:100%}'
  ].join('\n'));
  // The Realism Roleplay screens take over from the upstream menu only once one of them is actually on screen.
  function takeOver() { document.documentElement.classList.add('rr-ui'); }

  function toast(msg, kind, ms) {
    var box = document.getElementById('rr-toasts');
    if (!box) { box = h('div', { id: 'rr-toasts' }); document.body.appendChild(box); }
    var t = h('div', { class: 'rr-toast ' + (kind || '') }, msg);
    box.appendChild(t);
    setTimeout(function () { t.style.transition = 'opacity .3s'; t.style.opacity = '0'; setTimeout(function () { t.remove(); }, 320); }, ms || 3200);
    while (box.children.length > 5) box.firstChild.remove();
  }

  // ---------------------------------------------------------------- overlay stack
  // Every Realism Roleplay screen registers here so Escape closes the top one and the game stops reading the mouse.
  var stack = [];
  function open(id, opts) {
    close(id, true);
    stack.push({ id: id, onClose: opts && opts.onClose, esc: opts && opts.esc });
    try { window.__WG_uiOpen && window.__WG_uiOpen(id); } catch (e) { }
  }
  function close(id, silent) {
    for (var i = stack.length - 1; i >= 0; i--) if (stack[i].id === id) {
      var it = stack.splice(i, 1)[0];
      try { window.__WG_uiClose && window.__WG_uiClose(id); } catch (e) { }
      if (!silent && it.onClose) try { it.onClose(); } catch (e) { console.warn('[RRUI]', e); }
      return true;
    }
    return false;
  }
  function isOpen(id) { return stack.some(function (s) { return s.id === id; }); }
  function top() { return stack.length ? stack[stack.length - 1].id : null; }

  // ---------------------------------------------------------------- keys
  var keys = [];
  function key(code, fn, opt) { keys.push({ code: code, fn: fn, opt: opt || {} }); }
  function typing(e) { var t = e.target; return t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.tagName === 'SELECT' || t.isContentEditable); }
  window.addEventListener('keydown', function (e) {
    if (e.code === 'Escape') {
      if (stack.length) {
        var t = stack[stack.length - 1];
        e.preventDefault(); e.stopImmediatePropagation();
        if (t.esc && t.esc() === true) return; // handled internally (e.g. back one page)
        close(t.id);
        return;
      }
      var a = api();
      if (a && a.isStarted() && !a.isPaused() && !(a.mapOpen && a.mapOpen()) && !typing(e) && window.RRPause) {
        e.preventDefault(); e.stopImmediatePropagation(); window.RRPause.open();
      }
      return;
    }
    if (typing(e) || e.repeat) return;
    for (var i = 0; i < keys.length; i++) {
      var k = keys[i];
      if (k.code !== e.code || !!k.opt.shift !== !!e.shiftKey) continue;
      if (k.opt.when && !k.opt.when()) continue;
      e.preventDefault(); e.stopImmediatePropagation();
      try { k.fn(e); } catch (err) { console.warn('[RRUI key]', err); }
      return;
    }
  }, true);

  // ---------------------------------------------------------------- data
  // v4f: spawn spots next to the Gant Bridge (Esplanade North, by Jizzy's) and a downtown LV office block.
  LOCS.gantbridge = ['Gant Bridge / Esplanade North (SF)', -2624, 1405, 7.1];
  // Spawn presets for character creation: each sits in a neighbourhood, next to a store or by office buildings.
  var SPAWNS = [
    ['grove', 'Grove Street, Los Santos', 'Ganton neighbourhood, CJ\'s street'],
    ['idlewood', 'Idlewood, Los Santos', 'Neighbourhood by the Well Stacked Pizza store'],
    ['pershing', 'Downtown Los Santos', 'Pershing Square, City Hall and office towers'],
    ['lvstrip', 'The Strip, Las Venturas', 'Casinos, shops and office blocks'],
    ['caligulas', 'Caligula\'s, Las Venturas', 'Old Strip, by the casino and shops'],
    ['gantbridge', 'Gant Bridge, San Fierro', 'Esplanade North, at the foot of the big red bridge'],
    ['sfdowntown', 'Downtown San Fierro', 'Office buildings near the station']
  ];
  // Player models (peds.ide names). 'cj' is the original player body; the rest load from the world archive.
  var SKINS = [
    ['cj', 'Carl Johnson (CJ)'], ['bmydj', 'DJ'], ['wmybmx', 'BMX Rider'], ['wfyri', 'Rich Woman'],
    ['bmyri', 'Casual Man (B)'], ['wmyri', 'Casual Man (W)'], ['omyri', 'Casual Man (O)'], ['hfyri', 'Casual Woman (H)'],
    ['bfyri', 'Casual Woman (B)'], ['wfyst', 'Street Woman'], ['wmyst', 'Street Guy (W)'], ['bmyst', 'Street Guy (B)'],
    ['wmost', 'Older Man'], ['bmori', 'Businessman'], ['fam1', 'Grove Street Families'], ['ballas1', 'Ballas'],
    ['vla1', 'Varrios Los Aztecas'], ['lapd1', 'LSPD Officer']
  ];
  function skinName(k) { var s = SKINS.find(function (x) { return x[0] === k; }); return s ? s[1] : k; }
  function spawnLoc(k) { return findLoc(k || 'grove') || findLoc('grove'); }
  function activeCharacter() { var c = profile && profile.chars; return c && c.list && (c.list[c.active] || c.list[0]) || null; }
  // Puts the player in a model. Resolves true/false; a failed model falls back to CJ with a toast.
  function applySkin(k) {
    var a = api(); k = k || 'cj';
    if (!a || !a.setSkin) return Promise.resolve(false);
    if (a.skin && a.skin() === k) return Promise.resolve(true);
    return Promise.resolve(a.setSkin(k)).then(function (ok) {
      if (!ok && k !== 'cj') { toast('Could not load the ' + skinName(k) + ' model, staying as CJ', 'err', 5000); return false; }
      if (ok && k !== 'cj') toast('Playing as ' + skinName(k), 'ok');
      return !!ok;
    }, function (e) { console.warn('RR: skin load failed', k, e); toast('Could not load the ' + skinName(k) + ' model, staying as CJ', 'err', 5000); try { a.setSkin('cj'); } catch (x) { } return false; });
  }
  var LOC = Object.keys(LOCS).map(function (k) { var l = LOCS[k]; return { key: k, name: l[0], x: l[1], y: l[2], z: l[3] }; });
  var TYPES = { car: 'Cars', bike: 'Bikes', heli: 'Helicopters', plane: 'Planes', boat: 'Boats', trailer: 'Trailers', train: 'Trains' };
  // v37: hard-coded custom .glb vehicles from custom/vehicle_config.json (rr-vehicle-config.js).
  // Rows look like ['custom:<id>', short, <category from config: car|bike|heli|...>, name, row]; price in CPRICE.
  function vcat(c) { c = String(c || '').toLowerCase(); return Object.prototype.hasOwnProperty.call(TYPES, c) ? c : 'car'; }
  var CPRICE = {};
  function isCustom(v) { return !!v && typeof v[0] === 'string' && v[0].indexOf('custom:') === 0; }
  function isBuyable(v) { if (!v) return false; if (!isCustom(v)) return true; var c = CPRICE[v[0]]; return !(c && c.buyable === false) && !(v[4] && v[4].buyable === false); }
  function setCustomVehicles(rows) {
    for (var i = VEH.length - 1; i >= 0; i--) if (isCustom(VEH[i])) VEH.splice(i, 1);
    CPRICE = {};
    (rows || []).forEach(function (r) { var id = 'custom:' + String(r.id).toLowerCase(); VEH.push([id, String(r.short || r.id).toLowerCase().replace(/\s+/g, ''), vcat(r.category), r.name || r.id, r]); CPRICE[id] = { price: +r.price || 0, buyable: r.buyable !== false }; });
    emit('customvehicles', rows || []);
  }
  var SPECIAL = { 411: 1.9e6, 451: 1.6e6, 541: 1.4e6, 415: 1.1e6, 429: 9e5, 494: 1.2e6, 502: 1.2e6, 503: 1.2e6, 506: 8e5, 560: 4.5e5, 562: 3.8e5, 559: 3.6e5, 558: 2.8e5, 565: 2.4e5, 477: 3.2e5, 480: 2.6e5, 402: 2.2e5, 603: 2.4e5, 587: 1.9e5, 409: 4e5, 522: 2.6e5, 521: 1.4e5, 468: 9e4, 461: 1.2e5, 463: 1.1e5, 581: 1e5, 586: 8e4, 509: 500, 481: 600, 510: 900, 462: 6000, 448: 5000, 520: 4.5e6, 425: 5e6, 432: 6e6, 447: 2.2e6, 487: 1.4e6, 469: 8e5, 519: 3e6, 577: 8e6, 592: 7e6, 593: 6e5, 513: 9e5, 511: 1.1e6, 553: 2.6e6, 476: 1.5e6, 460: 9e5, 446: 7e5, 452: 6.5e5, 493: 8e5, 484: 1.3e6, 454: 2e6, 473: 1.5e4, 472: 9e4, 595: 2e5 };
  function price(v) {
    if (isCustom(v)) return (CPRICE[v[0]] && CPRICE[v[0]].price) || 50000;
    if (SPECIAL[v[0]]) return SPECIAL[v[0]];
    var base = { car: 28000, bike: 18000, heli: 1200000, plane: 1500000, boat: 160000, trailer: 9000, train: 2500000 }[v[2]] || 25000;
    var seed = (v[0] * 2654435761) >>> 0; return Math.round(base * (0.6 + (seed % 1000) / 700) / 100) * 100;
  }
  function findVehicle(q) {
    if (q == null || q === '') return null;
    if (typeof q === 'string' && /^custom:/i.test(q)) { var lq = q.toLowerCase(); return VEH.find(function (v) { return v[0] === lq; }) || null; }
    var n = +q; if (isFinite(n)) return VEH.find(function (v) { return v[0] === n; }) || null;
    q = String(q).toLowerCase().replace(/\s+/g, '');
    return VEH.find(function (v) { return v[1] === q || v[3].toLowerCase().replace(/\s+/g, '') === q; }) ||
      VEH.find(function (v) { return v[3].toLowerCase().replace(/\s+/g, '').indexOf(q) === 0 || v[1].indexOf(q) === 0; }) ||
      VEH.find(function (v) { return v[3].toLowerCase().indexOf(q) >= 0 || v[1].indexOf(q) >= 0; }) || null;
  }
  function findLoc(q) {
    q = String(q || '').toLowerCase();
    return LOC.find(function (l) { return l.key === q; }) || LOC.find(function (l) { return l.name.toLowerCase().indexOf(q) >= 0; }) || null;
  }
  // San Andreas map (x, y, z up) <-> game simulation (x, y up, z = -y).
  function toSim(x, y, z) { return { x: x, y: z, z: -y }; }
  function fromSim(p) { return { x: p.x, y: -p.z, z: p.y }; }
  function playerMap() { var a = api(); if (!a || !a.position) return null; return fromSim(a.position()); }
  function nearest() { var p = playerMap(); if (!p) return null; var b = null, bd = 1e12; LOC.forEach(function (l) { var d = (l.x - p.x) * (l.x - p.x) + (l.y - p.y) * (l.y - p.y); if (d < bd) { bd = d; b = l; } }); return b ? { loc: b, dist: Math.sqrt(bd) } : null; }
  function distTo(x, y) { var p = playerMap(); if (!p) return Infinity; return Math.hypot(p.x - x, p.y - y); }
  function teleport(x, y, z) {
    var a = api(); if (!a || !a.isStarted()) { toast('Start the game first', 'err'); return false; }
    var s = toSim(x, y, z == null ? 0 : z);
    var ok = a.teleport(s.x, z == null ? null : s.y + 1, s.z);
    return ok;
  }
  function tpLoc(l) { if (!l) return false; var ok = teleport(l.x, l.y, l.z); if (ok) toast('Teleported to ' + l.name, 'ok'); return ok; }


  var WEATHER = { clear: 0, sunny: 1, smog: 3, cloudy: 4, overcast: 7, rain: 8, fog: 9, desert: 10, hot: 11, storm: 16, sandstorm: 19 };
  var WEAPONS = { brassknuckles: 1, golfclub: 2, nightstick: 3, knife: 4, bat: 5, shovel: 6, poolcue: 7, katana: 8, chainsaw: 9, grenade: 16, teargas: 17, molotov: 18,
    pistol: 22, silenced: 23, deagle: 24, shotgun: 25, sawnoff: 26, spas: 27, uzi: 28, mp5: 29, ak47: 30, m4: 31, tec9: 32, rifle: 33, sniper: 34, rpg: 35, heatseeker: 36,
    flamethrower: 37, minigun: 38, satchel: 39, spraycan: 41, extinguisher: 42, camera: 43, parachute: 46 };

  // ---------------------------------------------------------------- money and profile
  var DEFAULT_PROFILE = function () { return { bank: 5000, garage: [], homes: [], home: null, stats: { jobs: 0, earned: 0 }, log: [], chars: null, phone: { theme: '#2f9e5b', wall: 0, h24: true, clicks: true } }; };
  var profile = store.get('profile', null) || DEFAULT_PROFILE();
  var mode = store.get('mode', 'freeroam');
  function saveProfile() { store.set('profile', profile); store.set('mode', mode); }
  function cash(v) { var a = api(); if (!a) return 0; if (v !== undefined) a.money = v; return a.money; }
  function addCash(n, why) { var a = api(); if (!a) return 0; var m = a.addMoney(n); if (why) logTx(why, n, 'cash'); return m; }
  function logTx(what, amt, acct) { profile.log.unshift({ t: Date.now(), what: what, amt: Math.round(amt), acct: acct || 'cash' }); profile.log.length = Math.min(profile.log.length, 60); saveProfile(); }
  // Pays from cash first, then the bank. Returns false (and charges nothing) when both together are short.
  function pay(amount, what) {
    amount = Math.round(amount); var c = cash();
    if (c + profile.bank < amount) { toast('Not enough money (' + money(amount) + ' needed)', 'err'); return false; }
    var fromCash = Math.min(c, amount); cash(c - fromCash); profile.bank -= (amount - fromCash);
    logTx(what || 'Purchase', -amount, fromCash === amount ? 'cash' : 'bank'); return true;
  }

  // ---------------------------------------------------------------- saves
  var SLOTS = 8;
  function saves() { var s = store.get('saves', []); while (s.length < SLOTS) s.push(null); return s.slice(0, SLOTS); }
  function writeSave(i, name) {
    var a = api(); if (!a || !a.isStarted()) { toast('Nothing to save yet', 'err'); return false; }
    var s = saves(); var near = nearest();
    s[i] = { name: name || (near ? near.loc.name : 'San Andreas'), mode: mode, ts: Date.now(), state: a.state(), profile: JSON.parse(JSON.stringify(profile)) };
    store.set('saves', s); toast('Game saved to slot ' + (i + 1), 'ok'); return true;
  }
  function deleteSave(i) { var s = saves(); s[i] = null; store.set('saves', s); }

  // Starts the game (when the world is ready) in one of three modes. Load restores a slot after the world appears.
  var pendingStart = null;
  function startGame(kind, slot, newChar) {
    var a = api(); if (!a || !a.ready()) { toast('The world is still loading', 'err'); return false; }
    var st = null;
    if (kind === 'new') { var keepChars = profile && profile.chars; mode = 'story'; profile = DEFAULT_PROFILE(); profile.bank = 0; if (keepChars) profile.chars = keepChars; }
    else if (kind === 'load') { var s = saves()[slot]; if (!s) return false; mode = s.mode || 'story'; profile = Object.assign(DEFAULT_PROFILE(), s.profile || {}); st = s.state; }
    else { mode = 'freeroam'; profile = store.get('profile.freeroam', null) || Object.assign(DEFAULT_PROFILE(), { bank: 25000 }); st = store.get('freeroam.state', null); }
    if (newChar) {
      if (!profile.chars || !profile.chars.list || !profile.chars.list.length) profile.chars = { active: 0, list: [] };
      var cl = profile.chars.list, at = cl.findIndex(function (c) { return c.name === newChar.name; });
      if (at >= 0) cl[at] = Object.assign(cl[at], newChar); else { if (cl.length >= 6) cl.pop(); cl.push(newChar); at = cl.length - 1; }
      profile.chars.active = at;
    }
    saveProfile();
    a.play();
    pendingStart = { kind: kind, st: st };
    var tries = 0;
    (function after() {
      if (!a.isStarted() && tries++ < 50) return setTimeout(after, 100);
      setTimeout(function () {
        var ch = activeCharacter();
        if (kind === 'new') { a.resetForNewGame(); a.money = 500; a.time && a.time(8 * 60); var sp = spawnLoc(ch && ch.spawn); teleport(sp.x, sp.y, sp.z); toast('New game started at ' + sp.name + '. Welcome to San Andreas.', 'ok', 5000); }
        else if (st) { a.applyState(st); toast(kind === 'load' ? 'Save loaded' : 'Welcome back to Free Roam', 'ok'); }
        else { a.money = Math.max(a.money, 5000); var fs = spawnLoc(ch && ch.spawn); teleport(fs.x, fs.y, fs.z); toast('Joined Free Roam at ' + fs.name, 'ok'); }
        if (newChar && kind !== 'new' && st) { var ns = spawnLoc(newChar.spawn); teleport(ns.x, ns.y, ns.z); }
        if (ch && ch.skin && ch.skin !== 'cj') applySkin(ch.skin);
        pendingStart = null; emit('start', kind);
      }, 700);
    })();
    return true;
  }
  // Free Roam keeps its own progress: saved every 30 seconds and when the tab closes.
  function autosave() {
    var a = api(); if (!a || !a.isStarted() || pendingStart) return;
    if (mode === 'freeroam') { store.set('freeroam.state', a.state()); store.set('profile.freeroam', profile); }
    saveProfile();
  }
  setInterval(autosave, 30000);
  window.addEventListener('beforeunload', autosave);

  // ---------------------------------------------------------------- events
  var ev = {};
  function on(n, f) { (ev[n] = ev[n] || []).push(f); }
  function emit(n, d) { (ev[n] || []).forEach(function (f) { try { f(d); } catch (e) { console.warn(e); } }); }

  // ---------------------------------------------------------------- vehicle spawner (shared by the pause menu, phone and terminal)
  var spawnBusy = false, spawnList = null, spawnListAsked = false;
  function spawnableIds() {
    if (spawnList || spawnListAsked) return Promise.resolve(spawnList);
    var a = api(); if (!a || !a.spawnable) return Promise.resolve(null);
    spawnListAsked = true;
    return Promise.resolve(a.spawnable()).then(function (ids) {
      if (Array.isArray(ids) && ids.length) { spawnList = {}; ids.forEach(function (i) { spawnList[i] = 1; }); emit('spawnable', spawnList); }
      else spawnListAsked = false;
      return spawnList;
    }, function () { spawnListAsked = false; return null; });
  }
  function canSpawn(v) { return isCustom(v) || !spawnList || !!spawnList[v[0]]; }
  function spawnDrive() { return store.get('spawnDrive', true) !== false; }
  function spawn(v, opts) {
    v = Array.isArray(v) ? v : findVehicle(v);
    if (!v) { toast('Unknown vehicle', 'err'); return Promise.resolve(null); }
    var a = api(); if (!a || !a.isStarted()) { toast('Start the game first', 'err'); return Promise.resolve(null); }
    if (!canSpawn(v)) { toast(v[3] + " can't be spawned in this build", 'err'); return Promise.resolve(null); }
    if (spawnBusy) { toast('Still delivering the last vehicle…'); return Promise.resolve(null); }
    var drive = opts && 'drive' in opts ? !!opts.drive : spawnDrive();
    if (isCustom(v)) {
      if (!window.RRVehicles) { toast('Custom vehicle loader is not ready', 'err'); return Promise.resolve(null); }
      spawnBusy = true; emit('spawnbusy', true); toast('Spawning ' + v[3] + '…');
      return window.RRVehicles.spawn(v[0], { drive: drive }).then(function (car) { spawnBusy = false; emit('spawnbusy', false); return car; },
        function (err) { spawnBusy = false; emit('spawnbusy', false); toast(String(err && err.message || err), 'err'); return null; });
    }
    var r;
    try { r = a.spawnVehicle(v[0], { drive: drive }); } catch (e) { console.warn(e); r = null; }
    if (!r) { toast('Vehicles are not ready yet: wait a few seconds', 'err'); return Promise.resolve(null); }
    spawnBusy = true; emit('spawnbusy', true);
    toast('Spawning ' + v[3] + '…');
    var done = function (car) { spawnBusy = false; emit('spawnbusy', false); return car; };
    var timeout = new Promise(function (res) { setTimeout(function () { res('__timeout'); }, 20000); });
    return Promise.race([Promise.resolve(r), timeout]).then(function (car) {
      if (car === '__timeout') { toast(v[3] + ' is taking long to load…', 'err'); return done(null); }
      if (car && typeof car === 'object') { toast(v[3] + (drive ? ' ready: you are in' : ' delivered next to you'), 'ok'); emit('spawned', { v: v, car: car }); }
      else { var why = a.lastSpawnError && a.lastSpawnError(); toast(v[3] + ' could not spawn' + (why ? ': ' + why : ' here'), 'err'); }
      return done(car && typeof car === 'object' ? car : null);
    }, function (e) { var why = (a.lastSpawnError && a.lastSpawnError()) || (e && e.message) || ''; toast('Spawn failed: ' + v[3] + (why ? ' (' + why + ')' : ''), 'err'); console.warn(e); return done(null); });
  }
  function despawnLast() {
    var a = api(); if (!a || !a.despawnLast) return false;
    var ok = a.despawnLast(); toast(ok ? 'Removed the last spawned vehicle' : 'Nothing to remove (or you are sitting in it)', ok ? 'ok' : 'err'); return ok;
  }
  function buildSpawner(onPick) {
    var type = 'car', q = '';
    var list = h('div', { class: 'rr-grid rr-scroll rr-spawn-list', style: { maxHeight: '52vh', marginTop: '8px' } });
    var tabs = h('div', { class: 'rr-row rr-tabs-row' });
    var search = h('input', { class: 'rr-in', placeholder: 'Search ' + VEH.length + ' vehicles…', style: { flex: '1', minWidth: '160px' } });
    search.addEventListener('input', function () { q = search.value.toLowerCase(); draw(); });
    search.addEventListener('keydown', function (e) { if (e.code !== 'Escape') e.stopPropagation(); });
    var driveBtn = h('button', { class: 'rr-btn', onclick: function () { store.set('spawnDrive', !spawnDrive()); paintDrive(); } });
    function paintDrive() { driveBtn.textContent = spawnDrive() ? 'Get in: ON' : 'Get in: OFF'; driveBtn.classList.toggle('on', spawnDrive()); }
    var remBtn = h('button', { class: 'rr-btn', onclick: despawnLast }, 'Remove last');
    function pick(v) { if (!canSpawn(v)) { toast(v[3] + " can't be spawned in this build", 'err'); return; } (onPick || spawn)(v); }
    function draw() {
      list.innerHTML = '';
      var n = 0;
      VEH.filter(function (v) { return (q ? true : v[2] === type) && (!q || v[3].toLowerCase().indexOf(q) >= 0 || v[1].indexOf(q) >= 0 || String(v[0]) === q); })
        .forEach(function (v) {
          var ok = canSpawn(v); if (ok) n++;
          var b = h('button', { class: 'rr-btn' + (ok ? '' : ' rr-off'), title: ok ? 'Spawn ' + v[3] : 'Not spawnable in this build', onclick: function () { pick(v); } }, [h('b', null, v[3]), h('div', { class: 'rr-muted', style: { fontSize: '11px' } }, '#' + v[0] + ' · ' + v[1] + ' · ' + v[2] + (ok ? '' : ' · n/a'))]);
          if (!ok) b.style.opacity = '.45';
          list.appendChild(b);
        });
      if (!list.children.length) list.appendChild(h('div', { class: 'rr-muted' }, 'No match.'));
      Array.prototype.forEach.call(tabs.children, function (b) { b.classList.toggle('on', !q && b.dataset.t === type); });
      if (spawnList) search.placeholder = 'Search ' + VEH.filter(canSpawn).length + ' spawnable vehicles…';
    }
    Object.keys(TYPES).forEach(function (t) { var b = h('button', { class: 'rr-btn', 'data-t': t, onclick: function () { type = t; q = ''; search.value = ''; draw(); } }, TYPES[t]); tabs.appendChild(b); });
    paintDrive(); draw();
    on('customvehicles', function () { if (list.isConnected !== false) draw(); });
    spawnableIds().then(function (m) { if (m) draw(); });
    return h('div', { class: 'rr-spawner' }, [h('div', { class: 'rr-row' }, [search, driveBtn, remBtn]), h('div', { style: { height: '8px' } }), tabs, list]);
  }

  window.RRUI = {
    version: '1.0.0', api: api, takeOver: takeOver, WEATHER: WEATHER, WEAPONS: WEAPONS, store: store, h: h, css: css, money: money, clamp: clamp, toast: toast, LOGO: LOGO,
    open: open, close: close, isOpen: isOpen, top: top, key: key, typing: typing,
    VEH: VEH, LOC: LOC, TYPES: TYPES, price: price, findVehicle: findVehicle, findLoc: findLoc,
    SPAWNS: SPAWNS, SKINS: SKINS, skinName: skinName, spawnLoc: spawnLoc, applySkin: applySkin, activeCharacter: activeCharacter,
    toSim: toSim, fromSim: fromSim, playerMap: playerMap, nearest: nearest, distTo: distTo, teleport: teleport, tpLoc: tpLoc,
    get profile() { return profile; }, saveProfile: saveProfile, get mode() { return mode; },
    cash: cash, addCash: addCash, pay: pay, logTx: logTx,
    saves: saves, writeSave: writeSave, deleteSave: deleteSave, startGame: startGame, autosave: autosave,
    spawn: spawn, buildSpawner: buildSpawner, despawnLast: despawnLast, canSpawn: canSpawn, spawnableIds: spawnableIds, setCustomVehicles: setCustomVehicles, isCustom: isCustom, isBuyable: isBuyable, get spawnBusy() { return spawnBusy; }, on: on, emit: emit,
    started: function () { var a = api(); return !!(a && a.isStarted()); }
  };
})();
