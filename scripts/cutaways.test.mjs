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
  // The smallest iPad layout is landscape, with the details beside the picture (about 625 px wide):
  // a 48 px dot plus a small gap covers 100 of the 1200 picture units.
  for (const pilot of core.pilots) for (const state of layerStates(pilot)) {
    const shown = pilot.hotspots.filter(h => core.visible(h, state));
    for (let i = 0; i < shown.length; i++) for (let j = i + 1; j < shown.length; j++) {
      const [a, b] = [shown[i], shown[j]];
      const gap = Math.hypot((a.x - b.x) * pilot.viewBox[0], (a.y - b.y) * pilot.viewBox[1]);
      assert.ok(gap >= 100, `${pilot.id}: ${a.id} and ${b.id} overlap (${Math.round(gap)})`);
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

test('reviews name who checked the facts and when', () => {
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

test('recorded clips come from the narration index and fall back to the device voice only when a file fails', () => {
  assert.equal(core.clipFile('cutaway-volcano', {'cutaway-volcano': 'cutaway-volcano-0123456789ab.mp3'}), 'audio/cutaway-volcano-0123456789ab.mp3');
  assert.equal(core.clipFile('cutaway-volcano', {}), null);
  assert.equal(core.clipFile('cutaway-volcano', null), null);
  assert.equal(core.clipFile('toString', {}), null);
  assert.equal(core.clipFile('cutaway-volcano', {'cutaway-volcano': '../x.mp3'}), null);
  assert.equal(core.speakInstead({name: 'NotSupportedError'}), true);
  assert.equal(core.speakInstead(undefined), true);
  assert.equal(core.speakInstead({name: 'AbortError'}), false);
  assert.equal(core.speakInstead({name: 'NotAllowedError'}), false);
});

test('the narration build records every cutaway line as a current clip', async () => {
  const {cutawayNarration} = await import('./supplemental-narration.mjs');
  const clips = cutawayNarration(new URL('../dist', import.meta.url).pathname);
  assert.deepEqual(clips, {...core.narration()});
  assert.equal(clips['cutaway-volcano-crater'], 'Crater. ' + core.find('volcano').hotspots.find(h => h.id === 'crater').detail);
  const content = readFileSync(new URL('content.mjs', import.meta.url), 'utf8');
  assert.match(content, /desiredNarration\(sections,titles,headings,extras,\{\.\.\.passportNarration\(distribution,taxonomy\),\.\.\.cutawayNarration\(distribution\)\}\)/);
  assert.match(content, /\.\.\.Object\.entries\(current\)\.map\(\(\[id,text\]\)=>\(\{id,text,fileStem:id,supplemental:true,current:true\}\)\)/);
});

test('the viewer plays recorded clips through the shared narrator', () => {
  const source = read('cutaways.js');
  assert.match(source, /core\.clipFile\(clip, typeof atlasSupplementalNarration === 'undefined' \? null : atlasSupplementalNarration\)/);
  assert.match(source, /mine === turn && host && !host\.hidden && core\.speakInstead\(error\)/);
  assert.match(source, /function quiet\(\) \{\n    turn\+\+;/);
});
