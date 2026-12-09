#!/usr/bin/env node
// Token, model, retry and cost accounting for content agents.
//
//   npm run usage                      this machine's ledger: one line per agent run and per ship
//   npm run usage -- git               every content commit on origin/main with its Atlas-* trailers
//   npm run usage -- <transcript.jsonl>  one Claude Code transcript
//   node scripts/usage.mjs hook        (Claude Code SubagentStop/SessionEnd hook; reads JSON on stdin)
//
// Usage comes from Claude Code transcripts (~/.claude/projects/...), which record the API usage of
// every model response. Other agent hosts have no transcript here, so only ship and CI data appear.
// Costs use scripts/model-prices.json and are API-equivalent estimates.
import { appendFileSync, existsSync, mkdirSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { homedir } from 'node:os';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url));
export const LEDGER = join(root, '.atlas-usage', 'runs.jsonl');
const prices = JSON.parse(readFileSync(join(root, 'scripts', 'model-prices.json'), 'utf8'));

function priceFor(model) {
  if (prices.models[model]) return prices.models[model];
  const family = Object.keys(prices.models).find(key => !key.includes('-') && model.includes(key));
  return family ? prices.models[family] : null;
}

const blank = () => ({ input: 0, output: 0, cacheRead: 0, cacheWrite5m: 0, cacheWrite1h: 0, responses: 0 });

// Sum a transcript's usage per model. Each API response appears once per content block, so count
// each message id once.
export function parseTranscript(path) {
  const responses = new Map();
  let tools = 0, toolErrors = 0, first, last, task;
  for (const line of readFileSync(path, 'utf8').split('\n')) {
    if (!line.trim()) continue;
    let entry;
    try { entry = JSON.parse(line); } catch { continue; }
    if (entry.timestamp) { first ??= entry.timestamp; last = entry.timestamp; }
    const message = entry.message;
    if (!message) continue;
    if (entry.type === 'user' && !task) {
      const text = typeof message.content === 'string' ? message.content : message.content?.find?.(b => b.type === 'text')?.text;
      if (text && !text.startsWith('<')) task = text.replace(/\s+/g, ' ').trim().slice(0, 80);
    }
    if (Array.isArray(message.content)) for (const block of message.content) {
      if (block.type === 'tool_use') tools++;
      if (block.type === 'tool_result' && block.is_error) toolErrors++;
    }
    if (message.id && message.usage && message.model && message.model !== '<synthetic>') responses.set(message.id, message);
  }
  const models = {};
  for (const { model, usage: u } of responses.values()) {
    const m = (models[model] ??= blank());
    const written = u.cache_creation ?? {};
    const oneHour = written.ephemeral_1h_input_tokens ?? 0;
    m.input += u.input_tokens ?? 0;
    m.output += u.output_tokens ?? 0;
    m.cacheRead += u.cache_read_input_tokens ?? 0;
    m.cacheWrite1h += oneHour;
    m.cacheWrite5m += (u.cache_creation_input_tokens ?? 0) - oneHour;
    m.responses++;
  }
  const minutes = first && last ? (Date.parse(last) - Date.parse(first)) / 60000 : 0;
  return { task, models, tools, toolErrors, minutes: Math.round(minutes * 10) / 10, cost: costOf(models) };
}

export function costOf(models) {
  let total = 0;
  for (const [model, m] of Object.entries(models)) {
    const p = priceFor(model);
    if (!p) continue;
    total += (m.input * p.input + m.output * p.output + m.cacheRead * p.cacheRead +
      m.cacheWrite5m * p.input * prices.cacheWrite5m + m.cacheWrite1h * p.input * prices.cacheWrite1h) / 1e6;
  }
  return Math.round(total * 10000) / 10000;
}

export function totals(models) {
  const t = blank();
  for (const m of Object.values(models)) for (const k of Object.keys(t)) t[k] += m[k];
  return t;
}

// The transcript of the agent running right now: the newest one for this project, which is the
// active subagent's while a subagent works. Null outside Claude Code.
export function currentTranscript() {
  const base = join(process.env.CLAUDE_CONFIG_DIR ?? join(homedir(), '.claude'), 'projects', root.replace(/\/$/, '').replace(/[^a-zA-Z0-9]/g, '-'));
  if (!existsSync(base)) return null;
  let newest = null;
  const walk = dir => {
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      const path = join(dir, entry.name);
      if (entry.isDirectory() && entry.name !== 'tool-results') walk(path);
      else if (entry.name.endsWith('.jsonl')) { const t = statSync(path).mtimeMs; if (!newest || t > newest.t) newest = { path, t }; }
    }
  };
  walk(base);
  return newest?.path ?? null;
}

