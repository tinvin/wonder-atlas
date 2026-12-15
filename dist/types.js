/* Type chart page: which kinds beat which. Needs type-core.js.
   Route: #types (and #types/<kind> for one kind, e.g. from a type badge).
   Made for a child who cannot read: every kind is a big coloured badge with a picture, and every tap speaks a
   recorded line (dist/feature-voice.js, clips from dist/type-core.js). Pick a kind, then see three rows of
   badges: 💥 hits extra hard, 😐 hits weakly, 🚫 does nothing. A sword/shield switch turns "when it attacks"
   into "when it gets attacked". The big chart below shows all of it at once; each square says its matchup.
   There is no device voice: a missing clip is a release error, reported in the console.
   Plain ES5 for Safari 15; the markup builders are pure for the tests. */
(function (global) {
  'use strict';
  var core = global.TypeCore;
  var doc = global.document;
  var host = doc && doc.getElementById('types');
  var api = { markup: {} };
  if (!core) { global.WonderTypes = api; return; }

  function escape(v) {
    return String(v == null ? '' : v).replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  }
  var picked = '', mode = 'attack', was = false;

  function speak(tracks) { if (global.FeatureVoice) global.FeatureVoice.play(tracks); }

  // A round badge for one kind: its picture, its colour, its name for grown-ups.
  function badge(id, extra) {
    var k = core.kind(id);
    if (!k) return '';
    return '<button type="button" class="types-badge' + (extra ? ' ' + extra : '') + '" data-kind="' + k.id + '" data-say="types-' + k.id +
      '" aria-label="' + escape(k.name) + '"><span class="types-symbol" aria-hidden="true">' + k.symbol + '</span><span class="types-name">' + escape(k.name) + '</span></button>';
  }
  function pickerHtml() {
    return '<ul class="types-picker" aria-label="Types">' + core.KINDS.map(function (k) {
      return '<li><button type="button" class="types-badge" data-pick="' + k.id + '" data-kind="' + k.id + '" aria-pressed="' + (k.id === picked) +
        '" aria-label="' + escape(k.name) + '"><span class="types-symbol" aria-hidden="true">' + k.symbol + '</span><span class="types-name">' + escape(k.name) + '</span></button></li>';
    }).join('') + '</ul>';
  }

  var GROUPS = [
    { key: 'double', icon: '💥', cls: 'is-double', sign: '×2', clip: 'types-says-double-group', defClip: 'types-says-def-double-group', label: 'Stronger against' },
    { key: 'half', icon: '😐', cls: 'is-half', sign: '½', clip: 'types-says-half-group', defClip: 'types-says-def-half-group', label: 'Weaker against' },
    { key: 'none', icon: '🚫', cls: 'is-none', sign: '0', clip: 'types-says-none-group', defClip: 'types-says-def-none-group', label: 'No hit at all' }
  ];
  function groupHtml(g, ids, selected, isAttack) {
    var chips = ids.length ? ids.map(function (id) {
      // The words say attacker first: when the picked kind attacks it is the attacker, otherwise it is the target.
      var clips = isAttack ? core.matchupClips(selected, id) : core.matchupClips(id, selected);
      return '<li>' + badge(id, 'is-small').replace('data-say="types-' + id + '"', 'data-say="' + clips.join(' ') + '"') + '</li>';
    }).join('') : '<li class="types-empty" data-say="types-says-none-here" role="button" tabindex="0" aria-label="Nothing here">—</li>';
    var label = isAttack ? g.label : g.key === 'double' ? 'Weaker against' : g.key === 'half' ? 'Stronger against' : 'Not hurt at all by';
    return '<section class="types-group ' + g.cls + '" aria-label="' + escape(label) + '"><button type="button" class="types-group-head" data-say="' + (isAttack ? g.clip : g.defClip) +
      '" aria-label="' + escape(label) + '"><span class="types-group-icon" aria-hidden="true">' + g.icon + '</span><span class="types-sign" aria-hidden="true">' + g.sign +
      '</span><span class="types-ear" aria-hidden="true">🔊</span></button><ul class="types-chips">' + chips + '</ul></section>';
  }
  function panelHtml(id, how) {
    var k = core.kind(id);
    if (!k) return '<p class="types-hint" data-say="types-says-intro"><span aria-hidden="true">👆</span> Pick a type</p>';
    var isAttack = how !== 'defend', rows = isAttack ? core.attacking(id) : core.defending(id);
    return '<div class="types-panel" data-kind="' + k.id + '"><div class="types-focus">' + badge(id, 'is-big') +
      '<button type="button" class="types-hear" data-say="types-' + k.id + '-' + (isAttack ? 'attack' : 'defend') + '" aria-label="Hear all about ' + escape(k.name) + '"><span aria-hidden="true">🔊</span></button>' +
      '<div class="types-switch" role="group" aria-label="Attack or defend">' +
      '<button type="button" data-mode="attack" aria-pressed="' + isAttack + '" data-say="types-says-attack-title" aria-label="When it attacks"><span aria-hidden="true">⚔️</span></button>' +
      '<button type="button" data-mode="defend" aria-pressed="' + !isAttack + '" data-say="types-says-defend-title" aria-label="When it gets attacked"><span aria-hidden="true">🛡️</span></button></div></div>' +
      GROUPS.map(function (g) { return groupHtml(g, rows[g.key], id, isAttack); }).join('') + '</div>';
  }
  var CELL = { 2: ['is-double', '💥', 'stronger'], 0.5: ['is-half', '😐', 'weaker'], 0: ['is-none', '🚫', 'none'], 1: ['', '', 'normal'] };
  function gridHtml() {
    var head = '<tr><th scope="col"><span class="sr">Attacker down, target across</span></th>' + core.KINDS.map(function (k) {
      return '<th scope="col"><button type="button" class="types-mini" data-kind="' + k.id + '" data-say="types-' + k.id + '" aria-label="' + escape(k.name) + '"><span aria-hidden="true">' + k.symbol + '</span></button></th>';
    }).join('') + '</tr>';
    var rows = core.KINDS.map(function (a) {
      return '<tr><th scope="row"><button type="button" class="types-mini" data-kind="' + a.id + '" data-say="types-' + a.id + '" aria-label="' + escape(a.name) + '"><span aria-hidden="true">' + a.symbol + '</span></button></th>' +
        core.KINDS.map(function (d) {
          var c = CELL[core.multiplier(a.id, d.id)];
          return '<td><button type="button" class="types-cell ' + c[0] + '" data-say="' + core.matchupClips(a.id, d.id).join(' ') + '" aria-label="' +
            escape(a.name + ' attacks ' + d.name + ': ' + c[2]) + '"><span aria-hidden="true">' + c[1] + '</span></button></td>';
        }).join('') + '</tr>';
    }).join('');
    return '<section class="types-grid"><div class="types-grid-head"><h3 id="types-grid-title">The big chart</h3>' +
      '<button type="button" class="types-hear" data-say="types-says-grid" aria-label="Hear how to use the chart"><span aria-hidden="true">🔊</span></button>' +
      '<p class="types-key" aria-hidden="true"><span>💥 stronger</span><span>😐 weaker</span><span>🚫 none</span></p></div>' +
      '<div class="types-grid-scroll" tabindex="0" role="region" aria-labelledby="types-grid-title"><table><tbody>' + head + rows + '</tbody></table></div></section>';
  }
  function pageHtml() {
    return '<div class="types-cover"><h2 id="types-title" tabindex="-1">Type Chart</h2><span class="types-sword" aria-hidden="true">⚔️</span>' +
      '<button type="button" class="types-hear is-big" data-say="types-says-intro" aria-label="Hear what to do"><span aria-hidden="true">🔊</span></button></div>' +
      pickerHtml() + '<div id="types-panel" aria-live="polite">' + panelHtml(picked, mode) + '</div>' + gridHtml();
  }
  api.markup = { badge: badge, picker: pickerHtml, panel: panelHtml, grid: gridHtml, page: pageHtml };

  function showPanel() {
    host.querySelector('#types-panel').innerHTML = panelHtml(picked, mode);
    var buttons = host.querySelectorAll('[data-pick]');
    for (var i = 0; i < buttons.length; i++) buttons[i].setAttribute('aria-pressed', String(buttons[i].getAttribute('data-pick') === picked));
  }

  if (host) {
    host.addEventListener('click', function (event) {
      var target = event.target.closest ? event.target.closest('[data-pick],[data-mode],[data-say]') : null;
      if (!target || !host.contains(target)) return;
      var say = target.getAttribute('data-say');
      if (target.hasAttribute('data-pick')) {
        picked = target.getAttribute('data-pick');
        showPanel();
        speak(['types-' + picked + '-' + (mode === 'defend' ? 'defend' : 'attack')]);
        var panel = host.querySelector('.types-panel');
        if (panel && panel.scrollIntoView && target.closest('.types-picker')) panel.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
        return;
      }
      if (target.hasAttribute('data-mode')) {
        mode = target.getAttribute('data-mode');
        showPanel();
        var again = host.querySelector('[data-mode="' + mode + '"]');
        if (again) again.focus({ preventScroll: true });
        speak(['types-' + picked + '-' + mode]);
        return;
      }
      if (say) speak(say.split(' '));
    });
    host.addEventListener('keydown', function (event) {
      var t = event.target;
      if ((event.key === 'Enter' || event.key === ' ') && t.classList && t.classList.contains('types-empty')) {
        event.preventDefault();
        speak(['types-says-none-here']);
      }
    });
  }

  // Called by the atlas router on every route change, with the current location hash.
  function route(hash) {
    if (!host) return;
    var open = hash === '#types' || String(hash).indexOf('#types/') === 0;
    host.hidden = !open;
    if (!open) {
      if (was && global.FeatureVoice) global.FeatureVoice.stop();
      was = false;
      return;
    }
    var want = core.kindId(decodeURIComponent(String(hash).slice('#types/'.length)));
    if (hash.indexOf('#types/') === 0 && core.known(want)) { picked = want; mode = 'attack'; }
    host.innerHTML = pageHtml();
    var reopened = was;
    was = true;
    global.scrollTo(0, 0);
    doc.getElementById('types-title').focus({ preventScroll: true });
    if (picked || !global.FeatureVoice) speak(picked ? ['types-' + picked + '-attack'] : ['types-says-intro']);
    else if (!reopened) global.FeatureVoice.opening('types', ['types-title'], ['types-says-intro']);
  }
  api.route = route;
  global.WonderTypes = api;
})(typeof window !== 'undefined' ? window : globalThis);
