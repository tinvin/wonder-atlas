/* Voyage: a travel passport of the real places a child has visited. Code only; the trips are private
   data (voyage-data.js, an R2 browser asset) that call VoyageCore.use(trip).
   The audience cannot read yet, so every place, flag and year has a recorded line (narration()),
   played through FeatureVoice. Plain ES5 for Safari 15; the helpers are pure for the tests and for
   scripts/feature-narration.mjs, which records the lines.

   trip = {
     map: {photo: '/media/…', alt, credit, page},          equirectangular world picture (optional)
     countries: [{code: 'xx', flag: '🏳️', name: 'Name', lat, lon, nudge: [dx, dy]}],
     places: [{id, name, country: 'xx', lat, lon, say, unsure?, photos: [{file, alt, credit, page, say}]}],
                                                            say: a fact about that picture
     visits: [{year: 2020, place: 'id'}],                   in the order they happened
     regulars: [{place: 'id', badge: '🏠'}],               optional: places the child goes to again and again (home, family, work,
                                                            friends); not in the year pages, shown on their own page and on the map
     spotlight: {icon, name, say, places: ['id']},          optional: one big trip shown first
     themes: [{id, icon, name, say, photos?: [photo]}]      optional: things the child loves; a place photo joins one with
                                                            photo.themes: ['id']; photos here belong to the theme alone
   } */
