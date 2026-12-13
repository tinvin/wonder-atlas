# Wonder Atlas storage migration

The legacy release Worker uses the `BUCKET` binding and serves hashed R2 shards. The catalog uses the same binding under `catalog/v2/`. Reviewed browser releases use `browser/v1/`. The existing app and its service worker can load those releases through their current URLs after promotion.

## Browser access

Configure `ATLAS_PASSCODE_SHA256` and `ATLAS_PASSCODE_SESSION_KEY` as Sites secrets to enable the browser unlock screen at the existing HTTPS URL. Use an unpredictable passcode and a separate random 32-byte signing key in hexadecimal. The signed, secure cookie expires after one year. Rotating either secret invalidates existing browser sessions. MCP, catalog, and CI paths continue to use their own credentials.

Enable `ATLAS_PASSCODE_LIMIT_ATTEMPTS=1` for a short passcode. The unlock form shares a ceiling of 12 submissions per ten-minute window. To rotate the passcode, replace `ATLAS_PASSCODE_SHA256` in Sites production environment variables with the SHA-256 of the new value and deploy. The signing key can stay in place.

For a release explicitly approved for the passcode audience, set `ATLAS_BROWSER_PASSCODE_ACCESS=1` and `ATLAS_BROWSER_APPROVED_RELEASE` to the exact staged release ID. After deploying the configuration, a same-origin POST to `/_atlas-activate-release` with `{"expected":"<stage ID>"}` and a valid browser session enables that stage. The consumed stage ID cannot authorize another activation.

## Agent access

With `ATLAS_FULL_AGENT_ACCESS=1`, the owner's connected Wonder Atlas tool can issue a separate 24-hour credential through `content_access_token`. Use the returned token as `ATLAS_CONTENT_TOKEN` for the content API. Keep it in session memory. Existing registered agent tokens receive all content API scopes under the same switch. Each agent still authenticates with its own valid credential. Turning off the switch disables session tokens and restores the configured scopes for registered agents.

The Worker exposes `/api/atlas-content/` when the runtime secret `ATLAS_CONTENT_AGENT_HASHES` is configured. Store a JSON map from SHA-256 of each random base64url token to an object containing `id` and `scopes`. Generate a different 32-byte token per agent and deliver it through that agent's secret store. The `id` is recorded with changes. Remove its hash to revoke access. Send tokens as bearer credentials over HTTPS. On an owner-private Site, an external client also needs supported access through the Sites dispatch layer.

| Scope | Operations |
| --- | --- |
| `read` | List record heads, read current or historical records, and fetch media referenced by a readable revision |
| `upload` | Upload an immutable media object under its SHA-256 |
| `write` | Create, update or tombstone an individual record |
| `review` | Approve public visibility metadata or roll back a record |
| `maintain` | Inspect usage, create and inspect snapshots, and run collection |

Grant `read` only to agents entitled to restricted content. The Site's owner can also call the `content_record` tool from its connected plugin. Browser readers receive a projection of reviewed assets. Unreviewed records and catalog history require authentication. To withdraw an already published path, publish a change with its `record` set to null. Existing device caches reconcile with the new inventory on their next completed service-worker update.

| Request | Behavior |
| --- | --- |
| `GET /records` | Return record IDs and current revision hashes |
| `GET /records/{id}?version={hash}` | Read a committed revision. Omit the query to read the live revision. |
| `PUT /records/{id}` | Create with `If-None-Match: *` or update with the latest quoted `If-Match` value |
| `DELETE /records/{id}` | Tombstone using the latest quoted `If-Match` value |
| `POST /records/{id}/rollback` | Create a revision based on the supplied `version` with `If-Match` |
| `PUT /blobs/{sha256}` | Upload verified raw bytes, up to 16 MiB per object |
| `GET /records/{id}/media/{sha256}` | Fetch record media, with optional revision and byte range |
| `GET /stats` | Count stored objects and bytes in the catalog namespace |
| `GET or POST /browser-release` | Read browser release status or publish reviewed asset changes against the expected release ID |
| `POST /browser-baseline` | Stage an owner-only browser release that reuses the verified legacy R2 shards |
| `GET /browser-preview?path=...` | Read a staged response with maintenance credentials |
| `POST /adopt-legacy` | Copy the pinned live R2 assets directly into restricted catalog records in resumable batches |
| `GET or POST /backups` | List or create snapshot manifests |
| `GET /backups/{id}` | Fetch a snapshot manifest |
| `GET or POST /gc` | Preview collection or apply it with JSON containing `"confirm":"delete-unreachable"` |

