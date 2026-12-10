import {createHash} from 'node:crypto';
import {cp, mkdir, mkdtemp, readFile, rm, writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {dirname, join, resolve, sep} from 'node:path';
import {fileURLToPath} from 'node:url';
import {client, importFiles} from './atlas-storage.mjs';
import {changesFromBuild, narrationFromBuild, updateContent} from './atlas-content-delta.mjs';
import {maxBrowserChanges} from '../worker/content-store/browser.mjs';

const digest = buffer => createHash('sha256').update(buffer).digest('hex');
const assetPath = /^(?:media|audio)\/(?:[A-Za-z0-9_-]+\/)*[A-Za-z0-9_.-]+$/;
// Release updates tried when other publications keep winning the race for the release pointer.
export const publishAttempts = 5;
const bundles = new Map([['card', 'atlas-content.js'], ['story', 'stories-data.js'], ['structure','atlas-content.js'], ['narration','atlas-content.js']]);

function itemAssets(input) {
  const paths = new Set();
  for (const {item} of input.changes) {
    if (!item) continue;
    const refs = input.kind === 'card'
      ? [item.image?.file, 'audio/' + item.narrationFile]
      : [item.audio, ...item.scenes.map(scene => scene.image?.file)];
    for (const ref of refs) {
      const path = typeof ref === 'string' ? ref.replace(/^\//,'') : '';
      if (!assetPath.test(path) || path.split('/').some(part=>part.startsWith('.'))) {
        throw new Error('Every published item needs local image and narration paths.');
      }
      paths.add(path);
    }
  }
  for (const file of Object.values(input.supplemental ?? {})) if (typeof file === 'string') paths.add('audio/' + file);
  for (const entries of Object.values(input.narration ?? {})) {
    for (const file of Object.values(entries ?? {})) if (typeof file === 'string') paths.add('audio/' + file);
  }
  return paths;
}

export async function publishContent(request, input, assetsDir, sources = []) {
  const bundle = bundles.get(input?.kind);
  input = {...input, changes:input?.changes ?? [], assets:input?.assets ?? []};
  if (!bundle || typeof input.source !== 'string' || !input.source || !Array.isArray(input.assets)) {
    throw new Error('Supply a card, story, structure or narration delta, source, and prepared assets.');
  }
  if (input.fromBuild === true) {
    const compiled = await readFile(join(assetsDir, bundle), 'utf8');
    const changes = changesFromBuild(compiled, input.kind, input.changes);
    input = {...input, changes};
    if (input.kind === 'card' && input.narration === undefined) {
      input.narration = narrationFromBuild(compiled, changes, input.sections ?? []);
    }
  }
  const current = await (await request('browser-release')).json();
  if (!current?.enabled || current.id !== input.expected) {
    throw new Error('Use the release ID you reviewed as expected. The active release changed or is unavailable.');
  }
  const preview = (path, options) => request('browser-preview?path='+encodeURIComponent('/'+path),options);
  // Checks the delta against the reviewed release before anything is uploaded.
  updateContent(await (await preview(bundle)).text(),input,new Date().toISOString());
  const paths = itemAssets(input);
  const supplied = new Set();
  const mediaLimit = Math.min(current.maxChanges ?? 24, maxBrowserChanges) - 1;
  if (input.assets.length > mediaLimit) {
    throw new Error('This deployment allows ' + mediaLimit + ' media files and one data bundle per release.');
  }
  for (const asset of input.assets) {
    if (!paths.has(asset?.path) || supplied.has(asset.path)) throw new Error('Only media referenced by this update may be uploaded.');
    supplied.add(asset.path);
  }
  const reused = async () => {
    for (const path of paths) {
      if (supplied.has(path)) continue;
      const response = await preview(path,{headers:{range:'bytes=0-0'},missing:true});
      if (!response) throw new Error('Add ' + path + ' to assets: the active release does not have it.');
      await response.body?.cancel();
    }
  };
  await reused();
  const scratch = await mkdtemp(join(tmpdir(),'atlas-content-publish-'));
  try {
    const sourceFiles = [];
    for (const source of sources) {
      const text = await readFile(source);
      const sha256 = digest(text);
      const path = 'authoring/'+sha256+'/'+source.split(sep).at(-1);
      // The path is content-addressed: an archived copy of these bytes from an earlier release is kept
      // as it is, even though that release named a different source.
      const archived = await request('records/legacy-'+digest(path),{missing:true});
      if (archived && (await archived.json()).revision?.document?.media?.[0]?.hash === sha256) continue;
      const destination = join(scratch,path);
      await mkdir(dirname(destination),{recursive:true});
      await writeFile(destination,text);
      sourceFiles.push({path,sha256,provenance:{source:input.source}});
    }
    if (sourceFiles.length) await importFiles(request,{source:input.source,files:sourceFiles},scratch);
    for (const asset of input.assets) {
      const source = resolve(assetsDir,asset.path);
      if (!source.startsWith(assetsDir+sep)) throw new Error('Asset escapes its source directory.');
      const destination = join(scratch,asset.path);
      await mkdir(dirname(destination),{recursive:true});
      await cp(source,destination);
    }
    // Media first: uploading up to a release's worth of files takes minutes, and other publishers (queued
    // jobs, Learn to Read clips, agents) put new releases live meanwhile. Staged records do not depend on
    // the active release, so only the bundle merge and the release update below race with them.
    const media = input.assets.length ? (await importFiles(request,{source:input.source,files:input.assets},
      scratch,true,{post:false})).changes : [];
    // The bundle is merged onto the release that is live now and published with the media in one update.
    // When another publication wins between the two, the delta is merged again onto that one: the
    // release pointer check keeps any concurrent change from being overwritten.
    for (let attempt = 1; ; attempt++) {
      const active = await (await request('browser-release')).json();
      if (!active?.enabled || active.audience !== current.audience) throw new Error('The active release changed or is unavailable.');
      if (attempt > 1) await reused();
      const merged = updateContent(await (await preview(bundle)).text(),input,new Date().toISOString());
      const sha256 = digest(merged);
      await writeFile(join(scratch,bundle),merged);
      const {changes} = await importFiles(request,{source:input.source,files:[{path:bundle,sha256,
        license:input.bundleLicense,provenance:input.provenance}]},scratch,true,{post:false});
      let published;
      try {
        published = await (await request('browser-release',{method:'POST',headers:{'content-type':'application/json'},
          body:JSON.stringify({expected:active.id,changes:[...changes,...media]})})).json();
      } catch (error) {
        const now = await request('browser-release').then(response => response.json()).catch(() => null);
        if (now?.id === active.id || attempt >= publishAttempts) throw error;
        continue;
      }
      const result = await preview(bundle);
      if (digest(Buffer.from(await result.arrayBuffer())) !== sha256) {
        throw new Error('The release changed before the published bundle could be verified.');
      }
      return {release:published.id, updatedItems:input.changes.length, reusedOrUploadedMedia:paths.size,
        uploadedMedia:input.assets.length};
    }
  } finally {
    await rm(scratch,{recursive:true,force:true});
  }
}

if (process.argv[1] && resolve(process.argv[1])===fileURLToPath(import.meta.url)) {
  try {
    const [origin,delta,assets,extra] = process.argv.slice(2);
    if (!origin || !delta || !assets || extra) {
      throw new Error('Usage: npm run publish:content -- <origin> <reviewed-delta.json> <prepared-assets-directory>');
    }
    console.log(JSON.stringify(await publishContent(client(origin,process.env.ATLAS_CONTENT_TOKEN),
      JSON.parse(await readFile(delta,'utf8')),resolve(assets))));
  } catch(error) {
    console.error(error.message);
    process.exitCode=1;
  }
}
