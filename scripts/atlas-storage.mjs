import {createHash, randomUUID} from 'node:crypto';
import {mkdir, readFile, realpath, rename, stat, writeFile} from 'node:fs/promises';
import {resolve, dirname, extname, sep} from 'node:path';
import {fileURLToPath} from 'node:url';
import {requestReference} from './publish-diagnostics.mjs';
import {workerRevision} from './worker-revision.mjs';
import {BrowserProjection, contentPath, maxBrowserChanges} from '../worker/content-store/browser.mjs';

const digest = bytes => createHash('sha256').update(bytes).digest('hex');
const types = {
  '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.webp': 'image/webp',
  '.avif': 'image/avif', '.gif': 'image/gif', '.svg': 'image/svg+xml', '.mp3': 'audio/mpeg',
  '.m4a': 'audio/mp4', '.ogg': 'audio/ogg', '.mp4': 'video/mp4', '.json': 'application/json',
  '.js': 'text/plain', '.txt': 'text/plain'
};

async function auditBrowser(directory) {
  const [html, worker, raw] = await Promise.all(['index.html', 'sw.js', 'offline-manifest.json']
    .map(name => readFile(resolve(directory, name), 'utf8')));
  const shell = /var ATLAS_SHELL = (\[[\s\S]*?\]);/.exec(worker);
  if (!shell) throw new Error('Cannot find service worker shell paths.');
  const routes = new Set(JSON.parse(shell[1]).map(route => route.split('?')[0]).filter(contentPath));
  for (const match of html.matchAll(/<script src="(\/?[^"\s]+)"/g)) {
    const path = '/' + match[1].replace(/^\//, '').split('?')[0];
    if (contentPath(path)) routes.add(path);
  }
  const manifest = JSON.parse(raw);
  if (manifest.version !== 1 || !Array.isArray(manifest.files)) throw new Error('Unknown offline inventory.');
  const media = new Set();
  let mediaBytes = 0;
  for (const [path, bytes, hashPrefix] of manifest.files) {
    if (!contentPath(path) || media.has(path) || !Number.isSafeInteger(bytes) || bytes < 1 ||
        !/^[a-f0-9]{12}$/.test(hashPrefix)) throw new Error('Invalid offline asset ' + path);
    media.add(path);
    mediaBytes += bytes;
  }
  return {browserScripts: [...routes].sort(), mediaFiles: media.size, mediaBytes};
}

async function verifyShell(request, directory, coreDataFile) {
  const before = await (await request('browser-release')).json();
  if (!before?.enabled) throw new Error('An active browser release is required.');
  const [html, worker, raw] = await Promise.all(['index.html', 'sw.js', 'offline-manifest.json'].map(async name => {
    if (name === 'offline-manifest.json') {
      return (await request('browser-preview?path=%2Foffline-manifest.json')).text();
    }
    return readFile(resolve(directory, name), 'utf8');
  }));
  const shell = /var ATLAS_SHELL = (\[[\s\S]*?\]);/.exec(worker);
  if (!shell) throw new Error('The offline app shell inventory is missing.');
  const paths = new Set(JSON.parse(shell[1]).map(route => route.split('?')[0]).filter(contentPath));
  for (const match of html.matchAll(/<script src="(\/?[^"\s]+)"/g)) {
    const path = '/' + match[1].replace(/^\//, '').split('?')[0];
    if (contentPath(path)) paths.add(path);
  }
  if (!paths.has('/core-data.js')) throw new Error('The application shell must load core-data.js.');
  const files = {};
  for (const path of paths) {
    const response = await request('browser-preview?path=' + encodeURIComponent(path));
    const bytes = Buffer.from(await response.arrayBuffer());
    if (!bytes.length) throw new Error('Empty browser asset: ' + path);
    if (path === '/core-data.js' && !bytes.equals(await readFile(coreDataFile))) {
      throw new Error('The active core-data.js differs from the extracted original.');
    }
    files[path] = true;
  }
  new BrowserProjection().verifyShell(html, worker, files);
  if ((await (await request('browser-release')).json()).id !== before.id) {
    throw new Error('Browser release changed during verification. Run this check again.');
  }
  const inventory = JSON.parse(raw);
  if (inventory.version !== 1 || !Array.isArray(inventory.files)) throw new Error('Unknown offline inventory.');
  return {release: before.id, scripts: paths.size, offlineFiles: inventory.files.length};
}

