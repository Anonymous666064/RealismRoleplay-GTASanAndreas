import {expect, test, type Page} from '@playwright/test';

test.setTimeout(150000);

async function start(page:Page) {
  await page.goto('/');
  await page.getByRole('button',{name:'Explore San Andreas',exact:true}).click({timeout:90000});
}

async function tutorial(page:Page) {
  await page.waitForFunction(()=>{
    const g=(window as any).__game, m=g.missionForProfiling();
    return m.playerControl && m.runtime.game.displayAreaName && g.sim.money===350 && g.sim.player.grounded;
  }, undefined, {timeout:60000});
}

test('the first BMX tutorial keeps territory events and radar shading off until the campaign enables them',async({page})=>{
  await page.setViewportSize({width:844,height:390});
  await start(page);
  await page.waitForFunction(()=>(window as any).__game?.missionForProfiling()?.runtime.game.cutscene.running);
  await page.keyboard.press('Space',{delay:150});
  await tutorial(page);
  const state=()=>page.evaluate(()=>{
    const g=(window as any).__game,w=g.gangWars();
    return {active:w.active,overlays:w.zoneOverlays(g.gameTimeMs()).length,remaining:w.timeTillNextAttack};
  });
  const before=await state();console.log('tutorial territory',before);
  expect(before).toMatchObject({active:false,overlays:0});
  const time=await page.evaluate(()=>(window as any).__game.gameTimeMs());
  await page.waitForFunction(t=>(window as any).__game.gameTimeMs()>t+1000,time);
  expect(await state()).toEqual(before);
  await page.evaluate(()=>(window as any).__game.missionForProfiling().runtime.world.setGangWarsActive(true));
  expect((await state()).overlays).toBeGreaterThan(0);
});

test('a held camera drag cannot skip the next cutscene, a new click still can', async ({page})=>{
  await start(page);
  await page.waitForFunction(()=>(window as any).__game?.missionForProfiling()?.runtime.game.cutscene.running===false);
  await page.mouse.move(420,300);
  await page.mouse.down();
  await page.mouse.move(450,320);
  await page.waitForFunction(()=>{
    const scene=(window as any).__game.missionForProfiling().runtime.game.cutscene;
    return scene.running && scene.name==='PROLOG1' && scene.time>=2000;
  });
  await page.mouse.up();
  await page.mouse.click(450,320,{delay:160});
  await tutorial(page);
  expect(await page.evaluate(()=>(window as any).__game.missionForProfiling().runtime.globals.getInt32(5353*4,true))).toBe(1);
});

test('a complete Space tap between frames skips exactly the visible scene',async({page})=>{
  await start(page);
  await page.waitForFunction(()=>{
    const scene=(window as any).__game?.missionForProfiling()?.runtime.game.cutscene;
    return scene?.running && scene.name==='PROLOG1' && scene.time>=1000;
  });
  await page.evaluate(()=>{
    for(const type of ['keydown','keyup']){
      document.body.dispatchEvent(new KeyboardEvent(type,{code:'Space',bubbles:true,cancelable:true}));
    }
  });
  await expect.poll(()=>page.evaluate(()=>(window as any).__game.missionForProfiling().runtime.globals.getInt32(5353*4,true)),{timeout:10000}).toBe(1);
  await tutorial(page);
});

async function openingController(page:Page){
  await page.addInitScript(()=>{
    const pad={connected:true,mapping:'standard',axes:[0,0,0,0],
      buttons:Array.from({length:17},()=>({pressed:false,value:0}))};
    Object.defineProperty(navigator,'getGamepads',{configurable:true,value:()=>pad.connected?[pad]:[]});
    (window as any).openingPad=pad;
  });
}

test('a controller reconnecting with Cross held cannot skip the opening',async({page})=>{
  await openingController(page);
  await start(page);
  await page.waitForFunction(()=>{
    const scene=(window as any).__game?.missionForProfiling()?.runtime.game.cutscene;
    return scene?.running&&scene.name==='PROLOG1'&&scene.time>=1000;
  });
  const setCross=(connected:boolean,held:boolean)=>page.evaluate(async ({connected,held})=>{
    const pad=(window as any).openingPad;
    pad.connected=connected;pad.buttons[0]={pressed:held,value:held?1:0};
    await new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)));
  },{connected,held});
  await setCross(false,true);
  await setCross(true,true);
  const state=()=>page.evaluate(()=>{
    const r=(window as any).__game.missionForProfiling().runtime;
    return {skipped:r.globals.getInt32(5353*4,true),running:r.game.cutscene.running,time:r.game.cutscene.time};
  });
  await expect.poll(async()=>{
    const s=await state();
    return s.running&&s.time<2000?'waiting':s;
  },{timeout:6000}).toMatchObject({running:true,skipped:0});
  await setCross(true,false);
  await setCross(true,true);
  await setCross(true,false);
  await tutorial(page);
  expect((await state()).skipped).toBe(1);
});

