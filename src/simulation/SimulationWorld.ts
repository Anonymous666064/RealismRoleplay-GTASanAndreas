import RAPIER from '@dimforge/rapier3d-compat';

const movableOwners=new WeakMap<RAPIER.RigidBody,Set<RAPIER.RigidBody>>();
let observingBodyTypes=false;

function observeBodyTypes(){
 if(observingBodyTypes)return;
 observingBodyTypes=true;
 const prototype=RAPIER.RigidBody.prototype, setBodyType=prototype.setBodyType;
 prototype.setBodyType=function(type,wakeUp){
  setBodyType.call(this,type,wakeUp);
  // Uprooted scenery can become dynamic and settle back to fixed. Keep both transitions in the index.
  const bodies=movableOwners.get(this);
  if(type===RAPIER.RigidBodyType.Fixed)bodies?.delete(this);
  else bodies?.add(this);
 };
}

/** The camera and stance queries need current poses even before the broad phase refreshes after a teleport.
 * Keep their dynamic and kinematic bodies together, including sleeping actors. Fixed scenery uses Rapier's index. */
export class SimulationWorld extends RAPIER.World {
 private readonly movable=new Set<RAPIER.RigidBody>();
 get movableBodies():ReadonlySet<RAPIER.RigidBody>{return this.movable;}

 constructor(gravity:RAPIER.Vector){
  super(gravity);
  observeBodyTypes();
 }

 override createRigidBody(description:RAPIER.RigidBodyDesc){
  const body=super.createRigidBody(description);
  movableOwners.set(body,this.movable);
  if(description.status!==RAPIER.RigidBodyType.Fixed)this.movable.add(body);
  return body;
 }

 override removeRigidBody(body:RAPIER.RigidBody){
  super.removeRigidBody(body);
  this.movable.delete(body);
  movableOwners.delete(body);
 }

 override free(){
  this.movable.clear();
  super.free();
 }
}
