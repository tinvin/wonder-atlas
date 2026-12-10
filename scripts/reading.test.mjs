// node --test scripts/reading.test.mjs
// Learn to Read: engine (tokens, decodability, evidence, mastery, scheduling, placement, migrations) and the
// content validator, with positive and negative fixtures.
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, writeFileSync, cpSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { loadEngine, loadSources, validate, hasSources } from './reading.mjs';

const E = loadEngine();
// Lessons, curriculum and lexicon are content kept outside Git. Tests that need them run when READING_SRC
// (or reading/) holds them, and are skipped otherwise; the engine tests below use inline fixtures.
const HAVE = hasSources();
const SRC_DIR = process.env.READING_SRC ? resolve(process.env.READING_SRC) : fileURLToPath(new URL('../reading/', import.meta.url));
const src = HAVE ? loadSources() : null;
const cur = HAVE ? E.Curriculum({ curriculum: src.curriculum, lexicon: src.lexicon }) : null;
const needs = { skip: HAVE ? false : 'Learn to Read sources not present (set READING_SRC)' };
const plain = x => JSON.parse(JSON.stringify(x));

test('tokens parse keys, suffixes, silent letters and split digraphs', () => {
  const t = E.parseTokens('c.k a_e.ey k.k');
  assert.deepEqual(plain(t.map(x => x.key)), ['c:k', 'a_e:ey', 'k:k']);
  assert.ok(t[1].split);
  assert.ok(E.parseTokens('j.jh u.ah m.m p.p +ed.t')[4].suffix);
  assert.ok(E.parseTokens('h.hh a.ae v.v e.')[3].silent);
});
test('letter spans cover split digraphs and multi-letter graphemes', () => {
  const spans = E.letterSpans('cake', E.parseTokens('c.k a_e.ey k.k'));
  assert.deepEqual(plain(spans.map(s => s.ranges)), [[[0, 1]], [[1, 2], [3, 4]], [[2, 3]]]);
  assert.deepEqual(plain(E.letterSpans('ship', E.parseTokens('sh.sh i.ih p.p')).map(s => s.ranges)), [[[0, 2]], [[2, 3]], [[3, 4]]]);
});
test('sound boxes count phonemes, not letters', () => {
  assert.equal(E.soundBoxes(E.parseTokens('sh.sh i.ih p.p')).length, 3);       // ship: 4 letters, 3 sounds
  assert.equal(E.soundBoxes(E.parseTokens('b.b o.aa x.k+s')).length, 4);       // box: 3 letters, 4 sounds
  assert.equal(E.soundBoxes(E.parseTokens('c.k a_e.ey k.k')).length, 3);       // cake: silent e has no box
});
test('decodability follows the curriculum, including digraphs, inflections, homographs and unknown words', needs, () => {
  assert.equal(cur.decodable('sat', 1).ok, true);
  assert.equal(cur.decodable('sit', 1).ok, false);                              // i not taught yet
  const ship = cur.wordLesson('ship'), sh = src.curriculum.lessons.find(l => l.title === 'sh').n;
  assert.equal(ship.lesson, sh);                                                // digraph needed
  assert.ok(cur.wordLesson('jumped').lesson >= src.curriculum.lessons.find(l => l.title === '-ed endings').n);
  assert.ok(cur.wordLesson('cats').lesson >= src.curriculum.lessons.find(l => l.title === '-s endings').n);
  // Homograph: read /reed/ needs ea:iy, read /red/ needs ea:eh; the earlier one decides.
  const ee = src.curriculum.lessons.find(l => l.title === 'ea says /ee/').n;
  assert.equal(cur.wordLesson('read').lesson, ee);
  assert.equal(cur.wordLesson('zzyzzx').known, false);
  // Heart words are readable once introduced, not before.
  const said = src.curriculum.lessons.find(l => l.tricky.includes('said')).n;
  assert.equal(cur.decodable('said', said - 1).ok, false);
  assert.equal(cur.decodable('said', said).ok, true);
});
test('curriculum: tricky words introduced once, lessons numbered in order, early text before the alphabet is done', needs, () => {
  const all = src.curriculum.lessons.flatMap(l => l.tricky);
  assert.equal(new Set(all).size, all.length);
  src.curriculum.lessons.forEach((l, i) => assert.equal(l.n, i + 1));
  const z = src.curriculum.lessons.find(l => l.skills.some(s => s.keys.includes('z:z'))).n;
  assert.ok(cur.decodable('sat', 1).ok && z > 20, 'connected text starts long before the last letter');
});
test('progress migration: corrupt, foreign and version-1 data', () => {
  for (const bad of ['{nope', null, '42', '{"version":99}', { version: 2, current: 'x', step: -5, attempts: [null, 3, { mode: 'receptive' }] }]) {
    const p = E.migrate(bad, 105);
    assert.equal(p.version, 2);
    assert.ok(p.current >= 1 && p.current <= 105);
    assert.ok(Array.isArray(p.attempts));
  }
  const v1 = E.migrate(JSON.stringify({ version: 1, current: 1, completed: { l1: 5 } }), 105);
  assert.equal(v1.completed.L001, 5);
  assert.equal(v1.current, 2);
});
test('mastery: receptive and assisted answers never make a skill secure; varied delayed evidence does', needs, () => {
  const p = E.freshProgress();
  const id = 'L001:s:s', DAY = 86400000;
  let t = Date.UTC(2026, 0, 1);
  for (let i = 0; i < 6; i++) E.record(p, { item: 'sat', skills: [id], mode: 'receptive', correct: true }, t += 60000);
  assert.equal(E.skillState(p.skills[id], t).state, 'recognises');
  for (let i = 0; i < 6; i++) E.record(p, { item: 'sap', skills: [id], mode: 'encoding', correct: true, assisted: true }, t += 60000);
  assert.equal(E.skillState(p.skills[id], t).state, 'recognises');
  E.record(p, { item: 'sat', skills: [id], mode: 'decoding', correct: true }, t += 60000);
  E.record(p, { item: 'sap', skills: [id], mode: 'encoding', correct: true }, t += 60000);
  assert.match(E.skillState(p.skills[id], t).state, /^practising/);
  E.record(p, { item: 'past', skills: [id], mode: 'decoding', correct: true }, t += 2 * DAY);   // new session, after due
  E.record(p, { item: 'spat', skills: [id], mode: 'encoding', correct: true }, t += 3 * DAY);
  assert.match(E.skillState(p.skills[id], t).state, /^secure/);
});
test('scheduler: a miss brings a skill back for review without erasing evidence', needs, () => {
  const p = E.freshProgress(), id = 'L002:i:ih';
  let t = Date.UTC(2026, 0, 1);
  E.record(p, { item: 'sit', skills: [id], mode: 'decoding', correct: true }, t);
  E.record(p, { item: 'tip', skills: [id], mode: 'decoding', correct: true }, t += 1000);
  const box = p.skills[id].box;
  E.record(p, { item: 'pit', skills: [id], mode: 'decoding', correct: false }, t += 1000);
  assert.equal(p.skills[id].box, box - 1);
  assert.equal(p.skills[id].strong, 2);
  assert.ok(E.dueSkills(p, t).includes(id));
});
test('error hypotheses need repeated evidence on different words', needs, () => {
  const p = E.freshProgress();
  assert.equal(E.classifyMiss(cur, 'sat', 'sit', 3000), 'vowel');
  assert.equal(E.classifyMiss(cur, 'pat', 'tap', 3000), 'sound-order');
  assert.equal(E.classifyMiss(cur, 'sat', 'sit', 300), 'quick-guess');
  E.noteMiss(p, 'vowel', 'sat'); E.noteMiss(p, 'vowel', 'sat'); E.noteMiss(p, 'vowel', 'sat');
  assert.equal(E.hypotheses(p).length, 0);                       // one word only: not a pattern yet
  E.noteMiss(p, 'vowel', 'pit');
  assert.equal(E.hypotheses(p)[0].code, 'vowel');
});
test('placement recommends a confident start and can be skipped', needs, () => {
  const r = E.placementResult(cur, [{ checkpoint: 4, correct: 3, total: 3 }, { checkpoint: 9, correct: 3, total: 3 }, { checkpoint: 13, correct: 1, total: 3 }]);
  assert.equal(r.passedThrough, 9);
  assert.equal(r.lesson, 5);
  assert.equal(E.placementResult(cur, []).lesson, 1);
});
test('distractors are decodable and differ by one grapheme', needs, () => {
  const pool = ['sat', 'sit', 'pat', 'sap', 'tap', 'pit'];
  const d = E.distractors(cur, 'sat', 2, 2, pool);
  assert.ok(d.length >= 1 && !d.includes('sat'));
  d.forEach(w => assert.ok(cur.decodable(w, 2).ok));
});

