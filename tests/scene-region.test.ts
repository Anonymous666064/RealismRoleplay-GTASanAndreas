import {test,expect} from 'vitest';
import {selectSceneRegion} from '../src/assets/sceneRegion';
import {sceneDirectionSectors} from '../src/assets/sceneDirection';
import type {IplInstance} from '../src/assets/ipl';
import type {PlacementRef} from '../src/assets/scenePlacements';
const instance=(x:number,y:number):IplInstance=>({modelId:1,modelName:'terrain',position:[x,y,0],rotation:[0,0,0,1],instanceType:0,interior:0,lodIndex:-1});
const rows=(placements:IplInstance[])=>placements.map((placement,index)=>({placement,ref:{namespace:'primary',index,format:'text',sourceName:'test.ipl',...(placement.lodIndex>=0?{lodTarget:{namespace:'primary',index:placement.lodIndex}}:{})} as PlacementRef}));
const bounds={min:[-100,-2,-2] as [number,number,number],max:[100,2,2] as [number,number,number],center:[0,0,0] as [number,number,number],radius:101};
const selectPlacements=(...args:Parameters<typeof selectSceneRegion>)=>selectSceneRegion(...args).selected.map(row=>row.placement);
test('boundary selection includes long terrain and its distant LOD without changing origin mode',()=>{
 const terrain=instance(100,0);terrain.lodIndex=1;const lod=instance(500,0),data=rows([terrain,lod,instance(300,0)]),region={x:0,y:0,radius:10};
 expect(selectPlacements(data,0,region,()=>bounds)).toEqual([]);
 expect(selectPlacements(data,0,{...region,includeCollisionBounds:true},()=>bounds)).toEqual([terrain,lod]);
 expect(selectPlacements(data,0,{...region,includeCollisionBounds:true})).toEqual([]);
});
test('terrain bounds respect inverse IPL rotation and native XY coordinates',()=>{
 const p=instance(0,100);p.rotation=[0,0,Math.SQRT1_2,Math.SQRT1_2];
 const asymmetric={...bounds,min:[0,0,-2] as [number,number,number],max:[100,2,2] as [number,number,number]};
 expect(selectPlacements(rows([p]),0,{x:0,y:0,radius:1,includeCollisionBounds:true},()=>asymmetric)).toEqual([p]);
 p.interior=1;expect(selectPlacements(rows([p]),0,{x:0,y:0,radius:1,includeCollisionBounds:true},()=>bounds)).toEqual([]);
});
test('moving or rotating a placement updates its cached terrain bounds',()=>{
 const p=instance(90,0),data=rows([p]),region={x:0,y:0,radius:1,includeCollisionBounds:true};
 const select=()=>selectPlacements(data,0,region,()=>bounds);
 expect(select()).toEqual([p]);
 p.position[0]=110;
 expect(select()).toEqual([]);
 p.position[0]=90;
 expect(select()).toEqual([p]);
 p.rotation[2]=Math.SQRT1_2;p.rotation[3]=Math.SQRT1_2;
 expect(select()).toEqual([]);
});
test('distant selection expands only original big buildings and keeps nearby LOD ancestry',()=>{
 const near=instance(0,0);near.lodIndex=3;
 const farDetail=instance(700,0),farLod=instance(700,0),parent=instance(1500,0),outside=instance(1200,0);
 const data=rows([near,farDetail,farLod,parent,outside]);
 const selected=selectPlacements(data,0,{x:0,y:0,radius:100,lodRadius:1000},undefined,p=>p===farLod||p===outside?1000:undefined);
 expect(selected).toEqual([near,farLod,parent]);
 expect(()=>selectPlacements(data,0,{x:0,y:0,radius:100,lodRadius:50})).toThrow('distant');
 expect(()=>selectPlacements(data,0,{x:0,y:0,radius:100,lodRadius:Infinity})).toThrow('distant');
});
test('a script camera keeps the player terrain and includes collision around its distant scene',()=>{
 const player=instance(0,0),between=instance(400,0),remote=instance(800,0),remoteBoundary=instance(850,0);
 const data=rows([player,between,remote,remoteBoundary]);
 const region={x:0,y:0,radius:20,includeCollisionBounds:true,scriptView:{x:800,y:0,radius:20}};
 expect(selectPlacements(data,0,region,p=>p===remoteBoundary?bounds:undefined)).toEqual([player,remote,remoteBoundary]);
});
test('a script camera extends its view only for distant models with enough draw range',()=>{
 const player=instance(0,0),nearCamera=instance(800,0),detailAcrossWater=instance(1150,0),lodAcrossWater=instance(1150,0),tooFar=instance(1450,0);
 const region={x:0,y:0,radius:20,scriptView:{x:800,y:0,radius:120,lodRadius:600}};
 const selected=selectPlacements(rows([player,nearCamera,detailAcrossWater,lodAcrossWater,tooFar]),0,region,undefined,
  p=>p===lodAcrossWater||p===tooFar?800:undefined);
 expect(selected).toEqual([player,nearCamera,lodAcrossWater]);
 expect(()=>selectPlacements(rows([player]),0,{...region,scriptView:{...region.scriptView,lodRadius:100}})).toThrow('script scene region');
});
test('combined selection keeps full textures for either collision window and its linked LODs',()=>{
 const player=instance(0,0),playerBoundary=instance(90,0),camera=instance(800,0),cameraBoundary=instance(890,0);
 const lod=instance(1400,0),distant=instance(150,0),otherArea=instance(0,0);
 player.lodIndex=0;camera.interior=13;otherArea.interior=1;
 const data=rows([lod,otherArea,playerBoundary,player,camera,cameraBoundary,distant]);
 const region={x:0,y:0,radius:20,lodRadius:200,includeCollisionBounds:true,scriptView:{x:800,y:0,radius:20,lodRadius:200}};
 const {selected,nearby}=selectSceneRegion(data,0,region,p=>p===playerBoundary||p===cameraBoundary?bounds:undefined,
  p=>p===playerBoundary||p===cameraBoundary||p===distant?200:undefined);
 expect(selected.map(row=>row.placement)).toEqual([lod,playerBoundary,player,camera,cameraBoundary,distant]);
 expect(new Set([...nearby].map(row=>row.placement))).toEqual(new Set([lod,playerBoundary,player,camera,cameraBoundary]));
});
test('opposite script headings scan different regular sectors and retain the same collision windows',()=>{
 const player=instance(0,0),near=instance(815,17),north=instance(800,220),south=instance(800,-180),parent=instance(1220,450);
 const shortRange=instance(815,220),night=instance(806,183),across=instance(1030,100),above=instance(812,240);
 const edge=instance(1010,210),edgeBounds={...bounds,min:[-140,-2,-2] as [number,number,number],radius:141};
 const sectorEdge=instance(932,235);
 north.lodIndex=4;above.position[2]=290;
 const data=rows([player,near,north,south,parent,shortRange,night,across,above,edge,sectorEdge]);
 const select=(heading:number)=>{
  const {selected,nearby}=selectSceneRegion(data,0,{x:0,y:0,radius:20,includeCollisionBounds:true,
   scriptView:{x:800,y:17,radius:60,direction:{heading,viewWindowX:.5,height:0,lodMultiplier:1,hour:12}}},
   p=>p===edge?edgeBounds:undefined,undefined,undefined,p=>({id:p.modelId,model:'terrain',dictionary:'terrain',section:p===night?'tobj':'objs',
    drawDistance:p===shortRange?100:300,...(p===night?{timeOn:20,timeOff:6}:{})}));
  expect([...nearby].map(row=>row.placement)).toEqual([player,near]);
  return selected.map(row=>row.placement);
 };
 expect(select(0)).toEqual([player,near,north,parent,edge,sectorEdge]);
 expect(select(180)).toEqual([player,near,south]);
});
test('diagonal and world-edge sector rows match the pinned iOS scan',()=>{
 // CWorldScan::ScanWorld at 0x10039ab6c, with the three projected vertices and a logging callback.
 const samples=[
  {x:800,y:17,heading:137,rows:[[-7,14,15],[-6,12,15],[-5,11,15],[-4,10,15],[-3,9,15],[-2,8,15],[-1,9,15],[0,14,16]]},
  {x:2938,y:2922,heading:270,rows:[[57,59,59],[58,58,59],[59,59,59]]},
 ];
 for(const {x,y,heading,rows:expected} of samples){
  const sectors=sceneDirectionSectors({x,y,direction:{heading,viewWindowX:Math.tan(70*Math.PI/360),height:0,lodMultiplier:1,hour:12}})!;
  const actual=[];
  for(let sy=-60;sy<60;sy++)for(let sx=-60;sx<60;sx++)if(sectors(sx*50+25,sy*50+25))actual.push([sx,sy]);
  expect(actual).toEqual(expected.flatMap(([sy,first,last])=>Array.from({length:last-first+1},(_,i)=>[first+i,sy])));
 }
});
