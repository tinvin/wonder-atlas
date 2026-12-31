/* Connection status: tells the reader when the atlas is offline or the internet is slow, so missing
   pictures, silent narration and slow pages have a visible reason. A small pill in the corner says
   what is happening; pictures that cannot load show a "not saved yet" placeholder instead of a broken
   image and load again by themselves when the connection returns. Exposes window.WonderNetwork.
   The pure helpers at the top are exercised by scripts/network-status.test.mjs.
   Safari 15 compatible (no newer syntax). */
(function (root) {
'use strict';

var SLOW_PROBE = 2500;   // a tiny request taking this long means the connection is struggling
var SLOW_LOAD = 6000;    // a picture or recording downloading for this long may be a slow load...
var SLOW_RATE = 100;     // ...if it also arrived below this many bytes per millisecond (about 100 KB/s)
var SLOW_LOADS = 2;      // this many slow loads within SLOW_WINDOW means "slow internet"
var SLOW_WINDOW = 60000;

// Decides the connection state from what the page has observed.
// o: {online, probe: 'ok'|'fail'|null, probeMs, effectiveType, slowLoads}
function classify(o) {
  o = o || {};
  if (o.online === false || o.probe === 'fail') return 'offline';
  if (o.effectiveType === 'slow-2g' || o.effectiveType === '2g') return 'slow';
  if (o.probe === 'ok' && o.probeMs >= SLOW_PROBE) return 'slow';
  if ((o.slowLoads || 0) >= SLOW_LOADS) return 'slow';
  return 'online';
}

// Short label and longer explanation for a state; null when there is nothing to say.
function message(state) {
  if (state === 'offline') return { label: 'Offline', icon: '☁',
    text: 'No internet right now. Pictures and stories saved on this device still work; the rest comes back when you are online.' };
  if (state === 'slow') return { label: 'Slow internet', icon: '🐢',
    text: 'The internet is slow right now, so pictures and sounds may take a moment.' };
  if (state === 'back') return { label: 'Back online', icon: '✓', text: 'Back online. Everything can load again.' };
  return null;
}

// Pictures and narration served by the atlas (the ones the offline cache holds).
function isAtlasMedia(src, origin) {
  if (!src || /^(?:data|blob):/i.test(src)) return false;
  try {
    var url = new URL(src, origin + '/');
    return url.origin === origin && /^\/(?:media|audio)\//.test(url.pathname);
  } catch (_) { return false; }
}

// Keeps only the slow-load times that are still inside the window.
function recentLoads(times, now) {
  return times.filter(function (t) { return now - t < SLOW_WINDOW; });
}

// Did the connection itself hold this file back? Only the download counts: waiting behind other files or
// for the server is not the internet, and neither is a long recording that arrived at a good speed.
// entry: a PerformanceResourceTiming.
function isSlowLoad(entry) {
  if (!entry.responseStart || !entry.encodedBodySize) return false;
  var ms = entry.responseEnd - entry.responseStart;
  return ms >= SLOW_LOAD && entry.encodedBodySize / ms < SLOW_RATE;
}

var core = { classify: classify, message: message, isAtlasMedia: isAtlasMedia, recentLoads: recentLoads, isSlowLoad: isSlowLoad,
  SLOW_PROBE: SLOW_PROBE, SLOW_LOAD: SLOW_LOAD };
if (typeof module === 'object' && module.exports) { module.exports = core; return; }
if (typeof document === 'undefined') return;

/* ---------- browser ---------- */

var doc = document;
var origin = location.origin;
var connection = navigator.connection || null;
var state = 'online';
var lastProbe = { probe: null, probeMs: 0 };
var slowTimes = [];
var listeners = [];
var probing = null;
var recheckTimer = null;
var hideTimer = null;
var collapseTimer = null;
var expanded = false;
var note = '';

// A cloud with a slash, on the panel colour: shown in place of a picture that is not saved yet.
var PLACEHOLDER = 'data:image/svg+xml,' + encodeURIComponent(
  '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 160 120" preserveAspectRatio="xMidYMid slice">' +
  '<rect width="160" height="120" fill="#1b2a3c"/>' +
  '<g fill="none" stroke="#8fa1b5" stroke-width="4" stroke-linecap="round" stroke-linejoin="round">' +
  '<path d="M58 76h46a14 14 0 0 0 0-28 20 20 0 0 0-38-6 14 14 0 0 0-8 34z"/><path d="M54 36l54 52"/></g></svg>');

function observations() {
  return {
    online: navigator.onLine,
    probe: lastProbe.probe,
    probeMs: lastProbe.probeMs,
    effectiveType: connection && connection.effectiveType,
    slowLoads: (slowTimes = recentLoads(slowTimes, Date.now())).length
  };
}

/* ----- the pill ----- */

var pill = doc.createElement('button');
pill.type = 'button';
pill.className = 'net-status';
pill.hidden = true;
pill.innerHTML = '<span class="net-status-icon" aria-hidden="true"></span><span class="net-status-text"></span>';
var live = doc.createElement('div');
live.className = 'sr';
live.setAttribute('role', 'status');
live.setAttribute('aria-live', 'polite');

function place() {
  // A modal dialog covers everything else, so show the pill inside the open one.
  var open = doc.querySelectorAll('dialog[open]');
  var host = open.length ? open[open.length - 1] : doc.body;
  if (pill.parentNode !== host) host.appendChild(pill);
  if (live.parentNode !== doc.body) doc.body.appendChild(live);
}

function render(kind) {
  var info = message(kind);
  clearTimeout(hideTimer);
  clearTimeout(collapseTimer);
  if (!info) { pill.hidden = true; return; }
  place();
  var text = note || info.text;
  pill.className = 'net-status net-status-' + kind + (expanded ? ' expanded' : '');
  pill.querySelector('.net-status-icon').textContent = info.icon;
  pill.querySelector('.net-status-text').textContent = expanded ? text : info.label;
  pill.setAttribute('aria-label', text);
  pill.setAttribute('aria-expanded', String(expanded));
  pill.hidden = false;
  if (kind === 'back') hideTimer = setTimeout(function () { pill.hidden = true; }, 3500);
  else if (kind === 'slow' && !expanded) hideTimer = setTimeout(function () { pill.hidden = true; }, 12000);
  if (expanded) collapseTimer = setTimeout(function () { expanded = false; note = ''; render(state); }, 7000);
}

function announce(kind) {
  var info = message(kind);
  live.textContent = info ? info.text : '';
}

pill.addEventListener('click', function () {
  expanded = !expanded;
  if (!expanded) note = '';
  render(pill.classList.contains('net-status-back') ? 'back' : state);
});

/* ----- state ----- */

function setState(next) {
  if (next === state) return;
  var previous = state;
  state = next;
  doc.documentElement.classList.toggle('net-offline', next === 'offline');
  doc.documentElement.classList.toggle('net-slow', next === 'slow');
  if (next === 'online') {
    expanded = false;
    note = '';
    if (previous === 'offline') {
      render('back');
      announce('back');
      retryPictures();
    } else {
      render(null);
    }
  } else {
    // Say it in full the first time, then settle to the short label.
    expanded = true;
    render(next);
    announce(next);
  }
  scheduleRecheck();
  listeners.slice().forEach(function (fn) { try { fn(next, previous); } catch (_) {} });
}

function update() { setState(classify(observations())); }

// A tiny request that skips every cache: any answer at all means the internet is reachable.
function probe() {
  if (probing) return probing;
  if (navigator.onLine === false) {
    lastProbe = { probe: 'fail', probeMs: 0 };
    update();
    return Promise.resolve(state);
  }
  var started = Date.now();
  var abort = typeof AbortController === 'function' ? new AbortController() : null;
  var timer = setTimeout(function () { if (abort) abort.abort(); }, 10000);
  probing = fetch('/index.html', { method: 'HEAD', cache: 'no-store', credentials: 'same-origin',
    signal: abort ? abort.signal : undefined }).then(function () {
    lastProbe = { probe: 'ok', probeMs: Date.now() - started };
  }, function () {
    lastProbe = { probe: 'fail', probeMs: Date.now() - started };
  }).then(function () {
    clearTimeout(timer);
    probing = null;
    update();
    return state;
  });
  return probing;
}

var soonTimer = null;
function probeSoon(delay) {
  clearTimeout(soonTimer);
  soonTimer = setTimeout(probe, delay || 400);
}

// While offline or slow, check again now and then so recovery shows without a reload.
function scheduleRecheck() {
  clearTimeout(recheckTimer);
  if (state === 'online') return;
  recheckTimer = setTimeout(function () {
    if (!doc.hidden) probe();
    scheduleRecheck();
  }, state === 'offline' ? 15000 : 30000);
}

/* ----- pictures and narration that fail ----- */

function onError(event) {
  var el = event.target;
  if (!el || !el.tagName) return;
  var tag = el.tagName;
  if (tag === 'IMG') {
    var src = el.getAttribute('src');
    if (!isAtlasMedia(src, origin)) return;
    el.setAttribute('data-net-src', src);
    el.classList.add('net-missing');
    el.title = 'This picture is not saved on this device yet. It will appear when you are online.';
    el.src = PLACEHOLDER;
    probeSoon();
  } else if (tag === 'AUDIO' || tag === 'VIDEO') {
    if (!isAtlasMedia(el.currentSrc || el.getAttribute('src'), origin)) return;
    probe().then(function (now) {
      if (now === 'online') return;
      note = 'This recording is not saved on this device yet. It will play when you are online.';
      expanded = true;
      render(state);
      live.textContent = note;
    });
  }
}

/* ----- subtle loading indicators: pictures that are still arriving, and narration that is buffering ----- */

var lastTrigger = null, lastTriggerAt = 0;
doc.addEventListener('click', function (event) {
  var t = event.target && event.target.closest ? event.target.closest('button,[role="button"],a') : null;
  if (t) { lastTrigger = t; lastTriggerAt = Date.now(); }
}, true);
// A spinner is its own element: many buttons and picture frames already draw a badge with ::after, and
// styling that would spin the badge itself.
function addSpinner(host, kind) {
  if (spinnerOf(host, kind)) return;
  if (root.getComputedStyle(host).position === 'static') host.classList.add('net-spin-host');
  var spinner = doc.createElement('span');
  spinner.className = 'net-spinner ' + kind;
  spinner.setAttribute('aria-hidden', 'true');
  host.appendChild(spinner);
}
function spinnerOf(host, kind) {
  return Array.prototype.filter.call(host.children, function (child) { return child.classList.contains(kind); })[0];
}
function removeSpinner(host, kind) {
  var spinner = spinnerOf(host, kind);
  if (spinner) host.removeChild(spinner);
  if (!spinnerOf(host, 'net-spinner')) host.classList.remove('net-spin-host');
}
// The control that started this recording shows a small spinner until sound arrives.
function triggerFor(el) {
  if (el.id === 'story-narrator') return doc.getElementById('story-play');
  return lastTrigger && Date.now() - lastTriggerAt < 15000 && doc.contains(lastTrigger) ? lastTrigger : null;
}
function mediaStart(el) {
  if (el._netTrigger) return;
  var t = triggerFor(el);
  if (!t) return;
  el._netTrigger = t;
  t.classList.add('asset-loading');
  if (t.id !== 'story-play') addSpinner(t, 'net-spinner-corner');  // the story player draws a ring instead
}
function mediaEnd(el) {
  if (!el._netTrigger) return;
  el._netTrigger.classList.remove('asset-loading');
  removeSpinner(el._netTrigger, 'net-spinner-corner');
  el._netTrigger = null;
}

// The picture's own box often has no size yet, so the spinner sits on its container.
function hostOf(img) { return img.closest('.picture-button,.world,figure,.stage,.scale-art,.story-thumb,li,button') || img.parentElement; }
function markPicture(img) {
  if (!img || img.tagName !== 'IMG' || img.complete || !img.getAttribute('src') || img.classList.contains('net-missing')) return;
  if (img.closest('.story-stage')) return;  // the story player shows its own loading ring
  img.classList.add('img-loading');
  var host = hostOf(img);
  if (host && host !== doc.body) addSpinner(host, 'net-spinner-center');
}
function scanPictures(node) {
  if (!node || node.nodeType !== 1) return;
  if (node.tagName === 'IMG') { markPicture(node); return; }
  Array.prototype.forEach.call(node.querySelectorAll('img'), markPicture);
}
function picturesDone(event) {
  var el = event.target;
  if (!el || el.tagName !== 'IMG') return;
  el.classList.remove('img-loading');
  var host = hostOf(el);
  if (host && !host.querySelector('img.img-loading')) removeSpinner(host, 'net-spinner-center');
}
doc.addEventListener('load', picturesDone, true);
doc.addEventListener('error', picturesDone, true);
['waiting', 'loadstart', 'stalled'].forEach(function (name) {
  doc.addEventListener(name, function (event) {
    var el = event.target;
    if (el && (el.tagName === 'AUDIO' || el.tagName === 'VIDEO') && !el.paused && el.readyState < 3) mediaStart(el);
    else if (el && el.tagName === 'AUDIO' && name === 'loadstart' && el.autoplay) mediaStart(el);
  }, true);
});
['playing', 'canplay', 'pause', 'ended', 'emptied', 'error', 'abort'].forEach(function (name) {
  doc.addEventListener(name, function (event) {
    var el = event.target;
    if (el && (el.tagName === 'AUDIO' || el.tagName === 'VIDEO')) mediaEnd(el);
  }, true);
});
if (typeof MutationObserver === 'function') {
  new MutationObserver(function (records) {
    records.forEach(function (r) {
      if (r.type === 'attributes') markPicture(r.target);
      else Array.prototype.forEach.call(r.addedNodes, scanPictures);
    });
  }).observe(doc.documentElement, { subtree: true, childList: true, attributes: true, attributeFilter: ['src'] });
}
if (doc.readyState !== 'loading') scanPictures(doc.body); else doc.addEventListener('DOMContentLoaded', function () { scanPictures(doc.body); });

function retryPictures() {
  var missing = doc.querySelectorAll('img[data-net-src]');
  Array.prototype.forEach.call(missing, function (img) {
    var src = img.getAttribute('data-net-src');
    img.removeAttribute('data-net-src');
    img.classList.remove('net-missing');
    img.removeAttribute('title');
    img.src = src;
  });
}

// Pictures and recordings that take a long time to arrive mean the connection is slow.
function watchLoads() {
  if (typeof PerformanceObserver !== 'function') return;
  try {
    new PerformanceObserver(function (list) {
      list.getEntries().forEach(function (entry) {
        if (isSlowLoad(entry) && isAtlasMedia(entry.name, origin)) {
          slowTimes.push(Date.now());
          update();
        }
      });
    }).observe({ type: 'resource', buffered: false });
  } catch (_) {}
}

doc.addEventListener('error', onError, true);
window.addEventListener('offline', function () { lastProbe = { probe: 'fail', probeMs: 0 }; update(); });
window.addEventListener('online', function () { lastProbe = { probe: null, probeMs: 0 }; probe(); });
doc.addEventListener('visibilitychange', function () { if (!doc.hidden && state !== 'online') probe(); });
if (connection && connection.addEventListener) connection.addEventListener('change', update);
if (typeof MutationObserver === 'function') {
  new MutationObserver(function () { if (!pill.hidden) place(); })
    .observe(doc.documentElement, { subtree: true, attributes: true, attributeFilter: ['open'] });
}
watchLoads();

function start() {
  doc.body.appendChild(live);
  update();
}
if (doc.body) start(); else doc.addEventListener('DOMContentLoaded', start);

root.WonderNetwork = {
  state: function () { return state; },
  probe: probe,
  onChange: function (fn) { if (typeof fn === 'function') listeners.push(fn); },
  // Lets a feature say why something it needs is unavailable, in the same place.
  explain: function (text) {
    if (state === 'online') return false;
    note = String(text || '');
    expanded = true;
    render(state);
    live.textContent = note;
    return true;
  }
};
})(this);
