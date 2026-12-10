// node --test scripts/discovery-core.test.mjs
// Pure helpers for connected discoveries: links, stable hashing and the daily pick. Fixtures are invented.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { runInNewContext } from 'node:vm';

const core = createRequire(import.meta.url)('../dist/discovery-core.js');
const links = [
  { a: 'card:alpha', b: 'card:beta', label: 'shares a shape', kind: 'analogy' },
  { a: 'card:gamma', b: 'card:alpha', label: 'same mineral', kind: 'fact' },
  { a: 'entry:w1/delta', b: 'card:beta', label: 'same river', kind: 'fact' },
];

test('linksFor is undirected and lists facts before analogies', () => {
  assert.deepEqual(core.linksFor('card:alpha', links).map(l => l.ref), ['card:gamma', 'card:beta']);
  assert.deepEqual(core.linksFor('card:beta', links).map(l => l.ref), ['entry:w1/delta', 'card:alpha']);
  assert.deepEqual(core.linksFor('card:none', links), []);
});

test('pairKey ignores order', () => {
  assert.equal(core.pairKey('b', 'a'), core.pairKey('a', 'b'));
  assert.notEqual(core.pairKey('a', 'bc'), core.pairKey('ab', 'c'));
});

test('hash is the stable 32-bit FNV-1a', () => {
  assert.equal(core.hash(''), 2166136261);
  assert.equal(core.hash('a'), 0xe40c292c);
  assert.equal(core.hash('foobar'), 0xbf9cf968);
  assert.equal(core.hash('wonder:card:alpha'), core.hash('wonder:card:alpha'));
});

test('localDayNumber counts local calendar days from 2026-01-01', () => {
  assert.equal(core.localDayNumber(new Date(2026, 0, 1, 0, 0)), 0);
  assert.equal(core.localDayNumber(new Date(2026, 0, 1, 23, 59)), 0);
  assert.equal(core.localDayNumber(new Date(2026, 0, 2, 0, 1)), 1);
  assert.equal(core.localDayNumber(new Date(2027, 0, 1, 12)), 365);
  assert.equal(core.localDayNumber(new Date(2025, 11, 31, 12)), -1);
});

test('dailyPool dedupes, includes stories and is independent of input order', () => {
  const pool = core.dailyPool(links, ['story:one', 'card:alpha']);
  assert.equal(pool.length, 5);
  assert.equal(new Set(pool).size, 5);
  assert.ok(pool.includes('story:one'));
  assert.deepEqual(core.dailyPool(links.slice().reverse(), ['card:alpha', 'story:one']).slice().sort(), pool.slice().sort());
  assert.deepEqual(core.dailyPool([]), []);
});

test('wonderOfTheDay is deterministic and walks the whole pool without repeats', () => {
  const pool = core.dailyPool(links, ['story:one']);
  const seen = [];
  for (let d = 0; d < pool.length; d++) seen.push(core.wonderOfTheDay(pool, new Date(2026, 5, 1 + d, 9)));
  assert.equal(new Set(seen).size, pool.length);
  assert.equal(core.wonderOfTheDay(pool, new Date(2026, 5, 1, 1)), core.wonderOfTheDay(pool, new Date(2026, 5, 1, 23)));
  assert.equal(core.wonderOfTheDay(pool, new Date(2026, 5, 1 + pool.length)), seen[0]);
  assert.ok(pool.includes(core.wonderOfTheDay(pool, new Date(2020, 0, 1))));
});

test('wonderOfTheDay skips unavailable refs and handles empty or bad input', () => {
  const pool = core.dailyPool(links);
  const date = new Date(2026, 3, 4);
  const first = core.wonderOfTheDay(pool, date);
  const next = core.wonderOfTheDay(pool, date, r => r !== first);
  assert.notEqual(next, first);
  assert.equal(core.wonderOfTheDay(pool, date, () => false), null);
  assert.equal(core.wonderOfTheDay([], date), null);
  assert.equal(core.wonderOfTheDay(pool, new Date(NaN)), null);
});

test('loaded as a browser script it sets one global and nothing else', () => {
  const sandbox = { window: {} };
  runInNewContext(readFileSync(new URL('../dist/discovery-core.js', import.meta.url), 'utf8'), sandbox);
  assert.deepEqual(Object.keys(sandbox.window), ['WonderDiscoveryCore']);
  assert.equal(sandbox.window.WonderDiscoveryCore.hash('a'), 0xe40c292c);
});
