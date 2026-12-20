// Run from the repository root with optional checkout paths for paired runs.
import {runnerImport} from 'vite';
import {resolve} from 'node:path';
import {readFileSync} from 'node:fs';
import {benchmark} from './paired-simulation.mjs';

const frames=30000;
async function workloads(root){
 const load=async file=>(await runnerImport(resolve(root,'src/'+file+'.ts'))).module;
 const {ScmFires}=await load('engine/ScmFires');
 const {ScmScriptSpheres}=await load('engine/ScmScriptSpheres');
 const {NativeFireManager}=await load('combat/nativeFire');
 const {WeaponInventory}=await load('weapons/Inventory');
 const {readWeaponData}=await load('weapons/weaponData');
 const data=readWeaponData(readFileSync('public/play/world/files/data/weapon.dat','utf8'));
 const {NativeWanted,CRIME}=await load('simulation/nativeWanted');
 const {nativeWeatherRegion}=await load('world/weatherRegion');
 const {NativeMoveAnims}=await load('animation/nativeMoveAnims');
 const {NativeGunMoveAnims}=await load('animation/nativeGunMoveAnims');
 const {ScmPads}=await load('engine/ScmPads');
 const point={x:1,y:2,z:3};
 return {
  locomotion(){
   const clips=Object.fromEntries(['idle','walkStart','walk','run','sprint','runStop','runStopR'].map(clip=>[clip,{duration:clip==='walkStart'?.267:1}]));
   const anims=new NativeMoveAnims(clips);
   let count=0;
   for(let i=0;i<frames;i++){
    count+=anims.update(1/60).length;
    anims.setRealMoveAnim(i%240<200?2:0,i%240>=60&&i%240<130);
   }
   return count;
  },
  strafe(){
   const clips=Object.fromEntries(['stand','idle','fwd','bwd','left','right'].map(clip=>[clip,{duration:1}]));
   const anims=new NativeGunMoveAnims(clips);
   anims.start(false);
   let count=0;
   for(let i=0;i<frames;i++){
    count+=anims.update(1/60).length;
    anims.controlGunMove({x:i%120<60?1:0,y:0},50/60);
    anims.setMoveAnim({aimWithArm:false,moveFire:true,firing:false,moveSpeed:1},50/60);
   }
   return count;
  },
  vibration(){
   const pads=new ScmPads();
   let count=0;
   pads.onShake=()=>count++;
   for(let i=0;i<frames;i++){
    pads.stepShake(1000/60);
    if(i%10===0)pads.startShake(0,200,100,500,i*16);
   }
   return count;
  },
  ignition(){
   const pool=new NativeFireManager(),clock={nowMs:0,random:()=>.5};
   let total=0;
   for(let i=0;i<frames;i++){
    const fire=pool.startFireOn({kind:i%2?'player':'ped',key:i},point,1000,1,clock);
    total+=fire.timeToBurn;
    fire.extinguish();
   }
   return total;
  },
  handles(){
   const spheres=new ScmScriptSpheres();
   let count=0;
   for(let i=0;i<frames;i++){
    const h=spheres.add(1,point,2);
    if(spheres.index(h)===0)count++;
    spheres.remove(h);
   }
   return count;
  },
  release(){
   const world=new NativeFireManager();
   const tick={nowMs:100,timeStep:1,random:()=>.9,cameraPosition:point,targetPosition:()=>undefined};
   let count=0;
   for(let i=0;i<frames/60;i++){
    const fires=new ScmFires();
    const key=fires.startScriptFire(point,1,0);
    world.syncScriptFires([{key,position:point,strength:1,generations:0}]);
    fires.clearAllScriptFireFlags(world);
    world.syncScriptFires([]);
    for(let j=0;j<60;j++){world.update(tick);if(!world.fires[0].active)count++;}
   }
   return count;
  },
  fires(){
   const fires=new ScmFires(),world=new NativeFireManager();
   let count=0,h=0;
   const record={key:0,position:point,strength:1,generations:0},records=[record];
   for(let i=0;i<frames;i++){
    if(i%30===0){
     if(h)fires.removeScriptFire(h);
     h=fires.startScriptFire(point,1,0,undefined,1);
     record.key=h;
    }
    world.syncScriptFires(records);
    if(fires.exists(h)&&world.fires[0].active)count++;
   }
   return count;
  },
  inventory(){
   const inv=new WeaponInventory();
   inv.installNative(data);
   inv.strip();
   for(let i=0;i<frames;i++){
    if(i%20===0)inv.give(i%40?28:29,10);
    inv.tick(1/60);
    inv.fire();
   }
   return inv.shots;
  },
  police(){
   const w=new NativeWanted();
   w.crimePosition=()=>point;
   let total=0;
   for(let i=0;i<frames;i++){
    if(i%600===0)w.setWantedLevel(0);
    if(i%30===0)w.registerCrime(CRIME.damageCar,String(i));
    w.update(1/60,true);
    total+=w.chaos;
   }
   return total;
  },
  regions(){
   let sum=0;
   for(let i=0;i<frames;i++)sum+=nativeWeatherRegion(i%4000-2000,i%3600-1800);
   return sum;
  }
 };
}
await benchmark(workloads,frames);
