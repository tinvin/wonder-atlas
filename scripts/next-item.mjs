#!/usr/bin/env node
import './use-proxy.mjs';
import {resolve} from 'node:path';
import {readFile} from 'node:fs/promises';
import {client} from './atlas-storage.mjs';
import {loadRoadmap} from './roadmap.mjs';

const usage = 'npm run next -- [story|tranche|feature] [id] [--no-claim]\n' +
  'npm run next -- <renew|release|complete> <kind> <id> <lease-id> [browser-release-id]\n' +
  'npm run next -- put <kind> <id> <task.json>\n' +
  'npm run next -- remove <kind> <id> <reason>\n' +
  'npm run next -- move <kind> <id> <top|bottom>\n' +
  'npm run next -- notes <series|stories|features> <notes.json>\n' +
  'npm run next -- seed <private-checkout>';
const kinds = ['story','tranche','feature'];
const kindOf = task=>task._kind;
const clean = task=>{
  const {_file,_kind,_archived,claim,...fields}=task;
  return {...fields,kind:kindOf(task),status:task.status==='claimed'?'planned':_archived?'finished':task.status};
};

try {
  const args = process.argv.slice(2);
  const [command,target,id,lease,release] = args;
  // Never send a request for a help or unknown option: `story <id> --help` once
  // claimed the story because the option fell through to the claim branch.
  const options = args.filter(arg=>arg.startsWith('-'));
  if (!command || options.some(arg=>['--help','-h','help'].includes(arg)) || command==='help') {
    console.log(usage);
  } else if (options.some(arg=>arg!=='--no-claim') || (options.length && !kinds.includes(command))) {
    throw new Error('Unknown option ' + options.join(' ') + '. Nothing was claimed or changed.\n' + usage);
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
    } else if (command==='remove' && kinds.includes(target) && id && lease && args.length===4) {
      result = await post('remove',{kind:target,id,reason:lease});
    } else if (command==='move' && kinds.includes(target) && id && ['top','bottom'].includes(lease) && args.length===4) {
      result = await post('move',{kind:target,id,to:lease});
    } else if (['renew','release','complete'].includes(command) && kinds.includes(target) && id && lease) {
      result = await post(command,{kind:target,id,lease,...(command==='release' ? {reason:release} : {release})});
    } else if (command==='notes' && ['series','stories','features'].includes(target) && id && args.length===3) {
      const plan = await (await request('roadmap')).json();
      result = await post('notes',{scope:target,expected:plan.notes?.[target] ?? null,notes:JSON.parse(await readFile(id,'utf8'))});
    } else if (kinds.includes(command) && args.length<=3) {
      const named = args.slice(1).find(arg=>arg!=='--no-claim');
      if (args.includes('--no-claim')) {
        const {items} = await (await request('roadmap')).json();
        result = items.find(item=>item.kind===command && (named ? item.id===named :
          item.status==='planned' && !(item.lease?.expiresAt>Date.now()))) ?? null;
      } else {
        result = await post('claim',{kind:command,id:named});
        if (result?.lease?.id) console.error('Claimed ' + command + ' ' + result.id + '. Keep lease.id ' +
          'from the JSON above; to give it back: npm run next -- release ' + command + ' ' + result.id +
          ' <lease-id> "<reason>"');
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
