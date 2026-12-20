import {requireAsset} from '../assets/binary';
import {PICKUP_TYPE,clearedByArea} from '../assets/pickupTypes';
import {nativePickupCoordinate} from '../assets/nativePickupPosition';
/* The pickups a script places. `CPickups::GenerateNewOne` (0x456F20) is one of the routines the reference
 * still calls into the executable, so the slot allocation and merging behind it are not known; what is known,
 * and what src/assets/scmPickups.ts already reads the file with, is each command's operand layout and the
 * model and pickup type the commands without a model operand imply. This table holds those records so the
 * script can place, ask after and remove its pickups while it runs, rather than only being read statically. */
export interface ScmPickup {
 handle:number;model:number|string;type:number;ammo:number;
 position:{x:number;y:number;z:number};
 /** The money a protection pickup pays a day, and the price or label a property pickup carries. */
 moneyPerDay?:number;price?:number;text?:string;
 /** Taken for good: a one-time pickup the player has had. */
 collected:boolean;
}
/** PICKUP_ON_STREET and PICKUP_ON_STREET_SLOW come back after their regeneration time instead of going for good. */
const regenerates=(type:number)=>type===PICKUP_TYPE.onStreet||type===PICKUP_TYPE.onStreetSlow;
export class ScmPickups {
 private readonly pickups=new Map<number,ScmPickup>();
 private next=1;
 private uncollected=0;
 private liveVersion=0;
 checkpoint(){return {next:this.next,rows:this.all,reports:Array.from(this.reports),nextReport:this.nextReport};}
 restoreCheckpoint(saved:ReturnType<ScmPickups['checkpoint']>){
  this.pickups.clear();this.uncollected=0;
  for(const row of saved.rows){
   this.pickups.set(row.handle,row);
   if(!row.collected)this.uncollected++;
  }
  this.next=saved.next;this.reports.set(saved.reports);this.nextReport=saved.nextReport;
  this.liveVersion++;
 }
 get count(){return this.pickups.size;}
 /** Records that can still appear in the world. */
 get uncollectedCount(){return this.uncollected;}
 /** Changes when handles enter or leave the live set, even if its size stays the same. */
 get liveRevision(){return this.liveVersion;}
 get all():readonly ScmPickup[]{return [...this.pickups.values()];}
 *protectionPickups(){
  for(const pickup of this.pickups.values())if(pickup.type===PICKUP_TYPE.assetRevenue&&!pickup.collected)yield pickup;
 }
 /** The record a handle names, or nothing once it has been removed. */
 at(handle:number){return this.pickups.get(handle);}
 private create(model:number|string,type:number,position:{x:number;y:number;z:number},extra:Partial<ScmPickup>={}){
  requireAsset([position.x,position.y,position.z].every(Number.isFinite),'Invalid pickup position.');
  const handle=this.next++;
  this.pickups.set(handle,{handle,model,type,ammo:0,position:{x:nativePickupCoordinate(position.x),y:nativePickupCoordinate(position.y),z:nativePickupCoordinate(position.z)},collected:false,...extra});
  this.uncollected++;
  this.liveVersion++;
  return handle;
 }
 /** CREATE_PICKUP and CREATE_PICKUP_WITH_AMMO: the script names both the model and the type. */
 createPickup(model:number|string,type:number,position:{x:number;y:number;z:number},ammo=0){
  return this.create(model,type,position,{ammo});
 }
 /** CREATE_MONEY_PICKUP: the money type, with the amount it pays as its ammo, as the file reader reads it. */
 createMoneyPickup(position:{x:number;y:number;z:number},amount:number){
  return this.create('money',PICKUP_TYPE.money,position,{ammo:amount});
 }
 /** CREATE_PROTECTION_PICKUP: the asset revenue pickup, with its daily take and its limit. */
 createProtectionPickup(position:{x:number;y:number;z:number},revenueLimit:number,revenueRate:number){
  return this.create('bigdollar',PICKUP_TYPE.assetRevenue,position,{moneyPerDay:revenueRate,price:revenueLimit});
 }
 restoreProtectionTerms(pickup:ScmPickup,limit:number,rate:number){
  if(pickup.price===limit&&pickup.moneyPerDay===rate)return;
  pickup.price=limit;pickup.moneyPerDay=rate;this.liveVersion++;
 }
 /** CREATE_LOCKED_PROPERTY_PICKUP and its for-sale twin, which carry the label the HUD shows. */
 createLockedPropertyPickup(position:{x:number;y:number;z:number},text:string){
  return this.create('property_locked',PICKUP_TYPE.propertyLocked,position,{text});
 }
 createForSalePropertyPickup(position:{x:number;y:number;z:number},price:number,text:string){
  return this.create('property_fsale',PICKUP_TYPE.propertyForSale,position,{price,text});
 }
 /** The three collectables, each a one-time pickup of its own model. */
 createSnapshotPickup(position:{x:number;y:number;z:number}){return this.create('camerapickup',PICKUP_TYPE.snapshot,position);}
 createHorseshoePickup(position:{x:number;y:number;z:number}){return this.create('cj_horse_Shoe',PICKUP_TYPE.once,position);}
 createOysterPickup(position:{x:number;y:number;z:number}){return this.create('CJ_OYSTER',PICKUP_TYPE.once,position);}
 // CPickups::AddToCollectedPickupsArray and IsPickUpPickedUp use a 20-entry
 // circular buffer. Each query consumes one matching event, even for repeated handles.
 private readonly reports=new Int32Array(20);
 private nextReport=0;
 hasBeenCollected(handle:number){
  if(handle<=0)return false;
  const slot=this.reports.indexOf(handle);
  if(slot<0)return false;
  this.reports[slot]=0;
  return true;
 }
 /** Suppress a location already taken in a previous session without inventing a new report. */
 restoreCollected(handle:number){
  const pickup=this.pickups.get(handle);if(!pickup||pickup.collected)return;
  pickup.collected=true;this.uncollected--;this.liveVersion++;
 }
 collect(handle:number){
  const pickup=this.pickups.get(handle);if(!pickup||pickup.collected)return;
  this.reports[this.nextReport]=handle;
  this.nextReport=(this.nextReport+1)%this.reports.length;
  if(!regenerates(pickup.type))this.restoreCollected(handle);
 }
 /** Clear handles immediately, including items created earlier in this script tick
  * that have not yet been published to the world. Removal never awards a collection. */
 removeUnnecessary(at:{x:number;y:number;z:number},radius:number){
  for(const {handle,type,position:p,collected} of this.pickups.values()){
   if(!collected&&clearedByArea(type)&&Math.hypot(p.x-at.x,p.y-at.y,p.z-at.z)<=radius)this.remove(handle);
  }
 }
 /** REMOVE_PICKUP: the record goes, and its handle stops naming anything. */
 remove(handle:number){
  const pickup=this.pickups.get(handle);
  if(!pickup)return;
  this.pickups.delete(handle);
  if(!pickup.collected){this.uncollected--;this.liveVersion++;}
 }
 /** DOES_PICKUP_EXIST. */
 exists(handle:number){return this.pickups.has(handle);}
}
