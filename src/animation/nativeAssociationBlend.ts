interface BlendState {blend:number;delta:number;autoRemove:boolean}

/** CAnimBlendAssociation::UpdateBlend. A removed association contributes
 * neither synchronised time nor root travel on its last frame. */
export function updateAssociationBlend(a:BlendState,seconds:number){
 const f=Math.fround;
 a.blend=f(f(a.blend)+f(f(a.delta)*f(seconds)));
 if(a.blend<=0&&a.delta<0){
  a.blend=0;a.delta=0;
  return !a.autoRemove;
 }
 if(a.blend>1){a.blend=1;a.delta=Math.min(0,a.delta);}
 return true;
}
