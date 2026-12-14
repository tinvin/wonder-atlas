// node scripts/make-splash.mjs
// Writes the iPhone and iPad launch pictures (dist/icons/splash-<width>x<height>.png): the atlas
// navy with the gold star mark. iOS shows them while the installed app starts, before any page code
// runs. The pictures are binaries, so they stay out of Git like the other icons (see OWNER-INBOX.md).
import {mkdirSync, writeFileSync} from 'node:fs';
import {deflateSync} from 'node:zlib';

// [width, height, pixel ratio, iPad]. Phones link a portrait picture; iPads link portrait and landscape.
export const SPLASH = [
  [1320,2868,3],[1206,2622,3],[1290,2796,3],[1179,2556,3],[1284,2778,3],[1170,2532,3],[1125,2436,3],
  [1242,2688,3],[828,1792,2],[1242,2208,3],[750,1334,2],[640,1136,2],
  [2064,2752,2,true],[2048,2732,2,true],[1668,2420,2,true],[1668,2388,2,true],[1668,2224,2,true],
  [1640,2360,2,true],[1620,2160,2,true],[1536,2048,2,true],[1488,2266,2,true]
];
// The <link> tags for index.html, so the list and the pictures cannot drift apart.
export function splashLinks() {
  return SPLASH.flatMap(([w, h, ratio, ipad]) => (ipad ? [false, true] : [false]).map(land => {
    const [pw, ph] = land ? [h, w] : [w, h];
    return '<link rel="apple-touch-startup-image" media="(device-width:'+(w/ratio)+'px) and (device-height:'+(h/ratio)+'px) and (-webkit-device-pixel-ratio:'+ratio+') and (orientation:'+(land?'landscape':'portrait')+')" href="/icons/splash-'+pw+'x'+ph+'.png">';
  })).join('\n');
}
const BG = [11,19,32], GOLD = [255,209,131];

const table = new Uint32Array(256).map((_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c >>> 0; });
function crc(buffer) { let c = 0xffffffff; for (const b of buffer) c = table[(c ^ b) & 255] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; }
function chunk(type, data) {
  const out = Buffer.alloc(12 + data.length);
  out.writeUInt32BE(data.length, 0); out.write(type, 4, 'ascii'); data.copy(out, 8);
  out.writeUInt32BE(crc(out.subarray(4, 8 + data.length)), 8 + data.length);
  return out;
}

// A four-pointed star: |x|^p + |y|^p <= r^p with p < 1 gives the concave sides.
function inStar(dx, dy, r) {
  const p = 0.62;
  return Math.pow(Math.abs(dx) / r, p) + Math.pow(Math.abs(dy) / r, p) <= 1;
}

export function splashPng(width, height) {
  const r = Math.min(width, height) * 0.1, cx = width / 2, cy = height / 2;
  const rows = [];
  for (let y = 0; y < height; y++) {
    const row = Buffer.alloc(1 + width * 3); // filter byte 0
    for (let x = 0; x < width; x++) {
      let cover = 0;
      if (Math.abs(x - cx) < r + 1 && Math.abs(y - cy) < r + 1) {
        for (let sy = 0; sy < 3; sy++) for (let sx = 0; sx < 3; sx++) {
          if (inStar(x + (sx + .5) / 3 - cx, y + (sy + .5) / 3 - cy, r)) cover++;
        }
      }
      const a = cover / 9;
      for (let c = 0; c < 3; c++) row[1 + x * 3 + c] = Math.round(BG[c] + (GOLD[c] - BG[c]) * a);
    }
    rows.push(row);
  }
  const header = Buffer.alloc(13);
  header.writeUInt32BE(width, 0); header.writeUInt32BE(height, 4); header[8] = 8; header[9] = 2;
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', header),
    chunk('IDAT', deflateSync(Buffer.concat(rows), {level: 9})), chunk('IEND', Buffer.alloc(0))]);
}

if (process.argv[1] && import.meta.url === new URL('file://' + process.argv[1]).href) {
  mkdirSync('dist/icons', {recursive: true});
  const sizes = new Set();
  for (const [w, h, , ipad] of SPLASH) { sizes.add(w + 'x' + h); if (ipad) sizes.add(h + 'x' + w); }
  for (const size of sizes) {
    const [w, h] = size.split('x').map(Number);
    writeFileSync('dist/icons/splash-' + size + '.png', splashPng(w, h));
  }
  console.log('wrote', sizes.size, 'launch pictures to dist/icons');
}
