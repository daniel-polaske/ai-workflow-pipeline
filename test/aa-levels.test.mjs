// The level derivation, on invented models and invented numbers.
// Nothing here is a real Artificial Analysis figure.

import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

import {
  CONNECTOR_FIELD_GROUPS,
  CONNECTOR_LIMIT_CHARS,
  apply,
  collectRecords,
  connectorPlan,
  derive,
  familyName,
  fetchAll,
  findIndexVersion,
  incompleteness,
  levelFor,
  measure,
  pageSlug,
  parseLoose,
} from '../scripts/aa-levels.mjs';
import { loadData } from '../src/load.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const { models: digest } = await loadData(root);

const record = (name, index, cost, wait, indexes = {}) => ({
  id: `id-${name}`,
  name,
  slug: name.toLowerCase().replace(/[^a-z0-9]+/g, '-'),
  release_date: '2026-01-01',
  model_creator: { id: 'c', name: 'Maker' },
  evaluations: {
    artificial_analysis_intelligence_index: index,
    artificial_analysis_coding_index: null,
    artificial_analysis_agentic_index: null,
    artificial_analysis_finance_and_accounting_index: indexes.finance ?? null,
    artificial_analysis_engineering_index: indexes.engineering ?? null,
  },
  artificial_analysis_intelligence_index_cost: { total_cost: cost * 100, cost_per_task: { total_cost: cost } },
  performance: { median_time_to_first_answer_token_seconds: wait },
});

// A digest of three invented models, using the real scales.
const models = {
  ...structuredClone(digest),
  automatedRefresh: true,
  models: [
    { id: 'alpha', name: 'Alpha 1', levels: { capability: 'strong', cost: 'low', pace: 'slow', wait: 'seconds', unsure: 'often-guesses', recall: 'broad' } },
    { id: 'beta', name: 'Beta 2', levels: { capability: 'light', cost: 'lowest', pace: 'fast', wait: 'seconds', unsure: 'unread', recall: 'unread' } },
    { id: 'gone', name: 'Gone 3', levels: { capability: 'basic', cost: 'low', pace: 'fast', wait: 'seconds', unsure: 'unread', recall: 'unread' } },
  ],
};

const page1 = {
  tier: 'free',
  intelligence_index_version: 9.1,
  pagination: { page: 1, has_more: true },
  data: [
    record('Alpha 1 (Max)', 80, 13.37, 150, { finance: 70, engineering: 90 }),
    record('Alpha 1 (Low)', 50, 1.1, 5, { finance: 40, engineering: 50 }),
    record('Beta 2', 40, 0.25, 12, { finance: 75, engineering: 30 }),
  ],
};
const page2 = { tier: 'free', pagination: { page: 2, has_more: false }, data: [record('Newcomer 9 (High)', 100, 20, 45, { finance: 60, engineering: 95 })] };

test('records are found whatever wraps them', () => {
  assert.equal(collectRecords(page1).length, 3);
  assert.equal(collectRecords([page1, page2]).length, 4);
  assert.equal(collectRecords(page1.data).length, 3);
  assert.equal(collectRecords(JSON.stringify([page1, page2])).length, 4);
  // An MCP tool result carries the JSON as text.
  const toolResult = { content: [{ type: 'text', text: JSON.stringify(page1) }, { type: 'text', text: JSON.stringify(page2) }] };
  assert.equal(collectRecords(toolResult).length, 4);
  assert.equal(collectRecords([page1, page1]).length, 3, 'a record seen twice counts once');
  assert.equal(collectRecords('not json').length, 0);
  assert.equal(findIndexVersion([page1, page2]), '9.1');
  assert.equal(findIndexVersion({ content: [{ type: 'text', text: JSON.stringify(page1) }] }), '9.1');
});

test('variants of a model share a family name', () => {
  assert.equal(familyName('Claude Fable 5.2 (Max)'), 'Claude Fable 5.2');
  assert.equal(familyName('Qwen4 35B A3B (Xhigh)'), 'Qwen4 35B A3B');
  assert.equal(familyName('Kimi K3.1 Pro'), 'Kimi K3.1 Pro');
});

test('a record yields only the numbers the script needs, and nulls for what is missing', () => {
  const m = measure(page1.data[0]);
  assert.deepEqual([m.index, m.costPerTask, m.firstAnswerSeconds, m.indexes.finance, m.indexes.legal], [80, 13.37, 150, 70, null]);
  assert.equal(measure({ name: 'Bare', evaluations: {} }).costPerTask, null);
});

