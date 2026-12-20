type DealerZone={dealerStrength:number;gangStrength:readonly number[]};
/** CDarkel::RegisterKillByPlayer: a player kill of a ped type from PED_TYPE_DEALER up (dealer, medic, fireman,
 * criminal, bum, prostitute, special and mission peds; the reversed source marks the comparison "BUG?") calls
 * CPopCycle::PlayerKilledADealer. */
export function pedTypeAtLeastDealer(pedType:string|undefined){return !!pedType&&/^(DEALER|MEDIC|FIREMAN|CRIMINAL|BUM|PROSTITUTE|SPECIAL|MISSION\d*)$/i.test(pedType);}
/** CPopCycle::PlayerKilledADealer decrements the current population zone, never below zero. */
export function playerKilledADealer(info:Pick<DealerZone,'dealerStrength'>|undefined){
 if(!info)return;
 if(info.dealerStrength>0)info.dealerStrength--;
 return info.dealerStrength;
}
/** CPopCycle::UpdateDealerStrengths skips the minute boundary. Its raw 15-bit draw
 * is compared with a positive threshold below one at every strength from 0 through 14. */
export function updateDealerStrengths(infos:readonly DealerZone[]|undefined,hasMapZones:boolean,gangWarsActive:boolean,nowMs:number,previousMs:number,random:()=>number=Math.random){
 if(!infos||!hasMapZones||!gangWarsActive||Math.floor(nowMs/60000)!==Math.floor(previousMs/60000))return;
 for(const info of infos){
  if(info.dealerStrength>=15||!(info.gangStrength[0]>10||info.gangStrength[1]>10||info.gangStrength[2]>10))continue;
  if(Math.floor(random()*0x8000)===0)info.dealerStrength++;
 }
}
