// Three more games in Test yourself: Field notes, Pecking Order, and GISS. Pure functions: plain values in
// and out, tested in Tests/birdgames.test.js. The page (docs/js/app/66-games.js) draws them.
//
// - Field notes: one mystery bird a day, the same for everyone. Clues come one at a time, from the vaguest (where it
//   lives) to the most telling (the letters of its name), all written from the trait data (AVONET and BIRDBASE).
// - Pecking Order: two birds and one question (which is heavier, has the longer beak, lays more eggs…). Right
//   answers build a streak, and the pairs get closer as it grows.
// - GISS: a bird's sticker as a black shape, coming into focus step by step. Name it from four.

const NOTES_FIRST = '2026-12-01';                       // the first day's Field notes

// The birds most people know: the widest-ranging first (AviList's regions, plus eBird's visiting records)
function gamesKnown_(checklist, n, keep) {
  const reach = sp => sp.regions.length + (sp.visits || []).length;
  return checklist.species.filter(sp => !sp.extinct && (!keep || keep(sp))).sort((a, b) => reach(b) - reach(a) || a.i - b.i).slice(0, n).map(sp => sp.i);
}

/** A random number function from a word: the same word always gives the same numbers (so everyone gets the same bird). */
function gamesSeed_(text) {
  let h = 2166136261;
  for (const ch of String(text)) h = Math.imul(h ^ ch.charCodeAt(0), 16777619) >>> 0;
  return () => { h = Math.imul(h ^ (h >>> 15), 2246822507) >>> 0; h = Math.imul(h ^ (h >>> 13), 3266489909) >>> 0; return ((h ^= h >>> 16) >>> 0) / 4294967296; };
}

/** A shuffled copy (Fisher–Yates), with the random numbers given. */
function gamesShuffle_(list, rnd) {
  const out = list.slice();
  for (let k = out.length - 1; k > 0; k--) { const j = Math.floor(rnd() * (k + 1)); [out[k], out[j]] = [out[j], out[k]]; }
  return out;
}

/** Whole days from one ISO day to another ("2026-12-02" to "2026-12-05" is 3). */
function gamesDays_(from, to) {
  return Math.round((new Date(to + 'T12:00:00') - new Date(from + 'T12:00:00')) / 86400000);
}

// ---------- Field notes ----------

/** The birds a day's Field notes can be: well known, with enough trait data for good clues. */
function notesPool_(checklist, traits, hasSticker) {
  return gamesKnown_(checklist, 500, sp => {
    const t = traits && traits.get(sp.sci);
    return !!(t && t.mass && t.habitat && t.diet && (hasSticker ? hasSticker(sp) : true));
  });
}

/** The day's mystery bird: every bird in the pool once, in a shuffled order, before any comes round again. */
function notesBird_(pool, day) {
  if (!pool.length) return null;
  const order = gamesShuffle_(pool, gamesSeed_('field notes')), n = gamesDays_(NOTES_FIRST, day);
  return order[((n % order.length) + order.length) % order.length];
}

const NOTES_HABITAT_ = { Forest: 'in forest', Woodland: 'in open woodland', Wetland: 'in wetlands', Grassland: 'in grassland', Savanna: 'in savanna',
  Shrub: 'in scrub', Desert: 'in desert', Coastal: 'on the coast', Sea: 'out at sea', Riparian: 'along rivers', Plains: 'on open plains',
  Rocky: 'among cliffs and rocks', Bamboo: 'in bamboo', Artificial: 'around towns and farms' };
// The same, in other words: for a bird whose name has the plain word in it ("Barred Forest Falcon" lives in forest)
const NOTES_HABITAT_ALT_ = { Forest: 'under a closed canopy', Woodland: 'among scattered trees', Wetland: 'among reeds and marshes', Grassland: 'in open grass country',
  Savanna: 'in grass with scattered trees', Shrub: 'in bushy country', Desert: 'in dry, bare country', Coastal: 'where the land meets the sea', Sea: 'far from land',
  Riparian: 'beside streams', Plains: 'in flat, open country', Rocky: 'on crags and scree', Bamboo: 'in cane thickets', Artificial: 'near people' };
