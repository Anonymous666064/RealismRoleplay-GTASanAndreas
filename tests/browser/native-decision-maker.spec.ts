import {test,expect} from '@playwright/test';
import {TASK} from '../../src/ped/nativeDecisionMaker';

test('street peds answer the player from their decision makers',async({page})=>{
 test.setTimeout(180000);const errors:string[]=[];page.on('pageerror',e=>errors.push(e.message));
 await page.goto('/models.html');
 const result=await page.evaluate(async({shortDuckTask,longDuckTask,faceTask,fleeTask,noneTask,cowerTask,vehicleFleeTask})=>{
  const [{WorldPedestrians},{Simulation},{THREE,RAPIER}]=await Promise.all(['/src/simulation/WorldPedestrians.ts','/src/simulation/Simulation.ts','/tests/fixtures/native-render-dependencies.ts'].map(p=>import(/* @vite-ignore */p)));
  await RAPIER.init();
  const sim=new Simulation(),scene=new THREE.Scene();
  sim.world.createCollider(RAPIER.ColliderDesc.cuboid(150,.5,150).setTranslation(2490,12,1680));
  sim.respawn={x:2490,y:12.55,z:1680};sim.resetPlayer();sim.world.step();sim.player.grounded=true;
  const crowd=new WorldPedestrians(sim,scene,new URL('/play/world/',location.href).href,()=>undefined);
  try{
   for(let i=0;i<300&&crowd.snapshot().people.length<2;i++){crowd.update(i*1600);await new Promise(r=>setTimeout(r,25));}
   const internal=crowd as any;
   const loadedDecisionMakers=internal.catalog.decisionMakers.map((table:unknown)=>table!==undefined);
   const tick=()=>{crowd.beforeStep(1/60,[]);sim.world.step();crowd.afterStep();crowd.render(1);};
   const people:any[]=internal.people.filter((p:any)=>!p.officer);
   const fresh=(p:any,dm:number)=>{p.decisionMaker=dm;p.health=100;p.retaliate=0;p.flee=0;p.fleePlayer=undefined;p.event=undefined;p.gunReact=undefined;p.down=0;p.stagger=0;p.gang=undefined;p.weapon=undefined;};
   const at=(p:any)=>{const q=p.actor.player.position;sim.player.position={x:q.x,y:q.y,z:q.z-1.2};sim.player.heading=0;};
   let screams=0;crowd.onFlee=()=>{screams++;};
   const answer=(p:any)=>({fight:p.retaliate>0,flee:p.flee>0,react:!!p.gunReact,event:p.event?.type??null,
    trackedSafe:p.fleePlayer?.tracked?p.fleePlayer.safe:null});
   const punch=(p:any)=>{at(p);crowd.damageCollider(p.collider.handle,1,{x:0,z:1},'melee',{weapon:0});tick();return answer(p);};
   const shoot=(p:any)=>{
    const active=crowd.playerHasNonMeleeWeapon;crowd.playerHasNonMeleeWeapon=()=>true;
    try{at(p);crowd.damageCollider(p.collider.handle,1,{x:0,z:1},'bullet',{weapon:22});tick();return answer(p);}
    finally{crowd.playerHasNonMeleeWeapon=active;}
   };
   const [a,b]=people;
   // rand_tough answers a fist with a fist (KILL_PED_ON_FOOT 100), a gun by running (IsKillTaskAppropriate fails).
   fresh(a,3);const toughPunched=punch(a);
   const repeat=(()=>{a.retaliate=3;crowd.damageCollider(a.collider.handle,1,{x:0,z:1},'melee',{weapon:0});return a.retaliate;})();
   fresh(a,3);const toughShot=shoot(a);
   // rand_weak always runs (SMART_FLEE_ENTITY 100); bystanders ignore the panicked ped.
   fresh(a,4);fresh(b,2);const bq=b.actor.player.position;b.actor.player.position={x:a.actor.player.position.x+3,y:bq.y,z:a.actor.player.position.z};
   const weakPunched=punch(a);for(let i=0;i<120;i++)tick();const bystander=answer(b);
   const damageScreams=screams;
   // rand_norm hearing the player's shot flees; rand_tough aimed at reacts (REACT_TO_GUN_AIMED_AT 100).
   fresh(a,2);const q=a.actor.player.position;crowd.gunShot({x:q.x,y:q.y+1,z:q.z-5},false);const normShot=answer(a);
   fresh(a,3);a.actor.player.heading=Math.PI;at(a);const aimed=crowd.gunAimedAt(a.collider.handle,{x:q.x,y:q.y+1,z:q.z-3});const toughAimed=answer(a);
   // The Families answer the player's shot from the friend column: mostly nothing (TASK_NONE 95).
   let familiesAnswered=0;for(let i=0;i<40;i++){fresh(a,3);a.gang=1;crowd.gunShot({x:q.x,y:q.y+1,z:q.z-5},false);if(a.flee>0||a.retaliate>0)familiesAnswered++;}
   // Force a damage choice not present in the three random civilians' tables.
   fresh(a,2);internal.decide=()=>shortDuckTask;
   punch(a);
   const duck={remaining:a.duckTimer,crouched:a.actor.player.crouched,event:a.event?.type};
   for(let i=0;i<305;i++)tick();
   const stoodUp=a.duckTimer===undefined&&!a.actor.player.crouched;
   fresh(a,2);a.duckTimer=1.25;punch(a);const reused=a.duckTimer;
   fresh(a,2);internal.decide=()=>longDuckTask;punch(a);const longDuck=a.duckTimer;
   fresh(a,2);a.duckTimer=undefined;a.actor.player.crouched=false;a.actor.player.heading=0;a.headingChange=1;
   a.view.clearReaction();a.impulse={x:0,z:0};
   const pos={...a.actor.player.position};
   sim.player.position={...pos,x:pos.x+5};
   internal.decide=()=>faceTask;
   internal.shotFiredResponse(a);
   for(let i=0;i<12;i++)tick();
   const turnedRight=a.actor.player.heading>0;
   sim.player.position={...pos,x:pos.x-5};
   for(let i=0;i<132;i++)tick();
   const followed={turnedLeft:a.actor.player.heading<-.5,stillTurning:!!a.turnToFace,
    distance:Math.hypot(pos.x-a.actor.player.position.x,pos.z-a.actor.player.position.z)};
   for(let i=0;i<120&&a.turnToFace;i++)tick();
   const finished=!a.turnToFace&&Math.abs(a.actor.player.heading+Math.PI/2)<.2;
   fresh(a,2);crowd.clearLookAt(a);
   a.retaliate=6;a.event={type:9};
   at(a);
   const shot=()=>crowd.gunShot({...sim.player.position,y:sim.player.position.y+1},false);
   internal.damageRandom.next=()=>0;shot();const skippedGlance=!a.look;
   internal.damageRandom.next=()=>32767;shot();
   const look=a.trackedLook,preservedTask=a.retaliate===6&&a.event?.type===9;
   const before=look?.position();sim.player.position.x+=2;
   const glance={duration:look?.task.endTime-internal.clock*1000,retargeted:look?.position()?.x-before?.x,preservedTask};
   fresh(a,2);internal.decide=()=>shortDuckTask;
   shot();const shortGunfireDuck=a.duckTimer??null;
   delete internal.decide;fresh(a,7);
   const goal={...a.actor.player.position};
   a.target=undefined;a.interiorWander={goal,retryAt:0};a.gait=a.walkSpeed;
   shot();tick();
   const indoorGunfireDuck={event:a.event?.type,crouched:a.actor.player.crouched,remaining:a.duckTimer,
    keptRoute:a.interiorWander.goal===goal,gait:a.gait};
   fresh(a,7);a.duckTimer=undefined;a.actor.player.crouched=false;
   a.impulse={x:0,z:0};a.actor.player.heading=0;
   const aimedAt=()=>{const q=a.actor.player.position;return crowd.gunAimedAt(a.collider.handle,{...q,z:q.z+6});};
   internal.damageRandom.next=()=>0;
   a.view.clearReaction();a.gait=a.walkSpeed;
   const start={...a.actor.player.position};
   const indoorSurrender=aimedAt()&&a.gunAimPose?.remaining===5&&a.view.reactionName==='handsup';
   for(let i=0;i<30;i++){tick();aimedAt();}
   const stoppedAndKeptTimer=a.gait===0&&a.gunAimPose?.remaining<4.51&&a.interiorWander.goal===goal&&
    Math.hypot(a.actor.player.position.x-start.x,a.actor.player.position.z-start.z)<.05;
   for(let i=0;i<275;i++)tick();
   const loweredHands=a.gunAimPose===undefined&&a.view.reactionName!=='handsup';
   fresh(a,5);a.actor.player.heading=0;
   const firefighterSurrender=aimedAt()&&a.gunAimPose?.remaining===5;
   a.gunAimPose=undefined;a.view.clearReaction();
   fresh(a,7);internal.damageRandom.next=()=>32767;
   const indoorAimDuck=aimedAt()&&a.actor.player.crouched&&a.duckTimer===38.527;
   fresh(a,7);internal.decide=()=>cowerTask;
   const cowerDuration=a.view.reactionDuration('handscower');
   const standaloneCower=aimedAt()&&a.gunAimPose?.remaining===cowerDuration&&a.view.reactionName==='handscower';
   for(let i=0;i<Math.ceil(cowerDuration*60)+2;i++)tick();
   const cowerEndedWithoutFlight=!a.gunAimPose&&!a.gunReact&&a.flee===0;
   fresh(a,2);fresh(b,2);a.duckTimer=undefined;a.actor.player.crouched=false;
   b.actor.player.position={...a.actor.player.position,x:a.actor.player.position.x+5};
   const npcShot=()=>crowd.gunShot({...b.actor.player.position,y:b.actor.player.position.y+1},false,b.id);
   internal.decide=(p:any)=>p===a?fleeTask:noneTask;
   npcShot();const fledNpc=a.event?.source===b&&a.fleePlayer?.tracked?.origin.x===b.actor.player.position.x;
   const npcFlee=a.fleePlayer;npcShot();const ignoredRepeat=a.fleePlayer===npcFlee;
   at(a);internal.decide=(p:any)=>p===a?faceTask:noneTask;
   shot();const switchedToPlayer=a.event?.type===15&&a.event.source===undefined&&!!a.turnToFace&&a.flee===0;
   npcShot();const keptPlayer=a.event?.source===undefined&&!!a.turnToFace&&a.flee===0;
   fresh(a,2);a.turnToFace=undefined;internal.decide=(p:any)=>p===a?vehicleFleeTask:noneTask;
   a.lastVehicle=undefined;npcShot();
   const noVehicleFlight=a.flee===0;
   const former={...a.actor.player.position,z:a.actor.player.position.z+5};
   const ownCar={disposed:false,body:{translation:()=>former}};
   a.lastVehicle=ownCar;npcShot();
   const tracked=a.fleePlayer?.tracked,fromFormerCar=tracked?.origin.z===former.z;
   const safe=a.fleePlayer?.safe;
   former.z+=3;
   for(let i=0;i<65;i++)tick();
   const followedFormerCar=a.fleePlayer?.tracked.origin.z===former.z;
   return {loadedDecisionMakers,toughPunched,repeat,toughShot,weakPunched,bystander,damageScreams,normShot,aimed,toughAimed,familiesAnswered,duck,stoodUp,reused,longDuck,turnedRight,followed,finished,skippedGlance,glance,shortGunfireDuck,indoorGunfireDuck,fledNpc,ignoredRepeat,switchedToPlayer,keptPlayer,
    vehicleGunfire:{noVehicleFlight,fromFormerCar,followedFormerCar,safe},
    indoorSurrender,stoppedAndKeptTimer,loweredHands,firefighterSurrender,indoorAimDuck,standaloneCower,cowerEndedWithoutFlight};
  }finally{crowd.dispose();sim.dispose?.();}
 },{shortDuckTask:TASK.duck,longDuckTask:TASK.duckForever,faceTask:TASK.turnToFaceEntity,fleeTask:TASK.smartFleeEntity,noneTask:TASK.none,cowerTask:TASK.cower,vehicleFleeTask:TASK.carDriveMissionFleeScene});
 expect(result.loadedDecisionMakers).toEqual(Array(8).fill(true));
 expect(result).toMatchObject({indoorSurrender:true,stoppedAndKeptTimer:true,loweredHands:true,firefighterSurrender:true,indoorAimDuck:true,
  standaloneCower:true,cowerEndedWithoutFlight:true});
 expect(result.toughPunched).toMatchObject({fight:true,flee:false,event:9});
 // Damage while answering damage keeps the answer: no new decision, and the kill task, which never times out, runs on
 // (the authored fight window renews).
 expect(result.repeat).toBe(10);
 expect(result.toughShot).toMatchObject({fight:false,flee:true,event:9,trackedSafe:60});
 expect(result.weakPunched).toMatchObject({fight:false,flee:true,trackedSafe:60});
 expect(result.damageScreams).toBe(0);
 expect(result.bystander).toMatchObject({fight:false,flee:false});
 expect(result.normShot).toMatchObject({flee:true,event:15});
 expect(result.aimed).toBe(true);expect(result.toughAimed).toMatchObject({react:true,event:31});
 expect(result.familiesAnswered).toBeLessThan(10);
 expect(result.duck).toMatchObject({crouched:true,event:9});
 expect(result.duck.remaining).toBeGreaterThanOrEqual(2-1/60);
 expect(result.duck.remaining).toBeLessThan(5);
 expect(result.stoodUp).toBe(true);
 expect(result.reused).toBeCloseTo(1.25-1/60);
 expect(result.longDuck).toBeCloseTo(57.599-1/60);
 expect(result.turnedRight).toBe(true);
 expect(result.followed).toMatchObject({turnedLeft:true,stillTurning:true});
 expect(result.followed.distance).toBeLessThan(.05);
 expect(result.finished).toBe(true);
 expect(result.skippedGlance).toBe(true);
 expect(result.glance).toMatchObject({duration:expect.closeTo(2000),retargeted:2,preservedTask:true});
 expect(result.shortGunfireDuck).toBeNull();
 expect(result.indoorGunfireDuck).toMatchObject({event:15,crouched:true,remaining:expect.closeTo(38.527-1/60),keptRoute:true,gait:0});
 expect(result).toMatchObject({fledNpc:true,ignoredRepeat:true,switchedToPlayer:true,keptPlayer:true});
 expect(result.vehicleGunfire).toEqual({noVehicleFlight:true,fromFormerCar:true,followedFormerCar:true,safe:60});
 expect(errors).toEqual([]);
});
