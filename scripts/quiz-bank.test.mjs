import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { bankScript, compileBank, parseInline, parseQuizFile, parseStatValue, rootOf } from './quiz-bank.mjs';
import { expandPack, parsePackMarkdown } from './sources.mjs';
import { packKey } from './build-cache.mjs';

const card = (sectionId, shelf, title, extra = {}) => ({
  id: sectionId + '-' + title.toLowerCase().replace(/[^a-z0-9]+/g, '-'), title, sectionId, shelf,
  alt: title, description: `${title} is an animal. It does things.`, picture: true, ...extra
});
const cards = [
  card('pond', 'Frogs', 'Axolotl', { fact: 'It can regrow lost limbs.', alt: 'A pink salamander with feathery gills' }),
  card('pond', 'Frogs', 'Bullfrog'),
  card('pond', 'Frogs', 'Tree frog'),
  card('pond', 'Bugs', 'Water strider'),
  card('pond', 'Bugs', 'Dragonfly'),
  card('pond', 'Bugs', 'Pond snail'),
  card('ocean', 'Fish', 'Clownfish'),
  card('ocean', 'Fish', 'Shark', { picture: false })
];
const parents = { pond: 'nature', ocean: 'nature', nature: null };
const front = '---\nmodel: claude-haiku-5-5\ngenerated-at: 2026-12-07T17:30:00Z\n---\n';
const file = body => ({ file: 'content/quizzes/pond.md', text: front + '# quiz pond\n\n' + body });
const compile = (sources, extra = {}) => compileBank({ sources, cards, parents, ...extra });
const messages = result => result.errors.map(e => e.message).join('\n');

test('parses an inline question with its fields', () => {
  assert.deepEqual(parseInline('Which one can grow back a lost leg? | hint: It has gills. | level: 3 | wrong: Bullfrog, Tree frog, Dragonfly'),
    { ask: 'Which one can grow back a lost leg?', hint: 'It has gills.', level: '3', wrong: 'Bullfrog, Tree frog, Dragonfly' });
  assert.throws(() => parseInline('Ask? | colour: red'), /unknown quiz field "colour"/);
  assert.throws(() => parseInline('Ask? | hint: a | hint: b'), /given twice/);
});

test('Markdown pack quiz lines are moved out of the card before import', () => {
  const pack = parsePackMarkdown(`---\nmodel: m\ngenerated-at: 2026-12-07T17:30:00Z\n---\n# pond\n\n## Frogs\n\n### Axolotl\ndescription: A salamander.\nquiz: Which one can grow back a lost leg?\nquiz: Which one keeps its gills? | level: 1\nalt: Axolotl\n\nNarration text here.\n`);
  const { pack: expanded, quiz } = expandPack(pack);
  const cardOut = expanded.sections[0].shelves[0].cards[0];
  assert.equal(cardOut.quiz, undefined);
  assert.equal(cardOut.narration, 'Narration text here.');
  assert.equal(quiz.length, 1);
  assert.equal(quiz[0].cardId, 'pond-axolotl');
  assert.equal(quiz[0].entries.length, 2);
  const bank = compile({ inline: quiz });
  assert.deepEqual(bank.errors, []);
  assert.deepEqual(bank.items.map(i => [i.type, i.answer, i.level, i.skill]), [['pick', 'pond-axolotl', 2, 'recall'], ['pick', 'pond-axolotl', 1, 'see']]);
});

test('JSON pack quiz arrays accept objects and inline strings', () => {
  const { pack, quiz } = expandPack({ version: 1, sections: [{ id: 'pond', shelves: [{ title: 'Frogs', cards: [
    { title: 'Axolotl', quiz: [{ ask: 'Which one can grow back a lost leg?', alsoTrue: ['Bullfrog'] }, 'Which one keeps its gills all its life? | level: 2'] }
  ] }] }] });
  assert.equal(pack.sections[0].shelves[0].cards[0].quiz, undefined);
  const bank = compile({ inline: quiz });
  assert.deepEqual(bank.errors, []);
  assert.deepEqual(bank.items[0].alsoTrue, ['pond-bullfrog']);
});