const NOTES_DIET_ALT_ = { Fish: 'what it catches in the water', Fruit: 'berries and the like', Seed: 'grain and the like', Nectar: 'flowers\' sugar', Scavenger: 'the dead', Ovivore: 'what it steals from nests' };
const NOTES_LIFESTYLE_ = { Ground: 'mostly on the ground', Aquatic: 'mostly on the water', Perching: 'mostly perched in trees and bushes', Aerial: 'mostly on the wing' };
const NOTES_DIET_ = { Invertebrate: 'insects, snails, worms and the like', Fruit: 'fruit', Seed: 'seeds', Fish: 'fish', Nectar: 'nectar',
  Vertebrate: 'other animals', Carnivore: 'other animals', Omnivore: 'almost anything', Herbivore: 'plants', Plant: 'plants', Scavenger: 'carrion',
  Ovivore: 'eggs', Beeswax: 'beeswax' };
const NOTES_NEST_ = { Scrape: 'a bare scrape', Platform: 'a platform of sticks', Burrow: 'a burrow', 'Tree cavity': 'a hole in a tree',
  'No nest': 'no nest at all', 'Half cup': 'a half cup', Sphere: 'a ball of a nest', Cup: 'a cup', "Other bird's nest": 'another bird\'s nest',
  Mound: 'a mound that warms the eggs', Crevice: 'a crevice', Saucer: 'a shallow saucer', Dome: 'a domed nest', Pendant: 'a hanging nest' };
const NOTES_SITE_ = { Ground: 'on the ground', Grass: 'in grass', Shrub: 'in a bush', Water: 'on water', Tree: 'in a tree', Building: 'on a building',
  Rock: 'on rock', "Other animal's nest": 'in another animal\'s nest', Stump: 'in a stump', Bamboo: 'in bamboo', Cactus: 'in a cactus', Pole: 'on a pole' };

/** A weight, readably: "18 g", "1.2 kg". */
function gamesGrams_(g) {
  return g >= 1000 ? (Math.round(g / 100) / 10).toLocaleString('en-GB') + ' kg' : (g >= 100 ? Math.round(g / 10) * 10 : g >= 10 ? Math.round(g) : Math.round(g * 10) / 10) + ' g';
}

/** "A, B and C". */
function gamesList_(xs) { return xs.length < 2 ? xs.join('') : xs.slice(0, -1).join(', ') + ' and ' + xs[xs.length - 1]; }

/**
 * The clues for a bird, in the order they're shown: where it lives, its size, its family (third: the clue that
 * helps most, so the ones after it help pick within the family), what it eats, its nest, how far it travels and
 * where, its picture, and last the letters of its name. A clue is left out where the data has nothing.
 * Each clue carries what it says as values too (habitat, mass, diet…), so the birds that still fit can be counted.
 * @return {{kind: string, text: string}[]}  kind: habitat, size, family, diet, nest, travel, picture or name
 */
