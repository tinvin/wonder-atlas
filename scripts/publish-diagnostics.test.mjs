import test from 'node:test';
import assert from 'node:assert/strict';
import {ActionsRequestError, requestReference, commandDetail, errorDetail, failureReason, newerReasons} from './publish-diagnostics.mjs';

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

const at = (error, frame) => Object.assign(error, {stack: error.name + ': ' + error.message + '\n    at clips (file:///home/runner/work/wonder-atlas/wonder-atlas/' + frame + ':15)'});

test('publisher failures get a specific category instead of unexpected', () => {
  assert.equal(failureReason(new Error('Publishing API returned HTTP 500.')), 'api_error');
  assert.equal(failureReason(new Error('Workflow identity unavailable.')), 'identity_unavailable');
  assert.equal(failureReason(Object.assign(new TypeError('fetch failed'), {cause: {code: 'ECONNRESET'}})), 'network_error');
  assert.equal(failureReason(Object.assign(new Error('ENOENT: no such file, open /tmp/x/secret.mp3'), {code: 'ENOENT'})), 'file_missing');
  assert.equal(failureReason(Object.assign(new Error('x'), {name: 'TimeoutError'})), 'timeout');
  assert.equal(failureReason(new Error('Some submitted images could not be prepared.')), 'image_preparation');
  assert.equal(failureReason(new Error('Recorded story is outside the approved pacing.')), 'narration_pacing');
  assert.equal(failureReason(new Error('Use the release ID you reviewed as expected. The active release changed or is unavailable.')), 'release_changed');
  assert.equal(failureReason(new Error('The release changed before the published bundle could be verified.')), 'release_changed');
  assert.equal(failureReason(new Error('anything else')), 'unexpected');
  assert.ok(newerReasons.has('network_error') && !newerReasons.has('unexpected'));
});

test('the log detail names status, code, class and location but never the message', () => {
  assert.equal(errorDetail(at(new Error('Publishing API returned HTTP 413.'), 'scripts/atlas-actions-publish.mjs:93')),
    'HTTP 413, at scripts/atlas-actions-publish.mjs:93');
  const missing = at(Object.assign(new Error('ENOENT: open /tmp/run/secret-story.mp3'), {code: 'ENOENT'}), 'scripts/atlas-actions-publish.mjs:93');
  const detail = errorDetail(missing);
  assert.equal(detail, 'ENOENT, at scripts/atlas-actions-publish.mjs:93');
  assert.doesNotMatch(detail, /secret/);
  assert.equal(errorDetail(at(new SyntaxError('Unexpected token < in "secret"'), 'scripts/x.mjs:4')), 'SyntaxError, at scripts/x.mjs:4');
  assert.equal(errorDetail(new Error('a named place')).includes('place'), false);
  assert.equal(errorDetail(failed('TypeError: fetch failed')), 'network error');
});

test('workflow errors include safe operation and request reference', () => {
  const id = 'b08cdd8d-a01c-4e93-a2ed-2dc160f6d533';
  const response = new Response('private response', {status: 503, headers: {'x-atlas-request-id': id}});
  const failure = new ActionsRequestError('Publishing API returned HTTP 503.', 'queue/job/progress', 'POST', response);
  assert.equal(failureReason(failure), 'api_error');
  assert.match(errorDetail(failure), /POST queue\/job\/progress HTTP 503 \(Atlas request /);
  assert.doesNotMatch(errorDetail(failure), /private response/);
  assert.equal(requestReference(new Response('', {headers: {'x-atlas-request-id': 'private key'}})), '');
});

test('catalog merge rule failures are invalid input and log the rule, not the item', () => {
  const error = at(new Error('Card is already on another shelf: secret-card-id'), 'scripts/atlas-content-delta.mjs:93');
  assert.equal(failureReason(error), 'invalid_input');
  const detail = errorDetail(error);
  assert.equal(detail, 'card ID already live on another shelf, at scripts/atlas-content-delta.mjs:93');
  assert.doesNotMatch(detail, /secret/);
  assert.equal(failureReason(new Error('No matching section and shelf for x')), 'invalid_input');
});
