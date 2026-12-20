import { expect, test } from '@playwright/test';

test.use({ viewport: { width: 667, height: 375 }, hasTouch: true });

for (const input of ['touch', 'keyboard']) test(`Ryder pizza exit returns ${input} movement to CJ`, async ({ page }) => {
  test.setTimeout(120000);
  await page.goto('/?direct-play&touch=1');
  await page.evaluate(() =>
    localStorage.setItem(
      'web-gta.progress.v1',
      JSON.stringify({
        version: 1,
        money: 298,
        savedLocation: { x: 2101.47, y: -1806.45, z: 13.57, heading: 0, timeMinutes: 600 },
      }),
    ),
  );
  await page.reload();
  await page.getByRole('button', { name: 'Explore San Andreas', exact: true }).tap({ timeout: 60000 });
  await page.waitForFunction(
    () => {
      const g = (window as any).__game,
        s = g?.state();
      return (
        s?.player.grounded &&
        !s.terrainHold &&
        s.fadeAlpha === 0 &&
        g.sim.money === 298 &&
        g.missionForProfiling()?.playerControl
      );
    },
    undefined,
    { timeout: 45000 },
  );
  // Use the actual INTRO2 player placement and release instructions. The
  // intervening script moves the mission car and Ryder, absent in this fixture.
  const place = await page.evaluate(async () => {
    const m = (window as any).__game.missionForProfiling(), r = m.runtime;
    const bytes = new Uint8Array(await (await fetch('/play/world/files/scripts/main.scm')).arrayBuffer());
    const path='/src/assets/scm.ts';
    const {decodeScmInstruction}=await import(/* @vite-ignore */ path);
    const run = (start:number,end:number) => {
      const space=new Uint8Array(end-start+2);
      space.set(bytes.subarray(start,end));
      space.set([0x4e,0],end-start); // TERMINATE_THIS_SCRIPT
      const {thread}=r.start(0,[],{space,mission:true});
      thread.usesMissionCleanup=false;
      thread.thisMustBeTheOnlyMissionRunning=false;
      thread.name='EXITTEST';
    };
    const hold=decodeScmInstruction(bytes,488959),release=decodeScmInstruction(bytes,489215);
    r.world.setPlayerControl(0,false);
    run(hold.offset,489014);
    (window as any).returnControl=()=>run(release.offset,release.end);
    return [hold.name,release.name];
  });
  expect(place).toEqual(['TASK_STAND_STILL','SET_PLAYER_CONTROL']);
  const active = () =>
    page.evaluate(() => (window as any).__game.missionForProfiling().world.playerHasScriptTask());
  await expect.poll(active).toBe(true);
  const start=await page.evaluate(()=>{
    const m=(window as any).__game.missionForProfiling();
    (window as any).returnControl();
    return m.runtime.world.pedPosition(1);
  });
  await page.waitForFunction(()=>(window as any).__game.missionForProfiling().playerControl);
  await expect.poll(active).toBe(false);
  const session = input === 'touch' ? await page.context().newCDPSession(page) : undefined;
  try {
    if (session) {
      await session.send('Input.dispatchTouchEvent', {
        type: 'touchStart', touchPoints: [{ x: 110, y: 281, id: 1 }],
      });
      await session.send('Input.dispatchTouchEvent', {
        type: 'touchMove', touchPoints: [{ x: 110, y: 231, id: 1 }],
      });
    } else await page.keyboard.down('w');
    await expect
      .poll(() =>
        page.evaluate((start) => {
          const p = (window as any).__game.missionForProfiling().runtime.world.pedPosition(1);
          return Math.hypot(p.x - start.x, p.y - start.y);
        }, start),
      )
      .toBeGreaterThan(1);
  } finally {
    if (session) await session.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    else await page.keyboard.up('w');
  }
});
