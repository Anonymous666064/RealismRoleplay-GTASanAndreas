import { expect, test } from '@playwright/test';

test.use({ hasTouch: true, isMobile: true, viewport: { width: 844, height: 390 } });

test.beforeEach(async ({ page }) => {
  await page.route('**/touch-ownership-test', route => route.fulfill({
    contentType: 'text/html',
    body: '<!doctype html><meta name="viewport" content="width=device-width,initial-scale=1"><link rel="stylesheet" href="/src/style.css"><main class="game-ui"><canvas></canvas><button class="weapon-slot"></button></main>',
  }));
  await page.goto('/touch-ownership-test');
  await page.evaluate(async () => {
    const inputPath = '/src/input/Input.ts', touchPath = '/src/input/TouchControls.ts';
    const [{ Input }, { TouchControls }] = await Promise.all([import(inputPath), import(touchPath)]);
    const input = new Input(document.querySelector('canvas'), () => {});
    const calls = { arsenal: 0 };
    const controls = new TouchControls(input, document.querySelector('main'), { pause() {}, arsenal() { calls.arsenal++; } });
    (window as any).touchOwnership = { input, controls, calls };
  });
});

test('focus loss cancels held gestures and permits a fresh stick and aim gesture', async ({ page }) => {
  const states = await page.evaluate(() => {
    const { input, controls } = (window as any).touchOwnership;
    const root: HTMLElement = controls.element;
    const stick = root.querySelector<HTMLElement>('.touch-stick-zone')!;
    const aim = root.querySelector<HTMLElement>('.touch-button.aim')!;
    const send = (target: HTMLElement, type: string, id: number, x = 70, y = 290) =>
      target.dispatchEvent(new PointerEvent(type, { pointerType: 'touch', pointerId: id, clientX: x, clientY: y, bubbles: true }));
    send(stick, 'pointerdown', 1);
    send(stick, 'pointermove', 1, 70, 290 - Number(stick.dataset.travel));
    send(aim, 'pointerdown', 2);
    window.dispatchEvent(new Event('blur'));
    const afterBlur = { movement: input.axes().y, aim: input.down('MouseAim'), highlighted: aim.classList.contains('on') };
    send(stick, 'pointerdown', 3);
    send(stick, 'pointermove', 3, 70, 290 - Number(stick.dataset.travel));
    send(aim, 'pointerdown', 4);
    const fresh = { movement: input.axes().y, aim: input.down('MouseAim'), highlighted: aim.classList.contains('on') };
    return { afterBlur, fresh };
  });
  expect(states).toEqual({ afterBlur: { movement: 0, aim: false, highlighted: false }, fresh: { movement: 1, aim: true, highlighted: true } });
});

test('hidden controls cancel an unfinished radio swipe and weapon hold', async ({ page }) => {
  await page.clock.install();
  const states = await page.evaluate(() => {
    const { input, controls, calls } = (window as any).touchOwnership;
    const send = (target: HTMLElement, type: string, id: number) =>
      target.dispatchEvent(new PointerEvent(type, { pointerType: 'touch', pointerId: id, bubbles: true }));
    controls.setMode('vehicle');
    controls.setOffered(['radio']);
    const radio = controls.element.querySelector('.touch-button.radio');
    send(radio, 'pointerdown', 10);
    controls.setVisible(false);
    controls.setVisible(true);
    send(radio, 'pointerup', 10);
    const staleRadio = input.down('KeyN');
    controls.setMode('foot');
    const weapon = document.querySelector<HTMLElement>('.weapon-slot')!;
    send(weapon, 'pointerdown', 11);
    controls.setVisible(false);
    controls.setVisible(true);
    return { staleRadio, calls: calls.arsenal };
  });
  await page.clock.fastForward(1000);
  const final = await page.evaluate(() => (window as any).touchOwnership.calls.arsenal);
  expect(states).toEqual({ staleRadio: false, calls: 0 });
  expect(final).toBe(0);
});

