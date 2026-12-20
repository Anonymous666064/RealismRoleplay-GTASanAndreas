import {expect,test} from 'vitest';
import {LocalTimecycle,brightenSky,readSavedExtraColour} from '../src/world/LocalTimecycle';
const text=()=>Array.from({length:184},(_,row)=>{const v=Array(51).fill(0);v[0]=64;v[9]=row<8?255:0;v[11]=row<8?0:255;return v.join(' ');}).join('\n');
test('local lighting swaps atomically, caches samples and restores authored fallback',()=>{
  const lighting=new LocalTimecycle();expect(lighting.sample(0)).toBeUndefined();lighting.load(text(),'local.dat');
  const sample=lighting.sample(0)!;expect(sample.top).toEqual([1,0,0]);expect(sample.ambient[0]).toBeCloseTo(64/255);expect(lighting.sample(0)).toBe(sample);
  expect(sample.extraSunny).toBe(true);
  expect(sample.skyColors).toEqual({top:[255,0,0],bottom:[0,0,0]});
  expect(()=>lighting.load('broken','bad.dat')).toThrow();expect(lighting.name).toBe('local.dat');expect(lighting.sample(0)).toBe(sample);
  lighting.setWeather(1);expect(lighting.sample(0)!.extraSunny).toBe(false);expect(lighting.sample(0)!.top).toEqual([0,0,1]);expect(()=>lighting.setWeather(23)).toThrow();
  lighting.clear();expect(lighting.sample(0)).toBeUndefined();expect(lighting.name).toBe('');
});

test('checkpoint extra colours restore the selected row and continue a partial fade out',()=>{
 const colours=text().split('\n').map(row=>row.split(' '));
 colours[22*8+3][0]='192';
 const lighting=new LocalTimecycle();lighting.load(colours.map(row=>row.join(' ')).join('\n'),'checkpoint.dat');
 const baseline=lighting.sample(0),saved={on:false,inter:.75,hour:3,weather:22};
 lighting.restoreExtraColour(readSavedExtraColour(saved)!);
 expect(lighting.sample(0)?.ambient[0]).toBeCloseTo(160/255);
 lighting.stepExtraColour(30);expect(lighting.extraColour.inter).toBe(.5);
 expect(lighting.sample(0)?.ambient[0]).toBeCloseTo(128/255);
 lighting.stepExtraColour(60);expect(lighting.sample(0)).toEqual(baseline);
 for(const patch of [{on:1},{inter:Infinity},{hour:8},{weather:20}])expect(readSavedExtraColour({...saved,...patch})).toBeUndefined();
});

test('usable native fog distances are sampled and invalid ranges preserve other lighting channels',()=>{
  const rows=text().split('\n').map(row=>row.split(' '));rows.forEach(row=>{row[27]='400';row[28]='100';});
  const lighting=new LocalTimecycle();lighting.load(rows.map(row=>row.join(' ')).join('\n'),'fog.dat');
  expect(lighting.sample(0)!.fog).toEqual({start:100,end:400});
  for(const [start,end] of [[0,0],[500,400],[-1,400],[10,-1]]){
    rows.forEach(row=>{row[27]=String(end);row[28]=String(start);});
    expect(lighting.load(rows.map(row=>row.join(' ')).join('\n'),'invalid-fog.dat').some(w=>w.startsWith('Authored fog'))).toBe(true);
    expect(lighting.sample(0)!.fog).toBeUndefined();expect(lighting.sample(0)!.top).toEqual([1,0,0]);
  }
});

test('sun core and corona retain separate imported colors',()=>{
  const rows=text().split('\n').map(row=>row.split(' '));
  rows.forEach(row=>{row[15]='255';row[19]='128';});
  const lighting=new LocalTimecycle();lighting.load(rows.map(row=>row.join(' ')).join('\n'),'sun.dat');
  expect(lighting.sample(720)!.sunCore).toEqual([1,0,0]);
  expect(lighting.sample(720)!.sunCorona[1]).toBeCloseTo(.2158605,6);
  expect(lighting.sample(720)!.sunCorona[0]).toBe(0);
});

