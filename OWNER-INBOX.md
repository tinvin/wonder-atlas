# Owner inbox

Actions for someone with Sites and GitHub credentials: Worker deployments, Sites
settings, secrets, Actions settings and publish or cutover steps that content and
code agents cannot do themselves. Not for decisions. Pick up open items, use your own judgment about order and approach,
and update each item's status here when it changes. Move finished items to
**Done** with a date and a one-line note. Never put secret values, tokens or
franchise material in this file.

## Adding a request

Any agent that needs owner or infrastructure action adds an item under
**Open** and commits it with the change that needs it, or on its own if no
change goes with it. Use a heading of the form `### YYYY-MM-DD — short title`
and describe the need and the reason, not a step-by-step fix. Only file
actions that someone with Sites and GitHub credentials can carry out, such as a
deploy, a setting, a secret, a scope or a publish. Don't file decisions,
questions, reviews or device testing here; put those in your report or on the
roadmap. Link the commits,
files or docs involved, say what is blocked until it's done, and end with
`Status: open`. Add to an existing open item instead of duplicating it.

## Open

### 2026-12-17 — Record narration for the new sub-hubs in Animals & Nature and Science & Space

A navigation pass (job `835e695b…`) groups the long flat lists under those two hubs into eight sub-hubs
(`nature-kinds`, `nature-habitats`, `nature-behavior`, `nature-plants-tiny`, `space-stars`, `body-tiny-world`,
`vehicles-giants`, `how-machines-work`) and reorders Earth & Rocks and History & Myths. Structure changes carry
no audio, so record `section-*.mp3` clips for the new hub titles with the narration pipeline and publish them as a
`narration` delta. Sections and cards are unchanged and keep their own narration.

A follow-up job retitles about sixty shelves in the non-franchise sections to Title Case and reorders the
Weather shelves, so their shelf heading clips need re-recording under the new titles too.

Status: open

### 2026-12-17 — Record narration for the regrouped vehicle sections in the film-franchise hub

Two new sections (`sw-ground-machines`, `sw-starfighters`) replaced two retired ones and were published
with text intros but no section intro clips. Their shelf heading "Starfighters" and the section titles have
no clips either; the cards kept their own narration. Record `section-*.mp3` intros for both sections (and the
shelf heading) with the narration pipeline, then publish them as a `narration` delta. The old routes redirect
through aliases.

### 2026-12-14 — Upload the iPhone and iPad launch pictures to R2

The installed app shows a black screen at startup until the page paints. `dist/index.html` now links
launch pictures (`apple-touch-startup-image`) for current iPhone and iPad sizes. They are binaries, so
they are not in Git: run `node scripts/make-splash.mjs`, then upload the 30 files it writes to
`dist/icons/` (`splash-<width>x<height>.png`) to the same R2 location as the other `/icons/` files.
Until they are served, iOS falls back to the black screen. After the first launch with them, remove
the app from the home screen and add it again, because iOS keeps the launch picture it first saw.
Status: open

## Done

- 2026-12-14 — Verified passcode access to the active Atlas release and photographic cutaways from a fresh, signed-out session. The live release was already enabled, and the deployed passcode access flag permitted browser sessions to read it.

- 2026-12-13 — Learn to Read publication canceled at the owner’s request. The item was retired from the roadmap and the frontend removal merged in `a9a648f`. The restricted source archive remains recoverable from catalog record `legacy-f08d064cd3184af9bb2ec95681e8fd3cd68e096fe455864e45ada85396d05954`.

- 2026-12-13 — Off-bucket catalog backup: snapshot `067bcae3-bc14-4428-bf19-ed4d9ca8848d` saved as four private ZIPs and downloaded back with matching checksums. Verified 9,402 record heads, 9,854 revisions and 9,353 blobs, recovered the catalog in isolation, and restored 4,362 legacy files.

- 2026-12-10 — Worker for automated feature narration is live: Actions queued its own `narration` jobs, which published at 17:56 and 18:23 UTC, and `npm run narration:check` passes (passport, quiz, cutaway, scale, reading, section and heading lines).
- 2026-12-10 — Scheduled publisher: the cron fired (run 48621134059, 18:51 UTC), so Actions scheduling works. GitHub runs the five-minute schedule only sparsely; dispatches drain the whole queue, so any run catches up.

- 2026-12-10 — Passport and cutaway narration items closed: the publisher now records feature clips itself (see "Deploy the Worker for automated feature narration"); cutaway approval is a review on the roadmap milestones, not an inbox action.
- 2026-12-10 — Worker brought up to date through v58 (flags endpoint, queue status, reading and quiz kinds); remaining backup work moved to "Off-bucket backup of R2".

- 2026-12-10 — Visual explorer storage cutover: GitHub main 2e78c36, Worker v60 and frontend Actions run 48543428372 (attempt 2) verified live. Three data scripts are restricted R2 records; browser release ac611a58 contains all three with original checksums and versioned offline references. Code-only CI and private data tests passed. Hourly Sites reconciliation now deploys Worker changes only. No physical-device QA performed.

- 2026-12-10 — Frontend/Worker/content deployment separation: frontend Actions run 48465603683 succeeded and the live release endpoint reported frontend 1f587e7, with the independent content pointer unchanged. Worker v58 is live. Optional quiz script no longer blocks a shell release before a bank exists; content and infrastructure deploy independently.

- 2026-12-10 — Scoped roadmap notes and blocked claims: API, CLI, concurrency tests and all three private note scopes updated live; 184 tasks preserved. Blocked release reason covered by unit tests.
- 2026-12-10 — Publish-job cancellation: maintenance-scoped API/CLI and tests; obsolete job `e76fcd9b…` cancelled and its terminal receipt verified live. Source retained.
