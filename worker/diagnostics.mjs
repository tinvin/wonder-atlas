import {BrowserProjection} from './content-store/browser.mjs';
import {r2Store} from './content-store/r2.mjs';
import {frontendStatus} from './frontend.mjs';
import revision from './runtime-revision.mjs';

const surfaces = {
  'atlas-content': ['diagnostics', 'roadmap', 'publish-queue', 'browser-release', 'browser-preview',
    'browser-baseline', 'adopt-legacy', 'blobs', 'records', 'cms', 'stats', 'backups', 'gc'],
  'atlas-actions': ['frontend', 'queue', 'narration', 'pronunciation', 'browser-release',
    'browser-preview', 'blobs', 'records'],
  'atlas-ci': ['shards', 'publish', 'queue']
};

export function serviceFailure(request, message, cause) {
  const [, area, surface, resource] = new URL(request.url).pathname.split('/');
  const allowed = Object.hasOwn(surfaces, surface) && surfaces[surface].includes(resource);
  const route = area === 'api' && Object.hasOwn(surfaces, surface)
    ? surface + '/' + (allowed ? resource : 'unknown')
    : area === 'mcp' ? 'mcp' : 'site';
  const requestId = crypto.randomUUID();
  console.error('Atlas service unavailable', {requestId, route,
    method: ['GET', 'HEAD', 'POST', 'PUT', 'DELETE'].includes(request.method) ? request.method : 'other',
    cause});
  return Response.json({error: message, requestId}, {
    status: 503, headers: {'cache-control': 'private, no-store', 'x-atlas-request-id': requestId}
  });
}

export async function serviceStatus(env) {
  const check = async read => {
    const start = Date.now();
    try {
      const value = await read();
      return {state: 'ok', elapsedMs: Date.now() - start, value};
    } catch {
      return {state: 'unavailable', elapsedMs: Date.now() - start};
    }
  };
  const storage = r2Store(env.BUCKET);
  const [queue, content, frontend] = env.BUCKET ? await Promise.all([
    check(async () => {
      await env.BUCKET.list({prefix: 'publisher/v1/pending/', limit: 1});
      return 'readable';
    }),
    check(() => new BrowserProjection(storage).status()),
    check(async () => {
      const active = await frontendStatus(env);
      return active && {sha: active.sha, publishedAt: active.publishedAt};
    })
  ]) : Array.from({length: 3}, () => ({state: 'binding_missing'}));
  return {
    checkedAt: new Date().toISOString(),
    worker: revision,
    queue, content, frontend,
    configuration: {
      publishingIdentityConfigured: /^\d+$/.test(env.ATLAS_ACTIONS_REPOSITORY_ID ?? ''),
      githubDispatchConfigured: Boolean(env.ATLAS_GITHUB_DISPATCH_TOKEN),
      browserCatalogEnabled: env.ATLAS_BROWSER_CATALOG === '1',
      frontendPublishingEnabled: env.ATLAS_FRONTEND_CD === '1'
    }
  };
}
