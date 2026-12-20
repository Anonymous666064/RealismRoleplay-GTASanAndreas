import {expect,test} from 'vitest';
import type {PathNode} from '../src/assets/pathNodes';
import {createPartnerChat} from '../src/simulation/nativePartnerChat';
import {PlayerScriptTasks,type PlayerTaskBody} from '../src/simulation/playerScriptTasks';

const world={animation:async()=>undefined,placeOnGround:()=>{}};
const body=(x=0,z=0,heading=0,speed=0):PlayerTaskBody=>({position:{x,y:0,z},heading,speed,onFoot:true});

test('a player fall waits through recovery, advances its sequence, and can be cleared',()=>{
 let falling=false,cancelled=0;
 const starts:{clip:string;lie:number}[]=[];
 const tasks=new PlayerScriptTasks({...world,fallAndGetUp:(clip,lie)=>{
  falling=true;starts.push({clip,lie});
  return {active:()=>falling,abort:()=>{if(falling){falling=false;cancelled++;}}};
 }}),b=body();
 const fall={kind:'fallAndGetUp',clip:'ko_skid_front',lieMs:450} as const;
 expect(PlayerScriptTasks.runs(fall)).toBe(true);
 tasks.giveSequence([fall,{kind:'standStill',seconds:1}],false,b);
 expect(starts).toEqual([{clip:'ko_skid_front',lie:.45}]);
 expect(tasks.step(.2,b)).toEqual({kind:'hold'});
 expect(tasks.progress).toBe(0);
 falling=false;
 tasks.step(.1,b);
 expect(tasks.progress).toBe(1);
 expect(cancelled).toBe(0);
 tasks.give(fall,b);tasks.clear(b);
 expect(tasks.active).toBe(false);
 expect(cancelled).toBe(1);
});

test('a scripted climb waits for footing, requests one forced launch, and owns the sequence until recovery',()=>{
 let state:'ready'|'jumping'|'waiting'='waiting',cancelled=0;
 const tasks=new PlayerScriptTasks({...world,jumpState:()=>state,cancelJump:()=>{cancelled++;}}),b=body();
 const jump={kind:'jump',forceClimb:true,highJump:true} as const;
 tasks.giveSequence([jump,{kind:'standStill',seconds:1}],false,b);
 expect(tasks.step(.1,b)).toEqual({kind:'hold'});
 state='ready';
 expect(tasks.step(.1,b)).toEqual({kind:'jump',launch:true,forceClimb:true});
 state='jumping';
 expect(tasks.step(.1,b)).toEqual({kind:'jump',launch:false,forceClimb:true});
 expect(tasks.progress).toBe(0);
 state='ready';
 tasks.step(.1,b);
 expect(tasks.progress).toBe(1);
 expect(cancelled).toBe(0);
 tasks.give(jump,b);
 tasks.step(.1,b);
 tasks.clear(b);
 expect(cancelled).toBe(1);
 expect(tasks.active).toBe(false);
});

test('a jetpack task keeps the pad free, waits for the pack to end, and then advances its sequence',()=>{
 let pack=false,started=0,ended=0;const tasks=new PlayerScriptTasks({...world,startJetpack:()=>{pack=true;started++;return true;},jetpackRunning:()=>pack,endJetpack:()=>{pack=false;ended++;}}),b=body();
 expect(PlayerScriptTasks.runs({kind:'jetpack'})).toBe(true);tasks.giveSequence([{kind:'jetpack'},{kind:'standStill',seconds:1}],false,b);expect(started).toBe(1);expect(tasks.active).toBe(true);expect(tasks.progress).toBe(0);
 for(let i=0;i<5;i++)expect(tasks.step(.1,b)).toBeUndefined();expect(tasks.progress).toBe(0);
 pack=false;tasks.step(.1,b);expect(tasks.progress).toBe(1);expect(tasks.step(.1,b)).toEqual({kind:'hold'});expect(ended).toBe(1);
});

test('jetpack tasks refuse ordinary script commands, accept priority-71 tasks, and clear without a dropped pickup',()=>{
 let pack=false,started=0,ended=0;const tasks=new PlayerScriptTasks({...world,startJetpack:()=>{pack=true;started++;return true;},jetpackRunning:()=>pack,endJetpack:()=>{pack=false;ended++;}}),b=body();
 expect(tasks.give({kind:'jetpack'},b)).toBe(true);expect(tasks.give({kind:'jetpack'},b)).toBe(false);expect(tasks.give({kind:'standStill',seconds:1},b)).toBe(false);expect([started,ended,pack]).toEqual([1,0,true]);
 expect(tasks.giveSequence([{kind:'die'}],false,b)).toBe(false);expect(tasks.give({kind:'die'},b)).toBe(true);expect([ended,pack]).toEqual([1,false]);
 tasks.give({kind:'jetpack'},b);tasks.clear(b);expect([started,ended,pack,tasks.active]).toEqual([2,2,false,false]);
});

