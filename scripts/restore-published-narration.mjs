// Reuse recorded voices from the current public release only when the complete
// desired script hash agrees with its content-addressed audio filename.
import './use-proxy.mjs';
import {readFileSync,readdirSync,existsSync,mkdirSync,writeFileSync,renameSync} from 'node:fs';
import {canReuseLegacyStory,cardSpeech,headingId,headingSpeech,legacyStoryNarrationHash,sectionSpeech,speechHashes,speechPlans,storyNarrationHashes,storySpeech} from './narration-text.mjs';
import {cutawayNarration,passportNarration,supplementalNarration} from './supplemental-narration.mjs';
import {listPackFiles,readPack,storyFiles,readStory} from './sources.mjs';
const origin=process.env.ATLAS_SITE_ORIGIN||'https://dj-wonder-atlas.vinm286.chatgpt.site';
// The Site is owner-only, so public reads get 401. With a catalog token (preview or maintain scope),
// read the same files from the active browser release instead.
const token=process.env.ATLAS_CONTENT_TOKEN;
const readPublished=(path,ms)=>fetch(token?origin+'/api/atlas-content/browser-preview?path='+encodeURIComponent('/'+path):origin+'/'+path,
 {signal:AbortSignal.timeout(ms),headers:token?{authorization:'Bearer '+token}:{}});
