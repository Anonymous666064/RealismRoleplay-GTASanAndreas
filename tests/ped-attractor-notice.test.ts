import {expect,test} from 'vitest';
import {WorldPedestrians} from '../src/simulation/WorldPedestrians';
import {readFileSync} from 'node:fs';
import {PED_ATTRACTOR} from '../src/assets/twoDEffect';
import {EVENT,RELATIONSHIP,makeDecision,readDecisionMaker} from '../src/ped/nativeDecisionMaker';

const effect=(type:number,probability:number,key='a')=>({key,model:'m',type,scriptName:'',probability,position:[1,0,0] as [number,number,number],queueDir:[0,1,0] as [number,number,number],useDir:[0,1,0] as [number,number,number],forwardDir:[0,1,0] as [number,number,number]});
const ped=()=>({id:1,actor:{player:{position:{x:0,y:0,z:0}}}} as any);
const notice=(p:any,effects:any[],rain=0,decide:(p:any,event:number)=>number|undefined=()=>undefined,options:object={})=>{
 const self={attractorsNear:()=>effects,attractorQueues:new Map(),rain:()=>rain,clock:0,decide,...options};
 (WorldPedestrians.prototype as any).noticeAttractor.call(self,p);return self;
};

test('a passer-by may use an attractor on a later scan after declining it',()=>{
 const p=ped(),atm=effect(PED_ATTRACTOR.atm,100);
 notice(p,[atm],0,()=>0);
 expect(p.attract).toBeUndefined();
 const self=notice(p,[atm]);
 expect(p.attract).toMatchObject({key:'a',phase:'go',slot:0});expect(self.attractorQueues.get('a')?.peds).toEqual([1]);
});

test('a patrol officer only notices a police trigger while the player has no wanted level',()=>{
 const cop=()=>({...ped(),officer:true,modelRef:'lapd1'});
 const trigger={...effect(PED_ATTRACTOR.triggerScript,100,'trigger'),scriptName:'COPLOOK'};
 const ordinary=effect(PED_ATTRACTOR.atm,100);
 const civilianTrigger={...trigger,key:'civilian',scriptName:'PCUSTOM'};
 const upstairs={...trigger,key:'upstairs',position:[1,0,6]};
 const seen:string[]=[];
 const options={law:{level:0},modelNameForRef:()=> 'lapd1',onMapAttractorNotice:(_:unknown,a:{key:string})=>(seen.push(a.key),true)};
 notice(cop(),[ordinary,civilianTrigger,trigger],0,undefined,{...options,law:{level:1}});
 expect(seen).toEqual([]);
 const officer=cop();notice(officer,[ordinary,civilianTrigger,upstairs,trigger],0,undefined,options);
 expect(seen).toEqual(['trigger']);expect(officer.attract).toBeUndefined();
});

test('no ped-existing chance ignores it, and a look chance only turns the head',()=>{
 const none=ped();notice(none,[effect(PED_ATTRACTOR.atm,0)]);expect(none.attract).toBeUndefined();expect(none.look).toBeUndefined();
 const looker=ped();notice(looker,[{...effect(PED_ATTRACTOR.atm,100),lookProbability:100}]);expect(looker.attract).toBeUndefined();expect(looker.look).toBeDefined();expect(looker.lookAt).toEqual({x:1,y:0,z:-0});
});

test('a walker ignores an out-of-range effect upstairs and considers it once nearby',()=>{
 const p=ped(),upper={...effect(PED_ATTRACTOR.seat,100),position:[1,0,6]};
 notice(p,[upper]);
 expect(p.attract).toBeUndefined();
 p.actor.player.position.y=6;
 notice(p,[upper]);
 expect(p.attract).toMatchObject({key:upper.key,phase:'go'});
});

test('a disabled script trigger is not offered to the brain until enabled',()=>{
 const p=ped(),trigger={...effect(PED_ATTRACTOR.triggerScript,100),scriptName:'PCUSTOM',flags:1};
 const seen:string[]=[];
 const options={onMapAttractorNotice:(_:unknown,a:{key:string})=>(seen.push(a.key),true)};
 notice(p,[trigger],0,undefined,options);
 expect(seen).toEqual([]);
 notice(p,[{...trigger,enableDisabledAttractors:true}],0,undefined,options);
 expect(seen).toEqual([trigger.key]);
});

test('a passer-by can reconsider the same shelter once rain reaches the native threshold',()=>{
 const p=ped(),shelter=effect(PED_ATTRACTOR.shelter,100);
 notice(p,[shelter],.199);
 expect(p.attract).toBeUndefined();
 notice(p,[shelter],.2);
 expect(p.attract?.type).toBe(PED_ATTRACTOR.shelter);
});

test('a passer-by can notice an enabled live effect after skipping disabled or broken copies',()=>{
 const p=ped(),live={...effect(PED_ATTRACTOR.lookAt,100),flags:1,objectOwner:{broken:false}};
 notice(p,[live]);
 expect(p.attract).toBeUndefined();
 const enabled={...live,enableDisabledAttractors:true};
 live.objectOwner.broken=true;
 notice(p,[enabled]);
 expect(p.attract).toBeUndefined();
 live.objectOwner.broken=false;
 notice(p,[enabled]);
 expect(p.attract).toMatchObject({key:live.key,phase:'go'});
});

test('the decision maker then chooses: a street ped uses the effect or lets it be, a tough ped or gang member never does',()=>{
 const dm=(name:string)=>readDecisionMaker(readFileSync(`public/play/world/files/data/decision/allowed/${name}.ped`,'latin1'));
 const draw=(name:string,roll:number)=>(_:any,event:number)=>makeDecision(dm(name),event,RELATIONSHIP.neutral,false,()=>roll);
 expect(EVENT.attractor).toBe(27);
 // R_Norm: nothing 40, the effect 40 (the look, 20, is an avoided task), so the upper half of the draw uses it.
 const low=ped(),high=ped();notice(low,[effect(PED_ATTRACTOR.atm,100)],0,draw('R_Norm',.2));notice(high,[effect(PED_ATTRACTOR.atm,100)],0,draw('R_Norm',.7));
 expect(low.attract).toBeUndefined();expect(high.attract?.key).toBe('a');
 for(const name of ['R_Tough','GangMbr']){const p=ped();notice(p,[effect(PED_ATTRACTOR.atm,100)],0,draw(name,.99));expect(p.attract).toBeUndefined();}
});
