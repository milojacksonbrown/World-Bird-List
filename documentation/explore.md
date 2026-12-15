# Find birds: what you could see there now

*(In the app this section is called **Find birds**; it was Explore, with Plan a trip as its second tab, until December 2026. This page, like the code, still says Explore.)*

Back to the [short README](../README.md).

click any country on Explore's own map, then a state or county (or pick from the lists, or click *Explore* beside a place on the main map) and see the birds reported there in the last 30 days that aren't on your list yet, grouped by family with when and where each was last reported: what you could find there now. Pins on the map show those places, bigger where more new birds were seen; a bird's 📍 button jumps to its pin, which links to Google Maps for directions and to the eBird hotspot page. *See other places* lists everywhere else that bird was reported in the place in the last 30 days, with green pins (asked of eBird one bird at a time, only when clicked). A search box finds any of the 4,200 countries, states and counties Explore knows, the hotspots on the map, and any bird (yours first) as you type. Pick a bird and Explore shows everywhere it's been reported in the area in the last 30 days, with pins and whether it's on your list; if it hasn't been seen there, it offers the bigger areas it's in. Search, the menus, the map and the trail all go the same way: the menus fill in, the map zooms to the place and outlines it, and the search runs (a menu change waits a moment, so picking a country then a county asks eBird once). eBird doesn't always file sightings where the map draws them (its "Edinburgh" includes all of Lothian, and it files nothing under East Lothian), so each sighting's position is checked against the place's outline: ones inside a neighbouring area go in a "just outside" note, ones near the border or off the coast (islands, pelagic trips) stay, and an area eBird files nothing under is asked about as a circle around its outline instead. Sightings from a birder's own place (eBird's "personal locations", not hotspots) are pinned too, named as on the public checklist, with a note that it isn't a hotspot and no hotspot link.

## The map: a background, outlines and pins

Explore's map has a **Map | Satellite** switch, like the trip's route: Esri's topographic map or satellite pictures underneath, remembered in your browser. The country, state and county outlines are drawn as lines over it (dark on the map, light on the pictures), so the background shows through; they still answer a click, through a see-through fill, and the place you've picked is tinted and outlined in green. The pins sit above everything, and the map now zooms in far enough (and a chosen hotspot opens close enough) to see the ground it's on.

## On a phone

Tested with fingers on a 390 px screen (80 new birds at 30 places), the map was hard work: a pin's pop-up ran off the top of a 260 px map and covered its zoom buttons, a tap on the land changed the whole search to that country, a country's 26 pins made 193 overlapping pairs, the buttons were 30 px (a finger needs about 44), and after a bird's 📍 there was no way back down the list. Now (`docs/js/app/68-mapkit.js`, shared with Plan my trip's map and Your trips'):

- **A sheet instead of pop-ups.** With fingers, tapping a pin opens its place in a sheet along the foot of the screen, above the tab bar: its name and count first, all of it with a tap on the handle or a swipe up, closed by its ×, a swipe down, a tap on the map or Escape. The map stays free above it, and the pin (marked in green) is moved into view above the sheet. With a mouse, pins still open pop-ups.
- **The map first.** On a phone the map is most of the screen (it was under a third), and choosing a place brings it up to the top; the country and state menus fold to one line saying where you are ("Country and state · United Kingdom").
- **A tap on the land is offered, not taken.** "Ireland: show its birds →" appears where you tapped; a mouse click still goes straight there.
- **Pins you can pick.** After a search the map zooms to the pins (it used to stay on the whole country, the pins bunched in a corner), and pins that would overlap are merged into a numbered circle that parts as you zoom in (tap it to zoom in). Each pin has at least 40 px to press.
- **Buttons for fingers:** zoom, *Fit the pins* and *Full screen*, 44 px each; full screen fills the phone with the map (Escape or the button again to leave). The map's credit is an ⓘ that opens to it, and the mouse-wheel tip isn't shown to fingers.
- **Back to the list.** After a bird's 📍 takes you up to its pin, a chip, *↓ Back to the list*, brings you back down to that bird.

The screen checks test all of this at phone size, with touch (`tools/check-screens.js`, *Explore's map on a phone*).

## Hotspots in the search box

- **Search any eBird hotspot.** Once you click into the search box, Lyrebird's `hotspots` job fetches eBird's list of hotspots for the state you're exploring (or the whole country, if you've only picked a country; or around you, after *Around me*), once per visit. They appear as their own group, *eBird hotspots*, beside places, birds and the pins on the map, each with how many species have been recorded there and its county. Among equally good matches, the most-birded hotspot comes first.
- **Choose one** and Explore lists the birds reported right there in the last 30 days that you haven't seen (or the rarities), with links to its eBird page and Google Maps. `recent` takes a hotspot id (`L123456`) where a region code would go, as eBird's API does.
- **Sizes, measured:** England alone has 15,431 hotspots, about 350 KB compressed. Lyrebird passes each on as a short row (id, name, position, species, county), keeps at most 20,000 (the most-birded), and remembers each list for a day.