test.describe('first touch ride',()=>{
  test.use({isMobile:true,hasTouch:true,viewport:{width:844,height:390}});
  test('the first movement lesson shows where to drag and hands off to the floating stick',async({page})=>{
    await start(page);
    await page.getByRole('button',{name:'Skip',exact:true}).tap({timeout:60000});
    await tutorial(page);
    const hint=page.locator('.touch-stick-guide'),zone=page.locator('.touch-stick-zone');
    await expect(page.locator('.help-box')).toContainText('STICK',{timeout:9000});
    await expect(hint).toBeVisible({timeout:2000});
    const box=(await hint.boundingBox())!,region=(await zone.boundingBox())!;
    const x=box.x+box.width/2,y=box.y+box.height/2,travel=Number(await zone.getAttribute('data-travel'));
    expect(box.x).toBeGreaterThanOrEqual(region.x);
    expect(box.x+box.width).toBeLessThanOrEqual(region.x+region.width);
    expect(y-travel).toBeGreaterThan(0);
    expect(box.y+box.height).toBeLessThanOrEqual(region.y+region.height);
    const startPoint=await page.evaluate(()=>(window as any).__game.sim.player.position);
    const client=await page.context().newCDPSession(page);
    await client.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{id:5,x,y}]});
    await expect(hint).toBeHidden();
    await expect(page.locator('.touch-stick')).toBeVisible();
    await client.send('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:[{id:5,x,y:y-travel}]});
    await page.waitForFunction(origin=>{
      const p=(window as any).__game.sim.player.position;
      return Math.hypot(p.x-origin.x,p.z-origin.z)>1;
    },startPoint,{timeout:4000});
    await client.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});
    await expect(page.locator('.touch-stick')).toBeHidden();
    await expect(page.locator('.help-box:not([hidden]) .help-key[data-control=stick]')).toHaveCount(0,{timeout:12500});
    await expect(hint).toBeHidden();
  });

  test('a tap outside Skip leaves the opening scene running',async({page})=>{
    await start(page);
    const skip=page.getByRole('button',{name:'Skip',exact:true});
    await expect(skip).toBeVisible({timeout:60000});
    await page.waitForFunction(()=>{
      const scene=(window as any).__game.missionForProfiling().runtime.game.cutscene;
      return scene.running&&scene.name==='PROLOG1'&&scene.time>=1000;
    });
    const state=()=>page.evaluate(()=>{
      const r=(window as any).__game.missionForProfiling().runtime,scene=r.game.cutscene;
      return {name:scene.name,running:scene.running,time:scene.time,skipped:r.globals.getInt32(5353*4,true)};
    });
    const before=await state();
    await page.touchscreen.tap(422,195);
    await expect.poll(async()=>{
      const current=await state();
      return current.running&&current.time<before.time+1000?'waiting':current;
    },{timeout:8000}).toMatchObject({name:'PROLOG1',running:true,skipped:before.skipped});
    await skip.tap();
    await tutorial(page);
    expect((await state()).skipped).toBe(1);
  });
  for(const mode of ['Arrows','Stick'])test('BMX weight shift works independently of the pedals with '+mode,async({page})=>{
    await start(page);
    const button=(name:string)=>page.getByRole('button',{name,exact:true});
    await button('Skip').tap({timeout:60000});
    await tutorial(page);
    await button('Enter').tap();
    await button(mode).tap();
    const zone=page.locator('.touch-stick-zone');
    await expect(zone).toBeVisible();
    await page.waitForFunction(()=>!!(window as any).__game.fleet().occupiedBike?.bicycleRider);
    const client=await page.context().newCDPSession(page);
    const rect=(await zone.boundingBox())!,travel=Number(await zone.getAttribute('data-travel'));
    const drag=(type:'touchStart'|'touchMove'|'touchCancel',direction:number)=>client.send('Input.dispatchTouchEvent',{
      type,touchPoints:type==='touchCancel'?[]:[{id:55,x:rect.x+rect.width*.7,y:rect.y+rect.height*.32-travel*direction}],
    });
    const state=()=>page.evaluate(()=>{
      const b=(window as any).__game.fleet().occupiedBike;
      return {shift:-b.body.localCom().z-b.assets.handling.values.centerOfMassY,forward:b.bicycleRider.state.forward,gas:b.gasPedal,steer:b.steer};
    });
    await drag('touchStart',0);
    await drag('touchMove',1);
    await expect.poll(async()=>(await state()).forward).toBeGreaterThan(.65);
    await expect.poll(async()=>(await state()).shift).toBeGreaterThan(.25);
    expect(await state()).toMatchObject({gas:0,steer:0});
    await drag('touchMove',-1);
    await expect.poll(async()=>(await state()).forward).toBeLessThan(-.65);
    await expect.poll(async()=>(await state()).shift).toBeLessThan(-.25);
    expect(await state()).toMatchObject({gas:0,steer:0});
    await drag('touchCancel',0);
    await expect.poll(async()=>Math.abs((await state()).forward)).toBeLessThan(.05);
    await expect.poll(async()=>(await state()).shift).toBeCloseTo(0,4);
  });

  test('a short riding instruction clears both tyres and the thumb controls',async({page},info)=>{
    await start(page);
    const button=(name:string)=>page.getByRole('button',{name,exact:true});
    await button('Skip').tap({timeout:60000});
    await tutorial(page);
    await button('Enter').tap();
    await button('Arrows').tap();
    for(const [width,height] of [[844,390],[568,320]]){
      await page.setViewportSize({width,height});
      await expect(button('Steer left')).toBeVisible();
      await page.waitForFunction(()=>!!(window as any).__game.render().bikeView);
      const startTime=await page.evaluate(()=>(window as any).__game.gameTimeMs());
      await page.waitForFunction(t=>(window as any).__game.gameTimeMs()>t+1200,startTime);
      const sample=await page.evaluate(()=>{
        const g=(window as any).__game,camera=g.render().camera,bike=g.fleet().occupiedBike;
        const p=bike.body.translation(),q=bike.body.rotation();
        const bottoms=bike.wheelSupports.map(({center,radius}:any)=>{
          const point=camera.position.clone().set(center.x,center.z,-center.y).applyQuaternion(q).add(p);
          point.y-=radius;
          return (1-point.project(camera).y)*innerHeight/2;
        });
        g.hud().message('Follow the rider.',5000);
        const prompt=document.querySelector('.prompt')!.getBoundingClientRect();
        const overlaps=[...document.querySelectorAll('.touch-controls button:not([hidden])')].filter(el=>{
          const b=el.getBoundingClientRect();
          return b.width>0&&b.left<prompt.right&&b.right>prompt.left&&b.top<prompt.bottom&&b.bottom>prompt.top;
        });
        return {wheel:Math.max(...bottoms),top:prompt.top,bottom:prompt.bottom,overlaps:overlaps.length};
      });
      const shot=info.outputPath('mounted-'+width+'.png');
      await page.screenshot({path:shot});
      await info.attach('mounted-'+width,{path:shot,contentType:'image/png'});
      expect.soft(sample.top,JSON.stringify(sample)).toBeGreaterThan(sample.wheel+2);
      expect(sample.bottom).toBeLessThan(height);
      expect(sample.overlaps).toBe(0);
    }
  });
  test('a bike that rolls away during loading gets a second approach before mounting',async({page})=>{
    await start(page);
    await page.getByRole('button',{name:'Skip',exact:true}).tap({timeout:60000});
    await tutorial(page);
    await page.evaluate(()=>{
      const g=(window as any).__game,m=g.missionForProfiling(),mount=g.bikeMount();
      const bike=m.vehicles.entity(m.runtime.globals.getInt32(60*4,true));
      const ready=mount.ready.bind(mount),enter=mount.mount.bind(mount);
      const trial={moved:false,start:0,atMount:Infinity};
      (window as any).rollingBike=trial;
      mount.ready=(target:unknown,request=true)=>{
        if(target!==bike)return ready(target,request);
        if(!trial.moved){
          ready(target,true);
          if(!request){
            const p=bike.body.translation(),player=g.sim.player.position;
            // The animation still hasn't loaded. Simulate the bike
            // rolling along the alley before the next approach tick.
            const x=player.x+(p.x>=player.x?3.45:-3.45);
            bike.place({x,y:g.groundAt(x,p.z,25.75)+.52,z:p.z},bike.body.rotation());
            trial.moved=true;
            trial.start=bike.distance();
          }
          return false;
        }
        return ready(target,request);
      };
      mount.mount=(target:unknown)=>{
        if(target===bike)trial.atMount=bike.distance();
        return enter(target);
      };
    });
    await page.getByRole('button',{name:'Enter',exact:true}).tap();
    await page.waitForFunction(()=>!!(window as any).__game.fleet().occupiedBike,undefined,{timeout:15000});
    const row=await page.evaluate(()=>(window as any).rollingBike);
    console.log('Rolling bicycle',JSON.stringify(row));
    expect(row.start).toBeGreaterThan(3);
    expect(row.start).toBeLessThan(4);
    expect(row.atMount).toBeLessThan(2.1);
  });

  test('a slow clip load still plays the mount before seating the rider',async({page})=>{
    await start(page);
    await page.getByRole('button',{name:'Skip',exact:true}).tap({timeout:60000});
    await tutorial(page);
    await page.evaluate(()=>{
      const g=(window as any).__game,m=g.missionForProfiling(),clips=g.bikeMount().clips;
      const group=m.vehicles.entity(m.runtime.globals.getInt32(60*4,true)).assets.animGroup;
      const loaded=clips.loaded.bind(clips);
      let until:number|undefined;
      clips.loaded=(candidate:unknown)=>{
        if(candidate!==group)return loaded(candidate);
        const now=Number(g.gameTimeMs());
        until??=now+400;
        return now>=until&&loaded(candidate);
      };
    });
    await page.getByRole('button',{name:'Enter',exact:true}).tap();
    await page.waitForFunction(()=>{
      const g=(window as any).__game;
      return g.bikeMount().phase==='mount'||!!g.fleet().occupiedBike;
    },undefined,{timeout:15000});
    const use=()=>page.evaluate(()=>{
      const g=(window as any).__game,r=g.missionForProfiling().runtime,w=r.world;
      return {bike:r.globals.getInt32(60*4,true),phase:g.bikeMount().phase,entering:w.pedIsGettingIntoCar(1),
       target:w.pedCarInUse(1),seated:w.pedVehicle(1)??-1};
    });
    const mounting=await use();
    expect(mounting).toMatchObject({phase:'mount',entering:true,target:mounting.bike,seated:-1});
    await page.waitForFunction(()=>!!(window as any).__game.fleet().occupiedBike,undefined,{timeout:15000});
    expect(await use()).toMatchObject({entering:false,target:mounting.bike,seated:mounting.bike});
  });

  test('pausing on the first BMX keeps the newer menu choice when the Tilt answer arrives',async({page})=>{
    await page.setViewportSize({width:667,height:375});
    await page.addInitScript(()=>{
      Object.defineProperty(window,'DeviceOrientationEvent',{configurable:true,value:{
        requestPermission:()=>new Promise(resolve=>{(window as any).finishTilt=resolve;}),
      }});
    });
    const button=(name:string)=>page.getByRole('button',{name,exact:true});
    await page.goto('/?campaign');
    for(const name of ['Start Game','New Game','Start new game','Skip'])await button(name).tap({timeout:60000});
    await tutorial(page);
    await button('Enter').tap();
    const choice=page.getByRole('dialog',{name:'Choose steering'});
    await expect(choice).toBeVisible({timeout:20000});
    await button('Tilt').tap();
    await button('Pause').tap();
    await button('Controls').tap();
    await page.getByLabel('Steering',{exact:true}).selectOption('arrows');
    await button('Resume game').tap();
    await expect(button('Steer left')).toBeVisible();
    await expect(choice).toBeHidden({timeout:2500});
    await page.evaluate(()=>(window as any).finishTilt('granted'));
    await expect(page.locator('.touch-controls')).toHaveAttribute('data-steering','arrows');
    await expect(button('Steer right')).toBeVisible();
    expect(await page.evaluate(()=>({
      steering:JSON.parse(localStorage.getItem('grove-touch-v1')!).steering,
      riding:!!(window as any).__game.fleet().occupiedBike,
    }))).toEqual({steering:'arrows',riding:true});
  });

  test('the first steering choice keeps the rider visible on phones',async({page},testInfo)=>{
    const button=(name:string)=>page.getByRole('button',{name,exact:true});
    await start(page);
    await button('Skip').tap({timeout:60000});
    await tutorial(page);
    await button('Enter').tap();
    const dialog=page.getByRole('dialog',{name:'Choose steering'});
    await expect(dialog).toBeVisible({timeout:20000});
    for(const [width,height] of [[844,390],[568,320],[320,568],[390,844]]){
      await page.setViewportSize({width,height});
      if(width===320)await button('Play anyway').tap({timeout:6000});
      await page.evaluate(()=>new Promise<void>(resolve=>requestAnimationFrame(()=>requestAnimationFrame(()=>resolve()))));
      await page.screenshot({path:testInfo.outputPath('steering-'+width+'.png')});
      const issues=await dialog.evaluate(el=>{
        const box=el.getBoundingClientRect(),issues:string[]=[];
        if(box.left<0||box.top<0||box.right>innerWidth||box.bottom>innerHeight)issues.push('clipped');
        if(box.right>innerWidth*.43&&box.left<innerWidth*.57&&box.bottom>innerHeight*(innerWidth>innerHeight?.45:.52)&&box.top<innerHeight*.8)issues.push('covers rider');
        for(const b of el.querySelectorAll('button')){
          const r=b.getBoundingClientRect();
          if(r.width<40||r.height<40||!b.contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2)))issues.push(b.textContent!);
        }
        return issues;
      });
      expect.soft(issues,String(width)).toEqual([]);
    }
    await dialog.locator('[data-steering=stick]').tap();
    await expect(dialog).toBeHidden();
  });

  for(const manual of [false,true])test(manual?'a camera drag during mounting survives the bicycle handoff':
    'a side view turns toward the road before the bicycle handoff',async({page})=>{
    await start(page);
    await page.getByRole('button',{name:'Skip',exact:true}).tap({timeout:60000});
    await tutorial(page);
    // Reproduce the side view at the start of INTRO1 on the tutorial BMX.
    await page.evaluate(manual=>{
      const g=(window as any).__game,render=g.render();
      (window as any).mountView=new Promise(resolve=>{
        const deadline=g.gameTimeMs()+12000;
        let start:number|undefined,look:number|undefined,first:number|undefined,initial=0;
        const sample=()=>{
          const mount=g.bikeMount(),bike=g.fleet()?.occupiedBike;
          if((bike&&start===undefined)||g.gameTimeMs()>deadline){
            resolve({error:'Missed mount',phase:mount.phase,seated:!!bike,approach:g.bikeApproach(),reason:mount.message});return;
          }
          if(mount.phase==='mount'&&start===undefined){
            start=g.gameTimeMs();
            initial=render.yaw=mount.bike.heading()-Math.PI+1.8;
            if(manual){
              const canvas=document.querySelector('canvas.world')!;
              canvas.dispatchEvent(new MouseEvent('mousedown',{button:0,bubbles:true}));
              canvas.dispatchEvent(new MouseEvent('mousemove',{movementX:60,bubbles:true}));
              canvas.dispatchEvent(new MouseEvent('mouseup',{button:0,bubbles:true}));
            }
          }else if(start!==undefined){
            if(g.gameTimeMs()-start>=150)look??=render.yaw;
            if(bike&&render.bikeView){
              const delta=Math.acos(Math.cos(render.yaw-bike.heading()+Math.PI));
              const now:number=g.gameTimeMs();
              first??=now;
              if(!manual||now-first>300){
                resolve({delta,look,initial,actual:render.yaw,mountMs:first-start});return;
              }
            }
          }
          requestAnimationFrame(sample);
        };
        requestAnimationFrame(sample);
      });
    },manual);
    await page.getByRole('button',{name:'Enter',exact:true}).tap();
    const view=await page.evaluate(()=>(window as any).mountView);
    expect(view.error,JSON.stringify(view)).toBeUndefined();
    if(manual){
      expect(view.look,JSON.stringify(view)).toBeCloseTo(view.initial-.18,3);
      expect(view.actual,JSON.stringify(view)).toBeCloseTo(view.look,3);
    }
    else expect(view.delta,JSON.stringify(view)).toBeLessThan(.45);
  });

  test('Skip, bike controls and both wheels fit the opening view', async ({page})=>{
    const button=(name:string)=>page.getByRole('button',{name,exact:true});
    async function checkLayout(width:number,height:number,names:string[]) {
      await page.setViewportSize({width,height});
      if(width===320) {
        await button('Play anyway').tap({timeout:6000});
        await expect(button('Resume game')).toBeHidden();
      }
      await expect.poll(()=>page.evaluate(names=>{
        const boxes:DOMRect[]=[];
        for(const name of names) {
          const el=document.querySelector<HTMLElement>('.touch-controls button[aria-label="'+name+'"]');
          if(!el) return 'missing '+name;
          const b=el.getBoundingClientRect(), x=b.x+b.width/2, y=b.y+b.height/2;
          if(b.width<39 || b.height<39 || b.x<0 || b.y<0 || b.right>innerWidth || b.bottom>innerHeight) return 'clipped '+name;
          if(!el.contains(document.elementFromPoint(x,y))) return 'covered '+name;
          if(boxes.some(a=>Math.hypot(a.x+a.width/2-x,a.y+a.height/2-y)<(a.width+b.width)/2-.5))return 'overlap '+name;
          boxes.push(b);
        }
        const help=document.querySelector<HTMLElement>('.help-box');
        return help && !help.hidden && help.scrollWidth>help.clientWidth+1 ? 'overflow' : 'ok';
      },names),{timeout:6000}).toBe('ok');
    }
    await start(page);
    await page.waitForFunction(()=>(window as any).__game?.missionForProfiling()?.runtime.game.cutscene.running);
    await checkLayout(568,320,['Skip']);
    await button('Skip').tap();
    await tutorial(page);
    await page.setViewportSize({width:844,height:390});
    // The previous check waited for the help box. The wheel could be off
    // screen throughout the switch from the walking camera and still pass.
    await page.evaluate(()=>{
      const g=(window as any).__game, render=g.render(), camera=render.camera;
      (window as any).mountFrames=new Promise<number[]>((resolve)=>{
        const bottoms:number[]=[];
        function sample(){
          const bike=g.fleet()?.occupiedBike;
          if(bike&&render.bikeView){
            const p=bike.body.translation(),q=bike.body.rotation();
            for(const {center,radius} of bike.wheelSupports){
              const point=camera.position.clone().set(center.x,center.z,-center.y).applyQuaternion(q).add(p);
              point.y-=radius;
              bottoms.push(point.project(camera).y);
            }
          }
          if(bottoms.length>=40)resolve(bottoms);
          else requestAnimationFrame(sample);
        }
        requestAnimationFrame(sample);
      });
    });
    await button('Enter').tap();
    await page.waitForFunction(()=>!!(window as any).__game.fleet()?.occupiedBike);
    await expect(page.locator('.help-box')).not.toContainText(/get on the bike/i);
    await page.locator('.touch-steering-choice [data-steering=stick]').tap();
    const mount:number[]=await page.evaluate(()=>(window as any).mountFrames);
    expect(Math.min(...mount)).toBeGreaterThan(-.95);
    const controls=['Horn','Exit','Look back','Gas','Brake','Bunny hop','H-brake'];
    await checkLayout(568,320,controls);
    await checkLayout(844,390,controls);
    await page.waitForFunction(()=>(window as any).__game.missionForProfiling().runtime.game.help.message!=='');
    await expect.poll(()=>page.evaluate(()=>{
      const g=(window as any).__game, camera=g.render().camera;
      const point=camera.position.clone().copy(g.fleet().occupiedBike.body.translation());
      point.y-=.52;
      return Math.abs(point.project(camera).y);
    })).toBeLessThan(.95);
    await checkLayout(320,568,controls);
    await checkLayout(390,844,controls);
  });
});

