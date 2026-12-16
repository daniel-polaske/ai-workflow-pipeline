// The model digest: what of it is published, and how it is credited.
//
// The digest is based on data from Artificial Analysis, and their data terms
// say what may be made public on which plan and how it must be credited.
// Both are decided here, so that the pages, the feed and the validator agree.
// README.md, under "Their terms", says what the terms ask and why.
//
//   What is published. The levels are work derived from their data. A line
//   marked `rank` gives a model's place in one of their orderings, which is
//   one of their own data points. Each is shown only while data/models.json
//   switches it on, under `publish`.
//
//   How it is credited. Their terms give one wording for work derived from
//   their data, another for a figure of theirs that is cited, and ask the
//   derived work to say who made it and that it is not their view.

/** The host of an address, without a leading "www.". Empty when it is not an address. */
export function hostOf(url) {
  try {
    return new URL(url).hostname.replace(/^www\./, '');
  } catch {
    return '';
  }
}

/** The words that open the credit for work derived from their data. The name follows, and the pages link it. */
export const DERIVED_LEAD = 'Based on data from';

/** The credit for work derived from their data: "Based on data from Artificial Analysis". */
export const derivedCredit = (attribution) => `${DERIVED_LEAD} ${attribution.name}`;

/** The credit where one of their figures is cited: "Source: Artificial Analysis (artificialanalysis.ai)". */
export const sourceCredit = (attribution) => `Source: ${attribution.name} (${hostOf(attribution.url)})`;

/** Who made the digest, and that it is not their work or their view. */
export const independence = (site, attribution, subject = 'The model digest') =>
  `${subject} is an independent reading by ${site.maintainer.name}, not by ${attribution.name}, and does not represent their views or endorsement.`;

/** Whether a source is one of their pages: it lives on their site. */
export function isTheirs(source, attribution) {
  const theirs = hostOf(attribution?.url);
  const host = hostOf(source?.url);
  return Boolean(theirs) && (host === theirs || host.endsWith(`.${theirs}`));
}

const listOf = (value) => (Array.isArray(value) ? value : []);

/** Every statement the digest makes: each pick, and each model's use, avoid and tip lines. */
export function digestLines(models) {
  const lines = [];
  listOf(models?.picks).forEach((pick, i) => lines.push({ where: `picks[${i}]`, text: pick?.why, line: pick ?? {} }));
  for (const model of listOf(models?.models)) {
    for (const list of ['use', 'avoid']) {
      listOf(model?.[list]).forEach((line, i) => lines.push({ where: `${model.id} ${list}[${i}]`, text: line?.text, line: line ?? {} }));
    }
    if (model?.tip) lines.push({ where: `${model.id} tip`, text: model.tip.text, line: model.tip });
  }
  return lines;
}

/**
 * Wording that gives a model's exact place in one of their orderings: its
 * rank on an index, a leaderboard or a benchmark, or that it is the highest
 * or lowest there. A rough place ("among the slowest", "one of the lowest")
 * and a comparison among the models profiled here are not ranks.
 */
export const RANK_TALK = [
  /\branks? (?:first|second|third|last|\w+th)\b/i,
  /\b(?:first|second|third|fourth|fifth|sixth|seventh|eighth|ninth|tenth|last)\b[^.;]*\b(?:index|indexes|leaderboard|benchmark|ranking)\b/i,
  /(?<!\bamong the |\bone of the )\b(?:most|least|highest|lowest|broadest|narrowest|fastest|quickest|slowest|cheapest|longest|shortest|largest|smallest)\b[^.;]*\b(?:index|indexes|leaderboard|benchmark|ranking|measured)\b/i,
];

/** The words in a statement that read like a rank, or null. */
export function rankTalk(text) {
  for (const pattern of RANK_TALK) {
    const found = String(text ?? '').match(pattern);
    if (found) return found[0];
  }
  return null;
}

/**
 * The digest as the pages may show it. The levels are shown only while
 * `publish.levels` is on, and a line marked `rank` only while `publish.ranks`
 * is on. A model whose lines are all withheld keeps its name and the link to
 * its figures on their site.
 */
export function shownDigest(models) {
  const levels = models.publish?.levels === true;
  const ranks = models.publish?.ranks === true;
  const shown = (line) => Boolean(line) && (ranks || line.rank !== true);
  return {
    levels,
    ranks,
    picks: listOf(models.picks).filter(shown),
    models: listOf(models.models).map((model) => ({
      ...model,
      use: listOf(model.use).filter(shown),
      avoid: listOf(model.avoid).filter(shown),
      tip: shown(model.tip) ? model.tip : null,
    })),
  };
}
