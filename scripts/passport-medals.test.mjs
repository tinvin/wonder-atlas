import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import test from 'node:test';
const require = createRequire(import.meta.url);
const medals = require('../dist/passport-medals.js');
const passport = require('../dist/passport-store.js');

test('play tiers: never, once, a few, many, a lot', () => {
  const tiers = [0, 1, 2, 4, 5, 9, 10, 99].map(medals.playTier);
  assert.deepEqual(tiers, ['never', 'once', 'few', 'few', 'many', 'many', 'lots', 'lots']);
  for (const bad of [undefined, null, NaN, -3, 'x']) assert.equal(medals.playTier(bad), 'never');
});

test('completion tiers from finished of total', () => {
  assert.equal(medals.completionTier(0, 5), 'none');
  assert.equal(medals.completionTier(1, 5), 'started');
  assert.equal(medals.completionTier(3, 5), 'half');
  assert.equal(medals.completionTier(5, 5), 'complete');
  assert.equal(medals.completionTier(0, 0), 'none');
});

test('badges carry a text equivalent and never say missing or failed', () => {
  const html = medals.playBadgeHtml(12) + medals.doneMedalHtml(2, 4, { text: true });
  assert.match(html, /Heard a lot \(12\)/);
  assert.match(html, /Halfway there \(2 of 4\)/);
  assert.doesNotMatch(html, /missing|locked|failed/i);
  assert.match(medals.playBadgeHtml(0), /Not heard yet/);
});

test('the store counts every complete listen, story and quiz round, and keeps the passport shape', () => {
  const data = {};
  const storage = { getItem: k => (k in data ? data[k] : null), setItem: (k, v) => { data[k] = v; } };
  const store = passport.createStore(storage);
  assert.equal(store.markHeard('card-a'), true);
  assert.equal(store.markHeard('card-a'), false);
  store.markHeard('card-a');
  store.markStoryDone('story-one');
  store.markQuizLevel('section-one', 1);
  assert.equal(store.playCount('card-a'), 3);
  assert.equal(store.playCount('story:story-one'), 1);
  assert.equal(store.playCount('quiz:section-one'), 1);
  assert.equal(store.playCount('card-none'), 0);
  assert.deepEqual(Object.keys(store.state).sort(), ['heardCards', 'quizDone', 'stamps', 'storiesDone', 'version']);
  assert.equal(passport.createStore(storage).playCount('card-a'), 3);
  assert.equal(JSON.parse(data['wonder-atlas-plays'])['card-a'], 3);
});
