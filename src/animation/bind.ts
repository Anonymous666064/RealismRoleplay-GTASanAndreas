import { matrixFromNative } from '../core/nativeArrays';
import { rootMotion, type RootMotionPolicy } from './rootMotion';
import { Matrix4, Object3D, Quaternion, SkinnedMesh, Sphere, Vector3 } from 'three';
import type { DffModel } from '../assets/dff';
import type { NativeAnimation } from '../assets/ifp';
import { animationTime, sampleTrack } from './sample';
type RestFrame = { rest: Matrix4; position: Vector3; scale: Vector3 } | { error: string };
export type LocalPoseVisitor=(target:Object3D,rotation:Quaternion,translation:Vector3|null,rest:Vector3,scale:Vector3)=>void;
/** Per model, what binding a clip needs of its frames and never changes between instances: frames by HAnim bone ID
 * and by trimmed lower-cased name, and each frame's validated rest decomposition. A pedestrian binds a dozen or more
 * clips as it spawns; searching every frame by name per track and re-decomposing the rest pose was most of that. */
const frameIndexes = new WeakMap<DffModel, { byBone: Map<number, number[]>; byName: Map<string, number[]>; rest: (RestFrame | undefined)[] }>();
function frameIndex(model: DffModel) {
  let index = frameIndexes.get(model);
  if (!index) {
    const byBone = new Map<number, number[]>(), byName = new Map<string, number[]>();
    model.frames.forEach((frame, i) => {
      const id = frame.hanim?.id; if (id !== undefined) { const list = byBone.get(id); if (list) list.push(i); else byBone.set(id, [i]); }
      const name = frame.name.trim().toLowerCase(), list = byName.get(name); if (list) list.push(i); else byName.set(name, [i]);
    });
    index = { byBone, byName, rest: [] }; frameIndexes.set(model, index);
  }
  return index;
}
/** The frame's rest transform decomposed, shared read-only by every binding of the model. */
function restFrame(model: DffModel, index: number): RestFrame {
  const cache = frameIndex(model).rest; let rest = cache[index];
  if (!rest) {
    const matrix = matrixFromNative(new Matrix4(), model.frames[index].matrix), position = new Vector3(), rotation = new Quaternion(), scale = new Vector3();
    matrix.decompose(position, rotation, scale);
    const recomposed = new Matrix4().compose(position, rotation, scale);
    rest = matrix.elements.some((n, i) => !Number.isFinite(recomposed.elements[i]) || Math.abs(n - recomposed.elements[i]) > 1e-5)
      ? { error: 'Animation does not support sheared or singular rest transforms.' } : { rest: matrix, position, scale };
    cache[index] = rest;
  }
  return rest;
}
/** The clip without the tracks that name a frame the model does not have, as RpAnimBlend leaves alone a track with
 * no matching node: a script's "_P" clips (the vending machine's, the food carts') carry a track for the prop in the
 * hand beside the ped's bones. */
export function withoutForeignTracks(model: DffModel, clip: NativeAnimation, aliases?: ReadonlyMap<string, string>): NativeAnimation {
  const frames = frameIndex(model);
  let changed = false;
  const known: NativeAnimation['tracks'] = [];
  for (const track of clip.tracks) {
    const name = track.name.trim().toLowerCase();
    const matches = track.boneId >= 0 ? frames.byBone.get(track.boneId) : frames.byName.get(name);
    if (matches?.length === 1) { known.push(track); continue; }
    changed = true;
    if (track.boneId >= 0 || matches) continue;
    const alias = aliases?.get(name);
    if (alias && frames.byName.get(alias)?.length === 1) {
      known.push({ ...track, name: alias });
      continue;
    }
    // Some name-bound IFP tracks include the HAnim tag in the name
    // (INTRO1B's bouquet). Only use it when both identifiers agree.
    const tagged = /^(.+?)\s*\(tag(\d+)\)$/.exec(name);
    if (!tagged) continue;
    const boneId = Number(tagged[2]), indices = frames.byBone.get(boneId);
    if (indices?.length === 1 && model.frames[indices[0]].name.trim().toLowerCase() === tagged[1])
      known.push({ ...track, boneId });
  }
  return changed ? { ...clip, tracks: known } : clip;
}
/** One instance's frame hierarchy excludes models attached below its bones (weapons, held props, jetpacks).
 * A wrapper containing two peer instances still visits both, so duplicate-frame validation remains effective. */
