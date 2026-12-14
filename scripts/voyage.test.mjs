// Voyage: the picture travel passport (dist/voyage-core.js, dist/voyage.js). Fixtures are invented.
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createRequire} from 'node:module';

const require = createRequire(import.meta.url);
const core = require('../dist/voyage-core.js');
globalThis.VoyageCore = core;
const page = require('../dist/voyage.js');
const read = file => readFileSync(new URL('../' + file, import.meta.url), 'utf8');

const photo = name => ({file: '/media/voyage/' + name + '.webp', alt: 'A picture of ' + name, credit: 'Invented credit', say: 'A fact about ' + name});
const trip = {
  map: {photo: '/media/voyage/world.webp', alt: 'The world', credit: 'Invented map'},
  countries: [
    {code: 'aa', flag: '🏳️', name: 'the hill land', lat: 10, lon: 20},
    {code: 'bb', flag: '🏴', name: 'Sea Land', lat: -30, lon: -60, nudge: [1, -2]}],
  places: [
    {id: 'hill-town', name: 'Hill Town', country: 'aa', lat: 10, lon: 20, say: 'A town on a hill', photos: [photo('hill'), photo('hill-2')]},
    {id: 'sea-port', name: 'Sea Port', country: 'bb', lat: -30, lon: -60, say: 'Boats in a harbour!', photos: [photo('port')]},
    {id: 'far-isle', name: 'Far Isle', country: 'bb', lat: -31, lon: -61, say: 'A tiny island', unsure: true, photos: [photo('isle')]},
    {id: 'home-hill', name: 'Home Hill', country: 'aa', lat: 10.2, lon: 20.1, say: 'Our street is here', photos: [photo('street')]},
    {id: 'castle-rock', name: 'Castle Rock', country: 'aa', lat: 11, lon: 22, say: 'A rock with a castle', photos: [{...photo('castle'), themes: ['towers']}, photo('rock')]}],
  regulars: [{place: 'home-hill', badge: '🏠'}],
  spotlight: {icon: '🎡', name: 'The big trip', say: 'We rode a giant wheel', places: ['sea-port', 'far-isle']},
  themes: [{id: 'towers', icon: '🏰', name: 'Towers', say: 'Towers are tall', photos: [photo('tower')]}, {id: 'boats', icon: '⛵', name: 'Boats', say: 'Boats float', photos: [photo('boat-1'), photo('boat-2')]}],
  visits: [{year: 2021, place: 'sea-port'}, {year: 2020, place: 'hill-town'}, {year: 2021, place: 'far-isle'}, {year: 2022, place: 'hill-town'}, {year: 2022, place: 'castle-rock'}]
};

test('a trip is checked before it is shown', () => {
  assert.deepEqual(core.problems(trip), []);
  assert.deepEqual(core.problems(null), ['No trip data.']);
  const bad = structuredClone(trip);
  bad.places[0].photos[0].credit = '';
  bad.visits.push({year: 20.5, place: 'nowhere'});
  bad.places[1].photos[0].say = '';
  bad.places.push({id: 'Bad Id'});
  assert.deepEqual(core.problems(bad), ['Picture without file, alt or credit: hill-town', 'Picture without a fact: sea-port', 'Place with a bad id.',
    'Visit to an unknown place: nowhere', 'Visit with a bad year: nowhere']);
});

test('years, places and countries come in the order they happened', () => {
  assert.deepEqual(core.years(trip).map(y => [y.year, y.visits.map(v => v.place)]),
    [[2020, ['hill-town']], [2021, ['sea-port', 'far-isle']], [2022, ['hill-town', 'castle-rock']]]);
  assert.deepEqual(core.placesInOrder(trip).map(e => [e.place.id, e.years]),
    [['hill-town', [2020, 2022]], ['sea-port', [2021]], ['far-isle', [2021]], ['castle-rock', [2022]], ['home-hill', []]],
    'places that are not trips come last, with no years');
  assert.deepEqual(core.countriesInOrder(trip).map(c => c.code), ['aa', 'bb']);
  assert.deepEqual(core.mapPoint(0, 0), {x: 50, y: 50});
  assert.deepEqual(core.mapPoint(90, -180), {x: 0, y: 0});
});

