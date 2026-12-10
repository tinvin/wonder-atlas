/* Scale explorer UI. Needs scale-core.js and its data, scale-data.js. Plain ES2017 for Safari 15.
   A large log-scale slider, a ruler of powers of ten, and tap navigation (smaller / bigger / ÷10 / ×10 / any checkpoint).
   Pictures are fixed-size symbols on purpose; real size is shown only by numbers and by position on the ruler.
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
    host.innerHTML =
      '<div class="scale-head"><h2 id="scale-title" tabindex="-1">Scale Explorer</h2>' +
      '<button type="button" class="btn primary scale-hear" id="scale-intro" aria-label="Hear how to play"><span aria-hidden="true">🔊</span></button>' +
      '<p class="scale-lead">Slide from the smallest thing we can measure to the whole universe. Every step to the right is bigger.</p></div>' +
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
      '<p class="scale-honest">Pictures are all drawn the same size on purpose. Only the numbers and the ruler show real size.</p>' +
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
      '<details class="scale-source"><summary>About this measurement</summary><p id="scale-note"></p><p id="scale-source"></p><p id="scale-say"></p>' +
        (checked ? '<p class="scale-checked">' + escape(checked) + '</p>' : '') + '</details>' +
      '<h3 class="scale-list-title" id="scale-list-title">All the checkpoints, smallest to biggest</h3>' +
      '<ol class="scale-list" id="scale-list" aria-labelledby="scale-list-title"></ol>' +
      '<div id="scale-status" class="sr" role="status"></div>';
    ['intro','card','icon','measure','name','size','alt','prev','person','ruler','ticks','marks','here','slider','listen','note','source','say','list','status',
     'smaller','bigger','down10','up10','person-go'].forEach(function (id) { nodes[id] = document.getElementById('scale-' + id); });
    nodes.list.innerHTML = cps.map(function (c, i) {
      return '<li><button type="button" class="scale-item" data-i="' + i + '"><span class="scale-item-icon" aria-hidden="true">' + c.icon + '</span>' +
        '<span class="scale-item-name">' + escape(c.name) + '</span><span class="scale-item-size">' + escape(core.sizeText(c)) + '</span>' +
        '<span class="scale-seen" aria-hidden="true"></span></button></li>';
    }).join('');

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
    built = true;
  }

  function pct(l) { return 50 + (l - log) / core.WINDOW_DECADES * 100; }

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
    nodes.icon.textContent = c.icon;
    nodes.measure.textContent = c.measure;
    nodes.name.textContent = c.name;
    nodes.size.textContent = core.sizeText(c);
    nodes.alt.textContent = c.alt ? c.alt.charAt(0).toUpperCase() + c.alt.slice(1) : '';
    nodes.prev.textContent = prev ? prev.text : 'This is the smallest checkpoint.';
    nodes.person.textContent = person.text;
    nodes.note.textContent = c.note || '';
    nodes.source.textContent = 'Source: ' + c.source;
    nodes.say.textContent = 'Narration: ' + c.say;
    nodes.listen.setAttribute('aria-label', 'Listen to ' + c.name);
    Array.prototype.forEach.call(nodes.list.querySelectorAll('.scale-item'), function (b, i) {
      b.classList.toggle('is-current', i === current);
      if (i === current) b.setAttribute('aria-current', 'true'); else b.removeAttribute('aria-current');
      b.querySelector('.scale-seen').textContent = progress.seen.indexOf(cps[i].id) >= 0 ? '✓' : '';
    });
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
    if (changed || settle) renderCard();
    nodes.measure.textContent = (exact ? '' : 'Closest checkpoint · ') + cps[i].measure;
    nodes.card.classList.toggle('is-between', !exact);
    renderRuler();
    nodes.smaller.disabled = log <= core.logOf(cps[0].meters) + 0.02;
    nodes.bigger.disabled = log >= core.logOf(cps[cps.length - 1].meters) - 0.02;
    nodes.down10.disabled = log <= core.LOG_MIN + 0.001;
    nodes.up10.disabled = log >= core.LOG_MAX - 0.001;
    if (settle && exact) {
      nodes.status.textContent = cps[i].name + ', ' + core.sizeText(cps[i]) + '.';
      if (progress.seen.indexOf(cps[i].id) < 0) { progress.seen.push(cps[i].id); renderCard(); }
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
    // Opening the explorer (a tap on its link) says how to play.
    say('scale-ui-intro');
    window.scrollTo(0, 0);
    nodes.card.parentNode.querySelector('#scale-title').focus({ preventScroll: true });
  }
  window.WonderScale = { route: route, progress: function () { return progress; } };
})();
