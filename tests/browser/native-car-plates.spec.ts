import {test,expect} from '@playwright/test';
import {readFileSync} from 'node:fs';
import {ClampToEdgeWrapping,LinearFilter} from 'three';
import {decodeScmInstructions,readScmHeader} from '../../src/assets/scm';
import {endStoryMission} from './freeRoam';

// CCustomCarPlateMgr: every car model carries a generated eight-character plate drawn from the platecharset cells,
// with the plateback of the spawn region (Los Santos is design 2).
test('cars carry a generated number plate with the region plateback',async({page})=>{
 test.setTimeout(180000);const errors:string[]=[];page.on('pageerror',e=>errors.push(e.message));
 await page.goto('/');await page.getByRole('button',{name:'Explore San Andreas',exact:true}).click({timeout:90000});
 const state=()=>page.evaluate(()=>(window as any).__game.state());
 await expect.poll(async()=>(await state()).player.grounded,{timeout:60000}).toBe(true);
 // The bundled starter Greenwood loads outside the catalog and carries no plate: wait for a traffic car.
 await expect.poll(async()=>(await state()).fleet?.cars.filter((c:any)=>c.plate).length??0,{timeout:90000}).toBeGreaterThan(0);
 const plates=(await state()).fleet.cars.map((c:any)=>c.plate).filter(Boolean);
 for(const plate of plates){
  // Two letters, two digits, a space, a digit and two letters (GeneratePlateText).
  expect(plate.text).toMatch(/^[A-W][A-W][0-8][0-8] [0-8][A-W][A-W]$/);
  // Grove Street is the LA weather region: plateback3.
  expect(plate.design).toBe(2);
 }
 // The plate material carries the generated 64 x 16 raster, not the model's 16 x 16 placeholder.
 // The starter Greenwood is bundled separately and carries no catalog plate: probe a car that has one.
 const texture=await page.evaluate(()=>{const g=(window as any).__game;const car=[...g.fleet().cars].find((c:any)=>c.assets.plate);if(!car)return null;let found:any=null;
  car.car.root.traverse((o:any)=>{if(!o.isMesh)return;for(const m of [o.material].flat()){const map=m.map;if(map&&map.name?.toLowerCase()==='carplate'&&!found)found={name:map.name,width:map.image?.width,height:map.image?.height};}});
  return found;});
 expect(texture,'carplate material texture').not.toBeNull();
 expect(texture.width).toBe(64);expect(texture.height).toBe(16);
 // Park a plated car in front of CJ and look at its back: the plate reads its generated text.
 const parked=await page.evaluate(()=>{const g=(window as any).__game,car=[...g.fleet().cars].find((c:any)=>c.assets.plate);if(!car)return null;
  const p=g.state().player.position;g.placeFleetCar('handle:'+car.car.body.handle,p.x,p.y+.6,p.z-5,0);return {text:car.assets.plate.text,x:p.x,y:p.y,z:p.z};});
 expect(parked).not.toBeNull();
 await page.waitForTimeout(600);
 // Stand to the side of the boot so the follow camera sees the plate past CJ.
 await page.evaluate(({x,y,z}:any)=>{const g=(window as any).__game;g.placePlayer(x-1.8,y,z-1.6);g.turnPlayer(Math.PI-.6);},parked);
 await page.waitForTimeout(1200);
 await page.screenshot({path:'artifacts/native-car-plates.png'});
 expect(errors).toEqual([]);
});

