import {nativePickupCoordinate} from './nativePickupPosition';

/** ePickupType. */
export const PICKUP_TYPE={none:0,inShop:1,onStreet:2,once:3,onceTimeout:4,onceTimeoutSlow:5,collectable1:6,money:8,onStreetSlow:15,assetRevenue:16,propertyLocked:17,propertyForSale:18,moneyDoesntDisappear:19,snapshot:20,onceForMission:22} as const;
/** CPickups::RemoveUnnecessaryPickups excludes permanent money, mission items and the slow timeout type. */
export const clearedByArea=(type:number)=>type===PICKUP_TYPE.onceTimeout||type===PICKUP_TYPE.money;
export type PickupCategory='weapon'|'health'|'armour'|'bribe'|'info'|'save'|'snapshot'|'horseshoe'|'oyster'|'propertyLocked'|'propertyForSale'|'revenue'|'keycard'|'briefcase'|'clothes'|'adrenaline'|'money'|'jetpack'|'other';
export interface ScmPickup {
 /** Stable save key: model and rounded source position (kept across native storage corrections). */
 id:string;command:string;section:string;offset:number;
 modelId:number;model:string;dictionary:string;type:number;category:PickupCategory;
 /** Explicit CREATE_PICKUP_WITH_AMMO count, or 0 for AmmoForWeapon_OnStreet. */
 ammo:number;price?:number;text?:string;revenueLimit?:number;revenueRate?:number;
 position:[number,number,number];
}
/** The jetpack is listed in the weapon IDE, but GivePlayerGoodiesWithPickUpMI gives it a movement task. */
export function pickupCategory(definition:{section:string;model:string}):PickupCategory{
 const model=definition.model.toLowerCase();
 if(model==='jetpack')return 'jetpack';
 return definition.section==='weap'?'weapon':CATEGORY[model]??'other';
}
/** A sale and its locked pickup share a site across sessions. BUYPRO1 addresses the doors by XY. */
export const propertyKey=(x:number,y:number)=>`${nativePickupCoordinate(x)*8},${nativePickupCoordinate(y)*8}`;
/** Revenue survives regenerated pickup handles. Use the coordinates stored by the pickup pool. */
export const assetRevenueKey=(position:readonly [number,number,number])=>
 position.map(value=>nativePickupCoordinate(value)*8).join(',');
/** CPickups::aPickUps holds 620 slots. */
export const PICKUP_SLOTS=620;
const CATEGORY:Record<string,PickupCategory>={health:'health',bodyarmour:'armour',bribe:'bribe',info:'info',pickupsave:'save',camerapickup:'snapshot',cj_horse_shoe:'horseshoe',cj_oyster:'oyster',property_locked:'propertyLocked',property_fsale:'propertyForSale',bigdollar:'revenue',keycard:'keycard',briefcase:'briefcase',clothesp:'clothes',adrenaline:'adrenaline',money:'money'};

/** CPopulation::PopulateInterior treats heights of 900 and above as interior space. */
export const INTERIOR_HEIGHT=900;
