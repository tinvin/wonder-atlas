import './use-proxy.mjs';
import {execFileSync} from 'node:child_process';
import {copyFile, mkdir, mkdtemp, readFile, rm, writeFile} from 'node:fs/promises';
import {homedir, tmpdir} from 'node:os';
import {join, resolve} from 'node:path';
import {parseArgs} from 'node:util';
import {client} from './atlas-storage.mjs';
import {releaseSources} from './feature-narration.mjs';
import {publishContent} from './atlas-publish-content.mjs';
import {cardSpeech, digest, recordingInput, speechHash, speechPlans} from './narration-text.mjs';
import {liveCardScripts, pronunciationSources} from './pronunciation-sources.mjs';

const {positionals: [command], values} = parseArgs({
  args: process.argv.slice(2), allowPositionals: true,
  options: {
    help: {type: 'boolean'}, apply: {type: 'boolean'},
    output: {type: 'string'}, reviewed: {type: 'string'}, from: {type: 'string'},
  },
});
if (values.help) {
  console.log('pronunciation:audit -- --output DIRECTORY [--reviewed WORDS.json]');
  console.log('pronunciation:refresh -- --from PRIOR_DICTIONARY_REVISION [--apply]');
  process.exit(0);
}
if (command === 'audit' && !values.output) throw new Error('Supply --output DIRECTORY.');
if (command === 'refresh' && !/^[a-f0-9]{64}$/.test(values.from ?? '')) {
  throw new Error('Supply --from with the previous pronunciation record revision.');
}
const request = client(process.env.ATLAS_SITE_ORIGIN || 'https://dj-wonder-atlas.vinm286.chatgpt.site',
  process.env.ATLAS_CONTENT_TOKEN);
const get = async path => (await request(path)).json();
const dictionaryPath = 'records/publisher-pronunciation';
const entries = record => record.revision.document.data.entries;
const model = resolve(process.env.ATLAS_KOKORO_DIR || join(homedir(), '.cache/wonder-atlas-kokoro'));
const env = {...process.env, ATLAS_KOKORO_DIR: model,
  ATLAS_SITE_ORIGIN: process.env.ATLAS_SITE_ORIGIN || 'https://dj-wonder-atlas.vinm286.chatgpt.site'};
const python = process.env.ATLAS_KOKORO_PYTHON || join(model, 'venv/bin/python');
const dir = await mkdtemp(join(tmpdir(), 'atlas-pronunciation-'));
const dictionaryFile = join(dir, 'pronunciation.json');
const writeDictionary = async record => writeFile(dictionaryFile, JSON.stringify(entries(record)), {mode: 0o600});

async function audit(current) {
  const output = resolve(values.output);
  await mkdir(output, {recursive: true, mode: 0o700});
  execFileSync(process.execPath, ['scripts/export-authoring-tree.mjs', dir], {env, stdio: 'inherit'});
  await copyFile('dist/index.html', join(dir, 'dist/index.html'));
  await writeDictionary(current);
  const lines = execFileSync(process.execPath, ['scripts/pronunciation-lines.mjs', dir],
    {maxBuffer: 32 * 1024 * 1024, env, stdio: ['ignore', 'pipe', 'inherit']});
  const sorted = JSON.stringify(JSON.parse(lines).sort());
  const record = values.reviewed ? null : await request('records/publisher-pronunciation-review', {missing: true});
  const reviewed = values.reviewed ? await readFile(values.reviewed, 'utf8')
    : JSON.stringify(record ? (await record.json()).revision.document.data.words : []);
  const reviewedFile = join(dir, 'reviewed.json');
  await writeFile(reviewedFile, reviewed);

  const scanner = await readFile('scripts/pronunciation-scan.py','utf8');
  const key = digest(JSON.stringify([sorted, current.hash, reviewed, scanner]));
  const report = join(output, key);
  const complete = join(report, 'complete');
  if (await readFile(complete).catch(() => null)) {
    console.log('Audit already complete in ' + report);
    return;
  }
  const input = join(dir, 'lines.json');
  await writeFile(input, sorted);
  execFileSync(python, ['scripts/pronunciation-scan.py', input, report, '--reviewed', reviewedFile],
  {env: {...env, ATLAS_PRONUNCIATION_FILE: dictionaryFile}, stdio: 'inherit'});
  await writeFile(complete, key + '\n');
  console.log('Audit report directory: ' + report);
}

