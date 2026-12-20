import {test,expect,type Page} from '@playwright/test';
import {endStoryMission} from './freeRoam';

async function executeDeconSwap(page:Page,offset:number){
 return page.evaluate(async offset=>{
  const path='/src/assets/scm.ts',{readScmHeader,decodeScmInstructions}=await import(/* @vite-ignore */ path),g=(window as any).__game,m=g.missionForProfiling(),bytes=new Uint8Array(await(await fetch('/play/world/files/scripts/main.scm')).arrayBuffer()),block=readScmHeader(bytes).missions[50],site=decodeScmInstructions(bytes,block.start,block.end).find((i:any)=>i.offset===offset),code=new Uint8Array(site.end-site.offset+2);
  code.set(bytes.subarray(site.offset,site.end));code.set([0x4e,0],site.end-site.offset);const slot=m.runtime.start(0,[],{space:code});slot.thread.run(g.gameTimeMs(),100,1);return site.name;
 },offset);
}
async function snapshot(page:Page,ref?:{sourceName:string;format:string;index:number}){
 return page.evaluate(async ref=>{
  await new Promise<void>(resolve=>requestAnimationFrame(()=>requestAnimationFrame(()=>resolve())));
  const g=(window as any).__game,s=g.terrainForProfiling(),index=s.parts.findIndex((p:any)=>ref?p.sourceRefs?.some((r:any)=>r.sourceName===ref.sourceName&&r.format===ref.format&&r.index===ref.index):p.name.toLowerCase()==='hubhole1_sfse'),p=s.parts[index];if(!p)return null;const placement=ref?p.sourceRefs.findIndex((r:any)=>r.sourceName===ref.sourceName&&r.format===ref.format&&r.index===ref.index):0;
  const handles=[...s.sources].filter(([,r]:any)=>r.placement===p.placements[placement]).map(([h]:any)=>h),neighbor=[...s.sources].filter(([,r]:any)=>r.modelName!==p.name).slice(0,40).map(([h]:any)=>h),heights=[];
  for(let x=-8;x<=8;x+=2)for(let y=-8;y<=8;y+=2)heights.push(g.surfaceAt(-2049.171875+x,-250.3203125-y,37));
  let meshes=0,visible=0;s.root.children[index].traverse((o:any)=>{if(o.isMesh){meshes++;if(o.visible)visible++;}});
  const positions=p.model.geometries.flatMap((q:any)=>Array.from(q.positions)),signature=JSON.stringify(positions);
  return {name:p.name,placement:p.placements[placement],ref:p.sourceRefs[placement],handles,neighbor,heights,meshes,visible,signature,ledger:g.buildingSwaps(),reused:s.reusedPlacementCount};
 },ref);
}

async function waitForModel(page:Page,ref:{sourceName:string;format:string;index:number},name:string){
 await page.waitForFunction(({ref,name})=>(window as any).__game.terrainForProfiling()?.parts.some((p:any)=>p.name.toLowerCase()===name&&p.sourceRefs?.some((r:any)=>r.sourceName===ref.sourceName&&r.format===ref.format&&r.index===ref.index)),{ref,name},{timeout:60000});
}

