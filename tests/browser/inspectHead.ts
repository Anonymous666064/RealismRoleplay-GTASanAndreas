import type {Page} from '@playwright/test';

// Sample the actual skinned mesh and face pixels, independently of the script keys.
export const inspectHead=(page:Page,scene=false)=>page.evaluate(scene=>{
  const view=(window as any).__game.render().nativeCharacter;
  let head:any;
  const root=scene?(window as any).__game.render().scene:view.owner.root;
  root.traverse((mesh:any)=>{
   if(!mesh.isSkinnedMesh||mesh.userData.nativeAtomic!==1)return;
   const mat=Array.isArray(mesh.material)?mesh.material[0]:mesh.material;
   if(mat.map?.name==='face'&&(!scene||mesh.skeleton.bones.length===61))head=mesh;
  });
  if(!head)throw Error('Player head missing from '+(scene?'cutscene':'gameplay'));
  const hash=(data:Uint8Array)=>{
   let value=2166136261;
   for(const byte of data)value=Math.imul(value^byte,16777619);
   return value>>>0;
  };
  const mat=Array.isArray(head.material)?head.material[0]:head.material;
  const geometry=head.geometry;
  if(geometry.groups.reduce((sum:number,group:any)=>sum+group.count,0)!==geometry.index.count)
   throw Error('Draw groups do not cover the head');
  return {mesh:head.uuid,skeleton:head.skeleton.uuid,vertices:geometry.attributes.position.count,
   geometry:hash(new Uint8Array(geometry.attributes.position.array.buffer)),
   face:hash(mat.map.image.data),swaps:view.snapshot().bodySwaps};
 },scene);
