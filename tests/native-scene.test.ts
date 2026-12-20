import { readFileSync } from 'node:fs';
import { beforeAll, afterEach, expect, test, vi } from 'vitest';
import RAPIER from '@dimforge/rapier3d-compat';
import { Scene, Group, Mesh, PerspectiveCamera, Vector3 } from 'three';
import type * as THREE from 'three';
import { readDff } from '../src/assets/dff';
import { readCol, type ColModel } from '../src/assets/col';
import { PED_ATTRACTOR } from '../src/assets/twoDEffect';
import { installNativeScene } from '../src/simulation/nativeScene';
import {populationAttractorOwners} from '../src/simulation/nativeObjectSearch';
import {nativeSceneDestination,assertNativeSceneSupport,assertInstalledSceneSupport,assertInstalledPedClearance,assertInstalledBoatClearance} from '../src/simulation/nativeSceneDestination';
import {assertNativeVehicleTerrainSupport} from '../src/simulation/nativeVehicleTerrainSupport';
import type { ScenePart } from '../src/assets/scene';
import {readObjectData,indexObjectData} from '../src/assets/objectData';
import {planSceneCollision,isDistanceBigBuilding} from '../src/assets/sceneCollision';
import * as collisionPlanning from '../src/assets/sceneCollision';
import * as windowPlanning from '../src/assets/sceneWindowPlan';
import {decodeModelTextures} from '../src/assets/modelTextures';
import {TexturePool} from '../src/assets/TexturePool';
import {distantModelTextures} from '../src/assets/distantModelTextures';
import {textureFixture,txdFixture} from './fixtures/native-assets';
const makePart = (): ScenePart => ({
  model: readDff(new Uint8Array(readFileSync('tests/fixtures/dragonff-model.dff'))),
  collision: readCol(new Uint8Array(readFileSync('tests/fixtures/dragonff-collision-v3.col')))[0],
  name: 'diagnostic_col3', textures: [], dictionaryNames: [], notices: [], collisionSource: 'diagnostic.col',
  placements: [0, 10].map(x => ({ modelId: 103, modelName: 'diagnostic_col3', instanceType: 0, interior: 0, position: [x, 0, 0], rotation: [0, 0, 0, 1], lodIndex: -1 })),
});
/** The stored day/night balance a day/night building material blends by (its buildingNight uniform). */
const dayNightBalance = (mesh: any) => { const material = (Array.isArray(mesh.material) ? mesh.material : [mesh.material])[0]; const shader = { uniforms: {} as any, vertexShader: '#include <color_vertex>', fragmentShader: '' }; material.onBeforeCompile(shader, {}); return shader.uniforms.buildingNight.value as number; };
let world: RAPIER.World;
beforeAll(async () => { await RAPIER.init(); });
afterEach(() => {world?.free();world=undefined!;});
test.each([true,false])('taking a map placement retires only its own attractor (collision: %s)',collision=>{
 world=new RAPIER.World({x:0,y:-9.81,z:0});
 const part=makePart();
 if(!collision)part.collision=undefined;
 part.model.geometries[0].effects=[{type:3,position:[0,0,0],attractor:{
  type:PED_ATTRACTOR.seat,queueDir:[1,0,0],useDir:[1,0,0],forwardDir:[1,0,0],
  scriptName:'',probability:100,lookProbability:0,flags:0,
 }}];
 const installed=installNativeScene(world,new Scene(),[part],{allowMissingCollision:!collision});
 try{
  const [first,second]=installed.attractorsNear(0,0,20);
  const owner=installed.modelPlacementsNear(new Set([part.name]),0,0,1)[0].key;
  expect(installed.setModelPlacementTaken(owner,true)).toBe(true);
  expect(installed.attractorsNear(0,0,20).map(a=>a.key)).toEqual([second.key]);
  expect(installed.mapAttractorExists(first.key)).toBe(false);
  expect(installed.mapAttractorExists(second.key)).toBe(true);
  expect(installed.setModelPlacementTaken(owner,false)).toBe(true);
  expect(installed.attractorsNear(0,0,20).map(a=>a.key)).toEqual([first.key,second.key]);
  expect(installed.mapAttractorExists(first.key)).toBe(true);
 }finally{installed.dispose();}
});

test('the population range query includes published scenery without effects',()=>{
 world=new RAPIER.World({x:0,y:-9.81,z:0});
 const part=makePart();
 const installed=installNativeScene(world,new Scene(),[part]);
 try{
  const point={x:0,y:0,z:0},radius=1;
  expect(installed.mapAttractorsNear(0,0,0,radius)).toEqual([]);
  const [near]=[...installed.objectSearchPlacements(part.name)];
  const owners=()=>populationAttractorOwners(installed.objectSearchPlacements(undefined,{point,radius}),point,radius);
  expect(owners()).toEqual([near.key]);
  expect(installed.setModelPlacementTaken(near.key,true)).toBe(true);
  expect(owners()).toEqual([]);
 }finally{installed.dispose();}
});

