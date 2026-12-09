// node --test scripts/cutaways.test.mjs
// Validates the interactive cutaway pilots: data shape, layers, hotspot placement and wiring.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';

const dist = new URL('../dist/', import.meta.url);
const read = file => readFileSync(new URL(file, dist), 'utf8');
const sandbox = {};
sandbox.globalThis = sandbox;
runInNewContext(read('cutaway-data.js'), sandbox);
const core = sandbox.CutawayCore;

// Every combination of a pilot's layer toggles, plus the default.
function layerStates(pilot) {
  const ids = pilot.layers.map(l => l.id);
  return Array.from({length: 1 << ids.length}, (_, mask) =>
    Object.fromEntries(ids.map((id, i) => [id, Boolean(mask >> i & 1)])));
}

test('every pilot is well formed', () => {
  assert.deepEqual([...core.validate()], []);
});

test('ships at least the four planned pilots', () => {
  const ids = core.pilots.map(p => p.id);
  for (const id of ['volcano', 'castle', 'moon-rocket', 'human-body']) assert.ok(ids.includes(id), id);
});

test('negative: validation catches broken pilots', () => {
  const pilot = core.pilots[0];
  const saved = pilot.hotspots[0].x;
  pilot.hotspots[0].x = 1.4;
  try {
    assert.ok(core.validate().some(e => e.includes('coordinates')));
  } finally {
    pilot.hotspots[0].x = saved;
  }
});

test('dots never overlap, whatever layers are showing', () => {
  // A 48 px dot on the smallest iPad layout (picture about 720 px wide) covers 80 picture units.
  for (const pilot of core.pilots) for (const state of layerStates(pilot)) {
    const shown = pilot.hotspots.filter(h => core.visible(h, state));
    for (let i = 0; i < shown.length; i++) for (let j = i + 1; j < shown.length; j++) {
      const [a, b] = [shown[i], shown[j]];
      const gap = Math.hypot((a.x - b.x) * pilot.viewBox[0], (a.y - b.y) * pilot.viewBox[1]);
      assert.ok(gap >= 80, `${pilot.id}: ${a.id} and ${b.id} overlap (${Math.round(gap)})`);
    }
  }
});

test('default view shows every part that is not drawn only with the picture closed', () => {
  for (const pilot of core.pilots) {
    const state = core.initialLayers(pilot);
    for (const h of pilot.hotspots) {
      if (h.layer === 'outside') assert.equal(core.visible(h, state), false, h.id);
      else assert.equal(core.visible(h, state), true, `${pilot.id}: ${h.id}`);
    }
  }
});

test('layer toggles hide and reveal their parts', () => {
  const body = core.find('human-body');
  const shown = state => body.hotspots.filter(h => core.visible(h, state)).map(h => h.id);
  assert.ok(!shown({organs: false, bones: true}).includes('heart'));
  assert.ok(shown({organs: false, bones: true}).includes('ribs'));
  const castle = core.find('castle');
  const closed = castle.hotspots.filter(h => core.visible(h, {inside: false})).map(h => h.id);
  assert.ok(closed.includes('keep') && !closed.includes('great-hall'));
});

test('narration covers every intro and part with unique clip ids', () => {
  const clips = core.narration();
  const expected = core.pilots.reduce((n, p) => n + 1 + p.hotspots.length, 0);
  assert.equal(Object.keys(clips).length, expected);
  for (const [id, text] of Object.entries(clips)) {
    assert.match(id, /^cutaway-[a-z0-9-]+$/);
    assert.ok(text.length > 20 && text.length < 400, id);
  }
});

test('artwork is self-contained SVG with balanced groups and no ids', () => {
  for (const pilot of core.pilots) {
    const svg = core.svg(pilot);
    assert.ok(!/\sid="/.test(svg), pilot.id);
    assert.ok(!/(?:href|src)="(?!#)/.test(svg), `${pilot.id} must not load files`);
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
  assert.ok(at('cutaway-data.js') > 0 && at('cutaway-data.js') < at('cutaways.js') && at('cutaways.js') < at('quiz.js'));
  assert.match(read('quiz.js'), /WonderCutaways\?\.route\(route\)/);
  assert.match(read('picture-shelves.js'), /\['cutaways','Cutaways'/);
});

test('browser scripts avoid syntax newer than Safari 15', () => {
  for (const file of ['cutaway-data.js', 'cutaways.js']) {
    const source = read(file);
    assert.ok(!/\?\?=|\|\|=|&&=|\bstatic\s*\{|this\.#/i.test(source), file);
    assert.ok(!/\.at\(|structuredClone|replaceAll\(/.test(source), file);
  }
});
