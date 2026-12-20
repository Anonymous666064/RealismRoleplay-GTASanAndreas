import { LocalTimecycle } from '../world/LocalTimecycle';
const weathers=['Extra sunny · Los Santos','Sunny · Los Santos','Extra sunny, smog · Los Santos','Sunny, smog · Los Santos','Cloudy · Los Santos','Sunny · San Fierro','Extra sunny · San Fierro','Cloudy · San Fierro','Rainy · San Fierro','Foggy · San Fierro','Sunny · Las Venturas','Extra sunny · Las Venturas','Cloudy · Las Venturas','Extra sunny · Countryside','Sunny · Countryside','Cloudy · Countryside','Rainy · Countryside','Extra sunny · Desert','Sunny · Desert','Sandstorm · Desert','Underwater','Extra colors 1','Extra colors 2'];
/** `forceWeather` (CWeather::ForceWeatherNow, or ReleaseWeather for -1) replaces the static selection when the native cycle runs. */
export function bindLocalLighting(root:HTMLElement,lighting:LocalTimecycle,forceWeather?:(weather:number)=>void){
  const file=root.querySelector<HTMLInputElement>('#lighting-file'),weather=root.querySelector<HTMLSelectElement>('#lighting-weather'),clear=root.querySelector<HTMLButtonElement>('#lighting-clear'),status=root.querySelector<HTMLElement>('#lighting-status');
  weather?.replaceChildren(...(forceWeather?[new Option('Automatic · native weather cycle','-1')]:[]),...weathers.map((name,index)=>new Option(name,String(index))));
  let request=0;
  let baseline:{file:File;weather?:number}|undefined;
  const load=async(selected:File,initialWeather?:number):Promise<boolean>=>{
    const id=++request;
    if(status)status.textContent='Reading local lighting…';
    try{
      if(selected.size>1024*1024)throw new Error('Timecycle exceeds the 1 MiB file limit.');
      const text=await selected.text();if(id!==request)return false;
      if(initialWeather!==undefined&&(!Number.isInteger(initialWeather)||initialWeather<0||initialWeather>22))throw new Error('Invalid weather selection.');
      const warnings=lighting.load(text,selected.name);
      if(initialWeather!==undefined){lighting.setWeather(initialWeather);if(weather)weather.value=forceWeather?'-1':String(initialWeather);}
      if(clear)clear.disabled=false;
      if(weather)weather.disabled=false;
      if(status)status.textContent=`${selected.name}: sky, fog and building lighting loaded for this session.${warnings.some(w=>w.includes('directional'))?' Directional illumination is unavailable in this file.':''}${warnings.find(w=>w.startsWith('Authored fog'))?' '+warnings.find(w=>w.startsWith('Authored fog')):''}`;
      return true;
    }catch(error){if(status&&id===request)status.textContent=`${error instanceof Error?error.message:'Unable to read lighting.'}${lighting.name?' Current lighting retained.':''}`;return false;}
  };
  if(file&&weather&&clear&&status){
    file.onchange=()=>{const selected=file.files?.[0];if(selected)void load(selected);};
    weather.onchange=()=>{const value=Number(weather.value);if(forceWeather)forceWeather(value);else lighting.setWeather(value);};
    clear.onclick=async()=>{file.value='';if(baseline){if(await load(baseline.file,baseline.weather))status.textContent='Scene lighting restored.';}else{request++;lighting.clear();clear.disabled=true;weather.disabled=true;status.textContent='Local lighting cleared.';}};
  }
  return Object.assign(()=>{request++;if(file)file.onchange=null;if(weather)weather.onchange=null;if(clear)clear.onclick=null;lighting.clear();},{load:async(selected:File,weather?:number)=>{const ok=await load(selected,weather);if(ok&&clear)baseline={file:selected,weather};return ok;}});
}
