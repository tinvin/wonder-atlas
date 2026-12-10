/* Learn to Read: My Books. A shelf of decodable mini-books and a reader with four modes:
   Listen to Me (the app reads, words light up), Read With Me (the child reads; tap a word to hear it, hold it to see its
   sounds), I'll Read It (independent: no automatic narration, a small Help button) and Read Together (narrated story
   pages alternate with the child's decodable pages). After the last page come vocabulary cards and comprehension
   questions. Progress: app.progress.books[id] = {read, mode, lastPage, finished}. Plain ES2019 for Safari 15. */
(function () {
  'use strict';
  var app = window.ReadingApp;
  if (!app) return;
  var E = app.engine, esc = app.esc;

  // Same text as reading/prompts/books.json (recorded clips are looked up by id).
  var P = {
    'books-shelf': 'Here are your books. Tap a book to read it. Books with a lock open after more reading missions.',
    'books-modes': "How do you want to read? Listen to Me: I read the book to you. Read With Me: you read, and you can tap a word to hear it. I'll Read It: you read it all by yourself. Read Together: we take turns.",
    'books-locked': 'This book is coming soon. Keep going with your reading missions to open it.',
    'books-with-me': 'You read. Tap a word if you need help. Hold a word, or use Sound it out, to see its sounds.',
    'books-solo': 'You read it all by yourself. If you get stuck, tap Help.',
    'books-together': "Let's take turns. I read the story pages, and you read your pages.",
    'books-your-turn': 'Your turn to read.',
    'books-help-on': 'Tap a word to hear it.',
    'books-sound-out': 'Tap a word to see its sounds.',
    'books-words': 'Some words from the book.',
    'books-questions': "Let's think about the book.",
    'books-try-again': 'Good try. Read the question again and have another go.',
    'books-answer-was': 'Good try. Here is the answer.',
    'books-right': "Yes, that's right!",
    'books-done': 'You finished the book. Great reading!'
  };
  function say(id) { return app.audio.prompt(id, P[id]); }

  var MODES = {
    listen: { label: 'Listen to Me', icon: '🎧', desc: 'I read the book to you.' },
    'with-me': { label: 'Read With Me', icon: '🤝', desc: 'You read. Tap a word to hear it.' },
    independent: { label: "I'll Read It", icon: '⭐', desc: 'You read it all by yourself.' },
    together: { label: 'Read Together', icon: '👪', desc: 'Take turns: story pages are read to you, then you read.' }
  };
  var MODE_PROMPT = { 'with-me': 'books-with-me', independent: 'books-solo', together: 'books-together' };

  // ---------- data helpers ----------
  function books() { return (app.data.books || []).slice().sort(function (a, b) { return a.afterLesson - b.afterLesson || (a.id < b.id ? -1 : 1); }); }
  function book(id) { return (app.data.books || []).filter(function (b) { return b.id === id; })[0]; }
  function reached() {
    var p = app.progress, n = p.current || 1;
    Object.keys(p.completed || {}).forEach(function (id) {
      if (!p.completed[id]) return;
      var l = app.cur.lessons.filter(function (x) { return x.id === id; })[0];
      if (l && l.n > n) n = l.n;
    });
    return n;
  }
  function unlocked(b) { return b.afterLesson <= reached(); }
  function rec(id) {
    var all = app.progress.books || (app.progress.books = {});
    return all[id] || (all[id] = { read: 0, mode: null, lastPage: 0, finished: 0 });
  }
  function peek(id) { return (app.progress.books || {})[id]; }
  function unitOf(n) { var l = app.lesson(n); return l ? l.unit : ''; }
  var hearts = null;
  function heartOf(word) {
    if (!hearts) {
      hearts = {};
      Object.keys(app.data.lessons || {}).forEach(function (k) {
        (app.data.lessons[k].tricky || []).forEach(function (t) { if (t && t.word) hearts[t.word.toLowerCase()] = (t.heart || '').toLowerCase(); });
      });
    }
    return hearts[word];
  }
  function art(file) { return 'media/reading/books/' + encodeURIComponent(file); }

  // ---------- reader state ----------
  var S = null;           // { b, mode, page, phase, gen, timers, adult, auto, soundOut, help, q }
  var keyHandler = null;
  function clearTimers() { if (S) { S.timers.forEach(clearTimeout); S.timers = []; } }
  function later(fn, ms) { var g = S.gen, t = setTimeout(function () { if (S && S.gen === g) fn(); }, ms); S.timers.push(t); return t; }
  function hush() { if (S) { S.gen++; clearTimers(); } app.audio.stop(); }
  function leave() {
    hush();
    if (keyHandler) { document.removeEventListener('keydown', keyHandler); keyHandler = null; }
    app.setActive(false);
    S = null;
  }

  // ---------- shelf ----------
  function renderShelf(body, note) {
    var level = reached(), groups = [], byUnit = {};
    books().forEach(function (b) {
      var u = unitOf(b.afterLesson) || 'More books';
      if (!byUnit[u]) { byUnit[u] = []; groups.push(u); }
      byUnit[u].push(b);
    });
    var html = (note ? '<p class="reading-warn" role="status">' + esc(note) + '</p>' : '') +
      '<div class="rb-shelfhead"><button type="button" class="btn icon-button rb-hear" aria-label="Hear about My Books" title="Hear"><span aria-hidden="true">🔊</span></button>' +
      '<p class="rb-lede">Tap a book to read it.</p></div>';
    if (!groups.length) html += '<p class="rb-lede">Books are on their way.</p>';
    groups.forEach(function (u, gi) {
      html += '<section class="rb-group" aria-labelledby="rb-g' + gi + '"><h3 class="reading-h reading-h3" id="rb-g' + gi + '">Level ' + (gi + 1) + ' <span class="rb-unit">' + esc(u) + '</span></h3><ul class="rb-shelf" role="list">';
      byUnit[u].forEach(function (b) {
        var open = b.afterLesson <= level, r = peek(b.id) || {}, cover = b.pages[0] && b.pages[0].art;
        var status = !open ? 'Coming soon' : r.lastPage > 0 ? 'Keep reading: page ' + (Math.min(r.lastPage, b.pages.length - 1) + 1) : r.read ? 'Read' + (r.read > 1 ? ' ' + r.read + ' times' : '') : 'New';
        if (open && r.lastPage >= b.pages.length) status = 'Keep going: questions';
        var label = b.title + '. ' + (open ? status : 'Coming soon, after mission ' + b.afterLesson) + (b.readTogether ? '. Read together book' : '');
        html += '<li><button type="button" class="rb-book' + (open ? '' : ' is-locked') + (r.read ? ' is-read' : '') + '" data-id="' + esc(b.id) + '"' +
          (open ? '' : ' aria-disabled="true"') + ' aria-label="' + esc(label) + '">' +
          '<span class="rb-cover">' + (cover ? '<img src="' + art(cover) + '" alt="" loading="lazy">' : '') +
          (open ? '' : '<span class="rb-lock" aria-hidden="true">🔒</span>') + (r.read ? '<span class="rb-tick" aria-hidden="true">✓</span>' : '') + '</span>' +
          '<span class="rb-btitle" aria-hidden="true">' + esc(b.title) + '</span>' +
          '<span class="rb-bstatus" aria-hidden="true">' + (b.readTogether && open ? '👪 ' : '') + esc(open ? status : 'Coming soon · Mission ' + b.afterLesson) + '</span></button></li>';
      });
      html += '</ul></section>';
    });
    body.innerHTML = '<div class="rb-shelfwrap">' + html + '</div>';
    app.on(body.querySelector('.rb-hear'), 'click', function () { say('books-shelf'); });
    app.$$('.rb-book', body).forEach(function (btn) {
      app.on(btn, 'click', function () {
        var b = book(btn.getAttribute('data-id'));
        if (!b) return;
        if (!unlocked(b)) { say('books-locked'); app.announce('Coming soon. This book opens after mission ' + b.afterLesson + '.'); return; }
        app.go('books/' + encodeURIComponent(b.id));
      });
    });
  }

  // ---------- start screen: choose a mode ----------
  function renderStart(body, b) {
    var r = peek(b.id) || {};
    var def = r.mode && MODES[r.mode] ? r.mode : b.readTogether ? 'together' : 'with-me';
    var modes = ['listen', 'with-me', 'independent'].concat(b.readTogether ? ['together'] : []);
    var total = b.pages.length, resumeAt = r.lastPage > 0 && r.lastPage <= total + 1 ? r.lastPage : 0;
    var cover = b.pages[0];
    body.innerHTML = '<div class="rb-start">' +
      '<figure class="rb-startart">' + (cover ? '<img src="' + art(cover.art) + '" alt="' + esc(cover.alt || '') + '">' : '') + '</figure>' +
      '<div class="rb-startmain"><p class="rb-cover-title reading-text">' + esc(b.title) + '</p>' +
      (b.readTogether ? '<p class="rb-note">A read-together book: a grown-up or the app reads the story pages, and you read your pages.</p>' : '') +
      (resumeAt ? '<div class="reading-actions rb-resume"><button type="button" class="btn primary reading-next rb-continue"><span aria-hidden="true">🔖</span> Keep reading: ' +
        (resumeAt >= total ? 'questions' : 'page ' + (resumeAt + 1)) + '</button></div>' : '') +
      '<div class="rb-modehead"><p class="reading-h reading-h3">' + (resumeAt ? 'Or start again' : 'How do you want to read?') + '</p>' +
      '<button type="button" class="btn icon-button rb-hear" aria-label="Hear the reading choices" title="Hear"><span aria-hidden="true">🔊</span></button></div>' +
      '<div class="rb-modes">' + modes.map(function (m) {
        var M = MODES[m];
        return '<button type="button" class="rb-mode' + (m === def && !resumeAt ? ' is-default' : '') + '" data-mode="' + m + '">' +
          '<span class="rb-mode-icon" aria-hidden="true">' + M.icon + '</span><span class="rb-mode-label">' + esc(M.label) + '</span>' +
          '<span class="rb-mode-desc">' + esc(M.desc) + '</span></button>';
      }).join('') + '</div>' +
      (b.readTogether ? '<label class="rb-adult"><input type="checkbox" class="rb-adultbox"> A grown-up reads the story pages</label>' : '') +
      '<p class="rb-credit">' + esc(b.credit || '') + '</p></div></div>';
    app.on(body.querySelector('.rb-hear'), 'click', function () { say('books-modes'); });
    var adultBox = body.querySelector('.rb-adultbox');
    if (adultBox) adultBox.checked = !!r.adult;
    function begin(mode, page) {
      var R = rec(b.id);
      R.mode = mode; R.lastPage = page;
      if (adultBox) R.adult = adultBox.checked;
      app.save();
      startReading(body, b, mode, page);
    }
    app.$$('.rb-mode', body).forEach(function (btn) { app.on(btn, 'click', function () { begin(btn.getAttribute('data-mode'), 0); }); });
    var cont = body.querySelector('.rb-continue');
    if (cont) app.on(cont, 'click', function () { begin(r.mode && MODES[r.mode] ? r.mode : def, resumeAt); });
  }

  // ---------- reader ----------
  function startReading(body, b, mode, page) {
    hush();
    var R = rec(b.id);
    S = { b: b, mode: mode, page: 0, phase: 'pages', gen: 0, timers: [], adult: !!R.adult, auto: false, soundOut: false, help: false, q: 0, body: body };
    app.setActive(true);
    body.innerHTML = '<div class="rb-reader" data-mode="' + mode + '">' +
      '<div class="rb-bar"><span class="rb-modechip"><span aria-hidden="true">' + MODES[mode].icon + '</span> ' + esc(MODES[mode].label) + '</span>' +
      '<button type="button" class="btn rb-change">Change how I read</button></div>' +
      '<div class="rb-stage" tabindex="-1"></div>' +
      '<nav class="rb-nav" aria-label="Pages"><button type="button" class="btn rb-prev" aria-label="Previous page"><span aria-hidden="true">◀</span></button>' +
      '<span class="rb-count" aria-hidden="true"></span>' +
      '<button type="button" class="btn primary rb-next" aria-label="Next page"><span aria-hidden="true">▶</span></button></nav></div>';
    app.on(body.querySelector('.rb-change'), 'click', function () { hush(); app.setActive(false); renderStart(body, b); });
    app.on(body.querySelector('.rb-prev'), 'click', function () { turn(-1); });
    app.on(body.querySelector('.rb-next'), 'click', function () { turn(1); });
    swipe(body.querySelector('.rb-stage'));
    if (!keyHandler) {
      keyHandler = function (e) {
        if (!S || e.altKey || e.ctrlKey || e.metaKey) return;
        var t = e.target;
        if (t && t.closest && t.closest('input,textarea,select,[contenteditable]')) return;
        if (!document.body.contains(S.body)) return;
        if (e.key === 'ArrowRight') { e.preventDefault(); turn(1); }
        else if (e.key === 'ArrowLeft') { e.preventDefault(); turn(-1); }
      };
      document.addEventListener('keydown', keyHandler);
    }
    var total = b.pages.length;
    if (page >= total) { S.page = total - 1; showAfter(page > total && b.questions && b.questions.length ? 'questions' : 'vocab'); }
    else { if (MODE_PROMPT[mode] && page === 0) S.intro = true; showPage(Math.max(0, page)); }
  }

  function swipe(el) {
    var sx = null, sy = 0, st = 0;
    app.on(el, 'touchstart', function (e) {
      if (e.touches.length !== 1) { sx = null; return; }
      sx = e.touches[0].clientX; sy = e.touches[0].clientY; st = Date.now();
    });
    app.on(el, 'touchend', function (e) {
      if (sx == null) return;
      var t = e.changedTouches[0], dx = t.clientX - sx, dy = t.clientY - sy;
      sx = null;
      if (Math.abs(dx) > 60 && Math.abs(dx) > Math.abs(dy) * 1.5 && Date.now() - st < 900) { e.stopPropagation(); turn(dx < 0 ? 1 : -1); }
    });
  }

  function updateNav() {
    var root = S.body, total = S.b.pages.length;
    var prev = root.querySelector('.rb-prev'), next = root.querySelector('.rb-next'), count = root.querySelector('.rb-count');
    var onPage = S.phase === 'pages';
    prev.disabled = onPage && S.page === 0;
    prev.hidden = S.phase === 'done';
    next.hidden = S.phase === 'questions' || S.phase === 'done';
    count.textContent = onPage ? 'Page ' + (S.page + 1) + ' of ' + total : S.phase === 'vocab' ? 'Words' : S.phase === 'questions' ? 'Questions' : '';
    next.setAttribute('aria-label', onPage && S.page < total - 1 ? 'Next page' : 'Next');
    prev.setAttribute('aria-label', onPage ? 'Previous page' : 'Back');
  }

  function turn(dir) {
    if (!S) return;
    var total = S.b.pages.length;
    if (S.phase === 'pages') {
      var to = S.page + dir;
      if (to < 0) return;
      if (to >= total) { showAfter('vocab'); return; }
      showPage(to);
    } else if (S.phase === 'vocab') {
      if (dir < 0) showPage(total - 1); else showAfter('questions');
    } else if (S.phase === 'questions' && dir < 0) {
      showAfter('vocab', true);
    }
  }

  function savePage(n) {
    var R = rec(S.b.id);
    R.lastPage = n; R.mode = S.mode;
    app.save();
  }

  // Who reads this page, and does the app read it automatically?
  function pageRole(pg) {
    var m = S.mode;
    if (m === 'listen') return { narrate: true, auto: true, tappable: true, who: '' };
    if (pg.narrated) {
      if (S.adult) return { narrate: true, auto: false, tappable: false, who: 'Grown-up reads' };
      return { narrate: true, auto: m !== 'independent', tappable: false, who: m === 'together' ? 'Grown-up reads (or the app)' : 'Story page: listen' };
    }
    if (m === 'with-me') return { narrate: false, tappable: true, hearts: true, soundOut: true, who: '' };
    if (m === 'together') return { narrate: false, tappable: true, hearts: true, soundOut: true, who: 'Your turn!', yourTurn: true };
    return { narrate: false, tappable: false, help: true, who: '' };
  }

  function wordHtml(tok, k, role) {
    var w = tok.word, text = tok.text, chars = text.split('');
    var heart = role.hearts ? heartOf(w) : null, hs = -1, he = -1;
    if (heart) { hs = w.indexOf(heart); he = hs >= 0 ? hs + heart.length : -1; }
    var inner = '', open = false;
    chars.forEach(function (ch, i) {
      var inH = i >= hs && i < he;
      if (inH && !open) { inner += '<span class="rb-hp reading-heart">'; open = true; }
      if (!inH && open) { inner += '</span>'; open = false; }
      inner += '<span class="rb-c" data-c="' + i + '">' + esc(ch) + '</span>';
    });
    if (open) inner += '</span>';
    var lbl = esc(text) + (heart != null && hs >= 0 ? ', heart word' : '');
    if (role.tappable) return '<button type="button" class="rb-w" data-k="' + k + '" data-w="' + esc(w) + '" aria-label="' + lbl + '">' + inner + '</button>';
    return '<span class="rb-w" data-k="' + k + '" data-w="' + esc(w) + '">' + inner + '</span>';
  }

  function showPage(n) {
    hush();
    var b = S.b, pg = b.pages[n], role = pageRole(pg);
    S.page = n; S.phase = 'pages'; S.help = false; S.soundOut = false; S.role = role;
    savePage(n);
    var toks = E.textWords(pg.text), k = 0;
    var words = toks.map(function (t) {
      if (!t.word) return '<span class="rb-p">' + esc(t.text) + '</span>';
      return wordHtml(t, k++, role);
    }).join('');
    var tools = [];
    if (role.narrate) tools.push('<button type="button" class="btn rb-play"><span aria-hidden="true">▶</span> ' + (S.mode === 'listen' || !S.adult ? 'Read it to me' : 'App reads') + '</button>');
    if (S.mode === 'listen') tools.push('<label class="rb-auto"><input type="checkbox" class="rb-autobox"' + (S.auto ? ' checked' : '') + '> Turn pages by itself</label>');
    if (role.soundOut) tools.push('<button type="button" class="btn rb-sound" aria-pressed="false"><span aria-hidden="true">🔍</span> Sound it out</button>');
    if (role.help) tools.push('<button type="button" class="btn rb-help" aria-pressed="false"><span aria-hidden="true">🛟</span> Help</button>');
    var stage = S.body.querySelector('.rb-stage');
    stage.innerHTML = '<div class="rb-page' + (pg.narrated ? ' is-narrated' : '') + '">' +
      '<figure class="rb-art"><img src="' + art(pg.art) + '" alt="' + esc(pg.alt || '') + '"></figure>' +
      '<div class="rb-textwrap">' + (role.who ? '<p class="rb-who' + (role.yourTurn ? ' is-you' : '') + '">' + esc(role.who) + '</p>' : '') +
      '<p class="rb-text' + (pg.narrated ? ' is-long' : '') + '" lang="en">' + words + '</p>' +
      (tools.length ? '<div class="rb-tools">' + tools.join('') + '</div>' : '') +
      '<p class="reading-feedback rb-tip" aria-live="polite"></p></div></div>';
    updateNav();
    app.announce('Page ' + (n + 1) + ' of ' + b.pages.length + (role.who ? '. ' + role.who : ''));
    wirePage(stage, pg, role);
    var g = S.gen;
    var intro = S.intro ? say(MODE_PROMPT[S.mode]) : Promise.resolve();
    S.intro = false;
    if (role.narrate && role.auto) intro.then(function () { if (S && S.gen === g) later(function () { readPage(stage, pg); }, 350); });
  }

  function wirePage(stage, pg, role) {
    var play = stage.querySelector('.rb-play'), tip = stage.querySelector('.rb-tip');
    if (play) app.on(play, 'click', function () { readPage(stage, pg); });
    var auto = stage.querySelector('.rb-autobox');
    if (auto) app.on(auto, 'change', function () { S.auto = auto.checked; });
    var sound = stage.querySelector('.rb-sound');
    if (sound) app.on(sound, 'click', function () {
      S.soundOut = !S.soundOut;
      sound.setAttribute('aria-pressed', String(S.soundOut));
      tip.textContent = S.soundOut ? 'Tap a word to see its sounds.' : '';
      if (S.soundOut) say('books-sound-out');
    });
    var help = stage.querySelector('.rb-help');
    if (help) app.on(help, 'click', function () {
      S.help = !S.help;
      help.setAttribute('aria-pressed', String(S.help));
      tip.textContent = S.help ? 'Tap a word to hear it.' : '';
      app.$$('.rb-w', stage).forEach(function (w) {
        if (S.help) { w.setAttribute('role', 'button'); w.setAttribute('tabindex', '0'); w.setAttribute('aria-label', w.textContent); w.classList.add('is-tappable'); }
        else { w.removeAttribute('role'); w.removeAttribute('tabindex'); w.removeAttribute('aria-label'); w.classList.remove('is-tappable'); }
      });
      if (S.help) say('books-help-on');
    });
    app.$$('.rb-w', stage).forEach(function (el) {
      var pressT = null, longDone = false;
      function activate() {
        if (longDone) { longDone = false; return; }
        if (role.tappable || S.help) wordTap(el, pg);
      }
      app.on(el, 'click', activate);
      app.on(el, 'keydown', function (e) {
        if (el.tagName !== 'BUTTON' && S.help && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); wordTap(el, pg); }
      });
      if (role.soundOut) {
        var cancel = function () { if (pressT) { clearTimeout(pressT); pressT = null; } };
        app.on(el, 'pointerdown', function () {
          longDone = false; cancel();
          pressT = setTimeout(function () { pressT = null; longDone = true; soundOut(el, pg); }, 550);
        });
        ['pointerup', 'pointerleave', 'pointercancel'].forEach(function (t) { app.on(el, t, cancel); });
      }
    });
  }

  function wordTap(el, pg) {
    var w = el.getAttribute('data-w');
    if (S.soundOut && S.role.soundOut) { soundOut(el, pg); return; }
    hush();
    flash(el);
    app.audio.word(w);
    logHelp(w, pg);
  }

  function logHelp(w, pg) {
    if (S.mode === 'listen' || pg.narrated) return;    // listening is not reading evidence
    var known = app.cur.entries(w).length || app.cur.wordLesson(w).known;
    app.record({ item: w, skills: known ? undefined : [], mode: 'decoding', correct: false, assisted: true, lesson: S.b.afterLesson, book: S.b.id });
    var R = rec(S.b.id); R.helped = (R.helped || 0) + 1; app.save();
  }

  function flash(el) {
    app.$$('.rb-w.is-reading', S.body).forEach(function (x) { x.classList.remove('is-reading'); });
    el.classList.add('is-reading');
    later(function () { el.classList.remove('is-reading'); }, 900);
  }

  // Show a word's graphemes one at a time, then play the whole word. Never isolated phonemes.
  function soundOut(el, pg) {
    hush();
    var w = el.getAttribute('data-w'), toks = app.cur.entries(w)[0];
    logHelp(w, pg);
    var chars = app.$$('.rb-c', el);
    function clear() { chars.forEach(function (c) { c.classList.remove('reading-g', 'is-hi'); }); }
    if (!toks) { flash(el); app.audio.word(w); return; }
    var spans = E.letterSpans(w, toks);
    el.classList.add('is-sounding');
    chars.forEach(function (c) { c.classList.add('reading-g'); });
    var step = 600;
    spans.forEach(function (sp, i) {
      later(function () {
        clear(); chars.forEach(function (c) { c.classList.add('reading-g'); });
        sp.ranges.forEach(function (r) { for (var j = r[0]; j < r[1]; j++) if (chars[j]) chars[j].classList.add('is-hi'); });
      }, i * step);
    });
    later(function () {
      clear(); el.classList.remove('is-sounding');
      el.classList.add('is-reading');
      app.audio.word(w).then(function () { el.classList.remove('is-reading'); });
    }, spans.length * step);
  }

  // ---------- narration with synchronized highlighting ----------
  var durations = {};
  function clipDuration(id) {
    if (id in durations) return Promise.resolve(durations[id]);
    var file = app.data.audio && app.data.audio[id];
    if (!file) return Promise.resolve(null);
    return new Promise(function (resolve) {
      var a = new Audio(), done = false;
      var fin = function (d) { if (done) return; done = true; durations[id] = d; resolve(d); };
      a.preload = 'metadata';
      a.onloadedmetadata = function () { fin(isFinite(a.duration) && a.duration > 0 ? a.duration : null); };
      a.onerror = function () { fin(null); };
      setTimeout(function () { fin(null); }, 1500);
      a.src = file;
    });
  }

  // Character offsets of each word in the text, matching E.textWords order.
  function wordOffsets(text) {
    var at = 0, out = [];
    E.textWords(text).forEach(function (t) {
      if (t.word) out.push({ start: at, end: at + t.text.length, len: t.text.length });
      else if (out.length && /[.!?]/.test(t.text)) out[out.length - 1].pause = 4;
      else if (out.length && /[,;:—–]/.test(t.text)) out[out.length - 1].pause = 2;
      at += t.text.length;
    });
    return out;
  }

  function readPage(stage, pg) {
    hush();
    var g = S.gen, els = app.$$('.rb-w', stage), offs = wordOffsets(pg.text), est = [];
    var playBtn = stage.querySelector('.rb-play');
    if (playBtn) playBtn.disabled = true;
    function hi(k) {
      if (!S || S.gen !== g) return;
      els.forEach(function (e, i) { e.classList.toggle('is-reading', i === k); });
    }
    function stopEstimate() { est.forEach(clearTimeout); est = []; }
    function estimate(total, lead) {
      stopEstimate();
      var weights = offs.map(function (o) { return o.len + 1.5 + (o.pause || 0); });
      var sum = weights.reduce(function (a, b) { return a + b; }, 0) || 1, t = lead;
      var span = Math.max(0.2, total - lead - 0.15);
      weights.forEach(function (w, k) {
        est.push(setTimeout(function () { hi(k); }, t * 1000));
        t += span * w / sum;
      });
    }
    var id = app.audio.textId(pg.text), clip = app.audio.has(id);
    var opts = {
      onboundary: function (ev) {
        if (!S || S.gen !== g) return;
        if (ev && ev.name && ev.name !== 'word') return;
        stopEstimate();
        var c = ev.charIndex || 0;
        for (var k = 0; k < offs.length; k++) if (c < offs[k].end) { hi(k); return; }
      }
    };
    return (clip ? clipDuration(id) : Promise.resolve(null)).then(function (d) {
      if (!S || S.gen !== g) return false;
      var p = app.audio.text(pg.text, opts);
      // Recorded clip: spread words over its length. Speech: estimate until real boundary events arrive.
      estimate(d || pg.text.length * 0.075 + 0.6, d ? 0.15 : 0.35);
      return p.then(function (ok) {
        stopEstimate();
        if (!S || S.gen !== g) return ok;
        hi(-1);
        if (playBtn) playBtn.disabled = false;
        if (ok && S.mode === 'listen' && S.auto && S.phase === 'pages') later(function () { turn(1); }, 1400);
        return ok;
      });
    });
  }

  // ---------- after the last page: words, questions, finish ----------
  function showAfter(phase, back) {
    hush();
    var b = S.b, stage = S.body.querySelector('.rb-stage');
    if (phase === 'vocab' && !(b.vocab && b.vocab.length)) phase = back ? 'pages' : 'questions';
    if (phase === 'pages') { showPage(b.pages.length - 1); return; }
    if (phase === 'questions' && !(b.questions && b.questions.length)) { finish(); return; }
    S.phase = phase;
    savePage(b.pages.length + (phase === 'questions' ? 1 : 0));
    updateNav();
    if (phase === 'vocab') renderVocab(stage, b);
    else { S.q = 0; S.answers = []; renderQuestion(stage, b); }
    stage.focus({ preventScroll: true });
  }

  function renderVocab(stage, b) {
    var auto = S.mode !== 'independent';
    stage.innerHTML = '<div class="rb-after"><p class="reading-h reading-h3">Words from the book</p><div class="rb-vocab">' +
      b.vocab.map(function (v, i) {
        return '<div class="rb-vcard"><p class="rb-vword reading-word">' + esc(v.word) + '</p><p class="rb-vmeaning">' + esc(v.meaning) + '</p>' +
          '<button type="button" class="btn rb-vplay" data-i="' + i + '" aria-label="Hear ' + esc(v.word) + ' and what it means"><span aria-hidden="true">🔊</span> Hear it</button></div>';
      }).join('') + '</div></div>';
    function playCard(i) {
      var v = b.vocab[i], g = S.gen;
      return app.audio.word(v.word).then(function () { if (S && S.gen === g) return app.audio.text(v.meaning); });
    }
    app.$$('.rb-vplay', stage).forEach(function (btn) { app.on(btn, 'click', function () { hush(); playCard(+btn.getAttribute('data-i')); }); });
    if (auto) {
      var g = S.gen;
      say('books-words').then(function () {
        var i = 0;
        (function nextCard() {
          if (!S || S.gen !== g || i >= b.vocab.length) return;
          playCard(i++).then(function () { later(nextCard, 400); });
        })();
      });
    }
  }

  function renderQuestion(stage, b) {
    var i = S.q, Q = b.questions[i], start = Date.now(), misses = 0;
    var supported = S.mode === 'listen';
    stage.innerHTML = '<div class="rb-after rb-quiz"><p class="rb-qcount">Question ' + (i + 1) + ' of ' + b.questions.length + '</p>' +
      '<div class="rb-qhead"><button type="button" class="btn icon-button rb-qplay" aria-label="Hear the question" title="Hear"><span aria-hidden="true">🔊</span></button>' +
      '<p class="reading-h reading-h3 rb-q">' + esc(Q.q) + '</p></div>' +
      '<div class="reading-row rb-options">' + Q.options.map(function (o, k) {
        return '<div class="rb-opt"><button type="button" class="reading-card rb-option" data-k="' + k + '">' + esc(o) + '</button>' +
          (supported ? '<button type="button" class="btn icon-button rb-ohear" data-k="' + k + '" aria-label="Hear this answer: ' + esc(o) + '"><span aria-hidden="true">🔊</span></button>' : '') + '</div>';
      }).join('') + '</div><p class="reading-feedback rb-qfb" aria-live="polite"></p><div class="reading-actions rb-qnext"></div></div>';
    var fb = stage.querySelector('.rb-qfb');
    var g0 = S.gen;
    app.on(stage.querySelector('.rb-qplay'), 'click', function () { hush(); app.audio.text(Q.q); });
    app.$$('.rb-ohear', stage).forEach(function (btn) { app.on(btn, 'click', function () { hush(); S.heardOptions = true; app.audio.text(Q.options[+btn.getAttribute('data-k')]); }); });
    if (S.mode !== 'independent') {
      if (i === 0) say('books-questions').then(function () { if (S && S.gen === g0) app.audio.text(Q.q); });
      else later(function () { app.audio.text(Q.q); }, 300);
    }
    var opts = app.$$('.rb-option', stage);
    opts.forEach(function (btn) {
      app.on(btn, 'click', function () {
        if (btn.disabled || stage.querySelector('.rb-option.reading-right')) return;
        hush();
        var chose = Q.options[+btn.getAttribute('data-k')], ok = chose === Q.answer;
        app.record({ item: 'book:' + b.id + ':q' + (i + 1), skills: [], mode: 'comprehension', correct: ok,
          assisted: supported || misses > 0 || !!S.heardOptions, chose: chose, ms: ok ? Date.now() - start : undefined,
          lesson: b.afterLesson, book: b.id });
        if (ok) {
          btn.classList.add('reading-right');
          fb.textContent = 'Yes, that’s right!';
          say('books-right');
          done();
          return;
        }
        misses++;
        btn.classList.add('reading-wrong'); btn.disabled = true;
        var left = opts.filter(function (o) { return !o.disabled; });
        if (left.length > 1 && misses < 2) { fb.textContent = 'Good try. Read the question again and have another go.'; say('books-try-again'); return; }
        // Model the answer gently after the child has responded.
        var right = opts.filter(function (o) { return Q.options[+o.getAttribute('data-k')] === Q.answer; })[0];
        if (left.length === 1 && misses < 2) { fb.textContent = 'Good try. Read the question again and have another go.'; say('books-try-again'); return; }
        if (right) right.classList.add('reading-right');
        fb.textContent = 'Good try. The answer is: ' + Q.answer + '.';
        var g = S.gen;
        say('books-answer-was').then(function () { if (S && S.gen === g) app.audio.text(Q.answer); });
        done();
      });
    });
    function done() {
      S.heardOptions = false;
      var wrap = stage.querySelector('.rb-qnext');
      var next = document.createElement('button');
      next.type = 'button'; next.className = 'btn primary reading-next';
      next.innerHTML = (i + 1 < b.questions.length ? 'Next question' : 'Finish') + ' <span aria-hidden="true">➜</span>';
      app.on(next, 'click', function () {
        hush();
        if (i + 1 < b.questions.length) { S.q = i + 1; renderQuestion(stage, b); stage.focus({ preventScroll: true }); }
        else finish();
      });
      wrap.appendChild(next);
      next.focus({ preventScroll: true });
    }
  }

  function finish() {
    hush();
    var b = S.b, R = rec(b.id), stage = S.body.querySelector('.rb-stage');
    R.read = (R.read || 0) + 1; R.mode = S.mode; R.lastPage = 0; R.finished = Date.now();
    app.save();
    S.phase = 'done';
    updateNav();
    app.setActive(false);
    var nextBook = books().filter(function (x) { return x.id !== b.id && unlocked(x) && !(peek(x.id) || {}).read; })[0];
    stage.innerHTML = '<div class="rb-after rb-done"><p class="rb-burst" aria-hidden="true">📚✨</p>' +
      '<p class="reading-h reading-h2">You read ' + esc(b.title) + '!</p>' +
      '<p class="rb-lede">' + (R.read > 1 ? 'You have read this book ' + R.read + ' times.' : 'A new book for your shelf.') + '</p>' +
      '<div class="reading-actions">' +
      '<button type="button" class="btn reading-next rb-again"><span aria-hidden="true">🔁</span> Read it again</button>' +
      (nextBook ? '<button type="button" class="btn reading-next rb-nextbook"><span aria-hidden="true">📖</span> Next book</button>' : '') +
      '<button type="button" class="btn reading-next rb-shelfbtn"><span aria-hidden="true">📚</span> My Books</button>' +
      '<button type="button" class="btn primary reading-next rb-homebtn"><span aria-hidden="true">🗺️</span> Back to my mission</button></div></div>';
    say('books-done');
    app.on(stage.querySelector('.rb-again'), 'click', function () { renderStart(S.body, b); });
    if (nextBook) app.on(stage.querySelector('.rb-nextbook'), 'click', function () { app.go('books/' + encodeURIComponent(nextBook.id)); });
    app.on(stage.querySelector('.rb-shelfbtn'), 'click', function () { app.go('books'); });
    app.on(stage.querySelector('.rb-homebtn'), 'click', function () { app.home(); });
    stage.querySelector('.rb-homebtn').focus({ preventScroll: true });
  }

  // ---------- plugin ----------
  app.register({
    id: 'books', label: 'My Books', icon: '📚', order: 30, tile: true,
    available: function (a) { return !!(a.data.books && a.data.books.length); },
    render: function (param, a) {
      leave();
      if (param) {
        var b = book(param);
        if (b && unlocked(b)) {
          var body = a.frame(b.title, { backLabel: 'Back to My Books', onBack: function () { a.go('books'); } });
          body.classList.add('rb-body');
          renderStart(body, b);
          return;
        }
        var sb = a.frame('My Books');
        renderShelf(sb, b ? 'Coming soon: ' + b.title + ' opens after mission ' + b.afterLesson + '.' : 'That book is not on the shelf yet.');
        if (b) say('books-locked');
        return;
      }
      renderShelf(a.frame('My Books'));
    },
    leave: leave
  });
})();
