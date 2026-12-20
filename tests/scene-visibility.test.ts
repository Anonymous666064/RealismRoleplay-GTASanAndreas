import { expect, test, vi } from 'vitest';
import { BoxGeometry, Frustum, Group, Mesh, MeshBasicMaterial, PerspectiveCamera } from 'three';
import { prepareSceneVisibility, sceneVisibility } from '../src/render/sceneVisibility';
import type { ScenePart } from '../src/assets/scene';
import { placementMatrix } from '../src/assets/placement';

function fixture(distances: number[], parents: number[]) {
  const parts = distances.map((distance, i) => ({ name: `model${i}`, collision: undefined,
    definition: { id: i, model: `model${i}`, dictionary: 'x', section: 'objs', drawDistance: distance },
    placements: [{ modelId: i, modelName: `model${i}`, instanceType: 0, interior: 0, position: [0, 0, 0], rotation: [0, 0, 0, 1], lodIndex: parents[i] }],
    sourceRefs: [{ namespace: 'primary', index: i, format: 'text', sourceName: 'test.ipl', ...(parents[i] >= 0 ? { lodTarget: { namespace: 'primary', index: parents[i] } } : {}) }],
  })) as ScenePart[];
  const roots = parts.map(() => { const root = new Group(); root.add(new Group()); return root; });
  const camera = new PerspectiveCamera(55, 1, .1, 650), visibility = sceneVisibility(parts, roots);
  return { parts, roots, camera, visibility };
}

test('visibility preparation yields before publishing and can restore a partial build', () => {
  const f = fixture([400,...Array<number>(10).fill(100)], [-1,...Array<number>(10).fill(0)]);
  const geometry=new BoxGeometry(),original=new MeshBasicMaterial();
  const meshes=f.roots.map(root=>{
    const mesh=new Mesh(geometry,original);root.children[0].add(mesh);return mesh;
  });
  const interrupted=prepareSceneVisibility(f.parts,f.roots);
  expect(interrupted.step(0)).toBeUndefined();
  expect(meshes[0].material).not.toBe(original);
  expect(meshes.at(-1)!.material).toBe(original);
  interrupted.dispose();
  expect(interrupted.step(Infinity)).toBeUndefined();
  expect(meshes.every(mesh=>mesh.material===original)).toBe(true);

  const continued=prepareSceneVisibility(f.parts,f.roots);
  expect(continued.step(0)).toBeUndefined();
  const visibility=continued.step(Infinity)!;
  visibility.update(f.camera);
  expect(visibility.models()).toEqual(f.parts.slice(1).map(part=>part.name));
  f.camera.position.x=120;f.camera.lookAt(0,0,0);visibility.update(f.camera);
  expect(visibility.models()).toEqual([f.parts[0].name]);
  visibility.dispose();geometry.dispose();original.dispose();
});

test('distance selection fades detailed children across the nominal boundary before replacing them', () => {
  const { roots, camera, visibility } = fixture([100, 400], [1, -1]);
  camera.position.x = 99.99; visibility.update(camera); expect(visibility.models()).toEqual(['model0']);
  camera.position.x = 100; visibility.update(camera); expect(visibility.models()).toEqual(['model0', 'model1']);
  camera.position.x = 120; visibility.update(camera); expect(visibility.models()).toEqual(['model1']);
  camera.position.x = 420; visibility.update(camera); expect(visibility.count).toBe(0);
  camera.position.x = 10; roots[0].visible = false; visibility.update(camera); expect(visibility.models()).toEqual(['model1']);
  roots[0].visible = true; visibility.update(camera); expect(visibility.models()).toEqual(['model0']);
});

test('shared and nested replacements propagate rendered children independently of model order', () => {
  const { roots, camera, visibility } = fixture([500, 200, 50, 80], [-1, 0, 1, 1]);
  visibility.update(camera); expect(visibility.models()).toEqual(['model2', 'model3']);
  camera.position.x = 60; visibility.update(camera); expect(visibility.models()).toEqual(['model2', 'model3']);
  camera.position.x = 100; visibility.update(camera); expect(visibility.models()).toEqual(['model1']);
  camera.position.x = 200; visibility.update(camera); expect(visibility.models()).toEqual(['model0', 'model1']);
  camera.position.x = 220; visibility.update(camera); expect(visibility.models()).toEqual(['model0']);
  roots[0].visible = false; visibility.update(camera); expect(visibility.count).toBe(0);
});

