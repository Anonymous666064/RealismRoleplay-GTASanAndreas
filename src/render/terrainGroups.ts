import {Box3,BufferGeometry,Camera,Frustum,Material,Matrix4,Mesh,Object3D,Vector3} from 'three';

// A single building or road can straddle the camera. Three tests its whole
// sphere once and submits every material slot, even for distant walls behind
// the player. The imported index spans never change after mergeAlikeSpans.
type Slot={slot:number;box:Box3};
const bounds=new WeakMap<BufferGeometry,Slot[]>();
function slotBounds(geometry:BufferGeometry){
 const cached=bounds.get(geometry);
 if(cached)return cached;
 const slots=new Map<number,Box3>(),position=geometry.attributes.position,index=geometry.index!;
 const point=new Vector3();
 for(const {materialIndex=0,start,count} of geometry.groups){
  let box=slots.get(materialIndex);
  if(!box)slots.set(materialIndex,box=new Box3());
  for(let i=start;i<start+count;i++)box.expandByPoint(point.fromBufferAttribute(position,index.getX(i)));
 }
 // Leave room for float rounding on the GPU at city coordinates.
 const list=Array.from(slots,([slot,box])=>({slot,box:box.expandByScalar(.025)}));
 bounds.set(geometry,list);
 return list;
}

const hidden=new Material();
hidden.visible=false;
type Swap={mesh?:Mesh;original?:Material[];filtered:Material[]};

/** Only the main camera's terrain draw. Static placements have baked world
 * matrices. Moving doors and props update theirs in sceneVisibility.move.
 * Neither placement visibility nor the shared materials are changed. */
export class TerrainGroups {
 private readonly view=new Matrix4();
 private readonly local=new Matrix4();
 private readonly frustum=new Frustum();
 private readonly swaps:Swap[]=[];
 private used=0;
 private camera?:Camera;

 private readonly visit=(object:Object3D)=>{
  if(!(object instanceof Mesh)||object.userData.nativeAtomic===undefined||
     !object.frustumCulled||!Array.isArray(object.material)||'isSkinnedMesh' in object||'isInstancedMesh' in object)return;
  const geometry=object.geometry;
  if(!geometry.index||!geometry.groups.length||geometry.morphAttributes.position)return;
  const materials=object.material;
  const camera=this.camera!;
  this.frustum.setFromProjectionMatrix(this.local.multiplyMatrices(this.view,object.matrixWorld),camera.coordinateSystem,camera.reversedDepth);
  let swap:Swap|undefined;
  for(const {slot,box} of slotBounds(geometry)){
   if(!materials[slot]?.visible||this.frustum.intersectsBox(box))continue;
   if(!swap){
    swap=this.swaps[this.used]??={filtered:[]};
    this.used++;
    swap.mesh=object;
    swap.original=materials;
    swap.filtered.length=materials.length;
    for(let i=0;i<materials.length;i++)swap.filtered[i]=materials[i];
    object.material=swap.filtered;
   }
   swap.filtered[slot]=hidden;
  }
 };

 draw(root:Object3D,camera:Camera,render:()=>void){
  this.camera=camera;
  this.view.multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse);
  try{
   root.traverseVisible(this.visit);
   render();
  }finally{
   // Fades, scorched copies and streamed replacements all own their
   // material arrays. Return them even if the graphics context fails.
   while(this.used){
    const swap=this.swaps[--this.used];
    swap.mesh!.material=swap.original!;
    swap.mesh=swap.original=undefined;
    swap.filtered.fill(hidden);
   }
   this.camera=undefined;
  }
 }
}
