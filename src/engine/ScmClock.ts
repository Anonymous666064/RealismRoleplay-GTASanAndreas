import {requireAsset} from '../assets/binary';

interface CalendarDate {days:number;month:number}
interface StoredTime extends CalendarDate {hours:number;minutes:number}
export interface SavedCalendar extends CalendarDate {stored?:StoredTime}

const inRange=(value:number,min:number,max:number)=>Number.isInteger(value)&&value>=min&&value<=max;
// SetGameClock uses 31-day months, even in February.
const validDate=(date:CalendarDate)=>inRange(date.days,1,31)&&inRange(date.month,1,12);

/** Missing or damaged optional clock fields must leave an older checkpoint playable. */
export function readSavedCalendar(value:unknown):SavedCalendar|undefined{
 if(!value||typeof value!=='object'||!validDate(value as CalendarDate))return;
 const {days,month,stored}=value as SavedCalendar;
 if(!stored||!validDate(stored)||!inRange(stored.hours,0,23)||!inRange(stored.minutes,0,59))
  return {days,month};
 return {days,month,stored:{days:stored.days,month:stored.month,hours:stored.hours,minutes:stored.minutes}};
}

/** CClock runs from the simulation in play. The standalone interpreter can also advance it via update. */
export class ScmClock {
 hours=12;minutes=0;seconds=0;days=1;month=1;currentDay=4;lastTick=0;msPerMinute=1000;
 stored?:StoredTime&{seconds:number};
 /** CClock::daysInMonth (0x8CCF24): February has 29 days every year. */
 private static readonly daysInMonth=[31,29,31,30,31,30,31,31,30,31,30,31];
 /** CClock::Initialise (0x52CD90). */
 initialise(msPerMinute:number,nowMs:number){
  requireAsset(Number.isInteger(msPerMinute)&&msPerMinute>0,'Invalid clock rate.');
  this.msPerMinute=msPerMinute;this.month=1;this.days=1;this.lastTick=nowMs>>>0;this.hours=12;this.minutes=0;this.seconds=0;this.stored=undefined;this.currentDay=4;
 }
 /** Preview the SetGameClock call made by PassTime without editing the live
  * script clock. A failed storage write must leave both clocks untouched. */
 previewCalendar(timeMinutes:number,weekDay:number):SavedCalendar{
  const next=new ScmClock();
  next.days=this.days;next.month=this.month;
  next.setGameClock(Math.trunc(timeMinutes/60),timeMinutes%60,weekDay,0);
  // SimpleVariablesSaveStructure persists the stored clock only to the minute.
  const stored=this.stored;
  return {days:next.days,month:next.month,stored:stored&&{
   days:stored.days,month:stored.month,hours:stored.hours,minutes:stored.minutes,
  }};
 }
 resume(timeMinutes:number,weekDay:number,calendar?:SavedCalendar){
  // Suppress follow's midnight logic. The save already counted the elapsed days.
  this.currentDay=weekDay;
  this.follow(timeMinutes,weekDay);
  if(calendar){
   this.days=calendar.days;this.month=calendar.month;
   this.stored=calendar.stored&&{...calendar.stored,seconds:0};
  }
 }
 /** CClock::SetGameClock (0x52D150). Day zero leaves the weekday alone. */
 setGameClock(hours:number,minutes:number,day:number,nowMs:number){
  this.lastTick=nowMs>>>0;this.hours=hours&255;this.minutes=minutes&255;
  if(day&255){this.currentDay=day&255;this.days=(this.days+1)&255;}
  this.seconds=0;this.normalise();
 }
 /** CClock::NormaliseGameClock (0x52CDE0). Uses 31-day carry, not the month table. */
 normalise(){
  if(this.seconds>=60){this.minutes=(this.minutes+Math.trunc(this.seconds/60))&255;this.seconds%=60;}
  if(this.minutes>=60){this.hours=(this.hours+Math.trunc(this.minutes/60))&255;this.minutes%=60;}
  if(this.hours>=24){this.days=(this.days+Math.trunc(this.hours/24))&255;this.hours%=24;}
  if(this.days>31){this.days=1;this.month=(this.month+1)&255;}
  if(this.month>12)this.month=1;
 }
 /** CClock::Update (0x52CF10) without cheats or the days-passed stat. */
 update(nowMs:number){
  nowMs=nowMs>>>0;
  if(this.msPerMinute<((nowMs-this.lastTick)>>>0)){
   this.minutes++;this.lastTick=(this.lastTick+this.msPerMinute)>>>0;
   if(this.minutes>=60){
    this.minutes=0;this.hours++;
    if(this.hours>=24){
     this.hours=0;this.days++;this.currentDay=this.currentDay===7?1:this.currentDay+1;
     if(this.days>=ScmClock.daysInMonth[this.month-1]){this.days=1;if(++this.month>12)this.month=1;}
    }
   }
  }
  this.seconds=Math.trunc((Math.imul(nowMs-this.lastTick,60)>>>0)/this.msPerMinute)&0xffff;
 }
 /** CClock::OffsetClockByADay (0x52D0B0): the day of the month and the weekday one on (or back), across the month and
  * year by the month table. */
 offsetByADay(forward:boolean){
  if(!forward){
   if(--this.days===0){if(--this.month===0)this.month=12;this.days=ScmClock.daysInMonth[this.month-1];}
   if(--this.currentDay===0)this.currentDay=7;
   return;
  }
  if(ScmClock.daysInMonth[this.month-1]<++this.days){if(++this.month>12)this.month=1;this.days=1;}
  if(++this.currentDay>7)this.currentDay=1;
 }
 /** CClock::GetGameClockMinutesUntil (0x52CEB0). */
 minutesUntil(hours:number,minutes:number){
  const now=this.hours*60+this.minutes;let then=hours*60+minutes;if(then<now)then+=24*60;return (then-now)&0xffff;
 }
 store(){this.stored={hours:this.hours,minutes:this.minutes,seconds:this.seconds,days:this.days,month:this.month};}
 /** One clock for the scripts and the world, as CClock is: the world's minutes of the day and weekday are the
  * clock's, a weekday change carrying the day and month as CClock::Update does at midnight. */
 follow(totalMinutes:number,weekDay:number){
  let passed=0;
  if(weekDay!==this.currentDay){this.currentDay=weekDay;this.days++;passed=1;if(this.days>=ScmClock.daysInMonth[this.month-1]){this.days=1;if(++this.month>12)this.month=1;}}
  const whole=Math.floor(totalMinutes);this.hours=Math.floor(whole/60)%24;this.minutes=whole%60;this.seconds=Math.floor((totalMinutes-whole)*60);
  // CClock::Update's midnight: STAT_DAYS_PASSED_IN_GAME up one, which the caller books (SetGameClock's own day is not it).
  return passed;
 }
 /** CClock::RestoreClock (0x52D070): copies the stored statics, which are zero until STORE_CLOCK. */
 restore(){Object.assign(this,this.stored??{hours:0,minutes:0,seconds:0,days:0,month:0});}
}
