import { existsSync, readFileSync, rmSync } from 'node:fs';
import titleArt from './src/ui/mobileTitleArt.json' with {type:'json'};
import { basename, dirname, join, resolve } from 'node:path';
import { defineConfig, type Plugin } from 'vite';
import { useRapierWasmFile } from './scripts/rapierWasm.mjs';
import { serviceWorkerSource, shellVersion } from './scripts/serviceWorker.mjs';

/** The public files the game page loads itself: its manifest, icons, the menu's font and the touch buttons' widget art. */
const menuArt = Object.values(titleArt).flat().map(name => 'play/menu/' + name + '.png');
const useMobileTitle = menuArt.every(file => existsSync(join('public', file)));
const SHELL_PUBLIC = ['manifest.webmanifest', 'favicon.svg', 'icon-192.png', 'icon-512.png', 'apple-touch-icon.png', 'fonts/UnifrakturCook-Bold.ttf', ...(useMobileTitle ? menuArt : ['title-street.jpg']), 'play/touch/widgets.png'];

/** The local workshops are usable while the game module is still downloading. */
const localWorkshopLinks = (): Plugin => ({
  name: 'local-workshop-links',
  apply: 'serve',
  transformIndexHtml: {
    order: 'pre',
    handler(html) {
      return html.replace('<!-- local workshop links -->', `<nav class="menu-workshop" aria-label="Content workshop">
            <a href="%BASE_URL%assets.html" target="_blank" rel="noopener">Texture library <span aria-hidden="true">↗</span></a>
            <a href="%BASE_URL%models.html" target="_blank" rel="noopener">Model preview <span aria-hidden="true">↗</span></a>
          </nav>`);
    },
  },
});

/** sw.js with the game page's app shell: its HTML, the JS and CSS the game entry loads (statically or later, by import()),
 * the workers and SHELL_PUBLIC. */
const serviceWorker = (): Plugin => {
  let publicDir = '', assetsDir = 'assets';
  return {
  name: 'game-service-worker',
  apply: 'build',
  enforce: 'post',
  configResolved(config) { publicDir = config.publicDir; assetsDir = config.build.assetsDir; },
  generateBundle(_options, bundle) {
    // One missing file fails the worker's whole install, so a renamed one fails the build instead.
    for (const file of SHELL_PUBLIC) if (!existsSync(join(publicDir, file))) this.error(`The service worker's shell names ${file}, which public/ does not have.`);
    // Vite emits workers as assets referenced by URL, including URLs inside another worker.
    const workers = new Map(Object.values(bundle).filter(item => item.type === 'asset' && /\.worker-[\w-]+\.js$/.test(item.fileName))
      .map(item => [item.fileName, basename(item.fileName)]));
    const shell = new Set<string>(), visit = (file: string) => {
      const item = bundle[file];
      if (!item || shell.has(file)) return;
      shell.add(file);
      let code: string;
      if (item.type === 'chunk') {
        code = item.code;
        for (const next of [...item.imports, ...item.dynamicImports, ...item.viteMetadata?.importedCss ?? [], ...item.viteMetadata?.importedAssets ?? []]) visit(next);
      } else {
        if (!workers.has(file)) return;
        code = typeof item.source === 'string' ? item.source : Buffer.from(item.source).toString('utf8');
      }
      for (const [worker, name] of workers) if (code.includes(name)) visit(worker);
    };
    for (const item of Object.values(bundle)) if (item.type === 'chunk' && item.isEntry && item.name === 'game') visit(item.fileName);
    const urls = ['index.html', ...[...shell].filter(file => /\.(js|css|wasm)$/.test(file)).sort(), ...SHELL_PUBLIC];
    const page = bundle['index.html'];
    if (page?.type !== 'asset') this.error('Missing generated index.html for the offline game menu.');
    const stableFiles = new Map<string, string | Uint8Array>([['index.html', page.source]]);
    for (const file of SHELL_PUBLIC) stableFiles.set(file, readFileSync(join(publicDir, file)));
    this.emitFile({ type: 'asset', fileName: 'sw.js', source: serviceWorkerSource(urls, shellVersion(urls, stableFiles), `${assetsDir}/`) });
  },
  };
};

