import assert from 'node:assert/strict';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { deliveredPlans, loadRoadmap, renderIndex, sync, topicsOf, validate } from './roadmap.mjs';

const sha = c => c.repeat(40);
const run = 'https://github.com/tinvin/wonder-atlas/actions/runs/1';

function fixture() {
  const root = mkdtempSync(join(tmpdir(), 'roadmap-'));
  const write = (rel, value) => {
    mkdirSync(join(root, rel, '..'), { recursive: true });
    writeFileSync(join(root, rel), typeof value === 'string' ? value : JSON.stringify(value));
  };
  write('roadmap/series.json', { nature: { note: 'Ages 5-8.' } });
  write('roadmap/tranches/t-a.json', { id: 't-a', title: 'A', sectionId: 'sec-a', parent: 'nature', packPath: 'content/packs/sec-a.json', series: 'nature', status: 'planned', topics: ['Green Frog', { cardId: 'old-toad', title: 'Toad' }] });
  write('roadmap/tranches/t-b.json', { id: 't-b', title: 'B', sectionId: 'sec-b', parent: 'nature', packPath: 'content/packs/sec-b.json', status: 'planned', topics: ['Owl'] });
  write('roadmap/tranches/t-c.json', { id: 't-c', title: 'C', sectionId: 'sec-c', parent: 'nature', packPath: 'content/packs/sec-c.json', status: 'planned', topics: ['Bat'] });
  write('roadmap/stories/tale.json', { id: 'tale', title: 'Tale', status: 'planned' });
  write('content/packs/sec-a.md', '# sec-a\n');
  write('content/packs/sec-b.json', '{}');
  write('content/stories/tale.md', '---\ntitle: Tale\n---\n');
  const card = id => ({ id, image: {}, narrationFile: id + '.mp3' });
  const sections = [
    { id: 'sec-a', shelves: [{ cards: [card('sec-a-green-frog'), card('old-toad')] }] },
    { id: 'sec-b', shelves: [{ cards: [] }] }
  ];
  write('dist/atlas-content.js', `const atlasContentSections = ${JSON.stringify(sections)};\nconst atlasTaxonomy = {"parents":{}};\n`);
  write('dist/stories-data.js', 'window.WonderStoryData = [{"id":"tale"}];\n');
  return root;
}

test('topics given as titles derive card IDs from the section', () => {
  assert.deepEqual(topicsOf({ sectionId: 's', topics: ['Green Frog', { cardId: 'x', title: 'X' }] }).map(t => t.cardId), ['s-green-frog', 'x']);
});

test('a pack on disk counts as delivered, whatever the status says', () => {
  const root = fixture();
  try {
    const roadmap = loadRoadmap(root);
    assert.deepEqual(validate(roadmap).errors, []);
    assert.deepEqual(deliveredPlans(roadmap).map(p => p.id).sort(), ['t-a', 't-b']);
    assert.match(renderIndex(roadmap), /\| t-a \| planned \| sec-a \(nature\) \| 2 \| A \|/);
  } finally { rmSync(root, { recursive: true, force: true }); }
});

test('sync finishes verified deliveries, archives them, and records gaps', () => {
  const root = fixture();
  try {
    const changes = sync(loadRoadmap(root), { release: sha('a'), runUrl: run, verified: true, dist: join(root, 'dist'), now: '2026-12-07T00:00:00.000Z', commitOf: () => sha('b') });
    assert.deepEqual(changes.sort(), ['story tale: finished', 'tranche t-a: finished', 'tranche t-b: committed']);
    assert.ok(!existsSync(join(root, 'roadmap/tranches/t-a.json')));
    const a = JSON.parse(readFileSync(join(root, 'roadmap/archive/tranches/t-a.json'), 'utf8'));
    assert.deepEqual(a.delivery, { commit: sha('b'), runUrl: run, releaseCommit: sha('a'), verifiedAt: '2026-12-07T00:00:00.000Z' });
    const b = JSON.parse(readFileSync(join(root, 'roadmap/tranches/t-b.json'), 'utf8'));
    assert.equal(b.status, 'committed');
    assert.match(b.note, /missing from the published catalog: sec-b-owl/);
    assert.ok(existsSync(join(root, 'roadmap/archive/stories/tale.json')));
    assert.deepEqual(validate(loadRoadmap(root)).errors, []);
    // Running again changes nothing.
    assert.deepEqual(sync(loadRoadmap(root), { release: sha('a'), runUrl: run, verified: true, dist: join(root, 'dist'), commitOf: () => sha('b') }), []);
  } finally { rmSync(root, { recursive: true, force: true }); }
});

test('without live verification, deliveries stay committed', () => {
  const root = fixture();
  try {
    sync(loadRoadmap(root), { release: sha('a'), runUrl: run, verified: false, dist: join(root, 'dist'), commitOf: () => sha('b') });
    const a = JSON.parse(readFileSync(join(root, 'roadmap/tranches/t-a.json'), 'utf8'));
    assert.equal(a.status, 'committed');
    assert.match(a.note, /live verification did not pass/);
    assert.deepEqual(validate(loadRoadmap(root)).errors, []);
  } finally { rmSync(root, { recursive: true, force: true }); }
});

test('the checked-in roadmap is valid', () => {
  const { errors } = validate(loadRoadmap());
  assert.deepEqual(errors, []);
});

test('how-things-are-made holds stories, not card tranches', () => {
  const r = { root: '/r', series: { making: {} }, features: { items: [] }, stories: { items: [] }, tranches: [
    { id: 'made-x', title: 'X', sectionId: 'made-x', parent: 'how-things-are-made', packPath: 'content/packs/made-x.json', series: 'making', status: 'planned', topics: ['Glass'], _file: '/r/roadmap/tranches/made-x.json' }
  ] };
  assert.match(validate(r).errors.join('\n'), /holds stories, not cards/);
});
