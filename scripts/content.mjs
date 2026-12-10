import { compileTaxonomy, legacyRoutes, loadTaxonomySource, organizeShelves, reservedRoutes } from './taxonomy.mjs';
import { cardSpeech, digest, headingId, headingSpeech, keepsLegacyVoice, recordingInput, sectionSpeech, speechHashes, speechPlans } from './narration-text.mjs';
import { cutawayNarration, passportNarration, supplementalNarration } from './supplemental-narration.mjs';
import { bankScript, catalogFromSections, compileBank, loadQuizSources } from './quiz-bank.mjs';
import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync, readdirSync, realpathSync, statSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { dirname, join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url));
const source = join(root, 'content', 'sections');
const distribution = join(root, 'dist');
const bundle = join(distribution, 'atlas-content.js');
const quizBundle = join(distribution, 'quiz-bank.js');
const page = join(distribution, 'index.html');
const lockPath = join(root, 'content', 'narration-lock.json');
const indexPath = join(root, 'content', 'catalog-index.tsv');
const slug = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const filePatterns = {
  picture: /^media\/(?:[a-z0-9._-]+\/)*[a-z0-9._-]+\.(?:webp|png|jpe?g|avif)$/i,
  audio: /^audio\/[a-z0-9_-]+\.(?:mp3|m4a)$/i
};
const readJson = file => JSON.parse(readFileSync(file, 'utf8'));
const hasText = text => typeof text === 'string' && text.trim().length>0;

function expect(condition, message) {
  if (!condition) throw new Error(message);
}

function isSource(value) {
  try {
    const url = new URL(value);
    return url.protocol==='https:' && !url.username && !url.password;
  } catch {
    return false;
  }
}

function validAsset(file, type) {
  if (typeof file!=='string' || !filePatterns[type].test(file) || file.split('/').includes('..')) return false;
  const absolute = join(distribution,file);
  if (!existsSync(absolute) || !statSync(absolute).isFile() || !statSync(absolute).size) return false;
  return !relative(realpathSync(distribution),realpathSync(absolute)).startsWith('..');
}

function reserve(value, ids, context) {
  expect(typeof value==='string' && value.length<=96 && slug.test(value),context+' must be a lowercase, hyphenated ID.');
  expect(!ids.has(value),'Duplicate '+context+' '+value);
  ids.add(value);
}

function loadSections(hubs) {
  const sectionIds = new Set([...reservedRoutes,...hubs.map(hub=>hub.id)]);
  const cardIds = new Set();
  const sections = [];
  for (const file of readdirSync(source).filter(name=>name.endsWith('.json')).sort()) {
    const section = readJson(join(source,file));
    reserve(section.id,sectionIds,'section ID');
    expect(file===section.id+'.json',section.id+' must be stored in '+section.id+'.json.');
    expect(section.status===undefined || ['draft','published'].includes(section.status),section.id+' has an invalid status.');
    expect(Array.isArray(section.shelves),section.id+' needs a shelves array.');
    const liveShelves = [];
    const shelfTitles = new Set();
    for (const shelf of section.shelves) {
      expect(hasText(shelf.title) && Array.isArray(shelf.cards),section.id+' has a shelf missing a title or cards.');
      expect(!shelfTitles.has(shelf.title),section.id+' has a duplicate shelf title '+shelf.title);
      shelfTitles.add(shelf.title);
      const cards = [];
      for (const card of shelf.cards) {
        reserve(card.id,cardIds,'card ID');
        expect(card.status===undefined || ['draft','published'].includes(card.status),card.id+' has an invalid status.');
        if (section.status==='draft' || card.status==='draft') continue;
        expect(hasText(card.title) && hasText(card.description) && hasText(card.narration),card.id+' needs a title, description and narration.');
        expect(isSource(card.source),card.id+' needs an HTTPS source for its content.');
        const picture = card.image;
        expect(validAsset(picture?.file,'picture'),card.id+' is missing its local image under dist/media.');
        expect(hasText(picture.alt) && (!picture.source || isSource(picture.source)),card.id+' needs image alt text and valid source links.');
        expect(['fact','legacyJournalKey'].every(key=>card[key]===undefined || hasText(card[key])),card.id+' has an empty optional field.');
        expect(picture.credit===undefined || hasText(picture.credit),card.id+' has an empty image credit label.');
        cards.push(card);
      }
      if (cards.length) liveShelves.push({title:shelf.title,cards});
    }
    if (section.status==='draft') continue;
    expect(hasText(section.title) && liveShelves.length,section.id+' needs a title and at least one published card.');
    expect(section.intro===undefined || hasText(section.intro),section.id+' has an empty description.');
    expect(section.order===undefined || Number.isInteger(section.order),section.id+' has an invalid order.');
    const publishedIds = new Set(liveShelves.flatMap(shelf=>shelf.cards.map(card=>card.id)));
    const featured = section.featured ?? [...publishedIds].slice(0,3);
    expect(Array.isArray(featured) && featured.length>0 && featured.length<=3 &&
      new Set(featured).size===featured.length && featured.every(id=>publishedIds.has(id)),
    section.id+' needs one to three distinct, published featured cards.');
    sections.push({id:section.id,title:section.title,parent:section.parent ?? null,order:section.order ?? 100,intro:section.intro ?? '',featured,shelves:liveShelves});
  }
  return sections.sort((a,b)=>a.order-b.order || a.id.localeCompare(b.id));
}


