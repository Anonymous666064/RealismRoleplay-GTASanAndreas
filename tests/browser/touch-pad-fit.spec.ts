import {expect,test} from '@playwright/test';
import {endStoryMission} from './freeRoam';

test.use({hasTouch:true,isMobile:true,viewport:{width:667,height:375}});

for(const scale of [1,1.3])test(`phone controls leave each other and the mission prompt clear at ${scale} scale`,async({page,browserName},info)=>{
  test.setTimeout(90000);
  await page.addInitScript(buttonScale=>localStorage.setItem('grove-touch-v1',JSON.stringify({buttonScale,steering:'arrows'})),scale);
  await page.goto('/?touch=1');
  await page.getByRole('button',{name:'Explore San Andreas',exact:true}).tap();
  await page.waitForFunction(()=>(window as any).__game?.state().player?.grounded);
  await endStoryMission(page);
  // WebKit exposes its viewport's own insets. Only Chromium can override
  // them or drive two independent contacts with the DevTools protocol.
  const cdp=browserName==='chromium'?await page.context().newCDPSession(page):undefined;
  const layout=async(width:number,height:number,edge=0,bottom=0)=>{
    await page.setViewportSize({width,height});
    await cdp?.send('Emulation.setSafeAreaInsetsOverride',{insets:{top:0,left:edge,right:edge,bottom}});
    if(height>width)await page.getByRole('button',{name:'Play anyway',exact:true}).tap({timeout:5000});
    await expect(page.locator('.touch-controls')).toBeVisible();
    await page.evaluate(()=>{
      const hud=(window as any).__game.hud();
      hud.message('Follow Sweet and stay close to the group.',60000);
      hud.help('Tap the pedal repeatedly to cycle faster.',60000);
    });
    await expect(page.locator('.prompt')).toContainText('Follow Sweet');
    await expect.poll(()=>page.evaluate(({edge,bottom})=>{
      const rects=[...document.querySelectorAll<HTMLElement>('.touch-controls button,.prompt,.status,.help-box,.native-navigation')]
        .filter(e=>e.offsetWidth&&getComputedStyle(e).visibility!=='hidden')
        .map(e=>({e,r:e.getBoundingClientRect(),name:e.getAttribute('aria-label')??e.className}));
      const errors:string[]=[];
      if(rects.length<7)errors.push('missing pad or HUD');
      for(const [i,{e,r,name}] of rects.entries()){
        if(Math.min(r.left-edge,r.top,innerWidth-r.right-edge,innerHeight-bottom-r.bottom)<-.1)errors.push(name+' outside safe area');
        if(e.tagName==='BUTTON'&&document.elementFromPoint(r.x+r.width/2,r.y+r.height/2)?.closest('button')!==e)errors.push(name+' obstructed');
        if(name==='prompt'&&innerWidth<innerHeight&&r.height>2.1*parseFloat(getComputedStyle(e).lineHeight))errors.push('wrapped prompt');
        for(const {r:b,name:other} of rects.slice(i+1))
          if(Math.min(b.right-r.left,r.right-b.left,b.bottom-r.top,r.bottom-b.top)>.1)errors.push(name+' overlaps '+other);
      }
      return errors;
    },{edge,bottom}),{message:`${width} × ${height} insets ${edge}/${bottom}`}).toEqual([]);
  };
  await expect(page.getByRole('button',{name:'Sprint',exact:true})).toBeVisible();
  await layout(667,375);
  if(cdp)await layout(844,282,47,21);
  else await layout(844,282);
  await page.evaluate(async()=>{
    const g=(window as any).__game,m=g.missionForProfiling();
    const id=m.vehicles.create(481,{x:2491,y:-1680,z:-100},0);
    await m.vehicles.whenSettled(id);
    m.runtime.world.warpPedIntoCar(1,id);
  });
  const control=(name:string)=>page.getByRole('button',{name,exact:true});
  await expect(control('Gas')).toBeVisible();
  await layout(844,390);
  if(cdp)await layout(844,390,47,21); // Inset change without a window resize.
  if(cdp)await layout(844,282,47,21);
  else await layout(844,282);
  await layout(320,568);
  await page.screenshot({path:info.outputPath('portrait.jpg')});
  await layout(667,375);
  await page.screenshot({path:info.outputPath('landscape.jpg')});
  const point=async(name:string,id:number,insideEdge=false)=>{
    const box=(await control(name).boundingBox())!;
    return {x:box.x+(insideEdge?6:box.width/2),y:box.y+box.height/2,id};
  };
  // Hold two fingers near the inner edges that used to overlap at 130%.
  const gas=await point('Gas',1,true),right=await point('Steer right',2,true);
  if(!cdp){
    // A real tap near each inner edge must reach the intended button.
    for(const [name,p] of [['Gas',gas],['Steer right',right]] as const){
      const button=control(name);
      await button.evaluate(el=>el.addEventListener('pointerdown',()=>el.setAttribute('data-hit','yes'),{once:true}));
      await page.touchscreen.tap(p.x,p.y);
      await expect(button).toHaveAttribute('data-hit','yes');
    }
    await expect(page.locator('.touch-button.on')).toHaveCount(0);
    return;
  }
  const brake=await point('Brake',1),left=await point('Steer left',2);
  try{
    await cdp.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[gas,right]});
    await expect(control('Gas')).toHaveClass(/\bon\b/);
    await expect(control('Steer right')).toHaveClass(/\bon\b/);
    await page.waitForFunction(()=>{const b=(window as any).__game.fleet().occupiedBike;return b?.gasPedal>0&&b.rawSteer>0;},null,{timeout:5000});
    await cdp.send('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:[brake,left]});
    await expect(control('Brake')).toHaveClass(/\bon\b/);
    await expect(control('Steer left')).toHaveClass(/\bon\b/);
    await page.waitForFunction(()=>{const b=(window as any).__game.fleet().occupiedBike;return b?.gasPedal<=0&&b.rawSteer<0;},null,{timeout:5000});
  }finally{
    await cdp.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});
  }
  await expect(page.locator('.touch-button.on')).toHaveCount(0);
});

