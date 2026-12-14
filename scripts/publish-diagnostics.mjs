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

const networkCodes = /^(ENOTFOUND|ECONNRESET|ECONNREFUSED|EAI_AGAIN|ETIMEDOUT|EPIPE|UND_ERR_[A-Z_]+)$/;
const isNetwork = error => error?.name==='TypeError' && /fetch failed/.test(error.message) ||
  networkCodes.test(error?.code ?? '') || networkCodes.test(error?.cause?.code ?? '');

// The fixed failure category reported to the publishing queue. Never raw text.
export function failureReason(error) {
  if (error?.name==='TimeoutError' || error?.name==='AbortError') return 'timeout';
  if (error && ('stderr' in error || 'signal' in error)) return 'command_failed';
  const message = String(error?.message ?? '');
  if (/^Publishing API returned HTTP \d+\.$/.test(message)) return 'api_error';
  if (message==='Some submitted images could not be prepared.') return 'image_preparation';
  if (/^(Invalid|Unknown|No cards|Card needs|Use an existing|Split large)/.test(message)) return 'invalid_input';
  if (deltaRules.some(([pattern])=>pattern.test(message))) return 'invalid_input';
  if (message==='Feature narration is incomplete.') return 'narration_missing';
  if (message==='Recorded story is outside the approved pacing.') return 'narration_pacing';
  if (message==='Workflow identity unavailable.') return 'identity_unavailable';
  if (releaseChanged.test(message)) return 'release_changed';
  if (isNetwork(error)) return 'network_error';
  if (error?.code==='ENOENT') return 'file_missing';
  return 'unexpected';
}

// Reasons a queue deployed before failureReason grew may not accept yet.
export const newerReasons = new Set(['identity_unavailable','network_error','file_missing','narration_pacing','release_changed']);

// Another publisher put a release live while this job was preparing or publishing.
const releaseChanged = /^(Use the release ID you reviewed as expected\.|The active release changed or is unavailable\.|The release changed before the published bundle could be verified\.)/;

// Content rules the catalog merge enforces (atlas-content-delta.mjs). Their messages end in an item ID,
// which can name franchise material, so the log gets only the fixed label.
const deltaRules = [
  [/^Card is already on another shelf: /,'card ID already live on another shelf'],
  [/^No matching section and shelf for /,'no matching section and shelf'],
  [/^Section needs at least one card: /,'section left without cards'],
  [/^Invalid or existing section: /,'section already exists or is invalid'],
];

// A short, fixed detail for the public log: an HTTP status, a system error code, the error's class and
// where in this repository's scripts it was thrown. Messages, paths of content and URLs are never logged.
export function errorDetail(error) {
  const command = commandDetail(error);
  if (command) return command;
  const parts = [];
  const rule = deltaRules.find(([pattern])=>pattern.test(String(error?.message ?? '')))?.[1];
  if (rule) parts.push(rule);
  const status = /^Publishing API returned HTTP (\d{3})\.$/.exec(String(error?.message ?? ''))?.[1];
  if (status) parts.push('HTTP '+status);
  if (error instanceof ActionsRequestError) parts.push(error.detail);
  for (const code of [error?.code,error?.cause?.code]) {
    if (typeof code==='string' && /^[A-Z][A-Z0-9_]{1,40}$/.test(code) && !parts.includes(code)) parts.push(code);
  }
  const name = error?.name;
  if (typeof name==='string' && /^[A-Za-z]{1,40}$/.test(name) && name!=='Error') parts.push(name);
  const frame = /(?:scripts|worker)\/[a-z0-9-]+\.m?js:\d+/.exec(String(error?.stack ?? ''))?.[0];
  if (frame) parts.push('at '+frame);
  return parts.join(', ');
}

export function requestReference(response) {
  const id = response.headers.get('x-atlas-request-id');
  if (/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/.test(id ?? '')) return ' (Atlas request ' + id + ')';
  const ray = response.headers.get('cf-ray');
  return /^[a-f0-9]{16}-[A-Z]{3}$/.test(ray ?? '') ? ' (edge request ' + ray + ')' : '';
}

// Only fixed operations and validated HTTP metadata may enter public workflow logs.
export class ActionsRequestError extends Error {
  constructor(message, operation, method, response) {
    super(message);
    this.detail = method + ' ' + operation + (response ? ' HTTP ' + response.status + requestReference(response) : '');
  }
}
