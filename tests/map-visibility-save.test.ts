import { beforeAll, expect, test } from 'vitest';
import RAPIER from '@dimforge/rapier3d-compat';
import { sourcePlacementKey } from '../src/assets/sceneWindowPlan';
import { NativeMapVisibility, readSavedMapVisibility } from '../src/simulation/nativeMapVisibility';
import { Progression } from '../src/simulation/Progression';
import { Simulation } from '../src/simulation/Simulation';
import { WeaponInventory } from '../src/weapons/Inventory';

beforeAll(async () => { await RAPIER.init(); });

const dataset = 'static-world:fixture';
const key = (index: number, format: 'text' | 'binary' = 'text') => sourcePlacementKey(dataset, 'district.ipl', format, index);
const location = { x: 1, y: 2, z: 3, heading: 0, timeMinutes: 500 };

test('the native visibility ledger records twenty permanent text entities and frees a slot when shown', () => {
  const ledger = new NativeMapVisibility();
  ledger.setVisible(key(100, 'binary'), false);
  for (let index = 0; index <= 20; index++) ledger.setVisible(key(index), false);
  expect(ledger.snapshot(dataset).hidden.map(([, index]) => index)).toEqual(Array.from({ length: 20 }, (_, index) => index));
  ledger.setVisible(key(2), false);
  ledger.setVisible(key(2), true);
  ledger.setVisible(key(20), false);
  expect(ledger.snapshot(dataset).hidden).toHaveLength(20);
  expect(ledger.snapshot(dataset).hidden).toContainEqual(['district.ipl', 20]);
  expect(ledger.snapshot(dataset).hidden).not.toContainEqual(['district.ipl', 2]);
  expect(ledger.snapshot('other-world').hidden).toEqual([]);
});

test('an empty saved table is distinct from a missing or malformed table', () => {
  expect(readSavedMapVisibility({ datasetIdentity: dataset, hidden: [] })).toEqual({ datasetIdentity: dataset, hidden: [] });
  expect(readSavedMapVisibility(undefined)).toBeUndefined();
  expect(readSavedMapVisibility({ datasetIdentity: dataset, hidden: [['../district.ipl', 0]] })).toBeUndefined();
  expect(readSavedMapVisibility({ datasetIdentity: dataset, hidden: [['district.ipl', -1]] })).toBeUndefined();
  expect(readSavedMapVisibility({ datasetIdentity: dataset, hidden: Array.from({ length: 21 }, () => ['district.ipl', 1]) })).toBeUndefined();
  expect(readSavedMapVisibility({ datasetIdentity: dataset, hidden: [['DISTRICT.IPL', 1], ['district.ipl', 1]] }))
    .toEqual({ datasetIdentity: dataset, hidden: [['district.ipl', 1]] });
});

test('only a successful checkpoint replaces the saved map flags, and an ordinary save keeps them', () => {
  const sim = new Simulation(), inventory = new WeaponInventory(), ledger = new NativeMapVisibility();
  let raw: string | null = null, blocked = false;
  const storage = {
    getItem: () => raw,
    setItem: (_: string, value: string) => { if (blocked) throw new Error('Storage full'); raw = value; },
  };
  try {
    const progress = new Progression(inventory, sim, storage);
    ledger.setVisible(key(1), false);
    const first = ledger.snapshot(dataset);
    expect(progress.save({ location, mapVisibility: first })).toBe(true);

    ledger.setVisible(key(1), true);
    const afterShowing = ledger.snapshot(dataset);
    blocked = true;
    expect(progress.save({ location, mapVisibility: afterShowing })).toBe(false);
    blocked = false;
    expect(progress.save()).toBe(true);
    expect(new Progression(inventory, sim, storage).savedMapVisibility).toEqual(first);

    expect(progress.save({ location, mapVisibility: afterShowing })).toBe(true);
    expect(new Progression(inventory, sim, storage).savedMapVisibility).toEqual(afterShowing);
    expect(new Progression(inventory, sim, storage, true).savedMapVisibility).toBeUndefined();
  } finally { sim.dispose(); }
});
