# Wonder Atlas content

The catalog, media, authoring sources and generated narration live in R2. See the
[storage runbook](docs/atlas-storage.md) for licensing and publication.

Use a private working directory for packs, stories, reviewed deltas and generated
assets. Give each item a stable ID and record its sources and image credit.
Changes use the active browser release ID as a precondition.

Publish prepared assets with `npm run ship -- <source> --r2 <delta.json> --assets <directory>`.
Supply `ATLAS_SITE_ORIGIN` and `ATLAS_CONTENT_TOKEN` at runtime. See the storage
runbook for the format of the reviewed delta.

In Claude Code cloud sessions the proxy injects the token for the Site host, so no
real secret is needed. Scripts that check for the variable still need a placeholder:
set `ATLAS_CONTENT_TOKEN=proxy-injected` for `restore-published-narration.mjs`, and a
43-character base64url dummy (for example 43 `A` characters) for `scripts/atlas-storage.mjs`.

Queue authored source with `npm run ship -- <source> --r2`. A queued story also
needs the review approval JSON, supplied via `--review <file>` or the private
authoring checkout's `content/story-reviews/<id>.json`. The command prints a job
ID. The publisher runs on a schedule or can be dispatched with that ID.
