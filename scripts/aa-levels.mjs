#!/usr/bin/env node
// Re-derives the model digest's levels from Artificial Analysis's free model list.
//
// The list comes from their REST API (--fetch) or from saved results of their
// connector's free model-list tool (--file, once per saved result). Both carry
// the same records. This script turns them into the levels defined in
// data/models.json under scales.*.bands, and reports what would change.
//
//   node scripts/aa-levels.mjs --fetch                          fetch, then report
//   node scripts/aa-levels.mjs --fetch --write                  fetch, then update data/models.json
//   node scripts/aa-levels.mjs --connector-plan                 print the connector calls to make
//   node scripts/aa-levels.mjs --file a.json --file b.json      read saved results instead
//   ... --date 2026-12-05                                       the date to record
//
// The connector cannot return a page of the list in one result, so a page is
// asked for in parts and the parts are joined here: see CONNECTOR_FIELD_GROUPS.
//
// The API key is never passed on the command line. --fetch sends AA_API_KEY if
// it is set. Otherwise it sends no key and relies on the session to add one, as
// a Claude Code cloud environment does with a network secret: see README.md.
//
// It writes level names only. Their figures are printed to the terminal for
// checking and never go into the data files: see README.md on their terms.

import { spawnSync } from 'node:child_process';
import { readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { stringify } from './format-data.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const API_BASE = 'https://artificialanalysis.ai';
const FREE_ENDPOINT = '/api/v2/language/models/free';

export const CAPABILITY_INDEXES = {
  finance: 'artificial_analysis_finance_and_accounting_index',
  strategy: 'artificial_analysis_strategy_and_ops_index',
  legal: 'artificial_analysis_legal_index',
  healthcare: 'artificial_analysis_healthcare_and_medical_index',
  engineering: 'artificial_analysis_engineering_index',
  economics: 'artificial_analysis_economics_index',
};

const isNumber = (v) => typeof v === 'number' && Number.isFinite(v);
const isObject = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);

/**
 * The connector cannot return a page of the list in one result. A page holds
 * 200 models, and with every field this script reads it runs to about 130,000
 * characters, while one result holds 75,000 at most and is cut off beyond
 * that. So each page is asked for in three parts, a third of the fields at a
 * time. Each part comes to about 60,000 characters: small enough to arrive
 * whole, large enough that the session saves it to a file instead of showing
 * it. Every part carries the model's id, name and slug, and collectRecords
 * joins the parts again by id.
 */
export const CONNECTOR_TOOL = 'aa_language_models_free';
export const CONNECTOR_LIMIT_CHARS = 75000;
const PART_KEYS = ['pagination', 'data.id', 'data.name', 'data.slug'];
export const CONNECTOR_FIELD_GROUPS = [
  ['intelligence_index_version', ...PART_KEYS, 'data.release_date', 'data.evaluations.artificial_analysis_intelligence_index', 'data.evaluations.artificial_analysis_finance_and_accounting_index', 'data.evaluations.artificial_analysis_strategy_and_ops_index'],
  [...PART_KEYS, 'data.evaluations.artificial_analysis_legal_index', 'data.evaluations.artificial_analysis_healthcare_and_medical_index', 'data.evaluations.artificial_analysis_engineering_index', 'data.evaluations.artificial_analysis_economics_index'],
  [...PART_KEYS, 'data.artificial_analysis_intelligence_index_cost.cost_per_task', 'data.performance.median_time_to_first_answer_token_seconds', 'data.performance_v3.mean_time_to_first_answer_token_seconds'],
];

/** The fields of a record that carry measurements, as paths inside the record, one list per part. */
const MEASURED_PATHS = CONNECTOR_FIELD_GROUPS.map((group) =>
  group.filter((field) => field.startsWith('data.') && !PART_KEYS.includes(field) && field !== 'data.release_date').map((field) => field.slice('data.'.length)),
);
const MEASURED_KEYS = [...new Set(MEASURED_PATHS.flat().map((field) => field.split('.')[0]))];

const PLAN_HINT = 'Ask for each page in parts, as `npm run levels -- --connector-plan` lays out.';

