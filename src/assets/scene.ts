import {orderedConcurrent} from './orderedConcurrent';
import type {ModelGeometryCache} from './ModelGeometryCache';
import {distantModelTextures} from './distantModelTextures';
import { inArea, selectSceneRegion, type SceneRegion } from './sceneRegion';
import { readSceneCollisionSources, type SceneCollisionSources } from './sceneCollisionSources';
import { readScenePlacements, type PlacementRef, type ScenePlacementSources } from './scenePlacements';
import { AssetFormatError, WorldDownloadError, requireAsset } from './binary';
import { type IplInstance } from './ipl';
import { readImgIndex, type ImgEntry } from './img';
import { sceneVisibilityBounds, type SceneVisibilityBounds } from './sceneBounds';
import { planSceneCollision, isDistanceBigBuilding } from './sceneCollision';
import { timeModelCounterparts } from './timeModels';
import type { IdeAssociation } from './ide';
import { readModel, ModelReadCache, namedIndex } from './readModel';
import type { ColModel } from './col';
import { residentModelKey } from './residentModels';
export interface SceneRequest extends ScenePlacementSources, SceneCollisionSources { staticPlacementFile?: File; modelFiles?: File[]; textureFiles?: File[]; region?: SceneRegion; collisionFile?: File; collisionEntry?: ImgEntry; associations: IdeAssociation[]; parents: [string, string][]; interior: number; }
export type ScenePart = Awaited<ReturnType<typeof readModel>> & {
  name:string;placements:IplInstance[];
  /** A model swap keeps its original entity class even when the new model has an OBJECT.DAT row. */
  nativeEntityKind?:'building'|'dummy';
  /** The main thread holds this payload. Only window-specific data is sent back. */
  resident?:boolean;
  /** The payload omits larger authored mip levels and cannot satisfy a nearby placement. */
  distantTextures?:boolean;
  sourceIndices?:number[];sourceRefs?:PlacementRef[];placementFormat?:'text'|'binary';definition?:IdeAssociation;timeCounterpart?:string;visibilityBounds?:SceneVisibilityBounds;
};
const EMPTY_MODEL = { frames: [], geometries: [], atomics: [], warnings: [] };
const MAX_SCENE_MODELS = 1024;
export class NoScenePlacementsError extends AssetFormatError {
  constructor(){super('Scene requires 1–4,096 placements in the selected interior.');}
}
/** `resident` identifies the model and texture variants the caller can restore without transferring their payloads. */
export async function readScene(request: SceneRequest,geometryCache?:ModelGeometryCache,modelCache?:ModelReadCache,concurrency=8,resident?:ReadonlySet<string>) {
  requireAsset(Number.isInteger(request.interior) && request.interior >= 0 && request.interior <= 255, 'Interior must be an integer from 0 to 255.');
  const clock=()=>(typeof performance!=='undefined'?performance.now():Date.now());let mark=clock();const timings:Record<string,number>={};const lap=(name:string)=>{const now=clock();timings[name]=+(now-mark).toFixed(1);mark=now;};
  // A cache opened over this archive already holds its parsed directory (16,297 entries for the world): reuse it.
  const placementsData = await readScenePlacements(request), entries = modelCache?.file === request.file ? modelCache.entries : await readImgIndex(request.file);lap('placements');
  const { placementSource, staticPlacementSource, rows, byKey, key } = placementsData;
  const byName = new Map(request.associations.map(a => [a.model.toLowerCase(), a])), byId = new Map<number, IdeAssociation>();
  for (const a of request.associations) {
    requireAsset(!byId.has(a.id) || byId.get(a.id)!.model.toLowerCase() === a.model.toLowerCase(), `Ambiguous IDE model ID ${a.id}.`); byId.set(a.id, a);
  }
  const counterparts = timeModelCounterparts(request.associations);
  const groups = new Map<string, (typeof rows)[number][]>(), notices = [...placementsData.warnings]; let missingIds = 0;
  const modelNameFor=(p:IplInstance)=>(p.modelName??byId.get(p.modelId)?.model)?.toLowerCase();
  const collisionSources = await readSceneCollisionSources(request, entries);lap('collisions');
  const collisionModels = collisionSources.models;
  const collisionByName=collisionModels?namedIndex(collisionModels):undefined;
  // Placements of the same model share the same authored collision bounds.
  const boundsMemo = new Map<string|number, ColModel['bounds']|undefined>();
  const boundsFor = (p: IplInstance) => {
    const k = p.modelName ?? p.modelId; if (boundsMemo.has(k)) return boundsMemo.get(k);
    const name = p.modelName ?? byId.get(p.modelId)?.model, bounds = name ? collisionByName?.get(name.toLowerCase())?.bounds : undefined;
    boundsMemo.set(k, bounds); return bounds;
  };
  const definitionFor=(p:IplInstance)=>p.modelName?byName.get(p.modelName.toLowerCase())??byId.get(p.modelId):byId.get(p.modelId);
  const {selected,nearby} = selectSceneRegion(rows, request.interior, request.region,boundsFor,p=>{const distance=byId.get(p.modelId)?.drawDistance;return p.lodIndex<0&&isDistanceBigBuilding(distance)?distance:undefined;},byKey,definitionFor);
  if(selected.length===0)throw new NoScenePlacementsError();
  requireAsset(selected.length<=4096,'Scene requires 1–4,096 placements in the selected interior.');
  for (const row of selected) {
    const {placement}=row;
    const name = modelNameFor(placement);
    if (!name) { missingIds++; continue; }
    const group=groups.get(name);
    if(group)group.push(row);
    else groups.set(name,[row]);
  }
  if (request.region) notices.push(`Scene area uses placement origins within ${request.region.radius} units of native XY ${request.region.x}, ${request.region.y}, plus linked LOD ancestors. Objects with distant origins may cross the boundary.`);
  if(request.region?.includeCollisionBounds)notices.push('Area selection also includes intersecting transformed COL bounds. Missing COL bounds use placement origins; visual geometry can extend beyond collision bounds.');
  if (missingIds) notices.push(`${missingIds} placements lack an IDE model definition.`);
  const nearNames=new Set<string>();
  for(const {placement} of nearby){
    const name=modelNameFor(placement);
    if(name)nearNames.add(name);
  }
  // Two distant rings may exceed the same budget as a normal window. Keep both detailed regions and
  // every linked LOD, then discard standalone distant models farthest from both views.
  const region=request.region,camera=region?.scriptView;
  let omittedDistant=0;
  if(camera&&groups.size>MAX_SCENE_MODELS){
    const lodParents=new Set<string>();
    for(const {ref} of selected){
      const target=ref.lodTarget&&byKey.get(key(ref.lodTarget));
      const name=target&&modelNameFor(target.placement);
      if(name)lodParents.add(name);
    }
    const distant:{name:string;distance:number;placements:number}[]=[];
    for(const [name,group] of groups){
      if(nearNames.has(name)||lodParents.has(name)||!isDistanceBigBuilding(byName.get(name)?.drawDistance)||
         group.some(({ref})=>ref.lodTarget))continue;
      let distance=Infinity;
      for(const {placement:{position:[x,y]}} of group){
        distance=Math.min(distance,Math.hypot(x-region.x,y-region.y),Math.hypot(x-camera.x,y-camera.y));
      }
      distant.push({name,distance,placements:group.length});
    }
    distant.sort((a,b)=>b.distance-a.distance);
    for(const {name,placements} of distant.slice(0,groups.size-MAX_SCENE_MODELS)){
      groups.delete(name);omittedDistant+=placements;
    }
    if(omittedDistant)notices.push(`Omitted ${omittedDistant} distant placements from the split-camera window.`);
  }
  requireAsset(groups.size<=MAX_SCENE_MODELS&&[...groups.keys()].filter(name=>!isDistanceBigBuilding(byName.get(name)?.drawDistance)).length<=512, 'Scene exceeds its detailed/distant model limits.');
  const modelFiles=request.modelFiles??[],supplements=new Map<string,File>();
  requireAsset(modelFiles.length<=256&&modelFiles.reduce((sum,f)=>sum+f.size,0)<=128*1024*1024,'Supplemental models exceed the 256-file or 128 MiB limit.');
  for(const file of modelFiles){
    const name=file.name.toLowerCase();
    requireAsset(/^[^\\/]+\.dff$/.test(name)&&file.size>0&&file.size<=64*1024*1024,`Invalid supplemental model: ${file.name}.`);
    requireAsset(!supplements.has(name),`Ambiguous supplemental model: ${file.name}.`);supplements.set(name,file);
  }
  const cache = modelCache?.matches(request.file,request.textureFiles) ? modelCache : new ModelReadCache(request.file, entries, request.textureFiles,geometryCache), countedPixels = new Set<ArrayBufferLike>();
  if (cache.externalDictionaries.size) notices.push(`External scene dictionaries override same-name archived dictionaries: ${[...cache.externalDictionaries.keys()].join(', ')}`);
  const scene: ScenePart[] = []; let memory = 0, triangles = 0, nodes = 0, missingModels = 0;
  const byEntryName = namedIndex(entries);
  lap('select');
  const loads = orderedConcurrent(groups, async ([name, modelRows]) => {
    const entry = byEntryName.get(`${name}.dff`);
    const modelFile=entry?undefined:supplements.get(`${name}.dff`);
    if (!entry&&!modelFile) return {name, modelRows};
    const dictionary = byName.get(name)?.dictionary ?? name;
    const textureEntry = byEntryName.get(`${dictionary.toLowerCase()}.txd`);
    const textureFile = cache.externalDictionaries.get(`${dictionary.toLowerCase()}.txd`);
    const near = nearNames.has(name);
    // A full raster can also serve a distant model. Only a full raster serves a newly nearby model.
    const heldDistant = !near && !!entry && resident?.has(residentModelKey(name,true)) === true;
    const reused = !!entry && (heldDistant || resident?.has(name) === true);
    let part: Awaited<ReturnType<typeof readModel>> | undefined, corrupt: string | undefined;
    // A resident model is not decoded again: the main thread puts its own copy back. World models keep their
    // collision in COL files, so the part's collision comes from the same lookup readModel makes.
    if (reused) part = { model: EMPTY_MODEL, textures: [], dictionaryNames: [], notices: [], collision: collisionByName?.get(name), collisionSource: undefined };
    // A model whose bytes do not decode is treated like one absent from the archive: CStreaming draws nothing for
    // it and the rest of the sector still loads. Failing the whole window would strand the player at its edge. A
    // download the connection lost fails the window instead, which is asked for again (staticWorldArchive).
    else try { part = await readModel({ file: request.file, entry, modelFile, textureFile, textureEntry, collisionModels, parents: request.parents }, cache); }
    catch (error) { if (error instanceof WorldDownloadError) throw error; corrupt = error instanceof Error ? error.message : String(error); }
    return {name, modelRows, part, corrupt, modelFile, textureEntry, textureFile, dictionary, near, reused, heldDistant};
  }, concurrency);
  for await (const {name, modelRows, part, corrupt, modelFile, textureEntry, textureFile, dictionary, near, reused, heldDistant} of loads) {
    const count=modelRows.length;
    if (!part) { missingModels += count; notices.push(corrupt ? `Corrupt model: ${name}.dff (${count} placements): ${corrupt}` : `Missing model: ${name}.dff (${count} placements).`); continue; }
    let distantTextures = heldDistant;
    if(!near&&part.textures.length){
      const reduced=distantModelTextures(part.textures);
      distantTextures=reduced.some((texture,index)=>texture!==part.textures[index]);
      if(distantTextures)part.textures=reduced;
    }
    if(modelFile)part.notices.push(`Supplemental model: ${modelFile.name}; absent from ${request.file.name}.`);
    if (!textureEntry && !textureFile) part.notices.push(`Missing dictionary: ${dictionary}.txd.`);
    const bound = new Set(part.textures.map(t => t.name.toLowerCase()));
    const missing = [...new Set(part.model.geometries.flatMap(g => g.materials.map(m => m.texture).filter(n => n && !bound.has(n.toLowerCase()))))];
    if (missing.length) part.notices.push(`Unbound textures: ${missing.join(', ')}`);
    for (const geometry of part.model.geometries) for (const a of [geometry.positions, geometry.normals, geometry.colors, geometry.nightColors, geometry.indices, geometry.materialIds, geometry.skin?.indices, geometry.skin?.weights, geometry.skin?.inverseMatrices, geometry.skin?.usedBones, ...geometry.uvs]) memory += a?.byteLength ?? 0;
    for (const texture of part.textures) for (const mip of texture.mips) if (!countedPixels.has(mip.data.buffer)) { memory += mip.data.byteLength; countedPixels.add(mip.data.buffer); }
    triangles += count * part.model.atomics.filter(a => a.flags & 4).reduce((n, a) => n + part.model.geometries[a.geometry].indices.length / 3, 0);
    nodes += count * (part.model.frames.length + part.model.atomics.length);
    requireAsset(memory <= 128 * 1024 * 1024 && triangles <= 2000000 && nodes <= 100000, `Scene exceeds its decoded memory, triangle or hierarchy limit (${memory} bytes, ${triangles} triangles, ${nodes} nodes).`);
    scene.push({ ...part, collisionSource: collisionSources.origins.get(name), name, placements:modelRows.map(row=>row.placement), resident:reused||undefined, distantTextures:distantTextures||undefined, sourceIndices:modelRows.map(row=>row.ref.index), sourceRefs:modelRows.map(row=>row.ref), placementFormat: request.additionalDistricts?.length || placementsData.hasStatic ? undefined : rows[0]?.ref.format, definition: byName.get(name), timeCounterpart: counterparts.get(name) });
  }
  lap('models');
  requireAsset(scene.length > 0, 'No scene models could be resolved from the selected archive and definitions.');
  const loaded = new Set(scene.flatMap(part => part.sourceRefs!.map(key)));
  const lodLinks = selected.filter(row => row.placement.lodIndex >= 0).map(({placement,ref}) => {
    const targetRef = ref.lodTarget!, target = byKey.get(key(targetRef))?.placement;
    const status = targetRef.namespace === 'static' && !placementsData.hasStatic ? 'external-static-array' : !target ? 'missing-placement' : !inArea(target.interior,request.interior) ? 'other-interior' : !loaded.has(key(targetRef)) ? 'missing-model' : ref.namespace !== targetRef.namespace ? 'resolved-static' : 'local';
    return { sourceIndex: ref.index, targetIndex: placement.lodIndex, sourceKey: key(ref), targetKey: key(targetRef), status };
  });
  if (lodLinks.some(link => !['local', 'resolved-static'].includes(link.status))) notices.push('Some LOD links need an external static IPL array or an unavailable placement/model; see metadata.');
  const collisionPlan = planSceneCollision(scene);
  const visibility = sceneVisibilityBounds(scene);
  scene.forEach((part, i) => { part.visibilityBounds = visibility.bounds[i]; });lap('bounds');
  notices.push(...visibility.notices);
  if (collisionPlan.lodTargets) notices.push(`${collisionPlan.lodTargets} resolved LOD replacements are excluded from playable collision.`);
  notices.push('Raw placements only: LOD links, draw distances, collision and streaming are not applied.');
  if(placementsData.timecycleBoxes.length)notices.push(`${placementsData.timecycleBoxes.length} regional timecycle modifiers retained; playable color, fog and regional low-LOD scaling require a local timecycle table.`);
  return { timings, timecycleBoxes:placementsData.timecycleBoxes, scene, lodLinks, notices, region: region ? {...region} : undefined, collisionSource: collisionSources.sourceNames.join('; ') || undefined, placementSource, staticPlacementSource, requested: selected.length, omitted: missingIds + missingModels + omittedDistant };
}
