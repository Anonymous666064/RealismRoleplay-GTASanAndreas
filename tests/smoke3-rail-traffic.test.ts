import {describe, expect, it} from 'vitest';
import {railTrafficInPath, smoke3RailKeys, type RailChaseSample} from './browser/smoke3RailChase';

const sample: RailChaseSample = {
  position: [2202, -1905], forward: [0, 1], speed: 18, yawRate: 0,
  trainSpeed: 15, trainRear: [2199, -1870], roof: [[2199, -1870]], traffic: [],
};
const crossing: RailChaseSample['traffic'][number] = {
  center: [2213, -1884], velocity: [-9, 0], halfAxes: [[2.5, 0], [0, 1], [0, 0]],
};

describe('rail chase replay traffic', () => {
  it('brakes for a car crossing the bike’s path during its approach', () => {
    expect(smoke3RailKeys({...sample, traffic: [crossing]})).toContain('Space');
  });

  it('keeps going when the crossing will have cleared before the bike arrives', () => {
    expect(railTrafficInPath({...sample, traffic: [{...crossing, center: [2202, -1884]}]}, 22)).toBe(false);
  });

  it('keeps going beside a car in a separate lane', () => {
    const traffic = [{...crossing, center: [2206, -1884], velocity: [0, -9], halfAxes: [[0, 2.5], [1, 0], [0, 0]]}] as const;
    expect(smoke3RailKeys({...sample, traffic})).toContain('KeyW');
  });

  it('brakes until an opposing freight car clears the bike’s lane', () => {
    const freight = {center: [2203.5, -1838], velocity: [0, -20], halfAxes: [[1.6, 0], [0, 8]]} as const;
    expect(smoke3RailKeys({...sample, traffic: [freight]})).toContain('Space');
    expect(railTrafficInPath({...sample, traffic: [{...freight, center: [2205, -1838]}]}, 22)).toBe(false);
  });

  it('uses the narrow footprint of a wreck standing on its end', () => {
    const wreck = {center: [2199, -1884], velocity: [0, 0], halfAxes: [[.9, 0], [.15, 0], [0, .65]]} as const;
    expect(railTrafficInPath({...sample, traffic: [wreck]}, 22)).toBe(false);
    expect(railTrafficInPath({...sample, traffic: [{...wreck, halfAxes: [[0, .9], [2.5, 0], [0, 0]]}]}, 22)).toBe(true);
  });
});
