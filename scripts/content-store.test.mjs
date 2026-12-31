import assert from 'node:assert/strict';
import {execFile} from 'node:child_process';
import {mkdir, mkdtemp, readFile, rm, writeFile} from 'node:fs/promises';
import {createServer} from 'node:http';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {test} from 'node:test';
import {promisify} from 'node:util';
import worker from '../worker/index.mjs';
import {narrationFromBuild, updateContent} from './atlas-content-delta.mjs';
import {publishContent} from './atlas-publish-content.mjs';
import {client as catalogClient} from './atlas-storage.mjs';
import {Catalog, sha256} from '../worker/content-store/catalog.mjs';
import {r2Store} from '../worker/content-store/r2.mjs';

class MemoryBucket {
  objects = new Map();

  async put(key, body, {onlyIf} = {}) {
    const bytes = typeof body === 'string' ? new TextEncoder().encode(body) : new Uint8Array(body);
    const etag = await sha256(bytes);
    // Conditional check and write occur together after hashing.
    const latest = this.objects.get(key);
    if (onlyIf && (onlyIf instanceof Headers ? latest : latest?.etag !== onlyIf.etagMatches)) return null;
    const object = {key, bytes, etag, size: bytes.length, uploaded: new Date()};
    this.objects.set(key, object);
    return object;
  }

  async get(key, options) {
    const object = this.objects.get(key);
    if (!object) return null;
    const range = options?.range;
    const body = range ? object.bytes.slice(range.offset, range.offset + range.length) : object.bytes;
    return {...object, body: new Response(body).body, json: () => JSON.parse(new TextDecoder().decode(body)),
      arrayBuffer: async () => body.slice().buffer};
  }

  async list({prefix, cursor}) {
    const objects = [...this.objects.values()].filter(object => object.key.startsWith(prefix))
      .sort((left, right) => left.key.localeCompare(right.key));
    const start = Number(cursor ?? 0);
    const next = start + 2;
    return {objects: objects.slice(start, next), cursor: String(next), truncated: next < objects.length};
  }

  async delete(keys) {
    for (const key of Array.isArray(keys) ? keys : [keys]) this.objects.delete(key);
  }
}

const encode = text => new TextEncoder().encode(text);
const origin = 'https://atlas.example';

async function fixture() {
  const bucket = new MemoryBucket();
  const admin = 'a'.repeat(43), writer = 'b'.repeat(43), reader = 'c'.repeat(43);
  const env = {BUCKET: bucket, ATLAS_CONTENT_AGENT_HASHES: JSON.stringify({
    [await sha256(encode(admin))]: {id: 'editor', scopes: ['read', 'write', 'upload', 'review', 'maintain']},
    [await sha256(encode(writer))]: {id: 'author', scopes: ['read', 'write', 'upload']},
    [await sha256(encode(reader))]: {id: 'reader', scopes: ['read']}
  })};
  const request = (path, {method = 'GET', headers, body, token = admin} = {}) =>
    worker.fetch(new Request(origin + '/api/atlas-content/' + path, {
      method, body, headers: {...headers, ...(token ? {authorization: 'Bearer ' + token} : {})}
    }), env);
  return {request, bucket, writer, reader, admin, env};
}

const document = (title, media = []) => ({kind: 'card', visibility: 'restricted',
  license: {id: 'unreviewed'}, provenance: {source: 'local test'}, data: {title}, media});
const create = (title, media) => ({method: 'PUT', headers: {'if-none-match': '*'},
  body: JSON.stringify(document(title, media))});
const patch = (etag, title) => ({method: 'PUT', headers: {'if-match': etag}, body: JSON.stringify(document(title))});

test('diagnostics requires read scope and reports partial R2 outages without disclosing storage data', async t => {
  const {request, bucket, env, reader} = await fixture();
  assert.equal((await request('diagnostics', {token: null})).status, 401);
  const credential = JSON.parse(env.ATLAS_CONTENT_AGENT_HASHES);
  credential[await sha256(encode(reader))].scopes = ['write'];
  const saved = env.ATLAS_CONTENT_AGENT_HASHES;
  env.ATLAS_CONTENT_AGENT_HASHES = JSON.stringify(credential);
  assert.equal((await request('diagnostics', {token: reader})).status, 403);
  env.ATLAS_CONTENT_AGENT_HASHES = saved;

  const healthy = await request('diagnostics', {token: reader});
  assert.equal(healthy.status, 200);
  assert.match(healthy.headers.get('cache-control'), /private, no-store/);
  const report = await healthy.json();
  assert.deepEqual(report.scopes, ['read']);
  assert.equal(report.worker, null);
  assert.equal(report.queue.state, 'ok');
  assert.equal(report.content.value, null);
  assert.equal(report.frontend.value, null);

  bucket.list = async () => { throw new Error('private bucket contents'); };
  const partial = await (await request('diagnostics', {token: reader})).json();
  assert.equal(partial.queue.state, 'unavailable');
  assert.equal(partial.frontend.state, 'ok');
  assert.doesNotMatch(JSON.stringify(partial), /private bucket contents/);

  env.BUCKET = undefined;
  const missing = await (await request('diagnostics', {token: reader})).json();
  assert.equal(missing.queue.state, 'binding_missing');
  const logger = t.mock.method(console, 'error', () => {});
  const failed = await request('records/private-record', {token: reader});
  const {requestId} = await failed.json();
  assert.equal(failed.status, 503);
  assert.equal(failed.headers.get('x-atlas-request-id'), requestId);
  assert.deepEqual(logger.mock.calls[0].arguments[1], {
    requestId, route: 'atlas-content/records', method: 'GET', cause: 'content_operation_failed'
  });
});

test('agent permissions, granular edits, tombstones and rollback', async () => {
  const {request, reader} = await fixture();
  assert.equal((await request('records', {token: null})).status, 401);
  assert.equal((await request('records/a', {...create('A'), token: reader})).status, 403);
  const first = await request('records/a', create('A'));
  assert.equal(first.status, 200);
  const {hash} = await first.json();
  const etag = first.headers.get('etag');
  assert.equal((await request('records/a', create('duplicate'))).status, 412);
  const edited = await request('records/a', patch(etag, 'B'));
  assert.equal(edited.status, 200);
  const secondTag = edited.headers.get('etag');
  const deleted = await request('records/a', {method: 'DELETE', headers: {'if-match': secondTag}});
  assert.equal(deleted.status, 200);
  assert.equal((await request('records/a')).status, 404);
  const rolledBack = await request('records/a/rollback', {
    method: 'POST', headers: {'if-match': deleted.headers.get('etag')}, body: JSON.stringify({version: hash})
  });
  assert.equal(rolledBack.status, 200);
  assert.equal((await rolledBack.json()).revision.document.data.title, 'A');
  assert.equal((await request('records/other?version=' + hash)).status, 404);
});

test('independent writes survive catalog races and stale edits fail', async () => {
  const {request} = await fixture();
  const created = await Promise.all([request('records/a', create('A')), request('records/b', create('B'))]);
  assert.deepEqual(created.map(response => response.status), [200, 200]);
  const etag = created[0].headers.get('etag');
  const edits = await Promise.all([request('records/a', patch(etag, 'C')), request('records/a', patch(etag, 'D'))]);
  assert.deepEqual(edits.map(response => response.status).sort(), [200, 412]);
  assert.deepEqual(Object.keys((await (await request('records')).json()).records).sort(), ['a', 'b']);
});

test('checksum dedup, reviewed visibility, restricted media and iPad audio byte ranges', async () => {
  const {request, bucket, writer} = await fixture();
  const data = encode('narration');
  const hash = await sha256(data);
  const path = 'blobs/' + hash;
  const reference = {hash, bytes: data.length, type: 'audio/mpeg'};
  assert.equal((await request('records/a', create('A', [reference]))).status, 422);
  assert.equal((await request(path, {method: 'PUT', body: 'changed'})).status, 422);
  for (let i = 0; i < 2; i++) assert.equal((await request(path, {method: 'PUT', body: data})).status, 200);
  assert.equal(bucket.objects.size, 1);
  const reviewed = {...document('A'), visibility: 'public',
    license: {id: 'CC0-1.0', source: 'https://example.org', attribution: 'Example'}};
  const options = {...create('A'), body: JSON.stringify(reviewed)};
  assert.equal((await request('records/a', {...options, token: writer})).status, 403);
  assert.equal((await request('records/a', create('A', [reference]))).status, 200);
  const media = 'records/a/media/' + hash;
  assert.equal((await request(media, {token: null})).status, 401);
  const part = await request(media, {headers: {range: 'bytes=2-4'}});
  assert.equal(part.status, 206);
  assert.equal(part.headers.get('content-range'), 'bytes 2-4/9');
  assert.equal(await part.text(), 'rra');
  assert.equal((await request(media, {headers: {range: 'bytes=9-'}})).status, 416);
  assert.equal((await request(media, {method: 'HEAD'})).headers.get('content-length'), '9');
});

test('versioned backup, paginated statistics and collection preserve historical media', async () => {
  const {request, bucket} = await fixture();
  const asset = encode('original');
  const liveHash = await sha256(asset);
  const orphan = encode('orphan');
  const orphanHash = await sha256(orphan);
  for (const [hash, body] of [[liveHash, asset], [orphanHash, orphan]]) {
    await request('blobs/' + hash, {method: 'PUT', body});
    bucket.objects.get('catalog/v2/blobs/' + hash).uploaded = new Date(0);
  }
  const first = await request('records/a', create('A', [{hash: liveHash, bytes: asset.length, type: 'text/plain'}]));
  const backup = await request('backups', {method: 'POST'});
  assert.equal(backup.status, 201);
  const snapshot = await backup.json();
  assert.deepEqual(await (await request('backups/' + snapshot.id)).json(), snapshot);
  await request('records/a', patch(first.headers.get('etag'), 'B'));
  const stats = await (await request('stats')).json();
  assert.equal(stats.objects, 6);
  const catalog = new Catalog(r2Store(bucket));
  assert.deepEqual(await catalog.collect(), {objects: 1, bytes: orphan.length, applied: false});
  assert.deepEqual(await catalog.collect({apply: true}), {objects: 1, bytes: orphan.length, applied: true});
  const restored = await request('records/a/media/' + liveHash + '?version=' + snapshot.records.a);
  assert.equal(await restored.text(), 'original');
});

