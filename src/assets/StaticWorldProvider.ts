import type {SceneRegion} from './sceneRegion';
import type {CollisionRequestPoint} from './requestedCollision';
export interface ResidentWorldModels {datasetIdentity:string;keys:readonly string[]}
/** One worker owns the source archive for the entire walk, independently of map workshops. */
export class StaticWorldProvider {
 private worker?:Worker;
 private readonly base:string;
 private readonly transfers=new Set<number>();
 private follow?:number;
 private ready=false;
 private disposed=false;
 scriptIpls:readonly string[]=[];
 scriptView?:SceneRegion['scriptView'];
 /** `chunkCacheBytes`: the decoded world chunks the worker keeps (setChunkCacheBudget), less on a phone. */
 constructor(base:string,private readonly onMessage:(data:any)=>void,private readonly options:{chunkCacheBytes?:number}={}){
  this.base=new URL(base,location.href).href;
  this.worker=this.startWorker();
 }
 private startWorker(){
  const worker=new Worker(new URL('./staticWorld.worker.ts',import.meta.url),{type:'module'});
  worker.onmessage=({data})=>{
   if(this.worker!==worker)return;
   if(data.type==='ready'){
    // Reopening a worker should preserve the live session's gameplay state.
    if(this.ready)return;
    this.ready=true;
   }
   if(data.type==='terrain'||data.type==='emptyTerrain'||data.type==='collisionRegion'||data.type==='error'){
    if(data.followId===this.follow)this.follow=undefined;
    if(data.followId<0&&!this.transfers.delete(data.followId))return;
   }
   this.onMessage(data);
  };
  const fail=(event:Event)=>{
   if(this.worker!==worker)return;
   event.preventDefault();
   worker.terminate();this.worker=undefined;
   const pending=[...this.transfers,this.follow];
   this.transfers.clear();this.follow=undefined;
   const ids=pending.filter(id=>id!==undefined);
   const error={type:'error',message:'The world content worker failed.',permanentObjectsInterrupted:true};
   if(ids.length)for(const followId of ids)this.onMessage({...error,followId});
   else this.onMessage(error);
  };
  worker.onerror=fail;
  worker.onmessageerror=fail;
  worker.postMessage({action:'initialize',base:this.base,chunkCacheBytes:this.options.chunkCacheBytes});
  return worker;
 }
 /** `resident`: model and texture variants whose decoded payload the caller can restore. */
 request(id:number,region:SceneRegion,resident?:ResidentWorldModels,allowEmptyExterior=false,
  scriptContext:Pick<SceneRegion,'scriptIpls'|'scriptView'>=this){
  if(this.disposed)return;
  this.worker??=this.startWorker();
  if(id>0)this.follow=id;else this.transfers.add(id);
  const {scriptIpls,scriptView}=scriptContext;
  const script={...(scriptIpls?.length?{scriptIpls}:{}),...(scriptView?{scriptView}:{})};
  this.worker.postMessage({action:'region',id,region:{...region,...script},resident,...(allowEmptyExterior?{allowEmptyExterior}: {})});
 }
 requestCollision(id:number,point:CollisionRequestPoint,scriptIpls:readonly string[]){
  if(this.disposed)return;
  this.worker??=this.startWorker();
  this.transfers.add(id);
  this.worker.postMessage({action:'collision-region',id,point,scriptIpls});
 }
 /** An expired transfer no longer needs a worker decode or a reply. */
 forgetTransfer(id:number){
  if(this.transfers.delete(id))this.worker?.postMessage({action:'cancel-region',id});
 }
 /** The 2d effects of these models, answered with an `effects` message. */
 effects(names:string[]){this.worker?.postMessage({action:'effects',names});}
 dispose(){this.disposed=true;this.worker?.terminate();this.worker=undefined;this.transfers.clear();this.follow=undefined;}
}
