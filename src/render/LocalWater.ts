import * as THREE from 'three';
import {readWater,visibleWaterPolygons,waterGeometry} from '../assets/water';
import type {ImportedLighting} from '../world/LocalTimecycle';
import {clampWaterEdgeVertex,WATER_BLOCK_SIZE,WATER_MAP_EDGE,WaterLevelIndex} from '../world/waterLevel';
import {NearestWater} from '../world/nearestWater';
import {DETAILED_WATER_DIST,DetailedWaterBuilder,FLAT_WATER_LIGHT,WATER_SINE_TABLE,WAVE_MULTIPLIERS_X,WAVE_MULTIPLIERS_Y,waterCameraRange,waterRenderWavePhases,waterSurface,type WaterCameraRange,type WaterSurface} from '../world/waterWaves';
import {WaterTextureMotion} from '../world/waterTextureMotion';
import {WATER_SURFACE_RENDER_ORDER} from './boatWaterDepth';

const EDGE=WATER_MAP_EDGE;
// RenderSeabedSector projects 8 repetitions over a 500-unit block at z=-70.
// At the edge of the map, only the outer 4% of each block overlaps the authored seabed.
const SEABED_EDGE=EDGE-WATER_BLOCK_SIZE*.04,SEABED_HEIGHT=-70,SEABED_TILE_SIZE=WATER_BLOCK_SIZE/8;
function mapEdgeStrips(edge:number):WaterCameraRange[]{
  return [
    {minX:-Infinity,maxX:-edge,minY:-Infinity,maxY:Infinity},
    {minX:edge,maxX:Infinity,minY:-Infinity,maxY:Infinity},
    {minX:-edge,maxX:edge,minY:-Infinity,maxY:-edge},
    {minX:-edge,maxX:edge,minY:edge,maxY:Infinity},
  ];
}
// RenderWater (iOS ARM64 0x10048b38c) sends exterior blocks through RenderWaterRectangle
// with z=0, big waves=1 and small waves=0. Adjacent flat blocks can share one rectangle.
const sampleOcean:WaterSurface['sample']=(_x,_y,out)=>{out[0]=0;out[1]=1;out[2]=0;};
const OPEN_OCEAN=mapEdgeStrips(EDGE).map(bounds=>({...bounds,sample:sampleOcean}));

function makeSeabedMaterial(){
  // The seabed writes depth before the translucent surface. Both faces are visible in DefinedState.
  const material=new THREE.MeshBasicMaterial({side:THREE.DoubleSide,transparent:true,forceSinglePass:true,depthWrite:true,alphaTest:1/255,toneMapped:false});
  material.onBeforeCompile=shader=>{
    shader.fragmentShader=shader.fragmentShader.replace('#include <map_fragment>',`
      #ifdef USE_MAP
        vec4 seabed = texture2D(map, vMapUv);
        diffuseColor.rgb = sRGBTransferEOTF(vec4(seabed.rgb * (80.0/255.0),1.0)).rgb;
        diffuseColor.a *= seabed.a;
      #endif`);
  };
  material.customProgramCacheKey=()=>'native-seabed';
  return material;
}
function makeWaveLookup(){
  const values=new Float32Array(WATER_SINE_TABLE.length*2);
  for(let i=0;i<WATER_SINE_TABLE.length;i++){
    values[2*i]=WATER_SINE_TABLE[i];values[2*i+1]=WATER_SINE_TABLE[(i+64)&255];
  }
  const texture=new THREE.DataTexture(values,WATER_SINE_TABLE.length,1,THREE.RGFormat,THREE.FloatType);
  texture.needsUpdate=true;
  return texture;
}
const channelByte=(value:number)=>Math.trunc(value*255+1e-9)&255;
const linearColourByte=(value:number)=>channelByte(value<=.0031308?value*12.92:1.055*value**(1/2.4)-.055);

/** Native water surfaces with timecycle colour and wave-aware gameplay heights from WATER.DAT.
 * CWaterLevel::RenderWater's split (see waterWaves.ts): polygons render flat outside the camera range (SetCameraRange,
 * ±48 units) and, inside it, as a 2-unit grid displaced by CalculateWavesOnlyForCoordinate in the vertex shader.
 * The flat meshes discard their fragments inside the range, which the detailed mesh covers instead. */
