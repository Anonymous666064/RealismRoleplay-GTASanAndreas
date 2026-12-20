import * as THREE from 'three';
import {GrainRaster} from './GrainRaster';
import {postFxPasses,type PostFxColour,NIGHT_VISION_TINT,NIGHT_VISION_FLASH_STEP,NIGHT_VISION_GRAIN,INFRARED_COLOUR,INFRARED_TINT,INFRARED_MAIN_COLOUR,INFRARED_GRAIN,infraredExpansions,nightVisionFlash,NIGHT_VISION_SWITCH_ON_FX_TIME,waterGreen,underWaterColour,underWaterWave,underWaterXOffset,WATER_Y_OFFSET,WATER_FX_START_UNDERWATERNESS} from '../world/nativePostEffects';
export type VisionMode='nightvision'|'infrared'|null;
type Quad=THREE.Mesh<THREE.PlaneGeometry,THREE.ShaderMaterial>;
const VERTEX='void main(){gl_Position=vec4(position.xy,0.,1.);}';
/** CPostEffects::Render over the drawn frame. The capture object copies the drawing buffer into a texture first
 * (RwRasterRenderFast into pRasterFrontBuffer), then the quads draw in the native order with the native blends:
 * ColourFilter's two passes (front buffer x pass colour, source alpha added to the frame), NightVision's one-frame
 * switch-on flash (the front buffer added int(count) times at 8/255, folded into one draw), its ZERO / SRCCOLOR
 * tint of (32, 255, 32) and Grain(48), InfraredVision's four additive draws of the front buffer in (255, 60, 40)
 * grown by 0.3 px steps, its (255, 64, 255) tint and Grain(64); the rain grain follows at order 1000. No depth,
 * no fog, nearest sampling, clamped addressing. The vision light setups (SetLightsForNightVision and the infrared
 * object lights) are not in the reference. */
