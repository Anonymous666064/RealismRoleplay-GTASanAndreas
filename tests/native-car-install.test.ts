import {readFileSync} from 'node:fs';
import {afterEach,beforeAll,expect,test} from 'vitest';
import RAPIER from '@dimforge/rapier3d-compat';
import {Scene,Matrix4,Mesh} from 'three';
import {readDff} from '../src/assets/dff';
import {readCol} from '../src/assets/col';
import {readVehicleIde} from '../src/assets/vehicleIde';
import {readHandling} from '../src/assets/handling';
import {prepareHandling} from '../src/simulation/nativeHandling';
import {installNativeCar} from '../src/simulation/installNativeCar';
let world:RAPIER.World;
beforeAll(async()=>{await RAPIER.init();});afterEach(()=>world?.free());
function assets(){
  const model=readDff(new Uint8Array(readFileSync('tests/fixtures/dragonff-model.dff')));
  for(const [name,x,y] of [['wheel_lf_dummy',-1,2],['wheel_lb_dummy',-1,-2],['wheel_rf_dummy',1,2],['wheel_rb_dummy',1,-2]] as const)model.frames.push({name,parent:0,matrix:new Matrix4().makeTranslation(x,y,0).toArray()});
  model.atomics.push({...model.atomics[0],frame:model.frames.findIndex(f=>f.name==='wheel_rf_dummy')});
  return {model,collision:readCol(new Uint8Array(readFileSync('tests/fixtures/dragonff-collision-v3.col')))[0],
    vehicle:readVehicleIde('cars\n492 diagnostic diagnostic car TEST TEST null normal 10 0 0 -1 1 1\nend').records[0],
    handling:prepareHandling(readHandling('TEST 1000 2000 0 0 0 0 75 .8 .9 .5 5 180 24 10 R P 8 .6 0 35 1.2 .15 .02 .25 -.25 .5 0 .25 .7 12345 0 0 1 2 3').records[0],0)};
}
const pose={position:{x:10,y:3,z:-20},rotation:{x:0,y:0,z:0,w:1}},response={friction:.4,restitution:0};
test('car assembly owns model, collision and controller and interpolates the shared chassis pose',()=>{
  world=new RAPIER.World({x:0,y:-9.81,z:0});const scene=new Scene(),car=installNativeCar(world,scene,assets(),pose,response);
  expect(scene.children).toContain(car.root);expect(car.sources.size).toBe(3);expect(car.root.position.toArray()).toEqual([10,3,-20]);
  for(const name of ['wheel_lf_dummy','wheel_lb_dummy','wheel_rf_dummy','wheel_rb_dummy'])expect(car.root.getObjectByName(name)!.children.filter(c=>c instanceof Mesh)).toHaveLength(1);
  expect(car.root.children[0].rotation.x).toBeCloseTo(-Math.PI/2,7);expect(car.snapshot().previousGas).toBe(0);
  car.body.setTranslation({x:20,y:3,z:-20},true);car.update(.5);expect(car.root.position.x).toBe(15);
  const visibleCount=()=>{let count=0;car.root.traverse(o=>{if(o instanceof Mesh&&o.visible)count++;});return count;};
  const nearCount=visibleCount();car.setViewDistance(9800,1);expect(visibleCount()).toBeLessThan(nearCount);expect(visibleCount()).toBe(4);
  car.setViewDistance(45001,1);expect(visibleCount()).toBe(0);car.setViewDistance(0,1);expect(visibleCount()).toBe(nearCount);
  let disposedGeometry=false;car.root.traverse(o=>{if(o instanceof Mesh)o.geometry.addEventListener('dispose',()=>{disposedGeometry=true;});});
  car.dispose();car.dispose();expect(disposedGeometry).toBe(true);expect(scene.children).toHaveLength(0);expect(world.bodies.len()).toBe(0);expect(world.colliders.len()).toBe(0);
  expect(()=>car.update(1)).toThrow(/disposed/);expect(()=>car.setViewDistance(0,1)).toThrow(/disposed/);
});
test('invalid wheel geometry rejects before installing scene or physical objects',()=>{
  world=new RAPIER.World({x:0,y:0,z:0});const scene=new Scene(),a=assets();a.model.frames.pop();
  expect(()=>installNativeCar(world,scene,a,pose,response)).toThrow(/wheel_rb_dummy/);expect(scene.children).toHaveLength(0);expect(world.bodies.len()).toBe(0);
});
test('a transformed scene root rejects instead of separating visible and physical poses',()=>{
  world=new RAPIER.World({x:0,y:0,z:0});const scene=new Scene();scene.position.x=2;
  expect(()=>installNativeCar(world,scene,assets(),pose,response)).toThrow(/untransformed/);expect(world.bodies.len()).toBe(0);
});
test('visual installation failure rolls back the already-created controller and chassis',()=>{
  world=new RAPIER.World({x:0,y:0,z:0});const scene=new Scene(),a=assets();a.model.frames[0].matrix[12]=1e8;
  expect(()=>installNativeCar(world,scene,a,pose,response)).toThrow(/coordinate limit/);
  expect(scene.children).toHaveLength(0);expect(world.bodies.len()).toBe(0);expect(world.colliders.len()).toBe(0);
});
test('car assembly applies and updates instance paint and rejects repaint after disposal',()=>{
 world=new RAPIER.World({x:0,y:0,z:0});const a=assets();
 a.model.geometries.forEach(g=>{g.flags|=64;g.materials.forEach(m=>m.color=[60,255,0,255]);});
 const car=installNativeCar(world,new Scene(),{...a,colors:[[10,20,30],[0,0,0],[0,0,0],[0,0,0]]},pose,response);
 const materials=new Set<any>();car.root.traverse(o=>{if(o instanceof Mesh)(Array.isArray(o.material)?o.material:[o.material]).forEach(m=>materials.add(m));});
 for(const m of materials)expect(m.color.toArray()).toEqual([10/255,20/255,30/255]);
 car.setColors([[40,50,60],[0,0,0],[0,0,0],[0,0,0]]);for(const m of materials)expect(m.color.toArray()).toEqual([40/255,50/255,60/255]);
 car.dispose();expect(()=>car.setColors([[0,0,0],[0,0,0],[0,0,0],[0,0,0]])).toThrow(/disposed/);
});
test('assembled native light materials stay white when car paint changes',()=>{
 world=new RAPIER.World({x:0,y:0,z:0});const a=assets();
 const lightTexture={name:'vehiclelights128',filter:1,addressU:1,addressV:1,hasAlpha:false,mips:[{width:1,height:1,data:new Uint8ClampedArray([255,255,255,255])}]};
 a.model.geometries.forEach(g=>{g.flags|=64;g.materials.forEach(m=>{m.color=[60,255,0,255];m.texture=lightTexture.name;});});
 const car=installNativeCar(world,new Scene(),{...a,textures:[lightTexture],lightTexture,colors:[[10,20,30],[0,0,0],[0,0,0],[0,0,0]]},pose,response);
 try{
  car.setColors([[40,50,60],[0,0,0],[0,0,0],[0,0,0]]);
  let count=0;car.root.traverse(o=>{if(o instanceof Mesh)for(const material of Array.isArray(o.material)?o.material:[o.material]){expect((material as any).color.toArray()).toEqual([1,1,1]);count++;}});expect(count).toBeGreaterThan(0);
 }finally{car.dispose();}
});
test('upgrades cannot supply or shadow a base car frame with their own frame indices',()=>{
  world=new RAPIER.World({x:0,y:0,z:0});
  const a=assets(),part=assets().model;
  for(const x of [3,4])a.model.frames.push({name:'engine',parent:0,matrix:new Matrix4().makeTranslation(x,2,1).toArray()});
  const car=installNativeCar(world,new Scene(),a,pose,response);
  const engine=car.root.getObjectByName('engine')!;
  part.frames[0].name='engine';
  part.frames[1].name='only_on_part';
  const remove=car.attachPart(part,[],'wheel_lf_dummy');
  expect(remove).toBeTypeOf('function');
  const child=car.root.getObjectByName('only_on_part')!;
  car.root.updateMatrixWorld();
  const attached=child.matrixWorld.clone();
  car.root.updateMatrixWorld(true);
  expect(child.matrixWorld.equals(attached)).toBe(true);
  expect(car.hasFrame('only_on_part')).toBe(false);
  expect(car.nativeFramePosition('only_on_part')).toBeUndefined();
  expect(car.nativeFramePosition('engine')?.toArray()).toEqual([3,2,1]);
  car.nativeFramePosition('engine')!.set(0,0,0);
  const before=car.frameWorldPosition('engine')!;
  engine.matrix.elements[12]+=2;
  engine.matrixWorldNeedsUpdate=true;
  expect(car.frameWorldPosition('engine')!.x).toBeCloseTo(before.x+2);
  expect(car.nativeFramePosition('engine')?.x).toBe(3);
  remove!();
  expect(car.nativeFramePosition('engine')?.x).toBe(3);
  car.dispose();
});
test('detached wheels stay gone across render passes and repairs respect distance culling',()=>{
  world=new RAPIER.World({x:0,y:0,z:0});
  const car=installNativeCar(world,new Scene(),assets(),pose,response);
  const visible=()=>{
    let count=0;
    car.root.getObjectByName('wheel_lf_dummy')!.traverseVisible(node=>{if(node instanceof Mesh)count++;});
    return count;
  };
  expect(visible()).toBe(1);
  car.setWheelHidden('frontLeft',true);
  for(const distance of [0,9800,45001,0]){
    car.setViewDistance(distance,1);
    expect(visible()).toBe(0);
  }
  car.setViewDistance(45001,1);
  car.setWheelHidden('frontLeft',false);
  expect(visible()).toBe(0);
  car.setViewDistance(0,1);
  expect(visible()).toBe(1);
  car.dispose();
});

