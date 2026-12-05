import assert from 'node:assert/strict';
import { test } from 'node:test';

import { makeCiter } from '../src/cite.mjs';
import { STAGES, STAGE_RANGE, colorAt, gradientStops, stageColor, stageOf, vitalityAt, weightAt, widthAt } from '../src/color.mjs';
import { feedTimestamp, isDate, isFullDate, longDate, parseDate, shortDate, sortKey } from '../src/dates.mjs';
import { esc, html, prose, raw, typo } from '../src/html.mjs';
import { strip } from '../src/strip.mjs';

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

test('type is thinnest when dead and heaviest in mid-life', () => {
  assert.ok(weightAt(0) < weightAt(30) && weightAt(30) < weightAt(62));
  assert.ok(weightAt(62) > weightAt(100));
  for (let pos = 0; pos <= 100; pos += 1) {
    assert.ok(weightAt(pos) >= 100 && weightAt(pos) <= 900);
    assert.ok(widthAt(pos) >= 62 && widthAt(pos) <= 125);
    assert.ok(vitalityAt(pos) >= 0 && vitalityAt(pos) <= 1);
  }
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

test('the strip draws one line per workflow and links each stage', () => {
  const workflows = [
    { id: 'one', name: 'One & only', stage: 'dead', pos: 10 },
    { id: 'two', name: 'Two', stage: 'alive', pos: 60 },
  ];
  for (const shape of ['wide', 'narrow']) {
    const svg = strip(workflows, { shape });
    assert.equal(svg.split('class="strip-tick"').length - 1, 2);
    assert.ok(svg.includes('href="#one"') && svg.includes('href="#alive"'));
    assert.ok(svg.includes('One &amp; only: Dead'));
    assert.doesNotMatch(svg, /NaN|undefined/);
  }
});
