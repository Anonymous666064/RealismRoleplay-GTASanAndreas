import {requireAsset} from './binary';

export interface SceneDirection {
  heading: number;
  viewWindowX: number;
  height: number;
  lodMultiplier: number;
  hour: number;
}

export const SCENE_DIRECTION_FAR_CLIP=300;
const SECTOR_SIZE=50,MIN_SECTOR=-60,MAX_SECTOR=59;
const sector=(coordinate:number)=>Math.floor(coordinate/SECTOR_SIZE);

/** The horizontal triangle sent to CWorldScan by the iOS renderer at 0x10025cd14.
 * Select whole regular world sectors, so objects along a frustum edge remain eligible. */
export function sceneDirectionSectors({x,y,direction}: {x:number;y:number;direction?:SceneDirection}){
  if(!direction)return;
  const {heading,viewWindowX,height,lodMultiplier,hour}=direction;
  const far=SCENE_DIRECTION_FAR_CLIP,width=far*viewWindowX;
  requireAsset([heading,width,height,lodMultiplier].every(Number.isFinite)&&width>0&&lodMultiplier>0&&
    Number.isInteger(hour)&&hour>=0&&hour<24,'Invalid directional scene view.');

  const radians=heading*Math.PI/180,sin=Math.sin(radians),cos=Math.cos(radians);
  const endX=x-far*sin,endY=y+far*cos;
  const corners=[{x,y},{x:endX+width*cos,y:endY+width*sin},{x:endX-width*cos,y:endY-width*sin}];
  const xs=corners.map(p=>p.x),ys=corners.map(p=>p.y);
  const minX=Math.max(MIN_SECTOR,sector(Math.min(...xs))),maxX=Math.min(MAX_SECTOR,sector(Math.max(...xs)));
  const minY=Math.max(MIN_SECTOR,sector(Math.min(...ys))),maxY=Math.min(MAX_SECTOR,sector(Math.max(...ys)));
  const stride=Math.max(0,maxX-minX+1),sectors=new Uint8Array(stride*Math.max(0,maxY-minY+1));
  const edges=corners.map((start,i)=>{
    const end=corners[(i+1)%corners.length];
    const normalX=start.y-end.y,normalY=end.x-start.x;
    return {normalX,normalY,offset:normalX*start.x+normalY*start.y};
  });
  for(let sy=minY;sy<=maxY;sy++)for(let sx=minX;sx<=maxX;sx++){
    const intersects=edges.every(({normalX,normalY,offset})=>{
      const edgeX=(sx+(normalX>0?1:0))*SECTOR_SIZE,edgeY=(sy+(normalY>0?1:0))*SECTOR_SIZE;
      return normalX*edgeX+normalY*edgeY>=offset;
    });
    if(intersects)sectors[(sy-minY)*stride+sx-minX]=1;
  }
  return (left:number,bottom:number,right=left,top=bottom)=>{
    const firstX=Math.max(minX,sector(left)),lastX=Math.min(maxX,sector(right));
    const firstY=Math.max(minY,sector(bottom)),lastY=Math.min(maxY,sector(top));
    for(let sy=firstY;sy<=lastY;sy++)for(let sx=firstX;sx<=lastX;sx++){
      if(sectors[(sy-minY)*stride+sx-minX])return true;
    }
    return false;
  };
}
