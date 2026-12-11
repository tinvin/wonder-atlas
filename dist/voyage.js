/* Voyage tab: a temporary trip showcase with a gallery, amenities, attractions and an age-and-height
   checker. Needs voyage-core.js and voyage-trip.js. Route: #voyage. Plain ES2017 for Safari 15. */
(function () {
  'use strict';
  var core = window.VoyageCore, trip = window.VoyageTrip;
  var host = document.getElementById('voyage');
  if (!core || !trip || !host) return;

  var built = false;
  function esc(v) {
    return String(v == null ? '' : v).replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  }
  function safeUrl(u) { return /^https:\/\//.test(u || '') ? esc(u) : '#'; }
  var items = trip.amenities.concat(trip.attractions);
  var MARK = { yes: '✅', no: '⛔', check: '❓' };
  var WORD = { yes: 'Good to go', no: 'Not yet', check: 'Ask first' };

  function gallery() {
    if (!trip.gallery.length) return '';
    return '<section class="voy-section" aria-labelledby="voy-pics"><h3 id="voy-pics">Pictures of the region</h3>' +
      '<p>Photos of the Riviera Maya, its reefs, ruins and wildlife, from Wikimedia Commons.</p><ul class="voy-gallery">' +
      trip.gallery.map(function (g) {
        return '<li><figure><a class="voy-pic" href="' + safeUrl(g.page) + '" target="_blank" rel="noopener">' +
          '<img loading="lazy" decoding="async" src="' + safeUrl(g.file) + '" alt="' + esc(g.alt) + '" draggable="false"></a>' +
          '<figcaption>' + esc(g.caption) + '<small>' + esc(g.credit) + '</small></figcaption></figure></li>';
      }).join('') + '</ul></section>';
  }
  function cards(list, id, title, lead) {
    return '<section class="voy-section" aria-labelledby="' + id + '"><h3 id="' + id + '">' + title + '</h3><p>' + lead + '</p><ul class="voy-cards">' +
      list.map(function (a) {
        return '<li class="voy-card"><span class="voy-icon" aria-hidden="true">' + a.icon + '</span><h4>' + esc(a.name) + '</h4>' +
          '<div class="voy-tags"><span class="voy-tag ' + esc(a.kind) + '">' + (a.kind === 'included' ? 'Included' : 'May cost extra') + '</span></div>' +
          '<p>' + esc(a.text) + '</p><a class="voy-src" href="' + safeUrl(a.src) + '" target="_blank" rel="noopener">Source</a></li>';
      }).join('') + '</ul></section>';
  }

  function build() {
    var d = trip.defaults;
    host.innerHTML =
      '<div class="voy-hero">' + (trip.gallery[0] ? '<img src="' + safeUrl(trip.gallery[0].file) + '" alt="" draggable="false">' : '') +
      '<div class="voy-hero-text"><span class="voy-badge">Temporary trip showcase</span>' +
      '<h2 id="voyage-title" tabindex="-1">' + esc(trip.title) + '</h2>' +
      '<p class="voy-lead">' + esc(trip.place) + '. ' + esc(trip.tagline) + '</p></div></div>' +
      '<section class="voy-section" aria-labelledby="voy-check"><h3 id="voy-check">Can ' + esc(trip.traveller) + ' do it?</h3>' +
      '<div class="voy-checker"><div class="voy-fields">' +
      '<label>Age (years)<input id="voy-age" type="number" inputmode="numeric" min="0" max="17" step="1" value="' + d.age + '"></label>' +
      '<label>Height (inches)<input id="voy-height" type="number" inputmode="decimal" min="20" max="80" step="0.5" value="' + d.heightInches + '"></label>' +
      '<span class="voy-cm" id="voy-cm" aria-live="polite"></span></div>' +
      '<div class="voy-count" id="voy-count" aria-live="polite"></div><ul class="voy-results" id="voy-results"></ul>' +
      '<p class="voy-note">' + trip.notes.map(esc).join(' ') + '</p></div></section>' +
      gallery() +
      cards(trip.amenities, 'voy-amen', 'At the hotel', 'Kid spaces, pools and play at the resort itself.') +
      cards(trip.attractions, 'voy-attr', 'Parks and adventures', 'Park access comes with the stay; each activity sets its own age and height rule.') +
      '<section class="voy-section" aria-labelledby="voy-src"><h3 id="voy-src">Sources</h3><ul class="voy-sources">' +
      Object.keys(trip.sources).map(function (k) { return '<li><a href="' + safeUrl(trip.sources[k]) + '" target="_blank" rel="noopener">' + esc(trip.sources[k].replace('https://', '')) + '</a></li>'; }).join('') +
      '</ul></section>';
    host.querySelector('#voy-age').addEventListener('input', check);
    host.querySelector('#voy-height').addEventListener('input', check);
    check();
  }

  function check() {
    var age = parseFloat(host.querySelector('#voy-age').value);
    var inches = parseFloat(host.querySelector('#voy-height').value);
    var cmText = isFinite(inches) ? '= ' + Math.round(core.inchesToCm(inches) * 10) / 10 + ' cm' : '';
    host.querySelector('#voy-cm').textContent = cmText;
    var counts = core.summarize(items, age, inches);
    host.querySelector('#voy-count').innerHTML =
      '<span class="c-yes">' + counts.yes + ' good to go</span><span class="c-check">' + counts.check + ' ask first</span><span class="c-no">' + counts.no + ' not yet</span>';
    host.querySelector('#voy-results').innerHTML = items.map(function (a) {
      var r = core.evaluate(a.rule, age, inches);
      var grow = r.status === 'no' ? core.inchesToGrow(a.rule, inches) : 0;
      return '<li class="voy-result" data-status="' + r.status + '"><span class="voy-mark" aria-hidden="true">' + MARK[r.status] + '</span>' +
        '<div><h4>' + esc(a.name) + ' <span class="voy-tag">' + WORD[r.status] + '</span></h4><p>' + r.reasons.map(esc).join(' ') +
        (grow > 0 ? ' Grow ' + (Math.round(grow * 10) / 10) + ' in to unlock.' : '') + '</p></div></li>';
    }).join('');
  }

  function route(open) {
    host.hidden = !open;
    if (!open) return;
    if (!built) { build(); built = true; }
    window.scrollTo(0, 0);
    var title = host.querySelector('#voyage-title');
    if (title) title.focus({ preventScroll: true });
  }
  window.WonderVoyage = { route: route };
})();
