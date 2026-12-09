/* Scale explorer: checkpoint data and pure helpers (no DOM). Plain ES2017 for Safari 15.
   Every checkpoint stores one measurement in metres. The size shown on screen is always produced from
   that number by formatLength(), so the label and the data cannot disagree. scripts/scale.test.mjs checks
   ordering, units, ratios and narration length. The picture icons in the UI are symbols, not to scale. */
(function (root) {
  'use strict';

  var LIGHT_YEAR = 9460730472580800;   // metres, IAU definition
  var AU = 149597870700;               // metres, IAU 2012 Resolution B2 (exact)
  var PERSON = 1.7;                    // metres: a round comparison height, not an official average

  // measure: what the number measures, so "width" is never confused with "distance".
  // sig: significant figures shown. exact: no "about" (defined or surveyed value).
  var checkpoints = [
    { id: 'proton', name: 'Proton', icon: '➕', measure: 'Width across', meters: 1.68e-15, sig: 2,
      say: 'A proton sits in the middle of every hydrogen atom. It is less than two millionths of a billionth of a metre wide. That is unimaginably small.',
      source: 'Proton charge radius 0.8414 fm, CODATA 2018 (NIST); width is twice that.',
      note: 'A proton has no hard edge, so its size is a measured radius doubled.' },
    { id: 'hydrogen-atom', name: 'Hydrogen atom', icon: '⚛️', measure: 'Width across', meters: 1.06e-10, sig: 3,
      say: 'A hydrogen atom is the smallest kind of atom. Its cloud of electrons is about a tenth of a billionth of a metre wide, tens of thousands of times wider than the proton inside it.',
      source: 'Bohr radius 5.29177 × 10⁻¹¹ m, CODATA 2018 (NIST); width is twice that.',
      note: 'An atom has a fuzzy edge. This is the typical size of its electron cloud.' },
    { id: 'dna', name: 'DNA double helix', icon: '🧬', measure: 'Width across', meters: 2e-9, sig: 1,
      say: 'DNA is the twisted ladder that stores the instructions for building a living thing. It is only about two billionths of a metre wide, but one human cell packs a few metres of it.',
      source: 'About 2 nm for the common B-form double helix, a standard molecular-biology reference value.',
      note: 'The exact width depends slightly on the form of the DNA.' },
    { id: 'virus', name: 'Flu virus', icon: '🦠', measure: 'Width across', meters: 1e-7, sig: 1,
      say: 'A flu virus is about a hundred billionths of a metre across. You cannot see one even with a school microscope.',
      source: 'Influenza virus particles measure roughly 80 to 120 nm (CDC).',
      note: 'Viruses vary a lot. This is a typical round figure.' },
    { id: 'bacterium', name: 'Bacterium (E. coli)', icon: '🧫', measure: 'Length', meters: 2e-6, sig: 1,
      say: 'A bacterium is a living thing made of just one cell. This kind is about two millionths of a metre long, so more than a hundred could line up across a full stop.',
      source: 'Escherichia coli cells are about 2 µm long and 0.5 µm wide (microbiology references).',
      note: 'Bacteria come in many shapes and sizes.' },
    { id: 'red-blood-cell', name: 'Red blood cell', icon: '🩸', measure: 'Width across', meters: 7e-6, sig: 1,
      say: 'Red blood cells carry oxygen around your body. Each one is about seven millionths of a metre wide, and you have trillions of them.',
      source: 'Human red blood cells are about 6 to 8 µm across (US National Library of Medicine).',
      note: 'Healthy cells vary a little from person to person.' },
    { id: 'hair', name: 'Human hair', icon: '💇', measure: 'Width across', meters: 7e-5, sig: 1,
      say: 'A single hair is about seventy millionths of a metre thick. That is ten times wider than a red blood cell, and you can just about see it with your eyes.',
      source: 'Human hair widths range from about 20 to 180 µm; 70 µm is a typical value.',
      note: 'Hair thickness differs between people, and along a single hair.' },
    { id: 'honeybee', name: 'Honeybee', icon: '🐝', measure: 'Length', meters: 1.3e-2, sig: 2,
      say: 'A worker honeybee is about a centimetre and a bit long. For the first time on this journey, you can hold something in your hand.',
      source: 'Worker honeybees are about 1.2 to 1.5 cm long (university entomology references).',
      note: 'Length of the body, not counting wings.' },
    { id: 'person', name: 'A person', icon: '🧍', measure: 'Height', meters: 1.7, sig: 2,
      say: 'This is you, give or take. Adults are about one and a half to two metres tall. Every other size here is compared with this.',
      source: 'A round figure for comparison; adult heights vary widely and the world average is about 1.65 to 1.7 m.',
      note: 'The comparison height used for “times a person” on this page.' },
    { id: 'blue-whale', name: 'Blue whale', icon: '🐋', measure: 'Length', meters: 25, sig: 2,
      say: 'The blue whale is the biggest animal that has ever been measured. A typical adult is about twenty-five metres long, about as long as two school buses end to end.',
      source: 'NOAA Fisheries: blue whales reach up to about 30 m; typical adults are about 24 to 27 m.',
      note: 'The longest individuals reach about thirty metres.' },
    { id: 'everest', name: 'Mount Everest', icon: '🏔️', measure: 'Height above sea level', meters: 8849, sig: 4, exact: true, unit: 'm',
      say: 'Mount Everest is the highest mountain above sea level. It stands almost nine kilometres tall.',
      source: '8,848.86 m, joint China and Nepal survey announced in 2020.',
      note: 'Measured from sea level, not from the mountain’s base.' },
    { id: 'moon', name: 'The Moon', icon: '🌕', measure: 'Width across', meters: 3.4748e6, sig: 4, exact: true,
      say: 'The Moon is about three and a half thousand kilometres across. It is a little more than a quarter as wide as Earth.',
      source: 'Mean diameter 3,474.8 km (NASA Moon Fact Sheet).' },
    { id: 'earth', name: 'Earth', icon: '🌍', measure: 'Width across', meters: 1.2742e7, sig: 5, exact: true,
      say: 'Earth is about twelve and a half thousand kilometres across. That is the whole world, and nearly four times the Moon.',
      source: 'Mean diameter 12,742 km (NASA Earth Fact Sheet).',
      note: 'Earth is slightly wider at the equator than from pole to pole.' },
    { id: 'jupiter', name: 'Jupiter', icon: '🟠', measure: 'Width across the equator', meters: 1.42984e8, sig: 3, exact: true,
      say: 'Jupiter is the biggest planet. More than eleven Earths would fit across it.',
      source: 'Equatorial diameter 142,984 km (NASA Jupiter Fact Sheet).' },
    { id: 'sun', name: 'The Sun', icon: '☀️', measure: 'Width across', meters: 1.3914e9, sig: 4, exact: true,
      say: 'The Sun is a star. It is almost one and a half million kilometres across, nearly ten times wider than Jupiter.',
      source: 'Diameter 1,391,400 km (NASA Sun Fact Sheet).' },
    { id: 'earth-sun', name: 'Earth to the Sun', icon: '↔️', measure: 'Distance', meters: AU, sig: 4, exact: true, alt: 'about 150 million km',
      say: 'The distance from Earth to the Sun is called one astronomical unit. Light from the Sun takes about eight minutes to get here.',
      source: '1 astronomical unit = 149,597,870,700 m, defined exactly by the IAU in 2012.' },
    { id: 'sun-neptune', name: 'Sun to Neptune', icon: '🔵', measure: 'Distance', meters: 4.495e12, sig: 2, alt: 'about 4.5 billion km',
      say: 'Neptune is the farthest planet from the Sun. It orbits thirty times farther out than Earth does.',
      source: 'Neptune semi-major axis 4,495 million km, about 30 AU (NASA Neptune Fact Sheet).',
      note: 'Neptune’s orbit is almost a circle, so this is its average distance.' },
    { id: 'proxima', name: 'Sun to Proxima Centauri', icon: '⭐', measure: 'Distance', meters: 4.0175e16, sig: 3,
      say: 'Proxima Centauri is the nearest star beyond the Sun. Its light takes more than four years to reach us.',
      source: 'About 4.25 light-years (ESA Gaia mission distance).' },
    { id: 'milky-way', name: 'The Milky Way', icon: '🌌', measure: 'Width across', meters: 9.4607e20, sig: 1,
      say: 'The Milky Way is our galaxy, a great wheel of stars. It is about a hundred thousand light-years across, and the Sun is just one of its hundreds of billions of stars.',
      source: 'About 100,000 light-years across (NASA).',
      note: 'The edge is not sharp, so this is a rounded estimate.' },
    { id: 'universe', name: 'The observable universe', icon: '✨', measure: 'Width across', meters: 8.8e26, sig: 2,
      say: 'The observable universe is everything we could possibly see from Earth. It is about ninety-three billion light-years across, and it is the biggest size we can measure.',
      source: 'About 93 billion light-years (cosmology estimate, for example Gott et al. 2005).',
      note: 'The whole universe may be much larger than the part we can see.' }
  ];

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
    nearest: nearest, neighbour: neighbour, freshProgress: freshProgress, migrate: migrate
  };
})(typeof window !== 'undefined' ? window : globalThis);
