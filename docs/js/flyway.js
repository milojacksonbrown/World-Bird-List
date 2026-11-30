// Flyway: a daily word-search of birds. Pure functions: plain values in and out, tested in Tests/flyway.test.js.
//
// A board is 8 rows by 6 columns of letters. Every letter belongs to one hidden word: the flock (birds sharing a
// theme: a family, or a habitat) and the flyway, the theme's own name, which crosses the board from one side to
// the other, as migrating birds do. Words run through neighbouring letters in any of eight directions.
//
// How a board is made (flywayPuzzle_):
//   1. A theme for the day (flywayThemes_), chosen from the date, so everyone gets the same board.
//   2. Birds from it whose words add up, with the flyway, to exactly 48 letters (pickFlock_).
//   3. One winding path through all 48 squares, never crossing itself on a diagonal (boardPath_).
//   4. The path cut into the words, in an order that puts the flyway edge to edge. Every square is used once.

const FLYWAY_ROWS = 8, FLYWAY_COLS = 6, FLYWAY_CELLS = 48;

// Words that don't say which bird it is (or name a whole region): never a flock word
const FLYWAY_DULL_ = new Set(['COMMON', 'GREAT', 'GREATER', 'LESSER', 'LITTLE', 'NORTHERN', 'SOUTHERN', 'EASTERN', 'WESTERN',
  'CENTRAL', 'AMERICAN', 'AFRICAN', 'ASIAN', 'EUROPEAN', 'EURASIAN', 'ORIENTAL', 'INDIAN', 'AUSTRALIAN', 'TROPICAL', 'COLLARED',
  'LONG', 'SHORT', 'SMALL', 'LARGE', 'GREY', 'GRAY', 'BROWN', 'BLACK', 'WHITE', 'RED', 'YELLOW', 'BLUE', 'GREEN', 'AND', 'THE', 'OF']);

// The habitats a board can be about: the trait data's main habitat, the word that crosses the board, and its clue
const FLYWAY_HABITATS_ = {
  Forest: ['FOREST', 'Where the canopy closes overhead'], Woodland: ['WOODLAND', 'Trees, with light between them'],
  Wetland: ['WETLAND', 'Reeds, mud and shallow water'], Grassland: ['GRASSLAND', 'Open country, waving in the wind'],
  Savanna: ['SAVANNA', 'Grass and scattered acacias'], Shrub: ['SCRUBLAND', 'Low bushes as far as you can see'],
  Desert: ['DESERT', 'Dry, hot and wide open'], Coastal: ['COASTAL', 'Where land meets the sea'],
  Sea: ['OCEAN', 'Far from land, for most of the year'], Riparian: ['RIVERSIDE', 'Along the water\'s edge'],
  Plains: ['PLAINS', 'Flat, open and endless'], Rocky: ['ROCKY', 'Cliffs, crags and scree'],
};

// A family's clue, from what most of its birds have in common (the trait data): what they eat, how they live, where,
// and how they nest. Loose generalisations, as a field guide's opening line would be
const CLUE_DIET_ = { Invertebrate: 'insect-eaters', Fruit: 'fruit-eaters', Seed: 'seed-eaters', Nectar: 'nectar-sippers', Fish: 'fishers',
  Carnivore: 'hunters', Vertebrate: 'hunters', Scavenger: 'scavengers', Plant: 'grazers', Herbivore: 'grazers', Omnivore: 'eat-almost-anything birds',
  Ovivore: 'egg thieves', Beeswax: 'wax-eaters' };
const CLUE_HABITAT_ = { Forest: 'of the forest', Woodland: 'of open woods', Wetland: 'of wetlands', Grassland: 'of open grassland', Savanna: 'of the savanna',
  Shrub: 'of scrub and thickets', Desert: 'of deserts', Coastal: 'of the coast', Sea: 'of the open ocean', Riparian: 'of riverbanks', Plains: 'of the plains',
  Rocky: 'of cliffs and crags', Bamboo: 'of bamboo thickets', Artificial: 'of towns and farms' };
const CLUE_NEST_ = { 'Tree cavity': 'nesting in tree holes', Burrow: 'nesting in burrows', Scrape: 'nesting on bare ground', Pendant: 'weaving hanging nests',
  Platform: 'building stick platforms', Dome: 'building domed nests', Sphere: 'building ball-shaped nests', Mound: 'warming their eggs in mounds',
  "Other bird's nest": 'laying in other birds\' nests', 'No nest': 'with no nest at all', Crevice: 'nesting in rocky crevices' };
