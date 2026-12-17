/* Wonder Passport stamp moment. Needs passport-store.js and passport.css.
   When a stamp is earned ('wonder-passport:stamp'), a small card appears with the stamp pressed
   into place and the line that goes with it, written out in full. It is not a dialog: nothing
   behind it is blocked, it never takes focus, it closes at once with its ✕ button, Escape or any
   route change, and it closes itself after a few seconds by shrinking away to the top right corner
   (it waits while the line is playing, while a finger or pointer is on it or focus is inside it), and each stamp gets its moment only once (stamps are awarded once).
   The line is a prerecorded clip (WonderPassport.stampLine and atlasSupplementalNarration); there is
   no live speech and no text-only mode: the publisher records a clip for every stamp line and the
   frontend deploy waits for it, so a missing clip is a release error (reported in the console). It plays by itself only when the stamp
   came straight from a tap (finishing a quiz round), and then only after the Atlas's own speech
   for that tap has finished; otherwise the card's 🔊 button plays it. It stops when another
   Atlas recording starts and when the page is hidden.
   VoiceOver hears each moment once, as a polite status message (never an alert). The message goes
   to a status element that stays put in the open dialog, full-screen player or page, because a
   live region that has just been moved or added is often not read. Closing the card from inside it
   puts focus back where it was, and a new stamp joining an open card keeps focus on its button.
   Under reduced motion the CSS drops the press, sparkle and flight; the stamp simply appears and goes.
   Plain ES5 for Safari 15; the markup builder is pure for the tests. */
