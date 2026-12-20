import {matrixFromNative,vectorFromNative} from '../core/nativeArrays';
import {assertNativeVehicleTerrainSupport} from './nativeVehicleTerrainSupport';
import {NativeCarReflection} from '../assets/nativeCarEnvMap';
import {stepWheelAnimation} from './nativeWheelAnimation';
import {bindNativeCarFrames,type NativeCarFrames} from '../render/nativeCarFrames';
import {bindNativeWheelAnimation,type WheelAnimationPoses} from '../render/nativeWheelAnimation';
import {NATIVE_CAR_WHEELS} from './nativeDriveContacts';
import {nativePhysicalAmbientState,setNativePhysicalLighting} from '../assets/nativeMaterial';
import type {NativePointLights} from '../world/nativePointLights';
import {nativeEnvCoefficients} from '../assets/nativeEnvMap';
import type RAPIER from '@dimforge/rapier3d-compat';
import {Group,Matrix4,Mesh,Vector3,type Scene} from 'three';
import {DOOR_NODES,MODEL_FLAG} from './nativeDoor';
import type {DffModel} from '../assets/dff';
import type {ColModel} from '../assets/col';
import type {VehicleIdeRecord} from '../assets/vehicleIde';
import type {ModelTexture} from '../assets/modelTextures';
import {modelObject} from '../assets/ModelObjects';
import {TexturePool} from '../assets/TexturePool';
import {prepareCarModel} from '../assets/prepareCarModel';
import {chooseVehicleExtras,vehicleExtraFrames,type TakeVehicleExtraSlots,type VehicleExtraSlots} from '../vehicle/nativeVehicleExtras';
import {bindNativeCarPaint,type NativeCarColors} from '../render/nativeCarPaint';
import {bindNativeCarLightMaterials,setCarLightState} from '../render/nativeCarLightMaterials';
import {bindNativeCarDirt} from '../render/nativeCarDirt';
import {requireAsset} from '../assets/binary';
import {interpolateVehiclePose} from '../render/vehiclePose';
import {nativeVehicleSuspension} from './nativeVehicleSuspension';
import {nativeSuspensionRestPose} from './nativeSuspensionRestPose';
import {applyNativeWheelRestPose} from '../render/nativeWheelRestPose';
import {bindNativeCarLod} from '../render/nativeCarLod';
import {bindNativeHovercraftVisuals} from '../render/nativeHovercraftVisuals';
import {resolveCarWheelFrames} from '../assets/carWheelFrames';
import {nativeWheelScale} from '../vehicle/nativeWheelScale';
import {installNativeVehicleBody} from './nativeVehicleBody';
import {NativeRaycastVehicle,type NativeRaycastPlayerInput} from './NativeRaycastVehicle';
import type {prepareHandling} from './nativeHandling';
import type {CarWheel} from './nativeDriveContacts';
import type {VehicleAnimGroupData} from '../assets/vehicleAnimGroups';
import type {FlyingHandling} from '../assets/flyingHandling';
// The chassis pose is composed before rendering. Imported frames have
// matrixAutoUpdate off. Only their animation and newly fitted parts can
// change the hierarchy while the chassis stays still.
class CarRoot extends Group {
  partsChanged=false;
  override updateMatrixWorld(force?:boolean){
    if(!force&&!this.matrixAutoUpdate&&!this.matrixWorldNeedsUpdate&&!this.partsChanged)return;
    // A seat or component query can clear a parent's dirty flag without
    // updating its children. Refresh the whole branch after a part moves.
    super.updateMatrixWorld(force||this.partsChanged);
    this.partsChanged=false;
  }
}

