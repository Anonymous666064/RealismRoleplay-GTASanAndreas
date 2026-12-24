#!/bin/bash
# ==========================================
# Realism Roleplay: Ultimate GUI Installer v6.3 (gangs: create your own gang with 8 ranks and permissions, gang menu with members, finances, storage, vehicles, alliances, rivalries, activity and settings; 26 NPC factions; 67 territories from the real San Andreas zones, coloured on the map and radar, territory alerts, claiming and income; offline, with an online-ready database layout. Includes everything from v6.2)
# ==========================================
# Put ultimate-systems.js in the SAME folder as this script, then run:
#   bash install-rr-ultimate-v6.3.sh

export GTK_A11Y=none
HERE="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
cd "$HERE" || exit 1

# Change these if your repos are different
BASE_REPO="https://github.com/Anonymous666064/RealismRoleplay-GTASanAndreas.git"
RR_REPO="https://github.com/Anonymous666064/RealismRoleplay-sa.git"

LOG="$HERE/rr-install.log"
STATUS="$HERE/.rr-install-status"
PATCH_SRC="$HERE/ultimate-systems.js"

# 1. Checks
if ! command -v zenity &> /dev/null; then
    echo "Zenity not found. Please run: sudo apt install zenity -y"; exit 1
fi
for t in git npm zip python3; do
    if ! command -v $t &> /dev/null; then
        zenity --error --title="Missing tool" --text="'$t' is not installed.\n\nRun: sudo apt install $t -y"; exit 1
    fi
done
if [ ! -f "$PATCH_SRC" ]; then
    zenity --error --title="Missing file" --text="ultimate-systems.js was not found.\n\nPut it in the same folder as this installer:\n$HERE"; exit 1
fi

# 2. Welcome
zenity --question \
    --title="Realism Roleplay Ultimate Installer" \
    --text="Welcome!\n\nThis installer will:\n- Clone the base game &amp; RR engine\n- Add the GTA V Pause Menu, Character Wheel, Phone &amp; Terminal\n- Add the smooth engine (dynamic resolution &amp; shadow throttling)\n- v5: FiveM HUD, dashboard, fuel, roleplay, jobs, RR radio, ped/vehicle menu, GLB cars\n- Build and zip the final game.\n\nClick 'Start Download' to begin." \
    --ok-label="Start Download" --cancel-label="Cancel" --width=420 --height=300
[ $? -ne 0 ] && exit 0

# 3. Old versions
if [ -d RR_Ultimate_Base ] || [ -d RR_Ultimate_Final ] || [ -f RealismRoleplay_Ultimate.zip ]; then
    zenity --question --title="Old Version Detected" \
        --text="An old version of the game was found.\n\nDelete the old files and install the new version?" \
        --ok-label="Delete &amp; Continue" --cancel-label="Cancel" --width=400
    [ $? -ne 0 ] && exit 0
    rm -rf RR_Ultimate_Base RR_Ultimate_Final RealismRoleplay_Ultimate.zip
fi

rm -f "$STATUS"
: > "$LOG"

# Build inside the Linux home folder. The ChromeOS shared folder
# (/mnt/shared/...) blocks the symlinks and permissions npm needs.
WORK="$HOME/rr-build"
mkdir -p "$WORK"
rm -rf "$WORK/RR_Ultimate_Base" "$WORK/RR_Ultimate_Final" "$WORK/RR_engine_tmp" "$WORK/RealismRoleplay_Ultimate.zip" "$WORK"/.clone_*
sync

# Fix an npm cache left owned by root (from an earlier "sudo npm")
if [ -d "$HOME/.npm" ] && [ -n "$(find "$HOME/.npm" ! -user "$(id -u)" -print -quit 2>/dev/null)" ]; then
    zenity --question --title="npm cache needs fixing" --width=420 \
        --text="Your npm cache has files owned by root, which makes npm install fail.\n\nFix it now? (You'll type your password in the terminal.)" || exit 0
    sudo chown -R "$(id -u):$(id -g)" "$HOME/.npm" || { zenity --error --text="Could not fix the npm cache."; exit 1; }
fi

fail() { echo "# ERROR: $1"; echo "$1" > "$STATUS"; exit 1; }

# Clone with retries into a temp folder, then move into place.
# A clone can break if the folder is deleted or the disk fills mid-download.
clone_repo() {
    url="$1"; dest="$2"; n=1
    while [ $n -le 3 ]; do
        tmp="$WORK/.clone_${dest}_$$_$n"
        rm -rf "$tmp" "$WORK/$dest"
        echo "clone $url (try $n)" >> "$LOG"
        if git clone --depth 1 --single-branch "$url" "$tmp" >> "$LOG" 2>&1; then
            mv "$tmp" "$WORK/$dest" && return 0
        fi
        rm -rf "$tmp"; n=$((n+1)); sleep 3
    done
    return 1
}

# Need room for the clone, npm packages and the build
FREE_MB=$(df -Pm "$WORK" | awk 'NR==2{print $4}')
if [ -n "$FREE_MB" ] && [ "$FREE_MB" -lt 4000 ]; then
    zenity --warning --width=420 --title="Low space" --text="Linux files has only ${FREE_MB} MB free. The install needs about 4 GB (the vehicle pack adds about 1 GB counting the download cache, game build and zip).\n\nIt will try anyway, but it may fail. You can give Linux more space in ChromeOS Settings > Developers > Linux > Disk size."
fi

