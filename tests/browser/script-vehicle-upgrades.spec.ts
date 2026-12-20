import {expect,test} from '@playwright/test';
import {readFileSync} from 'node:fs';
import {decodeScmInstructions,readScmHeader} from '../../src/assets/scm';
import {scmOpcode} from '../../src/engine/scmOpcodes';
import {endStoryMission} from './freeRoam';

test('the named mission wheel set loads, fits on all four wheels, and can be released and removed',async({page})=>{
 test.setTimeout(120000);
 const errors:string[]=[];page.on('pageerror',error=>errors.push(error.message));
 const script=new Uint8Array(readFileSync('public/play/world/files/scripts/main.scm'));
 const {start,end}=readScmHeader(script).missions[31];
 const instructions=decodeScmInstructions(script,start,end);
 const command=(name:string)=>instructions.find(i=>i.name===name)!;
 const code=(name:string)=>{const {offset,end}=command(name);return [...script.subarray(offset,end),0x4e,0];};
 const fit=command('ADD_VEHICLE_MOD'),carLocal=Number(fit.parameters[0].value),resultLocal=Number(fit.parameters[2].value);
 const removeOpcode=scmOpcode('REMOVE_VEHICLE_MOD');
 // Removal uses the same car and model inputs as ADD_VEHICLE_MOD, without the output local.
 const modelInputs=script.subarray(fit.offset+2,fit.end-3);
 const routines={request:code('REQUEST_VEHICLE_MOD'),check:code('HAS_VEHICLE_MOD_LOADED'),fit:code('ADD_VEHICLE_MOD'),
  release:code('MARK_VEHICLE_MOD_AS_NO_LONGER_NEEDED'),remove:[removeOpcode&255,removeOpcode>>8,...modelInputs,0x4e,0]};
 await page.goto('/');
 await page.getByRole('button',{name:'Explore San Andreas',exact:true}).click({timeout:90000});
 await endStoryMission(page);
 await page.waitForFunction(()=>{
  const g=(window as any).__game,s=g.state();return g.fleet()?.upgradeTables()&&s.player.grounded&&!s.terrainHold&&s.fadeAlpha===0;
 });
 const before=await page.evaluate(({routines,carLocal,resultLocal})=>{
  const g=(window as any).__game,m=g.missionForProfiling(),world=m.runtime.world;
  const p=world.pedPosition(1),handle=world.createCar(413,p.x+7,p.y+7,-100);
  const run=(name:keyof typeof routines)=>{
   const space=Uint8Array.from(routines[name]),slot=m.runtime.start(0,[],{space,mission:true});
   slot.thread.usesMissionCleanup=false;
   slot.thread.locals.setInt32(carLocal*4,handle,true);
   slot.thread.run(g.gameTimeMs(),10,1);
   return {condition:slot.thread.condition,output:slot.thread.locals.getInt32(resultLocal*4,true)};
  };
  const snapshot=()=>{
   const car=m.vehicles.entity(handle);if(!car)return null;
   const parts=(Object.values(car.car.wheelFrameNames()) as string[]).map(name=>{
    let count=0;car.car.root.getObjectByName(name)?.traverse((o:any)=>{if(o.userData.nativePart)count++;});return count;
   });
   return {slot:world.getCurrentCarMod(handle,12),parts};
  };
  g.upgradeReplay={run,snapshot};
  // The original mission uses the negated form in its wait loop.
  const cold=run('check').condition;
  run('request');
  return {cold,pending:run('check').condition};
 },{routines,carLocal,resultLocal});
 expect(before).toEqual({cold:true,pending:true});
 await page.waitForFunction(()=>{
  const {upgradeReplay}= (window as any).__game;return upgradeReplay.snapshot()&&!upgradeReplay.run('check').condition;
 });
 expect(await page.evaluate(()=>(window as any).__game.upgradeReplay.run('fit').output)).toBe(-1);
 await expect.poll(()=>page.evaluate(()=>(window as any).__game.upgradeReplay.snapshot())).toEqual({slot:1025,parts:[1,1,1,1]});
 const afterRelease=await page.evaluate(()=>{
  const replay=(window as any).__game.upgradeReplay;replay.run('release');
  return {stillResident:!replay.run('check').condition,...replay.snapshot()};
 });
 expect(afterRelease).toEqual({stillResident:true,slot:1025,parts:[1,1,1,1]});
 const linked=await page.evaluate(async()=>{
  const g=(window as any).__game,w=g.missionForProfiling().runtime.world,parts=g.fleet().catalog.upgrades;
  const left=parts.idOf('wg_l_a_s'),right=parts.idOf('wg_r_a_s');
  await parts.partAsset(left);
  const oneLoaded=w.hasVehicleModLoaded(left);
  w.requestVehicleMod('WG_L_A_S');
  await parts.partAsset(right);
  const bothLoaded=w.hasVehicleModLoaded(left)&&w.hasVehicleModLoaded(right);
  const names=new Set<string>([...parts.carMods.mods.values()].flat());
  const otherParts=[...names].map(name=>parts.idOf(name)).filter(id=>id!==undefined&&id!==left&&id!==right&&id!==1025).slice(0,50);
  const loaded=await Promise.all(otherParts.map(id=>parts.partAsset(id)));
  return {oneLoaded,bothLoaded,loaded:loaded.filter(Boolean).length,pairStillResident:w.hasVehicleModLoaded(left),
   wheelStillResident:w.hasVehicleModLoaded(1025),fitted:g.upgradeReplay.snapshot()};
 });
 expect(linked).toEqual({oneLoaded:false,bothLoaded:true,loaded:50,pairStillResident:true,wheelStillResident:false,fitted:{slot:1025,parts:[1,1,1,1]}});
 await page.evaluate(()=>(window as any).__game.upgradeReplay.run('remove'));
 expect(await page.evaluate(()=>(window as any).__game.upgradeReplay.snapshot())).toEqual({slot:-1,parts:[0,0,0,0]});
 expect(errors).toEqual([]);
});
