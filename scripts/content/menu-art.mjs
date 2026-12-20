// Read the owner's local Android menu database. Only the top mip is used by the title UI.
import { execFileSync } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import titleArt from '../../src/ui/mobileTitleArt.json' with {type:'json'};
import { runnerImport } from 'vite';
import { elementSize, encodePng, runLengthDecode } from './mobileTextureDatabase.mjs';

const apk = process.argv[2];
if (!apk) throw Error('Pass the path to your Android APK');
const read = ext => execFileSync('unzip', ['-p', apk, 'assets/texdb/menu/menu.' + ext], {maxBuffer: 16 << 20});
const toc = read('dxt.toc'), data = read('dxt.dat');
const names = Array.from(read('txt').toString().matchAll(/^"(menu_\w+|mobilesc\d+)"/gm), m => m[1]);
if (toc.length !== 4 * (names.length + 1) || toc.readUInt32LE() !== data.length) throw Error('Invalid menu index');
const { module: { decodeDxt } } = await runnerImport('./src/assets/dxt.ts');
const titleTextures = Object.values(titleArt).flat();
const dir = 'public/play/menu';
mkdirSync(dir, {recursive: true});
for (const sprite of titleTextures) {
  const name = 'menu_' + sprite, i = names.indexOf(name);
  if (i < 0) throw Error('Missing ' + name);
  const at = toc.readUInt32LE(4 + i * 4);
  const type = data.readUInt16LE(at + 2), width = data.readUInt16LE(at + 4), height = data.readUInt16LE(at + 6) & 32767;
  const format = ({0x83f0:'DXT1', 0x83f1:'DXT1', 0x83f2:'DXT3', 0x83f3:'DXT5'})[type];
  if (!format || !width || !height || width > 2048 || height > 2048) throw Error('Unexpected menu entry ' + name);
  const element = elementSize(type), size = Math.ceil(width/4) * Math.ceil(height/4) * element;
  const marker = data.readUInt32LE(at + 12);
  let total = size;
  if (data.readUInt16LE(at + 6) & 32768) {
    for (let w=width, h=height; w+h>2;) {
      w=Math.max(1,w>>1); h=Math.max(1,h>>1);
      total += Math.ceil(w/4)*Math.ceil(h/4)*element;
    }
  }
  const end = at + 12 + data.readUInt32LE(at + 8);
  if (end > data.length || end <= at + 12) throw Error('Bad extent for ' + name);
  const decoded = marker ? runLengthDecode(data, at + 16, total, element, marker) : undefined;
  if ((decoded?.end ?? at + 12 + total) !== end) throw Error('Bad texture size for ' + name);
  const bytes = (decoded?.bytes ?? data.subarray(at + 12, end)).subarray(0, size);
  const rgba = decodeDxt(bytes, width, height, format);
  writeFileSync(dir + '/' + sprite + '.png', encodePng(width, height, rgba));
}
