import { Box3, Frustum, Matrix4, Sphere, Vector3, type Object3D, type PerspectiveCamera } from 'three';
import type { ScenePart } from '../assets/scene';
import { planSceneCollision, isDistanceBigBuilding, type SceneCollisionPlan } from '../assets/sceneCollision';
import { requireAsset } from '../assets/binary';
import { placementMatrix } from '../assets/placement';
import { placementFade, persistentNormalMaterials, type SharedNormalMaterials } from './placementFade';
import { distanceFadeAlpha, distanceFadeWidth } from './distanceFade';
import { lodDistMultiplier } from './lodDistance';

/** Loaded-scene distance fading and sphere-frustum selection. Source streaming/occlusion remain separate. */
/** COcclusion for the visibility pass: CRenderer::SetupEntityVisibility culls an on-screen entity IsEntityOccluded says
 * stands behind an active occluder (native axes: x, y north, z up). */
export interface SceneOcclusion {entityOccluded(center:readonly [number,number,number],radius:number,box:{min:readonly [number,number,number];max:readonly [number,number,number];toWorld:(p:readonly [number,number,number])=>readonly [number,number,number]}):boolean;readonly active:readonly unknown[];}
interface SceneVisibilityOptions {cullEmptyParts?:boolean;placementLinks?:SceneCollisionPlan['nodes']}
interface FrustumCell {bounds:Box3;count:number;outside:boolean}
const FRUSTUM_CELL_SIZE=64;

function visibilityEntry(part:ScenePart,partIndex:number,root:Object3D,index:number,distance:number) {
  const placement=part.placements[index];
  const object = root.children[index];
  const bounds = part.visibilityBounds?.bounds ?? part.collision?.bounds;
  const matrix = placementMatrix(placement);
  let sphere: Sphere | undefined;
  if (bounds) {
    requireAsset(Number.isFinite(bounds.radius) && bounds.radius >= 0 && bounds.center.every(Number.isFinite), 'Invalid scene visibility sphere.');
    sphere = new Sphere(new Vector3(...bounds.center), bounds.radius).applyMatrix4(matrix);
  } else {
    // Static imported geometry fallback. Empty/unknown bounds remain conservative.
    const box = new Box3().setFromObject(object);
    if (!box.isEmpty()) sphere = box.getBoundingSphere(new Sphere());
  }
  // The native bounding box and modelling matrix for CEntity::IsEntityOccluded (a sphere box without collision bounds).
  const boxMin:[number,number,number]=bounds?.min?[bounds.min[0],bounds.min[1],bounds.min[2]]:[-(sphere?.radius??0),-(sphere?.radius??0),-(sphere?.radius??0)],boxMax:[number,number,number]=bounds?.max?[bounds.max[0],bounds.max[1],bounds.max[2]]:[sphere?.radius??0,sphere?.radius??0,sphere?.radius??0];
  const occluderBox={min:boxMin,max:boxMax,toWorld:(p:readonly [number,number,number])=>{const e=matrix.elements,x=e[0]*p[0]+e[4]*p[1]+e[8]*p[2]+e[12],y=e[1]*p[0]+e[5]*p[1]+e[9]*p[2]+e[13],z=e[2]*p[0]+e[6]*p[1]+e[10]*p[2]+e[14];return [x,-z,y] as const;}};
  return {
    object, root, part: partIndex, sphere, cell:undefined as FrustumCell|undefined, interior: placement.interior, occluderBox, occluderMatrix: matrix,
    occluderCenter:sphere?[sphere.center.x,-sphere.center.z,sphere.center.y] as [number,number,number]:undefined,
    origin: new Vector3(placement.position[0], placement.position[2], -placement.position[1]),
    // Missing parent model data does not erase the source relationship.
    hasLod:placement.lodIndex>=0,
    /** CFileObjectInstance's m_bTunnel (0x800) and m_bTunnelTransition (0x1000). */
    tunnel:(placement.instanceType&0x800)!==0,tunnelTransition:(placement.instanceType&0x1000)!==0,
    distance, radius: bounds?.radius ?? sphere?.radius ?? 0, bigBuilding: isDistanceBigBuilding(distance),
    parent: -1, children: [] as number[], selected: true, covered: false,
    /** Chosen by distance and LOD, whether or not in the frustum: CRenderer's visible and in-range lists that
     * CEntity::PreRender runs over. Kept for entries whose model has 2d effect lights. */
    inRange: false,
    /** A placement smashed or broken in play stays hidden until the region reloads. */
    removed: false,
  };
}

