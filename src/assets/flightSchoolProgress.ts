export const FLIGHT_SCHOOL_LESSON_COUNT=10;
const LESSONS=new Set([1,2,4,6,7,8,9,10,11,12]);
const WORD_BYTES=Int32Array.BYTES_PER_ELEMENT;

export interface FlightSchoolProgress {
 bestScores:number[];
 unlocked:number;
 selected:number;
 introduced:boolean;
 licenceNoticeShown:boolean;
}

export function parseFlightSchoolProgress(raw:unknown):FlightSchoolProgress|undefined {
 if(!raw||typeof raw!=='object')return undefined;
 const {bestScores,unlocked,selected,introduced,licenceNoticeShown}=raw as Partial<FlightSchoolProgress>;
 if(!Array.isArray(bestScores)||bestScores.length!==FLIGHT_SCHOOL_LESSON_COUNT||!bestScores.every(score=>Number.isInteger(score)&&score>=0&&score<=100)||
   typeof unlocked!=='number'||!LESSONS.has(unlocked)||typeof selected!=='number'||!Number.isInteger(selected)||selected<1||selected>unlocked||
   typeof introduced!=='boolean'||typeof licenceNoticeShown!=='boolean')return undefined;
 return {bestScores:[...bestScores],unlocked,selected,introduced,licenceNoticeShown};
}

export function readFlightSchoolProgress(view:DataView,base:number):FlightSchoolProgress{
 const count=FLIGHT_SCHOOL_LESSON_COUNT,read=(i:number)=>view.getInt32(base+i*WORD_BYTES,true);
 return {bestScores:Array.from({length:count},(_,i)=>read(i)),unlocked:read(count),selected:read(count+1),
  introduced:read(count+2)!==0,licenceNoticeShown:read(count+3)!==0};
}

export function writeFlightSchoolProgress(view:DataView,base:number,progress:FlightSchoolProgress){
 const fields=[...progress.bestScores,progress.unlocked,progress.selected,Number(progress.introduced),Number(progress.licenceNoticeShown)];
 fields.forEach((value,i)=>view.setInt32(base+i*WORD_BYTES,value,true));
}