export class NativePostEffects {
 readonly group=new THREE.Group();
 private readonly front:THREE.IUniform<THREE.FramebufferTexture>;
 private size={width:0,height:0};
 private resolution=new THREE.Vector2(1,1);
 private capture:THREE.Mesh;
 private filterPasses:Quad[];private scalePasses:Quad[];
 /** The colour filter as a scale of the frame in place (no copy of it) whenever nothing else reads the captured frame:
  * a full-screen copy and a full-screen draw a frame less, which a phone's GPU, bound by its memory's bandwidth, feels.
  * Off, the native passes over the copy (kept for a probe comparing the two). */
 scaleInPlace=true;
 private flash:Quad;private nightTint:Quad;private nightGrain:Quad;
 /** Reduces the base colour before the additive passes when scaling over the copied frame. */
 private darkness:Quad;
 private darknessTransmission=1;
 private infraredPasses:Quad[];private infraredTint:Quad;private infraredMain:Quad;private infraredGrain:Quad;
 private readonly grainRaster=new GrainRaster();
 private ripple:THREE.Mesh<THREE.BufferGeometry,THREE.ShaderMaterial>;private rippleRows=0;
 private rippleGeometryState={width:0,height:0,green:0,timeMs:0};
 /** s_WaterGreen and the last underwater state. */
 private waterGreenValue=0;private waterTintGreen=0;private underWaterState={active:false,depth:0};
 /** CPostEffects::m_bColorEnable. */
 colourFilterEnabled=true;
 /** m_bDarknessFilter and m_DarknessFilterAlpha (SET_DARKNESS_EFFECT; 170 by default). */
 darknessFilter=false;darknessAlpha=170;
 /** m_bHeatHazeFX (SET_HEATHAZE_EFFECT), retained as script state by the iOS ARM64 renderer. */
 heatHazeFX=false;
 /** ScriptDarknessFilterSwitch: -1 is the default alpha, anything else clamped to a byte. */
 scriptDarknessFilterSwitch(enable:boolean,alpha:number){this.darknessFilter=enable;this.darknessAlpha=alpha===-1?170:Math.max(0,Math.min(255,alpha));}
 /** ScriptResetForEffects, from RestorePlayerStuffDuringResurrection: the script's heat haze and darkness go. */
 scriptResetForEffects(){this.heatHazeFX=false;this.darknessFilter=false;}
 /** The pass colours last handed to ColourFilter (bytes). */
 private passes:[PostFxColour,PostFxColour]|undefined;
 private factor:[number,number,number]=[0,0,0];
 vision:VisionMode=null;
 /** m_fNightVisionSwitchOnFXCount: reset to 50 while night vision is off, spent by the flash. */
 private flashCount=NIGHT_VISION_SWITCH_ON_FX_TIME;
 private flashDraws=0;
 constructor(scene?:THREE.Scene,private random:()=>number=Math.random){
  this.group.name='Native post effects';this.group.matrixAutoUpdate=false;
  this.front={value:new THREE.FramebufferTexture(1,1)};
  const invisible=new THREE.MeshBasicMaterial({colorWrite:false,depthWrite:false,depthTest:false,transparent:true});
  this.capture=new THREE.Mesh(new THREE.PlaneGeometry(2,2),invisible);this.capture.name='Native front buffer capture';this.capture.frustumCulled=false;this.capture.renderOrder=998;this.capture.matrixAutoUpdate=false;
  this.capture.onBeforeRender=renderer=>{this.ensureSize(renderer);renderer.copyFramebufferToTexture(this.front.value);};
  const frontQuad=(name:string,order:number,blendSrc:THREE.BlendingSrcFactor,blendDst:THREE.BlendingDstFactor,fragment:string,uniforms:Record<string,THREE.IUniform>)=>{
   const mesh=new THREE.Mesh(new THREE.PlaneGeometry(2,2),new THREE.ShaderMaterial({uniforms:{front:this.front,resolution:{value:this.resolution},...uniforms},transparent:true,depthTest:false,depthWrite:false,fog:false,
    blending:THREE.CustomBlending,blendSrc,blendDst,blendEquation:THREE.AddEquation,blendSrcAlpha:THREE.ZeroFactor,blendDstAlpha:THREE.OneFactor,vertexShader:VERTEX,fragmentShader:fragment}));
   mesh.name=name;mesh.frustumCulled=false;mesh.visible=false;mesh.renderOrder=order;mesh.matrixAutoUpdate=false;this.group.add(mesh);return mesh as Quad;
  };
  // RwIm2D with the front buffer raster: texel x vertex colour, vertex alpha.
  const modulated='uniform sampler2D front;uniform vec2 resolution;uniform vec3 colour;uniform float alpha;uniform float expand;void main(){vec2 uv=(gl_FragCoord.xy+expand)/(resolution+2.*expand);gl_FragColor=vec4(texture2D(front,uv).rgb*colour,alpha);}';
  const flat='uniform vec3 colour;uniform float alpha;void main(){gl_FragColor=vec4(colour,alpha);}';
  const grain='uniform sampler2D grain;uniform vec2 uvScale;uniform float alpha;varying vec2 vUv;void main(){float noise=texture2D(grain,vUv*uvScale).r;gl_FragColor=vec4(vec3(noise),noise*alpha);}';
  const colourUniforms=()=>({colour:{value:new THREE.Vector3(1,1,1)},alpha:{value:1},expand:{value:0}});
  this.filterPasses=[frontQuad('Native colour filter pass 1',999.1,THREE.SrcAlphaFactor,THREE.OneFactor,modulated,colourUniforms()),frontQuad('Native colour filter pass 2',999.2,THREE.SrcAlphaFactor,THREE.OneFactor,modulated,colourUniforms())];
  // DST_COLOR + SRC_ALPHA scales the current frame by source RGB + source alpha without sampling a copy.
  const scale='uniform vec3 colour;uniform float alpha;void main(){gl_FragColor=vec4(colour,alpha);}';
  this.scalePasses=[frontQuad('Native colour filter scale 1',999.1,THREE.DstColorFactor,THREE.SrcAlphaFactor,scale,colourUniforms()),frontQuad('Native colour filter scale 2',999.2,THREE.DstColorFactor,THREE.OneFactor,scale,colourUniforms())];
  this.darkness=frontQuad('Native darkness filter',999.05,THREE.SrcAlphaFactor,THREE.OneMinusSrcAlphaFactor,flat,colourUniforms());
  this.flash=frontQuad('Native night vision flash',999.3,THREE.OneFactor,THREE.OneFactor,modulated,colourUniforms());
  this.nightTint=frontQuad('Native night vision tint',999.4,THREE.ZeroFactor,THREE.SrcColorFactor,flat,colourUniforms());
  this.infraredPasses=infraredExpansions().map((_,i)=>frontQuad(`Native infrared pass ${i+1}`,999.3+i*.01,THREE.OneFactor,THREE.OneFactor,modulated,colourUniforms()));
  this.infraredTint=frontQuad('Native infrared tint',999.4,THREE.ZeroFactor,THREE.SrcColorFactor,flat,colourUniforms());
  // InfraredVision's last step, SetFilterMainColour: the frame copy in m_InfraredVisionMainCol, added.
  this.infraredMain=frontQuad('Native infrared main colour',999.45,THREE.OneFactor,THREE.OneFactor,modulated,colourUniforms());
  const grainQuad=(name:string)=>{
   const mesh=new THREE.Mesh(new THREE.PlaneGeometry(2,2),new THREE.ShaderMaterial({uniforms:{grain:{value:this.grainRaster.texture},uvScale:{value:new THREE.Vector2(1,1)},alpha:{value:0}},transparent:true,depthTest:false,depthWrite:false,fog:false,blending:THREE.NormalBlending,
    vertexShader:'varying vec2 vUv;void main(){vUv=uv;gl_Position=vec4(position.xy,0.,1.);}',fragmentShader:grain}));
   mesh.name=name;mesh.frustumCulled=false;mesh.visible=false;mesh.renderOrder=999.5;mesh.matrixAutoUpdate=false;this.group.add(mesh);return mesh as Quad;
  };
  this.nightGrain=grainQuad('Native night vision grain');this.infraredGrain=grainQuad('Native infrared grain');
  // UnderWaterRipple: a strip of rows over the screen sampling the captured front buffer with swaying u.
  // ImmediateModeRenderStatesSet draws with rwCULLMODECULLNONE.
  this.ripple=new THREE.Mesh(new THREE.BufferGeometry(),new THREE.ShaderMaterial({uniforms:{front:this.front,colour:{value:new THREE.Vector3(1,1,1)}},transparent:true,depthTest:false,depthWrite:false,fog:false,blending:THREE.NormalBlending,side:THREE.DoubleSide,
   vertexShader:'varying vec2 vUv;void main(){vUv=uv;gl_Position=vec4(position.xy,0.,1.);}',fragmentShader:'uniform sampler2D front;uniform vec3 colour;varying vec2 vUv;void main(){gl_FragColor=vec4(texture2D(front,vUv).rgb*colour,1.);}'}));
  this.ripple.name='Native underwater ripple';this.ripple.frustumCulled=false;this.ripple.visible=false;this.ripple.renderOrder=1000.5;this.ripple.matrixAutoUpdate=false;this.group.add(this.ripple);
  this.group.add(this.capture);
  scene?.add(this.group);
 }
 private ensureSize(renderer:THREE.WebGLRenderer){
  const gl=renderer.getContext(),width=Math.max(1,gl.drawingBufferWidth),height=Math.max(1,gl.drawingBufferHeight);
  if(width===this.size.width&&height===this.size.height)return;
  this.size={width,height};this.resolution.set(width,height);
  this.front.value.dispose();this.front.value=new THREE.FramebufferTexture(width,height);
 }
 private setQuad(quad:Quad,visible:boolean,colour?:readonly [number,number,number],alpha=1,expand=0){
  quad.visible=visible;if(!visible)return;
  const u=quad.material.uniforms;(u.colour.value as THREE.Vector3).set(colour![0]/255,colour![1]/255,colour![2]/255);u.alpha.value=alpha;if(u.expand)u.expand.value=expand;
 }
 private setGrain(quad:Quad,strength:number,width:number,height:number){
  quad.visible=strength>0;if(!quad.visible)return;
  this.grainRaster.refresh(this.random);
  // SCREEN_STRETCH_X(1.5) repeats across the width, scaled by height over width vertically.
  const ux=1.5*width/640;(quad.material.uniforms.uvScale.value as THREE.Vector2).set(ux,height/width*ux);quad.material.uniforms.alpha.value=strength/255;
 }
 /** UnderWaterRipple over the captured frame: the rows' texture coordinates sway with time, the colour darkens with depth. */
 private updateUnderWater(underwaterness:number,waterDepth:number,timeMs:number,timeStep:number,width:number,height:number){
  const active=underwaterness>=WATER_FX_START_UNDERWATERNESS;
  // The tint samples green before the gameplay step and the sway uses the updated value.
  if(active&&(timeStep>0||!this.underWaterState.active))this.waterTintGreen=this.waterGreenValue;
  this.waterGreenValue=waterGreen(this.waterGreenValue,active,timeStep);
  this.underWaterState.active=active;this.underWaterState.depth=active?waterDepth:0;
  this.ripple.visible=active;if(!active)return;
  const c=underWaterColour(this.waterTintGreen,waterDepth),scale=this.darknessTransmission/255;
  (this.ripple.material.uniforms.colour.value as THREE.Vector3).set(c[0]*scale,c[1]*scale,c[2]*scale);
  const state=this.rippleGeometryState,green=this.waterGreenValue;
  if(state.width===width&&state.height===height&&state.green===green&&state.timeMs===timeMs)return;
  state.width=width;state.height=height;state.green=green;state.timeMs=timeMs;
  // Each strip row advances by the truncated SCREEN_STRETCH_Y offset, including one row outside the viewport.
  const rowHeight=Math.max(1,Math.trunc(WATER_Y_OFFSET*height/448)),xoffset=underWaterXOffset(green,width);
  const rows=Math.ceil(height/rowHeight)+1,geometry=this.ripple.geometry;
  if(rows!==this.rippleRows){
   this.rippleRows=rows;const positions=new Float32Array(rows*2*3),uvs=new Float32Array(rows*2*2),indices:number[]=[];
   for(let r=0;r+1<rows;r++){const a=r*2;indices.push(a,a+2,a+1,a+1,a+2,a+3);}
   geometry.setAttribute('position',new THREE.BufferAttribute(positions,3).setUsage(THREE.DynamicDrawUsage));geometry.setAttribute('uv',new THREE.BufferAttribute(uvs,2).setUsage(THREE.DynamicDrawUsage));geometry.setIndex(indices);
  }
  const positions=geometry.getAttribute('position') as THREE.BufferAttribute,uvs=geometry.getAttribute('uv') as THREE.BufferAttribute;
  const right=Math.trunc(2*xoffset)+width;
  for(let r=0;r<rows;r++){
   const y=r*rowHeight,wave=underWaterWave(y,timeMs,xoffset),ndcY=1-2*y/height;
   // Screen y grows downward and the captured texture's v grows upward.
   positions.setXYZ(r*2,-1,ndcY,0);positions.setXYZ(r*2+1,right/width*2-1,ndcY,0);
   uvs.setXY(r*2,(wave+xoffset)/width,1-y/height);uvs.setXY(r*2+1,(width+wave-xoffset)/width,1-y/height);
  }
  positions.needsUpdate=true;uvs.needsUpdate=true;
 }
 /** One frame: the timecycle post-effect colours (bytes), the goggles, the extra multiplier, the frame's native steps,
  * the game time and the camera's water state. */
 update(pass1:PostFxColour|undefined,pass2:PostFxColour|undefined,options:{vision?:VisionMode;laRiotsLightMult?:number;extraMult?:number;timeStep?:number;timeMs?:number;underwaterness?:number;waterDepth?:number;drawingBufferWidth?:number;drawingBufferHeight?:number}={}){
  const vision=options.vision??null;this.vision=vision;
  // iOS multiplies the grade coefficients by the darkness transmission before the framebuffer clamps them.
  const transmission=this.darknessFilter&&!vision?(255-this.darknessAlpha)/255:1;
  this.darknessTransmission=transmission;
  const width=Math.max(1,options.drawingBufferWidth??this.size.width),height=Math.max(1,options.drawingBufferHeight??this.size.height);
  this.updateUnderWater(options.underwaterness??0,options.waterDepth??0,options.timeMs??0,options.timeStep??1,width,height);
  let inPlace=false;
  if(this.colourFilterEnabled&&pass1&&pass2){
   const passes=postFxPasses(pass1,pass2,{vision:!!vision,laRiotsLightMult:options.laRiotsLightMult,extraMult:options.extraMult});
   const finite=passes.every(p=>[p.r,p.g,p.b,p.a].every(Number.isFinite));
   this.passes=finite?passes:undefined;
   const [a,b]=passes;
   const k=(['r','g','b'] as const).map(c=>(a[c]*a.a+b[c]*b.a)/(255*255));
   this.factor=finite?k.map(v=>Math.min(1,v)) as [number,number,number]:[0,0,0];
   inPlace=finite&&this.scaleInPlace&&!vision&&!this.ripple.visible;
   for(const [i,quad] of this.filterPasses.entries()){
    const p=passes[i],alpha=transmission*p.a/255;
    this.setQuad(quad,!inPlace&&finite&&alpha>0,[p.r,p.g,p.b],alpha);
   }
   if(inPlace){
    // The first pass scales by D + min(D*K, 1). A second pass handles gains past one without an early clamp.
    const gain=k.map(v=>transmission*v),first=gain.map(v=>Math.min(1,v));
    const rest=gain.map((v,i)=>v>first[i]?(v-first[i])/(transmission+first[i]):0);
    this.setQuad(this.scalePasses[0],transmission<1||first.some(v=>v>0),first.map(v=>v*255) as [number,number,number],transmission);
    this.setQuad(this.scalePasses[1],rest.some(v=>v>0),rest.map(v=>v*255) as [number,number,number]);
   }else for(const quad of this.scalePasses)quad.visible=false;
  }else{this.passes=undefined;this.factor=[0,0,0];for(const quad of [...this.filterPasses,...this.scalePasses])quad.visible=false;}
  this.setQuad(this.darkness,transmission<1&&!inPlace&&!this.ripple.visible,[0,0,0],1-transmission);
  // NightVision: the switch-on count sits at 50 while the goggles are off and is spent on the first lit frame.
  if(vision==='nightvision'){
   const flash=nightVisionFlash(this.flashCount,options.timeStep??1);this.flashCount=flash.next;this.flashDraws=flash.draws;
   this.setQuad(this.flash,flash.draws>0,[Math.min(255,flash.draws*NIGHT_VISION_FLASH_STEP),Math.min(255,flash.draws*NIGHT_VISION_FLASH_STEP),Math.min(255,flash.draws*NIGHT_VISION_FLASH_STEP)]);
   this.setQuad(this.nightTint,true,NIGHT_VISION_TINT);this.setGrain(this.nightGrain,NIGHT_VISION_GRAIN,width,height);
  }else{this.flashCount=NIGHT_VISION_SWITCH_ON_FX_TIME;this.flashDraws=0;this.flash.visible=false;this.nightTint.visible=false;this.nightGrain.visible=false;}
  if(vision==='infrared'){
   for(const [i,quad] of this.infraredPasses.entries())this.setQuad(quad,true,INFRARED_COLOUR,1,infraredExpansions()[i]);
   this.setQuad(this.infraredTint,true,INFRARED_TINT);this.setQuad(this.infraredMain,true,INFRARED_MAIN_COLOUR,100/255);
   this.setGrain(this.infraredGrain,INFRARED_GRAIN,width,height);
  }else{for(const quad of this.infraredPasses)quad.visible=false;this.infraredTint.visible=false;this.infraredMain.visible=false;this.infraredGrain.visible=false;}
  this.capture.visible=this.filterPasses.some(q=>q.visible)||this.flash.visible||this.infraredPasses.some(q=>q.visible)||this.ripple.visible;
 }
 /** For a probe: `draw` with the filter as it is now, and again through the native passes over the copied frame. */
 drawBothColourFilterPaths<T>(draw:()=>T):{current:T;native:T}|undefined{
  if(!this.passes||!this.scalePasses.some(q=>q.visible))return undefined;
  const scale=this.scalePasses.map(q=>q.visible),capture=this.capture.visible,darkness=this.darkness.visible;
  const transmission=this.darknessTransmission;
  const current=draw();
  try{
   for(const q of this.scalePasses)q.visible=false;
   for(const [i,quad] of this.filterPasses.entries()){const p=this.passes[i],alpha=transmission*p.a/255;this.setQuad(quad,alpha>0,[p.r,p.g,p.b],alpha);}
   this.setQuad(this.darkness,transmission<1,[0,0,0],1-transmission);
   this.capture.visible=this.filterPasses.some(q=>q.visible);
   return {current,native:draw()};
  }finally{this.scalePasses.forEach((q,i)=>{q.visible=scale[i];});for(const q of this.filterPasses)q.visible=false;this.capture.visible=capture;this.darkness.visible=darkness;}
 }
 /** Keep script darkness in the comparison frame when a probe temporarily suppresses the colour filter. */
 drawWithoutColourFilter<T>(draw:()=>T):T{
  const quads=this.colourFilterQuads,visible=quads.map(q=>q.visible),darkness=this.darkness.visible;
  try{
   for(const q of quads)q.visible=false;
   this.setQuad(this.darkness,this.darknessTransmission<1&&!this.ripple.visible,[0,0,0],1-this.darknessTransmission);
   return draw();
  }finally{quads.forEach((q,i)=>{q.visible=visible[i];});this.darkness.visible=darkness;}
 }
 /** The colour filter's quads, for a probe that draws the frame with and without them. */
 get colourFilterQuads(){return [...this.filterPasses,...this.scalePasses];}
 snapshot(){return {colourFilter:{enabled:this.colourFilterEnabled,visible:this.colourFilterQuads.some(q=>q.visible),factor:this.factor.map(v=>+v.toFixed(4)),passes:this.passes},vision:this.vision,darkness:{enabled:this.darknessFilter,alpha:this.darknessAlpha,visible:this.darknessTransmission<1},heatHazeFX:this.heatHazeFX,flashDraws:this.flashDraws,captureSize:{...this.size},underwater:{...this.underWaterState,green:+this.waterGreenValue.toFixed(2),rows:this.rippleRows,visible:this.ripple.visible}};}
 dispose(){this.group.removeFromParent();this.front.value.dispose();this.grainRaster.texture.dispose();this.group.traverse(o=>{const m=o as THREE.Mesh;if(m.isMesh){m.geometry.dispose();(m.material as THREE.Material).dispose();}});}
}
