/** CEntity::IsInArea. Area 0 is outdoors, 13 is shared by every area. */
export const SHARED_AREA=13;
export const inArea=(entityArea:number,area:number)=>entityArea===area||entityArea===SHARED_AREA;
