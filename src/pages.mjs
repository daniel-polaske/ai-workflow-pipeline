// Page templates. Everything here is a pure function of the data.

import { html, raw, esc, prose, markedProse } from './html.mjs';
import { changeLabel } from './changes.mjs';
import { STAGES, STAGE_LABEL, STAGE_ACTION, STAGE_RANGE, colorAt, gradientStops, stageColor } from './color.mjs';
import { longDate, shortDate, sortKey } from './dates.mjs';
import { strip, stripStages } from './strip.mjs';
import { sourceWhen } from './cite.mjs';
import { DERIVED_LEAD, independence, shownDigest } from './digest.mjs';

// ---- wording ---------------------------------------------------------------
//
// The pages say what to do, and why, with sources. They do not describe how
// the site is made: that belongs in the repository, not in front of a reader.

export const STAGE_BLURB = {
  dead: 'Frontier models have made these unnecessary. Keeping them costs tokens, time or quality.',
  dying: 'Still common, but the reason for them is going or gone.',
  alive: 'These earn their place with today’s frontier models.',
  born: 'New and promising, not yet proven. Test on low-risk work first.',
};

export const CONFIDENCE_LABEL = {
  settled: 'Settled',
  likely: 'Likely',
  contested: 'Contested',
  early: 'Early signal',
};

/** What a reader should do with a call at each level of confidence, and why. */
export const CONFIDENCE_MEANING = {
  settled: 'Act on it. Independent sources agree, and none argues the other way.',
  likely: 'Act on it, and expect refinements. The evidence points one way, with little pushback.',
  contested: 'Read both sides before you act. Credible people disagree, and the call could move.',
  early: 'Test it on low-risk work first. One or two sources so far.',
};

const STANCE_LABEL = { for: 'For', against: 'Against', context: 'Context' };

const KIND_ORDER = ['guide', 'essay', 'research', 'radar', 'docs', 'vendor', 'benchmark', 'press', 'project', 'thread'];

const NAV = [
  { path: '/start/', label: 'Start here' },
  { path: '/', label: 'Timeline' },
  { path: '/models/', label: 'Models' },
  { path: '/log/', label: 'Daily log' },
  { path: '/sources/', label: 'Sources and method' },
];

// ---- small pieces ------------------------------------------------------------

const GLYPH = {
  dead: '<circle cx="8" cy="8" r="5" fill="none" stroke="currentColor" stroke-width="2"/>',
  dying: '<circle cx="8" cy="8" r="5" fill="none" stroke="currentColor" stroke-width="2"/><path d="M8 3a5 5 0 0 0 0 10z" fill="currentColor"/>',
  alive: '<circle cx="8" cy="8" r="6" fill="currentColor"/>',
  born: '<circle cx="8" cy="8" r="5" fill="none" stroke="currentColor" stroke-width="2" stroke-dasharray="2.1 2.1"/><circle cx="8" cy="8" r="1.9" fill="currentColor"/>',
};

/** The stage mark: an empty ring, a half disc, a full disc, a dotted ring. Shape carries the stage without color. */
export const glyph = (stage) => raw(`<svg class="glyph glyph-${stage}" viewBox="0 0 16 16" width="16" height="16" aria-hidden="true">${GLYPH[stage]}</svg>`);

