import {nativeDelta,squaredLength3D} from '../core/nativeDistance';
/* CAudioZones (Audio/AudioZones.cpp), pinned gta-reversed 0076f9017b4aeef7433957ac2bd8b6988e9df166: the named boxes
 * and spheres of Audiozon.ipl's `auzo` section, the script's SwitchAudioZone and the per-frame Update that lists the
 * active ones around the camera, which the ambience tracks read (audio/NativeAmbienceTracks.ts). Native coordinates. */
import type {IplAudioZone} from '../assets/ipl';

export const NUM_AUDIO_BOXES=158,NUM_AUDIO_SPHERES=3,MAX_ACTIVE_AUDIO_ZONES=10;
type V3=readonly [number,number,number];
interface Zone {name:string;id:number;active:boolean}
interface Box extends Zone {min:V3;max:V3}
interface Sphere extends Zone {center:V3;radius:number}
/** CompressedLargeVector: an int16 of the value × 8, truncated. */
const f=Math.fround;
const compress=(v:number)=>(Math.trunc(f(v)*8)<<16>>16)/8;
const snapshot=(p:V3):V3=>[f(p[0]),f(p[1]),f(p[2])];
function distanceSquared(a:V3,b:V3){
 return squaredLength3D(nativeDelta(a[0],b[0]),nativeDelta(a[1],b[1]),nativeDelta(a[2],b[2]));
}

export class NativeAudioZones {
 readonly boxes:Box[]=[];readonly spheres:Sphere[]=[];
 /** m_aActiveBoxes and m_aActiveSpheres: indices into the tables. */
 activeBoxes:number[]=[];activeSpheres:number[]=[];
 private last:V3=[0,0,0];
 /** CFileLoader::LoadAudioZone's RegisterAudioBox and RegisterAudioSphere; the tables hold 158 boxes and 3 spheres.
  * The name is a char[8]. */
 load(rows:readonly IplAudioZone[]){
  for(const row of rows){
   const zone={name:row.name.slice(0,7),id:row.id,active:row.active};
   if(row.box&&this.boxes.length<NUM_AUDIO_BOXES)this.boxes.push({...zone,min:row.box.min.map(compress) as unknown as V3,max:row.box.max.map(compress) as unknown as V3});
   else if(row.sphere&&this.spheres.length<NUM_AUDIO_SPHERES)this.spheres.push({...zone,center:snapshot(row.sphere.center),radius:f(row.sphere.radius)});
  }
 }
 /** CAudioZones::SwitchAudioZone (0x508320): every sphere and box of that name, compared without case. */
 switch(name:string,enable:boolean){
  const key=name.toLowerCase();
  for(const zone of [...this.spheres,...this.boxes])if(zone.name.toLowerCase()===key)zone.active=enable;
 }
 /** CAudioZones::Update (0x5083C0): at most every 16th frame (frame % 16 == 6) unless forced or the point has moved
  * 20 units; up to ten active spheres the point is within and ten active boxes it is inside. */
 update(force:boolean,point:V3,frame:number){
  if(!force&&frame%16!==6&&f(Math.sqrt(distanceSquared(point,this.last)))<20)return;
  this.last=snapshot(point);this.activeSpheres=[];this.activeBoxes=[];
  for(const [i,s] of this.spheres.entries()){
   if(this.activeSpheres.length>=MAX_ACTIVE_AUDIO_ZONES)break;
   if(s.active&&distanceSquared(this.last,s.center)<=f(s.radius*s.radius))this.activeSpheres.push(i);
  }
  const [x,y,z]=this.last;
  for(let i=0;i<this.boxes.length&&this.activeBoxes.length<MAX_ACTIVE_AUDIO_ZONES;i++){
   const b=this.boxes[i];
   if(!b.active)continue;
   if(x>=b.min[0]&&x<=b.max[0]&&y>=b.min[1]&&y<=b.max[1]&&z>=b.min[2]&&z<=b.max[2])this.activeBoxes.push(i);
  }
 }
 /** The audio zone ids around the point at the last update, spheres first. */
 get activeIds(){return [...this.activeSpheres.map(i=>this.spheres[i].id),...this.activeBoxes.map(i=>this.boxes[i].id)];}
 /** What CAEAmbienceTrackManager reads: the first active sphere (with its centre), else the first active box. */
 get firstActive():{id:number;center?:V3}|undefined{
  const sphere=this.spheres[this.activeSpheres[0]];if(sphere)return {id:sphere.id,center:sphere.center};
  const box=this.boxes[this.activeBoxes[0]];return box&&{id:box.id};
 }
}
