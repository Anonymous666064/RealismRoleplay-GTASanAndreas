import {test,expect,type Page} from '@playwright/test';
import {endStoryMission} from './freeRoam';
import {PED_PIECE} from '../../src/combat/nativeDamageAnim';

async function placeInCrosshair(page:Page,id:number){
 await page.evaluate(async({id,torso})=>{
  const g=(window as any).__game,p=g.pedestrians().people.find((p:any)=>p.id===id),cam=g.render().camera,q=g.sim.player.position;
  const path='/src/input/aimAssist.ts', {AIM_CROSSHAIR_NDC}=await import(/* @vite-ignore */ path);
  const old=p.actor.player.position,chest=p.view.hitSpheres().find((sphere:any)=>sphere.piece===torso)?.center;
  if(!chest)throw new Error('Aim target torso not posed');
  const ray=cam.position.clone().set(AIM_CROSSHAIR_NDC.x,AIM_CROSSHAIR_NDC.y,.5).unproject(cam).sub(cam.position).normalize();
  const at=ray.multiplyScalar(cam.position.distanceTo(q)+5).add(cam.position);
  const position={x:at.x-(chest.x-old.x),y:at.y-(chest.y-old.y),z:at.z-(chest.z-old.z)};
  Object.assign(p.actor.player,{position,previous:{...position},heading:Math.atan2(q.x-position.x,q.z-position.z)});
  const center={...position,y:position.y+.9};
  p.body.setTranslation(center,true);p.body.setNextKinematicTranslation(center);p.collider.setTranslation(center);
 },{id,torso:PED_PIECE.torso});
}

test('right mouse aim starts ordinary flight in the playable world',async({page})=>{
 test.setTimeout(120000);
 await page.goto('/');
 await page.getByRole('button',{name:'Explore San Andreas',exact:true}).click({timeout:60000});
 await endStoryMission(page);
 await page.waitForFunction(()=>(window as any).__game.sim.player.grounded);
 await page.keyboard.press('Backquote');
 await page.locator('[data-weapon="22"]').click();
 await page.waitForFunction(()=>(window as any).__game.weapons().ready);
 const id=await page.evaluate(async()=>{
  const g=(window as any).__game,crowd=g.pedestrians(),q=g.sim.player.position;
  const path='/src/ped/nativeDecisionMaker.ts', {TASK,EVENT}=await import(/* @vite-ignore */ path);
  const p=await crowd.spawnScripted('MALE01',q,0);
  if(!p)throw new Error('Civilian model unavailable');
  p.frozen=true;p.mission=false;p.order=undefined;p.decisionMaker=999;
  const choice=(task:number)=>({task,chances:[100,100,100,100],onFoot:true,inVehicle:false});
  crowd.scriptDecisionMaker=(id:number)=>id===999?new Map([[EVENT.gunAimedAt,[choice(TASK.fleeEntity)]]]):
   id===998?new Map([[EVENT.seenPanickedPed,[choice(TASK.smartFleeEntity)]]]):undefined;
  return p.id;
 });
 await page.mouse.move(720,450);
 await page.mouse.down({button:'right'});
 try{
  await page.waitForFunction(()=>(window as any).__game.weapons().aiming);
  await placeInCrosshair(page,id);
  await page.waitForFunction(id=>{
   const g=(window as any).__game,p=g.pedestrians().people.find((p:any)=>p.id===id);
   return p?.fleePlayer?.direct?.phase==='hop'&&p.event?.type===31;
  },id,{timeout:5000});
 }finally{await page.mouse.up({button:'right'});}
 const start=await page.evaluate(id=>{
  const g=(window as any).__game,p=g.pedestrians().people.find((p:any)=>p.id===id);
  const q=p.actor.player.position;
  const ground=g.groundAt(q.x,q.z,g.sim.player.position.y+4);
  if(typeof ground!=='number')throw new Error('Civilian flight ground not streamed');
  q.y=ground+.03;p.actor.player.previous={...q};
  const center={...q,y:q.y+.9};
  p.body.setTranslation(center,true);p.body.setNextKinematicTranslation(center);p.collider.setTranslation(center);
  p.collisionWait=undefined;
  p.frozen=false;
  return {...q};
 },id);
 await page.waitForFunction(({id,start})=>{
  const p=(window as any).__game.pedestrians().people.find((p:any)=>p.id===id);
  if(!p?.fleePlayer?.direct)return false;
  const q=p.actor.player.position;
  return Math.hypot(q.x-start.x,q.z-start.z)>.2;
 },{id,start},{timeout:5000});
 const witness=await page.evaluate(async id=>{
  const g=(window as any).__game,crowd=g.pedestrians(),runner=crowd.people.find((p:any)=>p.id===id);
  const q=runner.actor.player.position;
  const p=await crowd.spawnScripted('MALE01',{...q,x:q.x+2},0);
  if(!p)throw new Error('Panic witness model unavailable');
  p.frozen=true;p.decisionMaker=998;
  const observed={panic:false,fled:false},note=crowd.noteEvent.bind(crowd);
  crowd.noteEvent=(ped:any,type:number)=>{
   if(ped===p&&type===65)observed.panic=true;
   note(ped,type);
  };
  g.panicWitness=()=>({...observed,fled:p.flee>0});
  return p.id;
 },id);
 expect(witness).not.toBe(id);
 await page.keyboard.down('KeyW');
 try{
  await page.waitForFunction(()=>(window as any).__game.panicWitness().panic,undefined,{timeout:5000});
 }finally{await page.keyboard.up('KeyW');}
 expect(await page.evaluate(()=>(window as any).__game.panicWitness())).toEqual({panic:true,fled:false});
});