test('a verified empty exterior retires the interior and can stream land afterward',()=>{
 world=new RAPIER.World({x:0,y:-9.81,z:0});
 const scene=new Scene(),cabin=referencedPart();
 for(const placement of cabin.placements)placement.interior=1;
 let installed=installNativeScene(world,scene,[cabin],{datasetIdentity:'fixture'});
 try{
  expect(()=>installed.replace([],undefined,'fixture')).toThrow('model limits');
  expect(installed.area).toBe(1);expect(world.colliders.len()).toBeGreaterThan(0);
  const cabinRoot=installed.root;
  installed=installed.replace([],undefined,'fixture',undefined,undefined,true);
  expect(installed).toMatchObject({area:0,instanceCount:0,colliderCount:0});
  expect(cabinRoot.parent).toBeNull();expect(world.colliders.len()).toBe(0);
  installed=installed.replace([referencedPart()],undefined,'fixture');
  expect(installed).toMatchObject({area:0,instanceCount:2});expect(world.colliders.len()).toBeGreaterThan(0);
 }finally{installed.dispose();}
});
test('changing the camera aspect or rolling the camera immediately refreshes placement visibility',()=>{
  const now=vi.spyOn(performance,'now').mockReturnValue(1000);
  world=new RAPIER.World({x:0,y:-9.81,z:0});
  const part=makePart();part.placements=[{...part.placements[0],position:[8,10,0]}];
  part.visibilityBounds={sourceModel:part.name,inherited:false,bounds:{center:[0,0,0],min:[-1,-1,-1],max:[1,1,1],radius:1}};
  const installed=installNativeScene(world,new Scene(),[part]),camera=new PerspectiveCamera(55,1,.1,150);
  try{
    installed.updateView(camera);
    expect(installed.visibleInstanceCount).toBe(0);
    camera.aspect=2;camera.updateProjectionMatrix();
    installed.updateView(camera);
    expect(installed.visibleInstanceCount).toBe(1);
    camera.rotateZ(Math.PI/2);
    installed.updateView(camera);
    expect(installed.visibleInstanceCount).toBe(0);
  }finally{installed.dispose();now.mockRestore();}
});
test('a small camera move or turn immediately reveals placements at the frustum edge',()=>{
  const now=vi.spyOn(performance,'now').mockReturnValue(1000);
  world=new RAPIER.World({x:0,y:-9.81,z:0});
  const part=makePart();part.placements=[{...part.placements[0],position:[5.5,10,0]}];
  part.visibilityBounds={sourceModel:part.name,inherited:false,bounds:{center:[0,0,0],min:[-.1,-.1,-.1],max:[.1,.1,.1],radius:.1}};
  const installed=installNativeScene(world,new Scene(),[part]),camera=new PerspectiveCamera(55,1,.1,150);
  try{
    installed.updateView(camera);
    expect(installed.visibleInstanceCount).toBe(0);
    camera.position.x=.35;
    installed.updateView(camera);
    expect(installed.visibleInstanceCount).toBe(1);
    camera.position.x=0;
    installed.updateView(camera);
    expect(installed.visibleInstanceCount).toBe(0);
    camera.rotateY(-.04);
    installed.updateView(camera);
    expect(installed.visibleInstanceCount).toBe(1);
  }finally{installed.dispose();now.mockRestore();}
});
test('a timed object becomes eligible immediately when its hour begins',()=>{
  const now=vi.spyOn(performance,'now').mockReturnValue(1000);
  world=new RAPIER.World({x:0,y:-9.81,z:0});
  const part=makePart();part.placements=[{...part.placements[0],position:[0,10,0]}];
  part.definition={id:103,model:part.name,dictionary:'test',section:'tobj',drawDistance:120,timeOn:6,timeOff:18};
  const installed=installNativeScene(world,new Scene(),[part]),camera=new PerspectiveCamera(55,1,.1,150);
  try{
    installed.setTime(359);installed.updateView(camera);
    expect(installed.visibleInstanceCount).toBe(0);
    installed.setTime(360);installed.updateView(camera);
    expect(installed.visibleInstanceCount).toBe(1);
  }finally{installed.dispose();now.mockRestore();}
});
test('a restored map placement is selected on the next frame with a stationary camera',()=>{
  const now=vi.spyOn(performance,'now').mockReturnValue(1000);
  world=new RAPIER.World({x:0,y:-9.81,z:0});
  const part=makePart();part.placements=[{...part.placements[0],position:[0,10,0]}];
  const installed=installNativeScene(world,new Scene(),[part]),camera=new PerspectiveCamera(55,1,.1,150);
  try{
    const handle=[...installed.sources.keys()][0];
    installed.updateView(camera);
    expect(installed.visibleInstanceCount).toBe(1);
    expect(installed.setPlacementHidden(handle,true)).toBe(true);
    installed.updateView(camera);
    expect(installed.visibleInstanceCount).toBe(0);
    expect(installed.setPlacementHidden(handle,false)).toBe(true);
    installed.updateView(camera);
    expect(installed.visibleInstanceCount).toBe(1);
    expect(world.getCollider(handle).isEnabled()).toBe(true);
  }finally{installed.dispose();now.mockRestore();}
});
test('map draw-last overrides isolate one placement and preserve its scorched lighting and collision',()=>{
 world=new RAPIER.World({x:0,y:-9.81,z:0});const installed=installNativeScene(world,new Scene(),[makePart()]),meshes:any[]=[];installed.root.traverse(o=>{if((o as any).isMesh)meshes.push(o);});const sibling=meshes[1].material,handle=[...installed.sources].find(([,s])=>s.placement?.position[0]===0)![0],count=world.colliders.len();
 installed.setPlacementScorched(handle,true);expect(installed.setPlacementDrawLast(handle,true)).toBe(true);const selected=[meshes[0].material].flat();expect(selected.every(m=>m.transparent&&m.alphaTest===100/255&&m.userData.nativeRenderScorched.value)).toBe(true);expect(meshes[1].material).toBe(sibling);expect(world.colliders.len()).toBe(count);expect(installed.setPlacementDrawLast(handle,false)).toBe(true);expect([meshes[0].material].flat().every(m=>m.userData.nativeRenderScorched.value)).toBe(true);installed.dispose();expect(installed.setPlacementDrawLast(handle,true)).toBe(false);
});
test('one scorched map placement keeps its own lighting through visibility updates without changing shared neighbors or collision',()=>{
 world=new RAPIER.World({x:0,y:-9.81,z:0});const installed=installNativeScene(world,new Scene(),[makePart()]),meshes:any[]=[];installed.root.traverse(o=>{if((o as any).isMesh)meshes.push(o);});const originals=meshes.map(m=>m.material),handle=[...installed.sources].find(([,s])=>s.placement?.position[0]===0)![0],count=world.colliders.len();
 expect(installed.setPlacementScorched(handle,true)).toBe(true);const first=meshes[0].material;expect(first).not.toBe(originals[0]);expect(meshes[1].material).toBe(originals[1]);
 const shader:any={uniforms:{},vertexShader:'#include <color_vertex>',fragmentShader:''};(Array.isArray(first)?first[0]:first).onBeforeCompile(shader,{});expect(shader.uniforms.nativeRenderScorched.value).toBe(true);expect(shader.vertexShader).toContain('vec3(0.18)');expect(world.colliders.len()).toBe(count);
 expect(installed.setPlacementScorched(handle,false)).toBe(true);expect(meshes[0].material).toBe(originals[0]);installed.dispose();expect(installed.setPlacementScorched(handle,true)).toBe(false);
});
test('object definitions reclassify owned collider metadata without replacing or removing physical collision',()=>{
  world=new RAPIER.World({x:0,y:-9.81,z:0});const installed=installNativeScene(world,new Scene(),[makePart()]);world.step();
  const handles=[...installed.sources.keys()],count=world.colliders.len();
  expect([...installed.sources.values()].every(s=>s.entityKind==='unknown')).toBe(true);
  installed.setObjectData(indexObjectData(readObjectData('diagnostic_col3 99999 20 .99 .1 50 0 1 0 0 0 0 0')));
  expect([...installed.sources.values()].every(s=>s.entityKind==='dummy')).toBe(true);expect([...installed.sources.keys()]).toEqual(handles);expect(world.colliders.len()).toBe(count);
  installed.setObjectData(new Map());expect([...installed.sources.values()].every(s=>s.entityKind==='building')).toBe(true);
  installed.setObjectData();expect([...installed.sources.values()].every(s=>s.entityKind==='unknown')).toBe(true);
  installed.dispose();installed.setObjectData(new Map());expect(installed.sources.size).toBe(0);
});
test.each([
 {area:5,response:6,swing:true},
 {area:5,response:7,swing:false},
 {area:0,response:6,swing:false},
 {area:5,response:0,swing:false},
])('map hinge classification and persistence in area $area for response $response',({area,response,swing})=>{
 world=new RAPIER.World({x:0,y:-9.81,z:0});
 const part=makePart();
 for(const p of part.placements)p.interior=area;
 const installed=installNativeScene(world,new Scene(),[part]);
 const handles=[...installed.sources.keys()];
 const body=world.getCollider(handles[0]).parent()!;
 const defs=indexObjectData(readObjectData('diagnostic_col3 5 5 .98 .1 50 0 1 0 '+response+' 1 0 0'));
 installed.setObjectData(defs);
 expect(body.isDynamic()).toBe(swing);
 if(swing){
  const pivot=body.translation();
  expect(body.isSleeping()).toBe(true);
  // The loose-object sleep timer must not freeze a hinge permanently.
  for(let i=0;i<16;i++){world.step();expect(installed.settleMoving()).toEqual([]);}
  expect(body.isDynamic()).toBe(true);
  body.setAngvel({x:0,y:2,z:0},true);
  for(let i=0;i<6;i++){world.step();installed.settleMoving();}
  const turn=body.rotation().y;
  expect(turn).toBeGreaterThan(.01);
  installed.setObjectData(defs);
  expect(body.rotation().y).toBe(turn);
  expect(body.translation()).toEqual(pivot);
  expect(installed.syncMoving().find(s=>s.handle===handles[0])?.rotation.y).toBe(turn);
  expect(installed.placementInfo(handles[0])?.uprooted).toBe(false);
 }
 expect([...installed.sources.keys()]).toEqual(handles);
 installed.dispose();
});
test('a streamed lamp contributes one weave target at its rotated base and follows its collision pose',()=>{
 world=new RAPIER.World({x:0,y:-9.81,z:0});
 const part=makePart(),s=Math.SQRT1_2,center={x:0,y:0,z:0};
 part.name='trafficlight1';part.placements[0].rotation=[0,0,-s,s];
 const installed=installNativeScene(world,new Scene(),[part]);
 try{
  expect(installed.weaveObjects(center)).toEqual([]);
  installed.setObjectData(indexObjectData(readObjectData('trafficlight1 1500 12000 .99 .05 50 280 1 200 1 0 0 0')));
  const lamps=installed.weaveObjects(center);
  expect(lamps).toHaveLength(2);
  expect(lamps[0].point.x).toBeCloseTo(-.147);
  expect(lamps[0].point.y).toBeCloseTo(2.957);
  expect(lamps[0].upZ).toBeCloseTo(1);
  const handle=[...installed.sources].find(([,source])=>source.placement?.position[0]===0)![0];
  installed.setPlacementCollision(handle,false);
  expect(installed.weaveObjects(center)).toEqual(lamps.slice(1));
  installed.setPlacementCollision(handle,true);
  expect(installed.uprootPlacement(handle,{mass:1500,turnMass:12000,elasticity:.05,damping:0,linvel:center,angvel:center})).toBe(true);
  const body=world.getCollider(handle).parent()!;
  body.setTranslation({x:3,y:2,z:-4},true);body.setRotation({x:s,y:0,z:0,w:s},true);
  expect(installed.weaveObjects(center)[0]).toMatchObject({position:{x:3,y:4,z:2},upZ:expect.closeTo(0)});
  installed.removePlacement(handle);
  expect(installed.weaveObjects(center)).toEqual(lamps.slice(1));
  expect(installed.weaveObjects({x:90,y:0,z:0})).toEqual([]);
 }finally{installed.dispose();}
});
test('streamed road barriers use the rotated COL centre and remain in the scan with collision off',()=>{
 world=new RAPIER.World({x:0,y:-9.81,z:0});
 const part=makePart(),s=Math.SQRT1_2;
 part.name='la_fuckcar2';part.placements[0].rotation=[0,0,-s,s];
 part.collision!.bounds.center=[2,3,1];
 const installed=installNativeScene(world,new Scene(),[part,{...makePart(),name:'roadworkbarrier1'}]);
 try{
  const [barrier,sibling]=installed.roadBarriers();
  expect(installed.roadBarriers()).toHaveLength(2);
  expect(barrier).toEqual({position:{x:0,y:expect.closeTo(0),z:0},centre:{x:expect.closeTo(-3),y:expect.closeTo(2),z:expect.closeTo(1)},radius:part.collision!.bounds.radius});
  const handle=[...installed.sources].find(([,source])=>source.modelName===part.name&&source.placement?.position[0]===0)![0];
  installed.setPlacementCollision(handle,false);
  expect(installed.roadBarriers()).toEqual([barrier,sibling]);
  world.getCollider(handle).parent()!.setTranslation({x:3,y:2,z:-4},true);
  expect(installed.roadBarriers()[0].centre).toEqual({x:expect.closeTo(0),y:expect.closeTo(6),z:expect.closeTo(3)});
  installed.removePlacement(handle);
  expect(installed.roadBarriers()).toEqual([sibling]);
 }finally{installed.dispose();}
 expect(installed.roadBarriers()).toEqual([]);
});
test('native scene installs both visual instances and physical source metadata and unloads only its own objects', () => {
  world = new RAPIER.World({ x: 0, y: -9.81, z: 0 });
  const scene = new Scene(), existing = new Group(); scene.add(existing);
  world.createCollider(RAPIER.ColliderDesc.ball(1).setTranslation(100, 0, 0));
  const installed = installNativeScene(world, scene, [makePart()]); world.step();
  expect(installed.instanceCount).toBe(2); expect(installed.colliderCount).toBe(6); expect(scene.children).toHaveLength(2);
  const hit = world.castRay(new RAPIER.Ray({ x: 10, y: 5, z: 0 }, { x: 0, y: -1, z: 0 }), 10, true)!;
  expect(hit.timeOfImpact).toBeCloseTo(3.5, 4);
  expect(installed.sources.get(hit.collider.handle)).toMatchObject({ modelName: 'diagnostic_col3', source: { kind: 'sphere' }, placement: { position: [10, 0, 0] } });
  const meshes: any[] = []; installed.root.traverse(o => { if ((o as any).isMesh) meshes.push(o); });
  expect(meshes).toHaveLength(2); expect(meshes[0].geometry).toBe(meshes[1].geometry);
  // Night colours and prelight make it a day/night building (IsCBPCPipelineAttached): no CPU colour copy.
  expect(meshes[0].geometry.hasAttribute('color')).toBe(false);expect(meshes[0].geometry.hasAttribute('nativeNight')).toBe(true);
  installed.setNight(1); expect(dayNightBalance(meshes[0])).toBe(1);
  installed.dispose(); installed.dispose(); expect(scene.children).toEqual([existing]); expect(world.bodies.len()).toBe(0); expect(world.colliders.len()).toBe(1);
  expect(()=>installed.shadowReceivers({center:{x:0,y:1,z:0},side:{x:1,z:0},front:{x:0,z:1},depth:4})).toThrow('disposed');
});
test('native scene rollback removes earlier objects when later visual bounds fail', () => {
  world = new RAPIER.World({ x: 0, y: -9.81, z: 0 }); const scene = new Scene();
  const invalid = makePart(); invalid.placements[0].position[0] = 1e7;
  expect(() => installNativeScene(world, scene, [makePart(), invalid])).toThrow('bounds');
  expect(scene.children).toHaveLength(0); expect(world.bodies.len()).toBe(0); expect(world.colliders.len()).toBe(0);
});
test('routine matrix refresh skips static placements while an uprooted prop updates its own mesh', () => {
  world = new RAPIER.World({ x: 0, y: -9.81, z: 0 });
  const scene = new Scene(); scene.matrixAutoUpdate = false;
  const installed = installNativeScene(world, scene, [makePart()]);
  try {
    const [prop, sibling] = installed.root.children[0].children;
    const mesh = prop.children.find(child => child instanceof Mesh)!;
    const before = new Vector3().setFromMatrixPosition(mesh.matrixWorld);
    const updateSibling = vi.spyOn(sibling, 'updateMatrixWorld');
    scene.updateMatrixWorld();
    expect(updateSibling).not.toHaveBeenCalled();

    const handle = [...installed.sources].find(([, source]) => source.placement?.position[0] === 0)![0];
    const stationary = { x: 0, y: 0, z: 0 };
    expect(installed.uprootPlacement(handle, { mass: 100, turnMass: 200, elasticity: .1, damping: 0, linvel: stationary, angvel: stationary })).toBe(true);
    const displacement = { x: 3, y: 2, z: -4 };
    world.getCollider(handle).parent()!.setTranslation(displacement, true);
    installed.syncMoving();
    scene.updateMatrixWorld();
    const after = new Vector3().setFromMatrixPosition(mesh.matrixWorld);
    expect(after.distanceTo(before.add(displacement))).toBeLessThan(1e-6);
    expect(updateSibling).not.toHaveBeenCalled();
    scene.updateMatrixWorld(true);
    expect(updateSibling).toHaveBeenCalledWith(true);
    expect(new Vector3().setFromMatrixPosition(mesh.matrixWorld)).toEqual(after);
  } finally { installed.dispose(); }
});
test('light transforms stay cached until their placement moves',()=>{
  world=new RAPIER.World({x:0,y:0,z:0});
  const part=makePart();
  part.model.geometries[0].effects=[{type:4,position:[0,0,1]}];
  const installed=installNativeScene(world,new Scene(),[part]);
  const camera=new PerspectiveCamera(60,2,.1,500);
  camera.position.set(5,10,30);camera.lookAt(5,0,0);
  try{
    installed.updateView(camera);
    const [first,second]=installed.litPlacements();
    expect(first.matrix.slice(12,15)).toEqual([0,0,0]);
    expect(installed.litPlacements()[0]).toBe(first);
    const [handle]=installed.sources.keys(),zero={x:0,y:0,z:0};
    expect(installed.uprootPlacement(handle,{mass:100,turnMass:200,elasticity:.1,damping:0,linvel:zero,angvel:zero})).toBe(true);
    world.getCollider(handle).parent()!.setTranslation({x:3,y:2,z:-4},true);
    installed.syncMoving();
    installed.updateView(camera);
    const [moved,same]=installed.litPlacements(),[x,y,z]=moved.matrix.slice(12,15);
    expect(moved.id).toBe(first.id);
    expect([x,y,z].map(v=>Math.round(v*1e6)/1e6)).toEqual([3,4,2]);
    expect(first.matrix.slice(12,15)).toEqual([0,0,0]);
    expect(same).toBe(second);
  }finally{installed.dispose();}
});
test('an uprooted prop receives shadows at its settled pose before and after a retained window swap', () => {
  world = new RAPIER.World({ x: 0, y: 0, z: 0 });
  const part = referencedPart();
  part.placements.length = 1;
  part.sourceRefs!.length = 1;
  part.collision = { ...part.collision!, spheres: [], boxes: [], mesh: {
    positions: new Float32Array([-2, -2, 0, 2, -2, 0, 2, 2, 0, -2, 2, 0]),
    indices: new Uint32Array([0, 1, 2, 0, 2, 3]), materials: new Uint8Array(2), lights: new Uint8Array([0x35, 0x35]),
  } };
  const fixture = 'settled-prop', scene = new Scene();
  let installed = installNativeScene(world, scene, [part], { datasetIdentity: fixture });
  try {
    const handle = [...installed.sources.keys()][0], body = world.getCollider(handle).parent()!;
    const center = { x: 20, y: 5, z: -3 }, footprint = { center, side: { x: 1, z: 0 }, front: { x: 0, z: 1 }, depth: 4 };
    const nearProp = () => [...installed.physicalObjectSearchPlacements({x:20,y:3},1)];
    const roadblockProps = () => [...installed.uprootedObjectOrigins()];
    expect(nearProp()).toEqual([]);
    expect(roadblockProps()).toEqual([]);
    const stationary = { x: 0, y: 0, z: 0 };
    const before = installed.shadowReceiverRevision;
    expect(installed.uprootPlacement(handle, { mass: 100, turnMass: 200, elasticity: .1, damping: 0, linvel: stationary, angvel: stationary })).toBe(true);
    expect(installed.shadowReceiverRevision).toBe(before + 1);
    body.setTranslation({ ...center, y: 4 }, true);
    body.setRotation({ x: 0, y: Math.sin(Math.PI / 8), z: 0, w: Math.cos(Math.PI / 8) }, true);
    expect(nearProp()).toEqual([expect.objectContaining({kind:'object',position:{x:20,y:3,z:4}})]);
    expect(roadblockProps()).toMatchObject([{bodyHandle:body.handle,position:{x:20,y:4,z:-3},radius:part.collision.bounds.radius}]);
    for (let i = 0; i < 10; i++) expect(installed.settleMoving()).toEqual([]);
    expect(installed.settleMoving()).toEqual([handle]);
    expect(nearProp()).toHaveLength(1);
    world.step();
    installed.syncShadowReceiverRevision();
    expect(installed.shadowReceiverRevision).toBe(before + 2);
    const atSettledPose = installed.shadowReceivers(footprint);
    expect(atSettledPose.chunks.map(chunk => chunk.handle)).toEqual([handle]);
    expect(atSettledPose.vertexCount).toBeGreaterThan(0);
    expect(atSettledPose.chunks[0].geometry.positions[1]).toBeCloseTo(4);
    expect(installed.shadowReceivers({ ...footprint, center: { x: 0, y: 1, z: 0 } }).chunks).toHaveLength(0);
    const pose = installed.root.children[0].children[0].matrixWorld.clone();

    installed = installed.replace([part], undefined, fixture);
    expect(installed.reusedPlacementCount).toBe(1);
    expect(world.getCollider(handle).parent()!.isFixed()).toBe(true);
    expect(installed.placementInfo(handle)?.uprooted).toBe(true);
    expect(nearProp()).toHaveLength(1);
    expect(roadblockProps()).toMatchObject([{bodyHandle:body.handle,position:{x:20,y:4,z:-3}}]);
    expect(installed.root.children[0].children[0].matrixWorld.equals(pose)).toBe(true);
    expect(installed.shadowReceivers(footprint)).toEqual(atSettledPose);

    const revision = installed.shadowReceiverRevision;
    installed.setPlacementCollision(handle, false);
    expect(nearProp()).toHaveLength(1);
    expect(installed.shadowReceivers(footprint).vertexCount).toBe(0);
    expect(installed.shadowReceiverRevision).toBe(revision + 1);
    installed.setPlacementCollision(handle, false);
    expect(installed.shadowReceiverRevision).toBe(revision + 1);
    world.step();
    installed.setPlacementCollision(handle, true);
    expect(installed.shadowReceiverRevision).toBe(revision + 1);
    expect(installed.shadowReceivers(footprint).vertexCount).toBe(0);
    world.step();
    installed.syncShadowReceiverRevision();
    expect(installed.shadowReceiverRevision).toBe(revision + 2);
    expect(installed.shadowReceivers(footprint)).toEqual(atSettledPose);
    expect(installed.removePlacement(handle)).toBeDefined();
    expect(installed.shadowReceiverRevision).toBe(revision + 3);
    expect(installed.shadowReceivers(footprint).vertexCount).toBe(0);
  } finally { installed.dispose(); }
});
test('missing collision and transformed scene roots are explicit installation decisions', () => {
  world = new RAPIER.World({ x: 0, y: -9.81, z: 0 }); const scene = new Scene(), part = makePart(); part.collision = undefined;
  expect(() => installNativeScene(world, scene, [part])).toThrow('Missing collision');
  expect(world.bodies.len()).toBe(0);
  const visualOnly = installNativeScene(world, scene, [part], { allowMissingCollision: true }); expect(visualOnly.missingCollision).toEqual(['diagnostic_col3']); expect(visualOnly.colliderCount).toBe(0); visualOnly.dispose();
  const excessive = makePart(); excessive.placements = Array(4097).fill(excessive.placements[0]); expect(() => installNativeScene(world, scene, [excessive])).toThrow('limits');
  scene.position.x = 1; expect(() => installNativeScene(world, scene, [makePart()])).toThrow('untransformed');
});


