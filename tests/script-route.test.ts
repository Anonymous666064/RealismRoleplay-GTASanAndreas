import {expect,test} from 'vitest';
import {installRoutePlan,nodeLeg,nodeRoute,nodeTarget,pointRoute,reachedWaypoint} from '../src/simulation/scriptRoute';
import {nextRoutePoint} from '../src/simulation/nativeScriptedPedTasks';
import {PED_ORIGIN_HEIGHT} from '../src/simulation/nativeSwim';

const feet={x:0,y:3,z:0};
test('a low map target probes above the actor, continues a chunk and slows only on the final leg',()=>{
 const order={kind:'followNodeRoute' as const,x:2,y:0,z:-100,moveState:6,seconds:30,tolerance:.25};
 const target=nodeTarget(order,feet,(_x,_z,top)=>{expect(top).toBe(53+PED_ORIGIN_HEIGHT);return 3;});
 const plan={points:[target],nodes:[1],lastIsTarget:false,resumeAt:0};
 const route=nodeRoute(order,target,plan);
 expect(nodeLeg(route,feet,0)).toBe(6);
 expect(nodeLeg(route,{...feet,x:1.6},0)).toBe('replan');
 expect(installRoutePlan(route,{...plan,points:[]})).toBe(false);
 expect(installRoutePlan(route,{...plan,lastIsTarget:true})).toBe(true);
 expect(nodeLeg(route,{...feet,x:1.6},0)).toBe(4);
 expect(nodeLeg(route,{...feet,x:1.8},0)).toBe('arrived');
});

test('return trips reverse clips with waypoints and leave the script data intact',()=>{
 const anims=[{file:'PED',name:'first'},{file:'PED',name:'second'}];
 const route=pointRoute({kind:'followRoute',mode:1,moveState:4,anims,points:[{x:.5,y:0,z:-101},{x:2,y:0,z:4}]},feet);
 expect(reachedWaypoint(route,feet,0)).toBe(false);
 expect(reachedWaypoint(route,feet,.5)).toBe(true);
 expect(nextRoutePoint(route)).toBe(true);
 expect(nextRoutePoint(route)).toBe(true);
 expect(route.points[0].x).toBe(2);
 expect(route.anims?.[0]).toBe(anims[1]);
 expect(nextRoutePoint(route)).toBe(true);
 expect(nextRoutePoint(route)).toBe(false);
});
