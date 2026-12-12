import {check, idPattern, sha256} from './catalog.mjs';
import {stampTime} from './release-time.mjs';

export const maxBrowserChanges = 96;

const pointer = 'browser/v1/active.json';
const releases = 'browser/v1/releases/';
const catalogScripts = new Set([
  '/images.js', '/expansion-photos.js', '/expansion.js', '/astro-data.js', '/atlas-volume2.js',
  '/atlas-volume2-art.js', '/immune-data.js', '/immune-art.js', '/astro-photos.js', '/quiz-art.js',
  '/galaxy-map.js', '/atlas-content.js', '/quiz-bank.js', '/quiz-data.js', '/quiz-volume2.js', '/immune-quiz.js',
  '/stories-data.js', '/reading-data.js', '/core-data.js', '/scale-data.js', '/cutaway-data.js', '/voyage-data.js'
]);
// Optional feature data may be absent during a rollback or first publication.
// Keep the rest of the application and its offline cache working in that case.
const optionalScripts = new Set(['/quiz-bank.js', '/scale-data.js', '/cutaway-data.js', '/how-it-works-data.js', '/voyage-data.js']);
const suffixes = new Map([
  ['webp', 'image/webp'], ['avif', 'image/avif'], ['jpg', 'image/jpeg'], ['jpeg', 'image/jpeg'],
  ['png', 'image/png'], ['gif', 'image/gif'], ['mp3', 'audio/mpeg'], ['m4a', 'audio/mp4'],
  ['ogg', 'audio/ogg'], ['mp4', 'video/mp4'], ['json', 'application/json']
]);
const mediaPath = /^\/(?:media|audio)\/(?:[A-Za-z0-9_-]+\/)*[A-Za-z0-9_-]+\.[a-z0-9]+$/;
const hashPattern = /^[a-f0-9]{64}$/;
const encoder = new TextEncoder();
const cachedReleases = new Map();

function mediaType(path) {
  return mediaPath.test(path) ? suffixes.get(path.split('.').at(-1)) : undefined;
}

const catalogScript = path => catalogScripts.has(path) || /^\/[A-Za-z0-9_-]+-data\.js$/.test(path);

export function contentPath(path) {
  return typeof path === 'string' && (catalogScript(path) || mediaType(path));
}

function contentTag(reference) {
  return '"' + reference.hash + '"';
}

function response(body, headers, status = 200) {
  return new Response(body, {status, headers: {'cache-control': 'no-cache',
    'x-content-type-options': 'nosniff', ...headers}});
}

function versionURL(path, files, manifestHash) {
  const pathname = path.split('?')[0];
  const version = pathname === '/offline-manifest.json' ? manifestHash : files[pathname]?.hash;
  return version ? pathname + '?v=' + version.slice(0, 12) : path;
}

export class BrowserProjection {
  constructor(storage, catalog) {
    this.storage = storage;
    this.catalog = catalog;
  }

  async active() {
    const object = await this.storage.get(pointer);
    if (!object) return null;
    const {id} = await object.json();
    check(hashPattern.test(id), 503, 'Invalid browser release pointer.');
    let release = cachedReleases.get(id);
    if (!release) {
      const saved = await this.storage.get(releases + id);
      check(saved, 503, 'Browser release manifest is unavailable.');
      const publication = await saved.json();
      const manifest = JSON.stringify({version: 1, files: Object.entries(publication.files)
        .filter(([name]) => mediaType(name))
        .map(([name, file]) => [name, file.bytes, file.offlineHash ?? file.hash.slice(0, 12)])});
      release = {publication, manifest, manifestHash: await sha256(encoder.encode(manifest))};
      if (cachedReleases.size >= 2) cachedReleases.delete(cachedReleases.keys().next().value);
      cachedReleases.set(id, release);
    }
    return {version: object.version, manifest: release.manifest, manifestHash: release.manifestHash,
      ...release.publication};
  }

