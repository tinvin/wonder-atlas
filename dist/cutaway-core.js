/* Interactive cutaways: the code shared by the viewer (cutaways.js), scripts/cutaways.test.mjs and
   the narration build. The pilots themselves (text, sources and artwork) are private R2 data in
   cutaway-data.js and how-it-works-data.js, which add them with CutawayCore.add and draw with
   CutawayCore.draw. Plain ES2017 for Safari 15. Artwork is flat SVG (no ids, gradients or external
   files), so it scales to any screen, works offline from the app shell and never collides when
   one drawing appears twice on a page.

   Pilot shape:
     id, title, kicker, intro (narrated), alt (text description of the whole picture),
     viewBox [w, h], layers [{id, label, on}], art(layerGroup) → SVG body markup,
     hotspots [{id, label, x, y, tx?, ty?, layer?, detail, zoom?, photo?}] where x and y place the dot as 0–1
       fractions of the picture's width and height, tx and ty (optional) are the part a leader
       line points to when the part is too small for a dot, and layer (optional) names a layer
       that must be showing ('outside' means the inside layer must be off), zoom (optional, 1.5–6,
       default 3) is how far the close-up magnifies the part when it is tapped, and photo (optional)
       is a real picture of the part {src, alt, credit, url?}: src a release path (media/….webp) or an
       https address, credit the photographer and licence, url the file's page,
     sources [{title, url}] for the facts, review {status, by?, at?},
     provenance {author, createdAt}.
   A layer value 'without-<id>' (for artwork groups and hotspots) shows only while layer <id> is off.

   How-it-works pilots (how-it-works-data.js adds them with CutawayCore.add) also have:
     kind 'mechanism'; every hotspot is a component whose artwork is wrapped in part(id, body);
     shift [dx, dy] (optional, picture units) moves that component in the pulled-apart view, and
       ex, ey (optional, 0–1) place its dot there instead of moving it by the shift;
     steps [{id, title, text, parts: [hotspot ids], layers?: {layerId: boolean}}], the numbered
*/
(function (root) {
  'use strict';

  var STROKE = '#1b2433';

  // Draws a group that the viewer shows or hides with a layer toggle.
  function layer(id, body) {
    return '<g data-cutaway-layer="' + id + '">' + body + '</g>';
  }
  // Builds one element. Attributes in extra (' name="value" ...') replace the defaults, so a
  // shape can set its own stroke without writing a duplicate attribute.
  function shape(tag, base, extra) {
    var attrs = {}, order = [], m, re = /([a-z-]+)="([^"]*)"/g;
    function set(k, v) { if (!(k in attrs)) order.push(k); attrs[k] = v; }
    Object.keys(base).forEach(function (k) { set(k, String(base[k])); });
    while ((m = re.exec(extra || ''))) set(m[1], m[2]);
    return '<' + tag + order.map(function (k) { return ' ' + k + '="' + attrs[k] + '"'; }).join('') + '/>';
  }
  function outlined(o) { o.stroke = STROKE; o['stroke-width'] = 4; return o; }
  function poly(points, fill, extra) {
    return shape('polygon', outlined({ points: points, fill: fill, 'stroke-linejoin': 'round' }), extra);
  }
  function rect(x, y, w, h, fill, extra) {
    return shape('rect', outlined({ x: x, y: y, width: w, height: h, fill: fill }), extra);
  }
  function circle(cx, cy, r, fill, extra) {
    return shape('circle', outlined({ cx: cx, cy: cy, r: r, fill: fill }), extra);
  }
  function ellipse(cx, cy, rx, ry, fill, extra) {
    return shape('ellipse', outlined({ cx: cx, cy: cy, rx: rx, ry: ry, fill: fill }), extra);
  }
  function path(d, fill, extra) {
    return shape('path', outlined({ d: d, fill: fill, 'stroke-linejoin': 'round', 'stroke-linecap': 'round' }), extra);
  }
  function line(x1, y1, x2, y2, color, width) {
    return shape('line', { x1: x1, y1: y1, x2: x2, y2: y2, stroke: color || STROKE, 'stroke-width': width || 4, 'stroke-linecap': 'round' });
  }
  function repeat(n, fn) {
    var out = '';
    for (var i = 0; i < n; i++) out += fn(i);
    return out;
  }
  // Wraps one component of a how-it-works picture, so it can light up and move apart.
  function part(id, body) {
    return '<g data-cutaway-part="' + id + '">' + body + '</g>';
  }


  var pilots = [];

  function svg(pilot, extraClass) {
    var vb = pilot.viewBox;
    return '<svg class="cutaway-art' + (extraClass ? ' ' + extraClass : '') + '" viewBox="0 0 ' + vb[0] + ' ' + vb[1] +
      '" preserveAspectRatio="xMidYMid meet" xmlns="http://www.w3.org/2000/svg" aria-hidden="true" focusable="false">' +
      pilot.art() + '</svg>';
  }

  function find(id) {
    for (var i = 0; i < pilots.length; i++) if (pilots[i].id === id) return pilots[i];
    return null;
  }

  // Narration clip id and the words it speaks; shared by the browser and the narration build.
  function introClip(pilot) { return 'cutaway-' + pilot.id; }
  function hotspotClip(pilot, spot) { return 'cutaway-' + pilot.id + '-' + spot.id; }
  function stepClip(pilot, step) { return 'cutaway-' + pilot.id + '-step-' + step.id; }
  // The Find it! game asks for each part by name.
  function findClip(pilot, spot) { return 'cutaway-' + pilot.id + '-find-' + spot.id; }
  function findSpeech(spot) { return 'Can you find the ' + spot.label.replace(/[.!?]+$/, '') + '?'; }
  function stepSpeech(pilot, i) {
    var st = pilot.steps[i];
    return 'Step ' + (i + 1) + '. ' + st.title + '. ' + st.text;
  }
  // The recorded file for a clip from atlasSupplementalNarration ({clipId: file}), or null.
  function clipFile(clip, files) {
    var file = files && Object.prototype.hasOwnProperty.call(files, clip) ? files[clip] : null;
    return typeof file === 'string' && /^[a-z0-9][a-z0-9._-]*\.mp3$/.test(file) ? 'audio/' + file : null;
  }
  // Whether a failed play() should fall back to the device voice: yes when the file would not load,
  // no when the clip was replaced (AbortError) or the browser wants a tap first (NotAllowedError).
  function speakInstead(error) {
    var name = error && error.name;
    return name !== 'AbortError' && name !== 'NotAllowedError';
  }
  function narration() {
    var clips = {};
    pilots.forEach(function (p) {
      clips[introClip(p)] = p.title + '. ' + p.intro;
      p.hotspots.forEach(function (h) {
        clips[hotspotClip(p, h)] = h.label + '. ' + h.detail;
        clips[findClip(p, h)] = findSpeech(h);
      });
      (p.steps || []).forEach(function (st, i) { clips[stepClip(p, st)] = stepSpeech(p, i); });
    });
    return clips;
  }

  var photoSource = /^(?:media\/[a-z0-9][a-z0-9\/_.-]*\.(?:webp|jpe?g|png|avif)|https:\/\/\S+)$/;

  // Returns a list of problems; empty when every pilot is well formed.
  function validate() {
    var errors = [];
    var ids = {};
    var slug = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
    pilots.forEach(function (p) {
      var where = 'cutaway ' + p.id;
      if (!slug.test(p.id)) errors.push(where + ': bad id');
      if (ids[p.id]) errors.push(where + ': duplicate id');
      ids[p.id] = true;
      ['title', 'intro', 'alt', 'kicker'].forEach(function (k) { if (!p[k] || typeof p[k] !== 'string') errors.push(where + ': missing ' + k); });
      if (!Array.isArray(p.viewBox) || p.viewBox.length !== 2 || !(p.viewBox[0] > 0) || !(p.viewBox[1] > 0)) errors.push(where + ': bad viewBox');
      var layers = {};
      (p.layers || []).forEach(function (l) {
        if (!slug.test(l.id) || layers[l.id]) errors.push(where + ': bad or duplicate layer ' + l.id);
        layers[l.id] = true;
      });
      var art = p.art();
      Object.keys(layers).forEach(function (id) {
        if (art.indexOf('data-cutaway-layer="' + id + '"') < 0 && art.indexOf('data-cutaway-layer="without-' + id + '"') < 0) errors.push(where + ': layer ' + id + ' has no artwork');
      });
      (art.match(/data-cutaway-layer="[^"]*"/g) || []).forEach(function (m) {
        var id = m.slice(20, -1);
        if (id !== 'outside' && !layers[layerBase(id)]) errors.push(where + ': artwork uses unknown layer ' + id);
      });
      if (/\sid="/.test(art)) errors.push(where + ': artwork must not use element ids');
      var spots = {};
      if (!p.hotspots || p.hotspots.length < 6) errors.push(where + ': needs at least six hotspots');
      (p.hotspots || []).forEach(function (h) {
        var at = where + ' hotspot ' + h.id;
        if (!slug.test(h.id) || spots[h.id]) errors.push(at + ': bad or duplicate id');
        spots[h.id] = true;
        if (!h.label || !h.detail) errors.push(at + ': needs a label and detail');
        if (!(h.x >= 0.03 && h.x <= 0.97 && h.y >= 0.03 && h.y <= 0.97)) errors.push(at + ': coordinates must be within 0.03–0.97');
        if ((h.tx !== undefined || h.ty !== undefined) && !(h.tx >= 0 && h.tx <= 1 && h.ty >= 0 && h.ty <= 1)) errors.push(at + ': leader target must be within 0–1');
        if (h.layer && !layers[layerBase(h.layer)] && h.layer !== 'outside') errors.push(at + ': unknown layer ' + h.layer);
        if (h.layer === 'outside' && !(p.layers || []).some(function (l) { return l.id === 'inside'; })) errors.push(at + ': outside needs an inside layer');
        if (/^(?:step|find)-/.test(h.id)) errors.push(at + ': ids starting with step- or find- are kept for steps and the Find it! game');
        if (h.zoom !== undefined && !(h.zoom >= 1.5 && h.zoom <= 6)) errors.push(at + ': zoom must be within 1.5–6');
        if (h.photo !== undefined) {
          var ph = h.photo || {};
          if (!photoSource.test(String(ph.src)) || /\.\.|["<>\s]/.test(String(ph.src))) errors.push(at + ': photo needs a media/ or https src');
          if (!ph.alt || !ph.credit) errors.push(at + ': photo needs alt and credit');
          if (ph.url !== undefined && !/^https:\/\/[^\s"<>]+$/.test(String(ph.url))) errors.push(at + ': bad photo url');
        }
        if (p.kind === 'mechanism') {
          if (art.indexOf('data-cutaway-part="' + h.id + '"') < 0) errors.push(at + ': component has no artwork part');
          if (h.shift !== undefined && !(Array.isArray(h.shift) && h.shift.length === 2 && isFinite(h.shift[0]) && isFinite(h.shift[1]))) errors.push(at + ': bad shift');
          var apart = spotAt(p, h, true);
          if (!(apart.x >= 0.03 && apart.x <= 0.97 && apart.y >= 0.03 && apart.y <= 0.97)) errors.push(at + ': pulled-apart dot must be within 0.03–0.97');
          if (apart.tx !== undefined && !(apart.tx >= 0 && apart.tx <= 1 && apart.ty >= 0 && apart.ty <= 1)) errors.push(at + ': pulled-apart leader target must be within 0–1');
        } else if (h.shift !== undefined || h.ex !== undefined) errors.push(at + ': only how-it-works pictures pull apart');
      });
      if (p.kind !== undefined && p.kind !== 'mechanism') errors.push(where + ': unknown kind');
      if (p.kind === 'mechanism') {
        if (!p.steps || p.steps.length < 3) errors.push(where + ': needs at least three steps');
        var stepIds = {};
        (p.steps || []).forEach(function (st, i) {
          var at = where + ' step ' + (i + 1);
          if (!slug.test(st.id) || stepIds[st.id]) errors.push(at + ': bad or duplicate id');
          stepIds[st.id] = true;
          if (!st.title || !st.text) errors.push(at + ': needs a title and text');
          if (!st.parts || !st.parts.length) errors.push(at + ': needs parts to light up');
          (st.parts || []).forEach(function (id) { if (!spots[id]) errors.push(at + ': unknown part ' + id); });
          Object.keys(st.layers || {}).forEach(function (id) { if (!layers[id]) errors.push(at + ': unknown layer ' + id); });
          var state = stepLayers(p, i, initialLayers(p));
          (st.parts || []).forEach(function (id) {
            var h = p.hotspots.filter(function (s) { return s.id === id; })[0];
            if (h && !visible(h, state)) errors.push(at + ': part ' + id + ' is hidden during the step');
          });
        });
      } else if (p.steps) errors.push(where + ': only how-it-works pictures have steps');
      if (!p.sources || !p.sources.length) errors.push(where + ': needs sources');
      (p.sources || []).forEach(function (s) { if (!/^https:\/\//.test(s.url) || !s.title) errors.push(where + ': bad source'); });
      if (!p.review || ['pending', 'approved', 'changes-requested'].indexOf(p.review.status) < 0) errors.push(where + ': bad review status');
      else if (p.review.status !== 'pending' && (!p.review.by || isNaN(Date.parse(p.review.at)))) errors.push(where + ': a review needs by and at');
      if (!p.provenance || !p.provenance.author || isNaN(Date.parse(p.provenance.createdAt))) errors.push(where + ': needs provenance');
    });
    return errors;
  }

  // Whether a hotspot is showing for the given layer state ({layerId: boolean}).
  // "outside" is the reverse of the inside layer: parts you see only with the picture closed.
  function visible(spot, state) {
    if (!spot.layer) return true;
    return layerOn(spot.layer, state);
  }
  // Whether an artwork group or hotspot tagged with layer value id is showing.
  function layerOn(id, state) {
    if (id === 'outside') return !state.inside;
    if (id.indexOf('without-') === 0) return !state[id.slice(8)];
    return Boolean(state[id]);
  }
  function layerBase(id) { return id.indexOf('without-') === 0 ? id.slice(8) : id; }

  // Where a hotspot's dot (x, y) and leader target (tx, ty) sit, as 0–1 fractions of the picture,
  // with the picture put together or pulled apart.
  function spotAt(pilot, spot, apart) {
    var dx = apart && spot.shift ? spot.shift[0] / pilot.viewBox[0] : 0;
    var dy = apart && spot.shift ? spot.shift[1] / pilot.viewBox[1] : 0;
    var at = apart && spot.ex !== undefined ? { x: spot.ex, y: spot.ey } : { x: spot.x + dx, y: spot.y + dy };
    if (spot.tx !== undefined) { at.tx = spot.tx + dx; at.ty = spot.ty + dy; }
    return at;
  }
  // The close-up of a part: the window of the picture (picture units) it shows, kept inside the
  // picture, and the point it centres on. zoom is how many times bigger than the whole picture.
  function closeUp(pilot, spot, apart) {
    var vb = pilot.viewBox, at = spotAt(pilot, spot, apart);
    var zoom = spot.zoom || 3;
    var w = vb[0] / zoom, h = vb[1] / zoom;
    var cx = (at.tx !== undefined ? at.tx : at.x) * vb[0], cy = (at.ty !== undefined ? at.ty : at.y) * vb[1];
    var x = Math.min(Math.max(cx - w / 2, 0), vb[0] - w), y = Math.min(Math.max(cy - h / 2, 0), vb[1] - h);
    return { x: x, y: y, w: w, h: h, cx: cx, cy: cy, r: Math.min(w, h) * 0.42 };
  }
  // A Find it! round: the parts to ask for, in a shuffled order. random() is Math.random by default.
  function findOrder(indexes, random) {
    var out = indexes.slice(), rnd = random || Math.random;
    for (var i = out.length - 1; i > 0; i--) {
      var j = Math.floor(rnd() * (i + 1)), t = out[i];
      out[i] = out[j]; out[j] = t;
    }
    return out;
  }
  function canPullApart(pilot) {
    return pilot.kind === 'mechanism' && pilot.hotspots.some(function (h) { return Boolean(h.shift); });
  }
  // The layer state while step i is showing: the current state with the step's own switches applied.
  function stepLayers(pilot, i, state) {
    var out = {};
    Object.keys(state).forEach(function (k) { out[k] = state[k]; });
    var st = pilot.steps && pilot.steps[i];
    if (st && st.layers) Object.keys(st.layers).forEach(function (k) { out[k] = Boolean(st.layers[k]); });
    return out;
  }
  // The component ids lit during step i, as {id: true}.
  function stepParts(pilot, i) {
    var lit = {};
    ((pilot.steps && pilot.steps[i] && pilot.steps[i].parts) || []).forEach(function (id) { lit[id] = true; });
    return lit;
  }
  // Adds more pilots (the how-it-works mechanisms) after this file has loaded.
  function add(more) {
    more.forEach(function (p) { if (!find(p.id)) pilots.push(p); });
  }

  function initialLayers(pilot) {
    var state = {};
    (pilot.layers || []).forEach(function (l) { state[l.id] = l.on !== false; });
    return state;
  }

  root.CutawayCore = {
    pilots: pilots,
    find: find,
    svg: svg,
    narration: narration,
    clipFile: clipFile,
    speakInstead: speakInstead,
    reviewed: function (pilot) { return Boolean(pilot.review && pilot.review.status === 'approved'); },
    introClip: introClip,
    hotspotClip: hotspotClip,
    stepClip: stepClip,
    findClip: findClip,
    findSpeech: findSpeech,
    closeUp: closeUp,
    findOrder: findOrder,
    stepSpeech: stepSpeech,
    validate: validate,
    visible: visible,
    layerOn: layerOn,
    initialLayers: initialLayers,
    spotAt: spotAt,
    canPullApart: canPullApart,
    stepLayers: stepLayers,
    stepParts: stepParts,
    isMechanism: function (pilot) { return pilot.kind === 'mechanism'; },
    add: add,
    // Drawing helpers for the pictures in other files (how-it-works-data.js).
    draw: { layer: layer, part: part, shape: shape, poly: poly, rect: rect, circle: circle, ellipse: ellipse, path: path, line: line, repeat: repeat, STROKE: STROKE }
  };
})(typeof window !== 'undefined' ? window : globalThis);
