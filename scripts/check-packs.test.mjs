import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, before, test } from 'node:test';
import { checkAll } from './check-packs.mjs';

let root;
const words = n => Array.from({ length: n }, (_, i) => 'word' + i).join(' ');
const write = (rel, data) => {
  const file = join(root, rel);
  mkdirSync(join(file, '..'), { recursive: true });
  writeFileSync(file, typeof data === 'string' || Buffer.isBuffer(data) ? data : JSON.stringify(data));
  return file;
};
const commons = 'https://commons.wikimedia.org/wiki/File:Pond_frog.jpg';
const image = (extra = {}) => ({ download: commons, source: commons, alt: 'A frog', credit: 'Jane Doe, CC BY-SA 4.0', ...extra });
const card = (id, extra = {}) => ({ id, title: id, description: 'A thing.', narration: words(60), source: 'https://example.org/x', image: image(), ...extra });
const pack = (cards, section = {}) => ({ version: 1, sections: [{ id: 'pond-explorers', shelves: [{ title: 'Shelf', cards }], ...section }] });
const run = (name, data) => {
  const file = write('content/packs/' + name + '.json', data);
  return checkAll([file], root)[0];
};
const has = (list, text) => list.some(x => (x.where + ': ' + x.message).includes(text));

before(() => {
  root = mkdtempSync(join(tmpdir(), 'check-packs-'));
  write('content/taxonomy.json', { rootOrder: ['nature'], hubs: [], children: { nature: ['pond-explorers'] } });
  write('content/sections/pond-explorers.json', { id: 'pond-explorers', title: 'Pond', shelves: [{ title: 'Old', cards: [{ id: 'pond-old' }] }] });
  write('content/sections/forest.json', { id: 'forest', title: 'Forest', shelves: [{ title: 'Old', cards: [{ id: 'forest-oak' }] }] });
  write('dist/media/pond/frog.webp', Buffer.concat([Buffer.from('RIFF'), Buffer.alloc(4), Buffer.from('WEBPVP8 '), Buffer.alloc(40)]));
  write('dist/media/pond/bad.webp', 'not a webp at all');
  write('roadmap/tranches/t1.json', { id: 't1', sectionId: 'pond-explorers', parent: 'nature', packPath: 'content/packs/planned.json', status: 'planned', topics: [{ cardId: 'pond-a', title: 'A' }, 'B'] });
});
after(() => rmSync(root, { recursive: true, force: true }));

test('a valid pack passes without errors or warnings', () => {
  const r = run('valid', pack([card('pond-a'), card('pond-c', { image: image({ download: undefined, file: 'media/pond/frog.webp' }) })]));
  assert.deepEqual(r.errors, []);
  assert.deepEqual(r.warnings, []);
});

test('invalid JSON and wrong version are errors', () => {
  assert.ok(has(run('broken', '{ nope').errors, 'Not valid JSON'));
  assert.ok(has(run('v2', { version: 2, sections: [] }).errors, 'version'));
});

test('unknown fields and missing new-card fields are reported per card', () => {
  const r = run('fields', pack([card('pond-a', { legacyJournalKey: 'x', narration: undefined })], { colour: 'red' }));
  assert.ok(has(r.errors, 'Unknown card field "legacyJournalKey"'));
  assert.ok(has(r.errors, 'card pond-a: New card is missing "narration"'));
  assert.ok(has(r.errors, 'Unknown section field "colour"'));
});

test('duplicate ids and collisions with other sections are errors; revisions are fine', () => {
  const r = run('dups', pack([card('pond-a'), card('pond-a'), card('forest-oak'), { id: 'pond-old', narration: words(70) }]));
  assert.ok(has(r.errors, 'card pond-a: Duplicate card id'));
  assert.ok(has(r.errors, 'card forest-oak: ID already belongs to a different card in section "forest"'));
  assert.ok(!has(r.errors, 'pond-old'));
});

test('collision between two packs in different sections is an error', () => {
  run('other', { version: 1, sections: [{ id: 'forest', shelves: [{ title: 'S', cards: [card('shared-id')] }] }] });
  const r = run('mine', pack([card('shared-id')]));
  assert.ok(has(r.errors, 'also used in section "forest"'));
});

test('unknown destination section needs a title and a known parent', () => {
  const r = run('newsec', { version: 1, sections: [{ id: 'brand-new', parent: 'nowhere', shelves: [{ title: 'S', cards: [card('bn-a')] }] }] });
  assert.ok(has(r.errors, 'Unknown section'));
  assert.ok(has(r.errors, 'Parent "nowhere"'));
  const ok = run('newsec2', { version: 1, sections: [{ id: 'brand-new', title: 'New', parent: 'nature', shelves: [{ title: 'S', cards: [card('bn-a')] }] }] });
  assert.deepEqual(ok.errors, []);
});

test('narration length: empty is an error; one picture holds about 25 seconds (65 words), so more is a warning', () => {
  const r = run('narr', pack([card('pond-a', { narration: ' ' }), card('pond-b', { narration: words(5) }), card('pond-c', { narration: words(90) }), card('pond-d', { narration: words(40) })]));
  assert.ok(has(r.errors, 'card pond-a: "narration" is empty'));
  assert.ok(has(r.warnings, 'card pond-b: Narration is 5 words'));
  assert.ok(has(r.warnings, 'card pond-c: Narration is 90 words'));
  assert.ok(!r.warnings.some(w => w.where === 'card pond-d' && /Narration/.test(w.message)), 'a 40-word card is fine');
});