test('a second weapon-icon finger does not orphan the first hold timer', async ({ page }) => {
  await page.clock.install();
  await page.evaluate(() => {
    const weapon = document.querySelector<HTMLElement>('.weapon-slot')!;
    const send = (type: string, id: number) =>
      weapon.dispatchEvent(new PointerEvent(type, { pointerType: 'touch', pointerId: id, bubbles: true }));
    send('pointerdown', 11);
    send('pointerdown', 12);
    send('pointerup', 12);
  });
  await page.clock.fastForward(1000);
  const states = await page.evaluate(() => {
    const { input, calls } = (window as any).touchOwnership;
    document.querySelector('.weapon-slot')!.dispatchEvent(new PointerEvent('pointerup', { pointerType: 'touch', pointerId: 11, bubbles: true }));
    return { arsenal: calls.arsenal, changedWeapon: input.consume('KeyE') };
  });
  expect(states).toEqual({ arsenal: 1, changedWeapon: false });
});

test('a hidden page cancels an active touch before the page resumes', async ({ page }) => {
  const states = await page.evaluate(() => {
    const { input, controls } = (window as any).touchOwnership;
    const stick = controls.element.querySelector('.touch-stick-zone') as HTMLElement;
    const send = (type: string, id: number, y: number) =>
      stick.dispatchEvent(new PointerEvent(type, { pointerType: 'touch', pointerId: id, clientX: 70, clientY: y, bubbles: true }));
    send('pointerdown', 21, 290);
    send('pointermove', 21, 290 - Number(stick.dataset.travel));
    Object.defineProperty(document, 'hidden', { configurable: true, value: true });
    document.dispatchEvent(new Event('visibilitychange'));
    delete (document as any).hidden;
    const afterHidden = input.axes().y;
    send('pointerdown', 22, 290);
    send('pointermove', 22, 290 - Number(stick.dataset.travel));
    return { afterHidden, fresh: input.axes().y };
  });
  expect(states).toEqual({ afterHidden: 0, fresh: 1 });
});

test('canceling a loader drag clears its axis and unconsumed keypad press', async ({ page }) => {
 const states = await page.evaluate(() => {
   const { input, controls } = (window as any).touchOwnership;
   controls.setMode('vehicle');
   controls.setOffered(['hydraulics']);
   const root: HTMLElement = controls.element;
   const lift = root.querySelector<HTMLElement>('.touch-button.hydraulics')!;
   const send = (type: string, y: number) => lift.dispatchEvent(new PointerEvent(type, {
     pointerType: 'touch', pointerId: 41, clientX: 700, clientY: y, bubbles: true,
   }));
   send('pointerdown', 200);
   send('pointermove', 400);
   const before = { axis: input.carGunStick?.y, held: input.down('Numpad2') };
   send('pointercancel', 400);
   const after = { axis: input.carGunStick, held: input.down('Numpad2'), pressed: input.consume('Numpad2') };
   return { before, after };
 });
 expect(states).toEqual({ before: { axis: 1, held: true }, after: { axis: undefined, held: false, pressed: false } });
});

test('the accelerator releases when its pointer capture ends before the finger lifts', async ({ page }) => {
  await page.evaluate(() => (window as any).touchOwnership.controls.setMode('vehicle'));
  const gas = page.getByRole('button', { name: 'Gas', exact: true });
  await gas.evaluate(button => {
    button.addEventListener('gotpointercapture', event => { button.dataset.capture = String((event as PointerEvent).pointerId); });
    button.addEventListener('lostpointercapture', () => { button.dataset.captureLost = 'true'; });
  });
  const box = (await gas.boundingBox())!;
  const point = { x: box.x + box.width / 2, y: box.y + box.height / 2, id: 1 };
  const session = await page.context().newCDPSession(page);
  await session.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [point] });
  try {
    await session.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ ...point, x: point.x - 2 }] });
    await expect(gas).toHaveAttribute('data-capture', /\d+/);
    const pedals = () => page.evaluate(() => (window as any).touchOwnership.input.vehiclePedals());
    expect(await pedals()).toEqual({ accelerate: 1, reverse: 0 });

    await page.keyboard.down('w');
    await gas.evaluate(button => button.releasePointerCapture(Number(button.dataset.capture)));
    await session.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ ...point, x: 420, y: 180 }] });
    await expect(gas).toHaveAttribute('data-capture-lost', 'true');
    expect(await pedals()).toEqual({ accelerate: 1, reverse: 0 });
    await page.keyboard.up('w');
    expect(await pedals()).toEqual({ accelerate: 0, reverse: 0 });
    await expect(gas).not.toHaveClass(/\bon\b/);
  } finally {
    await session.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    await session.detach();
  }
});

