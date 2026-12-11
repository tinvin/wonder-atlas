// Every line the narrator says, for a pronunciation scan (scripts/pronunciation-scan.py). Prints a JSON array
// of unique strings: feature lines, story scenes and legacy cards from the live release, and card narration
// from the catalog's pack and section sources (the browser projection drops narration text).
// Usage: node scripts/pronunciation-lines.mjs <authoring tree> > lines.json
// The tree comes from export-authoring-tree.mjs, with the code checkout's dist/index.html copied into it.
import {readFileSync} from 'node:fs';
import {featureLines, releaseSources} from './feature-narration.mjs';
import {supplementalNarration} from './supplemental-narration.mjs';

const spokenKeys = new Set(['title', 'intro', 'description', 'fact', 'narration', 'text']);
const sourcePath = /^(?:content\/(?:packs|sections|accepted-packs|hubs)|authoring)\//;

export function sourceLines(text) {
  const lines = [];
  const walk = value => {
    if (Array.isArray(value)) value.forEach(walk);
    else if (value && typeof value === 'object') for (const [key, item] of Object.entries(value)) {
      if (spokenKeys.has(key) && typeof item === 'string') lines.push(item); else walk(item);
    }
  };
  if (/^\s*[{[]/.test(text)) try { walk(JSON.parse(text)); return lines; } catch {}
  for (const raw of text.replace(/^---\n[\s\S]*?\n---\n/, '').split('\n')) {
    const line = raw.trim();
    if (!line || /^(?:https?:|!\[|\||<)/.test(line)) continue;
    const heading = line.match(/^#+\s*(.*)/);
    const field = line.match(/^([a-z-]+):\s*(.*)/);
    if (heading) lines.push(heading[1]);
    else if (field) { if (spokenKeys.has(field[1])) lines.push(field[2]); }
    else lines.push(line);
  }
  return lines;
}

async function main(tree) {
  await import('./use-proxy.mjs');
  const {client} = await import('./atlas-storage.mjs');
  const request = client(process.env.ATLAS_SITE_ORIGIN, process.env.ATLAS_CONTENT_TOKEN);
  const lines = [];
  const {taxonomy, sections, data} = await releaseSources(request);
  const passportStore = readFileSync(new URL('../dist/passport-store.js', import.meta.url), 'utf8');
  for (const [id, text] of Object.entries(featureLines({passportStore, taxonomy, sections, data})))
    if (!id.startsWith('reading-')) lines.push(text);
  if (data['stories-data.js']) {
    const stories = new Function('window', data['stories-data.js'] + ';return window.WonderStoryData')({});
    for (const story of stories) for (const scene of story.scenes) lines.push(scene.text);
  }
  lines.push(...Object.values(supplementalNarration(tree + '/dist').clips ?? {}));
  const heads = await (await request('records')).json();
  const ids = (Array.isArray(heads) ? heads.map(head => head.id ?? head) : Object.keys(heads.records ?? heads))
    .filter(id => id.startsWith('source-'));
  let next = 0;
  await Promise.all(Array.from({length: 10}, async () => {
    while (next < ids.length) {
      const id = ids[next++];
      const document = (await (await request('records/' + id)).json()).revision.document;
      if (!sourcePath.test(document.data?.path ?? '') || !document.media?.length) continue;
      const media = await request('records/' + id + '/media/' + document.media[0].hash);
      lines.push(...sourceLines(await media.text()));
    }
  }));
  process.stdout.write(JSON.stringify([...new Set(lines.map(line => line?.trim()).filter(Boolean))]));
}

if (process.argv[1] && import.meta.url.endsWith(process.argv[1].split('/').pop())) {
  if (process.argv.length !== 3) { console.error('Usage: node scripts/pronunciation-lines.mjs <authoring tree>'); process.exit(2); }
  await main(process.argv[2]);
}
