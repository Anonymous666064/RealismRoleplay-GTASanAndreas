import {registerSwingDoor,stepDoorHinge,type DoorHinge} from './doorHinge';
import {DOOR_FRAME_SOLVER_GROUPS,SWING_DOOR_SOLVER_GROUPS} from './solverGroups';
import {nativeAmbientState,type NativeAmbientState} from '../assets/nativeMaterial';
import {nativeGrassWind,type NativeGrassWindState} from '../world/nativeGrassWind';
import RAPIER from '@dimforge/rapier3d-compat';
import { Group, Matrix4, Mesh, Quaternion, Vector3, type Scene } from 'three';
import { nativePlacementMatrix, placementMatrix } from '../assets/placement';
import { tagKey } from '../world/nativeTagManager';
import type { ScenePart } from '../assets/scene';
import { ModelObjectPool, placedModelObjects } from '../assets/ModelObjects';
import { TexturePool } from '../assets/TexturePool';
import { residentModelKey } from '../assets/residentModels';
import { installNativeCollision, prepareNativeCollision, activatePreparedNativeCollision, forgetColliderReach, type NativeCollisionSource } from './nativeCollision';
import { requireAsset } from '../assets/binary';
import { wrapMinutes } from '../world/timecycle';
import { isDistanceBigBuilding, planSceneCollision, type SceneCollisionPlan } from '../assets/sceneCollision';
import type { IplInstance } from '../assets/ipl';
import { prepareSceneVisibility, sceneVisibility } from '../render/sceneVisibility';
import { lodDistMultiplier } from '../render/lodDistance';
import { nativeDayNightBalance } from '../world/nativeDayNight';
import { buildingLightingState, type BuildingLightingState } from '../assets/buildingMaterial';
import { sampleTimecycle } from '../world/timecycle';
import {placedEntityKind,type ObjectDataRecord} from '../assets/objectData';
import {nativeShadowReceivers} from './nativeShadowReceivers';
import {NativeInteriorGroups} from './nativeInteriorGroups';
import {catalogScenePlacements,planSceneWindow,type ScenePlacementCatalog} from '../assets/sceneWindowPlan';
import type {ShadowFootprint} from '../render/projectShadowReceiver';
import {WalkingVegetation} from '../world/WalkingVegetation';
import type {SceneVegetation} from '../assets/nativeVegetationFolder';
import {isRoadBarrierModel,weaveObjectOffsets,type RoadBarrier,type WeaveObject} from '../vehicle/nativeCarCtrl';
import {nativeWithinObjectRange,type ObjectSearchPlacement,type ObjectSectorBounds} from './nativeObjectSearch';
import type { LitEntity } from '../world/nativeEntityLights';
const EMPTY_INTERIOR_ROOMS:ReturnType<NativeInteriorGroups['activeRooms']>=[];
export type InstalledCollisionSource = {
 modelName:string;source:NativeCollisionSource;entityKind:'building'|'dummy'|'object'|'unknown';
 /** Current native-local to renderer transform for projecting onto this source. */
 matrix:Matrix4;
} & ({placement:IplInstance;procedural?:false}|{placement?:never;procedural:true});
type VisibilityCamera = Parameters<ReturnType<typeof sceneVisibility>['update']>[0];
type PhysicalObject=ReturnType<typeof installNativeCollision>&{uprooted?:boolean};
interface PlacementMotion {part:number;placement:number;handle:number;local:Matrix4;
 /** m_vecForce, m_vecTorque (averaged movement per native frame) and m_nFakePhysics. */
 force?:{x:number;y:number;z:number};torque?:{x:number;y:number;z:number};still?:number;
}
type Visual=ReturnType<typeof placedModelObjects>;
/** The parts of the next window built ahead of its commit: visuals per part index and colliders for placements the
 * current window lacks, keyed as the catalog does. `replace` consumes what it uses; the caller disposes the rest. */
export interface PrebuiltWindow {
 readonly parts:readonly ScenePart[];
 readonly collisionPlan:SceneCollisionPlan;
 readonly catalog:ScenePlacementCatalog;
 readonly previousCatalog:ScenePlacementCatalog;
 readonly plan:ReturnType<typeof planSceneWindow>;
 readonly expectedPhysicalCount:number;
 visuals:Map<number,Visual>;
 physical:Map<string,PhysicalObject>;
 /** The placement visibility graph over `visuals`, built last; the commit adopts it when it took every visual. */
 visibility?:ReturnType<typeof sceneVisibility>;
 dispose:()=>void;
}
/** A budgeted job that builds a PrebuiltWindow a few milliseconds per frame (CStreaming loads models across frames
 * before an entity renders; here the model instances and new collision are made ahead of the window commit). */
export interface PrebuildJob {step:(budgetMs:number)=>boolean;result:()=>PrebuiltWindow|undefined;dispose:()=>void;readonly progress:{parts:number;partsDone:number;colliders:number;collidersDone:number}}
export interface UprootPhysics {mass:number;turnMass:number;elasticity:number;damping:number;linvel:{x:number;y:number;z:number};angvel:{x:number;y:number;z:number}}
interface SceneOptions {allowMissingCollision?:boolean;datasetIdentity?:string;vegetation?:SceneVegetation;emptyExterior?:boolean;
 /** CCustomRoadsignMgr: the sign text meshes attached to placements whose models carry roadsign 2d effects. */
 roadsigns?:import('../render/NativeRoadsigns').NativeRoadsigns;
 /** COcclusion: the visibility pass culls placements behind the frame's active occluders. */
 occlusion?:import('../render/sceneVisibility').SceneOcclusion;}
