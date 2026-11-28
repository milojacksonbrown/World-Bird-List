# Friends

Back to the [short README](../README.md).

Compare your life list with a friend's: who has seen what, and which of their birds would be new for you.

## How it works

1. **Share your list.** Load your eBird file, open Friends, choose a display name and press **Create my code**. You get a code like `SWIFT-K7Q4-M2XD` and a link to send (Copy link, or Send… on a phone).
2. **Add a friend.** Type their code, or just open the link they sent. A link opened before any list is loaded says who invited you, and they're added as soon as you load your file (or the sample).
3. **Compare.** You, them and the birds you've both seen; the birds they've seen that you haven't (with when and where they first saw each); the families where your lists differ most; and, folded away, the birds you've seen that they haven't.

Your friends are remembered in your browser, so next time it's one click on their name.

## Why a code, and not accounts

eBird doesn't let other websites read anyone's list, so the only way to see a friend's list is for them to share it. A code is the lightest way to do that: no sign-up, no password, no email address. Each person shares their own list, so nobody can share someone else's.

## What's shared, and what isn't

- **Shared:** the display name you choose, and for each species you've seen, its name, the date you first saw it and the country. That's all a comparison needs.
- **Never shared:** your eBird file itself, places, counts, comments, checklists, or anything else in it. The summary is made in your browser and only it is sent.
- **Who can see it:** only someone with your code. Codes are a bird's name and eight random letters and numbers (about 35 trillion possibilities), so they can't be guessed.
- **Stopping:** **Stop sharing** deletes your list from Lyrebird straight away. A list that isn't updated for a year is deleted automatically.

## Where it's kept

Shared lists are kept by [Lyrebird](ai.md)'s Cloudflare copy, in its small D1 database: one row per code, with the summary, when it was updated, and the previous version (kept for a "what's new" feature later). Making a code also gives your browser a secret **edit key**; only a fingerprint of it (a SHA-256 hash) is stored, so the key itself never sits on the server. Updating or deleting a list needs that key, so only the browser that shared a list can change it.

Limits: a request is at most 600 KB, a list at most 12,000 species, and 300 lists can be created or updated per day across everyone. Reading a friend's list isn't capped. The Apps Script copy of Lyrebird doesn't keep lists; if the Cloudflare copy is unreachable, sharing politely says to try later.

## Limits worth knowing

- **A friend's list is as fresh as their last upload.** eBird doesn't tell anyone when a list changes, so a friend's list updates only when they load a newer eBird file and press **Update with this file** (the page reminds you when your file has more species than your shared list). The comparison says how old their list is.
- **Names are compared on AviList.** Both lists are matched to AviList the same way, so a split or lump counts the same for both of you. A species that doesn't match AviList is left out of the comparison (and the page says how many).
- **The sample data can't be shared**, only compared against.

## Next

The plan from here: a friends leaderboard, "what's new" since a friend's last update (using the kept previous version), possible lifers from a friend's latest trip, and retiring the older region-watching friends feed.
