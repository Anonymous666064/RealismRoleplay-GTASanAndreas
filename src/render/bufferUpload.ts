import type {BufferAttribute,BufferGeometry} from 'three';

/** Stream the prefix rewritten for the current draw. Earlier pending ranges outside it are no longer drawn. */
export function uploadWrittenVertices(geometry:BufferGeometry,vertices:number,names:readonly string[]){
 if(!vertices)return;
 for(const name of names){
  const attribute=geometry.getAttribute(name) as BufferAttribute;
  attribute.clearUpdateRanges();
  attribute.addUpdateRange(0,vertices*attribute.itemSize);
  attribute.needsUpdate=true;
 }
}
