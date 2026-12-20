import {FollowRegionProvider} from './FollowRegionProvider';
import {playerFilesForOutfit,type PlayerOutfit} from './readPlayerFiles';
import {WORLD_REGIONS} from './worldRegions';
import { relatedIplEntries } from './relatedIpls';
import { planSceneCollision } from './sceneCollision';
import { AnimationControls } from './AnimationControls';
import type { IdeAssociation } from './ide';
import type { ImgEntry } from './img';
import type { ModelTexture } from './modelTextures';
import type { ModelPreview } from './ModelPreview';
import type { DffModel } from './dff';
import { WorkshopArchive } from './workshopArchive';
import './workshop.css';
const get = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const input = get<HTMLInputElement>('model-file'), status = get('status');
const collisionControl = get<HTMLInputElement>('show-collision');
let preview: ModelPreview | undefined;
const animationControls = new AnimationControls();
const regionPreset=get<HTMLSelectElement>('scene-region-preset'),regionSource=get('scene-region-source');
regionPreset.append(...WORLD_REGIONS.map(region=>new Option(region.name,region.id)));
let folderRegionId='';
const clearRegionPreset=()=>{folderRegionId='';regionPreset.value='';regionSource.textContent='';};
const applyRegionPreset=()=>{
  const region=WORLD_REGIONS.find(region=>region.id===regionPreset.value);
  if(!region){clearRegionPreset();return;}
  folderRegionId=region.id;
  get<HTMLInputElement>('scene-region-enabled').checked=true;
  for(const axis of ['x','y','radius'] as const)get<HTMLInputElement>(`scene-region-${axis}`).value=String(region[axis]);
  get<HTMLInputElement>('placement-interior').value='0';
  get<HTMLInputElement>('scene-region-bounds').checked=!!region.includeCollisionBounds;
  const neighbors=region.neighbors?.length?` Add ${region.neighbors.map(d=>d+'.ipl').join(', ')} under Neighboring district static IPLs.`:'';
  regionSource.textContent=get<HTMLInputElement>('discover-districts').checked
    ? 'Load region from folder will find overlapping district sources at these coordinates. This preset selects the temporary weather row.'
    : get<HTMLInputElement>('world-folder').files?.length
    ? `Load region from folder will select ${[region.district,...(region.neighbors??[])].map(d=>d+'.ipl').join(', ')} and their matching archived streams.`
    : `Choose ${region.district}.ipl as the static IPL, load its model definitions, then select district streams.${neighbors} Assemble to load this bounded area of the map.`;
};
regionPreset.onchange=applyRegionPreset;
const customRegion=()=>{
 regionPreset.value='';const source=WORLD_REGIONS.find(region=>region.id===folderRegionId);
 if(get<HTMLInputElement>('discover-districts').checked){regionSource.textContent='District sources will be found from the supplied IPLs at these coordinates. The last preset still selects the temporary weather row.';return;}
 regionSource.textContent=source?`Custom area using ${[source.district,...(source.neighbors??[])].join(', ')}. Load region from folder uses the coordinates and radius below. Other district sources are not selected automatically.`:'';
};
get<HTMLInputElement>('world-folder').onchange=()=>{resetFolderSession();if(regionPreset.value)applyRegionPreset();else if(folderRegionId)customRegion();};
for(const id of ['scene-region-x','scene-region-y','scene-region-radius','scene-region-enabled','scene-region-bounds','discover-districts'])get(id).addEventListener('input',customRegion);
get('placement-interior').addEventListener('input',clearRegionPreset);

