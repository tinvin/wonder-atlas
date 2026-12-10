/* Learn to Read app shell: storage, audio, routing, hub and the plugin registry.
   Feature files (reading-lesson.js, reading-books.js, reading-adventures.js, reading-parent.js, …) call
   ReadingApp.register({...}) and render into the container they are given. Plain ES2019 for Safari 15.

   Routes: #learn-to-read                hub
           #learn-to-read/<plugin>[/<param>]   a plugin view (back button returns to the hub)
   Audio:  recorded clips only, never the device voice. Instructions are feature clips ('reading-<id>', recorded by the
           publisher from FeatureVoice.LINES); whole words and sentences are reading clips from dist/audio/reading/
           (data.audio). Isolated phoneme sounds play only from recordings approved in audition (audio.sound), and are
           not offered otherwise. A missing clip is a release error, reported in the console. */
(function () {
  'use strict';
  var data = window.ReadingData, E = window.ReadingEngine;
  var host = document.getElementById('learn-to-read');
  if (!host) return;
  // Children who cannot read yet: headings here are not read aloud on hover (heading-audio.js).
  host.setAttribute('data-heading-audio', 'off');
  // Lesson data (reading-data.js) is published separately from this code. Without it the page still opens.
  if (!data || !E || !data.lessons || !data.curriculum) {
    window.WonderReading = {
      route: function (open) {
        host.hidden = !open;
        var voice = window.FeatureVoice;
        if (!open) { if (voice && voice.playing() === 'reading-on-the-way') voice.stop(); return; }
        host.innerHTML = '<div class="reading-head"><p class="reading-h reading-h2" id="reading-title" tabindex="-1" role="heading" aria-level="2">Learn to Read</p>' +
          '<button type="button" class="btn icon-button" id="reading-hub-listen" aria-label="Listen" title="Listen"><span aria-hidden="true">🔊</span></button></div>' +
          '<p class="reading-where" role="status">Reading missions are on the way. Check back soon!</p>';
        if (voice) {
          host.querySelector('#reading-hub-listen').addEventListener('click', function () { voice.play('reading-on-the-way'); });
          voice.play('reading-on-the-way');
        }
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
    if (speaking) { var s = speaking; speaking = null; s(); }
  }
  function textId(text) { return 's:' + E.hash(String(text).trim()).toString(36); }
  function audioFor(id) { return data.audio && data.audio[id]; }
  // An instruction ('p:<id>') plays its feature clip ('reading-<id>'), else a prompt clip in the reading data.
  function fileFor(id) {
    var voice = window.FeatureVoice;
    if (id.indexOf('p:') === 0 && voice) { var file = voice.fileFor('reading-' + id.slice(2)); if (file) return file; }
    return audioFor(id);
  }
  function missing(id) { if (window.console) console.error('Wonder Atlas: no recorded narration for ' + id); }

  // ---------- voice trouble ----------
  // The child cannot read, so silent narration looks like a broken app. When a clip cannot load (offline, a
  // failed download, a stall) or the browser blocks sound until a tap, a picture banner says so with one
  // big button: retry, or tap to hear. It sits outside the host so re-renders keep it.
  var bar = document.createElement('div'), troubleKind = '', lastId = null;
  bar.className = 'reading-voicebar'; bar.hidden = true; bar.setAttribute('role', 'alert');
  document.body.appendChild(bar);
  function showTrouble(kind) {
    if (host.hidden || troubleKind === kind) return;
    troubleKind = kind;
    var tap = kind === 'tap';
    bar.className = 'reading-voicebar is-' + kind;
    bar.innerHTML = '<span class="reading-voicebar-icon" aria-hidden="true">' + (tap ? '👆🔊' : '📶🔇') + '</span>' +
      '<span class="reading-voicebar-text">' + (tap ? 'Tap to hear the voice.' : 'The voice cannot load. Check the internet, then tap to try again.') + '</span>' +
      '<button type="button" class="btn primary reading-voicebar-go" aria-label="' + (tap ? 'Tap to hear' : 'Try again') + '"><span aria-hidden="true">' + (tap ? '🔊' : '🔄') + '</span></button>';
    bar.hidden = false;
    bar.querySelector('.reading-voicebar-go').addEventListener('click', function () {
      hideTrouble();
      if (lastId) play(lastId);
    });
  }
  function hideTrouble() { troubleKind = ''; bar.hidden = true; bar.innerHTML = ''; }
  window.addEventListener('offline', function () { showTrouble('offline'); });
  window.addEventListener('online', function () { if (troubleKind === 'offline' || troubleKind === 'net') { hideTrouble(); if (lastId) play(lastId); } });
  clip.addEventListener('playing', function () { if (troubleKind) hideTrouble(); host.classList.add('reading-talking'); });
  ['pause', 'ended', 'error'].forEach(function (ev) { clip.addEventListener(ev, function () { host.classList.remove('reading-talking'); }); });

  // Plays a clip id ('w:cat', 's:…', 'p:prompt-id'). Resolves true when it played to the end.
  function play(id, opts) {
    opts = opts || {};
    if (narratorBusy()) return Promise.resolve(false);
    stop();
    lastId = id;
    return new Promise(function (resolve) {
      var stall = null;
      var done = function (ok) { clearTimeout(stall); if (speaking === finish) speaking = null; resolve(ok); };
      var finish = function () { done(false); };
      speaking = finish;
      var file = fileFor(id);
      if (!file) { missing(id); done(false); return; }
      if (navigator.onLine === false) showTrouble('offline');
      clip.onended = function () { done(true); };
      clip.onerror = function () {
        if (window.console) console.error('Wonder Atlas: narration ' + id + ' did not play');
        showTrouble(navigator.onLine === false ? 'offline' : 'net');
        done(false);
      };
      clip.onplaying = function () { clearTimeout(stall); };
      // A clip that has not started after 9 seconds is stuck on a slow or broken connection.
      stall = setTimeout(function () { if (speaking === finish) { showTrouble('net'); try { clip.pause(); } catch (e) {} done(false); } }, 9000);
      clip.src = file;
      clip.playbackRate = opts.rate || 1;
      var p = clip.play();
      if (p && p.catch) p.catch(function (err) {
        // Sound is blocked until the child taps (autoplay policy); AbortError is a newer clip replacing this one.
        if (err && err.name === 'NotAllowedError') showTrouble('tap');
        done(false);
      });
    });
  }

  // ---------- rewards and sound effects ----------
  // Stars for right answers and a sticker for each finished lesson, kept apart from the evidence record.
  var RKEY = 'wonder-reading-rewards';
  var STICKERS = ['🦁', '🐯', '🦊', '🐼', '🐸', '🐙', '🦄', '🐳', '🦋', '🐢', '🦖', '🐝', '🦉', '🐬', '🦒', '🐞', '🌈', '🚀', '🎈', '🏰', '🚂', '🌻', '🍦', '🎸', '⚽'];
  var rewards = { stars: 0, stickers: {} };
  try { var rw = JSON.parse(localStorage.getItem(RKEY) || 'null'); if (rw && typeof rw.stars === 'number') rewards = { stars: rw.stars, stickers: rw.stickers || {} }; } catch (e) {}
  function saveRewards() { try { localStorage.setItem(RKEY, JSON.stringify(rewards)); } catch (e) {} }
  var ac = null;
  function tones(notes, gap, len, type) {
    try {
      var AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return;
      ac = ac || new AC();
      if (ac.state === 'suspended') ac.resume();
      var t = ac.currentTime + 0.02;
      notes.forEach(function (f, i) {
        var o = ac.createOscillator(), g = ac.createGain();
        o.type = type || 'triangle'; o.frequency.value = f;
        g.gain.setValueAtTime(0.0001, t + i * gap);
        g.gain.exponentialRampToValueAtTime(0.18, t + i * gap + 0.02);
        g.gain.exponentialRampToValueAtTime(0.0001, t + i * gap + len);
        o.connect(g); g.connect(ac.destination);
        o.start(t + i * gap); o.stop(t + i * gap + len + 0.05);
      });
    } catch (e) {}
  }
  function paintStars(bump) {
    $$('.reading-stars-n').forEach(function (el) { el.textContent = rewards.stars; });
    if (bump) $$('.reading-stars').forEach(function (el) { el.classList.remove('is-bump'); void el.offsetWidth; el.classList.add('is-bump'); });
  }
  var fx = {
    // A right answer: chime, a burst of stars from the element, one more star in the counter.
    win: function (el, big) {
      tones(big ? [523, 659, 784, 1047, 1319] : [659, 784, 1047], big ? 0.09 : 0.08, 0.32);
      rewards.stars++; saveRewards();
      if (el && !reduceMotion) {
        var r = el.getBoundingClientRect(), box = document.createElement('div');
        box.className = 'reading-burst'; box.setAttribute('aria-hidden', 'true');
        box.style.left = (r.left + r.width / 2) + 'px'; box.style.top = (r.top + r.height / 2) + 'px';
        var bits = big ? ['⭐', '🌟', '✨', '🎉', '⭐', '💫', '🌟', '✨', '⭐', '🎊'] : ['⭐', '✨', '🌟', '✨', '⭐', '💫'];
        box.innerHTML = bits.map(function (b, i) {
          var a = (i / bits.length) * Math.PI * 2, d = (big ? 150 : 95) + (i % 3) * 22;
          return '<span style="--x:' + Math.round(Math.cos(a) * d) + 'px;--y:' + Math.round(Math.sin(a) * d) + 'px;animation-delay:' + (i * 25) + 'ms">' + b + '</span>';
        }).join('');
        document.body.appendChild(box);
        setTimeout(function () { box.remove(); }, 1300);
      }
      setTimeout(function () { paintStars(true); }, reduceMotion ? 0 : 450);
    },
    fanfare: function () { tones([523, 659, 784, 659, 784, 1047], 0.13, 0.4, 'square'); },
    oops: function () { tones([392, 330], 0.12, 0.22, 'sine'); }
  };
  var rewardApi = {
    get stars() { return rewards.stars; },
    sticker: function (n) { return STICKERS[(n - 1) % STICKERS.length]; },
    earn: function (n) { rewards.stickers[n] = 1; saveRewards(); return STICKERS[(n - 1) % STICKERS.length]; },
    has: function (n) { return !!rewards.stickers[n]; }
  };
  function starsHTML() { return '<span class="reading-stars" aria-label="' + rewards.stars + ' stars"><span aria-hidden="true">⭐</span> <span class="reading-stars-n" aria-hidden="true">' + rewards.stars + '</span></span>'; }
  var audio = {
    word: function (w) { w = String(w).toLowerCase(); return play('w:' + w); },
    text: function (t, opts) { return play(textId(t), opts); },
    prompt: function (id) { return play('p:' + id); },
    has: function (id) { return !!fileFor(id); },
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
        return pr.then(function (ok) { return ok === false ? false : play('ph:' + ph, {}); });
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
    playableLessons: playableLessons, fx: fx, rewards: rewardApi, starsHTML: starsHTML, voiceTrouble: showTrouble,
    get progress() { return progress; },
    reset: function () { progress = E.freshProgress(); save(true); },
    replaceProgress: function (p) { progress = E.migrate(p, cur.lessons.length); save(true); },
    storage: function () { return { ok: storageOk, message: storageMessage }; },
    register: function (p) { plugins.push(p); plugins.sort(function (a, b) { return (a.order || 50) - (b.order || 50); }); if (isOpen()) route(); },
    plugin: function (id) { return plugins.filter(function (p) { return p.id === id; })[0]; },
    go: function (path) { location.hash = '#learn-to-read' + (path ? '/' + path : ''); },
    home: function () { app.go(''); },
    // Renders a plugin page frame with a home button, the title and the star counter; returns the body element.
    // opts.quiet keeps the title for screen readers only: a child who cannot read needs no heading.
    frame: function (title, opts) {
      opts = opts || {};
      host.innerHTML = '<div class="reading-head' + (opts.quiet ? ' is-quiet' : '') + '"><button type="button" class="btn icon-button reading-back" aria-label="' +
        esc(opts.backLabel || 'Back to Learn to Read') + '" title="Back"><span aria-hidden="true">' + (opts.quiet ? '🏠' : '‹') + '</span></button>' +
        '<p class="reading-h reading-h2' + (opts.quiet ? ' reading-sr' : '') + '" id="reading-title" tabindex="-1" role="heading" aria-level="2">' + esc(title) + '</p>' +
        (opts.right || '') + starsHTML() + '</div><div class="reading-body"></div>' +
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

  // The hub for a child who cannot read: one giant play button, a path of stickers (one per finished lesson)
  // leading to the current lesson, and picture tiles for the extras. Everything is spoken; nothing needs reading.
  function renderHub() {
    var ready = playableLessons();
    var next = ready.filter(function (n) { return !progress.completed[lesson(n).id]; })[0];
    var inLesson = progress.lessonState && progress.lessonState.n === progress.current;
    var label = !ready.length ? 'Lessons are on the way' : inLesson ? 'Keep going' : next ? 'Start reading' : 'Play again';
    var tiles = plugins.filter(function (p) { return p.tile && (!p.available || p.available(app)); });
    var now = ready.length ? (progress.completed[lesson(progress.current).id] && next ? next : progress.current) : 0;
    var from = Math.max(1, now - 3), path = [];
    for (var n = from; n <= Math.min(cur.lessons.length, from + 5); n++) {
      var done = progress.completed[lesson(n).id], here = n === now;
      path.push('<li class="rh-stop' + (done ? ' is-done' : here ? ' is-now' : ' is-later') + '"' + (here ? ' aria-current="step"' : '') + '>' +
        '<span aria-hidden="true">' + (done ? rewardApi.sticker(n) : here ? '📖' : '🔒') + '</span>' +
        '<span class="reading-sr">Lesson ' + n + (done ? ', done' : here ? ', next' : '') + '</span></li>');
    }
    host.innerHTML =
      '<div class="reading-head is-quiet"><p class="reading-h reading-h2 reading-sr" id="reading-title" tabindex="-1" role="heading" aria-level="2">Learn to Read</p>' +
      '<button type="button" class="btn icon-button reading-listen" id="reading-hub-listen" aria-label="Listen" title="Listen"><span aria-hidden="true">🔊</span></button>' +
      '<span class="reading-head-gap"></span>' + starsHTML() + '</div>' +
      '<div class="rh">' +
      '<button type="button" class="rh-play" id="reading-continue" aria-label="' + esc(label) + '"' + (ready.length ? '' : ' disabled') + '>' +
      '<span class="rh-play-icon" aria-hidden="true">▶</span></button>' +
      (ready.length ? '<ol class="rh-path" aria-label="Your reading path">' + path.join('') + '</ol>' : '') +
      '<nav class="rh-more" aria-label="More reading">' + tiles.map(function (p) {
        return '<a class="rh-tile" href="#learn-to-read/' + p.id + '" aria-label="' + esc(p.label) + '"><span class="rh-tile-icon" aria-hidden="true">' + p.icon + '</span><span class="rh-tile-label" aria-hidden="true">' + esc(p.label) + '</span></a>';
      }).join('') + '</nav></div>' +
      (storageMessage || !storageOk ? '<p class="reading-warn" role="alert">' + esc(storageMessage || 'Progress is not being saved on this device.') + '</p>' : '') +
      '<p class="reading-sr" aria-live="polite" id="reading-live"></p>';
    live = $('#reading-live');
    on($('#reading-hub-listen'), 'click', function () { audio.prompt('hub'); });
    audio.prompt('hub');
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
      if (!open) { if (current && current.leave) { try { current.leave(); } catch (e) {} } current = null; stop(); setActive(false); hideTrouble(); return; }
      route();
    },
    app: app
  };
})();
