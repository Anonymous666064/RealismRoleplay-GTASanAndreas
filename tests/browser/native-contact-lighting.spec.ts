import {expect,test} from '@playwright/test';

test('the player blends floor light while a walking NPC takes the new contact directly',async({page},testInfo)=>{
 test.setTimeout(90000);
 const errors:string[]=[];page.on('pageerror',error=>errors.push(error.message));
 await page.addInitScript(()=>localStorage.setItem('web-gta.progress.v1',JSON.stringify({
  version:1,savedLocation:{x:2495,y:-1665,z:13.5,heading:0,timeMinutes:720},
 })));
 await page.goto('/');
 await page.getByRole('button',{name:'Explore San Andreas',exact:true}).click({timeout:60000});
 await expect(page.locator('.screen-fade')).toHaveCSS('opacity','0',{timeout:30000});
 const fixture=await page.evaluate(async()=>{
  const path='/tests/fixtures/native-render-dependencies.ts',{RAPIER,THREE}=await import(path);
  const game=(window as any).__game,render=game.render(),mission=game.missionForProfiling();
  const p=game.sim.player.position,x=p.x+4,z=p.z,y=Math.max(p.y,game.groundAt(x,z,p.y+2)??p.y)+.8;
  const fixtureSources=new Map();
  for(const [side,brightness] of [[-1,0],[1,0xff]]){
   const center={x:x+2.5*side,y:y-.1,z};
   const shape=game.sim.world.createCollider(RAPIER.ColliderDesc.cuboid(2.5,.1,3).setTranslation(center.x,center.y,center.z));
   fixtureSources.set(shape.handle,{modelName:'test-floor',entityKind:'building',procedural:true,
    matrix:new THREE.Matrix4().makeTranslation(center.x,center.y,center.z),source:{kind:'box',index:0,surface:{material:0,flags:0,brightness,light:0}}});
   const plate=new THREE.Mesh(new THREE.BoxGeometry(5,.2,6),new THREE.MeshBasicMaterial({color:side===-1?0x686d73:0x8a8f95}));
   plate.position.copy(center);
   render.scene.add(plate);
  }
  let activeScene:unknown;
  const keepFixtureInTheCollisionWindow=()=>{
   const scene=game.terrainForProfiling();
   if(scene&&scene!==activeScene){
    for(const [handle,source] of fixtureSources)scene.sources.set(handle,source);
    activeScene=scene;
   }
   requestAnimationFrame(keepFixtureInTheCollisionWindow);
  };
  keepFixtureInTheCollisionWindow();
  render.fixedCamera={position:new THREE.Vector3(x+1,y+3,z+6),target:()=>new THREE.Vector3(x,y+1,z)};
  game.placePlayer(x-1.6,y+.04,z+1.25);
  const ped=mission.peds.create(4,'MALE01',{x:x-1.6,y:-(z-1.25),z:y+.1});
  return {x,y,z,ped};
 });
 await expect.poll(()=>page.evaluate(ped=>{
  const game=(window as any).__game,view=game.missionForProfiling().peds.entity(ped),r=game.render();
  return {npc:view?.contactBrightness,settled:r.contactLighting===0&&r.contactSurfaceBrightness<.06};
 },fixture.ped),{timeout:20000}).toEqual({npc:0,settled:true});
 await page.screenshot({path:testInfo.outputPath('dark-contact-floor.png')});
 await page.evaluate(({x,y,z,ped})=>{
  const game=(window as any).__game,render=game.render(),world=game.missionForProfiling().runtime.world;
  const record=render.recordGroundContact;
  render.recordGroundContact=function(light:number,timeStep:number){
   const before=this.contactSurfaceBrightness;
   record.call(this,light,timeStep);
   if(light===0xff&&!game.firstBrightGround)game.firstBrightGround={before,after:this.contactSurfaceBrightness,timeStep};
  };
  game.placePlayer(x+1.6,y+.04,z+1.25);
  world.givePedScriptedTask(ped,{kind:'goStraightToCoord',x:x+1.6,y:-(z-1.25),z:-100,speed:4,time:-1},0x05d3);
 },fixture);
 await expect.poll(()=>page.evaluate(ped=>{
  const game=(window as any).__game,r=game.render(),walker=game.missionForProfiling().peds.entity(ped);
  const ambient=r.lighting.nativeWorldAmbient,mean=(ambient[0]+ambient[1]+ambient[2])/3;
  const shade=walker&&Math.abs(walker.view.ambientInput.contact-((mean+.5)*.95+.05))<1e-6;
  return {npc:walker?.contactBrightness,shade,player:r.contactSurfaceBrightness>.45,first:!!game.firstBrightGround};
 },fixture.ped),{timeout:15000}).toEqual({npc:.5,shade:true,player:true,first:true});
 const step=await page.evaluate(()=>(window as any).__game.firstBrightGround as {before:number;after:number;timeStep:number});
 expect(step.after).toBeGreaterThan(step.before);
 expect(step.after).toBeLessThan(.15);
 const f=Math.fround,weight=f(f(step.timeStep)*f(.1));
 expect(step.after).toBe(f(f(.5*weight)+f(step.before*f(1-weight))));
 await page.screenshot({path:testInfo.outputPath('bright-contact-floor.png')});
 const vehicle=await page.evaluate(({x,y,z})=>{
  const game=(window as any).__game;
  return game.missionForProfiling().vehicles.create(400,{x:x+4,y:-(z+.4),z:y+1},0);
 },fixture);
 await expect.poll(()=>page.evaluate(async handle=>{
  const path='/tests/fixtures/native-render-dependencies.ts',{RAPIER}=await import(path);
  const game=(window as any).__game,m=game.missionForProfiling(),car=m.vehicles.entity(handle),body=car?.car.body;
  if(!body)return false;
  const {x,y,z}=body.translation(),top=y+4;
  const hit=game.sim.world.castRay(new RAPIER.Ray({x,y:top,z},{x:0,y:-1,z:0}),8,true,RAPIER.QueryFilterFlags.EXCLUDE_SENSORS,
   undefined,undefined,undefined,(collider:any)=>collider.parent()?.handle===body.handle);
  if(!hit)return false;
  m.runtime.world.freezeVehiclePosition(handle,true);
  car.contactBrightness=()=>Math.fround(.203);
  game.placePlayer(x,top-hit.timeOfImpact+.05,z);
  return true;
 },vehicle),{timeout:15000}).toBe(true);
 await expect.poll(()=>page.evaluate(()=>{
  const game=(window as any).__game,r=game.render();
  return {standing:game.sim.player.grounded,seated:!!r.contactVehicle,brightness:r.contactSurfaceBrightness};
 })).toEqual({standing:true,seated:false,brightness:Math.fround(.203)});
 expect(errors).toEqual([]);
});
