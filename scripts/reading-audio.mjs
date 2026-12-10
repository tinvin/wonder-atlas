#!/usr/bin/env node
// Learn to Read audio: whole-word, sentence and prompt clips recorded with the Atlas Kokoro voice.
//
//   node scripts/reading-audio.mjs list [--json]             every clip the reading section needs
//   node scripts/reading-audio.mjs narrate [--limit N]       record missing or changed clips (incremental)
//   node scripts/reading-audio.mjs check                     every needed clip is recorded and current
//   node scripts/reading-audio.mjs sheet [file.html]         listening sheet for human audition
//   node scripts/reading-audio.mjs approve <ids…> --by "<name>" [--note "…"]
//   node scripts/reading-audio.mjs redo <ids…> --by "<name>" [--note "…"]
//
// Clip ids are exactly what dist/reading-ui.js plays: 'w:<word>', 's:' + hash(text.trim()).toString(36)
// and 'p:<prompt id>'. Files go to dist/audio/reading/<id>-<scriptHash>.mp3 and are recorded in
// reading/audio-lock.json; every new or changed clip starts "pending" in $READING_SRC/audio-review.json.
// Isolated phoneme sounds are never synthesised, and text that writes a sound as /uh/ is left for a
// human recording (see reading/AUDIO.md). Run `node scripts/reading.mjs build` afterwards.
import { createHash } from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, readdirSync, statSync, unlinkSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { compile, loadEngine, loadSources } from './reading.mjs';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const DIST = join(ROOT, 'dist');
const SRC = process.env.READING_SRC ? resolve(process.env.READING_SRC) : join(ROOT, 'reading');
const LOCK = join(SRC, 'audio-lock.json');
const REVIEW = join(SRC, 'audio-review.json');
const SPOKEN = existsSync(join(SRC, 'spoken.json')) ? JSON.parse(readFileSync(join(SRC, 'spoken.json'), 'utf8')) : {};
const AUDIO_DIR = 'audio/reading';
const VOICE = JSON.parse(readFileSync(join(ROOT, 'scripts', 'narration-voice.json'), 'utf8'));
const VERSION = 1;
const ANALYSIS = 1;   // bump when wordPlan changes, so word clips are re-planned
const HUMAN = new Set(['approved', 'rejected']);

const readJson = (file, fallback) => existsSync(file) ? JSON.parse(readFileSync(file, 'utf8')) : fallback;
// Same order and format as scripts/narration-delta.mjs, which merges these files between builds.
const sorted = obj => Object.fromEntries(Object.entries(obj).sort(([a], [b]) => a.localeCompare(b)));
const writeJson = (file, obj) => writeFileSync(file, JSON.stringify(sorted(obj), null, 2) + '\n');

// ---------------------------------------------------------------- pronunciation (ARPAbet-style → Kokoro IPA)
const IPA = {
  s: 's', z: 'z', t: 't', d: 'd', p: 'p', b: 'b', k: 'k', g: 'ɡ', m: 'm', n: 'n', ng: 'ŋ', f: 'f', v: 'v',
  th: 'θ', dh: 'ð', sh: 'ʃ', zh: 'ʒ', ch: 'tʃ', jh: 'dʒ', l: 'l', r: 'ɹ', w: 'w', y: 'j', hh: 'h',
  ae: 'æ', eh: 'ɛ', ih: 'ɪ', aa: 'ɑː', ao: 'ɔː', ah: 'ʌ', ax: 'ə', uh: 'ʊ', ey: 'eɪ', iy: 'iː', ay: 'aɪ',
  ow: 'oʊ', uw: 'uː', aw: 'aʊ', oy: 'ɔɪ', er: 'ɜː'
};
const VOWELS = new Set(['ae', 'eh', 'ih', 'aa', 'ao', 'ah', 'ax', 'uh', 'ey', 'iy', 'ay', 'ow', 'uw', 'aw', 'oy', 'er']);

