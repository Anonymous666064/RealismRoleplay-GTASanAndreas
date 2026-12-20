import {splitThrottle} from './vehiclePedals';
import {stickSteering} from './stickSteering';

const isModifierButton = (code: string) => code.startsWith('Alt') || code.startsWith('Control');
/** SA's PC controls hold Alt to walk and Ctrl to fire, as plain buttons. The browser reads them as modifiers: Alt alone
 * focuses its menu, and with the keys played beside them they go back a page (Alt+←), focus the address bar (Alt+D),
 * open the find bar (Ctrl+F), save or bookmark the page (Ctrl+S, Ctrl+D) or reload it (Ctrl+R), each taking the
 * keyboard, or the game, away mid-play. Ctrl+Shift combinations stay the browser's (developer tools). */
export function takesBrowserShortcut(e: { code: string; altKey: boolean; ctrlKey: boolean; shiftKey: boolean }) {
  return isModifierButton(e.code) || e.altKey || e.ctrlKey && !e.shiftKey;
}

type VirtualSource = 'touch' | 'gamepad' | 'scriptMenu';
type ButtonSource = VirtualSource | 'physical';
const MOVEMENT_KEYS = new Set(['KeyW','KeyA','KeyS','KeyD','ArrowUp','ArrowLeft','ArrowDown','ArrowRight']);
type Turn = { right: boolean; start: number; end: number; tap: boolean; source: ButtonSource; owner?: object };
type ButtonHold = { pressFrame?: number; turn?: Turn; pendingRelease: boolean; tapOwner?: object };
const MOUSE_BUTTONS = ['MouseFire', 'MouseAim', 'MouseMiddle'] as const;