const read=path=>JSON.parse(readFileSync(path,'utf8'));
const lockPath='content/narration-lock.json';
const lock=read(lockPath);
function assignment(code,name){
 const marker='const '+name+' = ',start=code.indexOf(marker);
 if(start<0)throw Error('Missing published audio index: '+name);
 const end=code.indexOf(';\n',start);
 if(end<0)throw Error('Incomplete published audio index');
 return JSON.parse(code.slice(start+marker.length,end));
}
async function restore(){
 const response=await readPublished('atlas-content.js',20000);
 if(!response.ok)throw Error('Published audio index HTTP '+response.status);
 const code=await response.text();
 const sections=assignment(code,'atlasContentSections');
 const headings=assignment(code,'atlasHeadingNarration');
 const intros=assignment(code,'atlasSectionNarration');
 const extras=code.includes('const atlasSupplementalNarration = ')?assignment(code,'atlasSupplementalNarration'):{};
 const published=new Map(sections.flatMap(s=>s.shelves.flatMap(g=>g.cards.map(c=>[c.id,c.narrationFile]))));
 const candidates=[],desired=new Map(),titles=new Map(Object.entries(read('content/section-titles.json')));
 function want(id,text,file){
  if(typeof text!=='string'||typeof file!=='string'||! /^[a-z0-9-]+\.mp3$/.test(file))return;
  candidates.push({id,text,file});
 }
 const sources=[];
 if(existsSync('content/sections'))for(const file of readdirSync('content/sections').filter(x=>x.endsWith('.json')).sort())sources.push(read('content/sections/'+file));
 for(const file of listPackFiles('.')){try{sources.push(readPack(file).pack);}catch(_){/* check-packs reports it */}}
 {
  for(const value of sources){
   for(const s of value.sections||[value]){
    if(s.id&&s.title)titles.set(s.id,s.title);
    for(const shelf of s.shelves||[])for(const card of shelf.cards||[]){
     if(card.narration)want(card.id,cardSpeech(card.narration),published.get(card.id));
    }
   }
  }
 }
 // Same precedence as content.mjs: taxonomy title overrides win over section and hub titles.
 const taxonomy=read('content/taxonomy.json');
 for(const hub of taxonomy.hubs||[])titles.set(hub.id,hub.title);
 if(existsSync('content/hubs'))for(const file of readdirSync('content/hubs').filter(x=>x.endsWith('.json')))titles.set(read('content/hubs/'+file).id,read('content/hubs/'+file).title);
 for(const value of sources)for(const hub of value.hubs||[])if(!titles.has(hub.id))titles.set(hub.id,hub.title);
 for(const [id,title] of Object.entries(taxonomy.titles||{}))titles.set(id,title);
 for(const [id,file] of Object.entries(intros)){
  const title=titles.get(id);if(title)want('section:'+id,sectionSpeech(title),file);
 }
 for(const [label,file] of Object.entries(headings)){
  want(headingId(label),headingSpeech(label),file);
 }
 if(Object.keys(extras).length){
  const quiz=Object.keys(extras).some(id=>!/^(?:passport|cutaway)-/.test(id))?supplementalNarration('dist').clips:{};
  const cutaways=Object.keys(extras).some(id=>id.startsWith('cutaway-'))?cutawayNarration('dist'):{};
  // Close to the compiled taxonomy; a hub line whose text differs is simply recorded again.
  const passport=passportNarration('dist',{roots:taxonomy.rootOrder||[],titles:Object.fromEntries(titles)});
  const clips={...quiz,...passport,...cutaways};
  for(const [id,file] of Object.entries(extras))want(id,clips[id],file);
 }
 const plans=speechPlans(candidates.map(({text})=>text));
 for(const {id,text,file} of candidates){
  const scriptHash=speechHashes(plans.get(text)).find(hash=>file.endsWith('-'+hash.slice(0,12)+'.mp3'));
  if(!scriptHash)continue;
  const path='audio/'+file;
  if(!desired.has(path))desired.set(path,[]);
  desired.get(path).push({id,scriptHash,file:path});
 }
 mkdirSync('dist/audio',{recursive:true});
 const queue=[...desired];let restored=0,unavailable=0;
 async function worker(){
  while(queue.length){
   const [file,entries]=queue.shift(),target='dist/'+file;
   if(!existsSync(target)){
    try{
     const r=await readPublished(file,20000);
     if(!r.ok||new URL(r.url).origin!==origin)throw Error('Audio unavailable');
     const bytes=Buffer.from(await r.arrayBuffer());
     const mp3=bytes.toString('ascii',0,3)==='ID3'||(bytes[0]===255&&(bytes[1]&224)===224);
     if(!mp3||bytes.length<100||bytes.length>4000000)throw Error('Invalid audio');
     writeFileSync(target+'.restore',bytes);renameSync(target+'.restore',target);restored++;
    }catch(_){unavailable++;continue;}
   }
   for(const {id,...entry} of entries)lock[id]=entry;
  }
 }
 await Promise.all(Array.from({length:8},worker));
 writeFileSync(lockPath,JSON.stringify(Object.fromEntries(Object.entries(lock).sort(([a],[b])=>a.localeCompare(b))),null,2)+'\n');
 console.log(`Reused published narration: ${restored} downloads, ${unavailable} unavailable. Changed or missing scripts will be recorded normally.`);
}
// Stories: reuse the live continuous recording when its title and spoken paragraphs match.
// The live bundle already carries the measured duration and scene cues for that audio.
async function restoreStories(){
 const storyLockPath='content/stories-lock.json',storyDir='content/stories';
 if(!existsSync(storyDir))return;
 mkdirSync('dist/audio',{recursive:true});
 const storyLock=existsSync(storyLockPath)?read(storyLockPath):{};
 const response=await readPublished('stories-data.js',20000);
 if(!response.ok)throw Error('Published story index HTTP '+response.status);
 const code=await response.text(),marker='window.WonderStoryData = ';
 if(!code.startsWith(marker))throw Error('Unexpected published story index');
 const live=new Map(JSON.parse(code.slice(marker.length).trim().replace(/;$/,'')).map(s=>[s.id,s]));
 const stories=storyFiles(storyDir).map(readStory);
 const plans=speechPlans([...stories,...live.values()].flatMap(story=>[
  ...storySpeech(story),...story.scenes.map(scene=>scene.text),
 ]));
 let reused=0,unavailable=0;
 for(const story of stories){
  const hashes=storyNarrationHashes(story,plans),published=live.get(story.id);
  const current=storyLock[story.id];
  if(hashes.includes(current?.hash)&&existsSync('dist/'+current.audio))continue;
  if(!published||published.scenes.length!==story.scenes.length)continue;
  const audioFor=digest=>'audio/story-'+story.id+'-'+digest.slice(0,12)+'.mp3';
  const legacy=legacyStoryNarrationHash(story);
  const publishedHashes=storyNarrationHashes(published,plans);
  let audioHash=hashes.find(hash=>published.audio===audioFor(hash)&&publishedHashes.includes(hash));
  if(!audioHash){
   if(!canReuseLegacyStory(story,plans))continue;
   const lockedLegacyAudio=current?.hash===legacy && current.audio===published.audio;
   if(!/^audio\/story-[a-z0-9-]+\.mp3$/.test(published.audio??'') ||
      (!lockedLegacyAudio && published.audio!==audioFor(legacy)) ||
      legacyStoryNarrationHash(published)!==legacy)continue;
   // Keep older paragraph-only recordings identified by their original hash for the title migration.
   audioHash=legacy;
  }
  const cues=published.scenes.map(({start,end})=>({start,end}));
  if(!cues.every(c=>Number.isFinite(c.start)&&Number.isFinite(c.end)&&c.end>c.start)||!Number.isFinite(published.duration))continue;
  const target='dist/'+published.audio;
  if(!existsSync(target)){
   try{
    const r=await readPublished(published.audio,60000);
    if(!r.ok||new URL(r.url).origin!==origin)throw Error('Audio unavailable');
    const bytes=Buffer.from(await r.arrayBuffer());
    const mp3=bytes.toString('ascii',0,3)==='ID3'||(bytes[0]===255&&(bytes[1]&224)===224);
    if(!mp3||bytes.length<1000||bytes.length>40000000)throw Error('Invalid audio');
    writeFileSync(target+'.restore',bytes);renameSync(target+'.restore',target);
   }catch(_){unavailable++;continue;}
  }
  storyLock[story.id]={hash:audioHash,audio:published.audio,duration:published.duration,cues};reused++;
 }
 writeFileSync(storyLockPath,JSON.stringify(storyLock,null,2)+'\n');
 console.log(`Reused published story narration: ${reused} stories, ${unavailable} unavailable.`);
}
try{await restore();}catch(error){console.log('Published narration cache unavailable; using normal recording: '+error.message);}
try{await restoreStories();}catch(error){console.log('Published story narration unavailable; using normal recording: '+error.message);}
