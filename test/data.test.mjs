// The data files must satisfy every rule, and the rules must catch what they claim to catch.

import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

import { stringify } from '../scripts/format-data.mjs';
import { RANK_TALK, digestLines, rankTalk, shownDigest } from '../src/digest.mjs';
import { DATA_FILES, loadData } from '../src/load.mjs';
import { MAX_QUOTED_WORDS, MAX_STATEMENT_WORDS, PROCESS_TALK, namesWorkflow, siteOf, validate } from '../src/validate.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const fresh = async () => structuredClone(await loadData(root));
const workflow = (data, id) => data.workflows.workflows.find((w) => w.id === id);
const errorsOf = (data) => validate(data).errors;
const expectError = (data, pattern) => {
  const errors = errorsOf(data);
  assert.ok(errors.some((e) => pattern.test(e)), `expected an error matching ${pattern}, got:\n${errors.join('\n') || '(none)'}`);
};

test('the data files pass every rule', async () => {
  const { errors, warnings } = validate(await fresh());
  assert.deepEqual(errors, []);
  assert.deepEqual(warnings, [], 'every source should be cited somewhere, every note that names an entry should have a stance, the log should not describe how the site is made, and every call should name its workflow');
});

test('the data files are in the house layout', async () => {
  for (const name of DATA_FILES) {
    const text = await readFile(path.join(root, 'data', `${name}.json`), 'utf8');
    assert.equal(text, `${stringify(JSON.parse(text))}\n`, `data/${name}.json is not formatted; run npm run format`);
  }
});

test('a statement without a source is refused', async () => {
  const data = await fresh();
  data.workflows.workflows[0].evidence[0].sources = [];
  expectError(data, /evidence\[0\]: has no source/);
});

test('a citation of an unknown source is refused', async () => {
  const data = await fresh();
  data.workflows.workflows[0].verdictSources = ['no-such-source'];
  expectError(data, /cites unknown source "no-such-source"/);
});

test('a position outside its stage is refused', async () => {
  const data = await fresh();
  const w = data.workflows.workflows.find((x) => x.stage === 'dead');
  w.pos = 60;
  w.history.at(-1).pos = 60;
  expectError(data, /pos 60 falls in "alive", not "dead"/);
});

test('a move without a history entry is refused', async () => {
  const data = await fresh();
  const w = data.workflows.workflows.find((x) => x.stage === 'dying');
  w.pos += 1;
  expectError(data, /differ from the latest history entry/);
});

test('a move must appear in the daily log', async () => {
  const data = await fresh();
  const w = data.workflows.workflows[0];
  w.history.unshift({ date: '2026-01-01', stage: w.stage, pos: w.pos, note: 'Earlier.' });
  expectError(data, /placed or moved on 2026-01-01 but the log has no entry/);
});

test('a contested call must show the other side', async () => {
  const data = await fresh();
  const w = data.workflows.workflows.find((x) => x.confidence === 'contested');
  w.evidence = w.evidence.filter((e) => e.stance !== 'against');
  expectError(data, /marked contested but shows no evidence against/);
});

test('a settled call needs two independent sites and no evidence against', async () => {
  const data = await fresh();
  const w = data.workflows.workflows.find((x) => x.confidence === 'settled');
  const first = w.evidence.find((e) => e.stance === 'for');
  w.evidence = [first];
  expectError(data, /fewer than two independent sites/);

  const again = await fresh();
  const settled = again.workflows.workflows.find((x) => x.confidence === 'settled');
  settled.evidence.push({ stance: 'against', text: 'Someone disagrees.', sources: settled.verdictSources });
  expectError(again, /marked settled but lists evidence against/);
});

test('a call cannot rest on a community thread alone', async () => {
  const data = await fresh();
  const thread = data.sources.sources.find((s) => s.kind === 'thread');
  data.workflows.workflows[0].verdictSources = [thread.id];
  expectError(data, /rests only on community threads/);
});

