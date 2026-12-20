import {afterEach,expect,test,vi} from 'vitest';
import {Input} from '../src/input/Input';
afterEach(()=>vi.unstubAllGlobals());
function setup(locked=true){
 const canvas=Object.assign(new EventTarget(),{nodeType:1,focus(){},contains(target:unknown){if(target&&!(typeof target==='object'&&'nodeType'in target))throw new TypeError('Expected a Node');return target===this;}}),target=new EventTarget(),document={pointerLockElement:locked?canvas:null};vi.stubGlobal('window',target);vi.stubGlobal('document',document);const input=new Input(canvas as any,()=>{});
 Object.assign(target,{closest:()=>null});
 const move=(x:number,y:number)=>{const event=Object.assign(new Event('mousemove'),{movementX:x,movementY:y});target.dispatchEvent(event);};return{input,move,target,canvas};
}
test.each(['Space','Enter','NumpadEnter'])('%s queues one scene press independent of gameplay and key repeat',code=>{
 const {input,target}=setup(false);
 const key=(type:string,repeat=false)=>target.dispatchEvent(Object.assign(new Event(type),{code,repeat}));
 try{
  key('keydown');key('keyup');
  expect(input.consume(code)).toBe(true);
  expect(input.consume('SceneSkip')).toBe(true);
  expect(input.consume('SceneSkip')).toBe(false);
  key('keydown');input.dropPresses();
  key('keydown',true);
  expect(input.consume('SceneSkip')).toBe(false);
  input.clear();key('keydown',true);
  expect(input.consume('SceneSkip')).toBe(false);
 }finally{input.dispose();}
});

test('script mouse deltas accumulate independently of the camera and drain once per frame',()=>{
 const {input,move}=setup();try{move(4,-8);move(-1,2);expect(input.lookX).toBe(3);expect(input.lookY).toBe(-6);input.lookX=input.lookY=0;expect(input.takeScriptMouseMovement()).toEqual({x:3,y:-6});expect(input.takeScriptMouseMovement()).toEqual({x:0,y:0});}finally{input.dispose();}
});
test('touch/pad view motion remains available to the script and camera in the same frame',()=>{
 const {input}=setup(false);try{input.lookX=12.5;input.lookY=-6.25;expect(input.takeScriptMouseMovement()).toEqual({x:12.5,y:-6.25});expect(input.lookX).toBe(12.5);expect(input.lookY).toBe(-6.25);input.lookX=input.lookY=0;expect(input.takeScriptMouseMovement()).toEqual({x:0,y:0});}finally{input.dispose();}
});
test('menu/outside motion is ignored and focus loss clears a pending script stroke',()=>{
 const {input,move,target}=setup(false);try{move(100,200);expect(input.takeScriptMouseMovement()).toEqual({x:0,y:0});vi.stubGlobal('document',{pointerLockElement:input.canvas});move(4,8);target.dispatchEvent(new Event('blur'));expect(input.takeScriptMouseMovement()).toEqual({x:0,y:0});}finally{input.dispose();}
});

test('releasing either device preserves the other device’s hold without a duplicate press',()=>{
 const {input,target}=setup(false);
 const key=(type:string)=>target.dispatchEvent(Object.assign(new Event(type),{code:'ShiftLeft'}));
 try{
  key('keydown');expect(input.consume('ShiftLeft')).toBe(true);
  input.hold('ShiftLeft','gamepad');expect(input.consume('ShiftLeft')).toBe(false);
  input.releaseAfterFrame('ShiftLeft','gamepad');input.frameStart();input.frameStart();
  expect(input.down('ShiftLeft')).toBe(true);
  input.hold('ShiftLeft','gamepad');key('keyup');
  expect(input.down('ShiftLeft')).toBe(true);
  input.release('ShiftLeft','gamepad');expect(input.down('ShiftLeft')).toBe(false);
 }finally{input.dispose();}
});

test('a canceled touch does not release a separate aim or keyboard input',()=>{
 const {input,target,canvas}=setup(false);
 try{
  target.dispatchEvent(Object.assign(new Event('keydown'),{code:'KeyW'}));
  canvas.dispatchEvent(Object.assign(new Event('mousedown'),{button:2}));
  input.hold('ShiftLeft','touch');
  target.dispatchEvent(Object.assign(new Event('pointercancel'),{pointerType:'touch'}));
  expect(input.down('MouseAim')).toBe(true);
  expect(input.down('KeyW')).toBe(true);
  expect(input.down('ShiftLeft')).toBe(true);
  target.dispatchEvent(Object.assign(new Event('pointercancel'),{pointerType:'mouse'}));
  expect(input.down('MouseAim')).toBe(false);
  expect(input.scriptDown('MouseAim')).toBe(false);
  expect(input.down('KeyW')).toBe(true);
  target.dispatchEvent(new Event('blur'));
  expect(input.down('KeyW')).toBe(false);
  expect(input.down('ShiftLeft')).toBe(false);
 }finally{input.dispose();}
});

