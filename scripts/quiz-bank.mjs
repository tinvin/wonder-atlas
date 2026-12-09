// Quiz v2 question bank: parse, check and compile quiz questions (QUIZ.md, "Question bank").
//
// Questions come from two places, both optional:
//   - "quiz:" lines on cards in content/packs/* (a "quiz" array in JSON packs); the card is the answer.
//   - content/quizzes/<sectionId>[-<n>].md files holding any question type.
// content.mjs compiles them into dist/quiz-bank.js and records their spoken lines with the headings.
//
// CLI: node scripts/quiz-bank.mjs check [content/quizzes/<file>.md ...]   offline check (all files by default)
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { join, relative, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { validProvenance } from '../worker/index.mjs';
import { blocks, listPackFiles, readPack, readProvenanceFields, slugify } from './sources.mjs';

const defaultRoot = fileURLToPath(new URL('..', import.meta.url));

export const TYPES = ['pick', 'odd', 'closeup', 'truefalse', 'order', 'sort', 'listen', 'versus'];
export const SKILLS = ['see', 'recall', 'compare'];
export const LIMITS = { ask: 14, hint: 14, why: 25, say: 12, basket: 4 };
// Spoken when a question of these types has no "ask".
export const DEFAULT_ASK = {
  closeup: 'Which picture is this a close-up of?',
  truefalse: 'Is this true? Thumbs up or thumbs down?',
  listen: 'Listen. Who is this about?'
};
// Card stats (QUIZ.md, Head-to-head and sizes): one base unit per stat, other units convert to it.
export const STATS = {
  length: { base: 'm', units: { mm: 0.001, cm: 0.01, m: 1, km: 1000 }, max: 60 },
  height: { base: 'm', units: { mm: 0.001, cm: 0.01, m: 1, km: 1000 }, max: 100 },
  weight: { base: 'kg', units: { mg: 1e-6, g: 0.001, kg: 1, t: 1000 }, max: 200000 },
  speed: { base: 'km/h', units: { 'km/h': 1, 'm/s': 3.6, mph: 1.609344 }, max: 400 },
  lifespan: { base: 'years', units: { days: 1 / 365.25, weeks: 7 / 365.25, months: 1 / 12, years: 1 }, max: 600 },
  jump: { base: 'm', units: { cm: 0.01, m: 1 }, max: 50 }
};
// "size" is not written on cards: it is the larger of a card's length and height.
export const VERSUS_ASK = {
  size: ['Which one is bigger?', 'Which one is smaller?'],
  length: ['Which one is longer?', 'Which one is shorter?'],
  height: ['Which one is taller?', 'Which one is shorter?'],
  weight: ['Which one is heavier?', 'Which one is lighter?'],
  speed: ['Which one is faster?', 'Which one is slower?'],
  lifespan: ['Which one lives longer?', 'Which one lives a shorter time?'],
  jump: ['Which one jumps higher?', 'Which one jumps lower?']
};
// Lines the quiz screen, rewards and mascot speak by key. Always recorded (QUIZ.md, Mascot).
export const UI_LINES = {
  boss: 'Boss question! You can do it!', chest: 'A treasure chest! Tap it!', sticker: 'You found a new sticker!',
  dust: 'Sparkle dust!', levelup: 'You leveled up!', combo3: 'You are on fire!', combo5: 'Double power!',
  combo10: 'Wow! Ten in a row!', daily: 'Your daily challenge!', lightning: 'Lightning round! Go, go, go!',
  timesup: 'Time is up!', sleepy: 'Are you still there?', reveal: 'Here is the answer.', showdown: 'Pick your fighter!',
  showdownWin: 'Your fighter won the showdown!', showdownLose: 'So close! Try another fighter.',
  pipRight1: 'Hoo! You got it!', pipRight2: 'Hoot hoot! Great job!', pipRight3: 'Wow, you are so smart!',
  pipOops1: 'Hmm, let us look closer.', pipOops2: 'So close! Try again.', pipOops3: 'Hoo, that one is tricky!',
  pipHint1: 'Let me give you a clue.', pipHint2: 'Here is a little clue.', pipDone: 'What a great quiz!',
  pipWelcome: 'Welcome back, explorer!', sizeOrder: 'Tap them from smallest to biggest.'
};
const NEEDS_ASK = new Set(['pick', 'odd', 'order', 'sort', 'versus']);
const FIELDS = {
  pick: ['answer', 'wrong', 'also-true'],
  odd: ['answer', 'others'],
  closeup: ['answer', 'crop', 'wrong', 'also-true'],
  truefalse: ['card', 'say', 'true'],
  order: ['order'],
  sort: ['basket'],
  listen: ['card', 'wrong', 'also-true'],
  versus: ['left', 'right', 'answer']
};
const COMMON = ['ask', 'hint', 'why', 'level', 'skill'];
const INLINE = ['hint', 'why', 'level', 'skill', 'wrong', 'also-true'];
// Words too common to make a question easy when they appear in both the question and the answer.
const STOPWORDS = new Set(('which what where when who whose this that these those with from into onto have does ' +
  'their there they them then than your yours about over under like look looks very much many more most some ' +
  'only also just tiny huge little long tall short small big great made make makes used uses lives live living ' +
  'animal animals thing things picture pictures one ones kind kinds part parts able other others every each').split(' '));

const words = text => String(text ?? '').trim().split(/\s+/).filter(Boolean);
const list = value => (Array.isArray(value) ? value : String(value ?? '').split(',')).map(s => String(s).trim()).filter(Boolean);
const firstSentence = text => (String(text ?? '').match(/^.*?[.!?](?=\s|$)/)?.[0] ?? String(text ?? '')).trim();
const contentWords = text => new Set(String(text ?? '').toLowerCase().match(/[a-z]+/g)?.filter(w => w.length >= 4 && !STOPWORDS.has(w))
  .map(w => (w.length > 4 ? w.replace(/s$/, '') : w)) ?? []);

// ---------- Cards ----------

// cards: [{id, title, sectionId, shelf, alt, fact, description, picture}] from compiled or raw sections.
export function catalogFromSections(sections) {
  return sections.flatMap(section => (section.shelves ?? []).flatMap(shelf => (shelf.cards ?? []).map(card => ({
    id: card.id, title: card.title, sectionId: section.id, shelf: shelf.title, alt: card.image?.alt,
    fact: card.fact, description: card.description, picture: Boolean(card.image?.file || card.image?.download)
  }))));
}

function indexCards(cards) {
  const byId = new Map(), bySection = new Map();
  for (const card of cards) {
    byId.set(card.id, card);
    if (!bySection.has(card.sectionId)) bySection.set(card.sectionId, []);
    bySection.get(card.sectionId).push(card);
  }
  return { byId, bySection };
}

// Top-level destination of a section, from the compiled taxonomy's parents map.
export function rootOf(id, parents = {}) {
  const seen = new Set();
  let current = id;
  while (parents[current] && !seen.has(current)) { seen.add(current); current = parents[current]; }
  return current;
}

// ---------- Parsing ----------

// "Which one…? | hint: … | level: 2" -> raw fields.
export function parseInline(text) {
  const [ask, ...rest] = String(text).split(/\s+\|\s+/);
  const raw = { ask: ask.trim() };
  for (const part of rest) {
    const m = part.match(/^([a-z][a-z-]*):\s*(.*)$/);
    if (!m) throw new Error(`"${part.trim()}" should look like "hint: …" (fields are separated by " | ").`);
    if (!INLINE.includes(m[1])) throw new Error(`unknown quiz field "${m[1]}". Allowed after the question: ${INLINE.join(', ')}.`);
    if (m[1] in raw) throw new Error(`"${m[1]}" is given twice.`);
    raw[m[1]] = m[2].trim();
  }
  return raw;
}

// A card's entries from expandPack: Markdown {inline, line}, or JSON strings / objects.
function inlineQuestions({ sectionId, cardId, entries }, where, problems) {
  const out = [];
  if (!Array.isArray(entries)) { problems.errors.push({ where, message: '"quiz" must be a list of questions.' }); return out; }
  for (const [i, entry] of entries.entries()) {
    const at = entry?.line ? `${where} (line ${entry.line})` : `${where} quiz ${i + 1}`;
    try {
      let raw;
      if (typeof entry === 'string') raw = parseInline(entry);
      else if (entry && typeof entry.inline === 'string') raw = parseInline(entry.inline);
      else if (entry && typeof entry === 'object' && !Array.isArray(entry)) {
        const allowed = ['ask', 'hint', 'why', 'level', 'skill', 'wrong', 'alsoTrue'];
        const unknown = Object.keys(entry).filter(k => !allowed.includes(k));
        if (unknown.length) throw new Error(`unknown quiz field "${unknown[0]}". Allowed: ${allowed.join(', ')}.`);
        raw = { ...entry, 'also-true': entry.alsoTrue };
        delete raw.alsoTrue;
      } else throw new Error('write a question as text or an object with "ask".');
      out.push({ ...raw, type: 'pick', answer: cardId, sectionId, where: at, inline: true });
    } catch (error) {
      problems.errors.push({ where: at, message: error.message });
    }
  }
  return out;
}

// A content/quizzes/*.md file -> {sectionId, provenance, questions[]}.
export function parseQuizFile(text, name = 'quiz file') {
  const { front, blocks: parts } = blocks(text);
  const meta = Object.fromEntries(front.map(f => [f.key, f.value]));
  for (const f of front) if (!['model', 'generated-at'].includes(f.key)) throw new Error(`line ${f.line}: unknown front matter field "${f.key}". Allowed: model, generated-at.`);
  const provenance = readProvenanceFields(meta);
  const head = parts[0];
  const m = head?.level === 1 && head.title.match(/^quiz\s+([a-z0-9]+(?:-[a-z0-9]+)*)$/);
  if (!m) throw new Error(`line ${head?.line ?? 1}: start with "# quiz <section id>".`);
  if (head.fields.length || head.text) throw new Error(`line ${head.line}: "# quiz ${m[1]}" takes no fields or text.`);
  const sectionId = m[1];
  const questions = [], statBlocks = [];
  for (const b of parts.slice(1)) {
    if (b.level !== 2) throw new Error(`line ${b.line}: each question starts with "## <type>" (${TYPES.join(', ')}).`);
    const type = b.title.trim().toLowerCase();
    if (type === 'stats') {
      const entry = { sectionId, where: `${name} line ${b.line}` };
      for (const { key, value, line } of b.fields) {
        if (!['card', 'stats', 'stats-source'].includes(key)) throw new Error(`line ${line}: "${key}" is not a stats field. Allowed: card, stats, stats-source.`);
        if (key in entry) throw new Error(`line ${line}: "${key}" is given twice.`);
        entry[key] = value;
      }
      if (b.text) throw new Error(`line ${b.line}: write every part of a stats block as "field: value" lines.`);
      statBlocks.push({ sectionId, card: entry.card, value: entry.stats, source: entry['stats-source'], where: entry.where });
      continue;
    }
    if (!TYPES.includes(type)) throw new Error(`line ${b.line}: unknown question type "${b.title}". Use one of ${TYPES.join(', ')}, or stats.`);
    if (b.text) throw new Error(`line ${b.line}: write every part of a question as "field: value" lines, with no loose text.`);
    const raw = { type, sectionId, where: `${name} line ${b.line}` };
    const allowed = [...COMMON, ...FIELDS[type]];
    for (const { key, value, line } of b.fields) {
      if (!allowed.includes(key)) throw new Error(`line ${line}: "${key}" is not a ${type} field. Allowed: ${allowed.join(', ')}.`);
      if (key === 'basket') { (raw.basket ??= []).push(value); continue; }
      if (key in raw) throw new Error(`line ${line}: "${key}" is given twice.`);
      raw[key] = value;
    }
    questions.push(raw);
  }
  return { sectionId, provenance, questions, stats: statBlocks };
}

// ---------- Sources ----------

export function quizFiles(root = defaultRoot) {
  const dir = join(root, 'content', 'quizzes');
  return existsSync(dir) ? readdirSync(dir).filter(n => n.endsWith('.md')).sort().map(n => join(dir, n)) : [];
}

const rel = (root, file) => relative(root, file).split(sep).join('/');

// {inline: [{sectionId, cardId, shelf, entries, where}], stats: [{sectionId, cardId, value, source, where}], files: [{file, text}]}
export function loadQuizSources(root = defaultRoot, { files = quizFiles(root) } = {}) {
  const inline = [], stats = [];
  for (const file of listPackFiles(root)) {
    try {
      const expanded = readPack(file);
      for (const q of expanded.quiz) inline.push({ ...q, where: `${rel(root, file)} card ${q.cardId}` });
      for (const s of expanded.stats) stats.push({ ...s, where: `${rel(root, file)} card ${s.cardId}` });
    } catch { /* a broken pack is reported by packs:check */ }
  }
  return { inline, stats, files: files.map(file => ({ file: rel(root, file), text: readFileSync(file, 'utf8') })) };
}

// ---------- Checking and compiling ----------

function checkLength(value, limit, label, where, errors) {
  if (value !== undefined && words(value).length > limit) errors.push({ where, message: `"${label}" is ${words(value).length} words; keep it to ${limit} or fewer (it is spoken to 5-7 year olds).` });
}

function compileQuestion(raw, cards, errors, warnings, { lenient = false } = {}) {
  const { where, type, sectionId } = raw;
  const fail = message => { errors.push({ where, message }); return null; };
  const sectionCards = cards.bySection.get(sectionId) ?? [];
  if (!sectionCards.length && !lenient) return fail(`section "${sectionId}" has no published cards (see content/catalog-index.tsv).`);
  const find = ref => {
    if (cards.byId.has(ref)) return cards.byId.get(ref);
    const want = ref.toLowerCase();
    return sectionCards.find(c => String(c.title).toLowerCase() === want) ?? null;
  };
  let broken = false;
  const card = (ref, label) => {
    if (!ref) { broken = true; fail(`"${label}" is missing.`); return null; }
    const found = find(ref);
    if (!found) { broken = true; fail(`unknown card "${ref}". Use a card title from section ${sectionId} or a full card ID from content/catalog-index.tsv.`); return null; }
    if (!found.picture) { broken = true; fail(`card "${found.title}" has no picture, so it can't be a choice.`); }
    return found;
  };
  const cardList = (value, label) => list(value).map(ref => card(ref, label)).filter(Boolean);

  const level = raw.level === undefined ? 2 : Number(raw.level);
  if (![1, 2, 3].includes(level)) return fail(`"level" must be 1, 2 or 3 (got "${raw.level}").`);
  const skill = raw.skill ?? (level === 1 ? 'see' : 'recall');
  if (!SKILLS.includes(skill)) return fail(`"skill" must be one of ${SKILLS.join(', ')}.`);
  if (level === 1 && skill !== 'see') warnings.push({ where, message: 'a level-1 question should be about something you can see (skill: see).' });
  const choices = level === 1 ? 3 : 4;
  if (NEEDS_ASK.has(type) && !raw.ask) return fail(`a ${type} question needs "ask".`);
  checkLength(raw.ask, LIMITS.ask, 'ask', where, errors);
  checkLength(raw.hint, LIMITS.hint, 'hint', where, errors);
  checkLength(raw.why, LIMITS.why, 'why', where, errors);

  const item = { type, section: sectionId, level, skill, ask: raw.ask ?? DEFAULT_ASK[type] };
  if (raw.hint) item.hint = raw.hint;
  const before = errors.length;
  let main = null;

  if (type === 'pick' || type === 'closeup' || type === 'listen') {
    main = card(type === 'listen' ? raw.card : raw.answer, type === 'listen' ? 'card' : 'answer');
    const alsoTrue = cardList(raw['also-true'], 'also-true');
    const wrong = cardList(raw.wrong, 'wrong');
    if (main && [...wrong, ...alsoTrue].some(c => c.id === main.id)) fail(`"${main.title}" is the answer, so it can't also be listed in wrong or also-true.`);
    if (wrong.some(w => alsoTrue.some(a => a.id === w.id))) fail('a card is listed in both wrong and also-true.');
    if (raw.wrong !== undefined) {
      if (new Set(wrong.map(c => c.id)).size !== wrong.length) fail('"wrong" lists a card twice.');
      if (wrong.length < choices - 1 && !broken) fail(`a level-${level} question needs at least ${choices - 1} wrong answers (has ${wrong.length}).`);
      item.wrong = wrong.map(c => c.id);
    } else if (level === 3) {
      fail('a level-3 question must list its look-alike wrong answers in "wrong".');
    } else if (main && !lenient) {
      const pool = sectionCards.filter(c => c.id !== main.id && c.picture && !alsoTrue.some(a => a.id === c.id));
      if (pool.length < choices - 1) fail(`section ${sectionId} has only ${pool.length} other cards to draw wrong answers from; list "wrong" cards from another section by ID.`);
    }
    if (alsoTrue.length) item.alsoTrue = alsoTrue.map(c => c.id);
    if (main) item[type === 'listen' ? 'card' : 'answer'] = main.id;
    if (type === 'closeup') {
      const crop = String(raw.crop ?? '').trim().split(/[\s,]+/).filter(Boolean).map(Number);
      if (crop.length !== 4 || crop.some(n => !(n >= 0 && n <= 1)) || crop[2] <= 0 || crop[3] <= 0 || crop[0] + crop[2] > 1.0001 || crop[1] + crop[3] > 1.0001) {
        fail('"crop" must be four fractions "x y width height" between 0 and 1 that stay inside the picture.');
      } else item.crop = crop;
    }
    if (type === 'pick' && main && raw.ask && skill !== 'see') {
      const shared = [...contentWords(raw.ask)].filter(w => contentWords(main.title + ' ' + (main.alt ?? '')).has(w));
      if (shared.length) warnings.push({ where, message: `the question uses "${shared.join('", "')}", which is in the answer's title or picture description, so it may be too easy. Ask about something the card teaches instead.` });
    }
  } else if (type === 'odd') {
    main = card(raw.answer, 'answer');
    const others = cardList(raw.others, 'others');
    if (!broken && others.length !== choices - 1) fail(`a level-${level} odd-one-out needs exactly ${choices - 1} cards in "others" (has ${others.length}).`);
    if (main && others.some(c => c.id === main.id)) fail(`"${main.title}" is the odd one out, so it can't also be in "others".`);
    if (new Set(others.map(c => c.id)).size !== others.length) fail('"others" lists a card twice.');
    if (main) item.answer = main.id;
    item.others = others.map(c => c.id);
  } else if (type === 'versus') {
    const left = card(raw.left, 'left'), right = card(raw.right, 'right');
    main = card(raw.answer, 'answer');
    if (left && right && left.id === right.id) fail('"left" and "right" must be different cards.');
    if (main && left && right && main.id !== left.id && main.id !== right.id) fail('"answer" must be the left or the right card.');
    if (left) item.left = left.id;
    if (right) item.right = right.id;
    if (main) item.answer = main.id;
  } else if (type === 'truefalse') {
    main = card(raw.card, 'card');
    if (!raw.say) fail('a truefalse question needs "say" (the statement to hear).');
    checkLength(raw.say, LIMITS.say, 'say', where, errors);
    const truth = String(raw.true ?? '').toLowerCase();
    if (!['yes', 'no', 'true', 'false'].includes(truth)) fail('"true" must be yes or no.');
    if (main) item.card = main.id;
    item.say = raw.say;
    item.truth = ['yes', 'true'].includes(truth);
  } else if (type === 'order') {
    const order = cardList(raw.order, 'order');
    if (!broken && (order.length < 3 || order.length > 4)) fail(`"order" needs 3 or 4 cards (has ${order.length}).`);
    if (new Set(order.map(c => c.id)).size !== order.length) fail('"order" lists a card twice.');
    main = order[0] ?? null;
    item.order = order.map(c => c.id);
  } else if (type === 'sort') {
    const baskets = [];
    for (const value of raw.basket ?? []) {
      const [label, refs, extra] = value.split('|').map(s => s.trim());
      if (!label || !refs || extra !== undefined) { fail('write each basket as "basket: <name> | <card>, <card>".'); continue; }
      checkLength(label, LIMITS.basket, 'basket name', where, errors);
      const basketCards = cardList(refs, 'basket');
      if (basketCards.length) baskets.push({ label, cards: basketCards.map(c => c.id) });
    }
    const all = baskets.flatMap(b => b.cards);
    if (!broken && (baskets.length < 2 || baskets.length > 3)) fail(`a sort question needs 2 or 3 baskets (has ${baskets.length}).`);
    if (!broken && (all.length < 4 || all.length > 6)) fail(`a sort question needs 4 to 6 cards in its baskets (has ${all.length}).`);
    if (new Set(all).size !== all.length) fail('a card is in more than one basket.');
    main = cards.byId.get(all[0]) ?? null;
    item.baskets = baskets;
  }
  if (errors.length > before) return null;

  // The explanation: written, or the answer card's fact, or its description's first sentence.
  const explained = type === 'odd' || type === 'pick' || type === 'closeup' || type === 'listen' || type === 'truefalse' || type === 'versus' ? main : null;
  const why = raw.why ?? explained?.fact ?? (explained ? firstSentence(explained.description) : undefined);
  if (why) item.why = why;
  item.shelf = main?.shelf;
  item.key = [type, sectionId, raw.ask ?? raw.say ?? '', item.answer ?? item.card ?? item.order?.join() ?? item.baskets?.map(b => b.cards.join()).join('|')].join('\0');
  item.slugFrom = raw.ask ?? raw.say ?? main?.title ?? type;
  return item;
}

// "length 7 m | weight 6000 kg" (or {length: "7 m"}) -> {length: 7, weight: 6000} in base units.
export function parseStatValue(value, where, errors) {
  const parts = typeof value === 'string' ? value.split(/\s+\|\s+/) : value && typeof value === 'object' ? Object.entries(value).map(([k, v]) => `${k} ${v}`) : [];
  const out = {};
  if (!parts.length) errors.push({ where, message: 'stats needs entries like "length 7 m | weight 6000 kg".' });
  for (const part of parts) {
    const m = String(part).trim().match(/^([a-z]+)\s+([0-9]*\.?[0-9]+)\s*(\S+)?$/);
    if (!m) { errors.push({ where, message: `"${String(part).trim()}" should look like "weight 6000 kg" (one typical number, not a range).` }); continue; }
    const [, name, number, unit] = m;
    const def = STATS[name];
    if (!def) { errors.push({ where, message: `unknown stat "${name}". Use one of ${Object.keys(STATS).join(', ')}.` }); continue; }
    const factor = def.units[unit ?? def.base];
    if (factor === undefined) { errors.push({ where, message: `"${unit}" is not a unit for ${name}. Use ${Object.keys(def.units).join(', ')}.` }); continue; }
    const base = Number(number) * factor;
    if (!(base > 0) || base > def.max) { errors.push({ where, message: `${name} ${number} ${unit ?? def.base} is outside what the quiz accepts (more than 0, up to ${def.max} ${def.base}).` }); continue; }
    if (name in out) { errors.push({ where, message: `${name} is given twice.` }); continue; }
    out[name] = Number(base.toPrecision(6));
  }
  return out;
}

function compileStats(entries, index, errors, warnings, lenient) {
  const stats = {}, seen = new Map();
  for (const entry of entries) {
    const { where } = entry;
    const ref = entry.cardId ?? entry.card;
    const card = ref && (index.byId.get(ref) ?? (index.bySection.get(entry.sectionId) ?? []).find(c => String(c.title).toLowerCase() === ref.toLowerCase()));
    if (!card) {
      if (entry.cardId && !lenient) warnings.push({ where, message: 'the card is not published, so its stats are skipped.' });
      else if (!entry.cardId) errors.push({ where, message: ref ? `unknown card "${ref}".` : 'a stats block needs "card".' });
      continue;
    }
    if (!/^https:\/\/[^/\s]+\//.test(entry.source ?? '')) { errors.push({ where, message: 'stats need "stats-source:" (an https page that gives these numbers).' }); continue; }
    const before = errors.length;
    const values = parseStatValue(entry.value, where, errors);
    if (errors.length > before) continue;
    if (seen.has(card.id)) { errors.push({ where, message: `${card.title} already has stats in ${seen.get(card.id)}.` }); continue; }
    seen.set(card.id, where);
    stats[card.id] = values;
  }
  return stats;
}

// sources from loadQuizSources; cards from catalogFromSections; parents from the compiled taxonomy.
// Returns {items, stats, lines, errors, warnings}. lines are every spoken sentence, for the narrator.
export function compileBank({ sources, cards, parents = {}, lenient = false }) {
  const errors = [], warnings = [];
  const index = indexCards(cards);
  const raws = [], statEntries = [...(sources.stats ?? [])];
  for (const entry of sources.inline ?? []) {
    const questions = inlineQuestions(entry, entry.where ?? `card ${entry.cardId}`, { errors });
    // A card that didn't publish (draft, or its picture failed) takes its questions with it.
    if (!index.byId.has(entry.cardId) && !lenient) {
      if (questions.length) warnings.push({ where: entry.where ?? entry.cardId, message: 'the card is not published, so its quiz questions are skipped.' });
      continue;
    }
    raws.push(...questions);
  }
  for (const { file, text } of sources.files ?? []) {
    try {
      const parsed = parseQuizFile(text, file);
      if (!validProvenance(parsed.provenance)) errors.push({ where: file, message: 'front matter needs "model:" and "generated-at:" (UTC, from date -u +%Y-%m-%dT%H:%M:%SZ).' });
      raws.push(...parsed.questions);
      statEntries.push(...parsed.stats);
    } catch (error) {
      errors.push({ where: file, message: error.message });
    }
  }
  const items = [], seenKeys = new Map(), ids = new Set();
  for (const raw of raws) {
    const item = compileQuestion(raw, index, errors, warnings, { lenient });
    if (!item) continue;
    if (seenKeys.has(item.key)) { errors.push({ where: raw.where, message: `repeats a question already in ${seenKeys.get(item.key)}.` }); continue; }
    seenKeys.set(item.key, raw.where);
    const base = `${item.section}-${item.type}-${slugify(words(item.slugFrom).slice(0, 6).join(' '))}`.slice(0, 90).replace(/-+$/, '');
    let id = base;
    for (let n = 2; ids.has(id); n++) id = `${base}-${n}`;
    ids.add(id);
    const { key, slugFrom, ...rest } = item;
    items.push({ id, ...rest, root: rootOf(item.section, parents) });
  }
  const stats = compileStats(statEntries, index, errors, warnings, lenient);
  const fixed = [...Object.values(UI_LINES), ...Object.values(VERSUS_ASK).flat()];
  const lines = [...new Set([...fixed, ...items.flatMap(item => [item.ask, item.hint, item.why, item.say, ...(item.baskets ?? []).map(b => b.label)])].filter(Boolean))].sort();
  return { items, stats, lines, errors, warnings };
}

// stats: {cardId: {length, weight, ...}} in base units. ui and versus lines are spoken by key / text.
export function bankScript(items, stats = {}) {
  const sortedStats = Object.fromEntries(Object.entries(stats).sort(([a], [b]) => a.localeCompare(b)));
  return '// Generated by npm run content:build from card quiz lines and content/quizzes (QUIZ.md).\n' +
    'const atlasQuizBank = {"version":2,"items":[' + (items.length ? '\n' + items.map(item => JSON.stringify(item)).join(',\n') + '\n' : '') + '],' +
    '"stats":' + JSON.stringify(sortedStats) + ',"versus":' + JSON.stringify(VERSUS_ASK) + ',"ui":' + JSON.stringify(UI_LINES) + '};\n';
}

// ---------- Offline check (packs:check, ship) ----------

// Cards a question may use: published ones (content/sections), plus the cards of the pack being
// checked. Other packs' cards don't count: one whose picture failed is never published.
export function checkingCatalog(root = defaultRoot, extraPacks = []) {
  const sections = new Map();
  const dir = join(root, 'content', 'sections');
  for (const name of existsSync(dir) ? readdirSync(dir).filter(n => n.endsWith('.json')) : []) {
    try { const s = JSON.parse(readFileSync(join(dir, name), 'utf8')); if (s.status !== 'draft') sections.set(s.id, s); } catch { /* content:check reports it */ }
  }
  const cards = new Map(catalogFromSections([...sections.values()]).map(c => [c.id, c]));
  for (const file of extraPacks) {
    try {
      for (const c of catalogFromSections(readPack(file).pack.sections)) if (!cards.has(c.id)) cards.set(c.id, c);
    } catch { /* reported by packs:check */ }
  }
  return [...cards.values()];
}

// Check quiz files (default: all) and, when given, the inline questions of these pack files.
export function checkQuiz({ root = defaultRoot, files = quizFiles(root), packs = [] } = {}) {
  const cards = checkingCatalog(root, packs);
  const inline = [], stats = [];
  for (const file of packs) {
    try {
      const expanded = readPack(file);
      for (const q of expanded.quiz) inline.push({ ...q, where: `card ${q.cardId}` });
      for (const s of expanded.stats) stats.push({ ...s, where: `card ${s.cardId}` });
    } catch { /* reported by packs:check */ }
  }
  const sources = { inline, stats, files: files.map(file => ({ file: rel(root, resolve(file)), text: readFileSync(file, 'utf8') })) };
  return compileBank({ sources, cards, lenient: false });
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const [command, ...named] = process.argv.slice(2);
  if (command !== 'check') { console.error('Usage: node scripts/quiz-bank.mjs check [content/quizzes/<file>.md ...]'); process.exit(2); }
  const files = named.length ? named.map(f => resolve(f)) : quizFiles();
  const { items, stats, errors, warnings } = checkQuiz({ files });
  for (const e of errors) console.log(`  ERROR   ${e.where}: ${e.message}`);
  for (const w of warnings) console.log(`  warning ${w.where}: ${w.message}`);
  console.log(`Checked ${files.length} quiz file(s): ${items.length} question(s), ${Object.keys(stats).length} card(s) with stats, ${errors.length} error(s), ${warnings.length} warning(s).`);
  process.exitCode = errors.length ? 1 : 0;
}
