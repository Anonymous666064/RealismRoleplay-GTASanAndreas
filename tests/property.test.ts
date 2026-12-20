import {beforeAll,expect,test} from 'vitest';
import RAPIER from '@dimforge/rapier3d-compat';
import {Scene} from 'three';
import {Simulation} from '../src/simulation/Simulation';
import {Progression} from '../src/simulation/Progression';
import {WorldPickups,linkRevenue} from '../src/simulation/WorldPickups';
import type {ScmPickup} from '../src/assets/scmPickups';
import {assetRevenueKey} from '../src/assets/pickupTypes';
import {WeaponInventory} from '../src/weapons/Inventory';

beforeAll(async()=>{await RAPIER.init();});

const disc=(over:Partial<ScmPickup>&{position:[number,number,number]}):ScmPickup=>({
 id:`test:${over.position.join(',')}`,command:'CREATE_PICKUP',section:'INITIAL',offset:0,modelId:1273,
 model:'property_fsale',dictionary:'property_fsale',type:3,category:'propertyForSale',ammo:0,...over,
});
const at=(pickup:ScmPickup)=>({x:pickup.position[0],y:pickup.position[2],z:-pickup.position[1]});

function setup(collected=new Set<string>(),onMission=()=>false,takings=new Map<string,number>(),sim=new Simulation(),elapsed=new Map<string,number>()){
 const scene=new Scene(),messages:string[]=[];
 const pickups=new WorldPickups(sim,scene,'property-test:',{
  weaponForModel:()=>undefined,giveWeapon:()=>false,wantedLevel:()=>0,setWantedLevel:()=>{},
  armour:()=>0,setArmour:()=>{},onSave:()=>{},onCollect:(_p,message)=>{if(message)messages.push(message);},onNotice:(_p,text)=>messages.push(text),onMission,
 },collected,new Map(),takings,elapsed);
 return {sim,pickups,messages};
}

test('asset revenue links to its nearest for-sale property',()=>{
 const revenue:ScmPickup=disc({category:'revenue',model:'bigdollar',dictionary:'bigdollar',position:[0,0,0],revenueLimit:10000,revenueRate:60});
 const near=disc({position:[100,0,0],price:10000}),far=disc({position:[300,0,0],price:30000});
 expect(linkRevenue(revenue,[near,far])?.position).toEqual(near.position);
 expect(linkRevenue(revenue,[disc({position:[900,0,0],price:1})])).toBeUndefined();
});

test('properties buy with cash, refuse without, and persist as owned',()=>{
 const sale=disc({position:[10,20,5],price:30000});
 const {sim,pickups,messages}=setup();
 try{
  pickups.setPickups([sale]);
  sim.money=1000;sim.player.position=at(sale);sim.player.health=100;
  pickups.step(1/60);
  expect(sim.money).toBe(1000);expect(messages).toEqual(['Not enough cash · $30000']);
  sim.money=50000;pickups.step(1/60);
  expect(sim.money).toBe(20000);expect(messages.at(-1)).toBe('Property purchased · -$30000');
  expect(pickups.snapshot().active).toBe(0);
  // Owned properties stay collected across sessions.
  const second=setup(pickups.collected);
  try{
   second.pickups.setPickups([sale]);
   expect(second.pickups.snapshot().active).toBe(0);
  }finally{second.pickups.dispose();second.sim.dispose();}
 }finally{pickups.dispose();sim.dispose();}
});

// CPickup::Update's PICKUP_PROPERTY_FORSALE: on a mission the player is told PROP_2 and nothing is bought, however
// much cash he has.
test('a property is not for sale during a mission',()=>{
 const sale=disc({position:[10,20,5],price:30000});
 let onMission=true;
 const {sim,pickups,messages}=setup(new Set(),()=>onMission);
 try{
  pickups.setPickups([sale]);
  sim.money=50000;sim.player.position=at(sale);sim.player.health=100;
  pickups.step(1/60);
  expect(sim.money).toBe(50000);expect(messages).toHaveLength(1);expect(messages[0]).not.toContain('purchased');
  expect(pickups.snapshot().active).toBe(1);
  onMission=false;pickups.passTime(4);pickups.step(1/60);
  expect(sim.money).toBe(20000);
 }finally{pickups.dispose();sim.dispose();}
});

