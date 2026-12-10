# Wonder Atlas content

Follow the [agent guide](AGENT-BRIEF.md) to authenticate, claim, publish, and
verify work. Keep authoring files and generated media in a private working
directory. The [storage runbook](docs/atlas-storage.md) describes the prepared
media delta.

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
