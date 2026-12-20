export interface PedVitals {health:number;armour:number}
/** CCopPed constructor (PC 0x5DDC60): the ambient SWAT/FBI/army cop types have armour separate from CPed's 100 HP.
 * These are the models selected by the browser's matching native cop-type rosters. */
export function copArmour(model:string){const name=model.toLowerCase();return name==='swat'?50:name==='fbi'||name==='army'?100:0;}
export function copHealth(_model:string){return 100;}

/** CCopPed::CCopPed sets gun skill and burst cadence independently. A script
 * changing accuracy must not change the officer's rate of fire. */
const city={accuracy:60,rate:30,nightstick:true} as const;
const swat={accuracy:68,rate:70,nightstick:false} as const;
const fbi={accuracy:76,rate:60,nightstick:false} as const;
const army={accuracy:84,rate:80,nightstick:false} as const;
export function copGunProfile(model:string){
 switch(model.toLowerCase()){
  case 'swat':return swat;
  case 'fbi':return fbi;
  case 'army':return army;
  default:return city;
 }
}
