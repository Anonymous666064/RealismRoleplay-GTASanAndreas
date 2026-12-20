import {requireAsset} from './binary';
import {readVehicleAnimGroups} from './vehicleAnimGroups';
import {chooseVehicleColors,carColorVariationCount,carColorVariationIndices} from './carColors';
import {prepareHandling} from '../simulation/nativeHandling';
import {resolveCarWheelFrames} from './carWheelFrames';
import {prepareCarModel} from './prepareCarModel';
import type {openStaticWorldVehicles} from './staticWorldVehicles';
import type {WorldCarGenerator} from './worldCarGenerators';
import type {NativeCarAssets} from '../simulation/installNativeCar';
/** Explicit tVehicleType IDs for ordinary cars referenced by the original IPLs.
 * Includes GREENWOO/WASHING file-name aliases; never subtract a model-ID base. */
export const FIXED_CAR_HANDLING_IDS:Readonly<Record<string,number>>={
 AMBULAN:16,
 BAGGAGE:63,
 BANDITO:125,
 BARRACKS:30,
 BFINJECT:23,
 BLOODRA:75,
 BOBCAT:21,
 BUFFALO:2,
 BULLET:101,
 CADRONA:88,
 CAMPER:62,
 CEMENT:85,
 CLOVER:102,
 COACH:34,
 DOZER:64,
 ELEGANT:78,
 ENFORCER:25,
 FBIRANCH:66,
 FBITRUCK:89,
 FLASH:122,
 FORKLIFT:91,
 GLENDALE:52,
 GOLFCART:49,
 GREENWOO:68,
 HOTDOG:143,
 HOTRING:69,
 JESTER:117,
 LINERUN:3,
 MAJESTIC:83,
 MOWER:129,
 MRWHOOP:22,
 NEWSVAN:137,
 PACKER:40,
 PATRIOT:54,
 PEREN:4,
 PETROL:80,
 POLICE_LA:148,
 POLICE_SF:147,
 POLICE_VG:149,
 POLRANGER:150,
 RANCHER:65,
 RDTRAIN:81,
 RHINO:29,
 ROMERO:39,
 SADLER:103,
 SANDKING:70,
 SECURICA:26,
 STRETCH:9,
 SUPERGT:77,
 SWATVAN:152,
 SWEEPER:131,
 TAMPA:108,
 TOWTRUCK:86,
 TRACTOR:92,
 TRASH:8,
 TUG:138,
 UTILITY:111,
 WALTON:58,
 WASHING:20,
 ZR350:57
};
/** The native handling-table id (tVehicleType) of a handling line: the explicit table above where it has an entry,
 * otherwise the line's position in handling.cfg, which is the enum's order for every other car (POLICE_LA and
 * POLICE_SF are the two the file lists the other way round). */
export function handlingIdOf(catalog:Pick<Awaited<ReturnType<typeof openStaticWorldVehicles>>,'handling'>,handlingName:string){
 const fixed=FIXED_CAR_HANDLING_IDS[handlingName];if(fixed!==undefined)return fixed;
 const index=catalog.handling.records.findIndex(r=>r.name.toUpperCase()===handlingName.toUpperCase());
 return index>=0?index:undefined;
}
/** Whether a vehicles.ide record is an ordinary car the fleet can build: a car with a handling line. */
export function isBuildableCar(catalog:Pick<Awaited<ReturnType<typeof openStaticWorldVehicles>>,'handling'>,vehicle:{type:string;handling:string;id?:number}|undefined){
 // The Vortex (539) is a plane-typed CPlane that drives as an automobile on its suspension lines (hover ratios).
 return !!vehicle&&(vehicle.type==='car'||vehicle.id===539)&&handlingIdOf(catalog,vehicle.handling)!==undefined;
}
export async function loadFixedWorldCar(catalog:Awaited<ReturnType<typeof openStaticWorldVehicles>>,generator:Pick<WorldCarGenerator,'modelId'|'primaryColor'|'secondaryColor'>&{plateRegion?:number;raining?:boolean;playerColours?:{model:string;indices:readonly number[]}}):Promise<NativeCarAssets>{
 const asset=await catalog.load(generator.modelId,{plateRegion:generator.plateRegion}),id=handlingIdOf(catalog,asset.vehicle.handling);
 // A monster truck (Monster, Dumper, Dune) is a CAutomobile whose own suspension routines are not reversed; it is built
 // as a car on its handling line.
 // A trailer is a CTrailer, a CAutomobile with support legs (nativeTrailerSupport): a script makes one as a car.
 requireAsset((asset.vehicle.type==='car'||asset.vehicle.type==='mtruck'||asset.vehicle.type==='trailer'||asset.vehicle.id===539)&&id!==undefined,'Generator does not resolve to a supported ordinary car.');
 requireAsset(!asset.vehicle.issues.length&&!asset.handling.issues.length&&!asset.missingTextures.length&&asset.collision,'Unresolved native car resources.');
 const wheelFrames=resolveCarWheelFrames(asset.model);prepareCarModel(asset.model,wheelFrames);
 // CVehicleModelInfo::ChooseVehicleColour: the model's rotation picks the variation, re-rolled once when it would
 // match the player's own vehicle of the same model.
 const variationCount=carColorVariationCount(catalog.colors,asset.vehicle.model);
 const player=generator.playerColours;
 const variation=catalog.colourRotation.choose(asset.vehicle.model,variationCount,{matchesPlayer:v=>{
  if(!player||player.model.toLowerCase()!==asset.vehicle.model.toLowerCase())return false;
  const indices=carColorVariationIndices(catalog.colors,asset.vehicle.model,v);
  return !!indices&&indices.every((index,slot)=>index===player.indices[slot]);
 }});
 const chosen=chooseVehicleColors(catalog.colors,asset.vehicle.model,variationCount?variation:0);
 const colors=chosen.colors.map(rgb=>[...rgb]) as [[number,number,number],[number,number,number],[number,number,number],[number,number,number]];
 if(generator.primaryColor!==-1&&generator.secondaryColor!==-1)for(const [slot,index] of [generator.primaryColor,generator.secondaryColor].entries()){
  const rgb=catalog.colors.palette[index]?.rgb;requireAsset(rgb,`Unresolved generator paint index ${index}.`);colors[slot]=[...rgb!];
 }
 const lightTexture=asset.textures.find(t=>t.name.toLowerCase()==='vehiclelights128');
 // The small RC cars, Vortex and some trailers (PETROTR, UTILTR1) have no vehiclelights128 in their native materials.
 requireAsset((lightTexture)||[441,539,564,594].includes(asset.vehicle.id)||asset.vehicle.type==='trailer','Native car light texture is missing.');
 const handling=prepareHandling(asset.handling,id);
 return {vehicle:asset.vehicle,handling,model:asset.model,collision:asset.collision!,textures:catalog.lightsOnTexture&&lightTexture?[...asset.textures,catalog.lightsOnTexture]:asset.textures,lightsOnTexture:lightTexture?catalog.lightsOnTexture:undefined,wheelFrames,colors,colourIndices:chosen.indices,colourVariation:variationCount?variation:0,lightTexture,plate:asset.plate,raining:generator.raining,animGroup:readVehicleAnimGroups(catalog.handling.supplements).get(handling.values.animationGroup),flyingHandling:asset.vehicle.id===539?asset.flyingHandling:undefined};
}