Use stable identifiers. Record payloads contain `kind`, `visibility`, `license`, `provenance`, `data` and `media`. A media reference contains `hash`, `type` and `bytes`. Licensing metadata is optional. Existing source and credit fields are preserved. Catalog writes reuse unchanged blobs, return a precondition failure on stale edits and retry catalog pointer contention when independent records change. Historical revisions and snapshot manifests retain the media they reference. Collection considers unreachable objects only after 24 hours and holds a catalog lock during deletion.

The catalog currently uses one conditional head document. Statistics and collection perform paginated inventory scans. For a large inventory, run collection in preview first and measure runtime before enabling deletion. Export to a separately backed-up destination to protect against loss of the bucket itself.

## Import and export

Prepare a complete manifest from the pinned legacy source checkout and the matching published release. Include each content source file, data asset and media file intended for migration. Each entry carries its relative path and SHA-256. Preserve available licensing and provenance in the import artifacts. The importer places files in restricted legacy records and retrieves every stored file to verify its bytes. Existing records must match exactly on rerun.

```json
{
  "source": "repo and release identifiers",
  "files": [
    {"path": "media/example.webp", "sha256": "64 lowercase hex characters", "license": {"id": "unreviewed"}}
  ]
}
```

```sh
npm run storage -- import https://example.com migration.json /path/to/pinned-content
npm run storage -- audit /path/to/pinned-shell
npm run storage -- stage https://example.com reviewed-assets.json /path/to/pinned-content
npm run storage -- export https://example.com BACKUP_ID /path/to/export
npm run storage -- verify-export /path/to/export
npm run storage -- restore /path/to/export /path/to/restored-content
npm run test:storage
```

Supply `ATLAS_CONTENT_TOKEN` through the runtime secret store. Use a credential with `read` and `maintain` for backups. The export verifies historical revisions and media digests and writes the snapshot manifest after verification. `verify-export` repeats those checks offline. `restore` also verifies the export before recovering legacy files. It includes restricted material, so keep the destination access-controlled. A portable S3 implementation must implement conditional create and replacement using the storage adapter contract in `worker/content-store/r2.mjs`.

`audit` enumerates the browser data scripts and offline inventory from a pinned `index.html`, `sw.js` and `offline-manifest.json`. `stage` imports reviewed assets and updates a staged browser projection in batches of 24. The draft projection remains inactive until a reviewer promotes it. After activation, each batch changes only the selected paths. Promote with `POST /browser-release` using the current release ID as `expected`, an empty `changes` list and `promote: true`. Promotion requires `ATLAS_BROWSER_CATALOG=1` and checks the active HTML and service-worker templates for missing data files.

Use `node scripts/atlas-license-index.mjs <atlas-content.js> <stories-data.js> <offline-manifest.json> <output>` to preserve the existing card and story image credit and source associations. The index leaves their review status unreviewed.

To copy the current release without re-downloading it, call `POST /adopt-legacy` with the exact legacy release `source` and an `offset` of zero. Use the returned `next` until it equals `total`. A request with `dryRun: true` reports the inventory and batch size. This copies published browser data and media. Import source-only authoring files from the matching Git revision separately. Legacy copies remain restricted until licensing has been reviewed.

An owner-only Site can stage its existing release using `POST /browser-baseline` and its exact legacy `source`. This requires `ATLAS_OWNER_BROWSER=1` and verifies the previously deployed offline inventory. Its browser release pins the app shell and the media already in R2. This avoids duplicating the entire release to cut over. Runtime reads enforce verified Site owner identity after activation. Signed-in Safari and the installed iPad app still need live and offline verification before removing any Git payloads.

To pause a browser projection using an operator with `review` and `maintain`, call `POST /browser-release` with the current revision in `expected` and `pause: true`. The existing legacy release becomes the browser reader again. Set `ATLAS_BROWSER_CATALOG=0` on an emergency redeploy before restoring an older Worker that lacks owner-only projection checks.

Subsequent authors can upload only changed assets and stage one batch without a GitHub Actions build. For an individual card or story with browser-ready narration and media, `node scripts/atlas-content-delta.mjs <current-script> <delta.json> <new-script>` updates the existing data bundle without running the catalog compiler. Supply a `kind` of `card` or `story` and `changes` containing the stable `id` and full replacement `item`. Cards also need a section ID and shelf title. The legacy intake and narration workflows remain in service until their producers submit directly to the catalog. Build deployment archives with `ATLAS_PACKAGE_SHELL_ONLY=1` only after verified live cutover.