test('distance uses the resolved parent origin in converted coordinates and bounds extend far clipping', () => {
  const f = fixture([20, 500], [1, -1]);
  f.parts[1].placements[0].position = [100, 200, 5];
  const visibility = sceneVisibility(f.parts, f.roots);
  f.camera.position.set(100, 5, -200); visibility.update(f.camera); expect(visibility.models()).toEqual(['model0']);
  f.camera.position.set(0, 0, 0); visibility.update(f.camera); expect(visibility.models()).toEqual(['model1']);
  const a = fixture([500], [-1]); a.parts[0].visibilityBounds = { bounds: { min: [-10,-10,-10], max: [10,10,10], center: [0,0,0], radius: 10 }, sourceModel: 'donor', inherited: true };
  const bounded = sceneVisibility(a.parts, a.roots); a.camera.far = 100;
  a.camera.position.x = 109; a.camera.lookAt(0, 0, 0); a.camera.updateProjectionMatrix(); bounded.update(a.camera); expect(bounded.count).toBe(1);
  a.camera.position.x = 111; bounded.update(a.camera); expect(bounded.count).toBe(0);
});

function bound(part: ScenePart, center: [number, number, number], radius = 1) {
  part.visibilityBounds = { bounds: { min: [-radius,-radius,-radius], max: [radius,radius,radius], center, radius }, sourceModel: part.name, inherited: false };
}

test('off-screen children do not suppress an on-screen replacement and camera turns refresh coverage', () => {
  const f = fixture([100, 300], [1, -1]);
  bound(f.parts[0], [20, 10, 0]); bound(f.parts[1], [0, 10, 0], 4);
  const visibility = sceneVisibility(f.parts, f.roots);
  visibility.update(f.camera); expect(visibility.models()).toEqual(['model1']);
  f.camera.lookAt(20, 0, -10); visibility.update(f.camera); expect(visibility.models()).toEqual(['model0']);
  f.camera.lookAt(0, 0, -10); visibility.update(f.camera); expect(visibility.models()).toEqual(['model1']);
  f.camera.lookAt(0, 0, 10); visibility.update(f.camera); expect(visibility.count).toBe(0);
});

test('empty render groups can be culled independently of timed eligibility and off-screen effects', () => {
  const f = fixture([100, 100], [-1, -1]);
  bound(f.parts[0], [20, 10, 0]);
  bound(f.parts[1], [0, 10, 0]);
  f.parts[0].model = { geometries: [{ effects: [{ type: 4 }] }] } as ScenePart['model'];
  const visibility = sceneVisibility(f.parts, f.roots, undefined, { cullEmptyParts: true });

  visibility.update(f.camera);
  expect(f.roots.map(root => root.visible)).toEqual([false, true]);
  expect(visibility.partPreRendered).toEqual([true, true]);
  expect(visibility.litInRange().map(entry => entry.part)).toEqual([0]);

  f.camera.lookAt(20, 0, -10);
  visibility.update(f.camera);
  expect(f.roots.map(root => root.visible)).toEqual([true, false]);
  visibility.setPartEnabled(0, false);
  visibility.update(f.camera);
  expect(f.roots.map(root => root.visible)).toEqual([false, false]);
  expect(visibility.litInRange()).toEqual([]);
  visibility.setPartEnabled(0, true);
  visibility.update(f.camera);
  expect(visibility.models()).toEqual(['model0']);
  visibility.dispose();
  expect(f.roots.map(root => root.visible)).toEqual([true, true]);
});

test('source sphere centers follow placement rotation and inherited bounds use the receiving placement', () => {
  const f = fixture([300], [-1]); bound(f.parts[0], [10, 0, 0]);
  f.parts[0].visibilityBounds!.inherited = true;
  // Inverse IPL rotation turns native +X into +Y, then axis conversion maps it to world -Z.
  f.parts[0].placements[0].rotation = [0, 0, -Math.SQRT1_2, Math.SQRT1_2];
  const visibility = sceneVisibility(f.parts, f.roots);
  visibility.update(f.camera); expect(visibility.count).toBe(1);
  f.camera.lookAt(10, 0, 0); visibility.update(f.camera); expect(visibility.count).toBe(0);
});

test('frustum eligibility responds to projection changes and rejects malformed source spheres', () => {
  const f = fixture([300], [-1]); bound(f.parts[0], [8, 10, 0]);
  const visibility = sceneVisibility(f.parts, f.roots);
  visibility.update(f.camera); expect(visibility.count).toBe(0);
  f.camera.aspect = 2; f.camera.updateProjectionMatrix(); visibility.update(f.camera); expect(visibility.count).toBe(1);
  f.parts[0].visibilityBounds!.bounds.radius = NaN;
  expect(() => sceneVisibility(f.parts, f.roots)).toThrow('visibility sphere');
});

