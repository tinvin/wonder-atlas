import assert from 'node:assert/strict';
import {test} from 'node:test';
import {readFile} from 'node:fs/promises';
import {tally, validateView, viewKey, viewLimits, viewRoute} from '../worker/views.mjs';

const origin = 'https://atlas.test';
const a = '0123456789abcdef0123456789abcdef';
const b = 'fedcba9876543210fedcba9876543210';
const view = {screen: 'stories', clientId: a, device: 'phone', display: 'app', origin: 'search'};

function memoryBucket() {
  const objects = new Map();
  return {
    objects,
    async put(key, value) { objects.set(key, value); return {key}; },
    async get(key) { return objects.has(key) ? {json: async () => JSON.parse(objects.get(key))} : null; },
    async list({prefix, limit = 1000, cursor}) {
      const keys = [...objects.keys()].filter(key => key.startsWith(prefix)).sort();
      const start = cursor ? Number(cursor) : 0;
      return {objects: keys.slice(start, start + limit).map(key => ({key})), truncated: start + limit < keys.length, cursor: String(start + limit)};
    }
  };
}
const post = (body, headers = {}) => new Request(origin + '/api/atlas-views', {method: 'POST', body: JSON.stringify(body),
  headers: {origin, 'content-type': 'application/json', ...headers}});
const readJSON = async request => request.json();
const now = new Date('2026-12-15T10:00:00Z');

test('a valid view is accepted and a repeat adds to the same record', async () => {
  const env = {BUCKET: memoryBucket()};
  assert.equal((await viewRoute(post(view), env, readJSON, now)).status, 204);
  assert.equal((await viewRoute(post(view), env, readJSON, now)).status, 204);
  assert.equal(env.BUCKET.objects.size, 1);
  assert.equal(JSON.parse(env.BUCKET.objects.get(viewKey('2026-12-15', view))).views, 2);
});

test('invalid or cross-origin views are refused and nothing personal is stored', async () => {
  const env = {BUCKET: memoryBucket()};
  for (const bad of [{...view, device: 'toaster'}, {...view, origin: 'https://x.test/'}, {...view, screen: '../x'}, {...view, clientId: 'abc'}, null]) {
    assert.ok((await viewRoute(post(bad), env, readJSON, now).catch(error => error)).status >= 400);
  }
  assert.equal((await viewRoute(post(view, {origin: 'https://evil.test'}), env, readJSON, now).catch(error => error)).status, 403);
  await viewRoute(post({...view, ip: '1.2.3.4', userAgent: 'x'}), env, readJSON, now);
  const text = [...env.BUCKET.objects.values()].join('');
  assert.doesNotMatch(text, /1\.2\.3\.4|userAgent/);
  assert.deepEqual(Object.keys(validateView({...view, extra: 1})).sort(), ['clientId', 'device', 'display', 'origin', 'screen']);
});

test('one browser is capped per day', async () => {
  const env = {BUCKET: memoryBucket()};
  for (let i = 0; i < viewLimits.perDevicePerDay; i++) await viewRoute(post({...view, screen: 'screen-' + i}), env, readJSON, now);
  assert.equal((await viewRoute(post({...view, screen: 'one-more'}), env, readJSON, now).catch(error => error)).status, 429);
});

test('reading statistics needs a credential', async () => {
  const response = await viewRoute(new Request(origin + '/api/atlas-views'), {BUCKET: memoryBucket()}, readJSON, now).catch(error => error);
  assert.ok([401, 403, 503].includes(response.status));
  assert.equal((await viewRoute(new Request(origin + '/api/atlas-views', {method: 'PUT'}), {BUCKET: memoryBucket()}, readJSON, now).catch(error => error)).status, 405);
});

test('totals split by device, origin, display and screen', () => {
  const rows = [
    {day: '2026-12-14', ...view, views: 3},
    {day: '2026-12-14', ...view, clientId: b, device: 'desktop', display: 'browser', origin: 'direct', views: 2},
    {day: '2026-12-15', ...view, clientId: b, device: 'desktop', display: 'browser', origin: 'direct', screen: 'quiz', views: 1}
  ];
  const result = tally(rows);
  assert.equal(result.views, 6);
  assert.equal(result.visitors, 2);
  assert.deepEqual(result.byDevice, {phone: {views: 3, visitors: 1}, desktop: {views: 3, visitors: 1}});
  assert.deepEqual(result.byOrigin.direct, {views: 3, visitors: 1});
  assert.deepEqual(result.byDisplay.app, {views: 3, visitors: 1});
  assert.equal(result.byScreen.stories.views, 5);
  assert.equal(result.byDay['2026-12-14'].views, 5);
  assert.equal(result.matrix['quiz\tdesktop\tdirect\tbrowser'].views, 1);
});

test('the page loads the beacon and the content manager shows the stats tab', async () => {
  const read = name => readFile(new URL('../dist/' + name, import.meta.url), 'utf8');
  assert.match(await read('index.html'), /src="\/views\.js"/);
  assert.match(await read('views.js'), /'\/api\/atlas-views'/);
  assert.match(await read('cms.html'), /data-tab="stats"/);
  assert.match(await read('cms.js'), /\/api\/atlas-views/);
});
