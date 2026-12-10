# Wonder Atlas agent guide

Start from the current code-only `main`. Use Node 22+ and Python 3. Keep source
documents, reviews, media, roadmap exports, configuration and credentials in a
private working directory. Run the commands below from the code checkout. Add
content through R2 and use Git for application changes. Apply the
[public-content checks](AGENTS.md#keep-public-git-code-only) before sending
commits to GitHub.

## Connect

Set `ATLAS_SITE_ORIGIN=https://dj-wonder-atlas.vinm286.chatgpt.site`. Inject
`ATLAS_CONTENT_TOKEN` through the session's secret store. It must be a 43-character
base64url string; where the session's proxy injects the real credential, any
placeholder of that shape passes the local check. The CLIs restart themselves with
`NODE_USE_ENV_PROXY=1` when `HTTPS_PROXY` is set, so a `401` that curl does not
reproduce means the token is wrong, not the proxy. In ChatGPT, the owner
can use Wonder Atlas's `content_access_token` tool. In Claude or a shell, use the
registered credential supplied by the owner. A publishing credential needs
`read`, `write`, `upload`, `preview`, and `review`. The Actions runner uses
GitHub OIDC automatically.

## Claim work

- `npm run next -- list` reads the roadmap from R2.
- `npm run next -- story` selects and claims the next available story. Use
  `tranche` or `feature` for other tasks. Add an ID to claim a specific item or
  `--no-claim` to inspect without claiming.
- Keep the returned `lease.id` private. Claims last 90 minutes. Renew while
  working, release when pausing, and complete only after verifying the live
  release.

```sh
npm run next -- renew story STORY_ID LEASE_ID
npm run next -- release story STORY_ID LEASE_ID
npm run next -- complete story STORY_ID LEASE_ID RELEASE_HASH
npm run next -- put story STORY_ID /private/task.json
```

The task JSON needs a title and can include the brief and other planning fields.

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

A direct publish returns a release hash. A queued publish returns a job hash.
The [publisher workflow](https://github.com/tinvin/wonder-atlas/actions/workflows/atlas-content.yml)
runs on its schedule. If you have GitHub Actions write access, dispatch it with
that job hash for an immediate run; that run publishes the named job first, then the
rest of the queue, so a dispatch cancelled while waiting is covered by the next one. A successful run logs the job and release
hashes. A failed run logs `<job> failed at <stage>: <reason>` (stages: read-job,
read-release, prepare-<kind>, images, narration-cache, narration-setup, narration,
narration-upload, publish, complete-job). The job stays
queued, so fix the cause and redispatch the same job hash, or resubmit a corrected pack.
Check the live collection or the authenticated browser preview before
completing the roadmap claim. If a release changes while you prepare a direct
delta, read the current release and recheck the delta before retrying.

If a task is blocked on the Site owner or on infrastructure (a Worker deploy,
a Sites secret or variable, a missing scope or an approval), add a request to
[OWNER-INBOX.md](OWNER-INBOX.md) and mention it when you report back.

See [CONTENT.md](CONTENT.md) for the structure format and the
[storage runbook](docs/atlas-storage.md) for payloads and recovery.
