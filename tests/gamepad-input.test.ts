import {expect,test} from 'vitest';
import {GamepadInput,LOOK_PIXELS_PER_SECOND,PAD,padCodes,padFamily} from '../src/input/GamepadInput';
import {Input} from '../src/input/Input';
/** A standard-mapping pad whose buttons and sticks the test sets. */
function fakePad(){
 const pad={connected:true,mapping:'standard',axes:[0,0,0,0],buttons:Array.from({length:17},()=>({pressed:false,value:0}))};
 const press=(name:keyof typeof PAD,on:boolean)=>{pad.buttons[PAD[name]]={pressed:on,value:on?1:0};};
 return {pad,press};
}
function setup(){
 // Input only listens on the window and the canvas it is given.
 const target={addEventListener(){}};(globalThis as any).window??=target;
 const input=new Input(target as unknown as HTMLCanvasElement,()=>{}),{pad,press}=fakePad();
 return {input,pad,press,gamepad:new GamepadInput(input,()=>[null,pad])};
}
test('the PS2 layout holds the keys the PC binds to the same actions, on foot and at the wheel',()=>{
 const pressed=(...names:(keyof typeof PAD)[])=>{const p:boolean[]=[];for(const n of names)p[PAD[n]]=true;return p;};
 expect([...padCodes(pressed('cross','square','triangle','circle','r1'),'foot')].sort()).toEqual(['ControlLeft','KeyF','MouseAim','ShiftLeft','Space']);
 expect([...padCodes(pressed('cross','square','r1','l2','r2'),'vehicle')].sort()).toEqual(['KeyE','KeyQ','KeyS','KeyW','Space']);
 expect([...padCodes(pressed('left','right'),'foot')].sort()).toEqual(['KeyN','KeyY']);
 // A scope's zoom on square and cross; flying, circle the rockets and L1 the guns.
 expect([...padCodes(pressed('square','cross'),'scope')].sort()).toEqual(['KeyX','KeyZ']);
 expect([...padCodes(pressed('circle','l1','l2'),'aircraft')].sort()).toEqual(['ControlLeft','KeyB','KeyQ']);
});
test('only a fresh Cross press skips a scene, even if a held brake becomes jump',()=>{
 const {input,press,gamepad}=setup();
 const poll=(context:'foot'|'vehicle'|'menu')=>{
  input.frameStart();gamepad.poll(1/60,context);
  return input.consume('SceneSkip');
 };
 press('square',true);expect(poll('vehicle')).toBe(false);
 expect(poll('foot')).toBe(false);expect(input.down('Space')).toBe(true);
 press('square',false);press('r1',true);expect(poll('vehicle')).toBe(false);
 press('cross',true);expect(poll('vehicle')).toBe(true);
 expect(poll('foot')).toBe(false);
 press('cross',false);poll('menu');press('cross',true);
 expect(poll('menu')).toBe(false);expect(poll('foot')).toBe(false);
 press('cross',false);poll('foot');press('cross',true);expect(poll('foot')).toBe(true);
});

test('connecting or switching pads with Cross held keeps sprint without skipping',()=>{
 const {input,pad,press}=setup(),other=fakePad();
 const gamepad=new GamepadInput(input,()=>[pad,other.pad]);
 const frame=()=>{
  input.frameStart();gamepad.poll(1/30,'foot');
  return input.consume('SceneSkip');
 };
 press('cross',true);expect(frame()).toBe(false);expect(input.down('ShiftLeft')).toBe(true);
 press('cross',false);frame();
 other.press('cross',true);pad.connected=false;
 expect(frame()).toBe(false);expect(input.down('ShiftLeft')).toBe(true);
 other.pad.connected=false;frame();
 other.pad.connected=true;expect(frame()).toBe(false);
 other.press('cross',false);frame();
 other.press('cross',true);expect(frame()).toBe(true);expect(frame()).toBe(false);
});

