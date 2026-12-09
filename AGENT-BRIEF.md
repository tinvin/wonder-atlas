# Wonder Atlas agent guide

Start from the current code-only `main`. Use Node 22+ and Python 3. Keep source
documents, reviews, media, roadmap exports, configuration and credentials in a
private working directory. Run the commands below from the code checkout. Add
content through R2 and use Git for application changes. Apply the
[public-content checks](AGENTS.md#keep-public-git-code-only) before sending
commits to GitHub.

## Connect

Set `ATLAS_SITE_ORIGIN=https://dj-wonder-atlas.vinm286.chatgpt.site`. Inject
`ATLAS_CONTENT_TOKEN` through the session's secret store. In ChatGPT, the owner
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
```

A direct publish returns a release hash. A queued publish returns a job hash.
The [publisher workflow](https://github.com/tinvin/wonder-atlas/actions/workflows/atlas-content.yml)
runs on its schedule. If you have GitHub Actions write access, dispatch it with
that job hash for an immediate run. A successful run logs the job and release
hashes. Check the live collection or the authenticated browser preview before
completing the roadmap claim. If a release changes while you prepare a direct
delta, read the current release and recheck the delta before retrying.

See [CONTENT.md](CONTENT.md) for the structure format and the
[storage runbook](docs/atlas-storage.md) for payloads and recovery.