test('a script menu releases hidden controls while a visible button keeps ownership of its action', async ({ page }) => {
  const snapshot = await page.evaluate(() => {
    const { input, controls } = (window as any).touchOwnership;
    const root: HTMLElement = controls.element;
    const send = (element: HTMLElement, type: string, pointerId: number, x = 0, y = 0) => {
      element.dispatchEvent(new PointerEvent(type, { pointerType: 'touch', pointerId, clientX: x, clientY: y, bubbles: true }));
    };
    const stick = root.querySelector<HTMLElement>('.touch-stick-zone')!;
    const travel = Number(stick.dataset.travel);
    send(stick, 'pointerdown', 3, 70, 290);
    send(stick, 'pointermove', 3, 70, 290 - travel);
    const beforeMenu = input.axes().y;
    send(root.querySelector<HTMLElement>('.touch-button.aim')!, 'pointerdown', 5);
    const aimBeforeMenu = input.down('MouseAim');
    controls.setPrompts(['MENU_SELECT', 'MENU_BACK']);
    const duringMenu = input.axes().y;
    controls.setPrompts([]);
    const afterMenu = input.axes().y;
    const aimAfterMenu = input.down('MouseAim');
    send(stick, 'pointerup', 3);

    controls.setPrompts(['GROUP_CONTROL_FWD', 'GANG_RECRUIT']);
    const recruit = [...root.querySelectorAll<HTMLButtonElement>('button[data-code=KeyG]')]
      .find(button => button.textContent === 'Recruit')!;
    send(recruit, 'pointerdown', 4);
    controls.setPrompts(['GANG_RECRUIT']);
    const recruitHeld = input.down('KeyG');
    const recruitHighlighted = recruit.classList.contains('on');
    send(recruit, 'pointercancel', 4);
    const recruitCanceled = !input.down('KeyG') && !input.consume('KeyG');
    return { beforeMenu, duringMenu, afterMenu, aimBeforeMenu, aimAfterMenu, recruitHeld, recruitHighlighted, recruitCanceled };
  });
  expect(snapshot).toEqual({ beforeMenu: 1, duringMenu: 0, afterMenu: 0, aimBeforeMenu: true, aimAfterMenu: false, recruitHeld: true, recruitHighlighted: true, recruitCanceled: true });
});

test('one finger leaving a shared pedal preserves the other finger and a short tap reaches one frame', async ({ page }) => {
  const states = await page.evaluate(() => {
    const { input, controls } = (window as any).touchOwnership;
    controls.setMode('vehicle');
    const gas = controls.element.querySelector('.touch-button.gas:not([hidden])');
    const send = (type: string, pointerId: number) => gas.dispatchEvent(new PointerEvent(type, { pointerId, pointerType: 'touch', bubbles: true }));
    send('pointerdown', 11);
    send('pointerdown', 12);
    send('lostpointercapture', 11);
    const remainingFinger = { gas: input.vehiclePedals().accelerate, on: gas.classList.contains('on') };
    send('pointerup', 12);
    input.frameStart();
    const firstFrame = input.vehiclePedals().accelerate;
    input.frameStart();
    const secondFrame = input.vehiclePedals().accelerate;
    return { remainingFinger, firstFrame, secondFrame };
  });
  expect(states).toEqual({ remainingFinger: { gas: 1, on: true }, firstFrame: 1, secondFrame: 0 });
});

test('one rapid slide transfers the pedal or steering key before the next physics and script ticks', async ({ page }) => {
  const result = await page.evaluate(() => {
    const { input, controls } = (window as any).touchOwnership;
    controls.apply({ ...controls.settings, steering: 'arrows', steeringChosen: true });
    controls.setMode('vehicle');
    const button = (name: string) => controls.element.querySelector('.touch-button.' + name + ':not([hidden])');
    const send = (name: string, type: string, id: number, over = name) => {
      const box = button(over).getBoundingClientRect();
      button(name).dispatchEvent(new PointerEvent(type, {
        pointerType: 'touch', pointerId: id, bubbles: true,
        clientX: box.x + box.width / 2, clientY: box.y + box.height / 2,
      }));
    };
    send('gas', 'pointerdown', 1);
    send('steer-left', 'pointerdown', 2);
    send('gas', 'pointermove', 1, 'reverse');
    send('steer-left', 'pointermove', 2, 'steer-right');
    input.frameStart();
    const first = {
      pedals: input.bicycleControls().pedals, car: input.vehiclePedals(), steer: input.axes().x,
      script: ['KeyW', 'KeyS', 'KeyA', 'KeyD'].map(key => input.scriptDown(key)),
    };
    send('gas', 'pointerup', 1);
    send('steer-left', 'pointerup', 2);
    input.finishScriptFrame();
    input.frameStart();
    const released = input.bicycleControls().pedals;
    // A different finger still owns Gas when its neighbour moves.
    send('gas', 'pointerdown', 3);
    send('gas', 'pointerdown', 4);
    send('gas', 'pointermove', 4, 'reverse');
    const both = input.bicycleControls().pedals;
    send('gas', 'pointercancel', 4);
    const remaining = input.bicycleControls().pedals;
    send('gas', 'pointerup', 3);
    input.frameStart();
    const tap = input.bicycleControls().pedals;
    return { first, released, both, remaining, tap };
  });
  const brake = { accelerate: 0, reverse: 1 }, gas = { accelerate: 1, reverse: 0 };
  expect(result).toEqual({
    first: { pedals: brake, car: brake, steer: 1, script: [false, true, false, true] },
    released: { accelerate: 0, reverse: 0 }, both: { accelerate: 1, reverse: 1 }, remaining: gas, tap: gas,
  });
});