test('aiming at a scripted cop reports the crime and runs its configured response',async({page})=>{
 test.setTimeout(120000);
 await page.goto('/');
 await page.getByRole('button',{name:'Explore San Andreas',exact:true}).click({timeout:60000});
 await endStoryMission(page);
 await page.waitForFunction(()=>(window as any).__game.sim.player.grounded);
 await page.keyboard.press('Backquote');
 await page.locator('[data-weapon="22"]').click();
 await page.waitForFunction(()=>(window as any).__game.weapons().ready);
 const id=await page.evaluate(async()=>{
  const g=(window as any).__game,crowd=g.pedestrians(),q=g.sim.player.position;
  const path='/src/ped/nativeDecisionMaker.ts', {TASK,EVENT}=await import(/* @vite-ignore */ path);
  const wantedPath='/src/simulation/nativeWanted.ts', {CRIME}=await import(/* @vite-ignore */ wantedPath);
  const p=await crowd.spawnScripted('lapd1',q,0);
  if(!p)throw new Error('Cop model unavailable');
  p.officer=true;p.frozen=true;p.order=undefined;p.decisionMaker=999;
  g.aimCrimeReported=false;
  const crime=crowd.law.crime.bind(crowd.law);
  crowd.law.crime=(type:number,victim?:string,dontCare?:boolean)=>{
   if(type===CRIME.aimGun&&victim===`ped:${p.id}`)g.aimCrimeReported=true;
   return crime(type,victim,dontCare);
  };
  crowd.scriptDecisionMaker=(id:number)=>id===999?new Map([[EVENT.gunAimedAt,[
   {task:TASK.handsUp,chances:[100,100,100,100],onFoot:true,inVehicle:false}
  ]]]):undefined;
  return p.id;
 });
 await page.mouse.move(720,450);
 await page.mouse.down({button:'right'});
 try{
  await page.waitForFunction(()=>(window as any).__game.weapons().aiming);
  await placeInCrosshair(page,id);
  await page.waitForFunction(id=>{
   const g=(window as any).__game,p=g.pedestrians().people.find((p:any)=>p.id===id);
   return g.aimCrimeReported&&p?.gunAimPose?.clip==='handsup';
  },id,{timeout:5000});
 }finally{await page.mouse.up({button:'right'});}
});