Use `node scripts/atlas-split-shell.mjs <current-html> <app-shell-html> <core-data-js>` to move the inline legacy world descriptions and image index values out of the application shell. Stage the emitted `/core-data.js` before shipping the revised shell.

Prepare the shell in a disposable checkout from the pinned app revision. Write the split HTML back to `dist/index.html` and keep the extracted data outside the archive. Stage that data as the reviewed `core-data.js` asset. Then package and check against the active R2 projection.

```sh
ATLAS_PACKAGE_SHELL_ONLY=1 node scripts/package-worker.mjs
npm run storage -- verify-shell "$ATLAS_SITE_ORIGIN" dist/client/__atlas_baseline /path/to/extracted/core-data.js
```

The shell package includes the core data route in the offline app shell and excludes the data file itself. The check compares the extracted data byte-for-byte against R2 and confirms the packaged shell's catalog scripts are available on one active release. After parity and backup verification, deploy with `ATLAS_APP_SHELL_ASSETS=1`. For rollback, redeploy the retained compatibility package and clear that variable.

## Publish a card pack or story

Run the existing pack validation, picture checks and story visual review. Prepare the media and complete browser-ready records with the existing image and narration producers. Then publish through the optional R2 path.

```sh
npm run ship -- <pack-or-story> --r2 <reviewed-delta.json> --assets <prepared-assets-directory>
```

Set `ATLAS_SITE_ORIGIN` and inject `ATLAS_CONTENT_TOKEN` through the agent's secret configuration. The publishing credential needs `read`, `upload`, `write`, `review` and `preview`. Owners may issue a short-lived publisher by setting the Sites secret `ATLAS_CONTENT_PUBLISHER` to JSON containing `hash` (the SHA-256 of the 32-byte base64url token) and `expires` (the UTC Unix time in milliseconds).

The reviewed delta contains `kind` (`card` or `story`), `source`, `expected` (the active browser release ID), optional `bundleLicense`, `changes` (stable IDs and full browser-ready items), and `assets` (new or changed files with relative paths, full SHA-256 hashes and optional licensing metadata). Cards require `section` and `shelf` on each change. Existing media can be reused by path. A current Worker publishes the data bundle and up to 95 referenced media files with one release pointer update. The publisher uploads the media first, then merges the delta into the bundle of the release that is live at that moment and publishes both; if another publication wins the release pointer in between, it merges again onto that release (up to five tries), so concurrent publishers never overwrite each other and a long upload does not fail because another release went live meanwhile. The `expected` check applies when the publish starts. Older Workers advertise no limit and the client keeps their 23-file media limit. To add a shelf in an existing section, set `createShelf: true` on its first card change. To add a section, declare it once in `sections` with `id`, `title`, and optional `parent`, `intro`, and `order`, then include its cards in `changes`. The publisher adds the section to the browser taxonomy.

With a local compiler output, set `fromBuild: true` in the reviewed delta and list the stable IDs in `changes`. Point `--assets` at the prepared build folder containing `atlas-content.js` or `stories-data.js` and its media. The publisher reads the selected items from that bundle, checks any supplied shelf and section against the build, and merges only those items into the active release. Keep the expected release and asset checksums in the delta.

Card deltas also carry the short spoken labels in `narration`: `headings` maps a card or shelf title to its `heading-*.mp3` clip, and `sections` maps a section ID to its `section-*.mp3` intro. Only the titles of the changed cards and their shelves, and the sections they touch, are accepted. With `fromBuild: true` and no `narration`, the publisher takes the titles of the selected cards and shelves, and the intros of new sections, from the build. Every referenced clip must be in `assets` or already in the active release; the publisher names any that is missing.

`node scripts/restore-published-narration.mjs` reuses matching live clips before recording. On the owner-only Site, public reads return 401, so set `ATLAS_CONTENT_TOKEN` (with `preview` or `maintain`) to read the active release through the content API instead. Without it, every clip is recorded again.

The command verifies referenced media, archives the validated authoring source in restricted storage, and reports the new release ID after reading the updated bundle back. The lower-level `npm run publish:content -- <origin> <reviewed-delta.json> <prepared-assets-directory>` publishes an already validated delta. Use the output release ID to confirm publication before moving the roadmap entry.

