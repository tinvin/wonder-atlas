import {execFileSync} from 'node:child_process';
import {copyFile, mkdir, mkdtemp, readFile, rm, writeFile} from 'node:fs/promises';
import {readFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {basename, dirname, join, resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import {createHash} from 'node:crypto';
import {publishContent} from './atlas-publish-content.mjs';
import {publishQuiz, readQuiz} from './atlas-quiz.mjs';
import {publishReading, readReading} from './atlas-reading.mjs';
import {ActionsRequestError, errorDetail, failureReason, newerReasons} from './publish-diagnostics.mjs';
import {readPack, readStory} from './sources.mjs';
import {cardSpeech, headingSpeech, sectionSpeech, recordingInput, speechHash, speechPlans, storyNarrationHash, storySpeech} from './narration-text.mjs';
import {legacyNarration} from './supplemental-narration.mjs';
import {legacyRecord, staleStories, storyTexts} from './narration-refresh.mjs';
import {storyFingerprint} from './story-review.mjs';
import {absentAudio, featureLines, narrationIndex, narrationPlan, recordingName, releaseSources, verifyRelease} from './feature-narration.mjs';
import {checkStory} from './check-stories.mjs';
import {validProvenance} from '../worker/index.mjs';

const root = fileURLToPath(new URL('../',import.meta.url));
const origin = 'https://dj-wonder-atlas.vinm286.chatgpt.site';
const hash = bytes=>createHash('sha256').update(bytes).digest('hex');
const slug = /^[a-z0-9-]{1,96}$/;
const localImage = /^media\/(?:[a-z0-9_-]+\/)*[a-z0-9_-]+\.webp$/;
const jsonHeaders = {'content-type':'application/json'};
const fetchOptions = (timeoutMs=60000) => ({redirect:'error',signal:AbortSignal.timeout(timeoutMs)});
const voice = JSON.parse(readFileSync(join(root,'scripts/narration-voice.json'),'utf8'));
const run = (cwd,command,args,input)=>execFileSync(command,args,{cwd,input,stdio:['pipe','pipe','pipe'],
  timeout:25*60*1000,maxBuffer:12*1024*1024});

let identity, refreshAt = 0;
function actionsRequest(job) {
  return async (route,{method='GET',body,headers={},missing=false,timeoutMs}={})=>{
    if (Date.now()>=refreshAt) {
      if (!process.env.ACTIONS_ID_TOKEN_REQUEST_URL || !process.env.ACTIONS_ID_TOKEN_REQUEST_TOKEN) {
        throw new Error('Workflow identity unavailable.');
      }
      const url = new URL(process.env.ACTIONS_ID_TOKEN_REQUEST_URL);
      url.searchParams.set('audience',origin+'/atlas-release');
      const result = await fetch(url,{...fetchOptions(timeoutMs),headers:{
        authorization:'Bearer '+process.env.ACTIONS_ID_TOKEN_REQUEST_TOKEN
      }});
      const token = result.ok ? (await result.json().catch(()=>null))?.value : null;
      if (typeof token!=='string' || !token) {
        throw new ActionsRequestError('Workflow identity unavailable.','GitHub identity','GET',result);
      }
      identity = token;
      refreshAt = Date.now()+3*60*1000;
    }
    const url = new URL('/api/atlas-actions/'+route,origin);
    if (job) url.searchParams.set('job',job);
    const response = await fetch(url,{...fetchOptions(timeoutMs),method,body,headers:{...headers,authorization:'Bearer '+identity}});
    if (missing && response.status===404) return null;
    if (!response.ok) {
      const [resource,id,action] = route.split('/');
      const name = ['queue','narration','pronunciation','browser-release','browser-preview','blobs','records'].includes(resource)
        ? resource : 'publisher';
      const operation = name + (name==='queue' && id ? action==='progress' ? '/job/progress' : '/job'
        : name==='records' && action==='media' ? '/media' : '');
      throw new ActionsRequestError('Publishing API returned HTTP '+response.status+'.',operation,method,response);
    }
    return response;
  };
}

function readBinding(script,name) {
  const prefix = name+' = ';
  const line = script.startsWith(prefix) ? 0 : script.indexOf('\n'+prefix)+1;
  const end = script.indexOf(';\nconst ',line);
  if (!script.startsWith(prefix,line)) throw new Error('Browser bundle is missing a binding.');
  return JSON.parse(script.slice(line+prefix.length,end<0?script.lastIndexOf(';'):end));
}

async function writeAsset(dist,path,data) {
  const file = join(dist,path);
  await mkdir(dirname(file),{recursive:true});
  await writeFile(file,data);
}

async function reuseAsset(request,dist,path) {
  if (!localImage.test(path)) throw new Error('Invalid existing image.');
  const response = await request('browser-preview?path='+encodeURIComponent('/'+path));
  await writeAsset(dist,path,Buffer.from(await response.arrayBuffer()));
}

async function clips(request,folder,texts,shortTexts=new Set(),report) {
  const plans = speechPlans(texts);
  const jobs = [];
  const files = new Map();
  for (const [text,plan] of plans) {
    const digest = speechHash(plan);
    const file = digest+'.mp3';
    files.set(text,file);
    const cached = await request('narration/'+digest,{missing:true});
    if (cached) await writeFile(join(folder,file),Buffer.from(await cached.arrayBuffer()));
    else jobs.push({id:shortTexts.has(text)?'heading:'+digest:digest,file,...recordingInput(text,plan)});
  }
  if (jobs.length) {
    await report('narration-setup');
    const model = process.env.ATLAS_KOKORO_DIR;
    run(root,'bash',['scripts/setup-narration.sh']);
    await report('narration');
    run(root,join(model,'venv','bin','python'),['scripts/narrate.py',model,folder],JSON.stringify(jobs));
    await report('narration-upload');
    for (const {id,file} of jobs) {
      await request('narration/'+id.replace(/^heading:/,''),{method:'PUT',body:await readFile(join(folder,file))});
    }
  }
  return files;
}

async function prepareCards(request,folder,dist,file,sections,taxonomy,report) {
  const {pack,problems} = readPack(file);
  if (problems.length || !validProvenance(pack.provenance)) throw new Error('Invalid card pack.');
  const current = new Map(sections.map(section=>[section.id,section]));
  const wanted = new Set();
  for (const section of pack.sections) for (const shelf of section.shelves) for (const card of shelf.cards) {
    if (!slug.test(card.id) || wanted.has(card.id) || !card.title?.trim() || !card.description?.trim() ||
        !card.narration?.trim() || !/^https:\/\//.test(card.source ?? '') || card.status==='draft' ||
        section.status==='draft') throw new Error('Invalid card.');
    wanted.add(card.id);
    if (!card.image) {
      const prior = current.get(section.id)?.shelves.flatMap(s=>s.cards).find(c=>c.id===card.id);
      if (!prior?.image?.file) throw new Error('Card needs an image.');
      card.image = prior.image;
    }
    if (card.image.file) await reuseAsset(request,dist,card.image.file);
  }
  if (!wanted.size) throw new Error('No cards to publish.');
  const packPath = join(folder,'pack.json');
  const zip = join(folder,'pictures.zip');
  await writeFile(packPath,JSON.stringify(pack));
  await report('images');
  run(root,'python3',['scripts/materialize-pack.py',packPath,zip,'--distribution',dist]);
  // The ZIP is produced locally from validated IDs and converted image bytes.
  const compiled = JSON.parse(run(root,'unzip',['-p',zip,'pack.json']));
  const changes = [], assets = [], additions = [];
  const cards = compiled.sections.flatMap(section=>section.shelves.flatMap(shelf=>shelf.cards));
  if (cards.length!==wanted.size || cards.some(card=>!wanted.has(card.id))) {
    throw new Error('Some submitted images could not be prepared.');
  }
  const headings = [...new Set(compiled.sections.flatMap(section=>section.shelves.flatMap(shelf=>
    [shelf.title,...shelf.cards.map(card=>card.title)])))];
  const added = compiled.sections.filter(section=>!current.has(section.id));
  const projectedAssets = cards.length*2+headings.length+added.length+1;
  if (projectedAssets>96) throw new Error('Split large jobs into smaller packs.');
  await report('narration-cache');
  const shortTexts = new Set([...headings.map(headingSpeech),...added.map(section=>sectionSpeech(section.title))]);
  const files = await clips(request,folder,[...cards.map(card=>cardSpeech(card.narration)),...shortTexts],shortTexts,report);
  for (const section of compiled.sections) {
    if (!current.has(section.id)) {
      if (!slug.test(section.id) || !section.title || (section.parent && !Object.hasOwn(taxonomy.parents,section.parent) && !pack.hubs?.some(h=>h.id===section.parent))) {
        throw new Error('Unknown section or parent.');
      }
      additions.push({id:section.id,title:section.title,parent:section.parent??null,
        intro:section.intro??'',order:section.order??100});
    }
    for (const shelf of section.shelves) for (const card of shelf.cards) {
      const {narration,image,id,title,description,fact,source,provenance} = card;
      if (!localImage.test(image.file)) throw new Error('Invalid card image path.');
      let picture = await readFile(join(dist,image.file)).catch(error=>{
        if (error.code!=='ENOENT') throw error;
        return null;
      });
      if (!picture) {
        picture = run(root,'unzip',['-p',zip,image.file]);
        await writeAsset(dist,image.file,picture);
        assets.push({path:image.file,sha256:hash(picture)});
      }
      const clip = await readFile(join(folder,files.get(cardSpeech(narration))));
      const narrationFile = 'atlas-'+id+'-'+hash(clip).slice(0,12)+'.mp3';
      const audio = 'audio/'+narrationFile;
      await writeAsset(dist,audio,clip);
      assets.push({path:audio,sha256:hash(clip)});
      // A card published again keeps the key that carries readers' bookmarks over from the older catalog.
      const {legacyJournalKey} = current.get(section.id)?.shelves.flatMap(s=>s.cards).find(c=>c.id===id) ?? {};
      changes.push({id,section:section.id,shelf:shelf.title,createShelf:true,
        item:{id,title,description,fact,source,provenance,image,narrationFile,...legacyJournalKey?{legacyJournalKey}:{}}});
    }
  }
  async function titleClip(text) {
    const file = files.get(text);
    const path = 'audio/'+file;
    if (!assets.some(asset=>asset.path===path)) {
      const bytes = await readFile(join(folder,file));
      await writeAsset(dist,path,bytes);
      assets.push({path,sha256:hash(bytes)});
    }
    return file;
  }
  const narration = {headings:{},sections:{}};
  for (const title of headings) narration.headings[title] = await titleClip(headingSpeech(title));
  for (const section of added) narration.sections[section.id] = await titleClip(sectionSpeech(section.title));
  return {changes,assets,sections:additions,narration,structure:pack.hubs?.length?{hubs:pack.hubs.map(hub=>({...hub,
      cover:hub.cover ?? additions.find(section=>section.parent===hub.id)?.id}))}:undefined,
    provenance:pack.provenance};
}

async function prepareStory(request,folder,dist,file,taxonomy,review,report) {
  const story = readStory(file);
  const worlds = new Set(Object.keys({...taxonomy.parents,...taxonomy.aliases}));
  if (story.draft || !validProvenance(story.provenance) || !slug.test(story.id) ||
      review?.approved!==true || storyFingerprint(story)!==review.fingerprint ||
      checkStory(story,worlds).errors.length) throw new Error('Invalid or unreviewed story.');
  await mkdir(join(folder,'content/stories'),{recursive:true});
  await copyFile(file,join(folder,'content/stories',basename(file)));
  for (const {image} of story.scenes) {
    if (image.localSource?.startsWith('dist/')) await reuseAsset(request,dist,image.localSource.slice(5));
    else if (image.localSource) throw new Error('Use an existing browser asset or a remote source.');
  }
  await report('images');
  run(folder,process.execPath,[join(root,'scripts/story-images.mjs'),story.id]);
  const texts = storySpeech(story);
  await report('narration-cache');
  const files = await clips(request,folder,texts,new Set(),report);
  const assets = [];
  for (const scene of story.scenes) {
    const bytes = await readFile(join(dist,scene.image.file));
    const [stem] = scene.image.file.split(/\.webp$/);
    scene.image.file = stem+'-'+hash(bytes).slice(0,12)+'.webp';
    await writeAsset(dist,scene.image.file,bytes);
    assets.push({path:scene.image.file,sha256:hash(bytes)});
  }
  assets.push(await storyAudio(folder,dist,story,texts,files));
  return {changes:[{id:story.id,item:story}],assets,provenance:story.provenance};
}

// Joins a story's scene clips into its audio, sets the scenes' and chapters' start and end times, and
// records the speech hash the story was said with (narration-refresh.mjs). Returns the audio asset.
async function storyAudio(folder,dist,story,texts,files) {
  let duration = 0;
  const pcm = [];
  for (const [index,scene] of story.scenes.entries()) {
    const buffer = run(folder,'ffmpeg',['-v','error','-i',join(folder,files.get(texts[index])),
      '-f','s16le','-ar','24000','-ac','1','-']);
    pcm.push(buffer);
    scene.start = duration;
    duration += buffer.length/48000;
    scene.end = duration;
  }
  if (duration<story.durationRange[0] || duration>story.durationRange[1] ||
      duration/story.scenes.length>25) {
    // Numbers only: enough to fix the story's length without logging any of its text.
    console.error('recorded story',Math.round(duration),'s for',story.scenes.length,'scenes;',
      'allowed',story.durationRange.join('-'),'s and at most 25 s a scene');
    throw new Error('Recorded story is outside the approved pacing.');
  }
  for (const chapter of story.chapters) chapter.start = story.scenes.find(scene=>scene.chapter===chapter.id).start;
  const input = join(folder,'story.pcm');
  const audio = join(folder,'story.mp3');
  await writeFile(input,Buffer.concat(pcm));
  run(folder,'ffmpeg',['-y','-v','error','-f','s16le','-ar','24000','-ac','1','-i',input,
    '-codec:a','libmp3lame','-b:a','48k',audio]);
  const bytes = await readFile(audio);
  story.audio = 'audio/story-'+story.id+'-'+hash(bytes).slice(0,12)+'.mp3';
  story.duration = duration;
  story.speechHash = storyNarrationHash(story,speechPlans(texts));
  await writeAsset(dist,story.audio,bytes);
  return {path:story.audio,sha256:hash(bytes)};
}

// Feature narration (job kind 'narration', queued by the publisher itself for each release and code
// revision): records every line a child hears in the features (passport, quiz, cutaways and how-it-works,
// Scale Explorer, Learn to Read instructions; scripts/feature-narration.mjs) that has no clip in the
// release, or whose words or voice changed, and adds it to atlasSupplementalNarration, or to
// atlasHeadingNarration / atlasSectionNarration for titles and quiz lines. Lines come from the browser
// code in this checkout and the datasets in the release. Recordings are reused by script hash from the
// published index and the narration cache. A release takes at most limit media files, so a longer list
// is finished by the next job (more: true).
// The older catalog's card lines ({'entry-<track>': words}) from the shell's catalog and the release's
// datasets, or {} when the release does not have them all.
const legacyData = ['core-data.js','images.js','expansion-photos.js','expansion.js','astro-data.js','atlas-volume2.js',
  'atlas-volume2-art.js','immune-data.js','immune-art.js','astro-photos.js'];
async function legacyLines(request,folder) {
  const dir = join(folder,'legacy');
  await mkdir(dir,{recursive:true});
  await copyFile(join(root,'dist/index.html'),join(dir,'index.html'));
  for (const file of legacyData) {
    const response = await request('browser-preview?path='+encodeURIComponent('/'+file),{missing:true});
    if (!response) return {};
    await writeFile(join(dir,file),Buffer.from(await response.arrayBuffer()));
  }
  return legacyNarration(dir);
}

async function prepareNarration(request,folder,dist,limit,report) {
  const sources = await releaseSources(request);
  const passportStore = await readFile(join(root,'dist/passport-store.js'),'utf8');
  const lines = featureLines({passportStore,taxonomy:sources.taxonomy,sections:sources.sections,data:sources.data});
  const plans = speechPlans(Object.values(lines));
  const {keep,record} = narrationPlan(lines,sources.index,plans);
  // An index entry whose audio is not in the release is recorded again under its current name.
  const absent = await absentAudio(request,Object.values(keep));
  for (const [id,file] of Object.entries(keep)) {
    if (!absent.has(file)) continue;
    const text = lines[id], plan = plans.get(text), scriptHash = speechHash(plan);
    const kind = id.startsWith('heading:') ? 'headings' : id.startsWith('section:') ? 'sections' : 'supplemental';
    record.push({id,kind,key:kind==='supplemental'?id:id.slice(8),text,plan,scriptHash,file:recordingName(id,scriptHash)});
  }
  // Then the older catalog's cards that the pronunciation dictionary now says differently (narration-refresh.mjs).
  if (record.length<limit) {
    // A Worker from before the older catalog's datasets were readable here refuses them: skip until it updates.
    const legacy = await legacyLines(request,folder).catch(error=>{
      if (error.message!=='Publishing API returned HTTP 403.') throw error;
      console.warn('older catalog datasets are not readable yet');
      return {};
    });
    const legacyPlans = speechPlans(Object.values(legacy));
    for (const clip of legacyRecord(legacy,sources.index.supplemental,legacyPlans)) {
      plans.set(clip.text,clip.plan);
      record.push({...clip,kind:'supplemental',key:clip.id,scriptHash:speechHash(clip.plan)});
    }
  }
  // Counts only: clip IDs and labels can name private routes and must stay out of public logs.
  console.log('feature lines',Object.keys(lines).length,'to record',record.length);
  const batch = record.slice(0,limit);
  const result = {lines,plans,index:sources.index,more:record.length>batch.length,left:record.length-batch.length};
  if (!batch.length) return result;
  const texts = [...new Set(batch.map(clip=>clip.text))];
  await report('narration-cache');
  const files = await clips(request,folder,texts,new Set(texts),report);
  const assets = [], supplemental = {}, narration = {headings:{},sections:{}};
  for (const {kind,key,text,file} of batch) {
    const path = 'audio/'+file;
    if (!assets.some(asset=>asset.path===path)) {
      const bytes = await readFile(join(folder,files.get(text)));
      await writeAsset(dist,path,bytes);
      assets.push({path,sha256:hash(bytes)});
    }
    if (kind==='supplemental') supplemental[key] = file; else narration[kind][key] = file;
  }
  return {...result,changes:[],assets,supplemental,narration,
    provenance:{model:voice.model.replace(/\.onnx$/,'')+' '+voice.voice,generatedAt:new Date().toISOString()}};
}

// A story the pronunciation dictionary now says differently (narration-refresh.mjs) is recorded again from
// the words in the release: its scene clips (reused from the narration cache where the words are unchanged)
// make new audio and timings; pictures and text stay as they are. One story per release; skip lists stories
// that already failed in this run.
async function prepareStoryNarration(request,folder,dist,report,skip) {
  const script = await (await request('browser-preview?path=/stories-data.js',{missing:true}))?.text();
  if (!script) return null;
  const marker = 'window.WonderStoryData = ', start = script.indexOf(marker);
  if (start<0) return null;
  const stories = JSON.parse(script.slice(start+marker.length,script.lastIndexOf('];')+1));
  const plans = speechPlans(stories.flatMap(storyTexts));
  const stale = staleStories(stories,plans).filter(story=>!skip.has(story.id));
  console.log('stories to record again',stale.length);
  const story = stale[0];
  if (!story) return null;
  const texts = storyTexts(story);
  await report('narration-cache');
  const files = await clips(request,folder,texts,new Set(),report);
  try {
    const asset = await storyAudio(folder,dist,story,texts,files);
    return {story:story.id,left:stale.length-1,changes:[{id:story.id,item:story}],assets:[asset],
      provenance:{model:voice.model.replace(/\.onnx$/,'')+' '+voice.voice,generatedAt:new Date().toISOString()}};
  } catch (error) {
    if (error.message!=='Recorded story is outside the approved pacing.') throw error;
    console.warn('a story recorded again is outside its approved pacing; it keeps its narration');
    return {story:story.id,left:stale.length-1,skipped:true};
  }
}

function readStructure(source,active) {
  const value = JSON.parse(source);
  if (value.kind!=='structure' || !value.structure || !validProvenance(value.provenance) ||
      value.expected && value.expected!==active) throw new Error('Invalid or stale structure update.');
  return {structure:value.structure,changes:[],assets:[],provenance:value.provenance};
}

// Fixed vocabulary: never emit raw exceptions, source text, filenames or stderr.
const reason = failureReason;

// Stories whose new recording fell outside their approved pacing in this run (prepareStoryNarration).
const storySkips = new Set();

export async function publishJob(id) {
  let stage='start';
  const request=actionsRequest(id);
  const progress=async (status,reason)=>{
    try {
      await request('queue/'+id+'/progress',{method:'POST',
        body:JSON.stringify({stage,status,reason}),headers:jsonHeaders,timeoutMs:10000});
    } catch (error) {
      // A queue not yet deployed with the newer reasons refuses them: report the generic one instead.
      if (newerReasons.has(reason)) return progress(status,'unexpected');
      // A progress write must never stop content publication (including during a rolling deploy).
      console.warn(id,'progress unavailable',stage,errorDetail(error));
    }
  };
  const report=async next=>{
    stage=next;
    console.log(id,'stage',stage);
    await progress('running');
  };
  const folder = await mkdtemp(join(tmpdir(),'atlas-actions-'));
  try {
    await report('read-job');
    const job = await (await request('queue/'+id)).json();
    if (!['card','story','structure','quiz','reading','narration'].includes(job.kind) || !/^[a-z0-9-]{1,96}\.(?:md|json)$/.test(job.name)) throw new Error('Invalid source filename.');
    await report('read-release');
    const active = await (await request('browser-release')).json();
    if (!active?.enabled) throw new Error('Browser release is unavailable.');
    if (!['structure','quiz','reading'].includes(job.kind)) {
      const overrides = await request('pronunciation');
      const dictionary = join(folder,'pronunciation.json');
      await writeFile(dictionary,Buffer.from(await overrides.arrayBuffer()));
      process.env.ATLAS_PRONUNCIATION_FILE = dictionary;
    }
    const file = join(folder,job.name);
    const dist = join(folder,'dist');
    await writeFile(file,job.source);
    await mkdir(dist);
    const base = await (await request('browser-preview?path=/atlas-content.js')).text();
    const taxonomy = readBinding(base,'const atlasTaxonomy');
    await report('prepare-'+job.kind);
    if (job.kind==='narration') {
      const limit = Math.min(active.maxChanges ?? 24,96)-1;
      const edits = await prepareNarration(request,folder,dist,limit,report);
      let release = active.id, index = edits.index;
      if (edits.supplemental) {
        await report('publish');
        // The clips only set their own narration entries, so they go onto whatever release is live by
        // now: recording takes minutes, and other publishers put releases live meanwhile.
        const latest = await (await request('browser-release')).json();
        release = (await publishContent(request,{kind:'narration',source:id,expected:latest?.id,changes:[],
          assets:edits.assets,supplemental:edits.supplemental,narration:edits.narration,provenance:{...edits.provenance,source:id}},dist)).release;
        index = narrationIndex(await (await request('browser-preview?path=/atlas-content.js')).text());
      }
      let more = edits.more;
      if (!more) {
        // The release this job leaves live must carry a clip for every feature line.
        await report('verify-narration');
        if ((await verifyRelease(request,edits.lines,index,edits.plans)).length) throw new Error('Feature narration is incomplete.');
        // Then one story whose narration the dictionary changed; the next job takes the next one.
        const told = await prepareStoryNarration(request,folder,dist,report,storySkips);
        if (told?.skipped) {
          storySkips.add(told.story);
          more = told.left>0;
        } else if (told) {
          await report('publish');
          const latest = await (await request('browser-release')).json();
          release = (await publishContent(request,{kind:'story',source:id,expected:latest?.id,changes:told.changes,
            assets:told.assets,provenance:{...told.provenance,source:id}},dist)).release;
          more = true;
        }
      }
      await report('complete-job');
      await request('queue/'+id,{method:'POST',body:JSON.stringify({release}),headers:jsonHeaders});
      console.log(id,release,edits.more ? edits.left+' feature clips still to record' : more ? 'a story was recorded again' : 'feature narration complete');
      return {ok:true,more};
    }
    const edits = job.kind==='quiz' ? readQuiz(job.source,active.id)
      : job.kind==='reading' ? readReading(job.source,active.id)
      : job.kind==='structure' ? readStructure(job.source,active.id) : job.kind==='card' ? await prepareCards(request,folder,dist,file,
      readBinding(base,'const atlasContentSections'),taxonomy,report)
      : await prepareStory(request,folder,dist,file,taxonomy,job.review,report);
    await report('publish');
    // Preparing pictures and narration takes minutes, and other publishers put releases live meanwhile.
    // Card and story deltas are merged onto the live catalog and checked against it, so they go onto
    // whatever release is live by now, as narration does.
    const latest = job.kind==='card' || job.kind==='story' ? await (await request('browser-release')).json() : active;
    const result = job.kind==='quiz' ? await publishQuiz(request,edits,active.id,id)
      : job.kind==='reading' ? await publishReading(request,edits,active.id,id)
      : await publishContent(request,{...edits,expected:latest?.id,kind:job.kind,source:id,
        provenance:{...edits.provenance,source:id}},dist);
    await report('complete-job');
    await request('queue/'+id,{method:'POST',body:JSON.stringify({release:result.release}),headers:jsonHeaders});
    console.log(id,result.release);
    return {ok:true};
  } catch (error) {
    const code=reason(error);
    const detail=errorDetail(error);
    console.error(id,'failed at',stage+':',code+(detail?' ('+detail+')':''));
    await progress('failed',code);
    process.exitCode = 1;
    return {ok:false};
  } finally {
    delete process.env.ATLAS_PRONUNCIATION_FILE;
    await rm(folder,{recursive:true,force:true});
  }
}

// Queues (or finds) the feature narration job for the active release and this revision and runs it,
// then the follow-up jobs (each publishes up to one release's worth of clips) while clips remain and the
// run's time budget lasts. A large backlog (a new quiz bank, say) takes several publisher runs: each
// scheduled run continues where the last stopped, and this step fails until every line has a clip, so
// the frontend deploy gate waits for the whole backlog.
export const narrationBudgetMs = () => Math.max(1,Number(process.env.ATLAS_NARRATION_MINUTES) || 20)*60*1000;
export async function narrateFeatures({queue,run,now=Date.now,budget=narrationBudgetMs(),log=console}) {
  const started = now();
  for (let round=0; round<500; round++) {
    const {id,pending} = await queue();
    if (!/^[a-f0-9]{64}$/.test(id ?? '')) throw new Error('Invalid queue response.');
    // A completed job for this release and revision already verified every clip.
    if (pending===false) {
      log.log(id,'feature narration already complete');
      return true;
    }
    const result = await run(id);
    if (!result.ok) return false;
    if (!result.more) return true;
    if (now()-started>=budget) {
      log.error('Feature narration is not finished: the next publisher run continues it.');
      return false;
    }
  }
  log.error('Feature narration did not finish.');
  return false;
}

if (process.argv[1] && resolve(process.argv[1])===fileURLToPath(import.meta.url)) try {
  if (process.argv[2]==='--narration') {
    if (process.argv.length>3) throw new Error('Invalid job ID.');
    const done = await narrateFeatures({run:publishJob,queue:async ()=>(await actionsRequest()('queue',{method:'POST',
      body:JSON.stringify({kind:'narration'}),headers:jsonHeaders})).json()});
    if (!done) process.exitCode = 1;
  } else {
    const id = process.argv[2];
    if (id && !/^[a-f0-9]{64}$/.test(id)) throw new Error('Invalid job ID.');
    // A dispatch for one job also drains the rest of the queue: GitHub cancels a pending
    // run when a newer one joins the publisher's concurrency group, so a job's own
    // dispatch may never run.
    const queued = (await (await actionsRequest()('queue')).json()).ids;
    if (!Array.isArray(queued)) throw new Error('Invalid queue response.');
    const ids = id && queued.includes(id) ? [id,...queued.filter(job=>job!==id)] : queued;
    for (const job of ids) {
      if (!/^[a-f0-9]{64}$/.test(job)) throw new Error('Invalid queue response.');
      await publishJob(job);
    }
  }
} catch (error) {
  const detail=errorDetail(error);
  console.error('Publisher queue failed:',reason(error)+(detail?' ('+detail+')':''));
  process.exitCode = 1;
}
