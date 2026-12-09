// Single source of truth for what the narrator says. The build (content.mjs) and the
// CI cache (restore-published-narration.mjs) must agree byte-for-byte, otherwise
// published recordings are silently discarded and re-recorded.
import {createHash} from 'node:crypto';
import {execFileSync} from 'node:child_process';
import {readFileSync} from 'node:fs';
import {fileURLToPath} from 'node:url';

export const digest = text => createHash('sha256').update(text).digest('hex');
const voice = JSON.parse(readFileSync(new URL('./narration-voice.json', import.meta.url), 'utf8'));
const profileKey = profile => digest(JSON.stringify(Object.entries(profile).sort()));
const voiceKey = profileKey(voice);
// Preserve the original text-only keys for the original Heart voice settings.
const originalHeart = 'df00852ef4eee1a4733e5a6adea7b86dca68c93a9a0d7a7c4806b0c03a9b86a5';
export const keepsLegacyVoice = profileKey({...voice,speed:1}) === originalHeart;
// A speed preference applies to future recordings. Retain matching clips made
// with the previous speed, while keeping the actual voice settings in each key.
const reusableVoiceKeys = keepsLegacyVoice ? [...new Set([voiceKey,originalHeart])] : [voiceKey];

export function speechPlans(texts) {
  const unique = [...new Set(texts)];
  if (!unique.length) return new Map();
  const script = fileURLToPath(new URL('./pronunciation.py', import.meta.url));
  const resolved = JSON.parse(execFileSync('python3', [script, 'resolve'], {
    input: JSON.stringify(unique), encoding: 'utf8', maxBuffer: 16 * 1024 * 1024,
  }));
  return new Map(unique.map((text, i) => [text, resolved[i]]));
}

export function speechHashes(plan) {
  return reusableVoiceKeys.map(key => typeof plan === 'string' && key === originalHeart
    ? digest(plan)
    : digest(JSON.stringify([key,plan])));
}
export const speechHash = plan => speechHashes(plan)[0];

export const recordingInput = (text, plan) => typeof plan === 'string' ? {text} : {text, phonemeParts:plan};
export const cardSpeech = narration => narration.trim();
export const sectionSpeech = title => title.trim().replaceAll('&','and')+'.';
export const headingId = label => 'heading:'+digest(label).slice(0,16);
export function headingSpeech(label) {
  const speech = label.trim().replaceAll('&','and').replaceAll(' · ',', ')
    .replace(/\bshoretroopers?\b/gi,word=>word.replace(/shore/i,'Shore '));
  return /[.!?]$/.test(speech) ? speech : speech+'.';
}

export function storySpeech(story) {
  const paragraphs = story.scenes.map(scene => scene.text);
  paragraphs[0] = headingSpeech(story.title)+'\n\n'+paragraphs[0];
  return paragraphs;
}

export function storyNarrationHashes(story, plans) {
  const paragraphs = storySpeech(story);
  if (!plans) plans = speechPlans(paragraphs);
  const spoken = paragraphs.map(text => plans.get(text));
  return reusableVoiceKeys.map(key => key === originalHeart && spoken.every(part => typeof part === 'string')
    ? digest(JSON.stringify(spoken))
    : digest(JSON.stringify([key, spoken])));
}
export const storyNarrationHash = (story,plans) => storyNarrationHashes(story,plans)[0];

export const canReuseLegacyStory = (story, plans) => keepsLegacyVoice &&
  story.scenes.every(({text}) => typeof plans.get(text) === 'string');
export const legacyStoryNarrationHash = story => digest(JSON.stringify(story.scenes.map(scene => scene.text)));
