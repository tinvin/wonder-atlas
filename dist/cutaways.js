/* Interactive cutaways: a reusable hotspot and layered-diagram viewer. Needs cutaway-core.js and its
   data, cutaway-data.js.
   Routes: #cutaways (choose a picture) and #cutaways/<id> (explore one).
   Plain ES2017 for Safari 15. Hotspots are real buttons placed with percentages of the picture,
   so they stay on their part at any size; the same parts are also listed as buttons under the
   picture for screen readers, switch control and anyone who prefers a list.
   Narration plays only prerecorded clips (dist/feature-voice.js; the publisher records a clip for every
   line, and the frontend deploy waits for it). Children who cannot read hear every screen: the hub and
   each picture's intro play when they open, and every part, step, layer and button says what it did.
   There is no device voice: a missing clip is a release error, reported in the console.
   How-it-works pictures (how-it-works-data.js) add a pull-apart view, numbered steps that light
   up their parts, and a reset button. */
(function () {
  'use strict';
  var core = window.CutawayCore;
  var host = document.getElementById('cutaways');
  // The code ships with the shell; without its data (an older release or a rollback) there is nothing to show.
  if (!core || !host || !core.pilots || !core.pilots.length) return;

  var player = document.getElementById('narrator');
  var pilot = null;
  var layers = {};
  var selected = -1;
  var current = -1; // the step showing, or -1
  var apart = false;
  var memory = {};

  function escape(v) {
    return String(v == null ? '' : v).replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  }
  function el(selector) { return host.querySelector(selector); }
  function all(selector) { return Array.prototype.slice.call(host.querySelectorAll(selector)); }

  // ---- narration ----
  // say() plays recorded lines in turn through the shared narrator; a newer say() or quiet() replaces them.
  var voice = window.FeatureVoice;
  function say() {
    if (voice) voice.play(Array.prototype.slice.call(arguments));
    else if (window.console) console.error('Wonder Atlas: no recorded narration for ' + arguments[0]);
  }
  function quiet() { if (voice) voice.stop(); }

  // ---- hub ----
  function tiles(list, labelledby) {
    return '<ul class="cutaway-hub" aria-labelledby="' + labelledby + '">' + list.map(function (p) {
      return '<li><a class="cutaway-tile" href="#cutaways/' + escape(p.id) + '">' + core.svg(p, 'cutaway-thumb') +
        '<span class="cutaway-tile-text"><span class="cutaway-kicker">' + escape(p.kicker) + '</span>' +
        '<span class="cutaway-tile-title">' + escape(p.title) + '</span></span></a></li>';
    }).join('') + '</ul>';
  }
  function renderHub() {
    pilot = null;
    var machines = core.pilots.filter(core.isMechanism);
    var cutaways = core.pilots.filter(function (p) { return !core.isMechanism(p); });
    host.innerHTML =
      '<div class="cutaway-head"><h2 id="cutaways-title" class="cutaway-h" tabindex="-1">Cutaways</h2>' +
      '<button type="button" class="btn primary cutaway-hear" id="cutaway-hub-listen" aria-label="Listen"><span aria-hidden="true">🔊</span></button></div>' +
      '<p class="cutaway-lead">Slice things open and look inside. Pick a picture to explore.</p>' +
      tiles(cutaways, 'cutaways-title') +
      (machines.length ? '<h3 class="cutaway-hub-title" id="cutaways-machines">How it works</h3>' +
        '<p class="cutaway-lead">Pull machines apart and follow their steps, one at a time.</p>' + tiles(machines, 'cutaways-machines') : '');
    var hubLines = machines.length ? ['cutaway-ui-hub', 'cutaway-ui-machines'] : ['cutaway-ui-hub'];
    el('#cutaway-hub-listen').addEventListener('click', function () { say.apply(null, hubLines); });
    say.apply(null, hubLines);
    // Thumbnails show each picture as it first opens, e.g. the lock's pins drawn once, not in both positions.
    all('.cutaway-tile').forEach(function (tile) {
      var p = core.find(decodeURIComponent(tile.getAttribute('href').slice('#cutaways/'.length)));
      var state = p ? core.initialLayers(p) : {};
      Array.prototype.forEach.call(tile.querySelectorAll('[data-cutaway-layer]'), function (g) {
        g.style.display = core.layerOn(g.getAttribute('data-cutaway-layer'), state) ? '' : 'none';
      });
    });
  }

  // ---- viewer ----
  function visibleSpots() {
    return pilot.hotspots.map(function (h, i) { return i; }).filter(function (i) { return core.visible(pilot.hotspots[i], layers); });
  }

  function renderViewer(p) {
    pilot = p;
    layers = memory[p.id] || core.initialLayers(p);
    memory[p.id] = layers;
    selected = -1;
    current = -1;
    apart = false;
    var vb = p.viewBox;
    var mechanism = core.isMechanism(p);
    var dots = p.hotspots.map(function (h, i) {
      return '<button type="button" class="cutaway-dot" data-spot="' + i + '"' +
        ' aria-label="' + escape(h.label) + '" aria-pressed="false" aria-describedby="cutaway-hint"><span aria-hidden="true">' + (i + 1) + '</span></button>';
    }).join('');
    var leaders = '<svg class="cutaway-leaders" viewBox="0 0 ' + vb[0] + ' ' + vb[1] + '" preserveAspectRatio="xMidYMid meet" aria-hidden="true" focusable="false">' +
      p.hotspots.map(function (h, i) {
        if (h.tx === undefined) return '';
        return '<g data-leader="' + i + '"><line/><circle r="7"/></g>';
      }).join('') + '</svg>';
    var tools = mechanism ? (core.canPullApart(p) ? '<button type="button" class="btn cutaway-layer" id="cutaway-apart" aria-pressed="false">' +
        '<span class="cutaway-check" aria-hidden="true"></span>Pull it apart</button>' : '') +
      '<button type="button" class="btn" id="cutaway-reset">↺ Reset</button>' : '';
    var steps = mechanism ? '<h3 class="cutaway-parts-title" id="cutaway-steps-title">Step by step</h3>' +
      '<ol class="cutaway-steps" aria-labelledby="cutaway-steps-title">' + p.steps.map(function (st, i) {
        return '<li><button type="button" class="btn cutaway-step" data-step="' + i + '" aria-pressed="false">' +
          '<span class="cutaway-part-number" aria-hidden="true">' + (i + 1) + '</span>' +
          '<span class="sr">Step ' + (i + 1) + ': </span>' + escape(st.title) + '</button></li>';
      }).join('') + '</ol>' : '';
    var toggles = (p.layers || []).map(function (l) {
      return '<button type="button" class="btn cutaway-layer" data-layer="' + escape(l.id) + '" aria-pressed="false">' +
        '<span class="cutaway-check" aria-hidden="true"></span>' + escape(l.label) + '</button>';
    }).join('');
    var parts = p.hotspots.map(function (h, i) {
      return '<li data-part="' + i + '"><button type="button" class="btn cutaway-part" data-spot="' + i + '" aria-pressed="false">' +
        '<span class="cutaway-part-number" aria-hidden="true">' + (i + 1) + '</span>' + escape(h.label) + '</button></li>';
    }).join('');
    var sources = p.sources.map(function (s) {
      return '<li><a href="' + escape(s.url) + '" target="_blank" rel="noopener noreferrer">' + escape(s.title) + '</a></li>';
    }).join('');
    host.innerHTML =
      '<nav class="cutaway-crumbs" aria-label="Location"><a class="btn" href="#cutaways"><span aria-hidden="true">‹</span> All cutaways</a></nav>' +
      '<div class="cutaway-head"><div><span class="cutaway-kicker">' + escape(p.kicker) + '</span>' +
      '<h2 id="cutaways-title" class="cutaway-h" tabindex="-1">' + escape(p.title) + '</h2></div>' +
      '<button type="button" class="btn primary cutaway-hear" id="cutaway-listen" aria-label="Listen"><span aria-hidden="true">🔊</span></button></div>' +
      '<p class="cutaway-lead">' + escape(p.intro) + '</p>' +
      (toggles || tools ? '<div class="cutaway-layers" role="group" aria-label="Change the picture">' + toggles + tools + '</div>' : '') +
      '<div class="cutaway-body"><figure class="cutaway-stage">' +
      '<div class="cutaway-frame" role="img" aria-label="' + escape(p.alt) + '">' + core.svg(p) + '</div>' +
      leaders + '<div class="cutaway-dots">' + dots + '</div>' +
      '</figure>' +
      '<p id="cutaway-hint" class="sr">Opens the details for this part.</p>' +
      '<section class="cutaway-detail" aria-live="polite" aria-labelledby="cutaway-detail-title">' +
      '<h3 id="cutaway-detail-title" class="cutaway-detail-title"></h3>' +
      '<p id="cutaway-detail-text" class="cutaway-detail-text"></p>' +
      '<div class="cutaway-actions"><button type="button" class="btn" id="cutaway-back" hidden>‹ Back</button>' +
      '<button type="button" class="btn" id="cutaway-replay" hidden>↻ Hear it again</button>' +
      '<button type="button" class="btn primary" id="cutaway-next"></button></div></section></div>' +
      steps +
      '<h3 class="cutaway-parts-title" id="cutaway-parts-title">Parts</h3>' +
      '<ol class="cutaway-parts" aria-labelledby="cutaway-parts-title">' + parts + '</ol>' +
      '<details class="cutaway-sources"><summary>Sources &amp; picture notes</summary><ul>' + sources + '</ul>' +
      '<p>Picture: an original drawing made for Wonder Atlas. Parts are simplified and not drawn to scale.</p>' +
      (core.reviewed(p) ? '<p>Facts checked ' + escape(String(p.review.at).slice(0, 10)) + '.</p>' : '') + '</details>';
    // A quiet report control for the drawing and the part or step on screen (see feedback.js).
    if (window.AtlasReport) el('.cutaway-detail').appendChild(window.AtlasReport.button(function () {
      if (pilot !== p) return null;
      var part = selected >= 0 ? p.hotspots[selected] : null, st = current >= 0 && p.steps ? p.steps[current] : null;
      return { kind: 'cutaway', id: p.id, title: p.title,
        position: part ? 'Part ' + (selected + 1) : st ? 'Step ' + (current + 1) : '',
        text: [el('#cutaway-detail-title').textContent, el('#cutaway-detail-text').textContent].filter(Boolean).join(': ') || p.intro, alt: p.alt };
    }, { noun: 'drawing', className: 'report-corner' }));
    place();
    applyLayers();
    select(-1, false);
    wire();
    // Opening a picture (a tap on its tile) says what it is and what to do.
    say(core.introClip(p), mechanism ? 'cutaway-ui-steps' : 'cutaway-ui-dots');
  }

  // Puts every dot, leader and component where it belongs, put together or pulled apart.
  function place() {
    var vb = pilot.viewBox;
    var stage = el('.cutaway-stage');
    if (stage) stage.classList.toggle('is-apart', apart);
    var toggle = el('#cutaway-apart');
    if (toggle) toggle.setAttribute('aria-pressed', String(apart));
    pilot.hotspots.forEach(function (h, i) {
      var at = core.spotAt(pilot, h, apart);
      var dot = el('.cutaway-dot[data-spot="' + i + '"]');
      if (dot) { dot.style.left = (at.x * 100) + '%'; dot.style.top = (at.y * 100) + '%'; }
      var leader = el('[data-leader="' + i + '"]');
      if (leader) {
        var l = leader.querySelector('line'), c = leader.querySelector('circle');
        l.setAttribute('x1', at.x * vb[0]); l.setAttribute('y1', at.y * vb[1]);
        l.setAttribute('x2', at.tx * vb[0]); l.setAttribute('y2', at.ty * vb[1]);
        c.setAttribute('cx', at.tx * vb[0]); c.setAttribute('cy', at.ty * vb[1]);
      }
      var shift = apart && h.shift ? h.shift : [0, 0];
      all('.cutaway-frame [data-cutaway-part="' + h.id + '"]').forEach(function (g) {
        g.style.transform = shift[0] || shift[1] ? 'translate(' + shift[0] + 'px,' + shift[1] + 'px)' : '';
      });
    });
  }

  // Lights up the parts of the step showing (none when no step is showing).
  function light() {
    var lit = current >= 0 ? core.stepParts(pilot, current) : {};
    var stage = el('.cutaway-stage');
    if (stage) stage.classList.toggle('is-stepping', current >= 0);
    all('.cutaway-frame [data-cutaway-part]').forEach(function (g) {
      g.classList.toggle('is-lit', Boolean(lit[g.getAttribute('data-cutaway-part')]));
    });
    pilot.hotspots.forEach(function (h, i) {
      all('[data-spot="' + i + '"]').forEach(function (b) { b.classList.toggle('is-lit', Boolean(lit[h.id])); });
    });
    all('.cutaway-step').forEach(function (b) {
      var on = Number(b.getAttribute('data-step')) === current;
      b.setAttribute('aria-pressed', String(on));
      if (on) b.setAttribute('aria-current', 'step'); else b.removeAttribute('aria-current');
    });
  }

  function showStep(i, speak) {
    selected = -1;
    current = i;
    layers = core.stepLayers(pilot, i, layers);
    memory[pilot.id] = layers;
    applyLayers();
    all('[data-spot]').forEach(function (b) { b.setAttribute('aria-pressed', 'false'); b.classList.remove('is-selected'); });
    all('[data-leader]').forEach(function (g) { g.classList.remove('is-selected'); });
    light();
    var st = pilot.steps[i], n = pilot.steps.length;
    el('#cutaway-detail-title').textContent = 'Step ' + (i + 1) + ' of ' + n + ': ' + st.title;
    el('#cutaway-detail-text').textContent = st.text;
    el('#cutaway-replay').hidden = false;
    el('#cutaway-back').hidden = i === 0;
    el('#cutaway-next').textContent = i === n - 1 ? 'Back to step 1 ↻' : 'Next step ›';
    if (speak) say(core.stepClip(pilot, st));
  }

  function reset() {
    say('cutaway-ui-reset');
    layers = core.initialLayers(pilot);
    memory[pilot.id] = layers;
    apart = false;
    place();
    applyLayers();
    select(-1, false);
  }

  function applyLayers() {
    all('[data-cutaway-layer]').forEach(function (g) {
      g.style.display = core.layerOn(g.getAttribute('data-cutaway-layer'), layers) ? '' : 'none';
    });
    all('.cutaway-layer[data-layer]').forEach(function (b) { b.setAttribute('aria-pressed', String(Boolean(layers[b.getAttribute('data-layer')]))); });
    pilot.hotspots.forEach(function (h, i) {
      var shown = core.visible(h, layers);
      all('[data-spot="' + i + '"]').forEach(function (b) { b.hidden = !shown; });
      var item = el('[data-part="' + i + '"]');
      if (item) item.hidden = !shown;
      var leader = el('[data-leader="' + i + '"]');
      if (leader) leader.style.display = shown ? '' : 'none';
    });
    if (selected >= 0 && !core.visible(pilot.hotspots[selected], layers)) select(-1, false);
  }

  function select(i, speak) {
    selected = i;
    if (current >= 0) { current = -1; light(); }
    var mechanism = core.isMechanism(pilot);
    var back = el('#cutaway-back');
    if (back) back.hidden = true;
    all('[data-spot]').forEach(function (b) {
      var on = Number(b.getAttribute('data-spot')) === i;
      b.setAttribute('aria-pressed', String(on));
      b.classList.toggle('is-selected', on);
    });
    all('[data-leader]').forEach(function (g) { g.classList.toggle('is-selected', Number(g.getAttribute('data-leader')) === i); });
    var title = el('#cutaway-detail-title'), text = el('#cutaway-detail-text');
    var replay = el('#cutaway-replay'), next = el('#cutaway-next');
    if (i < 0) {
      title.textContent = 'Tap a numbered dot';
      text.textContent = mechanism ? 'Each dot is a part of the machine. Tap one, or see how it works one step at a time.' :
        'Each dot is a part of the picture. Tap one, or pick a part from the list.';
      replay.hidden = true;
      next.textContent = mechanism ? 'Show me how it works ›' : 'Start the tour ›';
      return;
    }
    var h = pilot.hotspots[i];
    title.textContent = h.label;
    text.textContent = h.detail;
    replay.hidden = false;
    var order = visibleSpots();
    next.textContent = order.indexOf(i) === order.length - 1 ? 'Back to the first part ↻' : 'Next part ›';
    if (speak) say(core.hotspotClip(pilot, h));
  }

  function step(delta) {
    var order = visibleSpots();
    if (!order.length) return -1;
    var at = order.indexOf(selected);
    var next = at < 0 ? (delta > 0 ? 0 : order.length - 1) : (at + delta + order.length) % order.length;
    return order[next];
  }

  function wire() {
    all('[data-spot]').forEach(function (b) {
      b.addEventListener('click', function () { select(Number(b.getAttribute('data-spot')), true); });
    });
    // Arrow keys move between the dots on the picture, like a toolbar.
    all('.cutaway-dot').forEach(function (b) {
      b.addEventListener('keydown', function (event) {
        var order = visibleSpots(), current = Number(b.getAttribute('data-spot')), target = -1;
        if (event.key === 'ArrowRight' || event.key === 'ArrowDown') target = order[(order.indexOf(current) + 1) % order.length];
        else if (event.key === 'ArrowLeft' || event.key === 'ArrowUp') target = order[(order.indexOf(current) - 1 + order.length) % order.length];
        else if (event.key === 'Home') target = order[0];
        else if (event.key === 'End') target = order[order.length - 1];
        if (target === undefined || target < 0) return;
        event.preventDefault();
        var dot = el('.cutaway-dot[data-spot="' + target + '"]');
        if (dot) dot.focus();
      });
    });
    all('.cutaway-layer[data-layer]').forEach(function (b) {
      b.addEventListener('click', function () {
        var id = b.getAttribute('data-layer');
        layers[id] = !layers[id];
        applyLayers();
        var layer = (pilot.layers || []).filter(function (l) { return l.id === id; })[0];
        if (layer && voice) say(voice.layerClip(pilot, layer));
      });
    });
    el('#cutaway-listen').addEventListener('click', function () {
      say(core.introClip(pilot), core.isMechanism(pilot) ? 'cutaway-ui-steps' : 'cutaway-ui-dots');
    });
    el('#cutaway-replay').addEventListener('click', function () {
      if (current >= 0) showStep(current, true); else if (selected >= 0) select(selected, true);
    });
    el('#cutaway-next').addEventListener('click', function () {
      if (current >= 0) return showStep((current + 1) % pilot.steps.length, true);
      if (selected < 0 && core.isMechanism(pilot)) return showStep(0, true);
      var i = step(1);
      if (i >= 0) select(i, true);
    });
    el('#cutaway-back').addEventListener('click', function () { if (current > 0) showStep(current - 1, true); });
    all('.cutaway-step').forEach(function (b) {
      b.addEventListener('click', function () { showStep(Number(b.getAttribute('data-step')), true); });
    });
    var toggle = el('#cutaway-apart');
    if (toggle) toggle.addEventListener('click', function () { apart = !apart; place(); say(apart ? 'cutaway-ui-apart' : 'cutaway-ui-together'); });
    var again = el('#cutaway-reset');
    if (again) again.addEventListener('click', reset);
  }

  // Called by the atlas router on every route change, with the current location hash.
  function route(hash) {
    var open = hash === '#cutaways' || hash.indexOf('#cutaways/') === 0;
    host.hidden = !open;
    if (!open) {
      if (pilot || host.innerHTML) quiet();
      pilot = null;
      return;
    }
    quiet();
    var p = core.find(decodeURIComponent(hash.slice('#cutaways/'.length)));
    if (p) renderViewer(p); else renderHub();
    window.scrollTo(0, 0);
    var title = document.getElementById('cutaways-title');
    if (title) title.focus({ preventScroll: true });
  }

  window.WonderCutaways = { route: route };
})();
