// Reader flags on pictures. A flag names a card by its stable ID and says what looked wrong; it is
// stored in R2 for a maintainer to review and never changes content by itself.
//
// Public surface: POST /api/atlas-flags (same-origin, small, capped). Reading and clearing flags
// needs a content-API agent credential with the `review` scope. Nothing about the sender is stored
// except a random per-browser ID the page generates; no IP address, user agent or account.
import {ContentError, check} from './content-store/catalog.mjs';
import {r2Store} from './content-store/r2.mjs';
import {agentWithScope} from './content-store/http.mjs';

export const flagReasons = ['wrong-picture', 'not-relevant', 'low-quality', 'other'];
export const flagLimits = {perDevicePerDay: 10, perDay: 250, bodyBytes: 4096};
const idText = /^[a-z0-9][a-z0-9_-]{0,79}$/;
const deviceText = /^[a-f0-9]{32}$/;
const imageText = /^[A-Za-z0-9_][A-Za-z0-9_/.-]{0,199}$/;
const keyText = /^flags\/\d{4}-\d{2}-\d{2}\/[a-f0-9]{32}--[a-z0-9][a-z0-9_-]{0,79}\.json$/;

export const flagKey = (day, flag) => 'flags/' + day + '/' + flag.clientId + '--' + flag.cardId + '.json';

export function validateFlag(input) {
  check(input && typeof input === 'object' && !Array.isArray(input), 400, 'Flag must be an object.');
  const text = (name, max, optional = false) => {
    const value = input[name];
    if (value === undefined || value === null || value === '') {
      check(optional, 400, 'Flag needs ' + name + '.');
      return '';
    }
    check(typeof value === 'string' && value.length <= max, 400, 'Flag ' + name + ' is invalid.');
    return value.trim();
  };
  const cardId = text('cardId', 80);
  check(idText.test(cardId), 400, 'Flag cardId is invalid.');
  const clientId = text('clientId', 32);
  check(deviceText.test(clientId), 400, 'Flag clientId is invalid.');
  const reason = text('reason', 20);
  check(flagReasons.includes(reason), 400, 'Flag reason is invalid.');
  const image = text('image', 200);
  check(imageText.test(image) && !image.split('/').some(part => part.startsWith('.')), 400, 'Flag image is invalid.');
  // Card text is public and only helps the reviewer read the flag. It is treated as untrusted data.
  return {
    cardId, clientId, reason, image,
    title: text('title', 160, true),
    description: text('description', 400, true),
    alt: text('alt', 240, true),
    note: text('note', 300, true)
  };
}

const noStore = {'cache-control': 'private, no-store'};

export async function flagRoute(request, env, readJSON, now = new Date()) {
  const url = new URL(request.url);
  if (request.method === 'POST') {
    check(request.headers.get('origin') === url.origin, 403, 'Use the Wonder Atlas site to flag a picture.');
    check(/^application\/json\b/i.test(request.headers.get('content-type') ?? ''), 415, 'Send JSON.');
    const flag = validateFlag(await readJSON(request, flagLimits.bodyBytes));
    const day = now.toISOString().slice(0, 10);
    // A full page of listed flags means the limit is reached, so each check reads one bounded page.
    const today = await env.BUCKET.list({prefix: 'flags/' + day + '/', limit: flagLimits.perDay});
    check(today.objects.length < flagLimits.perDay, 429, 'Too many flags today. Try again tomorrow.');
    const mine = await env.BUCKET.list({prefix: 'flags/' + day + '/' + flag.clientId + '--', limit: flagLimits.perDevicePerDay});
    check(mine.objects.length < flagLimits.perDevicePerDay, 429, 'Too many flags from this browser today.');
    const saved = await r2Store(env.BUCKET).put(flagKey(day, flag), JSON.stringify({...flag, receivedAt: now.toISOString()}), null);
    return Response.json({received: true, duplicate: !saved}, {status: saved ? 201 : 200, headers: noStore});
  }
  if (request.method === 'GET' || request.method === 'DELETE') {
    await agentWithScope(request, env, 'review');
    if (request.method === 'GET') {
      const cursor = url.searchParams.get('cursor') || undefined;
      const page = await env.BUCKET.list({prefix: 'flags/', limit: 25, cursor});
      const flags = (await Promise.all(page.objects.map(async object => {
        const record = await (await env.BUCKET.get(object.key))?.json();
        return record && {key: object.key, ...record};
      }))).filter(Boolean);
      return Response.json({flags, cursor: page.truncated ? page.cursor : null}, {headers: noStore});
    }
    const key = url.searchParams.get('key') ?? '';
    check(keyText.test(key), 400, 'Flag key is invalid.');
    await env.BUCKET.delete(key);
    return Response.json({deleted: key}, {headers: noStore});
  }
  throw new ContentError(405, 'Method not allowed.');
}
