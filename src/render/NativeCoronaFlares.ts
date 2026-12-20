import * as THREE from 'three';
import {SUN_FLARE,type FlareSprite} from '../world/nativeCoronaFlares';
import {MAX_NUM_CORONAS} from '../world/nativeCoronas';
import {uploadWrittenVertices} from './bufferUpload';

const CAPACITY=(MAX_NUM_CORONAS+1)*SUN_FLARE.length;
const vertexShader=`attribute vec2 corner;attribute vec2 center;attribute vec2 extent;attribute vec3 tint;varying vec2 vUv;varying vec3 vTint;
void main(){vUv=vec2(corner.x*.5+.5,.5-corner.y*.5);vTint=tint;gl_Position=vec4(center+corner*extent,0.,1.);}`;
// The sprite's own colour bytes modulate the raster in display space; additive (ONE, ONE).
const fragmentShader=`uniform sampler2D raster;varying vec2 vUv;varying vec3 vTint;
void main(){vec3 c=texture2D(raster,vUv).rgb*vTint;c=mix(pow((c+.055)/1.055,vec3(2.4)),c/12.92,step(c,vec3(.04045)));gl_FragColor=vec4(c,0.);
 #include <colorspace_fragment>
}`;
/** The flare sprites of CCoronas::Render: 2D `coronastar` quads sized in raster pixels, additive and drawn without
 * depth, right after the coronas. */
export class NativeCoronaFlaresMesh {
 private mesh:THREE.Mesh<THREE.BufferGeometry,THREE.ShaderMaterial>;
 private capacity=0;
 drawn=0;
 /** Test hook: hides the sprites without changing what the frame computes. */
 hidden=false;
 constructor(scene:THREE.Scene){
  this.mesh=new THREE.Mesh(new THREE.BufferGeometry(),new THREE.ShaderMaterial({uniforms:{raster:{value:null}},vertexShader,fragmentShader,transparent:true,depthTest:false,depthWrite:false,
   side:THREE.DoubleSide,blending:THREE.CustomBlending,blendSrc:THREE.OneFactor,blendDst:THREE.OneFactor,fog:false}));
  this.mesh.name='Native corona flares';this.mesh.frustumCulled=false;this.mesh.visible=false;this.mesh.renderOrder=6.05;
  scene.add(this.mesh);
 }
 private reserve(sprites:number){
  const capacity=Math.min(CAPACITY,Math.max(SUN_FLARE.length,sprites,this.capacity*2));
  const geometry=new THREE.BufferGeometry(),corner=new Float32Array(capacity*8),index=new Uint16Array(capacity*6);
  for(let i=0;i<capacity;i++){
   const v=i*4;corner.set([-1,1,1,1,1,-1,-1,-1],i*8);index.set([v,v+1,v+2,v,v+2,v+3],i*6);
  }
  geometry.setAttribute('position',new THREE.BufferAttribute(new Float32Array(capacity*12),3));
  geometry.setAttribute('corner',new THREE.BufferAttribute(corner,2));
  geometry.setAttribute('center',new THREE.BufferAttribute(new Float32Array(capacity*8),2).setUsage(THREE.DynamicDrawUsage));
  geometry.setAttribute('extent',new THREE.BufferAttribute(new Float32Array(capacity*8),2).setUsage(THREE.DynamicDrawUsage));
  geometry.setAttribute('tint',new THREE.BufferAttribute(new Float32Array(capacity*12),3).setUsage(THREE.DynamicDrawUsage));
  geometry.setIndex(new THREE.BufferAttribute(index,1));
  const previous=this.mesh.geometry;this.mesh.geometry=geometry;previous.dispose();this.capacity=capacity;
 }
 /** `raster` is the drawing buffer the sprite sizes are in pixels of. */
 frame(sprites:readonly FlareSprite[],raster:{width:number;height:number},texture:THREE.Texture|undefined){
  const count=texture&&raster.width>0&&raster.height>0?Math.min(sprites.length,CAPACITY):0;
  if(count>this.capacity)this.reserve(count);
  const geometry=this.mesh.geometry;
  this.drawn=count;this.mesh.visible=count>0&&!this.hidden;geometry.setDrawRange(0,count*6);
  if(!count)return;
  const center=geometry.getAttribute('center') as THREE.BufferAttribute,extent=geometry.getAttribute('extent') as THREE.BufferAttribute,tint=geometry.getAttribute('tint') as THREE.BufferAttribute;
  for(let n=0;n<count;n++){
   const {position,halfSize,color}=sprites[n];
   const width=halfSize*2/raster.width,height=halfSize*2/raster.height;
   const r=color[0]/255,g=color[1]/255,b=color[2]/255;
   for(let v=0;v<4;v++){
    const vertex=n*4+v;
    center.setXY(vertex,position[0],position[1]);
    extent.setXY(vertex,width,height);
    tint.setXYZ(vertex,r,g,b);
   }
  }
  this.mesh.material.uniforms.raster.value=texture;
  uploadWrittenVertices(geometry,count*4,['center','extent','tint']);
 }
 dispose(){this.mesh.removeFromParent();this.mesh.geometry.dispose();this.mesh.material.dispose();}
}
