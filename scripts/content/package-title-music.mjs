// Run on macOS from the repository root. Reuse the game's supplied loading
// bank. The browser only needs one stereo pair per visit to the title.
import {execFileSync} from 'node:child_process';
import {mkdirSync,mkdtempSync,readFileSync,rmSync,writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {withSources} from '../port/ts.mjs';

const audio='public/play/audio';
const entry=JSON.parse(readFileSync(audio+'/ios-banks.json','utf8')).banks.find(bank=>bank.id===82);
const bank=await withSources(async load=>{
 const {readSfxBank}=await load('/src/assets/sfx.ts');
 return readSfxBank(readFileSync(join(audio,entry.path)),entry.dataBytes);
});
if(bank.length!==8)throw Error('Expected four stereo loading cues');
const temp=mkdtempSync(join(tmpdir(),'loading-'));
try{
 mkdirSync(audio+'/title',{recursive:true});
 for(let i=0;i<4;i++){
  const [left,right]=bank.slice(i*2,i*2+2);
  const rate=left.sampleRate,size=left.pcm16.length*2;
  if(right.sampleRate!==rate||right.pcm16.length*2!==size)throw Error('Unpaired loading cue');
  const wav=Buffer.alloc(44+size);
  wav.write('RIFF');wav.writeUInt32LE(size+36,4);wav.write('WAVEfmt ',8);
  wav.writeUInt32LE(16,16);wav.writeUInt16LE(1,20);wav.writeUInt16LE(2,22);
  wav.writeUInt32LE(rate,24);wav.writeUInt32LE(rate*4,28);wav.writeUInt16LE(4,32);
  wav.writeUInt16LE(16,34);wav.write('data',36);wav.writeUInt32LE(size,40);
  for(let j=0;j<left.pcm16.length;j+=2){
   wav[44+j*2]=left.pcm16[j];wav[45+j*2]=left.pcm16[j+1];
   wav[46+j*2]=right.pcm16[j];wav[47+j*2]=right.pcm16[j+1];
  }
  const file=join(temp,'pair.wav');
  writeFileSync(file,wav);
  execFileSync('afconvert',['-f','m4af','-d','aac@32000','-b','112000',file,audio+'/title/'+i+'.m4a']);
 }
}finally{rmSync(temp,{recursive:true,force:true});}