test('migration and export CLI round-trip checked bytes through the Worker', async t => {
  const {request, admin, env} = await fixture();
  const directory = await mkdtemp(join(tmpdir(), 'atlas-store-'));
  t.after(() => rm(directory, {recursive: true, force: true}));
  const server = createServer(async (incoming, outgoing) => {
    try {
      const chunks = [];
      for await (const chunk of incoming) chunks.push(chunk);
      const body = Buffer.concat(chunks);
      const response = await request(incoming.url.slice('/api/atlas-content/'.length), {
        method: incoming.method, headers: incoming.headers,
        body: body.length ? body : undefined, token: incoming.headers.authorization?.slice(7) ?? null
      });
      const headers = Object.fromEntries(response.headers);
      // The Sites edge weakens the ETag of a response it compresses, as it does for record reads.
      if (incoming.method === 'GET' && headers.etag) headers.etag = 'W/' + headers.etag;
      outgoing.writeHead(response.status, headers);
      outgoing.end(Buffer.from(await response.arrayBuffer()));
    } catch {
      outgoing.writeHead(500).end();
    }
  });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  t.after(() => new Promise(resolve => server.close(resolve)));
  const local = 'http://127.0.0.1:' + server.address().port;
  const run = (command, source, output) => promisify(execFile)(process.execPath,
    ['scripts/atlas-storage.mjs', command, local, source, output],
    {env: {...process.env, ATLAS_CONTENT_TOKEN: admin}});
  const content = 'legacy audio bytes';
  const sha = await sha256(encode(content));
  const manifest = join(directory, 'manifest.json');
  await writeFile(join(directory, 'original.mp3'), content);
  await writeFile(manifest, JSON.stringify({source: 'fixture', files: [{path: 'original.mp3', sha256: sha}]}));
  for (let i = 0; i < 2; i++) {
    const imported = await run('import', manifest, directory);
    assert.equal(JSON.parse(imported.stdout).verified, 1);
  }
  const metadata = await request('records/publisher-pronunciation', {method:'PUT',
    headers:{'if-none-match':'*'}, body:JSON.stringify({
      kind:'legacy', visibility:'restricted', provenance:{source:'fixture'},
      data:{entries:[]}, media:[]
    })});
  assert.equal(metadata.status, 200);
  const snapshot = await (await request('backups', {method: 'POST'})).json();
  const output = join(directory, 'export');
  const exported = await run('export', snapshot.id, output);
  assert.equal(JSON.parse(exported.stdout).revisions, 2);
  assert.equal(await readFile(join(output, 'blobs', sha), 'utf8'), content);
  assert.deepEqual(JSON.parse(await readFile(join(output, 'snapshot.json'), 'utf8')), snapshot);
  const verified = await promisify(execFile)(process.execPath,['scripts/atlas-storage.mjs','verify-export',output]);
  assert.deepEqual(JSON.parse(verified.stdout), {records:2, revisions:2, blobs:1});
  const restoredDir = join(directory, 'restored');
  await promisify(execFile)(process.execPath,['scripts/atlas-storage.mjs','restore',output,restoredDir]);
  assert.equal(await readFile(join(restoredDir,'original.mp3'),'utf8'),content);

  const shell = new Map([
    ['/__atlas_baseline/', '<time id="site-build" datetime="2026-01-01T00:00:00.000Z"></time>'],
    ['/__atlas_baseline/sw.js', 'var ATLAS_BUILD = "2026-01-01T00:00:00.000Z";\n' +
      'var ATLAS_MANIFEST = "/offline-manifest.json?v=old";\nvar ATLAS_SHELL = ["/"];']
  ]);
  env.ASSETS = {fetch:async request => {
    const value = shell.get(new URL(request.url).pathname);
    return new Response(value ?? null,{status:value ? 200 : 404});
  }};
  env.ATLAS_BROWSER_CATALOG = '1';
  const license = {id:'CC0-1.0',source:'https://example.org/',attribution:'Test fixture'};
  async function publishFiles(entries) {
    const files = [];
    for (const [path,body] of entries) {
      await writeFile(join(directory,path),body);
      files.push({path,sha256:await sha256(encode(body)),license});
    }
    await writeFile(manifest,JSON.stringify({source:'catalog fixture',files}));
    return JSON.parse((await run('stage',manifest,directory)).stdout);
  }
  const staged = await publishFiles([['atlas-content.js','const cards = [];'],['stories-data.js','const stories = [];']]);
  assert.equal(staged.publication.enabled,false);
  const promotion = await request('browser-release',{method:'POST',body:JSON.stringify({
    expected:staged.publication.id,changes:[],promote:true
  })});
  assert.equal(promotion.status,201);
  const live = await publishFiles([['atlas-content.js','const cards = [1];']]);
  assert.equal(live.publication.enabled,true);
  const response = await worker.fetch(new Request(origin+'/atlas-content.js'),env);
  assert.equal(await response.text(),'const cards = [1];');

  await publishFiles([['core-data.js','const legacyWorlds = [];']]);
  const packaged = join(directory, 'app-shell');
  await mkdir(packaged);
  await writeFile(join(packaged, 'index.html'), shell.get('/__atlas_baseline/') + '<script src="/core-data.js"></script>');
  await writeFile(join(packaged, 'sw.js'), shell.get('/__atlas_baseline/sw.js'));
  const coreFile = join(directory, 'core-data.js');
  const preflight = await run('verify-shell', packaged, coreFile);
  assert.equal(JSON.parse(preflight.stdout).scripts, 1);
  const wrongCore = join(directory, 'wrong-core.js');
  await writeFile(wrongCore, 'different bytes');
  await assert.rejects(run('verify-shell', packaged, wrongCore), /differs from the extracted original/);

  const storyBundle = await publishFiles([['stories-data.js','window.WonderStoryData = [\n];\n']]);
  const covers = Array.from({length: 30}, (_, index) => ['media/scene-' + index + '.webp', 'scene ' + index]);
  const audio = ['audio/voice.mp3','audio bytes'];
  for (const [path,bytes] of [...covers,audio]) {
    await mkdir(join(directory,path.split('/')[0]),{recursive:true});
    await writeFile(join(directory,path),bytes);
  }
  const story = {id:'story',title:'Story',audio:audio[0],scenes:covers.map(([file]) => ({image:{file}}))};
  await writeFile(join(directory, 'stories-data.js'), 'window.WonderStoryData = ' + JSON.stringify([story], null, 2) + ';\n');
  const delta = {kind:'story',source:'story fixture',expected:storyBundle.publication.id,bundleLicense:license,
    fromBuild:true, changes:[{id:'story'}],
    assets:await Promise.all([...covers,audio].map(async ([path,bytes])=>({path,sha256:await sha256(encode(bytes)),license})))};
  const operator = catalogClient(local,admin);
  const receipt = await publishContent(operator,delta,directory);
  assert.equal(receipt.uploadedMedia,31);
  const projection = await (await operator('browser-release')).json();
  assert.equal(projection.id, receipt.release);
  assert.equal(receipt.updatedItems,1);
  assert.match(await (await worker.fetch(new Request(origin+'/stories-data.js'),env)).text(),/"title": "Story"/);
  assert.equal(await (await worker.fetch(new Request(origin+'/audio/voice.mp3'),env)).text(),audio[1]);
  const [lastImage, lastBytes] = covers.at(-1);
  assert.equal(await (await worker.fetch(new Request(origin+'/'+lastImage),env)).text(),lastBytes);
  const release = await (await env.BUCKET.get('browser/v1/releases/' + projection.id)).json();
  assert.equal(release.parent, storyBundle.publication.id);
  await assert.rejects(publishContent(operator,delta,directory),/active release changed/);

  // Republishing an unchanged authored file from a newer source keeps its archived copy.
  const authored = join(directory, 'story.md');
  await writeFile(authored, '# Story\n');
  let expected = projection.id;
  for (const source of ['story at commit a', 'story at commit b']) {
    const again = await publishContent(operator, {...delta, source, expected, assets:[]}, directory, [authored]);
    expected = again.release;
  }

  // Feature narration adds recorded clips to the live bundle's supplemental index with their audio.
  const narrated = 'const atlasSupplementalNarration = {\n  "quiz-one": "quiz-one.mp3"\n};\nconst atlasContentSections = [\n];\n';
  await publishFiles([['atlas-content.js', narrated]]);
  const clip = ['audio/cutaway-teapot-222222222222.mp3', 'clip bytes'];
  await writeFile(join(directory, clip[0]), clip[1]);
  const before = await (await operator('browser-release')).json();
  const narration = await publishContent(operator, {kind:'narration', source:'narration fixture', expected:before.id, changes:[],
    supplemental:{'cutaway-teapot':'cutaway-teapot-222222222222.mp3'}, bundleLicense:license,
    assets:[{path:clip[0], sha256:await sha256(encode(clip[1])), license}]}, directory);
  assert.equal(narration.uploadedMedia, 1);
  assert.equal(await (await worker.fetch(new Request(origin+'/atlas-content.js'),env)).text(),
    narrated.replace('"quiz-one.mp3"', '"quiz-one.mp3",\n  "cutaway-teapot": "cutaway-teapot-222222222222.mp3"'));
  assert.equal(await (await worker.fetch(new Request(origin+'/'+clip[0]),env)).text(), clip[1]);
});

