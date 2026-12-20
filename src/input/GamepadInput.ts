import type {Input} from './Input';
/* A game controller (the browser's Gamepad API, its standard mapping) played as SA's own pad, the way the iOS and
 * Android port takes an MFi or Bluetooth controller: the PS2 original's layout, its buttons holding the keys the PC binds
 * to the same actions, so everything that reads the keyboard (and the script's pad, which reads it too) sees them. The
 * left stick is an analog stick like the touch one, walking under half way and steering at the wheel; the right stick
 * turns the camera. Under the pause menu the D-pad moves between its buttons and cross presses one; Start pauses and
 * resumes. */
/** The standard mapping's buttons, by the PlayStation names SA's own controls use. */
export const PAD={cross:0,circle:1,square:2,triangle:3,l1:4,r1:5,l2:6,r2:7,select:8,start:9,l3:10,r3:11,up:12,down:13,left:14,right:15} as const;
type PadButton=keyof typeof PAD;
const PAD_BUTTONS=Object.entries(PAD) as [PadButton,number][];
/** On foot: cross sprints, square jumps, triangle enters, circle attacks, R1 targets, L1 is the action button, L2 and R2
 * step the weapon, L3 crouches, R3 looks behind, select changes the view, the D-pad's up and down lead and hold the
 * crew and its left and right say no and yes. */
const FOOT:Readonly<Partial<Record<PadButton,string>>>={cross:'ShiftLeft',square:'Space',triangle:'KeyF',circle:'ControlLeft',r1:'MouseAim',l1:'Tab',
 l2:'KeyQ',r2:'KeyE',l3:'KeyC',r3:'MouseMiddle',select:'KeyV',up:'KeyG',down:'KeyH',left:'KeyN',right:'KeyY'};
/** At the wheel: cross accelerates, square brakes and reverses, R1 is the handbrake, circle fires, triangle gets out,
 * L2 and R2 look left and right (both behind), L1 and L3 sound the horn, R3 starts the vehicle's side mission, select
 * changes the view, D-pad up and down tune the radio, and right accepts a trip skip. */
const VEHICLE:Readonly<Partial<Record<PadButton,string>>>={cross:'KeyW',square:'KeyS',r1:'Space',circle:'ControlLeft',triangle:'KeyF',
 l2:'KeyQ',r2:'KeyE',l1:'KeyH',l3:'KeyH',r3:'Digit2',select:'KeyV',up:'KeyN',down:'RadioBack',right:'KeyY'};
/** Through a scope square and cross zoom in and out (the PC's X and Z), as the PS2's did. */
const SCOPE:Readonly<Partial<Record<PadButton,string>>>={...FOOT,square:'KeyX',cross:'KeyZ'};
/** Flying, circle fires the rockets and L1 the guns (the help's PED_FIREWEAPON and VEHICLE_FIREWEAPON_ALT), L2 and R2
 * are the rudder, and L3 the horn. */
const AIRCRAFT:Readonly<Partial<Record<PadButton,string>>>={...VEHICLE,circle:'KeyB',l1:'ControlLeft',up:undefined,down:undefined};
/** What the pad plays: on foot, through a scope, at the wheel, flying, or a menu. */
export type PadContext='foot'|'scope'|'vehicle'|'aircraft'|'menu';
const MAPS:Readonly<Record<Exclude<PadContext,'menu'>,Readonly<Partial<Record<PadButton,string>>>>>={foot:FOOT,scope:SCOPE,vehicle:VEHICLE,aircraft:AIRCRAFT};
/** Map holds and new presses together. The button history survives a menu
 * or a change of controls even when the corresponding key changes. */
function mapButtons(pressed:readonly boolean[],context:PadContext,held:Set<string>,previous?:readonly boolean[],fresh?:Set<string>){
 held.clear();fresh?.clear();
 if(context==='menu')return;
 const map=MAPS[context];
 for(const [name,index] of PAD_BUTTONS){
  const code=map[name];if(!code||!pressed[index])continue;
  held.add(code);
  if(!previous?.[index])fresh?.add(code);
 }
}
export function padCodes(pressed:readonly boolean[],context:Exclude<PadContext,'menu'>):Set<string>{
 const codes=new Set<string>();
 mapButtons(pressed,context,codes);
 return codes;
}
/** A stick's dead zone (a resting stick drifts) and the camera's turn at full deflection, in mouse pixels a second. */
export const STICK_DEAD_ZONE=.2,LOOK_PIXELS_PER_SECOND=900;
interface PadState{readonly vibrationActuator?:{playEffect?:(type:string,params:{duration:number;strongMagnitude:number;weakMagnitude:number})=>Promise<unknown>}|null;readonly id?:string;readonly buttons:readonly {pressed:boolean;value:number}[];readonly axes:readonly number[];readonly mapping:string;readonly connected:boolean}
/** Whose names the buttons go by: a PlayStation pad's (Sony's vendor id, or its name), else the Xbox layout's letters
 * that MFi and most other pads print. */