## Reader reports (flags)

Every content screen has a small, faint ⚑ control: picture cards (exhibits and the picture reader), story scenes, quiz questions, reading lessons and books, the Scale Explorer and the cutaway drawings. It lives in `dist/feedback.js` and `dist/feedback.css`, and each screen mounts it with `AtlasReport.button(target)`. A quick tap only shows a "Hold to report" hint; a one-second press and hold (or keyboard activation) opens a dialog with a reason and an optional note, and nothing is sent until the reader presses Send.

`POST /api/atlas-flags` accepts the report from the site's own origin only, as JSON up to 6 KiB, and stores one object per browser, item and day under `flags/<day>/` in the same private R2 bucket (create-only, through the storage adapter). The record holds the content kind (`card`, `story`, `quiz`, `lesson`, `book`, `scale` or `cutaway`), its stable ID, a position such as a scene or page, the reason (`wrong-picture`, `low-quality`, `wrong-fact`, `sounds-wrong`, `not-relevant`, `not-for-kids` or `other`), the picture and narration paths, the item's text, a random per-browser ID and an optional note of 300 characters. It does not keep an IP address, user agent or account. Each browser is limited to 20 reports a day and the site to 250, after which the endpoint returns 429. Older pages that send only picture-card fields (`cardId`, `description`) are still accepted. A report sent with a content-API credential that has the `review` scope, as the content manager (`/cms`) does, skips both limits and is stored with `owner: true`. Flags are separate from catalog records, so snapshots and collection ignore them. Reports never go to GitHub.

`GET /api/atlas-flags?cursor=...` pages through flags and `DELETE /api/atlas-flags?key=...` clears one. Both use the content API's agent credentials and need the `review` scope. The former editor feedback route, `POST /api/atlas-feedback`, now writes into the same `flags/` queue (marked `editor: true`, under an all-zero browser ID) for pages cached before this change; it no longer starts a workflow or opens GitHub issues.

`npm run flags:review` is a maintainer tool that shows each flagged item's text, and its picture when it has one, to a Claude model and writes a verdict (`ok`, `replace`, `remove` or `human`; reports about how narration sounds go to `human`) to the gitignored `flag-reviews/` directory. It never edits content. Supply `ATLAS_SITE_ORIGIN` and `ATLAS_CONTENT_TOKEN` to read flags, `ANTHROPIC_API_KEY` to call the model, and `--media <directory>` (or `ATLAS_MEDIA_DIR`) for a private directory that holds the pictures, such as an exported tree. `--dry-run` lists work without calling anything, `--ack` deletes a flag from the site after it has a verdict, and `--clear <key>` deletes one flag (the content agent uses it once the fix is live). These values belong in the session's secret store, not in the repository. A Worker deployment is needed before the endpoint is live.

The `content-tranche` skill picks flags up: each run starts by triaging open flags, queues a `fix-<target>-<date>` roadmap item for each one that holds, fixes the live item in place under its existing ID, and clears the flags only after the fix is published. Flags it cannot judge (for example how narration sounds) go in its report for a person.

## Production cutover

1. Confirm the deployment's actual audience and intended use satisfy [ChatGPT Sites Terms](https://openai.com/policies/chatgpt-sites-terms/) and review which material can be hosted and shared. Plus includes Sites hosting. The public [Sites limits documentation](https://help.openai.com/en/articles/20001339-creating-and-using-chatgpt-sites) does not publish a numeric managed R2 quota or an independent S3 endpoint entitlement. Use the supported Worker binding and measure storage and runtime in the target account.
2. Capture the live release identifier and inventory. Import and verify its data, the matching source files, and provenance while the legacy release remains active. Make a snapshot after adopting the published release and importing source-only files. Verify an off-bucket export and recover the legacy files into a clean directory. Compare recovered paths and checksums against the pinned inventory before removing anything from Git.
3. Stage the reviewed browser projection and adapt the remaining content and story producers to submit individual records and changed media. Verify that content-only publication updates the browser and service worker without running an app build, and that the client applies the update between activities.
4. Compare the old and new route, data and media inventories. Test stories, photos, quizzes, reading, feedback, reloading and offline play in Safari and the standalone PWA on the iPad. Test anonymous requests for historical and restricted URLs.
5. Switch the existing URL after parity, then retire content build dispatch and remove the migrated payloads from the current Git tree. Keep the old release and Git history for rollback. Take a separate approval before any Git history rewrite.

