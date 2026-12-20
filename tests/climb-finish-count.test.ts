import {beforeAll,expect,test} from 'vitest';
import RAPIER from '@dimforge/rapier3d-compat';
import {Simulation} from '../src/simulation/Simulation';
import {CLIMB,CLIMB_CLIPS,NativeClimbTask,type ClimbClip,type ClimbWorld} from '../src/ped/nativeClimb';

beforeAll(async()=>{await RAPIER.init();});

// CTaskSimpleClimb::StartAnim's CLIMB_FINISHED and FINISHED_V blend IDLE in at 1000 and zero the move ratio; the
// simulation counts those finishes so the renderer resets its move anims then. An abort, which drops back to the
// in-air task, does not count.
const finish=(heightForAnim:number,standing:boolean)=>{
  const sim=new Simulation();
  try{
    const sounds:number[]=[];
    sim.onPlayerMovementSound=level=>sounds.push(level);
    sim.respawn={x:0,y:.03,z:0};sim.resetPlayer();
    sim.world.createCollider(RAPIER.ColliderDesc.cuboid(20,.5,20).setTranslation(0,-.5,0));sim.world.step();
    const c={x:0,y:0,cameraYaw:0,sprint:false,jump:false,handbrake:false} as any;
    for(let i=0;i<5;i++)sim.step(1/60,c);
    (sim as any).climbWorld={};
    (sim as any).climb={updateAnim(){},abort(){},process:()=>true,finished:true,standing,invalid:false,heightForAnim,heightForPos:heightForAnim};
    sim.step(1/60,c);
    sim.step(1/60,c);
    return {count:sim.climbsFinished,climbing:sim.climbing,sounds};
  }finally{sim.dispose();}
};
test('a climb that stands up or vaults counts as finished; an abort does not',()=>{
  expect(finish(CLIMB.FINISHED,true)).toEqual({count:1,climbing:false,sounds:[50]});
  expect(finish(CLIMB.FINISHED_V,false)).toEqual({count:1,climbing:false,sounds:[50]});
  expect(finish(CLIMB.PULLUP,false)).toEqual({count:0,climbing:false,sounds:[]});
});

test('a vault places CJ at the ledge without adding the snap to his speed',()=>{
  const sim=new Simulation();
  const world:ClimbWorld={entities:()=>[],contact:()=>undefined,canClimb:()=>true};
  const durations=Object.fromEntries(CLIMB_CLIPS.map(clip=>[clip,.2])) as Record<ClimbClip,number>;
  const vault=new NativeClimbTask({kind:'building'},{position:{x:0,y:1.3,z:2},heading:0},CLIMB.VAULT,false,durations);
  const controls={x:0,y:0,cameraYaw:0,sprint:false,jump:false,handbrake:false};
  try{
    sim.respawn={x:0,y:.03,z:0};sim.resetPlayer();
    sim.climbWorld=world;
    Object.assign(sim,{climb:vault});
    sim.step(1/60,controls);
    sim.step(1/60,controls);
    expect(sim.player.position.z).toBeCloseTo(-.9);
    expect(sim.playerBody.linvel().z).toBeCloseTo(0);
    for(let frame=0;frame<60&&sim.climbing;frame++)sim.step(1/60,controls);
    expect(sim.climbing).toBe(false);
    expect(sim.player.position.z).toBeCloseTo(-1.8-1/60);
    expect(sim.playerBody.linvel().z).toBeCloseTo(-1);
  }finally{sim.dispose();}
});