test('reviewed R2 data updates the existing browser shell and offline manifest without rebuilding', async () => {
  const {request, writer, env} = await fixture();
  const old = '2026-01-01T00:00:00.000Z';
  const originals = new Map([
    ['/__atlas_baseline/', '<time id="site-build" datetime="' + old + '" hidden></time>' +
      '<time id="site-code" datetime="">Code: not recorded</time>' +
      '<time id="site-content" datetime="">Content: not recorded</time>' +
      '<script src="atlas-content.js?v=old"></script><script src="/stories-data.js?v=old"></script>'],
    ['/__atlas_baseline/sw.js', 'var ATLAS_BUILD = "' + old + '";\n' +
      'var ATLAS_MANIFEST = "/offline-manifest.json?v=old";\n' +
      'var ATLAS_SHELL = ["/","/atlas-content.js?v=old","/stories-data.js?v=old","/offline-manifest.json?v=old"];'],
    ['/__atlas_baseline/atlas-content.js', 'old catalog'],
    ['/__atlas_baseline/media/unreviewed.webp', 'legacy bytes']
  ]);
  env.ASSETS = {fetch: async request => {
    const value = originals.get(new URL(request.url).pathname);
    return new Response(value ?? null, {status: value ? 200 : 404});
  }};
  env.ATLAS_BROWSER_CATALOG = '1';
  const browser = (path, headers) => worker.fetch(new Request(origin + path, {headers}), env);
  const publish = (input, token) => request('browser-release', {method: 'POST', body: JSON.stringify(input), token});
  const asset = async (id, path, data, type, visibility = 'public', prior = null) => {
    const payload = encode(data);
    const hash = await sha256(payload);
    assert.equal((await request('blobs/' + hash, {method: 'PUT', body: payload})).status, 200);
    const record = {...document(id, [{hash, type, bytes: payload.length}]),
      kind: 'asset', visibility, data: {path},
      license: visibility === 'public'
        ? {id: 'CC0-1.0', source: 'https://example.org', attribution: 'Fixture'}
        : {id: 'unreviewed'}};
    const result = await request('records/' + id, {method: 'PUT',
      headers: prior ? {'if-match': prior} : {'if-none-match': '*'}, body: JSON.stringify(record)});
    assert.equal(result.status, 200);
    return {path, record: id, hash, etag: result.headers.get('etag')};
  };
  const cards = await asset('cards', '/atlas-content.js', 'globalThis.cards=[];', 'text/plain');
  const story = await asset('stories', '/stories-data.js', 'globalThis.stories=[];', 'text/plain');
  const audio = await asset('audio', '/audio/demo.m4a', 'audio bytes', 'audio/mp4');
  const restricted = await asset('restricted', '/media/unreviewed.webp', 'private bytes', 'image/webp', 'restricted');
  assert.equal((await publish({expected: null, changes: [restricted]})).status, 422);
  assert.equal((await publish({expected: null, changes: [cards]}, writer)).status, 403);
  const staged = await publish({expected: null, changes: [cards, story, audio]});
  assert.equal(staged.status, 201);
  const staging = await staged.json();
  assert.equal(staging.enabled, false);
  assert.equal(await (await browser('/atlas-content.js')).text(), 'old catalog');
  const live = await (await publish({expected: staging.id, changes: [], promote: true})).json();
  const html = await (await browser('/')).text();
  const sw = await (await browser('/sw.js')).text();
  assert.ok(html.includes('datetime="' + live.publishedAt + '"'));
  assert.match(html, /id="site-code" datetime="2026-01-01T00:00:00.000Z">Code: Dec 31, 2025/);
  assert.ok(html.includes('id="site-content" datetime="' + live.publishedAt + '">Content: '));
  assert.ok(!html.includes('not recorded'));
  assert.ok(sw.includes('var ATLAS_BUILD = "' + live.publishedAt + '"'));
  const script = '/atlas-content.js?v=' + cards.hash.slice(0, 12);
  assert.ok(html.includes(script) && sw.includes(script));
  assert.equal(await (await browser(script)).text(), 'globalThis.cards=[];');
  const manifest = /var ATLAS_MANIFEST = "([^"]+)"/.exec(sw)[1];
  assert.deepEqual((await (await browser(manifest)).json()).files, [
    [audio.path, 11, audio.hash.slice(0, 12)]
  ]);
  assert.equal((await browser(restricted.path)).status, 404);
  const range = await browser(audio.path, {range: 'bytes=0-4'});
  assert.equal(range.status, 206);
  assert.equal(await range.text(), 'audio');

  const newCards = await asset('cards', '/atlas-content.js', 'globalThis.cards=[1];', 'text/plain', 'public', cards.etag);
  assert.equal(await (await browser(script)).text(), 'globalThis.cards=[];');
  assert.equal((await publish({expected: staging.id, changes: [newCards]})).status, 412);
  const update = await publish({expected: live.id, changes: [newCards]});
  assert.equal(update.status, 201);
  assert.equal((await browser(script)).status, 409);
  assert.equal(await (await browser('/atlas-content.js?v=' + newCards.hash.slice(0, 12))).text(), 'globalThis.cards=[1];');
});

test('the Site MCP catalog tool requires the verified owner', async () => {
  const {env} = await fixture();
  env.ATLAS_EDITOR_EMAIL = 'owner@example.org';
  const call = (method, params, headers) => worker.fetch(new Request(origin + '/mcp', {
    method: 'POST', headers, body: JSON.stringify({jsonrpc: '2.0', id: 1, method, params})
  }), env).then(result => result.json());
  const args = {id: 'mcp-test', action: 'put', document: document('MCP record'), expectedVersion: null};
  const tools = await call('tools/list');
  assert.ok(tools.result.tools.some(tool => tool.name === 'content_record'));
  const params = {name: 'content_record', arguments: args};
  assert.equal((await call('tools/call', params)).result.isError, true);
  assert.equal((await call('tools/call', params, {'oai-authenticated-user-email': 'owner@example.org'})).result.isError, true);
  const owner = {'oai-authenticated-user-id': 'test-owner', 'oai-authenticated-user-email': 'owner@example.org'};
  const created = await call('tools/call', params, owner);
  assert.equal(created.result.isError, false);
  assert.equal(JSON.parse(created.result.content[0].text).revision.document.data.title, 'MCP record');
  assert.equal((await call('tools/call', params, owner)).result.isError, true);
});

test('owner sessions and registered agents receive full access when enabled', async () => {
  const {env, request, reader, bucket} = await fixture();
  env.ATLAS_FULL_AGENT_ACCESS = '1';
  env.ATLAS_EDITOR_EMAIL = 'owner@example.org';
  const owner = {'oai-authenticated-user-id':'test-owner','oai-authenticated-user-email':'owner@example.org'};
  const call = headers => worker.fetch(new Request(origin + '/mcp', {method:'POST',headers,
    body:JSON.stringify({jsonrpc:'2.0',id:1,method:'tools/call',params:{name:'content_access_token'}})
  }),env).then(result => result.json());
  assert.equal((await call()).result.isError,true);
  const minted = await call(owner);
  assert.equal(minted.result.isError,false);
  const {token,expires} = JSON.parse(minted.result.content[0].text);
  assert.match(token,/^[A-Za-z0-9_-]{43}$/);
  assert.ok(expires > Date.now());
  assert.equal((await request('backups',{token})).status,200);
  assert.equal((await request('backups',{token:reader})).status,200);
  assert.equal((await request('backups',{token:'z'.repeat(43)})).status,401);
  const tokenHash = await sha256(encode(token));
  const path = 'credentials/owner-sessions/' + tokenHash;
  const stored = await bucket.get(path);
  assert.deepEqual(await stored.json(),{expires});
  await bucket.put(path,JSON.stringify({expires:Date.now()-1}),{onlyIf:{etagMatches:stored.etag}});
  assert.equal((await request('backups',{token})).status,401);
  delete env.ATLAS_FULL_AGENT_ACCESS;
  assert.equal((await request('backups',{token:reader})).status,403);
});

test('a pinned live shard can be copied to restricted catalog records and resumed', async () => {
  const {bucket, request, writer} = await fixture();
  const release = {source: 'pinned-source', files: {'/audio/demo.m4a': {shard: 's', offset: 3, length: 4}}};
  await bucket.put('release/active.json', JSON.stringify(release), {onlyIf: new Headers()});
  await bucket.put('release/shards/s', '123demo789', {onlyIf: new Headers()});
  const adopt = (body, token) => request('adopt-legacy', {method: 'POST', body: JSON.stringify(body), token});
  assert.equal((await adopt({source: 'wrong'})).status, 412);
  assert.equal((await adopt({source: release.source}, writer)).status, 403);
  const preview = await (await adopt({source: release.source, dryRun: true})).json();
  assert.deepEqual(preview.paths, ['/audio/demo.m4a']);
  assert.equal((await (await adopt({source: release.source})).json()).created, 1);
  assert.equal((await (await adopt({source: release.source})).json()).created, 0);
  const {records} = await (await request('records')).json();
  const [id] = Object.keys(records);
  const entry = await (await request('records/' + id)).json();
  assert.equal(entry.revision.document.visibility, 'restricted');
  const [item] = entry.revision.document.media;
  assert.equal(await (await request('records/' + id + '/media/' + item.hash)).text(), 'demo');
});

