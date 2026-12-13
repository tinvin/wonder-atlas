// node --test scripts/explorer-core.test.mjs
// Tests the public explorer code (dist/scale-core.js and dist/cutaway-core.js) with small invented
// fixtures, so the logic is checked in CI without the private datasets. scale.test.mjs and
// cutaways.test.mjs check the real content when it is hydrated.
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';

const source = file => readFileSync(new URL('../dist/' + file, import.meta.url), 'utf8');
function load(file) {
  const sandbox = {};
  sandbox.globalThis = sandbox;
  runInNewContext(source(file), sandbox);
  return sandbox;
}
// Objects made inside the sandbox have their own prototypes; compare them as plain data.
const plain = value => JSON.parse(JSON.stringify(value));

// ---------- Scale explorer ----------

function scale() {
  const core = load('scale-core.js').ScaleCore;
  core.use([
    {id: 'grain', name: 'Sand grain', icon: '•', measure: 'Width across', meters: 5e-4, sig: 1, say: 'A grain.', source: 'Fixture.'},
    {id: 'person', name: 'Person', icon: '🧍', measure: 'Height', meters: 1.7, sig: 2, say: 'A person.', source: 'Fixture.'},
    {id: 'hill', name: 'Hill', icon: '⛰️', measure: 'Height', meters: 300, sig: 1, say: 'A hill.', source: 'Fixture.'},
    {id: 'orbit', name: 'Sample orbit', icon: '↔️', measure: 'Distance', meters: core.AU, sig: 4, exact: true, say: 'An orbit.', source: 'Fixture.'},
    {id: 'far', name: 'Far away', icon: '✨', measure: 'Distance', meters: 4.2 * core.LIGHT_YEAR, sig: 3, say: 'Far.', source: 'Fixture.'}
  ]);
  return core;
}

test('scale: the code has no checkpoints until its data adds them', () => {
  const core = load('scale-core.js').ScaleCore;
  assert.equal(core.checkpoints.length, 0);
  const list = core.use([{id: 'a', meters: 1}]);
  assert.equal(list, core.checkpoints, 'use() fills the same array the helpers read');
  core.use([{id: 'b', meters: 2}, {id: 'c', meters: 3}]);
  assert.deepEqual(plain(core.checkpoints.map(c => c.id)), ['b', 'c']);
});

test('scale: sizes are written from the measurement with the right unit', () => {
  const core = scale();
  const size = id => core.sizeText(core.checkpoints.find(c => c.id === id));
  assert.equal(size('grain'), 'about 500 µm');
  assert.equal(size('hill'), 'about 300 m');
  assert.equal(size('orbit'), '1 AU');
  assert.equal(size('far'), 'about 4.2 light-years');
  assert.equal(core.formatLength(1e-9).text, '1 nm');
  assert.equal(core.formatLength(3.4748e6, 4).text, '3,475 km');
  assert.equal(core.formatLength(core.LIGHT_YEAR).text, '1 light-year');
  assert.equal(core.formatLength(9.3e10 * core.LIGHT_YEAR, 2).text, '93 billion light-years');
  assert.equal(core.formatLength(2000, 2, 'm').text, '2,000 m');
});

test('scale: reference lengths match their definitions', () => {
  const core = scale();
  assert.equal(core.AU, 149597870700);
  assert.equal(core.LIGHT_YEAR, 9460730472580800);
  assert.equal(core.PERSON, 1.7);
});

test('scale: ratio wording never shows a mantissa of ten and never lies by rounding', () => {
  const core = scale();
  assert.equal(core.times(3.5), '3.5');
  assert.equal(core.times(63000), '63 thousand');
  assert.equal(core.times(7.5e6), '7.5 million');
  assert.equal(core.times(9.96e14), '1 × 10¹⁵');
  assert.equal(core.power(-12), '10⁻¹²');
  const cps = core.checkpoints;
  cps.forEach((c, i) => {
    const prev = core.versusPrevious(i);
    if (i === 0) assert.equal(prev, null);
    else {
      assert.ok(Math.abs(prev.ratio - c.meters / cps[i - 1].meters) < 1e-9 * prev.ratio);
      assert.ok(prev.text.endsWith(cps[i - 1].name + '.'));
    }
    assert.ok(!/10 × 10/.test(core.versusPerson(c).text), c.id);
  });
  assert.match(core.versusPerson(cps[1]).text, /compared/);
  assert.match(core.versusPerson(cps[0]).text, /^A person’s height is about 3.4 thousand times this size\.$/);
  assert.match(core.versusPerson(cps[2]).text, /^About 180 times a person’s height\.$/);
  assert.equal(core.versusPerson({id: 'door', meters: 2}).text, 'About a person’s height.');
});

