/* Voyage tab: a picture-first trip guide for a young traveller. Needs voyage-core.js and voyage-trip.js.
   Route: #voyage. Plain ES2017 for Safari 15.
   Every chapter is a wall of photos with short, read-aloud captions, then activity cards. Each card
   wears a badge that says whether the traveller can go, worked out from their age and height by
   VoyageCore. The age and height can be changed under "DJ's size". Parent notes sit at the bottom. */
(function () {
  'use strict';
  var core = window.VoyageCore, trip = window.VoyageTrip;
  var host = document.getElementById('voyage');
  if (!core || !trip || !host) return;

  var built = false;
  var me = { age: trip.defaults.age, inches: trip.defaults.heightInches };
  var who = trip.traveller;

  function esc(v) {
    return String(v == null ? '' : v).replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  }
  function safeUrl(u) { return /^https:\/\//.test(u || '') ? esc(u) : '#'; }
  function round1(n) { return Math.round(n * 10) / 10; }
  function photo(id) { return trip.photos[id]; }

  // The badge a child sees: big emoji, few words.
  function badge(thing) {
    var r = core.evaluate(thing.rule || {}, me.age, me.inches);
    var grow = core.inchesToGrow(thing.rule || {}, me.inches);
    var rule = thing.rule || {}, text;
    if (r.status === 'yes') text = rule.withAdult ? '✅ ' + who + ' can go with a grown-up' : '✅ ' + who + ' can go!';
    else if (r.status === 'check') text = '❓ Ask when we get there';
    else if (rule.maxAgeYears != null && me.age > rule.maxAgeYears) text = '👶 For littler kids';
    else if (grow > 0) text = '📏 Not yet: grow ' + round1(grow) + ' in';
    else text = '🎂 When ' + who + ' is ' + rule.minAgeYears;
    return { cls: r.status, text: text, why: r.reasons.join(' ') + (r.status === 'yes' && rule.withAdult ? ' A grown-up must come too.' : '') };
  }

  function figure(id, big) {
    var p = photo(id);
    if (!p) return '';
    return '<li class="voy-photo' + (big ? ' is-big' : '') + '"><figure>' +
      '<button type="button" class="voy-pic" data-photo="' + esc(id) + '" aria-label="Show bigger: ' + esc(p.caption) + '">' +
      '<img loading="lazy" decoding="async" src="' + safeUrl(p.file) + '" alt="' + esc(p.alt) + '" draggable="false"></button>' +
      '<figcaption>' + esc(p.caption) + '</figcaption></figure></li>';
  }

  function card(thing) {
    var b = badge(thing), p = thing.photo && photo(thing.photo);
    return '<li class="voy-card" data-status="' + b.cls + '">' +
      (p ? '<button type="button" class="voy-card-pic" data-photo="' + esc(thing.photo) + '" aria-label="Show bigger: ' + esc(p.caption) + '"><img loading="lazy" decoding="async" src="' + safeUrl(p.file) + '" alt="' + esc(p.alt) + '" draggable="false"></button>'
        : '<span class="voy-card-icon" aria-hidden="true">' + thing.icon + '</span>') +
      '<div class="voy-card-body"><p class="voy-where">' + esc(thing.where) + (thing.extra ? ' · <span class="voy-extra">costs extra</span>' : '') + '</p>' +
      '<h4>' + (p ? '<span aria-hidden="true">' + thing.icon + '</span> ' : '') + esc(thing.name) + '</h4>' +
      '<p>' + esc(thing.text) + '</p>' +
      '<p class="voy-badge-dj ' + b.cls + '" title="' + esc(b.why) + '">' + esc(b.text) + '</p>' +
      (!p && thing.look ? '<a class="voy-look" href="' + safeUrl(thing.look) + '" target="_blank" rel="noopener">📷 See photos on the official site ↗</a>' : '') +
      '<details class="voy-why"><summary>Why?</summary><p>' + esc(b.why) + (thing.src ? ' <a href="' + safeUrl(thing.src) + '" target="_blank" rel="noopener">Source</a>' : '') + '</p></details>' +
      '</div></li>';
  }

  function chapter(c) {
    var photos = (c.photos || []).filter(photo);
    return '<section class="voy-chapter" id="voy-' + esc(c.id) + '" aria-labelledby="voy-h-' + esc(c.id) + '">' +
      '<h3 id="voy-h-' + esc(c.id) + '"><span aria-hidden="true">' + c.icon + '</span> ' + esc(c.title) + '</h3>' +
      '<p class="voy-kid">' + esc(c.kid) + '</p>' +
      (photos.length ? '<ul class="voy-wall">' + photos.map(function (id, i) { return figure(id, i === 0); }).join('') + '</ul>' : '') +
      (c.things && c.things.length ? '<ul class="voy-cards">' + c.things.map(card).join('') + '</ul>' : '') +
      (c.more ? '<p class="voy-more"><a class="btn" href="' + safeUrl(c.more.href) + '" target="_blank" rel="noopener">' + esc(c.more.label) + ' ↗</a></p>' : '') +
      '</section>';
  }

  function everything() {
    var list = [];
    trip.chapters.forEach(function (c) { (c.things || []).forEach(function (t) { list.push(t); }); });
    return list;
  }

  function summary() {
    var counts = core.summarize(everything(), me.age, me.inches);
    return '<span class="c-yes">✅ ' + counts.yes + ' can go</span><span class="c-check">❓ ' + counts.check + ' ask there</span><span class="c-no">📏 ' + counts.no + ' not yet</span>';
  }

  function build() {
    var hero = photo(trip.hero);
    host.innerHTML =
      '<div class="voy-hero">' + (hero ? '<img src="' + safeUrl(hero.file) + '" alt="' + esc(hero.alt) + '" draggable="false">' : '') +
      '<div class="voy-hero-text"><span class="voy-badge">' + esc(trip.kicker) + '</span>' +
      '<h2 id="voyage-title" tabindex="-1">' + esc(trip.title) + '</h2>' +
      '<p class="voy-lead">' + esc(trip.lead) + '</p>' +
      '<div class="voy-me"><span class="voy-me-chip" id="voy-me-chip"></span>' +
      '<details class="voy-size"><summary>Change ' + esc(who) + '’s size</summary><div class="voy-fields">' +
      '<label>Age<input id="voy-age" type="number" inputmode="numeric" min="0" max="17" step="1" value="' + me.age + '"></label>' +
      '<label>Height (inches)<input id="voy-height" type="number" inputmode="decimal" min="20" max="80" step="0.5" value="' + me.inches + '"></label>' +
      '</div></details></div>' +
      '<div class="voy-count" id="voy-count" aria-live="polite"></div></div></div>' +
      '<nav class="voy-jump" aria-label="Guide chapters">' + trip.chapters.map(function (c) {
        return '<a href="#voyage" data-jump="voy-' + esc(c.id) + '"><span aria-hidden="true">' + c.icon + '</span>' + esc(c.short || c.title) + '</a>';
      }).join('') + '</nav>' +
      '<div id="voy-chapters"></div>' +
      '<section class="voy-chapter voy-parents" aria-labelledby="voy-h-parents"><h3 id="voy-h-parents">For grown-ups</h3>' +
      '<ul class="voy-notes">' + trip.notes.map(function (n) { return '<li>' + esc(n) + '</li>'; }).join('') + '</ul>' +
      '<h4>Sources</h4><ul class="voy-sources">' + trip.sources.map(function (s) {
        return '<li><a href="' + safeUrl(s.href) + '" target="_blank" rel="noopener">' + esc(s.label) + '</a></li>';
      }).join('') + '</ul>' +
      '<h4>Photo credits</h4><ul class="voy-credits">' + Object.keys(trip.photos).map(function (id) {
        var p = trip.photos[id];
        return '<li><a href="' + safeUrl(p.page) + '" target="_blank" rel="noopener">' + esc(p.caption) + '</a>: ' + esc(p.credit) + '</li>';
      }).join('') + '</ul></section>' +
      '<dialog class="voy-viewer" id="voy-viewer" aria-label="Photo"><form method="dialog"><button class="btn voy-close" aria-label="Close">✕</button></form>' +
      '<img id="voy-viewer-img" alt=""><p id="voy-viewer-cap"></p><p class="voy-viewer-credit"><a id="voy-viewer-credit" target="_blank" rel="noopener"></a></p></dialog>';
    host.querySelector('#voy-age').addEventListener('input', resize);
    host.querySelector('#voy-height').addEventListener('input', resize);
    host.addEventListener('click', onClick);
    // A photo that fails to load (moved or removed on Commons) leaves no broken box behind.
    host.addEventListener('error', function (event) {
      var img = event.target;
      if (!img || img.tagName !== 'IMG' || img.id === 'voy-viewer-img') return;
      var tile = img.closest('.voy-photo');
      if (tile) { tile.remove(); return; }
      var pic = img.closest('.voy-card-pic');
      if (pic) { pic.remove(); return; }
      if (img.parentNode === host.querySelector('.voy-hero')) img.remove();
    }, true);
    render();
  }

  function render() {
    host.querySelector('#voy-chapters').innerHTML = trip.chapters.map(chapter).join('');
    host.querySelector('#voy-count').innerHTML = summary();
    host.querySelector('#voy-me-chip').textContent = who + ': ' + me.age + ' years · ' + me.inches + ' in (' + round1(core.inchesToCm(me.inches)) + ' cm)';
  }

  function resize() {
    var age = parseFloat(host.querySelector('#voy-age').value);
    var inches = parseFloat(host.querySelector('#voy-height').value);
    if (!isFinite(age) || !isFinite(inches) || inches <= 0) return;
    me.age = age; me.inches = inches;
    render();
  }

  function onClick(event) {
    var jump = event.target.closest('[data-jump]');
    if (jump) {
      event.preventDefault();
      var target = host.querySelector('#' + jump.getAttribute('data-jump'));
      if (target) target.scrollIntoView({ behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
      return;
    }
    var pic = event.target.closest('[data-photo]');
    if (!pic) return;
    var p = photo(pic.getAttribute('data-photo'));
    var viewer = host.querySelector('#voy-viewer');
    if (!p || !viewer) return;
    host.querySelector('#voy-viewer-img').src = p.big || p.file;
    host.querySelector('#voy-viewer-img').alt = p.alt;
    host.querySelector('#voy-viewer-cap').textContent = p.caption;
    var credit = host.querySelector('#voy-viewer-credit');
    credit.textContent = p.credit; credit.href = p.page;
    if (typeof viewer.showModal === 'function') viewer.showModal(); else window.open(p.page, '_blank', 'noopener');
  }

  function route(open) {
    host.hidden = !open;
    if (!open) { var v = host.querySelector('#voy-viewer'); if (v && v.open) v.close(); return; }
    if (!built) { build(); built = true; }
    window.scrollTo(0, 0);
    var title = host.querySelector('#voyage-title');
    if (title) title.focus({ preventScroll: true });
  }
  window.WonderVoyage = { route: route };
})();
