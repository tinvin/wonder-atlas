const unlock = '/_atlas-unlock';
const cookieName = '__Host-atlas_session';
const duration = 365 * 24 * 60 * 60;
const encode = new TextEncoder();
const hex = bytes => Array.from(new Uint8Array(bytes), byte => byte.toString(16).padStart(2,'0')).join('');
const isHex = /^[a-f0-9]{64}$/;
const privateHeaders = {'cache-control':'private, no-store','x-content-type-options':'nosniff'};

function equal(a,b) {
  if (a.length !== b.length) return false;
  let mismatch = 0;
  for (let i=0;i<a.length;i++) mismatch |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return mismatch === 0;
}

function destination(input, url) {
  if (!input?.startsWith('/') || input.startsWith('//')) return '/';
  try {
    const target = new URL(input,url);
    if (target.origin === url.origin && target.pathname !== unlock) return target.pathname + target.search + target.hash;
  } catch {}
  return '/';
}

function loginPage(url, message='', status=200) {
  const next = destination(url.searchParams.get('next'),url);
  const action = unlock + '?next=' + encodeURIComponent(next);
  const html = '<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">'+
    '<title>Unlock Wonder Atlas</title><style>body{margin:0;background:#101b30;color:#fff5e4;font:18px system-ui,sans-serif;min-height:100vh;display:grid;place-items:center}main{width:min(26rem,85vw)}h1{font:2.5rem Georgia}label,input,button{display:block;font:inherit}input,button{box-sizing:border-box;padding:.7rem;width:100%;margin-top:.5rem;border-radius:.4rem}button{background:#ffd183;color:#20180d;border:0;margin-top:1rem}p{color:#f6c8a9}</style>'+
    '<main><h1>Wonder Atlas</h1><form method="post" action="'+action+'"><label for="passcode">Passcode</label>'+
    '<input id="passcode" name="passcode" type="password" autocomplete="current-password" maxlength="128" required>'+
    (message ? '<p role="alert">'+message+'</p>' : '')+'<button type="submit">Unlock</button></form></main></html>';
  return new Response(html,{status,headers:{...privateHeaders,'content-type':'text/html; charset=utf-8',
    'content-security-policy':"default-src 'none'; style-src 'unsafe-inline'; form-action 'self'; frame-ancestors 'none'; base-uri 'none'",
    'referrer-policy':'same-origin'}});
}

function sameOriginForm(request,url) {
  const origin = request.headers.get('origin');
  if (origin && origin !== 'null') return origin === url.origin;
  if (request.headers.get('sec-fetch-site') === 'same-origin') return true;
  try {
    return new URL(request.headers.get('referer')).origin === url.origin;
  } catch {
    return false;
  }
}

// Each client address gets its own ceiling, so guesses from one client cannot lock out the family.
async function reserveAttempt(bucket, now, client) {
  const seconds = 600;
  const window = Math.floor(now/seconds);
  const key = 'auth/passcode-attempts/' + hex(await crypto.subtle.digest('SHA-256',encode.encode(client))).slice(0,32) + '.json';
  for (let retry=0;retry<6;retry++) {
    const object = await bucket.get(key);
    const previous = object ? await object.json() : null;
    const used = previous?.window===window ? previous.used : 0;
    if (used>=12) return (window+1)*seconds-now;
    const onlyIf = object ? {etagMatches:object.etag} : new Headers({'If-None-Match':'*'});
    if (await bucket.put(key,JSON.stringify({window,used:used+1}),{onlyIf})) return 0;
  }
  return 5;
}

export async function passcodeAccess(request,env,readBody) {
  const url = new URL(request.url);
  if (!env.ATLAS_PASSCODE_SHA256 && !env.ATLAS_PASSCODE_SESSION_KEY) return null;
  if (url.pathname === '/mcp' || url.pathname.startsWith('/api/atlas-content/') ||
      url.pathname.startsWith('/api/atlas-ci/') || url.pathname.startsWith('/api/atlas-actions/')) return null;
  if (url.pathname==='/api/atlas-flags' && ['GET','DELETE'].includes(request.method)) return null;
  // CI and status scripts read the live release identifier anonymously. It names a commit, not content.
  if (url.pathname === '/api/atlas-release' && (request.method === 'GET' || request.method === 'HEAD')) return null;
  if (!isHex.test(env.ATLAS_PASSCODE_SHA256) || !isHex.test(env.ATLAS_PASSCODE_SESSION_KEY)) {
    return new Response('Atlas access is temporarily unavailable.',{status:503,headers:privateHeaders});
  }
  const sign = async expiry => {
    const key = await crypto.subtle.importKey('raw',encode.encode(env.ATLAS_PASSCODE_SESSION_KEY),
      {name:'HMAC',hash:'SHA-256'},false,['sign']);
    const value = expiry + ':' + env.ATLAS_PASSCODE_SHA256;
    return hex(await crypto.subtle.sign('HMAC',key,encode.encode(value)));
  };
  const now = Math.floor(Date.now()/1000);
  if (url.pathname === unlock) {
    if (request.method === 'GET') return loginPage(url);
    if (request.method !== 'POST') return new Response(null,{status:405,headers:privateHeaders});
    if (!sameOriginForm(request,url) ||
        request.headers.get('content-type')?.split(';')[0] !== 'application/x-www-form-urlencoded') {
      return new Response(null,{status:403,headers:privateHeaders});
    }
    const submitted = new URLSearchParams(new TextDecoder().decode(await readBody(request,2048))).get('passcode') ?? '';
    if (env.ATLAS_PASSCODE_LIMIT_ATTEMPTS==='1') {
      const retry = await reserveAttempt(env.BUCKET,now,request.headers.get('cf-connecting-ip') ?? 'unknown');
      if (retry) {
        const limited = loginPage(url,'Too many attempts. Try again shortly.',429);
        limited.headers.set('retry-after',String(retry));
        return limited;
      }
    }
    const digest = hex(await crypto.subtle.digest('SHA-256',encode.encode(submitted)));
    if (!equal(digest,env.ATLAS_PASSCODE_SHA256)) return loginPage(url,'Incorrect passcode.',401);
    const expiry = now + duration;
    return new Response(null,{status:303,headers:{...privateHeaders,location:destination(url.searchParams.get('next'),url),
      'set-cookie':cookieName+'='+expiry+'.'+await sign(expiry)+'; Path=/; Max-Age='+duration+'; Secure; HttpOnly; SameSite=Lax'}});
  }
  const session = request.headers.get('cookie')?.split(';').map(value=>value.trim())
    .find(value=>value.startsWith(cookieName+'='))?.slice(cookieName.length+1);
  const match = /^(\d{10})\.([a-f0-9]{64})$/.exec(session ?? '');
  if (match && Number(match[1]) > now && equal(match[2],await sign(match[1]))) return null;
  if (request.method === 'GET' && (url.pathname === '/' || url.pathname === '/index.html' ||
      request.headers.get('sec-fetch-mode') === 'navigate' || request.headers.get('accept')?.includes('text/html'))) {
    return new Response(null,{status:303,headers:{...privateHeaders,
      location:unlock+'?next='+encodeURIComponent(url.pathname+url.search)}});
  }
  return new Response('Unlock Wonder Atlas first.',{status:401,headers:privateHeaders});
}
