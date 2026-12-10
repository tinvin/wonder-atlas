# Owner inbox

Actions for someone with Sites and GitHub credentials: Worker deployments, Sites
settings, secrets, Actions settings and publish or cutover steps that content and
code agents cannot do themselves. Not for decisions. Pick up open items, use your own judgment about order and approach,
and update each item's status here when it changes. Move finished items to
**Done** with a date and a one-line note. Never put secret values, tokens or
franchise material in this file.

## Adding a request

Any agent that needs owner or infrastructure action adds an item under
**Open** and commits it with the change that needs it, or on its own if no
change goes with it. Use a heading of the form `### YYYY-MM-DD — short title`
and describe the need and the reason, not a step-by-step fix. Only file
actions that someone with Sites and GitHub credentials can carry out, such as a
deploy, a setting, a secret, a scope or a publish. Don't file decisions,
questions, reviews or device testing here; put those in your report or on the
roadmap. Link the commits,
files or docs involved, say what is blocked until it's done, and end with
`Status: open`. Add to an existing open item instead of duplicating it.

## Open

### 2026-12-10 — Deploy the Worker for automated feature narration

Feature clips (`passport-*`, `cutaway-*`, later `scale-*`) are now recorded and
published by the queued publisher (job kind `narration`, see "Feature narration"
in [docs/atlas-storage.md](docs/atlas-storage.md)), and the features no longer
fall back to the device voice or text only. The publisher needs Worker changes
from the same commit: the Actions identity may queue its own `narration` job
(`POST /api/atlas-actions/queue`), read the three explorer datasets through
`browser-preview`, and report the `prepare-narration`/`verify-narration` stages
and `narration_missing` reason.

Until that Worker is live, the workflow's *Record feature narration* step fails
(HTTP 400 on the queue request), so every publisher run shows as failed (queued
jobs still publish) and the frontend deploy, which waits for that step, cannot
put a new shell live. If the hourly Sites reconciliation does not pick it up,
please deploy it. Then dispatch the publisher once and confirm
`npm run narration:check` passes.

Status: open

### 2026-12-10 — Put the Learn to Read sources in R2 and publish

The ported Learn to Read app expects `window.ReadingData` built by
`node scripts/reading.mjs build` from the private sources (curriculum, lexicon,
lessons, books, audio lock and review). Those sources are not in R2 or any
branch agents can reach, and the live `/reading-data.js` is still the older
two-lesson pilot, which the current app does not read, so `#learn-to-read`
shows "Reading missions are on the way". Roadmap milestone
`reading-foundations` added stages, reference mapping, irregular segments and
an audition gate (see [docs/learn-to-read.md](docs/learn-to-read.md)); the credential steps are:

- put the private sources in R2 and record where, so agents can build from them;
- once the roadmap milestone's sequence review and clip audition are done,
  build `reading-data.js` and queue it as a `reading` job, with clips first.

Status: open

### 2026-12-10 — Off-bucket backup of R2

Workers v56–v58 are live and flags, queue status and publishing were verified.
What remains needs Sites or storage access: the only catalog snapshot is in the
same R2 bucket (about 413 MB), so export it somewhere outside the bucket and
check that a restore from it works.

Status: open

### 2026-12-10 — Scheduled publisher has never run

`.github/workflows/atlas-content.yml` has a cron (now `2-59/5 * * * *`), but GitHub
has recorded no `schedule` runs for it, only manual dispatches. Queued
publishing jobs therefore wait until an agent with Actions write access
dispatches the workflow. The redundant repository-variable job gate was removed; the publisher requires an active browser release. Verify a real schedule run and check Actions settings if none appears. Dispatches now
drain the whole queue, so any one run catches up, but agents without Actions
access depend on the schedule.

Update 2026-12-10 12:10 UTC: still zero `schedule` runs, and no publisher run
at all since 03:57, so for about eight hours nothing drained the queue. The
backlog itself cleared (15 jobs in run 48462348924, the 4 it lost to HTTP 422
retried in 48468313663). One story job (`3669c73e…`) is left, failed at
`images`; its pictures all download outside Actions, so a host probably refuses
the runner. Failed commands now log the scene and HTTP status, so the next run
shows which picture.

Update 2026-12-10: authenticated retry now persists dispatch status. A production retry returned github_dispatch_unconfirmed; an older manual run was active and another was waiting. Scheduling and dispatch connectivity still need investigation. GitHub reports the workflow active but zero schedule runs; manual dispatches are still pending/in progress. Five-minute schedule and runtime release gate are committed. Neither the workflow active state nor a successful manual run establishes that cron actually executes. At the last check the public Actions API still returned zero schedule runs; older manually dispatched runs were in progress/pending. The available GitHub connector has no workflow scheduling/settings mutation or fresh workflow dispatch operation; the owner should inspect Actions scheduling and the dispatch credential.

Status: open

## Done

- 2026-12-10 — Passport and cutaway narration items closed: the publisher now records feature clips itself (see "Deploy the Worker for automated feature narration"); cutaway approval is a review on the roadmap milestones, not an inbox action.
- 2026-12-10 — Worker brought up to date through v58 (flags endpoint, queue status, reading and quiz kinds); remaining backup work moved to "Off-bucket backup of R2".

- 2026-12-10 — Visual explorer storage cutover: GitHub main 2e78c36, Worker v60 and frontend Actions run 48543428372 (attempt 2) verified live. Three data scripts are restricted R2 records; browser release ac611a58 contains all three with original checksums and versioned offline references. Code-only CI and private data tests passed. Hourly Sites reconciliation now deploys Worker changes only. No physical-device QA performed.

- 2026-12-10 — Frontend/Worker/content deployment separation: frontend Actions run 48465603683 succeeded and the live release endpoint reported frontend 1f587e7, with the independent content pointer unchanged. Worker v58 is live. Optional quiz script no longer blocks a shell release before a bank exists; content and infrastructure deploy independently.

- 2026-12-10 — Scoped roadmap notes and blocked claims: API, CLI, concurrency tests and all three private note scopes updated live; 184 tasks preserved. Blocked release reason covered by unit tests.
- 2026-12-10 — Publish-job cancellation: maintenance-scoped API/CLI and tests; obsolete job `e76fcd9b…` cancelled and its terminal receipt verified live. Source retained.