function notesClues_(sp, t, checklist) {
  const clues = [], add = (kind, text, more) => clues.push(Object.assign({ kind, text }, more || {}));
  t = t || {};
  // A word of the bird's own name is never used in a clue: another way of saying it instead
  const own = String(sp.common).toLowerCase(), leaks = text => String(text).toLowerCase().split(/[^a-z]+/).some(w => w.length > 3 && own.includes(w));
  const say = (plain, alt) => (plain && leaks(plain) && alt ? alt : plain);
  const life = NOTES_LIFESTYLE_[t.lifestyle] && !leaks(NOTES_LIFESTYLE_[t.lifestyle]) ? ', ' + NOTES_LIFESTYLE_[t.lifestyle] : '';
  if (t.habitat) add('habitat', 'Lives ' + say(NOTES_HABITAT_[t.habitat], NOTES_HABITAT_ALT_[t.habitat]) + life + '.', { habitat: t.habitat });
  if (t.mass) add('size', 'Weighs about ' + gamesGrams_(t.mass) + (t.flightless ? ', and can\'t fly' : t.wingspan ? ', with a wingspan of about ' + Math.round(t.wingspan) + ' cm' : '') + '.', { mass: t.mass });
  if (sp.familyEn) add('family', 'One of the ' + sp.familyEn + ' (' + sp.family + ').', { family: sp.family });
  if (t.diet) add('diet', 'Eats mainly ' + say(NOTES_DIET_[t.diet] || t.diet.toLowerCase(), NOTES_DIET_ALT_[t.diet]) + '.', { diet: t.diet });
  const nests = (t.nest || []).map(n => NOTES_NEST_[n]).filter(x => x && !leaks(x)), sites = (t.nestSite || []).map(n => NOTES_SITE_[n]).filter(x => x && !leaks(x));
  if (nests.length || t.clutchMax) {
    add('nest', (nests.length ? 'Nests in ' + gamesList_(nests.slice(0, 2)) + (sites.length && nests[0] !== 'no nest at all' ? ', ' + gamesList_(sites.slice(0, 2)) : '') : 'Its nest isn\'t well known') +
      (t.clutchMax ? '; lays up to ' + t.clutchMax + (t.clutchMax === 1 ? ' egg' : ' eggs') : '') + '.', { nest: (t.nest || []).slice() });
  }
  const REGION_NAMES = { 'N America': 'North America', 'S America': 'South America', 'Middle America': 'Central America and the Caribbean', 'Pacific Is.': 'the Pacific islands', Antarctic: 'the Antarctic' };
  // (a region in the bird's own name isn't said: "Antarctic Prion" would give itself away)
  const home = (sp.regions || []).filter(r => r !== 'Worldwide' && r !== 'Oceans');
  const regions = home.map(r => REGION_NAMES[r] || r).filter(r => !r.toLowerCase().split(/[\s.]+/).some(w => w.length > 3 && own.includes(w.replace(/n$/, ''))));
  const moves = { Sedentary: 'Stays put all year', 'Partial migrant': 'Some of them migrate', Migratory: 'A migrant' }[t.migration];
  if (regions.length || moves) {
    const wide = (sp.regions || []).includes('Worldwide') || regions.length > 4;
    const where = wide ? 'found across much of the world' : regions.length ? 'found in ' + gamesList_(regions) : '';
    add('travel', [moves, where].filter(Boolean).join(', ').replace(/^f/, 'F') + '.',
      Object.assign({ migration: t.migration || '' }, !wide && regions.length === home.length && home.length ? { regions: home } : {}));
  }
  add('picture', 'What it looks like.');
  add('name', 'Its name: ' + notesReveal_(sp.common, 0));
  return clues;
}

/**
 * Whether a bird still fits the clues shown: the same habitat, family, diet and way of travelling; a weight within
 * a quarter of the mystery bird's; a nest of a kind it has; found in every region named. A fact the data doesn't
 * have for a bird never rules it out. The answer always fits.
 * @param {Object} sp  the bird to test; t its traits (or null)
 */
function notesFits_(sp, t, shown) {
  t = t || {};
  return shown.every(c => {
    if (c.kind === 'habitat') return !t.habitat || t.habitat === c.habitat;
    if (c.kind === 'size') return !t.mass || (t.mass >= c.mass / 1.25 && t.mass <= c.mass * 1.25);
    if (c.kind === 'family') return sp.family === c.family;
    if (c.kind === 'diet') return !t.diet || t.diet === c.diet;
    if (c.kind === 'nest') return !c.nest.length || !(t.nest || []).length || t.nest.some(n => c.nest.includes(n));
    if (c.kind === 'travel') return (!c.migration || !t.migration || t.migration === c.migration) && (!c.regions || c.regions.every(r => (sp.regions || []).includes(r)));
    return true;
  });
}

