# AI Workflow Pipeline

A daily reading of which AI engineering workflows are **dead**, **dying**,
**alive** and **being born**. Every statement cites its source inline.

Live at <https://ai-workflow-pipeline.moonflower.workers.dev/>.

It started from Stanislav Zmiev's essay
[The Bitter Lesson Ate Your AI Factory](https://zmievsa.org/posts/the-bitter-lesson-ate-your-ai-factory/)
and the [Hacker News thread](https://news.ycombinator.com/item?id=50727922)
about it: workflows built around one model keep being made unnecessary by the
next, and people keep using them for months afterward. This site keeps track.

The whole site is built from five JSON files by one script with no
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

The site has two areas: the timeline and the daily log. The front page names
both right under its headline, each with what to do there, because the page
is long. The line before them sends a newcomer to Start here.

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
```

## What is where

```
data/               the content: everything the site says
  workflows.json    each workflow: stage, position, verdict, advice, evidence, history
  sources.json      every source cited, with a note on what it is
  changelog.json    the daily log, newest first
  watchlist.json    where the daily update looks
  site.json         title, address, maintainer, the automerge switch
src/                templates, validator, colors, stylesheet, the strip graphic,
                    and the page script that runs the lens on it
static/fonts/       the typeface, in two files, and its license
build.mjs           data -> dist/
wrangler.jsonc      tells Cloudflare to serve dist/ as static assets
docs/UPDATE_PLAYBOOK.md   the procedure for the daily reading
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

The task needs one thing: push access to this repository through the Claude
GitHub App.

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
- every internal link and anchor on the built pages resolves.

It warns, without stopping the build, when a source is cited nowhere, when a
note in the daily log names an entry without saying which way it points, when
the daily log describes how the site is made (what was checked, what would
not open, when something was found) where it should say what changed for a
reader, or when an entry's call does not name its workflow or does not mark
that name for the page to highlight. The site still publishes; `npm test`
fails until the warning is dealt with.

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

- Code: MIT (see `LICENSE`).
- Typeface: [Atkinson Hyperlegible Next](https://github.com/googlefonts/atkinson-hyperlegible-next),
  made by the Braille Institute for readers with low vision. SIL Open Font
  License (see `static/fonts/OFL.txt`).
- Everything else: the authors listed in [`data/sources.json`](data/sources.json), who
  did the work this site only reads.
