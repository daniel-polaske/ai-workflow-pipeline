// The type: one family, two weights, one width, a short list of named sizes,
// and nothing small. These tests hold the stylesheet and the built pages to it.

import assert from 'node:assert/strict';
import { readFile, readdir } from 'node:fs/promises';
import path from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

import { render } from '../build.mjs';
import { generatedCss } from '../src/pages.mjs';
import { loadData } from '../src/load.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const source = await readFile(path.join(root, 'src', 'styles.css'), 'utf8');
const css = source.replace(/\/\*[\s\S]*?\*\//g, '');
const site = await render({ root, siteUrl: '' });
const data = await loadData(root);

const FAMILY = 'Atkinson Hyperlegible Next';
const SMALLEST_REM = 0.9; // of a root that is never below 18px, so 16.2px
const SMALLEST_ROOT_PERCENT = 112.5; // 18px where the browser's default is 16px

/** Every declaration of a property, as [selector, value] pairs. */
function declarations(sheet, property) {
  const out = [];
  for (const rule of sheet.matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
    for (const declaration of rule[2].split(';')) {
      const at = declaration.indexOf(':');
      if (at < 0) continue;
      if (declaration.slice(0, at).trim() === property) out.push([rule[1].trim().replace(/\s+/g, ' '), declaration.slice(at + 1).trim()]);
    }
  }
  return out;
}

/** The custom properties set on :root outside any media query: name -> value. */
function rootVariables(sheet) {
  const block = sheet.match(/:root\s*\{([^{}]*)\}/)[1];
  return new Map([...block.matchAll(/(--[\w-]+)\s*:\s*([^;]+);/g)].map((m) => [m[1], m[2].trim()]));
}

/** The smallest a length in rem can get: the number itself, or the first argument of a clamp(). */
function smallestRem(value) {
  const clamp = value.match(/^clamp\(\s*([\d.]+)rem\s*,/);
  if (clamp) return Number(clamp[1]);
  const plain = value.match(/^([\d.]+)rem$/);
  assert.ok(plain, `expected a size in rem, got "${value}"`);
  return Number(plain[1]);
}

const variables = rootVariables(css);

test('there is one typeface, and it is named in one place', () => {
  assert.ok(variables.get('--font').startsWith(`"${FAMILY}", `), 'the --font stack should start with the typeface');
  assert.match(variables.get('--font'), /sans-serif$/, 'the --font stack should end with a generic family');
  const families = declarations(css, 'font-family');
  assert.ok(families.length >= 1);
  for (const [selector, value] of families) assert.equal(value, 'var(--font)', `${selector} sets its own font-family`);
  for (const [selector, value] of declarations(css, 'font')) assert.equal(value, 'inherit', `${selector} uses the font shorthand for more than inheriting`);
});

test('there are two weights, regular and bold, and nothing else', () => {
  assert.equal(variables.get('--regular'), '400');
  assert.equal(variables.get('--bold'), '700');
  const weights = declarations(css, 'font-weight');
  assert.ok(weights.length > 10);
  for (const [selector, value] of weights) assert.match(value, /^(var\(--regular\)|var\(--bold\)|inherit)$/, `${selector} has font-weight: ${value}`);
});

test('nothing stretches, squeezes, spaces out, slants or capitalizes the letters', () => {
  for (const property of ['font-stretch', 'font-variation-settings', 'letter-spacing', 'word-spacing', 'text-transform', 'font-style', 'font-variant-caps', '-webkit-font-smoothing', 'text-rendering']) {
    assert.deepEqual(declarations(css, property), [], `${property} is set`);
  }
});

test('every size comes from the named scale, and the scale has no small sizes', () => {
  const sizes = [...variables].filter(([name]) => name.startsWith('--size-'));
  assert.ok(sizes.length >= 4 && sizes.length <= 6, `the scale has ${sizes.length} sizes`);
  for (const [name, value] of sizes) assert.ok(smallestRem(value) >= SMALLEST_REM, `${name} can be as small as ${smallestRem(value)}rem`);
  const steps = sizes.map(([, value]) => smallestRem(value));
  assert.deepEqual([...steps].sort((a, b) => a - b), steps, 'the scale should be listed from smallest to largest');
  assert.equal(new Set(steps).size, steps.length, 'two sizes in the scale are the same');

  const used = declarations(css, 'font-size');
  for (const [selector, value] of used) {
    if (selector === 'html') continue;
    assert.match(value, /^var\(--size-[\w-]+\)$/, `${selector} has font-size: ${value}`);
    assert.ok(variables.has(value.slice(4, -1)), `${selector} uses ${value}, which is not defined`);
  }
  // Every size in the scale is used, so the scale does not grow unused steps.
  for (const [name] of sizes) assert.ok(used.some(([, value]) => value === `var(${name})`), `${name} is never used`);
});

test('the root size never goes below 18px and still follows the reader\'s own setting', () => {
  const rootSize = declarations(css, 'font-size').filter(([selector]) => selector === 'html');
  assert.equal(rootSize.length, 1);
  const parts = rootSize[0][1].match(/^clamp\(\s*([\d.]+)%\s*,\s*([\d.]+)%\s*\+\s*[\d.]+vw\s*,\s*([\d.]+)%\s*\)$/);
  assert.ok(parts, `the root size should be a clamp() of percentages, got "${rootSize[0][1]}"`);
  assert.ok(Number(parts[1]) >= SMALLEST_ROOT_PERCENT, `the root can be as small as ${parts[1]}%`);
  assert.ok(Number(parts[3]) > Number(parts[1]) && Number(parts[3]) <= 137.5, `the root tops out at ${parts[3]}%`);
});

test('leading comes from three named values, and text gets at least one and a half lines', () => {
  for (const [selector, value] of declarations(css, 'line-height')) assert.match(value, /^var\(--lh-(text|label|head)\)$/, `${selector} has line-height: ${value}`);
  const text = [...css.matchAll(/--lh-text\s*:\s*([\d.]+)/g)].map((m) => Number(m[1]));
  assert.ok(text.length >= 1);
  for (const value of text) assert.ok(value >= 1.5 && value <= 1.7, `--lh-text is ${value}`);
  assert.ok(Number(variables.get('--lh-head')) >= 1.2);
  assert.ok(Number(variables.get('--lh-label').split(';')[0]) >= 1.25);
});

test('text is never set in the faintest ink, which is kept for rules and outlines', () => {
  for (const [selector, value] of declarations(css, 'color')) assert.doesNotMatch(value, /--ink-3|--rule/, `${selector} sets text in ${value}`);
  for (const [selector, value] of declarations(css, 'fill')) assert.doesNotMatch(value, /--ink-3/, `${selector} fills with ${value}`);
});

test('the measure keeps a line of text near 70 characters', () => {
  // A character of this face averages 0.44em in English text, measured in the browser.
  const perLine = Number(variables.get('--measure').replace('rem', '')) / 0.44;
  assert.ok(perLine >= 60 && perLine <= 75, `a full line holds about ${Math.round(perLine)} characters`);
});

test('the styles generated from the data set colors only, never type', () => {
  const generated = generatedCss(data.workflows.workflows);
  assert.doesNotMatch(generated, /font|line-height|letter-spacing|--wg|--wd/);
});

test('the built stylesheet declares the typeface once per file, as a variable font that shows text while it loads', async () => {
  const sheet = String([...site.files].find(([name]) => /^assets\/site\.[0-9a-f]+\.css$/.test(name))[1]);
  const faces = [...sheet.matchAll(/@font-face\s*\{([^}]*)\}/g)].map((m) => m[1]);
  const shipped = [...site.files.keys()].filter((name) => name.endsWith('.woff2'));
  assert.ok(faces.length >= 1);
  assert.equal(faces.length, shipped.length, 'every font file shipped has a @font-face rule, and no others do');
  for (const face of faces) {
    assert.ok(face.includes(`font-family: "${FAMILY}"`));
    assert.match(face, /font-weight: 200 800;/, 'both weights come from the one variable file');
    assert.match(face, /font-display: swap;/);
    assert.match(face, /unicode-range: U\+/);
    const file = face.match(/url\("\.\.\/(fonts\/[^"]+\.woff2)"\)/)[1];
    assert.ok(site.files.has(file), `${file} is declared but not shipped`);
  }
  assert.doesNotMatch(sheet, /__FONT_FACES__|__FONT_URL__/);
  // The files kept in the repository are the ones shipped, with their license.
  const kept = (await readdir(path.join(root, 'static', 'fonts'))).sort();
  assert.deepEqual(kept.filter((name) => name.endsWith('.woff2')).length, shipped.length);
  assert.ok(kept.includes('OFL.txt'));
  assert.match(String(site.files.get('fonts/OFL.txt')), /Atkinson Hyperlegible Next/);
});

test('pages preload the one file every page needs, and carry no type settings of their own', () => {
  for (const [name, body] of site.files) {
    if (!name.endsWith('.html')) continue;
    const html = String(body);
    const preloads = [...html.matchAll(/<link rel="preload"[^>]*as="font"[^>]*>/g)].map((m) => m[0]);
    assert.equal(preloads.length, 1, `${name} preloads ${preloads.length} fonts`);
    assert.match(preloads[0], /atkinson-hyperlegible-next-latin\.[0-9a-f]+\.woff2/);
    assert.match(preloads[0], /crossorigin/);
    // Type set in an attribute would escape the stylesheet's rules; text drawn inside a picture shrinks with it.
    assert.doesNotMatch(html, /\sfont-(size|weight|family|stretch)="/, `${name} sets type in an attribute`);
    assert.doesNotMatch(html, /<text[\s>]/, `${name} draws text inside a picture`);
  }
});

test('the page script leaves type alone', async () => {
  const js = await readFile(path.join(root, 'src', 'client.js'), 'utf8');
  assert.doesNotMatch(js, /fontSize|fontWeight|fontStretch|fontFamily|letterSpacing|--wg|--wd/);
});