test('quiz files parse every question type', () => {
  const bank = compile({ files: [file(`## pick
ask: Which one can grow back a lost leg?
answer: Axolotl
wrong: Bullfrog, Tree frog, Dragonfly
hint: It keeps feathery gills.
level: 3

## odd
ask: Which one is NOT a frog?
answer: Dragonfly
others: Bullfrog, Tree frog, Axolotl

## closeup
answer: Dragonfly
crop: 0.5 0.5 0.25 0.25
level: 1

## truefalse
card: Bullfrog
say: It can jump far.
true: yes

## order
ask: Tap them from smallest to biggest.
order: Pond snail, Tree frog, Bullfrog

## sort
ask: Put each one where it lives.
basket: Water | Axolotl, Pond snail
basket: Air | Dragonfly, Water strider

## listen
card: ocean-clownfish
wrong: Bullfrog, Tree frog, Dragonfly
`)] });
  assert.equal(messages(bank), '');
  assert.deepEqual(bank.items.map(i => i.type), ['pick', 'odd', 'closeup', 'truefalse', 'order', 'sort', 'listen']);
  const [pick, odd, closeup, truefalse, order, sort, listen] = bank.items;
  assert.equal(pick.id, 'pond-pick-which-one-can-grow-back-a');
  assert.equal(pick.why, 'It can regrow lost limbs.', 'why defaults to the card fact');
  assert.equal(odd.why, 'Dragonfly is an animal.', 'then to the first sentence of the description');
  assert.equal(closeup.ask, 'Which picture is this a close-up of?');
  assert.deepEqual(closeup.crop, [0.5, 0.5, 0.25, 0.25]);
  assert.equal(truefalse.truth, true);
  assert.deepEqual(order.order, ['pond-pond-snail', 'pond-tree-frog', 'pond-bullfrog']);
  assert.deepEqual(sort.baskets.map(b => b.label), ['Water', 'Air']);
  assert.equal(listen.card, 'ocean-clownfish');
  assert.equal(listen.root, 'nature');
  assert.equal(pick.shelf, 'Frogs');
  assert.ok(bank.lines.includes('It keeps feathery gills.') && bank.lines.includes('Water') && bank.lines.includes('It can jump far.'));
});

test('question IDs are stable and made unique', () => {
  const sources = { files: [file(`## pick\nask: Which one lives in a pond near you?\nanswer: Bullfrog\n\n## pick\nask: Which one lives in a pond near frogs?\nanswer: Dragonfly\n`)] };
  const first = compile(sources).items.map(i => i.id);
  assert.deepEqual(first, ['pond-pick-which-one-lives-in-a-pond', 'pond-pick-which-one-lives-in-a-pond-2']);
  assert.deepEqual(compile(sources).items.map(i => i.id), first);
});

test('reports each problem an author can make', () => {
  const cases = [
    ['## pick\nask: Which one?\nanswer: Unicorn\n', /unknown card "Unicorn"/],
    ['## pick\nask: Which one?\nanswer: Clownfish\nwrong: ocean-shark, Bullfrog, Tree frog\n', /has no picture/],
    ['## pick\nask: Which one?\nanswer: Axolotl\nwrong: Bullfrog\n', /at least 3 wrong answers/],
    ['## pick\nask: Which one?\nanswer: Axolotl\nlevel: 4\n', /"level" must be 1, 2 or 3/],
    ['## pick\nask: Which one?\nanswer: Axolotl\nlevel: 3\n', /must list its look-alike wrong answers/],
    ['## pick\nask: Which one of these many small animals can grow back a leg it lost long ago?\nanswer: Axolotl\n', /keep it to 14/],
    ['## pick\nanswer: Axolotl\n', /needs "ask"/],
    ['## truefalse\ncard: Bullfrog\nsay: It jumps.\ntrue: maybe\n', /"true" must be yes or no/],
    ['## closeup\nanswer: Bullfrog\ncrop: 0.8 0.8 0.5 0.5\n', /"crop" must be four fractions/],
    ['## order\nask: Smallest first.\norder: Bullfrog, Tree frog\n', /3 or 4 cards/],
    ['## sort\nask: Sort them.\nbasket: Water | Axolotl, Bullfrog\nbasket: Air | Dragonfly, Bullfrog\n', /more than one basket/],
    ['## pick\nask: Which one?\nanswer: Axolotl\n\n## pick\nask: Which one?\nanswer: Axolotl\n', /repeats a question/],
    ['## riddle\nask: Hm?\n', /unknown question type/],
    ['## pick\nask: Which one?\nanswer: Axolotl\ncolour: red\n', /"colour" is not a pick field/]
  ];
  for (const [body, pattern] of cases) assert.match(messages(compile({ files: [file(body)] })), pattern, body);
  const pool = compile({ files: [{ file: 'q.md', text: front + '# quiz ocean\n\n## pick\nask: Which one has stripes?\nanswer: Clownfish\n' }] });
  assert.match(messages(pool), /only 0 other cards/);
  assert.match(messages(compile({ files: [{ file: 'q.md', text: '# quiz pond\n\n## pick\nask: Which one?\nanswer: Axolotl\n' }] })), /front matter needs "model:"/);
});

