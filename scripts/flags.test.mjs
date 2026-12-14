import assert from 'node:assert/strict';
import {test} from 'node:test';
import worker from '../worker/index.mjs';
import {flagKinds, flagLimits, flagRoute, validateFlag} from '../worker/flags.mjs';
import {sha256} from '../worker/content-store/catalog.mjs';

const device = '0123456789abcdef0123456789abcdef';
const valid = {
  kind: 'card', target: 'sample-pillars', clientId: device, reason: 'wrong-picture', image: 'media/sample/pillars.webp',
  title: 'Sample Pillars', text: 'Tall invented towers.', alt: 'Three towers', note: 'Looks like a sky.'
};
const stored = {...valid, position: '', audio: '', route: ''};
const origin = 'https://atlas.test';
const token = 'A'.repeat(43);

// A small in-memory stand-in for the R2 bucket binding.
function memoryBucket() {
  const objects = new Map();
  return {
    objects,
    async put(key, value, {onlyIf} = {}) {
      if (onlyIf && objects.has(key)) return null;
      objects.set(key, value);
      return {key, etag: key};
    },
    async get(key) {
      return objects.has(key) ? {json: async () => JSON.parse(objects.get(key))} : null;
    },
    async list({prefix, limit = 1000, cursor}) {
      const keys = [...objects.keys()].filter(key => key.startsWith(prefix)).sort();
      const start = cursor ? Number(cursor) : 0;
      const page = keys.slice(start, start + limit);
      return {objects: page.map(key => ({key})), truncated: start + limit < keys.length, cursor: String(start + limit)};
    },
    async delete(key) {
      objects.delete(key);
    }
  };
}

async function reviewerEnv(scopes = ['review']) {
  return {BUCKET: memoryBucket(), ATLAS_CONTENT_AGENT_HASHES: JSON.stringify({[await sha256(new TextEncoder().encode(token))]: {id: 'reviewer', scopes}})};
}

const post = (env, body, headers = {}) => worker.fetch(new Request(origin + '/api/atlas-flags', {
  method: 'POST', headers: {'content-type': 'application/json', origin, ...headers}, body: JSON.stringify(body)
}), env);

test('a well-formed flag keeps only the expected fields', () => {
  assert.deepEqual(validateFlag({...valid, ip: '203.0.113.1', extra: 'x'}), stored);
});

test('a flag from a page that only knew picture cards is still accepted', () => {
  const {kind, target, text, ...rest} = valid;
  assert.deepEqual(validateFlag({...rest, cardId: target, description: text}), stored);
});

test('any kind of content can be reported, with or without a picture', () => {
  for (const kind of flagKinds) {
    const flag = validateFlag({kind, target: 'sample:item.1', position: 'Scene 3', clientId: device, reason: 'wrong-fact',
      audio: 'audio/sample.mp3', route: '#sample/route', text: 'Invented words.'});
    assert.equal(flag.kind, kind);
    assert.equal(flag.image, '');
    assert.equal(flag.position, 'Scene 3');
  }
});

test('the server rejects kinds, reasons, paths, IDs and long text it does not expect', () => {
  for (const [change, message] of [
    [{reason: 'spam'}, /reason/], [{kind: 'page'}, /kind/], [{image: '../secrets.env'}, /image/], [{image: 'media/a/../../x.webp'}, /image/],
    [{image: 'media/.hidden.webp'}, /image/], [{audio: '/etc/passwd'}, /audio/], [{clientId: 'short'}, /clientId/],
    [{target: 'Sample/../x'}, /target/], [{route: 'https://elsewhere.test'}, /route/], [{position: 'x'.repeat(41)}, /position/],
    [{note: 'x'.repeat(301)}, /note/], [{title: 'x'.repeat(161)}, /title/], [{text: 'x'.repeat(1201)}, /text/], [{target: undefined}, /target/]
  ]) assert.throws(() => validateFlag({...valid, ...change}), message);
  assert.throws(() => validateFlag([]), /object/);
});