test('revenue accrues only for owned assets and pays out on touch',()=>{
 const sale=disc({id:'test:prop',position:[10,20,5],price:10000});
 const till:ScmPickup=disc({id:'test:till',category:'revenue',model:'bigdollar',dictionary:'bigdollar',position:[11,21,5],revenueLimit:500,revenueRate:100});
 const {sim,pickups,messages}=setup();
 try{
  pickups.setPickups([sale,till]);
  sim.player.position=at(till);sim.player.health=100;
  sim.timeMinutes=600;pickups.step(1/60);pickups.step(1/60);
  expect(messages).toEqual([]);
  // Buying starts the accrual clock without backpay.
  sim.money=50000;sim.player.position=at(sale);pickups.step(1/60);
  expect(pickups.collected.has('test:prop')).toBe(true);
  // CPickup::Update: a day's takings (100) every 1,440,000 ms of play, only while the player is over 10 units off.
  sim.player.position={x:sim.player.position.x+40,y:sim.player.position.y,z:sim.player.position.z};pickups.step(720);
  // Standing by the till earns nothing.
  sim.player.position=at(till);sim.timeMinutes=900;
  pickups.step(1/60);
  // Collecting pays with no text, and a touch under the $10 minimum is refused silently.
  const shown=messages.length;
  expect(sim.money).toBe(40000+50);
  pickups.step(1/60);pickups.step(1/60);pickups.step(1/60);
  expect(sim.money).toBe(40000+50);expect(messages.slice(shown).filter(m=>/revenue/i.test(m))).toEqual([]);
 }finally{pickups.dispose();sim.dispose();}
});

// CREATE_PROTECTION_PICKUP makes its PICKUP_ASSET_REVENUE once the script has sold the asset, and CPickup::Update
// accrues and pays every such pickup, whatever for-sale discs are about. UPDATE_PICKUP_MONEY_PER_DAY takes effect.
test('a script revenue pickup earns without a new-game property beside it',()=>{
 const {sim,pickups}=setup();
 try{
  pickups.setPickups([]);
  const till:ScmPickup=disc({id:'script:7',section:'script',category:'revenue',model:'bigdollar',dictionary:'bigdollar',position:[11,21,5],revenueLimit:500,revenueRate:100});
  pickups.generate(till,Number.POSITIVE_INFINITY);
  pickups.patchGenerated('script:7',{revenueRate:200});
  sim.money=0;sim.player.health=100;sim.player.position={x:at(till).x+40,y:at(till).y,z:at(till).z};pickups.step(720);
  sim.player.position=at(till);pickups.step(1/60);
  expect(sim.money).toBe(100);
 }finally{pickups.dispose();sim.dispose();}
});

test('a revenue pickup posts elapsed earnings on its visible update slice',()=>{
 const till=disc({id:'script:1',type:16,section:'script',category:'revenue',model:'bigdollar',
  position:[0,0,0],revenueLimit:10000,revenueRate:10000});
 const key=assetRevenueKey(till.position),takings=new Map<string,number>();
 const {sim,pickups}=setup(new Set(),()=>false,takings);
 try{
  pickups.generate(till,Infinity);
  sim.player.position={x:32,y:-1,z:0};
  pickups.render({x:150,y:1,z:0},0);
  pickups.step(4,undefined,1);
  expect(takings.has(key)).toBe(false);
  pickups.render({x:0,y:1,z:0},0);
  pickups.step(.1,undefined,32); // Slot 0 streams here and reaches its update slice at frame 36.
  expect(takings.has(key)).toBe(false);
  pickups.passTime(360);
  pickups.step(.1,undefined,36);
  expect(takings.get(key)).toBe(29.16666603088379);
 }finally{pickups.dispose();sim.dispose();}
});

test('an unsampled asset balance survives a reload and uses the native timer arithmetic',()=>{
 const till=disc({id:'script:4',type:16,section:'script',category:'revenue',model:'bigdollar',
  position:[0,0,0],revenueLimit:10000,revenueRate:65535});
 let raw:string|null=null;
 const storage={getItem:()=>raw,setItem:(_:string,value:string)=>{raw=value;}};
 const sim=new Simulation(),first=new Progression(new WeaponInventory(),sim,storage);
 const {pickups}=setup(first.pickups,()=>false,first.assetRevenue,sim);
 try{
  pickups.generate(till,Infinity);
  sim.player.position={x:200,y:-1,z:0};
  pickups.render({x:150,y:1,z:0},0);
  pickups.step(86400,undefined,1);
  first.readAssetRevenueElapsed=()=>pickups.pendingAssetRevenue();
  expect(first.save()).toBe(true);
  expect(JSON.parse(raw!).assetRevenue).toEqual([['0,0,0',0,86400000]]);
 }finally{pickups.dispose();sim.dispose();}

 const resumedSim=new Simulation(),resumed=new Progression(new WeaponInventory(),resumedSim,storage);
 const resumedPickups=setup(resumed.pickups,()=>false,resumed.assetRevenue,resumedSim,resumed.assetRevenueElapsed).pickups;
 try{
  resumedPickups.generate({...till,id:'script:5'},Infinity);
  resumedSim.player.position={x:200,y:-1,z:0};
  resumedPickups.render({x:0,y:1,z:0},0);
  resumedPickups.step(0,undefined,0,false);
  expect(resumed.assetRevenue.size).toBe(0);
  resumedPickups.step(0,undefined,6);
  expect(resumed.assetRevenue.get('0,0,0')).toBe(1011.877685546875);
  resumedSim.player.position={x:10,y:-1,z:0};
  resumedPickups.step(.1,undefined,12);
  expect(resumed.assetRevenue.get('0,0,0')).toBe(1011.877685546875);
  expect(resumedPickups.pendingAssetRevenue().size).toBe(0);
 }finally{resumedPickups.dispose();resumedSim.dispose();}
});

