/* Learn to Read engine: pure logic shared by the browser and Node (scripts/reading.mjs loads it with vm).
   No DOM. ES2019 for Safari 15.
   - Tokens: a lexicon entry is "grapheme.phone+phone ..." (see scripts/reading-lexicon.py). A token's skill key is
     "grapheme:phones", e.g. "a_e:ey", "+ed:t". A word is decodable at lesson n when every token's key has been
     taught by lesson n, or the word has been introduced as a tricky (heart) word.
   - Evidence: every attempt records mode (receptive, encoding, decoding, comprehension, oral, parent), whether it
     was assisted, and whether the item was new to the learner. Only unassisted encoding or decoding evidence across
     varied items and sessions, confirmed by a later review, counts toward "secure". Receptive choice = recognition.
   - Scheduler: per-skill review boxes with growing intervals; misses step a skill back gently, nothing is lost. */
(function (root) {
  'use strict';

  // ---------- tokens and words ----------
  function parseTokens(str) {
    return String(str).trim().split(/\s+/).filter(Boolean).map(function (t) {
      var dot = t.lastIndexOf('.');
      var g = t.slice(0, dot), ph = t.slice(dot + 1);
      // A trailing '!' marks an irregular segment (the "heart" part of a tricky word, e.g. 's.s ai.eh! d.d').
      // Its key ends in '!', which no lesson teaches, so the word is readable only once introduced as tricky.
      var irregular = ph.charAt(ph.length - 1) === '!';
      if (irregular) ph = ph.slice(0, -1);
      var phones = ph ? ph.split('+') : [];
      return { g: g, phones: phones, key: g + ':' + phones.join('+') + (irregular ? '!' : ''), suffix: g.charAt(0) === '+',
        silent: !phones.length, split: /^[aeiou]_e$/.test(g), irregular: irregular };
    });
  }
  // Letter index ranges for each token, so the UI can highlight graphemes (split digraphs get two ranges).
  function letterSpans(word, tokens) {
    var w = String(word).toLowerCase(), i = 0, owed = -1, spans = [];
    tokens.forEach(function (t) {
      if (i === owed) { i++; owed = -1; }
      var g = t.suffix ? t.g.slice(1) : t.g;
      if (t.split) {
        var e = w.indexOf('e', i + 2);
        spans.push({ ranges: [[i, i + 1], [e, e + 1]], token: t });
        owed = e; i += 1;
      } else {
        spans.push({ ranges: [[i, i + g.length]], token: t });
        i += g.length;
      }
    });
    return spans;
  }
  // Sound boxes count phonemes: one box per phone, tagged with the grapheme that fills it.
  function soundBoxes(tokens) {
    var boxes = [];
    tokens.forEach(function (t, ti) {
      if (t.silent) { if (boxes.length) boxes[boxes.length - 1].silentAfter = t.g; return; }
      t.phones.forEach(function (p, pi) { boxes.push({ phone: p, grapheme: t.g.replace(/^\+/, ''), token: ti, part: pi, of: t.phones.length }); });
    });
    return boxes;
  }
  // Split text into word items, keeping punctuation separate. Hyphenated and apostrophe words stay whole.
  function textWords(text) {
    var out = [];
    String(text).replace(/[A-Za-z][A-Za-z'’-]*|[^A-Za-z\s]+|\s+/g, function (m) {
      out.push({ text: m, word: /^[A-Za-z]/.test(m) ? m.replace(/’/g, "'").toLowerCase() : null });
      return m;
    });
    return out;
  }

  // ---------- curriculum ----------
  function Curriculum(data) {
    var lessons = data.curriculum.lessons;
    var keyLesson = {}, trickyLesson = {};
    lessons.forEach(function (l) {
      l.skills.forEach(function (s) { s.keys.forEach(function (k) { if (!(k in keyLesson)) keyLesson[k] = l.n; }); });
      l.tricky.forEach(function (w) { if (!(w in trickyLesson)) trickyLesson[w.toLowerCase()] = l.n; });
    });
    var lex = data.lexicon || {};
    function entries(word) { return (lex[word] || []).map(parseTokens); }
    // Lesson at which a word first becomes readable (Infinity when never), and why.
    function wordLesson(word) {
      word = String(word).toLowerCase();
      var best = Infinity, tricky = false, missing = null;
      entries(word).forEach(function (toks) {
        var n = 0, miss = [];
        toks.forEach(function (t) {
          var at = keyLesson[t.key];
          if (at == null) miss.push(t.key); else n = Math.max(n, at);
        });
        if (!miss.length && n < best) best = n;
        if (miss.length && (!missing || miss.length < missing.length)) missing = miss;
      });
      if (word in trickyLesson && trickyLesson[word] < best) { best = trickyLesson[word]; tricky = true; }
      return { lesson: best, tricky: tricky, known: !!lex[word] || word in trickyLesson, missing: best === Infinity ? (missing || []) : [] };
    }
    function decodable(word, n) {
      var r = wordLesson(word);
      r.ok = r.lesson <= n;
      return r;
    }
    function taughtKeys(n) {
      return Object.keys(keyLesson).filter(function (k) { return keyLesson[k] <= n; });
    }
    function skillOf(key) {
      for (var i = 0; i < lessons.length; i++) {
        var s = lessons[i].skills.filter(function (x) { return x.keys.indexOf(key) >= 0; })[0];
        if (s) return { lesson: lessons[i].n, skill: s, id: skillId(lessons[i], s) };
      }
      return null;
    }
    function words() { return Object.keys(lex); }
    return { words: words, lessons: lessons, keyLesson: keyLesson, trickyLesson: trickyLesson, entries: entries, wordLesson: wordLesson,
      decodable: decodable, taughtKeys: taughtKeys, skillOf: skillOf };
  }
  // Stable skill id: lesson id + first key, e.g. "L007:o:aa".
  function skillId(lesson, skill) { return lesson.id + ':' + skill.keys[0]; }
  // Skill ids a word exercises (one per token whose key is taught somewhere).
  function wordSkills(cur, word) {
    var e = cur.entries(String(word).toLowerCase())[0] || [];
    var ids = [];
    e.forEach(function (t) { var s = cur.skillOf(t.key); if (s && ids.indexOf(s.id) < 0) ids.push(s.id); });
    if (cur.trickyLesson[String(word).toLowerCase()] != null) ids.push('tricky:' + String(word).toLowerCase());
    return ids;
  }

  // ---------- progress store ----------
  var VERSION = 2;
  function freshProgress() {
    return { version: VERSION, created: Date.now(), current: 1, step: 0, item: 0, lessonState: null,
      completed: {}, attempts: [], skills: {}, words: {}, sessions: [], books: {}, adventures: {}, placement: null,
      checkins: [], collected: [], settings: { atlasTools: false, dailyMinutes: 6 }, errors: {} };
  }
  function migrate(raw, lessonCount) {
    var data = raw;
    if (typeof raw === 'string') { try { data = JSON.parse(raw); } catch (e) { return freshProgress(); } }
    if (!data || typeof data !== 'object') return freshProgress();
    var out = freshProgress();
    if (data.version === 1) {
      // Pilot store: lessons l1/l2 map to L001-L004 only as completed history; current lesson preserved approximately.
      if (data.completed && data.completed.l1) out.completed.L001 = data.completed.l1 | 0 || 1;
      if (data.completed && data.completed.l2) out.completed.L004 = data.completed.l2 | 0 || 1;
      out.current = data.completed && data.completed.l2 ? 5 : data.completed && data.completed.l1 ? 2 : 1;
      return out;
    }
    if (data.version !== VERSION) return out;
    var max = lessonCount || 999;
    out.created = +data.created || Date.now();
    out.current = Math.min(Math.max(data.current | 0, 1), max);
    out.step = Math.max(data.step | 0, 0);
    out.item = Math.max(data.item | 0, 0);
    out.lessonState = data.lessonState && typeof data.lessonState === 'object' ? data.lessonState : null;
    ['completed', 'skills', 'words', 'books', 'adventures', 'errors'].forEach(function (k) {
      if (data[k] && typeof data[k] === 'object' && !Array.isArray(data[k])) out[k] = data[k];
    });
    ['attempts', 'sessions', 'checkins', 'collected'].forEach(function (k) {
      if (Array.isArray(data[k])) out[k] = data[k].filter(function (x) { return x != null; });
    });
    out.attempts = out.attempts.filter(function (a) { return a && typeof a.mode === 'string'; }).slice(-600);
    if (data.placement && typeof data.placement === 'object') out.placement = data.placement;
    if (data.settings && typeof data.settings === 'object') {
      out.settings.atlasTools = !!data.settings.atlasTools;
      out.settings.dailyMinutes = Math.min(Math.max(+data.settings.dailyMinutes || 6, 3), 12);
    }
    return out;
  }

  // ---------- sessions, evidence, mastery ----------
  var DAY = 86400000;
  function dayOf(t) { var d = new Date(t); return d.getFullYear() + '-' + (d.getMonth() + 1) + '-' + d.getDate(); }
  function touchSession(p, now) {
    now = now || Date.now();
    var last = p.sessions[p.sessions.length - 1];
    if (!last || now - last.end > 30 * 60000) p.sessions.push({ start: now, end: now });
    else last.end = now;
    if (p.sessions.length > 400) p.sessions.splice(0, p.sessions.length - 400);
    return p.sessions.length;
  }
  var STRONG = { encoding: 1, decoding: 1, parent: 1 };
  // attempt: {item, skills:[ids], mode, correct, assisted, novel, chose, ms, lesson, test}
  function record(p, a, now) {
    now = now || Date.now();
    var session = touchSession(p, now);
    var entry = { t: now, s: session, item: a.item, skills: a.skills || [], mode: a.mode, ok: !!a.correct,
      assisted: !!a.assisted, novel: !!a.novel, chose: a.chose, ms: a.ms, lesson: a.lesson, test: !!a.test };
    p.attempts.push(entry);
    if (p.attempts.length > 600) p.attempts.splice(0, p.attempts.length - 600);
    var w = p.words[a.item] || (p.words[a.item] = { seen: 0, ok: 0, assisted: 0, last: 0 });
    w.seen++; if (entry.ok && !entry.assisted) w.ok++; if (entry.assisted) w.assisted++; w.last = now;
    entry.skills.forEach(function (id) { updateSkill(p, id, entry, now); });
    return entry;
  }
  var INTERVALS = [0, 1, 2, 4, 8, 16, 32];
  function updateSkill(p, id, e, now) {
    var s = p.skills[id] || (p.skills[id] = { box: 0, due: now, items: {}, sessions: {}, recog: 0, strong: 0, assisted: 0,
      misses: 0, reviewOk: 0, lastSeen: 0, firstSeen: now });
    s.lastSeen = now;
    if (e.assisted) { s.assisted++; return; }   // assisted attempts never move mastery
    if (!e.ok) { s.misses++; s.box = Math.max(0, s.box - 1); s.due = now; return; }
    if (e.mode === 'receptive' || e.mode === 'oral' || e.mode === 'comprehension') s.recog++;
    if (STRONG[e.mode]) {
      s.strong++;
      s.items[e.item] = 1;
      s.sessions[e.s] = 1;
      // A correct answer at or after the due date of an earned box counts as a delayed review.
      if (s.box >= 2 && now >= s.due) s.reviewOk++;
      s.box = Math.min(INTERVALS.length - 1, s.box + 1);
      s.due = now + INTERVALS[s.box] * DAY;
    }
  }
  // Explainable, conservative states. No percentages.
  function skillState(s, now) {
    if (!s) return { state: 'not-started', why: 'Not practised yet.' };
    now = now || Date.now();
    var items = Object.keys(s.items).length, sessions = Object.keys(s.sessions).length;
    var due = now >= s.due && s.box > 0;
    if (items >= 3 && sessions >= 2 && s.reviewOk >= 1 && s.misses <= s.strong / 3) {
      return { state: due ? 'secure-review-due' : 'secure', why: 'Read or spelled ' + items + ' different words without help over ' + sessions + ' sessions, and remembered it later.' };
    }
    if (s.strong > 0) return { state: due ? 'practising-review-due' : 'practising', why: s.strong + ' unassisted reads or spellings on ' + items + ' words; needs ' + (items < 3 ? 'more varied words' : sessions < 2 ? 'another day' : 'a later review') + '.' };
    if (s.recog > 0) return { state: 'recognises', why: 'Picks the right word when it is heard, which shows recognition only.' };
    return { state: 'introduced', why: s.assisted ? 'Practised with help so far.' : 'Seen, not yet answered without help.' };
  }
  function dueSkills(p, now, limit) {
    now = now || Date.now();
    return Object.keys(p.skills).filter(function (id) { var s = p.skills[id]; return s.box > 0 && s.due <= now || s.misses > s.strong; })
      .sort(function (a, b) { return p.skills[a].due - p.skills[b].due; }).slice(0, limit || 6);
  }

  // ---------- error hypotheses ----------
  // Compare a wrong choice with the target. Returns a short code, or null when nothing specific is visible.
  function classifyMiss(cur, target, chose, ms) {
    if (!chose || chose === target) return null;
    var a = cur.entries(target)[0], b = cur.entries(chose)[0];
    var vowel = /^(a|e|i|o|u|y|[aeiou]_e|ai|ay|ee|ea|oa|ow|oe|ie|igh|oo|ou|oi|oy|au|aw|ew|ue|ui|ar|or|ore|er|ir|ur|air|are|ear|eer|ei|eigh|ey|al)$/;
    if (ms != null && ms < 900) return 'quick-guess';
    if (a && b) {
      var ga = a.map(function (t) { return t.g; }), gb = b.map(function (t) { return t.g; });
      if (ga.length === gb.length) {
        var diffs = ga.map(function (g, i) { return g !== gb[i] ? i : -1; }).filter(function (i) { return i >= 0; });
        if (diffs.length === 1) {
          var g1 = ga[diffs[0]], g2 = gb[diffs[0]];
          if (vowel.test(g1) && vowel.test(g2)) return 'vowel';
          if (g1.length > 1 || g2.length > 1) return 'digraph';
          return diffs[0] === ga.length - 1 ? 'final-sound' : diffs[0] === 0 ? 'first-sound' : 'middle-sound';
        }
        if (ga.slice().sort().join() === gb.slice().sort().join()) return 'sound-order';
      }
      if (ga[0] === gb[0]) return 'first-letter-only';
    }
    return null;
  }
  var HYPOTHESES = {
    vowel: 'Mixes up vowel sounds (for example a and i).', digraph: 'Mixes up letter teams that make one sound (sh, ch, th…).',
    'final-sound': 'Misses the last sound in a word.', 'first-sound': 'Misses the first sound in a word.',
    'middle-sound': 'Misses a sound in the middle.', 'sound-order': 'Says the right sounds in the wrong order.',
    'first-letter-only': 'May be guessing from the first letter.', 'quick-guess': 'Answers very quickly before looking at the whole word.'
  };
  function noteMiss(p, code, item) {
    if (!code) return;
    var e = p.errors[code] || (p.errors[code] = { n: 0, items: {} });
    e.n++; e.items[item] = 1;
  }
  // Only report a pattern seen at least three times on at least two different words.
  function hypotheses(p) {
    return Object.keys(p.errors).filter(function (c) { var e = p.errors[c]; return e.n >= 3 && Object.keys(e.items).length >= 2; })
      .map(function (c) { return { code: c, text: HYPOTHESES[c] || c, count: p.errors[c].n }; })
      .sort(function (a, b) { return b.count - a.count; });
  }

  // ---------- choices, pools, task generation ----------
  function rng(seed) { var x = (seed >>> 0) || 1; return function () { x ^= x << 13; x ^= x >>> 17; x ^= x << 5; return ((x >>> 0) % 100000) / 100000; }; }
  function shuffle(list, seed) {
    var r = rng(seed), a = list.slice();
    for (var i = a.length - 1; i > 0; i--) { var j = Math.floor(r() * (i + 1)); var t = a[i]; a[i] = a[j]; a[j] = t; }
    return a;
  }
  function hash(s) { var h = 2166136261; s = String(s); for (var i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } return h >>> 0; }
  // Distractors differ from the target in one grapheme, and are decodable real words at lesson n when possible.
  function distractors(cur, target, n, count, pool) {
    var t = cur.entries(target)[0];
    if (!t) return [];
    var candidates = (pool || []).filter(function (w) {
      if (w === target) return false;
      var e = cur.entries(w)[0];
      if (!e || e.length !== t.length) return false;
      var d = 0;
      e.forEach(function (tok, i) { if (tok.g !== t[i].g) d++; });
      return d === 1 && cur.decodable(w, n).ok;
    });
    return shuffle(candidates, hash(target + n)).slice(0, count || 2);
  }
  // All lexicon words decodable at n that exercise one of the given keys (used for review and adventures).
  function poolFor(cur, n, keys, exclude, limit) {
    return cur.words().filter(function (w) {
      if (exclude && exclude.indexOf(w) >= 0) return false;
      if (!cur.decodable(w, n).ok) return false;
      if (!keys) return true;
      return cur.entries(w).some(function (toks) { return toks.some(function (t) { return keys.indexOf(t.key) >= 0; }); });
    }).slice(0, limit || 200);
  }

  // ---------- placement ----------
  var CHECKPOINTS = [4, 9, 13, 20, 28, 36, 43, 47, 54, 63, 69, 76, 82, 92, 105];
  function placementPlan(cur) {
    return CHECKPOINTS.filter(function (n) { return n <= cur.lessons.length; });
  }
  // results: [{checkpoint, correct, total}] in order. Recommends the first lesson after the last passed checkpoint.
  function placementResult(cur, results) {
    var plan = placementPlan(cur), passed = 0;
    for (var i = 0; i < results.length; i++) {
      if (results[i].correct >= Math.ceil(results[i].total * 2 / 3)) passed = results[i].checkpoint; else break;
    }
    // Start a little before the last passed checkpoint so the first lesson is a confident review.
    var start = passed ? Math.max(1, plan.indexOf(passed) > 0 ? plan[plan.indexOf(passed) - 1] + 1 : 1) : 1;
    return { lesson: start, passedThrough: passed };
  }

  // ---------- daily mission ----------
  function dailyMission(p, cur, now) {
    now = now || Date.now();
    var today = dayOf(now);
    var due = dueSkills(p, now, 4);
    var parts = [];
    if (due.length) parts.push({ kind: 'review', skills: due, minutes: 2 });
    parts.push({ kind: 'lesson', lesson: p.current, minutes: Math.max(3, (p.settings.dailyMinutes || 6) - 3) });
    parts.push({ kind: 'book', minutes: 2, optional: true });
    return { day: today, parts: parts };
  }

  function summary(p) {
    var unassisted = 0, assisted = 0, recog = 0;
    p.attempts.forEach(function (a) {
      if (a.assisted) assisted++;
      else if (a.ok && STRONG[a.mode]) unassisted++;
      else if (a.ok) recog++;
    });
    return { unassistedCorrect: unassisted, assisted: assisted, recognition: recog, sessions: p.sessions.length };
  }

  // ---------- phonemes, graphemes and letter names ----------
  // A phoneme is a sound (lower-case ARPAbet without stress; 'ax' is the unstressed schwa). A grapheme is the
  // letter or letters that spell it ('sh', 'a_e', '+ed'). A letter name ("ess") is what the alphabet song says;
  // it is taught as a name, never played as a sound. Stops and affricates are clipped short when recorded alone,
  // with no added "uh" (no schwa); continuous sounds can be held, which is why early lessons favour them.
  var PHONEMES = {
    p: { ipa: 'p', type: 'stop' }, b: { ipa: 'b', type: 'stop' }, t: { ipa: 't', type: 'stop' }, d: { ipa: 'd', type: 'stop' },
    k: { ipa: 'k', type: 'stop' }, g: { ipa: 'ɡ', type: 'stop' }, ch: { ipa: 'tʃ', type: 'affricate' }, jh: { ipa: 'dʒ', type: 'affricate' },
    f: { ipa: 'f', type: 'fricative' }, v: { ipa: 'v', type: 'fricative' }, th: { ipa: 'θ', type: 'fricative' }, dh: { ipa: 'ð', type: 'fricative' },
    s: { ipa: 's', type: 'fricative' }, z: { ipa: 'z', type: 'fricative' }, sh: { ipa: 'ʃ', type: 'fricative' }, zh: { ipa: 'ʒ', type: 'fricative' },
    hh: { ipa: 'h', type: 'fricative' }, m: { ipa: 'm', type: 'nasal' }, n: { ipa: 'n', type: 'nasal' }, ng: { ipa: 'ŋ', type: 'nasal' },
    l: { ipa: 'l', type: 'liquid' }, r: { ipa: 'ɹ', type: 'liquid' }, w: { ipa: 'w', type: 'glide' }, y: { ipa: 'j', type: 'glide' },
    ae: { ipa: 'æ', type: 'short vowel' }, eh: { ipa: 'ɛ', type: 'short vowel' }, ih: { ipa: 'ɪ', type: 'short vowel' },
    aa: { ipa: 'ɑ', type: 'short vowel' }, ah: { ipa: 'ʌ', type: 'short vowel' }, uh: { ipa: 'ʊ', type: 'short vowel' },
    ax: { ipa: 'ə', type: 'schwa' }, iy: { ipa: 'i', type: 'long vowel' }, ey: { ipa: 'eɪ', type: 'long vowel' },
    ay: { ipa: 'aɪ', type: 'long vowel' }, ow: { ipa: 'oʊ', type: 'long vowel' }, uw: { ipa: 'u', type: 'long vowel' },
    oy: { ipa: 'ɔɪ', type: 'diphthong' }, aw: { ipa: 'aʊ', type: 'diphthong' }, ao: { ipa: 'ɔ', type: 'other vowel' },
    er: { ipa: 'ɝ', type: 'r-controlled vowel' }
  };
  var LETTER_NAMES = { a: 'ay', b: 'bee', c: 'cee', d: 'dee', e: 'ee', f: 'ef', g: 'jee', h: 'aitch', i: 'eye', j: 'jay', k: 'kay',
    l: 'el', m: 'em', n: 'en', o: 'oh', p: 'pee', q: 'cue', r: 'ar', s: 'ess', t: 'tee', u: 'you', v: 'vee', w: 'double-you',
    x: 'ex', y: 'why', z: 'zee' };
  function phonemeIPA(phones) { return '/' + phones.map(function (p) { return PHONEMES[p] ? PHONEMES[p].ipa : '?' + p; }).join('') + '/'; }
  // Letters of a grapheme, by name: 'sh' -> ['ess', 'aitch']; '+ed' -> ['ee', 'dee']; 'a_e' -> ['ay', 'ee'].
  function letterNames(grapheme) {
    return String(grapheme).replace(/[^a-z]/g, '').split('').map(function (c) { return LETTER_NAMES[c]; });
  }

  // Reference scope and sequence stages, in teaching order (see docs/learn-to-read.md). 'review' lessons
  // consolidate earlier patterns and may appear anywhere.
  var STAGES = ['first-sounds', 'short-vowels', 'digraphs', 'clusters', 'silent-e', 'vowel-teams', 'r-controlled',
    'complex-vowels', 'morphology', 'multisyllabic'];
  // Lessons that start a stage ahead of the reference order (some earlier stage the curriculum uses has not
  // started yet). Each must carry a written "deviation"; the checker reports the ones that do not.
  function stageOrder(lessons) {
    var used = {}, started = {}, early = [];
    lessons.forEach(function (l) { if (l.stage && l.stage !== 'review') used[l.stage] = true; });
    lessons.forEach(function (l) {
      var at = STAGES.indexOf(l.stage);
      if (at < 0 || started[l.stage]) return;
      started[l.stage] = l.n;
      var skipped = STAGES.slice(0, at).filter(function (s) { return used[s] && !started[s]; });
      if (skipped.length) early.push({ lesson: l, stage: l.stage, ahead: skipped });
    });
    return early;
  }

  // ---------- audio policy ----------
  // Clip ids: 'ph:<phone>' isolated phoneme, 'b:<word>' connected (stretched) blend, 'w:<word>' whole word,
  // 's:<hash>' sentence, 'p:<id>' prompt. Isolated phonemes and blends ship only after a person has auditioned
  // them and approved; a rejected clip never ships; a blend built by joining separate sound clips never ships.
  var CLIP_KINDS = { ph: 'phoneme', b: 'blend', w: 'word', s: 'sentence', p: 'prompt' };
  function clipKind(id) { var m = /^([a-z]+):./.exec(String(id)); return m && CLIP_KINDS[m[1]] || null; }
  function clipPolicy(id, entry, review) {
    var kind = clipKind(id), status = review && review.status;
    if (!kind) return { ok: false, kind: null, reason: 'unknown clip id' };
    if (!entry || !entry.file) return { ok: false, kind: kind, reason: 'no file' };
    if (status === 'rejected') return { ok: false, kind: kind, reason: 'rejected in audition' };
    if ((kind === 'blend' || kind === 'word') && entry.method === 'concatenated') return { ok: false, kind: kind, reason: 'joined from separate sound clips' };
    if ((kind === 'phoneme' || kind === 'blend') && status !== 'approved') return { ok: false, kind: kind, reason: 'not auditioned' };
    return { ok: true, kind: kind, reason: status === 'approved' ? 'approved' : 'unreviewed ' + kind };
  }

  root.ReadingEngine = {
    VERSION: VERSION, parseTokens: parseTokens, letterSpans: letterSpans, soundBoxes: soundBoxes, textWords: textWords,
    Curriculum: Curriculum, skillId: skillId, wordSkills: wordSkills, freshProgress: freshProgress, migrate: migrate,
    record: record, skillState: skillState, dueSkills: dueSkills, classifyMiss: classifyMiss, noteMiss: noteMiss,
    hypotheses: hypotheses, HYPOTHESES: HYPOTHESES, shuffle: shuffle, hash: hash, distractors: distractors, poolFor: poolFor,
    placementPlan: placementPlan, placementResult: placementResult, dailyMission: dailyMission, summary: summary,
    dayOf: dayOf, touchSession: touchSession,
    PHONEMES: PHONEMES, LETTER_NAMES: LETTER_NAMES, phonemeIPA: phonemeIPA, letterNames: letterNames,
    STAGES: STAGES, stageOrder: stageOrder, clipKind: clipKind, clipPolicy: clipPolicy
  };
})(typeof window !== 'undefined' ? window : globalThis);