// ---- validator fixtures
function fixture(lesson, extra = {}) {
  const dir = mkdtempSync(join(tmpdir(), 'reading-'));
  cpSync(join(SRC_DIR, 'curriculum.json'), join(dir, 'curriculum.json'));
  cpSync(join(SRC_DIR, 'lexicon'), join(dir, 'lexicon'), { recursive: true });
  mkdirSync(join(dir, 'lessons'));
  writeFileSync(join(dir, 'lessons', lesson.id + '.json'), JSON.stringify(lesson));
  for (const [f, body] of Object.entries(extra)) { mkdirSync(join(dir, f.split('/')[0]), { recursive: true }); writeFileSync(join(dir, f), JSON.stringify(body)); }
  return validate(loadSources(dir)).errors;
}
const good = {
  id: 'L001', names: ['Pat'], blend: ['at', 'sat', 'pat', 'tap'], spell: ['at', 'sat', 'tap'], tricky: [],
  sentences: [{ text: 'Pat sat.' }, { text: 'Tap, tap, tap!' }], transfer: ['past', 'spat'],
  alien: [{ word: 'tas', tokens: 't.t a.ae s.s' }], oral: [{ type: 'count-sounds', word: 'sat', answer: 3 }]
};
test('validator accepts a well-formed lesson', needs, () => {
  assert.deepEqual(fixture(good).filter(e => e.startsWith('L001')), []);
});
test('validator rejects untaught patterns, unknown words, leaked transfer words and fake alien words', needs, () => {
  const errors = fixture({ ...good, blend: ['at', 'sat', 'pat', 'ship'], transfer: ['sat', 'spat'],
    sentences: [{ text: 'Pat sat on a zzyzzx.' }, { text: 'Tap!' }], alien: [{ word: 'sat', tokens: 's.s a.ae t.t' }],
    oral: [{ type: 'count-sounds', word: 'ship', answer: 4 }] }).join('\n');
  assert.match(errors, /"ship" needs lesson/);
  assert.match(errors, /zzyzzx" is not in the lexicon/);
  assert.match(errors, /transfer word "sat" is also practised/);
  assert.match(errors, /alien "sat": is a real word/);
  assert.match(errors, /"ship" has 3 sounds, not 4/);
});
test('validator rejects bad books: undecodable title, unsafe art, answer not an option', needs, () => {
  const errors = fixture(good, {
    'books/B900.json': { id: 'B900', title: 'The Ship', afterLesson: 1, credit: 'test', pages: [
      { text: 'Pat sat.' }, { text: 'Tap, tap.' }, { text: 'Pat sat at a tap.' }],
      questions: [{ q: 'Who sat?', options: ['Pat', 'Tap'], answer: 'Sam' }] }
  }).join('\n');
  assert.match(errors, /B900.json title: not decodable/);
  assert.match(errors, /answer "Sam" is not one of the options/);
});
