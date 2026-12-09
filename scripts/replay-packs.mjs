#!/usr/bin/env node
// CI: apply content/packs/* to content/sections, repeating only packs that changed or failed.
//
//   node scripts/replay-packs.mjs fetch <work dir>    download + convert pictures (needs ffmpeg, no narrator)
//   node scripts/replay-packs.mjs import <work dir>   import the fetched packs (records narration)
//
// A pack is skipped when content/build-cache.json holds the key of its current bytes and importer
// scripts, and every one of its cards is already in content/sections with its picture. A pack whose
// pictures partly failed is not recorded, so the next build retries it. `fetch` runs before the
// narrator is set up, so a bad picture URL fails the build within seconds.
import { appendFileSync, existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { join, relative } from 'node:path';
import { packKey, readCache, root, writeCache } from './build-cache.mjs';
import { readPack } from './sources.mjs';

const [stage, work] = process.argv.slice(2);
if (!['fetch', 'import'].includes(stage) || !work) {
  console.error('Usage: node scripts/replay-packs.mjs fetch|import <work dir>');
  process.exit(2);
}
mkdirSync(work, { recursive: true });
const manifestFile = join(work, 'manifest.json');
const summary = text => process.env.GITHUB_STEP_SUMMARY && appendFileSync(process.env.GITHUB_STEP_SUMMARY, text);
const rel = file => relative(root, file);

// Same order as before: JSON packs, then Markdown packs.
function packFiles() {
  const dir = join(root, 'content', 'packs');
  if (!existsSync(dir)) return [];
  const names = readdirSync(dir).sort();
  return [...names.filter(n => n.endsWith('.json')), ...names.filter(n => n.endsWith('.md'))].map(n => join(dir, n));
}

function publishedCards() {
  const cards = new Map();
  const dir = join(root, 'content', 'sections');
  for (const name of existsSync(dir) ? readdirSync(dir).filter(n => n.endsWith('.json')) : []) {
    const section = JSON.parse(readFileSync(join(dir, name), 'utf8'));
    for (const shelf of section.shelves ?? []) for (const card of shelf.cards ?? []) cards.set(card.id, card);
  }
  return cards;
}

function alreadyApplied(pack, cards) {
  for (const section of pack.sections) for (const shelf of section.shelves) for (const card of shelf.cards) {
    const file = cards.get(card.id)?.image?.file;
    if (!file || !existsSync(join(root, 'dist', file))) return false;
  }
  return true;
}

function run(command, args) {
  const result = spawnSync(command, args, { cwd: root, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
  return { ok: result.status === 0, output: (result.stdout ?? '') + (result.stderr ?? '') };
}

if (stage === 'fetch') {
  const cache = readCache();
  const cards = publishedCards();
  const pending = [];
  let reused = 0;
  for (const file of packFiles()) {
    const key = packKey(file);
    const { pack } = readPack(file);
    if (cache.packs[rel(file)] === key && alreadyApplied(pack, cards)) { reused++; continue; }
    const n = String(pending.length).padStart(2, '0');
    const json = join(work, n + '.json'), zip = join(work, n + '.zip');
    writeFileSync(json, JSON.stringify(pack));
    const result = run('python3', ['scripts/materialize-pack.py', json, zip, '--allow-repo-images']);
    process.stdout.write(`\n### ${rel(file)}\n${result.output}`);
    summary(`\n### \`${rel(file)}\`\n\n\`\`\`text\n${result.output}\`\`\`\n`);
    if (!result.ok) process.exit(1);
    const [, retained, submitted, warnings] = result.output.match(/retained (\d+) of (\d+) cards\. (\d+) image warning/) ?? [];
    const complete = retained === submitted && warnings === '0';
    // A delivered pack with a missing picture can never pass the roadmap check, which used to run after
    // ten minutes of narration. Stop here, in seconds, and say which pictures failed.
    if (!complete) {
      const skipped = result.output.split('\n').filter(line => /: skipped\./.test(line));
      const message = `${rel(file)}: ${skipped.length || warnings} picture(s) could not be fetched, so the pack is incomplete.\n${skipped.join('\n')}\nReplace the failing pictures (a source that blocks CI, such as artic.edu, never works here) and push again.`;
      console.error('\n' + message);
      summary(`\n**${message.replace(/\n/g, '  \n')}**\n`);
      process.exit(1);
    }
    pending.push({ file: rel(file), key, zip, complete });
  }
  writeFileSync(manifestFile, JSON.stringify(pending, null, 2));
  const line = `Packs: ${pending.length} to import, ${reused} unchanged and reused.`;
  console.log('\n' + line);
  summary(`\n**${line}**\n`);
} else {
  const pending = existsSync(manifestFile) ? JSON.parse(readFileSync(manifestFile, 'utf8')) : [];
  const cache = readCache();
  const present = new Set(packFiles().map(rel));
  for (const file of Object.keys(cache.packs)) if (!present.has(file)) delete cache.packs[file];
  for (const { file, key, zip, complete } of pending) {
    const result = run('python3', ['scripts/import-content-pack.py', zip, '--allow-legacy-provenance']);
    process.stdout.write(`\n### ${file}\n${result.output}`);
    if (!result.ok) { writeCache(cache); process.exit(1); }
    if (complete) cache.packs[file] = key;
    else { delete cache.packs[file]; console.log(`${file}: some pictures failed; it will be retried next build.`); }
  }
  writeCache(cache);
  console.log(`\nImported ${pending.length} pack(s).`);
}
