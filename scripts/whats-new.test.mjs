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

test('dayKey uses the atlas time zone', () => {
  assert.equal(core.dayKey('2026-03-05T02:00:00Z'), '2026-03-04');
  assert.equal(core.dayKey('2026-03-05T15:00:00Z'), '2026-03-05');
});

test('changeLog lists every dated entry by day, then by action and group', () => {
  const log = core.changeLog([
    ...entries.map(e => ({ ...e, action: 'Added' })),
    { group: 'shelf:ponds', at: '2026-03-05T12:00:00Z', name: 'reed', action: 'Updated' },
  ]);
  assert.deepEqual(log.map(d => d.day), ['2026-03-05', '2026-03-04', '2026-03-01']);
  assert.deepEqual(log[0].groups.map(g => [g.action, g.group, g.entries.map(e => e.name)]),
    [['Updated', 'shelf:ponds', ['reed']], ['Added', 'shelf:ponds', ['newt']]]);
  assert.deepEqual(log[1].groups.map(g => [g.group, g.count]), [['shelf:caves', 2]]);
  const names = log.flatMap(d => d.groups.flatMap(g => g.entries.map(e => e.name)));
  assert.equal(names.length, 5);
});
