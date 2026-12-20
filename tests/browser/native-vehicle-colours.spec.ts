import {test,expect} from '@playwright/test';
import {endStoryMission} from './freeRoam';

// CVehicleModelInfo::ChooseVehicleColour: a model's vehicles walk its carcols line instead of all sharing one paint.
test('cars of one model take different carcols variations',async({page})=>{
 test.setTimeout(180000);const errors:string[]=[];page.on('pageerror',e=>errors.push(e.message));
 await page.goto('/');await page.getByRole('button',{name:'Explore San Andreas',exact:true}).click({timeout:90000});await endStoryMission(page);
 const state=()=>page.evaluate(()=>(window as any).__game.state());
 await expect.poll(async()=>(await state()).player.grounded,{timeout:60000}).toBe(true);
 // The fleet comes up after the player lands; the spawns and samples need it.
 await expect.poll(()=>page.evaluate(()=>!!(window as any).__game.fleet()),{timeout:60000}).toBe(true);
 // Await each cheat spawn and sample the specific instance it made. Other Sadlers can be parked nearby.
 const paints=await page.evaluate(async()=>{
  const game=(window as any).__game,fleet=game.fleet(),player=game.sim.player;
  const results=[];
  for(let i=0;i<4;i++){
   const car=await fleet.spawnCheatVehicle(543,player.position,player.heading);
   if(!car)throw new Error(`Sadler ${i+1} did not spawn.`);
   results.push({variation:car.assets.colourVariation,indices:car.assets.colourIndices,primary:car.assets.colors[0]});
  }
  return results;
 });
 const variations=paints.map((p:any)=>p.variation);
 expect(new Set(variations).size,JSON.stringify(paints)).toBeGreaterThan(1);
 // Consecutive spawns step the counter, so no two in a row repeat.
 for(let i=1;i<variations.length;i++)expect(variations[i],JSON.stringify(variations)).not.toBe(variations[i-1]);
 // The paint really follows the variation: the primary colour differs somewhere.
 expect(new Set(paints.map((p:any)=>JSON.stringify(p.primary))).size).toBeGreaterThan(1);
 await page.screenshot({path:'artifacts/native-vehicle-colours.png'});
 expect(errors).toEqual([]);
 console.log(JSON.stringify(paints));
});