test('a released pedal cannot become an on-foot step and a hidden Skip cannot carry into another scene', async ({ page }) => {
  const states = await page.evaluate(() => {
    const { input, controls } = (window as any).touchOwnership;
    const tap = (name: string) => {
      const button = controls.element.querySelector('.touch-button.' + name + ':not([hidden])');
      for (const type of ['pointerdown', 'pointerup']) {
        button.dispatchEvent(new PointerEvent(type, { pointerType: 'touch', pointerId: 1, bubbles: true }));
      }
    };
    controls.setMode('vehicle');
    tap('gas');
    controls.setMode('foot');
    input.frameStart();
    const onFoot = [input.axes().y, input.consume('KeyW'), input.scriptDown('KeyW')];
    controls.setMode('cutscene');
    controls.setOffered(['skip']);
    tap('skip');
    controls.setVisible(false);
    controls.setVisible(true);
    const hidden = [input.consume('SceneSkip'), input.scriptDown('SceneSkip')];
    tap('skip');
    const fresh = input.consume('SceneSkip');
    return { onFoot, hidden, fresh };
  });
  expect(states).toEqual({ onFoot: [0, false, false], hidden: [false, false], fresh: true });
});

test('two quick Gas taps each reach the bicycle while the other thumb keeps steering', async ({ page }) => {
  const samples = await page.evaluate(() => {
    const { input, controls } = (window as any).touchOwnership;
    controls.apply({ ...controls.settings, steering: 'arrows', steeringChosen: true });
    controls.setMode('vehicle');
    const send = (name: string, type: string, pointerId: number) =>
      controls.element.querySelector('.touch-button.' + name + ':not([hidden])').dispatchEvent(
        new PointerEvent(type, { pointerId, pointerType: 'touch', bubbles: true }),
      );
    const sample = () => {
      input.frameStart();
      const result = [input.axes().x, input.bicycleControls().pedals.accelerate, input.consume('KeyW'), input.scriptDown('KeyW')];
      input.finishScriptFrame();
      return result;
    };
    send('steer-right', 'pointerdown', 1);
    const taps = [2, 3].map(id => {
      send('gas', 'pointerdown', id);
      send('gas', 'pointerup', id);
      return sample();
    });
    send('steer-right', 'pointerup', 1);
    return [...taps, sample()];
  });
  expect(samples).toEqual([[1, 1, true, true], [1, 1, true, true], [0, 0, false, false]]);
});

test('a timed thumb slide steers on the correct side of each physics tick', async ({ page }) => {
  const samples = await page.evaluate(() => {
    const { input, controls } = (window as any).touchOwnership;
    controls.apply({ ...controls.settings, steering: 'arrows', steeringChosen: true });
    controls.setMode('vehicle');
    const button = (name: string) => controls.element.querySelector('.touch-button.steer-' + name + ':not([hidden])');
    const send = (type: string, time: number, over: string) => {
      const box = button(over).getBoundingClientRect();
      const event = new PointerEvent(type, {
        pointerType: 'touch', pointerId: 1, bubbles: true,
        clientX: box.x + box.width / 2, clientY: box.y + box.height / 2,
      });
      Object.defineProperty(event, 'timeStamp', { value: time });
      button('left').dispatchEvent(event);
    };
    const sample = (ms: number) => { input.frameStart(ms); return input.vehicleSteering(); };
    send('pointerdown', 19, 'left');
    const first = [16, 33].map(sample);
    send('pointermove', 58, 'right');
    send('pointerup', 86, 'right');
    return [...first, ...[50, 66, 83, 100].map(sample)];
  });
  expect(samples).toEqual([0, -1, -1, 1, 1, 0]);
});