(function (global) {
  'use strict';
  var ID = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

  function own(o, k) { return !!o && Object.prototype.hasOwnProperty.call(o, k); }
  function clean(text) { var t = String(text == null ? '' : text).trim(); return /[.!?]$/.test(t) ? t : t + '.'; }

  // Checks a trip and returns its problems (empty when it is usable).
  function problems(trip) {
    var out = [], places = {}, countries = {};
    if (!trip || typeof trip !== 'object') return ['No trip data.'];
    (trip.countries || []).forEach(function (c) {
      if (!c || !ID.test(c.code || '')) out.push('Country with a bad code.');
      else if (own(countries, c.code)) out.push('Country listed twice: ' + c.code);
      else countries[c.code] = c;
      if (c && (!c.name || !c.flag)) out.push('Country without a name or flag: ' + c.code);
    });
    (trip.places || []).forEach(function (p) {
      if (!p || !ID.test(p.id || '')) { out.push('Place with a bad id.'); return; }
      if (own(places, p.id)) out.push('Place listed twice: ' + p.id);
      places[p.id] = p;
      if (!own(countries, p.country)) out.push('Place in an unknown country: ' + p.id);
      if (!p.name || !p.say) out.push('Place without a name or words: ' + p.id);
      if (!p.photos || !p.photos.length) out.push('Place without a picture: ' + p.id);
      if (trip.map && (!isFinite(p.lat) || !isFinite(p.lon) || p.lat === null || p.lon === null)) out.push('Place without a position: ' + p.id);
      (p.photos || []).forEach(function (ph) {
        if (!ph || !ph.file || !ph.alt || !ph.credit) out.push('Picture without file, alt or credit: ' + p.id);
        else if (!ph.say) out.push('Picture without a fact: ' + p.id);
      });
    });
    var themes = {};
    (trip.themes || []).forEach(function (t) {
      if (!t || !ID.test(t.id || '')) { out.push('Theme with a bad id.'); return; }
      if (own(themes, t.id)) out.push('Theme listed twice: ' + t.id);
      themes[t.id] = t;
      if (!t.name || !t.say || !t.icon) out.push('Theme without a name, icon or words: ' + t.id);
      (t.photos || []).forEach(function (ph) {
        if (!ph || !ph.file || !ph.alt || !ph.credit) out.push('Theme picture without file, alt or credit: ' + t.id);
        else if (!ph.say) out.push('Theme picture without a fact: ' + t.id);
      });
    });
    (trip.places || []).forEach(function (p) {
      (p && p.photos || []).forEach(function (ph) {
        (ph && ph.themes || []).forEach(function (id) { if (!own(themes, id)) out.push('Picture in an unknown theme: ' + p.id + ' ' + id); });
      });
    });
    (trip.themes || []).forEach(function (t) {
      if (t && own(themes, t.id) && !themePictures(trip, t.id).length) out.push('Theme without a picture: ' + t.id);
    });
    (trip.regulars || []).forEach(function (r) {
      if (!r || !own(places, r.place)) out.push('Regular place is unknown: ' + (r && r.place));
      else if (!r.badge) out.push('Regular place without a badge: ' + r.place);
    });
    if (trip.spotlight) {
      var sp = trip.spotlight;
      if (!sp.icon || !sp.name || !sp.say) out.push('Spotlight without an icon, name or words.');
      if (!sp.places || !sp.places.length) out.push('Spotlight without places.');
      (sp.places || []).forEach(function (id) { if (!own(places, id)) out.push('Spotlight place is unknown: ' + id); });
    }
    if (!trip.visits || !trip.visits.length) out.push('No visits.');
    (trip.visits || []).forEach(function (v) {
      if (!v || !own(places, v.place)) out.push('Visit to an unknown place: ' + (v && v.place));
      if (!v || !(v.year >= 1900 && v.year <= 2200) || Math.floor(v.year) !== v.year) out.push('Visit with a bad year: ' + (v && v.place));
    });
    return out;
  }

  // Years in order, each with its visits (in trip order) and the places they lead to.
  function years(trip) {
    var by = {}, order = [];
    (trip.visits || []).forEach(function (v, i) {
      if (!own(by, v.year)) { by[v.year] = []; order.push(v.year); }
      by[v.year].push({ index: i, year: v.year, place: v.place });
    });
    order.sort(function (a, b) { return a - b; });
    return order.map(function (y) { return { year: y, visits: by[y] }; });
  }

  // Places in the order they were first visited, each with every year it was visited.
  function placesInOrder(trip) {
    var seen = {}, list = [], byId = {};
    (trip.places || []).forEach(function (p) { byId[p.id] = p; });
    years(trip).forEach(function (y) {
      y.visits.forEach(function (v) {
        if (!own(byId, v.place)) return;
        if (!own(seen, v.place)) { seen[v.place] = { place: byId[v.place], years: [] }; list.push(seen[v.place]); }
        if (seen[v.place].years.indexOf(v.year) < 0) seen[v.place].years.push(v.year);
      });
    });
    // Places the child goes to again and again come after the trips, with no years.
    (trip.regulars || []).forEach(function (r) {
      if (own(byId, r.place) && !own(seen, r.place)) { seen[r.place] = { place: byId[r.place], years: [], regular: r }; list.push(seen[r.place]); }
      else if (own(seen, r.place)) seen[r.place].regular = r;
    });
    return list;
  }

  function placeById(trip, id) {
    var list = trip.places || [];
    for (var i = 0; i < list.length; i++) if (list[i].id === id) return list[i];
    return null;
  }

  // Every picture that belongs to a theme: tagged place pictures first (in trip order), then the theme's own.
  // Each is {place, photo, index, clip} (place is null for a theme's own picture).
  function themePictures(trip, id) {
    var out = [], theme = null;
    (trip.themes || []).forEach(function (t) { if (t && t.id === id) theme = t; });
    if (!theme) return out;
    placesInOrder(trip).forEach(function (e) {
      (e.place.photos || []).forEach(function (ph, i) {
        if (ph && (ph.themes || []).indexOf(id) >= 0) out.push({ place: e.place, photo: ph, index: i, clip: factClip(e.place, i) });
      });
    });
    (theme.photos || []).forEach(function (ph, i) { out.push({ place: null, photo: ph, index: i, clip: themeFactClip(theme, i) }); });
    return out;
  }

  // Countries visited, in the order they were first visited.
  function countriesInOrder(trip) {
    var byCode = {}, out = [], seen = {};
    (trip.countries || []).forEach(function (c) { byCode[c.code] = c; });
    placesInOrder(trip).forEach(function (entry) {
      var code = entry.place.country;
      if (own(byCode, code) && !own(seen, code)) { seen[code] = true; out.push(byCode[code]); }
    });
    return out;
  }

  // A latitude and longitude on an equirectangular world picture, as percentages from the top left.
  function mapPoint(lat, lon) {
    var x = (Number(lon) + 180) / 360 * 100, y = (90 - Number(lat)) / 180 * 100;
    return { x: Math.min(100, Math.max(0, x)), y: Math.min(100, Math.max(0, y)) };
  }

  // The map view. The picture is shown at a base size that covers the box (it is twice as wide as tall), then
  // scaled by k >= 1 and moved by (x, y) pixels; x and y are never positive, so the picture always fills the box.
  var MAX_ZOOM = 24;
  function clamp(v, lo, hi) { return Math.min(hi, Math.max(lo, v)); }
  function baseSize(cw, ch) { var w = Math.max(cw, 2 * ch); return { w: w, h: w / 2 }; }
  function clampView(view, cw, ch) {
    var b = baseSize(cw, ch), k = clamp(Number(view.k) || 1, 1, MAX_ZOOM);
    return { k: k, x: clamp(Number(view.x) || 0, Math.min(0, cw - b.w * k), 0), y: clamp(Number(view.y) || 0, Math.min(0, ch - b.h * k), 0) };
  }
  // Zoom by factor, keeping the point (px, py) of the box where it is.
  function zoomAt(view, factor, px, py, cw, ch) {
    var k = clamp(view.k * factor, 1, MAX_ZOOM), r = k / view.k;
    return clampView({ k: k, x: px - (px - view.x) * r, y: py - (py - view.y) * r }, cw, ch);
  }
  // The view that shows all the points ({x, y} in percent of the picture), with some room around them.
  function fitView(points, cw, ch, maxZoom) {
    var b = baseSize(cw, ch), pad = 0.14;
    if (!points || !points.length) return clampView({ k: 1, x: 0, y: 0 }, cw, ch);
    var x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
    points.forEach(function (p) {
      var px = p.x / 100 * b.w, py = p.y / 100 * b.h;
      x0 = Math.min(x0, px); x1 = Math.max(x1, px); y0 = Math.min(y0, py); y1 = Math.max(y1, py);
    });
    var spanX = Math.max(x1 - x0, b.w * 0.012), spanY = Math.max(y1 - y0, b.w * 0.012);
    var k = clamp(Math.min(cw * (1 - 2 * pad) / spanX, ch * (1 - 2 * pad) / spanY, maxZoom || 8), 1, MAX_ZOOM);
    return clampView({ k: k, x: cw / 2 - (x0 + x1) / 2 * k, y: ch / 2 - (y0 + y1) / 2 * k }, cw, ch);
  }

  // Track ids of the recorded lines.
  function placeClip(p) { return 'voyage-place-' + p.id; }
  function countryClip(c) { return 'voyage-country-' + c.code; }
  function yearClip(year) { return 'voyage-year-' + year; }

  function factClip(p, i) { return 'voyage-fact-' + p.id + '-' + (i + 1); }
  function themeClip(t) { return 'voyage-love-' + t.id; }
  function themeFactClip(t, i) { return 'voyage-love-' + t.id + '-' + (i + 1); }

  // Every line the trip can say, {clip id: words}: each place, each picture's fact, each country and each year.
  function narration(trip) {
    var out = {};
    trip = trip || core.trip;
    if (!trip) return out;
    (trip.places || []).forEach(function (p) {
      out[placeClip(p)] = clean(p.name) + ' ' + clean(p.say);
      (p.photos || []).forEach(function (ph, i) { if (ph && ph.say) out[factClip(p, i)] = clean(ph.say); });
    });
    if (trip.spotlight) out['voyage-spotlight'] = clean(trip.spotlight.name) + ' ' + clean(trip.spotlight.say);
    (trip.themes || []).forEach(function (t) {
      out[themeClip(t)] = clean(t.name) + ' ' + clean(t.say);
      (t.photos || []).forEach(function (ph, i) { if (ph && ph.say) out[themeFactClip(t, i)] = clean(ph.say); });
    });
    countriesInOrder(trip).forEach(function (c) { out[countryClip(c)] = clean(c.name.replace(/^\w/, function (l) { return l.toUpperCase(); })).replace(/\.$/, '!'); });
    years(trip).forEach(function (y) {
      var n = y.visits.length;
      out[yearClip(y.year)] = y.year + '! ' + (n === 1 ? 'One place.' : n + ' places.');
    });
    return out;
  }

  var core = {
    trip: null,
    use: function (trip) { core.trip = trip; return core; },
    problems: problems, years: years, placesInOrder: placesInOrder, countriesInOrder: countriesInOrder,
    mapPoint: mapPoint, placeById: placeById, themePictures: themePictures, themeClip: themeClip, themeFactClip: themeFactClip,
    MAX_ZOOM: MAX_ZOOM, baseSize: baseSize, clampView: clampView, zoomAt: zoomAt, fitView: fitView, placeClip: placeClip, factClip: factClip, countryClip: countryClip, yearClip: yearClip, narration: narration
  };
  global.VoyageCore = core;
  if (typeof module !== 'undefined' && module.exports) module.exports = core;
})(typeof window !== 'undefined' ? window : globalThis);
