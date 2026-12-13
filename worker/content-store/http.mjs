import {roadmapOperation} from './roadmap.mjs';
import {Catalog, ContentError, check, digestPattern, idPattern, sha256} from './catalog.mjs';
import {r2Store} from './r2.mjs';
import {BrowserProjection} from './browser.mjs';
import {adoptLegacy} from './adopt.mjs';
import {listRemoved, removeContent} from './cms.mjs';
import {publisherStatus, publisherSource, publisherList, enqueuePublisher, publisherCancel} from './publisher-queue.mjs';

import {serviceFailure, serviceStatus} from '../diagnostics.mjs';

const prefix = '/api/atlas-content/';
const json = (data, status = 200, headers = {}) => Response.json(data, {
  status, headers: {'cache-control': 'private, no-store', 'x-content-type-options': 'nosniff', ...headers}
});
const encoder = new TextEncoder();

async function bytes(request, limit) {
  check(request.body, 400, 'Request body required.');
  const reader = request.body.getReader();
  const chunks = [];
  let size = 0;
  try {
    for (;;) {
      const part = await reader.read();
      if (part.done) break;
      size += part.value.byteLength;
      check(size <= limit, 413, 'Request body too large.');
      chunks.push(part.value);
    }
  } finally {
    await reader.cancel().catch(() => {});
  }
  const output = new Uint8Array(size);
  let offset = 0;
  for (const chunk of chunks) {
    output.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return output;
}

async function body(request) {
  return JSON.parse(new TextDecoder().decode(await bytes(request, 512 * 1024)));
}

const sessionPrefix = 'credentials/owner-sessions/';
const allScopes = ['read','upload','write','review','preview','maintain'];

export async function mintAgentAccess(env) {
  const token = btoa(String.fromCharCode(...crypto.getRandomValues(new Uint8Array(32))))
    .replaceAll('+','-').replaceAll('/','_').replace(/=+$/,'');
  const expires = Date.now() + 24 * 60 * 60 * 1000;
  const hash = await sha256(encoder.encode(token));
  const saved = await r2Store(env.BUCKET).put(sessionPrefix + hash, JSON.stringify({expires}), null);
  check(saved, 503, 'Unable to issue an agent credential.');
  return {token, expires, scopes:allScopes};
}

async function agent(request, env) {
  const match = /^Bearer ([A-Za-z0-9_-]{43})$/.exec(request.headers.get('authorization') ?? '');
  check(match, 401, 'Agent credential required.');
  const hash = await sha256(encoder.encode(match[1]));
  const publisher = env.ATLAS_CONTENT_PUBLISHER && JSON.parse(env.ATLAS_CONTENT_PUBLISHER);
  const fullAccess = env.ATLAS_FULL_AGENT_ACCESS === '1';
  if (publisher?.hash === hash && Date.now() < publisher.expires) {
    return {id:'content-publisher',scopes:fullAccess ? allScopes : allScopes.slice(0,-1)};
  }
  const external = env.ATLAS_CONTENT_EXTERNAL_AGENT && JSON.parse(env.ATLAS_CONTENT_EXTERNAL_AGENT);
  const credentials = JSON.parse(env.ATLAS_CONTENT_AGENT_HASHES || '{}');
  const credential = external?.hash === hash ? external
    : Object.hasOwn(credentials, hash) ? credentials[hash] : null;
  if (credential && idPattern.test(credential.id) && Array.isArray(credential.scopes)) {
    return fullAccess ? {...credential, scopes:allScopes} : credential;
  }
  if (fullAccess) {
    const stored = await r2Store(env.BUCKET).get(sessionPrefix + hash);
    const session = stored && await stored.json();
    if (session && Date.now() < session.expires) return {id:'owner-session',scopes:allScopes};
  }
  throw new ContentError(401, 'Agent credential required.');
}

function allow(credential, scope) {
  check(credential.scopes.includes(scope), 403, 'Agent lacks the ' + scope + ' scope.');
}

// For routes outside the content API that reuse its agent credentials.
export async function agentWithScope(request, env, scope) {
  const credential = await agent(request, env);
  allow(credential, scope);
  return credential;
}

function expectedVersion(request) {
  const match = /^"([a-f0-9]{64})"$/.exec(request.headers.get('if-match') ?? '');
  if (match && !request.headers.has('if-none-match')) return match[1];
  if (!request.headers.has('if-match') && request.headers.get('if-none-match') === '*') return null;
  throw new ContentError(428, 'Use If-Match with the record ETag or If-None-Match: * to create.');
}

function result(entry) {
  return json(entry, 200, {etag: '"' + entry.hash + '"'});
}

async function sendMedia(catalog, request, id, version, hash) {
  const {reference} = await catalog.media(id, version, hash);
  const etag = '"' + hash + '"';
  let start = 0, end = reference.bytes - 1, partial = false;
  const rangeHeader = request.headers.get('range');
  const ifRange = request.headers.get('if-range');
  if (rangeHeader && (!ifRange || ifRange === etag)) {
    const match = /^bytes=(\d*)-(\d*)$/.exec(rangeHeader);
    if (!match || (!match[1] && !match[2]) || (!match[1] && Number(match[2]) === 0)) {
      return new Response(null, {status: 416, headers: {'content-range': 'bytes */' + reference.bytes}});
    }
    start = match[1] ? Number(match[1]) : Math.max(0, reference.bytes - Number(match[2]));
    if (match[1] && match[2]) end = Math.min(end, Number(match[2]));
    if (!Number.isSafeInteger(start) || start > end) {
      return new Response(null, {status: 416, headers: {'content-range': 'bytes */' + reference.bytes}});
    }
    partial = true;
  }
  const headers = {
    'cache-control': 'private, no-store',
    'content-type': reference.type === 'image/svg+xml' ? 'application/octet-stream' : reference.type,
    'content-security-policy': "default-src 'none'; sandbox",
    'x-content-type-options': 'nosniff',
    'content-length': String(end - start + 1),
    'accept-ranges': 'bytes',
    etag
  };
  if (partial) headers['content-range'] = 'bytes ' + start + '-' + end + '/' + reference.bytes;
  const object = request.method === 'HEAD' ? null
    : await catalog.openBlob(hash, partial ? {offset: start, length: end - start + 1} : undefined);
  check(request.method === 'HEAD' || object?.body, 503, 'Media unavailable.');
  return new Response(object?.body ?? null, {status: partial ? 206 : 200, headers});
}

export async function contentApi(request, env, readShell, trustedAgent, queueActions) {
  try {
    const url = new URL(request.url);
    const segments = url.pathname.slice(prefix.length).split('/');
    const [resource, id, action, hash] = segments;
    const method = request.method;
    const credential = trustedAgent ?? await agent(request, env);
    const storage = r2Store(env.BUCKET);
    const catalog = new Catalog(storage);
    const verify = async (files, legacySource) => {
      const [html, source] = await Promise.all([readShell('/',legacySource), readShell('/sw.js',legacySource)]);
      check(html.ok && source.ok, 503, 'Current browser shell unavailable.');
      new BrowserProjection(storage,catalog).verifyShell(await html.text(),await source.text(),files);
    };
    if (resource === 'diagnostics' && segments.length === 1 && method === 'GET') {
      allow(credential, 'read');
      return json({...await serviceStatus(env), scopes: allScopes.filter(scope => credential.scopes.includes(scope))});
    }
    if (resource === 'roadmap' && segments.length <= 2 &&
      (method === 'GET' && !id || method === 'POST' && id)) {
      const limit = id==='seed' ? 6*1024*1024 : 512*1024;
      const data = method==='POST' ? JSON.parse(new TextDecoder().decode(await bytes(request,limit))) : undefined;
      return json(await roadmapOperation(storage,credential,id ?? 'list',data));
    }
    if (resource === 'publish-queue' && method === 'GET') {
      allow(credential,'read');
      if (segments.length === 1) {
        const state=url.searchParams.get('state') ?? 'pending';
        const limit=Number(url.searchParams.get('limit') ?? 10);
        const cursor=url.searchParams.get('cursor') ?? undefined;
        const page=await publisherList(env.BUCKET,{state,limit,cursor});
        return json({state,items:await Promise.all(page.ids.map(id=>publisherStatus(storage,id))),nextCursor:page.nextCursor});
      }
      if (segments.length === 2) return json(queueActions ? await queueActions.status(id) : await publisherStatus(storage,id));
      if (segments.length === 3 && action==='source') return json(await publisherSource(storage,id));
    }
    if (resource === 'publish-queue' && method === 'POST' && segments.length===3 && action==='cancel') {
      allow(credential,'maintain');
      return json(await publisherCancel(storage,id,(await body(request))?.reason,credential.id));
    }
    if (resource === 'publish-queue' && method === 'POST') {
      allow(credential,'write');
      allow(credential,'review');
      if (segments.length === 1) return json(await enqueuePublisher(storage,await bytes(request,512*1024)),202);
      if (segments.length === 3 && action==='retry' && queueActions) return json(await queueActions.retry(id));
    }
    if (resource === 'browser-baseline' && segments.length === 1 && method === 'POST') {
      allow(credential, 'maintain');
      allow(credential, 'review');
      check(env.ATLAS_OWNER_BROWSER === '1', 409, 'Owner browser mode is disabled.');
      const input = await body(request);
      return json(await new BrowserProjection(storage,catalog).stageLegacy(input?.source,credential.id,verify),201);
    }
    if (resource === 'adopt-legacy' && segments.length === 1 && method === 'POST') {
      allow(credential, 'maintain');
      return json(await adoptLegacy(env.BUCKET, catalog, await body(request), credential.id));
    }
    if (resource === 'browser-release' && segments.length === 1) {
      const browser = new BrowserProjection(storage, catalog);
      if (method === 'GET') {
        allow(credential, 'read');
        return json(await browser.status());
      }
      if (method === 'POST') {
        allow(credential, 'review');
        const input = await body(request);
        check(input && (input.expected === null ||
          typeof input.expected === 'string' && digestPattern.test(input.expected)), 422, 'Expected release ID required.');
        if (input.pause === true) {
          allow(credential,'maintain');
          return json(await browser.pause(input.expected,credential.id));
        }
        check(input.promote !== true || env.ATLAS_BROWSER_CATALOG === '1', 409, 'Browser cutover is disabled.');
        check(input.audience !== 'owner' || env.ATLAS_OWNER_BROWSER === '1', 409, 'Owner browser mode is disabled.');
        return json(await browser.publish(input.expected, input.changes, credential.id, input.promote, verify,
          input.audience), 201);
      }
    }
    if (resource === 'browser-preview' && segments.length === 1 && method === 'GET') {
      if (!credential.scopes.includes('preview')) allow(credential, 'maintain');
      const path = url.searchParams.get('path');
      check(path && path.startsWith('/') && !path.startsWith('//'), 400, 'Preview path required.');
      const target = new URL(path, url);
      check(target.origin === url.origin, 400, 'Preview must be same-origin.');
      const browser = new BrowserProjection(storage, catalog);
      const projected = await browser.fetch(new Request(target, {headers: request.headers}),
        target.pathname, legacySource => readShell(target.pathname,legacySource), true, true);
      check(projected, 404, 'Browser projection path not found.');
      const headers = new Headers(projected.headers);
      headers.set('cache-control', 'private, no-store');
      headers.set('content-security-policy', "default-src 'none'; sandbox");
      return new Response(projected.body, {status: projected.status, headers});
    }
    if (resource === 'blobs' && segments.length === 2 && digestPattern.test(id) && method === 'PUT') {
      allow(credential, 'upload');
      const data = await bytes(request, 16 * 1024 * 1024);
      check(data.length, 422, 'Empty media is unsupported.');
      return json(await catalog.upload(id, data));
    }
    if (resource === 'records' && segments.length === 1 && method === 'GET') {
      allow(credential, 'read');
      const {state} = await catalog.head();
      return json({records: state.records});
    }
    if (resource === 'records' && idPattern.test(id ?? '')) {
      if (id.startsWith('adopt-') && method !== 'GET' && method !== 'HEAD') allow(credential, 'maintain');
      const version = url.searchParams.get('version');
      check(version === null || digestPattern.test(version), 400, 'Invalid record version.');
      if (segments.length === 4 && action === 'media' && digestPattern.test(hash) &&
          (method === 'GET' || method === 'HEAD')) {
        allow(credential, 'read');
        return await sendMedia(catalog, request, id, version, hash);
      }
      if (segments.length === 2 && method === 'GET') {
        allow(credential, 'read');
        return result(await catalog.record(id, version));
      }
      if (segments.length === 2 && method === 'PUT') {
        allow(credential, 'write');
        const document = await body(request);
        if (document?.visibility === 'public') allow(credential, 'review');
        return result(await catalog.mutate(id, expectedVersion(request), credential.id, {document}));
      }
      if (segments.length === 2 && method === 'DELETE') {
        allow(credential, 'write');
        return result(await catalog.mutate(id, expectedVersion(request), credential.id, {delete: true}));
      }
      if (segments.length === 3 && action === 'rollback' && method === 'POST') {
        allow(credential, 'review');
        const input = await body(request);
        check(typeof input?.version === 'string' && digestPattern.test(input.version), 400, 'Invalid rollback version.');
        return result(await catalog.mutate(id, expectedVersion(request), credential.id, {rollback: input.version}));
      }
    }
    if (resource === 'cms' && segments.length === 2 && id === 'remove' && method === 'POST') {
      allow(credential, 'write');
      allow(credential, 'review');
      return json(await removeContent(storage, catalog, await body(request), credential.id, verify));
    }
    if (resource === 'cms' && segments.length === 2 && id === 'removed' && method === 'GET') {
      allow(credential, 'read');
      return json({removals: await listRemoved(storage)});
    }
    if (resource === 'stats' && segments.length === 1 && method === 'GET') {
      allow(credential, 'maintain');
      return json(await catalog.stats());
    }
    if (resource === 'backups') {
      allow(credential, 'maintain');
      if (segments.length === 1 && method === 'POST') return json(await catalog.backup(credential.id), 201);
      if (segments.length === 1 && method === 'GET') return json((await catalog.head()).state.backups);
      if (segments.length === 2 && /^[0-9a-f-]{36}$/.test(id) && method === 'GET') {
        return json(await catalog.snapshot(id));
      }
    }
    if (resource === 'gc' && segments.length === 1 && (method === 'GET' || method === 'POST')) {
      allow(credential, 'maintain');
      if (method === 'POST') check((await body(request))?.confirm === 'delete-unreachable', 400, 'Confirm collection.');
      return json(await catalog.collect({apply: method === 'POST'}));
    }
    return json({error: 'Unknown content route.'}, 404);
  } catch (error) {
    if (error instanceof ContentError) {
      if (error.status === 503) return serviceFailure(request, error.message, 'storage_read_failed');
      return json({error: error.message}, error.status);
    }
    if (error instanceof SyntaxError) return json({error: 'Invalid JSON.'}, 400);
    return serviceFailure(request, 'Content storage unavailable.', 'content_operation_failed');
  }
}