test('an interrupted steering choice cannot select a layout on a later lift', async ({ page }) => {
  const values = await page.evaluate(() => {
    const { controls } = (window as any).touchOwnership;
    controls.setMode('vehicle');
    const popup = document.querySelector<HTMLElement>('.touch-steering-choice')!;
    const press = (type: string, pointerId: number) => popup.querySelector('[data-steering=arrows]')!
      .dispatchEvent(new PointerEvent(type, { pointerId, pointerType: 'touch', bubbles: true }));
    press('pointerdown', 5);
    window.dispatchEvent(new Event('blur'));
    press('pointerup', 5);
    const afterBlur = popup.hidden;
    press('pointerdown', 6);
    controls.setMode('cutscene');
    controls.setMode('vehicle');
    press('pointerup', 6);
    const afterScene = popup.hidden;
    press('pointerdown', 7);
    press('pointercancel', 7);
    press('pointerup', 7);
    const afterCancel = popup.hidden;
    press('pointerdown', 8);
    press('pointerup', 8);
    return { afterBlur, afterScene, afterCancel, fresh: popup.hidden };
  });
  expect(values).toEqual({ afterBlur: false, afterScene: false, afterCancel: false, fresh: true });
});

test('turning the phone and resuming wait for a fresh tilt reading', async ({ page }) => {
  const read = () => page.evaluate(() => (window as any).touchOwnership.input.axes().x);
  const tilt = () => page.evaluate(() => {
    window.dispatchEvent(Object.assign(new Event('deviceorientation'), { beta: 45, gamma: 45 }));
  });
  await page.evaluate(() => {
    const { controls } = (window as any).touchOwnership;
    controls.apply({ ...controls.settings, steering: 'tilt', steeringChosen: true });
    controls.setMode('vehicle');
  });
  await tilt();
  expect(Math.abs(await read())).toBeGreaterThan(.5);
  await page.evaluate(() => window.dispatchEvent(new Event('blur')));
  expect.soft(await read()).toBe(0);
  await tilt();
  await page.evaluate(() => (window as any).touchOwnership.controls.setVisible(false));
  await tilt();
  await page.evaluate(() => (window as any).touchOwnership.controls.setVisible(true));
  expect.soft(await read()).toBe(0);
  await tilt();
  await page.setViewportSize({ width: 390, height: 844 });
  await page.evaluate(() => new Promise<void>(done => requestAnimationFrame(() => requestAnimationFrame(() => done()))));
  expect.soft(await read()).toBe(0);
  await tilt();
  expect(Math.abs(await read())).toBeGreaterThan(.5);
});

test('an older motion prompt cannot overwrite a second steering choice', async ({ page }) => {
  await page.evaluate(() => {
    const w = window as any;
    w.touchOwnership.controls.setMode('vehicle');
    Object.defineProperty(window, 'DeviceOrientationEvent', { configurable: true, value: {
      requestPermission: () => new Promise(resolve => { w.respond = resolve; }),
    } });
  });
  const popup = page.locator('.touch-steering-choice');
  await popup.getByRole('button', { name: 'Tilt' }).tap();
  await popup.getByRole('button', { name: 'Arrows' }).tap();
  await page.evaluate(() => (window as any).respond('granted'));
  expect(await page.locator('.touch-controls').getAttribute('data-steering')).toBe('arrows');
});

test('the pause menu and the first ride keep one steering choice across denied and late permissions', async ({ page }) => {
  const result = await page.evaluate(async () => {
    const path = '/src/input/TouchControls.ts';
    const { touchSettingsPanel } = await import(path);
    const { controls } = (window as any).touchOwnership;
    let respond!: (answer: string) => void;
    Object.defineProperty(window, 'DeviceOrientationEvent', { configurable: true, value: {
      requestPermission: () => new Promise<string>(resolve => { respond = resolve; }),
    } });
    controls.setMode('vehicle');
    controls.setVisible(false);
    const panel = touchSettingsPanel(() => controls.settings, (s: any) => controls.apply(s));
    const select = panel.element.querySelector('.touch-steering') as HTMLSelectElement;
    const change = (value: string) => {
      select.value = value;
      return select.onchange!.call(select, new Event('change'));
    };
    await change('arrows');
    const refusal = change('tilt');
    respond('denied');
    await refusal;
    const shown = select.value;
    const pending = change('tilt');
    await change('stick');
    respond('granted');
    await pending;
    controls.setVisible(true);
    return { shown, selected: controls.settings.steering, prompt: !controls.steeringPopup.hidden };
  });
  expect(result).toEqual({ shown: 'arrows', selected: 'stick', prompt: false });
});

