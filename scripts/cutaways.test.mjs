// node --test scripts/cutaways.test.mjs
// Validates the interactive cutaway pilots: data shape, layers, hotspot placement and wiring.
import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';

const dist = new URL('../dist/', import.meta.url);
const read = file => readFileSync(new URL(file, dist), 'utf8');
// The code is public (dist/cutaway-core.js, tested with neutral fixtures in explorer-core.test.mjs);
// these content checks run when the private pilots are hydrated into dist/cutaway-data.js and
// dist/how-it-works-data.js.
const sandbox = {};
sandbox.globalThis = sandbox;
runInNewContext(read('cutaway-core.js'), sandbox);
const hydrated = ['cutaway-data.js','how-it-works-data.js'].every(file=>existsSync(new URL(file,dist)));
if (hydrated) {
  runInNewContext(read('cutaway-data.js'), sandbox);
  runInNewContext(read('how-it-works-data.js'), sandbox);
  assert.ok(sandbox.CutawayCore.pilots.length, 'Hydrated data must add pilots');
}
const core = hydrated ? sandbox.CutawayCore : undefined;
const machines = core?.pilots.filter(p => core.isMechanism(p));
const dataTest = (name, fn) => test(name, {skip: !hydrated && 'hydrate private R2 data for content validation'}, fn);

// Every combination of a pilot's layer toggles, plus the default. A pilot with layerChoice shows one layer at a time.
function layerStates(pilot) {
  const ids = pilot.layers.map(l => l.id);
  if (pilot.layerChoice) return ids.map(on => Object.fromEntries(ids.map(id => [id, id === on])));
  return Array.from({length: 1 << ids.length}, (_, mask) =>
    Object.fromEntries(ids.map((id, i) => [id, Boolean(mask >> i & 1)])));
}

dataTest('every pilot is well formed', () => {
  assert.deepEqual([...core.validate()], []);
});

dataTest('ships at least the four planned pilots', () => {
  const ids = core.pilots.map(p => p.id);
  for (const id of ['volcano', 'castle', 'moon-rocket', 'human-body']) assert.ok(ids.includes(id), id);
});

dataTest('negative: validation catches broken pilots', () => {
  const pilot = core.pilots[0];
  const saved = pilot.hotspots[0].x;
  pilot.hotspots[0].x = 1.4;
  try {
    assert.ok(core.validate().some(e => e.includes('coordinates')));
  } finally {
    pilot.hotspots[0].x = saved;
  }
});

dataTest('dots never overlap, whatever layers are showing', () => {
  // The smallest iPad layout is landscape, with the details beside the picture (about 625 px wide):
  // a 44 px tap area (the dot itself is small) plus a slim gap covers 90 of 1200 picture units, so
  // 7.5% of the picture's width, whatever its shape.
  for (const pilot of core.pilots) for (const state of layerStates(pilot)) for (const apart of core.canPullApart(pilot) ? [false, true] : [false]) {
    const shown = pilot.hotspots.filter(h => core.visible(h, state)).map(h => ({id: h.id, ...core.spotAt(pilot, h, apart)}));
    for (let i = 0; i < shown.length; i++) for (let j = i + 1; j < shown.length; j++) {
      const [a, b] = [shown[i], shown[j]];
      const gap = Math.hypot((a.x - b.x) * pilot.viewBox[0], (a.y - b.y) * pilot.viewBox[1]);
      assert.ok(gap >= 0.075 * pilot.viewBox[0], `${pilot.id}: ${a.id} and ${b.id} overlap (${Math.round(gap)})`);
    }
  }
});

dataTest('default view shows every part that is not drawn only with the picture closed', () => {
  for (const pilot of core.pilots) {
    const state = core.initialLayers(pilot);
    for (const h of pilot.hotspots) {
      if (h.layer === 'outside' || /^without-/.test(h.layer || '')) assert.equal(core.visible(h, state), false, h.id);
      else if (pilot.layerChoice && h.layer && !state[h.layer]) assert.equal(core.visible(h, state), false, `${pilot.id}: ${h.id} belongs to a layer that starts hidden`);
      else assert.equal(core.visible(h, state), true, `${pilot.id}: ${h.id}`);
    }
  }
});

