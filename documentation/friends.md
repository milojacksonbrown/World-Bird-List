# Friends

Back to the [short README](../README.md).

Compare your life list with your friends': a leaderboard, what's new on their lists, the birds on their latest trips you haven't seen, and a side-by-side comparison.

## How it works

1. **Share your list.** Load your eBird file, open Friends, choose a display name and your code's bird, and press **Create my code**. The bird comes from a wall of stickers of your own birds, one per name (European Robin gives ROBIN, Common Kingfisher KINGFISHER), or **Surprise me** picks one of them, or search for a favourite by name (any living bird, your own first); if your list has fewer than 80 to choose from, well-known birds (faded) fill the wall. You get a code like `GODWIT-07C8-ZYFB` and a link to send (Copy link, or Send… on a phone). Don't like what Surprise me gave you? **Change my code** opens the same wall: your list (with its edit key and what's new) moves to a new code, and the old one stops working, so friends who had it need the new one.
2. **Add a friend.** Type their code, or just open the link they sent. A link opened before any list is loaded says who invited you, and they're added as soon as you load your file (or the sample).
3. **Compare.** You, them and the birds you've both seen; the birds they've seen that you haven't, and yours they haven't, as sticker walls (like the share card) that can be filtered by the country each was first seen in and by rarity (IUCN Red List status); and the families where your lists differ most, each with an example bird.

Your friends are remembered in your browser, so next time it's one click on their name. With friends added, the section also shows:

- **A leaderboard:** you and your friends by species, with families, countries and when each list was last updated. All your friends' lists come in one request.
- **What's new:** when a friend updates their list, Lyrebird works out which species weren't on the version before. Their name gets a gold dot and a "+2 new" badge until you look, and their comparison opens with "New on their list", marking the ones that would be new for you too.
- **Their latest trips:** if a friend shares their latest trip, you see where and when it was, and the birds on it you haven't seen: possible lifers if you go there too. Your latest trip is the one the Trip generator opens on; a tick box (on by default, and changeable any time) decides whether it's shared.

## Why a code, and not accounts

eBird doesn't let other websites read anyone's list, so the only way to see a friend's list is for them to share it. A code is the lightest way to do that: no sign-up, no password, no email address. Each person shares their own list, so nobody can share someone else's.

## What's shared, and what isn't

- **Shared:** the display name you choose, and for each species you've seen, its name, the date you first saw it and the country. That's all a comparison needs. If you tick it, also your latest trip: its dates, the countries it was in, and its species in the order seen.
- **Never shared:** your eBird file itself, places (not even on the trip), times, counts, comments, checklists, or anything else in it. The summary is made in your browser and only it is sent.
- **Who can see it:** only someone with your code. The bird part may be chosen, but the eight letters and numbers after it are always random: about a trillion possibilities for each bird, so codes can't be guessed. Lyrebird only accepts a bird word that ends a real bird's English name (842 of them, written into Lyrebird from AviList by `tools/build-share-words.js`), so nobody's code can start with a made-up word.
- **Stopping:** **Stop sharing** deletes your list from Lyrebird straight away. A list that isn't updated for a year is deleted automatically.

## Where it's kept

Shared lists are kept by [Lyrebird](ai.md)'s Cloudflare copy, in its small D1 database: one row per code, with the summary, when it was updated, and, from the update before, just its list of species and when it was (enough to say what's new). Making a code also gives your browser a secret **edit key**; only a fingerprint of it (a SHA-256 hash) is stored, so the key itself never sits on the server. Updating or deleting a list needs that key, so only the browser that shared a list can change it.

Limits: a request is at most 600 KB, a list at most 12,000 species, a shared trip at most 2,000, up to 50 lists are read in one request, and 300 lists can be created or updated per day across everyone. Reading a friend's list isn't capped. The Apps Script copy of Lyrebird doesn't keep lists; if the Cloudflare copy is unreachable, sharing politely says to try later.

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
