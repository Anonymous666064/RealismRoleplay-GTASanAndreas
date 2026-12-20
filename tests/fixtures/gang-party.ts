/** Stage a standing party on a real path node without waiting for ambient draws. */
export async function spawnStandingParty(crowd:any,sim:any){
   const party=()=>crowd.people.find((p:any)=>p.hangout&&(p.party?.members?.length??0)>=3);
   const catalog=await crowd.catalogLoad;
   if(!catalog)throw new Error('Gang catalog did not load');
   const focus=sim.worldFocus;
   await catalog.loadAround(focus.x,focus.z);
   const node=[...catalog.areas.values()].flatMap((a:any)=>a.nodes).find((n:any)=>{
    const distance=Math.hypot(n.position[0]-focus.x,-n.position[1]-focus.z);
    return distance>=19&&distance<=21&&crowd.allowed(n);
   }) as any;
   if(!node)throw new Error('No pedestrian path node for the gang fixture');
   const model=catalog.gangs[1][0];
   crowd.gangRoster={resident:()=>[model],choose:()=>model};
   crowd.initialPopulationPass=false;
   const originalRandom=Math.random;
   try{
    Math.random=()=>.8;
    await crowd.spawnGangParty(1,3,{...node,position:[node.position[0],node.position[1],13.55]},focus);
   }finally{Math.random=originalRandom;}
   const leader=party();if(!leader)throw new Error(crowd.error??'No standing gang party');
   return {leader,model,catalog};
}
