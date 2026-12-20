import {inArea} from '../engine/areaCode';

/** The vehicle classes all expose their model through car.root, including bikes and trains. */
interface VehicleCulling {
 inRenderRange?:boolean;
 visibleInScene?:boolean;
}
export interface VehicleVisibility extends VehicleCulling {
 car:{root:{visible:boolean}};
 areaCode?:number;
 scriptVisible?:boolean;
}

/** A physics update can change distance culling without overriding SET_CAR_VISIBLE. */
export function showVehicleForArea(vehicle:VehicleVisibility,area:number){
 vehicle.visibleInScene=vehicle.scriptVisible!==false&&inArea(vehicle.areaCode??0,area);
 vehicle.car.root.visible=vehicle.inRenderRange!==false&&vehicle.visibleInScene;
}

/** Distance changes during physics, before components and wake effects inspect the model. */
export function setVehicleRenderRange(vehicle:VehicleCulling&{root:{visible:boolean}},inRange:boolean){
 vehicle.inRenderRange=inRange;
 vehicle.root.visible=inRange&&vehicle.visibleInScene!==false;
}
