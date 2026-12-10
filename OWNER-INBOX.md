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

Status: open

### 2026-12-10 — Scheduled publisher has never run

`.github/workflows/atlas-content.yml` has a cron (now `2-59/5 * * * *`), but GitHub
has recorded no `schedule` runs for it, only manual dispatches. Queued
publishing jobs therefore wait until an agent with Actions write access
dispatches the workflow. The redundant repository-variable job gate was removed; the publisher requires an active browser release. Verify a real schedule run and check Actions settings if none appears. Dispatches now
drain the whole queue, so any one run catches up, but agents without Actions
access depend on the schedule.

Update 2026-12-10: authenticated retry now persists dispatch status. A production retry returned github_dispatch_unconfirmed; an older manual run was active and another was waiting. Scheduling and dispatch connectivity still need investigation.

Status: open

### 2026-12-10 — Catalog term in one public `main` commit

Commit `1e22bdc` predates the public-content guard and carries a known catalog
term in its message and in two script diffs. The current tree is clean, and CI
now checks only a branch's own commits, so nothing is blocked. Removing it from
history needs a force-push of `main`, which the repository rules forbid, so it
is the owner's call whether to leave it.

Status: open

### 2026-12-10 — Scoped roadmap notes and blocked claims

Scoped notes updates and claim release with a recorded reason are implemented in
the roadmap API and `npm run next`. Clean up obsolete agent guidance and verify
the deployed operations. Preserve unrelated notes and tasks.

Status: code implemented; live verification and stale private notes audit pending

### 2026-12-10 — Cancel obsolete publish jobs

Implement maintenance-scoped cancellation with reason, preserve source and
terminal receipt, and resolve the obsolete job beginning `e76fcd9b` after
deployment. Respect an in-flight final publication; never roll back content by
cancelling a job.

Status: code implemented; live cancellation pending

### 2026-12-10 — Separate frontend, content and Worker deployments

Restore frontend CD using the checked code-only shell and a separate R2 pointer.
Keep schedule and build rules in Git, leave the content publisher separate,
and deploy Worker changes via Sites. See [deployment lanes](docs/atlas-storage.md#separate-deployment-lanes).

Status: code implemented; Worker rollout, frontend enablement and Actions verification pending

## Done

_Nothing yet._
