import test from 'node:test';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import assert from 'node:assert/strict';
import { checkStory } from './check-stories.mjs';
import { loadStories } from './sources.mjs';

const worlds = new Set(['earth','space','nature','knights','immune']);
const scene = (i, words = 60) => ({
  id: 's-' + i, chapter: 'c', title: 'Scene ' + i, text: 'word '.repeat(words).trim(),
  image: { file: `media/stories/s-${i}.webp`, url: `https://example.org/${i}.jpg`, alt: 'a', credit: 'b, CC BY', source: 'https://example.org/p' }
});
const story = (scenes, range = [300, 420]) => ({
  schemaVersion: 1, id: 's', kind: 'story', title: 'T', subtitle: 'S', contentNote: 'N', relatedWorlds: ['immune'],
  durationRange: range, sources: [{ title: 'x', url: 'https://example.org' }], chapters: [{ id: 'c', title: 'C' }], scenes
});

test('every published story passes', () => {
  for (const s of loadStories()) assert.deepEqual(checkStory(s, worlds).errors, [], s.id);
});

test('a story far too short for its durationRange fails before narration', () => {
  const { errors } = checkStory(story([1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map(i => scene(i, 70))), worlds);
  assert.match(errors.join('\n'), /durationRange is 300-420s/);
});

test('unknown relatedWorlds fail and picture credits are optional', () => {
  const s = story(Array.from({ length: 16 }, (_, i) => scene(i + 1)));
  s.relatedWorlds = ['human-body'];
  delete s.scenes[0].image.credit;
  const { errors } = checkStory(s, worlds);
  assert.match(errors.join('\n'), /"human-body" is not a section/);
  assert.doesNotMatch(errors.join('\n'), /needs "credit:/);
});

test('a short story with a few pictures needs no durationRange and no minimum length', () => {
  const s = story([scene(1, 40), scene(2, 45), scene(3, 50)]);
  delete s.durationRange;
  assert.deepEqual(checkStory(s, worlds).errors, []);
  // a single picture is a card, not a story, but a one-scene story is still valid
  const one = story([scene(1, 40)]); delete one.durationRange;
  assert.deepEqual(checkStory(one, worlds).errors, []);
  // but an explainer (how something is made or works) always needs several pictures
  const lone = story([scene(1, 40)]); delete lone.durationRange; lone.kind = 'explainer';
  assert.match(checkStory(lone, worlds).errors.join('\n'), /explainer needs at least two pictures/);
});

test('a durationRange left out is worked out from the narration', async () => {
  const { readStory } = await import('./sources.mjs');
  const { listeningWindow } = await import('./picture-budget.mjs');
  const [min, max] = listeningWindow([{ text: 'word '.repeat(60).trim() }]);
  assert.ok(min < 23 && max > 23, JSON.stringify([min, max]));
});

test('one picture carries at most 65 words; more is a warning to split the scene, not an error', () => {
  const long = story([scene(1, 90), scene(2, 40)]); delete long.durationRange;
  const { errors, warnings } = checkStory(long, worlds);
  assert.deepEqual(errors, []);
  assert.match(warnings.join('\n'), /scene 1 .*90 words is more than one picture can carry \(65 words/);
});

test('a repeated picture and too few pictures for the runtime are errors', () => {
  const s = story(Array.from({ length: 10 }, (_, i) => scene(i + 1, 115)));
  s.scenes[6].image.url = s.scenes[1].image.url;
  const text = checkStory(s, worlds).errors.join('\n');
  assert.match(text, /scene 7 .*same picture as scene 2/);
  assert.match(text, /10 scenes for about \d+s is \d+s per picture\. Use at least 1[5-9] scenes/);
});

test('the review fingerprint changes when a picture or text changes, not otherwise', async () => {
  const { storyFingerprint } = await import('./story-review.mjs');
  const s = story(Array.from({ length: 16 }, (_, i) => scene(i + 1)));
  const before = storyFingerprint(s);
  assert.equal(storyFingerprint(structuredClone(s)), before);
  const swapped = structuredClone(s); swapped.scenes[0].image.url = 'https://example.org/other.jpg';
  assert.notEqual(storyFingerprint(swapped), before);
  const reworded = structuredClone(s); reworded.scenes[3].text += ' More.';
  assert.notEqual(storyFingerprint(reworded), before);
});

test('drafts are not loaded for the build', async () => {
  // Uses its own folder: the real one may hold no draft once every story is published.
  const dir = mkdtempSync(join(tmpdir(), 'drafts-'));
  try {
    const md = draft => `---\ntitle: T\ndraft: ${draft}\n---\n`;
    writeFileSync(join(dir, 'a-draft.md'), md(true));
    writeFileSync(join(dir, 'b-done.md'), md(false));
    const all = loadStories(dir, { drafts: true }), published = loadStories(dir);
    assert(all.some(s => s.draft));
    assert(published.length < all.length && published.every(s => !s.draft));
  } finally { rmSync(dir, { recursive: true, force: true }); }
});