test('a civilian with a gun aimed at it turns, raises its hands, then walks away',async({page})=>{
 test.setTimeout(120000);await page.goto('/models.html');
 const result=await page.evaluate(async()=>{
  const [{WorldPedestrians},{WantedSystem},{Simulation},{THREE,RAPIER}]=await Promise.all(['/src/simulation/WorldPedestrians.ts','/src/simulation/WantedSystem.ts','/src/simulation/Simulation.ts','/tests/fixtures/native-render-dependencies.ts'].map(p=>import(p)));
  await RAPIER.init();const sim=new Simulation(),scene=new THREE.Scene(),law=new WantedSystem();sim.world.createCollider(RAPIER.ColliderDesc.cuboid(200,.5,200).setTranslation(2490,12,1680));sim.respawn={x:2490,y:12.55,z:1680};sim.resetPlayer();sim.world.step();
  const crowd=new WorldPedestrians(sim,scene,new URL('/play/world/',location.href).href,()=>undefined,law);
  try{
   for(let i=0;i<200&&!crowd.snapshot().people.some((p:any)=>!p.officer&&p.decisionMaker!==3&&!p.gang);i++){crowd.update(i*1600);await new Promise(r=>setTimeout(r,20));}
   const tick=()=>{crowd.beforeStep(1/50,[]);sim.world.step();crowd.afterStep();};
   const ped=crowd.snapshot().people.find((p:any)=>!p.officer&&p.decisionMaker!==3&&!p.gang);
   const handle=ped.handle;
   // Six units in front of the ped, as CPedIntelligence::IsInSeeingRange needs.
   const aimer={x:ped.position.x+Math.sin(ped.heading)*6,y:ped.position.y,z:ped.position.z+Math.cos(ped.heading)*6};
   sim.player.position={...aimer};
   const behind={x:ped.position.x-Math.sin(ped.heading)*6,y:ped.position.y,z:ped.position.z-Math.cos(ped.heading)*6};
   const unseen=crowd.gunAimedAt(handle,behind);
   const affected=crowd.gunAimedAt(handle,aimer);
   const phases:string[]=[];let handsUp:number|null=null,walkedTo:any=null;
   for(let i=0;i<50*18;i++){
    tick();crowd.gunAimedAt(handle,aimer);
    const s=crowd.snapshot().people.find((p:any)=>p.id===ped.id);const phase=s?.gunReact??'none';
    if(phases.at(-1)==='wander'&&phase!=='wander')walkedTo={...s.position};
    if(phases.at(-1)!==phase)phases.push(phase);
    if(phase==='handsUp'&&handsUp===null)handsUp=i;
   }
   return {unseen,affected,phases,start:ped.position,end:walkedTo,aimer};
  }finally{crowd.dispose();sim.dispose();}
 });
 expect(result.unseen).toBe(false);expect(result.affected).toBe(true);
 // CTaskComplexReactToGunAimedAt: face the aimer (instant when already facing it), hands up, walk off for 10 s.
 // A ped that wanders back into view of the still-aiming player reacts again, as the event is raised every frame.
 expect(result.phases.filter((p:string)=>p!=='heading').slice(0,3)).toEqual(['handsUp','wander','none']);
 const away=Math.hypot(result.end.x-result.aimer.x,result.end.z-result.aimer.z)-Math.hypot(result.start.x-result.aimer.x,result.start.z-result.aimer.z);
 expect(away).toBeGreaterThan(3);
});

