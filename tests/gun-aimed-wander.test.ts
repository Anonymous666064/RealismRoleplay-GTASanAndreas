import {expect,test} from 'vitest';
import {WorldPedestrians} from '../src/simulation/WorldPedestrians';
import {ReactToGunAimedAt} from '../src/ped/nativeGunAimedAt';

// CTaskComplexReactToGunAimedAt's last subtask is CTaskComplexWanderStandard(PEDMOVE_WALK, NodeHeading(ped - aimer)):
// the ped walks off along the path network from the nearest node, setting off away from the aimer, rather than
// straight through whatever stands behind it.
test('after its hands go down the ped routes away from where the aimer moved during surrender',()=>{
  const node={position:[0,0,0]},next={position:[0,-10,0]};
  const task=new ReactToGunAimedAt({x:0,z:-5},0,0);task.phase='handsUp';task.time=10;
  const ped={gunReact:task,health:100,down:0,retaliate:0,flee:0,headingChange:7.5,actor:{player:{position:{x:0,y:0,z:0},heading:Math.PI}},view:{playReaction(){},reactionName:undefined},target:{position:[50,50,0]},previousNode:{}} as any;
  let rerouted=false;
  const self={sim:{player:{position:{x:0,y:0,z:5}}},nearestNode:()=>node,
   chooseTarget:(p:any,reroute:boolean)=>{rerouted=reroute;p.previousNode=p.target;p.target=next;}};
  const speed=(WorldPedestrians.prototype as any).stepGunReact.call(self,ped,1/50,()=>{throw new Error('no straight steer');});
  expect(speed).toBeUndefined();
  expect(rerouted).toBe(true);expect(ped.target).toBe(next);
  // The aimer moved from browser z -5 to +5, so away is now native +y.
  expect(ped.wanderDir).toBe(0);
});
