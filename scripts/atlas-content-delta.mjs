import {readFile, writeFile} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
import {resolve} from 'node:path';
import {reservedRoutes} from './taxonomy.mjs';
import {updateStructure} from './atlas-structure.mjs';
import {maxBrowserChanges} from '../worker/content-store/browser.mjs';
import {dataBinding} from '../worker/content-store/bundle-edit.mjs';

const itemId = /^[a-z0-9][a-z0-9-]{0,95}$/;

function changeItem(items, change, required) {
  const {id, item} = change;
  if (typeof id !== 'string' || !itemId.test(id)) throw new Error('Invalid item ID.');
  const index = items.findIndex(current => current.id === id);
  if (item === null) {
    if (index < 0) throw new Error('Cannot remove a missing item: ' + id);
    items.splice(index, 1);
    return;
  }
  if (!item || item.id !== id || typeof item.title !== 'string' || !item.title.trim() ||
      !required(item)) throw new Error('Incomplete browser-ready item: ' + id);
  if (index < 0) items.push(item);
  else items[index] = item;
}

export function changesFromBuild(source, kind, changes) {
  if (!Array.isArray(changes) || !changes.length) throw new Error('Choose items from the prepared build.');
  let items;
  if (kind === 'story') {
    items = dataBinding(source, 'window\\.WonderStoryData').items.map(item => [item.id, {item}]);
  } else {
    items = dataBinding(source, 'const atlasContentSections').items.flatMap(section =>
      section.shelves.flatMap(shelf =>
        shelf.cards.map(item => [item.id, {section: section.id, shelf: shelf.title, item}])));
  }
  const byId = new Map(items);
  return changes.map(change => {
    const generated = byId.get(change?.id);
    if (!generated || change.item !== undefined ||
        (change.section !== undefined && change.section !== generated.section) ||
        (change.shelf !== undefined && change.shelf !== generated.shelf)) {
      throw new Error('Reviewed change does not match the prepared build: ' + change?.id);
    }
    return {...change, ...generated};
  });
}

export function updateContent(source, input, publishedAt) {
  const {kind, changes: requested = []} = input;
  if (kind === 'narration') return mergeSupplemental(source, input);
  const changes = publishedAt && Array.isArray(requested) ? requested.map(change =>
    change.item ? {...change, item:{...change.item, updatedAt:publishedAt}} : change) : requested;
  if (!Array.isArray(changes) || (!changes.length && !input.structure) || changes.length > maxBrowserChanges ||
      new Set(changes.map(change => change.id)).size !== changes.length) {
    throw new Error('Supply between 1 and ' + maxBrowserChanges + ' distinct changes.');
  }
  if (kind === 'story') {
    if (input.narration !== undefined) throw new Error('Story narration is part of the story item.');
    const binding = dataBinding(source, 'window\\.WonderStoryData');
    for (const change of changes) changeItem(binding.items, change, item =>
      typeof item.audio === 'string' && Array.isArray(item.scenes) && item.scenes.length > 0);
    return binding.format();
  }
  if (kind !== 'card' && kind !== 'structure') throw new Error('Choose card, story, or structure.');
  const binding = dataBinding(source, 'const atlasContentSections');
  const declarations = input.sections ?? [];
  if (!Array.isArray(declarations)) throw new Error('Invalid new sections.');
  const taxonomy = declarations.length || input.structure
    ? dataBinding(source, 'const atlasTaxonomy', 'object').items : null;
  const newSections = new Set();
  const affected = new Set();
  for (const section of declarations) {
    const {id, title, parent = null, intro = '', order = 100} = section ?? {};
    if (typeof id !== 'string' || !itemId.test(id) || reservedRoutes.has(id) || Object.hasOwn(taxonomy.parents,id) ||
        binding.items.some(current => current.id === id) ||
        typeof title !== 'string' || !title.trim() || typeof intro !== 'string' || !Number.isSafeInteger(order)) {
      throw new Error('Invalid or existing section: ' + id);
    }
    binding.items.push({id, title, parent, intro, order, featured: [], shelves: []});
    newSections.add(id);
  }
  for (const change of changes) {
    const section = binding.items.find(current => current.id === change.section);
    let shelf = section?.shelves.find(current => current.title === change.shelf);
    if (!shelf && section && change.item && (newSections.has(section.id) || change.createShelf === true) &&
        typeof change.shelf === 'string' && change.shelf.trim()) {
      shelf = {title: change.shelf, cards: []};
      section.shelves.push(shelf);
    }
    if (!shelf) throw new Error('No matching section and shelf for ' + change.id);
    for (const group of binding.items) {
      for (const candidate of group.shelves) {
        if (candidate === shelf || !candidate.cards.some(card => card.id === change.id)) continue;
        // A card moves only when the change says so; it leaves its old shelf and keeps its media and narration.
        if (change.move !== true || !change.item) throw new Error('Card is already on another shelf: ' + change.id);
        candidate.cards = candidate.cards.filter(card => card.id !== change.id);
        group.shelves = group.shelves.filter(other => other.cards.length);
        affected.add(group);
      }
    }
    if (change.expectedItem && JSON.stringify(shelf.cards.find(card => card.id === change.id)) !==
        JSON.stringify(change.expectedItem)) {
      throw new Error('Card changed during narration refresh: ' + change.id);
    }
    changeItem(shelf.cards, change, item =>
      typeof item.narrationFile === 'string' && typeof item.description === 'string');
    affected.add(section);
  }
  const retired = new Set((input.structure?.removeSections ?? []).map(removal => removal?.id));
  for (const id of retired) {
    const index = binding.items.findIndex(current => current.id === id);
    const gone = binding.items[index];
    if (!gone || newSections.has(id) || gone.shelves.some(shelf => shelf.cards.length)) {
      throw new Error('A section can be removed only when it has no cards left: ' + id);
    }
    binding.items.splice(index, 1);
    affected.delete(gone);
  }
  for (const section of affected) {
    const ids = section.shelves.flatMap(shelf => shelf.cards.map(card => card.id));
    if (!ids.length) throw new Error('Section needs at least one card: ' + section.id);
    const retained = (section.featured ?? []).filter(id => ids.includes(id));
    section.featured = retained.length ? retained : ids.slice(0, 3);
  }
  const next = taxonomy && updateStructure(taxonomy,binding.items,input.structure,newSections);
  let updated = binding.format();
  if (next) updated = dataBinding(updated, 'const atlasTaxonomy', 'object').format(next);
  return mergeNarration(updated, input.narration, narrationScope(changes, [...affected].map(section => section.id)));
}

