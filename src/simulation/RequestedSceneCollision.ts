import type RAPIER from '@dimforge/rapier3d-compat';
import {placementMatrix} from '../assets/placement';
import {placedEntityKind,type ObjectDataRecord} from '../assets/objectData';
import {REQUEST_COLLISION_REACH,type CollisionRequestPoint,type RequestedCollisionPlacement,type RequestedCollisionWindow} from '../assets/requestedCollision';
import {REGION_FAILURE_LIMIT,REGION_RETRY_MS} from '../assets/sceneRegionFollower';
import {installNativeCollisionMatrix} from './nativeCollision';
import type {InstalledCollisionSource,InstalledNativeScene} from './nativeScene';

interface RequestState {
  key:string;
  point:CollisionRequestPoint;
  failures:number;
  automatic:boolean;
  id?:number;
  timer?:ReturnType<typeof setTimeout>;
  window?:RequestedCollisionWindow;
}
type Scene=Pick<InstalledNativeScene,'area'|'datasetIdentity'|'sources'|'hasModelPlacement'>;
type Attached={dispose:()=>void;records:Map<number,InstalledCollisionSource>};
const MAX_WINDOWS=4,MAX_MISSION_WINDOWS=2,INSTALL_BUDGET_MS=4;
const contains=(point:CollisionRequestPoint,x:number,y:number)=>
  Math.abs(x-point.x)<=REQUEST_COLLISION_REACH&&Math.abs(y-point.y)<=REQUEST_COLLISION_REACH;
const serves=(point:CollisionRequestPoint,other:CollisionRequestPoint)=>
  point.area===other.area&&contains(point,other.x,other.y);
const keyFor=({area,x,y}:CollisionRequestPoint)=>JSON.stringify([area,x,y]);

/** The script can ask for COL before anyone is at the point. Keep these placements independently of the camera
 * and let the regular scene take over their ownership when it streams in. */
export class RequestedSceneCollision {
  private windows=new Map<string,RequestState>();
  private failedMissionPoints=new Set<string>();
  private inFlight=new Map<number,RequestState>();
  private attached=new Map<string,Attached>();
  private scene?:Scene;
  private dirty=false;
  private queue:RequestedCollisionPlacement[]=[];
  private coverage:RequestState[]=[];
  private physicsChanged=false;
  private scriptIpls:readonly string[]=[];

  constructor(private readonly world:RAPIER.World,
    private readonly transport:{request:(point:CollisionRequestPoint,scriptIpls:readonly string[])=>number;cancel:(id:number)=>void;timeoutMs:number},
    private readonly refreshQueries:()=>void){}

  request(point:CollisionRequestPoint){
    const key=keyFor(point),old=this.windows.get(key);
    if(old)this.windows.delete(key);
    // Explicit REQUEST_COLLISION keeps its own LRU budget, even while mission actors are waiting.
    const explicit=[...this.windows.values()].filter(state=>!state.automatic);
    if(explicit.length>=MAX_WINDOWS)this.drop(explicit[0]);
    this.failedMissionPoints.delete(key);
    if(old){old.automatic=false;this.windows.set(key,old);}
    else this.add(point,false);
  }

  /** Reconcile after a complete script pass so CREATE_CAR followed by an opt-out never starts a transfer.
   * Share a square among nearby actors and vehicles, including during retries. Release it as soon as its last wait ends. */
  setMissionWaits(points:readonly CollisionRequestPoint[]){
    for(const key of this.failedMissionPoints){
      if(!points.some(p=>keyFor(p)===key))this.failedMissionPoints.delete(key);
    }
    let active=0;
    for(const state of this.windows.values())if(state.automatic){
      if(points.some(p=>serves(state.point,p)))active++;
      else this.drop(state);
    }
    nextPoint:for(const p of points){
      if(active>=MAX_MISSION_WINDOWS)break;
      for(const state of this.windows.values())if(serves(state.point,p))continue nextPoint;
      if(this.failedMissionPoints.has(keyFor(p)))continue;
      this.add(p,true);active++;
    }
  }

  private add(point:CollisionRequestPoint,automatic:boolean){
    const key=keyFor(point),state:RequestState={key,point,failures:0,automatic};
    this.windows.set(key,state);
    this.start(state);
  }

  private abandon(state:RequestState){
    if(state.automatic)this.failedMissionPoints.add(state.key);
    this.drop(state);
  }

