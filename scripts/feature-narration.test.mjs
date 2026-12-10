// node --test scripts/feature-narration.test.mjs
// Feature narration: which lines need a recorded clip, how the publisher merges them into the content
// bundle, the deploy gate that waits for them, and the rule that features never use another voice.
// Every fixture is invented.
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {absentAudio, featureLines, missingClips, narrationPlan, releaseSources, verifyRelease} from './feature-narration.mjs';
import {speechHashes, speechPlans} from './narration-text.mjs';
import {updateContent} from './atlas-content-delta.mjs';
import {publishContent} from './atlas-publish-content.mjs';
import {awaitNarration, runTitle} from './await-feature-narration.mjs';

const read = path => readFileSync(new URL('../' + path, import.meta.url), 'utf8');
const passportStore = read('dist/passport-store.js');
const taxonomy = {roots: ['hub-meadow'], parents: {'shelf-route': 'hub-meadow'}, aliases: {}, titles: {'hub-meadow': 'Meadow'}, hubs: []};
const cutaways = `(function (root) {
  var pilots = [{id: 'teapot', title: 'Teapot', intro: 'A pot for tea.', hotspots: [{id: 'spout', label: 'Spout', detail: 'Tea pours out here.'}]}];
  root.CutawayCore = {pilots: pilots, add: function (more) { pilots.push.apply(pilots, more); }, narration: function () {
    var clips = {};
    pilots.forEach(function (p) {
      clips['cutaway-' + p.id] = p.title + '. ' + p.intro;
      p.hotspots.forEach(function (h) { clips['cutaway-' + p.id + '-' + h.id] = h.label + '. ' + h.detail; });
      (p.steps || []).forEach(function (s, i) { clips['cutaway-' + p.id + '-step-' + s.id] = 'Step ' + (i + 1) + '. ' + s.text; });
    });
    return clips;
  }};
})(typeof window !== 'undefined' ? window : globalThis);`;
const machines = `(function (root) {
  root.CutawayCore.add([{id: 'windmill', title: 'Windmill', intro: 'Wind turns the sails.', hotspots: [], steps: [{id: 'turn', text: 'The sails turn.'}]}]);
})(typeof window !== 'undefined' ? window : globalThis);`;
const scale = `(function (root) { root.ScaleCore = {narration: function () { return {'scale-pebble': 'Pebble. About as big as a fingertip.'}; }}; })(typeof window !== 'undefined' ? window : globalThis);`;
const olderScale = `(function (root) { root.ScaleCore = {checkpoints: []}; })(typeof window !== 'undefined' ? window : globalThis);`;
const data = {'cutaway-data.js': cutaways, 'how-it-works-data.js': machines, 'scale-data.js': scale};

test('every passport, cutaway, machine and scale line is a feature line', () => {
  const lines = featureLines({passportStore, taxonomy, data});
  assert.equal(lines['passport-shelf-hub-meadow'], 'A new stamp for your Meadow page! You listened to every card on this shelf!');
  assert.equal(lines['cutaway-teapot-spout'], 'Spout. Tea pours out here.');
  assert.equal(lines['cutaway-windmill-step-turn'], 'Step 1. The sails turn.');
  assert.equal(lines['scale-pebble'], 'Pebble. About as big as a fingertip.');
  for (const id of Object.keys(lines)) assert.match(id, /^(?:passport|cutaway|scale)-[a-z0-9-]+$/);
  // A release without an explorer dataset, or with a Scale Explorer that predates recorded clips, has
  // no lines for it.
  const passportOnly = featureLines({passportStore, taxonomy, data: {'scale-data.js': olderScale}});
  assert.ok(Object.keys(passportOnly).every(id => id.startsWith('passport-')));
});