const physicsOwnership=new WeakMap<InstalledNativeScene,{owned:Set<PhysicalObject>;active:()=>boolean}>();
/** Which window owns its dataset's model-source pool: the one that created it, or the successor it was handed to. */
const poolOwnership=new WeakMap<InstalledNativeScene,{adopt:()=>void}>();
export interface InstalledNativeScene {
  readonly parts:readonly ScenePart[];readonly datasetIdentity:string|undefined;
  area:number;root:Group;sources:Map<number,InstalledCollisionSource>;missingCollision:string[];
  shadowReceivers:(footprint:ShadowFootprint,projection?:Matrix4)=>ReturnType<typeof nativeShadowReceivers>;
  /** Invalidates cached receiver cuts after a placed mesh starts or stops receiving. */
  readonly shadowReceiverRevision:number;
  /** Publish new receivers once Rapier has inserted them into its broad phase. */
  syncShadowReceiverRevision:()=>void;
  setObjectData:(definitions?:ReadonlyMap<string,ObjectDataRecord>)=>void;
  /** `frame` is the 30 fps game frame; without it every model's prelight takes the time's balance at once. */
  setTime:(minutes:number,ambient?:[number,number,number],lightMultiplier?:number,objectAmbient?:readonly number[],frame?:number)=>void;
  updateView:(camera:VisibilityCamera,lowLodScale?:number,wind?:NativeGrassWindState,simulateVegetation?:boolean,tunnels?:{tunnels:boolean;outside:boolean})=>void;
  /** Placements the last view update culled behind occluders (CRenderer::SetupEntityVisibility). */
  occludedCount:()=>number;
  /** Placements whose models carry 2d effect lights and that the renderer holds in range this frame. */
  litPlacements:()=>LitEntity[];
  /** CEntity::CreateEffects' particle effects: each placement's named FX at the effect position under its native
   * modelling matrix (RwMatrix right, up, at, pos). `effectsVersion` changes when effects are supplied. */
  particlePlacements:()=>{key:string;name:string;position:[number,number,number];matrix:number[]}[];readonly effectsVersion:number;
  /** CEscalators: each escalator 2d effect of the placed models, with its placement's native modelling matrix. */
  escalatorPlacements:()=>{key:string;effect:import('../assets/twoDEffect').ModelEscalatorEffect;position:[number,number,number];matrix:number[]}[];
  /** Ped attractor effects of the placed models within `radius` of a native point: the effect's world position and
   * its queue, use and forward directions in native space (CPedAttractorManager::ComputeEffectPos and friends). */
  attractorsNear:(x:number,y:number,radius:number)=>WorldAttractor[];
  /** Map command search filters entity origins in 3D before ranking their effect points. */
  mapAttractorsNear:(x:number,y:number,z:number,radius:number)=>WorldAttractor[];
  mapAttractorExists:(key:string)=>boolean;
  updateInteriorGroups:(...args:Parameters<NativeInteriorGroups['update']>)=>void;
  isProceduralInteriorActive:(groupType:number)=>boolean;
  activeInteriorRooms:()=>ReturnType<NativeInteriorGroups['activeRooms']>;
  modelPlacementsNear:(models:ReadonlySet<string>,x:number,y:number,radius:number)=>{key:string;model:string;position:[number,number,number];heading:number}[];
  objectSearchPlacements:(model:number|string|undefined,range?:{point:{x:number;y:number;z:number};radius:number})=>Iterable<ObjectSearchPlacement>;
  physicalObjectSearchPlacements:(point:{x:number;y:number},radius:number)=>Iterable<ObjectSearchPlacement>;
  uprootedObjectOrigins:()=>Iterable<{key:string;bodyHandle:number;position:{x:number;y:number;z:number};radius:number;sectorBounds:ObjectSectorBounds}>;
  hasModelPlacement:(key:string)=>boolean;
  setModelPlacementDamaged:(key:string,damaged:boolean)=>boolean;
  modelTriggerPoint:(model:string,index:number)=>[number,number,number]|undefined;
  setModelPlacementTaken:(key:string,taken:boolean)=>boolean;
  /** A placement modelPlacementsNear listed, drawn or not (CEntity::SetIsVisible): its collision stays. */
  setModelPlacementHidden:(key:string,hidden:boolean)=>boolean;
  setModelPlacementCollision:(key:string,enabled:boolean)=>void;
  setModelPlacementMaterialFlag:(key:string,flag:'scorched'|'drawLast',enabled:boolean)=>void;
  /** The tag placements' keys (tagKey) and CTagManager::SetAlpha's material alpha for one. */
  tagKeys:()=>string[];setTagAlpha:(key:string,alpha:number)=>void;
  /** Model names, and the 2d effects the scene package left out, supplied per geometry by model name. */
  partNames:()=>string[];supplyEffects:(effects:Readonly<Record<string,import('../assets/twoDEffect').Model2dEffect[][]>>)=>number;
  visibleModels:()=>string[];placementsNear:(x:number,z:number,radius:number)=>{name:string;distance:number;visible:boolean;selected:boolean;covered:boolean;hasLod:boolean;parent:string|null;children:number;drawDistance:number;y:number}[];readonly visibleInstanceCount:number;instanceCount:number;colliderCount:number;reusedColliderCount:number;reusedPlacementCount:number;
  /** Model sources this window shares with its dataset's pool (built once, kept across windows while in use), and the
   * retired ones the pool keeps within its byte budget for a window that comes back. */
  readonly pooledModelCount:number;readonly retiredModelCount:number;readonly retiredModelMB:number;
  /** The decoded models of the pool's retired sources, by model and texture variant. */
  retiredModels:()=>Map<string,import('../assets/ModelObjects').HeldModel>;
  /** Milliseconds per stage of this window's synchronous build. */
  readonly buildStages:Readonly<Record<string,number>>;
  /** CEntity::PreRender's MaterialUpdateUVAnimCB over every animated material in the window: adds the frame's
   * seconds and applies the texture transforms. `uvAnimatorCount` is how many materials animate. */
  advanceUvAnimations:(seconds:number)=>void;readonly uvAnimatorCount:number;
  setNight:(amount:number)=>void;dispose:()=>void;
  /** Turns off a placement's collision and rendering, as CObject::ObjectDamage does; returns its collision sources (spheres, boxes, then mesh) and its scene part. */
  removePlacement:(handle:number)=>{sources:readonly NativeCollisionSource[];part:ScenePart}|undefined;
  /** CEntity::bIsVisible off or back on for a placement, its collision left alone; false for a smashed one. */
  setPlacementHidden:(handle:number,hidden:boolean)=>boolean;
  /** CEntity::bUsesCollision for a placement: its colliders taken out of the world or put back. */
  setPlacementCollision:(handle:number,on:boolean)=>boolean;
  /** CObject::SetupLighting's fixed scorched lighting, isolated to this placement. */
  setPlacementScorched:(handle:number,on:boolean)=>boolean;
  setPlacementDrawLast:(handle:number,on:boolean)=>boolean;
  /** The part, placement and collision sources behind a collider handle, without touching them. */
  placementInfo:(handle:number)=>{part:ScenePart;placement:IplInstance;sources:readonly NativeCollisionSource[];uprooted:boolean}|undefined;
  weaveObjects:(center:{x:number;y:number;z:number})=>WeaveObject[];
  roadBarriers:()=>RoadBarrier[];
  /** Unfreezes a placement's fixed body into a dynamic one with OBJECT.DAT mass, as
   * CPhysical::ApplyCollision does when an impact exceeds the uproot limit. Velocities are m/s and rad/s. */
  uprootPlacement:(handle:number,physics:UprootPhysics)=>boolean;
  /** Moves uprooted visuals onto their bodies; returns each moving placement's pose for persistence. */
  syncMoving:()=>{handle:number;translation:{x:number;y:number;z:number};rotation:{x:number;y:number;z:number;w:number}}[];
  /** CObject::ProcessControl's settling, once a game frame: returns the handles that went static again. */
  settleMoving:()=>number[];
  /** The collision bounding-sphere radius of the placement owning a collider. */
  placementRadius:(handle:number)=>number|undefined;
  vegetation:()=>ReturnType<WalkingVegetation['snapshot']>|undefined;
  /** Synchronous full replacement. Publish the returned owner before the next
   * world step/render; failure leaves this owner intact. Collision reuse requires
   * an explicit immutable dataset identity for the destination. */
  replace:(parts:ScenePart[],validate?:(candidate:InstalledNativeScene)=>void,datasetIdentity?:string,vegetation?:SceneVegetation,prebuilt?:PrebuiltWindow,emptyExterior?:boolean)=>InstalledNativeScene;
  /** Starts building the next window's model instances and new colliders ahead of `replace`, for the same dataset. */
  prebuild:(parts:ScenePart[],datasetIdentity?:string)=>PrebuildJob|undefined;
  /** All collider handles for an early support check, when the prepared window has them ready. */
  previewHandles:(prebuilt:PrebuiltWindow)=>number[]|undefined;
}
/** Commit imported visuals and fixed colliders as one owned scene, rolling back partial work on failure. */
/** A placement's renderer matrix with its translation removed: the visual relative to a body placed at its origin. */
const rotationOnly=(placement:IplInstance)=>placementMatrix(placement).setPosition(0,0,0);
export interface WorldAttractor {
 key:string;entityKey?:string;model:string;modelId?:number;type:number;scriptName:string;probability:number;lookProbability?:number;flags?:number;
 objectHandle?:number;enableDisabledAttractors?:boolean;
 objectOwner?:{readonly broken:boolean};
 entityOrigin?:readonly [number,number,number];
 position:[number,number,number];queueDir:[number,number,number];useDir:[number,number,number];forwardDir:[number,number,number];
}
export function installNativeScene(world: RAPIER.World, scene: Scene, parts: ScenePart[], options:SceneOptions={}):InstalledNativeScene {
  return buildNativeScene(world,scene,parts,{...options});
}
/** Resources one window hands to the next within the same immutable dataset: the texture and model-source pools,
 * and the lighting state objects the pooled materials read their uniforms from. */
interface SharedSceneResources {textures:TexturePool;sources:ModelObjectPool;buildingLighting:BuildingLightingState;entityLighting:NativeAmbientState;
  interiorLayouts?:ReturnType<NativeInteriorGroups['retainLayouts']>}
/** CRenderer's pass order: RenderRoads draws IDE road models (flag 1) first, RenderEverythingBarRoads the rest, and
 * then the visible LOD list (big buildings, draw distance over 300) with the camera's zShift lowered by 100, a depth
 * bias that pushes the LODs behind anything drawn at the same depth. A LOD that shares a surface with a detail model
 * it is not linked to (the East Los Santos billboards) therefore stays hidden behind it, as in the original. */
function applyRenderPass(part:ScenePart,root:Group){
  const road=((part.definition?.flags??0)&1)!==0,lod=!road&&isDistanceBigBuilding(part.definition?.drawDistance);
  if(!road&&!lod)return;
  root.traverse(o=>{
    if(!(o instanceof Mesh))return;
    o.renderOrder=road?-2:1;
    if(lod)for(const material of [o.material].flat()){if(material.polygonOffset)continue;material.polygonOffset=true;material.polygonOffsetFactor=1;material.polygonOffsetUnits=4;material.needsUpdate=true;}
  });
}
/** CBaseModelInfo::m_nAlpha of the models in the live window, by lowercase name (see sceneVisibility's partAlpha).
 * The first window loads like CStreaming's loading scene (255); a later window's newly streamed models start at 0. */