  setScriptIpls(names:readonly string[]){
    if(names.length===this.scriptIpls.length&&names.every((name,i)=>name===this.scriptIpls[i]))return;
    for(const state of this.windows.values())this.drop(state);
    this.failedMissionPoints.clear();this.scriptIpls=names;
  }

  private start(state:RequestState){
    const id=this.transport.request(state.point,this.scriptIpls);
    state.id=id;this.inFlight.set(id,state);
    state.timer=setTimeout(()=>this.fail(id),this.transport.timeoutMs);
  }

  private release(state:RequestState){
    clearTimeout(state.timer);
    if(state.id===undefined)return;
    this.inFlight.delete(state.id);this.transport.cancel(state.id);state.id=undefined;
  }

  private drop(state:RequestState){
    this.release(state);this.windows.delete(state.key);
    this.coverage=this.coverage.filter(entry=>entry!==state);this.dirty=true;
  }

  accept(id:number,window:RequestedCollisionWindow){
    const state=this.inFlight.get(id);if(!state)return;
    this.release(state);
    if(state.automatic&&!window.placements.length){this.abandon(state);return;}
    state.window=window;this.dirty=true;
  }

  fail(id:number){
    const state=this.inFlight.get(id);if(!state)return false;
    this.release(state);
    if(++state.failures>=REGION_FAILURE_LIMIT)this.abandon(state);
    else state.timer=setTimeout(()=>this.start(state),REGION_RETRY_MS[state.failures-1]);
    return true;
  }

  covers(x:number,z:number,scene:Scene|undefined){
    return scene!==undefined&&scene===this.scene&&this.coverage.some(({point})=>contains(point,x,-z));
  }

  private matches(state:RequestState,scene:Scene|undefined){
    return !!state.window?.placements.length&&scene?.datasetIdentity===state.window.datasetIdentity&&scene.area===state.point.area;
  }

  private rebuild(scene:Scene|undefined){
    const old=this.scene;this.scene=scene;this.dirty=false;
    const desired=new Map<string,RequestedCollisionPlacement>();
    for(const state of this.windows.values())if(this.matches(state,scene)){
      for(const placement of state.window!.placements)if(!scene!.hasModelPlacement(placement.key))desired.set(placement.key,placement);
    }
    for(const [key,object] of this.attached){
      if(old!==scene||!desired.has(key))for(const handle of object.records.keys())old?.sources.delete(handle);
      if(!desired.delete(key)){object.dispose();this.attached.delete(key);this.physicsChanged=true;}
      else if(old!==scene)for(const [handle,source] of object.records)scene?.sources.set(handle,source);
    }
    this.queue=[...desired.values()];
    this.coverage=this.coverage.filter(state=>this.matches(state,scene)&&state.window!.placements.every(placement=>!desired.has(placement.key)));
  }

  update(scene:Scene|undefined,definitions?:ReadonlyMap<string,ObjectDataRecord>){
    if(!this.dirty&&this.scene===scene&&!this.queue.length)return;
    if(this.dirty||this.scene!==scene)this.rebuild(scene);
    const end=performance.now()+INSTALL_BUDGET_MS;
    while(this.queue.length){
      const entry=this.queue.pop()!;
      const matrix=placementMatrix(entry.placement),entityKind=placedEntityKind(entry.name,definitions);
      try{
        const object=installNativeCollisionMatrix(this.world,entry.collision,matrix);
        const records=new Map<number,InstalledCollisionSource>();
        for(const [handle,source] of object.sources){
          const record={modelName:entry.name,placement:entry.placement,matrix,entityKind,source};
          records.set(handle,record);scene?.sources.set(handle,record);
        }
        this.attached.set(entry.key,{records,dispose:object.dispose});this.physicsChanged=true;
      }catch(error){
        for(const state of this.windows.values())if(state.window?.placements.some(placement=>placement.key===entry.key))this.abandon(state);
        console.warn('Requested collision could not be installed.',error);
        return;
      }
      if(performance.now()>=end)break;
    }
    if(this.queue.length)return;
    if(this.physicsChanged){this.refreshQueries();this.physicsChanged=false;}
    this.coverage=[...this.windows.values()].filter(state=>this.matches(state,scene));
  }

  dispose(){
    for(const state of this.windows.values())this.drop(state);
    for(const object of this.attached.values()){
      for(const handle of object.records.keys())this.scene?.sources.delete(handle);
      object.dispose();
    }
    this.failedMissionPoints.clear();this.attached.clear();this.queue=[];this.scene=undefined;
  }
}
