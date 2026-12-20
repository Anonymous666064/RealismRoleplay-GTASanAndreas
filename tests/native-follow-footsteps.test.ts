import {expect,test} from 'vitest';
import {NativeFollowFootsteps} from '../src/simulation/nativeFollowFootsteps';

const at=(x:number,z:number,y=0)=>({x,y,z});

test('a follower takes the last visible corner before cutting toward an occluded leader',()=>{
 const follow=new NativeFollowFootsteps();
 const start=at(0,0),corner=at(3,0),leader=at(3,4);
 expect(follow.update(.01,start,corner,()=>true)?.point).toEqual(corner);
 expect(follow.update(.51,at(1,0),leader,()=>false)).toEqual({point:corner,run:true,seek:true});
 expect(follow.update(.01,corner,leader,()=>false)).toEqual({point:leader,run:true,seek:true});
});

test('a follower remembers the newest waypoint between line-of-sight checks',()=>{
 const follow=new NativeFollowFootsteps(),from=at(0,0),corner=at(3,0);
 follow.update(.01,from,at(2,0),()=>true);
 expect(follow.update(.4,from,corner,()=>true)?.point).toEqual(corner);
 expect(follow.update(.11,from,at(3,2),()=>false)?.point).toEqual(corner);
});

test('a follower does not stop within the horizontal radius when the leader is on another floor',()=>{
 const follow=new NativeFollowFootsteps();
 const from=at(0,0),leader=at(0,0,4);
 expect(follow.update(.01,from,leader,()=>false)).toEqual({point:leader,run:true,seek:true});
 expect(follow.update(.51,at(0,0,3),leader,()=>true)).toBeUndefined();
});

test('a restarted task seeks around obstacles before it has any footsteps to follow',()=>{
 const follow=new NativeFollowFootsteps(),from=at(0,0),leader=at(5,0);
 expect(follow.update(.01,from,leader,()=>false)).toEqual({point:leader,run:true,seek:true});
 expect(follow.update(.1,at(0,1),leader,()=>false)?.seek).toBe(true);
 expect(follow.update(.51,at(4,0),leader,()=>true)).toBeUndefined();
});

test('an occluded follower finishes approaching its waypoint inside the visible stand-still radius',()=>{
 const follow=new NativeFollowFootsteps(),corner=at(2,0);
 follow.update(.01,at(0,0),corner,()=>true);
 expect(follow.update(.51,at(1,0),corner,()=>false)?.point).toEqual(corner);
 expect(follow.update(.01,corner,corner,()=>false)).toBeUndefined();
});

test('an occluded follower seeks around a blocked waypoint',()=>{
 const follow=new NativeFollowFootsteps(),corner=at(2,0),from=at(0,0);
 follow.update(.01,from,corner,()=>true);
 expect(follow.update(.51,at(1,0),at(4,2),()=>false)).toMatchObject({point:corner,seek:true});
});
