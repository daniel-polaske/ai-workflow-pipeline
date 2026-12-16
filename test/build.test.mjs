// The built site: every page is there, every link resolves, every statement is cited.

import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

import { checkLinks, render } from '../build.mjs';
import { changeLabel } from '../src/changes.mjs';
import { STAGE_ACTION } from '../src/color.mjs';
import { derivedCredit, digestLines, independence, isTheirs, shownDigest, sourceCredit } from '../src/digest.mjs';
import { esc, prose } from '../src/html.mjs';
import { loadData } from '../src/load.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const site = await render({ root, siteUrl: '' });
const data = await loadData(root);
const page = (file) => String(site.files.get(file));

test('the site builds without errors', () => {
  assert.deepEqual(site.errors, []);
  for (const file of ['index.html', 'start/index.html', 'models/index.html', 'log/index.html', 'sources/index.html', '404.html', 'feed.xml', '_headers', 'robots.txt', 'favicon.svg']) {
    assert.ok(site.files.has(file), `${file} is missing`);
  }
});

test('every workflow appears once on the timeline, with a cited verdict', () => {
  const html = page('index.html');
  for (const w of data.workflows.workflows) {
    const starts = html.split(`<article class="wf" id="${w.id}"`).length - 1;
    assert.equal(starts, 1, `${w.id} should appear exactly once`);
    const article = html.slice(html.indexOf(`<article class="wf" id="${w.id}"`)).split('</article>')[0];
    assert.match(article, /class="wf-verdict">[\s\S]*?class="cite"/, `${w.id} has no cited verdict`);
    const cites = article.split('class="cite"').length - 1;
    assert.ok(cites >= 1 + w.evidence.length, `${w.id}: every evidence item should carry a citation`);
  }
});

test('every call highlights the name of its workflow, and nothing else is highlighted', () => {
  const html = page('index.html');
  for (const w of data.workflows.workflows) {
    const article = html.slice(html.indexOf(`<article class="wf" id="${w.id}"`)).split('</article>')[0];
    const call = article.slice(article.indexOf('<p class="wf-verdict">')).split('</p>')[0];
    const marks = [...call.matchAll(/<mark>([^<]+)<\/mark>/g)].map((m) => m[1]);
    assert.equal(marks.length, 1, `${w.id}: one highlighted phrase in the call`);
    assert.equal(article.split('<mark>').length - 1, 1, `${w.id}: nothing else in the entry is highlighted`);
    assert.ok(call.indexOf('</span>') < call.indexOf('<mark>'), `${w.id}: the label that opens the line stays outside the highlight`);
  }
  // The brackets that mark the name in the data never reach a reader.
  for (const [file, content] of site.files) {
    if (!/\.(html|xml)$/.test(file)) continue;
    assert.ok(!/\[\[|\]\]/.test(String(content)), `${file} shows double square brackets`);
  }
});

test('every entry says what to do before it says why', () => {
  const html = page('index.html');
  for (const w of data.workflows.workflows) {
    const article = html.slice(html.indexOf(`<article class="wf" id="${w.id}"`)).split('</article>')[0];
    const todo = article.indexOf('<p class="wf-do"><span class="lead">What to do.</span>');
    const why = article.indexOf('<p class="wf-verdict">');
    const evidence = article.indexOf('<details class="wf-more">');
    assert.ok(todo > 0 && todo < why && why < evidence, `${w.id}: what to do, then the call, then the evidence`);
  }
});

