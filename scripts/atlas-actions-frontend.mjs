import {readFile,readdir} from 'node:fs/promises';
import {join} from 'node:path';
import {requestReference} from './publish-diagnostics.mjs';
import {contentPath} from '../worker/content-store/browser.mjs';
const root='dist/client/__atlas_baseline';
const files={};
async function walk(dir) {
  for (const item of await readdir(join(root,dir),{withFileTypes:true})) {
    const name=join(dir,item.name), path='/'+name;
    if (item.isDirectory()) await walk(name);
    else if (!contentPath(path) && /\.(html|js|css|webmanifest|txt)$/.test(path)) files[path]=await readFile(join(root,name),'utf8');
  }
}
await walk('');
const origin='https://dj-wonder-atlas.vinm286.chatgpt.site';
const options=()=>({redirect:'error',signal:AbortSignal.timeout(60000)});
if (!process.env.ACTIONS_ID_TOKEN_REQUEST_URL || !process.env.ACTIONS_ID_TOKEN_REQUEST_TOKEN) {
  throw new Error('Frontend workflow identity unavailable. Check id-token permission.');
}
const tokenURL=new URL(process.env.ACTIONS_ID_TOKEN_REQUEST_URL);
tokenURL.searchParams.set('audience',origin+'/atlas-release');
const identity=await fetch(tokenURL,{...options(),headers:{authorization:'Bearer '+process.env.ACTIONS_ID_TOKEN_REQUEST_TOKEN}});
const token=identity.ok ? (await identity.json().catch(()=>null))?.value : null;
if (typeof token!=='string' || !token) {
  throw new Error('Frontend workflow identity unavailable (HTTP '+identity.status+').');
}
const authorization='Bearer '+token;
const response=await fetch(origin+'/api/atlas-actions/frontend',{...options(),method:'POST',headers:{authorization,'content-type':'application/json'},body:JSON.stringify({files})});
if (!response.ok) {
  const problem=await response.json().catch(()=>null);
  const known=['Frontend CD is disabled.','An active browser release is required.',
    'GitHub workflow is not authorized.','Frontend production workflow required.'];
  const reason=known.includes(problem?.error) ? ': '+problem.error : '';
  throw new Error('Frontend publish returned HTTP '+response.status+requestReference(response)+reason);
}
const published=await response.json();
if (published.sha!==process.env.GITHUB_SHA) throw new Error('Frontend revision mismatch.');
const live=await fetch(origin+'/api/atlas-actions/frontend',{...options(),headers:{authorization}});
if (!live.ok) throw new Error('Frontend verification returned HTTP '+live.status+requestReference(live)+'.');
if ((await live.json()).sha!==published.sha) throw new Error('Frontend live verification revision mismatch.');
console.log('Frontend live:',published.sha);