const CLUE_LIFE_ = { Aquatic: 'that swim', Aerial: 'that feed on the wing', Ground: 'that walk the ground' };

/**
 * A clue for a family: "Tiny nectar-sippers of the forest", "Insect-eaters of the forest, nesting in tree holes".
 * Each part only if at least 60% of the family shares it; '' if there's too little to say.
 * @param {Array} list  the family's living species  @param {Map} traits  unpackTraits_
 */
function familyClue_(list, traits) {
  const ts = list.map(sp => traits && traits.get(sp.sci)).filter(Boolean);
  if (ts.length < 3) return '';
  const most = field => {
    // Among the birds with it recorded (nests are known for fewer than diets), as long as enough of the family has it
    const n = new Map();
    let known = 0;
    ts.forEach(t => {
      const v = t[field], vs = Array.isArray(v) ? v : v === undefined || v === null || v === '' ? [] : [v];    // a nest can be a list
      if (!vs.length) return;
      known++;
      new Set(vs).forEach(x => n.set(x, (n.get(x) || 0) + 1));
    });
    const [v, k] = [...n].sort((a, b) => b[1] - a[1])[0] || [];
    return known >= Math.max(3, ts.length / 3) && k >= known * 0.6 ? v : null;
  };
  const masses = ts.map(t => t.mass).filter(m => m > 0).sort((a, b) => a - b), mid = masses[Math.floor(masses.length / 2)];
  const size = mid && mid < 15 ? 'tiny' : mid && mid > 2500 ? 'big' : '';
  // Where they live: a habitat most share, or else the regions where a tenth of the family or more breeds
  const count = new Map();
  list.forEach(sp => sp.regions.forEach(r => count.set(r, (count.get(r) || 0) + 1)));
  const regions = [...count].filter(([r, k]) => r !== 'Worldwide' && r !== 'Oceans' && k >= Math.max(1, list.length / 10)).sort((a, b) => b[1] - a[1]).map(([r]) => r);
  const across = regions.length && regions.length <= 3 ? 'across ' + regions.join(' and ').replace(/ and (?=.* and )/, ', ') : '';
  const diet = CLUE_DIET_[most('diet')] || 'birds', habitat = CLUE_HABITAT_[most('habitat')] || across;
  const flightless = ts.filter(t => t.flightless).length >= ts.length * 0.6;
  // One more thing about them: can't fly, an unusual nest, a long journey, or how they live
  const extra = flightless ? 'that can\'t fly' : CLUE_NEST_[most('nest')] || (most('migration') === 'Migratory' ? 'travelling far each year' : '') || CLUE_LIFE_[most('lifestyle')] || '';
  if (diet === 'birds' && !habitat && !extra) return '';
  const words = [size, diet].filter(Boolean).join(' ') + (habitat ? ' ' + habitat : '') + (extra ? (habitat && !/^that /.test(extra) ? ', ' : ' ') + extra : '');
  return words.charAt(0).toUpperCase() + words.slice(1);
}

// Group rounds: broad groups across families, between a habitat (easy) and a family (harder). Each bird's word is the
// kind of bird it is, as in a habitat round. Who's in: by order, family, or a trait
const FLYWAY_GROUPS_ = [
  { key: 'raptors', span: 'BIRDSOFPREY', clue: 'Hooked bills and sharp talons', has: sp => ['Accipitriformes', 'Falconiformes', 'Strigiformes', 'Cathartiformes'].includes(sp.order) },
  { key: 'ocean', span: 'OCEANBIRDS', clue: 'Home is the open sea', has: (sp, t, fits) => !!t && t.habitat === 'Sea' && fits(sp, 'Sea') },
  { key: 'flightless', span: 'FLIGHTLESS', clue: 'Feet firmly on the ground', has: (sp, t) => !!t && !!t.flightless },
  { key: 'waterfowl', span: 'WATERFOWL', clue: 'Webbed feet and flat bills', has: sp => sp.order === 'Anseriformes' },
  { key: 'gamebirds', span: 'GAMEBIRDS', clue: 'Plump, quick to run, slow to fly', has: sp => sp.order === 'Galliformes' },
  { key: 'waders', span: 'WADERS', clue: 'Long legs at the water\'s edge',
    has: sp => ['Scolopacidae', 'Charadriidae', 'Recurvirostridae', 'Haematopodidae', 'Burhinidae', 'Jacanidae', 'Glareolidae', 'Rostratulidae'].includes(sp.family) },
  { key: 'songbirds', span: 'SONGBIRDS', clue: 'The dawn chorus', has: sp => sp.order === 'Passeriformes' },
];
const FLYWAY_GROUP_ORDER_ = ['raptors', 'waterfowl', 'ocean', 'waders', 'flightless', 'gamebirds', 'songbirds'];

