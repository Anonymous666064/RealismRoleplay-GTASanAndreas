/** Driver phases and timing shared with CarEntry. The live sequence depends
 * on door clearance, occupants and available clips, all checked in CarEntry. */
export type EntryPhase =
  | 'approach'
  | 'align'
  | 'locked'
  | 'open'
  | 'pullout'
  | 'getIn'
  | 'closeInside'
  | 'shuffle'
  | 'seated'
  | 'waitSlow'
  | 'getOut'
  | 'closeOutside'
  | 'jumpOut'
  | 'getUp'
  /** CTaskComplexCarSlowBeDraggedOut: a cop pulls the seated player out. */
  | 'draggedOut'
  /** CTaskSimpleCarGetOut from an upside-down car: CAR_crawloutRHS. */
  | 'crawlOut';

/** CCarEnterExit checks speed in units per frame. CTaskUtilityLineUpPedWithCar
 * removes the approach offset over 600 ms. Jump timings are in seconds. */
export const PLAYER_ENTER_SPEED_LIMIT = 0.2;
export const LINE_UP_SECONDS = 0.6;
export const JUMP_OUT_SET_OUT = 0.07;
export const JUMP_OUT_CARRY = 0.45;

/** The approach's stall clock (CTaskComplexEnterCar's walk to the door judged blocked after 1.2 s without progress): it
 * runs only with CJ on the ground. Off the ground (the press came mid-jump, a kerb, a fall) no progress can be made and
 * none is held against him, as a knockdown holds the approach without ending it. */
export function approachStall(stall: number, dt: number, grounded: boolean): number {
  return grounded ? stall + dt : stall;
}


/** CCarEnterExit::IsPlayerToQuitCarEnter. During the walk, compare the
 * camera-relative stick with the player's current heading. Opening the door
 * uses the direction into the car and accepts a deliberate turn immediately. */
export function steeringQuitsEntry(x:number,y:number,cameraYaw:number,heading:number,elapsedSeconds:number){
  if(elapsedSeconds<=.5||x*x+y*y<=.75*.75)return false;
  const relative=heading-cameraYaw;
  const forward=x*Math.sin(relative)-y*Math.cos(relative);
  const sideways=x*Math.cos(relative)+y*Math.sin(relative);
  // Exactly 45 degrees is still toward the vehicle. Allow for trig roundoff.
  return Math.abs(sideways)>forward+1e-12;
}
