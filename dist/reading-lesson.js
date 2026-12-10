/* Learn to Read: lesson runner and the Sounds, Word Games and Today's Mission plugins.
   A lesson is a 5–8 minute cycle: review → oral warm-up → new sound(s) and heart words → connected blending → word lab →
   spelling → connected text → mini-book link → transfer and alien-word check → retry of missed items → stop point.
   Resume: progress.lessonState = {n, step, item, intro, queue, retry, review} is saved after every item.
   Mechanics live in reading-games.js (window.ReadingGames). Plain ES2019 for Safari 15. */
(function () {
  'use strict';
  var app = window.ReadingApp, G = window.ReadingGames;
  if (!app || !G) return;
  var E = app.engine, cur = app.cur, esc = app.esc;

  var P = G.prompts;
  var LP = {
    'lesson-start': 'Let’s start your reading mission!',
    'lesson-back': 'Welcome back! Let’s keep going.',
    'step-review': 'First, some words you know.',
    'step-warmup': 'Sound games for your ears. Listen closely.',
    'step-teach': 'Time to learn something new.',
    'step-blend': 'Now slide and read some words.',
    'step-lab': 'Welcome to the word lab. Change one sound to make a new word.',
    'step-spell': 'Now you are the speller.',
    'step-text': 'Let’s read some sentences.',
    'step-book': 'There is a little book that goes with this mission.',
    'step-check': 'Last part: brand new words and alien words.',
    'step-retry': 'Let’s try a few of those again.',
    'step-go': 'Tap Start when you are ready.',
    'step-optional': 'You can skip this one if you like.',
    'book-ready': 'You can read this book now, or later from My Books.',
    'lesson-done': 'Mission complete! You did great reading today. Time for a break.',
    'no-content': 'This mission is still being made. You can play word games or read a book.',
    'daily-intro': 'Here is today’s mission. It takes about five minutes.',
    'daily-done': 'You are done for today! Great reading.',
    'games-pick': 'Pick a word game.',
    'games-done': 'Great playing! Play again or pick another game.',
    'games-locked': 'Finish your first reading mission to unlock word games.',
    'sounds-pick': 'Tap a sound to explore it.',
    'sounds-none': 'Start your first reading mission to meet your first sounds.'
  };
  Object.keys(LP).forEach(function (k) { P[k] = LP[k]; });
  function say(id) { return G.talk([['p', id]]); }

  // ---------- content helpers ----------
  function lessonsContent() { return app.data.lessons || {}; }
  var heldOutCache = null;
  // Transfer words are test items: never used for practice, distractors or games.
  function heldOut() {
    if (heldOutCache) return heldOutCache;
    heldOutCache = {};
    Object.keys(lessonsContent()).forEach(function (id) { (lessonsContent()[id].transfer || []).forEach(function (w) { heldOutCache[String(w).toLowerCase()] = 1; }); });
    return heldOutCache;
  }
  function practiceWords(L) {
    var out = [];
    function add(w) { w = String(w).toLowerCase(); if (out.indexOf(w) < 0 && !heldOut()[w]) out.push(w); }
    (L.blend || []).forEach(add); (L.spell || []).forEach(add);
    (L.wordLab || []).forEach(function (c) { c.forEach(add); });
    return out;
  }
  var poolCache = {};
  function poolAt(n) {
    if (poolCache[n]) return poolCache[n];
    var h = heldOut();
    return (poolCache[n] = cur.words().filter(function (w) { return !h[w] && cur.decodable(w, n).ok; }));
  }
  function vocabAt(n) {
    var v = {};
    cur.lessons.slice(0, n).forEach(function (l) { var L = lessonsContent()[l.id]; (L && L.vocab || []).forEach(function (x) { v[String(x.word).toLowerCase()] = x.meaning; }); });
    return v;
  }
  function hasKey(w, keys) { return cur.entries(w).some(function (toks) { return toks.some(function (t) { return keys.indexOf(t.key) >= 0; }); }); }
  function makeCtx(n, extra) {
    var ctx = {
      app: app, n: n, pool: poolAt(n), heldOut: heldOut(), vocab: vocabAt(n),
      isNovel: function (w) { return !app.progress.words[w]; },
      record: function (a) {
        a.lesson = a.lesson || n;
        if (a.novel == null) a.novel = !app.progress.words[a.item];
        return app.record(a);
      }
    };
    Object.keys(extra || {}).forEach(function (k) { ctx[k] = extra[k]; });
    return ctx;
  }
  function examplesFor(L, skill, n) {
    var t = (L.teach || []).filter(function (x) { return x && (x.grapheme === skill.grapheme || (x.keys || []).some(function (k) { return skill.keys.indexOf(k) >= 0; })); })[0];
    if (t && t.examples && t.examples.length) return t.examples.slice(0, 4);
    var words = practiceWords(L).filter(function (w) { return hasKey(w, skill.keys); });
    if (words.length < 3) words = words.concat(poolAt(n).filter(function (w) { return words.indexOf(w) < 0 && hasKey(w, skill.keys); }));
    return words.filter(function (w) { return w !== skill.keyWord; }).slice(0, 4);
  }
  function bookAfter(n) { return (app.data.books || []).filter(function (b) { return b.afterLesson === n; })[0]; }
  function completedLessons() {
    var p = app.progress;
    return app.playableLessons().filter(function (m) { return p.completed[app.lesson(m).id]; });
  }

  // Review items for lesson n: due skills first, then words from the most recent earlier lessons.
  function buildReview(n, count) {
    count = count || 4;
    var earlier = app.playableLessons().filter(function (m) { return m < n; });
    if (!earlier.length) return [];
    var words = [];
    earlier.slice().reverse().forEach(function (m) { practiceWords(lessonsContent()[app.lesson(m).id]).forEach(function (w) { if (words.indexOf(w) < 0) words.push(w); }); });
    var seed = E.hash(E.dayOf(Date.now()) + ':' + n), picked = [];
    E.dueSkills(app.progress, Date.now(), count).forEach(function (id) {
      var key = id.split(':').slice(1).join(':');
      var w = E.shuffle(words.filter(function (x) { return hasKey(x, [key]) && picked.indexOf(x) < 0; }), seed)[0];
      if (w) picked.push(w);
    });
    var recent = words.slice(0, 12);
    E.shuffle(recent, seed + 1).forEach(function (w) { if (picked.length < count && picked.indexOf(w) < 0) picked.push(w); });
    return picked.slice(0, count).map(function (w, i) { return { kind: i % 2 ? 'builder' : 'slider', word: w }; });
  }

  function buildSteps(n, L, c, ls) {
    var steps = [];
    var newKeys = [];
    c.skills.forEach(function (s) { newKeys = newKeys.concat(s.keys); });
    if (ls.review && ls.review.length) steps.push({ id: 'review', label: 'Review', icon: '🔁', optional: true, items: ls.review });
    steps.push({ id: 'warmup', label: 'Listen', icon: '👂', optional: true, items: (L.oral || []).slice(0, 5).map(function (o) { return { kind: 'detective', oral: o }; }) });
    steps.push({ id: 'teach', label: 'New', icon: '✨', items: c.skills.map(function (s) { return { kind: 'explorer', skill: s, examples: examplesFor(L, s, n), noRetry: true }; })
      .concat((L.tricky || []).map(function (t) { return { kind: 'tricky', tricky: t }; })) });
    steps.push({ id: 'blend', label: 'Read words', icon: '👉', items: (L.blend || []).slice(0, 6).map(function (w) { return { kind: 'slider', word: w }; }) });
    var links = [];
    (L.wordLab || []).forEach(function (chain) { for (var i = 1; i < chain.length; i++) links.push({ kind: 'lab', from: chain[i - 1], to: chain[i] }); });
    steps.push({ id: 'lab', label: 'Word lab', icon: '🧪', optional: true, items: links.slice(0, 4) });
    var spell = (L.spell || []).slice(0, 4).map(function (w) { return { kind: 'builder', word: w }; });
    var miss = (L.blend || []).filter(function (w) { return (L.spell || []).indexOf(w) < 0 && hasKey(w, newKeys); })[0];
    if (miss) spell.splice(Math.min(2, spell.length), 0, { kind: 'missing', word: miss, keys: newKeys });
    steps.push({ id: 'spell', label: 'Spell', icon: '🧱', items: spell });
    steps.push({ id: 'text', label: 'Sentences', icon: '📝', items: (L.sentences || []).map(function (s) { return { kind: 'reveal', sentence: s }; })
      .concat((L.readAndDo || []).map(function (r) { return { kind: 'readdo', rd: r }; })) });
    var book = bookAfter(n);
    if (book) steps.push({ id: 'book', label: 'Book', icon: '📚', optional: true, items: [{ kind: 'book', book: book, noRetry: true }] });
    var check = (L.transfer || []).slice(0, 3).map(function (w) { return { kind: 'transfer', word: w, noRetry: true }; });
    if ((L.alien || []).length) {
      var real = (L.blend || []).slice(-2).map(function (w) { return { word: w, alien: false }; });
      var aliens = L.alien.slice(0, 2).map(function (a) { return { word: a.word, tokens: a.tokens, alien: true }; });
      check.push({ kind: 'alien', items: E.shuffle(aliens.concat(real), E.hash(c.id)), noRetry: true });
    }
    steps.push({ id: 'check', label: 'Check', icon: '🚀', items: check });
    return steps.filter(function (s) { return s.items.length; });
  }

  function runTask(stage, task, ctx) {
    switch (task.kind) {
      case 'explorer': return G.explorer(stage, task, ctx);
      case 'tricky': return G.tricky(stage, task, ctx);
      case 'slider': return G.slider(stage, task, ctx);
      case 'builder': return G.builder(stage, task, ctx);
      case 'missing': return G.missing(stage, task, ctx);
      case 'detective': return G.detective(stage, task, ctx);
      case 'lab': return G.lab(stage, task, ctx);
      case 'reveal': return G.reveal(stage, task, ctx);
      case 'readdo': return G.readDo(stage, task, ctx);
      case 'transfer': return G.transfer(stage, task, ctx);
      case 'alien': return G.alien(stage, task, ctx);
      case 'book': return bookTask(stage, task, ctx);
    }
    return Promise.resolve({ skipped: true });
  }

  function bookTask(stage, task, ctx) {
    var b = task.book, reader = app.plugin('books');
    return new Promise(function (resolve) {
      stage.innerHTML = '<div class="rl-task rl-book"><div class="rl-ask"><button type="button" class="btn icon-button rl-replay" aria-label="Hear the instructions again" title="Hear again"><span aria-hidden="true">🔊</span></button>' +
        '<p class="reading-h3 rl-q">A book for you</p></div><div class="rl-bookcard"><span class="reading-picture" aria-hidden="true">📚</span>' +
        '<p class="reading-text">' + esc(b.title) + '</p></div><div class="reading-actions"></div></div>';
      var acts = stage.querySelector('.reading-actions');
      app.on(stage.querySelector('.rl-replay'), 'click', function () { say('book-ready'); });
      say('book-ready');
      if (reader) {
        var read = document.createElement('button');
        read.type = 'button'; read.className = 'btn primary reading-next'; read.innerHTML = '<span aria-hidden="true">📖</span> Read it now';
        app.on(read, 'click', function () { if (ctx.beforeLeave) ctx.beforeLeave(); app.go('books/' + encodeURIComponent(b.id)); });
        acts.appendChild(read);
      }
      var later = document.createElement('button');
      later.type = 'button'; later.className = 'btn' + (reader ? '' : ' primary') + ' reading-next'; later.innerHTML = 'Later <span aria-hidden="true">➜</span>';
      app.on(later, 'click', function () { resolve({ skipped: true }); });
      acts.appendChild(later);
      try { acts.firstChild.focus({ preventScroll: true }); } catch (e) {}
    });
  }

  // ---------- the lesson runner ----------
  var token = 0;
  // Runs lesson n inside `body`. opts: {budgetMs, onStop(reason), revisit}. Resolves 'complete' | 'budget'.
  function runLesson(body, n, opts) {
    opts = opts || {};
    var my = ++token, p = app.progress, c = app.lesson(n), L = app.lessonContent(n);
    var ls = opts.revisit ? null : p.lessonState;
    var resumed = !!(ls && ls.n === n);
    if (!resumed) {
      ls = { n: n, step: 0, item: 0, intro: false, queue: [], retry: null, review: buildReview(n), started: Date.now() };
    }
    if (!opts.revisit) p.lessonState = ls;
    var steps = buildSteps(n, L, c, ls);
    var ctx = makeCtx(n, { beforeLeave: function () { advance(); persist(); } });
    var t0 = Date.now();
    body.innerHTML = '<div class="rl-lesson"><div class="rl-top"><ol class="rl-progress" aria-label="Mission steps"></ol>' +
      '<div class="rl-itembar" aria-hidden="true"><span></span></div></div><div class="reading-stage rl-stage"></div></div>';
    var stage = body.querySelector('.rl-stage');
    app.setActive(true);
    function persist() {
      if (opts.revisit) return;
      p.lessonState = ls; p.step = ls.step; p.item = ls.item;
      app.save();
    }
    function advance() {
      ls.item++; ls.intro = ls.item > 0 && ls.intro;
      if (ls.step < steps.length && ls.item >= steps[ls.step].items.length) { ls.step++; ls.item = 0; ls.intro = false; }
    }
    function header(stepIx, inRetry) {
      var ol = body.querySelector('.rl-progress');
      var all = steps.concat(inRetry || (ls.queue.length && stepIx >= steps.length) ? [{ id: 'retry', label: 'Try again', icon: '🔁' }] : []);
      ol.innerHTML = all.map(function (s, i) {
        var state = i < stepIx ? 'is-done' : i === stepIx ? 'is-now' : '';
        return '<li class="' + state + '"' + (i === stepIx ? ' aria-current="step"' : '') + '><span aria-hidden="true">' + s.icon + '</span>' +
          '<span class="reading-sr">Step ' + (i + 1) + ' of ' + all.length + ': ' + esc(s.label) + (i < stepIx ? ', done' : '') + '</span></li>';
      }).join('');
      var cnt = inRetry ? ls.queue.length : stepIx < steps.length ? steps[stepIx].items.length : 1;
      var at = inRetry ? (ls.retry || 0) : ls.item;
      body.querySelector('.rl-itembar span').style.width = Math.round(100 * at / Math.max(1, cnt)) + '%';
    }
    function intro(step) {
      return new Promise(function (resolve) {
        stage.innerHTML = '<div class="rl-intro"><span class="rl-intro-icon" aria-hidden="true">' + step.icon + '</span>' +
          '<p class="reading-h3">' + esc(step.label) + '</p><div class="reading-actions">' +
          '<button type="button" class="btn icon-button rl-replay" aria-label="Hear the instructions again" title="Hear again"><span aria-hidden="true">🔊</span></button>' +
          '<button type="button" class="btn primary reading-next rl-start">Start <span aria-hidden="true">➜</span></button>' +
          (step.optional ? '<button type="button" class="btn rl-skipstep">Skip this activity <span aria-hidden="true">⏭</span></button>' : '') + '</div></div>';
        var list = [['p', 'step-' + step.id]].concat(step.optional ? [['p', 'step-optional']] : []);
        G.talk(list);
        app.on(stage.querySelector('.rl-replay'), 'click', function () { G.talk(list); });
        app.on(stage.querySelector('.rl-start'), 'click', function () { resolve('go'); });
        var sk = stage.querySelector('.rl-skipstep');
        if (sk) app.on(sk, 'click', function () { resolve('skip'); });
        try { stage.querySelector('.rl-start').focus({ preventScroll: true }); } catch (e) {}
      });
    }
    function done() {
      G.hush();
      if (!opts.revisit) {
        p.completed[c.id] = Date.now();
        p.lessonState = null; p.step = 0; p.item = 0;
        var next = app.playableLessons().filter(function (m) { return m > n; })[0];
        if (next && p.current === n) p.current = next;
        app.save(true);
      }
      app.setActive(false);
      try { document.dispatchEvent(new CustomEvent('reading:lesson-complete', { detail: { n: n, id: c.id } })); } catch (e) {}
      return 'complete';
    }
    function step() {
      if (my !== token) return Promise.resolve('left');
      // Retry phase: missed items once more, each after different items in between.
      if (ls.step >= steps.length) {
        if (ls.retry == null) ls.retry = 0;
        while (ls.retry < ls.queue.length) {
          var q = ls.queue[ls.retry], st = steps[q[0]], task = st && st.items[q[1]];
          if (task) {
            header(steps.length, true);
            var pre = ls.retry === 0 && !ls.intro ? intro({ id: 'retry', label: 'Try again', icon: '🔁' }) : Promise.resolve('go');
            return pre.then(function (go) {
              if (my !== token) return 'left';
              ls.intro = true; persist();
              if (go === 'skip') { ls.retry = ls.queue.length; persist(); return step(); }
              return runTask(stage, task, ctx).then(function () { if (my !== token) return 'left'; ls.retry++; persist(); return step(); });
            });
          }
          ls.retry++;
        }
        return Promise.resolve(done());
      }
      var s = steps[ls.step];
      if (ls.item >= s.items.length) { ls.step++; ls.item = 0; ls.intro = false; return step(); }
      header(ls.step);
      var pre2 = ls.item === 0 && !ls.intro ? intro(s) : Promise.resolve('go');
      return pre2.then(function (go) {
        if (my !== token) return 'left';
        if (go === 'skip') { ls.step++; ls.item = 0; ls.intro = false; persist(); return step(); }
        ls.intro = true; persist();
        var task = s.items[ls.item];
        return runTask(stage, task, ctx).then(function (res) {
          if (my !== token) return 'left';
          if (res && res.correct === false && !task.noRetry) ls.queue.push([ls.step, ls.item]);
          var before = ls.step;
          advance(); persist();
          if (opts.budgetMs && ls.step !== before && Date.now() - t0 >= opts.budgetMs && ls.step < steps.length) {
            G.hush(); app.setActive(false); return 'budget';
          }
          return step();
        });
      });
    }
    if (resumed && (ls.step || ls.item)) say('lesson-back'); else if (!opts.quietStart) say('lesson-start');
    persist();
    return step();
  }

  function stopScreen(body, o) {
    body.innerHTML = '<div class="rl-stop" role="region" aria-label="Stop point"><span class="rl-stop-icon" aria-hidden="true">' + (o.icon || '🌟') + '</span>' +
      '<p class="reading-h reading-h3">' + esc(o.title) + '</p>' + (o.text ? '<p class="rl-stop-text">' + esc(o.text) + '</p>' : '') +
      '<div class="reading-actions">' + o.buttons.map(function (b, i) {
        return '<button type="button" class="btn' + (i === 0 ? ' primary' : '') + ' reading-next" data-i="' + i + '">' + (b.icon ? '<span aria-hidden="true">' + b.icon + '</span> ' : '') + esc(b.label) + '</button>';
      }).join('') + '<button type="button" class="btn icon-button rl-replay" aria-label="Hear it again" title="Hear again"><span aria-hidden="true">🔊</span></button></div></div>';
    app.$$('.rl-stop [data-i]', body).forEach(function (b) { app.on(b, 'click', function () { o.buttons[+b.getAttribute('data-i')].go(); }); });
    app.on(body.querySelector('.rl-stop .rl-replay'), 'click', function () { say(o.prompt); });
    if (o.prompt) say(o.prompt);
    var f = body.querySelector('.rl-stop [data-i]'); if (f) try { f.focus({ preventScroll: true }); } catch (e) {}
  }

  function noContent(body) {
    stopScreen(body, { icon: '🛠️', title: 'This mission is still being made.', text: 'You can play word games or read a book while you wait.', prompt: 'no-content',
      buttons: [{ label: 'Word Games', icon: '🎲', go: function () { app.go('games'); } }, { label: 'Back', go: function () { app.home(); } }] });
  }

  function lessonDoneScreen(body, n) {
    var c = app.lesson(n), book = bookAfter(n), p = app.progress;
    var buttons = [{ label: 'Back to Learn to Read', icon: '🏠', go: function () { app.home(); } }];
    if (book && app.plugin('books')) buttons.push({ label: 'Read the book', icon: '📚', go: function () { app.go('books/' + encodeURIComponent(book.id)); } });
    buttons.push({ label: 'Word Games', icon: '🎲', go: function () { app.go('games'); } });
    stopScreen(body, { icon: '🏆', title: 'Mission ' + n + ' complete!', text: 'You read, spelled and learned ' + c.title + '. Time for a break.' +
      (p.current !== n ? '' : ''), prompt: 'lesson-done', buttons: buttons });
  }

  app.register({
    id: 'lesson', label: 'Reading Mission', icon: '📖', order: 1, tile: false,
    render: function (param, app) {
      var p = app.progress, n = p.current, revisit = false;
      var asked = parseInt(param, 10);
      if (asked && asked !== n && (p.completed[(app.lesson(asked) || {}).id] || asked < n)) { n = asked; revisit = true; }
      var c = app.lesson(n);
      var body = app.frame(c ? 'Mission ' + n + ': ' + c.title : 'Reading Mission');
      if (!c || !app.lessonContent(n)) { noContent(body); return; }
      runLesson(body, n, { revisit: revisit }).then(function (r) { if (r === 'complete') lessonDoneScreen(body, n); });
    },
    leave: function () { token++; G.hush(); app.setActive(false); }
  });

  // ---------- Sounds: library of every sound taught so far ----------
  function taughtLessons() {
    var p = app.progress;
    return app.playableLessons().filter(function (m) {
      return p.completed[app.lesson(m).id] || m < p.current || (m === p.current && p.lessonState && p.lessonState.n === m && (p.lessonState.step > 0 || p.lessonState.intro));
    });
  }
  app.register({
    id: 'sounds', label: 'Sounds', icon: '🔤', order: 10, tile: true,
    render: function (param, app) {
      var parts = String(param || '').split('-'), n = parseInt(parts[0], 10), i = parseInt(parts[1], 10);
      if (n && app.lesson(n) && app.lesson(n).skills[i]) {
        var body1 = app.frame('Sound: ' + G.gText(app.lesson(n).skills[i].grapheme), { onBack: function () { app.go('sounds'); }, backLabel: 'Back to sounds' });
        var L = app.lessonContent(n) || {};
        var stage = document.createElement('div'); stage.className = 'reading-stage'; body1.appendChild(stage);
        G.explorer(stage, { skill: app.lesson(n).skills[i], examples: examplesFor(L, app.lesson(n).skills[i], Math.max(n, app.progress.current)), doneLabel: 'Back to sounds' }, makeCtx(n))
          .then(function () { app.go('sounds'); });
        return;
      }
      var body = app.frame('Sounds', { right: '<button type="button" class="btn icon-button rl-hub-listen" aria-label="Listen" title="Listen"><span aria-hidden="true">🔊</span></button>' });
      var ls = taughtLessons();
      var listen = app.$('.rl-hub-listen');
      if (!ls.length) {
        body.innerHTML = '<p class="rl-empty">Start your first reading mission to meet your first sounds.</p>';
        app.on(listen, 'click', function () { say('sounds-none'); });
        return;
      }
      app.on(listen, 'click', function () { say('sounds-pick'); });
      var units = [], byUnit = {};
      ls.forEach(function (m) { var l = app.lesson(m); if (!byUnit[l.unit]) { byUnit[l.unit] = []; units.push(l.unit); } l.skills.forEach(function (s, k) { byUnit[l.unit].push({ n: m, k: k, s: s }); }); });
      body.innerHTML = units.map(function (u) {
        return '<section class="rl-unit-group"><h3 class="reading-h reading-h3">' + esc(u) + '</h3><div class="rl-sound-grid">' + byUnit[u].map(function (x) {
          var pic = G.picture(x.s.keyWord);
          return '<a class="rl-sound-tile" href="#learn-to-read/sounds/' + x.n + '-' + x.k + '" aria-label="' + esc(G.gText(x.s.grapheme)) + ', as in ' + esc(x.s.keyWord) + '">' +
            '<span class="rl-sound-g" aria-hidden="true">' + esc(G.gText(x.s.grapheme)) + '</span><span class="rl-sound-k" aria-hidden="true">' + (pic ? pic + ' ' : '') + esc(x.s.keyWord) + '</span></a>';
        }).join('') + '</div></section>';
      }).join('');
    }
  });

  // ---------- Word Games: free play with content from completed lessons ----------
  var GAMES = [
    { id: 'slider', label: 'Sound Slider', icon: '👉' },
    { id: 'builder', label: 'Word Builder', icon: '🧱' },
    { id: 'missing', label: 'Missing Letter', icon: '❓' },
    { id: 'detective', label: 'Sound Detective', icon: '🕵️' },
    { id: 'lab', label: 'Word Lab', icon: '🧪' },
    { id: 'reveal', label: 'Read and Reveal', icon: '🖼️' },
    { id: 'tricky', label: 'Heart Words', icon: '💗' },
    { id: 'alien', label: 'Real or Alien', icon: '👽' }
  ];
  function gameItems(id, done, seed) {
    var items = [];
    done.forEach(function (m) {
      var L = lessonsContent()[app.lesson(m).id] || {}, keys = [];
      app.lesson(m).skills.forEach(function (s) { keys = keys.concat(s.keys); });
      if (id === 'slider') (L.blend || []).forEach(function (w) { items.push({ kind: 'slider', word: w, n: m }); });
      if (id === 'builder') (L.spell || []).forEach(function (w) { items.push({ kind: 'builder', word: w, n: m }); });
      if (id === 'missing') practiceWords(L).forEach(function (w) { items.push({ kind: 'missing', word: w, keys: keys, n: m }); });
      if (id === 'detective') (L.oral || []).forEach(function (o) { items.push({ kind: 'detective', oral: o, n: m }); });
      if (id === 'lab') (L.wordLab || []).forEach(function (ch) { for (var i = 1; i < ch.length; i++) items.push({ kind: 'lab', from: ch[i - 1], to: ch[i], n: m }); });
      if (id === 'reveal') { (L.sentences || []).forEach(function (s) { items.push({ kind: 'reveal', sentence: s, n: m }); }); (L.readAndDo || []).forEach(function (r) { items.push({ kind: 'readdo', rd: r, n: m }); }); }
      if (id === 'tricky') (L.tricky || []).forEach(function (t) { items.push({ kind: 'tricky', tricky: t, n: m }); });
      if (id === 'alien') {
        (L.alien || []).forEach(function (a) { items.push({ word: a.word, tokens: a.tokens, alien: true, n: m }); });
        (L.blend || []).forEach(function (w) { items.push({ word: w, alien: false, n: m }); });
      }
    });
    items = E.shuffle(items, seed);
    if (id === 'alien') return items.length >= 2 ? [{ kind: 'alien', items: items.slice(0, 5), n: Math.max.apply(null, done) }] : [];
    return items.slice(0, 5);
  }
  app.register({
    id: 'games', label: 'Word Games', icon: '🎲', order: 20, tile: true,
    render: function (param, app) {
      var done = completedLessons(), top = done.length ? Math.max.apply(null, done) : 0;
      var game = GAMES.filter(function (g) { return g.id === param; })[0];
      if (game && done.length) {
        var body1 = app.frame(game.label, { onBack: function () { app.go('games'); }, backLabel: 'Back to word games' });
        var items = gameItems(game.id, done, E.hash(game.id + Date.now()));
        var stage = document.createElement('div'); stage.className = 'reading-stage'; body1.appendChild(stage);
        var my = ++token, i = 0, ctx = makeCtx(top);
        var bar = document.createElement('div'); bar.className = 'rl-itembar'; bar.setAttribute('aria-hidden', 'true'); bar.innerHTML = '<span></span>';
        body1.insertBefore(bar, stage);
        var next = function () {
          if (my !== token) return;
          bar.firstChild.style.width = Math.round(100 * i / Math.max(1, items.length)) + '%';
          if (i >= items.length) {
            stopScreen(body1, { icon: '🎉', title: items.length ? 'Great playing!' : 'No words for this game yet.', prompt: 'games-done',
              buttons: [{ label: 'Play again', icon: '🔁', go: function () { app.plugin('games').render(game.id, app); } },
                { label: 'Other games', icon: '🎲', go: function () { app.go('games'); } }, { label: 'Back to Learn to Read', icon: '🏠', go: function () { app.home(); } }] });
            return;
          }
          var it = items[i++];
          ctx.n = it.n || top;
          runTask(stage, it, ctx).then(next);
        };
        next();
        return;
      }
      var body = app.frame('Word Games', { right: '<button type="button" class="btn icon-button rl-hub-listen" aria-label="Listen" title="Listen"><span aria-hidden="true">🔊</span></button>' });
      if (!done.length) {
        body.innerHTML = '<p class="rl-empty">Finish your first reading mission to unlock word games.</p><div class="reading-actions"><button type="button" class="btn primary reading-next rl-go-lesson"><span aria-hidden="true">📖</span> Go to my mission</button></div>';
        app.on(app.$('.rl-go-lesson'), 'click', function () { app.go('lesson'); });
        app.on(app.$('.rl-hub-listen'), 'click', function () { say('games-locked'); });
        return;
      }
      app.on(app.$('.rl-hub-listen'), 'click', function () { say('games-pick'); });
      body.innerHTML = '<nav class="rl-game-grid" aria-label="Word games">' + GAMES.filter(function (g) { return gameItems(g.id, done, 1).length; }).map(function (g) {
        return '<a class="reading-dest" href="#learn-to-read/games/' + g.id + '"><span class="reading-dest-icon" aria-hidden="true">' + g.icon + '</span><span>' + esc(g.label) + '</span></a>';
      }).join('') + '</nav>';
    },
    leave: function () { token++; G.hush(); }
  });

  // ---------- Today's Mission: review, then the next part of the current lesson, then an optional book ----------
  app.register({
    id: 'daily', label: 'Today’s Mission', icon: '☀️', order: 5, tile: true,
    render: function (param, app) {
      var p = app.progress, plan = E.dailyMission(p, cur), n = p.current;
      var body = app.frame('Today’s Mission');
      if (!app.lessonContent(n)) { noContent(body); return; }
      var lessonPart = plan.parts.filter(function (x) { return x.kind === 'lesson'; })[0] || { minutes: 4 };
      var review = buildReview(n + (p.completed[app.lesson(n).id] ? 1 : 0), 4);
      var parts = [];
      if (review.length) parts.push({ icon: '🔁', label: 'Quick review', min: 2 });
      parts.push({ icon: '📖', label: 'Mission ' + n + ': ' + app.lesson(n).title, min: lessonPart.minutes });
      parts.push({ icon: '📚', label: 'A book (if you like)', min: 2 });
      body.innerHTML = '<div class="rl-daily"><span class="rl-stop-icon" aria-hidden="true">☀️</span><ol class="rl-daily-parts">' + parts.map(function (x) {
        return '<li><span aria-hidden="true">' + x.icon + '</span> ' + esc(x.label) + '</li>';
      }).join('') + '</ol><div class="reading-actions"><button type="button" class="btn icon-button rl-replay" aria-label="Hear it again" title="Hear again"><span aria-hidden="true">🔊</span></button>' +
        '<button type="button" class="btn primary reading-next rl-daily-go"><span aria-hidden="true">▶</span> Start</button></div></div>';
      say('daily-intro');
      app.on(app.$('.rl-replay', body), 'click', function () { say('daily-intro'); });
      var go = app.$('.rl-daily-go', body);
      try { go.focus({ preventScroll: true }); } catch (e) {}
      app.on(go, 'click', function () {
        var my = ++token;
        app.setActive(true);
        var stage = document.createElement('div'); stage.className = 'reading-stage';
        body.innerHTML = ''; body.appendChild(stage);
        var ctx = makeCtx(Math.max(1, n - 1)), i = 0;
        function reviewNext() {
          if (my !== token) return Promise.resolve('left');
          if (i >= review.length) return Promise.resolve('ok');
          return runTask(stage, review[i++], ctx).then(reviewNext);
        }
        reviewNext().then(function (r) {
          if (r === 'left' || my !== token) return 'left';
          return runLesson(body, n, { budgetMs: lessonPart.minutes * 60000, quietStart: true });
        }).then(function (r) {
          if (r === 'left') return;
          app.setActive(false);
          var books = app.plugin('books') && (app.data.books || []).filter(function (b) { return b.afterLesson <= app.progress.current; }).length;
          var buttons = [];
          if (books) buttons.push({ label: 'Read a book', icon: '📚', go: function () { app.go('books'); } });
          buttons.push({ label: 'Explore freely', icon: '🏠', go: function () { app.home(); } });
          buttons.push({ label: 'Keep going', icon: '📖', go: function () { app.go('lesson'); } });
          buttons.push({ label: 'Do it again', icon: '🔁', go: function () { app.plugin('daily').render('', app); } });
          stopScreen(body, { icon: r === 'complete' ? '🏆' : '🌟', title: 'You’re done for today!',
            text: r === 'complete' ? 'You finished Mission ' + n + '! Come back another day for the next one.' : 'Your mission is saved, so you can carry on next time.',
            prompt: 'daily-done', buttons: buttons });
        });
      });
    },
    leave: function () { token++; G.hush(); app.setActive(false); }
  });

  window.ReadingLesson = { runLesson: runLesson, buildSteps: buildSteps, buildReview: buildReview, prompts: LP };
})();
