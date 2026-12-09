import assert from 'node:assert/strict';
import test from 'node:test';
import { validProvenance } from '../worker/index.mjs';
import { expandPack, formatJson, parsePackMarkdown, parseStoryMarkdown, slugify } from './sources.mjs';

test('slugify makes stable card IDs from titles', () => {
  assert.equal(slugify("River's Green Robot"), 'rivers-green-robot');
  assert.equal(slugify('Snaps & Sprays'), 'snaps-and-sprays');
  assert.equal(slugify('Café  au lait!'), 'cafe-au-lait');
});

test('formatJson round-trips and keeps short values inline', () => {
  const value = { id: 'x', topics: ['A', 'B'], nested: { list: Array.from({ length: 30 }, (_, i) => 'item number ' + i) } };
  assert.deepEqual(JSON.parse(formatJson(value)), value);
  assert.match(formatJson(value), /"topics": \["A","B"\]/);
});

test('Markdown packs expand to version-1 packs', () => {
  const { pack, problems, derivedIds } = expandPack(parsePackMarkdown(`---
hub: made | How Things Are Made
credit: Default credit, CC0
---
<!-- a comment -->
# made-sweets
title: Sweet Treats
parent: made
featured: chocolate

Sweet things and how they are made.

## Bean to bar
source: https://example.org/shelf

### Chocolate
description: From beans.
image: https://commons.wikimedia.org/wiki/File:Cacao.jpg
alt: Cacao pods

First paragraph
wraps here.

Second paragraph.
`));
  assert.deepEqual(problems, []);
  assert.deepEqual(pack, {
    version: 1,
    hubs: [{ id: 'made', title: 'How Things Are Made' }],
    sections: [{
      id: 'made-sweets', title: 'Sweet Treats', parent: 'made', featured: ['made-sweets-chocolate'],
      intro: 'Sweet things and how they are made.',
      shelves: [{ title: 'Bean to bar', cards: [{
        id: 'made-sweets-chocolate', title: 'Chocolate', description: 'From beans.', source: 'https://example.org/shelf',
        narration: 'First paragraph wraps here. Second paragraph.',
        image: { download: 'https://commons.wikimedia.org/wiki/File:Cacao.jpg', alt: 'Cacao pods', credit: 'Default credit, CC0' }
      }] }]
    }]
  });
  assert.deepEqual([...derivedIds], ['made-sweets-chocolate']);
  assert.throws(() => parsePackMarkdown('## Shelf\n\n### Card\n'), /needs a section/);
});

// Write a JSON story as Markdown, the way an author would, and read it back.
function storyMarkdown(story) {
  const lines = ['---', `title: ${story.title}`, `kind: ${story.kind}`, `subtitle: ${story.subtitle}`, `contentNote: ${story.contentNote}`,
    `relatedWorlds: ${story.relatedWorlds.join(', ')}`, `relatedTerms: ${(story.relatedTerms ?? []).join(', ')}`,
    `durationRange: ${story.durationRange.join('-')}`, ...(story.ageRange ? [`ageRange: ${story.ageRange.join('-')}`] : []), 'sources:', ...story.sources.map(s => `- ${s.title} | ${s.url}`), '---'];
  for (const chapter of story.chapters) {
    lines.push('', `## ${chapter.title}`, `id: ${chapter.id}`);
    for (const scene of story.scenes.filter(s => s.chapter === chapter.id)) {
      const i = scene.image;
      lines.push('', `### ${scene.title}`, `id: ${scene.id}`, `file: ${i.file}`, ...(i.url ? [`image: ${i.url}`] : []),
        ...(i.localSource ? [`local: ${i.localSource}`] : []), ...(i.licenseUrl ? [`license-url: ${i.licenseUrl}`] : []),
        ...(scene.factualSource ? [`fact-source: ${scene.factualSource}`] : []), `alt: ${i.alt}`, `credit: ${i.credit}`, `source: ${i.source}`, '', scene.text);
    }
  }
  return lines.join('\n') + '\n';
}

test('Markdown stories expand to the same story as JSON', () => {
  const id = 'water-cycle';
  const story = parseStoryMarkdown(`---
title: Water Cycle
kind: explainer
subtitle: A drop takes a trip
relatedWorlds: earth
durationRange: 300-420
sources:
- Water cycle | https://example.org/water
---

## Evaporation

### Warm sun
image: https://example.org/sun.jpg
source: https://example.org/sun
credit: Example photographer
alt: A sunny lake

The lake warms in the sun.
`, id);
  assert.deepEqual(parseStoryMarkdown(storyMarkdown(story), id), story);
});

