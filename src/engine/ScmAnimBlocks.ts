import {requireAsset} from '../assets/binary';
import {assetConnectionRetryMs} from '../assets/assetConnectionRetry';
/* The iOS animation opcodes use CScriptResourceManager (0x1001fa72c and 0x1001fa790), with one request per
 * block and script. Explicit requests and model dependencies share the same archive read. The block
 * stays available until both kinds of owner have released it. */
export interface ScmAnimBlock {name:string;loaded:boolean;readonly references:number}
interface ArchiveRead {modelCount:number;absent?:boolean;ready:boolean;failures:number;retryAt?:number;reading?:Promise<void>;load:(name:string)=>Promise<boolean>}
interface StoredAnimBlock extends ScmAnimBlock {owners:Set<object>;dependency?:ArchiveRead}
export class ScmAnimBlocks {
 private readonly blocks=new Map<string,StoredAnimBlock>();
 private readonly blocksByThread=new Map<object,Set<StoredAnimBlock>>();
 private readonly models=new Map<number,{block:StoredAnimBlock;owners:Set<object|undefined>}>();
 private readonly modelsByThread=new Map<object,Set<number>>();
 private clockMs=0;
 /** Browser host. False means the archive has no such block. A failed download rejects. */
 stream?:(name:string)=>Promise<boolean>;
 /** CAnimManager::GetAnimationBlock(name): blocks are matched without regard to case. */
 find(name:string){return this.blocks.get(name.toLowerCase());}
 /** REQUEST_ANIMATION: register the streaming request once for this script. */
 request(name:string,thread:object){
  requireAsset(!!name,'An animation block needs a name.');
  const block=this.find(name)??this.add(name);
  if(block.owners.has(thread))return;
  block.owners.add(thread);
  let blocks=this.blocksByThread.get(thread);
  if(!blocks)this.blocksByThread.set(thread,blocks=new Set());
  blocks.add(block);
  if(this.stream)this.ensureRead(block,this.stream);
 }
 private add(name:string){
  const owners=new Set<object>();
  const block:StoredAnimBlock={name,loaded:false,owners,get references(){return owners.size;}};
  this.blocks.set(name.toLowerCase(),block);return block;
 }
 private ensureRead(block:StoredAnimBlock,load:ArchiveRead['load']){
  if(!block.dependency){
   block.dependency={modelCount:0,ready:false,failures:0,load};
   this.loadDependency(block,block.dependency);
  }
  return block.dependency;
 }
 /** REQUEST_MODEL follows the DFF's animation index. Models sharing an IFP share its load. */
 requestModelAnimation(id:number,name:string,load:(name:string)=>Promise<boolean>,thread?:object){
  let request=this.models.get(id);
  if(!request){
   const block=this.find(name)??this.add(name);
   this.ensureRead(block,load).modelCount++;
   request={block,owners:new Set()};this.models.set(id,request);
  }
  request.owners.add(thread);
  if(thread){
   let models=this.modelsByThread.get(thread);
   if(!models)this.modelsByThread.set(thread,models=new Set());
   models.add(id);
  }
 }
 private loadDependency(block:StoredAnimBlock,dependency:ArchiveRead){
  dependency.retryAt=undefined;
  dependency.reading=Promise.resolve().then(()=>block.dependency===dependency&&dependency.load(block.name)).then(loaded=>{
   if(block.dependency!==dependency||dependency.ready)return;
   if(loaded){dependency.ready=true;block.loaded=true;}
   else dependency.absent=true;
  },error=>{
   if(block.dependency!==dependency||dependency.ready)return;
   const delay=assetConnectionRetryMs(error,++dependency.failures);
   if(delay!==undefined)dependency.retryAt=this.clockMs+delay;
  }).finally(()=>{dependency.reading=undefined;});
 }
 /** A blocking load includes the animation reads that are already
  * in flight. Game time cannot advance a retry deadline while suspended. */
 flushRequested(){
  const reads:Promise<void>[]=[];
  for(const block of this.blocks.values()){
   const dep=block.dependency;
   if(!dep||dep.ready||dep.absent&&!dep.modelCount)continue;
   if(dep.retryAt!==undefined&&!dep.reading)this.loadDependency(block,dep);
   reads.push(Promise.resolve(dep.reading).then(()=>{
    if(block.dependency!==dep||dep.ready||dep.absent&&!dep.modelCount)return;
    throw new Error((dep.absent?'Missing model animation: ':'Animation download failed: ')+block.name);
   }));
  }
  if(reads.length)return Promise.all(reads).then(()=>{});
 }
 modelAnimationReady(id:number){return this.models.get(id)?.block.dependency?.ready??true;}
 releaseModelAnimation(id:number,thread?:object){
  const request=this.models.get(id);
  if(!request?.owners.delete(thread))return;
  if(thread){
   const models=this.modelsByThread.get(thread);
   models?.delete(id);
   if(!models?.size)this.modelsByThread.delete(thread);
  }
  if(request.owners.size)return;
  this.models.delete(id);
  const {block}=request;
  block.dependency!.modelCount--;
  this.releaseUnused(block);
 }
 private releaseUnused(block:StoredAnimBlock){
  if(block.references||block.dependency?.modelCount)return;
  block.dependency=undefined;
  block.loaded=false;
 }
 releaseThread(thread:object){
  for(const block of this.blocksByThread.get(thread)??[])this.releaseBlock(block,thread);
  for(const id of this.modelsByThread.get(thread)??[])this.releaseModelAnimation(id,thread);
 }
 /** Hosts without an archive simulate the next streaming tick. A browser
  * request stays pending across ticks until its actual archive read finishes. */
 service(nowMs=this.clockMs){
  this.clockMs=nowMs;
  for(const block of this.blocks.values()){
   if(block.references>0&&!block.dependency)block.loaded=true;
   const dependency=block.dependency;
   if(dependency?.retryAt!==undefined&&nowMs>=dependency.retryAt&&!dependency.ready)this.loadDependency(block,dependency);
  }
 }
 /** What a host calls once the file is in memory. */
 load(name:string){const block=this.find(name)??this.add(name);block.loaded=true;if(block.dependency)block.dependency.ready=true;}
 /** HAS_ANIMATION_LOADED: the block is known and its animations are there. */
 hasLoaded(name:string){const block=this.find(name);return block?.dependency?.ready??block?.loaded??false;}
 /** A missing optional IFP has no clips to wait for. Keep the existing
  * missing-clip fallback for scripts polling it (gf_date), without reporting
  * a loaded block to consumers or satisfying a model dependency. */
 scriptReady(name:string){
  const block=this.find(name);
  return this.hasLoaded(name)||!!(block?.references&&block.dependency?.absent&&!block.dependency.modelCount);
 }
 /** REMOVE_ANIMATION releases only the calling script's request. */
 remove(name:string,thread:object){
  const block=this.find(name);
  if(block)this.releaseBlock(block,thread);
 }
 private releaseBlock(block:StoredAnimBlock,thread:object){
  if(block.owners.delete(thread)){
   const blocks=this.blocksByThread.get(thread);
   blocks?.delete(block);
   if(!blocks?.size)this.blocksByThread.delete(thread);
  }
  this.releaseUnused(block);
 }
 references(name:string){return this.find(name)?.references??0;}
 get count(){return this.blocks.size;}
}
