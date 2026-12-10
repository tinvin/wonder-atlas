// Storage contract: opaque versions, conditional create/replace, byte ranges and paginated listing.
export function r2Store(bucket) {
  return {
    async get(key, range) {
      const object = await bucket.get(key, range ? {range} : undefined);
      if (!object) return null;
      return {version: object.etag, size: object.size, uploaded: object.uploaded, body: object.body, json: () => object.json()};
    },
    async put(key, body, expected) {
      const onlyIf = expected === null
        ? new Headers({'If-None-Match': '*'})
        : {etagMatches: expected};
      return (await bucket.put(key, body, {onlyIf}))?.etag ?? null;
    },
    async list(prefix, cursor) {
      const page = await bucket.list({prefix, cursor, limit: 250});
      return {
        objects: page.objects.map(({key, size, uploaded}) => ({key, size, uploaded})),
        cursor: page.truncated ? page.cursor : undefined
      };
    },
    delete(keys) {
      return bucket.delete(keys);
    }
  };
}