export function record(entry) {
  mkdirSync(join(root, '.atlas-usage'), { recursive: true });
  appendFileSync(LEDGER, JSON.stringify({ at: new Date().toISOString(), ...entry }) + '\n');
}

const k = n => n >= 1e6 ? (n / 1e6).toFixed(2) + 'M' : n >= 1e3 ? Math.round(n / 1e3) + 'k' : String(n);
export function describe(models) {
  const t = totals(models);
  return `${Object.keys(models).join('+') || 'no model'}: ${t.responses} responses, in ${k(t.input)} + cache read ${k(t.cacheRead)} + cache write ${k(t.cacheWrite5m + t.cacheWrite1h)}, out ${k(t.output)}, ≈$${costOf(models).toFixed(4)}`;
}

function report() {
  if (!existsSync(LEDGER)) { console.log('No runs recorded on this machine yet (.atlas-usage/runs.jsonl).'); return; }
  const rows = readFileSync(LEDGER, 'utf8').trim().split('\n').map(l => JSON.parse(l));
  let cost = 0;
  for (const r of rows) {
    if (r.kind === 'ship') {
      const stages = r.stages.map(s => `${s.name}${s.ok ? '' : '✗'} ${Math.round(s.ms / 100) / 10}s`).join(', ');
      console.log(`${r.at.slice(0, 16)} ship  ${r.file} attempt ${r.attempt}: ${r.result}${r.ciMinutes ? `, CI ${r.ciMinutes} runner-min` : ''} [${stages}]`);
    } else {
      cost += r.cost ?? 0;
      console.log(`${r.at.slice(0, 16)} ${(r.agent || r.kind).padEnd(5)} ${r.task ?? ''}\n    ${describe(r.models)}; ${r.tools} tool calls (${r.toolErrors} failed), ${r.minutes} min`);
    }
  }
  console.log(`\nAgent runs: ${rows.filter(r => r.kind !== 'ship').length}, ≈$${cost.toFixed(4)} API-equivalent. Ships: ${rows.filter(r => r.kind === 'ship').length}, retries: ${rows.filter(r => r.kind === 'ship' && r.attempt > 1).length}.`);
}

// Content commits made by `npm run ship` carry Atlas-* trailers, so history is the durable ledger.
function fromGit() {
  const log = execFileSync('git', ['log', 'origin/main', '--since=120 days ago', '--format=%h%x09%s%x09%(trailers:key=Atlas-Attempt,key=Atlas-Usage,key=Atlas-Checks,valueonly,separator=%x3B)'], { cwd: root, encoding: 'utf8' });
  const rows = log.trim().split('\n').map(l => l.split('\t')).filter(([, , trailers]) => trailers);
  if (!rows.length) { console.log('No commits with Atlas-* trailers yet (they come from npm run ship).'); return; }
  for (const [sha, subject, trailers] of rows) console.log(`${sha} ${subject}\n    ${trailers}`);
}

async function hook() {
  let input = '';
  for await (const chunk of process.stdin) input += chunk;
  const event = JSON.parse(input || '{}');
  const path = event.agent_transcript_path || event.transcript_path;
  if (!path || !existsSync(path)) return;
  const run = parseTranscript(path);
  if (!run.models || !Object.keys(run.models).length) return;
  record({ kind: event.hook_event_name ?? 'hook', agent: event.agent_type, session: event.session_id, transcript: path, ...run });
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const arg = process.argv[2];
  try {
    if (arg === 'hook') await hook();
    else if (arg === 'git') fromGit();
    else if (arg?.endsWith('.jsonl')) {
      const run = parseTranscript(arg);
      console.log(`${run.task ?? arg}\n  ${describe(run.models)}\n  ${run.tools} tool calls (${run.toolErrors} failed), ${run.minutes} min`);
      for (const [model, m] of Object.entries(run.models)) console.log(`  ${model}: ${JSON.stringify(m)}`);
    } else report();
  } catch (error) {
    // Never break an agent session over bookkeeping.
    if (arg === 'hook') process.exit(0);
    console.error(error.message);
    process.exitCode = 1;
  }
}
