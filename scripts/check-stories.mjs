#!/usr/bin/env node
// Offline story check: catches, in a second, the mistakes that otherwise fail CI only after
// the slow image and narration steps. Run it before committing a story:
//
//   npm run stories:lint -- <id>        (no id: every story)
//
// Errors fail; warnings are worth a look. It never touches the network.
import { readFileSync, readdirSync, existsSync, realpathSync } from 'node:fs';
import { basename } from 'node:path';
import { fileURLToPath } from 'node:url';
import { storyFiles, readStory, listPackFiles, readPack } from './sources.mjs';
import { checkProvenance } from './check-provenance.mjs';
import { WORDS_PER_MINUTE, estimateSeconds, MAX_SECONDS_PER_PICTURE, TARGET_SECONDS_PER_PICTURE, maxWordsPerPicture, countWords, readingAge } from './picture-budget.mjs';

export { WORDS_PER_MINUTE, estimateSeconds };
// Kept under its old name for the recorder and tests; the budget itself lives in picture-budget.mjs.
export const MAX_SECONDS_PER_SCENE = MAX_SECONDS_PER_PICTURE;

export function knownWorlds(root = '.') {
  const ids = new Set();
  const taxonomy = JSON.parse(readFileSync(`${root}/content/taxonomy.json`, 'utf8'));
  for (const id of taxonomy.rootOrder ?? []) ids.add(id);
  for (const hub of taxonomy.hubs ?? []) ids.add(hub.id);
  for (const [parent, kids] of Object.entries(taxonomy.children ?? {})) { ids.add(parent); kids.forEach(k => ids.add(k)); }
  for (const id of Object.keys({ ...taxonomy.aliases, ...taxonomy.titles })) ids.add(id);
  for (const dir of ['content/sections', 'content/hubs']) {
    if (existsSync(`${root}/${dir}`)) for (const n of readdirSync(`${root}/${dir}`)) if (n.endsWith('.json')) ids.add(n.slice(0, -5));
  }
  // Sections and hubs declared by packs count as soon as the pack is on main, before CI builds them.
  for (const file of listPackFiles(root)) {
    try {
      const { pack } = readPack(file);
      for (const hub of pack.hubs ?? []) ids.add(hub.id);
      for (const section of pack.sections ?? []) ids.add(section.id);
    } catch { /* a broken pack is reported by packs:check */ }
  }
  return ids;
}

const words = countWords;
const isHttps = url => { try { return new URL(url).protocol === 'https:'; } catch { return false; } };

