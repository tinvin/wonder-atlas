// node --test scripts/offline.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, mkdtempSync, cpSync, rmSync, mkdirSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { runInNewContext } from 'node:vm';
import { shellList, stampServiceWorker, assetManifest, readingOrder } from './offline-shell.mjs';

const dist = fileURLToPath(new URL('../dist/',import.meta.url));
const source = readFileSync(join(dist,'sw.js'),'utf8');
// Load the worker outside a ServiceWorkerGlobalScope: only its helpers are defined, no listeners.
const context = { Response, Blob, URL, Promise, setTimeout, clearTimeout };
runInNewContext(source,context);
const { parseRange, rangeResponse, isAsset, isVersioned, parseManifest, planDeploy, missingFiles, pickEvictions, capBudget,
  DEFAULT_BUDGET } = context.AtlasOfflineSW;

test('parseRange handles the byte ranges Safari sends', () => {
  assert.deepEqual({...parseRange('bytes=0-1',1000)},{start:0,end:1});
  assert.deepEqual({...parseRange('bytes=0-',1000)},{start:0,end:999});
  assert.deepEqual({...parseRange('bytes=500-',1000)},{start:500,end:999});
  assert.deepEqual({...parseRange('bytes=200-5000',1000)},{start:200,end:999});
  assert.deepEqual({...parseRange('bytes=-100',1000)},{start:900,end:999});
  assert.deepEqual({...parseRange('bytes=-5000',1000)},{start:0,end:999});
  assert.deepEqual({...parseRange('BYTES = 10 - 19',1000)},{start:10,end:19});
});

test('parseRange ignores unsupported headers and rejects unsatisfiable ones', () => {
  assert.equal(parseRange(null,1000),null);
  assert.equal(parseRange('',1000),null);
  assert.equal(parseRange('bytes=0-1,5-6',1000),null);
  assert.equal(parseRange('items=0-1',1000),null);
  assert.equal(parseRange('bytes=-',1000),null);
  assert.equal(parseRange('bytes=1000-',1000),false);
  assert.equal(parseRange('bytes=20-10',1000),false);
  assert.equal(parseRange('bytes=-0',1000),false);
  assert.equal(parseRange('bytes=0-0',0),false);
});

const bytes = Uint8Array.from({length:256},(_,i)=>i);
const cached = () => new Response(bytes,{status:200,headers:{'content-type':'audio/mpeg','content-length':'256'}});

test('rangeResponse serves 206 slices from a cached full response', async () => {
  const probe = await rangeResponse(cached(),'bytes=0-1');
  assert.equal(probe.status,206);
  assert.equal(probe.headers.get('content-range'),'bytes 0-1/256');
  assert.equal(probe.headers.get('content-length'),'2');
  assert.equal(probe.headers.get('content-type'),'audio/mpeg');
  assert.equal(probe.headers.get('accept-ranges'),'bytes');
  assert.deepEqual([...new Uint8Array(await probe.arrayBuffer())],[0,1]);

  const seek = await rangeResponse(cached(),'bytes=200-');
  assert.equal(seek.status,206);
  assert.equal(seek.headers.get('content-range'),'bytes 200-255/256');
  const body = new Uint8Array(await seek.arrayBuffer());
  assert.equal(body.length,56);
  assert.equal(body[0],200);
  assert.equal(body[55],255);

  const tail = await rangeResponse(cached(),'bytes=-6');
  assert.deepEqual([...new Uint8Array(await tail.arrayBuffer())],[250,251,252,253,254,255]);
});

test('rangeResponse falls back to 200 or 416', async () => {
  const whole = await rangeResponse(cached(),'bytes=0-1,4-5');
  assert.equal(whole.status,200);
  assert.equal((await whole.arrayBuffer()).byteLength,256);
  const beyond = await rangeResponse(cached(),'bytes=256-');
  assert.equal(beyond.status,416);
  assert.equal(beyond.headers.get('content-range'),'bytes */256');
});

test('asset routing', () => {
  assert.equal(isAsset('/media/stories/rainfall-01.webp'),true);
  assert.equal(isAsset('/audio/story-rainfall-93cd42f89d19.mp3'),true);
  assert.equal(isAsset('/stories.js'),false);
  assert.equal(isAsset('/offline-manifest.json'),false);
});

const MB = 1024*1024;
const sample = parseManifest({version:1,files:[
  ['/media/a.webp',100,'aaaaaaaaaaaa'],['/media/b.webp',200,'bbbbbbbbbbbb'],
  ['/audio/c.mp3',300,'cccccccccccc'],['/stories.js',1,'ignored00000'],'junk'
]});

