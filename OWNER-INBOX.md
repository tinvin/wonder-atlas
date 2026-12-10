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

### 2026-12-10 — Record and publish the Wonder Passport stamp narration

The stamp moment (`dist/passport-moment.js`, commit "Add the narrated Wonder
Passport stamp moment") plays short `passport-*` clips listed by
`stampNarration` in `dist/passport-store.js` and built by
`passportNarration` in `scripts/supplemental-narration.mjs`. No clips are
recorded yet, so the moment shows text only and has no Hear it button. A
content build with narration in the private content checkout, then a publish,
is needed for the live release to carry them.

Update 2026-12-10: no private build is needed any more. The publisher records
these clips itself once the Worker in "Deploy the Worker for automated feature
narration" is live.

Status: open

### 2026-12-10 — Record and publish cutaway and how-it-works narration

The narration build records the `cutaway-*` lines (`cutawayNarration` in
`scripts/supplemental-narration.mjs`), including the how-it-works step lines
(`cutaway-<pilot>-step-<step>`), but none are recorded yet, so the viewer uses
the device voice. Once the pilots are approved in the R2 `/cutaway-data.js`
and `/how-it-works-data.js` (tracked on the roadmap milestones
`visual-cutaways` and `visual-how-it-works`), run the narration build in the
private content checkout and publish it.

Update 2026-12-10: recording is automated (see "Deploy the Worker for automated
feature narration") and the viewer no longer uses the device voice. Once the
pilots are approved and published, the next publisher run records any line
whose words changed; no private narration build is needed.

Status: open

### 2026-12-10 — Bring the live Worker up to date with `main`

Several Worker and infrastructure changes are merged in code but not live yet,
and some cutover work is unfinished. Work out what is still outstanding and
carry it forward:

- **Worker deployment.** The reader picture-flag endpoint (`/api/atlas-flags`:
  capped POST, plus GET/DELETE with the `review` scope) and the Learn to Read
  and Quiz v2 publishing kinds need a deployed Worker before they work. Check
  what the live Worker is missing compared with `main`.
- **Credentials and secrets.** Maintainer tools need content credentials with
  the right scopes: `ATLAS_CONTENT_TOKEN` for publishing, review and flag
  review, and a model key for `flags:review`. These come from the session or
  Sites secret stores, never the repository. Check that the scopes and the
  Sites secrets match what the code now expects.
- **Flag review loop.** Once the endpoint is live, confirm that reader flags
  arrive, that the model review can read them, and that acknowledging a flag
  clears it.
- **Content publishing.** Quiz bank and reading data now publish through the
  queued publisher. Confirm the Actions identity scopes and the queue accept
  them from start to finish.
- **Storage and code-only cutover.** Move toward the R2 browser-release and
  shell-only cutover in [docs/atlas-storage.md](docs/atlas-storage.md),
  including parity, backup, rollback and iPad/Safari offline checks. The live Sites variables already have the cutover enabled; preserve them and verify parity/backup/rollback/device behavior before further switches.

Report what you found, what you changed, and what still needs the owner, such
as Sites settings, secret values or approvals.

Update 2026-12-10: Worker version 56 deployed from main through 5127df7. Queue status, private source recovery and progress endpoints are live; the build now includes the flag module. The authenticated queue API and historical receipt were verified. Other end-to-end checks above remain open.

Update 2026-12-10: version 57 deployed. Owner session has full scopes; valid browser flag POST returned 201, authenticated GET returned the test flag, DELETE returned 200, and subsequent GET confirmed removal. The model-review key is not available in this session. Live R2 is active and the reading script exists; the quiz bank is absent, so a validated quiz job is still required to verify that kind end-to-end. Backup export/restore, full parity and physical iPad offline validation remain open.

Update 2026-12-10: Worker v58 deployed from GitHub main through 1f587e7. The active browser release remained unchanged during frontend CD. A fresh catalog snapshot (4714 heads) was created and read back; one prior snapshot exists. R2 contains about 413 MB. The snapshot is in the same bucket, not an independent backup; off-bucket export and restore verification are still outstanding.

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

- 2026-12-10 — Visual explorer storage cutover: GitHub main 2e78c36, Worker v60 and frontend Actions run 48543428372 (attempt 2) verified live. Three data scripts are restricted R2 records; browser release ac611a58 contains all three with original checksums and versioned offline references. Code-only CI and private data tests passed. Hourly Sites reconciliation now deploys Worker changes only. No physical-device QA performed.

- 2026-12-10 — Frontend/Worker/content deployment separation: frontend Actions run 48465603683 succeeded and the live release endpoint reported frontend 1f587e7, with the independent content pointer unchanged. Worker v58 is live. Optional quiz script no longer blocks a shell release before a bank exists; content and infrastructure deploy independently.

- 2026-12-10 — Scoped roadmap notes and blocked claims: API, CLI, concurrency tests and all three private note scopes updated live; 184 tasks preserved. Blocked release reason covered by unit tests.
- 2026-12-10 — Publish-job cancellation: maintenance-scoped API/CLI and tests; obsolete job `e76fcd9b…` cancelled and its terminal receipt verified live. Source retained.
