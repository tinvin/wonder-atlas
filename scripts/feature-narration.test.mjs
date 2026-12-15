// node --test scripts/feature-narration.test.mjs
// Feature narration: which lines need a recorded clip, how the publisher merges them into the content
// bundle (one release at a time, within a time budget), the deploy gate that waits for them, and the rule
// that features never use another voice.
// Every fixture is invented.
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {absentAudio, featureLines, missingClips, narrationPlan, recordingName, releaseSources, trackKind, verifyRelease} from './feature-narration.mjs';
import {headingSpeech, sectionSpeech, speechHashes, speechPlans} from './narration-text.mjs';
import {updateContent} from './atlas-content-delta.mjs';
import {publishContent} from './atlas-publish-content.mjs';
import {awaitNarration, runTitle} from './await-feature-narration.mjs';
import {narrateFeatures} from './atlas-actions-publish.mjs';
import {createRequire} from 'node:module';

const require = createRequire(import.meta.url);
const voice = require('../dist/feature-voice.js');
const read = path => readFileSync(new URL('../' + path, import.meta.url), 'utf8');
const passportStore = read('dist/passport-store.js');
const taxonomy = {roots: ['hub-meadow'], parents: {'shelf-route': 'hub-meadow'}, aliases: {}, titles: {'hub-meadow': 'Meadow'}, hubs: []};
const sections = [{id: 'shelf-route', title: 'Pond Life', shelves: [{title: 'Little Swimmers', cards: [{id: 'card-newt', title: 'Newt'}, {id: 'card-frog', title: 'Frog'}]}]}];
const cutaways = `(function (root) {
  var pilots = [{id: 'teapot', title: 'Teapot', intro: 'A pot for tea.', layers: [{id: 'inside', label: 'Inside'}], hotspots: [{id: 'spout', label: 'Spout', detail: 'Tea pours out here.'}]}];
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
// A data-only dataset (passes checkpoints to the shell's ScaleCore) and an older one that replaces it.
const scale = `ScaleCore.use([{id: 'pebble', name: 'Pebble', say: 'About as big as a fingertip.', meters: 0.02}], {status: 'pending'});`;
const olderScale = `(function (root) { root.ScaleCore = {checkpoints: [{id: 'pebble', name: 'Pebble', say: 'About as big as a fingertip.', meters: 0.02}]}; })(typeof window !== 'undefined' ? window : globalThis);`;
const bankItems = [
  {id: 'q1', type: 'pick', section: 'shelf-route', root: 'hub-meadow', level: 1, ask: 'Which one can swim?', why: 'Newts swim in ponds.', answer: 'card-newt'},
  {id: 'q2', type: 'truefalse', section: 'shelf-route', root: 'hub-meadow', level: 2, ask: 'Is this true? Thumbs up or thumbs down?', say: 'A frog can jump.', card: 'card-frog', truth: true},
  {id: 'q3', type: 'sort', section: 'shelf-route', root: 'hub-meadow', level: 3, ask: 'Sort them.', hint: 'Look at the tails.', baskets: [{label: 'Has a tail', cards: ['card-newt']}, {label: 'No tail', cards: ['card-frog']}]}];
const quizBank = '// Generated\nconst atlasQuizBank = ' + JSON.stringify({version: 2, items: bankItems, stats: {},
  versus: {size: ['Which one is bigger?', 'Which one is smaller?']}, ui: {pipRight1: 'Hoo! You got it!', boss: 'Boss question!'}}) + ';\n';
const stories = 'window.WonderStoryData = ' + JSON.stringify([{id: 'night-walk', title: 'The Night Walk', scenes: []}], null, 2) + ';\n';
const voyage = 'VoyageCore.use(' + JSON.stringify({countries: [{code: 'zz', flag: '🏳️', name: 'the land of hills', lat: 1, lon: 2}],
  places: [{id: 'hill-town', name: 'Hill Town', country: 'zz', lat: 1, lon: 2, say: 'A town on a hill', photos: [{file: '/media/voyage/hill.webp', alt: 'A hill', credit: 'Invented', say: 'Goats live on the hill'}]}],
  visits: [{year: 2020, place: 'hill-town'}]}) + ');\n';
const data = {'voyage-data.js': voyage, 'cutaway-data.js': cutaways, 'how-it-works-data.js': machines, 'scale-data.js': scale, 'quiz-bank.js': quizBank, 'stories-data.js': stories};

test('every line a child hears in the features is a feature line', () => {
  const lines = featureLines({passportStore, taxonomy, sections, data});
  // Passport stamp moments and the passport page.
  assert.equal(lines['passport-shelf-hub-meadow'], 'A new stamp for your Meadow page! You listened to every card on this shelf!');
  assert.equal(lines['passport-todo-story'], voice.LINES['passport-todo-story']);
  assert.equal(lines['section:hub-meadow'], 'Meadow.');
  assert.equal(lines['heading:Little Swimmers'], 'Little Swimmers.');
  assert.equal(lines['heading:The Night Walk'], 'The Night Walk.');
  // Cutaways, machines and their layer buttons.
  assert.equal(lines['cutaway-teapot-spout'], 'Spout. Tea pours out here.');
  assert.equal(lines['cutaway-windmill-step-turn'], 'Step 1. The sails turn.');
  assert.equal(lines['cutaway-teapot-layer-inside'], 'Inside.');
  assert.equal(lines['cutaway-ui-hub'], voice.LINES['cutaway-ui-hub']);
  // Scale Explorer checkpoints, from data-only and older combined datasets alike.
  assert.equal(lines['scale-pebble'], 'Pebble. About as big as a fingertip.');
  assert.equal(featureLines({passportStore, taxonomy, data: {'scale-data.js': olderScale}})['scale-pebble'], 'Pebble. About as big as a fingertip.');
  assert.equal(lines['scale-ui-intro'], voice.LINES['scale-ui-intro']);
  // Titles with a sound icon: checkpoint names and the shell's own titles.
  assert.equal(lines['heading:Pebble'], headingSpeech('Pebble'));
  for (const text of ['Scale Explorer', 'All the checkpoints, smallest to biggest', "What's new", 'Cutaways']) {
    assert.equal(lines['heading:' + text], headingSpeech(text), text);
  }
  // Quiz bank lines by text, the quiz's own screens by id, and the names it says.
  for (const text of ['Which one can swim?', 'Newts swim in ponds.', 'A frog can jump.', 'Look at the tails.', 'Has a tail', 'No tail',
    'Which one is smaller?', 'Hoo! You got it!', 'Newt', 'Frog']) assert.equal(lines['heading:' + text], headingSpeech(text), text);
  assert.equal(lines['section:shelf-route'], sectionSpeech('Pond Life'));
  assert.equal(lines['qz-home'], voice.LINES['qz-home']);
  // Learn to Read instructions (not its sounds, words or sentences, which have their own audition gate).
  assert.equal(lines['reading-hub'], voice.LINES['reading-hub']);
  // Voyage places, countries and years, from the private trip.
  assert.equal(lines['voyage-place-hill-town'], 'Hill Town. A town on a hill.');
  assert.equal(lines['voyage-fact-hill-town-1'], 'Goats live on the hill.');
  assert.equal(lines['voyage-country-zz'], 'The land of hills!');
  assert.equal(lines['voyage-year-2020'], '2020! One place.');
  assert.equal(lines['voyage-intro'], voice.LINES['voyage-intro']);
  for (const id of Object.keys(lines)) assert.ok(trackKind(id), id);
  // Without datasets there are still the screens' and the passport's own lines.
  const bare = featureLines({passportStore, taxonomy});
  assert.ok(Object.keys(bare).every(id => !/^(?:scale-pebble|cutaway-teapot|heading:Which)/.test(id)));
});

test('feature lines must be well formed and unambiguous', () => {
  const broken = cutaways.replace("'cutaway-' + p.id + '-' + h.id", "'Cutaway ' + h.id");
  assert.throws(() => featureLines({passportStore, taxonomy, data: {'cutaway-data.js': broken}}), /invalid narration line/);
  // A picture whose part would be called 'cutaway-ui-hub' collides with the hub's own line.
  const clash = cutaways.replace("var pilots = [", "var pilots = [{id: 'ui', title: 'Hub', intro: 'A hub.', hotspots: [{id: 'hub', label: 'Hub', detail: 'Other words.'}]}, ");
  assert.throws(() => featureLines({passportStore, taxonomy, data: {'cutaway-data.js': clash}}), /Two features use the clip ID cutaway-ui/);
  assert.throws(() => featureLines({passportStore, taxonomy, data: {'how-it-works-data.js': machines}}), /needs cutaway-data/);
  assert.throws(() => featureLines({passportStore, taxonomy, data: {'scale-data.js': 'ScaleCore = null;'}}), /no ScaleCore\.checkpoints/);
  assert.throws(() => featureLines({passportStore, taxonomy, data: {'voyage-data.js': voyage.replace("'hill-town'}]", "'nowhere'}]").replace('"place":"hill-town"', '"place":"nowhere"')}}), /voyage-data\.js: Visit to an unknown place/);
  assert.equal(trackKind('heading:'), null);
  assert.equal(trackKind('section:Not A Route'), null);
  assert.equal(trackKind('quiz-legacy'), null, 'the old quiz clips are not feature clips');
  assert.equal(trackKind('qz-home'), 'supplemental');
});

test('published clips are reused; new and changed lines are recorded under their own names', () => {
  const lines = {'cutaway-teapot': 'Teapot. A pot for tea.', 'cutaway-teapot-spout': 'Spout. Tea pours out here.', 'scale-pebble': 'Pebble. Small.',
    'heading:Newt': 'Newt.', 'heading:Which one can swim?': 'Which one can swim?', 'section:hub-meadow': 'Meadow.', 'section:shelf-route': 'Pond Life.'};
  const plans = speechPlans(Object.values(lines));
  const hash = id => speechHashes(plans.get(lines[id]))[0];
  const name = id => id + '-' + hash(id).slice(0, 12) + '.mp3';
  const index = {supplemental: {'cutaway-teapot': name('cutaway-teapot'), 'cutaway-teapot-spout': 'cutaway-teapot-spout-000000000000.mp3', 'quiz-other': 'quiz-other.mp3'},
    headings: {Newt: 'heading-aaaaaaaaaaaa.mp3'}, sections: {'hub-meadow': 'section-hub.mp3'}};
  const {keep, record} = narrationPlan(lines, index, plans);
  // A title already recorded by the card pipeline counts, whatever its file name.
  assert.deepEqual(keep, {'cutaway-teapot': name('cutaway-teapot'), 'heading:Newt': 'heading-aaaaaaaaaaaa.mp3', 'section:hub-meadow': 'section-hub.mp3'});
  assert.deepEqual(record.map(({id, kind, key, file}) => [id, kind, key, file]), [
    ['cutaway-teapot-spout', 'supplemental', 'cutaway-teapot-spout', name('cutaway-teapot-spout')],
    ['scale-pebble', 'supplemental', 'scale-pebble', name('scale-pebble')],
    ['heading:Which one can swim?', 'headings', 'Which one can swim?', 'heading-' + hash('heading:Which one can swim?').slice(0, 12) + '.mp3'],
    ['section:shelf-route', 'sections', 'shelf-route', 'section-' + hash('section:shelf-route').slice(0, 12) + '.mp3']]);
  assert.equal(recordingName('heading:Newt', 'f'.repeat(64)), 'heading-ffffffffffff.mp3');
  assert.deepEqual(missingClips(lines, index, plans), record.map(({id}) => id));
});

test('a title said through the pronunciation dictionary is recorded again after the entry changes', async () => {
  const {mkdtempSync, writeFileSync} = await import('node:fs');
  const {join} = await import('node:path');
  const {tmpdir} = await import('node:os');
  const file = join(mkdtempSync(join(tmpdir(), 'atlas-dictionary-')), 'pronunciation.json');
  writeFileSync(file, JSON.stringify([['Zorblat', 'ˈzɔɹblæt', true]]));
  const saved = process.env.ATLAS_PRONUNCIATION_FILE;
  process.env.ATLAS_PRONUNCIATION_FILE = file;
  try {
    const lines = {'heading:Zorblat City': 'Zorblat City.', 'section:zorblat': 'Zorblat.', 'heading:Newt': 'Newt.'};
    const plans = speechPlans(Object.values(lines));
    assert.notEqual(typeof plans.get('Zorblat City.'), 'string', 'the entry applies');
    const short = id => speechHashes(plans.get(lines[id]))[0].slice(0, 12);
    // Recorded before the entry existed: any other name. Newt has no entry, so any clip counts.
    const old = {headings: {'Zorblat City': 'heading-aaaaaaaaaaaa.mp3', Newt: 'heading-bbbbbbbbbbbb.mp3'}, sections: {zorblat: 'section-zorblat-cccccccccccc.mp3'}};
    assert.deepEqual(narrationPlan(lines, old, plans).record.map(({id}) => id), ['heading:Zorblat City', 'section:zorblat']);
    // Recorded with the entry, by this publisher (12 characters) or the card publisher (the full hash).
    const fresh = {headings: {'Zorblat City': 'heading-' + short('heading:Zorblat City') + '.mp3', Newt: 'heading-bbbbbbbbbbbb.mp3'},
      sections: {zorblat: speechHashes(plans.get('Zorblat.'))[0] + '.mp3'}};
    assert.deepEqual(narrationPlan(lines, fresh, plans).record, []);
  } finally {
    if (saved === undefined) delete process.env.ATLAS_PRONUNCIATION_FILE; else process.env.ATLAS_PRONUNCIATION_FILE = saved;
  }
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

test('the release check reads the datasets from the release and finds every gap', async () => {
  const lines = {'cutaway-teapot': 'Teapot. A pot for tea.', 'cutaway-teapot-spout': 'Spout. Tea pours out here.', 'heading:Newt': 'Newt.'};
  const plans = speechPlans(Object.values(lines));
  const name = id => id + '-' + speechHashes(plans.get(lines[id]))[0].slice(0, 12) + '.mp3';
  const supplemental = {'cutaway-teapot': name('cutaway-teapot'), 'cutaway-teapot-spout': name('cutaway-teapot-spout')};
  const content = 'const atlasSectionNarration = {};\nconst atlasHeadingNarration = {"Newt": "heading-n.mp3"};\nconst atlasSupplementalNarration = ' +
    JSON.stringify(supplemental, null, 2) + ';\nconst atlasContentSections = ' + JSON.stringify(sections) + ';\nconst atlasTaxonomy = ' + JSON.stringify(taxonomy) + ';\n';
  const {request} = releaseRequest({'/atlas-content.js': content, '/cutaway-data.js': cutaways, '/quiz-bank.js': quizBank,
    ['/audio/' + name('cutaway-teapot')]: 'ID3', '/audio/heading-n.mp3': 'ID3'});
  const sources = await releaseSources(request);
  assert.deepEqual(sources.index, {supplemental, headings: {Newt: 'heading-n.mp3'}, sections: {}});
  assert.deepEqual(sources.taxonomy, taxonomy);
  assert.deepEqual(sources.sections, sections);
  assert.equal(sources.data['cutaway-data.js'], cutaways);
  assert.equal(sources.data['quiz-bank.js'], quizBank);
  assert.equal(sources.data['scale-data.js'], null);
  // A Worker that does not list a newer dataset yet refuses it; its lines wait instead of failing the run.
  const refusing = async (route, options) => {
    if (route.includes('voyage-data')) throw new Error('Publishing API returned HTTP 403.');
    return request(route, options);
  };
  assert.equal((await releaseSources(refusing)).data['voyage-data.js'], null);
  const failing = async (route, options) => {
    if (route.includes('scale-data')) throw new Error('Publishing API returned HTTP 403.');
    return request(route, options);
  };
  await assert.rejects(releaseSources(failing), /403/);
  assert.deepEqual([...await absentAudio(request, Object.values(supplemental))], [name('cutaway-teapot-spout')]);
  assert.deepEqual(await verifyRelease(request, {...lines, 'scale-pebble': 'Pebble. Small.'}, sources.index, speechPlans([...Object.values(lines), 'Pebble. Small.'])), [
    'no recorded clip for scale-pebble', 'audio/' + name('cutaway-teapot-spout') + ' for cutaway-teapot-spout is not in the release']);
});

const bundle = 'const atlasSectionNarration = {\n  "a": "section-a.mp3"\n};\nconst atlasHeadingNarration = {};\n' +
  'const atlasSupplementalNarration = {\n  "quiz-one": "quiz-one.mp3",\n  "cutaway-teapot": "cutaway-teapot-111111111111.mp3"\n};\n' +
  'const atlasContentSections = [\n];\n';

test('a narration update sets feature clips in the narration maps and nothing else', () => {
  const updated = updateContent(bundle, {kind: 'narration', supplemental: {
    'cutaway-teapot': 'cutaway-teapot-222222222222.mp3', 'passport-many': 'passport-many-333333333333.mp3'}});
  assert.equal(updated, bundle.replace('"cutaway-teapot": "cutaway-teapot-111111111111.mp3"',
    '"cutaway-teapot": "cutaway-teapot-222222222222.mp3",\n  "passport-many": "passport-many-333333333333.mp3"'));
  const empty = 'const atlasSupplementalNarration = {};\nconst atlasContentSections = [\n];\n';
  assert.match(updateContent(empty, {kind: 'narration', supplemental: {'scale-pebble': 'scale-pebble-444444444444.mp3'}}),
    /^const atlasSupplementalNarration = \{\n {2}"scale-pebble": "scale-pebble-444444444444\.mp3"\n\};\n/);
  // Titles and quiz lines go to the heading and section maps, headings kept in sorted order.
  const titles = updateContent(bundle.replace('const atlasHeadingNarration = {};', 'const atlasHeadingNarration = {\n  "Zebra": "z.mp3"\n};'),
    {kind: 'narration', supplemental: {'qz-home': 'qz-home-555555555555.mp3'}, narration: {headings: {'Which one can swim?': 'heading-666666666666.mp3'}, sections: {'hub-meadow': 'section-777777777777.mp3'}}});
  assert.match(titles, /const atlasSectionNarration = \{\n {2}"a": "section-a\.mp3",\n {2}"hub-meadow": "section-777777777777\.mp3"\n\};/);
  assert.match(titles, /const atlasHeadingNarration = \{\n {2}"Which one can swim\?": "heading-666666666666\.mp3",\n {2}"Zebra": "z\.mp3"\n\};/);
  assert.match(titles, /"qz-home": "qz-home-555555555555\.mp3"/);
  assert.throws(() => updateContent(bundle, {kind: 'narration', supplemental: {'quiz-one': 'quiz-one-2.mp3'}}), /Not a feature clip/);
  assert.throws(() => updateContent(bundle, {kind: 'narration', supplemental: {'scale-pebble': '../x.mp3'}}), /Invalid narration clip/);
  assert.throws(() => updateContent(bundle, {kind: 'narration', narration: {headings: {Newt: 'newt.mp3'}}}), /Invalid narration clip for Newt/);
  assert.throws(() => updateContent(bundle, {kind: 'narration', narration: {sections: {'Not a route': 'section-777777777777.mp3'}}}), /Invalid sections narration key/);
  assert.throws(() => updateContent(bundle, {kind: 'narration', narration: {cards: {}}}), /only recorded clips/);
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
  await assert.rejects(publishContent(request, {...input, supplemental: {}, narration: {headings: {Newt: 'heading-666666666666.mp3'}}, assets: []}, '/nonexistent'),
    /Add audio\/heading-666666666666\.mp3 to assets/);
});

test('a large backlog is recorded one release at a time, within the run\'s time budget', async () => {
  let clock = 0, made = 0;
  const log = {log: () => {}, error: message => errors.push(message)};
  const errors = [];
  const queue = async () => ({id: String(made % 10).repeat(64), pending: true});
  // 300 clips at 95 per release: four jobs finish them in one run.
  let left = 300;
  const run = async () => { made++; clock += 60000; left = Math.max(0, left - 95); return {ok: true, more: left > 0}; };
  assert.equal(await narrateFeatures({queue, run, now: () => clock, budget: 20 * 60000, log}), true);
  assert.equal(made, 4);
  // A bigger backlog stops when the budget runs out and fails the step; the next run continues it.
  clock = 0; made = 0; left = 5000;
  const slow = async () => { made++; clock += 6 * 60000; left -= 95; return {ok: true, more: left > 0}; };
  assert.equal(await narrateFeatures({queue, run: slow, now: () => clock, budget: 20 * 60000, log}), false);
  assert.equal(made, 4);
  assert.match(errors.at(-1), /next publisher run continues/);
  // A finished pair (release, revision) is not run again; a failed job fails the step.
  assert.equal(await narrateFeatures({queue: async () => ({id: 'a'.repeat(64), pending: false}), run: async () => assert.fail(), log}), true);
  assert.equal(await narrateFeatures({queue, run: async () => ({ok: false}), log}), false);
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
  const files = ['dist/feature-voice.js', 'dist/cutaways.js', 'dist/passport.js', 'dist/passport-moment.js', 'dist/quiz.js', 'dist/scale.js', 'dist/voyage.js', 'dist/voyage-core.js',
    'dist/reading-ui.js', 'dist/reading-games.js', 'dist/reading-lesson.js', 'dist/reading-books.js'];
  for (const file of files) {
    assert.doesNotMatch(read(file), /speechSynthesis|SpeechSynthesisUtterance|speakInstead|new Audio\(c\.audio/, file);
  }
  for (const file of ['dist/feature-voice.js', 'dist/passport-moment.js', 'dist/reading-ui.js']) {
    assert.match(read(file), /no recorded narration for /, file + ' reports a missing clip');
  }
  assert.match(read('dist/quiz.js'), /console\.error\('Wonder Atlas: no recorded narration for '\+track\)/);
  const publisher = read('scripts/atlas-actions-publish.mjs');
  assert.match(publisher, /featureLines\(\{passportStore,taxonomy:sources\.taxonomy,sections:sources\.sections,data:sources\.data\}\)/);
  assert.match(publisher, /throw new Error\('Feature narration is incomplete\.'\)/);
  assert.doesNotMatch(read('dist/index.html'), /(?:src|href)="reading-|id="learn-to-read"/);
  assert.doesNotMatch(read('dist/picture-shelves.js'), /learn-to-read/);
});

test('every line the features play by id is a recorded feature line', () => {
  const lines = voice.LINES, used = new Set();
  const grab = (file, pattern) => { for (const m of read(file).matchAll(pattern)) used.add(m[1]); };
  grab('dist/quiz.js', /quizClip\('([a-z0-9-]+)'\)/g);
  grab('dist/quiz.js', /'(qz-(?:yes|no))'/g);
  grab('dist/cutaways.js', /'(cutaway-ui-[a-z-]+)'/g);
  grab('dist/scale.js', /'(scale-ui-[a-z-]+)'/g);
  grab('dist/passport.js', /'(passport-page(?:-empty)?)'/g);
  grab('dist/passport-store.js', /'(passport-(?:have|hub-stories))'/g);
  grab('dist/stories.js', /data-heading-fallback="(stories-title)"/g);
  grab('dist/voyage.js', /'(voyage-(?:intro|map|loves|home|again|unsure|empty|tap|all))'/g);
  grab('dist/reading-ui.js', /play\('(reading-[a-z-]+)'\)/g);
  for (const kind of ['shelf', 'quiz', 'story']) used.add('passport-todo-' + kind);
  for (const id of used) assert.ok(Object.hasOwn(lines, id), id + ' has words to record');
  // Learn to Read says its instructions by prompt id ('reading-<id>').
  const prompts = new Set();
  for (const file of ['dist/reading-ui.js', 'dist/reading-games.js', 'dist/reading-lesson.js', 'dist/reading-books.js']) {
    for (const m of read(file).matchAll(/(?:\bsay\(|\.prompt\(|\['p', )'([a-z0-9-]+)'/g)) prompts.add(m[1]);
  }
  const books = read('dist/reading-books.js');
  for (const m of books.slice(books.indexOf('MODE_PROMPT')).matchAll(/'(books-[a-z-]+)'/g)) prompts.add(m[1]);
  assert.ok(prompts.size > 30);
  for (const id of [...prompts].filter(id => !id.endsWith('-'))) assert.ok(Object.hasOwn(lines, 'reading-' + id), 'reading-' + id + ' has words to record');
  // New lines are short enough for a five-year-old to follow.
  for (const [id, text] of Object.entries(lines)) {
    if (!id.startsWith('reading-')) assert.ok(text.split(/\s+/).length <= 18, id);
  }
});

test('clip checks retry a slow or conflicting answer before failing the run', async () => {
  let calls = 0;
  const flaky = async (route, {missing}) => {
    calls++;
    if (route.includes('slow') && calls < 3) throw Object.assign(new Error('The operation was aborted due to timeout'), {name: 'TimeoutError'});
    if (route.includes('gone')) return missing ? null : undefined;
    return {body: {cancel: async () => {}}};
  };
  const absent = await absentAudio(flaky, ['slow.mp3', 'gone.mp3', 'here.mp3'], {pause: 1});
  assert.deepEqual([...absent], ['gone.mp3']);
  const broken = async () => { throw new Error('Publishing API returned HTTP 500.'); };
  await assert.rejects(absentAudio(broken, ['x.mp3'], {pause: 1}), /HTTP 500/);
});

test('explanation mode explains on visits 1, 2, 4, 8, … only', () => {
  const due = [];
  for (let n = 0; n <= 20; n++) if (voice.explainDue(n)) due.push(n);
  assert.deepEqual(due, [1, 2, 4, 8, 16]);
});
