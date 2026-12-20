import {test,expect} from '@playwright/test';
import {endStoryMission} from './freeRoam';
/** On a bicycle the touch controls' fire button is the port's bunny hop (CBmx::ProcessBunnyHop reads the car's weapon
 * button): a jump glyph at the fire button's place; held it charges, let go the BMX hops. */
test.use({hasTouch:true,isMobile:true,viewport:{width:844,height:390}});
test('a phone bunny-hops a BMX with the Bunny hop button where Fire stands',async({page})=>{
 test.setTimeout(300000);const errors:string[]=[];page.on('pageerror',e=>errors.push(e.message));
 await page.goto('/?touch=1');await page.getByRole('button',{name:'Explore San Andreas',exact:true}).click({timeout:120000});
 await page.waitForFunction(()=>(window as any).__game?.state()?.player?.grounded===true,undefined,{timeout:90000});
 await expect.poll(()=>page.evaluate(()=>(window as any).__game.missionForProfiling()?.snapshot()?.started??false),{timeout:60000}).toBe(true);
 await endStoryMission(page);
 const bmx=await page.evaluate(()=>{const g=(window as any).__game,m=g.missionForProfiling(),p=g.state().player.position;return m.vehicles.create(481,{x:p.x+3,y:-p.z,z:-100},0) as number;});
 await page.waitForFunction(h=>!!(window as any).__game.missionForProfiling().vehicles.entity(h),bmx,{timeout:60000});await page.waitForTimeout(1500);
 await page.evaluate(h=>(window as any).__game.missionForProfiling().runtime.world.warpPedIntoCar(1,h),bmx);
 await expect.poll(()=>page.evaluate(()=>(window as any).__game.fleet()?.occupiedBike?.modelId??null),{timeout:20000}).toBe(481);
 const hop=page.getByRole('button',{name:'Bunny hop',exact:true});
 await expect(hop).toBeVisible();await expect(page.getByRole('button',{name:'Fire',exact:true})).toBeHidden();
 await page.locator('.touch-steering-choice [data-steering=stick]').tap();
 // INTRO1's actual help command names the alternate vehicle action. It needs the
 // label and glyph of the visible control, including when the input device changes.
 await page.evaluate(async()=>{
  const m=(window as any).__game.missionForProfiling(),r=m.runtime;
  r.world.loadMissionText('INTRO1');
  const script=new Uint8Array(await (await fetch('/play/world/files/scripts/main.scm')).arrayBuffer());
  r.start(0,[],{space:Uint8Array.of(...script.subarray(464177,464188),0x4e,0)});
 });
 const help=page.locator('.help-box');
 await expect(help).toContainText(/bunny hop/i,{timeout:8000});
 await expect(help.locator('.help-key')).toHaveText('BUNNY HOP',{timeout:1500});
 await expect(help.locator('.help-key svg')).toHaveCount(1);
 await page.keyboard.press('KeyV');
 await expect(help).toContainText('CTRL');
 await page.touchscreen.tap(426,170);
 await expect(hop).toBeVisible();
 await expect(help.locator('.help-key')).toHaveText('BUNNY HOP');
 const press=async(type:string)=>page.evaluate(type=>{const b=document.querySelector('.touch-button.hop')!,r=b.getBoundingClientRect();
  b.dispatchEvent(new PointerEvent(type,{pointerId:31,pointerType:'touch',clientX:r.x+r.width/2,clientY:r.y+r.height/2,bubbles:true,cancelable:true}));},type);
 const bike=()=>page.evaluate(()=>{const b=(window as any).__game.fleet().occupiedBike;return {charge:b.controlJump as number,vy:b.body.linvel().y as number};});
 await page.waitForTimeout(1000);
 // Held, the hop charges; let go, the bike leaves the ground.
 await press('pointerdown');await expect.poll(async()=>(await bike()).charge,{timeout:5000}).toBeGreaterThan(5);
 await expect.poll(()=>page.evaluate(()=>{const g=(window as any).__game,b=g.fleet().occupiedBike,p=g.render().vehiclePose?.pose,h=p?.partials?.find((o:any)=>o.clip==='bmx_bunnyhop');return !!h&&h.amount>.5&&Math.abs(h.seconds-.2*b.controlJump/25)<.01&&g.render().nativeCharacter.root.visible;}),{timeout:5000}).toBe(true);
 await page.screenshot({path:'artifacts/touch-bmx-charged.png'});
 await press('pointerup');await expect.poll(async()=>(await bike()).vy,{timeout:5000,intervals:[20]}).toBeGreaterThan(1);
 await expect.poll(()=>page.evaluate(()=>!(window as any).__game.render().vehiclePose?.pose.partials?.some((o:any)=>o.clip==='bmx_bunnyhop')),{timeout:5000}).toBe(true);
 expect(errors).toEqual([]);
});
