// One narration budget for every picture in Wonder Atlas. A card is a story with one picture,
// and a story is a run of pictures, so both use the same per-picture limit. Nothing else
// (card count, scene count, total length) is fixed: the topic decides how many pictures it needs.
//
// Kokoro Heart reads at 168–190 words a minute (stories-lock.json), so 178 is the estimate.
export const WORDS_PER_MINUTE = 178;
export const estimateSeconds = words => 3 + words / WORDS_PER_MINUTE * 60;
// No picture is held on screen for longer than this while its narration plays.
export const MAX_SECONDS_PER_PICTURE = 25;
// Most narration comfortably fits one picture: 12–20 seconds, about 35–60 words.
export const TARGET_SECONDS_PER_PICTURE = [12, 20];
// The most words one picture can carry: 65 words, about 25 seconds.
export const maxWordsPerPicture = Math.floor((MAX_SECONDS_PER_PICTURE - 3) * WORDS_PER_MINUTE / 60);

export const countWords = text => (String(text ?? '').match(/\S+/g) ?? []).length;

// The listening window used when a story leaves out "durationRange": the narration's own estimate,
// with room for the narrator's pace. Explicit ranges still win.
export function listeningWindow(scenes = []) {
  const seconds = estimateSeconds(scenes.reduce((sum, scene) => sum + countWords(scene.text), 0));
  return [Math.floor(seconds * 0.8), Math.ceil(seconds * 1.25)];
}

// Reading age of narration, from the Flesch-Kincaid grade formula (US grade + 5 = age in years).
// It is a rough guide: short sentences and short words lower it. Never below 5.
const syllables = word => {
  const w = word.toLowerCase().replace(/[^a-z]/g, '').replace(/(?:[^laeiouy]es|ed|[^laeiouy]e)$/, '').replace(/^y/, '');
  return Math.max(1, (w.match(/[aeiouy]{1,2}/g) ?? []).length);
};
export function readingAge(text) {
  const words = String(text ?? '').match(/[A-Za-z][A-Za-z'’-]*/g) ?? [];
  const sentences = Math.max(1, (String(text ?? '').match(/[.!?]+(?:\s|$)/g) ?? []).length);
  if (!words.length) return 5;
  const grade = 0.39 * (words.length / sentences) + 11.8 * (words.reduce((n, w) => n + syllables(w), 0) / words.length) - 15.59;
  return Math.max(5, Math.round(grade + 5));
}

// Hubs whose topics are processes: how a thing is made takes several photos, so these hubs hold
// stories (two or more pictures, one per step) and never single-picture cards.
export const STORY_ONLY_HUBS = ['how-things-are-made'];
// An explainer in a story-only hub needs at least this many pictures.
export const MIN_PICTURES_FOR_PROCESS = 2;