test('timed scene visibility follows hour boundaries and midnight without reallocating collision', () => {
  world=new RAPIER.World({x:0,y:-9.81,z:0});const day=makePart(),night=makePart(),always=makePart();
  day.definition={id:103,model:day.name,dictionary:'x',section:'tobj',timeOn:6,timeOff:18};
  night.definition={...day.definition,timeOn:18,timeOff:6};
  const installed=installNativeScene(world,new Scene(),[day,night,always]);const colliders=world.colliders.len();
  for(const [minutes,dayVisible,nightVisible] of [[359.99,false,true],[360,true,false],[1079.99,true,false],[1080,false,true],[1440,false,true],[-1,false,true]] as const) {
    installed.setTime(minutes);expect(installed.root.children.map(o=>o.visible)).toEqual([dayVisible,nightVisible,true]);expect(installed.visibleInstanceCount).toBe(4);expect(world.colliders.len()).toBe(colliders);
  }
  expect(()=>installed.setTime(NaN)).toThrow('finite');expect(installed.root.children.map(o=>o.visible)).toEqual([false,true,true]);
  installed.dispose();installed.setTime(360);expect(installed.visibleInstanceCount).toBe(0);
});
test('equal timed hours are inactive, full-day ranges stay visible and invalid metadata fails before allocation', () => {
  world=new RAPIER.World({x:0,y:-9.81,z:0});const a=makePart(),b=makePart();a.definition={id:103,model:a.name,dictionary:'x',section:'tobj',timeOn:0,timeOff:0};b.definition={...a.definition,timeOff:24};
  const installed=installNativeScene(world,new Scene(),[a,b]);installed.setTime(720);expect(installed.root.children.map(o=>o.visible)).toEqual([false,true]);installed.dispose();
  a.definition.timeOff=undefined;expect(()=>installNativeScene(world,new Scene(),[a])).toThrow('on/off');expect(world.colliders.len()).toBe(0);
});

test('out-of-range timed visuals remain available until their registered counterpart is installed', () => {
  world=new RAPIER.World({x:0,y:-9.81,z:0});const day=makePart(),night=makePart();day.name='shop_dy';night.name='shop_nt';
  day.definition={id:1,model:day.name,dictionary:'x',section:'tobj',timeOn:6,timeOff:18};night.definition={...day.definition,id:2,model:night.name,timeOn:18,timeOff:6};day.timeCounterpart='shop_nt';night.timeCounterpart='shop_dy';
  const incomplete=installNativeScene(world,new Scene(),[day]);incomplete.setTime(1200);expect(incomplete.visibleInstanceCount).toBe(2);incomplete.dispose();
  const complete=installNativeScene(world,new Scene(),[day,night]);complete.setTime(1200);expect(complete.root.children.map(o=>o.visible)).toEqual([false,true]);
  complete.setTime(720);expect(complete.root.children.map(o=>o.visible)).toEqual([true,false]);complete.dispose();
});

test('resolved LOD targets need no collision and do not create duplicate physical instances', () => {
  world=new RAPIER.World({x:0,y:-9.81,z:0});const detail=makePart(),lod=makePart();lod.name='lod';lod.placements=lod.placements.slice(0,1);lod.collision=undefined;
  lod.sourceRefs=[{namespace:'static',index:0,format:'text',sourceName:'base.ipl'}];
  detail.sourceRefs=detail.placements.map((p,index)=>{p.lodIndex=0;return {namespace:'primary',index,format:'binary',sourceName:'stream.ipl',lodTarget:{namespace:'static',index:0}};});
  const installed=installNativeScene(world,new Scene(),[lod,detail]);expect(installed.instanceCount).toBe(3);expect(installed.colliderCount).toBe(6);expect(installed.missingCollision).toEqual([]);
  expect([...installed.sources.values()].every(s=>s.modelName===detail.name)).toBe(true);installed.dispose();
  lod.collision=makePart().collision;const withLodCol=installNativeScene(world,new Scene(),[lod,detail]);expect(withLodCol.colliderCount).toBe(6);withLodCol.dispose();
  detail.collision=undefined;expect(()=>installNativeScene(world,new Scene(),[lod,detail])).toThrow('Missing collision');expect(world.colliders.len()).toBe(0);
});
test('collision ownership is per placement and rejects cyclic or duplicate reference identity', () => {
  world=new RAPIER.World({x:0,y:-9.81,z:0});const part=makePart();part.placements[1].lodIndex=0;
  part.sourceRefs=[{namespace:'primary',index:0,format:'text',sourceName:'base.ipl'},{namespace:'primary',index:1,format:'text',sourceName:'base.ipl',lodTarget:{namespace:'primary',index:0}}];
  const installed=installNativeScene(world,new Scene(),[part]);expect(installed.colliderCount).toBe(3);expect([...installed.sources.values()].every(s=>s.placement===part.placements[1])).toBe(true);installed.dispose();
  part.sourceRefs[0].lodTarget={namespace:'primary',index:1};part.placements[0].lodIndex=1;expect(()=>installNativeScene(world,new Scene(),[part])).toThrow('Cyclic');
  part.sourceRefs[0].lodTarget=undefined;part.sourceRefs[1].index=0;expect(()=>installNativeScene(world,new Scene(),[part])).toThrow('Duplicate');expect(world.colliders.len()).toBe(0);
});

test('scene clock updates prelight within the same hour independently from timed visibility', () => {
  world=new RAPIER.World({x:0,y:-9.81,z:0}); const part=makePart(), installed=installNativeScene(world,new Scene(),[part]);
  let mesh:any; installed.root.traverse(o=>{if(!mesh && (o as any).isMesh)mesh=o;});
  installed.setTime(360);expect(dayNightBalance(mesh)).toBe(1);
  installed.setTime(390);expect(dayNightBalance(mesh)).toBeCloseTo(.5);
  installed.setTime(390.5);expect(dayNightBalance(mesh)).toBeCloseTo(29.5/60);
  installed.setTime(420);expect(dayNightBalance(mesh)).toBe(0);
  // With a game frame, only a model the renderer reaches re-blends, and then by PreRenderUpdate's rule.
  installed.setTime(400,undefined,1,undefined,7);expect(dayNightBalance(mesh)).toBe(0);
  const camera=new PerspectiveCamera(60,1,.1,500);camera.position.set(5,30,0);camera.lookAt(5,0,0);camera.updateMatrixWorld(true);
  installed.updateView(camera);
  installed.setTime(400,undefined,1,undefined,8);expect(dayNightBalance(mesh)).toBeCloseTo(20/60);
  installed.setTime(1230);expect(dayNightBalance(mesh)).toBeCloseTo(.5);
  installed.setTime(1260);expect(dayNightBalance(mesh)).toBe(1);
  installed.dispose();
});

