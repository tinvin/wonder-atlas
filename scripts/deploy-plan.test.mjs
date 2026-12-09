import test from 'node:test';
import assert from 'node:assert/strict';
import { isSource, plan } from './deploy-plan.mjs';

const idle = { active: false, lastFinished: null };
const base = { live: 'a'.repeat(40), head: 'b'.repeat(40), runs: idle };

test('generated files, roadmap and notes are not source', () => {
  for (const f of ['dist/atlas-content.js', 'content/sections/x.json', 'content/narration-lock.json', 'roadmap/INDEX.md', 'CONTENT.md', 'briefs/story.md'])
    assert.equal(isSource(f), false, f);
  for (const f of ['content/stories/x.md', 'content/packs/y.md', 'content/story-reviews/x.json', 'scripts/ship.mjs', 'package.json', '.github/workflows/atlas-content.yml'])
    assert.equal(isSource(f), true, f);
});

test('deploys one batch when source changed', () => {
  const d = plan({ ...base, changed: () => ['content/stories/x.md', 'content/packs/y.md', 'roadmap/stories/x.json'] });
  assert.equal(d.due, true);
  assert.deepEqual(d.files, ['content/stories/x.md', 'content/packs/y.md']);
});

test('CI-generated commits never schedule another deploy', () => {
  assert.equal(plan({ ...base, changed: () => ['dist/audio/x.mp3', 'content/build-cache.json', 'roadmap/INDEX.md'] }).due, false);
});

test('skips when live is main, unknown, or a deploy is running', () => {
  const changed = () => ['content/stories/x.md'];
  assert.equal(plan({ ...base, live: base.head, changed }).due, false);
  assert.equal(plan({ ...base, live: null, changed }).due, false);
  assert.equal(plan({ ...base, runs: { active: true, lastFinished: null }, changed }).due, false);
});

test('does not retry a failed deploy until source changes', () => {
  const failed = { active: false, lastFinished: { sha: 'c'.repeat(40), conclusion: 'failure' } };
  const files = { [`${'a'.repeat(40)}`]: ['content/stories/x.md'], [`${'c'.repeat(40)}`]: ['dist/audio/x.mp3'] };
  assert.equal(plan({ ...base, runs: failed, changed: from => files[from] }).due, false);
  files['c'.repeat(40)] = ['content/stories/fix.md'];
  assert.equal(plan({ ...base, runs: failed, changed: from => files[from] }).due, true);
});

test('an uncomparable range deploys main', () => {
  assert.equal(plan({ ...base, changed: () => null }).due, true);
});