test('the player walks straight at the point until inside the radius, and the task is then over',()=>{
 const tasks=new PlayerScriptTasks(world);
 tasks.give({kind:'goToPoint',x:3,y:-4,z:-100,moveState:4,radius:.5,moveStateRadius:2,seconds:Infinity},body());
 expect(tasks.active).toBe(true);
 // The script's (3, -4) is the renderer's (3, 4): the stick points along atan2(3, 4).
 const step=tasks.step(1/30,body());
 expect(step).toEqual({kind:'move',yaw:Math.atan2(3,4),walk:true,sprint:false});
 expect(tasks.step(1/30,body(3,3.7))).toEqual({kind:'hold'});
 expect(tasks.active).toBe(false);
});

test('a scripted walk waits for the player to leave the vehicle before moving',()=>{
 let state:'seated'|'entering'|'none'='seated',ready=false,attempts=0;
 const tasks=new PlayerScriptTasks({...world,carState:()=>state,leaveCar:()=>{
  attempts++;
  if(!ready)return 'wait';
  state='entering';return 'started';
 }});
 const riding={...body(),onFoot:false};
 tasks.give({kind:'goToPoint',x:3,y:-4,z:-100,moveState:4,radius:.5,moveStateRadius:2,seconds:Infinity},riding);
 expect(tasks.step(1/30,riding)).toEqual({kind:'hold'});
 ready=true;
 expect(tasks.step(1/30,riding)).toEqual({kind:'hold'});
 expect(tasks.step(1/30,riding)).toEqual({kind:'hold'});
 expect(attempts).toBe(2);
 state='none';
 expect(tasks.step(1/30,body())).toEqual({kind:'move',yaw:Math.atan2(3,4),walk:true,sprint:false});
 expect(tasks.step(1/30,body(3,3.7))).toEqual({kind:'hold'});
 expect(tasks.active).toBe(false);
});

test('a sprinting go-to runs inside ten units and walks inside the move-state radius',()=>{
 const tasks=new PlayerScriptTasks(world);
 tasks.give({kind:'goToPoint',x:0,y:-20,z:-100,moveState:7,radius:.5,moveStateRadius:2,seconds:Infinity},body());
 expect(tasks.step(1/30,body())).toMatchObject({walk:false,sprint:true});
 expect(tasks.step(1/30,body(0,15))).toMatchObject({walk:false,sprint:false});
 expect(tasks.step(1/30,body(0,19))).toMatchObject({walk:true,sprint:false});
});

test.each(['none','seated'] as const)('the timed go-to puts the player on the point at its deadline with car state %s',carState=>{
 const placed:unknown[]=[];
 const tasks=new PlayerScriptTasks({...world,carState:()=>carState,leaveCar:()=>'wait',placeOnGround:(x,z,y)=>{placed.push([x,z,y]);}});
 const player={...body(),onFoot:carState==='none'};
 tasks.give({kind:'goToPoint',x:0,y:-50,z:12,moveState:4,radius:.5,moveStateRadius:2,seconds:.1},player);
 tasks.step(.05,player);expect(placed).toEqual([]);
 tasks.step(.06,player);expect(placed).toEqual([[0,50,12]]);
});

test('a heading is turned to at the player’s rate, and a sequence runs its tasks in order',()=>{
 const tasks=new PlayerScriptTasks(world);
 tasks.giveSequence([{kind:'standStill',seconds:.05},{kind:'achieveHeading',degrees:180}],false,body());
 expect(tasks.step(.03,body())).toEqual({kind:'hold'});
 expect(tasks.step(.03,body())).toEqual({kind:'hold'});
 // Script 180 degrees is the renderer's yaw of a whole turn, 0: nothing to turn.
 const turned=tasks.step(1/30,body(0,0,0));
 expect(turned?.kind).toBe('hold');expect(turned?.kind==='hold'?turned.facing:NaN).toBeCloseTo(0,9);
 expect(tasks.active).toBe(false);
});

test('a scripted slide moves and turns together before advancing its sequence',()=>{
 const tasks=new PlayerScriptTasks(world),start=body();
 const slide={kind:'slideToCoord',x:.3,y:-.2,z:1,degrees:90,speed:.5} as const;
 expect(PlayerScriptTasks.runs(slide)).toBe(true);
 tasks.giveSequence([slide,{kind:'standStill',seconds:1}],false,start);
 const step=tasks.step(1/30,start);
 expect(step).toMatchObject({kind:'slide',shift:{x:.15,z:.1}});
 expect(step?.kind==='slide'?step.facing:0).toBeLessThan(0);
 expect(tasks.progress).toBe(0);
 tasks.step(1/30,body(.3,.2,1.5*Math.PI));
 expect(tasks.progress).toBe(1);
});

