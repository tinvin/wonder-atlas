// Narration that predates a pronunciation dictionary entry. The feature recorder already re-records feature
// lines and titles whose speech plan changed (feature-narration.mjs narrationPlan); this module finds the
// rest that the publisher can see in a release and records again in the narration job:
//   - the older catalog cards (track 'entry-<n>', text from supplemental-narration.mjs legacyNarration):
//     a new clip goes into atlasSupplementalNarration as entry-<n>-<script hash>.mp3, which the browser
//     plays in place of the card's original numbered recording;
//   - stories (text in stories-data.js): the story's audio is recorded again and the item keeps the
//     speech hash it was recorded with (speechHash), so a story is only recorded once per plan.
// Only lines the dictionary changes (a plan that is not plain text) are recorded again: a plain-text line
// sounds the same as when it was first recorded.
import {speechHashes, storyNarrationHashes, storySpeech} from './narration-text.mjs';

export const legacyClip = /^entry-(?:0|[1-9][0-9]{0,4})$/;

// Older catalog clips to record: [{id, text, plan, file}] for lines the dictionary changes whose
// supplemental clip was not recorded with the current plan.
export function legacyRecord(lines, supplemental, plans) {
  const record = [];
  for (const [id, text] of Object.entries(lines)) {
    if (!legacyClip.test(id)) throw new Error('Not an older catalog clip: ' + id);
    const plan = plans.get(text);
    if (plan === undefined) throw new Error('No pronunciation plan for ' + id);
    if (typeof plan === 'string') continue;
    const hashes = speechHashes(plan), file = supplemental?.[id];
    if (hashes.some(hash => file === id + '-' + hash.slice(0, 12) + '.mp3')) continue;
    record.push({id, text, plan, file: id + '-' + hashes[0].slice(0, 12) + '.mp3'});
  }
  return record;
}

// The texts a story's narration is recorded from.
export const storyTexts = story => storySpeech(story);

// Stories whose narration the dictionary changes and that were not recorded with the current plans.
// plans maps every text of storyTexts(story) to its pronunciation plan.
export function staleStories(stories, plans) {
  return stories.filter(story => {
    const texts = storyTexts(story);
    if (texts.every(text => typeof plans.get(text) === 'string')) return false;
    return !storyNarrationHashes(story, plans).includes(story.speechHash);
  });
}