test('card and story deltas preserve unrelated generated declarations', () => {
  const card = {id:'demo', title:'Old', description:'Copy', narrationFile:'demo.mp3'};
  const sections = [{id:'test', shelves:[{title:'Shelf', cards:[card]}]}];
  const cards = 'const unrelated = {"kept":true};\nconst atlasContentSections = ' + JSON.stringify(sections, null, 2) + ';\n';
  const updated = updateContent(cards, {kind:'card', changes:[{
    id:'demo', section:'test', shelf:'Shelf', item:{...card, title:'New'}
  }]});
  assert.ok(updated.includes('const unrelated = {"kept":true};'));
  assert.ok(updated.includes('"title": "New"'));
  const story = {id:'demo', title:'Old', audio:'audio/demo.mp3', scenes:[{title:'Intro'}]};
  const stories = 'window.WonderStoryData = ' + JSON.stringify([story], null, 2) + ';\n';
  const changed = updateContent(stories, {kind:'story', changes:[{id:'demo', item:{...story, title:'New'}}]});
  assert.ok(changed.includes('"title": "New"'));
  const stamp = '2026-01-02T00:00:00.000Z';
  const dated = updateContent(cards, {kind:'card', changes:[{
    id:'demo', section:'test', shelf:'Shelf', item:{...card,title:'New'}
  }]}, stamp);
  assert.ok(dated.includes('"updatedAt": "' + stamp + '"'));
  const datedStory = updateContent(stories, {kind:'story', changes:[{
    id:'demo', item:{...story,title:'New'}
  }]}, stamp);
  assert.ok(datedStory.includes('"updatedAt": "' + stamp + '"'));
});

test('a card delta adds navigable sections and shelves while retaining existing routes', () => {
  const card = {id:'demo', title:'Demo', description:'Copy', narrationFile:'demo.mp3'};
  const sections = [{id:'test', parent:null, featured:['demo'], shelves:[{title:'Shelf', cards:[card]}]}];
  const taxonomy = {roots:['test'], children:{}, hubs:[], parents:{test:null}};
  const bundle = 'const atlasContentSections = ' + JSON.stringify(sections, null, 2) + ';\n' +
    'const atlasTaxonomy = ' + JSON.stringify(taxonomy, null, 2) + ';\n';
  const input = {kind:'card', sections:[{id:'new-section', title:'New section', parent:'test'}], changes:[
    {id:'first', section:'test', shelf:'New shelf', createShelf:true, item:{...card, id:'first'}},
    {id:'second', section:'new-section', shelf:'First shelf', item:{...card, id:'second'}}
  ]};
  const result = updateContent(bundle, input);
  const objects = new Function(result + 'return {sections: atlasContentSections, taxonomy: atlasTaxonomy};')();
  assert.deepEqual(objects.sections[0].shelves.map(shelf => shelf.title), ['Shelf', 'New shelf']);
  assert.deepEqual(objects.sections[1].featured, ['second']);
  assert.deepEqual(objects.taxonomy.children.test, ['new-section']);
  assert.throws(() => updateContent(bundle, {...input, sections:[{...input.sections[0], parent:'missing'}]}), /unknown taxonomy/);
});

test('a card delta adds spoken titles and section intros only for its own items', () => {
  const card = {id:'demo', title:'Demo', description:'Copy', narrationFile:'demo.mp3'};
  const sections = [{id:'test', parent:null, featured:['demo'], shelves:[{title:'Shelf', cards:[card]}]}];
  const taxonomy = {roots:['test'], children:{}, hubs:[], parents:{test:null}};
  const narration = (headings, intros) => 'const atlasSectionNarration = ' + JSON.stringify(intros, null, 2) +
    ';\nconst atlasHeadingNarration = ' + JSON.stringify(headings, null, 2) + ';\n';
  const bundle = narration({Shelf:'heading-shelf.mp3', Demo:'heading-demo.mp3'}, {test:'section-test.mp3'}) +
    'const atlasContentSections = ' + JSON.stringify(sections, null, 2) + ';\n' +
    'const atlasTaxonomy = ' + JSON.stringify(taxonomy, null, 2) + ';\n';
  const input = {kind:'card', sections:[{id:'fresh', title:'Fresh', parent:'test'}], changes:[
    {id:'crab', section:'fresh', shelf:'Homes', item:{...card, id:'crab', title:'Crab'}}
  ]};
  const objects = source => new Function(source +
    'return {headings: atlasHeadingNarration, intros: atlasSectionNarration};')();
  const plain = objects(updateContent(bundle, input));
  assert.deepEqual(plain.headings, {Shelf:'heading-shelf.mp3', Demo:'heading-demo.mp3'});

  const build = narration({Crab:'heading-crab.mp3', Demo:'heading-demo.mp3', Homes:'heading-homes.mp3'},
    {fresh:'section-fresh.mp3', test:'section-test.mp3'});
  const spoken = narrationFromBuild(build, input.changes, input.sections);
  assert.deepEqual(spoken, {headings:{Crab:'heading-crab.mp3', Homes:'heading-homes.mp3'}, sections:{fresh:'section-fresh.mp3'}});
  const result = objects(updateContent(bundle, {...input, narration:spoken}));
  assert.deepEqual(Object.keys(result.headings), ['Crab', 'Demo', 'Homes', 'Shelf']);
  assert.equal(result.intros.fresh, 'section-fresh.mp3');
  assert.equal(result.intros.test, 'section-test.mp3');
  assert.throws(() => updateContent(bundle, {...input, narration:{headings:{Demo:'heading-other.mp3'}}}), /outside this update/);
  assert.throws(() => updateContent(bundle, {...input, narration:{headings:{Crab:'../crab.mp3'}}}), /Invalid narration clip/);
});

test('an owner-only projection stages a pinned release without copying media or serving it anonymously', async () => {
  const {request,env,bucket} = await fixture();
  env.ATLAS_BROWSER_CATALOG = '1';
  env.ATLAS_OWNER_BROWSER = '1';
  env.ATLAS_EDITOR_EMAIL = 'owner@example.org';
  const shell = new Map([
    ['/index.html', '<time id="site-build" datetime="2026-01-01T00:00:00.000Z">Build</time><script src="atlas-content.js"></script>'],
    ['/sw.js', 'var ATLAS_BUILD = "2026-01-01T00:00:00.000Z";\nvar ATLAS_MANIFEST = "/offline-manifest.json?v=0";\nvar ATLAS_SHELL = ["/","/atlas-content.js"];'],
    ['/offline-manifest.json', '{"version":1,"files":[["/audio/demo.m4a",4,"123456789abc"]]}'],
    ['/atlas-content.js', 'const cards=[];'],
    ['/stories-data.js', 'window.stories=[];'],
    ['/audio/demo.m4a', 'demo']
  ]);
  const buffer = Buffer.concat([...shell.values()].map(value=>Buffer.from(value)));
  const hash = await sha256(buffer);
  let offset=0;
  const files={};
  for (const [path,value] of shell) {
    files[path]={shard:hash,offset,length:Buffer.byteLength(value)};
    offset+=files[path].length;
  }
  const source='a'.repeat(40);
  await bucket.put('release/shards/'+hash,buffer,{onlyIf:new Headers()});
  await bucket.put('release/active.json',JSON.stringify({source,files}),{onlyIf:new Headers()});
  const stage=await request('browser-baseline',{method:'POST',body:JSON.stringify({source})});
  assert.equal(stage.status,201,await stage.clone().text());
  const staged=await stage.json();
  assert.equal(staged.audience,'owner');
  assert.equal(staged.enabled,false);
  assert.equal((await request('browser-preview?path=%2Faudio%2Fdemo.m4a',{token:null})).status,401);
  const proof=await request('browser-preview?path=%2Faudio%2Fdemo.m4a');
  assert.equal(proof.headers.get('cache-control'),'private, no-store');
  assert.equal(await proof.text(),'demo');
  env.ATLAS_PASSCODE_SHA256=await sha256(encode('projection-passcode'));
  env.ATLAS_PASSCODE_SESSION_KEY='d'.repeat(64);
  env.ATLAS_BROWSER_PASSCODE_ACCESS='1';
  env.ATLAS_BROWSER_APPROVED_RELEASE=staged.id;
  const visit=(path,options)=>worker.fetch(new Request(origin+path,options),env);
  const activation=(expected,cookie,from=origin)=>visit('/_atlas-activate-release',{
    method:'POST',headers:{'content-type':'application/json',origin:from,...(cookie?{cookie}:{})},
    body:JSON.stringify({expected})});
  assert.equal((await activation(staged.id)).status,401);
  const unlock=await visit('/_atlas-unlock',{
    method:'POST',headers:{'content-type':'application/x-www-form-urlencoded',origin},
    body:'passcode=projection-passcode'});
  const cookie=unlock.headers.get('set-cookie').split(';')[0];
  assert.equal((await activation('f'.repeat(64),cookie)).status,403);
  assert.equal((await activation(staged.id,cookie,'https://other.example')).status,403);
  const promotion=await activation(staged.id,cookie);
  assert.equal(promotion.status,201,await promotion.clone().text());
  assert.equal((await activation(staged.id,cookie)).status,412);
  const reported=await (await visit('/api/atlas-release')).json();
  assert.equal(reported.browserRelease,(await promotion.clone().json()).id);
  assert.equal(reported.source,source);
  const privateAsset = headers=>visit('/audio/demo.m4a',{headers});
  assert.equal((await privateAsset({})).status,401);
  const owner={cookie};
  assert.equal(await (await privateAsset(owner)).text(),'demo');
  assert.equal((await visit('/api/atlas-content/records',{headers:owner})).status,401);
  await bucket.put('release/active.json',JSON.stringify({source:'other',files:{}}),
    {onlyIf:{etagMatches:bucket.objects.get('release/active.json').etag}});
  assert.equal(await (await privateAsset(owner)).text(),'demo');
  const list=await worker.fetch(new Request(origin+'/offline-manifest.json',{headers:owner}),env);
  assert.deepEqual((await list.json()).files,[['/audio/demo.m4a',4,'123456789abc']]);
});

