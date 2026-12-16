// Inline citations: "(Willison, Nov 24, 2026; Claude Code docs, read Dec 4, 2026)".
// Every statement on the site ends with one, and each name links to the source.
//
// Pages of Artificial Analysis are cited in the wording their data terms ask
// for, after the other sources so that it is plain which pages are theirs:
// "(Willison, Nov 24, 2026; Source: Artificial Analysis (artificialanalysis.ai):
// leaderboard, read Dec 4, 2026)". The credit links to their site and each
// page named after it links to that page. See src/digest.mjs.

import { esc, raw } from './html.mjs';
import { shortDate } from './dates.mjs';
import { isTheirs, sourceCredit } from './digest.mjs';

/** When a source was published, or when it was read if the page carries no date. */
export function sourceWhen(source) {
  return source.date ? shortDate(source.date) : `read ${shortDate(source.accessed)}`;
}

function hoverTitle(source) {
  const author = source.author && source.author !== source.publisher ? source.author : null;
  return [source.title, author, source.publisher].filter(Boolean).join('. ');
}

/**
 * `credit` is the publisher whose pages are cited in a set wording: its name
 * and address, as data/models.json gives them under `attribution`. Without
 * it, every source is cited the same way.
 */
export function makeCiter(sources, { credit = null } = {}) {
  const byId = new Map(sources.map((s) => [s.id, s]));

  const get = (id) => {
    const s = byId.get(id);
    if (!s) throw new Error(`Unknown source "${id}"`);
    return s;
  };

  const link = (s, text, titles) => `<a href="${esc(s.url)}"${titles ? ` title="${esc(hoverTitle(s))}"` : ''}>${esc(text)}</a>`;

  /** Which of their pages it is: the source's short name without their own name in front. "leaderboard", "Claude Fable 5.2". */
  const pageName = (s) => (s.cite.startsWith(credit.name) ? s.cite.slice(credit.name.length).replace(/^[\s:]+/, '') : s.cite);

  /** The citations for a list of source ids, as links joined by semicolons, with no brackets around them. */
  const list = (ids, { titles = true } = {}) => {
    const cited = (ids ?? []).map(get);
    const theirs = credit ? cited.filter((s) => isTheirs(s, credit)) : [];
    const parts = cited.filter((s) => !theirs.includes(s)).map((s) => link(s, `${s.cite}, ${sourceWhen(s)}`, titles));
    if (theirs.length) {
      const pages = theirs.map((s) => link(s, [pageName(s), sourceWhen(s)].filter(Boolean).join(', '), titles));
      parts.push(`<a href="${esc(credit.url)}">${esc(sourceCredit(credit))}</a>: ${pages.join('; ')}`);
    }
    return parts.join('; ');
  };

  /** The parenthetical for a list of source ids, or nothing for an empty list. */
  const cite = (ids) => {
    if (!ids || ids.length === 0) return raw('');
    return raw(` <span class="cite">(${list(ids)})</span>`);
  };

  return { cite, list, byId };
}
