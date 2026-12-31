# Wonder Atlas content

Follow the [agent guide](AGENT-BRIEF.md) to authenticate, claim, publish, and
verify work. Keep franchise or copyrighted authoring files and generated media
in a private working directory; original text sources R2 does not hold, such as
`reading/`, are versioned in Git. The [storage runbook](docs/atlas-storage.md) describes the prepared
media delta.

## Review and remove content

`/cms` (behind the browser passcode) lists every live item, from cards, stories and quiz questions to
scale stops, cutaways, Learn to Read lessons and books, and older catalog entries, in one table with
search, type, hub, section, issue, model and date filters, sortable columns and CSV export. The
Coverage tab counts items per hub and section and shows how many cards have a picture, narration, a
fact and recorded provenance. Copy IDs or JSON from a selection to hand work to an agent.

**Flag** sends selected items to the same queue as reader reports, with a reason and a note for the
fixer; the content agent turns them into fixes first. With an editor key, flags are marked as the
owner's (`owner: true`), skip the readers' daily limit, and are not second-guessed by triage. Open
flags show on their rows (the "flagged" issue filter) and in the Flags tab, where they can be
dismissed. "← Atlas" returns to the app.

The **Roadmap** tab (editor key) lists every roadmap item in claim order, with search and kind,
status and check filters. Each item shows whether its content is live: a card tranche's section and
card count, a story's ID, or a fix's target. "Needs a look" lists finished items that are not live
and stories still open although they are live. Planned, unclaimed items can be added, edited (other
fields are kept), moved to the top or bottom of the queue, or removed with a reason. Agents claim
the first available item of a kind, so position is priority: `POST /api/atlas-content/roadmap/move`
with `{"kind","id","to":"top"|"bottom"}`, or `npm run next -- move <kind> <id> <top|bottom>`.

Cards and stories can be removed there with an editor key (a content API credential with `write` and
`review`). The page calls `POST /api/atlas-content/cms/remove` with
`{"expected":"<live release ID>","kind":"card"|"story","ids":[...],"reason":"optional"}`, which
rewrites the live bundle and publishes it as a new release. A shelf left empty is dropped; emptying a
section is refused (use a structure change). Each removal is logged privately in R2 with the full
items; `GET /api/atlas-content/cms/removed` (or the Removed tab) returns them for restoring.

## Change the structure

Packs may include hubs and add sections or shelves with their cards. A prepared
card delta can also include a `structure` object. For navigation changes only,
submit a private JSON file such as:

```json
{
  "kind": "structure",
  "provenance": {"model": "your-actual-model", "generatedAt": "2026-01-01T00:00:00Z"},
  "structure": {
    "hubs": [{"id": "outdoors", "title": "Outdoors", "cover": "rivers"}],
    "routes": [{"id": "rivers", "parent": "outdoors", "order": 0}],
    "shelves": [{"section": "rivers", "name": "Basics", "title": "Start here", "order": 0}],
    "aliases": {"waterways": "rivers"}
  }
}
```

A card delta (`kind: "card"`) may also carry `structure`, and it can regroup content:

- Add `"move": true` to a card change to move an existing card to another section or shelf. The new `item` can
  reuse the card's picture and narration by path. Without `move`, a card on another shelf is refused.
- Add `"removeSections": [{"id": "old-section", "redirect": "new-section"}]` to `structure` to retire a section.
  It must have no cards left after the moves in the same delta and no child routes. Its route, title and
  shelf layout are dropped, and it and any alias that pointed at it now redirect to `redirect`.
- `structure.layout` (`[{"section", "shelves": [{"title", "cards": [card IDs]}]}]`) sets the complete, ordered shelves of
  existing sections, and may draw cards from other sections. It also works in a navigation-only update, has no
  card limit, and leaves card dates alone, so regrouped cards don't reappear under What's new. Every card of a
  listed section must be placed somewhere. Combine it with `removeSections` to retire a section it empties.
- `structure.legacyShelves` (`{"route": [{"title","from":[source shelf names]}]}`) reorders or retitles the shelves of an older route.
- Declare a replacement with `sections` as usual (`id`, `title`, `intro`, `parent`, `order`).

IDs in this example refer to existing content except for the new hub and alias.
Positions are zero based. A hub cover points to a real content section, and a hub
needs a child. New sections are introduced with cards. A route title change
preserves its ID and existing aliases. An optional `expected` pins a structure
update to a reviewed browser release.

## Publish a question bank

A compiled question bank (`quiz-bank.js`, one `const atlasQuizBank = {...};`
assignment with `version` 2 and unique item IDs, at most 192 KiB) reaches the
browser release as a `quiz` job. Supply a private meta file with the job's
provenance of the bank. A `license` is optional, as for other content; when
present it is never inferred and `unreviewed` is refused:

```json
{
  "provenance": {"model": "your-actual-model", "generatedAt": "2026-01-01T00:00:00Z"},
  "license": {"id": "CC0-1.0", "source": "https://example.org/license", "attribution": "Optional credit"},
  "expected": "optional-reviewed-release-id"
}
```

`npm run ship -- /private/quiz-bank.js --meta /private/quiz-meta.json --r2`
checks the bank and queues it. The publisher parses the assignment as JSON
without running it, and stages `/quiz-bank.js` against the active release with
the supplied license and provenance. A stale `expected` fails the job at
`prepare-quiz`.

## Publish Learn to Read data and media

The curriculum, lexicon and audio schema and the audition rules are in
[docs/learn-to-read.md](docs/learn-to-read.md).

The compiled Learn to Read data (`reading-data.js`, built from `reading/` by
`node scripts/reading.mjs build`, one `window.ReadingData={...};` assignment, at most
384 KiB) reaches the browser release as a `reading` job. The meta file has the same
fields as the question bank (required `provenance`, optional `license`, optional
`expected`):

`npm run ship -- /private/reading-data.js --meta /private/reading-meta.json --r2`

The file must be named `reading-data.js`. The publisher parses the literal as JSON
without running it, checks lesson, book and audio references, and stages
`/reading-data.js` against the active release. The whole queue entry must fit the
existing 512 KiB limit; a current build is about 320 KB, or about 360 KB as a job, so
no limit change is needed. Past roughly 400 KB of data, split rarely used parts
(like the full lexicon, already a separate media file) out of the script first.

Media is not part of the job. Pictures (`/media/reading/*`) and clips
(`/audio/reading/*`) are ordinary reviewed browser assets that the Actions identity
may already stage by path prefix. Publish them with the existing direct path, in
batches of at most 24 files per live release (the active release's `maxChanges`),
with the data script last so the app never references a clip that is not live:

```sh
npm run storage -- stage "$ATLAS_SITE_ORIGIN" /private/reading-batch-017.json /private/build/dist
```

Each manifest has a `source`, the `expected` release ID and up to 24
`{path, sha256, license?, provenance}` files, and
`stage` uploads the bytes as blobs. About 2,100 clips need roughly 90 batches;
generate the manifests with a small private script that sorts paths and chunks them.
Rerunning a batch is safe because unchanged blobs are reused. A queued media kind is
deliberately not provided: each queue entry is capped at 512 KiB, so bytes would
need a second upload path and a reviewer-visible batch plan for little benefit.
