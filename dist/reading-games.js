/* Learn to Read: reusable game mechanics. window.ReadingGames.<name>(stage, task, ctx) -> Promise<result>.
   Each mechanic renders into `stage`, narrates its instruction (replayable), records evidence through ctx.record and
   resolves {correct, skipped, item}. On a miss it models the right answer and resolves; the lesson runner then moves on
   to a different item and queues the missed one for later. No timers, lives or buzzers; Skip is always available.
   Audio: whole-word, sentence and prompt clips only (app.audio). Independent reading never narrates the answer first.
   ctx: {app, n, record(attempt), pool, tray(), novel?}. Plain ES2019 for Safari 15. */
(function () {
  'use strict';
  function A() { return window.ReadingApp; }
  function E() { return window.ReadingEngine; }

  // Spoken instructions: feature clips 'reading-<id>' (dist/feature-voice.js), recorded by the publisher.
  var P = window.FeatureVoice ? window.FeatureVoice.group('reading-') : {};

  function esc(v) { return A().esc(v); }
  function say(id) { return A().audio.prompt(id); }
  var talkSeq = 0, lastTalk = Promise.resolve();
  // Speaks a list of ['p', id] | ['w', word] | ['t', text] steps in order; a newer call cancels the rest.
  function talk(list) {
    var me = ++talkSeq, a = A().audio;
    return (lastTalk = (list || []).reduce(function (pr, s) {
      return pr.then(function () {
        if (me !== talkSeq) return;
        return s[0] === 'p' ? say(s[1]) : s[0] === 'w' ? a.word(s[1]) : a.text(s[1]);
      });
    }, Promise.resolve()));
  }
  function hush() { talkSeq++; A().audio.stop(); }

  // ---------- word helpers ----------
  function letterTokens(word) {
    return String(word).toLowerCase().split('').map(function (ch) { return { g: ch, phones: [ch], key: ch + ':' + ch, suffix: false, silent: false, split: false }; });
  }
  function tokensOf(word, tokens) {
    if (tokens) return E().parseTokens(tokens);
    var e = A().cur.entries(String(word).toLowerCase())[0];
    return e || letterTokens(word);
  }
  function gText(g) { return String(g).replace(/^\+/, '').replace(/^([aeiou])_e$/, '$1‑e'); }
  // Units in reading order: one per grapheme (multi-letter graphemes stay one unit); a split digraph has two linked units.
  function unitsOf(word, toks) {
    var w = String(word), spans = E().letterSpans(w, toks), out = [];
    spans.forEach(function (sp, ti) {
      sp.ranges.forEach(function (r, k) { out.push({ text: w.slice(r[0], r[1]), t: ti, start: r[0], linked: sp.ranges.length > 1, part: k }); });
    });
    out.sort(function (a, b) { return a.start - b.start; });
    return out;
  }
  // Word as spans with graphemes; hi(tokenIndex) -> true to highlight.
  function wordHTML(word, toks, hi, cls) {
    return '<span class="reading-word rl-wordline ' + (cls || '') + '">' + unitsOf(word, toks).map(function (u) {
      return '<span class="reading-g' + (hi && hi(u.t, toks[u.t]) ? ' is-hi' : '') + (u.linked ? ' rl-linked' : '') + '" data-t="' + u.t + '">' + esc(u.text) + '</span>';
    }).join('') + '</span>';
  }
  function skillsFor(toks) {
    var cur = A().cur, ids = [];
    toks.forEach(function (t) { var s = cur.skillOf(t.key); if (s && ids.indexOf(s.id) < 0) ids.push(s.id); });
    return ids;
  }
  function textSkills(text) {
    var ids = [];
    E().textWords(text).forEach(function (x) { if (x.word) E().wordSkills(A().cur, x.word).forEach(function (id) { if (ids.indexOf(id) < 0) ids.push(id); }); });
    return ids;
  }
  function seedOf(s) { return E().hash(String(s) + (A().progress.attempts.length)); }
  function shuffle(list, seed) { return E().shuffle(list, seed); }
  function picture(word) { var p = A().data.pictures || {}; return p[String(word).toLowerCase()] || ''; }
  // Picture choices for a word: target + 2 others with different pictures, preferring words one grapheme apart.
  function pictureChoices(word, ctx) {
    var mine = picture(word);
    if (!mine) return null;
    var pics = A().data.pictures || {}, used = {}, out = [{ word: word, pic: mine }];
    used[mine] = 1;
    var near = E().distractors(A().cur, word, 999, 6, Object.keys(pics));
    var rest = shuffle(Object.keys(pics), E().hash(word));
    near.concat(rest).forEach(function (w) {
      if (out.length >= 3 || w === word || used[pics[w]] || (ctx.heldOut && ctx.heldOut[w])) return;
      used[pics[w]] = 1; out.push({ word: w, pic: pics[w] });
    });
    return out.length >= 3 ? shuffle(out, seedOf(word)) : null;
  }
  // Similar written words for receptive choice.
  function similarWords(word, ctx, count) {
    var cur = A().cur, n = ctx.n || 1, pool = (ctx.pool || []).filter(function (w) { return w !== word && !(ctx.heldOut && ctx.heldOut[w]); });
    var out = E().distractors(cur, word, n, count, pool);
    if (out.length < count) {
      var w0 = word.charAt(0);
      var near = pool.filter(function (w) { return out.indexOf(w) < 0 && Math.abs(w.length - word.length) <= 1; })
        .sort(function (a, b) { return (b.charAt(0) === w0) - (a.charAt(0) === w0); });
      out = out.concat(near.slice(0, count - out.length));
    }
    return out.slice(0, count);
  }
  function trayGraphemes(ctx) {
    if (ctx.tray) return ctx.tray();
    var seen = {}, out = [];
    A().cur.taughtKeys(ctx.n || 1).forEach(function (k) {
      var g = k.slice(0, k.lastIndexOf(':')), ph = k.slice(k.lastIndexOf(':') + 1);
      if (!ph || g.charAt(0) === '+' || seen[g]) return;
      seen[g] = 1; out.push(g);
    });
    return out;
  }
  function extraGraphemes(ctx, avoid, count, seed) {
    return shuffle(trayGraphemes(ctx).filter(function (g) { return avoid.indexOf(g) < 0; }), seed).slice(0, count);
  }
  // Praise: a different cheer each time (never the same twice running), and a bigger one for a streak.
  var streak = 0, lastPraise = 0, PRAISE = 12;
  function praiseId(item) {
    streak++;
    if (streak === 3 || streak === 5 || streak === 10) return 'streak-' + streak;
    var k = 1 + E().hash(item + Date.now()) % PRAISE;
    if (k === lastPraise) k = k % PRAISE + 1;
    lastPraise = k;
    return 'yes-' + k;
  }

  // ---------- scaffold shared by every mechanic ----------
  function scaffold(stage, ctx, o) {
    // The child cannot read: the title is for screen readers, the big speaker repeats the spoken instruction,
    // and a pointing hand shows what to tap once the instruction has been said.
    stage.innerHTML = '<div class="rl-task rl-' + o.kind + '">' +
      '<div class="rl-ask"><button type="button" class="rl-replay rl-listen" aria-label="Hear the instructions again" title="Hear again">' +
      '<span aria-hidden="true">🔊</span></button><p class="reading-sr rl-q">' + esc(o.title) + '</p></div>' +
      '<div class="rl-main"></div><p class="reading-feedback" role="status" aria-live="polite"></p>' +
      '<div class="reading-actions rl-acts"></div>' +
      '<div class="rl-foot"><button type="button" class="btn icon-button rl-skip" aria-label="Skip this one" title="Skip"><span aria-hidden="true">⏭</span></button></div></div>';
    var root = stage.firstChild, s = {
      root: root, main: root.querySelector('.rl-main'), fb: root.querySelector('.reading-feedback'),
      acts: root.querySelector('.rl-acts'), said: o.say || [], t0: Date.now(), assisted: false, over: false
    };
    s.say = function (list) { s.said = list; return talk(list); };
    s.feedback = function (text) { s.fb.textContent = text || ''; };
    s.ms = function () { return Date.now() - s.t0; };
    s.done = new Promise(function (resolve) {
      s.finish = function (r) { if (s.over) return; s.over = true; clearTimeout(idle); unpoint(); hush(); resolve(r); };
    });
    // Guidance: point at the one thing to tap after the instruction, again (with the instruction) when idle.
    var idle = null, pointed = null, nudges = 0;
    function unpoint() { if (pointed) pointed.classList.remove('rl-point'); pointed = null; }
    function point() {
      if (s.over || !root.isConnected) return;
      unpoint();
      var el = guideTarget(root);
      if (el) { pointed = el; el.classList.add('rl-point'); }
    }
    function arm(ms) {
      clearTimeout(idle);
      idle = setTimeout(function () {
        if (s.over || !root.isConnected) return;
        nudges++;
        talk(s.said).then(function () { point(); arm(15000); });
        if (nudges > 3) clearTimeout(idle);
      }, ms);
    }
    A().on(root, 'pointerdown', function () { unpoint(); arm(12000); });
    A().on(root, 'keydown', function () { unpoint(); arm(12000); });
    s.point = function (delay) { setTimeout(point, delay == null ? 300 : delay); arm(12000); };
    A().on(root.querySelector('.rl-replay'), 'click', function () { talk(s.said).then(function () { point(); }); });
    A().on(root.querySelector('.rl-skip'), 'click', function () {
      if (s.over) return;
      if (o.item) ctx.record({ item: o.item, skills: o.skills, mode: o.mode || 'decoding', correct: false, assisted: true, chose: '(skipped)', test: !!o.test, novel: o.novel });
      s.finish({ skipped: true, correct: null, item: o.item });
    });
    // Show the big round Next arrow and resolve with result when it is pressed. A right answer is celebrated
    // (chime, star burst, a star) and moves on by itself once the praise has been said.
    s.next = function (result, label) {
      s.acts.innerHTML = '';
      var b = button('reading-next rl-next rl-go', '<span aria-hidden="true">➜</span>', label || 'Next');
      s.acts.appendChild(b);
      A().on(b, 'click', function () { s.finish(result); });
      var skip = root.querySelector('.rl-skip'); if (skip) skip.hidden = true;
      try { b.focus({ preventScroll: true }); } catch (e) {}
      if (result && result.correct === true && !result.teach) {
        A().fx.win(root.querySelector('.reading-right') || s.main, streak >= 3);
        root.classList.add('is-won');
        var t0 = Date.now(), said = lastTalk;
        said.then(function () {
          setTimeout(function () { if (!s.over && root.isConnected) s.finish(result); }, Math.max(700, 1600 - (Date.now() - t0)));
        });
      } else {
        if (result && result.correct === false) streak = 0;
        lastTalk.then(function () { s.point(200); });
      }
      return b;
    };
    s.button = function (cls, html, fn, label) { var b = button(cls, html, label); A().on(b, 'click', fn); s.acts.appendChild(b); return b; };
    s.hideSkip = function () { var skip = root.querySelector('.rl-skip'); if (skip) skip.hidden = true; };
    if (o.say) talk(o.say).then(function () { s.point(); }); else s.point(600);
    return s;
  }
  // The element a child should tap next: the Next arrow, else the first untouched choice.
  var GUIDE = ['.rl-ex:not(.is-heard)', '.rl-acts .rl-next', '.rl-unit:not(.is-lit)', '.rl-pic:not([disabled])', '.rl-acts .reading-next:not([disabled])',
    '.rl-sound[aria-pressed=false]', '.rl-opt:not([disabled])', '.rl-tray-g:not([disabled])', '.rl-drum', '.rl-choice:not([disabled])',
    '.rl-bin:not([disabled])', '.rl-obj', '.rl-plus', '.rl-slot', '.rl-tw', '.rl-main button:not([disabled])'];
  function guideTarget(root) {
    for (var i = 0; i < GUIDE.length; i++) {
      var list = root.querySelectorAll(GUIDE[i]);
      for (var k = 0; k < list.length; k++) if (list[k].offsetParent !== null && !list[k].hidden) return list[k];
    }
    return null;
  }
  function button(cls, html, label) {
    var b = document.createElement('button');
    b.type = 'button'; b.className = cls; b.innerHTML = html;
    // Icon-only buttons still need a name for screen readers.
    if (!label && !html.replace(/<span aria-hidden="true">[^<]*<\/span>/g, '').trim()) label = /➜/.test(html) ? 'Next' : /✔/.test(html) ? 'Done' : '';
    if (label) b.setAttribute('aria-label', label);
    return b;
  }
  function focusFirst(el) { var f = el && el.querySelector('button:not([disabled]),[tabindex="0"]'); if (f) try { f.focus({ preventScroll: true }); } catch (e) {} }
  // Light graphemes of a word element one by one (or all at once with reduced motion).
  function lightUp(wordEl, count) {
    var gs = A().$$('.reading-g', wordEl);
    if (A().reduceMotion) { gs.forEach(function (g) { g.classList.add('is-hi'); }); return; }
    for (var t = 0; t < count; t++) (function (t) {
      setTimeout(function () { gs.forEach(function (g) { if (+g.getAttribute('data-t') === t) g.classList.add('is-hi'); }); }, 260 * t);
    })(t);
  }

  // ---------- Sound Explorer: teach a grapheme with its key word, mouth tip and examples ----------
  function explorer(stage, task, ctx) {
    var skill = task.skill;
    var s = scaffold(stage, ctx, { kind: 'explorer', title: 'New sound: ' + gText(skill.grapheme),
      say: [['p', 'explorer-intro'], ['w', skill.keyWord], ['p', 'explorer-examples']] });
    var kw = skill.keyWord, kt = tokensOf(kw);
    var isKey = function (ti, t) { return skill.keys.indexOf(t.key) >= 0; };
    var examples = (task.examples || []).filter(function (w) { return w !== kw; }).slice(0, 4);
    // The isolated sound, only when an auditioned recording exists for it (never synthesised).
    var firstKey = E().parseTokens(skill.keys[0].replace(/:/, '.'))[0];
    var soundPhones = firstKey && A().audio.hasSound(firstKey.phones) ? firstKey.phones : null;
    s.main.innerHTML = '<div class="rl-explorer">' +
      '<div class="rl-grapheme" aria-label="Letters ' + esc(gText(skill.grapheme)) + '">' + esc(gText(skill.grapheme)) + '</div>' +
      '<div class="rl-keyword"><button type="button" class="reading-card rl-key" aria-label="Key word ' + esc(kw) + ', listen">' +
      (picture(kw) ? '<span class="reading-picture" aria-hidden="true">' + picture(kw) + '</span>' : '') +
      wordHTML(kw, kt, isKey) + ' <span class="rl-spk" aria-hidden="true">🔊</span></button></div>' +
      (soundPhones ? '<div class="rl-sound-only"><button type="button" class="btn rl-sound-btn" aria-label="Hear the sound ' + esc(gText(skill.grapheme)) + ' makes on its own">' +
        '<span aria-hidden="true">🔊</span> The sound</button></div>' : '') +
      '<p class="rl-tip"><span aria-hidden="true">👄</span> ' + esc(skill.tip || '') + '</p>' +
      (examples.length ? '<div class="reading-row rl-examples" role="group" aria-label="Example words">' + examples.map(function (w) {
        return '<button type="button" class="reading-card rl-ex" data-w="' + esc(w) + '" aria-label="' + esc(w) + ', listen">' + wordHTML(w, tokensOf(w), isKey) + '</button>';
      }).join('') + '</div>' : '') + '</div>';
    A().on(s.main.querySelector('.rl-key'), 'click', function () { talk([['w', kw]]); });
    if (soundPhones) A().on(s.main.querySelector('.rl-sound-btn'), 'click', function () { hush(); A().audio.sound(soundPhones); });
    A().$$('.rl-ex', s.main).forEach(function (b) { A().on(b, 'click', function () { b.classList.add('is-heard'); talk([['w', b.getAttribute('data-w')]]); }); });
    s.hideSkip();
    s.next({ correct: true, teach: true }, task.doneLabel || 'Got it');
    return s.done;
  }

  // ---------- Sound Slider: connected blending, then a decoding check ----------
  function slider(stage, task, ctx) {
    var word = task.word, toks = tokensOf(word, task.tokens), units = unitsOf(word, toks), N = toks.length;
    var mode = 'decoding', skills = task.tokens ? skillsFor(toks) : null;
    var s = scaffold(stage, ctx, { kind: 'slider', title: task.title || 'Slide and read', item: word, skills: skills, mode: mode, test: task.test, novel: task.novel,
      say: [['p', 'slider']] });
    s.main.innerHTML = '<div class="rl-slider">' +
      '<div class="rl-tiles" role="group" aria-label="Sounds in the word, tap each one left to right">' + units.map(function (u, i) {
        return '<button type="button" class="reading-tile rl-unit' + (u.linked ? ' rl-linked' : '') + '" data-t="' + u.t + '" data-i="' + i + '" aria-label="Sound ' + (u.t + 1) + ' of ' + N + ': ' + esc(u.text) + '">' + esc(u.text) + '</button>';
      }).join('') + '</div>' +
      '<div class="rl-track" role="slider" tabindex="0" aria-label="Blending arrow. Slide along it, or press the right arrow key for each sound" aria-valuemin="0" aria-valuemax="' + N + '" aria-valuenow="0">' +
      '<span class="rl-arrow" aria-hidden="true"></span><span class="rl-thumb" aria-hidden="true">👉</span></div></div>';
    var tilesEl = s.main.querySelector('.rl-tiles'), track = s.main.querySelector('.rl-track'), thumb = s.main.querySelector('.rl-thumb');
    var tiles = A().$$('.rl-unit', s.main), lit = 0, joined = false;
    function tilesOf(t) { return tiles.filter(function (b) { return +b.getAttribute('data-t') === t; }); }
    function light(t) {
      if (t !== lit || joined) return;
      tilesOf(t).forEach(function (b) { b.classList.add('is-lit'); });
      lit++;
      track.setAttribute('aria-valuenow', lit);
      A().announce(tilesOf(t)[0].textContent);
      if (lit >= N) join();
    }
    function nudge() {
      var nx = tilesOf(lit)[0];
      if (nx) { nx.classList.remove('rl-nudge'); void nx.offsetWidth; nx.classList.add('rl-nudge'); }
      s.feedback('Start with the first sound, on the left.');
    }
    tiles.forEach(function (b) {
      A().on(b, 'click', function () { var t = +b.getAttribute('data-t'); if (t === lit) { s.feedback(''); light(t); } else if (t > lit) nudge(); });
    });
    var dragging = false;
    function moveTo(clientX) {
      var r = track.getBoundingClientRect(), x = Math.max(r.left, Math.min(r.right, clientX));
      thumb.style.left = ((x - r.left) / Math.max(1, r.width) * 100) + '%';
      while (lit < N) {
        var tb = tilesOf(lit)[0].getBoundingClientRect();
        if (x >= tb.left + tb.width * 0.35) light(lit); else break;
      }
    }
    A().on(track, 'pointerdown', function (e) { dragging = true; try { track.setPointerCapture(e.pointerId); } catch (x) {} moveTo(e.clientX); e.preventDefault(); });
    A().on(track, 'pointermove', function (e) { if (dragging) moveTo(e.clientX); });
    ['pointerup', 'pointercancel', 'lostpointercapture'].forEach(function (ev) { A().on(track, ev, function () { dragging = false; }); });
    A().on(track, 'keydown', function (e) {
      if (['ArrowRight', 'ArrowUp', 'Enter', ' ', 'Spacebar'].indexOf(e.key) >= 0) {
        e.preventDefault(); light(lit);
        thumb.style.left = (lit / N * 100) + '%';
      }
    });
    var hear = s.button('btn rl-help', '<span aria-hidden="true">🔊</span> Hear it', function () { s.assisted = true; talk([['w', word]]); }, 'Hear the word (help)');
    if (task.noHelp) hear.hidden = true;
    function join() {
      joined = true;
      tilesEl.classList.add('is-joined');
      track.classList.add('is-done');
      thumb.style.left = '100%';
      s.feedback('');
      setTimeout(check, A().reduceMotion ? 0 : 450);
    }
    function check() {
      if (s.over) return;
      s.acts.innerHTML = '';
      var choices = task.check === 'self' ? null : pictureChoices(word, ctx);
      if (choices) {
        s.say([['p', 'slider-pick']]);
        var pics = document.createElement('div');
        pics.className = 'reading-row rl-pics'; pics.setAttribute('role', 'group'); pics.setAttribute('aria-label', 'Pictures');
        pics.innerHTML = choices.map(function (c, i) {
          return '<button type="button" class="reading-card reading-picture rl-pic" data-w="' + esc(c.word) + '"><span class="reading-sr">Picture ' + (i + 1) + ': </span>' + c.pic + '</button>';
        }).join('');
        s.main.appendChild(pics);
        var t1 = Date.now();
        A().$$('.rl-pic', pics).forEach(function (b) {
          A().on(b, 'click', function () {
            if (s.over || pics.classList.contains('is-answered')) return;
            pics.classList.add('is-answered');
            var chose = b.getAttribute('data-w'), ok = chose === word;
            ctx.record({ item: word, skills: skills, mode: mode, correct: ok, assisted: s.assisted, chose: ok ? undefined : chose, ms: Date.now() - t1, test: task.test, novel: task.novel });
            A().$$('.rl-pic', pics).forEach(function (x) { x.disabled = true; if (x.getAttribute('data-w') === word) x.classList.add('reading-right'); });
            if (ok) { s.feedback('Yes! ' + word); afterRight(); }
            else { b.classList.add('reading-wrong'); model(); }
          });
        });
        focusFirst(pics);
      } else {
        s.say([['p', 'slider-read-it']]);
        var b = s.button('reading-next rl-go', '<span aria-hidden="true">✔</span>', function () {
          s.acts.innerHTML = '';
          s.say([['w', word], ['p', 'self-check']]);
          s.feedback('Did you read it the same way?');
          var yes = s.button('btn primary', '<span aria-hidden="true">👍</span> Yes', function () {
            ctx.record({ item: word, skills: skills, mode: mode, correct: true, assisted: true, chose: 'self-check', test: task.test, novel: task.novel });
            s.feedback('Well done for checking!'); talk([['p', 'self-yes']]); afterRight(true);
          });
          s.button('btn', '<span aria-hidden="true">🔁</span> Not yet', function () {
            ctx.record({ item: word, skills: skills, mode: mode, correct: false, assisted: true, chose: 'self-check', test: task.test, novel: task.novel });
            model(true);
          });
          try { yes.focus({ preventScroll: true }); } catch (e) {}
        }, 'I read it');
        try { b.focus({ preventScroll: true }); } catch (e) {}
      }
    }
    function afterRight(quiet) {
      var v = ctx.vocab && ctx.vocab[word];
      if (!quiet) talk([['p', praiseId(word)], ['w', word]].concat(v ? [['t', v]] : []));
      else if (v) talk([['t', v]]);
      if (v) { var m = document.createElement('p'); m.className = 'rl-meaning'; m.innerHTML = '<span aria-hidden="true">💡</span> ' + esc(v); s.main.appendChild(m); }
      s.next({ correct: true, item: word });
    }
    function model(selfCheck) {
      s.feedback('This word says ' + word + '.');
      tiles.forEach(function (b) { b.classList.remove('is-lit'); });
      tilesEl.classList.remove('is-joined');
      var v = ctx.vocab && ctx.vocab[word];
      talk([['p', selfCheck ? 'self-no' : 'good-try-word'], ['w', word]].concat(v ? [['t', v]] : []));
      if (A().reduceMotion) tiles.forEach(function (b) { b.classList.add('is-lit'); });
      else for (var t = 0; t < N; t++) (function (t) { setTimeout(function () { tilesOf(t).forEach(function (b) { b.classList.add('is-lit'); }); if (t === N - 1) tilesEl.classList.add('is-joined'); }, 350 * (t + 1)); })(t);
      s.next({ correct: false, item: word });
    }
    try { track.focus({ preventScroll: true }); } catch (e) {}
    return s.done;
  }

  // ---------- Word Builder / Sound Boxes: encode a heard word ----------
  function builder(stage, task, ctx) {
    var word = task.word, toks = tokensOf(word), boxes = E().soundBoxes(toks);
    var target = toks.filter(function (t) { return !t.silent; }).map(function (t) { return t.g.replace(/^\+/, ''); });
    var s = scaffold(stage, ctx, { kind: 'builder', title: 'Build the word', item: word, mode: 'encoding',
      say: [['p', 'builder'], ['w', word]] });
    var mine = [];
    target.forEach(function (g) { if (mine.indexOf(g) < 0) mine.push(g); });
    var tray = shuffle(mine.concat(extraGraphemes(ctx, mine, Math.max(2, 5 - mine.length), seedOf(word))), seedOf(word + 't'));
    var filled = [];      // list of {g, boxes}
    s.main.innerHTML = '<div class="rl-builder">' +
      '<button type="button" class="reading-card rl-hear" aria-label="Hear the word again">' + (picture(word) ? '<span class="reading-picture" aria-hidden="true">' + picture(word) + '</span>' : '') + '<span aria-hidden="true">🔊</span></button>' +
      '<div class="reading-row rl-boxes" role="group" aria-label="' + boxes.length + ' sound boxes">' + boxes.map(function (b, i) {
        return '<span class="reading-box rl-box' + (b.of > 1 ? ' rl-pair' + (b.part ? ' rl-pair-end' : '') : '') + '" data-i="' + i + '" aria-label="Box ' + (i + 1) + ', empty"></span>' +
          (b.silentAfter ? '<span class="rl-silent" aria-label="silent ' + esc(b.silentAfter) + '">' + esc(b.silentAfter) + '</span>' : '');
      }).join('') + '</div>' +
      '<div class="reading-row rl-tray" role="group" aria-label="Letters">' + tray.map(function (g) {
        return '<button type="button" class="reading-tile rl-tray-g" data-g="' + esc(g) + '" aria-label="' + esc(gText(g)) + '">' + esc(gText(g)) + '</button>';
      }).join('') + '</div></div>';
    var boxEls = A().$$('.rl-box', s.main);
    function used() { return filled.reduce(function (n, f) { return n + f.boxes; }, 0); }
    function paint() {
      var i = 0;
      boxEls.forEach(function (b) { b.textContent = ''; b.classList.remove('is-filled'); b.setAttribute('aria-label', 'Box ' + (+b.getAttribute('data-i') + 1) + ', empty'); });
      filled.forEach(function (f) {
        for (var k = 0; k < f.boxes; k++) {
          var b = boxEls[i++]; if (!b) return;
          b.textContent = k === 0 ? gText(f.g) : '';
          b.classList.add('is-filled');
          b.setAttribute('aria-label', 'Box ' + i + ': ' + gText(f.g));
        }
      });
    }
    A().on(s.main.querySelector('.rl-hear'), 'click', function () { talk([['w', word]]); });
    A().$$('.rl-tray-g', s.main).forEach(function (b) {
      A().on(b, 'click', function () {
        if (s.over || done) return;
        var g = b.getAttribute('data-g'), at = used(), bx = boxes[at];
        if (!bx) return;
        var n = bx.grapheme === g && bx.of > 1 && bx.part === 0 ? bx.of : 1;
        filled.push({ g: g, boxes: Math.min(n, boxes.length - at) });
        paint(); A().announce(gText(g));
        if (used() >= boxes.length) check();
      });
    });
    var done = false;
    s.button('btn', '<span aria-hidden="true">↩</span> Undo', function () { if (done) return; filled.pop(); paint(); }, 'Undo the last letter');
    s.button('btn rl-help', '<span aria-hidden="true">💡</span> Hint', function () {
      if (done) return;
      // Rebuild the correct prefix, then add the next correct grapheme.
      s.assisted = true;
      var good = [], at = 0, ok = true;
      filled.forEach(function (f) { if (ok && f.g === boxes[at].grapheme) { good.push(f); at += f.boxes; } else ok = false; });
      filled = good;
      var bx = boxes[used()];
      if (bx) filled.push({ g: bx.grapheme, boxes: bx.of });
      paint(); talk([['p', 'builder-hint']]);
      if (used() >= boxes.length) check();
    }, 'Hint: show the next letter');
    function check() {
      done = true;
      var built = filled.map(function (f) { return f.g; }), ok = built.join('|') === target.join('|');
      var spelled = built.join('').replace(/([aeiou])_e/, '$1');
      ctx.record({ item: word, mode: 'encoding', correct: ok, assisted: s.assisted, chose: ok ? undefined : spelled, ms: s.ms(), novel: task.novel });
      if (ok) { boxEls.forEach(function (b) { b.classList.add('reading-right'); }); s.feedback('Yes! ' + word); talk([['p', praiseId(word)], ['w', word]]); s.next({ correct: true, item: word }); }
      else {
        // Model the answer using the real box layout, so x still fills two boxes.
        filled = []; var at = 0;
        while (at < boxes.length) { filled.push({ g: boxes[at].grapheme, boxes: boxes[at].of }); at += boxes[at].of; }
        paint(); boxEls.forEach(function (b) { b.classList.add('rl-model'); });
        s.feedback('Here is how to spell ' + word + '.');
        talk([['p', 'good-try-spell'], ['w', word]]);
        s.next({ correct: false, item: word });
      }
    }
    return s.done;
  }

  // ---------- Missing Letter ----------
  function missing(stage, task, ctx) {
    var word = task.word, toks = tokensOf(word);
    var cand = toks.map(function (t, i) { return i; }).filter(function (i) { return !toks[i].split && !toks[i].silent; });
    var focus = cand.filter(function (i) { return (task.keys || []).indexOf(toks[i].key) >= 0; });
    var gap = (focus.length ? focus : cand)[seedOf(word) % (focus.length || cand.length)];
    var right = toks[gap].g.replace(/^\+/, '');
    var opts = shuffle([right].concat(extraGraphemes(ctx, [right], 2, seedOf(word + 'm'))), seedOf(word + 'o'));
    var s = scaffold(stage, ctx, { kind: 'missing', title: 'Which letter is missing?', item: word, mode: 'encoding', say: [['p', 'missing'], ['w', word]] });
    var units = unitsOf(word, toks);
    s.main.innerHTML = '<div class="rl-missing">' +
      '<button type="button" class="reading-card rl-hear" aria-label="Hear the word again">' + (picture(word) ? '<span class="reading-picture" aria-hidden="true">' + picture(word) + '</span>' : '') + '<span aria-hidden="true">🔊</span></button>' +
      '<p class="reading-word rl-gapword" aria-label="Word with a missing letter">' + units.map(function (u) {
        return u.t === gap ? '<span class="reading-box rl-gap" aria-label="missing">?</span>' : '<span class="reading-g" data-t="' + u.t + '">' + esc(u.text) + '</span>';
      }).join('') + '</p>' +
      '<div class="reading-row rl-opts" role="group" aria-label="Choices">' + opts.map(function (g) {
        return '<button type="button" class="reading-tile rl-opt" data-g="' + esc(g) + '">' + esc(gText(g)) + '</button>';
      }).join('') + '</div></div>';
    A().on(s.main.querySelector('.rl-hear'), 'click', function () { talk([['w', word]]); });
    A().$$('.rl-opt', s.main).forEach(function (b) {
      A().on(b, 'click', function () {
        if (s.over || s.main.classList.contains('is-answered')) return;
        s.main.classList.add('is-answered');
        var g = b.getAttribute('data-g'), ok = g === right;
        var chose = ok ? undefined : toks.map(function (t, i) { return i === gap ? g : t.g; }).join('');
        ctx.record({ item: word, mode: 'encoding', correct: ok, assisted: false, chose: chose, ms: s.ms(), novel: task.novel });
        var gapEl = s.main.querySelector('.rl-gap');
        gapEl.textContent = gText(right); gapEl.classList.add('is-hi');
        A().$$('.rl-opt', s.main).forEach(function (x) { x.disabled = true; if (x.getAttribute('data-g') === right) x.classList.add('reading-right'); });
        if (ok) { s.feedback('Yes! ' + word); talk([['p', praiseId(word)], ['w', word]]); }
        else { b.classList.add('reading-wrong'); s.feedback('This word is ' + word + '.'); talk([['p', 'good-try-word'], ['w', word]]); }
        s.next({ correct: ok, item: word });
      });
    });
    return s.done;
  }

  // ---------- Sound Detective: oral phonemic awareness, no reading needed ----------
  function detective(stage, task, ctx) {
    var o = task.oral, w = o.word;
    var lead = { 'first-sound': 'oral-first', 'last-sound': 'oral-last', rhyme: 'oral-rhyme', 'same-sound': 'oral-same' }[o.type];
    var item = 'oral:' + o.type + ':' + w;
    if (o.type === 'count-sounds') return counter(stage, task, ctx, item);
    var say = lead ? [['p', lead], ['w', w], ['p', 'oral-tap-choice']]
      : [['p', 'oral-del-first-a'], ['w', w], ['p', o.type === 'delete-last' ? 'oral-del-last-b' : 'oral-del-first-b'], ['p', 'oral-tap-choice']];
    var title = { 'first-sound': 'Same first sound?', 'last-sound': 'Same last sound?', rhyme: 'Which one rhymes?', 'same-sound': 'Same sound?',
      'delete-first': 'Take away the first sound', 'delete-last': 'Take away the last sound' }[o.type] || 'Listen';
    var s = scaffold(stage, ctx, { kind: 'detective', title: title, item: item, mode: 'oral', skills: [], say: say });
    var opts = (o.options || []).slice();
    var sel = null;
    s.main.innerHTML = '<div class="rl-detective">' +
      // One big picture to listen to, then one card per choice: its picture, or a speaker when it has none.
      '<button type="button" class="reading-card rl-target" aria-label="Hear the word again">' +
      (picture(w) && o.type !== 'delete-first' && o.type !== 'delete-last' ? '<span class="reading-picture" aria-hidden="true">' + picture(w) + '</span>' : '<span class="reading-picture" aria-hidden="true">👂</span>') +
      '<span class="rl-badge" aria-hidden="true">🔊</span></button>' +
      '<div class="reading-row rl-opts" role="group" aria-label="Choices to listen to">' + opts.map(function (x, i) {
        return '<button type="button" class="reading-card rl-sound" data-w="' + esc(x) + '" aria-pressed="false" aria-label="Choice ' + (i + 1) + ', listen">' +
          '<span class="reading-picture" aria-hidden="true">' + (picture(x) || '🔊') + '</span>' + (picture(x) ? '<span class="rl-badge" aria-hidden="true">🔊</span>' : '') + '</button>';
      }).join('') + '</div></div>';
    A().on(s.main.querySelector('.rl-target'), 'click', function () { talk(lead ? [['w', w]] : [['p', 'oral-del-first-a'], ['w', w]]); });
    var pick = s.button('reading-next rl-go rl-pick', '<span aria-hidden="true">✔</span>', function () {
      if (sel == null || s.over || answered) return;
      answer(sel);
    }, 'This one');
    pick.disabled = true;
    var answered = false;
    A().$$('.rl-sound', s.main).forEach(function (b) {
      A().on(b, 'click', function () {
        if (answered) { talk([['w', b.getAttribute('data-w')]]); return; }
        sel = b.getAttribute('data-w');
        A().$$('.rl-sound', s.main).forEach(function (x) { x.setAttribute('aria-pressed', String(x === b)); });
        pick.disabled = false;
        talk([['w', sel]]);
      });
    });
    function answer(chose) {
      answered = true;
      var ok = chose === o.answer;
      ctx.record({ item: item, skills: [], mode: 'oral', correct: ok, assisted: false, chose: ok ? undefined : chose, ms: s.ms() });
      A().$$('.rl-sound', s.main).forEach(function (x) { if (x.getAttribute('data-w') === o.answer) x.classList.add('reading-right'); else if (x.getAttribute('data-w') === chose) x.classList.add('reading-wrong'); });
      if (ok) { s.feedback('Yes!'); talk([['p', praiseId(item)], ['w', w], ['w', o.answer]]); }
      else { s.feedback('Good try. Listen to the right one.'); talk([['p', 'good-try'], ['w', w], ['w', o.answer]]); }
      s.next({ correct: ok, item: item });
    }
    return s.done;
  }
  function counter(stage, task, ctx, item) {
    var o = task.oral, w = o.word, count = 0;
    var s = scaffold(stage, ctx, { kind: 'detective', title: 'How many sounds?', item: item, mode: 'oral', skills: [], say: [['p', 'oral-count'], ['w', w]] });
    s.main.innerHTML = '<div class="rl-counter">' +
      '<button type="button" class="reading-card rl-target" aria-label="Hear the word again"><span aria-hidden="true">🔊</span>' + (picture(w) ? ' <span class="reading-picture" aria-hidden="true">' + picture(w) + '</span>' : '') + '</button>' +
      '<div class="rl-dots" aria-hidden="true"></div><p class="reading-sr rl-count-sr" aria-live="polite"></p>' +
      '<button type="button" class="reading-card rl-drum" aria-label="Tap once for each sound"><span aria-hidden="true">🥁</span></button></div>';
    var dots = s.main.querySelector('.rl-dots'), sr = s.main.querySelector('.rl-count-sr');
    function paint() { dots.innerHTML = new Array(count + 1).join('<span class="rl-dot"></span>'); sr.textContent = count + ' sounds'; }
    A().on(s.main.querySelector('.rl-target'), 'click', function () { talk([['w', w]]); });
    A().on(s.main.querySelector('.rl-drum'), 'click', function () { if (answered || count >= 8) return; count++; paint(); });
    var answered = false;
    s.button('btn', '<span aria-hidden="true">↩</span> Undo', function () { if (!answered && count > 0) { count--; paint(); } }, 'Take one away');
    s.button('btn primary reading-next', '<span aria-hidden="true">✔</span> Done', function () {
      if (answered || !count) return;
      answered = true;
      var ok = count === o.answer;
      ctx.record({ item: item, skills: [], mode: 'oral', correct: ok, assisted: false, chose: ok ? undefined : String(count), ms: s.ms() });
      count = o.answer; paint(); dots.classList.add(ok ? 'is-right' : 'is-model');
      s.feedback(ok ? 'Yes! ' + o.answer + ' sounds.' : w + ' has ' + o.answer + ' sounds. Listen.');
      talk([['p', ok ? praiseId(item) : 'oral-listen'], ['w', w]]);
      s.next({ correct: ok, item: item });
    });
    return s.done;
  }

  // ---------- Word Lab / Transformer: change one grapheme to make the next word ----------
  function lab(stage, task, ctx) {
    var from = task.from, to = task.to, ft = tokensOf(from), tt = tokensOf(to);
    var cur = ft.map(function (t) { return t.g; }), want = tt.map(function (t) { return t.g; });
    var adding = want.length > cur.length, removing = want.length < cur.length;
    // Graphemes the new word needs beyond those already in the word (multiset difference: dip -> did needs a d).
    var spare = cur.slice(), need = [];
    want.forEach(function (g) { var k = spare.indexOf(g); if (k >= 0) spare.splice(k, 1); else if (need.indexOf(g) < 0) need.push(g); });
    var tray = shuffle(need.concat(extraGraphemes(ctx, need.concat(want), Math.max(2, 4 - need.length), seedOf(to))), seedOf(from + to));
    var s = scaffold(stage, ctx, { kind: 'lab', title: 'Change ' + from + ' into a new word', item: to, mode: 'encoding',
      say: [['p', 'lab-this'], ['w', from], ['p', 'lab-change'], ['w', to], ['p', adding ? 'lab-add' : 'lab-how']] });
    var slot = null, answered = false;
    function render() {
      var h = '';
      cur.forEach(function (g, i) {
        if (adding) h += '<button type="button" class="rl-plus" data-at="' + i + '" aria-label="Add a letter here">+</button>';
        h += '<button type="button" class="reading-tile rl-slot" data-i="' + i + '" aria-pressed="false" aria-label="Letter ' + (i + 1) + ': ' + esc(gText(g)) + '">' + esc(gText(g)) + '</button>';
      });
      if (adding) h += '<button type="button" class="rl-plus" data-at="' + cur.length + '" aria-label="Add a letter at the end">+</button>';
      s.main.querySelector('.rl-labword').innerHTML = h;
      A().$$('.rl-slot,.rl-plus', s.main).forEach(function (b) {
        A().on(b, 'click', function () {
          if (answered) return;
          A().$$('.rl-slot,.rl-plus', s.main).forEach(function (x) { x.setAttribute('aria-pressed', 'false'); x.classList.remove('is-sel'); });
          b.setAttribute('aria-pressed', 'true'); b.classList.add('is-sel');
          slot = b.classList.contains('rl-plus') ? { add: +b.getAttribute('data-at') } : { at: +b.getAttribute('data-i') };
        });
      });
    }
    s.main.innerHTML = '<div class="rl-lab"><button type="button" class="reading-card rl-hear" aria-label="Hear the new word">' +
      '<span aria-hidden="true">🔊 🎯</span></button><div class="rl-labword reading-row" role="group" aria-label="The word"></div>' +
      '<div class="reading-row rl-tray" role="group" aria-label="New letters">' + tray.map(function (g) {
        return '<button type="button" class="reading-tile rl-tray-g" data-g="' + esc(g) + '">' + esc(gText(g)) + '</button>';
      }).join('') + (removing ? '<button type="button" class="reading-tile rl-tray-g rl-remove" data-g="" aria-label="Take the letter out">✖</button>' : '') + '</div></div>';
    render();
    A().on(s.main.querySelector('.rl-hear'), 'click', function () { talk([['w', to]]); });
    A().$$('.rl-tray-g', s.main).forEach(function (b) {
      A().on(b, 'click', function () {
        if (answered) return;
        if (!slot) { s.feedback(adding ? 'First tap a plus.' : 'First tap the letter to change.'); talk([['p', adding ? 'lab-add' : 'lab-how']]); return; }
        var g = b.getAttribute('data-g');
        if (slot.add != null) { if (!g) return; cur.splice(slot.add, 0, g); }
        else if (!g) cur.splice(slot.at, 1);
        else cur[slot.at] = g;
        answered = true; render();
        var ok = cur.join('|') === want.join('|');
        var made = cur.join('').replace(/([aeiou])_e/, '$1');
        ctx.record({ item: to, mode: 'encoding', correct: ok, assisted: s.assisted, chose: ok ? undefined : made, ms: s.ms(), novel: task.novel });
        if (ok) { A().$$('.rl-slot', s.main).forEach(function (x) { x.classList.add('reading-right'); }); s.feedback('Yes! ' + to); talk([['p', praiseId(to)], ['w', to]]); }
        else {
          cur = want.slice(); render();
          A().$$('.rl-slot', s.main).forEach(function (x, i) { if (ft[i] == null || ft[i].g !== want[i]) x.classList.add('is-lit'); });
          s.feedback('This word is ' + to + '.'); talk([['p', 'good-try-word'], ['w', to]]);
        }
        s.next({ correct: ok, item: to });
      });
    });
    return s.done;
  }

  // ---------- Read and Reveal: read a sentence, then show understanding ----------
  function sentenceHTML(text) {
    return '<p class="reading-text rl-sentence">' + E().textWords(text).map(function (x) {
      return x.word ? '<button type="button" class="rl-tw" data-w="' + esc(x.word) + '" aria-label="' + esc(x.text) + ' (tap for help)">' + esc(x.text) + '</button>' : esc(x.text);
    }).join('') + '</p>';
  }
  function bindWordHelp(s) {
    A().$$('.rl-tw', s.main).forEach(function (b) {
      A().on(b, 'click', function () { s.assisted = true; b.classList.add('is-helped'); talk([['w', b.getAttribute('data-w')]]); });
    });
  }
  function reveal(stage, task, ctx) {
    var st = task.sentence, text = st.text, q = st.question, skills = textSkills(text);
    var mode = q ? 'comprehension' : 'decoding';
    var s = scaffold(stage, ctx, { kind: 'reveal', title: 'Read the sentence', item: text, skills: skills, mode: mode, say: [['p', 'reveal']] });
    s.main.innerHTML = '<div class="rl-reveal">' + sentenceHTML(text) + '<div class="rl-choices"></div></div>';
    bindWordHelp(s);
    var go = s.button('reading-next rl-go', '<span aria-hidden="true">✔</span>', function () { s.acts.innerHTML = ''; show(); }, 'I read it');
    try { go.focus({ preventScroll: true }); } catch (e) {}
    function show() {
      var box = s.main.querySelector('.rl-choices'), t1 = Date.now();
      var opts = q ? shuffle(q.options.slice(), seedOf(text)) : shuffle((st.pictures || []).slice(), seedOf(text));
      if (q) s.say([['t', q.q], ['p', 'reveal-answer']]);
      else s.say([['p', 'reveal-pick']]);
      box.innerHTML = (q ? '<p class="reading-h3 rl-question">' + esc(q.q) + '</p>' : '') +
        '<div class="reading-row" role="group" aria-label="' + (q ? 'Answers' : 'Pictures') + '">' + opts.map(function (o, i) {
          return '<button type="button" class="reading-card rl-choice' + (q ? '' : ' reading-picture') + '" data-v="' + esc(o) + '">' + (q ? '' : '<span class="reading-sr">Picture ' + (i + 1) + ': </span>') + esc(o) + '</button>';
        }).join('') + '</div>';
      var answer = q ? q.answer : st.answer;
      A().$$('.rl-choice', box).forEach(function (b) {
        A().on(b, 'click', function () {
          if (box.classList.contains('is-answered')) return;
          box.classList.add('is-answered');
          var v = b.getAttribute('data-v'), ok = v === answer;
          ctx.record({ item: text, skills: skills, mode: mode, correct: ok, assisted: s.assisted, chose: ok ? undefined : v, ms: Date.now() - t1, test: task.test });
          A().$$('.rl-choice', box).forEach(function (x) { x.disabled = true; if (x.getAttribute('data-v') === answer) x.classList.add('reading-right'); });
          if (ok) { s.feedback('Yes!'); talk([['p', praiseId(text)], ['t', text]]); }
          else { b.classList.add('reading-wrong'); s.feedback('Good try. Listen to the sentence.'); talk([['p', 'good-try'], ['t', text]]); }
          s.next({ correct: ok, item: text });
        });
      });
      focusFirst(box);
    }
    return s.done;
  }

  // ---------- Read and Do: read an instruction, tap the right object ----------
  function readDo(stage, task, ctx) {
    var r = task.rd, text = r.text, skills = textSkills(text);
    var s = scaffold(stage, ctx, { kind: 'readdo', title: 'Read and do', item: text, skills: skills, mode: 'decoding', say: [['p', 'read-do']] });
    var scene = shuffle(r.scene.slice(), seedOf(text));
    s.main.innerHTML = '<div class="rl-readdo">' + sentenceHTML(text) +
      '<div class="rl-scene" role="group" aria-label="Picture scene">' + scene.map(function (o) {
        return '<button type="button" class="rl-obj" data-id="' + esc(o.id) + '" aria-label="' + esc(o.label || o.id) + '"><span aria-hidden="true">' + esc(o.emoji) + '</span></button>';
      }).join('') + '</div></div>';
    bindWordHelp(s);
    var t1 = Date.now();
    A().$$('.rl-obj', s.main).forEach(function (b) {
      A().on(b, 'click', function () {
        if (s.main.classList.contains('is-answered')) return;
        s.main.classList.add('is-answered');
        var v = b.getAttribute('data-id'), ok = v === r.answer;
        ctx.record({ item: text, skills: skills, mode: 'decoding', correct: ok, assisted: s.assisted, chose: ok ? undefined : v, ms: Date.now() - t1 });
        A().$$('.rl-obj', s.main).forEach(function (x) { x.disabled = true; if (x.getAttribute('data-id') === r.answer) x.classList.add('reading-right'); });
        if (ok) { s.feedback('Yes!'); talk([['p', praiseId(text)], ['t', text]]); }
        else { b.classList.add('reading-wrong'); s.feedback('Good try. Listen to the sentence.'); talk([['p', 'good-try'], ['t', text]]); }
        s.next({ correct: ok, item: text });
      });
    });
    return s.done;
  }

  // ---------- Tricky Words: map regular and heart parts, find it, build it ----------
  function tricky(stage, task, ctx) {
    var t = task.tricky, word = t.word, lw = word.toLowerCase(), heart = (t.heart || '').toLowerCase();
    var hs = heart ? lw.indexOf(heart) : -1, he = hs + heart.length;
    var item = lw, skills = ['tricky:' + lw], allOk = true, anyAssist = false;
    var s = scaffold(stage, ctx, { kind: 'tricky', title: 'Heart word: ' + word, item: item, skills: skills, mode: 'receptive',
      say: [['p', 'tricky-intro'], ['w', lw]] });
    var letters = word.split('');
    s.main.innerHTML = '<div class="rl-tricky"><button type="button" class="reading-card rl-tword" aria-label="' + esc(word) + ', listen. The heart part is ' + esc(heart || 'none') + '">' +
      letters.map(function (ch, i) {
        var inHeart = i >= hs && i < he;
        return '<span class="rl-tl' + (inHeart ? ' reading-heart rl-heart' : ' reading-g is-hi') + '">' + (inHeart ? '<span class="rl-hm" aria-hidden="true">♥</span>' : '') + esc(ch) + '</span>';
      }).join('') + '</button>' +
      (t.note ? '<p class="rl-tip"><span aria-hidden="true">♥</span> ' + esc(t.note) + '</p>' : '') + '</div>';
    A().on(s.main.querySelector('.rl-tword'), 'click', function () { talk([['w', lw]]); });
    s.button('reading-next rl-go', '<span aria-hidden="true">➜</span>', find);
    function find() {
      s.acts.innerHTML = ''; s.feedback('');
      var opts = shuffle([lw].concat(similarWords(lw, ctx, 2)), seedOf(lw));
      s.say([['p', 'tricky-find'], ['w', lw]]);
      s.root.querySelector('.rl-q').textContent = 'Find the heart word';
      var t1 = Date.now();
      s.main.innerHTML = '<div class="rl-tricky"><button type="button" class="reading-card rl-hear" aria-label="Hear the word again"><span aria-hidden="true">🔊 ♥</span></button>' +
        '<div class="reading-row" role="group" aria-label="Words">' + opts.map(function (o) {
          return '<button type="button" class="reading-card rl-choice" data-v="' + esc(o) + '">' + esc(o === lw ? word : o) + '</button>';
        }).join('') + '</div></div>';
      A().on(s.main.querySelector('.rl-hear'), 'click', function () { talk([['w', lw]]); });
      A().$$('.rl-choice', s.main).forEach(function (b) {
        A().on(b, 'click', function () {
          if (s.main.classList.contains('is-answered')) return;
          s.main.classList.add('is-answered');
          var v = b.getAttribute('data-v'), ok = v === lw;
          allOk = allOk && ok;
          ctx.record({ item: lw, skills: skills, mode: 'receptive', correct: ok, assisted: false, chose: ok ? undefined : v, ms: Date.now() - t1 });
          A().$$('.rl-choice', s.main).forEach(function (x) { x.disabled = true; if (x.getAttribute('data-v') === lw) x.classList.add('reading-right'); });
          if (!ok) b.classList.add('reading-wrong');
          s.feedback(ok ? 'Yes!' : 'This one says ' + word + '.');
          talk([['p', ok ? praiseId(lw) : 'good-try-word'], ['w', lw]]);
          s.acts.innerHTML = '';
          var nb = s.button('reading-next rl-go', '<span aria-hidden="true">➜</span>', build);
          try { nb.focus({ preventScroll: true }); } catch (e) {}
        });
      });
      focusFirst(s.main);
    }
    function build() {
      s.acts.innerHTML = ''; s.feedback(''); s.main.classList.remove('is-answered');
      s.root.querySelector('.rl-q').textContent = 'Build the heart word';
      s.say([['p', 'tricky-build'], ['w', lw]]);
      var extra = shuffle('stpnmdgoc'.split('').filter(function (c) { return lw.indexOf(c) < 0; }), seedOf(lw)).slice(0, letters.length > 3 ? 1 : 2);
      var tray = shuffle(lw.split('').concat(extra), seedOf(lw + 'b')), got = [], t1 = Date.now(), assisted = false;
      s.main.innerHTML = '<div class="rl-tricky"><button type="button" class="reading-card rl-hear" aria-label="Hear the word again"><span aria-hidden="true">🔊 ♥</span></button>' +
        '<div class="reading-row rl-boxes" role="group" aria-label="' + letters.length + ' letter boxes">' + letters.map(function (ch, i) {
          return '<span class="reading-box rl-box' + (i >= hs && i < he ? ' rl-heartbox' : '') + '" aria-label="Box ' + (i + 1) + (i >= hs && i < he ? ', heart part' : '') + '"></span>';
        }).join('') + '</div><div class="reading-row rl-tray" role="group" aria-label="Letters">' + tray.map(function (c, i) {
          return '<button type="button" class="reading-tile rl-tray-g" data-g="' + esc(c) + '" data-k="' + i + '">' + esc(c) + '</button>';
        }).join('') + '</div></div>';
      var boxes = A().$$('.rl-box', s.main);
      function paint() { boxes.forEach(function (b, i) { b.textContent = got[i] ? got[i].c : ''; b.classList.toggle('is-filled', !!got[i]); }); A().$$('.rl-tray-g', s.main).forEach(function (b) { b.disabled = got.some(function (g) { return g.k === b.getAttribute('data-k'); }); }); }
      A().on(s.main.querySelector('.rl-hear'), 'click', function () { talk([['w', lw]]); });
      A().$$('.rl-tray-g', s.main).forEach(function (b) {
        A().on(b, 'click', function () { if (got.length >= letters.length) return; got.push({ c: b.getAttribute('data-g'), k: b.getAttribute('data-k') }); paint(); if (got.length >= letters.length) check(); });
      });
      s.button('btn', '<span aria-hidden="true">↩</span> Undo', function () { if (got.length < letters.length) { got.pop(); paint(); } }, 'Undo the last letter');
      s.button('btn rl-help', '<span aria-hidden="true">💡</span> Hint', function () {
        if (got.length >= letters.length) return;
        assisted = true; anyAssist = true;
        got = got.filter(function (g, i) { return g.c === lw.charAt(i); });
        var want = lw.charAt(got.length), k = A().$$('.rl-tray-g', s.main).filter(function (b) { return b.getAttribute('data-g') === want && !got.some(function (g) { return g.k === b.getAttribute('data-k'); }); })[0];
        if (k) got.push({ c: want, k: k.getAttribute('data-k') });
        paint(); if (got.length >= letters.length) check();
      }, 'Hint: show the next letter');
      function check() {
        var built = got.map(function (g) { return g.c; }).join(''), ok = built === lw;
        allOk = allOk && ok;
        ctx.record({ item: lw, skills: skills, mode: 'encoding', correct: ok, assisted: assisted, chose: ok ? undefined : built, ms: Date.now() - t1 });
        boxes.forEach(function (b, i) { b.textContent = lw.charAt(i); b.classList.add(ok ? 'reading-right' : 'rl-model'); });
        s.feedback(ok ? 'Yes! ' + word : 'Here is how to spell ' + word + '.');
        talk([['p', ok ? 'yes-spell' : 'good-try-spell'], ['w', lw]]);
        s.acts.innerHTML = '';
        var nb = s.button('btn primary reading-next rl-next', 'Next <span aria-hidden="true">➜</span>', function () { s.finish({ correct: allOk, assisted: anyAssist, item: lw }); });
        try { nb.focus({ preventScroll: true }); } catch (e) {}
        s.hideSkip();
      }
    }
    return s.done;
  }

  // ---------- Real or Alien: sort real words from invented alien words ----------
  function alien(stage, task, ctx) {
    var items = task.items || [], i = 0, allOk = true;
    var s = scaffold(stage, ctx, { kind: 'alien', title: 'Real or alien?', say: [['p', 'alien-intro']] });
    s.main.innerHTML = '<div class="rl-alien"><p class="rl-alien-intro"><span class="reading-picture" aria-hidden="true">👽</span><br>Aliens make up their own words. They are not real words, but you can still read them!</p></div>';
    var go = s.button('reading-next rl-go', '<span aria-hidden="true">➜</span>', function () { one(); });
    try { go.focus({ preventScroll: true }); } catch (e) {}
    function one() {
      s.acts.innerHTML = ''; s.feedback('');
      if (i >= items.length) { s.finish({ correct: allOk, item: 'alien' }); return; }
      var it = items[i], toks = tokensOf(it.word, it.tokens), t1 = Date.now();
      var item = it.alien ? 'alien:' + it.word : it.word, skills = skillsFor(toks);
      s.say([['p', 'alien-sort']]);
      s.main.innerHTML = '<div class="rl-alien"><p class="rl-count" aria-label="Word ' + (i + 1) + ' of ' + items.length + '">' + (i + 1) + ' / ' + items.length + '</p>' +
        wordHTML(it.word, toks) + '<div class="reading-row rl-bins" role="group" aria-label="Real or alien">' +
        '<button type="button" class="reading-card rl-bin" data-v="real"><span aria-hidden="true">🌍</span> Real word</button>' +
        '<button type="button" class="reading-card rl-bin" data-v="alien"><span aria-hidden="true">👽</span> Alien word</button></div></div>';
      A().$$('.rl-bin', s.main).forEach(function (b) {
        A().on(b, 'click', function () {
          if (s.main.querySelector('.rl-bins').classList.contains('is-answered')) return;
          s.main.querySelector('.rl-bins').classList.add('is-answered');
          var v = b.getAttribute('data-v'), ok = (v === 'alien') === !!it.alien;
          allOk = allOk && ok;
          ctx.record({ item: item, skills: skills, mode: 'decoding', correct: ok, assisted: false, chose: ok ? undefined : v, ms: Date.now() - t1, test: true, novel: !!it.alien || (ctx.isNovel ? ctx.isNovel(it.word) : false) });
          A().$$('.rl-bin', s.main).forEach(function (x) { x.disabled = true; if ((x.getAttribute('data-v') === 'alien') === !!it.alien) x.classList.add('reading-right'); });
          if (!ok) b.classList.add('reading-wrong');
          var key = ok ? (it.alien ? 'alien-yes-alien' : 'alien-yes-real') : (it.alien ? 'alien-was-alien' : 'alien-was-real');
          s.feedback(P[key]);
          talk([['p', key]].concat(it.alien ? [] : [['w', it.word]]));
          i++;
          var nb = s.button('reading-next rl-go', '<span aria-hidden="true">➜</span>', one);
          try { nb.focus({ preventScroll: true }); } catch (e) {}
        });
      });
      focusFirst(s.main.querySelector('.rl-bins'));
    }
    return s.done;
  }

  // ---------- Transfer check: an unfamiliar word ----------
  function transfer(stage, task, ctx) {
    var word = task.word, toks = tokensOf(word), choices = pictureChoices(word, ctx);
    if (choices) return slider(stage, { word: word, title: 'New word check', test: true, novel: true, noHelp: true }, ctx);
    var s = scaffold(stage, ctx, { kind: 'transfer', title: 'New word check', item: word, mode: 'receptive', test: true, novel: true, say: [['p', 'transfer-hear'], ['w', word]] });
    var opts = shuffle([word].concat(similarWords(word, ctx, 2)), seedOf(word));
    s.main.innerHTML = '<div class="rl-transfer"><button type="button" class="reading-card rl-hear" aria-label="Hear the word again"><span aria-hidden="true">🔊 ✨</span></button>' +
      '<div class="reading-row" role="group" aria-label="Words">' + opts.map(function (o) {
        return '<button type="button" class="reading-card rl-choice" data-v="' + esc(o) + '">' + wordHTML(o, tokensOf(o)) + '</button>';
      }).join('') + '</div></div>';
    A().on(s.main.querySelector('.rl-hear'), 'click', function () { talk([['w', word]]); });
    A().$$('.rl-choice', s.main).forEach(function (b) {
      A().on(b, 'click', function () {
        if (s.main.classList.contains('is-answered')) return;
        s.main.classList.add('is-answered');
        var v = b.getAttribute('data-v'), ok = v === word;
        ctx.record({ item: word, mode: 'receptive', correct: ok, assisted: false, chose: ok ? undefined : v, ms: s.ms(), test: true, novel: true });
        A().$$('.rl-choice', s.main).forEach(function (x) { x.disabled = true; if (x.getAttribute('data-v') === word) { x.classList.add('reading-right'); lightUp(x, toks.length); } });
        if (!ok) b.classList.add('reading-wrong');
        s.feedback(ok ? 'Yes! ' + word : 'This one says ' + word + '.');
        talk([['p', ok ? praiseId(word) : 'good-try-word'], ['w', word]]);
        s.next({ correct: ok, item: word });
      });
    });
    focusFirst(s.main);
    return s.done;
  }

  window.ReadingGames = {
    prompts: P, talk: talk, hush: hush, tokensOf: tokensOf, wordHTML: wordHTML, gText: gText, picture: picture,
    explorer: explorer, slider: slider, builder: builder, missing: missing, detective: detective, lab: lab,
    reveal: reveal, readDo: readDo, tricky: tricky, alien: alien, transfer: transfer
  };
})();
