// Reader view statistics, split by device and by how the reader arrived. The page sends one small
// beacon per screen and session to POST /api/atlas-views. The server keeps one object per day,
// random per-browser ID and screen under views/ in the private R2 bucket, holding only coarse
// classes: device (phone, tablet, desktop), display (installed app or browser tab) and origin
// (direct, search, social, other site or this site). No IP address, user agent string, referrer URL
// or account is stored. Reading the totals needs a content-API credential with the `review` scope.
import {ContentError, check} from './content-store/catalog.mjs';
import {agentWithScope} from './content-store/http.mjs';

export const viewDevices = ['phone', 'tablet', 'desktop', 'other'];
export const viewDisplays = ['app', 'browser'];
export const viewOrigins = ['direct', 'search', 'social', 'site', 'other'];
export const viewLimits = {perDevicePerDay: 60, bodyBytes: 1024, maxDays: 90, maxObjects: 20000};
const screenText = /^[a-z0-9][a-z0-9_.:-]{0,59}$/;
const deviceText = /^[a-f0-9]{32}$/;
const noStore = {'cache-control': 'private, no-store'};

export function validateView(input) {
  check(input && typeof input === 'object' && !Array.isArray(input), 400, 'View must be an object.');
  const {screen, clientId, device, display, origin} = input;
  check(typeof screen === 'string' && screenText.test(screen), 400, 'View screen is invalid.');
  check(typeof clientId === 'string' && deviceText.test(clientId), 400, 'View clientId is invalid.');
  check(viewDevices.includes(device), 400, 'View device is invalid.');
  check(viewDisplays.includes(display), 400, 'View display is invalid.');
  check(viewOrigins.includes(origin), 400, 'View origin is invalid.');
  return {screen, clientId, device, display, origin};
}

export const viewKey = (day, view) => 'views/' + day + '/' + view.clientId + '--' + view.screen + '.json';

// Totals overall and by each dimension. `matrix` is keyed by screen, device, origin and display joined with tabs.
export function tally(records) {
  const total = {views: 0, visitors: new Set(), byDevice: {}, byDisplay: {}, byOrigin: {}, byScreen: {}, byDay: {}, matrix: {}};
  const bump = (group, name, record) => {
    const entry = group[name] ??= {views: 0, visitors: new Set()};
    entry.views += record.views;
    entry.visitors.add(record.clientId);
  };
  for (const record of records) {
    total.views += record.views;
    total.visitors.add(record.clientId);
    bump(total.byDevice, record.device, record);
    bump(total.byDisplay, record.display, record);
    bump(total.byOrigin, record.origin, record);
    bump(total.byScreen, record.screen, record);
    bump(total.byDay, record.day, record);
    bump(total.matrix, record.screen + '\t' + record.device + '\t' + record.origin + '\t' + record.display, record);
  }
  const plain = group => Object.fromEntries(Object.entries(group).map(([name, entry]) =>
    [name, {views: entry.views, visitors: entry.visitors.size}]));
  return {views: total.views, visitors: total.visitors.size, byDevice: plain(total.byDevice), byDisplay: plain(total.byDisplay),
    byOrigin: plain(total.byOrigin), byScreen: plain(total.byScreen), byDay: plain(total.byDay), matrix: plain(total.matrix)};
}

async function read(bucket, days, now) {
  const records = [];
  let truncated = false;
  for (let back = 0; back < days; back++) {
    const day = new Date(now.getTime() - back * 86400000).toISOString().slice(0, 10);
    let cursor;
    do {
      const page = await bucket.list({prefix: 'views/' + day + '/', limit: 500, cursor});
      for (const object of page.objects) {
        if (records.length >= viewLimits.maxObjects) { truncated = true; break; }
        const record = await (await bucket.get(object.key))?.json();
        if (record) records.push({...record, day});
      }
      cursor = page.truncated && !truncated ? page.cursor : undefined;
    } while (cursor);
  }
  return {records, truncated};
}

export async function viewRoute(request, env, readJSON, now = new Date()) {
  const url = new URL(request.url);
  if (request.method === 'POST') {
    check(request.headers.get('origin') === url.origin, 403, 'Use the Wonder Atlas site.');
    check(/^application\/json\b/i.test(request.headers.get('content-type') ?? ''), 415, 'Send JSON.');
    const view = validateView(await readJSON(request, viewLimits.bodyBytes));
    const day = now.toISOString().slice(0, 10);
    const key = viewKey(day, view);
    const existing = await env.BUCKET.get(key);
    if (existing) {
      const record = await existing.json();
      await env.BUCKET.put(key, JSON.stringify({...record, views: record.views + 1, lastAt: now.toISOString()}));
    } else {
      const mine = await env.BUCKET.list({prefix: 'views/' + day + '/' + view.clientId + '--', limit: viewLimits.perDevicePerDay});
      check(mine.objects.length < viewLimits.perDevicePerDay, 429, 'Too many screens from this browser today.');
      await env.BUCKET.put(key, JSON.stringify({version: 1, ...view, views: 1, firstAt: now.toISOString(), lastAt: now.toISOString()}));
    }
    return new Response(null, {status: 204, headers: noStore});
  }
  if (request.method === 'GET') {
    await agentWithScope(request, env, 'review');
    const requested = Number(url.searchParams.get('days') ?? 30);
    const days = Number.isInteger(requested) && requested >= 1 ? Math.min(requested, viewLimits.maxDays) : 30;
    const {records, truncated} = await read(env.BUCKET, days, now);
    return Response.json({days, truncated, ...tally(records)}, {headers: noStore});
  }
  throw new ContentError(405, 'Method not allowed.');
}