export class Input {
  private buttons = {
    physical: new Map<string, ButtonHold>(),
    touch: new Map<string, ButtonHold>(),
    gamepad: new Map<string, ButtonHold>(),
    scriptMenu: new Map<string, ButtonHold>(),
  };
  private readonly sources = Object.values(this.buttons);
  private pressed = new Set<string>();
  // The camera and controls can sample several times between mission frames.
  private scriptPresses = new Set<string>();
  private missionMouse = {x:0,y:0};
  lookX = 0;
  /** The phone's turn to the left and up while gyro aiming (radians, gyroAim), for the camera to take whole. */
  gyroYaw = 0; gyroPitch = 0;
  /** How much two fingers pinching through a scope have spread apart (above 1) or closed (below), for the zoom to take. */
  pinch = 1;
  lookY = 0;
  private scriptMouseX=0;private scriptMouseY=0;
  private drag = false;
  /** Left-button press point and time, to tell a click from a camera drag. */
  private press?: { at: number; moved: number; fired: boolean; scene?: string };
  /** A click must begin and end in the same skippable scene. */
  mouseSkipTarget?: () => string | undefined;
  /** Bumped by every key, button, wheel or mouse movement: CPad's last-touched time. */
  touches = 0;
  /** Letter keys in press order, for CCheat::AddToCheatString. */
  onLetter?: (letter: string) => void;
  private abort = new AbortController();
  constructor(readonly canvas: HTMLCanvasElement, readonly onPause: () => void) {
    const options = { signal: this.abort.signal };
    for (const type of ['keydown', 'keyup', 'mousedown', 'mouseup', 'mousemove', 'wheel'] as const) window.addEventListener(type, () => { this.touches++; }, { ...options, passive: true });
    window.addEventListener('keydown', e => {
      // Escape works from the menu's buttons too (a clicked button keeps the focus); a text field or list keeps its own.
      // A text field or an open list keeps its own Escape; a slider, checkbox or button does not use it.
      if (e.code === 'Escape') { if (!e.repeat && !(e.target as HTMLElement).closest('input:not([type=range]):not([type=checkbox]):not([type=radio]):not([type=button]), select, textarea')) onPause(); return; }
      if ((e.target as HTMLElement).closest('input, select, button')) return;
      if (['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Tab', 'Home'].includes(e.code) || takesBrowserShortcut(e)) e.preventDefault();
      // Pause and overlays clear the input state. Auto-repeat can restore
      // a continuous action, but cannot press Enter Vehicle a second time.
      if (e.repeat) { this.beginHold(e.code, 'physical', false, e.timeStamp); return; }
      // CCheat::DoCheats feeds every standard key just pressed to the cheat string: a digit, the space or a punctuation
      // key breaks a code being typed (it can match nothing itself).
      if (!this.physicallyHeld(e.code)) {
        // Gameplay may consume Space before the script update. Preserve
        // its edge independently, including a tap between two frames.
        if (['Space','Enter','NumpadEnter'].includes(e.code)) this.pressed.add('SceneSkip');
        this.beginHold(e.code, 'physical', true, e.timeStamp);
        if (/^Key[A-Z]$/.test(e.code)) this.onLetter?.(e.code.slice(3)); else if (/^Digit[0-9]$/.test(e.code)) this.onLetter?.(e.code.slice(5)); else if (e.code === 'Space' || /^(Minus|Equal|Comma|Period|Slash|Semicolon|Quote|Backquote|BracketLeft|BracketRight|Backslash)$/.test(e.code)) this.onLetter?.(' ');
      }
    }, options);
    window.addEventListener('keyup', e => {
      // Preserve short steering, pedal and movement taps across a slow redraw.
      // Action keys already have independent one-shot consumers.
      if (MOVEMENT_KEYS.has(e.code)) this.releaseAfterFrame(e.code, 'physical', undefined, e.timeStamp);
      else this.buttons.physical.delete(e.code);
      // Releasing Alt alone shows or focuses the browser's menu bar.
      if (isModifierButton(e.code) && !(e.target as HTMLElement).closest('input, select, textarea, button')) e.preventDefault();
    }, options);
    window.addEventListener('blur', () => this.clear(), options);
    // During a cutscene the touch look layer is hidden. A tap on the bare
    // canvas would otherwise synthesize a left click and press SceneSkip.
    // The touch controls handle their own gestures, including the Skip button.
    canvas.addEventListener('touchstart', e => {
      if (e.cancelable) e.preventDefault();
    }, { ...options, passive: false });
    canvas.addEventListener('mousedown', e => {
      if(e.button===0){this.drag=true;this.holdPhysical('MouseFire');this.press={at:performance.now(),moved:0,fired:false,scene:this.mouseSkipTarget?.()};}
      if(e.button===2)this.holdPhysical('MouseAim');
      if (e.button === 1) { e.preventDefault(); this.beginHold('MouseMiddle', 'physical', false); }
      canvas.focus();
    }, options);
    window.addEventListener('mouseup', e => {
      if(e.button===0){
        this.drag=false;this.buttons.physical.delete('MouseFire');
        // SA's left button fires. Without pointer lock it also drags the camera, so a
        // short, nearly still press is the attack.
        const p=this.press;this.press=undefined;
        if(p&&p.moved<6&&performance.now()-p.at<350){
          if(p.scene&&p.scene===this.mouseSkipTarget?.())this.pressed.add('SceneSkip');
          if(!p.fired&&document.pointerLockElement!==canvas)this.queuePress('MouseClick');
        }
      }
      if(e.button===2)this.buttons.physical.delete('MouseAim');
      if (e.button === 1) this.buttons.physical.delete('MouseMiddle');
    }, options);
    window.addEventListener('pointercancel', e => {
      // Touch controls release the canceled finger in their own handlers.
      if (e.pointerType === 'touch') return;
      this.drag = false;
      this.press = undefined;
      for (const code of MOUSE_BUTTONS) {
        if (this.buttons.physical.delete(code) && !this.down(code)) { this.pressed.delete(code); this.scriptPresses.delete(code); }
      }
    }, options);
    canvas.addEventListener('auxclick', e => { if (e.button === 1) e.preventDefault(); }, options);
    window.addEventListener('mousemove', e => {
      if (this.press) this.press.moved += Math.abs(e.movementX) + Math.abs(e.movementY);
      // Scripts read CPad's mouse delta even when player/camera control is disabled (POOL2's cue stroke).
      if(document.pointerLockElement===canvas||this.drag||this.down('MouseAim')||e.target&&'nodeType'in e.target&&canvas.contains(e.target as Node)){
        this.scriptMouseX+=e.movementX;this.scriptMouseY+=e.movementY;
      }
      if (document.pointerLockElement === canvas || this.drag || this.down('MouseAim')) {
        this.lookX += e.movementX; this.lookY += e.movementY;
      }
    }, options);
    // Only a vertical turn of the wheel is a weapon step; a sideways scroll (a trackpad, a tilt wheel) is not.
    canvas.addEventListener('wheel',e=>{e.preventDefault();if(e.deltaY!==0)this.pressed.add(e.deltaY>0?'WheelNext':'WheelPrevious');},{...options,passive:false});
    canvas.addEventListener('contextmenu', e => e.preventDefault(), options);
  }
  /** The touch controls' tilt steering, -1 (left) to 1 (right), while it steers a vehicle; undefined otherwise. */
  tilt?: number;
  /** A touch screen's analog stick, x right and y forward in -1..1; undefined while no thumb is on it. */
  stick?: { x: number; y: number };
  /** The stick is a game controller's left stick (GamepadInput) rather than the touch screen's. */
  stickFromPad = false;
  /** The car-gun stick (CPad::GetCarGunLeftRight / UpDown) from the touch screen's Hydraulics button, x right and y down
   * in -1..1; undefined while no finger drags it. */
  carGunStick?: { x: number; y: number };
  // One pending edge per action. Repeated taps move to their latest
  // position so the consumer can resolve actions within the same frame.
  private queuePress(code: string) {
    this.pressed.delete(code);
    this.pressed.add(code);
  }
  pressedBefore(first: string, second: string) {
    if (!this.pressed.has(first) || !this.pressed.has(second)) return false;
    for (const code of this.pressed) {
      if (code === second) return false;
      if (code === first) return true;
    }
    return false;
  }
  private physicallyHeld(code: string) {
    return this.buttons.physical.get(code)?.pendingRelease === false;
  }
  private liveHold(code: string) {
    for (const source of this.sources) if (source.get(code)?.pendingRelease === false) return true;
    return false;
  }
  private holdPhysical(code: string) { this.beginHold(code, 'physical', true); }
  private beginHold(code: string, source: ButtonSource, recordPress: boolean, at?: number) {
    // A released tap can still be visible to physics. Only a live finger,
    // key or pad button suppresses the next press. Repeats keep the original tick.
    const held = this.buttons[source];
    if (held.get(code)?.pendingRelease === false) return;
    // Joining an existing hold (or restoring one after a menu) is not a tap.
    const pressed = recordPress && !this.liveHold(code);
    if (pressed) { this.queuePress(code); this.scriptPresses.add(code); }
    const state: ButtonHold = { pressFrame: pressed ? this.frames : undefined, pendingRelease: false };
    held.set(code, state);
    const right = code === 'KeyD' || code === 'ArrowRight';
    if (right || code === 'KeyA' || code === 'ArrowLeft') {
      state.turn = { source, right, start: at ?? performance.now(), end: Infinity, tap: pressed };
      this.turns.add(state.turn);
    }
  }
  hold(code: string, source: VirtualSource = 'touch', recordPress = true, at?: number) {
    this.beginHold(code, source, recordPress, at);
    this.touches++;
  }
  heldBy(code: string, source: VirtualSource) { return this.buttons[source].has(code); }
  release(code: string, source: VirtualSource = 'touch', transferAt?: number) {
    const held = this.buttons[source], turn = held.get(code)?.turn;
    // A slide ends the old direction at the crossing. Keep earlier ticks
    // but do not turn a fleeting brush into an extra tap on the old side.
    if (turn && transferAt !== undefined) {
      turn.end = transferAt;
      turn.tap = false;
    } else if (turn) this.turns.delete(turn);
    return held.delete(code);
  }
  /** A canceled gesture clears its unconsumed press unless another input still holds the action. */
  cancel(code: string, source: VirtualSource = 'touch', transferAt?: number) {
    if (this.release(code, source, transferAt) && !this.down(code)) { this.pressed.delete(code); this.scriptPresses.delete(code); }
  }
  /** Keep a quick tap until physics has sampled the button at least once. */
  releaseAfterFrame(code: string, source: ButtonSource = 'touch', tapOwner?: object, at?: number) {
    const held = this.buttons[source];
    const state = held.get(code);
    if (!state) return;
    if (state.turn) {
      state.turn.end = at ?? performance.now();
      state.turn.owner = tapOwner;
    }
    if (state.pressFrame !== this.frames) held.delete(code);
    else {
      state.pendingRelease = true;
      state.tapOwner = tapOwner;
    }
  }
  /** A lifted finger has left the pointer list, but its tap may still be
   * waiting for physics. Retire only taps from the controls going away. */
  cancelTouchTaps(owner?: object) {
    // A delayed steering sample can outlive the one-tick button state.
    for (const turn of this.turns) {
      if (turn.source === 'touch' && turn.end !== Infinity && (!owner || turn.owner === owner)) this.turns.delete(turn);
    }
    for (const [code, state] of this.buttons.touch) {
      if (state.pendingRelease && (!owner || state.tapOwner === owner)) this.cancel(code);
    }
  }
  // A redraw can contain several physics ticks. Retain completed steering
  // gestures until their last tick, including a tap shorter than one step.
  private readonly turns = new Set<Turn>();
  private stepSteer = 0;
  frameStart(throughMs = performance.now()) {
    this.frames++;
    this.retireReleases(this.frames - 2);
    let left = false, right = false;
    for (const turn of this.turns) {
      if (turn.start > throughMs) continue;
      if (turn.end <= throughMs) {
        this.turns.delete(turn);
        if (!turn.tap) continue;
      }
      turn.tap = false;
      if (turn.right) right = true;
      else left = true;
    }
    this.stepSteer = Number(right) - Number(left);
  }
  vehicleSteering() {
    const stick = this.activeStick;
    if (stick) return this.stickFromPad ? stick.x : stickSteering(stick.x);
    return this.tilt ?? this.stepSteer;
  }
  private retireReleases(through: number) {
    for (const held of this.sources) {
      for (const [code, state] of held) {
        if (state.pendingRelease && state.pressFrame !== undefined && state.pressFrame <= through) held.delete(code);
      }
    }
  }
  private frames = 0;
  /** A single press, as a key tapped and let go within the frame. */
  tap(code: string) { this.queuePress(code); this.touches++; }
  down(code: string) {
    return this.buttons.physical.has(code) || this.buttons.touch.has(code) || this.buttons.gamepad.has(code) || this.buttons.scriptMenu.has(code);
  }
  /** Once a drawn game frame, before the camera consumes lookX/Y. Touch/pad look controls supply the same
   * script view control when there is no physical mouse delta on that axis. This leaves camera input intact. */
  takeScriptMouseMovement(){const result={x:this.scriptMouseX||this.lookX,y:this.scriptMouseY||this.lookY};this.scriptMouseX=this.scriptMouseY=0;return result;}
  /** The left button held without dragging the camera (under 6 pixels moved): without pointer lock, the fire button. */
  stillHold() { const p = this.press; return this.buttons.physical.has('MouseFire') && !!p && p.moved < 6; }
  /** A press used as a trigger must not also become a click when released. */
  claimMouseFire() { if (this.press) this.press.fired = true; }
  /** A held press already used to fire, even if aim is released before the button is. */
  get mouseFireClaimed() { return this.press?.fired === true; }
  consume(code: string) { const value = this.pressed.has(code); this.pressed.delete(code); return value; }
  // CELLFON reads triangle through the script pad. Claim both the gameplay
  // press and its hold until release, even when the call ends during this tick.
  private callOwnsEnter = false;
  consumeVehicleButton(onCall: boolean) {
    const pressed = this.consume('KeyF');
    if (pressed || !this.down('KeyF')) this.callOwnsEnter = pressed && onCall;
    return pressed && !this.callOwnsEnter;
  }
  get vehicleButtonHeld() { return !this.callOwnsEnter && this.down('KeyF'); }
  get activeStick() {
    const stick = this.stick;
    return stick && Math.hypot(stick.x, stick.y) > .12 ? stick : undefined;
  }
  private heldPedals(arrowAliases:boolean){
    return {forward:this.down('KeyW')||arrowAliases&&this.down('ArrowUp'),back:this.down('KeyS')||arrowAliases&&this.down('ArrowDown')};
  }
  /** The bicycle has a separate vertical weight axis. The driving stick
   * and up/down keys must not double as accelerator or brake here. */
  bicycleControls(){
    const {forward,back}=this.heldPedals(false);
    const lean=this.activeStick?.y??(this.bicycleLean||Number(this.down('ArrowUp'))-Number(this.down('ArrowDown')));
    return {lean,pedals:{accelerate:Number(forward),reverse:Number(back)}};
  }
  bicycleLean=0;
  /** Forward pushes the nose down. Only touch uses the nonlinear steering curve. */
  aircraftControls(brake:boolean){
    const stick=this.activeStick;
    const pitch=stick?-(this.stickFromPad?stick.y:stickSteering(stick.y)):Number(this.down('ArrowDown'))-Number(this.down('ArrowUp'));
    const roll=stick?(this.stickFromPad?stick.x:stickSteering(stick.x)):Number(this.down('KeyD'))-Number(this.down('KeyA'));
    return {pitch,roll,brake,throttle:Number(this.down('KeyW'))-Number(this.down('KeyS')),rudder:Number(this.down('KeyE'))-Number(this.down('KeyQ'))};
  }
  vehiclePedals(){
    const stick=this.activeStick,{forward,back}=this.heldPedals(!stick&&this.tilt===undefined);
    return forward||back?{accelerate:Number(forward),reverse:Number(back)}:splitThrottle(stick?.y??0);
  }
  axes() {
    const stick = this.activeStick;
    // The touch stick reads like CPad's left stick: its deflection is the walk-to-run ratio, and a vehicle's
    // accelerate and brake buttons are the stick pushed forward or back.
    // The touch pedals (W and S held from the buttons) drive while the stick steers: forward or back whatever the
    // stick's own push, and the full throttle for the boats and bikes that read it from y.
    const {forward:gas,back:brake} = this.heldPedals(false);
    if (stick)
      return { x: stick.x, y: gas || brake ? Number(gas) - Number(brake) : stick.y,
        forward: gas || !brake && stick.y > .3, back: brake || !gas && stick.y < -.3, touchStick: !this.stickFromPad };
    // Tilt steering: the device turned like a wheel steers, and the pedals drive (a thumb on the stick takes over).
    if (this.tilt !== undefined) return { x: this.tilt, y: gas && !brake ? 1 : brake && !gas ? -1 : 0, forward: gas, back: brake };
    const {forward,back} = this.heldPedals(true);
    return {
      x: Number(this.down('KeyD') || this.down('ArrowRight')) - Number(this.down('KeyA') || this.down('ArrowLeft')),
      y: Number(forward) - Number(back),
      // The car's accelerate and brake buttons read apart (CPad::GetAccelerate / GetBrake): both can be held.
      forward, back,
    };
  }
  /** Accumulate mouse deltas before the camera consumes each redraw. */
  sampleMissionMouse() {
    const movement=this.takeScriptMouseMovement();
    this.missionMouse.x+=movement.x;
    this.missionMouse.y+=movement.y;
  }
  get scriptMouseMovement():Readonly<{x:number;y:number}> { return this.missionMouse; }
  scriptDown(code:string) {
    // releaseAfterFrame extends a tap for the camera and gameplay controls.
    // Only a real hold should repeat on the next mission tick in this redraw.
    return this.scriptPresses.has(code) || this.liveHold(code);
  }
  finishScriptFrame() {
    this.scriptPresses.clear();
    this.pressed.delete('SceneSkip');
    this.scriptMouseX=this.scriptMouseY=this.missionMouse.x=this.missionMouse.y=0;
  }
  /** Forget presses nobody consumed (CPad's "just down" lasts one frame): a key pressed during a pause or menu does
   * not act when play resumes. Held keys stay held. */
  dropPresses() {
    if(this.press)this.press.scene=undefined;
    this.pressed.clear();
    this.retireReleases(this.frames);
    for (const turn of this.turns) if (turn.end !== Infinity) this.turns.delete(turn);
    this.finishScriptFrame();
  }
  clear() { this.dropPresses(); this.turns.clear(); this.stepSteer = 0; for (const held of this.sources) held.clear(); this.lookX = this.lookY = 0; this.gyroYaw = this.gyroPitch = 0; this.pinch = 1; this.drag = false; this.press = undefined; this.bicycleLean = 0; this.stick = undefined; this.stickFromPad = false; this.carGunStick = undefined; }
  dispose() { this.abort.abort(); }
}
