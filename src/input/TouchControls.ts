import {fitTouchRows,type TouchBox} from './touchRows';
import type {Input} from './Input';
import {gyroLook} from './gyroAim';
import {ANALOG_SENSITIVITY_RANGE,BUTTON_SCALE_RANGE,DEFAULT_TOUCH,DRAW_DISTANCE_RANGE,LAYOUT_RANGE,LOOK_SPEED_RANGE,tiltSteering,type LayoutEntry,type TouchSettings} from './touchSettings';
import {setTouchWidgetArt,touchIconSvg,touchWidgetArtHtml,useTouchWidgetAtlas,type TouchIcon} from './touchIcons';
import type {TouchWidgetArt} from './touchWidgetArt';
import {touchHaptic} from './haptics';
/* Touch-screen controls for phones and tablets, laid over the game the way the mobile ports lay theirs: a floating
 * stick under the left thumb, the camera dragged with the right, and the buttons round the right thumb. Every control
 * feeds the same Input the keyboard and mouse do (the stick as CPad's analog left stick, the buttons as the PC keys
 * the game already reads), so nothing past Input knows the difference.
 *
 * Shown when the device's main pointer is coarse (a finger), or with ?touch=1 in the address; ?touch=0 hides it. */
export function wantsTouchControls(search=location.search,coarse=typeof matchMedia==='function'&&matchMedia('(pointer: coarse)').matches){
 const flag=new URLSearchParams(search).get('touch');
 if(flag==='1')return true;if(flag==='0')return false;
 return coarse;
}
/** A phone's browser keeps its address bar over the game and turns the page with the device. Started from a tap, the
 * game takes the whole screen and holds it sideways, as the mobile ports run. Either can be refused (an iPhone has no
 * element fullscreen, and only a fullscreen page may lock its orientation); the game then plays on as the page is. */
export async function goFullscreen(root:Element=document.documentElement,doc:Pick<Document,'fullscreenElement'>=document,orientation:{lock?:(o:string)=>Promise<void>}|undefined=globalThis.screen?.orientation as any){
 try{
  if(!doc.fullscreenElement&&!(doc as any).webkitFullscreenElement){
   if(root.requestFullscreen)await root.requestFullscreen({navigationUI:'hide'});
   else if((root as any).webkitRequestFullscreen)(root as any).webkitRequestFullscreen();
   else return;
  }
  await orientation?.lock?.('landscape');
 }catch{/* refused: play on as the page is */}
}
/** The install offer Android's browser makes (BeforeInstallPromptEvent): its prompt and the player's answer. */
interface InstallOffer extends Event {prompt():Promise<unknown>;readonly userChoice:Promise<{outcome:'accepted'|'dismissed'}>}
/** Android's browser offers to install a page that has a manifest (beforeinstallprompt), in a bar of its own: on a
 * touch screen the menu's Add to Home screen button takes the offer instead, and the game then opens from the home
 * screen full screen and sideways, as the manifest asks. The button shows while an offer stands. */
export function offerInstall(button:HTMLButtonElement,target:EventTarget=window){
 let offer:InstallOffer|undefined;
 const onOffer=(e:Event)=>{e.preventDefault();offer=e as InstallOffer;button.hidden=false;};
 const onInstalled=()=>{offer=undefined;button.hidden=true;};
 target.addEventListener('beforeinstallprompt',onOffer);target.addEventListener('appinstalled',onInstalled);
 button.onclick=()=>{const taken=offer;if(!taken)return;offer=undefined;button.hidden=true;void taken.prompt().catch(()=>{});};
 return ()=>{target.removeEventListener('beforeinstallprompt',onOffer);target.removeEventListener('appinstalled',onInstalled);};
}
/** The touch buttons' glyphs by the name help text gives them (gxt's touch naming): the mobile ports draw a widget's own
 * symbol in the help text where the PC prints its key. Fire shows the weapon in hand, so it keeps its word alone. */
const HELP_ICONS:Readonly<Record<string,TouchIcon>>={ENTER:'car',SPRINT:'run',JUMP:'jump','BUNNY HOP':'jump',CROUCH:'crouch',AIM:'target',GAS:'up',BRAKE:'down',
 'H-BRAKE':'parking',HORN:'horn',RADIO:'music','LOOK BACK':'eye',CAMERA:'camera','ZOOM +':'zoomIn','ZOOM −':'zoomOut',ROCKET:'rocket',
 '◀ YAW':'left','YAW ▶':'right','◀ LOOK':'shootLeft','LOOK ▶':'shootRight','LEFT ARROW':'left','RIGHT ARROW':'right',YES:'thumbUp',NO:'thumbDown',SELECT:'check',BACK:'close',
 // The stick, one direction or the whole of it (a run of its directions is "the STICK").
 STICK:'stick','STICK UP':'stick','STICK DOWN':'stick','STICK LEFT':'stick','STICK RIGHT':'stick'};
/** The help names whose buttons are the port's widgets, drawn with their art in place of the glyph. */
const HELP_ART:Readonly<Record<string,TouchWidgetArt>>={ENTER:'hud_car',SPRINT:'sprint',CROUCH:'hud_crouch',AIM:'hud_lockon',GAS:'accelerate',BRAKE:'brake',
 'H-BRAKE':'handbrake',HORN:'horn',RADIO:'radiostation',CAMERA:'cam-toggle','ZOOM +':'hud_plus','ZOOM −':'hud_minus',ROCKET:'hud_rockets',
 '◀ LOOK':'leftshoot','LOOK ▶':'shoot','LEFT ARROW':'hud_left','RIGHT ARROW':'hud_right',YES:'Yes',NO:'No',SELECT:'hud_check',BACK:'hud_x'};
/** A played pad's buttons as the PS2 original's help drew them: the face buttons a symbol in the button's colour (a
 * PlayStation pad's shapes, the letters MFi and Xbox pads print in theirs), the shoulders, stick clicks and select
 * grey chips with their names, the D-pad its arrows. */
const PAD_GREY='#d6d6d6',padChips=(names:readonly string[])=>Object.fromEntries(names.map(name=>[name,{glyph:name,colour:PAD_GREY}]));
/** The D-pad's directions as its arrows, the same on both families. */
const DPAD={'D-PAD UP':{glyph:'▲',colour:PAD_GREY},'D-PAD DOWN':{glyph:'▼',colour:PAD_GREY},'D-PAD LEFT':{glyph:'◀',colour:PAD_GREY},'D-PAD RIGHT':{glyph:'▶',colour:PAD_GREY}};
const PAD_GLYPHS:Readonly<Record<'playstation'|'xbox',Readonly<Record<string,{glyph:string;colour:string}>>>>={
 playstation:{CROSS:{glyph:'✕',colour:'#7fb2ff'},CIRCLE:{glyph:'○',colour:'#ff6f6f'},SQUARE:{glyph:'□',colour:'#f39ad7'},TRIANGLE:{glyph:'△',colour:'#5fd9a6'},
  ...padChips(['L1','R1','L2','R2','L3','R3','SELECT']),...DPAD},
 xbox:{A:{glyph:'A',colour:'#6cc24a'},B:{glyph:'B',colour:'#e8473d'},X:{glyph:'X',colour:'#3f8fe0'},Y:{glyph:'Y',colour:'#f2c230'},
  ...padChips(['LB','RB','LT','RT','LS','RS','VIEW']),...DPAD}};
/** The help box's text with each button it names drawn as the button: with the touch controls a button's glyph before its
 * name, with a pad its face buttons' symbols in place of their names. Only the names the text's ~k~ tokens put there
 * (`named`, their actions; `nameOf`, what each is called now) are drawn, so a capitalised word of its own stays. */
export function showHelpIcons(box:HTMLElement,text:string,named:readonly string[],nameOf:(action:string)=>string|undefined,naming:'keys'|'touch'|'playstation'|'xbox'='touch'){
 const pad=naming==='playstation'||naming==='xbox'?PAD_GLYPHS[naming]:undefined,drawn=pad??(naming==='touch'?HELP_ICONS:{});
 const called=named.map(nameOf).filter((n):n is string=>!!n);
 // A run of the stick's directions reads "the STICK" (gxt's DIRECTION_RUNS).
 if(!pad&&called.some(n=>n.startsWith('STICK ')))called.push('STICK');
 const names=[...new Set(called.filter(n=>n in drawn))].sort((a,b)=>b.length-a.length);
 if(!names.length)return;
 const escape=(s:string)=>s.replace(/[.*+?^${}()|[\]\\]/g,'\\$&'),pattern=new RegExp(`(?<![A-Za-z])(${names.map(escape).join('|')})(?![A-Za-z])`,'g');
 const parts=text.split(pattern);if(parts.length<2)return;
 box.replaceChildren(...parts.map((part,i)=>{
  if(i%2===0)return document.createTextNode(part);
  const key=document.createElement('span');
  if(pad){const {glyph,colour}=pad[part];key.className='help-key pad';key.textContent=glyph;key.style.color=colour;key.setAttribute('role','img');key.setAttribute('aria-label',part);return key;}
  key.className='help-key';
  if(HELP_ICONS[part]==='stick')key.dataset.control='stick';
  const art=HELP_ART[part];key.innerHTML=art?touchWidgetArtHtml(art):touchIconSvg(HELP_ICONS[part]);key.append(part);return key;
 }));
}
/** What the player is doing, which picks the buttons shown. */
export type TouchMode='foot'|'scope'|'swim'|'vehicle'|'aircraft'|'cutscene';
/** The layouts the buttons are adjusted in: on foot's serves the scope and the water, whose buttons share its slots. */
type LayoutGroup='foot'|'vehicle'|'aircraft';
const layoutGroup=(mode:TouchMode):LayoutGroup=>mode==='vehicle'||mode==='aircraft'?mode:'foot';
/** The round widgets' sizes, by the names the port's layout files give them: CTouchInterface reads SCALE_SMALL as 17,
 * SCALE_MEDIUM 24, SCALE_LARGE 29 and SCALE_LARGER 32, half a widget's width on its 640-wide screen. A button keeps
 * round by sizing its height by the width too (CWidgetButton's flag), so it grows with the screen's width. */
export const PORT_SIZE={small:17,medium:24,large:29,larger:32} as const;
type PortPlace=readonly [x:number,y:number,size:keyof typeof PORT_SIZE];
/** The port's four default layouts. It loads one by the device and the screen's shape: a phone's or an iPad's (the
 * UIDevice idiom), each for a screen at least 3:2 across or narrower (TouchDefaultTablet4x3.cfg, an iPad's 4:3). */
export type PortLayoutFile='TouchDefaultPhoneWidescreen'|'TouchDefaultPhone3x2'|'TouchDefaultTabletWidescreen'|'TouchDefaultTablet4x3';
export function portLayoutFile(width:number,height:number,tablet:boolean):PortLayoutFile{
 const wide=width/height>=1.5;
 return tablet?wide?'TouchDefaultTabletWidescreen':'TouchDefaultTablet4x3':wide?'TouchDefaultPhoneWidescreen':'TouchDefaultPhone3x2';
}
/** A tablet by the browser's measure of the screen: its short side 600 CSS pixels or more, Android's own line for one
 * (smallest width 600dp). Every iPad is wider than that and every phone narrower. */
export const isTabletScreen=(screen:{width:number;height:number}|undefined=globalThis.screen)=>!!screen&&Math.min(screen.width,screen.height)>=600;
type PortWidget='VEHICLE_SHOOT_LEFT'|'VEHICLE_SHOOT_RIGHT'|'TARGETING_AND_ATTACK'|'VC_SHOOT'|'ENTER_CAR'|'BUTTON_SPRINT_AND_SWIM'|'SKIP_CUTSCENE'|'ACCELERATE'|'BRAKE'|'HANDBRAKE_AND_AIR_SHOOT'|'CAR_SHOOT'|'HORN'|'HYDRAULICS'|'VEHICLE_STEER_LEFT'|'VEHICLE_STEER_RIGHT'|'PED_MOVE'|'POSITIVE'|'NEGATIVE'|'STORE_ACCEPT'|'STORE_CANCEL'|'RHYTHM_UP'|'RHYTHM_DOWN'|'RHYTHM_LEFT'|'RHYTHM_RIGHT';
/** The widgets the touch buttons stand at, from each file: a widget's centre on the port's 640×448 screen, which the
 * touch layer lays over the safe area, and its size (PED_MOVE, where a thumb takes the stick, is a region: its right
 * edge and its top). */
