import {expect,test,vi} from 'vitest';
import {gzipSync} from 'node:zlib';
import {encodeScenePack,readScenePack} from '../src/assets/scenePack';
import {WORLD_STALL_MS} from '../src/assets/downloadStall';

const preload=(response:Response)=>({response:Promise.resolve(response),controller:new AbortController()});
const read=(bytes:Uint8Array)=>readScenePack('unused',preload(new Response(gzipSync(bytes))));
const positions=new Float32Array([1.5,-2,3.25,4]),file=new TextEncoder().encode('2dfx');
// Two views of one buffer, as the builder shares a geometry's buffer between its attributes.
const shared=new Uint16Array([7,8,9,10]);
const scene={parts:[{name:'grove',positions:{$native:'Float32Array',buffer:0,offset:0,length:16},index:{$native:'Uint16Array',buffer:2,offset:2,length:4},
 all:{$native:'Uint16Array',buffer:2,offset:0,length:8},texture:{$native:'File',name:'grove.txd',type:'application/octet-stream',buffer:1}}],spawn:{x:2495,z:1687}};

test('version 2 packages carry their buffers after the JSON and decode to the same typed values',async()=>{
 const pack=await read(encodeScenePack(scene,[new Uint8Array(positions.buffer),file,new Uint8Array(shared.buffer)]));
 const part=pack.parts[0];
 expect([...part.positions]).toEqual([...positions]);
 expect([...part.index]).toEqual([8,9]);expect([...part.all]).toEqual([7,8,9,10]);
 // Every buffer has its own ArrayBuffer; views of the same one share it.
 expect(part.index.buffer).toBe(part.all.buffer);expect(part.positions.buffer.byteLength).toBe(16);
 expect(part.texture.name).toBe('grove.txd');expect(new TextDecoder().decode(await part.texture.arrayBuffer())).toBe('2dfx');
 expect(pack.spawn).toEqual({x:2495,z:1687});
});

test('version 1 packages (base64 buffers inside the JSON) still read',async()=>{
 const b64=(bytes:Uint8Array)=>Buffer.from(bytes).toString('base64');
 const label='Étage 🌴 '.repeat(6_000);
 const json=JSON.stringify({version:1,buffers:[b64(new Uint8Array(positions.buffer)),b64(file),b64(new Uint8Array(shared.buffer))],scene:{...scene,label}});
 const pack=await read(new TextEncoder().encode(json));
 expect([...pack.parts[0].positions]).toEqual([...positions]);expect([...pack.parts[0].index]).toEqual([8,9]);
 expect(pack.label).toBe(label);
});

test('a buffer table reaching past the package is refused',async()=>{
 const bytes=encodeScenePack(scene,[new Uint8Array(positions.buffer),file,new Uint8Array(shared.buffer)]);
 await expect(read(bytes.subarray(0,bytes.length-3))).rejects.toThrow('Invalid scene buffer');
});

test('version 2 reads metadata and buffers spanning decompression chunks', async () => {
 const pixels = Uint8Array.from({ length: 97_531 }, (_, index) => (index * 7) & 255);
 const description = 'a'.repeat(40_000);
 const source = encodeScenePack({
  description,
  pixels: { $native: 'Uint8Array', buffer: 0, offset: 0, length: pixels.length },
  tail: { $native: 'Uint8Array', buffer: 1, offset: 0, length: 3 },
 }, [pixels, Uint8Array.of(7, 8, 9)]);
 const unpacked = await read(source);
 expect(unpacked.description).toBe(description);
 expect(unpacked.pixels).toEqual(pixels);
 expect(unpacked.pixels.buffer.byteLength).toBe(pixels.length);
 expect([...unpacked.tail]).toEqual([7, 8, 9]);
});

test('reordered and overlapping table entries preserve independent buffers', async () => {
 const left = { $native: 'Uint8Array', buffer: 0, offset: 0, length: 3 };
 const right = { ...left, buffer: 1 };
 const source = encodeScenePack({ left, right }, [Uint8Array.of(10, 11, 12), Uint8Array.of(13, 14, 15)]);
 const length = new DataView(source.buffer).getUint32(4, true);
 const manifest = new TextDecoder().decode(source.subarray(8, 8 + length));
 const reordered = new TextEncoder().encode(manifest.replace('[[0,3],[3,3]]', '[[3,3],[1,3]]'));
 expect(reordered.byteLength).toBe(length);
 source.set(reordered, 8);

 const unpacked = await read(source);
 expect([...unpacked.left]).toEqual([13, 14, 15]);
 expect([...unpacked.right]).toEqual([11, 12, 13]);
 unpacked.left[0] = 77;
 expect([...unpacked.right]).toEqual([11, 12, 13]);
});

