import {contentPath} from './browser.mjs';
import {check, sha256} from './catalog.mjs';

const enc = new TextEncoder();
const batchSize = 10;
const limit = 16 * 1024 * 1024;

export async function adoptLegacy(bucket, catalog, input, actor) {
  const active = await bucket.get('release/active.json');
  check(active, 503, 'No legacy release inventory exists.');
  const release = await active.json();
  check(input && input.source === release.source, 412, 'Pin the current legacy release source.');
  const inventory = Object.keys(release.files).filter(contentPath).sort();
  const offset = input.offset ?? 0;
  check(Number.isSafeInteger(offset) && offset >= 0 && offset <= inventory.length, 422, 'Invalid migration offset.');
  const source = 'legacy-release:' + release.source;
  const paths = [];
  let size = 0;
  for (const path of inventory.slice(offset, offset + batchSize)) {
    const file = release.files[path];
    check(file && Number.isSafeInteger(file.length) && file.length > 0 && file.length <= limit, 422, 'Legacy asset is too large.');
    if (size + file.length > limit) break;
    paths.push(path);
    size += file.length;
  }
  if (input.dryRun === true) return {source, total: inventory.length, batchSize, paths};

  const entries = await Promise.all(paths.map(async path => {
    const file = release.files[path];
    const object = await bucket.get('release/shards/' + file.shard,
      {range: {offset: file.offset, length: file.length}});
    check(object?.body, 503, 'Legacy release shard is unavailable.');
    const bytes = new Uint8Array(await object.arrayBuffer());
    check(bytes.length === file.length, 503, 'Legacy release shard was truncated.');
    const hash = await sha256(bytes);
    const id = 'adopt-' + await sha256(enc.encode(source + path));
    const media = {hash, bytes: bytes.length, type: 'application/octet-stream'};
    return {id, bytes, media, document: {kind: 'legacy', visibility: 'restricted',
      license: {id: 'unreviewed'}, provenance: {source}, data: {path}, media: [media]}};
  }));
  const result = await catalog.seedLegacy(entries, actor);
  return {source, total: inventory.length, offset, next: offset + paths.length, ...result};
}
