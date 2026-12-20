import type {Matrix4} from 'three';
import type {ColModel} from '../assets/col';
import type {SurfaceInfoRecord} from '../assets/surfaceInfo';
import {requireAsset} from '../assets/binary';
import {nativePlantTriangle,type PlantPoint} from './nativePlantTriangle';
import {nativePlantCounts,nativeVegetationEligibility,type NativePlantSurface} from './nativeVegetation';

export type NativePlantCandidate=ReturnType<typeof nativePlantCollisionCandidates> extends Generator<infer T,unknown,unknown>?T:never;

/** One eligible entity's COL candidates, in native triangle order and GTA Z-up.
 * The caller owns entity selection, the 256-slot pool, seeds and phase scheduling.
 * Lazy iteration lets it stop when its pool is full without truncating metadata. */
export function* nativePlantCollisionCandidates(col:ColModel,matrix:Matrix4,camera:PlantPoint,info:ReadonlyMap<number,SurfaceInfoRecord>,plants:ReadonlyMap<number,NativePlantSurface>,phase?:number,allocated?:{has(index:number):boolean}){
 requireAsset(phase===undefined||Number.isInteger(phase)&&phase>-8&&phase<8,'Invalid plant triangle phase.');
 requireAsset(camera.length===3&&camera.every(n=>Number.isFinite(n)&&Math.abs(n)<=1e7),'Invalid plant camera position.');
 const m=matrix.elements.map(Math.fround),f=Math.fround;
 requireAsset(m.every(Number.isFinite)&&m[3]===0&&m[7]===0&&m[11]===0&&m[15]===1,'Plant transform must be finite and affine.');
 // Negative phases in the signed native cycle never match an unsigned COL triangle index.
 if(phase!==undefined&&phase<0)return;
 const transformAxis=(i:number,x:number,y:number,z:number)=>f(f(f(f(m[i]*x)+f(m[i+4]*y))+f(m[i+8]*z))+m[i+12]);
 const transform=(x:number,y:number,z:number):PlantPoint=>[transformAxis(0,x,y,z),transformAxis(1,x,y,z),transformAxis(2,x,y,z)];
 const {positions,indices,materials,lights}=col.mesh;
 const vertex=(corner:number):PlantPoint=>{
  const offset=indices[corner]*3;
  return transform(positions[offset],positions[offset+1],positions[offset+2]);
 };
 const ranges=col.flags&8?col.faceGroups:[{start:0,end:materials.length-1}];
 const step=phase===undefined?1:8;
 const groupOverlaps=(group:ColModel['faceGroups'][number])=>{
  // Native code transforms just the two stored corners and then recalculates
  // min/max. Preserve this rather than substituting an eight-corner AABB.
  const a=transform(...group.min),b=transform(...group.max);
  for(let axis=0;axis<3;axis++){
   const min=Math.min(a[axis],b[axis]),max=Math.max(a[axis],b[axis]);
   // CCollision::TestSphereBox is an axis-overlap test, not a closest-point
   // sphere/AABB distance test. Corner false positives are filtered later.
   if(f(f(camera[axis])+100)<min||f(f(camera[axis])-100)>max)return false;
  }
  return true;
 };
 for(const range of ranges){
  if('min' in range&&!groupOverlaps(range))continue;
  const {start,end}=range,first=phase===undefined?start:start+(phase-start%8+8)%8;
  for(let index=first;index<=end;index+=step){
   if(allocated?.has(index))continue;
   const surface=materials[index],flags=nativeVegetationEligibility(surface,info);
   if(!flags.plants&&!flags.objects)continue;
   const corner=index*3,triangle=nativePlantTriangle(vertex(corner),vertex(corner+1),vertex(corner+2));
   if(!triangle.near(camera))continue;
   const properties=plants.get(surface);
   requireAsset(!flags.plants||!!properties,`Missing grass properties for surface ${surface}.`);
   const counts=flags.plants?nativePlantCounts(triangle.area,properties!):undefined;
   const createsPlants=!!counts?.maximum.some(count=>count>0);
   if(!createsPlants&&!flags.objects)continue;
   yield {index,surface,lighting:lights[index],triangle,counts,createsPlants,createsObjects:flags.objects,slot:createsPlants?properties!.slot:3};
  }
 }
}
