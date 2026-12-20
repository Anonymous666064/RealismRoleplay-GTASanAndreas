import type { CharacterClip, CharacterConvention } from '../render/NativeCharacter';
import type { AnimationPackage } from './ifp';
import type { ModelPreview } from './ModelPreview';
import {normalPlayerMovement} from './normalPlayerMovement';
const get = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
export class AnimationControls {
  private file = get<HTMLInputElement>('animation-file');
  private select = get<HTMLSelectElement>('animation-clip');
  private motion = get<HTMLSelectElement>('animation-motion');
  private play = get<HTMLButtonElement>('animation-play');
  private restore = get<HTMLButtonElement>('animation-restore');
  private time = get<HTMLInputElement>('animation-time');
  private clock = get('animation-clock');
  private status = get('animation-status');
  private convention = get<HTMLSelectElement>('character-convention');
  private test = get<HTMLButtonElement>('character-test');
  private assignments: Partial<Record<'idle' | 'walk' | 'run' | 'sprint' | 'crouchIdle' | 'crouchWalk' | 'airborne' | 'landing' | 'landingMoving' | 'launch' | 'launchRight', CharacterClip>> = {};
  private assignmentStatus = get('character-assignments');
  private assignIdle = get<HTMLButtonElement>('assign-idle');
  private assignWalk = get<HTMLButtonElement>('assign-walk');
  private assignRun = get<HTMLButtonElement>('assign-run');
  private assignNormal = get<HTMLButtonElement>('assign-normal-player');
  private playerBody = false;
  private normalMovement?: ReturnType<typeof normalPlayerMovement>;
  private channel?: BroadcastChannel;
  private sessionTimeout?: ReturnType<typeof setTimeout>;
  private worker?: Worker;
  private package?: AnimationPackage;
  private frame = 0;
  private previous = 0;
  private seconds = 0;
  private duration = 0;
  private playing = false;
  private preview?: ModelPreview;
  constructor() {
    this.assignNormal.onclick = () => {
      const preview = this.preview;
      if (!preview || !this.playerBody || !this.normalMovement) return;
      try {
        for (const value of Object.values(this.normalMovement)) preview.loadAnimation(value.clip, value.track === undefined ? undefined : {track:value.track});
        this.assignments = {...this.assignments,...this.normalMovement};
        this.select.value = String(this.package!.animations.indexOf(this.normalMovement.walk.clip));
        this.motionOptions(); this.motion.value = String(this.normalMovement.walk.track); this.bind();
        this.status.textContent = 'Normal CJ movement, crouch and jump assigned. Alt walks; Shift sprints; C crouches; Space jumps.';
      } catch(error) { this.status.textContent = error instanceof Error ? error.message : 'Normal movement could not be bound.'; }
    };
    const target = new URLSearchParams(location.search).get('characterTarget');
    if (target) this.test.textContent = 'Use character in linked game';
    this.test.onclick = () => {
      const preview = this.preview;
      const walk = this.assignments.walk ?? this.selected();
      if (!preview || !walk || walk.track === undefined) return;
      const source = { ...preview.characterSource(walk.clip, walk.track), convention: this.convention.value as CharacterConvention, idle: this.assignments.idle, run: this.assignments.run, sprint: this.assignments.sprint, crouchIdle: this.assignments.crouchIdle, crouchWalk: this.assignments.crouchWalk, airborne: this.assignments.airborne, landing: this.assignments.landing, landingMoving: this.assignments.landingMoving, launch: this.assignments.launch, launchRight: this.assignments.launchRight }, token = crypto.randomUUID();
      if (target) {
        this.channel?.close(); clearTimeout(this.sessionTimeout);
        const channel = this.channel = new BroadcastChannel(`character-session-${target}`), requestId = crypto.randomUUID();
        this.status.textContent = 'Sending character to the linked game…';
        channel.onmessage = ({data}) => {
          if (data?.requestId !== requestId || !['installed','failed'].includes(data.type)) return;
          clearTimeout(this.sessionTimeout); channel.close();
          this.status.textContent = data.type === 'installed' ? 'Character installed. Return to the linked game to play.' : `Character not installed: ${data.error}`;
        };
        this.sessionTimeout = setTimeout(() => {
          channel.close(); this.status.textContent = 'The linked game did not respond. Keep that game tab open and retry.';
        }, 5000);
        channel.postMessage({type:'character',requestId,source});
        return;
      }
      this.channel?.close(); const channel = this.channel = new BroadcastChannel(`character-test-${token}`);
      channel.onmessage = ({ data }) => { if (data.type === 'ready') channel.postMessage({ type: 'character', source }); else if (data.type === 'installed') channel.close(); };
      if (!window.open(`${import.meta.env.BASE_URL}?characterTest=${encodeURIComponent(token)}`, '_blank')) { channel.close(); this.status.textContent = 'Allow this site to open the character test window.'; }
    };
    for (const action of ['idle', 'walk', 'run', 'sprint', 'crouchIdle', 'crouchWalk', 'airborne', 'landing', 'landingMoving', 'launch', 'launchRight'] as const) get(`assign-${action}`).onclick = () => {
      const clip = this.selected(); if (!clip || !['idle', 'crouchIdle'].includes(action) && clip.track === undefined) return;
      this.assignments[action] = clip; this.refreshAssignments();
    };
    get('clear-character-assignments').onclick = () => { this.assignments = {}; this.refreshAssignments(); };
    this.file.onchange = () => this.load();
    this.select.onchange = () => { this.motionOptions(); this.bind(); };
    this.motion.onchange = () => this.bind();
    this.time.oninput = () => { this.pause(); this.seconds = Number(this.time.value); this.preview?.sampleAnimation(this.seconds); this.display(); };
    this.play.onclick = () => {
      if (this.playing) this.pause();
      else { this.playing = true; this.previous = performance.now(); this.play.textContent = 'Pause animation'; this.frame = requestAnimationFrame(this.tick); }
    };
    this.restore.onclick = () => { this.pause(); this.preview?.restoreAnimation(); this.test.disabled = this.play.disabled = this.time.disabled = true; this.seconds = 0; this.display(); this.select.value = ''; this.motion.disabled = true; this.status.textContent = 'Bind pose restored. Select a clip to inspect it again.'; this.refreshAssignments(); };
    document.addEventListener('visibilitychange', this.visibility);
  }
  reset(preview?: ModelPreview, playerBody = false) {
    this.preview = preview;
    const enabled = preview !== undefined;
    this.playerBody = playerBody; this.normalMovement = undefined;
    this.assignments = {};
    this.convention.value = playerBody?'san-andreas-ped':'feet'; this.convention.disabled = !enabled||playerBody;
    this.test.disabled = true; this.channel?.close(); clearTimeout(this.sessionTimeout);
    this.pause(); this.worker?.terminate(); this.worker = undefined; this.package = undefined;
    this.file.value = ''; this.file.disabled = !enabled; this.select.replaceChildren(); this.select.disabled = true; this.motion.replaceChildren(new Option('Source motion', '-1')); this.motion.disabled = true;
    this.play.disabled = this.restore.disabled = this.time.disabled = true; this.seconds = this.duration = 0; this.time.max = '0'; this.display();
    this.status.textContent = enabled ? 'Choose a local IFP package for this model.' : 'Load one unplaced model to inspect local animation clips.'; this.refreshAssignments();
  }
  private selected(): CharacterClip | undefined {
    if (this.select.value === '' || this.play.disabled) return;
    const clip = this.package?.animations[Number(this.select.value)], track = Number(this.motion.value);
    return clip ? { clip, track: track >= 0 ? track : undefined } : undefined;
  }
  private refreshAssignments() {
    this.assignNormal.disabled = !this.playerBody || !this.normalMovement;
    const selected = this.selected();
    this.assignIdle.disabled = !selected;
    this.assignWalk.disabled = this.assignRun.disabled = selected?.track === undefined;
    get<HTMLButtonElement>('assign-sprint').disabled = selected?.track === undefined;
    get<HTMLButtonElement>('assign-crouchIdle').disabled = !selected;
    get<HTMLButtonElement>('assign-crouchWalk').disabled = selected?.track === undefined;
    get<HTMLButtonElement>('assign-airborne').disabled = selected?.track === undefined;
    get<HTMLButtonElement>('assign-landing').disabled = selected?.track === undefined;
    get<HTMLButtonElement>('assign-landingMoving').disabled = selected?.track === undefined;
    get<HTMLButtonElement>('assign-launch').disabled = selected?.track === undefined;
    get<HTMLButtonElement>('assign-launchRight').disabled = selected?.track === undefined;
    get('launch-right-assignment').textContent = `Right-foot launch: ${this.assignments.launchRight?.clip.name ?? 'base launch'}${this.assignments.launchRight && !this.assignments.launch ? ' · Assign base launch to test.' : ''}`;
    get('launch-assignment').textContent = `Launch: ${this.assignments.launch?.clip.name ?? 'immediate jump'}`;
    get('landing-assignment').textContent = `Landing: ${this.assignments.landing?.clip.name ?? 'immediate locomotion'} · Moving: ${this.assignments.landingMoving?.clip.name ?? 'base landing'}${this.assignments.landingMoving && !this.assignments.landing ? ' · Assign base landing to test.' : ''}`;
    get('airborne-assignment').textContent = `Airborne: ${this.assignments.airborne?.clip.name ?? 'default character'}`;
    const partialCrouch = !!this.assignments.crouchIdle !== !!this.assignments.crouchWalk;
    this.test.disabled = (this.assignments.walk ?? selected)?.track === undefined || !!this.assignments.sprint && !this.assignments.run || !!this.assignments.landingMoving && !this.assignments.landing || partialCrouch || !!this.assignments.launchRight && !this.assignments.launch;
    get('crouch-assignments').textContent = `Crouched idle: ${this.assignments.crouchIdle?.clip.name ?? 'default character'} · Crouched walk: ${this.assignments.crouchWalk?.clip.name ?? 'default character'}${partialCrouch ? ' · Assign both crouch roles to test.' : ''}`;
    this.assignmentStatus.textContent = `Idle: ${this.assignments.idle?.clip.name ?? 'first walk pose'} · Walk: ${this.assignments.walk?.clip.name ?? 'selected clip'} · Run: ${this.assignments.run?.clip.name ?? 'walk fallback'} · Sprint: ${this.assignments.sprint?.clip.name ?? 'run fallback'}${this.assignments.sprint && !this.assignments.run ? ' · Assign run to test.' : ''}`;
  }
  private pause() { this.playing = false; cancelAnimationFrame(this.frame); this.play.textContent = 'Play animation'; }
  private visibility = () => { if (document.hidden) this.pause(); };
  private display() { this.time.value = String(this.seconds); this.clock.textContent = `${this.seconds.toFixed(3)} / ${this.duration.toFixed(3)} s`; }
  private tick = (now: number) => {
    if (!this.playing || !this.preview) return;
    this.seconds = this.duration > 0 ? (this.seconds + Math.min((now - this.previous) / 1000, .1)) % this.duration : 0;
    this.previous = now; this.preview.sampleAnimation(this.seconds); this.display(); this.frame = requestAnimationFrame(this.tick);
  };
  private motionOptions() {
    const clip = this.package?.animations[Number(this.select.value)];
    const tracks = clip?.tracks.flatMap((track, i) => track.translations && track.times.length ? [new Option(`In place: ${track.name || track.boneId}`, String(i))] : []) ?? [];
    this.motion.replaceChildren(new Option('Source motion', '-1'), ...tracks); this.motion.disabled = !tracks.length;
  }
  private bind() {
    this.pause(); this.test.disabled = this.play.disabled = this.time.disabled = true;
    const clip = this.package?.animations[Number(this.select.value)]; if (!clip || !this.preview) return;
    try {
      const track = Number(this.motion.value);
      const result = this.preview.loadAnimation(clip, track >= 0 ? { track } : undefined); this.seconds = 0; this.duration = result.duration; this.time.max = String(result.duration); this.display();
      this.play.disabled = this.time.disabled = result.duration <= 0; this.restore.disabled = false; this.test.disabled = track < 0 || result.duration <= 0;
      this.status.textContent = `${clip.name}: ${result.trackCount} tracks bound. ${track >= 0 ? 'Horizontal motion held in place.' : 'Source motion.'} Gameplay blending is not applied.`;
    } catch (error) { this.status.textContent = error instanceof Error ? error.message : 'Animation binding failed.'; }
    this.refreshAssignments();
  }
  private load() {
    const file = this.file.files?.[0]; if (!file || !this.preview) return;
    this.test.disabled = true;
    this.pause(); this.preview.restoreAnimation(); this.worker?.terminate(); this.package = undefined; this.normalMovement = undefined;
    this.select.replaceChildren(); this.motion.disabled = this.select.disabled = this.play.disabled = this.restore.disabled = this.time.disabled = true;
    this.seconds = this.duration = 0; this.time.max = '0'; this.display(); this.refreshAssignments();
    this.status.textContent = `Reading ${file.name} locally…`;
    const worker = this.worker = new Worker(new URL('./model.worker.ts', import.meta.url), { type: 'module' });
    worker.onmessage = ({ data }) => {
      if (this.worker !== worker) return; worker.terminate(); this.worker = undefined;
      if (data.error) { this.status.textContent = data.error; return; }
      this.package = data.animation;
      try { this.normalMovement = normalPlayerMovement(this.package!); } catch { this.normalMovement = undefined; }
      this.select.replaceChildren(...this.package!.animations.map((clip, i) => new Option(clip.name, String(i))));
      this.select.disabled = !this.package!.animations.length;
      if (!this.select.disabled) { this.motionOptions(); this.bind(); } else this.status.textContent = 'This package has no animation clips.';
    };
    worker.onerror = () => { if (this.worker !== worker) return; worker.terminate(); this.worker = undefined; this.status.textContent = 'Animation worker failed. Select the file again to retry.'; };
    worker.postMessage({ action: 'animation', file });
  }
  dispose() { this.reset(); document.removeEventListener('visibilitychange', this.visibility); }
}
