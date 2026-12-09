import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { applyDeltas, packDelta } from './narration-delta.mjs';

const git = (cwd, ...args) => execFileSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@t', ...args], { cwd, stdio: 'ignore' });
function checkout(narration = {}, stories = {}) {
  const root = mkdtempSync(join(tmpdir(), 'delta-'));
  mkdirSync(join(root, 'content'), { recursive: true });
  mkdirSync(join(root, 'dist/audio'), { recursive: true });
  writeFileSync(join(root, 'content/narration-lock.json'), JSON.stringify(narration));
  writeFileSync(join(root, 'content/stories-lock.json'), JSON.stringify(stories));
  for (const e of Object.values(narration)) writeFileSync(join(root, 'dist', e.file), 'old');
  git(root, 'init', '-q'); git(root, 'add', '-A'); git(root, 'commit', '-q', '-m', 'base');
  return root;
}
const card = (hash, name) => ({ scriptHash: hash, file: `audio/atlas-${name}-${hash.slice(0, 12)}.mp3` });
const record = (root, id, entry) => {
  const lock = JSON.parse(readFileSync(join(root, 'content/narration-lock.json'), 'utf8'));
  lock[id] = entry;
  writeFileSync(join(root, 'content/narration-lock.json'), JSON.stringify(lock));
  writeFileSync(join(root, 'dist', entry.file), 'audio:' + entry.scriptHash);
};

test('a new recording is saved and then reused by another checkout', () => {
  const a = checkout(), b = checkout(), out = mkdtempSync(join(tmpdir(), 'out-'));
  record(a, 'x', card('a'.repeat(64), 'x'));
  writeFileSync(join(a, 'dist/audio/unrelated.mp3'), 'not in a lock');
  assert.deepEqual(packDelta(a, out), { files: 1, narration: 1, stories: 0 });
  assert.equal(existsSync(join(out, 'dist/audio/unrelated.mp3')), false);
  const { applied } = applyDeltas(b, [out]);
  assert.equal(applied.narration, 1);
  assert.equal(JSON.parse(readFileSync(join(b, 'content/narration-lock.json'), 'utf8')).x.scriptHash, 'a'.repeat(64));
  assert.equal(readFileSync(join(b, 'dist/audio/atlas-x-aaaaaaaaaaaa.mp3'), 'utf8'), 'audio:' + 'a'.repeat(64));
});

test('a delta replaces an entry only when the checkout still holds the one it replaced', () => {
  const base = { x: card('1'.repeat(64), 'x'), y: card('2'.repeat(64), 'y') };
  const a = checkout(base), out = mkdtempSync(join(tmpdir(), 'out-'));
  record(a, 'x', card('3'.repeat(64), 'x'));
  record(a, 'y', card('4'.repeat(64), 'y'));
  packDelta(a, out);
  const b = checkout({ x: base.x, y: card('9'.repeat(64), 'y') });   // y was re-recorded elsewhere meanwhile
  const { applied, skipped } = applyDeltas(b, [out]);
  const lock = JSON.parse(readFileSync(join(b, 'content/narration-lock.json'), 'utf8'));
  assert.equal(lock.x.scriptHash, '3'.repeat(64));
  assert.equal(lock.y.scriptHash, '9'.repeat(64));
  assert.equal(applied.narration, 1);
  assert.equal(skipped.narration, 1);
});

test('stories keep their cues and unsafe or missing audio is ignored', () => {
  const a = checkout(), out = mkdtempSync(join(tmpdir(), 'out-'));
  const entry = { hash: 'b'.repeat(64), audio: 'audio/story-s-bbbbbbbbbbbb.mp3', duration: 10, cues: [{ start: 0, end: 10 }] };
  writeFileSync(join(a, 'content/stories-lock.json'), JSON.stringify({ s: entry }));
  writeFileSync(join(a, 'dist', entry.audio), 'story');
  packDelta(a, out);
  const delta = JSON.parse(readFileSync(join(out, 'delta.json'), 'utf8'));
  delta.narration.push({ id: 'bad', entry: { scriptHash: 'c', file: 'audio/../../etc.mp3' }, prev: null });
  writeFileSync(join(out, 'delta.json'), JSON.stringify(delta));
  const b = checkout();
  const { applied, skipped } = applyDeltas(b, [out]);
  assert.equal(applied.stories, 1);
  assert.equal(skipped.narration, 1);
  assert.deepEqual(JSON.parse(readFileSync(join(b, 'content/stories-lock.json'), 'utf8')).s.cues, [{ start: 0, end: 10 }]);
});
