import {requireAsset} from '../assets/binary';
import {scriptThingHandle} from './scriptThingHandle';
/* The decision makers a script loads, pinned gta-reversed ead3051. The command body is reversed in
 * `CharacterCommands.cpp` (`LoadCharDecisionMaker`), and so is the name table it goes through
 * (`CDecisionMakerTypesFileLoader::GetPedDMName` 0x600860 and `GetGrpDMName` 0x600880); the file reader that
 * fills a maker's decisions is reversed too. What is not is `CDecisionMakerTypes::AddDecisionMaker` (0x607050),
 * which still calls into the executable, so the slot it picks and the number it gives back are not known.
 *
 * That number is opaque to the script: it holds the handle and hands it to the commands that dress a ped or a
 * group with it. So the slots are allocated here, in the order the script asks, and wrapped in the same
 * script-thing handle every other table uses. The host reads the named decision files and chooses the active task. */
/** TOTAL_DECISION_MAKERS. */
export const TOTAL_DECISION_MAKERS=20;
/** eDecisionMakerType's built-in entries, which the script's own loads come after. */
export const COUNT_GAME_DECISION_MAKERS=10;
/** CDecisionMakerTypesFileLoader::GetPedDMName, in its own order. */
export const PED_DECISION_MAKER_NAMES=['m_empty.ped','m_norm.ped','m_tough.ped','m_weak.ped','m_steal.ped','MISSION.grp'] as const;
/** GetGrpDMName, which has the one entry. */
export const GROUP_DECISION_MAKER_NAMES=['MISSION.grp'] as const;
export interface ScmDecisionMaker {
 /** The slot, the type the script named and the file that type reads. */
 index:number;type:number;file:string;
 /** Whether the thread that loaded it uses mission cleanup, which decides whether it is freed with the mission. */
 forMission:boolean;
 group:boolean;referenceIndex:number;loaded:boolean;
 /** A copy's source: the default decision maker whose decisions it took (-1 for none). */
 copiedFrom?:number;
}
export class ScmDecisionMakers {
 private readonly slots:(ScmDecisionMaker|undefined)[]=Array(TOTAL_DECISION_MAKERS).fill(undefined);
 /** Each slot's reference index, which goes on counting as the slot is freed and taken again, so a handle to what it
  * held before names nothing rather than its new maker. */
 private readonly references:number[]=Array(TOTAL_DECISION_MAKERS).fill(1);
 /** The slot a handle names: its low half, as every script thing is addressed. */
 static indexOf(handle:number){return handle&0xffff;}
 private at(handle:number){
  const index=ScmDecisionMakers.indexOf(handle);
  requireAsset(Number.isInteger(index)&&index>=0&&index<TOTAL_DECISION_MAKERS,'Decision maker handle out of range.');
  return this.slots[index];
 }
 /** The name a type reads its decisions from; a type outside the table has none, and the command then loads
  * nothing, which is what the file reader's own warning path comes to. */
 static fileFor(type:number,group:boolean){
  const names=group?GROUP_DECISION_MAKER_NAMES:PED_DECISION_MAKER_NAMES;
  return type>=0&&type<names.length?names[type]:undefined;
 }
 /** LOAD_CHAR_DECISION_MAKER and its group twin: the first free slot after the built-in ones takes it. */
 load(type:number,forMission:boolean,group=false){
  requireAsset(Number.isInteger(type),'Invalid decision maker type.');
  const file=ScmDecisionMakers.fileFor(type,group);
  return this.allocate({type,file:file??'',forMission,group,loaded:file!==undefined});
 }
 /** COPY_CHAR_DECISION_MAKER: a new slot holding a copy of a default decision maker (a script handle whose low half
  * is the default's index, or -1 for none). CDecisionMakerTypes' copy is not in the reference; the new slot is
  * allocated as a load's is, and the host fills it with the source's decisions. */
 copy(source:number,forMission:boolean){
  requireAsset(Number.isInteger(source),'Invalid decision maker source.');
  const from=source===-1?-1:ScmDecisionMakers.indexOf(source);
  return {handle:this.allocate({type:-1,file:'',forMission,group:false,loaded:true,copiedFrom:from}),from};
 }
 /** COPY_SHARED_CHAR_DECISION_MAKER (unreversed in gta-reversed; the iOS handler, 0x100203cec): when the variable the
  * copy is to be stored in already names a live decision maker (GetActualScriptThingIndex, type 7), that one is
  * kept and nothing is copied; otherwise a new copy of the template is made, as COPY_CHAR_DECISION_MAKER's is. So a
  * copy is shared by whatever reads one variable. Every script that uses the command stores into a global of its own:
  * dealer.scm's brains all share $37812 until one frees it, while bouncer.scm and copsit.scm, which copy the same
  * template into different globals, each have their own, and one freeing its copy leaves the other's. */
 copyShared(source:number,forMission:boolean,current:number){
  requireAsset(Number.isInteger(source)&&Number.isInteger(current),'Invalid decision maker source.');
  if(this.actualIndex(current)!==-1)return {handle:current,from:-1,made:false};
  return {...this.copy(source,forMission),made:true};
 }
 /** CTheScripts::GetActualScriptThingIndex for a decision maker: the slot a handle names, or -1 when the reference
  * in its high half no longer matches the slot's (freed and reused). The game's own makers below
  * COUNT_GAME_DECISION_MAKERS are always there, under the reference CTheScripts starts every slot at (1, so 65536 +
  * n), the form every script names them in; a bare index (reference 0) names none. */
 actualIndex(handle:number){
  if(handle===-1)return -1;
  const index=ScmDecisionMakers.indexOf(handle);
  if(index<COUNT_GAME_DECISION_MAKERS)return handle>>>16===1?index:-1;
  const maker=index<TOTAL_DECISION_MAKERS?this.slots[index]:undefined;
  return maker&&maker.referenceIndex===(handle>>>16)?index:-1;
 }
 private allocate(fields:Omit<ScmDecisionMaker,'index'|'referenceIndex'>){
  let index=COUNT_GAME_DECISION_MAKERS;
  while(index<TOTAL_DECISION_MAKERS&&this.slots[index])index++;
  requireAsset(index<TOTAL_DECISION_MAKERS,'Every decision maker slot is taken.');
  const {handle,referenceIndex}=scriptThingHandle(index,this.references[index]);
  this.references[index]=referenceIndex;
  this.slots[index]={index,referenceIndex,...fields};
  return handle;
 }
 /** What a handle names, or nothing once its slot has been freed. */
 get(handle:number){return this.at(handle);}
 /** The active maker a ped's decision slot refers to. */
 atIndex(index:number){return this.slots[index];}
 /** REMOVE_DECISION_MAKER, and the mission cleanup that frees the ones a mission loaded. */
 remove(handle:number){const index=ScmDecisionMakers.indexOf(handle);if(index<TOTAL_DECISION_MAKERS)this.slots[index]=undefined;}
 cleanUpMissionMakers(){
  for(let index=0;index<TOTAL_DECISION_MAKERS;index++)if(this.slots[index]?.forMission)this.slots[index]=undefined;
 }
 get count(){return this.slots.filter(Boolean).length;}
 get all():readonly ScmDecisionMaker[]{return this.slots.filter(Boolean) as ScmDecisionMaker[];}
}