async function writeAtomic(path, bytes) {
  await mkdir(dirname(path), {recursive: true, mode: 0o700});
  const temporary = path + '.' + randomUUID();
  await writeFile(temporary, bytes, {flag: 'wx', mode: 0o600});
  await rename(temporary, path);
}

export function client(origin, token) {
  if (!origin) throw new Error('Set ATLAS_SITE_ORIGIN or supply an HTTPS origin.');
  const url = new URL(origin);
  const local = url.protocol === 'http:' && ['127.0.0.1', '[::1]'].includes(url.hostname);
  if ((!local && url.protocol !== 'https:') || url.username || url.password ||
      url.pathname !== '/' || url.search || url.hash) throw new Error('Supply an HTTPS origin.');
  if (!/^[A-Za-z0-9_-]{43}$/.test(token ?? '')) throw new Error('Set ATLAS_CONTENT_TOKEN to a 43-character base64url token (where a proxy injects the credential, any placeholder of that shape works).');
  return async (path, {method = 'GET', body, headers = {}, missing = false, signal} = {}) => {
    const response = await fetch(new URL('/api/atlas-content/' + path, url), {
      method, body, signal, redirect: 'error', headers: {...headers, authorization: 'Bearer ' + token}
    });
    if (missing && response.status === 404) return null;
    if (!response.ok) {
      const detail = {
        401: 'Check the agent credential and expiry.',
        403: 'Check agent scopes.',
        404: 'Check the route and deployed Worker version.',
        409: 'Read the current state before retrying.',
        412: 'Read the latest record and ETag before retrying.',
        428: 'Supply a write precondition.',
        503: 'Check Worker and R2 diagnostics.'
      }[response.status];
      throw new Error(method + ' ' + path + ' failed with HTTP ' + response.status +
        requestReference(response) + '.' + (detail ? ' ' + detail : ''));
    }
    return response;
  };
}

async function saveBlob(request, directory, id, version, item) {
  if (!/^[0-9a-f]{64}$/.test(item.hash)) throw new Error('Invalid media digest.');
  const path = resolve(directory, 'blobs', item.hash);
  let bytes = await readFile(path).catch(error => {
    if (error.code !== 'ENOENT') throw error;
    return null;
  });
  if (!bytes || bytes.length !== item.bytes || digest(bytes) !== item.hash) {
    const response = await request('records/' + id + '/media/' + item.hash + '?version=' + version);
    bytes = Buffer.from(await response.arrayBuffer());
    if (bytes.length !== item.bytes || digest(bytes) !== item.hash) {
      throw new Error('Invalid media bytes for ' + item.hash);
    }
    await writeAtomic(path, bytes);
  }
}

async function exportBackup(request, id, directory) {
  const snapshot = await (await request('backups/' + id)).json();
  const completed = new Set();
  for (const [record, head] of Object.entries(snapshot.records)) {
    if (!/^[a-z0-9][a-z0-9_-]{0,95}$/.test(record)) throw new Error('Invalid record ID.');
    let version = head;
    while (version && !completed.has(version)) {
      const entry = await (await request('records/' + record + '?version=' + version)).json();
      const revision = Buffer.from(JSON.stringify(entry.revision));
      if (digest(revision) !== version || entry.revision.id !== record) {
        throw new Error('Revision checksum mismatch for ' + record);
      }
      for (const item of entry.revision.document?.media ?? []) {
        await saveBlob(request, directory, record, version, item);
      }
      await writeAtomic(resolve(directory, 'revisions', version), revision);
      completed.add(version);
      version = entry.revision.parent;
    }
  }
  await writeAtomic(resolve(directory, 'snapshot.json'), JSON.stringify(snapshot, null, 2) + '\n');
  return {records: Object.keys(snapshot.records).length, revisions: completed.size, directory};
}

