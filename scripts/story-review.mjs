#!/usr/bin/env node
// Visual review gate for illustrated stories. A story is published only when someone has looked
// at every picture next to its scene and approved exactly this text and these pictures.
//
//   npm run stories:review -- sheet <id>                 download the pictures, make the review sheet
//   npm run stories:review -- approve <id> --by "<model or name>" [--note "..."]
//   npm run stories:review -- check                      (CI) every published story is approved
//
// Any later change to a scene's title, text, alt text or picture voids the approval, so a merge
// that drops a fix, or a picture swapped after review, fails the build until it is reviewed again.
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync, realpathSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import { join, basename } from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadStories, storyFiles, readStory } from './sources.mjs';
import { checkStory, knownWorlds } from './check-stories.mjs';

const REVIEWS = 'content/story-reviews';
const sha = text => createHash('sha256').update(text).digest('hex');

// What a viewer sees and hears: scene titles, narration, alt text and the picture used.
export function storyFingerprint(story) {
  return sha(JSON.stringify({
    title: story.title,
    scenes: story.scenes.map(s => [s.title, s.text, s.image.alt, s.image.url || s.image.localSource || s.image.file])
  })).slice(0, 16);
}

export function reviewProblems(stories = loadStories(), dir = REVIEWS) {
  const legacy = existsSync(`${dir}/legacy.json`) ? JSON.parse(readFileSync(`${dir}/legacy.json`, 'utf8')).stories : {};
  const problems = [];
  for (const story of stories) {
    const print = storyFingerprint(story);
    if (legacy[story.id] === print) continue;
    const file = `${dir}/${story.id}.json`;
    const review = existsSync(file) ? JSON.parse(readFileSync(file, 'utf8')) : null;
    if (review?.fingerprint === print && review.approved === true) continue;
    problems.push(`${story.id}: ${review ? 'changed since its visual review' : 'has no visual review'}. ` +
      `Run "npm run stories:review -- sheet ${story.id}", look at every picture, fix mismatches, then ` +
      `"npm run stories:review -- approve ${story.id} --by <your model or name>". Or mark it "draft: true" to keep it unpublished.`);
  }
  return problems;
}

function find(id) {
  const file = storyFiles().find(f => basename(f).replace(/\.(?:md|json)$/, '') === id);
  if (!file) throw Error(`No story file for "${id}" in content/stories/.`);
  return readStory(file);
}

function sheet(id, out) {
  const story = find(id);
  try { execFileSync('node', [fileURLToPath(new URL('./story-images.mjs', import.meta.url)), '--include-drafts', id], { stdio: ['ignore', 'inherit', 'pipe'] }); }
  catch (e) { console.log('Some pictures could not be fetched: ' + String(e.stderr || '').split('\n').find(l => /Error:/.test(l))?.replace(/^.*Error: /, '')); }
  const missing = [];
  const work = mkdtempSync(join(tmpdir(), 'story-review-'));
  try {
    story.scenes.forEach((scene, i) => {
      const label = `drawtext=text='${i + 1}':x=6:y=4:fontsize=30:fontcolor=yellow:box=1:boxcolor=black@0.7:boxborderw=4`;
      const have = existsSync('dist/' + scene.image.file);
      if (!have) missing.push(i + 1);
      execFileSync('ffmpeg', ['-v', 'error', '-y', ...(have ? ['-i', 'dist/' + scene.image.file] : ['-f', 'lavfi', '-i', 'color=gray:s=360x270']), '-frames:v', '1', '-vf',
        `format=rgb24,scale=360:270:force_original_aspect_ratio=decrease,pad=360:270:(ow-iw)/2:(oh-ih)/2:color=gray,${label}`,
        join(work, String(i).padStart(3, '0') + '.jpg')]);
    });
    const rows = Math.ceil(story.scenes.length / 5);
    execFileSync('ffmpeg', ['-v', 'error', '-y', '-framerate', '1', '-i', join(work, '%03d.jpg'), '-vf',
      `tile=5x${rows}:padding=4:color=white`, '-frames:v', '1', '-q:v', '4', out]);
  } finally { rmSync(work, { recursive: true, force: true }); }
  console.log(`\nReview sheet: ${out}\nOpen it and check each numbered picture against its scene below:\n`);
  if (missing.length) console.log(`Gray tiles ${missing.join(', ')}: those pictures didn't download, so the story can't be approved yet. Check those image: links, or run the sheet again in a few minutes.\n`);
  story.scenes.forEach((s, i) => console.log(`${i + 1}. ${s.title}\n   alt: ${s.image.alt}\n   says: ${s.text.split(/\s+/).slice(0, 28).join(' ')}…\n`));
  console.log(`For each picture ask: does it show what this scene says and what the alt text claims? Is it clear,
not blank, not a near-duplicate of another picture, and right for ages 5–8? Fix every "no" in the story file,
run the sheet again, then: npm run stories:review -- approve ${id} --by "<your model or name>"`);
}

function approve(id, by, note) {
  if (!by) throw Error('Say who reviewed it: --by "<model or name>".');
  const story = find(id);
  const { errors } = checkStory(story, knownWorlds());
  if (errors.length) throw Error('Fix these first (npm run stories:lint -- ' + id + '):\n  ' + errors.join('\n  '));
  const pictures = story.scenes.map(s => 'dist/' + s.image.file);
  const missing = pictures.filter(p => !existsSync(p));
  if (missing.length) throw Error(`Make and look at the review sheet first: npm run stories:review -- sheet ${id}`);
  const hashes = pictures.map(p => sha(readFileSync(p)));
  const repeats = hashes.length - new Set(hashes).size;
  if (repeats) throw Error(`${repeats} scene(s) show the same picture as another scene. Every scene needs its own picture.`);
  mkdirSync(REVIEWS, { recursive: true });
  const review = { id, approved: true, fingerprint: storyFingerprint(story), scenes: story.scenes.length,
    reviewedBy: by, reviewedAt: new Date().toISOString().replace(/\.\d+Z$/, 'Z'), ...(note ? { note } : {}) };
  writeFileSync(`${REVIEWS}/${id}.json`, JSON.stringify(review, null, 2) + '\n');
  console.log(`Approved ${id}. Commit ${REVIEWS}/${id}.json together with the story.`);
}

if (process.argv[1] && realpathSync(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const args = process.argv.slice(2);
  const flag = name => { const i = args.indexOf('--' + name); return i < 0 ? undefined : args.splice(i, 2)[1]; };
  const by = flag('by'), note = flag('note'), out = flag('out');
  const [command, id] = args;
  try {
    if (command === 'sheet' && id) sheet(id, out || join(tmpdir(), `review-${id}.jpg`));
    else if (command === 'approve' && id) approve(id, by, note);
    else if (command === 'check') {
      const problems = reviewProblems();
      problems.forEach(p => console.log('FAIL ' + p));
      if (problems.length) process.exitCode = 1; else console.log('Every published story has a current visual review.');
    } else { console.error('Usage: npm run stories:review -- sheet <id> | approve <id> --by "<who>" | check'); process.exitCode = 2; }
  } catch (error) { console.error(error.message); process.exitCode = 1; }
}
