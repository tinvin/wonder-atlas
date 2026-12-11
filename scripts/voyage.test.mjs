// node --test scripts/voyage.test.mjs
// Eligibility helpers for the Voyage tab. Fixtures are invented.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const core = createRequire(import.meta.url)('../dist/voyage-core.js');

test('45 inches is 114.3 cm', () => {
  assert.ok(Math.abs(core.inchesToCm(45) - 114.3) < 1e-9);
});
test('meets an age and height rule exactly at the limit', () => {
  const rule = { minAgeYears: 5, minHeightCm: 114.3 };
  assert.equal(core.evaluate(rule, 5, 45).status, 'yes');
});
test('too short says how far short', () => {
  const r = core.evaluate({ minHeightCm: 120 }, 5, 45);
  assert.equal(r.status, 'no');
  assert.match(r.reasons[0], /2\.2 in short/);
});
test('too young fails even when tall enough', () => {
  assert.equal(core.evaluate({ minAgeYears: 7, minHeightCm: 100 }, 5, 50).status, 'no');
});
test('too old for a toddler space', () => {
  assert.equal(core.evaluate({ maxAgeYears: 4 }, 5, 45).status, 'no');
});
test('unconfirmed rules ask to check, but a known miss still says no', () => {
  assert.equal(core.evaluate({ unconfirmed: 'Ask.' }, 5, 45).status, 'check');
  assert.equal(core.evaluate({ minAgeYears: 9, unconfirmed: 'Ask.' }, 5, 45).status, 'no');
});
test('bad input asks for a value', () => {
  assert.equal(core.evaluate({}, NaN, 45).status, 'check');
  assert.equal(core.evaluate({}, 5, 0).status, 'check');
});
test('inchesToGrow and summarize', () => {
  assert.equal(core.inchesToGrow({}, 45), 0);
  assert.equal(core.inchesToGrow({ minHeightCm: 100 }, 45), 0);
  assert.ok(Math.abs(core.inchesToGrow({ minHeightCm: 140 }, 45) - 10.1) < 0.05);
  const items = [{ rule: {} }, { rule: { minHeightCm: 200 } }, { rule: { unconfirmed: 'x' } }];
  assert.deepEqual(core.summarize(items, 5, 45), { yes: 1, no: 1, check: 1 });
});

test('trip guide: every photo is referenced, credited and served over https', () => {
  const trip = createRequire(import.meta.url)('../dist/voyage-trip.js');
  const ids = new Set(Object.keys(trip.photos));
  const used = new Set([trip.hero]);
  for (const chapter of trip.chapters) {
    for (const id of chapter.photos) { assert.ok(ids.has(id), 'wall photo ' + id); used.add(id); }
    for (const thing of chapter.things) {
      if (thing.photo) { assert.ok(ids.has(thing.photo), 'card photo ' + thing.photo); used.add(thing.photo); }
      assert.ok(thing.src && /^https:\/\//.test(thing.src), 'source for ' + thing.name);
    }
  }
  for (const [id, p] of Object.entries(trip.photos)) {
    assert.ok(used.has(id), 'unused photo ' + id);
    for (const key of ['file', 'big', 'page']) assert.match(p[key], /^https:\/\//, id + '.' + key);
    assert.ok(p.caption && p.alt && /Wikimedia Commons$/.test(p.credit), 'caption, alt and credit for ' + id);
  }
});
