import {gxtHudText,gxtText} from '../assets/gxt';
import {Group,Object3D,PerspectiveCamera,Sphere,Frustum,Matrix4,Vector3,type Scene} from 'three';
import {nativeAmbientState} from '../assets/nativeMaterial';
import {openStaticWorld} from '../assets/staticWorldArchive';
import {ModelReadCache,readModel} from '../assets/readModel';
import {modelObject} from '../assets/ModelObjects';
import {PICKUP_SLOTS,PICKUP_TYPE,clearedByArea,assetRevenueKey,propertyKey,type ScmPickup} from '../assets/pickupTypes';
export {PICKUP_SLOTS} from '../assets/pickupTypes';
import {nativePickupCoordinate} from '../assets/nativePickupPosition';
import type {Simulation} from './Simulation';
/** AmmoForWeapon_OnStreet, indexed by eWeaponType. */
export const AMMO_ON_STREET=[0,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,8,8,8,8,4,4,30,10,10,15,10,10,60,60,80,80,60,20,10,4,3,100,500,5,1,500,500,36,0,0,1] as const;
/** CPickup::Update pickup radius on foot: |dz| < 2 and 2D distance < √1.8; bribes also touch a vehicle within 2 units. */
export const PICKUP_REACH={height:2,radius:Math.sqrt(1.8),bribeVehicle:2};
const pickupTouchingPlayer=(world:Vector3,p:{x:number;y:number;z:number})=>Math.abs(p.y+1-world.y)<PICKUP_REACH.height&&Math.hypot(world.x-p.x,world.z-p.z)<PICKUP_REACH.radius;
/** CPickup::Update regeneration: ON_STREET 30 s, ON_STREET_SLOW 36 s (bribes 30 s), then only once the player is 10 units away. */
export function regenerationSeconds(type:number,category:string){return type===PICKUP_TYPE.onStreet?30:type===PICKUP_TYPE.onStreetSlow?category==='bribe'?30:36:undefined;}
export interface PickupHost {
 /** eWeaponType for a weapon model ID, when the weapon is supported. */
 weaponForModel(model:string,modelId:number):number|undefined;
 /** CPed::GiveWeapon: adds ammunition and selects the weapon when unarmed. */
 giveWeapon(weapon:number,ammo:number):boolean;
 wantedLevel():number;setWantedLevel(level:number):void;
 armour():number;setArmour(value:number):void;
 /** CPlayerInfo::m_nMaxHealth and m_nMaxArmour (100 each until a script raises them). */
 maxHealth?():number;maxArmour?():number;
 onCollect?(pickup:ScmPickup,message?:string):void;
 /** A help text a pickup shows without being taken (CHud::SetHelpMessage). */
 onNotice?(pickup:ScmPickup,text:string):void;
 /** A PICKUPSAVE disc the player walked into: the PSAVE threads run the save menu and put the player back beside it. */
 /** True if a save attempt began. The disc re-arms when the player leaves its reach. */
 onSave?(pickup:ScmPickup):boolean|void;
 /** A jetpack the player walked into: GivePlayerGoodiesWithPickUpMI hands him CTaskSimpleJetPack. It refuses the
  * pickup while he already wears one. */
 onJetPack?():boolean;
 /** CPickups::PlayerCanPickUpThisWeaponTypeAtThisMoment: a weapon not aimed with the arm is refused on the jetpack. */
 canPickUpWeapon?(weapon:number):boolean;
 /** CPlayerPed::DoesPlayerWantNewWeapon(type, false): false with a jetpack on, or attacking or aiming with the slot's
  * current weapon; the pickup then only hands its ammo over (a timed or mission one) and stays. */
 wantsNewWeapon?(weapon:number):boolean;
 /** CTheScripts::IsPlayerOnAMission: a property is not for sale while a mission runs. */
 onMission?():boolean;
 /** CPed::GetWeaponInSlot for the slot a weapon type takes: what the player holds there (0 for nothing), its total
  * ammo and the slot. */
 heldInSlot?(weapon:number):{weapon:number;ammo:number;slot:number}|undefined;
 /** CPed::GrantAmmo to whatever the player holds in the weapon type's slot, and CWeapon::Reload. */
 grantAmmo?(weapon:number,ammo:number):void;
 /** CPad::GetTarget: aiming clears the collect buffer and hides the collect help. */
 targeting?():boolean;
 /** FindPlayerCoors uses the occupied vehicle's position for asset revenue. */
 revenueVehiclePosition?():{x:number;y:number;z:number}|undefined;
 /** CStats::IncrementStat and GetStatValue: the collectable tallies, luck and the bribe count. */
 incrementStat?(stat:number,value:number):void;statValue?(stat:number):number;
}
/** eStats: STAT_NUMBER_OF_POLICE_BRIBES, STAT_SNAPSHOTS_TAKEN, STAT_TOTAL_SNAPSHOTS, STAT_LUCK, STAT_HORSESHOES_COLLECTED,
 * STAT_TOTAL_HORSESHOES, STAT_OYSTERS_COLLECTED and STAT_TOTAL_OYSTERS. */
