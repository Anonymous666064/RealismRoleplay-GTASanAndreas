import {readFileSync} from 'node:fs';
import {expect,test} from '@playwright/test';
import {readSavePoints} from '../../src/assets/scmSavePoints';

test.use({isMobile:true,hasTouch:true,viewport:{width:667,height:375}});
const file=new Uint8Array(readFileSync('public/play/world/files/scripts/main.scm'));
const points=readSavePoints(file);
for(const [index,offset] of [1318539,1347507,184474,184981].entries()){
 const {slot,respawn,pickup,heading}=points[14+index];
 test('story disc '+(slot+1)+' requires its unlock and saves at its own destination',async({page},info)=>{
  test.setTimeout(100000);
  await page.addInitScript(([x,y,z])=>{
   localStorage.setItem('web-gta.progress.v1',JSON.stringify({version:1,cityUnlocked:2,savedLocation:{
    x,y,z:z+.1,heading:0,timeMinutes:690,storyUnavailable:true,
   }}));
  },respawn);
  await page.goto('/?touch=1');
  await page.getByRole('button',{name:'Explore San Andreas',exact:true}).tap({timeout:60000});
  await page.waitForFunction(()=>{
   const g=(window as any).__game,s=g?.state(),r=g?.missionForProfiling()?.runtime;
   return s?.player.grounded&&!s.terrainHold&&s.fadeAlpha===0&&r?.active.some(({thread}:any)=>thread.name==='PSAVE1');
  },undefined,{timeout:30000});
  const read=()=>page.evaluate(slot=>{
   const g=(window as any).__game,r=g.missionForProfiling().runtime;
   const at=(n:number)=>r.globals.getInt32(n,true);
   return {count:at(3540),disc:r.game.pickups.at(at(3460+4*slot))?.position,faults:g.state().subsystemFaults};
  },slot);
  expect(await read()).toEqual({count:13,disc:undefined,faults:[]});
  // Each installed unlock contains CREATE_PICKUP followed by the new PSAVE1 count.
  await page.evaluate(bytes=>(window as any).__game.missionForProfiling().runtime.start(0,[],{space:Uint8Array.from(bytes)}),
   [...file.slice(offset,offset+25),0x4e,0]);
  await expect.poll(read).toMatchObject({count:slot+1,disc:expect.any(Object)});
  const {disc}=await read();
  expect(Math.hypot(disc.x-pickup[0],disc.y-pickup[1],disc.z-pickup[2])).toBeLessThan(.25);
  await page.evaluate(({x,y,z})=>{
   const g=(window as any).__game;
   g.missionForProfiling().runtime.world.setPedCoordinatesNoOffset(1,x,y,g.groundAt(x,-y,z+2));
  },disc);
  const menu=page.getByRole('dialog',{name:'Save game'});
  await expect(menu.getByText(/cannot resume this part of the story/)).toBeVisible({timeout:15000});
  await page.screenshot({path:info.outputPath('save.png')});
  await menu.getByRole('button',{name:'Save checkpoint'}).tap();
  await expect(menu).toBeHidden();
  const saved=await page.evaluate(()=>JSON.parse(localStorage.getItem('web-gta.progress.v1')!).savedLocation);
  console.log('Story disc',JSON.stringify({slot,disc,respawn:[saved.x,saved.y,saved.z],heading:saved.heading,unavailable:saved.storyUnavailable}));
  expect([saved.x,saved.y,saved.z]).toEqual(respawn);
  expect(saved.heading).toBeCloseTo((heading*Math.PI/180+Math.PI)%(2*Math.PI),6);
  expect(saved.storyUnavailable).toBe(true);
  expect((await read()).faults).toEqual([]);
 });
}
