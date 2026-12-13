/* Voyage: a picture passport of the real places a child has been. Needs voyage-core.js and the private
   trip (voyage-data.js, which calls VoyageCore.use(trip)); without the trip the page says the trips are
   on the way.
   Routes: #voyage (the passport) and #voyage/<place id> (that place's page).
   Made for a child who cannot read yet: everything is a picture or a flag, every tap speaks a recorded
   line (dist/feature-voice.js), and the words on screen are only labels for grown-ups.
   - the cover speaks the intro; a big speaker button says it again;
   - a row of big flags, and the same flags pinned on a world picture: a tap says the country and lights
     up its stamps;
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
        '<ul class="voyage-stamps">' + y.visits.map(function (v) { return stampHtml(trip, v, n++, again[v.place]); }).join('') + '</ul></section>';
    }).join('');
    return head + flagsHtml(trip) + mapHtml(trip) + '<div class="voyage-book">' + pages + '</div>';
  }

  // One place's page, or '' when the place is not in the trip: all its pictures at once, as big cards.
  // A tap on a card opens it big and says its fact; heard cards get a tick, and a row of stars fills up.
  function placeHtml(trip, id) {
    if (!usable(trip)) return '';
    var c = core(), entry = null;
    c.placesInOrder(trip).forEach(function (e) { if (e.place.id === id) entry = e; });
    if (!entry) return '';
    var place = entry.place, country = countryOf(trip, place.country);
    var cards = place.photos.map(function (ph, i) {
      return '<li class="voyage-card" style="--tilt:' + tilt(i + 3) + 'deg"><button type="button" class="voyage-picture" data-fact="' + i +
        '" data-say="' + escape(c.factClip(place, i)) + '" aria-expanded="false" aria-label="' + escape(ph.alt) + '">' +
        '<img src="' + escape(ph.file) + '" alt="" loading="lazy" decoding="async" draggable="false">' +
        '<span class="voyage-picture-hear" aria-hidden="true">🔊</span><span class="voyage-picture-done" aria-hidden="true">✓</span></button>' +
        '<span class="voyage-credit">' + escape(ph.credit) + '</span></li>';
    }).join('');
    var stars = place.photos.map(function () { return '<span class="voyage-star">★</span>'; }).join('');
    return '<article class="voyage-place' + (place.unsure ? ' is-unsure' : '') + '" data-place="' + escape(place.id) + '">' +
      '<div class="voyage-place-bar"><a class="voyage-close" href="#voyage" aria-label="Back to all the places"><span aria-hidden="true">✕</span></a>' +
      '<h2 id="voyage-place-title" tabindex="-1"><span aria-hidden="true">' + escape(country.flag) + '</span> ' + escape(place.name) + '</h2>' +
      hearHtml(placeTracks(trip, id), 'Hear about ' + place.name, 'is-big') + '</div>' +
      '<p class="voyage-stars" aria-hidden="true">' + stars + '</p>' +
      '<ul class="voyage-cards">' + cards + '</ul>' +
      '<p class="voyage-years">' + entry.years.map(function (y) { return '<span class="voyage-year-badge">' + y + '</span>'; }).join('') +
      (place.unsure ? '<span class="voyage-year-badge is-unsure" aria-label="Not sure">?</span>' : '') + '</p></article>';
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
    if (hash === '#voyage') return { open: true, place: '' };
    if (hash.indexOf('#voyage/') === 0) return { open: true, place: decodeURIComponent(hash.slice(8)) };
    return { open: false, place: '' };
  }

  var api = { passportHtml: passportHtml, placeHtml: placeHtml, placeTracks: placeTracks, parseRoute: parseRoute };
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
    var card = t.closest('.voyage-picture');
    if (card) openPicture(card);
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
    host.hidden = !current.open;
    if (!current.open) {
      host.innerHTML = '';
      if (was.open && global.FeatureVoice) global.FeatureVoice.stop();
      return;
    }
    var page = current.place ? placeHtml(trip(), current.place) : '';
    if (current.place && !page) { global.history.replaceState(null, '', '#voyage'); current.place = ''; }
    host.innerHTML = page || passportHtml(trip());
    if (page) {
      speak(placeTracks(trip(), current.place));
      global.scrollTo(0, 0);
      doc.getElementById('voyage-place-title').focus({ preventScroll: true });
      return;
    }
    // Coming back from a place keeps that stamp in view and stays quiet; opening the passport speaks.
    var back = was.place ? host.querySelector('.voyage-stamp[data-place="' + was.place.replace(/[^a-z0-9-]/g, '') + '"]') : null;
    if (back) { back.scrollIntoView({ block: 'center' }); back.focus({ preventScroll: true }); return; }
    speak([usable(trip()) ? 'voyage-intro' : 'voyage-empty']);
    global.scrollTo(0, 0);
    doc.getElementById('voyage-title').focus({ preventScroll: true });
  }

  api.route = route;
  global.WonderVoyage = api;
})(typeof window !== 'undefined' ? window : globalThis);
