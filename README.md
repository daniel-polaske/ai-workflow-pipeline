# AI Workflow Timeline

A daily reading of which AI engineering workflows are **dead**, **dying**,
**alive** and **being born**, with a digest of what each leading model is and
is not good for. Every statement cites its source inline.

It started from Stanislav Zmiev's essay
[The Bitter Lesson Ate Your AI Factory](https://zmievsa.org/posts/the-bitter-lesson-ate-your-ai-factory/)
and the [Hacker News thread](https://news.ycombinator.com/item?id=50727922)
about it: workflows built around one model keep being made unnecessary by the
next, and people keep using them for months afterward. This site keeps track.

The whole site is built from six JSON files by one script with no
dependencies. A change to the data is a pull request; merging it publishes the
site on Cloudflare Pages.

## Run it

Node 20 or later. Nothing to install.

```sh
npm test          # validate the data, build in memory, check every link
npm run build     # write the site to dist/
npm run serve     # build, then serve dist/ at http://localhost:4173
npm run format    # rewrite data/*.json in the house layout
npm run preview   # the whole site as one self-contained file: dist/preview.html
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
src/                templates, validator, colors, stylesheet, the strip graphic
build.mjs           data -> dist/
docs/UPDATE_PLAYBOOK.md   the procedure for the daily reading
test/               the rules, tested
.github/workflows/  tests on every pull request; optional auto-merge
```

## Publish on Cloudflare Pages

Connect the repository once. After that, every merge to `main` publishes, and
every pull request gets a preview deployment to look at before merging.

1. Cloudflare dashboard: **Workers & Pages**, then **Create application**, then
   the Pages option, **Import an existing Git repository**.
2. Choose **GitHub**, authorize it for this repository, and select it.
3. Under **Set up builds and deployments**:

   | Setting | Value |
   | --- | --- |
   | Project name | `ai-workflow-timeline` (this becomes the `pages.dev` hostname; keep `name` in `wrangler.toml` the same) |
   | Production branch | `main` |
   | Framework preset | None |
   | Build command | `npm run build` |
   | Build output directory | `dist` |

4. **Save and Deploy**.
5. When it is live, put the site's address in `data/site.json` as `url` (no
   trailing slash). That switches on canonical links, absolute feed links and
   a sitemap.

The build image reads `.node-version` (22). `dist/_headers` sets a strict
content security policy and long cache lifetimes for the hashed assets.

Cloudflare's documentation now points new Git-connected sites toward Workers
Builds. Pages still works and is what this repository is set up for; because
the build is just `npm run build` into `dist/`, moving later is a matter of
swapping `wrangler.toml` for a static-assets Worker configuration.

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
review it (the Pages preview shows exactly what would be published) and merge.

If you would rather not merge by hand every day, set `updates.automerge` to
`true` in `data/site.json` and turn on "Allow auto-merge" in the repository
settings. The `automerge daily reading` workflow then merges daily pull
requests that change only `data/` and pass every check. The trade is plain:
the validator checks structure, sourcing and length, but not whether a new
statement is right, so nobody reads the day's changes before they are public.

To run the update yourself, or to recreate the scheduled task, give an agent
this:

> Clone `OWNER/REPO` with push access and follow `docs/UPDATE_PLAYBOOK.md`
> from start to finish for today's date in America/Chicago. Open the pull
> request it describes. Do not merge it and do not push to `main`.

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
- every internal link and anchor on the built pages resolves.

## The model digest and Artificial Analysis

The digest is a reading of the measurements
[Artificial Analysis](https://artificialanalysis.ai/) publishes. Three things
follow from their terms, and the site is built around them:

- **Their figures stay on their site.** The digest gives levels ("Top tier",
  "Usually abstains"), assigned by the rules in `data/models.json` under
  `scales`, and links to each model's page for the numbers.
- **They are credited** wherever the digest appears.
- **No unattended scraping.** Their website terms bar automated agents from
  scraping it. The daily run therefore refreshes the digest only through their
  [API or MCP server](https://artificialanalysis.ai/data-api/docs), which is
  made for automated use and requires attribution. Until one of those is
  connected, the digest is refreshed when a person asks for it, and its page
  says when it was last read.

If you want their figures themselves on the page, ask them: their terms route
redistribution and external use through them.

## Editing by hand

- **Move a workflow:** change `pos` (and `stage`), add a `history` entry with
  today's date and the reason, and add a `moved` item to today's changelog
  entry.
- **Add a workflow:** copy an entry in `data/workflows.json`, give it a new
  `id`, and cite every statement. Add its sources to `data/sources.json` first.
- **Add evidence:** one item, one or two sentences, with its `stance` (`for`,
  `against` or `context`) and `sources`.

Then `npm run format && npm test`.

## Credits

- Code: MIT (see `LICENSE`).
- Typeface: [Archivo](https://github.com/Omnibus-Type/Archivo), SIL Open Font
  License (see `static/fonts/OFL.txt`).
- Model measurements: Artificial Analysis.
- Everything else: the authors listed in [`data/sources.json`](data/sources.json), who
  did the work this site only reads.