test('imported building ambient override updates within the same hour and restores authored input',async()=>{
  const THREE=await import('three');const {sampleTimecycle}=await import('../src/world/timecycle');
  world=new RAPIER.World({x:0,y:-9.81,z:0});const part=makePart();part.model=readDff(new Uint8Array(readFileSync('tests/fixtures/walk-floor-building.dff')));
  const installed=installNativeScene(world,new Scene(),[part]);let material:THREE.Material|undefined;
  installed.root.traverse(o=>{if(o instanceof THREE.Mesh)material=(Array.isArray(o.material)?o.material[0]:o.material);});
  const shader={uniforms:{},vertexShader:'#include <color_vertex>',fragmentShader:'#include <color_fragment>\n#include <alphatest_fragment>'} as unknown as THREE.WebGLProgramParametersWithUniforms;
  material!.onBeforeCompile(shader,{} as THREE.WebGLRenderer);
  installed.setTime(720,[.1,.2,.3]);expect(shader.uniforms.buildingAmbient.value.toArray()).toEqual([.1,.2,.3]);
  installed.setTime(720,[.3,.2,.1]);expect(shader.uniforms.buildingAmbient.value.toArray()).toEqual([.3,.2,.1]);
  const input:[number,number,number]=[.5,.25,.125];installed.setTime(720,input,.6);
  expect(shader.uniforms.buildingAmbient.value.toArray()).toEqual([.3,.15,.075]);expect(input).toEqual([.5,.25,.125]);
  expect(()=>installed.setTime(720,input,NaN)).toThrow(/multiplier/);expect(shader.uniforms.buildingAmbient.value.toArray()).toEqual([.3,.15,.075]);
  installed.setTime(720);expect(shader.uniforms.buildingAmbient.value.toArray()).toEqual(sampleTimecycle(720).ambient);installed.dispose();
});

test('installed scene retains its selected area and rejects mixed or invalid areas before allocation',()=>{
  world=new RAPIER.World({x:0,y:-9.81,z:0});const scene=new Scene(),part=makePart();
  part.placements.forEach(p=>p.interior=5);
  const installed=installNativeScene(world,scene,[part]);expect(installed.area).toBe(5);installed.dispose();
  for(const invalid of [0,-1,256,NaN,1.5]){
    part.placements[1].interior=invalid;expect(()=>installNativeScene(world,scene,[part])).toThrow(/area/);
    expect(scene.children).toHaveLength(0);expect(world.colliders.len()).toBe(0);expect(world.bodies.len()).toBe(0);
  }
});

test('oversized imported model sets fail before installing any visuals or colliders',()=>{
 world=new RAPIER.World({x:0,y:-9.81,z:0});const scene=new Scene(),part=makePart();
 expect(()=>installNativeScene(world,scene,Array.from({length:513},()=>part))).toThrow('model limits');
 expect(scene.children).toHaveLength(0);expect(world.colliders.len()).toBe(0);
});

test('region replacement swaps owned collision and preserves clock, classifications and visibility',()=>{
 world=new RAPIER.World({x:0,y:-9.81,z:0});const scene=new Scene(),unrelated=new Group();scene.add(unrelated);
 const foreign=world.createCollider(RAPIER.ColliderDesc.ball(1).setTranslation(-100,0,0));
 const old=installNativeScene(world,scene,[makePart()]);
 old.setObjectData(indexObjectData(readObjectData('diagnostic_col3 99999 20 .99 .1 50 0 1 0 0 0 0 0')));
 old.setTime(1200,[.2,.3,.4],.8);
 const camera=new PerspectiveCamera(60,1,.1,1000);camera.position.set(30,10,20);camera.lookAt(30,0,0);camera.updateMatrixWorld(true);old.updateView(camera);
 const part=makePart();part.placements.forEach(p=>p.position[0]+=30);
 part.definition={id:103,model:part.name,dictionary:'x',section:'tobj',timeOn:6,timeOff:18};
 const next=old.replace([part]);
 expect(scene.children).toEqual([unrelated,next.root]);expect(old.sources.size).toBe(0);expect(old.visibleInstanceCount).toBe(0);
 expect(next.root.children[0].visible).toBe(false);expect(next.sources.size).toBe(6);
 expect([...next.sources.values()].every(s=>s.entityKind==='dummy')).toBe(true);
 expect(world.colliders.len()).toBe(7);expect(world.getCollider(foreign.handle)).toBeTruthy();
 world.step();
 expect(world.castRay(new RAPIER.Ray({x:0,y:5,z:0},{x:0,y:-1,z:0}),10,true)).toBeNull();
 const hit=world.castRay(new RAPIER.Ray({x:30,y:5,z:0},{x:0,y:-1,z:0}),10,true)!;
 expect(next.sources.has(hit.collider.handle)).toBe(true);
 expect(()=>old.replace([makePart()])).toThrow('disposed');old.dispose();expect(world.colliders.len()).toBe(7);
 next.setTime(720);expect(next.root.children[0].visible).toBe(true);next.dispose();expect(world.colliders.len()).toBe(1);
});

test('late replacement failure keeps original terrain, metadata and resources usable',()=>{
 world=new RAPIER.World({x:0,y:-9.81,z:0});const scene=new Scene(),old=installNativeScene(world,scene,[makePart()]);
 const handles=[...old.sources.keys()],invalid=makePart();invalid.placements[0].position[0]=1e7;
 expect(()=>old.replace([makePart(),invalid])).toThrow('bounds');
 expect(scene.children).toEqual([old.root]);expect([...old.sources.keys()]).toEqual(handles);expect(world.colliders.len()).toBe(6);
 world.step();const hit=world.castRay(new RAPIER.Ray({x:10,y:5,z:0},{x:0,y:-1,z:0}),10,true)!;
 expect(old.sources.has(hit.collider.handle)).toBe(true);expect(hit.timeOfImpact).toBeCloseTo(3.5,4);
 const next=old.replace([makePart()]);expect(next.instanceCount).toBe(2);expect(world.colliders.len()).toBe(6);next.dispose();
 expect(scene.children).toHaveLength(0);expect(world.colliders.len()).toBe(0);expect(world.bodies.len()).toBe(0);
});

test('destination validation uses isolated collision and rejects unsupported terrain before retirement',()=>{
 world=new RAPIER.World({x:0,y:-9.81,z:0});const scene=new Scene(),old=installNativeScene(world,scene,[makePart()]);
 const body=world.createRigidBody(RAPIER.RigidBodyDesc.dynamic().setTranslation(0,20,0));world.createCollider(RAPIER.ColliderDesc.ball(.2),body);
 const before=body.translation(),handles=[...old.sources.keys()];
 const unsupported=makePart();unsupported.collision={...unsupported.collision!,boxes:[],mesh:{...unsupported.collision!.mesh,indices:new Uint32Array()}};
 expect(()=>old.replace([unsupported],()=>nativeSceneDestination([unsupported]))).toThrow('No clear supported spawn');
 expect(scene.children).toEqual([old.root]);expect([...old.sources.keys()]).toEqual(handles);expect(body.translation()).toEqual(before);expect(world.colliders.len()).toBe(7);
 let spawn:ReturnType<typeof nativeSceneDestination>|undefined;
 const part=makePart();part.placements.forEach(p=>p.position[0]+=30);
 const next=old.replace([part],()=>{spawn=nativeSceneDestination([part],{x:30,z:0});});
 expect(spawn).toBeDefined();expect(spawn!.x).toBeGreaterThan(20);expect(body.translation()).toEqual(before);next.dispose();
});

test('retained-position checks use the actual standing or crouched capsule and never seek another floor',()=>{
 const part=makePart();part.placements=part.placements.slice(0,1);
 const surface={material:0,flags:0,brightness:0,light:0};
 part.collision={...part.collision!,spheres:[],boxes:[{min:[-20,-20,-1],max:[20,20,0],surface}],mesh:{positions:new Float32Array(),indices:new Uint32Array(),materials:new Uint8Array(),lights:new Uint8Array()}};
 const standing={x:0,y:.925,z:0};
 expect(assertNativeSceneSupport([part],standing,false).y).toBeCloseTo(.025);
 expect(standing).toEqual({x:0,y:.925,z:0});
 expect(()=>assertNativeSceneSupport([part],{x:100,y:.925,z:0},false)).toThrow('does not support');
 expect(()=>assertNativeSceneSupport([part],{x:0,y:5,z:0},false)).toThrow('does not support');
 expect(()=>assertNativeSceneSupport([part],{x:NaN,y:1,z:0},false)).toThrow('Invalid');
 part.collision.boxes.push({min:[-20,-20,1.5],max:[20,20,2],surface});
 expect(()=>assertNativeSceneSupport([part],standing,false)).toThrow('obstructs');
 expect(assertNativeSceneSupport([part],{x:0,y:.675,z:0},true).y).toBeCloseTo(.025);
});

const referencedPart=()=>{
 const part=makePart();part.sourceRefs=part.placements.map((_,index)=>({namespace:'primary',index,format:'text',sourceName:'base.ipl'}));return part;
};
test('a retained interior layout keeps its occupied tiles across a streamed window replacement',()=>{
 world=new RAPIER.World({x:0,y:0,z:0});
 const part=referencedPart(),identity='interior-fixture';
 part.placements=[{...part.placements[0],interior:8}];part.sourceRefs!.length=1;
 part.definition={id:part.placements[0].modelId,model:part.name,dictionary:'fixture',section:'objs',interiorRooms:[{
  type:2,groupId:1,position:[0,0,0],width:8,depth:7,height:4,rotation:0,door:6,seed:0,status:50,
  doorRanges:[[-1,-1],[-1,-1],[-1,-1]],windowRanges:[[-1,-1],[-1,-1],[-1,-1]],exclusions:[[-1,-1,-1,-1],[-1,-1,-1,-1],[-1,-1,-1,-1]],
 }]};
 const [x,y,z]=part.collision!.bounds.center,center={x,y:z,z:-y},roomTick=(scene:ReturnType<typeof installNativeScene>)=>scene.updateInteriorGroups(8,center,center,false);
 let installed=installNativeScene(world,new Scene(),[part],{datasetIdentity:identity});
 try{
  roomTick(installed);
  const room=installed.activeInteriorRooms()[0];
  expect(room.placeFloorFurniture({width:1,depth:1,allowsWindow:false,tall:false,maxAngle:0},{x:2,y:2,lift:0,turn:0},()=>0,()=>123)).toBe(123);
  installed=installed.replace([structuredClone(part)],undefined,identity);
  roomTick(installed);
  expect(installed.activeInteriorRooms()[0]).toBe(room);
  expect(room.tileAt(2,2)).toBe(5);
  installed.updateInteriorGroups(0,center,center,false);
  expect(installed.activeInteriorRooms()).toHaveLength(0);
  roomTick(installed);
  expect(installed.activeInteriorRooms()[0].tileAt(2,2)).toBe(0);
 }finally{installed.dispose();}
});
test('object-brain source keys survive streamed reindexing and mutations reject retired placements',()=>{
 world=new RAPIER.World({x:0,y:-9.81,z:0});const part=referencedPart(),models=new Set([part.name]);
 const installed=installNativeScene(world,new Scene(),[part],{datasetIdentity:'brain-fixture'}),before=installed.modelPlacementsNear(models,0,0,50);
 expect(before).toHaveLength(2);expect(installed.setModelPlacementTaken(before[1].key,true)).toBe(true);
 const nextPart=referencedPart();nextPart.placements=[{...part.placements[1]},{...part.placements[1],position:[20,0,0]}];nextPart.sourceRefs=[1,2].map(index=>({namespace:'district:1:primary',index,format:'text',sourceName:'base.ipl'}));
 const next=installed.replace([nextPart],undefined,'brain-fixture'),camera=new PerspectiveCamera(60,1,.1,1000);camera.position.set(10,30,40);camera.lookAt(10,0,0);camera.updateMatrixWorld(true);
 const bodyAt=(x:number)=>world.getCollider([...next.sources].find(([,source])=>source.placement?.position[0]===x)![0])!.parent()!;
 expect([...next.objectSearchPlacements(part.name)].map(p=>p.position.x)).toEqual([20]);
 // Resolve a previously issued key before the new scene has answered any placement queries.
 expect(next.setModelPlacementTaken(before[1].key,true)).toBe(true);expect(bodyAt(10).isEnabled()).toBe(false);expect(bodyAt(20).isEnabled()).toBe(true);expect(next.visibleInstanceCount).toBe(1);
 expect(next.setModelPlacementTaken(before[0].key,true)).toBe(false);expect(next.setModelPlacementHidden(before[0].key,true)).toBe(false);
 expect(next.modelPlacementsNear(models,0,0,50)[0].key).toBe(before[1].key);
 expect(next.setModelPlacementTaken(before[1].key,false)).toBe(true);expect(bodyAt(10).isEnabled()).toBe(true);next.updateView(camera);expect(next.visibleInstanceCount).toBe(2);
 next.setModelPlacementCollision(before[1].key,false);
 expect(bodyAt(10).collider(0).isEnabled()).toBe(false);expect(bodyAt(20).collider(0).isEnabled()).toBe(true);
 expect([...next.objectSearchPlacements(103)].map(p=>p.key)).toContain(before[1].key);
 next.setModelPlacementCollision(before[1].key,true);
 expect(next.setModelPlacementHidden(before[1].key,true)).toBe(true);expect(next.visibleInstanceCount).toBe(1);expect(bodyAt(10).isEnabled()).toBe(true);expect(next.setModelPlacementHidden(before[1].key,false)).toBe(true);camera.position.x+=2;camera.updateMatrixWorld(true);next.updateView(camera);expect(next.visibleInstanceCount).toBe(2);
 expect(installed.modelPlacementsNear(models,0,0,50)).toEqual([]);expect(installed.setModelPlacementTaken(before[1].key,false)).toBe(false);
 next.dispose();expect(next.modelPlacementsNear(models,0,0,50)).toEqual([]);expect(next.setModelPlacementTaken(before[1].key,false)).toBe(false);expect(next.setModelPlacementHidden(before[1].key,false)).toBe(false);
});