test('the tutorial bicycle cannot be boarded through the yard wall',async({page})=>{
  await start(page);
  await page.waitForFunction(()=>(window as any).__game?.missionForProfiling()?.runtime.game.cutscene.running);
  await page.keyboard.press('Space',{delay:150});
  await tutorial(page);
  const place=async(dx:number,dz:number)=>{
    await page.evaluate(({dx,dz})=>{
      const g=(window as any).__game,m=g.missionForProfiling(),r=m.runtime;
      const bike=m.vehicles.entity(r.globals.getInt32(60*4,true)),p=bike.body.translation();
      const x=p.x+dx,z=p.z+dz,y=g.groundAt(x,z,25.75);
      if(y==null)throw Error('Missing alley ground');
      g.placePlayer(x,y+.03,z);
    },{dx,dz});
    await page.waitForFunction(()=>(window as any).__game.sim.player.grounded);
  };
  // Both points are within mounting distance. Only the first has the yard wall between them.
  await place(0,3.5);
  await page.keyboard.press('KeyF',{delay:150});
  const until=await page.evaluate(()=>(window as any).__game.gameTimeMs()+2200);
  await page.waitForFunction(ms=>(window as any).__game.gameTimeMs()>=ms,until);
  expect(await page.evaluate(()=>{
    const g=(window as any).__game;
    return !!(g.fleet().occupiedBike||g.bikeMount().active||g.bikeApproach());
  })).toBe(false);
  await place(3.85,0);
  await page.evaluate(()=>{
    const g=(window as any).__game,m=g.missionForProfiling();
    const bike=m.vehicles.entity(m.runtime.globals.getInt32(60*4,true));
    const samples:number[]=[];
    (window as any).walkToBike=samples;
    function sample(){
      if(g.bikeMount().active||bike.occupied)return;
      samples.push(bike.distance());
      requestAnimationFrame(sample);
    }
    sample();
  });
  await page.keyboard.press('KeyF',{delay:150});
  await page.waitForFunction(()=>!!(window as any).__game.fleet().occupiedBike,undefined,{timeout:12000});
  const walk:number[]=await page.evaluate(()=>(window as any).walkToBike);
  console.log('boarding distances',walk[0],Math.min(...walk));
  expect(walk[0]).toBeGreaterThan(3.5);
  expect(Math.min(...walk)).toBeLessThan(2);
});

