import {expect,test,vi} from 'vitest';
import {pedTypeAtLeastDealer,playerKilledADealer,updateDealerStrengths} from '../src/simulation/nativePopCycleEvents';
test('a player kill of a dealer (or any type from dealer up) reduces the current population zone strength',()=>{
 expect(pedTypeAtLeastDealer('DEALER')).toBe(true);expect(pedTypeAtLeastDealer('BUM')).toBe(true);expect(pedTypeAtLeastDealer('MISSION3')).toBe(true);
 expect(pedTypeAtLeastDealer('CIVMALE')).toBe(false);expect(pedTypeAtLeastDealer('GANG1')).toBe(false);expect(pedTypeAtLeastDealer(undefined)).toBe(false);
 const info={dealerStrength:2};
 expect(playerKilledADealer(info)).toBe(1);
 expect(playerKilledADealer(info)).toBe(0);
 expect(playerKilledADealer(info)).toBe(0);
 expect(playerKilledADealer(undefined)).toBeUndefined();
});

test('dealer recovery uses a raw zero draw only in eligible turf and skips the minute boundary',()=>{
 const infos=[
  {dealerStrength:0,gangStrength:[11,0,0]},
  {dealerStrength:14,gangStrength:[0,0,11]},
  {dealerStrength:3,gangStrength:[0,11,0]},
  {dealerStrength:15,gangStrength:[11,0,0]},
  {dealerStrength:1,gangStrength:[10,0,0,99]},
 ];
 const random=vi.fn(()=>0);
 updateDealerStrengths(infos,true,true,60000,59999,random);
 updateDealerStrengths(infos,true,false,60001,60000,random);
 updateDealerStrengths(infos,false,true,60001,60000,random);
 expect(random).not.toHaveBeenCalled();
 random.mockReturnValueOnce(1/0x8000);
 updateDealerStrengths(infos,true,true,60001,60000,random);
 expect(random).toHaveBeenCalledTimes(3);
 expect(infos.map(x=>x.dealerStrength)).toEqual([0,15,4,15,1]);
});
