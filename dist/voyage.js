/* Voyage: a picture passport of the real places a child has been. Needs voyage-core.js and the private
   trip (voyage-data.js, which calls VoyageCore.use(trip)); without the trip the page says the trips are
   on the way.
   Routes: #voyage (the passport) and #voyage/<place id> (that place's postcard).
   Made for a child who cannot read yet: everything is a picture or a flag, every tap speaks a recorded
   line (dist/feature-voice.js), and the words on screen are only labels for grown-ups.
   - the cover speaks the intro; a big speaker button says it again;
   - a row of big flags, and the same flags pinned on a world picture: a tap says the country and lights
     up its stamps;
   - one page per year, each with a speaker that says the year, and round photo stamps;
   - a stamp opens a postcard: big pictures, the flag, the place's line, big arrows to the next place.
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

  function mapHtml(trip) {
    var c = core(), map = trip.map;
    if (!map || !map.photo) return '';
    var pins = c.countriesInOrder(trip).map(function (country) {
      var at = c.mapPoint(country.lat, country.lon), nudge = country.nudge || [0, 0];
      return '<button type="button" class="voyage-pin" data-country="' + escape(country.code) + '" aria-pressed="false" aria-label="' +
        escape(country.name) + '" style="left:' + (at.x + (nudge[0] || 0)).toFixed(2) + '%;top:' + (at.y + (nudge[1] || 0)).toFixed(2) +
        '%"><span aria-hidden="true">' + escape(country.flag) + '</span></button>';
    }).join('');
    return '<figure class="voyage-map"><div class="voyage-map-picture"><img src="' + escape(map.photo) + '" alt="' + escape(map.alt || 'The world') +
      '" loading="lazy" decoding="async" draggable="false">' + pins +
      hearHtml(['voyage-map'], 'Hear about the map', 'is-map') + '</div>' +
      '<figcaption class="voyage-credit">' + escape(map.credit || '') + '</figcaption></figure>';
  }

  function stampHtml(trip, visit, i, multi) {
    var c = core(), place = null;
    (trip.places || []).forEach(function (p) { if (p.id === visit.place) place = p; });
    var country = countryOf(trip, place.country), photo = place.photos[0];
    return '<li><a class="voyage-stamp' + (place.unsure ? ' is-unsure' : '') + '" href="#voyage/' + escape(place.id) +
      '" data-place="' + escape(place.id) + '" data-country="' + escape(place.country) + '" style="--tilt:' + tilt(i) + 'deg">' +
      '<span class="voyage-seal"><img src="' + escape(photo.file) + '" alt="" loading="lazy" decoding="async" draggable="false">' +
      '<span class="voyage-seal-flag" aria-hidden="true">' + escape(country.flag) + '</span>' +
      (place.unsure ? '<span class="voyage-seal-unsure" aria-hidden="true">?</span>' : '') +
      (multi ? '<span class="voyage-seal-again" aria-hidden="true">★</span>' : '') + '</span>' +
      '<span class="voyage-stamp-name">' + escape(place.name) + '</span></a></li>';
  }

  // The whole passport.
  function passportHtml(trip) {
    var c = core();
    var head = '<header class="voyage-cover"><span class="voyage-plane" aria-hidden="true">✈️</span>' +
      '<h2 id="voyage-title" tabindex="-1">' + (trip && trip.traveller ? escape(trip.traveller) + '’s travels' : 'My travels') + '</h2>' +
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
        '<ul class="voyage-stamps">' + y.visits.map(function (v) { return stampHtml(trip, v, n++, again[v.place]); }).join('') + '</ul></section>';
    }).join('');
    return head + flagsHtml(trip) + mapHtml(trip) + '<div class="voyage-book">' + pages + '</div>';
  }

  // One place's postcard, or '' when the place is not in the trip.
  function postcardHtml(trip, id) {
    if (!usable(trip)) return '';
    var c = core(), list = c.placesInOrder(trip), at = -1;
    list.forEach(function (e, i) { if (e.place.id === id) at = i; });
    if (at < 0) return '';
    var entry = list[at], place = entry.place, country = countryOf(trip, place.country);
    var prev = list[(at - 1 + list.length) % list.length].place, next = list[(at + 1) % list.length].place;
    var photos = place.photos.map(function (ph, i) {
      return '<figure class="voyage-photo"' + (i ? ' hidden' : '') + ' data-photo="' + i + '"><img src="' + escape(ph.file) + '" alt="' + escape(ph.alt) +
        '" decoding="async" draggable="false"><figcaption class="voyage-credit">' + escape(ph.credit) + '</figcaption></figure>';
    }).join('');
    var dots = place.photos.length < 2 ? '' : '<div class="voyage-dots">' + place.photos.map(function (ph, i) {
      return '<button type="button" class="voyage-dot" data-show="' + i + '" aria-pressed="' + (i ? 'false' : 'true') + '" aria-label="Picture ' + (i + 1) +
        '"><img src="' + escape(ph.file) + '" alt="" loading="lazy" decoding="async" draggable="false"></button>';
    }).join('') + '</div>';
    return '<article class="voyage-postcard' + (place.unsure ? ' is-unsure' : '') + '" data-place="' + escape(place.id) + '">' +
      '<div class="voyage-postcard-bar"><a class="voyage-close" href="#voyage" aria-label="Back to all the places"><span aria-hidden="true">✕</span></a>' +
      '<h2 id="voyage-place-title" tabindex="-1"><span aria-hidden="true">' + escape(country.flag) + '</span> ' + escape(place.name) + '</h2>' +
      hearHtml(postcardTracks(trip, id), 'Hear about ' + place.name, 'is-big') + '</div>' +
      '<div class="voyage-postcard-stage"><a class="voyage-arrow is-prev" href="#voyage/' + escape(prev.id) + '" aria-label="' + escape(prev.name) + '"><span aria-hidden="true">◀</span></a>' +
      '<div class="voyage-photos">' + photos + '</div>' +
      '<a class="voyage-arrow is-next" href="#voyage/' + escape(next.id) + '" aria-label="' + escape(next.name) + '"><span aria-hidden="true">▶</span></a></div>' + dots +
      '<p class="voyage-years">' + entry.years.map(function (y) { return '<span class="voyage-year-badge">' + y + '</span>'; }).join('') +
      (place.unsure ? '<span class="voyage-year-badge is-unsure" aria-label="Not sure">?</span>' : '') + '</p></article>';
  }

  // What a postcard says: the place, then a note for a repeat visit or a place we are not sure about.
  function postcardTracks(trip, id) {
    var c = core(), out = [];
    c.placesInOrder(trip).forEach(function (e) {
      if (e.place.id !== id) return;
      out.push(c.placeClip(e.place));
      if (e.years.length > 1) out.push('voyage-again');
      if (e.place.unsure) out.push('voyage-unsure');
    });
    return out;
  }

  function parseRoute(hash) {
    hash = String(hash || '');
    if (hash === '#voyage') return { open: true, place: '' };
    if (hash.indexOf('#voyage/') === 0) return { open: true, place: decodeURIComponent(hash.slice(8)) };
    return { open: false, place: '' };
  }

  var api = { passportHtml: passportHtml, postcardHtml: postcardHtml, postcardTracks: postcardTracks, parseRoute: parseRoute };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  var doc = global.document, host = doc && doc.getElementById('voyage');
  if (!host) { global.WonderVoyage = api; return; }

  var current = { open: false, place: '' };
  function speak(tracks) { if (global.FeatureVoice && tracks.length) global.FeatureVoice.play(tracks); }
  function trip() { return core() && core().trip; }

  function lightCountry(code) {
    var same = function (el) { return el.getAttribute('data-country') === code; };
    Array.prototype.forEach.call(host.querySelectorAll('.voyage-flag,.voyage-pin'), function (el) { el.setAttribute('aria-pressed', String(same(el))); });
    Array.prototype.forEach.call(host.querySelectorAll('.voyage-stamp'), function (el) {
      el.classList.toggle('is-lit', same(el));
      el.classList.toggle('is-dim', !same(el));
    });
    var first = host.querySelector('.voyage-stamp.is-lit');
    if (first && first.scrollIntoView) first.scrollIntoView({ block: 'center', behavior: 'smooth' });
  }

  host.addEventListener('click', function (event) {
    var t = event.target.closest ? event.target : null;
    if (!t) return;
    var hear = t.closest('.voyage-hear');
    if (hear) { speak(hear.getAttribute('data-say').split(' ')); return; }
    var flag = t.closest('.voyage-flag,.voyage-pin');
    if (flag) {
      var code = flag.getAttribute('data-country'), country = countryOf(trip(), code);
      if (flag.getAttribute('aria-pressed') === 'true') {
        Array.prototype.forEach.call(host.querySelectorAll('.voyage-stamp'), function (el) { el.classList.remove('is-lit', 'is-dim'); });
        Array.prototype.forEach.call(host.querySelectorAll('.voyage-flag,.voyage-pin'), function (el) { el.setAttribute('aria-pressed', 'false'); });
      } else lightCountry(code);
      if (country) speak([core().countryClip(country)]);
      return;
    }
    var dot = t.closest('.voyage-dot');
    if (dot) {
      var show = dot.getAttribute('data-show');
      Array.prototype.forEach.call(host.querySelectorAll('.voyage-photo'), function (el) { el.hidden = el.getAttribute('data-photo') !== show; });
      Array.prototype.forEach.call(host.querySelectorAll('.voyage-dot'), function (el) { el.setAttribute('aria-pressed', String(el === dot)); });
    }
  });

  // A swipe on the postcard picture goes to the next or previous place.
  var startX = null;
  host.addEventListener('touchstart', function (e) {
    startX = e.target.closest && e.target.closest('.voyage-photos') && e.touches.length === 1 ? e.touches[0].clientX : null;
  }, { passive: true });
  host.addEventListener('touchend', function (e) {
    if (startX == null || !e.changedTouches.length) return;
    var dx = e.changedTouches[0].clientX - startX, link;
    startX = null;
    if (Math.abs(dx) < 60) return;
    link = host.querySelector(dx < 0 ? '.voyage-arrow.is-next' : '.voyage-arrow.is-prev');
    if (link) global.location.hash = link.getAttribute('href');
  }, { passive: true });

  // Called by the atlas router on every route change, with the current location hash.
  function route(hash) {
    var was = current;
    current = parseRoute(hash);
    host.hidden = !current.open;
    if (!current.open) {
      host.innerHTML = '';
      if (was.open && global.FeatureVoice) global.FeatureVoice.stop();
      return;
    }
    var card = current.place ? postcardHtml(trip(), current.place) : '';
    if (current.place && !card) { global.history.replaceState(null, '', '#voyage'); current.place = ''; }
    host.innerHTML = card || passportHtml(trip());
    if (card) {
      speak(postcardTracks(trip(), current.place));
      global.scrollTo(0, 0);
      doc.getElementById('voyage-place-title').focus({ preventScroll: true });
      return;
    }
    // Coming back from a postcard keeps that stamp in view and stays quiet; opening the passport speaks.
    var back = was.place ? host.querySelector('.voyage-stamp[data-place="' + was.place.replace(/[^a-z0-9-]/g, '') + '"]') : null;
    if (back) { back.scrollIntoView({ block: 'center' }); back.focus({ preventScroll: true }); return; }
    speak([usable(trip()) ? 'voyage-intro' : 'voyage-empty']);
    global.scrollTo(0, 0);
    doc.getElementById('voyage-title').focus({ preventScroll: true });
  }

  api.route = route;
  global.WonderVoyage = api;
})(typeof window !== 'undefined' ? window : globalThis);
