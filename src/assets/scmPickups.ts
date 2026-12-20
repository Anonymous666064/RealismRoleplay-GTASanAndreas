import {requireAsset} from './binary';
import {nativePickupCoordinate} from './nativePickupPosition';
import {readScmHeader,decodeScmInstruction,decodeScmInstructions,type ScmInstruction,type ScmParameter} from './scm';
import type {IdeAssociation} from './ide';
import {PICKUP_TYPE,assetRevenueKey,pickupCategory,type ScmPickup} from './pickupTypes';
export {INTERIOR_HEIGHT,PICKUP_TYPE,pickupCategory,type PickupCategory,type ScmPickup} from './pickupTypes';
/** Operand layouts; commands without a model operand imply their model and pickup type (handlers not reversed). */
const LAYOUT:Record<string,{fields:readonly string[];model?:string;type?:number}>={
 CREATE_PICKUP:{fields:['model','type','x','y','z']},
 CREATE_PICKUP_WITH_AMMO:{fields:['model','type','ammo','x','y','z']},
 CREATE_PROTECTION_PICKUP:{fields:['x','y','z','revenueLimit','revenueRate'],model:'bigdollar',type:PICKUP_TYPE.assetRevenue},
 CREATE_LOCKED_PROPERTY_PICKUP:{fields:['x','y','z','text'],model:'property_locked',type:PICKUP_TYPE.propertyLocked},
 CREATE_FORSALE_PROPERTY_PICKUP:{fields:['x','y','z','price','text'],model:'property_fsale',type:PICKUP_TYPE.propertyForSale},
 CREATE_SNAPSHOT_PICKUP:{fields:['x','y','z'],model:'camerapickup',type:PICKUP_TYPE.snapshot},
 CREATE_HORSESHOE_PICKUP:{fields:['x','y','z'],model:'cj_horse_Shoe',type:PICKUP_TYPE.once},
 CREATE_OYSTER_PICKUP:{fields:['x','y','z'],model:'CJ_OYSTER',type:PICKUP_TYPE.once},
};
/** Map a saved revenue site back to the handle variable named by the loaded script. The authored commands use
 * literal float points; scan just those signatures so platform-specific opcodes elsewhere do not affect restoration. */
export function readProtectionPickupGlobals(bytes:Uint8Array){
 const {entry,chunks}=readScmHeader(bytes),globalsEnd=chunks[0].end;
 const sites=new Map<string,number|null>();
 for(let at=bytes.indexOf(0xa6,entry);at!==-1;at=bytes.indexOf(0xa6,at+1)){
  if(bytes[at+1]!==4||bytes[at+2]!==6||bytes[at+7]!==6||bytes[at+12]!==6)continue;
  let command:ScmInstruction;
  try{command=decodeScmInstruction(bytes,at);}catch{continue;}
  const [x,y,z,,,output]=command.parameters;
  if(command.name!=='CREATE_PROTECTION_PICKUP'||output?.type!==2||typeof output.value!=='number')continue;
  const offset=output.value;
  if(offset<8||offset%4!==0||offset+4>globalsEnd||typeof x.value!=='number'||typeof y.value!=='number'||typeof z.value!=='number'||
     !Number.isFinite(x.value)||!Number.isFinite(y.value)||!Number.isFinite(z.value))continue;
  const key=assetRevenueKey([x.value,y.value,z.value]),known=sites.get(key);
  sites.set(key,known===undefined||known===offset?offset:null);
 }
 return sites;
}
/** New-game pickups: MAIN's initialization block up to its first START_NEW_SCRIPT, then the INITIAL and INITIL2 missions.
 * Instructions are read in order with straight-line literal global writes resolved; no branches run. */
