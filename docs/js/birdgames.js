// Three more games in Test yourself: Field notes, Pecking Order, and GISS. Pure functions: plain values in
// and out, tested in Tests/birdgames.test.js. The page (docs/js/app/66-games.js) draws them.
//
// - Field notes: one mystery bird a day, the same for everyone. Clues come one at a time, from the vaguest (where it
//   lives) to the most telling (the letters of its name), all written from the trait data (AVONET and BIRDBASE).
// - Pecking Order: two birds and one question (which is heavier, has the longer beak, lays more eggs…). Right
//   answers build a streak, and the pairs get closer as it grows.
// - GISS: a bird's sticker as a black shape, coming into focus step by step. Name it from four.

const NOTES_FIRST = '2026-12-01';                       // the first day's Field notes

// The day the games' birds changed to a fairer spread: from then on they come from data/known.json, and families take
// turns. Days before it keep the birds they had, so no one's game changed part-way through a day
const GAMES_SPREAD_FROM = '2026-12-18';

/**
 * The birds most people know: the first n of `known` (data/known.json, best known first; tools/build-known.js says how
 * that's judged) that `keep` says yes to. Without `known`, as before GAMES_SPREAD_FROM: the widest-ranging first
 * (AviList's regions, plus eBird's visiting records), which favoured petrels, waders and gulls.
 */