/** What to ask the connector for, in words an agent can follow and arguments it can copy. */
export function connectorPlan() {
  const calls = CONNECTOR_FIELD_GROUPS.map((fields) => JSON.stringify({ query: { page: 'PAGE' }, limit_chars: CONNECTOR_LIMIT_CHARS, fields }).replace('"PAGE"', 'PAGE'));
  return [
    `The connector cannot return a page of the model list in one result, so each page is asked for in ${calls.length} parts.`,
    '',
    `For page 1, call the connector's free model-list tool ${calls.length} times, once with each line below as its arguments, with 1 in place of PAGE.`,
    `(The tool was named ${CONNECTOR_TOOL} when this was written. The connector's help tool lists the current names.)`,
    'Then do the same for page 2, and so on, until a result\'s "pagination" says "has_more": false.',
    '',
    ...calls,
    '',
    'The session saves each result to a file and shows its path. Pass every file to this script:',
    '',
    '  npm run levels -- --file <path> --file <path> ... --write --date YYYY-MM-DD',
    '',
    'The script joins the parts, and stops if a result was cut off or a part or page is missing.',
  ].join('\n');
}

/** A model record, whole or one part of it: it has a name and at least one of the measured fields. */
const isRecord = (value) => typeof value.name === 'string' && MEASURED_KEYS.some((key) => key in value);

/** Fill in `target` from `part`: fields it lacks are added, and nulls give way to values. */
function mergeInto(target, part) {
  for (const [key, value] of Object.entries(part)) {
    if (isObject(value) && isObject(target[key])) mergeInto(target[key], value);
    else if (target[key] === undefined || target[key] === null) target[key] = structuredClone(value);
  }
}

/**
 * Pull model records out of whatever was saved: the API's { data: [...] }, a
 * list of pages, a bare array, or a connector result that wraps JSON in text.
 * A record that arrives in parts, in several results, is joined by its id.
 */
export function collectRecords(payload, found = [], seen = new Map()) {
  if (typeof payload === 'string') {
    const parsed = parseLoose(payload);
    if (parsed !== undefined) collectRecords(parsed, found, seen);
    // Text that holds a model list but is not whole JSON was cut off. Reading
    // what is left of it would quietly drop models, so stop instead.
    else if (/"(data|evaluations)"\s*:/.test(payload)) throw new Error(cutOffMessage(payload));
    return found;
  }
  if (Array.isArray(payload)) {
    for (const item of payload) collectRecords(item, found, seen);
    return found;
  }
  if (isObject(payload)) {
    if (isRecord(payload)) {
      const key = payload.id ?? payload.slug ?? payload.name;
      const known = seen.get(key);
      if (known) {
        mergeInto(known, payload);
      } else {
        const copy = structuredClone(payload);
        seen.set(key, copy);
        found.push(copy);
      }
      return found;
    }
    for (const value of Object.values(payload)) collectRecords(value, found, seen);
  }
  return found;
}

/** Why a saved result could not be read, with the connector's own note on how much was cut if it left one. */
function cutOffMessage(text, file) {
  const note = String(text).match(/truncated at (\d+) of (\d+) characters/);
  const what = file ? `${file} was cut off` : 'A saved result was cut off';
  const how = note ? `: it holds ${note[1]} of the page's ${note[2]} characters` : ' and is not whole JSON';
  return `${what}${how}. One result cannot hold a whole page. ${PLAN_HINT}`;
}

/** Every pagination block in the payload: which page each result was, and how many there are. */
function collectPagination(payload, found = []) {
  if (typeof payload === 'string') {
    const parsed = parseLoose(payload);
    if (parsed !== undefined) collectPagination(parsed, found);
    return found;
  }
  if (Array.isArray(payload)) {
    for (const item of payload) collectPagination(item, found);
    return found;
  }
  if (isObject(payload)) {
    if (Number.isInteger(payload.page) && (Number.isInteger(payload.total_pages) || typeof payload.has_more === 'boolean')) {
      found.push(payload);
      return found;
    }
    if (isRecord(payload)) return found;
    for (const value of Object.values(payload)) collectPagination(value, found);
  }
  return found;
}

/** Whether a record was asked for a field: the field is there, or something above it came back null. */
function wasAsked(record, fieldPath) {
  let value = record;
  for (const key of fieldPath.split('.')) {
    if (value === null) return true;
    if (!isObject(value) || !(key in value)) return false;
    value = value[key];
  }
  return true;
}

/**
 * Check that the input is the whole list: every page, and for every model
 * every part. Returns the problems found, in words; an empty list means whole.
 */
