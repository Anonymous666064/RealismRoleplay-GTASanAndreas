import {expect,test} from 'vitest';
import {copBikeDriveByClip,pillionDriveByClip} from '../src/simulation/scriptDriveBy';

// CTaskSimpleGangDriveBy (iOS 0x1003b7830): headings are atan2(-x, y), so a positive turn is to the left.
test('the pillion leans to the quarter the target is in',()=>{
 expect(pillionDriveByClip(0,0)).toBe('pass_driveby_fwd');
 expect(pillionDriveByClip(0,Math.PI/2)).toBe('pass_driveby_lhs');
 expect(pillionDriveByClip(0,Math.PI)).toBe('pass_driveby_bwd');
 expect(pillionDriveByClip(0,-Math.PI/2)).toBe('pass_driveby_rhs');
 // The quarters meet an eighth either side of ahead, wrapping round.
 expect(pillionDriveByClip(3,3+Math.PI/4-.01)).toBe('pass_driveby_fwd');
 expect(pillionDriveByClip(3,3+Math.PI/4+.01)).toBe('pass_driveby_lhs');
 expect(pillionDriveByClip(-3,3)).toBe('pass_driveby_fwd');
 expect(pillionDriveByClip(3,3-Math.PI/2)).toBe('pass_driveby_rhs');
});

test('a police bike uses the dedicated driver pose in each firing quadrant',()=>{
 expect([0,Math.PI/2,Math.PI,-Math.PI/2].map(aim=>copBikeDriveByClip(0,aim)))
  .toEqual(['cop_dvby_ft','cop_dvby_l','cop_dvby_b','cop_dvby_r']);
});
