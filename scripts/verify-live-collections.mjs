import assert from 'node:assert/strict';
import {readFileSync,mkdirSync,writeFileSync} from 'node:fs';
import {resolve,join} from 'node:path';
import {createHash} from 'node:crypto';
import {runInNewContext} from 'node:vm';
const base='https://dj-wonder-atlas.vinm286.chatgpt.site';
const dist=resolve(process.argv[2]||'release/dist');
import {deliveredPlans,loadRoadmap} from './roadmap.mjs';
const sha=process.env.GITHUB_SHA;
const readRelease=()=>fetch(base+'/api/atlas-release',{cache:'no-store'}).then(r=>r.json());
// The live endpoint can lag publishing: wait for this build, and stand down if a newer one already replaced it.
let release=await readRelease();
for(let i=0;release.source!==sha&&i<18;i++){
 const token=process.env.GH_TOKEN,repo=process.env.GITHUB_REPOSITORY;
 if(token&&repo&&/^[0-9a-f]{40}$/.test(release.source||'')){
  const cmp=await fetch(`https://api.github.com/repos/${repo}/compare/${sha}...${release.source}`,{headers:{authorization:'Bearer '+token,accept:'application/vnd.github+json'}}).then(r=>r.ok?r.json():{});
  if(cmp.status==='ahead'||cmp.status==='identical'){console.log(`Live release ${release.source} already supersedes ${sha}; its own build verifies it.`);process.exit(0);}
 }
 await new Promise(r=>setTimeout(r,10000));
 release=await readRelease();
}
assert.equal(release.source,sha,'Live release does not match this build');
const response=await fetch(base+'/atlas-content.js?verify='+release.source);assert(response.ok);
const live=await response.text();
assert.equal(live,readFileSync(join(dist,'atlas-content.js'),'utf8'),'Live catalog differs from validated artifact');
const {sections,taxonomy}=runInNewContext(live+'\n({sections:atlasContentSections,taxonomy:atlasTaxonomy});');
const byId=new Map(sections.map(s=>[s.id,s]));
// Every delivered tranche (committed, finished, or with a pack on disk), one entry per section.
const tranches=[...new Map(deliveredPlans(loadRoadmap()).map(p=>[p.sectionId,p])).values()];
const assets=new Set();let count=0;
for(const t of tranches){
 const s=byId.get(t.sectionId);assert(s,t.id);assert.equal(taxonomy.parents[s.id],t.parent===s.id?null:t.parent);
 const cards=new Map(s.shelves.flatMap(sh=>sh.cards).map(c=>[c.id,c]));
 for(const cardId of t.cards){const c=cards.get(cardId);assert(c,cardId);assets.add(c.image.file);assets.add('audio/'+c.narrationFile);count++;}
}
// Every published story: each scene's picture and the narration must be live and match the build.
const storyData={window:{}};runInNewContext(readFileSync(join(dist,'stories-data.js'),'utf8'),storyData);
let storyCount=0;
for(const st of storyData.window.WonderStoryData){
 assert.equal(new Set(st.scenes.map(c=>c.image.file)).size,st.scenes.length,st.id+': two scenes share a picture file');
 for(const c of st.scenes)assets.add(c.image.file);assets.add(st.audio);storyCount++;
}
const pending=[...assets];let checked=0;
await Promise.all(Array.from({length:8},async()=>{
 while(pending.length){const path=pending.shift();const r=await fetch(base+'/'+path);assert(r.ok,path+' HTTP '+r.status);
  const body=Buffer.from(await r.arrayBuffer());const local=readFileSync(join(dist,path));
  assert.equal(createHash('sha256').update(body).digest('hex'),createHash('sha256').update(local).digest('hex'),path+' live bytes differ');checked++;
 }
}));
console.log('LIVE ASSETS: '+count+' cards, '+storyCount+' stories; '+checked+' image/audio files match the published artifact.');
mkdirSync('qa-live',{recursive:true});
const {chromium}=await import('playwright');
const browser=await chromium.launch({headless:true});
const page=await browser.newPage({viewport:{width:1024,height:768},deviceScaleFactor:1,hasTouch:true});
const errors=[];page.on('pageerror',e=>errors.push(e.message));
await page.addInitScript(()=>{
 window.__atlasPlayed=[];
 const original=HTMLMediaElement.prototype.play;
 HTMLMediaElement.prototype.play=function(){if(!window.__atlasPlayed.includes(this))window.__atlasPlayed.push(this);return original.apply(this,arguments);};
});
let viewed=0,played=0;
try{
 const storyContext={window:{}};
 runInNewContext(readFileSync(join(dist,'stories-data.js'),'utf8'),storyContext);
 const story=storyContext.window.WonderStoryData.find(s=>s.scenes.length>=30);
 assert(story,'No long-form story in release');
 const phone=await browser.newPage({viewport:{width:390,height:664},hasTouch:true,isMobile:true});
 phone.on('pageerror',e=>errors.push(e.message));
 try{
  await phone.goto(base+'/?verify='+release.source+'#story/'+story.id,{waitUntil:'domcontentloaded'});
  const markers=phone.locator('.story-marker');
  assert.equal(await markers.count(),story.scenes.length);
  const frame=phone.locator('.story-frame');
  const bounds=await frame.boundingBox();
  assert(bounds&&bounds.height>160&&bounds.width<=390,'Story picture does not fit the phone viewport');
  assert(await phone.locator('#story-seek').isVisible());
  const touch=await phone.context().newCDPSession(phone);
  async function swipe(from,to){
   // Above the centre play controls, which sit at mid-height over the picture.
   const y=Math.round(bounds.y+bounds.height*.3);
   const start=Math.round(bounds.x+bounds.width*from);
   const end=Math.round(bounds.x+bounds.width*to);
   await touch.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{x:start,y}]});
   for(const x of [Math.round((start+end)/2),end]){
    await touch.send('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:[{x,y}]});
   }
   await touch.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});
  }
  async function checkPicture(index,paused){
   const cue=story.scenes[index];
   await phone.waitForFunction(({index,cue,paused})=>{
    const audio=document.querySelector('#story-narrator');
    const image=document.querySelector('.story-frame img.visible');
    const marker=document.querySelector('.story-marker[aria-current="true"]');
    const atCue=paused?Math.abs(audio.currentTime-cue.start)<.05:
     audio.currentTime>=cue.start&&audio.currentTime<cue.end;
    return audio.paused===paused&&atCue&&
     marker?.dataset.picture===String(index)&&image?.naturalWidth>0&&
     new URL(image.src).pathname==='/'+cue.image.file&&document.querySelector('#story-caption').textContent===cue.text;
   },{index,cue,paused});
  }
  await markers.nth(2).tap();
  await checkPicture(2,true);
  await swipe(.75,.25);
  await checkPicture(3,true);
  await phone.getByRole('button',{name:'Play story',exact:true}).click();
  await phone.waitForFunction(start=>{
   const audio=document.querySelector('#story-narrator');
   return !audio.paused&&audio.currentTime>start+.05;
  },story.scenes[3].start);
  await swipe(.25,.75);
  await checkPicture(2,false);
  await phone.getByRole('button',{name:'Pause story',exact:true}).click();
  await markers.nth(2).press('ArrowRight');
  await checkPicture(3,true);
  console.log('LIVE STORIES: Timed markers, touch swipes, and keyboard seeking keep the picture and narration in sync on a phone viewport.');
 }catch(error){
  console.log('Live story state',await phone.evaluate(()=>{
   const audio=document.querySelector('#story-narrator');
   return {time:audio?.currentTime,paused:audio?.paused,readyState:audio?.readyState,
    marker:document.querySelector('.story-marker[aria-current="true"]')?.dataset.picture,
    status:document.querySelector('#story-status')?.textContent};
  }));
  await phone.screenshot({path:'qa-live/story-failure.png'});
  throw error;
 }finally{await phone.close();}
 for(const t of tranches){
  const s=byId.get(t.sectionId);
  const parent=t.parent===t.sectionId?null:t.parent;
  if(parent){
   await page.goto(base+'/?verify='+release.source+'#'+parent,{waitUntil:'domcontentloaded'});
   await page.locator('#shelf-feature a[href="#'+s.id+'"]').click();
  }else{
   await page.goto(base+'/?verify='+release.source+'#top',{waitUntil:'domcontentloaded'});
   await page.locator('#atlas-destinations a[href="#'+s.id+'"]').click();
  }
  await page.waitForFunction(title=>document.querySelector('#shelves-title')?.textContent===title,s.title);
  const cards=s.shelves.flatMap(sh=>sh.cards);
  const buttons=page.locator('#picture-shelf-rows .shelf-card');
  assert.equal(await buttons.count(),cards.length,s.id+' displayed card count');
  for(let i=0;i<cards.length;i++){
   const c=cards[i];
   await buttons.nth(i).click();
   assert.equal(await page.locator('#shelf-reader-title').textContent(),c.title);
   await page.waitForFunction(file=>{
    const im=document.querySelector('#shelf-reader-image img');
    return im&&new URL(im.src).pathname==='/'+file&&im.complete&&im.naturalWidth>0;
   },c.image.file);
   await page.waitForFunction(file=>window.__atlasPlayed.some(a=>a.currentSrc.includes('/audio/'+file)&&!a.paused&&a.currentTime>.06&&Number.isFinite(a.duration)),c.narrationFile,{timeout:20000});
   played++;viewed++;
   await page.locator('#shelf-back').click();
  }
  console.log('LIVE UI: '+t.id+' — '+cards.length+' pictures and narration clips played; parent navigation passed.');
 }
 assert.equal(errors.length,0,'Browser errors: '+errors.join('; '));
 writeFileSync('qa-live/verification.json',JSON.stringify({release,cards:count,assets:checked,viewed,played,tranches:tranches.map(t=>t.id),browserErrors:errors},null,2));
 console.log('VERIFIED LIVE: '+viewed+' card views, '+played+' successful audio playbacks, '+tranches.length+' collection routes.');
}catch(error){await page.screenshot({path:'qa-live/failure.png',fullPage:true});throw error;}
finally{await browser.close();}
