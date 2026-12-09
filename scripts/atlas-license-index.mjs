import {readFile,writeFile} from 'node:fs/promises';

const [cardsFile,storiesFile,offlineFile,output,extra]=process.argv.slice(2);
if (!cardsFile || !storiesFile || !offlineFile || !output || extra) {
  throw new Error('Usage: node scripts/atlas-license-index.mjs <atlas-content.js> <stories-data.js> <offline-manifest.json> <output>');
}

function parseBinding(source, binding) {
  const match = new RegExp('^' + binding + ' = (\\[[\\s\\S]*?\\n\\]);$', 'm').exec(source);
  if (!match) throw new Error('Unrecognized source bundle.');
  return JSON.parse(match[1]);
}

const [cards,stories,offline]=await Promise.all([cardsFile,storiesFile,offlineFile].map(path=>readFile(path,'utf8')));
const available=new Set(JSON.parse(offline).files.map(row=>row[0]));
const files={};
let associations=0;
function add(image, sourceRecord, provenance) {
  if (!image || typeof image.file !== 'string') return;
  const path = '/' + image.file.replace(/^\//,'');
  if (!available.has(path) || !(image.source || image.credit)) return;
  (files[path] ??= []).push({sourceRecord,source:image.source,credit:image.credit,originalUrl:image.url,provenance});
  associations++;
}

for (const section of parseBinding(cards,'const atlasContentSections')) {
  for (const shelf of section.shelves) {
    for(const card of shelf.cards) add(card.image, 'card/' + card.id, card.provenance);
  }
}
for (const story of parseBinding(stories,'window\\.WonderStoryData')) {
  for (const scene of story.scenes) add(scene.image, 'story/' + story.id + '/' + scene.id, story.provenance);
}
await writeFile(output,JSON.stringify({format:1,reviewStatus:'unreviewed',files},null,2)+'\n',{flag:'wx',mode:0o600});
console.log(JSON.stringify({files:Object.keys(files).length,associations}));
