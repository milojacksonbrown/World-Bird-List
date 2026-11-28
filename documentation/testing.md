# Testing

Back to the [short README](../README.md).

- **Screen checks** (`npm run check:screens`, `tools/check-screens.js`): 72 checks in a real browser (Chrome, through Playwright) at three sizes (1440 px, 1100 px and a 375 px phone), with the sample data and every outside service blocked, so the result is the same each time. They check that every section opens on its own and Back works, the stickers are there and none pokes off the edge, nothing makes the page scroll sideways, the route round the title is the same on a long page and the page shrinks back after one, the top bar shrinks without moving the page, the trip map has its stops, the share card draws and its tabs switch, a fact file opens, the milestone filter works, a friend can be added by code, compared, and shown on the leaderboard (ranked by a best too) with what's new, their milestones, their whole latest trip, their birds near a pretend location (with Lyrebird stood in for), and on an iPhone a friend's link offers the code to copy into the app, the Install the app button appears as it should (the steps on an iPhone, the browser's prompt on Android, nothing once installed), and nothing logs an error. Their first run found a real bug: on a phone the trip menu was 28 px wider than the screen.
- **221 automated tests** (`node --test`) cover:
  - the AviList conversion and name matching
  - the confidence rules
  - the dashboard's numbers
  - Lyrebird's request checks, run against fake Google services, so no real key or internet is needed
  - Lyrebird on Cloudflare Workers: the same replies as Apps Script, Groq first and Gemini as backup, the shortlist rule, the daily cap and the new-day tidy-up (with Node's own SQLite standing in for D1, so the real SQL runs), remembered answers, Explore's privacy rule, other websites refused, and the bundle kept up to date
  - Friends: the shared summary holds only names, first dates and countries; Lyrebird tidies and checks a shared list, makes codes in the right form, stores only a hash of the edit key, and refuses an update or delete without it; several lists are read in one request; what's new since an update; a shared trip keeps only dates, countries and species; two lists, and a friend's trip, compare correctly; birds are filtered by first country and by rarity; and a code's bird is offered from your own birds (one per word, filled with well-known birds) and must be one of AviList's bird words, a list checked against AviList; a list can move to a new code, keeping its edit key and what's new; your bests (day, trip, place, checklist, most-logged bird) with location names only if chosen; a friend's milestones from what they share; their birds near you, nearest first; and each person's colour and picture (chosen, else steady ones from their code, in the colours Lyrebird accepts); and adding works both ways (only a code's owner can say they added someone, each note read once, following a changed code, gone when a list is deleted)
  - the query checker, which has to reject unknown tables and fields, the wrong value types, and tampered replies
  - the fact files: every fact labelled with its source, unknown facts left out, made-up checklist IDs not linked, and a thumbnail present for every species with a sticker
  - the range map: reading GBIF's vector tiles (from a tile built by hand in the test), grid cells, the projection, sorting by season (a few off-season records don't make a cell year-round), leaving out strays, and framing
  - Explore: Lyrebird's `recent` job (one entry per species, birders' own places shown and marked personal, the key in a header, an hour's memory, its own daily cap, bad region codes refused), and turning eBird's answer into the species you haven't seen, by family
  - Explore's hotspots: eBird's hotspot list as short rows (most-birded first, bad ids and positions left out, each with its county, remembered for a day), by region or around a point, and a hotspot's own sightings
  - Explore's rarities (eBird's notable list, for a place or around a point, remembered apart from the ordinary list, each species' latest report kept) and listing them with the birds you've already seen marked
  - the trip generator: stops that merge Merlin's one-bird lists, distance travelled (between stops plus on checklists, never one or the other), trip titles and their areas, "the" before some countries, outings (days, trips and whole years), and the AI write-up's checks (every number and capitalised name must be in the facts it was given)
  - the fact file's About the bird: the habits paragraph says only what the trait data has (cuckoos, birds without nests, island and flightless birds), and Wikipedia's summary is only used when the article is this species, cut at a sentence
  - the quiz: lookalike wrong answers, and which typed answers count (spellings, other names, slips, short names) and which don't
  - a syntax check on the page's own scripts
  - the trait data: unpacking the compact file, filtering and sorting by weight, habitat, diet and nest, and unknown values never matching
  - a check that the website's copies of the shared code are up to date
  - a check that every AviList family has a silhouette, so a new AviList edition can't quietly leave a bird without one
- **A coverage check for Name Fixes** (`tools/check-ebird-coverage.js`) runs every one of eBird's 11,201 species names, and 4,700 subspecies groups and forms, through the matching with no AI. **99.9% are settled without AI**: 11,168 match AviList directly, and 21 more through AviList's subspecies list (all 21 checked by hand). The 12 left over are all extinct birds that AviList's list leaves out, so every living bird eBird recognises is matched with no AI. Full report: [`Tests/ebird-coverage.md`](../Tests/ebird-coverage.md).
  - **It found a real bug.** The eBird reader skipped any name containing "domestic" or "hybrid", meant for farmyard ducks and hybrids. But that also threw away **House Sparrow** (*Passer domesticus*), **Whiskered Tern** (*Chlidonias hybrida*) and Kelp Goose (*Chloephaga hybrida*). My own list was two species short (638, not 640). It now matches eBird's exact labels, "(Domestic type)" and "(hybrid)", and tests cover all three birds.
- **An accuracy check for Ask your list** (`tools/check-questions.js`) sends 16 realistic questions to the live AI and records whether each was understood correctly, including two it *should* refuse. I ran the same questions on two models:

| Model | Understood correctly | Rejected by the checker | Google server errors | Typical answer time |
|---|---|---|---|---|
| **GPT-OSS 120B on Groq**, the default | **16 of 16** (and 18 of 18 with two newer questions) | 0 | 0 | about 2.5 s |
| Gemini 3 Flash (preview), the backup | 14 of 16 | 1 | 1 | about 3 s |
| Gemma 4 26B (Google's open model), tried and dropped | 10 of 16 | 3 | 3 | 4 to 80 s |

Full results: [Groq](../Tests/question-accuracy-groq.md), [Flash](../Tests/question-accuracy.md), [Gemma](../Tests/question-accuracy-gemma.md), and a [live run with the fallback switched on](../Tests/question-accuracy-fallback.md) (Flash out of quota, so Gemma answered 14 of 16; 12 right, the rest refused by the checker). **No wrong answer reached the screen with any model.** Every malformed query was caught by the checker. Gemma's failures included field names with stray Russian and Arabic words or a leftover token (`<unused694>seen`) in them, and an invented field (`tourist_count_of_species_per_country`). It also sometimes repeats itself in its explanations ("…ls-ls-ls-ls"), which is why the site labels backup answers "worth a closer look". Gemma was usable as a backup in theory, but in practice its answers were too often unhelpful, so I replaced it. GPT-OSS 120B on Groq got all 16 right. It's a much bigger model, and Groq can *guarantee* the reply matches the required format ("strict" structured output). Its free tier also allows far more requests than Gemini Flash's.

**What testing found.** On the first live run, Gemini chose the right table every time but dropped the filters and sorting. I'd marked those parts of the reply as *optional*, and the model leaves optional keys out when it's forced to reply in JSON. Making every key required, with explicit "none" values, fixed it, and a test now guards against it coming back. The checker caught every malformed query, so nothing wrong was ever run.

The free Gemini tier turned out to be the real constraint, more than the code. On the same day:
- the preview model ran out of quota;
- an older model was unavailable to new API keys;
- a newer one was overloaded.

That's why Lyrebird falls back to a second model, and why the site keeps working without the AI.
