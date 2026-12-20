import type {ScmInstruction} from '../src/assets/scm';
import type {CutscenePlayback} from '../src/engine/ScmCutscene';

// Static sites include conditional branches. Preserve duplicates and report gaps
// as unobserved, never infer an execution order or a skip from byte order.
export function missionReferences(instructions:readonly Pick<ScmInstruction,'name'|'parameters'>[]){
 const scenes:string[]=[],passes:string[]=[],dynamic:string[]=[];
 for(const i of instructions){
  if(i.name!=='LOAD_CUTSCENE'&&i.name!=='REGISTER_MISSION_PASSED')continue;
  const key=i.parameters[0]?.value;
  if(typeof key!=='string')dynamic.push(i.name);
  else if(i.name==='LOAD_CUTSCENE')scenes.push(key.toLowerCase());
  else passes.push(key);
 }
 return {scenes,passes,dynamic};
}
interface Evidence {
 started:boolean;ended:boolean;passed:string|null;passDelta:number;
 scenes:CutscenePlayback[];pending?:string;skipInput:boolean;skipped:string[];gaveUp:unknown[];pageErrors:string[];
}
export function checkAlignment(refs:ReturnType<typeof missionReferences>,run:Evidence){
 const unseen=refs.scenes.slice(),unexpected:string[]=[];
 for(const scene of run.scenes){
  const name=scene.name.toLowerCase(),i=unseen.indexOf(name);
  if(i<0)unexpected.push(name);
  else unseen.splice(i,1);
 }
 const issues:string[]=[];
 if(!run.started||!run.ended)issues.push('incomplete');
 if(run.passDelta!==1||!run.passed||!refs.passes.includes(run.passed))issues.push('pass');
 if(run.skipped.length||run.gaveUp.length||run.pageErrors.length)issues.push('runtime');
 if(run.skipInput||run.pending||run.scenes.some(s=>s.outcome!=='finished'))issues.push('playback');
 if(unseen.length||unexpected.length||refs.dynamic.length)issues.push('unverified references');
 return {refs,unseen,unexpected,issues};
}