test('levels follow the bands in data/models.json', () => {
  const { capability, cost, wait } = digest.scales;
  assert.equal(levelFor(capability.bands, 1), 'top');
  assert.equal(levelFor(capability.bands, 0.92), 'top');
  assert.equal(levelFor(capability.bands, 0.919), 'strong');
  assert.equal(levelFor(capability.bands, 0.8), 'strong');
  assert.equal(levelFor(capability.bands, 0.65), 'capable');
  assert.equal(levelFor(capability.bands, 0.45), 'light');
  assert.equal(levelFor(capability.bands, 0.1), 'basic');
  assert.equal(levelFor(cost.bands, 0.49), 'lowest');
  assert.equal(levelFor(cost.bands, 0.5), 'low');
  assert.equal(levelFor(cost.bands, 4.99), 'moderate');
  assert.equal(levelFor(cost.bands, 15), 'highest');
  assert.equal(levelFor(wait.bands, 29.9), 'seconds');
  assert.equal(levelFor(wait.bands, 30), 'tens-of-seconds');
  assert.equal(levelFor(wait.bands, 120), 'minutes');
  assert.equal(levelFor(cost.bands, null), null);
});

test('each model is taken at its strongest variant and placed against the leader', () => {
  const result = derive(models, [page1, page2]);
  assert.equal(result.leader, 'Newcomer 9');
  assert.equal(result.count, 3, 'three families, four records');
  assert.equal(result.version, '9.1');

  const alpha = result.tracked.find((t) => t.id === 'alpha');
  assert.equal(alpha.variant, 'Alpha 1 (Max)');
  assert.deepEqual(alpha.levels, { capability: 'strong', cost: 'high', wait: 'minutes' });
  assert.deepEqual(alpha.changes, [{ scale: 'cost', from: 'low', to: 'high' }, { scale: 'wait', from: 'seconds', to: 'minutes' }]);
  assert.deepEqual([alpha.ranks.finance, alpha.ranks.engineering, alpha.ranks.legal], [2, 2, null]);

  const beta = result.tracked.find((t) => t.id === 'beta');
  assert.deepEqual(beta.levels, { capability: 'basic', cost: 'lowest', wait: 'seconds' });
  assert.equal(beta.ranks.finance, 1);

  assert.deepEqual(result.missing, ['Gone 3']);
  assert.deepEqual(result.untracked, ['Newcomer 9']);
  assert.equal(result.leaders.engineering, 'Newcomer 9');
});

test('a model is found by its page slug, by name, or by the same words in another order', () => {
  const list = { data: [record('Sonnet Alpha 1 (Max)', 70, 1, 10), record('Beta Two Pro (High)', 60, 1, 10), record('Gamma 3', 50, 1, 10), record('Gamma 3 Mini', 20, 1, 10)] };
  list.data[1].slug = 'beta-2-pro-high';
  const tracked = (id, name, extra = {}) => ({ id, name, levels: { capability: 'top', cost: 'low', pace: 'fast', wait: 'seconds', unsure: 'unread', recall: 'unread' }, ...extra });
  const wanted = { ...models, models: [tracked('a', 'Alpha 1 Sonnet'), tracked('b', 'Beta 2 Pro'), tracked('c', 'gamma 3'), tracked('d', 'Delta 9'), tracked('e', 'Something Else', { aaName: 'Gamma 3 Mini' })] };
  const result = derive(wanted, list, { slugs: { b: 'beta-2-pro-high', c: 'no-such-slug' } });
  const variant = (id) => result.tracked.find((t) => t.id === id).variant;
  assert.equal(variant('a'), 'Sonnet Alpha 1 (Max)', 'same words, another order');
  assert.equal(variant('b'), 'Beta Two Pro (High)', 'by slug, though the names differ');
  assert.equal(variant('c'), 'Gamma 3', 'by name, case ignored; the Mini is a different model');
  assert.equal(variant('e'), 'Gamma 3 Mini', 'aaName wins over everything');
  const missing = result.tracked.find((t) => t.id === 'd');
  assert.equal(missing.found, false);
  assert.deepEqual(missing.nearest, []);
  assert.deepEqual(derive({ ...models, models: [tracked('x', 'Gamma 3 Max')] }, list).tracked[0].nearest, ['Gamma 3', 'Gamma 3 Mini']);
  assert.equal(pageSlug('https://artificialanalysis.ai/models/claude-fable-5-2'), 'claude-fable-5-2');
  assert.equal(pageSlug('https://artificialanalysis.ai/models/claude-fable-5-2/'), 'claude-fable-5-2');
  assert.equal(pageSlug(undefined), null);
});

