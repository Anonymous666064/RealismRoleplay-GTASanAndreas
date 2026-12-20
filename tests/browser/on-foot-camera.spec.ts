import {expect,test,type Page} from '@playwright/test';

async function loadStreet(page:Page){
  await page.addInitScript(()=>localStorage.setItem('web-gta.progress.v1',JSON.stringify({
    version:1,savedLocation:{x:2495,y:-1665,z:13.5,heading:0,timeMinutes:480},
  })));
  await page.goto('/');
  const play=page.getByRole('button',{name:'Explore San Andreas',exact:true});
  await expect(play).toBeEnabled({timeout:60000});
  // The menu disappears before the scripts have finished restoring the saved position and heading.
  await page.evaluate(()=>{
    const hud=document.querySelector('.game-ui')!;
    const observer=new MutationObserver(records=>{
      if(records.some(record=>(record.oldValue??'').split(' ').includes('screen-faded'))&&!hud.classList.contains('screen-faded')){
        hud.setAttribute('data-test-opening-ready','');
        observer.disconnect();
      }
    });
    observer.observe(hud,{attributes:true,attributeFilter:['class'],attributeOldValue:true});
  });
  await play.click();
  await expect(page.locator('.game-ui')).toHaveAttribute('data-test-opening-ready','',{timeout:30000});
  await expect(page.locator('.screen-fade')).toHaveCSS('opacity','0',{timeout:30000});
}

const state=(page:Page)=>page.evaluate(()=>{
  const g=(window as any).__game;
  return {time:g.gameTimeMs(),yaw:g.render().yaw,position:{...g.sim.player.position}};
});

test('keyboard movement stays aligned with the camera heading on foot',async({page})=>{
  test.setTimeout(90000);
  await loadStreet(page);
  const before=await state(page);
  await page.keyboard.down('KeyD');
  try{
    await expect.poll(async()=>(await state(page)).time-before.time,{timeout:15000,intervals:[100]}).toBeGreaterThan(1700);
  }finally{await page.keyboard.up('KeyD');}
  const after=await state(page);
  expect(Math.abs(after.yaw-before.yaw),'camera rotation while holding D').toBeLessThan(.05);
  expect(before.position.x-after.position.x).toBeGreaterThan(2);
  expect(Math.abs(after.position.z-before.position.z)).toBeLessThan(1.5);

  await page.mouse.move(720,470);
  await page.mouse.down();
  try{await page.mouse.move(870,470,{steps:6});}finally{await page.mouse.up();}
  await expect.poll(async()=>Math.abs((await state(page)).yaw-after.yaw)).toBeGreaterThan(.2);
});

test('analog movement still lets the on-foot camera trail the player',async({page})=>{
  test.setTimeout(90000);
  await page.addInitScript(()=>{
    const axes=[0,0,0,0];
    Object.assign(window,{testStick:axes});
    const pad={connected:true,mapping:'standard',axes,buttons:Array.from({length:17},()=>({pressed:false,value:0}))};
    Object.defineProperty(navigator,'getGamepads',{configurable:true,value:()=>[pad]});
  });
  await loadStreet(page);
  const before=await state(page);
  await page.evaluate(()=>{(window as any).testStick[0]=1;});
  try{
    await expect.poll(async()=>Math.abs((await state(page)).yaw-before.yaw),{timeout:15000}).toBeGreaterThan(.3);
  }finally{await page.evaluate(()=>{(window as any).testStick[0]=0;});}
});

test('a wall-compressed follow camera clears the player from the view until it can pull back',async({page},info)=>{
  test.setTimeout(90000);
  await loadStreet(page);
  await page.evaluate(()=>{
    const game=(window as any).__game,view=game.render();
    const probe={limit:Infinity,distance:0,drawn:false,opacity:1};
    Object.assign(window,{testCloseCamera:probe});
    game.sim.cameraDistance=(_origin:unknown,_direction:unknown,distance:number)=>Math.min(probe.limit,distance);
    const draw=view.renderer.render.bind(view.renderer);
    view.renderer.render=(scene:unknown,camera:unknown)=>{
      if(scene===view.scene&&camera===view.camera){
        probe.distance=view.followDistance;
        probe.drawn=view.nativeCharacter.root.visible;
        probe.opacity=view.nativeCharacter.alpha;
      }
      draw(scene,camera);
    };
  });
  const probe=()=>page.evaluate(()=>(window as any).testCloseCamera as {distance:number;drawn:boolean;opacity:number});
  await expect.poll(async()=>(await probe()).drawn).toBe(true);
  // At the Johnson house exit the wall allows about 0.93 m of camera travel.
  await page.evaluate(()=>{(window as any).testCloseCamera.limit=.93;});
  await expect.poll(async()=>(await probe()).distance).toBeCloseTo(.93);
  await expect.poll(async()=>(await probe()).opacity).toBeLessThan(.4);
  expect((await probe()).opacity).toBeGreaterThan(0);
  await page.evaluate(()=>{(window as any).testCloseCamera.limit=.45;});
  await expect.poll(async()=>(await probe()).distance).toBeCloseTo(.45);
  await expect.poll(async()=>(await probe()).drawn).toBe(false);
  expect(await page.evaluate(()=>(window as any).__game.render().nativeCharacter.root.visible)).toBe(true);
  await page.screenshot({path:info.outputPath('close-camera-clear.png')});

  await page.evaluate(()=>{(window as any).testCloseCamera.limit=Infinity;});
  await expect.poll(async()=>(await probe()).distance).toBeGreaterThan(1.5);
  expect((await probe()).drawn).toBe(true);
  expect((await probe()).opacity).toBe(1);
  await page.screenshot({path:info.outputPath('normal-camera-player.png')});
});
