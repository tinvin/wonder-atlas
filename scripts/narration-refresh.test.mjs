import assert from 'node:assert/strict';
import test from 'node:test';
import {legacyRecord, staleStories, storyTexts} from './narration-refresh.mjs';
import {speechHashes, storyNarrationHash} from './narration-text.mjs';
import {updateContent} from './atlas-content-delta.mjs';

const said = ['Meet ', {phonemes: 'ˈzɔɹbl'}, '.'];

test('older catalog clips are recorded again only when the dictionary changes them', () => {
  const lines = {'entry-0': 'A plain pebble.', 'entry-1': 'Meet Zorble.', 'entry-2': 'Meet Zorble again.'};
  const plans = new Map([['A plain pebble.', 'A plain pebble.'], ['Meet Zorble.', said], ['Meet Zorble again.', [...said, ' again']]]);
  const current = 'entry-2-' + speechHashes(plans.get('Meet Zorble again.'))[0].slice(0, 12) + '.mp3';
  const record = legacyRecord(lines, {'entry-1': 'entry-1-aaaaaaaaaaaa.mp3', 'entry-2': current}, plans);
  assert.deepEqual(record.map(clip => clip.id), ['entry-1']);
  assert.equal(record[0].file, 'entry-1-' + speechHashes(said)[0].slice(0, 12) + '.mp3');
  assert.deepEqual(legacyRecord({'entry-1': 'Meet Zorble.'}, {}, plans).map(clip => clip.id), ['entry-1']);
  assert.throws(() => legacyRecord({'quiz-one': 'Hi.'}, {}, new Map([['Hi.', 'Hi.']])), /Not an older catalog clip/);
  assert.throws(() => legacyRecord({'entry-3': 'Unplanned.'}, {}, plans), /No pronunciation plan/);
});

test('a story is recorded again once for the plans its words now have', () => {
  const story = (id, text, extra = {}) => ({id, title: 'Pond Day', scenes: [{text}, {text: 'The end.'}], ...extra});
  const plain = story('plain', 'Frogs hop.'), named = story('named', 'Meet Zorble.');
  const plans = new Map([...storyTexts(plain), ...storyTexts(named)].map(text =>
    [text, text.includes('Zorble') ? [text.replace('Zorble.', ''), {phonemes: 'ˈzɔɹbl'}, '.'] : text]));
  assert.deepEqual(staleStories([plain, named], plans).map(item => item.id), ['named']);
  const recorded = {...named, speechHash: storyNarrationHash(named, plans)};
  assert.deepEqual(staleStories([plain, recorded], plans), []);
  assert.deepEqual(staleStories([{...recorded, speechHash: 'old'}], plans).map(item => item.id), ['named']);
});

test('a narration update sets older catalog clips only under their script-hash names', () => {
  const bundle = 'const atlasSupplementalNarration = {\n  "entry-4": "entry-4-111111111111.mp3"\n};\nconst atlasContentSections = [\n];\n';
  assert.match(updateContent(bundle, {kind: 'narration', supplemental: {'entry-4': 'entry-4-222222222222.mp3'}}),
    /"entry-4": "entry-4-222222222222\.mp3"/);
  for (const file of ['entry-5-222222222222.mp3', 'entry-4.mp3', 'entry-4-xyz.mp3'])
    assert.throws(() => updateContent(bundle, {kind: 'narration', supplemental: {'entry-4': file}}), /Invalid narration clip/);
  assert.throws(() => updateContent(bundle, {kind: 'narration', supplemental: {'entry-04': 'entry-04-222222222222.mp3'}}), /Not a feature clip/);
});
