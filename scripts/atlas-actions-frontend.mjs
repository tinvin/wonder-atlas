import {readFile,readdir} from 'node:fs/promises';
import {join} from 'node:path';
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
const tokenURL=new URL(process.env.ACTIONS_ID_TOKEN_REQUEST_URL);
tokenURL.searchParams.set('audience',origin+'/atlas-release');
const identity=await fetch(tokenURL,{headers:{authorization:'Bearer '+process.env.ACTIONS_ID_TOKEN_REQUEST_TOKEN}});
if (!identity.ok) throw new Error('Frontend workflow identity unavailable.');
const authorization='Bearer '+(await identity.json()).value;
const response=await fetch(origin+'/api/atlas-actions/frontend',{method:'POST',headers:{authorization,'content-type':'application/json'},body:JSON.stringify({files})});
if (!response.ok) {
  const problem=await response.json().catch(()=>null);
  const reason=typeof problem?.error==='string' && /^[A-Za-z0-9 ._/-]{1,120}$/.test(problem.error) ? ': '+problem.error : '';
  throw new Error('Frontend API returned HTTP '+response.status+reason);
}
const published=await response.json();
if (published.sha!==process.env.GITHUB_SHA) throw new Error('Frontend revision mismatch.');
const live=await fetch(origin+'/api/atlas-actions/frontend',{headers:{authorization}});
if (!live.ok || (await live.json()).sha!==published.sha) throw new Error('Frontend live verification failed.');
console.log('Frontend live:',published.sha);
