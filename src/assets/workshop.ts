import type { ImgEntry } from './img';
import type { NativeTexture } from './txd';
import { WORKSHOP_ARCHIVE_LIMIT, WorkshopArchive } from './workshopArchive';
import './workshop.css';
type Metadata = Omit<NativeTexture, 'mips' | 'palette'> & { levels: { width: number; height: number; bytes: number }[] };
const element = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const fileInput = element<HTMLInputElement>('asset-file'), status = element('status');
const entriesSelect = element<HTMLSelectElement>('entries'), textureSelect = element<HTMLSelectElement>('textures'), mipSelect = element<HTMLSelectElement>('mip');
const stage = element('texture-stage'), canvas = element<HTMLCanvasElement>('pixels'), empty = element('empty');
let worker: Worker | null = null, request = 0, entries: ImgEntry[] = [], textures: Metadata[] = [];
let archiveSearch: WorkshopArchive | undefined;
function message(text: string, error = false) { status.textContent = text; status.classList.toggle('error', error); }
function showPlaceholder(text: string, busy = false) {
  stage.setAttribute('aria-busy', String(busy));
  canvas.hidden = true;
  empty.hidden = false;
  element('preview-message').textContent = text;
  element('displayed-mip').textContent = '';
}
function reset() {
  worker?.terminate(); worker = null; request++; entries = []; textures = [];
  archiveSearch = undefined;
  for (const id of ['archive', 'dictionary', 'texture-preview']) element(id).hidden = true;
  showPlaceholder('The selected texture will appear here.');
  entriesSelect.replaceChildren(); textureSelect.replaceChildren(); mipSelect.replaceChildren();
  canvas.width = canvas.height = 1;
  element<HTMLInputElement>('search').value = '';
}
function send(action: string, values: Record<string, unknown> = {}) { worker?.postMessage({ id: ++request, action, ...values }); }
function listEntries() {
  if (!archiveSearch) return;
  const prior = entriesSelect.value;
  const selected = prior === '' ? undefined : Number(prior);
  const { matches, total } = archiveSearch.search('.txd', element<HTMLInputElement>('search').value, selected);
  entriesSelect.replaceChildren(...matches.map(({ entry, index }) => new Option(entry.name, String(index))));
  entriesSelect.size = Math.min(8, Math.max(2, matches.length));
  element('entry-count').textContent = total === 0 ? 'No matching dictionaries.' :
    `${total} ${total === 1 ? 'dictionary' : 'dictionaries'}${total > WORKSHOP_ARCHIVE_LIMIT ? ' · narrow your search to see more' : ''}`;
  entriesSelect.value = prior;
  if (entriesSelect.selectedIndex < 0 && matches.length) entriesSelect.selectedIndex = 0;
  element<HTMLButtonElement>('open-entry').disabled = matches.length === 0;
}
function decode() {
  const index = textureSelect.selectedIndex, texture = textures[index]; if (!texture) return;
  const text = `Decoding ${texture.name || 'unnamed texture'}…`;
  showPlaceholder(text, true);
  message(text);
  send('decode', { index, level: Number(mipSelect.value) });
}
function selectTexture() {
  const texture = textures[textureSelect.selectedIndex]; if (!texture) return;
  mipSelect.replaceChildren(...texture.levels.map((m, i) => new Option(`${i} · ${m.width} × ${m.height}`, String(i))));
  // Large textures initially open at a bounded preview size; every source mip remains selectable.
  const initial = texture.levels.findIndex(m => Math.max(m.width, m.height) <= 1024); mipSelect.selectedIndex = Math.max(0, initial);
  element('texture-name').textContent = texture.name || '(unnamed texture)';
  element('metadata').textContent = `${texture.width} × ${texture.height} · ${texture.format} · ${texture.levels.length} mip levels · Alpha ${texture.hasAlpha ? 'yes' : 'no'} · Filter ${texture.filter} · Address U/V ${texture.addressU}/${texture.addressV}${texture.mask ? ` · Mask ${texture.mask}` : ''}`;
  element('texture-preview').hidden = false;
  decode();
}
fileInput.onchange = () => {
  const file = fileInput.files?.[0]; if (!file) return;
  reset();
  showPlaceholder('Reading the local file…', true);
  message(`Reading ${file.name} locally…`);
  const current = worker = new Worker(new URL('./import.worker.ts', import.meta.url), { type: 'module' });
  current.onmessage = ({ data }) => {
    if (worker !== current || data.id !== request) return;
    if (data.kind === 'error') {
      showPlaceholder(textures.length ? 'Preview unavailable. Choose another texture or mip level.' : 'Preview unavailable. Choose another source.');
      message(data.message, true);
      return;
    }
    if (data.kind === 'archive') {
      entries = data.entries;
      archiveSearch = new WorkshopArchive(entries);
      element('archive').hidden = false;
      listEntries();
      showPlaceholder(archiveSearch.count('.txd') ? 'Choose a texture dictionary.' : 'This archive contains no texture dictionaries.');
      message(`${file.name}: ${entries.length} archive entries. ${archiveSearch.count('.txd') ? 'Select a texture dictionary.' : 'No texture dictionaries found.'}`);
    } else if (data.kind === 'dictionary') {
      textures = data.textures; element('dictionary').hidden = false;
      textureSelect.replaceChildren(...textures.map((t, i) => new Option(t.name || '(unnamed texture)', String(i))));
      textureSelect.size = Math.min(8, Math.max(2, textures.length));
      if (textures.length) {
        textureSelect.selectedIndex = 0; selectTexture();
      } else {
        showPlaceholder('This dictionary contains no textures.');
        message('This dictionary contains no textures.');
      }
    } else if (data.kind === 'pixels') {
      canvas.width = data.width; canvas.height = data.height;
      canvas.getContext('2d')!.putImageData(new ImageData(data.pixels, data.width, data.height), 0, 0);
      canvas.style.width = `${Math.min(512, Math.max(data.width, 256))}px`;
      element('displayed-mip').textContent = `Mip ${mipSelect.value} · ${data.width} × ${data.height} px`;
      stage.setAttribute('aria-busy', 'false');
      canvas.hidden = false;
      empty.hidden = true;
      message(`${textures[textureSelect.selectedIndex].name || 'Unnamed texture'} · mip ${mipSelect.value} decoded locally.`);
    }
  };
  current.onerror = () => {
    if (worker !== current) return;
    reset(); fileInput.value = '';
    showPlaceholder('Preview unavailable. Reopen the local file to retry.');
    message('The asset worker could not finish. Select the file again to retry.', true);
  };
  send('open', { file });
};
function openDictionary() {
  if (entriesSelect.selectedIndex < 0) return;
  textures = []; textureSelect.replaceChildren(); element('dictionary').hidden = true; element('texture-preview').hidden = true;
  showPlaceholder('Reading texture dictionary…', true);
  message(`Reading ${entries[Number(entriesSelect.value)].name}…`); send('dictionary', { index: Number(entriesSelect.value) });
}
element('open-entry').onclick = openDictionary;
const search = element<HTMLInputElement>('search');
search.oninput = listEntries;
search.onkeydown = entriesSelect.onkeydown = event => {
  if (event.key !== 'Enter') return;
  event.preventDefault();
  openDictionary();
};
entriesSelect.ondblclick = openDictionary;
textureSelect.onchange = selectTexture; mipSelect.onchange = decode;
element<HTMLInputElement>('smooth').onchange = event => { element('pixels').style.imageRendering = (event.target as HTMLInputElement).checked ? 'auto' : 'pixelated'; };
element('clear').onclick = () => { reset(); fileInput.value = ''; message('Local file cleared. Choose another file to continue.'); };
window.addEventListener('pagehide', event => { if (!event.persisted) worker?.terminate(); });

// Enable selection only after the change handler and preview controls are ready.
fileInput.disabled = false;
if (fileInput.files?.length) fileInput.dispatchEvent(new Event("change"));
