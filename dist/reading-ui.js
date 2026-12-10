/* Learn to Read app shell: storage, audio, routing, hub and the plugin registry.
   Feature files (reading-lesson.js, reading-books.js, reading-adventures.js, reading-parent.js, …) call
   ReadingApp.register({...}) and render into the container they are given. Plain ES2019 for Safari 15.

   Routes: #learn-to-read                hub
           #learn-to-read/<plugin>[/<param>]   a plugin view (back button returns to the hub)
   Audio:  whole-word and sentence clips from dist/audio/reading/ (data.audio), falling back to browser
           speech for words and sentences only. Isolated phoneme sounds are never synthesised: they play only
           from recordings approved in audition (audio.sound), and are not offered otherwise. */
(function () {
  'use strict';
  var data = window.ReadingData, E = window.ReadingEngine;
  var host = document.getElementById('learn-to-read');
  if (!host) return;
  // Lesson data (reading-data.js) is published separately from this code. Without it the page still opens.
  if (!data || !E || !data.lessons || !data.curriculum) {
    window.WonderReading = {
      route: function (open) {
        host.hidden = !open;
        if (!open) return;
        host.innerHTML = '<div class="reading-head"><p class="reading-h reading-h2" id="reading-title" tabindex="-1" role="heading" aria-level="2">Learn to Read</p></div>' +
          '<p class="reading-where" role="status">Reading missions are on the way. Check back soon!</p>';
        window.scrollTo(0, 0);
      }
    };
    return;
  }
  var cur = E.Curriculum(data);
  var KEY = 'wonder-reading-progress';
  var plugins = [], progress, storageOk = true, storageMessage = '';
  var reduceMotion = !!(window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches);

  // ---------- storage ----------
  function load() {
    var raw = null;
    try { raw = localStorage.getItem(KEY); } catch (e) { storageOk = false; storageMessage = 'This browser is not letting the Atlas save, so reading progress lasts only until the page closes.'; }
    progress = E.migrate(raw, cur.lessons.length);
    if (raw && progress.version === E.VERSION && raw.indexOf('"version":' + E.VERSION) < 0 && raw.indexOf('"version":1') < 0) {
      storageMessage = 'Saved reading progress could not be read, so it was started fresh.';
    }
  }
  var saveTimer = null;
  function save(now) {
    clearTimeout(saveTimer);
    var write = function () {
      try { localStorage.setItem(KEY, JSON.stringify(progress)); storageOk = true; }
      catch (e) {
        storageOk = false;
        // Out of space: keep the evidence summary, drop the oldest raw attempts, and retry once.
        try { progress.attempts = progress.attempts.slice(-150); localStorage.setItem(KEY, JSON.stringify(progress)); storageOk = true; }
        catch (e2) { storageMessage = 'This device is out of storage for reading progress; recent work may not be kept.'; }
      }
    };
    if (now) write(); else saveTimer = setTimeout(write, 150);
  }
  load();
  window.addEventListener('pagehide', function () { save(true); });

  // ---------- audio ----------
  var clip = new Audio(); clip.preload = 'auto';
  var speaking = null;
  function narratorBusy() { var n = document.getElementById('narrator'); return n && !n.paused && !n.ended; }
  function stop() {
    try { clip.pause(); } catch (e) {}
    try { if (window.speechSynthesis) speechSynthesis.cancel(); } catch (e) {}
    if (speaking) { var s = speaking; speaking = null; s(); }
  }
  function textId(text) { return 's:' + E.hash(String(text).trim()).toString(36); }
  function audioFor(id) { return data.audio && data.audio[id]; }
  // Plays a clip id ('w:cat', 's:…', 'p:prompt-id') or speaks the fallback text. Resolves when finished.
  function play(id, fallback, opts) {
    opts = opts || {};
    if (narratorBusy()) return Promise.resolve(false);
    stop();
    return new Promise(function (resolve) {
      var done = function (ok) { if (speaking === finish) speaking = null; resolve(ok); };
      var finish = function () { done(false); };
      speaking = finish;
      var file = audioFor(id);
      if (file) {
        clip.onended = function () { done(true); };
        clip.onerror = function () { speakText(fallback, opts).then(done); };
        clip.src = file;
        clip.playbackRate = opts.rate || 1;
        var p = clip.play();
        if (p && p.catch) p.catch(function () { speakText(fallback, opts).then(done); });
      } else speakText(fallback, opts).then(done);
    });
  }
  function speakText(text, opts) {
    return new Promise(function (resolve) {
      var synth = window.speechSynthesis;
      if (!text || !synth || typeof SpeechSynthesisUtterance === 'undefined') return resolve(false);
      try {
        var u = new SpeechSynthesisUtterance(text);
        u.lang = 'en-US'; u.rate = (opts && opts.rate) || 0.85;
        if (opts && opts.onboundary) u.onboundary = opts.onboundary;
        u.onend = function () { resolve(true); }; u.onerror = function () { resolve(false); };
        synth.speak(u);
        setTimeout(function () { resolve(false); }, 4000 + String(text).length * 120);
      } catch (e) { resolve(false); }
    });
  }
  var audio = {
    word: function (w) { w = String(w).toLowerCase(); return play('w:' + w, w); },
    text: function (t, opts) { return play(textId(t), t, opts); },
    prompt: function (id, text) { return play('p:' + id, text); },
    has: function (id) { return !!audioFor(id); },
    textId: textId, stop: stop,
    reviewed: function (id) { return !!(data.audioReviewed && data.audioReviewed[id]); },
    // Isolated sounds play only from auditioned recordings ('ph:<phone>'); there is no speech fallback, so a
    // sound without an approved clip is simply not offered.
    hasSound: function (phones) {
      return !!(phones && phones.length) && phones.every(function (ph) { return audioFor('ph:' + ph) && audio.reviewed('ph:' + ph); });
    },
    sound: function (phones) {
      if (!audio.hasSound(phones)) return Promise.resolve(false);
      return phones.reduce(function (pr, ph) {
        return pr.then(function (ok) { return ok === false ? false : play('ph:' + ph, '', {}); });
      }, Promise.resolve(true));
    }
  };

  // ---------- helpers ----------
  function esc(v) { return String(v == null ? '' : v).replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;').replace(/>/g, '&gt;'); }
  function $(sel, root) { return (root || host).querySelector(sel); }
  function $$(sel, root) { return Array.prototype.slice.call((root || host).querySelectorAll(sel)); }
  function on(el, type, fn) { el.addEventListener(type, fn); return el; }
  var live;
  function announce(text) { if (live) { live.textContent = ''; setTimeout(function () { live.textContent = text; }, 30); } }
  function setActive(active) { host.classList.toggle('reading-active', !!active); }
  function lesson(n) { return cur.lessons[n - 1]; }
  function lessonContent(n) { var l = lesson(n); return l && data.lessons[l.id]; }
  function record(a) {
    a.lesson = a.lesson || progress.current;
    if (a.skills == null && a.item) a.skills = E.wordSkills(cur, a.item);
    var entry = E.record(progress, a);
    if (!a.correct && !a.assisted && a.chose) E.noteMiss(progress, E.classifyMiss(cur, a.item, a.chose, a.ms), a.item);
    save();
    return entry;
  }
  // Highest lesson whose content exists: the playable range while content is still being written.
  function playableLessons() { return cur.lessons.filter(function (l) { return data.lessons[l.id]; }).map(function (l) { return l.n; }); }

  // ---------- plugins and routing ----------
  var app = {
    data: data, engine: E, cur: cur, audio: audio, esc: esc, $: $, $$: $$, on: on, announce: announce,
    reduceMotion: reduceMotion, setActive: setActive, record: record, save: save, lesson: lesson, lessonContent: lessonContent,
    playableLessons: playableLessons,
    get progress() { return progress; },
    reset: function () { progress = E.freshProgress(); save(true); },
    replaceProgress: function (p) { progress = E.migrate(p, cur.lessons.length); save(true); },
    storage: function () { return { ok: storageOk, message: storageMessage }; },
    register: function (p) { plugins.push(p); plugins.sort(function (a, b) { return (a.order || 50) - (b.order || 50); }); if (isOpen()) route(); },
    plugin: function (id) { return plugins.filter(function (p) { return p.id === id; })[0]; },
    go: function (path) { location.hash = '#learn-to-read' + (path ? '/' + path : ''); },
    home: function () { app.go(''); },
    // Renders a plugin page frame with a back button and a title; returns the body element.
    frame: function (title, opts) {
      opts = opts || {};
      host.innerHTML = '<div class="reading-head"><button type="button" class="btn icon-button reading-back" aria-label="' +
        esc(opts.backLabel || 'Back to Learn to Read') + '" title="Back"><span aria-hidden="true">‹</span></button>' +
        '<p class="reading-h reading-h2" id="reading-title" tabindex="-1" role="heading" aria-level="2">' + esc(title) + '</p>' +
        (opts.right || '') + '</div><div class="reading-body"></div>' +
        '<p class="reading-sr" aria-live="polite" id="reading-live"></p>';
      live = $('#reading-live');
      on($('.reading-back'), 'click', opts.onBack || function () { app.home(); });
      var t = $('#reading-title'); if (t) t.focus({ preventScroll: true });
      return $('.reading-body');
    }
  };
  window.ReadingApp = app;

  function isOpen() { return location.hash === '#learn-to-read' || location.hash.indexOf('#learn-to-read/') === 0; }
  var current = null;
  function route() {
    if (!isOpen()) return;
    var parts = location.hash.slice(1).split('/');
    var id = parts[1], param = parts.slice(2).join('/');
    if (current && current.leave) { try { current.leave(); } catch (e) {} }
    stop(); setActive(false);
    var p = id && app.plugin(id);
    current = p || null;
    if (p) { p.render(param ? decodeURIComponent(param) : '', app); }
    else renderHub();
    window.scrollTo(0, 0);
  }

  function renderHub() {
    var ready = playableLessons();
    var next = ready.filter(function (n) { return !progress.completed[lesson(n).id]; })[0];
    var inLesson = progress.lessonState && progress.lessonState.n === progress.current;
    var label = !ready.length ? 'Missions are on the way' : inLesson ? 'Continue Reading Mission' : next ? 'Start Reading Mission' : 'Practise Again';
    var tiles = plugins.filter(function (p) { return p.tile && (!p.available || p.available(app)); });
    host.innerHTML =
      '<div class="reading-head"><p class="reading-h reading-h2" id="reading-title" tabindex="-1" role="heading" aria-level="2">Learn to Read</p>' +
      '<button type="button" class="btn icon-button" id="reading-hub-listen" aria-label="Listen" title="Listen"><span aria-hidden="true">🔊</span></button></div>' +
      '<div class="reading-hero"><button type="button" class="btn primary reading-go" id="reading-continue"' + (ready.length ? '' : ' disabled') + '>' +
      '<span aria-hidden="true">📖</span> ' + label + '</button>' +
      '<p class="reading-where">' + (ready.length ? 'Mission ' + progress.current + ': ' + esc(lesson(progress.current).title) : '') + '</p></div>' +
      '<nav class="reading-tiles-nav" aria-label="Reading places">' + tiles.map(function (p) {
        return '<a class="reading-dest" href="#learn-to-read/' + p.id + '"><span class="reading-dest-icon" aria-hidden="true">' + p.icon + '</span><span>' + esc(p.label) + '</span></a>';
      }).join('') + '</nav>' +
      (storageMessage || !storageOk ? '<p class="reading-warn" role="alert">' + esc(storageMessage || 'Progress is not being saved on this device.') + '</p>' : '') +
      '<p class="reading-sr" aria-live="polite" id="reading-live"></p>';
    live = $('#reading-live');
    on($('#reading-hub-listen'), 'click', function () { audio.prompt('hub', 'Learn to read. Tap the big button to start your reading mission.'); });
    on($('#reading-continue'), 'click', function () {
      if (!ready.length) return;
      if (!inLesson && next && progress.current !== next && progress.completed[lesson(progress.current).id]) { progress.current = next; save(); }
      app.go('lesson');
    });
    var t = $('#reading-title'); if (t) t.focus({ preventScroll: true });
  }

  // Called by the atlas router (quiz.js showAtlasView) on every route change.
  window.WonderReading = {
    route: function (open) {
      host.hidden = !open;
      if (!open) { if (current && current.leave) { try { current.leave(); } catch (e) {} } current = null; stop(); setActive(false); return; }
      route();
    },
    app: app
  };
})();
