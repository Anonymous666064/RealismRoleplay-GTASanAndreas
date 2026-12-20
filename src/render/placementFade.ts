import { AdditiveBlending, DoubleSide, Mesh, type Material, type Object3D, type Color } from 'three';
import {nativeAlphaReference} from './nativeAlphaReference';
import {setNativeScorched} from '../assets/nativeScorched';

/** The flag-dependent "normal" material copies of one model definition, shared by its placements in one interior:
 * they depend on nothing per placement, so one copy per source material serves every placement of the part
 * (CBaseModelInfo::SetBaseModelInfoFlags sets them once per model). The store that holds them disposes them. */
export interface SharedNormalMaterials { get(source: Material): Material | undefined; set(source: Material, material: Material): void }
/** Normal copies outlive the window that made them: kept per source material, IDE flags and area, and disposed with
 * the source material (its model source is disposed once ModelObjectPool retires it for good). A window swap then
 * reuses the copies of every model it keeps instead of cloning them again, which three.js would also re-initialise
 * on the first frame after the swap. */
const persistentNormals = new WeakMap<Material, Map<string, Material>>();
export function persistentNormalMaterials(ideFlags: number, interior: number): SharedNormalMaterials {
  const key = `${ideFlags}:${interior}`;
  return {
    get: source => persistentNormals.get(source)?.get(key),
    set(source, material) {
      let copies = persistentNormals.get(source);
      if (!copies) {
        const owned = new Map<string, Material>(); copies = owned; persistentNormals.set(source, owned);
        const release = () => { source.removeEventListener('dispose', release); persistentNormals.delete(source); owned.forEach(copy => copy.dispose()); owned.clear(); };
        source.addEventListener('dispose', release);
      }
      copies.set(key, material);
    },
  };
}
/** Reusable per-placement overrides; original materials/textures remain shared and untouched. */
function placementFadeMaterials(root: Object3D, ideFlags = 0, interior = 0,worldRendering=false,sharedNormals?:SharedNormalMaterials) {
  const meshes: { mesh: Mesh; original: Material | Material[]; order: number; normal?: Material | Material[]; faded?: Material | Material[] }[] = [];
  root.traverse(object => { if (object instanceof Mesh) meshes.push({ mesh: object, original: object.material, order: object.renderOrder }); });
  const copies = new Map<Material, Material>();
  const ownNormals = sharedNormals ? undefined : new Map<Material, Material>(), normalCopies = sharedNormals ?? ownNormals!;
  const clone = (source: Material) => {
    // clone() round-trips userData through JSON, which would serialise the env texture: it is carried over by hand.
    const env = source.userData.nativeEnv;
    if (env) delete source.userData.nativeEnv;
    const material = source.clone();
    if (env) source.userData.nativeEnv = material.userData.nativeEnv = env;
    material.onBeforeCompile = source.onBeforeCompile; material.onBeforeRender = source.onBeforeRender; material.customProgramCacheKey = source.customProgramCacheKey;
    return material;
  };
  if (worldRendering || ideFlags & (0x200000 | 0x4 | 0x40)) {
    const normal = (source: Material) => {
      let material = normalCopies.get(source);
      if (!material) {
        material = clone(source);
        if(worldRendering&&!('nativeDepthWrite' in material.userData)&&(ideFlags&0x4||!interior&&!(ideFlags&0x1))){
          material.depthWrite=!(ideFlags&0x40);
          // Known exterior non-road pass. Road/interior startup state is separate.
          nativeAlphaReference(material,interior||ideFlags&0x40?0:ideFlags&0x4?100:140);
        }
        if (ideFlags & 0x40) material.depthWrite = false;
        if (ideFlags & 0x200000) { material.side = DoubleSide; material.forceSinglePass = true; }
        if (ideFlags & 0x4) { material.transparent = true; material.alphaTest = interior || ideFlags & 0x40 ? 0 : 100/255; if (ideFlags & 0x40) material.depthWrite = false; }
        if ('nativeDepthWrite' in material.userData) {
          material.userData.nativeDepthWrite = !(ideFlags & 0x40);
          if (ideFlags & 0x4) material.userData.nativeAlphaTest = material.alphaTest;
        }
        normalCopies.set(source, material);
      }
      return material;
    };
    for (const entry of meshes) {
      entry.normal = Array.isArray(entry.original) ? entry.original.map(normal) : normal(entry.original);
      entry.mesh.material = entry.normal;
    }
  }
  let last = 255, lastFading = false, disposed = false,scorched=false;
  const drawLast=!!(ideFlags&0x4);
  let sortedDistance:number|undefined;
  const scorchedCopies=new Map<Material,Material>();
  const applyScorched=()=>{
    const select=(source:Material)=>{
      if(!scorched)return source;
      let material=scorchedCopies.get(source);
      if(!material){material=clone(source);setNativeScorched(material,true);scorchedCopies.set(source,material);}
      material.opacity=source.opacity;material.visible=source.visible;material.transparent=source.transparent;
      return material;
    };
    for(const entry of meshes){const base=(lastFading?entry.faded:entry.normal)??entry.normal??entry.original;entry.mesh.material=scorched?(Array.isArray(base)?base.map(select):select(base)):base;}
  };
  const slotAlpha = new Map<number, number>();
  const copy = (source: Material) => {
    let material = copies.get(source);
    if (!material) {
      material = clone(source);
      material.transparent = true; material.alphaTest = 0;
      if(worldRendering&&!('nativeDepthWrite' in material.userData)){material.depthWrite=!(ideFlags&0x40);nativeAlphaReference(material,0);}
      // SetBaseModelInfoFlags + VisibilityPlugins::RenderEntity/SetupRenderFadingAtomic.
      if (ideFlags & 0x8) material.blending = AdditiveBlending;
      if (ideFlags & 0x40) material.depthWrite = false;
      if (ideFlags & 0x200000) { material.side = DoubleSide; material.forceSinglePass = true; }
      const rgb = source.userData.nativeFadeColor;
      if (rgb && 'color' in material) (material.color as Color).setRGB(rgb[0], rgb[1], rgb[2]);
      if ('nativeDepthWrite' in material.userData) { material.userData.nativeDepthWrite = !(ideFlags & 0x40); material.userData.nativeAlphaTest = 0; }
      copies.set(source, material);
    }
    return material;
  };
  return {
    /** CPhysical::bRenderScorched on one placement, isolated from siblings and shared normal/fade materials. */
    setScorched(state:boolean){if(disposed||state===scorched)return;scorched=state;applyScorched();},
    setDistance(distance: number) {
      if (disposed) return;
      if (!Number.isFinite(distance) || distance < 0) throw new Error('Placement render distance must be finite and nonnegative.');
      const sort=lastFading||drawLast?distance:undefined;
      if(sort===sortedDistance)return;
      sortedDistance=sort;
      for(const entry of meshes)entry.mesh.renderOrder=sort===undefined?entry.order:-sort;
    },
    setAlpha(alpha: number, fading = alpha < 255) {
      if (disposed) return;
      if (!Number.isInteger(alpha) || alpha < 0 || alpha > 255) throw new Error('Placement fade alpha must be a byte.');
      if (last === alpha && lastFading === fading) return; last = alpha; lastFading = fading;
      for (const entry of meshes) {
        if (!fading) entry.mesh.material = entry.normal ?? entry.original;
        else {
          if (!entry.faded) {
            entry.faded = Array.isArray(entry.original) ? entry.original.map(copy) : copy(entry.original);
            if (Array.isArray(entry.faded)) for (const [slot, value] of slotAlpha) { const m = entry.faded[slot]; if (m) { m.transparent = true; m.visible = value > 0; } }
          }
          entry.mesh.material = entry.faded;
        }
      }
      for (const [source, material] of copies) material.opacity = Math.min(source.opacity, alpha / 255);
      // A material slot with its own alpha fades from it.
      if (fading) for (const entry of meshes) if (Array.isArray(entry.faded)) for (const [slot, value] of slotAlpha) { const m = entry.faded[slot]; if (m) m.opacity = Math.min(value, alpha / 255); }
      if(scorched)applyScorched();
    },
    /** RpMaterialGetColor(material)->alpha for one material slot of this placement's meshes (CTagManager::RenderTagForPC
     * sets slot 1, the player's tag, to the tag's alpha). Normal and faded copies both keep it. */
    setMaterialAlpha(slot: number, alpha: number) {
      if (disposed) return;
      slotAlpha.set(slot, alpha / 255);
      for (const entry of meshes) for (const materials of [entry.normal, entry.faded]) {
        const material = Array.isArray(materials) ? materials[slot] : undefined;
        if (material) { material.transparent = true; material.opacity = alpha / 255; material.visible = alpha > 0; }
      }
      if(scorched)applyScorched();
    },
    dispose() {
      if (disposed) return; disposed = true;
      meshes.forEach(entry => { entry.mesh.material = entry.original; entry.mesh.renderOrder = entry.order; });
      copies.forEach(material => material.dispose()); copies.clear();
      scorchedCopies.forEach(material=>material.dispose());scorchedCopies.clear();
      if (ownNormals) { ownNormals.forEach(material => material.dispose()); ownNormals.clear(); }
    },
  };
}

