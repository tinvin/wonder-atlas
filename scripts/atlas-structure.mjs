import {compileTaxonomy,reservedRoutes} from './taxonomy.mjs';

const slug = /^[a-z0-9][a-z0-9-]{0,95}$/;
const title = value=>typeof value==='string' && !!value.trim();
function require(value,message) {
  if (!value) throw new Error(message);
}

export function updateStructure(taxonomy,sections,structure={},newIds=new Set()) {
  const existing = new Set(sections.map(section=>section.id));
  const hubs = new Map(taxonomy.hubs.map(hub=>[hub.id,hub]));
  const removals = structure.removeSections ?? [];
  require(Array.isArray(removals),'removeSections must be a list.');
  const removed = new Set(removals.map(removal=>removal?.id));
  const legacy = Object.keys(taxonomy.parents).filter(id=>!existing.has(id) && !hubs.has(id) && !removed.has(id));
  const placements = new Map(Object.entries(taxonomy.parents));
  const edits = new Map();
  for (const hub of structure.hubs ?? []) {
    require(hub && slug.test(hub.id) && !reservedRoutes.has(hub.id) &&
      !legacy.includes(hub.id) && !existing.has(hub.id), 'Invalid hub ID.');
    const {id,parent,order,...values} = hub;
    const next = {...hubs.get(id),...values,id};
    require(title(next.title) && typeof next.cover==='string','A hub needs a title and a content cover.');
    hubs.set(id,next);
    if (!placements.has(id)) placements.set(id,null);
    edits.set(id,{parent,order});
  }
  for (const section of sections) {
    if (!newIds.has(section.id)) continue;
    require(section.shelves.some(shelf=>shelf.cards.length),'A new section needs at least one card.');
    placements.set(section.id,section.parent ?? null);
    edits.set(section.id,{order:section.order});
  }
  const titles = {...taxonomy.titles};
  for (const route of structure.routes ?? []) {
    require(route && placements.has(route.id),'Unknown route in structure update.');
    const {id,parent,order,title:name} = route;
    if (name!==undefined) {
      require(title(name),'A route title cannot be empty.');
      if (hubs.has(id)) hubs.get(id).title=name;
      else titles[id]=name;
      const section = sections.find(value=>value.id===id);
      if (section) section.title=name;
    }
    edits.set(id,{...edits.get(id),...(parent===undefined?{}:{parent}),...(order===undefined?{}:{order})});
  }
  const groups = new Map([[null,[...taxonomy.roots]],...Object.entries(taxonomy.children).map(([id,ids])=>[id,[...ids]])]);
  for (const [id,{parent,order}] of edits) {
    require(order===undefined || Number.isSafeInteger(order) && order>=0,'Route order must be a non-negative position.');
    if (parent!==undefined) {
      require(parent===null || placements.has(parent),'Unknown parent in structure update.');
      placements.set(id,parent);
    }
    const original = [...groups.values()].find(items=>items.includes(id));
    const group = groups.get(placements.get(id)) ?? [];
    if (original!==group || order!==undefined) {
      if (original) original.splice(original.indexOf(id),1);
      group.splice(order ?? group.length,0,id);
      groups.set(placements.get(id),group);
    }
  }
  const titlesAfter = {...titles};
  const layouts = {...taxonomy.shelves};
  // Reorders or retitles the shelves of an older route: [{title, from:[source shelf names]}].
  for (const [route,layout] of Object.entries(structure.legacyShelves ?? {})) {
    require(Array.isArray(layout) && !removed.has(route),'Invalid shelf layout for '+route+'.');
    layouts[route] = layout;
  }
  const retarget = {};
  for (const {id,redirect} of removals) {
    require(slug.test(id) && removed.size===removals.length && !hubs.has(id) && !newIds.has(id) &&
      taxonomy.parents[id]!==undefined && !existing.has(id),'Only an emptied content section can be removed.');
    require(!groups.get(id)?.length,'Move the child routes of '+id+' before removing it.');
    require(typeof redirect==='string' && redirect!==id && placements.has(redirect) && !removed.has(redirect),
      'Removing '+id+' needs a redirect to a route that stays.');
    const group = groups.get(placements.get(id));
    if (group?.includes(id)) group.splice(group.indexOf(id),1);
    placements.delete(id);
    groups.delete(id);
    delete titlesAfter[id];
    delete layouts[id];
    retarget[id] = redirect;
  }
  for (const section of sections) section.parent=placements.get(section.id) ?? null;
  for (const change of structure.shelves ?? []) {
    const section = sections.find(value=>value.id===change?.section);
    const shelf = section?.shelves.find(value=>value.title===change.name);
    require(shelf,'Unknown shelf in structure update.');
    if (change.title!==undefined) {
      require(title(change.title) && !section.shelves.some(value=>value!==shelf && value.title===change.title),
        'Shelf title must be non-empty and unique.');
      shelf.title=change.title;
    }
    if (change.order!==undefined) {
      require(Number.isSafeInteger(change.order) && change.order>=0,'Shelf order must be a non-negative position.');
      section.shelves.splice(section.shelves.indexOf(shelf),1);
      section.shelves.splice(change.order,0,shelf);
    }
  }
  const aliases = {...taxonomy.aliases};
  for (const [alias,target] of Object.entries(aliases)) {
    if (retarget[target]) aliases[alias] = retarget[target];
  }
  for (const [id,redirect] of Object.entries(retarget)) aliases[id] = retarget[redirect] ?? redirect;
  for (const [id,target] of Object.entries(structure.aliases ?? {})) {
    require(slug.test(id) && typeof target==='string','Invalid route alias.');
    Object.defineProperty(aliases,id,{value:target,enumerable:true,configurable:true,writable:true});
  }
  return compileTaxonomy({legacy,hubs:[...hubs.values()],titles:titlesAfter,aliases,shelves:layouts,rootOrder:groups.get(null),
    children:Object.fromEntries([...groups].filter(([id])=>id!==null))},sections);
}
