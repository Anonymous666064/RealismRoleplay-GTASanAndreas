import {expect,test} from 'vitest';
import * as THREE from 'three';
import {NativeLightPools} from '../src/render/NativeLightPools';

test('a moving headlight pool keeps one cache entry, reusing its margin cut until it leaves it',()=>{
 const pools=new NativeLightPools(new THREE.Scene());let queries=0;
 const receivers=()=>{queries++;return {chunks:[{geometry:{positions:new Float32Array(9),uvs:new Float32Array(6)}}]};};
 const raster=new THREE.Texture();
 for(let i=0;i<500;i++)pools.frame([{id:7,position:[i*.05,0,10],size:4,color:[45,45,45],intensity:128,maxHeight:6,front:[8,0],side:[0,-4]}],[0,0,10],receivers,raster);
 // 25 units of travel in 0.05 steps; the cut has a quarter of a half-size (4 of 16 along front) to spare each way.
 expect(pools.cached).toBe(1);expect(queries).toBeGreaterThan(5);expect(queries).toBeLessThan(40);
 // A light standing still is cut once; turning it (the same position, a new front) cuts it again.
 queries=0;
 for(let i=0;i<5;i++)pools.frame([{id:7,position:[1,0,10],size:4,color:[45,45,45],intensity:128,maxHeight:6,front:[8,0],side:[0,-4]}],[0,0,10],receivers,raster);
 pools.frame([{id:7,position:[1,0,10],size:4,color:[45,45,45],intensity:128,maxHeight:6,front:[0,8],side:[4,0]}],[0,0,10],receivers,raster);
 expect(queries).toBe(2);
 // Lights no longer drawn give their polygons back.
 for(let i=0;i<800;i++)pools.frame([],[0,0,10],receivers,raster);
 expect(pools.cached).toBe(0);
 pools.dispose();
});

test('pools draw with UVs from the exact pose, and colour-only additive pools (fire glow) are not skipped',()=>{
 const pools=new NativeLightPools(new THREE.Scene());
 const receivers=()=>({chunks:[{geometry:{positions:new Float32Array([0,9,0, 1,9,0, 0,9,-1]),uvs:new Float32Array(6)}}]});
 const pool=(x:number)=>({id:1,position:[x,0,10] as [number,number,number],size:4,color:[40,32,20] as [number,number,number],intensity:0,maxHeight:6,front:[0,4] as [number,number],side:[4,0] as [number,number]});
 pools.frame([pool(0)],[0,0,10],receivers,new THREE.Texture());
 expect(pools.drawn).toBe(1);
 const uv=()=>[...((pools as any).mesh.geometry.getAttribute('uv').array as Float32Array).slice(0,2)];
 expect(uv()).toEqual([.5,.5]);
 // Moved half a unit east: the same cut, the first vertex now 0.5 west of the centre.
 pools.frame([pool(.5)],[0,0,10],receivers,new THREE.Texture());
 expect(uv()[0]).toBeCloseTo(.5-.5/8,6);
 pools.dispose();
});

test('unchanged light pools keep their uploads, while motion and fades update only the affected attributes',()=>{
 const scene=new THREE.Scene(),pools=new NativeLightPools(scene),raster=new THREE.Texture();
 const mesh=scene.children[0] as THREE.Mesh<THREE.BufferGeometry>;
 const receivers=()=>({chunks:[{geometry:{positions:new Float32Array([0,9,0,1,9,0,0,9,-1]),uvs:new Float32Array(6)}}]});
 const pool={id:1,position:[0,0,10],size:4,color:[40,32,20],intensity:128,maxHeight:6} satisfies Parameters<typeof pools.frame>[0][number];
 const draw=()=>pools.frame([pool],[0,0,10],receivers,raster);
 const attribute=(name:string)=>mesh.geometry.getAttribute(name) as THREE.BufferAttribute;
 const versions=()=>['position','uv','poolColor'].map(name=>attribute(name).version);
 draw();const initial=versions();
 draw();expect(versions()).toEqual(initial);
 pool.position[0]=.5;draw();
 expect(versions()).toEqual([initial[0],initial[1]+1,initial[2]]);
 expect(attribute('uv').getX(0)).toBeCloseTo(.5-.5/8);
 pool.color[0]=80;pool.intensity=64;draw();
 expect(versions()).toEqual([initial[0],initial[1]+1,initial[2]+1]);
 expect(attribute('poolColor').getX(0)).toBeCloseTo(80/255);
 expect(attribute('poolColor').getW(0)).toBeCloseTo(64/255);
 pools.dispose();raster.dispose();
});

