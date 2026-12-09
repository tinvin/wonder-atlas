// Author-friendly content sources, expanded to the canonical formats the build already uses.
//
// Content packs (content/packs/*.json or *.md) expand to a version-1 pack:
//   - Cards may omit "id": it becomes <section id>-<slug of title>.
//   - "defaults" ({source, credit, imageSource}) on the pack, a section or a shelf fill cards.
//   - "featured" may list short IDs (without the section prefix).
//   - "hubs" ([{id, title, cover?}]) declares new navigation hubs.
//   - Markdown packs: see AGENT-BRIEF.md for the format.
//   - Cards may carry optional quiz questions ("quiz:" lines in Markdown, a "quiz" array in JSON).
//     expandPack moves them out of the card into "quiz", so the importer never sees them;
//     scripts/quiz-bank.mjs compiles them (QUIZ.md). Cards may also carry "stats:" and "stats-source:"
//     lines (sizes, weights, speeds for versus questions), handled the same way.
// Stories (content/stories/*.json or *.md) expand to the schema in content/stories/schema.json.
//
// CLI: node scripts/sources.mjs pack <file>   prints the expanded pack JSON.
import { readFileSync, readdirSync, existsSync } from 'node:fs';
import { join, resolve, basename } from 'node:path';
import { fileURLToPath } from 'node:url';
import { listeningWindow } from './picture-budget.mjs';

export const PACK_EXTENSIONS = ['.json', '.md'];

