// Prepare the existing static app as the built-in fallback for the release Worker.
import { copyFileSync, cpSync, mkdirSync, readdirSync, readFileSync, existsSync, rmSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import {contentHash, isRetiredReadingFile, shellList} from './offline-shell.mjs';
import { contentPath } from '../worker/content-store/browser.mjs';
import { stampTime } from '../worker/content-store/release-time.mjs';

import {workerRevision} from './worker-revision.mjs';

const output = 'dist';
const shellOnly = process.env.ATLAS_PACKAGE_SHELL_ONLY === '1';
let serviceWorker, shellHTML;
if (shellOnly) {
  const html = readFileSync(join(output, 'index.html'), 'utf8');
  serviceWorker = readFileSync(join(output, 'sw.js'), 'utf8');
  if (!/<script src="\/core-data\.js(?:\?v=[a-f0-9]+)?"><\/script>/.test(html) ||
      /^const imageIndexes = /m.test(html)) {
    throw new Error('Split and stage core-data.js before packaging the application shell.');
  }
  const stamp = new Date(process.env.SOURCE_DATE_EPOCH ? Number(process.env.SOURCE_DATE_EPOCH)*1000 : Date.now()).toISOString();
  shellHTML = stampTime(stampTime(html, 'site-build', stamp, 'Build '), 'site-code', stamp, 'Code: ')
    .replace(/((?:src|href)=")(\/?[^"#?\s]+\.(?:css|js))(?:\?v=[a-f0-9]+)?"/g,
      (match, start, path) => {
        const local = join(output,path);
        if (/^\w+:|^\/\//.test(path) || contentPath('/'+path.replace(/^\//,'')) || !existsSync(local)) return match;
        return start+path+'?v='+contentHash(readFileSync(local))+'"';
      });
  const block = /var ATLAS_SHELL = (\[[\s\S]*?\]);/;
  if (!block.test(serviceWorker)) throw new Error('The offline app shell inventory is missing.');
  const previous = JSON.parse(serviceWorker.match(block)[1]);
  const routes = [...new Set([...shellList(output,{shellOnly:true,html:shellHTML}),
    ...previous.filter(path=>path.startsWith('/icons/')), '/offline-manifest.json'])];
  serviceWorker = serviceWorker.replace(block, 'var ATLAS_SHELL = '+JSON.stringify(routes)+';')
    .replace(/var ATLAS_BUILD = "[^"]+";/,'var ATLAS_BUILD = '+JSON.stringify(stamp)+';');
}
for (const folder of ['client','server','.openai']) {
  rmSync(join(output,folder),{recursive:true,force:true});
  mkdirSync(join(output,folder),{recursive:true});
}
const baseline = join(output,'client','__atlas_baseline');
mkdirSync(baseline);
for (const name of readdirSync(output)) {
  if (name.startsWith('.') || name==='client' || name==='server' || isRetiredReadingFile(name)) continue;
  if (shellOnly &&
      (['media','audio','icons','hero.webp','offline-manifest.json'].includes(name) || contentPath('/'+name))) continue;
  cpSync(join(output,name),join(baseline,name),{recursive:true});
}
if (shellOnly) {
  writeFileSync(join(baseline, 'sw.js'), serviceWorker);
  writeFileSync(join(baseline, 'index.html'), shellHTML);
}
copyFileSync('worker/index.mjs','dist/server/index.js');
for (const name of readdirSync('worker')) {
  if (name.endsWith('.mjs') && name!=='index.mjs') copyFileSync(join('worker',name),join(output,'server',name));
}
// Source archives without Git metadata can still build and report an unknown revision.
if (existsSync('.git')) {
  const revision = workerRevision('.', 'HEAD');
  writeFileSync(join(output,'server','runtime-revision.mjs'), 'export default '+JSON.stringify(revision)+';\n');
}
cpSync('worker/content-store','dist/server/content-store',{recursive:true});
copyFileSync('.openai/hosting.json','dist/.openai/hosting.json');
writeFileSync('dist/server/wrangler.json',JSON.stringify({
  main:'index.js',compatibility_date:'2026-11-01',
  assets:{directory:'../client',binding:'ASSETS',run_worker_first:true}
})+'\n');

// A build must not silently omit a Worker import.
await import(pathToFileURL(resolve(output,'server','index.js')).href);
