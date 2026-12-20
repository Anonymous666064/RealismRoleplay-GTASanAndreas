import type {ScmRuntime} from '../engine/ScmRuntime';
import {ZONE_GANG_COUNT} from '../engine/ScmZones';
import {assetRevenueKey} from '../assets/pickupTypes';
import {requireAsset} from '../assets/binary';

/** Territory becomes mutable after Doberman. Keep even zero-strength rows, since an
 * emptied district may have had an owner in INITIAL. Rows use map labels, never handles. */
export interface TerritoryCheckpoint {
 zones:[label:string,dealer:number,...gangs:number[]][];
 taken:number;lost:number;record:number;
 nextAttackMs?:number;
}
export function captureTerritory(runtime:ScmRuntime,nextAttackMs?:number):TerritoryCheckpoint{
 const {zones,stats}=runtime.game;
 return {
  zones:zones.all.map((info,i)=>[zones.labelAt(i),info.dealerStrength,...info.gangStrength]),
  taken:stats.get(234),lost:stats.get(235),record:stats.get(237),
  ...(nextAttackMs===undefined?{}:{nextAttackMs:Math.max(0,nextAttackMs)}),
 };
}
export function readTerritory(value:unknown):TerritoryCheckpoint|undefined{
 if(!value||typeof value!=='object')return;
 const {zones,taken,lost,record,nextAttackMs}=value as TerritoryCheckpoint;
 if(!Array.isArray(zones)||zones.length>380||
    ![taken,lost,record].every(n=>Number.isInteger(n)&&n>=0&&n<=0x7fffffff)||
    (nextAttackMs!==undefined&&(!Number.isFinite(nextAttackMs)||nextAttackMs<0||nextAttackMs>1620000)))return;
 const seen=new Set<string>(),rows:TerritoryCheckpoint['zones']=[];
 for(const row of zones){
  if(!Array.isArray(row)||row.length!==ZONE_GANG_COUNT+2)return;
  const [name,dealer,...gangs]=row;
  if(typeof name!=='string'||!/^[A-Z0-9_]{1,7}$/.test(name)||seen.has(name)||
     ![dealer,...gangs].every(n=>Number.isInteger(n)&&n>=0&&n<=255))return;
  seen.add(name);rows.push([name,dealer,...gangs]);
 }
 return {zones:rows,taken,lost,record,...(nextAttackMs===undefined?{}:{nextAttackMs})};
}

/** Apply after the initial story unlocks, which themselves write zone strengths.
 * Population and radar both hold references to the live zone records. */
export function restoreTerritory(runtime:ScmRuntime,saved:TerritoryCheckpoint,active:boolean){
 const {zones,stats}=runtime.game;
 for(const [label,dealer,...gangs] of saved.zones){
  const info=zones.all[zones.findZoneByLabel(label)];
  if(!info)continue;
  info.dealerStrength=dealer;
  for(let i=0;i<ZONE_GANG_COUNT;i++)info.gangStrength[i]=gangs[i];
 }
 stats.set(234,saved.taken);stats.set(235,saved.lost);stats.set(237,saved.record);
 runtime.world?.setGangWarsActive?.(active);
}

/** Progression restores the actual pickup before the story. TCASH needs its new
 * handle, including when another site previously used the same script global. */
export function restoreTerritoryIncome(runtime:ScmRuntime,active:boolean){
 const [create,start]=runtime.readMissionInstructions(21,685327,685361);
 const [x,y,z,limit,rate,output]=create.parameters,entry=start.parameters[0].value;
 requireAsset(create.name==='CREATE_PROTECTION_PICKUP'&&start.name==='START_NEW_SCRIPT'&&
  x.type===6&&y.type===6&&z.type===6&&rate.type===2&&output.type===2&&typeof entry==='number'&&
  typeof x.value==='number'&&typeof y.value==='number'&&typeof z.value==='number'&&typeof limit.value==='number'&&
  typeof rate.value==='number'&&typeof output.value==='number','Unexpected territory income instructions.');
 const key=assetRevenueKey([x.value,y.value,z.value]),pickups=runtime.game.pickups;
 const current=Array.from(pickups.protectionPickups()).find(({position:p})=>assetRevenueKey([p.x,p.y,p.z])===key);
 const g=new DataView(runtime.scriptSpace.buffer,runtime.scriptSpace.byteOffset,runtime.scriptSpace.byteLength);
 // The Green Sabre ends TCASH. A save made before its 20-second
 // wake-up can still contain the old site in the asset revenue pool.
 if(!active){
  if(current)pickups.remove(current.handle);
  g.setInt32(output.value,0,true);
  return;
 }
 const daily=current?.moneyPerDay??1;
 const handle=current?.handle??pickups.createProtectionPickup({x:x.value,y:y.value,z:z.value},limit.value,daily);
 g.setInt32(output.value,handle,true);g.setInt32(rate.value,daily,true);
 runtime.start(entry);
}