test('browser passcode remembers access and keeps management routes separately authenticated', async () => {
  const {env,request}=await fixture();
  env.ATLAS_PASSCODE_SHA256=await sha256(encode('fixture-passcode'));
  env.ATLAS_PASSCODE_SESSION_KEY='c'.repeat(64);
  env.ASSETS={fetch:async ()=>new Response('Atlas fallback')};
  const visit=(path,options)=>worker.fetch(new Request(origin+path,options),env);
  const page=await visit('/');
  assert.equal(page.status,303);
  assert.equal(page.headers.get('location'),'/_atlas-unlock?next=%2F');
  assert.equal((await visit('/media/sample.webp')).status,401);
  assert.equal((await visit('/api/atlas-release')).status,200);
  assert.equal((await request('records',{token:null})).status,401);
  assert.equal((await request('records')).status,200);
  const unlock=(passcode,from=origin)=>visit('/_atlas-unlock?next=%2F%5Cother.example',{
    method:'POST',headers:{origin:from,'content-type':'application/x-www-form-urlencoded'},
    body:new URLSearchParams({passcode})});
  assert.equal((await unlock('fixture-passcode','https://other.example')).status,403);
  assert.equal((await unlock('incorrect')).status,401);
  const accepted=await unlock('fixture-passcode');
  assert.equal(accepted.status,303);
  assert.equal(accepted.headers.get('location'),'/');
  const cookie=accepted.headers.get('set-cookie');
  assert.match(cookie,/Max-Age=31536000; Secure; HttpOnly; SameSite=Lax/);
  const remembered=await visit('/',{headers:{cookie:cookie.split(';')[0]}});
  assert.equal(await remembered.text(),'Atlas fallback');
  assert.equal(remembered.headers.get('cache-control'),'private, no-cache');
  env.ATLAS_PASSCODE_SHA256=await sha256(encode('rotated'));
  assert.equal((await visit('/',{headers:{cookie:cookie.split(';')[0]}})).status,303);
});

test('the optional shared limiter caps guesses and supplies a retry interval', async () => {
  const {env}=await fixture();
  env.ATLAS_PASSCODE_SHA256=await sha256(encode('fixture-code'));
  env.ATLAS_PASSCODE_SESSION_KEY='d'.repeat(64);
  env.ATLAS_PASSCODE_LIMIT_ATTEMPTS='1';
  const tick=Date.now;
  Date.now=()=>1_800_000_000_000;
  const unlock=(passcode,client='192.0.2.1')=>worker.fetch(new Request(origin+'/_atlas-unlock',{
    method:'POST',headers:{origin,'content-type':'application/x-www-form-urlencoded','cf-connecting-ip':client},
    body:new URLSearchParams({passcode})
  }),env);
  try {
    for(let i=0;i<12;i++) assert.equal((await unlock('wrong')).status,401);
    const limited=await unlock('fixture-code');
    assert.equal(limited.status,429);
    assert.equal(limited.headers.get('retry-after'),'600');
    // Another client keeps its own allowance, so guesses elsewhere cannot lock the family out.
    assert.equal((await unlock('fixture-code','198.51.100.7')).status,303);
    Date.now=()=>1_800_000_600_000;
    assert.equal((await unlock('fixture-code')).status,303);
  } finally {
    Date.now=tick;
  }
});

test('the unlock form works when the browser omits or obscures Origin', async () => {
  const {env}=await fixture();
  env.ATLAS_PASSCODE_SHA256=await sha256(encode('fixture-passcode'));
  env.ATLAS_PASSCODE_SESSION_KEY='d'.repeat(64);
  const url=origin+'/_atlas-unlock';
  const call=(method,headers={})=>worker.fetch(new Request(url,{
    method,headers:{'content-type':'application/x-www-form-urlencoded',...headers},
    body:method==='POST'?'passcode=fixture-passcode':undefined
  }),env);
  assert.equal((await call('GET')).headers.get('referrer-policy'),'same-origin');
  assert.equal((await call('POST',{referer:url})).status,303);
  assert.equal((await call('POST',{origin:'null','sec-fetch-site':'same-origin'})).status,303);
  assert.equal((await call('POST',{origin:'null'})).status,403);
  assert.equal((await call('POST',{referer:'https://other.example/'})).status,403);
  assert.equal((await call('POST',{origin:'https://other.example/',referer:url})).status,403);
});

test('the queued publisher pins the replacement repo ID and keeps authoring data private', async t=>{
  const {request, env, writer, reader, bucket} = await fixture();
  env.ATLAS_ACTIONS_REPOSITORY_ID = '9999999999';
  const job = {kind:'card',name:'river.json',source:'{"version":1}'};
  const options = {method:'POST',body:JSON.stringify(job)};
  assert.equal((await request('publish-queue',{...options,token:writer})).status,403);
  const first = await request('publish-queue',options);
  assert.equal(first.status,202);
  const {id} = await first.json();
  assert.equal((await (await request('publish-queue',options)).json()).id,id);
  assert.equal(bucket.objects.size,2);
  assert.equal((await request('publish-queue/'+id,{token:null})).status,401);
  assert.equal((await request('publish-queue/'+id+'/source',{token:null})).status,401);
  assert.equal((await (await request('publish-queue/'+id,{token:reader})).json()).status,'queued');
  assert.deepEqual(await (await request('publish-queue/'+id+'/source',{token:reader})).json(),job);
  assert.equal((await request('publish-queue/'+id+'/retry',{method:'POST',token:writer})).status,403);
  const listing=await (await request('publish-queue?state=pending')).json();
  assert.equal(listing.items[0].id,id);
  assert.equal(listing.items[0].source,undefined);
  assert.equal((await (await request('publish-queue/'+'0'.repeat(64))).json()).status,'unknown');

  const algorithm = {name:'RSASSA-PKCS1-v1_5',hash:'SHA-256',modulusLength:2048,
    publicExponent:new Uint8Array([1,0,1])};
  const {publicKey,privateKey} = await crypto.subtle.generateKey(algorithm,true,['sign','verify']);
  const jwk = {...await crypto.subtle.exportKey('jwk',publicKey),kid:'fixture'};
  t.mock.method(globalThis,'fetch',async url=>{
    assert.equal(url,'https://token.actions.githubusercontent.com/.well-known/jwks');
    return Response.json({keys:[jwk]});
  });

  const base64 = object=>Buffer.from(JSON.stringify(object)).toString('base64url');
  const now = Math.floor(Date.now()/1000);
  const claims = {
    iss:'https://token.actions.githubusercontent.com',
    aud:'https://dj-wonder-atlas.vinm286.chatgpt.site/atlas-release',repository:'tinvin/wonder-atlas',
    repository_id:env.ATLAS_ACTIONS_REPOSITORY_ID,
    workflow_ref:'tinvin/wonder-atlas/.github/workflows/atlas-content.yml@refs/heads/main',
    ref:'refs/heads/main',event_name:'workflow_dispatch',runner_environment:'github-hosted',
    environment:'wonder-atlas-production',sha:'a'.repeat(40),run_id:'987',run_number:1,run_attempt:1,
    nbf:now-1,iat:now-1,exp:now+100
  };
  async function call(path, variations={}, options={}) {
    const value = base64({alg:'RS256',kid:'fixture'})+'.'+base64({...claims,...variations});
    const signature = await crypto.subtle.sign(algorithm.name,privateKey,encode(value));
    return worker.fetch(new Request(origin+'/api/atlas-actions/'+path,{
      ...options,headers:{authorization:'Bearer '+value+'.'+Buffer.from(signature).toString('base64url')}
    }),env);
  }
  assert.equal((await call('queue',{repository_id:'1484984528'})).status,403);
  assert.equal((await call('queue',{environment:'test'})).status,403);
  const listed = await call('queue');
  assert.equal(listed.status,200);
  assert.deepEqual((await listed.json()).ids,[id]);
  assert.deepEqual(await (await call('queue/'+id)).json(),job);
  assert.equal((await call('records/any?job='+id)).status,403);
  assert.notEqual((await call('browser-preview?path=%2Fquiz-bank.js&job='+id)).status,403);
  assert.notEqual((await call('browser-preview?path=%2Freading-data.js&job='+id)).status,403);
  assert.notEqual((await call('browser-preview?path=%2Fmedia%2Freading%2Fa.svg&job='+id)).status,403);
  assert.equal((await call('browser-preview?path=%2Fquiz-data.js&job='+id)).status,403);  assert.equal((await call('browser-release?job='+id,{},{
    method:'POST',body:JSON.stringify({promote:true})
  })).status,403);

  const progress=(body,variations={})=>call('queue/'+id+'/progress',variations,{method:'POST',body:JSON.stringify(body)});
  assert.equal((await progress({stage:'images',status:'running'},{environment:'test'})).status,403);
  assert.equal((await progress({stage:'private filename',status:'running'})).status,422);
  assert.equal((await progress({stage:'images',status:'failed',reason:'private text'})).status,422);
  assert.equal((await progress({stage:'images',status:'running'})).status,200);
  let status=await (await request('publish-queue/'+id)).json();
  assert.equal(status.status,'running');
  assert.equal(status.phase,'images');
  assert.equal(status.runUrl,'https://github.com/tinvin/wonder-atlas/actions/runs/987');
  assert.equal((await progress({stage:'narration',status:'failed',reason:'command_failed'})).status,200);
  status=await (await request('publish-queue/'+id)).json();
  assert.equal(status.status,'failed');
  assert.equal(status.progress.reason,'command_failed');
  await progress({stage:'read-job',status:'running'},{run_id:'988',run_number:2});
  await progress({stage:'publish',status:'running'});
  status=await (await request('publish-queue/'+id)).json();
  assert.equal(status.phase,'read-job');
  assert.equal(status.run,'988');
  const key = '1'.repeat(64);
  const audio = new Uint8Array([4,5,6]);
  assert.equal((await call('narration/'+key,{}, {method:'PUT',body:audio})).status,200);
  assert.deepEqual(new Uint8Array(await (await call('narration/'+key)).arrayBuffer()),audio);
  const release='b'.repeat(64);
  assert.equal((await call('queue/'+id,{},{method:'POST',body:JSON.stringify({release})})).status,422);
  await bucket.put('browser/v1/releases/'+release,'{}');
  assert.equal((await call('queue/'+id,{run_id:'988',run_number:2},{
    method:'POST',body:JSON.stringify({release})
  })).status,200);
  status=await (await request('publish-queue/'+id)).json();
  assert.equal(status.status,'published');
  assert.equal(status.release,release);
  assert.equal(status.run,'988');
  assert.ok(status.finishedAt);
  assert.deepEqual(await (await request('publish-queue/'+id+'/source')).json(),job);
  assert.equal((await (await request('publish-queue?state=finished')).json()).items[0].id,id);
  assert.equal((await call('queue/'+id)).status,404);
  assert.ok(bucket.objects.has('publisher/v1/sources/'+id));
  assert.ok(bucket.objects.has('publisher/v1/receipts/'+id));
  const quiz = {kind:'quiz',name:'quiz-bank.json',source:'{}'};
  assert.equal((await request('publish-queue',{method:'POST',body:JSON.stringify(quiz)})).status,202);
  assert.equal((await request('publish-queue',{method:'POST',body:JSON.stringify({...quiz,kind:'reading',name:'reading-data.json'})})).status,202);
  assert.equal((await request('publish-queue',{method:'POST',body:JSON.stringify({...quiz,kind:'other'})})).status,422);

  // Feature narration: the publisher queues its own job, one per active release and code revision.
  const narrate=(variations={},body={kind:'narration'})=>call('queue',variations,{method:'POST',body:JSON.stringify(body)});
  assert.equal((await narrate()).status,409,'no active browser release yet');
  const active='d'.repeat(64);
  await bucket.put('browser/v1/releases/'+active,JSON.stringify({id:active,enabled:true,audience:'owner',files:{},publishedAt:new Date().toISOString()}));
  await bucket.put('browser/v1/active.json',JSON.stringify({id:active}));
  assert.equal((await narrate({},{kind:'card'})).status,403);
  assert.equal((await narrate({},{kind:'narration',source:'x'})).status,403);
  assert.equal((await narrate({environment:'test'})).status,403);
  const queued=await narrate();
  assert.equal(queued.status,202);
  const narration=await queued.json();
  assert.equal(narration.pending,true);
  assert.deepEqual(await (await narrate()).json(),narration);
  assert.notEqual((await (await narrate({sha:'e'.repeat(40)})).json()).id,narration.id,'a new revision is checked again');
  const source=await (await call('queue/'+narration.id)).json();
  assert.equal(source.kind,'narration');
  assert.deepEqual(JSON.parse(source.source),{release:active,revision:'a'.repeat(40)});
  assert.equal((await (await request('publish-queue/'+narration.id)).json()).kind,'narration');
  // It may read the explorer datasets of the release, never change them.
  assert.notEqual((await call('browser-preview?path=%2Fcutaway-data.js&job='+narration.id)).status,403);
  assert.notEqual((await call('browser-preview?path=%2Fhow-it-works-data.js&job='+narration.id)).status,403);
  assert.notEqual((await call('browser-preview?path=%2Fscale-data.js&job='+narration.id)).status,403);
  assert.notEqual((await call('browser-preview?path=%2Fvoyage-data.js&job='+narration.id)).status,403);
  assert.equal((await call('browser-release?job='+narration.id,{},{method:'POST',body:JSON.stringify({expected:active,
    changes:[{path:'/cutaway-data.js',record:'browser-'+'0'.repeat(64)}]})})).status,403);
  assert.equal((await call('queue/'+narration.id+'/progress',{},{method:'POST',body:JSON.stringify({stage:'verify-narration',status:'failed',reason:'narration_missing'})})).status,200);
  assert.equal((await call('queue/'+narration.id,{},{method:'POST',body:JSON.stringify({release:active})})).status,200);
  assert.deepEqual(await (await narrate()).json(),{id:narration.id,pending:false},'a finished check is not queued again');
});

