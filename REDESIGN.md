# Design: Redesign after Ben's review

Status: draft for Ben to review, 18 Dec 2026. Nothing below is built yet.

Look: **pack B, Specimen labels** (chosen 18 Dec 2026), in `redesign/packs.html`. **Every section in pack B, on a computer and a phone, is in `redesign/design-sheet.html`.** Layouts for Find birds and the phone are in `redesign/mockups.html`. Pictures of both are at the end.

## Problem

Ben reviewed the site on a 1080p screen in Chrome (not on a phone). His main points:

- The look isn't consistent. Cards, switches, buttons and icons are each styled several ways.
- Some of it looks AI-made, such as icons in pale rounded squares and a coloured strip along the top of cards.
- Navigation is unclear: the main tabs are smaller than the tabs inside a section, and opening a section scrolls its top under the sticky bar.
- Find birds is cramped on a computer, and some of its behaviour is confusing or wrong.

The styles file confirms the first point. It has 20 different corner sizes, about 50 different shadows, 43 text sizes and 74 colours. Eleven kinds of card use a coloured top strip, and nineteen use a coloured left strip.

## Goal

- One small design system, written down, that every part of the app follows.
- Clear navigation: you always know where you are, and nothing hides under the bar.
- Fix the bugs Ben found, and add the features worth adding.
- **Phones come first.** Most visitors will be on a phone, which Ben didn't test. Every change must leave the phone layout at least as good as it is now.

## How the work is packaged

Seven blocks, each with its own branch, done in this order. Block 1 is fixes that don't depend on the new look. Block 2 sets the look, before anything bigger is built.

| Block | What | Size |
|---|---|---|
| 1. Fixes | Bugs and small changes Ben found | 1 session |
| 2. Design system | The rules below, applied across the app | 2–3 sessions |
| 3. Find birds | Wider layout, search that stays visible, filter by borough, group by place | 2 sessions |
| 4. Year story | Bars that fill over time, smoother changes, save and copy image | 1 session |
| 5. Plan a trip | Set your location by hand, public transport | 1 session |
| 6. Home numbers | On a computer only, in the card's empty middle (see below) | 1 session |
| 7. Fact files | How to recognise it | 1 session |

A block is done when every "Done means" line below is true, the unit tests and screen checks pass, and it has been checked at phone size (375 px wide) and desktop size (1440 px).

---

## The design system

The field-guide look stays: warm paper, dark ink, greens and earth colours, serif headings, sans-serif for everything else, light mode only. What changes is that it becomes a short list of rules, with nothing styled outside them.

### Colour

The existing colours stay. They're now named by what they're for:

| Name | Colour | Used for |
|---|---|---|
| `--paper` | #f4eee1 | Page background |
| `--card` | #fbf8f1 | Cards |
| `--ink` | #2a2721 | Text |
| `--ink-soft` | #5e574b | Secondary text |
| `--rule` | #cdbfa3 | Borders and dividers |
| `--green` | #1b4332 | Main buttons, the tab you're on, links |
| `--green-soft` | #2d6a4f | Hover, focus ring |
| `--rust` | #9a4a26 | Warnings, wrong answers |
| `--gold` | #c9a227 | Lifers, and the Your birds group |
| `--trail` | #b23a28 | The route drawing and map pins only |

Maps keep their five shades of green, and conservation status keeps its IUCN colours. Any other colour needs a reason written next to it in `styles.css`.

**Group colours: pack B, Specimen labels.** Four packs were tried (`redesign/packs.html`), and B was chosen on 18 Dec 2026. Each group keeps its colour from the app's existing key, shown in small, strong doses, like the coloured dots on museum specimen labels. Cards stay cream.

| Group | Disc colour | Deep colour (text) | Wash (tags) |
|---|---|---|---|
| Home | #b23a28 red | #7f2618 | #f6e3dc |
| Your birds | #a8851a gold | #6e5208 | #f5ebc5 |
| Go birding | #3f8460 green | #1b4332 | #dcebd5 |
| Play & share | #8f7cbf heather | #4e3d7d | #e9e3f4 |