export type PadFamily='playstation'|'xbox';
export const padFamily=(id='')=>/054c|playstation|dualshock|dualsense/i.test(id)?'playstation' as const:'xbox' as const;
export interface PadFrame{readonly start:boolean;readonly menuMove:-1|0|1;readonly menuSelect:boolean}
const IDLE_FRAME:PadFrame=Object.freeze({start:false,menuMove:0,menuSelect:false});
export class GamepadInput {
 /** When a pad last moved a stick or pressed a button (performance.now()): the touch controls stand aside after it. */
 lastUsed=-Infinity;
 /** The family of the pad played last. */
 family:PadFamily='xbox';
 private held=new Set<string>();
 private readonly mapped=new Set<string>();
 private readonly fresh=new Set<string>();
 private previous?:{slot:number;id?:string;pressed:boolean[]};
 constructor(private readonly input:Input,private readonly pads:()=>readonly (PadState|null)[]=()=>(navigator.getGamepads?.()??[]) as readonly (PadState|null)[]){}
 /** A pad's shake (CPad::StartShake) on the pad played, where the browser can rumble it: `strength` 0 to 1. */
 rumble(ms:number,strength:number){
  const pad=this.pads().find(p=>!!p&&p.connected&&p.mapping==='standard');
  try{void pad?.vibrationActuator?.playEffect?.('dual-rumble',{duration:ms,strongMagnitude:strength,weakMagnitude:strength})?.catch(()=>{});}catch{/* no rumble */}
 }
 /** One frame: `context` is what the pad plays, the menu while the game is held. */
 poll(dt:number,context:PadContext,now=performance.now()):PadFrame{
  const pads=this.pads(),slot=pads.findIndex(p=>!!p&&p.connected&&p.mapping==='standard');
  const pad=pads[slot];
  if(!pad){
   if(this.previous){
    for(const code of this.held)this.input.releaseAfterFrame(code,'gamepad');
    this.held.clear();this.previous=undefined;this.releaseStick();
    this.lastUsed=-Infinity;
   }
   return IDLE_FRAME;
  }
  this.family=padFamily(pad.id);
  const pressed=pad.buttons.map(b=>b.pressed||b.value>.5);
  const previous=this.previous?.slot===slot&&this.previous.id===pad.id?this.previous.pressed:undefined;
  const edge=(index:number)=>!!pressed[index]&&!previous?.[index];
  // A newly connected pad can already be holding sprint or gas. Require a
  // sampled release on this pad before Cross can dismiss a scene.
  if(context!=='menu'&&previous?.[PAD.cross]===false&&pressed[PAD.cross])this.input.tap('SceneSkip');
  const frame:PadFrame={start:edge(PAD.start),menuMove:context==='menu'?(edge(PAD.up)?-1:edge(PAD.down)?1:0):0,menuSelect:context==='menu'&&edge(PAD.cross)};
  this.previous={slot,id:pad.id,pressed};
  const [lx=0,ly=0,rx=0,ry=0]=pad.axes,dead=(x:number,y:number)=>Math.hypot(x,y)<STICK_DEAD_ZONE;
  if(pressed.some(Boolean)||!dead(lx,ly)||!dead(rx,ry))this.lastUsed=now;
  // The game's keys: the buttons held now, the ones let go released once the frame has seen them.
  const codes=this.mapped;
  mapButtons(pressed,context,codes,previous,this.fresh);
  for(const code of this.held)if(!codes.has(code)){this.held.delete(code);this.input.releaseAfterFrame(code,'gamepad');}
  for(const code of codes){
   const wasHeld=this.held.has(code);
   if(wasHeld&&this.input.heldBy(code,'gamepad'))continue;
   // Input.clear() can run between two polls. Restore a held button without generating another press.
   this.held.add(code);this.input.hold(code,'gamepad',!wasHeld&&this.fresh.has(code));
  }
  // The left stick as the touch stick's analog walk (a light push walks, the PC's Alt) and steer.
  if(context!=='menu'&&!dead(lx,ly)){
   const length=Math.min(1,Math.hypot(lx,ly)),scale=length/Math.hypot(lx,ly);
   this.input.stick={x:lx*scale,y:-ly*scale};this.input.stickFromPad=true;
   if(length<.55)this.input.hold('AltLeft','gamepad');else this.input.release('AltLeft','gamepad');
  }else this.releaseStick();
  // The right stick turns the camera as a mouse would.
  if(context!=='menu'&&!dead(rx,ry)){this.input.lookX+=rx*LOOK_PIXELS_PER_SECOND*dt;this.input.lookY+=ry*LOOK_PIXELS_PER_SECOND*dt;this.input.touches++;}
  return frame;
 }
 private releaseStick(){
  if(this.input.stickFromPad){this.input.stick=undefined;this.input.stickFromPad=false;}
  this.input.release('AltLeft','gamepad');
 }
}
