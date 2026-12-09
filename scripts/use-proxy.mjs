// Import first in any script that uses fetch. Node's fetch ignores HTTPS_PROXY unless
// NODE_USE_ENV_PROXY=1 is set at startup, so behind a proxy (cloud agent sessions) the
// script restarts itself once with it set. Without a proxy (CI, laptops) nothing happens.
import {spawnSync} from 'node:child_process';
const proxy=process.env.HTTPS_PROXY||process.env.https_proxy;
if(proxy && process.env.NODE_USE_ENV_PROXY!=='1'){
  const run=spawnSync(process.execPath,['--no-warnings',...process.execArgv,...process.argv.slice(1)],{stdio:'inherit',env:{...process.env,NODE_USE_ENV_PROXY:'1'}});
  process.exit(run.status??1);
}
