/** CDarkel's vehicle and occupant registrations are independent: a no-explosion cutscene wreck only counts occupants. */
export const vehicleDestroyed:{report?:(kind:'road'|'boat'|'aircraft',vehicle:{modelId:number},countVehicle?:boolean)=>void}={};
