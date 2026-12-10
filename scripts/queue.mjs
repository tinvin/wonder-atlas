#!/usr/bin/env node
import './use-proxy.mjs';
import {writeFile} from 'node:fs/promises';
import {client} from './atlas-storage.mjs';

const usage='Usage: npm run queue -- list [pending|finished] [cursor] | status JOB | watch JOB | source JOB OUTPUT [--raw] | retry JOB | cancel JOB REASON';
const args=process.argv.slice(2);
const [command,id,output,flag]=args;
const route='publish-queue';
try {
  const request=client(process.env.ATLAS_SITE_ORIGIN,process.env.ATLAS_CONTENT_TOKEN);
  const read=async (path,options)=> (await request(path,options)).json();
  const print=value=>console.log(JSON.stringify(value,null,2));
  if(command==='list' && args.length<=3) {
    const query=new URLSearchParams({state:id??'pending'});
    if(output) query.set('cursor',output);
    print(await read(route+'?'+query));
  } else {
    if(!/^[a-f0-9]{64}$/.test(id??'')) throw Error(usage);
    if(command==='status' && args.length===2) print(await read(route+'/'+id));
    else if(command==='watch' && args.length===2) {
      let previous;
      for(;;) {
        const status=await read(route+'/'+id);
        const serialized=JSON.stringify(status);
        if(serialized!==previous) {print(status);previous=serialized;}
        if(['published','failed','interrupted','unknown','cancelled'].includes(status.status)) break;
        await new Promise(resolve=>setTimeout(resolve,5000));
      }
    } else if(command==='source' && output && (args.length===3 || flag==='--raw' && args.length===4)) {
      const job=await read(route+'/'+id+'/source');
      await writeFile(output,flag==='--raw'?job.source:JSON.stringify(job,null,2)+'\n',{mode:0o600,flag:'wx'});
      console.log('Private source saved to the requested path.');
    } else if(command==='retry' && args.length===2) print(await read(route+'/'+id+'/retry',{method:'POST'}));
    else if(command==='cancel' && output && args.length===3) print(await read(route+'/'+id+'/cancel',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({reason:output})}));
    else throw Error(usage);
  }
} catch(error) {
  console.error(error.message);
  process.exitCode=1;
}
