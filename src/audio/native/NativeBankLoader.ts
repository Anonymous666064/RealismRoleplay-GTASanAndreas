import {readSfxBank,sfxPcmSamples} from '../../assets/sfx';
import {stallGuard,watchDownload} from '../../assets/downloadStall';
import type {NativeBankSlots,NativeBankSound} from './NativeSoundManager';
/** eSoundBankSlot values used by the ported entities. */
export const SLOT={frontendGame:0,frontendMenu:1,collisions:2,bulletHits:3,explosions:4,weaponGen:5,weather:6,dummyFirst:7,dummyEnd:17,hornAndSiren:17,copHeli:18,vehicleGen:19,speechFirst:20,playerEngine:40} as const;
/** eSoundBank values used by the ported entities. */
export const BANK={frontendMenu:60,tramD:133,apacheD:13,bulletHits:27,collisions:39,explosions:52,frontendGame:59,horn:74,icevanP:79,rain:105,vehicleGen:138,weapons:143} as const;
export interface NativeBankManifest {version:1;packageSha256:string;banks:{id:number;path:string;dataBytes:number;bytes:number;sounds:number;sha256:string}[]}
type Fetcher=(entry:NativeBankManifest['banks'][number])=>Promise<Uint8Array>;
/** How long a bank that failed to download waits before a request may try it again; after the last, it stays failed. */
const RETRY_WAITS_MS=[5000,20000,60000];
const hex=(b:ArrayBuffer)=>[...new Uint8Array(b)].map(v=>v.toString(16).padStart(2,'0')).join('');
/** The PC banks with the rebuilt ones the PC list lacks; a bank both name stays the PC's. */
export function mergeBanks(pc:NativeBankManifest['banks'],rebuilt:NativeBankManifest['banks']|undefined){
 if(!Array.isArray(rebuilt))return pc;
 const have=new Set(pc.map(b=>b.id));
 return [...pc,...rebuilt.filter(b=>Number.isInteger(b?.id)&&!have.has(b.id))];
}
/** CAEMP3BankLoader bank slots over the packaged GENRL banks (`public/play/audio/banks.json`).
 * A slot keeps its previous bank until the requested bank has been read, as the streaming requests do. */