test('image rules: source, license, local files, duplicates', () => {
  const r = run('images', pack([
    card('pond-a', { image: image({ download: 'https://images.example.org/a.jpg' }) }),
    card('pond-b', { image: image({ download: 'https://www.nps.gov/chat/learn/frog.htm' }) }),
    card('pond-c', { image: image({ download: undefined, file: 'media/pond/missing.webp' }) }),
    card('pond-d', { image: image({ download: undefined, file: 'media/pond/bad.webp' }) }),
    card('pond-e', { image: image({ credit: '' }) }),
    card('pond-f', { image: image({ credit: 'Jane Doe, all rights reserved' }) }),
    card('pond-g', { image: image({ file: 'media/pond/frog.webp' }) }),
    card('pond-h'), card('pond-i')
  ]));
  assert.ok(!has(r.errors, 'card pond-a image: "download" host'), 'any https image host is accepted');
  assert.ok(has(r.errors, 'card pond-b image: "download" looks like a web page'));
  assert.ok(has(r.errors, 'card pond-c image: image.file media/pond/missing.webp does not exist'));
  assert.ok(has(r.errors, 'card pond-d image: dist/media/pond/bad.webp is not a WebP'));
  assert.ok(has(r.errors, 'card pond-e image: "credit" is required'));
  assert.ok(has(r.errors, 'card pond-g image: Provide exactly one'));
  assert.ok(has(r.warnings, 'card pond-f image: Credit'));
  assert.ok(has(r.warnings, 'card pond-i image: Same image is already used by card'));
});

test('plan consistency warns for missing and unplanned cards', () => {
  const r = run('planned', pack([card('pond-a'), card('pond-z')]));
  assert.deepEqual(r.errors, []);
  assert.ok(has(r.warnings, 'missing from this pack: pond-explorers-b'));
  assert.ok(has(r.warnings, 'not in the plan entry t1: pond-z'));
});

test('pictures may omit source and credit: Commons is read later, others are marked to confirm', () => {
  const r = run('autocredit', pack([
    card('pond-a', { image: { download: commons, alt: 'A frog' } }),
    card('pond-b', { image: { download: 'https://www.nps.gov/frog.jpg', alt: 'A frog' } })
  ]));
  assert.ok(!has(r.errors, 'card pond-a'));
  assert.ok(!has(r.errors, 'card pond-b'));
  assert.ok(!has(r.warnings, 'card pond-b'));
});

test('JSON defaults, derived card ids and short featured ids expand', () => {
  const r = run('defaults', {
    version: 1, defaults: { source: 'https://example.org/x' },
    sections: [{ id: 'pond-explorers', featured: ['green-frog'], shelves: [{ title: 'S', cards: [
      { title: 'Green Frog', description: 'A frog.', narration: words(70), image: { download: commons, alt: 'A frog' } }
    ] }] }]
  });
  assert.deepEqual(r.errors, []);
  const s = run('bad-defaults', { version: 1, defaults: { colour: 'red' }, sections: [{ id: 'pond-explorers', shelves: [{ title: 'S', cards: [card('pond-a')] }] }] });
  assert.ok(has(s.errors, 'Unknown defaults field "colour"'));
});

test('Markdown packs are checked like JSON packs', () => {
  const md = `---
hub: made-things | How Things Are Made
---
# made-sweets
title: Sweet Treats
parent: made-things
source: https://example.org/sweets

## From bean to bar

### Chocolate
description: Chocolate starts as cacao beans.
image: ${commons}
alt: Cacao pods on a tree

${words(40)}
${words(30)}

### Ice cream
id: made-sweets-ice-cream
description: Freezing a sweet mix while stirring.
image: https://images.example.org/ice.jpg
alt: A cone
credit: Jane Doe, CC BY 4.0
image-source: https://example.org/ice

${words(70)}
`;
  const file = write('content/packs/sweets.md', md);
  const [r] = checkAll([file], root);
  assert.ok(!has(r.errors, 'made-sweets-chocolate'), JSON.stringify(r.errors));
  assert.ok(!has(r.errors, 'card made-sweets-ice-cream image: "download" host'), 'any https image host is accepted');
  assert.ok(!has(r.errors, 'Parent "made-things"'));
  const bad = write('content/packs/bad.md', '# pond-explorers\ncolour: red\n\n## S\n\n### X\n\nText\n');
  assert.ok(has(checkAll([bad], root)[0].errors, 'unknown field "colour"'));
});

test('a declared hub needs a section that uses it', () => {
  const r = run('hub', { version: 1, hubs: [{ id: 'lonely-hub', title: 'Lonely' }], sections: [{ id: 'brand-new-2', title: 'New', parent: 'nature', shelves: [{ title: 'S', cards: [card('bn2-a')] }] }] });
  assert.ok(has(r.errors, 'needs at least one section'));
});