/** Rapier's compat build carries its WebAssembly as a base64 string inside the JS (2.85 MB, 1.08 MB gzipped), which a
 * phone downloads, parses and decodes before compiling. The package ships the same module as rapier_wasm3d_bg.wasm, and
 * its loader takes a URL as readily as bytes: the build hands it the file's URL instead (0.76 MB gzipped, compiled as
 * it streams in, and kept compiled by the browser between visits), and the game page preloads it beside its scripts. */
const rapierWasmFile = (): Plugin => {
  let wasmFile: string | undefined, base = '/';
  return {
    name: 'rapier-wasm-file',
    apply: 'build',
    configResolved(config) { base = config.base; },
    transform(code, id) {
      const file = id.split('?')[0];
      if (!/[\\/]@dimforge[\\/]rapier3d-compat[\\/]dist[\\/]rapier\.mjs$/.test(file)) return;
      const wasm = join(dirname(file), 'rapier_wasm3d_bg.wasm');
      try { return { code: `import __rapierWasmUrl from ${JSON.stringify(`${wasm}?url`)};\n${useRapierWasmFile(code, readFileSync(wasm), '__rapierWasmUrl')}`, map: null }; }
      catch (error) { this.error(`${(error as Error).message} Revisit rapierWasmFile.`); }
    },
    generateBundle(_options, bundle) { wasmFile = Object.keys(bundle).find(file => /rapier_wasm3d_bg-[\w-]+\.wasm$/.test(file)); },
    transformIndexHtml: {
      order: 'post',
      handler(_html, context) {
        if (!wasmFile || context.path !== '/index.html') return;
        // The loader's fetch() is a same-origin CORS request: the preload matches it, so the one download serves both.
        return [{ tag: 'link', attrs: { rel: 'preload', href: `${base}${wasmFile}`, as: 'fetch', type: 'application/wasm', crossorigin: '' }, injectTo: 'head' }];
      },
    },
  };
};

/** A world resource with a packed copy (scripts/pack-world-resources.mjs) is only ever read through it
 * (StaticWorldArchive.resource), so its raw file stays in public/ for the tools and tests that read it from disk and is
 * left out of the site: about 21 MB of the Pages budget. */
const worldPackedOnly = (): Plugin => {
  let publicDir = '', outDir = '';
  return {
    name: 'world-packed-only',
    apply: 'build',
    configResolved(config) { publicDir = config.publicDir; outDir = resolve(config.root, config.build.outDir); },
    closeBundle() {
      const manifest = JSON.parse(readFileSync(join(publicDir, 'play/world/manifest.json'), 'utf8')) as { resources: { path: string; packed?: { file: string } }[] };
      for (const resource of manifest.resources) {
        if (!resource.packed) continue;
        if (!existsSync(join(outDir, 'play/world', resource.packed.file))) this.error(`${resource.path}'s packed copy ${resource.packed.file} is not in the build.`);
        rmSync(join(outDir, 'play/world/files', resource.path), { force: true });
      }
    },
  };
};

export default defineConfig({
  base: process.env.BASE_PATH || '/',
  // Only offer the movie when the owner has provided a local copy.
  define: {
    'import.meta.env.MENU_ART': JSON.stringify(useMobileTitle),
    'import.meta.env.TITLE_MOVIES': JSON.stringify(['Logo.mp4', 'GTAtitles.mp4']
      .filter(name => existsSync(resolve('public/play/movies', name)))),
  },
  plugins: [localWorkshopLinks(), rapierWasmFile(), serviceWorker(), worldPackedOnly()],
  // Browser runs must not reload mid-scenario or share optimizer state with another server.
  ...(process.env.PLAYWRIGHT_TEST ? {
    cacheDir: `node_modules/.vite-browser-tests-${process.env.PLAYWRIGHT_TEST}`,
    server: { watch: null, hmr: false },
  } : {}),
  build: {
    target: 'es2022',
    rollupOptions: {
      input: { game: 'index.html' },
      output: {
        codeSplitting: {
          includeDependenciesRecursively: false,
          groups: [
            { name: 'physics', test: /@dimforge\/rapier3d/ },
            { name: 'three', test: /\/three\// },
          ],
        },
      },
    },
  },
});