/** One entity's render policy. Changing bDrawLast rebuilds its material selection while retaining fade,
 * per-slot alpha and scorched state; shared source materials and geometry stay owned by their original model. */
export function placementFade(root:Object3D,ideFlags=0,interior=0,worldRendering=false,sharedNormals?:SharedNormalMaterials){
 let flags=ideFlags,current=placementFadeMaterials(root,flags,interior,worldRendering,sharedNormals),disposed=false,alpha=255,fading=false,scorched=false,distance:number|undefined;
 const slotAlpha=new Map<number,number>();
 return {
  setDrawLast(state:boolean){
   if(disposed)return;const next=state?flags|4:flags&~4;if(next===flags)return;
   current.dispose();flags=next;
   const shared=sharedNormals?(flags===ideFlags?sharedNormals:persistentNormalMaterials(flags,interior)):undefined;
   current=placementFadeMaterials(root,flags,interior,worldRendering,shared);
   for(const [slot,value] of slotAlpha)current.setMaterialAlpha(slot,value);
   current.setAlpha(alpha,fading);current.setScorched(scorched);if(distance!==undefined)current.setDistance(distance);
  },
  setDistance(value:number){if(disposed)return;current.setDistance(value);distance=value;},
  setAlpha(value:number,isFading=value<255){if(disposed)return;current.setAlpha(value,isFading);alpha=value;fading=isFading;},
  setMaterialAlpha(slot:number,value:number){if(disposed)return;current.setMaterialAlpha(slot,value);slotAlpha.set(slot,value);},
  setScorched(state:boolean){if(disposed)return;current.setScorched(state);scorched=state;},
  dispose(){if(disposed)return;disposed=true;current.dispose();},
 };
}
