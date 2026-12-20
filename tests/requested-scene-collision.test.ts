import {afterEach,beforeEach,expect,it,vi} from 'vitest';
import type RAPIER from '@dimforge/rapier3d-compat';
import {RequestedSceneCollision} from '../src/simulation/RequestedSceneCollision';
import type {CollisionRequestPoint} from '../src/assets/requestedCollision';

const street={x:100,y:-175,area:0},airport={x:1530,y:-2500,area:0},desert={x:320,y:2500,area:0};
function fixture(){
 const requests:CollisionRequestPoint[]=[],cancelled:number[]=[];
 const service=new RequestedSceneCollision({} as RAPIER.World,{
  request:p=>requests.push(p),cancel:id=>cancelled.push(id),timeoutMs:45000,
 },()=>{});
 return {service,requests,cancelled};
}
beforeEach(()=>{vi.useFakeTimers();});
afterEach(()=>{vi.clearAllTimers();vi.useRealTimers();});

it('shares a pending window up to its edge and cancels only when the last vehicle leaves',()=>{
 const {service,requests,cancelled}=fixture(),near={...street,x:210,y:-285};
 service.setMissionWaits([street,near]);
 service.setMissionWaits([near]);
 expect(requests).toEqual([street]);
 expect(cancelled).toEqual([]);
 service.setMissionWaits([]);
 expect(cancelled).toEqual([1]);
 expect(service.fail(1)).toBe(false);
 service.accept(1,{datasetIdentity:'obsolete',placements:[]});
 service.setMissionWaits([street]);
 expect(requests).toEqual([street,street]);
 service.dispose();
 expect(vi.getTimerCount()).toBe(0);
});

it('queues distant vehicles without evicting the four explicit script requests',()=>{
 const {service,requests,cancelled}=fixture();
 for(let x=5000;x<9000;x+=1000)service.request({x,y:0,area:0});
 service.setMissionWaits([street,airport,desert]);
 expect(requests.slice(4)).toEqual([street,airport]);
 expect(cancelled).toEqual([]);
 service.setMissionWaits([airport,desert]);
 expect(requests.slice(4)).toEqual([street,airport,desert]);
 expect(cancelled).toEqual([5]);
 service.request(airport); // Retain this pending transfer after the vehicle leaves.
 service.setMissionWaits([]);
 expect(requests).toHaveLength(7);
 expect(cancelled).toEqual([5,1,7]);
 service.dispose();
});

it('distinguishes areas, cancels pending retries and rebuilds after script placement changes',()=>{
 const {service,requests,cancelled}=fixture();
 const room={...street,area:1};
 service.request(room);
 service.setMissionWaits([street]);
 expect(service.fail(2)).toBe(true);
 service.setMissionWaits([]);
 vi.advanceTimersByTime(3000);
 expect(requests).toEqual([room,street]);
 service.setMissionWaits([street]);
 service.setScriptIpls(['new-layout']);
 expect(cancelled).toEqual([2,1,3]);
 service.setMissionWaits([street]);
 expect(requests).toEqual([room,street,street,street]);
 service.dispose();
});

it('exhausted retries and empty replies do not trigger a per-frame request loop',()=>{
 const {service,requests}=fixture();
 service.setMissionWaits([street,airport,desert]);
 service.accept(2,{datasetIdentity:'city',placements:[]});
 service.setMissionWaits([street,airport,desert]);
 expect(requests).toEqual([street,airport,desert]);
 for(const id of [1,4,5]){
  expect(service.fail(id)).toBe(true);
  vi.advanceTimersByTime(2200);
  service.setMissionWaits([street,airport,desert]);
 }
 for(let i=0;i<100;i++)service.setMissionWaits([street,airport,desert]);
 expect(requests).toEqual([street,airport,desert,street,street]);
 service.setMissionWaits([]);
 service.setMissionWaits([street,airport]);
 expect(requests.slice(5)).toEqual([street,airport]);
 service.dispose();
});