const PORT_WIDGETS:Readonly<Record<PortLayoutFile,Readonly<Record<PortWidget,PortPlace>>>>={
 TouchDefaultPhoneWidescreen:{VEHICLE_SHOOT_LEFT:[42,310,'medium'],VEHICLE_SHOOT_RIGHT:[97,310,'medium'],TARGETING_AND_ATTACK:[607,310,'medium'],VC_SHOOT:[553,310,'medium'],ENTER_CAR:[607,246,'medium'],BUTTON_SPRINT_AND_SWIM:[603,381,'large'],SKIP_CUTSCENE:[611,34,'medium'],
  ACCELERATE:[602,380,'large'],BRAKE:[541,381,'large'],HANDBRAKE_AND_AIR_SHOOT:[607,310,'medium'],CAR_SHOOT:[554,310,'medium'],HORN:[614,191,'small'],HYDRAULICS:[554,245,'medium'],
  VEHICLE_STEER_LEFT:[36,380,'large'],VEHICLE_STEER_RIGHT:[99,381,'large'],PED_MOVE:[240,248,'medium'],POSITIVE:[390,424,'small'],NEGATIVE:[240,424,'small'],STORE_ACCEPT:[535,405,'large'],STORE_CANCEL:[600,405,'large'],
  RHYTHM_UP:[560,345,'medium'],RHYTHM_DOWN:[560,409,'medium'],RHYTHM_LEFT:[512,377,'medium'],RHYTHM_RIGHT:[607,377,'medium']},
 TouchDefaultPhone3x2:{VEHICLE_SHOOT_LEFT:[41,315,'large'],VEHICLE_SHOOT_RIGHT:[106,315,'large'],TARGETING_AND_ATTACK:[599,315,'large'],VC_SHOOT:[538,315,'large'],ENTER_CAR:[600,251,'large'],BUTTON_SPRINT_AND_SWIM:[598,383,'larger'],SKIP_CUTSCENE:[612,30,'medium'],
  ACCELERATE:[598,383,'larger'],BRAKE:[529,383,'larger'],HANDBRAKE_AND_AIR_SHOOT:[601,315,'large'],CAR_SHOOT:[538,315,'large'],HORN:[606,139,'medium'],HYDRAULICS:[538,249,'large'],
  VEHICLE_STEER_LEFT:[41,383,'larger'],VEHICLE_STEER_RIGHT:[111,383,'larger'],PED_MOVE:[240,248,'medium'],POSITIVE:[390,424,'small'],NEGATIVE:[240,424,'small'],STORE_ACCEPT:[530,415,'large'],STORE_CANCEL:[600,415,'large'],
  RHYTHM_UP:[560,345,'medium'],RHYTHM_DOWN:[560,409,'medium'],RHYTHM_LEFT:[512,377,'medium'],RHYTHM_RIGHT:[607,377,'medium']},
 TouchDefaultTabletWidescreen:{VEHICLE_SHOOT_LEFT:[42,310,'medium'],VEHICLE_SHOOT_RIGHT:[97,310,'medium'],TARGETING_AND_ATTACK:[606,310,'medium'],VC_SHOOT:[554,310,'medium'],ENTER_CAR:[606,245,'medium'],BUTTON_SPRINT_AND_SWIM:[601,380,'large'],SKIP_CUTSCENE:[611,34,'medium'],
  ACCELERATE:[601,380,'large'],BRAKE:[541,380,'large'],HANDBRAKE_AND_AIR_SHOOT:[606,310,'medium'],CAR_SHOOT:[554,310,'medium'],HORN:[613,185,'small'],HYDRAULICS:[554,245,'medium'],
  VEHICLE_STEER_LEFT:[38,380,'large'],VEHICLE_STEER_RIGHT:[99,380,'large'],PED_MOVE:[180,268,'medium'],POSITIVE:[390,424,'small'],NEGATIVE:[240,424,'small'],STORE_ACCEPT:[565,415,'small'],STORE_CANCEL:[605,415,'small'],
  RHYTHM_UP:[560,345,'medium'],RHYTHM_DOWN:[560,409,'medium'],RHYTHM_LEFT:[512,377,'medium'],RHYTHM_RIGHT:[607,377,'medium']},
 // An iPad's 4:3 has its rows lower and the attack inside the aim.
 TouchDefaultTablet4x3:{VEHICLE_SHOOT_LEFT:[42,335,'medium'],VEHICLE_SHOOT_RIGHT:[97,335,'medium'],TARGETING_AND_ATTACK:[552,335,'medium'],VC_SHOOT:[605,335,'medium'],ENTER_CAR:[605,284,'medium'],BUTTON_SPRINT_AND_SWIM:[601,389,'large'],SKIP_CUTSCENE:[611,27,'medium'],
  ACCELERATE:[601,389,'large'],BRAKE:[539,389,'large'],HANDBRAKE_AND_AIR_SHOOT:[605,335,'medium'],CAR_SHOOT:[552,335,'medium'],HORN:[612,240,'small'],HYDRAULICS:[552,284,'medium'],
  VEHICLE_STEER_LEFT:[38,389,'large'],VEHICLE_STEER_RIGHT:[100,389,'large'],PED_MOVE:[210,268,'medium'],POSITIVE:[458,71,'small'],NEGATIVE:[412,71,'small'],STORE_ACCEPT:[547,415,'medium'],STORE_CANCEL:[600,415,'medium'],
  RHYTHM_UP:[560,350,'medium'],RHYTHM_DOWN:[560,404,'medium'],RHYTHM_LEFT:[512,377,'medium'],RHYTHM_RIGHT:[607,377,'medium']}};
/** Each layout's buttons at the port's widgets. On foot: Fire is TARGETING_AND_ATTACK, Aim VC_SHOOT, Enter ENTER_CAR,
 * Sprint (Swim, Zoom −) BUTTON_SPRINT_AND_SWIM, Skip SKIP_CUTSCENE; at the wheel Gas and Brake are ACCELERATE and BRAKE,
 * H-brake HANDBRAKE_AND_AIR_SHOOT, Fire CAR_SHOOT, Horn HORN, the arrows VEHICLE_STEER_LEFT and _RIGHT and, while a
 * drive-by can be fired, ◀ Look and Look ▶ VEHICLE_SHOOT_LEFT and _RIGHT above them; flying, Fire is
 * AIR_SHOOT and Rocket CAR_SHOOT's place. The buttons the port has no widget for take free places of its grid: Jump and
 * Radio the hydraulics' (where a phone's weapon swap stands; the HUD's weapon icon swaps here), Crouch, Look back
 * and Nitrous a column further in, as far in again as the hydraulics are from the enter button (the phone's row above
 * stays clear, as the port's is but for a call: the wanted stars hang there under the status), the yaw there too. */
function portLayout(file:PortLayoutFile):Readonly<Record<LayoutGroup,Readonly<Record<string,PortPlace>>>>{
 const w=PORT_WIDGETS[file],[outer]=w.ENTER_CAR,[second,upper,size]=w.HYDRAULICS,lower=w.CAR_SHOOT[1],inner=2*second-outer;
 return {
  foot:{fire:w.TARGETING_AND_ATTACK,aim:w.VC_SHOOT,enter:w.ENTER_CAR,sprint:w.BUTTON_SPRINT_AND_SWIM,jump:w.HYDRAULICS,crouch:[inner,upper,size],skip:w.SKIP_CUTSCENE},
  vehicle:{gas:w.ACCELERATE,reverse:w.BRAKE,jump:w.HANDBRAKE_AND_AIR_SHOOT,fire:w.CAR_SHOOT,enter:w.ENTER_CAR,sprint:w.HORN,radio:w.HYDRAULICS,crouch:[inner,upper,size],
   nitro:[inner,lower,size],'steer-left':w.VEHICLE_STEER_LEFT,'steer-right':w.VEHICLE_STEER_RIGHT,'look-left':w.VEHICLE_SHOOT_LEFT,'look-right':w.VEHICLE_SHOOT_RIGHT,'reply-yes':w.POSITIVE,'reply-no':w.NEGATIVE,'store-accept':w.STORE_ACCEPT,'store-cancel':w.STORE_CANCEL,
   'rhythm-up':w.RHYTHM_UP,'rhythm-down':w.RHYTHM_DOWN,'rhythm-left':w.RHYTHM_LEFT,'rhythm-right':w.RHYTHM_RIGHT},
  aircraft:{gas:w.ACCELERATE,reverse:w.BRAKE,fire:w.HANDBRAKE_AND_AIR_SHOOT,rocket:w.CAR_SHOOT,jump:w.HYDRAULICS,enter:w.ENTER_CAR,'yaw-left':[inner,upper,size],'yaw-right':[inner,lower,size]}};
}
export const PORT_LAYOUTS=Object.fromEntries((Object.keys(PORT_WIDGETS) as PortLayoutFile[]).map(file=>[file,portLayout(file)])) as Readonly<Record<PortLayoutFile,ReturnType<typeof portLayout>>>;
export function fittedPad(file:PortLayoutFile,group:LayoutGroup|'store',width:number,height:number,scale:number){
 // Shop actions replace the driving pad. They must fit as a separate row.
 const slots=Object.entries(PORT_LAYOUTS[file][group==='store'?'vehicle':group])
  .filter(([name])=>group==='store'?name.startsWith('store-'):!/^(reply-|store-|rhythm-|skip$)/.test(name))
  .map(([name,[x,y,size]])=>({name,x,y,radius:PORT_SIZE[size]}));
 return fitTouchRows(slots,width,height,scale);
}
/** The enter widget's art (arm64 0x1004afd8c): a vehicle the button would enter shows its kind (a car fitted with
 * hydraulics its own), one the player sits in its kind too, and a jetpack the drop. The Vortex hovercraft (539) is a
 * boat. vehicles.ide's types stand for eVehicleType; f_heli is a car, as its jump table gives it. */
export function enterWidgetArt(vehicle:{type:string|null|undefined;modelId:number;hydraulics?:boolean}|undefined,entering:boolean,jetPack:boolean):TouchWidgetArt{
 if(!vehicle)return jetPack&&!entering?'hud_drop_jetpack':'hud_car';
 if(vehicle.modelId===539)return 'hud_boat';
 switch(vehicle.type){
  case 'mtruck':return 'hud_monstertruck';
  case 'quad':case 'bike':return 'hud_bike';
  case 'heli':return 'hud_chopper';
  case 'plane':case 'f_plane':return 'hud_plane';
  case 'boat':return 'hud_boat';
  case 'train':return 'hud_train';
  case 'bmx':return 'hud_bicycle';
  case 'trailer':return 'hud_trailer';
  case 'car':return entering&&vehicle.hydraulics?'hydraulicCar':'hud_car';
  default:return 'hud_car';
 }
}
// The floating stick uses the authored region. Context buttons align with Enter.
export function portLayoutFrame(file:PortLayoutFile):Readonly<Record<string,number>>{
 const w=PORT_WIDGETS[file];
 return {'--touch-row':w.ENTER_CAR[1],'--touch-stick-w':w.PED_MOVE[0],'--touch-stick-top':w.PED_MOVE[1]};
}
/** A button: its label, the key or mouse button it holds, whether a tap latches it (aim) rather than holds it, the
 * modes it shows in (all of them when unset), whether it shows only while the game offers it (setOffered), as the
 * mobile ports show their enter-vehicle button only beside a vehicle, and whether only the driver has it (a passenger
 * has no pedals, wheel or horn). */
