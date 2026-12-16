// An Atom feed of the daily log, so the page can be followed from a reader.
//
// A reading that reports a change to the model digest carries the digest's
// credit with it, and the feed states it once for the whole: their terms ask
// for the credit wherever the digest goes, and a feed reader shows none of
// the page around an entry. See src/digest.mjs.

import { changeLabel } from './changes.mjs';
import { makeCiter } from './cite.mjs';
import { feedTimestamp } from './dates.mjs';
import { DERIVED_LEAD, derivedCredit, independence } from './digest.mjs';
import { esc } from './html.mjs';

/** Atom XML for the changelog. Uses absolute links when the site has a URL, and URN ids when it does not. */
export function feed(data, { limit = 30 } = {}) {
  const { site, changelog, sources, models } = data;
  const base = site.url || '';
  const slug = site.title.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
  const entryId = (date) => (base ? `${base}/log/#d-${date}` : `urn:${slug}:reading:${date}`);
  const entryLink = (date) => (base ? `${base}/log/#d-${date}` : `log/#d-${date}`);

  const { list } = makeCiter(sources.sources, { credit: models.attribution });
  const cite = (ids) => (ids?.length ? ` (${list(ids, { titles: false })})` : '');

  const credit = models.attribution;
  const digestCredit = `<p>${esc(DERIVED_LEAD)} <a href="${esc(credit.url)}">${esc(credit.name)}</a>. ${esc(independence(site, credit))}</p>`;
  const rights = `The model digest: ${derivedCredit(credit)}. ${independence(site, credit, 'It')}`;

  const entries = changelog.entries.slice(0, limit).map((entry) => {
    const items = (entry.items ?? [])
      .map((item) => `<li><strong>${esc(changeLabel(item))}.</strong> ${esc(item.text)}${cite(item.sources)}</li>`)
      .join('');
    const aboutDigest = (entry.items ?? []).some((item) => item.type === 'model');
    const body = `<p>${esc(entry.summary)}</p>${items ? `<ul>${items}</ul>` : ''}${aboutDigest ? digestCredit : ''}`;
    return [
      '  <entry>',
      `    <title>${esc(entry.title)}</title>`,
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
    `  <rights>${esc(rights)}</rights>`,
    ...entries,
    '</feed>',
    '',
  ]
    .filter((line) => line !== null)
    .join('\n');
}