/** The living birds that still fit the clues shown (species numbers). */
function notesStillFit_(checklist, traits, shown) {
  return checklist.species.filter(sp => !sp.extinct && notesFits_(sp, traits && traits.get(sp.sci), shown)).map(sp => sp.i);
}

/**
 * The name with some of its letters shown: the first of each word always, then n more, in an order fixed for the
 * name (so everyone sees the same letters). "Lesser Scaup", 2 -> "L _ _ s _ _   S _ a _ _".
 */
function notesReveal_(name, n) {
  const chars = String(name).split(''), hidden = [];
  chars.forEach((ch, k) => { if (/[A-Za-z]/.test(ch) && k > 0 && chars[k - 1] !== ' ' && chars[k - 1] !== '-') hidden.push(k); });
  const shown = new Set(gamesShuffle_(hidden, gamesSeed_('letters ' + name)).slice(0, n));
  return String(name).split(' ').map((w, wi, words) => {
    const at = words.slice(0, wi).reduce((a, x) => a + x.length + 1, 0);
    return w.split('').map((ch, k) => (!hidden.includes(at + k) || shown.has(at + k) ? ch : '_')).join(' ');
  }).join('   ');
}

/** How many letters a name has to show (all but the first of each word). */
function notesHidden_(name) {
  return String(name).split('').filter((ch, k, a) => /[A-Za-z]/.test(ch) && k > 0 && a[k - 1] !== ' ' && a[k - 1] !== '-').length;
}

/** A name as its first letters and gaps: "Eurasian Wren" -> "E _ _ _ _ _ _ _   W _ _ _". */
function notesLetters_(name) {
  return String(name).split(' ').map(w => w.split('').map((ch, k) => (k === 0 || !/[A-Za-z]/.test(ch) ? ch : '_')).join(' ')).join('   ');
}

/**
 * What a wrong guess tells you: whether it's the right family (or order), and whether the mystery bird is heavier.
 * @return {string}  e.g. "Right family, wrong bird. The mystery bird is lighter."
 */
function notesFeedback_(guess, answer, traits) {
  const parts = [guess.family === answer.family ? 'Right family, wrong bird.' : guess.order === answer.order ? 'Right order, but a different family.' : 'A different family.'];
  const a = traits && traits.get(answer.sci), g = traits && traits.get(guess.sci);
  if (a && g && a.mass && g.mass) {
    const r = a.mass / g.mass;
    parts.push(r > 1.25 ? 'The mystery bird is heavier.' : r < 0.8 ? 'The mystery bird is lighter.' : 'About the same weight.');
  }
  return parts.join(' ');
}

/** Field notes results ranked: fewest clues first, then the quickest; equal results share a place. */
function notesRank_(results) {
  const list = results.slice().sort((x, y) => x.clues - y.clues || x.seconds - y.seconds);
  let place = 0;
  return list.map((r, k) => { if (!k || r.clues !== list[k - 1].clues || r.seconds !== list[k - 1].seconds) place = k + 1; return Object.assign({ place }, r); });
}

/** A finished day as squares, to share without giving the bird away: ⬜ a clue needed, 🟩 the one you got it on. */
function notesPattern_(clues, total, gaveUp) {
  return gaveUp ? '⬜'.repeat(total) + ' ✖' : '⬜'.repeat(Math.max(0, clues - 1)) + '🟩';
}

// ---------- Pecking Order ----------

// What two birds can be compared by: the trait field, the question, and how a value is shown
const SIZE_MEASURES_ = [
  { key: 'mass', ask: 'Which is heavier?', show: v => gamesGrams_(v) },
  { key: 'wingspan', ask: 'Which has the wider wingspan?', show: v => Math.round(v) + ' cm' },
  { key: 'tail', ask: 'Which has the longer tail?', show: v => Math.round(v) + ' mm' },
  { key: 'beak', ask: 'Which has the longer beak?', show: v => Math.round(v) + ' mm' },
  { key: 'clutchMax', ask: 'Which can lay more eggs at a time?', show: v => 'up to ' + v + (v === 1 ? ' egg' : ' eggs') },
];

