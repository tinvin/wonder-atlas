import assert from 'node:assert/strict';
import {mkdirSync, mkdtempSync, writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import test from 'node:test';
import {taxonomySource} from './export-authoring-tree.mjs';
import {legacyNarration} from './supplemental-narration.mjs';
import {compileTaxonomy} from './taxonomy.mjs';

const live = {
  roots: ['nature', 'earth-nature', 'sky-watch'],
  hubs: [{id: 'earth-nature', title: 'Earth', cover: 'earth'}],
  parents: {nature: null, 'earth-nature': null, 'sky-watch': null, earth: 'earth-nature', frogs: 'nature', 'skywatch-birds': 'sky-watch'},
  children: {'earth-nature': ['earth'], nature: ['frogs'], 'sky-watch': ['skywatch-birds']},
  titles: {}, shelves: {}, aliases: {},
};
const sections = [{id: 'nature', parent: null}, {id: 'frogs', parent: 'nature'}, {id: 'skywatch-birds', parent: 'sky-watch'}];

test('the exported taxonomy lists live legacy routes and compiles', () => {
  const source = taxonomySource(live, sections);
  assert.deepEqual(source.legacy, ['earth', 'sky-watch']);
  const {legacy, rootOrder, ...rest} = source;
  const compiled = compileTaxonomy({...rest, rootOrder, legacy: new Set(legacy)}, sections);
  assert.deepEqual(compiled.roots, ['nature', 'earth-nature', 'sky-watch']);
});

test('legacy narration reads the inline catalog or the split core data', () => {
  const catalog = "const catalog = [{item:entry('Elm','x','A sage.','Fact.')}];\n";
  const helper = "const entry = (name,icon,description,fact) => ({name,description,fact});\n";
  const dist = mkdtempSync(join(tmpdir(), 'legacy-'));
  const files = ['images.js', 'expansion-photos.js', 'expansion.js', 'astro-data.js', 'atlas-volume2.js', 'atlas-volume2-art.js', 'immune-data.js', 'immune-art.js', 'astro-photos.js'];
  for (const file of files) writeFileSync(join(dist, file), '');
  const track = "catalog[0].item.track = 0;\n";
  const old = join(dist, 'old'), split = join(dist, 'split');
  for (const [folder, html, core] of [
    [old, `<script>\n${helper}${catalog}${track}const managedWorlds = [];</script>`, null],
    [split, `<script src="/core-data.js"></script>\n<script>\nconst get = id => document.getElementById(id);\n${catalog}${track}const managedWorlds = [];</script>`, helper],
  ]) {
    mkdirSync(folder);
    for (const file of files) writeFileSync(join(folder, file), '');
    writeFileSync(join(folder, 'index.html'), html);
    if (core) writeFileSync(join(folder, 'core-data.js'), core);
  }
  assert.deepEqual(legacyNarration(split), legacyNarration(old));
  assert.deepEqual(Object.keys(legacyNarration(split)), ['entry-0']);
});
