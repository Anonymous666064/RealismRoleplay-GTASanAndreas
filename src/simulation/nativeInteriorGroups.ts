import {Box3,Vector3,type Matrix4} from 'three';
import type {IdeInteriorRoom} from '../assets/ide';
import {placedEntityKind,type ObjectDataRecord} from '../assets/objectData';
import {nativePlacementMatrix} from '../assets/placement';
import type {ScenePart} from '../assets/scene';
import {inArea} from '../assets/sceneRegion';
import {INTERIOR_ROOM_TYPE,NativeInteriorRoom} from './nativeInteriorRoom';

type Position = Readonly<{x:number;y:number;z:number}>;
type InteriorBuildingSource = Pick<ScenePart,'name'|'nativeEntityKind'|'definition'|'placements'|'sourceRefs'> & {
  collision?:Pick<NonNullable<ScenePart['collision']>,'bounds'>;
};
interface InteriorGroup {
  key:string;
  type:number;
  buildingMatrix:Matrix4;
  definitions:readonly IdeInteriorRoom[];
  roomPositions:readonly Vector3[];
  distanceSq:number;
  activeRooms?:readonly NativeInteriorRoom[];
}
type ActiveRoomLayouts={area:number;groups:ReadonlyMap<string,readonly NativeInteriorRoom[]>};
interface InteriorBuilding {
  area:number;
  position:Vector3;
  bounds:Box3;
  groups:readonly InteriorGroup[];
}

const MAX_VISIBLE_GROUPS=32,MAX_ACTIVE_ROOMS=8;

/** InteriorGroup_c::Setup (iOS 0x1002c3860) classifies the group using all of its rooms. */
function groupType(rooms:readonly IdeInteriorRoom[]){
  if(rooms.some(room=>room.type===INTERIOR_ROOM_TYPE.lounge))return 0; // House
  if(rooms.some(room=>room.type===INTERIOR_ROOM_TYPE.shop||room.type===6))return 1; // Shop
  if(rooms.some(room=>room.type===INTERIOR_ROOM_TYPE.office))return 2; // Office
  return -1;
}

/** The interior manager's active group query over the installed streaming window. */
export class NativeInteriorGroups {
  private readonly buildings:InteriorBuilding[]=[];
  private readonly visible:InteriorGroup[]=[];
  private readonly activeGroups:InteriorGroup[]=[];
  private readonly rooms:NativeInteriorRoom[]=[];
  private readonly activeTypes=new Set<number>();
  private readonly camera=new Vector3();
  private readonly player=new Vector3();
  private area=0;

  constructor(parts:readonly InteriorBuildingSource[],objects?:ReadonlyMap<string,ObjectDataRecord>,private retained?:ActiveRoomLayouts){
    for(const part of parts){
      const rooms=part.definition?.interiorRooms,bounds=part.collision?.bounds;
      if(!rooms?.length||!bounds||(part.nativeEntityKind??placedEntityKind(part.name,objects))==='dummy')continue;
      const byId=new Map<number,IdeInteriorRoom[]>();
      for(const room of rooms){
        const group=byId.get(room.groupId);
        if(!group)byId.set(room.groupId,[room]);
        else if(group.length<MAX_ACTIVE_ROOMS)group.push(room);
      }
      const groups=[...byId.values()].map(definitions=>({definitions,description:JSON.stringify(definitions),type:groupType(definitions)}));
      for(const [index,placement] of part.placements.entries()){
        const matrix=nativePlacementMatrix(placement);
        const ref=part.sourceRefs?.[index];
        const key=JSON.stringify([ref?.namespace,ref?.format,ref?.index,placement.modelId,placement.interior,placement.position,placement.rotation]);
        this.buildings.push({area:placement.interior,position:new Vector3(...placement.position),
          // iOS 0x1002c6fcc transforms all eight corners and tests their world AABB.
          bounds:new Box3(new Vector3(...bounds.min),new Vector3(...bounds.max)).applyMatrix4(matrix),
          groups:groups.map(({type,definitions,description})=>({key:key+description,type,buildingMatrix:matrix,definitions,distanceSq:0,
            roomPositions:definitions.map(room=>new Vector3(...room.position).applyMatrix4(matrix))}))});
      }
    }
  }

  update(area:number,camera:Position,playerFeet:Position,driving:boolean){
    const retained=this.retained?.area===area?this.retained.groups:undefined;
    this.retained=undefined;
    this.visible.length=0;
    if(area!==0&&!driving&&this.buildings.length)this.collectVisible(area,camera,playerFeet);
    for(const group of this.activeGroups)if(area!==this.area||!this.visible.includes(group))group.activeRooms=undefined;
    this.area=area;
    this.activeTypes.clear();
    this.activeGroups.length=0;
    this.rooms.length=0;
    for(const group of this.visible){
      group.activeRooms??=retained?.get(group.key)??group.definitions.map((room,index)=>new NativeInteriorRoom(room,group.buildingMatrix,`${group.key}/${index}`));
      this.activeTypes.add(group.type);
      this.activeGroups.push(group);
      this.rooms.push(...group.activeRooms);
    }
  }

  private collectVisible(area:number,camera:Position,playerFeet:Position){
    this.camera.set(camera.x,-camera.z,camera.y);
    this.player.set(playerFeet.x,-playerFeet.z,playerFeet.y+1);
    const visible=this.visible;
    let rooms=0;
    for(const building of this.buildings){
      if(!inArea(building.area,area)||this.camera.distanceToSquared(building.position)>=100**2)continue;
      if(!building.bounds.containsPoint(this.camera)&&!building.bounds.containsPoint(this.player))continue;
      for(const group of building.groups){
        visible.push(group);
        rooms+=group.roomPositions.length;
        if(visible.length===MAX_VISIBLE_GROUPS)break;
      }
      if(visible.length===MAX_VISIBLE_GROUPS)break;
    }
    // PruneVisibleEffects (iOS 0x1002c65a4) sorts by the nearest room's XY distance only if the room pool is oversubscribed.
    if(rooms<=MAX_ACTIVE_ROOMS)return;
    for(const group of visible){
      group.distanceSq=Infinity;
      for(const position of group.roomPositions){
        group.distanceSq=Math.min(group.distanceSq,(this.camera.x-position.x)**2+(this.camera.y-position.y)**2);
      }
    }
    visible.sort((a,b)=>a.distanceSq-b.distanceSq);
    let used=0,kept=0;
    for(const group of visible){
      if(group.distanceSq>20**2)break;
      if(used+group.roomPositions.length>MAX_ACTIVE_ROOMS)continue;
      used+=group.roomPositions.length;
      visible[kept++]=group;
    }
    visible.length=kept;
  }

  hasType(type:number){return this.activeTypes.has(type);}
  activeRooms():readonly NativeInteriorRoom[]{return this.rooms;}
  retainLayouts():ActiveRoomLayouts|undefined{
    if(this.retained)return this.retained;
    if(this.activeGroups.length)return {area:this.area,groups:new Map(this.activeGroups.map(group=>[group.key,group.activeRooms!]))};
    return undefined;
  }
}