test('the prologue clears temporary cash from the world and the script pool',async({page})=>{
  await start(page);
  await page.waitForFunction(()=>(window as any).__game?.missionForProfiling()?.runtime.game.cutscene.running);
  await page.evaluate(()=>{
    const g=(window as any).__game,r=g.missionForProfiling().runtime;
    const clear=r.world.clearExcitingStuffFromArea;
    r.world.clearExcitingStuffFromArea=function(point:any,radius:number,flag:boolean){
      if(r.currentThread?.name!=='INTRO'||radius!==500)return clear.call(this,point,radius,flag);
      const pool=r.game.pickups,handle=pool.createMoneyPickup(point,37);
      const drops=g.moneyDrops(),at={x:point.x,y:point.z,z:-point.y};
      drops.wads.push({position:at,age:0,value:19});
      clear.call(this,point,radius,flag);
      (window as any).__clearResult={exists:pool.exists(handle),reported:pool.hasBeenCollected(handle),drop:drops.anyInSphere(at,.1)};
    };
  });
  await page.keyboard.press('Space',{delay:150});
  await tutorial(page);
  expect(await page.evaluate(()=>(window as any).__clearResult)).toEqual({exists:false,reported:false,drop:false});
});

test('only a click after Enter interrupts the walk to the tutorial bicycle',async({page})=>{
  await start(page);
  await page.waitForFunction(()=>(window as any).__game?.missionForProfiling()?.runtime.game.cutscene.running);
  await page.keyboard.press('Space',{delay:150});
  await tutorial(page);
  await page.evaluate(()=>{
    const g=(window as any).__game,m=g.missionForProfiling();
    const bike=m.vehicles.entity(m.runtime.globals.getInt32(60*4,true)),p=bike.body.translation();
    g.placePlayer(p.x+3.85,g.groundAt(p.x+3.85,p.z,25.75)+.03,p.z);
  });
  await page.waitForFunction(()=>(window as any).__game.sim.player.grounded);
  // Dispatch both actions in one browser task, before the next game frame.
  await page.evaluate(()=>{
    const canvas=document.querySelector('canvas.world')!;
    for(const type of ['mousedown','mouseup'])canvas.dispatchEvent(new MouseEvent(type,{button:0,bubbles:true}));
    for(const type of ['keydown','keyup'])document.body.dispatchEvent(new KeyboardEvent(type,{code:'KeyF',bubbles:true,cancelable:true}));
  });
  await page.waitForFunction(()=>(window as any).__game.bikeApproach()?.time>.05,undefined,{timeout:5000});
  await page.mouse.click(400,300);
  await page.waitForFunction(()=>!(window as any).__game.bikeApproach(),undefined,{timeout:5000});
  expect(await page.evaluate(()=>{
    const g=(window as any).__game;
    return !!(g.fleet().occupiedBike||g.bikeMount().active);
  })).toBe(false);
});

