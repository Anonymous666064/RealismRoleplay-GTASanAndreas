import {expect,test} from 'vitest';
import type {PathArea,PathNode} from '../src/assets/pathNodes';
import {findNodeClosestToCoorsFavourDirection,joinCarWithRoadSystem,resolveTrafficNavigation,trafficApproachLink,trafficSignalApproach,travelLink} from '../src/simulation/trafficRoute';

const node=(x:number,y:number,z:number,extra:Partial<PathNode>={}):PathNode=>({
 address:{area:0,node:0},position:[x,y,z],kind:'vehicle',baseLink:0,linkCount:0,width:0,floodFill:0,flags:0,
 deadEnd:false,switchedOff:false,switchedOffOriginal:false,water:false,dontWander:false,spawnProbability:15,behaviour:0,...extra,
});
function area(id:number,nodes:PathNode[],links:PathArea['links']=[]):PathArea{
 const vehicleCount=nodes.filter(node=>node.kind==='vehicle').length;
 for(let i=0;i<nodes.length;i++)nodes[i].address={area:id,node:i};
 return {area:id,nodes,vehicleCount,pedestrianCount:nodes.length-vehicleCount,linkCount:links.length,links,
  navigation:[],navigationLinks:[],lengths:new Uint8Array(),intersections:new Uint8Array(),bytesRead:0};
}
const areas=(nodes:PathNode[])=>new Map([[0,area(0,nodes)]]);
const origin={x:0,y:0,z:0},east={x:1,y:0};

test('FindNodeClosestToCoorsFavourDirection weighs height by 3 and favours nodes ahead',()=>{
 // Level 12 away beats one 5 away but 4 up: 12 against 5 + 3 × 4.
 const level=node(12,0,0),above=node(5,0,4);
 expect(findNodeClosestToCoorsFavourDirection(areas([above,level]),{x:0,y:0,z:0},{x:1,y:0})).toBe(level);
 // A node 10 behind costs 10 + 40; one 30 ahead wins.
 const behind=node(-10,0,0),ahead=node(30,0,0);
 expect(findNodeClosestToCoorsFavourDirection(areas([behind,ahead]),{x:0,y:0,z:0},{x:1,y:0})).toBe(ahead);
});

test('the directional lookup searches the raw vehicle range, then the join checks connectivity',()=>{
 const water=node(1,0,0,{water:true}),unlinked=node(2,0,0),pedestrian=node(0,0,0,{kind:'pedestrian'});
 expect(findNodeClosestToCoorsFavourDirection(areas([unlinked,water,pedestrian]),origin,east)).toBe(water);
 const graph=areas([unlinked,pedestrian]);
 expect(findNodeClosestToCoorsFavourDirection(graph,origin,east)).toBe(unlinked);
 expect(joinCarWithRoadSystem(graph,origin,east)).toBeUndefined();
});

test('a stopped car uses east and exact ties keep the lower area and first node',()=>{
 const west=node(-10,0,0),first=node(30,0,0),second=node(30,0,0);
 const graph=new Map([[6,area(6,[second])],[2,area(2,[west,first,node(30,0,0)])]]);
 expect(findNodeClosestToCoorsFavourDirection(graph,origin,{x:0,y:0})).toBe(first);
 expect(findNodeClosestToCoorsFavourDirection(areas([node(10000,0,0)]),origin,east)).toBeUndefined();
});

test('a join picks the first planar neighbour on a tie and takes the nearest 3D approach',()=>{
 const anchor=node(0,0,0,{linkCount:3}),outgoing=node(10,0,0),raised=node(-10,0,10),level=node(0,-12,0);
 const graph=area(0,[anchor,outgoing,raised,level],[{area:0,node:1},{area:0,node:2},{area:0,node:3}]);
 graph.navigation=graph.links.map(attachedTo=>({position:[0,0],attachedTo,direction:[-1,0],width:1,
  oppositeLanes:1,sameLanes:1,trafficLightDirection:false,trafficLightState:0,bridgeLights:false,flags:0}));
 graph.navigationLinks=graph.links.map((_,node)=>({area:0,node}));
 const map=new Map([[0,graph]]),link=joinCarWithRoadSystem(map,origin,east)!;
 expect([link.from,link.to]).toEqual([anchor,outgoing]);
 const approach=trafficApproachLink(map,link,{x:-5,y:-4,z:0});
 expect([approach.from,approach.to,approach.navigationAddress]).toEqual([level,anchor,{area:0,node:2}]);
});

test('an unloaded endpoint retains the first slot’s navigation address and signed direction',()=>{
 const anchor=node(0,0,0,{linkCount:2}),outgoing=node(10,0,0),unloaded={area:2,node:0};
 const graph=area(3,[anchor,outgoing],[unloaded,{area:3,node:1}]);
 graph.navigation=graph.links.map(attachedTo=>({position:[-12,4],attachedTo,direction:[0,1],width:1,
  oppositeLanes:1,sameLanes:1,trafficLightDirection:false,trafficLightState:0,bridgeLights:false,flags:0}));
 graph.navigationLinks=[{area:3,node:0},{area:3,node:1}];
 const map=new Map([[3,graph]]),next=joinCarWithRoadSystem(map,origin,east)!;
 const approach=trafficApproachLink(map,next,origin);
 expect([approach.from,approach.to]).toEqual([outgoing,anchor]);
 expect(approach.approachReference).toEqual({from:unloaded,navigationAddress:{area:3,node:0},travelSign:-1});
 expect(travelLink(approach,resolveTrafficNavigation(map,approach))).toMatchObject({position:{x:-12,y:4},forward:{y:-1},navigationId:3<<10});
 expect(trafficSignalApproach(map,approach)).toMatchObject({navigation:graph.navigation[0],travelSign:-1});

 graph.navigationLinks[0]={area:2,node:0};
 const waiting=trafficApproachLink(map,next,origin);
 expect(waiting.approachReference?.navigationAddress).toEqual({area:2,node:0});
 expect(resolveTrafficNavigation(map,waiting)).toBeUndefined();
 expect(trafficSignalApproach(map,waiting)).toBeUndefined();
});
