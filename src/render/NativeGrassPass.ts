import {matrixFromNative} from '../core/nativeArrays';
import {Box3,BufferAttribute,Frustum,BufferGeometry,DynamicDrawUsage,Group,InstancedMesh,Matrix4,MeshBasicMaterial} from 'three';
import {requireAsset} from '../assets/binary';
import {TexturePool} from '../assets/TexturePool';
import {bindNativeGrassCover,type NativeGrassAssets} from '../assets/nativeGrassAssets';
import type {ModelTexture} from '../assets/modelTextures';
import type {AllocatedPlantTriangle} from '../world/NativePlantPool';
import type {NativePlantSurface} from '../world/nativeVegetation';
import type {PlantPoint} from '../world/nativePlantTriangle';
import {nativeGrassBend,nativeGrassInstance,nativeGrassDrawColor,nativeGrassLitColor,nativeGrassDistance} from '../world/nativeGrassInstance';
import {nativeGrassMaterial} from './nativeGrassMaterial';
type Samples=readonly [number,number,number,number,number];
type Batch={mesh:InstancedMesh<BufferGeometry,MeshBasicMaterial>;texture:ModelTexture;samples:Samples[];instances:ReturnType<typeof nativeGrassInstance>[];wind:number;activeIndices:number[]};
export interface NativeGrassFrame {
 camera:PlantPoint;night:number;wind:number;quality:'low'|'medium'|'high'|'veryHigh';
 /** Camera planes in the same native Z-up space as the instance matrices. */
 frustum?:Frustum;
 visible:(triangle:AllocatedPlantTriangle)=>boolean;
}

/** Dedicated grass pass. Supplied allocations own seed lifetime; supplied
 * sampling owns the unresolved original PRNG contract. Coordinates are GTA Z-up. */
