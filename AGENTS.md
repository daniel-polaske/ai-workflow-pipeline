# For agents working in this repository

This is a static site built from JSON. There are no dependencies: Node 20 or
later is enough.

```sh
npm test          # validates data/, builds the site in memory, checks every link
npm run build     # writes dist/
npm run format    # rewrites data/*.json in the house layout
npm run serve     # builds, then serves dist/ at http://localhost:4173
npm run levels -- --fetch   # report the model levels Artificial Analysis's API gives today
npm run levels -- --connector-plan   # the connector calls that fetch the same list, where the API cannot be reached
```

- The content lives in `data/*.json`. The rules it must satisfy are in
  `src/validate.mjs`, and `npm test` enforces them. Fix the data, not the rule.
- The pages are for a reader deciding what to do. They say what to do first,
  then why, with sources. Keep anything about how the site is made (what was
  checked, what would not open, how a page was read) out of `data/` and out
  of the page templates: it goes in the pull request.
- Explanation for newcomers has one home, the Start here page (`startPage` in
  `src/pages.mjs`): what the site is for, how to read it, how to act on it and
  how to keep up. Add explanation there, not to the other pages.
- The daily reading follows `docs/UPDATE_PLAYBOOK.md` exactly. A daily pull
  request changes files under `data/` only, on a branch named
  `daily/YYYY-MM-DD`.
- Never push to `main`. Open a pull request and leave merging to a person.
- Do not fetch web pages from artificialanalysis.ai in an unattended run. Read
  their data through their connector or their API with `npm run levels`, as
  the playbook describes. Never look for, print or commit an API key. Their
  figures never go into the data files, the changelog or a pull request.
- What the model digest publishes is set in `data/models.json` under
  `publish`: its levels, and its lines marked `"rank": true`. Both are off
  until the owner's plan with Artificial Analysis covers them, and only the
  owner changes `publish`, `automatedRefresh` or `notice`. Mark every line
  that gives a model's rank, as the playbook describes. The wording of their
  credit lives in `src/digest.mjs`, and `test/build.test.mjs` holds the pages
  and the feed to it: do not reword the credit in a template.
- The built pages have no inline styles or scripts, so the content security
  policy in `dist/_headers` can stay strict. Keep it that way.
- The type follows the rules at the top of `src/styles.css`: one typeface, two
  weights, and sizes and leading taken only from the named variables, with
  nothing smaller than `--size-small`. `test/type.test.mjs` enforces this. Do
  not add a one-off size, weight, width or letter-spacing, and do not draw
  text inside an SVG, where it shrinks with the picture.
- The site deploys as a Cloudflare Worker with static assets
  (`wrangler.jsonc`). There is no Worker script; do not add one.
