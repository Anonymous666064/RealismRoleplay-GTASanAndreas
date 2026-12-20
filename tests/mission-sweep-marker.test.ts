import { afterEach, expect, test, vi } from 'vitest';
import { missionBotTick } from './browser/missionBot';

afterEach(() => vi.unstubAllGlobals());

function returningRider() {
  const me = { x: 2498.61, y: -1663.32, z: 12.86 };
  const friend = { x: 2500, y: -1663, z: 13 };
  const marker = { x: 2493.82, y: -1669.91, z: 12.8, halfX: 4, sphere: false };
  const world = {
    pedPosition: (id: number) => id === 1 ? me : friend,
    pedVehicle: (id: number) => id === 1 ? 1027 : 1029,
    givePedScriptedTask: vi.fn(),
  };
  const radar = { traces: [{ type: 2, tracking: true, friendly: true, entityHandle: 1030, sprite: 0, display: 2 }] };
  const mission = {
    runtime: { active: [], world, game: { radar, currentArea: 0 } },
    vehicles: {}, peds: { entity: () => undefined },
    highlightedAreas: () => [marker],
  };
  vi.stubGlobal('window', { __game: { missionForProfiling: () => mission } });
  return { me, marker, friend, world };
}

test('the rider finishes at the highlighted area after the other bike stops beside it', () => {
  const { me, marker, world } = returningRider();
  for (let i = 0; i < 11; i++) missionBotTick(.5);
  expect(missionBotTick(.5)).toMatchObject({ action: 'drive to marked area' });
  expect(world.givePedScriptedTask).toHaveBeenCalledWith(1, expect.objectContaining({
    kind: 'carDriveToCoord', x: marker.x, y: marker.y, driveStyle: 1,
  }), 0x05d1);
  Object.assign(me, marker);
  expect(missionBotTick(.5)).toMatchObject({ action: 'in marked area' });
});

test.each([{ sphere: true }, { z: 22 }, { x: 2470 }])(
  'ignores unrelated highlights beside a stopped friend (%o)',
  (change) => {
    const { marker, world } = returningRider();
    Object.assign(marker, change);
    for (let i = 0; i < 11; i++) missionBotTick(.5);
    expect(missionBotTick(.5)).toMatchObject({ action: 'join stopped friend' });
    expect(world.givePedScriptedTask).not.toHaveBeenCalled();
  },
);

test('a moving friend still leads the rider past a marker', () => {
  const { friend } = returningRider();
  for (let i = 0; i < 12; i++) {
    friend.x += .7;
    expect(missionBotTick(.5)).toMatchObject({ action: 'follow' });
  }
});
