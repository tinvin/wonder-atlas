import assert from 'node:assert/strict';
import {test} from 'node:test';
import {readFile} from 'node:fs/promises';
import '../dist/cms-core.js';
import {sha256} from '../worker/content-store/catalog.mjs';
import {sessionKey, validateSession, validateView, viewKey, viewLimits, viewRoute} from '../worker/views.mjs';

const origin = 'https://atlas.test';
const token = 'A'.repeat(43);
const a = '0123456789abcdef0123456789abcdef';
const b = 'fedcba9876543210fedcba9876543210';
const view = {screen: 'stories', clientId: a, device: 'phone', display: 'app'};
const sid = '00112233445566778899aabbccddeeff';
const session = {sessionId: sid, seconds: 90, clientId: a, device: 'phone', display: 'app'};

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
const send = (body, method = 'POST', headers = {}) => new Request(origin + '/api/atlas-views', {method, body: JSON.stringify(body),
  headers: {origin, 'content-type': 'application/json', ...headers}});
const readJSON = async request => request.json();
const now = new Date('2026-12-15T10:05:00Z');
const later = new Date('2026-12-15T10:20:00Z');
async function reviewerEnv() {
  return {BUCKET: memoryBucket(), ATLAS_CONTENT_AGENT_HASHES: JSON.stringify({[await sha256(new TextEncoder().encode(token))]: {id: 'reviewer', scopes: ['review']}})};
}
const authed = {authorization: 'Bearer ' + token};

test('views are counted per day, screen and hour', async () => {
  const env = {BUCKET: memoryBucket()};
  assert.equal((await viewRoute(send(view), env, readJSON, now)).status, 204);
  await viewRoute(send(view), env, readJSON, now);
  await viewRoute(send(view), env, readJSON, new Date('2026-12-15T11:00:00Z'));
  assert.equal(env.BUCKET.objects.size, 1);
  const record = JSON.parse(env.BUCKET.objects.get(viewKey('2026-12-15', view)));
  assert.equal(record.views, 3);
  assert.deepEqual(record.hours, {10: 2, 11: 1});
});

test('invalid, cross-origin and personal data is refused or dropped', async () => {
  const env = {BUCKET: memoryBucket()};
  for (const bad of [{...view, device: 'toaster'}, {...view, display: 'x'}, {...view, screen: '../x'}, {...view, clientId: 'abc'}, null,
    {...session, sessionId: 'zz'}, {...session, seconds: -1}]) {
    assert.ok((await viewRoute(send(bad), env, readJSON, now).catch(error => error)).status >= 400);
  }
  assert.equal((await viewRoute(send(view, 'POST', {origin: 'https://evil.test'}), env, readJSON, now).catch(error => error)).status, 403);
  await viewRoute(send({...view, ip: '1.2.3.4', userAgent: 'x', origin: 'search'}), env, readJSON, now);
  assert.doesNotMatch([...env.BUCKET.objects.values()].join(''), /1\.2\.3\.4|userAgent|search/);
  assert.deepEqual(Object.keys(validateView({...view, extra: 1})).sort(), ['clientId', 'device', 'display', 'screen']);
  assert.equal(validateSession({...session, seconds: 1e9}).seconds, viewLimits.maxSessionSeconds);
});

test('a session records its start, last activity and active time, and cannot exceed elapsed time', async () => {
  const env = {BUCKET: memoryBucket()};
  await viewRoute(send({...session, seconds: 0}), env, readJSON, now);
  await viewRoute(send({...session, seconds: 600}), env, readJSON, later);
  const record = JSON.parse(env.BUCKET.objects.get(sessionKey('2026-12-15', session)));
  assert.equal(record.startedAt, now.toISOString());
  assert.equal(record.lastAt, later.toISOString());
  assert.equal(record.seconds, 600);
  await viewRoute(send({...session, seconds: 99999}), env, readJSON, later);
  assert.equal(JSON.parse(env.BUCKET.objects.get(sessionKey('2026-12-15', session))).seconds, 15 * 60 + 5);
});

test('one browser is capped per day for screens and for sessions', async () => {
  const env = {BUCKET: memoryBucket()};
  for (let i = 0; i < viewLimits.perDevicePerDay; i++) await viewRoute(send({...view, screen: 'screen-' + i}), env, readJSON, now);
  assert.equal((await viewRoute(send({...view, screen: 'one-more'}), env, readJSON, now).catch(error => error)).status, 429);
  const other = {BUCKET: memoryBucket()};
  for (let i = 0; i < viewLimits.sessionsPerDevicePerDay; i++) await viewRoute(send({...session, sessionId: i.toString(16).padStart(16, '0')}), other, readJSON, now);
  assert.equal((await viewRoute(send({...session, sessionId: 'f'.repeat(16)}), other, readJSON, now).catch(error => error)).status, 429);
});