  async publish(expected, changes, actor, promote, verify, requestedAudience) {
    check(Array.isArray(changes) && changes.length <= maxBrowserChanges, 422,
      'Supply up to ' + maxBrowserChanges + ' changes.');
    check(changes.length || promote, 422, 'At least one content change required.');
    const active = await this.active();
    check((active?.id ?? null) === expected, 412, 'Browser release changed.');
    const audience = requestedAudience ?? active?.audience ?? 'public';
    check(['public','owner'].includes(audience) && (!active || audience === (active.audience ?? 'public')),
      422, 'A browser release cannot change its audience.');
    const files = {...active?.files};
    const changed = new Set();
    const {state} = await this.catalog.head();
    for (const entry of changes) {
      check(entry && contentPath(entry.path) && !changed.has(entry.path), 422, 'Invalid or repeated browser path.');
      changed.add(entry.path);
      if (entry.record === null) {
        delete files[entry.path];
        continue;
      }
      check(typeof entry.record === 'string' && idPattern.test(entry.record), 422, 'Record ID required.');
      const asset = await this.catalog.find(entry.record, null, state);
      const document = asset?.revision.document;
      check(!entry.revision || entry.revision === asset?.hash, 412, 'Browser asset changed during staging.');
      const publicAsset = document?.kind === 'asset' && document.visibility === 'public';
      const adopted = document?.kind === 'legacy' && /^legacy-release:[a-f0-9]{40}$/.test(document.provenance.source) &&
        entry.record === 'adopt-' + await sha256(encoder.encode(document.provenance.source + entry.path));
      const ownerAsset = audience === 'owner' && document?.visibility === 'restricted' &&
        (document.kind === 'asset' || adopted);
      check((publicAsset || ownerAsset) && document.data?.path === entry.path && document.media.length === 1,
        422, 'Browser asset does not meet this audience’s publication requirements.');
      const [item] = document.media;
      const type = mediaType(entry.path) ?? 'text/plain';
      check(item.type === type || ownerAsset && item.type === 'application/octet-stream',
        422, 'Wrong browser asset type.');
      files[entry.path] = {...item, type, record: entry.record, revision: asset.hash};
    }
    const enabled = active?.enabled || promote === true;
    if (enabled) check(files['/atlas-content.js'] && files['/stories-data.js'], 422, 'Required browser data missing.');
    if (enabled && verify) await verify(files,active?.legacySource);
    return this.save(active, {files, actor, enabled, audience, legacySource:active?.legacySource});
  }

  async save(active, properties) {
    const previous = active ? Date.parse(active.publishedAt) : 0;
    const publishedAt = new Date(Math.max(Date.now(), previous + 1)).toISOString();
    const release = {...properties,publishedAt,parent:active?.id ?? null};
    const body = JSON.stringify(release);
    const id = await sha256(encoder.encode(body));
    const publication = {id, ...release};
    await this.storage.put(releases + id, JSON.stringify(publication), null);
    check(await this.storage.put(pointer, JSON.stringify({id}), active?.version ?? null),
      409, 'Another browser publication won. Retry with its version.');
    return {id, enabled:release.enabled, audience:release.audience, publishedAt,
      paths:Object.keys(release.files).length};
  }

  async stageLegacy(source, actor, verify) {
    const active = await this.active();
    check(!active, 412, 'A browser release is already staged.');
    const object = await this.storage.get('release/active.json');
    check(object, 503, 'No legacy release exists.');
    const release = await object.json();
    check(typeof source === 'string' && source === release.source, 412, 'Pin the current legacy release source.');
    const open = async file => {
      check(file && hashPattern.test(file.shard) && Number.isSafeInteger(file.offset) && file.offset >= 0 &&
        Number.isSafeInteger(file.length) && file.length > 0, 422, 'Invalid legacy file locator.');
      const object = await this.storage.get('release/shards/' + file.shard, {offset:file.offset,length:file.length});
      check(object?.body, 503, 'Legacy shard is unavailable.');
      return object.body;
    };
    const list = await new Response(await open(release.files['/offline-manifest.json'])).json();
    check(list.version === 1 && Array.isArray(list.files), 422, 'Invalid offline inventory.');
    const offline = new Map(list.files.map(([path, bytes, hash]) => [path,{bytes,hash}]));
    const files = {};
    for (const [path, file] of Object.entries(release.files)) {
      if (!contentPath(path)) continue;
      check(hashPattern.test(file.shard) && Number.isSafeInteger(file.offset) && file.offset >= 0 &&
        Number.isSafeInteger(file.length) && file.length > 0, 422, 'Invalid legacy file locator.');
      const asset = offline.get(path);
      const type = mediaType(path) ?? 'text/plain';
      if (type !== 'text/plain') {
        check(asset?.bytes === file.length && /^[a-f0-9]{12}$/.test(asset.hash),
          422, 'Offline asset differs from release: ' + path);
      }
      const hash = type === 'text/plain'
        ? await sha256(await new Response(await open(file)).arrayBuffer())
        : file.shard;
      files[path] = {hash, bytes:file.length, type, shard:file.shard, offset:file.offset,
        ...(asset ? {offlineHash:asset.hash} : {})};
    }
    check([...offline.keys()].every(path => files[path]), 422, 'Legacy release is missing offline media.');
    await this.storage.put('release/browser-base/' + source + '.json',JSON.stringify(release),null);
    await verify(files,source);
    return this.save(active,{files,actor,enabled:false,audience:'owner',legacySource:source});
  }

