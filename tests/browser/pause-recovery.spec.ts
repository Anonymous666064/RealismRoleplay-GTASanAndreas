import {test,expect} from '@playwright/test';
import {endStoryMission} from './freeRoam';

test.describe.configure({timeout:120000});

test.beforeEach(async({page})=>{
 await page.goto('/');
 await page.getByRole('button',{name:'Explore San Andreas',exact:true}).click({timeout:90000});
 await endStoryMission(page);
});

test('the pause menu map holds the game and gives keyboard focus back to the menu',async({page})=>{
 const map=page.getByRole('region',{name:'San Andreas map'});
 const mapButton=page.getByRole('button',{name:'Map',exact:true});
 const time=()=>page.evaluate(()=>(window as any).__game.gameTimeMs() as number);
 await page.keyboard.press('Escape');
 const pausedTime=await time();
 await mapButton.click();
 await expect(map).toBeVisible();
 const clear=map.getByRole('button',{name:'Clear waypoint'});
 await clear.click();
 await page.keyboard.press('Tab');
 await expect(map.getByRole('button',{name:/^Close/})).toBeFocused();
 await map.getByLabel('Map destination').selectOption('grove');
 await expect(map).toBeFocused();
 await map.locator('canvas').click();
 await expect(map).toBeFocused();
 await page.keyboard.press('Escape');
 await expect(map).toBeHidden();
 await expect(mapButton).toBeFocused();
 expect(await time()).toBe(pausedTime);

 // The script can restrict the map while its widescreen scene plays.
 await page.getByRole('button',{name:'Resume game'}).click();
 await page.evaluate(()=>{
  const game=(window as any).__game.missionForProfiling().runtime.game;
  game.widescreenOn=true;game.allowPauseInWidescreen=false;
 });
 await expect(page.locator('body')).toHaveClass(/widescreen/);
 await page.keyboard.press('Escape');
 await expect(mapButton).toBeHidden();
 await expect(page.getByRole('button',{name:'Resume game'})).toBeVisible();

 await page.evaluate(()=>{(window as any).__game.missionForProfiling().runtime.game.allowPauseInWidescreen=true;});
 await page.getByRole('button',{name:'Resume game'}).click();
 await page.keyboard.press('Escape');
 await mapButton.click();
 await expect(map).toBeVisible();
 await map.getByRole('button',{name:/^Close/}).click();
 await expect(mapButton).toBeFocused();
});

test('the simulation stays paused until WebGL is restored and the player resumes',async({page})=>{
 const resume=page.getByRole('button',{name:'Resume game'});
 const time=()=>page.evaluate(()=>(window as any).__game.gameTimeMs() as number);
 await page.locator('canvas.world').evaluate(canvas=>{
  const extension=(canvas as HTMLCanvasElement).getContext('webgl2')!.getExtension('WEBGL_lose_context')!;
  canvas.addEventListener('qa-restore-webgl',()=>extension.restoreContext(),{once:true});
  extension.loseContext();
 });
 await expect(resume).toBeDisabled();
 await expect(page.locator('.menu-message')).toContainText('Waiting for the display');
 const pausedTime=await time();
 await page.keyboard.press('Escape');
 await expect(resume).toBeVisible();
 expect(await time()).toBe(pausedTime);
 await page.locator('canvas.world').dispatchEvent('qa-restore-webgl');
 await expect(resume).toBeEnabled();
 expect(await time()).toBe(pausedTime);
 await resume.click();
 await expect.poll(time).toBeGreaterThan(pausedTime);
});
