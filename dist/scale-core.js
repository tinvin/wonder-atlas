/* Scale explorer: the code shared by the UI (scale.js), scripts/scale.test.mjs and the narration
   build. The checkpoints are private R2 data in scale-data.js, which passes them to
   ScaleCore.use. Plain ES2017 for Safari 15.
   Every checkpoint stores one measurement in metres. The size shown on screen is always produced from
   that number by formatLength(), so the label and the data cannot disagree. The pictures in the UI
   (scale-art.js) show what a thing looks like; only the stage compares two of them at true scale. */
(function (root) {
  'use strict';

  var LIGHT_YEAR = 9460730472580800;   // metres, IAU definition
  var AU = 149597870700;               // metres, IAU 2012 Resolution B2 (exact)
  var PERSON = 1.7;                    // metres: a round comparison height, not an official average

  // Filled by scale-data.js through use(); the helpers below read this same array.
  var checkpoints = [];
  // Human fact check of every measurement against its source, passed in with the data:
  // { status: 'pending' } until a person approves it with { status: 'approved', by, at: 'YYYY-MM-DD' }.
  var review = { status: 'pending' };
  function use(list, checked) {
    checkpoints.length = 0;
    (list || []).forEach(function (c) { checkpoints.push(c); });
    review = checked || { status: 'pending' };
    root.ScaleCore.review = review;
    return checkpoints;
  }
  function reviewProblems(r) {
    if (!r || (r.status !== 'pending' && r.status !== 'approved')) return ['review.status must be pending or approved'];
    if (r.status !== 'approved') return [];
    var out = [];
    if (!r.by || !String(r.by).trim()) out.push('review.by is required once approved');
    if (!/^\d{4}-\d{2}-\d{2}$/.test(String(r.at || ''))) out.push('review.at must be a YYYY-MM-DD date once approved');
    return out;
  }
  function reviewedText(r) {
    return r && r.status === 'approved' && !reviewProblems(r).length ? 'Measurements checked ' + r.at + '.' : '';
  }

  // The slider covers a little more than the smallest and largest checkpoint.
  var LOG_MIN = -16, LOG_MAX = 27.5, STEPS_PER_DECADE = 20;
  var SLIDER_MAX = Math.round((LOG_MAX - LOG_MIN) * STEPS_PER_DECADE);
  var WINDOW_DECADES = 6;

  var units = [
    { m: 1e-15, short: 'fm', long: 'femtometres', one: 'femtometre' },
    { m: 1e-12, short: 'pm', long: 'picometres', one: 'picometre' },
    { m: 1e-9, short: 'nm', long: 'nanometres', one: 'nanometre' },
    { m: 1e-6, short: 'µm', long: 'micrometres', one: 'micrometre' },
    { m: 1e-3, short: 'mm', long: 'millimetres', one: 'millimetre' },
    { m: 1, short: 'm', long: 'metres', one: 'metre' },
    { m: 1e3, short: 'km', long: 'kilometres', one: 'kilometre' },
    { m: 1e9, short: 'million km', long: 'million kilometres', one: 'million kilometres' },
    { m: AU, short: 'AU', long: 'astronomical units', one: 'astronomical unit' },
    { m: LIGHT_YEAR, short: 'light-years', long: 'light-years', one: 'light-year' }
  ];

  function logOf(meters) { return Math.log(meters) / Math.LN10; }
  function sliderToLog(v) { return LOG_MIN + v / STEPS_PER_DECADE; }
  function logToSlider(l) { return Math.round((l - LOG_MIN) * STEPS_PER_DECADE); }
  function clampLog(l) { return Math.min(LOG_MAX, Math.max(LOG_MIN, l)); }

  function group(n) { return String(n).replace(/\B(?=(\d{3})+(?!\d))/g, ','); }
  // Round to `sig` significant figures and write it without exponents.
  function number(v, sig) {
    var r = Number(v.toPrecision(sig));
    if (r >= 1e6) return group(Math.round(r));
    if (r >= 1000) return group(Math.round(r));
    var s = String(r);
    return s.indexOf('e') >= 0 ? r.toFixed(Math.max(0, sig - 1 - Math.floor(logOf(r)))) : s;
  }
  function unitFor(meters) {
    var pick = units[0];
    for (var i = 0; i < units.length; i++) if (meters >= units[i].m * 0.9999999) pick = units[i];
    return pick;
  }
  // formatLength(3.4748e6, 4) -> { value: 3475, unit: 'km', text: '3,475 km' }
  function formatLength(meters, sig, unitName) {
    var u = unitFor(meters), v, text;
    for (var k = 0; unitName && k < units.length; k++) if (units[k].short === unitName) u = units[k];
    v = meters / u.m;
    sig = sig || 2;
    if (u.short === 'light-years' && v >= 1e9) text = number(v / 1e9, sig) + ' billion light-years';
    else if (u.short === 'light-years' && v === 1) text = '1 light-year';
    else text = number(v, sig) + ' ' + u.short;
    return { value: v, unit: u.short, text: text };
  }

  var sup = { '-': '⁻', '0': '⁰', '1': '¹', '2': '²', '3': '³', '4': '⁴', '5': '⁵', '6': '⁶', '7': '⁷', '8': '⁸', '9': '⁹' };
  function power(n) { return '10' + String(n).replace(/./g, function (c) { return sup[c]; }); }

  // "63 thousand", "7.5 million", "1.0 × 10¹⁵". Used for "times bigger".
  function times(r) {
    if (r < 10) return String(Math.round(r * 10) / 10).replace(/\.0$/, '');
    var s = Number(r.toPrecision(2));
    if (s < 1e3) return String(s);
    var scales = [[1e3, 'thousand'], [1e6, 'million'], [1e9, 'billion']];
    for (var i = scales.length - 1; i >= 0; i--) {
      if (s >= scales[i][0] && s < scales[i][0] * 1e3) {
        return String(Number((s / scales[i][0]).toPrecision(2))) + ' ' + scales[i][1];
      }
    }
    var e = Math.floor(logOf(s)), m = Number((s / Math.pow(10, e)).toPrecision(2));
    if (m >= 10) { m = 1; e += 1; }
    return String(m) + ' × ' + power(e);
  }

  function sizeText(c) {
    var text = formatLength(c.meters, c.sig, c.unit).text;
    return (c.exact ? '' : 'about ') + text;
  }
  // "30 times the one before" in words, or null for the first checkpoint.
  function versusPrevious(i) {
    if (i <= 0) return null;
    var r = checkpoints[i].meters / checkpoints[i - 1].meters;
    return { ratio: r, text: 'About ' + times(r) + ' times bigger than the last stop, ' + checkpoints[i - 1].name + '.' };
  }
  function versusPerson(c) {
    var r = c.meters / PERSON;
    if (c.id === 'person') return { ratio: 1, text: 'This is the size everything else is compared with.' };
    if (r >= 0.7 && r <= 1.4) return { ratio: r, text: 'About a person’s height.' };
    if (r > 1) return { ratio: r, text: 'About ' + times(r) + ' times a person’s height.' };
    return { ratio: r, text: 'A person’s height is about ' + times(1 / r) + ' times this size.' };
  }

  // Index of the checkpoint nearest a position on the log scale (ties go to the smaller).
  function nearest(log) {
    var best = 0, gap = Infinity;
    for (var i = 0; i < checkpoints.length; i++) {
      var d = Math.abs(logOf(checkpoints[i].meters) - log);
      if (d < gap) { gap = d; best = i; }
    }
    return best;
  }
  // The next checkpoint above (dir = 1) or below (dir = -1) a position, or the same one at the ends.
  function neighbour(log, dir) {
    var eps = 0.02, i;
    if (dir > 0) {
      for (i = 0; i < checkpoints.length; i++) if (logOf(checkpoints[i].meters) > log + eps) return i;
      return checkpoints.length - 1;
    }
    for (i = checkpoints.length - 1; i >= 0; i--) if (logOf(checkpoints[i].meters) < log - eps) return i;
    return 0;
  }

  var STORAGE_KEY = 'wonder-scale-v1';
  function freshProgress() { return { v: 1, log: logOf(PERSON), seen: [] }; }
  // Accepts anything stored (or nothing) and returns a valid object; never throws.
  function migrate(raw) {
    var p = freshProgress(), data;
    try { data = typeof raw === 'string' ? JSON.parse(raw) : raw; } catch (e) { return p; }
    if (!data || typeof data !== 'object' || data.v !== 1) return p;
    if (typeof data.log === 'number' && isFinite(data.log)) p.log = clampLog(data.log);
    if (Array.isArray(data.seen)) {
      var ids = checkpoints.map(function (c) { return c.id; });
      data.seen.forEach(function (id) { if (ids.indexOf(id) >= 0 && p.seen.indexOf(id) < 0) p.seen.push(id); });
    }
    return p;
  }

  root.ScaleCore = {
    STORAGE_KEY: STORAGE_KEY, LIGHT_YEAR: LIGHT_YEAR, AU: AU, PERSON: PERSON,
    LOG_MIN: LOG_MIN, LOG_MAX: LOG_MAX, STEPS_PER_DECADE: STEPS_PER_DECADE, SLIDER_MAX: SLIDER_MAX, WINDOW_DECADES: WINDOW_DECADES,
    checkpoints: checkpoints, units: units, logOf: logOf, sliderToLog: sliderToLog, logToSlider: logToSlider, clampLog: clampLog,
    formatLength: formatLength, sizeText: sizeText, times: times, power: power, versusPrevious: versusPrevious, versusPerson: versusPerson,
    nearest: nearest, neighbour: neighbour, freshProgress: freshProgress, migrate: migrate, use: use,
    review: review, reviewProblems: reviewProblems, reviewedText: reviewedText
  };
})(typeof window !== 'undefined' ? window : globalThis);
