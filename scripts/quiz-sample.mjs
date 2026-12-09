// Local tryout only: put the sample questions in scripts/fixtures/quiz-sample.md into dist/quiz-bank.js
// so the quiz has something to play before real questions are published. Questions have no voice
// (that is recorded by CI); card names do. Needs the authoring tree (dist/atlas-content.js).
// dist/quiz-bank.js is git-ignored, and content:check reports it stale when real quiz sources exist.
import { fileURLToPath } from 'node:url';
import { writeFileSync } from 'node:fs';
import { bankScript, checkQuiz } from './quiz-bank.mjs';
const root = fileURLToPath(new URL('..', import.meta.url));
const { items, stats, errors } = checkQuiz({ root, files: [root + 'scripts/fixtures/quiz-sample.md'] });
if (errors.length) { console.error(errors.map(e => e.where + ': ' + e.message).join('\n')); process.exit(1); }
writeFileSync(root + 'dist/quiz-bank.js', bankScript(items.map(item => ({ ...item, root: 'nature' })), stats));
console.log(`Sample quiz: ${items.length} questions in dist/quiz-bank.js. Undo with npm run content:build.`);
