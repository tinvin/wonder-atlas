/* Content manager core: turns the live data bundles into one flat list of rows (one per card, story,
   quiz question, scale stop, cutaway, lesson, book and older catalog entry) with coverage checks.
   No DOM access; scripts/cms.test.mjs runs it in Node with neutral fixtures. Plain ES2017. */
(function (root) {
  'use strict';

  var TYPES = [
    {id: 'card', label: 'Card'}, {id: 'story', label: 'Story'}, {id: 'quiz', label: 'Quiz question'},
    {id: 'scale', label: 'Scale stop'}, {id: 'cutaway', label: 'Cutaway'}, {id: 'mechanism', label: 'How it works'},
    {id: 'lesson', label: 'Reading lesson'}, {id: 'book', label: 'Reading book'}, {id: 'legacy', label: 'Older entry'}
  ];
  var TYPE_ORDER = {};
  TYPES.forEach(function (t, i) { TYPE_ORDER[t.id] = i; });
  var DELETABLE = {card: true, story: true};
  // Generated quiz prompts repeat by design ("Which is bigger?"), so only titled items are compared.
  var DUPLICATE_CHECK = {card: true, story: true, legacy: true};
  // Features with no section of their own are grouped under a named place.
  var FEATURE_PLACES = {scale: ['feature-scale', 'Size explorer'], cutaway: ['feature-cutaways', 'Cutaways & machines'],
    mechanism: ['feature-cutaways', 'Cutaways & machines'], lesson: ['feature-reading', 'Learn to Read'],
    book: ['feature-reading', 'Learn to Read']};

  function words(text) {
    var t = typeof text === 'string' ? text.trim() : '';
    return t ? t.split(/\s+/).length : 0;
  }
  function host(url) {
    try { return new URL(url).hostname.replace(/^www\./, ''); } catch (e) { return ''; }
  }
  function asset(path) {
    if (typeof path !== 'string' || !path) return '';
    if (/^https?:\/\//.test(path)) return path;
    return '/' + path.replace(/^\//, '');
  }
  function audio(file) {
    if (typeof file !== 'string' || !file) return '';
    return file.indexOf('/') >= 0 ? asset(file) : '/audio/' + file;
  }

  // Places: each section's hub (its top ancestor) and display titles.
  function places(sections, taxonomy) {
    taxonomy = taxonomy || {};
    var parents = taxonomy.parents || {}, titles = taxonomy.titles || {};
    var hubTitles = {};
    (taxonomy.hubs || []).forEach(function (h) { hubTitles[h.id] = h.title; });
    var sectionTitles = {}, sectionParents = {};
    (sections || []).forEach(function (s) { sectionTitles[s.id] = s.title; sectionParents[s.id] = s.parent; });
    function parentOf(id) { return parents[id] || sectionParents[id] || null; }
    function hubOf(id) {
      var seen = {}, current = id;
      while (current && parentOf(current) && !seen[current]) { seen[current] = true; current = parentOf(current); }
      return current || '';
    }
    function title(id) { return hubTitles[id] || titles[id] || sectionTitles[id] || id || ''; }
    return {hubOf: hubOf, title: title};
  }

  function row(type, fields) {
    var r = {
      type: type, id: '', title: '', hub: '', hubTitle: '', section: '', sectionTitle: '', shelf: '',
      text: '', fact: '', image: '', alt: '', credit: '', narration: '', source: '', host: '',
      words: 0, updatedAt: '', model: '', detail: '', issues: [], flags: [], deletable: Boolean(DELETABLE[type]), raw: null
    };
    var feature = FEATURE_PLACES[type];
    if (feature) { r.hub = r.section = feature[0]; r.hubTitle = r.sectionTitle = feature[1]; }
    for (var k in fields) if (Object.prototype.hasOwnProperty.call(fields, k) && fields[k] !== undefined) r[k] = fields[k];
    r.host = host(r.source);
    return r;
  }

  function place(p, section) {
    var hub = p.hubOf(section);
    return {section: section || '', sectionTitle: section ? p.title(section) : '', hub: hub, hubTitle: hub ? p.title(hub) : ''};
  }
  function assign(target, extra) { for (var k in extra) target[k] = extra[k]; return target; }

  function cards(data, p, out) {
    (data.sections || []).forEach(function (section) {
      (section.shelves || []).forEach(function (shelf) {
        (shelf.cards || []).forEach(function (card) {
          var image = card.image || {};
          var issues = [];
          if (!image.file) issues.push('no image');
          else {
            if (!image.alt) issues.push('no alt text');
            if (!image.credit) issues.push('no credit');
          }
          if (!card.narrationFile) issues.push('no narration');
          if (!card.fact) issues.push('no fact');
          if (!card.source) issues.push('no source');
          if (words(card.description) < 8) issues.push('short text');
          var prov = card.provenance || {};
          out.push(row('card', assign({
            id: card.id, title: card.title, shelf: shelf.title, text: card.description || '', fact: card.fact || '',
            image: asset(image.file), alt: image.alt || '', credit: image.credit || '',
            narration: audio(card.narrationFile), source: card.source || image.source || '',
            words: words(card.description) + words(card.fact), updatedAt: card.updatedAt || prov.generatedAt || '',
            model: prov.model || '', issues: issues, raw: card
          }, place(p, section.id))));
        });
      });
    });
  }

  function stories(data, p, out) {
    (data.stories || []).forEach(function (story) {
      var scenes = story.scenes || [];
      var first = scenes[0] && scenes[0].image || {};
      var text = scenes.map(function (s) { return s.text || ''; }).join(' ');
      var bare = scenes.filter(function (s) { return !(s.image && s.image.file); }).length;
      var issues = [];
      if (!story.audio) issues.push('no narration');
      if (bare) issues.push(bare === scenes.length ? 'no image' : 'scenes without pictures');
      if (!(story.sources || []).length) issues.push('no source');
      var section = (story.relatedWorlds || [])[0] || '';
      var prov = story.provenance || {};
      out.push(row('story', assign({
        id: story.id, title: story.title, shelf: story.kind || '', text: story.subtitle || '',
        image: asset(first.file), alt: first.alt || '', credit: first.credit || '', narration: audio(story.audio),
        source: (story.sources || [])[0] && story.sources[0].url || '', words: words(text),
        updatedAt: story.updatedAt || prov.generatedAt || '', model: prov.model || '',
        detail: scenes.length + ' scenes' + (story.duration ? ' · ' + Math.round(story.duration / 60) + ' min' : ''),
        issues: issues, raw: story
      }, place(p, section))));
    });
  }

  function quiz(data, p, out, cardIds) {
    var bank = data.quiz || {};
    (bank.items || []).forEach(function (q) {
      var refs = [q.answer, q.card, q.left, q.right].concat(q.wrong || [], q.others || [], q.order || [],
        (q.baskets || []).reduce(function (all, b) { return all.concat(b.cards || []); }, []))
        .filter(function (id) { return typeof id === 'string' && id; });
      var missing = refs.filter(function (id) { return !cardIds[id]; });
      var issues = [];
      if (missing.length) issues.push('missing cards');
      if (!q.why) issues.push('no explanation');
      out.push(row('quiz', assign({
        id: q.id, title: q.ask || q.id, shelf: q.shelf || '', text: q.why || '', fact: q.hint || '',
        words: words(q.ask) + words(q.why), detail: [q.type, q.level != null ? 'level ' + q.level : '', q.skill].filter(Boolean).join(' · '),
        issues: issues, raw: assign({missingCards: missing}, q)
      }, place(p, q.section))));
    });
  }

  function scale(data, p, out) {
    (data.scale || []).forEach(function (c) {
      var issues = [];
      if (!c.source) issues.push('no source');
      if (!c.say) issues.push('no narration');
      out.push(row('scale', {
        id: c.id, title: c.name || c.id, text: c.say || '', fact: c.note || '', source: '',
        detail: [c.measure, c.icon].filter(Boolean).join(' '), words: words(c.say), issues: issues, raw: c
      }));
    });
  }

  function pilots(data, p, out) {
    (data.pilots || []).forEach(function (c) {
      var type = c.kind === 'mechanism' ? 'mechanism' : 'cutaway';
      var issues = [];
      if (!(c.review && c.review.status === 'approved')) issues.push('not reviewed');
      if (!(c.sources || []).length) issues.push('no source');
      var parts = (c.hotspots || c.steps || c.parts || []).length;
      var prov = c.provenance || {};
      var first = (c.sources || [])[0];
      out.push(row(type, {
        id: c.id, title: c.title || c.id, shelf: c.kicker || '', text: c.intro || '', alt: c.alt || '',
        source: first && (first.url || first) || '', words: words(c.intro), detail: parts ? parts + ' parts' : '',
        updatedAt: prov.generatedAt || '', model: prov.model || '', issues: issues, raw: c
      }));
    });
  }

  function reading(data, p, out) {
    var r = data.reading;
    if (!r) return;
    var plan = r.curriculum && r.curriculum.lessons || [];
    var lessons = r.lessons || {};
    plan.forEach(function (l) {
      var body = lessons[l.id];
      var issues = body ? [] : ['not written yet'];
      out.push(row('lesson', {
        id: l.id, title: l.title || l.id, shelf: 'Lesson ' + (l.n || ''), detail: (l.skills || []).length + ' skills',
        words: body ? (body.sentences || []).reduce(function (n, s) { return n + words(typeof s === 'string' ? s : s.text); }, 0) : 0,
        issues: issues, raw: assign({plan: l}, body ? {lesson: body} : {})
      }));
    });
    (r.books || []).forEach(function (b) {
      var pages = b.pages || [];
      var bare = pages.filter(function (pg) { return !pg.art; }).length;
      var issues = bare ? ['pages without pictures'] : [];
      out.push(row('book', {
        id: b.id, title: b.title || b.id, shelf: b.theme || '', credit: b.credit || '',
        image: pages[0] && pages[0].art ? '/media/reading/' + pages[0].art : '', alt: pages[0] && pages[0].alt || '',
        text: pages.map(function (pg) { return pg.text || ''; }).join(' '), detail: pages.length + ' pages · after lesson ' + (b.afterLesson || '?'),
        words: pages.reduce(function (n, pg) { return n + words(pg.text); }, 0), issues: issues, raw: b
      }));
    });
  }

  function legacy(data, p, out) {
    (data.legacy || []).forEach(function (world) {
      var groups = world.groups || {};
      Object.keys(groups).forEach(function (group) {
        (groups[group] || []).forEach(function (e, i) {
          var issues = [];
          if (!e.fact) issues.push('no fact');
          if (!e.link) issues.push('no source');
          out.push(row('legacy', {
            id: world.id + ':' + group + ':' + i, title: e.name || '', hub: world.id, hubTitle: world.name || world.id,
            section: world.id, sectionTitle: world.name || world.id, shelf: group, text: e.description || '', fact: e.fact || '',
            source: e.link || '', words: words(e.description) + words(e.fact), detail: e.icon || '', issues: issues, raw: e
          }));
        });
      });
    });
  }

  function duplicates(rows) {
    var seen = {};
    rows.forEach(function (r) {
      if (!DUPLICATE_CHECK[r.type]) return;
      var key = r.type + '\u0000' + String(r.title).trim().toLowerCase();
      (seen[key] = seen[key] || []).push(r);
    });
    Object.keys(seen).forEach(function (key) {
      if (seen[key].length > 1) seen[key].forEach(function (r) { r.issues.push('duplicate title'); });
    });
  }

  // data: {sections, taxonomy, stories, quiz, scale, pilots, reading, legacy}; any may be absent.
  function build(data) {
    data = data || {};
    var p = places(data.sections, data.taxonomy);
    var out = [];
    cards(data, p, out);
    var cardIds = {};
    out.forEach(function (r) { cardIds[r.id] = true; });
    stories(data, p, out);
    quiz(data, p, out, cardIds);
    scale(data, p, out);
    pilots(data, p, out);
    reading(data, p, out);
    legacy(data, p, out);
    duplicates(out);
    return out;
  }

  function haystack(r) {
    return [r.id, r.title, r.text, r.fact, r.shelf, r.sectionTitle, r.hubTitle, r.credit, r.host, r.model, r.detail, r.alt]
      .join('\n').toLowerCase();
  }

  // filter: {q, types:[...], hub, section, issue ('any'|'none'|name), model, since (ISO date)}
  function filter(rows, f) {
    f = f || {};
    var q = (f.q || '').trim().toLowerCase();
    var terms = q ? q.split(/\s+/) : [];
    var types = f.types && f.types.length ? f.types : null;
    return rows.filter(function (r) {
      if (types && types.indexOf(r.type) < 0) return false;
      if (f.hub && r.hub !== f.hub) return false;
      if (f.section && r.section !== f.section) return false;
      if (f.issue === 'any' && !r.issues.length) return false;
      if (f.issue === 'none' && r.issues.length) return false;
      if (f.issue && f.issue !== 'any' && f.issue !== 'none' && r.issues.indexOf(f.issue) < 0) return false;
      if (f.model === '(none)' ? r.model : f.model && r.model !== f.model) return false;
      if (f.since && !(r.updatedAt && r.updatedAt >= f.since)) return false;
      if (terms.length) {
        var text = r._hay || (r._hay = haystack(r));
        for (var i = 0; i < terms.length; i++) if (text.indexOf(terms[i]) < 0) return false;
      }
      return true;
    });
  }

  var NUMERIC = {words: true, issues: true, type: true};
  function value(r, key) {
    if (key === 'issues') return r.issues.length;
    if (key === 'type') return TYPE_ORDER[r.type] != null ? TYPE_ORDER[r.type] : TYPES.length;
    if (key === 'image') return r.image ? 1 : 0;
    if (key === 'narration') return r.narration ? 1 : 0;
    return r[key];
  }
  function sort(rows, key, dir) {
    var sign = dir === 'desc' ? -1 : 1;
    return rows.slice().sort(function (a, b) {
      var x = value(a, key), y = value(b, key);
      if (NUMERIC[key] || typeof x === 'number') return ((x || 0) - (y || 0)) * sign || cmp(a.id, b.id);
      x = x == null ? '' : String(x); y = y == null ? '' : String(y);
      if (!x && y) return 1;
      if (x && !y) return -1;
      return cmp(x.toLowerCase(), y.toLowerCase()) * sign || cmp(a.id, b.id);
    });
  }
  function cmp(a, b) { return a < b ? -1 : a > b ? 1 : 0; }

  // Coverage per hub and section: item counts by type, and how many cards have each kind of asset.
  function coverage(rows) {
    var groups = {};
    rows.forEach(function (r) {
      var key = (r.hub || '—') + '\u0000' + (r.section || '—');
      var g = groups[key] || (groups[key] = {hub: r.hub, hubTitle: r.hubTitle || r.hub || '(no place)', section: r.section,
        sectionTitle: r.sectionTitle || r.section || '(no section)', total: 0, types: {}, issues: 0,
        cards: 0, image: 0, narration: 0, fact: 0, model: 0, latest: ''});
      g.total++;
      g.types[r.type] = (g.types[r.type] || 0) + 1;
      if (r.issues.length) g.issues++;
      if (r.type === 'card') {
        g.cards++;
        if (r.image) g.image++;
        if (r.narration) g.narration++;
        if (r.fact) g.fact++;
        if (r.model) g.model++;
      }
      if (r.updatedAt > g.latest) g.latest = r.updatedAt;
    });
    return Object.keys(groups).map(function (k) { return groups[k]; }).sort(function (a, b) {
      return cmp(a.hubTitle.toLowerCase(), b.hubTitle.toLowerCase()) || b.total - a.total;
    });
  }

  function counts(rows, key) {
    var out = {};
    rows.forEach(function (r) {
      var values = key === 'issues' ? r.issues : [r[key]];
      values.forEach(function (v) { if (v) out[v] = (out[v] || 0) + 1; });
    });
    return out;
  }

  // Flags name content by the kind the app reports (how-it-works pages report as cutaways).
  var FLAG_KINDS = {card: 'card', story: 'story', quiz: 'quiz', lesson: 'lesson', book: 'book', scale: 'scale',
    cutaway: 'cutaway', mechanism: 'cutaway'};
  function flagKind(type) { return FLAG_KINDS[type] || ''; }

  // Attaches open flags to their rows (adding the 'flagged' issue) and returns the flags whose
  // content is not in the release, such as removed items.
  function attachFlags(rows, flags) {
    var byKey = {};
    rows.forEach(function (r) {
      r.flags = [];
      var i = r.issues.indexOf('flagged');
      if (i >= 0) r.issues.splice(i, 1);
      if (flagKind(r.type)) byKey[flagKind(r.type) + '\u0000' + r.id] = r;
    });
    var orphans = [];
    (flags || []).forEach(function (f) {
      var r = byKey[f.kind + '\u0000' + f.target];
      if (!r) { orphans.push(f); return; }
      if (!r.flags.length) r.issues.unshift('flagged');
      r.flags.push(f);
    });
    return orphans;
  }

  // The report body /api/atlas-flags accepts for a row (see worker/flags.mjs validateFlag).
  function flagReport(r, reason, note, clientId) {
    var path = function (url) { return url && url.charAt(0) === '/' ? url.slice(1) : ''; };
    var route = r.section && /^[A-Za-z0-9_/.:-]+$/.test(r.section) && r.section.indexOf('feature-') !== 0 ? '#' + r.section : '';
    return {kind: flagKind(r.type), target: r.id, position: '', clientId: clientId, reason: reason, note: (note || '').slice(0, 300),
      title: String(r.title || '').slice(0, 160), text: String(r.text || '').slice(0, 1200), alt: String(r.alt || '').slice(0, 240),
      image: path(r.image), audio: path(r.narration), route: route};
  }

  // Roadmap items (GET /api/atlas-content/roadmap) as rows, in claim order, with a check against the
  // live content: a card tranche's section and a story's ID are live once delivered.
  function roadmap(plan, rows, now) {
    now = now || Date.now();
    var sections = {}, stories = {}, items = {};
    (rows || []).forEach(function (r) {
      if (r.type === 'card') sections[r.section] = (sections[r.section] || 0) + 1;
      if (r.type === 'story') stories[r.id] = r;
      items[r.type + ':' + r.id] = r;
    });
    var position = {};
    return ((plan && plan.items) || []).map(function (t) {
      if (t.status !== 'finished') position[t.kind] = (position[t.kind] || 0) + 1;
      var claimed = t.status === 'planned' && t.lease && t.lease.expiresAt > now;
      var status = t.status === 'finished' ? 'finished' : claimed ? 'claimed' : t.status === 'planned' ? 'planned' : String(t.status || '');
      var fix = t.fixes && t.fixes.target;
      var liveCount = 0, target = '';
      if (fix) {
        target = (t.fixes.kind || '') + ':' + fix;
        liveCount = items[target] ? 1 : 0;
      } else if (t.kind === 'tranche' && t.sectionId) {
        target = 'section:' + t.sectionId;
        liveCount = sections[t.sectionId] || 0;
      } else if (t.kind === 'story') {
        target = 'story:' + t.id;
        liveCount = stories[t.id] ? 1 : 0;
      }
      var topics = Array.isArray(t.topics) ? t.topics.length : 0;
      var live = !target ? '' : liveCount ? (t.kind === 'tranche' && !fix ? liveCount + ' cards' : 'live') : 'not live';
      var check = '';
      if (target && status === 'finished' && !liveCount && !fix) check = 'finished but not live';
      if (target && status !== 'finished' && liveCount && !fix && t.kind === 'story') check = 'already live';
      return {
        kind: t.kind, id: t.id, title: t.title || t.id, status: status, position: status === 'finished' ? 0 : position[t.kind],
        category: t.category || t.series || t.parent || '', section: t.sectionId || '', priority: t.priority || '',
        pitch: t.pitch || '', note: t.note || '', topics: topics, live: live, liveCount: liveCount, target: target, check: check,
        holder: claimed ? t.lease.holder : '', expiresAt: claimed ? new Date(t.lease.expiresAt).toISOString() : '',
        lastRelease: t.lastRelease || null, releaseId: t.releaseId || '', available: status === 'planned', raw: t
      };
    });
  }

  // Reader statistics from /api/atlas-views. `data` holds `views` (one row per day, browser and
  // screen, with a count per UTC hour), `sessions` and `names` (favorites: browser ID to name).
  // Times are shown in the viewer's zone: `offset` is Date#getTimezoneOffset (minutes west of UTC).
  // `who` is '' (everyone), 'favorites', 'others' or a favorite's name.
  function viewStats(data, opts) {
    opts = opts || {};
    var names = data.names || {}, offset = opts.offset || 0;
    var pass = function (r) {
      if (opts.device && r.device !== opts.device) return false;
      if (opts.display && r.display !== opts.display) return false;
      var name = names[r.clientId];
      if (opts.who === 'favorites') return !!name;
      if (opts.who === 'others') return !name;
      return !opts.who || name === opts.who;
    };
    var local = function (ms) { return new Date(ms - offset * 60000); };
    var out = {views: 0, visitors: 0, sessions: 0, seconds: 0, avgSeconds: 0, medianSeconds: 0, longestSeconds: 0,
      byDay: {}, byHour: [], byDevice: {}, byDisplay: {}, byScreen: {}, byFavorite: {}, clients: {}, recent: {}};
    for (var h = 0; h < 24; h++) out.byHour.push({views: 0, sessions: 0, seconds: 0});
    var visitors = {};
    var group = function (map, key) { return map[key] || (map[key] = {views: 0, visitors: {}, sessions: 0, seconds: 0}); };
    var client = function (r) {
      var c = out.clients[r.clientId] || (out.clients[r.clientId] = {clientId: r.clientId, name: names[r.clientId] || '', device: r.device,
        display: r.display, views: 0, sessions: 0, seconds: 0, lastDay: ''});
      if (r.day > c.lastDay) { c.lastDay = r.day; c.device = r.device; c.display = r.display; }
      return c;
    };
    var dayOf = function (d) { return d.getUTCFullYear() + '-' + ('0' + (d.getUTCMonth() + 1)).slice(-2) + '-' + ('0' + d.getUTCDate()).slice(-2); };
    (data.views || []).filter(pass).forEach(function (r) {
      out.views += r.views; visitors[r.clientId] = 1;
      var c = client(r); c.views += r.views;
      Object.keys(r.hours || {}).forEach(function (hour) {
        var n = r.hours[hour], when = local(Date.parse(r.day + 'T' + hour + ':00:00Z'));
        out.byHour[when.getUTCHours()].views += n;
        var day = dayOf(when), d = group(out.byDay, day);
        d.views += n; d.visitors[r.clientId] = 1;
        var key = day + ' ' + ('0' + when.getUTCHours()).slice(-2) + ':00';
        (out.recent[key] || (out.recent[key] = {views: 0, sessions: 0, seconds: 0})).views += n;
      });
      [['byDevice', r.device], ['byDisplay', r.display], ['byScreen', r.screen], ['byFavorite', names[r.clientId] || '(others)']].forEach(function (g) {
        var e = group(out[g[0]], g[1]); e.views += r.views; e.visitors[r.clientId] = 1;
      });
    });
    var lengths = [];
    (data.sessions || []).filter(pass).forEach(function (r) {
      out.sessions++; out.seconds += r.seconds; lengths.push(r.seconds);
      out.longestSeconds = Math.max(out.longestSeconds, r.seconds); visitors[r.clientId] = 1;
      var c = client(r); c.sessions++; c.seconds += r.seconds;
      var when = local(Date.parse(r.startedAt)), day = dayOf(when);
      out.byHour[when.getUTCHours()].sessions++; out.byHour[when.getUTCHours()].seconds += r.seconds;
      var d = group(out.byDay, day); d.sessions++; d.seconds += r.seconds; d.visitors[r.clientId] = 1;
      var key = day + ' ' + ('0' + when.getUTCHours()).slice(-2) + ':00';
      var rec = out.recent[key] || (out.recent[key] = {views: 0, sessions: 0, seconds: 0}); rec.sessions++; rec.seconds += r.seconds;
      [['byDevice', r.device], ['byDisplay', r.display], ['byFavorite', names[r.clientId] || '(others)']].forEach(function (g) {
        var e = group(out[g[0]], g[1]); e.sessions++; e.seconds += r.seconds; e.visitors[r.clientId] = 1;
      });
    });
    lengths.sort(function (a, b) { return a - b; });
    out.medianSeconds = lengths.length ? lengths[Math.floor(lengths.length / 2)] : 0;
    out.avgSeconds = lengths.length ? Math.round(out.seconds / lengths.length) : 0;
    out.visitors = Object.keys(visitors).length;
    ['byDay', 'byDevice', 'byDisplay', 'byScreen', 'byFavorite'].forEach(function (g) {
      Object.keys(out[g]).forEach(function (k) { out[g][k].visitors = Object.keys(out[g][k].visitors).length; });
    });
    out.clients = Object.keys(out.clients).map(function (k) { return out.clients[k]; }).sort(function (a, b) { return b.lastDay.localeCompare(a.lastDay) || b.views - a.views; });
    return out;
  }

  // 3725 seconds -> "1h 2m"; under a minute -> "45s".
  function duration(seconds) {
    seconds = Math.round(seconds || 0);
    if (seconds < 60) return seconds + 's';
    var m = Math.floor(seconds / 60);
    return m < 60 ? m + 'm' + (seconds % 60 && m < 10 ? ' ' + (seconds % 60) + 's' : '') : Math.floor(m / 60) + 'h ' + (m % 60) + 'm';
  }

  root.CmsCore = {roadmap: roadmap, TYPES: TYPES, build: build, filter: filter, sort: sort, coverage: coverage, counts: counts, words: words,
    flagKind: flagKind, attachFlags: attachFlags, flagReport: flagReport, viewStats: viewStats, duration: duration};
})(typeof window !== 'undefined' ? window : globalThis);
