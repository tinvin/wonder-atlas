/* Voyage: a picture passport of the real places a child has been. Needs voyage-core.js and the private
   trip (voyage-data.js, which calls VoyageCore.use(trip)); without the trip the page says the trips are
   on the way.
   Routes: #voyage (the passport) and #voyage/<place id> (that place's page).
   Made for a child who cannot read yet: everything is a picture or a flag, every tap speaks a recorded
   line (dist/feature-voice.js), and the words on screen are only labels for grown-ups.
   - the cover speaks the intro; a big speaker button says it again;
   - a big trip first (the spotlight), then a row of big flags and a large world picture you can drag, pinch
     and zoom (buttons, keys and a full-screen mode too). A flag says the country, lights up its stamps and flies
     the map there; zoomed in, every place is a round picture that opens a small card with a way in;
   - the things the child loves, as big round pictures; each opens a page of pictures about it from every place;
   - places close to home, and friends and family far away, on their own page;
   - one page per year, each with a speaker that says the year, and round photo stamps;
   - a stamp opens the place: it says its line, then shows all its pictures at once as big cards. A tap on
     a card opens it big and says a fact about it; heard cards get a tick and fill a row of stars, and
     hearing every card earns a cheer. No slideshow: the child picks what to hear, in any order.
   Plain ES5 for Safari 15; the markup builders are pure for the tests. */
