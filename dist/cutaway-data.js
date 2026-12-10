/* Interactive cutaways: pilot content and original artwork. Needs nothing else; read by
   cutaways.js in the browser and by scripts/cutaways.test.mjs and the narration build in Node.
   Plain ES2017 for Safari 15. Artwork is drawn here as flat SVG (no ids, gradients or external
   files), so it scales to any screen, works offline from the app shell and never collides when
   one drawing appears twice on a page.

   Pilot shape:
     id, title, kicker, intro (narrated), alt (text description of the whole picture),
     viewBox [w, h], layers [{id, label, on}], art(layerGroup) → SVG body markup,
     hotspots [{id, label, x, y, tx?, ty?, layer?, detail}] where x and y place the dot as 0–1
       fractions of the picture's width and height, tx and ty (optional) are the part a leader
       line points to when the part is too small for a dot, and layer (optional) names a layer
       that must be showing ('outside' means the inside layer must be off),
     sources [{title, url}] for the facts, review {status, by?, at?},
     provenance {author, createdAt}.
   A layer value 'without-<id>' (for artwork groups and hotspots) shows only while layer <id> is off.

   How-it-works pilots (how-it-works-data.js adds them with CutawayCore.add) also have:
     kind 'mechanism'; every hotspot is a component whose artwork is wrapped in part(id, body);
     shift [dx, dy] (optional, picture units) moves that component in the pulled-apart view, and
       ex, ey (optional, 0–1) place its dot there instead of moving it by the shift;
     steps [{id, title, text, parts: [hotspot ids], layers?: {layerId: boolean}}], the numbered
       sequence: each step lights up its parts and may switch layers (e.g. take a key out). */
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

  // ---------- Volcano ----------
  // Cone edges: left (100,760)→(520,250), right (680,250)→(1100,760).
  function coneLeft(y) { return 100 + (760 - y) * 420 / 510; }
  function coneRight(y) { return 1100 - (760 - y) * 420 / 510; }
  function band(y1, y2, fill) {
    return poly([coneLeft(y1), y1, coneRight(y1), y1, coneRight(y2), y2, coneLeft(y2), y2].join(' '), fill, ' stroke-width="2"');
  }
  function volcanoArt() {
    var sky = '<rect width="1200" height="900" fill="#9fd3f0"/>' +
      '<rect y="760" width="1200" height="140" fill="#6b4a32"/>' + line(0, 760, 1200, 760);
    var cone = poly('100,760 520,250 560,280 640,280 680,250 1100,760', '#8c7a6b');
    var snow = '';
    var inside =
      band(250, 330, '#b9a089') + band(330, 410, '#7c5e48') + band(410, 490, '#c4ab90') +
      band(490, 570, '#6f5341') + band(570, 650, '#b49a80') + band(650, 760, '#5e463a') +
      // magma chamber
      ellipse(600, 845, 260, 62, '#ff7a1f') +
      ellipse(600, 845, 190, 38, '#ffb02e', ' stroke="none"') +
      // main conduit up to the crater
      path('M570,790 C560,650 585,420 570,280 L630,280 C615,420 640,650 630,790 Z', '#ff6a1a') +
      path('M592,780 C585,640 605,430 594,290 L606,290 C598,430 618,640 610,780 Z', '#ffc23d', ' stroke="none"') +
      // side vent branching to a small cone on the right flank
      path('M615,600 C700,585 790,560 860,520 L872,545 C800,590 710,615 622,632 Z', '#ff6a1a') +
      // a sill: magma squeezed sideways between rock layers
      path('M560,690 C470,688 380,694 300,700 L300,716 C380,712 470,708 562,712 Z', '#ff8a2a', ' stroke-width="3"');
    var outside =
      // parasitic cone on the right flank
      poly('820,560 870,505 905,505 950,600', '#7a6a5d') +
      path('M887,505 C890,480 880,460 895,440', 'none', ' stroke="#9aa3ad" stroke-width="10"') +
      // the crater bowl at the summit
      poly('520,250 560,284 640,284 680,250', '#5e463a', ' stroke-width="3"') +
      // lava flow pouring over the rim and down the left flank, on the mountain's surface
      path('M524,247 L560,284 L548,290 L515,262 L420,378 L330,488 L272,560 C262,574 244,572 250,556 L254,548 L324,462 L410,356 L506,240 Z', '#ff5a1a', ' stroke-width="3"') +
      path('M508,256 L416,368 L330,472 L268,548', 'none', ' stroke="#ffc23d" stroke-width="6"') +
      // eruption column and ash cloud
      path('M560,250 C540,200 560,170 600,160 C640,170 660,200 640,250 Z', '#ff8a2a') +
      path('M470,150 C420,140 400,90 450,70 C460,30 520,20 550,45 C580,10 650,15 665,50 C710,30 770,55 760,100 C800,120 790,170 740,170 C720,200 660,200 640,180 C610,200 560,200 540,180 C510,190 470,180 470,150 Z', '#6f7580') +
      path('M520,120 C540,95 580,95 590,115 M640,90 C660,75 700,85 700,105', 'none', ' stroke="#a3a9b2" stroke-width="6"') +
      // volcanic bombs flying out
      ellipse(820, 175, 18, 13, '#3a2d27') + path('M800,190 C780,205 770,215 760,230', 'none', ' stroke="#ff8a2a" stroke-width="5" stroke-dasharray="8 8"') +
      ellipse(395, 210, 14, 10, '#3a2d27') + path('M410,222 C430,235 440,240 455,250', 'none', ' stroke="#ff8a2a" stroke-width="5" stroke-dasharray="8 8"') +
      // trees at the foot of the mountain
      repeat(4, function (i) {
        var x = 60 + i * 34 + (i > 1 ? 980 : 0);
        return line(x, 760, x, 728, '#4a3423', 6) + poly((x - 18) + ',735 ' + x + ',690 ' + (x + 18) + ',735', '#3f8b4e', ' stroke-width="3"');
      });
    return sky + cone + snow + layer('inside', inside) + outside;
  }

  // ---------- Castle ----------
  function merlons(x, y, width, count, fill) {
    var w = width / (count * 2 - 1);
    return repeat(count, function (i) { return rect(x + i * w * 2, y, w, 30, fill, ' stroke-width="3"'); });
  }
  function slit(x, y) { return rect(x - 5, y, 10, 44, '#1b2433', ' stroke-width="0"'); }
  function castleArt() {
    var stone = '#b8b2a7', dark = '#8f877b';
    var scene =
      '<rect width="1200" height="900" fill="#a8d8f2"/>' +
      ellipse(1040, 110, 48, 48, '#ffe28a', ' stroke-width="0"') +
      '<rect y="740" width="1200" height="160" fill="#6fae57"/>' +
      // moat
      rect(-10, 772, 1220, 64, '#3d84c4') +
      path('M60,800 C90,792 120,808 150,800 M700,812 C730,804 760,820 790,812 M980,798 C1010,790 1040,806 1070,798', 'none', ' stroke="#9fd0f5" stroke-width="5"');
    var walls =
      // right tower
      rect(900, 300, 120, 450, stone) + merlons(896, 270, 128, 4, stone) + slit(960, 380) + slit(960, 520) + slit(960, 640) +
      // curtain wall between gatehouse and keep, with its wall walk
      rect(430, 480, 135, 270, stone) + merlons(430, 450, 135, 4, stone) +
      line(430, 498, 565, 498, '#6e675d', 5) +
      // gatehouse towers
      rect(150, 380, 90, 370, stone) + merlons(146, 350, 98, 3, stone) + slit(195, 450) + slit(195, 580) +
      rect(340, 380, 90, 370, stone) + merlons(336, 350, 98, 3, stone) + slit(385, 450) + slit(385, 580) +
      // gate passage roof with murder holes, and the arch
      rect(240, 520, 100, 230, dark) +
      rect(236, 480, 108, 44, stone) + merlons(236, 452, 108, 3, stone) +
      repeat(3, function (i) { return rect(256 + i * 28, 526, 12, 10, '#1b2433', ' stroke-width="0"'); }) +
      path('M250,750 L250,600 C250,555 330,555 330,600 L330,750 Z', '#2a2f3a') +
      // portcullis grid, half raised
      repeat(5, function (i) { return line(258 + i * 16, 578, 258 + i * 16, 690, '#6b6f78', 6); }) +
      repeat(4, function (i) { return line(254, 600 + i * 26, 326, 600 + i * 26, '#6b6f78', 6); }) +
      repeat(5, function (i) { return poly((252 + i * 16) + ',690 ' + (258 + i * 16) + ',704 ' + (264 + i * 16) + ',690', '#6b6f78', ' stroke-width="2"'); }) +
      // lowered drawbridge and its chains
      poly('246,750 334,750 352,846 228,846', '#9a6a3e') +
      repeat(4, function (i) { return line(237 + i * 3, 770 + i * 22, 343 - i * 3, 770 + i * 22, '#6f4a2a', 4); }) +
      line(240, 600, 232, 840, '#4a4e57', 4) + line(340, 600, 348, 840, '#4a4e57', 4) +
      // flag
      line(960, 270, 960, 190, '#4a3423', 6) + poly('960,192 1020,210 960,230', '#d64545', ' stroke-width="3"');
    var keepOutside =
      rect(565, 220, 335, 530, stone) +
      repeat(3, function (i) { return path('M' + (620 + i * 100) + ',330 L' + (620 + i * 100) + ',300 C' + (620 + i * 100) + ',278 ' + (660 + i * 100) + ',278 ' + (660 + i * 100) + ',300 L' + (660 + i * 100) + ',330 Z', '#2a2f3a', ' stroke-width="3"'); }) +
      slit(640, 470) + slit(735, 470) + slit(830, 470) + slit(690, 620) + slit(780, 620) +
      path('M700,750 L700,690 C700,665 765,665 765,690 L765,750 Z', '#5c3e26');
    var keepInside =
      rect(565, 220, 335, 530, '#e8dcc6') +
      // floors
      rect(565, 375, 335, 16, dark, ' stroke-width="3"') + rect(565, 560, 335, 16, dark, ' stroke-width="3"') +
      // top: the lord's chamber, with a bed and a window
      rect(600, 300, 120, 50, '#c0504d') + rect(600, 285, 26, 65, '#7a4a2a') + rect(608, 292, 36, 20, '#fff8e9', ' stroke-width="3"') +
      path('M780,340 L780,290 C780,265 830,265 830,290 L830,340 Z', '#9fd3f0', ' stroke-width="3"') +
      // middle: the great hall, with a long table, benches and a fireplace
      rect(610, 480, 190, 20, '#8b5a33') + line(630, 500, 630, 545, '#5c3e26', 7) + line(780, 500, 780, 545, '#5c3e26', 7) +
      rect(615, 525, 180, 12, '#6f4a2a', ' stroke-width="3"') +
      rect(830, 440, 60, 120, '#8f877b') + path('M840,560 L840,495 C840,470 880,470 880,495 L880,560 Z', '#2a2f3a', ' stroke-width="3"') +
      path('M848,556 C845,535 858,525 860,510 C866,525 878,535 872,556 Z', '#ff8a2a', ' stroke-width="2"') +
      rect(660, 410, 70, 40, '#c9a227', ' stroke-width="3"') + // a tapestry
      // bottom: storeroom with barrels, sacks and the well
      repeat(3, function (i) { return ellipse(615 + i * 52, 708, 24, 34, '#9a6a3e', ' stroke-width="3"') + line(592 + i * 52, 696, 638 + i * 52, 696, '#5c3e26', 3) + line(592 + i * 52, 720, 638 + i * 52, 720, '#5c3e26', 3); }) +
      path('M770,742 C760,710 790,690 800,700 C815,690 830,715 822,742 Z', '#d8c08a', ' stroke-width="3"') +
      rect(842, 690, 46, 60, '#8f877b', ' stroke-width="3"') + ellipse(865, 690, 23, 7, '#3d84c4', ' stroke-width="3"') +
      line(845, 640, 885, 640, '#5c3e26', 5) + line(865, 640, 865, 685, '#4a4e57', 3) +
      // stairs on the left wall
      repeat(5, function (i) { return rect(570, 395 + i * 32, 20 + i * 6, 10, dark, ' stroke-width="2"'); }) +
      // cut edge of the walls, so it reads as sliced open
      path('M565,220 L565,750 M900,220 L900,750', 'none', ' stroke="#6e675d" stroke-width="14"');
    var keepTop = merlons(561, 190, 343, 6, stone);
    return scene + walls + layer('outside', keepOutside) + layer('inside', keepInside) + keepTop;
  }

  // ---------- Moon rocket (Saturn V with the Apollo spacecraft), lying on its side ----------
  function rocketArt() {
    var white = '#f4f1ea', black = '#22262e', grey = '#c7ccd3';
    var stars = repeat(40, function (i) {
      var x = (i * 173) % 1200, y = (i * 97) % 900;
      if (y > 330 && y < 570) y = (y + 260) % 900;
      return '<circle cx="' + x + '" cy="' + y + '" r="' + (i % 3 + 1.5) + '" fill="#fff8e9" opacity="' + (0.5 + (i % 4) / 8) + '"/>';
    });
    var space = '<rect width="1200" height="900" fill="#0d1a33"/>' + stars +
      circle(1080, 150, 70, '#e8e4d8', ' stroke-width="0"') +
      circle(1060, 130, 12, '#c9c4b5', ' stroke-width="0"') + circle(1105, 175, 16, '#c9c4b5', ' stroke-width="0"');
    // Flames from the five engines.
    var flame =
      path('M110,385 C60,380 20,420 0,450 C20,480 60,520 110,515 Z', '#ff8a2a', ' stroke-width="0"') +
      path('M110,410 C75,410 45,435 30,450 C45,465 75,490 110,490 Z', '#ffd36a', ' stroke-width="0"');
    var engines = repeat(5, function (i) {
      var y = 392 + i * 29;
      return poly('150,' + (y + 5) + ' 150,' + (y + 23) + ' 112,' + (y + 30) + ' 112,' + (y - 2), '#4a4e57', ' stroke-width="3"');
    });
    // Outside skin: the black-and-white Saturn V pattern.
    var stage1 = rect(150, 380, 360, 140, white) +
      rect(150, 380, 60, 70, black, ' stroke-width="0"') + rect(210, 450, 60, 70, black, ' stroke-width="0"') +
      rect(150, 380, 360, 140, 'none') +
      poly('150,380 130,362 130,538 150,520', grey, ' stroke-width="3"') + // fins
      '<text x="360" y="462" text-anchor="middle" font-family="system-ui,sans-serif" font-weight="800" font-size="40" fill="' + black + '" letter-spacing="10">USA</text>';
    var stage2 = rect(510, 380, 215, 140, white) + rect(510, 380, 30, 140, grey) + line(625, 380, 625, 520, '#9aa3ad', 3);
    var stage3 = poly('725,380 765,400 765,500 725,520', white) + rect(765, 400, 150, 100, white) +
      rect(840, 400, 40, 50, black, ' stroke-width="0"') + rect(765, 400, 150, 100, 'none');
    var iu = rect(915, 400, 10, 100, grey, ' stroke-width="3"');
    var slaOutside = poly('925,400 1000,418 1000,482 925,500', white);
    var serviceModule = rect(1000, 418, 60, 64, '#dcdfe4') + line(1030, 418, 1030, 482, '#9aa3ad', 3) +
      poly('1000,430 990,450 1000,470', '#9aa3ad', ' stroke-width="3"');
    var commandModule = poly('1060,418 1100,440 1100,460 1060,482', '#d9dcdf') +
      rect(1074, 440, 10, 8, '#4f6f9a', ' stroke-width="2"');
    var escapeTower =
      line(1100, 438, 1135, 450, '#c0504d', 4) + line(1100, 462, 1135, 450, '#c0504d', 4) +
      rect(1135, 441, 36, 18, '#c0504d', ' stroke-width="3"') + poly('1171,441 1190,450 1171,459', '#c0504d', ' stroke-width="3"');
    // Inside: the fuel tanks and the lander, drawn over the stages they sit in.
    var inside =
      // first stage: kerosene tank at the back, liquid oxygen tank at the front
      rect(160, 392, 150, 116, '#e7c069', ' rx="40"') + rect(330, 392, 170, 116, '#7cc1f0', ' rx="40"') +
      repeat(5, function (i) { return line(152, 400 + i * 25, 158, 400 + i * 25, '#9aa3ad', 3); }) +
      // second stage: liquid oxygen behind, liquid hydrogen in front
      rect(520, 392, 70, 116, '#7cc1f0', ' rx="30"') + rect(595, 392, 120, 116, '#c4f1ff', ' rx="34"') +
      // third stage
      rect(772, 408, 40, 84, '#7cc1f0', ' rx="18"') + rect(816, 408, 92, 84, '#c4f1ff', ' rx="22"') +
      // lunar module folded up inside its shroud
      poly('925,400 1000,418 1000,482 925,500', '#1d2433') +
      rect(940, 430, 30, 40, '#d4a64a', ' stroke-width="3"') + poly('970,436 990,440 990,460 970,464', '#d9dcdf', ' stroke-width="3"') +
      line(940, 432, 928, 420, '#d4a64a', 3) + line(940, 468, 928, 480, '#d4a64a', 3);
    return space + flame + engines + stage1 + stage2 + stage3 + iu + slaOutside +
      layer('inside', inside) + serviceModule + commandModule + escapeTower;
  }

  // ---------- Human body ----------
  function bodyArt() {
    var skin = '#f2c9a0';
    var room = '<rect width="1200" height="900" fill="#cfe6ef"/>' +
      repeat(6, function (i) { return line(0, 150 * i + 75, 1200, 150 * i + 75, '#bcd9e5', 2); });
    var outline =
      ellipse(600, 100, 62, 72, skin) +
      rect(578, 165, 44, 30, skin, ' stroke-width="0"') +
      path('M500,200 C540,185 660,185 700,200 C740,212 760,240 770,290 L800,500 C803,520 780,528 772,508 L735,320 L725,470 C735,520 735,540 730,560 L700,860 C700,880 640,880 640,860 L615,600 L585,600 L560,860 C560,880 500,880 500,860 L470,560 C465,540 465,520 475,470 L465,320 L428,508 C420,528 397,520 400,500 L430,290 C440,240 460,212 500,200 Z', skin);
    var bones =
      // skull and jaw
      ellipse(600, 92, 52, 58, '#fbf7ee', ' stroke-width="3"') +
      ellipse(580, 92, 12, 14, '#cbbfa8', ' stroke-width="2"') + ellipse(620, 92, 12, 14, '#cbbfa8', ' stroke-width="2"') +
      path('M560,125 C565,160 635,160 640,125', '#fbf7ee', ' stroke-width="3"') +
      // spine
      repeat(14, function (i) { return rect(590, 168 + i * 24, 20, 18, '#f1e8d4', ' stroke-width="2" rx="5"'); }) +
      // collarbones and ribs
      path('M520,210 C550,200 580,205 598,214 M602,214 C620,205 650,200 680,210', 'none', ' stroke="#fbf7ee" stroke-width="10"') +
      repeat(6, function (i) {
        var y = 238 + i * 26, w = 92 - Math.abs(i - 2) * 8;
        return path('M600,' + y + ' C' + (600 - w) + ',' + (y - 6) + ' ' + (600 - w - 10) + ',' + (y + 30) + ' ' + (600 - w + 20) + ',' + (y + 36), 'none', ' stroke="#fbf7ee" stroke-width="9"') +
          path('M600,' + y + ' C' + (600 + w) + ',' + (y - 6) + ' ' + (600 + w + 10) + ',' + (y + 30) + ' ' + (600 + w - 20) + ',' + (y + 36), 'none', ' stroke="#fbf7ee" stroke-width="9"');
      }) +
      // pelvis
      path('M535,470 C520,500 545,545 575,548 L600,520 L625,548 C655,545 680,500 665,470 C640,490 560,490 535,470 Z', '#fbf7ee', ' stroke-width="3"') +
      // arms
      line(500, 218, 455, 360, '#fbf7ee', 12) + line(455, 360, 425, 495, '#fbf7ee', 9) +
      line(700, 218, 745, 360, '#fbf7ee', 12) + line(745, 360, 775, 495, '#fbf7ee', 9) +
      // thigh bones, knees and shins
      line(560, 545, 545, 705, '#fbf7ee', 16) + circle(545, 710, 11, '#fbf7ee', ' stroke-width="2"') + line(545, 720, 532, 860, '#fbf7ee', 11) +
      line(640, 545, 655, 705, '#fbf7ee', 16) + circle(655, 710, 11, '#fbf7ee', ' stroke-width="2"') + line(655, 720, 668, 860, '#fbf7ee', 11);
    var organs =
      // brain
      path('M552,82 C548,45 585,30 600,40 C615,30 652,45 648,82 C652,100 630,108 600,104 C570,108 548,100 552,82 Z', '#f3a3b5', ' stroke-width="3"') +
      path('M600,42 L600,102 M570,60 C580,70 575,80 585,88 M628,60 C618,70 623,80 613,88', 'none', ' stroke="#c46b84" stroke-width="3"') +
      // windpipe
      line(600, 160, 600, 222, '#e9b7a8', 12) +
      // lungs (the person's left lung, on your right, is smaller to make room for the heart)
      path('M592,228 C560,215 520,235 515,290 C510,345 525,375 560,372 C585,370 592,350 592,320 Z', '#f08aa0', ' stroke-width="3"') +
      path('M608,228 C640,215 678,235 682,290 C686,340 672,360 650,358 C640,330 625,320 608,320 Z', '#f08aa0', ' stroke-width="3"') +
      // heart
      path('M615,300 C625,282 655,284 655,310 C655,335 630,350 612,368 C596,350 588,328 594,314 C598,298 610,295 615,300 Z', '#d6344a', ' stroke-width="3"') +
      // liver (person's right, your left) and stomach (person's left, your right)
      path('M520,382 C545,372 600,372 625,385 C618,410 580,425 535,420 C518,415 512,395 520,382 Z', '#9b3d2e', ' stroke-width="3"') +
      path('M630,388 C665,380 690,395 682,425 C676,450 640,452 620,440 C640,430 650,415 630,400 Z', '#f2a65a', ' stroke-width="3"') +
      // kidneys, behind the other organs
      ellipse(555, 440, 14, 22, '#b0475a', ' stroke-width="3"') + ellipse(645, 440, 14, 22, '#b0475a', ' stroke-width="3"') +
      // large intestine framing the small intestine
      path('M540,525 L540,455 C540,445 660,445 660,455 L660,525', 'none', ' stroke="#d99a6c" stroke-width="18"') +
      ellipse(600, 492, 50, 36, '#f4b88f', ' stroke-width="3"') +
      path('M568,472 C590,462 615,466 628,476 C612,488 586,480 572,492 C588,504 616,496 630,506 C614,518 590,514 574,516', 'none', ' stroke="#d98c5f" stroke-width="5"') +
      // bladder
      ellipse(600, 545, 22, 16, '#f6d55c', ' stroke-width="3"');
    return room + outline + layer('bones', bones) + layer('organs', organs);
  }

  var pilots = [
    {
      id: 'volcano',
      title: 'Inside a Volcano',
      kicker: 'Earth',
      intro: 'Slice a volcano in half to see where the melted rock comes from. Tap a dot to explore each part.',
      alt: 'A cone-shaped volcano erupting a grey ash cloud. A lava flow runs down its left side and a small side cone sits on its right. Cut open, the mountain shows stripes of old ash and lava, a pipe of glowing magma rising from a big magma chamber under the ground, and a side branch feeding the small cone.',
      viewBox: [1200, 900],
      layers: [{ id: 'inside', label: 'Cut it open', on: true }],
      art: volcanoArt,
      hotspots: [
        { id: 'ash-cloud', label: 'Ash cloud', x: 0.5, y: 0.11, detail: 'Volcanic ash is not soft like fireplace ash. It is tiny bits of rock and glass. A big eruption can blast ash higher than airplanes fly.' },
        { id: 'volcanic-bomb', label: 'Volcanic bomb', x: 0.68, y: 0.2, detail: 'Blobs of lava thrown into the air cool into rocks as they fly. Big ones are called volcanic bombs.' },
        { id: 'crater', label: 'Crater', x: 0.5, y: 0.31, detail: 'The crater is the bowl-shaped hole at the top. It is where the main vent opens up to the sky.' },
        { id: 'lava-flow', label: 'Lava flow', x: 0.31, y: 0.41, detail: 'When magma reaches the surface we call it lava. It can be hotter than 1,000 degrees Celsius, and it glows orange as it creeps downhill.' },
        { id: 'side-vent', label: 'Side vent', x: 0.73, y: 0.61, detail: 'Sometimes magma finds a different way out through the side of the mountain. Eruptions there can build a smaller cone.' },
        { id: 'main-vent', label: 'Main vent', x: 0.5, y: 0.54, layer: 'inside', detail: 'The main vent is the pipe magma pushes up through, from deep underground all the way to the crater.' },
        { id: 'rock-layers', label: 'Layers of ash and lava', x: 0.36, y: 0.6, layer: 'inside', detail: 'This kind of volcano grows in stripes. Each eruption adds a new layer of ash or lava on top of the old ones, so the mountain gets taller over thousands of years.' },
        { id: 'sill', label: 'Sill', x: 0.36, y: 0.78, layer: 'inside', detail: 'Some magma squeezes sideways between rock layers and cools there without ever erupting. A flat sheet like this is called a sill.' },
        { id: 'magma-chamber', label: 'Magma chamber', x: 0.5, y: 0.93, layer: 'inside', detail: 'Deep underground is a huge pool of melted rock called magma. When pressure builds up, the magma pushes upward and the volcano erupts.' }
      ],
      sources: [
        { title: 'USGS Volcano Hazards Program: Glossary', url: 'https://www.usgs.gov/programs/VHP/volcano-hazards-program-glossary' },
        { title: 'USGS: Volcanic ash', url: 'https://www.usgs.gov/programs/VHP/volcanic-ash-impacts-mitigation' },
        { title: 'National Geographic Education: Volcano', url: 'https://education.nationalgeographic.org/resource/volcano/' }
      ],
      review: { status: 'pending' },
      provenance: { author: 'Claude Code (AI-generated text and SVG artwork)', createdAt: '2026-12-09T16:00:00Z' }
    },
    {
      id: 'castle',
      title: 'Inside a Castle',
      kicker: 'History',
      intro: 'Open up a stone castle from long ago. Tap a dot to see how people lived in it and kept it safe.',
      alt: 'A medieval stone castle behind a moat. On the left, a gatehouse with two towers, a half-raised iron portcullis and a lowered wooden drawbridge. A wall connects it to a tall square keep. Cut open, the keep shows three floors: a bedroom at the top, a great hall with a long table and fireplace in the middle, and a storeroom with barrels and a well at the bottom. A tall tower with a red flag stands on the right.',
      viewBox: [1200, 900],
      layers: [{ id: 'inside', label: 'Cut it open', on: true }],
      art: function () {
        // The keep's outside face shows only when the cutaway is closed.
        return castleArt();
      },
      hotspots: [
        { id: 'battlements', label: 'Battlements', x: 0.52, y: 0.09, tx: 0.535, ty: 0.205, detail: 'The bumpy tops of castle walls are called battlements. Defenders could hide behind the tall parts and shoot through the gaps.' },
        { id: 'arrow-slits', label: 'Arrow slits', x: 0.8, y: 0.47, detail: 'These skinny windows are wide on the inside and narrow on the outside. Archers could shoot out, but it was very hard to shoot back in.' },
        { id: 'wall-walk', label: 'Wall walk', x: 0.415, y: 0.56, detail: 'A path ran along the top of the walls so guards could walk around the castle and watch for danger.' },
        { id: 'murder-holes', label: 'Murder holes', x: 0.24, y: 0.555, detail: 'Holes in the ceiling of the gate passage let defenders drop rocks or pour water on attackers, and put out fires lit against the gate.' },
        { id: 'portcullis', label: 'Portcullis', x: 0.24, y: 0.71, detail: 'A portcullis is a heavy gate made of a wood or iron grid. It slid down grooves in the walls to slam the entrance shut.' },
        { id: 'drawbridge', label: 'Drawbridge', x: 0.24, y: 0.89, detail: 'The drawbridge crossed the moat. Chains could pull it up so nobody could walk across.' },
        { id: 'moat', label: 'Moat', x: 0.67, y: 0.89, detail: 'A moat is a deep ditch around a castle, often filled with water. It kept attackers and their ladders away from the walls.' },
        { id: 'keep', label: 'Keep', x: 0.66, y: 0.6, layer: 'outside', detail: 'The keep was the biggest, strongest tower. If enemies got past the outer walls, everyone could retreat here.' },
        { id: 'lords-chamber', label: 'Lord’s chamber', x: 0.62, y: 0.3, layer: 'inside', detail: 'The lord and lady slept high up in the keep, where it was safest. Beds often had curtains to keep out cold drafts.' },
        { id: 'great-hall', label: 'Great hall', x: 0.545, y: 0.6, layer: 'inside', detail: 'The great hall was the busy heart of the castle. People ate feasts, held meetings and sometimes even slept here, warmed by a big fireplace.' },
        { id: 'storeroom', label: 'Storeroom and well', x: 0.6, y: 0.72, layer: 'inside', detail: 'The bottom floor stored food and drink. A well inside the walls meant the castle had water even when enemies surrounded it.' }
      ],
      sources: [
        { title: 'English Heritage: Medieval castles', url: 'https://www.english-heritage.org.uk/learn/story-of-england/medieval/' },
        { title: 'Encyclopaedia Britannica: Castle', url: 'https://www.britannica.com/technology/castle-architecture' },
        { title: 'Encyclopaedia Britannica: Machicolation and murder holes', url: 'https://www.britannica.com/technology/machicolation' }
      ],
      review: { status: 'pending' },
      provenance: { author: 'Claude Code (AI-generated text and SVG artwork)', createdAt: '2026-12-09T16:00:00Z' }
    },
    {
      id: 'moon-rocket',
      title: 'Inside a Moon Rocket',
      kicker: 'Space',
      intro: 'This is the Saturn Five rocket that carried astronauts to the Moon, lying on its side so it fits. Tap a dot to explore each part.',
      alt: 'The Saturn V moon rocket drawn sideways against a starry sky, with flames from five engines on the left and the Moon at the top right. From left to right: the black-and-white first stage marked USA, the white second stage, the narrower third stage, the shroud hiding the lunar module, the service module, the cone-shaped command module and a red escape tower at the tip. Cut open, the stages show their fuel tanks and the folded lunar module.',
      viewBox: [1200, 900],
      layers: [{ id: 'inside', label: 'Cut it open', on: true }],
      art: rocketArt,
      hotspots: [
        { id: 'engines', label: 'F-1 engines', x: 0.1, y: 0.68, tx: 0.105, ty: 0.56, detail: 'Five giant F-1 engines lifted the rocket off the ground. Together they pushed with about 7.5 million pounds of force, still among the most powerful rocket engines ever flown.' },
        { id: 'first-stage', label: 'First stage', x: 0.3, y: 0.33, tx: 0.3, ty: 0.43, detail: 'The first stage burned for only about two and a half minutes, lifting the rocket more than 60 kilometers high. Then it dropped away into the ocean.' },
        { id: 'kerosene-tank', label: 'Kerosene tank', x: 0.195, y: 0.5, layer: 'inside', detail: 'The first stage burned a special kind of kerosene, a fuel a bit like what jets use, mixed with liquid oxygen.' },
        { id: 'oxygen-tank', label: 'Liquid oxygen tank', x: 0.345, y: 0.5, layer: 'inside', detail: 'Fire needs oxygen, and there is no air in space. So rockets carry oxygen, chilled to about minus 183 degrees Celsius until it turns into a liquid.' },
        { id: 'second-stage', label: 'Second stage', x: 0.52, y: 0.5, detail: 'Next, the second stage fired its five smaller engines for about six minutes. It burned liquid hydrogen, the lightest fuel there is.' },
        { id: 'third-stage', label: 'Third stage', x: 0.7, y: 0.34, tx: 0.7, ty: 0.47, detail: 'The third stage had one engine that fired twice: once to reach orbit around Earth, then again to send the astronauts toward the Moon.' },
        { id: 'lunar-module', label: 'Lunar module', x: 0.8, y: 0.66, tx: 0.8, ty: 0.5, layer: 'inside', detail: 'Folded up inside this cover was the lunar module, the lander that carried two astronauts down to the Moon’s surface. Its top half blasted off again to bring them back.' },
        { id: 'service-module', label: 'Service module', x: 0.858, y: 0.34, tx: 0.858, ty: 0.48, detail: 'The service module had a big engine that slowed the spacecraft into orbit around the Moon and later pushed it back toward Earth. It also carried the oxygen, water and electricity the crew needed.' },
        { id: 'command-module', label: 'Command module', x: 0.9, y: 0.66, tx: 0.9, ty: 0.5, detail: 'Three astronauts rode in this small capsule. It was the only part of the whole rocket that came back to Earth, splashing down in the ocean under parachutes.' },
        { id: 'escape-tower', label: 'Escape tower', x: 0.96, y: 0.34, tx: 0.96, ty: 0.5, detail: 'If something went wrong during launch, this little tower had its own rocket to pull the capsule and crew away to safety. It was thrown away once the climb was going well.' }
      ],
      sources: [
        { title: 'NASA: Saturn V', url: 'https://www.nasa.gov/reference/saturn-v/' },
        { title: 'NASA History: Stages to Saturn', url: 'https://history.nasa.gov/SP-4206/contents.htm' },
        { title: 'Smithsonian National Air and Space Museum: Apollo Command Module', url: 'https://airandspace.si.edu/collection-objects/command-module-apollo-11/nasm_A19700102000' }
      ],
      review: { status: 'pending' },
      provenance: { author: 'Claude Code (AI-generated text and SVG artwork)', createdAt: '2026-12-09T16:00:00Z' }
    },
    {
      id: 'human-body',
      title: 'Inside Your Body',
      kicker: 'Science',
      intro: 'Look inside a human body. Turn the organs and bones on and off, and tap a dot to learn what each part does.',
      alt: 'A front view of a human body. Inside, the pink brain sits in the head, two pink lungs fill the chest with the red heart between them, the dark red liver and orange stomach sit below, and the coiled intestines fill the belly above a small yellow bladder. A skeleton layer shows the skull, spine, ribs, pelvis, arm bones and leg bones.',
      viewBox: [1200, 900],
      layers: [{ id: 'organs', label: 'Organs', on: true }, { id: 'bones', label: 'Bones', on: true }],
      art: bodyArt,
      hotspots: [
        { id: 'brain', label: 'Brain', x: 0.2, y: 0.08, tx: 0.5, ty: 0.075, layer: 'organs', detail: 'Your brain is the body’s control center. It is only about two percent of your weight, but it uses about one fifth of your energy.' },
        { id: 'lungs', label: 'Lungs', x: 0.2, y: 0.24, tx: 0.455, ty: 0.32, layer: 'organs', detail: 'Your lungs pull in air and pass oxygen into your blood. Your left lung is a little smaller than the right one, to make room for your heart.' },
        { id: 'heart', label: 'Heart', x: 0.2, y: 0.4, tx: 0.52, ty: 0.37, layer: 'organs', detail: 'Your heart is a muscle about the size of your fist. It beats about 100,000 times a day, pumping blood all around your body.' },
        { id: 'liver', label: 'Liver', x: 0.2, y: 0.56, tx: 0.46, ty: 0.44, layer: 'organs', detail: 'The liver is your biggest organ inside the body. It cleans your blood, stores energy and makes bile to help digest fat.' },
        { id: 'stomach', label: 'Stomach', x: 0.2, y: 0.72, tx: 0.555, ty: 0.465, layer: 'organs', detail: 'Your stomach is a stretchy, muscly bag. It squeezes and mixes your food with strong acid until it becomes a thick soup.' },
        { id: 'intestines', label: 'Intestines', x: 0.2, y: 0.88, tx: 0.5, ty: 0.535, layer: 'organs', detail: 'Your small intestine is a tube about six meters long, coiled up to fit inside you. It soaks up the goodness from your food.' },
        { id: 'skull', label: 'Skull', x: 0.8, y: 0.1, tx: 0.53, ty: 0.125, layer: 'bones', detail: 'Your skull is a helmet made of bones that have joined together to protect your brain. Your jaw is the only part of it that moves.' },
        { id: 'ribs', label: 'Ribs', x: 0.8, y: 0.3, tx: 0.565, ty: 0.35, layer: 'bones', detail: 'Twelve pairs of curved ribs make a cage that protects your heart and lungs. The cage moves in and out every time you breathe.' },
        { id: 'spine', label: 'Spine', x: 0.8, y: 0.5, tx: 0.5, ty: 0.46, layer: 'bones', detail: 'Your spine is a stack of small bones called vertebrae. It holds you up, lets you bend and twist, and protects the nerves that carry messages from your brain.' },
        { id: 'thigh-bone', label: 'Thigh bone', x: 0.8, y: 0.8, tx: 0.545, ty: 0.7, layer: 'bones', detail: 'The thigh bone, called the femur, is the longest and strongest bone in your body. An adult has 206 bones in all.' }
      ],
      sources: [
        { title: 'Nemours KidsHealth: Your body', url: 'https://kidshealth.org/en/kids/htbw/' },
        { title: 'NIH MedlinePlus: Anatomy', url: 'https://medlineplus.gov/ency/article/002288.htm' },
        { title: 'Cleveland Clinic: Lungs', url: 'https://my.clevelandclinic.org/health/body/8960-lungs' }
      ],
      review: { status: 'pending' },
      provenance: { author: 'Claude Code (AI-generated text and SVG artwork)', createdAt: '2026-12-09T16:00:00Z' }
    }
  ];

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
      p.hotspots.forEach(function (h) { clips[hotspotClip(p, h)] = h.label + '. ' + h.detail; });
      (p.steps || []).forEach(function (st, i) { clips[stepClip(p, st)] = stepSpeech(p, i); });
    });
    return clips;
  }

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
        if (/^step-/.test(h.id)) errors.push(at + ': ids starting with step- are kept for steps');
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
