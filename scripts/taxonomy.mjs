import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
export const reservedRoutes = new Set(['earth','gems','space','knights','myths','dinos','immune','top','worlds','galaxy','bots','quiz','immune-quiz','exhibit','earth-cutaway','gem-lamp']);
export const legacyRoutes = new Set(['earth','gems','space','knights','myths','dinos','immune']);
const hasText = value => typeof value==='string' && value.trim().length>0;
function expect(condition,message) { if (!condition) throw new Error(message); }
function reserve(id,ids,context) { expect(typeof id==='string' && /^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(id) && !ids.has(id),'Invalid or duplicate '+context+' '+id); ids.add(id); }

export function compileTaxonomy({rootOrder,hubs,children,titles={},shelves={},aliases={},legacy=legacyRoutes},sections) {
  const hubsById = new Set();
  const hubIds = new Set([...reservedRoutes,...legacy]);
  for (const {id,title} of hubs) {
    reserve(id,hubIds,'taxonomy hub ID');
    expect(hasText(title),id+' needs a hub title.');
    hubsById.add(id);
  }
  const contentRoutes = new Set([...legacy,...sections.map(section=>section.id)]);
  const routes = new Set([...contentRoutes,...hubsById]);
  const parents = new Map();
  const ordered = new Map();
  function place(id,parent) {
    expect(routes.has(id) && (parent===null || routes.has(parent)),id+' has an unknown taxonomy route or parent.');
    expect(!parents.has(id),id+' is listed more than once in the taxonomy.');
    parents.set(id,parent);
    if (!ordered.has(parent)) ordered.set(parent,[]);
    ordered.get(parent).push(id);
  }
  for (const id of rootOrder) place(id,null);
  for (const [parent,ids] of Object.entries(children)) {
    for (const id of ids) place(id,parent);
  }
  for (const {id,parent} of sections) {
    if (!parents.has(id)) place(id,parent);
  }
  for (const id of routes) {
    if (!parents.has(id)) place(id,null);
    const seen = new Set([id]);
    for (let parent = parents.get(id); parent; parent = parents.get(parent)) {
      expect(!seen.has(parent),id+' forms a cycle in the taxonomy.');
      seen.add(parent);
    }
  }
  for (const {id,cover} of hubs) {
    expect(ordered.get(id)?.length,id+' needs at least one child route.');
    expect(contentRoutes.has(cover),id+' needs a cover from an existing content section.');
  }
  for (const [alias,target] of Object.entries(aliases)) {
    expect(!routes.has(alias) && routes.has(target),alias+' has an invalid alias target.');
  }
  for (const [id,title] of Object.entries(titles)) {
    expect(routes.has(id) && hasText(title),id+' has an invalid navigation title.');
  }
  for (const [id,layout] of Object.entries(shelves)) {
    expect(contentRoutes.has(id) && Array.isArray(layout),id+' has an invalid shelf layout.');
    const sources = new Set();
    const labels = new Set();
    for (const shelf of layout) {
      expect(hasText(shelf.title) && !labels.has(shelf.title) && Array.isArray(shelf.from) && shelf.from.length,id+' has an invalid shelf title.');
      labels.add(shelf.title);
      for (const source of shelf.from) {
        expect(hasText(source) && !sources.has(source),id+' repeats a source shelf '+source);
        sources.add(source);
      }
    }
  }
  return {titles,shelves,aliases,hubs,roots:ordered.get(null) ?? [],parents:Object.fromEntries(parents),
    children:Object.fromEntries([...ordered].filter(([parent])=>parent!==null))};
}


// Keep source shelf keys and card IDs stable for content-pack updates and favorites.
export function organizeShelves(original,layout=[]) {
  const used = new Set(layout.flatMap(shelf=>shelf.from));
  const arranged = layout.map(({title,from})=>({title,cards:from.flatMap(name=>original.find(shelf=>shelf.title===name)?.cards ?? [])}));
  return [...arranged,...original.filter(shelf=>!used.has(shelf.title))].filter(shelf=>shelf.cards.length);
}


// content/taxonomy.json plus hubs that content packs declared (content/hubs/<id>.json).
// A pack-declared hub without a cover uses its first child section as the cover.
export function loadTaxonomySource(root,sections=[]) {
  const source = JSON.parse(readFileSync(join(root,'content','taxonomy.json'),'utf8'));
  const dir = join(root,'content','hubs');
  const known = new Set(source.hubs.map(hub=>hub.id));
  for (const name of existsSync(dir) ? readdirSync(dir).filter(file=>file.endsWith('.json')).sort() : []) {
    const hub = JSON.parse(readFileSync(join(dir,name),'utf8'));
    if (known.has(hub.id)) continue;
    const cover = hub.cover ?? sections.find(section=>section.parent===hub.id)?.id;
    source.hubs = [...source.hubs,{id:hub.id,title:hub.title,cover}];
    known.add(hub.id);
  }
  return source;
}
