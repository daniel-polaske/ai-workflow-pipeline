import assert from 'node:assert/strict';
import { test } from 'node:test';

import { CHANGE_TYPES, NOTE_STANCES, changeLabel } from '../src/changes.mjs';
import { makeCiter } from '../src/cite.mjs';
import { STAGES, STAGE_RANGE, colorAt, gradientStops, stageColor, stageOf, vitalityAt } from '../src/color.mjs';
import { feedTimestamp, isDate, isFullDate, longDate, parseDate, shortDate, sortKey } from '../src/dates.mjs';
import { esc, html, markedProse, prose, raw, typo } from '../src/html.mjs';
import { strip, stripStages } from '../src/strip.mjs';

test('dates parse at three precisions and reject impossible ones', () => {
  assert.deepEqual(parseDate('2026'), { year: 2026, month: null, day: null });
  assert.deepEqual(parseDate('2026-11'), { year: 2026, month: 11, day: null });
  assert.deepEqual(parseDate('2026-12-04'), { year: 2026, month: 12, day: 4 });
  for (const bad of ['2026-13', '2026-02-30', '26-01-01', 'Dec 4', '', undefined]) assert.equal(isDate(bad), false, String(bad));
  assert.equal(isFullDate('2026-12'), false);
  assert.equal(isFullDate('2026-12-04'), true);
});

test('dates format for readers', () => {
  assert.equal(shortDate('2026-12-04'), 'Dec 4, 2026');
  assert.equal(shortDate('2026-11'), 'Nov 2026');
  assert.equal(shortDate('2026'), '2026');
  assert.equal(longDate('2026-12-04'), 'Friday, December 4, 2026');
  assert.equal(longDate('2026-11'), 'November 2026');
  assert.equal(feedTimestamp('2026-12-04'), '2026-12-04T12:00:00Z');
  assert.ok(sortKey('2026-11') < sortKey('2026-11-02'));
});

test('templates escape by default', () => {
  assert.equal(esc('<a href="x">&</a>'), '&lt;a href=&quot;x&quot;&gt;&amp;&lt;/a&gt;');
  assert.equal(String(html`<p>${'<b>'}${raw('<i>ok</i>')}${[html`<u>${'&'}</u>`, 'x']}${null}${false}</p>`), '<p>&lt;b&gt;<i>ok</i><u>&amp;</u>x</p>');
});

test('a phrase in double square brackets is highlighted, and everything is still escaped', () => {
  assert.equal(String(markedProse('The creator of the [[Ralph loop]] has moved on.')), 'The creator of the <mark>Ralph loop</mark> has moved on.');
  assert.equal(String(markedProse('[[Tests & data]] are <fine>')), '<mark>Tests &amp; data</mark> are &lt;fine&gt;');
  assert.equal(String(markedProse("[[Last year's \"factories\"]] constrain this year's.")), '<mark>Last year’s “factories”</mark> constrain this year’s.');
  assert.equal(String(markedProse('No mark here.')), 'No mark here.');
  assert.equal(String(prose('[[Left alone]] outside a call')), '[[Left alone]] outside a call');
});

test('prose gets typographic quotes', () => {
  assert.equal(typo('"Think step by step", "don\'t be lazy".'), '“Think step by step”, “don’t be lazy”.');
  assert.equal(typo("Zmiev's essay (the 'take')"), 'Zmiev’s essay (the ‘take’)');
  assert.equal(String(prose('a < b')), 'a &lt; b');
});