export const STAT={policeBribes:182,snapshotsTaken:231,totalSnapshots:232,luck:233,horseshoesCollected:241,totalHorseshoes:242,oystersCollected:243,totalOysters:244} as const;
interface State {pickup:ScmPickup;disabled:boolean;regenerateAt:number;object?:Object3D;loading:boolean;quietUntil?:number;helpShown?:boolean;
 /** The script handle for an authored placement. The authored row owns its position and save key. */
 scriptPlacement?:ScmPickup;
 /** m_nFlags.bEmpty: the ammo was taken out of a weapon pickup (ExtractAmmoFromPickup); the weapon then comes with none. */
 empty?:boolean;
 /** The pickup's aPickUps slot, which picks the frames CPickups::Update reaches it on. */
 slot:number;
 /** CPickup::m_nFlags.bVisible: within 100 units of the camera when its streaming slice last ran. */
 visible:boolean;
 /** Taken out of the list (a timed-out or script-removed generated pickup). */
 removed?:boolean;
 /** PICKUP_ONCE_TIMEOUT_SLOW: the second the pickup gives up and removes itself. */
 expiresAt?:number}
const COLLECTABLE={horseshoe:'HO',oyster:'OY',snapshot:'SN'} as const;
const propertySite=(pickup:ScmPickup)=>pickup.category==='propertyLocked'||pickup.category==='propertyForSale'
 ?propertyKey(pickup.position[0],pickup.position[1]):undefined;
