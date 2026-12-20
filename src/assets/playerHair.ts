import {nativeUppercaseKey} from '../engine/nativeKeyGen';
import {PLAYER_BODY_PARTS} from './assemblePlayerBody';
import type {DffModel,ModelGeometry} from './dff';
import type {ModelTexture} from './modelTextures';

// The distributed player set has a single head and face. These original
// procedural styles use its mirrored UV layout and keep the same skinning.
// Only apply them to the supplied gameplay and cutscene bodies.
type Color=readonly [number,number,number];
const dark:Color=[23,16,13],blond:Color=[209,162,85],pink:Color=[206,55,121];
type Shape='round'|'high'|'flat'|'wedge'|'slope'|'crest'|'quiff'|'curl'|'rows';
interface Style {
 shape?:Shape;
 dye?:Color;
 shaved?:boolean;
 fade?:boolean;
 lines?:number;
 facial?:'tash'|'goatee'|'beard';
}
const styles=new Map<number,Style>();
function offer(name:string,style:Style){styles.set(nativeUppercaseKey(name),style);}
for(const facial of ['tash','goatee','beard'] as const){
 offer(facial,{facial});
 offer('bald'+facial,{shaved:true,facial});
 offer('afro'+facial,{shape:'round',facial});
}
offer('bald',{shaved:true});
offer('hairblond',{dye:blond});
offer('hairred',{dye:[172,46,26]});
offer('hairgreen',{dye:[37,124,61]});
offer('hairblue',{dye:[41,74,173]});
offer('hairpink',{dye:pink});
offer('highfade',{fade:true});
offer('tramline',{lines:1});
offer('groovecut',{lines:3});
offer('highafro',{shape:'high'});
offer('wedge',{shape:'wedge'});
offer('slope',{shape:'slope'});
offer('jhericurl',{shape:'curl'});
offer('cornrows',{shape:'rows'});
offer('cornrowsb',{shape:'rows',dye:blond});
offer('mohawk',{shape:'crest'});
offer('mohawkblond',{shape:'crest',dye:blond});
offer('mohawkpink',{shape:'crest',dye:pink});
offer('mohawkbeard',{shape:'crest',facial:'beard'});
offer('afro',{shape:'round'});
offer('afroblond',{shape:'round',dye:blond});
offer('flattop',{shape:'flat'});
offer('elvishair',{shape:'quiff'});

const clamp=(a:number)=>Math.max(0,Math.min(1,a));
const smooth=(a:number)=>clamp(a)**2*(3-2*clamp(a));
// Coordinates on one half of the 128-square face atlas. The crown runs
// along the top, the nose down the right edge. Ears and teeth are separate.
function hairline(u:number){
 if(u<34)return 79;
 if(u<46)return 79-(u-34)*2.3;
 if(u<66)return 52-10*Math.sin((u-46)*Math.PI/20);
 if(u<76)return 54;
 if(u<80)return 54-(u-76)*3;
 if(u<89)return 42-(u-80)*.9;
 if(u<94)return 34-(u-89)*3;
 return 19;
}
function beardMask(kind:Style['facial'],u:number,v:number){
 if(!kind||v<48||v>116)return 0;
 const d=128-u;
 // Leave the mouth open and taper each end of the moustache.
 const lip=(v-80.7-.019*d*d)/3.6;
 const tash=clamp((1-lip*lip-(d/17)**4)*3);
 if(kind==='tash')return tash;
 const chin=clamp((1-((v-105)/11)**2-(d/14)**2)*3);
 const edge=clamp(1.8-Math.abs(d-13+.01*(v-90)**2)/3)*clamp((v-82)/4)*clamp((107-v)/4);
 if(kind==='goatee')return Math.max(tash,chin,edge);
 const jaw=clamp((v-76-.68*(u-87))/3)*clamp((u-70)/6)*clamp((v-65)/8)*clamp((112-v)/6);
 const side=clamp((v-46)/5)*clamp((85-v)/6)*clamp(6-Math.abs(u-72-.25*(v-55)));
 return Math.max(tash,chin,edge,jaw,side);
}

