import { expect, test } from 'vitest';
import { worldPlaneAudioInput } from '../src/audio/native/worldVehicleAudio';
import { WorldPlane } from '../src/simulation/WorldPlane';

const stub = (over: Partial<WorldPlane>) => Object.assign(Object.create(WorldPlane.prototype), {
  health: 800, occupied: false, policeHeli: false, autopilot: undefined, throttle: 0, rotorSpeed: 0, propSpeed: 0,
  body: { translation: () => ({ x: 0, y: 30, z: 0 }), linvel: () => ({ x: 0, y: 0, z: 0 }), rotation: () => ({ x: 0, y: 0, z: 0, w: 1 }) },
  ...over,
}) as WorldPlane;

test('a scripted police airframe runs its engine off the autopilot collective', () => {
  const pad = { accelerate: 0, brake: 0 };
  expect(worldPlaneAudioInput(stub({}), true, pad).engineOn).toBe(false);
  expect(worldPlaneAudioInput(stub({ occupied: true, throttle: 0.6 }), true, pad).engineOn).toBe(true);
  expect(worldPlaneAudioInput(stub({ policeHeli: true, autopilot: { throttle: 0.5, pitch: 0, roll: 0, rudder: 0, brake: false }, throttle: 0.5 }), true, pad).engineOn).toBe(true);
  expect(worldPlaneAudioInput(stub({ policeHeli: true, throttle: 0 }), true, pad).engineOn).toBe(false);
  expect(worldPlaneAudioInput(stub({ policeHeli: true, autopilot: { throttle: 0.5, pitch: 0, roll: 0, rudder: 0, brake: false }, throttle: 0.5, health: 0 }), true, pad).engineOn).toBe(false);
});

test('the audio adapter preserves the separate engine and rotor or propeller speeds', () => {
  const plane=stub({occupied:true,throttle:1,rotorSpeed:.04,propSpeed:.21});
  const frame=()=>worldPlaneAudioInput(plane,true,{accelerate:1,brake:0});
  expect(frame()).toMatchObject({engineOn:true,rotorSpeed:.04,propSpeed:.21});
  plane.engineRunning=false;
  expect(frame()).toMatchObject({engineOn:false,rotorSpeed:.04,propSpeed:.21});
  plane.engineBroken=true;plane.engineRunning=true;
  expect(frame().engineOn).toBe(false);
});