test('a clip plays once and the task ends with it; clearing drops it',async()=>{
 // The clip's own clock, 0.1 long, which the character advances as it draws; a script can stop it.
 const played:unknown[]=[];let reaction:string|undefined,time=0,speed=1;
 const view={hasReaction:()=>true,installReactions:()=>{},playReaction:(name:string,...rest:unknown[])=>{played.push([name,...rest]);reaction=name;time=0;},
  clearReaction:()=>{reaction=undefined;},get reactionName(){return reaction;},reactionDuration:()=>.1,get reactionProgress(){return reaction?Math.min(1,time/.1):undefined;}};
 const tasks=new PlayerScriptTasks(world),b={...body(),view};
 const step=(dt:number)=>{time+=dt*speed;tasks.step(dt,b);};
 tasks.give({kind:'playAnim',file:'PED',name:'IDLE_chat',loop:false,keepLastFrame:false,seconds:Infinity},b);
 tasks.step(1/30,b);expect(played).toEqual([['idle_chat',Infinity,false,0,false]]);
 step(.05);expect(tasks.active).toBe(true);
 // Stopped by SET_CHAR_ANIM_SPEED, the clip holds the task past its length.
 speed=0;step(.2);expect(tasks.active).toBe(true);
 speed=1;step(.06);expect(tasks.active).toBe(false);
 step(.05);expect(view.reactionProgress).toBe(1);expect(reaction).toBe('idle_chat');
 tasks.releaseFinishedAnimation(view);expect(reaction).toBeUndefined();
 tasks.give({kind:'playAnim',file:'PED',name:'IDLE_chat',loop:true,keepLastFrame:false,seconds:Infinity},b);
 tasks.step(1/30,b);expect(reaction).toBe('idle_chat');
 tasks.clear(b);expect(reaction).toBeUndefined();expect(tasks.active).toBe(false);
 // The seat animation must also leave the view when it has already started.
 tasks.give({kind:'playAnim',file:'PED',name:'SIT_RELAXED',loop:true,keepLastFrame:true,seconds:Infinity},{...b,onFoot:false});
 tasks.step(1/30,{...b,onFoot:false});expect(reaction).toBe('sit_relaxed');
 expect(tasks.step(1/30,b)).toBeUndefined();
 expect(reaction).toBeUndefined();expect(tasks.active).toBe(false);
 // A looped clip goes when the script gives him his next task (CTaskSimpleAnim::MakeAbortable on the command event).
 tasks.give({kind:'playAnim',file:'PED',name:'IDLE_chat',loop:true,keepLastFrame:false,seconds:Infinity},b);
 tasks.step(1/30,b);expect(reaction).toBe('idle_chat');
 tasks.give({kind:'standStill',seconds:1},b);expect(reaction).toBeUndefined();expect(tasks.active).toBe(true);
 // A script can clear a sequence after the old clip ends while its replacement is still waiting to play.
 tasks.giveSequence([
  {kind:'playAnim',file:'PED',name:'IDLE_chat',loop:false,keepLastFrame:false,seconds:Infinity},
  {kind:'playAnim',file:'PED',name:'IDLE_tired',loop:false,keepLastFrame:false,seconds:Infinity},
 ],false,b);
 tasks.step(1/30,b);
 step(.11);expect(reaction).toBe('idle_chat');expect(tasks.animation).toBe('idle_tired');
 tasks.clear(b);expect(reaction).toBeUndefined();expect(tasks.active).toBe(false);
});

test('the look-at trigger starts the head look and is over at once, letting a sequence go on',()=>{
 const looks:unknown[]=[];
 const tasks=new PlayerScriptTasks({...world,lookAt:(target,seconds)=>{looks.push([target,seconds]);}});
 tasks.give({kind:'lookAt',target:9,seconds:3},body());
 expect(looks).toEqual([[9,3]]);expect(tasks.active).toBe(false);
 tasks.giveSequence([{kind:'lookAt',target:9,seconds:1},{kind:'standStill',seconds:1}],false,body());
 expect(tasks.active).toBe(true);expect(tasks.step(.1,body())).toEqual({kind:'hold'});
});

test('TASK_ENTER_CAR_AS_DRIVER on the player walks him in through CarEntry, leaving the pad alone, until he is seated',()=>{
 let state:'none'|'entering'|'seated'='none';const asked:number[]=[];
 const tasks=new PlayerScriptTasks({...world,enterCar:vehicle=>{asked.push(vehicle);state='entering';return true;},carState:()=>state});
 tasks.give({kind:'enterCar',vehicle:9,seat:'driver',seconds:Infinity},body());
 expect(tasks.step(1/30,body())).toBeUndefined();expect(asked).toEqual([9]);
 expect(tasks.step(1/30,body())).toBeUndefined();expect(tasks.active).toBe(true);
 state='seated';tasks.step(1/30,body());expect(tasks.active).toBe(false);
});