function faceLayer(base:ModelTexture,style:Style):ModelTexture{
 const {width,height,data:original}=base.mips[0],data=original.slice();
 const {shape,dye,lines}=style;
 const temple=(Math.floor(height*.24)*width+Math.floor(width*.84))*4;
 const scalp=shape||style.fade||lines||style.shaved||dye;
 for(let y=0;y<height;y++)for(let x=0;x<width;x++){
  const i=(y*width+x)*4,u=(x+.5)*128/width,v=(y+.5)*128/height;
  const depth=hairline(u)-v;
  const facial=beardMask(style.facial,u,v);
  if(!facial&&(!scalp||depth< -3))continue;
  // Stable grain across previews, reloads and body changes.
  const grain=((Math.imul((x+313*y)^0x259b,0x6c8e9cf5)>>>23)/512-.5);
  let alpha=facial,light=1+grain*.66;
  if(!facial){
   alpha=clamp((depth+2+grain*2)/3);
   let bare=style.shaved?1:0;
   if(style.fade)bare=1-smooth((depth-4)/21);
   if(shape==='crest')bare=smooth((v-6)/4);
   if(shape==='rows')bare=.65*smooth((Math.cos(v*.65)-.25)*2);
   if(lines){
    if(u>=82||u<=12)continue;
    for(let k=0;k<lines;k++)bare=Math.max(bare,clamp(2.1-Math.abs(v-19-(77-u)*.29-k*6)));
    alpha*=bare;
   }
   if(shape==='curl')light+=.42*Math.sin(u*1.3+Math.sin(v*.87));
   if(dye)light=1+grain*.36;
   // Blend shaved areas into the temple colour. Keep the face's alpha.
   const hair=dye??dark;
   const shade=(.84+.18*u/128+.09*Math.cos(v*.05)+grain*.08);
   for(let c=0;c<3;c++){
    const skin=original[temple+c];
    const tone=hair[c]*light*(1-bare)+skin*shade*bare;
    data[i+c]+=(tone-original[i+c])*alpha;
   }
   continue;
  }
  for(let c=0;c<3;c++)data[i+c]+=(dark[c]*light-original[i+c])*alpha;
 }
 return {...base,mips:[{width,height,data}],filter:2};
}