test('historical queue receipts are visible through both agent API and owner MCP', async ()=>{
  const {request,bucket,env}=await fixture();
  env.ATLAS_EDITOR_EMAIL='owner@example.org';
  env.ATLAS_STORAGE_CUTOVER='r2';
  const job={kind:'quiz',name:'example.json',source:'{}'};
  const {id}=await (await request('publish-queue',{method:'POST',body:JSON.stringify(job)})).json();
  const release='c'.repeat(64);
  await bucket.put('publisher/v1/receipts/'+id,JSON.stringify({id,release}));
  await bucket.delete('publisher/v1/pending/'+id);
  const status=await (await request('publish-queue/'+id)).json();
  assert.equal(status.status,'published');
  assert.equal(status.release,release);
  assert.equal(status.finishedAt,undefined);
  const owner={'oai-authenticated-user-id':'test-owner','oai-authenticated-user-email':'owner@example.org'};
  const call=async(name,args)=>JSON.parse((await (await worker.fetch(new Request(origin+'/mcp',{
    method:'POST',headers:owner,body:JSON.stringify({jsonrpc:'2.0',id:1,method:'tools/call',params:{name,arguments:args}})
  }),env)).json()).result.content[0].text);
  assert.equal((await call('content_pack_status',{id})).release,release);
  assert.equal((await call('list_content_packs',{state:'finished'})).items[0].id,id);
  assert.equal((await call('retry_content_pack',{id})).status,'published');
  assert.deepEqual(await (await request('publish-queue/'+id+'/source')).json(),job);
});

test('roadmap claims are atomic, private to the holder, and reusable on release', async ()=>{
  const {request,writer,reader,bucket} = await fixture();
  const post = (operation,value,token)=>request('roadmap/'+operation,{
    method:'POST',body:JSON.stringify(value),token
  });
  const tasks = {items:[{kind:'story',id:'rainfall',title:'Rainfall',status:'planned'}],notes:{}};
  assert.equal((await post('seed',tasks)).status,200);
  assert.equal((await post('seed',tasks)).status,409);
  const selection = {kind:'story',id:'rainfall'};
  assert.equal((await post('claim',selection,reader)).status,403);
  const race = await Promise.all([post('claim',selection),post('claim',selection,writer)]);
  assert.deepEqual(race.map(result=>result.status).sort(),[200,409]);
  const winner = race[0].ok ? undefined : writer;
  const loser = race[0].ok ? writer : undefined;
  const {lease} = await race.find(result=>result.ok).json();
  const {items} = await (await request('roadmap')).json();
  assert.equal(items[0].lease.id,undefined);
  assert.equal((await post('renew',{...selection,lease:lease.id},loser)).status,409);
  assert.equal((await post('renew',{...selection,lease:lease.id},winner)).status,200);
  assert.equal((await post('release',{...selection,lease:lease.id},winner)).status,200);
  const next = await (await post('claim',selection,loser)).json();
  const release = '2'.repeat(64);
  await bucket.put('browser/v1/releases/'+release,'{}');
  assert.equal((await post('complete',{...selection,lease:next.lease.id,release},loser)).status,200);
  assert.equal((await post('claim',selection,winner)).status,409);
});

test('structure-only changes add hubs, move sections, and retain stable links',()=>{
  const section = {id:'water',parent:null,title:'Water',shelves:[{title:'Basics',cards:[{id:'humidity'}]}]};
  const taxonomy = {roots:['water'],children:{},hubs:[],parents:{water:null},aliases:{previous:'water'}};
  const bundle = 'const atlasContentSections = '+JSON.stringify([section],null,2)+';\n' +
    'const atlasTaxonomy = '+JSON.stringify(taxonomy,null,2)+';\n';
  const input = {kind:'structure',structure:{
    hubs:[{id:'science',title:'Science',cover:'water'}],routes:[{id:'water',parent:'science'}],
    shelves:[{section:'water',name:'Basics',title:'Start here'}],aliases:{'water-cycle':'water'}
  }};
  const result = new Function(updateContent(bundle,input)+'return {atlasTaxonomy, atlasContentSections};')();
  assert.equal(result.atlasTaxonomy.parents.water,'science');
  assert.equal(result.atlasTaxonomy.aliases.previous,'water');
  assert.equal(result.atlasTaxonomy.aliases['water-cycle'],'water');
  assert.equal(result.atlasContentSections[0].shelves[0].cards[0].id,'humidity');
  assert.equal(result.atlasContentSections[0].shelves[0].title,'Start here');
});

test('a card moves between sections and an emptied section is retired with a redirect',()=>{
  const card = (id)=>({id,title:id,description:'d',narrationFile:id+'.mp3'});
  const sections = [
    {id:'north',parent:null,title:'North',shelves:[{title:'A',cards:[card('one'),card('two')]}]},
    {id:'south',parent:null,title:'South',shelves:[{title:'B',cards:[card('three')]}]},
    {id:'combined',parent:null,title:'Combined',shelves:[{title:'C',cards:[card('four')]}]}
  ];
  const taxonomy = {roots:['north','south','combined'],children:{},hubs:[],aliases:{old:'south'},
    parents:{north:null,south:null,combined:null},titles:{south:'South'},shelves:{south:[{title:'B',from:['B']}]}};
  const bundle = 'const atlasContentSections = '+JSON.stringify(sections,null,2)+';\n' +
    'const atlasTaxonomy = '+JSON.stringify(taxonomy,null,2)+';\n';
  const move = (id,from)=>({id,section:'combined',shelf:'C',move:true,item:card(id)});
  const run = input=>new Function(updateContent(bundle,input)+'return {atlasTaxonomy, atlasContentSections};')();
  assert.throws(()=>run({kind:'card',changes:[{...move('three'),move:undefined}]}),/already on another shelf/);
  assert.throws(()=>run({kind:'card',changes:[move('three')]}),/no cards|at least one card/);
  assert.throws(()=>run({kind:'card',changes:[move('three')],structure:{removeSections:[{id:'north',redirect:'combined'}]}}),/no cards left/);
  assert.throws(()=>run({kind:'card',changes:[move('three')],structure:{removeSections:[{id:'south'}]}}),/redirect/);
  const result = run({kind:'card',changes:[move('three')],
    structure:{removeSections:[{id:'south',redirect:'combined'}]}});
  assert.deepEqual(result.atlasContentSections.map(section=>section.id),['north','combined']);
  assert.deepEqual(result.atlasContentSections[1].shelves[0].cards.map(entry=>entry.id),['four','three']);
  assert.equal(result.atlasTaxonomy.parents.south,undefined);
  assert.deepEqual(result.atlasTaxonomy.roots,['north','combined']);
  assert.equal(result.atlasTaxonomy.aliases.south,'combined');
  assert.equal(result.atlasTaxonomy.aliases.old,'combined');
  assert.equal(result.atlasTaxonomy.titles.south,undefined);
});

