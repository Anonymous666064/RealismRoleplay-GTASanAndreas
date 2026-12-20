/** CTimer::GetTimeStepInMS. The host supplies an already scheduled frame.
 * Round through 50 Hz ticks and seconds before taking whole milliseconds. */
export function nativeFrameMs(ms:number){
 const ticks=Math.fround(ms/20);
 return Math.fround(Math.fround(ticks/50)*1000);
}

export function wholeFrameMs(ms:number){
 return Math.trunc(nativeFrameMs(ms));
}
