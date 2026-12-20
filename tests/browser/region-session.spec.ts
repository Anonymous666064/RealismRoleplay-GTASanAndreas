import {test,expect} from '@playwright/test';

test('keeping the player rejects imported terrain without support and keeps the old floor',async({page})=>{
 const token=crypto.randomUUID();
 await page.addInitScript(token=>{
  const channel=new BroadcastChannel(`scene-test-${token}`),scope=window as any;
  channel.onmessage=async({data})=>{
   if(data.type==='region-installed'||data.type==='region-error'){scope.terrainReply=data;return;}
   if(data.type!=='ready')return;
   const path=new URL('/src/assets/dff.ts',window.location.href).href,{readDff}=await import(path);
   const model=readDff(new Uint8Array(await(await fetch('/tests/fixtures/dragonff-model.dff')).arrayBuffer()));
   const mesh={positions:new Float32Array([-50,-50,0,50,-50,0,50,50,0,-50,50,0]),indices:new Uint32Array([0,1,2,0,2,3]),materials:new Uint8Array([0,0]),lights:new Uint8Array([187,187])};
   const collision={name:'floor',id:0,version:3,flags:2,bounds:{min:[-50,-50,0],max:[50,50,0],center:[0,0,0],radius:71},spheres:[],boxes:[],mesh,shadow:null,faceGroups:[],warnings:[]};
   const part={name:'floor',model,collision,textures:[],dictionaryNames:[],notices:[],placements:[{modelId:1,modelName:'floor',instanceType:0,interior:0,position:[0,0,0],rotation:[0,0,0,1],lodIndex:-1}]};
   channel.postMessage({type:'scene',parts:[part],preferredSpawn:{x:0,z:0}});
   scope.replaceFixtureTerrain=(positions:number[])=>{
    scope.terrainReply=undefined;
    const placements=positions.map(x=>({...part.placements[0],position:[x,0,0]}));
    channel.postMessage({type:'replace-terrain',preservePosition:true,parts:[{...part,placements}]});
   };
  };
 },token);
 await page.goto(`/?sceneTest=${token}`);
 await page.getByRole('button',{name:'Walk imported scene',exact:true}).click();
 const snapshot=()=>page.evaluate(()=>{const s=(window as any).__game.state();return {position:s.player.position,grounded:s.player.grounded,paused:s.paused,instances:s.importedInstances};});
 await expect.poll(async()=>(await snapshot()).grounded).toBe(true);
 await page.keyboard.press('Escape');
 await expect.poll(async()=>(await snapshot()).paused).toBe(true);
 const before=await snapshot();
 const replace=async(positions:number[])=>{
  await page.evaluate(positions=>(window as any).replaceFixtureTerrain(positions),positions);
  const reply=await page.waitForFunction(()=>(window as any).terrainReply);
  return reply.jsonValue();
 };
 expect(await replace([0,100])).toEqual({type:'region-installed'});
 const retained=await snapshot();
 expect(retained).toEqual({...before,instances:2});
 expect(await replace([300])).toEqual({type:'region-error',message:'The new terrain does not support the current player position.'});
 expect(await snapshot()).toEqual(retained);
 await page.getByRole('button',{name:'Resume game',exact:true}).click();
 await expect.poll(async()=>(await snapshot()).grounded).toBe(true);
});

