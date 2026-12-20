import {test,expect} from '@playwright/test';
import {endStoryMission} from './freeRoam';

test('walking effects reuse live samples and discard pedestrians who leave',async({page})=>{
 test.setTimeout(90000);
 await page.goto('/');
 await page.getByRole('button',{name:'Explore San Andreas',exact:true}).click({timeout:60000});
 await endStoryMission(page);
 await page.waitForFunction(()=>(window as any).__game.pedestrians()?.snapshot().ready);
 const result=await page.evaluate(()=>{
  const g=(window as any).__game,crowd=g.pedestrians();
  const people=Array.from({length:32},(_,i)=>({health:100,down:0,actor:{player:{position:{x:i,y:0,z:i},speed:2}}}));
  const player={position:{x:0,y:0,z:0},speed:3,grounded:true};
  const scratch=[player];
  const sample=crowd.walkers.bind({people},scratch,1);
  // Simulate repeated frames without changing the live population.
  const position=sample()[1].position;
  const lists=new Set(),entries=new Set();
  for(let i=0;i<120;i++){
   const list=sample();
   lists.add(list);
   for(let j=1;j<list.length;j++)entries.add(list[j]);
  }
  people[0].actor.player.position={x:4,y:5,z:6};
  people[0].actor.player.speed=3;
  const next=sample()[1];
  const live=next.position.x===4&&next.speed===3&&next.position!==position;
  people[0].health=0;people[4].down=1;
  const active=sample(),keys=active.slice(1).map((r:any)=>people.indexOf(r.key));
  people.length=0;
  const left=sample();
  return {arrays:lists.size,rows:entries.size,live,keys,left:left.length,
   playerPreserved:left[0]===player&&player.speed===3&&!('key' in player)};
 });
 console.log('Walker samples',JSON.stringify(result));
 expect(result).toMatchObject({arrays:1,rows:32,live:true,left:1,playerPreserved:true});
 expect(result.keys).toEqual(Array.from({length:32},(_,i)=>i).filter(i=>i!==0&&i!==4));
});
