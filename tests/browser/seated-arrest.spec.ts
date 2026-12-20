import {test,expect,type Page} from '@playwright/test';
import {endStoryMission} from './freeRoam';

async function seatPlayer(page:Page){
 await page.goto('/');await page.getByRole('button',{name:'Explore San Andreas',exact:true}).click({timeout:90000});await endStoryMission(page);
 await page.waitForFunction(()=>{const g=(window as any).__game,s=g?.state();return s?.player.grounded&&s.pedestrians?.ready&&g.fleet()?.carById('starter');},{},{timeout:60000});
 await page.evaluate(()=>{const g=(window as any).__game;g.carEntry().warpIn(g.fleet().carById('starter'));});
 await page.waitForFunction(()=>{const g=(window as any).__game,e=g.carEntry();return e.seated&&e.doorPoint(e.car,'left')&&e.car.wheelTouchedGround;},{},{timeout:30000});
}

async function startPursuit(page:Page,{locked=false,blockLeft=false,fromRight=false}={}){
 expect(await page.evaluate(async({locked,blockLeft,fromRight})=>{
  const g=(window as any).__game,e=g.carEntry(),car=e.car;
  const point=car.worldPoint(e.doorPoint(car,fromRight?'right':'left')),left=car.worldPoint(e.doorPoint(car,'left'));
  if(blockLeft)g.sim.world.createCollider(g.RAPIER.ColliderDesc.cuboid(.4,2,.4).setTranslation(left.x,left.y,left.z));
  car.locked=locked;
  const centre=car.car.body.translation(),dx=point.x-centre.x,dz=point.z-centre.z,scale=(fromRight?1.2:.15)/Math.hypot(dx,dz);
  const x=point.x+dx*scale,z=point.z+dz*scale,y=g.groundAt(x,z,point.y+5);
  g.setWantedLevel(2);
  return g.placeCop(x,y+.05,z);
 },{locked,blockLeft,fromRight})).toBe(true);
}

const sample=(page:Page)=>page.evaluate(()=>{
 const g=(window as any).__game,e=g.carEntry(),car=e.car,s=g.state(),door=g.pedestrians().carArrestState;
 return {door:door??null,phase:e.phase??null,arrested:s.wanted.arrested,knockdown:s.knockdown,
  occupied:!!car?.occupied,left:Math.abs(car?.doors[2].ratio??0),right:Math.abs(car?.doors[3].ratio??0),
  forcedStop:!!car?.arrestedDriver,speed:car?.speed2D()*50||0,
  controls:car?{steerAngle:car.steerAngle,gas:car.gasPedal,brake:car.audio.brakePedal,handbrake:car.audio.handbrake}:null,
  arrestClip:s.pedestrians.people.some((p:any)=>p.officer&&p.reaction==='arrestgun')};
});

test('a pursuing cop reaches and opens the driver door, then busts CJ in his seat',async({page})=>{
 test.setTimeout(150000);
 const errors:string[]=[];page.on('pageerror',e=>errors.push(e.message));
 await seatPlayer(page);
 await startPursuit(page,{fromRight:true});
 await expect.poll(async()=>(await sample(page)).door,{timeout:10000}).toMatchObject({side:'left',phase:'approach'});
 const wrongSide=await sample(page);
 expect(wrongSide.left).toBe(0);expect(wrongSide.right).toBe(0);expect(wrongSide.arrested).toBe(false);
 await expect.poll(async()=>(await sample(page)).door,{timeout:15000,intervals:[50,100]}).toMatchObject({side:'left',phase:'open',clip:expect.stringMatching(/open.*lhs/i)});
 await expect.poll(async()=>(await sample(page)).arrested,{timeout:10000}).toBe(true);
 expect(await sample(page)).toMatchObject({occupied:true,phase:'seated',knockdown:0,left:1,right:0,arrestClip:true,forcedStop:true});
 await expect(page.locator('.white-middle-message')).toHaveText('busted');
 // Even a script still issuing forward gas cannot drive the arrested player's car.
 await page.evaluate(()=>{
  const car=(window as any).__game.carEntry().car;
  car.scriptDriven=true;
  car.autopilot={throttle:1,brake:0,steering:.5,handbrake:false,native:{steerAngle:.5,gas:1,brake:0,handbrake:false}};
 });
 await expect.poll(()=>sample(page),{timeout:5000}).toMatchObject({occupied:true,controls:{steerAngle:0,gas:0,brake:1,handbrake:true}});
 expect((await sample(page)).speed).toBeLessThan(.5);
 await expect.poll(()=>sample(page),{timeout:20000}).toMatchObject({arrested:false,occupied:false,phase:null});
 expect(errors).toEqual([]);
});

test('a blocked driver side sends the pursuing cop to the passenger door',async({page})=>{
 test.setTimeout(150000);
 await seatPlayer(page);
 await startPursuit(page,{blockLeft:true,fromRight:true});
 await expect.poll(async()=>(await sample(page)).door,{timeout:15000,intervals:[50,100]}).toMatchObject({side:'right',phase:'open',clip:expect.stringMatching(/open.*rhs/i)});
 await expect.poll(()=>sample(page),{timeout:10000}).toMatchObject({arrested:true,phase:'seated',occupied:true,left:0,right:1,knockdown:0});
});

test('a locked door ends the opening attempt without making an arrest',async({page})=>{
 test.setTimeout(150000);
 await seatPlayer(page);
 await startPursuit(page,{locked:true});
 await expect.poll(async()=>(await sample(page)).door,{timeout:15000,intervals:[50,100]}).toMatchObject({side:'left',phase:'locked',clip:expect.stringMatching(/locked.*lhs/i)});
 await expect.poll(()=>sample(page),{timeout:10000}).toMatchObject({door:{phase:'failed'},arrested:false,phase:'seated',occupied:true,left:0,right:0,forcedStop:false});
});
