import {test,expect,type Page} from '@playwright/test';
import {readFileSync} from 'node:fs';
const interiorsPublished=(JSON.parse(readFileSync('public/play/world/manifest.json','utf8')).archives??[]).some((a:{name:string})=>a.name==='gta_int.img');
/** CJ's bedroom disc (slot 0): area 3, above Grove Street and 20 units from the start. */
const seed=(page:Page)=>page.addInitScript(()=>{localStorage.setItem('web-gta.progress.v1',JSON.stringify({version:1,money:500,savedLocation:{x:2495.9,y:-1707.4,z:1013.3,heading:Math.PI,timeMinutes:600,area:3,enexStack:[]}}));});
const player=(page:Page)=>page.evaluate(()=>{const s=(window as any).__game.state();return {p:s.player.position,grounded:s.player.grounded,minutes:s.timeMinutes};});
const start=async(page:Page)=>{await page.goto('/');await page.getByRole('button',{name:'Explore San Andreas',exact:true}).click({timeout:120000});};

test('a save made inside an interior loads back inside it before revealing the world',async({page,context})=>{
 test.skip(!interiorsPublished,'Requires gta_int.img published with the world.');test.setTimeout(240000);
 const errors:string[]=[];page.on('pageerror',e=>errors.push(e.message));
 let held=false,release!:()=>void;
 const gate=new Promise<void>(resolve=>{release=resolve;});
 // Hold the interior's model payload while the script initializes and the player is waiting to resume.
 await context.route('**/play/world/int/chunks/**',async route=>{held=true;await gate;await route.continue().catch(()=>{});});
 try{
  await seed(page);await start(page);
  await expect.poll(()=>held,{timeout:60000}).toBe(true);
  await expect(page.locator('.screen-fade')).toHaveCSS('opacity','1');
  await page.evaluate(()=>{
   const w=window as any;
   function check(){
    const g=w.__game,s=g.state();
    if(s.lighting.area!==3||s.fadeAlpha!==0||s.terrainHold||s.entryExits.loading){requestAnimationFrame(check);return;}
    const {x,y,z}=s.player.position;
    w.__firstVisible={y,floor:g.groundAt(x,z,y+1.6)};
   }
   requestAnimationFrame(check);
  });
 }finally{release();}
 await expect(page.locator('.screen-fade')).toHaveCSS('opacity','0',{timeout:120000});
 await expect.poll(async()=>{const s=await player(page);return s.grounded&&s.p.y>1000;},{timeout:120000}).toBe(true);
 await page.waitForFunction(()=>(window as any).__firstVisible);
 const {y,floor}=await page.evaluate(()=>(window as any).__firstVisible);
 expect(floor).not.toBeNull();
 expect(Math.abs(y-floor)).toBeLessThan(.06);
 // It stays there: the floor it stands on is the interior's.
 await page.waitForTimeout(5000);const s=await player(page);
 expect(Math.hypot(s.p.x-2495.9,s.p.z-1707.4)).toBeLessThan(3);expect(s.p.y).toBeGreaterThan(1010);expect(s.grounded).toBe(true);
 expect(errors).toEqual([]);
});

test('a save made inside an unavailable interior keeps its clock and leaves the player at the start',async({page,context})=>{
 test.setTimeout(240000);
 await context.route('**/play/world/manifest.json',async route=>{
  const response=await route.fetch(),manifest=await response.json();
  manifest.archives=(manifest.archives??[]).filter((archive:{name:string})=>archive.name!=='gta_int.img');
  await route.fulfill({response,json:manifest});
 });
 const errors:string[]=[];page.on('pageerror',e=>errors.push(e.message));await seed(page);await start(page);
 await expect(page.locator('.prompt')).toContainText('Your save point could not be loaded.',{timeout:60000});
 await expect(page.locator('.screen-fade')).toHaveCSS('opacity','0');
 await page.waitForFunction(()=>(window as any).__game?.state()?.player?.grounded===true,undefined,{timeout:90000});
 await expect.poll(async()=>(await player(page)).minutes,{timeout:60000}).toBeGreaterThanOrEqual(600);
 // Not set down in the air where the house would be.
 await page.waitForTimeout(5000);const s=await player(page);
 expect(s.p.y).toBeLessThan(100);expect(s.grounded).toBe(true);expect(s.minutes).toBeLessThan(720);
 expect(await page.evaluate(()=>JSON.parse(localStorage.getItem('web-gta.progress.v1')!).savedLocation.area)).toBe(3);
 expect(errors).toEqual([]);
});
