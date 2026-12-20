import {expect,test} from 'vitest';
import {railCollisionLength,railVehiclePose,type RailGroundProbe,type RailGroundState} from '../src/vehicle/nativeRailPlacement';

test('a pitched vehicle uses its collision length, the first tail intersection, and independent road heights',()=>{
  // ARM64 DragCarToPoint capture. The front finds the road on its near world ray. The rear keeps its last height.
  const state:RailGroundState<never>={front:{height:-55.209869384765625},rear:{height:-54.834869384765625},framesSinceWorldHit:127};
  const probes:number[][]=[];
  const probe:RailGroundProbe<never>={
    cached:(_sample,x,y,top,bottom)=>{probes.push([x,y,top,bottom]);return undefined;},
    world:(sample,x,y,top,bottom)=>{probes.push([x,y,top,bottom]);return sample===state.front?-54.9423713684082:undefined;},
  };
  const pose=railVehiclePose({x:-1554.883544921875,y:-1285.246826171875,z:-54.162452697753906},
    {x:-0.1034909337759018,y:-0.9846504926681519,z:0.14054559171199799},
    {x:-1553.0286865234375,y:-1290.076416015625},railCollisionLength(-4.189608573913574,4.189608573913574),0.7974153161048889,state,probe);
  expect(probes).toEqual([
    [-1553.0286865234375,-1290.076416015625,46.39693832397461,-153.60305786132812],
    [-1553.0286865234375,-1290.076416015625,-52.10306167602539,-55.60306167602539],
    [-1554.5704345703125,-1282.266845703125,45.27815628051758,-154.7218475341797],
    [-1554.5704345703125,-1282.266845703125,-53.22184371948242,-56.72184371948242],
    [-1554.5704345703125,-1282.266845703125,45.27815628051758,-154.7218475341797],
  ]);
  expect(state.framesSinceWorldHit).toBe(0);
  expect(state.rear.height).toBe(-54.834869384765625);
  expect(pose.position).toEqual({x:-1553.799560546875,y:-1286.171630859375,z:-54.09120178222656});
  expect(pose.forward).toEqual({x:0.19366304576396942,y:-0.9809807538986206,z:-0.013503608293831348});
});
