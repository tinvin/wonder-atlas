// node --test scripts/scale.test.mjs
// Validates the Scale Explorer data and helpers: ordering, units, ratios, narration and progress storage.
import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';

// The code is public (dist/scale-core.js, tested with neutral fixtures in explorer-core.test.mjs);
// these content checks run when the private checkpoints are hydrated into dist/scale-data.js.
const sandbox = {};
sandbox.globalThis = sandbox;
runInNewContext(readFileSync(new URL('../dist/scale-core.js', import.meta.url), 'utf8'), sandbox);
const file = new URL('../dist/scale-data.js', import.meta.url);
const hydrated = existsSync(file);
if (hydrated) {
  runInNewContext(readFileSync(file, 'utf8'), sandbox);
  assert.ok(sandbox.ScaleCore.checkpoints.length, 'Hydrated data must fill ScaleCore');
}
const core = hydrated ? sandbox.ScaleCore : undefined;
const cps = core?.checkpoints;
const dataTest = (name, fn) => test(name, {skip: !core && 'hydrate private R2 data for content validation'}, fn);

dataTest('ids are unique, sizes are positive and strictly increasing', () => {
  assert.equal(new Set(cps.map(c => c.id)).size, cps.length);
  cps.forEach((c, i) => {
    assert.ok(Number.isFinite(c.meters) && c.meters > 0, c.id);
    if (i) assert.ok(c.meters > cps[i - 1].meters, `${c.id} must be bigger than ${cps[i - 1].id}`);
  });
});
dataTest('the data spans atoms to the observable universe and every checkpoint fits the slider', () => {
  assert.ok(cps[0].meters < 1e-14 && cps.at(-1).meters > 1e26);
  for (const c of cps) {
    const l = core.logOf(c.meters);
    assert.ok(l >= core.LOG_MIN && l <= core.LOG_MAX, c.id);
  }
  assert.equal(core.logToSlider(core.LOG_MIN), 0);
  assert.equal(core.logToSlider(core.LOG_MAX), core.SLIDER_MAX);
});
dataTest('every checkpoint has a name, icon, measure, source and short narration', () => {
  for (const c of cps) {
    for (const k of ['name', 'icon', 'measure', 'source', 'say']) assert.ok(c[k] && String(c[k]).trim(), `${c.id}.${k}`);
    assert.ok(c.say.split(/\s+/).length <= 45, `${c.id} narration is too long`);
    assert.ok(Number.isInteger(c.sig) && c.sig >= 1 && c.sig <= 5, `${c.id}.sig`);
  }
});
dataTest('every checkpoint has a drawing in scale-art.js', () => {
  runInNewContext(readFileSync(new URL('../dist/scale-art.js', import.meta.url), 'utf8'), sandbox);
  for (const c of cps) assert.ok(sandbox.ScaleArt.has(c.id), `${c.id} has no drawing`);
});
dataTest('every photo is a cropped release picture with a credit, a licence and a source page', () => {
  for (const c of cps.filter(c => c.photo)) {
    assert.equal(c.photo.file, `media/scale/${c.id}.webp`, c.id);
    assert.match(c.photo.credit, /, (public domain|CC [A-Z-]+( \d\.\d)?( [A-Z]+)?)$/, c.id);
    assert.match(c.photo.source, /^https:\/\/(commons\.wikimedia\.org|images\.nasa\.gov|www\.inaturalist\.org)\//, c.id);
  }
  assert.ok(cps.filter(c => c.photo).length >= 25, 'most checkpoints have a real photo');
});
dataTest('displayed sizes are produced from the stored measurement, with the right units', () => {
  const size = id => core.sizeText(cps.find(c => c.id === id));
  assert.equal(size('proton'), 'about 1.7 fm');
  assert.equal(size('red-blood-cell'), 'about 7 µm');
  assert.equal(size('everest'), '8,849 m');
  assert.equal(size('earth'), '12,742 km');
  assert.equal(size('earth-sun'), '1 AU');
  assert.equal(size('proxima'), 'about 4.25 light-years');
  assert.equal(size('universe'), 'about 93 billion light-years');
  assert.equal(core.formatLength(1e-9).text, '1 nm');
  assert.equal(core.formatLength(core.LIGHT_YEAR).text, '1 light-year');
});
dataTest('reference conversions match their definitions', () => {
  assert.equal(core.AU, 149597870700);
  assert.equal(core.LIGHT_YEAR, 9460730472580800);
  const sun = cps.find(c => c.id === 'sun'), earthSun = cps.find(c => c.id === 'earth-sun');
  assert.ok(Math.abs(earthSun.meters / sun.meters - 107.5) < 0.5);
});
dataTest('ratio wording never shows a mantissa of ten and never lies by rounding', () => {
  assert.equal(core.times(3.5), '3.5');
  assert.equal(core.times(63000), '63 thousand');
  assert.equal(core.times(9.96e14), '1 × 10¹⁵');
  assert.equal(core.times(7.5e6), '7.5 million');
  cps.forEach((c, i) => {
    const prev = core.versusPrevious(i);
    if (i === 0) assert.equal(prev, null);
    else assert.ok(Math.abs(prev.ratio - c.meters / cps[i - 1].meters) < 1e-9 * prev.ratio);
    assert.ok(!/10 × 10/.test(core.versusPerson(c).text), c.id);
  });
  assert.match(core.versusPerson(cps.find(c => c.id === 'person')).text, /compared/);
  assert.match(core.versusPerson(cps[0]).text, /A person’s height is about/);
  assert.match(core.versusPerson(cps.find(c => c.id === 'earth')).text, /times a person’s height/);
});
dataTest('nearest and neighbour move one checkpoint at a time and stop at the ends', () => {
  const l = i => core.logOf(cps[i].meters);
  assert.equal(core.nearest(l(5)), 5);
  assert.equal(core.neighbour(l(5), 1), 6);
  assert.equal(core.neighbour(l(5), -1), 4);
  assert.equal(core.neighbour(l(5) + 0.4, -1), 5);
  assert.equal(core.neighbour(l(0), -1), 0);
  assert.equal(core.neighbour(l(cps.length - 1), 1), cps.length - 1);
});
dataTest('progress migrates safely from bad or partial storage', () => {
  assert.deepEqual(core.migrate(null), core.freshProgress());
  assert.deepEqual(core.migrate('not json'), core.freshProgress());
  assert.deepEqual(core.migrate('{"v":2}'), core.freshProgress());
  const p = core.migrate(JSON.stringify({ v: 1, log: 999, seen: ['earth', 'earth', 'nope'] }));
  assert.equal(p.log, core.LOG_MAX);
  assert.deepEqual([...p.seen], ['earth']);
});
test('the page wires the explorer into the router, navigation and the offline shell', () => {
  const html = readFileSync(new URL('../dist/index.html', import.meta.url), 'utf8');
  assert.match(html, /id="scale-explorer"/);
  assert.ok(html.indexOf('<script src="scale-core.js') > 0 && html.indexOf('<script src="scale-core.js') < html.indexOf('<script src="scale-data.js') &&
    html.indexOf('<script src="scale-data.js') < html.indexOf('<script src="scale.js') &&
    html.indexOf('<script src="scale-art.js') > 0 && html.indexOf('<script src="scale-art.js') < html.indexOf('<script src="scale.js'));
  assert.match(html, /scale\.css/);
  assert.match(readFileSync(new URL('../dist/quiz.js', import.meta.url), 'utf8'), /#scale-explorer/);
  assert.match(readFileSync(new URL('../dist/picture-shelves.js', import.meta.url), 'utf8'), /scale-explorer/);
});

test('the explorer speaks with recorded clips only, through the shared narrator', () => {
  const source = readFileSync(new URL('../dist/scale.js', import.meta.url), 'utf8');
  assert.doesNotMatch(source, /speechSynthesis|SpeechSynthesisUtterance|speakInstead|new Audio\(/);
  assert.match(source, /var voice = window\.FeatureVoice;/);
  // Opening says how to play; every tap says where it landed.
  assert.match(source, /say\('scale-ui-intro'\);/);
  assert.match(source, /if \(speak\) say\(exact \? clipOf\(cps\[i\]\) : typeof speak === 'string' \? speak : 'scale-ui-between'\);/);
  assert.match(source, /setLog\(log \+ 1, true, 'scale-ui-bigger'\)/);
  assert.match(source, /if \(!open\) \{ if \(was\) quiet\(\); return; \}/);
  // Only a pointer release snaps the slider, so arrow keys can step away from a checkpoint.
  assert.match(source, /addEventListener\('pointerdown', function \(\) \{ dragging = true; \}\)/);
  assert.match(source, /if \(snap && Math\.abs\(core\.logOf\(cps\[i\]\.meters\) - log\) <= 0\.25\)/);
  // The children's slider: arrow keys and VoiceOver swipes move a whole checkpoint, and letting go lands on one.
  assert.match(source, /id="scale-kid-slider"/);
  assert.match(source, /kid\.addEventListener\('keydown'/);
  // Photos are credited on screen and fall back to the drawing when they cannot load.
  assert.match(source, /'Photo: ' \+ photo\.credit/);
  assert.match(source, /host\.addEventListener\('error', function \(event\) \{/);
  assert.match(source, /if \(!kidPointer && i === kidFrom && p !== kidFrom\)/);
});
test('the measurement review gate needs a reviewer and date before it says the facts were checked', () => {
  const c = sandbox.ScaleCore;
  assert.deepEqual([...c.reviewProblems({status: 'pending'})], []);
  assert.equal(c.reviewedText({status: 'pending'}), '');
  assert.equal(c.reviewProblems({status: 'approved'}).length, 2);
  assert.equal(c.reviewedText({status: 'approved', by: 'A. Reviewer'}), '');
  assert.equal(c.reviewedText({status: 'approved', by: 'A. Reviewer', at: '2026-12-10'}), 'Measurements checked 2026-12-10.');
  assert.equal(c.reviewProblems({status: 'done'}).length, 1);
});
