// An Atom feed of the daily readings, so the page can be followed from a reader.

import { esc } from './html.mjs';
import { feedTimestamp, longDate } from './dates.mjs';
import { sourceWhen } from './cite.mjs';

const CHANGE_LABEL = { moved: 'Moved', new: 'New', retired: 'Retired', note: 'Signal', model: 'Models', correction: 'Correction' };

/** Atom XML for the changelog. Uses absolute links when the site has a URL, and URN ids when it does not. */
export function feed(data, { limit = 30 } = {}) {
  const { site, changelog, sources } = data;
  const base = site.url || '';
  const byId = new Map(sources.sources.map((s) => [s.id, s]));
  const slug = site.title.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
  const entryId = (date) => (base ? `${base}/log/#d-${date}` : `urn:${slug}:reading:${date}`);
  const entryLink = (date) => (base ? `${base}/log/#d-${date}` : `log/#d-${date}`);

  const cite = (ids) =>
    ids?.length
      ? ` (${ids
          .map((id) => {
            const s = byId.get(id);
            return `<a href="${esc(s.url)}">${esc(s.cite)}, ${esc(sourceWhen(s))}</a>`;
          })
          .join('; ')})`
      : '';

  const entries = changelog.entries.slice(0, limit).map((entry) => {
    const items = (entry.items ?? [])
      .map((item) => `<li><strong>${esc(CHANGE_LABEL[item.type])}.</strong> ${esc(item.text)}${cite(item.sources)}</li>`)
      .join('');
    const body = `<p>${esc(entry.summary)}</p>${items ? `<ul>${items}</ul>` : ''}`;
    return [
      '  <entry>',
      `    <title>${esc(`Reading for ${longDate(entry.date)}: ${entry.title}`)}</title>`,
      `    <id>${esc(entryId(entry.date))}</id>`,
      `    <link href="${esc(entryLink(entry.date))}"/>`,
      `    <updated>${feedTimestamp(entry.date)}</updated>`,
      `    <content type="html">${esc(body)}</content>`,
      '  </entry>',
    ].join('\n');
  });

  return [
    '<?xml version="1.0" encoding="utf-8"?>',
    '<feed xmlns="http://www.w3.org/2005/Atom">',
    `  <title>${esc(site.title)}</title>`,
    `  <subtitle>${esc(site.tagline)}</subtitle>`,
    `  <id>${esc(base ? `${base}/` : `urn:${slug}:feed`)}</id>`,
    base ? `  <link href="${esc(`${base}/`)}"/>` : null,
    base ? `  <link rel="self" href="${esc(`${base}/feed.xml`)}"/>` : null,
    `  <updated>${feedTimestamp(changelog.entries[0].date)}</updated>`,
    `  <author><name>${esc(site.maintainer.name)}</name></author>`,
    ...entries,
    '</feed>',
    '',
  ]
    .filter((line) => line !== null)
    .join('\n');
}