Where each group's colour appears:
- **Disc (icon style B, chosen 18 Dec 2026):** a pale disc in the wash, with a thin ring in the disc colour, and a two-tone picture: lines in the deep colour, white inside shapes, and solid parts in the disc colour. It's 38 px on a card heading and 30 px in the top bar. This replaces the pale squares, and the solid discs with white line icons first drafted. Four styles were tried (`redesign/icon-drafts.html`); B keeps the character of the old pictures in pack B's round shape.
- **Card heading:** the serif title in the deep colour.
- **Label tag:** a small upper-case tag ("Today", "Near you"), deep text on the wash. Only where it says something useful; never repeating a number next to it.
- **Dots and chips:** a 10 px dot in the disc colour where a row needs its group shown, and filter chips outlined in it.
- **Navigation:** the current group and section are outlined in their colour (2 px), with deep text, in both the top bar and the phone's tab bar. (With pale discs everywhere, the outline is what marks where you are.)
- **Games keep their own colours:** Flyway's board stays green for a bird found, gold for the flyway and blue for the letters being traced, and Field notes keeps its tree's green, orange and rust.
- **Each game has its own disc colours,** so the games don't all look the same. Play & share's heather stays for the group itself and its sections.

| Game | Disc colour | Deep colour | Wash | Its picture |
|---|---|---|---|---|
| Quiz | #c49a1c gold | #6e5208 | #f7edc9 | a speech bubble with a question mark |
| Flyway | #b23a28 red | #7f2618 | #f6e3dc | the dotted route to a nest of eggs |
| Field notes | #3f8460 green | #1b4332 | #dcebd5 | a notebook with a coloured spine |
| Pecking Order | #8f7cbf heather | #4e3d7d | #e9e3f4 | scales with filled pans |
| GISS | #4a6178 slate | #24323f | #dfe6ee | a solid bird silhouette |
| Leaderboard | #c0782a bronze | #7a4510 | #f6e5cf | a trophy with a star |
| The Hide | #3e5242 moss | #242628 | #e3e9df | binoculars in pixels, as on the hide's shelf (lenses #789eac, glint #d6e8ee, bridge #2c3030); on its leaderboard, dabs in its seals' colours (scarce #4a8c52, rare #c4322a) and blue for vagrants |
- **Section headings:** each section's title has its group's disc and is in the deep colour.

Everything else stays neutral: main buttons and switches are `--green`, cards are cream, and text is ink. That's what keeps it crisp.

**Contrast:** icon lines are in the deep colours, which reach 6:1 or better on their washes, well above the 3:1 icons need. The solid parts in the disc colour are extra detail, not the only way to read the picture. Text uses the deep colours too, which all pass WCAG AA.

### Text sizes

Six sizes, replacing 43:

| Name | Size | Font | Used for |
|---|---|---|---|
| Display | 40 px | Serif | Big numbers (649 species) |
| Heading 1 | 28 px | Serif | Section titles |
| Heading 2 | 21 px | Serif | Card titles |
| Body | 17 px | Sans | Everything else |
| Small | 15 px | Sans | Captions, notes, table detail |
| Tiny | 13 px | Sans | Map credits and labels only |

### Spacing and corners

- Spacing comes in steps of 4 px: 4, 8, 12, 16, 24, 32, 48.
- A 1–3 px nudge is allowed, to line something up with its neighbour (an icon with the first line of text, say).
- Anything that truly can't follow these rules (the title's screen-sized wordmark, a line drawn in a game) says why on the same line of `styles.css`, in a comment starting `why:`. `Tests/styles.test.js` fails on any raw colour, size, shadow, corner or spacing without one.
- Only three corner sizes:
  - 6 px for inputs and small buttons;
  - 12 px for cards, dialogs and the map;
  - fully round for switches and filter chips only.

### Shadows

A shadow means "this is above the page, or you can click the whole thing". Only three levels:

| Level | Looks like | Used for |
|---|---|---|
| Flat | 1 px `--rule` border, no shadow | Every card that's only information |
| Raised | Border plus one soft shadow; slightly stronger on hover | Cards you click as a whole: Home's doors, the year card, game tiles |
| Floating | Stronger shadow, no border | Sticky bar, dialogs, map pop-ups, the phone's map sheet |

This answers Ben's point about the 2026 card: it keeps its shadow because you click it, and every other card you click as a whole gets the same one.

### Cards

One card style:
- `--card` background, flat or raised as above, 12 px corners, 16 px padding (24 px on desktop);
- a serif heading, with an optional icon before it.

