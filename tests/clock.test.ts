import { describe, expect, it } from 'vitest';
import { FixedClock, NATIVE_MAX_FRAME_SECONDS } from '../src/core/FixedClock';

describe('fixed simulation time', () => {
  it('keeps whole milliseconds and 30 Hz boundaries aligned after holds and irregular frames', () => {
    const clock = new FixedClock(NATIVE_MAX_FRAME_SECONDS);
    let ticks = 0, mismatches = 0;
    for (let i = 0; i < 6000; i++) {
      if (i % 137 === 0) clock.reset();
      clock.advance([1/144,1/30,0.2,1/60][i%4], (_, ms, frame) => {
        ticks++;
        if (frame !== Math.floor(ticks/2) || Math.floor(ms) !== Math.floor(ticks*50/3)) mismatches++;
      });
    }
    expect(clock.tick).toBe(ticks);
    expect(ticks).toBeGreaterThan(9000);
    expect(mismatches).toBe(0);
  });
  it('travels the same distance at 30, 60, and 144 render frames per second', () => {
    const distances = [30, 60, 144].map(fps => {
      const clock = new FixedClock(); let distance = 0;
      for (let i = 0; i < fps * 10; i++) clock.advance(1 / fps, dt => distance += dt * 5);
      expect(clock.tick).toBe(600);
      return distance;
    });
    for (const distance of distances) expect(distance).toBeCloseTo(50, 6);
  });
  it('does not catch up a hidden tab or run unbounded work after a stall', () => {
    const clock = new FixedClock();
    clock.advance(100, () => {});
    expect(clock.tick).toBe(6);
    clock.reset();
    expect(clock.advance(0, () => {})).toBe(0);
  });
  it('discards queued steps when a running step starts a hold and resumes without a time debt', () => {
    const clock = new FixedClock(NATIVE_MAX_FRAME_SECONDS);
    const alpha = clock.advance(.1, () => clock.reset());
    expect(clock.tick).toBe(1);
    expect(alpha).toBe(0);
    expect(clock.advance(clock.step, () => {})).toBeCloseTo(0);
    expect(clock.tick).toBe(2);
  });
  it('holds a slow frame to CTimer\'s three 50 Hz frames, playing slower instead of taking more steps', () => {
    const clock = new FixedClock(NATIVE_MAX_FRAME_SECONDS);
    // A phone drawing five frames a second: never more than four 60 Hz steps a frame, so the world runs slower.
    for (let i = 0; i < 50; i++) { let steps = 0; clock.advance(0.2, () => steps++); expect(steps).toBeLessThanOrEqual(4); }
    expect(clock.tick / 60).toBeGreaterThan(50 * 0.06 - 1 / 60);
    expect(clock.tick / 60).toBeLessThan(50 * 0.2 / 2);
    // At the frame limiter's 30 a second it keeps real time, as the default does.
    const steady = new FixedClock(NATIVE_MAX_FRAME_SECONDS);
    for (let i = 0; i < 300; i++) steady.advance(1 / 30, () => {});
    expect(steady.tick).toBe(600);
  });
  it('drops the time piled up while a step threw, so the fraction never passes one afterwards', () => {
    for (const clock of [new FixedClock(), new FixedClock(NATIVE_MAX_FRAME_SECONDS)]) {
      // Each slow frame fails on its first step, leaving the later steps queued.
      for (let i = 0; i < 300; i++) expect(() => clock.advance(.05, () => { throw new Error('bad step'); })).toThrow('bad step');
      // The step good again: one frame's worth is stepped and the rest let go, not played back as a fraction over one.
      let steps = 0; const fraction = clock.advance(1 / 60, () => steps++);
      expect(steps).toBeLessThanOrEqual(6); expect(fraction).toBeGreaterThanOrEqual(0); expect(fraction).toBeLessThan(1);
      for (let i = 0; i < 10; i++) { const f = clock.advance(1 / 60, () => {}); expect(f).toBeGreaterThanOrEqual(0); expect(f).toBeLessThan(1); }
    }
    // A frame that merely fell behind still carries its remainder, as before.
    const slow = new FixedClock(); slow.advance(0.05, () => {});
    expect(slow.advance(0.001, () => {})).toBeCloseTo(0.051 * 60 - 3, 6);
  });
});

it('reports time left to the redraw including a previous fractional tick and the elapsed cap',()=>{
  const clock = new FixedClock(NATIVE_MAX_FRAME_SECONDS);
  const steps:number[]=[];
  clock.advance(.01,()=>{throw Error('early tick');});
  clock.advance(.5,(_dt,_ms,_frame,remaining)=>steps.push(remaining));
  expect(steps).toHaveLength(4);
  steps.forEach((remaining,i)=>expect(remaining).toBeCloseTo(.07-(i+1)/60,10));
});
