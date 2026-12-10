// Frontend deploy gate. Feature code (passport stamps, cutaways, how-it-works, Scale Explorer) only
// plays recorded clips, so the shell must not go live before the release has a clip for every line it
// can show. Only the content publisher's identity can record and publish clips, so this asks the
// publisher workflow to run (its first step records feature narration for the newest main revision
// and verifies every line has a clip in the live release) and waits for that step to succeed.
// Needs GITHUB_TOKEN with actions: write. Logs only run IDs and states.
import {resolve} from 'node:path';
import {fileURLToPath} from 'node:url';

export const workflow = 'atlas-content.yml';
export const narrationStep = 'Record feature narration';
export const runTitle = marker => 'Feature narration for frontend run ' + marker;

// github(path, {method, body}) returns parsed JSON (or null for an empty reply) and throws on HTTP errors.
export async function awaitNarration({github, marker, sha, sleep, now = Date.now, attempts = 3,
  timeoutMs = 50 * 60 * 1000, pollMs = 20000, log = console.log}) {
  const deadline = now() + timeoutMs;
  let dispatchedAt = 0, dispatches = 0;
  async function dispatch() {
    dispatches++;
    dispatchedAt = now();
    await github('/actions/workflows/' + workflow + '/dispatches', {method: 'POST',
      body: {ref: 'main', inputs: {narration_for: marker}}});
    log('Requested feature narration (attempt ' + dispatches + ').');
  }
  async function stepConclusion(run) {
    const {jobs = []} = await github('/actions/runs/' + run.id + '/jobs');
    for (const job of jobs) for (const step of job.steps ?? []) if (step.name === narrationStep) return step.conclusion;
    return null;
  }
  await dispatch();
  const checked = new Set();
  while (now() < deadline) {
    await sleep(pollMs);
    // Allow for clock skew between the runner and GitHub.
    const since = new Date(dispatchedAt - 2 * 60 * 1000).toISOString().replace(/\.\d+Z$/, 'Z');
    const {workflow_runs: runs = []} = await github('/actions/workflows/' + workflow + '/runs?per_page=50&created=' +
      encodeURIComponent('>=' + since));
    // Our own dispatch, or a later run of the same revision (the publisher's concurrency group can
    // replace a waiting run with a newer one, which does the same work).
    const ours = run => run.display_title === runTitle(marker);
    const relevant = runs.filter(run => ours(run) || (run.head_sha === sha && Date.parse(run.created_at) >= dispatchedAt - 5000));
    let pending = false;
    for (const run of relevant) {
      if (run.status !== 'completed') {
        pending = true;
        continue;
      }
      if (checked.has(run.id)) continue;
      checked.add(run.id);
      const conclusion = await stepConclusion(run);
      log('Publisher run ' + run.id + ': ' + run.conclusion + ', narration step ' + (conclusion ?? 'not run') + '.');
      if (conclusion === 'success') return {run: run.id};
      if (conclusion === 'failure') throw new Error('Feature narration failed in publisher run ' + run.id + '.');
    }
    const finished = relevant.length && relevant.every(run => run.status === 'completed');
    if (!pending && (finished || now() - dispatchedAt > 10 * 60 * 1000)) {
      if (dispatches >= attempts) throw new Error('No publisher run recorded feature narration.');
      await dispatch();
    }
  }
  throw new Error('Timed out waiting for feature narration.');
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    const {GITHUB_TOKEN: token, GITHUB_REPOSITORY: repository, GITHUB_RUN_ID: marker, GITHUB_SHA: sha} = process.env;
    if (!token || !/^[\w.-]+\/[\w.-]+$/.test(repository ?? '') || !/^\d+$/.test(marker ?? '') || !/^[a-f0-9]{40}$/.test(sha ?? '')) {
      throw new Error('Run inside GitHub Actions with GITHUB_TOKEN.');
    }
    const github = async (path, {method = 'GET', body} = {}) => {
      const response = await fetch('https://api.github.com/repos/' + repository + path, {method,
        body: body && JSON.stringify(body), headers: {authorization: 'Bearer ' + token,
          accept: 'application/vnd.github+json', 'x-github-api-version': '2022-11-28'}});
      if (!response.ok) throw new Error('GitHub API returned HTTP ' + response.status + ' for ' + method + ' ' + path.split('?')[0] + '.');
      return response.status === 204 ? null : response.json();
    };
    const {run} = await awaitNarration({github, marker, sha, sleep: ms => new Promise(done => setTimeout(done, ms))});
    console.log('Every feature line has a recorded clip (publisher run ' + run + ').');
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}