// Country rounds: the country crosses the board, and its birds are the kinds most special to it (the smallest world
// ranges among the species recorded there, from eBird). The clue can't name it, so each has its own. Names of 6 to 11 letters
const FLYWAY_COUNTRIES_ = [
  ['AU', 'AUSTRALIA', 'Down under'], ['MG', 'MADAGASCAR', 'Island of lemurs and baobabs'], ['IS', 'ICELAND', 'Fire and ice'],
  ['NZ', 'NEWZEALAND', 'Land of the long white cloud'], ['CR', 'COSTARICA', 'Pura vida, between two oceans'], ['BR', 'BRAZIL', 'Carnival and the Amazon'],
  ['ZA', 'SOUTHAFRICA', 'Where two oceans meet at the Cape'], ['CA', 'CANADA', 'Maple leaves and northern lights'], ['MX', 'MEXICO', 'Ancient pyramids and spicy food'],
  ['TH', 'THAILAND', 'The land of smiles'], ['GB', 'BRITAIN', 'Tea, rain and red post boxes'],
  ['EC', 'ECUADOR', 'On the line of the equator'], ['CO', 'COLOMBIA', 'The most bird species on Earth'], ['NO', 'NORWAY', 'Fjords and midnight sun'],
  ['IE', 'IRELAND', 'The Emerald Isle'], ['TZ', 'TANZANIA', 'Kilimanjaro and the Serengeti'], ['ID', 'INDONESIA', 'Seventeen thousand islands'],
  ['PH', 'PHILIPPINES', 'Over seven thousand islands, and the jeepney'], ['MY', 'MALAYSIA', 'Borneo\'s rainforest and the Petronas towers'],
  ['AR', 'ARGENTINA', 'Tango and the pampas'], ['MA', 'MOROCCO', 'Souks, the Sahara and the Atlas'], ['UG', 'UGANDA', 'The pearl of Africa'],
  ['ET', 'ETHIOPIA', 'Coffee\'s homeland, high in the Horn of Africa'], ['BW', 'BOTSWANA', 'A delta that never reaches the sea'],
  ['NA', 'NAMIBIA', 'Red dunes and the Skeleton Coast'], ['FR', 'FRANCE', 'Croissants and the Camargue'], ['SE', 'SWEDEN', 'Flat-pack furniture and lakes'],
  ['FI', 'FINLAND', 'A thousand lakes and saunas'], ['PL', 'POLAND', 'Ancient forests and bison'], ['DE', 'GERMANY', 'Black Forest and the Rhine'],
  ['PT', 'PORTUGAL', 'Explorers\' harbours and custard tarts'], ['GR', 'GREECE', 'Islands, olives and old gods'], ['PA', 'PANAMA', 'A canal between two oceans'],
  ['BZ', 'BELIZE', 'A great barrier reef in the Caribbean'], ['GT', 'GUATEMALA', 'Volcanoes and the quetzal'], ['JM', 'JAMAICA', 'Reggae and the Blue Mountains'],
  ['BT', 'BHUTAN', 'Happiness, high in the Himalaya'], ['LK', 'SRILANKA', 'The teardrop of India'], ['VN', 'VIETNAM', 'Rice terraces and pho'],
  ['TW', 'TAIWAN', 'An island of high mountains'], ['MN', 'MONGOLIA', 'Endless steppe and nomads\' tents'], ['CM', 'CAMEROON', 'Africa in miniature'],
  ['VE', 'VENEZUELA', 'The world\'s highest waterfall'], ['BO', 'BOLIVIA', 'Salt flats high in the Andes'], ['HN', 'HONDURAS', 'Mayan ruins and cloud forest'],
  ['ZM', 'ZAMBIA', 'The smoke that thunders'], ['MW', 'MALAWI', 'The warm heart of Africa'], ['KH', 'CAMBODIA', 'Angkor\'s temples'],
  ['MM', 'MYANMAR', 'A thousand golden pagodas'], ['UY', 'URUGUAY', 'Mate tea and gentle beaches'], ['PY', 'PARAGUAY', 'Right in the heart of South America'],
].filter(c => c[1]);

/**
 * A country's theme, from the species eBird has recorded there (species numbers): the kinds of bird most special to
 * it (smallest world range first, from the trait data), one of each kind.
 */
