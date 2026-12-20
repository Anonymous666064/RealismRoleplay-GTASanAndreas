import {describe,expect,it} from 'vitest';
import {stepPoliceBikePursuit,type PoliceBikePursuit} from '../src/simulation/nativePoliceBike';

describe('native police bike approach',()=>{
 const cruise:PoliceBikePursuit={mission:'cruise',stoppedSeconds:0};
 const far:PoliceBikePursuit={mission:'far',stoppedSeconds:0};
 const close:PoliceBikePursuit={mission:'close',stoppedSeconds:0};
 it('uses the cruise box, then approaches at 20 units and goes back to the road route beyond 50',()=>{
  expect(stepPoliceBikePursuit(cruise,9,9,1,true).mission).toBe('dismount');
  expect(stepPoliceBikePursuit(cruise,10,0,1,true)).toEqual(far);
  expect(stepPoliceBikePursuit(far,12,16,1,true)).toEqual(close);
  expect(stepPoliceBikePursuit(close,30,40,1,true)).toEqual(close);
  expect(stepPoliceBikePursuit(close,30,41,1,true)).toEqual(far);
  expect(stepPoliceBikePursuit(close,0,0,1,false)).toEqual(cruise);
 });
 it('dismounts in range for a pedestrian, a rolled vehicle, or 2.5 seconds stopped without interruption',()=>{
  const stopped={speed:.05,upsideDown:false},moving={speed:.051,upsideDown:false};
  const waiting=stepPoliceBikePursuit(close,6,8,2,true,stopped);
  expect(waiting.mission).toBe('close');
  expect(stepPoliceBikePursuit(waiting,6,8,.5,true,stopped).mission).toBe('dismount');
  expect(stepPoliceBikePursuit(waiting,6,8,.5,true,moving)).toEqual(close);
  expect(stepPoliceBikePursuit(close,6,8,0,true,{...moving,upsideDown:true}).mission).toBe('dismount');
  expect(stepPoliceBikePursuit(close,6,8,0,true).mission).toBe('dismount');
  expect(stepPoliceBikePursuit(close,6,9,0,true).mission).toBe('close');
 });
 it('orders a distant rider out in a close-camera zone and retains the order while stopping',()=>{
  const exit=stepPoliceBikePursuit(far,80,0,1,true,{speed:.3,upsideDown:false},true);
  expect(exit).toEqual({mission:'dismount',stoppedSeconds:0,zoneExit:true});
  expect(stepPoliceBikePursuit(exit,80,0,1,false)).toEqual(exit);
  expect(stepPoliceBikePursuit(close,0,0,1,true,undefined,true).zoneExit).toBeUndefined();
 });
});
