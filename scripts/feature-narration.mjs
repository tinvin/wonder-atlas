// Feature narration: the short supplemental clips that features play from atlasSupplementalNarration
// (Wonder Passport stamp lines, cutaway and how-it-works parts and steps, Scale Explorer checkpoints).
// The words come from the same browser code and data the child sees: dist/passport-store.js from the
// code checkout, and the explorer datasets from the live browser release (they are private R2 assets,
// not Git files). Each clip is named <clip id>-<script hash>.mp3, so a published clip is reused as long
// as its words and voice are unchanged, and a changed line gets a new recording.
//
// Features never fall back to the device voice or to text only: every line here must have a recorded
// clip in the release. The queued publisher records the missing ones (atlas-actions-publish.mjs, job kind
// 'narration'); `node scripts/feature-narration.mjs check` fails when the live release lacks any.
import {mkdtemp, readFile, rm, writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join, resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import {runInNewContext} from 'node:vm';
import {readFileSync} from 'node:fs';
import {speechHashes, speechPlans} from './narration-text.mjs';

// Explorer datasets in the browser release that carry spoken lines. All are optional: a release without
// one simply has no lines for it.
export const featureDataScripts = ['cutaway-data.js', 'how-it-works-data.js', 'scale-data.js'];
export const featureClip = /^(?:passport|cutaway|scale)-[a-z0-9]+(?:-[a-z0-9]+)*$/;
const clipName = /^[a-z0-9][a-z0-9_-]*\.mp3$/;

// The explorers' code ships in the shell (dist/*-core.js); their datasets only call into it.
const coreSource = file => readFileSync(new URL('../dist/' + file, import.meta.url), 'utf8');
function sandbox(core) {
  const context = {};
  context.globalThis = context;
  if (core) runInNewContext(coreSource(core), context);
  return context;
}

function addLines(lines, clips, origin) {
  if (!clips || typeof clips !== 'object' || Array.isArray(clips)) throw new Error(origin + ' has no narration lines.');
  for (const [id, text] of Object.entries(clips)) {
    if (!featureClip.test(id) || typeof text !== 'string' || !text.trim()) {
      throw new Error(origin + ' has an invalid narration line: ' + id);
    }
    if (Object.hasOwn(lines, id) && lines[id] !== text) throw new Error('Two features use the clip ID ' + id);
    lines[id] = text;
  }
}

// Every feature line a child can hear: {clipId: text}. passportStore is the source of
// dist/passport-store.js, taxonomy the compiled atlasTaxonomy, data the explorer dataset sources by file
// name (missing or null when the release has none).
export function featureLines({passportStore, taxonomy, data = {}}) {
  const lines = {};
  const module = {exports: {}};
  runInNewContext(passportStore, {module, exports: module.exports});
  if (typeof module.exports.stampNarration !== 'function') throw new Error('passport-store.js has no stampNarration.');
  addLines(lines, module.exports.stampNarration(taxonomy), 'Wonder Passport');
  if (data['cutaway-data.js']) {
    const context = sandbox('cutaway-core.js');
    runInNewContext(data['cutaway-data.js'], context);
    if (data['how-it-works-data.js']) runInNewContext(data['how-it-works-data.js'], context);
    if (typeof context.CutawayCore?.narration !== 'function') throw new Error('cutaway-data.js has no CutawayCore.narration.');
    addLines(lines, context.CutawayCore.narration(), 'Cutaways');
  } else if (data['how-it-works-data.js']) {
    throw new Error('how-it-works-data.js needs cutaway-data.js.');
  }
  if (data['scale-data.js']) {
    const context = sandbox('scale-core.js');
    runInNewContext(data['scale-data.js'], context);
    // Scale Explorer narration arrives with its recorded-clip port (ScaleCore.narration); an older
    // dataset without it has no recorded lines and plays nothing.
    if (typeof context.ScaleCore?.narration === 'function') addLines(lines, context.ScaleCore.narration(), 'Scale Explorer');
  }
  return lines;
}

// Which lines already have a matching clip in the index (atlasSupplementalNarration) and which need
// recording. plans maps each text to its pronunciation plan (speechPlans). A clip matches when its file
// name carries one of the line's compatible script hashes.
export function narrationPlan(lines, index, plans) {
  const keep = {}, record = [];
  for (const [id, text] of Object.entries(lines)) {
    if (!plans.has(text)) throw new Error('No pronunciation plan for ' + id);
    const plan = plans.get(text);
    const hashes = speechHashes(plan);
    const file = index && Object.hasOwn(index, id) ? index[id] : null;
    if (typeof file === 'string' && clipName.test(file) && hashes.some(hash => file === id + '-' + hash.slice(0, 12) + '.mp3')) {
      keep[id] = file;
    } else {
      record.push({id, text, plan, scriptHash: hashes[0], file: id + '-' + hashes[0].slice(0, 12) + '.mp3'});
    }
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
// actionsRequest(): the content bundle and every explorer dataset it has.
export async function releaseSources(request) {
  const preview = path => request('browser-preview?path=' + encodeURIComponent('/' + path), {missing: true});
  const bundle = await preview('atlas-content.js');
  if (!bundle) throw new Error('The release has no atlas-content.js.');
  const content = await bundle.text();
  const data = {};
  for (const file of featureDataScripts) {
    const response = await preview(file);
    data[file] = response ? await response.text() : null;
  }
  return {content, data, taxonomy: readBinding(content, 'atlasTaxonomy'), index: readBinding(content, 'atlasSupplementalNarration')};
}

// The clip files (names under audio/) that the release does not serve.
export async function absentAudio(request, files) {
  const queue = [...new Set(files)], absent = new Set();
  async function worker() {
    while (queue.length) {
      const file = queue.shift();
      const response = await request('browser-preview?path=' + encodeURIComponent('/audio/' + file), {missing: true, headers: {range: 'bytes=0-0'}});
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
    const {taxonomy, index, data} = await releaseSources(request);
    const passportStore = await readFile(fileURLToPath(new URL('../dist/passport-store.js', import.meta.url)), 'utf8');
    const lines = featureLines({passportStore, taxonomy, data});
    const plans = speechPlans(Object.values(lines));
    const problems = await verifyRelease(request, lines, index, plans);
    const counts = {};
    for (const id of Object.keys(lines)) counts[id.split('-')[0]] = (counts[id.split('-')[0]] ?? 0) + 1;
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
