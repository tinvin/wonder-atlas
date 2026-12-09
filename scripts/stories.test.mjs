import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
import {execFileSync} from 'node:child_process';
import {createHash} from 'node:crypto';
const context={window:{}};runInNewContext(readFileSync('dist/stories-data.js','utf8'),context);
runInNewContext(readFileSync('dist/story-timeline.js','utf8'),context);
for(const s of context.window.WonderStoryData){
 test(s.id+': chapter and image selection tolerate browser timestamp rounding',()=>{
  const find=context.window.WonderStoryTimeline.sceneAt;
  assert.equal(find(s.scenes,NaN),0);assert.equal(find(s.scenes,-1),0);
  assert.equal(find(s.scenes,s.duration),s.scenes.length-1);
  s.scenes.forEach((c,i)=>{assert.equal(find(s.scenes,c.start),i);assert.equal(find(s.scenes,Math.floor(c.start*1e6)/1e6),i);if(i)assert.equal(find(s.scenes,c.start-.05),i-1);});
 });
 test(s.id+': complete audio timeline and chapters',()=>{
  assert(s.duration>=s.durationRange[0]&&s.duration<=s.durationRange[1]);
  assert.equal(s.scenes[0].start,0);
  for(let i=0;i<s.scenes.length;i++){
   const c=s.scenes[i];assert(Number.isFinite(c.start)&&Number.isFinite(c.end)&&c.end>c.start);
   if(i)assert.equal(c.start,s.scenes[i-1].end,'No gaps or overlaps at '+c.id);
  }
  assert(Math.abs(s.scenes.at(-1).end-s.duration)<.001);
  const actual=Number(execFileSync('ffprobe',['-v','error','-show_entries','format=duration','-of','csv=p=0','dist/'+s.audio],{encoding:'utf8'}));
  assert(Math.abs(actual-s.duration)<.2,'Cues must follow the encoded audio, including tempo adjustment');
  for(const ch of s.chapters){assert.equal(ch.start,s.scenes.find(c=>c.chapter===ch.id).start);}
 });
 test(s.id+': reviewed local artwork, credits and source coverage',()=>{
  const unique=new Set();
  for(const c of s.scenes){
   const b=readFileSync('dist/'+c.image.file);assert.equal(b.toString('ascii',8,12),'WEBP');
   unique.add(createHash('sha256').update(b).digest('hex'));
   assert(c.image.alt&&c.image.credit&&new URL(c.image.source).protocol==='https:');
  }
  // Each picture must have been made from the source its scene names now, not left over from an older draft.
  const made=JSON.parse(readFileSync('dist/media/stories/sources.json','utf8'));
  for(const c of s.scenes){const f=c.image.file.slice('media/stories/'.length);assert(made[f],s.id+': '+f+' has no recorded source (run node scripts/story-images.mjs)');}
  // Two scenes must never show the same picture, even when it came from two different links.
  assert.equal(unique.size,s.scenes.length,s.id+': '+(s.scenes.length-unique.size)+' scene(s) repeat another scene\'s picture');
  assert(s.sources.length>=1);
 });
}
