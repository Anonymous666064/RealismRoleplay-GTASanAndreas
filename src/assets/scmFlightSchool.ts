import {decodeScmInstruction,readScmHeader,type ScmInstruction,type ScmParameter} from './scm';
import {FLIGHT_SCHOOL_LESSON_COUNT as LESSON_COUNT} from './flightSchoolProgress';
import {PICKUP_TYPE} from './pickupTypes';

export {parseFlightSchoolProgress,readFlightSchoolProgress,writeFlightSchoolProgress,type FlightSchoolProgress} from './flightSchoolProgress';

const WORD_BYTES=Int32Array.BYTES_PER_ELEMENT;
const DEFAULT_PROGRESS=[...Array<number>(LESSON_COUNT).fill(0),1,1,0,0];

interface ContactMarker {
 position:[number,number,number];
 sprite:number;
 handle:number;
 shortRange:boolean;
}

interface DesertCompletion {
 completedStat:number;
 jetpack:{model:number;type:number;position:{x:number;y:number;z:number}};
 revenue:{position:{x:number;y:number;z:number};amount:number;amountGlobal:number;handleGlobal:number};
}

export interface FlightSchoolGraduation {
 completedGlobal:number;
 completedStat:number;
 stageGlobal:number;
 firstStage:number;
 finalStage:number;
 storyThread:number;
 schoolMarker:ContactMarker;
 storyMarker:ContactMarker;
 lastContact?:{stage:number;unlockedGlobal:number;phoneThread:number};
 completion?:DesertCompletion;
}

export interface FlightSchoolLayout {scoreBase:number;graduation?:FlightSchoolGraduation}

const globalAddress=(p:ScmParameter|undefined)=>p?.type===2&&typeof p.value==='number'?p.value:undefined;
const literalNumber=(p:ScmParameter|undefined)=>p&&[1,4,5,6].includes(p.type)&&typeof p.value==='number'?p.value:undefined;

/** These opcodes take an eight-byte text label. Their labels let us read
 * the shared graduation code without decoding the platform-specific input commands in the middle of DESERT5. */
function findNamedInstruction(bytes:Uint8Array,start:number,end:number,opcode:number,name:string){
 // The script reader stops at the first NUL. Some packed names retain unrelated bytes after it.
 const label=Array.from(name.length<8?name+'\0':name,char=>char.charCodeAt(0));
 const lowByte=opcode&0xff;
 for(let at=bytes.indexOf(lowByte,start);at>=0&&at+11<=end;at=bytes.indexOf(lowByte,at+1)){
  if(bytes[at+1]===(opcode>>8)&&bytes[at+2]===9&&label.every((byte,i)=>bytes[at+3+i]===byte))return at;
 }
 return undefined;
}

function readContactMarker(op:ScmInstruction):ContactMarker|undefined {
 const [x,y,z,sprite,handle]=op.parameters.map(globalAddress);
 if(x===undefined||y===undefined||z===undefined||sprite===undefined||handle===undefined)return undefined;
 return {position:[x,y,z],sprite,handle,shortRange:op.name==='ADD_SHORT_RANGE_SPRITE_BLIP_FOR_CONTACT_POINT'};
}

/** The predecessor phone script replaces MOB_VEG with a fresh thread at its regular entry point. */
function readDesertPhoneThread(bytes:Uint8Array,entry:number,mainSize:number){
 const replace=findNamedInstruction(bytes,entry,mainSize,0x0459,'MOB_VEG');
 if(replace===undefined)return undefined;
 const launch=decodeScmInstruction(bytes,decodeScmInstruction(bytes,replace,mainSize).end,mainSize);
 const target=launch.parameters[0]?.value;
 if(launch.name!=='START_NEW_SCRIPT'||typeof target!=='number'||target<entry||target>=mainSize)return undefined;
 const initialise=decodeScmInstruction(bytes,target,mainSize);
 if(initialise.name!=='SET_DEATHARREST_STATE')return undefined;
 const name=decodeScmInstruction(bytes,initialise.end,mainSize);
 return name.name==='SCRIPT_NAME'&&name.parameters[0]?.value==='MOB_VEG'?target:undefined;
}

