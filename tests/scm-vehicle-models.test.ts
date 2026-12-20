import {describe,expect,it,vi} from 'vitest';
import {ScmRuntime} from '../src/engine/ScmRuntime';
import {ScmModelRequests} from '../src/engine/ScmModelRequests';

function deferred(){
 let resolve!:()=>void;
 const promise=new Promise<void>(done=>{resolve=done;});
 return {promise,resolve};
}

function setup(){
 const models=new ScmModelRequests();
 const model={id:481,retain:vi.fn(async(_owner:object)=>{}),release:vi.fn()};
 return {models,model};
}

describe('script vehicle streaming',()=>{
 it('holds a single read through duplicate requests and thread shutdown',async()=>{
  const {models,model}=setup(),a={},b={};
  models.request(model,a);
  models.request(model,a);
  models.request(model,b);
  expect(models.ready(481)).toBe(false);
  await models.flushRequested();
  expect(models.ready(481)).toBe(true);
  expect(models.flushRequested()).toBeUndefined();
  expect(model.retain).toHaveBeenCalledTimes(1);
  models.release(481,a);
  models.releaseThread(a);
  expect(model.release).not.toHaveBeenCalled();
  models.releaseThread(b);
  expect(model.release).toHaveBeenCalledExactlyOnceWith(model.retain.mock.calls[0][0]);
 });
 it('returns the catalog reference when a mission thread shuts down',async()=>{
  const {model}=setup();
  const runtime=new ScmRuntime(Uint8Array.of(0x4e,0)); // TERMINATE_THIS_SCRIPT
  const {thread}=runtime.start(0),models=runtime.game.modelRequests;
  models.request(model,thread);
  await models.flushRequested();
  runtime.process(1,1);
  expect(model.release).toHaveBeenCalledExactlyOnceWith(model.retain.mock.calls[0][0]);
 });
 it('discards a stale completion after the same ID is requested again',async()=>{
  const {models,model}=setup(),thread={};
  const first=deferred(),second=deferred();
  model.retain.mockReturnValueOnce(first.promise).mockReturnValueOnce(second.promise);
  models.request(model,thread);
  const pending=models.flushRequested();
  await Promise.resolve();
  models.releaseThread(thread);
  models.request(model,thread);
  first.resolve();
  await pending;
  expect(models.ready(481)).toBe(false);
  second.resolve();
  await models.flushRequested();
  expect(models.ready(481)).toBe(true);
  expect(model.retain.mock.calls[0][0]).not.toBe(model.retain.mock.calls[1][0]);
 });
 it('allows a failed blocking download to retry without advancing the clock',async()=>{
  const {models,model}=setup();
  model.retain.mockRejectedValueOnce(new TypeError('offline'));
  models.request(model);
  await expect(models.flushRequested()).rejects.toThrow('offline');
  expect(models.ready(481)).toBe(false);
  await models.flushRequested();
  expect(models.ready(481)).toBe(true);
  expect(model.retain).toHaveBeenCalledTimes(2);
 });
 it('backs off when only polling and stops retrying released requests',async()=>{
  const {models,model}=setup();
  model.retain.mockRejectedValue(new TypeError('offline'));
  models.request(model);
  await expect(models.flushRequested()).rejects.toThrow('offline');
  models.service(1999);
  await Promise.resolve();
  expect(model.retain).toHaveBeenCalledTimes(1);
  models.service(2000);
  await expect(models.flushRequested()).rejects.toThrow('offline');
  models.release(481);
  models.service(6000);
  expect(models.flushRequested()).toBeUndefined();
  expect(model.retain).toHaveBeenCalledTimes(2);
 });
});
