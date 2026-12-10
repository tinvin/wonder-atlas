import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {execFile} from 'node:child_process';
import {mkdtemp, writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import test from 'node:test';
import {publishQuiz, readQuiz, readQuizBank} from './atlas-quiz.mjs';

const digest = bytes => createHash('sha256').update(bytes).digest('hex');
const provenance = {model: 'test-model-1', generatedAt: '2026-01-01T00:00:00Z'};
const license = {id: 'CC0-1.0', source: 'https://example.org/license', attribution: 'Test fixture'};
const item = (id, extra = {}) => ({id, type: 'pick', ask: 'Which one is a pond?', answer: 'pond', ...extra});
const bank = (items = [item('pond-1'), item('pond-2')]) =>
  '// Generated fixture.\nconst atlasQuizBank = ' + JSON.stringify({version: 2, items, stats: {}, versus: {}, ui: {}}) + ';\n';
const job = (extra = {}) => JSON.stringify({kind: 'quiz', provenance, license, script: bank(), ...extra});

test('a quiz bank is read as JSON and never evaluated', () => {
  assert.equal(readQuizBank(bank()).items.length, 2);
  for (const script of [
    'globalThis.hit = 1;\n' + bank(),
    bank() + 'globalThis.hit = 1;\n',
    'const atlasQuizBank = {"version":2,"items":[{"id":"a","type":"pick"}]}.constructor;\n',
    'const atlasQuizBank = {"version":2,"items":[{"id":"a","type":"pick"}]}',
    'const other = {};\n',
    ''
  ]) assert.throws(() => readQuizBank(script));
  assert.equal(globalThis.hit, undefined);
});

test('a quiz bank needs a version, unique item IDs, a size cap and no credentials', () => {
  const wrap = value => 'const atlasQuizBank = ' + JSON.stringify(value) + ';\n';
  assert.throws(() => readQuizBank(wrap({version: 1, items: [item('a')]})), /shape/);
  assert.throws(() => readQuizBank(wrap({version: 2, items: []})), /shape/);
  assert.throws(() => readQuizBank(wrap({version: 2, items: [item('a')], ui: []})), /shape/);
  assert.throws(() => readQuizBank(wrap({version: 2, items: [item('a'), item('a')]})), /Duplicate/);
  assert.throws(() => readQuizBank(wrap({version: 2, items: [{type: 'pick'}]})), /Invalid quiz item/);
  assert.throws(() => readQuizBank(wrap({version: 2, items: ['x']})), /Invalid quiz item/);
  assert.throws(() => readQuizBank(wrap({version: 2, items: [item('a', {ask: 'x'.repeat(200 * 1024)})]})), /too large/);
  assert.throws(() => readQuizBank(wrap({version: 2, items: [item('a', {ask: 'Bearer ' + 'a'.repeat(30)})]})), /credentials/);
});

test('a quiz job must carry provenance, may carry a license, and must match the pinned release', () => {
  assert.equal(readQuiz(job({license: undefined}), 'r1').license, undefined);
  assert.equal(readQuiz(job(), 'r1').license.id, 'CC0-1.0');
  assert.equal(readQuiz(job({expected: 'r1'}), 'r1').provenance.model, 'test-model-1');
  assert.throws(() => readQuiz(job({expected: 'r0'}), 'r1'), /stale/);
  assert.doesNotThrow(() => readQuiz(job({expected: 'r0'})));
  for (const bad of [
    {license: null}, {license: {}}, {license: {id: 'unreviewed'}}, {license: {id: 'CC0-1.0', extra: 1}},
    {license: {id: 'CC0-1.0', source: 'http://example.org/'}}, {provenance: undefined},
    {provenance: {model: 'unknown', generatedAt: '2026-01-01T00:00:00Z'}}, {kind: 'card'}
  ]) assert.throws(() => readQuiz(job(bad), 'r1'), /Invalid or stale/);
});

// A fake publishing client holding records, blobs and one browser release.
function fakeClient(release = {id: 'r1', enabled: true, maxChanges: 24}) {
  const blobs = new Map(), records = new Map(), calls = [];
  const reply = (body, init) => new Response(typeof body === 'string' || body instanceof Uint8Array ? body : JSON.stringify(body), init);
  const request = async (route, {method = 'GET', body, headers = {}, missing = false} = {}) => {
    calls.push([method, route]);
    let response;
    if (route === 'browser-release' && method === 'GET') response = reply(release);
    else if (route === 'browser-release') {
      const value = JSON.parse(body);
      if (value.expected !== release.id) response = reply({}, {status: 409});
      else {
        release = {...release, id: 'r2', changes: value.changes};
        response = reply(release);
      }
    } else if (route.startsWith('blobs/')) {
      blobs.set(route.slice(6), Buffer.from(body));
      response = reply({});
    } else if (/^records\/[^/]+\/media\//.test(route)) response = reply(blobs.get(route.split('/')[3]));
    else if (route.startsWith('records/')) {
      const id = route.slice(8);
      if (method === 'PUT') {
        records.set(id, JSON.parse(body));
        response = reply({hash: 'f'.repeat(64)});
      } else response = records.has(id) ? reply({revision: {document: records.get(id)}}, {headers: {etag: '"' + 'f'.repeat(64) + '"'}}) : reply({}, {status: 404});
    } else if (route.startsWith('browser-preview?path=')) {
      const record = [...records.values()].find(entry => '/' + entry.data.path.replace(/^\//, '') === decodeURIComponent(route.split('=')[1]));
      response = record ? reply(blobs.get(record.media[0].hash)) : reply({}, {status: 404});
    }
    if (missing && response.status === 404) return null;
    if (!response.ok) throw new Error('Publishing API returned HTTP ' + response.status + '.');
    return response;
  };
  return {request, blobs, records, calls, release: () => release};
}

test('a quiz job is staged as a reviewed browser asset against the active release', async () => {
  const fake = fakeClient();
  const edits = readQuiz(job(), 'r1');
  const result = await publishQuiz(fake.request, edits, 'r1', 'a'.repeat(64));
  assert.equal(result.release, 'r2');
  const [[id, record]] = [...fake.records];
  assert.equal(id, 'browser-' + digest('quiz-bank.js'));
  assert.equal(record.kind, 'asset');
  assert.deepEqual(record.license, license);
  assert.deepEqual(record.provenance, {...provenance, source: 'a'.repeat(64)});
  assert.equal(record.data.path, '/quiz-bank.js');
  assert.equal(record.media[0].hash, digest(Buffer.from(edits.script)));
  assert.deepEqual(fake.release().changes.map(change => change.path), ['/quiz-bank.js']);
  assert.equal(fake.calls.filter(([method, route]) => method === 'POST' && route === 'browser-release').length, 1);
});

test('a quiz job without a license publishes a record with no license field', async () => {
  const fake = fakeClient();
  await publishQuiz(fake.request, readQuiz(job({license: undefined}), 'r1'), 'r1', 'a'.repeat(64));
  const [[, record]] = [...fake.records];
  assert.equal('license' in record && record.license !== undefined, false);
});

test('a quiz job is refused when the active release is not the reviewed one', async () => {
  const fake = fakeClient({id: 'r9', enabled: true});
  await assert.rejects(publishQuiz(fake.request, readQuiz(job()), 'r1', 'a'.repeat(64)), /Browser release changed/);
  assert.equal(fake.records.size, 0);
});

test('ship validates a quiz bank before it queues anything', async () => {
  const directory = await mkdtemp(join(tmpdir(), 'atlas-quiz-ship-'));
  const meta = join(directory, 'meta.json');
  await writeFile(meta, JSON.stringify({provenance, license}));
  const ship = (...args) => new Promise(resolve => execFile(process.execPath, ['scripts/ship.mjs', ...args, '--r2'],
    {env: {...process.env, ATLAS_SITE_ORIGIN: 'https://atlas.invalid', ATLAS_CONTENT_TOKEN: ''}},
    (error, stdout, stderr) => resolve(stderr)));
  const file = join(directory, 'quiz-bank.js');
  await writeFile(file, bank([item('a'), item('a')]));
  assert.match(await ship(file, '--meta', meta), /Duplicate quiz item ID/);
  assert.match(await ship(file), /npm run ship/);
  await writeFile(file, bank());
  await writeFile(meta, JSON.stringify({license}));
  assert.match(await ship(file, '--meta', meta), /Invalid or stale quiz update/);
  await writeFile(meta, JSON.stringify({provenance}));
  assert.doesNotMatch(await ship(file, '--meta', meta), /Invalid or stale quiz update/);
});
