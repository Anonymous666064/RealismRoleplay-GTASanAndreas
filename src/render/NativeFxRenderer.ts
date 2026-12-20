import * as THREE from 'three';
import {FX_INFO} from '../assets/fxProject';
import {RENDER_COLOUR,fxTransformPoint,fxTransformVector,type FxMatrix,type FxParticle,type NativeFxManager,type NativeFxPrim,type NativeFxSystem,type RenderInfo} from '../simulation/fx/NativeFx';
/** RwBlendFunction order used by the FX blend IDs. */
const BLEND=[THREE.ZeroFactor,THREE.OneFactor,THREE.SrcColorFactor,THREE.OneMinusSrcColorFactor,THREE.SrcAlphaFactor,THREE.OneMinusSrcAlphaFactor,THREE.DstAlphaFactor,THREE.OneMinusDstAlphaFactor,THREE.DstColorFactor,THREE.OneMinusDstColorFactor,THREE.SrcAlphaSaturateFactor] as const;
const vertexShader=`attribute vec4 fxColor;
varying vec4 vColor;
varying vec2 vUv;
#include <fog_pars_vertex>
void main(){
 vColor=fxColor;vUv=uv;vec4 mvPosition=modelViewMatrix*vec4(position,1.);gl_Position=projectionMatrix*mvPosition;
 #include <fog_vertex>
}`;
/** RW modulates the raster by prelit vertex colour in display space; fog and output conversion then follow the scene. */
const fragmentShader=`uniform sampler2D raster;
uniform bool textured;
varying vec4 vColor;
varying vec2 vUv;
#include <fog_pars_fragment>
void main(){
 vec4 c=vColor*(textured?texture2D(raster,vUv):vec4(1.));
 if(c.a<=0.)discard;
 c.rgb=mix(pow((c.rgb+.055)/1.055,vec3(2.4)),c.rgb/12.92,step(c.rgb,vec3(.04045)));
 gl_FragColor=c;
 #include <fog_fragment>
 #include <colorspace_fragment>
}`;
interface PrimView {mesh:THREE.Mesh<THREE.BufferGeometry,THREE.ShaderMaterial[]>;capacity:number;position:Float32Array;color:Float32Array;rasterMaterials:number[];}
const info:RenderInfo={color1:[0,0,0,0],color2:[0,0,0,0],colorType:0,sizeX:0,sizeY:0,sizeXBias:0,sizeYBias:0,spriteTop:0,spriteBottom:0,spriteLeft:0,spriteRight:0,trailMode:0,trailTime:0,animTextures:false,texture:0,heatHaze:false,selfLit:false,hasDir:false,useVel:false,direction:[0,0,0],smokeType:-1};
const QUAD_UV=[0,0,1,0,0,1,1,1];
const clampByte=(value:number)=>Math.min(255,Math.max(0,value));
const unitAxis=(x:number,y:number,z:number)=>{const length=Math.hypot(x,y,z);return length>1e-6?[x/length,y/length,z/length] as const:undefined;};
const renderAxis=(x:number,y:number,z:number)=>unitAxis(x,z,-y);
/** FxEmitterBP_c::Render's normal pass draws camera-facing, directional, trail and flat quads. */
export class NativeFxRenderer {
 private views=new Map<NativeFxPrim,PrimView>();
 private readonly composites=new Map<NativeFxSystem,FxMatrix>();
 private right=new THREE.Vector3();private up=new THREE.Vector3();private forward=new THREE.Vector3();
 quads=0;
 constructor(private scene:THREE.Scene,private fx:NativeFxManager,private textures:ReadonlyMap<string,THREE.Texture>){}
 private view(prim:NativeFxPrim,count:number,existing:PrimView|undefined){
  if(existing&&existing.capacity>=count)return existing;
  const capacity=Math.max(16,2**Math.ceil(Math.log2(count)));
  const geometry=new THREE.BufferGeometry(),position=new Float32Array(capacity*12),uv=new Uint8Array(capacity*8),color=new Float32Array(capacity*16);
  // WebGL 2 reserves 0xffff for primitive restart.
  const index=capacity*4<=65535?new Uint16Array(capacity*6):new Uint32Array(capacity*6);
  for(let q=0;q<capacity;q++){
   const vertex=q*4,offset=q*6;
   index[offset]=vertex;index[offset+1]=vertex+2;index[offset+2]=vertex+1;
   index[offset+3]=vertex+1;index[offset+4]=vertex+2;index[offset+5]=vertex+3;
   uv.set(QUAD_UV,q*8);
  }
  geometry.setAttribute('position',new THREE.BufferAttribute(position,3).setUsage(THREE.DynamicDrawUsage));geometry.setAttribute('uv',new THREE.BufferAttribute(uv,2));
  geometry.setAttribute('fxColor',new THREE.BufferAttribute(color,4).setUsage(THREE.DynamicDrawUsage));geometry.setIndex(new THREE.BufferAttribute(index,1));
  if(existing){existing.mesh.geometry.dispose();existing.mesh.geometry=geometry;Object.assign(existing,{capacity,position,color});return existing;}
  const bp=prim.bp,slots=bp.infos.some(i=>i.type===FX_INFO.animTex)?4:1;
  const materials:THREE.ShaderMaterial[]=[],rasterMaterials:number[]=[];
  for(let slot=0;slot<slots;slot++){
   const name=bp.textures[slot],texture=name?this.textures.get(name.toLowerCase()):undefined;
   // An unavailable alternate raster uses the primary one.
   if(slot>0&&!texture){rasterMaterials[slot]=0;continue;}
   rasterMaterials[slot]=materials.length;
   materials.push(new THREE.ShaderMaterial({uniforms:{raster:{value:texture??null},textured:{value:!!texture},...THREE.UniformsUtils.clone(THREE.UniformsLib.fog)},vertexShader,fragmentShader,fog:true,transparent:true,depthWrite:false,depthTest:true,side:THREE.DoubleSide,
    blending:THREE.CustomBlending,blendSrc:bp.alphaOn?BLEND[bp.srcBlend]??THREE.SrcAlphaFactor:THREE.OneFactor,blendDst:bp.alphaOn?(BLEND[bp.dstBlend]??THREE.OneMinusSrcAlphaFactor) as THREE.BlendingDstFactor:THREE.ZeroFactor}));
  }
  const mesh=new THREE.Mesh(geometry,materials);mesh.name=`FX ${prim.system.name}/${bp.textures[0]}`;mesh.frustumCulled=false;mesh.renderOrder=5;this.scene.add(mesh);
  const view={mesh,capacity,position,color,rasterMaterials};this.views.set(prim,view);return view;
 }
 /** `dayNightBalance` is CCustomBuildingDNPipeline::m_fDNBalanceParam (1 at night). */
 update(camera:THREE.Camera,dayNightBalance:number){
  camera.updateMatrixWorld();const e=camera.matrixWorld.elements;
  this.right.set(e[0],e[1],e[2]).normalize();this.up.set(e[4],e[5],e[6]).normalize();this.forward.set(-e[8],-e[9],-e[10]).normalize();
  this.composites.clear();
  // FxManager_c::Render passes (1 - balance) * 0.6 + 0.4 to every prim.
  const lighting=(1-Math.min(1,Math.max(0,dayNightBalance)))*.6+.4;
  this.quads=0;
  for(const prim of this.fx.prims){
   // The iOS normal particle pass skips emitters tagged FX_INFO_HEATHAZE (0x4008).
   if(prim.bp.hasHeatHaze)continue;
   const existing=this.views.get(prim);
   if(!prim.particles.length){if(existing)existing.mesh.visible=false;continue;}
   const view=this.view(prim,prim.particles.length,existing),{geometry,material}=view.mesh,animated=material.length>1;
   geometry.clearGroups();let written=0;
   // ANIMTEX keys are one-based. The iOS renderer subtracts one before picking a raster (0x10027cf0c).
   for(let materialIndex=0;materialIndex<material.length;materialIndex++){
    const start=written;
    for(const prt of prim.particles){
     prim.renderInfo(prt,info);
     if(animated&&(view.rasterMaterials[info.texture-1]??0)!==materialIndex)continue;
     if(this.quad(prt,view,written,lighting))written++;
    }
    if(written>start)geometry.addGroup(start*6,(written-start)*6,materialIndex);
   }
   if(written>0){
    // Only active vertices change. UVs and indices are initialized once when a batch grows.
    for(const name of ['position','fxColor']){
     const attribute=geometry.getAttribute(name) as THREE.BufferAttribute;
     attribute.clearUpdateRanges();
     attribute.addUpdateRange(0,written*4*attribute.itemSize);
     attribute.needsUpdate=true;
    }
   }
   view.mesh.visible=written>0;this.quads+=written;
  }
 }
 private particleMatrix(system:NativeFxSystem){
  let matrix=this.composites.get(system);
  if(!matrix){matrix=system.composite();this.composites.set(system,matrix);}
  return matrix;
 }
 private trailSide(direction:readonly [number,number,number]){
  const [x,y,z]=direction,f=this.forward;
  return unitAxis(y*f.z-z*f.y,z*f.x-x*f.z,x*f.y-y*f.x);
 }
 private quad(prt:FxParticle,view:PrimView,q:number,lighting:number){
  // Colour: range and bright variants use the particle's random bytes; lit particles follow the day/night balance.
  let [r,g,b,a]=info.color1;
  if(info.colorType===RENDER_COLOUR.range){r+=(info.color2[0]-r)*prt.randR/255;g+=(info.color2[1]-g)*prt.randG/255;b+=(info.color2[2]-b)*prt.randB/255;}
  else if(info.colorType===RENDER_COLOUR.bright){const offset=(prt.randR/255*2-1)*info.color2[3];r+=offset;g+=offset;b+=offset;}
  const light=info.selfLit?1:lighting*Math.min(1,prt.brightness);
  r=clampByte(r)*prt.multColor[0]/255*light;g=clampByte(g)*prt.multColor[1]/255*light;b=clampByte(b)*prt.multColor[2]/255*light;a=clampByte(a)*prt.multColor[3]/255;
  if(a<=0)return false;
  const bias=prt.randG/255*2-1,sx=(info.sizeX+info.sizeXBias*bias)*prt.multSize,sy=(info.sizeY+info.sizeYBias*bias)*prt.multSize;
  if(!(Math.abs(sx)>0||Math.abs(sy)>0))return false;
  const composite=prt.local||info.flat||info.hasDir&&!info.useVel?this.particleMatrix(prt.system):undefined;
  const native=prt.local?fxTransformPoint(composite!,...prt.pos):prt.pos;
  const px=native[0],py=native[2],pz=-native[1];
  let ax:number,ay:number,az:number,bx:number,by:number,bz:number,left=info.spriteLeft*sx,right=info.spriteRight*sx,top=info.spriteTop*sy,bottom=info.spriteBottom*sy;
  if(info.flat){
   const m=composite!,rv=fxTransformVector(m,info.flat[0],info.flat[1],info.flat[2]),uv=fxTransformVector(m,info.flat[3],info.flat[4],info.flat[5]);
   const rx=renderAxis(...rv)??[1,0,0],ux=renderAxis(...uv)??[0,0,-1];ax=rx[0];ay=rx[1];az=rx[2];bx=ux[0];by=ux[1];bz=ux[2];
  }else if(info.trailMode){
   // Trail length: world-space trails read TRAILTIME in native frames, screen-space trails in milliseconds.
   const seconds=info.trailMode===2?info.trailTime/1000:info.trailTime/50,d=renderAxis(...prt.vel),s=d&&this.trailSide(d),length=Math.hypot(...prt.vel)*seconds;
   if(!d||!s)return false;
   ax=s[0];ay=s[1];az=s[2];bx=d[0];by=d[1];bz=d[2];left=.5*sx;right=-.5*sx;top=0;bottom=-length;
  }else if(info.hasDir){
   const dir=info.useVel?prt.vel:fxTransformVector(composite!,...info.direction),d=renderAxis(...dir),s=d&&this.trailSide(d);
   if(d&&s){ax=s[0];ay=s[1];az=s[2];bx=d[0];by=d[1];bz=d[2];}
   else{ax=this.right.x;ay=this.right.y;az=this.right.z;bx=this.up.x;by=this.up.y;bz=this.up.z;}
  }else{
   const angle=prt.rotation*prt.multRot*Math.PI/180,c=Math.cos(angle),s=Math.sin(angle),R=this.right,U=this.up;
   ax=R.x*c+U.x*s;ay=R.y*c+U.y*s;az=R.z*c+U.z*s;bx=-R.x*s+U.x*c;by=-R.y*s+U.y*c;bz=-R.z*s+U.z*c;
  }
  const packedRed=r/255,packedGreen=g/255,packedBlue=b/255,packedAlpha=a/255;
  for(let i=0;i<4;i++){
   const x=i%2?right:left,y=i<2?top:bottom,vertex=q*4+i,point=vertex*3,colour=vertex*4;
   view.position[point]=px+ax*x+bx*y;view.position[point+1]=py+ay*x+by*y;view.position[point+2]=pz+az*x+bz*y;
   view.color[colour]=packedRed;view.color[colour+1]=packedGreen;view.color[colour+2]=packedBlue;view.color[colour+3]=packedAlpha;
  }
  return true;
 }
 snapshot(){return {quads:this.quads,meshes:this.views.size};}
 dispose(){for(const view of this.views.values()){view.mesh.removeFromParent();view.mesh.geometry.dispose();for(const m of view.mesh.material)m.dispose();}this.views.clear();this.composites.clear();}
}
