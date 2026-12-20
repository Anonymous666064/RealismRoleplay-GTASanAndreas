/** Static scene packages preserve typed native buffers and local environment files. */
import {stallGuard} from './downloadStall';

export interface PreloadedScenePack {response:Promise<Response>;controller:AbortController}

const arrays={Uint8Array,Uint8ClampedArray,Uint16Array,Uint32Array,Int8Array,Int16Array,Int32Array,Float32Array,Float64Array};
/** Uint8Array.fromBase64 where the browser has it: the start package's buffers took about 540 ms through
 * Uint8Array.from(atob(...)) with a per-character callback, and take about 6 ms this way. */
const nativeFromBase64=(Uint8Array as unknown as {fromBase64?:(text:string)=>Uint8Array<ArrayBuffer>}).fromBase64;
function fromBase64(text:string){
 if(nativeFromBase64)return nativeFromBase64.call(Uint8Array,text);
 const binary=atob(text),bytes=new Uint8Array(binary.length);
 for(let i=0;i<binary.length;i++)bytes[i]=binary.charCodeAt(i);
 return bytes;
}
/** Version 2 (inside the gzip stream): MAGIC, a little-endian u32 byte length of the JSON {version:2, buffers:
 * [[offset, length], ...], scene}, the JSON, then the buffers themselves, offsets counted from the JSON's end.
 * Version 1 was the JSON alone with every buffer as a base64 string: the start package took 1.5 MB more gzip and
 * parsed a 24 MB JSON document to get at 17.5 MB of buffers. */
const MAGIC=[0x57,0x47,0x53,0x50];// "WGSP"
const MAX_SCENE_BYTES = 256 * 1024 * 1024;
type SceneBytes = Uint8Array<ArrayBuffer>;
type SceneData = { scene: unknown; buffers: SceneBytes[] };
const EMPTY_BYTES = new Uint8Array(0);