let pathWorker:Worker|undefined,pathSource:{file:File;region:import('./sceneRegion').SceneRegion}|undefined,pathsLoaded=false;
let routeWorker:Worker|undefined;
const routeControl=get<HTMLSelectElement>('preview-route'),routeNote=get('preview-route-status');
routeControl.append(...WORLD_REGIONS.map(region=>new Option(region.name,region.id)));
const resetRoute=()=>{routeWorker?.terminate();routeWorker=undefined;routeControl.value='';routeControl.disabled=true;routeNote.textContent='';};
routeControl.onchange=()=>{
 routeWorker?.terminate();routeWorker=undefined;preview?.setRoute(new Float32Array());routeNote.textContent='';
 const destination=WORLD_REGIONS.find(region=>region.id===routeControl.value);if(!destination||!pathSource)return;
 const current=routeWorker=new Worker(new URL('./model.worker.ts',import.meta.url),{type:'module'});
 routeNote.textContent='Finding road route locally…';
 current.onmessage=({data})=>{
  if(routeWorker!==current)return;current.terminate();routeWorker=undefined;
  if(data.error){routeNote.textContent=data.error;return;}
  const route=data.route;
  if(route.status!=='found'){routeNote.textContent=`Road route ${route.status} · ${route.missingReferences} unavailable references.`;return;}
  try{
   preview?.setRoute(route.positions);
   routeNote.textContent=`${route.steps} route segments · native length ${route.distance} · ${route.missingReferences} unavailable references. ${route.start.area}:${route.start.node} → ${route.end.area}:${route.end.node}. Magenta lines show the graph route from the loaded region's center to ${destination.name}; geometry outside the loaded region is not shown. These are node connections, not vehicle lane centers.`;
  }catch(error){routeNote.textContent=error instanceof Error?error.message:'Unable to preview route.';}
 };
 current.onerror=()=>{if(routeWorker!==current)return;current.terminate();routeWorker=undefined;routeNote.textContent='Route worker failed. Select a destination to retry.';};
 current.postMessage({action:'route',...pathSource,destination});
};
let sceneActive = false, scenePending = false;
let assembledRegion: import('./sceneRegion').SceneRegion | undefined;
let assembledEnvironment:import('./sceneEnvironment').SceneEnvironmentFiles|undefined;
let assembledModifiers:import('./timecycleBoxes').TimecycleBox[]=[];
let assembledDatasetIdentity:string|undefined;
let assembledParts: import('./scene').ScenePart[] | undefined;
let walkChannel: BroadcastChannel | undefined;
let followProvider:FollowRegionProvider|undefined;
let assembledFolder:{files:import('./worldFolder').WorldFolderFile[];regionId:string}|undefined;
let walkPopup:Window|null=null,walkReady=false;
const updateWalkButton=()=>{get<HTMLButtonElement>('update-walk-terrain').disabled=!walkReady||!walkPopup||walkPopup.closed||get<HTMLButtonElement>('walk-scene').disabled;};
let worker: Worker | null = null, ideWorker: Worker | null = null;
let folderWorker:Worker|undefined,folderIndexBuilds=0;
function preparePreview(current: Worker) {
  // Start the renderer download beside worker decoding. Allocate WebGL only for a
  // successful result still associated with the current selection.
  const runtime = !preview ? import('./ModelPreview') : undefined;
  void runtime?.catch(() => {});
  return async () => {
    const module = await runtime;
    if (worker !== current) return;
    if (!preview && module) preview = new module.ModelPreview(get('model-canvas'), collisionControl.checked);
    return preview;
  };
}
function resetFolderSession(){
 if(worker===folderWorker){worker=null;scenePending=false;}
 folderWorker?.terminate();folderWorker=undefined;folderIndexBuilds=0;
}
let associations = new Map<string, IdeAssociation>(), parents = new Map<string, string>();
let archiveFile: File | null = null, archiveEntries: ImgEntry[] = [];
let archiveSearch: WorkshopArchive | undefined;
const archivedModels = get<HTMLSelectElement>('archive-models'), archivedTextures = get<HTMLSelectElement>('archive-textures');
function selectedArchiveEntry(kind: 'placement' | 'collision' = 'placement') {
  const value = get<HTMLSelectElement>(kind === 'placement' ? 'archive-placements' : 'archive-collisions').value;
  return archiveFile && value !== '' && value !== '-1' ? archiveEntries[Number(value)] : undefined;
}
function listAuxiliaryEntries(kind: 'placement' | 'collision' = 'placement') {
  const query = get<HTMLInputElement>(`${kind}-search`).value, select = get<HTMLSelectElement>(kind === 'placement' ? 'archive-placements' : 'archive-collisions');
  const prior = select.value, extension = kind === 'placement' ? '.ipl' : '.col';
  const matches = archiveSearch?.search(extension, query).matches ?? [];
  select.replaceChildren(new Option(kind === 'placement' ? 'No archive placements' : 'No archive collision', '-1'), ...matches.map(e => new Option(e.entry.name, String(e.index))));
  select.value = matches.some(e => String(e.index) === prior) ? prior : '-1';
  if (kind === 'placement') {
    const streams = get<HTMLSelectElement>('scene-streamed-entries');
    const chosen = new Set([...streams.selectedOptions].map(option => option.value));
    const visible: { entry: ImgEntry; index: number }[] = [...matches];
    const visibleIndexes = new Set(visible.map(item => item.index));
    for (const value of chosen) {
      const index = Number(value), entry = archiveEntries[index];
      if (entry && !visibleIndexes.has(index)) visible.push({ entry, index });
    }
    streams.replaceChildren(...visible.map(({entry,index}) => new Option(entry.name, String(index), false, chosen.has(String(index)))));
  }
}
function resetCollisionPicker() { get('collision-archive-browser').hidden = true; get<HTMLSelectElement>('archive-collisions').replaceChildren(); get<HTMLInputElement>('collision-search').value = ''; }
function resetArchive(keepFileInput = false) {
  get<HTMLSelectElement>('scene-streamed-entries').replaceChildren();
  resetCollisionPicker();
  get('placement-archive-browser').hidden = true;
  get<HTMLSelectElement>('archive-placements').replaceChildren();
  archiveFile = null;
  archiveEntries = [];
  archiveSearch = undefined;
  get('archive-browser').hidden = true;
  if (!keepFileInput) get<HTMLInputElement>('model-archive').value = '';
  archivedModels.replaceChildren();
  archivedTextures.replaceChildren();
}
function listArchive(kind: 'model' | 'texture', selected?: number) {
  const select = kind === 'model' ? archivedModels : archivedTextures;
  const query = get<HTMLInputElement>(kind === 'model' ? 'model-search' : 'dictionary-search').value;
  const extension = kind === 'model' ? '.dff' : '.txd';
  const visible = archiveSearch?.search(extension, query, selected).matches ?? [];
  select.replaceChildren(...(kind === 'texture' ? [new Option('No archive dictionary', '-1')] : []), ...visible.map(({ entry, index }) => new Option(entry.name, String(index))));
  if (selected !== undefined && visible.some(e => e.index === selected)) select.value = String(selected);
  else select.selectedIndex = select.options.length ? 0 : -1;
  get<HTMLButtonElement>('load-archive-model').disabled = archivedModels.selectedIndex < 0;
}
function suggestDictionary() {
  const entry = archivedModels.selectedIndex >= 0 ? archiveEntries[Number(archivedModels.value)] : undefined;
  const association = entry ? associations.get(entry.name.toLowerCase().replace(/\.dff$/, '')) : undefined;
  const dictionary = association ? `${association.dictionary}.txd` : entry?.name.replace(/\.dff$/i, '.txd');
  const index = (dictionary ? archiveSearch?.find(dictionary) : undefined) ?? -1;
  get<HTMLInputElement>('dictionary-search').value = ''; listArchive('texture', index);
  get('dictionary-hint').textContent = !entry ? 'No matching models. Change the search or open another archive.' : association ? (index >= 0 ? `IDE model ${association.id} selects ${dictionary}.` : `IDE model ${association.id} requires ${dictionary}, which is absent from this archive. Add a separate TXD file.`) : index >= 0 ? 'A dictionary with the same filename is selected. Change it if this model uses another dictionary.' : 'No same-name dictionary found. Select the model’s dictionary or add a separate TXD file.';
}
function clear(keepFolder=false) { assembledFolder=undefined;get<HTMLInputElement>('follow-walk-region').disabled=true; if(!keepFolder||worker===folderWorker)resetFolderSession(); resetRoute(); get<HTMLInputElement>('preview-signal-time').disabled=true;get<HTMLInputElement>('preview-signal-time').value='0';get('preview-signal-clock').textContent='0.000 s'; pathWorker?.terminate();pathWorker=undefined;pathSource=undefined;pathsLoaded=false;get<HTMLInputElement>('preview-paths').checked=false;get<HTMLInputElement>('preview-paths').disabled=true;get('preview-path-status').textContent=''; get<HTMLButtonElement>('frame-region').disabled=true; get<HTMLInputElement>('preview-lod').checked=false;get<HTMLInputElement>('preview-lod').disabled=true; assembledEnvironment=undefined;assembledDatasetIdentity=undefined; animationControls.reset(); assembledModifiers=[]; assembledParts = undefined; assembledRegion = undefined; get<HTMLButtonElement>('walk-scene').disabled = true; get<HTMLButtonElement>('update-walk-terrain').disabled=true; sceneActive = scenePending = false; worker?.terminate(); worker = null; preview?.clear(); get('summary').textContent = get('warnings').textContent = get('metadata').textContent = ''; get<HTMLInputElement>('night').value = '0'; }
function load() {
  const entry = archiveFile && archivedModels.selectedIndex >= 0 ? archiveEntries[Number(archivedModels.value)] : undefined;
  const file = archiveFile ?? input.files?.[0]; if (!file || archiveFile && !entry) return;
  const name = entry ? `${archiveFile!.name} / ${entry.name}` : file.name; clear(); get<HTMLInputElement>('texture-file').disabled = false; status.textContent = `Reading ${name} locally…`;
  const current = worker = new Worker(new URL('./model.worker.ts', import.meta.url), { type: 'module' });
  const openPreview = preparePreview(current);
  current.onmessage = async ({ data }) => {
    if (worker !== current) return;
    current.terminate();
    if (data.error) { worker = null; status.textContent = data.error; return; }
    const model: DffModel = data.model;
    const decoded: ModelTexture[] = data.textures;
    try {
      const view = await openPreview();
      if (!view || worker !== current) return;
      view.load(model, decoded, data.placements, data.collision);
      animationControls.reset(data.placements ? undefined : view);
    } catch (error) {
      if (worker !== current) return;
      preview?.clear(); status.textContent = error instanceof Error ? error.message : 'Model preview failed.'; return;
    } finally {
      if (worker === current) worker = null;
    }
    status.textContent = `${name} loaded locally.`;
    const vertices = model.geometries.reduce((n, g) => n + g.positions.length / 3, 0), faces = model.geometries.reduce((n, g) => n + g.indices.length / 3, 0);
    get('summary').textContent = `${model.frames.length} frames · ${model.atomics.length} atomics · ${vertices} source vertices · ${faces} source triangles`;
    const bound = new Set(decoded.map(t => t.name.toLowerCase()));
    const textures = [...new Set(model.geometries.flatMap(g => g.materials.map(m => m.texture).filter(n => n && !bound.has(n.toLowerCase()))))];
    const skins = model.geometries.filter(g => g.skin).length;
    if (skins) get('summary').textContent += ` · ${skins} skinned geometries`;
    get('summary').textContent += ` · ${decoded.length} textures bound` + (data.placements ? ` · ${data.placements.length} placements` : '');
    get('warnings').textContent = [...model.warnings, ...(data.notices ?? []), ...decoded.filter(t => t.filter < 1 || t.filter > 6).map(t => `${t.name}: unknown filter previews as linear.`), ...decoded.filter(t => t.addressU === 4 || t.addressV === 4).map(t => `${t.name}: border addressing previews as edge clamp.`), ...(textures.length ? [`Unbound textures: ${textures.join(', ')}`] : [])].join('\n');
    get('metadata').textContent = (data.collisionSource ? `Collision source: ${data.collisionSource}\n` : '') + (data.placementSource ? `Placement source: ${data.placementSource}\n` : '') + (data.placements ? data.placements.map((p: import('./ipl').IplInstance, i: number) => `Placement ${i}: model ${p.modelId} · interior ${p.interior} · flags ${p.instanceType} · LOD ${p.lodIndex} · position ${p.position.join('/')} · quaternion ${p.rotation.join('/')}`).join('\n') + '\n\n' : '') + `Dictionary lookup: ${(data.dictionaryNames ?? []).join(' → ') || 'none'}\n\n` + model.frames.map((f, i) => `${i}: ${f.name} · parent ${f.parent}`).join('\n') + '\n\n' + model.geometries.map((g, i) => `Geometry ${i}: ${g.uvs.length} UV layers · ${g.nightColors ? 'day/night' : 'day'} colors\n${g.materials.map((m, j) => `  Material ${j}: RGBA ${m.color.join('/')} · ${m.texture || 'untextured'}`).join('\n')}`).join('\n');
  };
  current.onerror = () => { if (worker === current) { current.terminate(); worker = null; status.textContent = 'The model worker failed. Select the file again to retry.'; } };
  current.postMessage({ file, entry, clumpIndex: Number(get<HTMLInputElement>('model-clump').value), collisionEntry: selectedArchiveEntry('collision'), collisionFile: get<HTMLInputElement>('collision-file').files?.[0], placementEntry: selectedArchiveEntry(), placementFile: get<HTMLInputElement>('placement-file').files?.[0], interior: Number(get<HTMLInputElement>('placement-interior').value), modelId: associations.get((entry?.name ?? file.name).replace(/\.dff$/i, '').toLowerCase())?.id, parents: [...parents], textureEntry: archiveFile && archivedTextures.value !== '-1' ? archiveEntries[Number(archivedTextures.value)] : undefined, textureFile: get<HTMLInputElement>('texture-file').files?.[0] });
}
const clumpInput = get<HTMLInputElement>('model-clump');
input.onchange = () => { clumpInput.value = '0'; resetArchive(); load(); };
clumpInput.oninput = () => {
  if (clumpInput.value && clumpInput.validity.valid) load();
};
get<HTMLInputElement>('model-archive').onchange = () => {
  const file = get<HTMLInputElement>('model-archive').files?.[0]; if (!file) return;
  get<HTMLInputElement>('model-clump').value = '0';
  clear(); resetArchive(true); archiveFile = file; input.value = ''; get<HTMLInputElement>('texture-file').value = ''; get<HTMLInputElement>('texture-file').disabled = true;
  get<HTMLInputElement>('model-search').value = ''; get<HTMLInputElement>('dictionary-search').value = '';
  status.textContent = `Reading ${file.name} directory locally…`;
  const current = worker = new Worker(new URL('./model.worker.ts', import.meta.url), { type: 'module' });
  current.onmessage = ({ data }) => {
    if (worker !== current) return; current.terminate(); worker = null; scenePending = false;
    if (data.error) { status.textContent = data.error; return; }
    get<HTMLInputElement>('placement-search').value = ''; get<HTMLSelectElement>('archive-placements').replaceChildren();
    archiveEntries = data.entries;
    archiveSearch = new WorkshopArchive(archiveEntries);
    get('collision-archive-browser').hidden = false; listAuxiliaryEntries('collision'); get('placement-archive-browser').hidden = false; listAuxiliaryEntries(); get('archive-browser').hidden = false; listArchive('model'); suggestDictionary();
    const models = archiveSearch.count('.dff');
    const dictionaries = archiveSearch.count('.txd');
    get('archive-count').textContent = `${models} models · ${dictionaries} texture dictionaries · ${archiveEntries.length} total entries`;
    get<HTMLInputElement>('texture-file').disabled = models === 0;
    status.textContent = `${file.name} directory loaded. Choose a model to preview.`;
  };
  current.onerror = () => { if (worker === current) { current.terminate(); worker = null; status.textContent = 'The archive reader failed. Select the file again to retry.'; } };
  current.postMessage({ action: 'index', file });
};
get<HTMLInputElement>('model-search').oninput = () => {
  const previous = archivedModels.value;
  listArchive('model', previous === '' ? undefined : Number(previous));
  if (archivedModels.value === previous) return;
  clumpInput.value = '0';
  suggestDictionary();
};
get<HTMLInputElement>('dictionary-search').oninput = () => {
  const previous = archivedTextures.value;
  listArchive('texture', previous === '' ? undefined : Number(previous));
};
archivedModels.onchange = () => { get<HTMLInputElement>('model-clump').value = '0'; suggestDictionary(); };
get('load-archive-model').onclick = load;
get<HTMLInputElement>('texture-file').onchange = load;
get('remove-textures').onclick = () => { get<HTMLInputElement>('texture-file').value = ''; archivedTextures.value = '-1'; load(); };
get('clear').onclick = () => { get<HTMLInputElement>('player-files').value=''; get<HTMLInputElement>('world-folder').value=''; get<HTMLInputElement>('scene-district-files').value=''; clearRegionPreset(); get<HTMLInputElement>('scene-region-bounds').checked=false; get<HTMLInputElement>('model-clump').value = '0'; get<HTMLInputElement>('scene-region-enabled').checked = false; get<HTMLInputElement>('scene-texture-files').value = ''; get<HTMLInputElement>('collision-file').value = ''; get<HTMLInputElement>('scene-collision-files').value = ''; get<HTMLInputElement>('scene-all-collisions').checked = false; get<HTMLInputElement>('placement-file').value = ''; get<HTMLInputElement>('scene-streamed-files').value = ''; for (const option of get<HTMLSelectElement>('scene-streamed-entries').options) option.selected = false; get<HTMLInputElement>('static-placement-file').value = ''; get<HTMLInputElement>('placement-interior').value = '0'; resetDefinitions(); clear(); resetArchive(); input.value = ''; get<HTMLInputElement>('texture-file').value = ''; get<HTMLInputElement>('texture-file').disabled = true; status.textContent = 'Local model cleared.'; };
get<HTMLInputElement>('preview-signal-time').oninput=()=>{const milliseconds=Math.round(Number(get<HTMLInputElement>('preview-signal-time').value)*1000);preview?.setPathTime(milliseconds);get('preview-signal-clock').textContent=`${(milliseconds/1000).toFixed(3)} s`;};
get<HTMLInputElement>('preview-paths').onchange=()=>{
 const control=get<HTMLInputElement>('preview-paths');
 if(!control.checked||pathsLoaded){preview?.showPaths(control.checked);return;}
 if(!pathSource||pathWorker)return;
 const current=pathWorker=new Worker(new URL('./model.worker.ts',import.meta.url),{type:'module'});
 const note=get('preview-path-status');note.textContent='Reading native paths locally…';
 current.onmessage=({data})=>{
  if(pathWorker!==current)return;current.terminate();pathWorker=undefined;
  try{
   if(data.error)throw new Error(data.error);
   preview?.setPaths(data.paths,control.checked);pathsLoaded=true;get<HTMLInputElement>('preview-signal-time').disabled=false;preview?.setPathTime(Math.round(Number(get<HTMLInputElement>('preview-signal-time').value)*1000));
   const p=data.paths;note.textContent=`${p.land.length/6} land vehicle · ${p.pedestrian.length/6} pedestrian · ${p.water.length/6} water segments · ${p.oneWay.length/12} one-way arrows · ${p.signalGroups.length} signal anchors · ${p.areas}/64 areas · ${p.missingLinks} unresolved links. Cyan/yellow/blue lines and white one-way arrows show through surfaces; they are path connections, not lane curves. Colored dots show signal phases at path anchors, not lamp positions.`;
  }catch(error){control.checked=false;note.textContent=error instanceof Error?error.message:'Path preview failed.';}
 };
 current.onerror=()=>{if(pathWorker!==current)return;current.terminate();pathWorker=undefined;control.checked=false;note.textContent='Path worker failed. Toggle to retry.';};
 current.postMessage({action:'paths',...pathSource});
};
get('frame').onclick = () => preview?.frame();
get('frame-region').onclick = () => preview?.frame(assembledRegion);
get<HTMLInputElement>('preview-lod').onchange=()=>{
  const control=get<HTMLInputElement>('preview-lod');
  try{preview?.setLodVisibility(control.checked);}catch(error){control.checked=false;status.textContent=error instanceof Error?error.message:'Unable to preview LOD visibility.';}
};
get<HTMLInputElement>('night').oninput = event => preview?.night(Number((event.target as HTMLInputElement).value));
window.addEventListener('pagehide', event => {
  if (event.persisted) return;
  followProvider?.dispose();resetFolderSession(); routeWorker?.terminate();pathWorker?.terminate();animationControls.dispose(); walkChannel?.close(); ideWorker?.terminate(); worker?.terminate(); worker = null; preview?.dispose();
});

