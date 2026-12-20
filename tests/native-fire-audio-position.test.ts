import {expect,test,vi} from 'vitest';
import {NativeFireAudio} from '../src/audio/native/NativeFireAudio';
import {NativeAudioEnvironment,NativeSound,type NativeSoundParams} from '../src/audio/native/NativeSound';
import {BANK,SLOT} from '../src/audio/native/NativeBankLoader';

function setup(lowReady=true){
 const env=new NativeAudioEnvironment(),clock={timeMs:0,frame:1},sounds:NativeSound[]=[];
 const manager={playSound(params:NativeSoundParams){
  const sound=new NativeSound(env,clock);sound.initialise(params);sounds.push(sound);return sound;
 }};
 const bank={isSoundBankLoaded:(id:number)=>id===BANK.explosions||lowReady,loadSoundBank:vi.fn()};
 const fire=new NativeFireAudio(manager as any,bank as any,()=>-5);
 fire.service({x:1,y:0,z:0});
 return {fire,sounds,clock,bank,load:()=>{lowReady=true;}};
}
test('both playing fire layers track a moving owner without restarting',()=>{
 const {fire,sounds,clock}=setup();
 clock.frame++;clock.timeMs=16;
 fire.service({x:8,y:0,z:0});
 expect(sounds).toHaveLength(2);
 for(const sound of sounds){
  fire.updateParameters(sound,0);
  expect(sound.currPos.x).toBe(1);
  fire.updateParameters(sound,1);
  expect(sound.prevPos.x).toBe(1);
  expect(sound.currPos.x).toBe(8);
 }
 expect(sounds[1].volume).toBe(-20);
});
test('crackle starts while the low bank loads and only its own completion admits another pair',()=>{
 const {fire,sounds,bank,load}=setup(false),pos={x:2,y:0,z:0};
 expect(sounds).toHaveLength(1);
 expect(bank.loadSoundBank).toHaveBeenCalledWith(BANK.vehicleGen,SLOT.vehicleGen);
 load();fire.service(pos);
 expect(sounds).toHaveLength(1);
 fire.updateParameters(sounds[0],-1);fire.service(pos);
 expect(sounds).toHaveLength(3);
 fire.updateParameters(sounds[2],-1);fire.service(pos);
 expect(sounds).toHaveLength(3);
});
