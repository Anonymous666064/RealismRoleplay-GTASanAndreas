import {BufferAttribute,BufferGeometry,DoubleSide,Mesh,MeshBasicMaterial,NoBlending,type Object3D} from 'three';

/** Transparent vehicle materials draw first, then the hull depth masks and the water surface. */
export const WATER_SURFACE_RENDER_ORDER=1;
const BOAT_MASK_RENDER_ORDER=.9;

/** CBoat::Render (iOS 0x10045b7f8). Each cross-section is half-width, forward, up. */
const sections:Readonly<Partial<Record<number,readonly (readonly [number,number,number])[]>>>= {
 430:[[1.45,1.90,.96],[1.45,-3.75,.96]],
 446:[[1.222,2.004,1.409],[1.240,-1.367,.846]],
 452:[[1.15,3.61,1.03],[1.15,.06,1.03]],
 453:[[1.66,-4.48,.83],[1.90,2.83,1]],
 454:[[1.886,-2.347,.787],[1.886,-4.670,.842]],
 472:[[.663,3.565,.382],[1.087,.831,.381],[1.097,-2.977,.381]],
 473:[[.797,1.641,.573],[.865,-1.444,.509]],
 484:[[1.246,-1.373,.787],[1.023,-5.322,.787]],
 595:[[1,2.5,.3],[1,-5.4,.3]],
};
const activeGeometries=new Map<number,{geometry:BufferGeometry;users:number}>();
let material:MeshBasicMaterial|undefined;

/** Write only depth, using the same interpolated pose and visibility as the hull. */
export function attachBoatWaterDepth(root:Object3D,modelId:number){
 const rows=sections[modelId];
 if(!rows)return;
 let entry=activeGeometries.get(modelId);
 if(!entry){
  const positions=new Float32Array(rows.length*6),indices=new Uint16Array((rows.length-1)*6);
  rows.forEach(([width,forward,up],i)=>{
   positions.set([-width,up,-forward,width,up,-forward],i*6);
   if(i<rows.length-1){const a=i*2;indices.set([a,a+2,a+1,a+1,a+2,a+3],i*6);}
  });
  const geometry=new BufferGeometry();
  geometry.setAttribute('position',new BufferAttribute(positions,3));
  geometry.setIndex(new BufferAttribute(indices,1));
  entry={geometry,users:0};
  activeGeometries.set(modelId,entry);
 }
 entry.users++;
 material??=new MeshBasicMaterial({transparent:true,forceSinglePass:true,blending:NoBlending,side:DoubleSide,colorWrite:false,depthWrite:true,fog:false});
 const mesh=new Mesh(entry.geometry,material);
 mesh.name='Boat water depth mask';
 mesh.renderOrder=BOAT_MASK_RENDER_ORDER;
 mesh.matrixAutoUpdate=false;
 root.add(mesh);

 const owned=entry;
 let released=false;
 return {
  setVisible(visible:boolean){mesh.visible=visible;},
  dispose(){
   if(released)return;
   released=true;
   mesh.removeFromParent();
   if(--owned.users===0){
    owned.geometry.dispose();
    activeGeometries.delete(modelId);
   }
   if(!activeGeometries.size){
    material?.dispose();
    material=undefined;
   }
  },
 };
}