export function incompleteness(payload) {
  const problems = [];
  const pages = collectPagination(payload);
  const seen = new Set(pages.map((p) => p.page));
  const total = Math.max(0, ...pages.map((p) => p.total_pages).filter(Number.isInteger));
  if (total) {
    const missing = Array.from({ length: total }, (_, i) => i + 1).filter((page) => !seen.has(page));
    if (missing.length) problems.push(`The list has ${total} pages, and page${missing.length === 1 ? '' : 's'} ${missing.join(', ')} ${missing.length === 1 ? 'is' : 'are'} missing.`);
  } else if (pages.length && !pages.some((p) => p.has_more === false)) {
    problems.push('The last page is missing: no result says "has_more": false.');
  }
  const records = collectRecords(payload);
  // A page that came with fewer results than the others is where a part went missing.
  const resultsPerPage = new Map();
  for (const { page } of pages) resultsPerPage.set(page, (resultsPerPage.get(page) ?? 0) + 1);
  const most = Math.max(0, ...resultsPerPage.values());
  const short = [...resultsPerPage].filter(([, count]) => count < most).map(([page]) => page).sort((a, b) => a - b);
  const where = short.length ? ` Look at page${short.length === 1 ? '' : 's'} ${short.join(', ')}, which came with fewer results than the rest.` : '';
  MEASURED_PATHS.forEach((fields, part) => {
    const lacking = records.filter((record) => fields.some((field) => !wasAsked(record, field)));
    if (!lacking.length) return;
    const example = lacking.length === records.length ? '' : ` (for example ${lacking[0].name})`;
    problems.push(`${lacking.length} of ${records.length} models lack part ${part + 1} of ${MEASURED_PATHS.length}${example}: ${fields.map((field) => field.split('.').at(-1)).join(', ')}.${where}`);
  });
  return problems;
}

/**
 * JSON from text that may carry a line or two around it, as a saved tool
 * result can. Returns undefined when there is no JSON to be had.
 */
export function parseLoose(text) {
  const trimmed = String(text).trim();
  const attempts = [trimmed];
  for (const [open, close] of [['{', '}'], ['[', ']']]) {
    const from = trimmed.indexOf(open);
    const to = trimmed.lastIndexOf(close);
    if (from !== -1 && to > from) attempts.push(trimmed.slice(from, to + 1));
  }
  for (const attempt of attempts) {
    if (!attempt.startsWith('{') && !attempt.startsWith('[')) continue;
    try {
      return JSON.parse(attempt);
    } catch {
      // try the next reading
    }
  }
  return undefined;
}

/** The index version stated anywhere in the payload, such as 5.0.2. */
export function findIndexVersion(payload) {
  if (typeof payload === 'string') {
    const parsed = parseLoose(payload);
    return parsed === undefined ? null : findIndexVersion(parsed);
  }
  if (Array.isArray(payload)) {
    for (const item of payload) {
      const hit = findIndexVersion(item);
      if (hit) return hit;
    }
    return null;
  }
  if (payload && typeof payload === 'object') {
    if (payload.intelligence_index_version !== undefined && payload.intelligence_index_version !== null) {
      return String(payload.intelligence_index_version).replace(/^v/i, '');
    }
    for (const value of Object.values(payload)) {
      if (value && typeof value === 'object') {
        const hit = findIndexVersion(value);
        if (hit) return hit;
      } else if (typeof value === 'string' && value.includes('intelligence_index_version')) {
        const hit = findIndexVersion(value);
        if (hit) return hit;
      }
    }
  }
  return null;
}

/** "Claude Fable 5.2 (Max)" and "Claude Fable 5.2" are the same model at different effort. */
export const familyName = (name) => String(name).replace(/\s*\([^()]*\)\s*$/, '').trim();

/** A name as a bag of words, so "Claude 5.5 Sonnet" and "Claude Sonnet 5.5" compare equal. */
const nameKey = (name) => (String(name).toLowerCase().match(/[a-z]+|\d+(?:\.\d+)*/g) ?? []).sort().join(' ');

/** The last path segment of a model's page address on their site: their slug for it. */
export const pageSlug = (url) => {
  try {
    return new URL(url).pathname.split('/').filter(Boolean).at(-1) ?? null;
  } catch {
    return null;
  }
};

/** The numbers this script uses from one record. Missing values come back as null. */
export function measure(record) {
  const cost = record.artificial_analysis_intelligence_index_cost?.cost_per_task;
  const perf = record.performance ?? {};
  const perf3 = record.performance_v3 ?? {};
  const pick = (...values) => values.find(isNumber) ?? null;
  const indexes = {};
  for (const [key, field] of Object.entries(CAPABILITY_INDEXES)) indexes[key] = pick(record.evaluations?.[field]);
  return {
    name: record.name,
    family: familyName(record.name),
    slug: record.slug ?? null,
    released: record.release_date ?? null,
    index: pick(record.evaluations?.artificial_analysis_intelligence_index),
    costPerTask: pick(cost?.total_cost, cost),
    // Their API retires the `performance` fields on December 10, 2026 (they
    // come back null from then on) and names `performance_v3` as the successor.
    firstAnswerSeconds: pick(perf3.mean_time_to_first_answer_token_seconds, perf.median_time_to_first_answer_token_seconds),
    indexes,
  };
}

