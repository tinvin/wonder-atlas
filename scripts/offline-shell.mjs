// Generates the service worker's app-shell precache list and build version (dist/sw.js), and the
// offline asset manifest (dist/offline-manifest.json) that lets the worker fill its picture and
// narration cache in the background and replace only the files a deploy changed.
// Called from scripts/stamp-build.mjs; runnable alone: node scripts/offline-shell.mjs [buildId]
import { createHash } from 'node:crypto';
import { readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import {contentPath} from '../worker/content-store/browser.mjs';

const shellTypes = /\.(?:js|css|webmanifest|png|webp|svg|ico|woff2)$/i;
const block = /\/\/ <atlas-shell>[^\n]*\n[\s\S]*?\/\/ <\/atlas-shell>/;

// Media and narration are cached at runtime instead; the shell must stay small (~1 MB).
const isRuntimeAsset = path => /^\/(?:media|audio)\//.test(path);
export const isRetiredReadingFile = name => /^reading[^/]*\.(?:js|css)$/.test(name);

export function shellList(dist,{shellOnly=false,html=readFileSync(join(dist,'index.html'),'utf8')}={}) {
  const urls = new Set(['/']);
  const referenced = new Set();
  // Every local file the page links or loads, keeping ?v= cache-busters exactly as requested.
  for (const [, ref] of html.matchAll(/\b(?:src|href)="([^"#]+)"/g)) {
    if (/^[a-z][a-z0-9+.-]*:|^\/\//i.test(ref)) continue;
    const url = new URL(ref,'https://atlas.invalid/');
    if (isRuntimeAsset(url.pathname) || !shellTypes.test(url.pathname)) continue;
    if (!(shellOnly && (contentPath(url.pathname) || /^\/icons\//.test(url.pathname))) && !statSync(join(dist,url.pathname),{throwIfNoEntry:false})?.isFile()) {
      throw new Error('index.html references a missing shell file: '+ref);
    }
    urls.add(url.pathname+url.search);
    referenced.add(url.pathname);
  }
  // Plus top-level scripts, styles and images (e.g. hero.webp from inline CSS, the polyfill CSS
  // that legacy-dialogs.js injects) and the icon/vendor folders.
  if (shellOnly) for (const path of ['/hero.webp','/icons/atlas-192.png','/icons/atlas-512.png']) urls.add(path);
  const files = [
    ...readdirSync(dist),
    ...['icons','vendor'].flatMap(folder=>statSync(join(dist,folder),{throwIfNoEntry:false})?.isDirectory() ? readdirSync(join(dist,folder)).map(name=>folder+'/'+name) : [])
  ];
  for (const name of files.sort()) {
    const path = '/'+name;
    if (path==='/sw.js' || isRetiredReadingFile(name) || !shellTypes.test(name) || referenced.has(path)) continue;
    if (statSync(join(dist,name)).isFile()) urls.add(path);
  }
  return [...urls];
}

const assetFolders = ['media','audio'];
export const contentHash = bytes => createHash('sha256').update(bytes).digest('hex').slice(0,12);

// Learn to Read priority: reading/audio-lock.json gives each clip the first lesson that needs it, so
// within the reading audio the earliest lessons (a new reader's active and next lessons) come first.
const readingLock = fileURLToPath(new URL('../reading/audio-lock.json',import.meta.url));
export function readingOrder(lockFile = readingLock) {
  const order = new Map();
  if (!statSync(lockFile,{throwIfNoEntry:false})?.isFile()) return order;
  for (const entry of Object.values(JSON.parse(readFileSync(lockFile,'utf8')))) {
    if (entry && typeof entry.file === 'string') order.set('/'+entry.file,Number.isFinite(entry.lesson) ? entry.lesson : 1e6);
  }
  return order;
}
const isReading = path => /^\/(?:media|audio)\/reading\//.test(path);

// Every picture and narration file with its size and content hash: [[path, bytes, hash], ...].
// Pictures come first so a fresh device shows shelves offline before it fetches long recordings.
// Within each, Learn to Read essentials come first (reading audio in lesson order); the service
// worker additionally moves all of them ahead of Atlas pictures when it fills its cache.
// Deterministic (no build stamp), so an unchanged media set leaves the file byte-identical.
export function assetManifest(dist, order = readingOrder()) {
  const files = [];
  const walk = (folder) => {
    for (const entry of readdirSync(join(dist,folder),{withFileTypes:true}).sort((a,b)=>a.name<b.name?-1:a.name>b.name?1:0)) {
      if (entry.name.startsWith('.')) continue;
      const path = folder+'/'+entry.name;
      if (entry.isDirectory()) walk(path);
      else if (entry.isFile()) {
        const bytes = readFileSync(join(dist,path));
        files.push(['/'+path,bytes.length,contentHash(bytes)]);
      }
    }
  };
  for (const folder of assetFolders) {
    if (statSync(join(dist,folder),{throwIfNoEntry:false})?.isDirectory()) walk(folder);
  }
  const rank = ([path]) => (path.startsWith('/audio/') ? 2 : 0) + (isReading(path) ? 0 : 1);
  const lesson = ([path]) => order.get(path) ?? 1e6;
  files.forEach((file,index)=>{ file.index = index; });
  files.sort((a,b)=>rank(a)-rank(b) || (rank(a)===2 ? lesson(a)-lesson(b) : 0) || a.index-b.index);
  return { version: 1, files: files.map(([path,bytes,hash])=>[path,bytes,hash]) };
}

export function writeAssetManifest(dist) {
  const manifest = assetManifest(dist);
  const text = JSON.stringify(manifest).replace(/\],\[/g,'],\n[')+'\n';
  writeFileSync(join(dist,'offline-manifest.json'),text);
  return { url: '/offline-manifest.json?v='+contentHash(text), files: manifest.files.length };
}

export function stampServiceWorker(dist, build, options) {
  const file = join(dist,'sw.js');
  const source = readFileSync(file,'utf8');
  if (!block.test(source)) throw new Error('Service worker shell marker missing.');
  const manifest = writeAssetManifest(dist);
  const shell = [...shellList(dist,options), manifest.url];
  const generated = '// <atlas-shell> generated by scripts/stamp-build.mjs; do not edit by hand.\n'+
    'var ATLAS_BUILD = '+JSON.stringify(build)+';\n'+
    'var ATLAS_MANIFEST = '+JSON.stringify(manifest.url)+';\n'+
    'var ATLAS_SHELL = '+JSON.stringify(shell,null,1).replace(/\n\s*/g,'\n  ').replace(/\n  \]$/,'\n]')+';\n'+
    '// </atlas-shell>';
  writeFileSync(file,source.replace(block,()=>generated));
  return shell;
}

if (process.argv[1] && fileURLToPath(import.meta.url)===process.argv[1]) {
  const dist = fileURLToPath(new URL('../dist/',import.meta.url));
  const html = readFileSync(join(dist,'index.html'),'utf8');
  const build = process.argv[2] || /<time id="site-build" datetime="([^"]*)"/.exec(html)?.[1] || 'dev';
  console.log('Service worker shell: '+stampServiceWorker(dist,build).length+' files for build '+build+'.');
}