async function verifyExport(directory) {
  const snapshot = JSON.parse(await readFile(resolve(directory, 'snapshot.json'), 'utf8'));
  if (snapshot.format !== 2 || !snapshot.records || Array.isArray(snapshot.records) ||
      typeof snapshot.records !== 'object') throw new Error('Invalid exported snapshot.');
  const blobs = new Map();
  let revisions = 0;
  for (const [id, head] of Object.entries(snapshot.records)) {
    let version = head;
    const visited = new Set();
    do {
      if (!/^[0-9a-f]{64}$/.test(version) || visited.has(version)) {
        throw new Error('Invalid revision chain for ' + id);
      }
      const raw = await readFile(resolve(directory, 'revisions', version));
      if (digest(raw) !== version) throw new Error('Revision checksum mismatch for ' + id);
      const {id: owner, parent, document} = JSON.parse(raw);
      if (owner !== id) throw new Error('Revision record mismatch for ' + id);
      for (const item of document?.media ?? []) {
        if (!/^[0-9a-f]{64}$/.test(item.hash)) throw new Error('Invalid media digest.');
        if (!blobs.has(item.hash)) {
          const bytes = await readFile(resolve(directory, 'blobs', item.hash));
          if (digest(bytes) !== item.hash) throw new Error('Media checksum mismatch: ' + item.hash);
          blobs.set(item.hash, bytes.length);
        }
        if (blobs.get(item.hash) !== item.bytes) throw new Error('Media size mismatch: ' + item.hash);
      }
      visited.add(version);
      revisions++;
      version = parent;
    } while (version !== null);
  }
  return {records: Object.keys(snapshot.records).length, revisions, blobs: blobs.size};
}

async function restoreExport(source, directory) {
  const snapshot = JSON.parse(await readFile(resolve(source, 'snapshot.json'), 'utf8'));
  if (snapshot.format !== 2 || !snapshot.records || typeof snapshot.records !== 'object') {
    throw new Error('Invalid exported snapshot.');
  }
  await verifyExport(source);
  await mkdir(directory,{recursive:true,mode:0o700});
  const outputRoot = await realpath(directory);
  let files = 0;
  for (const [id, version] of Object.entries(snapshot.records)) {
    if (!/^[0-9a-f]{64}$/.test(version)) throw new Error('Invalid revision hash.');
    const revision = await readFile(resolve(source, 'revisions', version));
    if (digest(revision) !== version) throw new Error('Revision checksum mismatch for ' + id);
    const record = JSON.parse(revision);
    if (record.id !== id) throw new Error('Revision record mismatch for ' + id);
    const document = record.document;
    if (document?.kind !== 'legacy') continue;
    // The legacy pronunciation record stores inline catalog metadata, not a file.
    if (id === 'publisher-pronunciation' && Array.isArray(document.data?.entries) &&
        document.media.length === 0) continue;
    const path = document.data?.path;
    if (typeof path !== 'string') throw new Error('Legacy path missing for ' + id);
    const relative = path.startsWith('/') ? 'dist' + path : path;
    if (!/^[a-zA-Z0-9_./-]+$/.test(relative) ||
        relative.split('/').some(part=>!part || part === '.' || part === '..')) throw new Error('Unsafe legacy path.');
    const [item] = document.media;
    let bytes;
    if (document.data.empty === true && !item) bytes = Buffer.alloc(0);
    else {
      if (!item || !/^[0-9a-f]{64}$/.test(item.hash)) throw new Error('Legacy blob missing for ' + id);
      bytes = await readFile(resolve(source, 'blobs', item.hash));
      if (digest(bytes) !== item.hash || bytes.length !== item.bytes) throw new Error('Legacy blob checksum mismatch.');
    }
    const destination = resolve(directory, relative);
    await mkdir(dirname(destination),{recursive:true,mode:0o700});
    const parent = await realpath(dirname(destination));
    if (parent !== outputRoot && !parent.startsWith(outputRoot + sep)) throw new Error('Legacy path escapes destination.');
    const previous = await readFile(destination).catch(error=>{
      if (error.code !== 'ENOENT') throw error;
      return null;
    });
    if (previous && !previous.equals(bytes)) throw new Error('Refusing to replace a distinct file: ' + relative);
    if (!previous) await writeFile(destination,bytes,{flag:'wx',mode:0o600});
    files++;
  }
  return {files,directory};
}