test('the front page sends a newcomer to the guide, then names the timeline, the model digest and the daily log, right under its headline', () => {
  const html = page('index.html');
  const hero = html.slice(html.indexOf('<section class="hero"'), html.indexOf('<section class="strip"'));
  assert.ok(hero.indexOf('</h1>') > 0 && hero.indexOf('</h1>') < hero.indexOf('<nav class="areas"'), 'the areas follow the headline, before the drawing');
  const areas = [...hero.matchAll(/<li><a href="([^"]+)"><span class="lead">([^<]+)\.<\/span> ([^<]+)<\/a><\/li>/g)].map((m) => ({ href: m[1], name: m[2], text: m[3] }));
  assert.deepEqual(
    areas.map((area) => [area.name, area.href]),
    [
      ['Start here', 'start/'],
      ['Timeline', '#workflows'],
      ['Models', 'models/'],
      ['Daily log', 'log/'],
    ],
  );
  assert.ok(areas[1].text.includes(`${data.workflows.workflows.length} workflows`));
  assert.ok(areas[2].text.includes(`${data.models.models.length} models`));
  assert.ok(html.includes('<div class="tl-wrap" id="workflows">'), 'the timeline line needs somewhere to land');
  // The other pages do not repeat it: each is one area, with the navigation bar at hand.
  for (const file of ['start/index.html', 'models/index.html', 'log/index.html', 'sources/index.html']) assert.ok(!page(file).includes('class="areas"'), file);
});

test('the guide for newcomers says what the site is for, how to read it, how to act on it and how to keep up', () => {
  const html = page('start/index.html');
  const main = html.slice(html.indexOf('<main'), html.indexOf('</main>'));
  assert.match(main, /<h1>Start here<\/h1>/);
  const headings = [...main.matchAll(/<h2>([^<]+)<\/h2>/g)].map((m) => m[1]);
  assert.deepEqual(headings, ['What this is for', 'How it works', 'How to act on it', 'How to keep up', 'Words you will meet']);
  // How it works: the four stages with what to do in each, and the four levels of confidence.
  for (const stage of ['dead', 'dying', 'alive', 'born']) {
    assert.ok(main.includes(`<a href="../#${stage}">`), `the ${stage} list is linked`);
    assert.ok(main.includes(`<strong>${STAGE_ACTION[stage]}.</strong>`), `the action for ${stage} is given`);
  }
  for (const label of ['Settled', 'Likely', 'Contested', 'Early signal']) assert.ok(main.includes(`<dt>${label}</dt>`), label);
  // How to act: four steps, one for each stage, in order.
  const act = main.slice(main.indexOf('<h2>How to act on it</h2>'), main.indexOf('<h2>How to keep up</h2>'));
  const steps = [...act.matchAll(/<li><strong>([^<]+)<\/strong>/g)].map((m) => m[1]);
  assert.equal(steps.length, 4);
  assert.match(steps[0], /^Stop/);
  assert.match(steps[1], /^Wind down/);
  assert.match(steps[3], /^Try/);
  assert.ok(act.includes(`${data.workflows.workflows.filter((w) => w.stage === 'dead').length} entr`), 'the dead list is counted from the data');
  // How to keep up: a daily routine, a weekly one, and one for each model release.
  const keep = main.slice(main.indexOf('<h2>How to keep up</h2>'), main.indexOf('<h2>Words you will meet</h2>'));
  for (const lead of ['Every day, two minutes.', 'Every week, fifteen minutes.', 'At every model release.']) assert.ok(keep.includes(`<strong>${lead}</strong>`), lead);
  assert.ok(keep.includes('href="../#today"') && keep.includes('href="../log/"') && keep.includes('href="../feed.xml"'));
  // It points at real entries, and at the parts of the site it describes.
  for (const id of ['small-eval-set', 'reaudit-each-release']) assert.ok(main.includes(`href="../#${id}"`), id);
  for (const href of ['../', '../models/', '../log/', '../sources/#watchlist']) assert.ok(main.includes(`href="${href}"`), href);
});

