/** Installs the local asset tools before Hud binds its menu buttons. */
export function mountDeveloperMenu(menu: HTMLElement) {
  menu.querySelector('.menu-options:not(#campaign-actions)')?.insertAdjacentHTML('beforeend', '<button id="lighting">Lighting</button>');
  menu.querySelector('.menu-workshop')?.insertAdjacentHTML('beforebegin', `
    <a id="character-workshop" target="_blank" rel="noopener" hidden>Open character workshop for this session</a>
  `);
  menu.querySelector('.menu-pages')?.insertAdjacentHTML('beforeend', `
    <div class="lighting-panel" hidden aria-label="Local lighting">
      <label>Local timecycle file <input id="lighting-file" type="file" accept=".dat,text/plain"></label>
      <label for="lighting-weather">Weather</label><select id="lighting-weather" disabled></select>
      <button id="lighting-clear" disabled>Restore scene lighting</button>
      <p id="lighting-status" role="status">Use a local timecycle file for sky, fog and building lighting.</p>
      <details><summary>Water surfaces</summary>
        <label>Local water.dat <input id="water-file" type="file" accept=".dat,text/plain"></label>
        <button id="water-clear" disabled>Clear water surfaces</button>
        <p id="water-status" role="status">Imported water geometry uses local timecycle color with wave swells. Particle TXD can supply water texture. Boats exit overboard into the swim.</p>
      </details>
      <details><summary>Sun texture</summary>
        <label>Local particle TXD <input id="sun-texture-file" type="file" accept=".txd"></label>
        <button id="sun-texture-clear" disabled>Clear sun texture</button>
        <p id="sun-texture-status" role="status">Optional coronastar raster. Requires a local timecycle; sprite sizing is experimental.</p>
      </details>
      <details><summary>Imported object definitions</summary>
        <label>Local OBJECT.DAT <input id="object-data-file" type="file" accept=".dat,text/plain"></label>
        <button id="object-data-clear" disabled>Clear object definitions</button>
        <p id="object-data-status" role="status"></p>
      </details>
    </div>
  `);
}