export class LocalWater {
  private meshes:THREE.Mesh<THREE.BufferGeometry,THREE.MeshBasicMaterial>[]=[];
  private waveLookup=makeWaveLookup();
  private uniforms={
    uDetailRange:{value:new THREE.Vector4(1,1,0,0)},
    uTextureOffsets:{value:new THREE.Vector4()},
    uWaterBytes:{value:new THREE.Vector3()},
    uWavePhase:{value:new THREE.Vector3()},
    uWavyness:{value:0},
    uWaveMultX:{value:[...WAVE_MULTIPLIERS_X]},
    uWaveMultY:{value:[...WAVE_MULTIPLIERS_Y]},
    uWaterSine:{value:this.waveLookup},
    uWaterTau:{value:Math.fround(2*Math.PI)},
    uWaterRoundMask:{value:0},
  };
  private material=this.waterMaterial(false);
  private detailMaterial=this.waterMaterial(true);
  private detail=new THREE.Mesh(new THREE.BufferGeometry(),this.detailMaterial);
  private ocean=new MapEdgePlane('Open ocean',this.material,EDGE,0,25);
  private seabed=new MapEdgePlane('Offshore seabed',makeSeabedMaterial(),SEABED_EDGE,SEABED_HEIGHT,SEABED_TILE_SIZE);
  private builder=new DetailedWaterBuilder();
  private surfaces:WaterSurface[][]=[];
  private range:WaterCameraRange={minX:0,maxX:0,minY:0,maxY:0};private built?:WaterCameraRange&{area:number};private phases=[0,0,0];private timeMs=0;
  private disposed=false;
  name='';counts=[0,0];
  /** CWaterLevel::m_nWaterTimeOffset, set by syncWater. */
  waterTimeOffset=0;
  /** CWeather::Wavyness, fed from the weather each frame. */
  wavyness=0;
  /** CTimer game time for the water material, supplied by the running game. */
  textureTimeMs?:number;
  readonly textureMotion=new WaterTextureMotion();
  /** Native water heights for gameplay queries (all polygons, including invisible surfaces). */
  levels?:WaterLevelIndex;
  /** CWaterLevel's quads as FindNearestWaterAndItsFlow searches them. */
  nearest?:NearestWater;
  constructor(private scene:THREE.Scene){
    this.detail.name='Imported detailed water';this.detail.frustumCulled=false;this.detail.visible=false;
    this.detail.renderOrder=this.ocean.renderOrder=WATER_SURFACE_RENDER_ORDER;
    this.seabed.renderOrder=-2;
  }
  private waterMaterial(detail:boolean){
    // Water is a sheet. Both faces can share one draw, including when viewed from underwater.
    const material=new THREE.MeshBasicMaterial({side:THREE.DoubleSide,transparent:true,forceSinglePass:true,depthWrite:false,toneMapped:false}),u=this.uniforms;
    // Native rasters carry display-space bytes. Modulate there, then return to
    // linear space for Three's fog/output stages; never mutate a borrowed texture.
    material.onBeforeCompile=shader=>{
      Object.assign(shader.uniforms,{uTextureOffsets:u.uTextureOffsets,uWaterBytes:u.uWaterBytes});
      const sampleFine='vec4 fine = texture2D(map, 2.0*vMapUv + uTextureOffsets.xy);';
      const map=detail?`
        ${sampleFine}
        diffuseColor.rgb = sRGBTransferEOTF(vec4(vWaterColour * fine.rgb,1.0)).rgb;
        diffuseColor.a *= fine.a;`:`
        ${sampleFine}
        vec4 broad = texture2D(map, vMapUv + uTextureOffsets.zw);
        // Composite the two source-over draws in display space with one geometry pass.
        float broadAlpha = broad.a * (90.0/255.0);
        float fineAlpha = fine.a * diffuseColor.a * (1.0 - broadAlpha);
        diffuseColor.a = fineAlpha + broadAlpha;
        vec3 pattern = (fineAlpha*fine.rgb + broadAlpha*broad.rgb) / max(diffuseColor.a, 0.000001);
        vec3 colour = floor(uWaterBytes * ${FLAT_WATER_LIGHT}) / 255.0;
        diffuseColor.rgb = sRGBTransferEOTF(vec4(colour * pattern,1.0)).rgb;`;
      const tint=detail?'varying vec3 vWaterColour;':'uniform vec3 uWaterBytes;';
      shader.fragmentShader=`uniform vec4 uTextureOffsets;\n${tint}\n`+shader.fragmentShader.replace('#include <map_fragment>',`#ifdef USE_MAP\n${map}\n#endif`);
      if(!detail){
        // RenderFlatWater*: everything outside the camera range; native (x,y) = (x,-z).
        Object.assign(shader.uniforms,{uDetailRange:u.uDetailRange});
        shader.vertexShader=`varying vec2 vWaterXY;\n`+shader.vertexShader.replace('#include <begin_vertex>',`#include <begin_vertex>
        vWaterXY = vec2(position.x,-position.z);`);
        shader.fragmentShader=`uniform vec4 uDetailRange;\nvarying vec2 vWaterXY;\n`+shader.fragmentShader.replace('void main() {',`void main() {
        if(vWaterXY.x>uDetailRange.x&&vWaterXY.x<uDetailRange.z&&vWaterXY.y>uDetailRange.y&&vWaterXY.y<uDetailRange.w)discard;`);
        return;
      }
      Object.assign(shader.uniforms,{uWavePhase:u.uWavePhase,uWavyness:u.uWavyness,uWaveMultX:u.uWaveMultX,uWaveMultY:u.uWaveMultY,uWaterSine:u.uWaterSine,uWaterTau:u.uWaterTau,uWaterRoundMask:u.uWaterRoundMask});
      shader.vertexShader=`
        attribute vec2 aWaves;
        attribute float aWaterRectangle;
        uniform highp sampler2D uWaterSine;
        uniform vec3 uWavePhase, uWaterBytes;
        uniform float uWavyness, uWaveMultX[8], uWaveMultY[8], uWaterTau;
        uniform uint uWaterRoundMask;
        varying vec3 vWaterColour;
        float waterRound(float value) {
          return uintBitsToFloat(floatBitsToUint(value) ^ uWaterRoundMask);
        }
        vec2 waterTrig(float phase) {
          float entry = (phase * 256.0) / uWaterTau;
          int index = int(entry);
          vec2 trig = texelFetch(uWaterSine, ivec2(index & 255, 0), 0).rg;
          int cosineIndex = int(entry + 64.0);
          if (cosineIndex != index + 64) {
            trig.y = texelFetch(uWaterSine, ivec2(cosineIndex & 255, 0), 0).r;
          }
          return trig;
        }
      `+shader.vertexShader.replace('#include <begin_vertex>',`#include <begin_vertex>
        vec2 xy = abs(trunc(position.xz));
        float distanceFromCamera = length(position.xz - cameraPosition.xz);
        float waveFade = clamp((1.0 - distanceFromCamera / ${DETAILED_WATER_DIST}.0) * 4.0, 0.0, 1.0);
        float waveMult = uWaveMultX[(int(xy.x) >> 1) & 7] * uWaveMultY[(int(xy.y) >> 1) & 7] * uWavyness;
        vec2 amplitudes = aWaves * waveFade;
        vec3 wave = vec3((2.0 * waveMult) * amplitudes.x, waveMult * amplitudes.y, (0.5 * waveMult) * amplitudes.y);
        // Keep the source's separate float32 multiply and add operations at lookup-bin edges.
        vec2 first = waterTrig((waterRound(xy.x * 0.09817477315664291) + uWavePhase.x) + waterRound(xy.y * 0.09817477315664291));
        vec2 second = waterTrig((waterRound(xy.x * 0.2416609823703766) + uWavePhase.y) + waterRound(xy.y * 0.1208304911851883));
        vec2 third = waterTrig(uWavePhase.z + waterRound(xy.y * 0.3141592741012573));
        transformed.y += (wave.x * first.x + wave.y * second.x) + wave.z * third.x;
        #ifdef USE_MAP
          float light = ${FLAT_WATER_LIGHT};
          if (aWaterRectangle > 0.5) {
            float tilt = -(wave.x * 0.09817477315664291) * first.y + (wave.y * 0.2416609823703766) * second.y;
            vec3 normal = normalize(vec3(tilt + (wave.z * 0.3141592741012573) * third.y, tilt, 1.0));
            float lightingDot = dot(normal, vec3(${FLAT_WATER_LIGHT}));
            light = 0.27 + 0.65 * max(lightingDot, 0.0);
          }
          vWaterColour = floor(uWaterBytes * light) / 255.0;
        #endif`);
    };
    material.customProgramCacheKey=()=>detail?'native-water-detailed-waves-v3':'native-water-flat-v5';
    return material;
  }
  load(text:string,name:string){
    if(this.disposed)throw new Error('Water owner is disposed.');
    const water=readWater(text),next:typeof this.meshes=[],surfaces:WaterSurface[][]=[];
    const renderPolygons=water.polygons.map(p=>({...p,vertices:p.vertices.map(clampWaterEdgeVertex)}));
    try{
      for(const interior of [false,true]){
        const polygons=visibleWaterPolygons(renderPolygons,interior),data=waterGeometry(polygons),geometry=new THREE.BufferGeometry();
        const mesh=new THREE.Mesh(geometry,this.material);next.push(mesh);surfaces.push(polygons.map(waterSurface).filter(s=>!!s));
        geometry.setAttribute('position',new THREE.BufferAttribute(data.positions,3));
        const uv=new Float32Array(data.positions.length/3*2);for(let i=0;i<data.positions.length/3;i++){uv[i*2]=data.positions[i*3]/25;uv[i*2+1]=-data.positions[i*3+2]/25;}geometry.setAttribute('uv',new THREE.BufferAttribute(uv,2));geometry.setIndex(new THREE.BufferAttribute(data.indices,1));
        mesh.name=interior?'Imported interior water':'Imported exterior water';mesh.renderOrder=WATER_SURFACE_RENDER_ORDER;mesh.visible=false;mesh.userData.polygons=polygons.length;
      }
    }catch(error){for(const mesh of next)mesh.geometry.dispose();throw error;}
    this.clear();this.meshes=next;
    // Outside water is drawn in the normal world and area 5 (0x10023f16c).
    this.surfaces=[[...surfaces[0],...OPEN_OCEAN],surfaces[1],[...surfaces[1],...OPEN_OCEAN]];
    this.name=name;this.counts=next.map(m=>m.userData.polygons);this.levels=new WaterLevelIndex(water.polygons);this.nearest=new NearestWater(water.polygons);this.scene.add(...next);
  }
  /** `timeMs` is CTimer::GetTimeInMS. `viewReach` encloses the camera's far-plane corners. */
  update(area:number,source:ImportedLighting['water'],texture?:THREE.Texture,timeMs=0,camera?:{x:number;z:number},viewReach?:number,seabedTexture?:THREE.Texture){
    this.setFrameTime(timeMs);
    this.updateVisuals(area,source,texture,camera,viewReach,seabedTexture);
  }
  /** Use the same wave phase for frame queries and the water mesh. */
  setFrameTime(timeMs:number){
    this.timeMs=timeMs;
    if(this.levels){const waves=this.levels.waves;waves.timeMs=timeMs;waves.waterTimeOffset=this.waterTimeOffset;waves.wavyness=this.wavyness;}
  }
  updateVisuals(area:number,source:ImportedLighting['water'],texture?:THREE.Texture,camera?:{x:number;z:number},viewReach=DETAILED_WATER_DIST,seabedTexture?:THREE.Texture){
    if(this.material.map!==(texture??null)){for(const material of [this.material,this.detailMaterial]){material.map=texture??null;material.needsUpdate=true;}}
    if(texture&&source&&source.opacity>0){
      const [u,v,U,V]=this.textureMotion.sample(this.textureTimeMs??this.timeMs,this.wavyness);
      this.uniforms.uTextureOffsets.value.set(u%1,v%1,U%1,V%1);
      const [r,g,b]=source.color;
      this.uniforms.uWaterBytes.value.set(linearColourByte(r),linearColourByte(g),linearColourByte(b));
    }
    const phases=waterRenderWavePhases(this.timeMs,this.waterTimeOffset,this.phases);this.uniforms.uWavePhase.value.set(phases[0],phases[1],phases[2]);this.uniforms.uWavyness.value=this.wavyness;
    const active=area===0?0:1,visible=!!source&&source.opacity>0,parent=this.meshes[active];
    const outside=area===0||area===5,reach=Math.max(viewReach,DETAILED_WATER_DIST);
    const seabedMaterial=this.seabed.material;
    if(seabedMaterial.map!==(seabedTexture??null)){seabedMaterial.map=seabedTexture??null;seabedMaterial.needsUpdate=true;}
    if(camera&&source&&parent&&outside&&seabedTexture){
      this.seabed.update(camera.x,-camera.z,reach);
      if(this.seabed.visible&&!this.seabed.parent)this.scene.add(this.seabed);
    }else this.seabed.visible=false;
    if(source)for(const material of [this.material,this.detailMaterial]){material.color.setRGB(...source.color);material.opacity=texture?channelByte(source.opacity)/255:source.opacity;}
    // Rebuilt only when SetCameraRange's even-rounded box moves (every 2 units of camera travel) or the area changes.
    const surfaceSet=area===5?2:active,surfaces=this.surfaces[surfaceSet],r=this.range,b=this.built;
    const on=!!camera&&visible&&!!surfaces?.length;
    if(on&&outside){
      this.ocean.update(camera.x,-camera.z,reach);
      if(this.ocean.visible&&this.ocean.parent!==parent)parent.add(this.ocean);
    }
    else this.ocean.visible=false;
    if(on)waterCameraRange(camera.x,-camera.z,DETAILED_WATER_DIST,r);
    if(on?!b||b.area!==surfaceSet||b.minX!==r.minX||b.maxX!==r.maxX||b.minY!==r.minY||b.maxY!==r.maxY:!!b){
      if(on){this.built={area:surfaceSet,...r};this.builder.build(surfaces,r);this.uploadDetail();if(this.detail.parent!==parent)parent.add(this.detail);this.uniforms.uDetailRange.value.set(r.minX,r.minY,r.maxX,r.maxY);}
      else{this.built=undefined;this.uniforms.uDetailRange.value.set(1,1,0,0);}
    }
    this.detail.visible=on&&this.builder.indexCount>0;
    for(const [i,mesh]of this.meshes.entries())mesh.visible=visible&&i===active&&(mesh.userData.polygons>0||this.ocean.visible||this.detail.visible);
  }
  /** CWaterLevel::SyncWater (SYNC_WATER): restart the wave cycle at the current time. */
  syncWater(){this.waterTimeOffset=this.timeMs;}
  private uploadDetail(){
    const b=this.builder;let geometry=this.detail.geometry;
    if(b.grown||!geometry.index){
      geometry.dispose();geometry=this.detail.geometry=new THREE.BufferGeometry();
      geometry.setAttribute('position',new THREE.BufferAttribute(b.positions,3));geometry.setAttribute('aWaves',new THREE.BufferAttribute(b.waves,2));geometry.setAttribute('aWaterRectangle',new THREE.BufferAttribute(b.rectangles,1));geometry.setAttribute('uv',new THREE.BufferAttribute(b.uvs,2));geometry.setIndex(new THREE.BufferAttribute(b.indices,1));
    }else{
      for(const name of ['position','aWaves','aWaterRectangle','uv']){const attribute=geometry.getAttribute(name) as THREE.BufferAttribute;attribute.clearUpdateRanges();attribute.addUpdateRange(0,b.vertexCount*attribute.itemSize);attribute.needsUpdate=true;}
      const index=geometry.index;index.clearUpdateRanges();index.addUpdateRange(0,b.indexCount);index.needsUpdate=true;
    }
    geometry.setDrawRange(0,b.indexCount);
  }
  clear(){
    for(const plane of [this.detail,this.ocean,this.seabed]){plane.removeFromParent();plane.visible=false;}
    this.seabed.material.map=null;
    this.built=undefined;this.uniforms.uDetailRange.value.set(1,1,0,0);
    this.textureMotion.reset();this.surfaces=[];
    for(const mesh of this.meshes){mesh.removeFromParent();mesh.geometry.dispose();}
    this.meshes=[];this.name='';this.counts=[0,0];this.levels=undefined;this.nearest=undefined;
  }
  dispose(){
    if(this.disposed)return;
    this.disposed=true;this.clear();
    this.material.dispose();this.detailMaterial.dispose();this.seabed.material.dispose();
    this.ocean.geometry.dispose();this.detail.geometry.dispose();this.seabed.geometry.dispose();
    this.waveLookup.dispose();
  }
}

