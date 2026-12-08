# AI Workflow Pipeline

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
site on Cloudflare Workers.

The strip at the top of the timeline has a lens. Drag its handle, pick a line,
or use the arrow keys, and the lines under the glass spread apart while the
call for the one in focus appears below, with its sources. The lens only moves
lines on screen: where a workflow sits is still set in `data/workflows.json`.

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
static/fonts/       the typeface, in two files, and its license
build.mjs           data -> dist/
scripts/aa-levels.mjs     model levels from Artificial Analysis's free model list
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

The task needs two things from its Claude cloud environment: push access to
this repository through the Claude GitHub App, and the Artificial Analysis key
described below. Without the key it still does the workflow reading and says
the model digest was not refreshed.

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

It warns, without stopping the build, when a source is cited nowhere or when a
note in the daily log names an entry without saying which way it points. The
site still publishes; `npm test` fails until the warning is dealt with.

## The model digest and Artificial Analysis

The digest is based on data from
[Artificial Analysis](https://artificialanalysis.ai/). It never repeats their
figures. It gives levels ("Top tier", "Usually abstains"), assigned by the
rules in `data/models.json` under `scales`; it credits them and says it is not
endorsed by them wherever it appears; and it links to each model's page for
the numbers.

### Where each level comes from

| Levels | Read from | Refreshed |
| --- | --- | --- |
| Capability, Cost, First answer | their API's free model list | by `npm run levels`, in the daily run |
| Time per task, When unsure, Recall | their published pages; the free plan's API does not carry these | when you ask for a re-read; `manualAsOf` records the date |

Their website terms bar automated scraping, so the unattended daily run never
fetches their pages. It calls their API, which is made for automated use.

### Set up the API (once)

1. Sign in at Artificial Analysis and create a free API key under
   [API key management](https://artificialanalysis.ai/api-key-management-redirect).
   Keys start with `aa_`.
2. Give the key to the Claude cloud environment the daily task runs in, as a
   **network secret**, not as an environment variable. On the new-session
   screen at [claude.ai/code](https://claude.ai/code), open the environment
   selector under the message box, hover over the environment under **Cloud**
   and select its settings icon. From a running cloud session, the caret after
   the session title has **Edit cloud environment**. In that dialog select
   **Network secrets**, then **Add secret**:

   | Field | Value |
   | --- | --- |
   | Secret type | Bearer (the default) |
   | Allowed websites | `artificialanalysis.ai` |
   | Custom headers | header name `x-api-key`, prefix cleared, the key as the value |

   On a Team or Enterprise plan the form can be shorter: **Host**
   `artificialanalysis.ai`, **Secret type** Token, **Header** `x-api-key`.

   Claude's proxy then adds the key to requests for that host after they leave
   the session, and lets the session reach the host. The key never appears
   inside the session, in this repository or in a pull request.
3. Check it from a session in that environment. This prints a report and
   changes nothing:

   ```sh
   npm run levels -- --fetch
   ```

4. Read "Their terms" below, then set `automatedRefresh` to `true` in
   `data/models.json` when you want the daily run to write the levels it
   derives. Until then it only reports.

Anywhere else (your own machine, a CI job), pass the key in the environment:
`AA_API_KEY=aa_... npm run levels -- --fetch`. Never commit it.

### The MCP server, as well or instead

Artificial Analysis also runs an MCP server at
`https://mcp.artificialanalysis.ai/mcp`. In Claude: **Customize**, then
**Connectors**, then **Add custom connector**; paste the address, sign in and
pick your organization. It is the better way to ask questions in a chat
("which of these is cheapest for bulk extraction?").

For the daily job the API is the better fit: a script reads the whole list and
does the arithmetic, so hundreds of records never pass through the model, and
the same command works in a test. The playbook falls back to the connector when
the API cannot be reached: it saves the tool's results to files and passes them
to the same script with `--file`.

### Their terms

Read them yourself; this is a summary, not legal advice.

- The free plan allows 100 API requests in each 24-hour window. A run uses one
  per page of the list.
- Credit is required whenever their API data is displayed or shared. The site
  does that on every page that shows the digest.
- Their plans page describes the free key as for internal use, with no
  redistribution, and sends requests for redistribution rights to their team.
  This site publishes levels derived from their data, never the data itself.
  Whether that sits inside the free plan is their call to make, which is why
  `automatedRefresh` ships switched off. Ask them, or take a paid plan, if you
  want it in writing.
- If you want their figures themselves on the page, that is redistribution:
  ask them first.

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

Then `npm run format && npm test`.

## Credits

- Code: MIT (see `LICENSE`).
- Typeface: [Atkinson Hyperlegible Next](https://github.com/googlefonts/atkinson-hyperlegible-next),
  made by the Braille Institute for readers with low vision. SIL Open Font
  License (see `static/fonts/OFL.txt`).
- Model digest: based on data from [Artificial Analysis](https://artificialanalysis.ai/).
- Everything else: the authors listed in [`data/sources.json`](data/sources.json), who
  did the work this site only reads.
