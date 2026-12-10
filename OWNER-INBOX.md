# Owner inbox

Requests for the Site owner or infrastructure agent: Worker deployments, Sites
settings, secrets and cutover steps that content and code agents cannot do
themselves. Pick up open items, use your own judgment about order and approach,
and update each item's status here when it changes. Move finished items to
**Done** with a date and a one-line note. Never put secret values, tokens or
franchise material in this file.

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
  including parity, backup, rollback and iPad/Safari offline checks. Leave the
  cutover switches unset until that verification passes.

Report what you found, what you changed, and what still needs the owner, such
as Sites settings, secret values or approvals.

Status: open

## Done

_Nothing yet._
