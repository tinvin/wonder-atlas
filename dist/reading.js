/* Learn to Read: hub and lesson UI. Separate from the encyclopedia UI; needs reading-data.js.
   Plain ES2017 for Safari 15. Audio is whole-word speech only (never isolated phoneme TTS, which
   is unaudited); when speech is unavailable the text and pictures still carry every task.
   Progress is a versioned object in localStorage; storage errors fall back to memory. */
(function () {
  'use strict';
  var core = window.ReadingCore;
  var host = document.getElementById('learn-to-read');
  if (!core || !host) return;

  var progress, storageOk = true;
  function load() {
    var raw = null;
    try { raw = localStorage.getItem(core.STORAGE_KEY); } catch (e) { storageOk = false; }
    progress = core.migrate(raw);
  }
  function save() {
    try { localStorage.setItem(core.STORAGE_KEY, JSON.stringify(progress)); storageOk = true; }
    catch (e) { storageOk = false; }
  }
  load();

  var reduceMotion = window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches;
  var view = 'hub';
  var state = {};
  var el = function (id) { return document.getElementById(id); };
  var escape = function (v) {
    return String(v == null ? '' : v).replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  };

  // Whole-word narration. Never starts while story or quiz audio plays.
  function speak(text) {
    var synth = window.speechSynthesis;
    if (!synth || typeof SpeechSynthesisUtterance === 'undefined') return false;
    var other = document.getElementById('narrator');
    if (other && !other.paused) return false;
    try {
      synth.cancel();
      var u = new SpeechSynthesisUtterance(text);
      u.lang = 'en-US';
      u.rate = 0.8;
      synth.speak(u);
      return true;
    } catch (e) { return false; }
  }
  function stopSpeech() { try { window.speechSynthesis && window.speechSynthesis.cancel(); } catch (e) {} }

  function lesson() { return core.lessons[progress.current]; }
  function steps() { return core.stepsFor(progress.current); }
  function stepName() { return steps()[Math.min(progress.step, steps().length - 1)]; }
  function setActive(on) { host.classList.toggle('reading-active', on); }

  function go(step, item) {
    progress.step = step; progress.item = item || 0;
    state = {};
    save(); renderLesson();
  }
  function next() { go(Math.min(progress.step + 1, steps().length - 1), 0); }
  function log(kind, detail) { core.record(progress, kind, detail); save(); }

  // ---- hub ----
  function droid() {
    var parts = core.lessons.map(function (l, i) {
      var on = progress.completed[l.id] ? ' reading-part-on' : '';
      return '<li class="reading-part' + on + '"><span aria-hidden="true">' + ['📡', '👁️'][i] + '</span> ' + escape(l.droidPart) +
        (on ? ' <b>(repaired)</b>' : ' <i>(waiting)</i>') + '</li>';
    }).join('');
    return '<div class="reading-droid" aria-label="Your droid"><span class="reading-bot" aria-hidden="true">🤖</span><ul>' + parts + '</ul></div>';
  }
  function nextLessonIndex() {
    for (var i = 0; i < core.lessons.length; i++) if (!progress.completed[core.lessons[i].id]) return i;
    return -1;
  }
  function renderHub() {
    view = 'hub'; setActive(false); stopSpeech();
    var idx = nextLessonIndex();
    var started = progress.step > 0 && idx === progress.current;
    var label = idx < 0 ? 'Read Again' : started ? 'Continue Reading Mission' : 'Start Reading Mission';
    var sum = core.summary(progress);
    host.innerHTML =
      '<div class="reading-head"><p class="reading-h reading-h2" id="reading-title" tabindex="-1" role="heading" aria-level="2">Learn to Read</p></div>' +
      '<p class="reading-lead">Fix the droid by reading. Each short mission teaches a new sound, then you blend, spell and read.</p>' +
      '<button class="btn primary reading-go" id="reading-continue">📖 ' + label + '</button>' +
      droid() +
      '<p class="reading-h reading-h3" role="heading" aria-level="3">Missions</p><ol class="reading-lessons">' + core.lessons.map(function (l, i) {
        var done = progress.completed[l.id];
        return '<li><button class="btn reading-lesson" data-lesson="' + i + '">' + escape(l.title) + (done ? ' ✓' : '') + '</button></li>';
      }).join('') + '</ol>' +
      '<details class="reading-parent"><summary>Grown-ups</summary>' +
      '<p>Progress is kept only on this device. Unassisted correct answers so far: ' + sum.unassistedCorrect +
      '; hints used: ' + sum.hints + '. Multiple-choice answers show recognition, not independent oral reading, so check unfamiliar words aloud with your child.</p>' +
      (storageOk ? '' : '<p role="alert">This browser is not saving progress, so it will be lost when you leave.</p>') +
      '<button class="btn" id="reading-reset">Reset reading progress</button></details>';
    el('reading-continue').addEventListener('click', function () {
      var i = idx < 0 ? 0 : idx;
      if (progress.current !== i) { progress.current = i; progress.step = 0; progress.item = 0; }
      if (idx < 0) { progress.step = 0; progress.item = 0; }
      save(); renderLesson();
    });
    Array.prototype.forEach.call(host.querySelectorAll('[data-lesson]'), function (b) {
      b.addEventListener('click', function () {
        var i = +b.getAttribute('data-lesson');
        if (i > 0 && !progress.completed[core.lessons[i - 1].id] && i !== progress.current) { speak('Finish the earlier mission first.'); return; }
        if (progress.current !== i) { progress.current = i; progress.step = 0; progress.item = 0; }
        save(); renderLesson();
      });
    });
    el('reading-reset').addEventListener('click', function () {
      if (!window.confirm('Reset all reading progress on this device?')) return;
      progress = core.freshProgress(); save(); renderHub();
    });
  }

  // ---- lesson frame ----
  function frame(inner, opts) {
    opts = opts || {};
    var names = { review: 'Review', teach: 'New sound', blend: 'Blend', spell: 'Spell', read: 'Read', transfer: 'Try new words', done: 'Done' };
    var list = steps();
    host.innerHTML =
      '<div class="reading-head"><button class="btn icon-button" id="reading-back" aria-label="Leave mission, progress is saved" title="Leave mission">‹</button>' +
      '<p class="reading-h reading-h2" id="reading-title" tabindex="-1" role="heading" aria-level="2">' + escape(lesson().title) + '</p>' +
      '<button class="btn icon-button" id="reading-hear" aria-label="Hear this again" title="Hear again">🔊</button></div>' +
      '<ol class="reading-steps" aria-label="Mission steps">' + list.map(function (n, i) {
        return '<li' + (i === progress.step ? ' aria-current="step"' : '') + (i < progress.step ? ' class="reading-step-done"' : '') + '>' + names[n] + '</li>';
      }).join('') + '</ol>' +
      '<div class="reading-stage" id="reading-stage">' + inner + '</div>' +
      '<p class="reading-feedback" id="reading-feedback" role="status" aria-live="polite"></p>' +
      '<div class="reading-actions">' + (opts.skip ? '<button class="btn" id="reading-skip">Skip for now ›</button>' : '') + '</div>' +
      '<p class="item-provenance">' + escape(itemUpdateLabel(lesson())) + '</p>';
    el('reading-back').addEventListener('click', renderHub);
    el('reading-hear').addEventListener('click', function () { if (state.say) speak(state.say); });
    if (opts.skip) el('reading-skip').addEventListener('click', function () { log('skip', stepName()); next(); });
    if (state.say) speak(state.say);
    var title = el('reading-title');
    if (title) title.focus({ preventScroll: true });
  }
  function feedback(text) { var f = el('reading-feedback'); if (f) f.textContent = text; }
  function nextButton(label, handler) {
    var a = host.querySelector('.reading-actions');
    var b = document.createElement('button');
    b.className = 'btn primary reading-next'; b.textContent = label || 'Next ›'; b.id = 'reading-next';
    b.addEventListener('click', handler || next);
    a.appendChild(b); b.focus({ preventScroll: true });
  }

  function renderLesson() {
    view = 'lesson'; setActive(true);
    var name = stepName();
    ({ review: stepReview, teach: stepTeach, blend: stepBlend, spell: stepSpell, read: stepRead, transfer: stepTransfer, done: stepDone })[name]();
  }

  // Multiple-choice word buttons. Correct answers log unassisted evidence only if no hint was used on the item.
  function wordChoices(target, onDone, key) {
    var opts = core.choices(target, progress.current, target.length * 7 + key);
    return {
      html: '<div class="reading-choices" role="group" aria-label="Choose the word">' + opts.map(function (w) {
        return '<button class="reading-card" data-word="' + escape(w) + '" lang="en">' + escape(w) + '</button>';
      }).join('') + '</div>',
      bind: function () {
        Array.prototype.forEach.call(host.querySelectorAll('.reading-card'), function (b) {
          b.addEventListener('click', function () {
            var w = b.getAttribute('data-word');
            if (w === target) {
              b.classList.add('reading-right');
              log('correct', { word: target, assisted: !!state.hinted });
              feedback('Yes! ' + target + '.');
              speak(target);
              Array.prototype.forEach.call(host.querySelectorAll('.reading-card'), function (x) { x.disabled = true; });
              setTimeout(onDone, reduceMotion ? 400 : 900);
            } else {
              b.classList.add('reading-wrong'); b.setAttribute('aria-disabled', 'true');
              log('miss', { target: target, chose: w });
              feedback('Not quite. Look at each letter, then try another word.');
            }
          });
        });
      }
    };
  }

  function stepReview() {
    var prior = core.lessons.slice(0, progress.current).reduce(function (a, l) { return a.concat(l.blend); }, []);
    var i = progress.item;
    if (i >= prior.length || i >= 3) return next();
    var target = prior[i];
    state.say = 'Find the word ' + target;
    var c = wordChoices(target, function () { progress.item = i + 1; save(); renderLesson(); }, i);
    frame('<p class="reading-h reading-h3" role="heading" aria-level="3">Remember this word?</p><p>Listen, then tap the word you hear.</p>' + c.html, { skip: true });
    c.bind();
  }

  function stepTeach() {
    var letters = lesson().newLetters, i = progress.item;
    if (i >= letters.length) return next();
    var n = letters[i];
    state.say = n.letter + ' as in ' + n.keyWord;
    frame('<p class="reading-h reading-h3" role="heading" aria-level="3">New sound</p><div class="reading-teach"><span class="reading-letter" lang="en" aria-label="letter ' + n.letter + '">' + n.letter + '</span>' +
      '<span class="reading-key" aria-hidden="true">' + n.emoji + '</span><p><b>' + escape(n.keyWord) + '</b> (narrated word, not for reading yet)</p>' +
      '<p>' + escape(n.tip) + '</p></div>', {});
    var a = host.querySelector('.reading-actions');
    var b = document.createElement('button');
    b.className = 'btn primary reading-next'; b.textContent = i + 1 < letters.length ? 'Next sound ›' : 'Let’s blend ›';
    b.addEventListener('click', function () { if (i + 1 < letters.length) go(progress.step, i + 1); else next(); });
    a.appendChild(b);
  }

  // Blend: tap each letter left to right to light it, then the word joins together.
  function stepBlend() {
    var list = lesson().blend, i = progress.item;
    if (i >= list.length) return next();
    var word = list[i];
    state.say = word;
    state.lit = 0;
    frame('<p class="reading-h reading-h3" role="heading" aria-level="3">Tap each letter, then slide them together</p><div class="reading-tiles" id="reading-tiles" lang="en">' +
      word.split('').map(function (c, k) { return '<button class="reading-tile" data-k="' + k + '">' + c + '</button>'; }).join('') + '</div>' +
      '<div class="reading-actions-inline"><button class="btn" id="reading-hint">💡 Hear it first</button></div>', { skip: true });
    var tiles = host.querySelectorAll('.reading-tile');
    Array.prototype.forEach.call(tiles, function (t) {
      t.addEventListener('click', function () {
        var k = +t.getAttribute('data-k');
        if (k !== state.lit) { feedback('Start at the first letter and go left to right.'); return; }
        t.classList.add('reading-lit'); state.lit++;
        if (state.lit === word.length) {
          el('reading-tiles').classList.add('reading-joined');
          log(state.hinted ? 'hint-blend' : 'correct', { word: word, kind: 'blend', assisted: !!state.hinted });
          feedback('You read ' + word + '!');
          speak(word);
          el('reading-hint').hidden = true;
          nextButton(i + 1 < list.length ? 'Next word ›' : 'On to spelling ›',
            function () { if (i + 1 < list.length) go(progress.step, i + 1); else next(); });
        }
      });
    });
    el('reading-hint').addEventListener('click', function () { state.hinted = true; log('hint', { word: word, kind: 'hear-first' }); speak(word); feedback('Now tap the letters and blend it yourself.'); });
  }

  // Spell: hear a word, fill sound boxes (one per sound) from a letter tray.
  function stepSpell() {
    var list = lesson().spell, i = progress.item;
    if (i >= list.length) return next();
    var target = list[i], word = target.word;
    var taught = core.lettersThrough(progress.current);
    var tray = word.split('').filter(function (c, k, a) { return a.indexOf(c) === k; });
    taught.forEach(function (c) { if (tray.length < word.length + 3 && tray.indexOf(c) < 0) tray.push(c); });
    tray.sort();
    state.say = 'Spell the word ' + word;
    state.filled = [];
    frame('<p class="reading-h reading-h3" role="heading" aria-level="3">Spell it</p><p class="reading-picture" aria-hidden="true">' + target.emoji + '</p>' +
      '<div class="reading-boxes" id="reading-boxes" aria-label="Sound boxes, one for each sound">' + core.soundBoxes(word).map(function () { return '<span class="reading-box"></span>'; }).join('') + '</div>' +
      '<div class="reading-tray" role="group" aria-label="Letters">' + tray.map(function (c) { return '<button class="reading-tile" data-letter="' + c + '" lang="en">' + c + '</button>'; }).join('') + '</div>' +
      '<div class="reading-actions-inline"><button class="btn" id="reading-undo">⌫ Back</button><button class="btn" id="reading-hint">💡 Show next letter</button></div>', { skip: true });
    var boxes = host.querySelectorAll('.reading-box');
    function draw() { Array.prototype.forEach.call(boxes, function (b, k) { b.textContent = state.filled[k] || ''; }); }
    function check() {
      if (state.filled.length < word.length) return;
      if (state.filled.join('') === word) {
        log(state.hinted ? 'hint-spell' : 'correct', { word: word, kind: 'spell', assisted: !!state.hinted });
        feedback('You spelled ' + word + '!'); speak(word);
        Array.prototype.forEach.call(host.querySelectorAll('.reading-tile'), function (t) { t.disabled = true; });
        nextButton(i + 1 < list.length ? 'Next word ›' : 'On to reading ›',
          function () { if (i + 1 < list.length) go(progress.step, i + 1); else next(); });
      } else {
        log('miss', { target: word, built: state.filled.join('') });
        feedback('Almost. Listen to the word again and check each sound.');
        speak(word); state.filled = []; draw();
      }
    }
    Array.prototype.forEach.call(host.querySelectorAll('[data-letter]'), function (t) {
      t.addEventListener('click', function () {
        if (state.filled.length >= word.length) return;
        state.filled.push(t.getAttribute('data-letter')); draw(); check();
      });
    });
    el('reading-undo').addEventListener('click', function () { state.filled.pop(); draw(); });
    el('reading-hint').addEventListener('click', function () {
      state.hinted = true; log('hint', { word: word, kind: 'next-letter' });
      state.filled = word.split('').slice(0, Math.min(state.filled.length + 1, word.length)); draw();
    });
  }

  function stepRead() {
    var r = lesson().reader, i = progress.item;
    if (i > r.pages.length) return next();
    if (i < r.pages.length) {
      state.say = r.pages[i];
      frame('<p class="reading-h reading-h3" role="heading" aria-level="3">' + escape(r.title) + ' <small>(page ' + (i + 1) + ' of ' + r.pages.length + ')</small></p>' +
        '<p class="reading-page" lang="en">' + escape(r.pages[i]) + '</p>' +
        '<div class="reading-actions-inline"><button class="btn" id="reading-hint">💡 Hear this page</button></div>', { skip: true });
      el('reading-hint').addEventListener('click', function () { log('hint', { page: i, kind: 'hear-page' }); speak(r.pages[i]); });
      nextButton(i + 1 < r.pages.length ? 'Next page ›' : 'Question ›', function () { go(progress.step, i + 1); });
    } else {
      var q = r.question;
      state.say = q.prompt;
      frame('<p class="reading-h reading-h3" role="heading" aria-level="3">' + escape(q.prompt) + '</p><div class="reading-choices">' + q.options.map(function (o) {
        return '<button class="reading-card" data-word="' + escape(o) + '" lang="en">' + escape(o) + '</button>';
      }).join('') + '</div>', { skip: true });
      Array.prototype.forEach.call(host.querySelectorAll('.reading-card'), function (b) {
        b.addEventListener('click', function () {
          if (b.getAttribute('data-word') === q.answer) {
            b.classList.add('reading-right'); log('correct', { kind: 'comprehension' }); feedback('Yes, ' + q.answer + '!');
            setTimeout(next, reduceMotion ? 400 : 900);
          } else { b.classList.add('reading-wrong'); log('miss', { kind: 'comprehension' }); feedback('Look back at the story and try again.'); }
        });
      });
    }
  }

  // Transfer: held-out words not used in blend/spell. Evidence is receptive only (hear, then choose).
  function stepTransfer() {
    var list = lesson().transfer, i = progress.item;
    if (i >= list.length) return next();
    var target = list[i];
    state.say = 'Find the word ' + target;
    var c = wordChoices(target, function () { go(progress.step, i + 1); }, i + 11);
    frame('<p class="reading-h reading-h3" role="heading" aria-level="3">New word</p><p>You have not practised this one. Sound it out.</p>' + c.html, { skip: true });
    c.bind();
  }

  function stepDone() {
    if (!progress.completed[lesson().id]) { progress.completed[lesson().id] = Date.now(); core.record(progress, 'lesson', lesson().id); save(); }
    state.say = 'Mission complete. You repaired the ' + lesson().droidPart;
    frame('<p class="reading-h reading-h3" role="heading" aria-level="3">Mission complete! 🎉</p><p>You repaired the droid’s <b>' + escape(lesson().droidPart) + '</b>.</p>' + droid(), {});
    var a = host.querySelector('.reading-actions');
    var hub = document.createElement('button'); hub.className = 'btn'; hub.textContent = 'Back to missions';
    hub.addEventListener('click', function () { progress.step = 0; progress.item = 0; var n = nextLessonIndex(); if (n >= 0) progress.current = n; save(); renderHub(); });
    a.appendChild(hub);
  }

  // Called by the atlas router on every route change.
  function route(open) {
    host.hidden = !open;
    if (!open) { stopSpeech(); setActive(false); return; }
    if (view === 'lesson') renderLesson(); else renderHub();
    window.scrollTo(0, 0);
    var t = el('reading-title'); if (t) t.focus({ preventScroll: true });
  }
  window.WonderReading = { route: route, progress: function () { return progress; } };
})();