test('the timed enter sets him in when its time runs out, and a car that cannot be entered ends the task',()=>{
 let state:'none'|'entering'|'seated'='none';const warped:number[]=[];
 const tasks=new PlayerScriptTasks({...world,enterCar:()=>{state='entering';return true;},warpIntoCar:v=>{warped.push(v);},carState:()=>state});
 tasks.give({kind:'enterCar',vehicle:9,seat:'driver',seconds:.1},body());
 tasks.step(.05,body());tasks.step(.05,body());tasks.step(.05,body());
 expect(warped).toEqual([9]);expect(tasks.active).toBe(false);
 const refused=new PlayerScriptTasks({...world,enterCar:()=>false,carState:()=>'none'});
 refused.give({kind:'enterCar',vehicle:9,seat:'driver',seconds:Infinity},body());refused.step(1/30,body());
 expect(refused.active).toBe(false);
 // A passenger seat is his to take too (the passenger entry below).
 expect(PlayerScriptTasks.runs({kind:'enterCar',vehicle:9,seat:0,seconds:Infinity})).toBe(true);
});

test('TASK_LEAVE_ANY_CAR on the player waits for the car to be still, then he gets out',()=>{
 let state:'none'|'entering'|'seated'='seated',still=false;
 const tasks=new PlayerScriptTasks({...world,carState:()=>state,leaveCar:()=>state==='none'?'none':still?'started':'wait'});
 tasks.give({kind:'leaveCar',immediately:false},body());
 tasks.step(1/30,body());tasks.step(1/30,body());expect(tasks.active).toBe(true);
 still=true;tasks.step(1/30,body());expect(tasks.active).toBe(true);
 state='none';tasks.step(1/30,body());expect(tasks.active).toBe(false);
 // On foot there is nothing to leave.
 tasks.give({kind:'leaveCar',immediately:false},body());tasks.step(1/30,body());expect(tasks.active).toBe(false);
});

test('a driving task on the player hands his car to its autopilot until it is over, and a new task takes it back',()=>{
 let running=false;const log:string[]=[];
 const tasks=new PlayerScriptTasks({...world,startCarTask:order=>{log.push(`start ${order.kind}`);running=true;return true;},carTaskRunning:()=>running,endCarTask:()=>{log.push('end');}});
 tasks.give({kind:'carTempAction',vehicle:3,action:6,seconds:1},body());
 expect(tasks.step(1/30,body())).toBeUndefined();expect(log).toEqual(['start carTempAction']);
 tasks.step(1/30,body());expect(tasks.active).toBe(true);
 running=false;tasks.step(1/30,body());expect(tasks.active).toBe(false);expect(log).toEqual(['start carTempAction','end']);
 // Replaced mid-drive, the car is given back first.
 tasks.give({kind:'carDriveToCoord',vehicle:3,x:0,y:0,z:0,cruise:10,style:0,mode:0},body());tasks.step(1/30,body());
 tasks.give({kind:'standStill',seconds:1},body());
 expect(log).toEqual(['start carTempAction','end','start carDriveToCoord','end']);
 // Not in the named car: the task is over at once.
 const refused=new PlayerScriptTasks({...world,startCarTask:()=>false});
 refused.give({kind:'carTempAction',vehicle:3,action:6,seconds:1},body());refused.step(1/30,body());expect(refused.active).toBe(false);
});

test('TASK_LOOK_AT_COORD and TASK_DIE on the player start the look or the death and are over at once',()=>{
 const log:unknown[]=[];
 const tasks=new PlayerScriptTasks({...world,lookAtPoint:(x,y,z,s)=>{log.push(['look',x,y,z,s]);},die:()=>{log.push('die');}});
 tasks.giveSequence([{kind:'lookAtPoint',x:1,y:2,z:3,seconds:2},{kind:'die'}],false,body());
 expect(log).toEqual([['look',1,2,3,2],'die']);expect(tasks.active).toBe(false);
});

test('a sequence\'s TASK_USE_MOBILE_PHONE on the player takes the phone out and holds him on the call (LA1FIN2)',()=>{
 const calls:boolean[]=[];
 const tasks=new PlayerScriptTasks({...world,mobilePhone:start=>{calls.push(start);}});
 expect(PlayerScriptTasks.runs({kind:'mobilePhone'})).toBe(true);
 tasks.giveSequence([{kind:'standStill',seconds:.05},{kind:'mobilePhone'}],false,body());
 expect(calls).toEqual([]);
 tasks.step(.1,body());
 expect(calls).toEqual([true]);
 // The phone task has no end of its own: the sequence stays on it.
 for(let i=0;i<10;i++)tasks.step(1,body());
 expect(tasks.active).toBe(true);expect(tasks.progress).toBe(1);
});

