import {test,expect} from '@playwright/test';
import {endStoryMission} from './freeRoam';

// CTaskSimpleUseGun::RequirePistolWhip: firing at a ped within a unit in front swings the gun butt instead of shooting.
test('firing a pistol at a ped in reach pistol-whips it with GUN_BUTT and spends no round',async({page})=>{
 test.setTimeout(120000);const errors:string[]=[];page.on('pageerror',e=>errors.push(e.message));
 await page.goto('/');await page.getByRole('button',{name:'Explore San Andreas',exact:true}).click({timeout:90000});
 const state=()=>page.evaluate(()=>(window as any).__game.state());
 await expect.poll(async()=>{const s=await state();return !!s.weapons?.ready&&!!s.nativeCharacter&&(s.pedestrians?.people?.length??0)>0;},{timeout:60000}).toBe(true);
 // INTRO takes CJ into the police car a few seconds in and holds his controls; this plays on in free roam.
 await endStoryMission(page);
 await page.keyboard.press('Backquote');await page.locator('[data-weapon="22"]').click();await expect.poll(async()=>(await state()).weapons.ready).toBe(true);
 // Face CJ and the camera one way.
 await page.evaluate(()=>(window as any).__game.turnPlayer(Math.PI));
 const s0=await state(),h=s0.player.heading,at={x:s0.player.position.x+Math.sin(h)*.8,y:s0.player.position.y,z:s0.player.position.z+Math.cos(h)*.8};
 // Street civilians arrive once the popcycle targets and the zone roster exist; the debug ped is one of them.
 await expect.poll(async()=>(await state()).pedestrians.people.some((p:any)=>!p.officer&&p.health>0),{timeout:60000}).toBe(true);
 const id=await page.evaluate(([x,y,z])=>(window as any).__game.placePed(x,y,z),[at.x,at.y,at.z]);expect(id).not.toBeNull();
 await page.waitForFunction(id=>{
  const crowd=(window as any).__game.pedestrians();
  return crowd.playerPedScanner.entities.some((ped:any)=>ped?.id===id);
 },id);
 const ped=async()=>(await state()).pedestrians.people.find((p:any)=>p.id===id);
 const clip=(await state()).weapons.clip;
 await page.mouse.move(700,450);await page.mouse.down();await page.waitForTimeout(40);await page.mouse.up();
 await expect.poll(async()=>(await state()).nativeCharacter.reaction,{timeout:5000,intervals:[30]}).toBe('gun_butt');
 // melee.dat PISTOL_WHIP lands on frame 7 for 10 before the player's attack stat and plays the victim's hit clip.
 await expect.poll(async()=>(await ped())?.reaction,{timeout:5000,intervals:[30]}).toBe('hita_2');
 await expect.poll(async()=>(await ped())?.health).toBeLessThan(100);
 expect((await state()).weapons.clip).toBe(clip);
 expect(errors).toEqual([]);
});