test('a trip with a bad home place, spotlight or theme is refused', () => {
  const bad = structuredClone(trip);
  bad.regulars.push({place: 'nowhere', badge: '🏠'}, {place: 'sea-port'});
  bad.spotlight.places.push('nowhere');
  bad.themes.push({id: 'empty', icon: '🫥', name: 'Empty', say: 'Nothing'}, {id: 'towers', icon: '🏯', name: 'Again', say: 'Twice'});
  bad.places[0].photos[0].themes = ['missing'];
  assert.deepEqual(core.problems(bad).sort(), ['Picture in an unknown theme: hill-town missing', 'Theme listed twice: towers', 'Theme without a picture: empty',
    'Regular place is unknown: nowhere', 'Regular place without a badge: sea-port', 'Spotlight place is unknown: nowhere'].sort());
  const unplaced = structuredClone(trip);
  delete unplaced.places[1].lat;
  assert.deepEqual(core.problems(unplaced), ['Place without a position: sea-port']);
});

test('every place, picture, country, year, theme and spotlight has a line to record', () => {
  const lines = core.narration(trip);
  assert.equal(lines['voyage-place-hill-town'], 'Hill Town. A town on a hill.');
  assert.equal(lines['voyage-fact-hill-town-2'], 'A fact about hill-2.');
  assert.equal(lines['voyage-place-home-hill'], 'Home Hill. Our street is here.', 'a home place says its name too');
  assert.equal(lines['voyage-fact-castle-rock-1'], 'A fact about castle.');
  assert.equal(lines['voyage-spotlight'], 'The big trip. We rode a giant wheel.');
  assert.equal(lines['voyage-love-towers'], 'Towers. Towers are tall.');
  assert.equal(lines['voyage-love-towers-1'], 'A fact about tower.');
  assert.equal(lines['voyage-love-boats-2'], 'A fact about boat-2.');
  assert.equal(lines['voyage-country-aa'], 'The hill land!');
  assert.equal(lines['voyage-year-2022'], '2022! 2 places.');
  assert.equal(Object.keys(lines).filter(id => id.startsWith('voyage-year-')).length, 3);
  for (const id of Object.keys(lines)) assert.match(id, /^voyage-[a-z0-9]+(?:-[a-z0-9]+)*$/, id);
});

test('a theme gathers tagged place pictures, then its own', () => {
  assert.deepEqual(core.themePictures(trip, 'towers').map(p => [p.place && p.place.id, p.index, p.clip]),
    [['castle-rock', 0, 'voyage-fact-castle-rock-1'], [null, 0, 'voyage-love-towers-1']]);
  assert.deepEqual(core.themePictures(trip, 'boats').map(p => p.clip), ['voyage-love-boats-1', 'voyage-love-boats-2']);
  assert.deepEqual(core.themePictures(trip, 'nope'), []);
  const html = page.themeHtml(trip, 'towers');
  assert.equal((html.match(/class="voyage-picture"/g) || []).length, 2);
  assert.match(html, /data-say="voyage-fact-castle-rock-1"/);
  assert.match(html, /<a class="voyage-card-place" href="#voyage\/castle-rock">/, 'a place picture says where it is from');
  assert.equal((html.match(/voyage-card-place/g) || []).length, 1, 'a theme\'s own picture has no place');
  assert.deepEqual(page.themeTracks(trip, 'towers'), ['voyage-love-towers', 'voyage-tap']);
  assert.equal(page.themeHtml(trip, 'nope'), '');
  assert.deepEqual(page.parseRoute('#voyage/love/towers'), {open: true, place: '', theme: 'towers'});
  assert.deepEqual(page.parseRoute('#voyage/sea-port'), {open: true, place: 'sea-port', theme: ''});
});