export function slugify(text) {
  return String(text).normalize('NFKD').replace(/[̀-ͯ]/g, '').toLowerCase()
    .replaceAll('&', ' and ').replace(/['’]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
}

// Stable, compact JSON: anything that fits on one line of about 100 characters stays inline.
export function formatJson(value, indent = '') {
  const inline = JSON.stringify(value);
  if (inline === undefined) return 'null';
  if (value === null || typeof value !== 'object' || indent.length + inline.length <= 100) return inline;
  const next = indent + '  ';
  if (Array.isArray(value)) return '[\n' + value.map(v => next + formatJson(v, next)).join(',\n') + '\n' + indent + ']';
  const entries = Object.entries(value).filter(([, v]) => v !== undefined);
  return '{\n' + entries.map(([k, v]) => next + JSON.stringify(k) + ': ' + formatJson(v, next)).join(',\n') + '\n' + indent + '}';
}

export const stemOf = path => String(path).replace(/\.(?:json|md)$/, '');

export function listPackFiles(root) {
  const dir = join(root, 'content', 'packs');
  return existsSync(dir) ? readdirSync(dir).filter(n => PACK_EXTENSIONS.some(e => n.endsWith(e))).sort().map(n => join(dir, n)) : [];
}

// ---------- Markdown ----------

const FIELD = /^([a-z][a-zA-Z-]*):\s*(.*)$/;

export class SourceError extends Error {}
const fail = (line, message) => { throw new SourceError(`line ${line}: ${message}`); };

function frontMatter(lines) {
  const fields = [];
  if (lines[0]?.trim() !== '---') return { fields, start: 0 };
  for (let i = 1; i < lines.length; i++) {
    if (lines[i].trim() === '---') return { fields, start: i + 1 };
    if (!lines[i].trim() || lines[i].trim().startsWith('#')) continue;
    const m = lines[i].match(FIELD);
    if (m) fields.push({ key: m[1], value: m[2].trim(), line: i + 1, items: [] });
    else if (/^\s*-\s+/.test(lines[i]) && fields.length) fields.at(-1).items.push(lines[i].replace(/^\s*-\s+/, '').trim());
    else fail(i + 1, 'expected "key: value" in the front matter.');
  }
  fail(1, 'front matter starting with --- is never closed.');
}

// Split markdown into heading blocks: {level, title, line, fields:[{key,value,line}], body}.
export function blocks(text) {
  const lines = text.replace(/\r\n?/g, '\n').replace(/<!--[\s\S]*?-->/g, m => m.replace(/[^\n]/g, '')).split('\n');
  const { fields: front, start } = frontMatter(lines);
  const out = [];
  let current = null;
  for (let i = start; i < lines.length; i++) {
    const line = lines[i];
    const heading = line.match(/^(#{1,3})\s+(.+?)\s*#*\s*$/);
    if (heading) {
      current = { level: heading[1].length, title: heading[2].trim(), line: i + 1, fields: [], body: [], inFields: true };
      out.push(current);
      continue;
    }
    if (!current) {
      if (line.trim()) fail(i + 1, 'text before the first heading.');
      continue;
    }
    const field = current.inFields && line.match(FIELD);
    if (field) { current.fields.push({ key: field[1], value: field[2].trim(), line: i + 1 }); continue; }
    if (current.inFields && !line.trim() && !current.fields.length) continue;
    current.inFields = false;
    current.body.push(line);
  }
  for (const b of out) b.text = b.body.join('\n').trim().split(/\n\s*\n/).map(p => p.replace(/\s*\n\s*/g, ' ').trim()).filter(Boolean).join(' ');
  return { front, blocks: out };
}

function takeFields(fields, allowed, where) {
  const out = {};
  for (const { key, value, line } of fields) {
    if (!allowed.includes(key)) fail(line, `unknown field "${key}" in ${where}. Allowed: ${allowed.join(', ')}.`);
    if (key in out) fail(line, `"${key}" is given twice in ${where}.`);
    out[key] = value;
  }
  return out;
}

const list = value => value.split(',').map(s => s.trim()).filter(Boolean);
// A front-matter list may be written "key: a, b" or as "- a" lines under "key:".
const listField = field => [...list(field?.value ?? ''), ...(field?.items ?? [])];
// Authors often copy the template's labels into headings ("## Chapter: The start"); drop them.
const stripLabel = title => title.replace(/^(?:chapter|scene|shelf|card)\s*\d*\s*[:.\-–—]\s*/i, '').trim() || title;

function parseHub(value, line) {
  const [id, title, cover] = value.split('|').map(s => s.trim());
  if (!id || !title) fail(line, 'write hubs as "hub: <id> | <Title>" (optionally "| <cover section id>").');
  return cover ? { id, title, cover } : { id, title };
}

export function readProvenanceFields(fields) {
  if (fields.model === undefined && fields['generated-at'] === undefined) return undefined;
  return { model: fields.model, generatedAt: fields['generated-at'] };
}

export function parsePackMarkdown(text) {
  const { front, blocks: list_ } = blocks(text);
  const pack = { version: 1, sections: [] };
  const defaults = {};
  const authorship = front.filter(({key}) => ['model', 'generated-at'].includes(key));
  const provenance = readProvenanceFields(takeFields(authorship, ['model', 'generated-at'], 'pack provenance'));
  if (provenance) pack.provenance = provenance;
  for (const f of front) {
    if (authorship.includes(f)) continue;
    if (f.key === 'hub') (pack.hubs ??= []).push(parseHub(f.value, f.line));
    else if (['source', 'credit', 'imageSource', 'image-source'].includes(f.key)) defaults[f.key === 'image-source' ? 'imageSource' : f.key] = f.value;
    else fail(f.line, `unknown front matter field "${f.key}". Allowed: model, generated-at, hub, source, credit, image-source.`);
  }
  if (Object.keys(defaults).length) pack.defaults = defaults;
  let section = null, shelf = null;
  for (const b of list_) {
    if (b.level === 1) {
      const f = takeFields(b.fields, ['title', 'parent', 'order', 'intro', 'featured', 'status', 'source', 'credit', 'image-source'], 'a section');
      section = { id: b.title };
      for (const key of ['title', 'parent', 'intro', 'status']) if (f[key] !== undefined) section[key] = f[key];
      if (f.parent === 'null' || f.parent === 'none') section.parent = null;
      if (f.order !== undefined) { section.order = Number(f.order); if (!Number.isInteger(section.order)) fail(b.line, '"order" must be a whole number.'); }
      if (f.featured !== undefined) section.featured = list(f.featured);
      if (section.intro === undefined && b.text) section.intro = b.text;
      const d = { source: f.source, credit: f.credit, imageSource: f['image-source'] };
      if (Object.values(d).some(Boolean)) section.defaults = JSON.parse(JSON.stringify(d));
      section.shelves = [];
      pack.sections.push(section);
      shelf = null;
    } else if (b.level === 2) {
      if (!section) fail(b.line, 'a shelf (##) needs a section (# section-id) above it.');
      const f = takeFields(b.fields, ['source', 'credit', 'image-source'], 'a shelf');
      if (b.text) fail(b.line, 'a shelf heading takes no text; put cards under ### headings.');
      shelf = { title: b.title, cards: [] };
      const d = { source: f.source, credit: f.credit, imageSource: f['image-source'] };
      if (Object.values(d).some(Boolean)) shelf.defaults = JSON.parse(JSON.stringify(d));
      section.shelves.push(shelf);
    } else {
      if (!shelf) fail(b.line, 'a card (###) needs a shelf (## Shelf title) above it.');
      const f = takeFields(b.fields.filter(({key}) => !['quiz', 'stats', 'stats-source'].includes(key)), ['id', 'description', 'fact', 'source', 'image', 'file', 'alt', 'credit', 'image-source', 'status', 'model', 'generated-at', 'local'], 'a card');
      if (f.local !== undefined) { if (f.file !== undefined) fail(b.line, 'a card takes "file:" or "local:", not both.'); f.file = f.local.replace(/^dist\//, ''); }
      const card = { title: b.title };
      const provenance = readProvenanceFields(f);
      if (provenance) card.provenance = provenance;
      if (f.id) card.id = f.id;
      for (const key of ['description', 'fact', 'source', 'status']) if (f[key] !== undefined) card[key] = f[key];
      if (b.text) card.narration = b.text;
      const quiz = b.fields.filter(({key}) => key === 'quiz').map(({value, line}) => ({ inline: value, line }));
      if (quiz.length) card.quiz = quiz;
      const stats = b.fields.find(({key}) => key === 'stats');
      const statsSource = b.fields.find(({key}) => key === 'stats-source');
      if (stats) card.stats = { inline: stats.value, line: stats.line };
      else if (statsSource) fail(statsSource.line, '"stats-source:" needs a "stats:" line.');
      if (statsSource) card.statsSource = statsSource.value;
      const image = {};
      if (f.image !== undefined) image.download = f.image;
      if (f.file !== undefined) image.file = f.file;
      if (f.alt !== undefined) image.alt = f.alt;
      if (f['image-source'] !== undefined) image.source = f['image-source'];
      if (f.credit !== undefined) image.credit = f.credit;
      if (Object.keys(image).length) card.image = image;
      shelf.cards.push(card);
    }
  }
  return pack;
}

// ---------- Pack expansion ----------

const DEFAULT_KEYS = ['source', 'credit', 'imageSource'];

// Pictures may come from anywhere while the site is a mock-up; licences are cleared by hand
// later. A picture without a credit gets this marker (npm run credits:todo lists them) and its
// own URL as its source page. Commons downloads are skipped: the importer reads their credit.
export const CREDIT_TODO = 'Credit to be confirmed';
const isCommons = url => /^https:\/\/(?:commons|upload)\.wikimedia\.org\//.test(String(url));
function fillPictureCredit(image) {
  if (!image || typeof image !== 'object') return;
  if (image.download && isCommons(image.download)) return;
  if (!image.download && !image.file) return;
  if (!image.credit) image.credit = CREDIT_TODO;
  if (!image.source && /^https:\/\//.test(String(image.download))) image.source = image.download;
}

function applyDefaults(card, d) {
  if (d.source !== undefined && card.source === undefined) card.source = d.source;
  if (card.image && typeof card.image === 'object') {
    if (d.credit !== undefined && card.image.credit === undefined) card.image.credit = d.credit;
    if (d.imageSource !== undefined && card.image.source === undefined) card.image.source = d.imageSource;
  }
}

function pickDefaults(holder, problems, where) {
  const d = holder?.defaults;
  if (d === undefined) return {};
  if (!d || typeof d !== 'object' || Array.isArray(d)) { problems.push({ where, message: '"defaults" must be an object.' }); return {}; }
  for (const key of Object.keys(d)) if (!DEFAULT_KEYS.includes(key)) problems.push({ where, message: `Unknown defaults field "${key}". Allowed: ${DEFAULT_KEYS.join(', ')}.` });
  return d;
}

// Returns {pack, problems, derivedIds, quiz}. problems are errors in the author-only features;
// quiz lists the cards' optional questions: [{sectionId, cardId, shelf, entries}].
export function expandPack(raw) {
  const problems = [];
  const derivedIds = new Set();
  const quiz = [], stats = [];
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return { pack: raw, problems, derivedIds, quiz, stats };
  const pack = structuredClone(raw);
  const packDefaults = pickDefaults(pack, problems, 'pack');
  delete pack.defaults;
  for (const section of Array.isArray(pack.sections) ? pack.sections : []) {
    if (!section || typeof section !== 'object') continue;
    const sectionDefaults = { ...packDefaults, ...pickDefaults(section, problems, `section ${section.id}`) };
    delete section.defaults;
    const ids = new Set();
    for (const shelf of Array.isArray(section.shelves) ? section.shelves : []) {
      if (!shelf || typeof shelf !== 'object') continue;
      const shelfDefaults = { ...sectionDefaults, ...pickDefaults(shelf, problems, `section ${section.id}, shelf ${shelf.title}`) };
      delete shelf.defaults;
      for (const card of Array.isArray(shelf.cards) ? shelf.cards : []) {
        if (!card || typeof card !== 'object') continue;
        if (card.id === undefined && typeof card.title === 'string' && typeof section.id === 'string') {
          card.id = section.id + '-' + slugify(card.title);
          derivedIds.add(card.id);
        }
        if (card.quiz !== undefined) {
          quiz.push({ sectionId: section.id, cardId: card.id, shelf: shelf.title, entries: card.quiz });
          delete card.quiz;
        }
        if (card.stats !== undefined) {
          stats.push({ sectionId: section.id, cardId: card.id, value: card.stats?.inline ?? card.stats, source: card.statsSource ?? card.source ?? shelfDefaults.source });
          delete card.stats;
        }
        delete card.statsSource;
        applyDefaults(card, shelfDefaults);
        fillPictureCredit(card.image);
        ids.add(card.id);
      }
    }
    if (Array.isArray(section.featured)) {
      section.featured = section.featured.map(id => (!ids.has(id) && ids.has(section.id + '-' + id) ? section.id + '-' + id : id));
    }
  }
  return { pack, problems, derivedIds, quiz, stats };
}

// Read a pack file (.json or .md). Throws SourceError/SyntaxError for unreadable files.
export function readPack(file) {
  const text = readFileSync(file, 'utf8');
  const raw = file.endsWith('.md') ? parsePackMarkdown(text) : JSON.parse(text);
  return expandPack(raw);
}

// Card IDs per section in a pack, tolerant of broken files (for cross-pack checks).
export function packCardSections(file) {
  const cards = new Map();
  try {
    for (const s of readPack(file).pack.sections) for (const h of s.shelves) for (const c of h.cards) cards.set(c.id, s.id);
  } catch { /* reported when that pack is checked */ }
  return cards;
}

// ---------- Stories ----------

export function parseStoryMarkdown(text, fallbackId) {
  const { front, blocks: list_ } = blocks(text);
  const meta = Object.fromEntries(front.map(f => [f.key, f]));
  const get = key => meta[key]?.value;
  const allowed = ['id', 'kind', 'title', 'subtitle', 'contentNote', 'relatedWorlds', 'relatedTerms', 'durationRange', 'ageRange', 'readingAge', 'prerequisites', 'sources', 'credit', 'image-source', 'model', 'generated-at', 'draft'];
  for (const f of front) if (!allowed.includes(f.key)) fail(f.line, `unknown story field "${f.key}". Allowed: ${allowed.join(', ')}.`);
  const id = get('id') || fallbackId;
  const numbers = key => (get(key) ?? '').split(/[-–,\s]+/).filter(Boolean).map(Number);
  const range = numbers('durationRange');
  const story = {
    schemaVersion: 1, id, kind: get('kind') ?? 'story', title: get('title'), subtitle: get('subtitle') ?? '',
    relatedWorlds: listField(meta.relatedWorlds), relatedTerms: listField(meta.relatedTerms),
    durationRange: range, contentNote: get('contentNote') ?? '', chapters: [], sources: [], scenes: []
  };
  const authorship = front.filter(({key}) => ['model', 'generated-at'].includes(key));
  const provenance = readProvenanceFields(takeFields(authorship, ['model', 'generated-at'], 'story provenance'));
  if (provenance) story.provenance = provenance;
  if (!story.relatedTerms.length) delete story.relatedTerms;
  if (/^(?:true|yes)$/i.test(get('draft') ?? '')) story.draft = true;
  if (get('ageRange')) story.ageRange = numbers('ageRange');
  if (get('readingAge')) story.readingAge = numbers('readingAge')[0];
  const prerequisites = listField(meta.prerequisites);
  if (prerequisites.length) story.prerequisites = prerequisites;
  for (const item of meta.sources?.items ?? []) {
    const [title, url] = item.split('|').map(s => s.trim());
    if (!title || !url) fail(meta.sources.line, 'list sources as "- Title | https://..." lines.');
    story.sources.push({ title, url });
  }
  let chapter = null;
  for (const b of list_) {
    b.title = stripLabel(b.title);
    if (b.level === 1) fail(b.line, 'use ## for chapters and ### for scenes; the title belongs in the front matter.');
    if (b.level === 2) {
      const f = takeFields(b.fields, ['id'], 'a chapter');
      chapter = { id: f.id ?? slugify(b.title), title: b.title };
      if (b.text) fail(b.line, 'a chapter heading takes no text; put scenes under ### headings.');
      story.chapters.push(chapter);
      continue;
    }
    if (!chapter) fail(b.line, 'a scene (###) needs a chapter (## Chapter title) above it.');
    const f = takeFields(b.fields, ['id', 'image', 'file', 'local', 'alt', 'credit', 'source', 'image-source', 'license-url', 'fact-source'], 'a scene');
    if (f.source !== undefined && f['image-source'] !== undefined) fail(b.line, 'a scene takes "source:" or "image-source:" (the same thing: the picture\'s page), not both.');
    const n = String(story.scenes.length + 1).padStart(2, '0');
    const image = {
      file: f.file ?? `media/stories/${id}-${n}.webp`, alt: f.alt, credit: f.credit ?? get('credit') ?? CREDIT_TODO,
      source: f.source ?? f['image-source'] ?? get('image-source') ?? f.image
    };
    if (f.image !== undefined) image.url = f.image;
    if (f.local !== undefined) image.localSource = f.local;
    if (f['license-url'] !== undefined) image.licenseUrl = f['license-url'];
    const scene = { id: f.id ?? `${id}-${n}`, chapter: chapter.id, title: b.title, text: b.text, image: JSON.parse(JSON.stringify(image)) };
    if (f['fact-source'] !== undefined) scene.factualSource = f['fact-source'];
    story.scenes.push(scene);
  }
  return story;
}

export function storyFiles(dir = 'content/stories') {
  return existsSync(dir) ? readdirSync(dir).filter(n => (n.endsWith('.json') && n !== 'schema.json') || n.endsWith('.md')).sort().map(n => join(dir, n)) : [];
}

export function readStory(file) {
  const text = readFileSync(file, 'utf8');
  const story = file.endsWith('.md') ? parseStoryMarkdown(text, basename(file, '.md')) : JSON.parse(text);
  // "durationRange" is optional: without one, the listening window comes from the narration itself.
  if (!story.durationRange?.length) story.durationRange = listeningWindow(story.scenes ?? []);
  return story;
}

// A story with "draft: true" stays in the repository but is not built or published.
export const loadStories = (dir = 'content/stories', { drafts = false } = {}) =>
  storyFiles(dir).map(readStory).filter(story => drafts || !story.draft);

// ---------- CLI ----------

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const [kind, file] = process.argv.slice(2);
  try {
    if (kind === 'pack' && file) {
      const { pack, problems } = readPack(file);
      if (problems.length) throw new Error(problems.map(p => `${p.where}: ${p.message}`).join('\n'));
      process.stdout.write(JSON.stringify(pack, null, 2) + '\n');
    } else if (kind === 'story' && file) {
      process.stdout.write(JSON.stringify(readStory(file), null, 2) + '\n');
    } else {
      console.error('Usage: node scripts/sources.mjs pack|story <file>');
      process.exitCode = 2;
    }
  } catch (error) {
    console.error(`${file}: ${error.message}`);
    process.exitCode = 1;
  }
}
