import {DEFAULT_SPRINT_CAPACITY} from './nativePlayerSprint';

/** Checkpoints always start at the health granted by the save, including older
 * slots that only store the player's training stats. */
export function checkpointHealth(maxHealth:number){return Math.min(200,maxHealth);}

/** CGenericGameStorage::DoGameSpecificStuffBeforeSave (0x618F50): full health up to 200, six hours pass, the wanted level clears
 * and sprint energy is restored. Ropes, pickup objects and the gang war are not in the browser. */
export function nativeSaveEffects(state:{health:number;maxHealth:number;timeMinutes:number;sprintCapacity?:number}){
 return {health:checkpointHealth(state.maxHealth),timeMinutes:(Math.floor(state.timeMinutes)+6*60)%1440,passedMinutes:6*60,wanted:0,stamina:state.sprintCapacity??DEFAULT_SPRINT_CAPACITY};
}