test('the live asset replaces its read-ahead copy and reuses its balance under a new handle',()=>{
 const sale=disc({position:[10,20,5],price:10000});
 const fallback=disc({category:'revenue',model:'bigdollar',position:[11.051,21.081,5],revenueLimit:500,revenueRate:100});
 const till={...fallback,id:'script:42',section:'script',position:[11,21,5] as [number,number,number]};
 const key=assetRevenueKey(till.position),takings=new Map([[key,15.5]]);
 const {sim,pickups}=setup(new Set([sale.id]),()=>false,takings);
 try{
  pickups.setPickups([sale,fallback]);
  pickups.generate(till,Infinity);
  expect(pickups.snapshot().active).toBe(1);
  sim.player.position={x:51,y:5,z:-21};pickups.step(144);
  expect(takings.get(key)).toBeCloseTo(25.5);
  pickups.patchGenerated(till.id,{revenueLimit:20});
  sim.player.position=at(till);sim.money=0;pickups.step(1/60);
  expect(sim.money).toBe(20);expect(takings.has(key)).toBe(false);
  sim.player.position={x:51,y:5,z:-21};pickups.step(144);
  expect(takings.get(key)).toBeCloseTo(10);
  pickups.removeGenerated(till.id);
  expect(takings.has(key)).toBe(false);
  pickups.step(144);
  expect(takings.has(key)).toBe(false);
 }finally{pickups.dispose();sim.dispose();}
});

// CPickup::SetRemoved: a script's ONCE pickup leaves the list once taken; its id (a recycled script handle) never
// reaches the save, and an old save's generated ids are dropped.
test('a generated pickup taken once is removed and never saved',()=>{
 const {sim,pickups}=setup(new Set(['script:4','test:kept']));
 try{
  expect([...pickups.collected]).toEqual(['test:kept']);
  pickups.setPickups([]);
  const card=disc({id:'script:9',section:'script',category:'keycard',model:'keycard',dictionary:'keycard',type:3,position:[50,0,5]});
  pickups.generate(card,Number.POSITIVE_INFINITY);
  sim.player.health=100;sim.player.position=at(card);pickups.step(1/60);
  expect(pickups.collected.has('script:9')).toBe(false);
  // Standing off and coming back: it does not come back.
  sim.player.position={x:at(card).x+40,y:at(card).y,z:at(card).z};pickups.step(1/60);
  sim.player.position=at(card);pickups.step(1/60);
  expect(pickups.snapshot().active).toBe(0);
 }finally{pickups.dispose();sim.dispose();}
});

test('a money pickup pays its amount, a keycard is simply taken, and health fills to the raised maximum (CPickup::Update)',()=>{
 const cash=disc({id:'test:cash',category:'money',model:'money',dictionary:'money',type:3,ammo:250,position:[50,0,5]});
 const card=disc({id:'test:card',category:'keycard',model:'keycard',dictionary:'keycard',type:3,position:[80,0,5]});
 const heart=disc({id:'test:heart',category:'health',model:'health',dictionary:'health',type:3,position:[110,0,5]});
 const {sim,pickups}=setup();
 try{
  (pickups as any).host.maxHealth=()=>150;
  pickups.setPickups([cash,card,heart]);
  sim.money=0;sim.player.health=100;
  sim.player.position=at(cash);pickups.step(1/60);expect(sim.money).toBe(250);
  sim.player.position=at(card);pickups.step(1/60);expect(pickups.collected.has('test:card')).toBe(true);
  sim.player.position=at(heart);pickups.step(1/60);expect(sim.player.health).toBe(150);
 }finally{pickups.dispose();sim.dispose();}
});