test('a complete buffer table still requires the gzip footer to validate', async () => {
 const bytes = gzipSync(encodeScenePack(scene, [new Uint8Array(positions.buffer), file, new Uint8Array(shared.buffer)]));
 bytes[bytes.length - 8] ^= 0xff;
 await expect(readScenePack('unused', preload(new Response(bytes)))).rejects.toThrow();
});

test('the download reports its bytes as they arrive, against the length the server gives',async()=>{
 const gz=gzipSync(encodeScenePack(scene,[new Uint8Array(positions.buffer),file,new Uint8Array(shared.buffer)]));
 // Sent in small pieces, as a slow connection delivers it.
 const body=new ReadableStream<Uint8Array>({start(c){for(let at=0;at<gz.length;at+=16)c.enqueue(gz.subarray(at,at+16));c.close();}});
 const seen:[number,number|undefined][]=[];
 const pack=await readScenePack('unused',preload(new Response(body,{headers:{'content-length':String(gz.length)}})),(received,total)=>seen.push([received,total]));
 expect(pack.spawn).toEqual({x:2495,z:1687});
 expect(seen.length).toBeGreaterThan(2);expect(seen.at(-1)).toEqual([gz.length,gz.length]);
 expect(seen.every(([r],i)=>i===0||r>seen[i-1][0])).toBe(true);
 // No length from the server: the bytes alone.
 const unsized:[number,number|undefined][]=[];
 await readScenePack('unused',preload(new Response(gz)),(r,t)=>unsized.push([r,t]));
 expect(unsized.at(-1)?.[1]).toBeUndefined();
});

test('a start package that never sends headers times out',async()=>{
 vi.useFakeTimers();
 const fetch=vi.fn<typeof globalThis.fetch>().mockImplementation((_url,options)=>new Promise((_,reject)=>{
  const signal=options?.signal;
  signal?.addEventListener('abort',()=>reject(signal.reason),{once:true});
 }));
 vi.stubGlobal('fetch',fetch);
 try{
  const download=readScenePack('unused').catch(error=>error);
  await vi.advanceTimersByTimeAsync(WORLD_STALL_MS);
  expect(fetch.mock.calls[0][1]?.signal?.aborted).toBe(true);
  expect(await download).toMatchObject({message:'Scene download stalled.'});
 }finally{vi.unstubAllGlobals();vi.useRealTimers();}
});

test('received bytes extend the deadline for a preloaded package before a stalled body is canceled',async()=>{
 vi.useFakeTimers();
 let input!:ReadableStreamDefaultController<Uint8Array<ArrayBuffer>>,canceled=false;
 const early=preload(new Response(new ReadableStream<Uint8Array<ArrayBuffer>>({start(controller){input=controller;},cancel(){canceled=true;}})));
 const progress=vi.fn();
 try{
  const download=readScenePack('unused',early,progress).catch(error=>error);
  await vi.advanceTimersByTimeAsync(WORLD_STALL_MS-1);
  input.enqueue(Uint8Array.of(0x1f,0x8b));
  await vi.advanceTimersByTimeAsync(1);
  expect(progress).toHaveBeenCalledWith(2,undefined);
  expect(early.controller.signal.aborted).toBe(false);
  await vi.advanceTimersByTimeAsync(WORLD_STALL_MS);
  expect(early.controller.signal.aborted).toBe(true);
  expect(await download).toMatchObject({message:'Scene download stalled.'});
  expect(canceled).toBe(true);
 }finally{vi.useRealTimers();}
});

test('only successfully decoded full scenes seed the first refresh and storage failures do not retry them',async()=>{
 const gz=gzipSync(encodeScenePack({ready:true},[])),url='https://game.test/play/world-start.scene.bin';
 const store=vi.fn(async(_url:string,_response:Response)=>{throw new Error('quota');});
 const download=(response:Response)=>readScenePack(url,preload(response),undefined,store);
 await expect(download(new Response(gz,{headers:{etag:'"world"'}}))).resolves.toEqual({ready:true});
 expect(store).toHaveBeenCalledOnce();
 const [key,copy]=store.mock.calls[0];
 expect(key).toBe(url);
 expect(copy.headers.get('etag')).toBe('"world"');
 expect(new Uint8Array(await copy.arrayBuffer())).toEqual(new Uint8Array(gz));
 await expect(download(new Response(gz.subarray(0,gz.length-1)))).rejects.toThrow();
 await expect(download(new Response(gzipSync(encodeScenePack({$native:'File',buffer:0},[]))))).rejects.toThrow();
 await download(new Response(gz,{status:206}));
 await download(new Response(gz,{headers:{'cache-control':'private, no-store'}}));
 expect(store).toHaveBeenCalledOnce();
});