test('Markdown story defaults: scene ids, image files and chapter ids', () => {
  const story = parseStoryMarkdown(`---
title: A Drop's Journey
durationRange: 300-420
relatedWorlds: earth
credit: NASA, public domain
sources:
- Water cycle | https://example.org/water
---

## Up into the sky

### Warm sun
image: https://example.org/sun.jpg
alt: The sun over the sea

The sun warms the sea.
`, 'water-drops-journey');
  assert.equal(story.chapters[0].id, 'up-into-the-sky');
  assert.deepEqual(story.scenes[0], {
    id: 'water-drops-journey-01', chapter: 'up-into-the-sky', title: 'Warm sun', text: 'The sun warms the sea.',
    image: { file: 'media/stories/water-drops-journey-01.webp', alt: 'The sun over the sea', credit: 'NASA, public domain', source: 'https://example.org/sun.jpg', url: 'https://example.org/sun.jpg' }
  });
  assert.deepEqual(story.durationRange, [300, 420]);
});

test('Markdown story: "- item" lists and copied "Chapter:" labels', () => {
  const story = parseStoryMarkdown(`---
title: T
relatedWorlds:
  - immune
  - science-space
---
## Chapter: The start

### Scene 1: First
image: https://example.org/a.jpg
alt: A

Text.
`, 't');
  assert.deepEqual(story.relatedWorlds, ['immune', 'science-space']);
  assert.equal(story.chapters[0].title, 'The start');
  assert.equal(story.chapters[0].id, 'the-start');
  assert.equal(story.scenes[0].title, 'First');
});


test('Markdown pack and story authorship survive parsing and card overrides', () => {
  const stamp = '2026-12-07T18:00:00Z';
  const front = `---\nmodel: gpt-6.2-sol\ngenerated-at: ${stamp}\n`;
  const {pack} = expandPack(parsePackMarkdown(front +
    '---\n# animals\n## Pond\n### Axolotl\nmodel: GPT-5.4 Thinking\ngenerated-at: 2026-12-07T17:00:00.123Z'));
  assert.deepEqual(pack.provenance, {model: 'gpt-6.2-sol', generatedAt: stamp});
  assert.deepEqual(pack.sections[0].shelves[0].cards[0].provenance,
    {model: 'GPT-5.4 Thinking', generatedAt: '2026-12-07T17:00:00.123Z'});
  const story = parseStoryMarkdown(front + 'title: Tadpoles\n---', 'tadpoles');
  assert.deepEqual(story.provenance, pack.provenance);
  assert(validProvenance(story.provenance));
  assert(!validProvenance({...story.provenance, generatedAt: '2026-02-30T18:00:00Z'}));
  assert(!validProvenance({...story.provenance, model: 'Unknown'}));
  assert(!validProvenance({model: 'gpt-6.2-sol'}));
});

test('Markdown pack: local: is the same as file:', () => {
  const pack = parsePackMarkdown('# s\n\n## Shelf\n\n### Card\nlocal: dist/media/star-lab/sun.webp\nalt: The Sun\n\nText.\n');
  assert.equal(pack.sections[0].shelves[0].cards[0].image.file, 'media/star-lab/sun.webp');
});

test('pictures without a credit are marked to confirm, with their URL as the source', () => {
  const story = parseStoryMarkdown('---\ntitle: T\n---\n## A\n\n### B\nimage: https://example.org/a.jpg\nalt: A\n\nText.\n', 't');
  assert.equal(story.scenes[0].image.credit, 'Credit to be confirmed');
  assert.equal(story.scenes[0].image.source, 'https://example.org/a.jpg');
  const { pack } = expandPack(parsePackMarkdown('# s\n\n## Shelf\n\n### Card\nimage: https://example.org/b.jpg\nalt: B\n\nText.\n'));
  assert.deepEqual(pack.sections[0].shelves[0].cards[0].image,
    { download: 'https://example.org/b.jpg', alt: 'B', credit: 'Credit to be confirmed', source: 'https://example.org/b.jpg' });
});
