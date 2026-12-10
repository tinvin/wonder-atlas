import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,mkdirSync,writeFileSync,readFileSync,existsSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join,resolve} from 'node:path';
import {createHash} from 'node:crypto';
import {execFileSync} from 'node:child_process';
import {canReuseLegacyStory,legacyStoryNarrationHash,speechHash,speechHashes,speechPlans,storyNarrationHash,storyNarrationHashes,storySpeech} from './narration-text.mjs';
const hash=s=>createHash('sha256').update(s).digest('hex');
const name=(id,text)=>'atlas-'+id+'-'+hash(text).slice(0,12)+'.mp3';
test('published cache reuses matching scripts and refuses changed scripts, invalid audio, and redirects',()=>{
 const root=mkdtempSync(join(tmpdir(),'atlas-voice-cache-'));
 const write=(path,data)=>writeFileSync(join(root,path),typeof data==='string'?data:JSON.stringify(data));
 try{
  for(const dir of ['content/sections','content/packs','dist/audio'])mkdirSync(join(root,dir),{recursive:true});
  const cards=[{id:'same',narration:'An unchanged script.'},{id:'changed',narration:'A new script.'},{id:'broken',narration:'Broken audio.'},{id:'redirected',narration:'Redirected audio.'}];
  write('content/sections/test.json',{id:'test',title:'Test',shelves:[{cards}]});
  write('content/section-titles.json',{});write('content/taxonomy.json',{hubs:[]});
  write('content/narration-lock.json',{sentinel:{scriptHash:'keep',file:'audio/keep.mp3'}});
  const published=cards.map(c=>({...c,narrationFile:name(c.id,c.id==='changed'?'An old script.':c.narration)}));
  const label='Bows & arrows',speech='Bows and arrows.';
  const code='const atlasContentSections = '+JSON.stringify([{shelves:[{cards:published}]}])+';\n'+
   'const atlasHeadingNarration = '+JSON.stringify({[label]:'heading-'+hash(speech).slice(0,12)+'.mp3'})+';\n'+
   'const atlasSectionNarration = {};\n';
  write('published.js',code);
  write('mock-fetch.mjs',`import {readFileSync,appendFileSync} from 'node:fs';
   globalThis.fetch=async url=>{
    appendFileSync('requests.txt',url+'\\n');
    if(url.endsWith('/atlas-content.js'))return {ok:true,text:async()=>readFileSync('published.js','utf8')};
    const bytes=url.includes('atlas-broken-')?Buffer.from('not audio'):Buffer.concat([Buffer.from('ID3'),Buffer.alloc(200)]);
    return {ok:true,url:url.includes('atlas-redirected-')?'https://example.com/clip.mp3':url,arrayBuffer:async()=>bytes};
   };`);
  execFileSync(process.execPath,['--import',join(root,'mock-fetch.mjs'),resolve('scripts/restore-published-narration.mjs')],{cwd:root});
  const lock=JSON.parse(readFileSync(join(root,'content/narration-lock.json'),'utf8'));
  assert.equal(lock.same.scriptHash,hash(cards[0].narration));
  assert.equal(lock['heading:'+hash(label).slice(0,16)].scriptHash,hash(speech));
  assert.equal(lock.sentinel.scriptHash,'keep');
  for(const id of ['changed','broken','redirected'])assert.equal(lock[id],undefined);
  const requests=readFileSync(join(root,'requests.txt'),'utf8');
  assert(!requests.includes('atlas-changed-'),'Changed scripts must not reuse an older recording');
  assert(existsSync(join(root,'dist/audio',name('same',cards[0].narration))));
  assert(!existsSync(join(root,'dist/audio',name('broken',cards[2].narration))));
 }finally{rmSync(root,{recursive:true,force:true});}
});

test('story narration opens with the title before the first scene',()=>{
 const story={title:'Fire & Ice!',scenes:[{text:'One.'},{text:'Two.'}]};
 assert.deepEqual(storySpeech(story),['Fire and Ice!\n\nOne.','Two.']);
 assert.equal(story.scenes[0].text,'One.');
 assert.notEqual(storyNarrationHash({...story,title:'Fire and Earth'}),storyNarrationHash(story));
});

