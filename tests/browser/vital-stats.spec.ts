import {expect,test,type Page} from '@playwright/test';
import {endStoryMission} from './freeRoam';

async function start(page:Page,touch=false){
 await page.goto(touch?'/?touch=1':'/');
 await page.getByRole('button',{name:'Explore San Andreas',exact:true}).click({timeout:90000});
 await endStoryMission(page);
 await page.waitForFunction(()=>(window as any).__game.sim.player.grounded);
}
test('on foot the stats button replaces the radar while held and respects script control',async({page})=>{
 test.setTimeout(150000);
 await start(page);
 const panel=page.getByRole('group',{name:'Vital stats'}),radar=page.locator('.native-navigation button').first();
 await expect(radar).toBeVisible();
 await page.keyboard.down('Tab');
 await expect(panel).toBeVisible();
 await expect(radar).toBeHidden();
 await expect(panel.getByRole('progressbar')).toHaveCount(6);
 const stamina=panel.getByRole('progressbar',{name:'Stamina'});
 await page.evaluate(()=>(window as any).__game.missionForProfiling().runtime.game.stats.set(22,350));
 await expect(stamina).toHaveAttribute('aria-valuenow','350');
 // RYDER3 disables and restores the button while the input is still down.
 const runSwitch=(offset:number)=>page.evaluate(async offset=>{
  const r=(window as any).__game.missionForProfiling().runtime;
  const script=new Uint8Array(await (await fetch('/play/world/files/scripts/main.scm')).arrayBuffer());
  r.start(0,[],{space:Uint8Array.of(...script.subarray(offset,offset+7),0x4e,0)});
 },offset);
 await runSwitch(798357);await expect(panel).toBeHidden();await expect(radar).toBeVisible();
 await runSwitch(803244);await expect(panel).toBeVisible();
 await page.keyboard.up('Tab');
 await expect(panel).toBeHidden();await expect(radar).toBeVisible();
 const h=await page.evaluate(()=>{
  const g=(window as any).__game,p=g.sim.player.position;
  return g.missionForProfiling().vehicles.create(481,{x:p.x+3,y:-p.z,z:p.y},90);
 });
 await page.waitForFunction(h=>!!(window as any).__game.missionForProfiling().vehicles.entity(h),h);
 await page.evaluate(h=>(window as any).__game.missionForProfiling().runtime.world.warpPedIntoCar(1,h),h);
 await page.waitForFunction(()=>!!(window as any).__game.fleet()?.occupiedBike);
 await page.keyboard.down('Tab');
 await page.evaluate(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r))));
 await expect(panel).toBeHidden();await expect(radar).toBeVisible();
 await page.keyboard.up('Tab');
});

test.describe('Ryder stats tutorial',()=>{
 test.use({hasTouch:true,isMobile:true,viewport:{width:568,height:320}});
 test('the actual FUDHLP3 instruction offers a working Action hold even across help expiry',async({page},testInfo)=>{
  test.setTimeout(150000);
  await start(page,true);
  await page.evaluate(async()=>{
   const r=(window as any).__game.missionForProfiling().runtime;
   const script=new Uint8Array(await (await fetch('/play/world/files/scripts/main.scm')).arrayBuffer());
   r.start(0,[],{space:Uint8Array.of(...script.subarray(484694,484705),0x4e,0)});
  });
  await expect(page.locator('.help-box')).toContainText(/hold ACTION/i);
  const action=page.getByRole('button',{name:'Action',exact:true});
  await expect(action).toBeVisible();
  const box=await action.boundingBox();
  const cdp=await page.context().newCDPSession(page);
  await cdp.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{x:box!.x+box!.width/2,y:box!.y+box!.height/2}]});
  const panel=page.getByRole('group',{name:'Vital stats'});
  await expect(panel).toBeVisible();
  await page.evaluate(()=>{
   const game=(window as any).__game.missionForProfiling().runtime.game;
   game.help.set(undefined,true,false,false,game.messages);
  });
  await expect(page.locator('.help-box')).toBeHidden();
  await expect(action).toBeVisible();
  await expect(panel).toBeVisible();
  await cdp.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});
  await expect(panel).toBeHidden();
  await expect(action).toBeHidden();
  // The status readout remains available after the lesson. Cancelling a
  // pointer must release the display even when the touch never ends.
  for(const [width,height] of [[568,320],[844,390]]){
   await page.setViewportSize({width,height});
   const status=await page.locator('.status-numbers').boundingBox();
   await cdp.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{x:status!.x+status!.width/2,y:status!.y+status!.height/2}]});
   await expect(panel).toBeVisible();
   const rect=await panel.boundingBox();
   expect(rect!.x).toBeGreaterThanOrEqual(0);
   expect(rect!.x+rect!.width).toBeLessThan(status!.x);
   expect(rect!.y+rect!.height).toBeLessThan(height);
   await page.screenshot({path:testInfo.outputPath('vitals-'+width+'.png')});
   await cdp.send('Input.dispatchTouchEvent',{type:'touchCancel',touchPoints:[]});
   await expect(panel).toBeHidden();
  }
 });
});

test('the left shoulder controls stats and a disconnected controller releases them',async({page})=>{
 test.setTimeout(120000);
 await page.addInitScript(()=>{
  const pad={connected:true,mapping:'standard',axes:[0,0,0,0],buttons:Array.from({length:17},()=>({pressed:false,value:0}))};
  Object.defineProperty(navigator,'getGamepads',{configurable:true,value:()=>pad.connected?[pad]:[]});
 });
 await start(page);
 const panel=page.getByRole('group',{name:'Vital stats'});
 await page.evaluate(()=>Object.assign(navigator.getGamepads()[0]!.buttons[4],{pressed:true,value:1}));
 await expect(panel).toBeVisible();
 await page.evaluate(()=>Object.assign(navigator.getGamepads()[0]!,{connected:false}));
 await expect(panel).toBeHidden();
 await expect(page.locator('.minimap-button')).toBeVisible();
});
