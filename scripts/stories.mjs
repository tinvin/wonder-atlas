// Compile illustrated stories with the same offline Kokoro Heart recorder as Atlas cards.
import {appendFileSync,readFileSync,writeFileSync,existsSync,mkdirSync,rmSync} from 'node:fs';
import {spawnSync,execFileSync} from 'node:child_process';
import {homedir} from 'node:os';
import {join} from 'node:path';
import assert from 'node:assert/strict';
import {canReuseLegacyStory,headingSpeech,legacyStoryNarrationHash,recordingInput,speechPlans,storyNarrationHashes,storySpeech} from './narration-text.mjs';
import {loadStories} from './sources.mjs';
const mode=process.argv[2]||'build';
// `narrate <id>...` records only those stories; recording never needs the pictures.
const only=new Set(process.argv.slice(3));
const dir='content/stories', output='dist/stories-data.js';
function decode(file, maxBuffer=12*1024*1024){
 return execFileSync('ffmpeg',['-v','error','-i',file,'-f','s16le','-ar','24000','-ac','1','-'],{maxBuffer});
}
// Stories may be JSON (schema.json) or Markdown (expanded by scripts/sources.mjs).
const stories=loadStories(dir);
const selected=mode==='narrate' && only.size ? stories.filter(story=>only.has(story.id)) : stories;
const plans=speechPlans(selected.flatMap(story=>[
 ...storySpeech(story),headingSpeech(story.title),...story.scenes.map(scene=>scene.text),
]));
const lockFile='content/stories-lock.json';
const lock=existsSync(lockFile)?JSON.parse(readFileSync(lockFile,'utf8')):{};
const ids=new Set();
for(const story of selected){
 assert.equal(story.schemaVersion,1); assert.match(story.id,/^[a-z0-9-]+$/); assert(!ids.has(story.id));ids.add(story.id);
 assert(['story','summary','explainer'].includes(story.kind));assert(story.title && story.scenes.length && story.chapters.length);
 const chapters=new Set(story.chapters.map(c=>c.id)), scenes=new Set();
 assert.equal(chapters.size,story.chapters.length);
 for(const c of story.chapters) assert(story.scenes.some(s=>s.chapter===c.id),'Empty chapter '+c.id);
 let prior=-1;
 for(const scene of story.scenes){
  assert(!scenes.has(scene.id));scenes.add(scene.id);assert(scene.text && scene.title && chapters.has(scene.chapter));
  const order=story.chapters.findIndex(c=>c.id===scene.chapter);assert(order>=prior,'Chapters must be contiguous');prior=order;
  assert.match(scene.image.file,/^media\/stories\/[a-z0-9-]+\.webp$/);if(mode!=='narrate')assert(existsSync('dist/'+scene.image.file),'Missing '+scene.image.file+' (run node scripts/story-images.mjs)');
  assert(scene.image.alt && (!scene.image.source || new URL(scene.image.source).protocol==='https:'));
 }
 const hashes=storyNarrationHashes(story,plans), digest=hashes[0];
 let recorded=lock[story.id];
 if(mode==='narrate' && (!hashes.includes(recorded?.hash) || !existsSync('dist/'+recorded.audio))){
  const model=process.env.ATLAS_KOKORO_DIR||join(homedir(),'.cache/wonder-atlas-kokoro');
  const temp=join(process.env.TMPDIR||'/tmp','atlas-story-'+process.pid);mkdirSync(temp,{recursive:true});
  const legacy=canReuseLegacyStory(story,plans) && recorded?.hash===legacyStoryNarrationHash(story) &&
   recorded.cues?.length===story.scenes.length && existsSync('dist/'+recorded.audio) ? recorded : null;
  const speech=storySpeech(story);
  const title=headingSpeech(story.title);
  const jobs=legacy ? [{id:'heading:'+story.id,...recordingInput(title,plans.get(title)),file:'0.mp3'}] :
   story.scenes.map((s,i)=>({id:'story:'+s.id,...recordingInput(speech[i],plans.get(speech[i])),file:i+'.mp3'}));
  const python=process.env.ATLAS_KOKORO_PYTHON||join(model,'venv/bin/python');
  const run=spawnSync(python,['scripts/narrate.py',model,temp],{input:JSON.stringify(jobs),stdio:['pipe','inherit','inherit']});
  assert.equal(run.status,0,'Story recording failed');
  let cursor=0;let cues=[];const raw=join(temp,'continuous.pcm');writeFileSync(raw,'');
  // Decode each scene to PCM: exact sample counts make cues independent of MP3 frame padding.
  for(let i=0;i<jobs.length;i++){
   const pcm=decode(join(temp,jobs[i].file));
   appendFileSync(raw,pcm);
   const duration=pcm.length/48000;cues.push({start:cursor,end:cursor+duration});cursor+=duration;
  }
  if(legacy){
   const body=decode('dist/'+legacy.audio,64*1024*1024);
   appendFileSync(raw,body);
   const introDuration=cursor;
   cursor+=body.length/48000;
   cues=legacy.cues.map(({start,end},i)=>({start:i===0?0:start+introDuration,end:end+introDuration}));
   cues.at(-1).end=cursor;
  }
  const audio='audio/story-'+story.id+'-'+digest.slice(0,12)+'.mp3';
  execFileSync('ffmpeg',['-v','error','-y','-f','s16le','-ar','24000','-ac','1','-i',raw,'-codec:a','libmp3lame','-b:a','48k','dist/'+audio]);
  recorded={hash:digest,audio,duration:cursor,cues};lock[story.id]=recorded;rmSync(temp,{recursive:true,force:true});
  writeFileSync(lockFile,JSON.stringify(lock,null,2)+'\n');
 }
 // Keep long-form narration inside its requested listening window. All cue times
 // use the same uniform tempo adjustment, including the final audio sample count.
 if(hashes.includes(recorded?.hash) && recorded.duration>story.durationRange[1]){
  const factor=recorded.duration/(story.durationRange[1]-15);
  assert(factor<=1.3,'Script is too long; shorten it before recording');
  const temporary='dist/'+recorded.audio+'.tmp.mp3';
  execFileSync('ffmpeg',['-v','error','-y','-i','dist/'+recorded.audio,'-af','atempo='+factor,'-codec:a','libmp3lame','-b:a','48k',temporary]);
  const {renameSync}=await import('node:fs');renameSync(temporary,'dist/'+recorded.audio);
  recorded.cues=recorded.cues.map(c=>({start:c.start/factor,end:c.end/factor}));
  recorded.duration/=factor;recorded.tempo=factor;writeFileSync(lockFile,JSON.stringify(lock,null,2)+'\n');
 }
 assert(hashes.includes(recorded?.hash),'Record story first: npm run stories:narrate');
 assert(existsSync('dist/'+recorded.audio));assert.equal(recorded.cues.length,story.scenes.length);
 assert(recorded.duration>=story.durationRange[0] && recorded.duration<=story.durationRange[1],story.id+' duration '+recorded.duration+' outside requested range');
 assert(recorded.duration/story.scenes.length<=25,story.id+': '+story.scenes.length+' pictures across '+Math.round(recorded.duration)+'s of narration is more than 25s per picture; add scenes (npm run stories:lint -- '+story.id+')');
 Object.assign(story,{audio:recorded.audio,duration:recorded.duration});
 story.scenes=story.scenes.map((s,i)=>({...s,...recorded.cues[i]}));
 story.chapters=story.chapters.map(c=>({...c,start:story.scenes.find(s=>s.chapter===c.id).start}));
 console.log(story.id+': '+story.duration.toFixed(1)+'s, '+story.scenes.length+' synchronized images');
}
const compiled='window.WonderStoryData = '+JSON.stringify(stories,null,2)+';\n';
if(mode==='check') assert.equal(readFileSync(output,'utf8'),compiled,'Story bundle is stale');
else if(!(mode==='narrate' && only.size)) writeFileSync(output,compiled);
