import {PED_ATTRACTOR} from '../assets/twoDEffect';

const DANCERS=new Set('bfyri bmyri bmyst hfyri hmyri ofyst omost omyri omyst wfyri wfyst wmyri wmyst'.split(' '));
const BAR_AND_CASINO_EXCLUSIONS=new Set('wmycon hmogar wmymech sbfyst wmysgrd swmyhp1 swmyhp2 swmotr1 sbmotr2 swmotr2 sbmytr3 swmotr3 sbmyst wmyconb somyst sbfost sofost sofyst somost swmotr5 swfost swfyst swmost swmotr4'.split(' '));
const STRIP_WORKERS=new Set('vwfyst1 vbfyst2 vhfyst3 sbfystr swfystr'.split(' '));

/** CPopulation::PedMICanBeCreatedAtThisAttractor, with blank and NONE DFF names representing unnamed effects. */
export function attractorAllowsModel(scriptName:string,model:string,pedType:string|undefined){
 const name=scriptName.toUpperCase(),type=pedType?.toUpperCase(),id=model.toLowerCase();
 if(!name||name==='NONE')return type!=='COP';
 if(name==='COPSIT'||name==='COPLOOK'||name==='BROWSE')return type==='COP';
 if(type==='COP')return false;
 switch(name){
  case 'DANCER':return DANCERS.has(id);
  case 'BARGUY':case 'PEDROUL':case 'PEDCARD':case 'PEDSLOT':return !BAR_AND_CASINO_EXCLUSIONS.has(id);
  case 'STRIPW':return STRIP_WORKERS.has(id);
  case 'STRIPM':return type==='CIVFEMALE';
  default:return false;
 }
}

/** CPedAttractor (gta-reversed ead3051): a placed 2dfx ped attractor with its queue. ATMs and bus stops take five
 * peds, everything else one; slot `i` stands `spacing` units back along the queue direction (with a random jitter
 * of ±deltaPos on the plane and ±deltaHeading on the heading for the peds behind the head), the head faces the
 * use direction and the others the queue direction. When a ped leaves, those behind shuffle one slot up, each
 * after 2 s per slot (BroadcastDeparture). */
export interface AttractorParams {maxPeds:number;spacing:number;arriveRange:number;deltaPos:number;deltaHeading:number}
export function attractorParams(type:number):AttractorParams{
 // The CPedAttractor subclasses' constructor arguments (Attractors/Ped*Attractor.h).
 switch(type){
  case PED_ATTRACTOR.atm:return {maxPeds:5,spacing:1,arriveRange:0.2,deltaPos:0.1,deltaHeading:0.1};
  case PED_ATTRACTOR.stop:return {maxPeds:5,spacing:1,arriveRange:0.2,deltaPos:0.1,deltaHeading:0.1};
  case PED_ATTRACTOR.shelter:return {maxPeds:5,spacing:1,arriveRange:0.5,deltaPos:0.1,deltaHeading:0.1};
  default:return {maxPeds:1,spacing:1,arriveRange:0.125,deltaPos:0.1,deltaHeading:0.1};
 }
}
export interface AttractorEffect {
 key:string;type:number;
 objectOwner?:{readonly broken:boolean};
 /** Native world space: position and unit directions (CPedAttractorManager::ComputeEffect*). */
 position:readonly [number,number,number];queueDir:readonly [number,number,number];useDir:readonly [number,number,number];forwardDir:readonly [number,number,number];
}
type Point={x:number;y:number;z:number};
export type ScriptedAttractorScan=Point&{queueX:number;queueY:number;pedTypes:readonly number[]};
export interface ScriptedAttractorCandidate{
 pedType:number;model:number|undefined;position:Point;heading:number;health:number;
}
/** CAttractorScanner's timer starts on each pedestrian's first update. While TASK_COMPLEX_USE_EFFECT is active,
 * each update pushes the next check three seconds out (iOS 0x100354d00–0x100354da8). */
export class NativeAttractorScanTimer{
 private nextAt?:number;
 due(nowMs:number,usingEffect:boolean){
  const due=!usingEffect&&this.nextAt!==undefined&&nowMs>=this.nextAt;
  if(usingEffect||due||this.nextAt===undefined)this.nextAt=nowMs+(usingEffect?3000:1500);
  return due;
 }
}
/** CAttractorScanner (iOS 0x100354cac) uses a 15-unit 3D radius for scripted effects. The approach must be
 * on the queue direction's side, with a normalized horizontal dot product greater than .25 (0x100332048). */
