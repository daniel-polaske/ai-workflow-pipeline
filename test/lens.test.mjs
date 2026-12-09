// The lens on the overview strip: its arithmetic, and the markup it needs.
//
// The page script is written for browsers. Loaded here, where there is no
// document, it hands over the lens arithmetic on globalThis and stops.

import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

import { render } from '../build.mjs';
import { loadData } from '../src/load.mjs';
import { strip } from '../src/strip.mjs';
import { validate } from '../src/validate.mjs';
import '../src/client.js';

const { warp, unwarp, stretch } = globalThis.stripLens;
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const data = await loadData(root);
const close = (a, b, slack = 1e-9) => Math.abs(a - b) <= slack;

test('the lens leaves alone everything that is not under the glass', () => {
  // focus 50, reaching 16 each way, magnifying 4 times
  for (const x of [0, 10, 33.9, 34, 66, 66.1, 90, 100]) {
    assert.equal(warp(x, 50, 16, 16, 4), x, `position ${x} should not move`);
    assert.equal(stretch(x, 50, 16, 16, 4), 1);
  }
  assert.equal(warp(50, 50, 16, 16, 4), 50, 'the focus stays where it is');
  // no magnification, no lens
  for (const x of [40, 49, 50, 51, 60]) assert.equal(warp(x, 50, 16, 16, 1), x);
});

test('under the glass, positions spread out from the focus and keep their order', () => {
  let previous = -Infinity;
  for (let x = 30; x <= 70; x += 0.25) {
    const at = warp(x, 50, 16, 16, 4);
    assert.ok(at > previous, `order broken at ${x}`);
    assert.ok(at >= 34 - 1e-9 && at <= 66 + 1e-9 ? x >= 34 && x <= 66 : at === x, `${x} left the glass or moved outside it`);
    if (x > 34 && x < 66 && x !== 50) assert.ok(Math.abs(at - 50) > Math.abs(x - 50), `${x} should move away from the focus`);
    previous = at;
  }
});

test('the magnification is the stated power at the focus and falls away toward the rims', () => {
  const slope = (x) => (warp(x + 1e-5, 50, 16, 16, 4) - warp(x - 1e-5, 50, 16, 16, 4)) / 2e-5;
  assert.ok(close(slope(50.001), 4, 0.01));
  assert.ok(close(stretch(50, 50, 16, 16, 4), 4));
  assert.ok(close(slope(65.99), 1 / 4, 0.01), 'packed four times tighter at the rim');
  for (const x of [38, 44, 49, 53, 60, 65]) assert.ok(close(slope(x), stretch(x, 50, 16, 16, 4), 1e-4), `stretch disagrees with warp at ${x}`);
  assert.ok(stretch(52, 50, 16, 16, 4) > stretch(58, 50, 16, 16, 4));
});

test('a drawn position can be traced back to where it came from', () => {
  for (const [focus, left, right] of [[50, 16, 16], [95, 16, 5], [8, 8, 16], [0, 0, 16]]) {
    for (let x = 0; x <= 100; x += 0.5) {
      assert.ok(close(unwarp(warp(x, focus, left, right, 4), focus, left, right, 4), x, 1e-9), `${x} with the focus at ${focus}`);
    }
  }
});

test('at an end of the strip the lens reaches only as far as there is strip', () => {
  // focus at 95: 16 to the left, 5 to the right, as the page script clips it
  assert.equal(warp(100, 95, 16, 5, 4), 100, 'the end of the strip does not move');
  assert.ok(warp(97, 95, 16, 5, 4) > 97 && warp(97, 95, 16, 5, 4) < 100);
  assert.ok(warp(90, 95, 16, 5, 4) < 90 && warp(90, 95, 16, 5, 4) > 79);
  // focus at the very start: nothing to the left to move
  assert.equal(warp(0, 0, 0, 16, 4), 0);
  assert.ok(warp(3, 0, 0, 16, 4) > 3);
});

test('no two workflows change places under the lens, wherever it is', () => {
  const positions = data.workflows.workflows.map((w) => w.pos).sort((a, b) => a - b);
  for (let focus = 0; focus <= 100; focus += 1) {
    const left = Math.min(16, focus);
    const right = Math.min(16, 100 - focus);
    const drawn = positions.map((p) => warp(p, focus, left, right, 4));
    for (let i = 1; i < drawn.length; i += 1) {
      assert.ok(drawn[i] >= drawn[i - 1], `positions ${positions[i - 1]} and ${positions[i]} swapped with the lens at ${focus}`);
      if (positions[i] > positions[i - 1]) assert.ok(drawn[i] > drawn[i - 1], `positions ${positions[i - 1]} and ${positions[i]} merged with the lens at ${focus}`);
    }
  }
});

