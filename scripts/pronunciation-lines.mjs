// Every line the narrator says, for a pronunciation scan (scripts/pronunciation-scan.py). Prints a JSON array
// of unique strings: feature lines, story scenes and legacy cards from the live release, and card narration
// from matching archived packs and successful publishing jobs.
// Usage: node scripts/pronunciation-lines.mjs <authoring tree> > lines.json
// The tree comes from export-authoring-tree.mjs, with the code checkout's dist/index.html copied into it.
import {readFileSync} from 'node:fs';
import {featureLines, releaseSources} from './feature-narration.mjs';
import {supplementalNarration} from './supplemental-narration.mjs';

import {liveCardScripts, pronunciationSources} from './pronunciation-sources.mjs';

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
  const cards = liveCardScripts(sections, await pronunciationSources(request));
  for (const card of cards) if (card.text) lines.push(card.text);
  const missing = cards.filter(card => !card.text);
  if (missing.length) console.error(missing.length + ' live card scripts could not be matched to archived sources.');
  process.stdout.write(JSON.stringify([...new Set(lines.map(line => line?.trim()).filter(Boolean))]));
}

if (process.argv[1] && import.meta.url.endsWith(process.argv[1].split('/').pop())) {
  if (process.argv.length !== 3) { console.error('Usage: node scripts/pronunciation-lines.mjs <authoring tree>'); process.exit(2); }
  await main(process.argv[2]);
}
