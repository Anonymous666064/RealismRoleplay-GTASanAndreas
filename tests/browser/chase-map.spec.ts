import {test,expect} from '@playwright/test';

test.use({viewport:{width:667,height:375},hasTouch:true,isMobile:true});
test('a waiting companion stays in view when opening the map from the far checkpoint',async({page})=>{
 await page.goto('/models.html');
 const rows=await page.evaluate(async()=>{
  const path='/src/ui/NativeMap.ts',{NativeMap}=await import(path);
  const host=document.createElement('div');
  document.body.append(host);
  const map=new NativeMap(host,new Promise(()=>{}));
  const canvas=host.querySelector<HTMLCanvasElement>('.world-map-panel canvas')!;
  canvas.style.cssText='width:339px;height:339px';
  const player={x:1645,z:1051};
  const sample=(distance:number,waitingRider=true,hidden=false,waypoint=false)=>{
   map.waypoint=waypoint?{x:player.x-distance,z:player.z+50}:undefined;
   map.hideMapBlips=hidden;
   map.update(player,0);
   map.setLiveBlips([{x:player.x-distance,z:player.z+50,colour:'rgb(20,25,200)',friendly:true,waitingRider}]);
   map.toggle(true);
   const ctx=canvas.getContext('2d')!,w=canvas.width,px=ctx.getImageData(0,0,w,w).data;
   let n=0,sum=0;
   for(let i=0;i<px.length;i+=4)if(px[i]===20&&px[i+1]===25&&px[i+2]===200){sum+=i/4%w+.5;n++;}
   const position=map.view.toFrame((player.x+3000)/6000,(player.z+3000)/6000);
   map.toggle(false);
   return {pixels:n,marker:n?sum/n/w:null,player:position.x,zoom:map.view.half};
  };
  return {moving:sample(82,false,false,true),near:sample(210),coincident:sample(580,true,false,true),edge:sample(440),far:sample(580),remote:sample(1390),hidden:sample(580,true,true),released:sample(580,false)};
 });
 console.log('Chase map',JSON.stringify(rows));
 for(const row of [rows.coincident,rows.edge,rows.far,rows.remote]){
  expect(row.pixels).toBeGreaterThan(300);
  expect(row.marker).toBeGreaterThan(.075);
  expect(row.player).toBeLessThan(.925);
  expect(row.player).toBeGreaterThan(row.marker!);
 }
 expect(rows.moving.pixels).toBeGreaterThan(300);
 expect(rows.near.player).toBeCloseTo(.5);
 expect(rows.near.zoom).toBe(1100);
 expect(rows.released.player).toBeCloseTo(.5);
 expect(rows.released.zoom).toBe(1100);
 expect(rows.hidden.pixels).toBe(0);
});

test('a waypoint in the direction of a companion does not erase the blue marker',async({page})=>{
 await page.goto('/models.html');
 const rows=await page.evaluate(async()=>{
  const path='/src/ui/NativeMap.ts',sprites='/src/ui/nativeHudSprites.ts';
  const {NativeMap}=await import(path),{loadHudSprites}=await import(sprites);
  const host=document.createElement('div');
  document.body.append(host);
  const map=new NativeMap(host,new Promise(()=>{}));
  map.setRadarSprites(await loadHudSprites(new URL('/play/world/',location.href).href,['radar_waypoint','radar_centre']));
  while(!map.sprites.waypoint||!map.sprites.centre)await new Promise(requestAnimationFrame);
  map.showRadar(true,true);
  map.setRadarMode('blips');
  const canvas=host.querySelector<HTMLCanvasElement>('.minimap-button canvas')!,ctx=canvas.getContext('2d')!;
  const sample=(distance:number,touch:boolean,waypoint:boolean,dz=0,waitingRider=true)=>{
   document.documentElement.classList.toggle('touch',touch);
   map.setLiveBlips([{x:distance,z:0,dz,colour:'rgb(20,25,200)',size:waitingRider?1:3,friendly:true,waitingRider}]);
   map.waypoint=waypoint?{x:waitingRider?1400:distance,z:0}:undefined;
   map.update({x:0,z:0},0,{range:180,viewHeading:Math.PI});
   const {data}=ctx.getImageData(0,0,canvas.width,canvas.height);
   let count=0,alpha=0;
   for(let i=0;i<data.length;i+=4){
    if(data[i+2]<=data[i]+60||data[i+2]<=data[i+1]+60)continue;
    count++;alpha=Math.max(alpha,data[i+3]);
   }
   return {count,alpha};
  };
  return {moving:sample(-82,true,true,0,false),normal:sample(500,true,false),waypoint:sample(500,true,true),above:sample(500,true,true,10),
   below:sample(500,true,true,-10),desktop:sample(2165,false,false)};
 });
 console.log('Chase radar',JSON.stringify(rows));
 for(const row of Object.values(rows) as {count:number;alpha:number}[]){
  expect(row.count).toBeGreaterThan(90);
  expect(row.alpha).toBeGreaterThanOrEqual(195);
 }
});

test('closing the map cancels a held finger before the next waypoint tap',async({page})=>{
 await page.goto('/models.html');
 const result=await page.evaluate(async()=>{
  const path='/src/ui/NativeMap.ts',{NativeMap}=await import(path);
  const host=document.createElement('div');
  document.body.append(host);
  const map=new NativeMap(host,new Promise(()=>{}));
  const canvas=host.querySelector<HTMLCanvasElement>('.world-map-panel canvas')!;
  canvas.style.cssText='width:300px;height:300px';
  map.update({x:0,z:0},0);
  map.toggle(true);
  const {left,top}=canvas.getBoundingClientRect();
  const finger=(type:string,id:number,x:number)=>canvas.dispatchEvent(new PointerEvent(type,{
   pointerId:id,pointerType:'touch',clientX:left+x,clientY:top+150,bubbles:true
  }));
  // Closing with a second finger or a key can precede capture loss or pointerup.
  finger('pointerdown',1,30);
  map.toggle(false);
  map.toggle(true);
  finger('pointerdown',2,150);
  finger('pointerup',2,150);
  const first=map.waypoint;
  finger('pointerup',1,30);
  return {first,last:map.waypoint};
 });
 expect(result.first).toEqual({x:0,z:0});
 expect(result.last).toEqual(result.first);
});
