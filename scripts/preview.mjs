// Static development server with byte ranges so MP3 seeking matches production.
import {createServer} from 'node:http';
import {createReadStream,statSync} from 'node:fs';
import {resolve,extname,sep} from 'node:path';
const args=process.argv.slice(2),flag=name=>args[args.indexOf(name)+1];
const port=args.includes('--port')?Number(flag('--port')):4173;
const host=args.includes('--host')?flag('--host'):'127.0.0.1';
const root=resolve('dist');
const types={'.html':'text/html','.js':'text/javascript','.css':'text/css','.json':'application/json','.mp3':'audio/mpeg','.webp':'image/webp','.png':'image/png','.jpg':'image/jpeg','.svg':'image/svg+xml','.webmanifest':'application/manifest+json'};
createServer((req,res)=>{
 try{
  const path=decodeURIComponent(new URL(req.url,'http://localhost').pathname);
  const file=resolve(root,'.'+(path==='/'?'/index.html':path));
  if(!file.startsWith(root+sep))throw Error('Outside root');
  const stat=statSync(file);if(!stat.isFile())throw Error('Not file');
  let start=0,end=stat.size-1,status=200;
  if(req.headers.range){
   const range=/^bytes=(\d+)-(\d*)$/.exec(req.headers.range);
   if(!range||Number(range[1])>=stat.size){res.writeHead(416,{'Content-Range':'bytes */'+stat.size});res.end();return;}
   start=Number(range[1]);end=Math.min(end,range[2]?Number(range[2]):end);status=206;
  }
  const headers={'Content-Type':types[extname(file)]||'application/octet-stream','Content-Length':end-start+1,'Accept-Ranges':'bytes','Cache-Control':'no-cache'};
  if(status===206)headers['Content-Range']='bytes '+start+'-'+end+'/'+stat.size;
  res.writeHead(status,headers);if(req.method==='HEAD')res.end();else createReadStream(file,{start,end}).pipe(res);
 }catch(_){res.writeHead(404);res.end('Not found');}
}).listen(port,host,()=>console.log('Atlas preview on http://'+host+':'+port));