let modelAlphas=new Map<string,number>();
function buildNativeScene(world:RAPIER.World,scene:Scene,parts:ScenePart[],options:SceneOptions,borrowed=new Map<string,PhysicalObject>(),prepared?:{collisionPlan:SceneCollisionPlan;catalog?:ScenePlacementCatalog},shared?:SharedSceneResources,prebuilt?:PrebuiltWindow):InstalledNativeScene {
  // Only the scene's own transform matters here; a forced update of the whole scene graph cost milliseconds per swap.
  scene.updateWorldMatrix(true,false);
  requireAsset(scene.matrixWorld.equals(new Matrix4()), 'Imported physics requires an untransformed scene root.');
  const emptyExterior=options.emptyExterior===true&&parts.length===0;
  requireAsset((emptyExterior||parts.length>0) && parts.length <= 1024 && parts.filter(part=>!isDistanceBigBuilding(part.definition?.drawDistance)).length<=512, 'Imported scene exceeds its detailed/distant model limits.');
  // AREA_CODE_13 placements show in every area; the scene's own area is the other one.
  const areas=new Set(parts.flatMap(part=>part.placements.map(p=>p.interior)).filter(a=>a!==13));
  const area=emptyExterior?0:areas.size?areas.values().next().value:13;
  requireAsset(areas.size<=1&&Number.isInteger(area)&&area!>=0&&area!<=255,'Imported scene requires one valid area from 0 to 255.');
  let instances = 0, colliders = 0, triangles = 0, vertices = 0, visualTriangles = 0, visualNodes = 0;
  const stageClock=()=>typeof performance!=='undefined'?performance.now():0;let stageMark=stageClock();
  /** Milliseconds per build stage of this window, for the dev state. */
  const stages={plan:0,catalog:0,build:0,visibility:0,vegetation:0};
  const stage=(key:keyof typeof stages)=>{const now=stageClock();stages[key]+=now-stageMark;stageMark=now;};
  const collisionPlan = prepared?.collisionPlan??planSceneCollision(parts), missingCollision = collisionPlan.missing;
  let regularPlacementIndices = collisionPlan.indices;
  for (const [partIndex, part] of parts.entries()) {
    const definition = part.definition;
    if (definition?.section === 'tobj' && (definition.timeOn !== undefined || definition.timeOff !== undefined)) requireAsset([definition.timeOn, definition.timeOff].every(n => n !== undefined && Number.isInteger(n) && n >= 0 && n <= 24), 'Timed scene objects require valid on/off hours.');
    instances += part.placements.length;
    visualTriangles += part.placements.length * part.model.atomics.filter(a => a.flags & 4).reduce((n, a) => n + part.model.geometries[a.geometry].indices.length / 3, 0);
    visualNodes += part.placements.length * (part.model.frames.length + part.model.atomics.length);
    if (!part.collision) continue;
    const collision = part.collision, count = collisionPlan.placements[partIndex].length;
    colliders += count * (collision.spheres.length + collision.boxes.length + Number(collision.mesh.indices.length > 0));
    triangles += count * collision.mesh.indices.length / 3; vertices += count * collision.mesh.positions.length / 3;
  }
  requireAsset(options.allowMissingCollision || !missingCollision.length, `Missing collision for: ${missingCollision.join(', ')}.`);
  requireAsset((emptyExterior||instances>0) && instances <= 4096 && colliders <= 20000 && triangles <= 2000000 && vertices <= 1000000 && visualTriangles <= 2000000 && visualNodes <= 100000, 'Imported scene exceeds the physics installation limits.');
  stage('plan');
  const catalog=options.datasetIdentity!==undefined?(prepared?.catalog??catalogScenePlacements(parts,options.datasetIdentity,collisionPlan)):undefined;
  stage('catalog');
  const placementKeys=new Map<string,string>();
  for(const entry of catalog?.entries.values()??[])placementKeys.set(`${entry.part}:${entry.placement}`,entry.key);
  const keyedPhysical=new Map<string,PhysicalObject>();let reusedColliderCount=0,reusedPlacementCount=0;
  const root = new Group();root.matrixAutoUpdate=false;
  const pool = shared?.textures ?? new TexturePool(options.datasetIdentity), sourcePool = shared?.sources ?? new ModelObjectPool(), visuals: ReturnType<typeof placedModelObjects>[] = [], physical = new Set<PhysicalObject>();
  // Own the texture lists without modifying the caller's decoded payload. Each
  // model below adopts already-live pixel storage before acquiring its owner.
  parts=parts.map(part=>({...part,textures:part.textures.slice()}));
  const buildingLighting = shared?.buildingLighting ?? buildingLightingState(), entityLighting=shared?.entityLighting ?? nativeAmbientState();
  const sources = new Map<number, InstalledCollisionSource>(); let disposed = false, shadowReceiverRevision = 0;
  let shadowReceiversPending = true;
  const syncShadowReceiverRevision=()=>{if(shadowReceiversPending){shadowReceiversPending=false;shadowReceiverRevision++;}};
  let attractorParts:{version:number;parts:{part:ScenePart;index:number;effects:import('../assets/twoDEffect').Model2dEffect[]}[];owners:Map<string,{part:number;placement:number;entityKey:string}>}|undefined;
  let interiorGroups:NativeInteriorGroups|undefined;
  let retainedInteriorLayouts=shared?.interiorLayouts;
  /** The window that created the pool disposes its retired sources at the end, unless a same-dataset successor adopted it. */
  let ownsPool = shared === undefined;
  const placementOf=new Map<number,{part:number;placement:number;object:PhysicalObject}>();
  const placementPartsByModel=new Map<string,number[]>();
  const placementBodies: PhysicalObject[][] = [];
  const takenWithoutBody = new Set<string>();
  const uprootedPlacements=new Map<PhysicalObject,PlacementMotion>();
  const weavePlacements:{handle:number;body:RAPIER.RigidBody;placement:IplInstance;offset:Vector3;up:Vector3}[]=[];
  const barrierPlacements:{body:RAPIER.RigidBody;offset:Vector3;radius:number}[]=[];
  let visibility: ReturnType<typeof sceneVisibility> | undefined;
  let vegetation:WalkingVegetation|undefined;
  // A placement's matrix belongs to this window. Physics movement and new effects invalidate its cached light data.
  const litStatic=new Map<Matrix4,LitEntity>();
  const dispose = () => {
    if (disposed) return; disposed = true;
    root.removeFromParent(); vegetation?.dispose();vegetation=undefined;options.vegetation=undefined; visibility?.dispose(); physical.forEach(p => p.dispose()); visuals.forEach(v => v.dispose()); sources.clear();placementOf.clear();physical.clear();keyedPhysical.clear();weavePlacements.length=0;barrierPlacements.length=0;
    // The last window of a dataset takes the pool's retired sources with it; a successor keeps them.
    if(ownsPool){ownsPool=false;sourcePool.dispose();}
    // A caller may keep the disposed handle. Do not let its root or closures
    // retain the retired scene's meshes, decoded models and texture payloads.
    root.clear();visuals.length=0;moving.clear();swingDoors.clear();retainedMotion.clear();uprootedPlacements.clear();placementPartsByModel.clear();placementBodies.length=0;regularPlacementIndices=[];takenWithoutBody.clear();litStatic.clear();parts=[];visibility=undefined;attractorParts=undefined;interiorGroups=undefined;retainedInteriorLayouts=undefined;
  };
  const swingDoors=new Map<PhysicalObject,DoorHinge>();
  const smashed:[number,number][]=[],moving=new Map<PhysicalObject,PlacementMotion>();
  const retainedMotion=new Map<PhysicalObject,PlacementMotion>();
  const bodyMatrix=new Matrix4(),bodyPosition=new Vector3(),bodyRotation=new Quaternion(),unit=new Vector3(1,1,1),visualMatrix=new Matrix4();
  const movePlacementVisual=(entry:PlacementMotion,t:RAPIER.Vector,r:RAPIER.Rotation)=>{
    bodyMatrix.compose(bodyPosition.set(t.x,t.y,t.z),bodyRotation.set(r.x,r.y,r.z,r.w),unit);
    const placement=visuals[entry.part]?.root.children[entry.placement];
    if(placement)litStatic.delete(placement.matrix);
    visibility?.move(entry.part,entry.placement,visualMatrix.multiplyMatrices(bodyMatrix,entry.local));
  };
  let allPrebuilt=!!prebuilt;
  /** Parts whose visuals this commit built itself; pre-built ones already took their render pass in the job. */
  const builtHere:number[]=[];
  const setPlantAtomic=(partIndex:number,placement:number,damaged:boolean)=>{
   const part=parts[partIndex],instance=visuals[partIndex]?.root.children[placement];
   if(part.name.toLowerCase()!=='grassplant'||!instance)return false;
   instance.traverse(node=>{
    const atom=part.model.atomics[node.userData.nativeAtomic];
    if(atom)node.visible=part.model.frames[atom.frame].name.toLowerCase().endsWith('_dam')===damaged;
   });
   return true;
  };
  try {
    for (const [partIndex, part] of parts.entries()) {
      part.textures=part.textures.map(texture=>pool.canonicalSource(texture));
      // A distant raster and its full mip chain have separate material sources in the same dataset.
      const ready=prebuilt?.visuals.get(partIndex);if(ready)prebuilt!.visuals.delete(partIndex);else{allPrebuilt=false;builtHere.push(partIndex);}
      const visual = ready ?? placedModelObjects(part.model, part.textures, part.placements, pool, { buildingLighting,worldLighting:true,ambient:entityLighting,flatten:true,staticWorldMatrices:true }, options.datasetIdentity===undefined?undefined:{sources:sourcePool,key:residentModelKey(part.name,part.distantTextures)}); visuals.push(visual); root.add(visual.root);
      const modelName=part.name.toLowerCase(),indexedParts=placementPartsByModel.get(modelName)??[];
      indexedParts.push(partIndex);placementPartsByModel.set(modelName,indexedParts);
      const bodies:PhysicalObject[]=[];placementBodies.push(bodies);
      if(modelName==='grassplant')part.placements.forEach((_,index)=>setPlantAtomic(partIndex,index,false));
      const weaveOffsets=weaveObjectOffsets(part.name,part.definition?.flags);
      const barrierBounds=isRoadBarrierModel(part.name)?part.collision?.bounds:undefined;
      if (part.collision) for (const index of regularPlacementIndices[partIndex]) {
        const placement=part.placements[index],key=placementKeys.get(`${partIndex}:${index}`),retained=key===undefined?undefined:borrowed.get(key);
        const built=key===undefined||retained?undefined:prebuilt?.physical.get(key);
        const object:PhysicalObject=retained??built??installNativeCollision(world,part.collision,placement);
        bodies[index]=object;
        const handle=object.sources.keys().next().value;
        // Retained bodies keep their state and pose across windows, including props that already settled.
        if(retained){
          reusedPlacementCount++;reusedColliderCount+=object.sources.size;
          if(object.body.isValid()){
            const motion=handle!==undefined&&(object.uprooted||object.body.isDynamic())?
              {part:partIndex,placement:index,handle,local:rotationOnly(placement)}:undefined;
            if(object.uprooted&&motion)uprootedPlacements.set(object,motion);
            if(!object.body.isEnabled())smashed.push([partIndex,index]);
            else if(motion){
              retainedMotion.set(object,motion);
              if(object.body.isDynamic())moving.set(object,motion);
            }
          }
        }else{
          physical.add(object);
          if(built){prebuilt!.physical.delete(key!);activatePreparedNativeCollision(built.body);}
        }
        if(key!==undefined)keyedPhysical.set(key,object);
        const matrix=visual.root.children[index].matrix;
        object.sources.forEach((source, handle) => {sources.set(handle, { modelName: part.name, placement, source,matrix,entityKind:part.nativeEntityKind??'unknown' });placementOf.set(handle,{part:partIndex,placement:index,object});});
        if(weaveOffsets&&handle!==undefined){
          const basis=rotationOnly(placement);
          weavePlacements.push({handle,body:object.body,placement,offset:new Vector3(weaveOffsets[0],weaveOffsets[1],0).applyMatrix4(basis),up:new Vector3(0,0,1).applyMatrix4(basis)});
        }
        if(barrierBounds)barrierPlacements.push({body:object.body,offset:new Vector3(...barrierBounds.center).applyMatrix4(rotationOnly(placement)),radius:barrierBounds.radius});
      }
    }
    // CEntity::CreateEffects' roadsign atomics on every placement instance (also after effects are supplied).
    if(options.roadsigns)parts.forEach((part,p)=>options.roadsigns!.attach(part.model,visuals[p].root.children));
    // Every visual's hierarchy already holds its world matrices (placedModelObjects updates them under an identity
    // root), and this root is the identity too: forcing the whole window again cost milliseconds per swap.
    root.updateWorldMatrix(false,false); scene.add(root);
  } catch (error) { dispose(); throw error; }
  stage('build');
  // CRenderer::RenderRoads draws IDE road models (flag 1) before everything else; the wet-road corona reflections come
  // between them and the rest.
  for(const p of builtHere)applyRenderPass(parts[p],visuals[p].root);
  // The pre-build job hands over its visibility graph when this commit took every one of its visuals (the graph
  // indexes those clones); otherwise it is built here.
  const readyVisibility=allPrebuilt&&prebuilt?.visibility&&parts.length===visuals.length?prebuilt.visibility:undefined;
  if(readyVisibility)prebuilt!.visibility=undefined;
  let fadingIn=false;
  try { visibility = readyVisibility??sceneVisibility(parts, visuals.map(v => v.root), options.occlusion,{cullEmptyParts:true,placementLinks:collisionPlan.nodes});for(const [part,placement] of smashed)visibility.setHidden(part,placement,true);
    for(const [object,motion] of retainedMotion)movePlacementVisual(motion,object.body.translation(),object.body.rotation());
    retainedMotion.clear();
    const streamed=!!shared,nextAlphas=new Map<string,number>();
    parts.forEach((part,i)=>{const name=part.name.toLowerCase(),alpha=modelAlphas.get(name)??(streamed?0:255);visibility!.partAlpha[i]=alpha;nextAlphas.set(name,alpha);if(alpha<255)fadingIn=true;});
    modelAlphas=nextAlphas; } catch (error) { dispose(); throw error; }
  stage('visibility');
  // CTagManager: IDE tag models (flag 0x100000) draw their second material, the player's tag, at the tag's alpha;
  // CTagManager::SetupAtomic starts it at 0.
  const tagPlacements=new Map<string,{part:number;placement:number}>();
  parts.forEach((part,p)=>{if(!((part.definition?.flags??0)&0x100000))return;part.placements.forEach((placement,i)=>{tagPlacements.set(tagKey(placement.position),{part:p,placement:i});visibility!.setMaterialAlpha(p,i,1,0);});});
  const setTagAlpha=(key:string,alpha:number)=>{const at=tagPlacements.get(key);if(at&&!disposed)visibility?.setMaterialAlpha(at.part,at.placement,1,alpha);};
  try{if(options.vegetation){vegetation=new WalkingVegetation(parts,options.vegetation,area!,world,sources,regularPlacementIndices);root.add(vegetation.root);}}catch(error){dispose();throw error;}
  stage('vegetation');
  const loadedModels = new Set(parts.map(part => part.name.toLowerCase()));
  let objectData:ReadonlyMap<string,ObjectDataRecord>|undefined;
  let clock:{minutes:number;ambient?:[number,number,number];lightMultiplier:number;objectAmbient?:readonly number[]}|undefined;
  let nightOverride:number|undefined,view:{camera:VisibilityCamera;scale:number;wind?:NativeGrassWindState;simulateVegetation:boolean;tunnels?:{tunnels:boolean;outside:boolean}}|undefined;
  const setObjectData=(definitions?:ReadonlyMap<string,ObjectDataRecord>)=>{
    if(disposed)return;
    if(definitions!==objectData&&interiorGroups){retainedInteriorLayouts=interiorGroups.retainLayouts();interiorGroups=undefined;}
    objectData=definitions;
    // An interior swing door is a placed object, even when no script has
    // requested a handle. Keep its IPL body and visual together. Response 7
    // doors remain solid until their own unlock command.
    if(area!==0&&area!==13&&definitions)for(const [model,indices] of placementPartsByModel){
      const data=definitions.get(model)?.values;
      if(data?.specialCollisionResponse!==6)continue;
      for(const part of indices)placementBodies[part].forEach((object,placement)=>{
        const body=object.body,handle=object.sources.keys().next().value;
        if(handle===undefined||!body.isValid()||object.uprooted||swingDoors.has(object))return;
        if(!body.isDynamic()){
          for(const h of object.sources.keys()){
            const collider=world.getCollider(h);
            collider?.setDensity(0);
            collider?.setSolverGroups(SWING_DOOR_SOLVER_GROUPS);
          }
          body.setBodyType(RAPIER.RigidBodyType.Dynamic,true);
          forgetColliderReach(world,object.sources.keys());
          const inertia=data.turnMass??5;
          body.setAdditionalMassProperties(data.mass??5,{x:0,y:0,z:0},{x:inertia,y:inertia,z:inertia},{x:0,y:0,z:0,w:1},true);
          const air=data.airResistance??.99;
          body.setAngularDamping(air>.1&&air<1?-50*Math.log(air):0);
          body.lockTranslations(true,true);
          body.setEnabledRotations(false,true,false,true);
          body.sleep();
          shadowReceiversPending=true;
        }
        registerSwingDoor(body);
        swingDoors.set(object,{startAngle:0,moving:false,open:false});
        moving.set(object,{part,placement,handle,local:rotationOnly(parts[part].placements[placement])});
      });
    }
    // Some jambs use a box at the hinge instead of triangles. The panel
    // overlaps that box even at rest. Keep it solid for everyone else.
    if(swingDoors.size){
      const pivots=Array.from(swingDoors.keys(),door=>door.body.translation());
      const hinge=new RAPIER.Ball(.08);
      for(const [handle,source] of sources){
        if(source.source.kind!=='box')continue;
        const box=world.getCollider(handle);
        if(!box?.parent()?.isFixed())continue;
        const centre=box.translation();
        if(pivots.some(p=>Math.hypot(p.x-centre.x,p.z-centre.z)<.3&&
          Math.abs(p.y-centre.y)<2&&box.intersectsShape(hinge,{x:p.x,y:centre.y,z:p.z},{x:0,y:0,z:0,w:1})))
          box.setSolverGroups(DOOR_FRAME_SOLVER_GROUPS);
      }
    }
    for(const [handle,source] of sources)if(!source.procedural){const owner=placementOf.get(handle);source.entityKind=(owner&&parts[owner.part].nativeEntityKind)??placedEntityKind(source.modelName,definitions);}
  };
  const updateInteriorGroups:InstalledNativeScene['updateInteriorGroups']=(area,camera,playerFeet,driving)=>{
    if(disposed)return;
    if(area!==0&&!driving)interiorGroups??=new NativeInteriorGroups(parts,objectData,retainedInteriorLayouts);
    retainedInteriorLayouts=undefined;
    interiorGroups?.update(area,camera,playerFeet,driving);
  };
  const weaveRotation=new Quaternion(),weaveOffset=new Vector3(),weaveUp=new Vector3();
  const weaveObjects=(center:{x:number;y:number;z:number})=>{
    const candidates:WeaveObject[]=[];
    for(const entry of weavePlacements){
      const {handle,body,placement,offset,up}=entry,kind=sources.get(handle)?.entityKind;
      if(kind!=='dummy'&&kind!=='object'||!body.isEnabled()||!world.getCollider(handle)?.isEnabled())continue;
      const t=body.translation();
      // The collision host doesn't promote dummies to a separate pool. Use the same 80-unit population radius.
      if(kind==='dummy'&&(t.x-center.x)**2+(t.y-center.y)**2+(t.z-center.z)**2>=80**2){
        const [x,y,z]=placement.position;
        if((x-center.x)**2+(z-center.y)**2+(y+center.z)**2>=80**2)continue;
      }
      const q=body.rotation();weaveRotation.set(q.x,q.y,q.z,q.w);
      const d=weaveOffset.copy(offset).applyQuaternion(weaveRotation);
      candidates.push({position:{x:t.x,y:-t.z,z:t.y},point:{x:t.x+d.x,y:-t.z-d.z},upZ:weaveUp.copy(up).applyQuaternion(weaveRotation).y});
    }
    return candidates;
  };
  const barrierOffset=new Vector3(),barrierRotation=new Quaternion();
  const roadBarriers=()=>{
    const candidates:RoadBarrier[]=[];
    for(const {body,offset,radius} of barrierPlacements){
      // Disabling a collider doesn't remove the object from the scan. A smashed placement, however, leaves the world.
      if(!body.isValid()||!body.isEnabled())continue;
      const t=body.translation(),q=body.rotation(),d=barrierOffset.copy(offset).applyQuaternion(barrierRotation.set(q.x,q.y,q.z,q.w));
      candidates.push({position:{x:t.x,y:-t.z,z:t.y},centre:{x:t.x+d.x,y:-t.z-d.z,z:t.y+d.y},radius});
    }
    return candidates;
  };
  const shadowReceivers=(footprint:ShadowFootprint,projection?:import('three').Matrix4)=>{
    requireAsset(!disposed,'Imported shadow scene is disposed.');
    return nativeShadowReceivers(world,sources,footprint,{},projection);
  };
  let lastHour: number | undefined;
  const lastView={world:new Matrix4(),projection:new Matrix4(),scale:1,lod:1,far:0,coordinateSystem:0,reversedDepth:false,
    tunnels:false,outside:true,occluding:false};
  let viewNeedsRefresh=true,lastFadeTime:number|undefined,frameAcc=0;
  let lastPrelightFrame:number|undefined;
  const setTime = (minutes: number, ambient?: [number,number,number],lightMultiplier=1,objectAmbient?:readonly number[],frame?:number) => {
    if (disposed) return;
    requireAsset(Number.isFinite(minutes), 'Scene time must be finite.');
    requireAsset(Number.isFinite(lightMultiplier)&&lightMultiplier>=.6&&lightMultiplier<=1,'Invalid sun light multiplier.');
    requireAsset(!objectAmbient||objectAmbient.length===3&&objectAmbient.every(v=>Number.isFinite(v)&&v>=0),'Invalid placed entity ambient.');
    // Static IPL buildings and dummies use CEntity::SetupLighting. The
    // unreversed generated-light factor is explicitly neutral (1).
    entityLighting.enabled.value=!!objectAmbient;entityLighting.directMultiplier.value=.5;
    if(objectAmbient)entityLighting.color.value.set(objectAmbient[0],objectAmbient[1],objectAmbient[2]).multiplyScalar(.5*lightMultiplier);
    const balance = nativeDayNightBalance(minutes);
    buildingLighting.night.value = balance;
    buildingLighting.ambient.value.set(...(ambient ?? sampleTimecycle(minutes).ambient)).multiplyScalar(lightMultiplier);
    // Without a game frame the prelight takes the balance at once, as a newly created entity does. Once a game frame,
    // each model CRenderer::PreRender reaches runs CCustomBuildingDNPipeline::PreRenderUpdate.
    if(frame===undefined)visuals.forEach(visual => visual.setNight(balance));
    else if(frame!==lastPrelightFrame&&visibility){lastPrelightFrame=frame;const reached=visibility.partPreRendered;for(let i=0;i<visuals.length;i++)if(reached[i])visuals[i].preRenderUpdate(balance,frame);}
    vegetation?.setAmbient(buildingLighting.ambient.value.toArray());
    vegetation?.setEntityLighting(ambient??sampleTimecycle(minutes).ambient,objectAmbient,lightMultiplier);
    clock={minutes,ambient:ambient?[...ambient]:undefined,lightMultiplier,objectAmbient:objectAmbient?[...objectAmbient]:undefined};nightOverride=undefined;
    const hour = Math.floor(wrapMinutes(minutes) / 60); if (hour === lastHour) return;
    for (let i = 0; i < parts.length; i++) {
      const definition = parts[i].definition;
      if (definition?.section !== 'tobj' || definition.timeOn === undefined || definition.timeOff === undefined) continue;
      const { timeOn: from, timeOff: to } = definition;
      const inRange = from > to ? hour >= from || hour < to : hour >= from && hour < to;
      const counterpart = parts[i].timeCounterpart;
      const visible = inRange || !!counterpart && !loadedModels.has(counterpart.toLowerCase());
      visibility?.setPartEnabled(i,visible);
    }
    lastHour = hour;
  };
  // Renderer frame back to native: the placement matrix is rotateX(-π/2) × native.
  const toNative=new Matrix4().makeRotationX(Math.PI/2),nativeMatrix=new Matrix4();
  const litPlacements=()=>{
    if(disposed||!visibility)return [];
    return visibility.litInRange().map(({index,part,matrix})=>{
      let fixed=litStatic.get(matrix);
      // m_nRandomSeed is a rand() at creation; a hash of the entry keeps it stable across frames.
      if(!fixed){
        fixed={id:(index+1)*256,seed:(Math.imul(index+1,2654435761)>>>17)&0x7fff,name:parts[part].name.toLowerCase(),
          effects:parts[part].model.geometries.flatMap(g=>g.effects??[]),matrix:nativeMatrix.multiplyMatrices(toNative,matrix).elements.slice()};
        litStatic.set(matrix,fixed);
      }
      return fixed;
    });
  };
  let effectsVersion=0;
  const partNames=()=>parts.map(part=>part.name);
  const particlePlacements=()=>{
    const out:{key:string;name:string;position:[number,number,number];matrix:number[]}[]=[];
    parts.forEach((part,p)=>{
      const effects=part.model?.geometries.flatMap(g=>g.effects??[]).filter(e=>e.particle)??[];
      if(!effects.length)return;
      part.placements.forEach((placement,i)=>{
        const e=nativePlacementMatrix(placement).elements,matrix=[e[0],e[1],e[2],e[4],e[5],e[6],e[8],e[9],e[10],e[12],e[13],e[14]];
        effects.forEach((effect,k)=>out.push({key:`${p}:${i}:${k}`,name:effect.particle!,position:[...effect.position],matrix}));
      });
    });
    return out;
  };
  const escalatorPlacements=()=>{
    const out:{key:string;effect:import('../assets/twoDEffect').ModelEscalatorEffect;position:[number,number,number];matrix:number[]}[]=[];
    parts.forEach((part,p)=>{
      const effects=part.model?.geometries.flatMap(g=>g.effects??[]).filter(e=>e.escalator)??[];
      if(!effects.length)return;
      part.placements.forEach((placement,i)=>{
        const e=nativePlacementMatrix(placement).elements,matrix=[e[0],e[1],e[2],e[4],e[5],e[6],e[8],e[9],e[10],e[12],e[13],e[14]];
        effects.forEach((effect,k)=>out.push({key:`${p}:${i}:${k}`,effect:effect.escalator!,position:[...effect.position],matrix}));
      });
    });
    return out;
  };
  /** The parts whose models carry ped attractor effects, with those effects: fixed until effects are supplied. */

  /** A map entity keeps its source identity when a streamed window changes local part/placement indices. */
  const scriptPlacementKey=(part:ScenePart,index:number,placement:number)=>{
    const p=part.placements[placement];return placementKeys.get(`${index}:${placement}`)??JSON.stringify([part.name.toLowerCase(),p.modelId,p.interior,p.position,p.rotation]);
  };
  const scriptPlacementOwner=(key:string):{part:number;placement:number}|undefined=>{
    if(disposed)return undefined;
    const source=catalog?.entries.get(key);if(source)return {part:source.part,placement:source.placement};
    // Scenes without a source catalog use exact model/interior/pose identity, rather than rounded coordinates.
    let fields:unknown;try{fields=JSON.parse(key);}catch{return undefined;}
    if(!Array.isArray(fields)||fields.length!==5||typeof fields[0]!=='string')return undefined;
    for(const [index,part]of parts.entries())if(part.name.toLowerCase()===fields[0])for(let i=0;i<part.placements.length;i++)if(scriptPlacementKey(part,index,i)===key)return{part:index,placement:i};
    return undefined;
  };

  /** The placements of the named models (lower case) within `radius` of a native point: the dummies CObject would be
   * made from, for the script brains attached to their models. The heading is the placement's turn about the
   * vertical, degrees. */
  const modelPlacementsNear=(models:ReadonlySet<string>,x:number,y:number,radius:number)=>{
    const out:{key:string;model:string;position:[number,number,number];heading:number}[]=[],r2=radius*radius;
    if(disposed)return out;
    const nearbyParts=[...models].flatMap(model=>placementPartsByModel.get(model)??[]).sort((a,b)=>a-b);
    for(const index of nearbyParts){
      const part=parts[index];
      part.placements.forEach((placement,i)=>{
        const [px,py,pz]=placement.position;
        if((px-x)*(px-x)+(py-y)*(py-y)>r2)return;
        const e=nativePlacementMatrix(placement).elements;
        out.push({key:scriptPlacementKey(part,index,i),model:part.name,position:[px,py,pz],heading:Math.atan2(-e[4],e[5])*180/Math.PI});
      });
    }
    return out;
  };
  function* objectSearchPlacements(model:number|string|undefined,range?:{point:{x:number;y:number;z:number};radius:number}):Iterable<ObjectSearchPlacement>{
    if(disposed)return;
    const modelId=typeof model==='number'?model:undefined;
    const indexes=typeof model==='string'?placementPartsByModel.get(model.toLowerCase()):parts.keys();
    for(const index of indexes??[]){
      const part=parts[index],entityKind=part.nativeEntityKind??placedEntityKind(part.name,objectData);
      const regular=regularPlacementIndices[index];
      for(const [i,placement] of part.placements.entries()){
        if(modelId!==undefined&&placement.modelId!==modelId)continue;
        const object=placementBodies[index][i];
        if(range&&entityKind==='dummy'&&!object?.uprooted)continue;
        const [x,y,z]=placement.position,position={x,y,z};
        if(object?.uprooted){
          if(!object.body.isValid()||!object.body.isEnabled())continue;
          const p=object.body.translation();position.x=p.x;position.y=-p.z;position.z=p.y;
        }
        if(range&&!nativeWithinObjectRange(position,range.point,range.radius))continue;
        const kind=regular.length!==part.placements.length&&!regular.includes(i)?'lod'
          :object?.uprooted?'object':entityKind==='dummy'?'dummy':'building';
        if(range&&kind==='lod'||object&&!object.uprooted&&(!object.body.isValid()||!object.body.isEnabled()))continue;
        const key=scriptPlacementKey(part,index,i);
        if(!object&&takenWithoutBody.has(key))continue;
        const paint=kind==='building'&&((part.definition?.flags??0)&0x100000)?tagKey(placement.position):undefined;
        const m=visuals[index].root.children[i].matrix.elements;
        const extent=part.collision?.bounds??part.visibilityBounds?.bounds;
        if(!extent){yield {key,kind,position,tagKey:paint};continue;}
        const worldX=([x,y,z]:number[])=>m[0]*x+m[4]*y+m[8]*z+position.x;
        const worldY=([x,y,z]:number[])=>-m[2]*x-m[6]*y-m[10]*z+position.y;
        if(kind==='object'){
          const x=worldX(extent.center),y=worldY(extent.center),r=extent.radius;
          yield {key,kind,position,bounds:{minX:x-r,minY:y-r,maxX:x+r,maxY:y+r}};
          continue;
        }
        const [minX,minY,minZ]=extent.min,[maxX,maxY,maxZ]=extent.max;
        const corners=[[minX,minY,minZ],[maxX,maxY,maxZ],[maxX,minY,minZ],[minX,maxY,maxZ]];
        const xs=corners.map(worldX),ys=corners.map(worldY);
        yield {key,kind,position,tagKey:paint,bounds:{minX:Math.min(...xs),minY:Math.min(...ys),maxX:Math.max(...xs),maxY:Math.max(...ys)}};
      }
    }
  }
  const physicalObjectSearchCentre=new Vector3(),physicalObjectSearchRotation=new Quaternion();
  function* uprootedObjectOrigins(inRange?:(p:{x:number;y:number;z:number})=>boolean){
    if(disposed)return;
    for(const [object,owner] of uprootedPlacements){
      const body=object.body;
      if(!body.isValid()||!body.isEnabled())continue;
      const p=body.translation();
      if(inRange&&!inRange(p))continue;
      const part=parts[owner.part],extent=part.collision!.bounds,r=extent.radius,[x,y,z]=extent.center;
      // Uprooted bodies rotate the collision already baked at the IPL orientation.
      const q=body.rotation();
      physicalObjectSearchCentre.set(x,y,z).applyMatrix4(owner.local).applyQuaternion(physicalObjectSearchRotation.set(q.x,q.y,q.z,q.w));
      const cx=p.x+physicalObjectSearchCentre.x,cy=-(p.z+physicalObjectSearchCentre.z);
      yield {key:scriptPlacementKey(part,owner.part,owner.placement),bodyHandle:body.handle,position:p,radius:r,
        sectorBounds:{minX:cx-r,minY:cy-r,maxX:cx+r,maxY:cy+r}};
    }
  }
  function* physicalObjectSearchPlacements(point:{x:number;y:number},radius:number):Iterable<ObjectSearchPlacement>{
    const inRange=(p:{x:number;z:number})=>Math.abs(Math.fround(p.x-Math.fround(point.x)))<=radius&&Math.abs(Math.fround(-p.z-Math.fround(point.y)))<=radius;
    for(const {key,position:p,sectorBounds} of uprootedObjectOrigins(inRange)){
      yield {key,kind:'object',position:{x:p.x,y:-p.z,z:p.y},bounds:sectorBounds};
    }
  }
  const setModelPlacementDamaged=(key:string,damaged:boolean)=>{
   const owner=scriptPlacementOwner(key);
   return !!owner&&setPlantAtomic(owner.part,owner.placement,damaged);
  };
  /** A placement modelPlacementsNear listed (by its key) is taken out of the map, or put back: a script that moves the
   * CObject made from it draws and collides its own copy meanwhile. */
  const setModelPlacementTaken=(key:string,taken:boolean)=>{
    const owner=scriptPlacementOwner(key);if(!owner)return false;const {part,placement}=owner;
    const body=placementBodies[part][placement]?.body;
    if(body?.isValid())body.setEnabled(!taken);
    else if(taken)takenWithoutBody.add(key);else takenWithoutBody.delete(key);
    visibility?.setHidden(part,placement,taken);
    return true;
  };
  const setModelPlacementHidden=(key:string,hidden:boolean)=>{
    const owner=scriptPlacementOwner(key);if(!owner||!visibility)return false;const {part,placement}=owner;
    return visibility.setHidden(part,placement,hidden);
  };
  /** CEntity::FindTriggerPointCoors' lookup on a model: its EFFECT_TRIGGER_POINT of that index, in the model's own
   * space, or nothing. */
  const modelTriggerPoint=(model:string,index:number)=>{
    const name=model.toLowerCase(),part=parts.find(p=>p.name.toLowerCase()===name);
    return part?.model?.geometries.flatMap(g=>g.effects??[]).find(e=>e.triggerPoint===index)?.position;
  };
  const attractorKey=(entityKey:string,effect:number)=>`${entityKey}:attractor:${effect}`;
  const ensureAttractors=()=>{
    if(attractorParts?.version!==effectsVersion){
      const next:NonNullable<typeof attractorParts>={version:effectsVersion,parts:[],owners:new Map()};
      parts.forEach((part,index)=>{
        const effects=part.model?.geometries.flatMap(g=>g.effects??[]).filter(e=>e.attractor)??[];
        if(!effects.length)return;
        next.parts.push({part,index,effects});
        part.placements.forEach((_,i)=>{
          const entityKey=scriptPlacementKey(part,index,i),owner={part:index,placement:i,entityKey};
          effects.forEach((_,k)=>next.owners.set(attractorKey(entityKey,k),owner));
        });
      });
      attractorParts=next;
    }
    return attractorParts;
  };
  const attractorOwnerActive=(part:number,placement:number,entityKey:string)=>{
    const body=placementBodies[part][placement]?.body;
    return body?body.isValid()&&body.isEnabled():!takenWithoutBody.has(entityKey);
  };
  const mapAttractorExists=(key:string)=>{
    const owner=!disposed&&ensureAttractors().owners.get(key);
    return !!owner&&attractorOwnerActive(owner.part,owner.placement,owner.entityKey);
  };
  const attractorsNear=(x:number,y:number,radius:number,z?:number)=>{
    const out:WorldAttractor[]=[],r2=radius*radius;if(disposed)return out;
    ensureAttractors().parts.forEach(({part,index,effects})=>{
      part.placements.forEach((placement,i)=>{
        const [px,py,pz]=placement.position;
        if(z===undefined){if((px-x)*(px-x)+(py-y)*(py-y)>(radius+30)*(radius+30))return;}
        else if((px-x)*(px-x)+(py-y)*(py-y)+(pz-z)*(pz-z)>r2)return;
        const entityKey=scriptPlacementKey(part,index,i);
        if(!attractorOwnerActive(index,i,entityKey))return;
        const m=nativePlacementMatrix(placement),e=m.elements;
        const point=(v:[number,number,number]):[number,number,number]=>[e[0]*v[0]+e[4]*v[1]+e[8]*v[2]+e[12],e[1]*v[0]+e[5]*v[1]+e[9]*v[2]+e[13],e[2]*v[0]+e[6]*v[1]+e[10]*v[2]+e[14]];
        const dir=(v:[number,number,number]):[number,number,number]=>[e[0]*v[0]+e[4]*v[1]+e[8]*v[2],e[1]*v[0]+e[5]*v[1]+e[9]*v[2],e[2]*v[0]+e[6]*v[1]+e[10]*v[2]];
        effects.forEach((effect,k)=>{
          const position=point(effect.position);
          if(z===undefined&&(position[0]-x)*(position[0]-x)+(position[1]-y)*(position[1]-y)>r2)return;
          const a=effect.attractor!;
          out.push({key:attractorKey(entityKey,k),entityKey,entityOrigin:placement.position,model:part.name,modelId:placement.modelId,type:a.type,scriptName:a.scriptName,probability:a.probability,lookProbability:a.lookProbability,flags:a.flags,position,queueDir:dir(a.queueDir),useDir:dir(a.useDir),forwardDir:dir(a.forwardDir)});
        });
      });
    });
    return out;
  };
  const supplyEffects=(effects:Readonly<Record<string,import('../assets/twoDEffect').Model2dEffect[][]>>)=>{
    let supplied=0;
    for(const part of parts){
      const byGeometry=effects[part.name.toLowerCase()];if(!byGeometry||part.model.geometries.some(g=>g.effects))continue;
      part.model.geometries.forEach((g,i)=>{if(byGeometry[i]?.length){g.effects=byGeometry[i];supplied++;}});
    }
    if(supplied){litStatic.clear();visibility?.refreshLit();effectsVersion++;if(options.roadsigns)parts.forEach((part,p)=>{if(visuals[p])options.roadsigns!.attach(part.model,visuals[p].root.children);});}
    return supplied;
  };
  const updateView=(camera:VisibilityCamera,lowLodScale=1,wind?:NativeGrassWindState,simulateVegetation=true,tunnels:{tunnels:boolean;outside:boolean}={tunnels:false,outside:true})=>{
    if(disposed)return;
    if(wind)nativeGrassWind(wind.milliseconds,wind.wind,wind.seed);
    camera.updateWorldMatrix(true,false);
    // Even a small camera change can bring a placement across a frustum or LOD boundary.
    // Reuse the selection when the view and all inputs that affect it are unchanged.
    const {far,coordinateSystem,reversedDepth}=camera,lod=lodDistMultiplier(),occluding=!!options.occlusion?.active.length;
    const changed=viewNeedsRefresh||visibility!.needsUpdate||occluding||lastView.occluding||
      lowLodScale!==lastView.scale||lod!==lastView.lod||far!==lastView.far||coordinateSystem!==lastView.coordinateSystem||
      reversedDepth!==lastView.reversedDepth||tunnels.tunnels!==lastView.tunnels||tunnels.outside!==lastView.outside||
      !lastView.world.equals(camera.matrixWorld)||!lastView.projection.equals(camera.projectionMatrix);
    if(changed||fadingIn){
      let frames=0;
      if(fadingIn){
        const now=typeof performance!=='undefined'?performance.now():0;
        frameAcc+=lastFadeTime===undefined?0:Math.max(0,now-lastFadeTime)*30/1000;
        lastFadeTime=now;frames=Math.floor(frameAcc);frameAcc-=frames;
      }
      visibility!.update(camera,lowLodScale,tunnels,frames);
      if(fadingIn){
        const alphas=visibility!.partAlpha;
        fadingIn=false;
        parts.forEach((part,i)=>{modelAlphas.set(part.name.toLowerCase(),alphas[i]);if(alphas[i]<255)fadingIn=true;});
        // Apply the last alpha step on the next view update, even if the camera is stationary.
        if(!fadingIn){lastFadeTime=undefined;frameAcc=0;}
      }
      lastView.world.copy(camera.matrixWorld);lastView.projection.copy(camera.projectionMatrix);
      lastView.scale=lowLodScale;lastView.lod=lod;lastView.far=far;lastView.coordinateSystem=coordinateSystem;lastView.reversedDepth=reversedDepth;
      lastView.tunnels=tunnels.tunnels;lastView.outside=tunnels.outside;lastView.occluding=occluding;
      viewNeedsRefresh=false;
    }
    vegetation?.update(camera,nightOverride??buildingLighting.night.value,wind,simulateVegetation);view={camera,scale:lowLodScale,wind:wind?{...wind}:undefined,simulateVegetation,tunnels};
  };
  const setNight=(amount:number)=>{if(!disposed){visuals.forEach(v=>v.setNight(amount));nightOverride=amount;}};
  // Pooled sources are shared by successive windows, so each animator is advanced once per frame here.
  const uvAnimators=new Set(visuals.flatMap(v=>v.source.uvAnimators));
  const advanceUvAnimations=(seconds:number)=>{if(disposed||!(seconds>0))return;for(const animator of uvAnimators)animator.advance(seconds);};
  const prebuild=(nextParts:ScenePart[],datasetIdentity?:string):PrebuildJob|undefined=>{
    if(disposed||!catalog||datasetIdentity===undefined||datasetIdentity!==options.datasetIdentity)return undefined;
    // Keep the planned part order even if a caller replaces entries in the input array.
    nextParts=nextParts.slice();
    const collisionPlan=planSceneCollision(nextParts);
    const nextCatalog=catalogScenePlacements(nextParts,datasetIdentity,collisionPlan),plan=planSceneWindow(catalog,nextCatalog);
    const colliders=plan.added.filter(entry=>entry.physical);
    const addedCount=colliders.length;
    for(const {next} of plan.replaced)if(next.physical)colliders.push(next);
    if(colliders.length!==addedCount)colliders.sort((a,b)=>a.part-b.part||a.placement-b.placement);
    const visuals=new Map<number,Visual>(),physical=new Map<string,PhysicalObject>();
    const progress={parts:nextParts.length,partsDone:0,colliders:colliders.length,collidersDone:0};
    let done=false,gone=false,visibility:ReturnType<typeof sceneVisibility>|undefined,visibilityJob:ReturnType<typeof prepareSceneVisibility>|undefined;
    const dispose=()=>{gone=true;visibilityJob?.dispose();visibilityJob=undefined;visibility?.dispose();visibility=undefined;visuals.forEach(v=>v.dispose());visuals.clear();physical.forEach(o=>o.dispose());physical.clear();};
    const step=(budgetMs:number)=>{
      if(gone||disposed)return false;
      if(done)return true;
      const until=(typeof performance!=='undefined'?performance.now():0)+budgetMs;
      while(progress.partsDone<nextParts.length){
        const p=progress.partsDone,part=nextParts[p];
        part.textures=part.textures.map(texture=>pool.canonicalSource(texture));
        const visual=placedModelObjects(part.model,part.textures,part.placements,pool,{buildingLighting,worldLighting:true,ambient:entityLighting,flatten:true,staticWorldMatrices:true},{sources:sourcePool,key:residentModelKey(part.name,part.distantTextures)});
        visuals.set(p,visual);
        applyRenderPass(part,visual.root);
        progress.partsDone++;
        if((typeof performance!=='undefined'?performance.now():0)>=until)return false;
      }
      while(progress.collidersDone<colliders.length){
        const item=colliders[progress.collidersDone],part=nextParts[item.part];
        physical.set(item.key,prepareNativeCollision(world,part.collision!,part.placements[item.placement]));
        progress.collidersDone++;
        if((typeof performance!=='undefined'?performance.now():0)>=until)return false;
      }
      visibilityJob??=prepareSceneVisibility(nextParts,nextParts.map((_,p)=>visuals.get(p)!.root),options.occlusion,
        {cullEmptyParts:true,placementLinks:collisionPlan.nodes});
      visibility=visibilityJob.step(until);
      if(!visibility)return false;
      visibilityJob=undefined;
      done=true;return true;
    };
    return {step,result:()=>done&&!gone?{parts:nextParts,collisionPlan,catalog:nextCatalog,previousCatalog:catalog,plan,expectedPhysicalCount:colliders.length,visuals,physical,get visibility(){return visibility;},set visibility(v){visibility=v;},dispose}:undefined,dispose,progress};
  };
  const previewHandles=(prebuilt:PrebuiltWindow)=>{
    if(disposed||prebuilt.previousCatalog!==catalog||prebuilt.physical.size!==prebuilt.expectedPhysicalCount)return;
    const handles:number[]=[];
    for(const entry of prebuilt.plan.retained){
      if(!entry.physical)continue;
      const object=keyedPhysical.get(entry.key);if(!object)return;
      handles.push(...object.sources.keys());
    }
    for(const object of prebuilt.physical.values())handles.push(...object.sources.keys());
    return handles;
  };
  const replace:InstalledNativeScene['replace']=(nextParts,validate,datasetIdentity,nextVegetation,prebuilt,emptyExterior)=>{
    requireAsset(!disposed,'Cannot replace a disposed imported scene.');
    // Installation and state preparation are synchronous: no simulation step or
    // render may run while old and new colliders temporarily coexist.
    const usable=prebuilt&&datasetIdentity!==undefined&&prebuilt.catalog.dataset===datasetIdentity&&
      prebuilt.parts.length===nextParts.length&&prebuilt.parts.every((part,i)=>part===nextParts[i])?prebuilt:undefined;
    const collisionPlan=usable?.collisionPlan??planSceneCollision(nextParts);
    const nextCatalog=usable?.catalog??(datasetIdentity!==undefined?catalogScenePlacements(nextParts,datasetIdentity,collisionPlan):undefined);
    const reuse=new Map<string,PhysicalObject>();
    if(catalog&&nextCatalog){
      const plan=usable?.previousCatalog===catalog?usable.plan:planSceneWindow(catalog,nextCatalog);
      for(const entry of plan.retained){
        const object=keyedPhysical.get(entry.key);if(entry.physical&&object)reuse.set(entry.key,object);
      }
    }
    const sameDataset=datasetIdentity!==undefined&&datasetIdentity===options.datasetIdentity;
    const sharedNext=sameDataset?{textures:pool,sources:sourcePool,buildingLighting,entityLighting,
      interiorLayouts:interiorGroups?.retainLayouts()??retainedInteriorLayouts}:undefined;
    const next=buildNativeScene(world,scene,nextParts,{...options,datasetIdentity,emptyExterior,vegetation:nextVegetation??(sameDataset?options.vegetation:undefined)},reuse,{collisionPlan,catalog:nextCatalog},sharedNext,sameDataset?usable:undefined);
    const clockNow=()=>(typeof performance!=='undefined'?performance.now():0);let mark=clockNow();
    const lap=(name:string)=>{const now=clockNow();(next.buildStages as Record<string,number>)[name]=now-mark;mark=now;};
    try{
      next.setObjectData(objectData);
      if(clock)next.setTime(clock.minutes,clock.ambient,clock.lightMultiplier,clock.objectAmbient);
      if(nightOverride!==undefined)next.setNight(nightOverride);
      if(view)next.updateView(view.camera,view.scale,view.wind,view.simulateVegetation,view.tunnels);
      lap('setup');
      validate?.(next);
      requireAsset(physicsOwnership.get(next)!.active(),'Candidate scene was disposed during validation.');
      lap('validate');
    }catch(error){next.dispose();throw error;}
    // Borrowing never transfers ownership before all candidate validation passes.
    // Rollback destroys only newly allocated bodies. Commit moves each retained
    // body to the next owner before the previous owner retires its remainder.
    for(const object of reuse.values()){physical.delete(object);physicsOwnership.get(next)!.owned.add(object);}
    if(sameDataset&&ownsPool){ownsPool=false;poolOwnership.get(next)!.adopt();}
    dispose();lap('retire');return next;
  };
  const hasFixedShadowMesh=(object:PhysicalObject)=>{
    if(!object.body.isFixed()||!object.body.isEnabled())return false;
    for(const [handle,source] of object.sources)if(source.kind==='mesh'&&world.getCollider(handle)?.isEnabled())return true;
    return false;
  };
  const uprootPlacement=(handle:number,o:UprootPhysics)=>{
    const owner=placementOf.get(handle);if(disposed||!owner)return false;
    const body=owner.object.body;if(!body.isValid()||!body.isEnabled()||body.isDynamic())return false;
    if(hasFixedShadowMesh(owner.object))shadowReceiverRevision++;
    for(const h of owner.object.sources.keys()){const c=world.getCollider(h);if(c){c.setDensity(0);c.setRestitution(o.elasticity);}}
    body.setBodyType(RAPIER.RigidBodyType.Dynamic,true);forgetColliderReach(world,owner.object.sources.keys());
    owner.object.uprooted=true;
    // CObject's centre of mass is its origin, which is where the fixed body was placed.
    body.setAdditionalMassProperties(o.mass,{x:0,y:0,z:0},{x:o.turnMass,y:o.turnMass,z:o.turnMass},{x:0,y:0,z:0,w:1},true);
    body.setLinearDamping(o.damping);body.setAngularDamping(o.damping);
    body.setLinvel(o.linvel,true);body.setAngvel(o.angvel,true);
    const motion={part:owner.part,placement:owner.placement,handle,local:rotationOnly(parts[owner.part].placements[owner.placement])};
    moving.set(owner.object,motion);uprootedPlacements.set(owner.object,motion);
    return true;
  };
  const syncMoving=()=>{
    if(disposed)return [];
    const out:ReturnType<InstalledNativeScene['syncMoving']>=[];
    for(const [object,entry] of moving){
      const body=object.body;if(!body.isValid()){moving.delete(object);continue;}
      const t=body.translation(),r=body.rotation();
      movePlacementVisual(entry,t,r);
      out.push({handle:entry.handle,translation:{x:t.x,y:t.y,z:t.z},rotation:{x:r.x,y:r.y,z:r.z,w:r.w}});
    }
    return out;
  };
  /* CObject::ProcessControl (0x5A2130), once a 30 fps game frame: a loose prop averages its move and turn speed
   * (native units a frame) into m_vecForce and m_vecTorque; while both stay under TimeStep × 0.003 for more than 10
   * frames, it goes static again (SetIsStatic) with its speeds reset, so its uproot limit holds against the next hit. */
  const settleMoving=()=>{
    const settled:number[]=[];if(disposed)return settled;
    const limit=50/30*.003;
    for(const [object,entry] of moving){
      const body=object.body;if(!body.isValid()||!body.isDynamic())continue;
      const hinge=swingDoors.get(object);
      if(hinge){stepDoorHinge(body,hinge,0,1/30);continue;}
      const v=body.linvel(),w=body.angvel(),f=entry.force??{x:0,y:0,z:0},t=entry.torque??{x:0,y:0,z:0};
      entry.force={x:(f.x+v.x/50)/2,y:(f.y+v.y/50)/2,z:(f.z+v.z/50)/2};entry.torque={x:(t.x+w.x/50)/2,y:(t.y+w.y/50)/2,z:(t.z+w.z/50)/2};
      const moves=Math.hypot(entry.force.x,entry.force.y,entry.force.z)>=limit||Math.hypot(entry.torque.x,entry.torque.y,entry.torque.z)>=limit;
      entry.still=moves?0:(entry.still??0)+1;
      if(entry.still<=10)continue;
      body.setLinvel({x:0,y:0,z:0},false);body.setAngvel({x:0,y:0,z:0},false);body.setBodyType(RAPIER.RigidBodyType.Fixed,false);
      movePlacementVisual(entry,body.translation(),body.rotation());
      if(hasFixedShadowMesh(object))shadowReceiversPending=true;
      moving.delete(object);settled.push(entry.handle);
    }
    return settled;
  };
  const placementInfo=(handle:number)=>{
    const owner=placementOf.get(handle);if(disposed||!owner)return undefined;
    const part=parts[owner.part];return {part,placement:part.placements[owner.placement],sources:[...owner.object.sources.values()],uprooted:!!owner.object.uprooted};
  };
  const removePlacement=(handle:number)=>{
    const owner=placementOf.get(handle);if(disposed||!owner||!owner.object.body.isValid()||!owner.object.body.isEnabled())return undefined;
    if(hasFixedShadowMesh(owner.object))shadowReceiverRevision++;
    owner.object.body.setEnabled(false);visibility?.setHidden(owner.part,owner.placement,true);return {sources:[...owner.object.sources.values()],part:parts[owner.part]};
  };
  const setPlacementHidden=(handle:number,hidden:boolean)=>{
    const owner=placementOf.get(handle);if(disposed||!owner||!owner.object.body.isValid()||!owner.object.body.isEnabled()||!visibility)return false;
    return visibility.setHidden(owner.part,owner.placement,hidden);
  };
  const setObjectCollision=(object:PhysicalObject,on:boolean)=>{
    for(const [h,source] of object.sources){
      const collider=world.getCollider(h);if(!collider)continue;
      if(source.kind==='mesh'&&object.body.isFixed()&&object.body.isEnabled()&&collider.isEnabled()!==on){
        if(on)shadowReceiversPending=true;else shadowReceiverRevision++;
      }
      collider.setEnabled(on);
    }
  };
  const setPlacementCollision=(handle:number,on:boolean)=>{
    const owner=placementOf.get(handle);if(disposed||!owner)return false;
    setObjectCollision(owner.object,on);
    return true;
  };
  const setModelPlacementCollision=(key:string,on:boolean)=>{
    const owner=scriptPlacementOwner(key);if(!owner)return;
    const object=placementBodies[owner.part][owner.placement];if(object)setObjectCollision(object,on);
  };
  const setModelPlacementMaterialFlag=(key:string,flag:'scorched'|'drawLast',on:boolean)=>{
    const owner=scriptPlacementOwner(key);if(!owner||!visibility)return;
    if(flag==='scorched')visibility.setScorched(owner.part,owner.placement,on);
    else visibility.setDrawLast(owner.part,owner.placement,on);
  };
  const setPlacementScorched=(handle:number,on:boolean)=>{
    const owner=placementOf.get(handle);if(disposed||!owner||!visibility)return false;
    visibility.setScorched(owner.part,owner.placement,on);return true;
  };
  const setPlacementDrawLast=(handle:number,on:boolean)=>{
    const owner=placementOf.get(handle);if(disposed||!owner||!visibility)return false;
    visibility.setDrawLast(owner.part,owner.placement,on);return true;
  };
  const installed:InstalledNativeScene={ get parts(){return parts;},datasetIdentity:options.datasetIdentity, area:area!, root, sources, shadowReceivers, get shadowReceiverRevision(){return shadowReceiverRevision;}, syncShadowReceiverRevision, missingCollision, setObjectData, setTime, updateView, updateInteriorGroups, isProceduralInteriorActive:groupType=>interiorGroups?.hasType(groupType)??false, activeInteriorRooms:()=>interiorGroups?.activeRooms()??EMPTY_INTERIOR_ROOMS,  occludedCount:()=>visibility?.stats.occluded??0, escalatorPlacements, removePlacement, setPlacementHidden, setPlacementCollision, setPlacementScorched, setPlacementDrawLast, placementInfo, weaveObjects, roadBarriers, uprootPlacement, syncMoving, settleMoving, placementRadius:(handle:number)=>{const owner=placementOf.get(handle);return owner&&!disposed?parts[owner.part].collision?.bounds.radius:undefined;}, vegetation:()=>vegetation?.snapshot(), litPlacements, attractorsNear, mapAttractorExists, mapAttractorsNear:(x,y,z,radius)=>attractorsNear(x,y,radius,z), modelPlacementsNear, objectSearchPlacements, physicalObjectSearchPlacements, uprootedObjectOrigins, hasModelPlacement:key=>!disposed&&(catalog?.entries.has(key)??!!scriptPlacementOwner(key)), modelTriggerPoint, setModelPlacementDamaged, setModelPlacementTaken, setModelPlacementHidden, setModelPlacementCollision, setModelPlacementMaterialFlag, particlePlacements, tagKeys:()=>[...tagPlacements.keys()], setTagAlpha, get effectsVersion(){return effectsVersion;}, partNames, supplyEffects, visibleModels: () => disposed ? [] : visibility!.models(), placementsNear:(x:number,z:number,radius:number)=>disposed?[]:visibility!.near(x,z,radius), get visibleInstanceCount() { return disposed ? 0 : visibility!.count; }, instanceCount: instances, colliderCount: colliders, reusedColliderCount,reusedPlacementCount,get pooledModelCount(){return sourcePool.size;},get retiredModelCount(){return sourcePool.retiredCount;},get retiredModelMB(){return sourcePool.retiredMB;},retiredModels:()=>sourcePool.retiredModels(),buildStages:stages,prebuild,previewHandles,advanceUvAnimations,get uvAnimatorCount(){return uvAnimators.size;},setNight, dispose, replace };
  physicsOwnership.set(installed,{owned:physical,active:()=>!disposed});poolOwnership.set(installed,{adopt:()=>{ownsPool=true;}});return installed;
}
