/** CTheScripts::GetNewUniqueScriptThingIndex. Keep the unsigned bit pattern
 * for comparison with HIWORD, including when the backing slot is an Int16Array. */
export function scriptThingHandle(index:number,referenceIndex:number){
 const id=referenceIndex&0xffff;
 const next=id>=0xfffe?1:id+1;
 return {handle:next<<16|index,referenceIndex:next};
}