function sectionTitles(sections,hubs) {
  const fixed = readJson(join(root, 'content', 'section-titles.json'));
  const managed = Object.fromEntries([...sections,...hubs].map(({id,title})=>[id,title]));
  return {...fixed,...managed,...readJson(join(root,'content','taxonomy.json')).titles};
}

// Quiz v2 lines (questions, hints, explanations) are spoken with the heading voice and lock.
function headingLabels(sections, quizPrompts, quizLines = []) {
  const navigationLabels = Object.values(readJson(join(root,'content','taxonomy.json')).shelves ?? {}).flat().map(shelf=>shelf.title);
  const fixed = [...readJson(join(root, 'content', 'heading-labels.json')),...navigationLabels];
  const legacyCards = readJson(join(root, 'content', 'legacy-card-titles.json'));
  const shelfLabels = sections.flatMap(section=>section.shelves.flatMap(shelf=>[
    shelf.title,...shelf.cards.map(card=>card.title)
  ]));
  return [...new Set([...fixed,...legacyCards,...quizPrompts,...shelfLabels,...quizLines])].sort();
}

// extras are the older supplemental clips; current clips (Wonder Passport stamps, cutaway parts) are
// new lines that always get a recording.
function desiredNarration(sections,titles,headings,extras,current={}) {
  const cards = sections.flatMap(section=>section.shelves.flatMap(shelf=>shelf.cards))
    .map(card=>({id:card.id,text:cardSpeech(card.narration),fileStem:'atlas-'+card.id}));
  const intros = Object.entries(titles).map(([route,title])=>({
    id:'section:'+route,text:sectionSpeech(title),fileStem:'section-'+route
  }));
  const headingsToRead = headings.map(label=>({id:headingId(label),text:headingSpeech(label),fileStem:'heading'}));
  const supplemental = [
    ...Object.entries(extras).map(([id,text])=>({id,text,fileStem:id,supplemental:true})),
    ...Object.entries(current).map(([id,text])=>({id,text,fileStem:id,supplemental:true,current:true})),
  ];
  const clips = [...cards,...intros,...headingsToRead,...supplemental];
  const plans = speechPlans(clips.map(({text})=>text));
  return clips.flatMap(({id,text,fileStem,supplemental,current})=>{
    const plan = plans.get(text);
    // Older fixed-name recordings remain valid for scripts without an override.
    if (supplemental && !current && typeof plan==='string' && keepsLegacyVoice) return [];
    const compatibleHashes = speechHashes(plan);
    const scriptHash = compatibleHashes[0];
    return [{id,...recordingInput(text,plan),scriptHash,compatibleHashes,file:'audio/'+fileStem+'-'+scriptHash.slice(0,12)+'.mp3',supplemental}];
  });
}

function renderNarration(jobs,lock) {
  if (!jobs.length) {
    console.log('All narration is up to date. No clips rendered.');
    return;
  }
  const engine = process.env.ATLAS_KOKORO_DIR ?? join(homedir(),'.cache','wonder-atlas-kokoro');
  const python = process.env.ATLAS_KOKORO_PYTHON ?? join(engine,'venv','bin','python');
  const script = join(dirname(fileURLToPath(import.meta.url)),'narrate.py');
  const result = spawnSync(python,[script,engine,distribution],{
    input:JSON.stringify(jobs),stdio:['pipe','inherit','inherit'],maxBuffer:1024*1024
  });
  expect(result.status===0,'Narration failed. Complete the one-time setup in CONTENT.md and retry.');
  for (const {id,scriptHash,file} of jobs) {
    expect(validAsset(file,'audio'),'Narration did not produce '+file);
    lock[id] = {scriptHash,file};
  }
  writeFileSync(lockPath,JSON.stringify(Object.fromEntries(Object.entries(lock).sort(([a],[b])=>a.localeCompare(b))),null,2)+'\n');
  console.log('Recorded '+jobs.length+' new or changed narration clip(s).');
}

// One line per published card, so authors can find cross-link targets without opening section files.
function catalogIndex(sections,taxonomy) {
  const lines = ['# Generated by npm run content:build. section<TAB>parent<TAB>card id<TAB>title'];
  for (const section of sections) for (const shelf of section.shelves) for (const card of shelf.cards) {
    lines.push([section.id,taxonomy.parents[section.id] ?? '',card.id,card.title].join('\t'));
  }
  return lines.join('\n')+'\n';
}