test('a gun butt hits whoever is in reach at contact and a fresh press can swing again',async({page},testInfo)=>{
 await page.goto('/');await page.getByRole('button',{name:'Explore San Andreas',exact:true}).click({timeout:60000});
 await endStoryMission(page);
 await page.keyboard.press('Backquote');await page.locator('[data-weapon="22"]').click();
 const actors=await page.evaluate(()=>{
  const g=(window as any).__game,m=g.missionForProfiling();
  m.runtime.world.setPedCoordinates(1,2494,-1678,-100);
  return [m.peds.create(4,'MALE01',{x:2494,y:-1676,z:-100}),m.peds.create(5,'MALE01',{x:2497,y:-1676,z:-100})];
 });
 await page.waitForFunction(ids=>{
  const g=(window as any).__game,m=g.missionForProfiling();
  return g.weapons().ready&&!g.state().terrainHold&&g.sim.player.grounded&&ids.every(id=>{
   const p=m.peds.entity(id);
   return p?.alpha>240&&p.view.hasHitSpheres&&!p.collisionWait&&g.pedestrians().playerPedScanner.entities.includes(p);
  });
 },actors);
 const expected=await page.evaluate(ids=>{
  const g=(window as any).__game,m=g.missionForProfiling(),w=g.weapons(),crowd=g.pedestrians();
  const before=g.sim.player.position;
  g.render().yaw=0;g.sim.player.heading=Math.PI;
  const place=(id:number,side:number,ahead:number)=>{
   const p=m.peds.entity(id),position={x:before.x+side,y:before.y,z:before.z-ahead};
   m.runtime.world.freezePedPosition(id,true);
   Object.assign(p,{decisionMaker:6,health:100,armour:0,defendMult:1,down:0,stagger:0});
   Object.assign(p.actor.player,{position,previous:{...position},heading:0});
   const center={...position,y:position.y+.9};
   p.body.setTranslation(center,true);p.body.setNextKinematicTranslation(center);p.collider.setTranslation(center);
  };
  place(ids[0],0,.8);place(ids[1],2,1.4);
  const view=g.render().nativeCharacter,afterRender=g.render().afterRender;
  const flashes=new Set<any>();
  view.hand().traverse((node:any)=>{
   for(const material of [node.material??[]].flat()){
    if(material.map?.name.toLowerCase().startsWith('muzzle'))flashes.add(material);
   }
  });
  const result=g.gunButtContact={stances:[] as boolean[],resolved:0,hits:[] as number[],frames:0,aimRenewed:false,flashed:false,place};
  g.render().afterRender=()=>{
   afterRender?.();
   if(view.reactionName==='gun_butt'){
    result.frames++;
    result.aimRenewed||=view.pointArm?.target===1;
    result.flashed||=[...flashes].some(material=>material.visible);
   }
  };
  const swing=w.onPistolWhip,contact=w.resolveStrike,damage=crowd.damageCollider;
  w.onPistolWhip=(crouched:boolean)=>{
   const duration=swing?.(crouched);
   if(result.stances.push(crouched)===1)queueMicrotask(()=>{place(ids[0],2,1.4);place(ids[1],0,.8);});
   return duration;
  };
  w.resolveStrike=function(...args:unknown[]){result.resolved++;return contact.apply(this,args);};
  crowd.damageCollider=function(...args:any[]){
   const hit=damage.apply(this,args);
   if(hit&&args[4]?.pistolWhip)result.hits.push(args[0]);
   return hit;
  };
  return {handles:ids.map(id=>m.peds.entity(id).collider.handle),clip:w.inventory.ammo.get(22).clip,flashMaterials:flashes.size};
 },actors);
 expect(expected.flashMaterials).toBeGreaterThan(0);
 await page.mouse.move(700,450);await page.mouse.down({button:'right'});
 try{
  await page.waitForFunction(()=>{
   const g=(window as any).__game;
   return g.weapons().aiming&&g.render().nativeCharacter.pointArm?.target===1;
  });
  await page.keyboard.press('ControlLeft');
  await page.waitForFunction(()=>(window as any).__game.gunButtContact.frames>0);
  await page.screenshot({path:testInfo.outputPath('gun-butts.png')});
  await page.waitForFunction(()=>{
   const g=(window as any).__game;
   return g.gunButtContact.resolved===1&&g.weapons().inventory.cooldown<=0;
  });
  const observed=await page.evaluate(()=>{
   const {hits,aimRenewed,flashed}=(window as any).__game.gunButtContact;
   return {hits,aimRenewed,flashed};
  });
  expect.soft(observed).toEqual({hits:[expected.handles[1]],aimRenewed:false,flashed:false});
  await page.evaluate(ids=>{
   const {place}=(window as any).__game.gunButtContact;
   place(ids[1],2,1.4);place(ids[0],0,.8);
  },actors);
  await page.keyboard.press('KeyC');
  await page.waitForFunction(()=>(window as any).__game.sim.player.crouched);
  await page.keyboard.press('ControlLeft');
  await page.waitForFunction(()=>{
   const g=(window as any).__game;
   return g.gunButtContact.resolved===2||g.weapons().inventory.shots>0;
  });
  const final=await page.evaluate(()=>{
   const g=(window as any).__game,w=g.weapons(),{stances,hits}=g.gunButtContact;
   return {stances,hits,clip:w.inventory.ammo.get(22).clip};
  });
  expect(final).toEqual({stances:[false,true],hits:[expected.handles[1],expected.handles[0]],clip:expected.clip});
 }finally{await page.mouse.up({button:'right'});}
});