function flywayCountryTheme_(country, species, checklist, traits) {
  const range = i => { const t = traits && traits.get(checklist.species[i].sci); return t && t.rangeSize > 0 ? t.rangeSize : Infinity; };
  const birds = [], used = new Set([country.span]);
  species.filter(i => checklist.species[i] && !checklist.species[i].extinct).sort((a, b) => range(a) - range(b) || a - b).forEach(i => {
    const word = flyLetters_(String(checklist.species[i].common).split(/\s+/).pop());
    if (word.length < 3 || word.length > 10 || used.has(word) || FLYWAY_DULL_.has(word) || country.span.includes(word)) return;
    used.add(word);
    birds.push({ i, word });
  });
  return { kind: 'country', key: country.code, span: country.span, clue: country.clue, birds };
}

/** Letters only, in capitals ("Eagle-Owl" → "EAGLEOWL"). */
const flyLetters_ = s => String(s || '').toUpperCase().replace(/[^A-Z]/g, '');

/**
 * A family's word for the board: the first plural noun in its English name ("Herons, Egrets, and Bitterns" → HERONS,
 * "African and New World Parrots" → PARROTS, "Tyrant Flycatchers" → FLYCATCHERS). Not a later one: "Gulls, Terns,
 * and Skimmers" is GULLS (too short for the board, so that family sits out), never SKIMMERS.
 */
// Where AviList's name leads with the lesser-known birds: the word people would know ('' to leave the family out:
// GULLS and TERNS are too short to cross the board, and SKIMMERS would only puzzle)
const FLYWAY_SPAN_FOR_ = { 'Snowfinches and Old World Sparrows': 'SPARROWS', 'Skimmers, Noddies, Terns, and Gulls': '' };
function familySpan_(familyEn) {
  if (familyEn in FLYWAY_SPAN_FOR_) return FLYWAY_SPAN_FOR_[familyEn];
  const words = String(familyEn || '').replace(/,/g, ' ').split(/\s+/).filter(w => w && !/^(and|allies|the|of)$/i.test(w));
  const noun = words.find(w => /[a-z]s$/i.test(w) && !/ss$/i.test(w)) || words[words.length - 1] || '';
  return flyLetters_(noun);
}

// The order boards come in, day by day: well-known families first (the ones most birders could name a few of), then
// the rest by how widespread their birds are; habitats from the familiar to the less so. Families alternate with habitats
const FLYWAY_FAMILY_ORDER_ = ['Ardeidae', 'Falconidae', 'Alcedinidae', 'Picidae', 'Hirundinidae', 'Psittaculidae', 'Spheniscidae', 'Ramphastidae',
  'Cuculidae', 'Gruidae', 'Ciconiidae', 'Turdidae', 'Fringillidae', 'Scolopacidae', 'Charadriidae', 'Phalacrocoracidae', 'Diomedeidae', 'Bucerotidae',
  'Apodidae', 'Sittidae', 'Laniidae', 'Meropidae', 'Podicipedidae', 'Threskiornithidae', 'Cacatuidae', 'Phasianidae', 'Motacillidae', 'Emberizidae',
  'Passeridae', 'Psittacidae', 'Ploceidae', 'Caprimulgidae', 'Oriolidae', 'Sulidae', 'Procellariidae', 'Coraciidae', 'Trogonidae', 'Otididae',
  'Meliphagidae', 'Ptilonorhynchidae', 'Icteridae', 'Cardinalidae', 'Regulidae', 'Pycnonotidae', 'Thraupidae', 'Musophagidae', 'Pteroclidae',
  'Dicruridae', 'Rhipiduridae', 'Megapodiidae', 'Tinamidae', 'Capitonidae', 'Momotidae', 'Pittidae', 'Pipridae', 'Cotingidae'];
// The day Flyway goes live: its first board (a habitat), and the start of the archive. Change it to the launch day,
// and the boards still begin with a habitat
const FLYWAY_FIRST = '2026-11-30';
const FLYWAY_HABITAT_ORDER_ = ['Forest', 'Wetland', 'Coastal', 'Grassland', 'Woodland', 'Sea', 'Desert', 'Savanna', 'Riparian', 'Shrub', 'Plains', 'Rocky'];

/**
 * The theme for a day, in a four-day round from the first board, easy to hard and then somewhere new: a habitat, a
 * group (birds of prey, waterfowl…), a family, then a country. Each list in its order above, round again once it's
 * through them all. A day before the first gets the first board. A country day gives { kind: 'country', code, span,
 * clue } without birds: its species come from eBird, then flywayCountryTheme_ makes the theme.
 * @return {?Object} a theme from flywayThemes_, or a country to fetch
 */
