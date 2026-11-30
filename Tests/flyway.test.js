// Tests for Flyway, the daily bird word-search (docs/js/flyway.js): thousands of boards, each checked fair.
// Run with:   node --test

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const ctx = vm.createContext({});
for (const f of ['LifeList.gs', 'NameFixesAssistant.gs', 'docs/js/dashboard-data.js', 'docs/js/flyway.js']) {
  vm.runInContext(fs.readFileSync(path.join(__dirname, '..', f), 'utf8'), ctx, { filename: f });
}
const run = e => vm.runInContext(e, ctx);
const read = f => JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'docs/data', f), 'utf8'));
ctx.CL = run('loadChecklist_')(read('avilist.json'));
ctx.TR = run('unpackTraits_')(read('traits.json'));
// A seeded random number function (the page uses its own), so a seed always gives the same board
ctx.rng = text => { let h = 2166136261; for (const ch of text) h = Math.imul(h ^ ch.charCodeAt(0), 16777619) >>> 0;
  return () => { h = Math.imul(h ^ (h >>> 15), 2246822507) >>> 0; h = Math.imul(h ^ (h >>> 13), 3266489909) >>> 0; return ((h ^= h >>> 16) >>> 0) / 4294967296; }; };
const themes = run('flywayThemes_(CL, TR)');
ctx.THEMES = themes;

test('themes: families and habitats, each with a flyway that fits across the board and plenty of birds', () => {
  const fam = themes.filter(t => t.kind === 'family'), hab = themes.filter(t => t.kind === 'habitat');
  assert.ok(fam.length >= 100, fam.length + ' families');
  assert.ok(hab.length >= 8, hab.length + ' habitats');
  assert.ok(themes.every(t => t.span.length >= 6 && t.span.length <= 11 && /^[A-Z]+$/.test(t.span)));
  assert.ok(themes.every(t => t.birds.length >= 6 && t.birds.every(b => /^[A-Z]{3,10}$/.test(b.word))));
  assert.ok(themes.every(t => new Set(t.birds.map(b => b.word)).size === t.birds.length), 'no word twice in a theme');
  const herons = themes.find(t => t.key === 'Ardeidae');
  assert.equal(herons.span, 'HERONS');
  assert.ok(!herons.birds.some(b => ['GREAT', 'LITTLE', 'COMMON', 'HERON'].includes(b.word)));    // dull words left out
  assert.equal(themes.find(t => t.key === 'Forest').span, 'FOREST');
  assert.ok(!themes.filter(t => t.kind === 'habitat').some(t => t.birds.some(b => b.word === 'EATER')), 'a bee-eater is BEEEATER, not EATER');
  assert.equal(run('familySpan_("Herons, Egrets, and Bitterns")'), 'HERONS');
  assert.equal(run('familySpan_("Tyrant Flycatchers and allies")'), 'FLYCATCHERS');
  assert.equal(run('familySpan_("African and New World Parrots")'), 'PARROTS');            // the noun, not "African"
  assert.equal(run('familySpan_("Snowfinches and Old World Sparrows")'), 'SPARROWS');
  assert.ok(!themes.some(t => t.key === 'Laridae'), 'gulls sit out (GULLS is too short, SKIMMERS would puzzle)');
});

test('boards: 3,000 of them, every one fair (every square used once, words through neighbours, no crossed diagonals, the flyway edge to edge)', () => {
  let made = 0, none = 0;
  const started = Date.now();
  for (let k = 0; k < 3000; k++) {
    const p = run('flywayPuzzle_(THEMES, ' + JSON.stringify(k % 2 ? 'family' : 'habitat') + ', rng("flyway ' + k + '"))');
    if (!p) { none++; continue; }
    made++;
    assert.equal(run('flywayProblem_')(p), '', 'board ' + k + ' (' + p.span + ')');
    assert.ok(p.words.length >= 5 && p.words.length <= 9);
    assert.equal(p.words.reduce((n, w) => n + w.word.length, 0), 48);
  }
  assert.equal(none, 0, 'every seed made a board');
  assert.ok((Date.now() - started) / made < 30, 'quick enough to make in the browser: ' + ((Date.now() - started) / made).toFixed(1) + ' ms a board');
});

test('the same seed gives the same board; another seed, another', () => {
  const a = JSON.stringify(run('flywayPuzzle_(THEMES, "family", rng("flyway 2026-11-30"))'));
  assert.equal(JSON.stringify(run('flywayPuzzle_(THEMES, "family", rng("flyway 2026-11-30"))')), a);
  assert.notEqual(JSON.stringify(run('flywayPuzzle_(THEMES, "family", rng("flyway 2026-12-01"))')), a);
});