test('pronunciation changes invalidate only matching clips and story recordings',()=>{
 const story={title:'A Moon of Saturn',scenes:[{text:'We landed on Enceladus.'},{text:'Then we left.'}]};
 const paragraphs=storySpeech(story);
 const plain=new Map(paragraphs.map(text=>[text,text]));
 const approved=speechPlans([...paragraphs,...story.scenes.map(({text})=>text)]);
 const edited=new Map(approved);
 edited.set(paragraphs[0],approved.get(paragraphs[0]).map(part=>
  typeof part==='string'?part:{phonemes:'ɛnˈsɛlɛdəs'}));
 assert.equal(speechHash(approved.get(paragraphs[1])),speechHash(plain.get(paragraphs[1])));
 assert.notEqual(speechHash(approved.get(paragraphs[0])),speechHash(plain.get(paragraphs[0])));
 assert.notEqual(storyNarrationHash(story,plain),storyNarrationHash(story,approved));
 assert.notEqual(storyNarrationHash(story,approved),storyNarrationHash(story,edited));
 assert.equal(storyNarrationHash(story,new Map(plain)),storyNarrationHash(story,plain));
 assert.equal(canReuseLegacyStory(story,approved),false);
 assert.deepEqual(story.scenes.map(({text})=>text),['We landed on Enceladus.','Then we left.']);
});

test('new speech uses a new key while accepting existing 100% recordings of the same speech',()=>{
 const text='This clip was already recorded.';
 const story={title:'A Known Story',scenes:[{text}]};
 const changed={...story,scenes:[{text:'Now the words have changed.'}]};
 const hashes=speechHashes(text);
 assert.equal(hashes[0],speechHash(text));
 assert.equal(hashes[1],hash(text));
 assert.notEqual(hashes[0],hashes[1]);
 const storyHashes=storyNarrationHashes(story);
 assert.equal(storyHashes[1],hash(JSON.stringify(storySpeech(story))));
 assert(!storyNarrationHashes(changed).some(key=>storyHashes.includes(key)));
});

test('published cache honours taxonomy title overrides and verifies story titles, scripts and filenames',()=>{
 const root=mkdtempSync(join(tmpdir(),'atlas-story-cache-'));
 const write=(path,data)=>writeFileSync(join(root,path),typeof data==='string'?data:JSON.stringify(data));
 try{
  for(const dir of ['content/sections','content/stories','dist/audio'])mkdirSync(join(root,dir),{recursive:true});
  write('content/sections/pond.json',{id:'pond',title:'Pond Explorers',shelves:[]});
  write('content/section-titles.json',{});
  write('content/taxonomy.json',{hubs:[],titles:{pond:'Ponds & Wetlands'}});
  write('content/narration-lock.json',{});
  const sectionFile='section-pond-'+hash('Ponds and Wetlands.').slice(0,12)+'.mp3';
  const scene=(id,text)=>({id,title:id,chapter:'c',text,image:{file:'media/stories/'+id+'.webp',alt:'x',source:'https://example.com'}});
  const same={schemaVersion:1,id:'same',title:'The Original Title',scenes:[scene('a','One.'),scene('b','Two.')]};
  const edited={...same,id:'edited',scenes:[scene('a','One.'),scene('b','Two, revised.')]};
  const renamed={...same,id:'renamed',title:'A New Title'};
  const legacy={...same,id:'legacy'};
  // Only a picture caption changed: still the same recording.
  write('content/stories/same.json',{...same,scenes:same.scenes.map(s=>({...s,image:{...s.image,alt:'new alt'}}))});
  write('content/stories/edited.json',edited);
  write('content/stories/renamed.json',renamed);
  write('content/stories/legacy.json',legacy);
  const legacyAudio='audio/story-legacy-original-filename.mp3';
  write('content/stories-lock.json',{legacy:{hash:legacyStoryNarrationHash(legacy),audio:legacyAudio}});
  const audioName=(s,digest=storyNarrationHashes(s).at(-1))=>'audio/story-'+s.id+'-'+digest.slice(0,12)+'.mp3';
  const live=[same,{...edited,scenes:same.scenes},{...renamed,title:same.title},legacy].map(s=>({...s,
   audio:s.id==='legacy'?legacyAudio:audioName(s),duration:8,
   scenes:s.scenes.map((c,i)=>({...c,start:i*4,end:i*4+4}))}));
  write('published.js','const atlasContentSections = [];\nconst atlasHeadingNarration = {};\nconst atlasSectionNarration = '+JSON.stringify({pond:sectionFile})+';\n');
  write('stories.js','window.WonderStoryData = '+JSON.stringify(live,null,2)+';\n');
  write('mock-fetch.mjs',`import {readFileSync} from 'node:fs';
   globalThis.fetch=async url=>{
    if(url.endsWith('/atlas-content.js'))return {ok:true,text:async()=>readFileSync('published.js','utf8')};
    if(url.endsWith('/stories-data.js'))return {ok:true,text:async()=>readFileSync('stories.js','utf8')};
    return {ok:true,url,arrayBuffer:async()=>Buffer.concat([Buffer.from('ID3'),Buffer.alloc(2000)])};
   };`);
  execFileSync(process.execPath,['--import',join(root,'mock-fetch.mjs'),resolve('scripts/restore-published-narration.mjs')],{cwd:root});
  const lock=JSON.parse(readFileSync(join(root,'content/narration-lock.json'),'utf8'));
  assert.equal(lock['section:pond']?.file,'audio/'+sectionFile);
  const stories=JSON.parse(readFileSync(join(root,'content/stories-lock.json'),'utf8'));
  assert.equal(stories.same.audio,audioName(same));
  assert.deepEqual(stories.same.cues,[{start:0,end:4},{start:4,end:8}]);
  assert(existsSync(join(root,'dist',audioName(same))));
  assert.equal(stories.edited,undefined,'A changed paragraph must be recorded again');
  assert.equal(stories.renamed,undefined,'A changed spoken title must be recorded again');
  assert.equal(stories.legacy.hash,legacyStoryNarrationHash(legacy),
   'An older recording remains identified as paragraph-only so the compiler adds its title');
  assert.deepEqual(stories.legacy.cues,[{start:0,end:4},{start:4,end:8}]);
  assert(existsSync(join(root,'dist',legacyAudio)));
  assert.notEqual(stories.legacy.hash,storyNarrationHash(legacy));
 }finally{rmSync(root,{recursive:true,force:true});}
});

