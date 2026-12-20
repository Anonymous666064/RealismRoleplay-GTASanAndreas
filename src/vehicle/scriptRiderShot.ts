import {physicalCanBeDamaged,type PhysicalProofs} from '../combat/nativePhysicalProofs';
import {healthAfterFloat32,pedDamageFactor,spendPedArmourFloat32} from '../ped/damage';
import {bulletProofVestStops} from '../ped/bulletProofs';
import type {Pedestrian} from '../simulation/WorldPedestrians';

/** The damage-bearing part of a mission ped retained while its physical body is disabled in a vehicle. */
export interface ScriptRiderDamageState extends Pick<Pedestrian,'lastDamagedBy'|'lastWeaponDamage'> {
 health:number;armour?:number;defendMult?:number;invulnerable:boolean;proofs?:PhysicalProofs;bulletProofVest?:boolean;diedInSeat?:boolean;
}
/** GenerateDamageEvent accepts a corpse before AffectsPed; live occupants retain CPhysical's weapon proofs and
 * only-damaged-by-player gate. The host's existing seat task consumes diedInSeat after a fatal accepted hit. */
export function scriptRiderShot(rider:ScriptRiderDamageState,damage:number,weapon:number,byPlayer:boolean,onKill?:()=>void,
 response?:{forceDeath?:boolean;friendlyFire?:boolean;source?:Pedestrian['lastDamagedBy'];piece?:number}):'hit'|'killed'|undefined{
 if(rider.health<=0)return 'killed';
 if(rider.invulnerable&&!byPlayer||!physicalCanBeDamaged(rider.proofs,weapon)||bulletProofVestStops(rider,weapon,response?.piece))return undefined;
 let scaled=pedDamageFactor(damage,rider.defendMult??1);
 if(response?.friendlyFire&&weapon!==37&&weapon!==51)scaled=Math.min(Math.fround(scaled*Math.fround(.1)),12.5);
 const absorbed=spendPedArmourFloat32(scaled,rider.armour,weapon);rider.armour=absorbed.armour;
 rider.health=response?.forceDeath?0:healthAfterFloat32(rider.health,absorbed.damageHealth);
 if(response?.source)rider.lastDamagedBy=response.source;
 else if(byPlayer)rider.lastDamagedBy={player:true};
 if(absorbed.damageHealth>0||absorbed.damageArmour>0||response?.forceDeath)rider.lastWeaponDamage=weapon;
 if(rider.health>0)return 'hit';
 rider.diedInSeat=true;onKill?.();return 'killed';
}
