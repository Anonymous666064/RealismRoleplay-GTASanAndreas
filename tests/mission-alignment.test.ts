import {test,expect} from 'vitest';
import {checkAlignment,missionReferences} from './missionAlignment';

const site=(name:string,value:string|number)=>({name,parameters:[{type:typeof value==='string'?14:2,value}]});
const refs=missionReferences([site('LOAD_CUTSCENE','PartA'),site('REGISTER_MISSION_PASSED','FIRST')]);
const run={started:true,ended:true,passed:'FIRST',passDelta:1,scenes:[{name:'parta',timeMs:2100,outcome:'finished' as const}],
 skipInput:false,skipped:[],gaveUp:[],pageErrors:[]};

test('a pass requires a matching script key and exactly one stat increment',()=>{
 expect(checkAlignment(refs,run).issues).toEqual([]);
 for(const change of [{passed:'OTHER'},{passDelta:0},{passDelta:2}])
  expect(checkAlignment(refs,{...run,...change}).issues).toEqual(['pass']);
 expect(checkAlignment(refs,{...run,skipped:['helper:COMMAND×1']}).issues).toEqual(['runtime']);
});

test('skips, failed playback and a pending scene block verification even with a pass',()=>{
 for(const outcome of ['skipped','missing-cast','missing-audio','host-failed','start-failed','unavailable','interrupted'] as const)
  expect(checkAlignment(refs,{...run,scenes:[{...run.scenes[0],outcome}]}).issues).toEqual(['playback']);
 expect(checkAlignment(refs,{...run,skipInput:true}).issues).toEqual(['playback']);
 expect(checkAlignment(refs,{...run,pending:'other'}).issues).toEqual(['playback']);
});

test('unobserved branch sites and dynamic names remain unverified',()=>{
 const other=missionReferences([site('LOAD_CUTSCENE','PartA'),site('LOAD_CUTSCENE','PartA'),
  site('LOAD_CUTSCENE',7),site('REGISTER_MISSION_PASSED','FIRST')]);
 expect(other.dynamic).toEqual(['LOAD_CUTSCENE']);
 expect(checkAlignment(other,run)).toMatchObject({unseen:['parta'],issues:['unverified references']});
});
