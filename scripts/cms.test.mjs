import assert from 'node:assert/strict';
import {test} from 'node:test';
import worker from '../worker/index.mjs';
import {removeItems} from '../worker/content-store/bundle-edit.mjs';
import {sha256} from '../worker/content-store/catalog.mjs';
import {flagLimits, validateFlag} from '../worker/flags.mjs';
import '../dist/cms-core.js';

const C = globalThis.CmsCore;
const encode = text => new TextEncoder().encode(text);
const origin = 'https://atlas.example';

class MemoryBucket {
  objects = new Map();
  async put(key, body, {onlyIf} = {}) {
    const bytes = typeof body === 'string' ? encode(body) : new Uint8Array(body);
    const etag = await sha256(bytes);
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
    return {...object, body: new Response(body).body, json: () => JSON.parse(new TextDecoder().decode(body))};
  }
  async list({prefix, cursor, limit = 2}) {
    const objects = [...this.objects.values()].filter(object => object.key.startsWith(prefix))
      .sort((left, right) => left.key.localeCompare(right.key));
    const start = Number(cursor ?? 0), next = start + limit;
    return {objects: objects.slice(start, next), cursor: String(next), truncated: next < objects.length};
  }
  async delete(keys) {
    for (const key of [keys].flat()) this.objects.delete(key);
  }
}

const card = (id, extra = {}) => ({id, title: 'Title ' + id, description: 'A plain description with enough words to count here.',
  fact: 'A fact.', source: 'https://example.org/' + id, image: {file: 'media/demo/' + id + '.webp', alt: 'Alt', credit: 'Credit'},
  narrationFile: 'atlas-' + id + '.mp3', ...extra});
const sections = () => [
  {id: 'alpha', title: 'Alpha', parent: 'hub', order: 0, intro: '', featured: ['a1', 'a2'],
    shelves: [{title: 'First', cards: [card('a1'), card('a2')]}, {title: 'Second', cards: [card('a3')]}]},
  {id: 'beta', title: 'Beta', parent: 'hub', order: 1, intro: '', featured: ['b1'], shelves: [{title: 'Only', cards: [card('b1')]}]}
];
const taxonomy = {titles: {}, shelves: {}, aliases: {}, hubs: [{id: 'hub', title: 'The Hub', cover: 'alpha'}],
  roots: ['hub'], parents: {alpha: 'hub', beta: 'hub'}, children: {hub: ['alpha', 'beta']}};
const contentScript = () => 'const atlasHeadingNarration = {\n  "x": "y.mp3"\n};\nconst atlasContentSections = ' +
  JSON.stringify(sections(), null, 2) + ';\nconst atlasTaxonomy = ' + JSON.stringify(taxonomy, null, 2) + ';\n';
const story = id => ({id, title: 'Story ' + id, audio: 'audio/' + id + '.mp3', relatedWorlds: ['alpha'],
  scenes: [{text: 'Once upon a time.', image: {file: 'media/stories/' + id + '.webp'}}], sources: [{url: 'https://example.org'}]});
const storyScript = () => 'window.WonderStoryData = ' + JSON.stringify([story('s1'), story('s2')], null, 2) + ';\n';
const sectionsOf = source => JSON.parse(/^const atlasContentSections = (\[[\s\S]*?\n\]);$/m.exec(source)[1]);

test('removing cards drops empty shelves, keeps featured cards valid and other declarations intact', () => {
  const {source, removed} = removeItems(contentScript(), 'card', ['a1', 'a3']);
  const [alpha, beta] = sectionsOf(source);
  assert.deepEqual(alpha.shelves.map(shelf => shelf.title), ['First']);
  assert.deepEqual(alpha.shelves[0].cards.map(item => item.id), ['a2']);
  assert.deepEqual(alpha.featured, ['a2']);
  assert.deepEqual(beta.shelves[0].cards.map(item => item.id), ['b1']);
  assert.ok(source.includes('const atlasHeadingNarration = {\n  "x": "y.mp3"\n};'));
  assert.ok(source.includes('"hubs"'));
  assert.deepEqual(removed.map(entry => [entry.id, entry.section, entry.shelf]), [['a1', 'alpha', 'First'], ['a3', 'alpha', 'Second']]);
  assert.equal(removed[0].item.title, 'Title a1');
});