/** The candidate scene can prepare bounds and fades across frames before exposing the complete LOD graph. */
export function prepareSceneVisibility(parts:ScenePart[],roots:Object3D[],occlusion?:SceneOcclusion,options?:SceneVisibilityOptions) {
  // Keep timed model eligibility separate from visibility in the current camera view.
  const partEnabled=options?.cullEmptyParts?roots.map(root=>root.visible):undefined;
  const links=options?.placementLinks??planSceneCollision(parts).nodes;
  const entries:ReturnType<typeof visibilityEntry>[]=[],offsets:number[]=[];
  const fades:ReturnType<typeof placementFade>[]=[];
  const cells=new Map<string,FrustumCell>();
  const sphereBounds=new Box3();
  // Flag-dependent normal materials are shared by placements of a part in one interior. Tags keep their own
  // copies so CTagManager can set the alpha of each tag's second material independently.
  const sharedNormals=new Map<string,SharedNormalMaterials>();
  const preparation=(function*(){
    for(const [partIndex,part] of parts.entries()){
      const root=roots[partIndex],distance=part.definition?.drawDistance??Infinity,flags=part.definition?.flags??0;
      offsets.push(entries.length);
      requireAsset(distance>=0&&(Number.isFinite(distance)||distance===Infinity),'Invalid scene draw distance.');
      root.updateMatrixWorld(true);
      for(let i=0;i<part.placements.length;i++){
        const entry=visibilityEntry(part,partIndex,root,i,distance);
        const sphere=entry.sphere;
        // Large landmarks would keep a whole cell in view even when its smaller placements are off screen.
        if(sphere&&sphere.radius<=FRUSTUM_CELL_SIZE/2){
          const key=`${Math.floor(sphere.center.x/FRUSTUM_CELL_SIZE)},${Math.floor(sphere.center.z/FRUSTUM_CELL_SIZE)}`;
          let cell=cells.get(key);
          if(!cell){cell={bounds:new Box3(),count:0,outside:false};cells.set(key,cell);}
          cell.bounds.union(sphere.getBoundingBox(sphereBounds));
          cell.count++;
          entry.cell=cell;
        }
        let shared:SharedNormalMaterials|undefined;
        if(!(flags&0x100000)){
          const key=`${partIndex}:${entry.interior}`;
          shared=sharedNormals.get(key);
          if(!shared){shared=persistentNormalMaterials(flags,entry.interior);sharedNormals.set(key,shared);}
        }
        fades.push(placementFade(entry.object,flags,entry.interior,true,shared));
        entries.push(entry);
        if(entries.length%8===0)yield;
      }
    }
    // Let the caller check the budget before linking the finished entries.
    yield;
  })();
  let disposed=false,visibility:ReturnType<typeof finishSceneVisibility>|undefined;
  const dispose=()=>{
    if(disposed)return;
    disposed=true;
    preparation.return();
    partEnabled?.forEach((enabled,i)=>{roots[i].visible=enabled;});
    for(const fade of fades)fade.dispose();
    sharedNormals.clear();
    cells.clear();
  };
  const step=(deadline:number)=>{
    if(disposed)return;
    if(visibility)return visibility;
    while(!preparation.next().done)if(performance.now()>=deadline)return;
    const frustumCells=[...cells.values()].filter(cell=>cell.count>=3);
    cells.clear();
    // Leave a margin for rounding at plane boundaries. Individual sphere tests own boundary decisions.
    for(const cell of frustumCells)cell.bounds.expandByScalar(.001);
    visibility=finishSceneVisibility({parts,roots,entries,offsets,fades,links,partEnabled,occlusion,frustumCells,dispose});
    return visibility;
  };
  return {step,dispose};
}