async function refresh(current) {
  if (current.hash === values.from) {
    console.log('The dictionary revision is unchanged.');
    return;
  }
  const [old, sources, {sections}] = await Promise.all([
    get(dictionaryPath + '?version=' + values.from), pronunciationSources(request), releaseSources(request),
  ]);
  const cards = liveCardScripts(sections, sources);
  const missing = cards.filter(card => !card.text).map(card => card.item.id);
  const lines = cards.flatMap(card => card.text ? [cardSpeech(card.text)] : []);
  process.env.ATLAS_PRONUNCIATION_FILE = dictionaryFile;
  await writeDictionary(old);
  const before = speechPlans(lines);
  await writeDictionary(current);
  const after = speechPlans(lines);
  const affected = cards.filter(({text}) => text && speechHash(before.get(text)) !== speechHash(after.get(text)));
  console.log(JSON.stringify({changedCards: affected.map(card => card.item.id), missingScripts: missing}, null, 2));
  if (!values.apply) return;
  if (missing.length) throw new Error('Recover unmatched live card scripts before applying the refresh.');
  const source = 'pronunciation-' + current.hash;
  const provenance = {source, model: 'kokoro-v1.0 af_heart', generatedAt: new Date().toISOString()};
  const audio = join(dir, 'audio');
  await mkdir(audio);
  const checkDictionary = async () => {
    if ((await get(dictionaryPath)).hash !== current.hash) throw new Error('The pronunciation dictionary changed during refresh.');
  };
  for (let offset = 0; offset < affected.length;) {
    const release = await get('browser-release');
    const limit = Math.min(95, (release.maxChanges ?? 24) - 1);
    if (!release.enabled || limit < 1) throw new Error('No active browser release is available.');
    const batch = affected.slice(offset, offset + limit);
    const jobs = new Map();
    for (const {text} of batch) {
      const plan = after.get(text);
      const file = speechHash(plan) + '.mp3';
      jobs.set(file, {id: 'card:' + file, file, ...recordingInput(text, plan)});
    }
    if (offset === 0) execFileSync('bash', ['scripts/setup-narration.sh'], {env, stdio: 'inherit'});
    execFileSync(python, ['scripts/narrate.py', model, audio], {
      env, input: JSON.stringify([...jobs.values()]), stdio: ['pipe', 'inherit', 'inherit'],
    });
    const changes = [], assets = [];
    for (const {section, shelf, item, text} of batch) {
      const bytes = await readFile(join(audio, speechHash(after.get(text)) + '.mp3'));
      const sha256 = digest(bytes);
      const narrationFile = 'atlas-' + item.id + '-' + sha256.slice(0,12) + '.mp3';
      if (narrationFile === item.narrationFile) continue;
      await writeFile(join(audio, narrationFile), bytes);
      changes.push({id: item.id, section, shelf, item: {...item, narrationFile}, expectedItem: item});
      assets.push({path: 'audio/' + narrationFile, sha256});
    }
    if (changes.length) {
      await checkDictionary();
      const {id} = await get('browser-release');
      const published = await publishContent(request, {kind: 'card', source, expected: id, changes, assets, provenance}, dir);
      console.log('Verified ' + changes.length + ' card recordings in ' + published.release);
    }
    offset += batch.length;
  }
  await checkDictionary();
  const headers = {'content-type': 'application/json'};
  const response = await request('publish-queue', {method: 'POST', headers, body: JSON.stringify({
    name: 'pronunciation-refresh.json', kind: 'narration', source: JSON.stringify({dictionary: current.hash}),
  })});
  const job = await response.json();
  console.log('Feature, legacy, and story narration job: ' + job.id);
  if (job.pending) {
    const dispatch = await request('publish-queue/' + job.id + '/retry', {method: 'POST'});
    console.log('Dispatch: ' + ((await dispatch.json()).dispatch?.state ?? 'already requested'));
  }
  console.log('Check its receipt with npm run queue -- watch ' + job.id);
}

try {
  const current = await get(dictionaryPath);
  if (command === 'audit') await audit(current);
  else if (command === 'refresh') await refresh(current);
  else throw new Error('Use audit or refresh.');
} finally {
  await rm(dir, {recursive: true, force: true});
}
