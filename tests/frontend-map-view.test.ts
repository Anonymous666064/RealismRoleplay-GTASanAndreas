import {expect,test} from 'vitest';
import {FrontendMapView,FRONTEND_MAP_FIT,FRONTEND_MAP_ZOOM_MAX,FRONTEND_MAP_WHEEL_STEP} from '../src/ui/frontendMapView';
test('the full island view zooms about the frame centre to the original 1100 and never shows past its edge',()=>{
 const v=new FrontendMapView();expect(v.window).toEqual({x:0,y:0,span:1});
 v.zoom(-50);expect(v.half).toBe(FRONTEND_MAP_FIT);
 v.zoom(FRONTEND_MAP_WHEEL_STEP);expect(v.half).toBe(FRONTEND_MAP_FIT+28);expect(v.cx).toBe(.5);
 v.zoom(10000);expect(v.half).toBe(FRONTEND_MAP_ZOOM_MAX);
 // Panning right by the frame moves the view by the map fraction those lines cover, and stops at the edge.
 v.pan(7,0);expect(v.cx).toBeCloseTo(.5+7/2200,10);v.pan(1e6,-1e6);const r=.5/v.magnification;expect(v.cx).toBeCloseTo(1-r,10);expect(v.cy).toBeCloseTo(r,10);
 // Frame and map fractions convert both ways.
 const m=v.toMap(.25,.75),f=v.toFrame(m.x,m.y);expect(f.x).toBeCloseTo(.25,10);expect(f.y).toBeCloseTo(.75,10);
 // Zooming back out to the fit re-centres the whole map.
 v.zoom(-10000);expect(v.window).toEqual({x:0,y:0,span:1});
});
test('a pinch zooms about the point between the fingers, and a drag carries the map with the finger',()=>{
 const v=new FrontendMapView();
 // Fingers spreading to twice their distance about Los Santos (south-east): twice the size, the same place under them.
 v.follow({u:.75,v:.75,spread:40},{u:.75,v:.75,spread:80});
 expect(v.magnification).toBeCloseTo(2,10);const under=v.toFrame(.75,.75);expect(under.x).toBeCloseTo(.75,10);expect(under.y).toBeCloseTo(.75,10);
 // One finger dragged a tenth of the frame to the left: the view moves right by a tenth of what it shows.
 const cx=v.cx;v.follow({u:.5,v:.5,spread:0},{u:.4,v:.5,spread:0});expect(v.cx).toBeCloseTo(cx+.05,10);
 // Pinching in past the whole map stops at the whole map, kept covering the frame.
 v.follow({u:.5,v:.5,spread:80},{u:.5,v:.5,spread:10});expect(v.window).toEqual({x:0,y:0,span:1});
});

test('opening the map centres the chase, fits distant destinations and permits a return to the whole city',()=>{
 const v=new FrontendMapView(),player={x:(1310+3000)/6000,y:(1148+3000)/6000};
 v.focus(player);
 expect(v.half).toBe(FRONTEND_MAP_ZOOM_MAX);
 expect(v.toFrame(player.x,player.y)).toEqual({x:.5,y:.5});
 expect(v.toFrame(player.x-213/6000,player.y).x).toBeCloseTo(.262,3);
 v.follow({u:.5,v:.5,spread:120},{u:.5,v:.5,spread:60});
 expect(v.half).toBe(550);
 const far={x:.07,y:.96};
 v.focus(player,far);
 for(const p of [player,far]){
  const f=v.toFrame(p.x,p.y);
  expect(f.x).toBeGreaterThan(0);expect(f.x).toBeLessThan(1);
  expect(f.y).toBeGreaterThan(0);expect(f.y).toBeLessThan(1);
 }
 v.focus({x:0,y:1});
 expect(v.toFrame(0,1).x).toBeCloseTo(0);expect(v.toFrame(0,1).y).toBeCloseTo(1);
 v.zoom(-2000);expect(v.window).toEqual({x:0,y:0,span:1});
});
