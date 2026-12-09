#!/usr/bin/env node
import {readFile, stat} from 'node:fs/promises';
import {basename, resolve} from 'node:path';
import {parseArgs} from 'node:util';
import {client} from './atlas-storage.mjs';
import {publishContent} from './atlas-publish-content.mjs';
import {readPack, readStory} from './sources.mjs';
import {storyFingerprint} from './story-review.mjs';
import {validProvenance} from '../worker/index.mjs';

const usage = 'npm run ship -- <source-file> --r2 [<reviewed-delta.json> --assets <directory>]';

try {
  const args = process.argv.slice(2);
  const r2 = args.indexOf('--r2');
  if (r2 < 0) throw new Error(usage);
  args.splice(r2, 1);
  const {values,positionals} = parseArgs({args,allowPositionals:true,options:{
    assets:{type:'string'}, review:{type:'string'}
  }});
  if ((values.assets ? positionals.length!==2 : positionals.length!==1) ||
      (values.review && values.assets)) throw new Error(usage);
  const [file,deltaPath] = positionals.map(file=>resolve(file));
  if (!(await stat(file)).isFile()) throw new Error('Supply a source file.');
  const name = basename(file);
  if (!/^[a-z0-9-]{1,96}\.(md|json)$/.test(name)) throw new Error('Supply a stable ID as the source filename.');
  const source = await readFile(file,'utf8');
  const isStory = name.endsWith('.md') ? !/^#(?: |\t)/m.test(source) : JSON.parse(source).version !== 1;
  const kind = isStory ? 'story' : 'card';
  const story = isStory ? readStory(file) : null;
  const {pack,problems} = isStory ? {} : readPack(file);
  if (isStory ? story.draft || !Array.isArray(story.scenes) || !story.scenes.length || !validProvenance(story.provenance)
    : problems.length || !pack.sections?.length || !validProvenance(pack.provenance)) {
    throw new Error('Supply a reviewed, publishable source with model and timestamp provenance.');
  }
  const request = client(process.env.ATLAS_SITE_ORIGIN,process.env.ATLAS_CONTENT_TOKEN);
  if (values.assets) {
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
