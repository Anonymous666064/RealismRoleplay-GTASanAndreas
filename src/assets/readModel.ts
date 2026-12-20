import type {ModelGeometryCache} from './ModelGeometryCache';
import { requireAsset } from './binary';
import { readCollisionFile, type ColModel } from './col';
import { readImgIndex, readImgEntry, type ImgEntry } from './img';
import { decodeModelTextures, TextureDecodeCache } from './modelTextures';
import { readDff } from './dff';
import { textureDictionaryChain } from './ide';
export interface ModelRequest { modelFile?: File; clumpIndex?: number; collisionFile?: File; collisionEntry?: ImgEntry; collisionModels?: ColModel[]; file: File; entry?: ImgEntry; textureFile?: File; textureEntry?: ImgEntry; parents?: [string, string][]; }
/** Lower-cased name → first record of that name, built once per list. A world window reads hundreds of models
 * against the same 16,297 archive entries and 8,255 collision models; a scan per model cost seconds. */
const nameIndexes = new WeakMap<readonly {name:string}[], {length:number;byName:Map<string,unknown>}>();
export function namedIndex<T extends {name:string}>(list: readonly T[]): ReadonlyMap<string, T> {
  let index = nameIndexes.get(list);
  if (!index || index.length !== list.length) {
    const byName = new Map<string,unknown>();
    for (const item of list) { const key = item.name.toLowerCase(); if (!byName.has(key)) byName.set(key, item); }
    index = {length:list.length,byName}; nameIndexes.set(list, index);
  }
  return index.byName as Map<string, T>;
}
const findNamed = <T extends {name:string}>(list: readonly T[], name: string) => namedIndex(list).get(name);
const DICTIONARY_CACHE_LIMIT = 64 * 1024 * 1024;
export class ModelReadCache {
  /** Models read through the cache are bound for rendering, so their DXT rasters stay compressed. */
  readonly decode = new TextureDecodeCache(true);
  private bytes = new Map<number | File, Uint8Array>();
  private size = 0;
  private pending = new Map<number | File, Promise<Uint8Array>>();
  readonly externalDictionaries = new Map<string, File>();
  constructor(readonly file: File, readonly entries: ImgEntry[], external: File[] = [],readonly geometry?:ModelGeometryCache) {
    requireAsset(external.length <= 256 && external.reduce((sum, file) => sum + file.size, 0) <= 128 * 1024 * 1024, 'External scene dictionaries exceed the 256-file or 128 MiB limit.');
    for (const dictionary of external) {
      const name = dictionary.name.toLowerCase();
      requireAsset(name.endsWith('.txd') && name.length > 4 && dictionary.size <= 64 * 1024 * 1024, `Invalid external dictionary: ${dictionary.name}.`);
      requireAsset(!this.externalDictionaries.has(name), `Ambiguous external dictionary: ${dictionary.name}.`);
      this.externalDictionaries.set(name, dictionary);
    }
  }
  matches(file: File, external: File[] = []) {
    return this.file === file && external.length === this.externalDictionaries.size && external.every(file => this.externalDictionaries.get(file.name.toLowerCase()) === file);
  }
  /** Bound source bytes plus decoded pixels across successive world windows.
   * Weak decode keys let evicted dictionary pixels die once scenes release them. */
  trimDecoded() {
    // Count each retained dictionary's pixels directly. Only visit LRU entries a second time when evicting them.
    let retained = this.size;
    for (const bytes of this.bytes.values()) retained += this.decode.pixelBytes.get(bytes) ?? 0;
    for (const [key, bytes] of this.bytes) {
      if (retained <= DICTIONARY_CACHE_LIMIT) break;
      this.bytes.delete(key);
      this.size -= bytes.byteLength;
      retained -= bytes.byteLength + (this.decode.pixelBytes.get(bytes) ?? 0);
    }
    return {dictionaries: this.bytes.size, retainedBytes: retained, pending: this.pending.size};
  }
  async dictionaryFile(file: File) {
    const cached = this.bytes.get(file); if (cached) { this.bytes.delete(file); this.bytes.set(file, cached); return cached; }
    requireAsset(file.size <= 64 * 1024 * 1024, 'This texture dictionary exceeds the 64 MiB import limit.');
    return this.load(file, async () => new Uint8Array(await file.arrayBuffer()));
  }
  private async load(key: number | File, read: () => Promise<Uint8Array>) {
    const existing = this.pending.get(key); if (existing) return existing;
    const task = read().then(bytes => this.retain(key, bytes));
    this.pending.set(key, task);
    try { return await task; } finally { this.pending.delete(key); }
  }
  private retain(key: number | File, bytes: Uint8Array) {
    while (this.size + bytes.byteLength > DICTIONARY_CACHE_LIMIT && this.bytes.size) {
      const [oldKey, old] = this.bytes.entries().next().value!; this.bytes.delete(oldKey); this.size -= old.byteLength;
    }
    this.bytes.set(key, bytes); this.size += bytes.byteLength; return bytes;
  }
  async dictionary(entry: ImgEntry) {
    const cached = this.bytes.get(entry.offset); if (cached) { this.bytes.delete(entry.offset); this.bytes.set(entry.offset, cached); return cached; }
    // Coalesce models sharing a TXD so they also share decoded pixel identity.
    return this.load(entry.offset, () => readImgEntry(this.file, entry));
  }
}
export async function readModel(data: ModelRequest, cache?: ModelReadCache) {
  const file = data.file;
  if (cache?.file !== file) cache = undefined;
  const dictionary = (entry: ImgEntry) => cache && cache.file === file ? cache.dictionary(entry) : readImgEntry(file, entry);
  if ((data.modelFile?.size ?? (!data.entry ? file.size : 0)) > 64 * 1024 * 1024) throw new Error('This model exceeds the 64 MiB import limit.');
  const dictionaryNames: string[] = [], notices: string[] = [];
  // The geometry cache reads (or already holds) the model itself; the bytes are only needed without it or for the repair pass.
  const modelBytes = async () => data.modelFile ? new Uint8Array(await data.modelFile.arrayBuffer()) : data.entry ? await readImgEntry(file, data.entry) : new Uint8Array(await file.arrayBuffer());
  let model;
  try {
    model = cache?.geometry?.file===file?await cache.geometry.read(data.entry,data.modelFile,data.clumpIndex):readDff(await modelBytes(), data.clumpIndex);
  } catch (error) {
    // Corrupt-depot repair pass: retry once with non-finite coordinates zeroed.
    if (!(error instanceof Error) || !error.message.includes('Non-finite model coordinate')) throw error;
    model = readDff(await modelBytes(), data.clumpIndex, true);
    notices.push(`Repaired corrupt model coordinates (non-finite values zeroed): ${model.warnings.filter(w=>w.startsWith('Repaired')).join('; ')||'see model warnings'}.`);
  }
  const textureFile: File | undefined = data.textureFile;
  if (textureFile && textureFile.size > 64 * 1024 * 1024) throw new Error('This texture dictionary exceeds the 64 MiB import limit.');
  const textureBytes = textureFile ? (cache ? await cache.dictionaryFile(textureFile) : new Uint8Array(await textureFile.arrayBuffer())) : data.textureEntry ? await dictionary(data.textureEntry) : null;
  const dictionaries: Uint8Array[] = textureBytes ? [textureBytes] : [];
  if (textureBytes) {
    const base = (textureFile?.name ?? data.textureEntry!.name).replace(/\.txd$/i, '').toLowerCase();
    dictionaryNames.push(`${base}.txd`);
    const chain = textureDictionaryChain(base, new Map(data.parents ?? []));
    let sourceMemory = textureBytes.byteLength;
    const entries = chain.length > 1 ? (cache?.entries ?? (data.entry ? await readImgIndex(file) : [])) : [];
    for (const parent of chain.slice(1)) {
      const external = cache?.externalDictionaries.get(`${parent}.txd`);
      const entry = findNamed(entries, `${parent}.txd`);
      if (!external && !entry) { notices.push(`Missing parent dictionary: ${parent}.txd. Remaining inheritance was not loaded.`); break; }
      sourceMemory += external?.size ?? entry!.length;
      if (sourceMemory > 64 * 1024 * 1024) throw new Error('Texture dictionary chain exceeds the 64 MiB source limit.');
      dictionaries.push(external ? await cache!.dictionaryFile(external) : await dictionary(entry!)); dictionaryNames.push(external?.name ?? entry!.name);
    }
  }
  const textures = dictionaries.length ? decodeModelTextures(model, dictionaries, cache?.decode, dictionaryNames) : [];
  cache?.trimDecoded();
  const collisions = data.collisionModels ?? await readCollisionFile(data.collisionFile, file, data.collisionEntry) ?? model.embeddedCollisions;
  const name = (data.modelFile?.name ?? data.entry?.name ?? file.name).replace(/\.dff$/i, '').toLowerCase();
  // An embedded singleton belongs to its selected clump. Native vehicle COL
  // labels (for example greenwoo_col) need not match the DFF filename.
  const embedded=!!model.embeddedCollisions&&collisions===model.embeddedCollisions;
  const collision = embedded&&collisions!.length===1?collisions![0]:collisions?findNamed(collisions, name):undefined;
  if (collisions && !collision) notices.push(`No collision model named ${name} in the selected COL file.`);
  for(const texture of textures)if(texture.droppedMips?.length)notices.push(`${texture.name}: absent tiny DXT mip levels ${texture.droppedMips.join(', ')} end the mip chain.`);
  for(const texture of textures)if(texture.reconstructedMips?.length)notices.push(`${texture.name}: reconstructed absent tiny DXT mip levels ${texture.reconstructedMips.join(', ')} from the preceding level; original tail pixels unavailable.`);
  const collisionSource = data.collisionFile?.name ?? (data.collisionEntry ? `${file.name} / ${data.collisionEntry.name}` : collisions===model.embeddedCollisions&&collision ? `${data.modelFile?.name??data.entry?.name??file.name} / embedded COL` : undefined);
  return { model, textures, dictionaryNames, notices, collision, collisionSource };
}