export function readInitialPickups(bytes:Uint8Array,definitions:readonly IdeAssociation[]){
 const header=readScmHeader(bytes),byId=new Map(definitions.map(d=>[d.id,d])),byName=new Map(definitions.map(d=>[d.model.toLowerCase(),d]));
 const main=decodeScmInstructions(bytes,header.entry,header.mainSize),fanOut=main.findIndex(i=>i.name==='START_NEW_SCRIPT');
 requireAsset(fanOut>0,'Missing MAIN script fan-out.');
 const sections:{name:string;code:ScmInstruction[]}[]=[{name:'MAIN',code:main.slice(0,fanOut)}];
 for(const index of [0,1]){const mission=header.missions[index];requireAsset(mission,`Missing initialization mission ${index}.`);const code=decodeScmInstructions(bytes,mission.start,mission.end);const name=code[0]?.name==='SCRIPT_NAME'?String(code[0].parameters[0]?.value):'';requireAsset(name===(index?'INITIL2':'INITIAL'),'Unexpected initialization mission name.');sections.push({name,code});}
 const globals=new Map<number,number>(),pickups=new Map<string,ScmPickup>(),skipped:{section:string;offset:number;command:string;reason:string}[]=[];
 // MAIN launches INITIAL before its own property pickups, so a global read before any straight-line write
 // falls back to its single literal value across the three initialization sections.
 const writes=new Map<number,Set<number>>();
 for(const {code} of sections)for(const i of code)if((i.name==='SET_VAR_INT'||i.name==='SET_VAR_FLOAT')&&i.parameters[0]?.type===2&&[1,4,5,6].includes(i.parameters[1]?.type??0)){const key=i.parameters[0].value as number;if(!writes.has(key))writes.set(key,new Set());writes.get(key)!.add(i.parameters[1].value as number);}
 const unique=(key:number)=>{const values=writes.get(key);return values?.size===1?[...values][0]:undefined;};
 const literal=(p:ScmParameter|undefined)=>p&&[1,4,5,6].includes(p.type)&&typeof p.value==='number'?p.value:p?.type===2&&typeof p.value==='number'?globals.get(p.value)??unique(p.value):undefined;
 for(const {name,code} of sections)for(const instruction of code){
  if((instruction.name==='SET_VAR_INT'||instruction.name==='SET_VAR_FLOAT')&&instruction.parameters[0]?.type===2){const value=literal(instruction.parameters[1]);if(value!==undefined)globals.set(instruction.parameters[0].value as number,value);else globals.delete(instruction.parameters[0].value as number);continue;}
  const layout=LAYOUT[instruction.name];if(!layout)continue;
  const skip=(reason:string)=>{skipped.push({section:name,offset:instruction.offset,command:instruction.name,reason});};
  const field=(key:string)=>instruction.parameters[layout.fields.indexOf(key)];
  const x=literal(field('x')),y=literal(field('y')),z=literal(field('z'));if(x===undefined||y===undefined||z===undefined){skip('unresolved position');continue;}
  let definition:IdeAssociation|undefined;
  if(layout.model)definition=byName.get(layout.model.toLowerCase());
  else{const model=literal(field('model'));if(model===undefined){skip('unresolved model');continue;}definition=model<0?byName.get((header.objectNames[-model]??'').toLowerCase()):byId.get(model);}
  if(!definition){skip('unknown model');continue;}
  const type=layout.type??literal(field('type'));if(type===undefined){skip('unresolved type');continue;}
  const category=pickupCategory(definition);
  const sourcePosition=[Math.fround(x),Math.fround(y),Math.fround(z)],id=`${definition.id}:${sourcePosition.map(v=>v.toFixed(1)).join(',')}`;
  const position=sourcePosition.map(nativePickupCoordinate) as [number,number,number];
  const text=field('text'),record:ScmPickup={id,command:instruction.name,section:name,offset:instruction.offset,modelId:definition.id,model:definition.model,dictionary:definition.dictionary,type,category,ammo:literal(field('ammo'))??0,position};
  const price=literal(field('price')),revenueLimit=literal(field('revenueLimit')),revenueRate=literal(field('revenueRate'));
  if(price!==undefined)record.price=price;if(typeof text?.value==='string')record.text=text.value;if(revenueLimit!==undefined)record.revenueLimit=revenueLimit;if(revenueRate!==undefined)record.revenueRate=revenueRate;
  // Several code paths create the same placement; the later one replaces the earlier handle.
  pickups.set(id,record);
 }
 return {pickups:[...pickups.values()],skipped};
}
