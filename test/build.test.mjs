// The built site: every page is there, every link resolves, every statement is cited.

import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

import { checkLinks, render } from '../build.mjs';
import { changeLabel } from '../src/changes.mjs';
import { STAGE_ACTION } from '../src/color.mjs';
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

test('every model appears with what to use it for and what not to', () => {
  const html = page('models/index.html');
  for (const m of data.models.models) {
    const article = html.slice(html.indexOf(`id="m-${m.id}"`)).split('</article>')[0];
    assert.ok(article.includes('Use it for') && article.includes('Not for'), m.id);
    assert.ok(article.split('class="cite"').length - 1 >= m.use.length + m.avoid.length, `${m.id}: uncited advice`);
  }
  assert.ok(html.includes(data.models.attribution.url), 'the digest must credit its source');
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