function joinChunks(chunks: readonly SceneBytes[], length: number) {
  const result = new Uint8Array(length);
  let offset = 0;
  for (const chunk of chunks) {
    result.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return result;
}

/** Retain the current decompression chunk and only the parts of the field being read. */
class ScenePackStream {
  private chunk = EMPTY_BYTES;
  private size = 0;

  constructor(private readonly reader: ReadableStreamDefaultReader<SceneBytes>) {}

  private async pull() {
    for (;;) {
      const { done, value } = await this.reader.read();
      if (done) return false;
      if (!value.byteLength) continue;
      this.size += value.byteLength;
      if (this.size > MAX_SCENE_BYTES) throw new Error('Scene package exceeds its memory limit.');
      this.chunk = value;
      return true;
    }
  }

  private take(length: number) {
    const part = this.chunk.subarray(0, length);
    this.chunk = length === this.chunk.byteLength ? EMPTY_BYTES : this.chunk.subarray(length);
    return part;
  }

  async read(length: number, truncated: string): Promise<SceneBytes> {
    if (length <= this.chunk.byteLength) return this.take(length).slice();
    const first = this.take(this.chunk.byteLength);
    const parts = [first];
    let missing = length - first.byteLength;
    while (missing > 0) {
      if (!await this.pull()) throw new Error(truncated);
      const count = Math.min(missing, this.chunk.byteLength);
      parts.push(this.take(count));
      missing -= count;
    }
    // Allocate only once the bytes are available. The table alone cannot
    // cause a large buffer allocation.
    return joinChunks(parts, length);
  }

  /** The legacy encoding is a single JSON document. */
  async readLegacy(prefix: SceneBytes, decoder: TextDecoder) {
    const text = [decoder.decode(prefix, { stream: true })];
    do {
      text.push(decoder.decode(this.take(this.chunk.byteLength), { stream: true }));
    } while (await this.pull());
    text.push(decoder.decode());
    return text.join('');
  }

  /** Read to the end so gzip validation still covers the entire response. */
  async finish() {
    while (await this.pull()) this.chunk = EMPTY_BYTES;
    this.chunk = EMPTY_BYTES;
  }
}

/** The uncompressed version 2 package: `scene` refers to `buffers` by index ({$native, buffer, ...}). */
export function encodeScenePack(scene:unknown,buffers:readonly Uint8Array[]){
 const table:[number,number][]=[];let offset=0;for(const buffer of buffers){table.push([offset,buffer.length]);offset+=buffer.length;}
 const json=new TextEncoder().encode(JSON.stringify({version:2,buffers:table,scene}));
 const bytes=new Uint8Array(8+json.length+offset);bytes.set(MAGIC);new DataView(bytes.buffer).setUint32(4,json.length,true);bytes.set(json,8);
 let at=8+json.length;for(const buffer of buffers){bytes.set(buffer,at);at+=buffer.length;}
 return bytes;
}
async function decodeScenePack(reader: ReadableStreamDefaultReader<SceneBytes>): Promise<SceneData> {
  const stream = new ScenePackStream(reader);
  const decoder = new TextDecoder();
  const prefix = await stream.read(MAGIC.length, 'Truncated scene package.');
  if (!MAGIC.every((byte, index) => prefix[index] === byte)) {
    const pack = JSON.parse(await stream.readLegacy(prefix, decoder));
    if (pack.version !== 1 || !Array.isArray(pack.buffers)) throw new Error('Unsupported scene package.');
    return { scene: pack.scene, buffers: (pack.buffers as string[]).map(fromBase64) };
  }

  const length = new DataView((await stream.read(4, 'Truncated scene package.')).buffer).getUint32(0, true);
  const bodyLimit = MAX_SCENE_BYTES - 8 - length;
  if (bodyLimit < 0) throw new Error('Scene package exceeds its memory limit.');
  const pack = JSON.parse(decoder.decode(await stream.read(length, 'Truncated scene package.')));
  if (pack.version !== 2 || !Array.isArray(pack.buffers)) throw new Error('Unsupported scene package.');

  let contiguous = true, previousEnd = 0, bodyEnd = 0;
  for (const range of pack.buffers) {
    if (!Array.isArray(range)) throw new Error('Invalid scene buffer.');
    const [offset, size] = range;
    if (!Number.isSafeInteger(offset) || !Number.isSafeInteger(size) || offset < 0 || size < 0 || offset + size > bodyLimit) {
      throw new Error('Invalid scene buffer.');
    }
    if (offset !== previousEnd) contiguous = false;
    previousEnd = offset + size;
    bodyEnd = Math.max(bodyEnd, previousEnd);
  }

  const table = pack.buffers as [number, number][];
  let buffers: SceneBytes[];
  if (contiguous) {
    buffers = [];
    for (const [, size] of table) buffers.push(await stream.read(size, 'Invalid scene buffer.'));
  } else {
    // Older readers also accepted gaps, reordered entries and overlapping
    // ranges. Preserve their separate ArrayBuffers and original index order.
    const body = await stream.read(bodyEnd, 'Invalid scene buffer.');
    buffers = table.map(([offset, size]) => body.slice(offset, offset + size));
  }
  await stream.finish();
  return { scene: pack.scene, buffers };
}
/** `early`: a request for the same URL already on its way (index.html starts the bundled one with the page). */
/** `onProgress` hears the package's bytes as they arrive, against the download's length when the server gives it. */
export async function readScenePack(url:string,early?:PreloadedScenePack,onProgress?:(received:number,total:number|undefined)=>void,
 keep?:(url:string,response:Response)=>Promise<void>){
 const guard=stallGuard();
 const abortPreload=()=>early?.controller.abort(guard.signal.reason);
 if(early)guard.signal.addEventListener('abort',abortPreload,{once:true});
 let data: SceneData,copy:Response|undefined;
 let reader:ReadableStreamDefaultReader<Uint8Array<ArrayBuffer>>|undefined;
 try{
  const response=await (early?.response??fetch(url,{signal:guard.signal}));
  if(!response.ok)throw new Error(`Scene download failed (${response.status}).`);
  if(!response.body)throw new Error('Scene download is empty.');
  guard.alive();
  // Only an uncontrolled first visit keeps a second branch of the
  // compressed stream. Never replace a good entry with a partial pack.
  if(keep&&response.status===200&&!/\bno-store\b/i.test(response.headers.get('cache-control')??''))copy=response.clone();
  const length=Number(response.headers.get('content-length')),total=Number.isFinite(length)&&length>0&&!response.headers.get('content-encoding')?length:undefined;
  let received=0;
  const counted=response.body.pipeThrough(new TransformStream<Uint8Array<ArrayBuffer>,Uint8Array<ArrayBuffer>>({transform(chunk,out){
   if(chunk.byteLength){guard.alive();received+=chunk.byteLength;onProgress?.(received,total);}
   out.enqueue(chunk);
  }}),{signal:guard.signal});
  reader=counted.pipeThrough(new DecompressionStream('gzip')).getReader();
  data = await decodeScenePack(reader);
 }catch(error){
  void copy?.body?.cancel(error).catch(()=>{});
  void reader?.cancel(error).catch(() => {});
  if(guard.signal.aborted)throw new Error('Scene download stalled.',{cause:error});
  throw error;
 }finally{
  guard.done();guard.signal.removeEventListener('abort',abortPreload);reader?.releaseLock();
 }
 const {scene,buffers}=data;
 function decode(value:any):any{
  if(!value||typeof value!=='object')return value;
  if(value.$native){
   const raw=buffers[value.buffer];if(!raw)throw new Error('Missing scene buffer.');
   if(value.$native==='File')return new File([raw],value.name,{type:value.type});
   const ArrayType=arrays[value.$native as keyof typeof arrays];if(!ArrayType)throw new Error('Unsupported scene buffer.');
   return new ArrayType(raw.buffer,value.offset,value.length/ArrayType.BYTES_PER_ELEMENT);
  }
  // The parsed JSON belongs to this load. Replace its buffer descriptors in
  // place instead of building a second copy of every plain object and array.
  for (const key of Object.keys(value)) value[key] = decode(value[key]);
  return value;
 }
 const result=decode(scene);
 // Cache writes are optional and must not delay play or retry a valid
 // download in private browsing or when the storage quota is exhausted.
 if(copy&&keep)void keep(url,copy).catch(()=>{});
 return result;
}
