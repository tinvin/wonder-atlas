/* Scale explorer pictures: shaded SVG drawings, one per checkpoint id, used by scale.js in place of the
   data's emoji icon. Original artwork drawn in code (no third-party media). Plain ES2017 for Safari 15.
   ScaleArt.svg(checkpoint) returns an <svg> string, or the checkpoint's emoji in a span when there is no
   drawing for its id. Each drawing is 100 × 100 units with the thing resting on the bottom edge where it
   stands on the ground. Every call gets its own gradient ids, so copies on one page never share them. */
(function (root) {
  'use strict';

  var serial = 0;
  function f(n) { return String(Math.round(n * 10) / 10); }
  // A small seeded random source, so star fields and galaxies look the same on every visit.
  function rng(seed) {
    var s = seed >>> 0;
    return function () { s = (s * 1664525 + 1013904223) % 4294967296; return s / 4294967296; };
  }
  function stops(list) {
    return list.map(function (s) {
      return '<stop offset="' + s[0] + '" stop-color="' + s[1] + '"' + (s[2] != null ? ' stop-opacity="' + s[2] + '"' : '') + '/>';
    }).join('');
  }
  function rad(id, cx, cy, r, list, fx, fy) {
    return '<radialGradient id="' + id + '" cx="' + cx + '" cy="' + cy + '" r="' + r + '"' +
      (fx != null ? ' fx="' + fx + '" fy="' + fy + '"' : '') + '>' + stops(list) + '</radialGradient>';
  }
  function lin(id, x1, y1, x2, y2, list) {
    return '<linearGradient id="' + id + '" x1="' + x1 + '" y1="' + y1 + '" x2="' + x2 + '" y2="' + y2 + '">' + stops(list) + '</linearGradient>';
  }
  // A ball lit from the upper left.
  function ballGrad(id, light, base, dark) { return rad(id, 0.5, 0.5, 0.55, [[0, light], [0.55, base], [1, dark]], 0.34, 0.3); }
  function circle(cx, cy, r, fill, extra) {
    return '<circle cx="' + f(cx) + '" cy="' + f(cy) + '" r="' + f(r) + '" fill="' + fill + '"' + (extra || '') + '/>';
  }
  function ellipse(cx, cy, rx, ry, fill, extra) {
    return '<ellipse cx="' + f(cx) + '" cy="' + f(cy) + '" rx="' + f(rx) + '" ry="' + f(ry) + '" fill="' + fill + '"' + (extra || '') + '/>';
  }
  function path(d, fill, extra) { return '<path d="' + d + '" fill="' + fill + '"' + (extra || '') + '/>'; }
  function line(x1, y1, x2, y2, stroke, w, extra) {
    return '<line x1="' + f(x1) + '" y1="' + f(y1) + '" x2="' + f(x2) + '" y2="' + f(y2) + '" stroke="' + stroke + '" stroke-width="' + w + '" stroke-linecap="round"' + (extra || '') + '/>';
  }
  function shadow(cx, cy, rx) { return ellipse(cx, cy, rx, rx * 0.12, '#000', ' opacity=".35"'); }
  // A wavy line between two points (gluons, flagella).
  function wave(x1, y1, x2, y2, waves, amp) {
    var dx = x2 - x1, dy = y2 - y1, len = Math.sqrt(dx * dx + dy * dy) || 1, nx = -dy / len, ny = dx / len, d = '', n = waves * 12;
    for (var i = 0; i <= n; i++) {
      var t = i / n, o = Math.sin(t * waves * Math.PI * 2) * amp;
      d += (i ? ' L' : 'M') + f(x1 + dx * t + nx * o) + ' ' + f(y1 + dy * t + ny * o);
    }
    return d;
  }
  function stars(rand, count, minR, maxR, area) {
    var out = '';
    for (var i = 0; i < count; i++) {
      var x = rand() * 100, y = rand() * 100;
      if (area && !area(x, y)) continue;
      var r = minR + Math.pow(rand(), 3) * (maxR - minR);
      out += circle(x, y, r, rand() < 0.2 ? '#ffe7c2' : rand() < 0.3 ? '#bcd7ff' : '#fff', ' opacity="' + f(0.4 + rand() * 0.6) + '"');
    }
    return out;
  }
  // A spiral galaxy seen face on, centred on 50,50, for the Milky Way pictures.
  function spiral(u, seed, arms, warm) {
    var rand = rng(seed), out = '', i, a;
    out += circle(50, 50, 47, 'url(#' + u + 'disk)');
    for (a = 0; a < arms; a++) {
      var start = a / arms * Math.PI * 2;
      for (i = 0; i < 170; i++) {
        var t = rand(), ang = start + t * 4.2, r = 5 + t * 40, spread = 1.5 + t * 6;
        var x = 50 + Math.cos(ang) * r + (rand() - 0.5) * spread, y = 50 + Math.sin(ang) * r + (rand() - 0.5) * spread;
        var hot = rand();
        out += circle(x, y, 0.25 + rand() * (hot > 0.93 ? 1.1 : 0.6),
          hot > 0.93 ? '#ff9fc8' : hot > 0.6 ? (warm ? '#ffe4b8' : '#d8e8ff') : '#9cc3ff', ' opacity="' + f(0.35 + rand() * 0.65) + '"');
      }
      // Dark dust along the inside of each arm.
      var d = '';
      for (i = 0; i <= 30; i++) {
        var tt = i / 30, aa = start + tt * 4.2 - 0.18, rr = 5 + tt * 40;
        d += (i ? ' L' : 'M') + f(50 + Math.cos(aa) * rr) + ' ' + f(50 + Math.sin(aa) * rr);
      }
      out += path(d, 'none', ' stroke="#1a1020" stroke-width="1.6" opacity=".45" stroke-linecap="round"');
    }
    out += circle(50, 50, 14, 'url(#' + u + 'bulge)');
    return out;
  }
  function galaxyDefs(u, warm) {
    return rad(u + 'disk', 0.5, 0.5, 0.5, [[0, warm ? '#ffe2a8' : '#dbe7ff', 0.55], [0.35, warm ? '#c79a6a' : '#6d86c9', 0.3], [1, '#1a2040', 0]]) +
      rad(u + 'bulge', 0.5, 0.5, 0.5, [[0, '#fffbea'], [0.35, '#ffe3a3', 0.9], [1, '#ffb45c', 0]]);
  }

  var draw = {
    proton: function (u) {
      var q = [[50, 30, '#e53935', '#ffb3ae', '#7f0000'], [30, 65, '#43a047', '#b9f6ca', '#1b5e20'], [70, 65, '#1e88e5', '#bbdefb', '#0d3c75']], out = '';
      var defs = rad(u + 'g', 0.5, 0.5, 0.5, [[0, '#fff1c9', 0.95], [0.45, '#ff9e50', 0.65], [0.8, '#d0326a', 0.25], [1, '#7b1fa2', 0]]);
      q.forEach(function (p, i) { defs += ballGrad(u + 'q' + i, p[3], p[2], p[4]); });
      out += circle(50, 54, 46, 'url(#' + u + 'g)');
      for (var i = 0; i < 3; i++) {
        var a = q[i], b = q[(i + 1) % 3];
        out += path(wave(a[0], a[1], b[0], b[1], 5, 2.6), 'none', ' stroke="#fff6d8" stroke-width="1.6" opacity=".85"');
      }
      q.forEach(function (p, i) { out += circle(p[0], p[1], 10, 'url(#' + u + 'q' + i + ')'); });
      return [defs, out];
    },
    'gold-nucleus': function (u) {
      var defs = ballGrad(u + 'p', '#ffc2b8', '#d84a3a', '#6e140c') + ballGrad(u + 'n', '#eef4fb', '#8fa6bf', '#2f4358') +
        rad(u + 'g', 0.5, 0.5, 0.5, [[0.6, '#ffcf70', 0.35], [1, '#ffcf70', 0]]);
      var rand = rng(79), balls = [], out = circle(50, 54, 46, 'url(#' + u + 'g)');
      for (var y = -4; y <= 4; y++) {
        for (var x = -4; x <= 4; x++) {
          var px = 50 + x * 9.4 + (y % 2 ? 4.7 : 0), py = 54 + y * 8.2, d = Math.sqrt((px - 50) * (px - 50) + (py - 54) * (py - 54));
          if (d < 37) balls.push([px + (rand() - 0.5) * 2, py + (rand() - 0.5) * 2, d, rand() < 0.4]);
        }
      }
      balls.sort(function (a, b) { return b[2] - a[2]; });
      balls.forEach(function (b) { out += circle(b[0], b[1], 7.2 - b[2] / 40, 'url(#' + u + (b[3] ? 'p' : 'n') + ')'); });
      return [defs, out];
    },
    'hydrogen-atom': function (u) {
      var defs = rad(u + 'c', 0.5, 0.5, 0.5, [[0, '#f2f9ff', 0.95], [0.22, '#8fd0ff', 0.7], [0.6, '#3b7bd1', 0.3], [1, '#1b3c80', 0]]) +
        rad(u + 'n', 0.5, 0.5, 0.5, [[0, '#fff'], [0.4, '#ff8a65'], [1, '#ff5722', 0]]);
      var rand = rng(11), out = circle(50, 52, 48, 'url(#' + u + 'c)');
      for (var i = 0; i < 160; i++) {
        var a = rand() * Math.PI * 2, r = Math.abs((rand() + rand() + rand()) / 3 - 0.5) * 2 * 44;
        out += circle(50 + Math.cos(a) * r, 52 + Math.sin(a) * r, 0.6, '#e3f2ff', ' opacity="' + f(0.25 + rand() * 0.6) + '"');
      }
      out += circle(50, 52, 4, 'url(#' + u + 'n)');
      return [defs, out];
    },
    water: function (u) {
      var defs = ballGrad(u + 'o', '#ff9e94', '#d32f2f', '#5d0b0b') + ballGrad(u + 'h', '#ffffff', '#e3e8ef', '#8b97a8');
      return [defs, shadow(50, 94, 34) + circle(50, 46, 25, 'url(#' + u + 'o)') +
        circle(26, 66, 15.5, 'url(#' + u + 'h)') + circle(74, 66, 15.5, 'url(#' + u + 'h)')];
    },
    dna: function (u) {
      var back = '', front = '', rungs = '', pairs = [['#ff7043', '#29b6f6'], ['#ffca28', '#66bb6a']];
      function x(t, off) { return 50 + Math.sin(t + off) * 22; }
      for (var y = 4; y < 96; y += 1) {
        var t1 = (y - 4) / 46 * Math.PI * 2, t2 = (y + 1 - 4) / 46 * Math.PI * 2;
        for (var s = 0; s < 2; s++) {
          var off = s ? Math.PI : 0, depth = Math.cos((t1 + t2) / 2 + off);
          var seg = line(x(t1, off), y, x(t2, off), y + 1, depth > 0 ? (s ? '#ffd7a0' : '#a7e3ff') : (s ? '#9a6b33' : '#2d6c99'), 5.5);
          if (depth > 0) front += seg; else back += seg;
        }
        if ((y - 4) % 4 === 2) {
          var p = pairs[((y - 4) / 4 | 0) % 2], xa = x(t1, 0), xb = x(t1, Math.PI), mid = (xa + xb) / 2;
          rungs += line(xa, y, mid, y, p[0], 2.6) + line(mid, y, xb, y, p[1], 2.6);
        }
      }
      return ['', back + rungs + front];
    },
    virus: function (u) {
      var defs = ballGrad(u + 'b', '#f8c6d8', '#b0517c', '#4a1230') + ballGrad(u + 'k', '#fff3c4', '#f2b134', '#8a5a00');
      var out = '', front = '', rand = rng(5);
      for (var i = 0; i < 30; i++) {
        var a = i / 30 * Math.PI * 2 + (rand() - 0.5) * 0.08, r1 = 30, r2 = 42 + rand() * 2;
        out += line(50 + Math.cos(a) * r1, 52 + Math.sin(a) * r1, 50 + Math.cos(a) * r2, 52 + Math.sin(a) * r2, '#c77d9b', 2.4) +
          circle(50 + Math.cos(a) * r2, 52 + Math.sin(a) * r2, 2.8, 'url(#' + u + 'k)');
      }
      for (var j = 0; j < 26; j++) {
        var b = rand() * Math.PI * 2, rr = Math.sqrt(rand()) * 26;
        front += circle(50 + Math.cos(b) * rr, 52 + Math.sin(b) * rr, 1.8, '#f6d36b', ' opacity="' + f(0.5 + (1 - rr / 26) * 0.5) + '"');
      }
      return [defs, out + circle(50, 52, 33, 'url(#' + u + 'b)') + front];
    },
    bacterium: function (u) {
      var defs = lin(u + 'b', 0, 0, 0, 1, [[0, '#d4f5a8'], [0.35, '#86c95a'], [1, '#2e6b2a']]);
      var out = '';
      [[18, 46, 2, 40], [18, 54, 6, 76], [82, 46, 98, 26], [82, 54, 96, 72], [50, 64, 44, 92]].forEach(function (w) {
        out += path(wave(w[0], w[1], w[2], w[3], 2.5, 2), 'none', ' stroke="#b9e3a6" stroke-width="1.3" opacity=".75"');
      });
      out += '<rect x="16" y="36" width="68" height="30" rx="15" fill="url(#' + u + 'b)" stroke="#1f4d1d" stroke-width="1"/>' +
        path('M30 52 C36 44 42 58 50 50 S62 44 68 52', 'none', ' stroke="#3d7d2f" stroke-width="3" opacity=".7" stroke-linecap="round"') +
        '<rect x="24" y="39" width="46" height="5" rx="2.5" fill="#fff" opacity=".35"/>';
      var rand = rng(3);
      for (var i = 0; i < 14; i++) out += circle(24 + rand() * 52, 46 + rand() * 14, 0.9, '#2c5e22', ' opacity=".6"');
      return [defs, '<g transform="rotate(-18 50 51)">' + out + '</g>'];
    },
    'red-blood-cell': function (u) {
      var defs = lin(u + 'r', 0, 0, 0.3, 1, [[0, '#ff6f61'], [0.55, '#c62828'], [1, '#6d0f0f']]) +
        lin(u + 'd', 0, 0, 0, 1, [[0, '#7a1212'], [1, '#e85a4f']]);
      return [defs, shadow(50, 90, 38) + ellipse(50, 56, 45, 30, 'url(#' + u + 'r)') + ellipse(50, 55, 26, 15, 'url(#' + u + 'd)', ' opacity=".9"') +
        path('M16 48 C24 34 44 28 62 30', 'none', ' stroke="#ffc1b8" stroke-width="3" opacity=".55" stroke-linecap="round"')];
    },
    hair: function (u) {
      var defs = lin(u + 'h', 0, 0, 0, 1, [[0, '#2a170c'], [0.25, '#9a6a45'], [0.45, '#6b4128'], [1, '#1c0f07']]), scales = '';
      for (var x = -70; x < 70; x += 8) scales += path('M' + x + ' -13 q 6 13 0 26', 'none', ' stroke="#1f1108" stroke-width="1" opacity=".55"');
      return [defs, '<g transform="translate(50 52) rotate(-38)"><rect x="-75" y="-13" width="150" height="26" rx="4" fill="url(#' + u + 'h)"/>' +
        scales + '<rect x="-75" y="-8" width="150" height="3" fill="#e8c29c" opacity=".35"/></g>'];
    },
    sand: function (u) {
      var defs = rad(u + 's', 0.5, 0.5, 0.6, [[0, '#fff3d0'], [0.5, '#dcb574'], [1, '#7c5527']], 0.35, 0.3);
      return [defs, shadow(52, 94, 38) +
        path('M14 74 C10 56 20 36 38 28 C52 22 70 24 82 36 C92 46 92 64 86 78 C80 90 62 95 44 93 C28 92 17 86 14 74 Z', 'url(#' + u + 's)') +
        path('M28 40 L46 30 L58 42 L40 54 Z', '#fff', ' opacity=".28"') + path('M60 34 L78 40 L72 54 L58 42 Z', '#fff', ' opacity=".18"') +
        path('M40 54 L58 42 L72 54 L60 72 L42 70 Z', '#fff', ' opacity=".08"') +
        circle(66, 76, 2.2, '#6b4520', ' opacity=".5"') + circle(30, 66, 1.6, '#6b4520', ' opacity=".5"') + circle(54, 82, 1.2, '#6b4520', ' opacity=".4"')];
    },
    ant: function (u) {
      var defs = ballGrad(u + 'a', '#9b6a4e', '#3a2418', '#120a06'), legs = '';
      [[52, 58, 40, 76, 30, 92], [58, 59, 58, 78, 50, 94], [63, 58, 74, 74, 82, 92]].forEach(function (l) {
        legs += path('M' + l[0] + ' ' + l[1] + ' L' + l[2] + ' ' + l[3] + ' L' + l[4] + ' ' + l[5], 'none', ' stroke="#24150d" stroke-width="2.2" stroke-linejoin="round" stroke-linecap="round"');
        legs += path('M' + (l[0] - 1) + ' ' + l[1] + ' L' + (l[2] + 4) + ' ' + (l[3] - 2) + ' L' + (l[4] + 8) + ' ' + (l[5] - 4), 'none', ' stroke="#3c2416" stroke-width="1.6" opacity=".7" stroke-linecap="round"');
      });
      return [defs, shadow(52, 94, 40) + legs +
        ellipse(26, 62, 19, 13.5, 'url(#' + u + 'a)', ' transform="rotate(-12 26 62)"') + circle(46, 60, 4, 'url(#' + u + 'a)') +
        ellipse(58, 56, 11, 6.5, 'url(#' + u + 'a)', ' transform="rotate(-18 58 56)"') + ellipse(77, 50, 10.5, 8.5, 'url(#' + u + 'a)') +
        circle(80, 47, 2.4, '#0b0603') + circle(80.6, 46.3, 0.8, '#fff', ' opacity=".7"') +
        path('M82 43 L88 30 L98 36', 'none', ' stroke="#24150d" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"') +
        path('M86 54 L92 56 L88 58', 'none', ' stroke="#24150d" stroke-width="1.6" stroke-linecap="round"')];
    },
    honeybee: function (u) {
      var defs = rad(u + 'g', 0.5, 0.5, 0.6, [[0, '#ffe082'], [0.6, '#f4a91e'], [1, '#9a5b00']], 0.35, 0.3) +
        ballGrad(u + 't', '#c79a5c', '#7a4c1e', '#2f1a08') + ballGrad(u + 'h', '#6a5040', '#2b1d14', '#0c0805') +
        lin(u + 'w', 0, 0, 1, 1, [[0, '#ffffff', 0.85], [1, '#bfe3ff', 0.35]]) + '<clipPath id="' + u + 'c"><ellipse cx="36" cy="60" rx="25" ry="17"/></clipPath>';
      var stripes = '';
      for (var i = 0; i < 3; i++) stripes += '<rect x="' + (18 + i * 11) + '" y="40" width="5.5" height="40" fill="#2a1a0e" transform="rotate(10 36 60)"/>';
      return [defs, shadow(50, 95, 36) +
        path('M54 64 L48 84 M62 64 L62 86 M70 62 L76 84', 'none', ' stroke="#2a1a0e" stroke-width="2" stroke-linecap="round"') +
        ellipse(36, 60, 25, 17, 'url(#' + u + 'g)') + '<g clip-path="url(#' + u + 'c)">' + stripes + '</g>' + path('M11 62 L5 64 L11 66 Z', '#2a1a0e') +
        circle(62, 54, 12.5, 'url(#' + u + 't)') + circle(80, 58, 9, 'url(#' + u + 'h)') + ellipse(83, 55, 3, 4.2, '#0c0805') + circle(82.4, 53.8, 1, '#fff', ' opacity=".6"') +
        path('M82 50 Q86 38 94 36', 'none', ' stroke="#2a1a0e" stroke-width="1.5" stroke-linecap="round"') +
        ellipse(48, 30, 22, 9, 'url(#' + u + 'w)', ' transform="rotate(-24 48 30)" stroke="#9cc6e8" stroke-width=".8"') +
        ellipse(54, 38, 14, 6, 'url(#' + u + 'w)', ' transform="rotate(-8 54 38)" stroke="#9cc6e8" stroke-width=".8"')];
    },
    'tennis-ball': function (u) {
      var defs = ballGrad(u + 't', '#f6ff9c', '#cde32a', '#5f740a') + '<clipPath id="' + u + 'c"><circle cx="50" cy="56" r="40"/></clipPath>', fuzz = '', rand = rng(8);
      for (var i = 0; i < 70; i++) {
        var a = rand() * Math.PI * 2, r = Math.sqrt(rand()) * 39;
        fuzz += circle(50 + Math.cos(a) * r, 56 + Math.sin(a) * r, 0.7, '#fffbd0', ' opacity=".35"');
      }
      return [defs, shadow(50, 96, 34) + circle(50, 56, 40, 'url(#' + u + 't)') + '<g clip-path="url(#' + u + 'c)">' + fuzz +
        path('M20 26 C44 42 44 72 20 90', 'none', ' stroke="#f7f7ee" stroke-width="4.5"') + path('M80 22 C56 40 56 72 80 88', 'none', ' stroke="#f7f7ee" stroke-width="4.5"') + '</g>'];
    },
    football: function (u) {
      var defs = ballGrad(u + 'f', '#ffffff', '#dde3ea', '#6d7783') + '<clipPath id="' + u + 'c"><circle cx="50" cy="56" r="40"/></clipPath>';
      function pent(cx, cy, r, rot, sx) {
        var d = '';
        for (var i = 0; i < 5; i++) {
          var a = rot + i / 5 * Math.PI * 2 - Math.PI / 2;
          d += (i ? ' L' : 'M') + f(cx + Math.cos(a) * r * sx) + ' ' + f(cy + Math.sin(a) * r);
        }
        return d + ' Z';
      }
      var out = path(pent(50, 56, 11, 0, 1), '#1d232b'), seams = '';
      for (var i = 0; i < 5; i++) {
        var a = i / 5 * Math.PI * 2 - Math.PI / 2 + Math.PI / 5, cx = 50 + Math.cos(a) * 33, cy = 56 + Math.sin(a) * 33;
        out += path(pent(cx, cy, 10, a + Math.PI / 2, 0.62), '#1d232b', ' transform="rotate(' + f(a * 180 / Math.PI + 90) + ' ' + f(cx) + ' ' + f(cy) + ')"');
        var b = i / 5 * Math.PI * 2 - Math.PI / 2;
        seams += line(50 + Math.cos(b) * 11, 56 + Math.sin(b) * 11, 50 + Math.cos(b) * 24, 56 + Math.sin(b) * 24, '#9aa3ae', 1);
      }
      return [defs, shadow(50, 96, 34) + circle(50, 56, 40, 'url(#' + u + 'f)') + '<g clip-path="url(#' + u + 'c)">' + seams + out + '</g>' +
        circle(50, 56, 40, 'url(#' + u + 'f)', ' opacity=".25"')];
    },
    person: function (u) {
      var defs = ballGrad(u + 's', '#f3c9a5', '#d49a6a', '#8e5a35') + lin(u + 't', 0, 0, 1, 0, [[0, '#1f7a8c'], [0.5, '#2fa3b8'], [1, '#155f6d']]) +
        lin(u + 'j', 0, 0, 1, 0, [[0, '#2c4a78'], [0.5, '#3f679f'], [1, '#22385c']]) + lin(u + 'a', 0, 0, 1, 0, [[0, '#c88d60'], [1, '#e8b48c']]);
      return [defs, shadow(50, 98, 22) +
        '<rect x="28" y="27" width="8" height="28" rx="4" fill="url(#' + u + 'a)"/><rect x="64" y="27" width="8" height="28" rx="4" fill="url(#' + u + 'a)"/>' +
        circle(32, 56, 4, '#d9a378') + circle(68, 56, 4, '#d9a378') +
        path('M41 58 L40 94 L49 94 L50 64 L51 94 L60 94 L59 58 Z', 'url(#' + u + 'j)') +
        path('M38 93 L50 93 L50 98 L36 98 Q35 95 38 93 Z M50 93 L62 93 Q65 95 64 98 L50 98 Z', '#2b211c') +
        path('M36 24 Q50 20 64 24 L66 40 L61 40 L60 60 L40 60 L39 40 L34 40 Z', 'url(#' + u + 't)') +
        '<rect x="46" y="17" width="8" height="7" fill="#c98e62"/>' + circle(50, 11, 8.5, 'url(#' + u + 's)') +
        path('M41 11 Q40 1 50 1.5 Q60 1 59 11 Q57 5 50 5.5 Q44 5 41 11 Z', '#4a2c17') +
        circle(47, 11, 0.9, '#2b1a10') + circle(53, 11, 0.9, '#2b1a10') + path('M47 14.5 Q50 16.5 53 14.5', 'none', ' stroke="#8b4a2b" stroke-width=".8" stroke-linecap="round"')];
    },
    giraffe: function (u) {
      var defs = lin(u + 'g', 0, 0, 0, 1, [[0, '#f6cf7e'], [1, '#d99a3d']]) +
        '<clipPath id="' + u + 'c"><path d="M16 46 Q18 38 34 38 L52 38 Q58 30 64 14 L72 12 Q70 30 64 44 Q66 56 58 62 L22 64 Q14 60 16 46 Z"/></clipPath>';
      var patches = '', rand = rng(21);
      for (var y = 6; y < 68; y += 6.5) {
        for (var x = 12; x < 76; x += 6.5) {
          var px = x + (rand() - 0.5) * 2 + ((y / 6.5 | 0) % 2 ? 3 : 0), py = y + (rand() - 0.5) * 2, s = 2.3 + rand() * 0.6;
          patches += path('M' + f(px - s) + ' ' + f(py - s * 0.8) + ' L' + f(px + s * 0.9) + ' ' + f(py - s) + ' L' + f(px + s) + ' ' + f(py + s * 0.7) + ' L' + f(px - s * 0.7) + ' ' + f(py + s) + ' Z', '#8a4b1c', ' stroke="#8a4b1c" stroke-width="1" stroke-linejoin="round"');
        }
      }
      var legs = '';
      [[22, 61], [29, 62], [50, 60], [57, 59]].forEach(function (l, i) {
        legs += path('M' + (l[0] - 2.2) + ' ' + l[1] + ' L' + (l[0] - 1.6) + ' 94 L' + (l[0] + 1.6) + ' 94 L' + (l[0] + 2.2) + ' ' + l[1] + ' Z', i % 2 ? '#e2a64c' : '#cf9139') +
          '<rect x="' + (l[0] - 2) + '" y="94" width="4" height="4" rx="1" fill="#3b2410"/>';
      });
      return [defs, shadow(40, 98, 28) + legs +
        path('M16 46 Q18 38 34 38 L52 38 Q58 30 64 14 L72 12 Q70 30 64 44 Q66 56 58 62 L22 64 Q14 60 16 46 Z', 'url(#' + u + 'g)') +
        '<g clip-path="url(#' + u + 'c)">' + patches + '</g>' +
        path('M17 46 Q10 54 12 66', 'none', ' stroke="#b77a32" stroke-width="1.4"') + path('M11 64 L13 70 L14 64 Z', '#3b2410') +
        path('M63 16 Q60 28 54 37', 'none', ' stroke="#7a4317" stroke-width="2" stroke-linecap="round"') +
        path('M62 10 Q66 4 76 6 L88 12 Q90 16 86 18 L72 17 Q64 17 62 10 Z', '#efc472') +
        line(66, 6, 65, 1.5, '#7a4317', 1.6) + line(70, 5.5, 70, 1, '#7a4317', 1.6) + circle(65, 1.5, 1.2, '#3b2410') + circle(70, 1, 1.2, '#3b2410') +
        circle(74, 9.5, 1.3, '#1c0f05') + path('M64 8 L59 6 L62 11 Z', '#d99a3d')];
    },
    'blue-whale': function (u) {
      var defs = lin(u + 'w', 0, 0, 0, 1, [[0, '#7c9cc0'], [0.45, '#4a6b93'], [0.7, '#36506f'], [1, '#a8bdd2']]), spots = '', rand = rng(4);
      for (var i = 0; i < 26; i++) spots += ellipse(18 + rand() * 60, 45 + rand() * 12, 1.4, 0.7, '#c7d6e6', ' opacity=".4"');
      var grooves = '';
      for (var g = 0; g < 5; g++) grooves += path('M' + (8 + g * 1.5) + ' ' + (60 + g * 1.4) + ' Q 24 ' + (64 + g * 1.4) + ' 36 ' + (61 + g * 1.2), 'none', ' stroke="#2c4260" stroke-width=".6" opacity=".7"');
      return [defs, shadow(52, 92, 46) +
        path('M4 56 Q6 46 18 44 Q40 40 60 44 L66 41 L68 45 Q78 47 86 52 Q90 46 97 40 Q96 50 92 55 Q96 60 98 70 Q90 64 85 58 Q70 64 50 66 Q20 68 8 62 Q4 60 4 56 Z', 'url(#' + u + 'w)') +
        spots + grooves + path('M30 62 Q38 72 46 74 Q42 66 36 61 Z', '#36506f') + circle(16, 54, 1.1, '#0f1c2b') +
        path('M6 54 Q20 50 36 51', 'none', ' stroke="#2c4260" stroke-width=".7"')];
    },
    redwood: function (u) {
      var defs = lin(u + 't', 0, 0, 1, 0, [[0, '#4a2214'], [0.4, '#9a4a2c'], [1, '#3c1a0e']]) + ballGrad(u + 'f', '#6fae5c', '#2f6b34', '#123018'), bark = '', leaves = '';
      for (var i = 0; i < 9; i++) bark += line(47 + i * 0.75, 100, 49.6 + i * 0.1, 8, '#2a120a', 0.4, ' opacity=".6"');
      var rand = rng(16);
      for (var y = 8; y < 74; y += 4.5) {
        var w = 4 + (y - 8) / 66 * 14;
        for (var k = 0; k < 3; k++) {
          var x = 50 + (rand() - 0.5) * w * 1.6;
          leaves += ellipse(x, y + rand() * 3, w * (0.35 + rand() * 0.25), 3.4 + rand() * 1.5, 'url(#' + u + 'f)');
        }
      }
      return [defs, shadow(50, 99, 18) + path('M45 100 L49.3 6 L50.7 6 L55 100 Z', 'url(#' + u + 't)') + bark + leaves +
        path('M44 100 Q47 94 46 90 M56 100 Q53 94 54 90', 'none', ' stroke="#3c1a0e" stroke-width="1.5"')];
    },
    'eiffel-tower': function (u) {
      var defs = '<pattern id="' + u + 'p" width="3" height="3" patternUnits="userSpaceOnUse"><path d="M0 0 L3 3 M3 0 L0 3" stroke="#d9b48a" stroke-width=".45"/></pattern>' +
        lin(u + 'b', 0, 0, 1, 0, [[0, '#6b4d33'], [0.5, '#a57c55'], [1, '#5a3f28']]);
      var shape = 'M14 100 C28 76 40 50 47 14 L53 14 C60 50 72 76 86 100 L72 100 Q50 72 28 100 Z';
      return [defs, shadow(50, 99, 40) + path(shape, 'url(#' + u + 'b)') + path(shape, 'url(#' + u + 'p)') +
        '<rect x="27" y="74" width="46" height="3.5" fill="#4a3320"/><rect x="38" y="48" width="24" height="3" fill="#4a3320"/>' +
        '<rect x="45.5" y="14" width="9" height="3" fill="#4a3320"/>' + path('M47.5 14 L48.5 8 L51.5 8 L52.5 14 Z', '#6b4d33') + line(50, 8, 50, 1, '#6b4d33', 1.2)];
    },
    everest: function (u) {
      var defs = lin(u + 'l', 0, 0, 1, 1, [[0, '#c7d0db'], [1, '#6c7a8d']]) + lin(u + 'r', 0, 0, 1, 0, [[0, '#4c5869'], [1, '#2e3846']]) +
        lin(u + 'f', 0, 0, 0, 1, [[0, '#4a5464'], [1, '#202833']]);
      return [defs,
        path('M0 100 L28 48 L40 58 L58 12 L78 52 L86 44 L100 70 L100 100 Z', 'url(#' + u + 'l)') +
        path('M58 12 L78 52 L86 44 L100 70 L100 100 L60 100 L54 60 Z', 'url(#' + u + 'r)') +
        path('M58 12 L66 26 L62 30 L58 26 L55 34 L51 30 Z', '#f7fbff') + path('M58 12 L51 30 L46 38 L49 30 Z', '#ffffff') +
        path('M66 26 L72 38 L68 36 L64 42 L62 30 Z', '#dfe8f2') + path('M28 48 L34 54 L30 54 L27 58 L24 55 Z', '#eef4fa') +
        path('M86 44 L90 50 L86 50 Z', '#dfe8f2') + path('M40 58 L44 70 L42 72 Z', '#e6eef6', ' opacity=".7"') +
        path('M0 100 L18 80 L30 88 L46 74 L62 90 L76 80 L100 96 L100 100 Z', 'url(#' + u + 'f)')];
    },
    'grand-canyon': function (u) {
      var defs = lin(u + 's', 0, 0, 0, 1, [[0, '#f8c59a'], [1, '#f6e2c2']]) + lin(u + 'w', 0, 0, 0, 1, [[0, '#c8502a'], [0.5, '#e0874a'], [1, '#7a2e16']]) +
        '<clipPath id="' + u + 'c"><rect x="2" y="14" width="96" height="84" rx="10"/></clipPath>';
      var strata = '';
      for (var y = 46; y < 96; y += 4) strata += line(0, y, 100, y + 1, '#5a1e0c', 0.6, ' opacity=".35"');
      return [defs, '<g clip-path="url(#' + u + 'c)"><rect x="0" y="0" width="100" height="100" fill="url(#' + u + 's)"/>' +
        path('M0 40 L20 38 L22 34 L34 34 L36 40 L64 40 L66 35 L78 35 L80 40 L100 40 L100 60 L0 60 Z', '#b9845f', ' opacity=".7"') +
        path('M0 44 L30 44 L38 56 L42 70 L48 82 L40 100 L0 100 Z', 'url(#' + u + 'w)') +
        path('M100 46 L70 46 L62 56 L58 66 L54 82 L62 100 L100 100 Z', 'url(#' + u + 'w)') +
        path('M52 46 L58 46 L60 52 L50 52 Z', '#d26d3b') + strata +
        path('M47 82 Q52 86 49 92 Q46 96 52 100 L58 100 Q52 96 55 92 Q58 86 54 82 Z', '#3fa39b') + '</g>'];
    },
    'space-station': function (u) {
      var defs = rad(u + 'e', 0.45, 0.2, 0.7, [[0, '#7ec8ff'], [0.5, '#2a6db5'], [1, '#0d2b55']]) + lin(u + 'a', 0, 0, 0, 1, [[0, '#8fd8ff', 0.0], [1, '#8fd8ff', 0.8]]) +
        lin(u + 'p', 0, 0, 1, 1, [[0, '#d9a441'], [1, '#7a4a12']]);
      var panels = '';
      [14, 28, 66, 80].forEach(function (x) {
        panels += '<rect x="' + (x - 4) + '" y="12" width="8" height="15" fill="url(#' + u + 'p)" stroke="#3b2608" stroke-width=".4"/>' +
          '<rect x="' + (x - 4) + '" y="33" width="8" height="15" fill="url(#' + u + 'p)" stroke="#3b2608" stroke-width=".4"/>' +
          line(x, 12, x, 48, '#3b2608', 0.4);
      });
      return [defs, '<rect x="0" y="66" width="100" height="10" fill="url(#' + u + 'a)"/>' + circle(50, 196, 125, 'url(#' + u + 'e)') +
        path('M10 84 Q30 76 40 82 Q48 86 60 80 Q70 76 90 82', 'none', ' stroke="#fff" stroke-width="3" opacity=".45" stroke-linecap="round"') +
        line(50, 40, 50, 70, '#ffd183', 1, ' stroke-dasharray="2 2"') +
        '<rect x="8" y="28.5" width="84" height="3" fill="#cfd6de"/>' + panels +
        '<rect x="44" y="24" width="12" height="11" rx="3" fill="#eef2f6" stroke="#8b96a3" stroke-width=".6"/>' +
        '<rect x="48" y="35" width="4" height="7" fill="#dfe5ec"/>'];
    },
    moon: function (u) {
      var defs = ballGrad(u + 'm', '#f2f2ee', '#b9b8b0', '#4c4b47') + '<clipPath id="' + u + 'c"><circle cx="50" cy="52" r="44"/></clipPath>' +
        rad(u + 'x', 0.5, 0.5, 0.5, [[0.55, '#000', 0], [1, '#000', 0.55]], 0.3, 0.3);
      var craters = '', rand = rng(12);
      for (var i = 0; i < 22; i++) {
        var x = 12 + rand() * 76, y = 14 + rand() * 76, r = 1 + Math.pow(rand(), 2) * 5;
        craters += circle(x, y, r, '#8d8b84', ' opacity=".6"') + path('M' + f(x - r) + ' ' + f(y) + ' A' + f(r) + ' ' + f(r) + ' 0 0 0 ' + f(x + r) + ' ' + f(y), 'none', ' stroke="#f4f3ee" stroke-width=".7" opacity=".7"');
      }
      return [defs, circle(50, 52, 44, 'url(#' + u + 'm)') + '<g clip-path="url(#' + u + 'c)">' +
        path('M26 30 C34 24 46 28 44 38 C42 46 30 46 26 40 Z M50 40 C58 34 70 40 66 50 C62 58 52 56 50 48 Z M30 56 C38 52 46 60 40 68 C34 72 26 66 30 56 Z M58 64 C64 62 70 68 66 74 C60 78 56 70 58 64 Z', '#6f6e68', ' opacity=".55"') +
        craters + circle(56, 84, 4.5, '#d8d7d0') + line(56, 84, 40, 96, '#e8e7e0', 0.8, ' opacity=".5"') + line(56, 84, 76, 98, '#e8e7e0', 0.8, ' opacity=".5"') +
        '</g>' + circle(50, 52, 44, 'url(#' + u + 'x)')];
    },
    earth: function (u) {
      var defs = ballGrad(u + 'o', '#6fc0f2', '#1f66b3', '#071f45') + '<clipPath id="' + u + 'c"><circle cx="50" cy="52" r="44"/></clipPath>' +
        rad(u + 'x', 0.5, 0.5, 0.5, [[0.6, '#000', 0], [1, '#000', 0.5]], 0.3, 0.3) + lin(u + 'l', 0, 0, 0, 1, [[0, '#7fb35a'], [0.5, '#5b8f3a'], [1, '#b49a5c']]);
      return [defs, circle(50, 52, 47, '#8fd3ff', ' opacity=".25"') + circle(50, 52, 44, 'url(#' + u + 'o)') + '<g clip-path="url(#' + u + 'c)">' +
        path('M46 22 C50 17 59 18 63 22 C65 26 61 30 57 32 C53 34 49 37 45 35 C43 31 43 26 46 22 Z', 'url(#' + u + 'l)') +
        path('M52 42 C59 40 67 42 69 49 C71 55 67 60 65 66 C63 74 59 82 55 85 C52 79 50 72 48 66 C44 62 40 58 41 52 C42 47 47 43 52 42 Z', 'url(#' + u + 'l)') +
        path('M70 45 C74 45 78 50 76 55 C73 57 71 51 70 45 Z', '#c9a96a') + path('M58 46 C62 50 64 54 60 58 C57 54 56 50 58 46 Z', '#d8b878') +
        path('M8 50 C14 48 22 52 23 60 C21 68 17 74 13 80 C9 72 6 60 8 50 Z', 'url(#' + u + 'l)') +
        path('M30 8 C40 4 60 4 72 8 L70 12 C56 10 44 10 32 12 Z', '#f4f8fb') +
        path('M14 34 C24 30 34 36 30 40 C26 42 20 38 14 40 Z M58 70 C66 66 78 68 82 74 C74 76 66 74 58 76 Z M34 62 C40 58 46 64 40 68 C36 70 32 66 34 62 Z M60 32 C70 28 84 32 86 38 C78 38 70 36 62 38 Z', '#fff', ' opacity=".75"') +
        '</g>' + circle(50, 52, 44, 'url(#' + u + 'x)')];
    },
    jupiter: function (u) {
      var defs = '<clipPath id="' + u + 'c"><circle cx="50" cy="52" r="44"/></clipPath>' +
        rad(u + 'x', 0.5, 0.5, 0.5, [[0, '#fff', 0.18], [0.6, '#000', 0], [1, '#000', 0.6]], 0.32, 0.3), bands = '', y = 8,
        colors = ['#d9c3a0', '#b9875a', '#efe2c8', '#c48a5c', '#f3e9d4', '#a8693f', '#ead8b8', '#c99666', '#f0e4cc', '#b98458', '#dcc8a6', '#9c6a46'];
      colors.forEach(function (c, i) {
        var h = 6 + (i % 3) * 1.6, w = 1 + (i % 2) * 1.2;
        bands += path('M0 ' + f(y) + ' Q25 ' + f(y - w) + ' 50 ' + f(y) + ' T100 ' + f(y) + ' L100 ' + f(y + h + 1) + ' L0 ' + f(y + h + 1) + ' Z', c);
        y += h;
      });
      return [defs, circle(50, 52, 44, '#d8c09a') + '<g clip-path="url(#' + u + 'c)">' + bands +
        ellipse(64, 66, 8, 4.6, '#c4572f') + ellipse(64, 66, 5.4, 2.8, '#d9774b') + ellipse(30, 44, 3, 1.4, '#fff4e0', ' opacity=".7"') +
        '</g>' + circle(50, 52, 44, 'url(#' + u + 'x)')];
    },
    'earth-moon': function (u) {
      var defs = ballGrad(u + 'e', '#8fd0ff', '#2a6db5', '#0b2b5e') + ballGrad(u + 'm', '#f5f5f0', '#b5b4ac', '#55544f');
      return [defs, stars(rng(31), 40, 0.2, 0.8) + circle(16, 54, 13, 'url(#' + u + 'e)') +
        path('M10 48 C14 44 20 46 19 52 C18 58 13 60 11 56 Z', '#5f9a43', ' opacity=".9"') + path('M8 50 C12 46 22 48 24 52', 'none', ' stroke="#fff" stroke-width="1.4" opacity=".6"') +
        line(31, 54, 82, 54, '#ffd183', 1.4, ' stroke-dasharray="3 3"') + circle(88, 54, 3.6, 'url(#' + u + 'm)')];
    },
    sun: function (u) {
      var defs = rad(u + 'g', 0.5, 0.5, 0.5, [[0.6, '#ffb300', 0.6], [0.8, '#ff6f00', 0.2], [1, '#ff6f00', 0]]) +
        rad(u + 's', 0.5, 0.5, 0.5, [[0, '#fffbe0'], [0.55, '#ffd54f'], [0.85, '#ffa000'], [1, '#e65100']]) + '<clipPath id="' + u + 'c"><circle cx="50" cy="52" r="38"/></clipPath>';
      var gran = '', rand = rng(9);
      for (var i = 0; i < 90; i++) {
        var a = rand() * Math.PI * 2, r = Math.sqrt(rand()) * 37;
        gran += circle(50 + Math.cos(a) * r, 52 + Math.sin(a) * r, 0.8 + rand() * 1.4, rand() < 0.5 ? '#fff3b0' : '#ff9800', ' opacity=".35"');
      }
      return [defs, circle(50, 52, 50, 'url(#' + u + 'g)') + circle(50, 52, 38, 'url(#' + u + 's)') + '<g clip-path="url(#' + u + 'c)">' + gran +
        ellipse(36, 44, 3, 2.2, '#6d2c00', ' opacity=".8"') + ellipse(39, 46, 1.5, 1.1, '#6d2c00', ' opacity=".7"') + ellipse(62, 62, 2.2, 1.6, '#6d2c00', ' opacity=".7"') + '</g>'];
    },
    'earth-sun': function (u) {
      var defs = rad(u + 's', 0.5, 0.5, 0.5, [[0, '#fffbe0'], [0.55, '#ffd54f'], [0.85, '#ffa000'], [1, '#e65100']]) +
        rad(u + 'g', 0.5, 0.5, 0.5, [[0.6, '#ffb300', 0.5], [1, '#ff6f00', 0]]) + ballGrad(u + 'e', '#8fd0ff', '#2a6db5', '#0b2b5e');
      return [defs, stars(rng(41), 30, 0.2, 0.8, function (x) { return x > 40; }) + circle(-14, 54, 52, 'url(#' + u + 'g)') + circle(-14, 54, 38, 'url(#' + u + 's)') +
        line(26, 54, 86, 54, '#ffd183', 1.4, ' stroke-dasharray="3 3"') + circle(91, 54, 4.2, 'url(#' + u + 'e)')];
    },
    'sun-neptune': function (u) {
      var defs = rad(u + 's', 0.5, 0.5, 0.5, [[0, '#fff8d0'], [0.5, '#ffc107'], [1, '#ff6f00', 0]]) + ballGrad(u + 'n', '#a6d8ff', '#3f7be0', '#152f7a'), out = '';
      var orbits = [[7, '#b0a090', 0.8], [10, '#e8c07a', 1.1], [13, '#4b8fd6', 1.2], [16, '#d36a3a', 1], [33, '#d9a86a', 3], [48, '#e8d3a0', 2.6], [64, '#9fe3ea', 2]];
      orbits.forEach(function (o, i) {
        var a = -0.4 - i * 0.16;
        out += circle(10, 92, o[0], 'none', ' stroke="#ffffff" stroke-width=".45" opacity=".3"') + circle(10 + Math.cos(a) * o[0], 92 + Math.sin(a) * o[0], o[2], o[1]);
      });
      return [defs, stars(rng(51), 40, 0.2, 0.7) + out + circle(10, 92, 84, 'none', ' stroke="#9cc6ff" stroke-width=".7" opacity=".6"') +
        circle(10, 92, 6, 'url(#' + u + 's)') + circle(10 + Math.cos(-0.95) * 84, 92 + Math.sin(-0.95) * 84, 5, 'url(#' + u + 'n)')];
    },
    'light-year': function (u) {
      var defs = lin(u + 'b', 0, 0, 1, 0, [[0, '#7fd8ff', 0], [0.7, '#bfeaff', 0.6], [1, '#ffffff', 1]]) + rad(u + 'h', 0.5, 0.5, 0.5, [[0, '#fff'], [0.3, '#d6f3ff', 0.9], [1, '#7fd8ff', 0]]);
      var ticks = '';
      for (var i = 0; i <= 12; i++) ticks += line(8 + i * 7, 72, 8 + i * 7, i % 3 ? 75 : 78, '#ffd183', 0.8);
      return [defs, stars(rng(61), 70, 0.2, 0.9) + '<rect x="4" y="47" width="80" height="6" rx="3" fill="url(#' + u + 'b)"/>' +
        circle(84, 50, 9, 'url(#' + u + 'h)') + line(8, 72, 92, 72, '#ffd183', 0.8) + ticks];
    },
    proxima: function (u) {
      var defs = rad(u + 's', 0.5, 0.5, 0.5, [[0, '#ffe2b8'], [0.45, '#ff8a4c'], [0.85, '#d63a1f'], [1, '#8a1c0e']], 0.4, 0.4) +
        rad(u + 'g', 0.5, 0.5, 0.5, [[0.5, '#ff5a2a', 0.5], [1, '#ff5a2a', 0]]);
      return [defs, stars(rng(71), 60, 0.2, 0.9) + circle(50, 52, 46, 'url(#' + u + 'g)') + circle(50, 52, 28, 'url(#' + u + 's)') +
        path('M68 33 Q76 26 79 36', 'none', ' stroke="#ffb27a" stroke-width="1.6" opacity=".8" stroke-linecap="round"') +
        ellipse(42, 48, 3, 2, '#7a1a0a', ' opacity=".5"') + ellipse(58, 62, 2, 1.4, '#7a1a0a', ' opacity=".4"')];
    },
    'galactic-centre': function (u) {
      var sun = [50 + Math.cos(2.2) * 32, 50 + Math.sin(2.2) * 32];
      return [galaxyDefs(u, false) + rad(u + 'y', 0.5, 0.5, 0.5, [[0, '#fff'], [0.4, '#ffe066'], [1, '#ffd700', 0]]), spiral(u, 77, 2, false) +
        line(sun[0], sun[1], 50, 50, '#ffd183', 1.2, ' stroke-dasharray="2.5 2"') + circle(sun[0], sun[1], 4.5, 'url(#' + u + 'y)') +
        circle(sun[0], sun[1], 7, 'none', ' stroke="#ffd183" stroke-width="1"')];
    },
    'milky-way': function (u) { return [galaxyDefs(u, false), spiral(u, 23, 4, false)]; },
    andromeda: function (u) {
      return [galaxyDefs(u, true) + rad(u + 'm', 0.5, 0.5, 0.5, [[0, '#fff6e0'], [1, '#ffd9a0', 0]]), stars(rng(91), 40, 0.2, 0.7) +
        '<g transform="translate(50 52) rotate(-32) scale(1 .4) translate(-50 -50)">' + spiral(u, 55, 2, true) +
        circle(50, 50, 26, 'none', ' stroke="#2a1608" stroke-width="2" opacity=".5"') + circle(50, 50, 34, 'none', ' stroke="#2a1608" stroke-width="1.6" opacity=".35"') + '</g>' +
        circle(60, 34, 3, 'url(#' + u + 'm)') + ellipse(36, 76, 5, 2.4, 'url(#' + u + 'm)', ' transform="rotate(30 36 76)"')];
    },
    universe: function (u) {
      var defs = rad(u + 'b', 0.5, 0.5, 0.5, [[0, '#2a1650'], [0.8, '#120a2a'], [0.93, '#3b1e18'], [1, '#ff9a4a', 0.0]]) + '<clipPath id="' + u + 'c"><circle cx="50" cy="52" r="44"/></clipPath>' +
        rad(u + 'n', 0.5, 0.5, 0.5, [[0, '#ffffff'], [0.3, '#ffd6a0', 0.8], [1, '#ff8ac8', 0]]);
      var rand = rng(97), nodes = [], web = '', dots = '', i, j;
      for (i = 0; i < 160; i++) dots += circle(6 + rand() * 88, 8 + rand() * 88, 0.3, '#cdb8ff', ' opacity="' + f(0.2 + rand() * 0.4) + '"');
      for (i = 0; i < 28; i++) nodes.push([8 + rand() * 84, 10 + rand() * 84]);
      for (i = 0; i < nodes.length; i++) {
        for (j = i + 1; j < nodes.length; j++) {
          var dx = nodes[i][0] - nodes[j][0], dy = nodes[i][1] - nodes[j][1];
          if (dx * dx + dy * dy < 420) {
            web += line(nodes[i][0], nodes[i][1], nodes[j][0], nodes[j][1], '#b48cff', 2.4, ' opacity=".18"') + line(nodes[i][0], nodes[i][1], nodes[j][0], nodes[j][1], '#e0c8ff', 0.6, ' opacity=".5"');
            for (var k = 0; k < 12; k++) {
              var t = rand();
              dots += circle(nodes[i][0] - dx * t + (rand() - 0.5) * 2, nodes[i][1] - dy * t + (rand() - 0.5) * 2, 0.4, '#f4e8ff', ' opacity=".8"');
            }
          }
        }
      }
      nodes.forEach(function (n) { dots += circle(n[0], n[1], 1.6 + rand() * 2.2, 'url(#' + u + 'n)'); });
      return [defs, circle(50, 52, 47, '#ff9a4a', ' opacity=".18"') + circle(50, 52, 44, 'url(#' + u + 'b)') + '<g clip-path="url(#' + u + 'c)">' + web + dots + '</g>' +
        circle(50, 52, 44, 'none', ' stroke="#ffb27a" stroke-width="1.2" opacity=".55"')];
    }
  };

  function has(id) { return Object.prototype.hasOwnProperty.call(draw, id); }
  function svg(c, className) {
    var cls = 'scale-art' + (className ? ' ' + className : '');
    if (!c || !has(c.id)) return '<span class="' + cls + ' scale-art-emoji">' + String(c && c.icon || '').replace(/[<>&"]/g, '') + '</span>';
    var u = 'sa' + (++serial) + '-', parts = draw[c.id](u);
    return '<svg class="' + cls + '" viewBox="0 0 100 100" preserveAspectRatio="xMidYMax meet" aria-hidden="true" focusable="false">' +
      (parts[0] ? '<defs>' + parts[0] + '</defs>' : '') + parts[1] + '</svg>';
  }

  root.ScaleArt = { svg: svg, has: has, ids: Object.keys(draw) };
})(typeof window !== 'undefined' ? window : globalThis);
