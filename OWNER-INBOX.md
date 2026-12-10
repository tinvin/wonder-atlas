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

## Done

- 2026-12-10 — Worker for automated feature narration is live: Actions queued its own `narration` jobs, which published at 17:56 and 18:23 UTC, and `npm run narration:check` passes (passport, quiz, cutaway, scale, reading, section and heading lines).
- 2026-12-10 — Scheduled publisher: the cron fired (run 48621134059, 18:51 UTC), so Actions scheduling works. GitHub runs the five-minute schedule only sparsely; dispatches drain the whole queue, so any run catches up.

- 2026-12-10 — Passport and cutaway narration items closed: the publisher now records feature clips itself (see "Deploy the Worker for automated feature narration"); cutaway approval is a review on the roadmap milestones, not an inbox action.
- 2026-12-10 — Worker brought up to date through v58 (flags endpoint, queue status, reading and quiz kinds); remaining backup work moved to "Off-bucket backup of R2".

- 2026-12-10 — Visual explorer storage cutover: GitHub main 2e78c36, Worker v60 and frontend Actions run 48543428372 (attempt 2) verified live. Three data scripts are restricted R2 records; browser release ac611a58 contains all three with original checksums and versioned offline references. Code-only CI and private data tests passed. Hourly Sites reconciliation now deploys Worker changes only. No physical-device QA performed.

- 2026-12-10 — Frontend/Worker/content deployment separation: frontend Actions run 48465603683 succeeded and the live release endpoint reported frontend 1f587e7, with the independent content pointer unchanged. Worker v58 is live. Optional quiz script no longer blocks a shell release before a bank exists; content and infrastructure deploy independently.

- 2026-12-10 — Scoped roadmap notes and blocked claims: API, CLI, concurrency tests and all three private note scopes updated live; 184 tasks preserved. Blocked release reason covered by unit tests.
- 2026-12-10 — Publish-job cancellation: maintenance-scoped API/CLI and tests; obsolete job `e76fcd9b…` cancelled and its terminal receipt verified live. Source retained.
