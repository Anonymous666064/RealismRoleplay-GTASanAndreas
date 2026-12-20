import {expect,test} from 'vitest';
import {COLLISION_COMPONENT,COMPONENT,DAMSTATE,applyCollisionComponents,applyComponentDamage,collisionHealthLoss,createCarDamage,fixedCarImpactIntensity,progressDoor,progressPanel} from '../src/simulation/nativeCarDamage';
test('panels and doors follow CDamageManager progression and random fall-off gates',()=>{
 const d=createCarDamage();expect(progressPanel(d,5,()=>0)).toBe(true);expect(d.panels[5]).toBe(DAMSTATE.opened);progressPanel(d,5,()=>0);expect(d.panels[5]).toBe(DAMSTATE.damaged);
 expect(progressPanel(d,5,()=>.5)).toBe(false);expect(progressPanel(d,5,()=>0)).toBe(true);expect(d.panels[5]).toBe(DAMSTATE.openedDamaged);expect(progressPanel(d,5,()=>0)).toBe(false);
 expect(progressDoor(d,2,()=>.9)).toBe(true);expect(d.doors[2]).toBe(DAMSTATE.damaged);progressDoor(d,2,()=>.9);expect(d.doors[2]).toBe(DAMSTATE.openedDamaged);expect(progressDoor(d,2,()=>.9)).toBe(false);expect(progressDoor(d,2,()=>0)).toBe(true);expect(d.doors[2]).toBe(DAMSTATE.notPresent);
});
test('ApplyDamage uses native group multipliers, the windscreen factor and the 150 threshold',()=>{
 const d=createCarDamage();expect(applyComponentDamage(d,COMPONENT.bumpFront,60,()=>0)).toBeUndefined();expect(applyComponentDamage(d,COMPONENT.bumpFront,61,()=>0)).toEqual({kind:'panel',index:5,state:1});
 // The windscreen is a panel (×2.5, then ×0.6): past intensity 100, and no light smashes.
 expect(applyComponentDamage(d,COMPONENT.windscreen,100,()=>0)).toBeUndefined();expect(applyComponentDamage(d,COMPONENT.windscreen,101,()=>0)).toEqual({kind:'panel',index:4,state:1});expect(d.lights).toEqual([false,false,false,false]);
 expect(applyComponentDamage(d,COMPONENT.doorRR,47,()=>0)).toEqual({kind:'door',index:5,state:DAMSTATE.damaged});expect(applyComponentDamage(d,COMPONENT.bonnet,107,()=>0)).toBeUndefined();
});
test('front bumper hits spread to wings and bonnet like VehicleDamage, and health loss uses native divisors',()=>{
 const d=createCarDamage();d.panels[5]=DAMSTATE.damaged;const changes=applyCollisionComponents(d,COLLISION_COMPONENT.bumpFront,700,1600,{localDir:.8,dirDotRight:0},()=>0);
 expect(changes.map(c=>`${c.kind}:${c.index}`)).toEqual(['panel:5','panel:1','door:0','panel:4']);
 expect(collisionHealthLoss({intensity:26,mass:1600,collisionDamageMultiplier:.5,playerVehicle:false,hitByPlayerVehicle:false})).toBe(0);
 const base=(500-1600/1500*25)*.5*.6;expect(collisionHealthLoss({intensity:500,mass:1600,collisionDamageMultiplier:.5,playerVehicle:true,hitByPlayerVehicle:false})).toBeCloseTo(base/2,5);
 expect(collisionHealthLoss({intensity:500,mass:1600,collisionDamageMultiplier:.5,playerVehicle:false,hitByPlayerVehicle:true})).toBeCloseTo(base/1.5,5);expect(collisionHealthLoss({intensity:500,mass:1600,collisionDamageMultiplier:.5,playerVehicle:false,hitByPlayerVehicle:false})).toBeCloseTo(base/4,5);
});

