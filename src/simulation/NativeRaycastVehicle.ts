import {VEHICLE_COLLISION_GROUPS} from './solverGroups';
import type RAPIER from '@dimforge/rapier3d-compat';
import type {Vec3} from '../core/math';
import {requireAsset} from '../assets/binary';
import type {prepareHandling} from './nativeHandling';
import {NativeVehicleForces,type NativeVehiclePlayerInput} from './NativeVehicleForces';
import {createNativeWheelRays} from './nativeWheelRays';
import {sampleNativeWheelGeometry} from './nativeWheelContact';
import {sampleNativeChassis,sampleNativeForwardSpeed} from './nativeChassis';
import {sampleNativeSuspensionWheels} from './nativeSuspensionContacts';
import {sampleNativeWheelFallbacks} from './nativeWheelFallback';
import {NATIVE_CAR_WHEELS,type CarWheel,type WheelValues} from './nativeDriveContacts';
import {sampleNativeSuspensionHitFraction,type NativeSuspensionLine,type NativeSuspensionGroundState} from './nativeSuspension';
import {HOVER_WATER_SURFACE,type HoverWheelContact,type HoverWheelLine} from './nativeHoverSuspension';
import type {SuspensionFrameWheel} from './nativeSuspensionFrame';
import type {WheelSurfaceInput} from './nativeWheelParameters';
import type {WheelSourceLookup} from './nativeWheelSurface';
type RoadSurfaceMotion={normal:Vec3;groundSpeed:Vec3};
type RoadWheelContact=RoadSurfaceMotion&{point:Vec3;surface?:{material:number}};
const STILL_SURFACE={x:0,y:0,z:0};
export interface NativeResolvedRoadWheel {
  ground:Omit<NativeSuspensionGroundState,'timeStep'|'forwardSpeed'|'handlingFlags'>;
  suspension:Pick<SuspensionFrameWheel,'forceLevel'|'bias'|'damping'>;
  surface:WheelSurfaceInput;
  fallback?:RoadSurfaceMotion;
}
export interface NativeRaycastPlayerInput extends Omit<NativeVehiclePlayerInput,'suspension'|'tires'|'fallback'> {
  suspension:Omit<NativeVehiclePlayerInput['suspension'],'wheels'|'timeStep'>;
  tires:Omit<NativeVehiclePlayerInput['tires'],'compression'|'timeStep'|'wheelParameters'>&{wheelParameters:Omit<NativeVehiclePlayerInput['tires']['wheelParameters'],'surfaces'>};
  resolveWheel:(wheel:CarWheel,contact:RoadWheelContact|undefined,material?:number)=>NativeResolvedRoadWheel;
}
/** One native vehicle update after broad-phase refresh, before world integration.
 * The world scheduler steps all vehicles and then advances Rapier once. */