interface ButtonSpec {label:string;code:string;className:string;toggle?:boolean;modes?:readonly TouchMode[];contextual?:boolean;icon?:TouchIcon;steering?:TouchSettings['steering'];driver?:boolean;
 /** The port's widget this button is, drawn with its texture (CTouchInterface::CreateAll's): the glyph is for the
  * buttons it has none for. */
 art?:TouchWidgetArt;
 /** A thumb slid onto another such button presses that one instead, as the ports' widgets answer whichever one a
  * touch is over each frame: rocking from Gas to Brake, across the steering arrows or the rudder. */
 slide?:boolean;
 /** Hidden while the game offers this other button, which does its work (the horn in a car with hydraulics). */
 givesWayTo?:string;
 /** A tap presses `code` for a frame; a drag is the car-gun stick (the Hydraulics button). */
 carGun?:boolean;
 /** Stands at another button's place (and moves with it in Adjust controls), the one it stands in for. */
 slot?:string;
 /** In these modes a finger held on it and moved turns the camera as the look drag does. */
 looksIn?:readonly TouchMode[];
 /** A tap, or a swipe to the right, presses `code` for a frame and a swipe to the left this code: the port's
  * SWIPE_RADIO_UP and _DOWN widgets, one place swiped either way, on the Radio button. */
 swipeBack?:string}
const BUTTONS:ButtonSpec[]=[
 // Fire held on foot or through a scope also aims: a finger that slides from it turns the camera as the look drag does
 // (the port's SHOOT_LOOK region round its attack button), so one thumb shoots and aims.
 {label:'Fire',code:'ControlLeft',className:'fire',modes:['foot','scope','vehicle','aircraft'],givesWayTo:'hop',looksIn:['foot','scope'],art:'punch'},
 // On a bicycle the car's weapon button is the bunny hop (CBmx::ProcessBunnyHop reads it): the port's BUNNY_HOP widget,
 // at the fire button's place.
 {label:'Bunny hop',code:'ControlLeft',className:'hop',modes:['vehicle'],contextual:true,icon:'jump',driver:true,slot:'fire'},
 {label:'Aim',code:'MouseAim',className:'aim',toggle:true,modes:['foot','scope'],icon:'target',art:'hud_lockon'},
 {label:'Jump',code:'Space',className:'jump',modes:['foot','swim'],icon:'jump'},
 {label:'H-brake',code:'Space',className:'jump',modes:['vehicle'],icon:'parking',art:'handbrake',driver:true,slide:true},
 {label:'Sprint',code:'ShiftLeft',className:'sprint',modes:['foot'],icon:'run',art:'sprint'},
 {label:'Horn',code:'KeyH',className:'sprint',modes:['vehicle'],icon:'horn',art:'horn',driver:true,givesWayTo:'hydraulics'},
 {label:'Enter',code:'KeyF',className:'enter',contextual:true,icon:'car',art:'hud_car'},
 {label:'Crouch',code:'KeyC',className:'crouch',modes:['foot','scope'],icon:'crouch',art:'hud_crouch'},
 // At the wheel the eye looks behind (both look keys together, the PC's middle button); left and right come above the
 // buttons when a drive-by can be fired or a help text asks.
 {label:'Look back',code:'MouseMiddle',className:'crouch',modes:['vehicle'],icon:'eye'},
 // At the wheel the right thumb has the pedals, as the mobile ports give it, so the stick can steer to full lock
 // while the car accelerates (a stick pushed only sideways is no push forward).
 {label:'Gas',code:'KeyW',className:'gas',modes:['vehicle'],icon:'up',art:'accelerate',driver:true,slide:true},
 {label:'Brake',code:'KeyS',className:'reverse',modes:['vehicle'],icon:'down',art:'brake',driver:true,slide:true},
 // N tunes the radio on to the next station, as a tap does; a swipe to the left tunes back (the mobile ports swipe for
 // it, either way: the PC's Shift+N).
 {label:'Radio',code:'KeyN',className:'radio',modes:['vehicle'],contextual:true,icon:'music',art:'radiostation',swipeBack:'RadioBack'},
 // A car fitted with hydraulics (a lowrider): the port's HYDRAULICS widget, at its own place, the radio moving to the
 // horn's (whose press the hydraulics take, CAutomobile::HydraulicControl). A tap raises or drops the car, as the horn
 // does; a drag from it is the car-gun stick, the corners rising the way it is pushed (the PC's numpad 8, 2, 4 and 6).
 {label:'Hydraulics',code:'KeyH',className:'hydraulics',modes:['vehicle'],contextual:true,icon:'hydraulics',art:'hydraulicCar',driver:true,carGun:true},
 // A car fitted with nitro fires it with the car's weapon button: the port gives it a button of its own, shown only then.
 {label:'Nitrous',code:'ControlLeft',className:'nitro',modes:['vehicle'],contextual:true,icon:'bolt',art:'hud_nitro'},
 // A cutscene, or a scripted scene in the widescreen bars: the cluster gives way to Skip (CCutsceneMgr's skip is Space or
 // Return just pressed), offered while the scene can be skipped.
 {label:'Skip',code:'SceneSkip',className:'skip',modes:['cutscene'],contextual:true},
 // The port's default steering: left and right arrows under the left thumb (A and D), in place of the stick.
 {label:'Steer left',code:'KeyA',className:'steer-left',modes:['vehicle'],icon:'left',art:'hud_left',steering:'arrows',driver:true,slide:true},
 {label:'Steer right',code:'KeyD',className:'steer-right',modes:['vehicle'],icon:'right',art:'hud_right',steering:'arrows',driver:true,slide:true},
 // Flying, the stick is the yoke (pitch and roll) and the right thumb has the throttle, the rudder, the wheel brake
 // (a helicopter's hover hold) and the rockets: the PC's W/S, Q/E, Space and B.
 // Through a scope (the sniper rifle, the camera, the rocket launchers) Jump and Sprint give way to the zoom: the
 // PC's X and Z.
 {label:'Zoom +',code:'KeyX',className:'jump',modes:['scope'],icon:'zoomIn',art:'hud_plus'},
 {label:'Zoom −',code:'KeyZ',className:'sprint',modes:['scope'],icon:'zoomOut',art:'hud_minus'},
 // In the water the fire button dives under and Sprint swims the fast stroke: the mobile ports' Dive and Swim.
 {label:'Dive',code:'ControlLeft',className:'fire',modes:['swim'],icon:'dive',art:'hud_dive'},
 {label:'Swim',code:'ShiftLeft',className:'sprint',modes:['swim'],icon:'swim',art:'hud_swim'},
 {label:'Thrust',code:'KeyW',className:'gas',modes:['aircraft'],icon:'up',art:'accelerate',slide:true},
 {label:'Slow',code:'KeyS',className:'reverse',modes:['aircraft'],icon:'down',art:'brake',slide:true},
 {label:'Brake',code:'Space',className:'jump',modes:['aircraft'],icon:'parking',art:'handbrake',slide:true},
 {label:'◀ Yaw',code:'KeyQ',className:'yaw-left',modes:['aircraft'],icon:'left',slide:true},
 {label:'Yaw ▶',code:'KeyE',className:'yaw-right',modes:['aircraft'],icon:'right',slide:true},
 {label:'Rocket',code:'KeyB',className:'rocket',modes:['aircraft'],icon:'rocket',art:'hud_rockets'},
];
/** Controls the game asks for only now and then, by the pad action the help text names: a button for each shows above
 * the others while the help box or prompt asks for it (a yes-or-no question, collecting a pickup, a crew order). */
const CONTEXT:readonly {action:string;label:string;code:string;name?:string;widget?:{className:string;icon:TouchIcon;art:TouchWidgetArt}}[]=[
 // A yes or a no (a question, a word to a ped): the port's POSITIVE and NEGATIVE widgets, a thumb each, at their places
 // (low in the middle on a phone, high on an iPad's 4:3).
 {action:'CONVERSATION_YES',label:'Yes',code:'KeyY',widget:{className:'reply-yes',icon:'thumbUp',art:'Yes'}},{action:'CONVERSATION_NO',label:'No',code:'KeyN',widget:{className:'reply-no',icon:'thumbDown',art:'No'}},
 {action:'PED_ANSWER_PHONE',label:'Action',code:'Tab'},{action:'TOGGLE_SUBMISSIONS',label:'Mission',code:'Digit2'},
 {action:'GROUP_CONTROL_FWD',label:'Follow',code:'KeyG'},{action:'GROUP_CONTROL_BWD',label:'Stay',code:'KeyH'},
 // Targeting a Families member who would join: the port's GANG_RECRUIT (the same button as Follow).
 {action:'GANG_RECRUIT',label:'Recruit',code:'KeyG'},
 // In a vehicle, looking out of either side (the PC's Q and E), for a drive-by: round buttons of their own, the port's
 // VEHICLE_SHOOT_LEFT and _RIGHT widgets above the steering arrows. On foot, looking behind.
 {action:'VEHICLE_LOOKLEFT',label:'◀ Look',code:'KeyQ',widget:{className:'look-left',icon:'shootLeft',art:'leftshoot'}},
 {action:'VEHICLE_LOOKRIGHT',label:'Look ▶',code:'KeyE',widget:{className:'look-right',icon:'shootRight',art:'shoot'}},
 {action:'PED_LOOKBEHIND',label:'Look back',code:'MouseMiddle'},
 // Flying: the landing gear of a plane that retracts it, once in the air, and the Hydra's vertical lift (the PC's G and T).
 {action:'AIRCRAFT_GEAR',label:'Gear',code:'KeyG'},{action:'AIRCRAFT_VTOL',label:'VTOL',code:'KeyT'},
 // A script menu (a shop's, the barber's, a garage's colours): the mobile ports' arrow widgets, Select and Back, which
 // the host writes straight to the pad's d-pad, cross and triangle.
 // The arrows are the pad's d-pad, which a minigame reads too (scriptButtons).
 {action:'MENU_UP',label:'▲',code:'MenuUp',name:'Up'},{action:'MENU_DOWN',label:'▼',code:'MenuDown',name:'Down'},
 {action:'MENU_LEFT',label:'◀',code:'MenuLeft',name:'Left'},{action:'MENU_RIGHT',label:'▶',code:'MenuRight',name:'Right'},
 // Select and Back are the port's STORE_ACCEPT and STORE_CANCEL, large under the right thumb, the rest of the buttons
 // giving way while the menu is up (the script holds the player still).
 // A dance or another rhythm game reading the left stick while the script holds CJ: the port's RHYTHM_UP, _DOWN, _LEFT
 // and _RIGHT widgets, a diamond under the right thumb, each pushing the stick full one way (the PC's movement keys).
 {action:'RHYTHM_UP',label:'Up',code:'KeyW',widget:{className:'rhythm-up',icon:'up',art:'YellowArrow'}},{action:'RHYTHM_DOWN',label:'Down',code:'KeyS',widget:{className:'rhythm-down',icon:'down',art:'BlueArrow'}},
 {action:'RHYTHM_LEFT',label:'Left',code:'KeyA',widget:{className:'rhythm-left',icon:'left',art:'RedArrow'}},{action:'RHYTHM_RIGHT',label:'Right',code:'KeyD',widget:{className:'rhythm-right',icon:'right',art:'GreenArrow'}},
 {action:'MENU_BACK',label:'Back',code:'MenuBack',widget:{className:'store-cancel',icon:'close',art:'hud_x'}},{action:'MENU_SELECT',label:'Select',code:'MenuSelect',widget:{className:'store-accept',icon:'check',art:'hud_check'}},
];
/** How long the weapon icon is held to open the arsenal rather than step the weapon. */
const ARSENAL_HOLD_MS=500;
/** The Analog Sensitivity setting's default (MOB_ANA, 20 to 45): the steering stick's travel shrinks as it rises. */
export const ANALOG_SENSITIVITY_DEFAULT=27;
/** How far the stick's knob travels from where the thumb came down, on the port's 640-wide screen, as its widgets clamp
 * the thumb: on foot CWidgetRegionMove's 0.45 of the PED_MOVE region's half width (54 on a phone, less on a tablet's
 * narrower region); at the wheel and flying the steering stick's 0.65 less Analog Sensitivity's hundredths of
 * VEHICLE_STEER_ANALOG's 130 (49.4). The screen's width carries it to pixels, as the buttons' sizes. */