if (import.meta.env.DEV) Object.assign(window, { __modelPreview: { state: () => ({...preview?.snapshot(),folderIndexBuilds}) } });


const playerHelp=()=>{get('player-files-help').textContent='Required files: '+playerFilesForOutfit(get<HTMLSelectElement>('player-outfit').value as PlayerOutfit).join(', ');};
get<HTMLSelectElement>('player-outfit').onchange=playerHelp;playerHelp();
get('assemble-player').onclick=()=>{
  const files=[...(get<HTMLInputElement>('player-files').files??[])];
  if(!files.length){status.textContent='Select the local CJ body and clothing files first.';return;}
  clear();status.textContent='Assembling native CJ locally…';
  const current=worker=new Worker(new URL('./model.worker.ts',import.meta.url),{type:'module'});
  const openPreview = preparePreview(current);
  current.onmessage = async ({ data }) => {
    if (worker !== current) return;
    current.terminate();
    if (data.error) { worker = null; status.textContent = data.error; return; }
    try {
      const view = await openPreview();
      if (!view || worker !== current) return;
      view.load(data.model, data.textures, undefined, undefined, true);
      animationControls.reset(view, true);
    } catch (error) {
      if (worker !== current) return;
      preview?.clear(); status.textContent = error instanceof Error ? error.message : 'Player preview failed.'; return;
    } finally {
      if (worker === current) worker = null;
    }
    status.textContent='Native CJ assembled locally.';
    const model:DffModel=data.model;
    get('summary').textContent=`Native CJ · ${data.variant} · ${data.outfit} · ${model.geometries.reduce((n,g)=>n+g.positions.length/3,0)} vertices · ${model.geometries.reduce((n,g)=>n+g.indices.length/3,0)} triangles`;
    get('warnings').textContent=model.warnings.join('\n');
    get('metadata').textContent=`Player files: ${data.sourceFiles.join(', ')}\n${model.frames.length} frames · ${model.atomics.length} body parts\nTextures: ${data.textures.map((t:ModelTexture)=>t.name).join(', ')}\nNative shoulder correction is applied after animation sampling.`;
  };
  current.onerror=()=>{if(worker!==current)return;current.terminate();worker=null;status.textContent='Player worker failed. Retry assembly.';};
  current.postMessage({action:'player',files,variant:get<HTMLSelectElement>('player-variant').value,outfit:get<HTMLSelectElement>('player-outfit').value});
};