/** DES10's pass routine follows the failure return on both scripts, after their platform-specific gameplay opcodes. */
function readDesertCompletion(bytes:Uint8Array,missions:ReturnType<typeof readScmHeader>['missions'],stageGlobal:number):DesertCompletion|undefined{
 const name=findNamedInstruction(bytes,missions[0].start,bytes.length,0x03a4,'DES10');
 const mission=name===undefined?undefined:missions.find(({start,end})=>name>=start&&name<end);
 if(!mission)return undefined;
 const fail=findNamedInstruction(bytes,mission.start,mission.end,0x00ba,'M_FAIL');
 if(fail===undefined)return undefined;
 const instructionAfter=(op:ScmInstruction)=>decodeScmInstruction(bytes,op.end,mission.end);
 const failureReturn=instructionAfter(decodeScmInstruction(bytes,fail,mission.end));
 if(failureReturn.name!=='RETURN')return undefined;
 const amountWrite=instructionAfter(failureReturn),pack=instructionAfter(amountWrite),protection=instructionAfter(pack);
 if(amountWrite.name!=='SET_VAR_INT'||pack.name!=='CREATE_PICKUP'||protection.name!=='CREATE_PROTECTION_PICKUP')return undefined;
 const [model,type,x,y,z]=pack.parameters.map(literalNumber),amount=literalNumber(amountWrite.parameters[1]);
 const [revenueX,revenueY,revenueZ]=protection.parameters.map(literalNumber);
 const amountGlobal=globalAddress(amountWrite.parameters[0]),handleGlobal=globalAddress(protection.parameters[5]);
 if(model===undefined||type!==PICKUP_TYPE.onStreetSlow||x===undefined||y===undefined||z===undefined||
    amount===undefined||amountGlobal===undefined||handleGlobal===undefined||revenueX===undefined||revenueY===undefined||revenueZ===undefined||
    globalAddress(protection.parameters[3])!==amountGlobal||globalAddress(protection.parameters[4])!==amountGlobal)return undefined;
 let completedStat:number|undefined,advancesStory=false,registersPass=false;
 for(let at=protection.end;at<mission.end;){
  const op=decodeScmInstruction(bytes,at,mission.end);at=op.end;
  if(op.name==='RETURN')break;
  if(op.name==='SET_INT_STAT'&&literalNumber(op.parameters[1])===1)completedStat=literalNumber(op.parameters[0]);
  if(op.name==='ADD_VAL_TO_INT_VAR'&&globalAddress(op.parameters[0])===stageGlobal&&literalNumber(op.parameters[1])===1)advancesStory=true;
  if(op.name==='REGISTER_MISSION_PASSED'&&op.parameters[0].value==='DESER10')registersPass=true;
 }
 if(completedStat===undefined||!advancesStory||!registersPass)return undefined;
 return {completedStat,jetpack:{model,type,position:{x,y,z}},
  revenue:{position:{x:revenueX,y:revenueY,z:revenueZ},amount,amountGlobal,handleGlobal}};
}

function readGraduation(bytes:Uint8Array,school:{start:number;end:number},entry:number,mainSize:number,completedGlobal:number):FlightSchoolGraduation|undefined {
 const pass=findNamedInstruction(bytes,school.start,school.end,0x0318,'DESERT5');
 const storyThread=findNamedInstruction(bytes,entry,mainSize,0x03a4,'DESERT');
 if(pass===undefined||storyThread===undefined)return undefined;
 const markers:ContactMarker[]=[];
 let completedStat:number|undefined,stageGlobal:number|undefined;
 for(let at=pass;at<school.end;){
  const op=decodeScmInstruction(bytes,at,school.end);at=op.end;
  if(op.name==='RETURN')break;
  if(op.name==='SET_INT_STAT'&&typeof op.parameters[0].value==='number'&&op.parameters[1].value===1)completedStat=op.parameters[0].value;
  if(op.name==='ADD_VAL_TO_INT_VAR'&&op.parameters[1].value===1)stageGlobal=globalAddress(op.parameters[0]);
  if(op.name==='ADD_SHORT_RANGE_SPRITE_BLIP_FOR_CONTACT_POINT'||op.name==='ADD_SPRITE_BLIP_FOR_CONTACT_POINT'){
   const marker=readContactMarker(op);if(marker)markers.push(marker);
  }
 }
 const [schoolMarker,storyMarker]=markers;
 if(completedStat===undefined||stageGlobal===undefined||markers.length!==2||!schoolMarker.shortRange||storyMarker.shortRange)return undefined;
 let checksGraduation=false,firstStage:number|undefined,finalStage:number|undefined,unlockedGlobal:number|undefined;
 for(let at=storyThread;at<mainSize;){
  const op=decodeScmInstruction(bytes,at,mainSize);at=op.end;
  if(op.offset!==storyThread&&op.name==='SCRIPT_NAME')break;
  if(op.opcode!==0x0038)continue;
  const address=globalAddress(op.parameters[0]),value=op.parameters[1].value;
  if(address===completedGlobal&&value===1)checksGraduation=true;
  if(address!==stageGlobal||typeof value!=='number')continue;
  if(finalStage===undefined)finalStage=value; // DESERT retires when the branch is complete.
  if(firstStage===undefined&&checksGraduation)firstStage=value;
  // Green Goo's stage check is paired with the flag set when the Truth's call is answered.
  if(value===finalStage-1){
   const gate=decodeScmInstruction(bytes,op.end,mainSize);
   if(gate.opcode===0x0038&&gate.parameters[1]?.value===1)unlockedGlobal=globalAddress(gate.parameters[0]);
  }
 }
 if(firstStage===undefined||finalStage===undefined||firstStage<1||firstStage>=finalStage||finalStage>32)return undefined;
 const phoneThread=unlockedGlobal===undefined?undefined:readDesertPhoneThread(bytes,entry,mainSize);
 const lastContact=phoneThread===undefined||unlockedGlobal===undefined?undefined:{stage:finalStage-1,unlockedGlobal,phoneThread};
 return {completedGlobal,completedStat,stageGlobal,firstStage,finalStage,storyThread,schoolMarker,storyMarker,...(lastContact?{lastContact}:{})};
}