const clipFile = /^[a-z0-9][a-z0-9_-]*\.mp3$/;
const narrationMaps = {headings: 'const atlasHeadingNarration', sections: 'const atlasSectionNarration'};
const byKey = ([a], [b]) => a < b ? -1 : a > b ? 1 : 0;

// The spoken labels an update may set: its cards' and shelves' titles, and its sections' intros.
function narrationScope(changes, sectionIds) {
  const headings = new Set();
  for (const change of changes) {
    if (!change.item) continue;
    headings.add(change.item.title);
    headings.add(change.shelf);
  }
  return {headings, sections: new Set(sectionIds)};
}

function mergeNarration(source, narration, scope) {
  if (narration === undefined) return source;
  if (!narration || typeof narration !== 'object' || Array.isArray(narration) ||
      Object.keys(narration).some(key => !Object.hasOwn(narrationMaps, key))) {
    throw new Error('Narration takes headings and sections.');
  }
  for (const [kind, name] of Object.entries(narrationMaps)) {
    const entries = narration[kind] ?? {};
    if (!entries || typeof entries !== 'object' || Array.isArray(entries)) throw new Error('Invalid ' + kind + ' narration.');
    if (!Object.keys(entries).length) continue;
    const binding = dataBinding(source, name, 'object');
    for (const [key, file] of Object.entries(entries)) {
      if (!scope[kind].has(key)) throw new Error('Narration outside this update: ' + key);
      if (typeof file !== 'string' || !clipFile.test(file)) throw new Error('Invalid narration clip for ' + key);
      binding.items[key] = file;
    }
    // The compiler writes heading labels in sorted order; keep it, so a later full build matches.
    source = binding.format(kind === 'headings' ? Object.fromEntries(Object.entries(binding.items).sort(byKey)) : binding.items);
  }
  return source;
}