dataTest('layer toggles hide and reveal their parts', () => {
  const body = core.find('human-body');
  const shown = state => body.hotspots.filter(h => core.visible(h, state)).map(h => h.id);
  assert.ok(!shown({organs: false, bones: true}).includes('heart'));
  assert.ok(shown({organs: false, bones: true}).includes('ribs'));
  const castle = core.find('castle');
  const closed = castle.hotspots.filter(h => core.visible(h, {inside: false})).map(h => h.id);
  assert.ok(closed.includes('keep') && !closed.includes('great-hall'));
});

dataTest('narration covers every intro and part with unique clip ids', () => {
  const clips = core.narration();
  const expected = core.pilots.reduce((n, p) => n + 1 + p.hotspots.length * 2 + (p.steps || []).length, 0);
  assert.equal(Object.keys(clips).length, expected);
  for (const [id, text] of Object.entries(clips)) {
    assert.match(id, /^cutaway-[a-z0-9-]+$/);
    assert.ok(text.length > 20 && text.length < 400, id);
  }
});

dataTest('artwork is self-contained SVG with balanced groups and no ids', () => {
  for (const pilot of core.pilots) {
    const svg = core.svg(pilot);
    assert.ok(!/\sid="/.test(svg), pilot.id);
    // Embedded pictures (data: addresses) are allowed; nothing may be fetched from a path or a site.
    assert.ok(!/(?:href|src)="(?!#|data:image\/(?:webp|jpeg|png);base64,)/.test(svg), `${pilot.id} must not load files`);
    assert.equal((svg.match(/<g\b/g) || []).length, (svg.match(/<\/g>/g) || []).length, pilot.id);
    // A repeated attribute is silently dropped by the browser, losing the intended colour.
    for (const tag of svg.match(/<[a-z]+\s[^>]*>/g)) {
      const names = [...tag.matchAll(/\s([a-z-]+)="/g)].map(m => m[1]);
      assert.equal(new Set(names).size, names.length, `${pilot.id}: duplicate attribute in ${tag.slice(0, 60)}`);
    }
  }
});

test('the page loads the cutaways before the router and routes to them', () => {
  const html = read('index.html');
  const at = src => html.indexOf('<script src="' + src);
  assert.ok(html.includes('<section id="cutaways"'));
  assert.ok(html.includes('href="cutaways.css'));
  assert.ok(at('cutaway-core.js') > 0 && at('cutaway-core.js') < at('cutaway-data.js') && at('cutaway-data.js') < at('how-it-works-data.js') && at('how-it-works-data.js') < at('cutaways.js') && at('cutaways.js') < at('quiz.js'));
  assert.match(read('quiz.js'), /WonderCutaways\?\.route\(route\)/);
  assert.match(read('picture-shelves.js'), /\['cutaways','Cutaways'/);
});

test('browser scripts avoid syntax newer than Safari 15', () => {
  for (const file of hydrated ? ['cutaway-core.js', 'cutaway-data.js', 'how-it-works-data.js', 'cutaways.js'] : ['cutaway-core.js', 'cutaways.js']) {
    const source = read(file);
    assert.ok(!/\?\?=|\|\|=|&&=|\bstatic\s*\{|this\.#/i.test(source), file);
    assert.ok(!/\.at\(|structuredClone|replaceAll\(/.test(source), file);
  }
});

dataTest('reviews name who checked the facts and when', () => {
  const pilot = core.pilots[0];
  const saved = pilot.review;
  try {
    pilot.review = {status: 'approved'};
    assert.ok(core.validate().some(e => e.includes('a review needs by and at')));
    pilot.review = {status: 'approved', by: 'A reviewer', at: '2026-12-10T00:00:00Z'};
    assert.deepEqual([...core.validate()], []);
    assert.equal(core.reviewed(pilot), true);
  } finally {
    pilot.review = saved;
  }
  assert.equal(core.reviewed({review: {status: 'pending'}}), false);
});

dataTest('recorded clips come from the narration index', () => {
  assert.equal(core.clipFile('cutaway-volcano', {'cutaway-volcano': 'cutaway-volcano-0123456789ab.mp3'}), 'audio/cutaway-volcano-0123456789ab.mp3');
  assert.equal(core.clipFile('cutaway-volcano', {}), null);
  assert.equal(core.clipFile('cutaway-volcano', null), null);
  assert.equal(core.clipFile('toString', {}), null);
  assert.equal(core.clipFile('cutaway-volcano', {'cutaway-volcano': '../x.mp3'}), null);
});

dataTest('the narration build records every cutaway line as a current clip', async () => {
  const {cutawayNarration} = await import('./supplemental-narration.mjs');
  const clips = cutawayNarration(new URL('../dist', import.meta.url).pathname);
  assert.deepEqual(clips, {...core.narration()});
  assert.equal(clips['cutaway-volcano-crater'], 'Crater. ' + core.find('volcano').hotspots.find(h => h.id === 'crater').detail);
  const content = readFileSync(new URL('content.mjs', import.meta.url), 'utf8');
  assert.match(content, /desiredNarration\(sections,titles,headings,extras,\{\.\.\.passportNarration\(distribution,taxonomy\),\.\.\.cutawayNarration\(distribution\)\}\)/);
  assert.match(content, /\.\.\.Object\.entries\(current\)\.map\(\(\[id,text\]\)=>\(\{id,text,fileStem:id,supplemental:true,current:true\}\)\)/);
});

test('the viewer plays only recorded clips through the shared narrator, never the device voice', () => {
  const source = read('cutaways.js');
  assert.match(source, /var voice = window\.FeatureVoice;/);
  assert.match(source, /if \(voice\) voice\.play\(Array\.prototype\.slice\.call\(arguments\)\);/);
  assert.match(source, /function quiet\(\) \{ if \(voice\) voice\.stop\(\); \}/);
  // A missing clip is a release error (the publisher and the frontend deploy gate prevent it), not a cue
  // for another voice or a text-only mode.
  assert.doesNotMatch(source, /speechSynthesis|SpeechSynthesisUtterance|speakInstead/);
  // Every screen speaks: the hub, each picture's intro when it opens, layers, pull apart and reset.
  assert.match(source, /say\.apply\(null, hubLines\);/);
  assert.match(source, /say\(core\.introClip\(p\), mechanism \? 'cutaway-ui-steps' : 'cutaway-ui-dots'\);/);
  assert.match(source, /say\(voice\.layerClip\(pilot, layer\)\)/);
  assert.match(source, /say\(apart \? 'cutaway-ui-apart' : 'cutaway-ui-together'\)/);
});

// ---- How it works: exploded diagrams and numbered sequences ----

// Machines are optional: none are published right now. The behaviour of steps, layers, pulling apart and
// validation is tested on an invented machine in explorer-core.test.mjs; these checks cover any that ship.
dataTest('every published how-it-works machine has numbered steps and pulls apart', () => {
  for (const p of machines) {
    assert.ok(p.steps.length >= 3, p.id);
    assert.ok(core.canPullApart(p), p.id + ' pulls apart');
  }
  assert.equal(core.isMechanism(core.find('volcano')), false);
});

dataTest('every machine component is its own artwork part, and every part is used by a step or a dot', () => {
  for (const p of machines) {
    const art = core.svg(p);
    const parts = [...art.matchAll(/data-cutaway-part="([^"]+)"/g)].map(m => m[1]);
    for (const h of p.hotspots) assert.ok(parts.includes(h.id), `${p.id}: ${h.id}`);
    for (const id of parts) assert.ok(p.hotspots.some(h => h.id === id), `${p.id}: stray part ${id}`);
    const lit = new Set(p.steps.flatMap(s => s.parts));
    assert.ok(lit.size >= 3, p.id);
  }
});

dataTest('negative: validation catches pilots that claim steps without being machines', () => {
  const volcano = core.find('volcano');
  volcano.steps = [];
  try {
    assert.ok(core.validate().some(e => e.includes('only how-it-works pictures have steps')));
  } finally {
    delete volcano.steps;
  }
  assert.deepEqual([...core.validate()], []);
});

test('the viewer offers pull apart, one row of Prev and Next, and motion is reduced-motion safe', () => {
  const source = read('cutaways.js');
  assert.match(source, /id="cutaway-apart" aria-pressed="false"/);
  assert.match(source, /id="cutaway-prev"/);
  assert.match(source, /id="cutaway-next"/);
  assert.ok(!/cutaway-find|cutaway-parts|cutaway-reset/.test(source), 'one quiet row of Prev and Next, no extra controls');
  assert.match(source, /tile\.querySelectorAll\('\[data-cutaway-layer\]'\)/, 'thumbnails start with the default layers');
  assert.match(source, /say\(core\.stepClip\(pilot, st\)\)/);
  const css = read('cutaways.css');
  // Transitions for parts and dots live only inside the no-preference block.
  const outside = css.replace(/@media\(prefers-reduced-motion:no-preference\)\{[\s\S]*?\n\}/g, '');
  assert.ok(!/transition|animation:/.test(outside), 'motion outside the no-preference block');
});
