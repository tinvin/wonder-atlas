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
     visits: [{year: 2020, place: 'id'}]                    in the order they happened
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
      (p.photos || []).forEach(function (ph) {
        if (!ph || !ph.file || !ph.alt || !ph.credit) out.push('Picture without file, alt or credit: ' + p.id);
        else if (!ph.say) out.push('Picture without a fact: ' + p.id);
      });
    });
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
    return list;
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

  // Track ids of the recorded lines.
  function placeClip(p) { return 'voyage-place-' + p.id; }
  function countryClip(c) { return 'voyage-country-' + c.code; }
  function yearClip(year) { return 'voyage-year-' + year; }

  function factClip(p, i) { return 'voyage-fact-' + p.id + '-' + (i + 1); }

  // Every line the trip can say, {clip id: words}: each place, each picture's fact, each country and each year.
  function narration(trip) {
    var out = {};
    trip = trip || core.trip;
    if (!trip) return out;
    (trip.places || []).forEach(function (p) {
      out[placeClip(p)] = clean(p.name) + ' ' + clean(p.say);
      (p.photos || []).forEach(function (ph, i) { if (ph && ph.say) out[factClip(p, i)] = clean(ph.say); });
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
    mapPoint: mapPoint, placeClip: placeClip, factClip: factClip, countryClip: countryClip, yearClip: yearClip, narration: narration
  };
  global.VoyageCore = core;
  if (typeof module !== 'undefined' && module.exports) module.exports = core;
})(typeof window !== 'undefined' ? window : globalThis);
