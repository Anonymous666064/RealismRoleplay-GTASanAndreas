/* CWaterLevel::FindNearestWaterAndItsFlow (0x6E9D70 on PC, unreversed in gta-reversed), from the iOS port's executable
 * (0x10048a59c): TheCamera's m_fDistanceToWater and m_fHeightOfNearestWater, which the sea's ambience
 * (audio/NativeAmbienceTracks.ts) and the birds read. CWaterLevel::PreRenderWater calls it every 32nd frame
 * (frame % 32 == 29) where the area can see water (CGame::CanSeeWaterFromCurrArea: the world and area 5).
 * - Off the map (beyond ±3000) the camera is on the open sea: distance and height 0.
 * - Else the nearest quad with waves at any corner, by the 2D distance to its rectangle, gives the distance and the
 *   height of its first corner; with none it is 1e7 away at height 0. Triangles are not searched.
 * - The quads are CWaterLevel's: AddWaterLevelVertex (0x100489214) moves a corner beyond ±2999 to ±3000 with the open
 *   sea's settings (height 0, big waves 1, no small waves), and a corner at the place and height of an earlier one
 *   (of a quad or a triangle) is that one; a quad's corners are sorted by y and then x.
 * Desired flow uses the nearest quad regardless of waves, then its nearest corner. */
import type {WaterPolygon} from '../assets/water';
import {clampWaterEdgeVertex,WATER_MAP_EDGE} from './waterLevel';
import type {WaterFlow} from './waterTextureMotion';

/** TheCamera.m_fDistanceToWater and m_fHeightOfNearestWater. */
export interface CameraWater {distance:number;height:number}
interface Corner {x:number;y:number;z:number;waves:boolean;flowX:number;flowY:number}
interface Quad {a:Corner;b:Corner;c:Corner;d:Corner;waves:boolean}
/** The search's start: no water nearer than this. */
const NONE=1e7;
const f=Math.fround;
const squaredDistance=(x:number,y:number)=>f(f(x*x)+f(y*y));
const flowByte=(value:number)=>((Math.trunc(f(f(value)*64))<<24)>>24)/64;

export class NearestWater {
 private readonly quads:Quad[]=[];
 constructor(polygons:readonly WaterPolygon[]){
  const corners=new Map<string,Corner>();
  const add=(raw:WaterPolygon['vertices'][number]):Corner=>{
   const v=clampWaterEdgeVertex(raw),x=Math.trunc(v.position[0]),y=Math.trunc(v.position[1]),z=f(v.position[2]);
   const key=`${x},${y},${z}`,found=corners.get(key);if(found)return found;
   const corner={x,y,z,waves:f(v.bigWaves)!==0||f(v.smallWaves)!==0,flowX:flowByte(v.flow[0]),flowY:flowByte(v.flow[1])};
   corners.set(key,corner);return corner;
  };
  for(const polygon of polygons){
   const xs=polygon.vertices.map(v=>Math.trunc(v.position[0])),ys=polygon.vertices.map(v=>Math.trunc(v.position[1]));
   // AddWaterLevelQuad and AddWaterLevelTriangle drop a polygon with every x or every y the same.
   if(xs.every(x=>x===xs[0])||ys.every(y=>y===ys[0]))continue;
   const added=polygon.vertices.map(add);
   if(added.length!==4)continue;
   const [a,b,c,d]=[...added].sort((p,q)=>p.y-q.y||p.x-q.x);
   this.quads.push({a,b,c,d,waves:a.waves||b.waves||c.waves||d.waves});
  }
 }
 /** The camera's distance and height for the nearest wavy quad. Optionally update the desired texture current. */
 find(x:number,y:number,flow?:WaterFlow):CameraWater{
  x=f(x);y=f(y);
  if(!(Math.abs(x)<WATER_MAP_EDGE&&Math.abs(y)<WATER_MAP_EDGE)){
   if(flow)flow.x=flow.y=0;
   return {distance:0,height:0};
  }
  let distance=NONE,height=0,flowDistance=NONE,flowQuad:Quad|undefined;
  for(const quad of this.quads){
   const {a,b,c,waves}=quad;
   const dx=f(x<a.x?a.x-x:x<=b.x?0:x-b.x),dy=f(y<a.y?a.y-y:y<=c.y?0:y-c.y);
   const d=f(Math.sqrt(squaredDistance(dx,dy)));
   if(d<distance&&waves){distance=d;height=a.z;}
   if(flow&&d<flowDistance){flowDistance=d;flowQuad=quad;}
  }
  if(flow&&flowQuad){
   const {a,b,c,d}=flowQuad,dist=(corner:Corner)=>squaredDistance(f(x-corner.x),f(y-corner.y));
   let nearest=a,nearestDistance=dist(a);
   // The executable resolves equal corner distances in favour of the later stored corner.
   for(const corner of [b,c,d]){
    const candidate=dist(corner);
    if(candidate<=nearestDistance){nearest=corner;nearestDistance=candidate;}
   }
   flow.x=nearest.flowX;flow.y=nearest.flowY;
  }
  return {distance,height};
 }
}