test('applying the result writes level names and dates, never figures', () => {
  const result = derive(models, [page1, page2]);
  const next = apply(models, result, '2026-12-05');
  assert.equal(next.asOf, '2026-12-05');
  assert.equal(next.indexVersion, 'Intelligence Index v9.1');
  assert.equal(next.manualAsOf, models.manualAsOf, 'hand-read levels keep their own date');
  const alpha = next.models.find((m) => m.id === 'alpha');
  assert.deepEqual(alpha.levels, { capability: 'strong', cost: 'high', pace: 'slow', wait: 'minutes', unsure: 'often-guesses', recall: 'broad' });
  assert.deepEqual(next.models.find((m) => m.id === 'gone').levels, models.models[2].levels, 'a model missing from the list is left alone');
  const written = JSON.stringify(next.models);
  for (const figure of ['13.37', '0.25', '150', '80']) assert.ok(!written.includes(figure), `figure ${figure} leaked into the data`);
  assert.deepEqual(models.models[0].levels.cost, 'low', 'the input is not mutated');
  // What the owner has set stays as it was: a refresh changes levels, not what is published or how it is credited.
  assert.deepEqual(next.publish, digest.publish);
  assert.equal(next.notice, digest.notice);
  assert.deepEqual(next.picks, digest.picks, 'the marks on rank lines survive a refresh');
});

test('the API client follows pagination and sends the key when it has one', async () => {
  const calls = [];
  const fetchImpl = async (url, options) => {
    calls.push({ url, headers: options.headers });
    const body = url.endsWith('page=1') ? page1 : page2;
    return { ok: true, status: 200, headers: new Map(), json: async () => body };
  };
  const pages = await fetchAll({ key: 'aa_test', base: 'https://example.test', fetchImpl });
  assert.equal(pages.length, 2);
  assert.deepEqual(calls.map((c) => c.url), ['https://example.test/api/v2/language/models/free?page=1', 'https://example.test/api/v2/language/models/free?page=2']);
  assert.ok(calls.every((c) => c.headers['x-api-key'] === 'aa_test'));

  // With no key of its own, it sends none: the session's proxy adds it.
  calls.length = 0;
  await fetchAll({ key: '', base: 'https://example.test', fetchImpl });
  assert.ok(calls.every((c) => !('x-api-key' in c.headers)));
});

test('the API client explains refusals instead of retrying', async () => {
  const answer = (status, headers = []) => async () => ({ ok: false, status, headers: new Map(headers), json: async () => ({}) });
  const base = 'https://example.test';
  await assert.rejects(fetchAll({ key: 'k', base, fetchImpl: answer(429, [['retry-after', '3600']]) }), /rate limit.*3600 seconds/s);
  await assert.rejects(fetchAll({ key: '', base, fetchImpl: answer(401) }), /no API key.*network secret/s);
  await assert.rejects(fetchAll({ key: 'k', base, fetchImpl: answer(403) }), /refused \(403\)/);
  await assert.rejects(fetchAll({ key: 'k', base, fetchImpl: answer(500) }), /answered 500/);
  const unreachable = async () => {
    throw Object.assign(new TypeError('fetch failed'), { cause: { code: 'ECONNREFUSED' } });
  };
  await assert.rejects(fetchAll({ key: 'k', base, fetchImpl: unreachable }), /Could not reach example\.test \(ECONNREFUSED\)/);

  let asked = 0;
  const endless = async () => {
    asked += 1;
    return { ok: true, status: 200, headers: new Map(), json: async () => ({ pagination: { has_more: true }, data: [] }) };
  };
  await assert.rejects(fetchAll({ key: 'k', base, fetchImpl: endless, maxPages: 3 }), /did not end after 3 pages/);
  assert.equal(asked, 3);
});

test('saved pages can be passed one file at a time, with text around the JSON', () => {
  const saved = [JSON.stringify(page1), `Result of the tool call (page 2 of 2):\n${JSON.stringify(page2)}\n\nEnd of result.`];
  assert.equal(collectRecords(saved).length, 4);
  assert.equal(findIndexVersion(saved), '9.1');
  const result = derive(models, saved);
  assert.equal(result.leader, 'Newcomer 9');
  assert.deepEqual(parseLoose('note: [1, 2, 3] done'), [1, 2, 3]);
  assert.equal(parseLoose('no json here'), undefined);
  assert.equal(parseLoose('{ broken'), undefined);
});

// What the connector returns, as a session saves it: the JSON as text in a
// list, followed by a line about the plan's remaining calls.
const savedResult = (body) => JSON.stringify([{ type: 'text', text: typeof body === 'string' ? body : JSON.stringify(body) }, { type: 'text', text: 'Artificial Analysis API usage: tier=free; mcp_calls=190/200 remaining' }]);