const FLYWAY_ROUND_ = ['habitat', 'group', 'family', 'country'];
function flywayDayTheme_(themes, first, day) {
  const n = Math.max(0, Math.round((new Date(day + 'T12:00:00') - new Date(first + 'T12:00:00')) / 86400000));
  const kind = FLYWAY_ROUND_[n % 4], k = Math.floor(n / 4);
  if (kind === 'country') { const [code, span, clue] = FLYWAY_COUNTRIES_[k % FLYWAY_COUNTRIES_.length]; return { kind, code, span, clue }; }
  const order = { habitat: FLYWAY_HABITAT_ORDER_, group: FLYWAY_GROUP_ORDER_, family: FLYWAY_FAMILY_ORDER_ }[kind];
  const list = themes.filter(t => t.kind === kind).sort((a, b) => {
    const ia = order.indexOf(a.key), ib = order.indexOf(b.key);
    return (ia < 0 ? 1e6 : ia) - (ib < 0 ? 1e6 : ib) || b.birds.length - a.birds.length || a.key.localeCompare(b.key);
  });
  return list.length ? list[k % list.length] : themes[0] || null;
}

/**
 * Every theme a board can be about. A family's flock words are what tells its birds apart ("Barn", "Tawny"); a
 * habitat's are what each bird is ("Jay", "Nuthatch"). Only themes whose flyway fits across the board (6 to 11
 * letters), with enough birds to choose from.
 * @param {Object} checklist  loadChecklist_
 * @param {?Map} traits  unpackTraits_ (for habitats; without it, families only)
 * @return {Array<{kind:'family'|'habitat', key:string, span:string, clue:string, birds:Array<{i:number, word:string}>}>}
 */
function flywayThemes_(checklist, traits) {
  const themes = [];
  // Birds the most people know come first: the widest-ranging (by AviList's regions)
  const reach = sp => sp.regions.length + (sp.visits || []).length;
  const living = checklist.species.filter(sp => !sp.extinct).sort((a, b) => reach(b) - reach(a) || a.i - b.i);
  // Families
  const byFamily = new Map();
  living.forEach(sp => { const f = byFamily.get(sp.family) || []; f.push(sp); byFamily.set(sp.family, f); });
  byFamily.forEach((list, family) => {
    const span = familySpan_(list[0].familyEn);
    if (span.length < 6 || span.length > 11) return;
    const birds = [], used = new Set([span]);
    list.forEach(sp => {
      // Not "Red-legged" or "White-tailed": words ending -ED describe a part of the bird, not which bird it is
      const word = String(sp.common).split(/[\s-]+/).map(flyLetters_)
        .find(w => w.length >= 3 && w.length <= 10 && !/ED$/.test(w) && !FLYWAY_DULL_.has(w) && !used.has(w) && !span.includes(w) && !w.includes(span.replace(/S$/, '')));
      if (word) { used.add(word); birds.push({ i: sp.i, word }); }
    });
    // Where it lives, for the clue: a region where at least a tenth of the family breeds (not the odd one in French Guiana)
    const count = new Map();
    list.forEach(sp => sp.regions.forEach(r => count.set(r, (count.get(r) || 0) + 1)));
    const regions = [...count].filter(([r, n]) => r !== 'Worldwide' && r !== 'Oceans' && n >= Math.max(1, list.length / 10)).sort((a, b) => b[1] - a[1]).map(([r]) => r);
    const clue = familyClue_(list, traits) || 'One family' + (regions.length && regions.length <= 3 ? ', at home in ' + regions.join(' and ').replace(/ and (?=.* and )/, ', ') : '');
    if (birds.length >= 6) themes.push({ kind: 'family', key: family, span, clue, birds });
  });
  // A bird only counts for a habitat if at least a fifth of its family lives there too: the trait data puts Greenshank
  // in forest (it nests in boreal bogs), but hardly any sandpipers are forest birds, so it stays out of forest rounds
  const familyShare = new Map();                                   // family -> habitat -> share of its birds
  if (traits && traits.size) byFamily.forEach((list, family) => {
    const n = new Map();
    let total = 0;
    list.forEach(sp => { const t = traits.get(sp.sci); if (t && t.habitat) { total++; n.set(t.habitat, (n.get(t.habitat) || 0) + 1); } });
    familyShare.set(family, new Map([...n].map(([h, k]) => [h, k / total])));
  });
  const fitsHabitat = (sp, h) => { const share = familyShare.get(sp.family); return !share || (share.get(h) || 0) >= 0.2; };
  // Groups: what each bird is (the last word of its name), one of each kind, the best-known first
  FLYWAY_GROUPS_.forEach(g => {
    const birds = [], used = new Set([g.span]);
    living.forEach(sp => {
      if (!g.has(sp, traits && traits.get(sp.sci), fitsHabitat)) return;
      const word = flyLetters_(String(sp.common).split(/\s+/).pop());
      if (word.length < 3 || word.length > 10 || used.has(word) || FLYWAY_DULL_.has(word) || g.span.includes(word)) return;
      used.add(word);
      birds.push({ i: sp.i, word });
    });
    if (birds.length >= 6) themes.push({ kind: 'group', key: g.key, span: g.span, clue: g.clue, birds });
  });
  if (traits && traits.size) {
    Object.keys(FLYWAY_HABITATS_).forEach(h => {
      const [span, clue] = FLYWAY_HABITATS_[h], birds = [], used = new Set([span]);
      living.forEach(sp => {
        const t = traits.get(sp.sci);
        if (!t || t.habitat !== h || !fitsHabitat(sp, h)) return;              // (Greenshank isn't a forest bird)
        // The last word, hyphen and all: "Bee-eater" is BEEEATER, never just EATER
        const word = flyLetters_(String(sp.common).split(/\s+/).pop());
        if (word.length < 3 || word.length > 10 || used.has(word) || FLYWAY_DULL_.has(word) || span.includes(word)) return;
        used.add(word);
        birds.push({ i: sp.i, word });
      });
      if (birds.length >= 6 && span.length >= 6) themes.push({ kind: 'habitat', key: h, span, clue, birds });
    });
  }
  return themes;
}

