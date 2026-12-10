import {execFileSync} from 'node:child_process';
import {createHash} from 'node:crypto';
import {readFileSync} from 'node:fs';
import {contentPath} from '../worker/content-store/browser.mjs';

const git = (...args) => execFileSync('git', args, {encoding:'utf8',maxBuffer:32*1024*1024,
  stdio:['ignore','pipe','pipe']});
const digest = text => createHash('sha256').update(text).digest('hex');

// Fingerprints keep the known catalog names out of public source. Keys are normalized
// character counts. The scanner checks words, camel case, and joined words.
const fingerprints = new Map();
const known = JSON.parse(readFileSync(new URL('./public-content-fingerprints.json',import.meta.url),'utf8'));
for (const [length, values] of Object.entries(known)) fingerprints.set(Number(length),new Set(values));
const maximum = Math.max(...fingerprints.keys());

function hasFranchise(text) {
  const normalized = text.normalize('NFKD').replace(/\p{M}/gu,'')
    .replace(/([a-z])([A-Z])/g,'$1 $2').replace(/([A-Z])([A-Z][a-z])/g,'$1 $2').toLowerCase();
  const words = normalized.match(/[a-z0-9]+/g) ?? [];
  for (let i=0;i<words.length;i++) {
    let phrase = words[i];
    for (let j=i;phrase.length<=maximum;j++) {
      if (fingerprints.get(phrase.length)?.has(digest(phrase))) return true;
      if (j+1===words.length) break;
      phrase+=words[j+1];
    }
  }
  return false;
}

function privatePath(path) {
  return /^(?:content|roadmap|briefs)\//i.test(path) ||
    /^dist(?:\/(?:client|server|\.openai|media|audio|icons)\/|\/[^/]+\.(?:webp|png|jpg|jpeg|mp3|wav|ogg)$)/i.test(path) ||
    /(?:^|\/)(?:pronunciation(?:-overrides)?\.json|offline-manifest\.json)$/i.test(path) ||
    path.startsWith('dist/') && contentPath('/'+path.slice(5));
}

const problems = new Set();
const diffOptions = ['--no-ext-diff','--no-textconv','--no-renames','--diff-filter=ACMT'];
function checkDiff(label, args) {
  const paths = git('diff',...diffOptions,'--name-only','-z',...args,'--').split('\0').filter(Boolean);
  for (const path of paths) {
    if (hasFranchise(path)) {
      problems.add(label+': franchise term in a filename');
      continue;
    }
    if (privatePath(path)) {
      problems.add(label+': R2 content path '+JSON.stringify(path));
      continue;
    }
    const patch = git('--literal-pathspecs','diff',...diffOptions,'--no-color','--unified=0',...args,'--',path);
    let hunk = false;
    for (const line of patch.split('\n')) {
      if (line.startsWith('@@ ')) hunk = true;
      else if (line.startsWith('Binary files ') || hunk && line.startsWith('+') && hasFranchise(line.slice(1))) {
        problems.add(label+': binary or known franchise content in '+JSON.stringify(path));
        break;
      }
    }
  }
}

const emptyTree = '4b825dc642cb6eb9a060e54bf8d69288fbee4904';
const zero = /^0+$/;
function commitOf(ref) {
  return git('rev-parse','--verify','--end-of-options',ref+'^{commit}').trim();
}

function checkRange(base, head, knownRemote=[]) {
  if (zero.test(head)) return;
  head = commitOf(head);
  const range = [head];
  // Commits the remote already has are public already, so only new ones are checked.
  for (const sha of knownRemote) {
    try { range.push('^'+commitOf(sha)); } catch {}
  }
  // A missing base still allows a conservative check of the complete outgoing history.
  if (base && !zero.test(base)) {
    try { range.push('^'+commitOf(base)); } catch {}
  }
  for (const commit of git('rev-list',...range,'--').split('\n').filter(Boolean)) {
    const label = commit.slice(0,12);
    const parents = git('show','-s','--format=%P',commit).trim().split(' ');
    if (hasFranchise(git('show','-s','--format=%B',commit))) problems.add(label+': franchise term in commit message');
    checkDiff(label,[parents[0] || emptyTree,commit]);
  }
}

try {
  const [mode='--staged',...args] = process.argv.slice(2);
  if (mode==='--staged' && !args.length) checkDiff('staged',['--cached']);
  else if (mode==='--tree' && !args.length) {
    for (const path of git('ls-files','-z').split('\0').filter(Boolean)) {
      if (privatePath(path)) problems.add('tree: R2 content path '+JSON.stringify(path));
    }
  }
  else if (mode==='--message' && args.length===1) {
    const message = readFileSync(args[0],'utf8').split('\n').filter(line=>!line.startsWith('#')).join('\n');
    if (hasFranchise(message)) problems.add('staged: franchise term in commit message');
  } else if (mode==='--outgoing' && args.length<=1) {
    const knownRemote = args.length ? git('ls-remote','--heads','--tags',args[0]).trim()
      .split('\n').filter(Boolean).map(line=>line.split('\t')[0]) : [];
    for (const line of readFileSync(0,'utf8').split('\n').filter(Boolean)) {
      const [,head,,base] = line.trim().split(/\s+/);
      if (!head || !base) throw new Error('Invalid pre-push input.');
      checkRange(base,head,knownRemote);
    }
  } else if (mode==='--range' && args.length===2) checkRange(...args);
  else throw new Error('Use --staged, --tree, --message <file>, --outgoing, or --range <base> <head>.');

  if (problems.size) {
    console.error('Public repository check failed. Move catalog material to R2 or remove it from the proposed commits.');
    for (const problem of problems) console.error(problem);
    process.exitCode=1;
  }
} catch (error) {
  console.error('Public repository check could not complete: '+(error.status ? 'Git command failed.' : error.message));
  process.exitCode=1;
}