(function (global) {
  'use strict';

  function escape(v) {
    return String(v == null ? '' : v).replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  }
  function core() { return global.VoyageCore; }
  function usable(trip) { var c = core(); return !!(c && trip && !c.problems(trip).length); }
  function countryOf(trip, code) {
    var list = trip.countries || [];
    for (var i = 0; i < list.length; i++) if (list[i].code === code) return list[i];
    return null;
  }
  // Slight, stable tilt for a stamp, so the page looks hand-stamped.
  function tilt(i) { return [-7, 4, -3, 6, -5, 3, -2, 5][i % 8]; }

  function hearHtml(tracks, label, extra) {
    return '<button type="button" class="voyage-hear' + (extra ? ' ' + extra : '') + '" data-say="' + escape(tracks.join(' ')) +
      '" aria-label="' + escape(label) + '"><span aria-hidden="true">🔊</span></button>';
  }

  function flagsHtml(trip) {
    var c = core();
    return '<ul class="voyage-flags" aria-label="Countries">' + c.countriesInOrder(trip).map(function (country) {
      return '<li><button type="button" class="voyage-flag" data-country="' + escape(country.code) + '" aria-pressed="false" aria-label="' +
        escape(country.name) + '"><span aria-hidden="true">' + escape(country.flag) + '</span></button></li>';
    }).join('') + '</ul>';
  }

  function pct(n) { return Number(n).toFixed(2) + '%'; }

  // The world picture you can drag, pinch and zoom. Country flags show while the world is in view; zoomed in
  // (see PLACE_ZOOM) each place shows as a round picture. A tap on a place opens a small card with a way in.
  function mapHtml(trip) {
    var c = core(), map = trip.map;
    if (!map || !map.photo) return '';
    var countryPins = c.countriesInOrder(trip).map(function (country) {
      var at = c.mapPoint(country.lat, country.lon), nudge = country.nudge || [0, 0];
      return '<button type="button" class="voyage-pin is-country" data-country="' + escape(country.code) + '" aria-pressed="false" aria-label="' +
        escape(country.name) + '" data-x="' + (at.x + (nudge[0] || 0)).toFixed(3) + '" data-y="' + (at.y + (nudge[1] || 0)).toFixed(3) +
        '"><span aria-hidden="true">' + escape(country.flag) + '</span></button>';
    }).join('');
    var placePins = c.placesInOrder(trip).map(function (e) {
      var p = e.place, at = c.mapPoint(p.lat, p.lon);
      return '<button type="button" class="voyage-pin is-place' + (p.unsure ? ' is-unsure' : '') + '" data-place-pin="' + escape(p.id) + '" data-country="' + escape(p.country) +
        '" aria-pressed="false" aria-label="' + escape(p.name) + '" data-x="' + at.x.toFixed(3) + '" data-y="' + at.y.toFixed(3) + '">' +
        '<img src="' + escape(p.photos[0].file) + '" alt="" loading="lazy" decoding="async" draggable="false">' +
        '<span class="voyage-pin-name" aria-hidden="true">' + escape(p.name) + '</span></button>';
    }).join('');
    var tools = [['in', '＋', 'Zoom in'], ['out', '－', 'Zoom out'], ['home', '🧭', 'Show all my places'], ['full', '⛶', 'Make the map fill the screen']].map(function (t) {
      return '<button type="button" class="voyage-tool" data-tool="' + t[0] + '" aria-label="' + t[2] + '"><span aria-hidden="true">' + t[1] + '</span></button>';
    }).join('');
    return '<figure class="voyage-map" data-map><div class="voyage-map-box" tabindex="0" role="group" ' +
      'aria-label="World map. Drag to move it. Pinch, scroll or use the plus and minus buttons to zoom. Arrow keys move, plus and minus zoom.">' +
      '<div class="voyage-map-stage"><img src="' + escape(map.photo) + '" alt="' + escape(map.alt || 'The world') +
      '" loading="lazy" decoding="async" draggable="false"></div>' +
      '<div class="voyage-map-pins">' + countryPins + placePins + '</div>' +
      '<div class="voyage-map-tools">' + tools + '</div>' +
      hearHtml(['voyage-map'], 'Hear about the map', 'is-map') +
      '<div class="voyage-peek" hidden></div></div>' +
      '<figcaption class="voyage-credit">' + escape(map.credit || '') + '</figcaption></figure>';
  }

  // The small card a place pin opens on the map; ids may be one place or several that sit on top of each other.
  function peekHtml(trip, ids) {
    var c = core(), list = (Array.isArray(ids) ? ids : [ids]).map(function (id) { return c.placeById(trip, id); }).filter(Boolean);
    if (!list.length) return '';
    var cards = list.map(function (place) {
      var country = countryOf(trip, place.country);
      return '<a class="voyage-peek-open" href="#voyage/' + escape(place.id) + '" aria-label="Open ' + escape(place.name) + '">' +
        '<img src="' + escape(place.photos[0].file) + '" alt="" decoding="async" draggable="false">' +
        '<span class="voyage-peek-name"><span aria-hidden="true">' + escape(country.flag) + '</span> ' + escape(place.name) + '</span>' +
        '<span class="voyage-peek-go" aria-hidden="true">➜</span></a>';
    }).join('');
    return cards + (list.length === 1 ? hearHtml([c.placeClip(list[0])], 'Hear about ' + list[0].name) : '') +
      '<button type="button" class="voyage-peek-close" aria-label="Close"><span aria-hidden="true">✕</span></button>';
  }

  function stampHtml(trip, placeId, i, multi, badge, big) {
    var place = core().placeById(trip, placeId);
    var country = countryOf(trip, place.country), photo = place.photos[0];
    return '<li><a class="voyage-stamp' + (place.unsure ? ' is-unsure' : '') + (big ? ' is-big' : '') + '" href="#voyage/' + escape(place.id) +
      '" data-place="' + escape(place.id) + '" data-country="' + escape(place.country) + '" style="--tilt:' + tilt(i) + 'deg">' +
      '<span class="voyage-seal"><img src="' + escape(photo.file) + '" alt="" loading="lazy" decoding="async" draggable="false">' +
      '<span class="voyage-seal-flag" aria-hidden="true">' + escape(country.flag) + '</span>' +
      (badge ? '<span class="voyage-seal-badge" aria-hidden="true">' + escape(badge) + '</span>' : '') +
      (place.unsure ? '<span class="voyage-seal-unsure" aria-hidden="true">?</span>' : '') +
      (multi ? '<span class="voyage-seal-again" aria-hidden="true">★</span>' : '') + '</span>' +
      '<span class="voyage-stamp-name">' + escape(place.name) + '</span></a></li>';
  }

  // The big trip, shown first.
  function spotlightHtml(trip) {
    var sp = trip.spotlight;
    if (!sp) return '';
    var n = 0;
    return '<section class="voyage-spot" aria-labelledby="voyage-spot-title"><div class="voyage-year-head"><span class="voyage-spot-icon" aria-hidden="true">' + escape(sp.icon) +
      '</span><h3 id="voyage-spot-title">' + escape(sp.name) + '</h3>' + hearHtml(['voyage-spotlight'], 'Hear about ' + sp.name, 'is-big') + '</div>' +
      '<ul class="voyage-stamps is-big">' + sp.places.map(function (id) { return stampHtml(trip, id, n++, false, '', true); }).join('') + '</ul></section>';
  }

  // Things the child loves: a row of big round pictures, each opening a page of pictures about it.
  function lovesHtml(trip) {
    var themes = trip.themes || [];
    if (!themes.length) return '';
    return '<section class="voyage-loves-wrap" aria-label="Things I love">' + hearHtml(['voyage-loves'], 'Hear about the things I love') +
      '<ul class="voyage-loves">' + themes.map(function (t) {
        return '<li><a class="voyage-love" href="#voyage/love/' + escape(t.id) + '" data-theme="' + escape(t.id) + '" aria-label="' + escape(t.name) + '">' +
          '<span class="voyage-love-icon" aria-hidden="true">' + escape(t.icon) + '</span><span class="voyage-love-name">' + escape(t.name) + '</span></a></li>';
      }).join('') + '</ul></section>';
  }

  // Places close to home and the faraway people the child knows.
  function homeHtml(trip) {
    var regulars = trip.regulars || [];
    if (!regulars.length) return '';
    var n = 0;
    return '<section class="voyage-year voyage-home" aria-labelledby="voyage-home-title"><div class="voyage-year-head"><span class="voyage-spot-icon" aria-hidden="true">🏠</span>' +
      '<h3 id="voyage-home-title" class="voyage-label">Close to home</h3>' + hearHtml(['voyage-home'], 'Hear about places close to home') + '</div>' +
      '<ul class="voyage-stamps">' + regulars.map(function (r) { return stampHtml(trip, r.place, n++, false, r.badge); }).join('') + '</ul></section>';
  }

  // The whole passport.
  function passportHtml(trip) {
    var c = core();
    var head = '<header class="voyage-cover"><span class="voyage-plane" aria-hidden="true">✈️</span>' +
      '<h2 id="voyage-title" tabindex="-1">My travels</h2>' +
      hearHtml(['voyage-intro'], 'Hear what this page is', 'is-big') + '</header>';
    if (!usable(trip)) {
      return head + '<p class="voyage-empty"><span aria-hidden="true">🧳</span> ' + hearHtml(['voyage-empty'], 'Hear it') + '</p>';
    }
    var again = {};
    c.placesInOrder(trip).forEach(function (e) { if (e.years.length > 1) again[e.place.id] = true; });
    var n = 0;
    var pages = c.years(trip).map(function (y) {
      return '<section class="voyage-year" aria-labelledby="voyage-year-' + y.year + '">' +
        '<div class="voyage-year-head"><h3 id="voyage-year-' + y.year + '">' + y.year + '</h3>' +
        hearHtml([c.yearClip(y.year)], 'Hear ' + y.year) + '</div>' +
        '<ul class="voyage-stamps">' + y.visits.map(function (v) { return stampHtml(trip, v.place, n++, again[v.place]); }).join('') + '</ul></section>';
    }).join('');
    return head + spotlightHtml(trip) + flagsHtml(trip) + mapHtml(trip) + lovesHtml(trip) + homeHtml(trip) + '<div class="voyage-book">' + pages + '</div>';
  }

  // One picture card: a tap opens it big and says its fact. A picture that comes from a place says which.
  function cardHtml(trip, ph, clip, i, place) {
    var country = place ? countryOf(trip, place.country) : null;
    return '<li class="voyage-card" style="--tilt:' + tilt(i + 3) + 'deg"><button type="button" class="voyage-picture" data-fact="' + i +
      '" data-say="' + escape(clip) + '" aria-expanded="false" aria-label="' + escape(ph.alt) + '">' +
      '<img src="' + escape(ph.file) + '" alt="" loading="lazy" decoding="async" draggable="false">' +
      '<span class="voyage-picture-hear" aria-hidden="true">🔊</span><span class="voyage-picture-done" aria-hidden="true">✓</span></button>' +
      '<span class="voyage-credit">' + escape(ph.credit) + '</span>' +
      (place ? '<a class="voyage-card-place" href="#voyage/' + escape(place.id) + '"><span aria-hidden="true">' + escape(country.flag) + '</span> ' + escape(place.name) + '</a>' : '') + '</li>';
  }

  // A theme's page, or '' when there is no such theme: every picture about it, from any place.
  function themeHtml(trip, id) {
    if (!usable(trip)) return '';
    var c = core(), theme = null;
    (trip.themes || []).forEach(function (t) { if (t.id === id) theme = t; });
    if (!theme) return '';
    var pictures = c.themePictures(trip, id);
    var cards = pictures.map(function (p, i) { return cardHtml(trip, p.photo, p.clip, i, p.place); }).join('');
    var stars = pictures.map(function () { return '<span class="voyage-star">★</span>'; }).join('');
    return '<article class="voyage-place voyage-theme" data-theme="' + escape(theme.id) + '">' +
      '<div class="voyage-place-bar"><a class="voyage-close" href="#voyage" aria-label="Back to all the places"><span aria-hidden="true">✕</span></a>' +
      '<h2 id="voyage-place-title" tabindex="-1"><span aria-hidden="true">' + escape(theme.icon) + '</span> ' + escape(theme.name) + '</h2>' +
      hearHtml(themeTracks(trip, id), 'Hear about ' + theme.name, 'is-big') + '</div>' +
      '<p class="voyage-stars" aria-hidden="true">' + stars + '</p><ul class="voyage-cards">' + cards + '</ul></article>';
  }

  function themeTracks(trip, id) {
    var c = core(), out = [];
    (trip.themes || []).forEach(function (t) { if (t.id === id) { out.push(c.themeClip(t)); out.push('voyage-tap'); } });
    return out;
  }

  // One place's page, or '' when the place is not in the trip: all its pictures at once, as big cards.
  // A tap on a card opens it big and says its fact; heard cards get a tick, and a row of stars fills up.
  function placeHtml(trip, id) {
    if (!usable(trip)) return '';
    var c = core(), entry = null;
    c.placesInOrder(trip).forEach(function (e) { if (e.place.id === id) entry = e; });
    if (!entry) return '';
    var place = entry.place, country = countryOf(trip, place.country);
    var cards = place.photos.map(function (ph, i) { return cardHtml(trip, ph, c.factClip(place, i), i, null); }).join('');
    var stars = place.photos.map(function () { return '<span class="voyage-star">★</span>'; }).join('');
    return '<article class="voyage-place' + (place.unsure ? ' is-unsure' : '') + '" data-place="' + escape(place.id) + '">' +
      '<div class="voyage-place-bar"><a class="voyage-close" href="#voyage" aria-label="Back to all the places"><span aria-hidden="true">✕</span></a>' +
      '<h2 id="voyage-place-title" tabindex="-1"><span aria-hidden="true">' + escape(country.flag) + '</span> ' + escape(place.name) + '</h2>' +
      hearHtml(placeTracks(trip, id), 'Hear about ' + place.name, 'is-big') + '</div>' +
      '<p class="voyage-stars" aria-hidden="true">' + stars + '</p>' +
      '<ul class="voyage-cards">' + cards + '</ul>' +
      (entry.years.length || place.unsure ? '<p class="voyage-years">' + entry.years.map(function (y) { return '<span class="voyage-year-badge">' + y + '</span>'; }).join('') +
      (place.unsure ? '<span class="voyage-year-badge is-unsure" aria-label="Not sure">?</span>' : '') + '</p>' : '') + '</article>';
  }

  // What a place says when it opens: its line, a note for a repeat visit or a place we are not sure
  // about, then what to do.
  function placeTracks(trip, id) {
    var c = core(), out = [];
    c.placesInOrder(trip).forEach(function (e) {
      if (e.place.id !== id) return;
      out.push(c.placeClip(e.place));
      if (e.years.length > 1) out.push('voyage-again');
      if (e.place.unsure) out.push('voyage-unsure');
      out.push('voyage-tap');
    });
    return out;
  }

  function parseRoute(hash) {
    hash = String(hash || '');
    if (hash === '#voyage') return { open: true, place: '', theme: '' };
    if (hash.indexOf('#voyage/love/') === 0) return { open: true, place: '', theme: decodeURIComponent(hash.slice(13)) };
    if (hash.indexOf('#voyage/') === 0) return { open: true, place: decodeURIComponent(hash.slice(8)), theme: '' };
    return { open: false, place: '', theme: '' };
  }

  var api = { passportHtml: passportHtml, placeHtml: placeHtml, placeTracks: placeTracks, themeHtml: themeHtml, themeTracks: themeTracks, peekHtml: peekHtml, parseRoute: parseRoute };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  var doc = global.document, host = doc && doc.getElementById('voyage');
  if (!host) { global.WonderVoyage = api; return; }

  var current = { open: false, place: '', theme: '' };
  // From this zoom on the map shows places instead of country flags.
  var PLACE_ZOOM = 3;
  function speak(tracks) { if (global.FeatureVoice && tracks.length) global.FeatureVoice.play(tracks); }
  function trip() { return core() && core().trip; }

  function lightCountry(code) {
    var same = function (el) { return el.getAttribute('data-country') === code; };
    Array.prototype.forEach.call(host.querySelectorAll('.voyage-flag,.voyage-pin.is-country'), function (el) { el.setAttribute('aria-pressed', String(same(el))); });
    Array.prototype.forEach.call(host.querySelectorAll('.voyage-stamp'), function (el) {
      el.classList.toggle('is-lit', same(el));
      el.classList.toggle('is-dim', !same(el));
    });
    var first = host.querySelector('.voyage-stamps:not(.is-big) .voyage-stamp.is-lit');
    if (first && first.scrollIntoView && !map.full) first.scrollIntoView({ block: 'center', behavior: 'smooth' });
  }
  function clearCountry() {
    Array.prototype.forEach.call(host.querySelectorAll('.voyage-stamp'), function (el) { el.classList.remove('is-lit', 'is-dim'); });
    Array.prototype.forEach.call(host.querySelectorAll('.voyage-flag,.voyage-pin.is-country'), function (el) { el.setAttribute('aria-pressed', 'false'); });
  }

  // ---- The interactive map -------------------------------------------------------------------------------
  // One controller per rendered passport (map.box is null while no map is on the page). The view {k, x, y}
  // is the zoom and the move of the picture; VoyageCore does the arithmetic, this part does the fingers.
  var EMPTY = function () { return { box: null, stage: null, pins: null, figure: null, view: { k: 1, x: 0, y: 0 }, home: { k: 1, x: 0, y: 0 }, w: 0, h: 0, full: false,
    pointers: {}, gesture: null, dragged: false, timer: 0, frame: 0, items: [], clusters: [], clusterK: 0 }; };
  var map = EMPTY();
  // Pins closer than this many pixels on the screen join into one numbered bubble.
  var CLUSTER_PX = 46;

  function allPoints(code) {
    var c = core(), out = [];
    c.placesInOrder(trip()).forEach(function (e) { if (!code || e.place.country === code) out.push(c.mapPoint(e.place.lat, e.place.lon)); });
    return out;
  }
  // Groups the place pins that would touch each other at zoom k. Pure pan never changes the groups.
  function regroup() {
    var k = map.view.k;
    map.clusterK = k;
    Array.prototype.forEach.call(map.clusters, function (el) { if (el.parentNode) el.parentNode.removeChild(el); });
    map.clusters = [];
    var groups = [];
    map.items.forEach(function (item) {
      if (!item.place) { item.group = null; return; }
      var g = null;
      for (var i = 0; i < groups.length && !g; i++) {
        if (Math.hypot(groups[i].bx * k - item.bx * k, groups[i].by * k - item.by * k) < CLUSTER_PX) g = groups[i];
      }
      if (!g) { g = { bx: item.bx, by: item.by, members: [] }; groups.push(g); }
      g.members.push(item);
      g.bx = g.members.reduce(function (n, m) { return n + m.bx; }, 0) / g.members.length;
      g.by = g.members.reduce(function (n, m) { return n + m.by; }, 0) / g.members.length;
    });
    groups.forEach(function (g) {
      g.members.forEach(function (m) { m.group = g.members.length > 1 ? g : null; });
      if (g.members.length < 2) return;
      var el = doc.createElement('button');
      el.type = 'button';
      el.className = 'voyage-pin is-cluster';
      el.setAttribute('data-cluster', g.members.map(function (m) { return m.place; }).join(' '));
      el.setAttribute('aria-label', g.members.map(function (m) { return m.name; }).join(', '));
      el.innerHTML = '<span aria-hidden="true">' + g.members.length + '</span>';
      map.pins.appendChild(el);
      map.clusters.push(el);
      g.el = el; g.item = { el: el, bx: g.bx, by: g.by, cluster: true };
    });
    map.groups = groups;
  }
  function paint() {
    map.frame = 0;
    if (!map.stage) return;
    var v = map.view, showPlaces = v.k >= PLACE_ZOOM;
    map.stage.style.transform = 'translate(' + v.x.toFixed(1) + 'px,' + v.y.toFixed(1) + 'px) scale(' + v.k.toFixed(4) + ')';
    if (showPlaces && Math.abs(map.clusterK - v.k) > 1e-6) regroup();
    map.figure.classList.toggle('is-places', showPlaces);
    map.figure.classList.toggle('is-labels', v.k >= PLACE_ZOOM * 2);
    map.figure.classList.toggle('is-zoomed', v.k > map.home.k * 1.02);
    var place = function (item, on) {
      var el = item.el;
      if (!on) { el.hidden = true; return; }
      var x = item.bx * v.k + v.x, y = item.by * v.k + v.y;
      el.hidden = x < -80 || y < -80 || x > map.w + 80 || y > map.h + 80;
      if (!el.hidden) el.style.transform = 'translate(' + x.toFixed(1) + 'px,' + y.toFixed(1) + 'px)';
    };
    map.items.forEach(function (item) { place(item, item.place ? showPlaces && !item.group : !showPlaces); });
    (map.groups || []).forEach(function (g) { if (g.item) place(g.item, showPlaces); });
    var at = function (name, off) { var b = map.figure.querySelector('[data-tool=' + name + ']'); if (b) b.disabled = off; };
    at('in', v.k >= core().MAX_ZOOM - 0.01); at('out', v.k <= 1.001);
  }
  function setView(v, fly) {
    map.view = core().clampView(v, map.w, map.h);
    if (fly) {
      map.stage.classList.add('is-flying');
      clearTimeout(map.timer);
      map.timer = setTimeout(function () { if (map.stage) map.stage.classList.remove('is-flying'); }, 520);
    } else if (map.stage.classList.contains('is-flying')) map.stage.classList.remove('is-flying');
    if (!map.frame) map.frame = (global.requestAnimationFrame || function (f) { return setTimeout(f, 16); })(paint);
  }
  function layout() {
    if (!map.box) return;
    var r = map.box.getBoundingClientRect();
    if (!r.width || !r.height) return;
    var first = !map.w, c = core(), b = c.baseSize(r.width, r.height);
    map.w = r.width; map.h = r.height;
    map.stage.style.width = b.w + 'px'; map.stage.style.height = b.h + 'px';
    map.items.forEach(function (item) { item.bx = item.x / 100 * b.w; item.by = item.y / 100 * b.h; });
    map.clusterK = 0;
    map.home = c.fitView(allPoints(''), map.w, map.h, 8);
    setView(first ? map.home : map.view, false);
  }
  function mountMap() {
    map = EMPTY();
    map.box = host.querySelector('.voyage-map-box');
    if (!map.box) return;
    map.figure = host.querySelector('[data-map]');
    map.stage = map.box.querySelector('.voyage-map-stage');
    map.pins = map.box.querySelector('.voyage-map-pins');
    Array.prototype.forEach.call(map.pins.querySelectorAll('.voyage-pin'), function (el) {
      map.items.push({ el: el, x: Number(el.getAttribute('data-x')), y: Number(el.getAttribute('data-y')), bx: 0, by: 0,
        place: el.getAttribute('data-place-pin') || '', name: el.getAttribute('aria-label'), group: null });
    });
    layout();
  }
  function unmountMap() {
    if (map.full) setFull(false);
    clearTimeout(map.timer);
    map = EMPTY();
  }
  function setFull(on) {
    if (!map.figure) return;
    map.full = on;
    map.figure.classList.toggle('is-full', on);
    doc.documentElement.classList.toggle('voyage-noscroll', on);
    var b = map.figure.querySelector('[data-tool=full]');
    if (b) { b.setAttribute('aria-label', on ? 'Make the map small again' : 'Make the map fill the screen'); b.firstChild.textContent = on ? '✕' : '⛶'; }
    var old = map.w ? core().baseSize(map.w, map.h) : null;
    var keep = old ? { x: (map.w / 2 - map.view.x) / (old.w * map.view.k), y: (map.h / 2 - map.view.y) / (old.h * map.view.k), k: map.view.k } : null;
    map.w = 0;
    layout();
    // Keep the middle of what you were looking at in the middle.
    if (keep && map.w) {
      var b2 = core().baseSize(map.w, map.h);
      setView({ k: keep.k, x: map.w / 2 - keep.x * b2.w * keep.k, y: map.h / 2 - keep.y * b2.h * keep.k }, false);
    }
    if (!on && map.box.scrollIntoView) map.box.scrollIntoView({ block: 'nearest' });
  }
  function showPeek(id) {
    var peek = map.box.querySelector('.voyage-peek');
    if (!id || !id.length) { peek.hidden = true; peek.innerHTML = ''; Array.prototype.forEach.call(map.box.querySelectorAll('[data-place-pin]'), function (el) { el.setAttribute('aria-pressed', 'false'); }); return; }
    var ids = [].concat(id);
    peek.innerHTML = peekHtml(trip(), ids);
    peek.hidden = false;
    Array.prototype.forEach.call(map.box.querySelectorAll('[data-place-pin]'), function (el) { el.setAttribute('aria-pressed', String(ids.indexOf(el.getAttribute('data-place-pin')) >= 0)); });
  }
  function flyToCountry(code) {
    var pts = allPoints(code);
    if (pts.length) setView(core().fitView(pts, map.w, map.h, 8), true);
  }
  function boxPoint(event) { var r = map.box.getBoundingClientRect(); return { x: event.clientX - r.left, y: event.clientY - r.top }; }
  function zoomBy(factor, at, fly) {
    at = at || { x: map.w / 2, y: map.h / 2 };
    setView(core().zoomAt(map.view, factor, at.x, at.y, map.w, map.h), fly);
  }
  function tool(name) {
    if (name === 'in') zoomBy(1.8, null, true);
    else if (name === 'out') zoomBy(1 / 1.8, null, true);
    else if (name === 'home') { clearCountry(); showPeek(''); setView(map.home, true); }
    else if (name === 'full') setFull(!map.full);
  }

  function pointerList() { return Object.keys(map.pointers).map(function (k) { return map.pointers[k]; }); }
  function beginGesture() {
    var list = pointerList();
    if (list.length === 1) map.gesture = { type: 'pan', sx: list[0].x, sy: list[0].y, view: map.view, moved: false };
    else if (list.length >= 2) {
      var a = list[0], b = list[1];
      map.gesture = { type: 'pinch', d: Math.max(10, Math.hypot(a.x - b.x, a.y - b.y)), mx: (a.x + b.x) / 2, my: (a.y + b.y) / 2, view: map.view, moved: true };
    } else map.gesture = null;
  }
  function onDown(event) {
    if (!map.box || event.button > 0 || event.target.closest('.voyage-map-tools,.voyage-peek,.voyage-hear')) return;
    var at = boxPoint(event);
    map.pointers[event.pointerId] = at;
    map.dragged = false;
    beginGesture();
  }
  function onMove(event) {
    if (!map.gesture || !map.pointers[event.pointerId]) return;
    var at = boxPoint(event), g = map.gesture;
    map.pointers[event.pointerId] = at;
    if (g.type === 'pan') {
      var dx = at.x - g.sx, dy = at.y - g.sy;
      if (!g.moved && Math.hypot(dx, dy) < 6) return;
      if (!g.moved) { g.moved = true; map.dragged = true; try { map.box.setPointerCapture(event.pointerId); } catch (e) {} map.box.classList.add('is-dragging'); }
      setView({ k: g.view.k, x: g.view.x + dx, y: g.view.y + dy }, false);
    } else {
      var list = pointerList();
      if (list.length < 2) return;
      var a = list[0], b = list[1], d = Math.hypot(a.x - b.x, a.y - b.y), mx = (a.x + b.x) / 2, my = (a.y + b.y) / 2;
      var v = core().zoomAt(g.view, d / g.d, g.mx, g.my, map.w, map.h);
      map.dragged = true;
      setView({ k: v.k, x: v.x + (mx - g.mx), y: v.y + (my - g.my) }, false);
    }
  }
  function onUp(event) {
    if (!map.box || !map.pointers[event.pointerId]) return;
    delete map.pointers[event.pointerId];
    try { map.box.releasePointerCapture(event.pointerId); } catch (e) {}
    beginGesture();
    if (!pointerList().length) {
      map.box.classList.remove('is-dragging');
      // A drag ends with a click on whatever is under the finger; swallow that one.
      if (map.dragged) setTimeout(function () { map.dragged = false; }, 0);
    }
  }
  function onWheel(event) {
    if (!map.box) return;
    // A plain scroll over the page scrolls the page; the map zooms with the pinch gesture, ctrl or cmd, or when it fills the screen.
    if (!(event.ctrlKey || event.metaKey || map.full)) return;
    event.preventDefault();
    zoomBy(Math.exp(-event.deltaY * (event.ctrlKey ? 0.01 : 0.0018)), boxPoint(event), false);
  }
  function onKey(event) {
    if (!map.box) return;
    if (event.key === 'Escape' && map.full) { setFull(false); event.preventDefault(); return; }
    if (event.target !== map.box) return;
    var step = 70, k = event.key;
    if (k === 'ArrowLeft') setView({ k: map.view.k, x: map.view.x + step, y: map.view.y }, false);
    else if (k === 'ArrowRight') setView({ k: map.view.k, x: map.view.x - step, y: map.view.y }, false);
    else if (k === 'ArrowUp') setView({ k: map.view.k, x: map.view.x, y: map.view.y + step }, false);
    else if (k === 'ArrowDown') setView({ k: map.view.k, x: map.view.x, y: map.view.y - step }, false);
    else if (k === '+' || k === '=') tool('in');
    else if (k === '-' || k === '_') tool('out');
    else if (k === '0') tool('home');
    else return;
    event.preventDefault();
  }
  host.addEventListener('pointerdown', onDown);
  host.addEventListener('pointermove', onMove);
  host.addEventListener('pointerup', onUp);
  host.addEventListener('pointercancel', onUp);
  host.addEventListener('wheel', onWheel, { passive: false });
  host.addEventListener('dblclick', function (event) {
    if (map.box && event.target.closest && event.target.closest('.voyage-map-stage') && !event.target.closest('.voyage-pin')) zoomBy(2, boxPoint(event), true);
  });
  doc.addEventListener('keydown', onKey);
  global.addEventListener('resize', function () { if (map.box) { map.w = 0; var v = map.view; layout(); setView(v, false); } });

  host.addEventListener('click', function (event) {
    var t = event.target.closest ? event.target : null;
    if (!t) return;
    if (map.dragged) { event.preventDefault(); event.stopPropagation(); return; }
    var hear = t.closest('.voyage-hear');
    if (hear) { speak(hear.getAttribute('data-say').split(' ')); return; }
    var toolButton = t.closest('.voyage-tool');
    if (toolButton) { tool(toolButton.getAttribute('data-tool')); return; }
    if (t.closest('.voyage-peek-close')) { showPeek(''); return; }
    var cluster = t.closest('.voyage-pin.is-cluster');
    if (cluster) {
      var ids = cluster.getAttribute('data-cluster').split(' '), c = core();
      var pts = ids.map(function (id) { var p = c.placeById(trip(), id); return c.mapPoint(p.lat, p.lon); });
      var fit = c.fitView(pts, map.w, map.h, c.MAX_ZOOM);
      if (fit.k > map.view.k * 1.2) { showPeek(''); setView(fit, true); } else showPeek(ids);
      return;
    }
    var placePin = t.closest('.voyage-pin.is-place');
    if (placePin) {
      var id = placePin.getAttribute('data-place-pin');
      showPeek(id);
      speak([core().placeClip(core().placeById(trip(), id))]);
      return;
    }
    var flag = t.closest('.voyage-flag,.voyage-pin.is-country');
    if (flag) {
      var code = flag.getAttribute('data-country'), country = countryOf(trip(), code);
      showPeek('');
      if (flag.getAttribute('aria-pressed') === 'true') {
        clearCountry();
        if (map.box) setView(map.home, true);
      } else {
        lightCountry(code);
        if (map.box) flyToCountry(code);
      }
      if (country) speak([core().countryClip(country)]);
      return;
    }
    var card = t.closest('.voyage-picture');
    if (card) { openPicture(card); return; }
    if (map.box && t.closest('.voyage-map-box') && !t.closest('.voyage-peek')) showPeek('');
  });

  // Opens a picture card big (closing any other) and says its fact. A tap on the open card closes it.
  function openPicture(card) {
    var open = card.getAttribute('aria-expanded') === 'true';
    Array.prototype.forEach.call(host.querySelectorAll('.voyage-picture'), function (el) {
      el.setAttribute('aria-expanded', 'false');
      el.parentNode.classList.remove('is-open');
    });
    if (open) { if (global.FeatureVoice) global.FeatureVoice.stop(); return; }
    card.setAttribute('aria-expanded', 'true');
    card.parentNode.classList.add('is-open');
    var first = !card.classList.contains('is-heard');
    card.classList.add('is-heard');
    var all = host.querySelectorAll('.voyage-picture'), heard = host.querySelectorAll('.voyage-picture.is-heard');
    Array.prototype.forEach.call(host.querySelectorAll('.voyage-star'), function (el, i) { el.classList.toggle('is-lit', i < heard.length); });
    var tracks = [card.getAttribute('data-say')];
    if (first && heard.length === all.length) {
      tracks.push('voyage-all');
      host.querySelector('.voyage-stars').classList.add('is-full');
    }
    speak(tracks);
    if (card.scrollIntoView) card.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
  }

  // Called by the atlas router on every route change, with the current location hash.
  function route(hash) {
    var was = current;
    current = parseRoute(hash);
    unmountMap();
    doc.documentElement.classList.remove('voyage-noscroll');
    host.hidden = !current.open;
    if (!current.open) {
      host.innerHTML = '';
      if (was.open && global.FeatureVoice) global.FeatureVoice.stop();
      return;
    }
    var page = current.theme ? themeHtml(trip(), current.theme) : current.place ? placeHtml(trip(), current.place) : '';
    if ((current.place || current.theme) && !page) { global.history.replaceState(null, '', '#voyage'); current = { open: true, place: '', theme: '' }; }
    host.innerHTML = page || passportHtml(trip());
    if (page) {
      speak(current.theme ? themeTracks(trip(), current.theme) : placeTracks(trip(), current.place));
      global.scrollTo(0, 0);
      doc.getElementById('voyage-place-title').focus({ preventScroll: true });
      return;
    }
    mountMap();
    // Coming back from a place or a theme keeps its stamp in view and stays quiet; opening the passport speaks.
    var back = was.place ? host.querySelector('.voyage-stamp[data-place="' + was.place.replace(/[^a-z0-9-]/g, '') + '"]')
      : was.theme ? host.querySelector('.voyage-love[data-theme="' + was.theme.replace(/[^a-z0-9-]/g, '') + '"]') : null;
    if (back) { back.scrollIntoView({ block: 'center' }); back.focus({ preventScroll: true }); return; }
    if (!was.open && global.FeatureVoice) global.FeatureVoice.opening('voyage', ['voyage-title'], [usable(trip()) ? 'voyage-intro' : 'voyage-empty']);
    global.scrollTo(0, 0);
    doc.getElementById('voyage-title').focus({ preventScroll: true });
  }

  api.route = route;
  global.WonderVoyage = api;
})(typeof window !== 'undefined' ? window : globalThis);