test('flee by any means keeps the sprint task through firing and recovery windows',async({page})=>{
 test.setTimeout(120000);await page.goto('/models.html');
 const result=await page.evaluate(async()=>{
  const [{WorldPedestrians},{Simulation},{THREE,RAPIER},{TASK,EVENT},{WantedSystem}]=await Promise.all([
   '/src/simulation/WorldPedestrians.ts','/src/simulation/Simulation.ts','/tests/fixtures/native-render-dependencies.ts','/src/ped/nativeDecisionMaker.ts','/src/simulation/WantedSystem.ts'
  ].map(p=>import(/* @vite-ignore */ p)));
  await RAPIER.init();
  const sim=new Simulation(),crowd=new WorldPedestrians(sim,new THREE.Scene(),new URL('/play/world/',location.href).href,()=>undefined,new WantedSystem());
  try{
   sim.world.createCollider(RAPIER.ColliderDesc.cuboid(100,.5,100).setTranslation(2490,12,1680));
   sim.respawn={x:2490,y:12.55,z:1680};sim.resetPlayer();
   const p=await crowd.spawnScripted('MALE01',{x:2490,y:12.55,z:1674},0);
   if(!p)throw new Error('Civilian model unavailable');
   p.collisionWait=undefined;p.order=undefined;p.frozen=true;p.decisionMaker=999;
   const choice=(task:number)=>({task,chances:[100,100,100,100],onFoot:true,inVehicle:false});
   let damageTask=TASK.smartFleeEntity;
   crowd.scriptDecisionMaker=()=>new Map([[EVENT.gunAimedAt,[choice(TASK.fleeAnyMeans)]],[EVENT.damage,[choice(damageTask)]]]);
   const at={...sim.player.position},tick=()=>{crowd.beforeStep(1/60,[]);sim.world.step();crowd.afterStep();};
   sim.world.step();
   const accepted=crowd.gunAimedAt(p.collider.handle,at);
   for(let i=0;i<20;i++)tick();
   const unarmed=p.fleePlayer.shooting.phase==='ready'&&!!p.fleePlayer.tracked;
   crowd.giveWeapon(p,22,100);
   for(let i=0;i<150&&!p.weapon;i++)await new Promise(r=>setTimeout(r,20));
   if(!p.weapon)throw new Error('Pistol unavailable');
   let firingFrames=0;
   while(firingFrames<250&&p.fleePlayer.shooting.phase!=='recover'){tick();firingFrames++;}
   const afterBurst=p.totalAmmo,stillFleeing=p.flee>0&&p.retaliate===0;
   const queued=p.fleePlayer.shooting.shotsLeft;
   for(let i=0;i<120;i++)tick();
   const afterDrain=p.totalAmmo;
   for(let i=0;i<60;i++)tick();
   const afterThreeSeconds=p.totalAmmo;
   for(let i=0;i<180&&p.totalAmmo===afterThreeSeconds;i++)tick();
   const nextBurst=p.totalAmmo;
   const cop=await crowd.spawnScripted('lapd1',{x:2500,y:12.55,z:1674},0);
   if(!cop)throw new Error('Cop model unavailable');
   cop.officer=true;
   const respond=(wanted:boolean,source?:typeof cop)=>{
    p.flee=0;p.event=undefined;p.fleePlayer=undefined;p.wantedByPolice=wanted;
    crowd.damageResponse(p,22,source);
    return p.fleePlayer?.shooting? 'anyMeans':p.fleePlayer?.tracked?'smart':'none';
   };
   const ordinaryCop=respond(false,cop),wantedCop=respond(true,cop),wantedPlayer=respond(true);
   damageTask=TASK.fleeAnyMeans;
   const explicitPlayer=respond(false);
   damageTask=TASK.carDriveMissionFleeScene;
   const onFootDriverDecision=respond(false);
   return {accepted,unarmed,fullWindow:firingFrames>=240&&firingFrames<=242,shotDuringWindow:afterBurst<100,stillFleeing,
    heldFireDuringRecovery:afterThreeSeconds===afterDrain&&afterBurst-afterDrain<=queued,firedAgain:nextBurst<afterThreeSeconds,
    ordinaryCop,wantedCop,wantedPlayer,explicitPlayer,onFootDriverDecision};
  }finally{crowd.dispose();sim.dispose();}
 });
 expect(result).toEqual({accepted:true,unarmed:true,fullWindow:true,shotDuringWindow:true,stillFleeing:true,heldFireDuringRecovery:true,firedAgain:true,
  ordinaryCop:'smart',wantedCop:'anyMeans',wantedPlayer:'smart',explicitPlayer:'anyMeans',onFootDriverDecision:'anyMeans'});
});

