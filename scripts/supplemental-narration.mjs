import {readFileSync} from 'node:fs';
import {createRequire} from 'node:module';
import {join,resolve} from 'node:path';
import {runInNewContext} from 'node:vm';
import {headingSpeech} from './narration-text.mjs';

const read = (dist, file) => readFileSync(join(dist, file), 'utf8');
const sources = (dist, files) => files.map(file => read(dist, file)).join('\n');

export function quizNarration(dist) {
  const data = sources(dist, ['quiz-data.js', 'quiz-volume2.js', 'immune-quiz.js']);
  return runInNewContext(data + `
    ({
      prompts: Object.values(quizDecks).flatMap(deck => deck.map(([prompt]) => prompt)),
      clips: Object.fromEntries([
        ...Object.entries(quizDecks).flatMap(([mode, deck]) => deck.map(([prompt], index) =>
          ['quiz-'+mode+'-'+index+'-round', prompt+' '+quizOptionsSpeech(mode,index)])),
        ...Object.entries(quizSpeech).map(([key,text]) => ['quiz-'+key,text])
      ])
    })
  `);
}

export function legacyNarration(dist) {
  // Use the same definitions and insertion order as the browser's numbered recordings.
  // The catalog script is inline in the older index.html. In the split shell it follows
  // core-data.js, which holds the entry helper and world definitions.
  const html = read(dist, 'index.html');
  const script = html.match(/<script>\s*((?:const entry = |const get = )[\s\S]*?)const managedWorlds = /)?.[1];
  if (!script) throw Error('Cannot find the legacy card catalog in index.html.');
  const catalog = script.startsWith('const entry = ') ? script : read(dist, 'core-data.js') + '\n' + script;
  const data = sources(dist, [
    'images.js', 'expansion-photos.js', 'expansion.js', 'astro-data.js', 'atlas-volume2.js',
    'atlas-volume2-art.js', 'immune-data.js', 'immune-art.js', 'astro-photos.js',
  ]);
  const cards = runInNewContext(data + '\n' + catalog + '\n' +
    'catalog.map(({item}) => ({track:item.track, name:item.name, description:item.description, fact:item.fact}));',
    {window:{addEventListener:()=>{}}, document:{getElementById:()=>null}});
  return Object.fromEntries(cards.map(({track,name,description,fact}) => [
    'entry-'+track, [headingSpeech(name),description,fact].filter(Boolean).join(' '),
  ]));
}

export function supplementalNarration(dist) {
  const quiz = quizNarration(dist);
  return {...quiz, clips:{...quiz.clips, ...legacyNarration(dist)}};
}

// Wonder Passport stamp lines (dist/passport-store.js): one per stamp kind, per kind and hub, and one
// for several stamps at once. taxonomy is the compiled taxonomy the browser gets as atlasTaxonomy, so
// the hub names spoken here match the text the stamp moment shows.
export function passportNarration(dist, taxonomy) {
  // resolve(): the restore script passes the relative 'dist', which require() would read as a package name.
  return createRequire(import.meta.url)(resolve(dist, 'passport-store.js')).stampNarration(taxonomy);
}

// Interactive cutaway and how-it-works lines (dist/cutaway-core.js with the private data in
// dist/cutaway-data.js and dist/how-it-works-data.js): each
// pilot's title and intro ('cutaway-<pilot>'), each part's label and detail ('cutaway-<pilot>-<part>')
// and each numbered step ('cutaway-<pilot>-step-<step>'), the same words the viewer shows.
export function cutawayNarration(dist) {
  const sandbox = {};
  sandbox.globalThis = sandbox;
  // The code comes from this checkout; the data from dist (a hydrated private checkout).
  runInNewContext(readFileSync(new URL('../dist/cutaway-core.js', import.meta.url), 'utf8'), sandbox);
  runInNewContext(read(dist, 'cutaway-data.js'), sandbox);
  runInNewContext(read(dist, 'how-it-works-data.js'), sandbox);
  return {...sandbox.CutawayCore.narration()};
}
