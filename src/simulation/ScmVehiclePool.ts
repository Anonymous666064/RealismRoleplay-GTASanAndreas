import {requireAsset} from '../assets/binary';
import {ScmEntityPool} from './ScmEntityPool';
import type {DeferredScriptGround} from './fixedGround';
/* The cars a script creates, held for a browser whose spawning is asynchronous.
 *
 * CCarCtrl::CreateCarForScript hands the script a handle immediately, and the script uses it on the very next
 * instruction: it sets a heading, locks the doors, marks the car as no longer needed. The browser cannot build
 * a car that fast, because the model has to be streamed first. ScmEntityPool carries the handle across that
 * gap; what is here is the part that is a car's, which is where it is and which way it faces. */
export interface ScmVehiclePoolHost<Car>{
 /** Build the car the script asked for, or nothing when it cannot be made. */
 spawn(model:number|string,position:{x:number;y:number;z:number},heading:number):Promise<Car|undefined>;
 /** Put an existing car where the script says, and point it where the script says. */
 place(car:Car,position:ScriptVehiclePlacement,heading:number,headingOnly?:true):void;
 /** Where the car actually is, which is not where the script put it once it has been driven. */
 positionOf(car:Car):{x:number;y:number;z:number};
 headingOf(car:Car):number;
 /** Whether the browser still holds it, and how to let it go. */
 aliveOf(car:Car):boolean;
 remove(car:Car):void;
 release(car:Car):void;
}
export interface ScriptVehiclePlacement{
 x:number;y:number;z:number;
 ground?:{lookup:DeferredScriptGround;baseOffset:number;rejoinRoads:boolean};
}
/** What the script said about a car, which answers for it until the browser has built one. */
interface ScriptCar<Car>{model:number|string;position:ScriptVehiclePlacement;heading:number;moved:boolean;placementQueued?:true;
 /** For a move made before the car was built: how far its own model lifts it off the point, known on arrival. */
 lift?:(car:Car)=>number}
