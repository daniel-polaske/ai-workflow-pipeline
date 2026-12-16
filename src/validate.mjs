// Every rule the data must satisfy before the site is built or a change is merged.
// The rules exist to keep three promises the site makes to its readers:
//   1. every statement carries at least one source, and every source resolves;
//   2. a call marked "contested" shows the other side, and "settled" has independent backing;
//   3. the page paraphrases its sources: no long quotations, no long retellings.

import { MARKED } from './html.mjs';
import { CHANGE_TYPES, NOTE_STANCES, NOTE_LABEL_WITHOUT_STANCE, TYPES_THAT_NAME_AN_ENTRY } from './changes.mjs';
import { STAGES, stageOf } from './color.mjs';
import { isDate, isFullDate, sortKey } from './dates.mjs';
import { derivedCredit, digestLines, rankTalk } from './digest.mjs';

export const CONFIDENCE = ['settled', 'likely', 'contested', 'early'];
export const STANCES = ['for', 'against', 'context'];
export const LICENSES = ['proprietary', 'open'];

/** Longest run of quoted words allowed anywhere in the prose. */
export const MAX_QUOTED_WORDS = 14;
/** Longest single statement, in words. Keeps each paraphrase short. */
export const MAX_STATEMENT_WORDS = 60;

/**
 * Phrases that describe how the site is made: what was checked, what would
 * not open, when something was found, how many entries cite a source. The
 * daily log is for readers, who want to know what changed and what to do
 * about it. The story of a day's reading belongs in its pull request.
 */
