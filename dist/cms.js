/* Content manager page (cms.html): loads the live data bundles the app itself uses, lists every item
   in one sortable, filterable table, shows coverage per hub and section, and removes cards and stories
   through the content API. Viewing needs only the unlocked browser; removing needs an editor key. */
(function () {
  'use strict';
  var C = window.CmsCore;
  var DATA = ['/atlas-content.js', '/stories-data.js', '/quiz-bank.js', '/scale-core.js', '/scale-data.js',
    '/cutaway-core.js', '/cutaway-data.js', '/how-it-works-data.js', '/core-data.js'];
  var TOKEN_KEY = 'atlas-cms-token';
  var $ = function (id) { return document.getElementById(id); };
  var state = {rows: [], shown: [], sort: 'type', dir: 'asc', page: 0, selected: {}, release: '', tab: 'items', flags: [], flagsLoaded: false, orphanFlags: [],
    road: {plan: null, rows: [], sort: 'position', dir: 'asc', loading: false}};
  var typeLabel = {};
  C.TYPES.forEach(function (t) { typeLabel[t.id] = t.label; });

  function esc(value) {
    return String(value == null ? '' : value).replace(/[&<>"']/g, function (c) {
      return {'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'}[c];
    });
  }
  function status(text, error) {
    var el = $('status');
    el.textContent = text || '';
    el.className = 'status' + (error ? ' error' : '');
  }
  function load(src) {
    return new Promise(function (resolve) {
      var s = document.createElement('script');
      s.src = src;
      s.onload = function () { resolve(true); };
      s.onerror = function () { resolve(false); };
      document.head.appendChild(s);
    });
  }
  function global(name) {
    try { return (0, eval)('typeof ' + name + ' === "undefined" ? undefined : ' + name); } catch (e) { return undefined; }
  }

  // ---------- editor key ----------
  function token() { return sessionStorage.getItem(TOKEN_KEY) || localStorage.getItem(TOKEN_KEY) || ''; }
  function askToken() {
    return new Promise(function (resolve) {
      var dialog = $('token-dialog');
      $('token').value = '';
      $('remember').checked = Boolean(localStorage.getItem(TOKEN_KEY));
      dialog.onclose = function () {
        if (dialog.returnValue === 'clear') {
          sessionStorage.removeItem(TOKEN_KEY); localStorage.removeItem(TOKEN_KEY);
        } else if (dialog.returnValue === 'save') {
          var value = $('token').value.trim();
          if (/^[A-Za-z0-9_-]{43}$/.test(value)) {
            sessionStorage.removeItem(TOKEN_KEY); localStorage.removeItem(TOKEN_KEY);
            ($('remember').checked ? localStorage : sessionStorage).setItem(TOKEN_KEY, value);
          } else if (value) status('That key is not a 43-character content API key.', true);
        }
        tokenButton();
        if (token() && !state.flagsLoaded) loadFlags();
        resolve(token());
      };
      dialog.showModal();
    });
  }
  function tokenButton() { $('token-button').textContent = token() ? 'Editor key ✓' : 'Editor key'; }
  function api(path, options) {
    options = options || {};
    var key = token();
    var ready = key ? Promise.resolve(key) : askToken();
    return ready.then(function (k) {
      if (!k) throw new Error('An editor key is needed for this.');
      var headers = {authorization: 'Bearer ' + k};
      if (options.body) headers['content-type'] = 'application/json';
      return fetch(path.charAt(0) === '/' ? path : '/api/atlas-content/' + path, {method: options.method || 'GET', headers: headers, body: options.body});
    }).then(function (response) {
      return response.json().catch(function () { return {}; }).then(function (body) {
        if (!response.ok) throw new Error((body && body.error) || ('Request failed with ' + response.status));
        return body;
      });
    });
  }

  // ---------- URL state ----------
  var FIELDS = ['q', 'hub', 'section', 'issue', 'model', 'since'];
  function readHash() {
    var p = new URLSearchParams(location.hash.slice(1));
    FIELDS.forEach(function (f) { $(f).value = p.get(f) || ''; });
    state.types = (p.get('types') || '').split(',').filter(Boolean);
    if (p.get('sort')) { state.sort = p.get('sort'); state.dir = p.get('dir') === 'desc' ? 'desc' : 'asc'; }
    state.tab = p.get('tab') || 'items';
  }
  function writeHash() {
    var p = new URLSearchParams();
    FIELDS.forEach(function (f) { if ($(f).value) p.set(f, $(f).value); });
    if (state.types.length) p.set('types', state.types.join(','));
    if (state.sort !== 'type' || state.dir !== 'asc') { p.set('sort', state.sort); p.set('dir', state.dir); }
    if (state.tab !== 'items') p.set('tab', state.tab);
    history.replaceState(null, '', p.toString() ? '#' + p.toString() : location.pathname);
  }
  function filters() {
    var f = {types: state.types};
    FIELDS.forEach(function (k) { f[k] = $(k).value; });
    return f;
  }

  // ---------- items table ----------
  function options(select, entries, keepFirst) {
    var current = select.value;
    while (select.options.length > keepFirst) select.remove(keepFirst);
    entries.forEach(function (e) { select.add(new Option(e[1], e[0])); });
    select.value = current;
    if (select.value !== current) select.value = '';
  }
  function fillFilters() {
    var hubs = {}, sections = {}, models = {};
    state.rows.forEach(function (r) {
      if (r.hub) hubs[r.hub] = r.hubTitle;
      if (r.section && (!$('hub').value || r.hub === $('hub').value)) sections[r.section] = r.sectionTitle;
      if (r.model) models[r.model] = r.model;
    });
    var byTitle = function (o) { return Object.keys(o).map(function (k) { return [k, o[k]]; })
      .sort(function (a, b) { return a[1].localeCompare(b[1]); }); };
    options($('hub'), byTitle(hubs), 1);
    options($('section'), byTitle(sections), 1);
    options($('model'), byTitle(models), 2);
    var issues = C.counts(state.rows, 'issues');
    options($('issue'), Object.keys(issues).sort().map(function (k) { return [k, k + ' (' + issues[k] + ')']; }), 3);
  }
  function chips() {
    var f = filters();
    f.types = [];
    var base = C.filter(state.rows, f);
    var n = C.counts(base, 'type');
    $('types').innerHTML = C.TYPES.filter(function (t) { return n[t.id] || state.types.indexOf(t.id) >= 0; }).map(function (t) {
      return '<button type="button" data-type="' + t.id + '" aria-pressed="' + (state.types.indexOf(t.id) >= 0) + '">' +
        esc(t.label) + '<span class="n">' + (n[t.id] || 0) + '</span></button>';
    }).join('');
  }
  function date(iso) { return iso ? iso.slice(0, 10) : ''; }
  function render() {
    state.shown = C.sort(C.filter(state.rows, filters()), state.sort, state.dir);
    var size = Number($('pagesize').value);
    var pages = Math.max(1, Math.ceil(state.shown.length / size));
    state.page = Math.min(state.page, pages - 1);
    var slice = state.shown.slice(state.page * size, (state.page + 1) * size);
    $('table').tBodies[0].innerHTML = slice.map(function (r, i) {
      var key = r.type + ':' + r.id;
      return '<tr data-index="' + (state.page * size + i) + '"' + (state.selected[key] ? ' class="selected"' : '') + '>' +
        '<td class="check"><input type="checkbox" aria-label="Select" ' + (state.selected[key] ? 'checked' : '') + '></td>' +
        '<td class="pic">' + (r.image ? '<img loading="lazy" alt="" src="' + esc(r.image) + '">' : '<div class="none"></div>') + '</td>' +
        '<td><span class="type">' + esc(typeLabel[r.type] || r.type) + '</span></td>' +
        '<td class="title"><b>' + esc(r.title) + '</b><small>' + esc(r.id) + (r.detail ? ' · ' + esc(r.detail) : '') + '</small></td>' +
        '<td class="place">' + esc(r.hubTitle) + '</td><td class="place">' + esc(r.sectionTitle) + '</td><td>' + esc(r.shelf) + '</td>' +
        '<td>' + (r.narration ? '<span class="yes">●</span>' : '<span class="no">○</span>') + '</td>' +
        '<td class="num">' + (r.words || '') + '</td><td>' + esc(r.host) + '</td><td>' + esc(r.model) + '</td>' +
        '<td class="date">' + date(r.updatedAt) + '</td>' +
        '<td>' + r.issues.map(function (x) { return '<span class="issue' + (x === 'flagged' ? ' flagged' : '') + '">' + (x === 'flagged' ? '⚑ ' + r.flags.length : esc(x)) + '</span>'; }).join('') + '</td></tr>';
    }).join('');
    document.querySelectorAll('#table th[data-sort]').forEach(function (th) {
      th.className = th.dataset.sort === state.sort ? 'sorted-' + state.dir : '';
    });
    $('count').textContent = state.shown.length + ' of ' + state.rows.length + ' items';
    var pager = '';
    if (pages > 1) {
      pager = '<button type="button" data-page="' + (state.page - 1) + '"' + (state.page ? '' : ' disabled') + '>‹ Prev</button>' +
        '<span class="muted">Page ' + (state.page + 1) + ' of ' + pages + '</span>' +
        '<button type="button" data-page="' + (state.page + 1) + '"' + (state.page < pages - 1 ? '' : ' disabled') + '>Next ›</button>';
    }
    $('pager').innerHTML = pager;
    $('all').checked = slice.length > 0 && slice.every(function (r) { return state.selected[r.type + ':' + r.id]; });
    selection();
    chips();
    writeHash();
  }
  function selectedRows() {
    return state.rows.filter(function (r) { return state.selected[r.type + ':' + r.id]; });
  }
  function selection() {
    var rows = selectedRows();
    $('selected').textContent = rows.length ? rows.length + ' selected' : '';
    $('copy-ids').disabled = $('copy-json').disabled = !rows.length;
    $('remove').disabled = !rows.some(function (r) { return r.deletable; });
    $('flag').disabled = !rows.some(function (r) { return C.flagKind(r.type); });
  }
  function copy(text, what) {
    navigator.clipboard.writeText(text).then(function () { status('Copied ' + what + '.'); },
      function () { status('Copying was blocked by the browser.', true); });
  }
  function csv(rows) {
    var cols = ['type', 'id', 'title', 'hubTitle', 'sectionTitle', 'shelf', 'words', 'narration', 'image', 'source', 'credit', 'model', 'updatedAt'];
    var cell = function (v) { v = String(v == null ? '' : v); return /[",\n]/.test(v) ? '"' + v.replace(/"/g, '""') + '"' : v; };
    return [cols.concat('issues').join(',')].concat(rows.map(function (r) {
      return cols.map(function (c) { return cell(r[c]); }).concat(cell(r.issues.join('; '))).join(',');
    })).join('\n');
  }

  // ---------- details ----------
  function show(r) {
    var dl = [['Type', typeLabel[r.type]], ['ID', r.id], ['Hub', r.hubTitle], ['Section', r.sectionTitle], ['Shelf', r.shelf],
      ['Text', r.text], ['Fact', r.fact], ['Alt text', r.alt], ['Credit', r.credit], ['Words', r.words], ['Model', r.model],
      ['Updated', r.updatedAt], ['Details', r.detail], ['Issues', r.issues.join(', ')]]
      .filter(function (e) { return e[1] !== '' && e[1] != null; });
    $('detail').innerHTML = '<h2>' + esc(r.title) + '</h2>' +
      (r.image ? '<img alt="' + esc(r.alt) + '" src="' + esc(r.image) + '">' : '') +
      (r.narration ? '<audio controls preload="none" src="' + esc(r.narration) + '"></audio>' : '') +
      '<dl>' + dl.map(function (e) { return '<dt>' + esc(e[0]) + '</dt><dd>' + esc(e[1]) + '</dd>'; }).join('') +
      (r.source ? '<dt>Source</dt><dd><a href="' + esc(r.source) + '" target="_blank" rel="noopener noreferrer">' + esc(r.source) + '</a></dd>' : '') +
      '</dl>' + (r.flags.length ? '<h3>Flags</h3>' + r.flags.map(flagHtml).join('') : '') +
      '<div class="actions"><button type="button" data-act="id">Copy ID</button><button type="button" data-act="json">Copy JSON</button>' +
      (C.flagKind(r.type) ? '<button type="button" data-act="flag">⚑ Flag…</button>' : '') +
      (r.deletable ? '<button type="button" class="danger" data-act="remove">Remove…</button>' : '') + '</div>' +
      '<h3>Raw</h3><pre>' + esc(JSON.stringify(r.raw, null, 2)) + '</pre>';
    $('detail').onclick = function (event) {
      var act = event.target.dataset && event.target.dataset.act;
      if (act === 'id') copy(r.id, 'the ID');
      if (act === 'json') copy(JSON.stringify(r.raw, null, 2), 'the item JSON');
      if (act === 'remove') confirmRemove([r]);
      if (act === 'flag') confirmFlag([r]);
      var dismiss = event.target.dataset && event.target.dataset.dismiss;
      if (dismiss) dismissFlag(dismiss).then(function () { show(r); });
    };
    $('drawer').hidden = false;
  }

  // ---------- flags ----------
  var REASONS = {'wrong-picture': 'Wrong picture', 'low-quality': 'Poor picture', 'wrong-fact': 'Wrong fact',
    'sounds-wrong': 'Narration sounds wrong', 'not-relevant': 'Doesn’t belong', 'not-for-kids': 'Not for children', other: 'Other'};
  function device() {
    var key = 'wonder-atlas-device';
    var id = localStorage.getItem(key);
    if (!/^[a-f0-9]{32}$/.test(id || '')) {
      id = Array.prototype.map.call(crypto.getRandomValues(new Uint8Array(16)), function (b) { return ('0' + b.toString(16)).slice(-2); }).join('');
      localStorage.setItem(key, id);
    }
    return id;
  }
  function rowFor(flag) {
    for (var i = 0; i < state.rows.length; i++) {
      var r = state.rows[i];
      if (C.flagKind(r.type) === flag.kind && r.id === flag.target) return r;
    }
    return null;
  }
  function flagHtml(f) {
    return '<div class="flag' + (f.owner ? ' owner' : '') + '"><div class="body"><b>' + esc(REASONS[f.reason] || f.reason) + '</b>' +
      (f.position ? ' <span class="muted">at ' + esc(f.position) + '</span>' : '') +
      (f.note ? '<p class="note">“' + esc(f.note) + '”</p>' : '') +
      '<div class="meta">' + (f.owner ? 'Flagged here' : f.editor ? 'Editor report' : 'Reader report') + ' · ' + esc(String(f.receivedAt || '').replace('T', ' ').slice(0, 16)) + '</div></div>' +
      '<div class="actions"><button type="button" class="ghost" data-dismiss="' + esc(f.key) + '">Dismiss</button></div></div>';
  }
  function loadFlags() {
    var all = [];
    var page = function (cursor, n) {
      return api('/api/atlas-flags' + (cursor ? '?cursor=' + encodeURIComponent(cursor) : '')).then(function (body) {
        all = all.concat(body.flags || []);
        return body.cursor && n < 80 ? page(body.cursor, n + 1) : all;
      });
    };
    return page('', 0).then(function (flags) {
      state.flags = flags.sort(function (a, b) { return String(b.receivedAt).localeCompare(String(a.receivedAt)); });
      state.flagsLoaded = true;
      state.orphanFlags = C.attachFlags(state.rows, state.flags);
      $('flag-count').textContent = String(state.flags.length);
      $('flag-count').hidden = !state.flags.length;
      fillFilters();
      render();
      if (state.tab === 'flags') flagsTab();
    }, function (error) { status('Flags: ' + error.message, true); });
  }
  function flagsTab() {
    if (!state.flagsLoaded) {
      if (token()) { $('flag-list').innerHTML = '<p class="muted">Loading…</p>'; loadFlags(); }
      else $('flag-list').innerHTML = '<p class="muted">Reading flags needs an editor key (review scope). <button type="button" data-key>Enter key</button></p>';
      $('flag-list').onclick = function (event) { if (event.target.dataset && event.target.dataset.key != null) askToken(); };
      return;
    }
    $('flag-list').innerHTML = state.flags.length ? state.flags.map(function (f, i) {
      var r = rowFor(f);
      var image = r && r.image || (f.image ? '/' + f.image : '');
      return '<div class="flag' + (f.owner ? ' owner' : '') + '">' + (image ? '<img alt="" loading="lazy" src="' + esc(image) + '">' : '') +
        '<div class="body"><b>' + esc(r ? r.title : f.title || f.target) + '</b> <span class="muted">' + esc(typeLabel[r ? r.type : f.kind] || f.kind) +
        ' · ' + esc(f.target) + (r ? '' : ' · no longer live') + '</span><div>' + esc(REASONS[f.reason] || f.reason) +
        (f.position ? ' <span class="muted">at ' + esc(f.position) + '</span>' : '') + '</div>' +
        (f.note ? '<p class="note">“' + esc(f.note) + '”</p>' : '') +
        '<div class="meta">' + (f.owner ? 'Flagged here' : f.editor ? 'Editor report' : 'Reader report') + ' · ' +
        esc(String(f.receivedAt || '').replace('T', ' ').slice(0, 16)) + '</div></div><div class="actions">' +
        (r ? '<button type="button" class="ghost" data-open="' + i + '">Open</button>' : '') +
        '<button type="button" class="ghost" data-dismiss="' + esc(f.key) + '">Dismiss</button></div></div>';
    }).join('') : '<p class="muted">No open flags.</p>';
    $('flag-list').onclick = function (event) {
      var d = event.target.dataset || {};
      if (d.open != null) show(rowFor(state.flags[Number(d.open)]));
      if (d.dismiss) dismissFlag(d.dismiss);
    };
  }
  function dismissFlag(key) {
    return api('/api/atlas-flags?key=' + encodeURIComponent(key), {method: 'DELETE'}).then(function () {
      state.flags = state.flags.filter(function (f) { return f.key !== key; });
      state.orphanFlags = C.attachFlags(state.rows, state.flags);
      $('flag-count').textContent = String(state.flags.length);
      $('flag-count').hidden = !state.flags.length;
      status('Flag dismissed.');
      render();
      if (state.tab === 'flags') flagsTab();
    }, function (error) { status(error.message, true); });
  }
  function confirmFlag(rows) {
    var flaggable = rows.filter(function (r) { return C.flagKind(r.type); });
    var skipped = rows.length - flaggable.length;
    $('flag-summary').textContent = flaggable.length + ' item' + (flaggable.length === 1 ? '' : 's') +
      ' will go to the content agent’s fix queue.' + (skipped ? ' ' + skipped + ' older entr' + (skipped === 1 ? 'y' : 'ies') + ' can’t be flagged.' : '') +
      (token() ? '' : ' Without an editor key, flags count as reader reports (20 a day).');
    $('flag-note').value = '';
    var dialog = $('flag-dialog');
    dialog.onclose = function () {
      if (dialog.returnValue !== 'flag') return;
      var reason = (document.querySelector('input[name="flag-reason"]:checked') || {}).value || 'other';
      sendFlags(flaggable, reason, $('flag-note').value.trim());
    };
    dialog.showModal();
  }
  function sendFlags(rows, reason, note) {
    var key = token(), sent = 0, id = device();
    status('Flagging ' + rows.length + '…');
    rows.reduce(function (chain, r) {
      return chain.then(function () {
        var headers = {'content-type': 'application/json'};
        if (key) headers.authorization = 'Bearer ' + key;
        return fetch('/api/atlas-flags', {method: 'POST', headers: headers, body: JSON.stringify(C.flagReport(r, reason, note, id))})
          .then(function (response) {
            if (!response.ok) return response.json().catch(function () { return {}; }).then(function (b) {
              throw new Error(b.error || 'Flagging failed with ' + response.status);
            });
            sent++;
          });
      });
    }, Promise.resolve()).then(function () {
      status('Flagged ' + sent + ' for fixing.');
      if (key) loadFlags();
    }, function (error) { status((sent ? 'Flagged ' + sent + ', then: ' : '') + error.message, true); });
  }

  // ---------- roadmap ----------
  var KIND_LABEL = {story: 'Story', tranche: 'Card tranche', feature: 'Feature'};
  function loadRoadmap() {
    if (state.road.loading) return Promise.resolve();
    state.road.loading = true;
    return api('roadmap').then(function (plan) {
      state.road.plan = plan;
      state.road.rows = C.roadmap(plan, state.rows);
      state.road.loading = false;
      renderRoadmap();
    }, function (error) {
      state.road.loading = false;
      $('road-table').tBodies[0].innerHTML = '<tr><td colspan="9" class="status error">' + esc(error.message) + '</td></tr>';
    });
  }
  function roadmapTab() {
    if (state.road.plan) { renderRoadmap(); return; }
    if (!token()) {
      $('road-table').tBodies[0].innerHTML = '<tr><td colspan="9" class="muted">The roadmap needs an editor key. <button type="button" data-key>Enter key</button></td></tr>';
      $('road-table').tBodies[0].onclick = function (event) {
        if (event.target.dataset && event.target.dataset.key != null) askToken().then(function (k) { if (k) loadRoadmap(); });
      };
      return;
    }
    $('road-table').tBodies[0].innerHTML = '<tr><td colspan="9" class="muted">Loading the roadmap…</td></tr>';
    loadRoadmap();
  }
  function roadFiltered() {
    var q = $('road-q').value.trim().toLowerCase(), kind = $('road-kind').value, st = $('road-status').value, chk = $('road-check').value;
    var rows = state.road.rows.filter(function (r) {
      if (kind && r.kind !== kind) return false;
      if (st === 'open' ? r.status === 'finished' : st && r.status !== st) return false;
      if (chk === 'flag' && !r.raw.fixes && r.priority !== 'flag') return false;
      if (chk === 'problem' && !r.check) return false;
      if (q) {
        var hay = [r.id, r.title, r.pitch, r.note, r.category, r.section, r.priority, r.holder].join('\n').toLowerCase();
        if (q.split(/\s+/).some(function (t) { return hay.indexOf(t) < 0; })) return false;
      }
      return true;
    });
    var key = state.road.sort, sign = state.road.dir === 'desc' ? -1 : 1;
    var val = function (r) {
      if (key === 'position') return r.position || 1e9;
      if (key === 'topics' || key === 'liveCount') return r[key];
      if (key === 'live') return r.liveCount;
      return String(r[key] || '').toLowerCase();
    };
    return rows.sort(function (a, b) {
      var x = val(a), y = val(b);
      var c = typeof x === 'number' ? x - y : x < y ? -1 : x > y ? 1 : 0;
      return c * sign || (a.kind < b.kind ? -1 : a.kind > b.kind ? 1 : (a.position || 1e9) - (b.position || 1e9));
    });
  }
  function renderRoadmap() {
    var all = state.road.rows;
    var tally = {};
    all.forEach(function (r) { var k = r.kind + ':' + r.status; tally[k] = (tally[k] || 0) + 1; });
    $('road-totals').innerHTML = ['story', 'tranche', 'feature'].map(function (k) {
      return '<div><b>' + ((tally[k + ':planned'] || 0) + (tally[k + ':claimed'] || 0)) + '</b>' + esc(KIND_LABEL[k]) + ' open' +
        '<span class="sub">' + (tally[k + ':claimed'] || 0) + ' claimed · ' + (tally[k + ':finished'] || 0) + ' finished</span></div>';
    }).join('') + '<div><b>' + all.filter(function (r) { return r.check; }).length + '</b>need a look' +
      '<span class="sub">finished but not live, or live but open</span></div>';
    var rows = roadFiltered();
    state.road.shown = rows;
    $('road-table').tBodies[0].innerHTML = rows.length ? rows.map(function (r, i) {
      return '<tr data-index="' + i + '"><td class="num">' + (r.position || '') + '</td>' +
        '<td><span class="type">' + esc(KIND_LABEL[r.kind] || r.kind) + '</span></td>' +
        '<td class="title"><b>' + esc(r.title) + (r.priority ? '<span class="prio">' + esc(r.priority) + '</span>' : '') + '</b><small>' + esc(r.id) +
        (r.pitch ? ' · ' + esc(r.pitch) : '') + '</small></td>' +
        '<td><span class="status-pill ' + esc(r.status) + '">' + esc(r.status) + '</span>' +
        (r.holder ? '<small class="muted"> ' + esc(r.holder) + '</small>' : '') + '</td>' +
        '<td>' + esc(r.category) + '</td><td>' + esc(r.section) + '</td><td class="num">' + (r.topics || '') + '</td>' +
        '<td>' + (r.live ? '<span class="' + (r.liveCount ? 'yes' : 'no') + '">' + esc(r.live) + '</span>' : '') + '</td>' +
        '<td>' + (r.check ? '<span class="issue">' + esc(r.check) + '</span>' : '') + '</td></tr>';
    }).join('') : '<tr><td colspan="9" class="muted">Nothing matches.</td></tr>';
    document.querySelectorAll('#road-table th[data-sort]').forEach(function (th) {
      th.className = th.dataset.sort === state.road.sort ? 'sorted-' + state.road.dir : '';
    });
    var plan = state.road.plan || {};
    $('road-notes').textContent = JSON.stringify(plan.notes || {}, null, 2);
    var removed = (plan.removed || []).slice().reverse();
    $('road-removed-count').textContent = '(' + removed.length + ')';
    $('road-removed').innerHTML = removed.map(function (t) {
      return '<div class="removal"><b>' + esc(t.title || t.id) + '</b> <span class="muted">' + esc(KIND_LABEL[t.kind] || t.kind) + ' · ' + esc(t.id) + '</span>' +
        '<div class="muted small">' + esc(t.removed && t.removed.reason || '') + ' · ' + esc(t.removed && t.removed.by || '') + ' · ' +
        esc(String(t.removed && t.removed.at || '').slice(0, 10)) + '</div></div>';
    }).join('');
  }
  function showRoad(r) {
    var dl = [['Kind', KIND_LABEL[r.kind]], ['ID', r.id], ['Status', r.status + (r.holder ? ' by ' + r.holder + ' until ' + r.expiresAt.slice(11, 16) : '')],
      ['Queue position', r.position], ['Priority', r.priority], ['Category', r.category], ['Section', r.section], ['Pitch', r.pitch], ['Note', r.note],
      ['Topics', (r.raw.topics || []).map(function (t) { return typeof t === 'string' ? t : t.title || t.cardId; }).join(', ')],
      ['Live', r.live], ['Check', r.check], ['Release', r.releaseId && r.releaseId.slice(0, 12)],
      ['Last released', r.lastRelease && (r.lastRelease.reason + ' (' + String(r.lastRelease.at).slice(0, 10) + ')')]]
      .filter(function (e) { return e[1] !== '' && e[1] != null && e[1] !== 0; });
    $('detail').innerHTML = '<h2>' + esc(r.title) + '</h2><dl>' + dl.map(function (e) {
      return '<dt>' + esc(e[0]) + '</dt><dd>' + esc(e[1]) + '</dd>'; }).join('') + '</dl>' +
      '<div class="actions">' + (r.available ? '<button type="button" data-act="edit">Edit…</button>' +
        '<button type="button" data-act="top">Move to top</button><button type="button" data-act="bottom">Move to bottom</button>' +
        '<button type="button" class="danger" data-act="drop">Remove…</button>' : '<span class="muted">Only planned, unclaimed items can be changed.</span>') +
      (r.liveCount ? '<button type="button" data-act="items">Show live content</button>' : '') +
      '<button type="button" data-act="json">Copy JSON</button></div><h3>Raw</h3><pre>' + esc(JSON.stringify(r.raw, null, 2)) + '</pre>';
    $('detail').onclick = function (event) {
      var act = event.target.dataset && event.target.dataset.act;
      if (act === 'edit') roadForm(r);
      if (act === 'top' || act === 'bottom') roadPost('move', {kind: r.kind, id: r.id, to: act}, 'Moved to the ' + act + '.');
      if (act === 'drop') {
        var reason = window.prompt('Why remove “' + r.title + '” from the roadmap?');
        if (reason && reason.trim()) roadPost('remove', {kind: r.kind, id: r.id, reason: reason.trim()}, 'Removed from the roadmap.')
          .then(function () { $('drawer').hidden = true; });
      }
      if (act === 'json') copy(JSON.stringify(r.raw, null, 2), 'the roadmap item');
      if (act === 'items') {
        FIELDS.forEach(function (f) { $(f).value = ''; });
        state.types = [];
        if (r.kind === 'tranche' && !r.raw.fixes) { $('section').value = r.section; state.types = ['card']; }
        else $('q').value = r.raw.fixes ? r.raw.fixes.target : r.id;
        $('drawer').hidden = true; tab('items'); fillFilters(); if (r.kind === 'tranche') $('section').value = r.section; state.page = 0; render();
      }
    };
    $('drawer').hidden = false;
  }
  function roadPost(action, body, done) {
    return api('roadmap/' + action, {method: 'POST', body: JSON.stringify(body)}).then(function (result) {
      status(done);
      return loadRoadmap().then(function () {
        var r = state.road.rows.filter(function (x) { return x.kind === body.kind && x.id === body.id; })[0];
        if (r && !$('drawer').hidden) showRoad(r);
        return result;
      });
    }, function (error) { status(error.message, true); throw error; });
  }
  function roadForm(r) {
    var raw = r ? r.raw : {};
    var topicText = (raw.topics || []).map(function (t) { return typeof t === 'string' ? t : t.title || t.cardId; }).join('\n');
    $('road-dialog-title').textContent = r ? 'Edit roadmap item' : 'Add to the roadmap';
    $('rd-kind').value = r ? r.kind : ($('road-kind').value || 'story');
    $('rd-kind').disabled = $('rd-id').disabled = Boolean(r);
    $('rd-id').value = r ? r.id : '';
    $('rd-title').value = raw.title || '';
    $('rd-pitch').value = raw.pitch || '';
    $('rd-category').value = raw.category || '';
    $('rd-priority').value = raw.priority || '';
    $('rd-section').value = raw.sectionId || '';
    $('rd-parent').value = raw.parent || '';
    $('rd-topics').value = topicText;
    $('rd-note').value = raw.note || '';
    $('rd-top').checked = false;
    $('road-error').textContent = '';
    var kindChanged = function () {
      document.querySelectorAll('#road-form .tranche-only').forEach(function (el) { el.hidden = $('rd-kind').value !== 'tranche'; });
    };
    $('rd-kind').onchange = kindChanged;
    kindChanged();
    $('road-save').onclick = function (event) {
      event.preventDefault();
      if (!$('road-form').reportValidity()) return;
      var kind = $('rd-kind').value, id = $('rd-id').value.trim();
      if (!r && state.road.rows.some(function (x) { return x.kind === kind && x.id === id; })) {
        $('road-error').textContent = 'A ' + kind + ' with that ID is already on the roadmap.'; return;
      }
      var item = {};
      Object.keys(raw).forEach(function (k) { if (['kind', 'id', 'status', 'lease'].indexOf(k) < 0) item[k] = raw[k]; });
      var set = function (key, value) { if (value) item[key] = value; else delete item[key]; };
      set('title', $('rd-title').value.trim());
      set('pitch', $('rd-pitch').value.trim());
      set('category', $('rd-category').value.trim());
      set('priority', $('rd-priority').value.trim());
      set('note', $('rd-note').value.trim());
      if (kind === 'tranche') {
        set('sectionId', $('rd-section').value.trim());
        set('parent', $('rd-parent').value.trim());
        if ($('rd-topics').value !== topicText) {
          set('topics', $('rd-topics').value.split('\n').map(function (t) { return t.trim(); }).filter(Boolean));
        }
      }
      var top = $('rd-top').checked;
      $('road-save').disabled = true;
      api('roadmap/put', {method: 'POST', body: JSON.stringify({kind: kind, id: id, item: item})}).then(function () {
        return top ? api('roadmap/move', {method: 'POST', body: JSON.stringify({kind: kind, id: id, to: 'top'})}) : null;
      }).then(function () {
        $('road-save').disabled = false;
        $('road-dialog').close();
        status(r ? 'Saved.' : 'Added to the roadmap.');
        return loadRoadmap().then(function () {
          var row = state.road.rows.filter(function (x) { return x.kind === kind && x.id === id; })[0];
          if (row) showRoad(row);
        });
      }, function (error) {
        $('road-save').disabled = false;
        $('road-error').textContent = error.message;
      });
    };
    $('road-dialog').showModal();
  }

  // ---------- removal ----------
  function confirmRemove(rows) {
    var removable = rows.filter(function (r) { return r.deletable; });
    var skipped = rows.length - removable.length;
    $('remove-summary').textContent = removable.length + ' item' + (removable.length === 1 ? '' : 's') +
      ' will be removed from the live app right away.' +
      (skipped ? ' ' + skipped + ' selected item' + (skipped === 1 ? ' is' : 's are') + ' not a card or story and will be left; ask an agent to change those.' : '') +
      ' Removed items are logged and can be restored.';
    $('remove-list').innerHTML = removable.slice(0, 60).map(function (r) {
      return '<li>' + esc(typeLabel[r.type]) + ': ' + esc(r.title) + ' <span class="muted">(' + esc(r.id) + ')</span></li>';
    }).join('') + (removable.length > 60 ? '<li>…and ' + (removable.length - 60) + ' more</li>' : '');
    $('reason').value = '';
    var dialog = $('remove-dialog');
    dialog.onclose = function () { if (dialog.returnValue === 'remove') remove(removable, $('reason').value); };
    dialog.showModal();
  }
  function remove(rows, reason) {
    var kinds = ['card', 'story'].map(function (kind) {
      return {kind: kind, ids: rows.filter(function (r) { return r.type === kind; }).map(function (r) { return r.id; })};
    }).filter(function (k) { return k.ids.length; });
    var expected = state.release;
    var done = [];
    status('Removing ' + rows.length + ' item' + (rows.length === 1 ? '' : 's') + '…');
    kinds.reduce(function (chain, k) {
      return chain.then(function () {
        return api('cms/remove', {method: 'POST', body: JSON.stringify({expected: expected, kind: k.kind, ids: k.ids, reason: reason})})
          .then(function (result) { expected = result.release; done = done.concat(result.removed); });
      });
    }, Promise.resolve()).then(function () {
      status('Removed ' + done.length + '. Reloading the live content…');
      setTimeout(function () { location.reload(); }, 1200);
    }, function (error) {
      status((done.length ? 'Removed ' + done.length + ', then: ' : '') + error.message, true);
    });
  }

  // ---------- coverage ----------
  function pct(n, d) {
    if (!d) return '<span class="muted">—</span>';
    var p = Math.round(100 * n / d);
    return '<span class="meter' + (p < 80 ? ' low' : '') + '"><i style="width:' + p + '%"></i></span>' + p + '%';
  }
  function link(text, params) {
    return '<a href="#' + new URLSearchParams(params).toString() + '" data-go>' + text + '</a>';
  }
  function coverage() {
    var groups = C.coverage(state.rows);
    var types = C.counts(state.rows, 'type');
    var withIssues = state.rows.filter(function (r) { return r.issues.length; }).length;
    $('totals').innerHTML = C.TYPES.filter(function (t) { return types[t.id]; }).map(function (t) {
      return '<div>' + link('<b>' + types[t.id] + '</b>', {types: t.id}) + esc(t.label) + '</div>';
    }).join('') + '<div>' + link('<b>' + withIssues + '</b>', {issue: 'any'}) + 'with issues</div>';
    var otherTypes = function (g) {
      return Object.keys(g.types).filter(function (t) { return ['card', 'story', 'quiz'].indexOf(t) < 0; })
        .reduce(function (n, t) { return n + g.types[t]; }, 0);
    };
    var num = function (n, params) { return '<td class="num">' + (n ? link(n, params) : '<span class="muted">0</span>') + '</td>'; };
    var hubs = {};
    groups.forEach(function (g) { (hubs[g.hub || ''] = hubs[g.hub || ''] || []).push(g); });
    var html = '<thead><tr><th>Hub / section</th><th>Total</th><th>Cards</th><th>Stories</th><th>Quiz</th><th>Other</th>' +
      '<th>Cards with picture</th><th>…narration</th><th>…fact</th><th>…model</th><th>With issues</th><th>Latest update</th></tr></thead><tbody>';
    Object.keys(hubs).sort(function (a, b) { return hubs[a][0].hubTitle.localeCompare(hubs[b][0].hubTitle); }).forEach(function (hub) {
      var list = hubs[hub];
      var sum = {total: 0, cards: 0, image: 0, narration: 0, fact: 0, model: 0, issues: 0, types: {}, latest: ''};
      list.forEach(function (g) {
        ['total', 'cards', 'image', 'narration', 'fact', 'model', 'issues'].forEach(function (k) { sum[k] += g[k]; });
        Object.keys(g.types).forEach(function (t) { sum.types[t] = (sum.types[t] || 0) + g.types[t]; });
        if (g.latest > sum.latest) sum.latest = g.latest;
      });
      var line = function (g, cls, label, params) {
        return '<tr class="' + cls + '"><td>' + label + '</td>' + num(g.total, params) +
          num(g.types.card || 0, Object.assign({types: 'card'}, params)) + num(g.types.story || 0, Object.assign({types: 'story'}, params)) +
          num(g.types.quiz || 0, Object.assign({types: 'quiz'}, params)) + '<td class="num">' + (otherTypes(g) || '<span class="muted">0</span>') + '</td>' +
          '<td>' + pct(g.image, g.cards) + '</td><td>' + pct(g.narration, g.cards) + '</td><td>' + pct(g.fact, g.cards) + '</td>' +
          '<td>' + pct(g.model, g.cards) + '</td>' + num(g.issues, Object.assign({issue: 'any'}, params)) +
          '<td class="date">' + date(g.latest) + '</td></tr>';
      };
      html += line(sum, 'hub', esc(list[0].hubTitle), hub ? {hub: hub} : {});
      if (list.length > 1 || list[0].section !== list[0].hub) {
        list.forEach(function (g) {
          html += line(g, '', '&nbsp;&nbsp;&nbsp;' + esc(g.sectionTitle), g.section ? {hub: g.hub, section: g.section} : {hub: g.hub});
        });
      }
    });
    $('coverage').innerHTML = html + '</tbody>';
  }

  // ---------- removed ----------
  function removals() {
    $('removals').innerHTML = '<p class="muted">Loading…</p>';
    api('cms/removed').then(function (body) {
      var list = body.removals || [];
      $('removals').innerHTML = list.length ? list.map(function (entry, i) {
        return '<div class="removal"><b>' + esc(entry.removedAt.replace('T', ' ').slice(0, 16)) + '</b> · ' + esc(entry.kind) +
          ' · ' + entry.items.length + ' removed by ' + esc(entry.actor) + (entry.reason ? ' · “' + esc(entry.reason) + '”' : '') +
          '<ul>' + entry.items.map(function (item) {
            return '<li>' + esc(item.item && item.item.title || item.id) + ' <span class="muted">(' + esc(item.id) +
              (item.section ? ' in ' + esc(item.section) + ' / ' + esc(item.shelf) : '') + ')</span></li>';
          }).join('') + '</ul><button type="button" data-copy="' + i + '">Copy JSON to restore</button></div>';
      }).join('') : '<p class="muted">Nothing has been removed yet.</p>';
      $('removals').onclick = function (event) {
        var i = event.target.dataset && event.target.dataset.copy;
        if (i != null) copy(JSON.stringify(list[Number(i)], null, 2), 'the removed items');
      };
    }, function (error) { $('removals').innerHTML = '<p class="status error">' + esc(error.message) + '</p>'; });
  }

  // ---------- stats ----------
  var STAT_LABELS = {phone: 'Phone', tablet: 'Tablet', desktop: 'Desktop', other: 'Other', app: 'Installed app', browser: 'Browser tab'};
  function statsTab() {
    if (!token()) {
      $('stats-body').innerHTML = '<p class="muted">Reading statistics needs an editor key (review scope). <button type="button" data-key>Enter key</button></p>';
      $('stats-body').onclick = function (event) { if (event.target.dataset && event.target.dataset.key != null) askToken().then(statsTab); };
      return;
    }
    var days = $('stats-days').value;
    if (state.stats && state.stats.days === Number(days)) return renderStats();
    $('stats-body').innerHTML = '<p class="muted">Loading…</p>';
    api('/api/atlas-views?days=' + days).then(function (body) { state.stats = body; renderStats(); },
      function (error) { $('stats-body').innerHTML = '<p class="status error">' + esc(error.message) + '</p>'; });
  }
  function nameDevice(clientId, current) {
    var name = window.prompt('Favorite name for this device (leave empty to remove):', current || '');
    if (name == null) return;
    api('/api/atlas-views', {method: 'PUT', body: JSON.stringify({clientId: clientId, name: name})}).then(function (body) {
      state.stats.names = body.names; renderStats(); status('Saved.');
    }, function (error) { status(error.message, true); });
  }
  function renderStats() {
    var s = state.stats, names = s.names || {};
    var who = $('stats-who'), keep = who.value;
    who.length = 3;
    Object.keys(names).map(function (k) { return names[k]; }).filter(function (n, i, a) { return a.indexOf(n) === i; }).sort()
      .forEach(function (n) { who.add(new Option(n, n)); });
    who.value = keep;
    if (who.value !== keep) who.value = '';
    var r = C.viewStats(s, {who: who.value, device: $('stats-device').value, display: $('stats-display').value, offset: new Date().getTimezoneOffset()});
    var d = C.duration, label = function (k) { return STAT_LABELS[k] || k; };
    var table = function (title, head, rows, empty) {
      if (!rows.length) return '<h3>' + esc(title) + '</h3><p class="muted">' + esc(empty || 'No data.') + '</p>';
      return '<h3>' + esc(title) + '</h3><div class="table-wrap"><table><thead><tr>' + head.map(function (h) { return '<th>' + esc(h) + '</th>'; }).join('') +
        '</tr></thead><tbody>' + rows.map(function (row) { return '<tr>' + row.map(function (c) { return '<td>' + c + '</td>'; }).join('') + '</tr>'; }).join('') + '</tbody></table></div>';
    };
    var metrics = function (e) { return [String(e.views || 0), String(e.sessions || 0), d(e.seconds || 0), e.sessions ? d(e.seconds / e.sessions) : '–']; };
    var head = ['Views', 'Sessions', 'Time', 'Avg session'];
    var group = function (map, nameFn) {
      return Object.keys(map).sort(function (a, b) { return (map[b].views + map[b].sessions) - (map[a].views + map[a].sessions); })
        .map(function (k) { return [esc(nameFn ? nameFn(k) : k), String(map[k].visitors)].concat(metrics(map[k])); });
    };
    var maxHour = Math.max.apply(null, r.byHour.map(function (h) { return h.views; }).concat(1));
    var hours = r.byHour.map(function (h, i) {
      return [('0' + i).slice(-2) + ':00', '<span title="' + h.views + '">' + '█'.repeat(Math.round(h.views / maxHour * 20)) + '</span>'].concat(metrics(h));
    });
    var recent = Object.keys(r.recent).sort().reverse().slice(0, 48).map(function (k) { return [esc(k)].concat(metrics(r.recent[k])); });
    var days = Object.keys(r.byDay).sort().reverse().map(function (k) { return [esc(k), String(r.byDay[k].visitors)].concat(metrics(r.byDay[k])); });
    var clients = r.clients.map(function (c) {
      return [esc(c.name || '—') + (c.clientId === device() ? ' <span class="muted">(this device)</span>' : ''), esc(label(c.device) + ' · ' + label(c.display)),
        esc(c.lastDay), String(c.views), String(c.sessions), d(c.seconds),
        '<button type="button" class="ghost" data-name="' + esc(c.clientId) + '">' + (c.name ? 'Rename' : 'Name') + '</button> <span class="muted small">' + esc(c.clientId.slice(0, 6)) + '</span>'];
    });
    $('stats-body').innerHTML = '<div class="totals"><div><b>' + r.visitors + '</b>Devices</div><div><b>' + r.sessions + '</b>Sessions</div>' +
      '<div><b>' + d(r.seconds) + '</b>Time in app</div><div><b>' + (r.sessions ? d(r.avgSeconds) : '–') + '</b>Avg session<span class="sub">median ' + (r.sessions ? d(r.medianSeconds) : '–') +
      ' · longest ' + (r.sessions ? d(r.longestSeconds) : '–') + '</span></div><div><b>' + r.views + '</b>Screen views</div></div>' +
      (s.truncated ? '<p class="status error">The period has more records than one report reads; older days are missing.</p>' : '') +
      table('Favorites', ['Favorite', 'Devices'].concat(head), group(r.byFavorite), 'No data.') +
      table('By day', ['Day', 'Devices'].concat(head), days) +
      table('By hour of day', ['Hour', 'Views'].concat(head), hours) +
      table('Latest hours', ['Hour'].concat(head), recent) +
      table('By device', ['Device', 'Devices'].concat(head), group(r.byDevice, label)) +
      table('By display', ['Display', 'Devices'].concat(head), group(r.byDisplay, label)) +
      table('By screen', ['Screen', 'Devices', 'Views'], Object.keys(r.byScreen).sort(function (a, b) { return r.byScreen[b].views - r.byScreen[a].views; })
        .map(function (k) { return [esc(k), String(r.byScreen[k].visitors), String(r.byScreen[k].views)]; })) +
      table('Devices', ['Favorite', 'Kind', 'Last seen', 'Views', 'Sessions', 'Time', ''], clients);
    $('stats-body').onclick = function (event) {
      var id = event.target.dataset && event.target.dataset.name;
      if (id) nameDevice(id, names[id]);
    };
  }

  // ---------- tabs and events ----------
  function tab(name) {
    state.tab = name;
    document.querySelectorAll('.tabs button').forEach(function (b) { b.setAttribute('aria-selected', String(b.dataset.tab === name)); });
    ['items', 'coverage', 'flags', 'stats', 'roadmap', 'removed'].forEach(function (t) { $('tab-' + t).hidden = t !== name; });
    if (name === 'roadmap') roadmapTab();
    if (name === 'flags') flagsTab();
    if (name === 'stats') statsTab();
    if (name === 'coverage') coverage();
    if (name === 'removed') removals();
    writeHash();
  }
  function wire() {
    $('filters').addEventListener('input', function (event) {
      if (event.target.id === 'hub') { $('section').value = ''; fillFilters(); }
      state.page = 0; render();
    });
    $('filters').addEventListener('submit', function (event) { event.preventDefault(); });
    $('reset').onclick = function () { FIELDS.forEach(function (f) { $(f).value = ''; }); state.types = []; state.page = 0; fillFilters(); render(); };
    $('pagesize').onchange = function () { state.page = 0; render(); };
    $('types').onclick = function (event) {
      var b = event.target.closest('button');
      if (!b) return;
      var t = b.dataset.type, i = state.types.indexOf(t);
      if (i >= 0) state.types.splice(i, 1); else state.types.push(t);
      state.page = 0; render();
    };
    document.querySelector('#table thead').onclick = function (event) {
      var key = event.target.dataset && event.target.dataset.sort;
      if (!key) return;
      if (state.sort === key) state.dir = state.dir === 'asc' ? 'desc' : 'asc';
      else { state.sort = key; state.dir = ['words', 'issues', 'updatedAt', 'narration'].indexOf(key) >= 0 ? 'desc' : 'asc'; }
      render();
    };
    $('table').tBodies[0].onclick = function (event) {
      var tr = event.target.closest('tr');
      if (!tr) return;
      var r = state.shown[Number(tr.dataset.index)];
      var key = r.type + ':' + r.id;
      if (event.target.type === 'checkbox' || event.target.closest('td.check')) {
        if (state.selected[key]) delete state.selected[key]; else state.selected[key] = true;
        tr.classList.toggle('selected', Boolean(state.selected[key]));
        tr.querySelector('input').checked = Boolean(state.selected[key]);
        selection();
        return;
      }
      show(r);
    };
    $('all').onchange = function () {
      var size = Number($('pagesize').value);
      state.shown.slice(state.page * size, (state.page + 1) * size).forEach(function (r) {
        var key = r.type + ':' + r.id;
        if ($('all').checked) state.selected[key] = true; else delete state.selected[key];
      });
      render();
    };
    $('pager').onclick = function (event) {
      var page = event.target.dataset && event.target.dataset.page;
      if (page != null) { state.page = Number(page); render(); window.scrollTo(0, 0); }
    };
    $('copy-ids').onclick = function () { copy(selectedRows().map(function (r) { return r.id; }).join('\n'), 'the IDs'); };
    $('copy-json').onclick = function () {
      copy(JSON.stringify(selectedRows().map(function (r) { return {type: r.type, section: r.section, shelf: r.shelf, item: r.raw}; }), null, 2), 'the items');
    };
    $('export-csv').onclick = function () {
      var a = document.createElement('a');
      a.href = URL.createObjectURL(new Blob([csv(state.shown)], {type: 'text/csv'}));
      a.download = 'atlas-content.csv';
      a.click();
    };
    $('remove').onclick = function () { confirmRemove(selectedRows()); };
    $('flag').onclick = function () { confirmFlag(selectedRows()); };
    $('road-filters').addEventListener('input', function () { if (state.road.plan) renderRoadmap(); });
    $('road-filters').addEventListener('submit', function (event) { event.preventDefault(); });
    $('road-add').onclick = function () {
      if (!token()) { askToken().then(function (k) { if (k) { loadRoadmap(); roadForm(null); } }); return; }
      roadForm(null);
    };
    document.querySelector('#road-table thead').onclick = function (event) {
      var key = event.target.dataset && event.target.dataset.sort;
      if (!key) return;
      if (state.road.sort === key) state.road.dir = state.road.dir === 'asc' ? 'desc' : 'asc';
      else { state.road.sort = key; state.road.dir = ['topics', 'live'].indexOf(key) >= 0 ? 'desc' : 'asc'; }
      renderRoadmap();
    };
    $('road-table').tBodies[0].addEventListener('click', function (event) {
      var tr = event.target.closest('tr[data-index]');
      if (tr) showRoad(state.road.shown[Number(tr.dataset.index)]);
    });
    $('token-button').onclick = function () { askToken(); };
    $('close').onclick = function () { $('drawer').hidden = true; };
    document.addEventListener('keydown', function (event) { if (event.key === 'Escape') $('drawer').hidden = true; });
    $('stats-filters').addEventListener('change', function (event) { statsTab(); });
    $('stats-name').onclick = function () {
      if (!token()) { askToken().then(statsTab); return; }
      nameDevice(device(), state.stats && state.stats.names && state.stats.names[device()]);
    };
    document.querySelector('.tabs').onclick = function (event) { if (event.target.dataset.tab) tab(event.target.dataset.tab); };
    document.addEventListener('click', function (event) {
      var a = event.target.closest('a[data-go]');
      if (!a) return;
      event.preventDefault();
      location.hash = a.getAttribute('href').slice(1);
      readHash(); fillFilters(); readHash(); state.page = 0; tab('items'); render();
    });
  }

  function start() {
    wire();
    tokenButton();
    fetch('/api/atlas-release', {cache: 'no-store'}).then(function (r) { return r.ok ? r.json() : null; }).catch(function () { return null; })
      .then(function (release) {
        state.release = release && release.browserRelease || '';
        $('release').textContent = state.release ? 'Live release ' + state.release.slice(0, 10) + ' · ' + date(release.publishedAt) : '';
      });
    DATA.reduce(function (chain, src) {
      return chain.then(function (missing) { return load(src).then(function (ok) { return ok ? missing : missing.concat(src); }); });
    }, Promise.resolve([])).then(function (missing) {
      var scale = global('ScaleCore'), cutaway = global('CutawayCore');
      state.rows = C.build({
        sections: global('atlasContentSections'), taxonomy: global('atlasTaxonomy'), stories: window.WonderStoryData,
        quiz: global('atlasQuizBank'), scale: scale && scale.checkpoints, pilots: cutaway && cutaway.pilots,
        reading: window.ReadingData, legacy: global('worlds')
      });
      status(missing.length ? 'Not loaded: ' + missing.join(', ') : '');
      readHash();
      fillFilters();
      readHash();
      render();
      tab(state.tab);
      if (token()) loadFlags();
    });
  }
  start();
})();