test('parseManifest keeps build order and only pictures and narration', () => {
  assert.deepEqual([...sample.order.map(file=>file.path)],['/media/a.webp','/media/b.webp','/audio/c.mp3']);
  assert.equal(sample.files.get('/audio/c.mp3').bytes,300);
  assert.equal(parseManifest(null).order.length,0);
});

test('planDeploy keeps unchanged files, replaces changed ones and drops removed ones', () => {
  const plan = planDeploy([
    {path:'/media/a.webp',hash:'aaaaaaaaaaaa'},
    {path:'/media/b.webp',hash:'old000000000'},
    {path:'/media/gone.webp',hash:'dddddddddddd'}
  ],sample.files);
  assert.deepEqual([...plan.keep],['/media/a.webp']);
  assert.deepEqual([...plan.changed],['/media/b.webp']);
  assert.deepEqual([...plan.removed],['/media/gone.webp']);
});

test('missingFiles lists files with no up-to-date copy, in manifest order', () => {
  const entries = new Map([['/media/a.webp',{hash:'aaaaaaaaaaaa'}],['/audio/c.mp3',{hash:'stale0000000'}]]);
  assert.deepEqual([...missingFiles(sample.order,entries).map(file=>file.path)],['/media/b.webp','/audio/c.mp3']);
});

test('pickEvictions frees least recently used files first and never the protected one', () => {
  const entries = [
    {path:'/media/new.webp',bytes:50,used:300},
    {path:'/media/old.webp',bytes:50,used:100},
    {path:'/media/mid.webp',bytes:50,used:200},
    {path:'/media/writing.webp',bytes:500,used:0}
  ];
  assert.deepEqual([...pickEvictions(entries,0,null)],[]);
  assert.deepEqual([...pickEvictions(entries,40,'/media/writing.webp')],['/media/old.webp']);
  assert.deepEqual([...pickEvictions(entries,60,'/media/writing.webp')],['/media/old.webp','/media/mid.webp']);
  assert.equal(pickEvictions(entries,1000,'/media/writing.webp'),null,'cannot free more than exists');
});

test('capBudget defaults to 2 GB and respects the browser quota and a learned ceiling', () => {
  assert.equal(DEFAULT_BUDGET,2048*MB);
  assert.equal(capBudget(undefined,null,0,undefined),2048*MB);
  assert.equal(capBudget(500*MB,null,0,undefined),500*MB);
  // 1 GB quota, 400 MB used of which 300 MB is ours: 80% of the 924 MB not used by others.
  assert.equal(capBudget(2048*MB,{quota:1024*MB,usage:400*MB},300*MB,undefined),Math.floor(924*MB*0.8));
  assert.equal(capBudget(2048*MB,{quota:100000*MB,usage:0},0,700*MB),700*MB);
});

