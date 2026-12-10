import assert from 'node:assert/strict';
import {test} from 'node:test';
import worker from '../worker/index.mjs';
import {flagLimits, flagRoute, validateFlag} from '../worker/flags.mjs';
import {sha256} from '../worker/content-store/catalog.mjs';

const device = '0123456789abcdef0123456789abcdef';
const valid = {
  cardId: 'sample-pillars', clientId: device, reason: 'wrong-picture', image: 'media/sample/pillars.webp',
  title: 'Sample Pillars', description: 'Tall invented towers.', alt: 'Three towers', note: 'Looks like a sky.'
};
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
  assert.deepEqual(validateFlag({...valid, ip: '203.0.113.1', extra: 'x'}), valid);
});

test('the server rejects reasons, paths, IDs and long text it does not expect', () => {
  for (const [change, message] of [
    [{reason: 'spam'}, /reason/], [{image: '../secrets.env'}, /image/], [{image: 'media/a/../../x.webp'}, /image/],
    [{image: 'media/.hidden.webp'}, /image/], [{clientId: 'short'}, /clientId/], [{cardId: 'Sample/../x'}, /cardId/],
    [{note: 'x'.repeat(301)}, /note/], [{title: 'x'.repeat(161)}, /title/], [{cardId: undefined}, /cardId/],
    [{image: undefined}, /image/]
  ]) assert.throws(() => validateFlag({...valid, ...change}), message);
  assert.throws(() => validateFlag([]), /object/);
});

test('POST stores one object per device, card and day, and a repeat is harmless', async () => {
  const env = {BUCKET: memoryBucket()};
  const first = await post(env, valid);
  assert.equal(first.status, 201);
  assert.deepEqual(await first.json(), {received: true, duplicate: false});
  const again = await post(env, valid);
  assert.equal(again.status, 200);
  assert.deepEqual(await again.json(), {received: true, duplicate: true});
  const [key] = env.BUCKET.objects.keys();
  assert.match(key, new RegExp('^flags/\\d{4}-\\d{2}-\\d{2}/' + device + '--sample-pillars\\.json$'));
  const record = JSON.parse(env.BUCKET.objects.get(key));
  assert.equal(record.reason, 'wrong-picture');
  assert.ok(record.receivedAt);
  assert.deepEqual(Object.keys(record).sort(),
    ['alt', 'cardId', 'clientId', 'description', 'image', 'note', 'reason', 'receivedAt', 'title']);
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
  for (let i = 0; i < flagLimits.perDevicePerDay; i++) assert.equal((await post(env, {...valid, cardId: 'card-' + i})).status, 201);
  assert.equal((await post(env, {...valid, cardId: 'one-more'})).status, 429);
  assert.equal((await post(env, {...valid, clientId: 'f'.repeat(32), cardId: 'one-more'})).status, 201);
  const day = new Date().toISOString().slice(0, 10);
  for (let i = 0; env.BUCKET.objects.size < flagLimits.perDay; i++) env.BUCKET.objects.set('flags/' + day + '/' + i.toString(16).padStart(32, '0') + '--filler.json', '{}');
  const full = await post(env, {...valid, clientId: 'e'.repeat(32), cardId: 'late'});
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
  assert.equal(page.flags[0].cardId, 'sample-pillars');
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

test('the reader script only looks up report controls that the page markup defines', async () => {
  const {readFile} = await import('node:fs/promises');
  const script = await readFile(new URL('../dist/picture-shelves.js', import.meta.url), 'utf8');
  const html = await readFile(new URL('../dist/index.html', import.meta.url), 'utf8');
  const ids = [...script.matchAll(/get\('(picture-flag[a-z-]*)'\)/g)].map(match => match[1]);
  assert.ok(ids.length >= 6);
  for (const id of ids) assert.ok(html.includes('id="' + id + '"'), id + ' is missing from index.html');
  assert.match(script, /'\/api\/atlas-flags'/);
});
