import assert from 'node:assert/strict';

export async function benchmark(workloads,frames){
 const roots=process.argv.slice(2);
 if(!roots.length)roots.push('.');
 const runs=await Promise.all(roots.map(async root=>({root,work:await workloads(root)})));
 for(const name of Object.keys(runs[0].work)){
  for(const run of runs){run.samples=[];run.checksum=undefined;}
  for(let i=0;i<17;i++){
   for(const run of runs){
    const start=performance.now(),sum=run.work[name](),ms=performance.now()-start;
    assert.ok(Number.isFinite(sum)&&sum>0);
    run.checksum??=sum;
    assert.equal(sum,run.checksum);
    if(i>=4)run.samples.push(ms);
   }
   runs.reverse();
  }
  for(const {root,samples,checksum} of runs){
   samples.sort((a,b)=>a-b);
   console.log({name,root,frames,checksum,medianMs:samples[6],p90Ms:samples[11]});
  }
 }
}
