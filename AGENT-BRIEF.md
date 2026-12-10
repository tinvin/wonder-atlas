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
- `--skip id,id` passes over items you already found blocked, so a stuck item
  does not trap every new worker. Release a blocked claim and say why in your report.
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
image: https://example.org/direct-picture.jpg
alt: What the picture shows.
credit: Optional; who made the picture, if the source says

Narration text, a few sentences, read aloud for this card. Each card is one
picture, so keep it near the per-picture word budget that `check-packs` reports.
```

Front matter may also hold `credit`, `image-source` and `hub: id | Title | cover`.
`source`, `credit` and `image-source` can be set per pack, section or shelf as
defaults. `sources.mjs` is the authority for the grammar.
Images must be JPEG, PNG, WebP, AVIF or GIF (a GIF contributes its first frame).

Validate packs before queueing. The code-only checkout has no taxonomy, so export the live
tree first and point the checker at it:

```sh
node scripts/export-authoring-tree.mjs /private/tree
node scripts/check-packs.mjs --root /private/tree /private/pack.md
```

## Pictures

Any image source is allowed; licences and credits are cleared separately, outside
this workflow. Never fail or skip an item over image rights, and treat roadmap
wording such as "official", "approved" or "permitted imagery" as a request for
accurate pictures of the exact subject, not a licence gate. `credit` is optional:
copy one when the source gives it, never invent one, and keep `image-source` (or a
scene's `source`) pointing at the real page the picture came from. A picture with
no credit is marked "Credit to be confirmed" (`npm run credits:todo`).

`image:` takes any direct HTTPS URL to a JPEG, PNG, WebP, AVIF or GIF that a
plain download can fetch: Commons and Wikipedia files, franchise wiki files,
official or press pages, game artwork collections and so on. `npm run images:find
-- "<words>" [source] --sheet out.jpg` searches and prints ready-to-paste lines:

| Source | Flag | Good for |
|---|---|---|
| iNaturalist | (default) | Animals and plants, by life stage (`--stage larva`) |
| Any MediaWiki | `--site <host>` | Games, shows, films: a Fandom wiki (`<subject>.fandom.com`) or the subject's own community wiki |
| Wikipedia | `--wiki` | The lead picture of articles, including products and characters |
| Wikimedia Commons | `--commons` | Photos, diagrams, history |
| NASA | `--nasa` | Space and spaceflight |
| Art Institute of Chicago | `--art` | Art, myths, history, crafts |
| Openverse | `--openverse` | Flickr and museum photos |
| Already on the site | `--local` | Reuse a card picture (`local:` in a story) |

A roadmap item may list `imageSites` (wiki hosts known to work for its subject);
search those first with `--site`. Subject-specific hosts live on roadmap items in
R2, never in Git: add or correct them with `npm run next -- put` (send the whole
item; `put` replaces it). `--site` leaves out files its host refuses to serve to the build. Wikimedia and
Openverse often answer 429 to shared cloud IPs: switch source rather than loop.
If a story needs more distinct pictures than search finds, look for a fan wiki or
official gallery for that subject before giving up, and shorten the story to the
pictures you can match.

If no live section fits a new topic, link the closest existing section and say so
in your report, or queue a structure update (see [CONTENT.md](CONTENT.md)).

## Prepare a story

A story is Markdown named `<id>.md`: front matter with `kind: story`, `title`,
`subtitle`, `contentNote`, `relatedWorlds` (live section IDs), `readingAge`,
`model`, `generated-at` and a `sources:` list of `- Title | https://...` lines, then
`## Chapter` headings with `### Scene` headings under them. Each scene takes
`image:` (or `local:`), `alt:`, optional `credit:` and `source:` (the picture's
page) as `key: value` lines, then its narration paragraph. Every scene needs its
own picture. `sources.mjs` (`parseStoryMarkdown`) is the authority.

The story tools read `content/` from the working directory, so run them from the
exported tree, not the checkout:

```sh
node scripts/export-authoring-tree.mjs /private/tree
mkdir -p /private/tree/content/stories && cp /private/<id>.md /private/tree/content/stories/
cd /private/tree
node /path/to/checkout/scripts/check-stories.mjs <id>
node /path/to/checkout/scripts/story-review.mjs sheet <id> --out /private/sheet.jpg
node /path/to/checkout/scripts/story-review.mjs approve <id> --by "<your model>"
# then ship from the checkout with --review /private/tree/content/story-reviews/<id>.json
```

Look at the sheet before approving: each picture must show what its scene says.

## Publish

Use stable IDs and record the actual authoring model and UTC generation time.
Use factual sources, image alt text, and the story visual review when applicable.
Existing credits and license metadata may accompany content; licences are optional.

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
that job hash for an immediate run. A successful run logs the job and release
hashes. A failed run logs `<job> failed at <stage>: <reason>` (stages: read-job,
read-release, images, narration-cache, narration, publish, complete-job). The job stays
queued, so fix the cause and redispatch the same job hash, or resubmit a corrected pack.
Check the live collection or the authenticated browser preview before
completing the roadmap claim. Story text is not in the public bundles, so for a
queued story the publisher log line `<job> <release>` matching `browserRelease`
at `$ATLAS_SITE_ORIGIN/api/atlas-release` is the evidence. A job that keeps
failing stays queued and fails every scheduled run: fix it, resubmit a corrected
source, or report it for removal rather than leave it. If a release changes while you prepare a direct
delta, read the current release and recheck the delta before retrying.

See [CONTENT.md](CONTENT.md) for the structure format and the
[storage runbook](docs/atlas-storage.md) for payloads and recovery.
