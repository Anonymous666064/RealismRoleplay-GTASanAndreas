import {expect,test} from 'vitest';
import {dampMotorcycleTurn} from '../src/simulation/nativeMotorcycleTurnDamping';
import type {BikeSuspensionLines} from '../src/simulation/nativeBikeSuspension';

const f=Math.fround;
const vec=(x:number,y:number,z:number)=>({x:f(x),y:f(y),z:f(z)});
const cases:{name:string;contact:BikeSuspensionLines;rearContact:boolean;forwardZ:number;center:ReturnType<typeof vec>;expected:number[]}[]=[
 {name:'both wheels on the ground',contact:[.5,1,.5,1],rearContact:true,forwardZ:0,center:vec(0,.05,-.09),
  expected:[-.06204518303275108,.016217520460486412,.023000000044703484]},
 {name:'rear wheel supporting a wheelie',contact:[1,1,.5,.7],rearContact:true,forwardZ:.3894183337688446,center:vec(0,.0811007022857666,-.06342457979917526),
  expected:[-.04505716264247894,.01259707473218441,.011414230801165104]},
 {name:'front wheel supporting a nose-down bike',contact:[.5,1,1,1],rearContact:false,forwardZ:-.3894183337688446,center:vec(0,.011005397886037827,-.10236641019582748),
  expected:[-.04573705047369003,.028611261397600174,.027815081179142]},
 {name:'both wheels off the ground',contact:[1,1,1,1],rearContact:false,forwardZ:-.3894183337688446,center:vec(0,.011005397886037827,-.10236641019582748),
  expected:[-.04599267989397049,.028611261397600174,.027815081179142]},
];

// Captured by executing 0x100451918–0x100451b3c in the original iOS binary.
test.each(cases)('native turn damping with $name',({contact,rearContact,forwardZ,center,expected})=>{
 const forwardY=forwardZ===0?1:.9210609793663025;
 const result=dampMotorcycleTurn({angular:vec(-.068,.04,.023),right:vec(1,0,0),forward:vec(0,forwardY,forwardZ),
  up:vec(0,-forwardZ,forwardY),centerOfMass:center,compression:contact,rearContact,turnMass:f(161.7),timeStep:f(50/60),
  wheelie:f(.5735764503479004),stoppie:f(-.6427876353263855),skill:.5});
 [result.x,result.y,result.z].forEach((value,i)=>expect(value).toBeCloseTo(expected[i],7));
});
