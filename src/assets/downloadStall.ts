/** Let a progressing download finish, even if its total time exceeds this interval. */
export const WORLD_STALL_MS=20000;

export function stallGuard(signal?:AbortSignal,stallMs=WORLD_STALL_MS){
 const controller=new AbortController();let timer:ReturnType<typeof setTimeout>|undefined;
 const abort=()=>controller.abort(signal!.reason);signal?.addEventListener('abort',abort,{once:true});if(signal?.aborted)abort();
 const alive=()=>{clearTimeout(timer);timer=setTimeout(()=>controller.abort(new Error('World content download stalled.')),stallMs);};alive();
 return {signal:controller.signal,alive,done:()=>{clearTimeout(timer);signal?.removeEventListener('abort',abort);}};
}

/** Count body progress against the same inactivity limit as the headers. */
export function watchDownload(body:ReadableStream<Uint8Array<ArrayBuffer>>,guard:ReturnType<typeof stallGuard>){
 guard.alive();
 return body.pipeThrough(new TransformStream<Uint8Array<ArrayBuffer>,Uint8Array<ArrayBuffer>>({
  transform(chunk,output){
   if(chunk.byteLength)guard.alive();
   output.enqueue(chunk);
  },
 }),{signal:guard.signal});
}