/**
 * Birds whose words, with the flyway, fill the board exactly: 4 to 8 of them, from the best-known first (the
 * order given), shuffled a little by rnd so the same theme isn't always the same flock. null if none fit.
 */
function pickFlock_(birds, total, rnd) {
  const pool = birds.slice(0, 40).map((b, k) => ({ b, key: k + rnd() * 12 })).sort((x, y) => x.key - y.key).map(x => x.b);
  const pick = [];
  let tries = 0;
  const go = (from, left) => {
    if (++tries > 20000) return false;
    if (left === 0) return pick.length >= 4;
    if (pick.length >= 8) return false;
    for (let k = from; k < pool.length; k++) {
      const w = pool[k].word.length;
      if (w > left || (left - w > 0 && left - w < 3)) continue;           // never leave a gap too short for a word
      pick.push(pool[k]);
      if (go(k + 1, left - w)) return true;
      pick.pop();
    }
    return false;
  };
  return go(0, total) ? pick.slice() : null;
}

/**
 * One path through every square of the board, each step to one of the eight neighbours, never crossing itself on a
 * diagonal (two diagonals through the same four squares would make words ambiguous to trace). Random, from rnd;
 * Warnsdorff's rule (go where there are fewest ways on) keeps it from painting itself into a corner. null if stuck.
 * @return {?Array<[number, number]>} [row, column] for each square, in order
 */
function boardPath_(rnd, rows, cols) {
  rows = rows || FLYWAY_ROWS; cols = cols || FLYWAY_COLS;
  const seen = Array.from({ length: rows }, () => Array(cols).fill(false)), diag = new Set(), path = [];
  const steps = [[-1, -1], [-1, 0], [-1, 1], [0, -1], [0, 1], [1, -1], [1, 0], [1, 1]];
  const inside = (r, c) => r >= 0 && r < rows && c >= 0 && c < cols;
  // A diagonal step from (r,c) to (r+dr,c+dc) crosses the other diagonal of the same 2x2 square
  const crossKey = (r, c, dr, dc) => { const r0 = Math.min(r, r + dr), c0 = Math.min(c, c + dc); return r0 + ',' + c0 + (dr === dc ? '\\' : '/'); };
  const otherKey = (r, c, dr, dc) => { const r0 = Math.min(r, r + dr), c0 = Math.min(c, c + dc); return r0 + ',' + c0 + (dr === dc ? '/' : '\\'); };
  const can = (r, c, dr, dc) => inside(r + dr, c + dc) && !seen[r + dr][c + dc] && (!dr || !dc || !diag.has(otherKey(r, c, dr, dc)));
  const onward = (r, c) => steps.filter(([dr, dc]) => can(r, c, dr, dc)).length;
  let budget = 4000;
  const go = (r, c) => {
    if (path.length === rows * cols) return true;
    if (--budget < 0) return false;
    const next = steps.filter(([dr, dc]) => can(r, c, dr, dc))
      .map(([dr, dc]) => { seen[r + dr][c + dc] = true; const n = onward(r + dr, c + dc); seen[r + dr][c + dc] = false; return { dr, dc, n, t: rnd() }; })
      .sort((a, b) => a.n - b.n || a.t - b.t);
    for (const s of next) {
      const nr = r + s.dr, nc = c + s.dc, key = s.dr && s.dc ? crossKey(r, c, s.dr, s.dc) : '';
      seen[nr][nc] = true; path.push([nr, nc]); if (key) diag.add(key);
      if (go(nr, nc)) return true;
      seen[nr][nc] = false; path.pop(); if (key) diag.delete(key);
    }
    return false;
  };
  const r0 = Math.floor(rnd() * rows), c0 = Math.floor(rnd() * cols);
  seen[r0][c0] = true; path.push([r0, c0]);
  return go(r0, c0) ? path : null;
}