export interface NativeCarAssets {
  vehicle:VehicleIdeRecord;handling:ReturnType<typeof prepareHandling>;model:DffModel;collision:ColModel;textures?:ModelTexture[];
  wheelFrames?:Record<CarWheel,number>;colors?:NativeCarColors;lightTexture?:ModelTexture;lightsOnTexture?:ModelTexture;
  /** CVehicleModelInfo's extra component choice: the instance's random and CWeather's rainy state. */
  extraRandom?:()=>number;raining?:boolean;
  /** A stored car's two component slots. */
  componentsToUse?:VehicleExtraSlots;
  /** ChooseVehicleColour's carcols variation and its four palette indices. */
  colourIndices?:readonly [number,number,number,number];colourVariation?:number;
  /** CVehicleModelInfo's plate text and GetMapRegionPlateDesign's plateback (CCustomCarPlateMgr). */
  plate?:{text:string;design:number};
  /** The handling `^` row selected by the vehicle's anim group column. */
  animGroup?:VehicleAnimGroupData;
  /** Flight handling for the hovercraft's propeller and aerodynamic forces. */
  flyingHandling?:FlyingHandling;
}
/** Owned ordinary-car assembly. Asset associations must already be resolved.
 * Visuals clone the native wheel atomic and hide damaged variants; full component preprocessing remains pending. */