test('POST stores one object per device, item and day, and a repeat is harmless', async () => {
  const env = {BUCKET: memoryBucket()};
  const first = await post(env, valid);
  assert.equal(first.status, 201);
  assert.deepEqual(await first.json(), {received: true, duplicate: false});
  const again = await post(env, valid);
  assert.equal(again.status, 200);
  assert.deepEqual(await again.json(), {received: true, duplicate: true});
  assert.equal((await post(env, {...valid, position: 'Scene 2'})).status, 201);
  const [key] = env.BUCKET.objects.keys();
  assert.match(key, new RegExp('^flags/\\d{4}-\\d{2}-\\d{2}/' + device + '--card-[a-f0-9]{16}\\.json$'));
  const record = JSON.parse(env.BUCKET.objects.get(key));
  assert.equal(record.reason, 'wrong-picture');
  assert.equal(record.version, 2);
  assert.ok(record.receivedAt);
  assert.deepEqual(Object.keys(record).sort(),
    ['alt', 'audio', 'clientId', 'image', 'kind', 'note', 'position', 'reason', 'receivedAt', 'route', 'target', 'text', 'title', 'version']);
});

test('POST needs the site origin and a JSON body, and a bad flag stores nothing', async () => {
  const env = {BUCKET: memoryBucket()};
  assert.equal((await post(env, valid, {origin: 'https://elsewhere.test'})).status, 403);
  assert.equal((await post(env, valid, {origin: ''})).status, 403);
  assert.equal((await post(env, valid, {'content-type': 'text/plain'})).status, 415);
  assert.equal((await post(env, {...valid, reason: 'spam'})).status, 400);
  const large = await post(env, {...valid, note: 'x'.repeat(flagLimits.bodyBytes)});
  assert.ok([400, 413].includes(large.status));
  assert.equal(env.BUCKET.objects.size, 0);
});

test('a browser and the whole site have a daily limit', async () => {
  const env = {BUCKET: memoryBucket()};
  for (let i = 0; i < flagLimits.perDevicePerDay; i++) assert.equal((await post(env, {...valid, target: 'card-' + i})).status, 201);
  assert.equal((await post(env, {...valid, target: 'one-more'})).status, 429);
  assert.equal((await post(env, {...valid, clientId: 'f'.repeat(32), target: 'one-more'})).status, 201);
  const day = new Date().toISOString().slice(0, 10);
  for (let i = 0; env.BUCKET.objects.size < flagLimits.perDay; i++) env.BUCKET.objects.set('flags/' + day + '/' + i.toString(16).padStart(32, '0') + '--filler.json', '{}');
  const full = await post(env, {...valid, clientId: 'e'.repeat(32), target: 'late'});
  assert.equal(full.status, 429);
});

test('flags are read and cleared only with a review credential', async () => {
  const env = await reviewerEnv();
  await post(env, valid);
  const list = () => new Request(origin + '/api/atlas-flags', {headers: {authorization: 'Bearer ' + token}});
  assert.equal((await worker.fetch(new Request(origin + '/api/atlas-flags'), env)).status, 401);
  assert.equal((await worker.fetch(new Request(origin + '/api/atlas-flags', {headers: {authorization: 'Bearer ' + 'B'.repeat(43)}}), env)).status, 401);
  const wrongScope = await reviewerEnv(['read']);
  assert.equal((await worker.fetch(list(), wrongScope)).status, 403);
  const page = await (await worker.fetch(list(), env)).json();
  assert.equal(page.flags.length, 1);
  assert.equal(page.flags[0].target, 'sample-pillars');
  assert.equal(page.cursor, null);
  const remove = key => worker.fetch(new Request(origin + '/api/atlas-flags?key=' + encodeURIComponent(key),
    {method: 'DELETE', headers: {authorization: 'Bearer ' + token}}), env);
  assert.equal((await remove('catalog/v2/head.json')).status, 400);
  assert.equal(env.BUCKET.objects.size, 1);
  assert.equal((await remove(page.flags[0].key)).status, 200);
  assert.equal(env.BUCKET.objects.size, 0);
});

