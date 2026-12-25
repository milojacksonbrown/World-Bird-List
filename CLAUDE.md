# Life List

A birding life list: a website (plain files in `docs/`, served by GitHub Pages), a Google Sheets version (`LifeList.gs`), and Lyrebird, the middleman for AI and eBird. More in `README.md` and `documentation/`.

## Working together

- Explain each change in plain English before making it. The owner is learning.
- Make a new branch for every change, never work on `main`. The owner merges it and pushes in GitHub Desktop; the terminal has no GitHub login.
- Commit only when asked. Commit messages teach: what was wrong, what changed, and why.
- Branches can be switched in GitHub Desktop mid-task, which swaps the files on disk. Check the branch before committing or deploying.
- Never commit `private/` or personal eBird files.

## Test

- `npm test`: the unit tests, about 15 seconds. Run after every change.
- `npm run check:screens -- flyway`: the page in real Chrome, just the parts with "flyway" in their name (several: `-- the bar, quiz`; the names: `-- --list`). Run the parts a change touches as you work.
- `npm run check:screens`: every part, about 15 minutes. Run just before a commit that changes the site. Needs `npm install` once.
- To see the site: the `dashboard` server in `.claude/launch.json` (http://localhost:8765).

## Build

Some files are generated. Edit the source, rebuild, and keep both in the same commit; the tests fail if a copy is out of date.

| After changing | Run | It writes |
|---|---|---|
| `docs/js/app/*.js` | `node tools/build-app.js` | `docs/js/app.js` |
| `LifeList.gs`, `NameFixesAssistant.gs`, `AskYourList.gs` | `node tools/build-site.js` | `docs/lib/` |
| `NameFixesAssistant.gs`, `AskYourList.gs`, `Lyrebird/Lyrebird.gs`, `worker/main.js`, `docs/hide/birds.js`, `docs/hide/notebook.js` | `node tools/build-worker.js` | `worker/dist/lyrebird.js` |

`npm run build` runs the first and last, but not `build-site.js`.

If the list of core files in `docs/sw.js` changes, bump its `VERSION`.

## Lyrebird runs in two places

The site asks the Cloudflare Worker first and falls back to Apps Script. Both use the same `.gs` rules, so a change to `NameFixesAssistant.gs`, `AskYourList.gs` or `Lyrebird/Lyrebird.gs` isn't finished until both are redeployed. A change to `worker/main.js` alone needs only the Worker.

Ask before deploying.

1. Update `VERSION` in both `Lyrebird/Lyrebird.gs` and `worker/main.js`.
2. **Worker:** `node tools/build-worker.js`, then `npx wrangler@4 deploy` from `worker/`.
3. **Apps Script:** the owner pastes it in. List exactly which files changed, and say to replace everything in the existing file (Cmd+A, paste), never to add a file: a second copy breaks the script. Then deploy a new version of the existing deployment, so its address stays the same. (`tools/deploy-lyrebird.js` can do this instead, once clasp is set up.)
4. Open both addresses in `docs/js/config.js`: each replies with its live version.

API keys are typed by the owner at hidden prompts. Never ask for them in chat or put them in a file.

## Design rules

"The design system" in `REDESIGN.md` is the rule book: colours, text sizes, spacing, corners, shadows, cards, icons and controls. Read it before changing how anything looks. `Tests/styles.test.js` enforces much of it; a real exception needs a `why:` comment on the same line of `docs/styles.css`. Check phones first.
