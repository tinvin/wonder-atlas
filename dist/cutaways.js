/* Interactive cutaways: a reusable hotspot and layered-diagram viewer. Needs cutaway-data.js.
   Routes: #cutaways (choose a picture) and #cutaways/<id> (explore one).
   Plain ES2017 for Safari 15. Hotspots are real buttons placed with percentages of the picture,
   so they stay on their part at any size; the same parts are also listed as buttons under the
   picture for screen readers, switch control and anyone who prefers a list.
   Narration plays the prerecorded clip from atlasSupplementalNarration when it exists and
   falls back to the device voice, so the feature still talks before its clips are rendered. */
(function () {
  'use strict';
  var core = window.CutawayCore;
  var host = document.getElementById('cutaways');
  if (!core || !host) return;

  var player = document.getElementById('narrator');
  var pilot = null;
  var layers = {};
  var selected = -1;
  var memory = {};

  function escape(v) {
    return String(v == null ? '' : v).replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  }
  function el(selector) { return host.querySelector(selector); }
  function all(selector) { return Array.prototype.slice.call(host.querySelectorAll(selector)); }

  // ---- narration ----
  // Each say() is a new turn; a clip that fails for an older turn (it was replaced) stays quiet.
  var turn = 0;
  function stopSpeech() { try { if (window.speechSynthesis) window.speechSynthesis.cancel(); } catch (e) {} }
  function speak(text) {
    var synth = window.speechSynthesis;
    if (!synth || typeof SpeechSynthesisUtterance === 'undefined') return;
    try {
      var u = new SpeechSynthesisUtterance(text);
      u.lang = 'en-US';
      u.rate = 0.9;
      synth.speak(u);
    } catch (e) {}
  }
  function say(clip, text) {
    stopSpeech();
    var mine = ++turn;
    var file = core.clipFile(clip, typeof atlasSupplementalNarration === 'undefined' ? null : atlasSupplementalNarration);
    if (player && file) {
      try {
        player.pause();
        player.src = file;
        var started = player.play();
        // A clip that cannot load (offline before it was cached, or removed) still talks.
        // AbortError / NotAllowedError mean it was replaced or blocked: stay quiet.
        if (started && started.catch) started.catch(function (error) {
          if (mine === turn && host && !host.hidden && core.speakInstead(error)) speak(text);
        });
        return;
      } catch (e) {}
    }
    if (player) player.pause();
    speak(text);
  }
  function quiet() {
    turn++;
    stopSpeech();
    if (player && !player.paused) player.pause();
  }

  // ---- hub ----
  function renderHub() {
    pilot = null;
    host.innerHTML =
      '<div class="cutaway-head"><h2 id="cutaways-title" class="cutaway-h" tabindex="-1">Cutaways</h2></div>' +
      '<p class="cutaway-lead">Slice things open and look inside. Pick a picture to explore.</p>' +
      '<ul class="cutaway-hub">' + core.pilots.map(function (p) {
        return '<li><a class="cutaway-tile" href="#cutaways/' + escape(p.id) + '">' + core.svg(p, 'cutaway-thumb') +
          '<span class="cutaway-tile-text"><span class="cutaway-kicker">' + escape(p.kicker) + '</span>' +
          '<span class="cutaway-tile-title">' + escape(p.title) + '</span></span></a></li>';
      }).join('') + '</ul>';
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
    var vb = p.viewBox;
    var dots = p.hotspots.map(function (h, i) {
      return '<button type="button" class="cutaway-dot" data-spot="' + i + '" style="left:' + (h.x * 100) + '%;top:' + (h.y * 100) + '%"' +
        ' aria-label="' + escape(h.label) + '" aria-pressed="false" aria-describedby="cutaway-hint"><span aria-hidden="true">' + (i + 1) + '</span></button>';
    }).join('');
    var leaders = '<svg class="cutaway-leaders" viewBox="0 0 ' + vb[0] + ' ' + vb[1] + '" preserveAspectRatio="xMidYMid meet" aria-hidden="true" focusable="false">' +
      p.hotspots.map(function (h, i) {
        if (h.tx === undefined) return '';
        return '<g data-leader="' + i + '"><line x1="' + h.x * vb[0] + '" y1="' + h.y * vb[1] + '" x2="' + h.tx * vb[0] + '" y2="' + h.ty * vb[1] +
          '"/><circle cx="' + h.tx * vb[0] + '" cy="' + h.ty * vb[1] + '" r="7"/></g>';
      }).join('') + '</svg>';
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
      '<button type="button" class="btn primary" id="cutaway-listen">🔊 Listen</button></div>' +
      '<p class="cutaway-lead">' + escape(p.intro) + '</p>' +
      (toggles ? '<div class="cutaway-layers" role="group" aria-label="Show or hide parts of the picture">' + toggles + '</div>' : '') +
      '<div class="cutaway-body"><figure class="cutaway-stage">' +
      '<div class="cutaway-frame" role="img" aria-label="' + escape(p.alt) + '">' + core.svg(p) + '</div>' +
      leaders + '<div class="cutaway-dots">' + dots + '</div>' +
      '</figure>' +
      '<p id="cutaway-hint" class="sr">Opens the details for this part.</p>' +
      '<section class="cutaway-detail" aria-live="polite" aria-labelledby="cutaway-detail-title">' +
      '<h3 id="cutaway-detail-title" class="cutaway-detail-title">Tap a numbered dot</h3>' +
      '<p id="cutaway-detail-text" class="cutaway-detail-text">Each dot is a part of the picture. Tap one, or pick a part from the list.</p>' +
      '<div class="cutaway-actions"><button type="button" class="btn" id="cutaway-replay" hidden>↻ Hear it again</button>' +
      '<button type="button" class="btn primary" id="cutaway-next">Start the tour ›</button></div></section></div>' +
      '<h3 class="cutaway-parts-title" id="cutaway-parts-title">Parts</h3>' +
      '<ol class="cutaway-parts" aria-labelledby="cutaway-parts-title">' + parts + '</ol>' +
      '<details class="cutaway-sources"><summary>Sources &amp; picture notes</summary><ul>' + sources + '</ul>' +
      '<p>Picture: an original drawing made for Wonder Atlas. Parts are simplified and not drawn to scale.</p>' +
      (core.reviewed(p) ? '<p>Facts checked ' + escape(String(p.review.at).slice(0, 10)) + '.</p>' : '') + '</details>';
    applyLayers();
    wire();
  }

  function applyLayers() {
    all('[data-cutaway-layer]').forEach(function (g) {
      var id = g.getAttribute('data-cutaway-layer');
      var on = id === 'outside' ? !layers.inside : Boolean(layers[id]);
      g.style.display = on ? '' : 'none';
    });
    all('.cutaway-layer').forEach(function (b) { b.setAttribute('aria-pressed', String(Boolean(layers[b.getAttribute('data-layer')]))); });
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
      text.textContent = 'Each dot is a part of the picture. Tap one, or pick a part from the list.';
      replay.hidden = true;
      next.textContent = 'Start the tour ›';
      return;
    }
    var h = pilot.hotspots[i];
    title.textContent = h.label;
    text.textContent = h.detail;
    replay.hidden = false;
    var order = visibleSpots();
    next.textContent = order.indexOf(i) === order.length - 1 ? 'Back to the first part ↻' : 'Next part ›';
    if (speak) say(core.hotspotClip(pilot, h), h.label + '. ' + h.detail);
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
    all('.cutaway-layer').forEach(function (b) {
      b.addEventListener('click', function () {
        var id = b.getAttribute('data-layer');
        layers[id] = !layers[id];
        applyLayers();
      });
    });
    el('#cutaway-listen').addEventListener('click', function () { say(core.introClip(pilot), pilot.title + '. ' + pilot.intro); });
    el('#cutaway-replay').addEventListener('click', function () { if (selected >= 0) select(selected, true); });
    el('#cutaway-next').addEventListener('click', function () { var i = step(1); if (i >= 0) select(i, true); });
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
