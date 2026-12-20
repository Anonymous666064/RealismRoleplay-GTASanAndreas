import {expect,test} from 'vitest';
import {fittedPad,portLayoutFile} from '../src/input/TouchControls';

const screens=[
 [320,568],[375,667],[390,810],[430,880],[480,320],[568,265],[568,320],[640,280],[667,375],
 [686,299],[724,279],[750,261],[750,369],[844,390],[915,412],[768,1004],[1024,748],[1280,800]
];
for(const group of ['foot','vehicle','aircraft','store'] as const) for(const scale of [.8,1,1.15,1.3]){
 test(`${group} pad keeps all slots apart at ${scale} scale, including hidden actions`,()=>{
  for(const [w,h] of screens){
   const file=portLayoutFile(w,h,Math.min(w,h)>=600);
   const slots=[...fittedPad(file,group,w,h,scale)];
   expect(slots.length).toBeGreaterThanOrEqual(group==='store'?2:6);
   for(const [i,[name,a]] of slots.entries()){
    const label=`${w} × ${h}, ${name}`;
    expect(a.size,label).toBeGreaterThanOrEqual(40);
    expect(Math.min(a.left,a.top,w-a.left-a.size,h-a.top-a.size),label).toBeGreaterThan(3.99);
    for(const [other,b] of slots.slice(i+1)){
     const gap=Math.max(b.left-a.left-a.size,a.left-b.left-b.size,b.top-a.top-a.size,a.top-b.top-b.size);
     expect(gap,label+' vs '+other).toBeGreaterThan(1.99);
    }
   }
  }
 });
}

test('the size control still enlarges the pedals, and roomier screens retain the original row',()=>{
 const pad=(scale:number)=>fittedPad('TouchDefaultPhoneWidescreen','vehicle',844,390,scale);
 const gas=pad(1).get('gas')!;
 expect(gas.left+gas.size/2).toBeCloseTo(602*844/640);
 expect(gas.top+gas.size/2).toBeCloseTo(380*390/448);
 expect(pad(1.3).get('gas')!.size/gas.size).toBeCloseTo(1.3);
});
