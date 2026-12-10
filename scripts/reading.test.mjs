// node --test scripts/reading.test.mjs
// Learn to Read: engine (tokens, decodability, evidence, mastery, scheduling, placement, migrations) and the
// content validator, with positive and negative fixtures.
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, writeFileSync, cpSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { readFileSync } from 'node:fs';
import { loadEngine, loadSources, validate, hasSources, compile, audioPlan, sequenceTable } from './reading.mjs';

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
test('mastery: receptive and assisted answers never make a skill secure; varied delayed evidence does', () => {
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
test('scheduler: a miss brings a skill back for review without erasing evidence', () => {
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

// ---- neutral fixture: curriculum, lexicon and audio that live in Git (scripts/fixtures/reading/), so the
// foundations checks run everywhere. The words and names are invented test data, not the real curriculum.
const FIX = fileURLToPath(new URL('./fixtures/reading/', import.meta.url));
const fix = () => loadSources(FIX);
const fixCur = () => { const f = fix(); return E.Curriculum({ curriculum: f.curriculum, lexicon: f.lexicon }); };
const lessonN = (f, title) => f.curriculum.lessons.find(l => l.title === title).n;

test('fixture: lexicon decodability covers digraphs, inflections, homographs, irregular parts and unknown words', () => {
  const f = fix(), c = fixCur();
  assert.equal(c.decodable('sat', 1).ok, true);
  assert.equal(c.decodable('sit', 1).ok, false);
  assert.equal(c.wordLesson('ship').lesson, lessonN(f, 'sh'));                         // multi-letter grapheme
  assert.equal(c.wordLesson('pins').lesson, lessonN(f, '-s endings'));                  // +s says /z/
  assert.equal(c.wordLesson('cats').lesson, lessonN(f, 'the other letters'));           // +s taught earlier than c
  assert.equal(c.wordLesson('jumped').lesson, lessonN(f, '-ed endings'));
  assert.equal(c.wordLesson('landed').lesson, lessonN(f, '-ed endings'));               // +ed says /id/
  assert.equal(c.wordLesson('read').lesson, lessonN(f, 'ea says /ee/'));                // homograph: earliest reading wins
  assert.equal(c.wordLesson('bread').lesson, lessonN(f, 'ea says /e/'));
  assert.equal(c.entries('read').length, 2);
  const unknown = c.wordLesson('zzyzzx');
  assert.equal(unknown.known, false);
  assert.equal(unknown.lesson, Infinity);
  // 'said' has an irregular part: never decodable by pattern, readable once introduced as a tricky word.
  const said = E.parseTokens(f.lexicon.said[0]);
  assert.deepEqual(plain(said.map(t => [t.g, t.irregular])), [['s', false], ['ai', true], ['d', false]]);
  assert.equal(said[1].key, 'ai:eh!');
  assert.deepEqual(plain(said[1].phones), ['eh']);
  assert.equal(E.soundBoxes(said).length, 3);
  assert.equal(c.decodable('said', lessonN(f, 'sh') - 1).ok, false);
  assert.equal(c.wordLesson('said').tricky, true);
  assert.equal(c.decodable('said', lessonN(f, 'sh')).ok, true);
});

test('fixture: the neutral sources validate cleanly', () => {
  const { errors, warnings } = validate(fix());
  assert.deepEqual(errors, []);
  assert.ok(warnings.some(w => /audio ph:ae: pending/.test(w)));
});

test('phonemes, graphemes and letter names are distinct', () => {
  assert.equal(E.phonemeIPA(['sh']), '/ʃ/');
  assert.equal(E.phonemeIPA(['k', 'w']), '/kw/');
  assert.deepEqual(plain(E.letterNames('sh')), ['ess', 'aitch']);
  assert.deepEqual(plain(E.letterNames('+ed')), ['ee', 'dee']);
  assert.deepEqual(plain(E.letterNames('a_e')), ['ay', 'ee']);
  assert.equal(Object.keys(E.LETTER_NAMES).length, 26);
  // Every phone the lexicon builder can emit is in the inventory, and nothing else is.
  const arpabet = 'aa ae ah ao aw ax ay b ch d dh eh er ey f g hh ih iy jh k l m n ng ow oy p r s sh t th uh uw v w y z zh'.split(' ');
  assert.deepEqual(Object.keys(E.PHONEMES).sort(), arpabet);
  const table = sequenceTable(fix(), E);
  assert.match(table, /\| 3 \| L003 \| digraphs \| sh → \/ʃ\/ \(ess-aitch\) \| said \|/);
  assert.match(table, /Plural -s comes early/);
});

test('scope and sequence: stages follow the reference order unless a deviation is written down', () => {
  const f = fix();
  assert.deepEqual(plain(E.stageOrder(f.curriculum.lessons).map(e => [e.lesson.id, e.stage, e.ahead])),
    [['L004', 'morphology', ['silent-e', 'vowel-teams']]]);
  const noNote = structuredClone(f);
  delete noNote.curriculum.lessons[3].deviation;
  assert.match(validate(noNote).errors.join('\n'), /L004: starts morphology before silent-e, vowel-teams; add a "deviation"/);
  const odd = structuredClone(f);
  odd.curriculum.lessons[1].stage = 'vowels';
  odd.curriculum.lessons[2].skills[0].keys = ['sh:sx'];
  delete odd.curriculum.lessons[5].ref;
  const errors = validate(odd).errors.join('\n');
  assert.match(errors, /L002: unknown stage "vowels"/);
  assert.match(errors, /key "sh:sx" uses sx, not a US English phoneme/);
  assert.doesNotMatch(errors, /L006: no "ref"/);                                       // a warning normally
  assert.match(validate(odd, { strict: true }).errors.join('\n'), /L006: no "ref"/);
});

test('scope and sequence: connected text comes before the alphabet is complete', () => {
  const late = structuredClone(fix());
  late.lessons = late.lessons.map(L => ({ ...L, sentences: [] }));
  late.books = [];
  assert.match(validate(late).errors.join('\n'), /connected text first appears at lesson none, but the alphabet is complete at lesson 5/);
  const early = structuredClone(fix());
  early.books[0].afterLesson = 6;
  early.lessons = early.lessons.map(L => ({ ...L, sentences: [] }));
  assert.match(validate(early).errors.join('\n'), /first appears at lesson 6/);
});

test('lexicon: unknown phones and irregular words used as decodable text are rejected', () => {
  const f = structuredClone(fix());
  f.lexicon.zop = ['z.z o.aa p.q'];
  f.lexicon.was = ['w.w a.ah! s.z'];
  f.lessons[1].sentences = [{ text: 'Tip said in a tin.' }, { text: 'Pat was in a tin.' }];
  const errors = validate(f).errors.join('\n');
  assert.match(errors, /lexicon zop: unknown phone q/);
  assert.match(errors, /"said" is a tricky word, introduced at lesson 3/);
  assert.match(errors, /"was" has an irregular part \(a\); introduce it as a tricky word first/);
});

test('audio: phonemes and blends ship only after an approved audition; rejected and joined clips never ship', () => {
  assert.equal(E.clipKind('ph:s'), 'phoneme');
  assert.equal(E.clipKind('b:sat'), 'blend');
  assert.equal(E.clipKind('x:sat'), null);
  const entry = { file: 'audio/reading/x.mp3' }, ok = { status: 'approved' };
  assert.equal(E.clipPolicy('ph:s', entry, ok).ok, true);
  assert.equal(E.clipPolicy('ph:s', entry, { status: 'pending' }).ok, false);
  assert.equal(E.clipPolicy('ph:s', entry).ok, false);
  assert.equal(E.clipPolicy('b:sat', { ...entry, method: 'concatenated' }, ok).ok, false);
  assert.equal(E.clipPolicy('w:sat', entry).ok, true);                                  // unreviewed whole words may ship
  assert.equal(E.clipPolicy('w:sat', entry, { status: 'rejected' }).ok, false);
  const { data } = compile(fix(), { exists: () => true });
  assert.deepEqual(Object.keys(data.audio).sort(), ['b:sat', 'ph:s', 'w:sat']);         // not ph:ae (pending) or w:tap (rejected)
  assert.deepEqual(Object.keys(data.audioReviewed).sort(), ['b:sat', 'ph:s', 'w:sat']);
  assert.deepEqual(Object.keys(compile(fix(), { exists: () => false }).data.audio), []);
});

test('audio: the pilot worklist names every phoneme, whole word and blend its lessons use', () => {
  const plan = audioPlan(fix(), E);
  const status = id => (plan.find(c => c.id === id) || {}).status;
  assert.equal(status('ph:s'), 'approved');
  assert.equal(status('ph:ae'), 'pending');
  assert.equal(status('w:tap'), 'rejected');
  assert.equal(status('b:tin'), 'missing');
  assert.equal(status('ph:sh'), undefined);                                             // L003 has no lesson file yet
  assert.ok(plan.some(c => c.id === 'w:a' && c.lesson === 'L001'));                    // tricky words need a clip too
  const strict = validate(fix(), { strict: true }).errors.join('\n');
  assert.match(strict, /audio ph:ae: pending \(pilot phoneme, used in L001\)/);
  assert.match(strict, /audio b:tin: missing/);
  const bad = structuredClone(fix());
  bad.audioLock['ph:qq'] = { file: 'audio/reading/qq.mp3', source: 'recorded', credit: 'x' };
  bad.audioLock['b:pat'] = { file: 'audio/reading/b-pat.mp3', source: 'tts', credit: 'x', method: 'concatenated' };
  bad.audioLock['ph:t'] = { file: 'clips/t.wav' };
  bad.audioReview['ph:t'] = { status: 'approved' };
  const errors = validate(bad).errors.join('\n');
  assert.match(errors, /ph:qq: "qq" is not a US English phoneme/);
  assert.match(errors, /b:pat: blends are one connected recording/);
  assert.match(errors, /ph:t: "file" must be/);
  assert.match(errors, /ph:t: "source" must be/);
  assert.match(errors, /ph:t: needs "credit"/);
  assert.match(errors, /audio-review ph:t: an audition needs "reviewer" and "at"/);
});

test('engine source avoids syntax newer than Safari 15 supports', () => {
  const source = readFileSync(new URL('../dist/reading-engine.js', import.meta.url), 'utf8');
  for (const pattern of [/\?\?/, /\?\./, /\bawait\b/, /=>/, /\bclass\b/, /\.at\(/, /structuredClone/]) {
    assert.doesNotMatch(source.replace(/\/\*[\s\S]*?\*\/|\/\/.*$/gm, '').replace(/'(?:\\.|[^'\\\n])*'/g, "''"), pattern);
  }
});
