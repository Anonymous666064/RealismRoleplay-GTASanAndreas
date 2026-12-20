/* The iOS HUD draws the vehicle title before the camera overlay (0x1002b1cc8). The area title (0x1002b173c) is
 * drawn afterward while the vehicle title is idle. Both titles fade in over 1 s and start to fade out 3 s after
 * appearing. The camera fade can hold or restart the area title's fade. Times are milliseconds. */

export const NAME_DONT_SHOW=0,NAME_SHOW=1,NAME_FADE_IN=2,NAME_FADE_OUT=3,NAME_SWITCH=4;
interface NameSlot {state:number;nameTimer:number;fadeTimer:number;toPrint?:string;last?:string}
const slot=():NameSlot=>({state:NAME_DONT_SHOW,nameTimer:0,fadeTimer:0});
const fadeAlpha=(ms:number)=>Math.trunc(Math.fround(Math.fround(ms/1000)*255));
export interface DrawnName {text:string;alpha:number;/** CHud::DrawAreaName's gang colour while gang wars are active, else the light blue. */colour?:readonly [number,number,number]}
export interface NativeHudNameFrame {
 message?:boolean;bigMessage?:boolean;
 /** These switches suspend the corresponding native draw routine and its timers. */
 areaNameOff?:boolean;vehicleNameOff?:boolean;
 /** A new title can start with the HUD enabled and the player on the map, or during an entry-exit transition. */
 areaNameCanStart?:boolean;
 /** GetScreenFadeStatus reports full coverage even after GetFading becomes false. */
 cameraFade?:'moving'|'covered';
}

export class NativeHudNames {
 readonly zone=slot();readonly vehicle=slot();
 private zoneName?:string;private vehicleName?:string;
 /** CHud::SetZoneName: without `immediately`, only taken while no zone name is showing. */
 setZoneName(name:string|undefined,immediately=false){if(immediately||this.zone.state===NAME_DONT_SHOW)this.zoneName=name;}
 /** CCurrentVehicle::Display: the player's vehicle name, or undefined on foot. */
 setVehicleName(name:string|undefined){this.vehicleName=name;}
 /** CHud::Draw runs the vehicle pass before DrawAfterFade checks its state (iOS 0x1002b3bb8). */
 update(dtMs:number,o:NativeHudNameFrame={}):{zone?:DrawnName;vehicle?:DrawnName}{
  const vehicle=o.vehicleNameOff?undefined:this.drawVehicleName(dtMs,!!o.message);
  const zone=o.areaNameOff||this.vehicle.state!==NAME_DONT_SHOW?undefined:this.drawAreaName(dtMs,o);
  return {zone,vehicle};
 }
 /** CHud::DrawBustedWastedMessage's first frame: both names go at once. */
 /** DrawMissionTitle's first frame: m_ZoneState = NAME_DONT_SHOW and m_ZoneFadeTimer = 0. */
 hideZoneName(){this.zone.state=NAME_DONT_SHOW;this.zone.fadeTimer=0;}
 clearForBigMessage(){if(this.vehicle.state)this.vehicle.state=NAME_DONT_SHOW;if(this.zone.state)this.zone.state=NAME_DONT_SHOW;}
 private drawAreaName(dt:number,o:NativeHudNameFrame):DrawnName|undefined{
  const z=this.zone;if(!this.zoneName)return undefined;
  if(this.zoneName!==z.last){
   switch(z.state){
    case NAME_DONT_SHOW:
     if(o.areaNameCanStart===false)break;
     z.state=NAME_FADE_IN;z.nameTimer=0;z.fadeTimer=0;z.toPrint=this.zoneName;
     break;
    case NAME_SHOW:case NAME_FADE_IN:case NAME_FADE_OUT:z.state=NAME_SWITCH;z.nameTimer=0;break;
    case NAME_SWITCH:z.nameTimer=0;break;
   }
   z.last=this.zoneName;
  }
  if(!z.state)return undefined;
  let alpha=255;
  switch(z.state){
   case NAME_SHOW:z.fadeTimer=1000;if(z.nameTimer>3000){z.state=NAME_FADE_OUT;z.fadeTimer=1000;}break;
   case NAME_FADE_IN:
    if(o.cameraFade==='covered'){z.state=NAME_FADE_OUT;z.fadeTimer=1000;break;}
    if(o.cameraFade!=='moving')z.fadeTimer+=dt;
    if(z.fadeTimer>1000){z.fadeTimer=1000;z.state=NAME_SHOW;}
    alpha=fadeAlpha(z.fadeTimer);break;
   case NAME_FADE_OUT:
    if(o.cameraFade==='covered'){z.fadeTimer=1000;break;}
    if(o.cameraFade!=='moving')z.fadeTimer-=dt;
    if(z.fadeTimer<0){z.fadeTimer=0;z.state=NAME_DONT_SHOW;}
    alpha=fadeAlpha(z.fadeTimer);break;
   case NAME_SWITCH:z.fadeTimer-=dt;if(z.fadeTimer<0){z.fadeTimer=0;z.state=NAME_FADE_IN;z.toPrint=z.last;}alpha=fadeAlpha(z.fadeTimer);break;
  }
  if(o.message||o.bigMessage){z.state=NAME_FADE_OUT;return undefined;}
  z.nameTimer+=dt;
  return z.toPrint&&alpha>0?{text:z.toPrint,alpha}:undefined;
 }
 private drawVehicleName(dt:number,message:boolean):DrawnName|undefined{
  const v=this.vehicle;
  if(!this.vehicleName){v.state=NAME_DONT_SHOW;v.nameTimer=0;v.fadeTimer=0;v.last=undefined;return undefined;}
  if(this.vehicleName!==v.last){
   switch(v.state){
    case NAME_DONT_SHOW:
     v.state=NAME_FADE_IN;v.nameTimer=0;v.fadeTimer=0;v.toPrint=this.vehicleName;
     if(this.zone.state===NAME_SHOW||this.zone.state===NAME_FADE_IN)this.zone.state=NAME_FADE_OUT;
     break;
    case NAME_SHOW:case NAME_FADE_IN:case NAME_FADE_OUT:case NAME_SWITCH:v.state=NAME_SWITCH;v.nameTimer=0;break;
   }
   v.last=this.vehicleName;
  }
  if(!v.state)return undefined;
  let alpha=0;
  switch(v.state){
   case NAME_SHOW:if(v.nameTimer>3000){v.state=NAME_FADE_OUT;v.fadeTimer=1000;}alpha=255;break;
   case NAME_FADE_IN:v.fadeTimer+=dt;if(v.fadeTimer>1000){v.fadeTimer=1000;v.state=NAME_SHOW;}alpha=fadeAlpha(v.fadeTimer);break;
   case NAME_FADE_OUT:v.fadeTimer-=dt;if(v.fadeTimer<0){v.state=NAME_DONT_SHOW;v.fadeTimer=0;}alpha=fadeAlpha(v.fadeTimer);break;
   case NAME_SWITCH:v.fadeTimer-=dt;if(v.fadeTimer<0){v.nameTimer=0;v.state=NAME_FADE_IN;v.fadeTimer=0;v.toPrint=v.last;}alpha=fadeAlpha(v.fadeTimer);break;
  }
  if(message)return undefined;
  v.nameTimer+=dt;
  return v.toPrint&&alpha>0?{text:v.toPrint,alpha}:undefined;
 }
}
