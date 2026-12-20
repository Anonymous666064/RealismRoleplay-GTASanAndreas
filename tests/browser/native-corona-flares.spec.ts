import {test,expect} from '@playwright/test';
import {endStoryMission} from './freeRoam';
import {scriptClockSettled} from './scriptClock';
// CCoronas::Render's flare pass: with the morning sun on screen and its line to the camera clear, its 26 lens-flare
// sprites are strung along the line from the screen centre through it.
test('the sun draws its lens flare when it is on screen',async({page})=>{
 test.setTimeout(180000);const errors:string[]=[];page.on('pageerror',e=>errors.push(e.message));
 await page.goto('/');await page.getByRole('button',{name:'Explore San Andreas',exact:true}).click({timeout:90000});
 const state=()=>page.evaluate(()=>(window as any).__game.state());
 await expect.poll(async()=>(await state()).player.grounded,{timeout:60000}).toBe(true);
 await scriptClockSettled(page);await endStoryMission(page);
 await page.evaluate(()=>(window as any).__game.setTime(8*60));
 // The corona fades in only while it is on screen, so look up at the low morning sun in the east.
 await page.mouse.move(700,600);await page.mouse.down();await page.mouse.move(700,150,{steps:10});await page.mouse.up();
 let found=-1,centred=2;
 for(let i=0;i<12;i++){
  await page.evaluate(h=>(window as any).__game.turnPlayer(h),i*Math.PI/6);
  await page.waitForTimeout(400);
  const {drawn,sun}=(await state()).coronaFlares;
  if(drawn>0&&sun&&Math.abs(sun[0])<centred){found=i;centred=Math.abs(sun[0]);}
 }
 expect(found).toBeGreaterThanOrEqual(0);
 await page.evaluate(h=>(window as any).__game.turnPlayer(h),found*Math.PI/6);
 await page.waitForTimeout(700);
 // Every sprite of SunFlareDef draws while the sun's corona is lit.
 const flares=(await state()).coronaFlares;
 expect(flares.drawn).toBe(26);
 // The eighth sprite sits at a quarter of the sun's offset from the centre. Read both passes before the sun or
 // camera moves, at the current sprite's position.
 const {lit,dark}=await page.evaluate(()=>{
  const game=(window as any).__game,[x,y]=game.state().coronaFlares.sun;
  const mesh=game.render().scene.getObjectByName('Native corona flares'),visible=mesh.visible;
  const read=()=>game.readPixel((1+x*.25)/2,(1+y*.25)/2) as number[];
  try{const lit=read();mesh.visible=false;return {lit,dark:read()};}
  finally{mesh.visible=visible;}
 });
 // The sprite is warm: it adds far more red than blue.
 expect(lit[0]-dark[0]).toBeGreaterThan(10);
 expect(lit[0]-dark[0]).toBeGreaterThan(lit[2]-dark[2]);
 await page.screenshot({path:'artifacts/native-corona-flares.png'});
 // Facing away from the sun leaves none.
 await page.evaluate(h=>(window as any).__game.turnPlayer(h),found*Math.PI/6+Math.PI);
 await expect.poll(async()=>(await state()).coronaFlares.drawn,{timeout:10000}).toBe(0);
 expect(errors).toEqual([]);
});
