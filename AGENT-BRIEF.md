# Wonder Atlas agent guide

Start from the current `main`. Use Node 22+ and Python 3. Keep franchise or
copyrighted source documents, reviews, media, roadmap exports, configuration and
credentials in a private working directory. Run the commands below from the code
checkout. Publish content through R2 and use Git for application changes and
original text sources R2 does not hold. Apply the
[public-content checks](AGENTS.md#keep-franchise-and-r2-material-out-of-public-git)
before sending commits to GitHub.

## Connect

Set `ATLAS_SITE_ORIGIN=https://dj-wonder-atlas.vinm286.chatgpt.site`. Inject
`ATLAS_CONTENT_TOKEN` through the session's secret store. It must be a 43-character
base64url string; where the session's proxy injects the real credential, any
placeholder of that shape passes the local check. The CLIs restart themselves with
`NODE_USE_ENV_PROXY=1` when `HTTPS_PROXY` is set, so a `401` that curl does not
reproduce means the token is wrong, not the proxy. In a Claude cloud session the
proxy injects the credential for the site host: set the token to 43 `A`s and go on;
unset variables are not a blocker. In ChatGPT, the owner can use Wonder Atlas's
`content_access_token` tool. Elsewhere, use the registered credential supplied by
the owner.

Read live files (story data, card data, pictures, narration) only with
`npm run atlas:get -- <site-path> <output-file>`, which goes through the content
API. Never `curl` bare site paths such as `/stories-data.js` or `/media/...`:
they are behind the reader passcode, and their `401 Unlock Wonder Atlas first.`
says nothing about your token. A publishing credential needs
`read`, `write`, `upload`, `preview`, and `review`. The Actions runner uses
GitHub OIDC automatically.

## Claim work

- `npm run next -- list` reads the roadmap from R2.
- `npm run next -- story` selects and claims the next available story. Use
  `tranche` or `feature` for other tasks. Add an ID to claim a specific item or
  `--no-claim` to inspect without claiming. Never run a claiming command to read
  its usage; `npm run next -- --help` prints it without contacting the server.
- Keep the returned `lease.id` private. Claims last 90 minutes. Renew while
  working, release when pausing, and complete only after verifying the live
  release.

```sh
npm run next -- renew story STORY_ID LEASE_ID
npm run next -- release story STORY_ID LEASE_ID "Blocked: reason"
npm run next -- notes series /private/series-notes.json
npm run next -- complete story STORY_ID LEASE_ID RELEASE_HASH
npm run next -- put story STORY_ID /private/task.json
npm run next -- remove tranche TRANCHE_ID "Superseded by NEW_ID"
```

The task JSON needs a title and can include the brief and other planning fields.
Notes replace only the selected scope (series, stories or features), with a
concurrency check; retrieve the current notes before editing. Release a blocked
claim promptly with a short reason; the task becomes available again. Remove only
duplicate or superseded tasks that are neither claimed nor delivered; the item
moves to the roadmap's `removed` list with the reason, and `put` restores it.

## Prepare a card pack

A roadmap `packPath` names a file in a private checkout, not this repository. Write
the pack yourself as Markdown in your private directory, named with a stable ID
(`<id>.md`). Fields are `key: value` lines straight under a heading.

```md
---
model: your-actual-model
generated-at: 2026-01-01T00:00:00Z
source: https://example.org/default-source
---
# section-id
title: Section title
parent: existing-parent-id
intro: One sentence about the section.

## Shelf title

### Card title
id: optional-card-id
description: One line shown on the card.
fact: One surprising, checkable fact.
source: https://example.org/page-that-supports-the-text
image: https://commons.wikimedia.org/wiki/File:Example.jpg
alt: What the picture shows.
credit: Photographer, licence (omit for Commons; the importer reads it)

Narration text, a few sentences, read aloud for this card. Each card is one
picture, so keep it near the per-picture word budget that `check-packs` reports.
```

Front matter may also hold `credit`, `image-source` and `hub: id | Title | cover`.
`source`, `credit` and `image-source` can be set per pack, section or shelf as
defaults. `sources.mjs` is the authority for the grammar.
Images must be JPEG, PNG, WebP, AVIF or GIF (a GIF contributes its first frame).

Validate before queueing. The code-only checkout has no taxonomy, so export the live
tree first and point the checker at it:

```sh
node scripts/export-authoring-tree.mjs /private/tree
node scripts/check-packs.mjs --root /private/tree /private/pack.md
```

`find-images --commons` can hit HTTP 429 from shared cloud IPs. Wait a few minutes
or use `--local`, iNaturalist (animals and plants) or another source rather than
looping.

## Maintain pronunciation

Follow the [pronunciation runbook](docs/pronunciation.md) to audit new names, audition
private dictionary changes and refresh affected recordings.

## Publish

Use stable IDs and record the actual authoring model and UTC generation time.
Use factual sources, image alt text, and the story visual review when applicable.
Existing credits and license metadata may accompany content.

```sh
# Publish prepared media directly
npm run ship -- /private/pack.md --r2 /private/delta.json --assets /private/build/dist
# Queue source for image ingestion, narration, and publication
npm run ship -- /private/pack.md --r2
npm run ship -- /private/story.md --r2 --review /private/story-review.json
# Queue a structure update, or apply it directly with --now
npm run ship -- /private/structure.json --r2
npm run ship -- /private/structure.json --r2 --now
# Queue a compiled question bank (see CONTENT.md) for the browser release
npm run ship -- /private/quiz-bank.js --meta /private/quiz-meta.json --r2
```

A direct publish returns a release hash. A queued publish returns a job hash,
which is also the receipt ID in ChatGPT's `content_pack_status` tool.

```sh
npm run queue -- list pending
npm run queue -- list finished
npm run queue -- status JOB_HASH
npm run queue -- watch JOB_HASH
npm run queue -- source JOB_HASH /private/job.json
npm run queue -- source JOB_HASH /private/recovered.md --raw
npm run queue -- retry JOB_HASH
npm run queue -- cancel JOB_HASH "Superseded or blocked: reason"
```

Source retrieval requires a read credential; the JSON envelope includes the
original kind, filename, source and (for stories) review. Use `--raw` only for
the original source text; it does not include the review. The CLI refuses to
overwrite an existing output file. Keep all retrieved files private. Status
and list never contain source text. Lists accept a cursor as the third argument.
The status includes the current stage, run URL, attempt, timestamps, sanitized
failure reason and release hash when published. A failed job remains queued for
retry; an interrupted run is detected from GitHub when available.

If an agent command fails before a queue receipt exists, run
`npm run storage -- diagnostics` with your usual Site origin and read
credential. The report shows the Worker build, R2 reads and queue listing,
the content and frontend pointers, your scopes, and publishing configuration.
See [agent service diagnostics](docs/atlas-storage.md#agent-service-diagnostics)
for comparing the Worker with Git and tracing a failed workflow request.

Retry requires write and review scopes and requests the production
[publisher workflow](https://github.com/tinvin/wonder-atlas/actions/workflows/atlas-content.yml)
with the same hash. The named job runs first, then the rest of the queue. If dispatch is unavailable, use GitHub's Run workflow with
the job hash or wait for the scheduled publisher. A corrected source produces
a new job hash; do not retry the obsolete job. A maintainer can cancel it with
a reason. Cancellation preserves source and a terminal receipt; it cannot undo
a published release. Public logs emit only job hashes,
stage names and fixed error codes. Live progress is best-effort and does not
block publication if recording fails. A completed receipt takes precedence over
progress. Historical receipts may lack timestamps and run details.

For direct publishing, the reviewed delta must contain `kind`, `expected`
(the current release hash), `source`, `provenance` (including a nonempty
`source`, authoring model and UTC timestamp), `changes` and `assets` (relative
paths and SHA-256 hashes). See the storage runbook for the full format.
Check the live collection or authenticated browser preview before completing the
roadmap claim. If the release changes while preparing a delta, read the current
release and recheck the delta before retrying.

For normal Worker changes, submit a GitHub PR, wait for the Worker classifier
to apply `worker-deploy`, and merge after CI passes. This wakes production
delivery; direct pushes are picked up by the four-hour fallback. No manual
deployment is normally needed. See the
[Worker delivery procedure](docs/atlas-storage.md#worker-delivery-procedure).
If a task is blocked on an action that needs Sites or GitHub credentials (a
failed Worker deploy, a Sites secret or variable, an Actions setting or a missing
scope), add a request to
[OWNER-INBOX.md](OWNER-INBOX.md) and mention it when you report back.

See [CONTENT.md](CONTENT.md) for the structure format and the
[storage runbook](docs/atlas-storage.md) for payloads and recovery.
