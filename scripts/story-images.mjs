// Use Atlas's local WebP asset format and ffmpeg conversion; never hotlink story pictures.
import './use-proxy.mjs';
import {readFileSync,readdirSync,existsSync,mkdirSync,writeFileSync,renameSync,rmSync} from 'node:fs';
import {dirname,join} from 'node:path';
import {execFileSync} from 'node:child_process';
import {createHash} from 'node:crypto';
import {loadStories} from './sources.mjs';
import {commonsName,commonsThumb,THUMB_WIDTHS} from './wikimedia.mjs';
const args=process.argv.slice(2),drafts=args.includes('--include-drafts');
const only=new Set(args.filter(a=>!a.startsWith('--')));
const headers={'User-Agent':'WonderAtlas/1.1 (https://dj-wonder-atlas.vinm286.chatgpt.site/)'};
// Wikimedia throttles busy shared IPs: wait as asked, once, instead of hammering it.
async function download(url){
 for(let attempt=0;;attempt++){
  const r=await fetch(url,{headers,signal:AbortSignal.timeout(45000)});
  if(r.status!==429||attempt)return r;
  const wait=Math.min(Number(r.headers.get('retry-after'))||30,120);
  console.warn('Rate limited by '+url.hostname+'; retrying in '+wait+'s');await new Promise(done=>setTimeout(done,wait*1000));
 }
}
// A Commons file page (https://commons.wikimedia.org/wiki/File:X) is a web page, not a picture.
// Ask the Commons API for a picture of at most 1280px; that also turns SVG diagrams into PNG.
// en.wikipedia.org serves the same Commons answers and is a fallback when Commons says 429.
function commonsTitle(url){
 const u=new URL(url);if(u.hostname!=='commons.wikimedia.org')return null;
 const m=decodeURIComponent(u.pathname).match(/^\/wiki\/(?:File:|Special:FilePath\/)(.+)$/i);
 return m?'File:'+m[1].replaceAll('_',' '):null;
}
async function commonsPicture(title){
 const q=new URLSearchParams({action:'query',format:'json',formatversion:'2',redirects:'1',titles:title,prop:'imageinfo',iiprop:'url',iiurlwidth:'1280'});
 let r;
 for(const host of ['commons.wikimedia.org','en.wikipedia.org']){r=await fetch('https://'+host+'/w/api.php?'+q,{headers,signal:AbortSignal.timeout(30000)});if(r.status!==429)break;}
 if(!r.ok)throw Error('Wikimedia API HTTP '+r.status+' while resolving '+title);
 const info=(await r.json()).query?.pages?.[0]?.imageinfo?.[0];
 if(!info)throw Error('Wikimedia Commons has no file named "'+title+'". Pick a real picture with: npm run images:find -- "<words>" --commons');
 return new URL(info.thumburl||info.url);
}
// Which source each picture was made from. A saved picture is reused only while its scene still
// points at the same source; a rewritten story gets fresh pictures instead of the old ones.
const MANIFEST='dist/media/stories/sources.json';
const made=existsSync(MANIFEST)?JSON.parse(readFileSync(MANIFEST,'utf8')):{};
const sourceKey=image=>image.localSource
 ?image.localSource+'#'+(existsSync(image.localSource)?createHash('sha256').update(readFileSync(image.localSource)).digest('hex').slice(0,16):'missing')
 :image.url;
const save=()=>{mkdirSync(dirname(MANIFEST),{recursive:true});writeFileSync(MANIFEST,JSON.stringify(Object.fromEntries(Object.entries(made).sort()),null,1)+'\n');};
try{
for(const story of loadStories('content/stories',{drafts})){
 if(only.size&&!only.has(story.id))continue;
 for(const {image} of story.scenes){
  if(!/^media\/stories\/[a-z0-9-]+\.webp$/.test(image.file))throw Error('Invalid story image path');
  const target='dist/'+image.file,key=sourceKey(image),file=image.file.slice('media/stories/'.length);
  if(existsSync(target)){
   if(made[file]===key)continue;
   // Pictures saved before this record existed are kept once and recorded (--rebuild redoes them).
   if(!(file in made)&&!args.includes('--rebuild')){made[file]=key;continue;}
   rmSync(target);
  }
  const local=image.localSource;
  if(local&&!/^(?:content\/story-illustrations\/[a-z0-9-]+\.svg|dist\/media\/(?:[a-z0-9-]+\/)*[a-z0-9-]+\.webp)$/.test(local))throw Error('Invalid local story artwork path');
  if(!local&&!image.url)throw Error(story.id+": scene "+image.file+" needs image: or local:");
  let url=local?null:new URL(image.url);
  if(!local&&url.protocol!=='https:')throw Error('Story images must use https');
  mkdirSync(dirname(target),{recursive:true});const temp=target+'.download';
  try{
   if(!local){
    // Commons: fetch a resized copy from thumb.wikimedia.org by its computed address (no API call),
    // trying smaller widths for small originals; only then ask the API.
    let r=null;const name=commonsName(url);
    if(name)for(const w of THUMB_WIDTHS){const t=await download(new URL(commonsThumb(name,w)));if(t.ok&&/^image\//.test(t.headers.get('content-type')||'')){r=t;url=new URL(commonsThumb(name,w));break;}}
    if(!r){const title=commonsTitle(url)||(name&&'File:'+name.replaceAll('_',' '));if(title)url=await commonsPicture(title);r=await download(url);}
    if(!r.ok)throw Error(story.id+': story image HTTP '+r.status+' for '+url+(r.status===429?' (rate limited here; CI is not, so commit anyway or wait a few minutes)':''));
    if(/text\/html/i.test(r.headers.get('content-type')||''))throw Error(story.id+': '+image.url+' is a web page, not a picture. Use the direct image address (it usually ends in .jpg or .png).');
    const b=Buffer.from(await r.arrayBuffer());if(b.length>15000000)throw Error('Story image too large');writeFileSync(temp,b);
   }else if(!existsSync(local))throw Error('Missing local story artwork: '+local);
   try{execFileSync('ffmpeg',['-v','error','-y','-i',local||temp,'-map','0:v:0','-vf',"scale=w='min(1280,iw)':h='min(1280,ih)':force_original_aspect_ratio=decrease",'-frames:v','1','-c:v','libwebp','-quality','85',target+'.tmp.webp'],{stdio:['ignore','ignore','pipe']});}
   catch(e){throw Error(story.id+': could not read the picture at '+(local||image.url)+' ('+String(e.stderr||e.message).trim().split('\n')[0]+'). Use a direct .jpg/.png/.webp link.');}
   renameSync(target+'.tmp.webp',target);made[file]=key;
  }catch(e){
   // The publisher logs the scene number (not the address) when a picture fails.
   if(e instanceof Error&&!/^scene \d/.test(e.message))e.message='scene '+file.replace(/\.webp$/,'').split('-').pop()+': '+e.message;
   throw e;
  }finally{rmSync(temp,{force:true});rmSync(target+'.tmp.webp',{force:true});}
 }
}
}finally{save();}
