import type {NativeCarFrames} from './nativeCarFrames';
import {requireAsset} from '../assets/binary';
import {NATIVE_CAR_WHEELS,type CarWheel} from '../simulation/nativeDriveContacts';
/** Apply native-local Z positions to resolved frame identities. Preserve each
 * dummy's authored basis and X/Y; dynamic wheel animation is a separate stage. */
export function applyNativeWheelRestPose({root,wheels}:NativeCarFrames,positions:Record<CarWheel,number>){
 for(const wheel of NATIVE_CAR_WHEELS)
  requireAsset(Number.isFinite(positions[wheel])&&Math.abs(positions[wheel])<=1e7,'Invalid initial wheel position.');
 for(const wheel of NATIVE_CAR_WHEELS){
  const frame=wheels[wheel];
  frame.matrix.elements[14]=positions[wheel];
  frame.matrixWorldNeedsUpdate=true;
 }
 root.updateMatrixWorld(true);
}
