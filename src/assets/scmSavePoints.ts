import {requireAsset} from './binary';
import {readScmHeader,decodeScmInstructions} from './scm';
export {nativeSaveEffects} from '../simulation/nativeSaveEffects';
export interface ScmSavePoint {
 /** Stable save key: the PICKUPSAVE global slot. */
 id:string;slot:number;
 /** Native pickup position and where the player stands after saving. */
 pickup:[number,number,number];respawn:[number,number,number];heading:number;
}
const SLOT_COUNT=18,GLOBAL_BYTES=4,ARRAY_BYTES=SLOT_COUNT*GLOBAL_BYTES;
/** INITIAL creates the discs in slot order. The first disc's X operand anchors seven consecutive arrays for the
 * pickup position, respawn position and heading. The object index and base address vary by script build. */
function decodeSavePoints(bytes:Uint8Array,includeLocked:boolean){
 const header=readScmHeader(bytes),mission=header.missions[0];
 requireAsset(mission,'Missing initialization mission.');
 const code=decodeScmInstructions(bytes,mission.start,mission.end);
 requireAsset(code[0]?.name==='SCRIPT_NAME'&&code[0]?.parameters[0]?.value==='INITIAL','Unexpected initialization mission name.');
 const globals=new Map<number,number>(),initial=new Set<number>();
 let pickupBase:number|undefined;
 for(const instruction of code){
  if(instruction.name==='SET_VAR_INT'||instruction.name==='SET_VAR_FLOAT'){
   const [target,value]=instruction.parameters;
   if(target?.type===2&&typeof target.value==='number'&&typeof value?.value==='number'&&[1,4,5,6].includes(value.type))globals.set(target.value,value.value);
   continue;
  }
  if(instruction.name!=='CREATE_PICKUP')continue;
  const [model,,x,y,z]=instruction.parameters;
  if(typeof model?.value!=='number'||model.value>=0||header.objectNames[-model.value]?.toLowerCase()!=='pickupsave')continue;
  requireAsset(x?.type===2&&typeof x.value==='number','Missing save point X global.');
  const pickupX=x.value;
  pickupBase??=pickupX;
  const slot=(pickupX-pickupBase)/GLOBAL_BYTES;
  requireAsset(Number.isInteger(slot)&&slot>=0&&slot<SLOT_COUNT,'Unexpected save point global.');
  requireAsset(y?.type===2&&y.value===pickupX+ARRAY_BYTES&&z?.type===2&&z.value===pickupX+2*ARRAY_BYTES,'Save point globals are not consecutive.');
  requireAsset(!initial.has(slot),'Duplicate save point global.');
  initial.add(slot);
 }
 requireAsset(pickupBase!==undefined,'Missing save point arrays.');
 const base=pickupBase,points:ScmSavePoint[]=[];
 for(let slot=0;slot<SLOT_COUNT;slot++){
  if(!includeLocked&&!initial.has(slot))continue;
  const pickupX=base+slot*GLOBAL_BYTES;
  const read=(field:number)=>{
   const address=pickupX+field*ARRAY_BYTES,value=globals.get(address);
   requireAsset(value!==undefined&&Number.isFinite(value),`Save point global ${address/GLOBAL_BYTES} has no literal.`);
   return value!;
  };
  points.push({id:`save:${slot}`,slot,pickup:[read(0),read(1),read(2)],respawn:[read(3),read(4),read(5)],heading:read(6)});
 }
 return points;
}

/** Discs created at startup, before any story unlocks. */
export function readInitialSavePoints(bytes:Uint8Array){return decodeSavePoints(bytes,false);}

/** PSAVE1 adds five more discs as the story advances. INITIAL already
 * supplies their respawn coordinates. Only the running script creates pickups. */
export function readSavePoints(bytes:Uint8Array){return decodeSavePoints(bytes,true);}
