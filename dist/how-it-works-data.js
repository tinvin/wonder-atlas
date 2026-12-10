/* How it works: exploded diagrams and numbered sequences for machines. Needs cutaway-data.js,
   whose viewer (cutaways.js) shows these pilots alongside the cutaways; read the same way by
   scripts/cutaways.test.mjs and the narration build in Node. Plain ES2017 for Safari 15.
   The pilot shape is described in cutaway-data.js: every hotspot is a component wrapped in
   part(id, …) so it can light up during a step and move by its shift when the picture is pulled
   apart. Artwork is original flat SVG, simplified and not drawn to scale. */
(function (root) {
  'use strict';
  var core = root.CutawayCore;
  if (!core) return;
  var d = core.draw;
  var layer = d.layer, part = d.part, poly = d.poly, rect = d.rect, circle = d.circle, ellipse = d.ellipse, path = d.path, line = d.line, repeat = d.repeat;
  var PROVENANCE = { author: 'Claude Code (AI-generated text and SVG artwork)', createdAt: '2026-12-10T12:00:00Z' };

  // Mirrors a shape across the engine's centre line (y = 380).
  function flipY(points) {
    return points.split(' ').map(function (pair) { var xy = pair.split(','); return xy[0] + ',' + (760 - Number(xy[1])); }).join(' ');
  }

  // ---------- Jet engine (a turbofan), cut in half along its length; air flows left to right ----------
  function jetArt() {
    var metal = '#c7ccd3', dark = '#5b6270', hot = '#ff8a2a';
    var sky = '<rect width="1200" height="900" fill="#a8d8f2"/>' +
      repeat(4, function (i) { return line(30 + i * 40, 330 + i * 16, 120 + i * 40, 330 + i * 16, '#ffffff', 6); }) +
      '<text x="40" y="310" font-family="system-ui,sans-serif" font-weight="800" font-size="28" fill="#1b2433">Air in</text>';
    var shell = '320,190 1000,240 1000,262 320,214 230,224 190,240 170,228 210,196';
    var cover = part('cover', poly(shell, '#e9ecef') + poly(flipY(shell), '#e9ecef'));
    var fan = part('fan',
      path('M200,380 C200,350 230,340 252,346 L252,414 C230,420 200,410 200,380 Z', '#f4f1ea') +
      rect(248, 236, 22, 288, '#8fa3b8', ' rx="10"') +
      repeat(7, function (i) { return line(252, 250 + i * 43, 268, 262 + i * 43, '#3d4a5c', 3); }));
    // Compressor: blade rows getting shorter towards the back.
    var compressor = part('compressor',
      poly('300,285 520,318 520,442 300,475', '#9fb4c9') +
      repeat(8, function (i) {
        var x = 315 + i * 27, h = 92 - i * 4;
        return rect(x, 380 - h, 12, h * 2, metal, ' stroke-width="2"');
      }));
    var combustor = part('combustor',
      rect(530, 315, 130, 130, '#e0b07a', ' rx="24"') +
      ellipse(600, 380, 48, 34, hot) + ellipse(605, 380, 28, 18, '#ffd36a', ' stroke="none"') +
      repeat(2, function (i) { return line(536, 345 + i * 70, 560, 345 + i * 70, dark, 5); }));
    var turbine = part('turbine',
      poly('668,322 768,308 768,452 668,438', '#d08a52') +
      repeat(4, function (i) {
        var x = 678 + i * 22, h = 62 + i * 6;
        return rect(x, 380 - h, 12, h * 2, '#e8c39a', ' stroke-width="2"');
      }));
    var nozzle = part('nozzle',
      poly('776,306 960,330 960,430 776,454', '#b9bec6') +
      path('M776,346 L900,370 C915,375 915,385 900,390 L776,414 Z', dark) +
      repeat(3, function (i) { return path('M968,' + (345 + i * 35) + ' C1010,' + (338 + i * 35) + ' 1040,' + (352 + i * 35) + ' 1080,' + (345 + i * 35), 'none', ' stroke="' + hot + '" stroke-width="6"'); }));
    var shaft = part('shaft', rect(230, 372, 560, 16, '#3d4a5c', ' stroke-width="2"'));
    return sky + shaft + compressor + combustor + turbine + nozzle + fan + cover;
  }

  // ---------- Pin tumbler lock, cut down the middle from the side ----------
  // Pin columns and the length of each bottom (key) pin; the right key lifts every pin to the shear line (y 430).
  var PINS = [350, 440, 530, 620, 710];
  var KEY_PIN = [50, 66, 40, 60, 46];
  function spring(x, top, bottom) {
    var turns = 6, step = (bottom - top) / turns, d = 'M' + x + ',' + top;
    for (var i = 0; i < turns; i++) d += ' L' + (x + (i % 2 ? -14 : 14)) + ',' + (top + step * (i + 0.5)) + ' L' + x + ',' + (top + step * (i + 1));
    return path(d, 'none', ' stroke="#4d5866" stroke-width="5"');
  }
  // keyIn: pins lifted by the right key; otherwise they drop into the keyway and every top pin crosses the shear line.
  function pinColumn(i, keyIn) {
    var x = PINS[i], len = KEY_PIN[i];
    var keyTop = keyIn ? 430 : 510 - len;
    var driverTop = keyTop - 46;
    return {
      key: path('M' + (x - 15) + ',' + keyTop + ' L' + (x + 15) + ',' + keyTop + ' L' + (x + 15) + ',' + (keyTop + len - 10) + ' L' + x + ',' + (keyTop + len) + ' L' + (x - 15) + ',' + (keyTop + len - 10) + ' Z', '#d9a441', ' stroke-width="3"'),
      driver: rect(x - 15, driverTop, 30, 46, '#c7ccd3', ' stroke-width="3"'),
      spring: spring(x, 268, driverTop)
    };
  }
  function lockArt() {
    var up = PINS.map(function (x, i) { return pinColumn(i, true); });
    var down = PINS.map(function (x, i) { return pinColumn(i, false); });
    function pick(list, k) { return list.map(function (c) { return c[k]; }).join(''); }
    function both(k) { return layer('key', pick(up, k)) + layer('without-key', pick(down, k)); }
    var wall = '<rect width="1200" height="900" fill="#e6dccb"/>' + rect(0, 590, 1200, 310, '#b88a5a', ' stroke-width="0"');
    var housing = part('housing',
      rect(250, 250, 600, 325, '#a7adb6', ' rx="18"') +
      rect(250, 430, 600, 120, '#3a3f48', ' stroke-width="0"') +
      PINS.map(function (x) { return rect(x - 18, 262, 36, 170, '#5d6570', ' stroke-width="2"'); }).join(''));
    var plug = part('plug',
      rect(250, 430, 600, 120, '#d9a441', ' rx="10"') +
      rect(250, 456, 560, 70, '#3a3f48', ' stroke-width="2"') +
      PINS.map(function (x) { return rect(x - 17, 430, 34, 28, '#3a3f48', ' stroke-width="0"'); }).join(''));
    var shear = part('shear-line', line(250, 430, 850, 430, '#e2483d', 5) +
      shapeDash(250, 850, 430));
    var bitting = PINS.map(function (x, i) { return (x - 22) + ',' + (430 + KEY_PIN[i]) + ' ' + x + ',' + (430 + KEY_PIN[i] + 4) + ' ' + (x + 22) + ',' + (430 + KEY_PIN[i]); }).join(' ');
    var key = part('key', layer('key',
      poly('170,476 ' + bitting + ' 790,470 806,500 790,526 170,526', '#cfd6de') +
      circle(110, 500, 58, '#cfd6de') + circle(110, 500, 18, '#e6dccb')));
    var cam = part('cam', rect(850, 452, 40, 150, '#8b93a0', ' rx="8"') + rect(890, 560, 70, 40, '#8b93a0', ' rx="8"'));
    return wall + housing + plug + shear +
      part('springs', both('spring')) + part('driver-pins', both('driver')) + part('key-pins', both('key')) + key + cam;
  }
  // A white dash pattern on top of the red shear line, so the line reads as "a gap" in any colour mode.
  function shapeDash(x1, x2, y) {
    return d.shape('line', { x1: x1, y1: y, x2: x2, y2: y, stroke: '#ffffff', 'stroke-width': 2, 'stroke-dasharray': '14 10' });
  }

  // ---------- Two-stage rocket lying on its side, nose to the right, cut open ----------
  function rocketArt() {
    var white = '#f4f1ea', grey = '#c7ccd3';
    var stars = repeat(30, function (i) {
      var x = (i * 211) % 1200, y = (i * 89) % 900;
      return '<circle cx="' + x + '" cy="' + y + '" r="' + (i % 3 + 1.5) + '" fill="#fff8e9" opacity="0.7"/>';
    });
    var space = '<rect width="1200" height="900" fill="#13233f"/>' + stars;
    var flame = layer('flame',
      path('M90,370 C50,360 10,400 0,420 C10,440 50,480 90,470 Z', '#ff8a2a', ' stroke-width="0"') +
      path('M90,392 C60,392 35,410 25,420 C35,430 60,448 90,448 Z', '#ffd36a', ' stroke-width="0"'));
    var body = rect(200, 340, 420, 160, white) + rect(200, 340, 420, 160, 'none') +
      poly('620,348 650,360 650,480 620,492', grey);
    var fuel = part('fuel-tank', rect(214, 352, 180, 136, '#e7c069', ' rx="40"'));
    var oxygen = part('oxygen-tank', rect(410, 352, 196, 136, '#7cc1f0', ' rx="40"') +
      line(410, 420, 214, 420, '#5b6270', 6));
    var chamber = part('combustion-chamber', rect(156, 390, 44, 60, '#9aa3ad', ' rx="10"') + line(200, 420, 214, 420, '#5b6270', 6));
    var nozzle = part('nozzle', path('M160,400 C140,398 110,370 90,352 L90,488 C110,470 140,442 160,440 Z', '#6b717c'));
    var second = part('second-stage', rect(650, 360, 170, 120, white) +
      rect(664, 372, 66, 96, '#7cc1f0', ' rx="26"') + rect(736, 372, 70, 96, '#c4f1ff', ' rx="26"') +
      path('M650,404 C640,404 630,396 622,390 L622,450 C630,444 640,436 650,436 Z', '#6b717c', ' stroke-width="3"'));
    // A see-through shell, so the satellite shows inside it.
    var fairing = part('fairing', path('M820,345 L900,345 C950,345 990,390 990,420 C990,450 950,495 900,495 L820,495 Z', '#c7ccd3',
      ' fill-opacity="0.3" stroke="#f4f1ea" stroke-width="5"'));
    var satellite = part('satellite', rect(860, 395, 50, 50, '#d4a64a', ' stroke-width="3"') +
      rect(836, 405, 24, 30, '#4f6f9a', ' stroke-width="2"') + rect(910, 405, 24, 30, '#4f6f9a', ' stroke-width="2"') +
      line(935, 420, 955, 420, grey, 3));
    return space + flame + nozzle + chamber + body + fuel + oxygen + second + satellite + fairing;
  }

  core.add([
    {
      id: 'jet-engine',
      kind: 'mechanism',
      title: 'How a Jet Engine Works',
      kicker: 'Machines',
      intro: 'This jet engine is cut in half so you can see inside. Pull it apart to see each part, or follow the steps: suck, squeeze, bang and blow.',
      alt: 'A jet engine cut in half lengthwise, with air flowing in from the left. At the front is a tall fan with a rounded nose. Behind it the compressor gets narrower, then comes the combustion chamber with a flame inside, the turbine and the nozzle, where hot gas streams out to the right. A long shaft runs through the middle, and a smooth cover wraps around the outside.',
      viewBox: [1200, 900],
      layers: [],
      art: jetArt,
      hotspots: [
        { id: 'fan', label: 'Fan', x: 0.2, y: 0.1, tx: 0.215, ty: 0.311, shift: [-100, 250], ex: 0.13, ey: 0.5, detail: 'The fan is the giant ring of blades at the front. In an airliner engine, most of the air it pulls in flows around the middle of the engine, not through it, and that moving air gives most of the push.' },
        { id: 'compressor', label: 'Compressor', x: 0.35, y: 0.1, tx: 0.342, ty: 0.367, shift: [-40, 250], ex: 0.31, ey: 0.5, detail: 'The compressor has many rows of small spinning blades, each row a little shorter than the one before. They squeeze the air into a smaller and smaller space, which also makes it hotter.' },
        { id: 'combustor', label: 'Combustion chamber', x: 0.5, y: 0.1, tx: 0.49, ty: 0.367, shift: [10, 250], ex: 0.5, ey: 0.5, detail: 'Here fuel is sprayed into the squeezed air as a fine mist and burns all the time the engine runs. The walls are so hot that cooling air has to flow over them.' },
        { id: 'turbine', label: 'Turbine', x: 0.65, y: 0.1, tx: 0.59, ty: 0.378, shift: [60, 250], ex: 0.64, ey: 0.5, detail: 'The hot gas rushing past spins the turbine, like wind turning a windmill. Its blades have tiny holes that let out cooling air, so they do not melt.' },
        { id: 'nozzle', label: 'Nozzle', x: 0.8, y: 0.1, tx: 0.733, ty: 0.4, shift: [120, 250], ex: 0.82, ey: 0.5, detail: 'The nozzle at the back shapes the stream of hot gas as it rushes out. The cone in the middle helps the gas leave smoothly.' },
        { id: 'cover', label: 'Engine cover', x: 0.93, y: 0.1, tx: 0.75, ty: 0.271, shift: [0, -170], ex: 0.93, ey: 0.16, detail: 'The smooth cover, called the nacelle, guides air into the fan and around the engine. It also has doors that can turn the air forward to help slow the plane after landing.' },
        { id: 'shaft', label: 'Shaft', x: 0.25, y: 0.78, tx: 0.238, ty: 0.422, shift: [0, 430], ex: 0.25, ey: 0.96, detail: 'A long spinning rod called a shaft joins the turbine at the back to the fan and compressor at the front. Big engines have two or three shafts, one inside another, each spinning at its own speed.' }
      ],
      steps: [
        { id: 'suck', title: 'Suck', parts: ['fan', 'cover'], text: 'The big fan pulls in a huge gulp of air. Most of it flows around the outside of the engine, and some goes into the middle.' },
        { id: 'squeeze', title: 'Squeeze', parts: ['compressor'], text: 'Rows of spinning blades squeeze the air in the middle tighter and tighter.' },
        { id: 'bang', title: 'Bang', parts: ['combustor'], text: 'Fuel is sprayed into the squeezed air and burns, making very hot gas that rushes toward the back.' },
        { id: 'blow', title: 'Blow', parts: ['turbine', 'shaft'], text: 'The hot gas spins the turbine. The turbine turns the shaft, and the shaft spins the fan and compressor at the front, so the engine keeps itself going.' },
        { id: 'push', title: 'Push', parts: ['nozzle', 'fan'], text: 'Air and hot gas shoot out of the back. Pushing all that air backward pushes the plane forward.' }
      ],
      sources: [
        { title: 'NASA Glenn Research Center: Turbofan engine', url: 'https://www.grc.nasa.gov/www/k-12/airplane/aturbf.html' },
        { title: 'NASA Glenn Research Center: Gas turbine parts', url: 'https://www.grc.nasa.gov/www/k-12/airplane/turbparts.html' },
        { title: 'FAA: Aircraft engines (Pilot’s Handbook of Aeronautical Knowledge)', url: 'https://www.faa.gov/regulations_policies/handbooks_manuals/aviation/phak' }
      ],
      review: { status: 'pending' },
      provenance: PROVENANCE
    },
    {
      id: 'pin-lock',
      kind: 'mechanism',
      title: 'How a Lock Works',
      kicker: 'Everyday things',
      intro: 'This is the kind of lock found on many front doors, cut open from the side. Take the key out and put it back to see the pins move, then follow the steps.',
      alt: 'A door lock cut open from the side. A grey case holds five pin holes, each with a spring, a silver top pin and a gold bottom pin. Below them a gold plug holds the keyway, where a silver key with a jagged edge is pushed in from the left. A red line marks the gap between the plug and the case, and a lever called the cam hangs from the back of the plug.',
      viewBox: [1200, 900],
      layers: [{ id: 'key', label: 'Key in', on: true }],
      art: lockArt,
      hotspots: [
        { id: 'springs', label: 'Springs', x: 0.3, y: 0.12, tx: 0.292, ty: 0.34, shift: [0, -280], ex: 0.08, ey: 0.08, detail: 'Tiny springs press down on the pins, so they snap back and lock the plug again as soon as the key comes out.' },
        { id: 'driver-pins', label: 'Top pins', x: 0.45, y: 0.12, tx: 0.367, ty: 0.45, shift: [0, -230], ex: 0.08, ey: 0.2, detail: 'The top pins, called driver pins, are all the same length. When one of them pokes across the gap into the plug, the plug is jammed and cannot turn.' },
        { id: 'housing', label: 'Case', x: 0.6, y: 0.12, tx: 0.667, ty: 0.32, ex: 0.94, ey: 0.35, detail: 'The case, called the housing, stays fixed in the door. The plug sits inside it like a smaller tube inside a bigger one.' },
        { id: 'shear-line', label: 'Shear line', x: 0.75, y: 0.12, tx: 0.683, ty: 0.478, ex: 0.94, ey: 0.5, detail: 'The shear line is the thin gap between the plug, which turns, and the case, which does not. The lock opens only when no pin crosses it.' },
        { id: 'key', label: 'Key', x: 0.15, y: 0.85, tx: 0.092, ty: 0.556, layer: 'key', shift: [0, 330], ex: 0.08, ey: 0.92, detail: 'The jagged edge of the key is its secret code. Each dip is cut to its own depth, so it lifts each pin to just the right height.' },
        { id: 'key-pins', label: 'Bottom pins', x: 0.4, y: 0.85, tx: 0.442, ty: 0.51, shift: [0, 165], ex: 0.08, ey: 0.7, detail: 'The bottom pins, called key pins, touch the key. They come in different lengths to match the cuts of the right key.' },
        { id: 'plug', label: 'Plug', x: 0.6, y: 0.85, tx: 0.692, ty: 0.6, shift: [0, 250], ex: 0.94, ey: 0.78, detail: 'The plug is the part that turns. The key slides into a slot in it called the keyway.' },
        { id: 'cam', label: 'Cam', x: 0.8, y: 0.85, tx: 0.733, ty: 0.65, shift: [60, 250], ex: 0.94, ey: 0.94, detail: 'The cam is a lever on the back of the plug. When the plug turns, the cam turns with it and slides the bolt in or out of the door frame.' }
      ],
      steps: [
        { id: 'locked', title: 'Locked', parts: ['springs', 'driver-pins', 'shear-line'], layers: { key: false }, text: 'With no key, the springs push the pins down. The top pins poke across the gap between the plug and the case, so the plug cannot turn.' },
        { id: 'key-in', title: 'Key in', parts: ['key', 'key-pins'], layers: { key: true }, text: 'Pushing the key in lifts every pin. The bumps and dips on the key lift each one by a different amount.' },
        { id: 'line-up', title: 'Line up', parts: ['key-pins', 'driver-pins', 'shear-line'], layers: { key: true }, text: 'With the right key, the break between each bottom pin and top pin lines up exactly with the gap. No pin crosses it now.' },
        { id: 'turn', title: 'Turn', parts: ['plug', 'cam'], layers: { key: true }, text: 'Now the key can turn the plug. The cam on the back turns too and pulls the bolt back, so the door can open. A wrong key leaves a pin across the gap, and the plug stays stuck.' }
      ],
      sources: [
        { title: 'Encyclopaedia Britannica: Lock', url: 'https://www.britannica.com/technology/lock-security-device' },
        { title: 'Wikipedia: Pin tumbler lock', url: 'https://en.wikipedia.org/wiki/Pin_tumbler_lock' }
      ],
      review: { status: 'pending' },
      provenance: PROVENANCE
    },
    {
      id: 'rocket-stages',
      kind: 'mechanism',
      title: 'How a Rocket Works',
      kicker: 'Space',
      intro: 'This rocket is lying on its side and cut open. Fire the engine, pull the rocket apart, or follow the steps from launch to the satellite floating free.',
      alt: 'A two-stage rocket lying on its side against a starry sky, nose to the right. On the left a bell-shaped nozzle and the combustion chamber, then the white first stage cut open to show a yellow fuel tank and a blue liquid oxygen tank. Next comes the smaller second stage with its own tanks and engine, and a see-through nose cone at the front with a gold satellite inside.',
      viewBox: [1200, 900],
      layers: [{ id: 'flame', label: 'Engine on', on: false }],
      art: rocketArt,
      hotspots: [
        { id: 'nozzle', label: 'Nozzle', x: 0.08, y: 0.18, tx: 0.104, ty: 0.411, shift: [-50, 0], ex: 0.06, ey: 0.3, detail: 'The bell-shaped nozzle speeds up the hot gas as it leaves the engine, turning the heat and pressure into a fast, straight jet.' },
        { id: 'combustion-chamber', label: 'Combustion chamber', x: 0.15, y: 0.8, tx: 0.147, ty: 0.467, detail: 'Fuel and liquid oxygen meet and burn here. In many rocket engines, the very cold fuel flows through pipes in the chamber walls first, cooling them before it is burned.' },
        { id: 'fuel-tank', label: 'Fuel tank', x: 0.28, y: 0.18, tx: 0.25, ty: 0.467, shift: [0, 240], ex: 0.28, ey: 0.92, detail: 'This tank holds the fuel. Some rockets burn a kind of kerosene, and others burn liquid hydrogen, which must be kept colder than minus 250 degrees Celsius.' },
        { id: 'oxygen-tank', label: 'Oxygen tank', x: 0.45, y: 0.18, tx: 0.433, ty: 0.467, shift: [0, 240], ex: 0.48, ey: 0.92, detail: 'Fire needs oxygen, and there is no air in space, so a rocket carries its own. The oxygen is chilled to about minus 183 degrees Celsius until it turns into a liquid.' },
        { id: 'second-stage', label: 'Second stage', x: 0.62, y: 0.18, tx: 0.613, ty: 0.444, shift: [70, 0], ex: 0.62, ey: 0.18, detail: 'The second stage is a smaller rocket stacked on top of the first, with its own tanks and its own engine. It takes over high up, where the air is very thin.' },
        { id: 'fairing', label: 'Nose cone', x: 0.8, y: 0.18, tx: 0.775, ty: 0.4, shift: [190, -200], ex: 0.8, ey: 0.1, detail: 'The nose cone, called the fairing, protects the satellite from the rushing air during launch. Once the rocket is above most of the air, it splits in two and falls away.' },
        { id: 'satellite', label: 'Satellite', x: 0.75, y: 0.8, tx: 0.738, ty: 0.467, shift: [140, 0], detail: 'The satellite is the cargo. Everything else in the rocket is there to carry this small part into space.' }
      ],
      steps: [
        { id: 'fuel', title: 'Fuel and oxygen', parts: ['fuel-tank', 'oxygen-tank'], layers: { flame: false }, text: 'Pumps send fuel and liquid oxygen from the two tanks to the engine. Fire needs oxygen, and there is no air in space, so the rocket brings its own.' },
        { id: 'burn', title: 'Burn', parts: ['combustion-chamber'], layers: { flame: true }, text: 'In the combustion chamber the fuel and oxygen burn, making a huge amount of very hot gas.' },
        { id: 'push', title: 'Push', parts: ['nozzle'], layers: { flame: true }, text: 'The nozzle lets the gas rush out backward very fast. Pushing the gas backward pushes the rocket forward, so a rocket works even in empty space.' },
        { id: 'stage', title: 'Drop a stage', parts: ['second-stage'], layers: { flame: false }, text: 'When the first stage runs out of fuel, it drops away. The rocket is much lighter now, and the second stage starts its own engine.' },
        { id: 'release', title: 'Set it free', parts: ['fairing', 'satellite'], layers: { flame: false }, text: 'High above the air, the nose cone splits open and falls away, and the satellite is set free.' }
      ],
      sources: [
        { title: 'NASA Glenn Research Center: Rocket parts', url: 'https://www.grc.nasa.gov/www/k-12/rocket/rockpart.html' },
        { title: 'NASA Glenn Research Center: Liquid rocket engine', url: 'https://www.grc.nasa.gov/www/k-12/airplane/lrockth.html' },
        { title: 'NASA Glenn Research Center: Newton’s third law of motion', url: 'https://www.grc.nasa.gov/www/k-12/airplane/newton3.html' }
      ],
      review: { status: 'pending' },
      provenance: PROVENANCE
    }
  ]);
})(typeof window !== 'undefined' ? window : globalThis);
