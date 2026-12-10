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
  const base = await (await preview(bundle)).text();
  const merged = updateContent(base,input,new Date().toISOString());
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
  for (const path of paths) {
    if (supplied.has(path)) continue;
    const response = await preview(path,{headers:{range:'bytes=0-0'},missing:true});
    if (!response) throw new Error('Add ' + path + ' to assets: the active release does not have it.');
    await response.body?.cancel();
  }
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
    const files = [{path:bundle,sha256:digest(merged),license:input.bundleLicense,provenance:input.provenance}];
    await writeFile(join(scratch,bundle),merged);
    for (const asset of input.assets) {
      const source = resolve(assetsDir,asset.path);
      if (!source.startsWith(assetsDir+sep)) throw new Error('Asset escapes its source directory.');
      const destination = join(scratch,asset.path);
      await mkdir(dirname(destination),{recursive:true});
      await cp(source,destination);
      files.push(asset);
    }
    const publish = await importFiles(request,{source:input.source,expected:current.id,files},scratch,true);
    const result = await preview(bundle);
    if (digest(Buffer.from(await result.arrayBuffer())) !== files[0].sha256) {
      throw new Error('The release changed before the published bundle could be verified.');
    }
    return {release:publish.publication.id, updatedItems:input.changes.length, reusedOrUploadedMedia:paths.size,
      uploadedMedia:input.assets.length};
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
