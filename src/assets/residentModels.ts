import type {ScenePart} from './scene';
import type {DffModel} from './dff';
import type {ModelTexture} from './modelTextures';
export interface ResidentModel {model:DffModel;textures:ModelTexture[]}
/** Full and reduced textures can produce different materials for the same model. Slashes cannot occur in IMG names. */
export function residentModelKey(name:string,distantTextures=false){
 const key=name.toLowerCase();
 return distantTextures?`/distant/${key}`:key;
}
/** The main thread side: a resident part gets the copy the previous window installed. A part the cache lacks is
 * reported so the caller can ask for the window again in full. */
export function rehydrateResidentParts(parts:ScenePart[],cache:ReadonlyMap<string,ResidentModel>){
 const missing:string[]=[];
 for(const part of parts){
  if(!part.resident)continue;
  const held=cache.get(residentModelKey(part.name,part.distantTextures));
  if(!held){missing.push(part.name);continue;}
  part.model=held.model;part.textures=held.textures;delete part.resident;
 }
 return missing;
}
/** The model payloads an installed window can supply to the next worker response. */
export function residentModelsOf(parts:readonly ScenePart[]){
 const out=new Map<string,ResidentModel>();
 for(const part of parts)if(!part.resident&&part.model.geometries.length)out.set(residentModelKey(part.name,part.distantTextures),{model:part.model,textures:part.textures});
 return out;
}