test('a shot is heard within 45 units, a silenced one only by peds facing it with a clear view',async({page})=>{
 test.setTimeout(120000);await page.goto('/models.html');
 const result=await page.evaluate(async()=>{
  const [{WorldPedestrians},{WantedSystem},{Simulation},{THREE,RAPIER}]=await Promise.all(['/src/simulation/WorldPedestrians.ts','/src/simulation/WantedSystem.ts','/src/simulation/Simulation.ts','/tests/fixtures/native-render-dependencies.ts'].map(p=>import(p)));
  await RAPIER.init();const sim=new Simulation(),scene=new THREE.Scene(),law=new WantedSystem();sim.world.createCollider(RAPIER.ColliderDesc.cuboid(200,.5,200).setTranslation(2490,12,1680));sim.respawn={x:2490,y:12.55,z:1680};sim.resetPlayer();sim.world.step();
  const crowd=new WorldPedestrians(sim,scene,new URL('/play/world/',location.href).href,()=>undefined,law);
  try{
   const listener=await crowd.spawnScripted('MALE01',{x:2490,y:12.55,z:1686},0);
   if(!listener)throw new Error('Civilian listener unavailable');
   listener.mission=false;listener.party=undefined;listener.decisionMaker=999;
   const flee=(id:number)=>crowd.snapshot().people.find((p:any)=>p.id===id).state==='flee';
   const ped={id:listener.id,position:listener.actor.player.position,heading:listener.actor.player.heading};
   const path='/src/ped/nativeDecisionMaker.ts', {TASK,EVENT}=await import(/* @vite-ignore */ path);
   crowd.scriptDecisionMaker=(id:number)=>id===999?new Map([[EVENT.shotFired,[
    {task:TASK.smartFleeEntity,chances:[100,100,100,100],onFoot:true,inVehicle:false}
   ]]]):undefined;
   const at=(d:number,sign:number)=>({x:ped.position.x+sign*Math.sin(ped.heading)*d,y:ped.position.y+1,z:ped.position.z+sign*Math.cos(ped.heading)*d});
   // CEventGunShot measures range from its firing entity, so move CJ as well as the muzzle.
   const fire=(d:number,sign:number,silent:boolean)=>{const muzzle=at(d,sign);Object.assign(sim.player.position,{x:muzzle.x,y:muzzle.y-1,z:muzzle.z});crowd.gunShot(muzzle,silent);};
   fire(50,1,false);const far=flee(ped.id);
   fire(6,-1,true);const silentBehind=flee(ped.id);
   const between=at(3,1);
   const bystander=sim.world.createRigidBody(RAPIER.RigidBodyDesc.kinematicPositionBased().setTranslation(between.x,between.y,between.z));
   sim.world.createCollider(RAPIER.ColliderDesc.capsule(.5,.3),bystander);
   sim.world.step();
   fire(6,1,true);const silentBlocked=flee(ped.id);
   sim.world.removeRigidBody(bystander);
   const muzzle=at(6,1);
   sim.playerBody.setTranslation(muzzle,true);
   sim.world.step();
   fire(6,1,true);const silentAhead=flee(ped.id);
   return {far,silentBehind,silentBlocked,silentAhead};
  }finally{crowd.dispose();sim.dispose();}
 });
 expect(result).toEqual({far:false,silentBehind:false,silentBlocked:false,silentAhead:true});
});