test('every page offers the guide for newcomers first in its navigation', () => {
  for (const [file, content] of site.files) {
    if (!file.endsWith('.html')) continue;
    const nav = String(content).match(/<nav class="site-nav"[^>]*>([\s\S]*?)<\/nav>/)[1];
    const labels = [...nav.matchAll(/<a [^>]*>([^<]+)<\/a>/g)].map((m) => m[1]);
    assert.deepEqual(labels, ['Start here', 'Timeline', 'Models', 'Daily log', 'Sources and method'], file);
  }
  assert.match(page('start/index.html'), /<a href="\.\/" aria-current="page">Start here<\/a>|<a href="[^"]*" aria-current="page">Start here<\/a>/);
});

test('the timeline runs from dead to being born', () => {
  const html = page('index.html');
  const at = ['dead', 'dying', 'alive', 'born'].map((s) => html.indexOf(`<section class="stage" id="${s}"`));
  assert.ok(at.every((i) => i > 0));
  assert.deepEqual([...at].sort((a, b) => a - b), at);
  const ids = [...html.matchAll(/<article class="wf" id="([^"]+)"/g)].map((m) => m[1]);
  const positions = ids.map((id) => data.workflows.workflows.find((w) => w.id === id).pos);
  assert.deepEqual([...positions].sort((a, b) => a - b), positions, 'entries should be in position order');
});

test('every model appears, with the advice the digest publishes for it', () => {
  const html = page('models/index.html');
  const shown = shownDigest(data.models);
  assert.equal(shown.models.length, data.models.models.length);
  for (const m of shown.models) {
    assert.equal(html.split(`<article class="model" id="m-${m.id}">`).length - 1, 1, `${m.id} should appear exactly once`);
    const article = html.slice(html.indexOf(`id="m-${m.id}"`)).split('</article>')[0];
    assert.ok(article.includes(`<h3>${m.name}</h3>`), m.id);
    // A heading stands over its lines, and goes when none of them is published.
    assert.equal(article.includes('<h4>Use it for</h4>'), m.use.length > 0, `${m.id}: "Use it for"`);
    assert.equal(article.includes('<h4>Not for</h4>'), m.avoid.length > 0, `${m.id}: "Not for"`);
    assert.equal(article.split('class="cite"').length - 1, m.use.length + m.avoid.length + (m.tip ? 1 : 0), `${m.id}: every line carries a citation`);
    assert.ok(article.includes(`>Its figures on ${data.models.attribution.name}</a>`), `${m.id}: no link to its figures on their site`);
  }
  assert.ok(html.includes(data.models.attribution.url), 'the digest must credit its source');
});

// ---- Artificial Analysis: what is published, and how it is credited ---------------
//
// The digest is based on their data, and their terms set both. These tests
// hold the pages and the feed to the wording, and to the switches in
// data/models.json. README.md, under "Their terms", says where each comes from.

const credit = data.models.attribution;
const withPublish = (publish) => {
  const changed = structuredClone(data);
  changed.models.publish = publish;
  return render({ root, siteUrl: '', data: changed });
};
const htmlFiles = (built) => [...built.files].filter(([file]) => file.endsWith('.html')).map(([file, content]) => [file, String(content)]);
/** A statement as it reaches a page: typographic punctuation, then escaped. */
const onPage = (text) => String(prose(text));
/** How many citations the sources page counts for a source: none when it is not listed there. */
const citedTimes = (built, id) => Number(String(built.files.get('sources/index.html')).match(new RegExp(`<li id="s-${id}">.*?Cited (\\d+) times?\\.`))?.[1] ?? 0);

test('the credit is worded as their terms ask', () => {
  assert.equal(derivedCredit(credit), 'Based on data from Artificial Analysis');
  assert.equal(sourceCredit(credit), 'Source: Artificial Analysis (artificialanalysis.ai)');
  assert.equal(
    independence(data.site, credit),
    `The model digest is an independent reading by ${data.site.maintainer.name}, not by Artificial Analysis, and does not represent their views or endorsement.`,
  );
});

