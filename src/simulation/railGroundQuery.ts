import RAPIER from '@dimforge/rapier3d-compat';
import {Vector3} from 'three';
import type {RailGroundProbe,RailGroundSample} from '../vehicle/nativeRailPlacement';
import type {InstalledCollisionSource} from './nativeScene';
import {nativeCollisionSurface} from './nativeWheelSurface';
import {DEFAULT_COLLISION_LIGHT} from '../assets/collisionLighting';
import type {TrainNode} from './nativeTrainTracks';

export type RailGroundSources = Pick<ReadonlyMap<number,InstalledCollisionSource>,'get'>;

export interface RailGroundPolygon {
  collider:RAPIER.Collider;
  source:InstalledCollisionSource;
  origin:Vector3;
  ab:Vector3;
  ac:Vector3;
  inverseArea:number;
}

export type RailGroundContact = RailGroundSample<RailGroundPolygon>;

/** Building-only vertical probes. Traffic axles reuse their triangles and train nodes cache successful light reads. */
export class RailGroundQuery implements RailGroundProbe<RailGroundPolygon> {
  private readonly ray=new RAPIER.Ray({x:0,y:0,z:0},{x:0,y:-1,z:0});
  private readonly trainLights=new WeakMap<TrainNode,number>();
  private readonly missingTrainLights=new Set<TrainNode>();
  private readonly isBuilding=(collider:RAPIER.Collider)=>{
    const kind=this.sources?.get(collider.handle)?.entityKind;
    return kind==='building'||kind==='unknown';
  };
  sources?:RailGroundSources;

  constructor(private readonly physics:RAPIER.World){}

  cached(sample:RailGroundContact,x:number,y:number,top:number,bottom:number){
    const polygon=sample.polygon;
    if(!polygon)return;
    const {collider,source,origin,ab,ac,inverseArea}=polygon;
    if(this.sources?.get(collider.handle)!==source||(source.entityKind!=='building'&&source.entityKind!=='unknown')||
       !collider.isEnabled()||collider.parent()?.isEnabled()===false){
      sample.polygon=undefined;return;
    }
    const localX=x-origin.x,localZ=-y-origin.z;
    const b=(localX*ac.z-localZ*ac.x)*inverseArea;
    const c=(ab.x*localZ-ab.z*localX)*inverseArea;
    const height=Math.fround(origin.y+b*ab.y+c*ac.y);
    if(b>=0&&c>=0&&b+c<=1&&height>=bottom&&height<=top)return height;
    sample.polygon=undefined;
  }

  world(sample:RailGroundContact,x:number,y:number,top:number,bottom:number){
    const hit=this.cast(x,y,top,bottom);
    if(!hit)return;
    sample.polygon=this.hitPolygon(hit);
    return Math.fround(top-hit.timeOfImpact);
  }

  beginTrainLightingStep(sources?:RailGroundSources){
    this.sources=sources;
    this.missingTrainLights.clear();
  }

  /** iOS CTrain::ProcessControl (0x100472718). Retry misses next step because the collision can stream in. */
  readonly lightAtTrainNode=(node:TrainNode)=>{
    const cached=this.trainLights.get(node);
    if(cached!==undefined)return cached;
    if(!this.sources||this.missingTrainLights.has(node))return DEFAULT_COLLISION_LIGHT;
    const hit=this.cast(node.x,node.y,node.z+1,-1000);
    const source=hit&&this.sources.get(hit.collider.handle)?.source;
    const light=source&&hit?nativeCollisionSurface(source,hit)?.light:undefined;
    if(light===undefined){
      this.missingTrainLights.add(node);
      return DEFAULT_COLLISION_LIGHT;
    }
    this.trainLights.set(node,light);
    return light;
  };

  private cast(x:number,y:number,top:number,bottom:number){
    const origin=this.ray.origin;
    origin.x=x;origin.y=top;origin.z=-y;
    // Query source geometry only when the map is installed. Standalone physics scenes can supply fixed ground.
    return this.physics.castRayAndGetNormal(this.ray,top-bottom,false,
      RAPIER.QueryFilterFlags.ONLY_FIXED|RAPIER.QueryFilterFlags.EXCLUDE_SENSORS,undefined,undefined,undefined,
      this.sources?this.isBuilding:undefined);
  }

  private hitPolygon(hit:RAPIER.RayColliderIntersection):RailGroundPolygon|undefined{
    const source=this.sources?.get(hit.collider.handle);
    if(source?.source.kind!=='mesh')return;
    const index=nativeCollisionSurface(source.source,hit)?.faceIndex;
    if(index===undefined)return;
    const {positions,indices}=source.source.mesh;
    const a=indices[index*3]*3,b=indices[index*3+1]*3,c=indices[index*3+2]*3;
    const origin=new Vector3().fromArray(positions,a).applyMatrix4(source.matrix);
    const ab=new Vector3().fromArray(positions,b).applyMatrix4(source.matrix).sub(origin);
    const ac=new Vector3().fromArray(positions,c).applyMatrix4(source.matrix).sub(origin);
    const area=ab.x*ac.z-ab.z*ac.x;
    if(area!==0)return {collider:hit.collider,source,origin,ab,ac,inverseArea:1/area};
  }
}
