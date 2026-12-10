# Owner inbox

Requests for the Site owner or infrastructure agent: Worker deployments, Sites
settings, secrets and cutover steps that content and code agents cannot do
themselves. Pick up open items, use your own judgment about order and approach,
and update each item's status here when it changes. Move finished items to
**Done** with a date and a one-line note. Never put secret values, tokens or
franchise material in this file.

## Adding a request

Any agent that needs owner or infrastructure action adds an item under
**Open** and commits it with the change that needs it, or on its own if no
change goes with it. Use a heading of the form `### YYYY-MM-DD — short title`
and describe the need and the reason, not a step-by-step fix. Link the commits,
files or docs involved, say what is blocked until it's done, and end with
`Status: open`. Add to an existing open item instead of duplicating it.

## Open

### 2026-12-10 — Learn to Read sources, audition and publish

The ported Learn to Read app expects `window.ReadingData` built by
`node scripts/reading.mjs build` from the private sources (curriculum, lexicon,
lessons, books, audio lock and review). Those sources are not in R2 or any
branch agents can reach, and the live `/reading-data.js` is still the older
two-lesson pilot, which the current app does not read, so `#learn-to-read`
shows "Reading missions are on the way". Roadmap milestone
`reading-foundations` added stages, reference mapping, irregular segments and
an audition gate (see [docs/learn-to-read.md](docs/learn-to-read.md)); to finish
it someone with the sources needs to:

- put the sources where agents can read them (R2 or a private store) and
  record where;
- add `stage` and `ref` (and `deviation` where needed) to each curriculum lesson
  and review `node scripts/reading.mjs sequence` against the reference;
- record and audition the pilot clips listed by `node scripts/reading.mjs audio`
  (a person must listen; no unaudited isolated phoneme speech is published);
- build and queue `reading-data.js` as a `reading` job, with clips first.

Status: open

### 2026-12-10 — Verify the Wonder Passport on a physical iPad Air 2

Roadmap milestone `passport-8-device-verification` needs a real iPad Air 2 on
Safari 15 and the live content release, which agents cannot reach. Passport
milestones 1–7 are merged (`dist/passport-store.js`, `dist/passport.js`,
`dist/passport-moment.js`, `dist/passport.css`) and were checked only in
Chromium with neutral fake fixtures at 768×1024 and 1024×768. Please check, in
portrait and landscape:

- Earn a shelf stamp (hear every card on one shelf), a quiz stamp (finish each
  level of one section) and a story stamp (play one story to the end); reload
  and confirm all three persist on `#passport`.
- The stamp moment appears over the reader, the story player and fullscreen;
  ✕ and Escape close it and return focus; with Reduce Motion on, nothing
  animates. With VoiceOver, the stamp is announced once.
- Settings → Safari → Clear History and Website Data, and Private Browsing
  (storage unavailable): the passport opens empty without errors, and cards,
  stories and quiz still load.
- Regressions: journal collect, story resume and Quiz v2 progress behave as
  before.

Record the outcome here and on the roadmap milestone's delivery note, stating
whether physical-device testing was done. Nothing else is blocked on this.

Status: open

### 2026-12-10 — Record and publish the Wonder Passport stamp narration

The stamp moment (`dist/passport-moment.js`, commit "Add the narrated Wonder
Passport stamp moment") plays short `passport-*` clips listed by
`stampNarration` in `dist/passport-store.js` and built by
`passportNarration` in `scripts/supplemental-narration.mjs`. No clips are
recorded yet, so the moment shows text only and has no Hear it button. A
content build with narration in the private content checkout, then a publish,
is needed for the live release to carry them.

Status: open

### 2026-12-10 — Review the four cutaway pilots and record their narration

Roadmap milestone `visual-cutaways` asks for at least four reviewed pilots. The
volcano, castle, moon rocket and human body cutaways in the R2 browser asset `/cutaway-data.js` (hydrate into an ignored private authoring checkout)
are AI-written text and original SVG drawings with sources listed per pilot; an
agent fact-check corrected one detail, but every pilot is still
`review: {status: 'pending'}`. A person should check each part's label, detail
and dot or leader position against the sources, then set
`review: {status: 'approved', by, at}` (validation requires both). The viewer
then shows "Facts checked <date>" under Sources.

The narration build now records the `cutaway-*` lines (`cutawayNarration` in
`scripts/supplemental-narration.mjs`) like the passport clips, but none are
recorded yet, so the viewer uses the device voice. Run the content narration
build in the private content checkout after the review (so the approved words
are recorded) and publish. The milestone stays unfinished until both are done.

The same applies to `visual-how-it-works`: the jet engine, lock and rocket in
`dist/how-it-works-data.js` (shown under "How it works" on `#cutaways`) are also
AI-written, original SVG and `pending`. Check each component's label, detail and
dot, each numbered step's order and wording (`steps`), and the pulled-apart view,
then approve them the same way. Their part and step lines
(`cutaway-<pilot>-step-<step>`) are in the same narration build. The milestone
needs at least three approved machines and their clips.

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

### 2026-12-10 — Catalog term in one public `main` commit

Commit `1e22bdc` predates the public-content guard and carries a known catalog
term in its message and in two script diffs. The current tree is clean, and CI
now checks only a branch's own commits, so nothing is blocked. Removing it from
history needs a force-push of `main`, which the repository rules forbid, so it
is the owner's call whether to leave it.

Update 2026-12-10: three visual explorer datasets were also present in older
public commits. They have been removed from the current tree and the guard now
rejects any top-level data-script path. Historical copies remain subject to the
same no-force-push rule.

Status: open

### 2026-12-10 — Explorer logic now lives only in private data files

Commit `2e78c36` moved `scale-data.js`, `cutaway-data.js` and
`how-it-works-data.js` to R2. Those files also hold the explorers' code
(unit and ratio wording, slider maths, nearest/neighbour stepping, progress
migration, layer and pull-apart state), not just data. That code is no longer
reviewed in Git, and 22 tests in `scale.test.mjs` and `cutaways.test.mjs`
now skip in CI, including pure logic tests. Decide whether to split the helpers
into public shell scripts (for example `scale-core.js`, like
`discovery-core.js`) with the data-only file in R2, or let CI hydrate the
private files through the Actions identity. Until then, a change to that logic
is checked only when someone runs the tests in a hydrated checkout.

Status: open

## Done

- 2026-12-10 — Visual explorer storage cutover: GitHub main 2e78c36, Worker v60 and frontend Actions run 48543428372 (attempt 2) verified live. Three data scripts are restricted R2 records; browser release ac611a58 contains all three with original checksums and versioned offline references. Code-only CI and private data tests passed. Hourly Sites reconciliation now deploys Worker changes only. No physical-device QA performed.

- 2026-12-10 — Frontend/Worker/content deployment separation: frontend Actions run 48465603683 succeeded and the live release endpoint reported frontend 1f587e7, with the independent content pointer unchanged. Worker v58 is live. Optional quiz script no longer blocks a shell release before a bank exists; content and infrastructure deploy independently.

- 2026-12-10 — Scoped roadmap notes and blocked claims: API, CLI, concurrency tests and all three private note scopes updated live; 184 tasks preserved. Blocked release reason covered by unit tests.
- 2026-12-10 — Publish-job cancellation: maintenance-scoped API/CLI and tests; obsolete job `e76fcd9b…` cancelled and its terminal receipt verified live. Source retained.