// Phones of one lexicon entry (cur.entries(word)[i]) in order.
export const phonesOf = entry => entry.flatMap(t => t.phones);
export function toIpa(phones, { stress = false } = {}) {
  let marked = !stress;
  return phones.map(p => {
    if (!(p in IPA)) throw new Error('No IPA for phone ' + p);
    if (!marked && VOWELS.has(p)) { marked = true; return 'ˈ' + IPA[p]; }
    return IPA[p];
  }).join('');
}
// Loose comparison: stress, length, flaps and reduced vowels do not count as differences.
export function normIpa(ipa) {
  return String(ipa).replace(/[ˈˌː\s]/g, '').replace(/ʧ/g, 'tʃ').replace(/ʤ/g, 'dʒ').replace(/ɚ/g, 'ɜ')
    .replace(/ɜɹ/g, 'ɜ').replace(/ɔ(?![ɪɹ])/g, 'ɑ').replace(/ɾ/g, 't').replace(/ᵻ/g, 'ɪ').replace(/[ɐʌ]/g, 'ə').replace(/ᵊ/g, 'ə').replace(/ɡ/g, 'ɡ');
}
const syllables = phones => phones.filter(p => VOWELS.has(p)).length;

// What Kokoro would say for each word on its own (its own phonemizer), via the narrator's Python.
export function kokoroPhonemes(words) {
  if (!words.length) return {};
  const engine = process.env.ATLAS_KOKORO_DIR ?? join(homedir(), '.cache', 'wonder-atlas-kokoro');
  const python = process.env.ATLAS_KOKORO_PYTHON ?? join(engine, 'venv', 'bin', 'python');
  const code = 'import json,sys\nfrom kokoro_onnx.tokenizer import Tokenizer\nt=Tokenizer()\n' +
    'print(json.dumps({w:t.phonemize(w,"' + VOICE.language + '") for w in json.load(sys.stdin)}))';
  const r = spawnSync(python, ['-I', '-c', code], { input: JSON.stringify(words), encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
  if (r.status !== 0) throw new Error('Could not run the Kokoro phonemizer (bash scripts/setup-narration.sh):\n' + (r.stderr || '').slice(-800));
  return JSON.parse(r.stdout.trim().split('\n').pop());
}

// Decide how to voice one word clip from the lexicon and Kokoro's own reading of the word.
//   plain text when Kokoro already says the first lexicon pronunciation;
//   otherwise our phonemes for one-syllable words (stress is then unambiguous), plain text for longer ones;
//   review status check-homograph (2+ pronunciations) or check-pronunciation (Kokoro disagrees).
export function wordPlan(word, entries, kokoro) {
  const ours = entries.map(e => phonesOf(e));
  if (!ours.length) return { status: 'check-pronunciation', note: 'no lexicon pronunciation' };
  // Kokoro's own reading is kept when it is one of the lexicon's pronunciations (most natural);
  // otherwise one-syllable words are voiced from the first lexicon pronunciation.
  const matched = kokoro == null ? -1 : ours.findIndex(p => normIpa(toIpa(p)) === normIpa(kokoro));
  const match = matched >= 0;
  const homograph = new Set(ours.map(p => normIpa(toIpa(p)))).size > 1;
  const plan = {};
  if (!match && syllables(ours[0]) === 1) plan.phonemes = toIpa(ours[0], { stress: true });
  if (homograph) {
    plan.status = 'check-homograph';
    plan.note = 'pronunciations: ' + ours.map(p => '/' + toIpa(p) + '/').join(' or ') + '; recorded as ' +
      (match ? 'Kokoro reads it, /' + kokoro + '/' : plan.phonemes ? '/' + toIpa(ours[0]) + '/ (phoneme input)' : 'plain text, Kokoro /' + kokoro + '/');
  } else if (!match) {
    plan.status = 'check-pronunciation';
    plan.note = 'lexicon /' + toIpa(ours[0]) + '/, Kokoro /' + kokoro + '/' + (plan.phonemes ? '; recorded from the lexicon (phoneme input)' : '; recorded as plain text');
  }
  return plan;
}

// ---------------------------------------------------------------- what to record
// A sound written as /uh/ or k-w would be synthesised as an isolated phoneme, so it is never recorded.
export const SOUND_NOTATION = /\/[a-z]{1,4}\/|\b[a-z](?:-[a-z]){1,3}\b/i;
// A sound demonstration after a colon ("…out: sss.", "…teeth: t.", "…mouth: o, like…") is left out of
// the spoken clip; the screen still shows it, and the whole-word clip models the sound in a word.
export function spokenText(text, lexicon = {}) {
  const fragment = w => /^[a-z]$/i.test(w) || /(.)\1\1/i.test(w) || !lexicon[w.toLowerCase()];
  return String(text).trim().replace(/\s*:\s*([a-z]{1,4})\s*([,.!?]|$)/gi, (all, w, end) => fragment(w) ? (end || '.') : all)
    .replace(/,\s*\./g, '.');
}

const clipFile = (id, scriptHash) => AUDIO_DIR + '/' + id.replace(/^([wsp]):/, '$1-').toLowerCase().replace(/[^a-z0-9-]+/g, '-').replace(/-+$/, '') + '-' + scriptHash.slice(0, 12) + '.mp3';
export const scriptHashOf = speech => createHash('sha256').update(JSON.stringify({ v: VERSION, voice: VOICE, speech })).digest('hex');
const speechOf = c => c.phonemes ? { phonemes: c.phonemes } : (c.spoken ?? c.text);

// Prompts: reading/prompts/*.json ({id: text}) plus literal app.audio.prompt('id', 'text') calls in dist/reading-*.js.
function prompts() {
  const out = {};
  const dir = join(ROOT, 'reading', 'prompts');
  if (existsSync(dir)) for (const f of readdirSync(dir).filter(f => f.endsWith('.json')).sort()) {
    for (const [id, text] of Object.entries(readJson(join(dir, f), {}))) if (typeof text === 'string' && text.trim()) out[id] = { text: text.trim(), where: 'reading/prompts/' + f };
  }
  for (const f of readdirSync(DIST).filter(f => /^reading-.*\.js$/.test(f) && f !== 'reading-data.js').sort()) {
    const js = readFileSync(join(DIST, f), 'utf8');
    for (const m of js.matchAll(/\.prompt\(\s*(['"])([a-z0-9_.:-]+)\1\s*,\s*(['"])((?:\\.|(?!\3).)*)\3\s*\)/gi)) {
      const text = m[4].replace(/\\(.)/g, '$1').trim();
      if (!out[m[2]] && text) out[m[2]] = { text, where: 'dist/' + f };
    }
  }
  return out;
}

// Every clip, with the group it is auditioned in and the first lesson that needs it (cache priority).
export function collect({ src = loadSources(), E = loadEngine() } = {}) {
  const { data } = compile(src);
  const cur = E.Curriculum({ curriculum: src.curriculum, lexicon: src.lexicon });
  const byN = new Map(src.curriculum.lessons.map(l => [l.id, l]));
  const clips = new Map(), skipped = [];
  const lexWords = new Set(Object.keys(data.lexicon));
  const add = (id, fields, group, lesson) => {
    const c = clips.get(id);
    if (c) { if (lesson < c.lesson) { c.lesson = lesson; c.group = group; } return c; }
    const clip = { id, ...fields, group, lesson };
    clips.set(id, clip);
    return clip;
  };
  const word = (w, group, lesson) => {
    const lw = String(w || '').toLowerCase();
    if (!lexWords.has(lw)) return;
    add('w:' + lw, { kind: 'word', text: lw, pron: (src.lexicon[lw] || []).join(' | '), entries: cur.entries(lw) }, group, lesson);
  };
  const words = (text, group, lesson) => text && E.textWords(String(text)).forEach(x => x.word && word(x.word, group, lesson));
  const text = (t, group, lesson, kind = 'text') => {
    if (typeof t !== 'string' || !t.trim()) return;
    const id = 's:' + E.hash(t.trim()).toString(36);
    // A text that writes a sound as /…/ is recorded only from a reviewed spoken version in spoken.json that names
    // the sound through a whole word instead ("the sound it makes in cat"); otherwise it needs a human recording.
    const said = SPOKEN[t.trim()];
    if (SOUND_NOTATION.test(t) && (!said || SOUND_NOTATION.test(said))) { if (!skipped.some(s => s.id === id)) skipped.push({ id, text: t.trim(), group, reason: 'writes a sound as /…/; needs a human recording or a spoken.json entry' }); return; }
    const spoken = said || spokenText(t, src.lexicon);
    add(id, { kind, text: t.trim(), ...(spoken !== t.trim() ? { spoken } : {}) }, group, lesson);
    words(t, group, lesson);
  };

  for (const [id, p] of Object.entries(prompts())) add('p:' + id, { kind: 'prompt', text: p.text, where: p.where }, 'Prompts', 0);

  const lessons = [...src.lessons].sort((a, b) => (byN.get(a.id)?.n ?? 999) - (byN.get(b.id)?.n ?? 999));
  for (const c of src.curriculum.lessons) {
    // Curriculum words and tips belong to the lesson that teaches them, whether or not its file exists yet.
    const g = `${c.id} · ${c.title}`;
    c.tricky.forEach(w => word(w, g, c.n));
    for (const s of c.skills) { word(s.keyWord, g, c.n); text(s.tip, g, c.n, 'tip'); }
  }
  for (const L of lessons) {
    const c = byN.get(L.id); if (!c) continue;
    const g = `${c.id} · ${c.title}`, n = c.n;
    ['blend', 'spell', 'transfer'].forEach(f => (L[f] || []).forEach(w => word(w, g, n)));
    (L.wordLab || []).flat().forEach(w => word(w, g, n));
    (L.oral || []).forEach(o => [o.word, ...(o.options || [])].forEach(w => word(w, g, n)));
    (L.names || []).forEach(w => word(w, g, n));
    (L.teach || []).forEach(t => (t.examples || []).forEach(w => words(w, g, n)));
    (L.tricky || []).forEach(t => { word(t.word, g, n); text(t.note, g, n, 'note'); });
    (L.sentences || []).forEach(s => {
      text(s.text, g, n);
      if (s.question) { text(s.question.q || s.question.prompt, g, n, 'question'); (s.question.options || []).forEach(o => words(o, g, n)); }
    });
    (L.readAndDo || []).forEach(r => text(r.text, g, n));
    (L.vocab || []).forEach(v => { word(v.word, g, n); text(v.meaning, g, n, 'meaning'); });
  }
  for (const B of [...src.books].sort((a, b) => a.afterLesson - b.afterLesson || a.id.localeCompare(b.id))) {
    const g = `${B.id} · ${B.title} (after lesson ${B.afterLesson})`, n = B.afterLesson;
    text(B.title, g, n, 'title');
    (B.names || []).forEach(w => word(w, g, n));
    (B.pages || []).forEach(p => text(p.text, g, n, p.narrated ? 'narrated' : 'page'));
    (B.questions || []).forEach(q => { text(q.q || q.prompt, g, n, 'question'); (q.options || []).forEach(o => words(o, g, n)); });
    (B.vocab || []).forEach(v => { word(v.word, g, n); text(v.meaning, g, n, 'meaning'); });
  }
  // Adventures: narrated fields (intro, story, outro, say, narration, …) at every level; read text stays word clips.
  const NARRATED = ['intro', 'outro', 'story', 'say', 'narration', 'narrated', 'prompt', 'q', 'reward', 'success', 'hint'];
  for (const A of src.adventures) {
    const first = Math.min(...(A.missions || []).map(m => m.minLesson).filter(Number.isFinite), 999);
    const g = `Adventure ${A.id} · ${A.title || ''}`;
    const narrated = (o, n) => { for (const k of NARRATED) { const v = o && o[k]; if (typeof v === 'string') text(v, g, n, 'narrated'); else if (Array.isArray(v)) v.forEach(x => typeof x === 'string' && text(x, g, n, 'narrated')); } };
    narrated(A, first);
    (A.names || []).forEach(w => word(w, g, first));
    for (const M of A.missions || []) {
      const n = M.minLesson ?? first;
      narrated(M, n);
      for (const t of M.tasks || []) {
        narrated(t, n);
        if (t.text) text(t.text, g, n);
        (t.words || []).forEach(w => word(w, g, n));
        (t.options || []).forEach(o => words(o, g, n));
      }
    }
  }
  // Every other compiled word (atlas easy-read text, curriculum leftovers): after the lessons.
  for (const w of lexWords) word(w, 'Other words', 1000);
  for (const e of src.atlas || []) text(e.text, 'Atlas easy-read', 1001);
  return { clips: [...clips.values()].sort((a, b) => a.lesson - b.lesson || a.id.localeCompare(b.id)), skipped, data };
}

// A lock entry is current when its text/pronunciation source matches and its file exists.
function current(lockEntry, clip) {
  if (!lockEntry || lockEntry.text !== clip.text || (lockEntry.spoken ?? null) !== (clip.spoken ?? null)) return false;
  if (clip.kind === 'word' && (lockEntry.pron !== clip.pron || lockEntry.analysis !== ANALYSIS)) return false;
  if (lockEntry.scriptHash !== scriptHashOf(speechOf(lockEntry))) return false;  // voice or version changed
  return existsSync(join(DIST, lockEntry.file));
}

// ---------------------------------------------------------------- commands
function list(args) {
  const { clips, skipped } = collect();
  if (args.includes('--json')) { console.log(JSON.stringify({ clips: clips.map(({ entries, ...c }) => c), skipped }, null, 1)); return; }
  for (const c of clips) console.log([c.id, c.lesson, c.group, c.spoken ? c.text + ' [spoken: ' + c.spoken + ']' : c.text].join('\t'));
  for (const s of skipped) console.log([s.id, '-', s.group, s.text + ' [not recorded: ' + s.reason + ']'].join('\t'));
  const kinds = {};
  clips.forEach(c => { kinds[c.kind] = (kinds[c.kind] || 0) + 1; });
  console.error(`${clips.length} clips (${Object.entries(kinds).map(([k, v]) => v + ' ' + k).join(', ')}); ${skipped.length} left for a human recording.`);
}

function renderJobs(jobs) {
  const engine = process.env.ATLAS_KOKORO_DIR ?? join(homedir(), '.cache', 'wonder-atlas-kokoro');
  const python = process.env.ATLAS_KOKORO_PYTHON ?? join(engine, 'venv', 'bin', 'python');
  const r = spawnSync(python, [join(ROOT, 'scripts', 'narrate.py'), engine, DIST], {
    input: JSON.stringify(jobs), stdio: ['pipe', 'inherit', 'inherit'], maxBuffer: 1024 * 1024
  });
  return r.status === 0;
}

function narrate(args) {
  const limitAt = args.indexOf('--limit');
  const limit = limitAt >= 0 ? Math.max(0, +args[limitAt + 1] || 0) : Infinity;
  const batchSize = 120;
  const { clips } = collect();
  const lock = readJson(LOCK, {}), review = readJson(REVIEW, {});
  const needed = new Set(clips.map(c => c.id));
  // Forget clips no longer used; delete their files unless another entry still uses them.
  let pruned = 0;
  for (const id of Object.keys(lock)) if (!needed.has(id)) {
    const file = lock[id].file; delete lock[id]; pruned++;
    if (file && !Object.values(lock).some(e => e.file === file) && existsSync(join(DIST, file))) unlinkSync(join(DIST, file));
  }
  const todo = clips.filter(c => !current(lock[c.id], c)).slice(0, limit);
  // Word clips: compare the lexicon with Kokoro's own reading to choose plain text or phoneme input.
  const words = todo.filter(c => c.kind === 'word');
  const kokoro = kokoroPhonemes(words.map(c => c.text));
  const plans = new Map(words.map(c => [c.id, wordPlan(c.text, c.entries, kokoro[c.text])]));
  mkdirSync(join(DIST, AUDIO_DIR), { recursive: true });
  const jobs = todo.map(c => {
    const plan = plans.get(c.id) || {};
    const entry = { text: c.text, ...(c.spoken ? { spoken: c.spoken } : {}), ...(plan.phonemes ? { phonemes: plan.phonemes } : {}), ...(c.kind === 'word' ? { pron: c.pron, analysis: ANALYSIS } : {}) };
    const scriptHash = scriptHashOf(speechOf(entry));
    const file = clipFile(c.id, scriptHash);
    return { clip: c, plan, entry: { ...entry, file, scriptHash, lesson: c.lesson },
      job: { id: 'reading:' + c.id, file, ...(plan.phonemes ? { text: c.text, phonemeParts: [{ phonemes: plan.phonemes }] } : { text: c.spoken ?? c.text }) } };
  });
  let done = 0, failed = [];
  const record = list => {
    for (const j of list) {
      const prev = lock[j.clip.id];
      if (!existsSync(join(DIST, j.entry.file))) { failed.push(j.clip.id); continue; }
      if (prev && prev.file !== j.entry.file && !Object.entries(lock).some(([k, e]) => k !== j.clip.id && e.file === prev.file) && existsSync(join(DIST, prev.file))) unlinkSync(join(DIST, prev.file));
      lock[j.clip.id] = j.entry;
      const r = review[j.clip.id];
      if (!r || r.scriptHash !== j.entry.scriptHash) {
        review[j.clip.id] = { status: 'pending', scriptHash: j.entry.scriptHash, ...(j.plan.status || j.plan.note ? { notes: [j.plan.status, j.plan.note].filter(Boolean).join(': ') } : {}),
          ...(r && HUMAN.has(r.status) ? { previous: r.status + ' by ' + (r.by || '?') + ' ' + (r.date || '') + ' (script changed)' } : {}) };
      }
      done++;
    }
    writeJson(LOCK, lock); writeJson(REVIEW, review);
  };
  // Clips already in the target file (e.g. reused from another build) need no rendering.
  const ready = jobs.filter(j => existsSync(join(DIST, j.entry.file)));
  if (ready.length) record(ready);
  const pending = jobs.filter(j => !ready.includes(j));
  for (let i = 0; i < pending.length; i += batchSize) {
    const batch = pending.slice(i, i + batchSize);
    const t0 = Date.now();
    if (!renderJobs(batch.map(j => j.job))) {
      // One bad clip stops a worker; render what is left one at a time so the rest still records.
      for (const j of batch.filter(j => !existsSync(join(DIST, j.entry.file)))) renderJobs([j.job]);
    }
    const before = failed.length;
    record(batch);
    console.log(`Recorded ${Math.min(i + batchSize, pending.length)}/${pending.length} reading clips (${((Date.now() - t0) / 1000).toFixed(0)} s for this batch${failed.length > before ? ', ' + (failed.length - before) + ' failed' : ''}).`);
  }
  if (!todo.length && !pruned) {
    // Still reconcile review entries (e.g. after a lock arrived from another build).
    let fixed = 0;
    for (const c of clips) { const e = lock[c.id]; if (e && (!review[c.id] || review[c.id].scriptHash !== e.scriptHash)) { review[c.id] = { status: 'pending', scriptHash: e.scriptHash }; fixed++; } }
    if (fixed) writeJson(REVIEW, review);
    console.log(`All ${clips.length} reading clips are up to date.${fixed ? ' Added ' + fixed + ' review entries.' : ''}`);
  } else {
    if (pruned) writeJson(LOCK, lock);
    console.log(`Recorded ${done} reading clip(s); removed ${pruned} unused.${failed.length ? ' Failed: ' + failed.join(', ') : ''} Run node scripts/reading.mjs build.`);
  }
  writeJson(LOCK, lock); writeJson(REVIEW, review);   // always present: CI packages both files
  if (failed.length) process.exitCode = 1;
}

function sizeOf(files) { return files.reduce((n, f) => n + (existsSync(join(DIST, f)) ? statSync(join(DIST, f)).size : 0), 0); }

function check() {
  const { clips, skipped } = collect();
  const lock = readJson(LOCK, {}), review = readJson(REVIEW, {});
  const missing = clips.filter(c => !current(lock[c.id], c));
  const statuses = {};
  for (const c of clips) { const s = (review[c.id] && review[c.id].scriptHash === lock[c.id]?.scriptHash) ? review[c.id].status : 'no review entry'; statuses[s] = (statuses[s] || 0) + 1; }
  const files = [...new Set(clips.map(c => lock[c.id]?.file).filter(Boolean))];
  const bytes = sizeOf(files);
  const words = clips.filter(c => c.kind === 'word').map(c => lock[c.id]?.file).filter(Boolean);
  console.log(`Reading audio: ${clips.length - missing.length}/${clips.length} clips recorded (${(bytes / 1048576).toFixed(1)} MB; ` +
    `${words.length} word clips ${(sizeOf(words) / 1048576).toFixed(1)} MB). Review: ${Object.entries(statuses).map(([k, v]) => v + ' ' + k).join(', ')}. ` +
    `${skipped.length} text(s) left for a human recording.`);
  if (missing.length) {
    console.error(`${missing.length} clip(s) missing or out of date (node scripts/reading-audio.mjs narrate): ${missing.slice(0, 12).map(c => c.id).join(', ')}${missing.length > 12 ? '…' : ''}`);
    process.exitCode = 1;
  }
}

function setStatus(status, args) {
  const byAt = args.indexOf('--by'), noteAt = args.indexOf('--note');
  const by = byAt >= 0 ? args[byAt + 1] : null;
  const note = noteAt >= 0 ? args[noteAt + 1] : null;
  const ids = args.filter((a, i) => !a.startsWith('--') && i !== byAt + 1 && (noteAt < 0 || i !== noteAt + 1));
  if (!by || !ids.length) { console.error(`Usage: node scripts/reading-audio.mjs ${status === 'approved' ? 'approve' : 'redo'} <ids…> --by "<name>" [--note "…"]`); process.exit(2); }
  const lock = readJson(LOCK, {}), review = readJson(REVIEW, {});
  const unknown = ids.filter(id => !lock[id]);
  if (unknown.length) { console.error('Not recorded: ' + unknown.join(', ')); process.exit(1); }
  const date = new Date().toISOString().slice(0, 10);
  for (const id of ids) review[id] = { status, scriptHash: lock[id].scriptHash, by, date, ...(note ? { note } : {}) };
  writeJson(REVIEW, review);
  console.log(`Marked ${ids.length} clip(s) ${status} by ${by}. Run node scripts/reading.mjs build so the app sees the review.`);
}

const esc = s => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
function sheet(args) {
  const out = resolve(args.find(a => !a.startsWith('--')) || join(process.env.TMPDIR || '/tmp', 'reading-audition.html'));
  const { clips, skipped } = collect();
  const lock = readJson(LOCK, {}), review = readJson(REVIEW, {});
  const base = pathToFileURL(DIST + '/').href;
  const groups = new Map();
  for (const c of clips) { if (!groups.has(c.group)) groups.set(c.group, []); groups.get(c.group).push(c); }
  let rows = 0;
  const body = [...groups].map(([g, list]) => '<section><h2>' + esc(g) + '</h2><table>' + list.map(c => {
    const e = lock[c.id], r = review[c.id] && e && review[c.id].scriptHash === e.scriptHash ? review[c.id] : null;
    rows++;
    return `<tr class="${esc(r ? r.status : 'missing')}"><td><code>${esc(c.id)}</code><br><small>${esc(c.kind)}</small></td>` +
      `<td>${e ? `<audio controls preload="none" src="${esc(base + e.file)}"></audio>` : '<em>not recorded</em>'}</td>` +
      `<td><b>${esc(c.text)}</b>${c.spoken ? `<br><small>spoken: ${esc(c.spoken)}</small>` : ''}${c.pron ? `<br><small>lexicon: ${esc(c.pron)}</small>` : ''}${e && e.phonemes ? `<br><small>phonemes: ${esc(e.phonemes)}</small>` : ''}</td>` +
      `<td>${esc(r ? r.status : 'no review')}${r && r.by ? '<br><small>' + esc(r.by + ' ' + r.date) + '</small>' : ''}${r && r.note ? '<br><small>' + esc(r.note) + '</small>' : ''}</td>` +
      `<td><label><input type="radio" name="${esc(c.id)}" value="approve"> approve</label><br><label><input type="radio" name="${esc(c.id)}" value="redo"> redo</label></td></tr>`;
  }).join('') + '</table></section>').join('\n');
  const html = `<!DOCTYPE html><meta charset="utf-8"><title>Learn to Read audition sheet</title>
<style>body{font:15px system-ui,sans-serif;margin:1.5em;max-width:1100px}table{border-collapse:collapse;width:100%}td{border-top:1px solid #ddd;padding:.4em;vertical-align:top}
tr.approved{background:#eef8ee}tr.redo{background:#fdeaea}tr.check-homograph,tr.check-pronunciation{background:#fff6dd}h2{margin-top:1.6em}
#out{width:100%;height:6em;font:13px monospace}.bar{position:sticky;top:0;background:#fff;padding:.5em 0;border-bottom:2px solid #333}</style>
<h1>Learn to Read audition sheet</h1>
<p>${rows} clips, generated ${esc(new Date().toISOString().slice(0, 16))}. Listen to each clip: the word or sentence must be natural US English, match the text
(and the lexicon pronunciation for words), with no added schwa, clipped starts or noise. Yellow rows were flagged automatically (homograph or
pronunciation disagreement). Choose approve or redo, then copy the commands into a checkout.</p>
${skipped.length ? '<p><b>Not recorded (need a human recording):</b> ' + skipped.map(s => esc(s.id + ' “' + s.text + '”')).join('; ') + '</p>' : ''}
<div class="bar">Reviewer name <input id="by" placeholder="your name"> <button id="go">Make commands</button><br><textarea id="out" readonly></textarea></div>
${body}
<script>
document.getElementById('go').onclick=function(){
  var by=document.getElementById('by').value.trim()||'REVIEWER';var a=[],r=[];
  document.querySelectorAll('input[type=radio]:checked').forEach(function(i){(i.value==='approve'?a:r).push(i.name);});
  var q=function(s){return "'"+s.replace(/'/g,"'\\\\''")+"'";};var out=[];
  if(a.length)out.push('node scripts/reading-audio.mjs approve '+a.map(q).join(' ')+' --by '+q(by));
  if(r.length)out.push('node scripts/reading-audio.mjs redo '+r.map(q).join(' ')+' --by '+q(by));
  out.push('node scripts/reading.mjs build');
  var o=document.getElementById('out');o.value=out.join('\\n');o.select();
};
</script>`;
  mkdirSync(dirname(out), { recursive: true });
  writeFileSync(out, html);
  console.log(`Wrote ${out} (${rows} clips in ${groups.size} groups).`);
}

function main() {
  const [cmd = 'check', ...args] = process.argv.slice(2);
  if (cmd === 'list') return list(args);
  if (cmd === 'narrate') return narrate(args);
  if (cmd === 'check') return check();
  if (cmd === 'sheet') return sheet(args);
  if (cmd === 'approve') return setStatus('approved', args);
  if (cmd === 'redo') return setStatus('rejected', args);
  console.error('Usage: node scripts/reading-audio.mjs list|narrate [--limit N]|check|sheet [file]|approve|redo <ids…> --by "<name>"');
  process.exit(2);
}
if (process.argv[1] && fileURLToPath(import.meta.url) === resolve(process.argv[1])) main();
