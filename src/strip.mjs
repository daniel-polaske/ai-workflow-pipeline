// The overview graphic: every workflow as one line on a lifecycle curve that
// runs from long dead (left) to just born (right).
//
// The curve is a schematic, not a measurement: its height is a fixed function
// of position (low at birth, cresting in mid-life, a long tail into death). The
// only data in the picture is where each workflow sits along the axis.

import { STAGES, STAGE_LABEL, STAGE_ACTION, STAGE_RANGE, vitalityAt } from './color.mjs';
import { esc } from './html.mjs';

const round = (n) => Math.round(n * 10) / 10;

const SHAPES = {
  wide: { name: 'wide', w: 1000, pad: 14, top: 10, rise: 132, floor: 13, labels: 50, tick: 2, dot: 4.5, nameSize: 17, noteSize: 13.5 },
  narrow: { name: 'narrow', w: 390, pad: 6, top: 8, rise: 96, floor: 11, labels: 46, tick: 1.4, dot: 0, nameSize: 13.5, noteSize: 11.5 },
};

const NOTE = {
  dead: (n) => `${n} to stop`,
  dying: (n) => `${n} to wind down`,
  alive: (n) => `${n} to keep`,
  born: (n) => `${n} to try`,
};

/**
 * One SVG. `shape` is "wide" or "narrow"; `href` turns an element id into a link target.
 */
export function strip(workflows, { shape = 'wide', href = (id) => `#${id}`, stops = 21 } = {}) {
  const g = SHAPES[shape];
  const x0 = g.pad;
  const x1 = g.w - g.pad;
  const base = g.top + g.rise + g.floor;
  const height = base + g.labels;
  const xAt = (pos) => x0 + (pos / 100) * (x1 - x0);
  const yAt = (pos) => base - g.floor - vitalityAt(pos) * g.rise;

  const curve = [];
  for (let pos = 0; pos <= 100; pos += 1) curve.push(`${round(xAt(pos))},${round(yAt(pos))}`);
  const area = `M${round(x0)},${base} L${curve.join(' L')} L${round(x1)},${base} Z`;

  const gradientId = `lifecycle-${g.name}`;
  const gradient = Array.from({ length: stops }, (_, i) => {
    const offset = round((i / (stops - 1)) * 100);
    return `<stop class="gs gs-${i}" offset="${offset}%"/>`;
  }).join('');

  const sorted = [...workflows].sort((a, b) => a.pos - b.pos);
  const ticks = sorted
    .map((w) => {
      const x = round(xAt(w.pos));
      const y = round(yAt(w.pos));
      const label = `${w.name}: ${STAGE_LABEL[w.stage]}`;
      const dot = g.dot ? `<circle class="strip-dot" cx="${x}" cy="${y}" r="${g.dot}"/>` : '';
      return (
        `<a class="strip-tick" href="${esc(href(w.id))}" tabindex="-1" data-name="${esc(w.name)}" data-stage="${esc(STAGE_LABEL[w.stage])}" data-x="${round((x / g.w) * 100)}">` +
        `<title>${esc(label)}</title>` +
        `<line x1="${x}" x2="${x}" y1="${base}" y2="${y}" stroke-width="${g.tick}"/>${dot}</a>`
      );
    })
    .join('');

  const bounds = [25, 50, 75]
    .map((pos) => {
      const x = round(xAt(pos));
      return `<line class="strip-bound" x1="${x}" x2="${x}" y1="${g.top}" y2="${round(height - 4)}"/>`;
    })
    .join('');

  const labels = STAGES.map((stage) => {
    const [from, to] = STAGE_RANGE[stage];
    const count = workflows.filter((w) => w.stage === stage).length;
    const x = round(xAt((from + to) / 2));
    const y1 = round(base + g.nameSize + 6);
    const y2 = round(y1 + g.noteSize + 4);
    return (
      `<a class="strip-stage" href="${esc(href(stage))}">` +
      `<text class="strip-stage-name" x="${x}" y="${y1}" text-anchor="middle" font-size="${g.nameSize}">${esc(STAGE_LABEL[stage])}</text>` +
      `<text class="strip-stage-note" x="${x}" y="${y2}" text-anchor="middle" font-size="${g.noteSize}">${esc(NOTE[stage](count))}</text>` +
      `</a>`
    );
  }).join('');

  const summary = STAGES.map((s) => `${workflows.filter((w) => w.stage === s).length} ${STAGE_LABEL[s].toLowerCase()}`).join(', ');

  return (
    `<svg class="strip-svg strip-${g.name}" viewBox="0 0 ${g.w} ${round(height)}" xmlns="http://www.w3.org/2000/svg" ` +
    `aria-label="${esc(`${workflows.length} workflows along the lifecycle, from dead on the left to being born on the right: ${summary}. The list below gives each one.`)}">` +
    `<defs><linearGradient id="${gradientId}" gradientUnits="userSpaceOnUse" x1="${round(x0)}" y1="0" x2="${round(x1)}" y2="0">${gradient}</linearGradient></defs>` +
    `<path class="strip-area" d="${area}" fill="url(#${gradientId})"/>` +
    `<g class="strip-bounds">${bounds}</g>` +
    `<g class="strip-ticks">${ticks}</g>` +
    `<line class="strip-base" x1="${round(x0)}" x2="${round(x1)}" y1="${base}" y2="${base}"/>` +
    `<g class="strip-labels">${labels}</g>` +
    `</svg>`
  );
}

export { STAGE_ACTION };