test('removal refuses empty sections, unknown IDs and other kinds', () => {
  assert.throws(() => removeItems(contentScript(), 'card', ['b1']), /leave section beta with no cards/);
  assert.throws(() => removeItems(contentScript(), 'card', ['nope']), /Not in the live release: nope/);
  assert.throws(() => removeItems(contentScript(), 'card', ['a1', 'a1']), /distinct/);
  assert.throws(() => removeItems(contentScript(), 'quiz', ['a1']), /Only cards and stories/);
  const {source, removed} = removeItems(storyScript(), 'story', ['s1']);
  assert.deepEqual(JSON.parse(source.slice(source.indexOf('['), source.lastIndexOf(']') + 1)).map(item => item.id), ['s2']);
  assert.equal(removed[0].item.title, 'Story s1');
});

async function liveRelease() {
  const bucket = new MemoryBucket();
  const editor = 'a'.repeat(43), writer = 'b'.repeat(43);
  const env = {BUCKET: bucket, ATLAS_BROWSER_CATALOG: '1', ATLAS_CONTENT_AGENT_HASHES: JSON.stringify({
    [await sha256(encode(editor))]: {id: 'editor', scopes: ['read', 'write', 'upload', 'review', 'preview']},
    [await sha256(encode(writer))]: {id: 'author', scopes: ['read', 'write', 'upload']}
  })};
  const shell = new Map([
    ['/__atlas_baseline/', '<time id="site-build" datetime="2026-01-01T00:00:00.000Z" hidden></time>' +
      '<script src="atlas-content.js"></script><script src="/stories-data.js"></script>'],
    ['/__atlas_baseline/sw.js', 'var ATLAS_BUILD = "2026-01-01T00:00:00.000Z";\nvar ATLAS_MANIFEST = "/offline-manifest.json?v=old";\n' +
      'var ATLAS_SHELL = ["/","/atlas-content.js","/stories-data.js"];']
  ]);
  env.ASSETS = {fetch: async request => {
    const value = shell.get(new URL(request.url).pathname);
    return new Response(value ?? null, {status: value ? 200 : 404});
  }};
  const api = (path, {method = 'GET', body, token = editor} = {}) => worker.fetch(new Request(origin + '/api/atlas-content/' + path,
    {method, body: body && JSON.stringify(body), headers: {authorization: 'Bearer ' + token}}), env);
  const asset = async (path, text) => {
    const bytes = encode(text), hash = await sha256(bytes);
    await worker.fetch(new Request(origin + '/api/atlas-content/blobs/' + hash,
      {method: 'PUT', body: bytes, headers: {authorization: 'Bearer ' + editor}}), env);
    const record = 'browser-' + await sha256(encode(path.slice(1)));
    const saved = await worker.fetch(new Request(origin + '/api/atlas-content/records/' + record, {method: 'PUT',
      headers: {authorization: 'Bearer ' + editor, 'if-none-match': '*'}, body: JSON.stringify({kind: 'asset', visibility: 'public',
        license: {id: 'CC0-1.0'}, provenance: {source: 'fixture'}, data: {path}, media: [{hash, type: 'text/plain', bytes: bytes.length}]})}), env);
    assert.equal(saved.status, 200);
    return {path, record, revision: (await saved.json()).hash};
  };
  const changes = [await asset('/atlas-content.js', contentScript()), await asset('/stories-data.js', storyScript())];
  const staged = await (await api('browser-release', {method: 'POST', body: {expected: null, changes}})).json();
  const live = await (await api('browser-release', {method: 'POST', body: {expected: staged.id, changes: [], promote: true}})).json();
  assert.equal(live.enabled, true);
  const browser = async path => (await worker.fetch(new Request(origin + path), env)).text();
  return {api, live, browser, writer, env};
}