test('feature lines must be well formed and unambiguous', () => {
  const broken = cutaways.replace("'cutaway-' + p.id + '-' + h.id", "'Cutaway ' + h.id");
  assert.throws(() => featureLines({passportStore, taxonomy, data: {'cutaway-data.js': broken}}), /invalid narration line/);
  const clash = `(function (root) { root.ScaleCore = {narration: function () { return {'cutaway-teapot': 'Other words.'}; }}; })(globalThis);`;
  assert.throws(() => featureLines({passportStore, taxonomy, data: {'cutaway-data.js': cutaways, 'scale-data.js': clash}}), /Two features use/);
  assert.throws(() => featureLines({passportStore, taxonomy, data: {'how-it-works-data.js': machines}}), /needs cutaway-data/);
});

test('published clips are reused by script hash; new and changed lines are recorded', () => {
  const lines = {'cutaway-teapot': 'Teapot. A pot for tea.', 'cutaway-teapot-spout': 'Spout. Tea pours out here.', 'scale-pebble': 'Pebble. Small.'};
  const plans = speechPlans(Object.values(lines));
  const name = id => id + '-' + speechHashes(plans.get(lines[id]))[0].slice(0, 12) + '.mp3';
  const index = {'cutaway-teapot': name('cutaway-teapot'), 'cutaway-teapot-spout': 'cutaway-teapot-spout-000000000000.mp3', 'quiz-other': 'quiz-other.mp3'};
  const {keep, record} = narrationPlan(lines, index, plans);
  assert.deepEqual(keep, {'cutaway-teapot': name('cutaway-teapot')});
  assert.deepEqual(record.map(({id, file}) => [id, file]), [['cutaway-teapot-spout', name('cutaway-teapot-spout')], ['scale-pebble', name('scale-pebble')]]);
  assert.deepEqual(missingClips(lines, index, plans), ['cutaway-teapot-spout', 'scale-pebble']);
  assert.deepEqual(missingClips(lines, {...index, 'cutaway-teapot-spout': name('cutaway-teapot-spout'), 'scale-pebble': name('scale-pebble')}, plans), []);
});

function releaseRequest(files) {
  const calls = [];
  const request = async (route, {missing = false} = {}) => {
    calls.push(route);
    const path = new URL(route, 'https://atlas.invalid/').searchParams.get('path');
    if (!Object.hasOwn(files, path)) {
      if (missing) return null;
      throw new Error('missing ' + path);
    }
    return new Response(files[path]);
  };
  return {request, calls};
}

test('the release check reads the explorer data from the release and finds every gap', async () => {
  const lines = {'cutaway-teapot': 'Teapot. A pot for tea.', 'cutaway-teapot-spout': 'Spout. Tea pours out here.'};
  const plans = speechPlans(Object.values(lines));
  const name = id => id + '-' + speechHashes(plans.get(lines[id]))[0].slice(0, 12) + '.mp3';
  const index = {'cutaway-teapot': name('cutaway-teapot'), 'cutaway-teapot-spout': name('cutaway-teapot-spout')};
  const content = 'const atlasSupplementalNarration = ' + JSON.stringify(index, null, 2) + ';\nconst atlasTaxonomy = ' + JSON.stringify(taxonomy) + ';\n';
  const {request} = releaseRequest({'/atlas-content.js': content, '/cutaway-data.js': cutaways, ['/audio/' + name('cutaway-teapot')]: 'ID3'});
  const sources = await releaseSources(request);
  assert.deepEqual(sources.index, index);
  assert.deepEqual(sources.taxonomy, taxonomy);
  assert.equal(sources.data['cutaway-data.js'], cutaways);
  assert.equal(sources.data['scale-data.js'], null);
  assert.deepEqual([...await absentAudio(request, Object.values(index))], [name('cutaway-teapot-spout')]);
  assert.deepEqual(await verifyRelease(request, {...lines, 'scale-pebble': 'Pebble. Small.'}, index, speechPlans([...Object.values(lines), 'Pebble. Small.'])), [
    'no recorded clip for scale-pebble', 'audio/' + name('cutaway-teapot-spout') + ' for cutaway-teapot-spout is not in the release']);
});

const bundle = 'const atlasSectionNarration = {\n  "a": "section-a.mp3"\n};\n' +
  'const atlasSupplementalNarration = {\n  "quiz-one": "quiz-one.mp3",\n  "cutaway-teapot": "cutaway-teapot-111111111111.mp3"\n};\n' +
  'const atlasContentSections = [\n];\n';

