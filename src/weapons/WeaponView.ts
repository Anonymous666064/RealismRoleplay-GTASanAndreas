import {Group,Matrix4,Mesh,MeshBasicMaterial,SphereGeometry,Vector3} from 'three';
import type {Scene} from 'three';
import {bindAnimation} from '../animation/bind';
import {modelObject} from '../assets/ModelObjects';
import {WorldDownloadError} from '../assets/binary';
import {openWeaponAssets,type WeaponAssets} from './assets';
import {THROWN_KINDS,weaponById,type WeaponDefinition} from './catalog';
import {WEAPON_ANIM_GROUPS,WEAPON_FLAG,hasWeaponFlag} from './weaponData';
import type {NativeCharacter} from '../render/NativeCharacter';
import type {WeaponSystem} from './WeaponSystem';
/** Guns whose poses come from native animation association groups. */
const groupedKind=(kind:string)=>['bullet','shotgun','flame','spray','extinguisher','rocket','guided'].includes(kind);
const upperBodyKind=(kind:string)=>['bullet','shotgun','flame','spray','extinguisher'].includes(kind);
interface WornGoggles {id:number;owner:NativeCharacter;object?:ReturnType<typeof modelObject>}
/** RenderWeaponPedsForPC left gun: left-hand matrix, 180 degrees about X, then (0.04,-0.05,0). */
const LEFT_WEAPON=new Matrix4().makeRotationX(Math.PI).multiply(new Matrix4().makeTranslation(.04,-.05,0));
/** Position the pack on the assembled player's Spine bone, compensating for the rest tilt of Spine1. */
const PARACHUTE_PACK_BONE=2;
const PARACHUTE_PACK=new Matrix4().makeTranslation(.24,-.12,0).multiply(new Matrix4().makeRotationY(Math.PI/2));
const WEAPON_DOWNLOAD_RETRY_MS=2000;
export class WeaponView {
 private catalog?:ReturnType<typeof openWeaponAssets>;
 private retryEquipAt?:number;
 private held?:ReturnType<typeof modelObject>;
 private heldPivot?:Group;
 private leftHeld?:ReturnType<typeof modelObject>;
 private projectileLoads=new Set<number>();
 private assets=new Map<string,WeaponAssets>();
 private projectileViews=new Map<number,ReturnType<typeof modelObject>>();
 private serial=0;private disposed=false;private selected=-1;private equippedKey?:string;private twin=false;
 /** CPlayerData::m_fGunSpinSpeed: the minigun barrel's spin, radians a native time step. */
 gunSpinSpeed=0;
 error?:string;
 icon?:string;
 /** The weapon TXD's first-person crosshair raster as an image URL (sniper and camera). */
 crosshair?:string;
 private owner?:NativeCharacter;
 private effects=new Group();
 private sphere=new SphereGeometry(1,8,6);
 private effectMaterial=new MeshBasicMaterial({color:0xffae3e,transparent:true,opacity:.45,depthWrite:false});
 private particleViews:Mesh[]=[];
 visible=(_left=false)=>true;
 aimDirection?:()=>Vector3;
 /** CCamera::Find3rdPersonCamTargetVector(20, ...): the point on the crosshair ray the arm or torso points at. */
 aimTarget?:()=>Vector3;
 private canopyPlayerClip?:import('../assets/ifp').NativeAnimation;
 private canopyBinding?:ReturnType<typeof bindAnimation>;
 private canopy?:ReturnType<typeof modelObject>;
 private goggles?:WornGoggles;
 /** CPed render: worn goggles use the BONE_HEAD matrix with a (0, 0.084, 0) head-space offset. */
 private updateGoggles(owner:NativeCharacter|undefined){
  const id=this.weapons.vision==='nightvision'?44:this.weapons.vision==='infrared'?45:undefined;
  if(this.goggles&&(this.goggles.id!==id||this.goggles.owner!==owner)){this.goggles.object?.dispose();this.goggles=undefined;}
  if(id===undefined||!owner||this.goggles)return;
  const goggles:WornGoggles={id,owner};this.goggles=goggles;
  const attach=(a:WeaponAssets)=>{if(this.goggles!==goggles||!a.asset||this.disposed)return;const head=owner.hand(5);if(!head)return;const object=modelObject(a.asset.model,a.asset.textures);object.root.traverse(o=>{const index=o.userData.nativeFrame;if(index!==undefined&&a.asset!.model.frames[index].parent<0){o.matrix.identity();o.matrixWorldNeedsUpdate=true;}delete o.userData.nativeFrame;});object.root.rotation.set(0,0,0);object.root.position.set(0,.084,0);head.add(object.root);goggles.object=object;};
  const cached=this.assets.get(this.key(id));if(cached)attach(cached);else void this.loadCatalog().then(c=>c.load(id)).then(a=>{this.assets.set(this.key(id),a);attach(a);}).catch(e=>{if(!this.disposed)this.error=String(e);});
 }
 constructor(private scene:Scene,private character:()=>NativeCharacter|undefined,private base:string,private weapons:WeaponSystem){
  this.loadCatalog();
  scene.add(this.effects);
  // Melee swings play their combo stage's clip from the native group table.
  weapons.meleeClips=combo=>{const m=this.melee(combo);return m?{group:m.file||'ped',hits:m.hits,durations:{attacks:m.attacks.map(c=>c.duration),ground:m.ground?.duration,moving:m.moving?.duration}}:undefined;};
  weapons.onMeleeSwing=(_w,swing,combo)=>{
   const m=this.melee(combo),clip=m&&(swing.kind==='attack'?m.attacks[swing.stage]:m[swing.kind]??m.attacks[0]);
   if(clip)this.character()?.playMeleeReaction(clip.name.toLowerCase(),swing.kind==='ground',swing.kind==='attack'||swing.kind==='moving'&&combo==='UNARMED_3');
  };
  weapons.onUse=w=>{if(w.kind==='melee'&&this.current()?.melee)return;const a=this.current(),crouch=this.weapons.sim.player.crouched&&!!a?.crouchClip,name=(crouch?a!.crouchClip!:a?.clip)?.name.toLowerCase()??w.clip?.toLowerCase()??'';this.character()?.playReaction(name,Math.max(.3,Math.min(this.weapons.inventory.interval,.7)),true);};
  // CTaskSimpleThrowProjectile's clips play at their own pace; the throw task reads their lengths back.
  weapons.onThrowClip=name=>{
   const view=this.character();if(!view)return;
   view.fadingThrowPose=()=>weapons.fadingThrowPose;
   view.playReaction(name);
  };
  weapons.onThrowAborted=name=>{const view=this.character();if(view?.reactionName===name)view.clearReaction();};
  weapons.throwClipSeconds=name=>{const a=this.current();return [a?.clip,a?.throwStart,a?.throwUp].find(c=>c?.name.toLowerCase()===name)?.duration;};
  weapons.throwOrigin=(clip,seconds,offset)=>{
   const view=this.character();if(!view)return undefined;
   if(view.gettingHit)view.update(weapons.sim,1);
   const hand=view.gettingHit?view.boneMatrix(24):view.reactionBoneMatrix(weapons.sim,clip,seconds,24);
   return hand?new Vector3(...offset).applyMatrix4(hand):undefined;
  };
  weapons.inventory.reloadClipSeconds=(id,crouched)=>{const a=this.current();if(!a||this.selected!==id)return undefined;return (crouched?a.crouchReloadClip??a.reloadClip:a.reloadClip)?.duration;};
 }
 private loadCatalog(){
  if(this.catalog)return this.catalog;
  const catalog=this.catalog=openWeaponAssets(this.base);
  void catalog.then(c=>c.weaponData(),error=>{
   if(error instanceof WorldDownloadError&&this.catalog===catalog)this.catalog=undefined;
   throw error;
  }).then(data=>{if(!this.disposed)this.weapons.installNative(data);}).catch(error=>{if(!this.disposed)this.error=String(error);});
  return catalog;
 }
 private key(id:number,group?:string,combo?:string){return `${id}/${group??''}/${combo??''}`;}
 /** The parachute has a melee row in WEAPON.DAT, but its pack and canopy use their own clips. */
 private heldCombo(w:WeaponDefinition){return w.kind==='melee'?this.weapons.inventory.meleeCombo(w.id):undefined;}
 private current(){return this.equippedKey?this.assets.get(this.equippedKey):undefined;}
 private melee(combo?:string){const a=this.current();return combo==='UNARMED'&&a?.standardMelee?a.standardMelee:a?.melee;}
 async equip(id:number){
  this.retryEquipAt=undefined;
  if(this.selected!==id)this.character()?.clearMeleeReaction();
  const generation=++this.serial,w=weaponById(id)!,info=this.weapons.inventory.info(id),group=info?.animGroup&&groupedKind(w.kind)&&WEAPON_ANIM_GROUPS[info.animGroup]?info.animGroup:undefined,twin=!!info&&hasWeaponFlag(info,WEAPON_FLAG.twinPistol);
  const combo=this.heldCombo(w),key=this.key(id,group,combo);
  this.weapons.ready=false;this.selected=id;this.equippedKey=key;this.twin=twin;this.icon=undefined;this.crosshair=undefined;this.error=undefined;this.owner=this.character();this.clearHeld();this.leftHeld?.root.userData.pivot?.removeFromParent();this.leftHeld?.dispose();this.leftHeld=undefined;this.character()?.setWeaponPose();this.character()?.setWeaponAim();this.character()?.setWeaponReload();
  try{
   const cached=this.assets.get(key),assets=cached??await (await this.loadCatalog()).load(id,group,combo);
   if(this.disposed||generation!==this.serial)return;
   if(!cached){this.assets.set(key,assets);while(this.assets.size>8)this.assets.delete(this.assets.keys().next().value!);}
   const url=(raster:{width:number;height:number;data:ArrayLike<number>})=>{const c=document.createElement('canvas');c.width=raster.width;c.height=raster.height;c.getContext('2d')!.putImageData(new ImageData(new Uint8ClampedArray(raster.data),c.width,c.height),0,0);return c.toDataURL();};
   if(assets.icon)this.icon=url(assets.icon);
   if(assets.crosshair)this.crosshair=url(assets.crosshair);
   this.owner=this.character();if(!this.owner){this.weapons.ready=true;return;}
   // The gun aim clips and all three grenade-group clips are partial, so the legs keep walking beneath them.
   const upper=upperBodyKind(w.kind)||THROWN_KINDS.has(w.kind);
   for(const clip of [assets.clip,assets.crouchClip])if(clip)this.owner.installReactions({[clip.name.toLowerCase()]:clip},upper);
   for(const clip of [assets.reloadClip,assets.crouchReloadClip])if(clip)this.owner.installReactions({[clip.name.toLowerCase()]:clip},true);
   for(const clip of [assets.throwStart,assets.throwUp])if(clip)this.owner.installReactions({[clip.name.toLowerCase()]:clip},true);
   // The combo's swings (the style's own block for the fists): each attack, the ground and the moving one.
   for(const melee of [assets.melee,assets.standardMelee])if(melee)for(const clip of [...melee.attacks,melee.ground,melee.moving])if(clip)this.owner.installReactions({[clip.name.toLowerCase()]:clip});
   const attach=(held:ReturnType<typeof modelObject>)=>{held.root.rotation.set(0,0,0);held.root.traverse(o=>{const index=o.userData.nativeFrame;if(index!==undefined&&assets!.asset!.model.frames[index].parent<0){o.matrix.identity();o.matrixWorldNeedsUpdate=true;}delete o.userData.nativeFrame;});};
   if(assets.asset){
    const parachute=w.kind==='parachute',bone=this.owner.hand(parachute?PARACHUTE_PACK_BONE:undefined);
    if(!bone)throw new Error(parachute?'Character has no spine for the parachute pack.':'Character has no right-hand weapon attachment.');
    this.held=modelObject(assets.asset.model,assets.asset.textures);attach(this.held);
    if(parachute){
     const pivot=this.heldPivot=new Group();pivot.name='Parachute pack';pivot.matrixAutoUpdate=false;pivot.matrix.copy(PARACHUTE_PACK);
     pivot.add(this.held.root);bone.add(pivot);
    }else bone.add(this.held.root);
    this.held.root.visible=this.showHeld(w);
    if(twin){const left=this.owner.hand(34);if(!left)throw new Error('Character has no left-hand weapon attachment.');this.leftHeld=modelObject(assets.asset.model,assets.asset.textures);attach(this.leftHeld);const pivot=new Group();pivot.matrixAutoUpdate=false;pivot.matrix.copy(LEFT_WEAPON);pivot.add(this.leftHeld.root);left.add(pivot);this.leftHeld.root.userData.pivot=pivot;}
   }
   if(id===46&&!this.canopy){const asset=await (await this.loadCatalog()).canopy();if(this.disposed||generation!==this.serial)return;this.canopy=modelObject(asset.model,asset.textures);this.canopyBinding=bindAnimation(asset.model,this.canopy.root,asset.clip);this.canopyBinding.sample(0);this.canopyPlayerClip=asset.playerClip;this.scene.add(this.canopy.root);this.canopy.root.visible=false;}
   if(this.canopyPlayerClip)this.owner?.installReactions({para_float:this.canopyPlayerClip});
   this.error=undefined;this.weapons.ready=true;
  }catch(e){
   if(generation!==this.serial||this.disposed)return;
   this.error=String(e);
   if(e instanceof WorldDownloadError)this.retryEquipAt=performance.now()+WEAPON_DOWNLOAD_RETRY_MS;
  }
 }
 private clearHeld(){this.held?.dispose();this.held=undefined;this.heldPivot?.removeFromParent();this.heldPivot=undefined;}
 private showHeld(w:WeaponDefinition){
  if(!this.visible())return false;
  // PutOnGoggles sets m_DontPlaceInHand while the goggles are worn.
  if((w.kind==='nightvision'||w.kind==='infrared')&&this.weapons.vision)return false;
  if(!THROWN_KINDS.has(w.kind))return true;
  // The projectile takes over at the release frame. A fresh throwable returns to the hand after recovery.
  const ammo=this.weapons.inventory.ammo.get(w.id);
  return !!ammo&&ammo.clip+ammo.reserve>0&&this.weapons.throwRecoveryWeapon!==w.id;
 }
 muzzle(left=false){let muzzle:import('three').Object3D|undefined;(left&&this.leftHeld?this.leftHeld:this.held)?.root.traverse(o=>{if(o.name.toLowerCase()==='gunflash')muzzle=o;});return muzzle?.getWorldPosition(new Vector3());}
 /** CPlayerPed::ProcessControl's minigun spin (0.025 a time step up to 0.45 while the use-gun task runs, 0.003 down
  * without it) and CPed::PreRenderAfterTest turning the held gun's minigun2 frame about its X axis by TimeStep × spin. */
 stepGunSpin(dt:number,using:boolean){
  const step=dt*50;
  this.gunSpinSpeed=using?Math.min(.45,this.gunSpinSpeed+step*.025):Math.max(0,this.gunSpinSpeed-step*.003);
  if(this.selected!==38||!this.gunSpinSpeed)return;
  let barrel:import('three').Object3D|undefined;this.held?.root.traverse(o=>{if(!barrel&&o.name.toLowerCase()==='minigun2')barrel=o;});
  barrel?.rotateX(step*this.gunSpinSpeed);
 }
 update(){
  const owner=this.character(),inventory=this.weapons.inventory;
  // WEAPON.DAT loading, a learned fight style or a gun skill change can replace the equipped animation group.
  const info=inventory.info(),w=inventory.weapon,group=info?.animGroup&&groupedKind(w.kind)&&WEAPON_ANIM_GROUPS[info.animGroup]?info.animGroup:undefined;
  const key=this.key(w.id,group,this.heldCombo(w)),twin=!!info&&hasWeaponFlag(info,WEAPON_FLAG.twinPistol);
  const retry=this.retryEquipAt!==undefined&&performance.now()>=this.retryEquipAt&&navigator.onLine!==false;
  if(owner&&(owner!==this.owner||key!==this.equippedKey||twin!==this.twin||retry))void this.equip(w.id);
  const a=this.current(),crouched=this.weapons.sim.player.crouched,reloading=inventory.reloading,whipping=this.weapons.pistolWhipping;
  const weaponPoseAllowed=owner?.canPlayWeaponPose(this.weapons.sim);
  const reloadClip=a&&(crouched&&a.crouchReloadClip&&info&&hasWeaponFlag(info,WEAPON_FLAG.crouchFire)?a.crouchReloadClip:a.reloadClip);
  owner?.setWeaponReload(weaponPoseAllowed&&reloading&&reloadClip?reloadClip.name.toLowerCase():undefined,reloadClip?this.reloadProgress(reloadClip.duration):0);
  // The PISTOLWHIP transition calls AbortIK so the arm and look chains blend out during the strike.
  const aimed=weaponPoseAllowed&&!whipping&&!reloading&&(this.weapons.aiming||inventory.cooldown>0)&&upperBodyKind(w.kind);
  const armAim=!!weaponPoseAllowed&&!whipping&&!crouched&&!!info&&hasWeaponFlag(info,WEAPON_FLAG.aimWithArm);
  owner?.setWeaponAim(aimed?this.aimDirection?.():undefined,this.twin,armAim,aimed?this.aimTarget?.():undefined);
  const pose=a&&(crouched&&a.crouchClip?a.crouchClip:a.clip);
  // CTaskSimpleUseGun holds the fire clip at weapon.dat's loop start (the crouched row for the crouch clip) while aiming.
  const loopStart=info&&pose?(pose===a?.crouchClip?info.loop2.start:info.loop.start):undefined;
  const weaponPose=this.weapons.parachute?'para_float':this.weapons.stealthTarget()?'kill_partial':this.weapons.aiming&&!whipping?(pose?.name.toLowerCase()??w.clip?.toLowerCase()):undefined;
  owner?.setWeaponPose(weaponPoseAllowed?weaponPose:undefined,loopStart);
  const flash=!whipping&&inventory.cooldown>inventory.interval-.065;
  if(this.held)for(const b of this.held.materialBindings)if(b.source.texture.toLowerCase().startsWith('muzzle'))b.material.visible=flash&&this.weapons.lastHand==='right';
  if(this.leftHeld)for(const b of this.leftHeld.materialBindings)if(b.source.texture.toLowerCase().startsWith('muzzle'))b.material.visible=flash&&this.weapons.lastHand==='left';
  if(this.held)this.held.root.visible=this.showHeld(w);
  this.updateGoggles(owner);if(this.goggles?.object)this.goggles.object.root.visible=this.visible();
  if(this.leftHeld)this.leftHeld.root.visible=this.visible(true);
  const active=new Set(this.weapons.projectiles.map(p=>p.id));for(const [id,view] of this.projectileViews)if(!active.has(id)){view.dispose();this.projectileViews.delete(id);}
  for(const p of this.weapons.projectiles){let view=this.projectileViews.get(p.id);const loaded=[...this.assets.entries()].find(([k])=>k.startsWith(`${p.weapon}/`))?.[1],asset=loaded?.projectileAsset??loaded?.asset;if(!asset&&!this.projectileLoads.has(p.weapon)){this.projectileLoads.add(p.weapon);void this.loadCatalog().then(c=>c.load(p.weapon)).then(a=>{if(!this.disposed)this.assets.set(this.key(p.weapon),a);}).catch(e=>{if(!this.disposed)this.error=String(e);});}if(!view&&asset){view=modelObject(asset.model,asset.textures);this.scene.add(view.root);this.projectileViews.set(p.id,view);}if(view){view.root.position.set(p.position.x,p.position.y,p.position.z);if(p.weapon===35||p.weapon===36)view.root.quaternion.setFromUnitVectors(new Vector3(0,1,0),new Vector3(p.velocity.x,p.velocity.y,p.velocity.z).normalize());}}
  let particle=0;for(const effect of this.weapons.effects){
   // Bullet lines draw as CBulletTraces streaks (NativeBulletTracesMesh).
   if(effect.kind==='tracer')continue;
   // Native FX systems draw impacts, explosions, fire and area weapons once effects.fxp has loaded.
   if(this.weapons.fx?.ready)continue;
   let mesh=this.particleViews[particle++];if(!mesh){mesh=new Mesh(this.sphere,this.effectMaterial.clone());this.particleViews.push(mesh);this.effects.add(mesh);}
   const material=mesh.material as MeshBasicMaterial;material.color.set(effect.kind==='extinguisher'?0xeeeeee:effect.kind==='gas'?0xa8ba89:effect.kind==='spray'?0x983dcc:0xff9f24);material.opacity=effect.kind==='explosion'?Math.min(.8,effect.life):.45;
   mesh.visible=true;mesh.position.set(effect.to.x,effect.to.y,effect.to.z);mesh.scale.setScalar(effect.kind==='explosion'?effect.radius*(1-effect.life/.9):effect.radius);
   if(['spray','extinguisher','flame'].includes(effect.kind)&&new Vector3().subVectors(effect.to,effect.from).length()>.1){mesh.position.lerp(new Vector3(effect.from.x,effect.from.y,effect.from.z),.5);mesh.lookAt(effect.to.x,effect.to.y,effect.to.z);mesh.scale.z=Math.hypot(effect.to.x-effect.from.x,effect.to.y-effect.from.y,effect.to.z-effect.from.z)/2;}
  }
  for(let i=particle;i<this.particleViews.length;i++)this.particleViews[i].visible=false;
  if(this.canopy&&owner){this.canopy.root.visible=this.weapons.parachute;if(this.weapons.parachute){this.canopy.root.position.copy(owner.root.position);this.canopy.root.rotation.y=owner.root.rotation.y;}}
 }
 /** Native reloads run the clip once (twice for twin pistols) across the reload timer. */
 private reloadProgress(clipSeconds:number){
  const inventory=this.weapons.inventory,total=inventory.reloadTotal,elapsed=total-inventory.reloading;if(!total)return 0;
  if(!inventory.native||!(clipSeconds>0))return 1-inventory.reloading/total;
  return elapsed<clipSeconds*(this.twin?2:1)?elapsed%clipSeconds/clipSeconds:1;
 }
 dispose(){this.disposed=true;this.serial++;this.goggles?.object?.dispose();this.goggles=undefined;this.clearHeld();this.leftHeld?.root.userData.pivot?.removeFromParent();this.leftHeld?.dispose();this.canopy?.dispose();for(const v of this.projectileViews.values())v.dispose();for(const p of this.particleViews)(p.material as MeshBasicMaterial).dispose();this.effects.removeFromParent();this.sphere.dispose();this.effectMaterial.dispose();this.assets.clear();}
}