test('a visual-only LOD exposes distinct source keys even when coordinates round together',()=>{
 world=new RAPIER.World({x:0,y:-9.81,z:0});
 const part=referencedPart();
 part.definition={id:103,model:part.name,dictionary:'test',section:'objs',drawDistance:400};
 part.placements[0].position=[0,10,0];part.placements[1].position=[.002,10,0];
 const scene=new Scene(),installed=installNativeScene(world,scene,[part],{datasetIdentity:'lod-flag-fixture'});
 try{
  const [first,second]=[...installed.objectSearchPlacements(103)];
  expect(first.kind).toBe('lod');expect(second.kind).toBe('lod');expect(first.key).not.toBe(second.key);
  expect(installed.sources.size).toBe(0);
  expect(installed.setModelPlacementHidden(second.key,true)).toBe(true);
  installed.updateView(new PerspectiveCamera(55,1,.1,750));
  expect(installed.visibleInstanceCount).toBe(1);
  expect(installed.root.children[0].children.map(p=>p.visible)).toEqual([true,false]);
  expect(installed.setModelPlacementTaken(first.key,true)).toBe(true);
  expect([...installed.objectSearchPlacements(part.name)].map(p=>p.key)).toEqual([second.key]);
 }finally{installed.dispose();}
});
test('uncatalogued object-brain keys preserve exact pose identity across placement reordering',()=>{
 world=new RAPIER.World({x:0,y:-9.81,z:0});const part=makePart();part.placements[1].position=[0,0,10];
 const models=new Set([part.name]),installed=installNativeScene(world,new Scene(),[part]),before=installed.modelPlacementsNear(models,0,0,50);
 const nextPart=makePart();nextPart.placements=[{...part.placements[1]},{...part.placements[0]}];const next=installed.replace([nextPart]),camera=new PerspectiveCamera(60,1,.1,1000);camera.position.set(0,30,40);camera.lookAt(0,5,0);camera.updateMatrixWorld(true);
 expect(next.modelPlacementsNear(models,0,0,50).map(p=>p.key)).toEqual([before[1].key,before[0].key]);
 expect(next.setModelPlacementTaken(before[1].key,true)).toBe(true);
 for(const [handle,source]of next.sources)expect(world.getCollider(handle)!.parent()!.isEnabled()).toBe(source.placement!.position[2]===0);
 expect(next.visibleInstanceCount).toBe(1);expect(next.setModelPlacementTaken('diagnostic_col3:1:0.0:0.0',true)).toBe(false);
 expect(next.setModelPlacementTaken(before[1].key,false)).toBe(true);next.updateView(camera);expect(next.visibleInstanceCount).toBe(2);next.dispose();
});
test('unchanged source placements transfer collision ownership without duplicating bodies',()=>{
 world=new RAPIER.World({x:0,y:-9.81,z:0});const scene=new Scene(),old=installNativeScene(world,scene,[referencedPart()],{datasetIdentity:'fixture'}),handles=[...old.sources.keys()];
 const part=referencedPart();part.sourceRefs!.forEach(ref=>ref.namespace='district:1:primary');
 part.placements.push({...part.placements[0],position:[20,0,0]});part.sourceRefs!.push({namespace:'district:1:primary',index:2,format:'text',sourceName:'base.ipl'});
 const next=old.replace([part],candidate=>{expect(candidate.reusedPlacementCount).toBe(2);expect(candidate.reusedColliderCount).toBe(6);expect(world.colliders.len()).toBe(9);},'fixture');
 expect(world.bodies.len()).toBe(3);expect(world.colliders.len()).toBe(9);expect(old.sources.size).toBe(0);
 for(const handle of handles){expect(next.sources.has(handle)).toBe(true);expect(world.getCollider(handle)).toBeTruthy();}
 old.dispose();expect(world.colliders.len()).toBe(9);next.dispose();expect(world.colliders.len()).toBe(0);expect(world.bodies.len()).toBe(0);
});

test('failed validation keeps borrowed bodies with the old owner, including a disposed candidate',()=>{
 world=new RAPIER.World({x:0,y:-9.81,z:0});const scene=new Scene(),old=installNativeScene(world,scene,[referencedPart()],{datasetIdentity:'fixture'}),handles=[...old.sources.keys()];
 for(const disposeCandidate of [false,true]){
  const part=referencedPart();part.placements.push({...part.placements[0],position:[20,0,0]});part.sourceRefs!.push({namespace:'primary',index:2,format:'text',sourceName:'base.ipl'});
  expect(()=>old.replace([part],candidate=>{expect(candidate.reusedColliderCount).toBe(6);if(disposeCandidate)candidate.dispose();else throw new Error('Unsupported destination');},'fixture')).toThrow(disposeCandidate?'disposed during validation':'Unsupported destination');
  expect(scene.children).toEqual([old.root]);expect([...old.sources.keys()]).toEqual(handles);expect(world.colliders.len()).toBe(6);
  for(const handle of handles)expect(world.getCollider(handle)).toBeTruthy();
 }
 old.dispose();expect(world.bodies.len()).toBe(0);
});

test('dataset changes, absent identity and changed transforms prevent collision reuse',()=>{
 world=new RAPIER.World({x:0,y:-9.81,z:0});const scene=new Scene();
 for(const identity of ['another-fixture',undefined]){
  const old=installNativeScene(world,scene,[referencedPart()],{datasetIdentity:'fixture'}),handles=[...old.sources.keys()];
  const next=old.replace([referencedPart()],undefined,identity);expect(next.reusedColliderCount).toBe(0);for(const handle of handles)expect(world.getCollider(handle)).toBeNull();next.dispose();
 }
 const old=installNativeScene(world,scene,[referencedPart()],{datasetIdentity:'fixture'}),part=referencedPart();part.placements[0].position[0]=5;
 const next=old.replace([part],undefined,'fixture');expect(next.reusedPlacementCount).toBe(1);expect(next.reusedColliderCount).toBe(3);expect(world.colliders.len()).toBe(6);next.dispose();
});

test('new LOD children retire a former physical target instead of retaining duplicate collision',()=>{
 world=new RAPIER.World({x:0,y:-9.81,z:0});const scene=new Scene(),target=referencedPart();target.placements=target.placements.slice(0,1);target.sourceRefs=target.sourceRefs!.slice(0,1);
 const old=installNativeScene(world,scene,[target],{datasetIdentity:'fixture'}),handles=[...old.sources.keys()];
 const child=referencedPart();child.placements.forEach(p=>p.lodIndex=0);child.sourceRefs!.forEach(ref=>{ref.namespace='stream:1';ref.sourceName='stream.ipl';ref.lodTarget={namespace:'primary',index:0};});
 const next=old.replace([target,child],undefined,'fixture');expect(next.reusedColliderCount).toBe(0);expect(next.colliderCount).toBe(6);expect(world.colliders.len()).toBe(6);for(const handle of handles)expect(world.getCollider(handle)).toBeNull();next.dispose();
});

test('native draw-distance classification keeps original visuals and retires collision during replacement',()=>{
 world=new RAPIER.World({x:0,y:-9.81,z:0});const scene=new Scene(),part=referencedPart();
 part.definition={id:103,model:part.name,dictionary:'fixture',section:'objs',drawDistance:300};
 const old=installNativeScene(world,scene,[part],{datasetIdentity:'fixture'}),handles=[...old.sources.keys()];
 expect(old.colliderCount).toBe(6);
 const far={...part,definition:{...part.definition,drawDistance:400}};
 const next=old.replace([far],undefined,'fixture');
 expect(next.instanceCount).toBe(2);expect(next.colliderCount).toBe(0);expect(next.reusedColliderCount).toBe(0);
 expect(scene.children).toEqual([next.root]);expect(world.colliders.len()).toBe(0);
 for(const handle of handles)expect(world.getCollider(handle)).toBeNull();
 next.dispose();
 // A missing COL does not block an unlinked native big building, regardless of name.
 const visualOnly={...far,collision:undefined};
 expect(planSceneCollision([visualOnly]).missing).toEqual([]);
 const installed=installNativeScene(world,scene,[visualOnly]);expect(installed.instanceCount).toBe(2);installed.dispose();
 expect(()=>installNativeScene(world,scene,[{...visualOnly,definition:part.definition}])).toThrow('Missing collision');
});

test('big-building distance uses the strict native float threshold, never a model-name heuristic',()=>{
 expect(isDistanceBigBuilding(300)).toBe(false);expect(isDistanceBigBuilding(300.000001)).toBe(false);
 expect(isDistanceBigBuilding(300.0001)).toBe(true);expect(isDistanceBigBuilding(undefined)).toBe(false);
 const part=makePart();part.name='lod_unlinked';part.collision=undefined;
 expect(planSceneCollision([part]).missing).toEqual(['lod_unlinked']);
});

test('scene texture ownership survives failed swaps and reuses only an explicit matching dataset',()=>{
 world=new RAPIER.World({x:0,y:-9.81,z:0});const scene=new Scene();
 const part=()=>{const p=referencedPart();p.textures=decodeModelTextures(p.model,new Uint8Array(readFileSync('tests/fixtures/dragonff-model-textures.txd')),undefined,['native.txd']);return p;};
 const maps=(root:Group)=>{const found=new Set<THREE.Texture>();root.traverse(object=>{
  const mesh=object as THREE.Mesh;if(!mesh.isMesh)return;
  for(const material of Array.isArray(mesh.material)?mesh.material:[mesh.material]){const map=(material as THREE.MeshBasicMaterial).map;if(map)found.add(map);}
 });return [...found];};
 const old=installNativeScene(world,scene,[part()],{datasetIdentity:'fixture'}),original=maps(old.root)[0];
 expect(original).toBeTruthy();let disposed=0;original.addEventListener('dispose',()=>disposed++);
 expect(()=>old.replace([part()],candidate=>{expect(maps(candidate.root)[0]).toBe(original);throw Error('reject');},'fixture')).toThrow('reject');
 expect(disposed).toBe(0);expect(maps(old.root)[0]).toBe(original);
 const incoming=part(),incomingTexture=incoming.textures[0],incomingMips=incomingTexture.mips;
 const canonical=vi.spyOn(TexturePool.prototype,'canonicalSource');
 let next:ReturnType<typeof installNativeScene>;
 try{
  next=old.replace([incoming],undefined,'fixture');
  const adopted=canonical.mock.results[0].value;
  expect(adopted).not.toBe(incomingTexture);expect(adopted.mips).toBe(original.mipmaps);
  expect(incoming.textures[0]).toBe(incomingTexture);expect(incomingTexture.mips).toBe(incomingMips);
 }finally{canonical.mockRestore();}
 expect(maps(next.root)[0]).toBe(original);expect(disposed).toBe(0);
 expect(old.root.children).toHaveLength(0);expect(old.visibleModels()).toEqual([]);
 old.setTime(0);old.setNight(1);old.dispose();expect(maps(next.root)[0]).toBe(original);
 const isolated=next.replace([part()],undefined,'other');expect(maps(isolated.root)[0]).not.toBe(original);expect(disposed).toBe(1);
 const isolatedMap=maps(isolated.root)[0];
 const unspecified=isolated.replace([part()]);expect(maps(unspecified.root)[0]).not.toBe(isolatedMap);unspecified.dispose();
 expect(world.colliders.len()).toBe(0);expect(scene.children).toHaveLength(0);expect(unspecified.root.children).toHaveLength(0);
});