function resetDefinitions() {
  ideWorker?.terminate(); ideWorker = null; associations.clear(); parents.clear();
  get<HTMLInputElement>('ide-files').value = '';
  get('ide-status').textContent = 'IDE definitions can select the model’s named archive dictionary.';
}
get('remove-definitions').onclick = () => { resetDefinitions(); if (archiveFile) suggestDictionary(); };
get<HTMLInputElement>('ide-files').onchange = () => {
  const files = [...(get<HTMLInputElement>('ide-files').files ?? [])]; if (!files.length) return;
  ideWorker?.terminate(); associations.clear(); parents.clear(); if (archiveFile) suggestDictionary();
  get('ide-status').textContent = 'Reading model definitions locally…';
  const current = ideWorker = new Worker(new URL('./model.worker.ts', import.meta.url), { type: 'module' });
  current.onmessage = ({ data }) => {
    if (ideWorker !== current) return; current.terminate(); ideWorker = null;
    if (data.error) { get('ide-status').textContent = data.error; return; }
    associations = new Map(data.associations); parents = new Map(data.parents);
    get('ide-status').textContent = `${associations.size} model associations loaded from ${files.length} IDE files. ${parents.size} texture-parent links. Only dictionary associations are applied.`;
    if (archiveFile) suggestDictionary();
  };
  current.onerror = () => { if (ideWorker === current) { current.terminate(); ideWorker = null; get('ide-status').textContent = 'The definition reader failed. Select the files again.'; } };
  current.postMessage({ action: 'ide', files });
};

