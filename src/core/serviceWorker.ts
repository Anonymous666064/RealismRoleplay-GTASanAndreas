/** Shared with the worker's PLAY_CACHE and the storage panel. */
export const PLAY_CACHE='web-gta-play-v1';

// Some embedded browsers expose the property but reject access to it.
// The offline shell is optional, including during the initial download.
function availableWorker<T>(production:boolean,nav:{serviceWorker?:T;webdriver?:boolean}){
 if(!production||nav.webdriver)return;
 try{return nav.serviceWorker;}catch{return;}
}

/** The initial terrain fetch precedes service-worker installation. Preserve
 * its validators so the first refresh can use the same conditional request
 * as every subsequent visit. A controlled page already has a cache writer. */
export function initialSceneWriter(production:boolean,nav:{serviceWorker?:{controller:unknown};webdriver?:boolean}){
 const worker=availableWorker(production,nav);
 if(!worker||worker.controller)return;
 return async(url:string,response:Response)=>{
  const cache=await caches.open(PLAY_CACHE);
  await cache.put(url,response);
 };
}

/** Registers the build's sw.js (scripts/serviceWorker.mjs): the installed game's page, scripts and styles come from the
 * phone's own storage, so it opens without waiting on the network and still opens without one. A production build
 * only (the dev server's modules are not hashed), not under automation (the browser specs load each build fresh), and
 * once the page has loaded. The game calls this after the initial terrain download settles. */
export function registerShell(
  nav: { serviceWorker?: { register(url: string, options: { scope: string }): Promise<unknown> }; webdriver?: boolean },
  win: { addEventListener(type: 'load', listener: () => void, options: { once: true }): void; document: { readyState: string } },
  production: boolean, base: string,
) {
  const worker=availableWorker(production,nav);
  if (!worker) return false;
  const register = () => { worker.register(`${base}sw.js`, { scope: base }).catch(error => console.warn('The offline app shell did not install.', error)); };
  if (win.document.readyState === 'complete') register(); else win.addEventListener('load', register, { once: true });
  return true;
}