export function portStickTravel(file:PortLayoutFile,mode:TouchMode,sensitivity=ANALOG_SENSITIVITY_DEFAULT){
 const f=Math.fround;
 return mode==='vehicle'||mode==='aircraft'?f(f(f(.65)-f(sensitivity/100))*130):f(f(.45)*PORT_WIDGETS[file].PED_MOVE[0]/2);
}
/** A button centred at its place on the port's screen, at its size (the CSS lays the place over the safe area). */
const portPlace=(element:HTMLElement,[x,y,size]:PortPlace)=>{
 for(const [name,value] of [['--x',x],['--y',y],['--r',PORT_SIZE[size]]] as const)if(element.style.getPropertyValue(name)!==String(value))element.style.setProperty(name,String(value));};
function placeBox(element:HTMLElement,box:TouchBox){
 element.style.setProperty('--pad-x',box.left+'px');
 element.style.setProperty('--pad-y',box.top+'px');
 element.style.setProperty('--pad-size',box.size+'px');
}
/** Keeps a finger's later events on the element it came down on; a pointer the browser no longer tracks throws. */
const capture=(element:Element,pointerId:number)=>{try{element.setPointerCapture?.(pointerId);}catch{/* the pointer is already gone */}};
const POINTER_END=['pointerup','pointercancel','lostpointercapture'] as const;
/** Camera drag gain: a finger's pixels to the mouse's movement units. */
const LOOK_GAIN=1.6;
export class TouchControls {
 readonly element=document.createElement('div');
 private stickBase=document.createElement('div');
 private stickZone=document.createElement('div');
 /** The stick's travel in CSS pixels now (portStickTravel on this screen and mode). */
 private stickTravel=56;
 private stickKnob=document.createElement('div');
 private stickPointer?:number;private stickOrigin={x:0,y:0};
 private lookPointer?:number;private lookLast={x:0,y:0};
 /** Through a scope, the two fingers on the look side pinching the zoom, and how far apart they were last. */
 private pinch?:{a:number;b:number;spread:number};private lookFingers=new Map<number,{x:number;y:number}>();
 private held=new Map<number,{code:string;element:HTMLElement}>();
 private swipeCancels=new Map<HTMLElement,()=>void>();
 private cancelWeaponPress=()=>{};
 private context:{action:string;element:HTMLButtonElement}[]=[];
 private latched=new Set<string>();
 private buttons:{spec:ButtonSpec;element:HTMLButtonElement}[]=[];
 private crouchButton!:HTMLButtonElement;
 /** Reflect the accepted stance, including automatic stand-up and a blocked attempt to stand. */
 setCrouched(crouched:boolean){
  const pressed=String(crouched);
  if(this.crouchButton.getAttribute('aria-pressed')!==pressed)this.crouchButton.setAttribute('aria-pressed',pressed);
 }
 private mode?:TouchMode;
 /** A tablet takes the port's iPad layouts. */
 private readonly tablet=isTabletScreen();
 private safeArea?:DOMRectReadOnly;
 private offered=new Set<string>();
 private abort=new AbortController();
 constructor(private readonly input:Input,parent:HTMLElement,actions:{pause:()=>void;arsenal?:()=>void;playOn?:()=>void},private settings:TouchSettings=DEFAULT_TOUCH,private readonly changeSettings:(settings:TouchSettings)=>void=()=>{}){
  const options={signal:this.abort.signal};
  this.element.className='touch-controls';this.element.setAttribute('aria-label','Touch controls');useTouchWidgetAtlas();
  const look=document.createElement('div');look.className='touch-look';
  const stickZone=this.stickZone;stickZone.className='touch-stick-zone';
  this.stickBase.className='touch-stick';this.stickKnob.className='touch-stick-knob';this.stickBase.append(this.stickKnob);this.stickBase.hidden=true;
  // The lesson points to an example drag origin. Touches still start anywhere in PED_MOVE.
  const guide=document.createElement('div');guide.className='touch-stick-guide';guide.setAttribute('aria-hidden','true');
  stickZone.append(this.stickBase,guide);
  const pad=document.createElement('div');pad.className='touch-buttons';
  for(const spec of BUTTONS){
   const button=document.createElement('button');button.type='button';button.className=`touch-button ${spec.className}`;button.dataset.code=spec.code;button.setAttribute('aria-label',spec.label);
   if(spec.code==='KeyC')this.crouchButton=button;
   if(spec.art){button.innerHTML=touchWidgetArtHtml(spec.art);button.classList.add('art');}else if(spec.icon)button.innerHTML=touchIconSvg(spec.icon);else button.textContent=spec.label;
   if(spec.carGun){this.carGunButton(spec,button,options);pad.append(button);this.buttons.push({spec,element:button});continue;}
   if(spec.swipeBack){this.swipeButton(spec,spec.swipeBack,button,options);pad.append(button);this.buttons.push({spec,element:button});continue;}
   button.addEventListener('pointerdown',e=>{e.preventDefault();e.stopPropagation();capture(button,e.pointerId);
    if(this.editing){this.drag(e,spec,button);return;}
    this.buzz();if(spec.toggle){if(this.latched.has(spec.code)){this.latched.delete(spec.code);input.release(spec.code);button.classList.remove('on');}else{this.latched.add(spec.code);input.hold(spec.code);button.classList.add('on');}return;}
    this.holdButton(e.pointerId,button,spec.code,e.timeStamp);},options);
   if(spec.slide)button.addEventListener('pointermove',e=>{if(!this.editing)this.slide(e);},options);
   if(spec.looksIn){const last=new Map<number,{x:number;y:number}>();
    button.addEventListener('pointerdown',e=>{if(!this.editing)last.set(e.pointerId,{x:e.clientX,y:e.clientY});},options);
    button.addEventListener('pointermove',e=>{const from=last.get(e.pointerId);if(!from||this.held.get(e.pointerId)?.element!==button||!spec.looksIn!.includes(this.mode??'foot'))return;
     input.lookX+=(e.clientX-from.x)*LOOK_GAIN*this.settings.lookSpeed;input.lookY+=(e.clientY-from.y)*LOOK_GAIN*this.settings.lookSpeed;last.set(e.pointerId,{x:e.clientX,y:e.clientY});input.touches++;},options);
    for(const type of POINTER_END)button.addEventListener(type,e=>{last.delete(e.pointerId);},options);}
   if(!spec.toggle)for(const type of POINTER_END)button.addEventListener(type,e=>this.releaseButton(e.pointerId,type==='pointerup',type==='pointerup'?e.timeStamp:undefined),options);
   pad.append(button);this.buttons.push({spec,element:button});
  }
  const top=document.createElement('div');top.className='touch-top';
  // As in the iOS and Android port the radar (moved to the top left) opens the map and the weapon icon, held, the
  // arsenal; the one top button left is the pause button, under the radar.
  {const button=document.createElement('button');button.type='button';button.className='touch-button small pause';button.setAttribute('aria-label','Pause');
   button.innerHTML='<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="6" y="5" width="4" height="14" rx="1"/><rect x="14" y="5" width="4" height="14" rx="1"/></svg>';
   button.addEventListener('pointerdown',e=>{e.preventDefault();e.stopPropagation();actions.pause();},options);top.append(button);}
  // Beside it the camera button: the PC's V (CAMERA_CHANGE_VIEW_ALL_SITUATIONS), which a phone has no key for, steps
  // the follow camera's distance on foot and the car camera's zoom at the wheel.
  {const button=this.cameraButton;button.type='button';button.className='touch-button small camera';button.setAttribute('aria-label','Camera view');
   button.innerHTML=touchWidgetArtHtml('cam-toggle');button.classList.add('art');
   button.addEventListener('pointerdown',e=>{e.preventDefault();e.stopPropagation();this.buzz();input.tap('KeyV');},options);top.append(button);}
  // A phone held upright squeezes the HUD, which is laid out for a sideways screen: until it is turned, a card asks for
  // that (the game holds underneath, as switching apps holds it). Play anyway keeps it upright for the rest of the visit
  // and plays on.
  const rotate=document.createElement('div');rotate.className='touch-rotate';rotate.hidden=true;
  rotate.setAttribute('role','dialog');rotate.setAttribute('aria-modal','true');rotate.setAttribute('aria-labelledby','touch-rotate-title');
  const rotateText=document.createElement('p');rotateText.id='touch-rotate-title';rotateText.textContent='Turn your phone sideways to play';
  const rotateDismiss=document.createElement('button');rotateDismiss.type='button';rotateDismiss.className='touch-button small';rotateDismiss.textContent='Play anyway';
  const dismissRotate = (e: Event) => {
    if (rotate.hidden) return;
    e.preventDefault(); e.stopPropagation();
    rotate.hidden = true;
    rotate.classList.add('dismissed');
    actions.playOn?.();
  };
  rotateDismiss.addEventListener('pointerdown',dismissRotate,options);
  rotateDismiss.addEventListener('click',dismissRotate,options);
  rotate.addEventListener('keydown',event=>{if(event.key==='Tab')event.preventDefault();event.stopPropagation();},options);
  rotate.append(rotateText,rotateDismiss);this.rotateCard=rotate;
  // After the tutorial a hold on the status readout still shows the bars.
  // Use a separate hold so touching the HUD cannot collect or replace a pickup.
  const readout=parent.querySelector<HTMLElement>('.status-numbers');
  if(readout){
   readout.addEventListener('pointerdown',e=>{
    if(this.element.hidden||this.editing||e.pointerType!=='touch')return;
    e.preventDefault();e.stopPropagation();capture(readout,e.pointerId);
    this.holdButton(e.pointerId,readout,'VitalStats');
   },options);
   for(const type of POINTER_END)readout.addEventListener(type,e=>this.releaseButton(e.pointerId,false),options);
  }
  const context=document.createElement('div');context.className='touch-context';
  for(const {action,label,code,name,widget} of CONTEXT){
   const button=document.createElement('button');button.type='button';button.dataset.code=code;button.hidden=true;
   if(widget){button.className=`touch-button ${widget.className} art`;button.innerHTML=touchWidgetArtHtml(widget.art);button.setAttribute('aria-label',label);}
   else{button.textContent=label;button.className='touch-button small';if(name)button.setAttribute('aria-label',name);}
   button.addEventListener('pointerdown',e=>{e.preventDefault();e.stopPropagation();capture(button,e.pointerId);this.holdButton(e.pointerId,button,code);this.buzz();},options);
   for(const type of POINTER_END)button.addEventListener(type,e=>this.releaseButton(e.pointerId,type==='pointerup'),options);
   (widget?pad:context).append(button);this.context.push({action,element:button});
  }
  // The port's steering popup: the first time at the wheel it asks how to steer, and keeps the answer (the touch settings
  // change it later).
  this.steeringPopup.className='touch-steering-choice';this.steeringPopup.hidden=true;this.steeringPopup.setAttribute('role','dialog');this.steeringPopup.setAttribute('aria-label','Choose steering');
  this.steeringPopup.innerHTML='<p>How do you want to steer?</p><div></div>';
  for(const [value,label] of [['stick','Stick'],['arrows','Arrows'],['tilt','Tilt']] as const){
   const button=document.createElement('button');button.type='button';button.className='touch-button small';button.textContent=label;button.dataset.steering=value;
   // Touch clicks are suppressed by the pad. Only the finger that started
   // this choice may finish it, including across a scene or overlay change.
   button.addEventListener('pointerdown',e=>{
    e.preventDefault();e.stopPropagation();
    this.steeringPress={button,id:e.pointerId};
   },options);
   for(const type of POINTER_END)button.addEventListener(type,e=>{
    if(this.steeringPress?.button!==button||this.steeringPress.id!==e.pointerId)return;
    this.steeringPress=undefined;
    if(type==='pointerup'){e.preventDefault();e.stopPropagation();void this.chooseSteering(value);}
   },options);
   button.addEventListener('click',e=>{if(!e.detail)void this.chooseSteering(value);},options);
   this.steeringPopup.querySelector('div')!.append(button);
  }
  // Adjusting the layout: which layout's buttons, Reset and Done, at the top where no button sits.
  this.adjustBar.className='touch-adjust';this.adjustBar.hidden=true;this.adjustBar.setAttribute('aria-label','Adjust controls');
  this.adjustBar.innerHTML='<p>Drag the buttons where your thumbs want them.</p><div></div><div class="touch-adjust-size" hidden><span></span></div>';
  for(const [action,label] of [['foot','On foot'],['vehicle','Driving'],['aircraft','Flying'],['reset','Reset'],['done','Done']] as const){
   const button=document.createElement('button');button.type='button';button.className='touch-button small';button.textContent=label;
   if(action==='foot'||action==='vehicle'||action==='aircraft')button.dataset.layout=action;
   // On the lift, as the steering question's: the touch layer takes the click a tap would make.
   button.addEventListener('pointerdown',e=>{e.preventDefault();e.stopPropagation();},options);
   button.addEventListener('pointerup',e=>{e.preventDefault();e.stopPropagation();if(!this.editing)return;
    if(action==='done')this.finishAdjusting(true);
    else if(action==='reset'){const group=layoutGroup(this.mode??'foot');for(const key of Object.keys(this.editing.layout))if(key.startsWith(`${group}:`))delete this.editing.layout[key];this.place();}
    else this.showLayout(action);},options);
   this.adjustBar.querySelector('div')!.append(button);
  }
  // The size of the button touched last, a tenth at a time.
  {const row=this.adjustBar.querySelector<HTMLElement>('.touch-adjust-size')!;
   for(const [step,label,name] of [[-.1,'−','Smaller'],[.1,'+','Bigger']] as const){
    const button=document.createElement('button');button.type='button';button.className='touch-button small';button.textContent=label;button.setAttribute('aria-label',name);
    button.addEventListener('pointerdown',e=>{e.preventDefault();e.stopPropagation();},options);
    button.addEventListener('pointerup',e=>{e.preventDefault();e.stopPropagation();this.resize(step);},options);
    if(step>0)row.append(this.sizeReadout);
    row.append(button);
   }}
  this.element.append(look,stickZone,pad,top,context,this.steeringPopup,this.adjustBar);parent.append(this.element,rotate);
  // The HUD's weapon icon is the weapon button, as the mobile ports': a tap takes the next weapon (E) and a swipe to the
  // left the one before (Q), on foot.
  const slot=parent.querySelector<HTMLElement>('.weapon-slot');
  const openArsenal=actions.arsenal;
  if(slot){let press:{id:number;x:number;at:number;timer?:number;held:boolean}|undefined;
   this.cancelWeaponPress=()=>{if(!press)return;window.clearTimeout(press.timer);press=undefined;};
   slot.addEventListener('pointerdown',e=>{e.preventDefault();e.stopPropagation();capture(slot,e.pointerId);
    if(press)return;
    const p={id:e.pointerId,x:e.clientX,at:openArsenal?performance.now():0,held:false,timer:openArsenal?window.setTimeout(()=>{p.held=true;openArsenal();},ARSENAL_HOLD_MS):undefined};press=p;},options);
   slot.addEventListener('pointerup',e=>{if(press?.id!==e.pointerId)return;const p=press;press=undefined;window.clearTimeout(p.timer);
    // A hold whose timer a long frame kept waiting is still a hold.
    if(openArsenal&&!p.held&&performance.now()-p.at>=ARSENAL_HOLD_MS){p.held=true;openArsenal();}
    if(!p.held&&(this.mode==='foot'||this.mode==='scope'))input.tap(e.clientX-p.x<-24?'KeyQ':'KeyE');},options);
   for(const type of ['pointercancel','lostpointercapture'] as const)slot.addEventListener(type,e=>{
    if(press?.id!==e.pointerId)return;window.clearTimeout(press.timer);press=undefined;},options);
   // No click or long-press menu after the finger lifts: held, the icon opens the arsenal, whose close button lies under
   // the same spot and would take the click the lift makes.
   slot.addEventListener('touchstart',e=>{if(e.cancelable)e.preventDefault();},{...options,passive:false});
   slot.addEventListener('contextmenu',e=>e.preventDefault(),options);}
  // The trip skip's icon (CHud::DrawTripSkip, up while a skip can be taken) is its own button on a phone: held, it holds
  // Y, CONVERSATION_YES, the D-pad right the skip waits for; its help says so only the first time.
  const tripSkip=parent.querySelector<HTMLElement>('.trip-skip');
  if(tripSkip){tripSkip.setAttribute('role','button');tripSkip.setAttribute('aria-label','Trip skip');
   tripSkip.addEventListener('pointerdown',e=>{e.preventDefault();e.stopPropagation();capture(tripSkip,e.pointerId);this.holdButton(e.pointerId,tripSkip,'KeyY');this.buzz();},options);
   for(const type of POINTER_END)tripSkip.addEventListener(type,e=>this.releaseButton(e.pointerId,type==='pointerup'),options);
   tripSkip.addEventListener('touchstart',e=>{if(e.cancelable)e.preventDefault();},{...options,passive:false});}
  // Keep input relative to the actual touch. CSS moves only the drawn ring
  // inward near a screen edge, so touching the corner is still neutral.
  stickZone.addEventListener('pointerdown',e=>{if(this.stickPointer!==undefined)return;e.preventDefault();capture(stickZone,e.pointerId);
   this.stickPointer=e.pointerId;this.stickOrigin={x:e.clientX,y:e.clientY};const r=stickZone.getBoundingClientRect();
   this.stickBase.style.setProperty('--stick-x',`${e.clientX-r.left}px`);
   this.stickBase.style.setProperty('--stick-y',`${e.clientY-r.top}px`);
   this.stickBase.hidden=false;this.moveStick(e.clientX,e.clientY);},options);
  stickZone.addEventListener('pointermove',e=>{if(e.pointerId===this.stickPointer)this.moveStick(e.clientX,e.clientY);},options);
  const stickUp=(e:PointerEvent)=>{if(e.pointerId===this.stickPointer)this.releaseStick();};
  for(const type of POINTER_END)stickZone.addEventListener(type,stickUp,options);
  // The right side drags the camera as the mouse does.
  // Through a scope a second finger there pinches: spread, the two zoom in, as the mobile ports' sniper rifle and camera
  // do (its help: "Pinching your fingers on the screen away from each other zooms in"); one lifted, the other looks on.
  const spread=(a:number,b:number)=>{const p=this.lookFingers.get(a),q=this.lookFingers.get(b);return p&&q?Math.hypot(p.x-q.x,p.y-q.y):0;};
  look.addEventListener('pointerdown',e=>{
   if(this.lookPointer===undefined){e.preventDefault();capture(look,e.pointerId);this.lookPointer=e.pointerId;this.lookLast={x:e.clientX,y:e.clientY};this.lookFingers.set(e.pointerId,{x:e.clientX,y:e.clientY});}
   else if(this.mode==='scope'&&!this.pinch&&e.pointerId!==this.lookPointer){e.preventDefault();capture(look,e.pointerId);this.lookFingers.set(e.pointerId,{x:e.clientX,y:e.clientY});
    this.pinch={a:this.lookPointer,b:e.pointerId,spread:spread(this.lookPointer,e.pointerId)};}},options);
  look.addEventListener('pointermove',e=>{if(!this.lookFingers.has(e.pointerId))return;this.lookFingers.set(e.pointerId,{x:e.clientX,y:e.clientY});
   const pinch=this.pinch;
   // Out of the scope mid-pinch, the first finger looks on from where it is.
   if(pinch&&this.mode!=='scope'){this.pinch=undefined;const at=this.lookFingers.get(pinch.a);if(at)this.lookLast={...at};return;}
   if(pinch){if(e.pointerId!==pinch.a&&e.pointerId!==pinch.b)return;const now=spread(pinch.a,pinch.b);
    if(now>0&&pinch.spread>0){input.pinch*=now/pinch.spread;input.touches++;}pinch.spread=now;return;}
   if(e.pointerId!==this.lookPointer)return;input.lookX+=(e.clientX-this.lookLast.x)*LOOK_GAIN*this.settings.lookSpeed;input.lookY+=(e.clientY-this.lookLast.y)*LOOK_GAIN*this.settings.lookSpeed;this.lookLast={x:e.clientX,y:e.clientY};input.touches++;},options);
  const lookUp=(e:PointerEvent)=>{this.lookFingers.delete(e.pointerId);const pinch=this.pinch;
   if(pinch&&(e.pointerId===pinch.a||e.pointerId===pinch.b)){this.pinch=undefined;const other=e.pointerId===pinch.a?pinch.b:pinch.a,at=this.lookFingers.get(other);
    this.lookPointer=at?other:undefined;if(at)this.lookLast={...at};}
   else if(e.pointerId===this.lookPointer)this.lookPointer=undefined;};
  for(const type of POINTER_END)look.addEventListener(type,lookUp,options);
  // No page scroll, zoom or long-press menu under the thumbs.
  this.element.addEventListener('touchstart',e=>{if(e.cancelable)e.preventDefault();},{...options,passive:false});
  this.element.addEventListener('contextmenu',e=>e.preventDefault(),options);
  this.setMode('foot');
  // The screen's shape picks the layout file, and a turn or the browser's bars change it.
  // A change to the safe area need not fire a window resize. Observe the
  // content box inside the pad's inset padding, never its moving children.
  const area=new ResizeObserver(([entry])=>{
   if(!entry.contentRect.width||!entry.contentRect.height)return;
   this.safeArea=entry.contentRect;this.place();
  });
  area.observe(pad);
  this.abort.signal.addEventListener('abort',()=>area.disconnect(),{once:true});
  const interrupt=()=>{this.releaseButtonsAndStick();this.releaseLook();this.steer();};
  // A turn changes the coordinate system of every held gesture. Browser
  // toolbar resizes in the same orientation should leave them alone.
  window.matchMedia('(orientation: portrait)').addEventListener('change',interrupt,options);
  // The screen can also turn 180 degrees without changing the media query.
  globalThis.screen?.orientation?.addEventListener?.('change',interrupt,options);
  window.addEventListener('resize',()=>this.place(),options);
  window.addEventListener('blur',interrupt,options);
  document.addEventListener('visibilitychange',()=>{if(document.hidden)interrupt();},options);
  // Tilt steering reads the device's orientation (the port's accelerometer option).
  window.addEventListener('deviceorientation',e=>{if(this.settings.steering==='tilt'&&!document.hidden)this.steer(e);},options);
  // Gyro aiming reads the rate the device turns at, while aiming on foot or through a scope (gyroAim).
  let lastMotion:number|undefined;
  // A stream that stopped (a hidden page, the sensors paused) starts again from its next event, not with its gap.
  window.addEventListener('devicemotion',e=>{const gap=lastMotion===undefined?0:(e.timeStamp-lastMotion)/1000,seconds=gap>.1?0:gap;lastMotion=e.timeStamp;
   if(!this.settings.gyroAim||this.element.hidden||this.editing||!(this.mode==='scope'||this.mode==='foot'&&input.down('MouseAim')))return;
   const angle=globalThis.screen?.orientation?.angle??(globalThis as {orientation?:number}).orientation??0,turn=gyroLook(e.rotationRate,angle,seconds);
   if(!turn.yaw&&!turn.pitch)return;input.gyroYaw+=turn.yaw*this.settings.lookSpeed;input.gyroPitch+=turn.pitch*this.settings.lookSpeed;input.touches++;},options);
  this.apply(settings);
 }
 // Arrow steering leaves the left thumb area above the arrows free for
 // vertical weight shifts. Never let that drag take over the steering axis.
 private leanOnly=false;
 private moveStick(x:number,y:number){
  let dx=this.leanOnly?0:x-this.stickOrigin.x,dy=y-this.stickOrigin.y;const length=Math.hypot(dx,dy);
  const travel=this.stickTravel;
  if(length>travel){dx*=travel/length;dy*=travel/length;}
  this.stickKnob.style.transform=`translate(${dx}px,${dy}px)`;
  if(this.leanOnly){this.input.bicycleLean=Math.abs(dy/travel)>.12?-dy/travel:0;return;}
  const stick={x:dx/travel,y:-dy/travel};this.input.stick=stick;this.input.stickFromPad=false;
  // A light push walks (the PC's walk key); past half way CJ runs.
  if(Math.hypot(stick.x,stick.y)<.55)this.input.hold('AltLeft');else this.input.release('AltLeft');
 }
 private holdButton(id:number,element:HTMLElement,code:string,at?:number){
  this.held.set(id,{code,element});this.input.hold(code,'touch',true,at);element.classList.add('on');
 }
 private releaseButton(id:number,completed:boolean,at?:number){
  const held=this.held.get(id);if(!held)return;
  this.held.delete(id);
  let codeHeld=this.latched.has(held.code),elementHeld=false;
  for(const other of this.held.values()){
   if(other.code===held.code)codeHeld=true;
   if(other.element===held.element)elementHeld=true;
  }
  if(!codeHeld){if(completed)this.input.releaseAfterFrame(held.code,'touch',held.element,at);else this.input.cancel(held.code,'touch',at);}
  if(!elementHeld)held.element.classList.remove('on');
 }
 private releaseElement(element:HTMLElement){
  this.input.cancelTouchTaps(element);
  for(const [id,held] of this.held)if(held.element===element)this.releaseButton(id,false);
  this.swipeCancels.get(element)?.();
  element.classList.remove('on');
 }
 /** On foot, through a scope, swimming, at the wheel, flying or watching a scene: the other modes' buttons are hidden,
  * and a latched aim is let go anywhere it cannot aim. */
 setMode(mode:TouchMode){
  // Adjusting the layout, the game's mode waits until Done.
  if(this.editing){this.editing.mode=mode;return;}
  if(mode===this.mode)return;
  this.mode=mode;this.element.dataset.mode=mode;
  const entry=this.buttons.find(({spec})=>spec.className==='enter');
  entry?.element.setAttribute('aria-label',mode==='vehicle'||mode==='aircraft'?'Exit':'Enter');
  if(mode!=='foot'&&mode!=='scope')this.cancelWeaponPress();
  if(mode==='cutscene'){this.releaseStick();this.releaseLook();}
  else if(mode==='vehicle'&&this.settings.steering==='arrows')this.releaseStick();
  this.showButtons();this.steer();this.place();
  // A cutscene's camera is the script's, and a scope's is the weapon's own.
  this.cameraButton.hidden=mode==='cutscene'||mode==='scope';
  if(mode!=='foot'&&mode!=='scope'){for(const code of this.latched)this.input.cancel(code);this.latched.clear();}
  for(const {spec,element} of this.buttons)if(spec.toggle)element.classList.toggle('on',this.latched.has(spec.code));
 }
 /** The Hydraulics button: a tap is a press of its key for a frame (the horn's toggle), a drag past a few pixels the
  * car-gun stick, a button's width to full travel, held at the PC's numpad keys too past half way (the scripts read
  * the turret actions from those). */
 private carGunButton(spec:ButtonSpec,button:HTMLButtonElement,options:AddEventListenerOptions){
  let finger:{id:number;x:number;y:number;moved:boolean}|undefined;const keys=['Numpad4','Numpad6','Numpad8','Numpad2'];
  const stick=(x:number,y:number,canceled=false)=>{this.input.carGunStick=x||y?{x,y}:undefined;
   const want=new Set([...x<-.5?['Numpad4']:[],...x>.5?['Numpad6']:[],...y<-.5?['Numpad8']:[],...y>.5?['Numpad2']:[]]);
   for(const key of keys)if(want.has(key))this.input.hold(key);else if(canceled)this.input.cancel(key);else this.input.release(key);};
  button.addEventListener('pointerdown',e=>{e.preventDefault();e.stopPropagation();capture(button,e.pointerId);
   if(this.editing||finger)return;finger={id:e.pointerId,x:e.clientX,y:e.clientY,moved:false};button.classList.add('on');this.buzz();},options);
  button.addEventListener('pointermove',e=>{if(e.pointerId!==finger?.id)return;
   const dx=e.clientX-finger.x,dy=e.clientY-finger.y,reach=Math.max(24,button.getBoundingClientRect().width);
   if(!finger.moved&&Math.hypot(dx,dy)<8)return;finger.moved=true;
   const clamp=(v:number)=>Math.max(-1,Math.min(1,v/reach));stick(clamp(dx),clamp(dy));},options);
  const up=(e:PointerEvent)=>{if(e.pointerId!==finger?.id)return;const canceled=e.type!=='pointerup',tapped=!finger.moved&&!canceled;finger=undefined;button.classList.remove('on');stick(0,0,canceled);
   if(tapped){this.input.hold(spec.code);this.input.releaseAfterFrame(spec.code,'touch',button);}};
  for(const type of POINTER_END)button.addEventListener(type,up,options);
  this.dropCarGun=()=>{if(finger){finger=undefined;button.classList.remove('on');stick(0,0,true);}};
 }
 private dropCarGun=()=>{};
 /** A button swiped either way (the Radio): a tap or a swipe to the right presses `code` for a frame, one to the left
  * past a third of the button's width `back`; decided as the finger lifts. Adjusting, it is dragged like the rest. */
 private swipeButton(spec:ButtonSpec,back:string,button:HTMLButtonElement,options:AddEventListenerOptions){
  const fingers=new Map<number,{x:number;y:number}>();
  this.swipeCancels.set(button,()=>{fingers.clear();button.classList.remove('on');});
  button.addEventListener('pointerdown',e=>{e.preventDefault();e.stopPropagation();capture(button,e.pointerId);
   if(this.editing){this.drag(e,spec,button);return;}
   fingers.set(e.pointerId,{x:e.clientX,y:e.clientY});button.classList.add('on');this.buzz();},options);
  const up=(e:PointerEvent)=>{const from=fingers.get(e.pointerId);if(!from)return;fingers.delete(e.pointerId);if(!fingers.size)button.classList.remove('on');
   if(e.type!=='pointerup'||button.hidden||this.element.hidden||this.keyboard)return;
   const dx=e.clientX-from.x,dy=e.clientY-from.y,reach=Math.max(16,button.getBoundingClientRect().width/3);
   const code=dx<=-reach&&Math.abs(dx)>Math.abs(dy)?back:spec.code;this.input.hold(code);this.input.releaseAfterFrame(code,'touch',button);};
  for(const type of POINTER_END)button.addEventListener(type,up,options);
 }
 /** A held finger moved: over another slide button showing now, the press moves to it (the old one let go unless another
  * finger holds it). Off every button it stays on the last, so a thumb that strays off a pedal keeps driving. */
 private slide(e:PointerEvent){
  const from=this.held.get(e.pointerId)?.element;if(!from)return;
  const over=document.elementFromPoint(e.clientX,e.clientY)?.closest<HTMLElement>('.touch-button');
  if(!over||over===from)return;
  const to=this.buttons.find(b=>b.element===over&&b.spec.slide&&!b.element.hidden);if(!to)return;
  // Transfer this finger immediately. Completing a short tap would keep
  // the old pedal or direction pressed alongside the new one for a tick.
  this.releaseButton(e.pointerId,false,e.timeStamp);this.holdButton(e.pointerId,to.element,to.spec.code,e.timeStamp);this.buzz();
 }
 private steeringPress?:{button:HTMLButtonElement;id:number};
 private steeringRequest=0;
 private async chooseSteering(steering:TouchSettings['steering']){
  if(this.steeringPopup.hidden||this.element.hidden||this.keyboard||this.editing)return;
  const request=++this.steeringRequest;
  if(steering==='tilt'&&!await motionAllowed())steering='stick';
  // A permission dialog can resolve after another choice or a dismount.
  if(request!==this.steeringRequest||this.abort.signal.aborted)return;
  const next={...this.settings,steering,steeringChosen:true};
  this.apply(next);this.changeSettings(next);
 }
 private passenger=false;
 /** In a passenger seat (a ride in a mission): the driver's pedals, wheel and horn go, and the tilt steers nothing. */
 setPassenger(passenger:boolean){
  if(passenger===this.passenger)return;
  this.passenger=passenger;this.showButtons();this.steer();
 }
 /** The enter widget's art (its class's update, arm64 0x1004afd8c): the vehicle beside or under the player, or the
  * jetpack to take off (enterWidgetArt). */
 setEnterArt(art:TouchWidgetArt,vehicleName?:string,carry?:'Pick up'|'Put down'){
  const button=this.buttons.find(b=>b.spec.className==='enter')?.element;
  if(!button)return;
  // Two cars can use identical art. Keep the action name stable and identify the selected vehicle separately.
  if(button.dataset.carry!==carry){
   if(carry)button.dataset.carry=carry;
   else delete button.dataset.carry;
  }
  vehicleName=carry??vehicleName;
  if(vehicleName){
   if(button.getAttribute('aria-description')!==vehicleName)button.setAttribute('aria-description',vehicleName);
  }else button.removeAttribute('aria-description');
  const span=button.querySelector<HTMLElement>('.widget-art');
  if(span)setTouchWidgetArt(span,art);
 }
 /** The attack widget's art for the weapon in hand (attackWidgetArt), on the Fire button. */
 setAttackArt(art:TouchWidgetArt){
  for(const b of this.buttons)if(b.spec.className==='fire'){const span=b.element.querySelector<HTMLElement>('.widget-art');if(span)setTouchWidgetArt(span,art);}
 }
 /** The car-gun stick also operates a loader's movable part. */
 setCarGunLabel(label:string){for(const {spec,element} of this.buttons)if(spec.carGun&&element.getAttribute('aria-label')!==label)element.setAttribute('aria-label',label);}
 /** The contextual buttons (by class) the game offers now: Enter beside a vehicle, in one, or when a prompt asks. */
 setOffered(classNames:Iterable<string>){
  const next=new Set(classNames);
  if(next.size===this.offered.size&&[...next].every(c=>this.offered.has(c)))return;
  const swapped=next.has('hydraulics')!==this.offered.has('hydraulics');
  this.offered=next;this.showButtons();if(swapped)this.place();
 }
 private showButtons(){
  const mode=this.mode??'foot';
  const activity=mode==='vehicle'?this.element.dataset.activity:undefined;
  const scriptButtons=!!activity||this.element.dataset.menu==='on'||this.element.dataset.rhythm==='on';
  const hideChoice=mode!=='vehicle'||this.passenger||scriptButtons||this.settings.steeringChosen||!!this.editing;
  if(this.steeringPopup.hidden!==hideChoice){
   this.steeringPopup.hidden=hideChoice;
   this.steeringPress=undefined;
   this.steeringRequest++;
  }
  const leanOnly=mode==='vehicle'&&!this.passenger&&!scriptButtons&&this.offered.has('hop')&&this.settings.steering==='arrows';
  if(leanOnly!==this.leanOnly){
   this.releaseStick();
   this.leanOnly=leanOnly;
   this.stickZone.classList.toggle('lean-only',leanOnly);
  }
  for(const {spec,element} of this.buttons){
   // Adjusting, a layout's every button shows, the ones it offers only now and then too.
   // (The Hydraulics button rides on the radio's place, and is moved with it.)
   if(this.editing){element.hidden=(spec.modes?!spec.modes.includes(mode):mode==='cutscene')||!!spec.steering&&spec.steering!==this.settings.steering||!!spec.carGun||!!spec.slot;continue;}
   const hidden=activity==='wager'?!['Jump','Fire','Sprint','Pause'].includes(spec.label):
    activity==='lowrider'?!['enter','hydraulics','pause'].includes(spec.className):
    scriptButtons||(spec.modes?!spec.modes.includes(mode):mode==='cutscene')||!!spec.contextual&&!this.offered.has(spec.className)||!!spec.steering&&spec.steering!==this.settings.steering||!!spec.driver&&this.passenger||!!spec.givesWayTo&&this.offered.has(spec.givesWayTo);
   if(element.hidden===hidden)continue;element.hidden=hidden;
   if(hidden){
    if(spec.carGun)this.dropCarGun();
    if(spec.toggle&&this.latched.delete(spec.code))this.input.cancel(spec.code);
    this.releaseElement(element);
   }
  }
 }
 /** The pad actions the help box and prompt name now: their context buttons show, the rest hide (let go if held). */
 setPrompts(actions:Iterable<string>,activity?:'wager'|'lowrider'){
  const asked=new Set(actions);
  // A script menu up (its arrows asked): the menu's own lines take taps, and its buttons move under the left thumb.
  const menu=asked.has('MENU_SELECT')||asked.has('MENU_BACK'),menuChanged=(this.element.dataset.menu==='on')!==menu;
  if(menuChanged){if(menu){this.element.dataset.menu='on';this.cancelWeaponPress();this.releaseStick();this.releaseLook();}else delete this.element.dataset.menu;}
  // A rhythm game's arrows stand where the pad's buttons do, which give way while they are up, as a menu's do.
  const rhythm=asked.has('RHYTHM_UP'),rhythmChanged=(this.element.dataset.rhythm==='on')!==rhythm;
  if(rhythmChanged){if(rhythm)this.element.dataset.rhythm='on';else delete this.element.dataset.rhythm;}
  // The lowrider wager leaves CJ seated but reads the on-foot pad. The
  // corresponding vehicle controls use different keys (notably Gas vs Sprint).
  // During LOWGAME only the hydraulic stick and Exit are used. The pedals
  // and steering controls would cover the approaching arrows.
  if(menu||rhythm)activity=undefined;
  const changed=this.element.dataset.activity!==activity;
  if(changed){
   if(activity){this.element.dataset.activity=activity;this.releaseStick();this.releaseLook();}
   else delete this.element.dataset.activity;
  }
  if(menuChanged||rhythmChanged||changed){this.showButtons();this.steer();}
  for(const {action,element} of this.context){
   const hidden=!!activity||!asked.has(action)||this.passenger&&action==='TOGGLE_SUBMISSIONS';
   if(element.hidden===hidden)continue;element.hidden=hidden;
   if(hidden)this.releaseElement(element);
  }
 }
 /** The settings now in force: the button size, and tilt steering on or off. */
 apply(settings:TouchSettings){
  this.settings=settings;this.element.dataset.steering=settings.steering;
  if(this.mode==='vehicle'&&settings.steering==='arrows')this.releaseStick();
  document.documentElement.style.setProperty('--touch-scale',String(settings.buttonScale));
  this.showButtons();this.steer();this.place();
 }
 /** Feeds the tilt to the input while it steers: in a car, on a bike or in a boat with tilt steering chosen. */
 private steer(sample?:DeviceOrientationEvent){
  if(this.settings.steering!=='tilt'||this.mode!=='vehicle'||this.passenger||this.element.hidden||
     this.keyboard||this.editing||this.element.dataset.activity||this.element.dataset.menu==='on'||this.element.dataset.rhythm==='on'){
   this.input.tilt=undefined;return;
  }
  // Never project an old reading into a new screen orientation or replay
  // the angle the phone had before a pause. Keep live readings on redraw.
  if(!sample){this.input.tilt??=0;return;}
  const angle=globalThis.screen?.orientation?.angle??(globalThis as {orientation?:number}).orientation??0;
  this.input.tilt=tiltSteering(sample.beta,sample.gamma,angle);
 }
 /** A press's buzz, as a phone game's buttons give: a short vibration, or an iPhone's Taptic tick (touchHaptic). */
 private haptic?:()=>void;
 private buzz(){if(this.settings.vibration)(this.haptic??=touchHaptic())();}
 /** A tablet's or a phone's keyboard being played: the buttons and the stick give way to the keys (and the tilt to their
  * steering), as they do to a game controller, while a drag on the right still looks; a touch elsewhere brings them back. */
 private keyboard=false;
 setKeyboard(on:boolean){
  if(this.keyboard===on)return;this.keyboard=on;this.element.classList.toggle('keys',on);
  if(on)this.releaseButtonsAndStick();
  this.steer();
 }
 /** Hidden under the menus: everything held is let go so nothing stays pressed behind them. */
 setVisible(visible:boolean){
  if(this.editing||this.element.hidden===!visible)return;
  this.element.hidden=!visible;
  this.steer();
  if(!visible){this.releaseButtonsAndStick();this.releaseLook();}
 }
 private releaseLook(){this.lookPointer=this.pinch=undefined;this.lookFingers.clear();}
 private releaseStick(){
  this.input.bicycleLean=0;this.stickPointer=undefined;this.stickBase.hidden=true;this.stickKnob.style.transform='';
  if(!this.input.stickFromPad)this.input.stick=undefined;
  this.input.cancel('AltLeft');
 }
 private releaseButtonsAndStick(){
  this.steeringPress=undefined;this.input.tilt=undefined;
  this.input.cancelTouchTaps();
  this.dropCarGun();
  this.cancelWeaponPress();
  for(const cancel of this.swipeCancels.values())cancel();
  for(const {code,element} of this.held.values()){this.input.cancel(code);element.classList.remove('on');}
  for(const code of this.latched)this.input.cancel(code);
  this.held.clear();this.latched.clear();
  for(const {element} of [...this.buttons,...this.context])element.classList.remove('on');
  this.releaseStick();
 }
 /** Each button moved where the player put it in this layout (the CSS translate, kept apart from the grid's place). */
 private place(){
  const layout=this.editing?.layout??this.settings.layout,group=layoutGroup(this.mode??'foot');
  // The port's layout file for this device and the screen's shape now (a tablet's browser bars come and go).
  const file=portLayoutFile(innerWidth,innerHeight,this.tablet);
  if(this.element.dataset.layout!==file){this.element.dataset.layout=file;
   for(const [name,value] of Object.entries(portLayoutFrame(file)))document.documentElement.style.setProperty(name,String(value));}
  const {width,height}=this.safeArea??{width:innerWidth,height:innerHeight};
  const fitted=fittedPad(file,group,width,height,this.settings.buttonScale);
  const frame=document.documentElement.style;
  const rightEdge=Math.min(...[...fitted].filter(([name])=>PORT_LAYOUTS[file][group][name][0]>=320).map(([,box])=>box.left));
  const arrow=fitted.get('steer-right');
  frame.setProperty('--touch-pad-right',(width-rightEdge)+'px');
  if(arrow)frame.setProperty('--touch-pad-left',(arrow.left+arrow.size)+'px');
  // The stick's travel by the layout and what it steers, on the screen's width (no wider than 16:9, as the buttons).
  const travel=Math.round(portStickTravel(file,this.mode??'foot',this.settings.analogSensitivity)*Math.min(width,height*16/9)/640);
  if(travel!==this.stickTravel||!this.stickZone.dataset.travel){this.stickTravel=travel;this.stickZone.dataset.travel=String(travel);this.stickBase.style.setProperty('--stick-r',`${travel}px`);}
  // In a car with hydraulics their button takes the radio's place and the radio the horn's (which gives way), each with
  // whatever Adjust controls did to that place.
  const slot=(name:string)=>group==='vehicle'&&!this.editing&&this.offered.has('hydraulics')?name==='hydraulics'?'radio':name==='radio'?'sprint':name:name;
  for(const {spec,element} of this.buttons){const o=layout[`${group}:${spec.slot??slot(spec.className)}`];const translate=o?`${o[0]}vmin ${o[1]}vmin`:'',scale=o?.[2]?String(o[2]):'';
   if(element.style.translate!==translate)element.style.translate=translate;if(element.style.scale!==scale)element.style.scale=scale;
   // The port's place for it in this layout (PORT_LAYOUTS), which the CSS lays over the safe area.
   const key=spec.slot??slot(spec.className),at=PORT_LAYOUTS[file][group][key];
   const fit=fitted.get(key);
   if(fit)placeBox(element,fit);
   else if(at)portPlace(element,at);}
  const shop=fittedPad(file,'store',width,height,this.settings.buttonScale);
  for(const {element} of this.context){
   const key=element.classList[1],at=PORT_LAYOUTS[file].vehicle[key],fit=shop.get(key);
   if(fit)placeBox(element,fit);
   else if(at)portPlace(element,at);
  }
  this.showSize();
 }
 private editing?:{layout:Record<string,LayoutEntry>;mode:TouchMode;done:()=>void;selected?:ButtonSpec};
 private sizeReadout=document.createElement('output');
 private adjustBar=document.createElement('section');
 /** The port's Adjust Controls: the game held, a layout's buttons are dragged where the thumbs want them (on foot, at
  * the wheel, flying), Reset puts that layout's back, and Done keeps them. */
 adjust(done:()=>void){
  if(this.editing)return;
  this.setVisible(false);
  this.editing={layout:{...this.settings.layout},mode:this.mode??'foot',done};
  this.element.classList.add('editing');this.element.hidden=false;this.adjustBar.hidden=false;this.showLayout('foot');
 }
 /** Whether the layout is being adjusted. */
 get adjusting(){return !!this.editing;}
 /** Done, from outside (the phone's back button): the layout as it was left. */
 endAdjusting(){this.finishAdjusting(true);}
 private showLayout(group:LayoutGroup){
  if(this.editing)this.editing.selected=undefined;
  this.mode=group;this.element.dataset.mode=group;this.showButtons();this.place();
  for(const b of this.adjustBar.querySelectorAll<HTMLElement>('[data-layout]'))b.setAttribute('aria-pressed',String(b.dataset.layout===group));
 }
 private finishAdjusting(keep:boolean){
  const editing=this.editing;if(!editing)return;
  this.editing=undefined;this.element.classList.remove('editing');this.adjustBar.hidden=true;this.element.hidden=true;
  for(const {element} of this.buttons)element.classList.remove('on','selected');
  this.mode=undefined;this.setMode(editing.mode);
  if(keep){const next={...this.settings,layout:editing.layout};this.apply(next);this.changeSettings(next);}else this.place();
  editing.done();
 }
 /** A finger on a button while adjusting moves it, by hundredths of the screen's short side. */
 private drag(e:PointerEvent,spec:ButtonSpec,button:HTMLElement){
  const editing=this.editing!,key=`${layoutGroup(this.mode??'foot')}:${spec.className}`,start=editing.layout[key]??[0,0],x0=e.clientX,y0=e.clientY,unit=Math.min(innerWidth,innerHeight)/100;
  button.classList.add('on');editing.selected=spec;this.showSize();
  const move=(m:PointerEvent)=>{if(m.pointerId!==e.pointerId||this.editing!==editing)return;
   const x=Math.round(Math.min(LAYOUT_RANGE.x.max,Math.max(LAYOUT_RANGE.x.min,start[0]+(m.clientX-x0)/unit))*10)/10,y=Math.round(Math.min(LAYOUT_RANGE.y.max,Math.max(LAYOUT_RANGE.y.min,start[1]+(m.clientY-y0)/unit))*10)/10;
   editing.layout[key]=start[2]===undefined?[x,y]:[x,y,start[2]];this.place();};
  const end=(m:PointerEvent)=>{if(m.pointerId!==e.pointerId)return;button.classList.remove('on');button.removeEventListener('pointermove',move);for(const type of POINTER_END)button.removeEventListener(type,end);};
  button.addEventListener('pointermove',move);for(const type of POINTER_END)button.addEventListener(type,end);
 }
 /** The touched button's size against the others', by `step`: back at its own size, only its place is kept. */
 private resize(step:number){
  const editing=this.editing,spec=editing?.selected;if(!editing||!spec)return;
  const key=`${layoutGroup(this.mode??'foot')}:${spec.className}`,[x=0,y=0,scale=1]=editing.layout[key]??[];
  const next=Math.round(Math.min(LAYOUT_RANGE.scale.max,Math.max(LAYOUT_RANGE.scale.min,scale+step))*10)/10;
  if(next!==1)editing.layout[key]=[x,y,next];else if(x||y)editing.layout[key]=[x,y];else delete editing.layout[key];
  this.place();
 }
 /** The size row names the touched button and its size; the button is marked. */
 private showSize(){
  const editing=this.editing,spec=editing?.selected,row=this.adjustBar.querySelector<HTMLElement>('.touch-adjust-size');if(!row)return;
  for(const {spec:s,element} of this.buttons)element.classList.toggle('selected',!!spec&&s===spec);
  row.hidden=!spec;if(!editing||!spec)return;
  const scale=editing.layout[`${layoutGroup(this.mode??'foot')}:${spec.className}`]?.[2]??1;
  row.querySelector('span')!.textContent=spec.label;this.sizeReadout.textContent=`${Math.round(scale*100)}%`;
 }
 private steeringPopup=document.createElement('section');
 private cameraButton=document.createElement('button');
 /** The card asking for the phone sideways: on the HUD itself, so it stands over the pause menu the turn brings up. */
 private rotateCard?:HTMLElement;
 /** Whether the player chose to play on upright (the card's Play anyway). */
 get uprightAllowed(){return !!this.rotateCard?.classList.contains('dismissed');}
 showRotatePrompt(show: boolean) {
  if (!this.rotateCard || this.rotateCard.hidden === !show) return false;
  this.rotateCard.hidden = !show;
  if (show) this.rotateCard.querySelector('button')?.focus();
  return true;
 }
 dispose(){this.releaseButtonsAndStick();this.releaseLook();this.abort.abort();this.element.remove();this.rotateCard?.remove();}
}

