// Require recorded authorship on new and revised catalog content.
// Usage: node scripts/check-provenance.mjs [--root <tree>]
import { createHash } from 'node:crypto';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { validProvenance } from '../worker/index.mjs';
import { listPackFiles, readPack, readStory, storyFiles } from './sources.mjs';

const root = fileURLToPath(new URL('..', import.meta.url));
const readJson = file => JSON.parse(readFileSync(file, 'utf8'));
const digest = value => createHash('sha256').update(value).digest('hex');

function ordered(value) {
  if (Array.isArray(value)) return value.map(ordered);
  if (!value || typeof value !== 'object') return value;
  return Object.fromEntries(Object.keys(value).sort().map(key => [key, ordered(value[key])]));
}

function cardFingerprint(card) {
  const {image, ...fields} = card;
  const picture = image && {...image};
  // The image importer assigns a local filename after downloading the credited picture.
  if (picture) delete picture.file;
  return digest(JSON.stringify(ordered({...fields, image: picture})));
}

export function checkProvenance(directory = root) {
  // A code-only checkout has no content tree: there is nothing to check, and no legacy list either.
  const legacyFile = join(directory, 'content/legacy-provenance.json');
  const legacy = existsSync(legacyFile) ? readJson(legacyFile) : {cards: [], sources: {}};
  const legacyCards = new Set(legacy.cards);
  const errors = [];
  const check = (label, value, grandfathered = false) => {
    if (value === undefined && grandfathered) return;
    if (!validProvenance(value)) {
      errors.push(label + ' needs provenance with a specific model and UTC generatedAt timestamp.');
    }
  };
  const pathLabel = file => relative(directory, file);
  const oldSource = file => legacy.sources[pathLabel(file)] === digest(readFileSync(file));

  for (const file of listPackFiles(directory)) {
    const pack = readPack(file).pack;
    check(pathLabel(file), pack?.provenance, oldSource(file));
    for (const section of pack?.sections ?? []) {
      for (const shelf of section.shelves ?? []) {
        for (const card of shelf.cards ?? []) {
          if (card.provenance !== undefined) check(pathLabel(file) + ' / ' + card.id, card.provenance);
        }
      }
    }
  }
  for (const file of storyFiles(join(directory, 'content/stories'))) {
    const story = readStory(file);
    if (story.draft) continue; // checked when it is published
    check(pathLabel(file), story.provenance, oldSource(file));
  }
  const sections = join(directory, 'content/sections');
  for (const file of (existsSync(sections) ? readdirSync(sections) : []).filter(name => name.endsWith('.json'))) {
    const section = readJson(join(sections, file));
    for (const shelf of section.shelves) {
      for (const card of shelf.cards) {
        check(card.id, card.provenance, legacyCards.has(cardFingerprint(card)));
      }
    }
  }
  return errors;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  try {
    // --root <tree> checks an exported authoring tree (scripts/export-authoring-tree.mjs), as check-packs does.
    const at = process.argv.indexOf('--root');
    const errors = checkProvenance(at > 0 && process.argv[at + 1] ? process.argv[at + 1] : root);
    if (errors.length) {
      errors.forEach(error => console.error(error));
      process.exitCode = 1;
    } else {
      console.log('Content provenance checked.');
    }
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}