/** DESERT5 checks the introduction flag after setting up its training display. That flag sits after the ten
 * best scores and the two lesson selectors in INITIAL's contiguous block. Mobile SCM uses another base address. */
export function readFlightSchoolLayout(bytes:Uint8Array):FlightSchoolLayout|undefined {
 const {missions,chunks,entry,mainSize}=readScmHeader(bytes),initial=missions[0];
 const school=missions.find(m=>{
  const op=decodeScmInstruction(bytes,m.start,m.end);
  return op.name==='SCRIPT_NAME'&&op.parameters[0]?.value==='DESERT5';
 });
 if(!initial||!school)return undefined;
 let displayReady=false,introduced:number|undefined,completed:number|undefined;
 for(let offset=school.start;offset<school.end;){
  const op=decodeScmInstruction(bytes,offset,school.end);offset=op.end;
  if(op.name==='SET_ALWAYS_DRAW_3D_MARKERS')displayReady=true;
  // A player who already graduated can replay exercises without registering a new mission attempt.
  if(!displayReady&&op.opcode===0x8038&&op.parameters[1].value===1){
   const skip=decodeScmInstruction(bytes,op.end,school.end);
   if(skip.name==='GOTO_IF_FALSE'&&decodeScmInstruction(bytes,skip.end,school.end).name==='REGISTER_MISSION_GIVEN')completed=globalAddress(op.parameters[0]);
  }
  if(!displayReady||op.name!=='IS_INT_VAR_EQUAL_TO_NUMBER')continue;
  const [target,value]=op.parameters;
  if(target.type===2&&typeof target.value==='number'&&value.value===0)introduced=target.value;
  break;
 }
 if(introduced===undefined)return undefined;
 const base=introduced-(LESSON_COUNT+2)*WORD_BYTES;
 if(base<8||base+DEFAULT_PROGRESS.length*WORD_BYTES>chunks[0].end)return undefined;
 for(let offset=initial.start;offset<initial.end;){
  const op=decodeScmInstruction(bytes,offset,initial.end);offset=op.end;
  if(op.name!=='SET_VAR_INT'||op.parameters[0].type!==2||op.parameters[0].value!==base)continue;
  const matches=DEFAULT_PROGRESS.every((value,i)=>{
   const field=i===0?op:decodeScmInstruction(bytes,offset,initial.end);offset=field.end;
   return field.name==='SET_VAR_INT'&&field.parameters[0].type===2&&field.parameters[0].value===base+i*WORD_BYTES&&field.parameters[1].value===value;
  });
  if(!matches)return undefined;
  const graduation=completed===undefined?undefined:readGraduation(bytes,school,entry,mainSize,completed);
  if(graduation?.lastContact){
   const completion=readDesertCompletion(bytes,missions,graduation.stageGlobal);
   if(completion)graduation.completion=completion;
  }
  return {scoreBase:base,graduation};
 }
 return undefined;
}
