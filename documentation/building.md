# How it was built, and how to run it

Back to the [short README](../README.md).

## How I built this

I built this with [Claude Code](https://claude.com/claude-code), Anthropic's AI coding assistant, as a learning project. My role was the product and the decisions:
- what the tool should do, and for whom;
- the design documents ([`DESIGN.md`](../DESIGN.md), [`DASHBOARD-DESIGN.md`](../DASHBOARD-DESIGN.md)), agreed before any code was written;
- the look (a field guide), and what counts as a correct answer;
- testing everything in the real spreadsheet and browser, and pushing back when results were wrong.

Claude Code wrote most of the code and explained each change in plain English before making it. The commit messages explain each change too.

Some things I learned along the way:
- **Design the AI's job to be checkable.** "Choose from this list" and "fill in this form" can be verified by code. "Tell me the answer" can't.
- **Don't trust a model's confidence in itself.** Measure agreement between independent methods instead.
- **Test against the live model, not just mocks.** The optional-keys problem only showed up with real Gemini replies.
- **Test against the whole reference list, not just your own data.** Running all 11,201 eBird names found a bug that my own 2,200 records had hidden in plain sight.
- **Measure before choosing a model.** The same 16 questions on three models gave a clear answer (16, 14 and 10 of 16), instead of a guess. Switching company took one small code change, because all AI calls go through one function and every answer is checked the same way.
- **Don't depend on one provider.** Free tiers run out, get busy and withdraw models. Two companies in a fallback chain keep the feature working.
- **Plan for the free tier failing.** Rate limits, withdrawn models and busy servers are normal, so the product should still work without the AI.
- **Be polite to free APIs, and make long jobs resumable.** eBird answered "too many requests" (HTTP 429) when the totals tool asked too fast. It now sends one request at a time, pauses and slows down when refused, and caches every answer, so a stopped run carries on where it left off.
- **Make a chart answer the reader's question.** Bars scaled to my best region made Victoria look complete when I'd seen 30% of its birds. Showing species seen out of the total recorded fixed it.
- **Keep secrets out of code**: API keys live in Script Properties, behind a middleman with a spending cap.

## Keeping it quick on a phone

A loaded list opens on Home, which needs only the checklist and your file. The big files wait until something uses them: the three maps (Where in the world, Your trips and Explore, which need the world's outlines, 2.5 MB) are drawn the first time their section is opened, and the bird recordings (4 MB) are fetched when Test yourself or a fact file is opened. Before this, a phone downloaded about 7 MB more as the page opened and drew three maps nobody was looking at. (The offline helper still saves the core files in the background once, so the app works without signal.)

A speed test in December 2026, with a phone's slower processor and a slow 4G connection simulated, found three more things, now fixed. Through the years (four charts, the calendar and the year in birds) was drawn at every start, though it's hidden behind Home; it's now drawn when first opened, like the maps. Every number and date made a new formatter, thousands of times for the calendar; there's now one of each. And the charts asked the browser for the page's colours dozens of times, each one making it work out the whole page's layout; the colours are now read once. Together: a return visit shows your list in about 1.2 s instead of 1.5, with a third less time where taps feel sluggish, and a picked file draws in half the time. The checklist also starts downloading as the page opens (a preload) instead of after the scripts, which mostly matters on connections that are slow to answer rather than slow to download.

## Project layout

| Path | What it is |
|---|---|
| `LifeList.gs` | The Google Sheets version: builds the tabs, reads eBird data, matches names, runs daily |
| `NameFixesAssistant.gs` | Name matching, shortlist, confidence rules and the AI call to Groq or Google (shared by the sheet, Lyrebird and the website) |
| `AskYourList.gs` | The question tool: allowed tables, prompt, query checker, runner and description (shared) |
| `Lyrebird/Lyrebird.gs` | The AI middleman web app (Apps Script; now the backup) |
| `worker/` | The same Lyrebird on Cloudflare Workers (the site's first choice): `main.js`, settings, and how to deploy |
| `tools/deploy-lyrebird.js` | Deploys the Apps Script copy of Lyrebird with clasp, keeping its web address |
| `tools/build-worker.js` | Bundles the shared Apps Script code with `worker/main.js` into `worker/dist/lyrebird.js` |
| `tools/build-traits.js` | Joins AVONET and BIRDBASE to AviList (weight, range, habitat, diet, nests…) and writes the coverage report |
| `tools/build-explore-regions.js` | Every country, state and county with its eBird code, for Explore's place picker |
| `tools/build-other-names.js` | The names GBIF uses for AviList species it doesn't know by name (renamings, spellings) and the species recent splits are still filed under, for range maps and traits |
| `tools/fetch-sounds.js` | Fetches two recordings' details (song and call) per species from xeno-canto, resumably; `--rebuild` rewrites the file from the saved answers |
| `tools/build-names.js` | Builds one file of bird names per language (45) for the language picker |
| `tools/build-factfiles.js` | Builds the sticker thumbnails, the sticker index and AviList's range text for the fact files |
| `docs/js/app/` | The page's code, in named parts (`20-trip.js`, `30-share-card.js`, `70-explore.js`…). They're the chapters of one function, so they share its variables; `tools/build-app.js` joins them into `docs/js/app.js`, which the site loads, and a test fails if that's out of date |
| `tools/build-app.js` | Joins the parts in `docs/js/app/` into `docs/js/app.js` |
| `tools/check-screens.js` | Checks the screens in a real browser (this computer's Chrome, through Playwright): every section opens, stickers and the route behave, the share card draws, nothing overflows a phone. Screenshots go to `Tests/screenshots/` |
| `docs/hide/` | **The Hide**, a daily game in a bird hide, its habitats taking turns by the day, on a page of its own, linked from Test yourself while friends try it: `birds.js` (every bird, tagged with its habitats, and scarce or rare if it's hard to see for real; each day deals fifteen from the pool, a scarce bird on about one day in four and a rare one about one in ten, each with a wax seal in the notebook), `models.js` (the shapes of birds and plants, as small 3D models), `wetland.js`, `forest.js`, `jungle.js`, `coast.js` and `grassland.js` (the habitats, each in three layouts that take turns: ground, plants, trees to perch in, and the spots birds use; a habitat's vagrant is usually a bird of another habitat), `day.js` (which birds come, where and when, and the time of day, worked out from the date; night birds only in the dark ends of dawn and dusk; and each bird's signature habit now and then, one bird at a time so the watch stays calm), `view.js` (drawing it with distance, by eye and through binoculars), `game.js` (looking, spotting, naming, the medal frames each bird earns, the poster on the wall that shows the birds about today in order of rarity, the note beside it that opens How to play (the notebook keeps every bird, in order, with no pins), a found bird's Fact file button in the notebook, and the two powers on the shelf, once a day each and one at a time: the tea makes you Caffeinated, so for twenty seconds a note shows over each bird you haven't found as it calls, or at the edge pointing the way; the sandwich is Food for thought, so for a minute naming a bird gives two names to choose from instead of four), `shutter.js` (the inside of the hide, where you start and come back to: shutter, shelf, poster, the friends' chalkboard, note and a wall clock counting down to sunset, and where each can be clicked), `notebook.js` (every bird you've named and how many tries it took, kept on this device; only a day's first watch counts, any more are practice; and the numbers the friends' board shows, never which birds), `book.js` (the notebook's cover, paper, page turn, habitat tabs and hand-drawn frames), `postcards/` (each scene drawn small for the notebook, by `node tools/build-postcards.js`: run it after changing how a scene looks), `sprites.js` (each bird drawn flat, a pixel at a time, for the notebook and the end of the day: rows of letters for colours, some sharing a base shape), `pixels.js` (what those are painted with), `light.js` (the sun-and-moon dial, and the light of each time of day: dawn, day or dusk), `reserve.js` (birds made and checked for the habitats still to come, mountains and desert: the game doesn't load it). For testing: `?day=2026-12-25` plays another day, `?place=jungle` a habitat, `?time=dawn` a time of day, `?at=200` starts that many seconds in, `?fps` shows how smooth it is |
| `docs/hide/lib/` | One MIT library, built once into a plain file and kept here (what from, and how, is at the top of it): [ply2d](https://github.com/danielwh2/ply2d) draws the models by sprite stacking |
| `docs/sw.js`, `docs/manifest.webmanifest`, `docs/icons/` | The installable app: its name and icons, and the offline helper that keeps a copy of the site on the device |
| `docs/js/nest-icons.js` | A line drawing for each of BIRDBASE's nest types (none for "No nest" or "Other bird's nest") |
| `docs/js/habitat-icons.js` | A line drawing for each of BIRDBASE's 14 main habitats, shown beside habitats in answers |
| `docs/js/bird-icons.js` | The body-shape silhouettes: which shape each family gets, and the numbers each shape is drawn from |
| `docs/` | The website, served by GitHub Pages. `docs/lib/` holds generated copies of the shared `.gs` files |
| `tools/` | Scripts run on my computer: convert AviList, copy shared code to the site, build country names and state/province outlines, fetch regional species totals from eBird, run the accuracy and coverage checks |
| `Tests/` | Automated tests and accuracy results |
| `documentation/` | These pages: the details behind the short README |

### Running it locally

```bash
node --test
```

```bash
python3 -m http.server 8765 --directory docs
```

Then open http://localhost:8765. After changing a shared `.gs` file, run `node tools/build-site.js` to update the website's copies; after changing a part in `docs/js/app/`, run `node tools/build-app.js`.

The screen checks need the browser driver once (`npm install`, which uses the Google Chrome already installed rather than downloading a browser), then:

```bash
npm run check:screens
```

That runs everything, which takes about 15 minutes on an older Mac, so it's for just before a commit. While working on one thing, run just the parts with a word in their name (and whatever they build on: the friends' Flyway board needs a finished Flyway game, so that's played first):

```bash
npm run check:screens -- flyway
```

`npm run check:screens -- --list` gives the parts' names, and commas ask for several (`-- the bar, quiz`).

### Deploying Lyrebird

Lyrebird runs in two places, and a change to the shared rules needs both redeployed:

1. **The Cloudflare Worker** (the site's first choice): `node tools/build-worker.js`, then `npx wrangler@4 deploy` from `worker/`. See [`worker/README.md`](../worker/README.md).
2. **The Apps Script backup:** `node tools/deploy-lyrebird.js`. It uses [clasp](https://github.com/google/clasp), Google's command-line tool for Apps Script, instead of pasting files into the editor. It pulls the online project first (into `private/apps-script/`, which git ignores), replaces the contents of the files the project already has with this repository's versions (it never adds files), pushes, moves the existing deployment on to the new code so the web address stays the same, and then asks the live Lyrebird its version to check. Add `--dry-run` to see what would change. Before the first run: turn on the Apps Script API at [script.google.com/home/usersettings](https://script.google.com/home/usersettings), run `npx @google/clasp@3.4.1 login` yourself, and give the Script ID once: `node tools/deploy-lyrebird.js <scriptId>`.

### Setting up the Google Sheets version

Follow the instructions at the top of [`LifeList.gs`](../LifeList.gs), or the [setup guide](../Documents/Bird-List-Setup-Guide.pdf). For the AI suggestions, add `NameFixesAssistant.gs` as a second script file and put a [Gemini API key](https://aistudio.google.com/apikey) in **Project Settings ▸ Script Properties** as `GEMINI_API_KEY`.