test('TASK_USE_MOBILE_PHONE with 0 ends the player\'s call and his sequence goes on (LA1FIN2 lets him drive off)',()=>{
 const tasks=new PlayerScriptTasks(world);
 tasks.giveSequence([{kind:'mobilePhone'},{kind:'standStill',seconds:1}],false,body());
 tasks.step(5,body());expect(tasks.progress).toBe(0);
 // Stopping a phone he is not on changes nothing.
 tasks.stopPhone(body());expect(tasks.progress).toBe(1);
 tasks.stopPhone(body());expect(tasks.progress).toBe(1);
 tasks.step(1.1,body());expect(tasks.active).toBe(false);
 // The last task of all: stopped, nothing of the script's holds him.
 tasks.give({kind:'mobilePhone'},body());expect(tasks.active).toBe(true);
 tasks.stopPhone(body());expect(tasks.active).toBe(false);expect(tasks.step(.1,body())).toBeUndefined();
});

test('TASK_AIM_GUN_AT_CHAR on the player follows the ped, and is over when he is gone (CAT2)',()=>{
 const aims:unknown[]=[];let ped:{x:number;y:number;z:number}|undefined={x:0,y:1,z:5};
 const tasks=new PlayerScriptTasks({...world,aimAt:point=>{aims.push(point);},pedPoint:handle=>handle===7?ped:undefined});
 expect(PlayerScriptTasks.runs({kind:'gunAt',target:7,fire:false,seconds:1})).toBe(true);
 tasks.give({kind:'gunAt',target:7,fire:false,seconds:10},body());
 expect(aims).toEqual([{x:0,y:1,z:5}]);
 expect(tasks.step(.1,body())).toEqual({kind:'hold',facing:0});
 // He moves east: the aim and the facing follow him.
 ped={x:5,y:1,z:0};
 expect(tasks.step(.1,body())).toEqual({kind:'hold',facing:Math.PI/2});expect(aims.at(-1)).toEqual({x:5,y:1,z:0});
 ped=undefined;tasks.step(.1,body());
 expect(aims.at(-1)).toBeUndefined();expect(tasks.active).toBe(false);
 // One not there to start with gives no task.
 tasks.give({kind:'gunAt',target:8,fire:false,seconds:1},body());expect(tasks.active).toBe(false);
});

test('TASK_AIM_GUN_AT_COORD on the player holds his weapon on the point, facing it, for its time (CAT2)',()=>{
 const aims:unknown[]=[];
 const tasks=new PlayerScriptTasks({...world,aimAt:point=>{aims.push(point);}});
 expect(PlayerScriptTasks.runs({kind:'gunAt',point:{x:1,y:2,z:3},fire:false,seconds:1})).toBe(true);
 expect(PlayerScriptTasks.runs({kind:'gunAt',point:{x:1,y:2,z:3},fire:true,seconds:1})).toBe(true);
 // The script's (10, -10, 12) is the renderer's (10, 12, 10): north-east of a player at the origin.
 tasks.give({kind:'gunAt',point:{x:10,y:-10,z:12},fire:false,seconds:1},body());
 expect(aims).toEqual([{x:10,y:12,z:10}]);
 expect(tasks.step(.5,body())).toEqual({kind:'hold',facing:Math.atan2(10,10)});
 expect(tasks.step(.6,body())).toEqual({kind:'hold'});
 expect(aims).toEqual([{x:10,y:12,z:10},undefined]);expect(tasks.active).toBe(false);
 // Cleared early, the aim goes down too.
 tasks.give({kind:'gunAt',point:{x:1,y:0,z:1},fire:false,seconds:10},body());tasks.clear(body());
 expect(aims.at(-1)).toBeUndefined();
});