test('the content manager removes cards and stories from the live release and logs them for restoring', async () => {
  const {api, live, browser, writer, env} = await liveRelease();
  const input = {expected: live.id, kind: 'card', ids: ['a2'], reason: 'Duplicate'};
  assert.equal((await api('cms/remove', {method: 'POST', body: input, token: writer})).status, 403);
  assert.equal((await api('cms/remove', {method: 'POST', body: {...input, expected: 'f'.repeat(64)}})).status, 412);
  assert.equal((await api('cms/remove', {method: 'POST', body: {...input, ids: ['b1']}})).status, 422);

  const response = await api('cms/remove', {method: 'POST', body: input});
  assert.equal(response.status, 200);
  const result = await response.json();
  assert.deepEqual(result.removed, ['a2']);
  assert.equal(result.previousRelease, live.id);
  const cards = sectionsOf(await browser('/atlas-content.js')).flatMap(section => section.shelves.flatMap(shelf => shelf.cards));
  assert.deepEqual(cards.map(item => item.id), ['a1', 'a3', 'b1']);

  // A second removal merges onto the newer release; stories have their own bundle.
  const second = await (await api('cms/remove', {method: 'POST', body: {expected: result.release, kind: 'story', ids: ['s2']}})).json();
  assert.deepEqual(second.removed, ['s2']);
  assert.ok(!(await browser('/stories-data.js')).includes('"s2"'));

  const {removals} = await (await api('cms/removed')).json();
  assert.equal(removals.length, 2);
  assert.equal(removals[0].kind, 'story');
  assert.deepEqual(removals[1].items.map(entry => [entry.id, entry.section, entry.shelf, entry.item.title]),
    [['a2', 'alpha', 'First', 'Title a2']]);
  assert.equal(removals[1].reason, 'Duplicate');
  assert.equal(removals[1].actor, 'editor');

  const page = await worker.fetch(new Request(origin + '/cms'), env);
  assert.equal(page.status, 302);
  assert.equal(page.headers.get('location'), '/cms.html');
});

