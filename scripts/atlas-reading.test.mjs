import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {execFile} from 'node:child_process';
import {mkdtemp, writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import test from 'node:test';
import {publishReading, readReading, readReadingData, maxReadingBytes} from './atlas-reading.mjs';

const digest = bytes => createHash('sha256').update(bytes).digest('hex');
const provenance = {model: 'test-model-1', generatedAt: '2026-01-01T00:00:00Z'};
const license = {id: 'CC0-1.0', source: 'https://example.org/license', attribution: 'Test fixture'};
// Neutral invented fixture in the shape built by the reading compiler.
const data = (extra = {}) => ({
  version: 'abc123', curriculum: {version: 1, lessons: [{id: 'L001', n: 1}, {id: 'L002', n: 2}]},
  lessons: {L001: {id: 'L001', blend: ['pat']}}, books: [{id: 'B001', title: 'The Pond'}], adventures: [], pictures: {pat: 'x'},
  lexicon: {pat: [['p', 'a', 't']]}, rank: {}, atlas: [], audio: {'w:pat': 'audio/reading/w-pat-0123456789ab.mp3'},
  audioReviewed: {}, fullLexicon: 'media/reading/lexicon.json', ...extra
});
const script = (value = data()) => '/* Generated fixture. */\nwindow.ReadingData=' + JSON.stringify(value) + ';\n';
const job = (extra = {}) => JSON.stringify({kind: 'reading', provenance, license, script: script(), ...extra});

test('reading data is read as JSON and never evaluated', () => {
  assert.equal(readReadingData(script()).books.length, 1);
  for (const bad of [
    'globalThis.hit = 1;\n' + script(), script() + 'globalThis.hit = 1;\n',
    'window.ReadingData={"version":"a"}.constructor;\n', 'window.ReadingData={"version":"a"}', 'const other = {};\n', ''
  ]) assert.throws(() => readReadingData(bad));
  assert.equal(globalThis.hit, undefined);
});

test('reading data needs its shape, unique IDs, media paths under audio/reading, a size cap and no credentials', () => {
  const bad = (extra, pattern) => assert.throws(() => readReadingData(script(data(extra))), pattern);
  bad({version: ''}, /shape/);
  bad({curriculum: {lessons: []}}, /shape/);
  bad({books: {}}, /shape/);
  bad({audio: []}, /shape/);
  bad({atlas: {}}, /shape/);
  bad({fullLexicon: '../x.json'}, /shape/);
  bad({curriculum: {lessons: [{id: 'L001'}, {id: 'L001'}]}}, /lessons/);
  bad({lessons: {L009: {}}}, /lessons/);
  bad({books: [{id: 'B1'}, {id: 'B1'}]}, /books/);
  for (const file of ['audio/other/x.mp3', 'audio/reading/../x.mp3', '/audio/reading/x.mp3', 'https://example.org/x.mp3', 'audio/reading/x.js']) {
    bad({audio: {a: file}}, /audio reference/);
  }
  bad({pictures: {note: 'Bearer ' + 'a'.repeat(30)}}, /credentials/);
  // Isolated phonemes and blends need an approved audition; whole words do not.
  bad({audio: {'ph:s': 'audio/reading/ph-s.mp3'}}, /unauditioned/);
  bad({audio: {'b:sat': 'audio/reading/b-sat.mp3'}, audioReviewed: {'w:sat': 1}}, /unauditioned/);
  assert.doesNotThrow(() => readReadingData(script(data({audio: {'ph:s': 'audio/reading/ph-s.mp3', 'w:sat': 'audio/reading/w-sat.mp3'},
    audioReviewed: {'ph:s': 1}}))));
  assert.throws(() => readReadingData(script(data({pictures: {pad: 'x'.repeat(maxReadingBytes)}}))), /too large/);
});

test('a reading job must carry provenance, may carry a license, and must match the pinned release', () => {
  assert.equal(readReading(job({license: undefined}), 'r1').license, undefined);
  assert.equal(readReading(job(), 'r1').license.id, 'CC0-1.0');
  assert.throws(() => readReading(job({expected: 'r0'}), 'r1'), /stale/);
  assert.doesNotThrow(() => readReading(job({expected: 'r0'})));
  for (const bad of [
    {license: {id: 'unreviewed'}}, {license: {id: 'CC0-1.0', extra: 1}}, {provenance: undefined},
    {provenance: {model: 'unknown', generatedAt: '2026-01-01T00:00:00Z'}}, {kind: 'quiz'}
  ]) assert.throws(() => readReading(job(bad), 'r1'), /Invalid or stale reading/);
});

test('a reading job over the publish-queue entry limit is refused', () => {
  // Quotes are escaped in the data, then again inside the job.
  const escaped = script(data({pictures: {pad: '"'.repeat(150 * 1024)}}));
  assert.ok(Buffer.byteLength(escaped) < maxReadingBytes);
  assert.throws(() => readReading(job({script: escaped})), /too large for the publish queue/);
});

// A fake publishing client holding records, blobs and one browser release.
function fakeClient(release = {id: 'r1', enabled: true, maxChanges: 24}) {
  const blobs = new Map(), records = new Map(), calls = [];
  const reply = (body, init) => new Response(typeof body === 'string' || body instanceof Uint8Array ? body : JSON.stringify(body), init);
  const request = async (route, {method = 'GET', body, missing = false} = {}) => {
    calls.push([method, route]);
    let response;
    if (route === 'browser-release' && method === 'GET') response = reply(release);
    else if (route === 'browser-release') {
      const value = JSON.parse(body);
      if (value.expected !== release.id) response = reply({}, {status: 409});
      else { release = {...release, id: 'r2', changes: value.changes}; response = reply(release); }
    } else if (route.startsWith('blobs/')) { blobs.set(route.slice(6), Buffer.from(body)); response = reply({}); }
    else if (/^records\/[^/]+\/media\//.test(route)) response = reply(blobs.get(route.split('/')[3]));
    else if (route.startsWith('records/')) {
      const id = route.slice(8);
      if (method === 'PUT') { records.set(id, JSON.parse(body)); response = reply({hash: 'f'.repeat(64)}); }
      else response = records.has(id) ? reply({revision: {document: records.get(id)}}, {headers: {etag: '"' + 'f'.repeat(64) + '"'}}) : reply({}, {status: 404});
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

test('a reading job is staged as the /reading-data.js browser asset against the active release', async () => {
  const fake = fakeClient();
  const edits = readReading(job(), 'r1');
  const result = await publishReading(fake.request, edits, 'r1', 'a'.repeat(64));
  assert.equal(result.release, 'r2');
  const [[id, record]] = [...fake.records];
  assert.equal(id, 'browser-' + digest('reading-data.js'));
  assert.equal(record.kind, 'asset');
  assert.deepEqual(record.license, license);
  assert.deepEqual(record.provenance, {...provenance, source: 'a'.repeat(64)});
  assert.equal(record.data.path, '/reading-data.js');
  assert.equal(record.media[0].hash, digest(Buffer.from(edits.script)));
  assert.deepEqual(fake.release().changes.map(change => change.path), ['/reading-data.js']);
});

test('a reading job without a license publishes a record with no license', async () => {
  const fake = fakeClient();
  await publishReading(fake.request, readReading(job({license: undefined}), 'r1'), 'r1', 'a'.repeat(64));
  const [[, record]] = [...fake.records];
  assert.equal(record.license, undefined);
});

test('a reading job is refused when the active release is not the reviewed one', async () => {
  const fake = fakeClient({id: 'r9', enabled: true});
  await assert.rejects(publishReading(fake.request, readReading(job()), 'r1', 'a'.repeat(64)), /Browser release changed/);
  assert.equal(fake.records.size, 0);
});

test('ship validates reading data before it queues anything', async () => {
  const directory = await mkdtemp(join(tmpdir(), 'atlas-reading-ship-'));
  const meta = join(directory, 'meta.json');
  await writeFile(meta, JSON.stringify({provenance, license}));
  const ship = (...args) => new Promise(resolve => execFile(process.execPath, ['scripts/ship.mjs', ...args, '--r2'],
    {env: {...process.env, ATLAS_SITE_ORIGIN: 'https://atlas.invalid', ATLAS_CONTENT_TOKEN: ''}},
    (error, stdout, stderr) => resolve(stderr)));
  const file = join(directory, 'reading-data.js');
  await writeFile(file, script(data({books: [{id: 'B1'}, {id: 'B1'}]})));
  assert.match(await ship(file, '--meta', meta), /Invalid reading books/);
  await writeFile(file, script());
  await writeFile(meta, JSON.stringify({license}));
  assert.match(await ship(file, '--meta', meta), /Invalid or stale reading update/);
  await writeFile(meta, JSON.stringify({provenance}));
  assert.doesNotMatch(await ship(file, '--meta', meta), /Invalid or stale reading update|Invalid reading/);
});