test('tapping the left edge of Back never accepts the highlighted shop row',async({page})=>{
  await page.addInitScript(()=>localStorage.setItem('grove-touch-v1',JSON.stringify({buttonScale:1.3})));
  await page.goto('/?touch=1');
  await page.getByRole('button',{name:'Explore San Andreas',exact:true}).tap();
  await page.waitForFunction(()=>(window as any).__game?.state().player?.grounded);
  await endStoryMission(page);
  const id=await page.evaluate(()=>{
    const menus=(window as any).__game.missionForProfiling().runtime.game.menus;
    const id=menus.create(0,'SHOP',29,145,180,1,true,true,0);
    for(const [i,row] of ['ROW_A','ROW_B','ROW_C'].entries())menus.insertOneMenuItemWithNumber(id,0,i,row,-1,-1);
    menus.activateItems(id,[true,true,true]);return id;
  });
  const select=page.locator('.touch-button.store-accept'),back=page.locator('.touch-button.store-cancel');
  await expect(select).toBeVisible();
  await expect(back).toBeVisible();
  await page.locator('.touch-context button[data-code=MenuDown]').tap();
  const menu=()=>page.evaluate(id=>{
    const m=(window as any).__game.missionForProfiling().runtime.game.menus;
    return {selected:m.checkForSelected(id),accepted:m.checkForAccept(id)};
  },id);
  await expect.poll(async()=>(await menu()).selected).toBe(1);
  const a=(await select.boundingBox())!,b=(await back.boundingBox())!;
  const x=b.x+6,y=b.y+b.height/2;
  const original=(await menu()).accepted;
  await page.evaluate(()=>{
    const w=window as any,m=w.__game.missionForProfiling().runtime.game.menus;
    w.shopActions=[];
    m.onSound=(action:string)=>w.shopActions.push(action);
  });
  const target=await page.evaluate(({x,y})=>document.elementFromPoint(x,y)?.closest('button')?.getAttribute('aria-label'),{x,y});
  console.log('shop',JSON.stringify({a,b,target}));
  expect.soft(target).toBe('Back');
  expect.soft(a.x+a.width).toBeLessThan(b.x);
  expect.soft(a.y+a.height).toBeLessThan(375);
  await page.touchscreen.tap(x,y);
  const actions=()=>page.evaluate(()=>(window as any).shopActions);
  await expect.poll(async()=>(await actions()).length).toBeGreaterThan(0);
  expect.soft(await actions()).toEqual(['back']);
  expect.soft((await menu()).accepted).toBe(original);
  await page.touchscreen.tap(a.x+a.width-6,a.y+a.height/2);
  await expect.poll(async()=>(await menu()).accepted).toBe(1);
});
