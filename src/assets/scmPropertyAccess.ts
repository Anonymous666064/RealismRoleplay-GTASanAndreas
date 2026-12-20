import {requireAsset} from './binary';
import {decodeScmInstruction,decodeScmInstructions,readScmHeader,type ScmParameter} from './scm';
import {propertyKey} from './pickupTypes';
import type {ScmEntryExitSwitch} from './scmEntryExits';

export interface ScmPropertyAccess {
 key:string;
 entrances:ScmEntryExitSwitch[];
 garages:string[];
 followUp?:{offset:number;name:string};
 offer?:{offset:number;name:string;progressGlobal?:number};
}
const SCRIPT_NAME_LOW_BYTE=0xa4;
const BUY_SIGNATURE=[0x03,0x09,0x42,0x55,0x59]; // Opcode high byte, short string operand, and "BUY".

/** BUYPRO1 has one switch branch per property. Read the persistent access effects using the coordinates
 * INITIAL assigns. This leaves the purchase camera, payment and one-shot mission effects to the live script. */
export function readPropertyAccess(bytes:Uint8Array):ScmPropertyAccess[]{
 const {entry,mainSize,missions}=readScmHeader(bytes),initial=missions[0];
 const purchase=missions.find(m=>decodeScmInstruction(bytes,m.start,m.end).parameters[0]?.value==='BUYPRO1');
 if(!initial||!purchase)return [];
 const setup=decodeScmInstructions(bytes,initial.start,initial.end),globals=new Map<number,number>();
 for(const op of setup){
  if(op.name!=='SET_VAR_FLOAT')continue;
  const [target,value]=op.parameters;
  if(target.type===2&&typeof target.value==='number'&&value.type===6&&typeof value.value==='number')globals.set(target.value,value.value);
 }
 const locked=setup.filter(op=>op.name==='CREATE_LOCKED_PROPERTY_PICKUP');
 const code=decodeScmInstructions(bytes,purchase.start,purchase.end),first=code.find(op=>op.name==='SWITCH_START');
 requireAsset(first,'Missing purchase branches.');
 const operands=[...first.parameters.slice(4),...code.filter(op=>op.name==='SWITCH_CONTINUED').flatMap(op=>op.parameters)];
 const count=first.parameters[1].value,finish=first.parameters[3].value;
 requireAsset(typeof count==='number'&&Number.isInteger(count)&&count>0&&count*2<=operands.length&&typeof finish==='number'&&finish<0,'Invalid purchase switch.');
 const literal=(p:ScmParameter|undefined)=>typeof p?.value!=='number'?undefined:p.type===2?globals.get(p.value):p.value;
 const branches:{slot:number;offset:number}[]=[];
 for(let i=0;i<count;i++){
  const slot=operands[2*i]?.value,target=operands[2*i+1]?.value;
  requireAsset(typeof slot==='number'&&slot>=0&&typeof target==='number'&&target<0,'Invalid purchase branch.');
  branches.push({slot,offset:purchase.start-target});
 }
 branches.sort((a,b)=>a.offset-b.offset);
 const byOffset=new Map(code.map((op,index)=>[op.offset,index]));
 const properties=branches.map(({slot,offset},i)=>{
  const end=branches[i+1]?.offset??purchase.start-finish;
  const startIndex=byOffset.get(offset),endIndex=byOffset.get(end);
  requireAsset(startIndex!==undefined&&endIndex!==undefined&&startIndex<endIndex,'Invalid purchase branch range.');
  const branch=code.slice(startIndex,endIndex);
  const closest=branch.find(op=>op.name==='SET_CLOSEST_ENTRY_EXIT_FLAG');
  const position=closest??locked[slot];
  const x=position&&literal(position.parameters[0]),y=position&&literal(position.parameters[1]);
  requireAsset(x!==undefined&&y!==undefined,'Missing purchase position.');
  const access:ScmPropertyAccess={key:propertyKey(x,y),entrances:[],garages:[]};
  if(closest){
   const radius=literal(closest.parameters[2]),flag=literal(closest.parameters[3]),on=literal(closest.parameters[4]);
   requireAsset(radius!==undefined&&flag!==undefined&&on!==undefined,'Invalid purchase entrance.');
   access.entrances.push({kind:'closest',x,y,radius,flag,on:on!==0});
  }
  for(const op of branch){
   const [a,b]=op.parameters;
   if(op.name==='SWITCH_ENTRY_EXIT'&&typeof a.value==='string')access.entrances.push({kind:'switch',name:a.value,on:literal(b)!==0});
   if(op.name==='ACTIVATE_GARAGE'&&typeof a.value==='string')access.garages.push(a.value);
   if(op.name==='START_NEW_SCRIPT'&&typeof a.value==='number'&&a.value>=0&&a.value<purchase.start){
    const entry=decodeScmInstruction(bytes,a.value),name=entry.parameters[0]?.value;
    if(entry.name==='SCRIPT_NAME'&&typeof name==='string')access.followUp={offset:a.value,name};
   }
  }
  return access;
 });

 // The three one-off BUY threads start with SCRIPT_NAME, price, old pickup removal, then the sale.
 // The named entry points have the same encoding in desktop and mobile MAIN.
 const bySite=new Map(properties.map(property=>[property.key,property]));
 for(let at=bytes.indexOf(SCRIPT_NAME_LOW_BYTE,entry);at>=0&&at+11<=mainSize;at=bytes.indexOf(SCRIPT_NAME_LOW_BYTE,at+1)){
  if(!BUY_SIGNATURE.every((byte,i)=>bytes[at+i+1]===byte)||bytes[at+6]<0x31||bytes[at+6]>0x33||bytes[at+7]!==0)continue;
  const named=decodeScmInstruction(bytes,at,mainSize),name=named.parameters[0].value;
  if(typeof name!=='string')continue;
  const price=decodeScmInstruction(bytes,named.end,mainSize);
  const oldPickup=decodeScmInstruction(bytes,price.end,mainSize);
  const sale=decodeScmInstruction(bytes,oldPickup.end,mainSize);
  if(price.name!=='SET_VAR_INT'||oldPickup.name!=='REMOVE_PICKUP'||sale.name!=='CREATE_FORSALE_PROPERTY_PICKUP')continue;
  const x=literal(sale.parameters[0]),y=literal(sale.parameters[1]);
  const property=x!==undefined&&y!==undefined?bySite.get(propertyKey(x,y)):undefined;
  if(property)property.offer={offset:at,name};
 }

 // DESERT4 advances the counter the flying school uses before offering the airstrip.
 const airstrip=missions.find(m=>decodeScmInstruction(bytes,m.start,m.end).parameters[0]?.value==='DESERT4');
 if(airstrip){
  const code=decodeScmInstructions(bytes,airstrip.start,airstrip.end);
  const pass=code.findIndex(op=>op.name==='REGISTER_MISSION_PASSED');
  const increment=code[pass-1],target=increment?.parameters[0];
  const offer=properties.find(p=>p.offer&&code.some(op=>op.name==='START_NEW_SCRIPT'&&op.parameters[0].value===p.offer!.offset))?.offer;
  if(offer&&increment?.name==='ADD_VAL_TO_INT_VAR'&&target?.type===2&&typeof target.value==='number')offer.progressGlobal=target.value;
 }
 return properties;
}
