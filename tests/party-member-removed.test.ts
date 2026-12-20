import {expect,test} from 'vitest';
import {WorldPedestrians} from '../src/simulation/WorldPedestrians';
import {NativePedScanner} from '../src/ped/nativePedScanner';

// CPedGroups::Process releases the group only when no members remain.
test('removing a party member takes it out of its party',()=>{
  const leader={health:100} as any,a={health:100} as any,b={health:100} as any,party={leader,members:[leader,a,b]};
  leader.party=a.party=b.party=party;
  const playerPedScanner=new NativePedScanner(),pedScanner=new NativePedScanner();leader.pedScanner=pedScanner;
  for(const scanner of [playerPedScanner,pedScanner])scanner.tick(leader,true,false,15,[a,b],()=>({position:{x:0,y:0,z:0},dead:false}));
  const newStreetPeds=new Set([leader,a,b]);
  const self=Object.assign(Object.create(WorldPedestrians.prototype),{people:[leader,a,b],newStreetPeds,playerPedScanner,bodyHandles:new Set(),sim:{world:{removeCharacterController(){},removeRigidBody(){}}}});
  const ped=(p:any)=>Object.assign(p,{body:{handle:1},view:{dispose(){}},controller:{}});
  (WorldPedestrians.prototype as any).remove.call(self,ped(b));
  expect([...newStreetPeds]).toEqual([leader,a]);
  expect(party.members).toEqual([leader,a]);expect(b.party).toBeUndefined();
  expect(playerPedScanner.entities).toEqual([a,undefined]);expect(pedScanner.entities).toEqual([a,undefined]);
  (WorldPedestrians.prototype as any).remove.call(self,ped(a));
  expect(leader.party).toBe(party);expect(party.members).toEqual([leader]);
  expect(playerPedScanner.entities).toEqual([undefined,undefined]);expect(pedScanner.entities).toEqual([undefined,undefined]);
  (WorldPedestrians.prototype as any).remove.call(self,ped(leader));
  expect(newStreetPeds.size).toBe(0);
  expect(leader.party).toBeUndefined();expect(party.members).toEqual([]);
});
