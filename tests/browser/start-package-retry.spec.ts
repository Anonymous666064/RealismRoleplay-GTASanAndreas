import {test,expect} from '@playwright/test';

test('a failed story module releases the opening fade and lets the player move', async ({ page }) => {
 let release: () => void = () => {};
 const gate = new Promise<void>(resolve => { release = resolve; });
 const modulePath = /\/src\/simulation\/ScmMission\.ts(?:\?|$)/;
 await page.route(modulePath, async route => { await gate; await route.abort(); });
 const requested = page.waitForRequest(modulePath);
 try {
  await page.goto('/');
  await page.getByRole('button', { name: 'Explore San Andreas', exact: true }).click({ timeout: 30000 });
  await requested;
  await expect(page.locator('.screen-fade')).toHaveCSS('opacity', '1');
  release();
  await expect(page.locator('.prompt')).toContainText('The story could not load. Free roam is available.');
  await expect(page.locator('.screen-fade')).toHaveCSS('opacity', '0', { timeout: 5000 });
  const from = await page.evaluate(() => (window as any).__game.state().player.position);
  await page.keyboard.down('KeyW');
  try {
   await expect.poll(async () => {
    const to = await page.evaluate(() => (window as any).__game.state().player.position);
    return Math.hypot(to.x - from.x, to.z - from.z);
   }).toBeGreaterThan(1);
  } finally {
   await page.keyboard.up('KeyW');
  }
 } finally {
  release();
 }
});

/** A start package download that fails once (a busy server's 503) is tried again, and the game starts. */
test('the game starts after the start package fails to download once',async({page})=>{
 test.setTimeout(240000);const errors:string[]=[];page.on('pageerror',e=>errors.push(e.message));
 let requests=0;
 await page.route(/\.scene\.bin(\?|$)/,route=>{requests++;return requests===1?route.fulfill({status:503,body:'busy'}):route.continue();});
 await page.goto('/');await page.getByRole('button',{name:'Explore San Andreas',exact:true}).click({timeout:120000});
 await page.waitForFunction(()=>(window as any).__game?.state()?.player?.grounded===true,undefined,{timeout:120000});
 expect(requests).toBeGreaterThanOrEqual(2);
 expect(errors).toEqual([]);
});

test('the packaged terrain is playable while archive identity is still downloading',async({page})=>{
 test.setTimeout(30000);
 const errors:string[]=[];page.on('pageerror',e=>errors.push(e.message));
 let held=false,release!:()=>void;
 const gate=new Promise<void>(resolve=>{release=resolve;});
 await page.route('**/play/world/manifest.json',async route=>{
  if(!held){held=true;await gate;}
  await route.continue().catch(()=>{});
 });
 try{
  await page.goto('/');
  await expect.poll(()=>held).toBe(true);
  const play=page.getByRole('button',{name:'Explore San Andreas',exact:true});
  await expect(play).toBeEnabled({timeout:8000});
  await play.click();
  await page.waitForFunction(()=>(window as any).__game?.state()?.player?.grounded===true);
  expect(errors).toEqual([]);
 }finally{release();}
});

test('a stalled preload is canceled so the start package can retry',async({page})=>{
 test.setTimeout(60000);
 const failures:string[]=[],errors:string[]=[];
 page.on('requestfailed',request=>{if(request.url().endsWith('/world-start.scene.bin'))failures.push(request.failure()?.errorText??'');});
 page.on('pageerror',error=>errors.push(error.message));
 let requests=0,release!:()=>void;
 const gate=new Promise<void>(resolve=>{release=resolve;});
 await page.route('**/world-start.scene.bin',async route=>{
  if(++requests===1){await gate;await route.abort().catch(()=>{});return;}
  await route.continue();
 });
 try{
  await page.goto('/');
  await page.getByRole('button',{name:'Explore San Andreas',exact:true}).click({timeout:45000});
  await page.waitForFunction(()=>(window as any).__game?.state()?.player?.grounded===true);
  expect(requests).toBe(2);
  expect(failures).toEqual(['net::ERR_ABORTED']);
  expect(errors).toEqual([]);
 }finally{release();}
});
