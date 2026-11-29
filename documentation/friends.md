# Friends

Back to the [short README](../README.md).

Compare your life list with your friends': a leaderboard, what's new on their lists, the birds on their latest trips you haven't seen, and a side-by-side comparison.

## How it works

1. **Share your list.** Load your eBird file, open Friends, choose a display name and your code's bird, and press **Create my code**. The bird comes from a wall of stickers of your own birds, one per name (European Robin gives ROBIN, Common Kingfisher KINGFISHER), or **Surprise me** picks one of them, or search for a favourite by name (any living bird, your own first); if your list has fewer than 80 to choose from, well-known birds (faded) fill the wall. Pick a colour too. Your code's bird becomes your picture, in a ring of your colour, wherever friends see you (the leaderboard, their friends list, comparisons, trips and milestones); the colour can be changed later on your card, and the bird with **Change my code**. (Someone who shared before choosing either gets a bird from their code's word and a colour worked out from their code, so it never changes.) You get a code like `GODWIT-07C8-ZYFB` and a link to send (Copy link, or Send… on a phone). Don't like what Surprise me gave you? **Change my code** opens the same wall: your list (with its edit key and what's new) moves to a new code, and the old one stops working, so friends who had it need the new one.
2. **Add a friend.** Type their code, or just open the link they sent. A link opened before any list is loaded says who invited you, and they're added as soon as you load your file (or the sample).
3. **Compare.** You, them and the birds you've both seen; the birds they've seen that you haven't, and yours they haven't, as sticker walls (like the share card) that can be filtered by the country each was first seen in and by rarity (IUCN Red List status); and the families where your lists differ most, each with an example bird only one of you has seen (from whoever is ahead in that family), saying whose.

Your friends are remembered in your browser, so next time it's one click on their name. Once you have a friend, the rest of Friends is **four boxes**, one open at a time, each with a badge when there's something new: **The count** (leaderboards and milestones), **Compare** (you and one friend), **Explore together** (trips, birds near you, plans, most wanted) and **Challenges** (quizzes). **Adding works both ways:** when you add someone's code, Lyrebird notes it (only the owner of a code, with its edit key, can say they've added someone), and the next time they open the page you're added to their friends too, with a note saying so. Each note is read once; it follows a changed code and goes when a list is deleted.

**Quizzes with friends:** once you share a list, each quiz you finish in Test yourself is shared with your friends: its birds in order, the names offered for each, the recording of each (by ear) and your score. Friends see your recent quizzes in Friends (with everyone's scores on each) and the ones they haven't tried at the top of Test yourself, and **Try it** gives them exactly the same quiz. After a quiz you can **challenge** particular friends to it: theirs shows "challenged you" until they've tried it. Finishing a friend's quiz shows how everyone did on it. The leaderboard ranks by **Best quiz** too. Lyrebird keeps each person's latest 20.

**The same code and friends on every device:** your friends list and settings (display name, colour, picture, tick boxes) are kept with your code on Lyrebird, readable only with your edit key; friends who have your code never see them. **Updating by itself:** tick "Update my shared list by itself whenever I load a newer eBird file here" (on by default for new codes) and loading a file with more species, or a newer lifer, than your shared list updates it straight away; an older file never replaces a newer one. Whenever Friends opens, each device catches up: whichever changed more recently, this device or what's kept, wins, so adding or removing a friend on your phone shows on your computer too. If you change your code on one device, the others are pointed to the new one; if you stop sharing on one, the others stop too.

To start on another device, press **Use on another device** on your card: **Copy the device link** (open it on your other device: the code and key travel after the `#`, the part of a link browsers never send to a server, and are taken out of the address at once) or **Copy the device key** (paste it in Friends on the other device; on an iPhone, copy it in Safari and press Paste in the app). The link and key work like a password, so the page says to keep them to yourself. Your eBird file still stays on each device: load it there to see your own numbers.

**Links on phones:** on Android, a friend's link opens in the installed app (the manifest asks for links in the app's scope to open there). An iPhone always opens links in Safari, never in a home-screen app, and the app keeps its own storage, so on an iPhone the invite offers **Copy the code**, and the app's **Paste** button adds it. With friends added, the section also shows:

- **A leaderboard:** you and your friends, ranked by species, lifers this year or this month (from first dates, so nothing more is shared), the rarest lifer this year or month (by IUCN status, then the fewest world regions it lives in), families or countries, or by bests: the most species in a day, on one trip, at one place (every checklist at the same location) and on one checklist, and the bird each of you has logged most. All your friends' lists come in one request.
- **Your friends' milestones:** their latest lifer, family and country milestones together (their 300th lifer, a new country), worked out from what they already share. Filter them as you filter your own (lifers, families, countries), or to one friend.
- **Plan a trip together:** pick a friend, then any place in Explore (or Around me), and its birds are marked new for you both, just for you, or just for them, with the ones new for you both first.
- **Most wanted:** your bogey bird and up to five more you'd love to see, chosen by search. Friends see them, and theirs are marked where you've seen the bird (worth telling them where) or want it too.
- **Their birds near you:** the birds your friends have seen and you haven't that eBird has had reported within 10, 25 or 50 km of you in the last 30 days, nearest first, with where, how far, when, who has seen it, and a map link. Your location goes only to eBird (through Lyrebird), rounded to about a kilometre, and isn't kept.
- **Birding together:** tick "Find the days my friends and I birded together" and, with a friend who has ticked it too, Compare shows the days you were out at the same place: how many, the species on those days (from your own lists), your first and latest day out together, and the lifers you got on them. Each outing is a day and a square of the map about 2 km across; what's shared is a scrambled fingerprint of each one (a SHA-256 hash, cut to 10 characters), never the day or place itself. Your page checks a friend's fingerprints against your own outings' squares and the 8 around each, so two lists from either side of a square's edge still match. Off by default, for an honest reason: a determined friend who guessed a day and a place could test the guess against your fingerprints, so it's for friends you'd tell where you go birding anyway.
- **What's new:** when a friend updates their list, Lyrebird works out which species weren't on the version before. Their name gets a gold dot and a "+2 new" badge until you look, and their comparison opens with "New on their list", marking the ones that would be new for you too.
- **Their latest trips:** the Explore together tile says "1 new trip" when a friend shares a trip with birds you haven't seen; opening it puts that trip first, open and marked **New trip**, and from then on it's seen (on every device). If a friend shares their latest trip, you see where and when it was, and the birds on it you haven't seen: possible lifers if you go there too. **See the whole trip** shows every bird on it, in the order seen, the new ones in gold. Your latest trip is the one the Trip generator opens on; a tick box (on by default, and changeable any time) decides whether it's shared.

## Why a code, and not accounts

eBird doesn't let other websites read anyone's list, so the only way to see a friend's list is for them to share it. A code is the lightest way to do that: no sign-up, no password, no email address. Each person shares their own list, so nobody can share someone else's.

## What's shared, and what isn't

- **Shared:** the display name you choose, and for each species you've seen, its name, the date you first saw it and the country. That's all a comparison needs. If you tick it, also your latest trip: its dates, the countries it was in, and its species in the order seen. And your bests: counts, dates and areas (county and country). Your best place's and best checklist's location names are shared only if you tick "Name my best place and best checklist", since a personal location is often a home or garden. If you tick "Find the days my friends and I birded together", also a scrambled fingerprint of each outing (up to your latest 5,000).
- **Never shared:** your eBird file itself, places (not even on the trip), times, counts, comments, checklists, or anything else in it. The summary is made in your browser and only it is sent.
- **Who can see it:** only someone with your code. The bird part may be chosen, but the eight letters and numbers after it are always random: about a trillion possibilities for each bird, so codes can't be guessed. Lyrebird only accepts a bird word that ends a real bird's English name (842 of them, written into Lyrebird from AviList by `tools/build-share-words.js`), so nobody's code can start with a made-up word.
- **Stopping:** **Stop sharing** deletes your list from Lyrebird straight away. A list that isn't updated for a year is deleted automatically.

## Where it's kept

Shared lists are kept by [Lyrebird](ai.md)'s Cloudflare copy, in its small D1 database: one row per code, with the summary, when it was updated, and, from the update before, just its list of species and when it was (enough to say what's new). Making a code also gives your browser a secret **edit key**; only a fingerprint of it (a SHA-256 hash) is stored, so the key itself never sits on the server. Updating or deleting a list needs that key, so only the browser that shared a list can change it.

