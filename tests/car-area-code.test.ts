import {expect,test} from 'vitest';
import {setVehicleRenderRange,showVehicleForArea} from '../src/simulation/vehicleVisibility';

test('script visibility, distance and area independently control the vehicle model',()=>{
 const root={visible:true};
 const vehicle={root,car:{root},areaCode:0,scriptVisible:true,inRenderRange:true};
 const show=(area:number)=>{showVehicleForArea(vehicle,area);return vehicle.car.root.visible;};
 expect(show(0)).toBe(true);expect(show(3)).toBe(false);
 vehicle.areaCode=3;
 expect(show(0)).toBe(false);expect(show(3)).toBe(true);
 vehicle.scriptVisible=false;expect(show(3)).toBe(false);
 setVehicleRenderRange(vehicle,false);setVehicleRenderRange(vehicle,true);expect(root.visible).toBe(false);
 vehicle.areaCode=13;expect(show(0)).toBe(false);
 vehicle.scriptVisible=true;
 expect(show(0)).toBe(true);expect(show(3)).toBe(true);
 setVehicleRenderRange(vehicle,false);expect(root.visible).toBe(false);expect(show(3)).toBe(false);
 setVehicleRenderRange(vehicle,true);expect(root.visible).toBe(true);expect(show(3)).toBe(true);
});
