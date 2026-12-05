// The level derivation, on invented models and invented numbers.
// Nothing here is a real Artificial Analysis figure.

import assert from 'node:assert/strict';
import path from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

import { apply, collectRecords, derive, familyName, fetchAll, findIndexVersion, levelFor, measure, pageSlug, parseLoose } from '../scripts/aa-levels.mjs';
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

test('every model in the real digest has a level on every scale, and api scales have bands', () => {
  for (const [key, scale] of Object.entries(digest.scales)) {
    if (scale.refresh === 'api') assert.ok(scale.bands.steps.length >= 2, key);
    else assert.ok(Object.hasOwn(scale.levels, 'unread'), `${key} needs an "unread" level for models added from the API alone`);
  }
});
