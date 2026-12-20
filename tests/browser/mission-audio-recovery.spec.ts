import { expect, test } from '@playwright/test';
import { scmOpcode } from '../../src/engine/scmOpcodes';
import { endStoryMission } from './freeRoam';

const slot = 2, sample = 20000;
function command(name: string, ...operands: number[]) {
  const opcode = scmOpcode(name);
  const bytes = Buffer.alloc(2 + operands.length * 5);
  bytes.writeUInt16LE(opcode);
  for (const [index, operand] of operands.entries()) {
    const at = 2 + index * 5;
    bytes[at] = 1;
    bytes.writeInt32LE(operand, at + 1);
  }
  return bytes;
}

const preload = command('LOAD_MISSION_AUDIO', slot, sample);
const program = [
  ...preload,
  ...command('WAIT', 0),
  ...command('HAS_MISSION_AUDIO_LOADED', slot),
  ...command('GOTO_IF_FALSE', preload.length),
  ...command('PLAY_MISSION_AUDIO', slot),
  ...command('WAIT', 60000),
  ...command('TERMINATE_THIS_SCRIPT'),
];

test('a script continues past missing dialogue and a later attempt can play the same line', async ({ page }, info) => {
  test.setTimeout(120000);
  const errors: string[] = [];
  const failures: string[] = [];
  page.on('pageerror', error => errors.push(error.message));
  page.on('requestfailed', request => { if (request.url().endsWith('/bank-237.bin')) failures.push(request.url()); });
  let recovering = false;
  await page.route('**/play/audio/script/bank-237.bin', route => { if (recovering) return route.continue(); });

  await page.goto('/');
  await page.getByRole('button', { name: 'Explore San Andreas', exact: true }).click();
  await endStoryMission(page);

  const requested = page.waitForRequest(request => request.url().endsWith('/bank-237.bin'));
  const id = await page.evaluate(code => {
    const runtime = (window as any).__game.missionForProfiling().runtime;
    return runtime.start(0, [], { space: new Uint8Array(code), mission: true }).id;
  }, program);
  await requested;

  const state = (id: number) => page.evaluate(({ slot, id }) => {
    const game = (window as any).__game, runtime = game.missionForProfiling().runtime;
    const audio = runtime.game.missionAudio, entry = audio.slots[slot - 1];
    return {
      active: runtime.active.some((record: any) => record.id === id),
      loaded: audio.hasLoaded(slot),
      played: entry.playing || entry.finished,
      heard: game.state().audio.speechPlayed,
    };
  }, { slot, id });
  await expect.poll(() => state(id)).toMatchObject({ active: true, loaded: false, played: false });
  await expect.poll(() => state(id), { timeout: 55000 }).toEqual({ active: true, loaded: true, played: true, heard: 0 });
  expect(failures.length).toBeGreaterThan(0);
  await page.screenshot({ path: info.outputPath('mission-after-dialogue-timeout.png') });

  recovering = true;
  await page.evaluate(({ slot, sample }) => {
    const runtime = (window as any).__game.missionForProfiling().runtime;
    runtime.game.missionAudio.clear(slot);
    runtime.world.clearMissionAudio(slot);
    runtime.game.missionAudio.preload(slot, sample);
    runtime.world.loadMissionAudio(slot, sample);
  }, { slot, sample });
  await expect.poll(() => state(id), { timeout: 15000 }).toMatchObject({ loaded: true, played: false });
  await page.evaluate(({ slot, sample }) => {
    const runtime = (window as any).__game.missionForProfiling().runtime;
    if (runtime.game.missionAudio.play(slot, runtime.world.missionAudioLengthMs(sample, undefined))) {
      runtime.world.playMissionAudio(slot);
    }
  }, { slot, sample });
  await expect.poll(() => state(id)).toMatchObject({ heard: 1 });
  expect(errors).toEqual([]);
});

test('a stalled mission-passed tune releases the channel and can play on a later attempt', async ({ page }, info) => {
  test.setTimeout(95000);
  const errors: string[] = [];
  page.on('pageerror', error => errors.push(error.message));
  let recovering = false;
  await page.route('**/play/audio/streams/track-183.mp3', route => {
    if (recovering) return route.continue();
  });

  await page.goto('/');
  await page.getByRole('button', { name: 'Explore San Andreas', exact: true }).click();
  await endStoryMission(page);
  const tune = [...command('PLAY_MISSION_PASSED_TUNE', 1), ...command('TERMINATE_THIS_SCRIPT')];
  const startTune = () => page.evaluate(code => {
    const runtime = (window as any).__game.missionForProfiling().runtime;
    runtime.start(0, [], { space: new Uint8Array(code) });
  }, tune);
  const state = () => page.evaluate(() => {
    const game = (window as any).__game, track = game.missionForProfiling().runtime.game.cutsceneTrack;
    return { status: track.reportedStatus, missionComplete: track.missionComplete, played: game.state().audio.tracksPlayed };
  });
  const before = (await state()).played, request = page.waitForRequest('**/track-183.mp3');
  await startTune();
  await request;
  await expect.poll(state).toMatchObject({ status: 1, missionComplete: true, played: before });
  await expect.poll(state, { timeout: 30000 }).toMatchObject({ status: 0, missionComplete: false, played: before });
  await page.screenshot({ path: info.outputPath('playfield-after-tune-timeout.png') });

  recovering = true;
  await startTune();
  await expect.poll(state, { timeout: 15000 }).toMatchObject({ status: 3, played: before + 1 });
  await expect.poll(state, { timeout: 15000 }).toMatchObject({ status: 0, missionComplete: false, played: before + 1 });
  expect(errors).toEqual([]);
});

test('the script can still read rhythm cues when a beat track is unavailable', async ({ page }) => {
  test.setTimeout(90000);
  const errors: string[] = [];
  page.on('pageerror', error => errors.push(error.message));
  await page.route('**/play/audio/streams/track-175.mp3', route => route.fulfill({ status: 503 }));
  await page.goto('/');
  await page.getByRole('button', { name: 'Explore San Andreas', exact: true }).click();
  await endStoryMission(page);

  const beat = [...command('PRELOAD_BEAT_TRACK', 1), ...command('PLAY_BEAT_TRACK'), ...command('TERMINATE_THIS_SCRIPT')];
  const played = await page.evaluate(code => {
    const game = (window as any).__game;
    game.missionForProfiling().runtime.start(0, [], { space: new Uint8Array(code) });
    return game.state().audio.tracksPlayed;
  }, beat);
  const state = () => page.evaluate(() => {
    const game = (window as any).__game, track = game.missionForProfiling().runtime.game.cutsceneTrack;
    return { status: track.reportedStatus, beat: track.beatProximity(1), played: game.state().audio.tracksPlayed };
  });
  await expect.poll(state, { timeout: 15000 }).toMatchObject({ status: 3, beat: { key: 4, number: 0 }, played });
  const first = (await state()).beat.time;
  await expect.poll(async () => (await state()).beat.time).toBeLessThan(first - 500);
  await page.evaluate(() => (window as any).__game.missionForProfiling().runtime.game.cutsceneTrack.stop());
  await expect.poll(state).toMatchObject({ status: 0 });
  expect(errors).toEqual([]);
});
