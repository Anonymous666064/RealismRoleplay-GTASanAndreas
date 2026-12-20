// Regenerate review indexes under artifacts, leaving the published snapshot untouched.
// Run the port census in the same output directory first. See docs/research/gameplay-audit.
import { execFileSync } from 'node:child_process';
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { parseSync } from 'rolldown/utils';
import { withSources } from '../port/ts.mjs';

const output = process.argv[2] ?? 'artifacts/gameplay-audit';
mkdirSync(output, { recursive: true });
const census = JSON.parse(readFileSync(output + '/census.json', 'utf8'));
const status = new Map(census.queue.map((q) => [q.name, q.status]));
const review = readFileSync('docs/research/gameplay-audit/commands.md', 'utf8');
const commands = new Map();
const expected = new Map();
for (const line of review.split('\n')) {
  const row = line.match(/^\| (\w+) \| \[`([A-Z0-9_]+)`\]/);
  if (!row) continue;
  const [, verdict, name] = row;
  if (commands.has(name)) throw Error('Duplicate command row for ' + name);
  const columns = line.split('|').map((value) => value.trim());
  commands.set(name, verdict);
  expected.set(name, { count: Number(columns[3].replaceAll(',', '')), first: columns[4].replaceAll('`', '') });
}
if (!commands.size) throw Error('Could not read the command table');
function write(name, rows) {
  writeFileSync(output + '/' + name + '.tsv', rows.map((row) => row.join('\t')).join('\n') + '\n');
}

// Parse the entire tree. The comment column is a search aid, not a defect count.
const inventory = [
  ['file', 'lines', 'review_method', 'functions_including_callbacks', 'comment_matches', 'comment_line_ranges'],
];
const sourcePaths = execFileSync('git', ['ls-files', '-z', 'src'], { encoding: 'utf8' })
  .split('\0')
  .filter(Boolean);
const flags =
  /\b(?:unimplemented|stand-in|not (?:yet )?(?:ported|simulated|supported|modelled|implemented)|authored|unsupported|approximation|placeholder|does nothing|not drawn|stubbed|todo|fixme)\b/i;
for (const path of sourcePaths) {
  const text = readFileSync(path, 'utf8');
  const lines = text.split('\n').length - Number(text.endsWith('\n'));
  if (!path.endsWith('.ts')) {
    inventory.push([path, lines, 'inventory', '', '', '']);
    continue;
  }
  const parsed = parseSync(path, text);
  if (parsed.errors.length) throw Error('Parse errors in ' + path);
  const starts = [0];
  for (let i = 0; i < text.length; i++) if (text[i] === '\n') starts.push(i + 1);
  function at(pos) {
    let l = 0,
      r = starts.length;
    while (l + 1 < r) {
      const m = (l + r) >> 1;
      if (pos < starts[m]) r = m;
      else l = m;
    }
    return l + 1;
  }
  const comments = parsed.comments
    .filter((c) => flags.test(c.value))
    .map((c) => {
      const l = at(c.start),
        r = at(c.end);
      return l === r ? String(l) : l + '-' + r;
    });
  let count = 0;
  function visit(node) {
    if (!node || typeof node !== 'object') return;
    if (['FunctionExpression', 'ArrowFunctionExpression', 'FunctionDeclaration'].includes(node.type)) count++;
    for (const child of Object.values(node)) if (child && typeof child === 'object') visit(child);
  }
  visit(parsed.program);
  inventory.push([path, lines, 'AST', count, comments.length, comments.join(',')]);
}
write('source', inventory);