get('apply-placements').onclick = load;
get('select-district-streams').onclick = () => {
  const base = get<HTMLInputElement>('static-placement-file').files?.[0];
  if (!archiveFile || !base) { status.textContent = 'Select an IMG archive and a static IPL to find its district streams.'; return; }
  let indices: number[];
  try { indices = relatedIplEntries(base.name, archiveEntries); }
  catch (error) { status.textContent = error instanceof Error ? error.message : 'Cannot match district streams.'; return; }
  if (!indices.length) { status.textContent = `No archived IPL streams match ${base.name}. Existing selections were kept.`; return; }
  if (indices.length > 256) { status.textContent = 'This district exceeds the 256-stream scene limit. Select a smaller group manually.'; return; }
  clear();
  get<HTMLInputElement>('placement-file').value = '';
  get<HTMLInputElement>('scene-streamed-files').value = '';
  get<HTMLInputElement>('placement-search').value = base.name.slice(0, -4) + '_stream';
  get<HTMLSelectElement>('scene-streamed-entries').replaceChildren();
  listAuxiliaryEntries();
  const primary = get<HTMLSelectElement>('archive-placements');
  if (![...primary.options].some(option => option.value === String(indices[0]))) primary.add(new Option(archiveEntries[indices[0]].name, String(indices[0])));
  primary.value = String(indices[0]);
  const streams = get<HTMLSelectElement>('scene-streamed-entries');
  // Include every matched entry, even beyond the search display's first 200.
  streams.replaceChildren(...indices.slice(1).map(index => new Option(archiveEntries[index].name, String(index), false, true)));
  status.textContent = `${indices.length} archived streams selected for ${base.name}. Assemble archive scene to load this district.`;
};