function finishSceneVisibility({parts,roots,entries,offsets,fades,links,partEnabled,occlusion,frustumCells,dispose}:{
  parts:ScenePart[];
  roots:Object3D[];
  entries:ReturnType<typeof visibilityEntry>[];
  offsets:number[];
  fades:ReturnType<typeof placementFade>[];
  links:SceneCollisionPlan['nodes'];
  partEnabled?:boolean[];
  occlusion?:SceneOcclusion;
  frustumCells:FrustumCell[];
  dispose:()=>void;
}) {
  const stats={occluded:0};
  for (const node of links.values()) {
    const target = node.target && links.get(node.target);
    if (!target) continue;
    const child = offsets[node.part] + node.placement, parent = offsets[target.part] + target.placement;
    entries[child].parent = parent; entries[parent].children.push(child);
  }
  // Child-first order is independent of model grouping and uses no recursive stack.
  const pending = entries.map(e => e.children.length), order: number[] = [];
  pending.forEach((count, i) => { if (!count) order.push(i); });
  for (let i = 0; i < order.length; i++) {
    const parent = entries[order[i]].parent;
    if (parent >= 0 && --pending[parent] === 0) order.push(parent);
  }
  // Models with 2d effect lights (ProcessLightsForEntity), by part.
  let litParts: boolean[] = [];
  let lit:{index:number;part:number;placement:number;matrix:Matrix4}[]=[];
  let needsUpdate=false;
  /** Recount after 2d effects arrive for models that were installed without them. */
  const refreshLit = () => {
    litParts = parts.map(part => !!part.model?.geometries.some(g => g.effects?.some(e => e.light || e.type === 4)));
    lit=[];
    for(const [index,{part,object}] of entries.entries()){
      if(litParts[part])lit.push({index,part,placement:index-offsets[part],matrix:object.matrix});
    }
    needsUpdate=true;
  };
  refreshLit();
  const frustum = new Frustum(), projectionView = new Matrix4(), cameraPosition = new Vector3();
  /** CBaseModelInfo::m_nAlpha per part: a model streamed in starts at 0 and gains 16 a game frame while drawn
   * (IncreaseAlpha), snapping to 255 when none of it is on screen; an entity's fade alpha is it times the distance
   * fade, and until it reaches 255 the model counts as fading, so its LOD keeps drawing under it. */
  const partAlpha: number[] = parts.map(() => 255);
  const partRendered: boolean[] = parts.map(() => false);
  /** Parts CRenderer::PreRender reaches after the last update: drawn, or an off-screen lit placement in range (the
   * invisible list holds entities with pre-render effects). CEntity::PreRender runs a model's per-frame work for them. */
  const partPreRendered: boolean[] = parts.map(() => false);
  const covered = (child:number) => entries[child].covered;
  const update = (camera: PerspectiveCamera,lowLodScale=1,tunnels:{tunnels:boolean;outside:boolean}={tunnels:false,outside:true},frames=1) => {
    partRendered.fill(false);partPreRendered.fill(false);
    requireAsset(Number.isFinite(lowLodScale)&&lowLodScale>=0&&lowLodScale<=9,'Invalid low-LOD scale.');
    camera.updateWorldMatrix(true, false);
    cameraPosition.setFromMatrixPosition(camera.matrixWorld);
    projectionView.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
    frustum.setFromProjectionMatrix(projectionView, camera.coordinateSystem, camera.reversedDepth);
    for(const cell of frustumCells)cell.outside=!frustum.intersectsBox(cell.bounds);
    stats.occluded=0;
    // TheCamera.m_fLODDistMultiplier: the draw distance setting's share.
    const lodMultiplier=lodDistMultiplier();
    const activeOcclusion=occlusion?.active.length?occlusion:undefined;
    for (const index of order) {
      const entry = entries[index];
      const childRendered = entry.children.some(covered);
      const tunnelHidden = !entry.tunnelTransition && !(entry.tunnel ? tunnels.tunnels : tunnels.outside);
      if (entry.removed || !(partEnabled?.[entry.part]??entry.root.visible) || childRendered || tunnelHidden) {
        entry.selected = entry.object.visible = entry.inRange = false;
        entry.covered = childRendered;
        continue;
      }
      const sphere = entry.sphere;
      let onScreen = !sphere || (!entry.cell?.outside && frustum.intersectsSphere(sphere));
      if (onScreen&&entry.occluderCenter&&activeOcclusion?.entityOccluded(entry.occluderCenter,entry.radius,entry.occluderBox)) {
        stats.occluded++;
        onScreen = false;
      }
      // Off-screen and occluded placements only need a distance test for pre-render effects.
      if (!onScreen && !litParts[entry.part]) {
        entry.selected = entry.covered = entry.object.visible = entry.inRange = false;
        continue;
      }
      const origin = entry.parent < 0 ? entry.origin : entries[entry.parent].origin;
      const baseRange = Math.min(entry.distance * lodMultiplier, camera.far + entry.radius);
      const width = distanceFadeWidth(baseRange,entry.distance,entry.hasLod);
      const bigRoot = !entry.hasLod && (entry.children.length > 0 || entry.bigBuilding);
      const range = bigRoot ? Math.fround(baseRange * lowLodScale) : baseRange;
      const distance = origin.distanceTo(cameraPosition);
      const distanceAlpha = Number.isFinite(entry.distance) ? distanceFadeAlpha(distance,range,entry.distance,entry.hasLod,width) : distance < range ? 255 : 0;
      entry.inRange = distanceAlpha > 0;
      entry.selected = entry.object.visible = onScreen && entry.inRange;
      if (!onScreen) {
        entry.covered = false;
        if (entry.inRange) partPreRendered[entry.part] = true;
        continue;
      }
      const modelAlpha = partAlpha[entry.part], alpha = modelAlpha < 255 ? Math.trunc(distanceAlpha * modelAlpha / 255) : distanceAlpha;
      const fading = Number.isFinite(entry.distance) && distance >= range + 20 - width || modelAlpha < 255;
      entry.covered = entry.selected && !fading;
      if (entry.selected) { partRendered[entry.part] = partPreRendered[entry.part] = true; fades[index].setAlpha(alpha, fading); fades[index].setDistance(distance); }
    }
    needsUpdate = false;
    for (let part=0;part<partAlpha.length;part++) {
      if(partEnabled)roots[part].visible=partRendered[part];
      const alpha=partAlpha[part];
      if(alpha>=255)continue;
      const next=partRendered[part]?Math.min(255,alpha+16*frames):255;
      if(next!==alpha){partAlpha[part]=next;needsUpdate=true;}
    }
  };
  const setPartEnabled=(part:number,enabled:boolean)=>{
    const root=roots[part];
    if((partEnabled?.[part]??root.visible)===enabled)return;
    if(partEnabled)partEnabled[part]=enabled;
    root.visible=enabled;
    needsUpdate=true;
  };
  const setHidden = (part: number, placement: number, hidden: boolean) => {
    const entry = entries[offsets[part] + placement];
    if (!entry || entry.part !== part) return false;
    if (entry.removed !== hidden) {
      entry.removed = hidden;
      if (hidden) entry.object.visible = entry.inRange = false;
      needsUpdate = true;
    }
    return true;
  };
  /** Rigid motion of an uprooted prop: its visual, culling bounds and fade origin follow `matrix`. */
  const homes=new Map<number,{matrix:Matrix4;inverse:Matrix4;sphere?:Sphere;origin:Vector3}>(),motion=new Matrix4();
  const move=(part:number,placement:number,matrix:Matrix4)=>{
    const index=offsets[part]+placement,entry=entries[index];if(!entry||entry.part!==part)return false;
    let home=homes.get(index);
    if(!home){
      home={matrix:entry.object.matrix.clone(),inverse:entry.object.matrix.clone().invert(),sphere:entry.sphere?.clone(),origin:entry.origin.clone()};homes.set(index,home);
      // A moving prop can leave its original cell, even when that cell remains outside the camera.
      entry.cell=undefined;
    }
    motion.multiplyMatrices(matrix,home.inverse);
    entry.object.matrix.copy(matrix);entry.object.updateMatrixWorld(true);
    entry.occluderMatrix.copy(matrix);
    if(entry.sphere&&home.sphere&&entry.occluderCenter){
      const center=entry.sphere.center.copy(home.sphere.center).applyMatrix4(motion);
      entry.occluderCenter[0]=center.x;entry.occluderCenter[1]=-center.z;entry.occluderCenter[2]=center.y;
    }
    entry.origin.copy(home.origin).applyMatrix4(motion);
    needsUpdate=true;
    return true;
  };
  /** The lit entries in range after the last update, as part and placement indices. */
  const litInRange = () => lit.filter(({index}) => entries[index].inRange);
  /** A placement's material-slot alpha (see placementFade.setMaterialAlpha). */
  const setMaterialAlpha=(part:number,placement:number,slot:number,alpha:number)=>{const i=offsets[part]+placement;if(entries[i]?.part===part)fades[i].setMaterialAlpha(slot,alpha);};
  const setScorched=(part:number,placement:number,state:boolean)=>{const i=offsets[part]+placement;if(entries[i]?.part===part)fades[i].setScorched(state);};
  const setDrawLast=(part:number,placement:number,state:boolean)=>{const i=offsets[part]+placement;if(entries[i]?.part===part)fades[i].setDrawLast(state);};
  return { partAlpha, partPreRendered, update, setPartEnabled, setHidden, move, setMaterialAlpha, setScorched, setDrawLast, litInRange, refreshLit, stats, get needsUpdate() { return needsUpdate; }, dispose, get count() { return entries.reduce((n, e) => n + Number(e.root.visible && e.object.visible), 0); },
    models: () => parts.flatMap((part, i) => entries.some(e => e.part === i && e.root.visible && e.object.visible) ? [part.name] : []),
    /** Dev probe: placements within `radius` of a renderer-space point, with their visibility and LOD state. */
    near: (x: number, z: number, radius: number) => entries.flatMap(e => { const d = Math.hypot(e.origin.x - x, e.origin.z - z); return d <= radius ? [{ name: parts[e.part].name, distance: +d.toFixed(1), visible: e.root.visible && e.object.visible, selected: e.selected, covered: e.covered, hasLod: e.hasLod, parent: e.parent >= 0 ? parts[entries[e.parent].part].name : null, children: e.children.length, drawDistance: e.distance, y: +e.origin.y.toFixed(1) }] : []; }) };
}

export function sceneVisibility(parts:ScenePart[],roots:Object3D[],occlusion?:SceneOcclusion,options?:SceneVisibilityOptions) {
  const preparation=prepareSceneVisibility(parts,roots,occlusion,options);
  try{return preparation.step(Infinity)!;}
  catch(error){preparation.dispose();throw error;}
}
