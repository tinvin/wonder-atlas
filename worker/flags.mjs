// Reader reports ("flags") on any piece of content: a picture card, a story scene, a quiz question,
// a reading lesson or book page, an explorer stop, or a spoken title (kind `title`, named by its
// narration clip ID). A flag names the content by kind and stable ID and says what looked wrong. It is stored as one object in the private R2 bucket under flags/, a
// review queue for a maintainer, and never changes content by itself. Nothing is sent to GitHub.
//
// Public surface: POST /api/atlas-flags (same-origin, small, capped; uncapped and marked `owner`
// when sent with a `review` credential, as the content manager does). Reading and clearing flags
// needs a content-API agent credential with the `review` scope. Nothing about the sender is stored
// except a random per-browser ID the page generates; no IP address, user agent or account.
import {ContentError, check, sha256} from './content-store/catalog.mjs';
import {r2Store} from './content-store/r2.mjs';
import {agentWithScope} from './content-store/http.mjs';

export const flagKinds = ['card', 'story', 'quiz', 'lesson', 'book', 'scale', 'cutaway', 'title'];
export const flagReasons = ['wrong-picture', 'not-relevant', 'low-quality', 'wrong-fact', 'sounds-wrong', 'not-for-kids', 'other'];
export const flagLimits = {perDevicePerDay: 20, perDay: 250, bodyBytes: 6144};
const targetText = /^[A-Za-z0-9][A-Za-z0-9_.:-]{0,119}$/;
const deviceText = /^[a-f0-9]{32}$/;
const pathText = /^[A-Za-z0-9_][A-Za-z0-9_/.-]{0,199}$/;
const routeText = /^#[A-Za-z0-9_/.:-]{0,179}$/;
const keyText = /^flags\/\d{4}-\d{2}-\d{2}\/[a-f0-9]{32}--[a-z0-9][a-z0-9_-]{0,79}\.json$/;

// One object per browser, piece of content and day, so a repeat report is harmless.
export async function flagKey(day, flag) {
  const digest = await sha256(new TextEncoder().encode(flag.kind + '\n' + flag.target + '\n' + flag.position));
  return 'flags/' + day + '/' + flag.clientId + '--' + flag.kind + '-' + digest.slice(0, 16) + '.json';
}

export function validateFlag(input) {
  check(input && typeof input === 'object' && !Array.isArray(input), 400, 'Flag must be an object.');
  // Pages from before reports covered all content sent only picture-card fields.
  if (input.kind === undefined && input.cardId !== undefined) {
    const {cardId, description, ...rest} = input;
    input = {...rest, kind: 'card', target: cardId, text: description};
  }
  const text = (name, max, optional = false) => {
    const value = input[name];
    if (value === undefined || value === null || value === '') {
      check(optional, 400, 'Flag needs ' + name + '.');
      return '';
    }
    check(typeof value === 'string' && value.length <= max, 400, 'Flag ' + name + ' is invalid.');
    return value.trim();
  };
  const path = name => {
    const value = text(name, 200, true);
    check(!value || (pathText.test(value) && !value.split('/').some(part => part.startsWith('.'))), 400, 'Flag ' + name + ' is invalid.');
    return value;
  };
  const kind = text('kind', 20);
  check(flagKinds.includes(kind), 400, 'Flag kind is invalid.');
  const target = text('target', 120);
  check(targetText.test(target), 400, 'Flag target is invalid.');
  const clientId = text('clientId', 32);
  check(deviceText.test(clientId), 400, 'Flag clientId is invalid.');
  const reason = text('reason', 20);
  check(flagReasons.includes(reason), 400, 'Flag reason is invalid.');
  const route = text('route', 180, true);
  check(!route || routeText.test(route), 400, 'Flag route is invalid.');
  // The content's own text is public and only helps the reviewer read the flag. It is untrusted data.
  return {
    kind, target, position: text('position', 40, true), clientId, reason,
    image: path('image'), audio: path('audio'), route,
    title: text('title', 160, true),
    text: text('text', 1200, true),
    alt: text('alt', 240, true),
    note: text('note', 300, true)
  };
}

const noStore = {'cache-control': 'private, no-store'};

export async function flagRoute(request, env, readJSON, now = new Date()) {
  const url = new URL(request.url);
  if (request.method === 'POST') {
    check(request.headers.get('origin') === url.origin, 403, 'Use the Wonder Atlas site to report a problem.');
    check(/^application\/json\b/i.test(request.headers.get('content-type') ?? ''), 415, 'Send JSON.');
    // The content manager sends flags with an editor credential: those are the owner's own
    // instructions, so they skip the reader limits and are marked for the content agent.
    const owner = request.headers.has('authorization') ? await agentWithScope(request, env, 'review') : null;
    const flag = validateFlag(await readJSON(request, flagLimits.bodyBytes));
    const day = now.toISOString().slice(0, 10);
    if (!owner) {
      // A full page of listed flags means the limit is reached, so each check reads one bounded page.
      const today = await env.BUCKET.list({prefix: 'flags/' + day + '/', limit: flagLimits.perDay});
      check(today.objects.length < flagLimits.perDay, 429, 'Too many reports today. Try again tomorrow.');
      const mine = await env.BUCKET.list({prefix: 'flags/' + day + '/' + flag.clientId + '--', limit: flagLimits.perDevicePerDay});
      check(mine.objects.length < flagLimits.perDevicePerDay, 429, 'Too many reports from this browser today.');
    }
    const record = {version: 2, ...flag, ...(owner ? {owner: true} : {}), receivedAt: now.toISOString()};
    const saved = await r2Store(env.BUCKET).put(await flagKey(day, flag), JSON.stringify(record), null);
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
