# AI Workflow Pipeline

A daily reading of which AI engineering workflows are **dead**, **dying**,
**alive** and **being born**, with a digest of what each leading model is and
is not good for. Every statement cites its source inline.

Live at <https://ai-workflow-pipeline.moonflower.workers.dev/>.

It started from Stanislav Zmiev's essay
[The Bitter Lesson Ate Your AI Factory](https://zmievsa.org/posts/the-bitter-lesson-ate-your-ai-factory/)
and the [Hacker News thread](https://news.ycombinator.com/item?id=50727922)
about it: workflows built around one model keep being made unnecessary by the
next, and people keep using them for months afterward. This site keeps track.

The whole site is built from six JSON files by one script with no
dependencies. A change to the data is a pull request; merging it publishes the
site on Cloudflare Workers.

The pages are written for someone deciding what to do. Each entry says what to
do first, then why, then shows the evidence, and each day's log leads with
what to do differently. In the line that says why, the workflow's name is
washed in the entry's color so that it can be found at a glance; bold is kept
for the label that opens a line. Nothing on the pages describes how a day's
reading was done: that lives here and in each day's pull request.

Explanation has one home: the **Start here** page, written for a newcomer. It
says what the site is for, how to read an entry, how to act on what it says,
and how to keep up by the day or by the week, and it ends with the words a
newcomer will meet. The other pages do not explain themselves.

The site has three areas: the timeline, the model digest and the daily log.
The front page names all three right under its headline, each with what to do
there, because the page is long and the digest's picks sit at the end of it.
The line before them sends a newcomer to Start here.

The strip at the top of the timeline has a lens. Drag its handle, pick a line,
or use the arrow keys, and the lines under the glass spread apart while what
to do about the one in focus appears below, with its sources. The lens only
moves lines on screen: where a workflow sits is still set in
`data/workflows.json`.

The type is set for reading and nothing else: one typeface, Atkinson
Hyperlegible Next, in two weights and six sizes, with nothing under 16px and
about 70 characters to a line of text. A workflow's stage is shown by color,
glyph and position, never by the weight or width of its name. The rules are
written at the top of `src/styles.css`, and `test/type.test.mjs` holds the
stylesheet to them.

## Run it

Node 20 or later. Nothing to install.

```sh
npm test          # validate the data, build in memory, check every link
npm run build     # write the site to dist/
npm run serve     # build, then serve dist/ at http://localhost:4173
npm run format    # rewrite data/*.json in the house layout
npm run preview   # the whole site as one self-contained file: dist/preview.html
npm run levels -- --fetch   # report the model levels Artificial Analysis's API gives today
npm run levels -- --connector-plan   # or: the connector calls that fetch the same list
```

## What is where

```
data/               the content: everything the site says
  workflows.json    each workflow: stage, position, verdict, advice, evidence, history
  models.json       the model digest: levels, picks, use and avoid lines
  sources.json      every source cited, with a note on what it is
  changelog.json    the daily log, newest first
  watchlist.json    where the daily update looks
  site.json         title, address, maintainer, the automerge switch
src/                templates, validator, colors, stylesheet, the strip graphic,
                    and the page script that runs the lens on it
  digest.mjs        what the model digest publishes, and how it is credited
static/fonts/       the typeface, in two files, and its license
build.mjs           data -> dist/
scripts/aa-levels.mjs     model levels from Artificial Analysis's free model list
wrangler.jsonc      tells Cloudflare to serve dist/ as static assets
docs/UPDATE_PLAYBOOK.md   the procedure for the daily reading
NOTICE              what the MIT license does not cover: the model digest
test/               the rules, tested
.github/workflows/  tests on every pull request; optional auto-merge
```

## Publish on Cloudflare Workers

The site is a Worker with static assets and no Worker script:
[`wrangler.jsonc`](wrangler.jsonc) tells Cloudflare to serve `dist/`. Connect
the repository once with Workers Builds. After that, every merge to `main`
publishes, and every push to any other branch gets a Preview of its own to
look at before merging.

1. Cloudflare dashboard: **Workers & Pages**, then **Create application**,
   then **GitHub**. Authorize GitHub if asked, and pick this repository.
2. Configure the project:

   | Setting | Value |
   | --- | --- |
   | Worker name | `ai-workflow-pipeline`. It must match `name` in `wrangler.jsonc`, or the build fails. |
   | Git branch | `main` |
   | Build command | `npm run build` |
   | Deploy command | `npx wrangler deploy` (the default) |
   | Preview command | `npx wrangler preview` (the default) |
   | Root directory | leave empty |

3. **Save and Deploy**. The site is then live on the Worker's `workers.dev`
   address. Add your own domain in the Worker's settings if you want one.
4. Previews need no setting. Each push to a branch other than `main` builds
   one, and the result shows on the commit and on its pull request as a
   **Workers Builds** check that links to the build. Cloudflare's docs
   describe an **Enable Preview Builds** checkbox under **Settings**,
   **Build**, **Branch control**. When this Worker was connected, in December
   2026, the dashboard had no such control and previews were already on.
5. Put the site's address in `data/site.json` as `url` (no trailing slash).
   That switches on canonical links, absolute feed links and a sitemap.

Things worth knowing:

- Preview builds run `npx wrangler preview`, which needs the `previews` block
  in `wrangler.jsonc`. It is empty because the site has no variables, secrets
  or bindings; without the block the preview build stops with an error.
- The build image reads `.node-version` (22), the same file the tests on
  GitHub use.
- Wrangler is not a dependency of this repository: `npx` fetches the current
  release at deploy time. To pin it, add it to `devDependencies` and commit the
  lockfile.
- `dist/_headers` sets a strict content security policy and long cache
  lifetimes for the hashed assets. Workers reads that file the same way Pages
  did. `dist/404.html` is served for unknown addresses.
- The content security policy allows scripts and styles from this site only.
  If you put the site on your own domain and switch on something that injects
  a script there, such as Web Analytics, add its host to the policy in
  `build.mjs`.
- Cloudflare recommends Workers with static assets over Pages for new
  projects, which is why this is not a Pages project.

### Protect `main`

Do this before leaving a scheduled agent running against the repository:
require pull requests for `main`, and require the `test` check to pass. Then
the only way anything reaches the site is a pull request you (or the
auto-merge rule you switched on) merged.

## The daily update

A scheduled Claude task runs once a day. It follows
[`docs/UPDATE_PLAYBOOK.md`](docs/UPDATE_PLAYBOOK.md): read the watchlist,
decide what the day's reading changes, edit `data/`, run the tests, and open a
pull request named `Daily reading: YYYY-MM-DD` from a `daily/` branch. You
review it and merge. Cloudflare builds a Preview of the branch, which shows
exactly what would be published: the **Workers Builds** check on the pull
request links to its build.

If you would rather not merge by hand every day, set `updates.automerge` to
`true` in `data/site.json` and turn on "Allow auto-merge" in the repository
settings. The `automerge daily reading` workflow then merges daily pull
requests that change only `data/` and pass every check. The trade is plain:
the validator checks structure, sourcing and length, but not whether a new
statement is right, so nobody reads the day's changes before they are public.

To run the update yourself, or to recreate the scheduled task, give an agent
this:

> In `daniel-polaske/ai-workflow-pipeline`, follow `docs/UPDATE_PLAYBOOK.md`
> from start to finish for today's date in America/Chicago. Open the pull
> request it describes. Do not merge it and do not push to `main`.

The task needs two things: push access to this repository through the Claude
GitHub App, and the Artificial Analysis connector described below. Without the
connector it still does the workflow reading and says the model digest was not
refreshed.

## The rules the build enforces

`src/validate.mjs` refuses to build the site unless:

- every statement has at least one source, and every source id resolves;
- every source has an `https` address and a date (or the date it was read);
- a verdict does not rest on a community thread alone;
- a **settled** call has supporting evidence from two independent sites and no
  evidence against, and a **contested** call shows the other side;
- a workflow's position sits inside its stage, its latest history entry matches
  where it sits now, and every placement or move has a daily-log entry;
- no statement runs past 60 words and no quotation past 14;
- every model level comes from its scale, and every use or avoid line is cited;
- the model digest says, under `publish`, whether its levels and its rank
  lines are shown; `automatedRefresh` is off unless `publish.levels` is on;
  and the digest's file opens with its credit;
- every internal link and anchor on the built pages resolves.

It warns, without stopping the build, when a source is cited nowhere, when a
note in the daily log names an entry without saying which way it points, when
the daily log describes how the site is made (what was checked, what would
not open, when something was found) where it should say what changed for a
reader, when an entry's call does not name its workflow or does not mark
that name for the page to highlight, or when a line of the model digest gives
a model's rank and is not marked `"rank": true`. The site still publishes;
`npm test` fails until the warning is dealt with.

## The model digest and Artificial Analysis

The digest is based on data from
[Artificial Analysis](https://artificialanalysis.ai/). It never repeats their
figures. It gives levels ("Top tier", "Usually abstains"), assigned by the
rules in `data/models.json` under `scales`, and lines saying what to use each
model for and what to avoid; it credits them, and says it is this site's work
and not endorsed by them, wherever it appears; and it links to each model's
page for the numbers.

### What the digest publishes

Two parts of the digest reach the pages only while `data/models.json` switches
them on, under `publish`. Both ship switched off.

| Switch | What it shows | Why it is a switch |
| --- | --- | --- |
| `publish.levels` | the "Levels at a glance" table, the rules behind the levels, and each model's levels | the levels are work derived from their data, and publishing that takes a plan that covers it |
| `publish.ranks` | every line marked `"rank": true`: a pick, or a use, avoid or tip line | a model's place in one of their orderings is one of their own data points, repeated exactly |

With both off, the digest still gives its picks and each model's lines, less
the ones marked `rank`. A model whose lines are all marked keeps its name and
the link to its figures on their site. "Their terms", below, says when each
switch may go on.

The switches act on the pages and the feed. They do not act on
`data/models.json` itself, which is public for as long as this repository is,
levels and rank lines included. [`NOTICE`](NOTICE) says the MIT license does
not cover that file, and the file says so too, but only a private repository
takes its contents out of public view.

`src/digest.mjs` holds the switch and the wording of their credit, and
`test/build.test.mjs` holds the pages and the feed to both.

### Where each level comes from

| Levels | Read from | Refreshed |
| --- | --- | --- |
| Capability, Cost, First answer | their free model list, through their connector or their API | by `npm run levels`, in the daily run |
| Time per task, When unsure, Recall | their published pages; the free plan's list does not carry these | when you ask for a re-read; `manualAsOf` records the date |

Their website terms bar automated scraping, so the unattended daily run never
fetches their pages. It reads their API, which is made for automated use,
through their connector.

### Set up the daily task (once): the connector

A scheduled task made from a Claude chat has no cloud environment to give a
key to, and its sessions cannot reach `artificialanalysis.ai` themselves. So
the daily task reads the list through Artificial Analysis's connector. There
is no key: you sign in once.

1. In Claude, open **Customize > Connectors**, then **+ Add** and **Add
   custom connector**. The address is `https://mcp.artificialanalysis.ai/mcp`.
   Sign in to Artificial Analysis, pick your organization and select
   **Allow**.
2. Make sure the scheduled task has the connector. A task carries the
   connectors its session had when the task was made, so a task made before
   step 1 has to be made again, or have the connector added in its settings.
3. Leave `automatedRefresh` set to `false` in `data/models.json` unless your
   plan with them covers publishing what the run derives, and `publish.levels`
   is on: see "Their terms" below. While it is `false`, the run reports what
   would change and writes nothing.

One result from the connector cannot hold a page of the list, so the script
lays out the calls to make, three for each page, and joins the parts:

```sh
npm run levels -- --connector-plan
npm run levels -- --file <saved result> --file <saved result> ...
```

It stops, and says why, if a result was cut off or a part or a page is
missing. The session saves each result to a file, so hundreds of records never
pass through the model. A run uses three of the plan's calls for each page:
twelve at the time of writing, of the 200 a free plan allows the connector in
a day.

### Anywhere else: the API key

On your own machine or in a CI job, create a free key under
[API key management](https://artificialanalysis.ai/api-key-management-redirect)
and pass it in the environment. Never commit it.

```sh
AA_API_KEY=aa_... npm run levels -- --fetch
```

A scheduled task that has a repository attached runs as a Claude Code task in
a cloud environment, and there the key can be a **network secret** instead:
open the environment for editing (the scheduled task's **Cloud environment**
row, or the environment selector on the new-session screen at
[claude.ai/code](https://claude.ai/code)), select **Network secrets**, then
**Add secret**:

| Field | Value |
| --- | --- |
| Secret type | Bearer (the default) |
| Allowed websites | `artificialanalysis.ai` |
| Custom headers | header name `x-api-key`, prefix cleared, the key as the value |

Claude's proxy then adds the key to requests for that host after they leave
the session, and lets the session reach the host, so the `--fetch` command
above works there with no key in the session. The daily task set up for this
site is not that kind of task.

### Their terms

Read them yourself; this is a summary, not legal advice. Their
[plans page](https://artificialanalysis.ai/data-api) makes use of the API
subject to their website's Terms of Use and to their
[Data Platform Terms](https://artificialanalysiscdn.com/legal/ProDataPlatformTerms.pdf).
The points below were read from version 1.1 of those terms, revised August 19,
2026, and from the plans page in December 2026.

- **What they cover.** Their data, and on a cautious reading it does not
  matter which way it was read. The terms define their data as what their
  platform at artificialanalysis.ai and their API make available, without
  setting the public pages apart, and they bind anyone who registers for API
  access. Read that way, a level worked out from one of their pages falls
  under the same rules as one worked out from the API.
- **Requests.** The free plan allows 100 API requests in each 24-hour window.
  Through the API a run uses one per page of the list. Through the connector,
  signed in, a call counts for half a request, and a run makes three per page.
- **Who a free key is for.** An organization of fewer than 150 people; the
  plans page says the same of Pro. Sign in with an organization of your own.
- **What a free key is for.** Internal use: the data serves your own
  organization's work and stays inside it. The plans page puts it as
  "Internal use only; no redistribution."
- **What any plan may make public, with credit.** Charts, with their logo
  showing on the chart, and brief citations of single data points in writing
  such as an article, so long as the citations do not add up to a table or a
  machine-readable copy.
- **What takes a Pro or Commercial plan.** Distributing derived data outside
  your organization. That is the terms' name for work of your own built on
  their data, such as a summary, a chart or an index, from which none of
  their individual figures, scores or rankings can be read back. On a plain
  reading, the levels this site derives are derived data.
- **A rank is not derived data.** A model's place in one of their orderings
  ("first on the engineering index") is one of their rankings, read back
  exactly. It can be published only as a brief citation, and a set of them
  that rebuilds the top of a leaderboard is not brief.
- **Credit.** Every plan requires it wherever their data, or work derived
  from it, leaves your own systems: a page, a feed or a file. The terms give
  the wording. The site puts "Based on data from Artificial Analysis" wherever
  the digest appears, with a line saying who made the digest and that it is
  not their view or endorsement; the feed carries both. Where one of their
  pages is cited, the citation reads "Source: Artificial Analysis
  (artificialanalysis.ai)", linked, and then names the page.
- **What no plan covers without asking.** A product whose main purpose is to
  rank or compare models, or to guide the choice between them, built on their
  data: that takes their consent in writing, on any plan. This site's main
  purpose is the workflow timeline and the digest is one part of it. Ask
  before the digest becomes the main thing.
- **Their website.** Its own terms license personal, non-commercial viewing.
  They do not allow copying or republishing what is on it, or reading it with
  automated agents or scripts, and they make no exception for an agent
  working in an interactive session.
- **Going past a plan.** The terms let them require an upgrade, suspend
  access or end the license.

So `automatedRefresh`, `publish.levels` and `publish.ranks` all ship switched
off, and on a free key they should stay off. With them off, the daily run
reads the list and tells you, in its closing message, how many levels would
change. That is internal use: nothing read from the API reaches the data
files, a pull request or the site, and the pages show neither the levels nor
the lines marked `rank`.

To publish the levels, first take a Pro plan or get their agreement in
writing. Then switch `publish.levels` on, and `automatedRefresh` with it if
the daily run should keep the levels current. The validator refuses
`automatedRefresh` without `publish.levels`, because the run would write
levels that the pages do not show. Switch `publish.ranks` on only when they
agree that the lines it shows are brief citations.

The picks and the lines that stay on the pages with both switches off are
short statements in this site's words, each with their credit. Whether that
many of them still count as brief citations is theirs to say: it is the first
thing to ask them.

A table of their figures on the page would be redistribution, which the plans
page puts under the Commercial plan: ask them first.

## Editing by hand

- **Move a workflow:** change `pos` (and `stage`), add a `history` entry with
  today's date and the reason, and add a `moved` item to today's changelog
  entry.
- **Add a workflow:** copy an entry in `data/workflows.json`, give it a new
  `id`, and cite every statement. Add its sources to `data/sources.json` first.
- **Add evidence:** one item, one or two sentences, with its `stance` (`for`,
  `against` or `context`) and `sources`.
- **Log a reading that moved nothing:** a `note` item in today's changelog
  entry. If it bears on an entry, name the entry in `workflow` and say which
  way the reading points in `stance`: `for`, `against`, `both` or `context`.
  The log shows that as the item's label: Supports the call, Against the call,
  Cuts both ways or Context. A note that bears on no entry is labelled Noted.
- **Change how sure a call is:** change `confidence`, and add a `confidence`
  item to today's changelog entry saying from what to what, and why.
- **Word it for a reader:** write `advice` as an instruction someone could
  follow today. Name the workflow in its `verdict`, which is read away from
  the heading, and put the name in double square brackets so the page can
  highlight it: `[[Ralph loops]] are fading`, not "These are fading". A day's
  `title` and `summary` in the changelog say what to do differently, or that
  nothing changes. Leave out how the reading was done.

Then `npm run format && npm test`.

## Credits

- Code: MIT (see `LICENSE`). [`NOTICE`](NOTICE) says what that does not cover.
- Typeface: [Atkinson Hyperlegible Next](https://github.com/googlefonts/atkinson-hyperlegible-next),
  made by the Braille Institute for readers with low vision. SIL Open Font
  License (see `static/fonts/OFL.txt`).
- Model digest: based on data from [Artificial Analysis](https://artificialanalysis.ai/).
  It is an independent reading, not their work, and does not represent their
  views or endorsement. Their data stays theirs, under their terms, and the
  MIT license does not cover `data/models.json`.
- Everything else: the authors listed in [`data/sources.json`](data/sources.json), who
  did the work this site only reads.
