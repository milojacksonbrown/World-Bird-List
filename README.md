# Life List: a field guide to your birds

A bird-watching life list that matches your [eBird](https://ebird.org) sightings to [AviList](https://www.avilist.org/), the new global checklist of the world's birds, with two AI features built so that the AI can't get things quietly wrong.

**[Try it →](https://milojacksonbrown.github.io/World-Bird-List/)**
Upload your own eBird data, or press *Try with sample data* to see mine. It's made for phones first, and installs as an app.

It comes in two forms that share the same code:

| | Google Sheets version | Web app |
|---|---|---|
| For | Me: a permanent, editable life list | Anyone with an eBird account |
| Data | Kept in my Google Drive, updated daily | Read in the visitor's browser, never uploaded |
| AI | Name Fixes assistant | Name Fixes, plus *Ask your list* |

<p>
  <img src="docs/screenshot.png" width="73%" alt="Life List's Home on a computer: the date, a button for the year in birds, and three doors. Your birds shows 649 species and the latest lifer; Go birding offers Find birds, Around me and Plan a trip; Play and share shows today's four games and friends.">
  <img src="docs/screenshot-phone.png" width="24%" alt="The same Home on a phone: the doors one above another, and a tab bar along the bottom for Home, Your birds, Go birding and Play and share.">
</p>

---

## The problem

eBird and AviList don't always agree on what counts as a species. AviList might treat the Hooded Crow as part of the Carrion Crow, for example, or split one eBird species into two. Any eBird name with no exact AviList match falls out of the count until someone looks it up and fixes it by hand. That's slow, and typos are easy.

Life lists are also full of questions that a spreadsheet makes awkward to answer: *Which families have I barely touched? What was my best year? What have I seen in Thailand?*

## How it's laid out

Once a list is loaded, **Home** has three doors, each showing what's new there today. They lead to the app's three groups:

| Group | Sections |
|---|---|
| **Your birds** | The count, Where in the world, Through the years, Latest lifers, Conservation, Your trips, Ask your list |
| **Go birding** | Find birds, Plan a trip |
| **Play & share** | Friends, Test yourself (a quiz and four daily games) |

On a phone, a tab bar along the bottom always has Home and the three groups. On a computer, the same row sits at the top, with the group's sections below it. It tucks away as you scroll down and comes back as you scroll up.

## What it does

- **The count, the map and the years:** species, families, orders and countries seen as a share of the world's birds; a map shaded by how much of each country's (and state's, and county's) birds you've seen; lifers by year and month.
- **Latest lifers and fact files:** an illustrated sticker of every bird, and a fact file with its range map, sounds, size beside a person, IUCN status and your own records.
- **Your trips:** a day, a trip or a whole year put back together from eBird's separate checklists, with a route map, the birds as stickers, an AI write-up that's checked against the facts, and a shareable card or print-size poster. [More →](documentation/trip-generator.md)
- **Your year in birds:** each December and January, a story of your year, a card at a time: your first lifer, best day, rarest bird, busiest month. It plays by itself like a phone story (hold to pause). Each card can be shared on a phone, or saved or copied as a picture on a computer.
- **Find birds:** the birds reported in any place, any eBird hotspot, or around you in the last 30 days that you haven't seen, or the rarities there, with pins on a map. Listed by family or by place; in London, borough by borough. [More →](documentation/explore.md)
- **Plan a trip:** an outing for the time you have (two hours, half a day, a day), on foot, by car or by public transport, to the places with the most birds you haven't seen. It starts from where you are, or from a place, UK postcode or coordinates you type, or a spot you tap on a map.
- **Friends:** share your list under a code and add friends by theirs: a leaderboard, what's new on their lists, the birds on their latest trips you haven't seen, and a side-by-side comparison. [More →](documentation/friends.md)
- **Names to check:** every eBird name that doesn't match AviList, with an AI-assisted suggestion you accept or ignore.
- **Ask your list:** questions in plain English, answered from your own data.
- **Test yourself:** a quiz on your own lifers, by picture or by ear, on any group you name; Flyway, a daily word-search of birds; Field notes, a daily mystery bird found on its family tree; Pecking Order, a streak of size questions; and GISS, ten bird shapes a day (and practice); plus the bird wheel, every family arranged as the family tree arranges them.
- **Milestones:** your first lifer, every 100th (and your 10th, 50th, 150th, 250th and 750th), your first and 100th family, each new country, and a note when a new file passes one.
- **An app for the field:** install it on a phone ("Add to Home Screen"); it keeps a copy of the site, and your list if you tick the box, so it works without signal.
- **Bird names in 45 languages.**

Every feature in detail: [documentation/features.md](documentation/features.md).

## The design

The look is "specimen labels": a field guide's cream paper, serif headings and small labelled discs. After Ben reviewed the site, I rewrote it as one small design system ([`REDESIGN.md`](REDESIGN.md)) that every part of the app now follows:

- **Named values for everything:** colours, spacing on 4 px steps, corner sizes and text sizes. Counted the same way before and after, the styles went from 24 corner sizes to 10 and from 43 text sizes to 14.
- **One of each control:** one switch, one button size, one chip, one kind of card, so things that do the same job look the same.
- **One icon style:** pale discs with two-tone drawings, coloured by group (gold for Your birds, green for Go birding, purple for Play & share), and no emoji on buttons.
- **Phones first:** every change is checked at 375 px wide as well as 1440 px, and the page never slides sideways.
- **Kept that way by tests:** a style test fails if a raw colour or an off-step space creeps in without a written reason. About 175 screen checks, in a real browser, measure the layouts and run an accessibility scan (WCAG 2.2 AA) on every screen.

## The AI, kept honest

One rule runs through every AI feature: **the AI proposes, ordinary code verifies.** The AI never edits data and never answers from its own memory. It picks from a fixed set of options, or fills in a small form, and code checks that before anything happens:

- **Name fixes:** string matching and AviList's own subspecies list settle 99.9% of eBird's names with no AI at all. The AI only picks from a shortlist, and confidence comes from whether independent methods agree, not from the AI.
- **Ask your list:** the AI turns a question into a structured query, checked against the allowed tables and fields, then run in your browser. It never sees your data.
- **Trip write-ups:** every number and name in the AI's sentences must be in the facts it was given, or the write-up isn't shown.
- **Lyrebird**, a small middleman, keeps the API keys secret, caps daily use, and runs on Cloudflare first with Google Apps Script as the backup. Two AI companies (Groq, then Google Gemini) back each other up, and the site keeps working without either.

How it works, and what testing found: [documentation/ai.md](documentation/ai.md) · [documentation/testing.md](documentation/testing.md).

## Privacy

- Your eBird file is read in your browser and never uploaded.
- The AI is sent only bird names, your question, or a short summary of a trip, never your sightings.
- Find birds' "Around me" sends only a position rounded to about a kilometre, and only when you click it.
- The sample data is my own list, with comments, counts and observer details removed and exact addresses blurred.
- Everything that leaves your browser, what Friends keeps and how to delete it is set out on the site itself, under **Privacy and your data** at the foot of the page. Beside it, **Accessibility** says which standard the site aims for (WCAG 2.2 AA), how it's checked, and the known gaps.

## How I built this

I built this with [Claude Code](https://claude.com/claude-code), Anthropic's AI coding assistant, as a learning project. My role was the product and the decisions: what it should do and for whom, the design documents ([`DESIGN.md`](DESIGN.md), [`DASHBOARD-DESIGN.md`](DASHBOARD-DESIGN.md), and [`REDESIGN.md`](REDESIGN.md) after Ben's review) agreed before any code was written, the look, what counts as a correct answer, and testing everything in the real browser. Claude Code wrote most of the code and explained each change in plain English first. What I learned, the project layout, and how to run and deploy it: [documentation/building.md](documentation/building.md).

```bash
node --test
python3 -m http.server 8765 --directory docs
npm install && npm run check:screens   # the screens, in a real browser
```

## Documentation

| Page | What's in it |
|---|---|
| [Features](documentation/features.md) | Everything the app does, in detail |
| [Your trips](documentation/trip-generator.md) | Stops, distance, the route, the AI write-up, the shareable card and poster |
| [Find birds](documentation/explore.md) | Live sightings from eBird, rarities, Around me, and how places are matched |
| [Friends](documentation/friends.md) | Sharing under a code, the leaderboard, what's new, friends' trips, and what's shared |
| [Fact files](documentation/fact-files.md) | Stickers, range maps from GBIF, sounds from xeno-canto, and the trait datasets |
| [The AI features](documentation/ai.md) | Name fixes, Ask your list, and Lyrebird on two hosts with two AI companies |
| [Testing](documentation/testing.md) | The automated tests, the coverage check, and the model accuracy runs |
| [Building and running](documentation/building.md) | What I learned, project layout, running locally, deploying Lyrebird |

## Credits

- **Checklist:** AviList Core Team. 2026. *AviList: The Global Avian Checklist, v2026.* https://doi.org/10.2173/avilist.v2026. Licensed under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/), and converted to a smaller format for this site.
- **Sightings and regional species totals:** [eBird](https://ebird.org) (Cornell Lab of Ornithology). This project isn't affiliated with eBird or AviList.
- **Map pins** are drawn as SVG teardrops (tip on the spot). **Map:** country and state/province outlines from [Natural Earth](https://www.naturalearthdata.com/) (public domain; the countries built from the same detailed 1:10m data as the states, `tools/build-world.js`, so their coasts and borders line up at any zoom), drawn with [Leaflet](https://leafletjs.com/). Under the trip generator's route and Explore's map: Esri's [World Topographic Map](https://www.arcgis.com/home/item.html?id=30e5fe3149c34df1ba922e6f5bbf808f) or [World Imagery](https://www.arcgis.com/home/item.html?id=10df2279f9684e4a9f6a7f08febac2a9) (satellite), credited on the map. **Charts:** [Chart.js](https://www.chartjs.org/).
- **Bird names in other languages:** IOC World Bird List v15.2, multilingual edition (Gill, F., D. Donsker & P. Rasmussen, Eds), CC BY 3.0, via huashu-bird-sticker. One file per language (`tools/build-names.js`), loaded only when chosen.
- **Recent sightings (Find birds):** [eBird](https://ebird.org), Cornell Lab of Ornithology, through its API.
- **Bird sounds:** [xeno-canto](https://xeno-canto.org), each recording by its recordist under its Creative Commons licence (credited beside each player).
- **Range maps:** eBird's occurrence records (the eBird Observation Dataset), via [GBIF.org](https://www.gbif.org), fetched when a fact file opens.
- **Bird descriptions:** [Wikipedia](https://en.wikipedia.org), CC BY-SA 4.0, each credited and linked in the fact file, fetched when it opens. "How to recognise it" is the article's Description section, shortened by code. The habits paragraph under it is written by code from AVONET and BIRDBASE.
- **Bird illustrations:** [huashu-bird-sticker](https://github.com/alchaincyf/huashu-bird-sticker) v2.3.6 by Huashu (Bird Album), CC BY 4.0. AI-generated; resized for the icons.
- **Bird traits:** AVONET (Tobias, J.A. et al. 2022, *Ecology Letters* 25: 581–597, https://doi.org/10.1111/ele.13898) and BIRDBASE v2025.1 (Şekercioğlu, Ç.H. et al. 2025, *Scientific Data*, https://doi.org/10.1038/s41597-025-05615-3), both CC BY 4.0, joined to AviList and converted to a smaller format. Wingspans: Fox, M.R., Brunton, E.A. & Shephard, J.M. (2026) Avian wingspan database: empirical and predicted wingspan for 10,618 flighted bird species, figshare, https://doi.org/10.6084/m9.figshare.32089083, CC BY 4.0.
- **Family tree:** the [Open Tree of Life](https://opentreeoflife.org) synthetic tree (opentree16.1; Hinchliff et al. 2015, *PNAS* 112: 12764–12769), CC0, one species for each AviList family (`tools/fetch-tree.js`).
- **AI:** OpenAI's GPT-OSS 120B on Groq, with Google Gemini as the backup, through Lyrebird.

## Rights

© 2026 Life List. All rights reserved for now: this is a portfolio project, and an open licence will follow once it's finished. Until then, you're welcome to read the code, but please ask before reusing it. The data, pictures and sounds it uses aren't covered by this: each keeps its own licence, listed under Credits.
