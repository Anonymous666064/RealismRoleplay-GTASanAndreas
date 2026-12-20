import {expect,test,type Page} from '@playwright/test';

test.use({hasTouch:true,isMobile:true,viewport:{width:667,height:375}});
test.setTimeout(100000);

async function alley(page:Page){
 await page.goto('/?campaign');
 for(const name of ['Start Game','New Game','Start new game','Skip'])
  await page.getByRole('button',{name,exact:true}).tap({timeout:60000});
 await page.waitForFunction(()=>{
  const g=(window as any).__game;
  return g?.missionForProfiling()?.playerControl&&g.sim.money===350&&g.sim.player.grounded;
 });
 return page.getByRole('button',{name:'Enter',exact:true});
}

for(const strong of [false,true])test(strong?
 'holding back cancels the BMX walk after the grace period and the next tap can retry':
 'a light backward stick does not cancel the walk to the opening BMX',async({page},info)=>{
 const enter=await alley(page);
 const zone=page.locator('.touch-stick-zone'),area=(await zone.boundingBox())!;
 const travel=Number(await zone.getAttribute('data-travel'));
 const x=area.x+area.width/2,y=area.y+area.height/2;
 const client=await page.context().newCDPSession(page);
 const finger={id:1,x,y:y+travel*(strong?1:.4)};
 const box=(await enter.boundingBox())!,tap={id:2,x:box.x+box.width/2,y:box.y+box.height/2};
 await client.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{id:1,x,y}]});
 await client.send('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:[finger]});
 await expect(page.locator('.touch-stick')).toBeVisible();
 await client.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[finger,tap]});
 // Both fingers stay down. The approach must survive the initial push.
 const start=await page.waitForFunction(()=>{
  const g=(window as any).__game,task=g.bikeApproach();
  return task?.time>.1?g.gameTimeMs()-1000*task.time:0;
 },undefined,{timeout:3000});
 await page.waitForFunction(ms=>(window as any).__game.gameTimeMs()>ms+750,start);
 await expect(page.locator('.touch-stick')).toBeVisible();
 const walk=await page.evaluate(()=>(window as any).__game.bikeApproach());
 await page.screenshot({path:info.outputPath(strong?'full-stick.png':'light-stick.png')});
 await client.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});
 if(strong){
  expect(walk).toBeNull();
  expect(await page.evaluate(()=>{
   const g=(window as any).__game;
   return !!(g.fleet().occupiedBike||g.bikeMount().active);
  })).toBe(false);
  await enter.tap({timeout:3000});
 }else expect(walk?.time).toBeGreaterThan(.5);
 await page.waitForFunction(()=>!!(window as any).__game.fleet().occupiedBike,undefined,{timeout:5000});
});

test('death during the jump onto the BMX aborts entry and restores on-foot collision',async({page},info)=>{
 const enter=await alley(page);
 await enter.tap();
 await page.waitForFunction(()=>(window as any).__game.bikeMount().phase==='mount',undefined,{timeout:5000});
 const start=await page.evaluate(()=>{
  const g=(window as any).__game;
  if(g.sim.playerCollider.isEnabled())throw Error('Expected the mount to own player collision');
  g.sim.killPlayer();
  return g.gameTimeMs();
 });
 await page.waitForFunction(ms=>(window as any).__game.gameTimeMs()>=ms+1100,start);
 const state=await page.evaluate(()=>{
  const g=(window as any).__game,m=g.missionForProfiling(),w=m.runtime.world;
  return {health:g.sim.player.health,mount:g.bikeMount().active,occupied:!!g.fleet().occupiedBike,
   collision:g.sim.playerCollider.isEnabled(),vehicle:w.pedVehicle(1)??-1,entering:w.pedIsGettingIntoCar(1)};
 });
 await page.screenshot({path:info.outputPath('interrupted.png')});
 expect(state).toEqual({health:0,mount:false,occupied:false,collision:true,vehicle:-1,entering:false});
});

for(const [width,height,edge,bottom] of [[667,375,0,0],[844,390,47,21]])
test(`a thumb near the bottom corner gets a visible neutral stick and rotation releases it at ${width}`,async({page},info)=>{
 await alley(page);
 const client=await page.context().newCDPSession(page);
 const stick=page.locator('.touch-stick');
 const pad=()=>page.evaluate(()=>{
  const p=(window as any).__game.missionForProfiling().runtime.game.pads.pads[0];
  return [p.leftStickX,p.leftStickY];
 });
 const clipping=()=>stick.evaluate((el,{edge,bottom})=>{
  const out=[];
  for(const part of [el,el.querySelector('.touch-stick-knob')!]){
   const r=part.getBoundingClientRect();
   if(r.x<edge||r.y<0||r.right>innerWidth-edge||r.bottom>innerHeight-bottom)out.push([part.className,r.x,r.y,r.right,r.bottom]);
  }
  return out;
 },{edge,bottom});
 // Allow portrait play first so rotation doesn't pause the game.
 await page.setViewportSize({width:375,height:667});
 await page.getByRole('button',{name:'Play anyway',exact:true}).tap({timeout:6000});
 await page.setViewportSize({width,height});
 await client.send('Emulation.setSafeAreaInsetsOverride',{insets:{top:0,left:edge,right:edge,bottom}});
 await page.evaluate(()=>new Promise<void>(resolve=>requestAnimationFrame(()=>requestAnimationFrame(()=>resolve()))));
 const thumb={id:5,x:edge+21,y:height-bottom-21};
 await client.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[thumb]});
 await expect(stick).toBeVisible();
 await page.screenshot({path:info.outputPath('corner.png')});
 expect.soft(await clipping()).toEqual([]);
 expect(await pad()).toEqual([0,0]);
 await client.send('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:[{...thumb,y:thumb.y-90}]});
 await expect.poll(async()=>(await pad())[1]).toBeLessThan(-100);
 expect.soft(await clipping()).toEqual([]);
 // A height-only change (mobile browser bars) must preserve a held direction.
 await page.setViewportSize({width,height:height+16});
 await expect(stick).toBeVisible();
 expect((await pad())[1]).toBeLessThan(-100);
 await page.setViewportSize({width:375,height:667});
 await expect(stick).toBeHidden({timeout:2500});
 await expect.poll(pad).toEqual([0,0]);
 await client.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});
});