test('TASK_FOLLOW_PATH_NODES_TO_COORD on the player walks the planned nodes, planning on when they run out (CAT3)',()=>{
 const plans:unknown[]=[];
 const node=(n:number):PathNode=>({address:{area:0,node:n},position:[0,10*n,1],kind:'pedestrian',
  baseLink:0,linkCount:0,width:0,floodFill:1,flags:0,deadEnd:false,switchedOff:false,switchedOffOriginal:false,
  water:false,dontWander:false,spawnProbability:0,behaviour:0});
 const second=node(2);
 // Two plans: two nodes north, then the target to the east of the last.
 const tasks=new PlayerScriptTasks({...world,groundUnder:()=>0,planNodeRoute:(feet,target,options)=>{
  plans.push({feet:{...feet},target:{...target},resume:options.currentNode});
  return plans.length===1?{points:[{x:0,y:1,z:-10},{x:0,y:1,z:-20}],nodes:[node(1),second],lastIsTarget:false,resumeAt:0}
   :{points:[{x:15,y:1,z:-20}],nodes:[],lastIsTarget:true,resumeAt:0};}});
 expect(PlayerScriptTasks.runs({kind:'followNodeRoute',x:15,y:20,z:0,moveState:4,seconds:Number.POSITIVE_INFINITY})).toBe(true);
 tasks.give({kind:'followNodeRoute',x:15,y:20,z:0,moveState:4,seconds:Number.POSITIVE_INFINITY},body());
 // The target a unit over the ground under it, in the renderer's terms.
 expect(plans[0]).toEqual({feet:{x:0,y:0,z:0},target:{x:15,y:1,z:-20},resume:undefined});
 // North at a walk to the first node.
 expect(tasks.step(.1,body())).toEqual({kind:'move',yaw:Math.atan2(0,-10),walk:true,sprint:false});
 // At it, on to the second.
 expect(tasks.step(.1,body(0,-9.8))).toEqual({kind:'move',yaw:Math.atan2(0,-10.2),walk:true,sprint:false});
 // At the second the plan has run out: planned again from its last node, east to the target.
 const east=tasks.step(.1,body(0,-19.9));
 expect(plans[1]).toMatchObject({resume:second});
 expect(east).toEqual({kind:'move',yaw:Math.atan2(15,-.1),walk:true,sprint:false});
 // At the target the task is over.
 expect(tasks.step(.1,body(14.8,-20))).toEqual({kind:'hold'});expect(tasks.active).toBe(false);
});

test('a timed node route puts the player on the target when its time runs out',()=>{
 const placed:unknown[]=[];
 const tasks=new PlayerScriptTasks({...world,placeOnGround:(x,z,y)=>{placed.push({x,z,y});},groundUnder:()=>2,
  planNodeRoute:()=>({points:[{x:0,y:3,z:-50}],nodes:[],lastIsTarget:true,resumeAt:0})});
 tasks.give({kind:'followNodeRoute',x:0,y:50,z:0,moveState:6,seconds:1},body());
 expect(tasks.step(.5,body())).toMatchObject({kind:'move',walk:false,sprint:false});
 tasks.step(.6,body());
 expect(placed).toEqual([{x:0,z:-50,y:3}]);expect(tasks.active).toBe(false);
});

test('TASK_GOTO_CHAR_OFFSET on the player runs to the point off the ped\'s facing, walks the last two units, then faces him (TORENO2)',()=>{
 // The ped ten units north (renderer -z), facing south toward the player: yaw 0 looks along +z.
 const tasks=new PlayerScriptTasks({...world,pedPoint:h=>h===5?{x:0,y:1,z:-10}:undefined,pedYaw:h=>h===5?0:undefined});
 expect(PlayerScriptTasks.runs({kind:'gotoPed',target:5,radius:.5,seconds:10})).toBe(true);
 // Three units out in front of him: the native offset at angle 0 is straight ahead of the target.
 tasks.give({kind:'gotoPed',target:5,radius:.5,seconds:10,offset:{radius:3,angle:0}},body());
 expect(tasks.step(.1,body())).toEqual({kind:'move',yaw:Math.atan2(0,-7),walk:false,sprint:false});
 expect(tasks.step(.1,body(0,-5.5))).toEqual({kind:'move',yaw:Math.atan2(0,-1.5),walk:true,sprint:false});
 // There: he turns to face the ped, then the task is over.
 expect(tasks.step(.1,body(0,-6.8))).toEqual({kind:'hold'});
 for(let i=0;i<60&&tasks.active;i++)tasks.step(.1,body(0,-6.8,Math.PI));
 expect(tasks.active).toBe(false);
 // A ped who is gone ends it at once; none to start with gives none.
 tasks.give({kind:'gotoPed',target:6,radius:.5,seconds:10},body());expect(tasks.active).toBe(false);
});