test('checking the scene for arriving traffic leaves existing subtrees untouched',()=>{
 world=new RAPIER.World({x:0,y:0,z:0});
 const scene=new Scene(),other=new Mesh();
 scene.matrixAutoUpdate=false;
 scene.add(other);
 let visits=0;
 const update=other.updateMatrixWorld.bind(other);
 other.updateMatrixWorld=force=>{visits++;update(force);};
 const car=installNativeCar(world,scene,assets(),pose,response);
 try{
  expect(visits).toBe(0);
  expect(car.root.matrixWorld.elements.slice(12,15)).toEqual([10,3,-20]);
 }finally{car.dispose();}
});

test('a transformed parent or manually changed scene matrix still rejects physical traffic',()=>{
 world=new RAPIER.World({x:0,y:0,z:0});
 const parent=new Scene(),scene=new Scene();
 scene.matrixAutoUpdate=false;
 parent.add(scene);
 parent.position.z=1;
 expect(()=>installNativeCar(world,scene,assets(),pose,response)).toThrow(/untransformed/);
 parent.remove(scene);
 scene.matrixWorld.identity();
 scene.matrix.makeTranslation(1,0,0);
 expect(()=>installNativeCar(world,scene,assets(),pose,response)).toThrow(/untransformed/);
 expect(world.bodies.len()).toBe(0);
});

