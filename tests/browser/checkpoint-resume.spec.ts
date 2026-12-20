import {expect,test,type Page} from '@playwright/test';

const location={x:2495,y:-1665,z:13.5,heading:0,timeMinutes:480};
const checkpoint=JSON.stringify({version:1,savedLocation:location});

async function begin(page:Page){
  await page.addInitScript(save=>localStorage.setItem('web-gta.progress.v1',save),checkpoint);
  await page.goto('/');
  await page.getByRole('button',{name:'Explore San Andreas',exact:true}).click({timeout:60000});
}

const player=(page:Page)=>page.evaluate(()=>{
  const game=(window as any).__game;
  return {position:{...game.sim.player.position},yaw:game.render().yaw,time:game.gameTimeMs()};
});

async function holdMovement(page:Page,key:string,ms:number){
  const from=await player(page);
  await page.keyboard.down(key);
  try{
    await page.waitForFunction(time=>(window as any).__game.gameTimeMs()>=time,from.time+ms,{timeout:20000});
  }finally{await page.keyboard.up(key);}
  return {from,to:await player(page)};
}

test('a checkpoint waits for world initialization before handing over controls',async({page,context})=>{
  test.setTimeout(90000);
  let release!:()=>void;
  const gate=new Promise<void>(resolve=>{release=resolve;});
  await context.route('**/play/world/manifest.json',async route=>{await gate;await route.continue().catch(()=>{});});
  try{
    await begin(page);
    const loading=await holdMovement(page,'KeyD',1750);
    expect(Math.hypot(loading.to.position.x-loading.from.position.x,loading.to.position.z-loading.from.position.z)).toBeLessThan(.1);
    await expect(page.locator('.screen-fade')).toHaveCSS('opacity','1');
    await page.evaluate(()=>window.dispatchEvent(new Event('pagehide')));
    expect(await page.evaluate(()=>localStorage.getItem('web-gta.progress.v1'))).toBe(checkpoint);
  }finally{release();}
  await expect(page.locator('.screen-fade')).toHaveCSS('opacity','0',{timeout:30000});
  const restored=await player(page);
  expect(Math.hypot(restored.position.x-location.x,restored.position.z+location.y)).toBeLessThan(.75);
  expect(restored.yaw).toBeCloseTo(Math.PI,5);
  const moving=await holdMovement(page,'KeyW',1400);
  expect(moving.to.position.z-moving.from.position.z).toBeGreaterThan(1);
});

test('a world download failure releases the player on the bundled street and keeps the checkpoint',async({page,context})=>{
  test.setTimeout(90000);
  await context.route('**/play/world/manifest.json',route=>route.fulfill({status:404,body:'unavailable'}));
  await begin(page);
  await expect(page.locator('.prompt')).toContainText('Your save point could not be loaded.',{timeout:30000});
  await expect(page.locator('.screen-fade')).toHaveCSS('opacity','0');
  const moving=await holdMovement(page,'KeyD',1400);
  expect(moving.to.position.x-moving.from.position.x).toBeGreaterThan(1);
  expect(await page.evaluate(()=>JSON.parse(localStorage.getItem('web-gta.progress.v1')!).savedLocation)).toEqual(location);
});

test('a checkpoint loads if the story scheduler becomes empty before the opening',async({page})=>{
  await page.addInitScript(save=>localStorage.setItem('web-gta.progress.v1',save),checkpoint);
  await page.goto('/');
  await page.waitForFunction(()=>(window as any).__game?.missionForProfiling());
  await page.evaluate(()=>{
    const runtime=(window as any).__game.missionForProfiling().runtime, start=runtime.start;
    runtime.start=function(...args:unknown[]){
      this.start=start;
      const slot=start.apply(this,args);
      slot.thread.run=()=>{throw new Error('story initialization failed');};
      return slot;
    };
  });
  await page.getByRole('button',{name:'Explore San Andreas',exact:true}).click();
  await expect.poll(()=>page.evaluate(()=>{
    const mission=(window as any).__game.missionForProfiling();
    return {active:mission.runtime.active.length,failed:mission.gaveUp.some((failure:any)=>failure.detail==='Error: story initialization failed')};
  })).toEqual({active:0,failed:true});
  await expect(page.locator('.screen-fade')).toHaveCSS('opacity','0',{timeout:10000});
  await expect(page.locator('.prompt')).toContainText('The story stopped before the opening. Free roam is available.');
  const moving=await holdMovement(page,'KeyW',1400);
  expect(Math.hypot(moving.from.position.x-location.x,moving.from.position.z+location.y)).toBeLessThan(.75);
  expect(moving.to.position.z-moving.from.position.z).toBeGreaterThan(1);
  expect(await page.evaluate(()=>JSON.parse(localStorage.getItem('web-gta.progress.v1')!).savedLocation)).toEqual(location);
});
