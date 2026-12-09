// Fast offline checker for version-1 content packs (content/packs/*.json).
// Mirrors the rules enforced later by scripts/materialize-pack.py, scripts/import-content-pack.py,
// scripts/content.mjs and scripts/check-roadmap-content.mjs so authors learn about problems before CI
// spends time on images and narration. Packs may be JSON or Markdown; both are expanded by scripts/sources.mjs.
// Usage: node scripts/check-packs.mjs [--strict] [--verbose] [pack.json|pack.md ...]
import { existsSync, readFileSync, readdirSync, realpathSync, openSync, readSync, closeSync, statSync } from 'node:fs';
import { basename, join, relative, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { reservedRoutes, legacyRoutes } from './taxonomy.mjs';
import { listPackFiles, packCardSections, readPack, stemOf } from './sources.mjs';
import { loadRoadmap, packPlans } from './roadmap.mjs';
import { maxWordsPerPicture, STORY_ONLY_HUBS } from './picture-budget.mjs';

const defaultRoot = fileURLToPath(new URL('..', import.meta.url));

// Keep in sync with scripts/import-content-pack.py and scripts/materialize-pack.py.
const SLUG = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const SECTION_FIELDS = new Set(['id', 'title', 'intro', 'parent', 'order', 'featured', 'status', 'shelves']);
const CARD_FIELDS = new Set(['id', 'title', 'description', 'fact', 'source', 'image', 'narration', 'status', 'provenance']);
const IMAGE_FIELDS = new Set(['download', 'file', 'alt', 'source', 'credit']);
const LOCAL_WEBP = /^media\/(?:[a-z0-9_-]+\/)*[a-z0-9_-]+\.webp$/;
// A card is one picture, so its narration gets the same per-picture budget as a story scene.
// Warn only when a card cannot say anything, or when it needs more than one picture (make it a story).
export const NARRATION = { warnBelow: 12, warnAbove: maxWordsPerPicture };

const hasText = v => typeof v === 'string' && v.trim().length > 0;
const isObject = v => v !== null && typeof v === 'object' && !Array.isArray(v);
const wordCount = text => text.trim().split(/\s+/).filter(Boolean).length;
const readJson = file => JSON.parse(readFileSync(file, 'utf8'));

function httpsUrl(value) {
  try {
    const url = new URL(value);
    return url.protocol === 'https:' && !url.username && !url.password && url.hostname ? url : null;
  } catch { return null; }
}

// Same resolution rules as commons_title() in materialize-pack.py.
function commonsTitle(url) {
  const path = decodeURIComponent(url.pathname);
  if (url.hostname === 'commons.wikimedia.org') {
    const title = path === '/w/index.php' ? (url.searchParams.get('title') ?? '') : path.replace(/^\/wiki\//, '');
    for (const prefix of ['file:', 'special:filepath/', 'special:redirect/file/']) {
      if (title.toLowerCase().startsWith(prefix)) return 'File:' + title.slice(prefix.length);
    }
  }
  if (url.hostname === 'upload.wikimedia.org' && path.startsWith('/wikipedia/commons/')) {
    let segments = path.slice('/wikipedia/commons/'.length).split('/');
    if (segments[0] === 'thumb') segments = segments.slice(1);
    if (segments.length >= 3 && /^[0-9a-f]{2}$/.test(segments[1])) return 'File:' + segments[2];
  }
  return null;
}

// Accepted license wording in image.credit, taken from what published packs use.
const LICENSES = [
  [/\bCC0\b/i, 'ok'],
  [/public domain|no rights reserved|\bPD\b|\bPDM\b|U\.?S\.? (?:government|federal)/i, 'ok'],
  [/\bCC[ -]BY-NC-(?:ND)\b|\bCC[ -]BY-ND\b/i, 'restricted'],
  [/\bCC[ -]BY(?:-NC)?(?:-SA)?\b/i, 'ok'],
  [/Wonder Atlas original/i, 'ok'],
  [/\bLEGO\b/i, 'ok']
];
function licenseOf(credit) {
  const found = LICENSES.find(([pattern]) => pattern.test(credit));
  return found ? found[1] : null;
}

function loadRepo(root) {
  const repo = { sections: new Map(), cardSection: new Map(), hubs: new Set(), routes: new Set(), plan: null, taxonomyOk: true };
  const sectionDir = join(root, 'content', 'sections');
  for (const name of existsSync(sectionDir) ? readdirSync(sectionDir).filter(n => n.endsWith('.json')) : []) {
    try {
      const section = readJson(join(sectionDir, name));
      repo.sections.set(section.id, section);
      for (const shelf of section.shelves ?? []) for (const card of shelf.cards ?? []) repo.cardSection.set(card.id, section.id);
    } catch { /* content:check reports broken section files */ }
  }
  try {
    const taxonomy = readJson(join(root, 'content', 'taxonomy.json'));
    for (const hub of taxonomy.hubs ?? []) repo.hubs.add(hub.id);
    const hubDir = join(root, 'content', 'hubs');
    for (const name of existsSync(hubDir) ? readdirSync(hubDir).filter(n => n.endsWith('.json')) : []) repo.hubs.add(readJson(join(hubDir, name)).id);
    for (const id of [...(taxonomy.rootOrder ?? []), ...Object.values(taxonomy.children ?? {}).flat(), ...Object.keys(taxonomy.children ?? {})]) repo.routes.add(id);
  } catch { repo.taxonomyOk = false; }
  try { repo.plan = packPlans(loadRoadmap(root)); } catch { /* plan checks are skipped */ }
  return repo;
}

function webpHeaderOk(file) {
  const fd = openSync(file, 'r');
  try {
    const buffer = Buffer.alloc(12);
    readSync(fd, buffer, 0, 12, 0);
    return buffer.toString('latin1', 0, 4) === 'RIFF' && buffer.toString('latin1', 8, 12) === 'WEBP';
  } finally { closeSync(fd); }
}

function checkLocalImage(root, path) {
  const dist = join(root, 'dist');
  const absolute = resolve(dist, path);
  if (existsSync(absolute) && statSync(absolute).isFile()) {
    if (!statSync(absolute).size) return 'dist/' + path + ' is empty.';
    if (relative(realpathSync(dist), realpathSync(absolute)).startsWith('..')) return path + ' points outside dist/.';
    return webpHeaderOk(absolute) ? null : 'dist/' + path + ' is not a WebP file.';
  }
  // content/images/<section>/<name>.<ext> is converted to dist/media/<section>/<name>.webp by ingest-images.mjs.
  const stem = join(root, 'content', 'images', path.replace(/^media\//, '')).replace(/\.webp$/, '');
  if (['.jpg', '.jpeg', '.png', '.webp', '.avif'].some(ext => existsSync(stem + ext))) return null;
  return 'image.file ' + path + ' does not exist under dist/ (and has no source in content/images/).';
}

export function checkPack(file, root = defaultRoot, repo = loadRepo(root), allPacks = null) {
  const errors = [];
  const warnings = [];
  const name = relative(root, file).split(sep).join('/');
  const error = (where, message) => errors.push({ where, message });
  const warn = (where, message, group) => warnings.push({ where, message, group });

  let pack;
  try {
    const expanded = readPack(file);
    pack = expanded.pack;
    for (const p of expanded.problems) error(p.where, p.message);
  } catch (e) {
    error(name, (file.endsWith('.md') ? 'Markdown pack ' : 'Not valid JSON: ') + e.message);
    return { file: name, errors, warnings };
  }
  if (!isObject(pack) || pack.version !== 1) { error(name, 'Expected an object with "version": 1.'); return { file: name, errors, warnings }; }
  for (const key of Object.keys(pack)) if (!['version', 'sections', 'hubs', 'provenance'].includes(key)) warn(name, `Unknown top-level field "${key}" is ignored by the importer.`);
  if (!Array.isArray(pack.sections) || !pack.sections.length) { error(name, 'Needs a non-empty "sections" array.'); return { file: name, errors, warnings }; }
  if (pack.sections.length > 8) error(name, 'A pack may hold at most 8 sections (has ' + pack.sections.length + ').');

  const packSectionIds = new Set(pack.sections.map(s => s?.id));
  const packHubIds = checkHubs(pack, name, repo, packSectionIds, error);
  const seenSections = new Set();
  const seenCards = new Map();
  const seenImages = new Map();
  const cardsBySection = new Map();
  let total = 0;

  for (const [si, section] of pack.sections.entries()) {
    const sid = isObject(section) && typeof section.id === 'string' ? section.id : `sections[${si}]`;
    const at = `section ${sid}`;
    if (!isObject(section)) { error(at, 'Section must be an object.'); continue; }
    for (const key of Object.keys(section)) if (!SECTION_FIELDS.has(key)) error(at, `Unknown section field "${key}" (the importer rejects it). Allowed: ${[...SECTION_FIELDS].join(', ')}.`);
    if (!SLUG.test(section.id ?? '') || section.id.length > 96) { error(at, 'Section id must be lowercase, hyphenated, up to 96 characters.'); continue; }
    if (seenSections.has(sid)) error(at, 'Section appears twice in this pack.');
    seenSections.add(sid);
    const existing = repo.sections.get(sid);
    if (reservedRoutes.has(sid) || legacyRoutes.has(sid) || repo.hubs.has(sid)) error(at, 'Section id is a reserved route or navigation hub; choose another id.');
    else if (!existing) {
      if (!hasText(section.title)) error(at, 'Unknown section: it is not in content/sections/ and has no "title", so it cannot be created.');
      else if (!repo.taxonomyOk) warn(at, 'content/taxonomy.json could not be read; section placement was not checked.');
      const parent = section.parent;
      if (parent === undefined || parent === null) warn(at, 'New section has no "parent", so it becomes a top-level destination. Set "parent" (for example "nature") to place it under an existing section.');
      else if (typeof parent !== 'string' || !(repo.sections.has(parent) || repo.hubs.has(parent) || legacyRoutes.has(parent) || repo.routes.has(parent) || packSectionIds.has(parent) || packHubIds.has(parent))) {
        error(at, `Parent "${parent}" is not a known section, hub or route. To create a hub, declare it in the pack ("hub: <id> | <Title>" in Markdown front matter, or "hubs" in JSON).`);
      }
    }
    if (STORY_ONLY_HUBS.includes(section.parent)) error(at, `"${section.parent}" holds stories, not cards: a process needs several photos. Write it as a story (AGENT-BRIEF.md).`);
    if (section.title !== undefined && !hasText(section.title)) error(at, '"title" must be non-empty text.');
    if (section.intro !== undefined && !hasText(section.intro)) error(at, '"intro" must be non-empty text.');
    if (section.order !== undefined && !Number.isInteger(section.order)) error(at, '"order" must be an integer.');
    if (section.status !== undefined && !['draft', 'published'].includes(section.status)) error(at, '"status" must be "draft" or "published".');
    if (section.parent !== undefined && section.parent !== null && typeof section.parent !== 'string') error(at, '"parent" must be a string or null.');
    if (!Array.isArray(section.shelves) || !section.shelves.length) { error(at, 'Supply a non-empty "shelves" array.'); continue; }

    const ids = new Set();
    const shelfTitles = new Set();
    for (const [hi, shelf] of section.shelves.entries()) {
      const sat = `${at}, shelf ${hi + 1}`;
      if (!isObject(shelf) || Object.keys(shelf).sort().join() !== 'cards,title') { error(sat, 'A shelf must have exactly "title" and "cards".'); if (!isObject(shelf)) continue; }
      if (!hasText(shelf.title)) error(sat, 'Shelf needs a non-empty title.');
      else if (shelfTitles.has(shelf.title)) warn(sat, `Shelf title "${shelf.title}" repeats within the section; the importer merges them.`);
      else shelfTitles.add(shelf.title);
      if (!Array.isArray(shelf.cards) || !shelf.cards.length) { error(sat, 'A shelf needs a non-empty "cards" array.'); continue; }
      for (const card of shelf.cards) {
        total++;
        if (!isObject(card)) { error(sat, 'Card must be an object.'); continue; }
        const cid = typeof card.id === 'string' ? card.id : '(missing id)';
        const where = `card ${cid}`;
        if (typeof card.id !== 'string' || !SLUG.test(card.id) || card.id.length > 96) { error(where + ` (${sat})`, 'Card id must be lowercase, hyphenated, up to 96 characters.'); continue; }
        if (seenCards.has(cid)) error(where, 'Duplicate card id in this pack.');
        seenCards.set(cid, sid);
        ids.add(cid);
        checkCard(card, where, sid, existing, repo, root, error, warn, seenImages);
      }
    }
    cardsBySection.set(sid, ids);
    if (section.featured !== undefined) {
      const known = new Set([...ids, ...[...repo.cardSection].filter(([, s]) => s === sid).map(([c]) => c)]);
      const f = section.featured;
      if (!Array.isArray(f) || f.length < 1 || f.length > 3 || new Set(f).size !== f.length) error(at, '"featured" needs one to three distinct card ids.');
      else for (const id of f) if (!known.has(id)) error(at, `Featured card "${id}" is not a card in this section.`);
    }
  }
  if (total < 1 || total > 60) error(name, `A pack needs one to sixty cards (has ${total}).`);

  // Collisions with other packs and with the section files.
  for (const [cid, sid] of seenCards) {
    const live = repo.cardSection.get(cid);
    if (live && live !== sid) error(`card ${cid}`, `ID already belongs to a different card in section "${live}" (content/sections). Use a unique ID, or put the revision in section "${live}".`);
    for (const other of allPacks ?? []) {
      if (other.file === file) continue;
      const o = other.cards.get(cid);
      if (o && o !== sid) error(`card ${cid}`, `ID is also used in section "${o}" by ${relative(root, other.file).split(sep).join('/')}.`);
    }
  }
  checkPlan(file, name, root, repo, seenCards, pack, error, warn);
  return { file: name, errors, warnings };
}

// "hubs": [{id, title, cover?}] creates top-level navigation hubs (stored in content/hubs/ on import).
function checkHubs(pack, name, repo, packSectionIds, error) {
  const ids = new Set();
  if (pack.hubs === undefined) return ids;
  if (!Array.isArray(pack.hubs) || !pack.hubs.length) { error(name, '"hubs" must be a non-empty array.'); return ids; }
  for (const hub of pack.hubs) {
    const at = `hub ${hub?.id ?? '?'}`;
    if (!isObject(hub) || Object.keys(hub).some(k => !['id', 'title', 'cover'].includes(k))) { error(at, 'A hub has only "id", "title" and optional "cover".'); continue; }
    if (!SLUG.test(hub.id ?? '') || hub.id.length > 96) { error(at, 'Hub id must be lowercase and hyphenated.'); continue; }
    if (reservedRoutes.has(hub.id) || repo.sections.has(hub.id) || packSectionIds.has(hub.id)) error(at, 'Hub id is already a section or reserved route.');
    if (!hasText(hub.title)) error(at, 'Hub needs a "title".');
    if (hub.cover !== undefined && !(repo.sections.has(hub.cover) || packSectionIds.has(hub.cover) || legacyRoutes.has(hub.cover))) error(at, `Hub cover "${hub.cover}" is not a section.`);
    if (![...pack.sections].some(s => s?.parent === hub.id)) error(at, 'A new hub needs at least one section in this pack with that "parent".');
    ids.add(hub.id);
  }
  return ids;
}

function checkCard(card, where, sid, existing, repo, root, error, warn, seenImages) {
  for (const key of Object.keys(card)) if (!CARD_FIELDS.has(key)) error(where, `Unknown card field "${key}" (the importer rejects it). Allowed: ${[...CARD_FIELDS].join(', ')}.`);
  if (card.status !== undefined && !['draft', 'published'].includes(card.status)) error(where, '"status" must be "draft" or "published".');
  const isRevision = repo.cardSection.get(card.id) === sid;
  const draft = card.status === 'draft' || existing?.status === 'draft';
  for (const key of ['title', 'description', 'narration', 'fact']) {
    if (card[key] !== undefined && !hasText(card[key])) error(where, `"${key}" is empty.`);
  }
  if (card.source !== undefined && !httpsUrl(card.source)) error(where, '"source" must be an HTTPS URL without credentials.');
  if (!isRevision && !draft) {
    for (const key of ['title', 'description', 'narration']) if (card[key] === undefined) error(where, `New card is missing "${key}".`);
    if (card.source === undefined) error(where, 'New card is missing "source" (HTTPS page supporting the description).');
    if (card.image === undefined) error(where, 'New card has no "image"; the build would skip it.');
  }
  if (hasText(card.narration)) {
    const words = wordCount(card.narration);
    if (words < NARRATION.warnBelow) warn(where, `Narration is ${words} words, too short to explain anything (warns below ${NARRATION.warnBelow}).`, 'narration');
    else if (words > NARRATION.warnAbove) warn(where, `Narration is ${words} words; one picture holds ${NARRATION.warnAbove} (about 25 s). Shorten it, or make this topic a story with one picture per scene.`, 'narration');
  }
  if (card.image === undefined) return;
  const img = card.image;
  if (!isObject(img)) { error(where, '"image" must be an object.'); return; }
  const at = where + ' image';
  for (const key of Object.keys(img)) if (!IMAGE_FIELDS.has(key)) warn(at, `Unknown image field "${key}" is stored but not used.`);
  const hasDownload = img.download !== undefined, hasFile = img.file !== undefined;
  if (hasDownload === hasFile) error(at, 'Provide exactly one of "download" (URL) or "file" (checked-in WebP under dist/media).');
  // Commons downloads get their credit page and "Author, License" credit from Commons at build time.
  const fromCommons = typeof img.download === 'string' && httpsUrl(img.download) && commonsTitle(httpsUrl(img.download));
  for (const key of ['alt', 'source', 'credit']) {
    if (img[key] === undefined && (isRevision || (fromCommons && key !== 'alt'))) continue;
    if (!hasText(img[key])) error(at, `"${key}" is required and must be non-empty text${key === 'alt' ? '' : ' (it is filled automatically only for Wikimedia Commons downloads)'}.`);
  }
  if (img.source !== undefined && hasText(img.source) && !httpsUrl(img.source)) error(at, '"source" (image credit page) must be an HTTPS URL without credentials.');
  if (hasDownload) {
    const url = hasText(img.download) ? httpsUrl(img.download) : null;
    if (!url) error(at, '"download" must be an HTTPS URL.');
    else if (['commons.wikimedia.org', 'upload.wikimedia.org'].includes(url.hostname) && !commonsTitle(url)) {
      if (url.hostname === 'commons.wikimedia.org') error(at, '"download" must be a Commons file page (https://commons.wikimedia.org/wiki/File:...) or Special:FilePath URL.');
    } else if (!commonsTitle(url)) {
      const last = url.pathname.split('/').pop();
      if (/\.(?:html?|php|aspx?)$/i.test(last) || url.pathname.endsWith('/')) error(at, '"download" looks like a web page, not an image file; use the direct image URL.');
      else if (!/\.(?:jpe?g|png|webp|avif)$/i.test(last)) warn(at, '"download" does not end in an image extension; it must serve a JPEG, PNG, WebP or AVIF.');
    }
  }
  if (hasFile) {
    if (typeof img.file !== 'string' || !LOCAL_WEBP.test(img.file)) error(at, '"file" must look like media/<folder>/<name>.webp (lowercase letters, digits, - and _).');
    else { const problem = checkLocalImage(root, img.file); if (problem) error(at, problem); }
  }
  if (hasText(img.credit) && img.credit.trim() !== 'Credit to be confirmed') {
    const credit = img.credit.trim();
    const kind = licenseOf(credit);
    if (kind === null) warn(at, `Credit "${credit.slice(0, 70)}" does not name a recognised license (CC0, public domain, CC BY, CC BY-SA, CC BY-NC...).`);
    else if (kind === 'restricted') warn(at, `Credit "${credit.slice(0, 70)}" uses a no-derivatives license; resized images may not be allowed.`);
    if (/see (?:the )?linked file|see linked/i.test(credit)) warn(at, 'Credit defers to the linked page instead of naming the license.');
    if (credit.replace(/\b(?:CC0|CC[ -]BY(?:-NC)?(?:-SA)?|[0-9.]+|public domain|licen[cs]e[d]?|resized.*)\b/gi, '').replace(/[^a-z]/gi, '').length < 3) warn(at, 'Credit seems to name no author; give the author and license.');
  }
  const key = hasFile && typeof img.file === 'string' ? img.file : hasDownload && typeof img.download === 'string' ? img.download : null;
  if (key) {
    if (seenImages.has(key) && seenImages.get(key) !== card.id) warn(at, `Same image is already used by card ${seenImages.get(key)} in this pack.`);
    else seenImages.set(key, card.id);
  }
}

function checkPlan(file, name, root, repo, seenCards, pack, error, warn) {
  if (!repo.plan) return;
  const planned = repo.plan.filter(p => stemOf(p.packPath) === stemOf(name)).map(p => ({ id: p.id, section: p.sectionId, cards: p.cards }));
  if (!planned.length) return;
  for (const t of planned) {
    const want = new Set(t.cards);
    const missing = t.cards.filter(id => !seenCards.has(id));
    const extra = [...seenCards.keys()].filter(id => !want.has(id));
    if (missing.length) warn(name, `Plan entry ${t.id} lists ${missing.length} card(s) missing from this pack: ${missing.join(', ')}. The release check requires every committed or finished topic.`);
    if (extra.length) warn(name, `${extra.length} card(s) are not in the plan entry ${t.id}: ${extra.join(', ')}.`);
    for (const id of t.cards) {
      const sid = seenCards.get(id);
      if (sid && sid !== t.section) error(`card ${id}`, `Planned for section "${t.section}" but placed in "${sid}".`);
    }
  }
}

export function checkAll(files, root = defaultRoot) {
  const repo = loadRepo(root);
  // Gather card IDs of every pack for cross-pack collision checks.
  const allPacks = listPackFiles(root).map(f => ({ file: f, cards: packCardSections(f) }));
  for (const f of files) if (!allPacks.some(p => p.file === f)) allPacks.push({ file: f, cards: packCardSections(f) });
  return files.map(f => checkPack(f, root, repo, allPacks));
}

function main() {
  const args = process.argv.slice(2);
  const strict = args.includes('--strict');
  const verbose = args.includes('--verbose');
  const named = args.filter(a => !a.startsWith('--')).map(a => resolve(a));
  const files = named.length ? named : listPackFiles(defaultRoot);
  let errorCount = 0, warnCount = 0;
  for (const result of checkAll(files)) {
    errorCount += result.errors.length; warnCount += result.warnings.length;
    console.log(`${result.errors.length ? 'FAIL' : 'ok  '} ${result.file}: ${result.errors.length} error(s), ${result.warnings.length} warning(s)`);
    for (const e of result.errors) console.log(`  ERROR   ${e.where}: ${e.message}`);
    const grouped = result.warnings.filter(w => w.group && !verbose);
    for (const w of result.warnings.filter(w => !w.group || verbose)) console.log(`  warning ${w.where}: ${w.message}`);
    if (grouped.length) console.log(`  warning ${grouped.length} card(s) have narration outside ${NARRATION.warnBelow}-${NARRATION.warnAbove} words (one picture's budget); first: ${grouped.slice(0, 3).map(w => w.where.replace('card ', '')).join(', ')}. Use --verbose to list all.`);
  }
  console.log(`\nChecked ${files.length} pack(s): ${errorCount} error(s), ${warnCount} warning(s).`);
  if (!files.length) console.log('No packs found.');
  process.exitCode = errorCount || (strict && warnCount) ? 1 : 0;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) main();