export function installNativeCar(world:RAPIER.World,scene:Scene,assets:NativeCarAssets,pose:Parameters<typeof installNativeVehicleBody>[3],contact:Parameters<typeof installNativeVehicleBody>[4],takeComponents?:TakeVehicleExtraSlots){
  // Traffic arrives during play. Validate the scene transform and its
  // ancestors without recomputing every character and vehicle in it.
  scene.updateWorldMatrix(true,false,true);
  requireAsset(scene.matrixWorld.equals(new Matrix4()),'Native car requires an untransformed scene root.');
  const wheelFrames=assets.wheelFrames??resolveCarWheelFrames(assets.model);
  const lines=nativeVehicleSuspension(assets.vehicle,assets.handling,assets.model,wheelFrames);
  // Each wheel's rest height (CVehicleModelInfo::GetWheelPosn's z), before hydraulics move the lines.
  const restWheelZ=Object.fromEntries(NATIVE_CAR_WHEELS.map(w=>[w,lines[w].start.z-assets.handling.values.suspensionUpperLimit])) as Record<CarWheel,number>;
  // The lines as the handling first sets them, which a car losing its hydraulics goes back to.
  const restLines=Object.fromEntries(NATIVE_CAR_WHEELS.map(w=>[w,{startZ:lines[w].start.z,spring:lines[w].springLength,lineLength:lines[w].lineLength}])) as Record<CarWheel,{startZ:number;spring:number;lineLength:number}>;
  const wheelPose=nativeSuspensionRestPose(lines,assets.handling.values.suspensionForce);
  let wheelCurrent=Object.fromEntries(NATIVE_CAR_WHEELS.map(wheel=>[wheel,{rotation:0,speed:0,steering:0,height:wheelPose.positions[wheel]}])) as WheelAnimationPoses;
  let wheelPrevious=structuredClone(wheelCurrent),wheelAnimation:ReturnType<typeof bindNativeWheelAnimation>|undefined;
  const basePrepared=prepareCarModel(assets.model,wheelFrames);
  // CVehicleModelInfo::CreateInstance: PreprocessHierarchy takes every `extra` atomic out of the clump and this
  // instance adds back at most the two its comps rules choose, so the rest of the model's extras never render.
  const extraFrames=vehicleExtraFrames(assets.model.frames);
  const override=extraFrames.length?(takeComponents?.()??assets.componentsToUse):undefined;
  const components=chooseVehicleExtras(assets.vehicle.components,extraFrames.length,assets.extraRandom,assets.raining,override);
  const firstExtraFrame=extraFrames[components[0]],secondExtraFrame=extraFrames[components[1]];
  // CVehicle::CarHasRoof (iOS 0x100479fd8) accepts either recorded slot when it names component zero.
  const hasRoof=(assets.handling.values.modelFlags&MODEL_FLAG.convertible)===0||components[0]===0||components[1]===0;
  const prepared={...basePrepared,atomics:basePrepared.atomics.map((a,i)=>{
    const name=assets.model.frames[a.frame].name;
    if(extraFrames.includes(a.frame)&&a.frame!==firstExtraFrame&&a.frame!==secondExtraFrame)return {...a,flags:0};
    return name.includes('_dam')?{...a,flags:assets.model.atomics[i]?.flags??a.flags}:a;
  })};
  const damagedFrames=new Map<string,import('three').Object3D>();
  // CAutomobile::SetDoorDamage/SetPanelDamage/SetBumperDamage visibility: doors show `_dam` only when damaged
  // (an opened door keeps its previous atomic); panels and bumpers show `_dam` from their first stage and vanish
  // at opened-damaged; not-present hides both.
  let componentStates:Record<string,number>={};
  const applyDamage=()=>{for(const part of parts.values())applyPartDamage(part);for(const [name,node] of damagedFrames){const base=name.replace(/_(ok|dam)$/,''),state=componentStates[base]??0,door=/^(door_|bonnet|boot)/.test(base),missing=state===4||!door&&state===3,damaged=door?state===2||state===3:state>0;node.visible=!missing&&(name.endsWith('_dam')?damaged:!damaged);}};
  const doorFrames:(import('three').Object3D|undefined)[]=[],doorPositions:Vector3[]=[];
  const physical=installNativeVehicleBody(world,assets.collision,assets.handling,pose,contact,assets.vehicle.id===530),root=new CarRoot();root.name=assets.vehicle.model;
  const ambient=nativePhysicalAmbientState(),reflection=new NativeCarReflection(),carEnv=reflection.state;let scorched=false;
  let lod:ReturnType<typeof bindNativeCarLod>|undefined;
  let hovercraftVisuals:ReturnType<typeof bindNativeHovercraftVisuals>|undefined;
  let paint:ReturnType<typeof bindNativeCarPaint>|undefined;
  let lights:ReturnType<typeof bindNativeCarLightMaterials>|undefined;
  let dirt:ReturnType<typeof bindNativeCarDirt>|undefined;
  let frames:NativeCarFrames;
  let visual:ReturnType<typeof modelObject>|undefined,controller:NativeRaycastVehicle|undefined,disposed=false;
  // The body and replacement parts can reference the same immutable plate, paint or shared vehicle raster.
  const texturePool=new TexturePool();
  /** The tuning parts drawn on the car (CVehicle::CreateUpgradeAtomic), each with its paint; and what the car's own
   * atomics were last given, which a part fitted later takes too. */
  /** How a part shows its component's damage: a replacement switches to its damaged atomic as the component's own
   * did; a part at an upgrade position stays intact (gone with the component), or, with a damaged copy, shows while the
   * component is intact, the copy (its damaged atomic, or its only one) while it is damaged. */
  type PartRole='replacement'|'position'|'intact'|'damaged';
  interface DrawnPart {paint:ReturnType<typeof bindNativeCarPaint>;ok:import('three').Object3D[];dam:import('three').Object3D[];
   /** The component the part hangs from, how it shows the component's damage, and the car's own atomics it replaced. */
   component?:string;role:PartRole;replaced:import('three').Object3D[];
   /** A wheel, drawn at every detail as the car's own wheels are. */
   everyDetail:boolean}
  const parts=new Map<ReturnType<typeof modelObject>,DrawnPart>();
  /** A part's intact or damaged atomic by its component's state, as the component's own (the rule below); gone with it. */
  const applyPartDamage=(part:DrawnPart)=>{
   const state=part.component?componentStates[part.component]??0:0,door=!!part.component&&/^(door_|bonnet|boot)/.test(part.component);
   const missing=state===4||!door&&state===3,damaged=door?state===2||state===3:state>0;
   const okShown=part.role==='position'||(part.role==='damaged'?damaged&&!part.dam.length:!damaged),damShown=part.role==='replacement'||part.role==='damaged'?damaged:false;
   for(const node of part.ok)node.visible=!missing&&okShown;for(const node of part.dam)node.visible=!missing&&damShown;
  };
  /** CVehicle::CreateUpgradeAtomic / CreateReplacementAtomic: one instance of a part at a frame. */
  const build=(model:DffModel,textures:ModelTexture[],frame:import('three').Object3D,role:PartRole,offsetX:number|undefined,component:string|undefined,replaced:import('three').Object3D[],everyDetail:boolean)=>{
   const part=modelObject(model,textures,undefined,texturePool,{worldLighting:true,ambient,carEnv});
   // The atomic's own frame is replaced by the upgrade position (or, for a replacement, the component's frame): the
   // part stands at the frame itself. A double exhaust's second copy has a frame of its own, the exhaust's x mirrored
   // (-2 times its offset from its parent).
   part.root.rotation.set(0,0,0);part.root.position.set(offsetX??0,0,0);part.root.updateMatrix();part.root.userData.nativePart=true;
   // CAtomicModelInfo::CreateInstance clones the atomic onto a new frame: none of the part file's own frames count.
   part.root.traverse(o=>{if(o.userData.nativeFrame!==undefined)o.matrix.identity();});
   frame.add(part.root);root.partsChanged=true;
   // CreateInstance gives the intact atomic, the damaged one only when asked (ms_bCreateDamagedVersion).
   const ok:import('three').Object3D[]=[],dam:import('three').Object3D[]=[];
   part.root.traverse(o=>{if(o.userData.nativeAtomic!==undefined)(/_dam$/i.test(o.parent?.name??'')?dam:ok).push(o);});
   const drawn:DrawnPart={paint:bindNativeCarPaint(part.materialBindings,assets.lightTexture),ok,dam,component,role,replaced,everyDetail};
   if(currentColors)drawn.paint.setColors(currentColors);
   part.setNight(currentNight);parts.set(part,drawn);applyPartDamage(drawn);if(currentAlpha<1)setAlpha(currentAlpha);
   part.root.visible=everyDetail||!lod||lod.detail==='high';
   return part;
  };
  let currentColors=assets.colors,currentNight=0,currentAlpha=1;
  /** CAutomobile::PreRender's scale on each wheel's frame for CVehicle::m_fWheelScale (nativeWheelScale): 1 for the
   * car's own wheels, the front wheel size while upgrade wheels are on. None for a model without both wheel sizes. */
  const wheelScalesFor=(wheelScale:number)=>{
   const v=assets.vehicle,flags=assets.handling.values.handlingFlags??0;if(v.frontWheelSize===undefined||v.rearWheelSize===undefined)return undefined;
   return Object.fromEntries(NATIVE_CAR_WHEELS.map(wheel=>[wheel,nativeWheelScale({frontSize:v.frontWheelSize!,rearSize:v.rearWheelSize!,rear:wheel.startsWith('rear'),wheelScale,handlingFlags:flags,modelId:v.id,vehicleType:v.type,wheelModel:(v.misc??-1)!==-1})])) as Record<CarWheel,{width:number;diameter:number}>;
  };
  let wheelScales=wheelScalesFor(1);
  let previous={...physical.body.translation()},previousRotation={...physical.body.rotation()};
  let placedOnRails=false;
  const dispose=()=>{if(disposed)return;disposed=true;root.removeFromParent();controller?.dispose();for(const part of parts.keys())part.dispose();parts.clear();visual?.dispose();physical.dispose();};
  const update=(alpha:number)=>{
    requireAsset(!disposed,'Native car is disposed.');requireAsset(Number.isFinite(alpha)&&alpha>=0&&alpha<=1,'Invalid vehicle interpolation fraction.');
    if(wheelAnimation?.update(wheelPrevious,wheelCurrent,alpha))root.partsChanged=true;
    if(hovercraftVisuals){hovercraftVisuals.update(alpha);root.partsChanged=true;}
    interpolateVehiclePose(root,{body:physical.body,previous,previousRotation},alpha);
  };
  try{
    controller=new NativeRaycastVehicle(world,physical.body,assets.handling,lines);
    visual=modelObject(prepared,assets.textures??[],undefined,texturePool,{worldLighting:true,ambient,carEnv});
    if(assets.flyingHandling){
      const {frontLeft,rearLeft,rearRight}=lines;
      hovercraftVisuals=bindNativeHovercraftVisuals(visual.root,{
        wheelbase:Math.fround(frontLeft.start.y-rearLeft.start.y),track:Math.fround(rearRight.start.x-rearLeft.start.x),
        restZ:assets.model.frames[wheelFrames.frontLeft].matrix[14],wheelRadius:frontLeft.radius,
      });
    }
    frames=bindNativeCarFrames(visual.root,wheelFrames);
    reflection.useModel(prepared);
    dirt=bindNativeCarDirt(visual.materialBindings);
    applyNativeWheelRestPose(frames,wheelPose.positions);
    wheelAnimation=bindNativeWheelAnimation(frames,wheel=>wheelScales?.[wheel]);
    if(assets.lightTexture)lights=bindNativeCarLightMaterials(visual.materialBindings,assets.lightTexture,assets.lightsOnTexture&&visual.textureMap(assets.lightsOnTexture.name));
    paint=bindNativeCarPaint(visual.materialBindings,assets.lightTexture);
    if(assets.colors)paint.setColors(assets.colors);
    lod=bindNativeCarLod(visual.root,prepared,wheelFrames);
    for(const [name,node] of frames.named){
      if(/_(ok|dam)$/.test(name)&&frames.named.has(name.replace(/_(ok|dam)$/,'_dam')))damagedFrames.set(name,node);
    }
    applyDamage();
    for(const name of DOOR_NODES){const frame=frames.named.get(name);doorFrames.push(frame);doorPositions.push(frame?new Vector3().setFromMatrixPosition(frame.matrix):new Vector3());}
    // The model's Z-up to Y-up turn never changes.
    visual.root.updateMatrix();visual.root.matrixAutoUpdate=false;
    root.add(visual.root);update(1);scene.add(root);
  }catch(error){dispose();throw error;}
  const axisVectors=[new Vector3(1,0,0),new Vector3(0,1,0),new Vector3(0,0,1)];
  const baseByMaterial=new Map<object,{opaque:boolean;opacity:number}>();
  /** CVisibilityPlugins::SetClumpAlpha: every material's own alpha scaled by the clump alpha (0 to 1). */
  const allBindings=()=>visual?[...visual.materialBindings,...[...parts.keys()].flatMap(part=>part.materialBindings)]:[];
  const setAlpha=(alpha:number)=>{
    if(!visual)return;const a=Math.max(0,Math.min(1,alpha));currentAlpha=a;
    for(const b of allBindings()){
      let base=baseByMaterial.get(b.material);if(!base){base={opaque:!b.material.transparent,opacity:Number.isFinite(b.material.opacity)?b.material.opacity:1};baseByMaterial.set(b.material,base);}
      b.material.opacity=base.opacity*a;const transparent=a<1||!base.opaque;
      // three compiles an opaque material with alpha forced to 1 and does not recompile when this flag flips.
      if(b.material.transparent!==transparent){b.material.transparent=transparent;b.material.needsUpdate=true;}
    }
  };
  return {root,components,hasRoof,setComponentDamage(states:Record<string,number>){componentStates={...states};applyDamage();},body:physical.body,sources:physical.sources,dispose,update,setAlpha,materialBindings:allBindings,
    stepHovercraftVisuals(speed:number,timeStep:number,forwardSpeed:number,rightSpeed:number){
      hovercraftVisuals?.step(speed,timeStep,wheelCurrent,forwardSpeed,rightSpeed);
    },
    /** What CAutomobile::PlaceOnRoadProperly reads: the front wheel line's y, the rear one's (negated), and
     * m_fFrontHeightAboveRoad and m_fRearHeightAboveRoad (SetupSuspensionLines, at rest). */
    roadPose:{frontY:lines.frontLeft.start.y,rearY:-lines.rearRight.start.y,frontHeight:wheelPose.frontHeight,rearHeight:wheelPose.rearHeight} as const,
    /** CVehicle::CreateUpgradeAtomic (0x6D3510, reversed): a tuning part's atomic under the car, its frame taking the
     * upgrade position the model's `frameName` frame gives (that frame's own matrix, under the component it hangs
     * from), lit, reflecting, painted and faded as the car's own atomics are. The returned call takes it off. */
    attachPart(model:DffModel,textures:ModelTexture[],frameName:string,options:{replace?:boolean;offsetX?:number;everyDetail?:boolean;damagedFrame?:string}={}){
     const frame=frames.named.get(frameName);if(!frame||disposed)return undefined;
     // CVehicle 0x100480d44's callbacks (0x10048171c, recursing through 0x1004817a8): a replacement destroys every
     // atomic on the component's frame and below it, the car's own and an earlier part's alike; here the car's own are
     // hidden while it stands (and the caller takes the earlier part off).
     const replaced:import('three').Object3D[]=[];
     if(options.replace){
      const walk=(node:import('three').Object3D)=>{
       if(node.userData.nativePart)return;
       if(node.userData.nativeAtomic!==undefined){if(!node.userData.nativeReplaced)node.userData.nativeShownBefore=node.visible;node.userData.nativeReplaced=(node.userData.nativeReplaced??0)+1;node.visible=false;replaced.push(node);}
       for(const child of node.children)walk(child);
      };
      walk(frame);
     }
     const holder=options.replace?frame:frame.parent,component=holder?.name.endsWith('_dummy')?holder.name.slice(0,-6):undefined;
     // CVehicle::AddUpgrade: a part at an upgrade position on a component other than the chassis gets a damaged copy
     // (CreateUpgradeAtomic asked for the damaged version) at the position's _dam twin, the two shown by the
     // component's damage as its own atomics are.
     const damagedFrame=!options.replace&&component&&options.damagedFrame?frames.named.get(options.damagedFrame)??frame:undefined;
     const role:PartRole=options.replace?'replacement':damagedFrame?'intact':'position';
     const built=[build(model,textures,frame,role,options.offsetX,component,replaced,!!options.everyDetail)];
     if(damagedFrame)built.push(build(model,textures,damagedFrame,'damaged',0,component,[],false));
     return ()=>{
      let removed=false;for(const part of built)if(parts.delete(part)){part.dispose();removed=true;}
      if(!removed)return;
      // The car's own atomics back as they were (the detail and damage passes then put them right).
      for(const node of replaced){const count=(node.userData.nativeReplaced??1)-1;if(count>0)node.userData.nativeReplaced=count;else{delete node.userData.nativeReplaced;node.visible=!!node.userData.nativeShownBefore;delete node.userData.nativeShownBefore;}}
      applyDamage();lod?.refresh();
     };
    },
    /** Native frame-local positions of the eDoors dummies, or undefined when the model lacks the frame. */
    doorPosition(index:number){return doorFrames[index]?doorPositions[index]:undefined;},
    /** CDoor::UpdateFrameMatrix: SetRotateKeepPos about the hinge axis in native frame space. */
    setDoorAngle(index:number,axis:number,angle:number){const frame=doorFrames[index];if(!frame)return;frame.matrix.makeRotationAxis(axisVectors[axis],angle).setPosition(doorPositions[index]);frame.matrixWorldNeedsUpdate=root.partsChanged=true;},
    /** CBouncingPanel::ProcessPanel output: the frame's rest matrix with native basis entries [column,row,value] overwritten. */
    setFrameBasis(name:string,entries:readonly [number,number,number][]){const frame=frames.named.get(name),index=frame?.userData.nativeFrame;if(!frame||!Number.isInteger(index))return false;matrixFromNative(frame.matrix,assets.model.frames[index].matrix);for(const [column,row,value] of entries)frame.matrix.elements[column*4+row]=value;frame.matrixWorldNeedsUpdate=root.partsChanged=true;return true;},
    hasFrame(name:string){return frames.named.has(name);},
    /** The four wheel frames' names (a wheel upgrade replaces the wheel on each). */
    wheelFrameNames(){return Object.fromEntries(NATIVE_CAR_WHEELS.map(wheel=>[wheel,assets.model.frames[wheelFrames[wheel]]?.name??''])) as Record<CarWheel,string>;},
    /** CVehicle::m_fWheelScale, which CAutomobile::PreRender's wheel frame scales follow. */
    setWheelScale(wheelScale:number){wheelScales=wheelScalesFor(wheelScale);if(wheelAnimation?.update(wheelPrevious,wheelCurrent,1))root.partsChanged=true;},
    /** RwFrameGetLTM(frame)->pos: the named frame's world position, renderer space. */
    frameWorldPosition(name:string){const frame=frames.named.get(name);if(!frame)return undefined;frame.updateWorldMatrix(true,false);return new Vector3().setFromMatrixPosition(frame.matrixWorld);},
    /** RwFrameGetMatrix(frame)->pos: the named frame's position relative to its parent, in native units. */
    nativeFramePosition(name:string){const index=frames.named.get(name)?.userData.nativeFrame;return Number.isInteger(index)?vectorFromNative(new Vector3(),assets.model.frames[index].matrix,12):undefined;},
    /** Detached copy of a component's currently visible atomics in native frame space, for flying components. */
    cloneComponent(name:string){const frame=frames.named.get(name);if(!frame)return;frame.updateWorldMatrix(true,true);const copy=new Group();frame.traverse(o=>{if(o!==frame&&o instanceof Mesh&&o.visible&&(o.parent===frame||o.parent?.visible)){const mesh=o.clone(false);mesh.matrixAutoUpdate=false;mesh.matrix.copy(new Matrix4().copy(frame.matrixWorld).invert().multiply(o.matrixWorld));copy.add(mesh);}});return copy.children.length?{object:copy,matrixWorld:frame.matrixWorld.clone()}:undefined;},
    setViewDistance(distanceSquared:number,generationMultiplier:number){
     requireAsset(!disposed,'Native car is disposed.');const result=lod!.update(distanceSquared,generationMultiplier);
     // The parts are high-detail atomics: the far _vlo model draws without them.
     for(const [part,drawn] of parts)part.root.visible=drawn.everyDetail?result.detail!=='culled':result.detail==='high';
     return result;},
    setColors(colors:NativeCarColors){requireAsset(!disposed,'Native car is disposed.');paint!.setColors(colors);currentColors=colors;for(const part of parts.values())part.paint.setColors(colors);},
    /** Accepted pedal braking lights the rear lamps; night lights enable both front and rear slots. */
    setLightState(brake:boolean,headlights:boolean,broken?:readonly boolean[]){if(lights)setCarLightState(lights,{brake,headlights,broken});},
    setNight(amount:number){requireAsset(!disposed,'Native car is disposed.');visual!.setNight(amount);currentNight=amount;for(const part of parts.keys())part.setNight(amount);},
    /** CCustomCarEnvMapPipeline's per-frame inputs: `lighting` is SetupLightingForEntity's multiplier (gSpecIntensity);
     * the body's native position, up and forward drive SHINE_CAM's u, v and SHINE_WAVE's offset. */
    setReflection(lighting:number){reflection.update(lighting,physical.body.translation(),physical.body.rotation());},
    /** CVehicle::Render's SetDirtTextures for m_fDirtLevel (0 to 15). */
    setDirtLevel(level:number){dirt?.setLevel(level);},
    /** RpAtomicSetFlags(wheel atomic, 0): the wheel drawn at that corner stops rendering (BlowUpCar hides the left
     * front one as it flies off). */
    setWheelHidden(wheel:CarWheel,hidden:boolean){
     requireAsset(!disposed,'Native car is disposed.');
     // LOD and upgrade replacement own the meshes. Detachment hides their
     // common frame so neither can redraw a missing wheel on the next pass.
     frames.wheels[wheel].visible=!hidden;
    },
    /** bRenderScorched: CRenderer::SetupLightingForEntity lights a wreck by WorldReplaceNormalLightsWithScorched
     * alone, a 0.18 grey ambient with no directional or point lights, and the pipeline draws no reflection pass. */
    setScorched(on:boolean){
     requireAsset(!disposed,'Native car is disposed.');scorched=on;carEnv.enabled.value=!on;
     visual!.root.traverse(o=>{if(o instanceof Mesh)for(const m of Array.isArray(o.material)?o.material:[o.material]){const env=nativeEnvCoefficients.get(m);if(env)env.value=on?0:env.base;}});
     if(on){ambient.color.value.set(.18,.18,.18);ambient.enabled.value=true;ambient.directMultiplier.value=0;ambient.extraLights.count.value=0;}
    },
    setAmbient(rgb:readonly number[]|undefined,multiplier=1,contactMultiplier=1,lights?:NativePointLights){
      requireAsset(!disposed,'Native car is disposed.');if(scorched)return 1;
      requireAsset(Number.isFinite(multiplier)&&multiplier>=0&&Number.isFinite(contactMultiplier)&&contactMultiplier>=0&&(!rgb||rgb.length===3&&rgb.every(v=>Number.isFinite(v)&&v>=0&&Number.isFinite(v*multiplier))),'Invalid native car ambient lighting.');
      return setNativePhysicalLighting(ambient,rgb,multiplier,contactMultiplier,root,lights);
    },
    assertTerrainSupport(handles:Iterable<number>){requireAsset(!disposed,'Native car is disposed.');return assertNativeVehicleTerrainSupport(world,handles,physical.body,Object.values(lines));},
    snapshot(){return controller!.snapshot();},
    nitrousControl(...args:Parameters<NativeRaycastVehicle['nitrousControl']>){requireAsset(!disposed,'Native car is disposed.');controller!.nitrousControl(...args);},
    get nitro(){return controller!.nitro;},
    /** HydraulicControl's inputs: the collision's lowest sphere bottom (0 at most), each wheel's rest height (the
     * frame the line hangs from) and the front wheel's radius, which every hydraulic line takes. */
    hydraulicBasis(){
     const spheres=assets.collision.spheres;let lowest=0;for(const s of spheres)lowest=Math.min(lowest,s.center[2]-s.radius);
     return {lowestSphereZ:lowest,wheelZ:{...restWheelZ},frontRadius:lines.frontLeft.radius};
    },
    /** A suspension line set `upper` over its wheel with `spring` of travel, in the physics and the drawn wheel. */
    setSuspensionLine(wheel:CarWheel,startZ:number,spring:number,lineLength:number){
     requireAsset(!disposed,'Native car is disposed.');
     const l=lines[wheel];l.start.z=startZ;l.end.z=startZ-lineLength;l.springLength=spring;l.lineLength=lineLength;
     controller!.setSuspensionLine(wheel,startZ,spring,lineLength);
    },
    /** Every suspension line back where the handling first put it. */
    restoreSuspensionLines(){for(const wheel of NATIVE_CAR_WHEELS){const r=restLines[wheel];this.setSuspensionLine(wheel,r.startZ,r.spring,r.lineLength);}},
    fitEndlessNitro(){requireAsset(!disposed,'Native car is disposed.');controller!.fitEndlessNitro();},
    wheelSnapshot(){return structuredClone(wheelCurrent);},
    /** The pose the render interpolates from, taken now: a step that moves the car by other means than stepPlayer (a
     * recording, which holds the body kinematic) must still mark where the step began, or the car is drawn part way
     * back to wherever it last stepped. */
    markStepStart(preserveRailPlacement=false){
      requireAsset(!disposed,'Native car is disposed.');
      if(!preserveRailPlacement||!placedOnRails){
        previous={...physical.body.translation()};previousRotation={...physical.body.rotation()};
      }
      placedOnRails=false;wheelPrevious=wheelCurrent;
    },
    /** A car on rails (STATUS_SIMPLE) is placed rather than simulated: the render interpolates from where it was. */
    placeOnRails(position:{x:number;y:number;z:number},rotation:{x:number;y:number;z:number;w:number},velocity:{x:number;y:number;z:number}){
      requireAsset(!disposed,'Native car is disposed.');
      previous={...physical.body.translation()};previousRotation={...physical.body.rotation()};
      placedOnRails=true;
      physical.body.setTranslation(position,false);physical.body.setRotation(rotation,false);physical.body.setLinvel(velocity,false);physical.body.setAngvel({x:0,y:0,z:0},false);
    },
    stepPlayer(seconds:number,input:NativeRaycastPlayerInput,alreadySkidding:boolean,options?:Parameters<NativeRaycastVehicle['stepPlayer']>[3]){
      placedOnRails=false;
      requireAsset(!disposed,'Native car is disposed.');
      const position={...physical.body.translation()},rotation={...physical.body.rotation()};
      const result=controller!.stepPlayer(seconds,input,alreadySkidding,options);
      const next={} as WheelAnimationPoses;
      for(const wheel of NATIVE_CAR_WHEELS){const line=lines[wheel];next[wheel]=stepWheelAnimation(wheelCurrent[wheel],{
        timeStep:Math.fround(seconds*50),state:result.state.wheels[wheel],forwardSpeed:result.contacts[wheel]?.forwardSpeed??0,radius:line.radius,
        contactCount:result.state.drivetrain.contacts[wheel],driven:assets.handling.values.driveType==='4'||(wheel.startsWith('front')?assets.handling.values.driveType==='F':assets.handling.values.driveType==='R'),
        acceleration:result.tires.acceleration,steering:result.steering![wheel],startHeight:line.start.z,springLength:line.springLength,compression:result.sampled.compression[wheel],
      });}
      wheelPrevious=wheelCurrent;wheelCurrent=next;previous=position;previousRotation=rotation;return result;
    },
  };
}
