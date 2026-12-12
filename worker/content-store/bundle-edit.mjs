// Pure edits of generated browser data bundles (atlas-content.js, stories-data.js), shared by the
// Node publisher (scripts/atlas-content-delta.mjs) and the Worker's content manager removal route.

// Reads one generated `<name> = <JSON>;` declaration and returns its value with a formatter that
// writes a new value back in the generator's layout, leaving every other declaration as it was.
export function dataBinding(source, name, shape = 'array') {
  const value = shape === 'array' ? '\\[[\\s\\S]*?\\n\\]' : '\\{\\}|\\{[\\s\\S]*?\\n\\}';
  const expression = new RegExp('^(' + name + ' = )(' + value + ');$', 'm');
  const match = expression.exec(source);
  if (!match) throw new Error('Unrecognized generated data format.');
  const items = JSON.parse(match[2]);
  return {items, format: (value = items) => source.slice(0, match.index) +
    match[1] + JSON.stringify(value, null, 2) + ';' + source.slice(match.index + match[0].length)};
}

export const removableKinds = {card: '/atlas-content.js', story: '/stories-data.js'};
export const maxRemovals = 200;
const itemId = /^[a-z0-9][a-z0-9-]{0,95}$/;

export class RemovalError extends Error {}

// Removes cards or stories by ID. Returns the new bundle text and what was removed (with its place),
// so the removal can be logged and undone. A shelf left empty is dropped; a section left with no
// cards is refused, because routes, hubs and links point at sections (that is a structure change).
export function removeItems(source, kind, ids) {
  if (!Object.hasOwn(removableKinds, kind)) throw new RemovalError('Only cards and stories can be removed here.');
  if (!Array.isArray(ids) || !ids.length || ids.length > maxRemovals || new Set(ids).size !== ids.length ||
      ids.some(id => typeof id !== 'string' || !itemId.test(id))) {
    throw new RemovalError('Supply between 1 and ' + maxRemovals + ' distinct item IDs.');
  }
  const wanted = new Set(ids);
  const removed = [];
  if (kind === 'story') {
    const binding = dataBinding(source, 'window\\.WonderStoryData');
    const kept = binding.items.filter(item => {
      if (!wanted.has(item.id)) return true;
      removed.push({id: item.id, item});
      return false;
    });
    missing(wanted, removed);
    return {source: binding.format(kept), removed};
  }
  const binding = dataBinding(source, 'const atlasContentSections');
  for (const section of binding.items) {
    let touched = false;
    for (const shelf of section.shelves) {
      shelf.cards = shelf.cards.filter(card => {
        if (!wanted.has(card.id)) return true;
        removed.push({id: card.id, section: section.id, shelf: shelf.title, item: card});
        touched = true;
        return false;
      });
    }
    if (!touched) continue;
    section.shelves = section.shelves.filter(shelf => shelf.cards.length);
    const left = section.shelves.flatMap(shelf => shelf.cards.map(card => card.id));
    if (!left.length) {
      throw new RemovalError('Removing these would leave section ' + section.id +
        ' with no cards. Remove the section with a structure change instead.');
    }
    const featured = (section.featured ?? []).filter(id => left.includes(id));
    section.featured = featured.length ? featured : left.slice(0, 3);
  }
  missing(wanted, removed);
  return {source: binding.format(), removed};
}

function missing(wanted, removed) {
  const found = new Set(removed.map(entry => entry.id));
  const absent = [...wanted].filter(id => !found.has(id));
  if (absent.length) throw new RemovalError('Not in the live release: ' + absent.slice(0, 5).join(', '));
}
