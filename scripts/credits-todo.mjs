#!/usr/bin/env node
// List every picture still marked "Credit to be confirmed", for the manual licence pass.
//   npm run credits:todo
import { listPackFiles, readPack, loadStories, CREDIT_TODO } from './sources.mjs';
let n = 0;
for (const file of listPackFiles('.')) {
  for (const s of readPack(file).pack.sections ?? []) for (const h of s.shelves ?? []) for (const c of h.cards ?? []) {
    if (c.image?.credit === CREDIT_TODO) { n++; console.log(`${file}\t${c.id}\t${c.image.download || c.image.file}`); }
  }
}
for (const story of loadStories()) for (const sc of story.scenes) {
  if (sc.image.credit === CREDIT_TODO) { n++; console.log(`content/stories/${story.id}\t${sc.id}\t${sc.image.url || sc.image.localSource}`); }
}
console.log(`${n} picture(s) need a confirmed credit.`);