/** Does a word's path touch two opposite sides of the board (left and right, or top and bottom)? */
const spansBoard_ = cells => (cells.some(([, c]) => c === 0) && cells.some(([, c]) => c === FLYWAY_COLS - 1)) ||
  (cells.some(([r]) => r === 0) && cells.some(([r]) => r === FLYWAY_ROWS - 1));

/**
 * The day's board. themes: flywayThemes_; kind: 'family' or 'habitat' (or '' for either); rnd: a seeded random
 * number function, so the same seed always gives the same board.
 * @return {?{kind, key, span, clue, grid:string[][], words: Array<{word, i:?number, span:boolean, cells:Array<[number, number]>}>}}
 */
function flywayPuzzle_(themes, kind, rnd) {
  const choices = themes.filter(t => !kind || t.kind === kind);
  if (!choices.length) return null;
  const start = Math.floor(rnd() * choices.length);
  for (let n = 0; n < choices.length; n++) {
    const theme = choices[(start + n) % choices.length];
    for (let attempt = 0; attempt < 6; attempt++) {
      const flock = pickFlock_(theme.birds, FLYWAY_CELLS - theme.span.length, rnd);
      if (!flock) break;                                             // this theme can't fill a board: the next one
      const path = boardPath_(rnd);
      if (!path) continue;
      // An order for the words along the path that puts the flyway edge to edge
      const words = flock.map(b => ({ word: b.word, i: b.i, span: false })).concat([{ word: theme.span, i: null, span: true }]);
      for (let order = 0; order < 40; order++) {
        const seq = words.map(w => ({ w, k: rnd() })).sort((a, b) => a.k - b.k).map(x => x.w);
        let at = 0;
        const placed = seq.map(w => { const cells = path.slice(at, at + w.word.length); at += w.word.length; return Object.assign({}, w, { cells }); });
        if (!spansBoard_(placed.find(w => w.span).cells)) continue;
        const grid = Array.from({ length: FLYWAY_ROWS }, () => Array(FLYWAY_COLS).fill(''));
        placed.forEach(w => w.cells.forEach(([r, c], k) => { grid[r][c] = w.word[k]; }));
        return { kind: theme.kind, key: theme.key, span: theme.span, clue: theme.clue, grid, words: placed };
      }
    }
  }
  return null;
}

/**
 * Checks a board is fair: every square used by exactly one word, each word's letters in neighbouring squares in
 * order, no two diagonals crossing, and the flyway touching opposite sides. '' if it's good, else what's wrong.
 */
function flywayProblem_(p) {
  if (!p) return 'no board';
  const used = new Map(), diags = new Set();
  for (const w of p.words) {
    for (let k = 0; k < w.cells.length; k++) {
      const [r, c] = w.cells[k];
      if (r < 0 || r >= FLYWAY_ROWS || c < 0 || c >= FLYWAY_COLS) return 'a square off the board';
      if (used.has(r + ',' + c)) return 'a square used twice';
      used.set(r + ',' + c, w.word);
      if (p.grid[r][c] !== w.word[k]) return 'a letter that isn\'t its word\'s';
      if (k) {
        const [pr, pc] = w.cells[k - 1], dr = r - pr, dc = c - pc;
        if (Math.abs(dr) > 1 || Math.abs(dc) > 1 || (!dr && !dc)) return 'a word whose letters aren\'t neighbours';
        if (dr && dc) diags.add({ r0: Math.min(r, pr), c0: Math.min(c, pc), d: dr === dc ? '\\' : '/' });
      }
    }
    if (w.cells.length !== w.word.length) return 'a word without a square for each letter';
  }
  if (used.size !== FLYWAY_CELLS) return 'empty squares';
  const keys = new Set([...diags].map(d => d.r0 + ',' + d.c0 + d.d));
  if ([...diags].some(d => keys.has(d.r0 + ',' + d.c0 + (d.d === '\\' ? '/' : '\\')))) return 'two diagonals crossing';
  const span = p.words.filter(w => w.span);
  if (span.length !== 1 || !spansBoard_(span[0].cells)) return 'a flyway that doesn\'t cross the board';
  return '';
}