test('the map view stays on the picture, zooms where you point and fits places', () => {
  const clamp = v => core.clampView(v, 1000, 600);
  assert.deepEqual(core.baseSize(1000, 600), {w: 1200, h: 600}, 'the picture covers a tall box');
  assert.deepEqual(core.baseSize(1000, 300), {w: 1000, h: 500});
  assert.deepEqual(clamp({k: 1, x: 50, y: 50}), {k: 1, x: 0, y: 0});
  assert.deepEqual(clamp({k: 1, x: -900, y: -9}), {k: 1, x: -200, y: 0});
  assert.deepEqual(clamp({k: 99, x: 0, y: 0}).k, core.MAX_ZOOM);
  assert.equal(clamp({k: 0.2, x: 0, y: 0}).k, 1);
  // The point under the finger stays under the finger.
  const zoomed = core.zoomAt({k: 2, x: -400, y: -100}, 2, 300, 200, 1000, 600);
  assert.equal(zoomed.k, 4);
  assert.deepEqual([(300 - zoomed.x) / zoomed.k, (200 - zoomed.y) / zoomed.k], [(300 + 400) / 2, (200 + 100) / 2]);
  assert.equal(core.zoomAt({k: core.MAX_ZOOM, x: 0, y: 0}, 3, 5, 5, 1000, 600).k, core.MAX_ZOOM);
  // Fit two places: both inside the box with room to spare.
  const pts = [{x: 30, y: 30}, {x: 55, y: 28}], view = core.fitView(pts, 1000, 750, 8), b = core.baseSize(1000, 750);
  assert.ok(view.k > 1 && view.k < 8);
  for (const p of pts) {
    const sx = p.x / 100 * b.w * view.k + view.x, sy = p.y / 100 * b.h * view.k + view.y;
    assert.ok(sx > 50 && sx < 950 && sy > 50 && sy < 700, 'inside the box: ' + sx + ',' + sy);
  }
  assert.equal(core.fitView([{x: 50, y: 50}], 1000, 750, 6).k, 6, 'one place zooms to the limit asked');
  assert.deepEqual(core.fitView([], 1000, 750), {k: 1, x: 0, y: 0});
});