test('a queued canvas click and vehicle entry retain the order of the latest taps',()=>{
 const {input,canvas,target}=setup(false);
 const click=()=>{
  canvas.dispatchEvent(Object.assign(new Event('mousedown'),{button:0}));
  target.dispatchEvent(Object.assign(new Event('mouseup'),{button:0}));
 };
 try{
  click();
  expect(input.pressedBefore('MouseClick','KeyF')).toBe(false);
  input.tap('KeyF');
  expect(input.pressedBefore('MouseClick','KeyF')).toBe(true);
  click();
  expect(input.pressedBefore('MouseClick','KeyF')).toBe(false);
  expect(input.pressedBefore('KeyF','MouseClick')).toBe(true);
  expect(input.consume('KeyF')).toBe(true);
  expect(input.consume('MouseClick')).toBe(true);
  expect(input.consume('MouseClick')).toBe(false);
 }finally{input.dispose();}
});

test('a quick tap is read once whether the redraw runs zero or two mission frames',()=>{
 const {input}=setup(false);
 try{
  input.hold('MenuSelect','scriptMenu');
  input.releaseAfterFrame('MenuSelect','scriptMenu');
  input.frameStart();
  expect(input.scriptDown('MenuSelect')).toBe(true);
  input.finishScriptFrame();
  expect(input.down('MenuSelect')).toBe(true);
  expect(input.scriptDown('MenuSelect')).toBe(false);

  input.hold('KeyW');
  input.releaseAfterFrame('KeyW');
  input.frameStart();input.frameStart();
  expect(input.down('KeyW')).toBe(false);
  expect(input.scriptDown('KeyW')).toBe(true);
  input.finishScriptFrame();
  expect(input.scriptDown('KeyW')).toBe(false);
  input.hold('KeyW');
  input.finishScriptFrame();
  expect(input.scriptDown('KeyW')).toBe(true);
  input.cancel('KeyW');
  expect(input.scriptDown('KeyW')).toBe(false);
  input.hold('KeyW');input.releaseAfterFrame('KeyW');
  input.hold('KeyS','gamepad');
  input.dropPresses();
  expect(input.down('KeyW')).toBe(false);
  expect(input.scriptDown('KeyW')).toBe(false);
  expect(input.down('KeyS')).toBe(true);
 }finally{input.dispose();}
});

test('multiple redraws contribute motion to one mission frame and pausing discards it',()=>{
 const {input,move}=setup();
 try{
  move(4,-3);input.sampleMissionMouse();
  input.lookX=input.lookY=0;
  move(2,5);input.sampleMissionMouse();
  expect(input.scriptMouseMovement).toEqual({x:6,y:2});
  input.finishScriptFrame();
  expect(input.scriptMouseMovement).toEqual({x:0,y:0});
  move(3,4);input.sampleMissionMouse();
  input.dropPresses();
  expect(input.scriptMouseMovement).toEqual({x:0,y:0});
 }finally{input.dispose();}
});

test('auto-repeat after resume restores held controls without replaying actions or letters',()=>{
 const {input,target}=setup(false);
 const key=(code:string,repeat=false)=>target.dispatchEvent(Object.assign(new Event('keydown'),{code,repeat}));
 const letter=input.onLetter=vi.fn();
 try{
  key('KeyF');expect(input.consume('KeyF')).toBe(true);
  input.clear();
  key('KeyF',true);key('KeyW',true);
  expect(input.down('KeyW')).toBe(true);expect(input.consume('KeyW')).toBe(false);
  expect(input.consume('KeyF')).toBe(false);
  expect(letter).toHaveBeenCalledTimes(1);
  target.dispatchEvent(Object.assign(new Event('keyup'),{code:'KeyF'}));
  key('KeyF');expect(input.consume('KeyF')).toBe(true);
 }finally{input.dispose();}
});

test('the phone gets triangle through release and a fresh press can enter a car',()=>{
 const {input}=setup(false);
 try{
  input.hold('KeyF');
  expect(input.consumeVehicleButton(true)).toBe(false);
  expect(input.scriptDown('KeyF')).toBe(true);
  input.finishScriptFrame();
  expect(input.consumeVehicleButton(false)).toBe(false);
  expect(input.vehicleButtonHeld).toBe(false);
  input.release('KeyF');input.hold('KeyF');
  expect(input.consumeVehicleButton(false)).toBe(true);
  expect(input.vehicleButtonHeld).toBe(true);
 }finally{input.dispose();}
});

test.each(['KeyA','KeyD','ArrowLeft','ArrowRight','KeyW','KeyS','ArrowUp','ArrowDown'])(
 '%s tapped between draws reaches exactly one movement step and one mission frame',code=>{
  const {input,target}=setup(false);
  try{
   for(const type of ['keydown','keyup'])target.dispatchEvent(Object.assign(new Event(type),{code}));
   input.frameStart();
   const {x,y}=input.axes(),{lean,pedals}=input.bicycleControls();
   expect(Math.abs(x)+Math.abs(y)).toBe(1);
   expect(Math.abs(x)+Math.abs(lean)+pedals.accelerate+pedals.reverse).toBe(1);
   input.frameStart();
   expect(input.axes()).toMatchObject({x:0,y:0});
   expect(input.scriptDown(code)).toBe(true);
   input.finishScriptFrame();
   expect(input.scriptDown(code)).toBe(false);
  }finally{input.dispose();}
 });