test('published cache restores cutaway and passport clips whose lines still match',()=>{
 const root=mkdtempSync(join(tmpdir(),'atlas-extra-cache-'));
 const write=(path,data)=>writeFileSync(join(root,path),typeof data==='string'?data:JSON.stringify(data));
 try{
  for(const dir of ['content/sections','dist/audio'])mkdirSync(join(root,dir),{recursive:true});
  write('dist/passport-store.js',readFileSync(resolve('dist','passport-store.js'),'utf8'));
  write('dist/cutaway-data.js', 'globalThis.CutawayCore = {narration:()=>({"cutaway-sample":"Sample. One fictional drawing.","cutaway-other":"Other. Another fictional drawing."})};');
  write('dist/how-it-works-data.js','// Neutral fixture extension');
  write('content/section-titles.json',{});write('content/taxonomy.json',{hubs:[]});
  write('content/narration-lock.json',{});
  const lines=execFileSync(process.execPath,['--input-type=module','-e',
   "import {cutawayNarration} from "+JSON.stringify(resolve('scripts/supplemental-narration.mjs'))+";console.log(JSON.stringify(cutawayNarration('dist')))"],{cwd:root,encoding:'utf8'});
  const cutaways=JSON.parse(lines);
  const plans=speechPlans([cutaways['cutaway-sample']]);
  const file=id=>id+'-'+speechHashes(plans.get(cutaways[id]))[0].slice(0,12)+'.mp3';
  const extras={'cutaway-sample':file('cutaway-sample'),'cutaway-other':'cutaway-other-000000000000.mp3'};
  write('published.js','const atlasContentSections = [];\nconst atlasHeadingNarration = {};\nconst atlasSectionNarration = {};\n'+
   'const atlasSupplementalNarration = '+JSON.stringify(extras)+';\n');
  write('mock-fetch.mjs',`import {readFileSync} from 'node:fs';
   globalThis.fetch=async url=>{
    if(url.endsWith('/atlas-content.js'))return {ok:true,text:async()=>readFileSync('published.js','utf8')};
    return {ok:true,url,arrayBuffer:async()=>Buffer.concat([Buffer.from('ID3'),Buffer.alloc(200)])};
   };`);
  execFileSync(process.execPath,['--import',join(root,'mock-fetch.mjs'),resolve('scripts/restore-published-narration.mjs')],{cwd:root});
  const lock=JSON.parse(readFileSync(join(root,'content/narration-lock.json'),'utf8'));
  assert.equal(lock['cutaway-sample']?.file,'audio/'+extras['cutaway-sample']);
  assert.equal(lock['cutaway-other'],undefined,'A clip recorded for different words must be recorded again');
  assert(existsSync(join(root,'dist/audio',extras['cutaway-sample'])));
 }finally{rmSync(root,{recursive:true,force:true});}
});
