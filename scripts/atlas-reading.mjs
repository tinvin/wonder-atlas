import {publishScript, readJobMeta, text} from './atlas-quiz.mjs';

export const readingPath = 'reading-data.js';
// A compiled Learn to Read data script is about 320 KB. The publish-queue entry (script JSON-escaped
// inside the job) is capped at 512 KiB, and escaping adds about 14%, so the script is capped at 384 KiB
// and the whole entry is checked against the queue limit as well.
export const maxReadingBytes = 384 * 1024;
export const maxReadingJobBytes = 512 * 1024;
const marker = 'window.ReadingData=';
const secret = /bearer\s+[\w.-]{20,}|-----BEGIN|\b(?:ghp|github_pat|sk)[_-][\w-]{16,}|ATLAS_CONTENT_TOKEN/i;
const plain = value => !!value && typeof value === 'object' && !Array.isArray(value);
const list = value => Array.isArray(value);

// Accepts only comments, one `window.ReadingData=<JSON>;` assignment, and whitespace (the compiled
// output of `scripts/reading.mjs build`). The literal is parsed as JSON, never evaluated.
export function readReadingData(script) {
  if (typeof script !== 'string' || !script || Buffer.byteLength(script) > maxReadingBytes) throw new Error('Reading data is empty or too large.');
  if (secret.test(script)) throw new Error('Reading data must not contain credentials.');
  const start = script.indexOf(marker);
  const end = script.lastIndexOf(';');
  if (start < 0 || end < start || script.slice(end + 1).trim() !== '' ||
      script.slice(0, start).replace(/\/\*[\s\S]*?\*\//g, '').split('\n').some(line => line.trim() && !line.trimStart().startsWith('//'))) {
    throw new Error('Reading data must be one ReadingData assignment.');
  }
  let data;
  try { data = JSON.parse(script.slice(start + marker.length, end)); } catch { throw new Error('Reading data is not valid JSON.'); }
  const lessons = data?.curriculum?.lessons;
  if (!plain(data) || !text(data.version, 64) || !plain(data.curriculum) || !list(lessons) || !lessons.length ||
      !plain(data.lessons) || !list(data.books) || !plain(data.lexicon) || !plain(data.audio) ||
      ['pictures', 'rank', 'audioReviewed'].some(key => data[key] !== undefined && !plain(data[key])) ||
      ['adventures', 'atlas'].some(key => data[key] !== undefined && !list(data[key])) ||
      (data.fullLexicon !== undefined && !/^media\/reading\/[\w.-]{1,120}$/.test(data.fullLexicon))) {
    throw new Error('Invalid reading data shape.');
  }
  const lessonIds = new Set(lessons.map(lesson => lesson?.id));
  if (lessonIds.size !== lessons.length || [...lessonIds].some(id => !text(id, 160)) ||
      Object.keys(data.lessons).some(id => !lessonIds.has(id))) throw new Error('Invalid reading lessons.');
  const bookIds = new Set(data.books.map(book => book?.id));
  if (bookIds.size !== data.books.length || [...bookIds].some(id => !text(id, 160))) throw new Error('Invalid reading books.');
  // Clips are published separately as /audio/reading/* assets; only that path shape may be referenced.
  if (Object.values(data.audio).some(file => typeof file !== 'string' || !/^audio\/reading\/[a-z0-9][a-z0-9_.-]{0,160}\.(?:mp3|m4a|ogg)$/.test(file))) {
    throw new Error('Invalid reading audio reference.');
  }
  // Isolated phonemes and connected blends are published only after a person auditioned and approved them.
  if (Object.keys(data.audio).some(id => /^(?:ph|b):/.test(id) && !(data.audioReviewed && data.audioReviewed[id]))) {
    throw new Error('Reading data lists an unauditioned phoneme or blend clip.');
  }
  return data;
}

// A reading job is {kind:'reading', provenance, license?, expected?, script}, like a quiz job. Pass
// `active` to enforce a pinned release. The job (as queued) must fit the 512 KiB queue entry limit.
export function readReading(source, active) {
  if (Buffer.byteLength(source) > maxReadingJobBytes) throw new Error('Reading job is too large for the publish queue.');
  const job = JSON.parse(source);
  const license = readJobMeta(job, 'reading', active);
  readReadingData(job.script);
  return {script: job.script, license, provenance: job.provenance};
}

export const publishReading = (request, edits, expected, source) => publishScript(request, readingPath, edits, expected, source);
