const root = 'catalog/v2/';
const headKey = root + 'head.json';
const revisionKey = hash => root + 'revisions/' + hash;
const blobKey = hash => root + 'blobs/' + hash;
const snapshotKey = id => root + 'backups/' + id;
const encoder = new TextEncoder();
export const digestPattern = /^[0-9a-f]{64}$/;
export const idPattern = /^[a-z0-9][a-z0-9_-]{0,95}$/;
export const assetTypes = new Set(['image/png', 'image/jpeg', 'image/webp', 'image/avif', 'image/gif',
  'image/svg+xml', 'audio/mpeg', 'audio/mp4', 'audio/ogg', 'video/mp4', 'text/plain',
  'application/json', 'application/octet-stream']);

export class ContentError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

export function check(condition, status, message) {
  if (!condition) throw new ContentError(status, message);
}

export async function sha256(bytes) {
  const hash = await crypto.subtle.digest('SHA-256', bytes);
  return Array.from(new Uint8Array(hash), byte => byte.toString(16).padStart(2, '0')).join('');
}

async function immutable(storage, key, bytes) {
  await storage.put(key, bytes, null);
}

function validateText(text, length) {
  return typeof text === 'string' && text.trim().length > 0 && text.length <= length;
}

function validateDocument(input) {
  check(input && typeof input === 'object' && !Array.isArray(input), 422, 'Record required.');
  const {kind, visibility, license, provenance, data, media} = input;
  check(['card', 'story', 'section', 'quiz', 'reading', 'roadmap', 'asset', 'legacy'].includes(kind),
    422, 'Unknown record kind.');
  check(['restricted', 'public'].includes(visibility), 422, 'Choose a visibility.');
  check(license && (license.id === 'unreviewed' || validateText(license.id, 120)) &&
    (license.source === undefined || validateText(license.source, 2048)) &&
    (license.attribution === undefined || validateText(license.attribution, 2000)),
    422, 'Licensing metadata required.');
  check(provenance && validateText(provenance.source, 2048) &&
    (provenance.model === undefined || validateText(provenance.model, 120)) &&
    (provenance.generatedAt === undefined || Number.isFinite(Date.parse(provenance.generatedAt))),
    422, 'Provenance source required.');
  check(visibility !== 'public' || (license.id !== 'unreviewed' &&
    validateText(license.source, 2048) && validateText(license.attribution, 2000)),
    422, 'Public records require reviewed licensing, source and attribution.');
  check(Array.isArray(media) && media.length <= 250 &&
    media.every(item => item && typeof item.hash === 'string' && digestPattern.test(item.hash) &&
      assetTypes.has(item.type) && Number.isSafeInteger(item.bytes) && item.bytes > 0),
    422, 'Invalid media references.');
  check(data !== undefined, 422, 'Record data required.');
  return {kind, visibility, license, provenance, data, media};
}

export class Catalog {
  constructor(storage) {
    this.storage = storage;
  }

  async head() {
    const object = await this.storage.get(headKey);
    const state = object ? await object.json() : {records: {}, backups: {}};
    return {state, version: object?.version ?? null};
  }

  async swap(version, state) {
    // Always change the ETag, including after releasing a maintenance lock.
    const next = {...state, generation: crypto.randomUUID()};
    return this.storage.put(headKey, JSON.stringify(next), version);
  }

  async revision(hash) {
    const object = await this.storage.get(revisionKey(hash));
    check(object, 503, 'A catalog revision is unavailable.');
    return object.json();
  }

  async find(id, target, state) {
    let current = Object.hasOwn(state.records, id) ? state.records[id] : null;
    while (current) {
      const revision = await this.revision(current);
      if (!target || target === current) return {hash: current, revision};
      current = revision.parent;
    }
    return null;
  }

  async upload(hash, bytes) {
    check(await sha256(bytes) === hash, 422, 'Media checksum mismatch.');
    await immutable(this.storage, blobKey(hash), bytes);
    return {hash, bytes: bytes.byteLength};
  }

  async seedLegacy(entries, actor) {
    const created = new Date().toISOString();
    const revisions = await Promise.all(entries.map(async input => {
      const document = validateDocument(input.document);
      const stored = await this.upload(input.media.hash, input.bytes);
      check(stored.bytes === input.media.bytes, 422, 'Legacy asset length changed.');
      const revision = {id: input.id, parent: null, document, actor, createdAt: created};
      const bytes = encoder.encode(JSON.stringify(revision));
      const hash = await sha256(bytes);
      return {id: input.id, document, hash, bytes};
    }));
    for (let retry = 0; retry < 5; retry++) {
      const {state, version} = await this.head();
      check(!state.maintenance, 503, 'Catalog maintenance in progress.');
      const updates = await Promise.all(revisions.map(async entry => {
        const prior = Object.hasOwn(state.records, entry.id) ? state.records[entry.id] : null;
        if (prior) {
          const old = await this.revision(prior);
          check(JSON.stringify(old.document) === JSON.stringify(entry.document), 412, 'Legacy record changed.');
          return null;
        }
        const [media] = entry.document.media;
        const object = await this.storage.get(blobKey(media.hash), {offset: 0, length: 1});
        check(object?.size === media.bytes, 409, 'Legacy media was collected. Retry this batch.');
        await object.body?.cancel();
        await immutable(this.storage, revisionKey(entry.hash), entry.bytes);
        return [entry.id, entry.hash];
      }));
      const additions = Object.fromEntries(updates.filter(Boolean));
      if (!Object.keys(additions).length || await this.swap(version, {...state, records: {...state.records, ...additions}})) {
        return {verified: entries.length, created: Object.keys(additions).length};
      }
    }
    throw new ContentError(409, 'Catalog busy. Retry this legacy batch.');
  }

