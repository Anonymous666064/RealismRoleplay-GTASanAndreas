import {ZONE} from '../world/nativeCullZones';
import {WEATHER_REGION} from '../world/weatherRegion';
import {TRAIN_STATIONS,type TrainTrack} from './nativeTrainTracks';

type Point=readonly [number,number,number];
export interface AmbientTrainPlan {track:number;node:number;clockwise:boolean;type:number}

/** PC CTrain::DoTrainGenerationAndRemoval (0x6F7900): choose a line and approach, then stream the consist. */
export class NativeTrainPopulation {
 private nearStation=false;
 private lastMainType=0;
 constructor(private randomInt:()=>number=()=>Math.floor(Math.random()*32768)){}

 due(previousMs:number,nowMs:number,player:Point){
  if(Math.floor(previousMs/3000)!==Math.floor(nowMs/3000))
   this.nearStation=TRAIN_STATIONS.some(([x,y])=>Math.hypot(x-player[0],y-player[1])<60);
  const interval=this.nearStation?1:950;
  return Math.floor(previousMs/interval)!==Math.floor(nowMs/interval);
 }

 choose(tracks:readonly TrainTrack[],camera:Point,player:Point,region:number,tunnelFlags:(point:Point)=>number):AmbientTrainPlan|undefined{
  const radius=this.nearStation?100:70;
  for(const [track,line] of tracks.slice(0,region===WEATHER_REGION.sf?2:1).entries()){
   const nodes=line.nodes,seed=this.randomInt()%nodes.length;
   const distance=(i:number)=>Math.hypot(nodes[i].x-camera[0],nodes[i].y-camera[1]);
   if(distance(seed)>=radius)continue;
   const {x,y,z}=nodes[seed];
   if(track===0&&z+6<=player[2]&&!(tunnelFlags(player)&(ZONE.tunnel|ZONE.tunnelTransition))&&tunnelFlags([x,y,z])&ZONE.tunnel)continue;
   const clockwise=(this.randomInt()&1)!==0,step=clockwise?-1:1;
   let node=seed;
   for(let scanned=0;scanned<nodes.length-1;scanned++){
    const next=(node+step+nodes.length)%nodes.length,range=distance(next);
    if(range<170){node=next;continue;}
    if(track===1)return range<220?{track,node:next,clockwise,type:8+this.randomInt()%2}:undefined;
    this.lastMainType=(this.lastMainType+1)%8;
    return {track,node:range>220?node:next,clockwise,type:this.lastMainType};
   }
  }
 }

 canMaterialize(plan:AmbientTrainPlan,tracks:readonly TrainTrack[],camera:Point){
  const {x,y}=tracks[plan.track].nodes[plan.node];
  return Math.hypot(x-camera[0],y-camera[1])>60;
 }

 cruise(plan:AmbientTrainPlan,tracks:readonly TrainTrack[]){
  if(plan.track!==0)return 7+this.randomInt()%7;
  const node=tracks[0].nodes[plan.node],speed=15+this.randomInt()%30;
  return Math.hypot(node.x-2222,node.y+1750)<300?Math.trunc(speed/2):speed;
 }
}