(function (global) {
  'use strict';

  var ICONS = { shelf: '📚', quiz: '🧩', story: '▶' };
  var LISTED = 3;
  var AUTO_CLOSE_MS = 7000, RETRY_MS = 2500, FLY_MS = 550;

  function escape(v) {
    return String(v == null ? '' : v).replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  }
  function kindOf(stamp) { return ICONS[stamp && stamp.kind] ? stamp.kind : 'shelf'; }

  // Where the card's passport button goes: the stamp's own passport page, or the whole passport.
  function passportHref(stamps) {
    var hubs = [];
    for (var i = 0; i < stamps.length; i++) if (stamps[i] && stamps[i].hub && hubs.indexOf(stamps[i].hub) < 0) hubs.push(stamps[i].hub);
    return hubs.length === 1 ? '#passport/' + encodeURIComponent(hubs[0]) : '#passport';
  }

  // The new stamp's picture (so a child who cannot read sees what they earned), else its kind icon.
  function sealFor(stamp, kind) {
    var pic = '';
    try { pic = stamp.picture || (global.WonderPassport && global.WonderPassport.picture ? global.WonderPassport.picture(stamp) : ''); } catch (e) {}
    return '<span class="passport-seal passport-moment-seal' + (pic ? ' has-picture' : '') + '" aria-hidden="true">' +
      (pic ? '<img class="passport-seal-picture" src="' + escape(pic) + '" alt="" decoding="async" draggable="false"><span class="passport-seal-badge">' + ICONS[kind] + '</span>'
        : '<span class="passport-seal-icon">' + ICONS[kind] + '</span>') + '</span>';
  }

  // The card for stamps earned together. line = WonderPassport.stampLine(stamps, ...): {clip, text, file}.
  function momentHtml(stamps, line) {
    var list = Array.isArray(stamps) ? stamps.filter(Boolean) : [];
    if (!list.length) return '';
    var kind = kindOf(list[0]), many = list.length > 1;
    var names = list.slice(0, LISTED).map(function (s) { return '<li>' + escape(s.title || '') + '</li>'; }).join('') +
      (list.length > LISTED ? '<li>and ' + (list.length - LISTED) + ' more</li>' : '');
    return '<div class="passport-moment-card is-earned passport-' + kind + '">' +
      sealFor(list[0], kind) +
      '<div class="passport-moment-text">' +
      '<p class="passport-kicker" id="passport-moment-title">' + (many ? list.length + ' new stamps' : 'New stamp') + '</p>' +
      (many ? '<ul class="passport-moment-names">' + names + '</ul>'
        : '<p class="passport-moment-name">' + escape(list[0].title || '') + '</p>') +
      '<p class="passport-moment-line">' + escape(line && line.text || '') + '</p>' +
      '</div>' +
      '<div class="passport-moment-actions">' +
      (line && line.file ? '<button type="button" class="btn primary" data-moment-listen>🔊 Hear it</button>' : '') +
      '<a class="btn" href="' + escape(passportHref(list)) + '" data-moment-open>📔 My Passport</a>' +
      '<button type="button" class="btn passport-moment-close" data-moment-close aria-label="Close stamp card">✕</button>' +
      '</div></div>';
  }

  // What VoiceOver says for the stamps shown together: the same words the card shows.
  function announcement(stamps, line) {
    var list = Array.isArray(stamps) ? stamps.filter(Boolean) : [];
    if (!list.length) return '';
    var lead = list.length > 1 ? list.length + ' new stamps. ' : 'New stamp: ' + (list[0].title || '') + '. ';
    return lead + (line && line.text || '');
  }

  var api = { momentHtml: momentHtml, passportHref: passportHref, announcement: announcement, LISTED: LISTED };
  if (typeof module !== 'undefined' && module.exports) { module.exports = api; return; }

  var doc = global.document;
  var passport = global.WonderPassport;
  if (!doc || !doc.body || !passport || !passport.stampLine) { global.WonderPassportMoment = api; return; }

  var box = doc.createElement('div');
  box.id = 'passport-moment';
  box.className = 'passport-moment';
  box.hidden = true;
  box.setAttribute('role', 'region');
  box.setAttribute('aria-labelledby', 'passport-moment-title');
  var card = doc.createElement('div');
  card.className = 'passport-moment-slot';
  box.appendChild(card);
  doc.body.appendChild(box);

  // One polite status element per place the card can appear, created early and never moved.
  var announcers = [];
  function announcer(target, make) {
    announcers = announcers.filter(function (el) { return el.parentNode; });
    for (var i = 0; i < announcers.length; i++) if (announcers[i].parentNode === target) return { el: announcers[i], fresh: false };
    if (!make) return null;
    var el = doc.createElement('p');
    el.className = 'sr passport-announcer';
    el.setAttribute('role', 'status');
    el.setAttribute('aria-live', 'polite');
    target.appendChild(el);
    announcers.push(el);
    return { el: el, fresh: true };
  }
  announcer(doc.body, true);
  Array.prototype.forEach.call(doc.querySelectorAll('dialog'), function (dialog) { announcer(dialog, true); });
  var spoken = 0;
  function announce(words) {
    var target = host(), slot = announcer(target, false) || announcer(target, true), turn = ++spoken;
    announcers.forEach(function (el) { el.textContent = ''; });
    // A status element VoiceOver has only just met needs a moment before its text changes.
    setTimeout(function () { if (turn === spoken) slot.el.textContent = words; }, slot.fresh ? 600 : 100);
  }
  function silence() {
    spoken++;
    announcers.forEach(function (el) { el.textContent = ''; });
  }

  // ---- focus ----
  var returnTo = null;
  function inside(node) {
    for (; node; node = node.parentNode) if (node === box) return true;
    return false;
  }
  function focusIsInside() { return inside(doc.activeElement); }
  function usable(el) {
    if (!el || !el.focus || el.isConnected === false) return false;
    return !(el.closest && el.closest('[hidden],dialog:not([open])'));
  }
  // Where focus goes when the card closes under it: back where it was, or into the open dialog.
  function giveFocusBack() {
    var target = usable(returnTo) ? returnTo : null;
    var where = host();
    if (!target && where !== doc.body && where.querySelector) target = where.querySelector('[autofocus],button,[href],[tabindex]:not([tabindex="-1"])');
    if (target) try { target.focus({ preventScroll: true }); } catch (e) {}
  }

  // Its own player, outside the card so moving the card never interrupts it.
  var audio = doc.createElement('audio');
  audio.id = 'passport-narrator';
  audio.preload = 'none';
  audio.setAttribute('playsinline', '');
  doc.body.appendChild(audio);

  var shown = [], line = null, waiting = false, giveUpAt = 0, timer = 0, inGesture = false;
  var closeTimer = 0, flyTimer = 0, touching = false;

  function taxonomy() { try { return typeof atlasTaxonomy !== 'undefined' ? atlasTaxonomy : null; } catch (e) { return null; } }
  function recordings() { try { return typeof atlasSupplementalNarration !== 'undefined' ? atlasSupplementalNarration : null; } catch (e) { return null; } }

  // A modal dialog (the picture reader) or a full-screen player hides everything else, so the card
  // goes inside the top one while it is open.
  function host() {
    var full = doc.fullscreenElement || doc.webkitFullscreenElement;
    if (full && full.appendChild && full.tagName !== 'VIDEO') return full;
    var open = doc.querySelectorAll('dialog[open]');
    return open.length ? open[open.length - 1] : doc.body;
  }
  // Controls docked at the bottom (the reader's page strip, the story player's controls) stay
  // uncovered: the card sits just above them, over the picture.
  var DOCKS = '.shelf-reader-dock,.story-bottom';
  function place() {
    var target = host();
    if (box.parentNode !== target) target.appendChild(box);
    var height = global.innerHeight || 0, lift = 0;
    var docks = target.querySelectorAll ? target.querySelectorAll(DOCKS) : [];
    for (var i = 0; i < docks.length; i++) {
      var r = docks[i].getBoundingClientRect ? docks[i].getBoundingClientRect() : null;
      if (r && r.height > 0 && r.top < height) lift = Math.max(lift, height - r.top);
    }
    box.style.bottom = lift > 0 && lift < height * 0.6 ? Math.round(lift + 12) + 'px' : '';
  }

  // ---- sound ----
  function others() {
    return Array.prototype.slice.call(doc.querySelectorAll('audio,video')).filter(function (m) { return m !== audio; });
  }
  function othersPlaying() {
    return others().some(function (m) { return !m.paused && !m.ended; });
  }
  function quiet(promise) { if (promise && promise.catch) promise.catch(function () {}); }
  function cue() {
    if (!line || !line.file) return false;
    if (audio.getAttribute('src') !== line.file) audio.src = line.file;
    return true;
  }
  function stop() {
    waiting = false;
    clearTimeout(timer);
    try { audio.pause(); } catch (e) {}
  }
  function play() {
    waiting = false;
    clearTimeout(timer);
    if (!cue()) return;
    others().forEach(function (m) { if (!m.paused) try { m.pause(); } catch (e) {} });
    try { audio.currentTime = 0; } catch (e) {}
    try { quiet(audio.play()); } catch (e) {}
  }
  // Plays the line once the Atlas has finished speaking for the same tap (a quiz round's last words).
  function check() {
    clearTimeout(timer);
    if (!waiting) return;
    if (!othersPlaying()) { timer = setTimeout(function () { if (waiting && !othersPlaying()) play(); else check(); }, 350); return; }
    if (Date.now() > giveUpAt) { waiting = false; return; }
    timer = setTimeout(check, 500);
  }
  // Inside the tap: starting and pausing the player lets iPadOS play it a moment later.
  function playAfterTap() {
    if (!cue()) return;
    try { quiet(audio.play()); audio.pause(); } catch (e) {}
    waiting = true;
    giveUpAt = Date.now() + 20000;
    check();
  }

  // ---- card ----
  var CONTROLS = ['data-moment-listen', 'data-moment-open', 'data-moment-close'];
  // Self-closing: wait a few seconds (longer while it is being used), then fly to the top right.
  function holdOpen() {
    return touching || focusIsInside() || waiting || (!audio.paused && !audio.ended);
  }
  function armClose(ms) {
    clearTimeout(closeTimer);
    closeTimer = setTimeout(function () {
      if (box.hidden) return;
      if (holdOpen()) { armClose(RETRY_MS); return; }
      leave();
    }, ms);
  }
  function reduced() {
    try { return !!(global.matchMedia && global.matchMedia('(prefers-reduced-motion: reduce)').matches); } catch (e) { return false; }
  }
  function leave() {
    if (reduced() || !card.getBoundingClientRect) { hide(false); return; }
    var r = card.getBoundingClientRect(), width = global.innerWidth || 0;
    // Aim the card's centre at a spot near the top right corner, shrinking as it goes.
    var dx = width ? Math.round(width - 40 - (r.left + r.width / 2)) : 0;
    var dy = Math.round(40 - (r.top + r.height / 2));
    card.style.setProperty('--fly-x', dx + 'px');
    card.style.setProperty('--fly-y', dy + 'px');
    card.className = 'passport-moment-slot is-leaving';
    clearTimeout(flyTimer);
    flyTimer = setTimeout(function () { hide(false); }, FLY_MS);
  }
  function hide(restore) {
    var hadFocus = restore && !box.hidden && focusIsInside();
    clearTimeout(closeTimer);
    clearTimeout(flyTimer);
    card.className = 'passport-moment-slot';
    touching = false;
    stop();
    shown = [];
    line = null;
    box.hidden = true;
    card.innerHTML = '';
    silence();
    if (hadFocus) giveFocusBack();
  }
  function show(stamp, fromTap) {
    if (box.hidden) { shown = []; stop(); }
    clearTimeout(flyTimer);
    card.className = 'passport-moment-slot';
    shown.push(stamp);
    line = passport.stampLine(shown, taxonomy(), recordings());
    if (line && !line.file && global.console) global.console.error('Wonder Atlas: no recorded narration for ' + line.clip);
    // Redrawing the card must not drop focus from the button a child (or VoiceOver) is on.
    var focused = null, active = doc.activeElement;
    if (focusIsInside() && active.hasAttribute) {
      for (var i = 0; i < CONTROLS.length; i++) if (active.hasAttribute(CONTROLS[i])) focused = CONTROLS[i];
    }
    place();
    card.innerHTML = momentHtml(shown, line);
    box.hidden = false;
    if (focused && card.querySelector) {
      var again = card.querySelector('[' + focused + ']') || card.querySelector('[data-moment-close]');
      if (again) try { again.focus({ preventScroll: true }); } catch (e) {}
    }
    announce(announcement(shown, line));
    armClose(AUTO_CLOSE_MS);
    // A line already waiting simply becomes the new one (play() cues whatever line is current).
    if (fromTap && line && line.file) playAfterTap();
  }

  box.addEventListener('click', function (event) {
    var target = event.target.closest ? event.target.closest('[data-moment-listen],[data-moment-close],[data-moment-open]') : null;
    if (!target) return;
    if (target.hasAttribute('data-moment-listen')) play();
    else if (target.hasAttribute('data-moment-close')) hide(true);
    else stop();
  });

  // A finger or pointer on the card keeps it open; letting go starts the count again.
  ['pointerdown', 'touchstart', 'mouseenter'].forEach(function (name) {
    box.addEventListener(name, function () {
      touching = true;
      clearTimeout(flyTimer);
      if (card.className !== 'passport-moment-slot') card.className = 'passport-moment-slot';
    });
  });
  ['pointerup', 'touchend', 'touchcancel', 'mouseleave'].forEach(function (name) {
    box.addEventListener(name, function () {
      touching = false;
      if (!box.hidden) armClose(AUTO_CLOSE_MS);
    });
  });

  // A stamp announced while a tap is still being handled came straight from that tap.
  ['click', 'touchend', 'pointerup', 'keydown'].forEach(function (name) {
    doc.addEventListener(name, function (event) {
      if (event.isTrusted === false) return;
      inGesture = true;
      setTimeout(function () { inGesture = false; }, 0);
    }, true);
  });
  doc.addEventListener('keydown', function (event) {
    if (box.hidden || (event.key !== 'Escape' && event.key !== 'Esc')) return;
    // Escape on the card closes just the card, not the picture reader it sits in.
    if (focusIsInside() && event.preventDefault) event.preventDefault();
    hide(true);
  });
  doc.addEventListener('focusin', function (event) {
    if (event.target && !inside(event.target)) returnTo = event.target;
  }, true);
  // Another Atlas recording starting stops this one; one finishing lets a waiting line play.
  doc.addEventListener('play', function (event) {
    if (event.target !== audio && !audio.paused) try { audio.pause(); } catch (e) {}
  }, true);
  ['ended', 'pause'].forEach(function (name) {
    doc.addEventListener(name, function (event) { if (event.target !== audio && waiting) check(); }, true);
  });
  doc.addEventListener('close', function () { if (!box.hidden) setTimeout(place, 0); }, true);
  doc.addEventListener('visibilitychange', function () { if (doc.hidden) stop(); });
  global.addEventListener('pagehide', stop);
  global.addEventListener('resize', function () { if (!box.hidden) place(); });
  global.addEventListener('hashchange', function () { hide(false); });
  global.addEventListener('wonder-passport:stamp', function (event) {
    var stamp = event && event.detail && event.detail.stamp;
    if (stamp) show(stamp, inGesture);
  });

  api.hide = hide;
  global.WonderPassportMoment = api;
})(typeof window !== 'undefined' ? window : globalThis);