test('stages tile the scale and colors are valid hex', () => {
  assert.equal(stageOf(0), 'dead');
  assert.equal(stageOf(24), 'dead');
  assert.equal(stageOf(25), 'dying');
  assert.equal(stageOf(49), 'dying');
  assert.equal(stageOf(50), 'alive');
  assert.equal(stageOf(75), 'born');
  assert.equal(stageOf(100), 'born');
  for (const stage of STAGES) {
    const [from, to] = STAGE_RANGE[stage];
    assert.equal(stageOf(from), stage);
    assert.equal(stageOf(to - 1), stage);
    for (const mode of ['light', 'dark']) assert.match(stageColor(stage, mode), /^#[0-9a-f]{6}$/);
  }
  for (let pos = 0; pos <= 100; pos += 5) assert.match(colorAt(pos), /^#[0-9a-f]{6}$/);
  assert.equal(gradientStops('dark', 21).length, 21);
});

test('the lifecycle curve is low at both ends and crests in mid-life', () => {
  for (let pos = 0; pos <= 100; pos += 1) assert.ok(vitalityAt(pos) >= 0 && vitalityAt(pos) <= 1);
  assert.ok(vitalityAt(62) > vitalityAt(10) && vitalityAt(62) > vitalityAt(100));
});

test('a log item is labelled by what it did, and a note by which way it points', () => {
  assert.equal(changeLabel({ type: 'moved' }), 'Moved');
  assert.equal(changeLabel({ type: 'new' }), 'New');
  assert.equal(changeLabel({ type: 'retired' }), 'Retired');
  assert.equal(changeLabel({ type: 'confidence' }), 'Confidence');
  assert.equal(changeLabel({ type: 'model' }), 'Models');
  assert.equal(changeLabel({ type: 'correction' }), 'Correction');
  assert.equal(changeLabel({ type: 'note', workflow: 'x', stance: 'for' }), 'Supports the call');
  assert.equal(changeLabel({ type: 'note', workflow: 'x', stance: 'against' }), 'Against the call');
  assert.equal(changeLabel({ type: 'note', workflow: 'x', stance: 'both' }), 'Cuts both ways');
  assert.equal(changeLabel({ type: 'note', workflow: 'x', stance: 'context' }), 'Context');
  // A note that bears on no entry, or one written before notes had a stance.
  assert.equal(changeLabel({ type: 'note' }), 'Noted');
  assert.equal(changeLabel({ type: 'note', workflow: 'x' }), 'Noted');
  // Nothing in the vocabulary is left without a label, and no two share one.
  const labels = [...CHANGE_TYPES.filter((type) => type !== 'note').map((type) => changeLabel({ type })), ...NOTE_STANCES.map((stance) => changeLabel({ type: 'note', stance })), changeLabel({ type: 'note' })];
  for (const label of labels) assert.ok(typeof label === 'string' && label.length > 0);
  assert.equal(new Set(labels).size, labels.length);
  assert.ok(!labels.includes('Signal'), '"Signal" said nothing about what an item did');
});

test('citations name the source and its date, and link to it', () => {
  const { cite } = makeCiter([
    { id: 'a', cite: 'Willison', title: 'A post', author: 'Simon Willison', publisher: 'simonwillison.net', date: '2026-11-24', url: 'https://example.com/a' },
    { id: 'b', cite: 'Some docs', title: 'Docs', publisher: 'Docs', accessed: '2026-12-04', url: 'https://example.com/b' },
  ]);
  const out = String(cite(['a', 'b']));
  assert.ok(out.includes('<a href="https://example.com/a" title="A post. Simon Willison. simonwillison.net">Willison, Nov 24, 2026</a>'));
  assert.ok(out.includes('>Some docs, read Dec 4, 2026</a>'));
  assert.equal(String(cite([])), '');
  assert.throws(() => cite(['missing']), /Unknown source/);
});

test('pages of a publisher whose terms set the wording are cited under its credit, after the other sources', () => {
  const sources = [
    { id: 'a', cite: 'Willison', title: 'A post', author: 'Simon Willison', publisher: 'simonwillison.net', date: '2026-11-24', url: 'https://example.com/a' },
    { id: 'board', cite: 'Bench Co leaderboard', title: 'Leaderboard', publisher: 'Bench Co', accessed: '2026-12-04', url: 'https://bench.example/leaderboards' },
    { id: 'model', cite: 'Bench Co: Alpha 1', title: 'Alpha 1: model page', publisher: 'Bench Co', accessed: '2026-12-05', url: 'https://www.bench.example/models/alpha-1' },
    { id: 'bare', cite: 'Bench Co', title: 'Home', publisher: 'Bench Co', accessed: '2026-12-06', url: 'https://data.bench.example/' },
    { id: 'lookalike', cite: 'Not Bench', title: 'Another site', publisher: 'Someone else', date: '2026-12-01', url: 'https://notbench.example/' },
  ];
  const credit = { name: 'Bench Co', url: 'https://bench.example/' };
  const { cite, list } = makeCiter(sources, { credit });
  const opening = '<a href="https://bench.example/">Source: Bench Co (bench.example)</a>: ';
  // Their name comes off the front of each page's short name, since the credit has just given it.
  assert.equal(
    String(cite(['board', 'a', 'model'])),
    ` <span class="cite">(<a href="https://example.com/a" title="A post. Simon Willison. simonwillison.net">Willison, Nov 24, 2026</a>; ${opening}` +
      '<a href="https://bench.example/leaderboards" title="Leaderboard. Bench Co">leaderboard, read Dec 4, 2026</a>; ' +
      '<a href="https://www.bench.example/models/alpha-1" title="Alpha 1: model page. Bench Co">Alpha 1, read Dec 5, 2026</a>)</span>',
  );
  // A page with no name of its own is cited by its date, and a subdomain of their site is theirs.
  assert.equal(list(['bare'], { titles: false }), `${opening}<a href="https://data.bench.example/">read Dec 6, 2026</a>`);
  // A site that only looks like theirs is cited like any other, and so is everything when no credit is set.
  assert.equal(list(['lookalike'], { titles: false }), '<a href="https://notbench.example/">Not Bench, Dec 1, 2026</a>');
  assert.equal(makeCiter(sources).list(['board'], { titles: false }), '<a href="https://bench.example/leaderboards">Bench Co leaderboard, read Dec 4, 2026</a>');
});

test('the strip draws one line per workflow, and the stage names under it link to each stage', () => {
  const workflows = [
    { id: 'one', name: 'One & only', stage: 'dead', pos: 10 },
    { id: 'two', name: 'Two', stage: 'alive', pos: 60 },
  ];
  for (const shape of ['wide', 'narrow']) {
    const svg = strip(workflows, { shape });
    assert.equal(svg.split('class="strip-tick"').length - 1, 2);
    assert.ok(svg.includes('href="#one"'));
    assert.ok(svg.includes('One &amp; only: Dead'));
    assert.doesNotMatch(svg, /NaN|undefined/);
    // The drawing holds no text of its own: text in a picture shrinks with the picture.
    assert.doesNotMatch(svg, /<text\b/);
  }
  const names = stripStages(workflows);
  assert.equal(names.split('<li>').length - 1, 4);
  for (const stage of STAGES) assert.ok(names.includes(`href="#${stage}"`));
  assert.ok(names.includes('<span class="strip-stage-name">Dead</span> <span class="strip-stage-note">1 to stop</span>'));
  assert.ok(names.includes('<span class="strip-stage-name">Being born</span> <span class="strip-stage-note">0 to try</span>'));
  assert.equal(stripStages(workflows, { href: (id) => `/x#${id}` }).split('href="/x#').length - 1, 4);
});
