// node --test scripts/passport-page.test.mjs
// Wonder Passport page (dist/passport.js). Fixtures are invented.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const page = require('../dist/passport.js');
const passport = require('../dist/passport-store.js');
const read = file => readFileSync(new URL('../dist/' + file, import.meta.url), 'utf8');

const taxonomy = {
  roots: ['hub-sea', 'hub-sky'],
  parents: { 'section-kites': 'hub-sky', 'section-clouds': 'hub-sky', 'section-reef': 'hub-sea' },
  aliases: {},
  titles: { 'hub-sky': 'Sky', 'hub-sea': 'Sea', 'section-kites': 'Kites', 'section-clouds': 'Clouds', 'section-reef': 'Reef' },
  hubs: [],
};
const catalog = {
  taxonomy,
  shelves: [
    { route: 'section-kites', title: 'Tails', cardIds: ['card-t1', 'card-t2'] },
    { route: 'section-reef', title: 'Shells & <Stones>', cardIds: ['card-s1'] },
  ],
  quizzes: [{ id: 'section-clouds', levels: [1, 2] }],
  stories: [
    { id: 'story-drift', title: 'The Drift', relatedWorlds: ['section-reef'] },
    { id: 'story-lone', title: 'A Quiet Walk', relatedWorlds: [] },
  ],
};
const state = {
  version: 1,
  heardCards: ['card-s1'],
  quizDone: {},
  storiesDone: [],
  stamps: { 'shelf:section-reef/Shells & <Stones>': '2026-05-03T12:00:00.000Z', 'shelf:section-gone/Old Shelf': '2026-04-01T12:00:00.000Z' },
};
const book = () => passport.passportBook(passport.stampDefinitions(catalog), state, taxonomy);
const text = html => html.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ');

