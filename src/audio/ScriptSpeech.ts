import {SCRIPT_BANK_FIRST,SOUNDS_PER_BANK,scriptSpeechSound} from './scriptAudioEvents';
export {SCRIPT_SLOT_FIRST,SCRIPT_BANK_FIRST,SOUNDS_PER_BANK,scriptSpeechSound} from './scriptAudioEvents';
import { stallGuard, watchDownload } from '../assets/downloadStall';
import { decodeAudioWithDeadline } from './decodeAudioWithDeadline';

/* Mission dialogue: the SCRIPT sound pack's banks, packaged from the iOS port's SCRIPT.osw by
 * scripts/content/package-script-speech.mjs into public/play/audio/script/. A bank file is a u16 sound count, then per
 * sound a u32 offset from the file's start and a u32 size, then the MP3s. */
/** One sound's MP3 out of a packaged bank, or nothing for a sound the bank does not have. */
export function scriptSpeechMp3(bank:Uint8Array,sound:number){
 const view=new DataView(bank.buffer,bank.byteOffset,bank.byteLength);
 if(bank.length<2)throw new Error('Truncated speech bank.');
 const count=view.getUint16(0,true);
 if(2+count*8>bank.length)throw new Error('Truncated speech bank.');
 if(sound<0||sound>=count)return undefined;
 const offset=view.getUint32(2+sound*8,true),size=view.getUint32(6+sound*8,true);
 if(offset<2+count*8||offset+size>bank.length)throw new Error('Speech bank entry out of range.');
 return bank.subarray(offset,offset+size);
}
export interface ScriptSpeechManifest {version:1;firstBank:number;banks:{id:number;path:string;sounds:number;bytes:number;sha256:string}[]}
const hex=(b:ArrayBuffer)=>[...new Uint8Array(b)].map(v=>v.toString(16).padStart(2,'0')).join('');
/** How many decoded lines are kept: a mission's conversation is a few dozen, each a second or few of mono. */
const LINES_KEPT=96,BANKS_KEPT=4;
export interface SpeechPack {manifest:string;firstBank:number;linesKept:number}
const SCRIPT_PACK:SpeechPack={manifest:'script.json',firstBank:SCRIPT_BANK_FIRST,linesKept:LINES_KEPT};
/** Streams packaged speech by line. A missing or failed line resolves without a buffer. */
export class ScriptSpeech {
 private manifest?:Promise<ScriptSpeechManifest|undefined>;
 private banks=new Map<number,Promise<Uint8Array|undefined>>();
 private lines=new Map<number,Promise<AudioBuffer|undefined>>();
 private decoded=new Map<number,AudioBuffer>();
 constructor(private base:string,private decode:(mp3:ArrayBuffer)=>Promise<AudioBuffer>,private fetcher:typeof fetch=(...a)=>fetch(...a),private pack:SpeechPack=SCRIPT_PACK){}
 private async download(file:string,optional=false){
  const guard=stallGuard();
  try {
   const response=await this.fetcher(new URL(file,this.base),{signal:guard.signal});
   if(!response.ok){
    void response.body?.cancel().catch(()=>{});
    if(optional&&response.status===404)return undefined;
    throw new Error(`Speech file ${file} unavailable (${response.status}).`);
   }
   if(!response.body)throw new Error(`Speech file ${file} is empty.`);
   return new Uint8Array(await new Response(watchDownload(response.body,guard)).arrayBuffer());
  } finally {guard.done();}
 }
 private readManifest(){
  if(!this.manifest){
   const pending=this.download(this.pack.manifest,true).then(bytes=>{
    if(!bytes)return undefined;
    const m=JSON.parse(new TextDecoder().decode(bytes)) as ScriptSpeechManifest;
    if(m?.version!==1||m.firstBank!==this.pack.firstBank||!Array.isArray(m.banks))throw new Error('Invalid speech manifest.');
    return m;
   });
   this.manifest=pending;
   // A transient failure must also reject the dependent bank/line requests, so their caches evict it.
   void pending.catch(()=>{if(this.manifest===pending)this.manifest=undefined;});
  }
  return this.manifest;
 }
 private bank(id:number){
  let pending=this.banks.get(id);
  if(!pending){
   pending=this.readManifest().then(async manifest=>{
    const entry=manifest?.banks.find(b=>b.id===id);
    if(!entry||entry.path!==`bank-${id}.bin`)return undefined;
    const bytes=await this.download(entry.path);
    if(!bytes||bytes.length!==entry.bytes||hex(await crypto.subtle.digest('SHA-256',bytes))!==entry.sha256)throw new Error(`Speech bank ${id} checksum mismatch.`);
    return bytes;
   });
   // A failed bank may be asked for again by the next mission; the script's own retry is the next LOAD.
   pending.catch(()=>{if(this.banks.get(id)===pending)this.banks.delete(id);});
   this.banks.set(id,pending);
   for(const key of this.banks.keys()){if(this.banks.size<=BANKS_KEPT)break;if(key!==id)this.banks.delete(key);}
  }
  return pending;
 }
 /** Loads a sample's line, resolving once it has decoded (or is known not to be had). Never rejects. */
 load(sample:number):Promise<boolean>{
  const where=scriptSpeechSound(sample);if(!where)return Promise.resolve(false);
  return this.loadBankSound(where.bank,where.sound).then(buffer=>!!buffer);
 }
 /** Shared by mission dialogue and the single-sound requests for pain and scanner speech. */
 loadBankSound(bank:number,sound:number):Promise<AudioBuffer|undefined>{
  if(!Number.isInteger(bank)||bank<this.pack.firstBank||!Number.isInteger(sound)||sound<0||sound>=SOUNDS_PER_BANK)return Promise.resolve(undefined);
  const key=bank*SOUNDS_PER_BANK+sound;
  let pending=this.lines.get(key);
  if(!pending){
   pending=this.bank(bank).then(bytes=>{
    const mp3=bytes&&scriptSpeechMp3(bytes,sound);
    return mp3?decodeAudioWithDeadline(this.decode(mp3.slice().buffer)):undefined;
   }).then(buffer=>{if(buffer&&this.lines.get(key)===pending)this.decoded.set(key,buffer);return buffer;},()=>{if(this.lines.get(key)===pending)this.lines.delete(key);return undefined;});
   this.lines.set(key,pending);
   for(const oldest of this.lines.keys()){
    if(this.lines.size<=this.pack.linesKept)break;
    this.lines.delete(oldest);this.decoded.delete(oldest);
   }
  }
  return pending;
 }
 /** The decoded line, once load has resolved. */
 line(sample:number,index?:number){const where=scriptSpeechSound(sample,index);return where&&this.decoded.get(where.bank*SOUNDS_PER_BANK+where.sound);}
}