test('finding a word: forwards only, by any route through its own squares; backwards is said so; its letters along other squares are "elsewhere"', () => {
  const p = run('flywayPuzzle_(THEMES, "family", rng("find"))');
  ctx.P = p;
  const w = p.words[0];
  assert.equal(run('flywayFind_(P, ' + JSON.stringify(w.cells) + ')').word, w.word);
  const back = run('flywayFind_(P, ' + JSON.stringify(w.cells.slice().reverse()) + ')');
  assert.ok(back === 'backwards' || (back && back.word === w.word && w.word === w.word.split('').reverse().join('')), 'never backwards');
  assert.equal(run('flywayFind_(P, ' + JSON.stringify(w.cells.slice(0, 2)) + ')'), null);
  // A made-up board where a word's letters also lie elsewhere
  // Two of the same letter: either route through them counts, as long as it reads forwards from the first letter
  ctx.Q = { grid: [['R', 'O'], ['O', 'K']], words: [{ word: 'ROOK', cells: [[0, 0], [0, 1], [1, 0], [1, 1]] }] };
  assert.equal(run('flywayFind_(Q, [[0, 0], [1, 0], [0, 1], [1, 1]])').word, 'ROOK');
  assert.equal(run('flywayFind_(Q, [[1, 1], [0, 1], [1, 0], [0, 0]])'), 'backwards');
  assert.equal(run('flywayFind_(Q, [[0, 0], [0, 1], [1, 1], [1, 0]])'), null);                // its squares, but spelling ROKO
});

test('the checker catches an unfair board', () => {
  const p = JSON.parse(JSON.stringify(run('flywayPuzzle_(THEMES, "habitat", rng("bad"))')));
  const broken = JSON.parse(JSON.stringify(p));
  broken.words[0].cells[1] = broken.words[0].cells[0];
  assert.notEqual(run('flywayProblem_')(broken), '');
  const noSpan = JSON.parse(JSON.stringify(p));
  noSpan.words.find(w => w.span).span = false;
  assert.match(run('flywayProblem_')(noSpan), /flyway/);
});

test('the board with friends: fewer hints always beat a quicker time with more hints; equal results share a place', () => {
  const r = JSON.parse(JSON.stringify(run('flywayRank_([{ code: "A", seconds: 90, hints: 2 }, { code: "B", seconds: 400, hints: 0 }, { code: "C", seconds: 120, hints: 0 }, { code: "D", seconds: 120, hints: 0 }, { code: "E", seconds: 30, hints: 5 }])')));
  assert.deepEqual(r.map(x => [x.code, x.place]), [['C', 1], ['D', 1], ['B', 3], ['A', 4], ['E', 5]]);
  assert.deepEqual(JSON.parse(JSON.stringify(run('flywayRank_([])'))), []);
});

test('graduated hints: a word\'s first letter, then all of it; a half-hinted word first, then a new bird, the flyway last', () => {
  ctx.HP = { words: [{ word: 'BARN', span: false }, { word: 'TAWNY', span: false }, { word: 'OWLETS', span: true }] };
  const hint = (found, levels) => JSON.parse(JSON.stringify(run('flywayHint_(HP, new Set(' + JSON.stringify(found) + '), ' + JSON.stringify(levels) + ')')));
  assert.deepEqual(hint([], {}), { k: 0, level: 1 });
  assert.deepEqual(hint([], { 0: 1 }), { k: 0, level: 2 });                // finish the word you've started
  assert.deepEqual(hint([], { 0: 2 }), { k: 1, level: 1 });
  assert.deepEqual(hint([0, 1], { 0: 2 }), { k: 2, level: 1 });           // the flyway last
  assert.equal(run('flywayHint_(HP, new Set([0, 1, 2]), {})'), null);
  assert.deepEqual([0, 1, 2, 3, 4].map(n => run('flywayHintsText_(' + n + ')')), ['no hints', '½ hint', '1 hint', '1½ hints', '2 hints']);
});

test('the result as squares, in the order found: green or yellow birds, a star for the flyway', () => {
  ctx.HP = { words: [{ word: 'BARN', span: false }, { word: 'TAWNY', span: false }, { word: 'OWLETS', span: true }] };
  assert.equal(run('flywayPattern_(HP, [1, 2, 0], { 0: 1 })'), '🟩⭐🟨');
  assert.equal(run('flywayPattern_(HP, [2], { 2: 2 })'), '🟡');
  assert.equal(run('flywayPattern_(HP, [0, 1, 2], {}, [1, 2])'), '🟩⬜⬜');                   // given away by "I give up"
});

test('the archive: every board before today, back to the first, newest first', () => {
  assert.deepEqual(JSON.parse(JSON.stringify(run('flywayArchive_("2026-11-28", "2026-12-01")'))), ['2026-11-30', '2026-11-29', '2026-11-28']);
  assert.deepEqual(JSON.parse(JSON.stringify(run('flywayArchive_("2026-12-01", "2026-12-01")'))), []);
});

test('family clues: what most of the family shares (diet, habitat, nest, flying, size), not a list of regions', () => {
  const clue = key => themes.find(t => t.key === key).clue;
  assert.equal(clue('Picidae'), 'Insect-eaters of the forest, nesting in tree holes');
  assert.ok(themes.some(t => /^Tiny /.test(t.clue)), 'a tiny family somewhere');
  const generic = themes.filter(t => t.kind === 'family' && /^One family/.test(t.clue)).length;
  assert.ok(generic < themes.filter(t => t.kind === 'family').length * 0.15, generic + ' families still with the plain clue');
  assert.equal(run('familyClue_([], TR)'), '');
});

