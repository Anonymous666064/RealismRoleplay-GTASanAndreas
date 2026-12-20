import {expect,test} from 'vitest';
import reference from './fixtures/bmx-pedal-control-reference.json';
import {bmxPedalPoseBlocksPower,bmxPedalVelocityDelta,bmxPlayerPedalPower,stepBmxDriverPedals,stepBmxPedalControl} from '../src/simulation/nativeBmxPedalControl';
for(const [index,row] of reference.cases.entries())test(`native BMX player pedal/control/energy decision ${index}`,()=>{
 const i=row.input,state={energy:i.energy,buttonSpeed:i.buttonSpeed,steer:i.steer,gas:i.gas,brake:i.brake,boost:i.boost,coefficient:i.coefficient};
 const boost=stepBmxPedalControl(state,{accelerate:i.accelerate,acceleratePressed:i.acceleratePressed,held:i.held,justPressed:i.justPressed,fastBlend:i.fastBlend??undefined,capacity:450,neverTired:i.neverTired,adrenaline:i.adrenaline,sprintDisabled:i.disabled},i.ts);
 expect(state).toEqual({energy:row.energy,buttonSpeed:row.buttonSpeed,steer:row.steer,gas:row.gas,brake:row.brake,boost:row.boost,coefficient:row.coefficient});expect(boost).toBe(row.cycling[0].boost);
});

test('native BMX AI applies a burst before decay and waits for the current one to expire',()=>{
 expect(stepBmxDriverPedals(0,10,1)).toBe(9.979999542236328);
 expect(stepBmxDriverPedals(0,15,1)).toBe(14.979999542236328);
 expect(stepBmxDriverPedals(5,15,1)).toBe(4.989999771118164);
 expect(stepBmxDriverPedals(5,undefined,1,true)).toBe(4.980000019073486);
 expect(stepBmxDriverPedals(.005,15,1)).toBe(0);
});

test('native BMX power uses cycling stats and applies the impulse along the pitched frame',()=>{
 const power=bmxPlayerPedalPower(788.803646577542,0,0,130);
 expect(power).toBe(.3676795959472656);
 const v={x:.32953059673309326,y:.22083278000354767,z:.3076901435852051};
 const delta=bmxPedalVelocityDelta({x:-.25815293192863464,y:-.5793943405151367,z:.773084282875061},v,.5700349807739258,120,.1999818980693817,1);
 expect([Math.fround(v.x+delta.x),Math.fround(v.y+delta.y),Math.fround(v.z+delta.z)]).toEqual([
  .3293240964412689,.22036930918693542,.30830854177474976,
 ]);
});

test('native BMX pedal pose follows association priority at the half-blend boundary',()=>{
 const back={identifier:198,amount:.8},forward={identifier:199,amount:.5};
 expect(bmxPedalPoseBlocksPower([back])).toBe(true);
 expect(bmxPedalPoseBlocksPower([back,forward])).toBe(false);
 const left={identifier:202,amount:.5},right={identifier:203,amount:.25},front={identifier:204,amount:.75};
 expect(bmxPedalPoseBlocksPower([left,right,front])).toBe(false);
 expect(bmxPedalPoseBlocksPower([right,front])).toBe(true);
});