export function scriptedAttractorDistance(point:Point,effect:Point,queueX:number,queueY:number){
 const x=point.x-effect.x,y=point.y-effect.y,z=point.z-effect.z;
 const planarSquared=x*x+y*y,distanceSquared=planarSquared+z*z;
 if(distanceSquared<15*15&&queueX*x+queueY*y>.25*Math.sqrt(planarSquared))return distanceSquared;
}
/** CGeneral::GetRadianAngleBetweenPoints(dir.x, dir.y, 0, 0) as the browser heading (0 faces +z, i.e. native -y). */
export function attractorHeading(dir:readonly [number,number,number]){return Math.atan2(dir[0],-dir[1]);}
let shelterDisplacements:readonly (readonly [number,number])[]|undefined;
function shelterSpots(random:()=>number){
 const spots:[number,number][]=[];
 for(let attempt=0;attempt<128&&spots.length<5;attempt++){
  const angle=random()*2*Math.PI,radius=random()*2,x=Math.cos(angle)*radius,y=Math.sin(angle)*radius;
  if(spots.every(([px,py])=>(x-px)**2+(y-py)**2>=1))spots.push([x,y]);
 }
 return spots.length===5?spots:Array.from({length:5},(_,i):[number,number]=>[2*Math.cos(i*2*Math.PI/5),2*Math.sin(i*2*Math.PI/5)]);
}
export class AttractorQueue {
 readonly params:AttractorParams;
 /** Arrived peds in queue order, then approaching peds. Shelters track spots separately. */
 readonly peds:number[]=[];
 private arrivedCount=0;
 private readonly shelterSlots=new Map<number,number>();
 constructor(readonly effect:AttractorEffect,private random:()=>number=Math.random){this.params=attractorParams(effect.type);}
 get hasEmptySlot(){return this.peds.length<this.params.maxPeds;}
 get queueSize(){return this.effect.type===PED_ATTRACTOR.shelter?this.peds.length:this.arrivedCount;}
 nextSlot(){
  if(this.effect.type!==PED_ATTRACTOR.shelter)return this.arrivedCount;
  const used=new Set(this.shelterSlots.values());
  for(let slot=0;slot<this.params.maxPeds;slot++)if(!used.has(slot))return slot;
  return -1;
 }
 slotOf(ped:number){
  if(this.effect.type===PED_ATTRACTOR.shelter)return this.shelterSlots.get(ped)??-1;
  const index=this.peds.indexOf(ped);
  return Math.min(index,this.arrivedCount);
 }
 /** CPedAttractor::ComputeAttractPos in native space: slot `i` sits `spacing × i` back along the queue direction,
  * jittered for every slot but the head. */
 slotPosition(slot:number):[number,number,number]{
  const e=this.effect,s=this.params.spacing*slot;
  if(e.type===PED_ATTRACTOR.shelter){
   // The five separated rain spots are shared by all shelters.
   const [x,y]=(shelterDisplacements??=shelterSpots(this.random))[slot];
   return [e.position[0]+x,e.position[1]+y,e.position[2]];
  }
  const pos:[number,number,number]=[e.position[0]-s*e.queueDir[0],e.position[1]-s*e.queueDir[1],e.position[2]-s*e.queueDir[2]];
  if(slot){pos[0]+=this.delta(this.params.deltaPos);pos[1]+=this.delta(this.params.deltaPos);}
  return pos;
 }
 /** IsAtHeadOfQueue: slot 0, or any slot for a shelter, whose peds all shelter at once. */
 atHead(slot:number){return slot===0||this.effect.type===PED_ATTRACTOR.shelter;}
 /** CPedAttractor::ComputeAttractHeading: the head faces m_UseDir, the queue the queue direction; a shelter
  * (CPedShelterAttractor's override) faces each ped any way at all. */
 slotHeading(slot:number){
  const e=this.effect;
  if(e.type===PED_ATTRACTOR.shelter)return this.random()*2*Math.PI;
  return slot?attractorHeading(e.queueDir)+this.delta(this.params.deltaHeading):attractorHeading(e.useDir);
 }
 /** CPedAttractor::RegisterPed: approaches target the slot after the last arrival. */
 register(ped:number){
  if(this.peds.includes(ped)||!this.hasEmptySlot)return -1;
  const slot=this.nextSlot();
  if(this.effect.type===PED_ATTRACTOR.shelter)this.shelterSlots.set(ped,slot);
  this.peds.push(ped);return slot;
 }
 /** CPedAttractor::BroadcastArrival: the first to reach the slot gets it. */
 arrive(ped:number){
  if(this.effect.type===PED_ATTRACTOR.shelter)return [];
  const index=this.peds.indexOf(ped);
  if(index<this.arrivedCount)return [];
  this.peds.splice(index,1);
  this.peds.splice(this.arrivedCount++,0,ped);
  return this.redirectApproaches();
 }
 private redirectApproaches(){
  return this.peds.slice(this.arrivedCount).map(ped=>({ped,slot:this.arrivedCount,delaySeconds:0}));
 }
 /** BroadcastArrival and the shelter's BroadcastDeparture both redirect approaching peds to the arrived count. */
 redirectShelterApproaches(isSheltered:(ped:number)=>boolean){
  const approaching=this.peds.filter(id=>!isSheltered(id)),slot=this.peds.length-approaching.length;
  return approaching.map(ped=>{
   this.shelterSlots.set(ped,slot);
   return {ped,slot,delaySeconds:0};
  });
 }
 /** CPedAttractor::BroadcastDeparture: the ped leaves and everyone behind moves up a slot, each standing 2 s for every
  * place it had (CTaskSimpleStandStill{2000 × i} for its old index i) before it walks up. */
 depart(ped:number,isSheltered?:(ped:number)=>boolean):{ped:number;slot:number;delaySeconds:number}[]{
  const idx=this.peds.indexOf(ped);if(idx<0)return [];
  this.peds.splice(idx,1);
  if(this.effect.type===PED_ATTRACTOR.shelter){
   this.shelterSlots.delete(ped);
   return isSheltered?.(ped)?this.redirectShelterApproaches(isSheltered):[];
  }
  if(idx>=this.arrivedCount)return [];
  this.arrivedCount--;
  return [...this.peds.slice(idx,this.arrivedCount).map((id,k)=>({ped:id,slot:idx+k,delaySeconds:2*(idx+k+1)})),...this.redirectApproaches()];
 }
 private delta(range:number){return (this.random()*2-1)*range;}
}
