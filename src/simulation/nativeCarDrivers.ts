/** CPopulation::FindSpecificDriverModelForCar_ToUse: some cars come with their own driver.
 * The Stretch has its chauffeur, the Taxi and Cabbie a cab driver, Mr Whoopee the ice-cream man, the Securicar a
 * guard, the Pizzaboy a pizza rider, the BMX its rider, and the Freeway one of two bikers on a third of the draws
 * each; every other car takes a civilian from the zone roster. */
/** CStreaming::GetDefaultCabDriverModel: two cab driver models per city (Los Santos, San Fierro, Las Venturas). */
export const CAB_DRIVER_MODELS=[['bmocd','wmycd1'],['sbmocd','swmocd'],['vbmocd','vwmycd']] as const;
export class SpecificDrivers {
 private cabIndex=0;
 constructor(private random:()=>number=Math.random,private cabModelRequested:(model:string)=>boolean=()=>false){}
 /** GetDefaultCabDriverModel keeps the last model while its streaming state is not NOT_LOADED. */
 cabDriver(level:number){
  const last=CAB_DRIVER_MODELS[Math.floor(this.cabIndex/2)][this.cabIndex%2];
  if(this.cabModelRequested(last)||level<1||level>3)return last;
  this.cabIndex=2*(level-1)+Math.floor(this.random()*2);
  return CAB_DRIVER_MODELS[Math.floor(this.cabIndex/2)][this.cabIndex%2];
 }

 /** The fixed driver for a vehicles.ide model name, or undefined when the car takes a civilian. */
 forCar(modelName:string|undefined,level:number):string|undefined{
  switch(modelName?.toLowerCase()){
   case 'stretch':return 'wmych';
   case 'taxi':case 'cabbie':return this.cabDriver(level);
   case 'mrwhoop':return 'wmoice';
   case 'securica':return 'wmysgrd';
   case 'pizzaboy':return 'wmypizz';
   case 'bmx':return 'wmybmx';
   case 'freeway':{const draw=Math.floor(this.random()*3);return draw===0?'bikera':draw===1?'bikerb':undefined;}
  }
  return undefined;
 }
 /** ProcessPossibleDriverModelsOfCar requests both Freeway riders without rolling for a seat. */
 modelsToRequest(modelName:string|undefined,level:number):readonly string[]{
  if(modelName?.toLowerCase()==='freeway')return ['bikera','bikerb'];
  const model=this.forCar(modelName,level);
  return model?[model]:[];
 }
}

/** AddPedInCar's model-specific overrides, shared by drivers and passengers. */
export function specialVehicleOccupant(modelId:number,defaults:{
 cityCop:()=>string|undefined;
 emergency:(kind:'medic'|'fireman')=>string|undefined;
 trainCivilian:()=>string|undefined;
}):string|undefined{
 switch(modelId){
  case 407:return defaults.emergency('fireman')??'male01';
  case 416:return defaults.emergency('medic')??'male01';
  case 427:return 'swat';
  case 430:case 497:case 596:case 597:case 598:case 599:return defaults.cityCop()??'male01';
  case 432:case 433:return 'army';
  case 490:return 'fbi';
  case 523:return 'lapdm1';
  case 570:return defaults.trainCivilian()??'male01';
 }
 return undefined;
}
