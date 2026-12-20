import {beforeAll,expect,test,vi} from 'vitest';
import RAPIER from '@dimforge/rapier3d-compat';
import {Simulation,NATIVE_PLAYER_DAMAGE_MULT} from '../src/simulation/Simulation';
import {WorldPedestrians} from '../src/simulation/WorldPedestrians';

beforeAll(async()=>RAPIER.init());
for(const friendly of [false,true])for(const allowed of [false,true])test(`nightstick combo applies friendly=${friendly} only after allowed=${allowed}`,()=>{
 const sim=new Simulation();sim.player.position={x:0,y:0,z:0};sim.player.health=5000;sim.player.armour=0;
 const p={pedType:'COP',collider:{handle:21},stagger:0,meleeCooldown:0,headingChange:10,attackMult:1,actor:{player:{position:{x:0,y:0,z:-1},heading:0}},view:{playMeleeReaction:vi.fn(),reactionDuration:()=>10}},proto=WorldPedestrians.prototype as any,friendlyWithPlayer=vi.fn(()=>friendly);
 const host=Object.assign(Object.create(proto),{sim,meleeRandom:()=>.25,damagesPlayer:()=>allowed,friendlyWithPlayer,defendPlayer:vi.fn()});
 try{
  for(let i=0;i<100;i++)proto.stepNightstick.call(host,p,true,1/30);
  expect(p.view.playMeleeReaction.mock.calls.map(c=>c[0])).toEqual(['cop_bat_1','cop_bat_2','cop_bat_3']);
  if(!allowed){expect(friendlyWithPlayer).not.toHaveBeenCalled();expect(sim.player.health).toBe(5000);expect(sim.damageEvents).toHaveLength(0);return;}
  let health=5000;const damage=[18,18,25].map(base=>{const scaled=Math.fround(Math.fround(base)*NATIVE_PLAYER_DAMAGE_MULT);return friendly?Math.min(Math.fround(scaled*Math.fround(.1)),12.5):scaled;});
  for(const amount of damage)health=Math.fround(health-amount);
  expect(sim.player.health).toBe(health);expect(friendlyWithPlayer).toHaveBeenCalledTimes(3);expect(friendlyWithPlayer).toHaveBeenCalledWith(p);
  expect(sim.damageEvents.map(e=>e.attackerHandle)).toEqual([p.collider.handle,p.collider.handle,p.collider.handle]);
  expect(sim.damageEvents.map(e=>({weapon:e.weapon,health:e.health,fight:e.fight}))).toEqual(damage.map((health,i)=>({weapon:3,health,fight:{combo:'BBALLBAT',move:i}})));
 }finally{sim.dispose();}
});

test.each([[0,100,'cop_bat_3'],[1,100,'cop_bat_2'],[1,20,'cop_bat_3']])(
 'the cop chooses the correct baton opener at wanted level %i and %i HP', (level,health,clip)=>{
  const sim=new Simulation();sim.player.position={x:0,y:0,z:0};sim.player.health=health;
  const p={stagger:0,meleeCooldown:0,headingChange:10,actor:{player:{position:{x:0,y:0,z:-1},heading:0}},view:{playMeleeReaction:vi.fn(),reactionDuration:()=>1}};
  const crowd=Object.assign(Object.create(WorldPedestrians.prototype),{sim,law:{level},meleeRandom:()=>.95});
  try{
   crowd.stepNightstick(p,true,1/60);
   expect(p.view.playMeleeReaction).toHaveBeenCalledExactlyOnceWith(clip,false);
  }finally{sim.dispose();}
 },
);