test('prebuilding a sharper terrain variant changes the rendered mip without replacing retained colliders',()=>{
 world=new RAPIER.World({x:0,y:-9.81,z:0});const scene=new Scene();
 const full=referencedPart();full.textures=decodeModelTextures(full.model,txdFixture(textureFixture({width:256,height:256})),undefined,['native.txd']);
 const distant={...full,textures:distantModelTextures(full.textures),distantTextures:true};
 const texture=(root:Group)=>{
  let map:THREE.Texture|undefined;
  root.traverse(object=>{const mesh=object as THREE.Mesh;if(mesh.isMesh)for(const material of [mesh.material].flat())map??=(material as THREE.MeshBasicMaterial).map??undefined;});
  return map as THREE.DataTexture;
 };
 const old=installNativeScene(world,scene,[distant],{datasetIdentity:'fixture'}),reduced=texture(old.root),handles=[...old.sources.keys()];
 expect(reduced.image.width).toBe(128);
 const job=old.prebuild([full],'fixture')!;
 try{
  while(!job.step(100)){}
  const prepared=job.result()!;
  expect(texture(prepared.visuals.get(0)!.root).image.width).toBe(256);
  expect(texture(old.root)).toBe(reduced);
  const next=old.replace([full],undefined,'fixture',undefined,prepared);
  try{
   expect(texture(next.root).image.width).toBe(256);
   expect([...next.sources.keys()]).toEqual(handles);
   expect(next.retiredModelCount).toBe(1);
   const again=next.replace([distant],undefined,'fixture');
   try{expect(texture(again.root)).toBe(reduced);}finally{again.dispose();}
  }finally{next.dispose();}
 }finally{job.dispose();old.dispose();}
});

test('candidate support queries see unstepped colliders, ignore retiring terrain and do not advance the live body',()=>{
 world=new RAPIER.World({x:0,y:-9.81,z:0});const scene=new Scene(),surface={material:0,flags:0,brightness:0,light:0};
 const floor=makePart();floor.placements=floor.placements.slice(0,1);floor.placements[0].position=[30,0,0];
 floor.collision={...floor.collision!,spheres:[],boxes:[{min:[-20,-20,-1],max:[20,20,0],surface}],mesh:{positions:new Float32Array(),indices:new Uint32Array(),materials:new Uint8Array(),lights:new Uint8Array()}};
 const ceiling={...floor,collision:{...floor.collision,boxes:[{min:[-20,-20,1.5] as [number,number,number],max:[20,20,2] as [number,number,number],surface}]}};
 const old=installNativeScene(world,scene,[ceiling]);
 const moving=world.createRigidBody(RAPIER.RigidBodyDesc.dynamic().setTranslation(100,20,0));world.createCollider(RAPIER.ColliderDesc.ball(.2),moving);world.step();
 const position=moving.translation(),velocity=moving.linvel(),center={x:30,y:.925,z:0};
 expect(world.intersectionWithShape(center,{x:0,y:0,z:0,w:1},new RAPIER.Capsule(.6,.3))).toBeTruthy();
 const next=old.replace([floor],candidate=>{
  expect(world.castRay(new RAPIER.Ray({x:30,y:.225,z:0},{x:0,y:-1,z:0}),.4,true)).toBeNull();
  expect(assertInstalledSceneSupport(world,candidate.sources.keys(),center,false).y).toBeCloseTo(.025);
  expect(moving.translation()).toEqual(position);expect(moving.linvel()).toEqual(velocity);
 });
 expect(world.colliders.len()).toBe(2);next.dispose();expect(world.colliders.len()).toBe(1);
});

test('a water-supported retained player needs capsule clearance but no floor in both query paths',()=>{
 world=new RAPIER.World({x:0,y:0,z:0});const part=makePart(),surface={material:0,flags:0,brightness:0,light:0};part.placements=part.placements.slice(0,1);
 part.collision={...part.collision!,spheres:[],boxes:[{min:[-20,-20,-30],max:[20,20,-29],surface}],mesh:{positions:new Float32Array(),indices:new Uint32Array(),materials:new Uint8Array(),lights:new Uint8Array()}};
 const installed=installNativeScene(world,new Scene(),[part]);
 for(const [center,water] of [[{x:0,y:-3.1,z:0},{waterLevel:0,swimming:false}],[{x:0,y:.1,z:0},{waterLevel:0,swimming:true}]] as const){
  const foot={...center,y:center.y-.9};expect(()=>assertInstalledSceneSupport(world,installed.sources.keys(),center,false)).toThrow('does not support');
  expect(assertInstalledSceneSupport(world,installed.sources.keys(),center,false,water)).toEqual(foot);
  expect(assertNativeSceneSupport([part],center,false,water)).toEqual(foot);
 }
 installed.dispose();
});

test('automatic walking windows accept shallow floor contact and still reject walls, low ceilings and deep overlap',()=>{
 world=new RAPIER.World({x:0,y:-9.81,z:0});
 const floor=world.createCollider(RAPIER.ColliderDesc.cuboid(4,.25,4).setTranslation(0,-.25,0));
 const options={allowRestingGroundContact:true};
 for(const crouched of [false,true]){
  const capsuleHeight=crouched?.65:.9;
  const center={x:0,y:capsuleHeight-.002,z:0};
  expect(()=>assertInstalledSceneSupport(world,[floor.handle],center,crouched)).toThrow('obstructs');
  expect(assertInstalledSceneSupport(world,[floor.handle],center,crouched,options).y).toBeCloseTo(-.002,6);
  expect(()=>assertInstalledSceneSupport(world,[floor.handle],{...center,y:center.y-.03},crouched,options)).toThrow('obstructs');
  const wall=world.createCollider(RAPIER.ColliderDesc.cuboid(.25,2,4).setTranslation(.547,center.y,0));
  const ceiling=world.createCollider(RAPIER.ColliderDesc.cuboid(4,.25,4)
   .setTranslation(0,center.y+capsuleHeight+.25-.003,0));
  for(const blocker of [wall,ceiling]){
   expect(()=>assertInstalledSceneSupport(world,[floor.handle,blocker.handle],center,crouched,options)).toThrow('obstructs');
   world.removeCollider(blocker,false);
  }
 }
});

test('a following window keeps a sliding player on the same steep collider and checks new geometry',()=>{
 world=new RAPIER.World({x:0,y:-9.81,z:0});
 const makeSlope=()=>world.createCollider(RAPIER.ColliderDesc.trimesh(
  new Float32Array([-4,-8,-4,4,-8,-4,4,8,4,-4,8,4]),new Uint32Array([0,2,1,0,3,2])));
 const slope=makeSlope(),center={x:0,y:.95,z:0};
 const options={allowRestingGroundContact:true,previousSources:new Set([slope.handle])};
 expect(()=>assertInstalledSceneSupport(world,[slope.handle],center,false)).toThrow('does not support');
 expect(assertInstalledSceneSupport(world,[slope.handle],center,false,options).y).toBeCloseTo(.05);
 const unrelatedSlope=makeSlope();
 expect(()=>assertInstalledSceneSupport(world,[unrelatedSlope.handle],center,false,options)).toThrow('does not support');
 const wall=world.createCollider(RAPIER.ColliderDesc.cuboid(.1,1,1).setTranslation(.29,center.y,0));
 expect(()=>assertInstalledSceneSupport(world,[slope.handle,wall.handle],center,false,options)).toThrow('obstructs');
 slope.setEnabled(false);
 expect(()=>assertInstalledSceneSupport(world,[slope.handle],center,false,options)).toThrow('does not support');
});

test('a scripted destination accepts air and resting overlap while still detecting blocked placement',()=>{
 world=new RAPIER.World({x:0,y:-9.81,z:0});
 const floor=world.createCollider(RAPIER.ColliderDesc.cuboid(4,.25,4).setTranslation(0,-.25,0));
 const candidate=[floor.handle],air={x:0,y:4,z:0},touching={x:0,y:.8997,z:0};
 expect(assertInstalledPedClearance(world,candidate,air,false).y).toBeCloseTo(3.1);
 expect(assertInstalledPedClearance(world,candidate,touching,false).y).toBeCloseTo(-.0003,5);
 expect(()=>assertInstalledSceneSupport(world,candidate,air,false)).toThrow('does not support');
 expect(()=>assertInstalledSceneSupport(world,candidate,touching,false)).toThrow('obstructs');
 const obstruction=world.createCollider(RAPIER.ColliderDesc.cuboid(.5,.3,.5).setTranslation(0,4,0));
 expect(()=>assertInstalledPedClearance(world,[floor.handle,obstruction.handle],air,false)).toThrow('obstructs');
});

test('a scripted ped origin can use the controller lift through the floor of the incoming window',()=>{
 world=new RAPIER.World({x:0,y:0,z:0});
 const floor=world.createCollider(RAPIER.ColliderDesc.cuboid(4,.25,4).setTranslation(0,-.25,0));
 const center={x:0,y:-.1,z:0},candidate=[floor.handle];
 expect(()=>assertInstalledPedClearance(world,candidate,center,false)).toThrow('obstructs');
 expect(assertInstalledPedClearance(world,candidate,center,false,'origin').y).toBeCloseTo(-1);
 // Include the headroom at the maximum recovery height, even though it is above the authored capsule.
 const ceiling=world.createCollider(RAPIER.ColliderDesc.cuboid(4,2,4).setTranslation(0,3.6,0));
 expect(()=>assertInstalledPedClearance(world,[floor.handle,ceiling.handle],center,false,'origin')).toThrow('obstructs');
 ceiling.setSensor(true);
 expect(assertInstalledPedClearance(world,[floor.handle,ceiling.handle],center,false,'origin').y).toBeCloseTo(-1);
});

