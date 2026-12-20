import { expect, test } from 'vitest';
import { readFile } from 'node:fs/promises';
import { readIfp } from '../src/assets/ifp';

async function clips(path: string) {
  const pack = readIfp(new Uint8Array(await readFile(path)));
  return pack.animations.map(c => c.name);
}

test('gang drive-by poses ship in the verified archive', async () => {
  const names = await clips('public/play/world/files/animations/drivebys.ifp');
  expect(names.map(n => n.toLowerCase()).sort()).toEqual(
    ['gang_drivebylhs', 'gang_drivebylhs_bwd', 'gang_drivebylhs_fwd', 'gang_drivebyrhs', 'gang_drivebyrhs_bwd', 'gang_drivebyrhs_fwd', 'gang_drivebytop_lhs', 'gang_drivebytop_rhs'].sort(),
  );
});

test('player drive-by poses ship in the verified archive', async () => {
  const names = await clips('public/play/world/files/animations/player_dvbys.ifp');
  expect(names).toHaveLength(4);
  expect(names.map(n => n.toLowerCase()).sort()).toEqual(
    ['plyr_drivebybwd', 'plyr_drivebyfwd', 'plyr_drivebylhs', 'plyr_drivebyrhs'].sort(),
  );
});

test('the passenger enters once, waits, plays the action segment and settles back into the hold',async()=>{
 const {stepPassengerPose}=await import('../src/simulation/scriptDriveBy');
 for(const hz of [20,30,60,120]){
  const dt=1/hz;
  let time=0;
  for(let n=0;n<hz*3;n++){
   time=stepPassengerPose(time,dt,false);
   expect(time).toBeCloseTo(Math.min(.2667,(n+1)/hz),5);
  }
  time=stepPassengerPose(time,dt,true);
  expect(time).toBe(.3);
  for(let i=1;i<=hz;i++){
   time=stepPassengerPose(time,dt,false);
   const sample=.3+i/hz;
   expect(time).toBeCloseTo(sample<.4333?sample:.2667,5);
  }
 }
});
