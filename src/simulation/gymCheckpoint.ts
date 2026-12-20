/** INITIL2 at 274875–274903 initializes two date pairs to -1 and training to zero.
 * The four gym machine scripts share these fields. Keep the script's last check
 * distinct from both the date it hit the limit and the current game calendar. */
const LAST_CHECK=21380,LIMIT_REACHED=21388,TRAINING=21396;
interface GymDate {day:number;month:number}
export interface GymCheckpoint {checked:GymDate;limited:GymDate;training:number}

function validDate(date:GymDate){
 return !!date&&((date.day===-1&&date.month===-1)||
  (Number.isInteger(date.day)&&date.day>=1&&date.day<=31&&Number.isInteger(date.month)&&date.month>=1&&date.month<=12));
}

export function readGymCheckpoint(input:unknown):GymCheckpoint|undefined{
 if(!input||typeof input!=='object')return;
 const {checked,limited,training}=input as GymCheckpoint;
 if(!validDate(checked)||!validDate(limited)||!Number.isFinite(training)||training<0||!Number.isFinite(Math.fround(training)))return;
 if(checked.day===-1&&limited.day===-1&&training===0)return;
 return {checked:{day:checked.day,month:checked.month},limited:{day:limited.day,month:limited.month},training:Math.fround(training)};
}

export function captureGymCheckpoint(globals:DataView){
 if(globals.byteLength<TRAINING+4)return;
 const date=(at:number)=>({day:globals.getInt32(at,true),month:globals.getInt32(at+4,true)});
 return readGymCheckpoint({checked:date(LAST_CHECK),limited:date(LIMIT_REACHED),training:globals.getFloat32(TRAINING,true)});
}

export function restoreGymCheckpoint(globals:DataView,saved:GymCheckpoint){
 if(globals.byteLength<TRAINING+4)return;
 const put=(at:number,date:GymDate)=>{
  globals.setInt32(at,date.day,true);
  globals.setInt32(at+4,date.month,true);
 };
 put(LAST_CHECK,saved.checked);
 put(LIMIT_REACHED,saved.limited);
 globals.setFloat32(TRAINING,saved.training,true);
}
