// Isolate adjacent coordinate or contact/door pairs using the real mission handlers, radar and published IPL pool.
// No world placement or live mission playback. Run from the repository root with the published assets.
import { readFileSync, readdirSync, mkdirSync, writeFileSync } from 'node:fs';
import { join, relative } from 'node:path';
import { withSources } from '../port/ts.mjs';
const root = 'public/play/world/files',
  dir = 'artifacts/gameplay-audit';
mkdirSync(dir, { recursive: true });
await withSources(async (load) => {
  const { ScmMission } = await load('/src/simulation/ScmMission.ts');
  const { ScmThread } = await load('/src/engine/ScmThread.ts');
  const { EntryExitManager, entryExitPosition } = await load('/src/world/nativeEntryExits.ts');
  const { readWorldEntryExits } = await load('/src/assets/worldEntryExits.ts');
  const { readWorldIplLoadList } = await load('/src/assets/worldLoadList.ts');
  const { readInitialEntryExitSwitches } = await load('/src/assets/scmEntryExits.ts');
  const { readScmHeader, decodeScmInstructions } = await load('/src/assets/scm.ts');
  const bytes = new Uint8Array(readFileSync(join(root, 'scripts/main.scm')));
  const header = readScmHeader(bytes),
    ipls = new Map();
  for (const path of readdirSync(join(root, 'ipl'), { recursive: true })) {
    if (!path.toLowerCase().endsWith('.ipl')) continue;
    const file = join(root, 'ipl', path);
    ipls.set(relative(root, file).toLowerCase(), new Uint8Array(readFileSync(file)));
  }
  const list = readWorldIplLoadList(readFileSync(join(root, 'gta.dat'), 'utf8'));
  const doors = new EntryExitManager(readWorldEntryExits(list, ipls), () => 0.5);
  doors.applyScript(readInitialEntryExitSwitches(bytes));
  const report = { doors: doors.pool.length, sites: 0, isolated: [], other: [] };
  const main = { start: header.entry, end: header.mainSize, index: 'MAIN' };
  const init = header.missions.find((b) => b.index === 0);
  // Use the original MAIN sprite IDs and INITIAL coordinate assignments for contact markers.
  const seeds = [
    ...decodeScmInstructions(bytes, main.start, main.end).filter((op) => op.name === 'SET_VAR_INT_TO_CONSTANT'),
    ...decodeScmInstructions(bytes, init.start, init.end).filter((op) => op.name === 'SET_VAR_FLOAT'),
  ];
  for (const block of [main, ...header.missions]) {
    const ops = decodeScmInstructions(bytes, block.start, block.end);
    for (const [i, op] of ops.entries()) {
      if (op.name !== 'SET_BLIP_ENTRY_EXIT') continue;
      report.sites++;
      const prev = ops[i - 1];
      const contact = prev?.name === 'ADD_SPRITE_BLIP_FOR_CONTACT_POINT';
      if (!contact && prev?.name !== 'ADD_BLIP_FOR_COORD') {
        // Entity drawing is a separate, unreversed path in the PC reference. Keep an inventory for follow-up.
        report.other.push({
          mission: block.index,
          associate: op.offset,
          previous: prev?.name,
          beforeDisplay: prev?.name === 'CHANGE_BLIP_DISPLAY' ? ops[i - 2]?.name : undefined,
        });
        continue;
      }
      const out = prev.parameters.at(-1);
      if (out.type !== op.parameters[0].type || out.value !== op.parameters[0].value) continue;
      if (!op.parameters.slice(1).every((p) => p.type === 6)) continue;
      let start = prev.offset;
      if (!contact && !prev.parameters.slice(0, 3).every((p) => p.type === 6)) {
        // CRASH1 sets all three coordinate locals immediately before creating the blip.
        const setup = ops.slice(i - 4, i - 1);
        if (
          setup.length !== 3 ||
          !setup.every(
            (v, j) =>
              v.name === 'SET_LVAR_FLOAT' &&
              v.parameters[0].type === prev.parameters[j].type &&
              v.parameters[0].value === prev.parameters[j].value &&
              v.parameters[1].type === 6,
          )
        )
          throw Error('Unknown coordinate setup at ' + prev.offset);
        start = setup[0].offset;
      }
      const [x, y, radius] = op.parameters.slice(1).map((p) => p.value);
      const door = doors.findNearest(x, y, radius);
      if (!door) continue;
      const entrance = entryExitPosition(door),
        linked = door.link ?? door;
      const outside = { x: entrance[0], y: entrance[1], z: entrance[2] };
      const m = new ScmMission(
        bytes,
        { infoLabels: ['TEST'], population: [] },
        {
          nearestEntryExit: (x, y, r) => doors.findNearest(x, y, r)?.index,
          entryExitRadarPosition: (index, point) => doors.radarPosition(index, point),
          playerPed: () => ({ position: outside }),
          groundZForCoord: () => 0,
        },
      );
      const r = m.runtime;
      if (contact) {
        for (const p of prev.parameters.slice(0, 4)) {
          const values = seeds.filter((x) => x.parameters[0].value === p.value);
          if (p.type !== 2 || values.length !== 1)
            throw Error('Need a unique initialization for global byte ' + p.value);
          const src = values[0];
          if (src.name === 'SET_VAR_FLOAT') r.globals.setFloat32(p.value, src.parameters[1].value, true);
          else r.globals.setInt32(p.value, src.parameters[1].value, true);
        }
      }
      // Append TERMINATE_THIS_SCRIPT (0x004e) to the original instructions and give them fresh locals.
      const code = new Uint8Array(op.end - start + 2);
      code.set(bytes.subarray(start, op.end));
      code[code.length - 2] = 0x4e;
      const t = new ScmThread(
        code,
        0,
        0,
        new DataView(new ArrayBuffer(4096)),
        { game: r.game, world: r.world },
        r.scriptSpace,
      );
      t.run(0);
      const traces = r.game.radar.traces.filter((t) => t.tracking);
      if (traces.length !== 1 || traces[0].entryExit !== door.index)
        throw Error('Unexpected association at ' + op.offset);
      const blip = m.radarBlips()[0],
        trace = traces[0],
        raw = [trace.position.x, trace.position.y, trace.position.z];
      const displayed = [blip.x, -blip.z, blip.dz + outside.z];
      const projected = raw.map((v, j) => (linked.area === 0 ? v : v + entrance[j] - linked.exit[j]));
      const distance = (p, q) => Math.hypot(p[0] - q[0], p[1] - q[1]);
      let missionCheck;
      if (contact) {
        r.game.onAMissionFlag = 409 * 4;
        const read = () => ({
          onMission: m.playerOnAMission(),
          list: m.radarBlips().length,
          markers: m.radarMarkers(false).length,
        });
        r.globals.setInt32(409 * 4, 0, true);
        const before = read();
        r.globals.setInt32(409 * 4, 1, true);
        missionCheck = { before, during: read(), sprite: blip.sprite };
      }
      report.isolated.push({
        missionCheck,
        mission: block.index,
        setup: start === prev.offset ? undefined : start,
        add: prev.offset,
        associate: op.offset,
        door: door.name,
        index: door.index,
        area: linked.area,
        entrance,
        exit: linked.exit,
        raw,
        displayed,
        projected,
        fromEntrance: distance(displayed, entrance),
        projectedFromEntrance: distance(projected, entrance),
        error2D: distance(displayed, projected),
        dz: blip.dz,
      });
    }
  }
  console.log(report.doors, report.sites, report.isolated.length);
  console.log(JSON.stringify(report.isolated.filter((x) => x.mission === 12)));
  writeFileSync(dir + '/interior-radar.json', JSON.stringify(report, null, 2) + '\n');
});