function output(sections,titles,headings,lock,taxonomy,clips) {
  const published = sections.map(section=>({...section,parent:taxonomy.parents[section.id],shelves:section.shelves.map(shelf=>({
    title:shelf.title,cards:shelf.cards.map(({id,title,description,fact,source,image,legacyJournalKey,provenance,updatedAt})=>({
      id,title,description,fact,source,image,legacyJournalKey,provenance,updatedAt,narrationFile:lock[id].file.slice('audio/'.length)
    }))
  }))}));
  const intros = Object.fromEntries(Object.keys(titles).map(route=>[
    route,lock['section:'+route].file.slice('audio/'.length)
  ]));
  const labels = Object.fromEntries(headings.map(label=>[label,lock[headingId(label)].file.slice('audio/'.length)]));
  const extras = Object.fromEntries(clips.filter(clip=>clip.supplemental).map(({id})=>[id,lock[id].file.slice('audio/'.length)]));
  return '// Generated by npm run content:build.\n'+
    'const atlasSectionNarration = '+JSON.stringify(intros,null,2)+';\n'+
    'const atlasHeadingNarration = '+JSON.stringify(labels,null,2)+';\n'+
    'const atlasSupplementalNarration = '+JSON.stringify(extras,null,2)+';\n'+
    'const atlasContentSections = '+JSON.stringify(published,null,2)+';\n'+
    'const atlasTaxonomy = '+JSON.stringify(taxonomy,null,2)+';\n';
}

try {
  const command = process.argv[2] ?? 'check';
  expect(['build','check','narrate'].includes(command),'Usage: node scripts/content.mjs [build|check|narrate]');
  const declared = readdirSync(source).filter(name=>name.endsWith('.json')).map(name=>readJson(join(source,name)));
  const taxonomySource = loadTaxonomySource(root,declared.filter(section=>section.status!=='draft'));
  const sections = loadSections(taxonomySource.hubs).map(section=>({...section,
    title:taxonomySource.titles?.[section.id] ?? section.title,
    shelves:organizeShelves(section.shelves,taxonomySource.shelves?.[section.id])}));
  const taxonomy = compileTaxonomy({...taxonomySource,legacy:new Set([...legacyRoutes,...taxonomySource.legacy ?? []])},sections);
  const lock = readJson(lockPath);
  const titles = sectionTitles(sections,taxonomy.hubs);
  const {prompts,clips:extras} = supplementalNarration(distribution);
  // Quiz v2 questions are optional authoring content (content/quizzes and card quiz lines, QUIZ.md).
  // Without any, the browser bank is left alone: it is published separately from the code checkout.
  const quizSources = loadQuizSources(root);
  const hasQuiz = Boolean(quizSources.inline.length || quizSources.stats.length || quizSources.files.length);
  const bank = hasQuiz ? compileBank({sources:quizSources,cards:catalogFromSections(sections),parents:taxonomy.parents}) : {items:[],stats:{},lines:[],errors:[],warnings:[]};
  for (const warning of bank.warnings) console.log('Quiz warning: '+warning.where+': '+warning.message);
  expect(!bank.errors.length,'Quiz problems (QUIZ.md):\n'+bank.errors.map(e=>'  '+e.where+': '+e.message).join('\n'));
  const quizCompiled = bankScript(bank.items,bank.stats);
  const headings = headingLabels(sections,prompts,bank.lines);
  const clips = desiredNarration(sections,titles,headings,extras,{...passportNarration(distribution,taxonomy),...cutawayNarration(distribution)});
  const jobs = clips.filter(({id,compatibleHashes})=>!compatibleHashes.includes(lock[id]?.scriptHash) || !validAsset(lock[id].file,'audio'));
  if (command==='narrate') renderNarration(jobs,lock);
  else expect(!jobs.length,'Run npm run content:narrate for '+jobs.map(job=>job.id).join(', ')+'.');
  const compiled = output(sections,titles,headings,lock,taxonomy,clips);
  const html = readFileSync(page,'utf8');
  const bundleTag = /<script src="atlas-content\.js(?:\?v=[a-f0-9]+)?"><\/script>/;
  expect(bundleTag.test(html),'The index must load atlas-content.js.');
  const updatedHtml = html.replace(bundleTag,'<script src="atlas-content.js?v='+digest(compiled).slice(0,12)+'"></script>');
  const index = catalogIndex(sections,taxonomy);
  if (command==='check') {
    expect(existsSync(bundle) && readFileSync(bundle,'utf8')===compiled && html===updatedHtml,
      'The browser content is stale. Run npm run content:build.');
    expect(existsSync(indexPath) && readFileSync(indexPath,'utf8')===index,'content/catalog-index.tsv is stale. Run npm run content:build.');
    expect(!hasQuiz || existsSync(quizBundle) && readFileSync(quizBundle,'utf8')===quizCompiled,'dist/quiz-bank.js is stale. Run npm run content:build.');
  } else {
    writeFileSync(bundle,compiled);
    writeFileSync(indexPath,index);
    if (hasQuiz) writeFileSync(quizBundle,quizCompiled);
    if (html!==updatedHtml) writeFileSync(page,updatedHtml);
  }
  const count = sections.flatMap(s=>s.shelves).flatMap(s=>s.cards).length;
  console.log(sections.length+' published sections, '+count+' checked cards, '+Object.keys(titles).length+' section announcements, '+headings.length+' heading clips'+(hasQuiz ? ', '+bank.items.length+' quiz questions' : '')+'.');
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
}
