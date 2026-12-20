import { readFileSync } from 'node:fs';
import { expect, test, vi } from 'vitest';
import { decodeScmInstruction, readScmHeader } from '../src/assets/scm';
import { ScmMission, type ScmMissionWorld } from '../src/simulation/ScmMission';
import { closestObjectInRange, populationAttractorOwners, type ObjectSearchPlacement } from '../src/simulation/nativeObjectSearch';

const point = { x: 100, y: 100, z: 0 };
const row = (key: string, x: number, z: number, kind: ObjectSearchPlacement['kind'] = 'building'): ObjectSearchPlacement =>
  ({ key, kind, position: { x, y: point.y, z } });

test('object flags use strict float32 planar and vertical limits', () => {
  const high = row('raised floor', 100, 19);
  expect(closestObjectInRange([high], point, 10, false)).toBe(high);
  expect(closestObjectInRange([row('vertical boundary', 100, 20)], point, 10, true)).toBeUndefined();
  expect(closestObjectInRange([row('rounded planar boundary', 110 - 1e-8, 0)], point, 10, true)).toBeUndefined();
});

test('the first sixteen sector matches limit nearest selection', () => {
  const inEarlierSector = Array.from({ length: 16 }, (_, i) => row(`row ${i}`, 99, 18));
  const directlyAbove = row('later sector', 100, 0);
  expect(closestObjectInRange([directlyAbove, ...inEarlierSector], point, 10, true)).toBe(inEarlierSector[15]);
  expect(closestObjectInRange([directlyAbove, ...inEarlierSector.slice(1)], point, 10, true)).toBe(directlyAbove);
  const building = row('building list', 100, 0);
  const object = row('object list', 100, 0, 'object');
  expect(closestObjectInRange([object, building], point, 10, true)).toBe(building);
});

test('only a visibility query with an empty regular scan considers LODs', () => {
  const lod = row('lod', 100, 1, 'lod');
  expect(closestObjectInRange([lod], point, 10, false)).toBeUndefined();
  expect(closestObjectInRange([lod], point, 10, true)).toBe(lod);
  expect(closestObjectInRange([lod, row('regular but too high', 100, 20)], point, 10, true)).toBeUndefined();
});

test('population admits the first 512 buildings and objects, not the first 512 effect owners', () => {
  const scenery = Array.from({ length: 512 }, (_, i) => row(`scenery ${i}`, 99, 0));
  const owner = row('attractor owner', 100, 0, 'object');
  expect(populationAttractorOwners([owner, ...scenery], point, 10)).toEqual(scenery.map(p => p.key).reverse());
  expect(populationAttractorOwners([owner, ...scenery.slice(1)], point, 10).at(-1)).toBe(owner.key);
});

test('population scans Y then X, buildings before objects, with an inclusive 3D limit', () => {
  const candidates = [
    row('too high', 100, 10.01),
    row('object', 100, 10, 'object'),
    row('building on radius', 110, 0),
    row('dummy', 100, 0, 'dummy'),
    row('LOD', 100, 0, 'lod'),
    { ...row('previous Y', 100, 0, 'object'), position: { x: 100, y: 99, z: 0 } },
    row('previous X', 99, 0),
  ];
  expect(populationAttractorOwners(candidates, point, 10)).toEqual(['previous Y', 'previous X', 'building on radius', 'object']);
});

test.each([['visibilityAndCollision', 0x363, 59482], ['collision', 0x88d, 1250565]] as const)(
  'packaged opcode %s reaches the candidate selected above its planar radius', (flag, opcode, offset) => {
    const bytes = new Uint8Array(readFileSync('public/play/world/files/scripts/main.scm'));
    const site = decodeScmInstruction(bytes, offset);
    expect(site.opcode).toBe(opcode);
    const [x, y, z, radius, model] = site.parameters.map(parameter => Number(parameter.value));
    const name = readScmHeader(bytes).objectNames[-model].toLowerCase();
    const setWorldObjectFlag = vi.fn();
    const objectSearchPlacements = vi.fn((): ObjectSearchPlacement[] => [
      { key: 'regular', kind: 'dummy', position: { x, y, z: z + 1.5 * radius } },
      { key: 'lod', kind: 'lod', position: { x, y, z } },
    ]);
    const mission = new ScmMission(bytes, { infoLabels: ['TEST'], population: [] } as any,
      { objectSearchPlacements, setWorldObjectFlag } as unknown as ScmMissionWorld);
    const code = new Uint8Array(site.end - offset + 2);
    code.set(bytes.subarray(offset, site.end));
    code.set([0x4e, 0], code.length - 2);
    const slot = mission.runtime.start(0, [], { space: code, mission: true });
    slot.thread.usesMissionCleanup = false;
    slot.thread.run(1000, 100, 1);
    expect(objectSearchPlacements).toHaveBeenCalledWith(name, { x, y, z }, radius);
    expect(setWorldObjectFlag).toHaveBeenCalledExactlyOnceWith('regular', flag, false);
    expect(mission.snapshot().skipped).toEqual([]);
    expect(mission.snapshot().gaveUp).toEqual([]);
  },
);