test('floating boat clearance checks the repositioned hull against incoming geometry',()=>{
 world=new RAPIER.World({x:0,y:0,z:0});
 const boat=world.createRigidBody(RAPIER.RigidBodyDesc.dynamic().setLinvel(0,0,6));
 world.createCollider(RAPIER.ColliderDesc.cuboid(.45,.3,1.4).setTranslation(0,0,1),boat);
 const hullBounds:ColModel['bounds']={min:[-.45,-.4,-.3],max:[.45,2.4,.3],center:[0,1,0],radius:1.5};
 world.step();
 boat.setTranslation({x:10,y:0,z:0},true);
 boat.setRotation({x:0,y:Math.SQRT1_2,z:0,w:Math.SQRT1_2},true);
 const retired=world.createCollider(RAPIER.ColliderDesc.cuboid(.5,.5,.5).setTranslation(12,0,0));
 const seabed=world.createCollider(RAPIER.ColliderDesc.cuboid(20,1,20).setTranslation(10,-5,0));
 const sensor=world.createCollider(RAPIER.ColliderDesc.ball(.5).setTranslation(12,0,0).setSensor(true));
 const fender=world.createCollider(RAPIER.ColliderDesc.cuboid(.25,.5,.5).setTranslation(12.64,0,0));
 const pier=world.createCollider(RAPIER.ColliderDesc.trimesh(
  new Float32Array([12,-1,-1,12,1,-1,12,0,1]),new Uint32Array([0,1,2])));
 const waterWindow=[seabed.handle,sensor.handle,fender.handle];
 const pose={position:boat.translation(),rotation:boat.rotation(),velocity:boat.linvel()};
 expect(()=>assertInstalledBoatClearance(world,waterWindow,boat,hullBounds)).not.toThrow();
 expect(()=>assertInstalledBoatClearance(world,[...waterWindow,pier.handle],boat,hullBounds)).toThrow('obstructs the occupied boat');
 pier.setEnabled(false);
 expect(()=>assertInstalledBoatClearance(world,[...waterWindow,pier.handle],boat,hullBounds)).not.toThrow();
 expect(retired.isValid()).toBe(true);
 expect({position:boat.translation(),rotation:boat.rotation(),velocity:boat.linvel()}).toEqual(pose);
});
for(const water of [{waterLevel:undefined,swimming:true},{waterLevel:0,swimming:false},{waterLevel:-2,swimming:true},{waterLevel:Infinity,swimming:true},{waterLevel:NaN,swimming:true}])test(`shallow/dry/invalid water cannot replace ground support: ${JSON.stringify(water)}`,()=>{
 world=new RAPIER.World({x:0,y:0,z:0});const center={x:0,y:.1,z:0};
 expect(()=>assertInstalledSceneSupport(world,[],center,false,water)).toThrow('does not support');
});
test('water support rejects obstruction, invalid coordinates and removed candidate collision',()=>{
 world=new RAPIER.World({x:0,y:0,z:0});const part=makePart(),surface={material:0,flags:0,brightness:0,light:0};part.placements=part.placements.slice(0,1);
 part.collision={...part.collision!,spheres:[],boxes:[{min:[-1,-1,-5],max:[1,1,-2],surface}],mesh:{positions:new Float32Array(),indices:new Uint32Array(),materials:new Uint8Array(),lights:new Uint8Array()}};
 const installed=installNativeScene(world,new Scene(),[part]),center={x:0,y:-3.1,z:0},water={waterLevel:0,swimming:true};
 expect(()=>assertInstalledSceneSupport(world,installed.sources.keys(),center,false,water)).toThrow('obstructs');
 expect(()=>assertNativeSceneSupport([part],center,false,water)).toThrow('obstructs');
 expect(()=>assertInstalledSceneSupport(world,installed.sources.keys(),{...center,x:NaN},false,water)).toThrow('Invalid');
 const handles=[...installed.sources.keys()];installed.dispose();expect(()=>assertInstalledSceneSupport(world,handles,center,false,water)).toThrow('no longer available');
});
test('direct candidate clearance matches the isolated oracle for low ceilings and disabled collision',()=>{
 world=new RAPIER.World({x:0,y:-9.81,z:0});const scene=new Scene(),part=makePart(),surface={material:0,flags:0,brightness:0,light:0};
 part.placements=part.placements.slice(0,1);part.collision={...part.collision!,spheres:[],boxes:[{min:[-20,-20,-1],max:[20,20,0],surface},{min:[-20,-20,1.5],max:[20,20,2],surface}],mesh:{positions:new Float32Array(),indices:new Uint32Array(),materials:new Uint8Array(),lights:new Uint8Array()}};
 const installed=installNativeScene(world,scene,[part]);
 for(const crouched of [false,true]){
  const center={x:0,y:crouched?.675:.925,z:0};
  if(crouched)expect(assertInstalledSceneSupport(world,installed.sources.keys(),center,true)).toEqual(assertNativeSceneSupport([part],center,true));
  else{expect(()=>assertInstalledSceneSupport(world,installed.sources.keys(),center,false)).toThrow('obstructs');expect(()=>assertNativeSceneSupport([part],center,false)).toThrow('obstructs');}
 }
 for(const handle of installed.sources.keys())world.getCollider(handle).setEnabled(false);
 expect(()=>assertInstalledSceneSupport(world,installed.sources.keys(),{x:0,y:.675,z:0},true)).toThrow('does not support');
 const handles=[...installed.sources.keys()];installed.dispose();expect(()=>assertInstalledSceneSupport(world,handles,{x:0,y:.675,z:0},true)).toThrow('no longer available');
});

test('placed generic lighting follows base-entity ambient and survives scene replacement',()=>{
 world=new RAPIER.World({x:0,y:0,z:0});const part=makePart();
 // Without a night set the placement is no building, so CEntity::CreateRwObject marks it m_bLightObject.
 for(const g of part.model.geometries){g.flags|=0x20;g.nightColors=undefined;}
 for(const a of part.model.atomics)a.pipeline=undefined;
 let installed=installNativeScene(world,new Scene(),[part]);
 const uniforms=()=>{const values:any[]=[];installed.root.traverse((node:any)=>{
  for(const material of node.material?Array.isArray(node.material)?node.material:[node.material]:[]){
   expect(material.type).toBe('MeshLambertMaterial');
   const shader={uniforms:{},vertexShader:'',fragmentShader:''};material.onBeforeCompile(shader,{});values.push(shader.uniforms);
  }
 });return values;};
 try{
  installed.setTime(720,[.2,.3,.4],.8,[.4,.6,.8]);const before=uniforms();expect(before.length).toBeGreaterThan(0);
  for(const u of before){expect(u.nativeAmbientEnabled.value).toBe(true);expect(u.nativeContactMultiplier.value).toBe(.5);expect(u.nativeAmbientColor.value.x).toBeCloseTo(.16,7);}
  installed.setObjectData(indexObjectData(readObjectData('diagnostic_col3 99999 20 .99 .1 50 0 1 0 0 0 0 0')));
  expect([...installed.sources.values()].every(s=>s.entityKind==='dummy')).toBe(true);
  expect(before[0].nativeContactMultiplier.value).toBe(.5);
  expect(()=>installed.setTime(720,[.2,.3,.4],.8,[NaN,0,0])).toThrow('ambient');
  expect(before[0].nativeAmbientColor.value.x).toBeCloseTo(.16,7);
  installed=installed.replace([part]);
  for(const u of uniforms()){expect(u.nativeAmbientEnabled.value).toBe(true);expect(u.nativeAmbientColor.value.x).toBeCloseTo(.16,7);}
  installed.setTime(720,[.2,.3,.4],1);
  expect(uniforms()[0].nativeAmbientEnabled.value).toBe(false);
 }finally{installed.dispose();}
});

test('same-dataset replacement keeps a retained model\'s built source, so its geometry and materials are not rebuilt or re-uploaded',()=>{
 world=new RAPIER.World({x:0,y:-9.81,z:0});const scene=new Scene();
 const geometries=(root:Group)=>{const found=new Set<THREE.BufferGeometry>();root.traverse(object=>{const mesh=object as THREE.Mesh;if(mesh.isMesh)found.add(mesh.geometry);});return [...found];};
 const old=installNativeScene(world,scene,[referencedPart()],{datasetIdentity:'fixture'}),original=geometries(old.root)[0];
 expect(original).toBeTruthy();expect(old.pooledModelCount).toBe(1);let disposed=0;original.addEventListener('dispose',()=>disposed++);
 // A rejected candidate releases its reference without disposing the source the live window still uses.
 expect(()=>old.replace([referencedPart()],candidate=>{expect(geometries(candidate.root)[0]).toBe(original);throw Error('reject');},'fixture')).toThrow('reject');
 expect(disposed).toBe(0);expect(geometries(old.root)[0]).toBe(original);expect(old.pooledModelCount).toBe(1);
 const next=old.replace([referencedPart()],undefined,'fixture');
 expect(geometries(next.root)[0]).toBe(original);expect(disposed).toBe(0);expect(next.pooledModelCount).toBe(1);
 // Night prelight and building lighting state carry over: the shared materials read the same uniform objects.
 next.setNight(1);expect(original.getAttribute('nativeNight')).toBeTruthy();
 // A model absent from the next window leaves the pool and frees its GPU-facing resources.
 const other=referencedPart();other.name='other_model';other.placements.forEach(p=>{p.modelName='other_model';});other.sourceRefs=other.placements.map((_,index)=>({namespace:'primary' as const,index:index+100,format:'text' as const,sourceName:'fixture.ipl'}));
 const swapped=next.replace([other],undefined,'fixture');
 // The model that left the window is retired within the pool's budget, not disposed: a window that comes back reuses it.
 expect(disposed).toBe(0);expect(swapped.pooledModelCount).toBe(1);expect(swapped.retiredModelCount).toBe(1);expect(geometries(swapped.root)[0]).not.toBe(original);
 const back=swapped.replace([referencedPart()],undefined,'fixture');expect(geometries(back.root)[0]).toBe(original);expect(back.retiredModelCount).toBe(1);
 // Another dataset never shares sources, and the last window of a dataset takes the retired sources with it.
 const isolated=back.replace([referencedPart()],undefined,'elsewhere');
 expect(disposed).toBe(1);expect(isolated.pooledModelCount).toBe(1);isolated.dispose();expect(isolated.pooledModelCount).toBe(0);
 expect(world.colliders.len()).toBe(0);expect(scene.children).toHaveLength(0);
});

test('a window pre-built across steps commits with its instances and new colliders, and leftovers are disposed',()=>{
 world=new RAPIER.World({x:0,y:-9.81,z:0});const scene=new Scene();
 const old=installNativeScene(world,scene,[referencedPart()],{datasetIdentity:'fixture'});
 // The next window keeps both placements and adds a third: only that one needs a new collider.
 const part=referencedPart();part.placements.push({...part.placements[0],position:[20,0,0]});part.sourceRefs!.push({namespace:'primary',index:2,format:'text',sourceName:'base.ipl'});
 const job=old.prebuild([part],'fixture')!;expect(job).toBeTruthy();expect(job.progress).toMatchObject({parts:1,colliders:1,partsDone:0,collidersDone:0});
 let steps=0;while(!job.step(1000))steps++;expect(job.progress).toMatchObject({partsDone:1,collidersDone:1});
 const built=job.result()!;expect(built.visuals.size).toBe(1);expect(built.physical.size).toBe(1);
 // The visibility graph over the built clones comes with the window and the commit adopts it.
 expect(built.visibility).toBeTruthy();const graph=built.visibility;
 // The new placement's colliders already exist in the world before the commit; nothing is duplicated.
 expect(world.colliders.len()).toBe(9);
 const visual=built.visuals.get(0)!.root;
 const next=old.replace([part],candidate=>{expect(candidate.reusedPlacementCount).toBe(2);},'fixture',undefined,built);
 expect(next.instanceCount).toBe(3);expect(world.colliders.len()).toBe(9);
 expect(built.visuals.size).toBe(0);expect(built.physical.size).toBe(0);expect(built.visibility).toBeUndefined();
 expect(scene.children).toEqual([next.root]);expect(next.root.children).toContain(visual);
 expect(next.visibleModels().length).toBeGreaterThan(0);expect(graph).toBeTruthy();
 built.dispose();expect(world.colliders.len()).toBe(9);
 // A job for another dataset is refused; a disposed job builds nothing more.
 expect(next.prebuild([referencedPart()],'elsewhere')).toBeUndefined();
 const spare=next.prebuild([referencedPart()],'fixture')!;spare.dispose();expect(spare.step(10)).toBe(false);expect(spare.result()).toBeUndefined();
 next.dispose();expect(world.colliders.len()).toBe(0);
});

test('a prepared window shares its placement plans through support preview and commit',()=>{
 world=new RAPIER.World({x:0,y:-9.81,z:0});const scene=new Scene();
 const old=installNativeScene(world,scene,[referencedPart()],{datasetIdentity:'fixture'});
 const part=referencedPart();part.placements.push({...part.placements[0],position:[20,0,0]});
 part.sourceRefs!.push({namespace:'primary',index:2,format:'text',sourceName:'base.ipl'});
 const collision=vi.spyOn(collisionPlanning,'planSceneCollision');
 const window=vi.spyOn(windowPlanning,'planSceneWindow');
 try{
  const job=old.prebuild([part],'fixture')!;while(!job.step(100)){}
  const built=job.result()!;
  const handles=old.previewHandles(built);
  expect(new Set(handles).size).toBe(9);
  const next=old.replace([part],candidate=>expect(new Set(candidate.sources.keys())).toEqual(new Set(handles)),'fixture',undefined,built);
  built.dispose();next.dispose();
  expect(collision).toHaveBeenCalledTimes(1);
  expect(window).toHaveBeenCalledTimes(1);
 }finally{collision.mockRestore();window.mockRestore();old.dispose();}
});

test('a prepared collision layout cannot install another destination in the same dataset',()=>{
 world=new RAPIER.World({x:0,y:-9.81,z:0});const scene=new Scene();
 const old=installNativeScene(world,scene,[referencedPart()],{datasetIdentity:'fixture'});
 const part=referencedPart(),input=[part];
 part.placements[0].position=[20,0,0];
 const job=old.prebuild(input,'fixture')!;while(!job.step(100)){}
 const built=job.result()!,prepared=[...built.physical.values()][0];
 input[0]=referencedPart();input[0].placements[0].position=[40,0,0];
 try{
  const next=old.replace(input,undefined,'fixture',undefined,built);
  expect(next.reusedPlacementCount).toBe(1);
  expect([...new Set([...next.sources.values()].map(source=>source.placement?.position[0]))]).toEqual([40,10]);
  expect(new Set([...next.sources.keys()].map(handle=>world.getCollider(handle).parent()?.translation().x))).toEqual(new Set([40,10]));
  expect(next.root.children).not.toContain(built.visuals.get(0)!.root);
  built.dispose();expect(prepared.body.isValid()).toBe(false);
  next.dispose();expect(world.colliders.len()).toBe(0);
 }finally{built.dispose();old.dispose();}
});