/** The level a value falls in, reading a scale's steps in order. */
export function levelFor(bands, value) {
  if (!isNumber(value)) return null;
  for (const step of bands.steps) {
    if (isNumber(step.atLeast)) {
      if (value >= step.atLeast) return step.level;
    } else if (isNumber(step.below)) {
      if (value < step.below) return step.level;
    } else {
      return step.level;
    }
  }
  return null;
}

/**
 * Work out, for every model in the digest, the levels the API can supply.
 * Each model is taken at its highest-scoring variant, as the digest promises.
 */
export function derive(models, payload, { slugs = {} } = {}) {
  const all = collectRecords(payload).map(measure).filter((r) => isNumber(r.index));
  const families = new Map();
  for (const record of all) {
    const best = families.get(record.family);
    if (!best || record.index > best.index || (record.index === best.index && (record.costPerTask ?? Infinity) < (best.costPerTask ?? Infinity))) {
      families.set(record.family, record);
    }
  }
  const ranked = [...families.values()].sort((a, b) => b.index - a.index);
  const leader = ranked[0] ?? null;

  // Rank on each capability index, one entry per model family, best variant.
  const ranks = {};
  for (const key of Object.keys(CAPABILITY_INDEXES)) {
    const best = new Map();
    for (const record of all) {
      const value = record.indexes[key];
      if (isNumber(value) && value > (best.get(record.family) ?? -Infinity)) best.set(record.family, value);
    }
    const order = [...best.entries()].sort((a, b) => b[1] - a[1]).map(([family]) => family);
    ranks[key] = { order, of: order.length };
  }

  // Find each model's family in the list: by the slug of its page on their
  // site, then by name, then by the same words in another order.
  const bySlug = new Map(all.filter((r) => r.slug).map((r) => [r.slug, r.family]));
  const findFamily = (model) => {
    const wanted = familyName(model.aaName ?? model.name);
    const slug = slugs[model.id];
    if (!model.aaName && slug && bySlug.has(slug)) return bySlug.get(slug);
    const names = [...families.keys()];
    const exact = names.find((name) => name.toLowerCase() === wanted.toLowerCase());
    if (exact) return exact;
    const sameWords = names.filter((name) => nameKey(name) === nameKey(wanted));
    return sameWords.length === 1 ? sameWords[0] : null;
  };
  const nearest = (model) => {
    const words = new Set(nameKey(model.aaName ?? model.name).split(' '));
    return [...families.keys()]
      .map((name) => ({ name, shared: nameKey(name).split(' ').filter((word) => words.has(word)).length }))
      .filter((entry) => entry.shared >= 2)
      .sort((a, b) => b.shared - a.shared || a.name.length - b.name.length)
      .slice(0, 3)
      .map((entry) => entry.name);
  };

  const scales = models.scales;
  const tracked = models.models.map((model) => {
    const record = families.get(findFamily(model)) ?? null;
    if (!record || !leader) return { id: model.id, name: model.name, found: false, nearest: nearest(model), levels: {}, changes: [], ranks: {}, figures: null };
    const levels = {
      capability: levelFor(scales.capability.bands, record.index / leader.index),
      cost: levelFor(scales.cost.bands, record.costPerTask),
      wait: levelFor(scales.wait.bands, record.firstAnswerSeconds),
    };
    const changes = [];
    for (const [scale, level] of Object.entries(levels)) {
      if (level && model.levels[scale] !== level) changes.push({ scale, from: model.levels[scale], to: level });
    }
    const modelRanks = {};
    for (const key of Object.keys(CAPABILITY_INDEXES)) {
      const at = ranks[key].order.indexOf(record.family);
      modelRanks[key] = at === -1 ? null : at + 1;
    }
    return { id: model.id, name: model.name, found: true, variant: record.name, levels, changes, ranks: modelRanks, figures: record };
  });

  const trackedFamilies = new Set(tracked.filter((t) => t.found).map((t) => t.figures.family));
  const untracked = ranked.filter((r) => !trackedFamilies.has(r.family)).slice(0, 8).map((r) => r.family);

  return {
    version: findIndexVersion(payload),
    count: families.size,
    leader: leader ? leader.family : null,
    leaders: Object.fromEntries(Object.entries(ranks).map(([key, r]) => [key, r.order[0] ?? null])),
    rankedOf: Object.fromEntries(Object.entries(ranks).map(([key, r]) => [key, r.of])),
    tracked,
    untracked,
    missing: tracked.filter((t) => !t.found).map((t) => t.name),
  };
}

