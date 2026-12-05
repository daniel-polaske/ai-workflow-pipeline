#!/usr/bin/env node
// Builds the site from data/*.json into dist/.
//
//   node build.mjs                          build the site into dist/
//   node build.mjs --check                  validate the data only
//   node build.mjs --out some/dir           build somewhere else
//   node build.mjs --single-file out.html   everything in one self-contained file
//
// No dependencies: Node 20 or later is all it needs.

import { createHash } from 'node:crypto';
import { mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { makeCiter } from './src/cite.mjs';
import { STAGES, stageColor } from './src/color.mjs';
import { feed } from './src/feed.mjs';
import { raw } from './src/html.mjs';
import { loadData } from './src/load.mjs';
import * as pages from './src/pages.mjs';
import { validate } from './src/validate.mjs';

const ROOT = path.dirname(fileURLToPath(import.meta.url));
const FONT_FILE = 'archivo-latin-wdth-normal.woff2';

const PAGES = [
  { render: pages.timelinePage, file: 'index.html', depth: 0 },
  { render: pages.modelsPage, file: 'models/index.html', depth: 1 },
  { render: pages.logPage, file: 'log/index.html', depth: 1 },
  { render: pages.sourcesPage, file: 'sources/index.html', depth: 1 },
  { render: pages.notFoundPage, file: '404.html', depth: 0, absolute: true },
];

/** Drop template indentation. A line break is still white space, so text spacing is unchanged. */
const tidy = (markup) => markup.replace(/\n\s+/g, '\n');

const hashOf = (content) => createHash('sha256').update(content).digest('hex').slice(0, 10);

/** Turn a site path such as "/models/" plus an element id into a link from the current page. */
function makeLinker({ current, depth = 0, absolute = false, single = false }) {
  return (pathname, hash = '') => {
    if (single) {
      if (hash) return `#${hash}`;
      return pathname === '/' ? '#page-home' : `#page-${pathname.replaceAll('/', '')}`;
    }
    const suffix = hash ? `#${hash}` : '';
    if (pathname === current && hash) return suffix;
    if (absolute) return pathname + suffix;
    const prefix = depth === 0 ? '' : '../'.repeat(depth);
    const rest = pathname === '/' ? '' : pathname.slice(1);
    return (prefix + rest || './') + suffix;
  };
}

function favicon() {
  const stops = STAGES.map((s, i) => `<stop offset="${(i / (STAGES.length - 1)).toFixed(2)}" stop-color="${stageColor(s, 'light')}"/>`).join('');
  return (
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32">' +
    `<defs><linearGradient id="g" x1="0" x2="1" y1="0" y2="0">${stops}</linearGradient></defs>` +
    '<path d="M1 26c7 0 10-1 13-8s5-11 8-11 5 5 6 10 2 7 3 8v3H1z" fill="url(#g)"/></svg>\n'
  );
}

function headers() {
  return [
    '/*',
    '  X-Content-Type-Options: nosniff',
    '  Referrer-Policy: strict-origin-when-cross-origin',
    "  Content-Security-Policy: default-src 'none'; style-src 'self'; script-src 'self'; font-src 'self'; img-src 'self' data:; base-uri 'none'; form-action 'none'; frame-ancestors 'none'",
    '',
    '/assets/*',
    '  Cache-Control: public, max-age=31536000, immutable',
    '',
    '/fonts/*',
    '  Cache-Control: public, max-age=31536000, immutable',
    '',
  ].join('\n');
}

/** Every internal link and fragment must resolve. Returns a list of problems. */
export function checkLinks(files) {
  const problems = [];
  const ids = new Map();
  for (const [file, content] of files) {
    if (file.endsWith('.html')) ids.set(file, new Set([...String(content).matchAll(/\sid="([^"]+)"/g)].map((m) => m[1])));
  }
  for (const [file, content] of files) {
    if (!file.endsWith('.html')) continue;
    for (const match of String(content).matchAll(/\s(?:href|src)="([^"]*)"/g)) {
      const target = match[1].replaceAll('&amp;', '&');
      if (/^[a-z][a-z0-9+.-]*:/i.test(target) || target.startsWith('//')) continue;
      const [rawPath, fragment] = target.split('#');
      let resolved;
      if (rawPath === '') resolved = file;
      else if (rawPath.startsWith('/')) resolved = rawPath.slice(1);
      else resolved = path.posix.normalize(path.posix.join(path.posix.dirname(file), rawPath));
      if (resolved === '.' || resolved === './' || resolved === '') resolved = 'index.html';
      if (resolved.endsWith('/')) resolved += 'index.html';
      if (resolved.startsWith('./')) resolved = resolved.slice(2);
      if (!files.has(resolved)) {
        problems.push(`${file}: link to "${target}" has no page behind it`);
        continue;
      }
      if (fragment && resolved.endsWith('.html') && !ids.get(resolved).has(decodeURIComponent(fragment))) {
        problems.push(`${file}: link to "${target}" points at an id that does not exist`);
      }
    }
  }
  return problems;
}

/**
 * Validate and render. Returns { files: Map<path, content>, errors, warnings, summary }.
 * Nothing is written to disk here.
 */
export async function render({ root = ROOT, single = false, siteUrl = process.env.SITE_URL } = {}) {
  const data = await loadData(root);
  if (siteUrl) data.site.url = siteUrl.replace(/\/+$/, '');
  const { errors, warnings } = validate(data);
  const summary = `${data.workflows?.workflows?.length ?? 0} workflows, ${data.models?.models?.length ?? 0} models, ${data.sources?.sources?.length ?? 0} sources, latest reading ${data.changelog?.entries?.[0]?.date ?? 'none'}`;
  if (errors.length) return { files: new Map(), errors, warnings, summary };

  const { cite, byId } = makeCiter(data.sources.sources);
  const font = await readFile(path.join(root, 'static', 'fonts', FONT_FILE));
  const license = await readFile(path.join(root, 'static', 'fonts', 'OFL.txt'));
  const baseCss = await readFile(path.join(root, 'src', 'styles.css'), 'utf8');
  const js = await readFile(path.join(root, 'src', 'client.js'), 'utf8');
  const css = (fontUrl) => `${baseCss.replace('__FONT_URL__', fontUrl)}\n/* generated from the data */\n${pages.generatedCss(data.workflows.workflows)}\n`;
  const files = new Map();

  if (single) {
    const ctx = {
      data,
      cite,
      sourcesById: byId,
      link: makeLinker({ single: true }),
      single: true,
      asset: () => '#page-home',
      headAssets: raw(`<style>${css(`data:font/woff2;base64,${font.toString('base64')}`)}</style>`),
      bodyEnd: raw(`<script>${js}</script>`),
    };
    const rendered = PAGES.filter((p) => !p.absolute).map((p) => p.render(ctx));
    files.set('index.html', tidy(pages.singleDocument(ctx, rendered)));
    return { files, errors, warnings, summary };
  }

  const fontPath = `fonts/archivo.${hashOf(font)}.woff2`;
  const siteCss = css(`../${fontPath}`);
  const cssPath = `assets/site.${hashOf(siteCss)}.css`;
  const jsPath = `assets/site.${hashOf(js)}.js`;
  files.set(fontPath, font);
  files.set('fonts/OFL.txt', license);
  files.set(cssPath, siteCss);
  files.set(jsPath, js);
  files.set('favicon.svg', favicon());
  files.set('feed.xml', feed(data));
  files.set('_headers', headers());
  files.set('robots.txt', `User-agent: *\nAllow: /\n${data.site.url ? `Sitemap: ${data.site.url}/sitemap.xml\n` : ''}`);

  for (const page of PAGES) {
    const up = page.absolute ? '/' : '../'.repeat(page.depth);
    const asset = (file) => up + file;
    const current = page.file === 'index.html' ? '/' : `/${page.file.replace(/index\.html$/, '')}`;
    const ctx = {
      data,
      cite,
      sourcesById: byId,
      link: makeLinker({ current, depth: page.depth, absolute: page.absolute }),
      asset,
      headAssets: raw(
        [
          `<link rel="preload" href="${asset(fontPath)}" as="font" type="font/woff2" crossorigin>`,
          `<link rel="stylesheet" href="${asset(cssPath)}">`,
          `<link rel="alternate" type="application/atom+xml" title="${data.site.title}: daily readings" href="${asset('feed.xml')}">`,
          `<link rel="icon" href="${asset('favicon.svg')}" type="image/svg+xml">`,
          `<script src="${asset(jsPath)}" defer></script>`,
        ].join('\n  '),
      ),
    };
    files.set(page.file, tidy(pages.document(ctx, page.render(ctx))));
  }

  if (data.site.url) {
    const urls = PAGES.filter((p) => !p.absolute).map((p) => `${data.site.url}/${p.file.replace(/index\.html$/, '')}`);
    files.set(
      'sitemap.xml',
      `<?xml version="1.0" encoding="utf-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls.map((u) => `  <url><loc>${u}</loc><lastmod>${data.changelog.entries[0].date}</lastmod></url>`).join('\n')}\n</urlset>\n`,
    );
  }

  for (const problem of checkLinks(files)) errors.push(problem);
  for (const [file, content] of files) {
    if (!file.endsWith('.html')) continue;
    for (const junk of ['undefined', '[object Object]', 'NaN']) {
      if (String(content).includes(junk)) errors.push(`${file}: the page contains "${junk}"; a template is missing a value`);
    }
  }
  return { files, errors, warnings, summary };
}

async function main() {
  const args = process.argv.slice(2);
  const flag = (name) => args.includes(name);
  const value = (name) => (args.includes(name) ? args[args.indexOf(name) + 1] : undefined);
  const singleFile = value('--single-file');
  const outDir = path.resolve(ROOT, value('--out') ?? 'dist');

  const { files, errors, warnings, summary } = await render({ single: Boolean(singleFile) });
  for (const warning of warnings) console.warn(`warning: ${warning}`);
  if (errors.length) {
    console.error(`\n${errors.length} problem${errors.length === 1 ? '' : 's'} to fix before this can be published:\n`);
    for (const error of errors) console.error(`  - ${error}`);
    console.error('');
    process.exit(1);
  }
  if (flag('--check')) {
    console.log(`Data is valid: ${summary}.`);
    return;
  }
  if (singleFile) {
    const file = path.resolve(ROOT, singleFile);
    await mkdir(path.dirname(file), { recursive: true });
    await writeFile(file, files.get('index.html'));
    console.log(`Wrote ${path.relative(ROOT, file)} (${summary}).`);
    return;
  }
  await rm(outDir, { recursive: true, force: true });
  for (const [file, content] of files) {
    const target = path.join(outDir, file);
    await mkdir(path.dirname(target), { recursive: true });
    await writeFile(target, content);
  }
  console.log(`Built ${files.size} files into ${path.relative(ROOT, outDir) || '.'}/ (${summary}).`);
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch((error) => {
    console.error(error.message);
    process.exit(1);
  });
}
