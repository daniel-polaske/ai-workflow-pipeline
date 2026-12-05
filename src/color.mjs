// Stage colors, the lifecycle gradient, and the type settings that follow it.
//
// The four stage anchors were chosen in OKLCH and checked with a palette
// validator against both page surfaces (#f5f6f8 light, #15181d dark). In both
// modes every pair of stages keeps its distance under simulated protanopia and
// deuteranopia (OKLab delta E of 8 or more) and under normal vision (15 or
// more), every anchor sits inside the lightness band, and every anchor has at
// least 3:1 contrast with the page. "dead" is gray on purpose, so it is the one
// color that fails a chroma floor; lightness sets it apart from the others.
// If you change an anchor, check it again. Hue alone never carries a stage
// here: every mark also has a glyph, a label and a type weight.

export const STAGES = ['dead', 'dying', 'alive', 'born'];

export const STAGE_LABEL = { dead: 'Dead', dying: 'Dying', alive: 'Alive', born: 'Being born' };
export const STAGE_ACTION = { dead: 'Stop', dying: 'Wind down', alive: 'Keep', born: 'Try' };
export const STAGE_RANGE = { dead: [0, 25], dying: [25, 50], alive: [50, 75], born: [75, 100] };

// [L, C, h] per stage center. "dead" borrows a warm hue at near-zero chroma
// so the gradient leaves gray without passing through a stray color.
const ANCHORS = {
  light: { dead: [0.59, 0.008, 80], dying: [0.65, 0.155, 62], alive: [0.47, 0.12, 152], born: [0.53, 0.19, 276] },
  dark: { dead: [0.52, 0.006, 90], dying: [0.7, 0.15, 75], alive: [0.62, 0.12, 175], born: [0.6, 0.18, 280] },
};

function toLinear(L, C, hDeg) {
  const h = (hDeg * Math.PI) / 180;
  const a = C * Math.cos(h);
  const b = C * Math.sin(h);
  const l = (L + 0.3963377774 * a + 0.2158037573 * b) ** 3;
  const m = (L - 0.1055613458 * a - 0.0638541728 * b) ** 3;
  const s = (L - 0.0894841775 * a - 1.291485548 * b) ** 3;
  return [
    4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s,
    -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s,
    -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s,
  ];
}

/** OKLCH to an sRGB hex string, reducing chroma until the color is in gamut. */
export function oklchToHex(L, C, h) {
  let c = C;
  let rgb = toLinear(L, c, h);
  for (let i = 0; i < 40 && !rgb.every((x) => x >= -0.0005 && x <= 1.0005); i += 1) {
    c *= 0.95;
    rgb = toLinear(L, c, h);
  }
  const gamma = (x) => (x <= 0.0031308 ? 12.92 * x : 1.055 * x ** (1 / 2.4) - 0.055);
  return `#${rgb
    .map((x) => Math.round(Math.min(1, Math.max(0, gamma(x))) * 255)
      .toString(16)
      .padStart(2, '0'))
    .join('')}`;
}

const CENTERS = [12.5, 37.5, 62.5, 87.5];

const clamp = (pos) => Math.min(100, Math.max(0, pos));

/** Color at a lifecycle position (0 = long dead, 100 = just born). */
export function colorAt(pos, mode = 'light') {
  const a = ANCHORS[mode];
  const stops = STAGES.map((s, i) => ({ at: CENTERS[i], lch: a[s] }));
  const p = clamp(pos);
  if (p <= stops[0].at) return oklchToHex(...stops[0].lch);
  if (p >= stops[3].at) return oklchToHex(...stops[3].lch);
  const i = stops.findIndex((s, k) => p >= s.at && p <= stops[k + 1].at);
  const from = stops[i];
  const to = stops[i + 1];
  const t = (p - from.at) / (to.at - from.at);
  const mix = (x, y) => x + (y - x) * t;
  return oklchToHex(mix(from.lch[0], to.lch[0]), mix(from.lch[1], to.lch[1]), mix(from.lch[2], to.lch[2]));
}

export function stageColor(stage, mode = 'light') {
  return oklchToHex(...ANCHORS[mode][stage]);
}

/** Evenly spaced gradient stops for CSS and SVG. */
export function gradientStops(mode = 'light', n = 21) {
  return Array.from({ length: n }, (_, i) => {
    const pos = (i / (n - 1)) * 100;
    return { pos, color: colorAt(pos, mode) };
  });
}

export function stageOf(pos) {
  if (pos < 25) return 'dead';
  if (pos < 50) return 'dying';
  if (pos < 75) return 'alive';
  return 'born';
}

function along(points, pos) {
  const p = clamp(pos);
  for (let i = 0; i < points.length - 1; i += 1) {
    const [x0, y0] = points[i];
    const [x1, y1] = points[i + 1];
    if (p >= x0 && p <= x1) return y0 + ((p - x0) / (x1 - x0)) * (y1 - y0);
  }
  return points.at(-1)[1];
}

/**
 * Type weight for a workflow name: strength now, not age. It rises from birth,
 * peaks in mid-life and thins out towards death, so the list reads by mass.
 */
export function weightAt(pos) {
  return Math.round(along([[0, 270], [25, 340], [50, 480], [62, 760], [75, 640], [100, 430]], pos));
}

/** Type width (percent) for a workflow name: narrow when dead, widest in mid-life. */
export function widthAt(pos) {
  return Math.round(along([[0, 74], [25, 84], [50, 99], [62, 112], [75, 106], [100, 96]], pos));
}

/** Height of the lifecycle curve at a position, 0..1: low at birth, cresting in mid-life, long decay. */
export function vitalityAt(pos) {
  const p = clamp(pos);
  const x = (100 - p) / 100; // 0 at birth, 1 at long dead
  const t = Math.min(1, x / 0.38);
  const rise = t * t * (3 - 2 * t);
  const decay = Math.exp(-(Math.max(0, x - 0.36) ** 2) / 0.085);
  return Math.max(0, Math.min(1, rise * decay));
}
