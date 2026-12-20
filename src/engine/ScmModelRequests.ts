import {assetConnectionRetryMs} from '../assets/assetConnectionRetry';

export interface ScriptModel {
 id:number;
 resident?():boolean;
 retain(owner:object):Promise<unknown>;
 release(owner:object):void;
}

interface Request {
 model:ScriptModel;
 threads:Set<object|undefined>;
 ready:boolean;
 failures:number;
 reading?:Promise<void>;
 retryAt?:number;
 error?:unknown;
}

/** One catalog reference per requested model, shared by the scripts using it.
 * A later request for the same ID must never inherit a cancelled read. */
export class ScmModelRequests {
 private readonly requests=new Map<number,Request>();
 private clockMs=0;

 request(model:ScriptModel,thread?:object){
  const current=this.requests.get(model.id);
  if(current){current.threads.add(thread);return;}
  const request:Request={model,threads:new Set([thread]),ready:false,failures:0};
  this.requests.set(model.id,request);
  this.read(request);
 }
 private read(request:Request){
  request.retryAt=undefined;
  request.reading=Promise.resolve().then(()=>{
   if(this.requests.get(request.model.id)===request)return request.model.retain(request);
  }).then(()=>{request.ready=true;},error=>{
   request.error=error;
   const delay=assetConnectionRetryMs(error,++request.failures);
   if(delay!==undefined)request.retryAt=this.clockMs+delay;
  }).finally(()=>{request.reading=undefined;});
 }
 get pending(){
  for(const request of this.requests.values())if(request.reading||request.retryAt!==undefined)return true;
  return false;
 }
 requested(id:number){return this.requests.has(id);}
 /** An unrequested asset can still be resident in the world. */
 ready(id:number){return this.requests.get(id)?.ready;}
 release(id:number,thread?:object){
  const request=this.requests.get(id);
  if(!request?.threads.delete(thread)||request.threads.size)return;
  this.discard(id);
 }
 /** Rebinding a special-character slot supersedes every request for the old name. */
 discard(id:number){
  const request=this.requests.get(id);
  if(!request)return;
  this.requests.delete(id);
  request.model.release(request);
 }
 releaseThread(thread:object){
  for(const id of this.requests.keys())this.release(id,thread);
 }
 service(nowMs:number){
  this.clockMs=nowMs;
  for(const request of this.requests.values()){
   if(request.retryAt!==undefined&&request.retryAt<=nowMs&&!request.reading)this.read(request);
  }
 }
 /** LOAD_ALL_MODELS_NOW and Resume cannot wait for a game-time retry deadline. */
 flushRequested(){
  const reads:Promise<void>[]=[];
  for(const [id,request] of this.requests){
   if(request.ready)continue;
   if(!request.reading&&request.retryAt!==undefined)this.read(request);
   reads.push(Promise.resolve(request.reading).then(()=>{
    if(this.requests.get(id)===request&&!request.ready)throw request.error;
   }));
  }
  if(reads.length)return Promise.all(reads).then(()=>{});
 }
}
