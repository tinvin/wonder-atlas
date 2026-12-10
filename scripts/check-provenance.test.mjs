import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { checkProvenance } from './check-provenance.mjs';

const tree = () => mkdtempSync(join(tmpdir(), 'provenance-'));

test('a code-only checkout has nothing to check', () => {
  const dir = tree();
  try {
    assert.deepEqual(checkProvenance(dir), []);
  } finally { rmSync(dir, {recursive: true, force: true}); }
});

test('section cards without provenance are reported unless grandfathered', () => {
  const dir = tree();
  try {
    mkdirSync(join(dir, 'content/sections'), {recursive: true});
    const card = {id: 'teapot-spout', title: 'Teapot spout'};
    const good = {id: 'kettle-lid', title: 'Kettle lid', provenance: {model: 'example-model-1', generatedAt: '2026-01-02T03:04:05Z'}};
    writeFileSync(join(dir, 'content/sections/kitchen.json'), JSON.stringify({shelves: [{cards: [card, good]}]}));
    assert.deepEqual(checkProvenance(dir), ['teapot-spout needs provenance with a specific model and UTC generatedAt timestamp.']);
  } finally { rmSync(dir, {recursive: true, force: true}); }
});