test('reading statistics and naming favorites need a review credential', async () => {
  const env = await reviewerEnv();
  const read = (headers = {}) => viewRoute(new Request(origin + '/api/atlas-views?days=7', {headers}), env, readJSON, now).catch(error => error);
  assert.ok((await read()).status >= 400);
  await viewRoute(send(view), env, readJSON, now);
  await viewRoute(send(session), env, readJSON, now);
  const named = send({clientId: a, name: '  Me '}, 'PUT', authed);
  assert.ok((await viewRoute(send({clientId: a, name: 'Me'}, 'PUT'), env, readJSON, now).catch(error => error)).status >= 400);
  assert.deepEqual((await (await viewRoute(named, env, readJSON, now)).json()).names, {[a]: 'Me'});
  const body = await (await read(authed)).json();
  assert.equal(body.views.length, 1);
  assert.equal(body.sessions.length, 1);
  assert.deepEqual(body.names, {[a]: 'Me'});
  assert.equal(body.views[0].day, '2026-12-15');
  await viewRoute(send({clientId: a, name: ''}, 'PUT', authed), env, readJSON, now);
  assert.deepEqual((await (await read(authed)).json()).names, {});
  assert.equal((await viewRoute(send({}, 'DELETE'), env, readJSON, now).catch(error => error)).status, 405);
});

test('statistics group by day, local hour, device and favorite, with session times', () => {
  const C = globalThis.CmsCore;
  const data = {
    names: {[a]: 'Me', [b]: 'DJ'},
    views: [
      {day: '2026-12-14', clientId: a, screen: 'stories', device: 'phone', display: 'app', views: 3, hours: {'23': 2, '00': 1}},
      {day: '2026-12-15', clientId: b, screen: 'quiz', device: 'tablet', display: 'app', views: 2, hours: {'10': 2}},
      {day: '2026-12-15', clientId: 'c'.repeat(32), screen: 'quiz', device: 'desktop', display: 'browser', views: 1, hours: {'10': 1}}
    ],
    sessions: [
      {clientId: a, device: 'phone', display: 'app', startedAt: '2026-12-14T23:10:00Z', seconds: 600},
      {clientId: b, device: 'tablet', display: 'app', startedAt: '2026-12-15T10:00:00Z', seconds: 120}
    ]
  };
  const all = C.viewStats(data, {});
  assert.equal(all.views, 6);
  assert.equal(all.sessions, 2);
  assert.equal(all.seconds, 720);
  assert.equal(all.avgSeconds, 360);
  assert.equal(all.longestSeconds, 600);
  assert.equal(all.visitors, 3);
  assert.equal(all.byFavorite.Me.views, 3);
  assert.equal(all.byFavorite['(others)'].views, 1);
  assert.equal(all.byDevice.tablet.seconds, 120);
  assert.equal(all.byHour[23].views, 2);
  // Viewed from a zone five hours behind UTC, 23:00 UTC is 18:00 the same day and 00:00 UTC is 19:00.
  const west = C.viewStats(data, {offset: 300});
  assert.equal(west.byHour[18].views, 2);
  assert.equal(west.byHour[19].views, 1);
  assert.equal(west.byDay['2026-12-14'].sessions, 1);
  // Viewed from a zone two hours ahead, 23:00 UTC on the 14th is 01:00 on the 15th.
  const east = C.viewStats(data, {offset: -120});
  assert.equal(east.byDay['2026-12-15'].views, 5);
  assert.equal(C.viewStats(data, {who: 'DJ'}).views, 2);
  assert.equal(C.viewStats(data, {who: 'others'}).views, 1);
  assert.equal(C.viewStats(data, {who: 'favorites'}).views, 5);
  assert.equal(C.viewStats(data, {device: 'phone', display: 'app'}).views, 3);
  assert.equal(all.clients.find(client => client.clientId === a).name, 'Me');
  assert.equal(C.duration(45), '45s');
  assert.equal(C.duration(3725), '1h 2m');
});

test('the page loads the beacon and the content manager shows the stats tab', async () => {
  const read = name => readFile(new URL('../dist/' + name, import.meta.url), 'utf8');
  assert.match(await read('index.html'), /src="\/views\.js"/);
  const beacon = await read('views.js');
  assert.match(beacon, /'\/api\/atlas-views'/);
  assert.match(beacon, /sessionId/);
  assert.doesNotMatch(beacon, /document\.referrer|origin\(/);
  const html = await read('cms.html');
  assert.match(html, /data-tab="stats"/);
  assert.doesNotMatch(html, /stats-origin/);
  assert.match(await read('cms.js'), /\/api\/atlas-views/);
});
