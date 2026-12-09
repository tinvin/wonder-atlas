#!/usr/bin/env node
// Move recorded narration between builds, so it is synthesized once.
//
//   node scripts/narration-delta.mjs pack <dir>          save what this checkout recorded (audio + lock entries)
//   node scripts/narration-delta.mjs apply <dir>...      take saved recordings into this checkout
//
// Audio files are content-addressed (their names carry the script hash), so a file can be shared freely.
// Lock entries are applied compare-and-swap: an entry from a delta replaces the checkout's only when the
// checkout has none, its audio file is missing, or it still holds the entry the delta replaced. A delta
// can therefore never overwrite a newer valid recording; at worst the clip is recorded again.
import { copyFileSync, existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const LOCKS = {
  narration: { path: 'content/narration-lock.json', audio: entry => entry.file, hash: entry => entry.scriptHash, sorted: true },
  stories: { path: 'content/stories-lock.json', audio: entry => entry.audio, hash: entry => entry.hash, sorted: false },
};
const SAFE_AUDIO = /^audio\/[a-z0-9][a-z0-9.-]*\.mp3$/;
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const readJson = (file, fallback = {}) => existsSync(file) ? JSON.parse(readFileSync(file, 'utf8')) : fallback;

function committedLock(root, path) {
  try {
    return JSON.parse(execFileSync('git', ['show', 'HEAD:' + path], { cwd: root, encoding: 'utf8', maxBuffer: 256 * 1024 * 1024, stdio: ['ignore', 'pipe', 'ignore'] }));
  } catch { return {}; }
}

function writeLock(root, kind, lock) {
  const { path, sorted } = LOCKS[kind];
  const entries = Object.entries(lock);
  if (sorted) entries.sort(([a], [b]) => a.localeCompare(b));
  writeFileSync(join(root, path), JSON.stringify(Object.fromEntries(entries), null, 2) + '\n');
}

export function packDelta(root, out) {
  const delta = { version: 1, narration: [], stories: [] };
  let files = 0;
  for (const [kind, spec] of Object.entries(LOCKS)) {
    const current = readJson(join(root, spec.path)), committed = committedLock(root, spec.path);
    for (const [id, entry] of Object.entries(current)) {
      if (same(entry, committed[id])) continue;
      const audio = spec.audio(entry);
      if (!SAFE_AUDIO.test(audio ?? '') || !existsSync(join(root, 'dist', audio))) continue;
      mkdirSync(dirname(join(out, 'dist', audio)), { recursive: true });
      copyFileSync(join(root, 'dist', audio), join(out, 'dist', audio));
      delta[kind].push({ id, entry, prev: committed[id] ? spec.hash(committed[id]) ?? null : null });
      files++;
    }
  }
  mkdirSync(out, { recursive: true });
  writeFileSync(join(out, 'delta.json'), JSON.stringify(delta));
  return { files, narration: delta.narration.length, stories: delta.stories.length };
}

export function applyDeltas(root, dirs) {
  const locks = Object.fromEntries(Object.entries(LOCKS).map(([kind, spec]) => [kind, readJson(join(root, spec.path))]));
  const applied = { narration: 0, stories: 0 }, skipped = { narration: 0, stories: 0 };
  for (const dir of dirs) {
    const file = join(dir, 'delta.json');
    if (!existsSync(file)) continue;
    const delta = readJson(file);
    for (const [kind, spec] of Object.entries(LOCKS)) {
      for (const { id, entry, prev } of delta[kind] ?? []) {
        const audio = entry && spec.audio(entry), source = join(dir, 'dist', audio ?? '');
        if (typeof id !== 'string' || !SAFE_AUDIO.test(audio ?? '') || !existsSync(source)) { skipped[kind]++; continue; }
        const current = locks[kind][id];
        const usable = current && existsSync(join(root, 'dist', spec.audio(current)));
        if (usable && same(current, entry)) continue;
        if (usable && spec.hash(current) !== prev) { skipped[kind]++; continue; }
        const target = join(root, 'dist', audio);
        if (!existsSync(target)) { mkdirSync(dirname(target), { recursive: true }); copyFileSync(source, target); }
        locks[kind][id] = entry;
        applied[kind]++;
      }
    }
  }
  for (const kind of Object.keys(LOCKS)) if (applied[kind]) writeLock(root, kind, locks[kind]);
  return { applied, skipped };
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const [command, ...rest] = process.argv.slice(2);
  const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
  if (command === 'pack' && rest.length === 1) {
    const r = packDelta(root, resolve(rest[0]));
    console.log(`Saved ${r.narration} card and ${r.stories} story recording(s) (${r.files} audio files) for reuse.`);
  } else if (command === 'apply' && rest.length) {
    // Each argument is a delta folder, or a folder of delta folders.
    const dirs = rest.flatMap(d => existsSync(join(d, 'delta.json')) ? [resolve(d)] :
      existsSync(d) ? readdirSync(d, { withFileTypes: true }).filter(e => e.isDirectory()).map(e => resolve(d, e.name)) : []);
    const { applied, skipped } = applyDeltas(root, dirs);
    console.log(`Reused ${applied.narration} card and ${applied.stories} story recording(s) from ${dirs.length} earlier build(s); ${skipped.narration + skipped.stories} not applicable.`);
  } else {
    console.error('Usage: node scripts/narration-delta.mjs pack <dir> | apply <dir>...');
    process.exit(2);
  }
}
