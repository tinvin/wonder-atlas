// node --test scripts/passport-store.test.mjs
// Wonder Passport progress store (dist/passport-store.js). Fixtures are invented.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { runInNewContext } from 'node:vm';

const passport = createRequire(import.meta.url)('../dist/passport-store.js');
const KEY = 'wonder-atlas-passport';
const fixedNow = () => new Date('2026-03-04T05:06:07.000Z');

function memoryStorage(initial = {}) {
  const data = { ...initial };
  return {
    data,
    getItem: k => (Object.prototype.hasOwnProperty.call(data, k) ? data[k] : null),
    setItem: (k, v) => { data[k] = String(v); },
    removeItem: k => { delete data[k]; },
  };
}

const throwing = {
  getItem() { throw new Error('SecurityError'); },
  setItem() { throw new Error('QuotaExceededError'); },
  removeItem() { throw new Error('SecurityError'); },
};

test('a missing value loads a fresh version 1 passport without writing', () => {
  const storage = memoryStorage();
  const store = passport.createStore(storage, fixedNow);
  assert.deepEqual(store.state, { version: 1, heardCards: [], quizDone: {}, storiesDone: [], stamps: {} });
  assert.equal(storage.getItem(KEY), null);
});

test('progress saves to the passport key and loads back in a new store', () => {
  const storage = memoryStorage();
  const store = passport.createStore(storage, fixedNow);
  assert.equal(store.markHeard('card-alpha'), true);
  assert.equal(store.markQuizLevel('section-one', 1), true);
  assert.equal(store.markQuizLevel('section-one', 2), true);
  assert.equal(store.markStoryDone('story-one'), true);
  assert.equal(store.award('shelf:section-one/shelf-a'), true);
  const again = passport.createStore(storage, fixedNow);
  assert.deepEqual(again.state, {
    version: 1,
    heardCards: ['card-alpha'],
    quizDone: { 'section-one': [1, 2] },
    storiesDone: ['story-one'],
    stamps: { 'shelf:section-one/shelf-a': '2026-03-04T05:06:07.000Z' },
  });
  assert.equal(again.hasHeard('card-alpha'), true);
  assert.deepEqual(again.quizLevels('section-one'), [1, 2]);
  assert.deepEqual(again.quizLevels('section-none'), []);
  assert.equal(again.isStoryDone('story-one'), true);
  assert.equal(again.stampDate('shelf:section-one/shelf-a'), '2026-03-04T05:06:07.000Z');
});

test('repeating an action is a no-op and never loses progress', () => {
  const storage = memoryStorage();
  const store = passport.createStore(storage, fixedNow);
  store.markHeard('card-alpha');
  assert.equal(store.markHeard('card-alpha'), false);
  store.markQuizLevel('section-one', 1);
  assert.equal(store.markQuizLevel('section-one', 1), false);
  store.markStoryDone('story-one');
  assert.equal(store.markStoryDone('story-one'), false);
  assert.deepEqual(JSON.parse(storage.getItem(KEY)).heardCards, ['card-alpha']);
  assert.deepEqual(JSON.parse(storage.getItem(KEY)).quizDone, { 'section-one': [1] });
  assert.equal(store.markHeard(''), false);
  assert.equal(store.markHeard(42), false);
  assert.equal(store.markQuizLevel('', 1), false);
});

test('awarding a stamp is idempotent and keeps the first date', () => {
  const storage = memoryStorage();
  const store = passport.createStore(storage, fixedNow);
  assert.equal(store.award('quiz:section-one'), true);
  assert.equal(store.award('quiz:section-one', new Date('2027-01-01T00:00:00Z')), false);
  assert.equal(store.award('quiz:section-one', '2025-01-01T00:00:00.000Z'), false);
  assert.equal(store.stampDate('quiz:section-one'), '2026-03-04T05:06:07.000Z');
  assert.deepEqual(Object.keys(JSON.parse(storage.getItem(KEY)).stamps), ['quiz:section-one']);
  assert.equal(passport.createStore(storage, fixedNow).award('quiz:section-one'), false);
});

test('a version mismatch resets only the passport key', () => {
  const journal = JSON.stringify(['card:alpha']);
  const story = JSON.stringify({ time: 12, version: 'v1', rate: 1 });
  const storage = memoryStorage({
    [KEY]: JSON.stringify({ version: 2, heardCards: ['card-alpha'] }),
    'wonder-atlas-journal': journal,
    'atlas-story:story-one': story,
  });
  const store = passport.createStore(storage, fixedNow);
  assert.deepEqual(store.state.heardCards, []);
  assert.deepEqual(JSON.parse(storage.getItem(KEY)), passport.fresh());
  assert.equal(storage.getItem('wonder-atlas-journal'), journal);
  assert.equal(storage.getItem('atlas-story:story-one'), story);
});

