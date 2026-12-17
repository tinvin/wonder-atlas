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
  assert.match(html, /data-moment-close aria-label="Close stamp card">✕<\/button>/);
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
function fakeBrowser({ dialog = false } = {}) {
  const listeners = {};
  const on = (target) => (type, fn) => { (listeners[target + type] ||= []).push(fn); };
  const timers = [], slow = [];
  const media = [];
  const log = [];
  function element(tag) {
    const el = {
      tagName: tag.toUpperCase(), children: [], style: { setProperty() {} }, getBoundingClientRect: () => ({ left: 0, top: 500, width: 400, height: 150, bottom: 650 }), attributes: {}, hidden: false, parentNode: null, innerHTML: '', textContent: '', paused: true, ended: false, src: '', open: false,
      focus() { document.activeElement = this; },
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
  const dialogs = dialog ? [body.appendChild(element('dialog'))] : [];
  const document = {
    body, hidden: false, fullscreenElement: null, activeElement: body,
    createElement: element,
    querySelectorAll: selector => selector === 'audio,video' ? media.filter(m => m.parentNode)
      : selector === 'dialog' ? dialogs : selector === 'dialog[open]' ? dialogs.filter(d => d.open) : [],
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
    setTimeout: (fn, ms) => { (ms >= 2000 || ms === 550 ? slow : timers).push(fn); return timers.length; },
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
  const said = () => [body, ...dialogs].flatMap(host => host.children)
    .filter(c => c.className === 'sr passport-announcer' && c.textContent).map(c => c.textContent);
  return { window, document, fire, runTimers, timers, slow, log, narrator, box, own, body, dialogs, said, element };
}

test('a stamp that does not come from a tap shows its card silently', () => {
  const b = fakeBrowser();
  b.window.dispatch('wonder-passport:stamp', { stamp: shelf });
  b.runTimers();
  assert.equal(b.box.hidden, false);
  assert.deepEqual(b.log, [], 'nothing plays without a tap');
  // The status message is the text equivalent.
  assert.equal(b.said().length, 1);
  assert.match(b.said()[0], /^New stamp: Tails\. A new stamp for your passport!/);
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
  assert.match(content, /desiredNarration\(sections,titles,headings,extras,\{\.\.\.passportNarration\(distribution,taxonomy\),/);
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

test('VoiceOver hears each moment once, politely, from a status element that is never moved', () => {
  const b = fakeBrowser({ dialog: true });
  const [reader] = b.dialogs;
  const status = host => host.children.filter(c => c.className === 'sr passport-announcer');
  // Created up front, one in the page and one in each dialog, outside the card that moves.
  assert.equal(status(b.body).length, 1);
  assert.equal(status(reader).length, 1);
  for (const el of [...status(b.body), ...status(reader)]) {
    assert.equal(el.attributes.role, 'status');
    assert.equal(el.attributes['aria-live'], 'polite');
  }
  assert.equal(b.box.attributes.role, 'region');
  assert.equal(b.box.attributes['aria-labelledby'], 'passport-moment-title');
  // With the picture reader open the card goes inside it and the reader's own status speaks.
  reader.open = true;
  const before = status(reader)[0];
  b.window.dispatch('wonder-passport:stamp', { stamp: shelf });
  b.runTimers();
  assert.equal(b.box.parentNode, reader);
  assert.equal(status(reader)[0], before, 'the status element was not replaced or moved');
  assert.match(status(reader)[0].textContent, /^New stamp: Tails\./);
  assert.equal(status(b.body)[0].textContent, '');
  // A second stamp joins the card and is announced once, as a whole.
  b.window.dispatch('wonder-passport:stamp', { stamp: quiz });
  b.runTimers();
  assert.deepEqual(b.said(), ['2 new stamps. ' + passport.stampLine([shelf, quiz], taxonomy, {}).text]);
  assert.equal(moment.announcement([shelf, quiz], passport.stampLine([shelf, quiz], taxonomy, {})), b.said()[0]);
  // Closing clears it, so nothing stale is read later.
  b.window.dispatch('hashchange');
  assert.deepEqual(b.said(), []);
  // Stamps are never shouted: no alerts or assertive regions anywhere in the passport.
  for (const file of ['dist/passport.js', 'dist/passport-moment.js', 'dist/passport-store.js']) {
    assert.doesNotMatch(read(file), /role.{0,4}alert|assertive/, file);
  }
});

test('closing the card from inside it puts focus back where it was; Escape there keeps the reader open', () => {
  const b = fakeBrowser({ dialog: true });
  const [reader] = b.dialogs;
  reader.open = true;
  const next = reader.appendChild(b.element('button'));
  b.fire('focusin', { target: next });
  next.focus();
  b.window.dispatch('wonder-passport:stamp', { stamp: shelf });
  // Focus outside the card: Escape closes the card and lets the reader handle Escape as usual.
  let prevented = false;
  b.fire('keydown', { key: 'Escape', preventDefault() { prevented = true; } });
  assert.equal(b.box.hidden, true);
  assert.equal(prevented, false);
  // Focus on the card's close button: closing returns focus to the reader's button.
  b.window.dispatch('wonder-passport:stamp', { stamp: quiz });
  const close = b.box.children[0].appendChild(b.element('button'));
  b.fire('focusin', { target: close });
  close.focus();
  b.box.listeners.click[0]({ target: { closest: () => ({ hasAttribute: k => k === 'data-moment-close' }) } });
  assert.equal(b.box.hidden, true);
  assert.equal(b.document.activeElement, next);
  // Escape from inside the card closes only the card.
  b.window.dispatch('wonder-passport:stamp', { stamp: story });
  b.box.children[0].appendChild(close);
  close.focus();
  prevented = false;
  b.fire('keydown', { key: 'Escape', preventDefault() { prevented = true; } });
  assert.equal(b.box.hidden, true);
  assert.equal(prevented, true, 'the reader stays open');
  assert.equal(b.document.activeElement, next);
});

// ---- motion and contrast (the same checks as the story player: reduced motion, no flashing,
// readable text, visible focus) ----

// Top-level CSS blocks as [prelude, body] pairs, with nested @media bodies kept whole.
function blocks(css) {
  const out = [];
  let depth = 0, start = 0, open = 0;
  css = css.replace(/\/\*[\s\S]*?\*\//g, '');
  for (let i = 0; i < css.length; i++) {
    if (css[i] === '{') { if (depth++ === 0) open = i; }
    else if (css[i] === '}' && --depth === 0) { out.push([css.slice(start, open).trim(), css.slice(open + 1, i)]); start = i + 1; }
  }
  return out;
}
const passportCss = read('dist/passport.css');

test('passport motion is opacity and transform only, runs once, and only when motion is welcome', () => {
  const welcome = '@media(prefers-reduced-motion:no-preference)';
  let animations = 0;
  for (const [prelude, body] of blocks(passportCss)) {
    if (prelude === welcome) {
      for (const [name, frames] of blocks(body)) {
        if (name.startsWith('@keyframes')) {
          for (const [, step] of blocks(frames)) {
            for (const decl of step.split(';').filter(d => d.trim())) assert.match(decl.trim(), /^(opacity|transform):/, name + ' ' + decl);
          }
          continue;
        }
        const animation = /(?:^|;)\s*animation:([^;]+)/.exec(frames);
        if (animation) {
          animations++;
          const value = animation[1].replace(/cubic-bezier\([^)]*\)/g, 'ease');
          assert.doesNotMatch(value, /infinite|alternate|\b[2-9]\b(?!\.)/, 'one run only: ' + value);
          const duration = parseFloat(/(\d*\.?\d+)s/.exec(value)[1]);
          assert.ok(duration >= 0.25 && duration <= 1, 'gentle, not rapid: ' + value);
        }
        const transition = /transition:([^;]+)/.exec(frames);
        if (transition) assert.doesNotMatch(transition[1], /\ball\b|transform|width|height|top|left/, 'colour transitions only');
      }
    } else {
      assert.doesNotMatch(prelude + body, /animation|@keyframes|transition/, 'motion outside the no-preference block: ' + prelude);
    }
  }
  assert.ok(animations >= 4, 'card arrival, stamp press, sparkle and page opening');
  // The page-wide reduce rule in index.html also stops any animation, and the moment never waits for one.
  assert.match(read('dist/index.html'), /@media\(prefers-reduced-motion:reduce\)\{\*,\*::before,\*::after\{animation:none!important;transition:none!important/);
  assert.doesNotMatch(read('dist/passport-moment.js') + read('dist/passport.js'), /animationend|transitionend/);
  // The card's final state is the plain stamp: with no animation it is fully visible and pressed.
  assert.doesNotMatch(passportCss.slice(0, passportCss.indexOf(welcome)), /opacity:0/);
});

// WCAG relative luminance and contrast for #rgb, #rrggbb and #rrggbbaa (composited over a background).
function rgb(hex, over) {
  hex = hex.replace('#', '');
  if (hex.length === 3) hex = [...hex].map(c => c + c).join('');
  const c = [0, 2, 4].map(i => parseInt(hex.slice(i, i + 2), 16));
  const a = hex.length === 8 ? parseInt(hex.slice(6), 16) / 255 : 1;
  return a === 1 ? c : c.map((v, i) => Math.round(v * a + over[i] * (1 - a)));
}
function luminance(c) {
  return c.map(v => v / 255).map(v => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4))
    .reduce((sum, v, i) => sum + v * [0.2126, 0.7152, 0.0722][i], 0);
}
function contrast(fg, bg) {
  const back = rgb(bg), [a, b] = [luminance(rgb(fg, back)), luminance(back)].sort((x, y) => y - x);
  return (a + 0.05) / (b + 0.05);
}

test('passport text and focus rings are readable against their backgrounds', () => {
  const html = read('dist/index.html');
  const vars = Object.fromEntries([...html.matchAll(/--(paper|dim|gold|ink):(#[0-9a-f]+)/g)].map(m => [m[1], m[2]]));
  const value = v => v.replace(/var\(--(\w+)\)/, (_, n) => vars[n]);
  const rule = selector => {
    const at = passportCss.indexOf(selector + '{');
    assert.ok(at >= 0, selector);
    return passportCss.slice(at + selector.length + 1, passportCss.indexOf('}', at));
  };
  const prop = (selector, name) => value(new RegExp('(?:^|;)' + name + ':([^;]+)').exec(rule(selector))[1].trim());
  const page = '#20304a', pageDark = '#16202f', outer = prop('#passport', 'background');
  const checks = [
    ['page lead', prop('.passport-lead,.passport-empty', 'color'), outer, 4.5],
    ['kicker', prop('.passport-kicker', 'color'), pageDark, 4.5],
    ['stamp title', vars.paper, pageDark, 4.5],
    ['stamp kind', prop('.passport-stamp-kind', 'color'), page, 4.5],
    ['collected note', prop('.is-earned .passport-stamp-note', 'color'), page, 4.5],
    ['to-do note', prop('.is-open .passport-stamp-note', 'color'), page, 4.5],
    ['moment line', prop('.passport-moment .passport-moment-line', 'color'), page, 4.5],
    ['listen button', '#20180d', vars.gold, 4.5],
    ['open seal outline', /dashed (#[0-9a-f]+)/.exec(rule('.is-open .passport-seal'))[1], page, 3],
    ['focus ring', /button:focus-visible,a:focus-visible\{outline:3px solid (#[0-9a-f]+)/.exec(html)[1], page, 3],
    ['focus border', vars.gold, page, 3],
  ];
  for (const kind of ['shelf', 'quiz', 'story']) {
    const r = rule('.passport-' + kind);
    checks.push([kind + ' seal', /--stamp-ink:(#[0-9a-f]+)/.exec(r)[1], /--stamp:(#[0-9a-f]+)/.exec(r)[1], 4.5]);
  }
  for (const [name, fg, bg, min] of checks) {
    assert.ok(contrast(fg, bg) >= min, `${name}: ${fg} on ${bg} is ${contrast(fg, bg).toFixed(2)}, needs ${min}`);
  }
  // Every passport control keeps a visible focus style; programmatic focus targets are headings only.
  assert.match(passportCss, /a\.passport-stamp:hover,a\.passport-stamp:focus-visible\{border-color:var\(--gold\)/);
  assert.doesNotMatch(passportCss.replace('.passport-head h2:focus,.passport-page-title:focus{outline:none}', ''), /outline:\s*(none|0)/);
  // Large touch targets.
  assert.match(rule('.passport-moment-actions .btn'), /min-height:48px/);
  assert.match(rule('.passport-moment-close'), /min-width:48px/);
  assert.match(rule('.passport-contents .btn'), /min-height:48px/);
});

test('the card closes itself after a few seconds by flying away, and waits while it is in use', () => {
  const b = fakeBrowser();
  b.window.dispatch('wonder-passport:stamp', { stamp: shelf });
  b.runTimers();
  assert.equal(b.slow.length, 1, 'one auto-close timer');
  // Audio playing: it waits and tries again later.
  b.narrator.play(); b.own.paused = false;
  b.slow.shift()();
  assert.equal(b.box.hidden, false);
  assert.equal(b.slow.length, 1);
  b.own.paused = true;
  b.slow.shift()(); // starts the flight
  assert.equal(b.box.hidden, false);
  assert.equal(b.slow.length, 1, 'flight timer');
  b.slow.shift()();
  assert.equal(b.box.hidden, true);
});