test('other methods are refused', async () => {
  const response = await flagRoute(new Request(origin + '/api/atlas-flags', {method: 'PUT'}), {BUCKET: memoryBucket()}, async () => ({})).catch(error => error);
  assert.equal(response.status, 405);
});

test('every content screen mounts the shared report control and the page defines its dialog', async () => {
  const {readFile} = await import('node:fs/promises');
  const read = name => readFile(new URL('../dist/' + name, import.meta.url), 'utf8');
  const html = await read('index.html');
  const report = await read('feedback.js');
  for (const id of [...report.matchAll(/getElementById\('(report-[a-z-]+)'\)/g)].map(match => match[1])) {
    assert.ok(html.includes('id="' + id + '"'), id + ' is missing from index.html');
  }
  assert.match(report, /'\/api\/atlas-flags'/);
  assert.doesNotMatch(report, /atlas-feedback|github/i);
  for (const [name, kind] of [['index.html', 'card'], ['picture-shelves.js', 'card'], ['stories.js', 'story'], ['quiz.js', 'quiz'],
    ['reading-lesson.js', 'lesson'], ['reading-books.js', 'book'], ['scale.js', 'scale'], ['cutaways.js', 'cutaway']]) {
    const source = await read(name);
    assert.match(source, /AtlasReport\.button\(/, name + ' has no report control');
    assert.match(source, new RegExp("kind: ?'" + kind + "'"), name + ' does not report ' + kind);
    assert.ok(flagKinds.includes(kind));
  }
  // Spoken titles are reported by holding their sound icon, not with a separate flag control.
  const titles = await read('heading-audio.js');
  assert.match(titles, /AtlasReport\?\.hold\(/);
  assert.match(titles, /kind:'title'/);
  // Its form is the short one, with a mispronounced word already chosen.
  assert.match(titles, /choices:\[\['sounds-wrong'/);
  assert.match(report, /raw\.choices/);
  assert.ok(flagKinds.includes('title'));
  assert.match(report, /hold,/);
});

test('editor reports from older pages join the private R2 queue and start no GitHub workflow', async () => {
  const env = {BUCKET: memoryBucket(), ATLAS_EDITOR_EMAIL: 'editor@example.test',
    GITHUB_TOKEN: 'unused', fetchCalls: 0};
  const realFetch = globalThis.fetch;
  globalThis.fetch = async () => { env.fetchCalls++; throw new Error('no network in tests'); };
  try {
    const response = await worker.fetch(new Request(origin + '/api/atlas-feedback', {
      method: 'POST',
      headers: {'content-type': 'application/json', origin, 'oai-authenticated-user-id': 'u1', 'oai-authenticated-user-email': 'editor@example.test'},
      body: JSON.stringify({id: 'a'.repeat(32), kind: 'narration', reason: 'pronunciation', type: 'story', item: 'sample-story',
        title: 'Sample Story', scene: 3, asset: '/audio/sample.mp3', line: 'Invented words.', route: '#stories/sample'})
    }), env, {waitUntil() {}});
    assert.equal(response.status, 202);
  } finally {
    globalThis.fetch = realFetch;
  }
  assert.equal(env.fetchCalls, 0);
  const keys = [...env.BUCKET.objects.keys()];
  assert.equal(keys.length, 1);
  assert.match(keys[0], /^flags\/\d{4}-\d{2}-\d{2}\/0{32}--story-[a-f0-9]{16}\.json$/);
  const record = JSON.parse(env.BUCKET.objects.get(keys[0]));
  assert.equal(record.reason, 'sounds-wrong');
  assert.equal(record.position, 'scene-3');
  assert.equal(record.audio, 'audio/sample.mp3');
  assert.equal(record.editor, true);
});