test('a composed car skips clean scene visits and updates moving components even after a seat or frame query',()=>{
 world=new RAPIER.World({x:0,y:0,z:0});
 const scene=new Scene(),a=assets();
 scene.matrixAutoUpdate=false;
 a.model.frames.push({name:'door_lf_dummy',parent:0,matrix:new Matrix4().makeTranslation(1,0,0).toArray()});
 a.model.frames.push({name:'window',parent:a.model.frames.length-1,matrix:new Matrix4().makeTranslation(0,1,0).toArray()});
 const car=installNativeCar(world,scene,a,pose,response);
 const visual=car.root.children[0],windowFrame=car.root.getObjectByName('window')!;
 const update=visual.updateMatrixWorld;
 let visits=0;
 visual.updateMatrixWorld=function(force){visits++;update.call(this,force);};
 const initial=windowFrame.matrixWorld.clone();
 car.update(1);
 scene.updateMatrixWorld();
 expect(visits).toBe(0);
 car.setDoorAngle(2,2,Math.PI/2);
 car.frameWorldPosition('door_lf_dummy');
 scene.updateMatrixWorld();
 expect(windowFrame.matrixWorld.equals(initial)).toBe(false);
 const opened=windowFrame.matrixWorld.clone();
 scene.updateMatrixWorld(true);
 expect(windowFrame.matrixWorld.equals(opened)).toBe(true);
 car.setFrameBasis('door_lf_dummy',[]);
 scene.updateMatrixWorld();
 expect(windowFrame.matrixWorld.equals(initial)).toBe(true);
 car.body.setTranslation({x:13,y:3,z:-20},true);
 car.update(1);
 const moved=windowFrame.matrixWorld.clone();
 expect(moved.elements[12]-initial.elements[12]).toBeCloseTo(3);
 visits=0;
 scene.updateMatrixWorld();
 expect(visits).toBe(0);
 scene.updateMatrixWorld(true);
 expect(visits).toBe(1);
 expect(windowFrame.matrixWorld.equals(moved)).toBe(true);
 car.dispose();
});