// A record as their API returns it whole: every field present, null where unmeasured.
const whole = (name, index, cost, wait) => ({
  id: `id-${name}`,
  name,
  slug: name.toLowerCase().replace(/[^a-z0-9]+/g, '-'),
  release_date: '2026-01-01',
  evaluations: {
    artificial_analysis_intelligence_index: index,
    artificial_analysis_finance_and_accounting_index: index - 1,
    artificial_analysis_strategy_and_ops_index: null,
    artificial_analysis_legal_index: index - 2,
    artificial_analysis_healthcare_and_medical_index: null,
    artificial_analysis_engineering_index: index + 1,
    artificial_analysis_economics_index: index - 3,
  },
  artificial_analysis_intelligence_index_cost: cost === null ? null : { cost_per_task: { total_cost: cost } },
  performance: { median_time_to_first_answer_token_seconds: wait },
  performance_v3: wait === null ? null : { mean_time_to_first_answer_token_seconds: wait },
});

/** Keep only the listed dot paths of a value, as the connector's `fields` does. */
function project(value, paths) {
  if (Array.isArray(value)) return value.map((item) => project(item, paths));
  if (value === null || typeof value !== 'object') return value;
  const out = {};
  for (const key of Object.keys(value)) {
    const exact = paths.includes(key);
    const deeper = paths.filter((p) => p.startsWith(`${key}.`)).map((p) => p.slice(key.length + 1));
    if (exact) out[key] = value[key];
    else if (deeper.length) out[key] = project(value[key], deeper);
  }
  return out;
}

const listPage = (page, totalPages, records) => ({ tier: 'free', intelligence_index_version: 9, pagination: { page, page_size: 2, total_pages: totalPages, has_more: page < totalPages }, data: records });
const wholePages = [listPage(1, 2, [whole('Alpha 1 (Max)', 80, 13.37, 150), whole('Beta 2', 40, 0.25, 12)]), listPage(2, 2, [whole('Newcomer 9 (High)', 100, 20, 45), whole('Unmeasured 0', null, null, null)])];
const partsOf = (page) => CONNECTOR_FIELD_GROUPS.map((fields) => savedResult(project(page, fields)));

test('the connector is asked for every field the script reads, in parts that share an id', () => {
  assert.equal(CONNECTOR_FIELD_GROUPS.length, 3);
  for (const fields of CONNECTOR_FIELD_GROUPS) {
    for (const key of ['pagination', 'data.id', 'data.name', 'data.slug']) assert.ok(fields.includes(key), `a part lacks ${key}`);
    assert.ok(fields.every((field) => /^[A-Za-z0-9_-]+(\.[A-Za-z0-9_-]+)*$/.test(field)), 'the connector accepts dot paths only');
  }
  assert.ok(CONNECTOR_FIELD_GROUPS[0].includes('intelligence_index_version'));
  assert.equal(new Set(CONNECTOR_FIELD_GROUPS.flat()).size, CONNECTOR_FIELD_GROUPS.flat().length - 2 * 4, 'only the four shared keys are asked for more than once');

  // A record cut down to the fields asked for still gives measure() everything it reads.
  const record = whole('Alpha 1 (Max)', 80, 13.37, 150);
  const kept = project({ data: [record] }, CONNECTOR_FIELD_GROUPS.flat()).data[0];
  assert.deepEqual(measure(kept), measure(record));
  const m = measure(kept);
  for (const value of [m.index, m.costPerTask, m.firstAnswerSeconds, m.indexes.finance, m.indexes.legal, m.indexes.engineering, m.indexes.economics]) assert.equal(typeof value, 'number');

  // The printed plan carries the same arguments, ready to copy.
  const plan = connectorPlan();
  const calls = plan.split('\n').filter((line) => line.startsWith('{')).map((line) => JSON.parse(line.replace('"page":PAGE', '"page":1')));
  assert.deepEqual(calls.map((call) => call.fields), CONNECTOR_FIELD_GROUPS);
  assert.ok(calls.every((call) => call.limit_chars === CONNECTOR_LIMIT_CHARS && call.query.page === 1));
  assert.match(plan, /has_more/);
  assert.match(plan, /--file/);
});

