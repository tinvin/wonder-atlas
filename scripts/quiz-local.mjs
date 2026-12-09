// Local only: compile every content/quizzes file into dist/quiz-bank.js without the narration recorder
// (npm run content:build does this in CI and also records the spoken lines). Roots come from the built taxonomy.
import { fileURLToPath } from 'node:url';
import { readFileSync, writeFileSync } from 'node:fs';
import vm from 'node:vm';
import { bankScript, checkQuiz, quizFiles } from './quiz-bank.mjs';
const root = fileURLToPath(new URL('..', import.meta.url));
const context = { window: {} };
vm.createContext(context);
vm.runInContext(readFileSync(root + 'dist/atlas-content.js', 'utf8') + ';this.tax = typeof atlasTaxonomy==="undefined" ? null : atlasTaxonomy;', context);
const parents = context.tax.parents;
const rootOf = id => { let c = id; while (parents[c]) c = parents[c]; return c; };
const { items, stats, errors } = checkQuiz({ root, files: quizFiles(root) });
if (errors.length) { console.error(errors.map(e => e.where + ': ' + e.message).join('\n')); process.exit(1); }
writeFileSync(root + 'dist/quiz-bank.js', bankScript(items.map(item => ({ ...item, root: rootOf(item.section) })), stats));
console.log(`Quiz bank: ${items.length} questions, ${Object.keys(stats).length} cards with stats.`);
