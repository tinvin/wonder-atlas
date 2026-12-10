// A separate deployment lane for code-only browser assets. Content and Worker
// releases keep their independent pointers and deployment mechanisms.
import {check} from './content-store/catalog.mjs';
import {BrowserProjection,contentPath} from './content-store/browser.mjs';
import {Catalog} from './content-store/catalog.mjs';
import {r2Store} from './content-store/r2.mjs';

const pointer='frontend/v1/active.json';
const prefix='frontend/v1/releases/';
const sha=/^[a-f0-9]{40}$/;
const allowed=path=>/^\/(?:vendor\/)?[a-zA-Z0-9_-]+(?:\.[a-zA-Z0-9_-]+)*\.(?:html|js|css|webmanifest|txt)$/.test(path) && !contentPath(path);
const types={html:'text/html; charset=utf-8',js:'text/javascript; charset=utf-8',css:'text/css; charset=utf-8',webmanifest:'application/manifest+json',txt:'text/plain; charset=utf-8'};
let cached;
export async function publishFrontend(env,identity,bundle) {
  check(env.ATLAS_FRONTEND_CD==='1',409,'Frontend CD is disabled.');
  const store=r2Store(env.BUCKET);
  const {files}=bundle ?? {};
  check(files && typeof files==='object' && !Array.isArray(files) &&
    Object.keys(files).length<=100 && Object.entries(files).every(([p,v])=>allowed(p) && typeof v==='string' && v.length>0),
    422,'Invalid code-only frontend bundle.');
  check(files['/index.html'] && files['/sw.js'],422,'Missing frontend shell.');
  const active=await new BrowserProjection(store,new Catalog(store)).active();
  check(active?.enabled,409,'An active browser release is required.');
  new BrowserProjection().verifyShell(files['/index.html'],files['/sw.js'],active.files);
  const shell=JSON.parse(/var ATLAS_SHELL = (\[[\s\S]*?\]);/.exec(files['/sw.js'])[1]);
  for (const route of shell) {
    const path=route.split('?')[0];
    if (allowed(path)) check(files[path],422,'Missing frontend shell asset.');
  }
  const previous=await store.get(pointer);
  const prior=previous && await previous.json();
  if (prior?.sha===identity.sha) return prior;
  check(!prior || Number(identity.run_number)>prior.run,409,'A newer frontend run is already active.');
  const entry={sha:identity.sha,run:Number(identity.run_number),publishedAt:new Date().toISOString()};
  await store.put(prefix+identity.sha,JSON.stringify(files),null);
  check(await store.put(pointer,JSON.stringify(entry),previous?.version ?? null),409,'Frontend release changed.');
  return entry;
}
export async function frontendStatus(env) {
  const object=await r2Store(env.BUCKET).get(pointer);
  return object ? object.json() : null;
}
export async function frontendAsset(request,env,path) {
  if (env.ATLAS_FRONTEND_CD!=='1') return null;
  path=path==='/' ? '/index.html' : path;
  if (!allowed(path)) return null;
  const active=await frontendStatus(env);
  if (!active || !sha.test(active.sha)) return null;
  if (cached?.sha!==active.sha) {
    const object=await r2Store(env.BUCKET).get(prefix+active.sha);
    check(object,503,'Frontend release unavailable.');
    cached={sha:active.sha,files:await object.json()};
  }
  const body=cached.files[path];
  if (body===undefined) return new Response(null,{status:404});
  return new Response(request.method==='HEAD' ? null : body,{headers:{'content-type':types[path.split('.').at(-1)],'cache-control':'private, no-cache','x-atlas-frontend':active.sha}});
}