/**
 * What a traced path finds. A word counts when it's spelt from its first letter (never backwards) using exactly its
 * own squares: by any route through them, so where a word has two of the same letter ("OO") either order is fine.
 * 'backwards' if it's a word's squares spelling it the wrong way round, 'elsewhere' if it spells a word along
 * other squares, or null.
 * @param {Array<[number, number]>} cells  the squares traced, in order
 */
function flywayFind_(p, cells) {
  const set = cs => cs.map(([r, c]) => r + ',' + c).sort().join(' ');
  const traced = set(cells), letters = cells.map(([r, c]) => p.grid[r][c]).join('');
  const mine = p.words.find(w => w.cells.length === cells.length && set(w.cells) === traced);
  if (mine && letters === mine.word) return mine;
  if (mine && letters.split('').reverse().join('') === mine.word) return 'backwards';
  return p.words.some(w => w.word === letters) ? 'elsewhere' : null;
}

/**
 * Today's results with friends, ranked: fewest hints first, and only then the quickest, so finishing with fewer
 * hints always beats being faster with more. Equal hints and time share a place.
 * @param {Array<{code, seconds:number, hints:number}>} results
 * @return {Array<{code, seconds, hints, place:number}>}
 */
function flywayRank_(results) {
  const sorted = (results || []).slice().sort((a, b) => a.hints - b.hints || a.seconds - b.seconds);
  let place = 0;
  return sorted.map((r, k) => {
    if (!k || r.hints !== sorted[k - 1].hints || r.seconds !== sorted[k - 1].seconds) place = k + 1;
    return Object.assign({}, r, { place });
  });
}

/**
 * The next hint. Hints come in two steps for a word: first its first letter (half a hint), then the whole word
 * outlined (another half). A word half-hinted is finished first; then a new bird; the flyway last.
 * @param {Set<number>} found  @param {Object<number, 1|2>} levels  how far each word has been hinted
 * @return {?{k:number, level:1|2}}
 */
function flywayHint_(p, found, levels) {
  const open = k => !found.has(k);
  const half = p.words.findIndex((w, k) => open(k) && levels[k] === 1);
  if (half >= 0) return { k: half, level: 2 };
  const bird = p.words.findIndex((w, k) => !w.span && open(k) && !levels[k]);
  if (bird >= 0) return { k: bird, level: 1 };
  const span = p.words.findIndex((w, k) => w.span && open(k) && !levels[k]);
  return span >= 0 ? { k: span, level: 1 } : null;
}

/** Hints counted in halves, in words: 0 "no hints", 1 "½ hint", 3 "1½ hints". */
function flywayHintsText_(halves) {
  if (!halves) return 'no hints';
  const whole = Math.floor(halves / 2), frac = halves % 2 ? '½' : '';
  return (whole ? whole : '') + frac + (halves === 2 ? ' hint' : halves === 1 ? ' hint' : ' hints');
}

/**
 * A finished board as a line of squares, in the order the words were found, to send to friends without giving the
 * answers away: 🟩 a bird found without a hint, 🟨 one with, ⭐ the flyway found without a hint, 🟡 with.
 */
function flywayPattern_(p, order, levels, revealed) {
  const given = new Set(revealed || []);                         // words shown by "I give up": ⬜
  return order.map(k => (given.has(k) ? '⬜' : p.words[k].span ? (levels[k] ? '🟡' : '⭐') : (levels[k] ? '🟨' : '🟩'))).join('');
}

/** Every board before today, back to the first: ISO days, newest first. */
function flywayArchive_(first, today) {
  const out = [], d = new Date(first + 'T12:00:00'), end = new Date(today + 'T12:00:00');
  for (; d < end; d.setDate(d.getDate() + 1)) out.push(d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'));
  return out.reverse();
}

if (typeof module !== 'undefined') module.exports = { FLYWAY_COUNTRIES_, flywayCountryTheme_, FLYWAY_FIRST, flywayDayTheme_, familyClue_, flywayHint_, flywayHintsText_, flywayPattern_, flywayArchive_, flywayRank_, flywayThemes_, pickFlock_, boardPath_, flywayPuzzle_, flywayProblem_, flywayFind_, familySpan_, FLYWAY_HABITATS_ };
