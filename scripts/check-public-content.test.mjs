import assert from 'node:assert/strict';
import {spawnSync,execFileSync} from 'node:child_process';
import {createHash} from 'node:crypto';
import {cpSync,mkdirSync,mkdtempSync,rmSync,writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';
import test from 'node:test';

const root = fileURLToPath(new URL('../',import.meta.url));
const marker = 'Sample Franchise';
const digest = createHash('sha256').update('samplefranchise').digest('hex');

function fixture(t) {
  const cwd = mkdtempSync(join(tmpdir(),'atlas-public-'));
  t.after(()=>rmSync(cwd,{recursive:true,force:true}));
  const git = (...args)=>execFileSync('git',args,{cwd,encoding:'utf8',stdio:['ignore','pipe','pipe']}).trim();
  git('init','-q');
  git('config','user.name','Atlas test');
  git('config','user.email','atlas@example.invalid');
  mkdirSync(join(cwd,'scripts'));
  mkdirSync(join(cwd,'worker'));
  cpSync(join(root,'scripts/check-public-content.mjs'),join(cwd,'scripts/check-public-content.mjs'));
  cpSync(join(root,'worker/content-store'),join(cwd,'worker/content-store'),{recursive:true});
  writeFileSync(join(cwd,'scripts/public-content-fingerprints.json'),JSON.stringify({15:[digest]}));
  const check = (args=[],input='')=>spawnSync(process.execPath,['scripts/check-public-content.mjs',...args],
    {cwd,input,encoding:'utf8'});
  return {cwd,git,check,write:(file,text)=>writeFileSync(join(cwd,file),text)};
}

test('the staged check scans the index and keeps rejected content out of its output',t=>{
  const {git,check,write}=fixture(t);
  write('module.js','const sampleFranchise = "example";\n');
  git('add','module.js');
  write('module.js','const neutral = "example";\n');
  const blocked=check();
  assert.equal(blocked.status,1);
  assert.match(blocked.stderr,/module\.js/);
  assert.doesNotMatch(blocked.stderr,/sampleFranchise/i);

  git('add','module.js');
  assert.equal(check().status,0);
  write('pronunciation.json','[]\n');
  git('add','pronunciation.json');
  assert.match(check().stderr,/R2 content path/);
});

test('outgoing history catches a temporary leak and ignores ref deletions',t=>{
  const {git,check,write}=fixture(t);
  write('module.js','neutral\n');
  git('add','module.js');
  git('commit','-qm','Baseline');
  const base=git('rev-parse','HEAD');
  write('module.js',marker+'\n');
  git('commit','-qam','Change');
  write('module.js','neutral\n');
  git('commit','-qam','Restore');
  const head=git('rev-parse','HEAD');
  const ref='refs/heads/main';
  assert.equal(check(['--outgoing'],`${ref} ${head} ${ref} ${base}\n`).status,1);
  assert.equal(check(['--outgoing'],`(delete) ${'0'.repeat(40)} ${ref} ${head}\n`).status,0);
  assert.equal(check(['--range',head,head]).status,0);
});

test('outgoing history skips commits the remote already has on another branch',t=>{
  const {cwd,git,check,write}=fixture(t);
  write('module.js','neutral\n');
  git('add','module.js');
  git('commit','-qm','Baseline');
  const base=git('rev-parse','HEAD');
  write('module.js',marker+'\n');
  git('commit','-qam','Change');
  write('module.js','neutral\n');
  git('commit','-qam','Restore');
  const remote=join(cwd,'remote.git');
  git('init','-q','--bare',remote);
  git('push','-q',remote,'HEAD:refs/heads/main');
  write('other.js','neutral\n');
  git('add','other.js');
  git('commit','-qm','Feature');
  const head=git('rev-parse','HEAD');
  const ref='refs/heads/feature';
  // The feature branch's remote tip predates the change, which main already published.
  assert.equal(check(['--outgoing',remote],`${ref} ${head} ${ref} ${base}\n`).status,0);
  assert.equal(check(['--outgoing'],`${ref} ${head} ${ref} ${base}\n`).status,1);
});

test('commit message check catches known names and skips standard Git comments',t=>{
  const {check,write}=fixture(t);
  write('message',`Generic update\n# ${marker}\n`);
  assert.equal(check(['--message','message']).status,0);
  write('message',marker+'\n');
  assert.equal(check(['--message','message']).status,1);
});

test('visual-explorer content paths cannot enter Git or remain tracked',t=>{
  const {cwd,git,check,write}=fixture(t);
  mkdirSync(join(cwd,'dist'));
  for (const file of ['scale-data.js','cutaway-data.js','example-data.js']) {
    write('dist/'+file,'neutral synthetic test');
    git('add','dist/'+file);
  }
  assert.equal(check().status,1);
  assert.equal(check(['--tree']).status,1);
  git('rm','--cached','-f','dist/scale-data.js','dist/cutaway-data.js','dist/example-data.js');
  assert.equal(check(['--tree']).status,0);
});
