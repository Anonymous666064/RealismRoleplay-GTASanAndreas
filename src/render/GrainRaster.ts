import {DataTexture,LinearFilter,NoColorSpace,RedFormat,RepeatWrapping} from 'three';

const SIZE=256;

/** Rain and vision read the same greyscale byte for RGB and opacity. */
export class GrainRaster {
 private readonly bytes=new Uint8Array(SIZE*SIZE);
 readonly texture=new DataTexture(this.bytes,SIZE,SIZE,RedFormat);
 constructor(){
  const {texture}=this;
  texture.wrapS=texture.wrapT=RepeatWrapping;
  texture.magFilter=texture.minFilter=LinearFilter;
  texture.colorSpace=NoColorSpace;
 }
 refresh(random:()=>number){
  const {bytes}=this;
  for(let i=0;i<bytes.length;i++)bytes[i]=Math.trunc(random()*256);
  this.texture.needsUpdate=true;
 }
}