Limits: a request is at most 600 KB, a list at most 12,000 species, a shared trip at most 2,000, outing fingerprints at most 5,000, up to 50 lists are read in one request, and 300 lists can be created or updated per day across everyone. Reading a friend's list isn't capped. The Apps Script copy of Lyrebird doesn't keep lists; if the Cloudflare copy is unreachable, sharing politely says to try later.

## Limits worth knowing

- **A friend's list is as fresh as their last upload.** eBird doesn't tell anyone when a list changes, so a friend's list updates only when they load a newer eBird file and press **Update with this file** (the page reminds you when your file has more species than your shared list). The comparison says how old their list is.
- **Names are compared on AviList.** Both lists are matched to AviList the same way, so a split or lump counts the same for both of you. A species that doesn't match AviList is left out of the comparison (and the page says how many).
- **The sample data can't be shared**, only compared against.

## The friends feed it replaced

An earlier version (on the `friends-feed` branch, never merged) watched whole eBird regions every 15 minutes from a Google Apps Script, kept checklists by the names on a friends list, and flagged possible lifers. It needed no effort from friends, but it had real limits:

- eBird's "latest checklists" gives only the newest 200 per region, which in a busy country can be under an hour, so checklists were missed.
- It had to be told which regions to watch, so a friend's trip anywhere else was invisible.
- It matched people by display name, which isn't unique, and read other people's lists without them choosing to share.
- It used an eBird API key and a Google Sheet, and polled all day whether or not anyone looked.

Codes turn that round: each friend chooses to share, their whole list (and latest trip) is there wherever they went, and nothing runs until someone opens the page. The one thing given up is automatic updates: a friend's list is as fresh as their last upload.
