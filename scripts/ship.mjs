#!/usr/bin/env node
import './use-proxy.mjs';
import {readFile, stat} from 'node:fs/promises';
import {basename, resolve} from 'node:path';
import {parseArgs} from 'node:util';
import {client} from './atlas-storage.mjs';
import {publishContent} from './atlas-publish-content.mjs';
import {readPack, readStory} from './sources.mjs';
import {storyFingerprint} from './story-review.mjs';
import {validProvenance} from '../worker/index.mjs';
import {readQuiz} from './atlas-quiz.mjs';
import {readReading} from './atlas-reading.mjs';

const usage = 'npm run ship -- <source-file> --r2 [<reviewed-delta.json> --assets <directory>]\n       npm run ship -- <quiz-bank.js|reading-data.js> --meta <license-and-provenance.json> --r2';

try {
  const args = process.argv.slice(2);
  const r2 = args.indexOf('--r2');
  if (r2 < 0) throw new Error(usage);
  args.splice(r2, 1);
  const {values,positionals} = parseArgs({args,allowPositionals:true,options:{
    assets:{type:'string'}, review:{type:'string'}, now:{type:'boolean'}, meta:{type:'string'}
  }});
  if ((values.assets ? positionals.length!==2 : positionals.length!==1) ||
      (values.review && values.assets)) throw new Error(usage);
  const [file,deltaPath] = positionals.map(file=>resolve(file));
  if (!(await stat(file)).isFile()) throw new Error('Supply a source file.');
  const isBank = file.endsWith('.js');
  if (isBank ? !values.meta || values.assets || values.review || values.now : values.meta) throw new Error(usage);
  const isReading = isBank && basename(file) === 'reading-data.js';
  const name = isReading ? 'reading-data.json' : isBank ? 'quiz-bank.json' : basename(file);
  if (!/^[a-z0-9-]{1,96}\.(md|json)$/.test(name)) throw new Error('Supply a stable ID as the source filename.');
  const bank = isBank ? {...JSON.parse(await readFile(resolve(values.meta),'utf8')),kind:isReading?'reading':'quiz',script:await readFile(file,'utf8')} : null;
  const source = bank ? JSON.stringify(bank) : await readFile(file,'utf8');
  const document = name.endsWith('.json') ? JSON.parse(source) : null;
  const isReadingJob = document?.kind==='reading';
  const isQuiz = document?.kind==='quiz' || isReadingJob;
  const isStructure = document?.kind==='structure';
  const isStory = !isStructure && !isQuiz && (document ? document.version!==1 : !/^#(?: |\t)/m.test(source));
  const kind = isReadingJob ? 'reading' : isQuiz ? 'quiz' : isStructure ? 'structure' : isStory ? 'story' : 'card';
  const story = isStory ? readStory(file) : null;
  const {pack,problems} = isStory || isStructure || isQuiz ? {} : readPack(file);
  if (isQuiz) {
    if (values.assets || values.review || values.now) throw new Error(usage);
    (isReadingJob ? readReading : readQuiz)(source);
  }
  else if (isStructure ? !document.structure || !validProvenance(document.provenance)
    : isStory ? story.draft || !Array.isArray(story.scenes) || !story.scenes.length || !validProvenance(story.provenance)
    : problems.length || !pack.sections?.length || !validProvenance(pack.provenance)) {
    throw new Error('Supply publishable source with model and timestamp provenance.');
  }
  const request = client(process.env.ATLAS_SITE_ORIGIN,process.env.ATLAS_CONTENT_TOKEN);
  if (values.now) {
    if (!isStructure || values.assets) throw new Error('--now is for a standalone structure update.');
    const active = await (await request('browser-release')).json();
    const result = await publishContent(request,{...document,expected:document.expected ?? active.id,
      source:name,provenance:{...document.provenance,source:name},changes:[],assets:[]},resolve('.'),[file]);
    console.log(result.release);
  } else if (values.assets) {
    const delta = JSON.parse(await readFile(deltaPath,'utf8'));
    const ids = new Set(isStory ? [story.id] : pack.sections.flatMap(section=>section.shelves)
      .flatMap(shelf=>shelf.cards).map(card=>card.id));
    if (delta.kind!==kind || !delta.changes?.length || delta.changes.some(change=>!ids.has(change.id))) {
      throw new Error('The reviewed delta must match the source.');
    }
    const result = await publishContent(request,delta,resolve(values.assets),[file]);
    console.log(result.release);
  } else {
    let review;
    if (story) {
      const path = values.review ?? 'content/story-reviews/'+story.id+'.json';
      review = JSON.parse(await readFile(path,'utf8'));
      if (review.approved!==true || review.fingerprint!==storyFingerprint(story)) {
        throw new Error('Review this version of the story before queueing it.');
      }
    }
    const response = await request('publish-queue',{method:'POST',body:JSON.stringify({kind,name,source,review})});
    console.log((await response.json()).id);
  }
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
}