test('wherever the digest appears, it is credited and said to be this site\'s work, not theirs', () => {
  const linked = `Based on data from <a href="${credit.url}">${credit.name}</a>`;
  const models = page('models/index.html');
  const byline = models.slice(models.indexOf('<p class="byline">')).split('</p>')[0];
  assert.ok(byline.startsWith(`<p class="byline">${linked}.`), 'the models page opens its byline with the credit');
  assert.ok(byline.includes(esc(independence(data.site, credit, 'This digest'))), 'the models page says whose work the digest is');
  const home = page('index.html');
  const picks = home.slice(home.indexOf('<section class="digest" id="picks">')).split('</section>')[0];
  assert.ok(picks.includes(`<p class="byline">${linked},`), 'the picks on the front page carry the credit');
  // The footer says it on every page, so a reading in the log or a pick on the front page is never without it.
  for (const [file, content] of htmlFiles(site)) {
    const foot = content.slice(content.indexOf('<footer class="site-foot">')).split('</footer>')[0];
    assert.ok(foot.includes(`The model digest is based on data from <a href="${credit.url}">${credit.name}</a>.`), `${file}: the footer credits them`);
    assert.ok(foot.includes(esc(independence(data.site, credit, 'It'))), `${file}: the footer says whose work the digest is`);
  }
});

test('a citation of one of their pages is given in the words their terms ask for, after any other source', () => {
  const theirPages = new Set(data.sources.sources.filter((s) => isTheirs(s, credit)).map((s) => s.url));
  assert.ok(theirPages.size > 0);
  // The credit is itself a link to their site; the pages cited under it follow it.
  const opening = `<a href="${credit.url}">${sourceCredit(credit)}</a>: `;
  const linksIn = (markup) => [...markup.matchAll(/<a href="([^"]+)"/g)].map((match) => match[1]);
  let seen = 0;
  for (const [file, content] of htmlFiles(site)) {
    for (const [span] of content.matchAll(/<span class="cite">\(.*?\)<\/span>/g)) {
      const parts = span.split(opening);
      if (parts.length === 1) {
        assert.ok(!linksIn(span).some((url) => theirPages.has(url)), `${file}: one of their pages is cited without their credit: ${span}`);
        continue;
      }
      seen += 1;
      assert.equal(parts.length, 2, `${file}: their pages are cited under one credit: ${span}`);
      const [before, after] = parts;
      assert.ok(!linksIn(before).some((url) => theirPages.has(url)), `${file}: one of their pages is cited ahead of the credit: ${span}`);
      const under = linksIn(after);
      assert.ok(under.length > 0 && under.every((url) => theirPages.has(url)), `${file}: only their pages follow the credit: ${span}`);
    }
  }
  assert.ok(seen > 0, 'the pages cite them somewhere');
});

test('the feed carries the credit: once for the whole, and with each reading that changes the digest', () => {
  const xml = page('feed.xml');
  assert.ok(xml.includes(`<rights>${esc(`The model digest: ${derivedCredit(credit)}. ${independence(data.site, credit, 'It')}`)}</rights>`));
  const inEntry = esc(`<p>Based on data from <a href="${credit.url}">${credit.name}</a>. ${esc(independence(data.site, credit))}</p>`);
  const entries = xml.split('<entry>').slice(1);
  const listed = data.changelog.entries.slice(0, entries.length);
  assert.ok(listed.some((entry) => (entry.items ?? []).some((item) => item.type === 'model')), 'the feed has a reading about the digest to check');
  listed.forEach((entry, i) => {
    const aboutDigest = (entry.items ?? []).some((item) => item.type === 'model');
    assert.equal(entries[i].includes(inEntry), aboutDigest, `${entry.date}: the credit goes with a reading about the digest, and only with one`);
  });
  // Their pages are cited there in the same words as on the pages.
  const cited = listed.flatMap((entry) => entry.items ?? []).flatMap((item) => item.sources).map((id) => data.sources.sources.find((s) => s.id === id));
  assert.ok(cited.some((s) => isTheirs(s, credit)));
  assert.ok(xml.includes(esc(`<a href="${credit.url}">${sourceCredit(credit)}</a>: `)));
});

