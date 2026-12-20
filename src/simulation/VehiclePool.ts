/** Only the player's driver seat counts. Passengers, NPCs and remote controls
 * have separate state. A vehicle belongs to at most one fleet at a time. */
export abstract class DrivableVehicle {
 private playerDriving=false;
 onDriverChange?:()=>void;

 get occupied(){return this.playerDriving;}
 set occupied(value:boolean){
  if(this.playerDriving===value)return;
  this.playerDriving=value;
  this.onDriverChange?.();
 }
}

/** A frame can ask hundreds of times for the same driver. Cache an empty
 * result too. Invalidate on a seat change, including within a physics step.
 * Rechecking in insertion order preserves the choice during handoffs. */
export class VehiclePool<T extends DrivableVehicle> extends Set<T>{
 private driver?:T;
 private dirty=false;
 private readonly invalidate=()=>{this.dirty=true;};

 constructor(private readonly added?:(vehicle:T)=>void){super();}

 override add(vehicle:T){
  const count=this.size;
  super.add(vehicle);
  vehicle.onDriverChange=this.invalidate;
  if(vehicle.occupied)this.dirty=true;
  if(this.size!==count)this.added?.(vehicle);
  return this;
 }

 override delete(vehicle:T){
  if(!super.delete(vehicle))return false;
  vehicle.onDriverChange=undefined;
  if(this.driver===vehicle){this.driver=undefined;this.dirty=true;}
  return true;
 }

 override clear(){
  for(const vehicle of this)vehicle.onDriverChange=undefined;
  super.clear();
  this.driver=undefined;
  this.dirty=false;
 }

 get occupied(){
  if(this.dirty){
   this.driver=undefined;
   for(const vehicle of this)if(vehicle.occupied){this.driver=vehicle;break;}
   this.dirty=false;
  }
  return this.driver;
 }
}
