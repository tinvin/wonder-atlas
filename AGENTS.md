# Wonder Atlas

Run `npm test` and `npm run build:shell` before submitting application changes.
Stage explicit paths and keep franchise and R2 material out of the repository. Keep main linear and
use normal non-force Git updates.

## Owner inbox

When your work needs an action you cannot do yourself that someone with Sites
and GitHub credentials can, such as a Worker deployment, a Sites setting or
secret, an Actions setting, a credential scope or a cutover step, add a request to [OWNER-INBOX.md](OWNER-INBOX.md) and commit it
with the change that needs it. Don't stop to wait for it, and don't work around
it. Decisions, questions and reviews don't go in the inbox: put them in your
report or on the roadmap. Agents with Worker or Sites access should check the inbox at the start of a
session and work through open items.

Start content work with the [agent guide](AGENT-BRIEF.md). Store published content, media and
publishing state in the existing R2 bucket. Preserve existing credits and provenance.

## Keep franchise and R2 material out of public Git

Git holds code and original text sources. Two kinds of material stay out of it,
in R2 or a private working directory:

- **Franchise or copyrighted material**: franchise titles, character and place
  names, quotes, third-party media, content IDs, test fixtures derived from
  franchises, custom pronunciation entries, and anything whose license does not
  allow public redistribution. Use invented names and neutral fixtures in public
  code, docs, tests, filenames, and commit messages.
- **Anything R2 already holds**: published datasets, built `*-data.js` scripts,
  generated media and audio, and other binaries. Commit the source a file is
  built from, not the built file.

Original, openly licensable authoring sources that R2 does not hold, such as the
Learn to Read curriculum, lexicon, lessons, books and SVG art in `reading/`,
belong in Git so they are reviewed and versioned with the code that checks them.

Enable the public-content Git hooks once per checkout with
`git config --local core.hooksPath .githooks`. If the checkout already uses
custom hooks, keep them and run the checks below or call these hooks from them.

- Before committing, run `npm run check:public` on the staged changes and `npm run check:public -- --tree` against the complete tracked path list.
- All top-level `dist/*-data.js` datasets are private R2 assets and hold data only; the code that reads them lives in Git (for example `dist/scale-core.js` and `dist/cutaway-core.js`, tested with neutral fixtures in `scripts/explorer-core.test.mjs`). Hydrate them with `scripts/export-authoring-tree.mjs` into a private authoring checkout to run their content validations. Never add them to Git.
- Before pushing, run `npm run check:public -- --range <remote-tip> HEAD`, or let
  the pre-push hook scan outgoing history. Use a zero commit ID for a new branch.
- For connector, API, or browser commits, validate the exact proposed changes and
  outgoing history in a local checkout before sending them to GitHub.

The scanner covers known franchise terms, generated catalog paths, and binary
additions. Review staged changes for franchise material outside the known list.
GitHub CI repeats the check after it receives the commits.

## Merging

Merge finished work into `main` and push it by default, without asking first, once
`npm test`, `npm run build:shell` and `npm run check:public` pass. Rebase onto
`origin/main` and fast-forward so main stays linear; never force-push main.

Pushing to `main` is how changes ship: frontend Actions publish the code shell, and the
hourly Sites sync deploys Worker changes from `main`. A routine Worker change needs no
owner inbox item.