test('a narration update sets feature clips in the supplemental index and nothing else', () => {
  const updated = updateContent(bundle, {kind: 'narration', supplemental: {
    'cutaway-teapot': 'cutaway-teapot-222222222222.mp3', 'passport-many': 'passport-many-333333333333.mp3'}});
  assert.equal(updated, bundle.replace('"cutaway-teapot": "cutaway-teapot-111111111111.mp3"',
    '"cutaway-teapot": "cutaway-teapot-222222222222.mp3",\n  "passport-many": "passport-many-333333333333.mp3"'));
  const empty = 'const atlasSupplementalNarration = {};\nconst atlasContentSections = [\n];\n';
  assert.match(updateContent(empty, {kind: 'narration', supplemental: {'scale-pebble': 'scale-pebble-444444444444.mp3'}}),
    /^const atlasSupplementalNarration = \{\n {2}"scale-pebble": "scale-pebble-444444444444\.mp3"\n\};\n/);
  assert.throws(() => updateContent(bundle, {kind: 'narration', supplemental: {'quiz-one': 'quiz-one-2.mp3'}}), /Not a feature clip/);
  assert.throws(() => updateContent(bundle, {kind: 'narration', supplemental: {'scale-pebble': '../x.mp3'}}), /Invalid narration clip/);
  assert.throws(() => updateContent(bundle, {kind: 'narration', supplemental: {}}), /Supply between 1/);
  assert.throws(() => updateContent(bundle, {kind: 'narration', changes: [{id: 'x'}], supplemental: {'scale-pebble': 'scale-pebble-4.mp3'}}), /only recorded clips/);
});

test('a narration publish uploads its clips or finds them in the release', async () => {
  const active = {id: 'f'.repeat(64), enabled: true, maxChanges: 96};
  const files = {'/atlas-content.js': bundle};
  const request = async (route, {missing = false} = {}) => {
    if (route === 'browser-release') return Response.json(active);
    const path = new URL(route, 'https://atlas.invalid/').searchParams.get('path');
    if (Object.hasOwn(files, path)) return new Response(files[path]);
    if (missing) return null;
    throw new Error('Publishing API returned HTTP 404.');
  };
  const input = {kind: 'narration', source: 'fixture', expected: active.id, changes: [], supplemental: {'scale-pebble': 'scale-pebble-444444444444.mp3'}};
  await assert.rejects(publishContent(request, {...input, assets: []}, '/nonexistent'), /Add audio\/scale-pebble-444444444444\.mp3 to assets/);
  await assert.rejects(publishContent(request, {...input, assets: [{path: 'audio/other.mp3', sha256: '0'.repeat(64)}]}, '/nonexistent'), /Only media referenced/);
});

function github({runs, steps}) {
  const calls = [];
  const api = async (path, {method = 'GET', body} = {}) => {
    calls.push([method, path.split('?')[0], body]);
    if (method === 'POST') {
      runs.push(...(steps.onDispatch?.(calls.filter(([m]) => m === 'POST').length) ?? []));
      return null;
    }
    if (path.includes('/jobs')) {
      const id = Number(path.split('/')[3]);
      return {jobs: [{steps: [{name: 'Set up job', conclusion: 'success'}, {name: 'Record feature narration', conclusion: steps[id]}]}]};
    }
    return {workflow_runs: runs.map(run => ({...run}))};
  };
  return {api, calls};
}

