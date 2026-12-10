// node --test scripts/passport-moment.test.mjs
// Wonder Passport stamp moment (dist/passport-moment.js) and its narration lines. Fixtures are invented.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { runInNewContext } from 'node:vm';
import { passportNarration } from './supplemental-narration.mjs';

const require = createRequire(import.meta.url);
const passport = require('../dist/passport-store.js');
const moment = require('../dist/passport-moment.js');
const read = file => readFileSync(new URL('../' + file, import.meta.url), 'utf8');

const taxonomy = {
  roots: ['hub-sea', 'hub-sky'],
  parents: { 'section-kites': 'hub-sky', 'section-reef': 'hub-sea' },
  aliases: {},
  titles: { 'hub-sky': 'Sky & Wind', 'hub-sea': 'Sea', 'section-kites': 'Kites', 'section-reef': 'Reef' },
  hubs: [],
};
const catalog = {
  taxonomy,
  shelves: [{ route: 'section-kites', title: 'Tails', cardIds: ['card-t1'] }],
  quizzes: [{ id: 'section-reef', levels: [1] }],
  stories: [{ id: 'story-drift', title: 'The Drift', relatedWorlds: [] }],
};
const [shelf, quiz, story] = (() => {
  const defs = passport.stampDefinitions(catalog);
  return ['shelf', 'quiz', 'story'].map(kind => defs.find(d => d.kind === kind));
})();
const text = html => html.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();

test('the build records one line per stamp kind, per kind and hub, and one for several stamps', () => {
  const clips = passport.stampNarration(taxonomy);
  assert.deepEqual(Object.keys(clips), [
    'passport-shelf', 'passport-quiz', 'passport-story', 'passport-many',
    'passport-shelf-hub-sea', 'passport-quiz-hub-sea', 'passport-story-hub-sea',
    'passport-shelf-hub-sky', 'passport-quiz-hub-sky', 'passport-story-hub-sky',
    'passport-story-stories',
  ]);
  assert.equal(clips['passport-shelf'], 'A new stamp for your passport! You listened to every card on this shelf!');
  assert.equal(clips['passport-quiz-hub-sky'], 'A new stamp for your Sky and Wind page! You played every quiz level here!');
  assert.equal(clips['passport-story-stories'], 'A new stamp for your Stories page! You listened to a whole story!');
  assert.match(clips['passport-many'], /^New stamps for your passport!/);
  // Clip ids are safe narration file stems, and every line is plain speech.
  for (const [id, line] of Object.entries(clips)) {
    assert.match(id, /^[a-z0-9-]+$/);
    assert.doesNotMatch(line, /[<>&]/);
  }
  // Without a taxonomy there are still the general lines, so the moment can always speak.
  assert.deepEqual(Object.keys(passport.stampNarration(null)), ['passport-shelf', 'passport-quiz', 'passport-story', 'passport-many', 'passport-story-stories']);
  // The narration build reads the same lines from the browser script.
  assert.deepEqual(passportNarration(new URL('../dist', import.meta.url).pathname, taxonomy), clips);
});

test('a moment speaks its hub line, then the kind line, and always shows the words', () => {
  const lines = passport.stampNarration(taxonomy);
  const both = { 'passport-shelf-hub-sky': 'passport-shelf-hub-sky-aaaa.mp3', 'passport-shelf': 'passport-shelf-bbbb.mp3' };
  assert.deepEqual(passport.stampLine([shelf], taxonomy, both),
    { clip: 'passport-shelf-hub-sky', text: lines['passport-shelf-hub-sky'], file: 'audio/passport-shelf-hub-sky-aaaa.mp3' });
  assert.deepEqual(passport.stampLine([shelf], taxonomy, { 'passport-shelf': 'passport-shelf-bbbb.mp3' }),
    { clip: 'passport-shelf', text: lines['passport-shelf'], file: 'audio/passport-shelf-bbbb.mp3' });
  // Nothing recorded yet: no sound, the hub's words are still shown.
  assert.deepEqual(passport.stampLine([quiz], taxonomy, null),
    { clip: 'passport-quiz-hub-sea', text: lines['passport-quiz-hub-sea'], file: null });
  assert.equal(passport.stampLine([story], taxonomy, {}).text, lines['passport-story-stories']);
  // Several stamps at once share one line.
  assert.deepEqual(passport.stampLine([shelf, quiz], taxonomy, { 'passport-many': 'm.mp3' }),
    { clip: 'passport-many', text: lines['passport-many'], file: 'audio/m.mp3' });
  assert.equal(passport.stampLine([], taxonomy, {}), null);
  assert.equal(passport.stampLine(undefined, taxonomy, {}), null);
});