The current publisher checks the active R2 browser release at runtime; its GitHub schedule does not depend on a repository variable. Leave legacy cutover variables unchanged until verification is complete.

## Code-only repository cutover

Before switching the live shell, stage the extracted core script against the
current browser release and validate it with the shell verification command.
Store the extracted pronunciation array in the restricted catalog record
`publisher-pronunciation`, under `data.entries`. Local narration and auditions
can load a copy through `ATLAS_PRONUNCIATION_FILE`.

To scan all narration for words the voice may mispronounce, export an authoring
tree (with `dist/index.html` copied in), then run
`node scripts/pronunciation-lines.mjs <tree> > lines.json` and
`python scripts/pronunciation-scan.py lines.json <out>` with the Kokoro venv
(plus `pip install wordfreq`) and `ATLAS_PRONUNCIATION_FILE` set. The scanner
drops common words and words the dictionary already covers, adds the phonemes
espeak-ng will actually produce, and writes a few TSV batches. Give each batch to
a cheap reviewer agent that reads the file itself and writes only flagged words,
so the full list never passes through the orchestrator. Curate the flags, then add them to
`publisher-pronunciation` with `approved` false; they take effect only after an
audition (`npm run pronunciation:audition`) and approval. Avoid entries for
words of one or two letters, or names whose parts are ordinary words: matching
ignores case and treats a hyphen as a space.

Build with `npm run build:shell`. Sites consumes the Worker and shell package
from `dist/`. Set `ATLAS_APP_SHELL_ASSETS=1` on Sites after R2 parity passes.
Keep the current deployment available for rollback.

Set `ATLAS_ACTIONS_REPOSITORY_ID` on Sites to the new repository's numeric ID.
The Worker verifies GitHub's signed OpenID Connect claims for that ID,
`.github/workflows/atlas-content.yml` on `main`, the
`wonder-atlas-production` environment, and a GitHub-hosted runner. Create that
environment in the new repo. Once a live smoke test passes, set
`ATLAS_STORAGE_CUTOVER=r2` on Sites and to disable the legacy release path. The scheduled queue publisher independently checks the active release. Source and
narration revisions remain in R2. Public workflow output identifies jobs and
releases by hash.

## R2 roadmap

Import once with `npm run next -- seed /path/to/private-archive-checkout` using
a credential with maintenance scope. The import retains archived and open items
and refuses to overwrite an initialized roadmap. Use the [agent guide](../AGENT-BRIEF.md)
for the commands that agents use after initialization.

## Local authoring tree

A local compile (`content.mjs`, narration) needs the browser data files, `core-data.js`, a taxonomy that lists the live legacy routes, and the pronunciation overrides. Export them from the active release instead of using an old checkout: `ATLAS_CONTENT_TOKEN=... node scripts/export-authoring-tree.mjs <directory>`. It writes `dist/*.js`, `content/taxonomy.json` (with a `legacy` list that `content.mjs` adds to the built-in routes) and `pronunciation.json` (set it as `ATLAS_PRONUNCIATION_FILE`). Copy the split `dist/index.html` from the code checkout next to them; `legacyNarration` reads the card catalog from it and from `core-data.js`.


## Agent service diagnostics

From a Git checkout, use the existing `ATLAS_SITE_ORIGIN` and
`ATLAS_CONTENT_TOKEN` settings (the token needs the `read` scope).

```sh
npm run storage -- diagnostics
git fetch origin main
npm run storage -- diagnostics "$ATLAS_SITE_ORIGIN" origin/main
npm run queue -- status JOB_HASH
bash scripts/ci-status.sh
```

| Check | What the result tells you |
| --- | --- |
| Worker revision | The running package's Git SHA and runtime fingerprint. The optional Git ref compares fingerprints, so a documentation-only main commit can still match. A missing stamp means the package has no verified source identity. |
| Queue and R2 | The Worker lists at most one queue entry to verify that R2 responds. The content and frontend pointer reads report their results independently. A null value on a successful pointer read means there is no release there. |
| Agent and Actions access | The report shows your effective scopes and whether repository identity and dispatch are configured. The actual workflow run verifies GitHub token acceptance and dispatch permissions. |
| Publish job | The receipt gives the stage and workflow link. If the GitHub lookup fails, status shows why and still returns the stored receipt. |
| Frontend | `ci-status.sh` checks the live frontend SHA and the latest main workflow run, whether triggered by a push or manually. The Worker and browser content each have their own release records. |