test('the frontend deploy waits for its publisher run to record every feature clip', async () => {
  let clock = Date.parse('2026-01-01T00:00:00Z');
  const now = () => clock;
  const sleep = async ms => { clock += ms; };
  const created = () => new Date(clock).toISOString();
  const sha = 'a'.repeat(40);
  // An older run of another revision is ignored; ours succeeds on its second poll.
  const runs = [{id: 1, display_title: 'Publish queued Atlas content', head_sha: 'b'.repeat(40), status: 'completed', conclusion: 'success', created_at: created()}];
  const steps = {1: 'success', 2: 'success', onDispatch: () => [{id: 2, display_title: runTitle('77'), head_sha: sha, status: 'queued', created_at: created()}]};
  const {api, calls} = github({runs, steps});
  const polls = [];
  const wrapped = async (path, options) => {
    if (path.includes('/runs?')) {
      polls.push(path);
      if (polls.length === 2) runs[1].status = 'completed';
    }
    return api(path, options);
  };
  assert.deepEqual(await awaitNarration({github: wrapped, marker: '77', sha, sleep, now, log: () => {}}), {run: 2});
  assert.deepEqual(calls[0], ['POST', '/actions/workflows/atlas-content.yml/dispatches', {ref: 'main', inputs: {narration_for: '77'}}]);
  assert.ok(!calls.some(([, path]) => path === '/actions/runs/1/jobs'), 'another revision does not count');
});

test('a failed narration step stops the frontend deploy; a replaced run is requested again', async () => {
  let clock = Date.parse('2026-01-01T00:00:00Z');
  const options = {marker: '78', sha: 'c'.repeat(40), sleep: async ms => { clock += ms; }, now: () => clock, log: () => {}};
  const failed = github({runs: [], steps: {5: 'failure', onDispatch: () => [{id: 5, display_title: runTitle('78'), head_sha: 'c'.repeat(40), status: 'completed', conclusion: 'failure', created_at: new Date(clock).toISOString()}]}});
  await assert.rejects(awaitNarration({...options, github: failed.api}), /Feature narration failed in publisher run 5/);
  // The concurrency group cancelled the first run before its steps ran; the second request succeeds.
  const replaced = github({runs: [], steps: {6: null, 7: 'success', onDispatch: n => [{id: 5 + n, display_title: runTitle('78'),
    head_sha: 'c'.repeat(40), status: 'completed', conclusion: n === 1 ? 'cancelled' : 'success', created_at: new Date(clock).toISOString()}]}});
  assert.deepEqual(await awaitNarration({...options, github: replaced.api}), {run: 7});
  assert.equal(replaced.calls.filter(([method]) => method === 'POST').length, 2);
  const never = github({runs: [], steps: {onDispatch: () => []}});
  await assert.rejects(awaitNarration({...options, github: never.api, attempts: 2}), /No publisher run recorded feature narration/);
});

test('workflows record feature narration before the queue and before the frontend goes live', () => {
  const content = read('.github/workflows/atlas-content.yml');
  const narrate = content.indexOf('- name: Record feature narration');
  assert.ok(narrate > 0 && narrate < content.indexOf('- name: Publish private queue'));
  assert.match(content, /run: node scripts\/atlas-actions-publish\.mjs --narration/);
  assert.match(content, /- name: Publish private queue\n {8}if: \$\{\{ !cancelled\(\) \}\}/);
  assert.match(content, /narration_for:/);
  assert.ok(content.includes("format('Feature narration for frontend run {0}', inputs.narration_for)"));
  assert.equal(runTitle('{0}'), 'Feature narration for frontend run {0}');
  const frontend = read('.github/workflows/atlas-frontend.yml');
  const wait = frontend.indexOf('run: node scripts/await-feature-narration.mjs');
  assert.ok(wait > frontend.indexOf('npm run build:shell') && wait < frontend.indexOf('run: node scripts/atlas-actions-frontend.mjs'));
  assert.match(frontend, /actions: write/);
});

test('features play recorded clips only: no device voice and no text-only mode', () => {
  for (const file of ['dist/cutaways.js', 'dist/passport-moment.js']) {
    const source = read(file);
    assert.doesNotMatch(source, /speechSynthesis|SpeechSynthesisUtterance|speakInstead/, file);
    assert.match(source, /no recorded narration for /, file + ' reports a missing clip');
  }
  const publisher = read('scripts/atlas-actions-publish.mjs');
  assert.match(publisher, /featureLines\(\{passportStore,taxonomy:sources\.taxonomy,data:sources\.data\}\)/);
  assert.match(publisher, /throw new Error\('Feature narration is incomplete\.'\)/);
});
