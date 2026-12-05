// Dates in the data files are ISO strings at one of three precisions:
// YYYY, YYYY-MM or YYYY-MM-DD. Everything is treated as a calendar date
// (no time zones), so a build gives the same output wherever it runs.

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const MONTHS_LONG = [
  'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December',
];
const WEEKDAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

const PATTERN = /^(\d{4})(?:-(\d{2})(?:-(\d{2}))?)?$/;

/** Parse an ISO date at year, month or day precision. Returns null if it is not a real date. */
export function parseDate(value) {
  const match = PATTERN.exec(String(value ?? ''));
  if (!match) return null;
  const year = Number(match[1]);
  const month = match[2] ? Number(match[2]) : null;
  const day = match[3] ? Number(match[3]) : null;
  if (month !== null && (month < 1 || month > 12)) return null;
  if (day !== null) {
    const check = new Date(Date.UTC(year, month - 1, day));
    if (check.getUTCMonth() !== month - 1 || check.getUTCDate() !== day) return null;
  }
  return { year, month, day };
}

export const isDate = (value) => parseDate(value) !== null;
export const isFullDate = (value) => parseDate(value)?.day != null;

/** "Nov 24, 2026", "Nov 2026" or "2026". */
export function shortDate(value) {
  const d = parseDate(value);
  if (!d) return String(value ?? '');
  if (d.month === null) return String(d.year);
  if (d.day === null) return `${MONTHS[d.month - 1]} ${d.year}`;
  return `${MONTHS[d.month - 1]} ${d.day}, ${d.year}`;
}

/** "Friday, December 4, 2026", "November 2026" or "2026". */
export function longDate(value) {
  const d = parseDate(value);
  if (!d) return String(value ?? '');
  if (d.month === null) return String(d.year);
  if (d.day === null) return `${MONTHS_LONG[d.month - 1]} ${d.year}`;
  const weekday = WEEKDAYS[new Date(Date.UTC(d.year, d.month - 1, d.day)).getUTCDay()];
  return `${weekday}, ${MONTHS_LONG[d.month - 1]} ${d.day}, ${d.year}`;
}

/** A sortable key: missing month or day sorts to the start of the period. */
export function sortKey(value) {
  const d = parseDate(value);
  if (!d) return '';
  const pad = (n) => String(n ?? 0).padStart(2, '0');
  return `${d.year}-${pad(d.month)}-${pad(d.day)}`;
}

/** RFC 3339 timestamp at noon UTC on a full date, for feeds. */
export function feedTimestamp(value) {
  const d = parseDate(value);
  if (!d || d.day === null) return null;
  const pad = (n) => String(n).padStart(2, '0');
  return `${d.year}-${pad(d.month)}-${pad(d.day)}T12:00:00Z`;
}