class MapEdgePlane extends THREE.Mesh<THREE.BufferGeometry,THREE.MeshBasicMaterial> {
  private positionBuffer=new THREE.BufferAttribute(new Float32Array(4*4*3),3).setUsage(THREE.DynamicDrawUsage);
  private uvBuffer=new THREE.BufferAttribute(new Float32Array(4*4*2),2).setUsage(THREE.DynamicDrawUsage);
  private bounds:WaterCameraRange={minX:0,maxX:0,minY:0,maxY:0};
  private strips:WaterCameraRange[];

  constructor(name:string,material:THREE.MeshBasicMaterial,private edge:number,private height:number,private tileSize:number){
    super(new THREE.BufferGeometry(),material);
    this.name=name;this.visible=false;
    this.strips=mapEdgeStrips(edge);
    this.geometry.boundingSphere=new THREE.Sphere();
    this.geometry.setAttribute('position',this.positionBuffer);this.geometry.setAttribute('uv',this.uvBuffer);
    this.geometry.setIndex(this.strips.flatMap((_,i)=>[0,1,2,2,1,3].map(j=>i*4+j)));
  }

  update(x:number,y:number,reach:number){
    const edge=this.edge;
    this.visible=x-reach<-edge||x+reach>edge||y-reach<-edge||y+reach>edge;
    if(!this.visible)return;
    const block=WATER_BLOCK_SIZE;
    // Frustum clipping trims the block-aligned patch to the actual view.
    const minX=Math.floor((x-reach)/block)*block,maxX=Math.ceil((x+reach)/block)*block;
    const minY=Math.floor((y-reach)/block)*block,maxY=Math.ceil((y+reach)/block)*block;
    const b=this.bounds;
    if(minX===b.minX&&maxX===b.maxX&&minY===b.minY&&maxY===b.maxY)return;
    this.bounds={minX,maxX,minY,maxY};
    let count=0;
    let drawMinX=Infinity,drawMaxX=-Infinity,drawMinY=Infinity,drawMaxY=-Infinity;
    for(const surface of this.strips){
      const x0=Math.max(minX,surface.minX),x1=Math.min(maxX,surface.maxX);
      const y0=Math.max(minY,surface.minY),y1=Math.min(maxY,surface.maxY);
      if(x0>=x1||y0>=y1)continue;
      drawMinX=Math.min(drawMinX,x0);drawMaxX=Math.max(drawMaxX,x1);
      drawMinY=Math.min(drawMinY,y0);drawMaxY=Math.max(drawMaxY,y1);
      for(const [cx,cy] of [[x0,y0],[x1,y0],[x0,y1],[x1,y1]]){
        this.positionBuffer.setXYZ(count,cx,this.height,-cy);this.uvBuffer.setXY(count,cx/this.tileSize,cy/this.tileSize);count++;
      }
    }
    const sphere=this.geometry.boundingSphere!;
    sphere.center.set((drawMinX+drawMaxX)/2,this.height,-(drawMinY+drawMaxY)/2);
    sphere.radius=Math.hypot(drawMaxX-drawMinX,drawMaxY-drawMinY)/2;
    this.geometry.setDrawRange(0,count/4*6);
    this.positionBuffer.needsUpdate=true;this.uvBuffer.needsUpdate=true;
  }
}
