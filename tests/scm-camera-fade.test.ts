import {expect,test} from 'vitest';
import {readFileSync} from 'node:fs';
import {ScmCameraFade} from '../src/engine/ScmCameraFade';
import {ScmRuntime} from '../src/engine/ScmRuntime';
import {decodeScmInstruction,readScmHeader} from '../src/assets/scm';
import {ScmMission,type ScmMissionWorld} from '../src/simulation/ScmMission';

test('native screen fade retains its extra completion frame and reverses from the current alpha',()=>{
 const fade=new ScmCameraFade();fade.fade(1000,0,100);
 fade.process(0.5);expect(fade.value).toBe(127);expect(fade.fading).toBe(true);
 fade.process(0.5);expect(fade.value).toBe(255);expect(fade.fading).toBe(true);
 fade.process(0.02);expect(fade.fading).toBe(false);
 fade.fade(1000,1,1120);fade.process(0.25);expect(fade.value).toBe(191);
 fade.fade(1000,0,1370);fade.process(0.25);expect(fade.value).toBe(255);
 fade.fade(1000,1,1620);fade.process(1);expect(fade.value).toBe(0);expect(fade.fading).toBe(false);
});

test('a fade of no length: to black takes a frame to finish, back in finishes at once (iOS 0x10022a904)',()=>{
 const fade=new ScmCameraFade();fade.fade(0,0,0);fade.process(0);
 expect(fade.value).toBe(255);expect(fade.fading).toBe(true);
 fade.process(0);expect(fade.fading).toBe(false);
 // gta-reversed's reconstruction adds nothing here and leaves the overlay fading for ever; RYDER2's DO_FADE 0 1 waits
 // on GET_FADING_STATUS right after it.
 fade.fade(0,1,0);fade.process(1);expect(fade.value).toBe(0);expect(fade.fading).toBe(false);
});

test('a 200 ms camera fade at 30 Hz matches the reference opacity and completion frames',()=>{
 const fade=new ScmCameraFade();
 const frames=(direction:number,count:number)=>{
  fade.fade(200,direction,0);
  return Array.from({length:count},()=>{fade.process(1/30);return [fade.value,fade.fading];});
 };
 expect(frames(0,8)).toEqual([
  [42,true],[84,true],[127,true],[169,true],[212,true],[254,true],[255,true],[255,false],
 ]);
 expect(frames(1,7)).toEqual([
  [212,true],[170,true],[127,true],[85,true],[42,true],[0,true],[0,false],
 ]);
});

test('an unrecognized fade direction preserves the reference camera alpha and holds the fade flag',()=>{
 const fade=new ScmCameraFade();
 fade.fade(1000,0,0);fade.process(0.5);
 fade.fade(0,2,500);fade.process(0.5);
 expect(fade).toMatchObject({value:127,alpha:127.5,fading:true});
});

test('SWEET1B covers the scene without ducking audio when the mission disables music fading',()=>{
 const script=new Uint8Array(readFileSync('public/play/world/files/scripts/main.scm'));
 const toggle=decodeScmInstruction(script,518183),cover=decodeScmInstruction(script,toggle.end);
 expect([toggle.name,toggle.parameters[0].value,cover.name,cover.parameters.map(arg=>arg.value)])
  .toEqual(['SET_MUSIC_DOES_FADE',0,'DO_FADE',[0,0]]);
 const code=new Uint8Array(cover.end-toggle.offset+2);
 code.set(script.subarray(toggle.offset,cover.end));
 code.set([0x4e,0],cover.end-toggle.offset);
 const cameraFade=new ScmCameraFade();
 const mission=new ScmMission(script,{infoLabels:['TEST'],navigation:[],map:[]},{cameraFade} as ScmMissionWorld);
 mission.runtime.start(0,[],{space:code}).thread.run(1000,100,1);
 cameraFade.process(0.02);
 expect(cameraFade).toMatchObject({value:255,musicFading:false,faderScalingFactor:1});

 // The reference still allows a direction 1 fade to restore the gain with the flag set.
 cameraFade.faderScalingFactor=0.5;
 mission.runtime.world!.fade(0,1,1020);
 cameraFade.process(0.02);
 expect(cameraFade).toMatchObject({value:0,musicFading:false,faderScalingFactor:1});
});

test('original MAIN invokes its fade, runs the game-state prologue and stops at the first world request',()=>{
 const bytes=new Uint8Array(readFileSync('public/play/world/files/scripts/main.scm'));
 const fade=new ScmCameraFade(),runtime=new ScmRuntime(bytes,fade);
 const main=runtime.start(readScmHeader(bytes).entry).thread;
 expect(()=>runtime.process(100,20)).toThrow('REQUEST_COLLISION');
 expect(main.ip).toBe(56022);expect(fade.fading).toBe(true);expect(fade.duration).toBe(0);
 expect(runtime.game.totalNumberOfMissions).toBe(147);expect(runtime.game.clock.hours).toBe(8);
 expect(fade.direction).toBe(0);expect(fade.startedAt).toBe(100);
 fade.process(0.02);expect(fade.value).toBe(255);
});

// CCamera::Fade and ProcessMusicFade: a fade to black (direction 0) holds the sound until the last three tenths (less
// a tenth of a second), then takes the fader scaling factor to nothing; a fade back up (direction 1) brings it back
// over the first three tenths. SET_MUSIC_DOES_FADE off leaves a fade to black alone but never a fade up.
test('the screen fade ducks the sound over its last three tenths and brings it back over the first',()=>{
 const fade=new ScmCameraFade();
 fade.fade(2000,0,0);
 expect(fade.timeToWaitToFadeMusic).toBeCloseTo(1.4,6);expect(fade.timeToFadeMusic).toBeCloseTo(.5,6);
 fade.process(1);expect(fade.faderScalingFactor).toBe(1);
 fade.process(.4);expect(fade.faderScalingFactor).toBe(1);
 fade.process(.25);expect(fade.faderScalingFactor).toBeCloseTo(.5,6);
 fade.process(.25);expect(fade.faderScalingFactor).toBeCloseTo(0,6);
 fade.process(.1);expect(fade.musicFading).toBe(false);expect(fade.faderScalingFactor).toBe(0);
 fade.fade(1000,1,3000);
 expect(fade.timeToWaitToFadeMusic).toBe(0);expect(fade.timeToFadeMusic).toBeCloseTo(.3,6);
 fade.process(.15);expect(fade.faderScalingFactor).toBeCloseTo(.5,6);
 fade.process(.2);expect(fade.faderScalingFactor).toBe(1);expect(fade.musicFading).toBe(false);
 const quiet=new ScmCameraFade();quiet.fade(1000,0,0,true);expect(quiet.musicFading).toBe(false);
 quiet.faderScalingFactor=0;quiet.fade(1000,1,0,true);expect(quiet.musicFading).toBe(true);
});

test('a one-second fade starts ducking on frame 44 at 60 Hz',()=>{
 const fade=new ScmCameraFade();
 fade.fade(1000,0,0);
 for(let i=0;i<43;i++)fade.process(1/60);
 expect(fade.faderScalingFactor).toBe(1);
 fade.process(1/60);
 expect(fade.faderScalingFactor).toBe(Math.fround(11/12));
});

test('an ignored visual direction leaves the previous music fade running',()=>{
 const fade=new ScmCameraFade();
 fade.fade(500,0,0);
 fade.process(.25);
 fade.fade(0,2,250,true);
 fade.process(.1);
 expect(fade.faderScalingFactor).toBeCloseTo(.5,6);
});