test.describe('touch aim',()=>{
 test.use({hasTouch:true});
 test('a gun butt turns toward a moving locked target before contact',async({page},testInfo)=>{
  await page.goto('/?touch=1');
  await page.getByRole('button',{name:'Explore San Andreas',exact:true}).click({timeout:60000});
  await endStoryMission(page);
  const id=await page.evaluate(()=>{
   const g=(window as any).__game,m=g.missionForProfiling();
   m.runtime.world.givePedWeapon(1,22,34);
   m.runtime.world.setPedCurrentWeapon(1,22);
   m.runtime.world.setPedCoordinates(1,2494,-1678,-100);
   return m.peds.create(4,'MALE01',{x:2494,y:-1675,z:-100});
  });
  await page.waitForFunction(id=>{
   const g=(window as any).__game,p=g.missionForProfiling().peds.entity(id);
   return p?.alpha>240&&p.view.hasHitSpheres&&!p.collisionWait&&g.weapons().ready&&g.sim.player.grounded&&!g.state().terrainHold;
  },id);
  await page.evaluate(id=>{
   const g=(window as any).__game,m=g.missionForProfiling(),p=m.peds.entity(id),w=g.weapons();
   const at={...g.sim.player.position},view=g.render();
   m.runtime.world.freezePedPosition(id,true);
   Object.assign(p,{decisionMaker:6,health:100,armour:0,defendMult:1,down:0,stagger:0});
   const place=(x:number,z:number)=>{
    const position={x:at.x+x,y:at.y,z:at.z+z},center={...position,y:position.y+.9};
    Object.assign(p.actor.player,{position,previous:{...position},heading:0});
    p.body.setTranslation(center,true);p.body.setNextKinematicTranslation(center);
   };
   g.sim.player.heading=Math.PI;view.yaw=0;view.pitch=0;
   place(.24,-.78);
   const swing=w.onPistolWhip,resolve=w.resolveStrike;
   const sample=g.lockedGunButt={started:false,impact:null as null|{error:number;cameraError:number;health:number},clip:w.inventory.ammo.get(22).clip};
   w.onPistolWhip=(crouched:boolean)=>{
    sample.started=true;
    queueMicrotask(()=>place(.95,-.29));
    return swing?.(crouched);
   };
   w.resolveStrike=function(...args:unknown[]){
    const result=resolve.apply(this,args),player=g.sim.player;
    const target=p.actor.player.position,heading=Math.atan2(target.x-player.position.x,target.z-player.position.z);
    const error=(value:number)=>Math.abs(Math.atan2(Math.sin(heading-value),Math.cos(heading-value)));
    sample.impact={error:error(player.heading),cameraError:error(view.yaw+Math.PI),health:p.health};
    return result;
   };
  },id);
  const aim=page.locator('.touch-button.aim'),fire=page.locator('.touch-button.fire:not([hidden])');
  await aim.dispatchEvent('pointerdown',{pointerType:'touch',pointerId:9});
  await aim.dispatchEvent('pointerup',{pointerType:'touch',pointerId:9});
  await page.waitForFunction(id=>{
   const g=(window as any).__game,p=g.missionForProfiling().peds.entity(id),target=g.render().aimAssist;
   return target&&Math.hypot(target.x-p.actor.player.position.x,target.z-p.actor.player.position.z)<.3;
  },id);
  await fire.dispatchEvent('pointerdown',{pointerType:'touch',pointerId:10});
  try{await page.waitForFunction(()=>(window as any).__game.lockedGunButt.started||!!(window as any).__game.weapons().inventory.shots);}
  finally{await fire.dispatchEvent('pointerup',{pointerType:'touch',pointerId:10});}
  await expect.poll(()=>page.evaluate(()=>(window as any).__game.lockedGunButt.started)).toBe(true);
  await page.waitForFunction(()=>(window as any).__game.lockedGunButt.impact!==null);
  const result=await page.evaluate(()=>{
   const g=(window as any).__game,w=g.weapons();
   return {...g.lockedGunButt,clipAfter:w.inventory.ammo.get(22).clip};
  });
  expect.soft(result.impact.cameraError).toBeGreaterThan(.45);
  expect.soft(result.impact.error).toBeLessThan(.12);
  expect.soft(result.impact.health).toBeLessThan(100);
  expect(result.clipAfter).toBe(result.clip);
  await page.screenshot({path:testInfo.outputPath('locked-gun-butt.png')});
 });
});