// Build a separate layer above the scalp. Stretching the original forehead
// up to form a taller haircut also stretches the hairline and eyebrows.
// Keep the original head vertices and material spans in their original order.
function crown(head:ModelGeometry,shape:Shape){
 const skin=head.skin,spans=head.meshes;
 if(!skin||!spans?.length||!head.normals||head.uvs.length!==1||head.colors||head.nightColors)return head;
 const slices=32,rings=13,count=1+rings*slices,offset=head.positions.length/3;
 const positions=new Float32Array((offset+count)*3),normals=new Float32Array(positions.length);
 const uv=new Float32Array((offset+count)*2);
 const bones=new Uint8Array((offset+count)*4),weights=new Float32Array(bones.length);
 positions.set(head.positions);normals.set(head.normals);uv.set(head.uvs[0]);
 bones.set(skin.indices);weights.set(skin.weights);
 // Inherit the highest vertex's influences on both the gameplay and
 // cutscene skeletons. The bone indices can differ between them.
 let top=0;
 for(let i=1;i<offset;i++)if(positions[i*3+2]>positions[top*3+2])top=i;
 for(let i=offset;i<offset+count;i++){
  bones.copyWithin(i*4,top*4,top*4+4);
  weights.copyWithin(i*4,top*4,top*4+4);
 }
 const indices=new Uint32Array(head.indices.length+3*slices*(2*rings-1));
 indices.set(head.indices);
 let at=head.indices.length;
 const triangle=(a:number,b:number,c:number)=>{
  indices[at++]=a;indices[at++]=b;indices[at++]=c;
 };
 // Bind-space X points forwards, Z up. Tuck the lower edge inside the
 // scalp, higher at the forehead and lower at the back of the neck.
 const round=shape==='round'||shape==='high';
 const wide=shape==='round'?.124:shape==='high'?.111:shape==='curl'?.102:.09;
 const height=shape==='high'?.148:shape==='round'?.114:shape==='flat'?.115:shape==='rows'?.075:.097;
 const center=.709;
 positions.set([.026,0,center+height],offset*3);
 uv.set([.215,shape==='crest'?.025:shape==='rows'?.05:.17],offset*2);
 for(let ring=1;ring<=rings;ring++)for(let j=0;j<slices;j++){
  const i=offset+1+(ring-1)*slices+j,next=j===slices-1?i-j:i+1;
  const azimuth=j*Math.PI*2/slices,c=Math.cos(azimuth),s=Math.sin(azimuth);
  const front=smooth((c-.15)/.85);
  const a=(1.92-.59*front+.28*Math.max(-c,0))*ring/rings;
  const grain=Math.sin(29*j+ring*17)*Math.sin(47*j+ring*37);
  const detail=round?.004*grain:shape==='curl'?.007*grain:0;
  const tuck=3+front;
  const taper=1-.52*smooth((ring-rings+tuck)/tuck);
  const radius=Math.sin(a)*taper;
  let x=.026+radius*c*(wide+.019+detail-(round?.033:.016)*front),y=radius*s*(wide+detail);
  let z=center+(height+detail)*Math.cos(a);
  if(shape==='flat'||shape==='wedge'||shape==='slope'){
   z=center+height*Math.min(1,Math.cos(a)*(a<Math.PI/2?1.65:.84));
   if(shape==='wedge')z-=.032*radius*c;
   if(shape==='slope')z+=.026*radius*c;
  }
  if(shape==='quiff'){z+=.033*radius*front;x+=.036*radius*front;}
  if(shape==='crest'){y*=.22;z+=.026*Math.cos(a);}
  if(shape==='rows'){z+=.003*Math.cos(y*270);y*=.88;}
  positions.set([x,y,z],3*i);
  // Sample only the hair region of the mirrored atlas.
  const v=shape==='crest'?.025:shape==='rows'?.04+Math.abs(y)*3:.17+.14*s*Math.sin(a);
  uv.set([.215+.19*c*Math.sin(a),v],2*i);
  if(ring===1)triangle(offset,i,next);
  else{triangle(i-slices,i,next);triangle(i-slices,next,next-slices);}
 }
 // Accumulate area-weighted normals across the closed seam of each ring.
 for(let i=head.indices.length;i<at;i+=3){
  const a=3*indices[i],b=3*indices[i+1],c=3*indices[i+2];
  const x=positions[b]-positions[a],y=positions[b+1]-positions[a+1],z=positions[b+2]-positions[a+2];
  const u=positions[c]-positions[a],v=positions[c+1]-positions[a+1],w=positions[c+2]-positions[a+2];
  for(const j of [a,b,c]){
   normals[j]+=y*w-z*v;normals[j+1]+=z*u-x*w;normals[j+2]+=x*v-y*u;
  }
 }
 for(let i=offset*3;i<normals.length;i+=3){
  const length=Math.hypot(normals[i],normals[i+1],normals[i+2])||1;
  for(let j=0;j<3;j++)normals[i+j]/=length;
 }
 const meshes=spans.map(s=>({...s})),last=meshes[meshes.length-1];
 last.count+=indices.length-head.indices.length;last.max=offset+count-1;
 const materialIds=new Uint16Array(indices.length/3);
 materialIds.set(head.materialIds);materialIds.fill(last.material,head.materialIds.length);
 return {...head,positions,normals,uvs:[uv],indices,materialIds,meshes,skin:{...skin,indices:bones,weights}};
}

export function stylePlayerHair<T extends {model:DffModel;textures:ModelTexture[]}>(base:T,key:number){
 const style=styles.get(key);
 if(!style)return base;
 const slot=PLAYER_BODY_PARTS.indexOf('head'),textures=base.textures.slice();
 const face=textures.findIndex(t=>t.name==='face');
 if(face===-1)return base;
 textures[face]=faceLayer(textures[face],style);
 if(!style.shape)return {...base,textures};
 const geometries=base.model.geometries.slice(),index=base.model.atomics[slot].geometry;
 geometries[index]=crown(geometries[index],style.shape);
 return {...base,textures,model:{...base.model,geometries}};
}