test('corrupt values reset only the passport key', () => {
  for (const bad of ['{not json', 'null', '[]', '"text"', '7']) {
    const storage = memoryStorage({ [KEY]: bad, 'wonder-atlas-journal': '["card:beta"]' });
    const store = passport.createStore(storage, fixedNow);
    assert.deepEqual(store.state, passport.fresh(), bad);
    assert.deepEqual(JSON.parse(storage.getItem(KEY)), passport.fresh(), bad);
    assert.equal(storage.getItem('wonder-atlas-journal'), '["card:beta"]', bad);
  }
});

test('normalize drops malformed entries and keeps the good ones', () => {
  const state = passport.normalize({
    version: 1,
    heardCards: ['a', 'a', '', 3, null, 'b'],
    quizDone: { s1: [1, 1, '2', null, NaN], s2: 'x', '': [1], s3: [] },
    storiesDone: 'nope',
    stamps: { good: '2026-01-01T00:00:00.000Z', bad: 'not a date', num: 5 },
  });
  assert.deepEqual(state, {
    version: 1,
    heardCards: ['a', 'b'],
    quizDone: { s1: [1, '2'] },
    storiesDone: [],
    stamps: { good: '2026-01-01T00:00:00.000Z' },
  });
  assert.equal(passport.normalize({ heardCards: [] }), null);
  assert.equal(passport.normalize('1'), null);
});

test('saving merges with progress another tab saved meanwhile', () => {
  const storage = memoryStorage();
  const tabA = passport.createStore(storage, fixedNow);
  const tabB = passport.createStore(storage, () => new Date('2026-05-01T00:00:00.000Z'));
  tabA.markHeard('card-alpha');
  tabA.award('story:story-one');
  tabB.markHeard('card-beta');
  tabB.award('story:story-one');
  tabB.markQuizLevel('section-one', 3);
  const saved = JSON.parse(storage.getItem(KEY));
  assert.deepEqual(saved.heardCards, ['card-alpha', 'card-beta']);
  assert.deepEqual(saved.quizDone, { 'section-one': [3] });
  assert.deepEqual(saved.stamps, { 'story:story-one': '2026-03-04T05:06:07.000Z' });
});

test('blocked or full storage never throws and keeps progress in memory', () => {
  const store = passport.createStore(throwing, fixedNow);
  assert.equal(store.markHeard('card-alpha'), true);
  assert.equal(store.award('shelf:x'), true);
  assert.equal(store.hasHeard('card-alpha'), true);
  assert.equal(store.save(), false);
  assert.deepEqual(store.journal(), []);
  assert.equal(store.storyPosition('story-one'), null);
  const none = passport.createStore(null, fixedNow);
  assert.equal(none.markStoryDone('story-one'), true);
});

test('journal and story positions are read but never written', () => {
  const storage = memoryStorage({
    'wonder-atlas-journal': JSON.stringify(['card:alpha', 'card:alpha', 5, 'card:beta']),
    'atlas-story:story-one': JSON.stringify({ time: 30, version: 'v2', rate: 1 }),
    'atlas-story:story-two': '{broken',
  });
  const before = { ...storage.data };
  const store = passport.createStore(storage, fixedNow);
  assert.deepEqual(store.journal(), ['card:alpha', 'card:beta']);
  assert.deepEqual(store.storyPosition('story-one'), { time: 30, version: 'v2', rate: 1 });
  assert.equal(store.storyPosition('story-two'), null);
  assert.equal(store.storyPosition('story-none'), null);
  store.markHeard('card-alpha');
  for (const key of Object.keys(before)) assert.equal(storage.data[key], before[key]);
});

test('loaded as a browser script it sets one global with a live store', () => {
  const storage = memoryStorage();
  const sandbox = { window: { localStorage: storage } };
  runInNewContext(readFileSync(new URL('../dist/passport-store.js', import.meta.url), 'utf8'), sandbox);
  assert.deepEqual(Object.keys(sandbox.window), ['localStorage', 'WonderPassport']);
  sandbox.window.WonderPassport.store.markHeard('card-alpha');
  assert.deepEqual(JSON.parse(storage.getItem(KEY)).heardCards, ['card-alpha']);
});

test('a browser with storage access blocked still gets a working store', () => {
  const window = {};
  Object.defineProperty(window, 'localStorage', { enumerable: false, get() { throw new Error('SecurityError'); } });
  runInNewContext(readFileSync(new URL('../dist/passport-store.js', import.meta.url), 'utf8'), { window });
  assert.equal(window.WonderPassport.store.markHeard('card-alpha'), true);
});

test('source avoids syntax newer than Safari 15 supports', () => {
  const source = readFileSync(new URL('../dist/passport-store.js', import.meta.url), 'utf8');
  for (const pattern of [/\?\?/, /\?\./, /\bawait\b/, /#[a-z]/i, /=>/, /\bclass\b/, /\.at\(/, /structuredClone/]) {
    assert.doesNotMatch(source.replace(/\/\*[\s\S]*?\*\/|\/\/.*$/gm, ''), pattern);
  }
});