test('a structure layout regroups and orders cards without redating them, and can empty a section into a hub',()=>{
  const card = id=>({id,title:id,updatedAt:'2026-01-01T00:00:00Z'});
  const sections = [
    {id:'guide',parent:null,title:'Guide',featured:['g1'],shelves:[{title:'All',cards:[card('g1'),card('g2')]}]},
    {id:'part',parent:'guide',title:'Part',featured:['p1'],shelves:[{title:'One',cards:[card('p1')]},{title:'Two',cards:[card('p2')]}]}
  ];
  const taxonomy = {roots:['guide'],children:{guide:['part']},hubs:[],aliases:{},parents:{guide:null,part:'guide'},titles:{},shelves:{}};
  const bundle = 'const atlasContentSections = '+JSON.stringify(sections,null,2)+';\n'+
    'const atlasTaxonomy = '+JSON.stringify(taxonomy,null,2)+';\n';
  const run = structure=>new Function(updateContent(bundle,{kind:'structure',structure},'2026-02-02T00:00:00Z')+'return {atlasTaxonomy, atlasContentSections};')();
  const shelves = [{title:'First',cards:['g1','p1']},{title:'Two',cards:['g2','p2']}];
  const result = run({hubs:[{id:'guide-hub',title:'Guide',cover:'part',order:0}],routes:[{id:'part',parent:'guide-hub'}],
    layout:[{section:'part',shelves}],removeSections:[{id:'guide',redirect:'guide-hub'}]});
  assert.deepEqual(result.atlasContentSections.map(section=>section.id),['part']);
  const part = result.atlasContentSections[0];
  assert.deepEqual(part.shelves.map(shelf=>[shelf.title,...shelf.cards.map(entry=>entry.id)]),[['First','g1','p1'],['Two','g2','p2']]);
  assert.deepEqual(part.featured,['p1']);
  assert.ok(part.shelves.every(shelf=>shelf.cards.every(entry=>entry.updatedAt==='2026-01-01T00:00:00Z')));
  assert.deepEqual(result.atlasTaxonomy.roots,['guide-hub']);
  assert.equal(result.atlasTaxonomy.aliases.guide,'guide-hub');
  assert.throws(()=>run({layout:[{section:'part',shelves:[{title:'One',cards:['p1']}]}]}),/leaves out card p2/);
  assert.throws(()=>run({layout:[{section:'part',shelves:[{title:'One',cards:['p1','p1','p2']}]}]}),/repeated card/);
  assert.throws(()=>run({layout:[{section:'part',shelves}]}),/at least one card/);
});

test('structure can reorder the shelf layout of an older route',()=>{
  const section = {id:'water',parent:null,title:'Water',shelves:[{title:'Basics',cards:[{id:'humidity'}]}]};
  const taxonomy = {roots:['water','legacy'],children:{},hubs:[],parents:{water:null,legacy:null},aliases:{},
    shelves:{}};
  const bundle = 'const atlasContentSections = '+JSON.stringify([section],null,2)+';\n' +
    'const atlasTaxonomy = '+JSON.stringify(taxonomy,null,2)+';\n';
  const layout = [{title:'Big',from:['Large']},{title:'Small',from:['Tiny']}];
  const result = new Function(updateContent(bundle,{kind:'structure',structure:{legacyShelves:{legacy:layout}}})+
    'return {atlasTaxonomy};')();
  assert.deepEqual(result.atlasTaxonomy.shelves.legacy,layout);
});

test('scoped roadmap notes retain other scopes and release reasons',async()=>{
  const {request,writer,reader}=await fixture();
  const post=(path,value,token)=>request(path,{method:'POST',body:JSON.stringify(value),token});
  const selection={kind:'story',id:'rainfall'};
  await post('roadmap/seed',{items:[{...selection,title:'Rainfall',status:'planned'}],notes:{series:{guide:'old'},stories:{guide:'keep'}}});
  const input={scope:'series',expected:{guide:'old'},notes:{guide:'new'}};
  assert.equal((await post('roadmap/notes',input,reader)).status,403);
  assert.equal((await post('roadmap/notes',input,writer)).status,200);
  assert.equal((await post('roadmap/notes',input,writer)).status,412);
  const {lease}=await (await post('roadmap/claim',selection,writer)).json();
  assert.equal((await post('roadmap/release',{...selection,lease:lease.id,reason:'Missing source'},writer)).status,200);
  const result=await (await request('roadmap')).json();
  assert.deepEqual(result.notes,{series:{guide:'new'},stories:{guide:'keep'}});
  assert.equal(result.items[0].lastRelease.reason,'Missing source');
  assert.equal(result.items[0].lease,undefined);
});

test('roadmap removal keeps a tombstone and spares claimed or finished tasks',async()=>{
  const {request,writer,reader}=await fixture();
  const post=(operation,value,token)=>request('roadmap/'+operation,{method:'POST',body:JSON.stringify(value),token});
  const items=['spare','taken','extra'].map(id=>({kind:'tranche',id,title:id,status:'planned'}));
  await post('seed',{items,notes:{}});
  await post('claim',{kind:'tranche',id:'taken'},writer);
  const drop={kind:'tranche',id:'extra',reason:'Duplicate of spare'};
  assert.equal((await post('remove',drop,reader)).status,403);
  assert.equal((await post('remove',{kind:'tranche',id:'extra'},writer)).status,422);
  assert.equal((await post('remove',{kind:'tranche',id:'taken',reason:'x'},writer)).status,409);
  assert.equal((await post('remove',{kind:'story',id:'extra',reason:'x'},writer)).status,404);
  assert.equal((await post('remove',drop,writer)).status,200);
  assert.equal((await post('remove',drop,writer)).status,404);
  const plan=await (await request('roadmap')).json();
  assert.deepEqual(plan.items.map(item=>item.id),['spare','taken']);
  assert.equal(plan.removed[0].id,'extra');
  assert.equal(plan.removed[0].removed.reason,'Duplicate of spare');
  assert.equal((await post('claim',{kind:'tranche'},writer)).status,200);
  assert.equal((await post('claim',{kind:'tranche'},writer)).status,404);
});

test('maintainer cancellation is terminal and preserves source',async()=>{
  const {request,writer,bucket}=await fixture();
  const body=JSON.stringify({kind:'card',name:'river.md',source:'example'});
  const {id}=await (await request('publish-queue',{method:'POST',body})).json();
  const path='publish-queue/'+id+'/cancel';
  const cancel={method:'POST',body:JSON.stringify({reason:'Superseded'})};
  assert.equal((await request(path,{...cancel,token:writer})).status,403);
  assert.equal((await request(path,cancel)).status,200);
  assert.equal((await (await request('publish-queue/'+id)).json()).status,'cancelled');
  assert.ok(bucket.objects.has('publisher/v1/sources/'+id));
  await request('publish-queue',{method:'POST',body});
  assert.equal(bucket.objects.has('publisher/v1/pending/'+id),false);
});

test('frontend CD is independent of content and accepts only complete code shell',async()=>{
  const {env,bucket}=await fixture();
  const {publishFrontend,frontendAsset}=await import('../worker/frontend.mjs');
  env.ATLAS_FRONTEND_CD='1';
  const release='a'.repeat(64);
  await bucket.put('browser/v1/active.json',JSON.stringify({id:release}));
  await bucket.put('browser/v1/releases/'+release,JSON.stringify({id:release,enabled:true,audience:'owner',files:{}}));
  const identity={sha:'d'.repeat(40),run_number:10};
  const html='<time id="site-build" datetime="2026-01-01T00:00:00Z"></time>';
  const sw='var ATLAS_SHELL = ["/","/app.js"];\nvar ATLAS_BUILD = "2026-01-01";\nvar ATLAS_MANIFEST = "/offline-manifest.json";';
  const files={'/index.html':html,'/sw.js':sw,'/app.js':'console.log("sample");'};
  for (const path of ['/atlas-content.js','/scale-data.js','/cutaway-data.js','/how-it-works-data.js','/example-data.js']) {
    await assert.rejects(publishFrontend(env,identity,{files:{...files,[path]:'private'}}),/Invalid code-only/);
  }
  await assert.rejects(publishFrontend(env,identity,{files:{'/index.html':html,'/sw.js':sw}}),/Missing frontend shell asset/);
  assert.equal((await publishFrontend(env,identity,{files})).sha,identity.sha);
  assert.equal(await (await frontendAsset(new Request(origin+'/app.js'),env,'/app.js')).text(),files['/app.js']);
  assert.equal((await (await bucket.get('browser/v1/active.json')).json()).id,release);
  env.ATLAS_FRONTEND_CD='0';
  assert.equal(await frontendAsset(new Request(origin+'/app.js'),env,'/app.js'),null);
});

test('optional feature bundles do not block an otherwise complete shell',async()=>{
  const {BrowserProjection}=await import('../worker/content-store/browser.mjs');
  const html='<time id="site-build" datetime="2026-01-01T00:00:00Z"></time><script src="quiz-bank.js"></script><script src="scale-data.js"></script><script src="cutaway-data.js"></script>';
  const sw='var ATLAS_SHELL = ["/","/quiz-bank.js","/scale-data.js","/cutaway-data.js"];\nvar ATLAS_BUILD = "2026-01-01";\nvar ATLAS_MANIFEST = "/offline-manifest.json";';
  const projection=new BrowserProjection();
  projection.verifyShell(html,sw,{});
  projection.active=async()=>({enabled:true,audience:'public',files:{},publishedAt:'2026-01-02T00:00:00Z'});
  const rendered=await projection.fetch(new Request(origin+'/'), '/', async()=>new Response(html));
  assert.doesNotMatch(await rendered.text(),/(?:quiz-bank|cutaway-data|scale-data)\.js/);
  const service=await projection.fetch(new Request(origin+'/sw.js'),'/sw.js',async()=>new Response(sw));
  assert.doesNotMatch(await service.text(),/(?:quiz-bank|cutaway-data|scale-data)\.js/);
});

