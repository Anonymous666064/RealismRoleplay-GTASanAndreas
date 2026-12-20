import {describe,expect,test} from 'vitest';
import {ScmClock} from '../src/engine/ScmGameState';

describe('CClock::OffsetClockByADay',()=>{
 test('a day forward carries over the month by the month table, and the weekday wraps',()=>{
  const c=new ScmClock();c.days=29;c.month=2;c.currentDay=7;
  c.offsetByADay(true);expect([c.days,c.month,c.currentDay]).toEqual([1,3,1]);
  c.days=31;c.month=12;c.offsetByADay(true);expect([c.days,c.month]).toEqual([1,1]);
 });
 test('a day back goes to the last day of the month before',()=>{
  const c=new ScmClock();c.days=1;c.month=3;c.currentDay=1;
  c.offsetByADay(false);expect([c.days,c.month,c.currentDay]).toEqual([29,2,7]);
  c.days=1;c.month=1;c.offsetByADay(false);expect([c.days,c.month]).toEqual([31,12]);
 });
});

describe('safehouse calendar',()=>{
 test('a preview crosses New Year exactly once and leaves both live clocks alone',()=>{
  const live=new ScmClock();
  Object.assign(live,{days:6,month:11,hours:14,minutes:19,seconds:47});
  live.store();
  Object.assign(live,{days:31,month:12,hours:21,minutes:54,seconds:15,currentDay:7});
  const calendar=live.previewCalendar(234,1);
  expect(live).toMatchObject({days:31,month:12,hours:21,seconds:15,currentDay:7,stored:{seconds:47}});
  expect(calendar).toEqual({days:1,month:1,stored:{days:6,month:11,hours:14,minutes:19}});
  const loaded=new ScmClock();
  loaded.resume(234,1,calendar);
  expect(loaded.follow(234,1)).toBe(0);
  expect(loaded).toMatchObject({days:1,month:1,hours:3,minutes:54,seconds:0,currentDay:1});
  loaded.restore();
  expect(loaded).toMatchObject({days:6,month:11,hours:14,minutes:19,seconds:0,currentDay:1});
 });
 test('the date advances on a daytime save without booking a midnight',()=>{
  const clock=new ScmClock();
  clock.month=2;clock.days=29;
  const before=clock.previewCalendar(18*60,4);
  clock.setGameClock(18,0,4,1300);
  expect(clock).toMatchObject({days:30,month:2});
  expect(before).toMatchObject({days:clock.days,month:clock.month});
  expect(clock.follow(18*60,4)).toBe(0);
 });
});

test('a long gap wraps the unsigned seconds numerator before division',()=>{
 const clock=new ScmClock();
 clock.update(80001000);
 expect([clock.minutes,clock.seconds]).toEqual([1,46280]);
});