test('scale: the slider and ruler cover the whole range', () => {
  const core = scale();
  assert.equal(core.logToSlider(core.LOG_MIN), 0);
  assert.equal(core.logToSlider(core.LOG_MAX), core.SLIDER_MAX);
  assert.equal(core.sliderToLog(core.logToSlider(3)), 3);
  assert.equal(core.clampLog(99), core.LOG_MAX);
  assert.equal(core.clampLog(-99), core.LOG_MIN);
});

test('scale: nearest and neighbour move one checkpoint at a time and stop at the ends', () => {
  const core = scale();
  const l = i => core.logOf(core.checkpoints[i].meters);
  assert.equal(core.nearest(l(2)), 2);
  assert.equal(core.nearest(l(2) + 0.1), 2);
  assert.equal(core.neighbour(l(2), 1), 3);
  assert.equal(core.neighbour(l(2), -1), 1);
  assert.equal(core.neighbour(l(2) + 0.4, -1), 2);
  assert.equal(core.neighbour(l(0), -1), 0);
  assert.equal(core.neighbour(l(4), 1), 4);
});

test('scale: progress migrates safely from bad or partial storage', () => {
  const core = scale();
  assert.deepEqual(plain(core.migrate(null)), plain(core.freshProgress()));
  assert.deepEqual(plain(core.migrate('not json')), plain(core.freshProgress()));
  assert.deepEqual(plain(core.migrate('{"v":2}')), plain(core.freshProgress()));
  const p = core.migrate(JSON.stringify({v: 1, log: 999, seen: ['hill', 'hill', 'nope']}));
  assert.equal(p.log, core.LOG_MAX);
  assert.deepEqual(plain(p.seen), ['hill']);
});

// ---------- Cutaways and how-it-works ----------

const provenance = {author: 'Test fixture', createdAt: '2026-01-01T00:00:00Z'};
const sources = [{title: 'Fixture source', url: 'https://example.org/source'}];

function cutaways() {
  const sandbox = load('cutaway-core.js');
  const core = sandbox.CutawayCore;
  const d = core.draw;
  core.add([{
    id: 'teapot', title: 'Teapot', kicker: 'Kitchen', intro: 'A teapot keeps tea hot.', alt: 'A teapot drawn in outline.',
    viewBox: [1200, 900], layers: [{id: 'inside', label: 'Inside', on: false}, {id: 'steam', label: 'Steam'}],
    art: layer => d.rect(100, 100, 400, 300, '#ccc') + d.layer('inside', d.circle(300, 250, 80, '#a52')) +
      d.layer('outside', d.rect(100, 100, 400, 300, '#ddd')) + d.layer('steam', d.path('M300,90 C320,60 280,40 300,10', 'none')) +
      d.layer('without-steam', d.line(280, 90, 320, 90)),
    hotspots: [
      {id: 'lid', label: 'Lid', x: 0.1, y: 0.1, detail: 'The lid keeps the heat in.'},
      {id: 'spout', label: 'Spout', x: 0.3, y: 0.1, detail: 'Tea pours from the spout.'},
      {id: 'handle', label: 'Handle', x: 0.5, y: 0.1, detail: 'The handle stays cool.'},
      {id: 'leaves', label: 'Leaves', x: 0.7, y: 0.1, layer: 'inside', detail: 'Leaves steep inside.'},
      {id: 'glaze', label: 'Glaze', x: 0.9, y: 0.1, layer: 'outside', detail: 'Glaze covers the outside.'},
      {id: 'steam', label: 'Steam', x: 0.1, y: 0.9, layer: 'steam', tx: 0.25, ty: 0.05, detail: 'Hot water makes steam.'},
      {id: 'cold', label: 'Cold rim', x: 0.5, y: 0.9, layer: 'without-steam', detail: 'With no steam, the rim is cool.'}
    ],
    sources, review: {status: 'pending'}, provenance
  }, {
    id: 'pump', kind: 'mechanism', title: 'Hand pump', kicker: 'How it works', intro: 'A pump lifts water.', alt: 'A hand pump.',
    viewBox: [1200, 900], layers: [{id: 'water', label: 'Water', on: false}],
    art: () => d.part('handle', d.rect(100, 100, 300, 30, '#888')) + d.part('piston', d.rect(500, 300, 60, 200, '#777')) +
      d.part('valve', d.circle(530, 600, 30, '#666')) + d.part('pipe', d.rect(500, 650, 60, 200, '#999')) +
      d.part('spout', d.rect(560, 300, 200, 40, '#999')) + d.part('cylinder', d.rect(480, 280, 100, 340, 'none')) +
      d.layer('water', d.rect(505, 660, 50, 180, '#39f')),
    hotspots: [
      {id: 'handle', label: 'Handle', x: 0.15, y: 0.12, shift: [0, -60], detail: 'Push the handle down.'},
      {id: 'piston', label: 'Piston', x: 0.4, y: 0.4, shift: [-120, 0], detail: 'The piston moves up.'},
      {id: 'valve', label: 'Valve', x: 0.44, y: 0.67, ex: 0.3, ey: 0.8, detail: 'The valve lets water one way.'},
      {id: 'pipe', label: 'Pipe', x: 0.44, y: 0.9, detail: 'The pipe reaches the water.'},
      {id: 'spout', label: 'Spout', x: 0.6, y: 0.3, tx: 0.55, ty: 0.35, shift: [120, 0], detail: 'Water pours out.'},
      {id: 'cylinder', label: 'Cylinder', x: 0.75, y: 0.6, detail: 'The cylinder holds the piston.'}
    ],
    steps: [
      {id: 'push', title: 'Push', parts: ['handle'], text: 'Push the handle.'},
      {id: 'lift', title: 'Lift', parts: ['piston', 'valve'], layers: {water: true}, text: 'Water rises.'},
      {id: 'pour', title: 'Pour', parts: ['spout'], text: 'Water pours out.'}
    ],
    sources, review: {status: 'approved', by: 'A reviewer', at: '2026-01-02T00:00:00Z'}, provenance
  }]);
  return core;
}

