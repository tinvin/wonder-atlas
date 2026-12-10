# Wonder Atlas

Run `npm test` and `npm run build:shell` before submitting application changes.
Stage explicit paths and keep the app repository code-only. Keep main linear and
use normal non-force Git updates.

Infrastructure and Site-owner requests wait in [OWNER-INBOX.md](OWNER-INBOX.md);
agents with Worker or Sites access should check it at the start of a session.

Start content work with the [agent guide](AGENT-BRIEF.md). Store content, media, authoring sources
and publishing state in the existing R2 bucket. Preserve existing credits and provenance.

## Keep public Git code-only

Keep franchise titles, character and place names, quotes, media, content IDs,
test fixtures derived from franchises, and custom pronunciation entries in R2 or
a private working directory. Use invented names and neutral fixtures in public
code, docs, tests, filenames, and commit messages.

Enable the public-content Git hooks once per checkout with
`git config --local core.hooksPath .githooks`. If the checkout already uses
custom hooks, keep them and run the checks below or call these hooks from them.

- Before committing, run `npm run check:public` on the staged changes.
- Before pushing, run `npm run check:public -- --range <remote-tip> HEAD`, or let
  the pre-push hook scan outgoing history. Use a zero commit ID for a new branch.
- For connector, API, or browser commits, validate the exact proposed changes and
  outgoing history in a local checkout before sending them to GitHub.

The scanner covers known franchise terms, generated catalog paths, and binary
additions. Review staged changes for franchise material outside the known list.
GitHub CI repeats the check after it receives the commits.
