import {readFileSync} from 'node:fs';
import {afterEach,expect,test} from 'vitest';
import {NativeText,gxtHudText,gxtKeyHash,readGxt,setControlNaming,setTouchText,useTouchControlNames} from '../src/assets/gxt';
import {TOUCH_GXT_TEXT} from '../src/assets/touchGxtText';
afterEach(()=>{useTouchControlNames(false);setControlNaming({pad:undefined,keys:false});setTouchText(undefined);});
const pc=readGxt(readFileSync('public/play/world/files/text/american.gxt'));
test('the iOS port\'s wording keeps each PC string\'s controls and asks for no gesture the touch controls lack',()=>{
 const controls=(t:string)=>[...t.matchAll(/~k~~([A-Z0-9_]+)~/g)].map(m=>m[1]).sort();
 let checked=0;
 for(const [table,keys] of Object.entries(TOUCH_GXT_TEXT)){
  expect(pc.missions.has(table)||table==='MAIN').toBe(true);
  for(const [hash,text] of Object.entries(keys)){
   expect(text).not.toMatch(/~m~|double tap|swipe across|drag (?:your|the)/i);
   if(table==='MAIN'){expect(controls(text)).toEqual(controls(pc.main.get(Number(hash))!));checked++;}
  }
 }
 expect(checked).toBeGreaterThan(100);
});
test('a touch screen reads the reworded help while the HUD names the touch buttons, and the PC\'s otherwise',()=>{
 const [hash,ios]=Object.entries(TOUCH_GXT_TEXT.MAIN).find(([,t])=>t==='Tap ~k~~VEHICLE_ENTER_EXIT~ to use this machine.')!;
 const original=pc.main.get(Number(hash))!;expect(original).toMatch(/^Press ~k~~VEHICLE_ENTER_EXIT~/);
 // A table with one key at that hash, and a mission table's reworded key beside it.
 const key='TCHTEST',[mission,missionKeys]=Object.entries(TOUCH_GXT_TEXT).find(([name])=>name!=='MAIN')!;
 const missionKey='TCHMISS',[missionHash,missionText]=Object.entries(missionKeys)[0];
 const text=new NativeText({main:new Map([[gxtKeyHash(key),original]]),missions:new Map(),bytes:new Uint8Array()});
 (text as unknown as {mission:{name:string;table:Map<number,string>}}).mission={name:mission,table:new Map([[gxtKeyHash(missionKey),'PC words']])};
 setTouchText({MAIN:{[gxtKeyHash(key)]:ios},[mission]:{[gxtKeyHash(missionKey)]:missionText}});void missionHash;
 expect(text.get(key)).toBe(original);
 useTouchControlNames(true);
 expect(gxtHudText(text.get(key))).toBe('Tap ENTER to use this machine.');expect(text.get(missionKey)).toBe(missionText);
 // A tablet's keyboard played, or a game controller: the keys' or the pad's words again.
 setControlNaming({keys:true});expect(text.get(key)).toBe(original);setControlNaming({keys:false});
 setControlNaming({pad:'xbox'});expect(text.get(key)).toBe(original);
});

test('the haircut preview tells the player that Select will spend money',()=>{
 const text=new NativeText(pc);
 setTouchText(TOUCH_GXT_TEXT);useTouchControlNames(true);setControlNaming({menu:true});
 const preview=gxtHudText(text.get('BARB_H2'));
 expect(preview).toMatch(/SELECT.*Buy/i);
 expect(preview).toMatch(/BACK.*Back/);
 expect(preview).not.toMatch(/preview/i);
});

test('forklift help names the Lift drag on touch and keeps the physical keys on a keyboard',()=>{
 const text=new NativeText(pc);
 text.loadMissionText('RYDER2');
 setTouchText(TOUCH_GXT_TEXT);
 useTouchControlNames(true);
 expect(gxtHudText(text.get('RY2_68'))).toMatch(/LIFT down to raise.*up to lower/);
 setControlNaming({keys:true});
 expect(gxtHudText(text.get('RY2_68'))).toMatch(/NUM 2.*NUM 8/);
});

test('the same action names Enter on foot, Exit in a vehicle and Back inside a menu',()=>{
 useTouchControlNames(true);
 const label=()=>gxtHudText('~k~~VEHICLE_ENTER_EXIT~');
 expect(label()).toBe('ENTER');
 setControlNaming({vehicle:true});
 expect(label()).toBe('EXIT');
 setControlNaming({menu:true});
 expect(label()).toBe('BACK');
 setControlNaming({vehicle:false,menu:false});
 expect(label()).toBe('ENTER');
});

test('street conversations pair positive and negative replies with the right touch buttons',()=>{
 const text=new NativeText(pc);
 setTouchText(TOUCH_GXT_TEXT);
 useTouchControlNames(true);
 expect(gxtHudText(text.get('TALK_1'))).toBe('To reply positively tap YES. To reply negatively tap NO.');
 useTouchControlNames(false);
 expect(text.get('TALK_1')).toMatch(/negatively.*CONVERSATION_NO.*positively.*CONVERSATION_YES/s);
});

test('the tagging lesson explains aiming while spraying only on touch',()=>{
 const text=new NativeText(pc);
 text.loadMissionText('SWEET1');
 const keyboard=text.get('SWE1_D');
 setTouchText(TOUCH_GXT_TEXT);
 useTouchControlNames(true);
 expect(gxtHudText(text.get('SWE1_D'))).toBe('Face the tag. Hold FIRE and slide your finger to aim.');
 useTouchControlNames(false);
 expect(text.get('SWE1_D')).toBe(keyboard);
});

test('range instructions describe touch target switching and latched aiming without replacing keyboard hints',()=>{
 const text=new NativeText(pc);
 text.loadMissionText('SWEET2');
 const hints=()=>['HOOD2B','HOOD2C'].map(key=>gxtHudText(text.get(key)));
 const keyboard=hints();
 setTouchText(TOUCH_GXT_TEXT);
 useTouchControlNames(true);
 expect(hints()).toEqual(['While aiming, swipe toward another target to switch.','Tap AIM, then drag the screen to aim manually.']);
 useTouchControlNames(false);
 expect(hints()).toEqual(keyboard);
});

test('lowrider help names the hydraulic stick and gives a timing cue for the drag',()=>{
 const text=new NativeText(pc);
 text.loadMissionText('SWEET6');
 const hints=()=>['S6_36','S6_41','S6_39'].map(key=>gxtHudText(text.get(key)));
 const keyboard=hints();
 setTouchText(TOUCH_GXT_TEXT);
 useTouchControlNames(true);
 expect(hints()).toEqual(['Drag HYDRAULICS to tilt the car. Tap MISSION to hop.',
  'Tap HYDRAULICS to raise or lower the car.',
  'When an arrow reaches the circle, drag HYDRAULICS in that direction.']);
 useTouchControlNames(false);
 expect(hints()).toEqual(keyboard);
});