test('vehicle D-pad tunes once per press and holds the trip skip button until release',()=>{
 const {input,press,gamepad}=setup();
 const frame=()=>{input.frameStart();gamepad.poll(1/60,'vehicle');};
 press('up',true);frame();expect(input.consume('KeyN')).toBe(true);
 frame();expect(input.consume('KeyN')).toBe(false);
 press('up',false);press('down',true);frame();
 expect(input.consume('RadioBack')).toBe(true);expect(input.consume('KeyN')).toBe(false);
 frame();expect(input.consume('RadioBack')).toBe(false);
 press('down',false);press('right',true);frame();expect(input.down('KeyY')).toBe(true);
 frame();expect(input.down('KeyY')).toBe(true);
 press('right',false);frame();frame();expect(input.down('KeyY')).toBe(false);
});
test('a pad plays: buttons hold their keys, the left stick walks and steers, the right one looks',()=>{
 const {input,press,pad,gamepad}=setup();
 // Each frame the game starts its input frame and then polls the pad.
 input.frameStart();press('cross',true);gamepad.poll(1/30,'foot',1000);expect(input.down('ShiftLeft')).toBe(true);expect(gamepad.lastUsed).toBe(1000);
 // Let go the next frame: the frame before saw it held, so it goes.
 input.frameStart();press('cross',false);gamepad.poll(1/30,'foot',1033);expect(input.down('ShiftLeft')).toBe(false);
 // Cross at the wheel is the gas.
 press('cross',true);gamepad.poll(1/30,'vehicle');expect(input.down('KeyW')).toBe(true);press('cross',false);gamepad.poll(1/30,'vehicle');input.frameStart();input.frameStart();
 // A light push walks (the PC's Alt), a full one runs; the stick is the touch stick's analog value, y forward.
 pad.axes=[0,-.4,0,0];gamepad.poll(1/30,'foot');expect(input.stick).toEqual({x:0,y:.4});expect(input.down('AltLeft')).toBe(true);
 pad.axes=[1,-1,0,0];gamepad.poll(1/30,'foot');expect(input.stick!.x).toBeCloseTo(Math.SQRT1_2,5);expect(input.down('AltLeft')).toBe(false);
 // Let go of the stick, and the right stick turns the camera.
 pad.axes=[0,0,.5,0];gamepad.poll(.1,'foot');expect(input.stick).toBeUndefined();expect(input.lookX).toBeCloseTo(.5*LOOK_PIXELS_PER_SECOND*.1,5);
 // A resting stick's drift does nothing.
 input.lookX=0;pad.axes=[.1,.1,.1,-.1];gamepad.poll(.1,'foot');expect(input.stick).toBeUndefined();expect(input.lookX).toBe(0);
 input.dispose();
});
test('under a menu the pad holds no keys: the D-pad moves, cross selects, Start toggles the pause',()=>{
 const {input,press,gamepad}=setup();
 press('down',true);const first=gamepad.poll(1/30,'menu');expect(first).toEqual({start:false,menuMove:1,menuSelect:false});expect(input.down('KeyH')).toBe(false);
 // Held, it moves once.
 expect(gamepad.poll(1/30,'menu').menuMove).toBe(0);press('down',false);
 press('cross',true);expect(gamepad.poll(1/30,'menu').menuSelect).toBe(true);expect(input.down('ShiftLeft')).toBe(false);press('cross',false);
 press('start',true);expect(gamepad.poll(1/30,'foot').start).toBe(true);expect(gamepad.poll(1/30,'foot').start).toBe(false);
 input.dispose();
});
test('touch and controller holds of the same action survive the other device releasing',()=>{
 const {input,press,gamepad}=setup();
 try{
  input.hold('KeyW');expect(input.consume('KeyW')).toBe(true);
  press('cross',true);gamepad.poll(1/30,'vehicle');
  expect(input.consume('KeyW')).toBe(false);
  input.release('KeyW');expect(input.down('KeyW')).toBe(true);
  input.hold('KeyW');input.frameStart();
  press('cross',false);gamepad.poll(1/30,'vehicle');
  expect(input.down('KeyW')).toBe(true);
  input.releaseAfterFrame('KeyW');input.frameStart();
  expect(input.down('KeyW')).toBe(false);
 }finally{input.dispose();}
});
test('a button still held after an overlay clears input is read on the next poll',()=>{
 const {input,press,gamepad}=setup();
 try{
  input.frameStart();press('cross',true);gamepad.poll(1/30,'vehicle');
  expect(input.consume('KeyW')).toBe(true);
  input.clear();input.frameStart();gamepad.poll(1/30,'vehicle');
  expect(input.vehiclePedals().accelerate).toBe(1);
  expect(input.consume('KeyW')).toBe(false);
 }finally{input.dispose();}
});
test('a controller steering backward does not press brake while its accelerator is held',()=>{
 const {input,press,pad,gamepad}=setup();
 try{
  pad.axes=[.4,1,0,0];press('cross',true);gamepad.poll(1/30,'vehicle');
  expect(input.axes()).toMatchObject({forward:true,back:false,y:1,touchStick:false});
  press('square',true);gamepad.poll(1/30,'vehicle');
  expect(input.axes()).toMatchObject({forward:true,back:true,y:0,touchStick:false});
 }finally{input.dispose();}
});
test('disconnecting a pad releases its buttons and stick while a touch control stays held',()=>{
 const {input,pad,press,gamepad}=setup();
 try{
  input.frameStart();input.hold('KeyS');press('cross',true);pad.axes=[-.3,0,0,0];gamepad.poll(1/30,'vehicle');
  expect(input.stickFromPad).toBe(true);
  expect(input.vehiclePedals()).toEqual({accelerate:1,reverse:1});
  pad.connected=false;input.frameStart();
  expect(gamepad.poll(1/30,'vehicle')).toEqual({start:false,menuMove:0,menuSelect:false});
  expect(input.stick).toBeUndefined();expect(input.down('AltLeft')).toBe(false);
  expect(input.vehiclePedals()).toEqual({accelerate:0,reverse:1});
  pad.connected=true;input.frameStart();gamepad.poll(1/30,'vehicle');
  expect(input.vehiclePedals()).toEqual({accelerate:1,reverse:1});
 }finally{input.dispose();}
});
test('a pad goes by its own names: a PlayStation pad by its shapes, others by the Xbox letters',()=>{
 expect(padFamily('054c-0ce6-DualSense Wireless Controller')).toBe('playstation');
 expect(padFamily('Xbox Wireless Controller (STANDARD GAMEPAD Vendor: 045e Product: 0b13)')).toBe('xbox');
 expect(padFamily('Extended Gamepad')).toBe('xbox');
});
test('a pad\'s shake rumbles the pad played, where the browser can',()=>{
 const target={addEventListener(){}};(globalThis as any).window??=target;
 const input=new Input(target as unknown as HTMLCanvasElement,()=>{});
 const effects:unknown[]=[];
 const pad={id:'Xbox',connected:true,mapping:'standard',buttons:[],axes:[],vibrationActuator:{playEffect:(type:string,params:object)=>{effects.push([type,params]);return Promise.resolve();}}};
 new GamepadInput(input,()=>[pad]).rumble(300,.5);
 expect(effects).toEqual([['dual-rumble',{duration:300,strongMagnitude:.5,weakMagnitude:.5}]]);
 // A pad without one, or none at all, is left alone.
 expect(()=>{new GamepadInput(input,()=>[{...pad,vibrationActuator:null}]).rumble(300,.5);new GamepadInput(input,()=>[]).rumble(300,.5);}).not.toThrow();
});

test('a held button survives resume and remapping without another press',()=>{
 const {input,press,gamepad}=setup();
 const frame=(context:'foot'|'menu'|'vehicle')=>{input.frameStart();gamepad.poll(1/30,context);};
 try{
  press('triangle',true);frame('foot');expect(input.consume('KeyF')).toBe(true);
  input.clear();frame('menu');
  press('cross',true);frame('menu');
  input.clear();frame('vehicle');
  expect(input.down('KeyF')).toBe(true);expect(input.consume('KeyF')).toBe(false);
  expect(input.vehiclePedals().accelerate).toBe(1);expect(input.consume('KeyW')).toBe(false);
  frame('foot');
  expect(input.down('ShiftLeft')).toBe(true);expect(input.consume('ShiftLeft')).toBe(false);
  press('triangle',false);frame('foot');
  press('triangle',true);frame('foot');expect(input.consume('KeyF')).toBe(true);
 }finally{input.dispose();}
});
