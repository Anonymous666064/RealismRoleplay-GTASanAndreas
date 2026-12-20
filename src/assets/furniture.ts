import {requireAsset} from './binary';

export interface FurnitureItem {
 readonly model:string;
 readonly variant:number;
 readonly minWealth:number;
 readonly maxWealth:number;
 readonly maxAngle:number;
}
export interface FurnitureSubgroup {
 readonly allowsWindow:boolean;
 readonly tall:boolean;
 readonly stealable:boolean;
 readonly items:readonly FurnitureItem[];
 readonly byVariant:ReadonlyMap<number,FurnitureItem>;
}
export type FurnitureCatalog=ReadonlyMap<string,ReadonlyMap<string,FurnitureSubgroup>>;
type MutableSubgroup=Omit<FurnitureSubgroup,'items'|'byVariant'>&{items:FurnitureItem[];byVariant:Map<number,FurnitureItem>};
type PlanarBounds={min:{x:number;y:number};max:{x:number;y:number}};
const f=Math.fround;

/** The tagged furniture table. Subgroup dimension columns are present in the file format.
 * The loader measures each actual item from its collision model (iOS 0x1002f40fc). */
export function readFurnitureCatalog(text:string):FurnitureCatalog{
 requireAsset(text.length<=1024*1024,'Furniture catalog exceeds the 1 MiB text limit.');
 const catalog=new Map<string,Map<string,MutableSubgroup>>();
 let group:Map<string,MutableSubgroup>|undefined,subgroup:MutableSubgroup|undefined;
 for(const [i,raw] of text.replace(/^\uFEFF/,'').split(/\r?\n/).entries()){
  const line=raw.split('#',1)[0].trim();
  if(!line)continue;
  const [tag,name,...fields]=line.split(/\s+/);
  const key=name?.toUpperCase(),values=fields.map(Number),error=`Furniture line ${i+1} is invalid.`;
  requireAsset(!!name&&/^[a-z0-9_-]{1,40}$/i.test(name)&&fields.every(field=>/^\d+$/.test(field))&&
    values.every(Number.isSafeInteger),error);
  switch(tag.toUpperCase()){
   case 'GROUP:':
    requireAsset(!values.length&&!catalog.has(key),error);
    group=new Map();catalog.set(key,group);subgroup=undefined;break;
   case 'SUBGROUP:':{
    const [minWidth,minDepth,maxWidth,maxDepth,window,tall,stealable]=values;
    requireAsset(group&&values.length===7&&!group.has(key)&&minWidth<=maxWidth&&minDepth<=maxDepth&&
      maxWidth<=255&&maxDepth<=255&&window<=1&&tall<=1&&stealable<=1,error);
    subgroup={allowsWindow:!!window,tall:!!tall,stealable:!!stealable,items:[],byVariant:new Map()};
    group.set(key,subgroup);break;
   }
   case 'ITEM:':{
    const [variant,minWealth,maxWealth,maxAngle]=values;
    requireAsset(subgroup&&values.length===4&&name.length<=24&&variant<=32767&&minWealth<=maxWealth&&maxWealth<=255&&maxAngle<=255,error);
    const item={model:name.toLowerCase(),variant,minWealth,maxWealth,maxAngle};
    subgroup.items.push(item);subgroup.byVariant.set(variant,item);break;
   }
   default:requireAsset(false,error);
  }
 }
 // FurnitureSubGroup's list is headed by the last item read from the file.
 for(const groups of catalog.values())for(const entry of groups.values())entry.items.reverse();
 return catalog;
}

/** FurnitureSubGroup::GetItem (iOS 0x1002bd268). An explicit variant bypasses the wealth roll. */
export function selectFurnitureItem(subgroup:FurnitureSubgroup,variant:number,wealth:number,random:()=>number){
 if(variant>=0)return subgroup.byVariant.get(variant);
 const includes=(item:FurnitureItem)=>wealth===255||item.minWealth<=wealth&&wealth<=item.maxWealth;
 let count=0;
 for(const item of subgroup.items)if(includes(item))count++;
 let index=scaledFurnitureRandom(count,random);
 for(const item of subgroup.items)if(includes(item)&&index--===0)return item;
 return undefined;
}

export function scaledFurnitureRandom(range:number,random:()=>number){
 return Math.trunc(f(f((random()&0xffff)/65536)*range));
}

/** The native anchor is half a tile in. Liftable models use their full span because their origins differ. */
export function furnitureFootprint(bounds:PlanarBounds,stealable:boolean){
 const measure=(min:number,max:number)=>{
  const size=f(f(max)+(stealable?-f(min):.5)),whole=Math.trunc(size);
  return (whole+Number(f(size-whole)>=f(.02)))&0xff;
 };
 return {width:measure(bounds.min.x,bounds.max.x),depth:measure(bounds.min.y,bounds.max.y)};
}
