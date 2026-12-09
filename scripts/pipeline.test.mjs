// Offline tests for the cost-saving pipeline pieces: usage accounting, the build cache key,
// picture URL extraction and the task card. Run with npm test.
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { spawnSync } from 'node:child_process';
import { costOf, parseTranscript } from './usage.mjs';
import { packKey } from './build-cache.mjs';
import { pictureUrls } from './check-images-online.mjs';

const temp = () => mkdtempSync(join(tmpdir(), 'atlas-pipeline-'));

test('a transcript counts each API response once and prices it by model', () => {
  const dir = temp();
  try {
    const usage = { input_tokens: 1000, output_tokens: 2000, cache_read_input_tokens: 10000, cache_creation_input_tokens: 4000,
      cache_creation: { ephemeral_1h_input_tokens: 1000, ephemeral_5m_input_tokens: 3000 } };
    const response = id => ({ type: 'assistant', timestamp: '2026-12-07T10:00:00Z', message: { id, model: 'claude-haiku-5-5', usage,
      content: [{ type: 'tool_use', id: 't' + id, name: 'Bash', input: {} }] } });
    const lines = [
      { type: 'user', timestamp: '2026-12-07T10:00:00Z', message: { role: 'user', content: 'next story' } },
      response('a'), response('a'), response('b'),
      { type: 'user', timestamp: '2026-12-07T10:06:00Z', message: { role: 'user', content: [{ type: 'tool_result', is_error: true }] } }
    ];
    const file = join(dir, 'run.jsonl');
    writeFileSync(file, lines.map(l => JSON.stringify(l)).join('\n') + '\n');
    const run = parseTranscript(file);
    const m = run.models['claude-haiku-5-5'];
    assert.equal(m.responses, 2);
    assert.deepEqual([m.input, m.output, m.cacheRead, m.cacheWrite5m, m.cacheWrite1h], [2000, 4000, 20000, 6000, 2000]);
    assert.equal(run.task, 'next story');
    assert.equal(run.tools, 3);
    assert.equal(run.toolErrors, 1);
    assert.equal(run.minutes, 6);
    // Haiku 5.5: $0.10 in, $0.50 out, $0.01 cache read, writes 1.25x (5 min) and 2x (1 hour) input.
    const expected = (2000 * 0.1 + 4000 * 0.5 + 20000 * 0.01 + 6000 * 0.1 * 1.25 + 2000 * 0.1 * 2) / 1e6;
    assert.equal(run.cost, Math.round(expected * 10000) / 10000);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test('unknown model families cost nothing rather than guessing', () => {
  assert.equal(costOf({ 'some-other-model': { input: 1e6, output: 1e6, cacheRead: 0, cacheWrite5m: 0, cacheWrite1h: 0 } }), 0);
  assert.equal(costOf({ 'claude-sonnet-5-5': { input: 1e6, output: 0, cacheRead: 0, cacheWrite5m: 0, cacheWrite1h: 0 } }), 2);
});

test('a pack is replayed only when its bytes change', () => {
  const dir = temp();
  try {
    const file = join(dir, 'pack.md');
    writeFileSync(file, 'one');
    const first = packKey(file);
    assert.equal(packKey(file), first);
    writeFileSync(file, 'two');
    assert.notEqual(packKey(file), first);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test('only downloaded pictures are checked online', () => {
  const dir = temp();
  try {
    const file = join(dir, 'pack.md');
    writeFileSync(file, `---
model: claude-haiku-5-5
generated-at: 2026-12-07T17:30:00Z
---
# test-section
title: Test
parent: nature
intro: Test cards.

## Shelf

### Remote
description: d
source: https://example.com/fact
image: https://example.com/a.jpg
credit: A, CC BY
image-source: https://example.com/a
alt: a

Words.

### Local
description: d
source: https://example.com/fact
local: media/nature/beaver.webp
alt: b

Words.
`);
    assert.deepEqual(pictureUrls(file).map(p => p.url), ['https://example.com/a.jpg']);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});
