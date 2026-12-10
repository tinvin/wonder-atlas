#!/usr/bin/env node
// Renders Learn to Read book art from SVG (the authoring format) to WebP, the format the
// browser release accepts for /media/ assets. Writes <name>.webp beside each <name>.svg in
// $READING_SRC/books/art and skips pictures whose WebP is newer than the SVG.
// Usage: READING_SRC=/private/reading node scripts/reading-art.mjs [--force]
import { readdirSync, readFileSync, writeFileSync, statSync, existsSync } from 'node:fs';
import { join, resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const SRC = process.env.READING_SRC ? resolve(process.env.READING_SRC) : join(ROOT, 'reading');
const ART = join(SRC, 'books', 'art');
const WIDTH = 800, QUALITY = 0.82;

const force = process.argv.includes('--force');
const todo = readdirSync(ART).filter(f => f.endsWith('.svg')).filter(f => {
  const out = join(ART, f.replace(/\.svg$/, '.webp'));
  return force || !existsSync(out) || statSync(out).mtimeMs < statSync(join(ART, f)).mtimeMs;
});
if (!todo.length) { console.log('Book art is up to date.'); process.exit(0); }

const { chromium } = createRequire(import.meta.url)('playwright'); // preinstalled globally or as a dev dependency
const browser = await chromium.launch();
const page = await browser.newPage();
await page.setContent('<!doctype html><title>art</title>');
for (const f of todo) {
  const svg = readFileSync(join(ART, f), 'utf8');
  const data = await page.evaluate(async ({ svg, width, quality }) => {
    const img = new Image();
    img.src = 'data:image/svg+xml;base64,' + btoa(unescape(encodeURIComponent(svg)));
    await img.decode();
    const ratio = (img.naturalHeight || 300) / (img.naturalWidth || 400);
    const canvas = Object.assign(document.createElement('canvas'), { width, height: Math.round(width * ratio) });
    canvas.getContext('2d').drawImage(img, 0, 0, canvas.width, canvas.height);
    return canvas.toDataURL('image/webp', quality);
  }, { svg, width: WIDTH, quality: QUALITY });
  if (!data.startsWith('data:image/webp;base64,')) throw new Error('WebP encoding failed for ' + f);
  writeFileSync(join(ART, f.replace(/\.svg$/, '.webp')), Buffer.from(data.split(',')[1], 'base64'));
}
await browser.close();
console.log(`Rendered ${todo.length} picture(s) to WebP.`);
