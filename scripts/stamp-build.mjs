// Final build step: stamp the build time and give every local script and stylesheet a
// content-hash version, so browsers fetch a file again exactly when its bytes change.
import { createHash } from 'node:crypto';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { stampServiceWorker } from './offline-shell.mjs';

const distribution = new URL('../dist/',import.meta.url);
const page = new URL('index.html',distribution);
let html = readFileSync(page,'utf8');

const asset = /(<script src="|<link rel="stylesheet" href=")(\/?)([a-z0-9._\/-]+\.(?:js|css))(?:\?v=[^"]*)?"/gi;
const missing = [];
html = html.replace(asset,(tag,start,slash,path)=>{
  const file = new URL(path,distribution);
  if (path.split('/').includes('..') || !existsSync(file)) {
    missing.push(path);
    return tag;
  }
  const version = createHash('sha256').update(readFileSync(file)).digest('hex').slice(0,12);
  return start+slash+path+'?v='+version+'"';
});
if (missing.length) throw new Error('index.html references missing files: '+missing.join(', '));

const marker = /<time id="site-build" datetime="[^"]*">[^<]*<\/time>/;
if (!marker.test(html)) throw new Error('Build timestamp marker missing.');
const now = new Date();
const label = new Intl.DateTimeFormat('en-US',{
  timeZone:'America/New_York',month:'short',day:'numeric',year:'numeric',
  hour:'numeric',minute:'2-digit',timeZoneName:'short'
}).format(now);
writeFileSync(page,html.replace(marker,'<time id="site-build" datetime="'+now.toISOString()+'">Build '+label+'</time>'));
// The service worker's shell cache is versioned by the same stamp; it checks index.html carries it.
const shell = stampServiceWorker(fileURLToPath(new URL('../dist/',import.meta.url)),now.toISOString());
console.log('Stamped build '+now.toISOString()+' with '+shell.length+' offline shell files.');
