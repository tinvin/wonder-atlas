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
    {id: 'far-isle', name: 'Far Isle', country: 'bb', lat: -31, lon: -61, say: 'A tiny island', unsure: true, photos: [photo('isle')]}],
  visits: [{year: 2021, place: 'sea-port'}, {year: 2020, place: 'hill-town'}, {year: 2021, place: 'far-isle'}, {year: 2022, place: 'hill-town'}]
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
    [[2020, ['hill-town']], [2021, ['sea-port', 'far-isle']], [2022, ['hill-town']]]);
  assert.deepEqual(core.placesInOrder(trip).map(e => [e.place.id, e.years]),
    [['hill-town', [2020, 2022]], ['sea-port', [2021]], ['far-isle', [2021]]]);
  assert.deepEqual(core.countriesInOrder(trip).map(c => c.code), ['aa', 'bb']);
  assert.deepEqual(core.mapPoint(0, 0), {x: 50, y: 50});
  assert.deepEqual(core.mapPoint(90, -180), {x: 0, y: 0});
});

test('every place, picture, country and year has a line to record', () => {
  assert.deepEqual(core.narration(trip), {
    'voyage-place-hill-town': 'Hill Town. A town on a hill.',
    'voyage-fact-hill-town-1': 'A fact about hill.',
    'voyage-fact-hill-town-2': 'A fact about hill-2.',
    'voyage-place-sea-port': 'Sea Port. Boats in a harbour!',
    'voyage-fact-sea-port-1': 'A fact about port.',
    'voyage-place-far-isle': 'Far Isle. A tiny island.',
    'voyage-fact-far-isle-1': 'A fact about isle.',
    'voyage-country-aa': 'The hill land!',
    'voyage-country-bb': 'Sea Land!',
    'voyage-year-2020': '2020! One place.',
    'voyage-year-2021': '2021! 2 places.',
    'voyage-year-2022': '2022! One place.'});
});

test('the passport is pictures, flags and speaker buttons', () => {
  const html = page.passportHtml(trip);
  assert.equal((html.match(/class="voyage-flag"/g) || []).length, 2);
  assert.equal((html.match(/class="voyage-pin"/g) || []).length, 2);
  assert.match(html, /style="left:55\.56%;top:44\.44%"/);
  assert.match(html, /style="left:34\.33%;top:64\.67%"/);
  assert.equal((html.match(/<a class="voyage-stamp/g) || []).length, 4, 'one stamp per visit');
  assert.equal((html.match(/voyage-seal-again/g) || []).length, 2, 'a repeat visit is starred on both pages');
  assert.equal((html.match(/voyage-seal-unsure/g) || []).length, 1);
  for (const say of ['voyage-intro', 'voyage-map', 'voyage-year-2020', 'voyage-year-2021', 'voyage-year-2022']) assert.ok(html.includes('data-say="' + say + '"'), say);
  assert.match(page.passportHtml(null), /data-say="voyage-empty"/);
  const hostile = structuredClone(trip);
  hostile.places[0].name = '<img onerror=x>';
  assert.ok(!page.passportHtml(hostile).includes('<img onerror'));
});

test('a place shows all its pictures at once; each says its own fact', () => {
  const html = page.placeHtml(trip, 'hill-town');
  assert.equal((html.match(/class="voyage-picture"/g) || []).length, 2);
  assert.match(html, /data-say="voyage-fact-hill-town-1" aria-expanded="false" aria-label="A picture of hill"/);
  assert.match(html, /data-say="voyage-fact-hill-town-2"/);
  assert.equal((html.match(/class="voyage-star"/g) || []).length, 2);
  assert.doesNotMatch(html, /voyage-arrow|#voyage\/sea-port/, 'no slideshow arrows');
  assert.match(html, /<span class="voyage-year-badge">2020<\/span><span class="voyage-year-badge">2022<\/span>/);
  assert.deepEqual(page.placeTracks(trip, 'hill-town'), ['voyage-place-hill-town', 'voyage-again', 'voyage-tap']);
  assert.deepEqual(page.placeTracks(trip, 'far-isle'), ['voyage-place-far-isle', 'voyage-unsure', 'voyage-tap']);
  assert.equal(page.placeHtml(trip, 'nowhere'), '');
  assert.equal(page.placeHtml(null, 'hill-town'), '');
  assert.deepEqual(page.parseRoute('#voyage/sea-port'), {open: true, place: 'sea-port'});
  assert.deepEqual(page.parseRoute('#voyage'), {open: true, place: ''});
  assert.deepEqual(page.parseRoute('#passport'), {open: false, place: ''});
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
