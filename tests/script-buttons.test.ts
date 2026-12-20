import {expect,test} from 'vitest';
import {BUTTON} from '../src/engine/ScmPads';
import {ScriptButtonReads,touchActionsForReads,touchMenuActions} from '../src/input/scriptButtons';

test('a button counts as wanted while a script reads it, and for half a second after',()=>{
 const reads=new ScriptButtonReads(),counts=new Array(20).fill(0);
 const at=(now:number)=>[...reads.update(b=>counts[b],now)].sort((a,b)=>a-b);
 expect(at(0)).toEqual([]);
 counts[BUTTON.triangle]=3;expect(at(100)).toEqual([BUTTON.triangle]);
 counts[BUTTON.triangle]=4;counts[BUTTON.dpadLeft]=1;expect(at(300)).toEqual([BUTTON.dpadLeft,BUTTON.triangle]);
 // The script stops reading: the buttons go half a second after their last read.
 expect(at(700)).toEqual([BUTTON.dpadLeft,BUTTON.triangle]);expect(at(801)).toEqual([]);
});

test('the touch buttons for what a script reads: those shown only on call, by where the player is',()=>{
 const read=(...buttons:number[])=>new Set(buttons);
 const foot={inVehicle:false,menu:false,asked:[] as string[]},car={...foot,inVehicle:true};
 // Nothing read, nothing asked; the buttons always on screen (Fire, Jump, Sprint, the pedals) are not asked for again.
 expect(touchActionsForReads(read(),foot)).toEqual([]);
 expect(touchActionsForReads(read(BUTTON.cross,BUTTON.circle,BUTTON.square,BUTTON.leftShock),foot)).toEqual([]);
 // A blackjack table: Enter (triangle) for leaving, the weapon's R2 is on screen. A hoop: Look back (R3).
 expect(touchActionsForReads(read(BUTTON.triangle,BUTTON.cross,BUTTON.rightShoulder2),foot)).toEqual(['VEHICLE_ENTER_EXIT']);
 expect(touchActionsForReads(read(BUTTON.rightShock),foot)).toEqual(['PED_LOOKBEHIND']);
 // A call: Action on foot only.
 expect(touchActionsForReads(read(BUTTON.leftShoulder1),foot)).toEqual(['PED_ANSWER_PHONE']);
 expect(touchActionsForReads(read(BUTTON.leftShoulder1),car)).toEqual([]);
 // A gym machine's level, the roulette chip: the arrows; at the wheel, the shoulder twos are the look buttons.
 expect(touchActionsForReads(read(BUTTON.dpadLeft,BUTTON.dpadRight,BUTTON.dpadUp,BUTTON.dpadDown),foot)).toEqual(['MENU_UP','MENU_DOWN','MENU_LEFT','MENU_RIGHT']);
 expect(touchActionsForReads(read(BUTTON.leftShoulder2,BUTTON.rightShoulder2,BUTTON.triangle),car)).toEqual(['VEHICLE_ENTER_EXIT','VEHICLE_LOOKLEFT','VEHICLE_LOOKRIGHT']);
 // A script menu has its own arrows; a direction already up under its own name (a conversation's Yes and No, the
 // group's Follow and Stay) is not put up twice.
 expect(touchActionsForReads(read(BUTTON.dpadLeft,BUTTON.dpadUp),{...foot,menu:true})).toEqual([]);
 expect(touchActionsForReads(read(BUTTON.dpadLeft,BUTTON.dpadRight,BUTTON.dpadUp,BUTTON.dpadDown),{...foot,asked:['CONVERSATION_YES','CONVERSATION_NO']})).toEqual(['MENU_UP','MENU_DOWN']);
 expect(touchActionsForReads(read(BUTTON.dpadUp,BUTTON.dpadDown),{...foot,asked:['GROUP_CONTROL_FWD','GROUP_CONTROL_BWD']})).toEqual([]);
});

test('a rhythm game reading the left stick while CJ is held puts up the port’s four arrows',()=>{
 const stick=new Set([BUTTON.leftStickX,BUTTON.leftStickY]),arrows=['RHYTHM_UP','RHYTHM_DOWN','RHYTHM_LEFT','RHYTHM_RIGHT'];
 expect(touchActionsForReads(stick,{inVehicle:false,menu:false,asked:[],held:true})).toEqual(arrows);
 // Not in free roam, at the wheel, or under a menu.
 expect(touchActionsForReads(stick,{inVehicle:false,menu:false,asked:[],held:false})).toEqual([]);
 expect(touchActionsForReads(stick,{inVehicle:true,menu:false,asked:[],held:true})).toEqual([]);
 expect(touchActionsForReads(stick,{inVehicle:false,menu:true,asked:[],held:true})).toEqual([]);
});

test('a read-only price row uses the script decision buttons until the preview finishes',()=>{
 const preview={type:0,interactive:[false,true] as [boolean,boolean]};
 const both=new Set([BUTTON.cross,BUTTON.triangle]);
 expect(touchMenuActions(preview,both,true)).toEqual(['MENU_BACK','MENU_SELECT']);
 expect(touchMenuActions(preview,new Set([BUTTON.triangle]),true)).toEqual(['MENU_BACK']);
 expect(touchMenuActions(preview,new Set([BUTTON.cross]),true)).toEqual(['MENU_SELECT']);
 expect(touchMenuActions(preview,new Set(),true)).toEqual([]);
 expect(touchMenuActions(preview,both,false)).toEqual([]);
 expect(touchMenuActions(undefined,both,true)).toEqual([]);
 expect(touchMenuActions({type:0,interactive:[true,true]},new Set(),true)).toEqual(['MENU_UP','MENU_DOWN','MENU_BACK','MENU_SELECT']);
});

test('a paid preview cannot advertise stale Back or Select through the eating animation',()=>{
 const reads=new ScriptButtonReads(),counts=new Array(20).fill(0);
 const preview={type:0,interactive:[false,true] as [boolean,boolean]};
 const sample=(now:number)=>reads.update(i=>counts[i],now);
 counts[BUTTON.cross]=counts[BUTTON.triangle]=counts[BUTTON.leftShoulder1]=1;
 const recent=sample(100);
 expect(touchMenuActions(preview,recent,true)).toEqual(['MENU_BACK','MENU_SELECT']);
 reads.purchased(recent);
 expect([...recent]).toEqual([BUTTON.leftShoulder1]);
 expect(touchMenuActions(preview,sample(200),true)).toEqual([]);
 counts[BUTTON.triangle]++;
 expect(touchMenuActions(preview,sample(250),true)).toEqual(['MENU_BACK']);
});
