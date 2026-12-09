// Wikimedia Commons picture addresses, worked out from the file name alone.
//
// Commons stores a file at /<a>/<ab>/<Name>, where <ab> are the first two hex digits of the md5 of
// the name, and serves resized copies from thumb.wikimedia.org. Building those addresses directly
// avoids the Commons API and upload.wikimedia.org, which rate-limit busy shared cloud addresses
// (HTTP 429) long before thumb.wikimedia.org does.
import { createHash } from 'node:crypto';

// "File:Some photo.jpg" from a Commons file page, Special:FilePath link or upload.wikimedia.org URL.
export function commonsName(url) {
  let u;
  try { u = new URL(url); } catch { return null; }
  const path = decodeURIComponent(u.pathname);
  if (u.hostname === 'commons.wikimedia.org') {
    const m = path.match(/^\/wiki\/(?:File:|Special:FilePath\/)(.+)$/i);
    return m ? m[1].replaceAll(' ', '_') : null;
  }
  if (/^(?:upload|thumb)\.wikimedia\.org$/.test(u.hostname)) {
    const m = path.match(/^\/wikipedia\/commons\/(?:thumb\/)?[0-9a-f]\/[0-9a-f]{2}\/([^/]+)/);
    return m ? m[1] : null;
  }
  return null;
}

// Resized copy of a Commons file, as a raster image (SVG and TIFF become PNG/JPEG).
export function commonsThumb(name, width) {
  const file = name.replaceAll(' ', '_');
  const file0 = file.charAt(0).toUpperCase() + file.slice(1);
  const md5 = createHash('md5').update(file0).digest('hex');
  const enc = encodeURIComponent(file0);
  let thumb = `${width}px-${enc}`;
  if (/\.svg$/i.test(file0)) thumb += '.png';
  else if (/\.tiff?$/i.test(file0)) thumb = `lossy-page1-${thumb}.jpg`;
  return `https://thumb.wikimedia.org/wikipedia/commons/thumb/${md5[0]}/${md5.slice(0, 2)}/${enc}/${thumb}`;
}

// Standard widths Wikimedia renders; a file smaller than a width has no copy at that width.
export const THUMB_WIDTHS = [1280, 960, 500, 330, 250];
