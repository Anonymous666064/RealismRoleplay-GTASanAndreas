import {expect,test} from 'vitest';
import {MISSION_PLANE_DOG_FIGHT_PLAYER,MISSION_PLANE_FLYINDIRECTION,MISSION_PLANE_FLYTOCOORS,newPlaneAI,planeGroundAhead,planeSearchDue,steerAIPlane,type PlaneAIBody,type PlanePilot} from '../src/simulation/nativePlaneAI';

/** A plane flying north at 0.8 a step, level, over open sea. */
const body=(o:Partial<PlaneAIBody>={}):PlaneAIBody=>({position:[0,0,100],moveSpeed:[0,.8,0],right:[1,0,0],forward:[0,1,0],up:[0,0,1],onGround:false,...o});
const pilot=(o:Partial<PlanePilot>={}):PlanePilot=>({mission:MISSION_PLANE_FLYTOCOORS,destination:[-500,0,100],tempAction:0,rc:false,...o});
const open={lineOfSight:()=>undefined};

test('the search runs once a second, staggered by the seed',()=>{
 expect(planeSearchDue(2010,1990,0)).toBe(true);
 expect(planeSearchDue(2010,1995,500)).toBe(false);
 expect(planeSearchDue(2510,2495,500)).toBe(true);
});

test('with the way clear it takes the heading to its point and the higher of its altitudes; banks into the turn',()=>{
 const ai=newPlaneAI(Math.PI/2);ai.minAltitude=20;ai.maxAltitude=80;
 // Flying long since off the ground, the point due west (to its left).
 steerAIPlane(ai,body(),pilot(),open,100000,true,1);
 // It looks first between the point and the way it faces: 15 degrees toward north is clear, taken 1.1 times over.
 expect(ai.heading).toBeCloseTo(Math.PI,5);expect(ai.headingPrev).toBeCloseTo(Math.PI-.2617994*1.1,5);
 expect(ai.altitude).toBe(80);
 expect(ai.retractGear).toBe(true);
 // The rudder left, the roll toward the left (FlyingControl's roll negative), the throttle the constructor's full.
 expect(ai.rudder).toBeLessThan(0);expect(ai.roll).toBeLessThan(0);expect(ai.accel).toBe(1);
});

test('with every way ahead blocked it turns back and climbs to 500',()=>{
 const ai=newPlaneAI(0);
 steerAIPlane(ai,body(),pilot(),{lineOfSight:(_from,to)=>to},100000,true,1);
 expect(ai.headingPrev).toBeCloseTo(Math.PI*2,5);expect(ai.altitude).toBe(500);
 expect(planeGroundAhead(body(),{lineOfSight:()=>[0,0,70]},0)).toBe(100000);
});

test('on its wheels it holds the heading it was made with by the rudder and lifts the nose above lift-off speed',()=>{
 const ai=newPlaneAI(Math.PI/2+.05);
 steerAIPlane(ai,body({onGround:true,moveSpeed:[0,.3,0]}),pilot({mission:MISSION_PLANE_FLYINDIRECTION}),open,100000,false,1);
 expect(ai.pitch).toBe(0);expect(ai.roll).toBe(0);expect(ai.rudder).toBeCloseTo(-.5,5);
 steerAIPlane(ai,body({onGround:true,moveSpeed:[0,.6,0]}),pilot({mission:MISSION_PLANE_FLYINDIRECTION}),open,100100,false,1);
 expect(ai.pitch).toBeCloseTo(.4,5);
 // It steers for takeoff for 4 seconds after the wheels lift.
 const takeoff=body({moveSpeed:[0,.6,0]}),departure=pilot({mission:MISSION_PLANE_FLYINDIRECTION});
 steerAIPlane(ai,takeoff,departure,open,104100,false,1);
 expect(ai.retractGear).toBe(false);
 steerAIPlane(ai,takeoff,departure,open,104101,false,1);
 expect(ai.retractGear).toBe(true);
 steerAIPlane(ai,body({onGround:true}),departure,open,104200,false,1);
 expect(ai.retractGear).toBe(false);
 expect(steerAIPlane(ai,body(),pilot({mission:0}),open,103000,false,1)).toBe(false);
});

test('following an entity it heads for it at the entity\'s height, and does nothing once the entity has gone',()=>{
 const ai=newPlaneAI(0);
 expect(steerAIPlane(ai,body(),pilot({mission:37}),open,100000,true,1,[0,500,240])).toBe(true);
 expect(ai.heading).toBeCloseTo(Math.PI/2,5);expect(ai.maxAltitude).toBe(240);expect(ai.altitude).toBe(240);
 expect(steerAIPlane(ai,body(),pilot({mission:37}),open,100000,true,1,undefined)).toBe(false);
});

test('attacking the player it heads for where he will be, at his height',()=>{
 const ai=newPlaneAI(0);
 expect(steerAIPlane(ai,body(),pilot({mission:35}),open,100000,true,1,[-300,300,15])).toBe(true);
 expect(ai.heading).toBeCloseTo(Math.PI*3/4,5);expect(ai.maxAltitude).toBe(15);
 expect(steerAIPlane(ai,body(),pilot({mission:59}),open,100000,true,1,[0,300,15])).toBe(true);
 expect(ai.heading).toBeCloseTo(Math.PI/2,5);
});

test('a dogfight chases the predicted target, breaks away, and resumes chasing only after reaching its point',()=>{
 const ai=newPlaneAI(0),p=pilot({mission:MISSION_PLANE_DOG_FIGHT_PLAYER});
 const rolls=[500,0,0x7fffffff],world={...open,rand:()=>rolls.shift()??0};
 const target:[number,number,number]=[400,500,140];
 expect(steerAIPlane(ai,body(),p,world,100000,true,1,target)).toBe(true);
 // The frame choosing the breakaway still chases the target.
 expect(ai.heading).toBeCloseTo(Math.atan2(500,400));expect(ai.maxAltitude).toBe(140);
 expect(p.dogfightBreakaway).toBe(true);
 expect(p.destination[0]).toBe(100);expect(p.destination[1]).toBeCloseTo(800);expect(p.destination[2]).toBe(190);
 steerAIPlane(ai,body(),p,world,100020,false,1,[-900,-900,20]);
 expect(ai.heading).toBeCloseTo(Math.atan2(800,100));expect(ai.maxAltitude).toBe(190);
 // Within 50 across, regardless of altitude: keep this step's heading, switch on the following step.
 steerAIPlane(ai,body({position:[100,775,10]}),p,world,100040,false,1,target);
 expect(p.dogfightBreakaway).toBe(false);expect(ai.heading).toBeCloseTo(Math.PI/2);expect(ai.maxAltitude).toBe(190);
 steerAIPlane(ai,body(),p,world,100060,false,1,[-900,0,20]);
 expect(ai.heading).toBeCloseTo(Math.PI);expect(ai.maxAltitude).toBe(20);
});

test('a dogfight does not invent a target, and only the native random mark starts a breakaway',()=>{
 const ai=newPlaneAI(0),p=pilot({mission:MISSION_PLANE_DOG_FIGHT_PLAYER}),world={...open,rand:()=>499};
 expect(steerAIPlane(ai,body(),p,world,100000,true,1)).toBe(false);
 steerAIPlane(ai,body(),p,world,100000,true,1,[0,500,240]);
 expect(p.dogfightBreakaway).not.toBe(true);expect(ai.heading).toBeCloseTo(Math.PI/2);
 expect(ai.maxAltitude).toBe(240);expect(ai.accel).toBe(1);expect(ai.retractGear).toBe(true);
});
