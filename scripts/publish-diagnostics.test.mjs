import test from 'node:test';
import assert from 'node:assert/strict';
import {commandDetail} from './publish-diagnostics.mjs';

const failed = stderr => Object.assign(new Error('Command failed'), {stderr: Buffer.from(stderr)});

test('a failed picture download names the scene and status, never the address', () => {
  const detail = commandDetail(failed('Error: scene 07: some-story: story image HTTP 403 for https://images.example.org/secret-name.jpg\n    at file:///x.mjs:1'));
  assert.equal(detail, 'scene 07: HTTP 403');
});

test('other command failures map to fixed phrases', () => {
  assert.equal(commandDetail(failed('Error: scene 3: s: https://example.org/page is a web page, not a picture.')), 'scene 3: web page instead of a picture');
  assert.equal(commandDetail(failed('Error: scene 12: s: could not read the picture at https://example.org/a.jpg (Invalid data)')), 'scene 12: unreadable picture');
  assert.equal(commandDetail(failed('TypeError: fetch failed\n  cause: Error: getaddrinfo ENOTFOUND example.org')), 'network error');
  assert.equal(commandDetail(failed('DOMException [TimeoutError]: The operation was aborted due to timeout')), 'download timeout');
});

test('unknown output and non-command errors add nothing', () => {
  assert.equal(commandDetail(failed('Something about a named place went wrong')), '');
  assert.equal(commandDetail(new Error('HTTP 500')), '');
});