test('cutaways: the code has no pilots until its data adds them, and adds each only once', () => {
  const core = load('cutaway-core.js').CutawayCore;
  assert.equal(core.pilots.length, 0);
  const built = cutaways();
  assert.deepEqual(plain(built.pilots.map(p => p.id)), ['teapot', 'pump']);
  built.add([{id: 'teapot'}]);
  assert.equal(built.pilots.length, 2);
  assert.equal(built.find('pump').id, 'pump');
  assert.equal(built.find('nope'), null);
});

test('cutaways: well-formed fixtures validate cleanly', () => {
  assert.deepEqual(plain(cutaways().validate()), []);
});

test('cutaways: validation catches broken pilots and machines', () => {
  const core = cutaways();
  const teapot = core.find('teapot'), pump = core.find('pump');
  const broken = (change, message) => {
    const undo = change();
    try {
      assert.ok(core.validate().some(e => e.includes(message)), message);
    } finally {
      undo();
    }
  };
  broken(() => { teapot.hotspots[0].x = 1.4; return () => { teapot.hotspots[0].x = 0.1; }; }, 'coordinates');
  broken(() => { teapot.hotspots[1].id = 'lid'; return () => { teapot.hotspots[1].id = 'spout'; }; }, 'bad or duplicate id');
  broken(() => { teapot.review = {status: 'approved'}; return () => { teapot.review = {status: 'pending'}; }; }, 'a review needs by and at');
  broken(() => { teapot.steps = []; return () => { delete teapot.steps; }; }, 'only how-it-works pictures have steps');
  broken(() => { teapot.hotspots[0].shift = [1, 1]; return () => { delete teapot.hotspots[0].shift; }; }, 'only how-it-works pictures pull apart');
  broken(() => { teapot.sources = [{title: 'x', url: 'http://example.org'}]; return () => { teapot.sources = sources; }; }, 'bad source');
  broken(() => { pump.hotspots[2].ey = 1.2; return () => { pump.hotspots[2].ey = 0.8; }; }, 'pulled-apart dot');
  broken(() => { pump.steps[0].parts = ['nope']; return () => { pump.steps[0].parts = ['handle']; }; }, 'unknown part nope');
  broken(() => { const s = pump.steps.pop(); return () => { pump.steps.push(s); }; }, 'needs at least three steps');
  broken(() => { const art = pump.art; pump.art = () => art().replace('data-cutaway-part="pipe"', 'data-x="pipe"'); return () => { pump.art = art; }; },
    'component has no artwork part');
  broken(() => { teapot.hotspots[0].id = 'find-lid'; return () => { teapot.hotspots[0].id = 'lid'; }; }, 'kept for steps and the Find it! game');
  broken(() => { teapot.hotspots[0].zoom = 12; return () => { delete teapot.hotspots[0].zoom; }; }, 'zoom must be');
  broken(() => { teapot.hotspots[0].photo = {src: '../x.webp', alt: 'A lid', credit: 'Me'}; return () => { delete teapot.hotspots[0].photo; }; }, 'photo needs a media/ or https src');
  broken(() => { teapot.hotspots[0].photo = {src: 'media/cutaways/lid.webp', alt: 'A lid'}; return () => { delete teapot.hotspots[0].photo; }; }, 'photo needs alt and credit');
  assert.deepEqual(plain(core.validate()), []);
});