test('TASK_ENTER_CAR_AS_PASSENGER on the player walks him to the seat\'s door and sets him in (WUZI5)',()=>{
 let seated=false;const warps:number[]=[];
 const tasks=new PlayerScriptTasks({...world,carState:()=>seated?'seated':'none',passengerDoor:(v,s)=>v===3&&s===0?{x:6,y:0,z:0}:undefined,
  warpIntoCarAsPassenger:(v,s)=>{warps.push(s);seated=true;return true;}});
 expect(PlayerScriptTasks.runs({kind:'enterCar',vehicle:3,seat:-1,seconds:Number.POSITIVE_INFINITY})).toBe(true);
 tasks.give({kind:'enterCar',vehicle:3,seat:-1,seconds:Number.POSITIVE_INFINITY},body());
 expect(tasks.entryVehicle).toBe(3);
 // East to the front passenger door (-1 takes seat 0), walking the last four units.
 expect(tasks.step(.1,body())).toEqual({kind:'move',yaw:Math.PI/2,walk:false,sprint:false});
 expect(tasks.step(.1,body(3,0))).toEqual({kind:'move',yaw:Math.PI/2,walk:true,sprint:false});
 expect(tasks.step(.1,body(5.8,0))).toEqual({kind:'hold'});expect(warps).toEqual([0]);
 // Seated: the task is over.
 expect(tasks.step(.1,body(5.8,0))).toBeUndefined();expect(tasks.active).toBe(false);
 expect(tasks.entryVehicle).toBeUndefined();
 // The timed task can set him in from another floor if it expires before the approach ends.
 const below={...body(5.8,0),position:{x:5.8,y:-5,z:0}};
 seated=false;tasks.give({kind:'enterCar',vehicle:3,seat:0,seconds:.5},below);
 expect(tasks.step(.1,below)).toEqual({kind:'move',yaw:Math.PI/2,walk:true,sprint:false});
 expect(warps).toEqual([0]);
 tasks.step(.5,below);expect(warps).toEqual([0,0]);
 // The normal seek ends after 30 seconds if CJ is still trying to reach the door.
 seated=false;tasks.give({kind:'enterCar',vehicle:3,seat:0,seconds:Number.POSITIVE_INFINITY},body());
 expect(tasks.step(29,body())?.kind).toBe('move');
 expect(tasks.step(1,body())?.kind).toBe('hold');
 expect(tasks.active).toBe(false);expect(warps).toEqual([0,0]);
});

test('player partner-chat math uses the ped origin above his feet and clearing drops the reciprocal state',()=>{
 const other=createPartnerChat(false),tasks=new PlayerScriptTasks({...world,chatPartner:()=>({position:{x:10,y:0,z:1},task:other})});
 tasks.give({kind:'chat',partner:7,chatter:true,updateDirectionCount:-1},body());tasks.step(.06,body());
 expect(tasks.chat?.task.point).toEqual({x:4.5,y:0,z:1});expect(other.point).toEqual({x:5.5,y:0,z:1});
 tasks.clear(body());expect(tasks.chat).toBeUndefined();expect(tasks.active).toBe(false);
});

test('a timed duck holds its sequence step and releases on expiry, interruption and cancellation',()=>{
 const changes:boolean[]=[],tasks=new PlayerScriptTasks({...world,duck:value=>changes.push(value)}),b=body();
 const duck={kind:'duck',crouch:true,seconds:3} as const,stand={kind:'standStill',seconds:1} as const;
 expect(PlayerScriptTasks.runs(duck)).toBe(true);
 tasks.giveSequence([duck,stand],false,b);
 expect(tasks.step(2.75,b)).toEqual({kind:'hold'});
 expect(changes).toEqual([true]);expect(tasks.progress).toBe(0);
 tasks.step(.25,b);
 expect(tasks.progress).toBe(1);
 tasks.give(duck,b);tasks.give(stand,b);
 tasks.give(duck,b);tasks.clear(b);
 expect(changes).toEqual([true,false,true,false,true,false]);
 tasks.give({kind:'duck',crouch:true},b);
 expect(tasks.active).toBe(false);expect(changes.at(-1)).toBe(true);
});

test('returning the pad releases the placement hold after a shop exit, preserving other orders',async()=>{
 const {scriptedPedOrder}=await import('../src/simulation/nativeScriptedPedTasks');
 const scene={isPlayer:true,self:()=>({x:0,y:0,z:0}),ped:()=>undefined};
 const tasks=new PlayerScriptTasks(world),b=body();
 const stop=scriptedPedOrder({kind:'standStill',time:0},scene)!;
 tasks.give(stop,b);
 expect(tasks.step(10,b)).toEqual({kind:'hold'});
 expect(tasks.active).toBe(true);
 tasks.resumeControl(b);
 expect(tasks.active).toBe(false);
 expect(tasks.step(.02,b)).toBeUndefined();
 for(const time of [-1,2000]){
  tasks.give(scriptedPedOrder({kind:'standStill',time},scene)!,b);
  tasks.resumeControl(b);
  expect(tasks.step(.1,b)).toEqual({kind:'hold'});
 }
 tasks.giveSequence([stop,{kind:'standStill',seconds:1}],false,b);
 tasks.resumeControl(b);
 expect(tasks.progress).toBe(0);
 tasks.give(stop,b);
 tasks.give({kind:'standStill',seconds:1},b);
 tasks.resumeControl(b);
 expect(tasks.step(.1,b)).toEqual({kind:'hold'});
});

