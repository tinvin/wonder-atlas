// Reader view statistics, split by device. The page sends one small beacon per screen and session
// to POST /api/atlas-views, plus a heartbeat that records how long the session was active. The
// server keeps, in the private R2 bucket:
//   views/<day>/<browser>--<screen>.json     view counts, with a count per UTC hour
//   views/<day>/<browser>--s-<session>.json  one session: start, last activity, active seconds
//   view-names.json                          favorites: names the owner gave to known browsers
// Only coarse classes are kept (device: phone, tablet, desktop; display: installed app or browser
// tab) plus a random per-browser ID. No IP address, user agent string, referrer or account is
// stored. Reading totals and naming favorites need a content-API credential with the `review` scope.
import {ContentError, check} from './content-store/catalog.mjs';
import {agentWithScope} from './content-store/http.mjs';

export const viewDevices = ['phone', 'tablet', 'desktop', 'other'];
export const viewDisplays = ['app', 'browser'];
export const viewLimits = {perDevicePerDay: 60, sessionsPerDevicePerDay: 40, bodyBytes: 1024, maxDays: 90, maxObjects: 20000,
  maxSessionSeconds: 4 * 3600, maxNames: 50, nameLength: 30};
const screenText = /^[a-z0-9][a-z0-9_.:-]{0,59}$/;
const idText = /^[a-f0-9]{32}$/;
const sessionText = /^[a-f0-9]{16,32}$/;
const noStore = {'cache-control': 'private, no-store'};
const namesKey = 'view-names.json';

function common(input) {
  check(input && typeof input === 'object' && !Array.isArray(input), 400, 'View must be an object.');
  const {clientId, device, display} = input;
  check(typeof clientId === 'string' && idText.test(clientId), 400, 'View clientId is invalid.');
  check(viewDevices.includes(device), 400, 'View device is invalid.');
  check(viewDisplays.includes(display), 400, 'View display is invalid.');
  return {clientId, device, display};
}

export function validateView(input) {
  const base = common(input);
  check(typeof input.screen === 'string' && screenText.test(input.screen), 400, 'View screen is invalid.');
  return {screen: input.screen, ...base};
}

export function validateSession(input) {
  const base = common(input);
  check(typeof input.sessionId === 'string' && sessionText.test(input.sessionId), 400, 'Session ID is invalid.');
  const seconds = Number(input.seconds);
  check(Number.isFinite(seconds) && seconds >= 0, 400, 'Session seconds are invalid.');
  return {sessionId: input.sessionId, seconds: Math.min(Math.round(seconds), viewLimits.maxSessionSeconds), ...base};
}

export const viewKey = (day, view) => 'views/' + day + '/' + view.clientId + '--' + view.screen + '.json';
export const sessionKey = (day, session) => 'views/' + day + '/' + session.clientId + '--s-' + session.sessionId + '.json';

async function recordView(bucket, view, now) {
  const day = now.toISOString().slice(0, 10), hour = now.toISOString().slice(11, 13), key = viewKey(day, view);
  const existing = await bucket.get(key);
  if (existing) {
    const record = await existing.json();
    const hours = {...(record.hours ?? {[String(record.firstAt ?? now.toISOString()).slice(11, 13)]: record.views})};
    hours[hour] = (hours[hour] ?? 0) + 1;
    await bucket.put(key, JSON.stringify({...record, views: record.views + 1, hours, lastAt: now.toISOString()}));
    return;
  }
  const mine = await bucket.list({prefix: 'views/' + day + '/' + view.clientId + '--', limit: viewLimits.perDevicePerDay + viewLimits.sessionsPerDevicePerDay});
  check(mine.objects.filter(object => !object.key.includes('--s-')).length < viewLimits.perDevicePerDay, 429, 'Too many screens from this browser today.');
  const at = now.toISOString();
  await bucket.put(key, JSON.stringify({version: 2, ...view, views: 1, hours: {[hour]: 1}, firstAt: at, lastAt: at}));
}

