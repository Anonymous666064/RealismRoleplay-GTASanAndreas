import {expect,test,vi} from 'vitest';

const readers=vi.hoisted(()=>({open:vi.fn(),terrain:vi.fn(),collision:vi.fn()}));
vi.mock('../src/assets/staticWorldSource',()=>({
  openStaticWorldSource:readers.open,readStaticWorldRegion:readers.terrain,readRequestedCollision:readers.collision,
}));

test('a terrain transfer can complete while a requested collision read is waiting',async()=>{
  vi.useFakeTimers();
  const postMessage=vi.fn(),worker={postMessage,onmessage:undefined as unknown as (event:{data:unknown})=>Promise<void>};
  vi.stubGlobal('self',worker);
  const debug=vi.spyOn(console,'debug').mockImplementation(()=>{});
  try{
    readers.open.mockResolvedValue({datasetIdentity:'test-world',source:{},planner:{
      permanentObjects:()=>Promise.resolve([]),interiorBounds:()=>Promise.resolve(new Float64Array()),
    }});
    let finishCollision!:(window:{datasetIdentity:string;placements:[]})=>void;
    const collision=new Promise<{datasetIdentity:string;placements:[]}>(resolve=>{finishCollision=resolve;});
    readers.collision.mockReturnValue(collision);
    readers.terrain.mockResolvedValue({parts:[]});
    await import('../src/assets/staticWorld.worker');
    await worker.onmessage({data:{action:'initialize',base:'http://example.invalid/'}});

    const collisionRead=worker.onmessage({data:{action:'collision-region',id:-1,point:{x:500,y:300,area:0}}});
    await Promise.resolve();
    expect(readers.collision).toHaveBeenCalledOnce();
    await worker.onmessage({data:{action:'region',id:1,region:{x:0,y:0,radius:180}}});
    expect(postMessage).toHaveBeenCalledWith({type:'terrain',followId:1,parts:[]});
    expect(postMessage).not.toHaveBeenCalledWith(expect.objectContaining({type:'collisionRegion'}));

    finishCollision({datasetIdentity:'test-world',placements:[]});
    await collisionRead;
    expect(postMessage).toHaveBeenCalledWith({type:'collisionRegion',followId:-1,datasetIdentity:'test-world',placements:[]});
  }finally{
    vi.unstubAllGlobals();vi.useRealTimers();debug.mockRestore();
  }
});
