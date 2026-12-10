#!/usr/bin/env node
// Learn to Read content factory: validates reading/ and compiles it into dist/reading-data.js.
//
//   node scripts/reading.mjs check [--strict]   validate sources and that dist/ is current (part of npm test)
//   node scripts/reading.mjs lint <file|id>...  errors for those files only (for parallel authoring)
//   node scripts/reading.mjs build [--force]    write dist/reading-data.js, lexicon and book art under dist/media/reading/
//   node scripts/reading.mjs words <n> [--new] [--all]   decodable words at lesson n (--new: using this lesson's new skills)
//   node scripts/reading.mjs why <word> [n]     explain whether a word is decodable and what blocks it
//   node scripts/reading.mjs stats              counts of lessons, books, adventures, words, clips
//   node scripts/reading.mjs sequence           scope-and-sequence mapping table (Markdown) for the private curriculum
//   node scripts/reading.mjs audio [--json]     pilot audition worklist: phonemes, whole words and blends not yet approved
//
// The decodability rules live in dist/reading-engine.js so the browser and this checker agree exactly.
// --strict also requires every curriculum lesson to have a lesson file (the full-scale target), a stage and
// reference mapping for every lesson, and an approved audition for every pilot clip.
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync, rmSync, statSync } from 'node:fs';
import { join, dirname, basename, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { runInNewContext } from 'node:vm';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
// Sources live in a private working directory or R2, not in Git: READING_SRC points at them (default reading/).
const SRC = process.env.READING_SRC ? resolve(process.env.READING_SRC) : join(ROOT, 'reading');
export const hasSources = (root = SRC) => existsSync(join(root, 'curriculum.json'));
const DIST = join(ROOT, 'dist');
const OUT = join(DIST, 'reading-data.js');
const MEDIA = join(DIST, 'media', 'reading');
// The compiled lexicon holds only words used in reviewed content, so generated practice never surfaces an
// unreviewed word. The full lexicon (for optional atlas word help) is fetched lazily from dist/media/reading/.

export function loadEngine() {
  const sandbox = {};
  sandbox.globalThis = sandbox;
  runInNewContext(readFileSync(join(DIST, 'reading-engine.js'), 'utf8'), sandbox);
  return sandbox.ReadingEngine;
}
const readJson = f => JSON.parse(readFileSync(f, 'utf8'));
const jsonFiles = dir => existsSync(dir) ? readdirSync(dir).filter(f => f.endsWith('.json')).sort().map(f => join(dir, f)) : [];

export function loadSources(root = SRC) {
  const curriculum = readJson(join(root, 'curriculum.json'));
  // Lexicon: base.tsv plus any other .tsv; overrides.tsv replaces a word's entries entirely.
  const lexicon = {}, rank = {}, overridden = new Set();
  const lexDir = join(root, 'lexicon');
  const files = existsSync(lexDir) ? readdirSync(lexDir).filter(f => f.endsWith('.tsv')).sort((a, b) => (a === 'overrides.tsv') - (b === 'overrides.tsv')) : [];
  for (const f of files) {
    for (const line of readFileSync(join(lexDir, f), 'utf8').split('\n')) {
      if (!line.trim() || line.startsWith('#')) continue;
      const [word, tokens, r] = line.split('\t');
      const w = word.trim().toLowerCase();
      if (f === 'overrides.tsv' && !overridden.has(w)) { lexicon[w] = []; overridden.add(w); }
      const list = lexicon[w] || (lexicon[w] = []);
      if (tokens && !list.includes(tokens.trim())) list.push(tokens.trim());
      if (r && !(w in rank)) rank[w] = +r;
    }
  }
  const lessons = jsonFiles(join(root, 'lessons')).map(f => ({ ...readJson(f), _file: f }));
  const books = jsonFiles(join(root, 'books')).map(f => ({ ...readJson(f), _file: f }));
  const adventures = jsonFiles(join(root, 'adventures')).map(f => ({ ...readJson(f), _file: f }));
  const pictures = Object.assign({}, ...jsonFiles(join(root, 'pictures')).map(readJson));
  const atlas = jsonFiles(join(root, 'atlas')).flatMap(f => { const d = readJson(f); return (d.entries || []).map(e => ({ ...e, _file: f })); });
  const audioLock = existsSync(join(root, 'audio-lock.json')) ? readJson(join(root, 'audio-lock.json')) : {};
  const audioReview = existsSync(join(root, 'audio-review.json')) ? readJson(join(root, 'audio-review.json')) : {};
  return { curriculum, lexicon, rank, lessons, books, adventures, pictures, atlas, audioLock, audioReview };
}

// ---------------------------------------------------------------- validation
const SAFE_SVG = s => !/<script|<foreignObject|\bon[a-z]+\s*=|href\s*=\s*["'](?!#)|url\((?!#)|<!ENTITY/i.test(s);

export function validate(src, { strict = false } = {}) {
  const E = loadEngine();
  const cur = E.Curriculum({ curriculum: src.curriculum, lexicon: src.lexicon });
  const errors = [], warnings = [];
  const err = (where, msg) => errors.push(`${where}: ${msg}`);
  const warn = (where, msg) => warnings.push(`${where}: ${msg}`);
  const lessonsByN = new Map(src.curriculum.lessons.map(l => [l.n, l]));
  const ids = new Map();
  const claim = (id, where) => { if (ids.has(id)) err(where, `duplicate id "${id}" (also ${ids.get(id)})`); else ids.set(id, where); };

  // Curriculum sanity
  const seenTricky = new Map(), seenKey = new Map();
  for (const l of src.curriculum.lessons) {
    claim(l.id, 'curriculum');
    for (const w of l.tricky) {
      if (seenTricky.has(w)) err('curriculum ' + l.id, `tricky word "${w}" already introduced in ${seenTricky.get(w)}`);
      seenTricky.set(w, l.id);
      if (!src.lexicon[w.toLowerCase()]) warn('curriculum ' + l.id, `tricky word "${w}" has no lexicon entry (no pronunciation data)`);
    }
    for (const s of l.skills) for (const k of s.keys) {
      if (!/^\+?[a-z_]+:[a-z+]*$/.test(k)) err('curriculum ' + l.id, `bad skill key "${k}"`);
      if (seenKey.has(k) && seenKey.get(k) !== l.id) warn('curriculum ' + l.id, `key "${k}" already taught in ${seenKey.get(k)}`);
      if (!seenKey.has(k)) seenKey.set(k, l.id);
      if (!s.keyWord || !src.lexicon[s.keyWord]) warn('curriculum ' + l.id, `key word "${s.keyWord}" missing from lexicon`);
      const phones = k.split(':')[1] ? k.split(':')[1].split('+') : [];
      const unknown = phones.filter(p => !E.PHONEMES[p]);
      if (unknown.length) err('curriculum ' + l.id, `key "${k}" uses ${unknown.join(', ')}, not a US English phoneme (see ReadingEngine.PHONEMES)`);
    }
    if (l.stage == null) (strict ? err : warn)('curriculum ' + l.id, `no "stage" (one of review, ${E.STAGES.join(', ')})`);
    else if (l.stage !== 'review' && !E.STAGES.includes(l.stage)) err('curriculum ' + l.id, `unknown stage "${l.stage}"`);
    if (!l.ref) (strict ? err : warn)('curriculum ' + l.id, 'no "ref" mapping it to the reference scope and sequence');
  }
  for (const e of E.stageOrder(src.curriculum.lessons)) {
    if (!e.lesson.deviation) err('curriculum ' + e.lesson.id, `starts ${e.stage} before ${e.ahead.join(', ')}; add a "deviation" saying why`);
  }
  // Lexicon: every phone is in the inventory, and every word with an irregular segment is introduced as tricky
  // before any text can use it (the decodability check enforces that; this names the heart part).
  for (const [w, list] of Object.entries(src.lexicon)) {
    for (const entry of list) {
      const bad = E.parseTokens(entry).flatMap(t => t.phones).filter(p => !E.PHONEMES[p]);
      if (bad.length) err('lexicon ' + w, `unknown phone ${[...new Set(bad)].join(', ')} in "${entry}"`);
    }
  }

  // Text helpers
  const wordsOf = text => E.textWords(text).filter(x => x.word).map(x => x.word);
  function checkText(where, text, n, { names = [], allowUnknown = false } = {}) {
    const bad = [];
    for (const w of wordsOf(text)) {
      if (names.map(x => x.toLowerCase()).includes(w)) continue;
      if (/['-]/.test(w)) { bad.push(`"${w}" (contractions and hyphens are not yet in the lexicon)`); continue; }
      const r = cur.decodable(w, n);
      if (!r.known && !allowUnknown) bad.push(`"${w}" is not in the lexicon (python3 scripts/reading-lexicon.py add <file> ${w})`);
      else if (r.known && !r.ok && r.missing.some(k => k.endsWith('!'))) bad.push(`"${w}" has an irregular part (${r.missing.filter(k => k.endsWith('!')).map(k => k.split(':')[0]).join(', ')}); introduce it as a tricky word first`);
      else if (r.known && !r.ok && r.tricky) bad.push(`"${w}" is a tricky word, introduced at lesson ${r.lesson}`);
      else if (r.known && !r.ok) bad.push(`"${w}" needs ${r.lesson === Infinity ? 'untaught ' + (r.missing.join(', ') || 'patterns') : 'lesson ' + r.lesson}`);
    }
    if (bad.length) err(where, `not decodable at lesson ${n}: ${bad.join('; ')}`);
  }
  const checkWord = (where, w, n) => checkText(where, w, n);
  function checkNames(where, names, n) {
    for (const name of names || []) {
      const r = cur.decodable(name, n);
      if (!r.ok) err(where, `name "${name}" is not decodable at lesson ${n}${r.known ? '' : ' (not in lexicon; add it to reading/lexicon/names.tsv)'}`);
    }
  }
  function checkQuestion(where, q, n, names) {
    if (!q.q && !q.prompt) err(where, 'question needs "q" (narrated)');
    const opts = q.options || [];
    if (opts.length < 2) err(where, 'question needs at least two options');
    if (new Set(opts.map(o => o.toLowerCase())).size !== opts.length) err(where, 'question options repeat');
    if (!opts.includes(q.answer)) err(where, `answer "${q.answer}" is not one of the options`);
    opts.forEach(o => checkText(where + ' option', o, n, { names }));
  }

  // Lessons
  const practisedBy = new Map();     // word -> first lesson n where practised
  const lessonFiles = new Map();
  for (const L of src.lessons) {
    const where = basename(L._file);
    const c = src.curriculum.lessons.find(l => l.id === L.id);
    if (!c) { err(where, `id "${L.id}" is not in curriculum.json`); continue; }
    if (lessonFiles.has(L.id)) err(where, 'duplicate lesson file');
    lessonFiles.set(L.id, L);
    const n = c.n;
    const newKeys = c.skills.flatMap(s => s.keys);
    const practice = new Set();
    const req = (field, min) => { if (!Array.isArray(L[field]) || L[field].length < min) err(where, `"${field}" needs at least ${min} items`); };
    req('blend', 4); req('spell', 3); req('transfer', 2); req('sentences', 2);
    for (const w of L.blend || []) { checkWord(where + ' blend', w, n); practice.add(w); }
    if (newKeys.length && (L.blend || []).length) {
      const usesNew = (L.blend || []).filter(w => cur.entries(w).some(t => t.some(x => newKeys.includes(x.key))));
      if (usesNew.length < Math.min(3, (L.blend || []).length)) err(where, `blend words should practise this lesson's new pattern (${newKeys.join(', ')}); only ${usesNew.length} do`);
    }
    for (const w of L.spell || []) { checkWord(where + ' spell', w, n); practice.add(w); if (!cur.entries(w).length) err(where, `spell word "${w}" has no lexicon entry`); }
    for (const chain of L.wordLab || []) {
      if (!Array.isArray(chain) || chain.length < 3) { err(where, 'each wordLab chain needs 3+ words'); continue; }
      chain.forEach(w => { checkWord(where + ' wordLab', w, n); practice.add(w); });
      for (let i = 1; i < chain.length; i++) {
        const a = cur.entries(chain[i - 1])[0], b = cur.entries(chain[i])[0];
        if (!a || !b) continue;
        const d = a.length === b.length ? a.filter((t, j) => t.g !== b[j].g).length : 99;
        const add = Math.abs(a.length - b.length) === 1;
        if (d !== 1 && !add) err(where, `wordLab "${chain[i - 1]}" → "${chain[i]}" should change, add or remove one sound`);
      }
    }
    for (const t of L.tricky || []) {
      if (!c.tricky.includes(t.word)) err(where, `tricky word "${t.word}" is not introduced by this lesson in curriculum.json`);
      if (t.heart && !t.word.includes(t.heart)) err(where, `heart part "${t.heart}" is not in "${t.word}"`);
      const marked = (cur.entries(t.word)[0] || []).filter(x => x.irregular).map(x => x.g.replace(/^\+/, ''));
      if (t.heart && marked.length && !marked.includes(t.heart)) warn(where, `heart part "${t.heart}" differs from the lexicon's irregular part (${marked.join(', ')})`);
    }
    for (const t of c.tricky) if (!(L.tricky || []).some(x => x.word === t)) err(where, `curriculum introduces tricky word "${t}"; add it to "tricky" with its heart part`);
    (L.sentences || []).forEach((s, i) => {
      const sw = `${where} sentences[${i}]`;
      checkText(sw, s.text, n, { names: L.names });
      wordsOf(s.text).forEach(w => practice.add(w));
      if (wordsOf(s.text).length > 6 + Math.floor(n / 8)) warn(sw, 'long sentence for this level');
      if (s.pictures) {
        if (!Array.isArray(s.pictures) || s.pictures.length < 2) err(sw, '"pictures" needs 2+ choices');
        if (!s.pictures.includes(s.answer)) err(sw, '"answer" must be one of "pictures"');
      }
      if (s.question) checkQuestion(sw + ' question', s.question, n, L.names);
    });
    (L.readAndDo || []).forEach((r, i) => {
      const rw = `${where} readAndDo[${i}]`;
      checkText(rw, r.text, n, { names: L.names });
      if (!Array.isArray(r.scene) || r.scene.length < 2) err(rw, '"scene" needs 2+ objects');
      else if (!r.scene.some(o => o.id === r.answer)) err(rw, '"answer" must be a scene object id');
    });
    checkNames(where + ' names', L.names, n);
    for (const w of L.transfer || []) {
      checkWord(where + ' transfer', w, n);
      if (practice.has(w)) err(where, `transfer word "${w}" is also practised in this lesson; transfer words must be unfamiliar`);
      if (practisedBy.has(w) && practisedBy.get(w) < n) err(where, `transfer word "${w}" was practised in lesson ${practisedBy.get(w)}`);
    }
    for (const a of L.alien || []) {
      const aw = `${where} alien "${a.word}"`;
      if (!a.word || !a.tokens) { err(aw, 'needs "word" and "tokens"'); continue; }
      const toks = E.parseTokens(a.tokens);
      const spelled = toks.map(t => t.split ? t.g[0] : t.g.replace(/^\+/, '')).join('');
      const rebuilt = a.word.replace(/e$/, toks.some(t => t.split) ? '' : 'e');
      if (spelled !== a.word && spelled !== rebuilt.replace(/e$/, '')) err(aw, `tokens spell "${spelled}"`);
      const late = toks.filter(t => !(cur.keyLesson[t.key] <= n));
      if (late.length) err(aw, `uses untaught ${late.map(t => t.key).join(', ')}`);
      if (src.lexicon[a.word]) err(aw, 'is a real word; alien words must be invented');
      if (a.word.length > 7) warn(aw, 'long alien word');
    }
    const ORAL = ['first-sound', 'last-sound', 'rhyme', 'count-sounds', 'delete-first', 'delete-last', 'same-sound'];
    (L.oral || []).forEach((o, i) => {
      const ow = `${where} oral[${i}]`;
      if (!ORAL.includes(o.type)) err(ow, `type must be one of ${ORAL.join(', ')}`);
      // Oral tasks are heard, not read, so their words need pronunciations but need not be decodable.
      [o.word, ...(o.options || [])].forEach(w => { if (w && !src.lexicon[String(w).toLowerCase()]) err(ow, `"${w}" has no lexicon entry, so it has no audio`); });
      if (o.type === 'count-sounds') {
        const e = cur.entries(o.word)[0];
        const phones = e ? e.reduce((n, t) => n + t.phones.length, 0) : null;
        if (phones !== o.answer) err(ow, `"${o.word}" has ${phones} sounds, not ${o.answer}`);
      } else if (!(o.options || []).includes(o.answer)) err(ow, 'answer must be one of options');
    });
    for (const v of L.vocab || []) {
      if (!v.word || !v.meaning) err(where, 'vocab entries need "word" and "meaning"');
      else if (!cur.decodable(v.word, n).ok) err(where, `vocab word "${v.word}" is not decodable here`);
    }
    for (const w of practice) if (!practisedBy.has(w)) practisedBy.set(w, n);
  }
  const missing = src.curriculum.lessons.filter(l => !lessonFiles.has(l.id)).map(l => l.id);
  if (missing.length) (strict ? err : warn)('lessons', `${missing.length} curriculum lessons have no lesson file yet (${missing.slice(0, 6).join(', ')}${missing.length > 6 ? '…' : ''})`);

  // Books
  for (const B of src.books) {
    const where = basename(B._file);
    claim(B.id, where);
    const n = B.afterLesson;
    if (!lessonsByN.has(n)) { err(where, `"afterLesson" ${n} is not a curriculum lesson`); continue; }
    if (!B.credit) err(where, 'needs "credit" (provenance of text and art)');
    checkText(where + ' title', B.title, n, { names: B.names });
    checkNames(where + ' names', B.names, n);
    if (!Array.isArray(B.pages) || B.pages.length < 3) err(where, 'needs at least 3 pages');
    let decodablePages = 0;
    (B.pages || []).forEach((p, i) => {
      const pw = `${where} page ${i + 1}`;
      if (p.narrated) { if (!B.readTogether) err(pw, 'narrated pages only belong in Read Together books ("readTogether": true)'); }
      else { decodablePages++; checkText(pw, p.text, n, { names: B.names }); if (wordsOf(p.text).length > 12 + n / 3) warn(pw, 'long page for this level'); }
      if (p.art) {
        const file = join(SRC, 'books', 'art', p.art);
        if (!existsSync(file)) err(pw, `art "${p.art}" not found in reading/books/art/`);
        else {
          const svg = readFileSync(file, 'utf8');
          if (!SAFE_SVG(svg)) err(pw, `art "${p.art}" contains script, external references or event handlers`);
          if (svg.length > 16000) warn(pw, `art "${p.art}" is ${svg.length} bytes; keep under 16 KB`);
          if (shippedArt(p.art) === p.art) warn(pw, `art "${p.art}" has no current WebP rendering (the release only accepts raster media): run node scripts/reading-art.mjs`);
        }
      } else warn(pw, 'no art');
      if (p.alt == null && p.art) err(pw, 'art needs "alt" text');
    });
    if (B.readTogether && !(B.pages || []).some(p => p.narrated)) err(where, 'Read Together books alternate narrated and decodable pages');
    if (decodablePages < 2) err(where, 'needs at least 2 decodable pages');
    (B.questions || []).forEach((q, i) => checkQuestion(`${where} question ${i + 1}`, q, n, B.names));
    if (!(B.questions || []).length) err(where, 'needs at least one comprehension question');
    for (const v of B.vocab || []) if (!v.word || !v.meaning) err(where, 'vocab entries need "word" and "meaning"');
  }

  // Adventures: independent text is decodable at each mission's minLesson; narrated text is labelled.
  for (const A of src.adventures) {
    const where = basename(A._file);
    claim(A.id, where);
    if (!A.title || !A.theme) err(where, 'needs "title" and "theme"');
    if (!Array.isArray(A.missions) || !A.missions.length) err(where, 'needs missions');
    for (const M of A.missions || []) {
      claim(A.id + '/' + M.id, where);
      const n = M.minLesson;
      if (!lessonsByN.has(n)) { err(where + ' ' + M.id, `minLesson ${n} is not a lesson`); continue; }
      for (const t of M.tasks || []) {
        const tw = `${where} ${M.id} ${t.type}`;
        if (t.text) checkText(tw, t.text, n, { names: A.names });
        for (const w of t.words || []) checkWord(tw, w, n);
        for (const o of t.options || []) checkText(tw + ' option', o, n, { names: A.names });
        if (t.options && t.answer && !t.options.includes(t.answer)) err(tw, 'answer must be one of options');
        if (t.scene && t.answer && !t.scene.some(o => o.id === t.answer)) err(tw, 'answer must be a scene object id');
      }
    }
    checkNames(where + ' names', A.names, Math.min(...(A.missions || [{ minLesson: 999 }]).map(m => m.minLesson)));
  }

  // Atlas easy-read descriptions: decodable at their level, or explicitly assisted.
  for (const e of src.atlas) {
    const where = `${basename(e._file)} ${e.cardId}`;
    if (!e.cardId || !e.text || !e.level) { err(where, 'needs cardId, level and text'); continue; }
    if (!e.assisted) checkText(where, e.text, e.level, { names: e.names });
  }
  // Early connected text: some sentence or book must come before the last letter of the alphabet is taught.
  const lettersAt = new Map(), seenLetters = new Set();
  for (const l of src.curriculum.lessons) {
    for (const s of l.skills) for (const k of s.keys) for (const c of k.split(':')[0].replace(/[^a-z]/g, '')) seenLetters.add(c);
    lettersAt.set(l.n, seenLetters.size);
  }
  const alphabetAt = [...lettersAt].find(([, size]) => size >= 26)?.[0];
  if (alphabetAt && (src.lessons.length || src.books.length)) {
    const nOf = id => src.curriculum.lessons.find(l => l.id === id)?.n ?? Infinity;
    const firstText = Math.min(...src.lessons.filter(L => (L.sentences || []).length).map(L => nOf(L.id)), ...src.books.map(B => B.afterLesson));
    if (!(firstText < alphabetAt)) err('curriculum', `connected text first appears at lesson ${firstText === Infinity ? 'none' : firstText}, but the alphabet is complete at lesson ${alphabetAt}; read sentences long before the last letter`);
  }

  const audio = validateAudio(src, E, cur);
  errors.push(...audio.errors);
  if (strict) errors.push(...audio.plan.filter(c => c.status !== 'approved').map(c => `audio ${c.id}: ${c.status} (pilot ${c.kind}, used in ${c.lesson})`));
  else warnings.push(...audio.plan.filter(c => c.status !== 'approved').map(c => `audio ${c.id}: ${c.status}`));
  return { errors, warnings, cur, E, audio: audio.plan };
}

// ---------------------------------------------------------------- audio
// audio-lock.json: { "<clip id>": { file, kind?, text?, source: "recorded"|"tts", voice?, method?, credit } }
// audio-review.json: { "<clip id>": { status: "approved"|"rejected"|"pending", reviewer, at, notes? } }
// Clip ids are 'ph:<phone>', 'b:<word>', 'w:<word>', 's:<hash>' and 'p:<prompt id>' (ReadingEngine.clipKind).
const REVIEW_STATUS = ['approved', 'rejected', 'pending'];
export function validateAudio(src, E = loadEngine(), cur = E.Curriculum({ curriculum: src.curriculum, lexicon: src.lexicon })) {
  const errors = [];
  for (const [id, entry] of Object.entries(src.audioLock)) {
    const kind = E.clipKind(id), where = 'audio-lock ' + id;
    if (!kind) { errors.push(`${where}: id must start with ph:, b:, w:, s: or p:`); continue; }
    if (!entry || typeof entry.file !== 'string' || !/^audio\/reading\/[a-z0-9][a-z0-9_.-]{0,160}\.(?:mp3|m4a|ogg)$/.test(entry.file)) errors.push(`${where}: "file" must be audio/reading/<name>.mp3|m4a|ogg`);
    if (kind === 'phoneme' && !E.PHONEMES[id.slice(3)]) errors.push(`${where}: "${id.slice(3)}" is not a US English phoneme`);
    if ((kind === 'phoneme' || kind === 'blend') && !['recorded', 'tts'].includes(entry && entry.source)) errors.push(`${where}: "source" must be "recorded" or "tts"`);
    if ((kind === 'phoneme' || kind === 'blend') && !(entry && entry.credit)) errors.push(`${where}: needs "credit" (who recorded or generated it, and the licence)`);
    if (kind === 'blend' && entry && entry.method === 'concatenated') errors.push(`${where}: blends are one connected recording, never joined sound clips`);
  }
  for (const [id, r] of Object.entries(src.audioReview)) {
    if (!r || !REVIEW_STATUS.includes(r.status)) errors.push(`audio-review ${id}: "status" must be ${REVIEW_STATUS.join(', ')}`);
    else if (r.status !== 'pending' && !(r.reviewer && r.at)) errors.push(`audio-review ${id}: an audition needs "reviewer" and "at"`);
  }
  return { errors, plan: audioPlan(src, E, cur) };
}

// Clips the playable pilot needs auditioned: every phoneme its lessons teach, every whole word it practises,
// and a connected blend for each blending word. Status: approved, pending (clip exists, not approved),
// rejected, or missing.
export function audioPlan(src, E = loadEngine(), cur = E.Curriculum({ curriculum: src.curriculum, lexicon: src.lexicon })) {
  const need = new Map();
  const add = (id, kind, lesson) => { if (!need.has(id)) need.set(id, { id, kind, lesson }); };
  const byId = new Map(src.curriculum.lessons.map(l => [l.id, l]));
  for (const L of [...src.lessons].sort((a, b) => (byId.get(a.id)?.n ?? 0) - (byId.get(b.id)?.n ?? 0))) {
    const c = byId.get(L.id);
    if (!c) continue;
    for (const s of c.skills) {
      for (const k of s.keys) for (const p of (k.split(':')[1] || '').split('+').filter(Boolean)) add('ph:' + p, 'phoneme', L.id);
      if (s.keyWord) add('w:' + s.keyWord.toLowerCase(), 'word', L.id);
    }
    for (const w of [...(L.blend || []), ...(L.spell || []), ...c.tricky]) add('w:' + w.toLowerCase(), 'word', L.id);
    for (const w of L.blend || []) add('b:' + w.toLowerCase(), 'blend', L.id);
  }
  return [...need.values()].map(c => {
    const entry = src.audioLock[c.id], review = src.audioReview[c.id], status = review && review.status;
    return { ...c, status: !entry ? 'missing' : status === 'approved' || status === 'rejected' ? status : 'pending',
      ok: E.clipPolicy(c.id, entry, review).ok };
  });
}

// ---------------------------------------------------------------- scope and sequence
// The mapping document for the private curriculum, generated from it so it cannot drift: per lesson, its stage,
// each pattern as grapheme -> phoneme (IPA) with the grapheme's letter names, tricky words, the reference
// mapping ("ref") and any written deviation from the reference order.
export function sequenceTable(src, E = loadEngine()) {
  const cell = v => String(v ?? '').replace(/\|/g, '\\|');
  const rows = src.curriculum.lessons.map(l => {
    const patterns = l.skills.flatMap(s => s.keys.map(k => {
      const [g, ph] = k.split(':');
      const shown = g.replace(/^\+/, '-');
      return `${shown} → ${E.phonemeIPA(ph ? ph.split('+') : [])} (${E.letterNames(g).join('-')})`;
    }));
    return `| ${l.n} | ${cell(l.id)} | ${cell(l.stage || '')} | ${cell(patterns.join('; '))} | ${cell(l.tricky.join(', '))} | ${cell(l.ref || '')} | ${cell(l.deviation || '')} |`;
  });
  return ['| n | Lesson | Stage | Patterns: grapheme → phoneme (letter names) | Tricky words | Reference | Deviation |',
    '|---|---|---|---|---|---|---|', ...rows].join('\n');
}

// ---------------------------------------------------------------- build
function usedWords(src, E) {
  const set = new Set();
  const add = t => { if (t) E.textWords(t).forEach(x => { if (x.word) set.add(x.word); }); };
  for (const l of src.curriculum.lessons) { l.tricky.forEach(w => set.add(w.toLowerCase())); l.skills.forEach(s => add(s.keyWord)); }
  for (const L of src.lessons) {
    ['blend', 'spell', 'transfer'].forEach(f => (L[f] || []).forEach(add));
    (L.oral || []).forEach(o => [o.word, ...(o.options || [])].forEach(add));
    (L.wordLab || []).flat().forEach(add);
    (L.sentences || []).forEach(s => { add(s.text); s.question && s.question.options.forEach(add); });
    (L.readAndDo || []).forEach(r => add(r.text));
    (L.vocab || []).forEach(v => add(v.word));
    (L.names || []).forEach(add);
    (L.teach || []).forEach(t => (t.examples || []).forEach(add));
  }
  for (const B of src.books) { add(B.title); (B.names || []).forEach(add); B.pages.forEach(p => add(p.text)); (B.questions || []).forEach(q => q.options.forEach(add)); }
  for (const A of src.adventures) for (const M of A.missions || []) for (const t of M.tasks || []) { add(t.text); (t.words || []).forEach(add); (t.options || []).forEach(add); }
  for (const e of src.atlas) add(e.text);
  return set;
}

// Book art is authored as SVG; the browser release accepts raster media only, so a page ships
// the WebP that scripts/reading-art.mjs renders beside the SVG once it is current.
function shippedArt(name) {
  const svg = join(SRC, 'books', 'art', name), webp = svg.replace(/\.svg$/, '.webp');
  return name.endsWith('.svg') && existsSync(webp) && statSync(webp).mtimeMs >= statSync(svg).mtimeMs ? name.replace(/\.svg$/, '.webp') : name;
}
function shippedArtFiles() {
  const dir = join(SRC, 'books', 'art');
  return existsSync(dir) ? readdirSync(dir).filter(f => f.endsWith('.svg')).map(shippedArt) : [];
}

export function compile(src, { exists = file => existsSync(join(DIST, file)) } = {}) {
  const E = loadEngine();
  const used = usedWords(src, E);
  const lexicon = {};
  for (const [w, entries] of Object.entries(src.lexicon)) {
    if (used.has(w)) lexicon[w] = entries;
  }
  const strip = o => { const { _file, ...rest } = o; return rest; };
  const lessons = Object.fromEntries(src.lessons.map(l => [l.id, strip(l)]));
  const books = src.books.map(B => ({ ...strip(B), pages: B.pages.map(p => p.art ? { ...p, art: shippedArt(p.art) } : p) })).sort((a, b) => a.afterLesson - b.afterLesson || a.id.localeCompare(b.id));
  const audio = {};
  // Only clips the audition policy allows ship: never unaudited isolated phonemes or blends, never rejected clips.
  for (const [id, entry] of Object.entries(src.audioLock)) {
    if (E.clipPolicy(id, entry, src.audioReview[id]).ok && exists(entry.file)) audio[id] = entry.file;
  }
  const data = {
    curriculum: src.curriculum, lessons, books, adventures: src.adventures.map(strip), pictures: src.pictures,
    lexicon, rank: Object.fromEntries(Object.keys(lexicon).filter(w => src.rank[w]).map(w => [w, src.rank[w]])),
    atlas: src.atlas.map(strip), audio,
    audioReviewed: Object.fromEntries(Object.entries(src.audioReview).filter(([, v]) => v && v.status === 'approved').map(([k]) => [k, 1])),
    fullLexicon: 'media/reading/lexicon.json'
  };
  const body = JSON.stringify(data);
  const version = createHash('sha256').update(body).digest('hex').slice(0, 12);
  const js = '/* Generated by scripts/reading.mjs build from reading/. Do not edit. */\n' +
    'window.ReadingData=' + body.replace(/^\{/, '{"version":"' + version + '",') + ';\n';
  // Full lexicon for optional atlas reading tools, fetched lazily and cached at runtime with other media.
  const full = JSON.stringify({ version: 1, lexicon: src.lexicon });
  return { js, full, version, data };
}

export function build({ force = false } = {}) {
  const src = loadSources();
  const { errors } = validate(src);
  if (errors.length && force) console.warn(`Building anyway (--force) despite ${errors.length} error(s).`);
  else if (errors.length) { console.error(errors.join('\n')); throw new Error(errors.length + ' reading content error(s); nothing written.'); }
  const { js, full } = compile(src);
  writeFileSync(OUT, js);
  mkdirSync(join(MEDIA, 'books'), { recursive: true });
  writeFileSync(join(MEDIA, 'lexicon.json'), full + '\n');
  // Mirror book art exactly: copy current files, remove ones no longer in reading/books/art.
  const artDir = join(SRC, 'books', 'art');
  const art = shippedArtFiles();
  for (const f of readdirSync(join(MEDIA, 'books'))) if (!art.includes(f)) rmSync(join(MEDIA, 'books', f));
  for (const f of art) {
    const from = readFileSync(join(artDir, f));
    const to = join(MEDIA, 'books', f);
    if (!existsSync(to) || !readFileSync(to).equals(from)) writeFileSync(to, from);
  }
  return { bytes: js.length, art: art.length };
}

function check(strict) {
  if (!hasSources()) { console.log('No Learn to Read sources here (they are kept in R2/a private directory; set READING_SRC to check them). Nothing to check.'); return; }
  const src = loadSources();
  const { errors, warnings } = validate(src, { strict });
  if (warnings.length && process.env.READING_VERBOSE) console.warn(warnings.join('\n'));
  // The outputs (dist/reading-data.js, dist/media/reading/) are ignored build files. A fresh
  // checkout such as CI has none, so only the sources are checked there; once built, they must match.
  const built = existsSync(OUT) || existsSync(MEDIA);
  if (!errors.length && !built) console.log('Not built here: checked the sources only (run node scripts/reading.mjs build to check the outputs too).');
  if (!errors.length && built) {
    const { js, full } = compile(src);
    const current = existsSync(OUT) ? readFileSync(OUT, 'utf8') : '';
    if (current !== js) errors.push('dist/reading-data.js is out of date: run node scripts/reading.mjs build');
    const lex = join(MEDIA, 'lexicon.json');
    if (!existsSync(lex) || readFileSync(lex, 'utf8') !== full + '\n') errors.push('dist/media/reading/lexicon.json is out of date: run node scripts/reading.mjs build');
    const artDir = join(SRC, 'books', 'art');
    for (const f of shippedArtFiles()) {
      const to = join(MEDIA, 'books', f);
      if (!existsSync(to) || !readFileSync(to).equals(readFileSync(join(artDir, f)))) errors.push(`dist/media/reading/books/${f} is out of date: run node scripts/reading.mjs build`);
    }
  }
  if (errors.length) { console.error(errors.join('\n')); console.error(`${errors.length} error(s), ${warnings.length} warning(s).`); process.exit(1); }
  console.log(`Reading content valid: ${src.lessons.length}/${src.curriculum.lessons.length} lessons, ${src.books.length} books, ${src.adventures.length} adventures, ${src.atlas.length} easy-read cards; ${warnings.length} warning(s) (READING_VERBOSE=1 to list).`);
}

function main() {
  const [cmd = 'check', ...args] = process.argv.slice(2);
  if (cmd === 'check') return check(args.includes('--strict'));
  if (cmd === 'lint') {
    // Errors for the named files or ids only, so parallel authors are not blocked by each other's drafts.
    const src = loadSources();
    const { errors, warnings } = validate(src, {});
    const names = args.map(a => basename(a));
    const mine = list => list.filter(e => names.some(n => e.startsWith(n) || e.includes(' ' + n.replace(/\.json$/, '') + ' ') || e.includes(n.replace(/\.json$/, ''))));
    const e = mine(errors), w = mine(warnings);
    if (w.length) console.warn(w.join('\n'));
    if (e.length) { console.error(e.join('\n')); console.error(`${e.length} error(s) in ${names.join(', ')}.`); process.exit(1); }
    console.log(`No errors in ${names.join(', ')} (${w.length} warning(s)).`);
    return;
  }
  if (cmd === 'build') { const r = build({ force: args.includes('--force') }); console.log(`Wrote dist/reading-data.js (${Math.round(r.bytes / 1024)} KB) and ${r.art} book pictures.`); return; }
  const src = loadSources();
  const E = loadEngine();
  const cur = E.Curriculum({ curriculum: src.curriculum, lexicon: src.lexicon });
  if (cmd === 'words') {
    const n = +args[0];
    const lesson = src.curriculum.lessons.find(l => l.n === n);
    const keys = lesson.skills.flatMap(s => s.keys);
    const rows = Object.keys(src.lexicon).filter(w => {
      const r = cur.decodable(w, n);
      if (!r.ok || r.tricky) return false;
      if (args.includes('--new')) return keys.length ? cur.entries(w).some(t => t.some(x => keys.includes(x.key))) && r.lesson === n : r.lesson === n;
      return true;
    }).sort((a, b) => (src.rank[a] || 1e9) - (src.rank[b] || 1e9));
    const limit = args.includes('--all') ? rows.length : 150;
    console.log(`Lesson ${n} (${lesson.title}); tricky so far: ${src.curriculum.lessons.filter(l => l.n <= n).flatMap(l => l.tricky).join(', ')}`);
    console.log(rows.slice(0, limit).join(' '));
    console.log(`(${rows.length} words${rows.length > limit ? ', showing the ' + limit + ' commonest; --all for every word' : ''})`);
  } else if (cmd === 'why') {
    const w = (args[0] || '').toLowerCase(), n = args[1] ? +args[1] : null;
    const r = cur.wordLesson(w);
    console.log(w, '| entries:', (src.lexicon[w] || ['(none)']).join(' || '));
    console.log('first readable at lesson', r.lesson === Infinity ? 'never (missing ' + r.missing.join(', ') + ')' : r.lesson, r.tricky ? '(as a tricky word)' : '');
    if (n) console.log('decodable at lesson', n, '?', r.lesson <= n);
  } else if (cmd === 'sequence') {
    console.log(sequenceTable(src, E));
  } else if (cmd === 'audio') {
    const plan = audioPlan(src, E, cur);
    if (args.includes('--json')) { console.log(JSON.stringify(plan, null, 1)); return; }
    const counts = {};
    for (const c of plan) counts[c.status] = (counts[c.status] || 0) + 1;
    for (const c of plan.filter(x => x.status !== 'approved')) console.log(`${c.status.padEnd(8)} ${c.kind.padEnd(7)} ${c.id}  (${c.lesson})`);
    console.log(`${plan.length} pilot clips: ${Object.entries(counts).map(([k, v]) => v + ' ' + k).join(', ')}.`);
  } else if (cmd === 'stats') {
    const { data } = compile(src);
    console.log(JSON.stringify({ lessons: src.lessons.length, curriculum: src.curriculum.lessons.length, books: src.books.length, adventures: src.adventures.length,
      compiledWords: Object.keys(data.lexicon).length, lexicon: Object.keys(src.lexicon).length, clips: Object.keys(data.audio).length }, null, 1));
  } else { console.error('Unknown command ' + cmd); process.exit(2); }
}
if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) main();
