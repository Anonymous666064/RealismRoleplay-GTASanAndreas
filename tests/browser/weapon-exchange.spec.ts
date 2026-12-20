import {expect,test} from '@playwright/test';
import {endStoryMission} from './freeRoam';

test.use({hasTouch:true,viewport:{width:667,height:375}});
test('the weapon exchange remains tappable after the one-time pickup help expires',async({page})=>{
 test.setTimeout(120000);
 await page.goto('/?touch=1');
 await page.getByRole('button',{name:'Explore San Andreas',exact:true}).tap();
 await endStoryMission(page);
 await page.evaluate(()=>{
  const g=(window as any).__game,inv=g.weapons().inventory;
  inv.give(28,8);inv.select(28);
  g.missionForProfiling().runtime.world.setPedCoordinates(1,2198,-1170.125,32.55);
 });
 const action=page.getByRole('button',{name:'Action',exact:true});
 await expect(action).toBeVisible({timeout:30000});
 await page.waitForTimeout(11000);
 await expect(action).toBeVisible({timeout:1500});
 await action.tap();
 await expect.poll(()=>page.evaluate(()=>{
  const inv=(window as any).__game.weapons().inventory,a=inv.ammo.get(29);
  return [inv.selected,a.clip+a.reserve];
 })).toEqual([29,138]);
 await expect(action).toBeHidden();
});
