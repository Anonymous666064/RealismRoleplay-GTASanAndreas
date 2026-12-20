import {WindowsCrtRandom} from '../core/WindowsCrtRandom';

// CCamera::ProcessShake presets. The browser integrates at 30 Hz on the game
// clock and interpolates angular offsets for displays with different refresh rates.
const presets = [
  [20, .001], [15, .001], [20, .001], [10, .0005], [20, .002], [2, .003],
] as const;

export class ScriptCameraShake {
  private readonly random: WindowsCrtRandom;
  private readonly axes;
  private readonly preset;
  private frame = -1;

  constructor(type: number, startMs: number) {
    // Sampling a camera effect must not consume randomness used by gameplay.
    this.random = new WindowsCrtRandom((startMs ^ (type << 16)) >>> 0);
    this.preset = presets[type] ?? presets[0];
    this.axes = [.02, .02, type === 2 ? .04 : .01].map((limit, i) => {
      const motion = i === 2 ? .0001 : .0002;
      return {limit, motion, damping: i === 2 ? 1.4 : 1.3, previous: 0, angle: 0, speed: this.random.nextUnit() * motion};
    });
  }

  sample(elapsedMs: number, intensity: number) {
    const time = elapsedMs * .03;
    const target = Math.floor(time);
    // Avoid replaying minutes of an unseen effect after a suspended tab resumes.
    this.frame = Math.max(this.frame, target - 60);
    const [frequency, impulse] = this.preset;
    while (this.frame < target) {
      const twitch = this.random.next() % frequency === 1;
      for (const axis of this.axes) {
        const strength = .3 + .7 * Math.abs(axis.angle) / axis.limit;
        const restoring = axis.angle * axis.speed >= 0 ? axis.damping : 1;
        const delta = this.random.nextUnit() * axis.motion * strength * restoring;
        axis.speed += axis.angle > 0 ? -delta : delta;
        if (twitch) axis.speed += (this.random.nextUnit() * 2 - 1) * impulse;
        axis.previous = axis.angle;
        axis.angle = Math.max(-axis.limit, Math.min(axis.limit, axis.angle + axis.speed));
      }
      this.frame++;
    }
    const blend = time - target;
    const [pitch, yaw, roll] = this.axes.map(a => (a.previous + (a.angle - a.previous) * blend) * intensity);
    return {pitch, yaw, roll};
  }
}