function gamesKnown_(checklist, n, keep, known) {
  if (known) {
    const out = [];
    for (const sci of known) {
      const i = checklist.bySci.get(sci.toLowerCase()), sp = checklist.species[i];
      if (sp && !sp.extinct && (!keep || keep(sp))) out.push(i);
      if (out.length === n) break;
    }
    return out;
  }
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

/**
 * The same birds with families taking turns: none comes up again within `gap` birds of its last, as far as that can be
 * done. A family with so many left that it must start now goes next; otherwise the order given is kept to.
 */
function gamesSpread_(list, checklist, gap) {
  const fam = i => checklist.species[i].family, left = list.slice(), count = new Map(), out = [];
  left.forEach(i => count.set(fam(i), (count.get(fam(i)) || 0) + 1));
  while (left.length) {
    const recent = new Set(out.slice(-gap).map(fam)), free = f => !recent.has(f);
    const pressed = [...count].filter(([f, n]) => free(f) && (n - 1) * (gap + 1) + 1 >= left.length).sort((a, b) => b[1] - a[1])[0];
    let at = pressed ? left.findIndex(i => fam(i) === pressed[0]) : left.findIndex(i => free(fam(i)));
    if (at < 0) at = 0;                                           // only recent families left
    const [i] = left.splice(at, 1);
    if (count.get(fam(i)) === 1) count.delete(fam(i)); else count.set(fam(i), count.get(fam(i)) - 1);
    out.push(i);
  }
  return out;
}

/** Whole days from one ISO day to another ("2026-12-02" to "2026-12-05" is 3). */
function gamesDays_(from, to) {
  return Math.round((new Date(to + 'T12:00:00') - new Date(from + 'T12:00:00')) / 86400000);
}

// ---------- Field notes ----------

/** The birds a day's Field notes can be: well known, with enough trait data for good clues. */
function notesPool_(checklist, traits, hasSticker, known) {
  return gamesKnown_(checklist, 500, sp => {
    const t = traits && traits.get(sp.sci);
    return !!(t && t.mass && t.habitat && t.diet && (hasSticker ? hasSticker(sp) : true));
  }, known);
}

// Days whose bird is chosen by hand (AviList's scientific name): the first, a bird most people know. It swaps places
// in the running order with the bird the shuffle gave that day, so every bird still comes round once before any repeats
const NOTES_CHOSEN_ = { '2026-12-01': 'Falco tinnunculus' };            // Common Kestrel

/**
 * The day's mystery bird: every bird in the pool once, in a shuffled order, before any comes round again (with the
 * hand-chosen days swapped in, when the checklist is given to look them up).
 */
function notesBird_(pool, day, checklist) {
  if (!pool.length) return null;
  const order = gamesShuffle_(pool, gamesSeed_('field notes')), at = d => ((gamesDays_(NOTES_FIRST, d) % order.length) + order.length) % order.length;
  if (checklist) Object.keys(NOTES_CHOSEN_).forEach(d => {
    const want = checklist.bySci.get(NOTES_CHOSEN_[d].toLowerCase()), from = order.indexOf(want), to = at(d);
    if (from >= 0) [order[from], order[to]] = [order[to], order[from]];
  });
  return order[at(day)];
}

/**
 * The day's mystery bird, from GAMES_SPREAD_FROM: every bird in the pool once before any comes round again, shuffled,
 * with a week at least between two of a family, and the birds already had in December 2026 kept for last. `before` is
 * the pool as it was, for the days before.
 */
function notesDaily_(pool, day, checklist, before) {
  if (day < GAMES_SPREAD_FROM) return notesBird_(before, day, checklist);
  if (!pool.length) return null;
  const had = new Set();
  for (let d = 0, n = gamesDays_(NOTES_FIRST, GAMES_SPREAD_FROM); d < n; d++) {
    const t = new Date(NOTES_FIRST + 'T12:00:00Z');
    t.setUTCDate(t.getUTCDate() + d);
    had.add(notesBird_(before, t.toISOString().slice(0, 10), checklist));
  }
  const mixed = gamesShuffle_(pool, gamesSeed_('field notes, spread'));
  const order = gamesSpread_(mixed.filter(i => !had.has(i)), checklist, 6).concat(mixed.filter(i => had.has(i)));
  return order[gamesDays_(GAMES_SPREAD_FROM, day) % order.length];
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
 * The hints for a bird, in the order they can be taken (five at most): its size (wingspan and weight), where it's
 * found (and whether it migrates), its family, its picture, then the letters of its name. Each also carries what it
 * says as values, so the birds that still fit can be counted. A hint is left out where the data has nothing.
 * @return {{kind: string, text: string}[]}  kind: size, travel, family, picture or name
 */
function notesClues_(sp, t, checklist) {
  const clues = [], add = (kind, text, more) => clues.push(Object.assign({ kind, text }, more || {}));
  t = t || {};
  const own = String(sp.common).toLowerCase();
  if (t.mass) add('size', (t.flightless ? 'Can\'t fly' : t.wingspan ? 'A wingspan of about ' + Math.round(t.wingspan) + ' cm' : 'Its wingspan isn\'t known') +
    '; weighs about ' + gamesGrams_(t.mass) + '.', { mass: t.mass });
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
  if (sp.familyEn) add('family', 'One of the ' + sp.familyEn + ' (' + sp.family + ').', { family: sp.family });
  add('picture', 'What it looks like.');
  add('name', 'Its name: ' + notesReveal_(sp.common, 0));
  return clues;
}

// ---------- The tree: where each guess sits beside the mystery bird ----------

// The orders, in plain English (AviList names them only in Latin)
const NOTES_ORDER_EN_ = { Struthioniformes: 'ostriches', Casuariiformes: 'emus and cassowaries', Apterygiformes: 'kiwis', Rheiformes: 'rheas',
  Tinamiformes: 'tinamous', Anseriformes: 'waterfowl', Galliformes: 'gamebirds', Phoenicopteriformes: 'flamingos', Podicipediformes: 'grebes',
  Musophagiformes: 'turacos', Otidiformes: 'bustards', Cuculiformes: 'cuckoos', Mesitornithiformes: 'mesites', Pterocliformes: 'sandgrouse',
  Columbiformes: 'pigeons and doves', Opisthocomiformes: 'the Hoatzin', Gruiformes: 'cranes, rails and allies', Charadriiformes: 'waders, gulls and auks',
  Eurypygiformes: 'the Sunbittern and Kagu', Phaethontiformes: 'tropicbirds', Gaviiformes: 'loons', Sphenisciformes: 'penguins',
  Procellariiformes: 'albatrosses and petrels', Ciconiiformes: 'storks', Suliformes: 'gannets, cormorants and allies', Pelecaniformes: 'pelicans, herons and ibises',
  Caprimulgiformes: 'nightjars', Steatornithiformes: 'the Oilbird', Nyctibiiformes: 'potoos', Podargiformes: 'frogmouths', Aegotheliformes: 'owlet-nightjars',
  Apodiformes: 'swifts and hummingbirds', Strigiformes: 'owls', Cathartiformes: 'New World vultures', Accipitriformes: 'hawks, eagles and allies',
  Coliiformes: 'mousebirds', Leptosomiformes: 'the Cuckoo-roller', Trogoniformes: 'trogons', Bucerotiformes: 'hornbills and hoopoes',
  Coraciiformes: 'kingfishers, rollers and bee-eaters', Piciformes: 'woodpeckers, barbets and toucans', Cariamiformes: 'seriemas',
  Falconiformes: 'falcons', Psittaciformes: 'parrots', Passeriformes: 'perching birds (songbirds)' };

/** A bird's genus: the first word of its scientific name. */
function notesGenus_(sp) { return String(sp.sci).split(' ')[0]; }

/**
 * How far down the tree two birds go together: 3, the same genus; 2, the same family; 1, the same order; 0, only that
 * both are birds.
 */
function notesShared_(a, b) {
  return notesGenus_(a) === notesGenus_(b) ? 3 : a.family === b.family ? 2 : a.order === b.order ? 1 : 0;
}

/** The levels of the tree, from the top, for a bird: [{level, name, latin}]: birds, its order, its family, its genus. */
function notesBranches_(sp) {
  return [{ level: 0, name: 'Birds', latin: 'Aves' }, { level: 1, name: NOTES_ORDER_EN_[sp.order] || sp.order, latin: sp.order },
    { level: 2, name: sp.familyEn || sp.family, latin: sp.family }, { level: 3, name: 'its genus', latin: notesGenus_(sp) }];
}

/** How far down the tree the guesses so far have placed the mystery bird (0 to 3). */
function notesDepth_(answer, guesses) {
  return guesses.reduce((d, g) => Math.max(d, notesShared_(g, answer)), 0);
}

/**
 * Whether a bird could still be the mystery bird, from the guesses: it isn't one of them, and it goes down the tree
 * with each guess exactly as far as the mystery bird does (the same family as Mallard but not its genus, say). The
 * answer always could.
 */
function notesTreeFits_(sp, answer, guesses) {
  return sp.i === answer.i || guesses.every(g => g.i !== sp.i && notesShared_(sp, g) === notesShared_(answer, g));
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

/** The living birds that still fit the hints taken and the guesses made (species numbers); on the real tree, given its index. */
function notesStillFit_(checklist, traits, shown, answer, guesses, idx) {
  guesses = guesses || [];
  // On the real tree: where each guess parts from the mystery bird is worked out once, not once a bird
  const pre = idx && answer ? guesses.map(g => ({ g, kind: notesSplit_(idx, g, answer).kind, m: treeMrca_(idx, answer.family, g.family), genus: notesGenus_(g) })) : null;
  const treeFits = sp => sp.i === answer.i || pre.every(({ g, kind, m, genus }) => g.i !== sp.i && (kind === 'genus' ? notesGenus_(sp) === genus
    : kind === 'family' ? sp.family === g.family && notesGenus_(sp) !== genus : sp.family !== g.family && treeMrca_(idx, sp.family, g.family) === m));
  return checklist.species.filter(sp => !sp.extinct && notesFits_(sp, traits && traits.get(sp.sci), shown) &&
    (!answer || (pre ? treeFits(sp) : notesTreeFits_(sp, answer, guesses)))).map(sp => sp.i);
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
 * What a wrong guess tells you: how far down the tree it goes with the mystery bird, and whether the mystery bird is
 * heavier or lighter.
 * @return {string}  e.g. "Same family, different genus. The mystery bird is lighter."
 */
function notesFeedback_(guess, answer, traits) {
  const parts = [['A different order.', 'Same order, different family.', 'Same family, different genus.', 'Same genus, different bird.'][notesShared_(guess, answer)]];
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

/**
 * A finished day as squares, to share without giving the bird away, in the order things happened: 🟨 a hint, ⬜ a
 * wrong guess, 🟩 the right one (✖ at the end if given up).
 */
function notesPattern_(log, gaveUp) {
  return (log || []).map(x => (x === 'h' ? '🟨' : '⬜')).join('') + (gaveUp ? ' ✖' : '🟩');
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
function sizesPool_(checklist, traits, hasSticker, known) {
  return gamesKnown_(checklist, 800, sp => { const t = traits && traits.get(sp.sci); return !!(t && t.mass && (hasSticker ? hasSticker(sp) : true)); }, known);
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
 * `chosen`: the birds, if they've been picked already.
 * @return {{birds: number[], options: number[][]}}
 */
function silhouetteRound_(pool, checklist, n, rnd, chosen) {
  const birds = chosen || gamesShuffle_(pool, rnd).slice(0, n);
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

/** A practice round of GISS: n birds at random, no two of a family if the pool has enough families. */
function gissPractice_(pool, checklist, n, rnd) {
  return silhouetteRound_(pool, checklist, n, rnd, gamesSpread_(gamesShuffle_(pool, rnd), checklist, n - 1).slice(0, n));
}

/**
 * Today's GISS: ten birds and their names to pick from, the same for everyone that day. From GAMES_SPREAD_FROM the
 * pool is dealt out like a pack of cards, ten a day: no bird comes back until the pack is through, and a day's ten are
 * ten different families. `before` is the pool as it was, for the days before.
 */
function gissDaily_(pool, checklist, day, before) {
  if (before && day >= GAMES_SPREAD_FROM) {
    const days = Math.floor(pool.length / 10), d = gamesDays_(GAMES_SPREAD_FROM, day), pack = Math.floor(d / days), at = (d % days) * 10;
    const order = gamesSpread_(gamesShuffle_(pool, gamesSeed_('giss pack ' + pack)), checklist, 9);
    return silhouetteRound_(pool, checklist, 10, gamesSeed_('giss names ' + day), order.slice(at, at + 10));
  }
  pool = before || pool;
  return silhouetteRound_(pool, checklist, 10, gamesSeed_('giss ' + day));
}

/** GISS results ranked: most points first, then the quickest; equal results share a place. */
function gissRank_(results) {
  const list = results.slice().sort((x, y) => y.points - x.points || x.seconds - y.seconds);
  let place = 0;
  return list.map((r, k) => { if (!k || r.points !== list[k - 1].points || r.seconds !== list[k - 1].seconds) place = k + 1; return Object.assign({ place }, r); });
}

/** A finished GISS round as squares, one a bird: 🟩 named from its shape, 🟨 once blurry, 🟧 once clear, ⬛ missed. */
function gissPattern_(got) {
  return got.map(p => ({ 3: '🟩', 2: '🟨', 1: '🟧' }[p] || '⬛')).join('');
}

// ---------- The real tree: how the bird families are related (docs/data/tree.json, from the Open Tree of Life) ----------

/**
 * The family tree, indexed: each node numbered, with its parent and how many families sit under it, and each
 * family's tip. tree.json holds it as nested lists (a family's name at each tip).
 * @return {{parent: number[], families: number[], tip: Map<string, number>, tips: string[][]}}
 */
function treeIndex_(tree) {
  const parent = [], families = [], tip = new Map(), tips = [];
  const walk = (n, up) => {
    const id = parent.length;
    parent.push(up); families.push(0); tips.push(null);
    if (Array.isArray(n)) { const under = []; n.forEach(k => { const c = walk(k, id); under.push(...tips[c]); }); tips[id] = under; }
    else { tip.set(n, id); tips[id] = [n]; }
    families[id] = tips[id].length;
    return id;
  };
  walk(tree, -1);
  return { parent, families, tip, tips };
}

/** A family's line of ancestors, from the root of the tree to its own tip (node numbers); worked out once a family. */
function treeLineage_(idx, family) {
  const memo = idx.lines || (idx.lines = new Map());
  if (memo.has(family)) return memo.get(family);
  const out = [];
  for (let n = idx.tip.has(family) ? idx.tip.get(family) : -1; n >= 0; n = idx.parent[n]) out.unshift(n);
  memo.set(family, out);
  return out;
}

/** The last ancestor two families share (a node number), or -1 if either isn't on the tree; worked out once a pair. */
function treeMrca_(idx, a, b) {
  const memo = idx.mrcas || (idx.mrcas = new Map()), key = a < b ? a + '|' + b : b + '|' + a;
  if (memo.has(key)) return memo.get(key);
  const la = treeLineage_(idx, a), lb = new Set(treeLineage_(idx, b));
  let m = -1;
  for (let k = la.length - 1; k >= 0; k--) if (lb.has(la[k])) { m = la[k]; break; }
  memo.set(key, m);
  return m;
}

/**
 * Where a guess parts from the mystery bird, on the mystery bird's line: a position on its lineage (0, the root; the
 * family's tip is lineage.length - 1; its genus one more), how close that is, and in words.
 *   genus: the same genus; family: the same family, another genus; near: another family, but one of the two nearest
 *   branchings above the mystery bird's family (falcons, for a parrot? no: for a falcon, parrots and songbirds are);
 *   far: further back.
 */
function notesSplit_(idx, guess, answer) {
  const line = treeLineage_(idx, answer.family), top = line.length - 1;
  if (notesGenus_(guess) === notesGenus_(answer)) return { at: top + 1, kind: 'genus' };
  if (guess.family === answer.family) return { at: top, kind: 'family' };
  const m = treeMrca_(idx, guess.family, answer.family), at = line.indexOf(m);
  if (at < 0) return { at: 0, kind: 'far' };                                  // (a family not on the tree)
  return { at, kind: top - at <= 2 ? 'near' : 'far', steps: top - at };
}

/** How far up its line the guesses (and the family hint) have placed the mystery bird. */
function notesKnown_(idx, answer, guesses, familyHint) {
  const top = treeLineage_(idx, answer.family).length - 1;
  return guesses.reduce((d, g) => Math.max(d, notesSplit_(idx, g, answer).at), familyHint ? top : 0);
}

/**
 * Whether a bird could still be the mystery bird, from the guesses on the real tree: it isn't one of them, and it
 * parts from each guess exactly where the mystery bird does (the same genus or family, or the same last shared
 * ancestor). The answer always could.
 */
function notesTreeFitsIdx_(idx, sp, answer, guesses) {
  if (sp.i === answer.i) return true;
  return guesses.every(g => {
    if (g.i === sp.i) return false;
    const kind = notesSplit_(idx, g, answer).kind;
    if (kind === 'genus') return notesGenus_(sp) === notesGenus_(g);
    if (kind === 'family') return sp.family === g.family && notesGenus_(sp) !== notesGenus_(g);
    return sp.family !== g.family && treeMrca_(idx, sp.family, g.family) === treeMrca_(idx, answer.family, g.family);
  });
}

/** What a wrong guess tells you, from the real tree, and whether the mystery bird is heavier or lighter. */
function notesTreeFeedback_(idx, guess, answer, traits) {
  const split = notesSplit_(idx, guess, answer);
  const parts = [split.kind === 'genus' ? 'Same genus, different bird.' : split.kind === 'family' ? 'Same family, different genus.'
    : split.kind === 'near' ? 'A close relative: a neighbouring family.' : split.steps <= 4 ? 'Related, but further back.' : 'A distant branch.'];
  const a = traits && traits.get(answer.sci), g = traits && traits.get(guess.sci);
  if (a && g && a.mass && g.mass) {
    const r = a.mass / g.mass;
    parts.push(r > 1.25 ? 'The mystery bird is heavier.' : r < 0.8 ? 'The mystery bird is lighter.' : 'About the same weight.');
  }
  return parts.join(' ');
}

// ---------- The bird wheel: every family, arranged as the family tree arranges them ----------

// The wheel's inner ring: eleven big groups most birdwatchers would recognise, each a run of related orders
const WHEEL_GROUPS_ = [
  ['Ostriches, emus and tinamous', ['Struthioniformes', 'Rheiformes', 'Tinamiformes', 'Casuariiformes', 'Apterygiformes']],
  ['Waterfowl and gamebirds', ['Anseriformes', 'Galliformes']],
  ['Pigeons, cuckoos and kin', ['Columbiformes', 'Pterocliformes', 'Mesitornithiformes', 'Cuculiformes', 'Otidiformes', 'Musophagiformes']],
  ['Swifts, hummingbirds and nightjars', ['Caprimulgiformes', 'Steatornithiformes', 'Nyctibiiformes', 'Podargiformes', 'Aegotheliformes', 'Apodiformes']],
  ['Cranes, rails and allies', ['Gruiformes', 'Opisthocomiformes']],
  ['Waders, gulls and auks', ['Charadriiformes']],
  ['Waterbirds and seabirds', ['Phoenicopteriformes', 'Podicipediformes', 'Phaethontiformes', 'Eurypygiformes', 'Gaviiformes', 'Sphenisciformes',
    'Procellariiformes', 'Ciconiiformes', 'Suliformes', 'Pelecaniformes']],
  ['Hawks, eagles and owls', ['Cathartiformes', 'Accipitriformes', 'Strigiformes']],
  ['Kingfishers, woodpeckers and kin', ['Coliiformes', 'Leptosomiformes', 'Trogoniformes', 'Bucerotiformes', 'Coraciiformes', 'Piciformes']],
  ['Falcons and parrots', ['Cariamiformes', 'Falconiformes', 'Psittaciformes']],
  ['Songbirds', ['Passeriformes']],
];

// Relatives the tree shows that most people wouldn't guess (each checked against tree.json in the tests)
const WHEEL_SURPRISES_ = [
  ['Falconidae', 'Falcons are closer to parrots and songbirds than to hawks and eagles: their hooked beaks evolved separately.'],
  ['Phoenicopteridae', 'Flamingos\' closest relatives are the grebes.'],
  ['Trochilidae', 'Hummingbirds are the swifts\' closest relatives.'],
  ['Bucerotidae', 'Hornbills are close kin of the hoopoes.'],
  ['Spheniscidae', 'Penguins sit beside the albatrosses and petrels.'],
  ['Pelecanidae', 'Pelicans\' nearest relatives are the Hamerkop and the Shoebill.'],
  ['Columbidae', 'Pigeons and doves are closest to the sandgrouse and mesites.'],
];

/**
 * The wheel's rings, as a tree: big groups, then orders, then families, in the family tree's order (so neighbouring
 * slices are relatives). Each node: { key, level, name, latin, species (living), seen, children }.
 * @param {Set<number>} seen  your species numbers
 */
function wheelData_(idx, checklist, seen) {
  const groupOf = new Map();
  WHEEL_GROUPS_.forEach(([name, orders]) => orders.forEach(o => groupOf.set(o, name)));
  const fam = new Map();
  checklist.species.forEach(sp => {
    if (sp.extinct) return;
    const f = fam.get(sp.family) || { key: sp.family, level: 'family', name: sp.familyEn || sp.family, latin: sp.family, order: sp.order, species: 0, seen: 0 };
    f.species++; if (seen && seen.has(sp.i)) f.seen++;
    fam.set(sp.family, f);
  });
  // Families in the tree's order (a family not on the tree goes at the end of its order)
  const order = idx ? idx.tips[0].filter(f => fam.has(f)) : [];
  fam.forEach((f, k) => { if (!order.includes(k)) order.push(k); });
  const root = { key: 'birds', level: 'root', name: 'All birds', latin: 'Aves', species: 0, seen: 0, children: [] };
  const byGroup = new Map(), byOrder = new Map();
  order.forEach(k => {
    const f = fam.get(k), gName = groupOf.get(f.order) || 'Other birds';
    let g = byGroup.get(gName);
    if (!g) { g = { key: 'group:' + gName, level: 'group', name: gName, latin: '', species: 0, seen: 0, children: [] }; byGroup.set(gName, g); root.children.push(g); }
    let o = byOrder.get(f.order);
    if (!o) { o = { key: 'order:' + f.order, level: 'order', name: NOTES_ORDER_EN_[f.order] || f.order, latin: f.order, species: 0, seen: 0, children: [] }; byOrder.set(f.order, o); g.children.push(o); }
    o.children.push(f);
    [o, g, root].forEach(x => { x.species += f.species; x.seen += f.seen; });
  });
  return root;
}

/** A family's nearest relatives on the tree: the families that branch off closest to it (up to n). */
function wheelRelatives_(idx, family, n) {
  if (!idx || !idx.tip.has(family)) return [];
  const out = [];
  for (let t = idx.parent[idx.tip.get(family)]; t >= 0 && out.length < n; t = idx.parent[t]) {
    idx.tips[t].forEach(f => { if (f !== family && !out.includes(f) && out.length < n) out.push(f); });
  }
  return out;
}

if (typeof module !== 'undefined') module.exports = { GAMES_SPREAD_FROM, gamesSpread_, notesDaily_, gissPractice_, WHEEL_GROUPS_, WHEEL_SURPRISES_, wheelData_, wheelRelatives_, treeIndex_, treeLineage_, treeMrca_, notesSplit_, notesKnown_, notesTreeFitsIdx_, notesTreeFeedback_, NOTES_FIRST, NOTES_CHOSEN_, gamesKnown_, gamesSeed_, gamesShuffle_, gamesDays_, notesPool_, notesBird_, notesClues_,
  notesLetters_, notesFits_, notesStillFit_, NOTES_ORDER_EN_, notesGenus_, notesShared_, notesBranches_, notesDepth_, notesTreeFits_, notesReveal_, notesHidden_, notesFeedback_, notesRank_, notesPattern_, SIZE_MEASURES_, sizesPool_, sizesRound_, sizesRank_, SILHOUETTE_POINTS, silhouetteRound_, gissDaily_, gissRank_, gissPattern_, gamesGrams_ };
