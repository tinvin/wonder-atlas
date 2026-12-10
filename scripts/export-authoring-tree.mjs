// Export the files a local compile needs from the active R2 release, so authoring never depends on
// an old checkout: the browser data files, core-data.js, a taxonomy source that lists every live
// route (including legacy ones), and the pronunciation overrides.
// Usage: ATLAS_CONTENT_TOKEN=... node scripts/export-authoring-tree.mjs <directory>
// Run it from the code checkout; it writes <directory>/dist/*.js, <directory>/content/taxonomy.json and
// <directory>/pronunciation.json (use it as ATLAS_PRONUNCIATION_FILE).
import './use-proxy.mjs';
import {mkdir, writeFile} from 'node:fs/promises';
import {dirname, join, resolve} from 'node:path';
import {client} from './atlas-storage.mjs';

const dataFiles = ['images.js','expansion-photos.js','expansion.js','astro-data.js','atlas-volume2.js','atlas-volume2-art.js',
  'immune-data.js','immune-art.js','astro-photos.js','quiz-data.js','quiz-volume2.js','immune-quiz.js','quiz-art.js','quiz-bank.js','core-data.js','atlas-content.js','scale-data.js','cutaway-data.js','how-it-works-data.js'];

export function assignment(code, name) {
  const marker = 'const ' + name + ' = ', start = code.indexOf(marker);
  if (start < 0) throw new Error('Missing ' + name + ' in atlas-content.js.');
  const end = code.indexOf(';\n', start);
  return JSON.parse(code.slice(start + marker.length, end < 0 ? undefined : end));
}

// Routes the live taxonomy places that are neither published sections nor hubs are legacy routes.
export function taxonomySource(live, sections) {
  const hubs = new Set(live.hubs.map(hub => hub.id)), content = new Set(sections.map(section => section.id));
  const routes = new Set([...live.roots, ...Object.keys(live.parents), ...Object.values(live.children).flat()]);
  return {
    rootOrder: live.roots, hubs: live.hubs, children: live.children, titles: live.titles, shelves: live.shelves,
    aliases: live.aliases, legacy: [...routes].filter(id => !hubs.has(id) && !content.has(id)).sort(),
  };
}

async function save(path, data) {
  await mkdir(dirname(path), {recursive: true});
  await writeFile(path, data);
}

if (import.meta.url === new URL(process.argv[1], 'file:').href) {
  const directory = process.argv[2] && resolve(process.argv[2]);
  if (!directory) throw new Error('Usage: node scripts/export-authoring-tree.mjs <directory>');
  const request = client(process.env.ATLAS_SITE_ORIGIN || 'https://dj-wonder-atlas.vinm286.chatgpt.site', process.env.ATLAS_CONTENT_TOKEN);
  for (const file of dataFiles) {
    const response = await request('browser-preview?path=' + encodeURIComponent('/' + file), {missing: true});
    if (!response) { console.log('skipped ' + file + ' (not in the active release)'); continue; }
    await save(join(directory, 'dist', file), Buffer.from(await response.arrayBuffer()));
  }
  const code = (await (await request('browser-preview?path=%2Fatlas-content.js')).text());
  const source = taxonomySource(assignment(code, 'atlasTaxonomy'), assignment(code, 'atlasContentSections'));
  await save(join(directory, 'content', 'taxonomy.json'), JSON.stringify(source, null, 2) + '\n');
  const pronunciation = (await (await request('records/publisher-pronunciation')).json());
  await save(join(directory, 'pronunciation.json'), JSON.stringify(pronunciation.revision?.document?.data?.entries ?? [], null, 1));
  console.log('Exported to ' + directory + '. Set ATLAS_PRONUNCIATION_FILE=' + join(directory, 'pronunciation.json') + ' when narrating.');
}
