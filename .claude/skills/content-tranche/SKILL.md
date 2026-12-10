---
name: content-tranche
description: Hands-off content agent. Pops items off the Wonder Atlas content roadmap and processes them in fixed-size tranches at fixed parallelism using cheap Haiku worker agents. Use when asked to run, continue, or budget content work ("next tranche", "run content agent").
---

# Content tranche runner

Orchestrator (you) stays thin. Haiku workers do the content work. Follow
`AGENTS.md` and `AGENT-BRIEF.md` for every rule on claiming, packs, publishing and
the public-content checks; this skill only adds the loop.

## Settings (edit here to change behaviour)

| Setting | Value | Meaning |
|---|---|---|
| `UNIT` | `story` | One roadmap item per unit. Alternative: `images:N` = a pack of N images (use `npm run next -- tranche`). |
| `TRANCHE_UNITS` | 1 | Units per tranche, run before stopping. |
| `PARALLELISM` | 2 | Workers running at once. Claims are leased, so workers never collide; each extra worker multiplies spend. |
| `WORKER_MODEL` | `haiku` | Model for workers. Pack front matter `model:` must be the real ID (`claude-haiku-5-5`). |
| `AUTO_CONTINUE` | true | Keep refilling worker slots as each finishes until the roadmap is empty or a stop condition (step 4) hits. |
| `MAX_TRANCHES` | unlimited | Hard cap per invocation; the user can say "stop" at any time. |

If the user passes overrides (e.g. `/content-tranche units=2 tranches=3`), use them.

## Loop

1. Preflight once: `ATLAS_SITE_ORIGIN` and `ATLAS_CONTENT_TOKEN` set (see guide);
   `git config --local core.hooksPath .githooks`; `npm run next -- list`
   to confirm items are available. If none, report and stop.
2. For each unit in the tranche, spawn ONE worker with the Agent tool
   (`model: "haiku"`, `run_in_background: false` while parallelism is 1; for
   parallelism N, spawn N in one message). Use the worker prompt below.
3. Read only each worker's final report. Do not re-read its files.
4. Stop immediately (do not start more units) if any worker reports `FAILED`,
   a `401`, a public-check hit, or a release it could not verify. Release the
   lease (`npm run next -- release ...`) if the worker did not.
5. After the tranche, print: units done/failed, item IDs, release hashes, and
   the next roadmap item. If `AUTO_CONTINUE` is false, stop and wait.

## Worker prompt (fill in UNIT)

> You are a content worker for Wonder Atlas in /home/user/wonder-atlas. Read
> AGENTS.md and AGENT-BRIEF.md first and follow them exactly. Do exactly one
> unit: claim it with `npm run next -- <UNIT>`, keep the lease ID private, write
> the pack or story in a private directory outside the repo (never commit
> content, franchise names, or media to Git), validate with `check-packs` /
> story lint and the story visual review where applicable, ship with
> `npm run ship`, wait with `npm run queue -- watch <JOB>` until it reads
> `published`, then `complete` the claim with that job's `release` (not the
> live release: a later job may already have replaced it). Use real
> sources, alt text, and credits; record `model: claude-haiku-5-5` and the true
> UTC time. On any failure, `release` the lease. Do not touch other items or
> Git. Final report, max 6 lines: `DONE|FAILED`, item ID, release/job hash,
> one-line note.

## Rights policy

Owner decision (2026-12-10): no licensing or credit gate in this loop. Workers
use any image source and do not fail items for missing licences. Public-Git
rules in `AGENTS.md` are unchanged: content, media and franchise names stay
out of Git.

## Budget notes

- The orchestrator cannot measure quota. Budget is expressed as unit count; ask
  the user to compare their usage meter after the first tranche and adjust
  `TRANCHE_UNITS`.
- Do not use Agent for anything but workers; do no content work inline.
- Image fetches from Commons may 429: workers should use `--local` or another
  source rather than retry loops.

## Lessons from first runs

- Workers should dispatch the publisher themselves (`gh api -X POST
  repos/tinvin/wonder-atlas/actions/workflows/atlas-content.yml/dispatches -f
  ref=main -f 'inputs[id]=<JOB_HASH>'`); if their `gh` token is invalid, the
  orchestrator dispatches and relays the result.
- Story text is not in the public bundles. Verify with the publisher run log
  (job hash -> release hash) matching live `/api/atlas-release`.
- A job that fails at `narration-upload` stays queued and fails every
  scheduled run; fix or resubmit rather than leave it.
- `get_session` exposes `rate_limit_info` (status, reset time). Check it between
  tranches and stop if status is not `allowed`.
