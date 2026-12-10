import {createHash} from 'node:crypto';
import {mkdtemp, rm, writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {importFiles} from './atlas-storage.mjs';
import {validProvenance} from '../worker/index.mjs';

export const quizPath = 'quiz-bank.js';
// The queue entry (script JSON-escaped inside the job) is capped at 512 KiB.
export const maxQuizBytes = 192 * 1024;
const maxItems = 2000;
const marker = 'const atlasQuizBank = ';
const secret = /bearer\s+[\w.-]{20,}|-----BEGIN|\b(?:ghp|github_pat|sk)[_-][\w-]{16,}|ATLAS_CONTENT_TOKEN/i;
const digest = bytes => createHash('sha256').update(bytes).digest('hex');
export const text = (value, max) => typeof value === 'string' && value.trim() === value && value.length > 0 && value.length <= max &&
  !/[\u0000-\u001f]/.test(value);

// Accepts only comment lines, one `const atlasQuizBank = <JSON>;` assignment, and whitespace.
// The literal is parsed as JSON, never evaluated.
export function readQuizBank(script) {
  if (typeof script !== 'string' || !script || Buffer.byteLength(script) > maxQuizBytes) throw new Error('Quiz bank is empty or too large.');
  if (secret.test(script)) throw new Error('Quiz bank must not contain credentials.');
  const start = script.indexOf(marker);
  const end = script.indexOf(';\n', start);
  if (start < 0 || end < 0 || script.slice(end + 2).trim() !== '' ||
      script.slice(0, start).split('\n').some(line => line.trim() && !line.trimStart().startsWith('//'))) {
    throw new Error('Quiz bank must be one atlasQuizBank assignment.');
  }
  let bank;
  try { bank = JSON.parse(script.slice(start + marker.length, end)); } catch { throw new Error('Quiz bank is not valid JSON.'); }
  if (!bank || typeof bank !== 'object' || Array.isArray(bank) || bank.version !== 2 ||
      !Array.isArray(bank.items) || !bank.items.length || bank.items.length > maxItems) throw new Error('Invalid quiz bank shape.');
  for (const key of ['stats', 'versus', 'ui']) {
    if (bank[key] !== undefined && (!bank[key] || typeof bank[key] !== 'object' || Array.isArray(bank[key]))) {
      throw new Error('Invalid quiz bank shape.');
    }
  }
  const ids = new Set();
  for (const item of bank.items) {
    if (!item || typeof item !== 'object' || Array.isArray(item) || !text(item.id, 160) || !text(item.type, 40)) {
      throw new Error('Invalid quiz item.');
    }
    if (ids.has(item.id)) throw new Error('Duplicate quiz item ID.');
    ids.add(item.id);
  }
  return bank;
}

// A quiz job is {kind:'quiz', provenance, license?, expected?, script}. Nothing is invented: the
// job must carry its own provenance, and a license only when one applies (it may accompany content,
// as for other jobs). Pass `active` to enforce a pinned release.
export function readQuiz(source, active) {
  const job = JSON.parse(source);
  const license = readJobMeta(job, 'quiz', active);
  readQuizBank(job.script);
  return {script: job.script, license, provenance: job.provenance};
}

// Shared by data-script jobs: checks kind, provenance, pinned release and the optional license,
// and returns the license.
export function readJobMeta(job, kind, active) {
  const license = job?.license;
  if (job?.kind !== kind || !validProvenance(job.provenance) || (active !== undefined && job.expected && job.expected !== active) ||
      (license !== undefined && (typeof license !== 'object' || license === null || Array.isArray(license) ||
        !text(license.id, 120) || license.id === 'unreviewed' ||
        (license.source !== undefined && !/^https:\/\/\S{1,2000}$/.test(license.source)) ||
        (license.attribution !== undefined && !text(license.attribution, 2000)) ||
        Object.keys(license).some(key => !['id', 'source', 'attribution'].includes(key))))) {
    throw new Error('Invalid or stale ' + kind + ' update.');
  }
  return license;
}

// Stages the bank as a browser asset through the same record and release path as `storage stage`.
export const publishQuiz = (request, edits, expected, source) => publishScript(request, quizPath, edits, expected, source);

export async function publishScript(request, path, {script, license, provenance}, expected, source) {
  const scratch = await mkdtemp(join(tmpdir(), 'atlas-data-'));
  try {
    await writeFile(join(scratch, path), script);
    const sha256 = digest(Buffer.from(script));
    const files = [{path, sha256, license, provenance: {...provenance, source}}];
    const {publication} = await importFiles(request, {source, expected, files}, scratch, true);
    const live = await request('browser-preview?path=' + encodeURIComponent('/' + path));
    if (digest(Buffer.from(await live.arrayBuffer())) !== sha256) throw new Error('The release changed before the data script could be verified.');
    return {release: publication.id};
  } finally {
    await rm(scratch, {recursive: true, force: true});
  }
}