test('each eligible placement is tested against the frustum once',()=>{
 const f=fixture([100,100,300],[-1,-1,-1]);
 bound(f.parts[0],[0,10,0]);bound(f.parts[1],[0,20,0]);bound(f.parts[2],[40,10,0]);
 f.roots[1].visible=false;
 const visibility=sceneVisibility(f.parts,f.roots);
 const intersects=vi.spyOn(Frustum.prototype,'intersectsSphere');
 try{
  visibility.update(f.camera);
  expect(visibility.models()).toEqual(['model0']);
  expect(intersects).toHaveBeenCalledTimes(2);
 }finally{intersects.mockRestore();visibility.dispose();}
});

test('off-screen placement groups keep light effects and moved children can cover their LOD',()=>{
 const f=fixture([100,100,100,300],[-1,3,-1,-1]);
 bound(f.parts[0],[0,-10,0]);bound(f.parts[1],[1,-12,0]);bound(f.parts[2],[3,-13,0]);bound(f.parts[3],[0,12,0]);
 f.parts[0].model={geometries:[{effects:[{type:4}]}]} as ScenePart['model'];
 const visibility=sceneVisibility(f.parts,f.roots,undefined,{cullEmptyParts:true});
 const intersects=vi.spyOn(Frustum.prototype,'intersectsSphere');
 try{
  visibility.update(f.camera);
  expect(visibility.models()).toEqual(['model3']);
  expect(visibility.litInRange().map(entry=>entry.part)).toEqual([0]);
  expect(intersects).toHaveBeenCalledTimes(1);

  const placement={...f.parts[1].placements[0],position:[0,24,0] as [number,number,number]};
  expect(visibility.move(1,0,placementMatrix(placement))).toBe(true);
  visibility.update(f.camera);
  expect(visibility.models()).toEqual(['model1']);
  expect(visibility.litInRange().map(entry=>entry.part)).toEqual([0]);
  expect(intersects).toHaveBeenCalledTimes(2);

  f.camera.lookAt(0,0,1);visibility.update(f.camera);
  expect(visibility.models()).toEqual(['model0','model2']);
 }finally{intersects.mockRestore();visibility.dispose();}
});

test('COL-free geometry provides fallback bounds and a parented camera uses world position', () => {
  const f = fixture([50], [-1]), geometry = new BoxGeometry(2, 2, 2), material = new MeshBasicMaterial();
  const mesh = new Mesh(geometry, material); mesh.position.set(0, 0, -10); f.roots[0].children[0].add(mesh);
  const visibility = sceneVisibility(f.parts, f.roots), cameraParent = new Group(); cameraParent.add(f.camera);
  visibility.update(f.camera); expect(visibility.count).toBe(1);
  cameraParent.position.z = -20; visibility.update(f.camera); expect(visibility.count).toBe(0);
  cameraParent.position.z = 10; visibility.update(f.camera); expect(visibility.count).toBe(1);
  cameraParent.position.z = 70; visibility.update(f.camera); expect(visibility.count).toBe(0);
  geometry.dispose(); material.dispose();
});

test('geometry fallback retains a COL-free object whose sphere intersects the far plane', () => {
  const f = fixture([300], [-1]), geometry = new BoxGeometry(2, 2, 2), material = new MeshBasicMaterial();
  f.parts[0].placements[0].position = [0, 12, 0];
  const instance = f.roots[0].children[0]; instance.matrixAutoUpdate = false;
  instance.matrix.copy(placementMatrix(f.parts[0].placements[0])); instance.add(new Mesh(geometry, material));
  const visibility = sceneVisibility(f.parts, f.roots);
  f.camera.far = 11; f.camera.updateProjectionMatrix(); visibility.update(f.camera); expect(visibility.count).toBe(1);
  f.camera.far = 10; f.camera.updateProjectionMatrix(); visibility.update(f.camera); expect(visibility.count).toBe(0);
  geometry.dispose(); material.dispose();
});

test('low-LOD scaling affects only big root ranges, after clipping and before distance rejection',()=>{
 const f=fixture([100,400,100], [1,-1,-1]);
 f.camera.position.x=250;f.visibility.update(f.camera,.5);expect(f.visibility.models()).toEqual([]);
 f.visibility.update(f.camera,1);expect(f.visibility.models()).toEqual(['model1']);
 f.camera.position.x=125;f.visibility.update(f.camera,2);expect(f.visibility.models()).toEqual(['model1']); // ordinary 100-unit roots/children are not stretched
 f.camera.far=200;f.camera.position.x=300;f.visibility.update(f.camera,2);expect(f.visibility.models()).toEqual(['model1']); // min(400,200) * 2
 f.camera.position.x=405;f.visibility.update(f.camera,2);expect(f.visibility.models()).toEqual(['model1']);
 f.camera.position.x=420;f.visibility.update(f.camera,2);expect(f.visibility.count).toBe(0);
 expect(()=>f.visibility.update(f.camera,NaN)).toThrow('low-LOD');
});

