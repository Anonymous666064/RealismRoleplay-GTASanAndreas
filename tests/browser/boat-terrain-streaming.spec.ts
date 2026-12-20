import {expect,test} from '@playwright/test';

test('an occupied boat crosses open-water terrain windows while under power',async({page})=>{
  test.setTimeout(180000);
  const errors:string[]=[],warnings:string[]=[];
  page.on('pageerror',error=>errors.push(error.message));
  page.on('console',message=>{
    if(message.type()==='warning'&&message.text().includes('Terrain window'))warnings.push(message.text());
  });
  await page.addInitScript(()=>localStorage.setItem('web-gta.progress.v1',JSON.stringify({
    version:1,savedLocation:{x:2495,y:-1665,z:13.5,heading:0,timeMinutes:480},
  })));
  await page.goto('/');
  await page.getByRole('button',{name:'Explore San Andreas',exact:true}).click({timeout:90000});
  await page.waitForFunction(()=>{
    const game=(window as any).__game;
    const fade=document.querySelector('.screen-fade');
    return game?.missionForProfiling()?.snapshot().started&&fade&&getComputedStyle(fade).opacity==='0';
  },undefined,{timeout:60000});
  await page.evaluate(()=>{
    const game=(window as any).__game;
    game.missionForProfiling().runtime.world.setPedCoordinatesNoOffset(1,2600,-2600,-4);
  });
  await page.waitForFunction(()=>{
    const game=(window as any).__game,state=game?.state();
    return game?.sim.player.swimming&&!state.terrainHold&&state.following.pending===null;
  },undefined,{timeout:90000});
  await page.evaluate(async()=>{
    const boat=await (window as any).__game.fleet().spawnBoat(446,2600,2601,Math.PI);
    boat.finishEnter();
  });
  await page.waitForFunction(()=>(window as any).__game.fleet().occupiedBoat?.submergedInWater);
  const read=()=>page.evaluate(()=>{
    const game=(window as any).__game,boat=game.fleet().occupiedBoat,state=game.state();
    const wake=game.render().scene.getObjectByName('BoatWakes');
    return {
      wake:{visible:wake.visible,indices:wake.geometry.drawRange.count,raster:wake.material.map?.name},
      time:game.gameTimeMs(),z:boat.body.translation().z,forwardSpeed:boat.body.linvel().z,
      afloat:boat.submergedInWater,hold:state.terrainHold,following:state.following,
    };
  });
  const before=await read();
  warnings.length=0;
  await page.keyboard.down('KeyW');
  let after:Awaited<ReturnType<typeof read>>;
  try{
    await page.waitForFunction(({z,y})=>{
      const game=(window as any).__game,boat=game?.fleet()?.occupiedBoat;
      if(!boat||boat.body.translation().z<=z+110)return false;
      const {following}=game.state();
      return following.region.y<y-40&&following.pending===null;
    },{z:before.z,y:before.following.region.y},{timeout:30000});
    after=await read();
  }finally{
    await page.keyboard.up('KeyW');
  }
  expect(after.following.requests-before.following.requests).toBeGreaterThanOrEqual(2);
  expect(after.following.supportOverrides).toBe(before.following.supportOverrides);
  expect(after.following.failures).toBe(before.following.failures);
  expect(after.time-before.time).toBeLessThan(6500);
  expect(after.forwardSpeed).toBeGreaterThan(20);
  expect(after.afloat).toBe(true);
  expect(after.wake).toMatchObject({visible:true,raster:'waterwake'});
  expect(after.wake.indices).toBeGreaterThanOrEqual(24);
  expect(after.hold).toBe(false);
  expect(warnings).toEqual([]);
  expect(errors).toEqual([]);
});
