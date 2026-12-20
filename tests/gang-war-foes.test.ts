import {expect,test} from 'vitest';
import {WorldPedestrians} from '../src/simulation/WorldPedestrians';

// CGangWars::TellGangMembersTo(false) gives the gangsters in the pool at that moment a kill task at the player, once;
// a gangster made later, or a war lost or abandoned, turns nobody else hostile.
test('a gang war turns only the gangsters there at its start on the player',()=>{
  const ballas={gang:0,retaliate:0} as any,grove={gang:1,retaliate:0} as any,civilian={retaliate:0} as any;
  const self={people:[ballas,grove,civilian]} as any;
  (WorldPedestrians.prototype as any).tellGangMembersTo.call(self,false);
  expect(ballas.warFoe).toBe(true);expect(grove.warFoe).toBeUndefined();expect(civilian.warFoe).toBeUndefined();
  const later={gang:2,retaliate:0} as any;self.people.push(later);
  expect(later.warFoe).toBeUndefined();
  (WorldPedestrians.prototype as any).tellGangMembersTo.call(self,true);
  expect(ballas.warFoe).toBe(false);
});

test('evacuation changes only the civilian wander tasks active when war starts',()=>{
  const crowd=Object.create(WorldPedestrians.prototype);
  const walker=(pedType:string)=>({pedType,health:100,down:0,flee:0,retaliate:0,stagger:0,target:{},view:{}});
  const man=walker('CIVMALE'),woman=walker('CIVFEMALE'),gangster=walker('GANG1'),criminal=walker('CRIMINAL');
  const commanded={...walker('CIVMALE'),order:{kind:'standStill'}};
  const seated={...walker('CIVFEMALE'),view:{inVehiclePose:true}};
  const chatting={...walker('CIVFEMALE'),chat:{}};
  const later=walker('CIVMALE');
  crowd.people=[man,woman,gangster,criminal,commanded,seated,chatting];
  crowd.clearTheStreets();
  crowd.people.push(later);
  crowd.tellGangMembersTo(true);
  expect(crowd.people.filter((ped:{evacuating?:boolean})=>ped.evacuating)).toEqual([man,woman]);
});