// Captured from iOS 0x10024e7e4 with a fixed building and the stock car elasticity.
test.each([
 ['stationary',[0,0,0],[0,0,0],[0,1,0],[1,0,0],0,0],
 ['separating',[.2,0,0],[0,0,0],[0,1,0],[1,0,0],0,0],
 ['centered',[-.2,0,0],[0,0,0],[0,0,0],[1,0,0],0,209.99998474121094],
 ['offset',[-.2,0,0],[0,0,0],[0,1,0],[1,0,0],0,140],
 ['rotation',[0,0,0],[0,0,.1],[0,1,0],[1,0,0],0,70],
 ['slanted incoming',[-.15,.02,.04],[.03,-.02,.07],[.85,-.96,.17],[-.36,-.8,-.48],0,25.01218605041504],
 ['slow upside down',[-.005,.004,.003],[0,0,.002],[0,2,0],[1,0,0],.0112,2.8499999046325684],
 ['submerged upside down',[-.005,.004,.003],[0,0,.002],[0,2,0],[1,0,0],0,3.1499996185302734],
] as const)('fixed car collision intensity matches the iOS %s contact',(_label,linear,angular,offset,normal,slowLimit,intensity)=>{
 const rounded=(v:readonly [number,number,number])=>[Math.fround(v[0]),Math.fround(v[1]),Math.fround(v[2])] as const;
 const result=fixedCarImpactIntensity({linear:rounded(linear),angular:rounded(angular),mass:1000,turnMass:2000,slowLimit},rounded(offset),rounded(normal));
 expect(result).toBeCloseTo(intensity,5);
});

test('the Securicar takes seven times from the player, RC models thirty times, and a Rhino hit fifteen (VehicleDamage)',()=>{
 const base={intensity:500,mass:1600,collisionDamageMultiplier:.5,playerVehicle:false,hitByPlayerVehicle:false};
 const plain=collisionHealthLoss(base);
 expect(collisionHealthLoss({...base,modelId:428})).toBeCloseTo(plain,5);
 expect(collisionHealthLoss({...base,modelId:428,hitByPlayerVehicle:true})).toBeCloseTo(plain*4/1.5*7,4);
 expect(collisionHealthLoss({...base,modelId:465})).toBeCloseTo(plain*30,4);
 expect(collisionHealthLoss({...base,damagerModelId:432})).toBeCloseTo(plain*15,4);
});

test('a hard rear hit on a van damages the back door on the side it lands (VehicleDamage BUMP_REAR)',()=>{
 const hit=(van:boolean,localDir:number,intensity:number)=>{const d=createCarDamage();return applyCollisionComponents(d,COLLISION_COMPONENT.bumpRear,intensity,1000,{localDir,dirDotRight:0,van},()=>0).filter(c=>c.kind==='door'&&c.index>=2).map(c=>c.index);};
 // DOOR_LR is 4 and DOOR_RR 5.
 expect(hit(true,.5,600)).toEqual([5]);
 expect(hit(true,-.5,600)).toEqual([4]);
 expect(hit(true,0,600)).toEqual([]);
 // Not a van, or under mass x 0.35, and the doors are left alone.
 expect(hit(false,.5,600)).toEqual([]);
 expect(hit(true,.5,300)).toEqual([]);
});
test('SET_CAR_STRONG (bTakeLessDamage) takes a sixth for the player’s car and a twelfth for any other',()=>{
 const base={intensity:3000,mass:1500,collisionDamageMultiplier:1,hitByPlayerVehicle:false};
 const player=collisionHealthLoss({...base,playerVehicle:true}),strongPlayer=collisionHealthLoss({...base,playerVehicle:true,takeLessDamage:true});
 const other=collisionHealthLoss({...base,playerVehicle:false}),strongOther=collisionHealthLoss({...base,playerVehicle:false,takeLessDamage:true});
 expect(player).toBeGreaterThan(0);
 expect(strongPlayer).toBeCloseTo(player*2/6,6);
 expect(strongOther).toBeCloseTo(other*4/12,6);
 // A strong car the player rams still takes the twelfth, not the rammed car's 1.5.
 expect(collisionHealthLoss({...base,playerVehicle:false,hitByPlayerVehicle:true,takeLessDamage:true})).toBeCloseTo(strongOther,6);
});