test('the strip drawing carries what the lens needs', () => {
  const workflows = [
    { id: 'one', name: 'One', stage: 'dead', pos: 10 },
    { id: 'two', name: 'Two', stage: 'alive', pos: 60 },
  ];
  for (const shape of ['wide', 'narrow']) {
    const svg = strip(workflows, { shape });
    const plot = svg.match(/data-plot="([^"]+)"/)[1].split(' ').map(Number);
    assert.equal(plot.length, 5);
    const [x0, x1, top, base, grip] = plot;
    assert.ok(x0 < x1 && top < base && base < grip, `plot geometry out of order: ${plot}`);
    // each line says where it sits, and is drawn there
    for (const w of workflows) {
      const tick = svg.match(new RegExp(`href="#${w.id}"[^>]*data-pos="${w.pos}"[^>]*>.*?<line x1="([\\d.]+)"`))[1];
      assert.ok(close(Number(tick), x0 + (w.pos / 100) * (x1 - x0), 0.06), `${w.id} is drawn at ${tick}`);
    }
    // the curve is a run of straight pieces the page script can redraw
    const d = svg.match(/class="strip-area" d="([^"]+)"/)[1];
    assert.match(d, /^M[\d.]+,[\d.]+( L[\d.]+,[\d.]+)+ Z$/);
    // three boundaries, each in two pieces: over the curve, and below the baseline
    assert.equal(svg.split('class="strip-bound"').length - 1, 3);
    assert.equal(svg.split('class="strip-foot"').length - 1, 3);
    // the glass and the handle are there, with the glass switched off
    assert.match(svg, /<g class="strip-lens" opacity="0"><rect class="strip-glass"/);
    const knob = svg.match(/class="strip-knob" cx="([\d.]+)" cy="([\d.]+)" r="([\d.]+)"/).slice(1).map(Number);
    assert.equal(knob[0], x1, 'the handle starts at the newest end');
    assert.ok(knob[1] - knob[2] > base && knob[1] + knob[2] < grip, 'the handle hangs in its band under the baseline');
    // the drawing ends with the handle's band; the stage names follow it as page text
    assert.equal(Number(svg.match(/viewBox="0 0 [\d.]+ ([\d.]+)"/)[1]), grip);
  }
});

test('the timeline page ships the lens switched off, and only that page has it', async () => {
  const site = await render({ root, siteUrl: '' });
  const home = String(site.files.get('index.html'));
  const count = data.workflows.workflows.length;
  assert.match(home, /<div class="lens" hidden>/, 'the lens must stay hidden until the page script turns it on');
  assert.match(home, new RegExp(`<input class="lens-slider" type="range" min="1" max="${count}" step="1" value="${count}" aria-label="[^"]+" aria-describedby="lens-hint">`));
  assert.match(home, /<p class="lens-hint" id="lens-hint">/);
  assert.match(home, /<div class="lens-card" hidden>/);
  assert.equal(home.split('class="lens-step"').length - 1, 2);
  for (const part of ['lens-count', 'lens-stage', 'lens-name', 'lens-do', 'lens-link', 'lens-close']) assert.ok(home.includes(`class="${part}"`), part);
  // the card is filled from the entries, so every line needs an entry to read from,
  // and each entry needs the parts the page script copies: its glyph and what to do
  const ticks = [...home.matchAll(/class="strip-tick" href="#([^"]+)"/g)].map((m) => m[1]);
  assert.equal(new Set(ticks).size, count, 'one line per workflow in each drawing');
  for (const id of new Set(ticks)) {
    const at = home.indexOf(`<article class="wf" id="${id}"`);
    assert.ok(at > 0, `no entry for ${id}`);
    const entry = home.slice(at).split('</article>')[0];
    assert.match(entry, /<span class="wf-node"><svg class="glyph /, `${id}: the lens card copies the entry's glyph`);
    assert.match(entry, /<p class="wf-do"><span class="lead">What to do\.<\/span>/, `${id}: the lens card copies what to do from the entry`);
  }
  // and the page script reads the part the entries carry
  const client = await readFile(path.join(root, 'src', 'client.js'), 'utf8');
  assert.ok(client.includes("entry.querySelector('.wf-do')") && client.includes("part('.lens-do')"));
  for (const file of ['start/index.html', 'models/index.html', 'log/index.html', 'sources/index.html', '404.html']) {
    assert.ok(!String(site.files.get(file)).includes('class="lens"'), `${file} should not carry the lens`);
  }
  // the script that runs it is the one the page loads
  const script = [...site.files.keys()].find((file) => /^assets\/site\.[0-9a-f]+\.js$/.test(file));
  assert.ok(home.includes(`src="${script}"`));
  assert.ok(String(site.files.get(script)).includes('lens-slider'));
});

test('a workflow cannot take an id the lens uses', () => {
  const copy = structuredClone(data);
  copy.workflows.workflows[0].id = 'lens-hint';
  assert.ok(validate(copy).errors.some((e) => /reserved/.test(e)));
});