export class NativeRaycastVehicle {
  private rays:ReturnType<typeof createNativeWheelRays>;
  private forces:NativeVehicleForces;
  private lines:Record<CarWheel,NativeSuspensionLine>;
  private flags:number;
  private planeSurfaces:Partial<Record<CarWheel,RoadSurfaceMotion>>={};
  private disposed=false;
  constructor(private world:RAPIER.World,private body:RAPIER.RigidBody,handling:ReturnType<typeof prepareHandling>,lines:Record<CarWheel,NativeSuspensionLine>){
    this.lines=structuredClone(lines);this.flags=handling.values.handlingFlags;
    this.forces=new NativeVehicleForces(body,handling);this.rays=createNativeWheelRays(world,body,this.lines);
  }
  snapshot(){return this.forces.snapshot();}
  /** CAutomobile::NitrousControl and the fitting's state. */
  nitrousControl(...args:Parameters<NativeVehicleForces['nitrousControl']>){this.forces.nitrousControl(...args);}
  fitEndlessNitro(){this.forces.fitEndlessNitro();}
  get nitro(){return {installed:this.forces.nitroInstalled,burning:this.forces.nitroBurning,boosts:this.forces.nitroBoosts};}
  /** Moves one suspension line, as HydraulicControl rewrites the col line, m_aSuspensionSpringLength and
   * m_aSuspensionLineLength: the line starts at `startZ` and runs `lineLength` down, the spring `springLength` of it. */
  setSuspensionLine(wheel:CarWheel,startZ:number,springLength:number,lineLength:number){
   const l=this.lines[wheel],f=Math.fround;l.start.z=f(startZ);l.end.z=f(startZ-lineLength);l.springLength=f(springLength);l.lineLength=f(lineLength);
   const c=this.rays.controller,i=this.rays.indices[wheel];
   c.setWheelChassisConnectionPointCs(i,{x:l.start.x,y:l.start.z,z:-l.start.y});c.setWheelSuspensionRestLength(i,l.springLength);c.setWheelMaxSuspensionTravel(i,l.springLength);
  }
  /** Each wheel's collision line in native world space (start at the upper mount, end below the wheel). */
  private wheelLinesWorld(origin:Vec3,{right,forward,direction}:ReturnType<typeof sampleNativeChassis>){
    const f=Math.fround;
    const toWorld=({x,y,z}:Vec3)=>{
      // CMatrix::TransformPoint (iOS 0x1002cb450). The chassis direction points down.
      const project=(r:number,a:number,d:number,t:number)=>f(f(t)+f(f(f(r*x)+f(a*y))-f(d*z)));
      return {x:project(right.x,forward.x,direction.x,origin.x),
        y:project(right.y,forward.y,direction.y,-origin.z),
        z:project(right.z,forward.z,direction.z,origin.y)};
    };
    const out={} as Record<CarWheel,HoverWheelLine>;
    for(const wheel of NATIVE_CAR_WHEELS)out[wheel]={start:toWorld(this.lines[wheel].start),end:toWorld(this.lines[wheel].end)};
    return out;
  }
  stepPlayer(seconds:number,input:NativeRaycastPlayerInput,alreadySkidding:boolean,options:{sources?:WheelSourceLookup;filter?:(collider:RAPIER.Collider)=>boolean;ghostRoadHeight?:number;hover?:(line:HoverWheelLine,groundContactZ:number|undefined)=>HoverWheelContact|undefined}={}){
    requireAsset(!this.disposed,'Native raycast vehicle is disposed.');
    requireAsset(Number.isFinite(seconds)&&seconds>0&&seconds<=.06&&Math.abs(seconds-this.world.timestep)<1e-8,'Native vehicle timestep must match the world and be within 60 ms.');
    const timeStep=Math.fround(seconds*50),c=this.rays.controller;
    const ghostRoad=options.ghostRoadHeight;
    if(ghostRoad===undefined)c.updateVehicle(seconds,undefined,VEHICLE_COLLISION_GROUPS,collider=>collider.parent()?.handle!==this.body.handle&&(options.filter?.(collider)??true));
    const hover=ghostRoad===undefined?options.hover:undefined;
    const planeChassis=hover||ghostRoad!==undefined?sampleNativeChassis(this.body):undefined;
    const forwardSpeed=planeChassis?.forwardSpeed??sampleNativeForwardSpeed(this.body);
    const ground={} as Record<CarWheel,NativeSuspensionGroundState>,parameters={} as Record<CarWheel,NativeResolvedRoadWheel['suspension']>,surfaces={} as Record<CarWheel,WheelSurfaceInput>;
    const fallbackSurfaces:Partial<Record<CarWheel,RoadSurfaceMotion>>={};
    const contacts={} as Record<CarWheel,ReturnType<typeof sampleNativeWheelGeometry>>;
    const origin=hover?this.body.translation():undefined,worldLines=origin&&planeChassis?this.wheelLinesWorld(origin,planeChassis):undefined;
    const hitFractions:Partial<WheelValues>|undefined=hover?{}:undefined;
    let plane:Partial<Record<CarWheel,HoverWheelContact>>|undefined;
    if(ghostRoad!==undefined&&planeChassis){
      // STATUS_GHOST's wheel collision lines against a level tarmac plane (CPhysical::ProcessCollision).
      const height=ghostRoad-this.body.translation().y,{forward,right}=planeChassis,normal={x:0,y:0,z:1};
      plane={};
      for(const wheel of NATIVE_CAR_WHEELS){
        const line=this.lines[wheel],{x,y,z}=line.start;
        const fraction=Math.min(1,Math.max(0,(z-height)/line.lineLength));
        plane[wheel]={fraction,point:{x:x*right.x+y*forward.x,y:x*right.y+y*forward.y,z:z-fraction*line.lineLength},normal};
      }
    }
    for(const wheel of NATIVE_CAR_WHEELS){
      const index=this.rays.indices[wheel];
      let water:RoadWheelContact|undefined;
      if(hover&&worldLines&&origin&&hitFractions){
        const fraction=sampleNativeSuspensionHitFraction(c,index,this.lines[wheel]);
        hitFractions[wheel]=fraction;
        const groundContactZ=fraction<1?c.wheelContactPoint(index)?.y:undefined;
        const surface=hover(worldLines[wheel],groundContactZ);
        if(surface){
          const {x,y,z}=surface.point;
          const point={x:x-origin.x,y:y+origin.z,z:z-origin.y};
          (plane??={})[wheel]={...surface,point};
          water={point,normal:surface.normal,groundSpeed:STILL_SURFACE};
        }
      }
      const contact=ghostRoad===undefined&&!water?sampleNativeWheelGeometry(c,index,options.sources):undefined;
      contacts[wheel]=contact;
      const roadContact=water??contact,material=water?HOVER_WATER_SURFACE:ghostRoad===undefined?undefined:1;
      const resolved=input.resolveWheel(wheel,roadContact,material);
      // The resolver may reuse its objects across wheels. Copy the fields before the next call.
      ground[wheel]={...resolved.ground,timeStep,forwardSpeed,handlingFlags:this.flags};
      parameters[wheel]={...resolved.suspension};surfaces[wheel]={...resolved.surface};
      const planeSurface=roadContact?undefined:this.planeSurfaces[wheel];
      if(planeSurface)fallbackSurfaces[wheel]=planeSurface;
      else if(resolved.fallback)fallbackSurfaces[wheel]={normal:{...resolved.fallback.normal},groundSpeed:{...resolved.fallback.groundSpeed}};
    }
    // Tire materials and suspension use the same refreshed ground geometry for this step.
    const sampled=sampleNativeSuspensionWheels(c,this.rays.indices,this.lines,ground,parameters,options.sources,plane,contacts,hitFractions);
    // Capture after the wheel resolver has run. Pedals, fallback points and forces then share that body state.
    const forceChassis=sampleNativeChassis(this.body);
    const result=this.forces.stepPlayer({...input,suspension:{...input.suspension,timeStep,wheels:sampled.wheels},
      tires:{...input.tires,timeStep,compression:sampled.compression,wheelParameters:{...input.tires.wheelParameters,surfaces}},
      fallback:sampleNativeWheelFallbacks(this.body,this.lines,fallbackSurfaces,forceChassis)},alreadySkidding,forceChassis);
    // Ghost roads and hover planes can refresh the wheel counters before a Rapier ray ever hits.
    // Retain their surface motion until a real hit replaces it.
    for(const wheel of NATIVE_CAR_WHEELS){
      const contact=sampled.wheels[wheel];
      if(plane?.[wheel]&&contact){
        this.planeSurfaces[wheel]={normal:{...contact.normal},groundSpeed:{...contact.groundSpeed}};
      }else if(sampled.geometry[wheel]&&this.planeSurfaces[wheel])delete this.planeSurfaces[wheel];
    }
    return {...result,sampled};
  }
  dispose(){if(!this.disposed){this.disposed=true;this.rays.dispose();}}
}