const revenueSite=(pickup:ScmPickup)=>pickup.category==='revenue'&&pickup.revenueLimit!==undefined?assetRevenueKey(pickup.position):undefined;
const affectsRevenue=(pickup:ScmPickup)=>pickup.category==='revenue'||pickup.category==='propertyForSale';
/** Native CPickups for the new-game pickup set: streamed models within 100 units of the camera, collection, regeneration and collectables. */
export class WorldPickups {
 private states:State[]=[];private seconds=0;private playedMilliseconds=0;private disposed=false;private ambient=nativeAmbientState();
 private readonly spawned=new Set<State>();
 private showSnapshots=false;
 private readonly revenueUpdatedAt=new Map<string,number>();
 private source?:ReturnType<typeof openStaticWorld>;private cache?:ModelReadCache;
 private models=new Map<string,Promise<{model:import('../assets/dff').DffModel;textures:import('../assets/modelTextures').ModelTexture[]}|undefined>>();
 private scriptRevenueOnly=false;
 private scriptSavesOnly=false;
  /** ONCE pickups and collectables already taken, by ScmPickup id. */
  readonly collected:Set<string>;
 readonly totals={horseshoe:0,oyster:0,snapshot:0};
 error?:string;
 constructor(private sim:Simulation,private scene:Scene,private base:string,private host:PickupHost,collected=new Set<string>(),
  private ownedProperties=new Map<string,number>(),private readonly takings=new Map<string,number>(),
  restoredRevenueElapsed:ReadonlyMap<string,number>=new Map()){
  // Saves from before generated pickups were kept out of the set.
  for(const id of collected)if(/^(script|jetpack|gangwar):/.test(id))collected.delete(id);
  this.collected=collected;
  for(const [key,elapsed] of restoredRevenueElapsed)this.revenueUpdatedAt.set(key,-elapsed);
 }
 setPickups(pickups:readonly ScmPickup[]){
  for(const state of this.states){state.removed=true;this.despawn(state);}
  // Older saves remember static purchases by the for-sale pickup ID.
  for(const pickup of pickups)if(pickup.category==='propertyForSale'&&this.collected.has(pickup.id)){
   const site=propertySite(pickup)!;
   if(!this.ownedProperties.has(site))this.ownedProperties.set(site,pickup.price??0);
  }
  this.states=pickups.map((pickup,slot)=>{
   const site=propertySite(pickup),owned=site!==undefined&&this.ownedProperties.has(site);
   const suppressed=this.scriptRevenueOnly&&pickup.category==='revenue'||this.scriptSavesOnly&&pickup.category==='save';
   return {pickup,disabled:owned||suppressed||this.collected.has(pickup.id),regenerateAt:owned||suppressed?Infinity:0,loading:false,slot,visible:false};
  });this.revenueLinks=undefined;this.bySlot=undefined;
  for(const [key,{state,property}] of this.assetRevenueLinks()){
   if(this.owned(state.pickup,property)&&!this.revenueUpdatedAt.has(key))this.revenueUpdatedAt.set(key,Math.floor(this.playedMilliseconds));
  }
  this.usedSlots=new Set(this.states.map(state=>state.slot));this.lowestFree=0;
  for(const key of Object.keys(this.totals) as (keyof typeof this.totals)[])this.totals[key]=pickups.filter(p=>p.category===key).length;
 }
 /** A loaded pickup snapshot owns the revenue sites, including any sites the script removed. */
 useScriptRevenueOnly(){
  this.scriptRevenueOnly=true;
  for(const state of this.states)if(state.pickup.category==='revenue'&&state.pickup.section!=='script'){
   state.disabled=true;state.regenerateAt=Infinity;this.despawn(state);
  }
  this.revenueLinks=undefined;
 }
 /** PSAVE1 creates its own discs once the story is running. */
 useScriptSavesOnly(){
  this.scriptSavesOnly=true;
  for(const state of this.states)if(state.pickup.category==='save'&&state.pickup.section!=='script'){
   state.disabled=true;state.regenerateAt=Infinity;this.despawn(state);
  }
 }
 counts(){const count=(category:string)=>this.states.filter(s=>s.pickup.category===category&&this.collected.has(s.pickup.id)).length;return {horseshoe:count('horseshoe'),oyster:count('oyster'),snapshot:count('snapshot')};}
 /** A pickup's renderer-space position, made once per pickup (pickups do not move); callers only read it. */
 private readonly worlds=new WeakMap<ScmPickup,Vector3>();
 private world(p:ScmPickup){let w=this.worlds.get(p);if(!w){w=new Vector3(nativePickupCoordinate(p.position[0]),nativePickupCoordinate(p.position[2]),-nativePickupCoordinate(p.position[1]));this.worlds.set(p,w);}return w;}
 /** Revenue and its corresponding property, rebuilt only when either changes. */
 private revenueLinks?:Map<string,{state:State;property?:ScmPickup}>;
 private assetRevenueLinks(){
  if(this.revenueLinks)return this.revenueLinks;
  const links=new Map<string,{state:State;property?:ScmPickup}>();
  const forSale=this.states.map(state=>state.pickup).filter(p=>p.category==='propertyForSale');
  for(const state of this.states){
   const p=state.pickup,key=revenueSite(p);
   if(key===undefined||state.disabled)continue;
   if(p.section==='script')links.set(key,{state});
   else if(!links.has(key))links.set(key,{state,property:linkRevenue(p,forSale)});
  }
  return this.revenueLinks=links;
 }
 /** Keep the age of each asset's last update through a save. The browser's game clock starts over on load. */
 pendingAssetRevenue(){
  const now=Math.floor(this.playedMilliseconds),pending=new Map<string,number>();
  for(const [key,last] of this.revenueUpdatedAt){
   const elapsed=(now-last)>>>0;
   if(elapsed)pending.set(key,elapsed);
  }
  return pending;
 }
 /** The asset branch runs on the visible pickup's update slice. The native clock and the rate product are uint32,
  * and the addition and clamp use float32 (iOS 0x1001c027c). */
 private updateRevenue(state:State,world:Vector3,player:{x:number;y:number;z:number},now:number){
  const pickup=state.pickup,key=revenueSite(pickup);
  if(key===undefined)return;
  const link=this.assetRevenueLinks().get(key);
  if(link?.state!==state||!this.owned(pickup,link.property))return;
  const last=this.revenueUpdatedAt.get(key)??now;
  this.revenueUpdatedAt.set(key,now);
  const f=Math.fround,previous=this.takings.get(key)??0,limit=f(Math.max(0,(pickup.revenueLimit??0)|0));
  let balance=f(previous);
  const elapsed=(now-last)>>>0,rate=(pickup.revenueRate??0)&0xffff;
  if(elapsed&&rate&&balance<limit){
   const vehicle=this.host.revenueVehiclePosition?.();
   const dx=f(f(vehicle?.x??player.x)-world.x),dy=f(f(vehicle?.z??player.z)-world.z),dz=f(f(vehicle?.y??(player.y+1))-world.y);
   const distance=f(Math.sqrt(f(f(dz*dz)+f(f(dx*dx)+f(dy*dy)))));
   if(distance>10)balance=f(balance+f(f(Math.imul(elapsed,rate)>>>0)/1440000));
  }
  balance=Math.min(balance,limit);
  if(balance===previous)return;
  if(balance>0)this.takings.set(key,balance);else this.takings.delete(key);
 }
 private load(p:ScmPickup){
  const key=`${p.model}|${p.dictionary}`.toLowerCase();let promise=this.models.get(key);
  if(!promise){
   promise=(async()=>{
    this.source??=openStaticWorld(this.base);const source=await this.source;this.cache??=new ModelReadCache(source.file,source.entries);
    const entry=source.entry(`${p.model}.dff`),textureEntry=source.entry(`${p.dictionary}.txd`);
    if(!entry)return undefined;const read=await readModel({file:source.file,entry,textureEntry},this.cache);return {model:read.model,textures:read.textures};
   })().catch(error=>{this.error=String(error);return undefined;});
   this.models.set(key,promise);
  }
  return promise;
 }
 /** CPickup::GiveUsAPickUpObject: SetOrientation(0, 0, −π/2) at the pickup position, no collision. */
 private spawn(state:State){
  if(state.object||state.loading)return;state.loading=true;
  void this.load(state.pickup).then(asset=>{
   state.loading=false;if(!asset||this.disposed||state.removed||state.disabled||state.object)return;
   const position=this.world(state.pickup),camera=this.camera;
   if(this.frameGated?!state.visible:!camera||Math.hypot(position.x-camera.x,position.z-camera.z)>=100)return;
   const object=modelObject(asset.model,asset.textures,undefined,undefined,{worldLighting:true,ambient:this.ambient}),holder=new Group();
   // Weapon models carry their muzzle-flash atomic, which only renders while firing.
   for(const binding of object.materialBindings)if(binding.source.texture?.toLowerCase().startsWith('muzzle'))binding.material.visible=false;
   object.root.traverse(o=>{o.frustumCulled=false;});holder.add(object.root);holder.position.copy(position);holder.userData.dispose=()=>object.dispose();
   // Oysters sit under water in the original (m_bUnderwater); they keep their script position here.
   holder.visible=state.pickup.category!=='snapshot'||this.showSnapshots;
   this.scene.add(holder);state.object=holder;this.spawned.add(state);
  });
 }
 /** CPickups::GenerateNewOne for a pickup made during play. A timed pickup expires after `timeoutSeconds`.
  * Link supported script pickups to the matching authored placement. False retires a newly created
  * script handle for an already collected location. */
 generate(pickup:ScmPickup,timeoutSeconds=300){
  const {category}=pickup;
  // Street weapons can appear in both the startup scan and the live script.
  // Link only regenerating locations. Temporary drops still get their own slots.
  const streetWeapon=category==='weapon'&&regenerationSeconds(pickup.type,category)!==undefined;
  if(pickup.section==='script'&&(streetWeapon||category==='snapshot'||category==='horseshoe'||category==='oyster'||category==='info'||category==='armour')){
   const initial=this.states.find(({pickup:site})=>site.section!=='script'&&site.category===category&&
    site.type===pickup.type&&site.modelId===pickup.modelId&&site.position.every((coordinate,axis)=>coordinate===pickup.position[axis]));
   if(initial&&!initial.scriptPlacement){
    if(this.collected.has(initial.pickup.id))return false;
    initial.scriptPlacement=pickup;
    // The live handle may arrive after the first collection. Keep that cooldown.
    if(!streetWeapon||initial.regenerateAt===Infinity){initial.disabled=false;initial.regenerateAt=0;}
    return;
   }
  }
  const site=propertySite(pickup);
  if(site!==undefined){
   if(this.ownedProperties.has(site))return;
   if(pickup.section==='script')for(const state of this.states){
    // Once the script supplies the property, its pickup replaces the read-ahead copy from INITIAL.
    if(state.pickup.section==='script'||propertySite(state.pickup)!==site)continue;
    state.disabled=true;state.regenerateAt=Infinity;this.despawn(state);
   }
  }
  const revenue=revenueSite(pickup);
  if(revenue!==undefined&&pickup.section==='script')for(const state of this.states){
   // Once the live script supplies this pickup, its read-ahead copy has no separate balance or model.
   if(state.pickup.section==='script'||revenueSite(state.pickup)!==revenue)continue;
   state.disabled=true;state.regenerateAt=Infinity;this.despawn(state);
  }
  // GenerateNewOne takes the first free slot.
  let slot=this.lowestFree;while(this.usedSlots.has(slot))slot++;
  this.usedSlots.add(slot);this.lowestFree=slot+1;
  const state:State={pickup,disabled:false,regenerateAt:0,loading:false,expiresAt:this.seconds+timeoutSeconds,slot,visible:false};
  this.states.push(state);if(affectsRevenue(pickup))this.revenueLinks=undefined;this.bySlot?.[slot%PICKUP_SLOTS].push(state);
  if(revenue!==undefined&&pickup.section==='script'&&!this.revenueUpdatedAt.has(revenue)){
   this.revenueUpdatedAt.set(revenue,Math.floor(this.playedMilliseconds));
  }
 }
 /** The slots in use, and none free below `lowestFree`: the start's script makes some hundreds of pickups, and each
  * looked over every slot taken before it. */
 private usedSlots=new Set<number>();private lowestFree=0;
 /** Changes what a generated pickup carries, as a script's UPDATE_PICKUP_MONEY_PER_DAY does. */
 patchGenerated(id:string,patch:Partial<ScmPickup>){
  const state=this.states.find(s=>s.pickup.id===id);if(!state)return;
  const before=state.pickup;state.pickup={...before,...patch};
  if(affectsRevenue(before)||affectsRevenue(state.pickup))this.revenueLinks=undefined;
 }
 /** CPickups::RemoveUnnecessaryPickups: every PICKUP_ONCE_TIMEOUT and PICKUP_MONEY pickup inside the sphere (browser
  * axes) is removed; CPickup::Remove leaves its slot empty for the rest of the session. */
 removeUnnecessary(at:{x:number;y:number;z:number},radius:number){
  for(const state of this.states.slice()){
   if(!clearedByArea(state.pickup.type))continue;
   const w=this.world(state.pickup);if(Math.hypot(w.x-at.x,w.y-at.y,w.z-at.z)>radius)continue;
   this.remove(state);
  }
 }
 /** Takes a generated pickup back out of the world by the id it was made with, which is how a script's own
  * removal reaches it. */
 /** CPickups::TestForPickupsInBubble: any pickup within the radius of the native point (active or not, as the
  * original walks every slot). */
 anyInBubble(p:{x:number;y:number;z:number},radius:number){return this.states.some(s=>Math.hypot(s.pickup.position[0]-p.x,s.pickup.position[1]-p.y,s.pickup.position[2]-p.z)<radius);}
 /** IS_MONEY_PICKUP_AT_COORDS's walk: the PICKUP_MONEY pickups (MONEY_DOESNTDISAPPEAR is another type) within the
  * radius of the native point. */
 moneyInBubble(p:{x:number;y:number;z:number},radius:number){return this.states.some(s=>s.pickup.type===PICKUP_TYPE.money&&Math.hypot(s.pickup.position[0]-p.x,s.pickup.position[1]-p.y,s.pickup.position[2]-p.z)<radius);}
 removeGenerated(id:string){
  const state=this.states.find(s=>s.pickup.id===id||s.scriptPlacement?.id===id);
  if(!state)return;
  if(state.scriptPlacement?.id===id){
   state.scriptPlacement=undefined;state.disabled=true;state.regenerateAt=Infinity;this.despawn(state);
  }else this.remove(state);
 }
 /** Takes a generated pickup back out of the world. */
 private remove(state:State){
  const index=this.states.indexOf(state);
  if(index>=0){
   const key=revenueSite(state.pickup);
   if(key!==undefined&&this.assetRevenueLinks().get(key)?.state===state){
    this.takings.delete(key);this.revenueUpdatedAt.delete(key);
   }
   this.states.splice(index,1);this.usedSlots.delete(state.slot);this.lowestFree=Math.min(this.lowestFree,state.slot);
  }
  state.removed=true;if(affectsRevenue(state.pickup))this.revenueLinks=undefined;
  this.bySlot=undefined;this.despawn(state);
 }
 private despawn(state:State){
  const object=state.object;if(!object)return;
  state.object=undefined;this.spawned.delete(state);
  object.removeFromParent();(object.userData.dispose as (()=>void)|undefined)?.();
 }
  /** The game frame CPickups::Update last ran on, and the camera the last drawn frame used (TheCamera during
   * CGame::Process). */
  private lastFrame?:number;private camera?:{x:number;z:number};
  /** CPickups::Update and CPickup::Update for the player; `vehicle` is CVehicle::IsSphereTouchingVehicle for the player's vehicle.
   * With `frame` (the 30 fps game frame counter) it runs as the original does, once a game frame: the streaming pass
   * covers a thirty-second of the 620 slots (IsVisible: within 100 units of the camera in 2D) and the collection pass a
   * sixth, over the visible pickups. Without it every pickup is checked on every call. */
  /** CPickups::CollectPickupBuffer: CollectPickupJustDown (PED_ANSWER_PHONE, Tab) arms six game frames of collecting. */
  collectJustDown(){this.collectBuffer=6;this.armedThisFrame=true;}
  private collectBuffer=0;private collectFrame?:number;private armedThisFrame=false;
  /** CPickups::PlayerOnWeaponPickup: frames left of standing on a weapon pickup he cannot simply take. */
  playerOnWeaponPickup=0;
 private saveContact?:Vector3;
  step(dt:number,vehicle?:(point:Vector3,radius:number)=>boolean,frame?:number,canUpdate=true){
   this.seconds+=dt;this.playedMilliseconds+=dt*1000;
   const p=this.sim.player.position;
   if(this.saveContact&&!pickupTouchingPlayer(this.saveContact,p))this.saveContact=undefined;
   // CPickups::Update once a game frame: the collect buffer and the weapon-pickup counter run down, and aiming
   // (GetTarget) empties the buffer.
   if(frame===undefined||frame!==this.collectFrame){this.collectFrame=frame;if(this.collectBuffer>0&&!this.armedThisFrame)this.collectBuffer--;this.armedThisFrame=false;if(this.playerOnWeaponPickup>0)this.playerOnWeaponPickup--;}
   if(this.host.targeting?.())this.collectBuffer=0;
  if(frame===undefined){this.frameGated=false;if(canUpdate)this.updatePickups(vehicle,this.states.slice());return;}
  this.frameGated=true;
  // One pass a game frame; a stall of many frames runs at most one full round of each.
  const first=this.lastFrame===undefined?frame:Math.max(this.lastFrame+1,frame-31);this.lastFrame=frame;
  for(let f=first;f<=frame;f++){
   const camera=this.camera;
   if(camera){
    const from=Math.floor(PICKUP_SLOTS*(f%32)/32),to=Math.floor(PICKUP_SLOTS*(f%32+1)/32);
    for(const state of this.slotRange(from,to)){
     const world=this.world(state.pickup);state.visible=Math.hypot(world.x-camera.x,world.z-camera.z)<100;
     if(state.visible){if(!state.disabled)this.spawn(state);}else this.despawn(state);
    }
   }
   if(canUpdate){
    const from=Math.floor(PICKUP_SLOTS*(f%6)/6),to=Math.floor(PICKUP_SLOTS*(f%6+1)/6);
    this.updatePickups(vehicle,this.slotRange(from,to).filter(state=>state.visible));
   }
  }
 }
 /** The states in slots [from, to), by slot. */
 private bySlot?:State[][];
 private slotRange(from:number,to:number){
  if(!this.bySlot){this.bySlot=Array.from({length:PICKUP_SLOTS},()=>[]);for(const state of this.states)this.bySlot[state.slot%PICKUP_SLOTS].push(state);}
  const out:State[]=[];for(let slot=from;slot<to;slot++)for(const state of this.bySlot[slot])out.push(state);return out;
 }
 /** Whether CPickups::Update's frame slices run (step was given the game frame). */
 private frameGated=false;
 private updatePickups(vehicle:((point:Vector3,radius:number)=>boolean)|undefined,reached:readonly State[]){
  const player=this.sim.player,p=player.position,now=Math.floor(this.playedMilliseconds);
  // Backwards, as the whole list once went, so the collection order is unchanged; a timed-out pickup removes itself.
  for(let i=reached.length-1;i>=0;i--){
   const state=reached[i];if(state.removed)continue;
   const {pickup}=state,world=this.world(pickup);
   // CPickup::Update: a timed-out pickup removes itself.
   if(state.expiresAt!==undefined&&this.seconds>state.expiresAt){this.remove(state);continue;}
   if(pickup.category==='revenue')this.updateRevenue(state,world,p,now);
   if(state.disabled){
    if(this.collected.has(pickup.id))continue;
    // Regenerating, CPickup::Update gives it its object at once.
    if(this.seconds>state.regenerateAt&&Math.hypot(world.x-p.x,world.y-(p.y+1),world.z-p.z)>10){
     state.disabled=false;if(this.frameGated)this.spawn(state);
    }else continue;
   }
   if(pickup.category==='snapshot'||player.health<=0)continue;
   const touched=pickup.category==='bribe'&&vehicle?.(world,PICKUP_REACH.bribeVehicle)||!vehicle&&pickupTouchingPlayer(world,p);
   if(touched)this.collect(state);
  }
 }
 private collect(state:State){
  const {pickup}=state,host=this.host;let message:string|undefined;
  switch(pickup.category){
   // CPickups::GivePlayerGoodiesWithPickUpMI fills to the player's maximum, and CPickup::Update refuses within 0.2 of it.
   case 'armour':{const max=host.maxArmour?.()??100;if(host.armour()>max-.2)return;host.setArmour(max);break;}
   case 'health':{const max=host.maxHealth?.()??100;if(this.sim.player.health>max-.2)return;this.sim.player.health=max;break;}
   // PICKUP_MONEY and MONEY_DOESNTDISAPPEAR pay the pickup's amount.
   case 'money':this.sim.money+=pickup.ammo;break;
   // GivePlayerGoodiesWithPickUpMI's bribe: one star off and STAT_NUMBER_OF_POLICE_BRIBES up one.
   case 'bribe':if(host.wantedLevel()===0)return;host.setWantedLevel(host.wantedLevel()-1);host.incrementStat?.(STAT.policeBribes,1);break;
   case 'horseshoe':case 'oyster':{
    // CPickups::PickedUpHorseShoe / PickedUpOyster: the collected stat up one (a horseshoe also adds 1000 over the
    // total to STAT_LUCK), $100 each, $100,000 for the full set.
    this.sim.money+=100;
    if(state.expiresAt===undefined)this.collected.add(pickup.id);
    const done=this.counts()[pickup.category],total=this.totals[pickup.category];
    if(pickup.category==='horseshoe'){host.incrementStat?.(STAT.horseshoesCollected,1);const stat=host.statValue?.(STAT.totalHorseshoes)||total;if(stat>0)host.incrementStat?.(STAT.luck,1000/stat);}
    else host.incrementStat?.(STAT.oystersCollected,1);
    if(total>0&&done===total&&state.expiresAt===undefined){this.sim.money+=100000;message=`${COLLECTABLE[pickup.category]}_ALL`;}else message=`${COLLECTABLE[pickup.category]}_ONE ${done}/${total}`;break;
   }
   case 'weapon':{
    const weapon=host.weaponForModel(pickup.model,pickup.modelId);if(weapon===undefined)return;
    if(!this.canTakeWeapon(weapon,pickup.type,state,()=>this.extractAmmo(state,weapon),text=>host.onNotice?.(pickup,text)))return;
    if(!host.giveWeapon(weapon,pickup.ammo||(state.empty?0:AMMO_ON_STREET[weapon])))return;break;
   }
    // PSAVE1 recreates the disc. Keep one attempt per physical contact, including across pickup instances.
    case 'save':if(!this.saveContact&&host.onSave?.(pickup)===true)this.saveContact=this.world(pickup);return;
    // A locked property shows its text once (bHelpMessageDisplayed): PROP_4 unless the script gave its own label.
    case 'propertyLocked':if(!state.helpShown){state.helpShown=true;host.onNotice?.(pickup,gxtHudText(gxtText(pickup.text||'PROP_4',"You can't buy this property yet.")));}return;
    case 'propertyForSale':{
     const site=propertySite(pickup)!;
     if(this.collected.has(pickup.id)||this.ownedProperties.has(site))return;
     const price=pickup.price??0;
     // CPickup::Update: PROP_2 while the player is on a mission, PROP_1 when he is short of the price.
     if(host.onMission?.()){
      if(this.seconds>=(state.quietUntil??-Infinity)){state.quietUntil=this.seconds+3;host.onNotice?.(pickup,gxtHudText(gxtText('PROP_2',"You can't buy property while on a mission.")));}
      return;
     }
     if(this.sim.money<price){
      if(this.seconds>=(state.quietUntil??-Infinity)){state.quietUntil=this.seconds+3;host.onNotice?.(pickup,gxtHudText(gxtText('PROP_1',`Not enough cash · $${price}`)));}
      return;
     }
     this.sim.money-=price;this.ownedProperties.set(site,price);this.take(state);this.despawn(state);
     for(const other of this.states)if(other!==state&&propertySite(other.pickup)===site){other.disabled=true;other.regenerateAt=Infinity;this.despawn(other);}
     for(const [key,{property}] of this.assetRevenueLinks()){
      if(property&&propertySite(property)===site)this.revenueUpdatedAt.set(key,Math.floor(this.playedMilliseconds));
     }
     host.onCollect?.(pickup,`Property purchased · -$${price}`);return;
    }
    case 'revenue':{
     const key=revenueSite(pickup);if(key===undefined)return;
     const link=this.assetRevenueLinks().get(key);
     if(link?.state!==state||!this.owned(pickup,link.property))return;
     const amount=Math.floor(Math.min(this.takings.get(key)??0,pickup.revenueLimit??0));
     // CPickup::Update refuses the pickup under $10, silently; collecting pays with the money sound and no text.
     if(amount<10)return;
     this.takings.delete(key);this.sim.money+=amount;
     host.onCollect?.(pickup);return;
    }
    // CPickups::GivePlayerGoodiesWithPickUpMI: 20 s of adrenaline and a full sprint (ResetSprintEnergy).
   case 'adrenaline':this.sim.player.adrenaline=20;this.sim.resetSprintEnergy();break;
   // CPickups::GivePlayerGoodiesWithPickUpMI: MODEL_JETPACK gives the jetpack task. CPickup::Update refuses a flier
   // who already wears one.
   case 'jetpack':if(!host.onJetPack?.())return;break;
   // Any other model has nothing to give (GivePlayerGoodiesWithPickUpMI) and is simply taken, which is what a script
   // waiting on HAS_PICKUP_BEEN_COLLECTED looks for.
   case 'info':case 'keycard':case 'briefcase':case 'clothes':case 'other':break;
  }
  const regen=regenerationSeconds(pickup.type,pickup.category);
  if(regen!==undefined){state.regenerateAt=this.seconds+regen;state.disabled=true;}
  else this.take(state);
  this.despawn(state);host.onCollect?.(state.scriptPlacement??pickup,message);
 }
  /** Whether a revenue pickup earns: one the script made (CREATE_PROTECTION_PICKUP, only once the asset is bought) always
   * does, as every PICKUP_ASSET_REVENUE does in CPickup::Update; a new-game one stands in for its asset and needs the
   * nearest for-sale property owned. */
  /** CPickup::SetRemoved for a pickup that does not come back. A new-game pickup is remembered by its id in the save;
   * one made during play (a script's, a dropped jetpack, a gang war's) leaves the list, so its id, which a later
   * session can hand to a different pickup, is never saved. */
  private take(state:State){
   if(state.expiresAt!==undefined){this.remove(state);return;}
   state.disabled=true;this.collected.add(state.pickup.id);
  }
  private owned(pickup:ScmPickup,link:ScmPickup|undefined){return pickup.section==='script'||!!link&&(this.collected.has(link.id)||this.ownedProperties.has(propertySite(link)!));}
  /** CPickup::ExtractAmmoFromPickup: the pickup's ammo (the street amount for one with none, unless it was emptied
   * before) goes to the weapon held in its slot, and the pickup is left empty. Never from a shop. */
  private extractAmmo(state:State,weapon:number){
   const pickup=state.pickup;if(pickup.type===PICKUP_TYPE.inShop)return;
   if(pickup.ammo)this.host.grantAmmo?.(weapon,pickup.ammo);
   else if(state.empty)return;
   else this.host.grantAmmo?.(weapon,AMMO_ON_STREET[weapon]);
   state.empty=true;state.pickup={...pickup,ammo:0};
  }
  // Script pickups and dropped weapons share the exchange prompt and collect buffer.
  // Exchangeable slots can receive ammo even before the player confirms the swap.
  private canTakeWeapon(weapon:number,type:ScmPickup['type'],state:{helpShown?:boolean},extract:()=>void,notice?: (text:string)=>void){
   const host=this.host,held=host.heldInSlot?.(weapon);
   if(held&&held.weapon!==weapon){
    const exchangeable=held.slot>=3&&held.slot<=5;
    if(held.weapon!==0&&(held.ammo!==0||exchangeable)){
     this.playerOnWeaponPickup=6;
     if(exchangeable&&(type===PICKUP_TYPE.once||type===PICKUP_TYPE.onceTimeout||type===PICKUP_TYPE.onStreet||type===PICKUP_TYPE.onceForMission))extract();
     if(host.canPickUpWeapon?.(weapon)===false)return false;
     if(!host.targeting?.()&&!state.helpShown){state.helpShown=true;notice?.(gxtHudText(gxtText('PU_CF1','Press ~k~~PED_ANSWER_PHONE~ to collect the weapon.')));}
     if(!this.collectBuffer)return false;
    }else if(host.canPickUpWeapon?.(weapon)===false){this.playerOnWeaponPickup=6;return false;}
   }else if(host.canPickUpWeapon?.(weapon)===false)return false;
   // A refused street pickup stays intact. Timed and mission pickups give up their remaining ammo.
   if(host.wantsNewWeapon?.(weapon)===false){
    if(type===PICKUP_TYPE.onStreet||type===PICKUP_TYPE.onStreetSlow)return false;
    if(type===PICKUP_TYPE.onceTimeout||type===PICKUP_TYPE.onceTimeoutSlow||type===PICKUP_TYPE.onceForMission){extract();return false;}
   }
   return true;
  }
  /** Dead pedestrians leave a PICKUP_ONCE_TIMEOUT outside the script pickup pool. */
  gateWeapon(weapon:number,drop:{ammo:number;empty?:boolean;helpShown?:boolean},notice?:(text:string)=>void):'take'|'wait'{
   const extract=()=>{
    if(drop.empty&&!drop.ammo)return;
    this.host.grantAmmo?.(weapon,drop.ammo||AMMO_ON_STREET[weapon]);
    drop.ammo=0;drop.empty=true;
   };
   if(!this.canTakeWeapon(weapon,PICKUP_TYPE.onceTimeout,drop,extract,notice))return 'wait';
   if(!drop.ammo&&!drop.empty)drop.ammo=AMMO_ON_STREET[weapon]??0;
   return 'take';
  }
  /** CPickups::PassTime: regeneration timers move forward with the clock. */
  passTime(seconds:number){this.seconds+=Math.max(0,seconds);}
 /** CPickups::PictureTaken: the nearest snapshot within 90/FOV × 20 units whose 0.2-unit sphere is on screen.
  * `fov` is the native zoom value. The individual and set rewards are separate (iOS 0x1001c4680). */
 pictureTaken(camera:PerspectiveCamera,fov=camera.fov){
  const frustum=new Frustum().setFromProjectionMatrix(new Matrix4().multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse));
  const range=90/fov*20;let best:State|undefined,bestDistance=Infinity;
  for(const state of this.states){
   if(state.pickup.type!==PICKUP_TYPE.snapshot||state.disabled)continue;
   const world=this.world(state.pickup),distance=world.distanceTo(camera.position);
   if(distance<range&&distance<bestDistance&&frustum.intersectsSphere(new Sphere(world,.2))){best=state;bestDistance=distance;}
  }
  if(!best)return false;
  best.disabled=true;best.regenerateAt=Infinity;
  if(best.pickup.section!=='script')this.collected.add(best.pickup.id);
  this.despawn(best);this.sim.money+=100;this.host.incrementStat?.(STAT.snapshotsTaken,1);
  const statTotal=this.host.statValue?.(STAT.totalSnapshots),total=statTotal||this.totals.snapshot;
  const done=(statTotal?this.host.statValue?.(STAT.snapshotsTaken):undefined)??this.counts().snapshot;
  const complete=total>0&&done===total;
  if(complete)this.sim.money+=100000;
  this.host.onCollect?.(best.scriptPlacement??best.pickup,complete?'SN_ALL':`SN_ONE ${done}/${total}`);return true;
 }
 /** CPickup::IsVisible streams objects within 100 units of the camera; DoPickUpEffects glows them. */
 render(camera:{x:number;y:number;z:number},milliseconds:number,viewfinder=false,snapshotHint?:(point:Vector3)=>void){
  this.camera={x:camera.x,z:camera.z};
  this.showSnapshots=viewfinder;
  if(!this.frameGated){
   for(const state of this.states){
    const world=this.world(state.pickup);
    const visible=!state.disabled&&Math.hypot(world.x-camera.x,world.z-camera.z)<100;
    if(!visible){this.despawn(state);continue;}
    this.spawn(state);
   }
  }
  // The frame slices own streaming. Render work is proportional to the objects in the scene.
  for(const state of this.spawned){
   const object=state.object!;
   const category=state.pickup.category;
   if(category==='snapshot'){
    object.visible=viewfinder;
    if(!viewfinder){snapshotHint?.(object.position);continue;}
   }
   const collectable=category==='horseshoe'||category==='oyster';
   // CEntity::PreRender's pickup effects: money only turns (DoMoneyEffects, 2048 ms a turn) and a briefcase turns twice
   // as fast (DoMineEffects, 1024 ms). The snapshot uses the ordinary 2048 ms rotation (iOS 0x1001c319c).
   const angle=category==='briefcase'?(milliseconds%1024)*.0061132815:collectable?(milliseconds%4096)*.0015283204:(milliseconds%2048)*.0030566407;
   object.rotation.y=angle;
   object.scale.setScalar(category==='money'||category==='briefcase'||category==='snapshot'?1:1+Math.sin(milliseconds*0.006+object.position.x)*0.08);
  }
 }
 setAmbient(rgb:readonly number[]|undefined,multiplier=1){if(rgb)this.ambient.color.value.set(rgb[0]*multiplier,rgb[1]*multiplier,rgb[2]*multiplier);this.ambient.enabled.value=!!rgb;this.ambient.directMultiplier.value=1;}
 snapshot(){return {pickups:this.states.length,active:this.states.filter(s=>!s.disabled).length,spawned:this.spawned.size,collected:this.collected.size,counts:this.counts(),totals:{...this.totals},error:this.error??null,
   // The pickups a script made, which it can ask after by the handle it holds them with.
   scripted:this.states.flatMap(state=>{
    const pickup=state.scriptPlacement??state.pickup;
    return pickup.section==='script'?[{id:pickup.id,drawn:!!state.object?.visible}]:[];
   })};}
  dispose(){this.disposed=true;for(const state of this.spawned)this.despawn(state);this.states=[];this.usedSlots.clear();this.lowestFree=0;}
}
/** Asset revenue linkage (authored): each revenue pickup belongs to its nearest
 * for-sale property within half a kilometre. Native linkage is script state. */
export function linkRevenue(revenue:ScmPickup,forSale:readonly ScmPickup[]){
 let best:ScmPickup|undefined,bestDistance=500;
 for(const property of forSale){
  const d=Math.hypot(property.position[0]-revenue.position[0],property.position[1]-revenue.position[1],property.position[2]-revenue.position[2]);
  if(d<bestDistance){bestDistance=d;best=property;}
 }
 return best;
}
