import {expect,test} from 'vitest';
import {readFileSync} from 'node:fs';
import {BLIP_CHAR,BLIP_COORD,BLIP_CONTACT_POINT,BLIP_DISPLAY_BOTH} from '../src/engine/ScmRadar';
import {PLAYER_PED_HANDLE,ScmMission,type ScmMissionWorld} from '../src/simulation/ScmMission';
import {EntryExitManager} from '../src/world/nativeEntryExits';

test('outdoor radar uses the entrance, retains indoor objectives and hides only mission contacts',()=>{
 const doors=new EntryExitManager([
  {position:[10,20,5],angle:0,size:[2,1],exit:[100,100,1000],exitAngle:90,area:3,flags:0,name:'A',skyColor:0,pedCount:0,timeOn:0,timeOff:24},
  {position:[0,0,0],angle:0,size:[2,1],exit:[0,0,0],exitAngle:0,area:0,flags:0,name:'B',skyColor:0,pedCount:0,timeOn:0,timeOff:24},
 ]);
 const script=new Uint8Array(readFileSync('public/play/world/files/scripts/main.scm'));
 const player={x:0,y:0,z:5};
 const m=new ScmMission(script,{infoLabels:['TEST'],navigation:[],map:[]},{
  playerPed:()=>({position:player}),
  entryExitRadarPosition:doors.radarPosition.bind(doors),
 } as ScmMissionWorld);
 const r=m.runtime,game=r.game,radar=game.radar;
 const raw={x:101,y:102,z:1001};
 const objective=radar.setCoordBlip(BLIP_COORD,raw,BLIP_DISPLAY_BOTH);
 radar.setEntryExit(objective,0);
 radar.setCoordBlip(BLIP_CONTACT_POINT,{x:2,y:3,z:4},BLIP_DISPLAY_BOTH);
 game.onAMissionFlag=409*4;
 const globals=new DataView(r.scriptSpace.buffer,r.scriptSpace.byteOffset,r.scriptSpace.byteLength);
 globals.setInt32(game.onAMissionFlag,0,true);
 expect(m.radarBlips()).toHaveLength(2);
 globals.setInt32(game.onAMissionFlag,1,true);
 expect(m.radarBlips()).toMatchObject([{x:11,z:-22,dz:1}]);
 game.currentArea=3;Object.assign(player,{x:100,y:100,z:1000});
 expect(m.radarBlips()).toMatchObject([{x:101,z:-102,dz:1}]);
 // The map converts the objective and the player, but the local radar stays indoors.
 expect(m.radarBlips({x:-90,y:-80,z:-995})).toMatchObject([
  {x:101,z:-102,dz:1,street:{x:11,z:-22,dz:1}},
 ]);
 expect(m.radarBlips()).toMatchObject([{x:101,z:-102,dz:1}]);
 game.currentArea=0;Object.assign(player,{x:0,y:0,z:5});
 expect(m.radarBlips()).toMatchObject([{x:11,z:-22,dz:1}]);
 expect(radar.traces[radar.index(objective)].position).toEqual(raw);
 expect(doors.radarPosition(1,raw)).toEqual(raw);
 expect(doors.radarPosition(99,raw)).toEqual(raw);
 doors.pool[1].link=doors.pool[0];
 expect(doors.radarPosition(1,raw)).toEqual({x:1,y:2,z:1});
 globals.setInt32(game.onAMissionFlag,0,true);
 expect(m.radarBlips()).toHaveLength(2);
});

test('only a friendly entity receives the companion radar treatment',()=>{
 const script=new Uint8Array(readFileSync('public/play/world/files/scripts/main.scm'));
 const position={x:20,y:10,z:5};
 const m=new ScmMission(script,{infoLabels:['TEST'],navigation:[],map:[]},{
  playerPed:()=>({position}),
 } as ScmMissionWorld);
 const radar=m.runtime.game.radar;
 const ped=radar.setEntityBlip(BLIP_CHAR,PLAYER_PED_HANDLE,BLIP_DISPLAY_BOTH);
 const point=radar.setCoordBlip(BLIP_COORD,position,BLIP_DISPLAY_BOTH);
 radar.setFriendly(ped,true);
 radar.setFriendly(point,true);
 expect(m.radarBlips().map(b=>b.friendly)).toEqual([true,false]);
 radar.setFriendly(ped,false);
 expect(m.radarBlips().map(b=>b.friendly)).toEqual([false,false]);
});
