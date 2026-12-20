import type {Page} from '@playwright/test';

/** Use a loaded model on a real path node. The population manager checks
 * visibility, distance, available space and the local density limit. */
export async function spawnStreetDealer(page:Page){
 await page.waitForFunction(()=>{
  const g=(window as any).__game,c=g.pedestrians();
  return c?.catalog?.areas.size&&g.fleet()?.currentZone&&c.populationAllows('dealer');
 },undefined,{timeout:15000});
 return page.evaluate(()=>{
  const g=(window as any).__game,c=g.pedestrians(),p=g.sim.player.position;
  const resident=c.ambientDealerModel();
  if(!resident)throw Error('Dealer model unavailable');
  for(const area of c.catalog.areas.values())for(const node of area.nodes){
   if(node.kind!=='pedestrian'||Math.hypot(node.position[0]-p.x,node.position[1]+p.z)>51)continue;
   if(!c.spawnDealer(node,p,resident))continue;
   const {id,modelRef,loiter}=c.people.at(-1);
   return {id:id as number,model:modelRef as string,loiter:!!loiter,requested:g.fleet().dealerSlot()};
  }
  throw Error('No eligible pedestrian node for dealer');
 });
}
