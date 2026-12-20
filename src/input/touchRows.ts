/** Positions in CSS pixels, relative to the usable screen inside the safe area. */
export interface TouchBox {left:number;top:number;size:number}
export interface WidgetAnchor {name:string;x:number;y:number;radius:number}

/** Fit the default pad before user edits. Keep all slots in the calculation
 * even when hidden, so an action appearing cannot move a held pedal. */
export function fitTouchRows(anchors: WidgetAnchor[], width:number, height:number, scale:number) {
  const gap=2, margin=4;
  const rows:WidgetAnchor[][]=[];
  for(const slot of [...anchors].sort((a,b)=>a.y-b.y)) {
    const row=rows.at(-1);
    // In the 640 × 448 layouts, slots on the same row vary by a few units.
    if(row && slot.y-row[0].y<=6)row.push(slot);
    else rows.push([slot]);
  }
  const boxes=new Map<string,TouchBox>();
  if(!rows.length)return boxes;
  // Leave the clock, money and health clear. On a short phone, reduce the
  // enlargement only as far as necessary, keeping the 40 px minimum.
  const bottom=height-margin;
  const room=Math.max(40*rows.length,bottom-94-(rows.length-1)*gap);
  const sizeAt=(radius:number,unit:number)=>Math.max(40,2*radius*unit);
  const radii=rows.map(row=>Math.max(...row.map(s=>s.radius)));
  let unit=Math.min(width,height*16/9)*scale/640;
  const used=(u:number)=>radii.reduce((sum,r)=>sum+sizeAt(r,u),0);
  if(used(unit)>room){
    let lo=0,hi=unit;
    for(let i=0;i<14;i++){
      const mid=(lo+hi)/2;
      if(used(mid)>room)hi=mid;else lo=mid;
    }
    unit=lo;
  }
  // Bound each row from below by the room still needed for later rows.
  const sizes=radii.map(r=>sizeAt(r,unit));
  let latest=bottom-used(unit)-(rows.length-1)*gap;
  let next=Math.min(94,latest);
  for(const [i,row] of rows.entries()){
    const diameter=sizes[i];
    const top=Math.min(latest,Math.max(next,row[0].y*height/448-diameter/2));
    latest+=diameter+gap;
    next=top+diameter+gap;
    // Work inward from each thumb. Preserve extra space on wide phones.
    for(const left of [true,false]){
      let edge=margin;
      const distance=(s:WidgetAnchor)=>left?s.x:640-s.x;
      const side=row.filter(s=>(s.x<320)===left).sort((a,b)=>distance(a)-distance(b));
      for(const slot of side){
        const size=sizeAt(slot.radius,unit);
        const start=Math.max(edge,distance(slot)*Math.max(472,width)/640-size/2);
        boxes.set(slot.name,{left:left?start:width-start-size,top:top+(diameter-size)/2,size});
        edge=start+size+gap;
      }
    }
  }
  return boxes;
}