test('visual explorer scripts are versioned with their R2 release in HTML and offline shell',async()=>{
  const {BrowserProjection,contentPath}=await import('../worker/content-store/browser.mjs');
  const paths=['/scale-data.js','/cutaway-data.js','/how-it-works-data.js'];
  const html='<time id="site-build" datetime="2026-01-01T00:00:00Z"></time>'+paths.map(p=>'<script src="'+p.slice(1)+'"></script>').join('');
  const sw='var ATLAS_SHELL = '+JSON.stringify(['/',...paths])+';\nvar ATLAS_BUILD = "2026-01-01";\nvar ATLAS_MANIFEST = "/offline-manifest.json";';
  const files=Object.fromEntries(paths.map(p=>[p,{hash:'a'.repeat(64)}]));
  const projection=new BrowserProjection();
  projection.verifyShell(html,sw,files);
  projection.active=async()=>({enabled:true,audience:'owner',files,publishedAt:'2026-01-02T00:00:00Z'});
  const page=await (await projection.fetch(new Request(origin+'/'), '/', async()=>new Response(html),true)).text();
  const service=await (await projection.fetch(new Request(origin+'/sw.js'),'/sw.js',async()=>new Response(sw),true)).text();
  for(const path of paths){
    assert.ok(contentPath(path));
    assert.ok(page.includes(path.slice(1)+'?v='+'a'.repeat(12)));
    assert.ok(service.includes(path+'?v='+'a'.repeat(12)));
  }
  assert.equal((await projection.fetch(new Request(origin+'/'), '/', async()=>new Response(html))).status,403);
});

// Regression: the narration step failed at publish (HTTP 412) whenever another publisher put a release
// live while its clips uploaded, which takes minutes for a release's worth of clips. This drives the
// real publisher job against the real Worker routes and catalog, with a competing publication landing
// during every upload, and checks every feature line ends up recorded without losing that publication.
test('feature narration publishes through the Worker while other releases go live', async t => {
  const {env, bucket} = await fixture();
  const {BrowserProjection} = await import('../worker/content-store/browser.mjs');
  const {publishJob, narrateFeatures} = await import('./atlas-actions-publish.mjs');
  env.ATLAS_ACTIONS_REPOSITORY_ID = '9999999999';
  const shell = new Map([
    ['/__atlas_baseline/', '<time id="site-build" datetime="2026-01-01T00:00:00.000Z"></time>'],
    ['/__atlas_baseline/sw.js', 'var ATLAS_BUILD = "2026-01-01T00:00:00.000Z";\n' +
      'var ATLAS_MANIFEST = "/offline-manifest.json?v=old";\nvar ATLAS_SHELL = ["/"];']
  ]);
  env.ASSETS = {fetch: async request => {
    const value = shell.get(new URL(request.url).pathname);
    return new Response(value ?? null, {status: value ? 200 : 404});
  }};
  const storage = r2Store(bucket), catalog = new Catalog(storage), projection = new BrowserProjection(storage, catalog);
  await catalog.mutate('publisher-pronunciation', null, 'fixture', {document: {kind: 'asset', visibility: 'restricted',
    provenance: {source: 'fixture'}, data: {entries: []}, media: []}});
  const taxonomy = {roots: ['hub-meadow'], parents: {'shelf-route': 'hub-meadow'}, aliases: {}, titles: {'hub-meadow': 'Meadow'}, hubs: []};
  const sections = [{id: 'shelf-route', title: 'Pond Life', shelves: [{title: 'Little Swimmers', cards: [{id: 'card-newt', title: 'Newt'}]}]}];
  const content = 'const atlasSectionNarration = {};\nconst atlasHeadingNarration = {};\nconst atlasSupplementalNarration = {};\n' +
    'const atlasContentSections = ' + JSON.stringify(sections) + ';\nconst atlasTaxonomy = ' + JSON.stringify(taxonomy) + ';\n';
  const files = {};
  for (const [path, text] of [['/atlas-content.js', content], ['/stories-data.js', 'window.WonderStoryData = [\n];\n']]) {
    const bytes = encode(text), hash = await sha256(bytes);
    await catalog.upload(hash, bytes);
    files[path] = {hash, bytes: bytes.length, type: 'text/plain'};
  }
  await projection.save(null, {files, actor: 'fixture', enabled: true, audience: 'public'});

  // Another publisher (Learn to Read clips, a content agent) puts a release live during each upload.
  const competing = [];
  async function competingRelease() {
    const path = '/audio/other-' + competing.length + '.mp3', bytes = encode(path), hash = await sha256(bytes);
    const record = 'browser-' + await sha256(encode(path.slice(1)));
    await catalog.upload(hash, bytes);
    await catalog.mutate(record, null, 'other', {document: {kind: 'asset', visibility: 'public', provenance: {source: 'other'},
      data: {path}, media: [{hash, type: 'audio/mpeg', bytes: bytes.length}]}});
    await projection.publish((await projection.active()).id, [{path, record}], 'other', false);
    competing.push(path);
  }

  const algorithm = {name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256', modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1])};
  const {publicKey, privateKey} = await crypto.subtle.generateKey(algorithm, true, ['sign', 'verify']);
  const jwk = {...await crypto.subtle.exportKey('jwk', publicKey), kid: 'fixture'};
  const base64 = object => Buffer.from(JSON.stringify(object)).toString('base64url');
  async function identity() {
    const now = Math.floor(Date.now() / 1000);
    const value = base64({alg: 'RS256', kid: 'fixture'}) + '.' + base64({iss: 'https://token.actions.githubusercontent.com',
      aud: 'https://dj-wonder-atlas.vinm286.chatgpt.site/atlas-release', repository: 'tinvin/wonder-atlas',
      repository_id: env.ATLAS_ACTIONS_REPOSITORY_ID, workflow_ref: 'tinvin/wonder-atlas/.github/workflows/atlas-content.yml@refs/heads/main',
      ref: 'refs/heads/main', event_name: 'workflow_dispatch', runner_environment: 'github-hosted',
      environment: 'wonder-atlas-production', sha: 'a'.repeat(40), run_id: '987', run_number: 1, run_attempt: 1,
      nbf: now - 1, iat: now - 1, exp: now + 300});
    return value + '.' + Buffer.from(await crypto.subtle.sign(algorithm.name, privateKey, encode(value))).toString('base64url');
  }
  const site = 'https://dj-wonder-atlas.vinm286.chatgpt.site/';
  let audioRecords = 0, cached = 0;
  t.mock.method(globalThis, 'fetch', async (url, {signal, redirect, ...init} = {}) => {
    url = String(url);
    if (url.startsWith('https://token.invalid/')) return Response.json({value: await identity()});
    if (url === 'https://token.actions.githubusercontent.com/.well-known/jwks') return Response.json({keys: [jwk]});
    assert.ok(url.startsWith(site + 'api/atlas-actions/'), 'unexpected request');
    const {pathname} = new URL(url);
    // Every clip is in the narration cache, so nothing is synthesized here.
    if (/\/narration\/[a-f0-9]{64}$/.test(pathname) && (init.method ?? 'GET') === 'GET') {
      // Recording takes minutes too: another release goes live before the first job publishes.
      if (++cached === 1) await competingRelease();
      return new Response('clip ' + pathname);
    }
    if (init.method === 'PUT' && /\/records\/browser-/.test(pathname) && JSON.parse(init.body).data.path.startsWith('/audio/') &&
        ++audioRecords % 10 === 0) await competingRelease();
    return worker.fetch(new Request(url, init), env);
  });
  t.mock.method(console, 'log', () => {});
  t.mock.method(console, 'warn', () => {});
  const failures = [];
  t.mock.method(console, 'error', (...parts) => failures.push(parts.join(' ')));
  process.env.ACTIONS_ID_TOKEN_REQUEST_URL = 'https://token.invalid/request';
  process.env.ACTIONS_ID_TOKEN_REQUEST_TOKEN = 'fixture';
  t.after(() => {
    delete process.env.ACTIONS_ID_TOKEN_REQUEST_URL;
    delete process.env.ACTIONS_ID_TOKEN_REQUEST_TOKEN;
  });
  const queue = async () => (await fetch(site + 'api/atlas-actions/queue', {method: 'POST', body: JSON.stringify({kind: 'narration'}),
    headers: {authorization: 'Bearer ' + await identity(), 'content-type': 'application/json'}})).json();
  let jobs = 0;
  const done = await narrateFeatures({queue, run: async id => { jobs++; return publishJob(id); }, log: {log() {}, error: message => failures.push(message)}});
  if (!done) process.exitCode = undefined;
  assert.deepEqual(failures, []);
  assert.equal(done, true);
  assert.ok(jobs >= 2 && competing.length >= 2, 'more than one release of clips, each racing another publication');
  const active = await projection.active();
  for (const path of competing) assert.ok(active.files[path], 'a concurrent publication is kept');
  const live = new TextDecoder().decode(await new Response((await catalog.openBlob(active.files['/atlas-content.js'].hash)).body).arrayBuffer());
  const published = JSON.parse(live.slice(live.indexOf('const atlasSupplementalNarration = ') + 35, live.indexOf(';\nconst atlasContentSections')));
  for (const file of Object.values(published)) assert.ok(active.files['/audio/' + file], 'every clip is in the release');
  assert.match(live, /"Little Swimmers": "heading-[a-f0-9]{12}\.mp3"/);
  assert.match(live, /"hub-meadow": "section-[a-f0-9]{12}\.mp3"/);
});