/** Apply derived levels to the digest. Level names only; no figures are written. */
export function apply(models, result, date) {
  const next = structuredClone(models);
  for (const model of next.models) {
    const hit = result.tracked.find((t) => t.id === model.id);
    if (!hit?.found) continue;
    for (const [scale, level] of Object.entries(hit.levels)) {
      if (level) model.levels[scale] = level;
    }
  }
  next.asOf = date;
  if (result.version) next.indexVersion = `Intelligence Index v${result.version}`;
  return next;
}

/**
 * Every page of the free model list, through the REST API. The key is sent
 * when there is one; without it the request relies on the session's proxy to
 * add the key on the way out.
 */
export async function fetchAll({ key = process.env.AA_API_KEY, base = process.env.AA_API_BASE ?? API_BASE, fetchImpl = fetch, maxPages = 40 } = {}) {
  const headers = { accept: 'application/json' };
  if (key) headers['x-api-key'] = key;
  const pages = [];
  for (let page = 1; page <= maxPages; page += 1) {
    let response;
    try {
      response = await fetchImpl(`${base}${FREE_ENDPOINT}?page=${page}`, { headers, signal: AbortSignal.timeout(60_000) });
    } catch (error) {
      const detail = [error.cause?.code, error.cause?.message, error.message].find((v) => typeof v === 'string' && v) ?? 'no detail given';
      throw new Error(`Could not reach ${new URL(base).host} (${detail}). ${SETUP_HINT}`);
    }
    if (response.status === 401) throw new Error(`Artificial Analysis refused the request: no API key, or a wrong one (401). ${SETUP_HINT}`);
    if (response.status === 403 || response.status === 407) throw new Error(`The request was refused (${response.status}): either this session may not reach ${new URL(base).host}, or the key's plan does not cover the free model list. ${SETUP_HINT}`);
    if (response.status === 429) throw new Error(`Artificial Analysis rate limit reached. It resets in ${response.headers.get('retry-after') ?? 'an unknown number of'} seconds. Do not retry before then.`);
    if (!response.ok) throw new Error(`Artificial Analysis API answered ${response.status} for page ${page}.`);
    const body = await response.json();
    pages.push(body);
    if (!body?.pagination?.has_more) return pages;
  }
  throw new Error(`The model list did not end after ${maxPages} pages. Stopping rather than spend the day's requests.`);
}

const SETUP_HINT = 'See "The model digest and Artificial Analysis" in README.md: use the Artificial Analysis connector and pass its saved results with --file (npm run levels -- --connector-plan), set AA_API_KEY, or add the key to a Claude Code cloud environment as a network secret.';

/**
 * Node's fetch ignores HTTPS_PROXY unless NODE_USE_ENV_PROXY is set when the
 * process starts. In a session that sends traffic through a proxy, the proxy
 * is also what adds the key, so run again with it switched on.
 */
function rerunThroughProxy() {
  const proxied = process.env.HTTPS_PROXY || process.env.https_proxy;
  if (!proxied || process.env.NODE_USE_ENV_PROXY) return false;
  // The proxy support prints an "experimental" warning on every run; hide just that one, where Node can.
  const quiet = process.allowedNodeEnvironmentFlags.has('--disable-warning') ? ['--disable-warning=UNDICI-EHPA'] : [];
  const child = spawnSync(process.execPath, [...quiet, ...process.argv.slice(1)], {
    stdio: 'inherit',
    env: { ...process.env, NODE_USE_ENV_PROXY: '1' },
  });
  process.exit(child.status ?? 1);
}