get('remove-static-placements').onclick = () => { get<HTMLInputElement>('static-placement-file').value = ''; if (sceneActive || scenePending) get('assemble-scene').click(); };
get<HTMLInputElement>('placement-search').oninput = () => listAuxiliaryEntries();
get<HTMLInputElement>('collision-search').oninput = () => listAuxiliaryEntries('collision');
get('remove-placements').onclick = () => { get<HTMLSelectElement>('archive-placements').value = '-1'; get<HTMLInputElement>('placement-file').value = ''; get<HTMLInputElement>('scene-streamed-files').value = ''; for (const option of get<HTMLSelectElement>('scene-streamed-entries').options) option.selected = false; get<HTMLInputElement>('static-placement-file').value = ''; load(); };

function assembleScene(message:unknown,folder=false) {
  clear(folder); scenePending = true; status.textContent = 'Assembling local archive scene…';
  const reuse=folder?folderWorker:undefined;
  const current = worker = reuse??new Worker(new URL('./model.worker.ts', import.meta.url), { type: 'module' });
  if(folder)folderWorker=current;
  const openPreview = preparePreview(current);
  current.onmessage = async ({ data }) => {
    if (worker !== current) return;
    if (!folder) current.terminate();
    if (data.error) {
      worker = null; scenePending = false;
      if (folder && !data.folderReady) resetFolderSession();
      status.textContent = data.error;
      return;
    }
    if (folder) folderIndexBuilds = data.folderIndexBuilds;
    const parts: import('./scene').ScenePart[] = data.scene;
    try {
      const view = await openPreview();
      if (!view || worker !== current) return;
      view.loadScene(parts, data.region);
    } catch (error) {
      if (worker !== current) return;
      preview?.clear(); status.textContent = error instanceof Error ? error.message : 'Scene preview failed.'; return;
    } finally {
      if (worker === current) { worker = null; scenePending = false; }
    }
    if(data.sourceDistricts)regionSource.textContent=`Loaded district sources: ${data.sourceDistricts.join(', ')}.`;
    if(folder)assembledFolder=message as typeof assembledFolder;
    get<HTMLInputElement>('follow-walk-region').disabled=!assembledFolder||!data.region||data.region.radius<32||data.region.radius>1000;
    assembledDatasetIdentity=data.datasetIdentity;assembledEnvironment=data.environment; assembledModifiers=data.timecycleBoxes??[]; assembledParts = parts; assembledRegion = data.region; get<HTMLButtonElement>('walk-scene').disabled = data.omitted > 0 || planSceneCollision(parts).missing.length > 0; updateWalkButton();
    pathSource=data.pathSource;routeControl.disabled=!pathSource;get<HTMLInputElement>('preview-paths').disabled=!pathSource;
    get<HTMLInputElement>('preview-lod').disabled=false;
    get<HTMLButtonElement>('frame-region').disabled=!data.region;
    sceneActive = true; status.textContent = 'Archive scene assembled locally.';
    get('summary').textContent = `${parts.length} model types · ${data.requested - data.omitted} placements · ${data.omitted} omitted placements`;
    get('warnings').textContent = [...data.notices, ...parts.flatMap(p => [...p.notices, ...p.model.warnings].map(n => `${p.name}: ${n}`))].join('\n');
    get('metadata').textContent = `Regional timecycle modifiers (preview metadata; color/fog apply when walking with a local timecycle table): ${JSON.stringify(data.timecycleBoxes??[])}\n\n` + (data.collisionSource ? `Collision source: ${data.collisionSource}\n` : '') + `Placement source: ${data.placementSource}${data.staticPlacementSource ? `\nStatic LOD source: ${data.staticPlacementSource}` : ''}\n\n` + parts.map(p => `${p.name}: ${p.placements.length} placements · source indices ${p.sourceIndices?.join(', ') ?? 'unavailable'} · draw distance ${p.definition?.drawDistance ?? 'unavailable'} · flags ${p.definition?.flags ?? 'unavailable'}${p.definition?.timeOn !== undefined ? ` · hours ${p.definition.timeOn}–${p.definition.timeOff}` : ''} · dictionaries ${p.dictionaryNames.join(' → ') || 'none'} ${p.timeCounterpart ? ` · time counterpart ${p.timeCounterpart} (${parts.some(other => other.name.toLowerCase() === p.timeCounterpart!.toLowerCase()) ? 'loaded' : 'unavailable'})` : ''}${p.visibilityBounds ? ` · bounds radius ${p.visibilityBounds.bounds.radius} from ${p.visibilityBounds.sourceModel}${p.visibilityBounds.inherited ? ' (inherited)' : ''}` : ''} · placement keys ${p.sourceRefs?.map(r => `${r.namespace}:${r.index}`).join(', ') ?? 'unavailable'}`).join('\n') + '\n\n' + (data.lodLinks ?? []).map((link: {sourceIndex:number;targetIndex:number;sourceKey:string;targetKey:string;status:string}) => `LOD ${link.sourceIndex} → ${link.targetIndex}: ${link.status} (${link.sourceKey} → ${link.targetKey})`).join('\n');
  };
  current.onerror = () => { if (worker === current) { current.terminate(); worker = null; if(folder)resetFolderSession(); scenePending = false; status.textContent = 'Scene worker failed. Retry assembly.'; } };
  current.postMessage(reuse?{...(message as object),action:'world-folder-region',files:undefined}:message);
}

