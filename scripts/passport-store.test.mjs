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
    // Comments and string literals (such as '#quiz/' links) are not syntax.
    assert.doesNotMatch(source.replace(/\/\*[\s\S]*?\*\/|\/\/.*$/gm, '').replace(/'(?:\\.|[^'\\\n])*'/g, "''"), pattern);
  }
});

// Feeds a listen meter the time updates a player would send while playing from `from` to `to`.
function play(meter, track, from, to, duration, step = 0.25) {
  let heard = false;
  for (let t = from; t <= to + 1e-9; t += step) heard = meter.update(track, Math.min(t, to), duration, true) || heard;
  return heard;
}

test('a card is heard once playback passes 80 percent of the clip', () => {
  const meter = passport.createListenMeter();
  assert.equal(play(meter, 'entry-1', 0, 7.5, 10), false);
  assert.equal(play(meter, 'entry-1', 7.5, 8.25, 10), true);
  // Reported once per track; carrying on to the end does not report again.
  assert.equal(play(meter, 'entry-1', 8.25, 10, 10), false);
  assert.equal(meter.update('entry-1', 10, 10, true), false);
});

test('playing to the end counts, including a final ended update', () => {
  const meter = passport.createListenMeter();
  assert.equal(play(meter, 'entry-2', 0, 3, 4), false);
  assert.equal(meter.update('entry-2', 4, 4, true), true);
});

test('opening a card, pausing or seeking to the end never counts as heard', () => {
  const meter = passport.createListenMeter();
  assert.equal(meter.update('entry-3', 0, 10, true), false);
  // A paused scrub across the whole clip.
  for (let t = 0; t <= 10; t += 0.25) assert.equal(meter.update('entry-3', t, 10, false), false);
  // A jump straight to the end while playing.
  meter.update('entry-3', 0.5, 10, true);
  assert.equal(meter.update('entry-3', 10, 10, true), false);
  // A seek event forgets the position, so the next update is not counted either.
  meter.update('entry-3', 1, 10, true);
  meter.skip();
  assert.equal(meter.update('entry-3', 1.25, 10, true), false);
});

test('replaying the same part does not add up to heard', () => {
  const meter = passport.createListenMeter();
  for (let round = 0; round < 4; round++) {
    meter.skip();
    assert.equal(play(meter, 'entry-4', 0, 5, 10), false);
  }
  assert.equal(play(meter, 'entry-4', 5, 8, 10), true);
});

test('switching cards resets the meter and unknown durations wait', () => {
  const meter = passport.createListenMeter();
  assert.equal(play(meter, 'entry-5', 0, 6, NaN), false);
  assert.equal(play(meter, 'entry-6', 0, 3, 10), false);
  assert.equal(meter.track, 'entry-6');
  assert.equal(play(meter, 'entry-5', 0, 4, 5), true);
  assert.equal(meter.update('entry-7', Number.NaN, 5, true), false);
});

test('replaying a heard card through the store neither duplicates nor loses progress', () => {
  const storage = memoryStorage();
  const store = passport.createStore(storage, fixedNow);
  assert.equal(store.markHeard('card-alpha'), true);
  assert.equal(store.markHeard('card-alpha'), false);
  assert.deepEqual(JSON.parse(storage.getItem(KEY)).heardCards, ['card-alpha']);
});

test('shelf progress is computed from the live card list', () => {
  assert.equal(passport.shelfId('section-one', 'Shelf A'), 'section-one/Shelf A');
  const heard = ['card-a', 'card-b', 'card-gone'];
  assert.deepEqual(passport.shelfProgress(['card-a', 'card-b'], heard),
    { total: 2, heard: 2, remaining: [], finished: true });
  // A newly published card reopens the shelf; earlier progress is kept.
  assert.deepEqual(passport.shelfProgress(['card-a', 'card-b', 'card-new'], heard),
    { total: 3, heard: 2, remaining: ['card-new'], finished: false });
  assert.deepEqual(passport.shelfProgress(['card-a', 'card-a'], heard),
    { total: 1, heard: 1, remaining: [], finished: true });
  assert.equal(passport.shelfProgress([], heard).finished, false);
  assert.equal(passport.shelfProgress(['card-a'], null).finished, false);
});

