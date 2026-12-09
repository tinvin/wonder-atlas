// After `next` or `ship` pushes a commit straight to origin/main (built with a temporary index),
// bring the local checkout up to date. Otherwise the pushed files stay untracked here and the next
// `git pull --ff-only origin main` aborts with "untracked working tree files would be overwritten".
//
// When the current branch has no commits of its own (HEAD is an ancestor of origin/main), local
// copies identical to origin/main (untracked new files, or edited tracked ones) are set aside and the
// branch is fast-forwarded, so the same content comes back as committed files. If the fast-forward
// is refused, the set-aside files are written back unchanged.
// A branch with commits of its own is left alone. Returns a short note, or null.
import { spawnSync } from 'node:child_process';
import { readFileSync, rmSync, writeFileSync } from 'node:fs';

const git = (...a) => spawnSync('git', a, { encoding: 'utf8' });

export function syncCheckout(paths) {
  if (git('merge-base', '--is-ancestor', 'HEAD', 'origin/main').status) {
    return 'Your branch has commits of its own, so it was not fast-forwarded to main.';
  }
  const removed = [];
  for (const p of paths) {
    const onMain = git('rev-parse', '-q', '--verify', `origin/main:${p}`).stdout.trim();
    const local = git('hash-object', '--', p);
    if (!onMain || local.status || local.stdout.trim() !== onMain) continue;
    removed.push([p, readFileSync(p)]);
    const tracked = !git('cat-file', '-e', `HEAD:${p}`).status;
    if (tracked) git('checkout', '-q', 'HEAD', '--', p); else rmSync(p);
  }
  const merge = git('merge', '--ff-only', '-q', 'origin/main');
  if (merge.status) {
    for (const [p, bytes] of removed) writeFileSync(p, bytes);
    return `Could not fast-forward this checkout to main (${(merge.stderr || merge.stdout).trim().split('\n')[0]}).`;
  }
  return null;
}
