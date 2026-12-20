import {Vector3} from 'three';
import type {EntityPointLight} from './nativeEntityLights';

const f=Math.fround;
const MAX_POINT_LIGHTS=32;
export const MAX_ENTITY_LIGHTS=3;
type Point=Readonly<{x:number;y:number;z:number}>;

export function nativeExtraLightState(){
 return {
  count:{value:0},
  directions:{value:Array.from({length:MAX_ENTITY_LIGHTS},()=>new Vector3())},
  colors:{value:Array.from({length:MAX_ENTITY_LIGHTS},()=>new Vector3())},
  strengths:new Float32Array(MAX_ENTITY_LIGHTS),
 };
}
export type NativeExtraLightState=ReturnType<typeof nativeExtraLightState>;

/** iOS SetLightColoursForPedsCarsAndObjects (0x10039db04) applies the indoor minimum
 * after contact lighting. The timecycle colours used for everything else stay intact. */
export function nativeEntityAmbientChannel(channel:number,multiplier:number,area:number){
 if(area===0)return channel*multiplier;
 return Math.max(f(.2),f(f(channel)*f(multiplier)));
}

/** The iOS frame pool, followed by the per-entity extra directional slots. Point
 * sources are in native axes. Drawn entities and shader normals use renderer axes. */
export class NativePointLights{
 private readonly lights:EntityPointLight[]=[];
 private readonly fades=new Float32Array(MAX_POINT_LIGHTS);
 private limit=2;
 private currentArea=0;
 get count(){return this.lights.length;}
 get area(){return this.currentArea;}

 reset(area:number){
  this.lights.length=0;
  this.currentArea=area;
  this.limit=area===0?2:3;
 }

 /** CPointLights::AddLight at 0x100383850. The camera ramp applies before entity selection. */
 addLights(lights:readonly EntityPointLight[],camera:readonly [number,number,number]){
  for(const light of lights){
   if(this.count===MAX_POINT_LIGHTS)break;
   this.addLight(light,camera);
  }
 }

 addLight(light:EntityPointLight,camera:readonly [number,number,number]){
  const index=this.count;
  if(index===MAX_POINT_LIGHTS)return;
  const range=f(light.radius+15);
  const dx=f(light.position[0]-camera[0]),dy=f(light.position[1]-camera[1]);
  if(Math.abs(dx)>=range||Math.abs(dy)>=range)return;
  const dz=f(light.position[2]-camera[2]);
  const distance=lightDistance(dx,dy,dz);
  if(distance>=range)return;
  this.fades[index]=distance<f(range*.75)?1:f(1-f(f(f(distance/range)-.75)*4));
  this.lights.push(light);
 }

 /** GenerateLightsAffectingObject at 0x100383978 uses square falloff in iOS.
  * AddAnExtraDirectionalLight at 0x10039d8b0 replaces the weakest RGB peak. Returns the normal-lighting factor. */
 sample(position:Point,out:NativeExtraLightState,owner?:object){
  let count=0,darkening=1;
  for(let i=0;i<this.lights.length;i++){
   const light=this.lights[i],{position:source,radius,color}=light;
   const dx=f(source[0]-position.x),dy=f(source[1]+position.z),dz=f(source[2]-position.y);
   if(Math.abs(dx)>=radius||Math.abs(dy)>=radius||Math.abs(dz)>=radius)continue;
   const distance=lightDistance(dx,dy,dz);
   if(distance>=radius)continue;
   const ratio=f(distance/radius);
   if(light.kind==='dark'){darkening=f(darkening*ratio);continue;}
   if(distance===0)continue;
   const falloff=f(1-ratio),fade=this.fades[i];
   let intensity=f(falloff*falloff),inv=0;
   if(light.kind==='spot'&&(!light.owner||light.owner!==owner)){
    inv=f(1/distance);
    const [x,y,z]=light.direction;
    const nx=f(dx*inv),ny=f(dy*inv),nz=f(dz*inv);
    const dot=f(f(f(nx*x)+f(ny*y))+f(nz*z));
    intensity=f(intensity*Math.max(0,f(2*f(-.5-dot))));
   }
   const red=f(intensity*f(color[0]*fade)),green=f(intensity*f(color[1]*fade)),blue=f(intensity*f(color[2]*fade));
   const strength=Math.max(red,green,blue);
   if(!(strength>0))continue;
   let slot=count;
   if(count===this.limit){
    slot=-1;
    let weakest=strength;
    for(let j=0;j<count;j++){
     if(out.strengths[j]<weakest){weakest=out.strengths[j];slot=j;}
    }
    if(slot<0)continue;
   }else count++;
   inv||=f(1/distance);
   out.directions.value[slot].set(f(dx*inv),f(dz*inv),-f(dy*inv));
   out.colors.value[slot].set(red,green,blue);
   out.strengths[slot]=strength;
  }
  out.count.value=count;
  return darkening;
 }
}

function lightDistance(x:number,y:number,z:number){
 return f(Math.sqrt(f(f(f(x*x)+f(y*y))+f(z*z))));
}