export const PROCESS_TALK = [
  /\bwatchlist\b/i,
  /\bour reader\b/i,
  /\breader['’]s (?:stored )?cop(?:y|ies)\b/i,
  /\b(?:would|could|did) not open\b/i,
  /\bcould not be (?:opened|reached|read)\b/i,
  /\bnot refreshed\b/i,
  /\b(?:read|found|opened) today\b/i,
  /\b(?:first|second|earlier) readings?\b/i,
  /\bno positions? changes?\b/i,
  /\bcited in \w+ entr(?:y|ies)\b/i,
  /\bnothing is drawn from\b/i,
  /\bread for pushback\b/i,
];

const SLUG = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

/** Element ids the pages use for themselves; a workflow id becomes an element id too. */
const RESERVED_IDS = new Set(['main', 'top', 'strip', 'today', 'workflows', 'picks', 'method', 'watchlist', 'cited', ...STAGES]);
const RESERVED_PREFIXES = ['stage-', 'page-', 'lifecycle-', 'lens-', 'm-', 'd-', 's-'];

const isText = (v) => typeof v === 'string' && v.trim().length > 0;
const words = (s) => s.trim().split(/\s+/).filter(Boolean);

/** Words too common to show that a call names its workflow. */
const COMMON_WORDS = new Set(
  'the and for with you your that this into from every each one when only more most than what which does its are has have not but all any can way main use own once first before around inside already actually'.split(' '),
);

/** The words that carry a name, each cut to a stem so that "loops" matches "loop". */
function nameStems(text) {
  return new Set(
    String(text)
      .toLowerCase()
      .split(/[^a-z0-9]+/)
      .filter((word) => word.length >= 3 && !COMMON_WORDS.has(word))
      .map((word) => word.slice(0, 4)),
  );
}

/**
 * Whether a call names its workflow: it uses most of the words in the name.
 * The page shows a call under "What to do", away from the entry's heading, so
 * "these" and "it" have nothing to point at. The call has to say what it is
 * about.
 */
export function namesWorkflow(name, call) {
  const wanted = nameStems(name);
  const found = nameStems(call);
  const shared = [...wanted].filter((stem) => found.has(stem)).length;
  return shared >= Math.ceil(wanted.size * 0.6);
}

/** Whether a phrase uses at least one of the words in a name. */
function sharesWord(name, phrase) {
  const found = nameStems(phrase);
  return [...nameStems(name)].some((stem) => found.has(stem));
}

/** The registrable part of a host, near enough to tell one publisher from another. */
export function siteOf(url) {
  try {
    const host = new URL(url).hostname.replace(/^www\./, '');
    const parts = host.split('.');
    return parts.length <= 2 ? host : parts.slice(-2).join('.');
  } catch {
    return '';
  }
}

function httpsUrl(value) {
  if (!isText(value)) return false;
  try {
    return new URL(value).protocol === 'https:';
  } catch {
    return false;
  }
}

/**
 * Check all data. Returns { errors, warnings }: errors stop the build;
 * warnings are printed and the build goes on, but the tests insist on none.
 */
export function validate(data) {
  const errors = [];
  const warnings = [];
  const err = (where, message) => errors.push(`${where}: ${message}`);
  const warn = (where, message) => warnings.push(`${where}: ${message}`);

  const used = new Set();
  const sourceById = new Map();

  // ---- sources ------------------------------------------------------------
  const kinds = data.sources?.kinds ?? {};
  const sources = Array.isArray(data.sources?.sources) ? data.sources.sources : [];
  if (!sources.length) err('sources.json', 'has no sources');
  for (const s of sources) {
    const where = `sources.json ${s?.id ?? '(no id)'}`;
    if (!isText(s.id) || !SLUG.test(s.id)) err(where, 'id must be lower-case words joined by hyphens');
    if (sourceById.has(s.id)) err(where, 'duplicate id');
    sourceById.set(s.id, s);
    for (const field of ['cite', 'title', 'publisher']) {
      if (!isText(s[field])) err(where, `missing ${field}`);
    }
    if (!httpsUrl(s.url)) err(where, 'url must be an https:// address');
    if (!Object.hasOwn(kinds, s.kind)) err(where, `unknown kind "${s.kind}"`);
    if (s.date === undefined && s.accessed === undefined) err(where, 'needs a date, or an accessed date if the page is undated');
    if (s.date !== undefined && !isDate(s.date)) err(where, `date "${s.date}" is not YYYY, YYYY-MM or YYYY-MM-DD`);
    if (s.accessed !== undefined && !isFullDate(s.accessed)) err(where, `accessed "${s.accessed}" is not YYYY-MM-DD`);
  }

  /** Check a list of source ids at a location, and remember that they were used. */
  const checkSources = (where, ids, { required = true } = {}) => {
    if (!Array.isArray(ids)) {
      err(where, 'sources must be a list');
      return [];
    }
    if (required && ids.length === 0) err(where, 'has no source');
    const found = [];
    for (const id of ids) {
      if (!sourceById.has(id)) err(where, `cites unknown source "${id}"`);
      else {
        used.add(id);
        found.push(sourceById.get(id));
      }
    }
    if (new Set(ids).size !== ids.length) err(where, 'cites the same source twice');
    return found;
  };

  /** Check a statement's wording: present, short, and free of long quotations. */
  const checkProse = (where, text, { optional = false, marks = false } = {}) => {
    if (!isText(text)) {
      if (!optional) err(where, 'is empty');
      return;
    }
    if (!marks && /\[\[|\]\]/.test(text)) err(where, 'has double square brackets; they mark the workflow in a call and belong only in a verdict');
    if (words(text).length > MAX_STATEMENT_WORDS) {
      err(where, `runs to ${words(text).length} words; keep statements to ${MAX_STATEMENT_WORDS} or fewer`);
    }
    for (const match of text.matchAll(/"([^"]+)"/g)) {
      const count = words(match[1]).length;
      if (count > MAX_QUOTED_WORDS) {
        err(where, `quotes ${count} words in a row; paraphrase, or keep quotations to ${MAX_QUOTED_WORDS} words`);
      }
    }
    if (/\bTODO\b|\bTBD\b|\bXXX\b/.test(text)) err(where, 'contains a placeholder');
  };

  // ---- workflows ----------------------------------------------------------
  const workflows = Array.isArray(data.workflows?.workflows) ? data.workflows.workflows : [];
  const workflowIds = new Set();
  const historyDates = new Set();
  if (!isText(data.workflows?.scope)) err('workflows.json', 'missing scope');
  if (!workflows.length) err('workflows.json', 'has no workflows');
  for (const w of workflows) {
    const where = `workflows.json ${w?.id ?? '(no id)'}`;
    if (!isText(w.id) || !SLUG.test(w.id)) err(where, 'id must be lower-case words joined by hyphens');
    if (workflowIds.has(w.id)) err(where, 'duplicate id');
    if (isText(w.id) && (RESERVED_IDS.has(w.id) || RESERVED_PREFIXES.some((prefix) => w.id.startsWith(prefix)))) {
      err(where, 'id is reserved for the page itself; choose another');
    }
    workflowIds.add(w.id);
    if (!isText(w.name)) err(where, 'missing name');
    if (w.also !== undefined && typeof w.also !== 'string') err(where, 'also must be text');
    if (!STAGES.includes(w.stage)) err(where, `unknown stage "${w.stage}"`);
    if (!Number.isInteger(w.pos) || w.pos < 0 || w.pos > 100) err(where, 'pos must be a whole number from 0 to 100');
    else if (STAGES.includes(w.stage) && stageOf(w.pos) !== w.stage) {
      err(where, `pos ${w.pos} falls in "${stageOf(w.pos)}", not "${w.stage}"`);
    }
    if (!CONFIDENCE.includes(w.confidence)) err(where, `unknown confidence "${w.confidence}"`);

    checkProse(`${where} verdict`, w.verdict, { marks: true });
    if (isText(w.name) && isText(w.verdict)) {
      const at = `${where} verdict`;
      if (!namesWorkflow(w.name, w.verdict)) {
        warn(at, `does not name the workflow; say "${w.name}" in it, so that the call makes sense away from its heading`);
      }
      // The page highlights the workflow's name inside its call. The data says where it is.
      const marked = [...w.verdict.matchAll(MARKED)].map((match) => match[1]);
      const brackets = (w.verdict.match(/\[\[|\]\]/g) ?? []).length;
      if (brackets !== marked.length * 2) err(at, 'has unmatched double square brackets');
      else if (marked.length !== 1) {
        warn(at, `marks ${marked.length} phrases; put double square brackets around the workflow's name, once, as in "[[Ralph loops]] are fading"`);
      } else if (!sharesWord(w.name, marked[0])) {
        warn(at, `marks "${marked[0]}", which is not the workflow's name; mark the words that name "${w.name}"`);
      }
    }
    const verdictSources = checkSources(`${where} verdict`, w.verdictSources);
    if (verdictSources.length && verdictSources.every((s) => s.kind === 'thread')) {
      err(`${where} verdict`, 'rests only on community threads; a call needs a source that shows its work');
    }
    checkProse(`${where} advice`, w.advice);
    checkSources(`${where} advice`, w.adviceSources ?? [], { required: false });
    checkProse(`${where} caveat`, w.caveat, { optional: true });
    const caveatSources = checkSources(`${where} caveat`, w.caveatSources ?? [], { required: false });
    if (!isText(w.caveat) && caveatSources.length) err(`${where} caveat`, 'has sources but no text');
    checkProse(`${where} also`, w.also, { optional: true });

    const evidence = Array.isArray(w.evidence) ? w.evidence : [];
    if (!evidence.length) err(where, 'has no evidence');
    const backing = new Set();
    evidence.forEach((e, i) => {
      const at = `${where} evidence[${i}]`;
      if (!STANCES.includes(e.stance)) err(at, `unknown stance "${e.stance}"`);
      checkProse(at, e.text);
      const cited = checkSources(at, e.sources);
      if (e.stance === 'for') {
        for (const s of cited) if (s.kind !== 'thread') backing.add(siteOf(s.url));
      }
    });
    const against = evidence.filter((e) => e.stance === 'against').length;
    if (w.confidence === 'contested' && against === 0) {
      err(where, 'is marked contested but shows no evidence against');
    }
    if (w.confidence === 'settled') {
      if (against > 0) err(where, 'is marked settled but lists evidence against; use likely or contested');
      if (backing.size < 2) err(where, 'is marked settled but its supporting evidence comes from fewer than two independent sites');
    }

    (w.milestones ?? []).forEach((m, i) => {
      const at = `${where} milestones[${i}]`;
      if (!isDate(m.date)) err(at, `date "${m.date}" is not YYYY, YYYY-MM or YYYY-MM-DD`);
      checkProse(at, m.text);
      checkSources(at, m.sources);
    });

    const history = Array.isArray(w.history) ? w.history : [];
    if (!history.length) err(where, 'has no history; record the first placement');
    history.forEach((h, i) => {
      const at = `${where} history[${i}]`;
      if (!isFullDate(h.date)) err(at, `date "${h.date}" is not YYYY-MM-DD`);
      else historyDates.add(h.date);
      if (!STAGES.includes(h.stage)) err(at, `unknown stage "${h.stage}"`);
      if (!Number.isInteger(h.pos)) err(at, 'pos must be a whole number');
      if (!isText(h.note)) err(at, 'needs a note saying why');
      if (i > 0 && sortKey(h.date) <= sortKey(history[i - 1].date)) err(at, 'history must run oldest to newest, one entry per day');
    });
    const last = history.at(-1);
    if (last && (last.stage !== w.stage || last.pos !== w.pos)) {
      err(where, `stage and pos (${w.stage}, ${w.pos}) differ from the latest history entry (${last.stage}, ${last.pos}); add a history entry for the move`);
    }
  }

  // ---- models -------------------------------------------------------------
  const m = data.models ?? {};
  if (!isFullDate(m.asOf)) err('models.json', 'asOf must be YYYY-MM-DD');
  if (!isText(m.indexVersion)) err('models.json', 'missing indexVersion');
  checkSources('models.json basisSources', m.basisSources ?? []);
  if (!isText(m.attribution?.name) || !httpsUrl(m.attribution?.url)) err('models.json', 'attribution needs a name and an https url');
  checkProse('models.json note', m.note);
  const scales = m.scales ?? {};
  if (!isFullDate(m.manualAsOf)) err('models.json', 'manualAsOf must be YYYY-MM-DD');
  if (typeof m.automatedRefresh !== 'boolean') err('models.json', 'automatedRefresh must be true or false');
  // What the digest publishes is a setting the owner makes, never a default:
  // see src/digest.mjs, and "Their terms" in README.md for when each is in order.
  for (const key of ['levels', 'ranks']) {
    if (typeof m.publish?.[key] !== 'boolean') err('models.json', `publish.${key} must be true or false`);
  }
  if (m.automatedRefresh === true && m.publish?.levels !== true) {
    err('models.json', 'automatedRefresh is on while publish.levels is off: the daily run would write levels that the pages do not show. Switch them on together, once a plan covers publishing the levels');
  }
  // The file is public for as long as the repository is, so it carries their credit itself.
  if (isText(m.attribution?.name) && !(isText(m.notice) && m.notice.startsWith(`${derivedCredit(m.attribution)}.`))) {
    err('models.json', `notice must open with "${derivedCredit(m.attribution)}." and go on to say that the digest is not their work or their view`);
  }
  for (const [key, scale] of Object.entries(scales)) {
    const where = `models.json scales.${key}`;
    if (!isText(scale.label) || !isText(scale.basis)) err(where, 'needs a label and a basis');
    if (!isText(scale.rule)) err(where, 'needs a rule saying how levels are assigned');
    checkSources(where, [scale.source]);
    if (!scale.levels || !Object.keys(scale.levels).length) err(where, 'has no levels');
    if (!['api', 'manual'].includes(scale.refresh)) err(where, 'refresh must be "api" or "manual"');
    if (scale.refresh === 'api') {
      const steps = Array.isArray(scale.bands?.steps) ? scale.bands.steps : [];
      if (!steps.length) err(where, 'is refreshed through the API, so it needs bands.steps');
      steps.forEach((step, i) => {
        if (!Object.hasOwn(scale.levels ?? {}, step.level)) err(where, `bands step ${i} names a level that is not in levels`);
        const bounded = typeof step.atLeast === 'number' || typeof step.below === 'number';
        if (!bounded && i !== steps.length - 1) err(where, `bands step ${i} has no bound; only the last step may be open`);
      });
      const last = steps.at(-1);
      if (last && (typeof last.atLeast === 'number' || typeof last.below === 'number')) err(where, 'the last bands step must be open, to catch every remaining value');
    }
  }
  (m.picks ?? []).forEach((p, i) => {
    const where = `models.json picks[${i}]`;
    if (!isText(p.job) || !isText(p.reach)) err(where, 'needs a job and a model to reach for');
    checkProse(`${where} why`, p.why);
    checkSources(where, p.sources);
  });
  const modelIds = new Set();
  const models = Array.isArray(m.models) ? m.models : [];
  if (!models.length) err('models.json', 'has no models');
  for (const model of models) {
    const where = `models.json ${model?.id ?? '(no id)'}`;
    if (!isText(model.id) || !SLUG.test(model.id)) err(where, 'id must be lower-case words joined by hyphens');
    if (modelIds.has(model.id)) err(where, 'duplicate id');
    modelIds.add(model.id);
    for (const field of ['name', 'maker']) if (!isText(model[field])) err(where, `missing ${field}`);
    if (!isDate(model.released)) err(where, `released "${model.released}" is not a date`);
    if (!LICENSES.includes(model.license)) err(where, `license must be one of ${LICENSES.join(', ')}`);
    checkSources(`${where} page`, [model.page]);
    if (model.aaName !== undefined && !isText(model.aaName)) err(where, 'aaName, when given, is the name Artificial Analysis lists the model under');
    for (const [key, level] of Object.entries(model.levels ?? {})) {
      if (!scales[key]) err(where, `level "${key}" has no matching scale`);
      else if (!Object.hasOwn(scales[key].levels, level)) err(where, `"${level}" is not a level of ${key}`);
    }
    for (const key of Object.keys(scales)) {
      if (!Object.hasOwn(model.levels ?? {}, key)) err(where, `missing level for ${key}`);
    }
    for (const list of ['use', 'avoid']) {
      const items = Array.isArray(model[list]) ? model[list] : [];
      if (!items.length) err(where, `needs at least one "${list}" item`);
      items.forEach((item, i) => {
        checkProse(`${where} ${list}[${i}]`, item.text);
        checkSources(`${where} ${list}[${i}]`, item.sources);
      });
    }
    if (model.tip) {
      checkProse(`${where} tip`, model.tip.text);
      checkSources(`${where} tip`, model.tip.sources);
    }
  }

  // A model's place in one of their orderings is one of their data points, so
  // a line that gives one is marked, and the pages show it only while
  // publish.ranks is on. A line that reads like a rank and is not marked is a
  // warning: reword it, or mark it.
  for (const { where, text, line } of digestLines({ picks: m.picks, models })) {
    const at = `models.json ${where}`;
    if (line.rank !== undefined && typeof line.rank !== 'boolean') err(at, 'rank must be true or false');
    const found = line.rank === true ? null : rankTalk(text);
    if (found) warn(at, `reads like a rank ("${found}"); a model's place in one of their orderings is their data point, so mark the line "rank": true, or say it without the place`);
  }

  // ---- changelog ----------------------------------------------------------
  const entries = Array.isArray(data.changelog?.entries) ? data.changelog.entries : [];
  if (!entries.length) err('changelog.json', 'has no entries');
  const entryDates = new Set();
  // The log tells a reader what changed and what to do about it. Text about
  // the day's reading itself is only a warning, so the site still publishes.
  const checkForReaders = (where, text) => {
    if (!isText(text)) return;
    const found = PROCESS_TALK.map((pattern) => text.match(pattern)).find(Boolean);
    if (found) warn(where, `describes how the site is made ("${found[0]}"); say what changed for a reader, and put the rest in the pull request`);
  };
  entries.forEach((entry, i) => {
    const where = `changelog.json ${entry?.date ?? `[${i}]`}`;
    if (!isFullDate(entry.date)) err(where, 'date must be YYYY-MM-DD');
    if (entryDates.has(entry.date)) err(where, 'duplicate date; one entry per day');
    entryDates.add(entry.date);
    if (i > 0 && sortKey(entry.date) >= sortKey(entries[i - 1].date)) err(where, 'entries must run newest first');
    if (!isText(entry.title)) err(where, 'missing title');
    checkForReaders(`${where} title`, entry.title);
    checkProse(`${where} summary`, entry.summary);
    checkForReaders(`${where} summary`, entry.summary);
    (entry.items ?? []).forEach((item, k) => {
      const at = `${where} items[${k}]`;
      if (!CHANGE_TYPES.includes(item.type)) err(at, `unknown type "${item.type}"`);
      checkProse(at, item.text);
      checkForReaders(at, item.text);
      checkSources(at, item.sources);
      if (item.workflow !== undefined && !workflowIds.has(item.workflow)) err(at, `names unknown workflow "${item.workflow}"`);
      if (TYPES_THAT_NAME_AN_ENTRY.includes(item.type) && item.workflow === undefined) err(at, `a "${item.type}" item must name its workflow`);
      // A note that bears on an entry says which way it points, relative to
      // that entry's call. Leaving the stance out is only a warning, so a note
      // written before this rule still publishes, under a plainer label.
      if (item.stance !== undefined) {
        if (item.type !== 'note') err(at, 'only a "note" item has a stance');
        else if (!NOTE_STANCES.includes(item.stance)) err(at, `unknown stance "${item.stance}"; a note's stance is one of ${NOTE_STANCES.join(', ')}`);
        else if (item.workflow === undefined) err(at, 'has a stance but names no workflow; a stance is toward one entry\'s call');
      } else if (item.type === 'note' && item.workflow !== undefined) {
        warn(at, `names a workflow but has no stance, so the page can only show it as "${NOTE_LABEL_WITHOUT_STANCE}"; add a stance: ${NOTE_STANCES.join(', ')}`);
      }
    });
  });
  for (const date of historyDates) {
    if (!entryDates.has(date)) err('changelog.json', `a workflow was placed or moved on ${date} but the log has no entry for that day`);
  }

  // ---- watchlist ----------------------------------------------------------
  const watch = Array.isArray(data.watchlist?.sources) ? data.watchlist.sources : [];
  if (!watch.length) err('watchlist.json', 'has no sources');
  watch.forEach((item, i) => {
    const where = `watchlist.json ${item?.name ?? `[${i}]`}`;
    if (!isText(item.name) || !isText(item.why)) err(where, 'needs a name and a reason');
    if (!httpsUrl(item.url)) err(where, 'url must be an https:// address');
  });

  // ---- site ---------------------------------------------------------------
  const site = data.site ?? {};
  for (const field of ['title', 'tagline', 'description', 'language']) {
    if (!isText(site[field])) err('site.json', `missing ${field}`);
  }
  if (site.url) {
    if (!httpsUrl(site.url)) err('site.json', 'url must be an https:// address, or empty until the site has one');
    else if (site.url.endsWith('/')) err('site.json', 'url must not end with a slash');
  }
  if (!isText(site.maintainer?.name)) err('site.json', 'missing maintainer.name');
  if (typeof site.updates?.automerge !== 'boolean') err('site.json', 'updates.automerge must be true or false');

  for (const s of sources) {
    if (!used.has(s.id)) warn(`sources.json ${s.id}`, 'is not cited anywhere');
  }

  return { errors, warnings };
}
