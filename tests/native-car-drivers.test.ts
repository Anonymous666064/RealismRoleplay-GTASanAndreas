import {expect,test} from 'vitest';
import {SpecificDrivers,CAB_DRIVER_MODELS} from '../src/simulation/nativeCarDrivers';

test('special cars take their own driver and the Freeway a biker on a third of the draws each',()=>{
 const drivers=new SpecificDrivers(()=>0.5);
 expect(drivers.forCar('stretch',1)).toBe('wmych');
 expect(drivers.forCar('MRWHOOP',1)).toBe('wmoice');
 expect(drivers.forCar('securica',1)).toBe('wmysgrd');
 expect(drivers.forCar('pizzaboy',1)).toBe('wmypizz');
 expect(drivers.forCar('bmx',1)).toBe('wmybmx');
 expect(drivers.forCar('greenwoo',1)).toBeUndefined();
 expect(drivers.forCar(undefined,1)).toBeUndefined();
 expect(new SpecificDrivers(()=>0.1).forCar('freeway',1)).toBe('bikera');
 expect(new SpecificDrivers(()=>0.4).forCar('freeway',1)).toBe('bikerb');
 expect(new SpecificDrivers(()=>0.9).forCar('freeway',1)).toBeUndefined();
});
test('cab drivers are kept across regions while requested, and can redraw in the same city on eviction',()=>{
 const rolls=[.9,.1,.9];
 const requested=new Set<string>();
 const drivers=new SpecificDrivers(()=>rolls.shift()!,model=>requested.has(model));
 expect(drivers.forCar('taxi',1)).toBe(CAB_DRIVER_MODELS[0][1]);
 requested.add(CAB_DRIVER_MODELS[0][1]);
 expect(drivers.forCar('cabbie',2)).toBe(CAB_DRIVER_MODELS[0][1]);
 expect(rolls).toHaveLength(2);
 requested.clear();
 expect(drivers.forCar('taxi',0)).toBe(CAB_DRIVER_MODELS[0][1]);
 expect(drivers.forCar('taxi',2)).toBe(CAB_DRIVER_MODELS[1][0]);
 expect(drivers.forCar('taxi',2)).toBe(CAB_DRIVER_MODELS[1][1]);
 expect(new SpecificDrivers(()=>0.9).forCar('cabbie',0)).toBe(CAB_DRIVER_MODELS[0][0]);
});