test('pedestrian ambient uses the separate object channels in normalized native units',()=>{
 const rows=text().split('\n').map(row=>row.split(' '));
 rows.forEach(row=>{row[3]='128';row[4]='64';row[5]='32';});
 const lighting=new LocalTimecycle();lighting.load(rows.map(row=>row.join(' ')).join('\n'),'objects.dat');
 expect(lighting.sample(720)!.objectAmbient).toEqual([128,64,32].map(v=>Math.fround(v/255)));
 expect(lighting.sample(720)!.ambient).toEqual([Math.fround(64/255),0,0]);
 lighting.clear();expect(lighting.sample(720)).toBeUndefined();
});

test('directional illumination is optional and decoded in source units',()=>{
 const lighting=new LocalTimecycle();lighting.load(text(),'absent.dat');
 expect(lighting.sample(0)!.directionalMultiplier).toBeUndefined();
 lighting.load(text().split('\n').map(row=>row+' 1.75').join('\n'),'explicit.dat');
 expect(lighting.sample(0)!.directionalMultiplier).toBe(1);
 expect(()=>lighting.load(text().split('\n').map(row=>row+' -1').join('\n'),'bad.dat')).toThrow();
 expect(lighting.sample(0)!.directionalMultiplier).toBe(1);expect(lighting.name).toBe('explicit.dat');
});

test('imported shadow strength retains source integer interpolation independently of ambient',()=>{
 const rows=text().split('\n').map(row=>row.split(' '));rows[0][24]='255';rows[1][24]='100';
 const lighting=new LocalTimecycle();lighting.load(rows.map(row=>row.join(' ')).join('\n'),'shadows.dat');
 expect(lighting.sample(0)!.shadowStrength).toBe(255);expect(lighting.sample(150)!.shadowStrength).toBe(177);expect(lighting.sample(300)!.shadowStrength).toBe(100);
});

test('native sky retains final byte colors instead of display-decoded interpolation inputs',()=>{
 const rows=text().split('\n').map(row=>row.split(' '));
 rows.forEach(row=>{row[9]='300';row[10]='128';row[11]='-1';});
 const lighting=new LocalTimecycle();lighting.load(rows.map(row=>row.join(' ')).join('\n'),'sky.dat');
 expect(lighting.sample(0)!.skyColors!.top).toEqual([44,128,255]);
});

test('local weather selection refreshes sky fog independently of timecycle fog distance',()=>{
 const lighting=new LocalTimecycle();lighting.load(text(),'weather.dat');
 expect(lighting.sample(720)!.skyFoggyness).toBe(0);
 for(const weather of [9,19]){lighting.setWeather(weather);expect(lighting.sample(720)!.skyFoggyness).toBe(1);expect(lighting.sample(720)!.fog).toBeUndefined();}
 lighting.setWeather(8);expect(lighting.sample(720)!.skyFoggyness).toBe(0);
});

test('local low-cloud colors preserve source bytes with independent viewer attenuation',()=>{
 const rows=text().split('\n').map(row=>row.split(' '));rows.forEach(row=>{row[30]='200';row[31]='100';row[32]='40';});
 const lighting=new LocalTimecycle();lighting.load(rows.map(row=>row.join(' ')).join('\n'),'clouds.dat');
 expect(lighting.sample(720)!.lowClouds).toEqual({color:[200,100,40],visibility:0});
 lighting.setWeather(1);expect(lighting.sample(720)!.lowClouds).toEqual({color:[200,100,40],visibility:1});
});