test('the asset manifest lists every picture and recording with its size and content hash', () => {
  const sample = mkdtempSync(join(tmpdir(),'atlas-media-'));
  const files = (() => {
    try {
      mkdirSync(join(sample,'media'));
      mkdirSync(join(sample,'audio'));
      writeFileSync(join(sample,'media','sample.webp'),'fixture image');
      writeFileSync(join(sample,'audio','sample.mp3'),'fixture audio');
      return assetManifest(sample).files;
    } finally { rmSync(sample,{recursive:true,force:true}); }
  })();
  assert(files.length>0);
  const paths = files.map(file=>file[0]);
  assert(paths.every(path=>/^\/(media|audio)\//.test(path)));
  assert(paths.findIndex(path=>path.startsWith('/audio/'))>paths.findLastIndex(path=>path.startsWith('/media/')),'pictures first');
  // Content-hashed file names carry the same hash the manifest computes.
  const named = files.filter(([path])=>/-[0-9a-f]{12}\.[a-z0-9]+$/.test(path)).slice(0,25);
  for (const [path,,hash] of named) assert(path.includes(hash),path);
  const [path,bytes,hash] = files[0];
  assert.equal(bytes,Buffer.byteLength('fixture image'));
  assert.match(hash,/^[0-9a-f]{12}$/);
});

test('the shell list covers the page and leaves media and audio to runtime caching', () => {
  const shell = shellList(dist,{shellOnly:true});
  const html = readFileSync(join(dist,'index.html'),'utf8');
  assert.equal(shell[0],'/');
  for (const [, src] of html.matchAll(/<script src="([^"]+)"/g)) {
    assert(shell.includes(new URL(src,'https://x/').pathname+new URL(src,'https://x/').search),src);
  }
  for (const needed of ['/manifest.webmanifest','/hero.webp','/offline.js','/icons/atlas-512.png','/vendor/dialog-polyfill-0.5.6.css']) {
    assert(shell.some(path=>path.split('?')[0]===needed),needed);
  }
  assert(!shell.includes('/sw.js'));
  assert(!shell.some(path=>/^\/(media|audio)\//.test(path)));
  assert.equal(new Set(shell.map(path=>path.split('?')[0])).size,shell.length,'each file is precached once');
});

test('stampServiceWorker rewrites only the generated block', () => {
  const scratch = mkdtempSync(join(tmpdir(),'atlas-sw-'));
  try {
    cpSync(dist,scratch,{recursive:true,filter:path=>!/[\\/](media|audio)([\\/]|$)/.test(path)});
    stampServiceWorker(scratch,'2030-01-01T00:00:00.000Z',{shellOnly:true});
    const first = readFileSync(join(scratch,'sw.js'),'utf8');
    assert.match(first,/var ATLAS_BUILD = "2030-01-01T00:00:00.000Z";/);
    assert.match(first,/var ATLAS_MANIFEST = "\/offline-manifest\.json\?v=[0-9a-f]{12}";/);
    assert.match(first,/"\/offline-manifest\.json\?v=[0-9a-f]{12}"\n\]/,'the manifest is precached with the shell');
    stampServiceWorker(scratch,'2030-01-02T00:00:00.000Z',{shellOnly:true});
    const second = readFileSync(join(scratch,'sw.js'),'utf8');
    assert.equal(second.replace('01-02','01-01'),first,'restamping is idempotent apart from the build');
    const strip = text => text.replace(/\/\/ <atlas-shell>[\s\S]*?\/\/ <\/atlas-shell>/,'');
    assert.equal(strip(second),strip(source));
  } finally {
    rmSync(scratch,{recursive:true,force:true});
  }
});


test('missing page timestamps are omitted without hiding known authorship', () => {
  const html = readFileSync(join(dist,'index.html'),'utf8');
  const helpers = html.slice(html.indexOf('function itemUpdateLabel('),html.indexOf('function render()',html.indexOf('function itemUpdateLabel(')));
  const {itemUpdateLabel,itemProvenanceLabel} = new Function(helpers + 'return {itemUpdateLabel,itemProvenanceLabel};')();
  assert.equal(itemUpdateLabel({}), '');
  assert.equal(itemUpdateLabel({updatedAt:'invalid'}), '');
  assert.equal(itemProvenanceLabel({}), '');
  assert.equal(itemProvenanceLabel({provenance:{model:'Example'}}), 'Example');
  assert.match(itemUpdateLabel({updatedAt:'2026-01-02T12:00:00Z'}), /^Updated Jan 2, 2026/);
  assert.match(itemUpdateLabel({provenance:{generatedAt:'2026-01-01T12:00:00Z'}}), /^Created Jan 1, 2026/);
  assert.match(html, /id="site-code" datetime=""><\/time>/);
  assert.match(html, /id="site-content" datetime=""><\/time>/);
});

test('reading clips and art come first in the cache order, in lesson order, and a missing lock changes nothing',() => {
  const root = mkdtempSync(join(tmpdir(),'reading-order-'));
  try {
    for (const folder of ['media/pics','media/reading','audio/cards','audio/reading']) mkdirSync(join(root,folder),{recursive:true});
    for (const file of ['media/pics/a.webp','media/reading/art.svg','audio/cards/c.mp3','audio/reading/late.mp3','audio/reading/early.mp3']) writeFileSync(join(root,file),file);
    const order = new Map([['/audio/reading/early.mp3',1],['/audio/reading/late.mp3',9]]);
    assert.deepEqual(assetManifest(root,order).files.map(f=>f[0]),
      ['/media/reading/art.svg','/media/pics/a.webp','/audio/reading/early.mp3','/audio/reading/late.mp3','/audio/cards/c.mp3']);
    assert.equal(readingOrder(join(root,'no-such-lock.json')).size,0);
    const sw = context.AtlasOfflineSW;
    assert.equal(sw.isPriority('/audio/reading/x.mp3'),true);
    assert.equal(sw.isPriority('/audio/cards/x.mp3'),false);
  } finally { rmSync(root,{recursive:true,force:true}); }
});

test('only content-versioned shell files are served from the cache first', () => {
  const at = path => new URL(path, 'https://atlas.invalid');
  assert.equal(isVersioned(at('/stories.js?v=fd3cade37889')), true);
  assert.equal(isVersioned(at('/a.js?x=1&v=0e7021a9f768')), true);
  assert.equal(isVersioned(at('/')), false);
  assert.equal(isVersioned(at('/manifest.webmanifest')), false);
  assert.equal(isVersioned(at('/a.js?v=')), false);
  assert.equal(isVersioned(at('/a.js?version=0e7021a9f768')), false);
});