test('DECON’s building swaps change the excavation and survive streaming and a safehouse checkpoint',async({page})=>{
 test.setTimeout(300000);const errors:string[]=[];page.on('pageerror',e=>errors.push(e.message));await page.goto('/');await page.getByRole('button',{name:'Explore San Andreas',exact:true}).click({timeout:120000});await page.waitForFunction(()=>(window as any).__game?.state()?.player?.grounded===true,undefined,{timeout:90000});await endStoryMission(page);
 await page.evaluate(()=>{const g=(window as any).__game;g.missionForProfiling().runtime.world.setPedCoordinates(1,-2073,250,38);g.sim.player.health=10000;});
 await page.waitForFunction(()=>(window as any).__game.terrainForProfiling()?.parts.some((p:any)=>p.name.toLowerCase()==='hubhole1_sfse'),undefined,{timeout:90000});
 await page.waitForFunction(()=>{const g=(window as any).__game;return g.sim.player.grounded&&g.surfaceAt(-2049.171875,-250.3203125,80)!==null;},undefined,{timeout:30000});
 const before=(await snapshot(page))!;expect(before.meshes).toBeGreaterThan(0);
 expect(await executeDeconSwap(page,1384334)).toBe('SWAP_NEAREST_BUILDING_MODEL');
 await waitForModel(page,before.ref,'hubhole2_sfse');
 const open=(await snapshot(page,before.ref))!;expect(open.signature).not.toBe(before.signature);expect(open.handles.some(h=>before.handles.includes(h))).toBe(false);expect(open.placement.position).toEqual(before.placement.position);expect(open.ref).toEqual(before.ref);expect(open.meshes).toBeGreaterThan(0);expect(open.reused).toBeGreaterThan(0);expect(open.ledger.tracked).toHaveLength(1);
 expect(open.neighbor.some(h=>before.neighbor.includes(h))).toBe(true);
 expect(open.heights.some((h:any,i:number)=>h&&before.heights[i]&&Math.abs(h.y-before.heights[i]!.y)>.1)).toBe(true);
 // Restore via the original failure path, then re-open and fill via the original success path.
 await executeDeconSwap(page,1402873);await waitForModel(page,before.ref,'hubhole1_sfse');
 const restored=(await snapshot(page,before.ref))!;expect(restored.signature).toBe(before.signature);expect(restored.ledger.tracked).toEqual([]);
 await executeDeconSwap(page,1384334);await waitForModel(page,before.ref,'hubhole2_sfse');
 await executeDeconSwap(page,1402940);await waitForModel(page,before.ref,'hubhole4_sfse');
 const filled=(await snapshot(page,before.ref))!;expect(filled.signature).not.toBe(open.signature);expect(filled.ledger.tracked[0]).toMatchObject({original:'hubhole1_sfse',current:'hubhole4_sfse'});
 expect(filled.heights.some((h:any,i:number)=>h&&open.heights[i]&&Math.abs(h.y-open.heights[i]!.y)>.1)).toBe(true);
 await page.evaluate(()=>(window as any).__game.missionForProfiling().runtime.world.setPedCoordinates(1,2490,-1668,14));
 await page.waitForFunction(()=>!(window as any).__game.terrainForProfiling().parts.some((p:any)=>/^hubhole[124]_sfse$/i.test(p.name)),undefined,{timeout:90000});
 await page.evaluate(()=>(window as any).__game.missionForProfiling().runtime.world.setPedCoordinates(1,-2073,250,38));
 await waitForModel(page,before.ref,'hubhole4_sfse');
 const returned=(await snapshot(page,before.ref))!;expect(returned.ref).toEqual(before.ref);expect(returned.signature).toBe(filled.signature);expect(returned.meshes).toBeGreaterThan(0);
 const scriptState=()=>page.evaluate(()=>{const m=(window as any).__game.missionForProfiling();return {skipped:m.snapshot().skipped,gaveUp:m.snapshot().gaveUp};});
 expect(await scriptState()).toEqual({skipped:[],gaveUp:[]});

 await page.evaluate(()=>(window as any).__game.missionForProfiling().runtime.world.setPedCoordinates(1,2490,-1668,14));
 await page.waitForFunction(()=>{const g=(window as any).__game,s=g.state();return Math.abs(s.player.position.x-2490)<10&&s.player.grounded&&!s.terrainHold&&g.groundAt(2495.33,1690.75,16)!==null;},undefined,{timeout:90000});
 await page.evaluate(()=>{const g=(window as any).__game,floor=g.groundAt(2495.33,1690.75,16);if(floor===null)throw new Error('The house entrance has not streamed.');g.placePlayer(2495.33,floor,1690.75);});
 const inside=()=>page.waitForFunction(()=>{const s=(window as any).__game?.state();return s?.lighting.area===3&&!s.entryExits.loading&&s.player.grounded&&!s.terrainHold&&s.fadeAlpha===0;},undefined,{timeout:90000});
 await inside();
 await page.evaluate(async()=>{
  const path='/src/assets/scmSavePoints.ts',{readInitialSavePoints}=await import(path);
  const bytes=new Uint8Array(await(await fetch('/play/world/files/scripts/main.scm')).arrayBuffer());
  const [x,y,z]=readInitialSavePoints(bytes).find((p:any)=>p.slot===0).pickup;
  const g=(window as any).__game,floor=g.groundAt(x,-y,z+1);
  if(floor===null)throw new Error('No supporting floor under the original save disc.');
  g.missionForProfiling().runtime.world.setPedCoordinatesNoOffset(1,x,y,floor);
 });
 await page.getByRole('dialog',{name:'Save game'}).getByRole('button',{name:'Save checkpoint'}).click({timeout:15000});
 await expect(page.locator('.prompt')).toContainText('Game saved.',{timeout:15000});
 const saved=await page.evaluate(()=>JSON.parse(localStorage.getItem('web-gta.progress.v1')!));
 expect(saved.savedLocation.area).toBe(3);
 expect(saved.buildingSwaps).toEqual({datasetIdentity:expect.stringMatching(/^static-world:/),rows:[[before.ref.sourceName.toLowerCase(),before.ref.index,'hubhole1_sfse','hubhole4_sfse']]});

 await page.reload();await page.getByRole('button',{name:'Explore San Andreas',exact:true}).click({timeout:120000});await inside();
 await page.evaluate(()=>{
  const mission=(window as any).__game.missionForProfiling();
  mission.runtime.game.currentArea=0;
  mission.adapterRef.setPedAreaVisible(1,0);
  mission.adapterRef.setPedCoordinates(1,-2073,250,38);
 });
 await page.waitForFunction(ref=>(window as any).__game.terrainForProfiling()?.parts.some((part:any)=>part.sourceRefs?.some((row:any)=>row.sourceName===ref.sourceName&&row.format===ref.format&&row.index===ref.index)),before.ref,{timeout:90000});
 const reloaded=(await snapshot(page,before.ref))!;
 const surfaceProfile=(value:typeof filled)=>value.heights.map((hit:any)=>hit&&{y:hit.y,model:hit.model,material:hit.material});
 expect(reloaded.name).toBe('hubhole4_sfse');expect(reloaded.signature).toBe(filled.signature);expect(surfaceProfile(reloaded)).toEqual(surfaceProfile(filled));
 expect(reloaded.ledger.tracked).toEqual(filled.ledger.tracked);
 expect(await scriptState()).toEqual({skipped:[],gaveUp:[]});

 // Keep the real safehouse checkpoint ledger and stage an outdoor checkpoint beside the swapped building.
 await page.evaluate(()=>{
  const key='web-gta.progress.v1',save=JSON.parse(localStorage.getItem(key)!);
  save.savedLocation={...save.savedLocation,x:-2073,y:250,z:38,area:0,enexStack:[]};
  localStorage.setItem(key,JSON.stringify(save));
 });
 await page.addInitScript(ref=>{
  const w=window as any;
  const capture=()=>{
   const scene=w.__game?.terrainForProfiling();
   const first=scene?.parts.find((part:any)=>part.sourceRefs?.some((row:any)=>row.sourceName===ref.sourceName&&row.format===ref.format&&row.index===ref.index));
   if(first)w.firstCheckpointBuilding=first.name;
   else requestAnimationFrame(capture);
  };
  requestAnimationFrame(capture);
 },before.ref);
 await page.reload();await page.getByRole('button',{name:'Explore San Andreas',exact:true}).click({timeout:120000});
 await page.waitForFunction(()=>(window as any).firstCheckpointBuilding!==undefined,undefined,{timeout:90000});
 expect(await page.evaluate(()=>(window as any).firstCheckpointBuilding)).toBe('hubhole4_sfse');
 const first=(await snapshot(page,before.ref))!;
 expect(first.signature).toBe(filled.signature);expect(surfaceProfile(first)).toEqual(surfaceProfile(filled));
 expect(errors).toEqual([]);
});