test('a walk session accepts another native region and survives a rejected replacement',async({page})=>{
 test.setTimeout(90000);const depot=process.env.GTA_CONTENT_DIR;test.skip(!depot,'Requires the native content depot.');
 const errors:string[]=[];page.on('pageerror',e=>errors.push(e.message));
 await page.goto('/models.html');await page.getByLabel('Local content folder',{exact:true}).setInputFiles(depot!);
 const load=async(id:string)=>{
  await page.getByLabel('Map region',{exact:true}).selectOption(id);
  await page.getByRole('button',{name:'Load region from folder',exact:true}).click();
  await expect(page.getByRole('status')).toHaveText('Archive scene assembled locally.',{timeout:45000});
 };
 await load('mount-chiliad');
 const popup=page.waitForEvent('popup');await page.getByRole('button',{name:'Walk scene',exact:true}).click();const game=await popup;
 game.on('pageerror',e=>errors.push(e.message));
 const state=()=>game.evaluate(()=>(window as any).__game.state());
 await game.getByRole('button',{name:'Walk imported scene',exact:true}).click();
 await expect.poll(async()=>(await state()).player.grounded).toBe(true);
 expect((await state()).importedInstances).toBe(203);const url=game.url(),weather=(await state()).lighting.weather;
 await load('chiliad-east');await page.getByRole('button',{name:'Update terrain in walk session',exact:true}).click();
 await expect(page.getByRole('status')).toHaveText('Walk session terrain updated.',{timeout:30000});
 expect(game.url()).toBe(url);expect((await state()).importedInstances).toBe(427);expect((await state()).importedReusedPlacements).toBe(48);expect((await state()).importedReusedColliders).toBeGreaterThanOrEqual(48);expect((await state()).lighting.weather).toBe(weather);
 await game.getByRole('button',{name:'Walk imported scene',exact:true}).click();
 await expect.poll(async()=>(await state()).player.grounded).toBe(true);
 await game.screenshot({path:'artifacts/native-session-chiliad-east.png'});
 // Exercise the receiver's failure path independently of the workshop's guards.
 await page.evaluate(token=>{const channel=new BroadcastChannel(`scene-test-${token}`);channel.postMessage({type:'replace-terrain',parts:[]});channel.close();},new URL(url).searchParams.get('sceneTest'));
 await expect(game.getByRole('dialog',{name:'San Andreas'}).getByRole('status')).toContainText('The previous terrain is still available.');
 expect((await state()).importedInstances).toBe(427);
 await game.getByRole('button',{name:'Resume game',exact:true}).click();await expect.poll(async()=>(await state()).player.grounded).toBe(true);
 await load('mount-chiliad');await page.getByRole('button',{name:'Update terrain in walk session',exact:true}).click();
 await expect(page.getByRole('status')).toHaveText('Walk session terrain updated.');expect((await state()).importedInstances).toBe(203);expect((await state()).importedReusedPlacements).toBe(48);
 await game.getByRole('button',{name:'Walk imported scene',exact:true}).click();await expect.poll(async()=>(await state()).player.grounded).toBe(true);
 await game.close();expect(errors).toEqual([]);
});

test('overlapping terrain can keep a crouched player in place and reject a distant region',async({page})=>{
 test.setTimeout(90000);const depot=process.env.GTA_CONTENT_DIR;test.skip(!depot,'Requires the native content depot.');
 await page.goto('/models.html');await page.getByLabel('Local content folder',{exact:true}).setInputFiles(depot!);
 await page.getByLabel('Map region',{exact:true}).selectOption('mount-chiliad');
 const load=async()=>{await page.getByRole('button',{name:'Load region from folder',exact:true}).click();await expect(page.getByRole('status')).toHaveText('Archive scene assembled locally.',{timeout:45000});};
 await load();const popup=page.waitForEvent('popup');await page.getByRole('button',{name:'Walk scene',exact:true}).click();const game=await popup;
 const state=()=>game.evaluate(()=>(window as any).__game.state());
 await game.getByRole('button',{name:'Walk imported scene',exact:true}).click();await expect.poll(async()=>(await state()).player.grounded).toBe(true);
 await game.keyboard.press('c');await expect.poll(async()=>(await state()).player.crouched).toBe(true);
 await game.keyboard.press('Escape');await expect.poll(async()=>(await state()).paused).toBe(true);
 const before=await state();
 await page.getByLabel('Area radius',{exact:true}).fill('450');await load();
 await page.getByLabel('Keep player position when updating terrain',{exact:true}).check();
 await page.getByRole('button',{name:'Update terrain in walk session',exact:true}).click();
 await expect(page.getByRole('status')).toHaveText('Walk session terrain updated.');
 const after=await state();expect(after.player.position).toEqual(before.player.position);expect(after.player.crouched).toBe(true);expect(after.player.heading).toBe(before.player.heading);expect(after.timeMinutes).toBe(before.timeMinutes);
 expect(after.importedInstances).toBeGreaterThan(before.importedInstances);
 await game.getByRole('button',{name:'Walk imported scene',exact:true}).click();await expect.poll(async()=>(await state()).player.grounded).toBe(true);
 await game.keyboard.press('Escape');const retained=await state();
 await page.getByLabel('Map region',{exact:true}).selectOption('grove-street');await load();
 await page.getByRole('button',{name:'Update terrain in walk session',exact:true}).click();
 await expect(page.getByRole('status')).toContainText('does not support the current player position');
 const rejected=await state();expect(rejected.player.position).toEqual(retained.player.position);expect(rejected.importedInstances).toBe(retained.importedInstances);expect(rejected.player.crouched).toBe(true);
 await game.getByRole('button',{name:'Resume game',exact:true}).click();await expect.poll(async()=>(await state()).player.grounded).toBe(true);await game.close();
});