test('the repository says that its license does not cover the digest', async () => {
  // The data file is public for as long as the repository is, so the credit and the limit travel with it.
  const notice = (await readFile(path.join(root, 'NOTICE'), 'utf8')).replace(/\s+/g, ' ');
  assert.ok(notice.includes('data/models.json'));
  assert.ok(notice.includes(`based on data from ${credit.name}`));
  assert.ok(notice.includes('The MIT license does not cover it'));
  assert.ok(notice.includes(`an independent reading by ${data.site.maintainer.name}, not by ${credit.name}, and does not represent their views or endorsement`));
  assert.ok(data.models.notice.startsWith(`${derivedCredit(credit)}.`));
  assert.ok(data.models.notice.includes(`by ${data.site.maintainer.name}, not by ${credit.name}`));
  assert.ok(data.models.notice.includes('does not cover this file'));
});

test('the levels are published only while the data switches them on', async () => {
  const off = await withPublish({ levels: false, ranks: true });
  const on = await withPublish({ levels: true, ranks: true });
  assert.deepEqual([off.errors, on.errors], [[], []]);
  const marks = ['<h2>Levels at a glance</h2>', '<section class="levels-table">', '<dl class="levels">', 'What the levels mean'];
  const labels = Object.values(data.models.scales).map((scale) => `<dt>${scale.label}</dt>`);
  for (const [file, content] of htmlFiles(off)) {
    for (const mark of marks) assert.ok(!content.includes(mark), `${file} shows ${mark} with the levels switched off`);
  }
  const hidden = String(off.files.get('models/index.html'));
  for (const label of labels) assert.ok(!hidden.includes(label), `the models page shows ${label} with the levels switched off`);
  for (const scale of Object.values(data.models.scales)) assert.ok(!hidden.includes(onPage(scale.rule)), 'the rule behind a level is part of the levels');
  assert.ok(!String(off.files.get('start/index.html')).includes('The model digest marks them'), 'the guide does not promise a level the digest does not show');

  const shown = String(on.files.get('models/index.html'));
  for (const mark of marks) assert.ok(shown.includes(mark), `${mark} is missing with the levels switched on`);
  const table = shown.slice(shown.indexOf('<section class="levels-table">')).split('</table>')[0];
  assert.equal(table.split('<tr><th scope="row">').length - 1, data.models.models.length, 'one row for each model');
  assert.equal(shown.split('<dl class="levels">').length - 1, data.models.models.length, 'each model lists its levels');
  assert.ok(String(on.files.get('start/index.html')).includes('The model digest marks them'));
  // Either way, every model is still there, with the link to its figures on their site.
  for (const built of [off, on]) assert.equal(String(built.files.get('models/index.html')).split('<article class="model"').length - 1, data.models.models.length);
  // The sources page counts what is on the pages: the citation under a rule goes when the rule does.
  const underRules = new Map();
  for (const scale of Object.values(data.models.scales)) underRules.set(scale.source, (underRules.get(scale.source) ?? 0) + 1);
  for (const [id, times] of underRules) assert.equal(citedTimes(on, id) - citedTimes(off, id), times, `${id}: citations counted with the levels switched off`);
});

