import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, readdirSync, renameSync, rmSync } from 'node:fs';
import { readCache, sha, writeCache } from './build-cache.mjs';
import { join, extname, relative, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const source = fileURLToPath(new URL('../content/images',import.meta.url));
const output = fileURLToPath(new URL('../dist/media',import.meta.url));
const accepted = /^\.(?:jpe?g|png|webp|avif)$/i;
const safeName = /^[a-z0-9]+(?:[-_][a-z0-9]+)*$/;

function listImages(dir) {
  return readdirSync(dir,{withFileTypes:true}).flatMap(entry=>{
    const file = join(dir,entry.name);
    if (entry.isDirectory()) {
      if (!safeName.test(entry.name)) throw new Error('Invalid image folder: '+relative(source,file));
      return listImages(file);
    }
    const ext = extname(entry.name);
    if (!entry.isFile() || !accepted.test(ext) || !safeName.test(entry.name.slice(0,-ext.length))) {
      throw new Error('Invalid image input: '+relative(source,file));
    }
    return [{file,target:join(output,relative(source,file).slice(0,-ext.length)+'.webp')}];
  });
}

const images = existsSync(source) ? listImages(source) : [];
if (new Set(images.map(image=>image.target)).size!==images.length) {
  throw new Error('Multiple input images have the same output name.');
}
// Convert only pictures that are new or changed since the build that saved content/build-cache.json.
const cache = readCache();
const known = Object.keys(cache.images);
let converted = 0;
for (const {file,target} of images) {
  const key = relative(source,file);
  const hash = sha(readFileSync(file)).slice(0,24);
  if (cache.images[key]===hash && existsSync(target)) continue;
  converted++;
  mkdirSync(dirname(target),{recursive:true});
  const temporary = target+'.'+process.pid+'.tmp.webp';
  try {
    execFileSync('ffmpeg',[
      '-hide_banner','-loglevel','error','-nostdin','-y','-i',file,'-map','0:v:0',
      '-vf',"scale=w='min(1600,iw)':h='min(1600,ih)':force_original_aspect_ratio=decrease",
      '-frames:v','1','-c:v','libwebp','-quality','86',temporary
    ],{stdio:'inherit'});
    renameSync(temporary,target);
    cache.images[key] = hash;
  } finally {
    rmSync(temporary,{force:true});
  }
}
const current = new Set(images.map(({file})=>relative(source,file)));
const stale = known.filter(key=>!current.has(key));
stale.forEach(key=>delete cache.images[key]);
if (converted || stale.length) writeCache(cache);
console.log('Ingested '+converted+' new or changed source image(s); reused '+(images.length-converted)+'.');
