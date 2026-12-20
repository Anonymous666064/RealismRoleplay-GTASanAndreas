export interface PoliceBikePursuit {
 mission:'cruise'|'far'|'close'|'dismount';
 stoppedSeconds:number;
 zoneExit?:true;
}

/** CCarAI's cruising patrol exit box, shared by cars and bikes. */
export function insidePoliceCruiseExitBox(dx:number,dz:number){
 return Math.abs(dx)<10&&Math.abs(dz)<10;
}

/** CCarAI's bike approach missions and CAutoPilot's 20-unit straight-line distance. */
export function stepPoliceBikePursuit(state:PoliceBikePursuit,dx:number,dz:number,dt:number,chase:boolean,
 vehicle?:{speed:number;upsideDown:boolean},closeInZone=false):PoliceBikePursuit{
 if(state.mission==='dismount')return state;
 const next=approach(state,dx,dz,dt,chase,vehicle);
 return closeInZone&&next.mission!=='dismount'?{mission:'dismount',stoppedSeconds:0,zoneExit:true}:next;
}

function approach(state:PoliceBikePursuit,dx:number,dz:number,dt:number,chase:boolean,
 vehicle?:{speed:number;upsideDown:boolean}):PoliceBikePursuit{
 if(!chase)return {mission:'cruise',stoppedSeconds:0};
 const distanceSq=dx*dx+dz*dz;
 switch(state.mission){
  case 'cruise':return {mission:insidePoliceCruiseExitBox(dx,dz)?'dismount':'far',stoppedSeconds:0};
  case 'far':return {mission:distanceSq<=20*20?'close':'far',stoppedSeconds:0};
  case 'close':{
   if(distanceSq>50*50)return {mission:'far',stoppedSeconds:0};
   const stoppedSeconds=vehicle&&vehicle.speed<=.05?state.stoppedSeconds+dt:0;
   return {mission:distanceSq<=10*10&&(!vehicle||vehicle.upsideDown||stoppedSeconds>=2.5)?'dismount':'close',stoppedSeconds};
  }
  case 'dismount':return state;
 }
}