test('cutaways: layers show and hide parts, with outside and without- as the reverse', () => {
  const core = cutaways();
  const teapot = core.find('teapot');
  const shown = state => teapot.hotspots.filter(h => core.visible(h, state)).map(h => h.id);
  const start = core.initialLayers(teapot);
  assert.deepEqual(plain(start), {inside: false, steam: true});
  assert.deepEqual(shown(start), ['lid', 'spout', 'handle', 'glaze', 'steam']);
  assert.deepEqual(shown({inside: true, steam: false}), ['lid', 'spout', 'handle', 'leaves', 'cold']);
  assert.equal(core.layerOn('outside', {inside: false}), true);
  assert.equal(core.layerOn('without-steam', {steam: true}), false);
});

test('cutaways: pulling apart moves dots and leader targets with their component', () => {
  const core = cutaways();
  const pump = core.find('pump');
  const spot = id => pump.hotspots.find(h => h.id === id);
  assert.equal(core.canPullApart(pump), true);
  assert.equal(core.canPullApart(core.find('teapot')), false);
  assert.deepEqual(plain(core.spotAt(pump, spot('piston'), false)), {x: 0.4, y: 0.4});
  assert.deepEqual(plain(core.spotAt(pump, spot('piston'), true)), {x: 0.4 - 0.1, y: 0.4});
  assert.deepEqual(plain(core.spotAt(pump, spot('valve'), true)), {x: 0.3, y: 0.8}, 'ex and ey place the dot');
  const spout = core.spotAt(pump, spot('spout'), true);
  assert.ok(Math.abs(spout.tx - 0.65) < 1e-12 && spout.ty === 0.35, 'the leader target moves with the shift');
});

test('cutaways: steps light their parts and switch layers without losing the others', () => {
  const core = cutaways();
  const pump = core.find('pump');
  const start = core.initialLayers(pump);
  assert.deepEqual(plain(core.stepLayers(pump, 1, start)), {water: true});
  assert.deepEqual(plain(start), {water: false}, 'the current state is not changed');
  assert.deepEqual(plain(core.stepLayers(pump, 0, {water: true, extra: true})), {water: true, extra: true});
  assert.deepEqual(plain(core.stepParts(pump, 1)), {piston: true, valve: true});
  assert.deepEqual(plain(core.stepParts(pump, 9)), {});
  assert.equal(core.stepSpeech(pump, 2), 'Step 3. Pour. Water pours out.');
});

test('cutaways: a tapped part gets a close-up that stays inside the picture and follows it apart', () => {
  const core = cutaways();
  const teapot = core.find('teapot'), pump = core.find('pump');
  const lid = core.closeUp(teapot, teapot.hotspots[0], false);
  assert.deepEqual(plain(lid), {x: 0, y: 0, w: 400, h: 300, cx: 120, cy: 90, r: 300 * 0.42});
  const steam = core.closeUp(teapot, teapot.hotspots[5], false);
  assert.equal(steam.cx, 300); // centres on the leader target, not the dot
  const closer = core.closeUp(teapot, {...teapot.hotspots[3], zoom: 5}, false);
  assert.equal(closer.w, 240);
  const handle = pump.hotspots[0];
  assert.equal(core.closeUp(pump, handle, true).cy, core.closeUp(pump, handle, false).cy - 60);
  const valid = {...teapot.hotspots[0], photo: {src: 'media/cutaways/lid.webp', alt: 'A lid', credit: 'A photographer, CC BY 4.0', url: 'https://example.org/lid'}};
  const saved = teapot.hotspots[0];
  teapot.hotspots[0] = valid;
  try { assert.deepEqual(plain(core.validate()), []); } finally { teapot.hotspots[0] = saved; }
});

test('cutaways: Find it! asks for every part once, in a shuffled order', () => {
  const core = cutaways();
  let n = 0;
  const order = plain(core.findOrder([0, 1, 2, 3, 4], () => (n++ % 3) / 3));
  assert.deepEqual([...order].sort(), [0, 1, 2, 3, 4]);
  assert.notDeepEqual(order, [0, 1, 2, 3, 4]);
  assert.deepEqual(plain(core.findOrder([])), []);
});