export class ScmVehiclePool<Car>{
 private readonly pool:ScmEntityPool<Car>;
 private readonly said=new Map<number,ScriptCar<Car>>();
 /** Cars the world may reclaim, including street cars and cars released from mission ownership. */
 private readonly worldOwned=new Set<number>();
 constructor(private readonly host:ScmVehiclePoolHost<Car>,first=1){this.pool=new ScmEntityPool(host,first);}
 get count(){return this.pool.count;}
 /** The handles the script holds, in the order it was given them. */
 get handles(){return this.pool.handles;}
 /** CREATE_CAR: the handle comes back at once and the car follows. */
 create(model:number|string,position:{x:number;y:number;z:number},heading=0,spawn?:()=>Promise<Car|undefined>){
  requireAsset([position.x,position.y,position.z,heading].every(Number.isFinite),'Invalid script car placement.');
  this.pruneWorldOwned();
  const said:ScriptCar<Car>={model,position:{...position},heading,moved:false};
  const handle=this.pool.create(spawn??(()=>this.host.spawn(model,{...said.position},said.heading)));
  this.said.set(handle,said);
  return handle;
 }
 private pruneWorldOwned(){
  for(const handle of this.worldOwned){
   if(this.pool.exists(handle))continue;
   this.worldOwned.delete(handle);this.pool.forget(handle);this.said.delete(handle);
  }
 }
 /** The handle for a vehicle the browser made itself (a train's carriage, the car the player took), made the first
  * time it is asked for. */
 handleFor(entity:Car,model:number|string){
  const known=this.pool.handleOf(entity);if(known!==undefined)return known;
  this.pruneWorldOwned();
  const handle=this.pool.adopt(entity);this.worldOwned.add(handle);
  this.said.set(handle,{model,position:this.host.positionOf(entity),heading:this.host.headingOf(entity),moved:false});
  return handle;
 }
 private word(handle:number){const said=this.said.get(handle);requireAsset(said,'Script car handle names nothing.');return said!;}
 /** DOES_VEHICLE_EXIST: a handle the script still holds whose car has not failed and has not gone. */
 exists(handle:number){return this.pool.exists(handle);}
 /** The car once its making has settled (CREATE_CHAR_INSIDE_CAR on a car still being built waits for it). */
 async whenSettled(handle:number){await this.pool.whenSettled(handle);return this.entity(handle);}
 /** The browser's own car, once it has built one. */
 entity(handle:number){return this.worldOwned.has(handle)&&!this.pool.exists(handle)?undefined:this.pool.entity(handle);}
 /** Apply a script action at its current position in the queue if the vehicle is still loading. */
 apply(handle:number,action:(car:Car)=>void){this.pool.apply(handle,action);}
 /** The handle that names that entity, or nothing when no handle does. */
 handleOf(entity:unknown){return this.pool.handleOf(entity as never);}
 /** Whether the making has finished, whether or not it produced anything. */
 settledFor(handle:number){return this.pool.settled(handle);}
 /** GET_CAR_MODEL: the model the script asked for, which is the one the car was made from. */
 modelOf(handle:number){return this.word(handle).model;}
 /** Where the car is: its own place once it exists, and what the script last set until then. */
 positionOf(handle:number){
  const said=this.word(handle);
  return this.pool.read(handle,car=>this.host.positionOf(car),()=>{const {x,y,z}=said.position;return {x,y,z};});
 }
 headingOf(handle:number){const said=this.word(handle);return this.pool.read(handle,car=>this.host.headingOf(car),()=>said.heading);}
 /** SET_CAR_COORDINATES: the car moves and keeps the heading it has now, not the one the script last gave it.
  * `lift`, for a car not built yet, is the rise off the point that only the arrived car's model can say
  * (GetDistanceFromCentreOfMassToBaseOfModel); without it the car went down with its wheels in the road. */
 setPosition(handle:number,position:ScriptVehiclePlacement,lift?:(car:Car)=>number){
  const said=this.said.get(handle);if(!said)return;
  requireAsset([position.x,position.y,position.z].every(Number.isFinite),'Invalid script car position.');
  said.heading=this.headingOf(handle);said.position={...position};said.moved=true;
  said.lift=this.pool.entity(handle)===undefined?lift:undefined;
  this.applyPlacement(handle,said);
 }
 /** SET_CAR_HEADING (CPlaceable::SetHeading): the car turns where it stands now, not where the script last put it. */
 setHeading(handle:number,heading:number){
  const said=this.said.get(handle);if(!said)return;
  requireAsset(Number.isFinite(heading),'Invalid script car heading.');
  said.heading=heading;
  const car=this.pool.entity(handle);
  if(car!==undefined)this.host.place(car,this.host.positionOf(car),heading,true);
  else this.applyPlacement(handle,said);
 }
 /** A pending model takes the latest placement and heading once, using its own base offset. */
 private applyPlacement(handle:number,said:ScriptCar<Car>){
  if(said.placementQueued)return;
  said.placementQueued=true;
  this.pool.apply(handle,car=>{
   said.placementQueued=undefined;
   if(!said.moved){this.host.place(car,this.host.positionOf(car),said.heading,true);return;}
   const {x,y,z,ground}=said.position,up=said.lift?.(car)??0;
   said.lift=undefined;
   const at:ScriptVehiclePlacement={x,y,z:z+up};
   if(ground)at.ground={...ground,baseOffset:ground.baseOffset+up};
   this.host.place(car,at,said.heading);
  });
 }
 /** DELETE_CAR: the car goes now if it is here, and is refused on arrival if it is not. */
 delete(handle:number){this.pool.delete(handle);this.said.delete(handle);this.worldOwned.delete(handle);}
 /** MARK_CAR_AS_NO_LONGER_NEEDED releases the car to the streamer. Its handle stays valid while the car lives. */
 markNoLongerNeeded(handle:number){
  if(!this.pool.exists(handle))return;
  this.worldOwned.add(handle);
  this.pool.apply(handle,car=>this.host.release(car));
 }
}
