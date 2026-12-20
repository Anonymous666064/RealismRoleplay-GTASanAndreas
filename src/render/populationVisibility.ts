import {Frustum,Matrix4,Sphere,type PerspectiveCamera} from 'three';
// Scratch state: this runs per pedestrian per substep and per script query, so it must not allocate.
const frustum=new Frustum(),viewProjection=new Matrix4(),sphere=new Sphere();
const lastView=new Matrix4(),lastProjection=new Matrix4();
let lastCoordinateSystem:PerspectiveCamera['coordinateSystem']|undefined,lastReversedDepth:boolean|undefined;
/** Browser spawn guard: native population generation is not fully reversed.
 * Reserve an expanded screen-space volume, including viewport edges. Never
 * publish a newly loaded population entity inside it. */
export function populationOutsideView(camera:PerspectiveCamera,point:{x:number;y:number;z:number},radius:number){
 // Script cameras can move between queries. Reuse the planes while the full camera transform and projection match.
 camera.updateWorldMatrix(true,false);
 const {matrixWorldInverse,projectionMatrix,coordinateSystem,reversedDepth}=camera;
 if(coordinateSystem!==lastCoordinateSystem||reversedDepth!==lastReversedDepth
    ||!lastView.equals(matrixWorldInverse)||!lastProjection.equals(projectionMatrix)){
  lastCoordinateSystem=coordinateSystem;lastReversedDepth=reversedDepth;
  lastView.copy(matrixWorldInverse);lastProjection.copy(projectionMatrix);
  frustum.setFromProjectionMatrix(viewProjection.multiplyMatrices(projectionMatrix,matrixWorldInverse),coordinateSystem,reversedDepth);
 }
 sphere.center.set(point.x,point.y,point.z);sphere.radius=radius;
 return !frustum.intersectsSphere(sphere);
}