// Feature narration ({kind:'narration', supplemental:{clipId: file}, narration?:{headings:{label: file},
// sections:{route: file}}}) sets recorded clips in atlasSupplementalNarration, atlasHeadingNarration and
// atlasSectionNarration and changes nothing else. Only feature clip IDs and older catalog clips
// (entry-<track>, as entry-<track>-<script hash>.mp3) are accepted in the supplemental map, and heading and section clips only under the names the feature recorder gives them; entries for
// other clips are kept as they are.
const featureClipId = /^(?:passport|cutaway|scale|qz|reading|voyage|stories|types)-[a-z0-9]+(?:-[a-z0-9]+)*$/;
// The older catalog cards' clips (entry-<track>), recorded again when the pronunciation dictionary changes them.
const legacyClipId = /^entry-(?:0|[1-9][0-9]{0,4})$/, legacyClipFile = /^entry-(?:0|[1-9][0-9]{0,4})-[a-f0-9]{12}\.mp3$/;
const featureTitleFile = {headings: /^heading-[a-f0-9]{12}\.mp3$/, sections: /^section-[a-f0-9]{12}\.mp3$/};
const spokenLabel = label => label.trim() === label && label.length > 0 && label.length <= 300 && !/[\u0000-\u001f]/.test(label);
function mergeSupplemental(source, {changes = [], supplemental = {}, structure, narration = {}, sections}) {
  if (!Array.isArray(changes) || changes.length || structure !== undefined || sections !== undefined) {
    throw new Error('Feature narration changes only recorded clips.');
  }
  const plain = value => value && typeof value === 'object' && !Array.isArray(value);
  if (!plain(supplemental) || !plain(narration) || Object.keys(narration).some(key => !Object.hasOwn(narrationMaps, key)) ||
      Object.values(narration).some(entries => !plain(entries))) throw new Error('Feature narration changes only recorded clips.');
  const entries = Object.entries(supplemental);
  const total = entries.length + Object.values(narration).reduce((n, map) => n + Object.keys(map).length, 0);
  if (!total || total > maxBrowserChanges) {
    throw new Error('Supply between 1 and ' + maxBrowserChanges + ' feature clips.');
  }
  if (entries.length) {
    const binding = dataBinding(source, 'const atlasSupplementalNarration', 'object');
    for (const [id, file] of entries) {
      const legacy = legacyClipId.test(id);
      if (!legacy && !featureClipId.test(id)) throw new Error('Not a feature clip: ' + id);
      if (typeof file !== 'string' || !(legacy ? legacyClipFile.test(file) && file.startsWith(id + '-') : clipFile.test(file))) {
        throw new Error('Invalid narration clip for ' + id);
      }
      binding.items[id] = file;
    }
    source = binding.format();
  }
  for (const [kind, name] of Object.entries(narrationMaps)) {
    const map = Object.entries(narration[kind] ?? {});
    if (!map.length) continue;
    for (const [key, file] of map) {
      if (kind === 'headings' ? !spokenLabel(key) : !itemId.test(key)) throw new Error('Invalid ' + kind + ' narration key: ' + key);
      if (typeof file !== 'string' || !featureTitleFile[kind].test(file)) throw new Error('Invalid narration clip for ' + key);
    }
    const binding = dataBinding(source, name, 'object');
    for (const [key, file] of map) binding.items[key] = file;
    // The compiler writes heading labels in sorted order; keep it, so a later full build matches.
    source = binding.format(kind === 'headings' ? Object.fromEntries(Object.entries(binding.items).sort(byKey)) : binding.items);
  }
  return source;
}

// Spoken titles for the selected cards and shelves, and intros for new sections, from a local build.
export function narrationFromBuild(source, changes, newSections = []) {
  const scope = narrationScope(changes, newSections.map(section => section?.id));
  const result = {};
  for (const [kind, name] of Object.entries(narrationMaps)) {
    const {items} = dataBinding(source, name, 'object');
    result[kind] = Object.fromEntries([...scope[kind]].filter(key => typeof items[key] === 'string')
      .map(key => [key, items[key]]));
  }
  return result;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    const [source, delta, output, extra] = process.argv.slice(2);
    if (!source || !delta || !output || extra || resolve(source) === resolve(output)) {
      throw new Error('Usage: node scripts/atlas-content-delta.mjs <current-script> <delta.json> <new-script>');
    }
    const result = updateContent(await readFile(source, 'utf8'), JSON.parse(await readFile(delta, 'utf8')));
    await writeFile(output, result, {flag: 'wx', mode: 0o600});
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}