test('the card names the stamp, shows the spoken line and offers large controls', () => {
  const line = passport.stampLine([shelf], taxonomy, { 'passport-shelf': 'p.mp3' });
  const html = moment.momentHtml([shelf], line);
  assert.match(html, /class="passport-moment-card is-earned passport-shelf"/);
  assert.match(html, /<p class="passport-kicker" id="passport-moment-title">New stamp<\/p>/);
  assert.match(html, /<p class="passport-moment-name">Tails<\/p>/);
  assert.ok(text(html).includes(line.text), 'the spoken line is visible');
  assert.match(html, /<button type="button" class="btn primary" data-moment-listen>🔊 Hear it<\/button>/);
  assert.match(html, /href="#passport\/hub-sky" data-moment-open>/);
  assert.match(html, /data-moment-close aria-label="Close">✕<\/button>/);
  // Nothing recorded: no listen button, the words remain.
  const silent = moment.momentHtml([shelf], passport.stampLine([shelf], taxonomy, null));
  assert.doesNotMatch(silent, /data-moment-listen/);
  assert.match(silent, /A new stamp for your Sky and Wind page!/);
});

test('several stamps at once share one card, list a few names and open the whole passport', () => {
  const odd = { ...shelf, title: 'Shells & <Stones>' };
  const many = [odd, quiz, story, { ...story, id: 'story:x', title: 'Fourth' }, { ...story, id: 'story:y', title: 'Fifth' }];
  const html = moment.momentHtml(many, passport.stampLine(many, taxonomy, {}));
  assert.match(html, />5 new stamps</);
  assert.match(html, /<li>Shells &amp; &lt;Stones&gt;<\/li><li>Reef<\/li><li>The Drift<\/li><li>and 2 more<\/li>/);
  assert.match(html, /href="#passport" data-moment-open>/);
  assert.equal(moment.momentHtml([], null), '');
  assert.equal(moment.passportHref([shelf, { ...shelf, id: 'shelf:other' }]), '#passport/hub-sky');
});

// A small stand-in for the browser: enough DOM for passport-moment.js to run, plus media elements
// whose play() and pause() are recorded.
function fakeBrowser() {
  const listeners = {};
  const on = (target) => (type, fn) => { (listeners[target + type] ||= []).push(fn); };
  const timers = [];
  const media = [];
  const log = [];
  function element(tag) {
    const el = {
      tagName: tag.toUpperCase(), children: [], style: {}, attributes: {}, hidden: false, parentNode: null, innerHTML: '', textContent: '', paused: true, ended: false, src: '',
      setAttribute(k, v) { this.attributes[k] = String(v); }, getAttribute(k) { return k === 'src' ? this.src || null : this.attributes[k] ?? null; },
      hasAttribute(k) { return k in this.attributes; },
      appendChild(child) { if (child.parentNode) child.parentNode.children.splice(child.parentNode.children.indexOf(child), 1); child.parentNode = this; this.children.push(child); return child; },
      listeners: {},
      addEventListener(type, fn) { (this.listeners[type] ||= []).push(fn); },
    };
    if (tag === 'audio') {
      el.play = () => { log.push('play ' + (el.id || 'other') + ' ' + el.src); el.paused = false; return Promise.resolve(); };
      el.pause = () => { if (!el.paused) log.push('pause ' + (el.id || 'other')); el.paused = true; };
      media.push(el);
    }
    return el;
  }
  const body = element('body');
  const document = {
    body, hidden: false, fullscreenElement: null,
    createElement: element,
    querySelectorAll: selector => selector === 'audio,video' ? media.filter(m => m.parentNode) : [],
    addEventListener: on('doc:'),
  };
  const window = {
    document,
    addEventListener: on('win:'),
    dispatch(type, detail) { for (const fn of listeners['win:' + type] ?? []) fn({ detail }); },
  };
  const fire = (type, event = {}) => { for (const fn of listeners['doc:' + type] ?? []) fn({ isTrusted: true, ...event }); };
  const runTimers = () => { while (timers.length) timers.shift()(); };
  const context = {
    window, document, Date, Array, String,
    setTimeout: fn => { timers.push(fn); return timers.length; },
    clearTimeout: () => {},
    atlasTaxonomy: taxonomy,
    atlasSupplementalNarration: { 'passport-shelf': 'passport-shelf-1234.mp3', 'passport-quiz-hub-sea': 'passport-quiz-hub-sea-5678.mp3' },
  };
  runInNewContext(read('dist/passport-store.js'), context);
  runInNewContext(read('dist/passport-moment.js'), context);
  const narrator = element('audio');
  body.appendChild(narrator);
  const box = body.children.find(c => c.id === 'passport-moment');
  const own = body.children.find(c => c.id === 'passport-narrator');
  return { window, document, fire, runTimers, timers, log, narrator, box, own };
}

