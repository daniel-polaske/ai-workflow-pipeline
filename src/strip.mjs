// The overview graphic: every workflow as one line on a lifecycle curve that
// runs from long dead (left) to just born (right).
//
// The curve is a schematic, not a measurement: its height is a fixed function
// of position (low at birth, cresting in mid-life, a long tail into death). The
// only data in the picture is where each workflow sits along the axis.
//
// The drawing also carries a lens: a pane of glass over the curve and a handle
// on the baseline. Both are hidden until src/client.js switches the lens on,
// and that script moves the lines when the lens is dragged. It reads the
// coordinates it needs from the drawing itself, so the geometry is decided
// here and nowhere else: data-pos on each line, and data-plot on the drawing,
// which holds the plot's left and right edges, its top, the baseline, and the
// bottom of the handle's band.
//
// The drawing holds no text. The four stage names go under it as ordinary
// HTML (stripStages), so they are set in the page's own type at the page's own
// sizes and never shrink with the picture.

import { STAGES, STAGE_LABEL, STAGE_ACTION, vitalityAt } from './color.mjs';
import { esc } from './html.mjs';

const round = (n) => Math.round(n * 10) / 10;

const SHAPES = {
  wide: { name: 'wide', w: 1000, pad: 14, top: 10, rise: 132, floor: 13, lift: 30, tick: 2, dot: 4.5, knob: 11, glass: 12 },
  narrow: { name: 'narrow', w: 390, pad: 6, top: 8, rise: 96, floor: 11, lift: 28, tick: 1.4, dot: 0, knob: 9.5, glass: 10 },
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
  const height = base + g.lift;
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
        `<a class="strip-tick" href="${esc(href(w.id))}" tabindex="-1" data-name="${esc(w.name)}" data-stage="${esc(STAGE_LABEL[w.stage])}" data-pos="${w.pos}" data-x="${round((x / g.w) * 100)}">` +
        `<title>${esc(label)}</title>` +
        `<line x1="${x}" x2="${x}" y1="${base}" y2="${y}" stroke-width="${g.tick}"/>${dot}</a>`
      );
    })
    .join('');

  // Each stage boundary is drawn in two pieces. The piece over the curve sits
  // under the lens and moves with it; the foot below the baseline never moves,
  // and marks the gaps between the stage names under the drawing.
  const bounds = [25, 50, 75].map((pos) => `<line class="strip-bound" x1="${round(xAt(pos))}" x2="${round(xAt(pos))}" y1="${g.top}" y2="${base}"/>`).join('');
  const feet = [25, 50, 75].map((pos) => `<line class="strip-foot" x1="${round(xAt(pos))}" x2="${round(xAt(pos))}" y1="${base}" y2="${round(height)}"/>`).join('');

  // The lens starts at the newest end, switched off. Its handle hangs under
  // the baseline, in a band of its own at the foot of the drawing, so it
  // never covers a line.
  const glassTop = g.top - 6;
  const knobY = round(base + g.knob + 2);
  const lens = `<g class="strip-lens" opacity="0"><rect class="strip-glass" x="${round(x1 - 40)}" y="${glassTop}" width="40" height="${round(base - glassTop)}" rx="${g.glass}"/></g>`;
  const handle =
    `<g class="strip-handle">` +
    `<circle class="strip-knob-ring" cx="${round(x1)}" cy="${knobY}" r="${round(g.knob + 4)}"/>` +
    `<circle class="strip-knob" cx="${round(x1)}" cy="${knobY}" r="${g.knob}"/>` +
    `<circle class="strip-knob-dot" cx="${round(x1)}" cy="${knobY}" r="${round(g.knob * 0.32)}"/>` +
    `</g>`;

  const summary = STAGES.map((s) => `${workflows.filter((w) => w.stage === s).length} ${STAGE_LABEL[s].toLowerCase()}`).join(', ');

  return (
    `<svg class="strip-svg strip-${g.name}" viewBox="0 0 ${g.w} ${round(height)}" xmlns="http://www.w3.org/2000/svg" data-plot="${round(x0)} ${round(x1)} ${g.top} ${base} ${base + g.lift}" ` +
    `aria-label="${esc(`${workflows.length} workflows along the lifecycle, from dead on the left to being born on the right: ${summary}. The list below gives each one.`)}">` +
    `<defs><linearGradient id="${gradientId}" gradientUnits="userSpaceOnUse" x1="${round(x0)}" y1="0" x2="${round(x1)}" y2="0">${gradient}</linearGradient></defs>` +
    `<path class="strip-area" d="${area}" fill="url(#${gradientId})"/>` +
    `<g class="strip-bounds">${bounds}</g>` +
    `<g class="strip-ticks">${ticks}</g>` +
    lens +
    `<line class="strip-base" x1="${round(x0)}" x2="${round(x1)}" y1="${base}" y2="${base}"/>` +
    `<g class="strip-feet">${feet}</g>` +
    handle +
    `</svg>`
  );
}

/**
 * The four stage names that go under the drawing, each a link to its section:
 * the name, and how many workflows are in it and what to do with them.
 */
export function stripStages(workflows, { href = (id) => `#${id}` } = {}) {
  const items = STAGES.map((stage) => {
    const count = workflows.filter((w) => w.stage === stage).length;
    return (
      `<li><a class="strip-stage" href="${esc(href(stage))}">` +
      `<span class="strip-stage-name">${esc(STAGE_LABEL[stage])}</span> ` +
      `<span class="strip-stage-note">${esc(NOTE[stage](count))}</span>` +
      `</a></li>`
    );
  }).join('');
  return `<ul class="strip-stages" aria-label="The four stages">${items}</ul>`;
}

export { STAGE_ACTION };
