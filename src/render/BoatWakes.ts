import {BufferAttribute,BufferGeometry,DoubleSide,DynamicDrawUsage,Mesh,MeshBasicMaterial,Quaternion,Vector3,type Scene,type Texture} from 'three';
import {WAKE} from '../simulation/nativeBuoyancy';
import type {WorldBoat} from '../simulation/WorldBoat';

const MAX_BOATS=4,PARTS=4,VERTICES_PER_PART=4,INDICES_PER_PART=6;
const MAX_PARTS=MAX_BOATS*(WAKE.max-1)*PARTS;
const MAX_VERTICES=MAX_PARTS*VERTICES_PER_PART;
const f=Math.fround;
const ALPHA_MULTIPLIERS=new Float32Array([.4,1,.2,1,.4]);
const SPEED_UNIT=f(.01),BASE_ALPHA=f(.15),BASE_WIDTH=f(.65),SKIMMER_WIDTH=f(.4);
const RIPPLE_PERIOD=0.0015339355450123549;
const TAU=f(2*Math.PI),SURFACE=f(-.03),WIND_SCALE=f(.4),WIND_BASE=f(.2);

/** CWaterLevel::RenderBoatWakes (iOS 0x10048b838), with the trail's stored speed byte. */
export function wakeWidth(boundsMaxX:number,counter:number,speed:number,modelId?:number){
 let width=f(f(boundsMaxX)*BASE_WIDTH);
 if(modelId===460)width=f(width*SKIMMER_WIDTH);
 const age=f(f(WAKE.lifetime-f(counter))/WAKE.lifetime);
 return f(width+f(f(width*age)*f(f(speed*SPEED_UNIT)*4+.5)));
}
export function wakeAlpha(index:number,count:number,speed:number,camDist:number){
 let alpha=f(f(1-f(index/count))*160);
 if(index<3)alpha=f(alpha*f(index/3));
 alpha=f(alpha*f(f(speed*SPEED_UNIT)+BASE_ALPHA));
 return camDist>50?f(alpha*f(f(80-camDist)/30)):alpha;
}
const squaredLength=(x:number,y:number)=>f(f(x*x)+f(y*y));
const mix=(a:number,b:number,t:number)=>f(f(a*(1-t))+f(b*t));
function rippleCoordinate(value:number){
 const cell=f(value+3072)/32;
 return cell-Math.floor(cell);
}

interface WakeFrame {
 camera:{x:number;z:number};
 forward:{x:number;z:number};
 windClipped:number;
 gameTimeMs:number;
 texture?:Texture;
}

/** CBoat::FillBoatList and CWaterLevel::RenderWakeSegment. Native x/y maps to browser x/-z. */
export class BoatWakes {
 readonly mesh:Mesh<BufferGeometry,MeshBasicMaterial>;
 private readonly positions=new Float32Array(MAX_VERTICES*3);
 private readonly uvs=new Float32Array(MAX_VERTICES*2);
 private readonly colors=new Uint8Array(MAX_VERTICES*4).fill(255);
 private readonly positionAttribute=new BufferAttribute(this.positions,3).setUsage(DynamicDrawUsage);
 private readonly uvAttribute=new BufferAttribute(this.uvs,2).setUsage(DynamicDrawUsage);
 private readonly colorAttribute=new BufferAttribute(this.colors,4,true).setUsage(DynamicDrawUsage);
 private readonly attributes=[this.positionAttribute,this.uvAttribute,this.colorAttribute];
 private readonly selected:WorldBoat[]=[];
 private readonly distances=new Float32Array(MAX_BOATS);
 private readonly direction=new Vector3();
 private readonly rotation=new Quaternion();
 private vertexCount=0;
 private disposed=false;

 constructor(private scene:Scene){
  const geometry=new BufferGeometry(),indices=new Uint16Array(MAX_PARTS*INDICES_PER_PART);
  for(let part=0;part<MAX_PARTS;part++){
   const vertex=part*VERTICES_PER_PART,first=part*INDICES_PER_PART;
   indices[first]=vertex;
   indices[first+1]=vertex+2;
   indices[first+2]=vertex+1;
   indices[first+3]=vertex;
   indices[first+4]=vertex+3;
   indices[first+5]=vertex+2;
  }
  geometry.setIndex(new BufferAttribute(indices,1));
  geometry.setAttribute('position',this.positionAttribute);
  geometry.setAttribute('uv',this.uvAttribute);
  geometry.setAttribute('color',this.colorAttribute);
  geometry.setDrawRange(0,0);
  const material=new MeshBasicMaterial({transparent:true,depthWrite:false,side:DoubleSide,forceSinglePass:true,vertexColors:true,toneMapped:false});
  material.onBeforeCompile=shader=>{
   shader.fragmentShader=shader.fragmentShader.replace('#include <map_fragment>',`
     #ifdef USE_MAP
       vec4 wake = texture2D(map, vMapUv);
       diffuseColor *= sRGBTransferEOTF(wake);
     #endif`);
  };
  material.customProgramCacheKey=()=>'native-boat-wake';
  this.mesh=new Mesh(geometry,material);
  this.mesh.name='BoatWakes';
  this.mesh.frustumCulled=false;
  this.mesh.renderOrder=8500;
  this.mesh.visible=false;
  scene.add(this.mesh);
 }