test('prepared terrain supports candidate checks without affecting live physics before commit',()=>{
 world=new RAPIER.World({x:0,y:-9.81,z:0});const scene=new Scene();
 const floor=referencedPart(),surface={material:0,flags:0,brightness:0,light:0};
 floor.collision={...floor.collision!,spheres:[],boxes:[{min:[-2,-2,-1],max:[2,2,0],surface}],mesh:{positions:new Float32Array(),indices:new Uint32Array(),materials:new Uint8Array(),lights:new Uint8Array()}};
 const old=installNativeScene(world,scene,[floor],{datasetIdentity:'fixture'});
 const originalHandles=[...old.sources.keys()];
 world.getCollider(originalHandles[1]).parent()!.setEnabled(false);
 const part={...floor,placements:[{...floor.placements[0],position:[40,0,0] as [number,number,number]},floor.placements[1],
  {...floor.placements[0],position:[20,0,0] as [number,number,number]}],sourceRefs:[...floor.sourceRefs!,{...floor.sourceRefs![0],index:2}]};
 const player={x:20,y:.925,z:0};
 const liveFloor=(x:number)=>world.castRay(new RAPIER.Ray({x,y:2,z:0},{x:0,y:-1,z:0}),3,true,RAPIER.QueryFilterFlags.ONLY_FIXED);
 const job=old.prebuild([part],'fixture')!;while(!job.step(100)){}
 const built=job.result()!;
 try{
  const falling=world.createRigidBody(RAPIER.RigidBodyDesc.dynamic().setTranslation(20,.4,0));
  world.createCollider(RAPIER.ColliderDesc.ball(.15),falling);
  for(let i=0;i<25;i++)world.step();
  expect(falling.translation().y).toBeLessThan(-.2);
  expect(liveFloor(0)?.collider.handle).toBe(originalHandles[0]);
  expect(liveFloor(20)).toBeNull();expect(liveFloor(40)).toBeNull();
  const handles=old.previewHandles(built)!;expect(handles).toHaveLength(3);
  expect(()=>assertInstalledSceneSupport(world,originalHandles,player,false)).toThrow('does not support');
  expect(assertInstalledSceneSupport(world,handles,player,false).y).toBeCloseTo(.025);
  expect(assertInstalledSceneSupport(world,handles,{...player,x:40},false).y).toBeCloseTo(.025);
  expect(()=>assertInstalledSceneSupport(world,handles,{...player,x:0},false)).toThrow('does not support');
  expect(()=>assertInstalledSceneSupport(world,handles,{...player,x:10},false)).toThrow('does not support');
  expect(()=>assertInstalledPedClearance(world,handles,{x:40,y:.4,z:0},false)).toThrow('obstructs');
  const car=world.createRigidBody(RAPIER.RigidBodyDesc.kinematicPositionBased().setTranslation(20,.5,0));
  expect(assertNativeVehicleTerrainSupport(world,handles,car,[{start:{x:0,y:0,z:0},lineLength:1}]).y).toBeCloseTo(0);
  const next=old.replace([part],candidate=>{
   expect(candidate.reusedPlacementCount).toBe(1);
   expect(new Set(candidate.sources.keys())).toEqual(new Set(handles));
   expect(assertInstalledSceneSupport(world,candidate.sources.keys(),player,false).y).toBeCloseTo(.025);
   expect(assertInstalledSceneSupport(world,candidate.sources.keys(),{...player,x:40},false).y).toBeCloseTo(.025);
  },'fixture',undefined,built);
  world.step();expect(liveFloor(0)).toBeNull();expect(liveFloor(10)).toBeNull();
  expect(handles).toContain(liveFloor(20)?.collider.handle);expect(handles).toContain(liveFloor(40)?.collider.handle);
  expect(originalHandles.filter(handle=>next.sources.has(handle))).toHaveLength(1);
  next.dispose();
 }finally{built.dispose();old.dispose();}
});

test('committing a prepared window after another swap reconciles against the current owner',()=>{
 world=new RAPIER.World({x:0,y:-9.81,z:0});const scene=new Scene();
 const old=installNativeScene(world,scene,[referencedPart()],{datasetIdentity:'fixture'});
 const destination=referencedPart();
 destination.placements.push({...destination.placements[0],position:[20,0,0]});
 destination.sourceRefs!.push({...destination.sourceRefs![0],index:2});
 const job=old.prebuild([destination],'fixture')!;
 while(!job.step(100)){}
 const built=job.result()!,different={...destination,placements:[...destination.placements]};
 const unused=[...built.physical.values()][0];
 different.placements[0]={...destination.placements[0],position:[40,0,0]};
 const current=old.replace([different],undefined,'fixture');
 try{
  expect(current.previewHandles(built)).toBeUndefined();
  const next=current.replace([destination],candidate=>{
   expect(candidate.reusedPlacementCount).toBe(2);
   expect([...new Set([...candidate.sources.values()].map(source=>source.placement?.position[0]))]).toEqual([0,10,20]);
  },'fixture',undefined,built);
  expect(unused.body.collider(0).isEnabled()).toBe(false);
  built.dispose();expect(unused.body.isValid()).toBe(false);expect(world.colliders.len()).toBe(next.sources.size);
  next.dispose();expect(world.colliders.len()).toBe(0);
 }finally{built.dispose();current.dispose();}
});

test('rejecting a prepared terrain swap releases the candidate collision and preserves the live window',()=>{
 world=new RAPIER.World({x:0,y:-9.81,z:0});const scene=new Scene();
 const old=installNativeScene(world,scene,[referencedPart()],{datasetIdentity:'fixture'});
 const part=referencedPart();part.placements[0].position=[20,0,0];
 const job=old.prebuild([part],'fixture')!;while(!job.step(100)){}
 const built=job.result()!,oldHandles=[...old.sources.keys()];
 const incoming=[...built.physical.values()][0];
 try{
  expect(()=>old.replace([part],candidate=>{
   expect(candidate.sources.has(incoming.sources.keys().next().value!)).toBe(true);
   throw Error('reject candidate');
  },'fixture',undefined,built)).toThrow('reject candidate');
  expect(incoming.body.isValid()).toBe(false);
  expect(scene.children).toEqual([old.root]);
  expect([...old.sources.keys()]).toEqual(oldHandles);
  expect(world.colliders.len()).toBe(oldHandles.length);
  expect(world.getCollider(oldHandles[0]).isEnabled()).toBe(true);
 }finally{built.dispose();old.dispose();}
});

test('map attractor identities survive placement reindexing and reject removed or disposed source entities',()=>{
 world=new RAPIER.World({x:0,y:-9.81,z:0});const part=makePart(),fx={position:[.25,0,0] as [number,number,number],type:3,attractor:{type:5,queueDir:[0,1,0] as [number,number,number],useDir:[0,1,0] as [number,number,number],forwardDir:[0,1,0] as [number,number,number],scriptName:'PCUSTOM',probability:100,lookProbability:35,flags:1}};part.model.geometries[0].effects=[fx];part.sourceRefs=[10,11].map(index=>({namespace:'primary',index,format:'text',sourceName:'chairs.ipl'}));
 const installed=installNativeScene(world,new Scene(),[part],{datasetIdentity:'map-attractor-fixture'}),before=installed.mapAttractorsNear(0,0,0,50);expect(before).toHaveLength(2);expect(before.map(e=>installed.mapAttractorExists(e.key))).toEqual([true,true]);
 expect(before[0]).toMatchObject({probability:100,lookProbability:35,flags:1});
 const [x,y,z]=part.placements[0].position;
 expect(installed.attractorsNear(x,y,.1)).toEqual([]);
 expect(installed.mapAttractorsNear(x,y,z,.1)).toEqual([before[0]]);
 const nextPart=makePart();nextPart.model.geometries[0].effects=[fx];nextPart.placements=[{...part.placements[1]},{...part.placements[1],position:[20,0,0]}];nextPart.sourceRefs=[11,12].map(index=>({namespace:'primary',index,format:'text',sourceName:'chairs.ipl'}));const next=installed.replace([nextPart],undefined,'map-attractor-fixture'),after=next.mapAttractorsNear(0,0,0,50);
 expect(after[0].key).toBe(before[1].key);expect(after[0].key).not.toBe(before[0].key);expect(next.mapAttractorExists(before[0].key)).toBe(false);expect(installed.mapAttractorExists(before[1].key)).toBe(false);expect(installed.attractorsNear(0,0,50)).toEqual([]);next.dispose();expect(next.mapAttractorExists(after[0].key)).toBe(false);
});

test('only newly streamed walkable floors can lift the retained player and headroom is rechecked',()=>{
 world=new RAPIER.World({x:0,y:-9.81,z:0});
 const floor=world.createCollider(RAPIER.ColliderDesc.cuboid(4,.25,4).setTranslation(0,-.17,0));
 const previousSources=new Set<number>(),options={allowRestingGroundContact:true,allowRaisedFloor:true,previousSources};
 for(const crouched of [false,true]){
  const half=crouched?.65:.9,center={x:0,y:half,z:0};
  expect(assertInstalledSceneSupport(world,[floor.handle],center,crouched,options).y).toBeCloseTo(.08,4);
  expect(center.y).toBe(half);
  previousSources.add(floor.handle);
  expect(()=>assertInstalledSceneSupport(world,[floor.handle],center,crouched,options)).toThrow('obstructs');
  previousSources.clear();
  const ceiling=world.createCollider(RAPIER.ColliderDesc.cuboid(3,.1,3).setTranslation(0,2*half+.14,0));
  expect(()=>assertInstalledSceneSupport(world,[floor.handle,ceiling.handle],center,crouched,options)).toThrow('obstructs');
  world.removeCollider(ceiling,false);
  const wall=world.createCollider(RAPIER.ColliderDesc.cuboid(.15,2,3).setTranslation(.41,half,0));
  expect(()=>assertInstalledSceneSupport(world,[floor.handle,wall.handle],center,crouched,options)).toThrow('obstructs');
  world.removeCollider(wall,false);
 }
 floor.setTranslation({x:0,y:-.10,z:0});
 expect(()=>assertInstalledSceneSupport(world,[floor.handle],{x:0,y:.65,z:0},true,options)).toThrow('obstructs');
 expect(assertInstalledSceneSupport(world,[floor.handle],{x:0,y:.9,z:0},false,options).y).toBeCloseTo(.15,4);
});

test('the incoming scene can release a shallow scripted placement only if the exit is clear',()=>{
 world=new RAPIER.World({x:0,y:0,z:0});
 const wall=world.createCollider(RAPIER.ColliderDesc.cuboid(.5,2,3).setTranslation(.6,1,0));
 const exit=world.createCollider(RAPIER.ColliderDesc.cuboid(.5,2,3).setTranslation(-.95,1,0));
 const center={x:0,y:.925,z:0};
 expect(()=>assertInstalledPedClearance(world,[wall.handle],center,false)).toThrow('obstructs');
 // Preflight runs before the new colliders have entered the broad phase. Only the new window counts.
 const pose=assertInstalledPedClearance(world,[wall.handle],center,false,'feet');
 expect(pose.x).toBe(0);
 expect(pose.y).toBeCloseTo(.025);
 expect(()=>assertInstalledPedClearance(world,[wall.handle,exit.handle],center,false,'feet')).toThrow('obstructs');
});

test('a scripted destination can resolve a shallow floor and wall on release without moving through a ceiling',()=>{
 world=new RAPIER.World({x:0,y:-9.81,z:0});
 const floor=world.createCollider(RAPIER.ColliderDesc.cuboid(3,.5,3).setTranslation(0,-.5,0));
 const wall=world.createCollider(RAPIER.ColliderDesc.cuboid(.5,2,3).setTranslation(.6,1,0));
 const ceiling=world.createCollider(RAPIER.ColliderDesc.cuboid(3,.5,3).setTranslation(0,2.25,0));
 const center={x:0,y:.853,z:0},handles=[floor.handle,wall.handle];
 expect(assertInstalledPedClearance(world,handles,center,false,'feet').y).toBeCloseTo(-.047);
 expect(()=>assertInstalledPedClearance(world,[...handles,ceiling.handle],center,false,'feet')).toThrow('obstructs');
 expect(()=>assertInstalledPedClearance(world,[floor.handle],{...center,y:.55},false,'feet')).toThrow('obstructs');
});