test('one passport page per hub, in taxonomy root order, with a contents list', () => {
  const html = page.pageHtml(book());
  const sea = html.indexOf('id="passport-hub-hub-sea"');
  const sky = html.indexOf('id="passport-hub-hub-sky"');
  assert.ok(sea > 0 && sky > sea, 'Sea (first root) comes before Sky');
  assert.ok(html.indexOf('id="passport-hub-stories"') > sky, 'the Stories page comes last');
  assert.match(html, /<h2 id="passport-title" tabindex="-1">My Stamps<\/h2>/);
  assert.match(html, /<nav class="passport-contents" aria-label="Stamp pages">/);
  assert.ok(html.indexOf('href="#passport/hub-sea"') < html.indexOf('href="#passport/hub-sky"'));
  assert.match(html, /<section class="passport-page" id="passport-hub-hub-sea" aria-labelledby="passport-hub-hub-sea-title">/);
  assert.match(html, /<h3 class="passport-page-title" id="passport-hub-hub-sea-title" tabindex="-1">Sea<\/h3>/);
  assert.match(html, /Page 1<\/span>[^]*Sea[^]*Page 2<\/span>[^]*Sky/);
  // Stamps keep the book's order within a page.
  const ids = [...html.matchAll(/data-stamp="([^"]+)"/g)].map(m => m[1]);
  assert.deepEqual(ids, book().flatMap(p => p.stamps.map(s => s.id.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;'))));
});

test('a collected stamp is in colour, named as collected and opens its shelf, quiz or story', () => {
  const stamp = book()[0].stamps[0];
  assert.equal(stamp.earned, true);
  const html = page.stampHtml(stamp);
  assert.match(html, /^<a class="passport-stamp passport-shelf is-earned" href="#section-reef"/);
  assert.match(html, /data-earned="true"/);
  assert.match(text(html), /Shells &amp; &lt;Stones&gt; , stamp collected\. Shelf · Reef Collected 3 May 2026/);
  assert.doesNotMatch(html, /<Stones>/, 'titles are escaped');
});

test('a stamp still to collect is a soft outline that says what to do, and links there too', () => {
  const sky = book().find(p => p.hub === 'hub-sky');
  const [shelf, quiz] = sky.stamps;
  const shelfHtml = page.stampHtml(shelf);
  assert.match(shelfHtml, /^<a class="passport-stamp passport-shelf is-open" href="#section-kites"/);
  assert.match(text(shelfHtml), /Tails , stamp still to collect\. Shelf · Kites Listen to every card on Tails/);
  const quizHtml = page.stampHtml(quiz);
  assert.match(quizHtml, /href="#quiz\/section-clouds"/);
  assert.match(text(quizHtml), /Clouds , stamp still to collect\. Quiz Play every quiz level for Clouds/);
  const story = book()[0].stamps.find(s => s.kind === 'story');
  assert.match(page.stampHtml(story), /href="#story\/story-drift"/);
  assert.match(text(page.stampHtml(story)), /Story · Sea/);
  // A story with no known place sits on the Stories page without a raw route id as its place.
  const lone = book().find(p => p.hub === 'stories');
  assert.equal(lone.title, 'Stories');
  assert.match(text(page.stampHtml(lone.stamps[0])), /A Quiet Walk , stamp still to collect\. Story Listen to A Quiet Walk all the way to the end/);
});

test('nothing is ever shown as missing, locked, failed or counting down', () => {
  const words = text(page.pageHtml(book()) + page.pageHtml([])).toLowerCase();
  for (const word of ['locked', 'missing', 'failed', 'lost', 'streak', 'days left', 'expire', 'hurry', ' 0 ']) assert.ok(!words.includes(word), word);
  assert.match(page.hubPageHtml(book()[1], 2), /Your first stamp on this page is waiting for you\./);
  assert.match(page.hubPageHtml(book()[0], 1), /You have collected 1 stamp here\./);
});

test('a stamp the catalog no longer offers stays collected, named from its id, without a dead link', () => {
  const retired = book().flatMap(p => p.stamps).find(s => s.retired);
  assert.ok(retired);
  assert.equal(page.stampTitle(retired), 'Old Shelf');
  const html = page.stampHtml(retired);
  assert.match(html, /^<span class="passport-stamp passport-shelf is-earned"/);
  assert.doesNotMatch(html, /href=/);
  assert.match(text(html), /Old Shelf , stamp collected\. Shelf Collected 1 April 2026/);
});

test('an empty passport is welcoming, and malformed books do not throw', () => {
  for (const value of [[], null, undefined, [{ hub: 'hub-sea', title: 'Sea', stamps: [] }]]) {
    const html = page.pageHtml(value);
    assert.match(html, /Your passport is ready/);
    assert.doesNotMatch(html, /passport-page"/);
  }
  assert.equal(page.dayLabel('not a date'), '');
  assert.equal(page.dayLabel(undefined), '');
});

test('routes: #passport opens the book and #passport/<hub> opens it at that page', () => {
  assert.deepEqual(page.parseRoute('#passport'), { open: true, hub: '' });
  assert.deepEqual(page.parseRoute('#passport/hub-sea'), { open: true, hub: 'hub-sea' });
  assert.deepEqual(page.parseRoute('#passport/hub%20two'), { open: true, hub: 'hub two' });
  assert.deepEqual(page.parseRoute('#passport/%E0%A4%A'), { open: true, hub: '%E0%A4%A' });
  for (const hash of ['', '#', '#quiz', '#passports', '#top']) assert.equal(page.parseRoute(hash).open, false, hash);
  assert.equal(page.hubAnchor('hub with/odd"chars'), 'passport-hub-hub-with-odd-chars');
});

test('the page wires the passport into the router, the home page and the navigation', () => {
  const html = read('index.html');
  const at = src => html.indexOf('<script src="' + src);
  assert.match(html, /<section id="passport" class="passport" aria-labelledby="passport-title" data-heading-audio="off" hidden><\/section>/);
  assert.ok(html.includes('href="passport.css'));
  assert.ok(at('passport-store.js') > 0 && at('passport-store.js') < at('passport.js') && at('passport.js') < at('quiz.js'));
  assert.match(html, /<section class="hero">[^]*<a class="btn" href="#passport">/);
  const router = read('quiz.js');
  assert.match(router, /const passportOpen = route==='#passport' \|\| route\.indexOf\('#passport\/'\)===0;/);
  assert.match(router, /&& !passportOpen;/);
  assert.match(router, /window\.WonderPassportPage\?\.route\?\.\(route\)/);
  assert.doesNotMatch(read('picture-shelves.js'), /\['passport',/);
  assert.match(read('index.html'), /id="badge-count-wrap"[^>]*href="#passport"/);
});

test('page script and styles stay within Safari 15', () => {
  const source = read('passport.js').replace(/\/\*[\s\S]*?\*\/|\/\/.*$/gm, '').replace(/'(?:\\.|[^'\\\n])*'/g, "''");
  for (const pattern of [/\?\?/, /\?\./, /\bawait\b/, /=>/, /\bclass\s+[A-Z]/, /\.at\(/, /structuredClone/, /\bconst\b/, /\blet\b/]) {
    assert.doesNotMatch(source, pattern);
  }
  const css = read('passport.css');
  assert.doesNotMatch(css, /:has\(|container-type|@container|aspect-ratio|@layer|color-mix|\binset:/);
  assert.match(css, /prefers-reduced-motion:no-preference/);
});

test('a redraw while the passport is open finds the focused stamp or page link again', () => {
  const el = attrs => ({ id: attrs.id || '', getAttribute: name => attrs[name] ?? null });
  assert.equal(page.focusKey(el({ 'data-stamp': 'shelf:section-kites/Tails "2"', href: '#section-kites' })), '[data-stamp="shelf:section-kites/Tails \\"2\\""]');
  assert.equal(page.focusKey(el({ id: 'passport-hub-hub-sky-title' })), '[id="passport-hub-hub-sky-title"]');
  assert.equal(page.focusKey(el({ href: '#passport/hub-sky' })), '.passport-contents a[href="#passport/hub-sky"]');
  assert.equal(page.focusKey(el({})), '');
  // The redraw on a new stamp restores focus with it.
  assert.match(read('passport.js'), /var key = active && host\.contains\(active\) && active !== host \? focusKey\(active\) : '';\s+render\(\);\s+if \(key\) again = host\.querySelector\(key\);/);
});

test('children who cannot read hear the page, each page name and each stamp with recorded lines', () => {
  const voice = require('../dist/feature-voice.js');
  const shelf = { id: 'shelf:section-kites/Paper kites', kind: 'shelf', title: 'Paper kites', route: 'section-kites', earned: true };
  const quiz = { id: 'quiz:section-reef', kind: 'quiz', title: 'Reef', route: 'section-reef', earned: false };
  const story = { id: 'story:moon-walk', kind: 'story', title: 'Moon Walk', route: null, earned: false };
  assert.deepEqual(passport.stampTracks(shelf), ['heading:Paper kites', 'passport-have']);
  assert.deepEqual(passport.stampTracks(quiz), ['section:section-reef', 'passport-todo-quiz']);
  assert.deepEqual(passport.stampTracks(story), ['heading:Moon Walk', 'passport-todo-story']);
  assert.deepEqual(passport.stampTracks({ ...shelf, retired: true }), ['passport-have']);
  assert.equal(passport.hubTrack('hub-sky'), 'section:hub-sky');
  assert.equal(passport.hubTrack('stories'), 'passport-hub-stories');
  const book = [{ hub: 'hub-sky', title: 'Sky', stamps: [shelf] }];
  assert.deepEqual(page.openingTracks(book, ''), ['passport-page']);
  assert.deepEqual(page.openingTracks([], ''), ['passport-page-empty']);
  assert.deepEqual(page.openingTracks(book, 'hub-sky'), ['section:hub-sky']);
  assert.deepEqual(page.hearTracks(book, { stamp: shelf.id }), ['heading:Paper kites', 'passport-have']);
  assert.deepEqual(page.hearTracks(book, { hub: 'stories' }), ['passport-hub-stories']);
  // Every speaker button is in the markup, and every id it says has words to record.
  const html = page.pageHtml(book);
  assert.match(html, /data-hear-page="passport-page"/);
  assert.match(html, /data-hear-hub="hub-sky"/);
  assert.match(html, /data-hear="shelf:section-kites\/Paper kites" aria-label="Hear about Paper kites"/);
  for (const id of ['passport-page', 'passport-page-empty', 'passport-have', 'passport-hub-stories', 'passport-todo-shelf', 'passport-todo-quiz', 'passport-todo-story']) {
    assert.ok(voice.LINES[id], id);
  }
  assert.doesNotMatch(read('passport.js'), /speechSynthesis/);
  assert.match(read('passport.js'), /speak\(openingTracks\(drawn, current\.hub\)\);/);
});

test('stamps and pages show pictures so children who cannot read know what each is', () => {
  const defs = passport.stampDefinitions(catalog);
  const book = passport.passportBook(defs, passport.createStore(null).state, taxonomy);
  const pictures = { 'card:card-t1': 'img/tails.webp', 'story:story-drift': 'img/drift.webp' };
  const fake = {
    picture: s => pictures[s.art.subject] || '',
    sectionPicture: route => (route === 'hub-sky' ? 'img/sky.webp' : ''),
  };
  const drawn = page.withPictures(book, fake);
  const sky = drawn.find(p => p.hub === 'hub-sky');
  assert.equal(sky.picture, 'img/sky.webp');
  const tails = sky.stamps.find(s => s.kind === 'shelf');
  assert.equal(tails.picture, 'img/tails.webp');
  const html = page.stampHtml(tails);
  assert.match(html, /<img class="passport-seal-picture" src="img\/tails\.webp" alt=""/);
  assert.match(html, /passport-seal-badge/);
  // A page without a hub cover falls back to its first stamp's picture.
  assert.equal(drawn.find(p => p.hub === 'hub-sea').picture, 'img/drift.webp');
  // No picture: the kind icon, as before.
  assert.doesNotMatch(page.stampHtml(sky.stamps.find(s => s.kind === 'quiz')), /<img/);
  assert.match(page.pageHtml(drawn), /class="passport-page-picture" src="img\/sky\.webp"/);
  assert.match(page.pageHtml(drawn), /passport-tab"[^>]*><img src="img\/sky\.webp"/);
  // withPictures never changes the book it was given.
  assert.equal(book[0].stamps[0].picture, undefined);
});