 update(boats:Iterable<WorldBoat>,input:WakeFrame){
  if(this.disposed)return;
  const map=input.texture??null,material=this.mesh.material;
  if(material.map!==map){
   if((material.map===null)!==(map===null))material.needsUpdate=true;
   material.map=map;
  }
  this.selectBoats(boats,input.camera,input.forward);
  this.vertexCount=0;
  const phase=f((input.gameTimeMs&0xfff)*RIPPLE_PERIOD);
  const radius=f(f(input.windClipped*WIND_SCALE)+WIND_BASE);
  for(let i=0;i<this.selected.length;i++)this.writeTrail(this.selected[i],f(Math.sqrt(this.distances[i])),phase,radius);
  this.selected.length=0;
  for(const attribute of this.attributes){
   attribute.clearUpdateRanges();
   if(this.vertexCount){
    attribute.addUpdateRange(0,this.vertexCount*attribute.itemSize);
    attribute.needsUpdate=true;
   }
  }
  this.mesh.geometry.setDrawRange(0,this.vertexCount/VERTICES_PER_PART*INDICES_PER_PART);
  this.mesh.visible=this.vertexCount>0;
 }

 private selectBoats(boats:Iterable<WorldBoat>,camera:WakeFrame['camera'],forward:WakeFrame['forward']){
  const length=f(Math.sqrt(squaredLength(forward.x,forward.z)))||1;
  const forwardX=f(forward.x/length),forwardZ=f(forward.z/length);
  for(const boat of boats){
   if(boat.disposed||!boat.wake.coords.length)continue;
   const position=boat.body.translation();
   const dx=f(position.x-camera.x),dz=f(position.z-camera.z);
   const dot=f(f(dx*forwardX)+f(dz*forwardZ)),distance=squaredLength(dx,dz);
   if(dot< -15||distance>80*80)continue;
   let slot=this.selected.length;
   if(slot===MAX_BOATS){
    // The native scan replaces its nearest occupied slot if the new hull is closer or player-controlled.
    slot=0;
    for(let i=1;i<MAX_BOATS;i++)if(this.distances[i]<this.distances[slot])slot=i;
    if(distance>=this.distances[slot]&&!boat.occupied)continue;
   }
   this.selected[slot]=boat;
   this.distances[slot]=distance;
  }
 }

 private writeTrail(boat:WorldBoat,camDist:number,phase:number,radius:number){
  const {coords,counters,speeds}=boat.wake,n=coords.length;
  if(n<=1)return;
  const beam=boat.assets.collision!.bounds.max[0],model=boat.modelId;
  const q=boat.body.rotation(),forward=this.direction.set(0,0,-1).applyQuaternion(this.rotation.set(q.x,q.y,q.z,q.w));
  let dirX=f(forward.x),dirY=f(-forward.z);
  let prevWidth=wakeWidth(beam,counters[0],speeds[0],model),prevAlpha=0;
  for(let i=1;i<n;i++){
   const prev=coords[i-1],curr=coords[i];
   let dx=f(prev.x-curr.x),dy=f(prev.y-curr.y);
   const distSq=squaredLength(dx,dy);
   const distance=distSq>9?f(Math.sqrt(distSq)):0;
   if(distance){
    const scale=f(1/distance);
    dx=f(dx*scale);
    dy=f(dy*scale);
   }
   const width=wakeWidth(beam,counters[i],speeds[i],model),alpha=wakeAlpha(i,n,speeds[i],camDist);
   if(distance<=13){
    const offsetX=f(dirY*prevWidth),offsetY=f(dirX*prevWidth);
    const prevBX=f(prev.x-offsetX),prevBY=f(prev.y+offsetY),prevAX=f(prev.x+offsetX),prevAY=f(prev.y-offsetY);
    const currOffsetX=f(dy*width),currOffsetY=f(dx*width);
    const currCX=f(curr.x-currOffsetX),currCY=f(curr.y+currOffsetY),currDX=f(curr.x+currOffsetX),currDY=f(curr.y-currOffsetY);
    for(let part=0;part<PARTS;part++){
     const t0=part/PARTS,t1=(part+1)/PARTS;
     const ax=mix(prevBX,prevAX,t0),ay=mix(prevBY,prevAY,t0);
     const bx=mix(prevBX,prevAX,t1),by=mix(prevBY,prevAY,t1);
     const cx=mix(currCX,currDX,t1),cy=mix(currCY,currDY,t1);
     const ex=mix(currCX,currDX,t0),ey=mix(currCY,currDY,t0);
     // Rebase each quad as a whole to preserve interpolation across repeated tiles.
     const u=Math.floor(Math.min(ax,bx,cx,ex)*.25),v=Math.floor(Math.min(ay,by,cy,ey)*.25);
     const left=ALPHA_MULTIPLIERS[part],right=ALPHA_MULTIPLIERS[part+1];
     this.writeVertex(ax,ay,u,v,f(prevAlpha*left),phase,radius);
     this.writeVertex(bx,by,u,v,f(prevAlpha*right),phase,radius);
     this.writeVertex(cx,cy,u,v,f(alpha*right),phase,radius);
     this.writeVertex(ex,ey,u,v,f(alpha*left),phase,radius);
    }
   }
   prevWidth=width;
   prevAlpha=alpha;
   dirX=dx;
   dirY=dy;
  }
 }

 private writeVertex(x:number,y:number,u:number,v:number,alpha:number,phase:number,radius:number){
  const vertex=this.vertexCount++;
  const angle=f(phase+f(f(rippleCoordinate(x)+rippleCoordinate(y))*TAU));
  this.positions[3*vertex]=x;
  this.positions[3*vertex+1]=f(SURFACE+f(f(Math.sin(angle))*radius));
  this.positions[3*vertex+2]=-y;
  this.uvs[2*vertex]=x*.25-u;
  this.uvs[2*vertex+1]=y*.25-v;
  this.colors[4*vertex+3]=alpha;
 }

 snapshot(){return {vertices:this.vertexCount};}
 dispose(){
  if(this.disposed)return;
  this.disposed=true;
  this.scene.remove(this.mesh);
  this.mesh.geometry.dispose();
  this.mesh.material.dispose();
 }
}