get('load-world-folder').onclick=()=>{
  const files=[...(get<HTMLInputElement>('world-folder').files??[])];
  if(!files.length){status.textContent='Select the local content folder first.';return;}
  if(!folderRegionId){status.textContent='Choose a named map region first to select its district sources.';return;}
  if(!get<HTMLInputElement>('scene-region-enabled').checked){status.textContent='Enable Limit scene area before loading from the content folder.';return;}
  const region={x:get<HTMLInputElement>('scene-region-x').valueAsNumber,y:get<HTMLInputElement>('scene-region-y').valueAsNumber,radius:get<HTMLInputElement>('scene-region-radius').valueAsNumber,includeCollisionBounds:get<HTMLInputElement>('scene-region-bounds').checked};
  assembleScene({action:'world-folder',regionId:folderRegionId,region,discoverDistricts:get<HTMLInputElement>('discover-districts').checked,files:files.map(file=>({path:file.webkitRelativePath,file}))},true);
};

get('assemble-scene').onclick = () => {
  const placementFile = get<HTMLInputElement>('placement-file').files?.[0];
  if (!archiveFile || !placementFile && !selectedArchiveEntry()) { status.textContent = 'Select an IMG archive and an IPL file to assemble a scene.'; return; }
  let additionalDistricts:import('./scenePlacements').ScenePlacementSources[];
  try{
    additionalDistricts=[...(get<HTMLInputElement>('scene-district-files').files??[])].map(staticPlacementFile=>{
      const entries=relatedIplEntries(staticPlacementFile.name,archiveEntries).map(index=>archiveEntries[index]);
      return entries.length?{file:archiveFile!,staticPlacementFile,placementEntry:entries[0],additionalPlacementEntries:entries.slice(1)}:{file:archiveFile!,placementFile:staticPlacementFile};
    });
  }catch(error){status.textContent=error instanceof Error?error.message:'Invalid neighboring district.';return;}
  assembleScene({ action: 'scene', additionalDistricts, region: get<HTMLInputElement>('scene-region-enabled').checked ? {x:Number(get<HTMLInputElement>('scene-region-x').value),y:Number(get<HTMLInputElement>('scene-region-y').value),radius:Number(get<HTMLInputElement>('scene-region-radius').value),includeCollisionBounds:get<HTMLInputElement>('scene-region-bounds').checked} : undefined, textureFiles: [...(get<HTMLInputElement>('scene-texture-files').files ?? [])], additionalPlacementFiles: [...(get<HTMLInputElement>('scene-streamed-files').files ?? [])], additionalPlacementEntries: [...get<HTMLSelectElement>('scene-streamed-entries').selectedOptions].map(option => archiveEntries[Number(option.value)]), additionalCollisionFiles: [...(get<HTMLInputElement>('scene-collision-files').files ?? [])], allArchiveCollisions: get<HTMLInputElement>('scene-all-collisions').checked, staticPlacementFile: get<HTMLInputElement>('static-placement-file').files?.[0], collisionEntry: selectedArchiveEntry('collision'), collisionFile: get<HTMLInputElement>('collision-file').files?.[0], file: archiveFile, placementFile, placementEntry: selectedArchiveEntry(), associations: [...associations.values()], parents: [...parents], interior: Number(get<HTMLInputElement>('placement-interior').value) });
};