/** The birds Pecking Order uses: well known, weighed, with a sticker. */
function sizesPool_(checklist, traits, hasSticker) {
  return gamesKnown_(checklist, 800, sp => { const t = traits && traits.get(sp.sci); return !!(t && t.mass && (hasSticker ? hasSticker(sp) : true)); });
}

/**
 * A round: a measure and two birds that differ by it. The further your streak, the closer the pair: at first one is
 * at least twice the other; by ten in a row, they can be within an eighth of each other.
 * @return {{measure: Object, a: number, b: number, answer: 0|1}|null}  answer: which of a (0) or b (1) is bigger
 */
function sizesRound_(pool, traits, checklist, streak, rnd) {
  const [lo, hi] = streak < 3 ? [2, Infinity] : streak < 6 ? [1.5, 6] : streak < 10 ? [1.25, 3] : [1.12, 2];
  const value = (i, key) => { const t = traits.get(checklist.species[i].sci); return t && t[key] > 0 ? t[key] : null; };
  for (let tries = 0; tries < 400; tries++) {
    const m = SIZE_MEASURES_[Math.floor(rnd() * SIZE_MEASURES_.length)];
    const a = pool[Math.floor(rnd() * pool.length)], b = pool[Math.floor(rnd() * pool.length)];
    if (a === b || checklist.species[a].family === checklist.species[b].family) continue;    // not two of the same kind
    const va = value(a, m.key), vb = value(b, m.key);
    if (va === null || vb === null || va === vb) continue;
    const r = Math.max(va, vb) / Math.min(va, vb);
    // Eggs come in whole numbers: early on, at least two apart; later, any difference
    const ok = m.key === 'clutchMax' ? Math.abs(va - vb) >= (streak < 6 ? 2 : 1) && (streak < 3 || r < hi) : r >= lo && r < hi;
    if (ok) return { measure: m, a, b, answer: vb > va ? 1 : 0, values: [va, vb] };
  }
  return null;
}

/** Best streaks ranked, longest first; equal streaks share a place. */
function sizesRank_(results) {
  const list = results.slice().sort((x, y) => y.best - x.best);
  let place = 0;
  return list.map((r, k) => { if (!k || r.best !== list[k - 1].best) place = k + 1; return Object.assign({ place }, r); });
}

// ---------- GISS ----------

const SILHOUETTE_POINTS = [3, 2, 1];                     // named from the shape alone, from a blurry picture, from the clear one

/**
 * A round of GISS: n birds, each with four names to pick from, the wrong ones from other families (the
 * shape is what tells them apart).
 * @return {{birds: number[], options: number[][]}}
 */
function silhouetteRound_(pool, checklist, n, rnd) {
  const birds = gamesShuffle_(pool, rnd).slice(0, n);
  const options = birds.map(i => {
    const fam = new Set([checklist.species[i].family]), out = [i];
    for (const j of gamesShuffle_(pool, rnd)) {
      if (out.length === 4) break;
      if (fam.has(checklist.species[j].family)) continue;
      fam.add(checklist.species[j].family);
      out.push(j);
    }
    return gamesShuffle_(out, rnd);
  });
  return { birds, options };
}

if (typeof module !== 'undefined') module.exports = { NOTES_FIRST, gamesKnown_, gamesSeed_, gamesShuffle_, gamesDays_, notesPool_, notesBird_, notesClues_,
  notesLetters_, notesFits_, notesStillFit_, notesReveal_, notesHidden_, notesFeedback_, notesRank_, notesPattern_, SIZE_MEASURES_, sizesPool_, sizesRound_, sizesRank_, SILHOUETTE_POINTS, silhouetteRound_, gamesGrams_ };