test('the picture reader records heard cards only from narration playback', () => {
  const source = readFileSync(new URL('../dist/picture-shelves.js', import.meta.url), 'utf8');
  assert.match(source, /for \(const event of \['timeupdate','ended','seeking'\]\) audioPlayer\.addEventListener\(event,recordPassportListening\)/);
  assert.match(source, /passportListen\.update\(activeTrack,audioPlayer\.currentTime,audioPlayer\.duration,playing\)/);
  // markHeard is called from the listening handler only, never when a card is opened.
  assert.equal(source.match(/markHeard\(/g).length, 1);
  assert.doesNotMatch(source.slice(source.indexOf('function openShelfReader'), source.indexOf("pictureReader.addEventListener('close'")), /markHeard|passport/i);
  assert.match(source, /window\.WonderPassport\.shelves = passportShelves/);
});

test('quiz levels offered per section come from the live question list', () => {
  const items = [
    { id: 'q1', section: 'hub/section-a', level: 2 },
    { id: 'q2', section: 'hub/section-a', level: 1 },
    { id: 'q3', section: 'hub/section-a', level: 2 },
    { id: 'q4', section: 'hub/section-b', level: 3 },
    { id: 'gen', section: 'hub/section-c', level: 1, gen: true },
    { id: 'bad', section: '', level: 1 },
    null,
  ];
  assert.deepEqual(passport.quizLevelsOffered(items), { 'hub/section-a': [1, 2], 'hub/section-b': [3] });
  assert.deepEqual(passport.quizLevelsOffered(null), {});
});

test('a finished round records each section level it played, whatever the score', () => {
  const answered = [
    { id: 'q1', section: 'hub/section-a', level: 1 },
    { id: 'q2', section: 'hub/section-a', level: 1 },
    { id: 'q3', section: 'hub/section-b', level: 2 },
    { id: 'gen', section: 'hub/section-a', level: 3, gen: true },
    { id: 'q4', section: 'hub/section-a', level: 2 },
  ];
  assert.deepEqual(passport.quizRoundLevels(answered), [
    { section: 'hub/section-a', level: 1 },
    { section: 'hub/section-b', level: 2 },
    { section: 'hub/section-a', level: 2 },
  ]);
  assert.deepEqual(passport.quizRoundLevels(undefined), []);
});

test('a section quiz is complete when every offered level was played, and new levels reopen it', () => {
  const storage = memoryStorage();
  const store = passport.createStore(storage, fixedNow);
  for (const { section, level } of passport.quizRoundLevels([{ section: 'hub/section-a', level: 1 }, { section: 'hub/section-a', level: 2 }])) {
    store.markQuizLevel(section, level);
  }
  assert.deepEqual(passport.quizProgress([1, 2], store.quizLevels('hub/section-a')),
    { total: 2, done: 2, remaining: [], finished: true });
  assert.equal(store.award('quiz:hub/section-a'), true);
  // A level 3 question is published later: the quiz reopens, the stamp stays.
  assert.deepEqual(passport.quizProgress([1, 2, 3], store.quizLevels('hub/section-a')),
    { total: 3, done: 2, remaining: [3], finished: false });
  assert.equal(store.hasStamp('quiz:hub/section-a'), true);
  // Replaying a level adds nothing; a level no longer offered is ignored, not removed.
  assert.equal(store.markQuizLevel('hub/section-a', 2), false);
  assert.deepEqual(passport.quizProgress([2], [1, 2]), { total: 1, done: 1, remaining: [], finished: true });
  assert.equal(passport.quizProgress([], [1]).finished, false);
  assert.equal(passport.quizProgress(undefined, undefined).finished, false);
});

// Feeds an ending guard the time updates of a story playing from `from` to `to`.
function playStory(guard, from, to, step = 0.25) {
  for (let t = from; t <= to + 1e-9; t += step) guard.update(Math.min(t, to), true);
}

test('a story played through to its end is finished', () => {
  const guard = passport.createEndingGuard();
  playStory(guard, 0, 120);
  assert.equal(guard.ended(120), true);
});

test('jumping to the end of a story never finishes it', () => {
  const guard = passport.createEndingGuard();
  playStory(guard, 0, 20);
  guard.skip(); // seeking
  playStory(guard, 119.99, 120);
  assert.equal(guard.ended(120), false);
  // A jump without a seeking event is not listening either.
  guard.update(1, true);
  guard.update(119.99, true);
  assert.equal(guard.ended(120), false);
  // A paused scrub to the end does not count.
  for (let t = 100; t <= 120; t += 0.25) guard.update(t, false);
  assert.equal(guard.ended(120), false);
});

test('a resumed story finishes when its last stretch really plays', () => {
  const guard = passport.createEndingGuard();
  guard.skip(); // the resume position is applied with a seek
  playStory(guard, 100, 120);
  assert.equal(guard.ended(120), true);
  // Very short stories need half their length.
  const short = passport.createEndingGuard();
  playStory(short, 4, 8);
  assert.equal(short.ended(8), true);
  playStory(short, 6, 8);
  assert.equal(short.ended(8), false);
});

test('a finished story is stored once without touching its resume position', () => {
  const storage = memoryStorage({ 'atlas-story:story-one': JSON.stringify({ time: 0, version: 'v1', rate: 1 }) });
  const store = passport.createStore(storage, fixedNow);
  assert.equal(store.markStoryDone('story-one'), true);
  assert.equal(store.markStoryDone('story-one'), false);
  assert.deepEqual(JSON.parse(storage.getItem(KEY)).storiesDone, ['story-one']);
  assert.equal(storage.getItem('atlas-story:story-one'), JSON.stringify({ time: 0, version: 'v1', rate: 1 }));
});

test('quiz rounds and the story player feed the passport without changing scoring or resume', () => {
  const quizSource = readFileSync(new URL('../dist/quiz.js', import.meta.url), 'utf8');
  const end = quizSource.slice(quizSource.indexOf('async function renderQuizEnd'), quizSource.indexOf('function quizJourneyStrip'));
  assert.match(end, /round\.over = true; round\.ended = true; clearInterval\(quizTimer\);\n  quizPassport\(round\);/);
  // The quiz's own star threshold for its section levels is unchanged.
  assert.match(end, /if \(round\.filter && round\.stars>=possible\/2\) L\.addSectionLevel\(S,round\.filter,playedLevel\);/);
  assert.match(quizSource, /quizRecord\(q,first\);\n  round\.answered\.push\(q\);/);
  assert.equal(quizSource.match(/markQuizLevel\(/g).length, 1);
  assert.match(quizSource, /quizPassportApi\.quizSections = quizPassportSections/);
  const storySource = readFileSync(new URL('../dist/stories.js', import.meta.url), 'utf8');
  assert.equal(storySource.match(/markStoryDone\(/g).length, 1);
  assert.match(storySource, /audio\.addEventListener\('ended',\(\)=>\{\n  const duration=[^\n]*\n  if\(!story\|\|!ending\.ended\(duration\)\|\|!passport\.store\.markStoryDone\(story\.id\)\)return;/);
  assert.match(storySource, /audio\.addEventListener\('seeking',\(\)=>ending\.skip\(\)\)/);
  assert.doesNotMatch(storySource, /setItem\('wonder-atlas-passport'/);
});

// ----- Stamps (invented taxonomy, shelves, quiz sections and stories) -----
const taxonomy = {
  roots: ['hub-sky', 'hub-sea'],
  parents: { 'hub-sky': null, 'hub-sea': null, 'section-clouds': 'hub-sky', 'section-kites': 'section-clouds', 'section-reef': 'hub-sea' },
  aliases: { 'old-reef': 'section-reef' },
  titles: { 'hub-sky': 'Sky', 'hub-sea': 'Sea', 'section-clouds': 'Clouds', 'section-kites': 'Kites', 'section-reef': 'Reef' },
  hubs: [{ id: 'hub-sky', title: 'Sky', cover: 'section-clouds' }],
};
const catalog = () => ({
  taxonomy,
  shelves: [
    { route: 'section-reef', title: 'Shells', cardIds: ['card-s1', 'card-s2'] },
    { route: 'section-kites', title: 'Tails', cardIds: ['card-t1'] },
    { route: 'section-clouds', title: 'Empty', cardIds: [] },
  ],
  quizzes: [{ id: 'section-clouds', levels: [1, 2] }, { id: 'section-reef', levels: [] }],
  stories: [
    { id: 'story-drift', title: 'The Drifting Raft', relatedWorlds: ['old-reef'] },
    { id: 'story-lone', title: 'The Lone Lamp', relatedWorlds: ['nowhere'] },
  ],
});

test('stamps are defined as data, one hub each, in a deterministic order', () => {
  const defs = passport.stampDefinitions(catalog());
  assert.deepEqual(defs.map(d => [d.id, d.hub]), [
    ['shelf:section-kites/Tails', 'hub-sky'],
    ['quiz:section-clouds', 'hub-sky'],
    ['shelf:section-reef/Shells', 'hub-sea'],
    ['story:story-drift', 'hub-sea'],
    ['story:story-lone', 'stories'],
  ]);
  const shelf = defs[0];
  assert.equal(shelf.kind, 'shelf');
  assert.equal(shelf.title, 'Tails');
  assert.equal(shelf.place, 'Kites');
  assert.equal(shelf.href, '#section-kites');
  assert.equal(shelf.todo, 'Listen to every card on Tails');
  assert.equal(typeof shelf.line, 'string');
  assert.deepEqual(shelf.narration, { clip: 'passport-shelf', hubClip: 'passport-shelf-hub-sky', text: shelf.line });
  assert.deepEqual(shelf.art, { frame: 'stamp-shelf', subject: 'card:card-t1' });
  assert.equal(defs[1].href, '#quiz/section-clouds');
  assert.equal(defs[1].title, 'Clouds');
  assert.equal(defs[3].href, '#story/story-drift');
  assert.equal(defs[3].art.subject, 'story:story-drift');
  // Same input, same output; input order of catalog entries within a hub and kind is kept.
  assert.deepEqual(passport.stampDefinitions(catalog()), defs);
  assert.deepEqual(passport.stampDefinitions(null), []);
  assert.equal(passport.hubOf(taxonomy, 'section-kites'), 'hub-sky');
  assert.equal(passport.hubOf(taxonomy, 'old-reef'), 'hub-sea');
  assert.equal(passport.hubOf(taxonomy, 'unknown-route'), 'unknown-route');
});

test('stamps are awarded once each, in definition order, from passport progress', () => {
  const storage = memoryStorage();
  const store = passport.createStore(storage, fixedNow);
  const defs = passport.stampDefinitions(catalog());
  assert.deepEqual(passport.awardStamps(store, defs), []);
  store.markHeard('card-s2');
  store.markQuizLevel('section-clouds', 1);
  store.markStoryDone('story-lone');
  store.markHeard('card-s1');
  store.markHeard('card-t1');
  assert.deepEqual(passport.stampsDue(defs, store.state).map(d => d.id),
    ['shelf:section-kites/Tails', 'shelf:section-reef/Shells', 'story:story-lone']);
  assert.deepEqual(passport.awardStamps(store, defs).map(d => d.id),
    ['shelf:section-kites/Tails', 'shelf:section-reef/Shells', 'story:story-lone']);
  assert.deepEqual(passport.awardStamps(store, defs), []);
  store.markQuizLevel('section-clouds', 2);
  assert.deepEqual(passport.awardStamps(store, defs).map(d => d.id), ['quiz:section-clouds']);
  assert.deepEqual(Object.keys(JSON.parse(storage.getItem(KEY)).stamps).sort(),
    ['quiz:section-clouds', 'shelf:section-kites/Tails', 'shelf:section-reef/Shells', 'story:story-lone']);
});

test('a shelf gaining new cards after its stamp was earned keeps the stamp', () => {
  const store = passport.createStore(memoryStorage(), fixedNow);
  store.markHeard('card-s1'); store.markHeard('card-s2');
  assert.deepEqual(passport.awardStamps(store, passport.stampDefinitions(catalog())).map(d => d.id), ['shelf:section-reef/Shells']);
  const grown = catalog();
  grown.shelves[0].cardIds.push('card-s3');
  grown.quizzes[0].levels.push(3);
  const defs = passport.stampDefinitions(grown);
  const shelf = defs.find(d => d.id === 'shelf:section-reef/Shells');
  assert.equal(passport.stampMet(shelf, store.state), false);
  assert.deepEqual(passport.awardStamps(store, defs), []);
  assert.equal(store.hasStamp('shelf:section-reef/Shells'), true);
  const book = passport.passportBook(defs, store.state, taxonomy);
  const entry = book.find(h => h.hub === 'hub-sea').stamps.find(s => s.id === shelf.id);
  assert.equal(entry.earned, true);
  assert.equal(entry.date, '2026-03-04T05:06:07.000Z');
  // Hearing the new card later awards nothing twice and keeps the first date.
  store.markHeard('card-s3');
  assert.deepEqual(passport.awardStamps(store, defs), []);
  assert.equal(store.stampDate(shelf.id), '2026-03-04T05:06:07.000Z');
});

test('the passport book groups stamps by hub and never drops an earned stamp', () => {
  const state = {
    version: 1, heardCards: ['card-t1'], quizDone: {}, storiesDone: [],
    stamps: {
      'shelf:section-kites/Tails': '2026-01-01T00:00:00.000Z',
      'shelf:section-reef/Renamed shelf': '2026-01-02T00:00:00.000Z',
      'story:story-retired': '2026-01-03T00:00:00.000Z',
    },
  };
  const book = passport.passportBook(passport.stampDefinitions(catalog()), state, taxonomy);
  assert.deepEqual(book.map(h => [h.hub, h.title]), [['hub-sky', 'Sky'], ['hub-sea', 'Sea'], ['stories', 'Stories']]);
  assert.deepEqual(book[0].stamps.map(s => [s.id, s.earned]), [['shelf:section-kites/Tails', true], ['quiz:section-clouds', false]]);
  assert.deepEqual(book[1].stamps.map(s => [s.id, s.earned, !!s.retired]), [
    ['shelf:section-reef/Shells', false, false], ['story:story-drift', false, false], ['shelf:section-reef/Renamed shelf', true, true]]);
  assert.deepEqual(book[2].stamps.map(s => [s.id, s.earned, !!s.retired]), [['story:story-lone', false, false], ['story:story-retired', true, true]]);
  // Every stamp appears in exactly one hub.
  const ids = book.flatMap(h => h.stamps.map(s => s.id));
  assert.equal(new Set(ids).size, ids.length);
});

test('stamps never expire or count down and nothing about time or streaks is defined', () => {
  const store = passport.createStore(memoryStorage(), () => new Date('2026-01-01T00:00:00.000Z'));
  store.markStoryDone('story-drift');
  passport.awardStamps(store, passport.stampDefinitions(catalog()));
  // Years later, with no further activity, the stamp is still earned and due-list stays empty.
  const later = passport.createStore({ getItem: () => JSON.stringify(store.state), setItem() {} }, () => new Date('2031-01-01T00:00:00.000Z'));
  assert.equal(later.hasStamp('story:story-drift'), true);
  assert.deepEqual(passport.stampsDue(passport.stampDefinitions(catalog()), later.state), []);
  const fields = Object.keys(passport.stampDefinitions(catalog())[0]);
  for (const name of fields) assert.doesNotMatch(name, /streak|expire|deadline|daily|remind/i);
});

test('in the browser, progress events award due stamps from the live catalog and announce them', () => {
  const storage = memoryStorage();
  const listeners = {};
  const events = [];
  const window = {
    localStorage: storage,
    addEventListener: (name, fn) => { (listeners[name] ||= []).push(fn); },
    dispatchEvent: event => { events.push(event); },
    WonderStoryData: [{ id: 'story-drift', title: 'The Drifting Raft', relatedWorlds: ['section-reef'] }],
  };
  class CustomEvent { constructor(type, init) { this.type = type; this.detail = init.detail; } }
  runInNewContext(readFileSync(new URL('../dist/passport-store.js', import.meta.url), 'utf8') +
    '\nwindow.WonderPassport.shelfRoutes=function(){return ["section-reef"];};' +
    'window.WonderPassport.shelves=function(){return [{route:"section-reef",title:"Shells",cardIds:["card-s1"]}];};',
    { window, CustomEvent, atlasTaxonomy: taxonomy });
  const api = window.WonderPassport;
  api.store.markHeard('card-s1');
  listeners['wonder-passport:heard'].forEach(fn => fn());
  assert.deepEqual(events.map(e => [e.type, e.detail.stamp.id, e.detail.stamp.hub]), [['wonder-passport:stamp', 'shelf:section-reef/Shells', 'hub-sea']]);
  // Story finished before stamps existed: awarded on page load, once.
  api.store.markStoryDone('story-drift');
  listeners.load.forEach(fn => fn());
  listeners['wonder-passport:story'].forEach(fn => fn());
  assert.deepEqual(events.map(e => e.detail.stamp.id), ['shelf:section-reef/Shells', 'story:story-drift']);
  assert.deepEqual(JSON.parse(JSON.stringify(api.book().map(h => [h.hub, h.stamps.length]))), [['hub-sea', 2]]);
});