async function recordSession(bucket, session, now) {
  const day = now.toISOString().slice(0, 10), key = sessionKey(day, session), at = now.toISOString();
  const existing = await bucket.get(key);
  if (existing) {
    const record = await existing.json();
    // Active time cannot exceed the time since the session began.
    const elapsed = Math.ceil((now - new Date(record.startedAt)) / 1000) + 5;
    await bucket.put(key, JSON.stringify({...record, seconds: Math.max(record.seconds, Math.min(session.seconds, elapsed)), lastAt: at}));
    return;
  }
  const mine = await bucket.list({prefix: 'views/' + day + '/' + session.clientId + '--s-', limit: viewLimits.sessionsPerDevicePerDay});
  check(mine.objects.length < viewLimits.sessionsPerDevicePerDay, 429, 'Too many sessions from this browser today.');
  const {seconds, ...rest} = session;
  await bucket.put(key, JSON.stringify({version: 1, ...rest, seconds: Math.min(seconds, 60), startedAt: at, lastAt: at}));
}

async function readNames(bucket) {
  const object = await bucket.get(namesKey);
  return object ? await object.json() : {};
}

async function readAll(bucket, days, now) {
  const views = [], sessions = [];
  let truncated = false;
  for (let back = 0; back < days && !truncated; back++) {
    const day = new Date(now.getTime() - back * 86400000).toISOString().slice(0, 10);
    let cursor;
    do {
      const page = await bucket.list({prefix: 'views/' + day + '/', limit: 500, cursor});
      for (const object of page.objects) {
        if (views.length + sessions.length >= viewLimits.maxObjects) { truncated = true; break; }
        const record = await (await bucket.get(object.key))?.json();
        if (!record) continue;
        if (record.sessionId) {
          sessions.push({day, clientId: record.clientId, device: record.device, display: record.display,
            startedAt: record.startedAt, lastAt: record.lastAt, seconds: record.seconds});
        } else {
          const hours = record.hours ?? {[String(record.firstAt ?? '').slice(11, 13) || '00']: record.views};
          views.push({day, clientId: record.clientId, screen: record.screen, device: record.device, display: record.display, views: record.views, hours});
        }
      }
      cursor = page.truncated && !truncated ? page.cursor : undefined;
    } while (cursor);
  }
  return {views, sessions, truncated};
}

export async function viewRoute(request, env, readJSON, now = new Date()) {
  const url = new URL(request.url);
  if (request.method === 'POST') {
    check(request.headers.get('origin') === url.origin, 403, 'Use the Wonder Atlas site.');
    check(/^application\/json\b/i.test(request.headers.get('content-type') ?? ''), 415, 'Send JSON.');
    const body = await readJSON(request, viewLimits.bodyBytes);
    if (body?.sessionId !== undefined) await recordSession(env.BUCKET, validateSession(body), now);
    else await recordView(env.BUCKET, validateView(body), now);
    return new Response(null, {status: 204, headers: noStore});
  }
  if (request.method === 'GET') {
    await agentWithScope(request, env, 'review');
    const requested = Number(url.searchParams.get('days') ?? 30);
    const days = Number.isInteger(requested) && requested >= 1 ? Math.min(requested, viewLimits.maxDays) : 30;
    return Response.json({days, names: await readNames(env.BUCKET), ...await readAll(env.BUCKET, days, now)}, {headers: noStore});
  }
  if (request.method === 'PUT') {
    // Name a browser as a favorite (for example "Me" or "DJ"), or clear its name with an empty one.
    await agentWithScope(request, env, 'review');
    check(/^application\/json\b/i.test(request.headers.get('content-type') ?? ''), 415, 'Send JSON.');
    const {clientId, name} = (await readJSON(request, 512)) ?? {};
    check(typeof clientId === 'string' && idText.test(clientId), 400, 'clientId is invalid.');
    const clean = typeof name === 'string' ? name.replace(/\s+/g, ' ').trim() : '';
    check(typeof name === 'string' && clean.length <= viewLimits.nameLength, 400, 'Name is invalid.');
    const names = await readNames(env.BUCKET);
    if (clean) names[clientId] = clean; else delete names[clientId];
    check(Object.keys(names).length <= viewLimits.maxNames, 422, 'Too many favorites.');
    await env.BUCKET.put(namesKey, JSON.stringify(names));
    return Response.json({names}, {headers: noStore});
  }
  throw new ContentError(405, 'Method not allowed.');
}
