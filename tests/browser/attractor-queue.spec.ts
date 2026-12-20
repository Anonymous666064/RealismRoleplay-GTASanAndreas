import {test,expect} from '@playwright/test';

test('bus-stop users shuffle up while rain-shelter users keep their own spots',async({page})=>{
 test.setTimeout(180000);await page.goto('/models.html');const result=await page.evaluate(async()=>{
  const [{WorldPedestrians},{WantedSystem},{Simulation},{THREE,RAPIER}]=await Promise.all(['/src/simulation/WorldPedestrians.ts','/src/simulation/WantedSystem.ts','/src/simulation/Simulation.ts','/tests/fixtures/native-render-dependencies.ts'].map(p=>import(/* @vite-ignore */ p)));
  await RAPIER.init();const sim=new Simulation(),scene=new THREE.Scene(),base=new URL('/play/world/',location.href).href;
  sim.world.createCollider(RAPIER.ColliderDesc.cuboid(200,.5,200).setTranslation(2490,12,1680));
  sim.respawn={x:2490,y:12.55,z:1680};sim.resetPlayer();sim.world.step();sim.player.grounded=true;
  const crowd=new WorldPedestrians(sim,scene,base,()=>undefined,new WantedSystem()) as any;
  try{
   await crowd.catalogLoad;
   sim.timeMinutes=12*60;
   const model='bmydj';
   crowd.roster={loaded:[model],choose:(_refs:unknown,skip:(name:string)=>boolean)=>skip(model)?undefined:model};
   crowd.pedZone=()=>({zoneType:7,city:0,groups:[],races:15});
   // One bus stop 20 m north of CJ (off screen: canSpawn is always true here), queue running south (native -y).
   const stop={key:'busstop:0:0',model:'busstop',type:2,scriptName:'none',probability:75,position:[2490,-1660,12.5],queueDir:[0,-1,0],useDir:[1,0,0],forwardDir:[1,0,0]};
   crowd.attractorsNear=()=>[stop];
   // Every passer-by's decision maker answers with the effect (the retail rows let a street ped pass it by half the time).
   {const decide=crowd.decide.bind(crowd);crowd.decide=(p:any,event:number,...rest:any[])=>event===27?233:decide(p,event,...rest);}
   await crowd.spawnAtAttractor(sim.player.position);
   const snap=crowd.snapshot();const queue=snap.queues[0];
   if(!queue||queue.peds.length<3)throw Error(`Could not seed the bus queue: ${JSON.stringify(snap.attractorTry)}`);
   crowd.attractorsNear=()=>[];
   const at=(id:number)=>{const p=snap.people.find((p:any)=>p.id===id);return {slot:p.attract?.slot,phase:p.attract?.phase,x:+p.position.x.toFixed(2),z:+p.position.z.toFixed(2),heading:+p.heading.toFixed(2)};};
   const before=queue.peds.map(at);
   // The head leaves: the others walk up a slot, two seconds a slot.
   const head=crowd.people.find((p:any)=>p.id===queue.peds[0]);
   const tick=()=>{crowd.beforeStep(1/60,[]);sim.world.step();crowd.afterStep();};
   tick();
   const afterNoBus=queue.peds.slice(1,3).map((id:number)=>{
    const a=crowd.people.find((p:any)=>p.id===id)?.attract;
    return a&&{slot:a.slot,phase:a.phase,delay:a.startAt,goal:a.goal,heading:a.heading};
   });
   for(let i=0;i<60*12;i++)tick();
   const after=crowd.snapshot();const q2=after.queues[0];
   const promotedLeft=!q2?.peds.includes(queue.peds[1]);
   const headLeft=!head.attract;
   const [early,fast]=queue.peds.slice(0,2).map((id:number)=>crowd.people.find((p:any)=>p.id===id));
   const atm={...stop,key:'atm',type:0,probability:100};
   crowd.attractorsNear=()=>[atm];
   for(const p of [early,fast]){
    if(p.attract)crowd.leaveAttractor(p);
    p.actor.player.position={x:atm.position[0]-1,y:atm.position[2],z:-atm.position[1]};
    crowd.noticeAttractor(p);
   }
   const beforeArrival=[early.attract?.slot,fast.attract?.slot];
   crowd.arriveAttractor(fast);
   const raced={beforeArrival,first:fast.attract?.phase,other:early.attract?.phase,otherSlot:early.attract?.slot};
   crowd.removeAllRandomPeds();
   const shelter={...stop,key:'shelter',type:4};
   crowd.attractorsNear=()=>[shelter];
   crowd.rain=()=>.3;
   for(let i=0;i<10&&(crowd.attractorQueues.get(shelter.key)?.peds.length??0)<5;i++)await crowd.spawnAtAttractor(sim.player.position);
   const covered=()=>crowd.snapshot().people.filter((p:any)=>p.attract?.key===shelter.key);
   const sheltered=covered().map((p:any)=>({id:p.id,slot:p.attract.slot,phase:p.attract.phase,x:p.position.x,z:p.position.z}));
   if(sheltered.length){
    crowd.leaveAttractor(crowd.people.find((p:any)=>p.id===sheltered[0].id));
    await crowd.spawnAtAttractor(sim.player.position);
   }
   const afterward=covered().map((p:any)=>({id:p.id,slot:p.attract.slot,phase:p.attract.phase,x:p.position.x,z:p.position.z}));
   const pending=crowd.people.find((p:any)=>p.id===afterward[4]?.id);
   const departing=crowd.people.find((p:any)=>p.id===afterward.find((o:any)=>o.slot===3)?.id);
   let reassigned,afterArrival;
   if(pending&&departing){
    pending.attract.phase='go';
    crowd.leaveAttractor(departing);
    const [x,y]=crowd.attractorQueues.get(shelter.key).slotPosition(3);
    const {slot,goal,startAt}=pending.attract;
    reassigned={slot,correctGoal:goal.x===x&&goal.z===-y,startAt,
     unchanged:covered().filter((p:any)=>p.attract.phase==='stand').every((p:any)=>afterward.some((o:any)=>o.id===p.id&&o.slot===p.attract.slot))};
    const stillApproaching=crowd.people.find((p:any)=>p.id===afterward.find((o:any)=>o.slot===4)?.id);
    if(stillApproaching){
     stillApproaching.attract.phase='go';
     crowd.arriveAttractor(pending);
     const a=stillApproaching.attract;
     afterArrival={arrived:pending.attract.phase,slot:a.slot,phase:a.phase,correctGoal:a.goal.x===x&&a.goal.z===-y};
     crowd.leaveAttractor(stillApproaching);
    }
   }
   crowd.rain=()=>0;
   for(let i=0;i<75;i++)tick();
   return {before,peds:queue.peds,headLeft,promotedLeft,afterNoBus,
    raced,sheltered,afterward,reassigned,afterArrival,dryCount:covered().length,tryOutcome:snap.attractorTry};
  }finally{crowd.dispose();sim.dispose();}
 });
 expect(result.peds.length).toBeGreaterThanOrEqual(3);
 // Slots 0, 1, 2 stand on the stop and one and two units back against the queue direction (native -y here, so
 // the line runs north: browser z shrinks), as ComputeAttractPos subtracts spacing × slot × queueDir.
 expect(result.before.slice(0,3).map((b:any)=>b.slot)).toEqual([0,1,2]);
 expect(result.before[0].phase).toBe('stand');expect(result.before[1].phase).toBe('wait');
 expect(Math.abs(result.before[0].z-1660)).toBeLessThan(0.3);
 expect(result.before[0].z-result.before[1].z).toBeGreaterThan(0.7);expect(result.before[1].z-result.before[2].z).toBeGreaterThan(0.7);
 // The head faces the use direction (native +x), the line faces the queue direction (native -y, browser +z, heading 0), toward the head.
 expect(Math.abs(result.before[0].heading-Math.PI/2)).toBeLessThan(0.05);
 expect(Math.abs(result.before[1].heading)).toBeLessThan(0.2);
 expect(result.headLeft).toBe(true);
 // One scan with no bus frees the head, and the others get distinct slots and shuffle delays.
 expect(result.afterNoBus).toMatchObject([
  {slot:0,phase:'go',delay:2,goal:{x:2490,z:1660},heading:Math.PI/2},
  {slot:1,phase:'go',delay:4},
 ]);
 expect(result.promotedLeft).toBe(true);
 expect(result.raced).toEqual({beforeArrival:[0,0],first:'use',other:'go',otherSlot:1});
 expect(result.sheltered).toHaveLength(5);
 for(const [i,p] of result.sheltered.entries()){
  expect(p.slot).toBe(i);expect(p.phase).toBe('stand');
  for(const other of result.sheltered.slice(0,i))expect(Math.hypot(p.x-other.x,p.z-other.z)).toBeGreaterThanOrEqual(.999);
 }
 expect(result.afterward.slice(0,4)).toEqual(result.sheltered.slice(1));
 expect(result.afterward[4]).toMatchObject({slot:0,phase:'stand',x:result.sheltered[0].x,z:result.sheltered[0].z});
 expect(result.reassigned).toEqual({slot:3,correctGoal:true,startAt:0,unchanged:true});
 expect(result.afterArrival).toEqual({arrived:'stand',slot:3,phase:'go',correctGoal:true});
 expect(result.dryCount).toBe(0);
});
