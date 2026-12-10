/* Wonder Passport stamp moment. Needs passport-store.js and passport.css.
   When a stamp is earned ('wonder-passport:stamp'), a small card appears with the stamp pressed
   into place and the line that goes with it, written out in full. It is not a dialog: nothing
   behind it is blocked, it never takes focus, it closes at once with its ✕ button, Escape or any
   route change, and each stamp gets its moment only once (stamps are awarded once).
   The line is a prerecorded clip from the narration build (WonderPassport.stampLine and
   atlasSupplementalNarration); there is no live speech. It plays by itself only when the stamp
   came straight from a tap (finishing a quiz round), and then only after the Atlas's own speech
   for that tap has finished; otherwise the card's 🔊 button plays it. It stops when another
   Atlas recording starts and when the page is hidden.
   Plain ES5 for Safari 15; the markup builder is pure for the tests. */
(function (global) {
  'use strict';

  var ICONS = { shelf: '📚', quiz: '🧩', story: '▶' };
  var LISTED = 3;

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

  // The card for stamps earned together. line = WonderPassport.stampLine(stamps, ...): {clip, text, file}.
  function momentHtml(stamps, line) {
    var list = Array.isArray(stamps) ? stamps.filter(Boolean) : [];
    if (!list.length) return '';
    var kind = kindOf(list[0]), many = list.length > 1;
    var names = list.slice(0, LISTED).map(function (s) { return '<li>' + escape(s.title || '') + '</li>'; }).join('') +
      (list.length > LISTED ? '<li>and ' + (list.length - LISTED) + ' more</li>' : '');
    return '<div class="passport-moment-card is-earned passport-' + kind + '">' +
      '<span class="passport-seal passport-moment-seal" aria-hidden="true"><span class="passport-seal-icon">' + ICONS[kind] + '</span></span>' +
      '<div class="passport-moment-text">' +
      '<p class="passport-kicker" id="passport-moment-title">' + (many ? list.length + ' new stamps' : 'New stamp') + '</p>' +
      (many ? '<ul class="passport-moment-names">' + names + '</ul>'
        : '<p class="passport-moment-name">' + escape(list[0].title || '') + '</p>') +
      '<p class="passport-moment-line">' + escape(line && line.text || '') + '</p>' +
      '</div>' +
      '<div class="passport-moment-actions">' +
      (line && line.file ? '<button type="button" class="btn primary" data-moment-listen>🔊 Hear it</button>' : '') +
      '<a class="btn" href="' + escape(passportHref(list)) + '" data-moment-open>📔 My Passport</a>' +
      '<button type="button" class="btn passport-moment-close" data-moment-close aria-label="Close">✕</button>' +
      '</div></div>';
  }

  var api = { momentHtml: momentHtml, passportHref: passportHref, LISTED: LISTED };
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
  var status = doc.createElement('p');
  status.className = 'sr';
  status.setAttribute('role', 'status');
  box.appendChild(card);
  box.appendChild(status);
  doc.body.appendChild(box);

  // Its own player, outside the card so moving the card never interrupts it.
  var audio = doc.createElement('audio');
  audio.id = 'passport-narrator';
  audio.preload = 'none';
  audio.setAttribute('playsinline', '');
  doc.body.appendChild(audio);

  var shown = [], line = null, waiting = false, giveUpAt = 0, timer = 0, inGesture = false;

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
  function hide() {
    stop();
    shown = [];
    line = null;
    box.hidden = true;
    card.innerHTML = '';
    status.textContent = '';
  }
  function show(stamp, fromTap) {
    if (box.hidden) { shown = []; stop(); }
    shown.push(stamp);
    line = passport.stampLine(shown, taxonomy(), recordings());
    place();
    card.innerHTML = momentHtml(shown, line);
    box.hidden = false;
    var words = (shown.length > 1 ? shown.length + ' new stamps. ' : 'New stamp: ' + (stamp.title || '') + '. ') + (line ? line.text : '');
    status.textContent = '';
    setTimeout(function () { status.textContent = words; }, 60);
    // A line already waiting simply becomes the new one (play() cues whatever line is current).
    if (fromTap && line && line.file) playAfterTap();
  }

  box.addEventListener('click', function (event) {
    var target = event.target.closest ? event.target.closest('[data-moment-listen],[data-moment-close],[data-moment-open]') : null;
    if (!target) return;
    if (target.hasAttribute('data-moment-listen')) play();
    else if (target.hasAttribute('data-moment-close')) hide();
    else stop();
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
    if (!box.hidden && (event.key === 'Escape' || event.key === 'Esc')) hide();
  });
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
  global.addEventListener('hashchange', hide);
  global.addEventListener('wonder-passport:stamp', function (event) {
    var stamp = event && event.detail && event.detail.stamp;
    if (stamp) show(stamp, inGesture);
  });

  api.hide = hide;
  global.WonderPassportMoment = api;
})(typeof window !== 'undefined' ? window : globalThis);
