// node --test scripts/whats-new.test.mjs
// Pure helpers for the What's new section. Fixtures are invented.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const core = createRequire(import.meta.url)('../dist/whats-new-core.js');
const entries = [
  { group: 'shelf:ponds', at: '2026-03-01T10:00:00Z', name: 'reed' },
  { group: 'shelf:caves', at: '2026-03-04T10:00:00Z', name: 'bat' },
  { group: 'shelf:ponds', at: '2026-03-05T09:00:00Z', name: 'newt' },
  { group: 'stories', at: 'not a date', name: 'undated' },
  { group: 'shelf:caves', name: 'missing' },
  { group: 'shelf:caves', at: '2026-03-04T10:00:00Z', name: 'moss' },
];

test('batches by group, newest batch and newest entry first', () => {
  const batches = core.recentAdditions(entries);
  assert.deepEqual(batches.map(b => b.group), ['shelf:ponds', 'shelf:caves']);
  assert.deepEqual(batches[0].entries.map(e => e.name), ['newt', 'reed']);
  assert.equal(batches[0].at, '2026-03-05T09:00:00.000Z');
  assert.deepEqual(batches[1].entries.map(e => e.name), ['bat', 'moss']);
});

test('leaves out entries without a valid time', () => {
  const names = core.recentAdditions(entries).flatMap(b => b.entries.map(e => e.name));
  assert.ok(!names.includes('undated') && !names.includes('missing'));
});

test('limits batches and entries but keeps the full count', () => {
  const batches = core.recentAdditions(entries, { limit: 1, perBatch: 1 });
  assert.equal(batches.length, 1);
  assert.equal(batches[0].count, 2);
  assert.deepEqual(batches[0].entries.map(e => e.name), ['newt']);
});

test('since drops older entries', () => {
  const batches = core.recentAdditions(entries, { since: Date.parse('2026-03-02T00:00:00Z') });
  assert.deepEqual(batches.map(b => [b.group, b.count]), [['shelf:ponds', 1], ['shelf:caves', 2]]);
});

test('labels', () => {
  assert.equal(core.countLabel(1, 'story', 'stories'), '1 new story');
  assert.equal(core.countLabel(3, 'picture', 'pictures'), '3 new pictures');
  const now = new Date('2026-06-01T12:00:00Z');
  assert.equal(core.dateLabel('2026-03-05T09:00:00Z', now), 'Mar 5');
  assert.equal(core.dateLabel('2025-12-31T12:00:00Z', now), 'Dec 31, 2025');
  // Late evening UTC is still the previous day in the atlas's time zone.
  assert.equal(core.dateLabel('2026-03-05T02:00:00Z', now), 'Mar 4');
});

test('seen keys drop entries and max keeps the newest overall', () => {
  const keyed = entries.map((e, i) => ({ ...e, key: 'k' + i }));
  const seen = new Set(['k2']);
  const names = core.recentAdditions(keyed, { seen }).flatMap(b => b.entries.map(e => e.name));
  assert.ok(!names.includes('newt') && names.includes('reed'));
  const capped = core.recentAdditions(entries, { max: 2 });
  assert.ok(capped.flatMap(b => b.entries.map(e => e.name)).includes('newt'));
  assert.equal(capped.reduce((n, b) => n + b.count, 0), 2);
});