function report(result, models, { wrote, date }) {
  const lines = [];
  const say = (line = '') => lines.push(line);
  say(`Artificial Analysis free model list: ${result.count} models${result.version ? `, Intelligence Index v${result.version}` : ''}.`);
  say(`Leader on the Intelligence Index: ${result.leader ?? 'none found'}.`);
  say(`First on each capability index: ${Object.entries(result.leaders).map(([k, v]) => `${k}: ${v ?? 'n/a'}`).join('; ')}.`);
  say();
  say('Figures below are for checking only. Do not copy them into data files, the changelog or a pull request.');
  say();
  for (const t of result.tracked) {
    if (!t.found) {
      say(`- ${t.name}: NOT FOUND in the list. Leave its levels alone and say so.`);
      if (t.nearest.length) say(`    Nearest names in the list: ${t.nearest.join('; ')}. If one is this model, set "aaName" on it in data/models.json and run again.`);
      continue;
    }
    const f = t.figures;
    const ranks = Object.entries(t.ranks).map(([k, v]) => `${k} ${v ?? 'n/a'}`).join(', ');
    say(`- ${t.name} (as ${t.variant}): capability ${t.levels.capability ?? '?'}, cost ${t.levels.cost ?? '?'}, first answer ${t.levels.wait ?? '?'}`);
    say(`    index ${f.index}, cost per task ${f.costPerTask ?? 'n/a'}, first answer ${f.firstAnswerSeconds ?? 'n/a'} s; ranks: ${ranks}`);
    for (const c of t.changes) say(`    CHANGE ${c.scale}: ${c.from} -> ${c.to}`);
  }
  say();
  const changed = result.tracked.reduce((n, t) => n + t.changes.length, 0);
  say(changed ? `${changed} level${changed === 1 ? '' : 's'} would change.` : 'No level changes.');
  if (result.untracked.length) say(`Highest-ranked models not in the digest: ${result.untracked.join(', ')}.`);
  const manual = Object.entries(models.scales).filter(([, s]) => s.refresh === 'manual').map(([, s]) => s.label);
  say(`Not available on the free plan, so not touched: ${manual.join(', ')} (last read ${models.manualAsOf}).`);
  if (wrote) say(`\nWrote the levels to data/models.json and set asOf to ${date}. Now check each model's use, avoid and tip lines against the changes.`);
  else if (!models.automatedRefresh) say('\nautomatedRefresh is off in data/models.json, so nothing was written.');
  return lines.join('\n');
}

async function main() {
  const args = process.argv.slice(2);
  if (args.includes('--connector-plan')) {
    console.log(connectorPlan());
    return;
  }
  const values = (name) => args.flatMap((arg, i) => (arg === name && args[i + 1] !== undefined ? [args[i + 1]] : []));
  const files = values('--file');
  const date = values('--date')[0] ?? new Date().toISOString().slice(0, 10);
  const write = args.includes('--write');
  const wantsFetch = args.includes('--fetch') || (!files.length && Boolean(process.env.AA_API_KEY));
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) throw new Error('--date must be YYYY-MM-DD.');

  let payload;
  if (files.length) {
    payload = await Promise.all(files.map((file) => readFile(path.resolve(file), 'utf8')));
    payload.forEach((text, i) => {
      if (/truncated at \d+ of \d+ characters/.test(text)) throw new Error(cutOffMessage(text, files[i]));
    });
  } else if (wantsFetch) {
    rerunThroughProxy();
    payload = await fetchAll();
  } else {
    throw new Error(`Say where the model list comes from: --fetch, or --file <saved page> (repeat it for each page). ${SETUP_HINT}`);
  }

  const modelsFile = path.join(ROOT, 'data', 'models.json');
  const models = JSON.parse(await readFile(modelsFile, 'utf8'));
  const { sources } = JSON.parse(await readFile(path.join(ROOT, 'data', 'sources.json'), 'utf8'));
  const urls = new Map(sources.map((source) => [source.id, source.url]));
  const slugs = Object.fromEntries(models.models.map((model) => [model.id, pageSlug(urls.get(model.page))]));
  const problems = incompleteness(payload);
  if (problems.length) throw new Error(`The model list is not whole, so nothing was worked out from it.\n${problems.map((problem) => `- ${problem}`).join('\n')}\n${PLAN_HINT}`);
  const result = derive(models, payload, { slugs });
  if (result.count === 0) throw new Error('No model records found in the input. Check that it is the free model list: the API\'s /language/models/free, or the result of the connector\'s free model-list tool.');

  let wrote = false;
  if (write) {
    if (!models.automatedRefresh) {
      console.error('Not writing: automatedRefresh is false in data/models.json, so this is a report only. The owner switches it on: see README.md.');
    } else {
      await writeFile(modelsFile, `${stringify(apply(models, result, date))}\n`);
      wrote = true;
    }
  }
  console.log(report(result, models, { wrote, date }));
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch((error) => {
    console.error(error.message);
    process.exit(1);
  });
}