test('the passport is pictures, flags, a big map and speaker buttons', () => {
  const html = page.passportHtml(trip);
  assert.equal((html.match(/class="voyage-flag"/g) || []).length, 2);
  assert.equal((html.match(/class="voyage-pin is-country"/g) || []).length, 2);
  assert.match(html, /data-country="aa"[^>]*data-x="55\.556" data-y="44\.444"/);
  assert.match(html, /data-country="bb"[^>]*data-x="34\.333" data-y="64\.667"/, 'a country pin keeps its nudge');
  assert.equal((html.match(/class="voyage-pin is-place/g) || []).length, 5, 'every place has a pin, home places too');
  assert.match(html, /data-place-pin="home-hill"/);
  assert.equal((html.match(/data-tool="/g) || []).length, 4, 'zoom in, zoom out, show everything, full screen');
  assert.match(html, /role="group" aria-label="World map\. Drag to move it\./);
  assert.equal((html.match(/<a class="voyage-stamp/g) || []).length, 5 + 2 + 1, 'a stamp per visit, the spotlight and home');
  assert.match(html, /voyage-seal-badge" aria-hidden="true">🏠/);
  assert.equal((html.match(/voyage-seal-again/g) || []).length, 2, 'a repeat visit is starred on both pages');
  assert.equal((html.match(/voyage-seal-unsure/g) || []).length, 2, 'once in the spotlight, once in the year');
  assert.match(html, /<section class="voyage-spot"[\s\S]*The big trip[\s\S]*<section class="voyage-loves-wrap"/);
  assert.equal((html.match(/class="voyage-love"/g) || []).length, 2);
  assert.match(html, /href="#voyage\/love\/towers"/);
  assert.ok(html.indexOf('voyage-map-box') < html.indexOf('voyage-loves-wrap') && html.indexOf('voyage-loves-wrap') < html.indexOf('voyage-home') && html.indexOf('voyage-home') < html.indexOf('voyage-book'));
  for (const say of ['voyage-intro', 'voyage-map', 'voyage-loves', 'voyage-home', 'voyage-spotlight', 'voyage-year-2020', 'voyage-year-2021', 'voyage-year-2022']) assert.ok(html.includes('data-say="' + say + '"'), say);
  assert.match(page.passportHtml(null), /data-say="voyage-empty"/);
  const bare = structuredClone(trip);
  delete bare.regulars; delete bare.spotlight; delete bare.themes;
  assert.doesNotMatch(page.passportHtml(bare), /voyage-spot|voyage-loves|voyage-home/, 'a trip without them shows none of them');
  const hostile = structuredClone(trip);
  hostile.places[0].name = '<img onerror=x>';
  hostile.themes[0].name = '"><script>x</script>';
  assert.ok(!page.passportHtml(hostile).includes('<img onerror') && !page.passportHtml(hostile).includes('<script>x'));
});

test('a map card opens a place, or lists places that sit on top of each other', () => {
  const one = page.peekHtml(trip, 'sea-port');
  assert.match(one, /href="#voyage\/sea-port"/);
  assert.match(one, /data-say="voyage-place-sea-port"/);
  assert.match(one, /voyage-peek-close/);
  const two = page.peekHtml(trip, ['hill-town', 'home-hill']);
  assert.equal((two.match(/class="voyage-peek-open"/g) || []).length, 2);
  assert.doesNotMatch(two, /voyage-hear/, 'a list has no single line to say');
  assert.equal(page.peekHtml(trip, 'nowhere'), '');
});

test('a place shows all its pictures at once; each says its own fact', () => {
  const html = page.placeHtml(trip, 'hill-town');
  assert.equal((html.match(/class="voyage-picture"/g) || []).length, 2);
  assert.match(html, /data-say="voyage-fact-hill-town-1" aria-expanded="false" aria-label="A picture of hill"/);
  assert.match(html, /data-say="voyage-fact-hill-town-2"/);
  assert.equal((html.match(/class="voyage-star"/g) || []).length, 2);
  assert.doesNotMatch(html, /voyage-arrow|#voyage\/sea-port/, 'no slideshow arrows');
  assert.match(html, /<span class="voyage-year-badge">2020<\/span><span class="voyage-year-badge">2022<\/span>/);
  assert.doesNotMatch(page.placeHtml(trip, 'home-hill'), /voyage-years/, 'a home place has no years');
  assert.deepEqual(page.placeTracks(trip, 'home-hill'), ['voyage-place-home-hill', 'voyage-tap']);
  assert.deepEqual(page.placeTracks(trip, 'hill-town'), ['voyage-place-hill-town', 'voyage-again', 'voyage-tap']);
  assert.deepEqual(page.placeTracks(trip, 'far-isle'), ['voyage-place-far-isle', 'voyage-unsure', 'voyage-tap']);
  assert.equal(page.placeHtml(trip, 'nowhere'), '');
  assert.equal(page.placeHtml(null, 'hill-town'), '');
  assert.deepEqual(page.parseRoute('#voyage'), {open: true, place: '', theme: ''});
  assert.deepEqual(page.parseRoute('#passport'), {open: false, place: '', theme: ''});
});

test('the passport names nobody', () => {
  assert.match(page.passportHtml({...trip, traveller: 'Sam'}), /<h2 id="voyage-title" tabindex="-1">My travels<\/h2>/);
  assert.ok(!page.passportHtml({...trip, traveller: 'Sam'}).includes('Sam'));
});

test('the page is wired in and keeps the trip out of the repository', () => {
  const html = read('dist/index.html'), at = s => html.indexOf(s);
  assert.ok(at('<section id="voyage"') > 0 && at('href="voyage.css"') > 0);
  assert.ok(at('voyage-core.js') < at('voyage-data.js') && at('voyage-data.js') < at('<script src="voyage.js">') && at('<script src="voyage.js">') < at('quiz.js?'));
  assert.match(read('dist/quiz.js'), /window\.WonderVoyage\?\.route\?\.\(route\)/);
  assert.match(read('dist/picture-shelves.js'), /destinations\.push\(\['voyage','Voyage'/);
  assert.match(read('.gitignore'), /dist\/\*-data\.js/);
  assert.match(read('worker/content-store/browser.mjs'), /optionalScripts = new Set\([^)]*'\/voyage-data\.js'/);
});