# 4. Work (all output goes to rr-install.log)
(
    cd "$WORK" || fail "Could not open $WORK."
    echo "5";  echo "# Cloning base game..."
    clone_repo "$BASE_REPO" RR_Ultimate_Base || fail "Could not clone the base game after 3 tries. Free space in Linux files: $(df -h "$WORK" | awk 'NR==2{print $4}'). Close any Files window showing rr-build and try again."

    echo "20"; echo "# Cloning RR engine..."
    clone_repo "$RR_REPO" RR_engine_tmp || fail "Could not clone the RR engine after 3 tries."

    echo "35"; echo "# Copying RR engine scripts..."
    cd RR_Ultimate_Base || fail "Base folder missing."
    mkdir -p public/patches public/realism
    if [ -d ../RR_engine_tmp/public/realism ]; then
        cp -r ../RR_engine_tmp/public/realism/. public/realism/ >> "$LOG" 2>&1
    elif [ -d ../RR_engine_tmp/realism ]; then
        cp -r ../RR_engine_tmp/realism/. public/realism/ >> "$LOG" 2>&1
    fi
    rm -rf ../RR_engine_tmp

    echo "45"; echo "# Adding Ultimate systems..."
    cp "$PATCH_SRC" public/patches/ultimate-systems.js || fail "Could not copy ultimate-systems.js."

    # Inject once, with a relative path, as the last thing in <head>
    if ! grep -q "patches/ultimate-systems.js" index.html; then
        sed -i 's|</head>|<script defer src="./patches/ultimate-systems.js"></script></head>|' index.html
    fi
    grep -q "patches/ultimate-systems.js" index.html || fail "Could not add the script to index.html."

    echo "50"; echo "# Preparing the world..."
    rm -rf docs .claude .github tests test >> "$LOG" 2>&1
    # v5.3: MAIN.SCM is what opens garage doors and runs Pay'n'Spray, mod shops and stores.
    # v5.2 switched it off, which broke all of them. Undo that if an older install left it in.
    sed -i 's/if(false&&worldZones&&data.script&&!mission&&/if(worldZones\&\&data.script\&\&!mission\&\&/' src/main.ts
    if grep -q 'if(false&&worldZones&&data.script' src/main.ts; then
        echo "WARNING: story script still disabled, garages will not work" >> "$LOG"
    else
        echo "v5.3: world script enabled (garages, sprays, shops)" >> "$LOG"
    fi
    # The script needs its cutscene files, so they are kept now.
    if [ -f public/play/cuts/manifest.json ] && [ "$(tr -d '[:space:]' < public/play/cuts/manifest.json)" = "{}" ]; then
        rm -f public/play/cuts/manifest.json
        echo "v5.3: removed the empty cutscene list left by v5.2" >> "$LOG"
    fi
    # v5.5: free roam. MAIN.SCM runs (garages, Pay'n'Spray, shops, doors), the intro and story missions are skipped.
    echo "51"; echo "# v5.5: free roam, keeping garages and shops..."
    python3 - >> "$LOG" 2>&1 <<'FREEEOF'
p = 'src/main.ts'; s = open(p).read()
def patch(label, a, b, warn):
    global s
    if b in s: print('v5.5: ' + label + ' already done'); return
    if s.count(a) == 1 or (label.startswith('pedestrians') and s.count(a) > 0): s = s.replace(a, b); print('v5.5: ' + label); return
    print('WARNING: v5.5 ' + warn)
STORY = r"/^(INTRO\d?|SWEET\d+B?|CRASH\d|RYDER\d|SMOKE\d|STRAP\d|CESAR\d|LAFIN\d|FINALE[A-C]|GROVE\d|DRUGS\d|MUSIC\d|CASINO\d+|HEIST\d|TRUTH\d|GARAGE\d|ZERO\d|STEAL\d|SYN\d|SCRASH\d|DESERT\d+|MAF\d+|BCRASH\d|BCESAR\d|CAT\d|FARLIE\d|MANSON\d|MANSION\d|RIOT\d|TORENO\d|WUZI\d|DOC\d|GUN\d|VCRASH\d|COUNT\d|LACONF|FINALE)$/i"
patch('free roam flag added',
  "let storyStartupMessage: string | undefined;",
  "let storyStartupMessage: string | undefined;\n  const rrFreeRoam=true; // RR v5.5: no story, MAIN.SCM still runs garages, shops and doors\n  const rrStoryThread=(name:string|undefined)=>!!name&&"+STORY+".test(name);",
  'could not add the free roam flag')
patch('opening watched in free roam',
  "const watchOpening=!startupStatsBound||openingHoldAt!==undefined||checkpoint&&!introSkipped;",
  "const watchOpening=!startupStatsBound||openingHoldAt!==undefined||checkpoint&&!introSkipped||rrFreeRoam&&!introSkipped;",
  'could not watch the opening, the intro may play')
patch('intro skipped on a new game',
  "if(!introSkipped&&checkpoint&&openingActive){",
  "if(!introSkipped&&(checkpoint||rrFreeRoam)&&openingActive){",
  'could not skip the intro')
patch('save restore guarded',
  "if(checkpoint.location.campaign){",
  "if(checkpoint?.location.campaign){",
  'could not guard the campaign restore')
patch('intro restore guarded',
  "}else if(checkpoint.location.intro){",
  "}else if(checkpoint?.location.intro){",
  'could not guard the intro restore')
patch('fade in after the intro is skipped',
  "if(runtime.game.onAMissionFlag)new DataView(runtime.scriptSpace.buffer,runtime.scriptSpace.byteOffset,runtime.scriptSpace.byteLength).setUint32(runtime.game.onAMissionFlag,0,true);",
  "if(runtime.game.onAMissionFlag)new DataView(runtime.scriptSpace.buffer,runtime.scriptSpace.byteOffset,runtime.scriptSpace.byteLength).setUint32(runtime.game.onAMissionFlag,0,true);\n        if(rrFreeRoam&&!checkpoint){cameraFade.fade(1000,1,gameTimeMs);try{(mission as any).playerControl=true;}catch{}if(playerTasks.active)playerTasks.resumeControl(playerTaskBody());hud.message('Free roam. Explore San Andreas.',6000);}",
  'could not fade in after skipping the intro')
patch('story missions blocked',
  "mission.step(gameTimeExact,scriptStepMs);",
  "mission.step(gameTimeExact,scriptStepMs);\n      if(rrFreeRoam&&introSkipped){const rt=mission.runtime;let killed=false;for(const slot of [...rt.active]){const nm=slot.thread.name;if(slot.thread.base>0&&rrStoryThread(nm)){rt.terminateAllWithName(nm);killed=true;}}\n       if(killed){rt.game.alreadyRunningAMissionScript=false;if(rt.game.onAMissionFlag)new DataView(rt.scriptSpace.buffer,rt.scriptSpace.byteOffset,rt.scriptSpace.byteLength).setUint32(rt.game.onAMissionFlag,0,true);cameraFade.fade(500,1,gameTimeMs);try{(mission as any).playerControl=true;}catch{}if(playerTasks.active)playerTasks.resumeControl(playerTaskBody());}}",
  'could not block story missions')
patch('story cutscenes off',
  "loadCutscene:name=>{",
  "loadCutscene:name=>{if(rrFreeRoam)return false;/*RR v5.5 no story cutscenes*/",
  'could not find the cutscene loader')
patch('game bridge for the smooth engine',
  "const render = new GameRenderer(canvas, sim);",
  "const render = new GameRenderer(canvas, sim);\n  (window as any).__WG_API={get renderer(){return render.renderer;},get camera(){return render.camera;},get scene(){return render.scene;},isStarted:()=>true,population:{cars:1,peds:1},setDrawScale:(k:number)=>{if(typeof DRAW_DISTANCE_DEFAULT==='number')setDrawDistance((DRAW_DISTANCE_DEFAULT*Math.max(.4,Math.min(1,k))) as never);}}; // RR v5.5",
  'could not add the game bridge, auto performance will stay off')
patch('traffic follows performance',
  "fleet.carDensity=()=>(",
  "fleet.carDensity=()=>((window as any).__WG_API?.population?.cars??1)*(",
  'could not link traffic to performance')
patch('pedestrians follow performance',
  "(mission?.runtime.game.pedDensityMultiplier??1)*touchPopulation())",
  "(mission?.runtime.game.pedDensityMultiplier??1)*touchPopulation()*((window as any).__WG_API?.population?.peds??1))",
  'could not link pedestrians to performance')
patch('wanted system link for law enforcement jobs',
  "const law=new WantedSystem(),wantedHud=new WantedHud(hud.element);",
  "const law=new WantedSystem(),wantedHud=new WantedHud(hud.element);(window as any).__RR_LAW=law;/*RR v5.6 law link*/",
  'could not link the wanted system, police jobs will still get wanted levels')
patch('v5.7 engine bridge (traffic, pedestrians, fleet)',
  "/*RR v5.6 law link*/",
  "/*RR v5.6 law link*/(window as any).__RR2={get traffic(){try{return traffic}catch{return undefined}},get peds(){try{return pedestrians}catch{return undefined}},get fleet(){try{return fleet}catch{return undefined}},get mission(){try{return mission}catch{return undefined}}};/*RR v5.7 bridge*/",
  'could not add the v5.7 bridge, traffic stops and arrests will not work')
def rr57_respray():
    global s
    if 'const rrResprayInside=' in s: print('v5.7: respray takeover already done'); return
    i = s.find('game.garages.respray={')
    a = s.find('playerCarParkedInside:garage=>{', i)
    end_mark = '                   return true;\n                  },\n'
    e = s.find(end_mark, a)
    if i < 0 or a < 0 or e < 0 or e - a > 1200:
        print('WARNING: v5.7 could not hand the Pay n Spray to the new mechanic UI'); return
    body = s[a + len('playerCarParkedInside:garage=>{'):e + len('                   return true;\n')]
    new_fn = "playerCarParkedInside:garage=>{const rrIn=rrResprayInside(garage);if(rrIn&&(window as any).__RR_SHOP_TAKEOVER){try{(window as any).__RR_GARAGE_ENTER?.(garage,'respray');}catch{}return false;}return rrIn;},\n"
    s = s[:a] + new_fn + s[e + len(end_mark):]
    s = s[:i] + "const rrResprayInside=(garage:import('./engine/ScmGarages').ScmGarage)=>{" + body + "                 };/*RR v5.7 respray takeover*/\n                 " + s[i:]
    print('v5.7: Pay n Spray handed to the new mechanic UI')
rr57_respray()
patch('v5.7 bomb shops keep the stock test',
  "playerCarParkedInside:garage=>respray.playerCarParkedInside(garage),",
  "playerCarParkedInside:garage=>rrResprayInside(garage),",
  'could not keep the bomb shops on the stock test')
patch('v5.7 native repair exposed to the mechanic UI',
  "const respray=game.garages.respray;\n",
  "const respray=game.garages.respray;(window as any).__RR_RESPRAY=()=>{try{return respray.respray();}catch{return undefined;}};/*RR v5.7 respray hook*/\n",
  'could not expose the native repair, the mechanic UI will use its own')
patch('v5.7 mod garage entry hook',
  "                    return spheresOf(v).every(s=>ScmGarages.sphereInside(garage,s.p,s.r));",
  "                    const rrIn=spheresOf(v).every(s=>ScmGarages.sphereInside(garage,s.p,s.r));/*RR v5.7 mod garage hook*/\n                    if(rrIn){try{(window as any).__RR_GARAGE_SEEN?.(garage);}catch{}if((window as any).__RR_SHOP_TAKEOVER&&(window as any).__RR_IS_MOD_GARAGE?.(garage)){try{(window as any).__RR_GARAGE_ENTER?.(garage,'mod');}catch{}return false;}}\n                    return rrIn;",
  'could not hook mod garages, the mechanic UI will open by location instead')
patch('v5.7 stock respray messages hidden',
  "hud.garageMessage(m&&garageMessageText(m.id,m.number,m.number2));",
  "hud.garageMessage(m&&!((window as any).__RR_SHOP_TAKEOVER&&/^GA_(1|1B|2|3|XX|22)$/.test(m.id))?garageMessageText(m.id,m.number,m.number2):undefined);/*RR v5.7 msg filter*/",
  'could not hide the stock respray messages')
# ---- RR v5.8: pointer lock release, back-seat riders, weapon bridge ----
patch('v5.8 overlay lock release exposed',
  "  const releaseLockForOverlay=()=>{if(document.pointerLockElement!==canvas)return;overlayReleasedLock=true;document.exitPointerLock();};\n",
  "  const releaseLockForOverlay=()=>{if(document.pointerLockElement!==canvas)return;overlayReleasedLock=true;document.exitPointerLock();};\n  (window as any).__RR_RELEASE_LOCK=releaseLockForOverlay;/*RR v5.8 lock*/\n  (window as any).__RR_SEAT={/*RR v5.8 seat*/\n   add:(v:any,model:any)=>{try{const car:any=isScriptCar(v)?v:(v&&isScriptCar(v.car)?v.car:undefined);if(!car||car.disposed)return undefined;\n    const used=new Set<any>();for(const r of scriptRiders as Set<any>)if(r.car===car&&!r.gone)used.add(r.seat);const seat=[2,1,0].find(n=>!used.has(n));if(seat===undefined)return undefined;\n    const rider:any={rider:true,model:model??'MALE01',defendMult:1,car,seat,health:100,heading:car.heading(),accuracy:0,invulnerable:true,gone:false,arrested:true,cantBeDraggedOut:true,neverTargeted:true};\n    (scriptRiders as Set<any>).add(rider);return rider;}catch(e){console.warn('[RR] seat',e);return undefined;}},\n   remove:(r:any)=>{try{if(!r)return false;r.gone=true;(scriptRiders as Set<any>).delete(r);return true;}catch{return false;}},\n   has:(r:any)=>{try{return !!r&&(scriptRiders as Set<any>).has(r)&&!r.gone&&!(r.car&&r.car.disposed);}catch{return false;}}};\n",
  'could not add the v5.8 lock release and back-seat bridge (pause fix and visible suspects need it)')
patch('v5.8 weapon bridge',
  "  const weaponView=new WeaponView(render.scene,()=>render.nativeCharacter,new URL(`${import.meta.env.BASE_URL}play/world/`,location.href).href,weapons);\n",
  "  const weaponView=new WeaponView(render.scene,()=>render.nativeCharacter,new URL(`${import.meta.env.BASE_URL}play/world/`,location.href).href,weapons);\n  (window as any).__RR_WEAPONS={/*RR v5.8 weapons*/get inv(){return weapons.inventory;},\n   give:(id:number,ammo:number)=>{const inv:any=weapons.inventory,before=inv.selected;const ok=inv.give(id,ammo);if(ok&&inv.selected!==before)void weaponView.equip(inv.selected);return ok;},\n   clear:(id:number)=>{const inv:any=weapons.inventory;const was=inv.selected;const ok=inv.clearWeapon(id);if(ok&&was===id)void weaponView.equip(0);return ok;},\n   select:(id:number)=>{const inv:any=weapons.inventory;if(id!==0&&!inv.owned.has(id))return false;inv.select(id);void weaponView.equip(id);return true;}};\n",
  'could not add the v5.8 weapon bridge (inventory weapons and the taser need it)')
# ---- v5.9 engine patches ----
patch('v5.9 jail hook (busted)', '   punish(fee){sim.money=Math.max(0,sim.money-fee);', "   punish(fee){/*RR v5.9 jail*/try{(window as any).__RR_JAIL?.beforePunish?.(arrested,fee,sim.money);}catch(e){console.warn('[RR] jail',e);}sim.money=Math.max(0,sim.money-fee);", 'could not add the v5.9 busted hook (player jail needs it)')
patch('v5.9 jail hook (release)', '   resurrect:result=>{\n    restorePlayerDuringResurrection(result);\n    mission?.restoreAfterResurrection();\n', "   resurrect:result=>{\n    restorePlayerDuringResurrection(result);\n    mission?.restoreAfterResurrection();\n    /*RR v5.9 jail*/try{(window as any).__RR_JAIL?.afterResurrect?.();}catch(e){console.warn('[RR] jail',e);}\n", 'could not add the v5.9 resurrect hook (player jail needs it)')
def patch_file(path, label, a, b, warn):
    import os
    if not os.path.exists(path): print('WARNING: v5.9 ' + warn + ' (' + path + ' not found)'); return
    t = open(path).read()
    if b in t: print('v5.9: ' + label + ' already done'); return
    if t.count(a) != 1: print('WARNING: v5.9 ' + warn); return
    open(path, 'w').write(t.replace(a, b)); print('v5.9: ' + label)
patch_file('src/weapons/catalog.ts', 'taser catalog', "gun(23,'Silenced pistol','silenced',30,80,17,.4,'silenced','Silence_fire')", "gun(23,'Taser','silenced',1,12,6,.9,'silenced','Silence_fire')/*RR v5.9 taser*/", 'could not turn weapon 23 into the taser')
patch_file('src/weapons/WeaponSystem.ts', 'taser hit hook', " private damage(handle:number,amount:number,direction:Vec3,explosive=false,kind:DamageKind=explosive?'explosion':'bullet',hit?:{weapon?:number;point?:Vec3;piece?:number;fight?:import('../combat/nativeDamageAnim').MeleeFight;pistolWhip?:boolean;push?:{x:number;z:number};byPlayer?:boolean;sniper?:boolean;creator?:ShotCreator}){", " private damage(handle:number,amount:number,direction:Vec3,explosive=false,kind:DamageKind=explosive?'explosion':'bullet',hit?:{weapon?:number;point?:Vec3;piece?:number;fight?:import('../combat/nativeDamageAnim').MeleeFight;pistolWhip?:boolean;push?:{x:number;z:number};byPlayer?:boolean;sniper?:boolean;creator?:ShotCreator}){\n  {/*RR v5.9 taser*/const rrT=(window as any).__RR_TASER_HIT;if(hit?.weapon===23&&typeof rrT==='function'){try{const r=rrT(handle,hit,this.pedestrians());if(r!==undefined)return !!r;}catch(e){console.warn('[RR] taser',e);}}}", 'could not add the taser hit hook')
patch_file('src/weapons/WeaponSystem.ts', 'taser flag', 'export class WeaponSystem {\n', '(globalThis as any).__RR_TASER_PATCH=true;/*RR v5.9 taser flag*/\nexport class WeaponSystem {\n', 'could not add the taser flag')
patch_file('src/weapons/Inventory.ts', 'taser own slot',
  ' slotOf(id:number){return this.info(id)?.slot;}',
  ' slotOf(id:number){if(id===23&&(globalThis as any).__RR_TASER_PATCH)return 12;/*RR v5.9 taser slot*/return this.info(id)?.slot;}',
  'could not give the taser its own weapon slot (it will replace your pistol)')
# ---- v6.0 engine patches: laptop aim key, first person on V, interior bridge ----
patch('v6.0 aim lock key',
  "  input.mouseSkipTarget=()=>{",
  "  {const rrDown=input.down.bind(input);(input as any).down=(c:any)=>(c==='MouseAim'&&!!(window as any).__RR_AIM?.held)||rrDown(c);}/*RR v6.0 aim key*/\n  input.mouseSkipTarget=()=>{",
  'could not add the R aim lock (right mouse still aims)')
patch('v6.0 first person camera step',
  "      if (cycleCamera || alternateCamera) render.cycleCameraDistance();",
  "      if (cycleCamera || alternateCamera) {/*RR v6.0 fp*/const rrFp=(window as any).__RR_FP;let rrDone=false;if(cycleCamera&&rrFp?.cycle){try{rrDone=!!rrFp.cycle(render);}catch(e){console.warn('[RR] fp',e);}}if(!rrDone)render.cycleCameraDistance();}",
  'could not add first person to the V camera cycle (type fp on in the terminal instead)')
patch('v6.0 interior bridge',
  "  function failLiveTerrain(transfer:LiveTerrainTransfer,message:string){",
  "  (window as any).__RR_AREA={/*RR v6.0 area*/enter:(x:number,y:number,z:number,headingDeg:number,area:number)=>{if(!staticWorld||savedTransfer||interiorTransfer)return false;stopFollowingTerrain();requestLiveTerrain({kind:'restart',x,y,z,heading:Number.isFinite(headingDeg)?(headingDeg*Math.PI/180+Math.PI)%(Math.PI*2):sim.player.heading,area:area||0,quiet:true,failures:0});return true;},area:()=>playerAreaCode};\n  function failLiveTerrain(transfer:LiveTerrainTransfer,message:string){",
  'could not add the interior bridge (busted players are jailed outside instead)')
# ---- v6.1 engine patches: graphics lock, sun, vehicle mods + paint, first person auto aim ----
patch('v6.1 graphics lock (auto quality)',
  "    if(quality?.active){const scene=!!mission&&",
  "    if(quality?.active&&!(window as any).__RR_QLOCK){const scene=!!mission&&",
  'could not lock the game\'s automatic quality (it may still lower the graphics on a touch screen)')
patch('v6.1 graphics bridge',
  "  function applyResolution(){if(touch)render.setPixelRatio(scaledRatio(resolutionRatio(touchSettings.resolution,devicePixelRatio),quality?.scale??1));}",
  "  function applyResolution(){if(touch)render.setPixelRatio(scaledRatio(resolutionRatio(touchSettings.resolution,devicePixelRatio),(window as any).__RR_QLOCK?1:quality?.scale??1));}\n  (window as any).__RR_GFX={/*RR v6.1 gfx*/get:()=>touchSettings,names:()=>Object.keys(QUALITY_PRESETS),set:(name:string)=>{const p=(QUALITY_PRESETS as any)[name];if(!p)return false;touchSettings={...touchSettings,...p,qualityChosen:true};saveTouchSettings(touchSettings);try{(touch as any)?.apply?.(touchSettings);}catch(e){}applyResolution();applyVisualEffects();return true;}};",
  'could not add the graphics bridge (touch screen quality stays as the game set it)')
patch('v6.1 sun bridge',
  "  (window as any).__RR_AREA={/*RR v6.0 area*/",
  "  (window as any).__RR_SUN={/*RR v6.1 sun*/dir:()=>{const d=sampleSun(sim.timeMinutes).direction;return {x:d.x,y:d.y,z:d.z,area:render.lighting.area};},blocked:(o:any,d:any,len:number)=>{try{return !!sim.world.castRay(new RAPIER.Ray(o,d),len,true,RAPIER.QueryFilterFlags.ONLY_FIXED);}catch(e){return false;}}};\n  (window as any).__RR_AREA={/*RR v6.0 area*/",
  'could not add the sun bridge (sun rays use an estimate)')
patch('v6.1 vehicle mods bridge',
  "  /** CGarages::StoreCarInNearestImpoundingGarage, once the script's garages are loaded. */",
  "  (window as any).__RR_MODS={/*RR v6.1 mods*/car:()=>fleet?.occupied??fleet?.occupiedBike,\n   catalog:()=>{const v:any=fleet?.occupied,t:any=fleet?.upgradeTables();if(!v||!t)return [];const out:any[]=[];for(let m=1000;m<=1193;m++){try{if(!t.isValidMod(m,v.modelId))continue;const pl=t.upgradePlace(m);out.push({id:m,name:String(t.upgradeName(m)||''),slot:vehicleModSlot(pl),kind:upgradeKind(pl)});}catch(e){}}return out;},\n   fitted:()=>{const v:any=fleet?.occupied;return v&&v.upgrades?[...v.upgrades.values()]:[];},\n   request:(m:number)=>{try{fleet?.setUpgradeRequired(m,true);}catch(e){}return !!fleet?.upgradeLoaded(m);},\n   fit:(m:number)=>{const v:any=fleet?.occupied;if(!v)return false;try{fleet?.setUpgradeRequired(m,true);}catch(e){}if(!fleet?.upgradeLoaded(m))return 'loading';fitVehicleUpgrade(v,m);return true;},\n   remove:(m:number)=>{const v:any=fleet?.occupied;if(!v||!isScriptCar(v))return false;const pl=fleet?.upgradeTables()?.upgradePlace(m);if(!pl)return false;const f=v.upgrades.get(vehicleModSlot(pl));if(f===undefined)return false;v.removeUpgrade(f,upgradeKind(pl));fleet?.removeUpgradePart(v,f);return true;},\n   grid:()=>{try{return (fleet as any)?.paintGrid()??[];}catch(e){return [];}},\n   recolour:(p:number,s:number)=>{const v:any=fleet?.occupied??fleet?.occupiedBike;if(!v||!fleet)return false;try{(fleet as any).recolourCar(v,p,s);return true;}catch(e){console.warn('[RR] paint',e);return false;}},\n   colours:()=>{const v:any=fleet?.occupied??fleet?.occupiedBike;return v?.assets?.colourIndices??null;}};\n  /** CGarages::StoreCarInNearestImpoundingGarage, once the script's garages are loaded. */",
  'could not add the vehicle mods bridge (paint and body parts use the fallback)')
patch('v6.1 first person auto aim',
  "const assist=touch&&touchSettings.aimAssist&&weapons.aiming&&!render.firstPerson&&",
  "const assist=(touch&&touchSettings.aimAssist||!!(window as any).__RR_AIM?.assist)&&weapons.aiming&&!render.firstPerson&&",
  'could not add first person auto aim (aim with the mouse instead)')
patch_file('src/vehicle/nativeCarCtrl.ts', 'v6.1 US traffic side (lane points)',
  "/** The lane's point on a link, LANE_WIDTH per lane to the right of the direction of travel. */\nexport function lanePoint(link:TravelLink,lane:number):V2{\n const d=(lane+link.laneOffset)*LANE_WIDTH;",
  "/*RR v6.1 traffic side*/const rrLaneSide=()=>(globalThis as any).__RR_TRAFFIC_SIDE==='game'?1:-1;\n/** The lane's point on a link, LANE_WIDTH per lane to the right of the direction of travel. */\nexport function lanePoint(link:TravelLink,lane:number):V2{\n const d=(lane+link.laneOffset)*LANE_WIDTH*rrLaneSide();",
  'could not switch traffic to the US side of the road')
patch_file('src/vehicle/nativeCarCtrl.ts', 'v6.1 US traffic side (steering)',
  " const f=Math.fround,offset=f(f(f(lane+f(link.laneOffset))*PHYSICS_LANE_WIDTH)+bias);",
  " const f=Math.fround,offset=f(f(f(f(lane+f(link.laneOffset))*PHYSICS_LANE_WIDTH)+bias)*rrLaneSide());",
  'could not switch traffic steering to the US side of the road')
patch_file('src/simulation/Simulation.ts', 'v6.1 player walk/run speed (custom/player.json)',
  "    const requested = animationMotion ? { x: allowedMotion ? animationMotion.x : 0, z: allowedMotion ? animationMotion.z : 0 } : baseRequested;",
  "    const requested = animationMotion ? { x: allowedMotion ? animationMotion.x : 0, z: allowedMotion ? animationMotion.z : 0 } : baseRequested;\n    {/*RR v6.1 move*/const rk=(globalThis as any).__RR_MOVE;if(rk&&!airborne&&!this.player.swimming){const k=Number((this.player as any).moveBlend??0)>1.5?+rk.run:+rk.walk;if(k>0&&k!==1){requested.x*=k;requested.z*=k;}}}",
  'could not add the walk/run speed setting (custom/player.json walkSpeed/runSpeed)')
patch_file('src/simulation/Simulation.ts', 'v6.1 player jump height (custom/player.json)',
  "        this.player.verticalSpeed=jump.upVelocity*50;",
  "        this.player.verticalSpeed=jump.upVelocity*50*(+((globalThis as any).__RR_JUMP)||1);",
  'could not add the jump height setting (custom/player.json jumpHeight)')
# ---- v6.2: first person shots go exactly where the first person crosshair points ----
patch('v6.2 first person aim ray',
  "  const aimDirection=()=>scriptAim?",
  "  const scratchAimOrigin=new Vector3();/*RR v6.2 fp aim*/\n  const rrAimOrigin=()=>{const f=(window as any).__RR_FPAIM;return f&&!scriptAim&&!render.scoped?scratchAimOrigin.set(f.ox,f.oy,f.oz):render.camera.position;};\n  const aimDirection=()=>{const f=(window as any).__RR_FPAIM;if(f&&!scriptAim&&!render.scoped)return scratchAim.set(f.x,f.y,f.z);return rrAimDirection();};\n  const rrAimDirection=()=>scriptAim?",
  'could not line up first person shots with the crosshair')
patch('v6.2 first person aim target',
  "const d=aimDirection(),c=render.camera.position,p=sim.player.position;",
  "const d=aimDirection(),c=rrAimOrigin(),p=sim.player.position;",
  'could not line up the first person aim target')
patch('v6.2 first person auto aim origin',
  "if(assist){const origin=render.camera.position,",
  "if(assist){const origin=rrAimOrigin(),",
  'could not line up first person auto aim')
patch('v6.2 first person shot origin',
  "weapons.fire({origin:render.camera.position,direction:aimDirection()}",
  "weapons.fire({origin:rrAimOrigin(),direction:aimDirection()}",
  'could not fire first person shots from the first person view')
# ---- v6.2: map icons for jobs, weapon config file, custom gun sounds, semi-auto / binary triggers ----
patch('v6.2 job and dealer map icons',
  "navigation?.setLiveBlips([...missionBlips,",
  "navigation?.setLiveBlips([...missionBlips,...((()=>{try{return (window as any).__RR_BLIPS?.()??[];}catch{return [];}})()),",
  'could not add job and dealer icons to the map')
patch('v6.2 custom weapon sounds',
  "weapons.onSound=(event,id,position,source)=>sound.combat(event,id,position,source);",
  "weapons.onSound=(event,id,position,source)=>{try{if((window as any).__RR_WSOUND?.(event,id,position,source))return;}catch{}sound.combat(event,id,position,source);};",
  'could not add custom gun sounds (custom/weapons.json fireSound/reloadSound)')
patch('v6.2 trigger modes (semi-auto, binary)',
  "if(canFireOnFoot&&!openingScope&&(firing||scopeTap)){",
  "if(canFireOnFoot&&!openingScope&&(firing||scopeTap||!!(window as any).__RR_TRIG?.extra?.(weapons.inventory.selected))&&(window as any).__RR_TRIG?.ok?.(weapons.inventory.selected,!!(firing||scopeTap))!==false){",
  'could not add semi-auto / binary trigger modes (guns fire like the original game)')
patch_file('src/weapons/catalog.ts', 'v6.2 weapon table bridge',
  "for(const w of WEAPONS){const reload=reloadClips[w.id];if(reload){w.reloadPack=reload[0];w.reloadClip=reload[1];}}",
  "for(const w of WEAPONS){const reload=reloadClips[w.id];if(reload){w.reloadPack=reload[0];w.reloadClip=reload[1];}}\n;(globalThis as any).__RR_WDEFS=WEAPONS;/*RR v6.2*/",
  'could not share the weapon table (custom/weapons.json range/spread are skipped)')
patch_file('src/weapons/Inventory.ts', 'v6.2 weapon config: magazine size',
  " magazine(id=this.selected){const w=weaponById(id)!,info=this.info(id);return info&&w.magazine?Math.max(1,info.clip):w.magazine;}",
  " magazine(id=this.selected){const w=weaponById(id)!;const rrO=(globalThis as any).__RR_WCFG?.(id);if(rrO&&rrO.magazine>0&&w.magazine)return Math.floor(rrO.magazine);/*RR v6.2*/const info=this.info(id);return info&&w.magazine?Math.max(1,info.clip):w.magazine;}",
  'could not add the magazine size setting (custom/weapons.json)')
patch_file('src/weapons/Inventory.ts', 'v6.2 weapon config: fire rate',
  " get interval(){\n  const w=this.weapon,info=this.info();",
  " get interval(){\n  {const rrO=(globalThis as any).__RR_WCFG?.(this.selected);if(rrO&&rrO.interval>0&&this.weapon.kind!=='melee')return rrO.interval;}/*RR v6.2*/\n  const w=this.weapon,info=this.info();",
  'could not add the fire rate setting (custom/weapons.json)')
patch_file('src/weapons/Inventory.ts', 'v6.2 weapon config: reload time',
  " get reloadDuration(){\n  const info=this.info();",
  " get reloadDuration(){\n  {const rrO=(globalThis as any).__RR_WCFG?.(this.selected);if(rrO&&rrO.reload>0)return rrO.reload;}/*RR v6.2*/\n  const info=this.info();",
  'could not add the reload time setting (custom/weapons.json)')
# ---- v6.3: gang territories drawn on the map and radar ----
patch('v6.3 gang territory colours on the map',
  "${(o.colour[3]/255).toFixed(3)})`})));",
  "${(o.colour[3]/255).toFixed(3)})`})).concat((()=>{try{return ((window as any).__RR_ZONES_OVL?.()??[]) as any[];}catch{return [];}})()));",
  'could not add gang territory colours to the map')
open(p, 'w').write(s)
FREEEOF
    grep -q "RR v5.5: no story" src/main.ts || echo "WARNING: free roam patch missing" >> "$LOG"
    # 2) Skip the intro movies
    sed -i "s/JSON.stringify(\['Logo.mp4', 'GTAtitles.mp4'\]/JSON.stringify([]/" vite.config.ts
    grep -q "Logo.mp4" vite.config.ts && echo "WARNING: intro movie list not changed" >> "$LOG"
    # 3) No offline service worker (it caches old broken files in Spck)
    sed -i 's/registerShell(navigator, window, import.meta.env.PROD/registerShell(navigator, window, false/' src/main.ts

    echo "52"; echo "# v5: connecting the roleplay systems to the engine..."
    # v5.2+: registered vehicles only (no in-game import)
    mkdir -p public/assets/vehicles/CARS public/assets/vehicles/SUVs public/assets/vehicles/TRUCKS public/assets/vehicles/MOTORCYCLES public/assets/vehicles/EMERGENCY public/assets/vehicles/SPECIAL public/assets/vehicles/PARTS
    if [ ! -f public/assets/vehicles/manifest.json ]; then
        cat > public/assets/vehicles/manifest.json <<'MANEOF'
{
  "vehicles": []
}
MANEOF
    fi
    # v5.3: copy your own models from a "vehicles" folder next to this installer (same subfolders)
    if [ -d "$HERE/vehicles" ]; then
        cp -r "$HERE/vehicles/." public/assets/vehicles/ >> "$LOG" 2>&1 && echo "v5.3: copied models from $HERE/vehicles" >> "$LOG"
    fi
    # v5.3: custom vehicle(s) set in config only
    python3 - <<'CFGEOF' >> "$LOG" 2>&1
import json, os
p = 'public/assets/vehicles/manifest.json'
try:
    data = json.load(open(p))
except Exception as e:
    print('vehicles: manifest unreadable, starting a new one:', e); data = {'vehicles': []}
lst = data if isinstance(data, list) else data.setdefault('vehicles', [])
car = {"id": "countach_25th", "name": "1989 Lamborghini Countach 25th Anniversary",
       "file": "SPECIAL/1989_lamborghini_countach_25th_anniversary.glb", "category": "sports",
       "mass": 1500, "maxSpeed": 295, "acceleration": 9, "fuelCapacity": 120, "fuelConsumption": 0.02,
       "wheelCount": 4, "hasInterior": True, "hasDashboard": True, "hasRadio": True,
       "spawnable": True, "scale": 1, "offset": [0, 0, 0], "rotation": [0, 0, 0], "spawnHeight": 0,
       "parts": []}
old = [v for v in lst if isinstance(v, dict) and v.get('id') == car['id']]
if old:
    for k in ('offset', 'rotation', 'spawnHeight'):
        old[0].setdefault(k, car[k])
    print('vehicles: countach_25th already in manifest (your adjust values kept)')
else:
    lst.append(car); print('vehicles: added countach_25th')
json.dump(data, open(p, 'w'), indent=2)
if not os.path.exists('public/assets/vehicles/' + car['file']):
    print('vehicles: model missing, put it at vehicles/' + car['file'] + ' next to the installer and run it again')
CFGEOF
    cat > public/assets/vehicles/README.txt <<'VREADME'
Registered vehicles (developer only). Players cannot import vehicles in game.

1. Put the model in a category folder: CARS, SUVs, TRUCKS, MOTORCYCLES, EMERGENCY or SPECIAL.
2. Add an entry to manifest.json in this folder, for example:
{
  "vehicles": [
    {
      "id": "sedan_01", "name": "Standard Sedan", "file": "CARS/sedan_01.glb",
      "category": "sedan", "mass": 1450, "maxSpeed": 160, "acceleration": 8,
      "fuelCapacity": 60, "fuelConsumption": 0.012, "wheelCount": 4,
      "hasInterior": true, "hasDashboard": true, "hasRadio": true, "spawnable": true,
      "scale": 1,
      "offset": [0, 0, 0], "rotation": [0, 0, 0], "spawnHeight": 0,
      "parts": [
        { "file": "PARTS/spoiler_01.glb", "scale": 1,
          "offset": { "x": 0, "y": 0.9, "z": -2.1 },
          "rotation": { "x": 0, "y": 0, "z": 0 } }
      ]
    }
  ]
}
3. Only files listed here load. Paths must be Folder/name.glb (no "..", no web links).
4. Rebuild with the installer. In game: 0 key opens the vehicle spawner (Registered tab).
5. Model fit (owner/dev): "offset" is [left/right, up/down, forward/back] in metres,
   "rotation" is [pitch, yaw, roll] in degrees (yaw 180 turns a backwards car around),
   "scale" 1 = as modelled, "spawnHeight" = metres the car is lifted when it spawns.
   Easier: in game type "dev on", get in the car, press F4 (or type "adjust"), move the
   sliders, then "Copy manifest JSON" and paste those values into this file.
6. Mechanics (owner/dev): in the terminal type "dev on", then "mech".
   Performance: "perf low", "perf medium", "perf high"; "perf" shows the dev overlay.
VREADME
    # v5.8: hard-coded vehicle config (custom/vehicles.json) + the RealismRoleplay vehicle pack
    echo "53"; echo "# v5.8: vehicle config and vehicle models (this can take a while)..."
    mkdir -p public/custom/models/vehicles public/custom/models/player public/assets/items/models
    if [ -d "$HERE/custom" ]; then cp -r "$HERE/custom/." public/custom/ >> "$LOG" 2>&1 && echo "v5.8: copied your custom folder from $HERE/custom" >> "$LOG"; fi
    if [ ! -f public/assets/items/manifest.json ]; then
        printf '{\n  "_help": "Custom items and weapons (developer only). Put .glb files in assets/items/models/. Fields: id, name, type (item|weapon|food|drink|tool), weight, illegal, stack, model (models/x.glb), scale, color, gta (GTA weapon id for weapons), ammo, use.",\n  "items": []\n}\n' > public/assets/items/manifest.json
    fi
    MODEL_CACHE="$HERE/rr-vehicle-models"; mkdir -p "$MODEL_CACHE"
    cat > /tmp/rr-vehpack.txt <<'VPACK'
1964_ford_galaxie_500_sunliner.glb|rr_galaxie64|galaxie|1964 Ford Galaxie 500 Sunliner|car|muscle|0|38000|1
1971_dodge_challenger.glb|rr_challenger71|challenger71|1971 Dodge Challenger|car|muscle|0|62000|1
1979_chevrolet_impala_police_car.glb|rr_impala79_police|impala79pd|1979 Chevrolet Impala Police|car|police|0|0|0
1979_chevrolet_impala_taxi_car.glb|rr_impala79_taxi|impala79taxi|1979 Chevrolet Impala Taxi|car|taxi|0|0|0
1980_cadillac_de_ville.glb|rr_deville80|deville|1980 Cadillac De Ville|car|sedan|0|24000|1
1987_buick_regal_gnx.glb|rr_gnx87|gnx|1987 Buick Regal GNX|car|muscle|0|72000|1
1993_ford_crown_victoria_police_car.glb|rr_cvpi93|cvpi93|1993 Ford Crown Victoria Police|car|police|0|0|0
1996_chevrolet_impala_ppv.glb|rr_impala96_ppv|impala96ppv|1996 Chevrolet Impala PPV|car|police|0|0|0
2003_chevrolet_express_gmc_savana_2500_cargo_van.glb|rr_express03|expressvan|2003 Chevrolet Express Cargo Van|car|van|0|29000|1
2003_ford_crown_victoria_interceptor.glb|rr_cvpi03|cvpi03|2003 Ford Crown Victoria Interceptor|car|police|0|0|0
2003_ford_crown_victoria_interceptor_lapd.glb|rr_cvpi03_lapd|cvpi03lapd|2003 Ford Crown Victoria Interceptor LAPD|car|police|0|0|0
2006_chrysler_300_srt8.glb|rr_c300srt8_06|c300srt06|2006 Chrysler 300 SRT8|car|sedan|0|42000|1
2007_cadillac_escalade.glb|rr_escalade07|escalade|2007 Cadillac Escalade|car|suv|0|58000|1
2007_dodge_charger_srt8.glb|rr_charger07|charger07|2007 Dodge Charger SRT8|car|muscle|0|46000|1
2007_ford_crown_victoria_ppv.glb|rr_cvppv07|cvppv07|2007 Ford Crown Victoria PPV|car|police|0|0|0
2007_porsche_cayman_s.glb|rr_cayman07|cayman07|2007 Porsche Cayman S|car|sports|0|65000|1
2008_chevrolet_impala_slcpd.glb|rr_impala08_slcpd|impala08pd|2008 Chevrolet Impala SLCPD|car|police|0|0|0
2013_chevrolet_caprice_highway_patrol.glb|rr_caprice13_hp|caprice13hp|2013 Chevrolet Caprice Highway Patrol|car|police|0|0|0
2013_chevrolet_caprice_nhp.glb|rr_caprice13_nhp|caprice13nhp|2013 Chevrolet Caprice NHP|car|police|0|0|0
2013_chevrolet_caprice_ppv.glb|rr_caprice13_ppv|caprice13ppv|2013 Chevrolet Caprice PPV|car|police|0|0|0
2013_chevrolet_caprice_whp.glb|rr_caprice13_whp|caprice13whp|2013 Chevrolet Caprice WHP|car|police|0|0|0
2015_chevrolet_tahoe.glb|rr_tahoe15|tahoe15|2015 Chevrolet Tahoe|car|suv|0|52000|1
2015_dodge_challenger_lbperformance.glb|rr_challenger15_lb|challengerlb|2015 Dodge Challenger LB Performance|car|muscle|0|98000|1
2015_ford_f-150.glb|rr_f150_15|f150|2015 Ford F-150|car|pickup|0|41000|1
2016_ford_explorer.glb|rr_explorer16|explorer16|2016 Ford Explorer|car|suv|0|36000|1
2017_harley-davidson_fxdb_-_dyna_street_bob.glb|rr_streetbob17|streetbob|2017 Harley-Davidson Dyna Street Bob|bike|bike|463|19000|1
2020_ford_expedition.glb|rr_expedition20|expedition|2020 Ford Expedition|car|suv|0|59000|1
2020_ford_police_interceptor_utility_-_lapd.glb|rr_fpiu20_lapd|fpiulapd|2020 Ford Police Interceptor Utility LAPD|car|police|0|0|0
2020_jeep_gladiator.glb|rr_gladiator20|gladiator|2020 Jeep Gladiator|car|pickup|0|44000|1
2020_mercedes-benz_g-class_amg_g_63.glb|rr_g63_20|g63|2020 Mercedes-Benz G 63 AMG|car|suv|0|156000|1
2020_toyota_supra.glb|rr_supra20|supra20|2020 Toyota Supra|car|sports|0|54000|1
2021_bmw_m3_g80.glb|rr_m3g80|m3g80|2021 BMW M3 G80|car|sports|0|72000|1
2021_chevrolet_suburban.glb|rr_suburban21|suburban21|2021 Chevrolet Suburban|car|suv|0|61000|1
2021_ram_1500_trx.glb|rr_trx21|trx|2021 Ram 1500 TRX|car|pickup|0|78000|1
2022_porsche_911_gt3_touring_992.glb|rr_gt3_992|gt3|2022 Porsche 911 GT3 Touring|car|super|0|165000|1
chevrolet_silverado_2500_ambulance.glb|rr_silverado_ambo|ambulance25|Chevrolet Silverado 2500 Ambulance|car|van|416|0|0
chrysler_300_srt8_2012.glb|rr_c300srt8_12|c300srt12|2012 Chrysler 300 SRT8|car|sedan|0|48000|1
dodge_charger_pursuit_scso.glb|rr_charger_scso|chargerscso|Dodge Charger Pursuit SCSO|car|police|0|0|0
dodge_durango.glb|rr_durango|durango|Dodge Durango|car|suv|0|39000|1
harley-davidson_flhrxs_road_king_special.glb|rr_roadking|roadking|Harley-Davidson Road King Special|bike|bike|463|28000|1
harley-davidson_flhtp-electra_glide_police_h.p..glb|rr_electra_hp|electrahp|Harley-Davidson Electra Glide Police HP|bike|police|523|0|0
harley-davidson_flhtp-electra_glide_police_l.a..glb|rr_electra_la|electrala|Harley-Davidson Electra Glide Police LA|bike|police|523|0|0
harley-davidson_flhtp-electra_glide_police_l.v..glb|rr_electra_lv|electralv|Harley-Davidson Electra Glide Police LV|bike|police|523|0|0
harley_davidson_breakout.glb|rr_breakout|breakout|Harley-Davidson Breakout|bike|bike|463|24000|1
jeep_wrangler_sport_s_1941_2025.glb|rr_wrangler|wrangler|Jeep Wrangler Sport S|car|suv|0|38000|1
motorcycle.glb|rr_motorcycle|motorcycle|Motorcycle|bike|bike|0|12000|1
motorcycle_ducati_super_sports.glb|rr_ducati_ss|ducatiss|Ducati SuperSport|bike|bike|522|21000|1
ram_3500.glb|rr_ram3500|ram3500|Ram 3500|car|pickup|0|56000|1
sports_bike.glb|rr_sportsbike|sportsbike|Sports Bike|bike|bike|522|16000|1
tahoe_chevrolet.glb|rr_tahoe_alt|tahoe|Chevrolet Tahoe|car|suv|0|47000|1
tesla_model_3_2019.glb|rr_model3_19|model3|2019 Tesla Model 3|car|sedan|0|42000|1
VPACK
    [ "${RR_SKIP_MODELS:-0}" = "1" ] && echo "v5.8: RR_SKIP_MODELS=1, only models already in $MODEL_CACHE are used" >> "$LOG"
        VBASE="https://raw.githubusercontent.com/Anonymous666064/RealismRoleplay/main/RealismRoleplayVehicleModels"
        VN=0; VOK=0
        while IFS='|' read -r vfile vid vrest; do
            [ -z "$vfile" ] && continue; VN=$((VN+1))
            echo "# v5.8: downloading vehicle $VN of 51 ($vfile)..."
            if [ ! -s "$MODEL_CACHE/$vid.glb" ] && [ "${RR_SKIP_MODELS:-0}" != "1" ]; then
                if command -v curl > /dev/null; then
                    curl -fsSL --retry 2 --connect-timeout 20 -o "$MODEL_CACHE/$vid.glb.part" "$VBASE/$vfile" >> "$LOG" 2>&1
                else
                    wget -q -t 2 -T 20 -O "$MODEL_CACHE/$vid.glb.part" "$VBASE/$vfile" >> "$LOG" 2>&1
                fi
                if [ -s "$MODEL_CACHE/$vid.glb.part" ] && head -c 4 "$MODEL_CACHE/$vid.glb.part" | grep -q "glTF"; then
                    mv "$MODEL_CACHE/$vid.glb.part" "$MODEL_CACHE/$vid.glb"
                else
                    rm -f "$MODEL_CACHE/$vid.glb.part"; echo "v5.8: could not download $vfile" >> "$LOG"
                fi
            fi
            if [ -s "$MODEL_CACHE/$vid.glb" ]; then cp "$MODEL_CACHE/$vid.glb" "public/custom/models/vehicles/$vid.glb"; VOK=$((VOK+1)); fi
        done < /tmp/rr-vehpack.txt
        echo "v5.8: vehicle pack $VOK of $VN models ready" >> "$LOG"
    python3 - >> "$LOG" 2>&1 <<'VCFGEOF'
import json, os
p = 'public/custom/vehicles.json'
HELP = "Custom .glb vehicle slots (v37, HARD-CODED). Vehicles come ONLY from this file: players cannot add, import, drag & drop or edit vehicles in game (there is no in-game .glb loader or editor). To add a vehicle: put the .glb in custom/models/vehicles/, pick an open slot (custom_01..custom_10), set enabled:true, name, short, file (e.g. 'models/vehicles/custom_01.glb'), category, class and price, then reload the game. Ids starting with _ are examples and are ignored. CATEGORY decides which tab the vehicle is listed under in the spawner (press 0), the terminal ('vehicle list bike') and Phone > Dealer: car, bike, heli, plane, boat, trailer, train (anything else falls back to car). FIELDS: enabled (show in spawner/dealer), name, short (search/terminal name), file (.glb path relative to custom/ or a full https URL), category (see above), class (compact, sedan, coupe, sports, super, muscle, suv, pickup, van, truck, bike, police, taxi: picks the base vehicle whose handling it drives with; use class 'bike' for motorbikes), baseModel (exact GTA SA vehicle id, 0 = use class; set this for helis/planes/boats, e.g. a heli base id), price (dealer $), buyable (false = spawner only, hidden from the phone Dealer), size (length in metres, 0 = match base vehicle), scale (extra multiplier, 0 = none), forward (which way the NOSE points in your .glb: auto, +z, -z, +x, -x; if it drives backwards or sideways change this first), yaw (extra turn in degrees, e.g. 180), rot [x,y,z] degrees, offset [x,y,z] metres (y = up), groundY (raise/lower), hideBase (hide the GTA vehicle underneath), color (#rrggbb or empty), spinWheels, wheels {lf,rf,lb,rb} (node names of the 4 wheels in the .glb; empty = auto-detect by name like wheel_lf / wheel_fl / tire), wheelAxis (usually x), spinDir (1 or -1), wheelRadius (0 = measure), steer, steerAxis (usually y), steerDir (1/-1), maxSteer (degrees). Each wheel spins around its own hub. If wheels wobble, set wheels.* to the exact tyre/rim node names. Terminal (read-only): vcfg list | vcfg info <slot> | vcfg spawn <slot> | vcfg reload | vcfg fields."
def slot(id, enabled, name, short, file, category, cls, base, price, buyable, forward='auto', wheels=None, groundY=0):
    return {"id": id, "enabled": enabled, "name": name, "short": short, "file": file, "category": category, "class": cls, "baseModel": base, "price": price, "buyable": buyable, "size": 0, "scale": 0, "forward": forward, "yaw": 0, "rot": [0, 0, 0], "offset": [0, 0, 0], "groundY": groundY, "hideBase": True, "color": "", "spinWheels": True, "wheels": wheels or {"lf": "", "rf": "", "lb": "", "rb": ""}, "wheelAxis": "x", "spinDir": 1, "wheelRadius": 0, "steer": True, "steerAxis": "y", "steerDir": 1, "maxSteer": 30}
base = [slot("_example_cayman", False, "Example Cayman", "cayman", "models/vehicles/cayman.glb", "car", "sports", 0, 65000, True, "-z", {"lf": "wheel_lf", "rf": "wheel_rf", "lb": "wheel_lr", "rb": "wheel_rr"}),
        slot("_example_pickup", False, "Example Pickup (spawner only)", "mypickup", "models/vehicles/pickup.glb", "car", "pickup", 0, 0, False, "+x", None, 0.05)]
base += [slot("custom_%02d" % i, False, "", "", "models/vehicles/custom_%02d.glb" % i, "car", "sports", 0, 50000, True) for i in range(1, 11)]
try:
    data = json.load(open(p)) if os.path.exists(p) else None
except Exception as e:
    print('vcfg: vehicles.json unreadable, keeping a copy and writing a new one:', e); os.rename(p, p + '.broken'); data = None
if not isinstance(data, dict):
    data = {"_help": HELP, "_categories": "car | bike | heli | plane | boat | trailer | train", "_forward": "auto | +z | -z | +x | -x  (direction the car's nose points inside the .glb file)", "_classes": "compact, sedan, coupe, sports, super, muscle, suv, pickup, van, truck, bike, police, taxi", "slots": base}
    print('vcfg: created custom/vehicles.json')
slots = data.setdefault('slots', []); have = {s.get('id') for s in slots}
added = 0
for line in open('/tmp/rr-vehpack.txt'):
    f = line.rstrip('\n').split('|')
    if len(f) < 9: continue
    vfile, vid, short, name, cat, cls, bm, price, buy = f
    path = 'models/vehicles/' + vid + '.glb'; ok = os.path.exists('public/custom/' + path)
    if vid in have:
        for s0 in slots:
            if s0.get('id') == vid and s0.get('_autoOff') and ok: s0['enabled'] = True; s0.pop('_autoOff', None); print('vcfg: ' + vid + ' model now present, enabled')
        if not ok: print('vcfg: ' + vid + ' model missing (download failed or skipped)')
        continue
    ns = slot(vid, ok, name, short, path, cat, cls, int(bm), int(price), buy == '1')
    if not ok: ns['_autoOff'] = True; print('vcfg: ' + vid + ' added disabled, model missing')
    slots.append(ns); added += 1
json.dump(data, open(p, 'w'), indent=1)
print('vcfg: %d pack slots added, %d slots total' % (added, len(slots)))
VCFGEOF
    python3 - >> "$LOG" 2>&1 <<'GAMECFGEOF'
import json, os
p = 'public/custom/game.json'
if not os.path.exists(p):
    os.makedirs('public/custom', exist_ok=True)
    data = {
        "_help": "v6.0 game config. Headings are compass bearings like the coordinates HUD (0 north, 90 east, 180 south). spawn: enabled true and x, y, z, heading (gameDefault true with enabled false uses the game's own spawn) (type coords in the terminal or press F9 to see your position; spawnpoint set prints the line to paste). markers: [{name, x, y, z, radius, color}]. jail: npcMinutes (NPC cell time), playerSeconds [min, max] when you get busted, returnFine true gives the bust fee back, playerCell: where a busted player is locked up (area 6 = LSPD interior; release null = outside the station, or {x,y,z,heading}; playerCell false = old outside cells), stations: per-station desk/exit/cells overrides (jail export prints them). Edit, save, then type config reload or refresh.",
        "spawn": {"enabled": True, "x": 1477.61, "y": -1622.17, "z": 13.07, "heading": 180},
        "markers": [],
        "jail": {"npcMinutes": 50, "playerSeconds": [60, 120], "returnFine": False, "playerCell": {"x": 263.61, "y": 82.37, "z": 1000.06, "heading": 97, "area": 6, "radius": 2.4, "release": None}, "stations": {}}
    }
    json.dump(data, open(p, 'w'), indent=2); print('v5.9: created custom/game.json')
else:
    try:
        data = json.load(open(p)); ch = False
        sp = data.get('spawn') if isinstance(data.get('spawn'), dict) else None
        if sp is None or (sp.get('enabled') is False and abs(float(sp.get('x', 0)) - 2495.3) < 0.01 and abs(float(sp.get('y', 0)) + 1687.2) < 0.01):
            data['spawn'] = {"enabled": True, "x": 1477.61, "y": -1622.17, "z": 13.07, "heading": 180}; ch = True
        jl = data.setdefault('jail', {})
        if 'playerCell' not in jl:
            jl['playerCell'] = {"x": 263.61, "y": 82.37, "z": 1000.06, "heading": 97, "area": 6, "radius": 2.4, "release": None}; ch = True
        if ch: json.dump(data, open(p, 'w'), indent=2); print('v6.0: updated custom/game.json (spawn point, busted cell)')
        else: print('v6.0: kept your custom/game.json')
    except Exception as e:
        print('v6.0: custom/game.json has a JSON error, left as is:', e)
GAMECFGEOF
    python3 - >> "$LOG" 2>&1 <<'CFG61EOF'
import json, os
os.makedirs('public/custom/models/player', exist_ok=True)
def make(name, data):
    p = 'public/custom/' + name
    if os.path.exists(p): print('v6.1: kept your custom/' + name); return
    json.dump(data, open(p, 'w'), indent=2); print('v6.1: created custom/' + name)
make('markers.json', {
  "_help": [
    "Map markers are set ONLY here, like vehicles in vehicles.json. Players cannot add, move or edit them in game.",
    "Each entry in 'markers' is one marker slot. Copy _example into 'markers' and edit it. Type 'marker here' in the terminal to print your position to paste.",
    "x, y, z: position (same numbers as the coordinates HUD). radius: how close you must be (metres). showDistance: how far away it is drawn.",
    "Look: color (hex), style cylinder | ring | arrow | none, height. prompt: the text shown when you are close ({name} = the marker name). vehicleAllowed: true lets it open from a car.",
    "ui: the window E opens: title, subtitle, accent and background colours, width (pixels), footer, closeLabel, and pages (each with a title and sections).",
    "Section types: text, heading, image (src: a file in custom/ like images/hall.jpg, or an https link; height), divider, list (items), stat (label, value), button.",
    "Button: label, price (optional, charged first), color, action: close | toast | teleport (value: x, y, z, heading, area) | money (value: amount, negative to charge) | give (value: item id) | heal | armour | page (value: page number from 0) | command (value: a terminal command).",
    "Then save, and type 'config reload' in game (or refresh)."
  ],
  "markers": [],
  "_example": {
    "id": "city_hall", "name": "City Hall", "enabled": True,
    "x": 1481.0, "y": -1771.0, "z": 18.8, "radius": 2.0, "showDistance": 250,
    "color": "#ffd23f", "style": "cylinder", "height": 1.3, "prompt": "E: open {name}", "vehicleAllowed": False,
    "ui": {
      "title": "Los Santos City Hall", "subtitle": "Licences and jobs", "accent": "#ffd23f", "width": 560, "footer": "E or Esc closes",
      "pages": [
        {"title": "Welcome", "sections": [
          {"type": "image", "src": "images/cityhall.jpg", "height": 180},
          {"type": "text", "text": "Welcome to City Hall. Pick a service below."},
          {"type": "list", "items": ["Open 24/7", "Bring your ID"]},
          {"type": "stat", "label": "Queue", "value": "Short"},
          {"type": "divider"},
          {"type": "button", "label": "Pay a parking fine", "price": 500, "action": "toast", "value": "Fine paid. Thank you."},
          {"type": "button", "label": "First aid kit", "price": 150, "action": "heal", "value": 100},
          {"type": "button", "label": "More info", "action": "page", "value": 1}
        ]},
        {"title": "Info", "sections": [
          {"type": "text", "text": "Jobs: type work in the terminal."},
          {"type": "button", "label": "Back", "action": "page", "value": 0},
          {"type": "button", "label": "Close", "action": "close"}
        ]}
      ]
    }
  }
})
make('spawn.json', {
  "_help": [
    "Where players spawn. Set ONLY here (custom/game.json 'spawn' is used if this file is missing).",
    "x, y, z: position (type 'spawnpoint here' in the terminal to print yours). heading: compass bearing (0 north, 90 east, 180 south, 270 west).",
    "area: 0 outside; an interior number to spawn inside an interior. enabled: false uses the game's own spawn.",
    "afterDeath: true also puts players back here after they die. Players in jail always stay in their cell.",
    "Then save, and type 'config reload' in game (or refresh)."
  ],
  "enabled": True, "x": 1477.61, "y": -1622.17, "z": 13.07, "heading": 180, "area": 0, "afterDeath": False
})
make('player.json', {
  "_help": [
    "Custom rigged player model (.glb). Put the file in custom/models/player/ and set enabled to true.",
    "The .glb must contain a skinned (rigged) mesh AND its animations (for example a Mixamo character exported with its clips).",
    "animations: the clip name inside your .glb for each state. Missing ones fall back (sprint to run to walk, fall to jump, crouch to idle...).",
    "scale: size (1 = as exported). offset: metres, z is up (-1 puts the feet on the ground for most models). rotation: degrees, try 180 if the model faces backwards.",
    "hideGamePlayer: hide the game's own player while the model shows. showInVehicle / showInFirstPerson: show it there too.",
    "walkSpeed, runSpeed, jumpHeight: 1 = normal, 1.2 = 20% more (limits 0.3 to 3, jump 0.2 to 4). These work even without a custom model.",
    "Then save, and type 'config reload' in game (or refresh). Type 'playermodel' to see what loaded."
  ],
  "enabled": False,
  "file": "custom/models/player/player.glb",
  "scale": 1.0,
  "offset": {"x": 0, "y": 0, "z": -1.0},
  "rotation": 0,
  "hideGamePlayer": True,
  "showInVehicle": False,
  "showInFirstPerson": False,
  "animationBlend": 0.2,
  "animations": {"idle": "Idle", "walk": "Walk", "run": "Run", "sprint": "Sprint", "jump": "Jump", "fall": "Fall", "crouch": "Crouch", "crouchwalk": "CrouchWalk", "swim": "Swim", "aim": "Aim", "drive": "Sit", "dead": "Death"},
  "walkSpeed": 1.0, "runSpeed": 1.0, "jumpHeight": 1.0
})
p = 'public/custom/game.json'
try:
    data = json.load(open(p)); ch = False
    if 'trafficSide' not in data: data['trafficSide'] = 'us'; ch = True
    if 'sun' not in data: data['sun'] = {"enabled": True, "rays": True, "vignette": True, "moon": True, "strength": 1}; ch = True
    if ch: json.dump(data, open(p, 'w'), indent=2); print('v6.1: custom/game.json: trafficSide us, sun effects')
except Exception as e:
    print('v6.1: could not update custom/game.json:', e)
CFG61EOF
    python3 - >> "$LOG" 2>&1 <<'CFG62EOF'
import json, os
os.makedirs('public/custom/audio/weapons', exist_ok=True)
def make(name, data):
    p = 'public/custom/' + name
    if os.path.exists(p): print('v6.2: kept your custom/' + name); return
    json.dump(data, open(p, 'w'), indent=1); print('v6.2: created custom/' + name)
make('weapons.json', json.loads(r'''{
 "_help": [
  "Weapon settings for Realism Roleplay v6.2. Edit, save, then type 'config reload' in the terminal (or reload the page).",
  "weapons: every weapon in the game by its GTA weapon number (22 = 9mm pistol, 28 = Micro SMG / Mac-11, 32 = Tec-9 ...).",
  "variants: the extra guns sold in the stores (Glocks, revolver, Draco, AR-15). They use the model and animations of their 'base' weapon.",
  "rpm: rounds per minute (shooting speed). 0 = the game's own speed. reloadSeconds: reload time, 0 = game default. magazine: rounds per magazine, 0 = game default.",
  "mode: game (hold to keep firing, like the original), semi (one shot per click), auto (hold to fire), binary (one shot on press, one on release).",
  "switchRpm: shooting speed once a Glock switch is fitted (the gun becomes full-auto). Binary triggers change the mode to binary.",
  "fireSound / reloadSound: a sound file in public/custom/audio/weapons/ (for example \"glock_fire.mp3\"). Empty = the game's own sound. volume: 0 to 1.",
  "Changes apply to your own weapons. Damage is not in this file: the game's own weapon data decides it."
 ],
 "switchRpm": 1100,
 "weapons": {
  "0": {
   "name": "Unarmed",
   "rpm": 0,
   "reloadSeconds": 0,
   "magazine": 0,
   "mode": "game",
   "fireSound": "",
   "reloadSound": "",
   "volume": 1.0
  },
  "1": {
   "name": "Brass knuckles",
   "rpm": 0,
   "reloadSeconds": 0,
   "magazine": 0,
   "mode": "game",
   "fireSound": "",
   "reloadSound": "",
   "volume": 1.0
  },
  "2": {
   "name": "Golf club",
   "rpm": 0,
   "reloadSeconds": 0,
   "magazine": 0,
   "mode": "game",
   "fireSound": "",
   "reloadSound": "",
   "volume": 1.0
  },
  "3": {
   "name": "Nightstick",
   "rpm": 0,
   "reloadSeconds": 0,
   "magazine": 0,
   "mode": "game",
   "fireSound": "",
   "reloadSound": "",
   "volume": 1.0
  },
  "4": {
   "name": "Knife",
   "rpm": 0,
   "reloadSeconds": 0,
   "magazine": 0,
   "mode": "game",
   "fireSound": "",
   "reloadSound": "",
   "volume": 1.0
  },
  "5": {
   "name": "Baseball bat",
   "rpm": 0,
   "reloadSeconds": 0,
   "magazine": 0,
   "mode": "game",
   "fireSound": "",
   "reloadSound": "",
   "volume": 1.0
  },
  "6": {
   "name": "Shovel",
   "rpm": 0,
   "reloadSeconds": 0,
   "magazine": 0,
   "mode": "game",
   "fireSound": "",
   "reloadSound": "",
   "volume": 1.0
  },
  "7": {
   "name": "Pool cue",
   "rpm": 0,
   "reloadSeconds": 0,
   "magazine": 0,
   "mode": "game",
   "fireSound": "",
   "reloadSound": "",
   "volume": 1.0
  },
  "8": {
   "name": "Katana",
   "rpm": 0,
   "reloadSeconds": 0,
   "magazine": 0,
   "mode": "game",
   "fireSound": "",
   "reloadSound": "",
   "volume": 1.0
  },
  "9": {
   "name": "Chainsaw",
   "rpm": 0,
   "reloadSeconds": 0,
   "magazine": 0,
   "mode": "game",
   "fireSound": "",
   "reloadSound": "",
   "volume": 1.0
  },
  "10": {
   "name": "Purple dildo",
   "rpm": 0,
   "reloadSeconds": 0,
   "magazine": 0,
   "mode": "game",
   "fireSound": "",
   "reloadSound": "",
   "volume": 1.0
  },
  "11": {
   "name": "White dildo",
   "rpm": 0,
   "reloadSeconds": 0,
   "magazine": 0,
   "mode": "game",
   "fireSound": "",
   "reloadSound": "",
   "volume": 1.0
  },
  "12": {
   "name": "Vibrator",
   "rpm": 0,
   "reloadSeconds": 0,
   "magazine": 0,
   "mode": "game",
   "fireSound": "",
   "reloadSound": "",
   "volume": 1.0
  },
  "13": {
   "name": "Silver vibrator",
   "rpm": 0,
   "reloadSeconds": 0,
   "magazine": 0,
   "mode": "game",
   "fireSound": "",
   "reloadSound": "",
   "volume": 1.0
  },
  "14": {
   "name": "Flowers",
   "rpm": 0,
   "reloadSeconds": 0,
   "magazine": 0,
   "mode": "game",
   "fireSound": "",
   "reloadSound": "",
   "volume": 1.0
  },
  "15": {
   "name": "Cane",
   "rpm": 0,
   "reloadSeconds": 0,
   "magazine": 0,
   "mode": "game",
   "fireSound": "",
   "reloadSound": "",
   "volume": 1.0
  },
  "16": {
   "name": "Grenade",
   "rpm": 0,
   "reloadSeconds": 0,
   "magazine": 0,
   "mode": "game",
   "fireSound": "",
   "reloadSound": "",
   "volume": 1.0
  },
  "17": {
   "name": "Tear gas",
   "rpm": 0,
   "reloadSeconds": 0,
   "magazine": 0,
   "mode": "game",
   "fireSound": "",
   "reloadSound": "",
   "volume": 1.0
  },
  "18": {
   "name": "Molotov cocktail",
   "rpm": 0,
   "reloadSeconds": 0,
   "magazine": 0,
   "mode": "game",
   "fireSound": "",
   "reloadSound": "",
   "volume": 1.0
  },
  "22": {
   "name": "9mm Pistol",
   "rpm": 0,
   "reloadSeconds": 0,
   "magazine": 0,
   "mode": "game",
   "fireSound": "",
   "reloadSound": "",
   "volume": 1.0
  },
  "23": {
   "name": "Taser (Realism Roleplay replaces the silenced pistol)",
   "rpm": 0,
   "reloadSeconds": 0,
   "magazine": 0,
   "mode": "game",
   "fireSound": "",
   "reloadSound": "",
   "volume": 1.0
  },
  "24": {
   "name": "Desert Eagle",
   "rpm": 0,
   "reloadSeconds": 0,
   "magazine": 0,
   "mode": "game",
   "fireSound": "",
   "reloadSound": "",
   "volume": 1.0
  },
  "25": {
   "name": "Shotgun",
   "rpm": 0,
   "reloadSeconds": 0,
   "magazine": 0,
   "mode": "game",
   "fireSound": "",
   "reloadSound": "",
   "volume": 1.0
  },
  "26": {
   "name": "Sawed-off shotgun",
   "rpm": 0,
   "reloadSeconds": 0,
   "magazine": 0,
   "mode": "game",
   "fireSound": "",
   "reloadSound": "",
   "volume": 1.0
  },
  "27": {
   "name": "Combat shotgun",
   "rpm": 0,
   "reloadSeconds": 0,
   "magazine": 0,
   "mode": "game",
   "fireSound": "",
   "reloadSound": "",
   "volume": 1.0
  },
  "28": {
   "name": "Micro SMG (Mac-11 / Uzi)",
   "rpm": 0,
   "reloadSeconds": 0,
   "magazine": 0,
   "mode": "game",
   "fireSound": "",
   "reloadSound": "",
   "volume": 1.0
  },
  "29": {
   "name": "MP5",
   "rpm": 0,
   "reloadSeconds": 0,
   "magazine": 0,
   "mode": "game",
   "fireSound": "",
   "reloadSound": "",
   "volume": 1.0
  },
  "30": {
   "name": "AK-47",
   "rpm": 0,
   "reloadSeconds": 0,
   "magazine": 0,
   "mode": "game",
   "fireSound": "",
   "reloadSound": "",
   "volume": 1.0
  },
  "31": {
   "name": "M4 Carbine",
   "rpm": 0,
   "reloadSeconds": 0,
   "magazine": 0,
   "mode": "game",
   "fireSound": "",
   "reloadSound": "",
   "volume": 1.0
  },
  "32": {
   "name": "Tec-9",
   "rpm": 0,
   "reloadSeconds": 0,
   "magazine": 0,
   "mode": "game",
   "fireSound": "",
   "reloadSound": "",
   "volume": 1.0
  },
  "33": {
   "name": "Country rifle",
   "rpm": 0,
   "reloadSeconds": 0,
   "magazine": 0,
   "mode": "game",
   "fireSound": "",
   "reloadSound": "",
   "volume": 1.0
  },
  "34": {
   "name": "Sniper rifle",
   "rpm": 0,
   "reloadSeconds": 0,
   "magazine": 0,
   "mode": "game",
   "fireSound": "",
   "reloadSound": "",
   "volume": 1.0
  },
  "35": {
   "name": "Rocket launcher",
   "rpm": 0,
   "reloadSeconds": 0,
   "magazine": 0,
   "mode": "game",
   "fireSound": "",
   "reloadSound": "",
   "volume": 1.0
  },
  "36": {
   "name": "Heat-seeking launcher",
   "rpm": 0,
   "reloadSeconds": 0,
   "magazine": 0,
   "mode": "game",
   "fireSound": "",
   "reloadSound": "",
   "volume": 1.0
  },
  "37": {
   "name": "Flamethrower",
   "rpm": 0,
   "reloadSeconds": 0,
   "magazine": 0,
   "mode": "game",
   "fireSound": "",
   "reloadSound": "",
   "volume": 1.0
  },
  "38": {
   "name": "Minigun",
   "rpm": 0,
   "reloadSeconds": 0,
   "magazine": 0,
   "mode": "game",
   "fireSound": "",
   "reloadSound": "",
   "volume": 1.0
  },
  "39": {
   "name": "Satchel charges",
   "rpm": 0,
   "reloadSeconds": 0,
   "magazine": 0,
   "mode": "game",
   "fireSound": "",
   "reloadSound": "",
   "volume": 1.0
  },
  "40": {
   "name": "Detonator",
   "rpm": 0,
   "reloadSeconds": 0,
   "magazine": 0,
   "mode": "game",
   "fireSound": "",
   "reloadSound": "",
   "volume": 1.0
  },
  "41": {
   "name": "Spray can",
   "rpm": 0,
   "reloadSeconds": 0,
   "magazine": 0,
   "mode": "game",
   "fireSound": "",
   "reloadSound": "",
   "volume": 1.0
  },
  "42": {
   "name": "Fire extinguisher",
   "rpm": 0,
   "reloadSeconds": 0,
   "magazine": 0,
   "mode": "game",
   "fireSound": "",
   "reloadSound": "",
   "volume": 1.0
  },
  "43": {
   "name": "Camera",
   "rpm": 0,
   "reloadSeconds": 0,
   "magazine": 0,
   "mode": "game",
   "fireSound": "",
   "reloadSound": "",
   "volume": 1.0
  },
  "44": {
   "name": "Night vision",
   "rpm": 0,
   "reloadSeconds": 0,
   "magazine": 0,
   "mode": "game",
   "fireSound": "",
   "reloadSound": "",
   "volume": 1.0
  },
  "45": {
   "name": "Thermal goggles",
   "rpm": 0,
   "reloadSeconds": 0,
   "magazine": 0,
   "mode": "game",
   "fireSound": "",
   "reloadSound": "",
   "volume": 1.0
  },
  "46": {
   "name": "Parachute",
   "rpm": 0,
   "reloadSeconds": 0,
   "magazine": 0,
   "mode": "game",
   "fireSound": "",
   "reloadSound": "",
   "volume": 1.0
  }
 },
 "variants": {
  "glock17": {
   "base": 22,
   "name": "Glock 17",
   "rpm": 0,
   "reloadSeconds": 1.4,
   "magazine": 17,
   "mode": "semi",
   "switchRpm": 1100,
   "fireSound": "",
   "reloadSound": "",
   "volume": 1.0
  },
  "glock19": {
   "base": 22,
   "name": "Glock 19",
   "rpm": 0,
   "reloadSeconds": 1.4,
   "magazine": 15,
   "mode": "semi",
   "switchRpm": 1100,
   "fireSound": "",
   "reloadSound": "",
   "volume": 1.0
  },
  "glock43": {
   "base": 22,
   "name": "Glock 43 (semi-auto)",
   "rpm": 0,
   "reloadSeconds": 1.3,
   "magazine": 6,
   "mode": "semi",
   "switchRpm": 1000,
   "fireSound": "",
   "reloadSound": "",
   "volume": 1.0
  },
  "glock_tan": {
   "base": 22,
   "name": "Peanut Butter Glock (tan)",
   "rpm": 0,
   "reloadSeconds": 1.4,
   "magazine": 17,
   "mode": "semi",
   "switchRpm": 1100,
   "fireSound": "",
   "reloadSound": "",
   "volume": 1.0
  },
  "revolver": {
   "base": 24,
   "name": ".357 Revolver",
   "rpm": 110,
   "reloadSeconds": 2.6,
   "magazine": 6,
   "mode": "semi",
   "fireSound": "",
   "reloadSound": "",
   "volume": 1.0
  },
  "draco": {
   "base": 30,
   "name": "Draco",
   "rpm": 0,
   "reloadSeconds": 2.2,
   "magazine": 30,
   "mode": "semi",
   "switchRpm": 700,
   "fireSound": "",
   "reloadSound": "",
   "volume": 1.0
  },
  "draco_sw": {
   "base": 30,
   "name": "Draco (switch)",
   "rpm": 700,
   "reloadSeconds": 2.2,
   "magazine": 30,
   "mode": "auto",
   "fireSound": "",
   "reloadSound": "",
   "volume": 1.0
  },
  "ar15": {
   "base": 31,
   "name": "AR-15",
   "rpm": 0,
   "reloadSeconds": 2.0,
   "magazine": 30,
   "mode": "semi",
   "fireSound": "",
   "reloadSound": "",
   "volume": 1.0
  }
 }
}'''))
make('npcs.json', json.loads(r'''{
 "_help": [
  "NPC contacts and places for Realism Roleplay v6.2. Edit and save, then type 'config reload' in the terminal (or reload the page).",
  "Coordinates are GTA SA world X, Y, Z (the 'coords' terminal command shows yours; 'coords copy' copies them). Your placement plan gave landmark areas, so most points are approximate: stand where an NPC should be and paste your exact coords here.",
  "type: buyer (buys from drug dealers), supplier (sells product to drug dealers), gundealer (illegal gun dealer, always active), off (not spawned).",
  "model: optional ped model name (e.g. bmydrug, hmydrug, wmydrug, bmycr). heading: degrees.",
  "Buyers and suppliers only appear (with map icons) while you are on duty as a Drug Dealer. Gun dealers have no map icon on purpose: find them.",
  "gunStores: where the new gun store opens (Press E at the door). workplaces: the map icons each job shows while you are on duty. sprite = GTA SA radar icon number."
 ],
 "settings": {
  "interactionRadius": 3.0,
  "activationRadius": 65.0,
  "despawnRadius": 110.0,
  "buyerCooldownMinutes": 8,
  "buyerIcon": 52,
  "supplierIcon": 62
 },
 "products": [
  {
   "item": "weed",
   "name": "Bag of weed",
   "buy": 20,
   "sellMin": 38,
   "sellMax": 55
  },
  {
   "item": "pills",
   "name": "Baggie of pills",
   "buy": 35,
   "sellMin": 60,
   "sellMax": 90
  },
  {
   "item": "cocaine",
   "name": "Baggie of white powder",
   "buy": 70,
   "sellMin": 120,
   "sellMax": 175
  }
 ],
 "npcs": [
  {
   "id": "LS_GANTON_NEIGHBORHOOD_01",
   "type": "buyer",
   "x": 2501,
   "y": -1664,
   "z": 13.4,
   "heading": 0,
   "area": "Grove Street cul-de-sac (exact anchor from your file)"
  },
  {
   "id": "LS_GANTON_COURIER_01",
   "type": "buyer",
   "x": 2232,
   "y": -1728,
   "z": 13.5,
   "heading": 0,
   "area": "Ganton gym strip"
  },
  {
   "id": "LS_GANTON_STORY_01",
   "type": "gundealer",
   "x": 2248,
   "y": -1695,
   "z": 13.6,
   "heading": 0,
   "area": "alley behind the Ganton shops"
  },
  {
   "id": "LS_IDLEWOOD_MECHANIC_01",
   "type": "off",
   "x": 2062,
   "y": -1830,
   "z": 13.5,
   "heading": 0,
   "area": "Idlewood Pay n Spray (exact anchor from your file)"
  },
  {
   "id": "LS_IDLEWOOD_RESTAURANT_01",
   "type": "buyer",
   "x": 2110,
   "y": -1790,
   "z": 13.5,
   "heading": 0,
   "area": "Idlewood food strip"
  },
  {
   "id": "LS_IDLEWOOD_ALLEY_STORY_01",
   "type": "gundealer",
   "x": 2018,
   "y": -1705,
   "z": 13.5,
   "heading": 0,
   "area": "Idlewood alley"
  },
  {
   "id": "LS_WILLOWFIELD_TOW_01",
   "type": "off",
   "x": 2420,
   "y": -1980,
   "z": 13.5,
   "heading": 0,
   "area": "Willowfield"
  },
  {
   "id": "LS_WILLOWFIELD_PARTS_01",
   "type": "supplier",
   "x": 2445,
   "y": -2015,
   "z": 13.5,
   "heading": 0,
   "area": "Willowfield warehouses"
  },
  {
   "id": "LS_ELCORONA_DELIVERY_01",
   "type": "buyer",
   "x": 1820,
   "y": -2000,
   "z": 13.5,
   "heading": 0,
   "area": "El Corona"
  },
  {
   "id": "LS_MARKET_REPORTER_01",
   "type": "off",
   "x": 1030,
   "y": -1335,
   "z": 13.5,
   "heading": 0,
   "area": "Market"
  },
  {
   "id": "LS_DOWNTOWN_TAXI_01",
   "type": "off",
   "x": 1530,
   "y": -1320,
   "z": 14.0,
   "heading": 0,
   "area": "Downtown"
  },
  {
   "id": "LS_PERSHING_EVENT_01",
   "type": "buyer",
   "x": 1480,
   "y": -1700,
   "z": 14.0,
   "heading": 0,
   "area": "Pershing Square"
  },
  {
   "id": "RC_MONTGOMERY_GENERAL_01",
   "type": "buyer",
   "x": 1310,
   "y": 270,
   "z": 19.5,
   "heading": 0,
   "area": "Montgomery"
  },
  {
   "id": "RC_DILLIMORE_SERVICE_01",
   "type": "off",
   "x": 715,
   "y": -460,
   "z": 16.3,
   "heading": 0,
   "area": "Dillimore"
  },
  {
   "id": "RC_BLUEBERRY_FARM_01",
   "type": "supplier",
   "x": 255,
   "y": -55,
   "z": 1.6,
   "heading": 0,
   "area": "Blueberry"
  },
  {
   "id": "RC_PALOMINO_EVENT_01",
   "type": "buyer",
   "x": 2300,
   "y": 40,
   "z": 26.5,
   "heading": 0,
   "area": "Palomino Creek"
  },
  {
   "id": "RC_MONTGOMERY_STORY_01",
   "type": "gundealer",
   "x": 1380,
   "y": 200,
   "z": 19.5,
   "heading": 0,
   "area": "Montgomery outskirts"
  },
  {
   "id": "FC_FARM_DISPATCH_01",
   "type": "supplier",
   "x": -1060,
   "y": -1195,
   "z": 129.2,
   "heading": 0,
   "area": "Flint County farm"
  },
  {
   "id": "FC_FLINT_INTERSECTION_01",
   "type": "buyer",
   "x": -80,
   "y": -1165,
   "z": 2.3,
   "heading": 0,
   "area": "Flint Intersection gas station"
  },
  {
   "id": "FC_FALLOW_BRIDGE_01",
   "type": "off",
   "x": 595,
   "y": -375,
   "z": 16.0,
   "heading": 0,
   "area": "Fallow Bridge area"
  },
  {
   "id": "FC_FARM_STORY_01",
   "type": "gundealer",
   "x": -380,
   "y": -1440,
   "z": 25.7,
   "heading": 0,
   "area": "Flint County farmhouse"
  },
  {
   "id": "WH_MOUNT_CHILIAD_GUIDE_01",
   "type": "off",
   "x": -2085,
   "y": -2350,
   "z": 30.6,
   "heading": 0,
   "area": "Chiliad trail, Angel Pine side"
  },
  {
   "id": "WH_ANGEL_PINE_SERVICE_01",
   "type": "supplier",
   "x": -2100,
   "y": -2440,
   "z": 30.6,
   "heading": 0,
   "area": "Angel Pine"
  },
  {
   "id": "WH_ANGEL_PINE_MEDIC_01",
   "type": "off",
   "x": -2200,
   "y": -2300,
   "z": 30.6,
   "heading": 0,
   "area": "Angel Pine clinic"
  },
  {
   "id": "WH_MOUNT_CHILIAD_PHOTO_01",
   "type": "off",
   "x": -2320,
   "y": -1625,
   "z": 483.7,
   "heading": 0,
   "area": "Mount Chiliad summit"
  },
  {
   "id": "SF_DOHERTY_MECHANIC_01",
   "type": "off",
   "x": -2057.35,
   "y": 150.8,
   "z": 28.8,
   "heading": 0,
   "area": "Doherty garage (exact anchor from your file)"
  },
  {
   "id": "SF_DOHERTY_COURIER_01",
   "type": "buyer",
   "x": -2030,
   "y": 175,
   "z": 28.8,
   "heading": 0,
   "area": "Doherty"
  },
  {
   "id": "SF_DOHERTY_STORY_01",
   "type": "gundealer",
   "x": -2035,
   "y": 130,
   "z": 28.8,
   "heading": 0,
   "area": "Doherty lane"
  },
  {
   "id": "SF_GARCIA_TAXI_01",
   "type": "off",
   "x": -2250,
   "y": 10,
   "z": 35.3,
   "heading": 0,
   "area": "Garcia"
  },
  {
   "id": "SF_HASHBURY_EVENT_01",
   "type": "buyer",
   "x": -2470,
   "y": -130,
   "z": 25.6,
   "heading": 0,
   "area": "Hashbury"
  },
  {
   "id": "SF_JUNIPER_COURIER_01",
   "type": "buyer",
   "x": -2490,
   "y": 520,
   "z": 30.0,
   "heading": 0,
   "area": "Juniper Hill"
  },
  {
   "id": "SF_QUEENS_PHOTO_01",
   "type": "off",
   "x": -2430,
   "y": 250,
   "z": 35.0,
   "heading": 0,
   "area": "Queens"
  },
  {
   "id": "SF_BAYSIDE_FERRY_01",
   "type": "buyer",
   "x": -2470,
   "y": 2300,
   "z": 4.9,
   "heading": 0,
   "area": "Bayside"
  },
  {
   "id": "SF_BAYSIDE_MARINA_01",
   "type": "supplier",
   "x": -2280,
   "y": 2290,
   "z": 4.9,
   "heading": 0,
   "area": "Bayside Marina"
  },
  {
   "id": "SF_PANOPTICON_RURAL_01",
   "type": "off",
   "x": -560,
   "y": -170,
   "z": 78.0,
   "heading": 0,
   "area": "The Panopticon"
  },
  {
   "id": "TR_EL_QUEBRADOS_COURIER_01",
   "type": "buyer",
   "x": -1480,
   "y": 2610,
   "z": 55.8,
   "heading": 0,
   "area": "El Quebrados"
  },
  {
   "id": "TR_ARCO_DEL_OESTE_SERVICE_01",
   "type": "off",
   "x": -810,
   "y": 1540,
   "z": 26.9,
   "heading": 0,
   "area": "Las Barrancas / Arco del Oeste"
  },
  {
   "id": "TR_SHADY_CREEKS_STORY_01",
   "type": "gundealer",
   "x": -1430,
   "y": 2650,
   "z": 55.8,
   "heading": 0,
   "area": "Tierra Robada (move it to Shady Creeks if you prefer)"
  },
  {
   "id": "TR_DESERT_LOOKOUT_01",
   "type": "off",
   "x": -1300,
   "y": 2000,
   "z": 60.0,
   "heading": 0,
   "area": "Tierra Robada desert"
  },
  {
   "id": "BC_FORT_CARSON_SERVICE_01",
   "type": "off",
   "x": -90,
   "y": 1110,
   "z": 19.7,
   "heading": 0,
   "area": "Fort Carson"
  },
  {
   "id": "BC_FORT_CARSON_DELIVERY_01",
   "type": "buyer",
   "x": -175,
   "y": 1035,
   "z": 19.7,
   "heading": 0,
   "area": "Fort Carson shops"
  },
  {
   "id": "BC_LAS_BRUJAS_STORY_01",
   "type": "gundealer",
   "x": -370,
   "y": 2240,
   "z": 42.5,
   "heading": 0,
   "area": "Las Brujas"
  },
  {
   "id": "BC_VERDANT_MEADOWS_TECH_01",
   "type": "supplier",
   "x": 410,
   "y": 2530,
   "z": 16.5,
   "heading": 0,
   "area": "Verdant Meadows"
  },
  {
   "id": "BC_DESERT_RESCUE_01",
   "type": "off",
   "x": 620,
   "y": 1690,
   "z": 7.0,
   "heading": 0,
   "area": "Bone County gas station"
  },
  {
   "id": "LV_STRIP_HOSPITALITY_01",
   "type": "buyer",
   "x": 2040,
   "y": 1340,
   "z": 10.8,
   "heading": 0,
   "area": "The Strip"
  },
  {
   "id": "LV_ROCKSHORE_TAXI_01",
   "type": "off",
   "x": 2540,
   "y": 1050,
   "z": 10.8,
   "heading": 0,
   "area": "Rockshore"
  },
  {
   "id": "LV_REDSANDS_MECHANIC_01",
   "type": "off",
   "x": 1970,
   "y": 2160,
   "z": 10.8,
   "heading": 0,
   "area": "Redsands"
  },
  {
   "id": "LV_WHITEWOOD_EVENT_01",
   "type": "buyer",
   "x": 1030,
   "y": 2000,
   "z": 10.8,
   "heading": 0,
   "area": "Whitewood Estates"
  },
  {
   "id": "LV_PILGRIM_COURIER_01",
   "type": "buyer",
   "x": 2590,
   "y": 1480,
   "z": 10.8,
   "heading": 0,
   "area": "Pilgrim"
  },
  {
   "id": "LV_PRICKLE_PINE_SERVICE_01",
   "type": "supplier",
   "x": 1600,
   "y": 2780,
   "z": 10.8,
   "heading": 0,
   "area": "Prickle Pine"
  },
  {
   "id": "LV_MONTGOMERY_DESERT_01",
   "type": "buyer",
   "x": 1385,
   "y": 460,
   "z": 20.0,
   "heading": 0,
   "area": "Montgomery intersection gas station"
  },
  {
   "id": "LV_LAS_PAYASADAS_STORY_01",
   "type": "gundealer",
   "x": -230,
   "y": 2700,
   "z": 62.7,
   "heading": 0,
   "area": "Las Payasadas"
  }
 ],
 "gunStores": [
  [
   "Ammu-Nation Willowfield",
   2400.5,
   -1981.5,
   13.5
  ],
  [
   "Ammu-Nation Market",
   1368.4,
   -1279.8,
   13.5
  ],
  [
   "Ammu-Nation Angel Pine",
   -2093.6,
   -2464.3,
   30.6
  ],
  [
   "Ammu-Nation Palomino Creek",
   2333.5,
   61.6,
   26.7
  ],
  [
   "Ammu-Nation Ocean Flats",
   -2626.4,
   208.9,
   4.8
  ],
  [
   "Ammu-Nation Fort Carson",
   -315.6,
   829.9,
   14.2
  ],
  [
   "Ammu-Nation El Quebrados",
   -1508.9,
   2610.0,
   55.8
  ],
  [
   "Ammu-Nation Come-A-Lot",
   2159.5,
   943.2,
   10.8
  ],
  [
   "Ammu-Nation Old Venturas Strip",
   2538.6,
   2083.9,
   10.8
  ],
  [
   "Ammu-Nation Blueberry",
   243.2,
   -178.3,
   1.6
  ]
 ],
 "workplaces": {
  "police": {
   "sprite": 30,
   "places": [
    [
     "LSPD Pershing Square",
     1554,
     -1675,
     16
    ],
    [
     "SFPD Downtown",
     -1605,
     712,
     13
    ],
    [
     "LVPD Roca Escalante",
     2287,
     2431,
     10.8
    ]
   ]
  },
  "sheriff": {
   "sprite": 30,
   "places": [
    [
     "Sheriff Dillimore",
     627,
     -571,
     17
    ],
    [
     "Sheriff Fort Carson",
     -217,
     979,
     19.5
    ],
    [
     "Sheriff El Quebrados",
     -1390,
     2637,
     55.9
    ],
    [
     "Sheriff Angel Pine",
     -2161,
     -2385,
     30.6
    ]
   ]
  },
  "construction": {
   "sprite": 11,
   "places": [
    [
     "Ocean Docks yard",
     2770,
     -2420,
     13
    ],
    [
     "Doherty building site",
     -2068,
     230,
     31
    ]
   ]
  },
  "burgershot": {
   "sprite": 10,
   "places": [
    [
     "Burger Shot Marina",
     810,
     -1616,
     13
    ],
    [
     "Burger Shot Temple",
     1199,
     -918,
     43
    ],
    [
     "Burger Shot Garcia",
     -2336,
     -166,
     35
    ],
    [
     "Burger Shot Juniper Hollow",
     -2356,
     1008,
     50
    ]
   ]
  },
  "pizza": {
   "sprite": 29,
   "places": [
    [
     "Well Stacked Pizza Idlewood",
     2105,
     -1806,
     13
    ],
    [
     "Well Stacked Pizza Montgomery",
     1367,
     248,
     19.5
    ],
    [
     "Well Stacked Pizza Palomino Creek",
     2331,
     75,
     26.5
    ],
    [
     "Well Stacked Pizza Esplanade North",
     -1808,
     945,
     24.9
    ]
   ]
  },
  "clothes": {
   "sprite": 45,
   "places": [
    [
     "Binco Ganton",
     2244,
     -1663,
     15
    ],
    [
     "Binco Juniper Hill",
     -2374,
     910,
     45
    ],
    [
     "Binco Las Venturas",
     2102,
     2257,
     10.8
    ]
   ]
  }
 }
}'''))
open('public/custom/audio/weapons/PUT-SOUNDS-HERE.txt','w').write('Put gun sound files here (mp3, ogg or wav), then name them in custom/weapons.json: fireSound and reloadSound.\n')
CFG62EOF
    python3 - >> "$LOG" 2>&1 <<'CFG63EOF'
import json, os
p = 'public/custom/gangs.json'
if os.path.exists(p): print('v6.3: kept your custom/gangs.json')
else:
    json.dump(json.loads(r'''{
 "_readme": "Realism Roleplay gangs and territories (v6.3). Territories use the real San Andreas zone rectangles from zones/info.zon (x/y in game units). Edit owners, colors, ranks and prices here, then type: config reload. Faction HQ points marked hqVerified:false are the centre of their zone: stand at the real spot and type: gang hq here <factionId> to get exact coordinates.",
 "settings": {
  "enabled": true,
  "creationEnabled": true,
  "creationFee": 25000,
  "minNameLength": 3,
  "maxNameLength": 28,
  "abbrMin": 2,
  "abbrMax": 4,
  "maxMembers": 24,
  "recruitCost": 1500,
  "duesPerMemberHour": 25,
  "territoryNotifications": true,
  "mapOpacity": 0.35,
  "showUnclaimed": false,
  "claimFee": 5000,
  "claimSeconds": 120,
  "claimCooldownMinutes": 30,
  "maxTerritoriesBase": 1,
  "territoriesPerReputation": 250,
  "incomeCapHours": 8,
  "reputationDailyCap": 120,
  "relationCooldownMinutes": 10,
  "allianceMinReputation": 150,
  "allianceFee": 2500,
  "hqFee": 10000,
  "hqRadius": 4,
  "prospect": {
   "minutesInTerritory": 30
  },
  "storageSlots": 40
 },
 "ranks": [
  {
   "id": "boss",
   "name": "Boss / Founder",
   "permissions": [
    "settings",
    "ranks",
    "promote",
    "kick",
    "recruit",
    "finances",
    "withdraw",
    "deposit",
    "territory",
    "claim",
    "collect",
    "rivalry",
    "alliance",
    "hq",
    "storage_put",
    "storage_take",
    "vehicles",
    "events"
   ]
  },
  {
   "id": "cofounder",
   "name": "Co-Founder",
   "permissions": [
    "settings",
    "promote",
    "kick",
    "recruit",
    "finances",
    "withdraw",
    "deposit",
    "territory",
    "claim",
    "collect",
    "rivalry",
    "alliance",
    "hq",
    "storage_put",
    "storage_take",
    "vehicles",
    "events"
   ]
  },
  {
   "id": "underboss",
   "name": "Underboss",
   "permissions": [
    "promote",
    "kick",
    "recruit",
    "finances",
    "withdraw",
    "deposit",
    "territory",
    "claim",
    "collect",
    "storage_put",
    "storage_take",
    "vehicles",
    "events"
   ]
  },
  {
   "id": "shotcaller",
   "name": "Shot Caller",
   "permissions": [
    "recruit",
    "finances",
    "deposit",
    "territory",
    "claim",
    "collect",
    "storage_put",
    "storage_take",
    "vehicles",
    "events"
   ]
  },
  {
   "id": "og",
   "name": "OG / Senior Member",
   "permissions": [
    "finances",
    "deposit",
    "territory",
    "storage_put",
    "storage_take",
    "vehicles"
   ]
  },
  {
   "id": "enforcer",
   "name": "Enforcer",
   "permissions": [
    "deposit",
    "territory",
    "storage_put",
    "storage_take",
    "vehicles"
   ]
  },
  {
   "id": "member",
   "name": "Member",
   "permissions": [
    "deposit",
    "storage_put",
    "vehicles"
   ]
  },
  {
   "id": "prospect",
   "name": "Prospect",
   "permissions": [
    "deposit"
   ]
  }
 ],
 "factions": [
  {
   "id": "gsf",
   "name": "Grove Street Families",
   "abbr": "GSF",
   "color": "#46c800",
   "emblem": "G",
   "region": "Los Santos",
   "status": "active",
   "hq": [
    2495.2,
    -1686.9,
    13.5
   ],
   "hqVerified": true,
   "primaryTerritory": "gan",
   "secondaryTerritory": "ebe",
   "npcPopulation": "high",
   "reputation": 500,
   "rivals": [
    "ballas",
    "vagos"
   ],
   "allies": [
    "tdf"
   ],
   "patrolFrequency": "medium",
   "activitySchedule": "all day",
   "appearance": [
    "fam1",
    "fam2",
    "fam3"
   ],
   "joinable": true
  },
  {
   "id": "ballas",
   "name": "Ballas",
   "abbr": "BLS",
   "color": "#c800c8",
   "emblem": "B",
   "region": "Los Santos",
   "status": "active",
   "hq": [
    1969.0,
    -1526.0,
    null
   ],
   "hqVerified": false,
   "primaryTerritory": "iwd",
   "secondaryTerritory": "gln",
   "npcPopulation": "high",
   "reputation": 500,
   "rivals": [
    "gsf",
    "tdf"
   ],
   "allies": [
    "vagos"
   ],
   "patrolFrequency": "high",
   "activitySchedule": "all day",
   "appearance": [
    "ballas1",
    "ballas2",
    "ballas3"
   ],
   "joinable": true
  },
  {
   "id": "vagos",
   "name": "Los Santos Vagos",
   "abbr": "LSV",
   "color": "#ffc800",
   "emblem": "L",
   "region": "Los Santos",
   "status": "active",
   "hq": [
    2665.0,
    -1264.0,
    null
   ],
   "hqVerified": false,
   "primaryTerritory": "lfl",
   "secondaryTerritory": "chc",
   "npcPopulation": "high",
   "reputation": 500,
   "rivals": [
    "gsf",
    "aztecas"
   ],
   "allies": [
    "ballas"
   ],
   "patrolFrequency": "medium",
   "activitySchedule": "all day",
   "appearance": [
    "lsv1",
    "lsv2",
    "lsv3"
   ],
   "joinable": true
  },
  {
   "id": "aztecas",
   "name": "Varrios Los Aztecas",
   "abbr": "VLA",
   "color": "#00c8ff",
   "emblem": "V",
   "region": "Los Santos",
   "status": "active",
   "hq": [
    1892.0,
    -2016.0,
    null
   ],
   "hqVerified": false,
   "primaryTerritory": "elco",
   "secondaryTerritory": "lmex",
   "npcPopulation": "medium",
   "reputation": 500,
   "rivals": [
    "vagos"
   ],
   "allies": [],
   "patrolFrequency": "medium",
   "activitySchedule": "all day",
   "appearance": [
    "vla1",
    "vla2",
    "vla3"
   ],
   "joinable": true
  },
  {
   "id": "tdf",
   "name": "Temple Drive Families",
   "abbr": "TDF",
   "color": "#2e8b57",
   "emblem": "T",
   "region": "Los Santos",
   "status": "active",
   "hq": [
    1024.5,
    -1034.0,
    null
   ],
   "hqVerified": false,
   "primaryTerritory": "sun",
   "secondaryTerritory": "mkt",
   "npcPopulation": "medium",
   "reputation": 500,
   "rivals": [
    "ballas"
   ],
   "allies": [
    "gsf"
   ],
   "patrolFrequency": "low",
   "activitySchedule": "evenings",
   "appearance": [
    "fam1",
    "fam2"
   ],
   "joinable": true
  },
  {
   "id": "idlewood_locals",
   "name": "Idlewood Locals",
   "abbr": "IWL",
   "color": "#9a7b4f",
   "emblem": "I",
   "region": "Los Santos",
   "status": "neutral",
   "hq": null,
   "hqVerified": false,
   "primaryTerritory": null,
   "secondaryTerritory": null,
   "npcPopulation": "low",
   "reputation": 200,
   "rivals": [],
   "allies": [],
   "patrolFrequency": "low",
   "activitySchedule": "evenings",
   "appearance": [
    "bmyst",
    "wmyst"
   ],
   "joinable": false
  },
  {
   "id": "jefferson_hustlers",
   "name": "Jefferson Hustlers",
   "abbr": "JFH",
   "color": "#d4442a",
   "emblem": "J",
   "region": "Los Santos",
   "status": "active",
   "hq": [
    2169.0,
    -1291.5,
    null
   ],
   "hqVerified": false,
   "primaryTerritory": "jef",
   "secondaryTerritory": null,
   "npcPopulation": "medium",
   "reputation": 500,
   "rivals": [
    "ballas"
   ],
   "allies": [],
   "patrolFrequency": "medium",
   "activitySchedule": "nights",
   "appearance": [
    "bmydrug",
    "bmyst"
   ],
   "joinable": true
  },
  {
   "id": "east_ls_crew",
   "name": "East Los Santos Crew",
   "abbr": "ELC",
   "color": "#e07b20",
   "emblem": "E",
   "region": "Los Santos",
   "status": "active",
   "hq": [
    2522.0,
    -1294.5,
    null
   ],
   "hqVerified": false,
   "primaryTerritory": "els",
   "secondaryTerritory": null,
   "npcPopulation": "medium",
   "reputation": 500,
   "rivals": [
    "vagos"
   ],
   "allies": [],
   "patrolFrequency": "medium",
   "activitySchedule": "all day",
   "appearance": [
    "hmyst",
    "bmyst"
   ],
   "joinable": true
  },
  {
   "id": "pds_crew",
   "name": "Playa Del Seville Crew",
   "abbr": "PDS",
   "color": "#3aa0a0",
   "emblem": "P",
   "region": "Los Santos",
   "status": "active",
   "hq": [
    2831.5,
    -1990.0,
    null
   ],
   "hqVerified": false,
   "primaryTerritory": "pls",
   "secondaryTerritory": "ldoc",
   "npcPopulation": "medium",
   "reputation": 500,
   "rivals": [],
   "allies": [],
   "patrolFrequency": "low",
   "activitySchedule": "evenings",
   "appearance": [
    "bmyst",
    "wmyst"
   ],
   "joinable": true
  },
  {
   "id": "willowfield_org",
   "name": "Willowfield Organization",
   "abbr": "WFO",
   "color": "#8a8f99",
   "emblem": "W",
   "region": "Los Santos",
   "status": "active",
   "hq": [
    2433.0,
    -1956.0,
    null
   ],
   "hqVerified": false,
   "primaryTerritory": "lind",
   "secondaryTerritory": null,
   "npcPopulation": "medium",
   "reputation": 500,
   "rivals": [
    "aztecas"
   ],
   "allies": [],
   "patrolFrequency": "low",
   "activitySchedule": "nights",
   "appearance": [
    "bmycr",
    "hmycr"
   ],
   "joinable": true
  },
  {
   "id": "sf_rifa",
   "name": "San Fierro Rifa",
   "abbr": "SFR",
   "color": "#1f3fd6",
   "emblem": "S",
   "region": "San Fierro",
   "status": "active",
   "hq": [
    -2502.0,
    -84.0,
    null
   ],
   "hqVerified": false,
   "primaryTerritory": "hash",
   "secondaryTerritory": "juniho",
   "npcPopulation": "medium",
   "reputation": 500,
   "rivals": [
    "danang"
   ],
   "allies": [],
   "patrolFrequency": "medium",
   "activitySchedule": "all day",
   "appearance": [
    "sfr1",
    "sfr2",
    "sfr3"
   ],
   "joinable": true
  },
  {
   "id": "danang",
   "name": "Da Nang Boys",
   "abbr": "DNB",
   "color": "#ffdcbe",
   "emblem": "D",
   "region": "San Fierro",
   "status": "active",
   "hq": [
    -1519.0,
    414.0,
    null
   ],
   "hqVerified": false,
   "primaryTerritory": "easb",
   "secondaryTerritory": null,
   "npcPopulation": "medium",
   "reputation": 500,
   "rivals": [
    "sf_rifa",
    "chinatown"
   ],
   "allies": [],
   "patrolFrequency": "medium",
   "activitySchedule": "nights",
   "appearance": [
    "dnb1",
    "dnb2",
    "dnb3"
   ],
   "joinable": true
  },
  {
   "id": "doherty_crew",
   "name": "Doherty Street Crew",
   "abbr": "DSC",
   "color": "#b0b030",
   "emblem": "D",
   "region": "San Fierro",
   "status": "active",
   "hq": [
    -1984.0,
    21.0,
    null
   ],
   "hqVerified": false,
   "primaryTerritory": "doh",
   "secondaryTerritory": null,
   "npcPopulation": "low",
   "reputation": 500,
   "rivals": [],
   "allies": [],
   "patrolFrequency": "low",
   "activitySchedule": "evenings",
   "appearance": [
    "bmyst",
    "hmyst"
   ],
   "joinable": true
  },
  {
   "id": "easter_basin_org",
   "name": "Easter Basin Organization",
   "abbr": "EBO",
   "color": "#6f6f9f",
   "emblem": "E",
   "region": "San Fierro",
   "status": "neutral",
   "hq": [
    -1044.5,
    -673.0,
    null
   ],
   "hqVerified": false,
   "primaryTerritory": "ebay",
   "secondaryTerritory": null,
   "npcPopulation": "low",
   "reputation": 200,
   "rivals": [],
   "allies": [],
   "patrolFrequency": "low",
   "activitySchedule": "nights",
   "appearance": [
    "wmycr",
    "hmycr"
   ],
   "joinable": false
  },
  {
   "id": "garcia_crew",
   "name": "Garcia Neighborhood Crew",
   "abbr": "GNC",
   "color": "#9fd06f",
   "emblem": "G",
   "region": "San Fierro",
   "status": "active",
   "hq": [
    -2292.0,
    21.0,
    null
   ],
   "hqVerified": false,
   "primaryTerritory": "garc",
   "secondaryTerritory": null,
   "npcPopulation": "low",
   "reputation": 500,
   "rivals": [],
   "allies": [],
   "patrolFrequency": "low",
   "activitySchedule": "evenings",
   "appearance": [
    "hmyst",
    "wmyst"
   ],
   "joinable": true
  },
  {
   "id": "chinatown",
   "name": "Chinatown Syndicate",
   "abbr": "CTS",
   "color": "#f08cf0",
   "emblem": "C",
   "region": "San Fierro",
   "status": "active",
   "hq": [
    -2176.5,
    661.0,
    null
   ],
   "hqVerified": false,
   "primaryTerritory": "china",
   "secondaryTerritory": "fina",
   "npcPopulation": "medium",
   "reputation": 500,
   "rivals": [
    "danang"
   ],
   "allies": [],
   "patrolFrequency": "medium",
   "activitySchedule": "all day",
   "appearance": [
    "triada",
    "triadb",
    "triboss"
   ],
   "joinable": true
  },
  {
   "id": "lv_syndicate",
   "name": "Las Venturas Syndicate",
   "abbr": "LVS",
   "color": "#c8c8c8",
   "emblem": "L",
   "region": "Las Venturas",
   "status": "active",
   "hq": [
    2057.0,
    1283.0,
    null
   ],
   "hqVerified": false,
   "primaryTerritory": "strip",
   "secondaryTerritory": "ovs",
   "npcPopulation": "medium",
   "reputation": 500,
   "rivals": [],
   "allies": [],
   "patrolFrequency": "medium",
   "activitySchedule": "all day",
   "appearance": [
    "vmaff1",
    "vmaff2",
    "vmaff3"
   ],
   "joinable": true
  },
  {
   "id": "redsands_crew",
   "name": "The Redsands Crew",
   "abbr": "RSC",
   "color": "#c0392b",
   "emblem": "R",
   "region": "Las Venturas",
   "status": "active",
   "hq": [
    1962.0,
    2107.5,
    null
   ],
   "hqVerified": false,
   "primaryTerritory": "rede",
   "secondaryTerritory": "redw",
   "npcPopulation": "low",
   "reputation": 500,
   "rivals": [
    "rockshore_org"
   ],
   "allies": [],
   "patrolFrequency": "low",
   "activitySchedule": "nights",
   "appearance": [
    "bmyst",
    "wmyst"
   ],
   "joinable": true
  },
  {
   "id": "rockshore_org",
   "name": "Rockshore Organization",
   "abbr": "RSO",
   "color": "#2980b9",
   "emblem": "R",
   "region": "Las Venturas",
   "status": "active",
   "hq": [
    2719.5,
    810.0,
    null
   ],
   "hqVerified": false,
   "primaryTerritory": "rse",
   "secondaryTerritory": "rsw",
   "npcPopulation": "low",
   "reputation": 500,
   "rivals": [
    "redsands_crew"
   ],
   "allies": [],
   "patrolFrequency": "low",
   "activitySchedule": "nights",
   "appearance": [
    "wmycr",
    "bmycr"
   ],
   "joinable": true
  },
  {
   "id": "whitewood_crew",
   "name": "Whitewood Estates Crew",
   "abbr": "WEC",
   "color": "#7f8c4d",
   "emblem": "W",
   "region": "Las Venturas",
   "status": "active",
   "hq": [
    990.5,
    2116.5,
    null
   ],
   "hqVerified": false,
   "primaryTerritory": "wwe",
   "secondaryTerritory": null,
   "npcPopulation": "low",
   "reputation": 500,
   "rivals": [],
   "allies": [],
   "patrolFrequency": "low",
   "activitySchedule": "evenings",
   "appearance": [
    "hmyst",
    "bmyst"
   ],
   "joinable": true
  },
  {
   "id": "calton_org",
   "name": "Calton Heights Organization",
   "abbr": "CHO",
   "color": "#5d6d7e",
   "emblem": "C",
   "region": "San Fierro",
   "status": "neutral",
   "hq": [
    -2128.0,
    1051.5,
    null
   ],
   "hqVerified": false,
   "primaryTerritory": "calt",
   "secondaryTerritory": null,
   "npcPopulation": "low",
   "reputation": 200,
   "rivals": [],
   "allies": [],
   "patrolFrequency": "low",
   "activitySchedule": "nights",
   "appearance": [
    "wmycr"
   ],
   "joinable": false
  },
  {
   "id": "red_county_crew",
   "name": "Red County Crew",
   "abbr": "RCC",
   "color": "#a04000",
   "emblem": "R",
   "region": "Red County",
   "status": "active",
   "hq": [
    2368.5,
    39.5,
    null
   ],
   "hqVerified": false,
   "primaryTerritory": "palo",
   "secondaryTerritory": "dilli",
   "npcPopulation": "low",
   "reputation": 500,
   "rivals": [],
   "allies": [],
   "patrolFrequency": "low",
   "activitySchedule": "evenings",
   "appearance": [
    "cwmyhb1",
    "cwmyhb2"
   ],
   "joinable": true
  },
  {
   "id": "flint_outlaws",
   "name": "Flint County Outlaws",
   "abbr": "FCO",
   "color": "#6e5a3a",
   "emblem": "F",
   "region": "Flint County",
   "status": "active",
   "hq": [
    -991.5,
    -1729.0,
    null
   ],
   "hqVerified": false,
   "primaryTerritory": "leafy",
   "secondaryTerritory": null,
   "npcPopulation": "low",
   "reputation": 500,
   "rivals": [],
   "allies": [],
   "patrolFrequency": "low",
   "activitySchedule": "nights",
   "appearance": [
    "cwmohb1",
    "cwmohb2"
   ],
   "joinable": true
  },
  {
   "id": "whetstone_crew",
   "name": "Whetstone Hill Crew",
   "abbr": "WHC",
   "color": "#4b6b3a",
   "emblem": "W",
   "region": "Whetstone",
   "status": "active",
   "hq": [
    -2144.5,
    -2398.0,
    null
   ],
   "hqVerified": false,
   "primaryTerritory": "angpi",
   "secondaryTerritory": null,
   "npcPopulation": "low",
   "reputation": 500,
   "rivals": [],
   "allies": [],
   "patrolFrequency": "low",
   "activitySchedule": "evenings",
   "appearance": [
    "cwmyhb1",
    "cwmohb1"
   ],
   "joinable": true
  },
  {
   "id": "robada_org",
   "name": "Tierra Robada Organization",
   "abbr": "TRO",
   "color": "#b5893a",
   "emblem": "T",
   "region": "Tierra Robada",
   "status": "active",
   "hq": [
    -1508.5,
    2638.5,
    null
   ],
   "hqVerified": false,
   "primaryTerritory": "elque",
   "secondaryTerritory": "barra",
   "npcPopulation": "low",
   "reputation": 500,
   "rivals": [
    "bone_outlaws"
   ],
   "allies": [],
   "patrolFrequency": "low",
   "activitySchedule": "nights",
   "appearance": [
    "dnmylc",
    "dwmylc1"
   ],
   "joinable": true
  },
  {
   "id": "bone_outlaws",
   "name": "Bone County Outlaws",
   "abbr": "BCO",
   "color": "#7a2e2e",
   "emblem": "B",
   "region": "Bone County",
   "status": "active",
   "hq": [
    -126.0,
    1023.0,
    null
   ],
   "hqVerified": false,
   "primaryTerritory": "carso",
   "secondaryTerritory": "mead",
   "npcPopulation": "low",
   "reputation": 500,
   "rivals": [
    "robada_org"
   ],
   "allies": [],
   "patrolFrequency": "low",
   "activitySchedule": "nights",
   "appearance": [
    "dwmylc1",
    "dwmylc2",
    "bikera"
   ],
   "joinable": true
  }
 ],
 "territories": [
  {
   "id": "gan",
   "name": "Ganton",
   "zone": "GAN",
   "owner": "gsf",
   "status": "npc",
   "role": "primary",
   "incomePerHour": 200,
   "rects": [
    [
     2223,
     -1853,
     2633,
     -1722
    ],
    [
     2223,
     -1722,
     2633,
     -1629
    ]
   ]
  },
  {
   "id": "ebe",
   "name": "East Beach",
   "zone": "EBE",
   "owner": "gsf",
   "status": "npc",
   "role": "secondary",
   "incomePerHour": 200,
   "rects": [
    [
     2633,
     -1853,
     2959,
     -1668
    ],
    [
     2633,
     -1668,
     2748,
     -1393
    ],
    [
     2748,
     -1668,
     2959,
     -1499
    ],
    [
     2748,
     -1499,
     2959,
     -1120
    ]
   ]
  },
  {
   "id": "iwd",
   "name": "Idlewood",
   "zone": "IWD",
   "owner": "ballas",
   "status": "npc",
   "role": "primary",
   "incomePerHour": 200,
   "rects": [
    [
     1813,
     -1853,
     1972,
     -1742
    ],
    [
     1813,
     -1742,
     1952,
     -1602
    ],
    [
     1952,
     -1742,
     2125,
     -1602
    ],
    [
     1813,
     -1602,
     2125,
     -1450
    ],
    [
     2125,
     -1742,
     2223,
     -1494
    ],
    [
     1972,
     -1853,
     2223,
     -1742
    ]
   ]
  },
  {
   "id": "gln",
   "name": "Glen Park",
   "zone": "GLN",
   "owner": "ballas",
   "status": "npc",
   "role": "secondary",
   "incomePerHour": 200,
   "rects": [
    [
     1813,
     -1450,
     1997,
     -1351
    ],
    [
     1813,
     -1101,
     1994,
     -973
    ],
    [
     1813,
     -1351,
     2057,
     -1101
    ]
   ]
  },
  {
   "id": "lfl",
   "name": "Los Flores",
   "zone": "LFL",
   "owner": "vagos",
   "status": "npc",
   "role": "primary",
   "incomePerHour": 200,
   "rects": [
    [
     2582,
     -1454,
     2633,
     -1393
    ],
    [
     2582,
     -1393,
     2748,
     -1135
    ]
   ]
  },
  {
   "id": "chc",
   "name": "Las Colinas",
   "zone": "CHC",
   "owner": "vagos",
   "status": "npc",
   "role": "secondary",
   "incomePerHour": 200,
   "rects": [
    [
     1994,
     -1101,
     2057,
     -921
    ],
    [
     2057,
     -1126,
     2127,
     -921
    ],
    [
     2185,
     -1155,
     2281,
     -934
    ],
    [
     2127,
     -1126,
     2185,
     -934
    ],
    [
     2748,
     -1120,
     2959,
     -945
    ],
    [
     2633,
     -1135,
     2748,
     -945
    ],
    [
     2281,
     -1135,
     2633,
     -945
    ]
   ]
  },
  {
   "id": "elco",
   "name": "El Corona",
   "zone": "ELCO",
   "owner": "aztecas",
   "status": "npc",
   "role": "primary",
   "incomePerHour": 200,
   "rects": [
    [
     1813,
     -2179,
     1971,
     -1853
    ],
    [
     1693,
     -2179,
     1813,
     -1842
    ]
   ]
  },
  {
   "id": "lmex",
   "name": "Little Mexico",
   "zone": "LMEX",
   "owner": "aztecas",
   "status": "npc",
   "role": "secondary",
   "incomePerHour": 200,
   "rects": [
    [
     1702,
     -1842,
     1813,
     -1722
    ],
    [
     1759,
     -1722,
     1813,
     -1578
    ]
   ]
  },
  {
   "id": "sun",
   "name": "Temple",
   "zone": "SUN",
   "owner": "tdf",
   "status": "npc",
   "role": "primary",
   "incomePerHour": 200,
   "rects": [
    [
     1252,
     -1131,
     1378,
     -1026
    ],
    [
     1252,
     -1026,
     1391,
     -927
    ],
    [
     1252,
     -927,
     1357,
     -910
    ],
    [
     953,
     -1131,
     1096,
     -937
    ],
    [
     1096,
     -1131,
     1252,
     -1026
    ],
    [
     1096,
     -1026,
     1252,
     -910
    ]
   ]
  },
  {
   "id": "mkt",
   "name": "Market",
   "zone": "MKT",
   "owner": "tdf",
   "status": "npc",
   "role": "secondary",
   "incomePerHour": 200,
   "rects": [
    [
     787,
     -1416,
     1073,
     -1310
    ],
    [
     953,
     -1310,
     1073,
     -1131
    ],
    [
     1073,
     -1416,
     1371,
     -1131
    ],
    [
     927,
     -1578,
     1371,
     -1416
    ]
   ]
  },
  {
   "id": "jef",
   "name": "Jefferson",
   "zone": "JEF",
   "owner": "jefferson_hustlers",
   "status": "npc",
   "role": "primary",
   "incomePerHour": 200,
   "rects": [
    [
     1997,
     -1450,
     2057,
     -1351
    ],
    [
     2125,
     -1494,
     2266,
     -1450
    ],
    [
     2057,
     -1372,
     2281,
     -1211
    ],
    [
     2057,
     -1211,
     2185,
     -1126
    ],
    [
     2185,
     -1211,
     2281,
     -1155
    ],
    [
     2057,
     -1450,
     2266,
     -1372
    ]
   ]
  },
  {
   "id": "els",
   "name": "East Los Santos",
   "zone": "ELS",
   "owner": "east_ls_crew",
   "status": "npc",
   "role": "primary",
   "incomePerHour": 200,
   "rects": [
    [
     2421,
     -1629,
     2633,
     -1454
    ],
    [
     2223,
     -1629,
     2421,
     -1494
    ],
    [
     2266,
     -1494,
     2382,
     -1372
    ],
    [
     2382,
     -1494,
     2421,
     -1454
    ],
    [
     2281,
     -1372,
     2382,
     -1135
    ],
    [
     2382,
     -1454,
     2462,
     -1135
    ],
    [
     2462,
     -1454,
     2582,
     -1135
    ]
   ]
  },
  {
   "id": "pls",
   "name": "Playa del Seville",
   "zone": "PLS",
   "owner": "pds_crew",
   "status": "npc",
   "role": "primary",
   "incomePerHour": 200,
   "rects": [
    [
     2704,
     -2127,
     2959,
     -1853
    ]
   ]
  },
  {
   "id": "ldoc",
   "name": "Ocean Docks",
   "zone": "LDOC",
   "owner": "pds_crew",
   "status": "npc",
   "role": "secondary",
   "incomePerHour": 200,
   "rects": [
    [
     2374,
     -2697,
     2809,
     -2330
    ],
    [
     2202,
     -2418,
     2324,
     -2095
    ],
    [
     2324,
     -2302,
     2704,
     -2145
    ],
    [
     2089,
     -2394,
     2202,
     -2236
    ],
    [
     2202,
     -2731,
     2324,
     -2418
    ],
    [
     2704,
     -2302,
     2959,
     -2127
    ],
    [
     2324,
     -2145,
     2704,
     -2059
    ]
   ]
  },
  {
   "id": "lind",
   "name": "Willowfield",
   "zone": "LIND",
   "owner": "willowfield_org",
   "status": "npc",
   "role": "primary",
   "incomePerHour": 200,
   "rects": [
    [
     1971,
     -2179,
     2089,
     -1853
    ],
    [
     2089,
     -2236,
     2202,
     -1990
    ],
    [
     2089,
     -1990,
     2324,
     -1853
    ],
    [
     2202,
     -2095,
     2324,
     -1990
    ],
    [
     2542,
     -1941,
     2704,
     -1853
    ],
    [
     2324,
     -2059,
     2542,
     -1853
    ],
    [
     2542,
     -2059,
     2704,
     -1941
    ]
   ]
  },
  {
   "id": "hash",
   "name": "Hashbury",
   "zone": "HASH",
   "owner": "sf_rifa",
   "status": "npc",
   "role": "primary",
   "incomePerHour": 200,
   "rects": [
    [
     -2593,
     -223,
     -2411,
     55
    ]
   ]
  },
  {
   "id": "juniho",
   "name": "Juniper Hollow",
   "zone": "JUNIHO",
   "owner": "sf_rifa",
   "status": "npc",
   "role": "secondary",
   "incomePerHour": 200,
   "rects": [
    [
     -2533,
     968,
     -2274,
     1359
    ]
   ]
  },
  {
   "id": "easb",
   "name": "Easter Basin",
   "zone": "EASB",
   "owner": "danang",
   "status": "npc",
   "role": "primary",
   "incomePerHour": 200,
   "rects": [
    [
     -1795,
     250,
     -1243,
     578
    ],
    [
     -1795,
     -50,
     -1500,
     250
    ]
   ]
  },
  {
   "id": "doh",
   "name": "Doherty",
   "zone": "DOH",
   "owner": "doherty_crew",
   "status": "npc",
   "role": "primary",
   "incomePerHour": 200,
   "rects": [
    [
     -2270,
     -324,
     -1795,
     -223
    ],
    [
     -2173,
     -223,
     -1795,
     265
    ]
   ]
  },
  {
   "id": "ebay",
   "name": "Easter Bay Chemicals",
   "zone": "EBAY",
   "owner": "easter_basin_org",
   "status": "npc",
   "role": "primary",
   "incomePerHour": 200,
   "rects": [
    [
     -1133,
     -768,
     -956,
     -578
    ],
    [
     -1133,
     -787,
     -956,
     -768
    ]
   ]
  },
  {
   "id": "garc",
   "name": "Garcia",
   "zone": "GARC",
   "owner": "garcia_crew",
   "status": "npc",
   "role": "primary",
   "incomePerHour": 200,
   "rects": [
    [
     -2411,
     -223,
     -2173,
     265
    ],
    [
     -2395,
     -223,
     -2354,
     -205
    ]
   ]
  },
  {
   "id": "china",
   "name": "Chinatown",
   "zone": "CHINA",
   "owner": "chinatown",
   "status": "npc",
   "role": "primary",
   "incomePerHour": 200,
   "rects": [
    [
     -2274,
     578,
     -2079,
     744
    ]
   ]
  },
  {
   "id": "fina",
   "name": "Financial",
   "zone": "FINA",
   "owner": "chinatown",
   "status": "npc",
   "role": "secondary",
   "incomePerHour": 200,
   "rects": [
    [
     -1872,
     744,
     -1701,
     1176
    ]
   ]
  },
  {
   "id": "strip",
   "name": "The Strip",
   "zone": "STRIP",
   "owner": "lv_syndicate",
   "status": "npc",
   "role": "primary",
   "incomePerHour": 200,
   "rects": [
    [
     2027,
     863,
     2087,
     1703
    ],
    [
     2107,
     1863,
     2162,
     2203
    ],
    [
     2027,
     1783,
     2162,
     1863
    ],
    [
     2027,
     1703,
     2137,
     1783
    ]
   ]
  },
  {
   "id": "ovs",
   "name": "Old Venturas Strip",
   "zone": "OVS",
   "owner": "lv_syndicate",
   "status": "npc",
   "role": "secondary",
   "incomePerHour": 200,
   "rects": [
    [
     2162,
     2012,
     2685,
     2203
    ]
   ]
  },
  {
   "id": "rede",
   "name": "Redsands East",
   "zone": "REDE",
   "owner": "redsands_crew",
   "status": "npc",
   "role": "primary",
   "incomePerHour": 200,
   "rects": [
    [
     1817,
     2012,
     2107,
     2203
    ],
    [
     1817,
     2203,
     2012,
     2343
    ],
    [
     1848,
     2343,
     2012,
     2478
    ]
   ]
  },
  {
   "id": "redw",
   "name": "Redsands West",
   "zone": "REDW",
   "owner": "redsands_crew",
   "status": "npc",
   "role": "secondary",
   "incomePerHour": 200,
   "rects": [
    [
     1237,
     1883,
     1777,
     2143
    ],
    [
     1297,
     2143,
     1777,
     2243
    ],
    [
     1377,
     2243,
     1705,
     2433
    ],
    [
     1705,
     2243,
     1777,
     2343
    ]
   ]
  },
  {
   "id": "rse",
   "name": "Rockshore East",
   "zone": "RSE",
   "owner": "rockshore_org",
   "status": "npc",
   "role": "primary",
   "incomePerHour": 200,
   "rects": [
    [
     2537,
     677,
     2902,
     943
    ]
   ]
  },
  {
   "id": "rsw",
   "name": "Rockshore West",
   "zone": "RSW",
   "owner": "rockshore_org",
   "status": "npc",
   "role": "secondary",
   "incomePerHour": 200,
   "rects": [
    [
     1997,
     596,
     2377,
     823
    ],
    [
     2377,
     596,
     2537,
     789
    ]
   ]
  },
  {
   "id": "wwe",
   "name": "Whitewood Estates",
   "zone": "WWE",
   "owner": "whitewood_crew",
   "status": "npc",
   "role": "primary",
   "incomePerHour": 200,
   "rects": [
    [
     883,
     1726,
     1098,
     2507
    ],
    [
     1098,
     1726,
     1197,
     2243
    ]
   ]
  },
  {
   "id": "calt",
   "name": "Calton Heights",
   "zone": "CALT",
   "owner": "calton_org",
   "status": "npc",
   "role": "primary",
   "incomePerHour": 200,
   "rects": [
    [
     -2274,
     744,
     -1982,
     1359
    ]
   ]
  },
  {
   "id": "palo",
   "name": "Palomino Creek",
   "zone": "PALO",
   "owner": "red_county_crew",
   "status": "npc",
   "role": "primary",
   "incomePerHour": 200,
   "rects": [
    [
     2160,
     -149,
     2577,
     228
    ]
   ]
  },
  {
   "id": "dilli",
   "name": "Dillimore",
   "zone": "DILLI",
   "owner": "red_county_crew",
   "status": "npc",
   "role": "secondary",
   "incomePerHour": 200,
   "rects": [
    [
     581,
     -675,
     861,
     -405
    ]
   ]
  },
  {
   "id": "leafy",
   "name": "Leafy Hollow",
   "zone": "LEAFY",
   "owner": "flint_outlaws",
   "status": "npc",
   "role": "primary",
   "incomePerHour": 200,
   "rects": [
    [
     -1167,
     -1856,
     -816,
     -1602
    ]
   ]
  },
  {
   "id": "angpi",
   "name": "Angel Pine",
   "zone": "ANGPI",
   "owner": "whetstone_crew",
   "status": "npc",
   "role": "primary",
   "incomePerHour": 200,
   "rects": [
    [
     -2325,
     -2584,
     -1964,
     -2212
    ]
   ]
  },
  {
   "id": "elque",
   "name": "El Quebrados",
   "zone": "ELQUE",
   "owner": "robada_org",
   "status": "npc",
   "role": "primary",
   "incomePerHour": 200,
   "rects": [
    [
     -1645,
     2499,
     -1372,
     2778
    ]
   ]
  },
  {
   "id": "barra",
   "name": "Las Barrancas",
   "zone": "BARRA",
   "owner": "robada_org",
   "status": "npc",
   "role": "secondary",
   "incomePerHour": 200,
   "rects": [
    [
     -926,
     1399,
     -719,
     1635
    ]
   ]
  },
  {
   "id": "carso",
   "name": "Fort Carson",
   "zone": "CARSO",
   "owner": "bone_outlaws",
   "status": "npc",
   "role": "primary",
   "incomePerHour": 200,
   "rects": [
    [
     -376,
     826,
     124,
     1220
    ]
   ]
  },
  {
   "id": "mead",
   "name": "Verdant Meadows",
   "zone": "MEAD",
   "owner": "bone_outlaws",
   "status": "npc",
   "role": "secondary",
   "incomePerHour": 200,
   "rects": [
    [
     37,
     2337,
     436,
     2678
    ]
   ]
  },
  {
   "id": "vero",
   "name": "Verona Beach",
   "zone": "VERO",
   "owner": null,
   "status": "unclaimed",
   "role": "open",
   "incomePerHour": 150,
   "rects": [
    [
     648,
     -2173,
     930,
     -1804
    ],
    [
     930,
     -2007,
     1073,
     -1804
    ],
    [
     851,
     -1804,
     1046,
     -1578
    ],
    [
     1162,
     -1722,
     1324,
     -1578
    ],
    [
     1046,
     -1722,
     1162,
     -1578
    ]
   ]
  },
  {
   "id": "smb",
   "name": "Santa Maria Beach",
   "zone": "SMB",
   "owner": null,
   "status": "unclaimed",
   "role": "open",
   "incomePerHour": 150,
   "rects": [
    [
     343,
     -2173,
     648,
     -1685
    ],
    [
     73,
     -2173,
     343,
     -1685
    ]
   ]
  },
  {
   "id": "mar",
   "name": "Marina",
   "zone": "MAR",
   "owner": null,
   "status": "unclaimed",
   "role": "open",
   "incomePerHour": 150,
   "rects": [
    [
     648,
     -1804,
     851,
     -1578
    ],
    [
     648,
     -1578,
     808,
     -1416
    ],
    [
     808,
     -1578,
     927,
     -1416
    ]
   ]
  },
  {
   "id": "com",
   "name": "Commerce",
   "zone": "COM",
   "owner": null,
   "status": "unclaimed",
   "role": "open",
   "incomePerHour": 150,
   "rects": [
    [
     1324,
     -1842,
     1702,
     -1722
    ],
    [
     1324,
     -1722,
     1441,
     -1578
    ],
    [
     1371,
     -1578,
     1464,
     -1385
    ],
    [
     1464,
     -1578,
     1668,
     -1431
    ],
    [
     1584,
     -1722,
     1759,
     -1578
    ],
    [
     1668,
     -1578,
     1813,
     -1431
    ]
   ]
  },
  {
   "id": "per1",
   "name": "Pershing Square",
   "zone": "PER1",
   "owner": null,
   "status": "unclaimed",
   "role": "open",
   "incomePerHour": 150,
   "rects": [
    [
     1441,
     -1722,
     1584,
     -1578
    ]
   ]
  },
  {
   "id": "ldt",
   "name": "Downtown Los Santos",
   "zone": "LDT",
   "owner": null,
   "status": "unclaimed",
   "role": "open",
   "incomePerHour": 150,
   "rects": [
    [
     1464,
     -1431,
     1725,
     -1291
    ],
    [
     1725,
     -1431,
     1813,
     -1251
    ],
    [
     1464,
     -1291,
     1725,
     -1151
    ],
    [
     1371,
     -1385,
     1464,
     -1171
    ],
    [
     1725,
     -1251,
     1813,
     -1151
    ],
    [
     1371,
     -1171,
     1464,
     -1131
    ],
    [
     1378,
     -1131,
     1464,
     -1026
    ],
    [
     1391,
     -1026,
     1464,
     -927
    ],
    [
     1508,
     -1385,
     1583,
     -1325
    ]
   ]
  },
  {
   "id": "rih",
   "name": "Richman",
   "zone": "RIH",
   "owner": null,
   "status": "unclaimed",
   "role": "open",
   "incomePerHour": 150,
   "rects": [
    [
     648,
     -1118,
     787,
     -955
    ],
    [
     648,
     -955,
     769,
     -861
    ],
    [
     225,
     -1370,
     335,
     -1292
    ],
    [
     225,
     -1292,
     466,
     -1235
    ],
    [
     73,
     -1405,
     225,
     -1235
    ],
    [
     73,
     -1235,
     321,
     -1008
    ],
    [
     321,
     -1235,
     648,
     -1044
    ],
    [
     321,
     -1044,
     648,
     -861
    ],
    [
     321,
     -861,
     688,
     -768
    ],
    [
     321,
     -768,
     701,
     -675
    ]
   ]
  },
  {
   "id": "rod",
   "name": "Rodeo",
   "zone": "ROD",
   "owner": null,
   "status": "unclaimed",
   "role": "open",
   "incomePerHour": 150,
   "rects": [
    [
     73,
     -1685,
     225,
     -1544
    ],
    [
     73,
     -1544,
     225,
     -1405
    ],
    [
     225,
     -1685,
     313,
     -1502
    ],
    [
     225,
     -1502,
     335,
     -1370
    ],
    [
     335,
     -1502,
     423,
     -1406
    ],
    [
     313,
     -1685,
     423,
     -1502
    ],
    [
     423,
     -1685,
     558,
     -1570
    ],
    [
     558,
     -1685,
     648,
     -1385
    ],
    [
     466,
     -1570,
     558,
     -1385
    ],
    [
     423,
     -1570,
     466,
     -1406
    ],
    [
     466,
     -1385,
     648,
     -1235
    ],
    [
     335,
     -1406,
     466,
     -1292
    ]
   ]
  },
  {
   "id": "vin",
   "name": "Vinewood",
   "zone": "VIN",
   "owner": null,
   "status": "unclaimed",
   "role": "open",
   "incomePerHour": 150,
   "rects": [
    [
     787,
     -1310,
     953,
     -1131
    ],
    [
     787,
     -1131,
     953,
     -955
    ],
    [
     648,
     -1227,
     787,
     -1118
    ],
    [
     648,
     -1416,
     787,
     -1227
    ]
   ]
  },
  {
   "id": "mul",
   "name": "Mulholland",
   "zone": "MUL",
   "owner": null,
   "status": "unclaimed",
   "role": "open",
   "incomePerHour": 150,
   "rects": [
    [
     1414,
     -768,
     1668,
     -452
    ],
    [
     1281,
     -452,
     1641,
     -291
    ],
    [
     1269,
     -768,
     1414,
     -452
    ],
    [
     1357,
     -927,
     1464,
     -768
    ],
    [
     1318,
     -910,
     1357,
     -768
    ],
    [
     1169,
     -910,
     1318,
     -768
    ],
    [
     769,
     -955,
     953,
     -861
    ],
    [
     688,
     -861,
     912,
     -768
    ],
    [
     738,
     -768,
     1142,
     -675
    ],
    [
     1096,
     -910,
     1169,
     -768
    ],
    [
     953,
     -937,
     1096,
     -861
    ],
    [
     912,
     -861,
     1096,
     -768
    ],
    [
     861,
     -675,
     1157,
     -601
    ]
   ]
  },
  {
   "id": "sfdwt",
   "name": "Downtown",
   "zone": "SFDWT",
   "owner": null,
   "status": "unclaimed",
   "role": "open",
   "incomePerHour": 150,
   "rects": [
    [
     -1982,
     744,
     -1872,
     1274
    ],
    [
     -1872,
     1176,
     -1620,
     1274
    ],
    [
     -1700,
     744,
     -1580,
     1177
    ],
    [
     -1580,
     744,
     -1500,
     1026
    ],
    [
     -2079,
     578,
     -1500,
     744
    ],
    [
     -1993,
     265,
     -1795,
     578
    ]
   ]
  },
  {
   "id": "civi",
   "name": "Santa Flora",
   "zone": "CIVI",
   "owner": null,
   "status": "unclaimed",
   "role": "open",
   "incomePerHour": 150,
   "rects": [
    [
     -2741,
     458,
     -2533,
     793
    ]
   ]
  },
  {
   "id": "oceaf",
   "name": "Ocean Flats",
   "zone": "OCEAF",
   "owner": null,
   "status": "unclaimed",
   "role": "open",
   "incomePerHour": 150,
   "rects": [
    [
     -2994,
     277,
     -2868,
     458
    ],
    [
     -2994,
     -223,
     -2593,
     277
    ],
    [
     -2994,
     -430,
     -2832,
     -223
    ]
   ]
  },
  {
   "id": "bayv",
   "name": "Palisades",
   "zone": "BAYV",
   "owner": null,
   "status": "unclaimed",
   "role": "open",
   "incomePerHour": 150,
   "rects": [
    [
     -2994,
     458,
     -2741,
     1340
    ]
   ]
  },
  {
   "id": "para",
   "name": "Paradiso",
   "zone": "PARA",
   "owner": null,
   "status": "unclaimed",
   "role": "open",
   "incomePerHour": 150,
   "rects": [
    [
     -2741,
     793,
     -2533,
     1268
    ]
   ]
  },
  {
   "id": "thea",
   "name": "King's",
   "zone": "THEA",
   "owner": null,
   "status": "unclaimed",
   "role": "open",
   "incomePerHour": 150,
   "rects": [
    [
     -2329,
     458,
     -1993,
     578
    ],
    [
     -2411,
     265,
     -1993,
     374
    ],
    [
     -2254,
     374,
     -1993,
     458
    ]
   ]
  },
  {
   "id": "westp",
   "name": "Queens",
   "zone": "WESTP",
   "owner": null,
   "status": "unclaimed",
   "role": "open",
   "incomePerHour": 150,
   "rects": [
    [
     -2533,
     458,
     -2329,
     578
    ],
    [
     -2593,
     55,
     -2411,
     458
    ],
    [
     -2411,
     374,
     -2254,
     458
    ]
   ]
  },
  {
   "id": "junihi",
   "name": "Juniper Hill",
   "zone": "JUNIHI",
   "owner": null,
   "status": "unclaimed",
   "role": "open",
   "incomePerHour": 150,
   "rects": [
    [
     -2533,
     578,
     -2274,
     968
    ]
   ]
  },
  {
   "id": "lds",
   "name": "Linden Side",
   "zone": "LDS",
   "owner": null,
   "status": "unclaimed",
   "role": "open",
   "incomePerHour": 150,
   "rects": [
    [
     2750,
     943,
     2923,
     1199
    ]
   ]
  },
  {
   "id": "octan",
   "name": "Octane Springs",
   "zone": "OCTAN",
   "owner": null,
   "status": "unclaimed",
   "role": "open",
   "incomePerHour": 150,
   "rects": [
    [
     339,
     1229,
     664,
     1655
    ]
   ]
  },
  {
   "id": "prp",
   "name": "Prickle Pine",
   "zone": "PRP",
   "owner": null,
   "status": "unclaimed",
   "role": "open",
   "incomePerHour": 150,
   "rects": [
    [
     1535,
     2583,
     1848,
     2863
    ],
    [
     1117,
     2507,
     1535,
     2723
    ],
    [
     1848,
     2553,
     1939,
     2863
    ],
    [
     1939,
     2624,
     2121,
     2862
    ]
   ]
  },
  {
   "id": "creek",
   "name": "Shady Creeks",
   "zone": "CREEK",
   "owner": null,
   "status": "unclaimed",
   "role": "open",
   "incomePerHour": 150,
   "rects": [
    [
     -1821,
     -2644,
     -1227,
     -1772
    ],
    [
     -2030,
     -2175,
     -1821,
     -1772
    ]
   ]
  },
  {
   "id": "roce",
   "name": "Roca Escalante",
   "zone": "ROCE",
   "owner": null,
   "status": "unclaimed",
   "role": "open",
   "incomePerHour": 150,
   "rects": [
    [
     2237,
     2203,
     2536,
     2543
    ],
    [
     2536,
     2203,
     2625,
     2443
    ]
   ]
  },
  {
   "id": "ring",
   "name": "The Clown's Pocket",
   "zone": "RING",
   "owner": null,
   "status": "unclaimed",
   "role": "open",
   "incomePerHour": 150,
   "rects": [
    [
     2162,
     1783,
     2437,
     1883
    ]
   ]
  },
  {
   "id": "visa",
   "name": "The Visage",
   "zone": "VISA",
   "owner": null,
   "status": "unclaimed",
   "role": "open",
   "incomePerHour": 150,
   "rects": [
    [
     1817,
     1863,
     2107,
     2012
    ],
    [
     1817,
     1703,
     2027,
     1863
    ]
   ]
  },
  {
   "id": "mont",
   "name": "Montgomery",
   "zone": "MONT",
   "owner": null,
   "status": "unclaimed",
   "role": "open",
   "incomePerHour": 150,
   "rects": [
    [
     1120,
     120,
     1451,
     493
    ],
    [
     1451,
     347,
     1582,
     421
    ]
   ]
  },
  {
   "id": "blueb",
   "name": "Blueberry",
   "zone": "BLUEB",
   "owner": null,
   "status": "unclaimed",
   "role": "open",
   "incomePerHour": 150,
   "rects": [
    [
     105,
     -220,
     350,
     152
    ],
    [
     20,
     -404,
     350,
     -220
    ]
   ]
  },
  {
   "id": "fern",
   "name": "Fern Ridge",
   "zone": "FERN",
   "owner": null,
   "status": "unclaimed",
   "role": "open",
   "incomePerHour": 150,
   "rects": [
    [
     508,
     -139,
     1307,
     120
    ]
   ]
  }
 ]
}'''), open(p, 'w'), indent=1); print('v6.3: created custom/gangs.json')
os.makedirs('supabase', exist_ok=True)
open('supabase/rr-gangs-schema.sql', 'w').write(r'''-- Realism Roleplay v6.3: gang and underground economy tables for a FUTURE online mode (Supabase / Postgres).
-- The game runs offline today and does not use these tables yet. Run this in the Supabase SQL editor when you
-- add online play. Players can READ what they are allowed to see; every WRITE that moves money, items, ranks or
-- territory goes through the SECURITY DEFINER functions at the bottom (server-side checks), never straight from
-- the browser. Assumes Supabase Auth: auth.uid() is the player's id.

create table if not exists gangs (
  id uuid primary key default gen_random_uuid(),
  name text not null, abbreviation text not null,
  description text default '', color text not null default '#f28c28', emblem text default '★',
  clothing_colors text[] default '{}', preferred_territory text, is_public boolean default true,
  requirements text default '', intro_message text default '',
  hq jsonb, leader_id uuid not null references auth.users(id),
  reputation integer not null default 0 check (reputation >= 0),
  balance bigint not null default 0 check (balance >= 0),
  ranks jsonb, created_at timestamptz not null default now()
);
create unique index if not exists gangs_name_uq on gangs (lower(name));
create unique index if not exists gangs_abbr_uq on gangs (lower(abbreviation));

create table if not exists gang_members (
  id uuid primary key default gen_random_uuid(),
  gang_id uuid not null references gangs(id) on delete cascade,
  player_id uuid not null references auth.users(id),
  rank text not null default 'prospect', joined_at timestamptz not null default now(),
  unique (player_id)                       -- one gang per player
);

create table if not exists gang_territories (
  id uuid primary key default gen_random_uuid(),
  territory_id text not null unique,        -- matches "id" in custom/gangs.json (San Andreas zone label)
  gang_id uuid references gangs(id) on delete set null,
  faction_id text,                          -- NPC faction id from custom/gangs.json when NPC controlled
  previous_owner text, influence integer not null default 0,
  ownership_status text not null default 'unclaimed' check (ownership_status in ('unclaimed','npc','player','contested','neutral','restricted')),
  updated_at timestamptz not null default now()
);

create table if not exists gang_events (
  id uuid primary key default gen_random_uuid(),
  gang_id uuid references gangs(id) on delete cascade,
  event_type text not null, location jsonb,
  status text not null default 'scheduled' check (status in ('scheduled','active','paused','completed','cancelled')),
  details jsonb default '{}', created_at timestamptz not null default now()
);

create table if not exists gang_ledger (       -- gang money and activity history (audit log)
  id bigint generated always as identity primary key,
  gang_id uuid not null references gangs(id) on delete cascade,
  actor_id uuid references auth.users(id), kind text not null, amount bigint not null default 0,
  note text default '', created_at timestamptz not null default now()
);

create table if not exists gang_storage (
  gang_id uuid not null references gangs(id) on delete cascade,
  item_id text not null, quantity integer not null check (quantity > 0), meta jsonb default '{}',
  primary key (gang_id, item_id)
);

create table if not exists underground_dealers (
  id text primary key, dealer_type text not null, location_id text,
  inventory jsonb not null default '[]', enabled boolean not null default true, restocked_at timestamptz
);

create table if not exists underground_transactions (
  id bigint generated always as identity primary key,
  player_id uuid not null references auth.users(id), dealer_id text references underground_dealers(id),
  item_id text not null, quantity integer not null check (quantity > 0), amount bigint not null,
  transaction_type text not null, created_at timestamptz not null default now()
);

create table if not exists player_substance_status (
  player_id uuid primary key references auth.users(id),
  dependency_data jsonb not null default '{}', current_status jsonb not null default '{}',
  updated_at timestamptz not null default now()
);

create table if not exists underground_businesses (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references auth.users(id), business_name text not null,
  inventory jsonb not null default '[]', balance bigint not null default 0 check (balance >= 0),
  location_id text, created_at timestamptz not null default now()
);

create table if not exists player_wallets (     -- server-side cash, so money can't be edited in the browser
  player_id uuid primary key references auth.users(id), cash bigint not null default 0 check (cash >= 0),
  updated_at timestamptz not null default now()
);

-- ---------- Row Level Security ----------
alter table player_wallets enable row level security;
alter table gangs enable row level security;
alter table gang_members enable row level security;
alter table gang_territories enable row level security;
alter table gang_events enable row level security;
alter table gang_ledger enable row level security;
alter table gang_storage enable row level security;
alter table underground_dealers enable row level security;
alter table underground_transactions enable row level security;
alter table player_substance_status enable row level security;
alter table underground_businesses enable row level security;

create or replace function my_gang() returns uuid language sql stable security definer set search_path = public as
$$ select gang_id from gang_members where player_id = auth.uid() $$;

-- Everyone signed in can see gangs, territory owners, events and dealers (public game state).
create policy gangs_read on gangs for select to authenticated using (true);
create policy terr_read on gang_territories for select to authenticated using (true);
create policy events_read on gang_events for select to authenticated using (true);
create policy dealers_read on underground_dealers for select to authenticated using (enabled);
-- Members see their own gang's roster, ledger and storage.
create policy members_read on gang_members for select to authenticated using (gang_id = my_gang() or player_id = auth.uid());
create policy ledger_read on gang_ledger for select to authenticated using (gang_id = my_gang());
create policy storage_read on gang_storage for select to authenticated using (gang_id = my_gang());
-- Players see only their own records.
create policy wallet_read on player_wallets for select to authenticated using (player_id = auth.uid());
create policy tx_read on underground_transactions for select to authenticated using (player_id = auth.uid());
create policy subst_read on player_substance_status for select to authenticated using (player_id = auth.uid());
create policy biz_read on underground_businesses for select to authenticated using (owner_id = auth.uid());
-- No insert/update/delete policies: the browser can't write these tables directly. Writes go through the functions below.

-- ---------- server-side actions (examples of the pattern; the client never sends prices, ranks or balances) ----------
create or replace function gang_has_perm(p_perm text) returns boolean language plpgsql stable security definer set search_path = public as $$
declare r text; perms jsonb;
begin
  select m.rank, coalesce(g.ranks, '[]'::jsonb) into r, perms from gang_members m join gangs g on g.id = m.gang_id where m.player_id = auth.uid();
  if r is null then return false; end if;
  if r = 'boss' then return true; end if;
  return exists (select 1 from jsonb_array_elements(perms) e where e->>'id' = r and (e->'permissions') ? p_perm);
end $$;

create or replace function gang_deposit(p_amount bigint) returns bigint language plpgsql security definer set search_path = public as $$
declare g uuid := my_gang(); nb bigint;
begin
  if g is null or p_amount <= 0 or p_amount > 10000000 then raise exception 'not allowed'; end if;
  if not gang_has_perm('deposit') then raise exception 'no permission'; end if;
  update player_wallets set cash = cash - p_amount, updated_at = now() where player_id = auth.uid() and cash >= p_amount;
  if not found then raise exception 'not enough cash'; end if;
  update gangs set balance = balance + p_amount where id = g returning balance into nb;
  insert into gang_ledger (gang_id, actor_id, kind, amount, note) values (g, auth.uid(), 'deposit', p_amount, '');
  return nb;
end $$;

create or replace function gang_withdraw(p_amount bigint) returns bigint language plpgsql security definer set search_path = public as $$
declare g uuid := my_gang(); nb bigint;
begin
  if g is null or p_amount <= 0 then raise exception 'not allowed'; end if;
  if not gang_has_perm('withdraw') then raise exception 'no permission'; end if;
  update gangs set balance = balance - p_amount where id = g and balance >= p_amount returning balance into nb;
  if nb is null then raise exception 'not enough money'; end if;
  insert into player_wallets (player_id, cash) values (auth.uid(), p_amount)
    on conflict (player_id) do update set cash = player_wallets.cash + p_amount, updated_at = now();
  insert into gang_ledger (gang_id, actor_id, kind, amount, note) values (g, auth.uid(), 'withdraw', -p_amount, '');
  return nb;
end $$;

create or replace function gang_set_rank(p_player uuid, p_rank text) returns void language plpgsql security definer set search_path = public as $$
declare g uuid := my_gang();
begin
  if g is null or not gang_has_perm('promote') then raise exception 'no permission'; end if;
  if p_rank = 'boss' then raise exception 'not allowed'; end if;
  update gang_members set rank = p_rank where gang_id = g and player_id = p_player and player_id <> auth.uid();
  insert into gang_ledger (gang_id, actor_id, kind, note) values (g, auth.uid(), 'rank', p_player::text || ' -> ' || p_rank);
end $$;

revoke all on function gang_deposit(bigint), gang_withdraw(bigint), gang_set_rank(uuid, text) from public;
grant execute on function gang_deposit(bigint), gang_withdraw(bigint), gang_set_rank(uuid, text) to authenticated;
''')
print('v6.3: wrote supabase/rr-gangs-schema.sql (for online mode later; the game does not use it yet)')
CFG63EOF
    python3 - >> "$LOG" 2>&1 <<'PYEOF'
p='src/main.ts'; s=open(p).read()
gate='if (import.meta.env.DEV) Object.assign(window, { __game: {'
bridge="""Object.assign(window as any, { __RR: {
  get sim(){ try{return sim}catch(e){return undefined} },
  get hud(){ try{return hud}catch(e){return undefined} },
  get sound(){ try{return sound}catch(e){return undefined} },
  get render(){ try{return render}catch(e){return undefined} },
  get worldCar(){ try{return worldCar}catch(e){return undefined} },
  get fleet(){ try{return fleet}catch(e){return undefined} },
  get pedestrians(){ try{return pedestrians}catch(e){return undefined} },
  currentVehicle: () => { try { return (playerPassenger?.car??(worldCar?.occupied?worldCar:undefined)??fleet?.occupied??fleet?.occupiedBike??fleet?.occupiedBoat??fleet?.occupiedPlane) as any; } catch(e) { return undefined; } },
  swapPlayerPed: async (id:any) => {
    const r:any = render as any, pe:any = pedestrians as any;
    const src = await pe?.catalog?.character?.(id);
    if (!src) throw new Error('ped not found: '+id);
    if (r?.installCharacter) { await r.installCharacter(src); return true; }
    if (r?.nativeCharacter?.replaceBody) return r.nativeCharacter.replaceBody(src.model, src.textures, false);
    return false;
  },
  pedNames: () => { const pe:any = pedestrians as any; return pe?.catalog?.modelNames ?? []; },
  THREE: RR_THREE, GLTFLoader: RR_GLTFLoader,
} });
"""
if 'swapPlayerPed' in s:
    print('v5: main.ts already patched')
elif gate in s:
    s=s.replace(gate, bridge+'if (true) Object.assign(window, { __game: {',1)
    s="import * as RR_THREE from 'three';\nimport { GLTFLoader as RR_GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';\n"+s
    print('v5: __RR bridge, __game and three.js GLTFLoader added')
else:
    print('WARNING: __game debug gate not found; ped swap and spawn menu will be limited')
if 'false&&engine.startRadio(' not in s:
    if 'engine.startRadio(' in s:
        s=s.replace('engine.startRadio(','false&&engine.startRadio('); print('v5: built-in radio silenced')
    else:
        print('WARNING: built-in radio call not found; both radios may play')
old='vitalStats.show(showVitals?hudGame?.stats:undefined)'
if old in s:
    s=s.replace(old,'vitalStats.show(undefined)'); print('v5: old vitals panel hidden')
else:
    print('note: vitals line already changed or not found')
open(p,'w').write(s)
PYEOF
    grep -q "swapPlayerPed" src/main.ts || echo "WARNING: __RR bridge missing from main.ts" >> "$LOG"

    echo "55"; echo "# Installing dependencies (this may take a few minutes)..."
    npm install --no-audit --no-fund --legacy-peer-deps >> "$LOG" 2>&1 || fail "npm install failed."

    echo "75"; echo "# Building game engine..."
    # Spck serves the game from /RR_Ultimate_Final/, so every file path must start there
    BASE_PATH="/RR_Ultimate_Final/" npx vite build >> "$LOG" 2>&1 || fail "Build failed. See rr-install.log."
    [ -d dist ] || fail "Build finished but no dist folder was made."

    echo "90"; echo "# Packaging final ZIP..."
    cd .. || fail "cd failed."
    rm -rf RR_Ultimate_Final && mkdir RR_Ultimate_Final
    cp -r RR_Ultimate_Base/dist/. RR_Ultimate_Final/
    # Make sure these survive even if the build skipped them
    for d in play realism custom patches assets; do
        if [ -d "RR_Ultimate_Base/public/$d" ]; then
            mkdir -p "RR_Ultimate_Final/$d"
            cp -rn "RR_Ultimate_Base/public/$d/." "RR_Ultimate_Final/$d/"
        fi
    done
    rm -f RR_Ultimate_Final/sw.js

    # v5.4.1: hashing fallback. Browsers hide crypto.subtle when the page is not
    # on https or localhost, which breaks AMERICAN.GXT and script.img loading.
    cat > "$WORK/rr-subtle.js" <<'POLYEOF'
/*RR-SUBTLE-POLYFILL*/(function(g){try{var c=g.crypto;if(!c){c={};try{g.crypto=c}catch(e){}}if(typeof c.randomUUID!=='function'){var ru=function(){var a=new Uint8Array(16);if(typeof c.getRandomValues==='function')c.getRandomValues(a);else for(var i=0;i<16;i++)a[i]=Math.random()*256|0;a[6]=(a[6]&15)|64;a[8]=(a[8]&63)|128;var h=[];for(i=0;i<16;i++)h.push((a[i]+256).toString(16).slice(1));return h.slice(0,4).join('')+'-'+h.slice(4,6).join('')+'-'+h.slice(6,8).join('')+'-'+h.slice(8,10).join('')+'-'+h.slice(10).join('')};try{Object.defineProperty(c,'randomUUID',{value:ru,configurable:true,writable:true})}catch(e){try{Object.defineProperty(Object.getPrototypeOf(c),'randomUUID',{value:ru,configurable:true,writable:true})}catch(e2){}}}if(c.subtle&&c.subtle.digest)return;function b(d){return d instanceof ArrayBuffer?new Uint8Array(d):new Uint8Array(d.buffer,d.byteOffset,d.byteLength)}function pad(m,le){var l=m.length,n=((l+9+63)>>6)<<6,p=new Uint8Array(n);p.set(m);p[l]=128;var bits=l*8,dv=new DataView(p.buffer);dv.setUint32(n-4,bits>>>0);dv.setUint32(n-8,Math.floor(bits/4294967296));return p}function r(x,n){return(x<<n)|(x>>>(32-n))}function s1(m){var p=pad(m),dv=new DataView(p.buffer),h=[1732584193,4023233417,2562383102,271733878,3285377520],w=new Array(80);for(var o=0;o<p.length;o+=64){for(var i=0;i<16;i++)w[i]=dv.getUint32(o+i*4);for(i=16;i<80;i++)w[i]=r(w[i-3]^w[i-8]^w[i-14]^w[i-16],1);var a=h[0],B=h[1],C=h[2],D=h[3],E=h[4];for(i=0;i<80;i++){var f,k;if(i<20){f=(B&C)|(~B&D);k=1518500249}else if(i<40){f=B^C^D;k=1859775393}else if(i<60){f=(B&C)|(B&D)|(C&D);k=2400959708}else{f=B^C^D;k=3395469782}var t=(r(a,5)+f+E+k+w[i])|0;E=D;D=C;C=r(B,30);B=a;a=t}h[0]=(h[0]+a)|0;h[1]=(h[1]+B)|0;h[2]=(h[2]+C)|0;h[3]=(h[3]+D)|0;h[4]=(h[4]+E)|0}var out=new DataView(new ArrayBuffer(20));h.forEach(function(v,i){out.setUint32(i*4,v>>>0)});return out.buffer}var K=[];(function(){var n=2,c=0;while(c<64){var pr=true;for(var d=2;d*d<=n;d++)if(n%d==0){pr=false;break}if(pr){K[c++]=(Math.pow(n,1/3)%1)*4294967296|0}n++}})();function R(x,n){return(x>>>n)|(x<<(32-n))}function s256(m){var p=pad(m),dv=new DataView(p.buffer),h=[1779033703,3144134277,1013904242,2773480762,1359893119,2600822924,528734635,1541459225],w=new Array(64);for(var o=0;o<p.length;o+=64){for(var i=0;i<16;i++)w[i]=dv.getUint32(o+i*4);for(i=16;i<64;i++){var x=w[i-15],y=w[i-2];w[i]=(w[i-16]+(R(x,7)^R(x,18)^(x>>>3))+w[i-7]+(R(y,17)^R(y,19)^(y>>>10)))|0}var a=h[0],B=h[1],C=h[2],D=h[3],E=h[4],F=h[5],G=h[6],H=h[7];for(i=0;i<64;i++){var t1=(H+(R(E,6)^R(E,11)^R(E,25))+((E&F)^(~E&G))+K[i]+w[i])|0,t2=((R(a,2)^R(a,13)^R(a,22))+((a&B)^(a&C)^(B&C)))|0;H=G;G=F;F=E;E=(D+t1)|0;D=C;C=B;B=a;a=(t1+t2)|0}h[0]=(h[0]+a)|0;h[1]=(h[1]+B)|0;h[2]=(h[2]+C)|0;h[3]=(h[3]+D)|0;h[4]=(h[4]+E)|0;h[5]=(h[5]+F)|0;h[6]=(h[6]+G)|0;h[7]=(h[7]+H)|0}var out=new DataView(new ArrayBuffer(32));h.forEach(function(v,i){out.setUint32(i*4,v>>>0)});return out.buffer}var sub={digest:function(al,d){var n=String(al&&al.name||al).toUpperCase().replace('-','');try{if(n==='SHA1')return Promise.resolve(s1(b(d)));if(n==='SHA256')return Promise.resolve(s256(b(d)))}catch(e){return Promise.reject(e)}return Promise.reject(new Error('RR polyfill: '+al+' not supported'))}};try{Object.defineProperty(c,'subtle',{value:sub,configurable:true})}catch(e){try{Object.defineProperty(Object.getPrototypeOf(c),'subtle',{get:function(){return sub},configurable:true})}catch(e2){}}}catch(e){}})(typeof self!=='undefined'?self:globalThis);
POLYEOF
    python3 - "$WORK/rr-subtle.js" RR_Ultimate_Final >> "$LOG" 2>&1 <<'PYEOF'
import os,sys
poly=open(sys.argv[1]).read().strip()+"\n"
n=0
for root,_,files in os.walk(sys.argv[2]):
    for f in files:
        if not f.endswith(('.js','.mjs')): continue
        fp=os.path.join(root,f)
        t=open(fp,encoding='utf-8',errors='surrogateescape').read()
        if 'RR-SUBTLE-POLYFILL' in t or not any(k in t for k in ('digest','subtle','randomUUID')): continue
        open(fp,'w',encoding='utf-8',errors='surrogateescape').write(poly+t); n+=1
print("v5.4.1: crypto fallback added to",n,"file(s)")
ix=os.path.join(sys.argv[2],'index.html')
if os.path.exists(ix):
    h=open(ix,encoding='utf-8').read()
    if 'RR-SUBTLE-POLYFILL' not in h and '<head>' in h:
        h=h.replace('<head>','<head><script>'+poly.strip()+'</script>',1); open(ix,'w',encoding='utf-8').write(h)
        print("v5.4.3: crypto fallback added to index.html")
PYEOF


    # Drop junk that bloats the zip
    find RR_Ultimate_Final \( -name "*.map" -o -name ".DS_Store" \) -type f -delete

    rm -f RealismRoleplay_Ultimate.zip
    zip -r -q -9 RealismRoleplay_Ultimate.zip RR_Ultimate_Final >> "$LOG" 2>&1 || fail "Could not make the zip."

    cp -f RealismRoleplay_Ultimate.zip "$HERE/" || fail "Could not copy the zip to $HERE."

    echo "100"; echo "# Installation Complete!"
    echo "OK" > "$STATUS"
    sleep 1
) | zenity --progress --title="Realism Roleplay Installer" --text="Initializing..." \
      --percentage=0 --auto-close --no-cancel --width=420

# 5. Result (read the status file, not zenity's exit code)
RESULT="$(cat "$STATUS" 2>/dev/null)"
rm -f "$STATUS"
if [ "$RESULT" = "OK" ]; then
    SIZE="$(du -h "$HERE/RealismRoleplay_Ultimate.zip" | cut -f1)"
    zenity --info --title="Success!" --width=420 \
        --text="The game was built!\n\nFile: RealismRoleplay_Ultimate.zip ($SIZE)\n\nControls:\n- ESC: Pause Menu (arrows, Enter, Backspace)\n- Hold ALT: Character Wheel\n- P: Phone\n- Backquote (\`): Terminal (type help, X closes it)\n- F2: Roleplay menu (vehicles, peds, jobs, GLB)\n- J: Refuel at a gas station\n- N: RR radio (needs internet)\n- Phone Gang app or type gang: Gang menu"
else
    [ -z "$RESULT" ] && RESULT="The installation was cancelled or stopped."
    zenity --error --title="Install failed" --width=420 \
        --text="$RESULT\n\nDetails are in:\n$LOG\n\nLast lines:\n$(tail -n 8 "$LOG" | sed 's/&/\&amp;/g; s/</\&lt;/g; s/>/\&gt;/g')"
    exit 1
fi