test('long quotations and long statements are refused', async () => {
  const quoted = Array.from({ length: MAX_QUOTED_WORDS + 1 }, (_, i) => `word${i}`).join(' ');
  const data = await fresh();
  data.workflows.workflows[0].evidence[0].text = `The author wrote "${quoted}".`;
  expectError(data, /quotes \d+ words in a row/);

  const long = await fresh();
  long.workflows.workflows[0].verdict = Array.from({ length: MAX_STATEMENT_WORDS + 1 }, () => 'word').join(' ');
  expectError(long, /keep statements to/);
});

test('a workflow id cannot collide with an id the page uses', async () => {
  for (const id of ['dead', 'workflows', 'today', 'picks']) {
    const data = await fresh();
    data.workflows.workflows[0].id = id;
    expectError(data, /id is reserved/);
  }
});

test('model levels must come from their scale', async () => {
  const data = await fresh();
  data.models.models[0].levels.cost = 'astronomical';
  expectError(data, /"astronomical" is not a level of cost/);
});

test('what the digest publishes is a setting, and it is always made', async () => {
  for (const key of ['levels', 'ranks']) {
    const unset = await fresh();
    delete unset.models.publish[key];
    expectError(unset, new RegExp(`publish\\.${key} must be true or false`));
    const vague = await fresh();
    vague.models.publish[key] = 'yes';
    expectError(vague, new RegExp(`publish\\.${key} must be true or false`));
  }
  const missing = await fresh();
  delete missing.models.publish;
  expectError(missing, /publish\.levels must be true or false/);
  // Each way of setting the two is valid, so long as the refresh rule below holds.
  for (const publish of [{ levels: false, ranks: false }, { levels: true, ranks: false }, { levels: false, ranks: true }, { levels: true, ranks: true }]) {
    const data = await fresh();
    data.models.automatedRefresh = false;
    data.models.publish = publish;
    assert.deepEqual(validate(data), { errors: [], warnings: [] }, JSON.stringify(publish));
  }
});

test('the daily run does not write levels that the pages do not show', async () => {
  const data = await fresh();
  data.models.automatedRefresh = true;
  data.models.publish.levels = false;
  expectError(data, /automatedRefresh is on while publish\.levels is off/);
  data.models.publish.levels = true;
  assert.deepEqual(errorsOf(data), []);
});

test('the digest file carries their credit itself', async () => {
  const gone = await fresh();
  delete gone.models.notice;
  expectError(gone, /notice must open with "Based on data from Artificial Analysis\."/);
  const reworded = await fresh();
  reworded.models.notice = 'A digest of model data. Not endorsed by anyone.';
  expectError(reworded, /notice must open with "Based on data from Artificial Analysis\."/);
});

