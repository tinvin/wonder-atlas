// A short, fixed description of why a publishing command failed. Command output can quote picture
// addresses and catalog text, and Actions logs are public, so only these phrases are ever logged.
export function commandDetail(error) {
  const text = String(error?.stderr ?? '');
  const scene = /\bscene (\d{1,3}):/.exec(text)?.[1];
  const status = /\bHTTP (\d{3})\b/.exec(text)?.[1];
  const kind = /is a web page, not a picture/.test(text) ? 'web page instead of a picture'
    : status ? 'HTTP ' + status
    : /Commons has no file/.test(text) ? 'missing Commons file'
    : /could not read the picture/.test(text) ? 'unreadable picture'
    : /TimeoutError|timed out|aborted due to timeout/i.test(text) ? 'download timeout'
    : /ENOTFOUND|ECONNRESET|ECONNREFUSED|EAI_AGAIN|fetch failed/.test(text) ? 'network error'
    : '';
  return kind && (scene ? 'scene ' + scene + ': ' : '') + kind;
}
