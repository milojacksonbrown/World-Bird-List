# The AI features, and how they're kept honest

Back to the [short README](../README.md). How the models were measured is in [testing](testing.md).

Both features follow one rule: **the AI proposes, ordinary code verifies.** The AI never edits data and never answers from its own memory. It makes a choice from a fixed set of options, and code checks that choice before anything happens.

### 1. Name Fixes assistant

1. **String matching first, no AI.** The unmatched name is compared with all 11,000 AviList names, ignoring case, accents, hyphens and spelling variants (Grey/Gray). Near-identical matches are settled here, for free.
2. **AviList's own answer, no AI.** Many names eBird treats as a species but AviList doesn't are listed in AviList as a *subspecies*. eBird's Hooded Crow (*Corvus cornix*) is AviList's *Corvus corone **cornix***, part of Carrion Crow. If exactly one species in the genus has a subspecies of that name, that's the answer, with High confidence and the reason shown. This solved every unmatched name in my own eBird data, instantly.
3. **A shortlist** (only if there's still no answer). The 10 most similar names, plus 5 species from the same genus.
4. **The AI picks from the shortlist, or says "none".** It sees only bird names. Any answer that isn't a shortlist number is rejected.
5. **Confidence comes from agreement, not from the AI.** It's *High* when string matching and the AI agree, *Medium* when only one method finds a match, and *Low* when they disagree. AI models are poor judges of their own certainty, so I don't ask the AI how sure it is.
6. **Nothing changes until I accept.** I can also pick any other candidate, or search AviList myself.

Example: for *Hooded Crow (Corvus cornix)*, string matching guesses Common Raven (same genus, similar letters). Before step 2 existed, Gemini picked Carrion Crow, which is right, but because the two methods disagreed the suggestion was only **Low** confidence. A smaller backup model got it wrong. Step 2 now finds the answer in AviList's own subspecies list: instant, free and certain.

**Lesson: the best AI feature can be less AI.** The AI is now only used for the rare names that the data can't settle.

### 2. Ask your list

The AI doesn't answer the question. It **translates it into a small, structured query**, and the browser runs that on the visitor's data.

```
"Which families have I seen less than 10% of?"
      ↓  the AI model (sees the question only)
{ "table": "families", "filters": [{ "field": "pctSeen", "op": "lt", "value": "10" }],
  "sortField": "pctSeen", "sortDir": "asc" }
      ↓  checked against a list of allowed tables, fields, comparisons and value types
      ↓  run in the browser on the visitor's own data
A table of families, plus: "Understood as: Families where % seen is under 10%, lowest first"
```

- **Your data never leaves your computer.** Only the question is sent; no sightings, places or dates.
- **The query is checked twice**, in Lyrebird (below) and again in the browser, so a faulty or tampered reply can't run anything else.
- **"Understood as…"** shows how the question was read, so a misreading is visible instead of hidden behind a confident-looking answer.
- **One source of truth.** The allowed tables live in one place (`ASK_TABLES_`). The prompt, the checker and the plain-English description are all generated from it, so they can't drift apart.
- **It says when it can't answer.** A question it can't handle ("What did I see at Hyde Park last weekend?") gets a reason instead of a guess.
- **Follow-ups.** After an answer, the next question can build on it ("and which of those were in Spain?"). Lyrebird sends the AI the question before and the checked query it became, and asks for a complete new query; that query is checked like any other, and Lyrebird checks the earlier one again too, so a tampered "previous" can't smuggle anything in. The answer says what it followed on from.

### 3. Plan my trip

The same pattern, with more for the code to check: **the AI suggests, ordinary code decides.**

```
your position (rounded to ~1 km) → eBird, through Lyrebird: recent sightings near you
      ↓  in the browser: just the birds new for you, gathered into places (planCandidates_)
places: names, km from the start and between each other, their new birds (never your position)
      ↓  the AI model: which stops, in what order, how long at each, and a one-line reason for each
      ↓  checkPlan_: real places only, each once; a reason naming a bird not reported there is dropped;
         journey times worked out here (on foot or by car, with the way back), last stops dropped to fit your time
the plan, labelled "Suggested by the AI, checked by this page"
```

- **The numbers are the code's.** Distances, times and how many lifers come from the browser, never from the AI's words; an AI summary with numbers in it isn't shown.
- **If the AI's plan fails the checks, or the AI is unavailable,** a plan worked out by code alone (greedyPlan_: the most new birds for the time, again and again, while it fits) is shown, and labelled as such. The feature never depends on the AI being right.
- **Tested both ways:** the screen checks run it with a good AI plan and with one naming a made-up place, and the unit tests feed checkPlan_ made-up places, repeats, wrong birds and plans too long for the time.


### Lyrebird: keeping the API key secret

A public website can't contain an API key, because anyone could copy it. So the site talks to **Lyrebird**, a small Google Apps Script web app I run. Lyrebird holds the API keys, accepts only four kinds of request (name fixes, questions, Explore's sightings and trip write-ups) with strict size limits, checks the AI's answers, and has a **daily cap** of 200 AI calls shared by everyone. It stores nothing except that day's count, plus the lists people choose to share with friends (only on the Cloudflare copy; see [Friends](friends.md)). (It's named after the bird that passes on sounds it has heard.)

**Two homes: Cloudflare first, Google as the backup.** Timing showed most of Lyrebird's wait wasn't the AI but Google Apps Script itself: 1.5 to 13 seconds just to reply, even for a remembered answer. So Lyrebird now also runs as a [Cloudflare Worker](../worker/README.md), on Cloudflare's network near whoever is using the site, and the site asks it first. Only the plumbing moved: every rule (request checks, prompts, answer checks, replies, caps, model fallback) is the same code, bundled unchanged from the Apps Script files, so both answer identically. Keys are Cloudflare secrets; the daily counts and remembered answers live in D1, Cloudflare's small SQL database, where one statement checks and counts so two requests can't both take the last call. If the Worker can't be reached or can't reach the AI, the site quietly asks the Apps Script Lyrebird instead.

| Measured live | Apps Script | Cloudflare Worker |
| --- | --- | --- |
| Status page | 1.5–2 s | 0.26 s |
| A remembered question (no AI) | 2–13 s | 0.2–0.25 s |
| A new question (Groq answering) | about 4 s | about 1.9 s |
| Explore, a new place | a few seconds | about 1 s; 0.36 s remembered |

**Two AI companies, one fallback.** Lyrebird asks OpenAI's open GPT-OSS 120B model, run free by [Groq](https://groq.com), first. If Groq is out of quota or down, it asks Google's Gemini 3 Flash instead. Each company has its own key, quota and servers, so one failing doesn't take the AI down. The order is a single setting in Lyrebird (`AI_MODELS`), every model's answers go through exactly the same checks, and the site says when a backup answered.

If both models are unavailable or the cap is reached, **the rest of the site keeps working**: string matching still suggests fixes, and only the AI parts pause.
