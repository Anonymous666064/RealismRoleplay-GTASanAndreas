import {nativeRasterOutput} from './nativeRasterOutput';
import { MeshLambertMaterial, Vector3, type MeshLambertMaterialParameters } from 'three';
import {nativeVertexLighting} from './nativeVertexLighting';
import {nativeScorchedUniform} from './nativeScorched';
import {MAX_ENTITY_LIGHTS,nativeEntityAmbientChannel,nativeExtraLightState,type NativeExtraLightState,type NativePointLights} from '../world/nativePointLights';
/** `direct` at 0 or above replaces the scene's directional lights with one light of that colour shining from the
 * world `direction` (SetBrightMarkerColours' fixed directional). */
export const nativeAmbientState = () => ({enabled:{value:false},directMultiplier:{value:1},color:{value:new Vector3()},direct:{value:-1},direction:{value:new Vector3(0,1,0)}});
export type NativeAmbientState = ReturnType<typeof nativeAmbientState> & {extraLights?:NativeExtraLightState};
export const nativePhysicalAmbientState=()=>({...nativeAmbientState(),extraLights:nativeExtraLightState()});

export function setNativeEntityAmbient(state:NativeAmbientState,rgb:readonly number[]|undefined,multiplier:number,contact:number,area:number,darkening=1){
  if(darkening!==1){multiplier=Math.fround(multiplier*darkening);contact=Math.fround(contact*darkening);}
  if(rgb)state.color.value.set(nativeEntityAmbientChannel(rgb[0],multiplier,area),
    nativeEntityAmbientChannel(rgb[1],multiplier,area),nativeEntityAmbientChannel(rgb[2],multiplier,area));
  state.enabled.value=!!rgb;
  state.directMultiplier.value=contact;
}

export function setNativePhysicalLighting(state:ReturnType<typeof nativePhysicalAmbientState>,rgb:readonly number[]|undefined,
  multiplier:number,contact:number,root:{visible:boolean;position:Vector3},lights?:NativePointLights){
  let darkening=1;
  if(root.visible&&lights?.count)darkening=lights.sample(root.position,state.extraLights,root);
  else state.extraLights.count.value=0;
  setNativeEntityAmbient(state,rgb,multiplier,contact,lights?.area??0,darkening);
  return darkening;
}
/** Generic native prelight and scene lighting saturate at vertices, before
 * interpolation, material/texture modulation and fog. */
export function nativeLitMaterial(parameters: MeshLambertMaterialParameters, surface: number[], ambient:NativeAmbientState = nativeAmbientState()) {
  const material = new MeshLambertMaterial(parameters);
  // RpMaterialSetSurfaceProperties can change them later (a lit car lamp's gLightSurfProps).
  const nativeSurface = { ambient: { value: surface[0] }, diffuse: { value: surface[2] } };
  material.userData.nativeSurface = nativeSurface;
  material.onBeforeCompile = function(shader) {
    shader.uniforms.nativeRenderScorched=nativeScorchedUniform(this);
    shader.uniforms.nativeContactMultiplier = ambient.directMultiplier;
    shader.uniforms.nativeAmbientEnabled = ambient.enabled;
    shader.uniforms.nativeAmbientColor = ambient.color;
    shader.uniforms.nativeAmbient = nativeSurface.ambient;
    shader.uniforms.nativeDiffuse = nativeSurface.diffuse;
    shader.uniforms.nativeDirectOverride = ambient.direct;
    shader.uniforms.nativeDirectDirection = ambient.direction;
    const declarations='uniform bool nativeRenderScorched; uniform float nativeContactMultiplier; uniform bool nativeAmbientEnabled; uniform vec3 nativeAmbientColor;\nuniform float nativeAmbient; uniform float nativeDiffuse; uniform float nativeDirectOverride; uniform vec3 nativeDirectDirection; varying vec3 vNativeLight;\n';
    const lights=ambient.extraLights;
    if(lights){
      shader.uniforms.nativeExtraLightCount=lights.count;
      shader.uniforms.nativeExtraLightDirections=lights.directions;
      shader.uniforms.nativeExtraLightColors=lights.colors;
    }
    const lightDeclarations=lights?`#define NATIVE_EXTRA_LIGHTS ${MAX_ENTITY_LIGHTS}
uniform int nativeExtraLightCount;
uniform vec3 nativeExtraLightDirections[NATIVE_EXTRA_LIGHTS];
uniform vec3 nativeExtraLightColors[NATIVE_EXTRA_LIGHTS];
`:'';
    shader.vertexShader=declarations+lightDeclarations+shader.vertexShader;
    shader.vertexShader=shader.vertexShader.replace('#include <common>','#include <common>\n#include <lights_pars_begin>')
      .replace('#include <fog_vertex>','#include <fog_vertex>\n'+nativeVertexLighting);
    shader.fragmentShader='varying vec3 vNativeLight;\n'+shader.fragmentShader;
    shader.fragmentShader=shader.fragmentShader.replace('#include <color_fragment>', `
      #ifdef USE_COLOR_ALPHA
        diffuseColor.a *= vColor.a;
      #endif
    `).replace('#include <lights_fragment_begin>','').replace('#include <lights_fragment_maps>','').replace('#include <lights_fragment_end>','')
      .replace('vec3 outgoingLight = reflectedLight.directDiffuse + reflectedLight.indirectDiffuse + totalEmissiveRadiance;',
        'vec3 outgoingLight = diffuseColor.rgb * vNativeLight + totalEmissiveRadiance;');
  };
  material.customProgramCacheKey = () => ambient.extraLights?'native-prelight-gouraud-v6-entity':'native-prelight-gouraud-v6';
  return nativeRasterOutput(material);
}