export class NativeBankLoader implements NativeBankSlots {
 /** `single` is m_BankSlotSound: the one sound a LoadSound request put in the slot, -1 when it holds the whole bank. */
 private slots=Array.from({length:45},()=>({bank:-1,single:-1,sounds:undefined as NativeBankSound[]|undefined}));
 private requests=new Map<number,{bank:number}>();
 private soundRequests=new Map<number,{bank:number;sound:number;done:Promise<void>}>();
 private decoded=new Map<number,Promise<NativeBankSound[]>>();
 readonly failures=new Map<number,string>();
 /** Whole banks supplied by the host outside this manifest. */
 otherBanks?:(bank:number)=>Promise<NativeBankSound[]>;
 /** Single sounds decoded from separate packages such as SCRIPT and PAIN_A, by bank and sound;
  * undefined when the sound cannot be had. */
 otherSound?:(bank:number,sound:number)=>Promise<NativeBankSound|undefined>;
 /** Failed downloads so far, per bank. */
 private attempts=new Map<number,number>();
 constructor(readonly manifest:NativeBankManifest,private fetchBank:Fetcher){
  if(manifest.version!==1||!Array.isArray(manifest.banks))throw new Error('Invalid native audio bank manifest.');
 }
 static async open(base:string){
  const response=await fetch(new URL('banks.json',base));if(!response.ok)throw new Error('Native audio bank manifest unavailable.');
  const manifest=await response.json() as NativeBankManifest;
  // The GENRL banks rebuilt from the iOS port's bundle (scripts/content/package-ios-sound-banks.mjs), in the same PC
  // format and checked the same way; without their list the PC banks still load.
  try{const ios=await fetch(new URL('ios-banks.json',base));if(ios.ok)manifest.banks=mergeBanks(manifest.banks,(await ios.json() as NativeBankManifest).banks);}catch{/* The PC banks alone. */}
  return new NativeBankLoader(manifest,async entry=>{
   if(entry.path!==`bank-${entry.id}.bin`||entry.bytes>8*1024*1024)throw new Error('Invalid native sound bank entry.');
   // Banks load at initialization as in the original, behind the terrain and scene downloads play waits on.
   const guard=stallGuard();
   let bytes:Uint8Array<ArrayBuffer>;
   try {
    const r=await fetch(new URL(entry.path,base),{priority:'low',signal:guard.signal});
    if(!r.ok||!r.body){void r.body?.cancel().catch(()=>{});throw new Error(`Sound bank ${entry.id} unavailable.`);}
    bytes=new Uint8Array(await new Response(watchDownload(r.body,guard)).arrayBuffer());
   } finally {guard.done();}
   if(bytes.length!==entry.bytes||hex(await crypto.subtle.digest('SHA-256',bytes))!==entry.sha256)throw new Error(`Sound bank ${entry.id} checksum mismatch.`);
   return bytes;
  });
 }
 private decode(bank:number){
  let pending=this.decoded.get(bank);
  if(!pending){
   const entry=this.manifest.banks.find(b=>b.id===bank);
   pending=entry?this.fetchBank(entry).then(bytes=>readSfxBank(bytes,entry.dataBytes).map(s=>({samples:sfxPcmSamples(s),sampleRate:s.sampleRate,headroom:s.headroom,loopStart:s.loopStartOffset===0xffffffff?-1:s.loopStartOffset})))
    :this.otherBanks?this.otherBanks(bank):Promise.reject(new Error(`Sound bank ${bank} is not packaged.`));
   this.decoded.set(bank,pending);
   const attempt=pending;
   attempt.then(()=>{this.failures.delete(bank);this.attempts.delete(bank);},e=>{
    this.failures.set(bank,String(e));if(!entry)return;
    // A download that failed is tried again on a later request, after a growing wait; a bank that keeps failing stays failed.
    const tries=(this.attempts.get(bank)??0)+1;this.attempts.set(bank,tries);
    const wait=RETRY_WAITS_MS[tries-1];if(wait===undefined)return;
    setTimeout(()=>{if(this.decoded.get(bank)===attempt)this.decoded.delete(bank);},wait);
   });
  }
  return pending;
 }
 /** LoadSoundBank (0x4E0670). */
 loadSoundBank(bank:number,slot:number){
  if(bank<0||slot<0||slot>=this.slots.length)return;
  this.soundRequests.delete(slot);
  if(this.isWholeBankLoaded(bank,slot)){this.requests.delete(slot);return;}
  if(this.requests.get(slot)?.bank===bank)return;
  const request={bank};
  this.requests.set(slot,request);
  void this.decode(bank).then(sounds=>{
   if(this.requests.get(slot)!==request)return;
   this.requests.delete(slot);this.slots[slot]={bank,single:-1,sounds};
  }).catch(()=>{if(this.requests.get(slot)===request)this.requests.delete(slot);});
 }
 /** LoadSoundBank, resolving once the bank is in that slot (true), or once it cannot be had or another request has
  * taken the slot (false). */
 loadSoundBankAsync(bank:number,slot:number):Promise<boolean>{
  this.loadSoundBank(bank,slot);
  if(this.isWholeBankLoaded(bank,slot))return Promise.resolve(true);
  return this.decode(bank).then(()=>Promise.resolve().then(()=>this.isWholeBankLoaded(bank,slot)),()=>false);
 }
 /** LoadSound (0x4E07A0): one sound of a bank into a slot, which then holds that sound alone. The latest request for a
  * slot wins; one that cannot be had leaves the slot as it was. */
 loadSound(bank:number,sound:number,slot:number){
  if(bank<0||sound<0||slot<0||slot>=this.slots.length)return;
  this.requests.delete(slot);
  if(this.isSoundLoaded(bank,sound,slot)){this.soundRequests.delete(slot);return;}
  const pending=this.soundRequests.get(slot);if(pending&&pending.bank===bank&&pending.sound===sound)return;
  const request={bank,sound,done:Promise.resolve()};this.soundRequests.set(slot,request);
  request.done=(this.otherSound?.(bank,sound)??Promise.resolve(undefined)).then(loaded=>{
   if(this.soundRequests.get(slot)!==request)return;this.soundRequests.delete(slot);
   if(loaded)this.slots[slot]={bank,single:sound,sounds:[loaded]};
  },()=>{if(this.soundRequests.get(slot)===request)this.soundRequests.delete(slot);});
 }
 /** LoadSound, resolving once the sound is in that slot (true), or once it cannot be had or another request has taken
  * the slot (false). */
 async loadSoundAsync(bank:number,sound:number,slot:number):Promise<boolean>{
  this.loadSound(bank,sound,slot);
  const pending=this.soundRequests.get(slot);if(pending&&pending.bank===bank&&pending.sound===sound)await pending.done;
  return this.isSoundLoaded(bank,sound,slot);
 }
 /** Let the last installed audio stay resident and discard a superseded request for this slot. */
 cancelPending(slot:number){this.requests.delete(slot);this.soundRequests.delete(slot);}
 isSoundBankLoaded(bank:number,slot:number){return this.slots[slot]?.bank===bank&&bank>=0;}
 /** A slot can report its sound's bank ID even before it receives the full bank. */
 isWholeBankLoaded(bank:number,slot:number){return this.isSoundBankLoaded(bank,slot)&&this.slots[slot].single<0;}
 /** IsSoundLoaded (0x4E03B0). */
 isSoundLoaded(bank:number,sound:number,slot:number){const s=this.slots[slot];return !!s&&bank>=0&&s.bank===bank&&s.single===sound;}
 /** GetSoundBuffer's choice: a slot holding one sound answers for that sound only. */
 sound(slot:number,sound:number){const s=this.slots[slot];if(!s?.sounds)return undefined;return s.single>=0?(sound===s.single?s.sounds[0]:undefined):s.sounds[sound];}
 loadedBank(slot:number){return this.slots[slot]?.bank??-1;}
 snapshot(){return {slots:this.slots.map((s,i)=>s.bank>=0?[i,s.bank]:undefined).filter(Boolean),pending:this.requests.size,failures:[...this.failures.keys()]};}
}