test('water retains independent RGB and opacity from local timecycle rows',()=>{
 const rows=text().split('\n').map(row=>row.split(' '));rows.forEach(row=>{row[36]='255';row[37]='128';row[38]='0';row[39]='64';});
 const owner=new LocalTimecycle();owner.load(rows.map(row=>row.join(' ')).join('\n'),'water-light.dat');
 expect(owner.sample(720)!.water!.color[0]).toBe(1);expect(owner.sample(720)!.water!.color[1]).toBeCloseTo(.2158605,6);expect(owner.sample(720)!.water!.opacity).toBeCloseTo(64/255);
});

test('regional lighting changes with browser world position at a frozen clock and survives table reloads',()=>{
 const lighting=new LocalTimecycle(),rows=text().split('\n').map(row=>row.split(' '));rows.forEach(row=>{row[27]='1600';row[28]='10';});
 lighting.setModifiers([{min:[10,20,30],max:[20,30,40],farClip:800,extraColor:0,strengthPercent:100,falloff:10,lodDistanceMultiplier:.9,line:1}]);
 const inside={x:15,y:35,z:-25},outside={x:100,y:35,z:-25};
 expect(lighting.sample(720,inside)).toBeUndefined();lighting.load(rows.map(r=>r.join(' ')).join('\n'),'region.dat');
 const a=lighting.sample(720,inside)!;expect(a.fog!.end).toBe(800);expect(a.top).toEqual([0,0,1]);expect(a.regionalLodMultiplier).toBe(.875);expect(lighting.sample(720,{...inside})).toBe(a);
 const b=lighting.sample(720,outside)!;expect(b.fog!.end).toBe(1600);expect(b.top).toEqual([1,0,0]);expect(b).not.toBe(a);
 expect(()=>lighting.setModifiers([{min:[10,20,30],max:[0,30,40],farClip:800,extraColor:0,strengthPercent:100,falloff:10,lodDistanceMultiplier:1,line:1}])).toThrow();expect(lighting.modifierCount).toBe(1);expect(lighting.sample(720,outside)).toBe(b);
 lighting.clear();expect(lighting.modifierCount).toBe(1);expect(lighting.sample(720,inside)).toBeUndefined();lighting.load(rows.map(r=>r.join(' ')).join('\n'),'again.dat');expect(lighting.sample(720,inside)!.fog!.end).toBe(800);
 lighting.setModifiers([]);expect(lighting.sample(720,inside)!.fog!.end).toBe(1600);
});

test('CalcColoursForPoint brightens the sky bytes by (1/LightsMult + 3)/4 before the boxes, capped at 255',()=>{
 const set={skyTopR:100,skyTopG:200,skyTopB:240,skyBottomR:10,skyBottomG:0,skyBottomB:255,ambientR:50};
 expect(brightenSky(set,1)).toBe(set);
 // At the 0.6 floor: (1/0.6 + 3)/4 ≈ 1.1667.
 expect(brightenSky(set,.6)).toEqual({skyTopR:116,skyTopG:233,skyTopB:255,skyBottomR:11,skyBottomG:0,skyBottomB:255,ambientR:50});
});

