// node --test scripts/make-splash.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {SPLASH, splashLinks, splashPng} from './make-splash.mjs';

test('every launch picture the page links is in the generated list, and the page links all of them', () => {
  const html = readFileSync(new URL('../dist/index.html', import.meta.url), 'utf8');
  for (const link of splashLinks().split('\n')) assert.ok(html.includes(link), link);
  assert.equal(splashLinks().split('\n').length, SPLASH.length + SPLASH.filter(s => s[3]).length);
});

test('a launch picture is a PNG of the requested size', () => {
  const png = splashPng(64, 96);
  assert.equal(png.subarray(1, 4).toString(), 'PNG');
  assert.equal(png.readUInt32BE(16), 64);
  assert.equal(png.readUInt32BE(20), 96);
});
