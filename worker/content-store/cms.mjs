// Content manager operations: remove cards or stories from the live browser release, and keep a
// private log of what was removed (with the full items) so anything can be restored by republishing.
import {BrowserProjection} from './browser.mjs';
import {check, ContentError, digestPattern, sha256} from './catalog.mjs';
import {removableKinds, removeItems, RemovalError} from './bundle-edit.mjs';

const logPrefix = 'cms/v1/removed/';
const encoder = new TextEncoder();
const attempts = 5;

async function readBundle(storage, catalog, file) {
  const object = file.record
    ? await catalog.openBlob(file.hash)
    : file.shard && await storage.get('release/shards/' + file.shard, {offset: file.offset, length: file.bytes});
  check(object?.body, 503, 'Live data bundle unavailable.');
  return new Response(object.body).text();
}

export async function removeContent(storage, catalog, input, actor, verify) {
  const {expected, kind, ids} = input ?? {};
  const reason = typeof input?.reason === 'string' ? input.reason.trim().slice(0, 500) : '';
  check(typeof expected === 'string' && digestPattern.test(expected), 422, 'Expected release ID required.');
  check(Object.hasOwn(removableKinds, kind), 422, 'Only cards and stories can be removed here.');
  const path = removableKinds[kind];
  const browser = new BrowserProjection(storage, catalog);
  for (let attempt = 1; ; attempt++) {
    const active = await browser.active();
    check(active?.enabled, 409, 'No live browser release.');
    // The caller reviewed one release; a removal merges onto whichever release is live when it lands.
    if (attempt === 1) check(active.id === expected, 412, 'The live release changed. Reload and review again.');
    const file = active.files[path];
    check(file, 503, 'Live data bundle unavailable.');
    let edit;
    try {
      edit = removeItems(await readBundle(storage, catalog, file), kind, ids);
    } catch (error) {
      if (error instanceof RemovalError) throw new ContentError(422, error.message);
      if (error?.message === 'Unrecognized generated data format.') throw new ContentError(422, error.message);
      throw error;
    }
    const bytes = encoder.encode(edit.source);
    const hash = await sha256(bytes);
    await catalog.upload(hash, bytes);
    const record = file.record ?? 'browser-' + await sha256(encoder.encode(path.slice(1)));
    const {state} = await catalog.head();
    const current = Object.hasOwn(state.records, record) ? state.records[record] : null;
    const prior = current && (await catalog.revision(current)).document;
    const document = {
      kind: 'asset',
      visibility: prior?.visibility ?? (active.audience === 'owner' ? 'restricted' : 'public'),
      ...(prior?.license ? {license: prior.license} : {}),
      provenance: {source: 'content-manager removal', generatedAt: new Date().toISOString()},
      data: {path},
      media: [{hash, type: 'text/plain', bytes: bytes.length}]
    };
    const saved = await catalog.mutate(record, current, actor, {document});
    let release;
    try {
      release = await browser.publish(active.id, [{path, record, revision: saved.hash}], actor, false, verify);
    } catch (error) {
      if (error instanceof ContentError && [409, 412].includes(error.status) && attempt < attempts) continue;
      throw error;
    }
    const removedAt = new Date().toISOString();
    const log = {removedAt, actor, kind, reason, release: release.id, previousRelease: active.id, items: edit.removed};
    const key = logPrefix + removedAt.replace(/[:.]/g, '-') + '-' + crypto.randomUUID().slice(0, 8) + '.json';
    await storage.put(key, JSON.stringify(log), null);
    return {release: release.id, previousRelease: active.id, kind, removed: edit.removed.map(entry => entry.id), log: key};
  }
}

// The most recent removals, newest first, with the removed items so they can be restored.
export async function listRemoved(storage, limit = 50) {
  const keys = [];
  let cursor;
  do {
    const page = await storage.list(logPrefix, cursor);
    keys.push(...page.objects.map(object => object.key));
    cursor = page.cursor;
  } while (cursor);
  const recent = keys.sort().reverse().slice(0, limit);
  return Promise.all(recent.map(async key => ({key, ...await (await storage.get(key)).json()})));
}