/** Choosing tilt asks iOS for the motion sensors, which it asks only on a tap; refused, the choice stays where it was. */
async function motionAllowed(kind:'DeviceOrientationEvent'|'DeviceMotionEvent'='DeviceOrientationEvent'){
 const sensor=(globalThis as unknown as Record<string,{requestPermission?:()=>Promise<string>}|undefined>)[kind];
 try{return sensor?.requestPermission?await sensor.requestPermission()==='granted':!!sensor;}catch{return false;}
}
/** The pause menu shares the steering setting with the first ride prompt. */
export function touchSettingsPanel(current:()=>TouchSettings,change:(settings:TouchSettings)=>void,adjust?:()=>void){
 const panel=document.createElement('p');panel.className='touch-settings';
 panel.innerHTML=`<b>Touch</b><label>Steering <select class="touch-steering" aria-label="Steering"><option value="stick">Stick</option><option value="arrows">Arrow buttons</option><option value="tilt">Tilt the device</option></select></label>
<label>Aim <select class="touch-aim" aria-label="Aim"><option value="assist">Lock-on assist</option><option value="free">Free aim</option></select></label>
<label>Steering sensitivity <input type="range" class="touch-analog" aria-label="Steering sensitivity" min="${ANALOG_SENSITIVITY_RANGE.min}" max="${ANALOG_SENSITIVITY_RANGE.max}" step="1"></label>
<label>Look speed <input type="range" class="touch-look-speed" aria-label="Look speed" min="${LOOK_SPEED_RANGE.min}" max="${LOOK_SPEED_RANGE.max}" step="0.1"></label>
<label>Invert look <input type="checkbox" class="touch-invert" aria-label="Invert look"></label>
<label>Gyro aiming <input type="checkbox" class="touch-gyro" aria-label="Gyro aiming"></label>
<label>Button size <input type="range" class="touch-button-size" aria-label="Button size" min="${BUTTON_SCALE_RANGE.min}" max="${BUTTON_SCALE_RANGE.max}" step="0.05"></label>
<label>Vibration <input type="checkbox" class="touch-vibration" aria-label="Vibration"></label>
<label>Auto climb <input type="checkbox" class="touch-auto-climb" aria-label="Auto climb"></label>
<label>Population <select class="touch-density" aria-label="Population"><option value="full">Full</option><option value="medium">Medium</option><option value="low">Low</option></select></label>
<label>Draw distance <input type="range" class="touch-draw-distance" aria-label="Draw distance" min="${DRAW_DISTANCE_RANGE.min}" max="${DRAW_DISTANCE_RANGE.max}" step="1"></label>
<label>Visual effects <select class="touch-effects" aria-label="Visual effects"><option value="low">Low</option><option value="medium">Medium</option><option value="high">High</option></select></label>
<label>Resolution <select class="touch-resolution" aria-label="Resolution"><option value="low">Low (softer, faster)</option><option value="standard">Standard</option><option value="high">High (sharper, slower)</option></select></label>
<label>Adaptive resolution <input type="checkbox" class="touch-dynamic-resolution" aria-label="Adaptive resolution"></label>
<label>Car reflections <input type="checkbox" class="touch-car-reflections" aria-label="Car reflections"></label>
<label>Shadows <input type="checkbox" class="touch-shadows" aria-label="Shadows"></label>
<button type="button" class="touch-adjust-open">Adjust controls</button>
<small class="touch-note"></small>`;
 const steering=panel.querySelector<HTMLSelectElement>('.touch-steering')!,aim=panel.querySelector<HTMLSelectElement>('.touch-aim')!;
 const analog=panel.querySelector<HTMLInputElement>('.touch-analog')!,look=panel.querySelector<HTMLInputElement>('.touch-look-speed')!,size=panel.querySelector<HTMLInputElement>('.touch-button-size')!,note=panel.querySelector<HTMLElement>('.touch-note')!;
 const reflections=panel.querySelector<HTMLInputElement>('.touch-car-reflections')!,shadows=panel.querySelector<HTMLInputElement>('.touch-shadows')!;
 const dynamic=panel.querySelector<HTMLInputElement>('.touch-dynamic-resolution')!,gyro=panel.querySelector<HTMLInputElement>('.touch-gyro')!;
 const vibration=panel.querySelector<HTMLInputElement>('.touch-vibration')!,invert=panel.querySelector<HTMLInputElement>('.touch-invert')!,autoClimb=panel.querySelector<HTMLInputElement>('.touch-auto-climb')!;
 const density=panel.querySelector<HTMLSelectElement>('.touch-density')!,resolution=panel.querySelector<HTMLSelectElement>('.touch-resolution')!,effects=panel.querySelector<HTMLSelectElement>('.touch-effects')!,drawDistance=panel.querySelector<HTMLInputElement>('.touch-draw-distance')!;
 // A permission sheet can blur the game and refresh this panel. Only a
 // newer choice supersedes a pending request, including one on the ride.
 let pendingSteering:Promise<boolean>|undefined,pendingGyro:Promise<boolean>|undefined;
 const refresh=()=>{
  const settings=current();
  if(!pendingSteering)steering.value=settings.steering;
  if(!pendingGyro)gyro.checked=settings.gyroAim;
  aim.value=settings.aimAssist?'assist':'free';look.value=String(settings.lookSpeed);analog.value=String(settings.analogSensitivity);
  size.value=String(settings.buttonScale);vibration.checked=settings.vibration;autoClimb.checked=settings.autoClimb;invert.checked=settings.invertLook;
  resolution.value=settings.resolution;dynamic.checked=settings.dynamicResolution;reflections.checked=settings.carReflections;shadows.checked=settings.shadows;
  effects.value=settings.effects;drawDistance.value=String(settings.drawDistance);density.value=settings.density;note.textContent='';
 };
 refresh();
 vibration.onchange=()=>update({vibration:vibration.checked});autoClimb.onchange=()=>update({autoClimb:autoClimb.checked});invert.onchange=()=>update({invertLook:invert.checked});
 // Adaptive resolution: drawn softer while the phone cannot keep up (dynamicResolution), the chosen one otherwise.
 dynamic.onchange=()=>update({dynamicResolution:dynamic.checked});
 // Gyro aiming asks iOS for the motion sensors (only on a tap); refused, it stays off.
 gyro.onchange=async()=>{
  pendingGyro=undefined;
  note.textContent='';
  if(!gyro.checked){update({gyroAim:false});return;}
  const request=pendingGyro=motionAllowed('DeviceMotionEvent');
  const allowed=await request;
  if(request!==pendingGyro)return;
  pendingGyro=undefined;
  if(allowed)update({gyroAim:true});
  else{gyro.checked=false;note.textContent='Motion sensors were not allowed, so gyro aiming stays off.';}
 };
 // A quality setting set by the player is chosen: the first play's measure leaves them be.
 resolution.onchange=()=>update({resolution:resolution.value==='high'||resolution.value==='low'?resolution.value:'standard',qualityChosen:true,wheelMeasured:true,flightMeasured:true});
 density.onchange=()=>update({density:density.value==='full'||density.value==='low'?density.value:'medium',qualityChosen:true,wheelMeasured:true,flightMeasured:true});
 effects.onchange=()=>update({effects:effects.value==='low'||effects.value==='medium'?effects.value:'high',qualityChosen:true,wheelMeasured:true,flightMeasured:true});
 drawDistance.oninput=()=>update({drawDistance:Number(drawDistance.value),qualityChosen:true,wheelMeasured:true,flightMeasured:true});
 reflections.onchange=()=>update({carReflections:reflections.checked,qualityChosen:true,wheelMeasured:true,flightMeasured:true});
 shadows.onchange=()=>update({shadows:shadows.checked,qualityChosen:true,wheelMeasured:true,flightMeasured:true});
 const update=(next:Partial<TouchSettings>)=>change({...current(),...next});
 steering.onchange=async()=>{
  pendingSteering=undefined;
  note.textContent='';
  if(steering.value!=='tilt'){update({steering:steering.value==='arrows'?'arrows':'stick',steeringChosen:true});return;}
  const before=current();
  const request=pendingSteering=motionAllowed();
  const allowed=await request;
  if(request!==pendingSteering)return;
  pendingSteering=undefined;
  const now=current();
  if(before.steering!==now.steering||before.steeringChosen!==now.steeringChosen){steering.value=now.steering;return;}
  if(allowed)update({steering:'tilt',steeringChosen:true});
  else{steering.value=current().steering;note.textContent='Motion sensors are unavailable. Steering is unchanged.';}
 };
 aim.onchange=()=>update({aimAssist:aim.value==='assist'});
 const adjustOpen=panel.querySelector<HTMLButtonElement>('.touch-adjust-open')!;adjustOpen.hidden=!adjust;adjustOpen.onclick=()=>adjust?.();
 look.oninput=()=>update({lookSpeed:Number(look.value)});analog.oninput=()=>update({analogSensitivity:Number(analog.value)});size.oninput=()=>update({buttonScale:Number(size.value)});
 // The port's graphics settings stand on the Display page (the PC's Display Setup), the rest on Controls.
 const display=document.createElement('p');display.className='touch-settings touch-display';display.innerHTML='<b>Graphics</b>';
 for(const input of [resolution,dynamic,effects,drawDistance,shadows,reflections,density])display.append(input.closest('label')!);
 return {element:panel,display,refresh};
}