import {visionLighting} from '../src/world/LocalTimecycle';
test('CalcColoursForPoint blends toward the UNDERWATER weather by UnderWaterness',()=>{
 const lighting=new LocalTimecycle();lighting.load(text(),'underwater.dat');
 // Weather 0's sky top is red; weather 20's (like every other) is blue.
 expect(lighting.sample(0)!.skyColors!.top).toEqual([255,0,0]);
 expect(lighting.sample(0,undefined,1,0,1)!.skyColors!.top).toEqual([0,0,255]);
 expect(lighting.sample(0,undefined,1,0,.5)!.skyColors!.top).toEqual([127,0,127]);
});
test('the iOS tunnel row blends after scripted and underwater colours',()=>{
 const rows=text().split('\n').map(row=>row.split(' '));
 const tunnel=rows[22*8+1];tunnel[0]='40';tunnel[9]='255';tunnel[10]='255';tunnel[11]='255';tunnel[27]='400';tunnel[28]='100';
 rows[21*8][0]='160';rows[21*8][9]='0';rows[21*8][10]='255';rows[21*8][11]='0';
 const weather={old:0,new:0,interpolation:0,foggyness:0,cloudCoverage:0,extraSunnyness:1,inTunnelness:.5};
 const lighting=new LocalTimecycle();lighting.load(rows.map(r=>r.join(' ')).join('\n'),'tunnel.dat');
 lighting.setWeatherState(weather);lighting.startExtraColour(0,false);
 expect(lighting.sample(0,undefined,1,0,.5)!.skyColors!.top).toEqual([127,191,191]);
 expect(lighting.sample(0,undefined,1,0,.5)!.ambient[0]).toBeCloseTo(76/255,7);
 lighting.setWeatherState({...weather,inTunnelness:1});
 expect(lighting.sample(720)!.fog).toEqual({start:100,end:400});
 expect(lighting.sample(720)!.ambient[0]).toBeCloseTo(40/255,7);
 // A black tunnel sky retains the sky that the active script supplied.
 tunnel[9]=tunnel[10]=tunnel[11]='0';lighting.load(rows.map(r=>r.join(' ')).join('\n'),'black-tunnel-sky.dat');
 expect(lighting.sample(720)!.skyColors!.top).toEqual([0,255,0]);
 lighting.setWeatherState({...weather,inTunnelness:0});
 expect(lighting.sample(720)!.ambient[0]).toBeCloseTo(160/255,7);
});
test('SetConstantParametersForPostFX turns the ambients and sky green for night vision and blue for infrared',()=>{
 const lighting=new LocalTimecycle();lighting.load(text(),'goggles.dat');
 const base=lighting.sample(720)!,night=visionLighting(base,'nightvision')!,infrared=visionLighting(base,'infrared')!;
 expect(night.ambient).toEqual([0,.4,0]);expect(night.objectAmbient).toEqual([0,.4,0]);expect(night.skyColors).toEqual({top:[0,128,0],bottom:[0,128,0]});expect(night.shadowStrength).toBe(0);
 expect(infrared.ambient).toEqual([0,0,1]);expect(infrared.skyColors!.top).toEqual([0,0,128]);expect(infrared.lightsOnGroundBrightness).toBe(0);
 expect(visionLighting(base,null)).toBe(base);expect(base.ambient[0]).toBeCloseTo(64/255);
});

test('SET_EXTRA_COLOURS blends an extra weather row in by m_ExtraColourInter and fades by TimeStep / 120',()=>{
 const rows=text().split('\n').map(row=>row.split(' '));
 // Extra weather 21, hour row 1: a green sky top and ambient 200.
 rows[21*8+1][0]='200';rows[21*8+1][10]='255';rows[21*8+1][11]='0';
 const lighting=new LocalTimecycle();lighting.load(rows.map(r=>r.join(' ')).join('\n'),'extra.dat');
 lighting.startExtraColour(1,false);
 const on=lighting.sample(0)!;expect(on.ambient[0]).toBeCloseTo(200/255);expect(on.skyColors!.top).toEqual([0,255,0]);
 lighting.stopExtraColour(true);lighting.stepExtraColour(60);expect(lighting.extraColour.inter).toBe(.5);
 expect(lighting.sample(0)!.ambient[0]).toBeCloseTo(132/255,2);
 lighting.stopExtraColour(false);expect(lighting.sample(0)!.ambient[0]).toBeCloseTo(64/255);
 // A black extra sky top keeps the current sky (ShouldIgnoreSky).
 const black=text().split('\n').map(row=>row.split(' '));black[22*8][9]=black[22*8][10]=black[22*8][11]='0';
 const plain=new LocalTimecycle();plain.load(black.map(r=>r.join(' ')).join('\n'),'plain.dat');plain.startExtraColour(8,false);
 expect(plain.sample(0)!.skyColors!.top).toEqual([255,0,0]);
});
