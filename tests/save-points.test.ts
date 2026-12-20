import {expect,test} from 'vitest';
import {readFileSync} from 'node:fs';
import {nativeSaveEffects,readInitialSavePoints,readSavePoints} from '../src/assets/scmSavePoints';

test('the INITIAL mission supplies the thirteen save points active in a new game',()=>{
 const points=readInitialSavePoints(new Uint8Array(readFileSync('public/play/world/files/scripts/main.scm')));
 expect(points).toHaveLength(13);
 expect(points.map(p=>p.slot)).toEqual([...Array(13).keys()]);
 // The underground Verdant Meadows safehouse uses ordinary elevations.
 const below900=points.filter(p=>p.pickup[2]<900),[verdant]=below900;
 expect(below900.map(p=>p.slot)).toEqual([2]);
 expect(verdant.pickup.map(v=>+v.toFixed(3))).toEqual([416.955,2538.813,9.508]);
 expect(verdant.respawn.map(v=>+v.toFixed(3))).toEqual([418.076,2536.771,9.008]);
 expect(+verdant.heading.toFixed(3)).toBe(269.289);
 expect(points.every(p=>Math.hypot(p.respawn[0]-p.pickup[0],p.respawn[1]-p.pickup[1])<6)).toBe(true);
});

test('saving restores health, clears the wanted level and passes six hours',()=>{
 expect(nativeSaveEffects({health:12,maxHealth:100,timeMinutes:22*60+30})).toEqual({health:100,timeMinutes:4*60+30,passedMinutes:360,wanted:0,stamina:450});
 expect(nativeSaveEffects({health:12,maxHealth:100,timeMinutes:0,sprintCapacity:3150}).stamina).toBe(3150);
 // The native cap is 200 even for a raised maximum.
 expect(nativeSaveEffects({health:100,maxHealth:569,timeMinutes:0}).health).toBe(200);
});

test('story save discs resolve their own respawn arrays even when absent at startup',()=>{
 const file=new Uint8Array(readFileSync('public/play/world/files/scripts/main.scm'));
 const points=readSavePoints(file);
 expect(points).toHaveLength(18);
 expect(points.slice(0,13)).toEqual(readInitialSavePoints(file));
 expect(points.slice(13).map(p=>[p.slot,...p.pickup,...p.respawn,p.heading].map(n=>+n.toFixed(2)))).toEqual([
  [13,-2037.89,-2526.96,30.13,-2039.78,-2529.10,29.63,21.23],
  [14,877.81,-26.91,62.69,877.04,-30.16,62.19,66.85],
  [15,-2026.48,156.80,28.54,-2021.04,156.07,27.65,272.58],
  [16,-693.38,957.82,11.78,-700.37,966.09,11.36,90],
  [17,2024.56,996.47,10.32,2027.04,996.06,9.92,275.52],
 ]);
});
