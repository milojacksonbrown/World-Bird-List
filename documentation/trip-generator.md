# Trip generator

Back to the [short README](../README.md).

eBird keeps every stop on its own checklist, so a big day ends up in pieces. The trip generator puts a day, a trip or a whole year back together as a picture.

## Choosing what to show

- **It opens on your latest outing:** your latest trip, or your latest day out if you've birded since (`latestOuting_`, the same one the "Latest trip" card shows). **Reset** empties it.
- **A dropdown** offers your latest day, your biggest days, your trips (days in a row in one country) and your years ("2026 in birds"), or you can pick any dates. **Reset** clears it.
- **The title is just the place:** "Greater Bendigo to Melbourne", "A day out in Greater Geelong", "A trip in Thailand", or "A trip in Suffolk" when every list was in one county. A year is "2026 in birds". English needs "the" for some countries ("a trip in the United Kingdom"), so the site keeps a short list of them.
- **Under the title:** the states or provinces and the country, or for an outing across several countries, just the countries.

## The four numbers

Species, lifers, stops and the distance travelled.

- **Stops.** Lists one after another at the same place (within 200 m and an hour) count as one stop. Merlin saves each bird as its own little checklist, so a morning in the garden could otherwise be fifteen "stops" piled on one spot.
- **Distance travelled** is the straight lines between stops *plus* eBird's distance travelled on the checklists themselves, with how much of that was by car (lists faster than 6 km/h). The two parts are always added, never one or the other, so a single logged walk can't hide a 5,000 km trip.

## The route and the birds

- **A map of the stops**, numbered in the order you went, on a topographic map or satellite pictures (a switch beside it). eBird's export has no GPS tracks, so it shows the order, not the road. Click a stop and its birds stand out.
- **Every bird as its sticker**, lifers ringed in gold. A switch shows every bird or just the lifers.
- **Stickers in circles are fitted, not just centred.** The pictures aren't square (from 1.85 times wider than tall to 0.6), and the bird fills most of each one, so a circle would cut off wings and tails. Each is measured once as it loads: nudged towards the middle by the bird's weight (so a long tail doesn't push the body aside), then shrunk until its furthest point is inside the circle.

## Write it up (AI)

*Write it up* asks Lyrebird for two or three sentences, made from a short summary only (dates, places, totals, lifer names) and checked: every number and every name in it must be in that summary, or it isn't shown. One early try called Crusoe Reservoir "Crusade Reservoir", which is why capitalised names are checked as well as numbers. Everything else is worked out in your browser.

## Share trip

*Share trip* (at the top of the trip, and again in a bigger button at the end) opens a preview, its editor in three tabs (Layout · Words · Birds), where you can change the title, add a write-up (the AI's, your own words, or the AI's changed), leave any bird off, and put the birds in order: by family, in the order seen (stop by stop: eBird records which stop a bird was on but not when on the checklist, so birds from one stop keep taxonomic order; with Group by family on, the families come in the order you met them), lifers first, A–Z, or dragged into your own order (with SortableJS). The numbers stay the trip's real totals.

- **Two formats:** **Phone** (1,080 × 1,350, for social media) or **Poster** (A4, A3 or A2, drawn at print size with the full-size stickers, as PNG or PDF via jsPDF).
- **Four poster styles:** Field guide (the site's own look), Modern (white, a fine black line, all sans-serif with a bold capitals title), Vintage plate (parchment, sepia, Cormorant Garamond and corner ornaments) and Forest (deep forest green, cream text, gold numbers).
- **Options**, each a tick box with sensible defaults per format:
  - a field-guide plate (families flowing like words, around an inset route map);
  - bird names (every bird, none, or where they fit);
  - circles round the stickers (gold-ringed for lifers; with circles off, the birds stand on the paper on their own and lifers get a small gold star);
  - a highlights band, the write-up, print-strength colours, and a "Birded by" line (the name stays in your browser);
  - the map behind the birds (a pale silhouette of the trip's area, with a faint pin at each stop), as an inset with the numbered route, or not at all.
- Numbers too wide for their box (a year's "56,561 km") are drawn smaller rather than spilling out.
