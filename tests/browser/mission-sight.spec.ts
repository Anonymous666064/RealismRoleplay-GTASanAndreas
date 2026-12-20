import {test,expect} from '@playwright/test';

test('mission sentries see hostile types only when idle, in view and scanning',async({page})=>{
 await page.goto('/models.html');
 const seen=await page.evaluate(async()=>{
  const [{WorldPedestrians},{Simulation},{THREE,RAPIER},{ScmMission}]=await Promise.all(['/src/simulation/WorldPedestrians.ts','/src/simulation/Simulation.ts','/tests/fixtures/native-render-dependencies.ts','/src/simulation/ScmMission.ts'].map(p=>import(p)));
  await RAPIER.init();
  const sim=new Simulation(),base=new URL('/play/world/',location.href).href;
  sim.world.createCollider(RAPIER.ColliderDesc.cuboid(40,.5,40).setTranslation(2490,12,1680));
  sim.respawn={x:2490,y:12.55,z:1690};sim.resetPlayer();sim.world.step();
  const bytes=new Uint8Array(await (await fetch(base+'files/scripts/main.scm')).arrayBuffer());
  const mission=new ScmMission(bytes,{infoLabels:['TEST'],population:[]},{});
  const crowd=new WorldPedestrians(sim,new THREE.Scene(),base,()=>undefined);
  const dm=mission.runtime.game.decisionMakers;
  crowd.scriptDecisionFallback=(...args:number[])=>mission.scriptDecisionFallback(...args);
  crowd.setPedTypeRelationship(4,25,0,true);
  crowd.setPedTypeRelationship(4,25,24,true);
  const p=await crowd.spawnScripted('MALE01',{x:2490,y:12.55,z:1680},0,false,25);
  const other=await crowd.spawnScripted('MALE01',{x:2491,y:12.55,z:1685},0,false,24);
  p.decisionMaker=dm.actualIndex(dm.load(2,true));
  const step=()=>{for(let i=0;i<45;i++){crowd.beforeStep(1/60,[]);sim.world.step();crowd.afterStep();}return p.retaliate>0;};
  p.threatScanner={onFoot:false,inCar:false,duringScriptTask:false};
  const disabled=step();
  p.threatScanner=undefined;
  const idle=p.order;
  p.order={kind:'standStill',remaining:20};
  const busy=step();
  p.order=idle;
  p.actor.player.heading=Math.PI;
  const behind=step();
  p.actor.player.heading=0;
  const active=step();
  return {disabled,busy,behind,active,nearest:p.foe===other};
 });
 expect(seen).toEqual({disabled:false,busy:false,behind:false,active:true,nearest:true});
});