test('clearing a skipped prologue retires its active subtitle before the alley fade',async({page})=>{
 await start(page);
 const line=await page.waitForFunction(()=>{
  const game=(window as any).__game?.missionForProfiling()?.runtime.game;
  const brief=game?.messages.briefs[0],text=document.querySelector('.prompt')?.textContent;
  return game?.cutscene.running&&brief&&text&&{key:brief.key,text};
 },undefined,{timeout:60000});
 const before=await line.jsonValue();
 await page.keyboard.press('Space');
 await page.waitForFunction(()=>{
  const cs=(window as any).__game.missionForProfiling().runtime.game.cutscene;
  return cs.wasSkipped&&cs.status===0;
 });
 const after=await page.evaluate(()=>{
  const game=(window as any).__game.missionForProfiling().runtime.game;
  return {key:game.messages.briefs[0]?.key,text:document.querySelector('.prompt')?.textContent};
 });
 console.log('Skipped subtitle',before,after);
 expect(after.key).toBeUndefined();
 expect(after.text).toBe('');
 await tutorial(page);
});

for(const device of ['keyboard','gamepad'] as const){
  test(`holding Enter Vehicle across pause keeps the first BMX mounted on ${device}`,async({page},info)=>{
    if(device==='gamepad')await openingController(page);
    const enter=async(down:boolean)=>{
      if(device==='keyboard')return down?page.keyboard.down('KeyF'):page.keyboard.up('KeyF');
      await page.evaluate(held=>{
        (window as any).openingPad.buttons[3]={pressed:held,value:held?1:0};
      },down);
    };
    const advance=async(ms:number)=>{
      const end=await page.evaluate(delta=>(window as any).__game.gameTimeMs()+delta,ms);
      await page.waitForFunction(t=>(window as any).__game.gameTimeMs()>=t,end);
    };
    await page.goto('/?campaign');
    for(const name of ['Start Game','New Game','Start new game']){
      await page.getByRole('button',{name,exact:true}).click({timeout:60000});
    }
    await page.waitForFunction(()=>(window as any).__game?.missionForProfiling()?.runtime.game.cutscene.running);
    await page.keyboard.press('Space');
    await tutorial(page);
    await enter(true);
    await page.waitForFunction(()=>!!(window as any).__game.fleet().occupiedBike,undefined,{timeout:12000});
    await advance(500);
    await page.keyboard.press('Escape');
    const resume=page.getByRole('button',{name:'Resume game'});
    await expect(resume).toBeVisible();
    const paused=await page.evaluate(()=>(window as any).__game.gameTimeMs());
    await page.screenshot({path:info.outputPath('pause.png')});
    expect(await page.evaluate(()=>(window as any).__game.gameTimeMs())).toBe(paused);
    await resume.click();
    if(device==='keyboard')await enter(true); // Browser auto-repeat while F stays down.
    await advance(200);
    await enter(false);
    await advance(1800);
    await page.screenshot({path:info.outputPath('resume.png')});
    expect(await page.evaluate(()=>!!(window as any).__game.fleet().occupiedBike)).toBe(true);
    await enter(true);
    await page.waitForFunction(()=>!(window as any).__game.fleet().occupiedBike,undefined,{timeout:5000});
    await enter(false);
  });
}

test('New Game plays the first scene after a transient prologue download failure',async({page})=>{
  let requests=0;
  await page.route('**/play/cuts/prolog1.csb',route=>++requests===1
    ?route.fulfill({status:503,body:'Temporarily unavailable'})
    :route.continue());
  await page.goto('/?campaign');
  for(const name of ['Start Game','New Game','Start new game'])
    await page.getByRole('button',{name,exact:true}).click({timeout:60000});
  const first=await page.waitForFunction(()=>{
    const g=(window as any).__game,scene=g?.cutscene?.(),mission=g?.missionForProfiling?.();
    if(!mission||!scene)return;
    if((scene.running&&scene.timeMs>=500)||(mission.playerControl&&g.sim.money===350))
      return {name:scene.name,cast:scene.cast.length,skipped:mission.runtime.game.cutscene.wasSkipped};
  },undefined,{timeout:30000});
  const scene=await first.jsonValue();
  console.log('First scene',requests,scene);
  expect(scene).toMatchObject({name:'prolog1',skipped:false});
  expect(scene?.cast).toBeGreaterThan(0);
  expect(requests).toBe(2);
  await page.keyboard.press('Space');
  await tutorial(page);
});
