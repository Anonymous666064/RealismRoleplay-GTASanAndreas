import {expect,test} from 'vitest';
import {railCurveProgress,railSpeedRequest,retimeRailCurve} from '../src/vehicle/nativeRailClock';

test('retiming uses the ARM64 traversal period and integer curve entry time',()=>{
  const clock={enteredMs:97754537,spendMs:1043,speed:5};
  retimeRailCurve(clock,97755946,89.96330261230469,23.002864837646484);
  expect(clock).toEqual({enteredMs:97750664,spendMs:3910,speed:23.002864837646484});
});

test('retiming preserves the phase across timer rollover and clamps a requested stop speed',()=>{
  const clock={enteredMs:4294962566,spendMs:11425,speed:5};
  const before=railCurveProgress(clock,28);
  retimeRailCurve(clock,28,152.7957000732422,0);
  expect(clock).toEqual({enteredMs:4288604069,spendMs:15279570,speed:Math.fround(.01)});
  expect(railCurveProgress(clock,28)).toBeCloseTo(before,7);
});

test('rail braking uses the float32 threshold and preserves the clock when the speed equals the cap',()=>{
  expect(railSpeedRequest(Math.fround(.0999999),0,.5)).toBe(0);
  expect(railSpeedRequest(Math.fround(.1),0,.1)).toBe(0.030000001192092896);
  expect(railSpeedRequest(4,1,1)).toBe(3.299999952316284);
  expect(railSpeedRequest(4,10,1)).toBe(4.050000190734863);
  expect(railSpeedRequest(4,4,1)).toBeUndefined();
});