test('a line that gives a model\'s rank is published only while the data switches ranks on', async () => {
  const ranked = digestLines(data.models).filter(({ line }) => line.rank === true);
  const others = digestLines(data.models).filter(({ line }) => line.rank !== true);
  assert.ok(ranked.length > 0 && others.length > 0);
  const off = await withPublish({ levels: true, ranks: false });
  const on = await withPublish({ levels: true, ranks: true });
  assert.deepEqual([off.errors, on.errors], [[], []]);
  const everything = (built) => [...built.files].filter(([file]) => /\.(html|xml)$/.test(file)).map(([, content]) => String(content)).join('\n');
  const withheld = everything(off);
  const published = everything(on);
  for (const { where, text } of ranked) {
    assert.ok(!withheld.includes(onPage(text)), `${where} is on a page with ranks switched off`);
    assert.ok(published.includes(onPage(text)), `${where} is missing with ranks switched on`);
  }
  for (const { where, text } of others) assert.ok(withheld.includes(onPage(text)), `${where} went missing with ranks switched off`);
  // A pick goes with its reason: the job is not left on the page without one.
  const home = String(off.files.get('index.html'));
  for (const pick of data.models.picks.filter((p) => p.rank === true)) assert.ok(!home.includes(`<dt>${onPage(pick.job)}</dt>`), `"${pick.job}" is listed without its reason`);
  // A withheld line is not counted as a citation on the sources page.
  const inRankLines = new Map();
  for (const { line } of ranked) for (const id of line.sources) inRankLines.set(id, (inRankLines.get(id) ?? 0) + 1);
  for (const [id, times] of inRankLines) assert.equal(citedTimes(on, id) - citedTimes(off, id), times, `${id}: citations counted with ranks switched off`);
});

