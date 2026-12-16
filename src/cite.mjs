// Inline citations: "(Willison, Nov 24, 2026; Claude Code docs, read Dec 4, 2026)".
// Every statement on the site ends with one, and each name links to the source.

import { esc, raw } from './html.mjs';
import { shortDate } from './dates.mjs';

/** When a source was published, or when it was read if the page carries no date. */
export function sourceWhen(source) {
  return source.date ? shortDate(source.date) : `read ${shortDate(source.accessed)}`;
}

function hoverTitle(source) {
  const author = source.author && source.author !== source.publisher ? source.author : null;
  return [source.title, author, source.publisher].filter(Boolean).join('. ');
}

export function makeCiter(sources) {
  const byId = new Map(sources.map((s) => [s.id, s]));

  const one = (id, titles) => {
    const s = byId.get(id);
    if (!s) throw new Error(`Unknown source "${id}"`);
    return `<a href="${esc(s.url)}"${titles ? ` title="${esc(hoverTitle(s))}"` : ''}>${esc(s.cite)}, ${esc(sourceWhen(s))}</a>`;
  };

  /** The citations for a list of source ids, as links joined by semicolons, with no brackets around them. */
  const list = (ids, { titles = true } = {}) => (ids ?? []).map((id) => one(id, titles)).join('; ');

  /** The parenthetical for a list of source ids, or nothing for an empty list. */
  const cite = (ids) => {
    if (!ids || ids.length === 0) return raw('');
    return raw(` <span class="cite">(${list(ids)})</span>`);
  };

  return { cite, list, byId };
}
