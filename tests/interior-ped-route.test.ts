import {expect,test} from 'vitest';
import {planInteriorPedRoute} from '../src/simulation/interiorPedRoute';

const from={x:0,y:0,z:0},to={x:0,y:0,z:5};

test.each([5,38])('an indoor route finds the opening beside a partition on a %s-unit walk',length=>{
 const destination={x:0,y:0,z:length},wall=length*.5;
 const world={floor:()=>0,clear:(a:typeof from,b:typeof destination)=>{
  if((a.z<wall)===(b.z<wall))return true;
  const fraction=(wall-a.z)/(b.z-a.z);
  return a.x+(b.x-a.x)*fraction>2.5;
 }};
 const route=planInteriorPedRoute(world,from,destination);
 expect(route?.at(-1)).toEqual(destination);
 expect(route?.some(point=>point.x>2.5)).toBe(true);
 expect(route?.every((point,index)=>world.clear(route[index-1]??from,point))).toBe(true);
});

test('a large detour stays on the floor and crosses the partition at its opening',()=>{
 const destination={x:0,y:0,z:20};
 const world={
  floor:(x:number,z:number)=>x>=-30&&x<=33&&z>=-15&&z<=35?0:undefined,
  clear:(a:typeof from,b:typeof destination)=>{
   if((a.z<10)===(b.z<10))return true;
   const crossing=(10-a.z)/(b.z-a.z);
   return a.x+(b.x-a.x)*crossing>28;
  },
 };
 const route=planInteriorPedRoute(world,from,destination);
 expect(route?.at(-1)).toEqual(destination);
 expect(route?.every((point,index)=>world.floor(point.x,point.z)===0&&world.clear(route[index-1]??from,point))).toBe(true);
});

test('a straight walk skips the search and a partition with no opening yields no route',()=>{
 const floor=()=>{throw new Error('A clear route does not query a grid');};
 expect(planInteriorPedRoute({floor,clear:()=>true},from,to)).toBeUndefined();
 const solidPartition={floor:()=>0,clear:(a:typeof from,b:typeof to)=>(a.z<2.5)===(b.z<2.5)};
 expect(planInteriorPedRoute(solidPartition,from,to)).toBeUndefined();
});

test('a blocked outdoor follower stops searching once it has a clear leg to the leader',()=>{
 const leader={x:0,y:0,z:15};
 let probes=0;
 const world={floor:()=>0,clear:(a:typeof from,b:typeof from)=>{
  probes++;
  // A short barrier just ahead requires a sideways step.
  if((a.z<.2)===(b.z<.2))return true;
  return Math.abs(a.x+(b.x-a.x)*(.2-a.z)/(b.z-a.z))>.8;
 }};
 const path=planInteriorPedRoute(world,from,leader,160);
 expect(path).toHaveLength(2);
 expect(path?.at(-1)).toEqual(leader);
 expect(probes).toBeLessThan(20);
 expect(path?.every((point,i)=>world.clear(path[i-1]??from,point))).toBe(true);
});