test('the scripted plate follows the right car through overlapping model loads',async({page})=>{
 test.setTimeout(120000);
 const errors:string[]=[];page.on('pageerror',error=>errors.push(error.message));
 const bytes=new Uint8Array(readFileSync('public/play/world/files/scripts/main.scm')),missions=readScmHeader(bytes).missions;
 const commands=(mission:number)=>decodeScmInstructions(bytes,missions[mission].start,missions[mission].end).filter(i=>i.name==='CUSTOM_PLATE_FOR_NEXT_CAR');
 const code=(command:ReturnType<typeof commands>[number])=>[...bytes.subarray(command.offset,command.end),0x4e,0];
 const [tim,tammy]=commands(88).map(code);
 const sherm=code(commands(25)[0]);
 const savannaPlate=code(commands(36).find(command=>command.parameters[0].value===567)!);
 const manson5=decodeScmInstructions(bytes,missions[105].start,missions[105].end);
 const buggyPlate=code(manson5.find(command=>command.name==='CUSTOM_PLATE_FOR_NEXT_CAR')!);
 const buggyDesign=code(manson5.find(command=>command.name==='CUSTOM_PLATE_DESIGN_FOR_NEXT_CAR')!);
 await page.goto('/');await page.getByRole('button',{name:'Explore San Andreas',exact:true}).click({timeout:90000});
 await endStoryMission(page);
 await page.waitForFunction(()=>{
  const g=(window as any).__game,s=g.state();return g.fleet()?.upgradeTables()&&s.player.grounded&&!s.terrainHold&&s.fadeAlpha===0;
 });
 const result=await page.evaluate(async({sherm,tim,tammy,savannaPlate,buggyPlate,buggyDesign})=>{
  const game=(window as any).__game,mission=game.missionForProfiling(),world=mission.runtime.world,p=world.pedPosition(1);
  const instruction=(code:number[])=>{
   const slot=mission.runtime.start(0,[],{space:Uint8Array.from(code),mission:true});slot.thread.usesMissionCleanup=false;
   slot.thread.run(game.gameTimeMs(),10,1);
  };
  const spawn=(model:number,x:number,y:number)=>world.createCar(model,p.x+x,p.y+y,-100);
  // Discarded ambient work must not consume the requested Picador plate.
  instruction(sherm);
  const cancelled=await game.fleet().spawnTrafficCar(600,{x:p.x+20,y:p.z,z:-p.y},0,()=>false);
  // Create cars of the same model with no awaits between the commands. The second Bobcat's text must not overwrite
  // the first Bobcat's request while its DFF is still loading.
  const unrelated=spawn(492,-16,-10),picador=spawn(600,-8,-10),regular=spawn(600,0,-10);
  instruction(tim);const first=spawn(478,8,-10);
  instruction(tammy);const second=spawn(478,16,-10);
  const next=spawn(478,-16,10),following=spawn(478,-8,10);
  const cars=await Promise.all([unrelated,picador,regular,first,second,next,following].map(h=>mission.vehicles.whenSettled(h)));
  const plates=cars.map(car=>car?.assets.plate??null);
  const textureSource=(car:any)=>car?.assets.textures.find((t:any)=>t.name==='carplate');
  const textTextureModule='/src/vehicle/nativeCarPlates.ts',decodeModule='/src/assets/modelTextures.ts';
  const [{plateTextTexture},{decodeNamedTextures},dictionary]=await Promise.all([
   import(/* @vite-ignore */ textTextureModule),import(/* @vite-ignore */ decodeModule),
   fetch('/play/world/files/vehicles/vehicle.txd').then(async response=>new Uint8Array(await response.arrayBuffer())),
  ]);
  const plateRasters=decodeNamedTextures(['platecharset','carpback','plateback1','plateback2','plateback3'],dictionary);
  const raster=(name:string)=>plateRasters.find((t:any)=>t.name===name);
  const charset=raster('platecharset');
  const pixelMatch=(car:any,text:string)=>{
   const binding=car?.car.materialBindings().find((b:any)=>b.source.texture.toLowerCase()==='carplate');
   const pixels=binding?.material.map?.image?.data,expected=plateTextTexture(text,charset).mips[0].data;
   return !!pixels&&pixels.length===expected.length&&pixels.every((value:number,index:number)=>value===expected[index]);
  };
  // An unclaimed model request can also be taken by the fleet outside CREATE_CAR.
  instruction(sherm);
  const fleetCar=await game.fleet().spawnScriptCar(600,{x:p.x+8,y:p.z,z:-p.y-10},0);
  const nextFleetCar=await game.fleet().spawnScriptCar(600,{x:p.x+16,y:p.z,z:-p.y-10},0);
  // A write after CREATE_CAR should affect the next logical spawn, even if the earlier default car is still loading.
  const earlier=spawn(600,8,20);
  instruction(sherm);const reserved=spawn(600,16,20);
  const [earlierCar,reservedCar]=await Promise.all([earlier,reserved].map(h=>mission.vehicles.whenSettled(h)));
  instruction(buggyPlate);instruction(buggyDesign);
  const buggy=await mission.vehicles.whenSettled(spawn(424,16,10));
  const buggyPlateConsumed=!mission.runtime.game.customPlates.has(424)&&pixelMatch(buggy,'LA5H L3Y');
  instruction(savannaPlate);
  const lowriderHandle=spawn(567,0,10),lowrider=await mission.vehicles.whenSettled(lowriderHandle);
  const bumper=lowrider.car.root.getObjectByName('bump_rear_dummy');
  const fittedMaps=(name:string)=>{
   const maps:any[]=[];
   for(const child of bumper.children)if(child.userData.nativePart)child.traverse((object:any)=>{
    if(object.isMesh)for(const material of [object.material].flat())if(material.map?.name===name)maps.push(material.map);
   });
   return maps;
  };
  const stockBack=lowrider.car.materialBindings().filter((b:any)=>b.source.texture==='carpback').map((b:any)=>b.material.map);
  const stockFront=lowrider.car.materialBindings().find((b:any)=>b.source.texture==='carplate').material.map;
  const equalPixels=(data:Uint8ClampedArray,expected:Uint8ClampedArray)=>
   data.length===expected.length&&data.every((value,index)=>value===expected[index]);
  const exactPixels=(maps:any[],expected:Uint8ClampedArray)=>maps.length>0&&maps.every(({image:{data}})=>equalPixels(data,expected));
  const weather=game.weather(),parts=game.fleet().catalog.upgrades;
  weather.updateRegion(-2020,200); // San Fierro
  world.addVehicleMod(lowriderHandle,1187);
  weather.updateRegion(2500,-1650); // A later region change while the part streams.
  await parts.partAsset(1187);
  const regionalBack=exactPixels(fittedMaps('carpback'),raster('plateback1').mips[0].data);
  const sampler=fittedMaps('carpback').map(({magFilter,minFilter,wrapS,wrapT})=>[magFilter,minFilter,wrapS,wrapT]);
  const expected=plateTextTexture(' LVA4L  ',charset).mips[0].data;
  const tunedPlate=exactPixels(fittedMaps('carplate'),expected),sharedForeground=fittedMaps('carplate').every(map=>map===stockFront);
  world.removeVehicleMod(lowriderHandle,1187);
  // SCM 0771 sets the model's design byte. It takes priority over the region during the next fit.
  instruction([0x71,0x07,1,0x37,0x02,0,0,1,1,0,0,0,0x4e,0]);
  weather.updateRegion(2500,-1650);
  world.addVehicleMod(lowriderHandle,1187);
  await parts.partAsset(1187);
  const explicitBack=exactPixels(fittedMaps('carpback'),raster('plateback2').mips[0].data);
  world.removeVehicleMod(lowriderHandle,1187);
  const restoredBack=lowrider.car.materialBindings().filter((b:any)=>b.source.texture==='carpback').map((b:any)=>b.material.map);
  const stockRestored=exactPixels(restoredBack,raster('plateback3').mips[0].data)&&restoredBack.every((map:any,i:number)=>map===stockBack[i]);
  const originalPartBack=(await parts.partAsset(1187)).textures.find((t:any)=>t.name==='carpback');
  return {cancelled:cancelled===undefined,plates,rendered:[pixelMatch(cars[1],' SHERM  '),pixelMatch(cars[3],'  TIM   '),pixelMatch(cars[4],' TAMMY  ')],
   defaultShared:textureSource(cars[5])===textureSource(cars[6]),fleetText:fleetCar.assets.plate.text,afterFleet:nextFleetCar.assets.plate.text,
   laterWrite:[earlierCar.assets.plate.text,reservedCar.assets.plate.text],buggyPlateConsumed,tunedPlate,sharedForeground,regionalBack,sampler,explicitBack,stockRestored,
   sourcePreserved:equalPixels(originalPartBack.mips[0].data,raster('carpback').mips[0].data)};
 },{sherm,tim,tammy,savannaPlate,buggyPlate,buggyDesign});
 expect(result.cancelled).toBe(true);
 expect(result.plates[1]).toEqual({text:' SHERM  ',design:2});
 expect(result.plates[3]).toEqual({text:'  TIM   ',design:2});
 expect(result.plates[4]).toEqual({text:' TAMMY  ',design:2});
 for(const i of [0,2,5,6])expect(result.plates[i]?.text).toMatch(/^[A-W][A-W][0-8][0-8] [0-8][A-W][A-W]$/);
 expect(result.rendered).toEqual([true,true,true]);
 expect(result.defaultShared).toBe(true);
 expect(result.fleetText).toBe(' SHERM  ');
 expect(result.afterFleet).toBe(result.plates[2]?.text);
 expect(result.laterWrite).toEqual([result.afterFleet,' SHERM  ']);
 expect(result.buggyPlateConsumed).toBe(true);
 expect(result.tunedPlate).toBe(true);
 expect(result.sharedForeground).toBe(true);
 expect(result.regionalBack).toBe(true);
 expect(result.sampler.length).toBeGreaterThan(0);
 for(const sampler of result.sampler)expect(sampler).toEqual([LinearFilter,LinearFilter,ClampToEdgeWrapping,ClampToEdgeWrapping]);
 expect(result.explicitBack).toBe(true);
 expect(result.stockRestored).toBe(true);
 expect(result.sourcePreserved).toBe(true);
 expect(errors).toEqual([]);
});
