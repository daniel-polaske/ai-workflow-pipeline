// A very small HTML templating helper: escape by default, opt out with raw().

const ESCAPES = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };

/** Escape a value for use in HTML text or a double-quoted attribute. */
export const esc = (value) => String(value ?? '').replace(/[&<>"']/g, (c) => ESCAPES[c]);

/** A string that is already safe HTML. */
export class Raw {
  constructor(value) {
    this.value = String(value);
  }

  toString() {
    return this.value;
  }
}

export const raw = (value) => new Raw(value);

function render(value) {
  if (value == null || value === false || value === true) return '';
  if (value instanceof Raw) return value.value;
  if (Array.isArray(value)) return value.map(render).join('');
  return esc(value);
}

/**
 * Tagged template. Interpolated values are escaped unless they are Raw
 * (the result of html`` or raw()); arrays are joined; null, undefined and
 * booleans render as nothing.
 */
export function html(strings, ...values) {
  let out = '';
  strings.forEach((chunk, i) => {
    out += chunk;
    if (i < values.length) out += render(values[i]);
  });
  return new Raw(out);
}

/**
 * Typographic quotes and apostrophes for prose kept in the data files with
 * plain ASCII punctuation. Runs on text before it is escaped.
 */
export function typo(text) {
  return String(text ?? '')
    .replace(/(^|[\s([{—-])"/g, '$1“')
    .replace(/"/g, '”')
    .replace(/(^|[\s([{“—-])'/g, '$1‘')
    .replace(/'/g, '’');
}

/** Escaped prose with typographic punctuation. */
export const prose = (text) => raw(esc(typo(text)));

/** How the data marks a phrase for the page to highlight: [[double square brackets]]. */
export const MARKED = /\[\[(.+?)\]\]/g;

/** Escaped prose in which a phrase in [[double square brackets]] is wrapped in <mark>. */
export const markedProse = (text) => raw(esc(typo(text)).replace(MARKED, '<mark>$1</mark>'));
