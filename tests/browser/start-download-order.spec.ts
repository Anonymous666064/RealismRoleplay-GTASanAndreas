import {test,expect} from '@playwright/test';
import type {StaticWorldManifest} from '../../src/assets/staticWorldArchive';

test('the game page links to the workshops before the game script downloads', async ({ page }) => {
  let releaseScript: () => void = () => {};
  let releaseStyles: () => void = () => {};
  const scriptGate = new Promise<void>(resolve => { releaseScript = resolve; });
  const stylesGate = new Promise<void>(resolve => { releaseStyles = resolve; });
  await page.route(/\/src\/main\.ts(?:\?|$)/, async route => {
    await scriptGate;
    await route.continue();
  });
  await page.route(/\/src\/style\.css(?:\?|$)/, async route => {
    await stylesGate;
    await route.continue();
  });
  try {
    // A slow stylesheet must not hold up the initial terrain request.
    await Promise.all([
      page.waitForRequest('**/world-start.scene.bin', { timeout: 15000 }),
      page.goto('/', { waitUntil: 'commit' }),
    ]);
    releaseStyles();
    const menu = page.getByRole('dialog', { name: 'San Andreas' });
    await expect(menu.getByRole('heading', { name: 'San Andreas' })).toBeVisible();
    await expect(menu.getByRole('button', { name: 'Loading the native world…' })).toBeDisabled();
    await expect(page.locator('#game-menu')).toHaveCSS('position', 'absolute');
    await expect(page.locator('canvas.world')).toHaveCount(0);
    const textureLibrary = menu.getByRole('link', { name: 'Texture library' });
    const opened = page.waitForEvent('popup');
    await textureLibrary.click();
    const workshop = await opened;
    await expect(workshop.getByRole('heading', { name: 'Local texture library' })).toBeVisible();
    await workshop.close();

    await textureLibrary.focus();
    releaseScript();
    await expect(page.locator('canvas.world')).toBeVisible();
    await expect(textureLibrary).toBeFocused();
    await expect(menu.getByRole('button', { name: 'Explore San Andreas' })).toBeEnabled({ timeout: 30000 });
  } finally {
    releaseStyles();
    releaseScript();
  }
});

test('waiting for an imported scene skips the packaged population and mission modules', async ({ page }) => {
  const packagedModules: string[] = [];
  page.on('request', request => {
    const path = new URL(request.url()).pathname;
    if (/\/(?:WorldPedestrians|ScmMission|ScmGameCommands|scmCommands|nativeScene|importedSpawn|localPlayerCharacter)\.ts$/.test(path)) packagedModules.push(path);
  });
  await page.goto('/?sceneTest=local-preview');
  await expect(page.locator('.menu-message')).toHaveText('Waiting for the local imported scene…');
  expect(packagedModules).toEqual([]);
});

/* What the menu's button waits on (the start package) has a phone's connection to itself: the radar's map, the streamed
 * scripts and the sound banks, wanted only once play starts, are asked for after it has arrived and the menu is up. */
test('startup loads the scene installers early, reuses the manifest, and defers gameplay downloads',async({page,request})=>{
 test.setTimeout(240000);
 await page.addInitScript(()=>performance.setResourceTimingBufferSize(2048));
 const response=await request.get('/play/world/manifest.json');
 expect(response.ok()).toBe(true);
 const manifest:StaticWorldManifest=await response.json();
 const script=manifest.resources.find(resource=>resource.path==='scripts/script.img');
 expect(script).toBeDefined();
 const scriptPath=`/play/world/${script!.packed?.file??`files/${script!.path}`}`;
 const started=new Map<string,number>(),finished=new Map<string,number>();const t0=Date.now();
 const key=(url:string)=>{
  const path=new URL(url).pathname;
  return path===scriptPath?'script.img':/\/(world-start\.scene\.bin|san-andreas\.png|banks\.json|WorldPedestrians\.ts|ScmMission\.ts|nativeScene\.ts|importedSpawn\.ts|localPlayerCharacter\.ts)$/.exec(path)?.[1];
 };
 page.on('request',r=>{const k=key(r.url());if(k&&!started.has(k))started.set(k,Date.now()-t0);});
 page.on('requestfinished',r=>{const k=key(r.url());if(k&&!finished.has(k))finished.set(k,Date.now()-t0);});
 // A phone's connection: the start package takes a while.
 await page.route('**/world-start.scene.bin',async route=>{const response=await route.fetch();await new Promise(r=>setTimeout(r,4000));await route.fulfill({response});});
 await page.goto('/?touch=1');await page.getByRole('button',{name:'Explore San Andreas',exact:true}).waitFor({timeout:120000});
 const deferred=['san-andreas.png','script.img','banks.json','ScmMission.ts'];
 const early=['WorldPedestrians.ts','nativeScene.ts','importedSpawn.ts','localPlayerCharacter.ts'];
 await expect.poll(()=>[...deferred,...early].every(k=>started.has(k)),{timeout:30000}).toBe(true);
 const pack=finished.get('world-start.scene.bin')!;expect(pack).toBeGreaterThan(0);
 for(const k of early)expect(started.get(k),k).toBeLessThan(pack);
 for(const k of deferred)expect(started.get(k),k).toBeGreaterThanOrEqual(pack);
 // The streaming worker has its own manifest read. This observes the page's archive and terrain installer.
 expect(await page.evaluate(()=>performance.getEntriesByName(new URL('/play/world/manifest.json',location.href).href,'resource').length)).toBe(1);
});
