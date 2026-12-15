// Feature narration: every line a child hears in the features (Wonder Passport, Quiz, Cutaways and How it
// works, Scale Explorer, Learn to Read instructions, Voyage). The audience cannot read yet, so every instruction is
// spoken, and only with clips recorded in the Atlas voice. The words come from the same browser code and
// data the child sees: dist/feature-voice.js and dist/passport-store.js from the code checkout, and the
// datasets from the live browser release (they are private R2 assets, not Git files).
//
// A line is keyed by the track id the browser plays (dist/feature-voice.js, playTrack in index.html):
//   '<clip id>'        atlasSupplementalNarration, recorded as <clip id>-<script hash>.mp3; a published clip
//                      is reused while its words and voice are unchanged, a changed line gets a new recording
//   'heading:<label>'  atlasHeadingNarration (card, shelf and story titles, quiz bank lines), recorded as
//                      heading-<script hash>.mp3; any published heading clip for the label counts
//   'section:<route>'  atlasSectionNarration (section and hub titles), recorded as section-<script hash>.mp3
//
// Features never fall back to the device voice or to text only: every line here must have a recorded
// clip in the release. The queued publisher records the missing ones (atlas-actions-publish.mjs, job kind
// 'narration', at most one release's worth of clips per job, follow-up jobs for the rest);
// `node scripts/feature-narration.mjs check` fails when the live release lacks any.
import {mkdtemp, readFile, rm, writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join, resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import {runInNewContext} from 'node:vm';
import {readFileSync} from 'node:fs';
import {headingSpeech, sectionSpeech, speechHashes, speechPlans} from './narration-text.mjs';
import {readQuizBank} from './atlas-quiz.mjs';

// Datasets in the browser release that carry spoken lines. All are optional: a release without one
// simply has no lines for it.
export const featureDataScripts = ['cutaway-data.js', 'how-it-works-data.js', 'scale-data.js', 'quiz-bank.js', 'stories-data.js', 'voyage-data.js'];
// Datasets added after the Worker's publisher allowlist was set: until a Worker that lists them is
// deployed, the publisher is refused them, and their lines wait for the next run instead of failing it.
export const newerDataScripts = new Set(['voyage-data.js']);
export const featureClip = /^(?:passport|cutaway|scale|qz|reading|voyage|stories|types)-[a-z0-9]+(?:-[a-z0-9]+)*$/;
const routeId = /^[a-z0-9][a-z0-9-]{0,95}$/;
const clipName = /^[a-z0-9][a-z0-9_-]*\.mp3$/;
// A spoken label: one line of plain text, as atlasHeadingNarration keys it.
export const headingLabel = label => typeof label === 'string' && label.trim() === label && label.length > 0 && label.length <= 300 &&
  !/[\u0000-\u001f]/.test(label);
export function trackKind(id) {
  if (typeof id !== 'string') return null;
  if (id.startsWith('heading:')) return headingLabel(id.slice(8)) ? 'headings' : null;
  if (id.startsWith('section:')) return routeId.test(id.slice(8)) ? 'sections' : null;
  return featureClip.test(id) ? 'supplemental' : null;
}
const trackKey = id => trackKind(id) === 'supplemental' ? id : id.slice(8);
// The file a new recording of a line gets.
export function recordingName(id, scriptHash) {
  const kind = trackKind(id), hash = scriptHash.slice(0, 12);
  return (kind === 'headings' ? 'heading' : kind === 'sections' ? 'section' : id) + '-' + hash + '.mp3';
}

// The features' code ships in the shell (dist/*.js); the release's datasets only call into it.
const coreSource = file => readFileSync(new URL('../dist/' + file, import.meta.url), 'utf8');
function sandbox(...files) {
  const context = {};
  context.globalThis = context;
  for (const file of files) runInNewContext(coreSource(file), context);
  return context;
}

function addLines(lines, clips, origin) {
  if (!clips || typeof clips !== 'object' || Array.isArray(clips)) throw new Error(origin + ' has no narration lines.');
  for (const [id, text] of Object.entries(clips)) {
    if (!trackKind(id) || typeof text !== 'string' || !text.trim()) {
      throw new Error(origin + ' has an invalid narration line: ' + id);
    }
    if (Object.hasOwn(lines, id) && lines[id] !== text) throw new Error('Two features use the clip ID ' + id);
    lines[id] = text;
  }
}
const headingLines = labels => Object.fromEntries([...new Set(labels.filter(label => typeof label === 'string' && label.trim()))]
  .map(label => label.trim()).filter(headingLabel).map(label => ['heading:' + label, headingSpeech(label)]));

// The JSON array or object assigned to name in a data script (never evaluated).
function assigned(script, marker) {
  const start = script.indexOf(marker);
  if (start < 0) throw new Error('The data script has no ' + marker.trim());
  const end = Math.max(script.lastIndexOf('];'), script.lastIndexOf('};'));
  return JSON.parse(script.slice(start + marker.length, end + 1));
}

// Every feature line a child can hear: {track id: words}. passportStore is the source of
// dist/passport-store.js, taxonomy the compiled atlasTaxonomy, sections the compiled atlasContentSections,
// data the release's dataset sources by file name (missing or null when the release has none).
export function featureLines({passportStore, taxonomy, sections = [], data = {}}) {
  const lines = {};
  const voice = sandbox('feature-voice.js').FeatureVoice;
  addLines(lines, voice.lines(), 'Feature screens');
  addLines(lines, headingLines(voice.headings()), 'Feature titles');
  // The type chart ships in the shell (dist/type-core.js), so its lines need no dataset.
  addLines(lines, sandbox('type-core.js').TypeCore.lines(), 'Type chart');
  const module = {exports: {}};
  runInNewContext(passportStore, {module, exports: module.exports});
  if (typeof module.exports.stampNarration !== 'function') throw new Error('passport-store.js has no stampNarration.');
  addLines(lines, module.exports.stampNarration(taxonomy), 'Wonder Passport');

  // Names the passport and quiz say: every card and shelf title, story titles, and section and hub titles.
  const titles = new Map();
  for (const [route, title] of Object.entries(taxonomy?.titles ?? {})) titles.set(route, title);
  for (const section of sections) if (section?.id && section.title) titles.set(section.id, section.title);
  const sectionLine = route => routeId.test(route ?? '') ? {['section:' + route]: sectionSpeech(titles.get(route) ?? route)} : {};
  for (const root of taxonomy?.roots ?? []) addLines(lines, sectionLine(root), 'Wonder Passport');
  addLines(lines, headingLines(sections.flatMap(section => (section.shelves ?? []).flatMap(shelf =>
    [shelf.title, ...(shelf.cards ?? []).map(card => card.title)]))), 'Cards and shelves');
  if (data['stories-data.js']) {
    const stories = assigned(data['stories-data.js'], 'window.WonderStoryData = ');
    addLines(lines, headingLines(stories.map(story => story.title)), 'Stories');
  }

  if (data['quiz-bank.js']) {
    const bank = readQuizBank(data['quiz-bank.js']);
    addLines(lines, headingLines([...Object.values(bank.ui ?? {}), ...Object.values(bank.versus ?? {}).flat(),
      ...bank.items.flatMap(item => [item.ask, item.hint, item.why, item.say, ...(item.baskets ?? []).map(basket => basket.label)])]), 'Quiz');
    // Quiz destinations and section quizzes start by saying the place's name; their passport stamps too.
    for (const item of bank.items) {
      addLines(lines, sectionLine(item.section), 'Quiz');
      if (item.root) addLines(lines, sectionLine(item.root), 'Quiz');
    }
  }
  if (data['cutaway-data.js']) {
    const context = sandbox('cutaway-core.js');
    runInNewContext(data['cutaway-data.js'], context);
    if (data['how-it-works-data.js']) runInNewContext(data['how-it-works-data.js'], context);
    if (typeof context.CutawayCore?.narration !== 'function') throw new Error('cutaway-data.js has no CutawayCore.narration.');
    addLines(lines, context.CutawayCore.narration(), 'Cutaways');
    addLines(lines, voice.cutawayLines(context.CutawayCore.pilots), 'Cutaways');
  } else if (data['how-it-works-data.js']) {
    throw new Error('how-it-works-data.js needs cutaway-data.js.');
  }
  if (data['scale-data.js']) {
    const context = sandbox('scale-core.js');
    runInNewContext(data['scale-data.js'], context);
    // A checkpoint says its name and words (FeatureVoice.scaleLines), whichever ScaleCore the data left.
    if (!Array.isArray(context.ScaleCore?.checkpoints)) throw new Error('scale-data.js has no ScaleCore.checkpoints.');
    addLines(lines, voice.scaleLines(context.ScaleCore.checkpoints), 'Scale Explorer');
    // Each checkpoint's name is also the card's title, read aloud from its sound icon.
    addLines(lines, headingLines(context.ScaleCore.checkpoints.map(c => c.name)), 'Scale Explorer');
  }
  if (data['voyage-data.js']) {
    const context = sandbox('voyage-core.js');
    runInNewContext(data['voyage-data.js'], context);
    // Each place, country and year says its name (VoyageCore.narration()).
    if (!context.VoyageCore?.trip) throw new Error('voyage-data.js has no VoyageCore.use(trip).');
    const problems = context.VoyageCore.problems(context.VoyageCore.trip);
    if (problems.length) throw new Error('voyage-data.js: ' + problems[0]);
    addLines(lines, context.VoyageCore.narration(), 'Voyage');
  }
  return lines;
}

// Which lines already have a clip in the release's narration maps and which need recording. index is
// {supplemental, headings, sections} (atlasSupplementalNarration, atlasHeadingNarration,
// atlasSectionNarration); plans maps each text to its pronunciation plan (speechPlans). A supplemental
// clip matches when its file name carries one of the line's compatible script hashes; a heading or
// section clip matches when the label has one at all (titles are recorded by the card pipeline too),
// unless the pronunciation dictionary changes how it is said: then its file name must carry the hash.
export function narrationPlan(lines, index, plans) {
  const keep = {}, record = [];
  for (const [id, text] of Object.entries(lines)) {
    if (!plans.has(text)) throw new Error('No pronunciation plan for ' + id);
    const plan = plans.get(text), kind = trackKind(id), key = trackKey(id);
    const hashes = speechHashes(plan);
    const map = index?.[kind];
    const file = map && Object.hasOwn(map, key) ? map[key] : null;
    // A title said through the pronunciation dictionary (plan is not plain text) must have been recorded
    // with that same plan: every recorder names the file after the speech hash, in full or its first 12
    // characters. A clip from before an entry was added or changed is recorded again.
    const current = typeof file === 'string' && clipName.test(file) &&
      (kind === 'supplemental' ? hashes.some(hash => file === id + '-' + hash.slice(0, 12) + '.mp3')
        : typeof plan === 'string' || hashes.some(hash => file.includes(hash.slice(0, 12))));
    if (current) keep[id] = file;
    else record.push({id, kind, key, text, plan, scriptHash: hashes[0], file: recordingName(id, hashes[0])});
  }
  return {keep, record};
}

// Lines whose clip is absent from the index, or whose words or voice changed since it was recorded.
export const missingClips = (lines, index, plans) => narrationPlan(lines, index, plans).record.map(({id}) => id);

export function readBinding(script, name) {
  const marker = 'const ' + name + ' = ';
  const start = script.indexOf(marker);
  if (start < 0) throw new Error('The content bundle has no ' + name + '.');
  const end = script.indexOf(';\n', start);
  return JSON.parse(script.slice(start + marker.length, end < 0 ? script.lastIndexOf(';') : end));
}

// Reads a release through a request function shaped like atlas-storage.mjs client() or the publisher's
// actionsRequest(): the content bundle and every dataset it has.
export async function releaseSources(request) {
  const preview = path => request('browser-preview?path=' + encodeURIComponent('/' + path), {missing: true});
  const bundle = await preview('atlas-content.js');
  if (!bundle) throw new Error('The release has no atlas-content.js.');
  const content = await bundle.text();
  const data = {};
  for (const file of featureDataScripts) {
    let response;
    try {
      response = await preview(file);
    } catch (error) {
      if (!newerDataScripts.has(file) || !/\b403\b/.test(error.message)) throw error;
      response = null;
    }
    data[file] = response ? await response.text() : null;
  }
  return {content, data, taxonomy: readBinding(content, 'atlasTaxonomy'), sections: readBinding(content, 'atlasContentSections'),
    index: narrationIndex(content)};
}
export const narrationIndex = content => ({supplemental: readBinding(content, 'atlasSupplementalNarration'),
  headings: readBinding(content, 'atlasHeadingNarration'), sections: readBinding(content, 'atlasSectionNarration')});

// The clip files (names under audio/) that the release does not serve.
// Every clip is checked (over a thousand requests), so one slow answer or a release that changes
// mid-check must not fail the whole run: a request is retried a few times before its error counts.
export async function absentAudio(request, files, {attempts = 3, pause = 2000} = {}) {
  const queue = [...new Set(files)], absent = new Set();
  async function read(file) {
    for (let attempt = 1; ; attempt++) {
      try {
        return await request('browser-preview?path=' + encodeURIComponent('/audio/' + file), {missing: true, headers: {range: 'bytes=0-0'}});
      } catch (error) {
        if (attempt >= attempts) throw error;
        await new Promise(done => setTimeout(done, pause * attempt));
      }
    }
  }
  async function worker() {
    while (queue.length) {
      const file = queue.shift();
      const response = await read(file);
      if (!response) absent.add(file);
      else await response.body?.cancel?.();
    }
  }
  await Promise.all(Array.from({length: 8}, worker));
  return absent;
}

// Every line's clip must be in the index and its audio in the release. Returns the problems found.
export async function verifyRelease(request, lines, index, plans) {
  const {keep, record} = narrationPlan(lines, index, plans);
  const absent = await absentAudio(request, Object.values(keep));
  return [...record.map(({id}) => 'no recorded clip for ' + id),
    ...Object.entries(keep).filter(([, file]) => absent.has(file)).map(([id, file]) => 'audio/' + file + ' for ' + id + ' is not in the release')];
}

async function check() {
  const {client} = await import('./atlas-storage.mjs');
  const origin = process.env.ATLAS_SITE_ORIGIN || 'https://dj-wonder-atlas.vinm286.chatgpt.site';
  const request = client(origin, process.env.ATLAS_CONTENT_TOKEN);
  const scratch = await mkdtemp(join(tmpdir(), 'atlas-feature-narration-'));
  try {
    if (!process.env.ATLAS_PRONUNCIATION_FILE) {
      const record = await (await request('records/publisher-pronunciation')).json();
      const file = join(scratch, 'pronunciation.json');
      await writeFile(file, JSON.stringify(record.revision?.document?.data?.entries ?? []), {mode: 0o600});
      process.env.ATLAS_PRONUNCIATION_FILE = file;
    }
    const {taxonomy, sections, index, data} = await releaseSources(request);
    const passportStore = await readFile(fileURLToPath(new URL('../dist/passport-store.js', import.meta.url)), 'utf8');
    const lines = featureLines({passportStore, taxonomy, sections, data});
    const plans = speechPlans(Object.values(lines));
    const problems = await verifyRelease(request, lines, index, plans);
    const counts = {};
    for (const id of Object.keys(lines)) {
      const group = trackKind(id) === 'supplemental' ? id.split('-')[0] : id.slice(0, 7);
      counts[group] = (counts[group] ?? 0) + 1;
    }
    console.log('Feature lines: ' + Object.entries(counts).map(([kind, n]) => n + ' ' + kind).join(', ') + '.');
    if (problems.length) {
      console.error(problems.length + ' feature narration problem(s):\n  ' + problems.join('\n  '));
      process.exitCode = 1;
    } else {
      console.log('Every feature line has a recorded clip in the live release.');
    }
  } finally {
    await rm(scratch, {recursive: true, force: true});
  }
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  await import('./use-proxy.mjs');
  try {
    if (process.argv[2] !== 'check' || process.argv.length > 3) throw new Error('Usage: node scripts/feature-narration.mjs check');
    await check();
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}
