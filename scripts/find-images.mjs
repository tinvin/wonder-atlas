#!/usr/bin/env node
// Find pictures for cards and stories in one call, and see them on one contact sheet.
// Sources: iNaturalist (default), --wiki, --site <wiki host>, --local, --commons, --nasa, --art (Art Institute of Chicago), --openverse.
// Any source is allowed; licences are cleared separately. Credits are printed when the source has them.
//
//   node scripts/find-images.mjs "Rana temporaria" --stage larva --sheet /tmp/tadpoles.jpg
//   node scripts/find-images.mjs "frogspawn" --commons --sheet /tmp/spawn.jpg
//
// iNaturalist (default) searches research-grade observations of a species or group, so the
// identification is checked by other people, and every photo comes with its licence and
// author. --stage filters by life stage: egg, larva (tadpoles, caterpillars), nymph, pupa,
// juvenile (froglets), adult. --commons searches Wikimedia Commons instead; it asks only
// for the cached 250px previews, which Wikimedia serves even to busy shared IP addresses.
// --site <host> searches the files of any MediaWiki site, which covers games, shows and films:
//   a Fandom wiki (--site <subject>.fandom.com) or a game's own community wiki host.
//
// Each numbered candidate prints ready-to-paste image/credit/image-source lines. Look at the
// sheet, pick by number, and write honest alt text yourself. Full-size pictures are
// downloaded later by the build (story-images.mjs or the pack importer), not here.
import './use-proxy.mjs';
import {mkdtempSync,writeFileSync,rmSync,readFileSync,readdirSync,existsSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {execFileSync} from 'node:child_process';

const argv=process.argv.slice(2);
const flag=(name,fallback)=>{const i=argv.indexOf('--'+name);if(i<0)return fallback;const v=argv[i+1];argv.splice(i,2);return v;};
const has=name=>{const i=argv.indexOf('--'+name);if(i<0)return false;argv.splice(i,1);return true;};
const useWiki=has('wiki'),useLocal=has('local'),useNasa=has('nasa'),useArt=has('art'),useOpenverse=has('openverse'),useCommons=has('commons'), site=flag('site'), sheet=flag('sheet'), stage=flag('stage'), count=Number(flag('n',12)), place=flag('place');
const query=argv.join(' ').trim();
if(!query){console.error('Usage: node scripts/find-images.mjs <species or search words> [--stage larva] [--place 7207] [--wiki | --site <wiki host> | --local | --commons | --nasa | --art | --openverse] [--n 12] [--sheet out.jpg]');process.exit(2);}

const headers={'User-Agent':'WonderAtlas/1.1 (https://dj-wonder-atlas.vinm286.chatgpt.site/)'};
const pause=ms=>new Promise(done=>setTimeout(done,ms));
// Wait once when Wikimedia asks for a short pause (it usually says 10-30s); never loop.
async function get(url){
  let r=await fetch(url,{headers,signal:AbortSignal.timeout(30000)});
  const wait=Number(r.headers.get('retry-after'));
  if(r.status===429&&wait>0&&wait<=40){console.warn(`${new URL(url).hostname} asked to wait ${wait}s; waiting once.`);await pause(wait*1000+500);r=await fetch(url,{headers,signal:AbortSignal.timeout(30000)});}
  return r;
}
async function json(url){
  const r=await get(url);
  if(r.status===429)throw Error(`${new URL(url).hostname} is rate limiting this machine (retry after ${r.headers.get('retry-after')||'?'}s). Don't retry in a loop: use --local (pictures already in the site), iNaturalist for animals and plants, or wait a few minutes.`);
  if(!r.ok)throw Error(`HTTP ${r.status} for ${url}`);
  return r.json();
}
const LICENSES={'cc0':'CC0','cc-by':'CC BY','cc-by-sa':'CC BY-SA','cc-by-nc':'CC BY-NC','cc-by-nc-sa':'CC BY-NC-SA'};
const STAGES={egg:7,larva:6,nymph:5,pupa:4,juvenile:8,adult:2};

async function inaturalist(){
  const taxa=await json('https://api.inaturalist.org/v1/taxa?per_page=1&q='+encodeURIComponent(query));
  const taxon=taxa.results[0];if(!taxon)throw Error('No iNaturalist taxon matches '+JSON.stringify(query));
  console.log(`iNaturalist taxon ${taxon.id}: ${taxon.name}${taxon.preferred_common_name?' ('+taxon.preferred_common_name+')':''}`);
  const params=new URLSearchParams({taxon_id:taxon.id,quality_grade:'research',photos:'true',order_by:'votes',per_page:String(Math.min(count*2,60))});
  if(stage){if(!STAGES[stage])throw Error('Unknown --stage; use '+Object.keys(STAGES).join(', '));params.set('term_id','1');params.set('term_value_id',String(STAGES[stage]));}
  if(place)params.set('place_id',place);
  const found=await json('https://api.inaturalist.org/v1/observations?'+params);
  const out=[];
  for(const obs of found.results){
    const photo=obs.photos.find(p=>LICENSES[p.license_code])||obs.photos[0];if(!photo)continue;
    const author=(photo.attribution.match(/^\(c\)\s*(.*?),/)||[])[1]||obs.user?.name||obs.user?.login;
    out.push({preview:photo.url.replace('/square.','/medium.'),image:photo.url.replace('/square.','/large.'),
      source:'https://www.inaturalist.org/photos/'+photo.id,credit:`${author}, ${LICENSES[photo.license_code]||'all rights reserved'}`,
      note:[obs.species_guess,obs.place_guess,obs.observed_on].filter(Boolean).join(' · ')});
    if(out.length>=count)break;
  }
  return out;
}

async function commons(){
  const params=new URLSearchParams({action:'query',format:'json',formatversion:'2',generator:'search',gsrsearch:'filetype:bitmap '+query,gsrnamespace:'6',gsrlimit:String(count),prop:'imageinfo',iiprop:'url|size|extmetadata',iiurlwidth:'250',iiextmetadatafilter:'LicenseShortName|Artist'});
  let found;
  try{found=await json('https://commons.wikimedia.org/w/api.php?'+params);}
  catch(e){if(!/rate limiting/.test(e.message))throw e;console.warn('Commons API is rate limiting this machine; using api.wikimedia.org instead.');return commonsRest();}
  const strip=s=>(s||'').replace(/<[^>]+>/g,'').replace(/\s+/g,' ').trim();
  return (found.query?.pages||[]).sort((a,b)=>a.index-b.index).map(p=>{const ii=p.imageinfo[0],m=ii.extmetadata||{};
    return {preview:ii.thumburl,image:ii.descriptionurl,source:ii.descriptionurl,
      credit:`${strip(m.Artist?.value)}, ${strip(m.LicenseShortName?.value)}`,note:`${p.title.slice(5)} · ${ii.width}×${ii.height}`};});
}

// Fallback when commons.wikimedia.org answers 429: the Wikimedia REST API on another host.
// It has no licence data, so credit: is left for the build (packs) or the source page (stories).
async function commonsRest(){
  const found=await json('https://api.wikimedia.org/core/v1/commons/search/page?limit=40&q='+encodeURIComponent(query));
  const out=[];
  for(const p of found.pages||[]){
    if(!/^File:.+\.(?:jpe?g|png|webp|tiff?)$/i.test(p.key)||!p.thumbnail?.url)continue;
    const page='https://commons.wikimedia.org/wiki/'+encodeURI(p.key);
    out.push({preview:p.thumbnail.url.replace(/^\/\//,'https://'),image:page,source:page,
      credit:'(packs: leave out, the build reads it from Commons; stories: copy author and licence from the source page)',
      note:p.key.slice(5)});
    if(out.length>=count)break;
  }
  return out;
}

// --local: pictures the site already has (card pictures in content/sections), matched on the
// card's ID, title, description and alt text. No network. Use "local:" in a story scene.
function localPictures(){
  const words=query.toLowerCase().split(/\s+/).filter(Boolean),out=[];
  const dir='content/sections';
  for(const name of existsSync(dir)?readdirSync(dir).filter(n=>n.endsWith('.json')):[]){
    for(const shelf of JSON.parse(readFileSync(join(dir,name),'utf8')).shelves||[])for(const card of shelf.cards||[]){
      const img=card.image;if(!img?.file||!existsSync('dist/'+img.file))continue;
      const text=[card.id,card.title,card.description,img.alt].join(' ').toLowerCase();
      const score=words.filter(w=>new RegExp('\\b'+w.replace(/[^a-z0-9]/g,'')+'s?\\b').test(text)).length;if(!score)continue;
      out.push({score,previewFile:'dist/'+img.file,local:'dist/'+img.file,image:null,credit:img.credit,source:img.source,alt:img.alt,note:`${card.title} (${card.id})`});
    }
  }
  return out.sort((a,b)=>b.score-a.score).slice(0,count);
}

// --wiki: the main picture of matching English Wikipedia articles. Covers almost any topic,
// including products, characters and franchises (some are non-free; credits are cleared later).
async function wiki(){
  const q=new URLSearchParams({action:'query',format:'json',formatversion:'2',generator:'search',gsrsearch:query,gsrlimit:String(Math.min(count*2,40)),prop:'pageimages',piprop:'thumbnail|original',pithumbsize:'250'});
  const found=await json('https://en.wikipedia.org/w/api.php?'+q);
  const clean=u=>u.replace(/\?utm_.*$/,'');
  return (found.query?.pages||[]).sort((a,b)=>a.index-b.index).filter(p=>p.original?.source&&p.thumbnail?.source&&!/\.svg$/i.test(p.original.source)).slice(0,count).map(p=>({
    preview:clean(p.thumbnail.source),image:clean(p.original.source),source:'https://en.wikipedia.org/wiki/'+encodeURIComponent(p.title.replaceAll(' ','_')),
    credit:'Credit to be confirmed',note:`Wikipedia: ${p.title}`}));
}
// --nasa: NASA Image and Video Library. NASA pictures are public domain unless a non-NASA
// photographer is named; the credit says who.
const nasaOnly=who=>who.split(/[\/,]/).map(p=>p.trim()).every(p=>/^(NASA|JPL|JPL-Caltech|Caltech|GSFC|MSFC|JSC|KSC|ARC|GRC|LaRC|AFRC|SSC|HQ|NASA [A-Za-z ]+)$/i.test(p));
async function nasa(){
  const found=await json('https://images-api.nasa.gov/search?media_type=image&page_size='+Math.min(count*2,50)+'&q='+encodeURIComponent(query));
  const out=[];
  for(const item of found.collection?.items||[]){
    const d=item.data?.[0],preview=item.links?.find(l=>l.render==='image')?.href;if(!d||!preview)continue;
    const base=preview.replace(/~[a-z]+\.(jpe?g|png)$/i,'');
    let image=null;
    for(const size of ['~large.jpg','~medium.jpg']){const r=await fetch(base+size,{method:'HEAD',headers}).catch(()=>null);if(r?.ok){image=base+size;break;}}
    if(!image)continue;
    const who=d.photographer||d.secondary_creator||d.center||'NASA';
    out.push({preview,image,source:'https://images.nasa.gov/details/'+encodeURIComponent(d.nasa_id),
      // Only NASA's own work is public domain; partners (ESA, universities) keep their own terms.
      credit:(/nasa/i.test(who)?who:who+' / NASA')+(nasaOnly(who)?', public domain':', via NASA Image Library (check the source page for terms)'),note:`${d.title} · ${(d.date_created||'').slice(0,4)}`});
    if(out.length>=count)break;
  }
  return out;
}
// --art: public-domain (CC0) artworks from the Art Institute of Chicago: history, myths, crafts.
async function art(){
  const q=new URLSearchParams({q:query,limit:String(count),'query[term][is_public_domain]':'true',fields:'id,title,image_id,artist_title,date_display'});
  const found=await json('https://api.artic.edu/api/v1/artworks/search?'+q);
  const iiif=found.config?.iiif_url||'https://www.artic.edu/iiif/2';
  return (found.data||[]).filter(a=>a.image_id).map(a=>({preview:`${iiif}/${a.image_id}/full/200,/0/default.jpg`,
    image:`${iiif}/${a.image_id}/full/843,/0/default.jpg`,source:'https://www.artic.edu/artworks/'+a.id,
    credit:`${a.artist_title||'Unknown artist'}, public domain (Art Institute of Chicago)`,note:`${a.title} · ${a.date_display||''}`}));
}
// --openverse: openly licensed pictures gathered from Flickr, museums and other sites.
async function openverse(){
  const q=new URLSearchParams({q:query,page_size:String(count),mature:'false'});
  let found;
  try{found=await json('https://api.openverse.org/v1/images/?'+q);}
  catch(e){throw Error('Openverse is not answering ('+((e.message.match(/HTTP \d+|rate limiting/)||['no response'])[0])+'); it is often busy.');}
  const name=l=>({cc0:'CC0',pdm:'public domain'}[l]||'CC '+l.toUpperCase().replace(/-/g,'-'));
  return (found.results||[]).map(r=>({preview:r.thumbnail||r.url,image:r.url,source:r.foreign_landing_url||r.url,
    credit:`${r.creator||'Unknown'}, ${name(r.license)}${r.license_version&&!['cc0','pdm'].includes(r.license)?' '+r.license_version:''}`,
    note:`${r.title||'untitled'} · ${r.source||r.provider||''}`}));
}

// --site <host>: files on any MediaWiki site (Fandom wikis, a game's own community wiki ...).
// Game, show and film wikis hold screenshots, official artwork and stills that Commons lacks.
async function mediawiki(){
  const host=site.replace(/^https?:\/\//,'').replace(/\/+$/,'');
  const params=new URLSearchParams({action:'query',format:'json',formatversion:'2',generator:'search',gsrsearch:query,gsrnamespace:'6',gsrlimit:String(Math.min(count*3,50)),prop:'imageinfo',iiprop:'url|size|mime|extmetadata',iiurlwidth:'250',iiextmetadatafilter:'LicenseShortName|Artist'});
  let found=null,lastError;
  for(const path of host.includes('/')?['']:['/api.php','/w/api.php']){
    try{found=await json(`https://${host}${path}?${params}`);if(found.query||found.batchcomplete)break;}catch(e){lastError=e;}
  }
  if(!found)throw lastError||Error('No MediaWiki API at '+host);
  const strip=s=>(s||'').replace(/<[^>]+>/g,'').replace(/\s+/g,' ').trim();
  const out=[];let refused=0;
  for(const p of (found.query?.pages||[]).sort((a,b)=>a.index-b.index)){
    const ii=p.imageinfo?.[0];
    if(!ii||!/^image\/(?:jpeg|png|webp|avif|gif)$/.test(ii.mime)||Math.max(ii.width,ii.height)<400)continue;
    // The build downloads the full file with the same User-Agent; skip files the host refuses to serve it.
    const r=await fetch(ii.url,{headers,signal:AbortSignal.timeout(20000)}).catch(()=>null);
    r?.body?.cancel().catch(()=>{});
    if(!r?.ok||!/^image\//.test(r.headers.get('content-type')||'')){refused++;continue;}
    const m=Array.isArray(ii.extmetadata)?{}:ii.extmetadata||{};
    const credit=[strip(m.Artist?.value),strip(m.LicenseShortName?.value)].filter(Boolean).join(', ')||host;
    out.push({preview:ii.thumburl||ii.url,image:ii.url,source:ii.descriptionurl,credit,note:`${p.title.slice(5)} · ${ii.width}×${ii.height}`});
    if(out.length>=count)break;
  }
  if(refused)console.warn(`${refused} file(s) on ${host} refuse downloads from the build, so they are left out.${out.length?'':' Try another --site.'}`);
  return out;
}

let candidates;
try{candidates=site?await mediawiki():useWiki?await wiki():useLocal?localPictures():useNasa?await nasa():useArt?await art():useOpenverse?await openverse():useCommons?await commons():await inaturalist();}
catch(e){console.error('No pictures: '+e.message.replace(/^Error: /,'')+'\nTry another source from the image source table in AGENT-BRIEF.md.');process.exit(1);}
if(!candidates.length){console.log(useLocal?'No existing picture matches. Try other words, or --commons.':'No pictures found. Try a broader name, another --stage, or another source (--site, --wiki, --commons, --openverse).');process.exit(1);}
// image-source: is the picture's credit page in both packs and stories (source: in a pack is the fact source).
candidates.forEach((c,i)=>console.log(`\n[${i}] ${c.note}\n${c.local?'local: '+c.local:'image: '+c.image}\n${c.alt?'alt: '+c.alt+'\n':''}credit: ${c.credit}\nimage-source: ${c.source}`));

if(sheet){
  const work=mkdtempSync(join(tmpdir(),'atlas-sheet-'));
  try{
    let n=0;const missing=[];
    for(const [i,c] of candidates.entries()){
      if(c.previewFile){execFileSync('ffmpeg',['-v','error','-y','-i',c.previewFile,'-frames:v','1',join(work,'in-'+i+'.png')]);}
      const r=c.previewFile?{ok:true,arrayBuffer:async()=>readFileSync(join(work,'in-'+i+'.png'))}:await get(c.preview).catch(()=>({ok:false}));
      if(!r.ok)missing.push(i);else if(!c.previewFile)await pause(300);
      const file=join(work,'in-'+i);
      if(r.ok)writeFileSync(file,Buffer.from(await r.arrayBuffer()));
      const tile=join(work,String(n).padStart(3,'0')+'.jpg');
      const fit='format=rgb24,scale=320:240:force_original_aspect_ratio=decrease,pad=320:240:(ow-iw)/2:(oh-ih)/2:color=gray';
      const label=`,drawtext=text='${i}':x=6:y=4:fontsize=30:fontcolor=yellow:box=1:boxcolor=black@0.7:boxborderw=4`;
      const args=r.ok?['-i',file]:['-f','lavfi','-i','color=gray:s=320x240'];
      try{execFileSync('ffmpeg',['-v','error','-y',...args,'-frames:v','1','-vf',fit+label,tile]);}
      catch{execFileSync('ffmpeg',['-v','error','-y',...args,'-frames:v','1','-vf',fit,tile]);}
      n++;
    }
    execFileSync('ffmpeg',['-v','error','-y','-framerate','1','-i',join(work,'%03d.jpg'),'-vf',`tile=4x${Math.ceil(n/4)}:padding=4:color=white`,'-frames:v','1','-q:v','4',sheet]);
    console.log(`\nContact sheet: ${sheet} (numbers match the list above)`);
    if(missing.length)console.log(`No preview for ${missing.join(', ')} (gray tiles): the picture host is busy. Don't choose those blind; run the same search again in a minute, or open their image-source page.`);
  }finally{rmSync(work,{recursive:true,force:true});}
}
