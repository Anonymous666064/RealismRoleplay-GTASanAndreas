import {test,expect} from '@playwright/test';

test('native script textures draw in order, rotate after stretching, mirror, fade and clear after removal',async({page})=>{
 await page.goto('/models.html');const result=await page.evaluate(async()=>{
  const [s,l,m,txd]=await Promise.all(['/src/ui/NativeScriptSprites.ts','/src/ui/ScriptTextLayer.ts','/src/engine/ScmMessages.ts','/src/assets/txd.ts'].map(p=>import(/* @vite-ignore */ p))),sprites=s.createNativeScriptSprites(new URL('/play/world/',location.href).href),host=document.createElement('div'),fade=document.createElement('div');document.body.append(host);host.append(fade);const layer=new l.ScriptTextLayer(fade,fade);layer.setSprites(sprites);const rectangles=new m.ScmIntroRectangles();rectangles.loadDictionary('LD_OTB2');rectangles.loadSprite(1,'RIC1');
  const frame=()=>({lines:[],count:0,rectangles:rectangles.rectangles,rectangleCount:rectangles.count,sprites:rectangles.spriteBindings}),draw=(width=640)=>layer.draw(frame(),()=>'',width,448,1),pass=(before=false)=>host.querySelector<HTMLCanvasElement>(before?'canvas.before-fade':'canvas.after-fade')!,ink=(before=false)=>!pass(before).hidden&&pass(before).getContext('2d')!.getImageData(0,0,pass(before).width,448).data.some((v,i)=>i%4===3&&v>0);
  rectangles.drawSprite(1,120,100,64,64,[255,255,255,255]);draw();const initiallyEmpty=!ink();await sprites.settled();draw();
  const raster=txd.readTxd(new Uint8Array(await(await fetch('/play/world/files/models/txd/ld_otb2.txd')).arrayBuffer())).find((r:any)=>r.name.toLowerCase()==='ric1'),raw=txd.decodeTexture(raster,0),source=document.createElement('canvas');source.width=raster.width;source.height=raster.height;source.getContext('2d')!.putImageData(new ImageData(new Uint8ClampedArray(raw),raster.width,raster.height),0,0);const expected=document.createElement('canvas'),reference=expected.getContext('2d')!,checks:boolean[]=[];
  const reset=(width=640)=>{expected.width=width;expected.height=448;reference.imageSmoothingEnabled=[2,5,6].includes(raster.filter);};
  const equal=(before=false)=>{
   const a=pass(before).getContext('2d')!.getImageData(0,0,expected.width,448).data,b=reference.getImageData(0,0,expected.width,448).data;
   // Chromium's canvas paths can round a premultiplied RGB channel by one level on translucent texels.
   return a.every((v,i)=>v===b[i]||i%4!==3&&a[i-i%4+3]<255&&Math.abs(v-b[i])===1);
  };
  const clear=()=>rectangles.beginFrame(m.USE_TEXT_ENABLED_BY_SCRIPT);
  try{
   reset();reference.drawImage(source,88,68,64,64);checks.push(equal());
   clear();rectangles.drawSprite(1,120,100,64,64,[128,255,64,128]);draw();reset();const tinted=document.createElement('canvas');tinted.width=source.width;tinted.height=source.height;const tint=new Uint8ClampedArray(raw);for(let i=0;i<tint.length;i+=4){tint[i]=Math.round(raw[i]*128/255);tint[i+2]=Math.round(raw[i+2]*64/255);}tinted.getContext('2d')!.putImageData(new ImageData(tint,source.width,source.height),0,0);reference.globalAlpha=128/255;reference.drawImage(tinted,88,68,64,64);checks.push(equal());
   clear();rectangles.drawRect(120,100,64,64,[0,0,255,255]);rectangles.drawSprite(1,120,100,64,64,[255,255,255,255]);rectangles.drawRect(120,100,12,12,[255,0,0,255]);draw();reset();reference.fillStyle='blue';reference.fillRect(88,68,64,64);reference.drawImage(source,88,68,64,64);reference.fillStyle='red';reference.fillRect(114,94,12,12);checks.push(equal());
   clear();rectangles.drawSpriteWithRotation(1,120,100,64,32,90,[255,255,255,128]);draw(1280);reset(1280);reference.globalAlpha=128/255;reference.setTransform(0,1,-1,0,240,100);reference.drawImage(source,-64,-16,128,32);reference.setTransform(1,0,0,1,0,0);checks.push(equal());
   clear();rectangles.drawSprite(1,120,100,-64,64,[255,255,255,255]);draw();reset();reference.setTransform(-1,0,0,1,120,100);reference.drawImage(source,-32,-32,64,64);reference.setTransform(1,0,0,1,0,0);checks.push(equal());
   clear();rectangles.setDrawBeforeFade(true);rectangles.drawSprite(1,120,100,64,64,[255,255,255,255]);rectangles.drawSprite(1,220,100,64,64,[255,255,255,255]);draw();reset();reference.drawImage(source,88,68,64,64);checks.push(equal(true));reset();reference.drawImage(source,188,68,64,64);checks.push(equal());
   // Native removal deletes the texture slots even if a previous frame still names them.
   for(let shade=0;shade<10;shade++){clear();rectangles.drawSprite(1,120,100,64,64,[shade,255,255,255]);draw();}const tintLimit=sprites.state().tints;
   rectangles.removeDictionary();draw();const removed=!ink()&&!ink(true),state=sprites.state();layer.dispose();return {initiallyEmpty,checks,tintLimit,removed,state,disposed:host.querySelectorAll('canvas').length===0};
  }finally{layer.dispose();host.remove();}
 });expect(result.initiallyEmpty).toBe(true);expect(result.checks).toEqual(Array(7).fill(true));expect(result.tintLimit).toBe(8);expect(result.removed).toBe(true);expect(result.state).toMatchObject({pending:0,loaded:[],decoded:0,tints:0,errors:[]});expect(result.disposed).toBe(true);
});
