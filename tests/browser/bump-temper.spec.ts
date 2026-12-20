import {test,expect} from '@playwright/test';

test('pedestrians react to incoming contact and discard separated or interrupted bumps',async({page})=>{
 test.setTimeout(180000);await page.goto('/models.html');const result=await page.evaluate(async()=>{
  const [{WorldPedestrians},{WantedSystem},{Simulation},{THREE,RAPIER}]=await Promise.all(['/src/simulation/WorldPedestrians.ts','/src/simulation/WantedSystem.ts','/src/simulation/Simulation.ts','/tests/fixtures/native-render-dependencies.ts'].map(p=>import(/* @vite-ignore */ p)));
  await RAPIER.init();const sim=new Simulation(),scene=new THREE.Scene(),base=new URL('/play/world/',location.href).href;
  sim.world.createCollider(RAPIER.ColliderDesc.cuboid(200,.5,200).setTranslation(2490,12,1680));
  sim.respawn={x:2470,y:12.55,z:1680};sim.resetPlayer();sim.world.step();sim.player.grounded=true;
  const law=new WantedSystem(),crowd=new WorldPedestrians(sim,scene,base,()=>undefined,law) as any;
  crowd.pedTargets=()=>({dealers:0,gangs:0,cops:0,other:1,gangStrengths:Array(10).fill(0)});
  try{
   for(let i=0;i<300&&crowd.snapshot().people.length<1;i++){crowd.update(i*1600);await new Promise(r=>setTimeout(r,20));}
   const ped=crowd.people[0];if(!ped)throw new Error('no ped');
   const placePlayer=(z:number,speed:number)=>{
    const feet={x:2490,y:12.55,z},center={...feet,y:13.45};
    sim.player.position=feet;sim.player.heading=Math.PI;sim.player.speed=speed;
    sim.playerBody.setTranslation(center,true);sim.playerBody.setNextKinematicTranslation(center);sim.playerCollider.setTranslation(center);
   };
   const stage=(o:{follow:boolean;pedSpeed:number;playerSpeed:number;separation?:number;sweep?:boolean;away?:boolean;pedHeading?:number})=>{
    ped.temper=65;ped.follow=o.follow;ped.retaliate=0;ped.flee=0;ped.bumpCooldown=0;ped.down=0;ped.loiter=o.pedSpeed===0;
    ped.impulse={x:0,z:0};
    const at={x:2490,y:12.55,z:1680};ped.actor.player.position={...at};ped.actor.player.heading=o.pedHeading??Math.PI;ped.actor.player.speed=o.pedSpeed;
    ped.body.setTranslation({x:at.x,y:13.45,z:at.z},true);ped.body.setNextKinematicTranslation({x:at.x,y:13.45,z:at.z});ped.collider.setTranslation({x:at.x,y:13.45,z:at.z});
    // CJ starts on the +z side, facing -z.
    placePlayer(1680+(o.separation??.605),o.playerSpeed);
    const z=(o.away?1:-1)*o.playerSpeed;
    sim.lastMove={hits:[],velocity:{x:0,z}};
    if(o.sweep){
     sim.world.step();
     sim.step(1/60,{x:0,y:0,jump:false,sprint:false,cameraYaw:0,animationMotion:{x:0,z:z/60},animationMotionSpace:'world'});
    }
   };
   const bump=(o:Parameters<typeof stage>[0])=>{stage(o);crowd.beforeStep(1/60,[]);return ped.retaliate;};
   const sweep={follow:false,pedSpeed:2,playerSpeed:5,separation:.625,sweep:true};
   const afterSweep=(interrupt:()=>void)=>{
    stage(sweep);
    const hit=sim.lastMove.hits.includes(ped.collider.handle);
    interrupt();
    crowd.beforeStep(1/60,[]);
    return {hit,cooldown:ped.bumpCooldown,retaliation:ped.retaliate};
   };
   const worldOnly=()=>{
    // Physics advances while CJ is seated, with his on-foot capsule disabled.
    sim.playerCollider.setEnabled(false);
    sim.stepWorld();
    sim.playerCollider.setEnabled(true);
    placePlayer(1680.8,0);
   };
   const pauseStep=(flag:'playerFrozen'|'playerHeld')=>{
    sim[flag]=true;
    sim.step(1/60,{x:0,y:0,jump:false,sprint:false,cameraYaw:0});
    sim[flag]=false;
    placePlayer(1680.8,0);
   };
   return {
    // A walking CJ into a standing ped: ComputePlayerCollisionWithPedResponse answers nothing.
    standing:bump({follow:false,pedSpeed:0,playerSpeed:2}),
    // Running into a walking ped from behind annoys him.
    annoyed:bump({follow:false,pedSpeed:2,playerSpeed:5}),
    nearby:bump({follow:false,pedSpeed:2,playerSpeed:5,separation:.8}),
    // A recruit in formation only draws the BUMP line.
    recruit:bump({follow:true,pedSpeed:2,playerSpeed:5}),
    stopped:bump(sweep),
    sweepHit:sim.lastMove.hits.includes(ped.collider.handle),
    appliedSpeed:sim.player.speed,
    playerTeleported:afterSweep(()=>{sim.flushPlayerTasks();placePlayer(1680.8,0);}),
    pedestrianTeleported:afterSweep(()=>crowd.placeScriptedPed(ped,{x:2490,y:12.55,z:1679.825,groundPending:false})),
    worldOnly:afterSweep(worldOnly),
    frozen:afterSweep(()=>pauseStep('playerFrozen')),
    held:afterSweep(()=>pauseStep('playerHeld')),
    separating:(()=>{
     stage({follow:false,pedSpeed:2,playerSpeed:3.2,separation:.55,sweep:true,away:true});
     const movingAway=sim.playerVelocity().z>3;
     const sweepHit=sim.lastMove.hits.includes(ped.collider.handle);
     const touch=!!ped.collider.contactCollider(sim.playerCollider,.025);
     crowd.beforeStep(1/60,[]);
     return {movingAway,sweepHit,touch,cooldown:ped.bumpCooldown,retaliation:ped.retaliate};
    })(),
    pedestrianCatchesUp:(()=>{
     stage({follow:false,pedSpeed:4,playerSpeed:3.2,separation:.55,sweep:true,away:true,pedHeading:0});
     crowd.beforeStep(1/60,[]);
     return {cooldown:ped.bumpCooldown,retaliation:ped.retaliate,shoved:Math.hypot(ped.impulse.x,ped.impulse.z)>0};
    })(),
   };
  }finally{crowd.dispose?.();sim.dispose();}
 });
 expect(result.standing).toBe(0);
 expect(result.annoyed).toBeGreaterThan(0);
 expect(result.nearby).toBe(0);
 expect(result.recruit).toBe(0);
 expect(result.sweepHit).toBe(true);
 expect(result.appliedSpeed).toBeLessThan(.5);
 expect(result.stopped).toBeGreaterThan(0);
 expect(result.playerTeleported).toEqual({hit:true,cooldown:0,retaliation:0});
 expect(result.pedestrianTeleported).toEqual({hit:true,cooldown:0,retaliation:0});
 expect(result.worldOnly).toEqual({hit:true,cooldown:0,retaliation:0});
 expect(result.frozen).toEqual({hit:true,cooldown:0,retaliation:0});
 expect(result.held).toEqual({hit:true,cooldown:0,retaliation:0});
 expect(result.separating).toEqual({movingAway:true,sweepHit:false,touch:true,cooldown:0,retaliation:0});
 expect(result.pedestrianCatchesUp).toEqual({cooldown:2,retaliation:0,shoved:false});
});