test('refreshing the pause menu during motion permission keeps the pending choice', async ({ page }) => {
  const result = await page.evaluate(async () => {
    const path = '/src/input/TouchControls.ts';
    const { touchSettingsPanel } = await import(path);
    const { controls } = (window as any).touchOwnership;
    const panel = touchSettingsPanel(() => controls.settings, (s: any) => controls.apply(s));
    const select = panel.element.querySelector('.touch-steering') as HTMLSelectElement;
    const gyro = panel.element.querySelector('.touch-gyro') as HTMLInputElement;
    let respond!: (answer: string) => void;
    for (const sensor of ['DeviceOrientationEvent', 'DeviceMotionEvent']) {
      Object.defineProperty(window, sensor, { configurable: true, value: {
        requestPermission: () => new Promise<string>(resolve => { respond = resolve; }),
      } });
    }
    select.value = 'tilt';
    const turn = select.onchange!.call(select, new Event('change'));
    panel.refresh();
    respond('granted');
    await turn;
    gyro.checked = true;
    const enable = gyro.onchange!.call(gyro, new Event('change'));
    panel.refresh();
    respond('granted');
    await enable;
    return { shown: select.value, checked: gyro.checked, steering: controls.settings.steering, gyro: controls.settings.gyroAim };
  });
  expect(result).toEqual({ shown: 'tilt', checked: true, steering: 'tilt', gyro: true });
});

test('the seated wager exposes the three on-foot pad actions and restores vehicle controls', async ({ page }) => {
  await page.setViewportSize({ width: 667, height: 375 });
  await page.evaluate(() => {
    const { controls } = (window as any).touchOwnership;
    controls.setMode('vehicle');
    controls.setOffered(['hydraulics']);
    controls.setPrompts(['PED_JUMPING', 'PED_FIREWEAPON', 'PED_SPRINT', 'VEHICLE_LOOKLEFT', 'VEHICLE_LOOKRIGHT'], 'wager');
  });
  const button = (name: string) => page.getByRole('button', { name, exact: true });
  for (const name of ['Gas', 'Brake', 'H-brake', 'Hydraulics', 'Steer left', '◀ Look', 'Look ▶'])
    await expect(button(name)).toBeHidden();
  const session = await page.context().newCDPSession(page);
  for (const [name, field] of [['Jump', 'square'], ['Fire', 'circle'], ['Sprint', 'cross']]) {
    const box = await button(name).boundingBox();
    expect(box).toBeTruthy();
    await session.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [
      { x: box!.x + box!.width / 2, y: box!.y + box!.height / 2, id: 1 },
    ] });
    const value = await page.evaluate(async field => {
      const padsPath = '/src/engine/ScmPads.ts', statePath = '/src/input/nativePadState.ts';
      const { ScmPads } = await import(padsPath), { updateScriptPad } = await import(statePath);
      const pads = new ScmPads();
      updateScriptPad(pads, (window as any).touchOwnership.input, 'thirdPerson', false, false, false);
      return pads.pads[0][field];
    }, field);
    await session.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    expect(value).toBe(255);
  }
  await page.evaluate(() => (window as any).touchOwnership.controls.setPrompts(['VEHICLE_LOOKLEFT', 'VEHICLE_LOOKRIGHT'], 'lowrider'));
  for (const name of ['Gas', 'Steer left', 'Fire', 'Sprint', '◀ Look', 'Look ▶']) await expect(button(name)).toBeHidden();
  for (const name of ['Hydraulics', 'Exit']) await expect(button(name)).toBeVisible();
  await page.evaluate(() => (window as any).touchOwnership.controls.setPrompts(['VEHICLE_LOOKLEFT', 'VEHICLE_LOOKRIGHT']));
  for (const name of ['Gas', 'Brake', 'Hydraulics', '◀ Look', 'Look ▶']) await expect(button(name)).toBeVisible();
  await expect(button('Sprint')).toBeHidden();
});