test('pages carry no inline styles or scripts, so the content security policy can stay strict', () => {
  for (const [file, content] of site.files) {
    if (!file.endsWith('.html')) continue;
    assert.doesNotMatch(String(content), /\sstyle="/, `${file} has an inline style`);
    assert.doesNotMatch(String(content), /<script(?![^>]*\ssrc=)/, `${file} has an inline script`);
    assert.doesNotMatch(String(content), /\son[a-z]+="/, `${file} has an inline event handler`);
  }
  assert.match(page('_headers'), /Content-Security-Policy: default-src 'none'/);
});

test('external links are https and internal links resolve', () => {
  for (const [file, content] of site.files) {
    if (!file.endsWith('.html')) continue;
    for (const match of String(content).matchAll(/href="(http[^"]*)"/g)) {
      assert.ok(match[1].startsWith('https://'), `${file} links to ${match[1]}`);
    }
  }
  assert.deepEqual(checkLinks(site.files), []);
});

test('the link checker notices a dead link and a missing anchor', () => {
  const files = new Map([
    ['index.html', '<a href="missing/">x</a> <a href="#nowhere">y</a> <a href="other.html#there">z</a> <p id="here"></p>'],
    ['other.html', '<p id="there"></p> <a href="./#here">back</a> <a href="https://example.com/">out</a>'],
  ]);
  const problems = checkLinks(files);
  assert.equal(problems.length, 2);
  assert.match(problems[0], /missing\//);
  assert.match(problems[1], /#nowhere/);
});

test('the feed lists every reading', () => {
  const xml = page('feed.xml');
  assert.ok(xml.startsWith('<?xml version="1.0" encoding="utf-8"?>'));
  assert.equal(xml.split('<entry>').length - 1, Math.min(30, data.changelog.entries.length));
  assert.doesNotMatch(xml, /&(?!amp;|lt;|gt;|quot;|#39;)/, 'unescaped ampersand in the feed');
  assert.ok(xml.includes(`<updated>${data.changelog.entries[0].date}T12:00:00Z</updated>`));
});

test('every item in the daily log is labelled by what it did', () => {
  const log = page('log/index.html');
  const expected = new Map();
  for (const entry of data.changelog.entries) for (const item of entry.items ?? []) expected.set(changeLabel(item), (expected.get(changeLabel(item)) ?? 0) + 1);
  const shown = new Map();
  for (const match of log.matchAll(/<li class="chg"><span class="lead">([^<]+)\.<\/span>/g)) shown.set(match[1], (shown.get(match[1]) ?? 0) + 1);
  assert.deepEqual([...shown].sort(), [...expected].sort());
  assert.ok(!shown.has('Signal'));
  // The front page carries the latest reading under the same labels, and so does the feed.
  const home = page('index.html');
  const xml = page('feed.xml');
  for (const item of data.changelog.entries[0].items ?? []) {
    assert.ok(home.includes(`<span class="lead">${changeLabel(item)}.</span>`), `the front page lacks "${changeLabel(item)}"`);
    assert.ok(xml.includes(`&lt;strong&gt;${changeLabel(item)}.&lt;/strong&gt;`), `the feed lacks "${changeLabel(item)}"`);
  }
  assert.doesNotMatch(xml, /Signal\./);
});

test('a log item about an entry ends with what to do about that entry', () => {
  const log = page('log/index.html');
  const home = page('index.html');
  const byId = new Map(data.workflows.workflows.map((w) => [w.id, w]));
  const named = data.changelog.entries.flatMap((entry) => entry.items ?? []).filter((item) => item.workflow);
  assert.ok(named.length > 0);
  for (const item of named) {
    const w = byId.get(item.workflow);
    assert.ok(log.includes(`<span class="chg-entry">${STAGE_ACTION[w.stage]}: <a href="../#${w.id}">`), `the log gives no action for ${w.id}`);
  }
  for (const item of (data.changelog.entries[0].items ?? []).filter((item) => item.workflow)) {
    const w = byId.get(item.workflow);
    assert.ok(home.includes(`<span class="chg-entry">${STAGE_ACTION[w.stage]}: <a href="#${w.id}">`), `the front page gives no action for ${w.id}`);
  }
});

test('with a site address, pages get canonical links and a sitemap', async () => {
  const withUrl = await render({ root, siteUrl: 'https://example.pages.dev/' });
  assert.deepEqual(withUrl.errors, []);
  assert.match(String(withUrl.files.get('models/index.html')), /<link rel="canonical" href="https:\/\/example\.pages\.dev\/models\/">/);
  assert.match(String(withUrl.files.get('sitemap.xml')), /<loc>https:\/\/example\.pages\.dev\/log\/<\/loc>/);
  assert.match(String(withUrl.files.get('sitemap.xml')), /<loc>https:\/\/example\.pages\.dev\/start\/<\/loc>/);
  assert.match(String(withUrl.files.get('feed.xml')), /<link rel="self" href="https:\/\/example\.pages\.dev\/feed\.xml"\/>/);
});

test('the single-file preview is self-contained', async () => {
  const single = await render({ root, single: true, siteUrl: '' });
  assert.deepEqual(single.errors, []);
  assert.equal(single.files.size, 1);
  const html = String(single.files.get('index.html'));
  assert.ok(html.includes('data:font/woff2;base64,'));
  assert.doesNotMatch(html, /<link rel="stylesheet"/);
  for (const id of ['page-home', 'page-start', 'page-models', 'page-log', 'page-sources']) assert.ok(html.includes(`id="${id}"`), id);
  const ids = new Set([...html.matchAll(/\sid="([^"]+)"/g)].map((m) => m[1]));
  for (const match of html.matchAll(/href="#([^"]+)"/g)) assert.ok(ids.has(match[1]), `preview link #${match[1]} goes nowhere`);
});

test('the Worker configuration has what Cloudflare needs to publish and to preview', async () => {
  const text = await readFile(path.join(root, 'wrangler.jsonc'), 'utf8');
  const config = JSON.parse(text.replace(/^\s*\/\/.*$/gm, ''));
  const pkg = JSON.parse(await readFile(path.join(root, 'package.json'), 'utf8'));
  assert.equal(config.name, pkg.name, 'the Worker is named after the project');
  assert.equal(config.assets.directory, './dist', 'the Worker serves what the build writes');
  assert.equal(config.assets.not_found_handling, '404-page');
  assert.equal(config.main, undefined, 'static assets only: no Worker script');
  // `npx wrangler preview` stops with an error when this block is missing, even if it would be empty.
  assert.deepEqual(config.previews, {}, 'preview builds need a previews block');
});