  async record(id, version) {
    const {state} = await this.head();
    const result = await this.find(id, version, state);
    check(result && (version || result.revision.document !== null), 404, 'Record not found.');
    return result;
  }

  async mutate(id, expected, actor, action) {
    for (let attempt = 0; attempt < 5; attempt++) {
      const {state, version} = await this.head();
      check(!state.maintenance, 503, 'Catalog maintenance in progress.');
      const current = Object.hasOwn(state.records, id) ? state.records[id] : null;
      check(current === expected, 412, 'Record version changed.');
      let document;
      if (action.rollback) {
        const old = await this.find(id, action.rollback, state);
        check(old, 404, 'Rollback revision not found.');
        document = old.revision.document;
      } else if (action.delete) {
        check(current && (await this.revision(current)).document, 404, 'Record not found.');
        document = null;
      } else {
        document = validateDocument(action.document);
      }
      if (current) {
        const previous = await this.revision(current);
        if (JSON.stringify(previous.document) === JSON.stringify(document)) {
          return {hash: current, revision: previous};
        }
      }
      // Readers may fetch media only via a committed record. Check every referenced object.
      const references = new Map(document?.media.map(item => [item.hash, item.bytes]));
      for (const [hash, bytes] of references) {
        const object = await this.storage.get(blobKey(hash), {offset: 0, length: 1});
        check(object?.size === bytes, 422, 'Media missing or size mismatch: ' + hash);
        await object.body?.cancel();
      }
      const revision = {id, parent: current, document, actor, createdAt: new Date().toISOString()};
      const content = encoder.encode(JSON.stringify(revision));
      const hash = await sha256(content);
      await immutable(this.storage, revisionKey(hash), content);
      if (await this.swap(version, {...state, records: {...state.records, [id]: hash}})) {
        return {hash, revision};
      }
    }
    throw new ContentError(409, 'Catalog busy. Retry your edit.');
  }

  async openBlob(hash, range) {
    return this.storage.get(blobKey(hash), range);
  }

  async media(id, version, hash) {
    const entry = await this.record(id, version);
    const reference = entry.revision.document?.media.find(item => item.hash === hash);
    check(reference, 404, 'Media not found.');
    return {reference};
  }

  async keys(prefix) {
    const objects = [];
    let cursor;
    do {
      const page = await this.storage.list(prefix, cursor);
      objects.push(...page.objects);
      cursor = page.cursor;
      check(objects.length <= 30000, 503, 'Catalog operation exceeds the supported inventory size.');
    } while (cursor);
    return objects;
  }

  async stats() {
    const {state} = await this.head();
    const objects = await this.keys(root);
    return {recordHeads: Object.keys(state.records).length, backups: Object.keys(state.backups).length,
      objects: objects.length, bytes: objects.reduce((total, object) => total + object.size, 0)};
  }

  async backup(actor) {
    const {state, version} = await this.head();
    check(!state.maintenance, 503, 'Catalog maintenance in progress.');
    const id = crypto.randomUUID();
    const manifest = {format: 2, id, actor, createdAt: new Date().toISOString(), records: state.records};
    await immutable(this.storage, snapshotKey(id), JSON.stringify(manifest));
    check(await this.swap(version, {...state, backups: {...state.backups, [id]: manifest.createdAt}}),
      409, 'Catalog changed during backup. Retry.');
    return manifest;
  }

  async snapshot(id) {
    const {state} = await this.head();
    check(Object.hasOwn(state.backups, id), 404, 'Backup not found.');
    const object = await this.storage.get(snapshotKey(id));
    check(object, 503, 'Backup manifest unavailable.');
    return object.json();
  }

  async collect({apply = false, graceMs = 86_400_000} = {}) {
    const {state, version} = await this.head();
    check(!state.maintenance, 503, 'Catalog maintenance in progress.');
    const lock = apply ? await this.swap(version, {...state, maintenance: true}) : null;
    if (apply) check(lock, 409, 'Catalog changed before collection. Retry.');
    try {
      const live = new Set([headKey]);
      const pending = new Set(Object.values(state.records));
      for (const id of Object.keys(state.backups)) {
        live.add(snapshotKey(id));
        const snapshot = await this.storage.get(snapshotKey(id));
        check(snapshot, 503, 'Backup manifest unavailable.');
        for (const hash of Object.values((await snapshot.json()).records)) pending.add(hash);
      }
      for (const hash of pending) {
        if (live.has(revisionKey(hash))) continue;
        live.add(revisionKey(hash));
        const revision = await this.revision(hash);
        if (revision.parent) pending.add(revision.parent);
        for (const item of revision.document?.media ?? []) live.add(blobKey(item.hash));
      }
      const cutoff = Date.now() - graceMs;
      const candidates = (await this.keys(root)).filter(object =>
        !live.has(object.key) && Number(object.uploaded) < cutoff);
      if (apply) {
        for (let offset = 0; offset < candidates.length; offset += 100) {
          await this.storage.delete(candidates.slice(offset, offset + 100).map(object => object.key));
        }
      }
      return {objects: candidates.length, bytes: candidates.reduce((sum, object) => sum + object.size, 0),
        applied: apply};
    } finally {
      if (lock) check(await this.swap(lock, state), 503, 'Catalog maintenance lock could not be released.');
    }
  }
}