export class NativeGrassPass {
 readonly root=new Group();
 private readonly box=new Box3();
 private geometries=new Map<number,BufferGeometry>();
 private batches=new Map<AllocatedPlantTriangle,Map<number,Batch>>();
 private disposed=false;
 constructor(private readonly assets:NativeGrassAssets,private readonly surfaces:ReadonlyMap<number,NativePlantSurface>,private readonly sample:(triangle:AllocatedPlantTriangle,cover:number,index:number)=>Samples,private readonly textures=new TexturePool()){
  // Native Z-up to the scene's Y-up, fixed: computed once rather than every frame.
  this.root.name='native-grass';this.root.rotation.x=-Math.PI/2;this.root.updateMatrix();this.root.matrixAutoUpdate=false;
 }
 update(triangles:readonly AllocatedPlantTriangle[],frame:NativeGrassFrame){
  if(this.disposed)return;
  requireAsset(frame.camera.length===3&&frame.camera.every(n=>Number.isFinite(n)&&Math.abs(n)<=1e7)&&Number.isFinite(frame.night)&&frame.night>=0&&frame.night<=1&&Number.isFinite(Math.fround(frame.wind))&&['low','medium','high','veryHigh'].includes(frame.quality),'Invalid grass frame.');
  const retained=new Set(triangles);
  for(const [triangle,batches] of this.batches)if(!retained.has(triangle)){
   for(const batch of batches.values())this.release(batch);this.batches.delete(triangle);
  }
  for(const batches of this.batches.values())for(const batch of batches.values())batch.mesh.visible=false;
  if(frame.quality==='low')return;
  const far=frame.quality==='medium'?30:60,matrix=new Matrix4();let order=1;
  for(const triangle of triangles){
   const candidate=triangle.candidate;if(!candidate.createsPlants||!frame.visible(triangle))continue;
   const surface=this.surfaces.get(candidate.surface);requireAsset(!!surface,'Missing grass surface for rendering.');
   const distance=nativeGrassDistance(candidate.triangle.center,frame.camera);
   for(let coverIndex=0;coverIndex<3;coverIndex++){
    const cover=surface.covers[coverIndex],count=candidate.counts?.draw[coverIndex]??0;if(cover.model===65535||!count)continue;
    const color=nativeGrassDrawColor(nativeGrassLitColor(cover.color,candidate.lighting,frame.night),cover.intensity,distance,far);if(!color)continue;
    let batches=this.batches.get(triangle);if(!batches){batches=new Map();this.batches.set(triangle,batches);}
    let batch=batches.get(coverIndex);
    if(!batch){
     const bound=bindNativeGrassCover(this.assets,candidate.slot,cover,color);
     // Samplers may reuse a scratch tuple; own each draw's retained values.
     const samples=Array.from({length:count},(_,index)=>[...this.sample(triangle,coverIndex,index)] as unknown as Samples);
     // Validate samples before allocating GPU-facing resources.
     const instances=samples.map(sample=>nativeGrassInstance(candidate.triangle.vertices,cover,sample,frame.wind));
     let geometry=this.geometries.get(cover.model);
     if(!geometry){
      const source=bound.model.geometries[0];geometry=new BufferGeometry();
      geometry.setAttribute('position',new BufferAttribute(source.positions,3));geometry.setAttribute('uv',new BufferAttribute(source.uvs[0],2));geometry.setIndex(new BufferAttribute(source.indices,1));
      geometry.computeBoundingBox();
      this.geometries.set(cover.model,geometry);
     }
     const texture=bound.textures[0],material=nativeGrassMaterial(this.textures.acquire(texture));
     const mesh=new InstancedMesh(geometry,material,count);mesh.matrixAutoUpdate=false;mesh.frustumCulled=false;mesh.instanceMatrix.setUsage(DynamicDrawUsage);
     // The static scene may already have propagated the root's Z-up rotation
     // before this batch was streamed in. Inherit it on the first draw.
     mesh.matrixWorldNeedsUpdate=true;
     batch={mesh,texture,samples,instances,wind:frame.wind,activeIndices:[]};batches.set(coverIndex,batch);this.root.add(mesh);
    }
    const {mesh}=batch;mesh.visible=true;mesh.renderOrder=order++;mesh.material.color.setRGB(color[0]/255,color[1]/255,color[2]/255);mesh.material.opacity=color[3]/255;
    // Placement and scale belong to the allocation, not the camera frame.
    // Preserve native draw order while compacting only near-visible instances.
    const windChanged=batch.wind!==frame.wind;
    let written=0,upload=false;
    for(let index=0;index<batch.instances.length;index++){
     const instance=batch.instances[index];let matrixChanged=false;
     if(windChanged){
      const bend=nativeGrassBend(cover,batch.samples[index][4],frame.wind);
      matrixChanged=!Object.is(instance.bend,bend);
      instance.bend=bend;instance.matrix[8]=bend;instance.matrix[9]=bend;
     }
     if(nativeGrassDistance(instance.position,frame.camera)<1)continue;
     // A ground triangle can straddle the camera while all of its plants
     // are behind it. Include the full sheared model, even at the edge.
     if(frame.frustum){
      // nativeGrassInstance has only scale, translation and a Z shear
      // shared by X and Y. Transform each interval, avoiding eight vertex
      // transforms and a matrix copy per plant on a stationary frame.
      const {min,max}=mesh.geometry.boundingBox!,m=instance.matrix;
      const x1=min.x*m[0],x2=max.x*m[0],y1=min.y*m[5],y2=max.y*m[5];
      const z1=min.z*m[10],z2=max.z*m[10],a=min.z*m[8],b=max.z*m[8];
      const low=Math.min(a,b)-.025,high=Math.max(a,b)+.025;
      this.box.min.set(m[12]+Math.min(x1,x2)+low,m[13]+Math.min(y1,y2)+low,m[14]+Math.min(z1,z2)-.025);
      this.box.max.set(m[12]+Math.max(x1,x2)+high,m[13]+Math.max(y1,y2)+high,m[14]+Math.max(z1,z2)+.025);
      if(!frame.frustum.intersectsBox(this.box))continue;
     }
     if(matrixChanged||batch.activeIndices[written]!==index){
      mesh.setMatrixAt(written,matrixFromNative(matrix,instance.matrix));upload=true;
     }
     batch.activeIndices[written++]=index;
    }
    batch.wind=frame.wind;batch.activeIndices.length=written;mesh.count=written;
    if(frame.frustum&&!written)mesh.visible=false;
    if(upload)mesh.instanceMatrix.needsUpdate=true;
   }
  }
 }
 private release(batch:Batch){batch.mesh.removeFromParent();batch.mesh.dispose();batch.mesh.material.dispose();this.textures.release(batch.texture);}
 dispose(){
  if(this.disposed)return;this.disposed=true;
  for(const batches of this.batches.values())for(const batch of batches.values())this.release(batch);
  for(const geometry of this.geometries.values())geometry.dispose();
  this.batches.clear();this.geometries.clear();this.root.removeFromParent();this.root.clear();
 }
}
