// The content roadmap, stored as one small file per item so a claim or status change rewrites
// about 1 KB instead of the whole plan:
//   roadmap/series.json            shared notes for tranche series (nature, making, ...)
//   roadmap/tranches/<id>.json     open card tranches        roadmap/archive/tranches/<id>.json  finished
//   roadmap/stories.json           story backlog notes       roadmap/stories/<id>.json / archive/stories/<id>.json
//   roadmap/features.json          feature backlog notes     roadmap/features/<id>.json
//   roadmap/INDEX.md               generated one-line-per-item overview (do not edit)
//
// CLI:
//   node scripts/roadmap.mjs check            validate everything (part of npm test)
//   node scripts/roadmap.mjs index            regenerate roadmap/INDEX.md
//   node scripts/roadmap.mjs sync [options]   CI only: record delivery and verification (see below)
import { existsSync, mkdirSync, readFileSync, readdirSync, renameSync, writeFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { runInNewContext } from 'node:vm';
import { STORY_ONLY_HUBS } from './picture-budget.mjs';
import { formatJson, readStory, slugify, stemOf } from './sources.mjs';

const defaultRoot = fileURLToPath(new URL('..', import.meta.url));
const SLUG = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const RUN = /^https:\/\/github\.com\/tinvin\/wonder-atlas\/actions\/runs\/[0-9]+$/;
const STATUSES = ['planned', 'claimed', 'committed', 'finished'];
const readJson = file => JSON.parse(readFileSync(file, 'utf8'));
const writeJson = (file, value) => writeFileSync(file, formatJson(value) + '\n');
const listJson = dir => (existsSync(dir) ? readdirSync(dir).filter(n => n.endsWith('.json')).sort().map(n => join(dir, n)) : []);

// Topics are "Title" (card ID <sectionId>-<slug>) or {"cardId", "title"}.
export function topicsOf(tranche) {
  return (tranche.topics ?? []).map(t => (typeof t === 'string' ? { cardId: tranche.sectionId + '-' + slugify(t), title: t } : t));
}

export function loadRoadmap(root = defaultRoot) {
  const dir = join(root, 'roadmap');
  const items = (sub, kind) => [
    ...listJson(join(dir, sub)).map(file => ({ ...readJson(file), _file: file, _kind: kind })),
    ...listJson(join(dir, 'archive', sub)).map(file => ({ ...readJson(file), _file: file, _kind: kind, _archived: true }))
  ];
  const meta = name => (existsSync(join(dir, name + '.json')) ? readJson(join(dir, name + '.json')) : {});
  return {
    root,
    series: meta('series'),
    tranches: items('tranches', 'tranche'),
    stories: { ...meta('stories'), items: items('stories', 'story') },
    features: { ...meta('features'), items: items('features', 'feature') }
  };
}

// Every pack plan: tranches and their enhancements, as {id, sectionId, packPath, cards, owner}.
export function packPlans(roadmap) {
  const plans = [];
  for (const t of roadmap.tranches) {
    plans.push({ id: t.id, sectionId: t.sectionId, parent: t.parent, packPath: t.packPath, cards: topicsOf(t).map(x => x.cardId), status: t.status, owner: t });
    for (const e of t.enhancements ?? []) plans.push({ id: e.id, sectionId: t.sectionId, parent: t.parent, packPath: e.packPath, cards: e.cardIds ?? [], status: e.status, owner: e, enhancement: true, tranche: t });
  }
  return plans;
}

// The pack file on disk for a plan: its packPath, or the same name with the other extension.
export function packFileFor(root, packPath) {
  for (const candidate of [packPath, stemOf(packPath) + '.json', stemOf(packPath) + '.md']) {
    if (candidate && existsSync(join(root, candidate))) return candidate;
  }
  return null;
}

// Tranches whose cards must be in the published catalog: delivered ones, and any whose pack exists.
export function deliveredPlans(roadmap) {
  return packPlans(roadmap).filter(p => ['committed', 'finished'].includes(p.status) || packFileFor(roadmap.root, p.packPath));
}

// ---------- check ----------

const timestamp = v => typeof v === 'string' && v.endsWith('Z') && !Number.isNaN(Date.parse(v));

export function validate(roadmap) {
  const errors = [];
  const need = (ok, message) => { if (!ok) errors.push(message); };
  const rel = file => relative(roadmap.root, file);
  const tracked = (item, where, kind) => {
    need(STATUSES.includes(item.status), `${where}: unknown status "${item.status}".`);
    if (item.claim != null) need(typeof item.claim.holder === 'string' && item.claim.holder.trim() && timestamp(item.claim.claimedAt), `${where}: a claim needs a holder and a UTC claimedAt timestamp.`);
    if (item.status === 'claimed') need(item.claim != null, `${where}: record who claimed it in "claim".`);
    if (item.status === 'planned') need(item.claim == null && item.delivery == null, `${where}: a planned item has no claim or delivery.`);
    if (['committed', 'finished'].includes(item.status)) need(item.delivery != null, `${where}: delivery evidence is missing.`);
    if (item.delivery != null) {
      need(/^[0-9a-f]{40}$/.test(item.delivery.commit ?? ''), `${where}: delivery.commit must be a full commit SHA.`);
      need(item.delivery.runUrl == null || RUN.test(item.delivery.runUrl), `${where}: delivery.runUrl must be a Wonder Atlas Actions run link.`);
      need(item.status !== 'finished' || timestamp(item.delivery.verifiedAt), `${where}: record delivery.verifiedAt.`);
    }
    if (kind && item._file) {
      const archived = !!item._archived;
      need(archived === (item.status === 'finished'), `${where}: ${archived ? 'only finished items belong in roadmap/archive/' : 'finished items move to roadmap/archive/'} (${rel(item._file)}).`);
    }
  };
  const ids = new Set(), files = new Set(), cards = new Set();
  for (const t of roadmap.tranches) {
    const where = `tranche ${t.id}`;
    need(SLUG.test(t.id ?? '') && !ids.has(t.id), `Invalid or duplicate tranche id ${t.id}.`);
    ids.add(t.id);
    need(t._file.endsWith(`/${t.id}.json`), `${where}: store it as ${t.id}.json.`);
    need(SLUG.test(t.sectionId ?? '') && (t.parent == null || SLUG.test(t.parent)), `${where}: invalid sectionId or parent.`);
    need(t.series === undefined || roadmap.series[t.series], `${where}: unknown series "${t.series}" (see roadmap/series.json).`);
    need(!STORY_ONLY_HUBS.includes(t.parent) && !STORY_ONLY_HUBS.includes(t.series), `${where}: ${t.parent} holds stories, not cards. A process needs several photos, so plan it in roadmap/stories/.`);
    tracked(t, where, 'tranche');
    need(t.status === 'planned' || topicsOf(t).length, `${where}: fill in the topics before claiming.`);
    for (const plan of [{ packPath: t.packPath }, ...(t.enhancements ?? [])]) {
      need(/^content\/packs\/[a-z0-9]+(?:-[a-z0-9]+)*\.(?:json|md)$/.test(plan.packPath ?? '') && !files.has(stemOf(plan.packPath)), `${where}: expected a unique content/packs/<name>.json or .md packPath.`);
      files.add(stemOf(plan.packPath));
    }
    for (const e of t.enhancements ?? []) tracked(e, `${where} enhancement ${e.id}`);
    for (const topic of t.topics ?? []) {
      need(typeof topic === 'string' ? topic.trim() : topic && typeof topic.title === 'string' && topic.title.trim(), `${where}: every topic needs a title.`);
    }
    for (const { cardId } of topicsOf(t)) {
      need(SLUG.test(cardId ?? '') && cardId.length <= 96 && !cards.has(cardId), `${where}: invalid or duplicate card id ${cardId}.`);
      cards.add(cardId);
    }
  }
  const storyIds = new Set();
  for (const s of roadmap.stories.items) {
    need(SLUG.test(s.id ?? '') && !storyIds.has(s.id) && s._file.endsWith(`/${s.id}.json`), `Invalid, duplicate or misnamed story idea ${s.id}.`);
    storyIds.add(s.id);
    need(typeof s.title === 'string' && s.title.trim(), `story ${s.id}: needs a title.`);
    tracked(s, `story ${s.id}`, 'story');
  }
  const featureIds = new Set(), milestones = new Set();
  for (const f of roadmap.features.items) {
    need(SLUG.test(f.id ?? '') && !featureIds.has(f.id) && f._file.endsWith(`/${f.id}.json`), `Invalid, duplicate or misnamed feature ${f.id}.`);
    featureIds.add(f.id);
    for (const m of f.milestones ?? []) {
      need(SLUG.test(m.id ?? '') && !milestones.has(m.id), `Invalid or duplicate milestone ${m.id}.`);
      milestones.add(m.id);
      need(STATUSES.includes(m.status), `${m.id}: unknown status.`);
      need(m.scope && m.acceptance, `${m.id}: needs scope and acceptance criteria.`);
    }
  }
  for (const f of roadmap.features.items) for (const m of f.milestones ?? []) {
    for (const d of m.dependencies ?? []) need(milestones.has(d), `${m.id}: unknown dependency ${d}.`);
  }
  return { errors, counts: { tranches: ids.size, cards: cards.size, stories: storyIds.size, features: featureIds.size } };
}

// ---------- index ----------

export function renderIndex(roadmap) {
  const lines = ['# Roadmap index', '', 'Generated by `node scripts/roadmap.mjs index` (CI keeps it current). Do not edit.', ''];
  const row = (...cells) => '| ' + cells.join(' | ') + ' |';
  const open = roadmap.tranches.filter(t => t.status !== 'finished');
  lines.push('## Open card tranches', '', row('id', 'status', 'section (parent)', 'cards', 'title'), row('---', '---', '---', '---', '---'));
  for (const t of open) lines.push(row(t.id, t.status, `${t.sectionId} (${t.parent ?? '—'})`, topicsOf(t).length, t.title));
  const openStories = roadmap.stories.items.filter(s => s.status !== 'finished');
  lines.push('', '## Open story ideas', '', row('id', 'status', 'priority', 'title'), row('---', '---', '---', '---'));
  for (const s of openStories.sort((a, b) => (a.priority ?? 99) - (b.priority ?? 99))) lines.push(row(s.id, s.status, s.priority ?? '', s.title));
  lines.push('', '## Features', '', row('id', 'milestones (status)', 'title'), row('---', '---', '---'));
  for (const f of roadmap.features.items) lines.push(row(f.id, (f.milestones ?? []).map(m => `${m.id} (${m.status})`).join(', '), f.title ?? ''));
  const done = roadmap.tranches.filter(t => t.status === 'finished').map(t => t.id);
  const doneStories = roadmap.stories.items.filter(s => s.status === 'finished').map(s => s.id);
  lines.push('', `Finished (in roadmap/archive/): ${done.length} tranches (${done.join(', ')}); ${doneStories.length} stories (${doneStories.join(', ')}).`, '');
  return lines.join('\n');
}

// ---------- sync (CI) ----------
// After a build of <release> is published, record what it delivered:
//   committed: the pack/story is in the published catalog; delivery.commit is the last commit that changed it.
//   finished:  as committed, and the live verification job passed (--verified); the file moves to roadmap/archive/.
// Options: --release <sha> --run-url <url> --verified true|false --dist <dir with atlas-content.js and stories-data.js>

function catalogFrom(dist) {
  const { sections, taxonomy } = runInNewContext(readFileSync(join(dist, 'atlas-content.js'), 'utf8') + '\n({sections:atlasContentSections,taxonomy:atlasTaxonomy});');
  const cards = new Map();
  for (const s of sections) for (const shelf of s.shelves) for (const c of shelf.cards) cards.set(c.id, { card: c, section: s.id });
  const context = { window: {} };
  if (existsSync(join(dist, 'stories-data.js'))) runInNewContext(readFileSync(join(dist, 'stories-data.js'), 'utf8'), context);
  return { cards, taxonomy, stories: new Set((context.window.WonderStoryData ?? []).map(s => s.id)) };
}

function lastCommit(root, release, path) {
  try {
    return execFileSync('git', ['log', '-1', '--format=%H', release, '--', path], { cwd: root, encoding: 'utf8' }).trim() || null;
  } catch { return null; }
}

function clean(item) {
  const out = {};
  for (const [k, v] of Object.entries(item)) if (!k.startsWith('_')) out[k] = v;
  return out;
}

export function sync(roadmap, { release, runUrl, verified, dist, now = new Date().toISOString(), commitOf = (p) => lastCommit(roadmap.root, release, p) }) {
  const catalog = catalogFrom(dist);
  const changes = [];
  const record = (item, path, missing, count) => {
    const commit = commitOf(path);
    if (!commit) return false;
    const ok = !missing.length;
    const before = JSON.stringify(clean(item));
    item.delivery = { ...(item.delivery ?? {}), commit, runUrl, releaseCommit: release };
    if (ok && verified) {
      item.status = 'finished';
      item.delivery.verifiedAt = now;
      item.note = `CI verified ${count} item(s) live in release ${release.slice(0, 7)}: catalog, images, credits, narration and navigation.`;
    } else {
      item.status = 'committed';
      delete item.delivery.verifiedAt;
      const why = ok ? 'live verification did not pass; see the run.' : `missing from the published catalog: ${missing.join(', ')}.`;
      item.note = `CI: ${path} is in release ${release.slice(0, 7)} but ${why}` + (item.note && !/^CI\b/.test(item.note) ? ' ' + item.note : '');
    }
    return JSON.stringify(clean(item)) !== before;
  };
  for (const t of roadmap.tranches) {
    if (t.status === 'finished') continue;
    let changed = false;
    for (const e of t.enhancements ?? []) {
      if (e.status === 'finished') continue;
      const file = packFileFor(roadmap.root, e.packPath);
      if (file) changed = record(e, file, (e.cardIds ?? []).filter(id => catalog.cards.get(id)?.section !== t.sectionId), (e.cardIds ?? []).length) || changed;
    }
    const file = packFileFor(roadmap.root, t.packPath);
    if (file) {
      const topics = topicsOf(t);
      const missing = topics.filter(x => catalog.cards.get(x.cardId)?.section !== t.sectionId).map(x => x.cardId);
      changed = record(t, file, missing, topics.length) || changed;
    }
    if (changed) changes.push(t);
  }
  for (const s of roadmap.stories.items) {
    if (s.status === 'finished') continue;
    const file = ['.json', '.md'].map(ext => `content/stories/${s.id}${ext}`).find(p => existsSync(join(roadmap.root, p)));
    // A draft is kept out of the release on purpose; it is not a delivery.
    if (file && readStory(join(roadmap.root, file)).draft) continue;
    if (file && record(s, file, catalog.stories.has(s.id) ? [] : [s.id], 1)) changes.push(s);
  }
  for (const item of changes) {
    const kindDir = item._kind === 'story' ? 'stories' : 'tranches';
    const target = item.status === 'finished' ? join(roadmap.root, 'roadmap', 'archive', kindDir, item.id + '.json') : item._file;
    if (target !== item._file) { mkdirSync(join(target, '..'), { recursive: true }); renameSync(item._file, target); }
    writeJson(target, clean(item));
    item._file = target;
    item._archived = item.status === 'finished';
  }
  return changes.map(i => `${i._kind} ${i.id}: ${i.status}`);
}

// ---------- CLI ----------

function main() {
  const [command, ...rest] = process.argv.slice(2);
  const option = name => { const i = rest.indexOf('--' + name); return i >= 0 ? rest[i + 1] : undefined; };
  const root = resolve(option('root') ?? defaultRoot);
  const roadmap = loadRoadmap(root);
  if (command === 'check') {
    const { errors, counts } = validate(roadmap);
    if (errors.length) { console.error('Invalid roadmap:\n  ' + errors.join('\n  ')); process.exitCode = 1; return; }
    console.log(`Validated ${counts.tranches} tranches (${counts.cards} cards), ${counts.stories} story ideas and ${counts.features} features.`);
  } else if (command === 'index') {
    writeFileSync(join(root, 'roadmap', 'INDEX.md'), renderIndex(roadmap));
    console.log('Wrote roadmap/INDEX.md');
  } else if (command === 'sync') {
    const release = option('release'), runUrl = option('run-url'), dist = resolve(option('dist') ?? join(root, 'dist'));
    if (!/^[0-9a-f]{40}$/.test(release ?? '') || !RUN.test(runUrl ?? '')) throw new Error('sync needs --release <sha> and --run-url <actions run url>.');
    const changed = sync(roadmap, { release, runUrl, verified: option('verified') === 'true', dist });
    writeFileSync(join(root, 'roadmap', 'INDEX.md'), renderIndex(roadmap));
    const { errors } = validate(loadRoadmap(root));
    if (errors.length) throw new Error('Sync produced an invalid roadmap:\n  ' + errors.join('\n  '));
    console.log(changed.length ? 'Recorded:\n  ' + changed.join('\n  ') : 'No roadmap changes.');
  } else {
    console.error('Usage: node scripts/roadmap.mjs check|index|sync');
    process.exitCode = 2;
  }
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) main();
