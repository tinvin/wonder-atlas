#!/usr/bin/env node
// Inspect whether frontend code has changed since the independent frontend
// release; npm run deploy dispatches the frontend lane explicitly.
import { spawnSync } from 'node:child_process';

export const LIVE_RELEASE = 'https://dj-wonder-atlas.vinm286.chatgpt.site/api/atlas-release';

const GENERATED = [
  /^dist\/(?:media|audio|icons|client|server|\.openai)\//,
  /^dist\/(?:atlas-content|stories-data|core-data|quiz-bank|[a-zA-Z0-9_-]+-data)\.js$/,
  /^content\/(sections|hubs|accepted-packs)\//,
  /^content\/(catalog-index\.tsv|narration-lock\.json|stories-lock\.json|build-cache\.json)$/,
  /^roadmap\//,
];
const DOCS = /^(ROADMAP|CONTENT|STORIES|OWNER-INBOX|AGENT-BRIEF|AGENTS|CLAUDE)\.md$|^briefs\/|^\.claude\//;

export const isSource = file => !GENERATED.some(p => p.test(file)) && !DOCS.test(file) &&
  (/^dist\//.test(file) || ['scripts/package-worker.mjs','scripts/offline-shell.mjs','scripts/atlas-actions-frontend.mjs','.github/workflows/atlas-frontend.yml'].includes(file));

// Pure decision, so it is unit-tested. Inputs are what the GitHub API returned.
//   live      source commit of the live release (or null when unknown)
//   head      main's tip
//   changed   (from, to) => file names that differ, or null when GitHub cannot compare them
//   runs      { active: build runs queued or in progress, lastFinished: { sha, conclusion } | null }
export function plan({ live, head, changed, runs }) {
  if (!live) return { due: false, reason: 'Frontend release is unknown; dispatch atlas-frontend.yml directly for first deployment.' };
  if (live === head) return { due: false, reason: 'The live release is already main.' };
  if (runs.active) return { due: false, reason: 'A deploy is already running; the next tick picks up what lands meanwhile.' };
  const files = changed(live, head);
  if (files === null) return { due: true, reason: 'Main and the live release cannot be compared; deploying main.', files: [] };
  const source = files.filter(isSource);
  if (!source.length) return { due: false, reason: 'Nothing but generated files and notes changed since the live release.' };
  const last = runs.lastFinished;
  if (last && last.conclusion === 'failure') {
    const since = last.sha === head ? [] : changed(last.sha, head);
    if (since && !since.some(isSource)) {
      return { due: false, reason: `The last deploy (${last.sha.slice(0, 7)}) failed and nothing has changed since. Fix main, then run "npm run deploy".`, files: source };
    }
  }
  return { due: true, reason: `${source.length} changed source file(s) since the live release.`, files: source };
}

const gh = (...a) => spawnSync('gh', ['api', ...a], { encoding: 'utf8' });
const json = (...a) => { const r = gh(...a); return r.status === 0 ? JSON.parse(r.stdout) : null; };

async function main() {
  const repo = process.env.GITHUB_REPOSITORY || json('repos/{owner}/{repo}')?.full_name || 'tinvin/wonder-atlas';
  const live = await fetch(LIVE_RELEASE).then(r => r.ok ? r.json() : null).then(j => j?.frontend?.sha ?? null).catch(() => null);
  const head = json(`repos/${repo}/commits/main`)?.sha;
  if (!head) { console.log('Could not read main; skipping.'); return; }
  const workflow = `repos/${repo}/actions/workflows/atlas-frontend.yml/runs`;
  const count = status => json(`${workflow}?status=${status}&event=workflow_dispatch&per_page=1`)?.total_count ?? 0;
  const finished = json(`${workflow}?status=completed&event=workflow_dispatch&per_page=20`)?.workflow_runs
    ?.find(r => r.conclusion === 'success' || r.conclusion === 'failure');
  const runs = {
    active: count('in_progress') + count('queued') > 0,
    lastFinished: finished ? { sha: finished.head_sha, conclusion: finished.conclusion } : null,
  };
  const changed = (from, to) => {
    const c = json(`repos/${repo}/compare/${from}...${to}`);
    if (!c || c.files?.length >= 300) return null;
    if (c.status === 'behind' || c.status === 'identical') return [];
    return c.files.flatMap(f => [f.filename, f.previous_filename].filter(Boolean));
  };
  const decision = plan({ live, head, changed, runs });
  console.log(`${decision.due ? 'DEPLOY DUE' : 'No deploy'}: ${decision.reason}`);
  decision.files?.slice(0, 20).forEach(f => console.log('  ' + f));
  if (!process.argv.includes('--dispatch') || runs.active) return;
  const sent = gh(`repos/${repo}/actions/workflows/atlas-frontend.yml/dispatches`, '-X', 'POST', '-f', 'ref=main');
  if (sent.status !== 0) { console.log(`Could not start the deploy: ${sent.stderr.trim()}`); process.exitCode = 1; return; }
  console.log(`Started one batched deploy of main ${head.slice(0, 7)}.`);
}

if (import.meta.url === `file://${process.argv[1]}`) await main();
