import {test,expect} from '@playwright/test';
import {endStoryMission} from './freeRoam';
/** CREATE_OBJECT gives the script an object the runtime keeps everything about; the browser draws it where
 * those records say it is. This makes one beside the player and watches it appear, move and go. */
test('an object the script makes is drawn where the script puts it',async({page})=>{
 test.setTimeout(180000);
 const errors:string[]=[];page.on('pageerror',e=>errors.push(e.message));
 await page.goto('/');
 await page.getByRole('button',{name:'Explore San Andreas',exact:true}).click({timeout:60000});
 await page.waitForFunction(()=>(window as any).__game?.state()?.player?.grounded===true,undefined,{timeout:60000});
 await expect.poll(async()=>await page.evaluate(()=>(window as any).__game.missionForProfiling()?.snapshot()?.started??false),{timeout:60000}).toBe(true);
 await endStoryMission(page);

 // Model 1337 is a street bin, which every region of the archive carries.
 const made=await page.evaluate(()=>{
  const game=(window as any).__game,mission=game.missionForProfiling(),p=game.state().player.position;
  const at={x:p.x+4,y:-p.z,z:p.y};
  const object=mission.runtime.game.objects.create(1337,at,{external:false,missionCleanup:false});
  return {handle:object.handle,at,count:mission.scriptObjects().length};
 });
 // The script's own opening already made objects of its own, so this one joins them rather than being alone.
 expect(made.count).toBeGreaterThanOrEqual(1);

 // The browser loads the model and puts the object where the script said.
 const drawn=await page.evaluate(async({handle,at}:{handle:number;at:{x:number;y:number;z:number}})=>{
  const game=(window as any).__game;
  const views=()=>game.scriptObjectViews?.();
  const deadline=Date.now()+45000;
  // The script's opening objects count as drawn too, so wait for this one's own group.
  while(Date.now()<deadline&&!views()?.groupFor?.(handle))await new Promise(r=>setTimeout(r,250));
  const view=views();
  const group=view?.groupFor?.(handle);
  return {drawn:view?.drawn??0,error:view?.error??null,
   // Renderer axes: the script's z is up here and its y runs the other way.
   position:group?{x:group.position.x,y:group.position.y,z:group.position.z}:null,expected:{x:at.x,y:at.z,z:-at.y}};
 },{handle:made.handle,at:made.at});
 expect(drawn.error).toBe(null);
 expect(drawn.drawn).toBeGreaterThanOrEqual(1);
 expect(drawn.position).not.toBe(null);
 expect(Math.hypot(drawn.position!.x-drawn.expected.x,drawn.position!.y-drawn.expected.y,drawn.position!.z-drawn.expected.z)).toBeLessThan(.001);

 // Attachments and script animation can supply a matrix while the stored Euler angles stay at zero.
 const visibleYaw=()=>page.evaluate(handle=>{
  const views=(window as any).__game.scriptObjectViews();
  return [views.groupFor(handle).quaternion.y,views.bodyOf(handle).rotation().y].map(y=>Math.abs(y));
 },made.handle);
 await page.evaluate(handle=>{
  const objects=(window as any).__game.missionForProfiling().runtime.game.objects;
  objects.at(handle).matrix={right:{x:0,y:1,z:0},forward:{x:-1,y:0,z:0},up:{x:0,y:0,z:1}};
 },made.handle);
 await expect.poll(async()=>Math.min(...await visibleYaw())).toBeGreaterThan(.7);
 const repeatedPoseWrites=await page.evaluate(handle=>{
  const game=(window as any).__game,mission=game.missionForProfiling(),views=game.scriptObjectViews();
  const object=mission.runtime.game.objects.at(handle),quaternion=views.groupFor(handle).quaternion;
  const copy=quaternion.copy;
  let writes=0;
  quaternion.copy=function(source:typeof quaternion){writes++;return copy.call(this,source);};
  try{
   for(let i=0;i<10;i++){
    object.matrix=structuredClone(object.matrix);
    views.update(mission.scriptObjects(),0);
   }
   return writes;
  }finally{quaternion.copy=copy;}
 },made.handle);
 expect(repeatedPoseWrites).toBe(0);
 await page.evaluate(handle=>{
  const objects=(window as any).__game.missionForProfiling().runtime.game.objects;
  objects.setRotation(handle,0,0,0);
 },made.handle);
 await expect.poll(async()=>Math.max(...await visibleYaw())).toBeLessThan(.001);
 const dynamicTilt=await page.evaluate(handle=>{
  const game=(window as any).__game,mission=game.missionForProfiling(),views=game.scriptObjectViews();
  const objects=mission.runtime.game.objects,object=objects.at(handle),body=views.bodyOf(handle);
  const update=()=>views.update(mission.scriptObjects(),0);
  objects.setDynamic(handle,true);
  update();
  object.matrix={right:{x:1,y:0,z:0},forward:{x:0,y:Math.SQRT1_2,z:Math.SQRT1_2},up:{x:0,y:-Math.SQRT1_2,z:Math.SQRT1_2}};
  update();
  const before=Math.abs(body.rotation().x);
  objects.setRotation(handle,0,0,0);
  update();
  const after=Math.abs(body.rotation().x);
  objects.setDynamic(handle,false);
  update();
  return {before,after};
 },made.handle);
 expect(dynamicTilt.before).toBeGreaterThan(.38);
 expect(dynamicTilt.after).toBeLessThan(.001);

 // Moving the object in the script moves what is drawn, and deleting it takes the drawing away.
 const moved=await page.evaluate(async({handle}:{handle:number})=>{
  const game=(window as any).__game,mission=game.missionForProfiling();
  const record=mission.runtime.game.objects.at(handle);
  record.position={x:record.position.x+10,y:record.position.y,z:record.position.z};
  await new Promise(r=>setTimeout(r,500));
  const group=game.scriptObjectViews().groupFor(handle);
  const after={x:group.position.x,y:group.position.y,z:group.position.z};
  mission.runtime.game.objects.remove(handle);
  await new Promise(r=>setTimeout(r,500));
  return {after,drawn:game.scriptObjectViews().drawn,gone:!game.scriptObjectViews().groupFor(handle)};
 },{handle:made.handle});
 expect(moved.after.x).toBeCloseTo(drawn.expected.x+10,3);
 expect(moved.gone).toBe(true);
 // ATTACH_OBJECT_TO_CAR: the object hangs from the car at an offset in the car's own axes and follows it.
 const hung=await page.evaluate(async()=>{
  const game=(window as any).__game,mission=game.missionForProfiling(),p=game.state().player.position;
  const car=mission.vehicles.create(411,{x:p.x+6,y:-p.z,z:p.y},0);
  game.sim.timeMinutes=23*60;mission.runtime.game.clock.setGameClock(23,0,0,game.gameTimeMs());
  const deadline=Date.now()+45000;
  while(Date.now()<deadline&&!mission.vehicles.entity(car))await new Promise(r=>setTimeout(r,250));
  if(!mission.vehicles.entity(car))return {built:false};
  const object=mission.runtime.game.objects.create(1337,{x:0,y:0,z:0},{external:false,missionCleanup:false});
  // Two units above the car's own origin, and nothing to either side.
  mission.runtime.game.objects.attach(object.handle,'vehicle',car,{x:0,y:0,z:2},{x:0,y:0,z:0});
  await new Promise(r=>setTimeout(r,600));
  mission.refreshAttachments();
  const at=mission.vehicles.positionOf(car),on=mission.runtime.game.objects.at(object.handle).position;
  const frame=mission.runtime.world.vehicleMatrix(car),expected={x:frame.position.x+2*frame.up.x,y:frame.position.y+2*frame.up.y,z:frame.position.z+2*frame.up.z};
  const before={...on};
  const attachedContact=object.contactSurfaceBrightness??1;
  mission.vehicles.setPosition(car,{x:at.x+15,y:at.y,z:at.z});
  await new Promise(r=>setTimeout(r,600));
  const moved=mission.runtime.game.objects.at(object.handle).position;
  mission.runtime.game.objects.detach(object.handle);
  const carNow=mission.vehicles.positionOf(car);
  mission.vehicles.setPosition(car,{x:carNow.x+15,y:carNow.y,z:carNow.z});
  await new Promise(r=>setTimeout(r,600));
  const afterDetach=mission.runtime.game.objects.at(object.handle).position;
  const detachedContact=object.contactSurfaceBrightness;
  mission.runtime.game.objects.attach(object.handle,'vehicle',car,{x:0,y:0,z:2},{x:0,y:0,z:0});
  game.sim.timeMinutes=12*60;mission.runtime.game.clock.setGameClock(12,0,0,game.gameTimeMs());
  await new Promise(r=>setTimeout(r,300));
  const reattachedContact=object.contactSurfaceBrightness;
  mission.runtime.game.objects.remove(object.handle);mission.vehicles.delete(car);
  return {built:true,offsetError:Math.hypot(before.x-expected.x,before.y-expected.y,before.z-expected.z),followed:moved.x-before.x,
   stayed:afterDetach.x-moved.x,attachedContact,detachedContact,reattachedContact};
 });
 expect(hung.built).toBe(true);
 // A tilted car carries its local up axis with it; compare the full transformed offset in one physics pose.
 expect(hung.offsetError).toBeLessThan(.001);
 // The car moved fifteen east and the object went with it; once let go it stopped following.
 expect(hung.followed).toBeGreaterThan(10);
 expect(Math.abs(hung.stayed!)).toBeLessThan(.001);
 expect(hung.attachedContact).toBe(1);
 expect(hung.detachedContact).toBe(0.13333334028720856);
 expect(hung.reattachedContact).toBe(hung.detachedContact);

 expect(errors).toEqual([]);
});