The bearer-authenticated `GET /api/atlas-content/diagnostics` returns the same
read-only report. It can include partial failures, which the CLI reports with a
nonzero exit code. Site owners can also see service status via
`content_publisher_status`. The probes do not test writes, dispatch a workflow,
or create a deployment.

For HTTP 503 errors, match the Atlas request ID from the CLI or Actions log
against the Worker log. Keep the failing operation, HTTP status and Actions run
link with the ID. If the response has only a Cloudflare edge request ID, use it to
identify the edge response. Logs omit credentials, request bodies and catalog
paths. Use Sites deployment history for versions that failed to publish or never
started serving, and use the live fingerprint to verify the version that
actually serves traffic.

## Separate deployment lanes

- Frontend: [atlas-frontend.yml](../.github/workflows/atlas-frontend.yml) builds the code-only shell on main pushes that touch frontend inputs, then publishes the checked shell to R2 through the dedicated production OIDC route. The content pointer is unchanged. Set Sites variable `ATLAS_FRONTEND_CD=1` after deploying and verifying the Worker; disabling it restores the bundled shell. The live release endpoint includes the frontend revision independently of content.
- Content: [atlas-content.yml](../.github/workflows/atlas-content.yml) runs hourly at minute 2 (GitHub schedules are best effort) or on dispatch and updates the reviewed browser release only.
- Worker: contributor changes go through GitHub code CI, then the owner-authorized Sites reconciler publishes the tested main revision with its existing binding and secrets. Never deploy a Worker through the frontend route. Keep the previous version for rollback. See the Worker delivery procedure below.
- Queue: `npm run queue -- cancel JOB_HASH "reason"` requires maintenance scope; the source remains private and the receipt is terminal. If a job is finalizing, wait and inspect status before retrying cancellation.

## Visual explorer data
All top-level `*-data.js` scripts, including the three visual explorer bundles, are R2 browser assets, not frontend code.
The explorers' code is frontend code in Git: `scale-core.js` defines `ScaleCore` and
`cutaway-core.js` defines `CutawayCore`, and the page loads each before its data. The
data files only call into them (`ScaleCore.use(checkpoints)`, `CutawayCore.add(pilots)`,
drawing with `CutawayCore.draw`), and `scripts/explorer-core.test.mjs` tests the code
with invented fixtures in CI. An older combined data file that defines the whole object
itself still works, because it replaces the core when it loads.
They retain their original browser URLs; the shell and offline cache receive
content-versioned URLs from the active release. The features are additive so
a missing dataset during a rollback does not break the rest of the shell.
Code-only CI validates the wiring and denylist; private content tests run
when the scripts are hydrated into the ignored `dist/` paths. Run
`node --test scripts/cutaways.test.mjs scripts/scale.test.mjs` in that
hydrated checkout before publishing any data edit. Use the storage stage
command with a manifest of changed files and hashes to publish them, and
verify both assets through authenticated browser preview. Do not commit
the manifest, actual data, artwork or narration to public Git.

### Worker delivery procedure

1. Change Worker source or its runtime packaging inputs in GitHub. Anyone can
   submit a pull request; only trusted maintainers may merge or push main.
   No contributor needs production credentials.
2. `Test Atlas code` runs on PRs and main pushes. It checks the public code,
   runs tests, builds the shell, and records the tested Worker fingerprint.
3. The Sites deployment controller requires a successful **push** CI run for
   the exact current main SHA; PR CI alone is not sufficient. Compare the
   Worker fingerprint of that commit with the latest successfully deployed
   Sites source, using `node scripts/worker-revision.mjs <checkout> <sha>`.
   The fingerprint includes the Worker tree, hosting and build inputs, and
   relevant package configuration/lockfiles, not routine frontend or content.
4. If different, check for unexplained Sites-only changes, package the pinned
   commit with `npm run build:shell`, and use the supported Sites deployment
   flow. Verify the live Worker fingerprint via diagnostics and compare the
   frontend and content pointers before and after the Worker deploy.
   Skip if already deployed or if another deploy is underway. Never deploy
   an untested revision, downgrade, force-push, or disclose runtime secrets.