test('gun aim honors scripted sight, creation type, weapon and decision response',async({page})=>{
 test.setTimeout(120000);await page.goto('/models.html');
 const result=await page.evaluate(async()=>{
  const [{WorldPedestrians},{Simulation},{THREE,RAPIER},{EVENT,TASK},{NativeAcquaintance}]=await Promise.all(['/src/simulation/WorldPedestrians.ts','/src/simulation/Simulation.ts','/tests/fixtures/native-render-dependencies.ts','/src/ped/nativeDecisionMaker.ts','/src/ped/nativeAcquaintance.ts'].map(p=>import(/* @vite-ignore */ p)));
  await RAPIER.init();const sim=new Simulation(),scene=new THREE.Scene();
  sim.world.createCollider(RAPIER.ColliderDesc.cuboid(200,.5,200).setTranslation(2490,12,1680));
  sim.respawn={x:2490,y:12.55,z:1680};sim.resetPlayer();sim.world.step();
  const crowd=new WorldPedestrians(sim,scene,new URL('/play/world/',location.href).href,()=>undefined) as any;
  try{
   for(let i=0;i<200&&crowd.people.filter((p:any)=>!p.officer&&!p.gang).length<2;i++){crowd.update(i*1600);await new Promise(r=>setTimeout(r,20));}
   const [p,other]=crowd.people.filter((p:any)=>!p.officer&&!p.gang);if(!p||!other)throw new Error('not enough civilians');
   p.decisionMaker=999;p.actor.player.heading=0;let task=TASK.none;
   crowd.scriptDecisionMaker=()=>new Map([[EVENT.gunAimedAt,[{task,chances:[100,100,100,100],onFoot:true,inVehicle:true}]]]);
   const reset=()=>{p.mission=false;p.weapon=undefined;p.ranges=undefined;p.flee=0;p.fleePlayer=undefined;p.retaliate=0;p.event=undefined;p.highestEvent=undefined;p.gunReact=undefined;p.acquaintance=undefined;crowd.inPlayerGroup=undefined;crowd.sameScriptGroup=undefined;task=TASK.none;};
   const aim=(distance:number)=>{const q=p.actor.player.position;return crowd.gunAimedAt(p.collider.handle,{x:q.x,y:q.y,z:q.z+distance});};
   const state=()=>({fight:p.retaliate>0,flee:p.flee>0,event:p.event?.type??null});
   reset();p.ranges={sense:5};const shortRange=aim(6);
   reset();p.ranges={sense:30};task=TASK.reactToGunAimedAt;const extendedRange=aim(20);
   reset();p.weapon={info:{type:22}};aim(6);const armedAmbient=state();
   reset();p.mission=true;p.weapon={info:{type:22}};aim(6);const armedMission=state();
   reset();p.weapon={info:{type:5}};aim(6);const meleeAmbient=state();
   reset();p.mission=true;task=TASK.killPedOnFoot;aim(6);const missionDecision=state();
   reset();task=TASK.killPedOnFoot;aim(6);const civilianDecision=state();
   const quietFlight=[TASK.killPedOnFoot,TASK.fleeEntity,TASK.smartFleeEntity,TASK.carDriveMissionFleeScene].map(choice=>{
    reset();p.look=undefined;p.trackedLook=undefined;task=choice;
    let screams=0;crowd.onFlee=()=>screams++;
    const q=p.actor.player.position;
    sim.player.position={x:q.x,y:q.y,z:q.z+6};
    const accepted=aim(6),before=p.trackedLook?.position();
    sim.player.position.z++;
    const after=p.trackedLook?.position();
    return {accepted,screams,distance:p.fleePlayer?.safe,lookMs:p.look?.endTime-crowd.clock*1000,tracks:!!before&&after?.z===before.z+1};
   });
   reset();task=TASK.fleeEntity;
   const existingLook=p.look,existingTarget=p.trackedLook;
   const preservesLook=(()=>{
    const random=Math.random;Math.random=()=>.75;
    try{return aim(6)&&!!existingLook&&p.look===existingLook&&p.trackedLook===existingTarget;}
    finally{Math.random=random;}
   })();
   const directFlight=(()=>{
    const q=p.actor.player.position,origin={...q},random=Math.random;
    Math.random=()=>.75;
    try{
     const flee=p.fleePlayer,direct=flee.direct;
     const step=(dt:number,expired=false)=>crowd.stepDirectFlee(p,flee,direct,dt,expired);
     sim.player.position={x:q.x,y:q.y+.99,z:q.z+6};
     const before=direct.target;
     step(.5);
     const waitsForSample=direct.target===before;
     sim.player.position={...direct.origin,y:direct.origin.y+.99};
     step(.5);
     const ignoresSubUnitMotion=direct.target===before;
     sim.player.position.y=direct.origin.y+1;
     step(1);
     const retargetsVertically=direct.origin.y===sim.player.position.y&&direct.target!==before;
     const hopOffset=+(5*Math.sin(.165)).toFixed(4);
     const nativeTarget=+(direct.target.x-q.x).toFixed(4)===hopOffset&&+(direct.target.z-q.z).toFixed(4)===hopOffset;
     Object.assign(q,direct.target);q.x+=75;
     step(0);
     const ignoresThreatRadius=p.flee>0&&direct.phase==='hop';
     Object.assign(q,direct.target);
     const previous=direct.target;
     step(0);
     const takesAnotherHop=direct.target!==previous&&direct.phase==='hop';
     step(0,true);
     const looksAround=p.view.reactionName==='flee_lkaround_01'&&!p.look;
     step(direct.remaining);
     const getsTired=p.view.reactionName==='idle_tired';
     step(1.99);const rests=p.flee>0;
     step(.02);
     return {waitsForSample,ignoresSubUnitMotion,retargetsVertically,nativeTarget,ignoresThreatRadius,takesAnotherHop,looksAround,getsTired,rests,done:p.flee===0};
    }finally{Object.assign(q,origin);Math.random=random;}
   })();
   p.look=undefined;p.trackedLook=undefined;
   reset();p.weapon={info:{type:22}};p.acquaintance=new NativeAcquaintance();p.acquaintance.setAs(0,1);aim(6);const friendlyArmed=state();
   reset();crowd.inPlayerGroup=(member:any)=>member===p;task=TASK.reactToGunAimedAt;const groupedAim=aim(6);
   const q=p.actor.player.position;sim.player.position={x:q.x,y:q.y,z:q.z+6};crowd.gunShot({x:q.x,y:q.y+1,z:q.z+6},false);const groupedShot=p.highestEvent?.type??0;
   reset();crowd.gunShot({x:q.x,y:q.y+1,z:q.z+6},false);const ungroupedShot=p.highestEvent?.type??0;
   reset();p.party=undefined;other.party=undefined;crowd.sameScriptGroup=()=>true;other.actor.player.position={x:q.x,y:q.y,z:q.z+6};crowd.gunShot({x:q.x,y:q.y+1,z:q.z+6},false,other.id);const scriptGroupShot=p.highestEvent?.type??0;
   reset();crowd.sameScriptGroup=()=>false;crowd.gunShot({x:q.x,y:q.y+1,z:q.z+6},false,other.id);const unrelatedShot=p.highestEvent?.type??0;
   reset();
   p.statFlags|=0x80;p.actor.player.heading=0;task=TASK.reactToGunAimedAt;
   sim.player.position={x:q.x,y:q.y,z:q.z+6};
   let screams=0;crowd.onFlee=()=>screams++;
   const threatened=aim(6);
   const step=(dt:number)=>crowd.stepGunReact(p,dt);
   step(0);
   const cower=p.view.reactionName;
   step(p.view.reactionDuration('handscower')??1);
   const flee=p.fleePlayer,origin=flee?.tracked?.origin;
   sim.player.position.y+=1;
   if(flee?.tracked)crowd.stepTrackedFlee(p,flee,flee.tracked,1);
   const retargetedUp=!!origin&&flee.tracked.origin.y===origin.y+1;
   const originalPosition={...q};
   q.z-=60;
   if(flee?.tracked)crowd.stepTrackedFlee(p,flee,flee.tracked,0);
   const fleeingAtBoundary=p.flee>0;
   q.z-=.25;
   if(flee?.tracked)crowd.stepTrackedFlee(p,flee,flee.tracked,0);
   const stoppedBeyondBoundary=p.flee===0;
   Object.assign(q,originalPosition);
   const cowerFlight={threatened,cower,screams,safe:flee?.safe,retargetedUp,fleeingAtBoundary,stoppedBeyondBoundary};
   reset();p.actor.player.heading=0;
   crowd.startTrackedPlayerFlee(p,100);
   const switchedThreat=aim(6)&&p.fleePlayer?.safe===60&&!p.gunReact&&screams===0;
   reset();p.flee=8;
   const shortScareDoesNotSwitch=aim(6)===false&&!p.fleePlayer;
   return {shortRange,extendedRange,armedAmbient,armedMission,meleeAmbient,missionDecision,civilianDecision,quietFlight,preservesLook,directFlight,friendlyArmed,groupedAim,groupedShot,ungroupedShot,scriptGroupShot,unrelatedShot,cowerFlight,switchedThreat,shortScareDoesNotSwitch};
  }finally{crowd.dispose();sim.dispose();}
 });
 expect(result).toEqual({
  shortRange:false,extendedRange:true,
  armedAmbient:{fight:true,flee:false,event:31},
  armedMission:{fight:false,flee:false,event:null},
  meleeAmbient:{fight:false,flee:false,event:null},
  missionDecision:{fight:true,flee:false,event:31},
  civilianDecision:{fight:false,flee:true,event:31},
  quietFlight:Array.from({length:4},()=>({accepted:true,screams:0,distance:60,lookMs:3000,tracks:true})),
  preservesLook:true,
  directFlight:{waitsForSample:true,ignoresSubUnitMotion:true,retargetsVertically:true,nativeTarget:true,ignoresThreatRadius:true,takesAnotherHop:true,looksAround:true,getsTired:true,rests:true,done:true},
  friendlyArmed:{fight:false,flee:false,event:null},groupedAim:false,groupedShot:0,ungroupedShot:15,scriptGroupShot:0,unrelatedShot:15,
  cowerFlight:{threatened:true,cower:'handscower',screams:0,safe:60,retargetedUp:true,fleeingAtBoundary:true,stoppedBeyondBoundary:true},
  switchedThreat:true,shortScareDoesNotSwitch:true,
 });
});
