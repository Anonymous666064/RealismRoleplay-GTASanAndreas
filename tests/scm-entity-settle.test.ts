import {expect,test} from 'vitest';
import {ScmEntityPool} from '../src/simulation/ScmEntityPool';

test('whenSettled waits for an entity still being made, and answers nothing for one that failed',async()=>{
 const pool=new ScmEntityPool<{id:number}>({aliveOf:()=>true,remove(){}});
 let finish!:(v:{id:number}|undefined)=>void;
 const handle=pool.create(()=>new Promise(resolve=>{finish=resolve;}));
 const waiting=pool.whenSettled(handle);
 finish({id:7});
 expect(await waiting).toEqual({id:7});
 expect(await pool.whenSettled(handle)).toEqual({id:7});
 const failed=pool.create(async()=>undefined);
 expect(await pool.whenSettled(failed)).toBeUndefined();
 expect(await pool.whenSettled(9999)).toBeUndefined();
});

test('an absent entity never resolves to a pending handle',async()=>{
 const pool=new ScmEntityPool<{id:number}|undefined>({aliveOf:()=>true,remove(){}});
 const handle=pool.create(async()=>undefined);
 expect(pool.handleOf(undefined)).toBeUndefined();
 await pool.whenSettled(handle);
 expect(pool.handleOf(undefined)).toBeUndefined();
});

test('reverse lookups follow the current body, including replacements, forget, and deletion',async()=>{
 const removed:{id:number}[]=[];
 const pool=new ScmEntityPool<{id:number}>({aliveOf:()=>true,remove:entity=>removed.push(entity)});
 const old={id:1},current={id:2},handle=pool.adopt(old);
 expect(pool.handleOf(old)).toBe(handle);
 pool.replace(handle,async()=>current);
 expect(pool.handleOf(old)).toBeUndefined();
 expect(pool.handleOf(current)).toBeUndefined();
 expect(await pool.whenSettled(handle)).toBe(current);
 expect(pool.handleOf(current)).toBe(handle);
 pool.forget(handle);
 expect(pool.handleOf(current)).toBeUndefined();
 const adopted=pool.adopt(current);
 pool.delete(adopted);
 expect(pool.handleOf(current)).toBeUndefined();
 expect(removed).toEqual([old,current]);
});

test('a released pending entity still receives queued work without acquiring a reverse handle',async()=>{
 const pool=new ScmEntityPool<{id:number}>({aliveOf:()=>true,remove(){}}),body={id:7};
 const handle=pool.create(async()=>body);
 const applied:number[]=[];
 pool.apply(handle,entity=>applied.push(entity.id));
 pool.markNoLongerNeeded(handle);
 await Promise.resolve();
 expect(applied).toEqual([7]);
 expect(pool.handleOf(body)).toBeUndefined();
 expect(pool.entity(handle)).toBeUndefined();
});

test('duplicate entities resolve to the earliest issued handle, even when it loads later',async()=>{
 const pool=new ScmEntityPool<{id:number}>({aliveOf:()=>true,remove(){}}),entity={id:7};
 const first=pool.create(async()=>entity),second=pool.adopt(entity),third=pool.adopt(entity);
 expect(pool.handleOf(entity)).toBe(second);
 await pool.whenSettled(first);
 expect(pool.handleOf(entity)).toBe(first);
 pool.forget(second);
 expect(pool.handleOf(entity)).toBe(first);
 pool.markNoLongerNeeded(first);
 expect(pool.handleOf(entity)).toBe(third);
 pool.forget(third);
 expect(pool.handleOf(entity)).toBeUndefined();
});