test('the content manager lists every content type with places and coverage checks', () => {
  const data = {
    sections: sections(), taxonomy,
    stories: [story('s1')],
    quiz: {items: [{id: 'q1', type: 'pick', section: 'alpha', ask: 'Which one?', answer: 'a1', wrong: ['a2'], why: 'Because.'},
      {id: 'q2', type: 'pick', section: 'beta', ask: 'Which one?', answer: 'gone', wrong: ['b1']}]},
    scale: [{id: 'grain', name: 'Grain', say: 'Small.', source: 'A source.'}],
    pilots: [{id: 'machine', kind: 'mechanism', title: 'Machine', intro: 'How it moves.', sources: [{url: 'https://example.org'}],
      review: {status: 'approved'}}],
    reading: {curriculum: {lessons: [{id: 'L1', n: 1, title: 'First sounds', skills: []}, {id: 'L2', n: 2, title: 'Next'}]},
      lessons: {L1: {id: 'L1', sentences: ['A cat sat.']}}, books: [{id: 'B1', title: 'A Book', pages: [{text: 'Hi.', art: 'B1-1.webp'}]}]},
    legacy: [{id: 'old', name: 'Old World', groups: {Group: [{name: 'Entry', description: 'Words.', fact: '', link: ''}]}}]
  };
  data.sections[1].shelves[0].cards[0] = card('b1', {fact: '', image: undefined, title: 'Title a1'});
  const rows = C.build(data);
  const byId = Object.fromEntries(rows.map(row => [row.type + ':' + row.id, row]));
  assert.equal(rows.length, 4 + 1 + 2 + 1 + 1 + 2 + 1 + 1);
  assert.deepEqual([byId['card:a1'].hub, byId['card:a1'].hubTitle, byId['card:a1'].sectionTitle, byId['card:a1'].shelf],
    ['hub', 'The Hub', 'Alpha', 'First']);
  assert.equal(byId['card:a1'].image, '/media/demo/a1.webp');
  assert.equal(byId['card:a1'].narration, '/audio/atlas-a1.mp3');
  assert.deepEqual(byId['card:b1'].issues, ['no image', 'no fact', 'duplicate title']);
  assert.ok(byId['card:a1'].issues.includes('duplicate title'));
  assert.equal(byId['story:s1'].narration, '/audio/s1.mp3');
  assert.equal(byId['story:s1'].sectionTitle, 'Alpha');
  assert.deepEqual(byId['quiz:q1'].issues, []);
  assert.deepEqual(byId['quiz:q2'].issues, ['missing cards', 'no explanation']);
  assert.deepEqual(byId['quiz:q2'].raw.missingCards, ['gone']);
  assert.equal(byId['mechanism:machine'].hubTitle, 'Cutaways & machines');
  assert.deepEqual(byId['lesson:L2'].issues, ['not written yet']);
  assert.equal(byId['book:B1'].image, '/media/reading/B1-1.webp');
  assert.deepEqual(byId['legacy:old:Group:0'].issues, ['no fact', 'no source']);
  assert.ok(rows.every(row => row.deletable === (row.type === 'card' || row.type === 'story')));

  assert.deepEqual(C.filter(rows, {types: ['card'], issue: 'no image'}).map(row => row.id), ['b1']);
  assert.deepEqual(C.filter(rows, {q: 'which', section: 'beta'}).map(row => row.id), ['q2']);
  assert.deepEqual(C.filter(rows, {types: ['card'], issue: 'none'}).map(row => row.id), ['a2', 'a3']);
  assert.deepEqual(C.sort(rows, 'type').slice(0, 4).map(row => row.type), ['card', 'card', 'card', 'card']);
  assert.equal(C.sort(rows, 'issues', 'desc')[0].id, 'b1');
  const alpha = C.coverage(rows).find(group => group.section === 'alpha');
  assert.deepEqual([alpha.total, alpha.cards, alpha.image, alpha.types.story, alpha.types.quiz], [5, 3, 3, 1, 1]);
});

test('flags from the content manager match rows, pass validation, and skip reader limits with an editor key', async () => {
  const rows = C.build({sections: sections(), taxonomy, stories: [story('s1')],
    pilots: [{id: 'machine', kind: 'mechanism', title: 'Machine', intro: 'How it moves.'}]});
  const byId = Object.fromEntries(rows.map(row => [row.id, row]));
  const orphans = C.attachFlags(rows, [
    {key: 'k1', kind: 'card', target: 'a1', reason: 'wrong-fact'}, {key: 'k2', kind: 'card', target: 'a1', reason: 'other'},
    {key: 'k3', kind: 'cutaway', target: 'machine', reason: 'other'}, {key: 'k4', kind: 'card', target: 'removed-card', reason: 'other'}]);
  assert.deepEqual(orphans.map(flag => flag.key), ['k4']);
  assert.equal(byId.a1.flags.length, 2);
  assert.equal(byId.a1.issues[0], 'flagged');
  assert.equal(byId.machine.flags.length, 1);
  assert.deepEqual(C.filter(rows, {issue: 'flagged'}).map(row => row.id), ['a1', 'machine']);
  C.attachFlags(rows, []);
  assert.ok(!byId.a1.issues.includes('flagged'));

  const clientId = 'c'.repeat(32);
  for (const row of [byId.a1, byId.s1, byId.machine]) {
    const flag = validateFlag(C.flagReport(row, 'wrong-picture', 'Use a clearer photo', clientId));
    assert.equal(flag.target, row.id);
  }
  const report = C.flagReport(byId.a1, 'wrong-fact', 'x'.repeat(400), clientId);
  assert.deepEqual([report.kind, report.image, report.audio, report.route, report.note.length],
    ['card', 'media/demo/a1.webp', 'audio/atlas-a1.mp3', '#alpha', 300]);

  const {env} = await liveRelease();
  const post = (body, token) => worker.fetch(new Request(origin + '/api/atlas-flags', {method: 'POST', body: JSON.stringify(body),
    headers: {origin, 'content-type': 'application/json', ...(token ? {authorization: 'Bearer ' + token} : {})}}), env);
  for (let i = 0; i < flagLimits.perDevicePerDay; i++) {
    assert.equal((await post(C.flagReport({...byId.a1, id: 'reader-' + i}, 'other', '', clientId))).status, 201);
  }
  assert.equal((await post(C.flagReport(byId.a2, 'other', '', clientId))).status, 429);
  assert.equal((await post(C.flagReport(byId.a2, 'other', '', clientId), 'z'.repeat(43))).status, 401);
  assert.equal((await post(C.flagReport(byId.a2, 'other', 'Owner note', clientId), 'a'.repeat(43))).status, 201);
  const listed = await (await worker.fetch(new Request(origin + '/api/atlas-flags',
    {headers: {authorization: 'Bearer ' + 'a'.repeat(43)}}), env)).json();
  const owned = listed.flags.find(flag => flag.target === 'a2');
  assert.equal(owned.owner, true);
  assert.equal(owned.note, 'Owner note');
  assert.ok(listed.flags.filter(flag => flag.target.startsWith('reader-')).every(flag => flag.owner === undefined));
});

