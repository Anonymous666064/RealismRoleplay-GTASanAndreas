import {describe,expect,it} from 'vitest';
import {NAME_DONT_SHOW,NAME_FADE_IN,NAME_FADE_OUT,NAME_SHOW,NativeHudNames} from '../src/ui/nativeHudNames';

const run=(names:NativeHudNames,ms:number,step=20,o={})=>{let last;for(let t=0;t<ms;t+=step)last=names.update(step,o);return last!;};
describe('CHud::DrawAreaName and DrawVehicleName',()=>{
 it('fades a zone name in over 1 s, holds it until 3 s from the start and fades it out over 1 s',()=>{
  const n=new NativeHudNames();n.setZoneName('Ganton');
  expect(run(n,500).zone!.alpha).toBe(127);
  expect(run(n,600).zone!.alpha).toBe(255);expect(n.zone.state).toBe(NAME_SHOW);
  run(n,1960);expect(n.zone.state).toBe(NAME_FADE_OUT);
  run(n,1100);expect(n.zone.state).toBe(NAME_DONT_SHOW);expect(n.update(20).zone).toBeUndefined();
 });
 it('only takes a new zone name while none is showing, unless told to show it at once',()=>{
  const n=new NativeHudNames();n.setZoneName('Ganton');run(n,200);
  n.setZoneName('Idlewood');expect(run(n,200).zone!.text).toBe('Ganton');
  n.setZoneName('Idlewood',true);run(n,1500);expect(n.update(20).zone!.text).toBe('Idlewood');
 });
 it('shows the vehicle name before the area name and suspends the area state while the vehicle title is active',()=>{
  const n=new NativeHudNames();n.setZoneName('Ganton');run(n,1500);
  n.setVehicleName('Greenwood');
  expect(n.update(20)).toEqual({zone:undefined,vehicle:{text:'Greenwood',alpha:5}});
  expect(n.zone).toMatchObject({state:NAME_FADE_OUT,nameTimer:1500,fadeTimer:1000});
  const out=run(n,1200);
  expect(out.vehicle!.text).toBe('Greenwood');expect(out.vehicle!.alpha).toBe(255);
  expect(out.zone).toBeUndefined();expect(n.zone.fadeTimer).toBe(1000);
  n.setVehicleName(undefined);
  expect(n.update(20)).toEqual({zone:{text:'Ganton',alpha:249},vehicle:undefined});
 });
 it('holds title opacity through a partial camera fade and primes fade-out when the camera is fully covered',()=>{
  const n=new NativeHudNames();n.setZoneName('Queens');
  expect(n.update(200).zone).toEqual({text:'Queens',alpha:51});
  expect(n.update(400,{cameraFade:'moving'}).zone?.alpha).toBe(51);
  expect(n.zone).toMatchObject({state:NAME_FADE_IN,nameTimer:600,fadeTimer:200});
  expect(n.update(400,{cameraFade:'covered'}).zone?.alpha).toBe(255);
  expect(n.zone).toMatchObject({state:NAME_FADE_OUT,nameTimer:1000,fadeTimer:1000});
  expect(n.update(400,{cameraFade:'covered'}).zone?.alpha).toBe(255);
  expect(n.update(400,{cameraFade:'moving'}).zone?.alpha).toBe(255);
  expect(n.update(120).zone?.alpha).toBe(224);
 });
 it('consumes a new title while the HUD cannot start one and lets a door transition admit a new title',()=>{
  const n=new NativeHudNames();n.setZoneName('Queens');
  expect(n.update(20,{areaNameCanStart:false}).zone).toBeUndefined();
  expect(n.zone).toMatchObject({last:'Queens',state:NAME_DONT_SHOW});
  expect(n.update(20).zone).toBeUndefined();
  n.setZoneName('Ocean Flats');
  expect(n.update(20).zone).toEqual({text:'Ocean Flats',alpha:5});
 });
 it('hides the zone name under a message and fades it out',()=>{
  const n=new NativeHudNames();n.setZoneName('Ganton');run(n,1500);
  expect(n.update(20,{bigMessage:true}).zone).toBeUndefined();expect(n.zone.state).toBe(NAME_FADE_OUT);
 });
 it('DISPLAY_CAR_NAMES off skips DrawVehicleName: nothing drawn and its clock held',()=>{
  const n=new NativeHudNames();n.setVehicleName('Greenwood');run(n,500);
  const alpha=n.update(20).vehicle!.alpha;
  expect(run(n,5000,20,{vehicleNameOff:true}).vehicle).toBeUndefined();
  expect(n.update(20).vehicle!.alpha).toBeGreaterThanOrEqual(alpha);
 });
});
