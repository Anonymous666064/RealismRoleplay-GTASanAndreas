import {AttachedBindMode,Group,SkinnedMesh,Sphere,Vector3} from 'three';

/** Maximum distance from each bone to a vertex it influences, in bind space.
 * Native meshes use positive, normalized skin weights. Their blended points
 * lie inside any sphere containing all the individual bone contributions. */
function bindSkin(mesh:SkinnedMesh){
 const {geometry,skeleton}=mesh;
 const {position,skinIndex,skinWeight}=geometry.attributes;
 if(mesh.bindMode!==AttachedBindMode||geometry.morphAttributes.position?.length)return;
 const radii=new Float64Array(skeleton.bones.length).fill(-1);
 const vertex=new Vector3(),local=new Vector3();
 for(let i=0;i<position.count;i++){
  vertex.fromBufferAttribute(position,i).applyMatrix4(mesh.bindMatrix);
  let total=0;
  for(let j=0;j<4;j++){
   const weight=skinWeight.getComponent(i,j);
   if(!weight)continue;
   const index=skinIndex.getComponent(i,j);
   if(weight<0||!skeleton.boneInverses[index])return;
   total+=weight;
   const d=local.copy(vertex).applyMatrix4(skeleton.boneInverses[index]).lengthSq();
   radii[index]=Math.max(radii[index],d);
  }
  if(Math.abs(total-1)>1e-6)return;
 }
 const bones=skeleton.bones.flatMap((bone,i)=>radii[i]>=0?[{bone,radius:Math.sqrt(radii[i])}]:[]);
 if(!bones.length)return;
 const bounds=new Sphere(),worldCenter=new Vector3();
 return ()=>{
  // The animation binding restores its infinite sorting proxy each sample.
  // Keep that proxy intact and preserve its center for transparent sorting.
  const proxy=mesh.boundingSphere;
  if(!proxy||proxy!==bounds&&proxy.radius!==Infinity)return;
  bounds.center.copy(proxy.center);
  worldCenter.copy(bounds.center).applyMatrix4(mesh.matrixWorld);
  let radius=0;
  for(const {bone,radius:rest} of bones){
   const m=bone.matrixWorld.elements;
   const x=m[12]-worldCenter.x,y=m[13]-worldCenter.y,z=m[14]-worldCenter.z;
   // The Frobenius norm bounds stretch even for sheared bone transforms.
   const stretch=Math.sqrt(m[0]**2+m[1]**2+m[2]**2+m[4]**2+m[5]**2+m[6]**2+m[8]**2+m[9]**2+m[10]**2);
   radius=Math.max(radius,Math.sqrt(x*x+y*y+z*z)+stretch*rest);
  }
  // Three transforms this sphere back to world space with the same scale.
  // Allow for float32 skinning near the edges of the map.
  const scale=mesh.matrixWorld.getMaxScaleOnAxis();
  bounds.radius=scale>0?(radius+.01)/scale:Infinity;
  mesh.boundingSphere=bounds;
  mesh.frustumCulled=Number.isFinite(bounds.radius);
 };
}

/** Wait for the whole skeleton, including bones later in traversal than the
 * mesh. Never change actor visibility, simulation, attachments or shadow logic. */
export class CharacterRoot extends Group {
 private readonly refresh:(()=>void)[]=[];
 bindPedestrian(mesh:SkinnedMesh){
  const update=bindSkin(mesh);
  if(update)this.refresh.push(update);
 }
 override updateMatrixWorld(force?:boolean){
  super.updateMatrixWorld(force);
  if(this.visible)for(const update of this.refresh)update();
 }
}
