/* Wonder Passport page. Needs passport-store.js (WonderPassport.book()).
   Routes: #passport (the whole passport) and #passport/<hub> (opened at that hub's page).
   One passport page per hub, in taxonomy order, each with a grid of stamp slots. Collected stamps
   are in colour; the others are soft outlines that say what to do next. Every slot is one large
   link to its shelf, quiz or story. Nothing here is ever shown as missing, locked or failed, and
   nothing counts down. Children who cannot read yet hear everything: the page speaks its intro (or
   the hub's name) when it opens, and every page and stamp has a big speaker button that says its name
   and whether it is collected or what to do for it, with recorded clips only (dist/feature-voice.js).
   Plain ES5 for Safari 15; the markup builders are pure for the tests. */
(function (global) {
  'use strict';

  var KINDS = {
    shelf: { name: 'Shelf', icon: '📚' },
    quiz: { name: 'Quiz', icon: '🧩' },
    story: { name: 'Story', icon: '▶' }
  };
  var MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

  function escape(v) {
    return String(v == null ? '' : v).replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  }
  function kindOf(stamp) { return KINDS[stamp && stamp.kind] ? stamp.kind : 'shelf'; }

  // A hub route as a safe element id fragment.
  function hubAnchor(hub) { return 'passport-hub-' + String(hub).replace(/[^A-Za-z0-9_-]/g, '-'); }

  // '3 May 2026' in the device's own time zone; '' for anything that is not a date.
  function dayLabel(iso) {
    var time = typeof iso === 'string' ? Date.parse(iso) : NaN;
    if (isNaN(time)) return '';
    var d = new Date(time);
    return d.getDate() + ' ' + MONTHS[d.getMonth()] + ' ' + d.getFullYear();
  }

  // The title shown for a stamp. Retired stamps (no longer in the catalog) keep a name from their id.
  function stampTitle(stamp) {
    if (stamp.title) return stamp.title;
    var id = String(stamp.id || ''), rest = id.slice(id.indexOf(':') + 1);
    return stamp.kind === 'shelf' && rest.indexOf('/') >= 0 ? rest.slice(rest.lastIndexOf('/') + 1) : rest;
  }

  // The stamp's face: its picture in a round seal with a small kind badge, or the kind icon when
  // there is no picture. Children who cannot read find a stamp by what it shows.
  function sealHtml(stamp, kind, extra) {
    var icon = KINDS[kind].icon, pic = stamp && stamp.picture;
    return '<span class="passport-seal' + (pic ? ' has-picture' : '') + (extra ? ' ' + extra : '') + '" aria-hidden="true">' +
      (pic ? '<img class="passport-seal-picture" src="' + escape(pic) + '" alt="" loading="lazy" decoding="async" draggable="false">' +
        '<span class="passport-seal-badge">' + icon + '</span>'
        : '<span class="passport-seal-icon">' + icon + '</span>') +
      '</span>';
  }

  // One stamp slot. The visible text plus a visually hidden state is the accessible name.
  function stampHtml(stamp) {
    var kind = kindOf(stamp), info = KINDS[kind], earned = !!stamp.earned;
    var title = stampTitle(stamp), date = earned ? dayLabel(stamp.date) : '';
    // A place that is only a raw route id (the pseudo-hub 'stories') says nothing to a child.
    var place = stamp.place && stamp.place !== title && stamp.place !== stamp.hub ? stamp.place : '';
    var where = place ? info.name + ' · ' + place : info.name;
    var inner = sealHtml(stamp, kind) +
      '<span class="passport-stamp-text">' +
      '<span class="passport-stamp-title">' + escape(title) + '</span>' +
      '<span class="sr">' + (earned ? ', stamp collected' : ', stamp still to collect') + '. </span>' +
      '<span class="passport-stamp-kind">' + escape(where) + '</span>' +
      (earned
        ? (date ? '<span class="passport-stamp-note">Collected ' + escape(date) + '</span>' : '')
        : '<span class="passport-stamp-note">' + escape(stamp.todo || '') + '</span>') +
      '</span>';
    var className = 'passport-stamp passport-' + kind + (earned ? ' is-earned' : ' is-open');
    var attrs = ' data-stamp="' + escape(stamp.id) + '" data-earned="' + earned + '"';
    if (stamp.href && !stamp.retired) return '<a class="' + className + '" href="' + escape(stamp.href) + '"' + attrs + '>' + inner + '</a>';
    return '<span class="' + className + '"' + attrs + '>' + inner + '</span>';
  }

  // A big speaker button. data names what it says: data-hear (a stamp id), data-hear-hub, data-hear-page.
  function hearHtml(attr, value, label) {
    return '<button type="button" class="passport-hear" ' + attr + '="' + escape(value) + '" aria-label="' + escape(label) + '">' +
      '<span aria-hidden="true">🔊</span></button>';
  }

  function countLine(stamps) {
    var earned = 0;
    for (var i = 0; i < stamps.length; i++) if (stamps[i].earned) earned++;
    if (!earned) return 'Your first stamp on this page is waiting for you.';
    return earned === 1 ? 'You have collected 1 stamp here.' : 'You have collected ' + earned + ' stamps here.';
  }

  // The page's completion medal: collected stamps out of all the page offers (retired ones left out).
  function pageMedal(stamps) {
    var medals = global.WonderMedals || (typeof require === 'function' && typeof module !== 'undefined' ? require('./passport-medals.js') : null);
    if (!medals) return '';
    var earned = 0, total = 0;
    for (var i = 0; i < stamps.length; i++) { if (stamps[i].retired) continue; total++; if (stamps[i].earned) earned++; }
    return medals.doneMedalHtml(earned, total, { text: true });
  }

  // One passport page for a hub: {hub, title, stamps}.
  function hubPageHtml(page, number) {
    var anchor = hubAnchor(page.hub), stamps = page.stamps || [];
    return '<section class="passport-page" id="' + anchor + '" aria-labelledby="' + anchor + '-title">' +
      '<div class="passport-page-head">' +
      (page.picture ? '<img class="passport-page-picture" src="' + escape(page.picture) + '" alt="" loading="lazy" decoding="async" draggable="false">' : '') +
      '<span class="passport-kicker">Page ' + number + '</span>' +
      '<h3 class="passport-page-title" id="' + anchor + '-title" tabindex="-1">' + escape(page.title) + '</h3>' +
      hearHtml('data-hear-hub', page.hub, 'Hear this page’s name') +
      pageMedal(stamps) +
      '<p class="passport-page-count">' + countLine(stamps) + '</p></div>' +
      '<ul class="passport-stamps">' + stamps.map(function (s) {
        return '<li>' + stampHtml(s) + hearHtml('data-hear', s.id, 'Hear about ' + stampTitle(s)) + '</li>';
      }).join('') + '</ul>' +
      '</section>';
  }

  // The whole passport for book = WonderPassport.book(): [{hub, title, stamps:[...]}], in hub order.
  function pageHtml(book) {
    var pages = (Array.isArray(book) ? book : []).filter(function (p) { return p && p.hub && p.stamps && p.stamps.length; });
    var head = '<div class="passport-head"><span class="passport-kicker">Wonder Passport</span>' +
      '<h2 id="passport-title" tabindex="-1">My Passport</h2>' +
      hearHtml('data-hear-page', pages.length ? 'passport-page' : 'passport-page-empty', 'Hear about your passport') +
      '<p class="passport-lead">Listen to a whole shelf, play every quiz level, or hear a story to the end, and a stamp appears here. Stamps stay in your passport for good.</p></div>';
    if (!pages.length) {
      return head + '<p class="passport-empty">Your passport is ready. Stamps will appear here as you listen, play and explore.</p>';
    }
    var contents = '<nav class="passport-contents" aria-label="Passport pages"><ul>' + pages.map(function (p) {
      return '<li><a class="btn passport-tab" href="#passport/' + escape(p.hub) + '">' +
        (p.picture ? '<img src="' + escape(p.picture) + '" alt="" loading="lazy" decoding="async" draggable="false">' : '') +
        '<span>' + escape(p.title) + '</span></a></li>';
    }).join('') + '</ul></nav>';
    return head + contents + '<div class="passport-book">' + pages.map(function (p, i) { return hubPageHtml(p, i + 1); }).join('') + '</div>';
  }

  // '#passport' -> {open:true, hub:''}; '#passport/<hub>' -> {open:true, hub}; anything else -> {open:false}.
  function parseRoute(hash) {
    hash = String(hash || '');
    if (hash === '#passport') return { open: true, hub: '' };
    if (hash.indexOf('#passport/') === 0) {
      var hub = hash.slice('#passport/'.length);
      try { hub = decodeURIComponent(hub); } catch (e) {}
      return { open: true, hub: hub };
    }
    return { open: false, hub: '' };
  }

  // A selector that finds the same control again after the page is redrawn ('' when there is none).
  function focusKey(el) {
    var attr = function (name) { return el.getAttribute ? el.getAttribute(name) : null; };
    var css = function (v) { return String(v).replace(/["\\]/g, '\\$&'); };
    if (attr('data-stamp')) return '[data-stamp="' + css(attr('data-stamp')) + '"]';
    if (el.id) return '[id="' + css(el.id) + '"]';
    if (attr('href')) return '.passport-contents a[href="' + css(attr('href')) + '"]';
    return '';
  }

  // The page's opening line: the intro, or the hub's name when it opens at a hub.
  function openingTracks(book, hub) {
    if (hub) return [passportStore() && passportStore().hubTrack ? passportStore().hubTrack(hub) : null];
    var pages = (Array.isArray(book) ? book : []).filter(function (p) { return p && p.hub && p.stamps && p.stamps.length; });
    return [pages.length ? 'passport-page' : 'passport-page-empty'];
  }
  // What a speaker button says, from the page as drawn (book) and the button's data attributes.
  function hearTracks(book, data) {
    var store = passportStore();
    if (data.page) return [data.page];
    if (data.hub) return [store && store.hubTrack ? store.hubTrack(data.hub) : null];
    var pages = Array.isArray(book) ? book : [];
    for (var i = 0; i < pages.length; i++) {
      var stamps = (pages[i] && pages[i].stamps) || [];
      for (var k = 0; k < stamps.length; k++) if (stamps[k].id === data.stamp) return store && store.stampTracks ? store.stampTracks(stamps[k]) : [];
    }
    return [];
  }
  function passportStore() {
    if (typeof module !== 'undefined' && module.exports) return require('./passport-store.js');
    return global.WonderPassport;
  }

  // Adds picture (a file path) to every stamp and page: the page uses its hub's cover, or else its
  // first stamp's picture. passport = WonderPassport (picture(stamp), sectionPicture(route)).
  function withPictures(pages, passport) {
    return (Array.isArray(pages) ? pages : []).map(function (page) {
      if (!page || !page.stamps) return page;
      var stamps = page.stamps.map(function (s) {
        var out = {}, k;
        for (k in s) if (Object.prototype.hasOwnProperty.call(s, k)) out[k] = s[k];
        try { out.picture = passport.picture ? passport.picture(s) : ''; } catch (e) { out.picture = ''; }
        return out;
      });
      var cover = '';
      try { cover = passport.sectionPicture ? passport.sectionPicture(page.hub) : ''; } catch (e) {}
      for (var i = 0; !cover && i < stamps.length; i++) cover = stamps[i].picture;
      var copy = {}, key;
      for (key in page) if (Object.prototype.hasOwnProperty.call(page, key)) copy[key] = page[key];
      copy.stamps = stamps; copy.picture = cover || '';
      return copy;
    });
  }

  var api = { withPictures: withPictures, sealHtml: sealHtml, openingTracks: openingTracks, hearTracks: hearTracks, focusKey: focusKey, hubAnchor: hubAnchor, dayLabel: dayLabel, stampTitle: stampTitle, stampHtml: stampHtml, hubPageHtml: hubPageHtml, pageHtml: pageHtml, parseRoute: parseRoute };
  if (typeof module !== 'undefined' && module.exports) { module.exports = api; return; }

  var doc = global.document;
  var host = doc && doc.getElementById('passport');
  if (!host) { global.WonderPassportPage = api; return; }
  var current = { open: false, hub: '' };
  var rendering = false;

  function book() {
    var passport = global.WonderPassport;
    if (!passport || !passport.book) return [];
    try { if (passport.awardDue) passport.awardDue(); } catch (e) {}
    var pages;
    try { pages = passport.book(); } catch (e) { return []; }
    return withPictures(pages, passport);
  }
  var drawn = [];
  function render() {
    rendering = true;
    drawn = book();
    try { host.innerHTML = pageHtml(drawn); } finally { rendering = false; }
  }
  function speak(tracks) { if (global.FeatureVoice) global.FeatureVoice.play(tracks); }
  host.addEventListener('click', function (event) {
    var button = event.target.closest ? event.target.closest('.passport-hear') : null;
    if (!button) return;
    speak(hearTracks(drawn, { stamp: button.getAttribute('data-hear'), hub: button.getAttribute('data-hear-hub'), page: button.getAttribute('data-hear-page') }));
  });

  // Called by the atlas router on every route change, with the current location hash.
  function route(hash) {
    var was = current.open;
    current = parseRoute(hash);
    host.hidden = !current.open;
    if (!current.open) {
      host.innerHTML = '';
      if (was && global.FeatureVoice) global.FeatureVoice.stop();
      return;
    }
    render();
    // Opening the page (a tap on My Passport or a page name) says what it is.
    if (current.hub || !global.FeatureVoice) speak(openingTracks(drawn, current.hub));
    else if (!was) global.FeatureVoice.opening('passport', ['passport-title'], openingTracks(drawn, ''));
    var target = current.hub ? doc.getElementById(hubAnchor(current.hub) + '-title') : null;
    if (target) {
      target.scrollIntoView({ block: 'start' });
      target.focus({ preventScroll: true });
    } else {
      global.scrollTo(0, 0);
      var title = doc.getElementById('passport-title');
      if (title) title.focus({ preventScroll: true });
    }
  }

  // A stamp earned while the passport is open (for example in another tab) appears straight away.
  // Focus stays on the same stamp or page link, so VoiceOver and keyboard users keep their place.
  global.addEventListener('wonder-passport:stamp', function () {
    if (!current.open || rendering) return;
    var y = global.pageYOffset, active = doc.activeElement, again = null;
    var key = active && host.contains(active) && active !== host ? focusKey(active) : '';
    render();
    if (key) again = host.querySelector(key);
    if (again) again.focus({ preventScroll: true });
    global.scrollTo(0, y);
  });

  api.route = route;
  global.WonderPassportPage = api;
})(typeof window !== 'undefined' ? window : globalThis);
