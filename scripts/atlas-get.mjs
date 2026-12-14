#!/usr/bin/env node
// Download a live site file (story data, card data, a picture, a narration clip) the
// way content agents should: through the content API, with the agent credential.
// The bare site paths (/stories-data.js, /media/...) sit behind the reader passcode
// and answer 401 "Unlock Wonder Atlas first." to every script, whatever its token.
import './use-proxy.mjs';
import {mkdir, writeFile} from 'node:fs/promises';
import {dirname, resolve} from 'node:path';
import {client} from './atlas-storage.mjs';

const usage = 'npm run atlas:get -- <site-path> [output-file]\n' +
  'Examples:\n' +
  '  npm run atlas:get -- /stories-data.js <private>/stories-data.js\n' +
  '  npm run atlas:get -- /media/some-picture.jpg <private>/media/some-picture.jpg\n' +
  'Without an output file the text is written to stdout.';

export function sitePath(value) {
  let path = String(value ?? '').trim();
  if (!path) return null;
  if (/^https?:\/\//i.test(path)) {
    const url = new URL(path);
    path = url.searchParams.get('path') ?? url.pathname;
  }
  path = path.replace(/^\/?api\/atlas-content\/browser-preview\?path=/, '');
  try { path = decodeURIComponent(path); } catch {}
  return '/' + path.replace(/^\/+/, '');
}

if (import.meta.url === new URL(process.argv[1], 'file:').href) {
  const args = process.argv.slice(2);
  try {
    if (!args.length || args.length > 2 || args.some(arg => arg.startsWith('-'))) {
      console.log(usage);
      process.exitCode = args.length && !args.includes('--help') && !args.includes('-h') ? 1 : 0;
    } else {
      const path = sitePath(args[0]);
      if (!path) throw new Error(usage);
      const request = client(process.env.ATLAS_SITE_ORIGIN, process.env.ATLAS_CONTENT_TOKEN);
      const response = await request('browser-preview?path=' + encodeURIComponent(path), {missing: true});
      if (!response) throw new Error('Not in the live release: ' + path);
      const bytes = Buffer.from(await response.arrayBuffer());
      if (args[1]) {
        const out = resolve(args[1]);
        await mkdir(dirname(out), {recursive: true, mode: 0o700});
        await writeFile(out, bytes, {mode: 0o600});
        console.error('Saved ' + path + ' (' + bytes.length + ' bytes) to ' + out);
      } else process.stdout.write(bytes);
    }
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}