test('the roadmap moves available tasks to set claim order, and lists tasks against live content', async () => {
  const {roadmapOperation} = await import('../worker/content-store/roadmap.mjs');
  const {r2Store} = await import('../worker/content-store/r2.mjs');
  const store = r2Store(new MemoryBucket());
  const admin = {id: 'editor', scopes: ['read', 'write', 'maintain']};
  await roadmapOperation(store, admin, 'seed', {items: [
    {kind: 'story', id: 's1', title: 'One', status: 'finished'},
    {kind: 'story', id: 's2', title: 'Two', status: 'planned'},
    {kind: 'story', id: 's3', title: 'Three', status: 'planned'},
    {kind: 'tranche', id: 't1', title: 'Alpha cards', status: 'finished', sectionId: 'alpha', topics: ['A', 'B']},
    {kind: 'tranche', id: 't2', title: 'Gone cards', status: 'finished', sectionId: 'gone'}]});
  await assert.rejects(roadmapOperation(store, {id: 'r', scopes: ['read']}, 'move', {kind: 'story', id: 's3', to: 'top'}), /write scope/);
  await assert.rejects(roadmapOperation(store, admin, 'move', {kind: 'story', id: 's3', to: 'middle'}), /top or bottom/);
  await assert.rejects(roadmapOperation(store, admin, 'move', {kind: 'story', id: 's1', to: 'top'}), /Only available/);
  await roadmapOperation(store, admin, 'move', {kind: 'story', id: 's3', to: 'top'});
  assert.equal((await roadmapOperation(store, admin, 'claim', {kind: 'story'})).id, 's3');
  await roadmapOperation(store, admin, 'move', {kind: 'story', id: 's2', to: 'bottom'});
  const plan = await roadmapOperation(store, admin, 'list');
  assert.equal(plan.items.at(-1).id, 's2');

  const rows = C.build({sections: sections(), taxonomy, stories: [story('s1')]});
  const road = C.roadmap(plan, rows);
  const byId = Object.fromEntries(road.map(row => [row.id, row]));
  assert.deepEqual([byId.s3.status, byId.s3.holder], ['claimed', 'editor']);
  assert.equal(byId.s3.available, false);
  assert.deepEqual([byId.s2.status, byId.s2.available, byId.s2.position], ['planned', true, 2]);
  assert.deepEqual([byId.s1.live, byId.s1.check], ['live', '']);
  assert.deepEqual([byId.t1.live, byId.t1.topics], ['3 cards', 2]);
  assert.deepEqual([byId.t2.live, byId.t2.check], ['not live', 'finished but not live']);
});