test('cutaways: narration has one clip per intro, part, Find it! question and step', () => {
  const core = cutaways();
  const clips = core.narration();
  assert.equal(Object.keys(clips).length, (1 + 7 * 2) + (1 + 6 * 2 + 3));
  assert.equal(clips['cutaway-teapot-find-spout'], 'Can you find the Spout?');
  assert.equal(core.findClip(core.find('pump'), core.find('pump').hotspots[2]), 'cutaway-pump-find-valve');
  assert.equal(clips['cutaway-teapot'], 'Teapot. A teapot keeps tea hot.');
  assert.equal(clips['cutaway-pump-valve'], 'Valve. The valve lets water one way.');
  assert.equal(clips['cutaway-pump-step-lift'], 'Step 2. Lift. Water rises.');
  for (const id of Object.keys(clips)) assert.match(id, /^cutaway-[a-z0-9-]+$/);
});

test('cutaways: recorded clips come from the narration index, and only failed loads use the device voice', () => {
  const core = cutaways();
  assert.equal(core.clipFile('cutaway-teapot', {'cutaway-teapot': 'cutaway-teapot-0123456789ab.mp3'}), 'audio/cutaway-teapot-0123456789ab.mp3');
  assert.equal(core.clipFile('cutaway-teapot', {}), null);
  assert.equal(core.clipFile('cutaway-teapot', null), null);
  assert.equal(core.clipFile('toString', {}), null);
  assert.equal(core.clipFile('cutaway-teapot', {'cutaway-teapot': '../x.mp3'}), null);
  assert.equal(core.speakInstead({name: 'NotSupportedError'}), true);
  assert.equal(core.speakInstead({name: 'AbortError'}), false);
  assert.equal(core.speakInstead({name: 'NotAllowedError'}), false);
});

test('cutaways: reviews and artwork', () => {
  const core = cutaways();
  assert.equal(core.reviewed(core.find('pump')), true);
  assert.equal(core.reviewed(core.find('teapot')), false);
  assert.equal(core.isMechanism(core.find('pump')), true);
  const svg = core.svg(core.find('teapot'), 'cutaway-thumb');
  assert.match(svg, /^<svg class="cutaway-art cutaway-thumb" viewBox="0 0 1200 900"/);
  assert.equal((svg.match(/<g\b/g) || []).length, (svg.match(/<\/g>/g) || []).length);
  // Attributes in extra replace the defaults instead of repeating them.
  const rect = core.draw.rect(0, 0, 10, 10, '#fff', ' stroke-width="0"');
  assert.equal((rect.match(/stroke-width=/g) || []).length, 1);
  assert.match(rect, /stroke-width="0"/);
});

test('scale: every drawing is a well-formed SVG with its own gradient ids', () => {
  const art = load('scale-art.js').ScaleArt;
  assert.ok(art.ids.length >= 30);
  for (const id of art.ids) {
    const a = art.svg({id, icon: '?'}), b = art.svg({id, icon: '?'});
    assert.match(a, /^<svg class="scale-art" viewBox="0 0 100 100"[^>]*aria-hidden="true"/, id);
    assert.ok(a.endsWith('</svg>'), id);
    assert.doesNotMatch(a, /NaN|undefined|Infinity/, id);
    for (const tag of ['g', 'defs', 'clipPath', 'radialGradient', 'linearGradient', 'pattern']) {
      assert.equal((a.match(new RegExp('<' + tag + '\\b', 'g')) || []).length, (a.match(new RegExp('</' + tag + '>', 'g')) || []).length, id + ' ' + tag);
    }
    // Every url(#…) points at an id in the same drawing, and two copies never share one.
    const ids = [...a.matchAll(/ id="([^"]+)"/g)].map(m => m[1]);
    for (const [, ref] of a.matchAll(/url\(#([^)]+)\)/g)) assert.ok(ids.includes(ref), id + ' ' + ref);
    for (const other of [...b.matchAll(/ id="([^"]+)"/g)].map(m => m[1])) assert.ok(!ids.includes(other), id);
  }
  // A checkpoint with no drawing keeps its emoji, and markup in it is never passed through.
  assert.equal(art.has('not-drawn'), false);
  assert.equal(art.svg({id: 'not-drawn', icon: '<b>x</b>'}, 'big'), '<span class="scale-art big scale-art-emoji">bx/b</span>');
});

test('explorer code avoids syntax newer than Safari 15', () => {
  for (const file of ['scale-core.js', 'scale-art.js', 'cutaway-core.js']) {
    const text = source(file);
    assert.ok(!/\?\?=|\|\|=|&&=|\bstatic\s*\{|this\.#|=>/.test(text), file);
    assert.ok(!/\.at\(|structuredClone|replaceAll\(|\?\.|\?\?/.test(text), file);
  }
});