test('a control handoff releases the direct scene handbrake once, preserving short stops and sequences',()=>{
 let ends=0;
 const tasks=new PlayerScriptTasks({...world,startCarTask:()=>true,carTaskRunning:()=>true,endCarTask:()=>{ends++;}});
 const b={...body(),onFoot:false},brake={kind:'carTempAction',vehicle:59,action:6,seconds:2000} as const;
 tasks.give(brake,b);
 tasks.step(.02,b);
 expect(tasks.active).toBe(true);
 tasks.resumeControl(b);
 tasks.resumeControl(b);
 expect(tasks.active).toBe(false);
 expect(ends).toBe(1);
 tasks.give(brake,b);
 tasks.resumeControl(b);
 expect(tasks.active).toBe(false);
 expect(ends).toBe(1);
 for(const order of [{...brake,seconds:.6},{...brake,action:3}]){
  tasks.give(order,b);
  tasks.step(.02,b);
  tasks.resumeControl(b);
  expect(tasks.active).toBe(true);
 }
 tasks.giveSequence([brake],false,b);
 tasks.step(.02,b);
 tasks.resumeControl(b);
 expect(tasks.progress).toBe(0);
});

test('getting out ends a seated loop even while the clip is loading, without taking away on-foot loops',()=>{
 const tasks=new PlayerScriptTasks(world),b=body();
 const loop={kind:'playAnim',file:'LOWRIDER',name:'SIT_RELAXED',loop:true,keepLastFrame:true,seconds:Infinity} as const;
 tasks.give(loop,{...b,onFoot:false});
 expect(tasks.step(.1,{...b,onFoot:false})).toEqual({kind:'hold'});
 expect(tasks.step(.1,b)).toBeUndefined();
 expect(tasks.active).toBe(false);
 expect(tasks.animation).toBeUndefined();
 tasks.give(loop,b);
 expect(tasks.step(.1,b)).toEqual({kind:'hold'});
 expect(tasks.active).toBe(true);
});

test('a blocked driver approach cannot discard the timed seat fallback or advance to the seated pose',()=>{
 let state:'none'|'entering'|'seated'='none',tries=0;
 const seated:number[]=[];
 const tasks=new PlayerScriptTasks({...world,carState:()=>state,
  enterCar:()=>{tries++;state='entering';return true;},driverApproachBlocked:()=>true,
  warpIntoCar:v=>{state='seated';seated.push(v);}});
 tasks.giveSequence([{kind:'enterCar',vehicle:9,seat:'driver',seconds:10},
  {kind:'playAnim',file:'CAR',name:'SIT_RELAXED',loop:false,keepLastFrame:true,seconds:Infinity}],false,body());
 tasks.step(.05,body());
 state='none';
 tasks.step(2,body());
 expect(tasks.progress).toBe(0);
 expect(tries).toBe(2);
 expect(seated).toEqual([]);
 tasks.step(7.9,body());
 expect(seated).toEqual([]);
 tasks.step(.2,body());
 expect(seated).toEqual([9]);expect(tasks.progress).toBe(1);
});

test('a player patrol starts beside its nearest leg, plays the waypoint clip and resumes before the next order',()=>{
 let reaction:string|undefined,progress=0;
 const view={hasReaction:()=>true,installReactions:()=>{},playReaction:(name:string)=>{reaction=name;},
  clearReaction:()=>{reaction=undefined;},get reactionName(){return reaction;},reactionDuration:()=>1,get reactionProgress(){return progress;}};
 const tasks=new PlayerScriptTasks(world),at=(x:number,z:number)=>({...body(x,z),view});
 const points=[{x:0,y:0,z:1},{x:10,y:0,z:1},{x:10,y:10,z:1}];
 tasks.giveSequence([{kind:'followRoute',points,mode:0,moveState:4,patrol:true,
  anims:[undefined,{file:'PED',name:'IDLE_chat'},undefined]},{kind:'standStill',seconds:1}],false,at(8,0));
 expect(tasks.step(.1,at(8,0))).toMatchObject({kind:'move',yaw:Math.PI/2});
 tasks.step(.1,at(10,0));tasks.step(.1,at(10,0));
 expect(reaction).toBe('idle_chat');
 expect(tasks.step(.1,at(10,0))).toEqual({kind:'hold'});
 progress=1;tasks.step(.1,at(10,0));
 expect(tasks.step(.1,at(10,0))).toMatchObject({kind:'move',yaw:Math.PI});
 tasks.step(.1,at(10,-10));
 expect(tasks.active).toBe(true);
 tasks.step(1.1,at(10,-10));expect(tasks.active).toBe(false);
});