export function checkStory(story, worlds, storyIds) {
  const errors = [], warnings = [];
  const where = (scene, i) => `scene ${i + 1} "${scene.title}"`;
  for (const key of ['title', 'subtitle', 'contentNote']) if (!story[key]) errors.push(`front matter needs "${key}:".`);
  if (!['story', 'summary', 'explainer'].includes(story.kind)) errors.push('"kind:" must be story, summary or explainer.');
  // durationRange is optional: a story without one gets a window from its text (listeningWindow).
  const [min, max] = story.durationRange ?? [];
  if (story.durationRange && !(min > 0 && max > min)) errors.push('"durationRange" must be "<min>-<max>" in seconds, e.g. 300-420, or left out.');
  if (!story.sources?.length) errors.push('front matter needs "sources:" with at least one "- Title | https://..." line.');
  for (const s of story.sources ?? []) if (!isHttps(s.url)) errors.push(`source "${s.title}" needs an https:// URL.`);
  if (!story.relatedWorlds?.length) errors.push('front matter needs "relatedWorlds:" (section IDs where the story appears, e.g. "relatedWorlds: immune, science-space").');
  for (const id of story.relatedWorlds ?? []) if (!worlds.has(id)) errors.push(`relatedWorlds "${id}" is not a section or hub. Pick IDs from content/catalog-index.tsv (first column) or content/taxonomy.json.`);
  const level = readingAge((story.scenes ?? []).map(s => s.text).join(' '));
  if (!story.readingAge) warnings.push(`add "readingAge: ${level}" (the narration measures about ${level}).`);
  else if (level > story.readingAge + 1) warnings.push(`narration reads at about age ${level}, above the declared readingAge ${story.readingAge}. Shorten sentences and swap hard words, or raise readingAge.`);
  for (const id of story.prerequisites ?? []) if (storyIds && !storyIds.has(id)) errors.push(`prerequisite "${id}" is not a story in content/stories/ (write it first, or leave it out).`);
  if (!story.chapters?.length) errors.push('needs "## <chapter title>" headings.');

  const seen = new Map();
  (story.scenes ?? []).forEach((scene, i) => {
    const at = where(scene, i), img = scene.image ?? {};
    const w = words(scene.text);
    if (!w) errors.push(`${at}: no paragraph text.`);
    else if (w > maxWordsPerPicture) warnings.push(`${at}: ${w} words is more than one picture can carry (${maxWordsPerPicture} words, about ${MAX_SECONDS_PER_PICTURE} s). Split it into two scenes, each with its own picture.`);
    if (!img.url && !img.localSource && !existsSync('dist/' + img.file)) errors.push(`${at}: needs "image: https://..." (or "local:").`);
    if (img.url && !isHttps(img.url)) errors.push(`${at}: image must be an https:// URL.`);
    const picture = img.url || img.localSource || img.file;
    if (seen.has(picture)) errors.push(`${at}: same picture as scene ${seen.get(picture)}. Every scene needs its own picture.`);
    else seen.set(picture, i + 1);
    if (!img.alt) errors.push(`${at}: needs "alt:".`);
    if (img.source && !isHttps(img.source)) errors.push(`${at}: needs "source: https://<page that credits the picture>".`);
    if (img.url) {

    }
  });

  const total = (story.scenes ?? []).reduce((sum, s) => sum + words(s.text), 0);
  const estimate = estimateSeconds(total);
  if (story.durationRange && min > 0 && max > min) {
    const need = `about ${Math.ceil((min - 3) * WORDS_PER_MINUTE / 60)}–${Math.floor((max - 3) * WORDS_PER_MINUTE / 60)} words`;
    const summary = `${total} words ≈ ${Math.round(estimate)}s of narration, but durationRange is ${min}-${max}s (${need})`;
    // The recorder fails a story that is too short, and may speed up a long one by at most 30%.
    if (estimate < min * 0.95) errors.push(`${summary}. Add scenes, or lower durationRange to fit the material.`);
    else if (estimate > max * 1.2) errors.push(`${summary}. Cut text, or raise durationRange.`);
    else if (estimate < min * 1.05 || estimate > max) warnings.push(`${summary}; it is close to the edge.`);
  }
  const scenes = story.scenes?.length ?? 0;
  if (scenes === 1 && story.kind === 'explainer') errors.push('An explainer needs at least two pictures: a single picture is a card, and a process such as how something is made takes several photos.');
  // The recorder may stretch a short script up to the range, so judge pacing on the longer of the two.
  // This is the one pacing rule: however long the story, each picture gets at most MAX_SECONDS_PER_PICTURE.
  const seconds = Math.max(estimate, min || 0);
  if (scenes && seconds / scenes > MAX_SECONDS_PER_PICTURE)
    errors.push(`${scenes} scenes for about ${Math.round(seconds)}s is ${Math.round(seconds / scenes)}s per picture. Use at least ${Math.ceil(seconds / MAX_SECONDS_PER_PICTURE)} scenes, each with its own picture (aim for ${TARGET_SECONDS_PER_PICTURE.join('–')} s each).`);
  return { errors, warnings, words: total, estimate };
}

if (process.argv[1] && realpathSync(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const only = new Set(process.argv.slice(2));
  const worlds = knownWorlds();
  const storyIds = new Set(storyFiles().map(f => basename(f).replace(/\.(?:md|json)$/, '')));
  // Same tree as the stories: the working directory (the checkout, or an exported authoring tree).
  const provenance = checkProvenance(process.cwd());
  let failed = 0;
  for (const file of storyFiles()) {
    const id = basename(file).replace(/\.(?:md|json)$/, '');
    if (only.size && !only.has(id)) continue;
    let result;
    try {
      const story = readStory(file);
      result = checkStory(story, worlds, storyIds);
      result.draft = !!story.draft;
      result.errors.unshift(...provenance.filter(e => e.startsWith(file + ' ')).map(() =>
        'front matter needs "model: <your exact model ID>" and "generated-at: <UTC time from date -u +%Y-%m-%dT%H:%M:%SZ>".'));
    }
    catch (error) { result = { errors: [error.message], warnings: [] }; }
    const { errors, warnings } = result;
    const draft = result.draft;
    console.log(`${errors.length ? (draft ? 'DRAFT' : 'FAIL') : 'ok  '} ${file}${draft ? ' (draft: not published)' : ''}${result.words ? `: ${result.words} words ≈ ${Math.round(result.estimate)}s` : ''}`);
    for (const e of errors) console.log('  error:   ' + e);
    for (const w of warnings) console.log('  warning: ' + w);
    if (errors.length && !draft) failed++;
  }
  if (only.size && !storyFiles().some(f => only.has(basename(f).replace(/\.(?:md|json)$/, '')))) { console.log('No story file matches ' + [...only].join(', ')); failed++; }
  process.exitCode = failed ? 1 : 0;
}
