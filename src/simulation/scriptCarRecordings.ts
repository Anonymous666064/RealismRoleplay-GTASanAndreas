import {readCarRecording,readCarRecordingIndex,type CarRecordingFile,type CarRecordingFrame} from '../assets/carRecordings';
/* The streaming half of the car recordings: carrec.img's `.rrr` entries, read when the script asks for one.
 * - CVehicleRecording::RequestRecordingFile asks CStreaming for the slot FindIndexWithFileNameNumber gives: the file's
 *   own, or slot 0 for a number no entry has.
 * - Once the entry is read and CVehicleRecording::Load has run, the file counts as loaded.
 * The archive is fetched once. When a file is released, only its decoded frames are discarded. */
export class ScriptCarRecordingStore {
 private archive?:Promise<{blob:Blob;files:CarRecordingFile[]}>;
 private firstFileNumber?:number;
 private readonly slots=new Map<number,number>();
 private readonly frames=new Map<number,readonly CarRecordingFrame[]>();
 private readonly reading=new Map<number,Promise<readonly CarRecordingFrame[]>>();
 // Track requests immediately, even before the archive directory has
 // resolved the file numbers to streaming slots. Aliases share the read.
 private readonly pending=new Map<number,Promise<void>>();
 private readonly failed=new Set<number>();
 /** The last failure, for the dev API. */
 error?:string;
 constructor(private readonly fetchArchive:()=>Promise<Blob>){}
 private open(){
  return this.archive??=this.fetchArchive().then(async blob=>{
   const files=await readCarRecordingIndex(blob);
   this.firstFileNumber=files[0]?.fileNumber;
   for(const file of files)if(!this.slots.has(file.fileNumber))this.slots.set(file.fileNumber,file.streamingIndex);
   return {blob,files};
  }).catch(error=>{this.archive=undefined;throw error;});
 }
 /** Stream the file in; `loaded` runs once its frames are here. */
 request(fileNumber:number,loaded?:(fileNumber:number)=>void){
  if(this.framesOf(fileNumber)){this.failed.delete(fileNumber);if(loaded)queueMicrotask(()=>loaded(fileNumber));return;}
  let task=this.pending.get(fileNumber);
  if(!task){
   this.failed.delete(fileNumber);
   const current=()=>this.pending.get(fileNumber)===task;
   task=this.open().then(async({blob,files})=>{
    if(!current())return;
    const slot=this.slots.get(fileNumber)??0;
    if(!files.length)throw new Error('Empty car recording archive');
    if(this.frames.has(slot))return;
    let read=this.reading.get(slot);
    if(!read){
     read=readCarRecording(blob,files[slot]).finally(()=>this.reading.delete(slot));
     this.reading.set(slot,read);
    }
    const frames=await read;
    if(current())this.frames.set(slot,frames);
   }).catch(error=>{
    if(current()){this.failed.add(fileNumber);this.error=String(error);}
   }).finally(()=>{if(current())this.pending.delete(fileNumber);});
   this.pending.set(fileNumber,task);
  }
  if(loaded)void task.then(()=>{if(this.framesOf(fileNumber))loaded(fileNumber);});
 }
 /** LOAD_ALL_MODELS_NOW drains outstanding requests. Repeating the
  * command after a connection failure starts only the failed files. */
 flushRequested(){
  for(const file of this.failed)this.request(file);
  if(!this.pending.size)return;
  return Promise.all(this.pending.values()).then(()=>{
   if(this.failed.size)throw new Error(this.error);
  });
 }
 /** CPath::m_pData of the file's slot, undefined until it has been streamed. */
 framesOf(fileNumber:number){
  return this.frames.get(this.slots.get(fileNumber)??0);
 }
 fileNumberFor(fileNumber:number){
  return this.slots.has(fileNumber)?fileNumber:this.firstFileNumber??fileNumber;
 }
 release(fileNumber:number){
  this.pending.delete(fileNumber);this.failed.delete(fileNumber);
  const slot=this.slots.get(fileNumber);
  if(slot!==undefined)this.frames.delete(slot);
 }
}