function traverseModel(root: Object3D, visit: (object: Object3D) => void) {
  const walk = (object: Object3D, inInstance: boolean) => {
    const boundary = object.userData.nativeModelRoot === true;
    if (object !== root && boundary && inInstance) return;
    visit(object);
    for (const child of object.children) walk(child, inInstance || boundary);
  };
  walk(root, false);
}
/** Bind a source-space clip to one model instance. Validation never changes the current pose. */
export function bindAnimation(model: DffModel, root: Object3D, clip: NativeAnimation, motionPolicy?: RootMotionPolicy) {
  const motion = motionPolicy ? rootMotion(clip, motionPolicy) : undefined;
  const motionTrack = motionPolicy ? clip.tracks[motionPolicy.track] : undefined;
  const anchor = new Vector3();
  const targets = new Map<number, Object3D>();
  traverseModel(root, object => {
    const index = object.userData.nativeFrame;
    if (Number.isInteger(index)) {
      if (targets.has(index)) throw new Error('Animation binding requires one model instance.');
      targets.set(index, object);
    }
  });
  const used = new Set<number>(), frames = frameIndex(model);
  const bindings = clip.tracks.filter(t => t.times.length).map(track => {
    const matches = (track.boneId >= 0 ? frames.byBone.get(track.boneId) : frames.byName.get(track.name.trim().toLowerCase())) ?? [];
    if (matches.length !== 1) throw new Error(`Missing or ambiguous animation bone: ${track.boneId >= 0 ? track.boneId : track.name}.`);
    const index = matches[0], target = targets.get(index);
    if (!target || used.has(index)) throw new Error('Animation tracks require distinct existing model frames.');
    used.add(index);
    const frame = restFrame(model, index);
    if ('error' in frame) throw new Error(frame.error);
    const { rest, position, scale } = frame;
    return { track, target, rest, position, scale, pose: { rotation: new Quaternion(), translation: null as Vector3 | null } };
  });
  if (!bindings.length) throw new Error('Animation has no nonempty tracks to bind.');
  const meshes: { mesh: SkinnedMesh; culled: boolean; sortingSphere: Sphere }[] = [];
  traverseModel(root, object => {
    if (!(object instanceof SkinnedMesh)) return;
    const atomic = model.atomics[object.userData.nativeAtomic];
    const bounds = atomic && model.geometries[atomic.geometry].morphBounds?.[0];
    // RenderWare's morph-sphere center is sufficient for depth sorting. Animated
    // meshes already disable culling; an unbounded radius keeps ray queries
    // conservative until updateBounds explicitly computes the current pose.
    const center = bounds ? new Vector3(...bounds.center) : new Vector3();
    meshes.push({mesh: object, culled: object.frustumCulled, sortingSphere: new Sphere(center, Infinity)});
  });
  const refresh = (animated: boolean, updateWorld = true) => {
    if (updateWorld) root.updateMatrixWorld(true);
    // Avoid CPU-skinning every vertex each frame. Exact bounds are computed on demand.
    for (const { mesh, culled, sortingSphere } of meshes) {
      mesh.boundingBox = null!;
      // A null sphere triggers CPU skinning in WebGLRenderer's sorting pass,
      // even with frustumCulled=false. Do not invalidate the sorting proxy.
      mesh.boundingSphere = animated ? sortingSphere : null!;
      mesh.frustumCulled = animated ? false : culled;
    }
  };
  const visitPose=(seconds:number,loop:boolean,visit:LocalPoseVisitor,include?:(target:Object3D)=>boolean)=>{
    const time=animationTime(clip,seconds,loop);
    for(const b of bindings){
      if(include&&!include(b.target))continue;
      sampleTrack(b.track,time,b.pose);
      if(motion&&b.track===motionTrack&&b.pose.translation){
        motion.anchor(b.position,anchor);
        for(const axis of motion.axes)b.pose.translation[axis]=anchor[axis];
      }
      visit(b.target,b.pose.rotation,b.pose.translation,b.position,b.scale);
    }
    return time;
  };
  return {
    trackCount: bindings.length,
    duration: clip.duration,
    rootMotion: motion,
    /** Matched nonempty tracks only, for per-bone partial association coverage. */
    poseTargets:bindings.map(b=>b.target) as readonly Object3D[],
    visitPose,
    markAnimated(){refresh(true,false);},
    /** `updateWorld` false leaves world matrices to the caller, which layers several clips and updates once. */
    sample(seconds: number, loop = true, updateWorld = true, include?: (target: Object3D) => boolean) {
      const time=visitPose(seconds,loop,(target,rotation,translation,position,scale)=>{
        // Native quaternion-to-matrix conventions match Three in source space.
        // Source translation is absolute local position; rotation-only tracks retain rest translation.
        target.matrix.compose(translation??position,rotation,scale);
        target.matrixWorldNeedsUpdate=true;
      }, include);
      refresh(true, updateWorld); return time;
    },
    updateBounds() { for (const { mesh } of meshes) { mesh.boundingSphere = null!; mesh.computeBoundingBox(); mesh.computeBoundingSphere(); } },
    restore() {
      for (const b of bindings) { b.target.matrix.copy(b.rest); b.target.matrixWorldNeedsUpdate = true; }
      refresh(false);
    },
  };
}
