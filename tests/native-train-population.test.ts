import {describe,expect,test} from 'vitest';
import {NativeTrainPopulation} from '../src/simulation/nativeTrainPopulation';
import {TRAIN_STATIONS,type TrainTrack} from '../src/simulation/nativeTrainTracks';
import {ZONE} from '../src/world/nativeCullZones';
import {WEATHER_REGION} from '../src/world/weatherRegion';

const camera=[0,0,45] as const;
const flat=(...xs:number[]):TrainTrack=>({totalLength:800,nodes:xs.map((x,i)=>({x,y:0,z:30,distance:i*100}))});
const noTunnels=()=>0;
const draws=(...values:number[])=>new NativeTrainPopulation(()=>{const n=values.shift();if(n===undefined)throw new Error('Unexpected random draw');return n;});

describe('ambient train selection',()=>{
 test('generation ticks every 950 ms until the three-second station sample speeds it up',()=>{
  const population=new NativeTrainPopulation(),station=TRAIN_STATIONS[0],farAway=[0,0,0] as const;
  expect(population.due(949,950,farAway)).toBe(true);
  expect(population.due(951,952,station)).toBe(false);
  expect(population.due(2999,3000,station)).toBe(true);
  expect(population.due(3000,3001,farAway)).toBe(true);
  expect(population.due(5999,6000,farAway)).toBe(false);
  expect(population.due(6000,6001,station)).toBe(false);
 });
 test('mainline approaches roll back a long step and rotate train types',()=>{
  const population=draws(0,0,0,1),tracks=[flat(0,160,230,180)];
  expect(population.choose(tracks,camera,camera,0,noTunnels)).toEqual({track:0,node:1,clockwise:false,type:1});
  const next=population.choose(tracks,camera,camera,0,noTunnels)!;
  expect(next).toEqual({track:0,node:3,clockwise:true,type:2});
  expect(population.canMaterialize(next,tracks,[120,0,0])).toBe(false);
  expect(population.canMaterialize(next,tracks,[119,0,0])).toBe(true);
 });
 test('the near-station radius expands the seed search, but not through a tunnel below the player',()=>{
  const population=draws(0,0,0,0),tracks=[flat(90,160,180)];
  const player=TRAIN_STATIONS[2],tunnel=(p:readonly number[])=>p[0]===90?ZONE.tunnel:0;
  expect(population.choose(tracks,camera,player,0,noTunnels)).toBeUndefined();
  population.due(2999,3000,player);
  expect(population.choose(tracks,camera,[player[0],player[1],40],0,tunnel)).toBeUndefined();
  expect(population.choose(tracks,camera,player,0,tunnel)).toEqual({track:0,node:2,clockwise:false,type:1});
 });
 test('trams are a San Fierro fallback and cannot roll back an overlong step',()=>{
  const tracks=[flat(500,600,700),flat(0,165,220)];
  expect(draws(0).choose(tracks,camera,camera,WEATHER_REGION.default,noTunnels)).toBeUndefined();
  expect(draws(0,0,0).choose(tracks,camera,camera,WEATHER_REGION.sf,noTunnels)).toBeUndefined();
  tracks[1]=flat(0,165,219);
  const population=draws(0,0,0,1,6),plan=population.choose(tracks,camera,camera,WEATHER_REGION.sf,noTunnels)!;
  expect(plan).toEqual({track:1,node:2,clockwise:false,type:9});
  expect(population.cruise(plan,tracks)).toBe(13);
 });
 test('mainline cruise is halved in the original East Los Santos circle',()=>{
  const plan={track:0,node:0,clockwise:true,type:1},population=draws(28,28);
  const tracks=[flat(2222,2440)];
  tracks[0].nodes[0].y=-1750;
  expect(population.cruise(plan,tracks)).toBe(21);
  tracks[0].nodes[0].y=-1450;
  expect(population.cruise(plan,tracks)).toBe(43);
 });
});