test('a stamp that does not come from a tap shows its card silently', () => {
  const b = fakeBrowser();
  b.window.dispatch('wonder-passport:stamp', { stamp: shelf });
  b.runTimers();
  assert.equal(b.box.hidden, false);
  assert.deepEqual(b.log, [], 'nothing plays without a tap');
  // The status message is the text equivalent.
  assert.match(b.box.children[1].textContent, /New stamp: Tails\. A new stamp for your passport!/);
});

test('a stamp from a tap plays its recorded line after the Atlas finishes speaking', () => {
  const b = fakeBrowser();
  b.fire('click');
  b.window.dispatch('wonder-passport:stamp', { stamp: quiz });
  // Within the tap the player is started and paused so iPadOS allows it to play a moment later.
  assert.deepEqual(b.log, ['play passport-narrator audio/passport-quiz-hub-sea-5678.mp3', 'pause passport-narrator']);
  b.narrator.play(); // the quiz's own closing words, started by the same tap
  b.log.length = 0;
  b.timers.shift()(); // clear the tap flag
  b.timers.shift()(); // check: the quiz is still talking
  assert.deepEqual(b.log, []);
  b.narrator.paused = true; b.narrator.ended = true;
  b.fire('ended', { target: b.narrator });
  b.runTimers();
  assert.deepEqual(b.log, ['play passport-narrator audio/passport-quiz-hub-sea-5678.mp3']);
});

test('the listen button plays the line, pausing other recordings; another recording or hiding the page stops it', () => {
  const b = fakeBrowser();
  b.window.dispatch('wonder-passport:stamp', { stamp: shelf });
  b.runTimers();
  b.narrator.play();
  b.log.length = 0;
  const tap = attribute => b.box.listeners.click[0]({ target: { closest: () => ({ hasAttribute: k => k === attribute }) } });
  tap('data-moment-listen');
  assert.deepEqual(b.log, ['pause other', 'play passport-narrator audio/passport-shelf-1234.mp3']);
  // Another Atlas recording starting pauses the stamp line.
  b.log.length = 0;
  b.narrator.play();
  b.fire('play', { target: b.narrator });
  assert.deepEqual(b.log, ['play other ', 'pause passport-narrator']);
  // So does hiding the page.
  b.narrator.pause();
  tap('data-moment-listen');
  b.log.length = 0;
  b.document.hidden = true;
  b.fire('visibilitychange');
  assert.deepEqual(b.log, ['pause passport-narrator']);
  // Close hides the card at once.
  tap('data-moment-close');
  assert.equal(b.box.hidden, true);
});

test('the card closes with Escape or any route change, and never repeats an old stamp', () => {
  const b = fakeBrowser();
  b.window.dispatch('wonder-passport:stamp', { stamp: shelf });
  b.fire('keydown', { key: 'Escape' });
  assert.equal(b.box.hidden, true);
  b.window.dispatch('wonder-passport:stamp', { stamp: quiz });
  assert.equal(b.box.hidden, false);
  assert.match(b.box.children[0].innerHTML, /Reef/);
  assert.doesNotMatch(b.box.children[0].innerHTML, /Tails/, 'a new moment starts fresh');
  b.window.dispatch('hashchange');
  assert.equal(b.box.hidden, true);
});

test('the moment is wired into the page, the narration build and Safari 15', () => {
  const html = read('dist/index.html');
  const at = src => html.indexOf('<script src="' + src);
  assert.ok(at('passport-store.js') > 0 && at('passport.js') < at('passport-moment.js') && at('passport-moment.js') < at('quiz.js'));
  // Passport lines are new recordings: the build must not skip them as legacy fixed-name clips.
  const content = read('scripts/content.mjs');
  assert.match(content, /desiredNarration\(sections,titles,headings,extras,passportNarration\(distribution,taxonomy\)\)/);
  assert.match(content, /if \(supplemental && !current && typeof plan==='string' && keepsLegacyVoice\) return \[\];/);
  assert.match(read('scripts/narrate.py'), /'quiz-', 'passport-'\)/);
  const source = read('dist/passport-moment.js').replace(/\/\*[\s\S]*?\*\/|\/\/.*$/gm, '').replace(/'(?:\\.|[^'\\\n])*'/g, "''");
  for (const pattern of [/\?\?/, /\?\./, /\bawait\b/, /=>/, /\bclass\s+[A-Z]/, /\.at\(/, /structuredClone/, /\bconst\b/, /\blet\b/, /speechSynthesis/]) {
    assert.doesNotMatch(source, pattern);
  }
  const css = read('dist/passport.css');
  const motion = css.slice(css.indexOf('@media(prefers-reduced-motion:no-preference){\n.passport-moment'));
  assert.ok(motion.length > 0 && /@keyframes passport-press/.test(motion), 'the stamp press only runs when motion is welcome');
  assert.doesNotMatch(css.slice(0, css.indexOf('@media(prefers-reduced-motion:no-preference){\n.passport-moment')), /passport-moment[^{]*\{[^}]*animation/);
});