  async status() {
    const active = await this.active();
    return active ? {id: active.id, publishedAt: active.publishedAt,
      enabled: active.enabled, audience: active.audience ?? 'public', paths: Object.keys(active.files).length,
      maxChanges: maxBrowserChanges} : null;
  }

  async pause(expected,actor) {
    const active = await this.active();
    check(active && active.id === expected, 412, 'Browser release changed.');
    if (!active.enabled) return this.status();
    return this.save(active,{files:active.files,actor,enabled:false,audience:active.audience,
      legacySource:active.legacySource});
  }

  verifyShell(html, source, files) {
    const shell = /var ATLAS_SHELL = (\[[\s\S]*?\]);/.exec(source);
    check(shell && /var ATLAS_BUILD = "[^"]+";/.test(source) && /var ATLAS_MANIFEST = "[^"]+";/.test(source)
      && /<time id="site-build" datetime="[^"]+"/.test(html), 422, 'Browser shell templates are incompatible.');
    const required = new Set(JSON.parse(shell[1]).map(route => route.split('?')[0]).filter(contentPath));
    for (const match of html.matchAll(/<script src="(\/?[^"\s]+)"/g)) {
      const route = '/' + match[1].replace(/^\//, '').split('?')[0];
      if (catalogScript(route)) required.add(route);
    }
    for (const route of required) check(files[route] || optionalScripts.has(route), 422, 'Browser release lacks ' + route);
  }

