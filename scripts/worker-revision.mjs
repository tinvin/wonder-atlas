#!/usr/bin/env node
// Compare deployed Worker source with GitHub commits without comparing the
// independently published frontend or content. Read immutable Git objects.
import {execFileSync} from 'node:child_process';
import {createHash} from 'node:crypto';
import {resolve} from 'node:path';
import {pathToFileURL} from 'node:url';

const inputs = ['worker', '.openai/hosting.json', 'scripts/package-worker.mjs',
  'scripts/offline-shell.mjs', 'scripts/worker-revision.mjs', 'package-lock.json', 'npm-shrinkwrap.json',
  'pnpm-lock.yaml', 'yarn.lock', 'bun.lock', 'bun.lockb'];
const packageKeys = ['type', 'main', 'exports', 'imports', 'engines', 'packageManager',
  'dependencies', 'optionalDependencies', 'peerDependencies', 'devDependencies', 'overrides'];
function canonical(value) {
  if (Array.isArray(value)) return value.map(canonical);
  if (value && typeof value === 'object') return Object.fromEntries(
    Object.keys(value).sort().map(key => [key, canonical(value[key])]));
  return value;
}
export function workerRevision(repo, ref = 'HEAD') {
  const git = (...args) => execFileSync('git', ['-C', repo, ...args], {encoding:'utf8'});
  const commit = git('rev-parse', '--verify', '--end-of-options', ref+'^{commit}').trim();
  const tree = git('ls-tree', '-r', '-z', commit, '--', ...inputs);
  const pkg = JSON.parse(git('show', commit+':package.json'));
  const runtime = Object.fromEntries(packageKeys.filter(key => key in pkg).map(key => [key,pkg[key]]));
  runtime.scripts = Object.fromEntries(['build','build:shell'].filter(key => key in (pkg.scripts || {})).map(key => [key,pkg.scripts[key]]));
  const fingerprint = createHash('sha256').update(tree).update('\0')
    .update(JSON.stringify(canonical(runtime))).digest('hex');
  return {commit, fingerprint};
}
if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  const [repo = '.', ref = 'HEAD'] = process.argv.slice(2);
  console.log(JSON.stringify(workerRevision(repo, ref)));
}
