import { WORLD_STALL_MS } from '../assets/downloadStall';

/** A browser decoder can remain pending even after the download succeeds. */
export async function decodeAudioWithDeadline(pending:Promise<AudioBuffer>){
 let timer:ReturnType<typeof setTimeout>|undefined;
 try{
  return await Promise.race([
   pending,
   new Promise<never>((_,reject)=>{timer=setTimeout(()=>reject(new Error('Audio decoder stalled.')),WORLD_STALL_MS);}),
  ]);
 }finally{clearTimeout(timer);}
}
