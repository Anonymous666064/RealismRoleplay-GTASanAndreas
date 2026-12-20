import {expect,test} from '@playwright/test';
import {endStoryMission} from './freeRoam';

test.use({hasTouch:true,isMobile:true,viewport:{width:667,height:375}});

test('the first shop mission can wait for both prop geometry and collision',async({page})=>{
 await page.goto('/');
 await page.getByRole('button',{name:'Explore San Andreas',exact:true}).tap();
 await endStoryMission(page);
 const sample=await page.evaluate(async()=>{
  const g=(window as any).__game,views=g.scriptObjectViews(),r=g.missionForProfiling().runtime;
  const name='CIGAR_GLOW',id=views.modelId(name);
  const load=views.load.bind(views),collision=views.collision.bind(views);
  let geometry=0,bounds=0,finish!:()=>void;
  const hold=new Promise<void>(resolve=>{finish=resolve;});
  views.load=async(record:any)=>{
   if(record.id===id)geometry++;
   return load(record);
  };
  views.collision=async(model:string)=>{
   if(model.toLowerCase()===name.toLowerCase()){bounds++;await hold;}
   return collision(model);
  };
  const ready=()=>[r.world.hasModelLoaded(name),r.world.hasModelLoaded(id)];
  const cold=ready();
  r.world.requestModel(name);
  r.world.requestModel(id);
  const wait=r.game.modelRequests.flushRequested();
  await Promise.resolve();
  const pending=ready();
  finish();
  await wait;
  const loaded=ready(),tracked=r.game.modelRequests.requested(id);
  r.world.markModelNotNeeded(name.toLowerCase());
  return {id,geometry,bounds,cold,pending,loaded,tracked,released:!r.game.modelRequests.requested(id)};
 });
 console.log('Shop prop',sample);
 expect(sample).toMatchObject({geometry:1,bounds:1,cold:[false,false],pending:[false,false],loaded:[true,true],tracked:true,released:true});
});

test('the opening waits for the requested scenery before playing the third scene',async({page},info)=>{
 test.setTimeout(180000);
 await page.goto('/?campaign');
 for(const name of ['Start Game','New Game','Start new game'])
  await page.getByRole('button',{name,exact:true}).tap({timeout:60000});
 await page.waitForFunction(()=>(window as any).__game?.missionForProfiling()?.runtime.game.cutscene.name==='PROLOG1');
 await page.evaluate(()=>{
  const g=(window as any).__game,v=g.scriptObjectViews(),load=v.sceneModelPart.bind(v);
  const id=v.modelId('GWFORUM1_LAE');
  g.openingObject={id,reads:0};
  v.sceneModelPart=async(model:string|number)=>{
   if((typeof model==='string'?v.modelId(model):model)===id){
    g.openingObject.reads++;
    await new Promise<void>(resolve=>{g.allowScenery=resolve;});
   }
   return load(model);
  };
 });
 await page.waitForFunction(()=>{
  const g=(window as any).__game,c=g.missionForProfiling().runtime.game.cutscene;
  return g.openingObject.reads>0||c.name==='PROLOG3'&&c.running;
 },undefined,{timeout:120000});
 const sample=()=>page.evaluate(()=>{
  const g=(window as any).__game,m=g.missionForProfiling(),r=m.runtime;
  const t=r.active.find(({thread}:any)=>thread.name==='INTRO')?.thread;
  return {...g.openingObject,ip:t.ip-t.base,tick:g.state().tick,ready:r.world.hasModelLoaded('gwforum1_lae'),
   playing:r.game.cutscene.running,failures:m.gaveUp.length};
 });
 const pending=await sample();
 console.log('Opening scenery',pending);
 expect(pending).toMatchObject({reads:1,ready:false,playing:false,failures:0});
 await expect.poll(async()=>(await sample()).tick).toBeGreaterThan(pending.tick+6);
 expect(await sample()).toMatchObject({ip:845,playing:false,ready:false});
 const notice=page.getByText('Loading mission data…',{exact:true});
 await expect(notice).toBeVisible();
 await page.screenshot({path:info.outputPath('waiting.png')});
 await page.evaluate(()=>(window as any).__game.allowScenery());
 await expect.poll(sample,{timeout:30000}).toMatchObject({ready:true,playing:true,reads:1,failures:0});
 await page.waitForFunction(()=>(window as any).__game.missionForProfiling().runtime.game.cutscene.time>1600);
 await expect(notice).toBeHidden();
 await page.screenshot({path:info.outputPath('scene.png')});
});
