import {requireAsset} from '../assets/binary';
/* Handles for things a script makes that the browser cannot make at once.
 *
 * The original's creating commands are synchronous: CPopulation::AddPed and CCarCtrl::CreateCarForScript hand
 * back an entity the script uses on its very next instruction, because the model is already in memory. The
 * browser has to stream the model first, so a handle is allocated here at once and the entity arrives later.
 * Everything the script does to it in between is kept as an action against the handle and run, in order, when
 * the entity turns up. An entity the script deleted before it arrived is removed the moment it does, so it is
 * never seen; one whose making produced nothing stops existing, which is the answer the original gives for an
 * entity it could not make. */
interface PooledEntity<Entity>{
 handle:number;entity?:Entity;
 settled:boolean;failed:boolean;deleted:boolean;noLongerNeeded:boolean;
 /** The making now under way, which settles when it does. */
 making?:Promise<void>;
 pending:((entity:Entity)=>void)[];
}
export interface ScmEntityPoolHost<Entity>{
 /** Whether the browser still holds it, and how to let it go. */
 aliveOf(entity:Entity):boolean;
 remove(entity:Entity):void;
}
export class ScmEntityPool<Entity>{
 private readonly records=new Map<number,PooledEntity<Entity>>();
 private readonly entityHandles=new Map<Entity,number|number[]>();
 private next:number;
 /** `first` keeps a pool's handles clear of the ones the browser hands out for the player and his car, which
  * the script addresses by the same commands. */
 constructor(private readonly host:ScmEntityPoolHost<Entity>,first=1){this.next=first;}
 get count(){return this.records.size;}
 get handles():readonly number[]{return [...this.records.keys()];}
 /** A handle now, and the entity when the browser has it. */
 create(spawn:()=>Promise<Entity|undefined>){
  const handle=this.next++;
  const record:PooledEntity<Entity>={handle,settled:false,failed:false,deleted:false,noLongerNeeded:false,pending:[]};
  this.records.set(handle,record);
  this.settleInto(record,spawn);
  return handle;
 }
 /** A handle for something the browser already holds, which the original's pool hands out the moment it is asked
  * for a reference to it (GetRef of a carriage the train made). */
 adopt(entity:Entity){
  const handle=this.next++;
  this.records.set(handle,{handle,entity,settled:true,failed:false,deleted:false,noLongerNeeded:false,pending:[]});
  if(entity!==undefined)this.indexEntity(entity,handle);
  return handle;
 }
 /** Swap what a handle names for something else the browser makes, which is what a ped changing from walking
  * to riding does: the old entity goes, the handle stays, and the new one arrives the same way the first did. */
 replace(handle:number,spawn:()=>Promise<Entity|undefined>){
  const record=this.records.get(handle);if(!record||record.deleted)return;
  this.removeBody(record);
  record.settled=false;record.failed=false;record.pending.length=0;
  this.settleInto(record,spawn);
 }
 private settleInto(record:PooledEntity<Entity>,spawn:()=>Promise<Entity|undefined>){
  const making:Promise<void>=spawn().then(entity=>{
   if(record.deleted||record.making!==making){
    if(entity!==undefined&&record.entity!==entity)this.host.remove(entity);
    return;
   }
   record.settled=true;
   if(!entity){record.failed=true;return;}
   record.entity=entity;
   if(!record.noLongerNeeded)this.indexEntity(entity,record.handle);
   if(record.pending.length===0)return;
   for(const action of record.pending.splice(0)){
    if(record.deleted||record.making!==making)break;
    action(entity);
   }
  }).catch(()=>{if(record.making===making){record.settled=true;record.failed=true;}});
  record.making=making;
 }
 /** The entity once its making has settled: at once for one already made, nothing for one that failed or has gone. */
 async whenSettled(handle:number):Promise<Entity|undefined>{
  const record=this.records.get(handle);if(!record)return undefined;
  while(!record.settled&&!record.deleted)await record.making;
  return record.deleted?undefined:record.entity;
 }
 /** The browser's own entity, once it has one. */
 entity(handle:number){return this.records.get(handle)?.entity;}
 /** The earliest handle that names this loaded entity, or nothing when no handle does. */
 handleOf(entity:Entity){
  const handles=this.entityHandles.get(entity);
  return typeof handles==='number'?handles:handles?.[0];
 }
 private indexEntity(entity:Entity,handle:number){
  const existing=this.entityHandles.get(entity);
  if(existing===undefined){this.entityHandles.set(entity,handle);return;}
  const handles=typeof existing==='number'?[existing]:existing;
  handles.push(handle);
  // An older handle can load after the entity was adopted under another handle.
  handles.sort((a,b)=>a-b);
  this.entityHandles.set(entity,handles);
 }
 private unindexEntity(entity:Entity,handle:number){
  const handles=this.entityHandles.get(entity);
  if(handles===handle)this.entityHandles.delete(entity);
  else if(Array.isArray(handles)){
   const remaining=handles.filter(existing=>existing!==handle);
   this.entityHandles.set(entity,remaining.length===1?remaining[0]:remaining);
  }
 }
 private removeBody(record:PooledEntity<Entity>){
  const entity=record.entity;
  if(entity===undefined)return;
  this.host.remove(entity);
  this.unindexEntity(entity,record.handle);
  record.entity=undefined;
 }
 /** Whether the entity has finished being made, whether or not it succeeded. */
 settled(handle:number){return this.records.get(handle)?.settled??true;}
 /** A handle the script still holds whose entity has not failed and has not gone. */
 exists(handle:number){
  const record=this.records.get(handle);
  if(!record||record.deleted||record.failed)return false;
  return record.entity?this.host.aliveOf(record.entity):true;
 }
 /** Do this to the entity: now if it is here, and on arrival if it is not. */
 apply(handle:number,action:(entity:Entity)=>void){
  const record=this.records.get(handle);if(!record||record.deleted)return;
  if(record.entity){action(record.entity);return;}
  if(!record.failed)record.pending.push(action);
 }
 /** Read the entity if it is here, and fall back to what the script itself last said if it is not. */
 read<Value>(handle:number,of:(entity:Entity)=>Value,fallback:()=>Value){
  const record=this.records.get(handle);
  requireAsset(record,'Script entity handle names nothing.');
  return record!.entity?of(record!.entity):fallback();
 }
 /** The entity goes now if it is here, and is refused on arrival if it is not. */
 /** Drop a handle's record and leave its entity alone: for a handle naming something the script never made, once
  * that is gone. */
 forget(handle:number){
  const record=this.records.get(handle);if(!record)return;
  record.noLongerNeeded=true;
  if(record.entity!==undefined)this.unindexEntity(record.entity,handle);
  this.records.delete(handle);
 }
 delete(handle:number){
  const record=this.records.get(handle);if(!record)return;
  record.deleted=true;record.pending.length=0;
  this.removeBody(record);
  this.records.delete(handle);
 }
 /** The entity stays in the world for the streamer to reclaim, and the script stops being able to address it. */
 markNoLongerNeeded(handle:number){
  // What the script said before letting go still applies when the entity arrives — the handing back most of
  // all, which is what stops the population manager treating it as the script's for ever.
  this.forget(handle);
 }
}
