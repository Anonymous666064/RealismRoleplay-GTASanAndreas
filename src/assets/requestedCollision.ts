import type {ColModel} from './col';
import type {IplInstance} from './ipl';

/** CColStore::RequestCollision tests the collection bounds with a 110-unit margin. */
export const REQUEST_COLLISION_REACH=110;

export interface CollisionRequestPoint {x:number;y:number;area:number}

export interface RequestedCollisionPlacement {
  key:string;
  name:string;
  placement:IplInstance;
  collision:ColModel;
}

export interface RequestedCollisionWindow {
  datasetIdentity:string;
  placements:RequestedCollisionPlacement[];
}