test('the daily order: a four-day round of habitat, group, family and country, the easiest first', () => {
  const day = d => run('flywayDayTheme_(THEMES, "2026-11-23", "' + d + '")');
  assert.deepEqual(['2026-11-23', '2026-11-24', '2026-11-25', '2026-11-26', '2026-11-27', '2026-11-28', '2026-11-29'].map(d => day(d).span),
    ['FOREST', 'BIRDSOFPREY', 'HERONS', 'AUSTRALIA', 'WETLAND', 'WATERFOWL', 'FALCONS']);
  assert.deepEqual(JSON.parse(JSON.stringify(day('2026-11-26'))), { kind: 'country', code: 'AU', span: 'AUSTRALIA', clue: 'Down under' });   // birds from eBird, later
  assert.equal(day('2026-11-01').span, 'FOREST');                                          // before the first: the first board
  assert.equal(run('flywayDayTheme_(THEMES, FLYWAY_FIRST, FLYWAY_FIRST)').kind, 'habitat');  // launch day is a habitat
  assert.ok(run('FLYWAY_COUNTRIES_').every(c => /^[A-Z]{6,11}$/.test(c[1]) && /^[A-Z]{2}$/.test(c[0]) && c[2]), 'every country fits the board, with a clue');
  // Every family comes round before any repeats
  const fams = themes.filter(t => t.kind === 'family').length, seen = new Set();
  const famDay = k => { const d = new Date('2026-11-25T12:00:00'); d.setDate(d.getDate() + 4 * k); return d.toISOString().slice(0, 10); };
  for (let k = 0; k < fams; k++) seen.add(day(famDay(k)).key);
  assert.equal(seen.size, fams);
  // Niche families come late
  const at = key => { for (let k = 0; k < fams; k++) if (day(famDay(k)).key === key) return k; return -1; };
  assert.ok(at('Indicatoridae') > 50 && at('Thamnophilidae') > 50, 'honeyguides and antbirds aren\'t early');
});

test('group rounds: birds of prey, ocean birds, flightless, waterfowl, gamebirds, waders and songbirds, each a kind of bird', () => {
  const g = key => themes.find(t => t.kind === 'group' && t.key === key);
  assert.deepEqual(['raptors', 'ocean', 'flightless', 'waterfowl', 'gamebirds', 'waders', 'songbirds'].map(k => g(k) && g(k).span),
    ['BIRDSOFPREY', 'OCEANBIRDS', 'FLIGHTLESS', 'WATERFOWL', 'GAMEBIRDS', 'WADERS', 'SONGBIRDS']);
  assert.ok(['EAGLE', 'OSPREY', 'KESTREL'].every(w => g('raptors').birds.some(b => b.word === w)));
  assert.ok(['EMU', 'KIWI', 'OSTRICH'].every(w => g('flightless').birds.some(b => b.word === w)));
  // Boards for every group, all fair
  themes.filter(t => t.kind === 'group').forEach((t, k) => {
    ctx.G = [t];
    const p = run('flywayPuzzle_(G, "", rng("group ' + k + '"))');
    assert.equal(run('flywayProblem_')(p), '', t.span);
  });
});

test('country rounds: the kinds of bird most special to the country (smallest world ranges first), one of each', () => {
  // A made-up country list: a widespread bird and two with small ranges
  const sp = sci => run('CL').bySci.get(sci.toLowerCase());
  ctx.CS = [sp('Hirundo rustica'), sp('Nestor notabilis'), sp('Apteryx mantelli'), sp('Strigops habroptila'), sp('Prosthemadera novaeseelandiae'),
    sp('Anthornis melanura'), sp('Gerygone igata'), sp('Petroica australis'), sp('Rhipidura fuliginosa')].filter(i => i !== undefined);
  const t = JSON.parse(JSON.stringify(run('flywayCountryTheme_({ code: "NZ", span: "NEWZEALAND", clue: "x" }, CS, CL, TR)')));
  assert.equal(t.kind, 'country');
  assert.equal(t.birds[t.birds.length - 1].word, 'SWALLOW');                                 // the widespread one comes last
  assert.ok(t.birds.some(b => b.word === 'KEA'));
  assert.equal(new Set(t.birds.map(b => b.word)).size, t.birds.length);
});

test('habitat rounds: a bird counts only if its family isn\'t clearly at home elsewhere (Greenshank isn\'t a forest bird)', () => {
  const forest = themes.find(t => t.key === 'Forest');
  assert.ok(!forest.birds.some(b => b.word === 'GREENSHANK'));
  assert.ok(!forest.birds.some(b => run('CL').species[b.i].family === 'Scolopacidae'), 'no sandpipers in the forest');
  assert.ok(forest.birds.length >= 30);
});
