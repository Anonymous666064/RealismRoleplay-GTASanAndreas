import {test,expect} from '@playwright/test'
import {endStoryMission} from './freeRoam'
test('CJ can separate from the stopped police car against the East Los Santos wall',async({page})=>{
 test.setTimeout(90000)
 await page.goto('/')
 await page.getByRole('button',{name:'Explore San Andreas',exact:true}).click()
 await endStoryMission(page)
 await page.evaluate(()=>{const g=(window as any).__game;g.missionForProfiling().runtime.world.setPedCoordinates(1,2361.27,-1534.02,24.02)})
 await page.waitForFunction(()=>{const g=(window as any).__game;return Math.abs(g.sim.player.position.x-2361)<2&&g.sim.player.grounded})
 const id=await page.evaluate(()=>{const g=(window as any).__game;return g.missionForProfiling().vehicles.create(596,{x:2362.75,y:-1531.97,z:24},127)})
 await page.waitForFunction(id=>!!(window as any).__game.missionForProfiling().vehicles.entity(id)?.car,id)
 const result=await page.evaluate(id=>{
  const g=(window as any).__game,m=g.missionForProfiling(),sim=g.sim,body=m.vehicles.entity(id).car.body
  body.setTranslation({x:2362.753662109375,y:23.720352172851562,z:1531.9725341796875},true)
  body.setRotation({x:-.0013426569,y:.89043194,z:.002004446,w:.45511025},true)
  sim.world.propagateModifiedBodyPositionsToColliders()
  // Recorded during SWEET1. Restore the overlapping car after streaming the street.
  const at={x:2361.275146484375,y:23.924734115600586,z:1534.025634765625}
  sim.placePlayerFeet(at.x,at.y-.9,at.z)
  sim.player.grounded=true
  body.sleep()
  sim.world.step()
  const start=body.translation()
  const input={x:-1,y:0,cameraYaw:0,sprint:false,jump:false,handbrake:false,animationMotion:{x:-.04,z:0}}
  const tick=()=>{
   sim.step(1/60,input)
  }
  // Confirm the untreated collision really blocks this stride before testing release.
  const filter=sim.canSeparateCar
  sim.canSeparateCar=undefined
  for(let i=0;i<10;i++)tick()
  const blocked=sim.player.position.x
  sim.canSeparateCar=filter
  for(let i=0;i<80;i++)tick()
  return {blocked,player:sim.player.position,car:body.translation(),start}
 },id)
 console.log('Pin',JSON.stringify(result))
 expect(result.blocked).toBeCloseTo(2361.275,1)
 expect(result.player.x).toBeLessThan(2360.25)
 expect(result.player.z).toBeLessThan(1534.04)
 expect(result.car.z).toBeLessThan(result.start.z-.1)
})
