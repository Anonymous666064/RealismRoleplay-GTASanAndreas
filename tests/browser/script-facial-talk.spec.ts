import {test,expect} from '@playwright/test';
import {endStoryMission,stageGroveStreet} from './freeRoam';

test('scripted talk animates the jaw across a BMX mount and stops independently for each speaker',async({page})=>{
 test.setTimeout(90000);
 const errors:string[]=[];page.on('pageerror',e=>errors.push(e.message));
 await page.goto('/');
 await page.getByRole('button',{name:'Explore San Andreas',exact:true}).click({timeout:60000});
 await endStoryMission(page);await stageGroveStreet(page);
 const ids=await page.evaluate(()=>{
  const m=(window as any).__game.missionForProfiling(),p=m.runtime.world.pedPosition(1);
  return {bike:m.vehicles.create(481,{...p,x:p.x+4},0),ped:m.peds.create(4,'RYDER',{...p,x:p.x+5})};
 });
 await page.waitForFunction(({bike,ped})=>{
  const m=(window as any).__game.missionForProfiling();
  return !!m.vehicles.entity(bike)&&m.peds.entity(ped)?.actor?.player.grounded;
 },ids);
 // A jaw's local transform excludes idle breathing, head turns, camera motion and vehicle motion.
 const sample=(ms:number)=>page.evaluate(async({bike,ped,ms})=>{
  const g=(window as any).__game,m=g.missionForProfiling(),start=g.gameTimeMs(),rows:number[][][]=[];
  // Pick a vertex influenced by the jaw, then sample it in head space using the actual skinned mesh.
  const vertices=new Map();
  function pose(view:any){
   const jaw=view?.bone(8);
   if(!jaw)return;
   if(!vertices.has(view)){
    let best=0;
    view.root.traverse((mesh:any)=>{
     if(!mesh.isSkinnedMesh)return;
     const {skinIndex,skinWeight}=mesh.geometry.attributes,index=mesh.skeleton.bones.indexOf(jaw);
     if(index<0)return;
     for(let i=0;i<skinIndex.array.length;i++){
      if(skinIndex.array[i]!==index||skinWeight.array[i]<=best)continue;
      best=skinWeight.array[i];vertices.set(view,{mesh,vertex:Math.floor(i/4)});
     }
    });
   }
   const {mesh,vertex}=vertices.get(view)??{};
   const point=mesh&&mesh.getVertexPosition(vertex,mesh.position.clone());
   return [...jaw.matrix.toArray(),...(point?jaw.parent.worldToLocal(mesh.localToWorld(point)).toArray():[])];
  }
  do{
   await new Promise(requestAnimationFrame);
   const passenger=m.peds.entity(ped),vehicle=m.vehicles.entity(bike);
   const other=passenger?.view??g.occupants().views.get('script:'+vehicle.body.handle+':driver')?.view;
   const poses=[g.render().nativeCharacter,other].map(pose);
   if(poses[0]&&poses[1])rows.push([poses[0],poses[1]]);
  }while(g.gameTimeMs()-start<ms);
  return [0,1].map(i=>{
   const first=rows[0]?.[i]??[];
   const movement=(start:number,end:number)=>Math.max(...rows.map(pair=>
    Math.hypot(...pair[i].slice(start,end).map((n,j)=>n-first[start+j]))));
   return {range:movement(0,16),skin:movement(16,19),frames:rows.length};
  });
 },{...ids,ms});
 const rest=await sample(500);
 for(const pose of rest){expect(pose.frames).toBeGreaterThan(1);expect(pose.range).toBeLessThan(.002);}
 await page.evaluate(h=>{
  const w=(window as any).__game.missionForProfiling().runtime.world;
  w.startPedFacialTalk(1,15000);w.startPedFacialTalk(h,15000);
 },ids.ped);
 const standing=await sample(1600);
 console.log('jaw range',JSON.stringify({rest,standing}));
 for(const pose of standing){expect(pose.range).toBeGreaterThan(.03);expect(pose.skin).toBeGreaterThan(.003);}
 await page.evaluate(({bike,ped})=>{
  const w=(window as any).__game.missionForProfiling().runtime.world;
  w.stopPedFacialTalk(1);w.warpPedIntoCar(ped,bike);
 },ids);
 await page.waitForFunction(({bike,ped})=>{
  const g=(window as any).__game,m=g.missionForProfiling(),b=m.vehicles.entity(bike);
  return m.runtime.world.pedVehicle(ped)===bike&&g.occupants().views.get('script:'+b.body.handle+':driver')?.view.inVehiclePose;
 },ids);
 await sample(350);
 const mounted=await sample(1800);
 expect(mounted[0].range).toBeLessThan(.002);
 expect(mounted[1].range).toBeGreaterThan(.03);
 expect(mounted[1].skin).toBeGreaterThan(.003);
 await page.evaluate(h=>{
  const w=(window as any).__game.missionForProfiling().runtime.world;
  w.stopPedFacialTalk(h);w.startPedFacialTalk(1,1100);
 },ids.ped);
 await sample(350);
 const restarted=await sample(950);
 await sample(250); // let the 250 ms blend-out finish
 const expired=await sample(900);
 console.log('jaw range',JSON.stringify({mounted,restarted,expired}));
 expect(restarted[0].range).toBeGreaterThan(.03);
 expect(restarted[1].range).toBeLessThan(.002);
 for(const pose of expired)expect(pose.range).toBeLessThan(.002);
 expect(errors).toEqual([]);
});
