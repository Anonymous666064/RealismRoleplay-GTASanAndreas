/* The stream packs' tracks the browser has: the AMBIENCE, BEATS and AA packs, packaged from the iOS port's .osw packs
 * by scripts/content/package-stream-tracks.mjs into public/play/audio/streams/ as one MP3 per track. */
import type {TrackBeat} from '../engine/ScmCutsceneTrack';
import {stallGuard,watchDownload} from '../assets/downloadStall';
import {decodeAudioWithDeadline} from './decodeAudioWithDeadline';
export interface StreamTrackManifest {version:1;tracks:{id:number;path:string;bytes:number;sha256:string;beats:TrackBeat[]}[]}
interface StreamTrack {buffer?:AudioBuffer;beats:readonly TrackBeat[]}
const hex=(b:ArrayBuffer)=>[...new Uint8Array(b)].map(v=>v.toString(16).padStart(2,'0')).join('');
/** Fetches and decodes stream tracks by id, once each, with their beats (TRKHEAD.DAT's, packaged in the manifest).
 * A track that cannot be had loads as nothing. */
export class StreamTracks {
 private manifest?:Promise<StreamTrackManifest|undefined>;
 private tracks=new Map<number,Promise<StreamTrack|undefined>>();
 constructor(private base:string,private decode:(mp3:ArrayBuffer)=>Promise<AudioBuffer>,private fetcher:typeof fetch=(...a)=>fetch(...a)){}
 private async download(path:string,fresh=false){
  const guard=stallGuard();
  try{
   const response=await this.fetcher(new URL(path,this.base),{signal:guard.signal,cache:fresh?'reload':'default'});
   if(!response.ok||!response.body){
    void response.body?.cancel().catch(()=>{});
    throw new Error(`Audio stream ${path} unavailable (${response.status}).`);
   }
   return await new Response(watchDownload(response.body,guard)).arrayBuffer();
  }finally{guard.done();}
 }
 private readManifest(fresh:boolean){
  if(!fresh&&this.manifest)return this.manifest;
  const pending=this.download('streams.json',fresh).then(bytes=>{
   const m=JSON.parse(new TextDecoder().decode(bytes)) as StreamTrackManifest;
   if(m?.version!==1||!Array.isArray(m.tracks))throw new Error('Invalid stream track manifest.');
   return m;
  }).catch(()=>{
   if(this.manifest===pending)this.manifest=undefined;
   return undefined;
  });
  return this.manifest=pending;
 }
 /** Rhythm games can keep their timing from the manifest when the audio file is unavailable. */
 loadBeatTrack(id:number,fresh=false):Promise<StreamTrack|undefined>{
  let pending=fresh?undefined:this.tracks.get(id);
  if(!pending){
   pending=this.readManifest(fresh).then(async manifest=>{
    if(!manifest){
     if(this.tracks.get(id)===pending)this.tracks.delete(id);
     return undefined;
    }
    const entry=manifest.tracks.find(t=>t?.id===id);
    if(!entry||entry.path!==`track-${id}.mp3`)return undefined;
    const beats=Array.isArray(entry.beats)?entry.beats:[];
    try{
     const bytes=await this.download(entry.path,fresh);
     if(bytes.byteLength!==entry.bytes||hex(await crypto.subtle.digest('SHA-256',bytes))!==entry.sha256)throw new Error(`Stream track ${id} checksum mismatch.`);
     return {buffer:await decodeAudioWithDeadline(this.decode(bytes)),beats};
    }catch{
     if(this.tracks.get(id)===pending)this.tracks.delete(id);
     return {beats};
    }
   });
   this.tracks.set(id,pending);
  }
  return pending;
 }
 async load(id:number){
  const track=await this.loadBeatTrack(id);
  if(track?.buffer)return {buffer:track.buffer,beats:track.beats};
 }
 /** A track decoded without being kept, unless it already is: the radio's come and go, and the AA pack alone decodes
  * to some 80 MB. */
 loadOnce(id:number){
  const kept=this.tracks.has(id),pending=this.load(id);
  if(!kept)this.tracks.delete(id);
  return pending;
 }
}