test('a line that gives a model\'s rank is marked, and a line is withheld only by its mark', async () => {
  const data = await fresh();
  const marked = digestLines(data.models).filter(({ line }) => line.rank === true);
  assert.ok(marked.length > 0);
  // Every marked line reads like a rank, so the mark is not doing some other job.
  for (const { where, text } of marked) assert.ok(rankTalk(text), `${where} is marked as a rank but does not read like one`);

  // Taking a mark off draws a warning, not an error: the site still builds.
  delete marked[0].line.rank;
  const { errors, warnings } = validate(data);
  assert.deepEqual(errors, []);
  assert.equal(warnings.length, 1);
  assert.match(warnings[0], /reads like a rank \("[^"]+"\); a model's place in one of their orderings is their data point, so mark the line "rank": true/);

  const vague = await fresh();
  vague.models.picks[0].rank = 'yes';
  expectError(vague, /picks\[0\]: rank must be true or false/);

  // With ranks off, exactly the marked lines are withheld; with ranks on, nothing is.
  const count = (shown) => shown.picks.length + shown.models.reduce((n, model) => n + model.use.length + model.avoid.length + (model.tip ? 1 : 0), 0);
  const all = await fresh();
  const total = digestLines(all.models).length;
  const ranked = digestLines(all.models).filter(({ line }) => line.rank === true).length;
  all.models.publish = { levels: false, ranks: false };
  assert.equal(count(shownDigest(all.models)), total - ranked);
  assert.equal(shownDigest(all.models).levels, false);
  all.models.publish = { levels: true, ranks: true };
  assert.equal(count(shownDigest(all.models)), total);
  assert.equal(shownDigest(all.models).levels, true);
  // A file from before the switch existed publishes neither.
  delete all.models.publish;
  assert.deepEqual([shownDigest(all.models).levels, shownDigest(all.models).ranks], [false, false]);
});

test('the rank wording catches an exact place in one of their orderings, and nothing rougher', () => {
  const ranks = [
    'It ranks first on the Intelligence Index.',
    'Ranks third among the models on the leaderboard.',
    'Finance and legal analysis: third on both indexes.',
    'A steady generalist: third or fourth on all six capability indexes.',
    'Last of the fifteen models compared on those four indexes.',
    'Sixth to eighth across the capability indexes, behind every top-tier model.',
    'The most expensive model per task on the leaderboard by a wide margin.',
    'It has the broadest recall measured, but answers wrongly more often than it holds back.',
    'The lowest hallucination rate on the benchmark.',
    'The highest score on the Intelligence Index of any open-weights model.',
  ];
  for (const text of ranks) assert.ok(rankTalk(text), text);
  const notRanks = [
    'Top-tier work on a budget: within a few points of the leader at a fraction of the per-task cost.',
    'Token-frugal pipelines: among the most verbose models Artificial Analysis has measured.',
    'Fact-sensitive work: one of the lowest hallucination rates on the benchmark, with top-tier scores.',
    'Token-frugal pipelines: near the top of the verbosity ranking.',
    'Interactive use at maximum effort: the longest wait for a first answer token of the models profiled.',
    'High-volume simple work: the second-lowest per-task cost of the models profiled here.',
    'Its second-highest effort setting matches its maximum score in a little over half the time.',
    'At high effort it scores within three points of its maximum in roughly a third of the time.',
    'Anything time-bound: among the slowest per task here, and lowering the effort saves only a little time.',
    'Interactive use at full effort: minutes pass before the first answer token.',
    'Interactive features: the quickest per task and the shortest wait of the models profiled, at the lowest per-task cost.',
    'Low effort on hard tasks: its score halves between the top setting and the lowest.',
    'Open-weights deployments: the highest score of the open-weights models profiled here.',
  ];
  for (const text of notRanks) assert.equal(rankTalk(text), null, text);
  assert.equal(rankTalk(undefined), null);
  for (const pattern of RANK_TALK) assert.ok(pattern instanceof RegExp && pattern.flags.includes('i'));
});

const logItems = (data) => data.changelog.entries.flatMap((entry) => entry.items ?? []);
const firstNoteNaming = (data) => logItems(data).find((item) => item.type === 'note' && item.workflow);

test('a note that names an entry says which way it points', async () => {
  const unknown = await fresh();
  firstNoteNaming(unknown).stance = 'sideways';
  expectError(unknown, /unknown stance "sideways"; a note's stance is one of for, against, both, context/);

  const adrift = await fresh();
  delete firstNoteNaming(adrift).workflow;
  expectError(adrift, /has a stance but names no workflow/);

  const misplaced = await fresh();
  logItems(misplaced).find((item) => item.type !== 'note').stance = 'for';
  expectError(misplaced, /only a "note" item has a stance/);

  // Every stance in the vocabulary is accepted, "both" included.
  for (const stance of ['for', 'against', 'both', 'context']) {
    const data = await fresh();
    firstNoteNaming(data).stance = stance;
    assert.deepEqual(errorsOf(data), [], stance);
  }
});

test('a note left without a stance still publishes, with a warning', async () => {
  const data = await fresh();
  delete firstNoteNaming(data).stance;
  const { errors, warnings } = validate(data);
  assert.deepEqual(errors, [], 'a missing stance must not stop the build: a note written under the old rules has none');
  assert.equal(warnings.length, 1);
  assert.match(warnings[0], /names a workflow but has no stance, so the page can only show it as "Noted"/);

  // A note that bears on no entry needs no stance and draws no warning.
  const general = await fresh();
  const note = firstNoteNaming(general);
  delete note.workflow;
  delete note.stance;
  assert.deepEqual(validate(general), { errors: [], warnings: [] });
});

test('a log entry that describes how the site is made still publishes, with a warning', async () => {
  const told = [
    ['summary', 'The whole watchlist was checked. Nothing moved.', /summary: describes how the site is made \("watchlist"\)/],
    ['summary', 'The model digest was not refreshed and still reads as of December 4.', /summary: describes how the site is made \("not refreshed"\)/],
    ['title', 'No moves: two posts read today', /title: describes how the site is made \("read today"\)/],
  ];
  for (const [field, text, pattern] of told) {
    const data = await fresh();
    data.changelog.entries[0][field] = text;
    const { errors, warnings } = validate(data);
    assert.deepEqual(errors, [], 'it must not stop the build');
    assert.equal(warnings.length, 1, text);
    assert.match(warnings[0], pattern);
  }
  const items = [
    'The page would not open in our reader, so nothing is drawn from it yet.',
    'Found today, though published in October: a harness took a cheap model from three passes in ten to ten.',
    'The preprint is now cited in four entries; no positions change.',
    'An essay which two earlier readings could not reach says local models handle most of his work.',
  ];
  for (const text of items) {
    const data = await fresh();
    logItems(data)[0].text = text;
    const { errors, warnings } = validate(data);
    assert.deepEqual(errors, []);
    assert.equal(warnings.length, 1, text);
    assert.match(warnings[0], /items\[0\]: describes how the site is made/);
  }
  // What a source found, said plainly, draws no warning, and neither does a correction.
  const plain = await fresh();
  logItems(plain)[0].text = 'A preprint found that the harness barely changes the success rate but changes cost a lot.';
  plain.changelog.entries[0].summary = 'Nothing changes what to do today.';
  assert.deepEqual(validate(plain), { errors: [], warnings: [] });
  for (const pattern of PROCESS_TALK) assert.ok(pattern instanceof RegExp && pattern.flags.includes('i'));
});

test('a call that does not name its workflow still publishes, with a warning', async () => {
  const data = await fresh();
  const w = data.workflows.workflows[0];
  w.verdict = '[[Its creator]] has moved on, and the useful part has been absorbed elsewhere.';
  const { errors, warnings } = validate(data);
  assert.deepEqual(errors, [], 'it must not stop the build');
  assert.equal(warnings.length, 2);
  assert.match(warnings[0], /verdict: does not name the workflow/);
  assert.ok(warnings[0].includes(`"${w.name}"`), 'the warning says which name to use');
  assert.match(warnings[1], /verdict: marks "Its creator", which is not the workflow's name/);
});

test('every call marks its workflow, once, for the page to highlight', async () => {
  const marked = /\[\[(.+?)\]\]/g;
  const clean = await fresh();
  for (const w of clean.workflows.workflows) {
    assert.equal([...w.verdict.matchAll(marked)].length, 1, `${w.id}: one phrase in double square brackets`);
    for (const field of ['name', 'also', 'advice', 'caveat']) assert.ok(!/\[\[|\]\]/.test(w[field] ?? ''), `${w.id} ${field}: no brackets outside the call`);
  }

  // No mark, or more than one: the page still builds, and the tests say so.
  const none = await fresh();
  const first = none.workflows.workflows[0];
  first.verdict = first.verdict.replace(marked, '$1');
  let result = validate(none);
  assert.deepEqual(result.errors, []);
  assert.equal(result.warnings.length, 1);
  assert.match(result.warnings[0], /verdict: marks 0 phrases; put double square brackets around the workflow's name, once/);

  const two = await fresh();
  two.workflows.workflows[0].verdict += ' [[Again]] it is marked.';
  result = validate(two);
  assert.deepEqual(result.errors, []);
  assert.match(result.warnings.join('\n'), /verdict: marks 2 phrases/);

  // Brackets that do not pair up, or that turn up outside a call, are mistakes the page would show.
  const open = await fresh();
  open.workflows.workflows[0].verdict = open.workflows.workflows[0].verdict.replace(']]', '');
  expectError(open, /verdict: has unmatched double square brackets/);

  const elsewhere = await fresh();
  elsewhere.workflows.workflows[0].advice = `[[Marked]] ${elsewhere.workflows.workflows[0].advice}`;
  expectError(elsewhere, /advice: has double square brackets; they mark the workflow in a call/);

  const inLog = await fresh();
  logItems(inLog)[0].text = `[[Marked]] ${logItems(inLog)[0].text}`;
  expectError(inLog, /has double square brackets/);
});

test('a call names its workflow when it uses most of the words in the name', () => {
  assert.ok(namesWorkflow('Ralph loops', 'The creator of the Ralph loop has moved on.'));
  assert.ok(!namesWorkflow('Ralph loops', 'Its creator has moved on.'));
  assert.ok(!namesWorkflow('Ralph loops', 'The loop grew up into ordinary automation.'), 'one word of two is not the name');
  assert.ok(namesWorkflow('Prompt incantations', 'Reasoning models made prompt incantations unnecessary.'));
  assert.ok(!namesWorkflow('Prompt incantations', 'Reasoning models made these unnecessary.'));
  assert.ok(namesWorkflow('A fresh-context or cross-model reviewer', 'A fresh-context reviewer keeps finding real problems.'), 'a short form that keeps most of the name will do');
  assert.ok(namesWorkflow('Minimal "decide-less" harnesses', 'Minimal decide-less harnesses hold their own.'), 'quotation marks and plurals do not matter');
  assert.ok(!namesWorkflow('Programmatic tool calling', 'Cuts round trips and keeps intermediate data out of context.'));
});

test('a change of confidence must name its entry', async () => {
  const data = await fresh();
  const item = firstNoteNaming(data);
  item.type = 'confidence';
  delete item.stance;
  delete item.workflow;
  expectError(data, /a "confidence" item must name its workflow/);

  // With its entry named, a change of confidence is accepted.
  const named = await fresh();
  const note = firstNoteNaming(named);
  note.type = 'confidence';
  delete note.stance;
  assert.deepEqual(errorsOf(named), []);
});

test('the log runs newest first, one entry a day', async () => {
  const data = await fresh();
  data.changelog.entries.push({ ...structuredClone(data.changelog.entries[0]), date: '2027-01-01' });
  expectError(data, /entries must run newest first/);
});

test('sources need https addresses and a date', async () => {
  const data = await fresh();
  data.sources.sources[0].url = 'http://example.com/';
  delete data.sources.sources[1].date;
  delete data.sources.sources[1].accessed;
  expectError(data, /url must be an https:\/\/ address/);
  expectError(data, /needs a date/);
});

test('siteOf groups subdomains under one publisher', () => {
  assert.equal(siteOf('https://code.claude.com/docs/en/skills'), 'claude.com');
  assert.equal(siteOf('https://platform.claude.com/docs'), 'claude.com');
  assert.equal(siteOf('https://www.thoughtworks.com/radar'), 'thoughtworks.com');
  assert.equal(siteOf('https://zmievsa.org/posts/x/'), 'zmievsa.org');
  assert.equal(siteOf('not a url'), '');
});

test('every workflow has a first placement that matches where it sits now', async () => {
  const data = await fresh();
  for (const w of data.workflows.workflows) {
    assert.ok(workflow(data, w.id).history.length >= 1, w.id);
    assert.equal(w.history.at(-1).stage, w.stage, w.id);
  }
});
