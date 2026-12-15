// Private authoring sources for live card narration.
import {expandPack, parsePackMarkdown} from './sources.mjs';

const sourcePath = /^(?:content\/(?:packs|sections|accepted-packs)|authoring)\/.*\.(md|json)$/;
async function json(request, path) {
  return (await request(path)).json();
}

async function mapLimited(items, read) {
  const results = [];
  let cursor = 0;
  await Promise.all(Array.from({length: 8}, async () => {
    while (cursor < items.length) {
      const index = cursor++;
      results[index] = await read(items[index]);
    }
  }));
  return results.filter(Boolean);
}

export async function pronunciationSources(request) {
  const {records} = await json(request, 'records');
  const archived = await mapLimited(Object.keys(records).filter(id => /^(source|legacy)-/.test(id)), async id => {
    const {revision} = await json(request, 'records/' + id);
    const {data, media} = revision.document;
    if (!sourcePath.test(data?.path ?? '') || !media?.[0]) return null;
    const response = await request('records/' + id + '/media/' + media[0].hash);
    return {name: data.path, source: await response.text()};
  });
  const jobs = [];
  let cursor;
  do {
    const query = new URLSearchParams({state: 'finished', limit: '25'});
    if (cursor) query.set('cursor', cursor);
    const page = await json(request, 'publish-queue?' + query);
    jobs.push(...page.items.filter(job => job.kind === 'card' && job.status === 'published'));
    cursor = page.nextCursor;
  } while (cursor);
  const timestamp = job => job.finishedAt ?? job.submittedAt ?? '';
  jobs.sort((left, right) => timestamp(left).localeCompare(timestamp(right)));
  return archived.concat(await mapLimited(jobs, job => json(request, 'publish-queue/' + job.id + '/source')));
}

export function liveCardScripts(sections, sources) {
  const byId = new Map();
  for (const {name, source} of sources) {
    try {
      const raw = name.endsWith('.md') ? parsePackMarkdown(source) : JSON.parse(source);
      const {pack} = expandPack(raw.shelves ? {sections: [raw]} : raw);
      for (const section of pack.sections) {
        for (const shelf of section.shelves) {
          for (const card of shelf.cards) {
            if (!card.narration?.trim()) continue;
            const key = section.id + '/' + card.id;
            if (!byId.has(key)) byId.set(key, []);
            byId.get(key).push(card);
          }
        }
      }
    } catch {
      // Some historical source files are metadata or predate the current pack grammar.
      // Unmatched live cards are reported by the caller.
    }
  }
  return sections.flatMap(section => section.shelves.flatMap(shelf => shelf.cards.map(item => {
    const versions = byId.get(section.id + '/' + item.id) ?? [];
    const source = versions.findLast(card => ['title', 'description', 'fact'].every(key =>
      String(card[key] ?? '').trim() === String(item[key] ?? '').trim()));
    return {section: section.id, shelf: shelf.title, item, text: source?.narration.trim()};
  })));
}