await withSources(async (load) => {
  const { readScmHeader, decodeScmInstructions } = await load('/src/assets/scm.ts');
  const { readImgIndex, readImgEntry } = await load('/src/assets/img.ts');
  const dir = 'public/play/world/files/scripts/';
  const bytes = new Uint8Array(readFileSync(dir + 'main.scm')),
    header = readScmHeader(bytes);
  const img = new Blob([readFileSync(dir + 'script.img')]),
    idx = await readImgIndex(img);
  const index = [['script', 'command', 'review', 'census', 'sites', 'decimal_byte_offsets']];
  const requests = [['script', 'offset', 'kind', 'operand']];
  const { scriptSpeechSound, scriptBankOfSample, SCRIPT_SLOT_USE_CUSTOM } = await load('/src/audio/scriptAudioEvents.ts');
  const speech = [];
  const literal = ({ type, value }) => ([1, 4, 5].includes(type) ? value : undefined);
  let decoded = 0,
    reviewed = 0;
  function block(name, instructions) {
    decoded += instructions.length;
    const ops = new Map();
    for (const { name: op, offset, parameters } of instructions) {
      if (op === 'LOAD_MISSION_AUDIO') {
        const [slot, event] = parameters.map(literal);
        const bank = scriptBankOfSample(event);
        const clip = scriptSpeechSound(event, slot === undefined ? undefined : slot - 1);
        let kind = 'unknown';
        if (event === undefined) kind = 'variable';
        else if (event === SCRIPT_SLOT_USE_CUSTOM) kind = 'custom';
        else if (bank !== undefined) kind = 'bank';
        else if (clip) kind = 'line';
        speech.push([name, offset, slot, event, kind, bank ?? clip?.bank, clip?.sound]);
      } else if (op === 'REQUEST_ANIMATION' || op === 'LOAD_SPECIAL_CHARACTER') {
        const value = parameters[op === 'REQUEST_ANIMATION' ? 0 : 1].value;
        const kind = op === 'REQUEST_ANIMATION' ? 'animation' : 'actor';
        requests.push([name, offset, kind, typeof value === 'string' ? value.toLowerCase() : '']);
      } else if (op === 'REQUEST_MODEL') {
        const { type, value } = parameters[0];
        // Variable operands are storage offsets, never literal model IDs.
        const id = [1, 4, 5].includes(type) ? value : undefined;
        if (id < 0) {
          const nameRef = header.objectNames[-id];
          if (!nameRef) throw Error('Missing used-object entry ' + id);
          requests.push([name, offset, 'object', nameRef.toLowerCase()]);
        } else {
          const kind = id > 0 && id < 290 ? 'pedestrian' : id >= 400 && id <= 611 ? 'vehicle' : 'other';
          requests.push([name, offset, kind, id ?? '']);
        }
      }
      if (!commands.has(op)) continue;
      if (!ops.has(op)) ops.set(op, []);
      ops.get(op).push(offset);
      reviewed++;
    }
    for (const op of [...ops.keys()].sort()) {
      const v = ops.get(op);
      index.push([name, op, commands.get(op), status.get(op) ?? 'unflagged', v.length, v.join(',')]);
    }
  }
  block('MAIN', decodeScmInstructions(bytes, header.entry, header.mainSize));
  for (const m of header.missions) {
    const instructions = decodeScmInstructions(bytes, m.start, m.end);
    block(
      m.index + '-' + (instructions.find((t) => t.name === 'SCRIPT_NAME')?.parameters[0].value ?? ''),
      instructions,
    );
  }
  const streamed = header.streamed.map((s) => [s.name.toLowerCase() + '.scm', s.size]);
  for (const [name, size] of streamed.sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))) {
    const entry = idx.find((e) => e.name.toLowerCase() === name);
    if (!entry) throw Error('Missing ' + name);
    const buffer = await readImgEntry(img, entry);
    try {
      block(name, decodeScmInstructions(buffer, 0, size));
    } catch (error) {
      if (name !== 'aaa.scm' || size !== 8) throw error;
      console.warn('Excluded', name, size, error.message);
    }
  }
  if (decoded !== census.totals.instructions) throw Error('Instruction total differs from the supplied census');
  // Validate the prose table against the same traversal order as the published script index.
  const totals = new Map();
  for (const [blockName, op, , , count, offsets] of index.slice(1)) {
    if (!totals.has(op)) totals.set(op, { count: 0, first: blockName + '@' + offsets.split(',')[0] });
    totals.get(op).count += count;
  }
  for (const [op, row] of expected) {
    const actual = totals.get(op);
    if (!actual || row.count !== actual.count || row.first !== actual.first) {
      throw Error('Check commands.md for ' + op + ', decoded ' + JSON.stringify(actual));
    }
  }
  write('sites', index);
  write('request-sites', requests);
  write('mission-speech', [['script', 'offset', 'slot', 'event', 'kind', 'bank', 'sound'], ...speech]);
  if (process.argv.includes('--decode-speech')) await decodeSpeech(speech);
  console.log({ files: sourcePaths.length, commands: commands.size, decoded, reviewed });
});

// Opt in to exercise the game's downloader, integrity checks and Web Audio decoder.
async function decodeSpeech(speech) {
  const { chromium } = await import('@playwright/test');
  const { createServer } = await import('vite');
  const clips = new Map();
  for (const [, , , , , bank, sound] of speech) {
    if (sound !== undefined) clips.set(bank + '/' + sound, [bank, sound]);
  }
  const server = await createServer({ configFile: false, server: { host: '127.0.0.1', hmr: false } });
  let browser;
  try {
    await server.listen();
    const executablePath = process.env.PW_CHROMIUM_EXECUTABLE;
    browser = await chromium.launch(executablePath ? { executablePath } : { channel: 'chrome' });
    const page = await browser.newPage();
    await page.goto(new URL('play/audio/script/script.json', server.resolvedUrls.local[0]).href);
    const results = await page.evaluate(async (targets) => {
      const { ScriptSpeech } = await import('/src/audio/ScriptSpeech.ts');
      const context = new OfflineAudioContext(1, 1, 48000);
      const pack = new ScriptSpeech(location.href, (data) => context.decodeAudioData(data));
      const decoded = [];
      async function decode([bank, sound]) {
        const buffer = await pack.loadBankSound(bank, sound);
        return [bank, sound, buffer?.duration ?? 0];
      }
      // Keep a bank's lines together and avoid hundreds of concurrent decodes.
      for (let i = 0; i < targets.length; i += 4) {
        decoded.push(...await Promise.all(targets.slice(i, i + 4).map(decode)));
      }
      return decoded;
    }, [...clips.values()].sort(([a], [b]) => a - b));
    write('decoded-speech', [['bank', 'sound', 'seconds'], ...results]);
    const failed = results.filter(([, , duration]) => !duration);
    if (failed.length) throw Error(failed.length + ' clips failed to decode. See decoded-speech.tsv');
    console.log('Decoded', results.length, 'distinct clips and placeholders');
  } finally {
    await browser?.close();
    await server.close();
  }
}
