import {expect,test} from 'vitest';
import {collisionDamageResponse,damageDriverResponse,gunShotDriverResponse,weaponDamageResponse,RELATIONSHIP} from '../src/vehicle/nativeCollisionDecision';
test('R_Norm rammed by the player: of 125, nothing 50, a flee-scene drive, road rage and a ram back (CarDriveMissionKillPed) 25 each',()=>{
 expect(collisionDamageResponse(2,RELATIONSHIP.player,()=>.1)).toBe('none');
 expect(collisionDamageResponse(2,RELATIONSHIP.player,()=>.5)).toBe('fleeScene');
 expect(collisionDamageResponse(2,RELATIONSHIP.player,()=>.7)).toBe('roadRage');
 expect(collisionDamageResponse(2,RELATIONSHIP.player,()=>.9)).toBe('killPed');
 // A friend never draws a reaction; the ram back is the player's column only (729,0,0,25,0).
 expect(collisionDamageResponse(2,RELATIONSHIP.friend,()=>.99)).toBe('none');
 expect(collisionDamageResponse(2,RELATIONSHIP.threat,()=>.99)).toBe('roadRage');
});
test('tough peds ram the player back three times in five, rage or ignore him otherwise; weak peds flee; gang members inform their group (nothing here), cops hunt criminals',()=>{
 expect(collisionDamageResponse(3,RELATIONSHIP.player,()=>.1)).toBe('none');
 expect(collisionDamageResponse(3,RELATIONSHIP.player,()=>.3)).toBe('roadRage');
 expect(collisionDamageResponse(3,RELATIONSHIP.player,()=>.6)).toBe('killPed');
 expect(collisionDamageResponse(4,RELATIONSHIP.player,()=>.6)).toBe('fleeScene');
 expect(collisionDamageResponse(4,RELATIONSHIP.neutral,()=>.95)).toBe('fleeScene');
 expect(collisionDamageResponse(4,RELATIONSHIP.neutral,()=>.5)).toBe('none');
 expect(collisionDamageResponse(0,RELATIONSHIP.player,()=>.5)).toBe('none');
 expect(collisionDamageResponse(1,RELATIONSHIP.threat,()=>.5)).toBe('killCriminal');
 expect(collisionDamageResponse(1,RELATIONSHIP.player,()=>.5)).toBe('none');
 expect(collisionDamageResponse(undefined,RELATIONSHIP.player,()=>.7)).toBe('roadRage');
});
test('a tyre shot out (event 41): normal drivers flee the scene three times in four, weak ones may leave the car',()=>{
 expect(weaponDamageResponse(2,RELATIONSHIP.player,()=>.5)).toBe('fleeScene');
 expect(weaponDamageResponse(2,RELATIONSHIP.player,()=>.9)).toBe('none');
 expect(weaponDamageResponse(2,RELATIONSHIP.threat,()=>.9)).toBe('killPed');
 expect(weaponDamageResponse(3,RELATIONSHIP.player,()=>.7)).toBe('killPedOnFoot');
 expect(weaponDamageResponse(3,RELATIONSHIP.player,()=>.3)).toBe('none');
 expect(weaponDamageResponse(4,RELATIONSHIP.player,()=>.5)).toBe('fleeScene');
 expect(weaponDamageResponse(4,RELATIONSHIP.player,()=>.9)).toBe('leaveCarAndFlee');
 expect(weaponDamageResponse(4,RELATIONSHIP.neutral,()=>.5)).toBe('none');
 expect(weaponDamageResponse(0,RELATIONSHIP.player,()=>.5)).toBe('none');
 expect(weaponDamageResponse(1,RELATIONSHIP.neutral,()=>.5)).toBe('killCriminal');
});
test('a gunshot (event 15) uses the in-car decision and drops a kill response to the same ped type',()=>{
 expect(gunShotDriverResponse(2,RELATIONSHIP.player,()=>.3)).toBe('fleeScene');
 expect(gunShotDriverResponse(2,RELATIONSHIP.player,()=>.7)).toBe('none');
 expect(gunShotDriverResponse(4,RELATIONSHIP.player,()=>.3)).toBe('fleeScene');
 // The kill task is the tough driver's only choice, and without a gun he does not take it against a gunman.
 expect(gunShotDriverResponse(3,RELATIONSHIP.player,()=>.99)).toBe('fleeScene');
 expect(gunShotDriverResponse(3,RELATIONSHIP.threat,()=>.99,true)).toBe('none');
 expect(gunShotDriverResponse(2,RELATIONSHIP.threat,()=>.3,true)).toBe('fleeScene');
 expect(gunShotDriverResponse(2,RELATIONSHIP.neutral,()=>.3)).toBe('none');
 expect(gunShotDriverResponse(0,RELATIONSHIP.player,()=>.3)).toBe('none');
 expect(gunShotDriverResponse(1,RELATIONSHIP.player,()=>.3)).toBe('none');
});
test('a wounded driver (event 9 in the car): the flee-scene draw is the kill-ped chase, an inappropriate kill the flee-scene drive',()=>{
 // R_Norm: smart flee 40 (no in-car answer), flee scene 100 (the chase).
 expect(damageDriverResponse(2,RELATIONSHIP.player,()=>.1)).toBe('none');
 expect(damageDriverResponse(2,RELATIONSHIP.player,()=>.8)).toBe('killPed');
 // R_Tough: kill on foot 100 (unarmed against a gun: flee scene), flee scene 50 (the chase).
 expect(damageDriverResponse(3,RELATIONSHIP.player,()=>.3)).toBe('fleeScene');
 expect(damageDriverResponse(3,RELATIONSHIP.player,()=>.9)).toBe('killPed');
 expect(damageDriverResponse(4,RELATIONSHIP.player,()=>.5)).toBe('killPed');
 expect(damageDriverResponse(1,RELATIONSHIP.player,()=>.5)).toBe('none');
});
