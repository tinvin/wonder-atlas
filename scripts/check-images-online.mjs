#!/usr/bin/env node
// Preflight: does every picture URL in a pack or story point at a real picture? Seconds here
// instead of a failed 10–25 minute CI build. Reads only the first bytes of each picture.
//
//   node scripts/check-images-online.mjs content/packs/<file>.md   (or content/stories/<id>.md)
//
// ERROR (fix it): the file doesn't exist (404/410), or the URL is a web page, not a picture.
// warning (ship anyway): the site refused or rate-limited this machine (403/429/5xx, timeout).
// CI downloads from a different address and isn't affected by those.
import './use-proxy.mjs';
import { fileURLToPath } from 'node:url';
import { resolve } from 'node:path';
import { readPack, readStory } from './sources.mjs';
import { commonsName, commonsThumb } from './wikimedia.mjs';

const headers = { 'User-Agent': 'WonderAtlas/1.1 (https://dj-wonder-atlas.vinm286.chatgpt.site/)', Range: 'bytes=0-2047' };

// Pictures to download for a pack (cards with image.download) or a story (scenes with image:).
export function pictureUrls(file) {
  if (/content\/stories\//.test(file)) {
    return readStory(file).scenes.filter(s => s.image?.url).map(s => ({ where: s.title, url: s.image.url }));
  }
  const urls = [];
  for (const section of readPack(file).pack.sections) for (const shelf of section.shelves) for (const card of shelf.cards) {
    if (typeof card.image?.download === 'string') urls.push({ where: card.id ?? card.title, url: card.image.download });
  }
  return urls;
}

async function probe(url) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 20000);
  try {
    const r = await fetch(url, { headers, signal: controller.signal, redirect: 'follow' });
    controller.abort(); // headers are enough
    return { status: r.status, type: r.headers.get('content-type') || '' };
  } catch (error) {
    return { status: 0, type: '', error: error.name === 'AbortError' ? 'timed out' : error.message };
  } finally { clearTimeout(timer); }
}

async function commonsExists(name) {
  const q = new URLSearchParams({ action: 'query', format: 'json', formatversion: '2', titles: 'File:' + name.replaceAll('_', ' ') });
  try {
    const r = await fetch('https://commons.wikimedia.org/w/api.php?' + q, { headers: { 'User-Agent': headers['User-Agent'] }, signal: AbortSignal.timeout(15000) });
    if (!r.ok) return null;
    const page = (await r.json()).query?.pages?.[0];
    return page ? !page.missing : null;
  } catch { return null; }
}

export async function checkUrl(url) {
  const name = commonsName(url);
  if (name) {
    // Every usable Commons picture has a 120px copy, served without the rate-limited API.
    const { status, type } = await probe(commonsThumb(name, 120));
    if (status >= 200 && status < 300 && type.startsWith('image/')) return { ok: true };
    if (status === 404) {
      if (await commonsExists(name)) return { ok: true };
      return { error: `Wikimedia Commons has no file named "${name}" (the name was probably guessed). Copy a real one from npm run images:find.` };
    }
    return { warning: `Commons answered ${status || 'nothing'}; not verified here` };
  }
  const { status, type, error } = await probe(url);
  if (status >= 200 && status < 300) {
    if (/text\/html/i.test(type)) return { error: 'is a web page, not a picture. Use the direct picture address, or a Commons File: page.' };
    if (type && !type.startsWith('image/') && !/octet-stream/.test(type)) return { warning: `answered ${type}, not an image type` };
    return { ok: true };
  }
  if (status === 404 || status === 410) return { error: `HTTP ${status}: no picture at this address.` };
  return { warning: `${error || 'HTTP ' + status}; not verified here` };
}

export async function checkPictures(file, { concurrency = 4 } = {}) {
  const items = pictureUrls(file);
  const results = new Array(items.length);
  let next = 0;
  await Promise.all(Array.from({ length: Math.min(concurrency, items.length) }, async () => {
    while (next < items.length) { const i = next++; results[i] = { ...items[i], ...(await checkUrl(items[i].url)) }; }
  }));
  return results;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const files = process.argv.slice(2);
  if (!files.length) { console.error('Usage: node scripts/check-images-online.mjs <pack or story file>...'); process.exit(2); }
  let errors = 0;
  for (const file of files) {
    const results = await checkPictures(file);
    for (const r of results) {
      if (r.error) { errors++; console.log(`  ERROR   ${r.where}: ${r.url} ${r.error}`); }
      else if (r.warning) console.log(`  warning ${r.where}: ${r.url} ${r.warning}`);
    }
    console.log(`${file}: ${results.length} picture URL(s), ${results.filter(r => r.error).length} broken, ${results.filter(r => r.warning).length} unverified.`);
  }
  process.exitCode = errors ? 1 : 0;
}