The [Worker classifier](../.github/workflows/atlas-worker-label.yml) compares
the PR's runtime fingerprint with its merge base and applies the
`worker-deploy` label only when it changes. It runs trusted base code and
reads PR Git objects as data, without executing them. Wait for the classifier
before merging a Worker PR. Only merges with this label wake the Sites
controller. Routine frontend, content, and documentation PRs do not wake it.
The four-hour Sites reconciliation is a low-frequency fallback for direct pushes,
delayed CI, or missed events; use a labeled PR for prompt deployment.
GitHub Actions does not hold Sites credentials and does not upload executable
Worker code through an application endpoint. Content releases remain independent.

## Feature narration

The audience cannot read yet, so every line a child needs in the features
(Wonder Passport, Quiz, Cutaways and How it works, Scale Explorer, Learn to Read
instructions) is spoken, and only with recorded clips. Features never fall back
to the device voice or to text only, so every line needs a clip in the live
release. The browser plays a line by its track id through `dist/feature-voice.js`
(or `playTrack`), looked up in `atlas-content.js`:

| Track id | Map | New recordings | Lines |
| --- | --- | --- | --- |
| `<clip id>` (`passport-`, `cutaway-`, `scale-`, `qz-`, `reading-`) | `atlasSupplementalNarration` | `<clip id>-<script hash>.mp3` | screens' own lines (`FeatureVoice.LINES`), stamp moments, cutaway parts, steps and layers, scale checkpoints |
| `heading:<label>` | `atlasHeadingNarration` | `heading-<script hash>.mp3` | card, shelf and story titles; quiz bank questions, hints, answers' reasons, basket names, mascot and versus lines |
| `section:<route>` | `atlasSectionNarration` | `section-<script hash>.mp3` | hub and section titles (passport pages, quiz starts) |

- **Lines.** `scripts/feature-narration.mjs` reads them from the same code and
  data the browser runs: `FeatureVoice.LINES` in `dist/feature-voice.js`,
  `stampNarration` in `dist/passport-store.js` with the release's
  `atlasTaxonomy`, the titles in `atlasContentSections` and `stories-data.js`,
  every spoken line of `quiz-bank.js`, `CutawayCore.narration()` plus layer
  labels from `cutaway-data.js` and `how-it-works-data.js`, and each Scale
  Explorer checkpoint's name and words from `scale-data.js`. A supplemental clip
  is current when its file name carries the line's script hash; a heading or
  section clip counts when the label has one (the card pipeline records titles
  too). Learn to Read's isolated sounds, words and sentences are reading data with
  their own audition gate (docs/learn-to-read.md), not feature lines.
- **Recording.** Every run of the publisher workflow starts with *Record feature
  narration* (`node scripts/atlas-actions-publish.mjs --narration`). It asks the
  Worker to queue a `narration` job for the active release and the workflow's
  revision (`POST /api/atlas-actions/queue` with `{"kind":"narration"}`; a
  finished job for the same pair is not queued again), then records each
  missing or changed line with the Kokoro voice, `narration-voice.json` and
  the private pronunciation dictionary. A clip whose script hash matches the
  published index, or the R2 narration cache, is reused. The job publishes the
  audio and the updated narration maps as one release (up to 95 clips) and
  queues a follow-up job for the next release while clips remain. The step
  keeps going for up to 20 minutes (`ATLAS_NARRATION_MINUTES`); a larger backlog,
  such as a new quiz bank, fails the step and the next scheduled run continues
  it, so the frontend deploy gate waits until every line has a clip whose audio
  is in the release.
- **Dictionary changes.** Once every feature line has a clip, the same job records again what the
  pronunciation dictionary now says differently and the publisher can read from the release
  (`scripts/narration-refresh.mjs`): older catalog cards get an `entry-<track>-<script hash>.mp3` clip in
  `atlasSupplementalNarration`, and one story per release gets new audio and timings, keeping the speech
  hash it was recorded with as `speechHash`. Lines in plain text are never recorded again. Section cards
  keep their narration text only in their pack, so publish the pack again to re-voice them.
- **Triggers.** Frontend pushes: the frontend deploy requests a publisher run
  and waits for its narration step before the new shell goes live
  (`scripts/await-feature-narration.mjs`). Data changes: publishing an explorer
  dataset creates a release, which the next publisher run (scheduled, or any
  dispatch) narrates. On demand: `gh workflow run atlas-content.yml`.
- **Check.** `npm run narration:check` (with `ATLAS_CONTENT_TOKEN`) lists every
  feature line without a recorded clip in the live release and exits non-zero.
