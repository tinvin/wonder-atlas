/* Scale explorer UI. Needs scale-core.js and its data, scale-data.js. Plain ES2017 for Safari 15.
   For children who cannot read yet: a stage with the current thing as a big picture and the one before it drawn
   to scale beside it, big picture buttons for the smaller and bigger neighbours, a big slider that zooms through
   every checkpoint, and a row of every picture. The pictures are real photos where one exists (credited on screen), else drawings from scale-art.js.
   Grown-ups open 'Numbers' for the log-scale slider, the ruler of powers of ten, sizes and sources.
   Narration plays recorded clips only (dist/feature-voice.js): 'scale-<id>' for each checkpoint, recorded by the
   publisher from the checkpoint's name and words, and the page's own lines. The page says what it is when it opens
   and every move says where it landed. There is no device voice: a missing clip is a release error, reported in the
   console.
   Progress is a small versioned object in localStorage; storage errors fall back to memory. */
(function () {
  'use strict';
  var core = window.ScaleCore;
  var host = document.getElementById('scale-explorer');
  // The code ships with the shell; without its data (an older release or a rollback) there is nothing to show.
  if (!core || !host || !core.checkpoints || !core.checkpoints.length) return;

  var cps = core.checkpoints;
  // A real photo when the checkpoint has one (c.photo.file, a media path in the release, with its credit);
  // otherwise, and whenever a photo fails to load (offline, missing), the drawing from scale-art.js, and
  // without that the data's emoji. Things too small to photograph (a proton, an atom) keep their drawing.
  var art = window.ScaleArt;
  function drawing(c, cls) {
    return art ? art.svg(c, cls) : '<span class="scale-art scale-art-emoji' + (cls ? ' ' + cls : '') + '">' + escape(c.icon) + '</span>';
  }
  function photoOf(c) { return c && c.photo && /^media\/[a-z0-9][a-z0-9/_.-]*\.(?:webp|jpe?g|png|avif)$/.test(c.photo.file || '') ? c.photo : null; }
  function pic(c, cls) {
    var photo = photoOf(c);
    if (!photo) return drawing(c, cls);
    return '<span class="scale-art scale-photo' + (cls ? ' ' + cls : '') + '" data-id="' + escape(c.id) + '"><img src="' + escape(photo.file) +
      '" alt="" decoding="async" draggable="false"></span>';
  }
  function creditOf(c) { var photo = photoOf(c); return photo && photo.credit ? 'Photo: ' + photo.credit : ''; }
  var progress, built = false;
  function load() {
    var raw = null;
    try { raw = localStorage.getItem(core.STORAGE_KEY); } catch (e) {}
    progress = core.migrate(raw);
  }
  function save() { try { localStorage.setItem(core.STORAGE_KEY, JSON.stringify(progress)); } catch (e) {} }
  load();

  var log = progress.log;
  var current = -1;        // index of the checkpoint shown in the card
  var nodes = {};
  var escape = function (v) {
    return String(v == null ? '' : v).replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  };

  // Narration: recorded clips through the shared narrator (FeatureVoice), so it never plays over a story or card.
  var voice = window.FeatureVoice;
  function say() {
    if (voice) voice.play(Array.prototype.slice.call(arguments));
    else if (window.console) console.error('Wonder Atlas: no recorded narration for ' + arguments[0]);
  }
  function quiet() { if (voice) voice.stop(); }
  function clipOf(c) { return voice ? voice.scaleClip(c) : 'scale-' + c.id; }
  // The measurement review (ScaleCore.review, from the data) says when a person checked the facts.
  var checked = core.reviewedText ? core.reviewedText(core.review) : '';

  function build() {
    var max = core.SLIDER_MAX;
    // Children first: a stage with the thing as a big picture and the one before it drawn to scale beside
    // it, two big picture buttons (the smaller and the bigger neighbour), a row of every picture, and
    // Listen / Me. Nothing on it needs reading. Numbers, ruler, slider and sources are under 'Numbers'.
    host.innerHTML =
      '<div class="scale-head"><h2 id="scale-title" tabindex="-1">Scale Explorer</h2>' +
      '<button type="button" class="btn primary scale-hear" id="scale-intro" aria-label="Hear how to play"><span aria-hidden="true">🔊</span></button></div>' +
      '<div class="scale-kid">' +
        '<button type="button" class="scale-go scale-go-down" id="scale-go-down"><span class="scale-go-arrow" aria-hidden="true">◀</span><span class="scale-go-pic" id="scale-go-down-pic" aria-hidden="true"></span></button>' +
        '<div class="scale-stage" id="scale-stage" aria-hidden="true">' +
          '<span class="scale-stage-small" id="scale-stage-small"></span>' +
          '<span class="scale-stage-big" id="scale-stage-big"></span>' +
        '</div>' +
        '<button type="button" class="scale-go scale-go-up" id="scale-go-up"><span class="scale-go-pic" id="scale-go-up-pic" aria-hidden="true"></span><span class="scale-go-arrow" aria-hidden="true">▶</span></button>' +
      '</div>' +
      '<div class="scale-kid-slide" id="scale-kid-slide">' +
        '<span class="scale-kid-end" aria-hidden="true">' + pic(cps[0]) + '</span>' +
        '<div class="scale-kid-track">' +
          '<div class="scale-kid-dots" id="scale-kid-dots" aria-hidden="true"></div>' +
          '<input type="range" id="scale-kid-slider" class="scale-kid-slider" min="0" max="' + (cps.length - 1) * KID_STEPS + '" step="1" value="0" aria-label="Slide from the smallest to the biggest">' +
          '<span class="scale-kid-thumb" id="scale-kid-thumb" aria-hidden="true"></span>' +
        '</div>' +
        '<span class="scale-kid-end" aria-hidden="true">' + pic(cps[cps.length - 1]) + '</span>' +
      '</div>' +
      '<p class="scale-kid-name" id="scale-kid-name"></p>' +
      '<p class="scale-credit" id="scale-kid-credit"></p>' +
      '<div class="scale-kid-tools">' +
        '<button type="button" class="btn primary scale-kid-listen" id="scale-kid-listen"><span aria-hidden="true">🔊</span></button>' +
        '<button type="button" class="btn scale-kid-me" id="scale-kid-me" aria-label="Back to a person"><span aria-hidden="true">🧍</span></button>' +
      '</div>' +
      '<ol class="scale-trail" id="scale-trail" aria-label="Everything, from the smallest to the biggest"></ol>' +
      '<details class="scale-grownup"><summary><span aria-hidden="true">🔢</span> Numbers</summary>' +
      '<p class="scale-lead">Slide from the smallest thing we can measure to the whole universe. Every step to the right is bigger. ' +
        'The small picture beside the big one is drawn to scale; when it is too small to see, a ring shows where it is.</p>' +
      '<div class="scale-card" id="scale-card" aria-live="off">' +
        '<div class="scale-icon" id="scale-icon" aria-hidden="true"></div>' +
        '<div class="scale-card-text">' +
          '<p class="scale-measure" id="scale-measure"></p>' +
          '<h3 class="scale-name" id="scale-name"></h3>' +
          '<p class="scale-size" id="scale-size"></p>' +
          '<p class="scale-alt" id="scale-alt"></p>' +
        '</div>' +
      '</div>' +
      '<p class="scale-compare" id="scale-prev"></p><p class="scale-compare" id="scale-person"></p>' +
      '<div class="scale-ruler" id="scale-ruler" aria-hidden="true"><div class="scale-axis"></div><div id="scale-ticks"></div><div id="scale-marks"></div><div class="scale-needle"></div></div>' +
      '<div class="scale-reading"><span id="scale-here"></span></div>' +
      '<div class="scale-controls">' +
        '<button type="button" class="btn scale-step" id="scale-smaller" aria-label="Go to the next smaller checkpoint"><span aria-hidden="true">‹</span> Smaller</button>' +
        '<button type="button" class="btn scale-step" id="scale-down10" aria-label="Ten times smaller">÷ 10</button>' +
        '<button type="button" class="btn scale-step" id="scale-up10" aria-label="Ten times bigger">× 10</button>' +
        '<button type="button" class="btn scale-step" id="scale-bigger" aria-label="Go to the next bigger checkpoint">Bigger <span aria-hidden="true">›</span></button>' +
      '</div>' +
      '<div class="scale-slider-wrap"><label class="sr" for="scale-slider">Size, from the smallest to the largest</label>' +
        '<input type="range" id="scale-slider" class="scale-slider" min="0" max="' + max + '" step="1" value="0">' +
        '<div class="scale-slider-ends" aria-hidden="true"><span>Smallest</span><span>Biggest</span></div></div>' +
      '<div class="scale-tools"><button type="button" class="btn primary scale-listen" id="scale-listen"><span aria-hidden="true">🔊</span> Listen</button>' +
        '<button type="button" class="btn" id="scale-person-go">🧍 Back to me</button></div>' +
      '<div class="scale-source"><p id="scale-note"></p><p id="scale-source"></p><p id="scale-credit"></p><p id="scale-say"></p>' +
        (checked ? '<p class="scale-checked">' + escape(checked) + '</p>' : '') + '</div>' +
      '<h3 class="scale-list-title" id="scale-list-title">All the checkpoints, smallest to biggest</h3>' +
      '<ol class="scale-list" id="scale-list" aria-labelledby="scale-list-title"></ol>' +
      '</details>' +
      '<div id="scale-status" class="sr" role="status"></div>';
    ['intro','card','icon','measure','name','size','alt','prev','person','ruler','ticks','marks','here','slider','listen','note','source','say','list','status',
     'smaller','bigger','down10','up10','person-go','go-down','go-up','go-down-pic','go-up-pic','stage','stage-small','stage-big','kid-name',
     'kid-listen','kid-me','trail','kid-slider','kid-thumb','kid-dots','kid-credit','credit'].forEach(function (id) { nodes[id] = document.getElementById('scale-' + id); });
    // A quiet report control for the checkpoint on screen (see feedback.js).
    if (window.AtlasReport) nodes.card.appendChild(window.AtlasReport.button(function () {
      var c = cps[current];
      return c ? { kind: 'scale', id: c.id, title: c.name, text: [c.measure, core.sizeText(c), c.say, c.note, creditOf(c)].filter(Boolean).join(' ') } : null;
    }, { noun: 'checkpoint', className: 'report-corner' }));
    nodes.list.innerHTML = cps.map(function (c, i) {
      return '<li><button type="button" class="scale-item" data-i="' + i + '"><span class="scale-item-icon" aria-hidden="true">' + pic(c) + '</span>' +
        '<span class="scale-item-name">' + escape(c.name) + '</span><span class="scale-item-size">' + escape(core.sizeText(c)) + '</span>' +
        '<span class="scale-seen" aria-hidden="true"></span></button></li>';
    }).join('');

    nodes.trail.innerHTML = cps.map(function (c, i) {
      return '<li><button type="button" class="scale-trail-item" data-i="' + i + '" aria-label="' + escape(c.name) + '">' +
        '<span class="scale-trail-pic" aria-hidden="true">' + pic(c) + '</span><span class="scale-trail-seen" aria-hidden="true"></span></button></li>';
    }).join('');
    var me = cps.filter(function (c) { return c.id === 'person'; })[0];
    if (me && art && art.has(me.id)) nodes['kid-me'].innerHTML = '<span class="scale-kid-me-pic" aria-hidden="true">' + pic(me) + '</span>';
    nodes['kid-dots'].innerHTML = cps.map(function (c, i) {
      return '<i style="left:' + (i / (cps.length - 1) * 100).toFixed(3) + '%"></i>';
    }).join('');
    var jump = function (i) { setLog(core.logOf(cps[i].meters), true, true); };
    // The children's slider: one stop per checkpoint, smooth in between. Dragging zooms the stage
    // live; letting go lands on the closest checkpoint and says its name. Arrow keys move one
    // checkpoint at a time, so they never get stuck between two.
    var kid = nodes['kid-slider'], kidFrom = -1, kidPointer = false;
    kid.addEventListener('pointerdown', function () { kidPointer = kidDragging = true; kidFrom = current; });
    kid.addEventListener('input', function () {
      if (kidFrom < 0) kidFrom = current;
      kidDragging = true;
      setLog(logAt(Number(kid.value) / KID_STEPS), false);
    });
    kid.addEventListener('change', function () {
      var p = Number(kid.value) / KID_STEPS, i = Math.round(p);
      // A small step without a finger or mouse (VoiceOver swipes) moves a whole checkpoint that way.
      if (!kidPointer && i === kidFrom && p !== kidFrom) i = Math.max(0, Math.min(cps.length - 1, kidFrom + (p > kidFrom ? 1 : -1)));
      kidDragging = kidPointer = false;
      motion = kidFrom >= 0 && i > kidFrom ? 'grow' : kidFrom >= 0 && i < kidFrom ? 'shrink' : '';
      kidFrom = -1;
      jump(i);
    });
    kid.addEventListener('keydown', function (event) {
      var to = { ArrowLeft: current - 1, ArrowDown: current - 1, PageDown: current - 1, ArrowRight: current + 1, ArrowUp: current + 1, PageUp: current + 1,
        Home: 0, End: cps.length - 1 }[event.key];
      if (to === undefined) return;
      event.preventDefault();
      to = Math.max(0, Math.min(cps.length - 1, to));
      if (to === current) return;
      motion = to > current ? 'grow' : 'shrink';
      jump(to);
    });
    nodes['go-down'].addEventListener('click', function () { if (current > 0) { motion = 'shrink'; jump(current - 1); } });
    nodes['go-up'].addEventListener('click', function () { if (current < cps.length - 1) { motion = 'grow'; jump(current + 1); } });
    nodes['kid-listen'].addEventListener('click', function () { say(clipOf(cps[current])); });
    nodes['kid-me'].addEventListener('click', function () { setLog(core.logOf(core.PERSON), true, true); });
    nodes.trail.addEventListener('click', function (event) {
      var b = event.target.closest('.scale-trail-item');
      if (!b) return;
      var i = Number(b.getAttribute('data-i'));
      motion = i > current ? 'grow' : i < current ? 'shrink' : '';
      jump(i);
    });
    nodes.slider.addEventListener('input', function () { setLog(core.sliderToLog(Number(nodes.slider.value)), false); });
    // Only a finger or mouse release snaps to a close checkpoint. Arrow keys (and VoiceOver swipes) also
    // fire 'change' after every small step, and snapping those back would trap them on a checkpoint.
    var dragging = false;
    nodes.slider.addEventListener('pointerdown', function () { dragging = true; });
    nodes.slider.addEventListener('change', function () {
      var i = core.nearest(log), snap = dragging;
      dragging = false;
      if (snap && Math.abs(core.logOf(cps[i].meters) - log) <= 0.25) setLog(core.logOf(cps[i].meters), true, true);
      else setLog(log, true, snap);
    });
    // Every tap says where it landed: the checkpoint's own clip, or 'ten times bigger/smaller' between them.
    nodes.smaller.addEventListener('click', function () { setLog(core.logOf(cps[core.neighbour(log, -1)].meters), true, true); });
    nodes.bigger.addEventListener('click', function () { setLog(core.logOf(cps[core.neighbour(log, 1)].meters), true, true); });
    nodes.down10.addEventListener('click', function () { setLog(log - 1, true, 'scale-ui-smaller'); });
    nodes.up10.addEventListener('click', function () { setLog(log + 1, true, 'scale-ui-bigger'); });
    nodes['person-go'].addEventListener('click', function () { setLog(core.logOf(core.PERSON), true, true); });
    nodes.listen.addEventListener('click', function () { say(clipOf(cps[current])); });
    nodes.intro.addEventListener('click', function () { say('scale-ui-intro'); });
    nodes.list.addEventListener('click', function (event) {
      var b = event.target.closest('.scale-item');
      if (b) setLog(core.logOf(cps[Number(b.getAttribute('data-i'))].meters), true, true);
    });
    nodes.marks.addEventListener('click', function (event) {
      var b = event.target.closest('.scale-mark');
      if (b) setLog(core.logOf(cps[Number(b.getAttribute('data-i'))].meters), true, true);
    });
    // A photo that cannot load (offline, not yet published) is swapped for the drawing. 'error' does
    // not bubble, so listen while it travels down.
    host.addEventListener('error', function (event) {
      var img = event.target, box = img && img.tagName === 'IMG' && img.parentNode;
      if (!box || !box.classList || !box.classList.contains('scale-photo')) return;
      var c = cps.filter(function (x) { return x.id === box.getAttribute('data-id'); })[0];
      if (!c) return;
      var keep = box.className.replace(/\bscale-art\b|\bscale-photo\b/g, '').trim(), wrap = document.createElement('span');
      wrap.innerHTML = drawing(c, keep);
      box.parentNode.replaceChild(wrap.firstChild, box);
    }, true);
    built = true;
  }

  function pct(l) { return 50 + (l - log) / core.WINDOW_DECADES * 100; }

  // The children's slider counts checkpoints, not powers of ten: position p (0 … last index, with
  // fractions in between) maps to a size between two neighbouring checkpoints, and back.
  var KID_STEPS = 20, kidDragging = false;
  function logAt(p) {
    var i = Math.max(0, Math.min(cps.length - 2, Math.floor(p))), t = Math.max(0, Math.min(1, p - i));
    if (cps.length < 2) return core.logOf(cps[0].meters);
    return core.logOf(cps[i].meters) + t * (core.logOf(cps[i + 1].meters) - core.logOf(cps[i].meters));
  }
  function placeOf(l) {
    var last = cps.length - 1;
    if (l <= core.logOf(cps[0].meters)) return 0;
    for (var i = 0; i < last; i++) {
      var a = core.logOf(cps[i].meters), b = core.logOf(cps[i + 1].meters);
      if (l <= b) return i + (l - a) / (b - a);
    }
    return last;
  }
  function renderKidSlider() {
    var kid = nodes['kid-slider'], c = cps[current];
    if (!kidDragging) kid.value = String(Math.round(placeOf(log) * KID_STEPS));
    var share = Number(kid.value) / (Number(kid.max) || 1);
    // Keep the picture over the native thumb, which travels THUMB px less than the full width.
    nodes['kid-thumb'].style.left = 'calc(' + (share * 100).toFixed(3) + '% + ' + ((0.5 - share) * KID_THUMB).toFixed(1) + 'px)';
    if (nodes['kid-thumb'].getAttribute('data-id') !== c.id) {
      nodes['kid-thumb'].innerHTML = pic(c);
      nodes['kid-thumb'].setAttribute('data-id', c.id);
    }
    kid.setAttribute('aria-valuetext', c.name);
  }
  var KID_THUMB = 64;

  function renderRuler() {
    var half = core.WINDOW_DECADES / 2 + 0.6, ticks = '', marks = '', lo = Math.ceil(log - half), hi = Math.floor(log + half);
    for (var n = lo; n <= hi; n++) {
      var si = n >= -15 && n <= 3 && n % 3 === 0 ? '<span class="scale-tick-si">' + core.formatLength(Math.pow(10, n)).text + '</span>' : '';
      ticks += '<span class="scale-tick" style="left:' + pct(n).toFixed(2) + '%"><i></i><b>' + core.power(n) + ' m</b>' + si + '</span>';
    }
    cps.forEach(function (c, i) {
      var l = core.logOf(c.meters);
      if (Math.abs(l - log) > half) return;
      marks += '<button type="button" class="scale-mark' + (i === current ? ' is-current' : '') + (i % 2 ? ' is-low' : '') + '" data-i="' + i +
        '" style="left:' + pct(l).toFixed(2) + '%" tabindex="-1"><span class="scale-mark-dot"></span><span class="scale-mark-name">' + escape(c.name) + '</span></button>';
    });
    nodes.ticks.innerHTML = ticks;
    nodes.marks.innerHTML = marks;
  }

  function renderCard() {
    var c = cps[current], prev = core.versusPrevious(current), person = core.versusPerson(c);
    nodes.icon.innerHTML = pic(c);
    nodes.measure.textContent = c.measure;
    nodes.name.textContent = c.name;
    nodes.size.textContent = core.sizeText(c);
    nodes.alt.textContent = c.alt ? c.alt.charAt(0).toUpperCase() + c.alt.slice(1) : '';
    nodes.prev.textContent = prev ? prev.text : 'This is the smallest checkpoint.';
    nodes.person.textContent = person.text;
    nodes.note.textContent = c.note || '';
    nodes.source.textContent = 'Source: ' + c.source;
    nodes.credit.textContent = creditOf(c);
    nodes.say.textContent = 'Narration: ' + c.say;
    nodes.listen.setAttribute('aria-label', 'Listen to ' + c.name);
    if (window.AtlasReport) window.AtlasReport.refresh();
    Array.prototype.forEach.call(nodes.list.querySelectorAll('.scale-item'), function (b, i) {
      b.classList.toggle('is-current', i === current);
      if (i === current) b.setAttribute('aria-current', 'true'); else b.removeAttribute('aria-current');
      b.querySelector('.scale-seen').textContent = progress.seen.indexOf(cps[i].id) >= 0 ? '✓' : '';
    });
  }

  // The stage: the thing big, and the one before it at its true size next to it. Anything drawn
  // smaller than SPECK px gets a ring so a child can find it; below DOT px it is a dot.
  var BIG = 1, SPECK = 26, DOT = 5, motion = '';
  function bigPx() { return nodes.stage.clientHeight ? Math.min(nodes.stage.clientHeight * 0.66, 200) : 160; }
  function renderStage() {
    var c = cps[current], p = current > 0 ? cps[current - 1] : null, n = current < cps.length - 1 ? cps[current + 1] : null;
    var big = bigPx() * BIG;
    nodes['stage-big'].innerHTML = pic(c);
    nodes['stage-big'].style.width = nodes['stage-big'].style.height = nodes['stage-big'].style.fontSize = Math.round(big) + 'px';
    var small = nodes['stage-small'];
    if (p) {
      var px = big / (c.meters / p.meters);
      small.className = 'scale-stage-small' + (px < SPECK ? ' is-speck' : '') + (px < DOT ? ' is-dot' : '');
      small.innerHTML = px < DOT ? '<i></i>' : '<b style="width:' + px.toFixed(2) + 'px;height:' + px.toFixed(2) + 'px;font-size:' + px.toFixed(2) + 'px">' + pic(p) + '</b>';
      small.hidden = false;
    } else small.hidden = true;
    nodes['go-down'].disabled = !p;
    nodes['go-up'].disabled = !n;
    nodes['go-down-pic'].innerHTML = p ? pic(p) : '';
    nodes['go-up-pic'].innerHTML = n ? pic(n) : '';
    nodes['go-down'].setAttribute('aria-label', p ? 'Smaller: ' + p.name : 'This is the smallest');
    nodes['go-up'].setAttribute('aria-label', n ? 'Bigger: ' + n.name : 'This is the biggest');
    nodes['kid-name'].textContent = c.name;
    nodes['kid-credit'].textContent = creditOf(c);
    nodes['kid-listen'].setAttribute('aria-label', 'Listen to ' + c.name);
    var items = nodes.trail.querySelectorAll('.scale-trail-item');
    Array.prototype.forEach.call(items, function (b, i) {
      b.classList.toggle('is-current', i === current);
      if (i === current) b.setAttribute('aria-current', 'true'); else b.removeAttribute('aria-current');
      b.querySelector('.scale-trail-seen').textContent = progress.seen.indexOf(cps[i].id) >= 0 ? '⭐' : '';
    });
    var on = items[current];
    if (on) nodes.trail.scrollLeft = on.parentNode.offsetLeft - (nodes.trail.clientWidth - on.parentNode.offsetWidth) / 2;
    if (motion) {
      var stage = nodes.stage, kind = motion;
      stage.classList.remove('is-grow', 'is-shrink');
      void stage.offsetWidth; // restart the animation
      stage.classList.add('is-' + kind);
      motion = '';
    }
  }

  // "between Honeybee and A person", or '' beyond the ends.
  function between() {
    var lo = core.neighbour(log, -1), hi = core.neighbour(log, 1);
    return lo !== hi && core.logOf(cps[lo].meters) < log && core.logOf(cps[hi].meters) > log ? 'between ' + cps[lo].name + ' and ' + cps[hi].name : '';
  }

  // Move to a position on the log scale. `settle` is true for taps and releases, which count as visiting.
  // `speak` (a tap): true says the checkpoint landed on, or the line between checkpoints; a clip id is
  // said when the move lands between checkpoints.
  function setLog(next, settle, speak) {
    log = core.clampLog(next);
    var i = core.nearest(log), changed = i !== current;
    current = i;
    var v = core.logToSlider(log);
    if (Number(nodes.slider.value) !== v) nodes.slider.value = String(v);
    var here = core.formatLength(Math.pow(10, log), 2).text;
    var exact = Math.abs(core.logOf(cps[i].meters) - log) < 0.03;
    var where = exact ? cps[i].name : Math.abs(core.logOf(cps[i].meters) - log) <= 0.5 ? 'near ' + cps[i].name : between();
    nodes.here.textContent = 'You are looking at ' + here + (where ? ' — ' + where : '');
    if (changed) quiet();
    if (speak) say(exact ? clipOf(cps[i]) : typeof speak === 'string' ? speak : 'scale-ui-between');
    nodes.slider.setAttribute('aria-valuetext', here + (where ? ', ' + where : ''));
    if (changed || settle) { renderCard(); renderStage(); }
    nodes.measure.textContent = (exact ? '' : 'Closest checkpoint · ') + cps[i].measure;
    nodes.card.classList.toggle('is-between', !exact);
    renderRuler();
    renderKidSlider();
    nodes.smaller.disabled = log <= core.logOf(cps[0].meters) + 0.02;
    nodes.bigger.disabled = log >= core.logOf(cps[cps.length - 1].meters) - 0.02;
    nodes.down10.disabled = log <= core.LOG_MIN + 0.001;
    nodes.up10.disabled = log >= core.LOG_MAX - 0.001;
    if (settle && exact) {
      nodes.status.textContent = cps[i].name + ', ' + core.sizeText(cps[i]) + '.';
      if (progress.seen.indexOf(cps[i].id) < 0) { progress.seen.push(cps[i].id); renderCard(); renderStage(); }
    }
    progress.log = log;
    save();
  }

  // Called by the atlas router on every route change.
  function route(open) {
    var was = !host.hidden;
    host.hidden = !open;
    // Leaving the explorer stops its narration (and only then: the router calls this on every route change).
    if (!open) { if (was) quiet(); return; }
    if (!built) build();
    setLog(progress.log, false);
    renderStage(); // the stage's size is known only once the explorer is shown
    // Opening the explorer (a tap on its link) says how to play.
    say('scale-ui-intro');
    window.scrollTo(0, 0);
    document.getElementById('scale-title').focus({ preventScroll: true });
  }
  window.WonderScale = { route: route, progress: function () { return progress; } };
})();