test('long-distance unlinked roots scale, while nested replacements with their own LOD do not',()=>{
 const f=fixture([500,400,100],[ -1,0,1]);f.camera.position.x=250;f.visibility.update(f.camera,.5);expect(f.visibility.models()).toEqual(['model1']);
 const isolated=fixture([400],[-1]);isolated.camera.position.x=250;isolated.visibility.update(isolated.camera,.5);expect(isolated.visibility.count).toBe(0);isolated.visibility.update(isolated.camera,1);expect(isolated.visibility.count).toBe(1);
});

test('an unloaded LOD parent does not turn its declared child into a scalable root',()=>{
 const f=fixture([400],[99]);
 f.camera.position.x=300;f.visibility.update(f.camera,.5);expect(f.visibility.models()).toEqual(['model0']);
 f.camera.position.x=420;f.visibility.update(f.camera,2);expect(f.visibility.count).toBe(0);
 // The binary IPL declaration still carries this relationship without resolved source references.
 f.parts[0].sourceRefs=undefined;const withoutRefs=sceneVisibility(f.parts,f.roots);
 f.camera.position.x=300;withoutRefs.update(f.camera,.5);expect(withoutRefs.count).toBe(1);
 f.visibility.dispose();withoutRefs.dispose();
});

test('CBaseModelInfo::m_nAlpha: a streamed-in model fades in 16 a frame while drawn, keeps its LOD drawn meanwhile, and snaps to 255 off screen',()=>{
 // model1 is the HD child of model0 (its LOD).
 const f=fixture([300,100],[-1,0]);
 f.camera.position.set(0,0,20);f.camera.lookAt(0,0,0);
 f.visibility.partAlpha[1]=0;
 f.visibility.update(f.camera,1,undefined,1);
 expect(f.visibility.partAlpha[1]).toBe(16);
 // While the child fades in, the LOD stays drawn under it.
 expect(f.visibility.models()).toEqual(['model0','model1']);
 for(let i=0;i<20;i++)f.visibility.update(f.camera,1,undefined,1);
 expect(f.visibility.partAlpha[1]).toBe(255);expect(f.visibility.models()).toEqual(['model1']);
 // With none of the model drawn (here, out of its draw distance) mid-fade, it snaps to 255.
 f.visibility.partAlpha[1]=40;f.camera.position.set(0,0,250);f.visibility.update(f.camera,1,undefined,1);
 expect(f.visibility.partAlpha[1]).toBe(255);
});

test('a prop moved through the graph carries its world matrix with it, its placement root left out of the frame walk', () => {
  // The moved prop and its descendants must be in place before the next scene matrix update.
  const { roots, visibility } = fixture([100], [-1]);
  // Placements keep their own matrices (matrixAutoUpdate off), as placedModelObjects makes them.
  const placed = roots[0].children[0], child = new Group(); placed.matrixAutoUpdate = false; child.position.set(0, 1, 0); child.updateMatrix(); child.matrixAutoUpdate = false; placed.add(child);
  roots[0].updateMatrixWorld(true);
  const to = placementMatrix({ position: [3, 4, 5], rotation: [0, 0, 0, 1] } as never);
  expect(visibility.move(0, 0, to)).toBe(true);
  expect(placed.matrixWorld.elements.slice(12, 15)).toEqual(to.elements.slice(12, 15));
  const expected = to.clone().multiply(child.matrix).elements;
  child.matrixWorld.elements.forEach((v, i) => expect(v).toBeCloseTo(expected[i]));
});

test('the occlusion test uses the current box corners of an uprooted prop', () => {
  const { parts, roots, camera } = fixture([100], [-1]);
  const placed = roots[0].children[0], placement = parts[0].placements[0];
  placement.position = [0, 10, 0];
  placed.matrixAutoUpdate = false;
  placed.matrix.copy(placementMatrix(placement));
  bound(parts[0], [0, 0, 0]);

  // Only the original footprint is behind this occluder. The moved centre is still in the frustum.
  const visibility = sceneVisibility(parts, roots, {
    active: [true],
    entityOccluded: (_center, _radius, box) => box.toWorld(box.max)[0] < 1.5,
  });
  visibility.update(camera);
  expect(visibility.count).toBe(0);

  const to = placementMatrix({ ...placement, position: [3, 10, 0], rotation: [0, 0, -Math.SQRT1_2, Math.SQRT1_2] });
  expect(visibility.move(0, 0, to)).toBe(true);
  visibility.update(camera);
  expect(visibility.count).toBe(1);
});