collisionControl.onchange = () => preview?.showCollision(collisionControl.checked);
get('remove-collision').onclick = () => { get<HTMLSelectElement>('archive-collisions').value = '-1'; get<HTMLInputElement>('collision-file').value = ''; get<HTMLInputElement>('scene-collision-files').value = ''; get<HTMLInputElement>('scene-all-collisions').checked = false; if (sceneActive) get('assemble-scene').click(); else load(); };

get('walk-scene').onclick = () => {
  if (!assembledParts) return;
  walkReady=false;updateWalkButton();followProvider?.dispose();followProvider=undefined;walkChannel?.close(); const token = crypto.randomUUID(), parts = assembledParts, datasetIdentity=assembledDatasetIdentity,environment=assembledEnvironment, timecycleBoxes=assembledModifiers, preferredSpawn = assembledRegion ? {x:assembledRegion.x,z:-assembledRegion.y} : undefined;
  const channel = walkChannel = new BroadcastChannel(`scene-test-${token}`);
  const followRegion=assembledFolder&&assembledRegion&&get<HTMLInputElement>('follow-walk-region').checked&&!get<HTMLInputElement>('follow-walk-region').disabled?{...assembledRegion}:undefined;
  if(followRegion)followProvider=new FollowRegionProvider(channel,{...assembledFolder!,radius:followRegion.radius});
  channel.onmessage = ({ data }) => { if(data.type==='region-request'){followProvider?.request(data.id,data.region);return;} if (data.type === 'ready') channel.postMessage({ type: 'scene', parts,datasetIdentity, environment, timecycleBoxes, preferredSpawn,followRegion }); else if (data.type === 'installed'||data.type==='region-installed') {walkReady=true;updateWalkButton();if(data.type==='region-installed')status.textContent='Walk session terrain updated.';} else if(data.type==='region-error'){walkReady=true;updateWalkButton();status.textContent=`Walk session: ${data.message}`;} };
  const popup = walkPopup = window.open(`${import.meta.env.BASE_URL}?sceneTest=${encodeURIComponent(token)}`, '_blank');
  if (!popup) { channel.close(); status.textContent = 'Allow this site to open the imported-scene test window.'; }
};

get('update-walk-terrain').onclick=()=>{
  if(!assembledParts||!walkReady||!walkChannel||!walkPopup||walkPopup.closed){updateWalkButton();return;}
  walkReady=false;updateWalkButton();status.textContent='Updating the open walk session terrain…';
  walkChannel.postMessage({type:'replace-terrain',datasetIdentity:assembledDatasetIdentity,preservePosition:get<HTMLInputElement>('keep-walk-position').checked,parts:assembledParts,timecycleBoxes:assembledModifiers,preferredSpawn:assembledRegion?{x:assembledRegion.x,z:-assembledRegion.y}:undefined});
};