test('warns about questions answerable from the picture alone', () => {
  const easy = compile({ files: [file('## pick\nask: Which one has feathery gills?\nanswer: Axolotl\n')] });
  assert.match(easy.warnings[0].message, /"feathery", "gill"/);
  const recall = compile({ files: [file('## pick\nask: Which one can grow back a leg?\nanswer: Axolotl\nlevel: 1\nskill: recall\n')] });
  assert.match(recall.warnings.map(w => w.message).join(), /level-1 question should be about something you can see/);
});

test('no questions anywhere is fine, and unpublished cards drop their questions', () => {
  const empty = compile({});
  assert.deepEqual([empty.items, empty.errors], [[], []]);
  assert.match(bankScript([]), /^\/\/ Generated.*\nconst atlasQuizBank = \{"version":2,"items":\[\],"stats":\{\},"versus":\{.*"ui":\{.*\};\n$/);
  assert.ok(empty.lines.includes('Which one is bigger?') && empty.lines.includes('Boss question! You can do it!'), 'fixed lines are always recorded');
  const skipped = compile({ inline: [{ sectionId: 'pond', cardId: 'pond-newt', entries: ['Which one is new?'] }] });
  assert.deepEqual([skipped.items.length, skipped.errors.length, skipped.warnings.length], [0, 0, 1]);
});

test('roots come from the taxonomy parents', () => {
  assert.equal(rootOf('pond', parents), 'nature');
  assert.equal(rootOf('nature', parents), 'nature');
  assert.equal(rootOf('loop', { loop: 'other', other: 'loop' }), 'loop');
});

test('quiz file parse errors name the line', () => {
  assert.throws(() => parseQuizFile(front + '# pond\n'), /start with "# quiz <section id>"/);
  assert.throws(() => parseQuizFile(front + '# quiz pond\n\n## pick\nask: Which?\nanswer: Axolotl\n\nSome loose text.\n'), /no loose text/);
});

test('adding quiz lines to a pack does not change its replay key', () => {
  const dir = mkdtempSync(join(tmpdir(), 'atlas-quiz-'));
  const plain = '# pond\n\n## Frogs\n\n### Axolotl\ndescription: A salamander.\n\nNarration.\n';
  const withQuiz = plain.replace('description: A salamander.\n', 'description: A salamander.\nquiz: Which one can grow back a lost leg?\n');
  writeFileSync(join(dir, 'a.md'), plain);
  writeFileSync(join(dir, 'b.md'), withQuiz);
  assert.equal(packKey(join(dir, 'a.md')), packKey(join(dir, 'b.md')));
  const json = { version: 1, sections: [{ id: 'pond', shelves: [{ title: 'Frogs', cards: [{ title: 'Axolotl' }] }] }] };
  writeFileSync(join(dir, 'c.json'), JSON.stringify(json));
  json.sections[0].shelves[0].cards[0].quiz = ['Which one?'];
  writeFileSync(join(dir, 'd.json'), JSON.stringify(json));
  assert.equal(packKey(join(dir, 'c.json')), packKey(join(dir, 'd.json')));
  writeFileSync(join(dir, 'e.md'), plain.replace('Narration.', 'Other narration.'));
  assert.notEqual(packKey(join(dir, 'a.md')), packKey(join(dir, 'e.md')));
});

test('stats convert to base units and are checked', () => {
  const errors = [];
  assert.deepEqual(parseStatValue('length 70 cm | weight 6 t | speed 10 m/s | lifespan 6 months | jump 50 cm', 'x', errors),
    { length: 0.7, weight: 6000, speed: 36, lifespan: 0.5, jump: 0.5 });
  assert.deepEqual(errors, []);
  assert.deepEqual(parseStatValue({ height: '2 m', weight: '100 kg' }, 'x', errors), { height: 2, weight: 100 });
  const bad = [];
  parseStatValue('weight 6 pounds | colour 3 m | speed 900 km/h | height 1-2 m | length 3 m | length 4 m', 'x', bad);
  assert.equal(bad.length, 5);
  assert.match(bad.map(e => e.message).join('\n'), /not a unit for weight[\s\S]*unknown stat "colour"[\s\S]*outside what the quiz accepts[\s\S]*one typical number[\s\S]*length is given twice/);
});

test('stats come from pack cards and quiz files, and need a source', () => {
  const { quiz, stats } = expandPack(parsePackMarkdown(`---\nmodel: m\ngenerated-at: 2026-12-07T17:30:00Z\n---\n# pond\n\n## Frogs\n\n### Axolotl\nsource: https://example.org/axolotl\nstats: length 25 cm | weight 150 g\nstats-source: https://example.org/stats\n\nNarration.\n\n### Bullfrog\nsource: https://example.org/bullfrog\nstats: length 15 cm\n\nNarration.\n`));
  assert.deepEqual(quiz, []);
  assert.deepEqual(stats.map(s => [s.cardId, s.source]), [['pond-axolotl', 'https://example.org/stats'], ['pond-bullfrog', 'https://example.org/bullfrog']]);
  const bank = compile({ stats, files: [file('## stats\ncard: Tree frog\nstats: weight 30 g\nstats-source: https://example.org/tree\n\n## stats\ncard: Dragonfly\nstats: weight 1 g\n')] });
  assert.deepEqual(bank.stats, { 'pond-axolotl': { length: 0.25, weight: 0.15 }, 'pond-bullfrog': { length: 0.15 }, 'pond-tree-frog': { weight: 0.03 } });
  assert.match(messages(bank), /need "stats-source:"/);
  assert.match(bankScript([], bank.stats), /"pond-tree-frog":\{"weight":0.03\}/);
  const twice = compile({ files: [file('## stats\ncard: Axolotl\nstats: weight 1 kg\nstats-source: https://example.org/a\n\n## stats\ncard: Axolotl\nstats: weight 2 kg\nstats-source: https://example.org/a\n')] });
  assert.match(messages(twice), /already has stats/);
});

test('stats lines do not change a pack replay key', () => {
  const dir = mkdtempSync(join(tmpdir(), 'atlas-stats-'));
  const plain = '# pond\n\n## Frogs\n\n### Axolotl\ndescription: A salamander.\n\nNarration.\n';
  writeFileSync(join(dir, 'a.md'), plain);
  writeFileSync(join(dir, 'b.md'), plain.replace('\n\nNarration', '\nstats: length 25 cm\nstats-source: https://example.org/s\n\nNarration'));
  assert.equal(packKey(join(dir, 'a.md')), packKey(join(dir, 'b.md')));
});

test('written versus questions', () => {
  const dir = mkdtempSync(join(tmpdir(), 'atlas-versus-'));
  const base = '## versus\nask: Which one swims?\nleft: Axolotl\nright: Bullfrog\n';
  const good = compile({ files: [file(base + 'answer: Axolotl\nwhy: It lives in water all its life.\n')] });
  assert.equal(messages(good), '');
  assert.deepEqual(good.items.map(i => [i.type, i.left, i.right, i.answer]), [['versus', 'pond-axolotl', 'pond-bullfrog', 'pond-axolotl']]);
  assert.match(messages(compile({ files: [file(base + 'answer: Dragonfly\n')] })), /left or the right/);
});
