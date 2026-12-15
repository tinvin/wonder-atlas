// Type chart (dist/type-core.js, dist/types.js) and the picture-reader gestures. Fixtures are the generic
// chart itself; no franchise names appear.
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createRequire} from 'node:module';
const require = createRequire(import.meta.url);
const core = require('../dist/type-core.js');
const read = file => readFileSync(new URL('../' + file, import.meta.url), 'utf8');

test('the chart is complete and consistent', () => {
  assert.equal(core.KINDS.length, 18);
  const ids = core.KINDS.map(k => k.id);
  assert.equal(new Set(ids).size, 18);
  for (const a of ids) {
    const row = core.CHART[a];
    assert.ok(row, a);
    const all = [...row.double, ...row.half, ...row.none];
    assert.equal(new Set(all).size, all.length, a + ' lists a target twice');
    for (const d of all) assert.ok(ids.includes(d), a + ' -> ' + d);
  }
});

test('multipliers and lookups', () => {
  assert.equal(core.multiplier('water', 'fire'), 2);
  assert.equal(core.multiplier('fire', 'water'), 0.5);
  assert.equal(core.multiplier('normal', 'ghost'), 0);
  assert.equal(core.multiplier('normal', 'fire'), 1);
  assert.equal(core.against('ground', ['Flying', 'Water']), 0);
  assert.equal(core.against('rock', ['Fire', 'Flying']), 4);
  assert.deepEqual(core.attacking('ghost').none, ['normal']);
  assert.deepEqual(core.defending('ghost').none, ['normal', 'fighting']);
  // attacking and defending are the same chart seen from two sides
  for (const a of core.KINDS) for (const d of core.KINDS) {
    const m = core.multiplier(a.id, d.id);
    const key = m === 2 ? 'double' : m === 0.5 ? 'half' : m === 0 ? 'none' : null;
    if (key) { assert.ok(core.attacking(a.id)[key].includes(d.id)); assert.ok(core.defending(d.id)[key].includes(a.id)); }
  }
});

test('every spoken line is a valid clip id with words, and matchups use recorded clips', () => {
  const clip = /^(?:passport|cutaway|scale|qz|reading|voyage|stories|types)-[a-z0-9]+(?:-[a-z0-9]+)*$/;
  const lines = core.lines();
  for (const [id, text] of Object.entries(lines)) {
    assert.match(id, clip);
    assert.ok(text.trim().length > 2, id);
  }
  assert.ok(Object.keys(lines).length >= 18 * 3 + 18 * 18);
  for (const a of core.KINDS) for (const d of core.KINDS) {
    for (const id of core.matchupClips(a.id, d.id)) assert.ok(lines[id], id);
  }
  assert.match(lines['types-fire-attack'], /^When Fire attacks\. Stronger against Grass, Ice, Bug and Steel\. Weaker against Fire, Water, Rock and Dragon\./);
  assert.match(lines['types-ghost-defend'], /Not hurt at all by Normal and Fighting/);
  assert.equal(lines['types-fire-vs-grass'], 'Fire is stronger against Grass.');
  assert.equal(lines['types-fire-vs-water'], 'Fire is weaker against Water.');
  assert.equal(lines['types-normal-vs-ghost'], 'Normal does nothing to Ghost.');
  // each matchup and each row is a single clip, so it plays without gaps
  assert.equal(core.matchupClips('fire', 'grass').length, 1);
});

test('the narration build lists the type lines and accepts the clip prefix', () => {
  assert.match(read('scripts/feature-narration.mjs'), /sandbox\('type-core\.js'\)\.TypeCore\.lines\(\)/);
  assert.match(read('scripts/feature-narration.mjs'), /\|types\)-/);
  assert.match(read('scripts/atlas-content-delta.mjs'), /\|types\)-/);
  assert.doesNotMatch(read('dist/types.js') + read('dist/type-core.js'), /speechSynthesis|SpeechSynthesisUtterance/);
});

test('the page markup is built from the chart', () => {
  const {window} = {window: globalThis};
  globalThis.TypeCore = core;
  require('../dist/types.js');
  const markup = globalThis.WonderTypes.markup;
  const panel = markup.panel('fire', 'attack');
  assert.match(panel, /data-say="types-fire-vs-grass"/);
  assert.match(panel, /Stronger against/);
  const defend = markup.panel('fire', 'defend');
  assert.match(defend, /data-say="types-water-vs-fire"/);
  assert.match(markup.panel('normal', 'attack'), /types-says-none-here/);
  assert.equal((markup.grid().match(/class="types-cell/g) ?? []).length, 18 * 18);
  assert.equal((markup.picker().match(/data-pick=/g) ?? []).length, 18);
  assert.ok(window);
});

test('the page is wired in', () => {
  const html = read('dist/index.html'), at = s => html.indexOf(s);
  assert.ok(at('<section id="types"') > 0 && at('href="types.css"') > 0);
  assert.ok(at('type-core.js') < at('<script src="types.js">') && at('<script src="types.js">') < at('quiz.js?'));
  assert.match(read('dist/quiz.js'), /window\.WonderTypes\?\.route\?\.\(route\)/);
  assert.match(read('dist/picture-shelves.js'), /destinations\.push\(\['types','Type Chart'/);
});

test('type badges on numbered cards speak, and the card opens from its picture', () => {
  const js = read('dist/picture-shelves.js');
  assert.match(js, /data-type-say=/);
  assert.match(js, /class="dex-open" data-shelf-item=/);
  assert.match(js, /FeatureVoice\?\.play\(\['types-'\+kind\+'-attack'\]\)/);
  assert.match(js, /id="shelf-reader-types"|get\('shelf-reader-types'\)/);
  assert.match(read('dist/index.html'), /id="shelf-reader-types"/);
});

test('an open picture closes with a downward swipe unless zoomed or scrolled', () => {
  const js = read('dist/picture-shelves.js');
  assert.match(js, /swipeClose/);
  assert.match(js, /pictureZoom\.zoomed \|\| pictureReader\.scrollTop>0/);
  assert.match(js, /pictureReader\.close\(\)/);
});

test('type fight rounds are valid, varied and fully spoken', () => {
  const lines = core.lines();
  for (let n = 0; n < 300; n++) {
    const game = core.makeGame(8);
    assert.equal(game.length, 8);
    for (const r of game) {
      for (const id of [...core.questionClips(r), ...core.answerClips(r)]) assert.ok(lines[id], id);
      if (r.type === 'best') {
        assert.equal(r.choices.length, 3);
        assert.equal(new Set(r.choices).size, 3);
        assert.deepEqual(r.choices.filter(c => core.multiplier(c, r.defender) === 2), [r.answer]);
      } else {
        const m = core.multiplier(r.attacker, r.defender);
        assert.equal(r.answer, m === 2 ? 'double' : m === 1 ? 'normal' : m === 0.5 ? 'half' : 'none');
      }
    }
  }
  const quiz = read('dist/quiz.js');
  assert.match(quiz, /href="#quiz\/typefight"/);
  assert.match(quiz, /part==='typefight'/);
  assert.match(quiz, /function quizTypeFightTile\(\)/);
  assert.match(quiz, /\? quizTypeFightTile\(\)/);
  assert.match(read('dist/quiz.css'), /data-screen=typefight/);
});
