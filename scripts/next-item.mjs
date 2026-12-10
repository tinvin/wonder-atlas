#!/usr/bin/env node
import './use-proxy.mjs';
import {resolve} from 'node:path';
import {readFile} from 'node:fs/promises';
import {client} from './atlas-storage.mjs';
import {loadRoadmap} from './roadmap.mjs';

const usage = 'npm run next -- [story|tranche|feature] [id] [--no-claim] [--skip id,id]\n' +
  'npm run next -- <renew|release|complete> <kind> <id> <lease-id> [browser-release-id]\n' +
  'npm run next -- put <kind> <id> <task.json>\n' +
  'npm run next -- seed <private-checkout>';
const kinds = ['story','tranche','feature'];
const kindOf = task=>task._kind;
const clean = task=>{
  const {_file,_kind,_archived,claim,...fields}=task;
  return {...fields,kind:kindOf(task),status:task.status==='claimed'?'planned':_archived?'finished':task.status};
};

try {
  const args = process.argv.slice(2);
  // --skip id,id: pass over items this agent already found blocked (e.g. no usable pictures).
  const skipAt = args.indexOf('--skip');
  const skip = new Set(skipAt<0 ? [] : (args.splice(skipAt,2)[1] ?? '').split(',').map(id=>id.trim()).filter(Boolean));
  const [command,target,id,lease,release] = args;
  if (!command || command==='--help') {
    console.log(usage);
  } else {
    const request = client(process.env.ATLAS_SITE_ORIGIN,process.env.ATLAS_CONTENT_TOKEN);
    const post = async (path,value)=>(await request('roadmap/'+path,{method:'POST',
      headers:{'content-type':'application/json'},body:JSON.stringify(value)})).json();
    let result;
    if (command==='seed' && target && args.length===2) {
      const {series,stories,features,tranches} = loadRoadmap(resolve(target));
      const items = [...stories.items,...tranches,...features.items].map(clean);
      if (!items.length) throw new Error('Supply the private checkpoint containing the roadmap.');
      const {items:storyTasks,...storyNotes} = stories;
      const {items:featureTasks,...featureNotes} = features;
      result = await post('seed',{items,notes:{series,stories:storyNotes,features:featureNotes}});
    } else if (command==='put' && kinds.includes(target) && id && lease && args.length===4) {
      result = await post('put',{kind:target,id,item:JSON.parse(await readFile(lease,'utf8'))});
    } else if (['renew','release','complete'].includes(command) && kinds.includes(target) && id && lease) {
      result = await post(command,{kind:target,id,lease,release});
    } else if (kinds.includes(command) && args.length<=3) {
      const named = args.slice(1).find(arg=>arg!=='--no-claim');
      const available = item=>item.kind===command && item.status==='planned' &&
        !(item.lease?.expiresAt>Date.now()) && !skip.has(item.id);
      if (args.includes('--no-claim')) {
        const {items} = await (await request('roadmap')).json();
        result = items.find(item=>named ? item.kind===command && item.id===named : available(item)) ?? null;
      } else if (named || !skip.size) result = await post('claim',{kind:command,id:named});
      else {
        // Claim the first available item not skipped; another agent may take one first, so try the next.
        const {items} = await (await request('roadmap')).json();
        for (const item of items.filter(available)) {
          try { result = await post('claim',{kind:command,id:item.id}); break; }
          catch (error) { if (!/\b409\b|claimed/i.test(error.message)) throw error; }
        }
        if (!result) throw new Error('No available '+command+' outside --skip.');
      }
    } else if (command==='list' && args.length===1) {
      result = await (await request('roadmap')).json();
    } else throw new Error(usage);
    console.log(JSON.stringify(result,null,2));
  }
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
}