test('a page that arrives in parts is joined into whole records', () => {
  const saved = wholePages.flatMap(partsOf);
  assert.equal(saved.length, 6);
  const records = collectRecords(saved);
  assert.equal(records.length, 4, 'four models, each from three parts');
  assert.deepEqual(records.map(measure), wholePages.flatMap((page) => page.data).map(measure));
  assert.equal(findIndexVersion(saved), '9');
  assert.deepEqual(incompleteness(saved), []);
  // The order the parts arrive in does not matter, and neither does repeating one.
  const shuffled = [saved[5], saved[2], saved[0], saved[4], saved[1], saved[3], saved[1]];
  assert.deepEqual(collectRecords(shuffled).map(measure).sort((a, b) => a.name.localeCompare(b.name)), records.map(measure).sort((a, b) => a.name.localeCompare(b.name)));
  // Joined parts give the same answer as whole pages.
  const tracked = { ...models, models: [{ id: 'alpha', name: 'Alpha 1', levels: { capability: 'strong', cost: 'low', pace: 'slow', wait: 'seconds', unsure: 'unread', recall: 'unread' } }] };
  assert.deepEqual(derive(tracked, saved).tracked, derive(tracked, wholePages).tracked);
  // Joining does not change what was passed in.
  const part = JSON.parse(JSON.parse(saved[0])[0].text);
  const before = JSON.stringify(part);
  collectRecords([part, JSON.parse(JSON.parse(saved[1])[0].text)]);
  assert.equal(JSON.stringify(part), before);
});

test('a result the connector cut off stops the script instead of quietly losing models', () => {
  const text = JSON.stringify(wholePages[0]);
  const cut = `${text.slice(0, Math.floor(text.length * 0.6))}\n\n…truncated at 74898 of 130101 characters. Narrow the request with fields.`;
  assert.throws(() => collectRecords(savedResult(cut)), /cut off: it holds 74898 of the page's 130101 characters.*--connector-plan/s);
  assert.throws(() => derive(models, [savedResult(wholePages[1]), savedResult(cut)]), /cut off/);
  // Cut off with no note left behind.
  assert.throws(() => collectRecords(text.slice(0, 200)), /cut off and is not whole JSON/);
  // Text with no model list in it is still passed over.
  assert.equal(collectRecords('Artificial Analysis API usage: tier=free').length, 0);
});

test('a missing page or a missing part is named', () => {
  const saved = wholePages.flatMap(partsOf);
  assert.deepEqual(incompleteness(wholePages), [], 'whole pages from the API are complete');
  assert.match(incompleteness(saved.slice(0, 3)).join(' '), /The list has 2 pages, and page 2 is missing\./);
  const withoutOnePart = saved.filter((_, i) => i !== 4);
  const problems = incompleteness(withoutOnePart);
  assert.equal(problems.length, 1);
  assert.match(problems[0], /2 of 4 models lack part 2 of 3 \(for example Newcomer 9 \(High\)\): artificial_analysis_legal_index, .*economics_index\. Look at page 2, which came with fewer results than the rest\./);
  // The API's own pages, when the last one is missing.
  const open = { pagination: { page: 1, has_more: true }, data: wholePages[0].data };
  assert.match(incompleteness([open]).join(' '), /The last page is missing/);
});

test('timing comes from the newer field, and from the older one only when the newer is empty', () => {
  const record = whole('Alpha 1 (Max)', 80, 1, 150);
  record.performance_v3.mean_time_to_first_answer_token_seconds = 20;
  assert.equal(measure(record).firstAnswerSeconds, 20);
  record.performance_v3 = null;
  assert.equal(measure(record).firstAnswerSeconds, 150);
  record.performance.median_time_to_first_answer_token_seconds = null;
  assert.equal(measure(record).firstAnswerSeconds, null);
});

test('the daily procedure and the README send readers to the plan the script prints', async () => {
  const playbook = await readFile(path.join(root, 'docs', 'UPDATE_PLAYBOOK.md'), 'utf8');
  const readme = await readFile(path.join(root, 'README.md'), 'utf8');
  for (const [name, text] of [['the playbook', playbook], ['the README', readme]]) {
    assert.ok(text.includes('npm run levels -- --connector-plan'), `${name} does not mention the connector plan`);
    assert.ok(text.includes('npm run levels -- --file'), `${name} does not show how to pass saved results`);
  }
  // The field lists live in the script alone, so the documents cannot drift from them.
  assert.ok(!playbook.includes('artificial_analysis_legal_index') && !readme.includes('artificial_analysis_legal_index'));
});

test('every model in the real digest has a level on every scale, and api scales have bands', () => {
  for (const [key, scale] of Object.entries(digest.scales)) {
    if (scale.refresh === 'api') assert.ok(scale.bands.steps.length >= 2, key);
    else assert.ok(Object.hasOwn(scale.levels, 'unread'), `${key} needs an "unread" level for models added from the API alone`);
  }
});
