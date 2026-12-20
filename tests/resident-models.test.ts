import {expect,test} from 'vitest';
import {rehydrateResidentParts,residentModelKey,residentModelsOf} from '../src/assets/residentModels';
import type {ScenePart} from '../src/assets/scene';
const part=(name:string):ScenePart=>({name,model:{frames:[],geometries:[{positions:new Float32Array(3),uvs:[],indices:new Uint32Array(3),materialIds:new Uint16Array(1),materials:[],flags:0}],atomics:[],warnings:[]},textures:[{name:'t',mips:[]} as never],dictionaryNames:[],notices:[],placements:[],collisionSource:undefined,collision:undefined} as unknown as ScenePart);
test('a resident response requires the matching texture variant when restoring the payload',()=>{
 const full=part('Lawn'),distant={...part('Lawn'),distantTextures:true};
 const held=residentModelsOf([full,distant]);
 expect([...held.keys()]).toEqual(['lawn',residentModelKey('lawn',true)]);
 const placeholder=(name:string,distantTextures=false):ScenePart=>({...part(name),resident:true,distantTextures,textures:[],model:{frames:[],geometries:[],atomics:[],warnings:[]}});
 const parts=[placeholder('lawn',true),placeholder('LAWN'),placeholder('shop')];
 expect(rehydrateResidentParts(parts,held)).toEqual(['shop']);
 expect(parts[0].model).toBe(distant.model);expect(parts[0].textures).toBe(distant.textures);expect(parts[0].resident).toBeUndefined();
 expect(parts[1].model).toBe(full.model);expect(parts[1].textures).toBe(full.textures);expect(parts[1].resident).toBeUndefined();
 expect([...residentModelsOf(parts).keys()]).toEqual([residentModelKey('lawn',true),'lawn']);
 expect(rehydrateResidentParts([placeholder('lawn')],residentModelsOf([distant]))).toEqual(['lawn']);
});