// Uploads and verifies the files as catalog records. For a browser release (browser true) it then publishes
// them in one release update, unless post is false: the caller gets the staged changes to publish itself.
export async function importFiles(request, manifest, directory, browser = false, {post = true} = {}) {
  if (!Array.isArray(manifest.files) || !manifest.files.length ||
      typeof manifest.source !== 'string' || !manifest.source) throw new Error('Invalid migration manifest.');
  let publication = browser ? await (await request('browser-release')).json() : null;
  if (browser && manifest.expected !== undefined && publication?.id !== manifest.expected) {
    throw new Error('Browser release changed. Reload it before preparing another update.');
  }
  const batchSize = publication?.enabled ? Math.min(publication.maxChanges ?? 24, maxBrowserChanges) : 24;
  if (publication?.enabled && manifest.files.length > batchSize) {
    throw new Error('Publish at most ' + batchSize + ' files per live release.');
  }
  const ids = new Set();
  const verified = [];
  for (const entry of manifest.files) {
    if (!entry || typeof entry.path !== 'string' || !/^[a-zA-Z0-9_./-]+$/.test(entry.path) ||
        entry.path.split('/').some(part => !part || part === '.' || part === '..')) throw new Error('Invalid path.');
    const id = (browser ? 'browser-' : 'legacy-') + digest(entry.path);
    if (ids.has(id)) throw new Error('Duplicate path ' + entry.path);
    ids.add(id);
    const absolute = resolve(directory, entry.path);
    if (!absolute.startsWith(directory + sep)) throw new Error('Path escapes source directory.');
    const metadata = await stat(absolute);
    if (!metadata.isFile() || !metadata.size || metadata.size > 16 * 1024 * 1024) {
      throw new Error('Unsupported file size for ' + entry.path);
    }
    verified.push({entry, id, absolute});
  }
  const uploaded = new Set();
  const changes = [];
  for (const {entry, id, absolute} of verified) {
    const data = await readFile(absolute);
    const hash = digest(data);
    if (!/^[0-9a-f]{64}$/.test(entry.sha256) || hash !== entry.sha256) throw new Error('Source changed: ' + entry.path);
    const type = types[extname(entry.path).toLowerCase()] ?? 'application/octet-stream';
    const current = await request('records/' + id, {missing: true});
    const document = {
      kind: browser ? 'asset' : 'legacy',
      visibility: browser && publication?.audience !== 'owner' ? 'public' : 'restricted',
      license: entry.license,
      provenance: entry.provenance ?? {source: manifest.source}, data: {path: entry.path},
      media: [{hash, type, bytes: data.length}]
    };
    if (browser) document.data.path = '/' + entry.path;
    let etag;
    if (current) {
      // The tag is the revision hash. The Sites edge marks it weak when it compresses the response.
      etag = current.headers.get('etag')?.replace(/^W\//, '');
      const currentDocument = (await current.json()).revision.document;
      if (JSON.stringify(currentDocument) !== JSON.stringify(document)) {
        if (!browser) throw new Error('Existing record differs: ' + entry.path);
      } else {
        const copy = await request('records/' + id + '/media/' + hash);
        if (digest(Buffer.from(await copy.arrayBuffer())) !== hash) throw new Error('Copy verification failed: ' + entry.path);
        if (browser) changes.push({path: document.data.path, record: id, revision: etag.slice(1, -1)});
        continue;
      }
    }
    if (!uploaded.has(hash)) {
      await request('blobs/' + hash, {method: 'PUT', body: data});
      uploaded.add(hash);
    }
    const saved = await request('records/' + id, {
      method: 'PUT', body: JSON.stringify(document),
      headers: {[etag ? 'if-match' : 'if-none-match']: etag ?? '*', 'content-type': 'application/json'}
    });
    const {hash: revision} = await saved.json();
    const copy = await request('records/' + id + '/media/' + hash);
    if (digest(Buffer.from(await copy.arrayBuffer())) !== hash) throw new Error('Copy verification failed: ' + entry.path);
    if (browser) changes.push({path: document.data.path, record: id, revision});
  }
  if (!browser) return {verified: verified.length};
  if (!post) return {verified: verified.length, changes, publication};
  for (let offset = 0; offset < changes.length; offset += batchSize) {
    const response = await request('browser-release', {
      method: 'POST', body: JSON.stringify({expected: publication?.id ?? null,
        changes: changes.slice(offset, offset + batchSize)}), headers: {'content-type': 'application/json'}
    });
    publication = await response.json();
  }
  return {verified: verified.length, publication};
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) try {
  const [command, origin, source, directory, extra] = process.argv.slice(2);
  if (command === 'diagnostics' && !directory && !extra) {
    const expected = source ? workerRevision('.', source) : null;
    const request = client(origin ?? process.env.ATLAS_SITE_ORIGIN, process.env.ATLAS_CONTENT_TOKEN);
    const response = await request('diagnostics', {signal: AbortSignal.timeout(15000)});
    const report = await response.json().catch(() => null);
    if (!report?.configuration || !report.queue || !report.content || !report.frontend) {
      throw new Error('Expected an Atlas diagnostics report. Check the origin and deployed Worker version.');
    }
    const comparison = expected && {expected, state: !report.worker ? 'unknown'
      : report.worker.fingerprint === expected.fingerprint ? 'match' : 'different'};
    console.log(JSON.stringify({...report, ...(comparison && {comparison})}, null, 2));
    if ([report.queue, report.content, report.frontend].some(probe => probe.state !== 'ok') ||
        comparison && comparison.state !== 'match') process.exitCode = 1;
  } else if (command === 'audit' && origin && !source) {
    console.log(JSON.stringify(await auditBrowser(resolve(origin))));
  } else if (command === 'verify-shell' && origin && source && directory && !extra) {
    const request = client(origin, process.env.ATLAS_CONTENT_TOKEN);
    console.log(JSON.stringify(await verifyShell(request, resolve(source), resolve(directory))));
  } else if (command === 'verify-export' && origin && !source) {
    console.log(JSON.stringify(await verifyExport(resolve(origin))));
  } else if (command === 'restore' && origin && source && !directory) {
    console.log(JSON.stringify(await restoreExport(resolve(origin),resolve(source))));
  } else {
    if (!['export', 'import', 'stage'].includes(command) || !origin || !source || !directory || extra) {
      throw new Error('Usage: node scripts/atlas-storage.mjs diagnostics [<origin> [<git-ref>]], audit <shell-directory>, verify-shell <origin> <packaged-shell-directory> <core-data-file>, verify-export <export>, restore <export> <destination>, or import|stage|export <origin> <manifest-file|backup-id> <directory>');
    }
    const request = client(origin, process.env.ATLAS_CONTENT_TOKEN);
    const result = command === 'export'
      ? await exportBackup(request, source, resolve(directory))
      : await importFiles(request, JSON.parse(await readFile(source, 'utf8')), resolve(directory), command === 'stage');
    console.log(JSON.stringify(result));
  }
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
}