**Removed:** the coloured top strip and the coloured left strip. Where a colour shows a kind of thing (lifers are gold, places red), it goes on the icon or a small dot, not the card's edge.

### Icons

- **Groups, sections and games: icon style B** (see Group colours). The app's own two-tone pictures, in pale discs: lines in the deep colour, white inside, solid parts in the disc colour, on the wash, ringed in the disc colour. Sections take their group's colours; each game has its own. The colours are named in `styles.css` (`--birds-disc`, `--quiz-wash`...), and each section's button names its group's three, so its heading, the tab bar and Home all match.
- **Small icons in buttons and links** (a map pin, a map, a search glass) are [Lucide](https://lucide.dev/icons/) icons (ISC licence, free to use), copied in as SVG code so they work offline, drawn in the button's own colour.
- **No pale rounded square behind icons.**
- Where Lucide has nothing suitable, such as bird-specific things, draw a custom icon on the same 24 px grid with the same line weight.
- **No emoji in buttons or labels** (📍, 🗺️ and 🔍 were replaced). Text symbols such as ✓ and ▶ are fine, and emoji stay inside bird content, such as a shared Flyway result. A test checks every button.

### Controls

| Control | Looks like | Size | Used for |
|---|---|---|---|
| Main button | Filled `--green`, white text | 44 px tall | The one main action in a place ("Show new birds") |
| Second button | Outline, green text | 44 px | Other actions ("Around me", "Reset") |
| Text button | Green text, no box | 44 px tap area | Minor actions ("Show all") |
| Switch | Rounded track, the chosen option filled | 36 px tall, Small text | Choosing a view: New for you / Rarities, Map / Satellite, Your lifers / All birds |
| Chip | Rounded outline, Small text | 32 px | Filters, such as milestone kinds |
| Link row | Icon, label, arrow, 6 px corners | 44 px | A list of places to go, as on Home's doors |

**One of each, everywhere.** In `styles.css`: `.switch`, `.button` (with `.primary` for the main one), `.text-button` and `.chip`. Button text is Small (15 px), the same as switches and chips. A screen check measures every one in every section. Before this there were at least six different switches (`mode-switch`, `years-switch`, `share-tabs`, `day-wall-switch`, `sub-tabs`, `gtree-pill`), and New for you / Rarities is much bigger than the others. They become one switch.

### Navigation

Three levels, each smaller than the one above:

1. **Groups:** Home, Your birds, Go birding, Play & share. Biggest: icon and label, 44 px tall, with the current group filled in green. On a phone this is the bottom tab bar, as now, with every group's full name: "Play & share", not "Play", so the social side is clear.
2. **Sections in a group:** such as Find birds and Plan a trip. Tabs at body size (17 px) with an icon in the group's colour. The current one is clearly marked in the chosen pack's style: a wash, an outline or a fill. They mustn't be so quiet that they're missed. On a phone they scroll sideways if they don't fit.
3. **Views inside a section:** such as Calendar or Charts. The standard switch.

How the bar behaves:
- **The title goes Home.** Clicking "Life List" opens Home.
- **Nothing hides under the bar.** When a section opens, its heading lands just below the bar (CSS `scroll-margin-top`), with no jump.
- **The bar gets out of the way.** The full buttons scroll away with the page. After that the bar is a slim row that slides away while you scroll and comes back when you stop. (At first it came back on any scroll up, and on a phone it flickered in and out: changed 21 Dec 2026.) This works the same on a phone, where hovering isn't possible.
- **Previous and Next.** On a computer, this becomes one line of small text links at the foot of a section. On a phone it stays a card, where it helps more. The browser's Back button already goes back a section.

### Page width

- Reading sections stay at 980 px, the width now.
- Map sections (Find birds, Plan a trip, and Your trips' route) go up to 1280 px on wide screens.
- Margin stickers appear only where there's at least 140 px of margin each side. That's most 1440 px screens and none at 1080 px wide, so on Ben's screen the map wins over the stickers.

### Movement

- Changes take 150–250 ms and ease out.
- Anything that moves by itself, such as the year story playing, stops for people whose device asks for less motion.

### The sticker switch

"Stickers of: Your lifers / All birds" and Shuffle move from above the tabs to the footer, beside "Bird names in". They're decoration settings, not navigation.

### Logo

A mark to go with the "Life List" wordmark. It must:
- work at 32 px (the browser tab) and 512 px (the phone icon);
- work in one colour;
- fit the field-guide look.

Open question for Ben, who offered to help.

---

## The blocks

### Block 1: Fixes

**Done** (branch `block-1-fixes`). One thing turned out differently: eBird gives recent sightings for a country or smaller, never the whole world at once. So a bird searched for at World shows where it lives instead: its range from GBIF's eBird records shaded on the map, AviList's description, and the countries it's recorded in. Each country is a button for that country's last 30 days.

| Change | Done means |
|---|---|
| Remove the first-visit tour | No tour on a first visit. Its code, styles and the `lifelist.toured` setting are gone. |
| "Life List" title goes Home | Clicking the title in any section opens Home. |
| Section heading not hidden | Opening any section from the bar, a door or the pager leaves its heading fully visible below the bar, at 375 px and 1440 px. |
| Find birds search after "World" | After going to London and then clicking "World", searching for Greater Flamingo searches the whole world. Rule: **a search always covers whatever the place trail shows.** |
| One bird searched gets a card | A single-species result is drawn in the same card as a family group, not on the bare page. |
| Map key | A one-line key under the Find birds map: "Pins are places with sightings; a numbered circle is several nearby places, so zoom in to split it." |
| "Your birds" door lists its sections | The Your birds card on Home lists its sections as links, as Go birding does. |

### Block 2: Design system

| Change | Done means |
|---|---|
| Colour, text, spacing, corners, shadows | **Done.** `styles.css` uses only the named values above. A test fails if a new raw size, shadow or colour is added without a written reason. |
| One card | **Done.** No top or left colour strips remain. Clickable cards are raised; information cards are flat. |
| One of each control | **Done**, link rows too (`.link-row`, on Home's doors). All switches share one class (`.switch`) and one size. Buttons and chips are as in the table. |
| Icons | **Done.** Icon style B: pale discs with two-tone pictures, each game in its own colours (see the game table). Lucide shapes for groups and sections, the games' own pictures for the games. No pale squares and no emoji. |
| Navigation | **Done.** Three levels, each smaller than the one above. The bar hides on scroll down and returns on scroll up. Previous/Next is a text line on a computer. |
| Home's doors | **Done** (the four headline numbers come in block 6). On a computer, Your birds runs the full width, with its latest lifer, up to four headline numbers (block 6) and its sections in one row of link rows. Go birding and Play & share sit side by side below it. On a phone all three stack, and Your birds is kept short so Go birding starts on the first screen: the latest lifer and two numbers (species, families) on one line, and its sections as a 2 × 2 grid. Every door uses the same link rows: same shape, same icons. |
| Sticker switch | **Done.** Moved to the footer, beside "Bird names in" (`.colophon-settings`). |

### Block 3: Find birds

| Change | Done means |
|---|---|
| Wider on a computer | **Done.** Up to 1280 px. At 1440 px wide: the map on the left, the list on the right, and the map at least 700 px wide. Phone layout unchanged. |
| Search stays visible | **Done.** The search box and New for you / Rarities stick under the bar while the list scrolls. **No box scrolling inside the page:** that's awkward on a phone. |
| Group by family or place | **Done.** A switch above the list: **Family** (as now) or **Place** (each place, with the birds last seen there, busiest place first). |
| Borough names | **Done.** Hovering a London borough shows its own name. This means keeping the borough names in the outline files, as only "London" is kept today. |
| Filter by subdivision | **Done** (London's boroughs; the chip also says how many birds). Where eBird has no list of its own for a smaller area (London's boroughs, for example), **clicking** it filters the list to sightings whose pins are inside it. A chip says "Showing: Camden ×". Clicking another area switches to it. Clicking it again, the ×, Escape or a new search clears it. **Hovering only highlights the area, and the list doesn't change.** A list changing as the mouse passes over it is jumpy, and phones can't hover. |
| London outlines | **Done.** The boroughs are kept unsimplified, so they share their corners; a unit test samples London every 60 m and finds no gaps or overlaps (simplified one at a time, there were over 100 of each). Check them after the 15 Dec finer outlines: neighbouring boroughs meet with no gaps or overlaps at zoom 12. |

### Block 4: Year story

| Change | Done means |
|---|---|
| Bars fill over time | **Done.** Each card plays for 6 seconds, its bar filling as it goes, then moves on. Touching and holding pauses it. Tapping the left or right side goes back or on. With less motion asked for, it doesn't play by itself. A pause button beside × does the same as holding, for keyboards (and plays it, for less motion). The bar's own animation is the clock: when it's full, the story moves on. |
| Smoother changes | **Done.** Cards slide or fade between each other in about 200 ms. Each comes in from the side it's going (from the right going on); with less motion, a fade. |
| Sharing | **Done.** On a phone: **Share**, as now, which opens the phone's own share menu (Instagram, WhatsApp and so on are in it). On a computer: **Save image** and **Copy image**. Changed from Copy link: the story is made from the list on your own device, so a link couldn't show your year to anyone else. Copy image pastes straight into an email or a chat. **Changed on 19 December 2026:** on a computer, Save image and Copy image side by side looked weaker than one Share button. Now every device has just **Share**. On a phone it opens the phone's menu, as before. Anywhere else it opens a small menu: WhatsApp, Facebook, X and Bluesky (each posts a few words about your year and a link to Life List, because these sites don't let a website hand them a picture), then Save image and Copy image to add the picture yourself, and the computer's own share menu where it has one (Messages, Mail and AirDrop on a Mac). |

### Block 5: Plan a trip

| Change | Done means |
|---|---|
| Set your location by hand | **Done.** "Start from" offers **Use my location**, or a box that takes a place name, a UK postcode or coordinates. You can also tap the map to set the start. The map is behind "Pick on a map" (so it isn't in the way), and opens on the country of your latest day out: your file's positions aren't kept, so it can't open nearer. |
| Public transport | **Done.** A "By public transport" option that opens Google Maps directions by public transport. Within 15 km; planned at about 20 km/h with 10 minutes' waiting for each bus or train, and Lyrebird tells the AI the same (Lyrebird 2026-12-19a). |

How each kind of start is found:
- **Place names:** Photon, a free place search built on OpenStreetMap that allows search-as-you-type. Nominatim, the better-known OpenStreetMap search, forbids search-as-you-type in its usage policy.
- **UK postcodes:** postcodes.io, which is free and open.
- **Coordinates:** read in the browser, with nothing sent.

The Privacy text will say what's typed is sent to Photon or postcodes.io. Building our own public transport route planner, through Transitous for example, is left for later, if Google Maps' links aren't enough.

### Block 6: Home numbers (not doing)

**Done, on a computer only.** On a computer, the Your birds card had a wide empty space between the count and the latest lifer's sticker. Four figures now fill it, each a way to its section: share of the world's birds (with the species count), share of the bird families (with orders), threatened birds (to Conservation), and lifers this year (to Latest lifers). On a phone there's no room, so Home stays as it is there. All four come from figures the dashboard already worked out, so nothing new is fetched. Range-restricted birds and the friends ranking were left out (see the data catch below, and friends needs everyone's lists).

**First decided on 19 December 2026 not to do this block, for phones.** A mockup with the sample list's real figures (44% of the families, 9 range-restricted and 15 threatened birds) showed four more tiles crowding the Your birds card. The big count, the latest lifer's sticker and the links to each section already do the job, so Home stays as it is. The mockup also showed a catch in the data: AVONET's range sizes seem to be breeding ranges, so a seabird like the Australasian Gannet came out as range-restricted.

What had been planned: at most four numbers, shown in the full-width Your birds card, so Home stays uncluttered:

| Number | How it's worked out |
|---|---|
| Families seen | Families on your list out of all bird families in AviList, as a share. Also orders and genera, one tap away. |
| Range-restricted birds | Species on your list whose whole range is under 50,000 km², which is BirdLife's definition of range-restricted. From the AVONET range sizes the app already has. |
| Threatened birds | Species on your list rated Vulnerable or worse by the IUCN. Already worked out in Conservation status. |
| Among friends | Your place among friends this year. Only if you've added friends. |

**Not doing:** a rarity score from eBird's "how often is it reported" figures. These aren't in eBird's free API, and its Status & Trends data needs an access request and has licence limits. Range size and IUCN status are open data, and simple to explain.

### Block 7: Fact files

| Change | Done means |
|---|---|
| How to recognise it | **Done.** A "How to recognise it" section from the Description or Identification part of the bird's Wikipedia article, shortened, credited (CC BY-SA) and linked. If the article has no such part, the section isn't shown. |
| Clickable citations | Open question: Ben to say which citations he means. |

Whether to shorten the Wikipedia text with AI is decided during the build. If AI is used, it's labelled as an AI summary, its source is linked, and it may only use that text.

**Decided: no AI.** Code shortens it (`wikiRecognise_`): it takes the section's first sentences, up to about 90 words, in Wikipedia's own words, and leaves out sentences full of figures (sizes and weights), which the fact file already shows. Tried on a spread of birds, the first sentences of a Description are nearly always how the bird looks, so AI wasn't needed, and leaving Wikipedia's words as they are means nothing can be made up. The section sits under "About the bird", credited "Shortened from Wikipedia" and linked to that part of the article. The section's text is fetched only once Wikipedia's summary has found the article and checked it's this bird.

---

## Not doing, and why

| Suggestion | Why not |
|---|---|
| Pulsing cards in place of the tour | Movement that never stops is distracting, and the cards already explain themselves. |
| Changing the list as you hover over the map | Jumpy, and phones can't hover. Click to filter instead (block 3). |
| Only the list scrolls, in its own box | A box scrolling inside a page is awkward on a phone. The search sticks instead (block 3). |
| Identification tips from forums | Forum posts can be wrong, and Merlin's text is copyrighted. Wikipedia can be reused with credit (block 7). |
| Instagram and TikTok buttons | Neither lets a website post anything. The phone's Share menu includes them, with the picture. (On a computer, the Share menu now has WhatsApp, Facebook, X and Bluesky, which do take a link: block 4.) |
| Our own public transport routes (Citymapper) | Citymapper has no free API. A Google Maps link does the job (block 5). |
| Plus codes | Few people use them. Place names, postcodes and coordinates cover nearly everyone. |
| A design-system extractor website | We know the app's styles already. The system above is written from them. |

## Open questions for Ben

1. Which citations in the fact file should be clickable? A screenshot would help.
2. The logo: would you like to sketch some ideas?
3. Is there anything in "Not doing" you'd argue for?
4. How to recognise it needs a source we're allowed to use (Birds of the World needs a subscription). Any ideas?
5. Your birds has seven sections, and their tabs only just fit a computer screen. Should two merge, such as Conservation into The count?
6. On a phone, the Leaderboard's game switch can't fit all five games. Should it scroll sideways?

## How it will be tested

- Unit tests (`npm test`) for anything worked out: the Find birds search scope, filtering by borough, the Home numbers, reading coordinates and postcodes.
- Screen checks (`npm run check:screens`) for each "Done means" that can be seen. For example: the section heading is below the bar, there's one switch size, there are no colour strips, and Find birds' map is 700 px wide at 1440 px.
- A look at 375 px and 1440 px wide before each block is committed. A real phone for blocks 2, 3 and 4.

## Mock-ups

The chosen look, pack B:

![Pack B, Specimen labels](redesign/pack-b.png)

On a phone:

![Pack B on a phone](redesign/pack-b-phone.png)

Every section, on a computer and a phone (`redesign/design-sheet.html`):

![The kit](redesign/sheet/kit.png)
![Home](redesign/sheet/home.png)
![Your birds](redesign/sheet/birds.png)
![Go birding](redesign/sheet/going.png)
![Play & share](redesign/sheet/play.png)
![Your data](redesign/sheet/data.png)
![Games, being played](redesign/sheet/games.png)
![Fact files](redesign/sheet/facts.png)

The icons: style B, pale discs with two-tone pictures (`redesign/icon-drafts.html`). It replaces the solid discs with white icons in the pictures above, which were drawn before this choice.

![Icon style B](redesign/icons/b.png)

The other icon drafts, for comparison: [the app before](redesign/icons/now.png), [pack B as first drafted](redesign/icons/packb.png), [A. Coloured discs](redesign/icons/a.png), [C. Group frame](redesign/icons/c.png), [D. Stickers](redesign/icons/d.png).

The other packs, for comparison: [A. Washes](redesign/pack-a.png), [C. Bold bands](redesign/pack-c.png), [D. Field sketch](redesign/pack-d.png).

Layouts for Find birds, navigation and the phone. These came before the colour packs, so their colours are too plain: pack B's colours apply.

![Layouts of the navigation bar, Home, Find birds and the phone](redesign/mockups.png)
