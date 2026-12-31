// node --test scripts/network-status.test.mjs
// Pure helpers of the connection status pill (dist/network-status.js).
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';

const net = createRequire(import.meta.url)('../dist/network-status.js');
const origin = 'https://atlas.invalid';

test('no connection, or a probe that gets no answer, means offline', () => {
  assert.equal(net.classify({online: false}), 'offline');
  assert.equal(net.classify({online: true, probe: 'fail'}), 'offline');
  assert.equal(net.classify({online: false, probe: 'ok', probeMs: 10}), 'offline');
});

test('a slow probe, a 2G connection or repeated slow loads mean slow internet', () => {
  assert.equal(net.classify({online: true, probe: 'ok', probeMs: net.SLOW_PROBE}), 'slow');
  assert.equal(net.classify({online: true, effectiveType: '2g'}), 'slow');
  assert.equal(net.classify({online: true, effectiveType: 'slow-2g'}), 'slow');
  assert.equal(net.classify({online: true, slowLoads: 2}), 'slow');
});

test('anything else is online', () => {
  assert.equal(net.classify({}), 'online');
  assert.equal(net.classify({online: true, probe: 'ok', probeMs: 300, effectiveType: '4g', slowLoads: 1}), 'online');
});

test('every state the pill shows has a label and an explanation', () => {
  for (const state of ['offline', 'slow', 'back']) {
    const info = net.message(state);
    assert.ok(info.label && info.text && info.icon, state);
  }
  assert.equal(net.message('online'), null);
});

test('only the atlas pictures and recordings get the offline treatment', () => {
  assert.equal(net.isAtlasMedia('/media/cards/a.webp', origin), true);
  assert.equal(net.isAtlasMedia('media/cards/a.webp', origin), true);
  assert.equal(net.isAtlasMedia(origin + '/audio/a.mp3', origin), true);
  assert.equal(net.isAtlasMedia('/icons/atlas-192.png', origin), false);
  assert.equal(net.isAtlasMedia('https://elsewhere.invalid/media/a.webp', origin), false);
  assert.equal(net.isAtlasMedia('data:image/svg+xml,x', origin), false);
  assert.equal(net.isAtlasMedia('', origin), false);
  assert.equal(net.isAtlasMedia(null, origin), false);
});

test('slow loads older than the window are forgotten', () => {
  assert.deepEqual(net.recentLoads([1000, 50000, 70000], 100000), [50000, 70000]);
});

test('only a slow download counts as a slow load, not queueing, server time or a big file', () => {
  const entry = (responseStart, responseEnd, encodedBodySize) => ({startTime: 0, duration: responseEnd, responseStart, responseEnd, encodedBodySize});
  assert.equal(net.isSlowLoad(entry(200, 8200, 80000)), true);
  assert.equal(net.isSlowLoad(entry(8000, 8200, 80000)), false, 'waited in line');
  assert.equal(net.isSlowLoad(entry(200, 8200, 8000000)), false, 'large but fast');
  assert.equal(net.isSlowLoad(entry(0, 8200, 0)), false, 'no timing detail');
});

test('the opening screen knows how many files the page loads', () => {
  const html = readFileSync(new URL('../dist/index.html', import.meta.url), 'utf8');
  const files = html.match(/<script src="|<link rel="stylesheet" href="/g).length;
  assert.equal(Number(/id="atlas-loading" data-files="(\d+)"/.exec(html)[1]), files, 'update data-files in dist/index.html');
});

test('loading spinners never restyle a badge that buttons and pictures draw with ::after', () => {
  const css = readFileSync(new URL('../dist/network-status.css', import.meta.url), 'utf8');
  assert.doesNotMatch(css, /::(?:after|before)/);
});
