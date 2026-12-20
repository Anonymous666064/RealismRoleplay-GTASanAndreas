import {expect,test} from 'vitest';
import * as THREE from 'three';
import {NativeBrightLightsMesh} from '../src/render/NativeBrightLights';
import {NativeCoronaFlaresMesh} from '../src/render/NativeCoronaFlares';
import {NativeCoronaReflections} from '../src/render/NativeCoronaReflections';
import {NativePostEffects} from '../src/render/NativePostEffects';
import {NativeWeatherEffects} from '../src/render/NativeWeatherEffects';
import {NativeWorldCoronas} from '../src/render/NativeWorldCoronas';
import {FLARE,SUN_FLARE,coronaFlares} from '../src/world/nativeCoronaFlares';
import {MAX_NUM_CORONAS,NativeCoronas} from '../src/world/nativeCoronas';

const mesh=(scene:THREE.Scene,name:string)=>scene.getObjectByName(name) as THREE.Mesh<THREE.BufferGeometry,THREE.ShaderMaterial>;
const attribute=(object:THREE.Mesh,name:string)=>object.geometry.getAttribute(name) as THREE.BufferAttribute;

test('coronas, wet reflections and bright lights upload their active vertex prefixes',()=>{
 const scene=new THREE.Scene(),camera=new THREE.PerspectiveCamera(60,1,.1,100),raster=new THREE.Texture();
 camera.updateMatrixWorld();
 const coronas=new NativeCoronas(),world=new NativeWorldCoronas(scene),reflections=new NativeCoronaReflections(scene),lights=new NativeBrightLightsMesh(scene);
 try{
  coronas.register({id:1,position:[0,12,0],color:[255,192,100],size:2,intensity:255,range:50,fullBrightAtStart:true},[0,0,0]);
  world.frame(camera,coronas,raster,0);
  reflections.frame(camera,[{position:[0,12,0],size:2,color:[255,192,100],farClip:50,heightFactor:1}],1,raster);
  for(const name of ['Native coronas','Native corona reflections']){
   const object=mesh(scene,name);
   expect(object.geometry.drawRange.count).toBe(6);
   expect(attribute(object,'center').updateRanges).toEqual([{start:0,count:12}]);
   expect(attribute(object,'extent').updateRanges).toEqual([{start:0,count:8}]);
   expect(attribute(object,'tint').updateRanges).toEqual([{start:0,count:16}]);
  }
  lights.frame({positions:[0,8,0,.1,8,0,0,8,.1],colors:new Array(12).fill(255)},camera);
  const lightMesh=mesh(scene,'Native bright lights');
  expect(lightMesh.geometry.drawRange.count).toBe(3);
  expect(attribute(lightMesh,'position').updateRanges).toEqual([{start:0,count:9}]);
  expect(attribute(lightMesh,'color').updateRanges).toEqual([{start:0,count:12}]);
 }finally{world.dispose();reflections.dispose();lights.dispose();raster.dispose();}
});

test('the flare geometry grows for busy scenes and sends only the sprites drawn when the count falls',()=>{
 const scene=new THREE.Scene(),flares=new NativeCoronaFlaresMesh(scene),raster=new THREE.Texture();
 const object=mesh(scene,'Native corona flares'),viewport={width:844,height:390};
 const sprites=coronaFlares(FLARE.sun,[.5,0],[255,180,120],255,()=>1),capacity=(MAX_NUM_CORONAS+1)*SUN_FLARE.length;
 try{
  flares.frame(sprites,viewport,raster);
  expect(object.geometry.drawRange.count).toBe(sprites.length*6);
  expect(attribute(object,'center').count).toBe(sprites.length*4);
  const initial=object.geometry;
  let disposed=false;initial.addEventListener('dispose',()=>{disposed=true;});
  flares.frame(Array.from({length:capacity+1},()=>sprites[0]),viewport,raster);
  expect(disposed).toBe(true);
  expect(object.geometry.drawRange.count).toBe(capacity*6);
  flares.frame(sprites.slice(-1),viewport,raster);
  expect(object.geometry.drawRange.count).toBe(6);
  expect(attribute(object,'center').updateRanges).toEqual([{start:0,count:8}]);
  expect(attribute(object,'tint').updateRanges).toEqual([{start:0,count:12}]);
  expect(attribute(object,'center').getX(0)).toBeCloseTo(sprites.at(-1)!.position[0]);
 }finally{flares.dispose();raster.dispose();}
});

test('rain and vision grain hold a single greyscale byte per texel in the original sample order',()=>{
 const scene=new THREE.Scene();let calls=0;
 const random=()=>(calls++%256)/256;
 const weather=new NativeWeatherEffects(scene,random),post=new NativePostEffects(scene,random);
 try{
  weather.grainStrength=16;
  weather.update(new THREE.PerspectiveCamera(),{rain:0,wind:0,windDir:{x:0,y:0,z:0},rainbow:0,noRain:false},undefined,false,{width:844,height:390});
  expect(calls).toBe(256*256);
  post.update(undefined,undefined,{vision:'nightvision',drawingBufferWidth:844,drawingBufferHeight:390});
  expect(calls).toBe(2*256*256);
  const rain=mesh(scene,'Native rain grain').material.uniforms.raster.value as THREE.DataTexture;
  const night=mesh(scene,'Native night vision grain').material.uniforms.grain.value as THREE.DataTexture;
  const infrared=mesh(scene,'Native infrared grain').material.uniforms.grain.value as THREE.DataTexture;
  expect(infrared).toBe(night);
  for(const texture of [rain,night]){
   expect(texture.format).toBe(THREE.RedFormat);
   const data=texture.image.data;
   if(!(data instanceof Uint8Array))throw new TypeError('Expected byte grain data');
   expect(data.byteLength).toBe(256*256);
   expect([...data.slice(253,259)]).toEqual([253,254,255,0,1,2]);
  }
 }finally{weather.dispose();post.dispose();}
});
