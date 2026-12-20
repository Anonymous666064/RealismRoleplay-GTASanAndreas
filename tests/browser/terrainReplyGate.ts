import type {Page} from '@playwright/test';

type TerrainDeadline='reply'|'install';
export async function captureTerrainDeadlines(page:Page){
 await page.addInitScript(()=>{
  const schedule=window.setTimeout.bind(window) as (callback:TimerHandler,delay?:number,...args:unknown[])=>number;
  const cancel=window.clearTimeout.bind(window);
  const pending=new Map<number,{phase:TerrainDeadline;run:()=>void}>();
  const setDeadline=(callback:TimerHandler,delay?:number,...args:unknown[])=>{
   if(typeof callback!=='function')return schedule(callback,delay,...args);
   const text=String(callback);
   const phase=text.includes('The terrain request timed out.')?'reply':text.includes('Terrain installation timed out.')?'install':undefined;
   if(!phase)return schedule(callback,delay,...args);
   const run=()=>{pending.delete(id);callback(...args);};
   const id=schedule(run,delay);pending.set(id,{phase,run});return id;
  };
  const clearDeadline=(id?:number)=>{if(id!==undefined)pending.delete(id);cancel(id);};
  Object.defineProperty(window,'setTimeout',{value:setDeadline,writable:true,configurable:true});
  Object.defineProperty(window,'clearTimeout',{value:clearDeadline,writable:true,configurable:true});
  (window as any).terrainDeadlines={
   active:(phase:TerrainDeadline)=>[...pending.values()].some(timer=>timer.phase===phase),
   expire(phase:TerrainDeadline){
    for(const [id,timer] of pending)if(timer.phase===phase){cancel(id);timer.run();return true;}
    return false;
   },
  };
 });
}
export const deadlineActive=(page:Page,phase:TerrainDeadline)=>page.evaluate(phase=>(window as any).terrainDeadlines.active(phase) as boolean,phase);
export const expireDeadline=(page:Page,phase:TerrainDeadline)=>page.evaluate(phase=>(window as any).terrainDeadlines.expire(phase) as boolean,phase);
export async function holdTerrainDependencies(page:Page){
 await page.route('**/src/simulation/nativeSceneDestination.ts*',async route=>{
  const response=await route.fetch();
  await route.fulfill({response,body:`${await response.text()}\nawait new Promise(resolve=>{window.resumeTerrainHandoff=resolve;});\n`});
 });
}

/** Hold assembled terrain replies at the worker boundary while the game's real request and install paths run. */
export async function installTerrainReplyGate(page:Page,options:{
 holdFollowing?:boolean;interiors?:readonly number[];firstEntranceTimeoutMs?:number;watchCollision?:boolean;
}={}){
 await page.addInitScript(({holdFollowing,interiors,firstEntranceTimeoutMs,watchCollision})=>{
  const replies:{id:number;deliver:(error?:string)=>void}[]=[];
  const transfers:{id:number;area:number;x:number;y:number;heading?:number}[]=[];
  const collisionRequests:{id:number;point:{x:number;y:number;area:number}}[]=[];
  const gate={hold:!!holdFollowing,holdCollision:false,collisionRequests,replies,transfers,release(error?:string){
   const reply=replies.shift();if(!reply)throw new Error('No terrain reply is waiting.');
   reply.deliver(error);
  }};
  (window as any).terrainReplyGate=gate;
  if(firstEntranceTimeoutMs!==undefined){
   const original=window.setTimeout.bind(window) as (callback:TimerHandler,delay?:number,...args:unknown[])=>number;
   let shortened=false;
   const schedule=(callback:TimerHandler,delay?:number,...args:unknown[])=>{
    if(!shortened&&typeof callback==='function'&&String(callback).includes('The entrance could not be loaded in time.')){
     shortened=true;
     return original(callback,firstEntranceTimeoutMs,...args);
    }
    return original(callback,delay,...args);
   };
   Object.defineProperty(window,'setTimeout',{value:schedule,writable:true,configurable:true});
  }
  const RealWorker=Worker;
  window.Worker=class extends RealWorker{
   constructor(url:string|URL,options?:WorkerOptions){
    super(url,options);
    if(!new URL(url,window.location.href).pathname.endsWith('/staticWorld.worker.ts'))return;
    const watched=new Set<number>();
    if(interiors?.length||watchCollision){
     const send=this.postMessage.bind(this) as (data:unknown,options?:Transferable[]|StructuredSerializeOptions)=>void;
     this.postMessage=(data,options)=>{
      if(data.action==='region'&&data.id<0&&interiors?.includes(data.region.interior??0)){
       const {x,y,interior=0,scriptView}=data.region;
       watched.add(data.id);transfers.push({id:data.id,area:interior,x,y,heading:scriptView?.direction?.heading});
      }
      if(data.action==='collision-region'&&gate.holdCollision){watched.add(data.id);collisionRequests.push({id:data.id,point:data.point});}
      send(data,options);
     };
    }
    type Listener=(this:Worker,event:MessageEvent)=>void;
    let listener:Listener|null=null;
    Object.defineProperty(this,'onmessage',{get:()=>listener,set:(value:Listener|null)=>{listener=value;}});
    this.addEventListener('message',event=>{
     const {followId:id,type}=event.data,deliver=(error?:string)=>listener?.call(this,error===undefined?event:
      new MessageEvent('message',{data:{type:'error',followId:id,message:error}}));
     if(type==='terrain'&&(gate.hold&&id>0||watched.delete(id))||type==='collisionRegion'&&watched.delete(id))replies.push({id,deliver});
     else deliver();
    });
   }
  };
 },options);
}