test('expanding or reordering the draw list keeps poses and colors in the right vertex slots',()=>{
 const scene=new THREE.Scene(),pools=new NativeLightPools(scene),raster=new THREE.Texture();
 const mesh=scene.children[0] as THREE.Mesh<THREE.BufferGeometry>;
 const receivers:Parameters<typeof pools.frame>[2]=footprint=>({chunks:[{geometry:{positions:new Float32Array([footprint.center.x,9,0,footprint.center.x+1,9,0,footprint.center.x,9,-1]),uvs:new Float32Array(6)}}]});
 type Pool=Parameters<typeof pools.frame>[0][number];
 const first:Pool={id:1,position:[2,0,10],size:4,color:[40,0,0],intensity:128,maxHeight:6};
 const second:Pool={...first,id:2,position:[5,0,10],color:[80,0,0]};
 const draw=(lights:Pool[])=>pools.frame(lights,[0,0,10],receivers,raster);
 const data=(i:number)=>({x:mesh.geometry.getAttribute('position').getX(i),red:mesh.geometry.getAttribute('poolColor').getX(i)});
 draw([first]);draw([first,second]);
 expect(mesh.geometry.drawRange.count).toBe(6);
 expect(data(0).x).toBe(2);expect(data(3).x).toBe(5);
 const colors=mesh.geometry.getAttribute('poolColor') as THREE.BufferAttribute;
 colors.onUploadCallback();
 second.intensity=64;draw([first,second]);
 expect(colors.updateRanges).toEqual([{start:12,count:12}]);
 first.intensity=32;draw([first,second]);
 expect(colors.updateRanges).toEqual([{start:0,count:24}]);
 draw([second,first]);
 expect(data(0).x).toBe(5);expect(data(0).red).toBeCloseTo(80/255);
 expect(data(3).x).toBe(2);expect(data(3).red).toBeCloseTo(40/255);
 draw([second]);expect(mesh.geometry.drawRange.count).toBe(3);
 expect(data(0).x).toBe(5);
 pools.clear();draw([first]);expect(data(0).x).toBe(2);
 pools.dispose();raster.dispose();
});

test('growing the packed buffers retires the old geometry',()=>{
 const scene=new THREE.Scene(),pools=new NativeLightPools(scene),raster=new THREE.Texture();
 const mesh=scene.children[0] as THREE.Mesh<THREE.BufferGeometry>;
 let positions=new Float32Array(9);
 const receivers=()=>({chunks:[{geometry:{positions,uvs:new Float32Array(positions.length/3*2)}}]});
 const pool={id:1,position:[0,0,10],size:4,color:[40,0,0],intensity:128,maxHeight:6} satisfies Parameters<typeof pools.frame>[0][number];
 const draw=()=>pools.frame([pool],[0,0,10],receivers,raster);
 draw();const old=mesh.geometry;
 let disposed=false;old.addEventListener('dispose',()=>{disposed=true;});
 positions=new Float32Array(1026*3);pool.maxHeight++;
 draw();expect(disposed).toBe(true);
 expect(mesh.geometry).not.toBe(old);expect(mesh.geometry.drawRange.count).toBe(1026);
 expect(mesh.geometry.getAttribute('poolColor').getW(1025)).toBeCloseTo(128/255);
 pools.dispose();raster.dispose();
});