  async fetch(request, path, legacy, owner = false, preview = false) {
    const special = ['/', '/index.html', '/sw.js', '/offline-manifest.json'].includes(path);
    const projected = special || contentPath(path) || /^\/(?:media|audio)\//.test(path);
    if (path.startsWith('/api/') || path === '/mcp') return null;
    const active = await this.active();
    if (!active || !active.enabled && !preview) return null;
    if (active.audience === 'owner' && !owner) return response(null, {'cache-control':'private, no-store'}, 403);
    if (!projected) {
      if (!active.legacySource) return null;
      const raw = await legacy(active.legacySource);
      const headers = new Headers(raw.headers);
      headers.set('cache-control','private, no-cache');
      return new Response(raw.body,{status:raw.status,headers});
    }
    const {files, manifest, manifestHash} = active;
    const head = request.method === 'HEAD';
    if (!special) {
      const reference = files[path];
      if (!reference) return response(null, {}, 404);
      return this.serveAsset(request, reference, catalogScript(path), active.audience === 'owner');
    }
    if (path === '/offline-manifest.json') {
      const requested = new URL(request.url).searchParams.get('v');
      if (requested && requested !== manifestHash.slice(0, 12)) return response(null, {}, 409);
      return response(head ? null : manifest, {'content-type': 'application/json',
        ...(active.audience === 'owner' ? {'cache-control':'private, no-cache'} : {})});
    }
    const original = await legacy(active.legacySource);
    if (!original.ok) return original;
    const source = await original.text();
    if (path === '/sw.js') {
      const shell = /var ATLAS_SHELL = (\[[\s\S]*?\]);/.exec(source);
      const stamp = /var ATLAS_BUILD = "([^"]+)";/.exec(source);
      check(shell && stamp && /var ATLAS_MANIFEST = "[^"]+";/.test(source), 503,
        'Service worker shell template is incompatible.');
      const routes = JSON.parse(shell[1]).filter(route => {
        const path=route.split('?')[0];
        return !optionalScripts.has(path) || Boolean(files[path]);
      }).map(route => versionURL(route, files, manifestHash));
      check(routes.every(route => {
        const path = route.split('?')[0];
        return path === '/offline-manifest.json' || !contentPath(path) || Boolean(files[path]);
      }), 503, 'Published catalog is missing an offline shell asset.');
      if (files['/reading-data.js'] && !routes.some(route => route.split('?')[0] === '/reading-data.js')) {
        routes.push(versionURL('/reading-data.js', files, manifestHash));
      }
      const advanced = source
        .replace(stamp[0], 'var ATLAS_BUILD = ' + JSON.stringify(this.stamp(stamp[1], active.publishedAt)) + ';')
        .replace(/var ATLAS_MANIFEST = "[^"]+";/, 'var ATLAS_MANIFEST = ' +
          JSON.stringify(versionURL('/offline-manifest.json', files, manifestHash)) + ';')
        .replace(shell[0], 'var ATLAS_SHELL = ' + JSON.stringify(routes) + ';');
      return response(head ? null : advanced, {'content-type': 'text/javascript; charset=utf-8',
        ...(active.audience === 'owner' ? {'cache-control':'private, no-cache'} : {})});
    }
    const stamp = /(<time id="site-build" datetime=")([^"]+)(")/.exec(source);
    check(stamp, 503, 'Browser shell build marker is unavailable.');
    const code = stamp[2];
    const html = stampTime(stampTime(stampTime(source, 'site-build',
      this.stamp(code, active.publishedAt), 'Build '), 'site-code', code, 'Code: '),
      'site-content', active.publishedAt, 'Content: ')
      .replace(/<script src="(\/?[^"\s]+)"><\/script>/g, (match, route) => {
        const path='/'+route.replace(/^\//,'').split('?')[0];
        return optionalScripts.has(path) && !files[path] ? '' : match;
      })
      .replace(/(<script src=")(\/?[^"\s]+)(")/g, (match, before, route, after) => {
        const path = '/' + route.replace(/^\//, '');
        check(!catalogScript(path.split('?')[0]) || Boolean(files[path.split('?')[0]]),
          503, 'Published catalog is missing a browser script.');
        const updated = versionURL(path, files, manifestHash);
        return updated === path ? match : before + updated + after;
      });
    return response(head ? null : html, {'content-type': 'text/html; charset=utf-8',
      ...(active.audience === 'owner' ? {'cache-control':'private, no-cache'} : {})});
  }

  stamp(app, content) {
    return Date.parse(app) > Date.parse(content) ? app : content;
  }

  async serveAsset(request, file, script, privateRelease) {
    const etag = file.shard && !script ? '"' + file.hash + '-' + file.offset + '-' + file.bytes + '"' : contentTag(file);
    const requested = new URL(request.url).searchParams.get('v');
    if (script && requested && requested !== file.hash.slice(0, 12)) return response(null, {}, 409);
    if (request.headers.get('if-none-match') === etag) {
      return response(null, {etag,...(privateRelease ? {'cache-control':'private, no-cache'} : {})}, 304);
    }
    const {bytes, hash, type} = file;
    check(hashPattern.test(hash), 503, 'Browser asset unavailable.');
    const rangeHeader = request.headers.get('range');
    const ifRange = request.headers.get('if-range');
    const range = !ifRange || ifRange === etag ? rangeHeader : null;
    let start = 0, end = bytes - 1;
    if (range) {
      const bounds = /^bytes=(\d*)-(\d*)$/.exec(range);
      if (!bounds || (!bounds[1] && !bounds[2])) return response(null, {'content-range': 'bytes */' + bytes}, 416);
      start = bounds[1] ? Number(bounds[1]) : Math.max(0, bytes - Number(bounds[2]));
      if (bounds[1] && bounds[2]) end = Math.min(end, Number(bounds[2]));
      if (!Number.isSafeInteger(start) || start > end) return response(null, {'content-range': 'bytes */' + bytes}, 416);
    }
    const length = end - start + 1;
    const headers = {'content-type': script ? 'text/javascript; charset=utf-8' : type, etag,
      'accept-ranges': 'bytes', 'content-length': String(length)};
    if (privateRelease) headers['cache-control'] = 'private, no-cache';
    if (range) headers['content-range'] = 'bytes ' + start + '-' + end + '/' + bytes;
    const head = request.method === 'HEAD';
    const object = head ? null : file.shard
      ? await this.storage.get('release/shards/' + file.shard, {offset:file.offset+start,length})
      : await this.catalog.openBlob(hash, range ? {offset: start, length} : undefined);
    check(head || object?.body, 503, 'Browser asset unavailable.');
    return response(object?.body ?? null, headers, range ? 206 : 200);
  }
}