test.each(['touch','gamepad'] as const)('two quick %s pedal taps on adjacent ticks each count once',source=>{
 const {input}=setup(false);
 try{
  for(let i=0;i<2;i++){
   input.hold('KeyW',source);
   input.releaseAfterFrame('KeyW',source);
   input.frameStart();
   expect(input.bicycleControls().pedals.accelerate).toBe(1);
   expect(input.consume('KeyW')).toBe(true);
   expect(input.scriptDown('KeyW')).toBe(true);
   input.finishScriptFrame();
  }
  input.frameStart();
  expect(input.bicycleControls().pedals.accelerate).toBe(0);
  expect(input.consume('KeyW')).toBe(false);
  expect(input.scriptDown('KeyW')).toBe(false);
 }finally{input.dispose();}
});

test('repeated holds do not restart a sampled pedal or create a second press',()=>{
 const {input,target}=setup(false);
 try{
  target.dispatchEvent(Object.assign(new Event('keydown'),{code:'KeyW'}));
  input.frameStart();
  expect(input.consume('KeyW')).toBe(true);
  target.dispatchEvent(Object.assign(new Event('keydown'),{code:'KeyW',repeat:true}));
  input.hold('KeyW');
  target.dispatchEvent(Object.assign(new Event('keyup'),{code:'KeyW'}));
  input.frameStart();
  expect(input.consume('KeyW')).toBe(false);
  input.hold('KeyW');
  input.releaseAfterFrame('KeyW');
  input.frameStart();
  expect(input.down('KeyW')).toBe(false);
 }finally{input.dispose();}
});

test('vehicle steering samples a hold through its release and preserves shorter taps',()=>{
 const {input}=setup(false);
 const sample=(ms:number)=>{input.frameStart(ms);return input.vehicleSteering();};
 try{
  input.hold('KeyA','touch',true,19);
  expect([16,33,50].map(sample)).toEqual([0,-1,-1]);
  input.releaseAfterFrame('KeyA','touch',undefined,69);
  input.hold('KeyD','touch',true,78);
  input.releaseAfterFrame('KeyD','touch',undefined,79);
  expect([66,83,100].map(sample)).toEqual([-1,1,0]);
  input.hold('KeyD','touch',true,102);
  input.releaseAfterFrame('KeyD','touch',undefined,109);
  input.dropPresses();
  expect(sample(117)).toBe(0);
 }finally{input.dispose();}
});

test('canceling a timed steering input leaves other devices and analog priority intact',()=>{
 const {input,target}=setup(false);
 try{
  target.dispatchEvent(Object.assign(new Event('keydown'),{code:'ArrowLeft'}));
  input.hold('KeyD');
  input.frameStart();
  expect(input.vehicleSteering()).toBe(0);
  input.cancel('KeyD');
  input.frameStart();
  expect(input.vehicleSteering()).toBe(-1);
  input.tilt=.3;
  expect(input.vehicleSteering()).toBe(.3);
  input.stick={x:.5,y:.1};
  expect(input.vehicleSteering()).toBeLessThan(.5);
  input.stickFromPad=true;
  expect(input.vehicleSteering()).toBe(.5);
  input.tilt=undefined;
  input.clear();
  input.frameStart();
  expect(input.vehicleSteering()).toBe(0);
 }finally{input.dispose();}
});

test('hiding a touch button retires its turn even when the event is newer than the last redraw',()=>{
 const {input}=setup(false),button={};
 try{
  input.hold('KeyD','touch',true,52);
  input.releaseAfterFrame('KeyD','touch',button,54);
  for(const ms of [16,33,50])input.frameStart(ms);
  input.cancelTouchTaps(button);
  input.frameStart(66);
  expect(input.vehicleSteering()).toBe(0);
 }finally{input.dispose();}
});

test('only a short click within one scene skips, even across mission frames',()=>{
 const {input,canvas,target,move}=setup(false);
 let scene:string|undefined;
 input.mouseSkipTarget=()=>scene;
 const down=()=>canvas.dispatchEvent(Object.assign(new Event('mousedown'),{button:0}));
 const up=()=>{target.dispatchEvent(Object.assign(new Event('mouseup'),{button:0}));return input.consume('SceneSkip');};
 try{
  down();scene='INTRO1A';expect(up()).toBe(false);
  down();expect(input.consume('SceneSkip')).toBe(false);
  input.finishScriptFrame();move(10,0);expect(up()).toBe(false);
  down();scene='INTRO1B';expect(up()).toBe(false);
  down();input.dropPresses();expect(up()).toBe(false);
  down();input.finishScriptFrame();expect(up()).toBe(true);
  expect(input.consume('SceneSkip')).toBe(false);
 }finally{input.dispose();}
});