## Rarities and Around me

- **Rarities.** A switch beside the search box changes the list from *New for you* to *Rarities*: eBird's "notable" sightings, birds its reviewers' filters flag as unusual for that place or that time of year. Rarities are worth knowing about even if you've already seen the bird somewhere else, so this list shows every one, with a *New for you* tag on those that would be lifers. Many notable reports haven't been checked by eBird's reviewers yet, and the page says so. Lyrebird's `recent` job takes `notable: true` and asks eBird's notable list instead; eBird sends every report of a rarity (not just the latest, as the ordinary list does), so Lyrebird keeps each species' most recent one.
- **Around me.** One button asks the browser where you are (the browser asks you first, and nothing happens until you click). The position is rounded to two decimal places, about a kilometre, before it leaves the page, and goes only to Lyrebird and on to eBird, which answers with the birds reported within 25 km. A dashed circle on the map shows the area. Lyrebird remembers the answer for an hour, as for any place, and nothing else keeps the position.

eBird's API can say which species have been reported in a place in the last 30 days, for any country, state or county. That's a live answer to "what's around at this time of year", without the all-time vagrants a full species list would include.

- **Through Lyrebird, so the key stays private.** Lyrebird has a third job, `recent`, separate from the AI: it takes an eBird region code (checked against a strict pattern), adds the eBird key from its settings, and passes on only the species code, the last date, the place name and its position (to about 10 m).
- **Polite to eBird.** Each place's answer is remembered for an hour (Apps Script's cache), so repeated clicks don't call eBird again, and Explore has its own daily cap, separate from the AI's.

**Speed, measured before changing anything.** When the site started to feel slow, the obvious guess (more data for the AI to go through) was wrong: the AI never reads anyone's data. Timing it on the live site showed where the waits were, and each got its own fix:

| Wait | Before | Fix | After |
|---|---|---|---|
| First fact file | about 1 s, for 6.8 MB of data files (about 1 MB compressed) | Fetched in the background once the dashboard shows; the range text and sounds slot in when they arrive, never holding the fact file up | about 0.1 s |
| A range map | 2–3 s, while GBIF builds the map on request | Maps already drawn are remembered in the browser (the 40 most recent, for a month) | instant the second time |
| Lyrebird | about 1.4 s for Google to answer at all, plus 2–3 s for the AI | A wake-up visit when the dashboard shows (no AI, nothing counted), and a question already asked that day is answered from memory without the AI | the AI's wait is gone for repeated questions (the example buttons, say) |

Country clicks were already quick (about 0.25 s; each country's outlines are a separate small file).
- **A bug worth remembering.** Lyrebird tidies away old daily counters by name, and Explore's counter was called `EBIRD_` + date, so the tidy-up also deleted `EBIRD_API_KEY`: each time the key was added, one request worked and then it vanished. The tidy-up now only removes names that are a prefix followed by a date, the counter is called `RECENT_`, and a test checks the keys survive.
- **Matched by eBird's own codes.** AviList records the eBird code for every species, so eBird's answer maps straight onto your list; the page then lists the species you haven't seen, by family, in checklist order.
- **Its own map, so anywhere can be explored.** The main map is about your list, so Explore has a separate one: every country is clickable, then its states and provinces (the same Natural Earth shapes the main map zooms into), and in the UK, France, Ireland and Indonesia a second level of counties. Natural Earth's state codes are the international ISO ones eBird uses too, so they match directly (Victoria is `AU-VIC`, California `US-CA`); the rest, and counties, are matched by name (Finistère is `FR-BRE-29`).
- **The right codes for places.** The place picker uses eBird's own country, state and county codes, saved during the region-totals run (`tools/build-explore-regions.js`). The map's county shapes come from Natural Earth, with different codes, so the map's *Explore* links match counties to eBird's by name.

## Birders' own places: shown, not hidden

The first version hid any sighting eBird marks as a personal location (a place a birder set up themselves, often a garden), passing on no name or pin. That threw away a lot of useful sightings, so it was reversed, deliberately:

- **eBird already decides what's sensitive.** For species at risk from disturbance or trapping, eBird hides the location before anything reaches its API, so those never come through at all.
- **Everything else is already public.** Anyone logging on eBird shares their checklists, and each checklist page shows its place on a map. Explore shows the same thing, no more precisely (positions to about 10 m).
- **It's marked for what it is.** A personal location's pin says it's a birder's own place, not a hotspot, and has no hotspot link, because there's no hotspot page.