const plural = (n, one, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

/** The credit for the digest, with their name linked: "Based on data from Artificial Analysis". */
const basedOn = (models) => html`${DERIVED_LEAD} <a href="${models.attribution.url}">${models.attribution.name}</a>`;

/** How many statements on the pages cite each source. A statement the digest withholds is not counted. */
export function citationCounts(data) {
  const counts = new Map();
  const add = (ids) => {
    for (const id of ids ?? []) counts.set(id, (counts.get(id) ?? 0) + 1);
  };
  for (const w of data.workflows.workflows) {
    add(w.verdictSources);
    add(w.adviceSources);
    add(w.caveatSources);
    for (const e of w.evidence ?? []) add(e.sources);
    for (const m of w.milestones ?? []) add(m.sources);
  }
  const digest = shownDigest(data.models);
  add(data.models.basisSources);
  if (digest.levels) for (const scale of Object.values(data.models.scales)) add([scale.source]);
  for (const p of digest.picks) add(p.sources);
  for (const m of digest.models) {
    for (const u of m.use) add(u.sources);
    for (const u of m.avoid) add(u.sources);
    if (m.tip) add(m.tip.sources);
  }
  for (const entry of data.changelog.entries) for (const item of entry.items ?? []) add(item.sources);
  return counts;
}

/** Workflows oldest-dead first, newest-born last: the order of the timeline. */
export const byPosition = (workflows) => [...workflows].sort((a, b) => a.pos - b.pos);

// ---- generated CSS -----------------------------------------------------------

/**
 * Per-entry colors and type settings, emitted as CSS so the HTML carries no
 * inline styles. Each row of the timeline gets the gradient segment between
 * its own position and the next row's, so the rail reads as one continuous
 * gradient down the page.
 */
export function generatedCss(workflows) {
  const sorted = byPosition(workflows);
  const rows = [];
  for (const stage of STAGES) {
    const [from, to] = STAGE_RANGE[stage];
    const items = sorted.filter((w) => w.stage === stage);
    rows.push({ id: `stage-${stage}`, top: from, bottom: items[0]?.pos ?? to });
    items.forEach((w, i) => rows.push({ id: w.id, top: w.pos, bottom: items[i + 1]?.pos ?? to, pos: w.pos }));
  }
  const light = [];
  const dark = [];
  for (const row of rows) {
    light.push(`#${row.id}{--c0:${colorAt(row.top, 'light')};--c1:${colorAt(row.bottom, 'light')}}`);
    dark.push(`#${row.id}{--c0:${colorAt(row.top, 'dark')};--c1:${colorAt(row.bottom, 'dark')}}`);
  }
  const stops = (mode) => gradientStops(mode).map((s, i) => `--g${i}:${s.color}`).join(';');
  const stages = (mode) => STAGES.map((s) => `--${s}:${stageColor(s, mode)}`).join(';');
  const classes = gradientStops('light').map((_, i) => `.gs-${i}{stop-color:var(--g${i})}`).join('');
  return [
    `:root{${stops('light')};${stages('light')}}`,
    light.join(''),
    classes,
    `@media (prefers-color-scheme:dark){:root{${stops('dark')};${stages('dark')}}${dark.join('')}}`,
  ].join('\n');
}

// ---- timeline page -------------------------------------------------------------

/** One line of the daily log. An item about an entry ends with what to do about that entry today. */
function changeItem(ctx, item, workflowsById) {
  const w = item.workflow ? workflowsById.get(item.workflow) : null;
  return html`<li class="chg"><span class="lead">${changeLabel(item)}.</span> ${prose(item.text)}${ctx.cite(item.sources)}${
    w ? html` <span class="chg-entry">${STAGE_ACTION[w.stage]}: <a href="${ctx.link('/', w.id)}">${prose(w.name)}</a>.</span>` : ''
  }</li>`;
}

function readingBlock(ctx, entry, workflowsById, { heading = 'h2', id = null, latest = false } = {}) {
  const open = raw(`<${heading}${id ? ` id="${esc(id)}"` : ''}>`);
  const close = raw(`</${heading}>`);
  return html`${open}${latest ? 'Latest: ' : ''}${longDate(entry.date)}${close}
    <p class="reading-summary"><strong>${prose(entry.title)}.</strong> ${prose(entry.summary)}</p>
    ${entry.items?.length ? html`<ul class="changes">${entry.items.map((item) => changeItem(ctx, item, workflowsById))}</ul>` : ''}`;
}

function movedNote(w, latestDate) {
  const history = w.history ?? [];
  if (history.length < 2) return '';
  const last = history.at(-1);
  const prev = history.at(-2);
  if (last.date !== latestDate) return '';
  if (prev.stage !== last.stage) return `Moved here from ${STAGE_LABEL[prev.stage]} on ${shortDate(last.date)}.`;
  if (prev.pos === last.pos) return '';
  return `Moved ${last.pos < prev.pos ? 'toward dead' : 'toward new'} on ${shortDate(last.date)}.`;
}

function workflowEntry(ctx, w, latestDate) {
  const counts = { for: 0, against: 0, context: 0 };
  for (const e of w.evidence) counts[e.stance] += 1;
  const bits = [];
  if (counts.for) bits.push(`${counts.for} for`);
  if (counts.against) bits.push(`${counts.against} against`);
  if (counts.context) bits.push(`${counts.context} for context`);
  const milestones = [...(w.milestones ?? [])].sort((a, b) => sortKey(a.date).localeCompare(sortKey(b.date)));
  const moved = movedNote(w, latestDate);

  return html`<article class="wf" id="${w.id}" data-stage="${w.stage}">
    <span class="wf-node">${glyph(w.stage)}</span>
    <h3 class="wf-name"><a href="${ctx.link('/', w.id)}">${prose(w.name)}</a></h3>
    ${w.also ? html`<p class="wf-also">${prose(w.also)}</p>` : ''}
    ${moved ? html`<p class="wf-moved">${moved}</p>` : ''}
    <p class="wf-do"><span class="lead">What to do.</span> ${prose(w.advice)}${ctx.cite(w.adviceSources)}</p>
    <p class="wf-verdict"><span class="lead">${CONFIDENCE_LABEL[w.confidence]}.</span> ${markedProse(w.verdict)}${ctx.cite(w.verdictSources)}</p>
    ${w.caveat ? html`<p class="wf-except"><span class="lead">Except.</span> ${prose(w.caveat)}${ctx.cite(w.caveatSources)}</p>` : ''}
    <details class="wf-more">
      <summary>Evidence: ${bits.join(', ')}</summary>
      <ul class="evidence">
        ${w.evidence.map((e) => html`<li class="ev ev-${e.stance}"><span class="lead">${STANCE_LABEL[e.stance]}.</span> ${prose(e.text)}${ctx.cite(e.sources)}</li>`)}
      </ul>
      ${
        milestones.length
          ? html`<h4>Along the way</h4>
      <ol class="dated">${milestones.map((m) => html`<li><time datetime="${m.date}">${shortDate(m.date)}</time> ${prose(m.text)}${ctx.cite(m.sources)}</li>`)}</ol>`
          : ''
      }
      <h4>Placement</h4>
      <ol class="dated">${w.history.map((h) => html`<li><time datetime="${h.date}">${shortDate(h.date)}</time> ${STAGE_LABEL[h.stage]}. ${prose(h.note)}</li>`)}</ol>
    </details>
  </article>`;
}

function picksBlock(ctx, { heading = 'h2', linkToProfiles = true, byline = true } = {}) {
  const m = ctx.data.models;
  const { picks } = shownDigest(m);
  const open = raw(`<${heading}>`);
  const close = raw(`</${heading}>`);
  return html`${open}Which model for which job${close}
    ${byline ? html`<p class="byline">${basedOn(m)}, read on ${shortDate(m.asOf)}${ctx.cite(m.basisSources)}.</p>` : ''}
    <dl class="picks">
      ${picks.map((p) => html`<div class="pick"><dt>${prose(p.job)}</dt><dd><strong>${prose(p.reach)}</strong> ${prose(p.why)}${ctx.cite(p.sources)}</dd></div>`)}
    </dl>
    ${linkToProfiles ? html`<p class="more"><a href="${ctx.link('/models/')}">All ${m.models.length} models, with what to use each for and what to avoid</a></p>` : ''}`;
}

/**
 * The lens: a slider that magnifies part of the overview strip and shows what
 * to do about the workflow in focus. It ships hidden, and src/client.js
 * switches it on, so a page without scripts shows nothing that does not work.
 * The range input is the keyboard and screen-reader control; on screen, the
 * handle drawn on the strip's baseline is what moves. The card is filled from
 * the entry in the list below, so the advice and its sources are written in
 * one place only.
 */
function lensBlock(ctx, count) {
  const chevron = (d) => raw(`<svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true"><path d="${d}" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>`);
  return html`<div class="lens" hidden>
        <input class="lens-slider" type="range" min="1" max="${count}" step="1" value="${count}" aria-label="Lens on the timeline. Choose a workflow, from the longest dead to the newest." aria-describedby="lens-hint">
        <p class="lens-hint" id="lens-hint">Each line is a workflow. Drag the handle, or pick a line, to see what to do.</p>
        <div class="lens-card" hidden>
          <div class="lens-bar">
            <button type="button" class="lens-step" data-step="-1" aria-label="Previous workflow">${chevron('M10 3 5 8l5 5')}</button>
            <span class="lens-count"></span>
            <button type="button" class="lens-step" data-step="1" aria-label="Next workflow">${chevron('m6 3 5 5-5 5')}</button>
            <button type="button" class="lens-close">Close lens</button>
          </div>
          <p class="lens-stage"></p>
          <p class="lens-name"></p>
          <p class="lens-do"></p>
          <p class="lens-go"><a class="lens-link" href="${ctx.link('/', 'top')}">See why</a></p>
        </div>
      </div>`;
}

/** What a reader can do in each area of the site, keyed by the area's place in the navigation. */
const AREA_TEXT = {
  '/start/': () => 'New to this? Learn how to read it, act on it and keep up.',
  '/': ({ workflows }) => `See which of ${workflows} workflows to stop, wind down, keep or try.`,
  '/models/': ({ models }) => `Choose among ${models} models for each job, and see what each is not for.`,
  '/log/': () => 'Check what changed, and what to do about it.',
};

/**
 * The site's areas, named right under the headline. The front page is long,
 * and the model digest sits at the end of it: without this, a reader who does
 * not scroll that far never learns the digest or the daily log exist. The
 * names are the navigation's own, and each line says what to do there. The
 * first line sends a newcomer to the page that explains the rest.
 */
function areasBlock(ctx) {
  const counts = { workflows: ctx.data.workflows.workflows.length, models: ctx.data.models.models.length };
  const areas = NAV.filter((n) => AREA_TEXT[n.path]);
  return html`<nav class="areas" aria-label="What is on this site">
        <ul>
          ${areas.map((n) => html`<li><a href="${n.path === '/' ? ctx.link('/', 'workflows') : ctx.link(n.path)}"><span class="lead">${n.label}.</span> ${AREA_TEXT[n.path](counts)}</a></li>`)}
        </ul>
      </nav>`;
}

export function timelinePage(ctx) {
  const { data } = ctx;
  const workflows = byPosition(data.workflows.workflows);
  const byId = new Map(workflows.map((w) => [w.id, w]));
  const latest = data.changelog.entries[0];
  const count = (stage) => workflows.filter((w) => w.stage === stage).length;
  const hrefFor = (id) => ctx.link('/', id);

  const main = html`
    <section class="hero" id="top">
      <h1 class="headline">Which AI workflows are <span class="hw hw-dead">dead</span>, <span class="hw hw-dying">dying</span>, <span class="hw hw-alive">alive</span> and <span class="hw hw-born">being born</span></h1>
      ${areasBlock(ctx)}
    </section>

    <section class="strip" id="strip">
      <div class="strip-frame">
        ${raw(strip(workflows, { shape: 'wide', href: hrefFor }))}
        ${raw(strip(workflows, { shape: 'narrow', href: hrefFor }))}
        ${raw(stripStages(workflows, { href: hrefFor }))}
        <a class="strip-tip" href="${ctx.link('/', 'top')}" hidden></a>
      </div>
      ${lensBlock(ctx, workflows.length)}
    </section>

    <section class="reading" id="today">
      ${readingBlock(ctx, latest, byId, { latest: true })}
      <p class="more"><a href="${ctx.link('/log/')}">The daily log</a></p>
    </section>

    <div class="tl-wrap" id="workflows">
    <nav class="stagenav" aria-label="Jump to a stage">
      ${STAGES.map((s) => html`<a href="${ctx.link('/', s)}" data-stage="${s}">${glyph(s)}<span>${STAGE_LABEL[s]}</span> <span class="n">${count(s)}</span></a>`)}
    </nav>

    <div class="timeline">
      ${STAGES.map(
        (stage) => html`<section class="stage" id="${stage}" data-stage="${stage}">
        <header class="stage-head" id="stage-${stage}">
          <h2>${STAGE_LABEL[stage]}</h2>
          <p><strong>${STAGE_ACTION[stage]}.</strong> ${STAGE_BLURB[stage]}</p>
        </header>
        ${workflows.filter((w) => w.stage === stage).map((w) => workflowEntry(ctx, w, latest.date))}
      </section>`,
      )}
    </div>
    </div>

    <p class="scope">${prose(data.workflows.scope)} <button type="button" class="toggle-all" hidden>Open all evidence</button></p>

    <section class="digest" id="picks">
      ${picksBlock(ctx)}
    </section>`;

  return {
    path: '/',
    slug: 'home',
    title: `${data.site.title}: ${data.site.tagline.charAt(0).toLowerCase()}${data.site.tagline.slice(1)}`,
    fullTitle: true,
    description: data.site.description,
    main,
  };
}

// ---- models page ---------------------------------------------------------------

/** When the levels were read: one date, or two once some levels are refreshed more often than the rest. */
function refreshLine(m) {
  if (!m.automatedRefresh) return `Read on ${shortDate(m.asOf)}.`;
  const names = (mode) => Object.values(m.scales).filter((scale) => scale.refresh === mode).map((scale) => scale.label.toLowerCase());
  const list = (items) => (items.length > 1 ? `${items.slice(0, -1).join(', ')} and ${items.at(-1)}` : items[0]);
  const often = list(names('api'));
  return `${often.charAt(0).toUpperCase()}${often.slice(1)} read on ${shortDate(m.asOf)}; ${list(names('manual'))} on ${shortDate(m.manualAsOf)}.`;
}

function licenseText(model) {
  return model.license === 'open' ? model.licenseNote ?? 'Open weights' : 'Proprietary';
}

export function modelsPage(ctx) {
  const m = ctx.data.models;
  // Which levels and lines are published is set in the data: see src/digest.mjs.
  const digest = shownDigest(m);
  const scaleKeys = Object.keys(m.scales);
  const lines = (items) => html`<ul class="uses">${items.map((u) => html`<li>${prose(u.text)}${ctx.cite(u.sources)}</li>`)}</ul>`;
  const main = html`
    <section class="page-head">
      <h1>Model digest</h1>
      <p class="lede">What to use each leading model for, and what to avoid. Test on your own tasks before you commit: benchmarks are not your workload.</p>
      <p class="byline">${basedOn(m)}. ${refreshLine(m)} ${m.indexVersion}${ctx.cite(m.basisSources)}. ${prose(m.note)} ${independence(ctx.data.site, m.attribution, 'This digest')}</p>
    </section>

    <section class="digest">
      ${picksBlock(ctx, { linkToProfiles: false, byline: false })}
    </section>

    ${
      digest.levels
        ? html`<section class="levels-table">
      <h2>Levels at a glance</h2>
      <div class="table-wrap" tabindex="0" role="region" aria-label="Levels for each model">
        <table>
          <thead><tr><th scope="col">Model</th>${scaleKeys.map((k) => html`<th scope="col">${m.scales[k].label}</th>`)}</tr></thead>
          <tbody>
            ${digest.models.map(
              (model) => html`<tr><th scope="row"><a href="${ctx.link('/models/', `m-${model.id}`)}">${model.name}</a></th>${scaleKeys.map((k) => html`<td>${m.scales[k].levels[model.levels[k]]}</td>`)}</tr>`,
            )}
          </tbody>
        </table>
      </div>
      <details class="rules">
        <summary>What the levels mean</summary>
        <dl>
          ${scaleKeys.map((k) => html`<div><dt>${m.scales[k].label}</dt><dd>${prose(m.scales[k].basis)}${ctx.cite([m.scales[k].source])}. ${prose(m.scales[k].rule)}</dd></div>`)}
        </dl>
      </details>
    </section>`
        : ''
    }

    <section class="models">
      <h2>Model by model</h2>
      ${digest.models.map(
        (model) => html`<article class="model" id="m-${model.id}">
        <h3>${model.name}</h3>
        <p class="model-meta">${model.maker}. Released ${shortDate(model.released)}. ${prose(licenseText(model))}. <a href="${ctx.sourcesById.get(model.page).url}">Its figures on ${m.attribution.name}</a></p>
        ${
          digest.levels
            ? html`<dl class="levels">
          ${scaleKeys.map((k) => html`<div><dt>${m.scales[k].label}</dt><dd>${m.scales[k].levels[model.levels[k]]}</dd></div>`)}
        </dl>`
            : ''
        }
        ${model.use.length ? html`<h4>Use it for</h4>
        ${lines(model.use)}` : ''}
        ${model.avoid.length ? html`<h4>Not for</h4>
        ${lines(model.avoid)}` : ''}
        ${model.tip ? html`<p class="tip"><span class="lead">Tip.</span> ${prose(model.tip.text)}${ctx.cite(model.tip.sources)}</p>` : ''}
      </article>`,
      )}
    </section>`;

  return {
    path: '/models/',
    slug: 'models',
    title: 'Model digest',
    description: `What to use each leading model for and what to avoid, based on data from ${m.attribution.name} read on ${shortDate(m.asOf)}.`,
    main,
  };
}

// ---- log page ------------------------------------------------------------------

export function logPage(ctx) {
  const { data } = ctx;
  const byId = new Map(data.workflows.workflows.map((w) => [w.id, w]));
  const main = html`
    <section class="page-head">
      <h1>Daily log</h1>
      <p class="lede">What changed each day, and what to do about it.</p>
    </section>
    ${data.changelog.entries.map((entry) => html`<article class="reading" id="d-${entry.date}">${readingBlock(ctx, entry, byId)}</article>`)}`;
  return {
    path: '/log/',
    slug: 'log',
    title: 'Daily log',
    description: 'What changed each day on the timeline and in the model digest, and what to do about it.',
    main,
  };
}

// ---- start here ----------------------------------------------------------------

/** The four stages, each with what to do about a workflow in it. `href`, when given, links a stage's name to its list. */
function stageDefs({ href = null } = {}) {
  return html`<dl class="defs">
        ${STAGES.map((s) => html`<div><dt>${glyph(s)} ${href ? html`<a href="${href(s)}">${STAGE_LABEL[s]}</a>` : STAGE_LABEL[s]}</dt><dd><strong>${STAGE_ACTION[s]}.</strong> ${STAGE_BLURB[s]}</dd></div>`)}
      </dl>`;
}

/** The four levels of confidence, each with what to do with a call at that level. */
function confidenceDefs() {
  return html`<dl class="defs">
        ${Object.keys(CONFIDENCE_MEANING).map((c) => html`<div><dt>${CONFIDENCE_LABEL[c]}</dt><dd>${CONFIDENCE_MEANING[c]}</dd></div>`)}
      </dl>`;
}

/**
 * The one page that explains the site: what it is for, how to read it, how to
 * act on what it says and how to keep up. It is written for someone who has
 * never seen the timeline and may be new to working with AI models. Every
 * other page leaves explanation out, so this is where a newcomer is sent,
 * from the navigation and from the top of the front page.
 */
export function startPage(ctx) {
  const { data } = ctx;
  const { site, models: m } = data;
  const workflows = data.workflows.workflows;
  const byId = new Map(workflows.map((w) => [w.id, w]));
  const inStage = (stage) => workflows.filter((w) => w.stage === stage).length;
  const stageLink = (stage, text) => html`<a href="${ctx.link('/', stage)}">${text}</a>`;
  // A link to an entry on the timeline, or plain words if the entry is no longer there.
  const entry = (id, fallback) => {
    const w = byId.get(id);
    return w ? html`<a href="${ctx.link('/', w.id)}">${prose(w.name)}</a>` : fallback;
  };
  const maintainer = site.maintainer.url ? html`<a href="${site.maintainer.url}">${site.maintainer.name}</a>` : site.maintainer.name;
  // One entry walked through, so the steps are not abstract. Everything said
  // about it is read from its own data, so the example cannot go stale.
  const example = byId.get('instruction-bloat') ?? workflows.find((w) => w.stage === 'dying') ?? workflows[0];
  // The digest marks its strongest models with a level only while it shows levels.
  const topTier = shownDigest(m).levels ? m.scales.capability?.levels?.top : null;
  const feed = ctx.single ? '' : html` Or follow the <a href="${ctx.asset('feed.xml')}">feed</a> in a feed reader, and the changes come to you.`;

  // The words a newcomer meets on the timeline, most used first.
  const words = [
    ['Workflow', 'A repeatable way of working with an AI model: a prompting habit, a set-up, a review step.'],
    ['Frontier model', `One of the most capable models available now.${topTier ? ` The model digest marks them “${topTier}”.` : ''}`],
    ['Agent', 'A model working in a loop: it reads, uses tools, checks the result and carries on until the task is done.'],
    ['Harness', 'The program around the model that gives it tools, files, memory and rules. A coding agent’s app is a harness.'],
    ['Tool', 'Something an agent can do besides write text: run a command, read a file, search the web.'],
    ['Check', 'Anything that returns pass or fail with no person judging: a test, a linter, a build.'],
    ['Context', 'What the model can see at one time: your instructions, the files it has read and the conversation so far.'],
    ['Skill', 'A short written procedure that an agent loads when a task calls for it.'],
    ['Subagent', 'A second agent that the first one hands part of the work to.'],
    ['Sandbox', 'A restricted environment that limits what an agent can read, change or reach.'],
    ['Token', 'The unit a model reads and writes in: a word or a piece of one. Usage is billed in tokens.'],
  ];

  const main = html`
    <section class="page-head">
      <h1>Start here</h1>
      <p class="lede">AI models change faster than working habits. This guide tells you which habits to stop, wind down, keep and try, and which model to use for which job.</p>
    </section>

    <section class="method">
      <h2>What this is for</h2>
      <p>A way of working with an AI model goes out of date. The careful prompt, the extra review step or the elaborate set-up that helped an older model can cost time, money or quality with a newer one. From the inside it is hard to tell which habits those are.</p>
      <p>This guide keeps track. The <a href="${ctx.link('/')}">timeline</a> sorts ${workflows.length} ways of working, which it calls workflows, along a line from dead to being born. It says what to do about each one and shows the sources behind the call. The <a href="${ctx.link('/models/')}">model digest</a> says which of ${m.models.length} models to use for which job. The <a href="${ctx.link('/log/')}">daily log</a> records what changed each day.</p>

      <h2>How it works</h2>
      <p>Every workflow sits in one of four stages, and the stage tells you what to do:</p>
      ${stageDefs({ href: (stage) => ctx.link('/', stage) })}
      <p>On the front page, each line in the drawing is one workflow. Drag the handle, or pick a line, to see what to do about it.</p>
      <p>Open any entry on the timeline and read it from the top:</p>
      <ol class="rules-list">
        <li><strong>What to do.</strong> The action to take. If you read one line, read this one.</li>
        <li><strong>The call.</strong> Why, in a sentence or two. It opens with how sure the call is, and the highlighted words are the workflow it is about.</li>
        <li><strong>Except.</strong> When the advice does not apply. Check whether that is you.</li>
        <li><strong>Evidence.</strong> The sources for and against, each one linked. Open it before a change that is hard to undo.</li>
      </ol>
      <p>How sure a call is tells you how firmly to act:</p>
      ${confidenceDefs()}
      <p>${prose(data.workflows.scope)} The model digest reads the same way as the timeline: a pick for each kind of job, then each model with what to use it for and what it is not for.</p>
      <p>An AI agent drafts each day’s update from <a href="${ctx.link('/sources/', 'watchlist')}">a list of sources it checks daily</a>, and ${maintainer} reviews it before it is published. Every statement on the timeline links to <a href="${ctx.link('/sources/', 'cited')}">its source</a>, so you can check it yourself. It will be wrong sometimes.</p>

      <h2>How to act on it</h2>
      <ol class="rules-list">
        <li><strong>Stop the dead ones first.</strong> ${stageLink('dead', 'The dead list')} has ${plural(inStage('dead'), 'entry', 'entries')}. For each, ask whether you still do it. If you do, make the change under “What to do”, and make it this week.</li>
        <li><strong>Wind down the dying ones.</strong> Go through ${stageLink('dying', 'the dying list')} and read “Except” before you change anything: with small or local models, some of these still earn their place. For the rest, replace the habit with what the entry says to do.</li>
        <li><strong>Check the alive ones against how you work.</strong> Add what is missing from ${stageLink('alive', 'the alive list')}, one practice at a time.</li>
        <li><strong>Try one thing that is being born.</strong> Pick it from ${stageLink('born', 'the newest entries')}, use it on low-risk work, and decide after a week or two whether to keep it.</li>
      </ol>
      <p><strong>For example.</strong> Take <a href="${ctx.link('/', example.id)}">${prose(example.name)}</a>. It sits in ${STAGE_LABEL[example.stage]}, so the action is to ${STAGE_ACTION[example.stage].toLowerCase()}. Its call is marked ${CONFIDENCE_LABEL[example.confidence]}. ${CONFIDENCE_MEANING[example.confidence]} Under “What to do” it says: ${prose(example.advice)}${ctx.cite(example.adviceSources)}${
        example.caveat ? html` Under “Except” it says: ${prose(example.caveat)}${ctx.cite(example.caveatSources)}` : ''
      } If this is something you do, that is your change for this week.</p>
      <p>Whatever you change:</p>
      <ul class="uses">
        <li>Change one thing at a time, so you can tell what helped.</li>
        <li>Test on your own work. A handful of your own tasks, each run more than once, tells you more than a benchmark: see ${entry('small-eval-set', 'the entry on a small eval set')}.</li>
        <li>Let the confidence label set the pace: act on Settled and Likely, read both sides of Contested, and try an Early signal on something small.</li>
        <li>Note what you changed and when. A call can move, and the <a href="${ctx.link('/log/')}">daily log</a> says when it does.</li>
      </ul>

      <h2>How to keep up</h2>
      <p><strong>Every day, two minutes.</strong> Open the <a href="${ctx.link('/')}">front page</a> and read <a href="${ctx.link('/', 'today')}">Latest</a>. The line in bold names the change, and the sentence after it says what to do differently. On many days that is nothing.${feed}</p>
      <p><strong>Every week, fifteen minutes.</strong> Open the <a href="${ctx.link('/log/')}">daily log</a> and skim the week. Follow each Moved, New and Confidence item to its entry, and decide whether it changes how you work. Then look over <a href="${ctx.link('/models/')}">which model for which job</a>.</p>
      <p><strong>At every model release.</strong> Go through your own prompts and set-up, and delete what the new model no longer needs: see ${entry('reaudit-each-release', 'the entry on re-auditing at every model release')}. Then check the <a href="${ctx.link('/models/')}">model digest</a> for the new model.</p>

      <h2>Words you will meet</h2>
      <dl class="defs">
        ${words.map(([term, meaning]) => html`<div><dt>${term}</dt><dd>${meaning}</dd></div>`)}
      </dl>
    </section>`;

  return {
    path: '/start/',
    slug: 'start',
    title: 'Start here',
    description: 'What this guide is for, how to read it, how to act on what it says, and how to keep up day by day or week by week.',
    main,
  };
}

// ---- sources and method page ------------------------------------------------------

export function sourcesPage(ctx) {
  const { data } = ctx;
  const counts = citationCounts(data);
  const kinds = data.sources.kinds;
  const order = [...KIND_ORDER.filter((k) => kinds[k]), ...Object.keys(kinds).filter((k) => !KIND_ORDER.includes(k))];
  const repo = data.site.repository;
  const playbook = repo?.public && repo.url ? html`<a href="${repo.url}/blob/main/docs/UPDATE_PLAYBOOK.md">the update playbook</a>` : 'the update playbook kept with the site’s source';

  const main = html`
    <section class="page-head">
      <h1>Sources and method</h1>
      <p class="lede">Check a call’s sources before you rely on it. This is one reader’s judgment, drafted by an AI agent and reviewed by a person, and it will be wrong sometimes.</p>
    </section>

    <section class="method" id="method">
      <h2>What the stages mean</h2>
      ${stageDefs()}
      <p>${prose(data.workflows.scope)} Within a stage, further left is nearer dead and further right is newer.</p>

      <h2>How sure each call is</h2>
      ${confidenceDefs()}

      <h2>The rules</h2>
      <ol class="rules-list">
        <li>Every statement on the timeline, in the model digest and in the daily log cites at least one source. What to do is this site’s advice, cited where it comes from a source.</li>
        <li>A settled call has support from two independent sites and no evidence against. A contested call shows the other side.</li>
        <li>Vendors are cited on their own products and labeled as vendors. Threads are cited only for pushback, by handle.</li>
        <li>A workflow moves only when a source gives a reason, and each move is dated in the daily log.</li>
      </ol>
      <p>The daily procedure is ${playbook}.</p>
    </section>

    <section class="watch" id="watchlist">
      <h2>Sources checked daily</h2>
      <ul class="watchlist">
        ${data.watchlist.sources.map((item) => html`<li><a href="${item.url}">${prose(item.name)}</a>. ${prose(item.why)}</li>`)}
      </ul>
    </section>

    <section class="cited" id="cited">
      <h2>Sources cited</h2>
      ${order.map((kind) => {
        const list = data.sources.sources.filter((s) => s.kind === kind && counts.has(s.id));
        if (!list.length) return '';
        return html`<h3>${kinds[kind]}</h3>
        <ul class="sourcelist">
          ${list.map(
            (s) => html`<li id="s-${s.id}"><a href="${s.url}">${prose(s.title)}</a>. ${s.author && s.author !== s.publisher ? html`${s.author}, ` : ''}${s.publisher}, ${sourceWhen(s)}. ${s.note ? html`<span class="src-note">${prose(s.note)}</span> ` : ''}<span class="src-count">Cited ${plural(counts.get(s.id), 'time')}.</span></li>`,
          )}
        </ul>`;
      })}
    </section>`;

  return {
    path: '/sources/',
    slug: 'sources',
    title: 'Sources and method',
    description: 'What the stages and confidence labels mean, the rules behind every call, and every source cited.',
    main,
  };
}

// ---- not found -----------------------------------------------------------------

export function notFoundPage(ctx) {
  const main = html`
    <section class="page-head">
      <h1>Nothing at this address</h1>
      <p class="lede">The page may have moved. The <a href="${ctx.link('/')}">timeline</a> has every workflow, and the <a href="${ctx.link('/log/')}">daily log</a> has every change.</p>
    </section>`;
  return { path: '/404.html', slug: 'notfound', title: 'Nothing at this address', description: 'Page not found.', main };
}

// ---- layout --------------------------------------------------------------------

function header(ctx, currentPath) {
  return html`<header class="site-head">
    <a class="wordmark" href="${ctx.link('/')}">${ctx.data.site.title}</a>
    <nav class="site-nav" aria-label="Site">
      ${NAV.map((n) => html`<a href="${ctx.link(n.path)}"${n.path === currentPath ? raw(' aria-current="page"') : ''}>${n.label}</a>`)}
    </nav>
  </header>`;
}

function footer(ctx) {
  const { site, models, changelog } = ctx.data;
  const repo = site.repository;
  return html`<footer class="site-foot">
    <p>Drafted by an AI agent and reviewed by ${site.maintainer.url ? html`<a href="${site.maintainer.url}">${site.maintainer.name}</a>` : site.maintainer.name}. Updated ${shortDate(changelog.entries[0].date)}.</p>
    <p>The model digest is based on data from <a href="${models.attribution.url}">${models.attribution.name}</a>. ${independence(site, models.attribution, 'It')}</p>
    <p class="foot-links"><a href="${ctx.link('/sources/')}">Sources and method</a>${ctx.single ? '' : html` <a href="${ctx.asset('feed.xml')}">Feed</a>`}${repo?.public && repo.url ? html` <a href="${repo.url}">Source</a>` : ''}</p>
  </footer>`;
}

function head(ctx, page) {
  const { site } = ctx.data;
  const title = page.fullTitle ? page.title : `${page.title} | ${site.title}`;
  const canonical = site.url && page.path !== '/404.html' ? `${site.url}${page.path}` : null;
  return html`<meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>${title}</title>
  <meta name="description" content="${page.description}">
  <meta name="color-scheme" content="light dark">
  <meta name="theme-color" content="#f5f6f8" media="(prefers-color-scheme: light)">
  <meta name="theme-color" content="#15181d" media="(prefers-color-scheme: dark)">
  ${canonical ? html`<link rel="canonical" href="${canonical}">` : ''}
  <meta property="og:type" content="website">
  <meta property="og:site_name" content="${site.title}">
  <meta property="og:title" content="${title}">
  <meta property="og:description" content="${page.description}">
  ${canonical ? html`<meta property="og:url" content="${canonical}">` : ''}
  <meta name="twitter:card" content="summary">
  ${ctx.headAssets}`;
}

/** A full HTML document for one page. */
export function document(ctx, page) {
  const { site } = ctx.data;
  return `<!DOCTYPE html>
<html lang="${esc(site.language)}">
<head>
  ${head(ctx, page)}
</head>
<body>
  <a class="skip" href="#main">Skip to content</a>
  ${header(ctx, page.path)}
  <main id="main" class="page page-${esc(page.slug)}">${page.main}
  </main>
  ${footer(ctx)}
  ${ctx.bodyEnd ?? ''}
</body>
</html>
`;
}

/** Every page in one document, for a preview that has to be a single file. */
export function singleDocument(ctx, pages) {
  const { site } = ctx.data;
  const first = pages[0];
  return `<!DOCTYPE html>
<html lang="${esc(site.language)}">
<head>
  ${head(ctx, first)}
</head>
<body>
  <a class="skip" href="#main">Skip to content</a>
  ${header(ctx, null)}
  <div id="main">
  ${pages.map((p) => `<main id="page-${esc(p.slug)}" class="page page-${esc(p.slug)}">${p.main}\n  </main>`).join('\n  ')}
  </div>
  ${footer(ctx)}
  ${ctx.bodyEnd ?? ''}
</body>
</html>
`;
}
