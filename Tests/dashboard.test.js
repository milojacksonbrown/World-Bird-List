// Tests for the web dashboard's calculations (docs/js/dashboard-data.js).
// Run with:   node --test

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const ctx = vm.createContext({});
for (const file of ['LifeList.gs', 'NameFixesAssistant.gs', 'docs/js/dashboard-data.js']) {
  vm.runInContext(fs.readFileSync(path.join(__dirname, '..', file), 'utf8'), ctx, { filename: file });
}
const run = expr => vm.runInContext(expr, ctx);
const plain = x => JSON.parse(JSON.stringify(x));
// (Arrays made inside the sandbox are compared after copying with Array.from,
//  because strict deepEqual also checks they come from the same JavaScript realm.)

// A made-up checklist in the same compact shape as docs/data/avilist.json
const REGIONS = ['Europe', 'Asia', 'Africa', 'N America', 'Middle America', 'S America', 'Australasia', 'Pacific Is.', 'Antarctic', 'Oceans', 'Worldwide'];
const bit = (...names) => names.reduce((b, n) => b | (1 << REGIONS.indexOf(n)), 0);
const DATA = {
  version: 'test', regions: REGIONS, orders: ['Pelecaniformes', 'Passeriformes', 'Accipitriformes', 'Columbiformes'],
  families: [['Ardeidae', 'Herons', 0], ['Corvidae', 'Crows', 1], ['Pandionidae', 'Osprey', 2], ['Columbidae', 'Pigeons', 3]],
  fields: ['sci', 'common', 'alt', 'family', 'iucn', 'code', 'regions', 'extinct'],
  species: [
    ['Ardea cinerea', 'Grey Heron', 'Gray Heron', 0, 'LC', 'graher1', bit('Europe', 'Asia', 'Africa'), 0],
    ['Ardea alba', 'Great Egret', '', 0, 'LC', 'greegr', bit('Europe', 'Africa', 'S America'), 0],
    ['Corvus corone', 'Carrion Crow', '', 1, 'LC', '', bit('Europe', 'Asia'), 0],
    ['Corvus corax', 'Common Raven', '', 1, 'LC', 'comrav', bit('Europe', 'N America'), 0],
    ['Pandion haliaetus', 'Osprey', '', 2, 'LC', 'osprey', bit('Worldwide'), 0],
    ['Streptopelia turtur', 'European Turtle Dove', '', 3, 'VU', 'eutdov', bit('Europe'), 0],
    ['Raphus cucullatus', 'Dodo', '', 3, 'EX', 'dodo1', bit('Africa'), 1],
  ],
};

const H = ['Submission ID', 'Common Name', 'Scientific Name', 'Count', 'State/Province', 'Location ID', 'Location', 'Latitude', 'Longitude', 'Date', 'Time'];
const row = (sub, common, sci, state, loc, date) => [sub, common, sci, '1', state, 'L' + loc, loc, '51.5', '-0.1', date, '08:00 AM'];
const ROWS = [H,
  row('S1', 'Gray Heron', 'Ardea cinerea', 'GB-ENG', 'Hyde Park', '2023-05-01'),
  row('S2', 'Gray Heron', 'Ardea cinerea', 'GB-ENG', 'Hyde Park', '2022-03-10'),      // earlier: this is the lifer
  row('S3', 'Osprey', 'Pandion haliaetus', 'ES-AN', 'Doñana', '2024-07-02'),
  row('S4', 'European Turtle Dove', 'Streptopelia turtur', 'ES-AN', 'Doñana', '2024-07-02'),
  row('S5', 'Hooded Crow', 'Corvus cornix', 'IE-D', 'Dublin', '2024-01-01'),          // not an AviList species
  row('S6', 'gull sp.', 'Larus sp.', 'GB-ENG', 'Hyde Park', '2024-01-01'),            // not countable
];

const build = fixes => {
  ctx.DATA = DATA; ctx.ROWS = ROWS; ctx.FIXES = fixes || new Map();
  return run('buildDashboard_(ROWS, loadChecklist_(DATA), FIXES)');
};

test('headline numbers count species, families, orders, countries and threatened species', () => {
  const d = build();
  assert.equal(d.totals.species, 3);                 // heron, osprey, turtle dove
  assert.equal(d.totals.worldSpecies, 6);            // the Dodo is extinct, so not counted
  assert.equal(d.totals.worldPct, 3 / 6);
  assert.equal(d.totals.families, 3);
  assert.equal(d.totals.orders, 3);
  assert.equal(d.totals.countries, 2);               // GB and ES (IE only had an unmatched name)
  assert.equal(d.totals.threatened, 1);              // turtle dove (VU)
  assert.equal(d.totals.records, 6);
});

test('the lifer date is the earliest sighting, and lifers are listed newest first', () => {
  const d = build();
  const heron = d.lifers.find(l => l.sci === 'Ardea cinerea');
  assert.equal(heron.date.getFullYear(), 2022);
  assert.equal(heron.checklist, 'S2');
  assert.deepEqual(Array.from(d.lifers, l => l.date.getFullYear()), [2024, 2024, 2022]);
  assert.deepEqual({ ...d.perYear }, { 2022: 1, 2024: 2 });
});

test('region progress: Worldwide species count in land regions only, extinct species never', () => {
  const d = build();
  const r = name => d.regions.find(x => x.name === name);
  assert.deepEqual([r('Europe').seen, r('Europe').total], [3, 6]);   // all but the Dodo are found in Europe (osprey via Worldwide)
  assert.deepEqual([r('Africa').seen, r('Africa').total], [2, 3]);   // heron, osprey / heron, egret, osprey
  assert.deepEqual([r('Oceans').seen, r('Oceans').total], [0, 0]);   // Worldwide doesn't count at sea
});

test('lifers per month of the year count every year together (January = position 0)', () => {
  const d = build();
  const m = Array.from(d.perMonth);
  assert.equal(m.length, 12);
  assert.equal(m[2], 1);                              // March 2022: heron
  assert.equal(m[6], 2);                              // July 2024: osprey, turtle dove
  assert.equal(m.reduce((a, b) => a + b, 0), 3);
});

test('species recorded and checklists per year and month count every record, not just lifers', () => {
  const d = build();
  // 2022: heron (S2). 2023: heron again (S1), not a lifer but still a species recorded that year.
  // 2024: osprey + turtle dove (S3, S4); Hooded Crow (S5) and gull sp. (S6) are checklists but not species.
  assert.deepEqual({ ...d.speciesPerYear }, { 2022: 1, 2023: 1, 2024: 2 });
  assert.deepEqual({ ...d.checklistsPerYear }, { 2022: 1, 2023: 1, 2024: 4 });
  const sm = Array.from(d.speciesPerMonth), cm = Array.from(d.checklistsPerMonth);
  assert.equal(sm[0], 0);                             // January: only unmatched / "sp." records
  assert.equal(cm[0], 2);                             // …but two checklists
  assert.equal(sm[4], 1);                             // May 2023: heron
  assert.equal(sm[6], 2);                             // July: osprey, turtle dove
});

test('regionForCountry_ follows the range summariser for borderline countries', () => {
  const r = (code, continent, subregion) => run('regionForCountry_')({ ISO_A2_EH: code, ISO_A2: code, CONTINENT: continent, SUBREGION: subregion });
  assert.equal(r('GB', 'Europe', 'Northern Europe'), 'Europe');
  assert.equal(r('US', 'North America', 'Northern America'), 'N America');
  assert.equal(r('MX', 'North America', 'Central America'), 'Middle America');
  assert.equal(r('CU', 'North America', 'Caribbean'), 'Middle America');
  assert.equal(r('AU', 'Oceania', 'Australia and New Zealand'), 'Australasia');
  assert.equal(r('PG', 'Oceania', 'Melanesia'), 'Australasia');
  assert.equal(r('FJ', 'Oceania', 'Melanesia'), 'Pacific Is.');
  assert.equal(r('TF', 'Seven seas (open ocean)', 'Seven seas (open ocean)'), 'Antarctic');
  assert.equal(r('BR', 'South America', 'South America'), 'S America');
  // Natural Earth gives a few countries "-99"; ISO_A2_EH is the fixed code
  assert.equal(run('countryCode_')({ ISO_A2: '-99', ISO_A2_EH: 'FR' }), 'FR');
  assert.equal(run('countryCode_')({ ISO_A2: '-99', ISO_A2_EH: '-99' }), '');
});

test('unmatched names are listed, and a name fix makes them count', () => {
  const before = build();
  assert.deepEqual(Array.from(before.unmatched, u => u.sci), ['Corvus cornix']);
  const after = build(new Map([['corvus cornix', 'Corvus corone']]));
  assert.equal(after.unmatched.length, 0);
  assert.equal(after.totals.species, 4);
  assert.equal(after.totals.countries, 3);           // Ireland now counts
});

// ---------- Name Fixes on the website ----------
test('answerFromLyrebird_ re-checks a pick against the browser\'s own shortlist', () => {
  const shortlist = [{ row: 2, sci: 'Corvus corone' }, { row: 3, sci: 'Corvus corax' }];
  ctx.SL = shortlist;
  const a = reply => run('answerFromLyrebird_')(reply, run('SL'));
  const pick = a({ ok: true, status: 'pick', choice: 1, reason: 'part of Carrion Crow' });
  assert.equal(pick.status, 'pick');
  assert.equal(pick.pick.sci, 'Corvus corone');
  assert.equal(pick.pick.row, 2);
  assert.equal(a({ ok: true, status: 'pick', choice: 7, reason: 'x' }).status, 'invalid');   // off the shortlist
  assert.equal(a({ ok: true, status: 'pick', choice: 0, reason: 'x' }).status, 'invalid');   // a broken "pick", not "no match"
  assert.equal(a({ ok: true, status: 'none', reason: 'not here' }).status, 'none');
  assert.equal(a({ ok: true, status: 'invalid', reason: 'x' }).status, 'invalid');
  const err = a({ ok: false, error: 'limit', message: 'The AI limit for today has been reached.' });
  assert.equal(err.status, 'error');
  assert.match(err.reason, /limit/);
});

test('the full website flow: Hooded Crow gets Carrion Crow, at Low confidence when string matching disagrees', () => {
  ctx.DATA = DATA;
  const r = run(`(() => {
    const checklist = loadChecklist_(DATA);
    const prep = prepareSuggestion_({ sci: 'Corvus cornix', common: 'Hooded Crow' }, speciesForMatching_(checklist));
    const n = prep.shortlist.findIndex(c => c.sci === 'Corvus corone') + 1;
    const ans = answerFromLyrebird_({ ok: true, status: 'pick', choice: n, reason: 'Hooded Crow is part of Carrion Crow in AviList' }, prep.shortlist);
    return { final: prep.final, str: prep.str && prep.str.sci, d: suggestionFromAnswer_(prep.str, ans) };
  })()`);
  assert.equal(r.final, null);                        // not identical, so the AI is asked
  assert.equal(r.d.sci, 'Corvus corone');
  if (r.str && r.str !== 'Corvus corone') assert.equal(r.d.confidence, 'Low');   // e.g. string matching picked the Raven
});

test('findSpecies_ finds what was typed in the search box, and never guesses', () => {
  ctx.DATA = DATA;
  const find = text => { ctx.T = text; const s = run('findSpecies_(loadChecklist_(DATA), T)'); return s ? s.sci : null; };
  assert.equal(find('Carrion Crow (Corvus corone)'), 'Corvus corone');   // the suggestion format
  assert.equal(find('corvus corone'), 'Corvus corone');                  // scientific name, any case
  assert.equal(find('Gray Heron'), 'Ardea cinerea');                     // another name for it
  assert.equal(find('  grey heron '), 'Ardea cinerea');                  // common name, tidied
  assert.equal(find('Carrion'), null);                                  // partial: no guessing
  assert.equal(find(''), null);
  ctx.S = { sci: 'Corvus corone', common: 'Carrion Crow' };
  assert.equal(run('searchLabel_(S)'), 'Carrion Crow (Corvus corone)');
});

test('prepareSuggestion_ always returns a shortlist, even for an identical name', () => {
  ctx.DATA = DATA;
  const r = run(`(() => { const p = prepareSuggestion_({ sci: 'Ardea cinerea', common: 'Grey Heron' }, speciesForMatching_(loadChecklist_(DATA)));
    return { conf: p.final && p.final.confidence, n: p.shortlist.length, first: p.shortlist[0].sci }; })()`);
  assert.equal(r.conf, 'High');
  assert.ok(r.n > 1);
  assert.equal(r.first, 'Ardea cinerea');
});

test('filterLifers_ searches common name, scientific name and family, ignoring case and accents', () => {
  ctx.L = [
    { common: "Rüppell's Vulture", sci: 'Gyps rueppelli', family: 'Hawks, Eagles, and Kites' },
    { common: 'Common Ringed Plover', sci: 'Charadrius hiaticula', family: 'Plovers and Lapwings' },
    { common: 'Grey Heron', sci: 'Ardea cinerea', family: 'Herons' },
  ];
  const f = q => { ctx.Q = q; return Array.from(run('filterLifers_(L, Q)'), l => l.common); };
  assert.deepEqual(f('plover'), ['Common Ringed Plover']);
  assert.deepEqual(f('CHARADRIUS'), ['Common Ringed Plover']);
  assert.deepEqual(f('ruppells'), ["Rüppell's Vulture"]);          // accent and apostrophe ignored
  assert.deepEqual(f('herons'), ['Grey Heron']);                    // by family
  assert.equal(f('').length, 3);                                    // empty search: everything
  assert.equal(f('albatross').length, 0);
});

test('region totals count birds that winter in or pass through a region, not only breeders', () => {
  const r = d => name => d.regions.find(x => x.name === name);
  const before = r(build())('Africa').total;
  // Same checklist, but one record says where the bird is found outside the breeding season
  const withVisits = JSON.parse(JSON.stringify(DATA));
  withVisits.fields = DATA.fields.concat(['ssp', 'visits']);
  withVisits.species = DATA.species.map(s => s.concat(['', 0]));
  withVisits.species[2][9] = bit('Africa');           // Carrion Crow: made-up winter visitor to Africa
  ctx.WV = withVisits;
  const after = run('buildDashboard_(ROWS, loadChecklist_(WV))');
  assert.equal(r(after)('Africa').total, before + 1);
  assert.equal(r(after)('Europe').total, r(build())('Europe').total);   // already breeds there: no double count
});

test('species and lifers per state or province, from eBird\'s State/Province column', () => {
  const d = build();
  const st = JSON.parse(JSON.stringify(d.stats.states));
  const counts = p => ({ species: p.species, lifers: p.lifers });
  assert.deepEqual(counts(st['GB-ENG']), { species: 1, lifers: 1 });     // Grey Heron
  assert.deepEqual(counts(st['ES-AN']), { species: 2, lifers: 2 });      // Osprey, Turtle Dove
  assert.ok(st['ES-AN'].firstVisit && st['ES-AN'].firstLifer !== null);    // firsts, as for countries
  // and each species knows the states it was recorded in
  const where = Object.values(JSON.parse(JSON.stringify(d.stats.species))).map(s => s.states);
  assert.ok(where.some(s => s.includes('ES-AN')));
  const lifers = Object.values(st).reduce((n, s) => n + s.lifers, 0);
  assert.equal(lifers, d.totals.species);                        // every lifer is counted in exactly one region
});

test('zooming into a country draws regions at the level the sightings use', () => {
  const file = { regions: {
    'FR-69': { name: 'Rhône', polys: [] }, 'FR-75': { name: 'Paris', polys: [] },
    'FR-ARA': { name: 'Auvergne-Rhône-Alpes', group: true, polys: [] }, 'FR-IDF': { name: 'Île-de-France', group: true, polys: [] },
  } };
  ctx.FILE = file;
  const zoom = states => { ctx.ST = { states, counties: {} }; return JSON.parse(JSON.stringify(run('countryRegions_(FILE, ST, "FR")'))); };
  // eBird used a region code: draw the regions, with counts
  const byRegion = zoom({ 'FR-ARA': { species: 4, lifers: 4 }, 'GB-ENG': { species: 9, lifers: 9 } });
  assert.deepEqual(byRegion.shapes.map(s => [s.code, s.species]), [['FR-ARA', 4], ['FR-IDF', 0]]);
  assert.deepEqual(byRegion.unmapped, []);
  // eBird used département codes: draw the départements
  assert.deepEqual(zoom({ 'FR-75': { species: 2, lifers: 1 } }).shapes.map(s => s.code), ['FR-69', 'FR-75']);
  // a code with no outline is still listed
  assert.deepEqual(zoom({ 'FR-ZZ': { species: 3, lifers: 1 } }).unmapped, [{ code: 'FR-ZZ', name: 'FR-ZZ', species: 3, lifers: 1, total: null }]);
  // no file (it didn't load): nothing drawn, everything listed
  ctx.FILE = null;
  assert.equal(zoom({ 'FR-ARA': { species: 4, lifers: 4 } }).unmapped.length, 1);
});

test('zooming into the UK draws counties, matched by name within each nation, with eBird totals', () => {
  ctx.GBFILE = { regions: {
    'GB-ENG': { name: 'England', group: true, polys: [] }, 'GB-WLS': { name: 'Wales', group: true, polys: [] },
    'GB-LND': { name: 'London', in: 'GB-ENG', polys: [] }, 'GB-NYK': { name: 'North Yorkshire', in: 'GB-ENG', polys: [] },
    'GB-GWN': { name: 'Gwynedd', in: 'GB-WLS', polys: [] },
  } };
  ctx.GBSTATS = {
    states: { 'GB-ENG': { species: 80, lifers: 60 }, 'GB-WLS': { species: 1, lifers: 1 } },
    counties: { 'GB-ENG|London': { species: 76, lifers: 45 }, 'GB-ENG|north yorkshire': { species: 54, lifers: 31 },
                'GB-ENG|West Midlands': { species: 3, lifers: 1 }, 'GB-WLS|Gwynedd': { species: 1, lifers: 1 } },
  };
  ctx.TOTALS = { regions: { 'GB-ENG': 600 }, counties: { 'GB-ENG|London': 350 } };
  const z = JSON.parse(JSON.stringify(run('countryRegions_(GBFILE, GBSTATS, "GB", TOTALS)')));
  assert.equal(z.level, 'counties');
  assert.deepEqual(z.shapes.map(s => [s.code, s.species, s.total]), [['GB-LND', 76, 350], ['GB-NYK', 54, null], ['GB-GWN', 1, null]]);
  assert.deepEqual(z.unmapped.map(u => [u.name, u.species]), [['West Midlands', 3]]);   // no single outline: still listed
});

// ---- Any eBird file: other downloads' column names, and dates a spreadsheet has rewritten ----
test('tidyEbirdRows_: a spreadsheet\'s dates (British, Thai, two-digit, named months) are read back as eBird writes them', () => {
  const csv = fs.readFileSync(path.join(__dirname, '..', 'docs/data/sample-ebird.csv'), 'utf8');
  const original = run('parseCsvText_')(csv), di = original[0].indexOf('Date');
  const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  const variant = fn => original.map((r, i) => { if (!i) return r.slice(); const c = r.slice(); const [y, m, d] = c[di].split('-').map(Number); c[di] = fn(y, m, d); return c; });
  const shapes = {
    british: [(y, m, d) => String(d).padStart(2, '0') + '/' + String(m).padStart(2, '0') + '/' + y, 'day/month/year', false],
    thai: [(y, m, d) => d + '/' + m + '/' + (y + 543), 'day/month/year', true],
    american: [(y, m, d) => m + '/' + d + '/' + y, 'month/day/year', false],
    twoDigit: [(y, m, d) => d + '.' + m + '.' + String(y).slice(2), 'day/month/year', false],
    named: [(y, m, d) => d + ' ' + MON[m - 1] + ' ' + y, '', false],
    namedUS: [(y, m, d) => MON[m - 1] + ' ' + d + ', ' + y, '', false],
  };
  for (const [name, [fn, order, buddhist]] of Object.entries(shapes)) {
    const rows = variant(fn), rep = run('tidyEbirdRows_')(rows);
    assert.equal(rep.undated, 0, name);
    assert.equal(rep.order, order, name);
    assert.equal(rep.buddhist, buddhist, name);
    assert.ok(rows.every((r, i) => !i || r[di] === original[i][di]), name + ': every date the same as eBird\'s');
  }
  const asIs = original.map(r => r.slice()), rep = run('tidyEbirdRows_')(asIs);
  assert.deepEqual([rep.converted, rep.undated, rep.missing.length], [0, 0, 0]);         // eBird's own file is left alone
});

test('tidyEbirdRows_: short column names are renamed, missing ones and unreadable dates are reported', () => {
  const rows = [['Common Name', 'Scientific Name', 'S/P', 'Date', 'SubID'],
    ['Grey Heron', 'Ardea cinerea', 'TH-50', '2026-11-03', 'S1'],
    ['Osprey', 'Pandion haliaetus', 'TH-50', 'last Tuesday', 'S2'],
    ['Osprey', 'Pandion haliaetus', 'TH-50', '31/02/2026', 'S3'],             // no such day
    ['', '', '', 'not a sighting', '']];
  const rep = run('tidyEbirdRows_')(rows);
  assert.deepEqual(rows[0], ['Common Name', 'Scientific Name', 'State/Province', 'Date', 'Submission ID']);
  assert.deepEqual(plain(rep.missing), ['Latitude']);
  assert.equal(rep.undated, 2);
  assert.equal(rep.example, 'last Tuesday');
  assert.deepEqual(plain(run('tidyEbirdRows_')([['Scientific Name', 'Date'], ['Ardea cinerea', '2026-01-01']]).missing), ['State/Province', 'Submission ID', 'Latitude']);
});

// ---- Finding a bird, links to a fact file, and new lifers since last time ----
test('findBirds_: the whole name first, then names and words starting with it, your birds first among equals', () => {
  const CL = run('loadChecklist_(DATA)');
  ctx.CL = CL;
  const names = q => [...run('findBirds_(' + JSON.stringify(q) + ', CL, new Set([3]))')].map(i => CL.species[i].common);
  assert.deepEqual(names('osprey'), ['Osprey']);
  assert.deepEqual(names('heron').slice(0, 1), ['Grey Heron']);
  assert.deepEqual(names('gray heron'), ['Grey Heron']);                       // the other English name
  assert.deepEqual(names('Corvus'), ['Common Raven', 'Carrion Crow']);         // scientific names; your raven first
  assert.deepEqual(names('x'), []);                                          // too short to search
  assert.equal(run('birdByName_("grey-heron", CL)'), CL.bySci.get('ardea cinerea'));
  assert.equal(run('birdByName_("Ardea alba", CL)'), CL.bySci.get('ardea alba'));
  assert.equal(run('birdByName_("Not a bird", CL)'), -1);
});

test('newSince_: lifers not on the list last time, newest first', () => {
  const CL = run('loadChecklist_(DATA)');
  ctx.CL = CL;
  ctx.LS = [{ i: 0, date: new Date(2026, 0, 1) }, { i: 1, date: new Date(2026, 5, 1) }, { i: 4, date: new Date(2026, 2, 1) }];
  assert.deepEqual([...run('newSince_(LS, ["Ardea cinerea"], CL)')].map(l => l.i), [1, 4]);
  assert.deepEqual(run('newSince_(LS, ["ardea cinerea", "Ardea alba", "Pandion haliaetus"], CL)').length, 0);
});

// ---- The year so far, on this day, families not yet seen, and the daily quiz ----
test('yearSoFar_: species by a date of the year, from the year\'s day-by-day curve', () => {
  ctx.YR = { curve: [['01-03', 10], ['05-20', 80], ['11-28', 200]] };
  assert.equal(run('yearSoFar_(YR, "11-29")'), 200);
  assert.equal(run('yearSoFar_(YR, "05-20")'), 80);
  assert.equal(run('yearSoFar_(YR, "01-01")'), 0);
  assert.equal(run('yearSoFar_(null, "06-01")'), 0);
});

test('onThisDay_: days out and lifers on today\'s date in earlier years, else the coming week', () => {
  ctx.OL = [{ i: 0, date: new Date(2024, 10, 29) }, { i: 1, date: new Date(2026, 10, 29) }, { i: 2, date: new Date(2023, 11, 2) }];
  ctx.OD = [{ date: '2024-11-29', species: 30, country: 'GB' }, { date: '2025-11-29', species: 12, country: 'ES' }, { date: '2023-12-02', species: 5, country: 'GB' }];
  const t = plain(run('onThisDay_(OL, OD, new Date(2026, 10, 29))'));
  assert.equal(t.soon, false);
  assert.deepEqual(t.days.map(d => d.date), ['2025-11-29', '2024-11-29']);          // newest first, not this year's
  assert.deepEqual(t.lifers.map(l => l.i), [0]);
  const soon = plain(run('onThisDay_(OL, OD, new Date(2026, 10, 30))'));
  assert.deepEqual([soon.soon, soon.md, soon.days.length, soon.lifers.length], [true, '12-02', 1, 1]);
  assert.equal(plain(run('onThisDay_(OL, OD, new Date(2026, 5, 1))')).days.length, 0);
});

test('familyGaps_: families not yet seen, those where you\'ve birded first, with an example bird', () => {
  ctx.CL = run('loadChecklist_(DATA)');
  ctx.GL = [{ i: 0 }];                                                  // a Grey Heron: herons are seen
  const gaps = plain(run('familyGaps_(GL, CL, new Set(["Europe"]))'));
  assert.deepEqual(gaps.map(g => g.family), ['Corvidae', 'Columbidae', 'Pandionidae']);   // Europe first, bigger first; the Dodo's extinct
  assert.deepEqual(gaps[0].near, ['Europe']);
  assert.equal(run('CL').species[gaps[0].example].common, 'Carrion Crow');   // most widespread (a tie keeps the first)
  assert.deepEqual(gaps[2].near, []);                                    // the Osprey is "Worldwide", not a region
});

test('dailyAfter_: a streak of days in a row, the longest kept, a replay the same day not counted twice', () => {
  let r = plain(run('dailyAfter_(null, "2026-11-27", 3)'));
  assert.deepEqual([r.streak, r.best], [1, 1]);
  ctx.R = r; r = plain(run('dailyAfter_(R, "2026-11-28", 4)'));
  assert.deepEqual([r.streak, r.best], [2, 2]);
  ctx.R = r; r = plain(run('dailyAfter_(R, "2026-11-28", 5)'));
  assert.deepEqual([r.streak, r.scores['2026-11-28']], [2, 5]);          // played again: best score kept, streak the same
  ctx.R = r; r = plain(run('dailyAfter_(R, "2026-12-01", 2)'));
  assert.deepEqual([r.streak, r.best], [1, 2]);                          // a day missed: starts again
});

test('sealList_ / openList_: your file, squeezed and locked with your edit key, opens again only with it', async () => {
  Object.assign(ctx, { crypto: globalThis.crypto, TextEncoder, TextDecoder, Response, Blob, CompressionStream, DecompressionStream, btoa, atob });
  const text = 'Submission ID,Common Name,Date\n' + 'S1,Eurasian Robin,2026-11-27\n'.repeat(2000);
  ctx.KEY = 'a'.repeat(32);
  ctx.SEALED = await run('sealList_(' + JSON.stringify(text) + ', "MyEBirdData.csv", KEY)');
  assert.ok(/^[A-Za-z0-9+/]+=*$/.test(ctx.SEALED) && ctx.SEALED.length < text.length / 10);   // base64, and much smaller
  assert.ok(!ctx.SEALED.includes('Robin'));
  const back = await run('openList_(SEALED, KEY)');
  assert.deepEqual([back.text, back.name], [text, 'MyEBirdData.csv']);
  await assert.rejects(run('openList_(SEALED, "' + 'b'.repeat(32) + '")'));                // another edit key can't open it
  assert.equal(run('listMark_([["Common Name", "Date"], ["Robin", "2026-11-27"], ["Wren", "2026-12-01"], ["Tit", ""]])'), '2026-12-01|00000003');
  assert.ok(run('listMark_([["Date"], ["2026-12-01"]])') < run('listMark_([["Date"], ["2026-12-01"], ["2026-11-01"]])'));
});

test('mergeStreak_: two devices\' streaks made one: the latest carries on, the longest kept, every day\'s score kept', () => {
  ctx.A = { last: '2026-12-07', streak: 3, best: 5, scores: { '2026-12-06': 8, '2026-12-07': 9 } };
  ctx.B = { last: '2026-12-08', streak: 4, best: 4, scores: { '2026-12-07': 9, '2026-12-08': 7 } };
  const m = plain(run('mergeStreak_(A, B)'));
  assert.deepEqual([m.last, m.streak, m.best], ['2026-12-08', 4, 5]);
  assert.deepEqual(m.scores, { '2026-12-06': 8, '2026-12-07': 9, '2026-12-08': 7 });
  assert.deepEqual(plain(run('mergeStreak_(B, A)')), m);                 // the same either way round
  assert.deepEqual(plain(run('mergeStreak_(null, B)')), ctx.B);
  assert.deepEqual(plain(run('mergeStreak_(A, null)')), ctx.A);
});

test('mergeGameDays_: a day finished on another device is taken in; one finished here stays; only finished days count', () => {
  ctx.H = { '2026-12-07': { done: true, seconds: 50 }, '2026-12-08': { done: false, started: 1 } };
  ctx.T = { '2026-12-07': { done: true, seconds: 90 }, '2026-12-08': { done: true, seconds: 70, sent: false }, '2026-12-09': { done: false } };
  const m = plain(run('mergeGameDays_(H, T)'));
  assert.equal(m.days['2026-12-07'].seconds, 50);                        // finished here: kept as it was
  assert.deepEqual([m.days['2026-12-08'].seconds, m.days['2026-12-08'].sent], [70, true]);   // finished there, only started here
  assert.equal(m.days['2026-12-09'], undefined);                          // not finished there: nothing to take
  assert.deepEqual([m.took, m.behind], [['2026-12-08'], false]);
  assert.equal(run('mergeGameDays_(T, {})').behind, true);                 // finished here, missing there: send it
  assert.deepEqual(Object.keys(plain(run('finishedDays_(T)'))), ['2026-12-07', '2026-12-08']);
});

test('mergeHideBook_: The Hide\'s notebook from two devices: every day either played, a day both played combined at its best tries, and one seat for all', () => {
  ctx.H = { days: { '2026-12-24': { place: 'forest', birds: ['robin', 'wren'], tries: { robin: 2, wren: 1 } }, '2026-12-26': { place: 'coast', birds: ['puffin'], tries: { puffin: 1 } } }, seat: 'phone123' };
  ctx.T = { days: { '2026-12-24': { place: 'forest', birds: ['robin', 'jay'], tries: { robin: 1, jay: 3 } }, '2026-12-25': { place: 'jungle', birds: ['potoo'], tries: { potoo: 1 } } }, seat: 'laptop99' };
  const m = plain(run('mergeHideBook_(H, T)'));
  assert.deepEqual(Object.keys(m.days).sort(), ['2026-12-24', '2026-12-25', '2026-12-26']);
  assert.deepEqual(m.days['2026-12-24'], { place: 'forest', birds: ['robin', 'wren', 'jay'], tries: { robin: 1, wren: 1, jay: 3 } });
  assert.deepEqual([m.seat, m.took.sort(), m.behind], ['laptop99', ['2026-12-24', '2026-12-25'], true], 'the kept seat wins; this device has days to send');
  ctx.M = m;
  const again = plain(run('mergeHideBook_(M, M)'));
  assert.deepEqual([again.took, again.behind], [[], false], 'in step: nothing to take or send');
  const first = plain(run('mergeHideBook_({ days: {}, seat: "phone123" }, null)'));
  assert.deepEqual([first.seat, first.behind], ['phone123', true], 'nothing kept yet: this seat is sent, for the others to take');
});

test('familyGaps_: a region counts for a family only where a tenth of its species breed (no "European" tyrant flycatchers)', () => {
  const R = ['Europe', 'S America'];
  const sp = (n, reg) => ['Genus sp' + n, 'Flycatcher ' + n, '', 0, 'LC', '', reg.reduce((b, r) => b | (1 << R.indexOf(r)), 0), 0];
  ctx.FD = { version: 't', regions: R, orders: ['Passeriformes'], families: [['Tyrannidae', 'Tyrant Flycatchers', 0]],
    fields: ['sci', 'common', 'alt', 'family', 'iucn', 'code', 'regions', 'extinct'],
    species: Array.from({ length: 20 }, (_, k) => sp(k, k === 0 ? ['S America', 'Europe'] : ['S America'])) };   // 1 of 20 in "Europe"
  const g = plain(run('familyGaps_([], loadChecklist_(FD), new Set(["Europe"]))'));
  assert.deepEqual([g[0].regions, g[0].near], [['S America'], []]);
});

test('goalProgress_: to go, days left, the pace needed, and ahead or behind an even pace', () => {
  const p = plain(run('goalProgress_(600, 700, new Date(2026, 10, 29))'));   // 29 Nov: day 333 of 365
  assert.deepEqual([p.toGo, p.daysLeft, p.expected, p.ahead, p.done], [100, 32, 639, -39, false]);
  assert.equal(p.perWeek, 21.9);
  const done = plain(run('goalProgress_(710, 700, new Date(2026, 10, 29))'));
  assert.deepEqual([done.toGo, done.done], [0, true]);
  assert.equal(plain(run('goalProgress_(0, 365, new Date(2026, 0, 1))')).expected, 1);
});

test('yearInBirds_: a year\'s totals, best day, rarest lifer, first and last lifers and best month', () => {
  build();
  ctx.D = run('buildDashboard_(ROWS, loadChecklist_(DATA), FIXES)'); ctx.CL2 = run('loadChecklist_(DATA)');
  const y = plain(run('yearInBirds_(D, 2024, CL2)'));
  assert.equal(y.year, 2024);
  assert.equal(y.lifers, 2);                                            // the osprey and the turtle dove
  assert.deepEqual(y.countries.sort(), ['ES', 'GB', 'IE']);
  assert.equal(y.bestDay.date, '2024-07-02');
  assert.equal(run('CL2').species[y.rarest.i].common, 'European Turtle Dove');   // Vulnerable
  assert.deepEqual(y.busiest, { month: 6, n: 2 });                       // July
  assert.equal(run('yearInBirds_(D, 1999, CL2)'), null);
});

test('yearStory_: a year\'s story, its cards in order, each only when the year has something for it', () => {
  build();
  ctx.D = run('buildDashboard_(ROWS, loadChecklist_(DATA), FIXES)'); ctx.CL2 = run('loadChecklist_(DATA)');
  const s = plain(run('yearStory_(D, 2024, CL2, [{ name: "Ana", lifers: 5 }, { name: "Ben", lifers: 0 }])'));
  const kinds = s.cards.map(c => c.kind);
  assert.deepEqual(kinds.slice(0, 2), ['open', 'first']);
  assert.equal(kinds[kinds.length - 1], 'close');
  assert.ok(['bestDay', 'places', 'rarest', 'months', 'field', 'last', 'friends'].every(k => kinds.includes(k)), kinds.join());
  const open = s.cards[0];
  assert.equal(open.year, 2024); assert.equal(open.lifers, 2); assert.equal(open.countries, 3);
  // The first and last lifers of the year, in date order, with where
  const first = s.cards.find(c => c.kind === 'first'), last = s.cards.find(c => c.kind === 'last');
  assert.ok(first.date <= last.date && first.i !== last.i);
  assert.equal(run('CL2').species[s.cards.find(c => c.kind === 'rarest').i].common, 'European Turtle Dove');
  const months = s.cards.find(c => c.kind === 'months');
  assert.equal(months.months.length, 12); assert.equal(months.busiest, 6); assert.equal(months.months.reduce((a, b) => a + b, 0), 2);
  // Beside friends: those with no lifers that year left out; you ranked among the rest
  const fr = s.cards.find(c => c.kind === 'friends');
  assert.deepEqual(fr.board.map(x => x.name), ['Ana', 'You']); assert.equal(fr.rank, 2); assert.equal(fr.of, 2);
  // No friends: no friends card; a year with no days out: no story
  assert.ok(!plain(run('yearStory_(D, 2024, CL2)')).cards.some(c => c.kind === 'friends'));
  assert.equal(run('yearStory_(D, 1999, CL2)'), null);
});

test('yearStory_: a family card only when one family gave two or more lifers, the earlier-started family winning a tie', () => {
  ctx.CL3 = run('loadChecklist_(DATA)');
  const lif = (i, date, fam, famEn) => ({ i, date: new Date(date + 'T12:00:00'), familyLatin: fam, family: famEn, place: 'Somewhere' });
  ctx.DY = { lifers: [lif(0, '2025-03-01', 'Pandionidae', 'Osprey'), lif(2, '2025-04-01', 'Ardeidae', 'Herons'), lif(1, '2025-05-01', 'Ardeidae', 'Herons'),
    lif(4, '2025-06-01', 'Corvidae', 'Crows'), lif(3, '2025-07-01', 'Corvidae', 'Crows')],
    outings: { years: [{ year: 2025, species: 9, days: 4, lists: 6 }], days: [{ date: '2025-03-01', species: 3, country: 'GB', states: [] }], trips: [] } };
  const fam = plain(run('yearStory_(DY, 2025, CL3)')).cards.find(c => c.kind === 'family');
  assert.equal(fam.family, 'Ardeidae'); assert.equal(fam.n, 2); assert.deepEqual(fam.birds, [2, 1]);
  ctx.DY.lifers = ctx.DY.lifers.slice(0, 2);                              // one lifer per family: no family card
  assert.ok(!plain(run('yearStory_(DY, 2025, CL3)')).cards.some(c => c.kind === 'family'));
  ctx.DY.lifers = [];                                                   // a quiet year: still a story, without the lifer cards
  assert.deepEqual(plain(run('yearStory_(DY, 2025, CL3)')).cards.map(c => c.kind), ['open', 'bestDay', 'places', 'field', 'close']);
});

test('statusSummary_: your lifers by Red List category beside the world\'s, your threatened birds most at risk first, and your families most at risk', () => {
  ctx.ST = run(`loadChecklist_({ version: 't', regions: [], orders: ['A'], families: [['Psittacidae', 'Parrots', 0], ['Columbidae', 'Pigeons', 0], ['Corvidae', 'Crows', 0]],
    fields: ['sci', 'common', 'alt', 'family', 'iucn', 'code', 'regions', 'extinct'],
    species: [['Ara a', 'Macaw A', '', 0, 'CR', 'maca', 0, 0], ['Ara b', 'Macaw B', '', 0, 'EN', 'macb', 0, 0], ['Ara c', 'Macaw C', '', 0, 'VU', 'macc', 0, 0],
      ['Columba a', 'Dove A', '', 1, 'VU', 'dova', 0, 0], ['Columba b', 'Dove B', '', 1, 'LC', 'dovb', 0, 0], ['Corvus a', 'Crow A', '', 2, 'LC', 'crowa', 0, 0],
      ['Corvus b', 'Crow B', '', 2, 'NT', 'crowb', 0, 0], ['Columba x', 'Dodo-ish', '', 1, 'EX', 'dodx', 0, 1]] })`);
  const day = s => new Date(s + 'T12:00:00');
  ctx.SL = [{ i: 2, date: day('2025-05-01') }, { i: 0, date: day('2024-01-01') }, { i: 3, date: day('2026-02-01') }, { i: 4, date: day('2026-03-01') }, { i: 6, date: day('2025-01-01') }];
  const s = plain(run('statusSummary_(SL, ST)'));
  const cat = c => s.cats.find(x => x.code === c);
  assert.deepEqual([cat('CR').mine, cat('EN').mine, cat('VU').mine, cat('NT').mine, cat('LC').mine], [1, 0, 2, 1, 1]);
  assert.deepEqual([cat('CR').world, cat('EN').world, cat('VU').world, cat('LC').world], [1, 1, 2, 2]);   // the extinct one counted nowhere
  assert.equal(s.threatenedWorld, 4); assert.equal(s.assessed, 5);
  // A lifer with no category yet (newly split, say) is counted apart, not lost; an extinct one is neither
  ctx.ST.species.push(Object.assign({}, ctx.ST.species[5], { i: 8, iucn: '', sci: 'Corvus c', common: 'Crow C' }));
  assert.equal(plain(run('statusSummary_(SL.concat([{ i: 8, date: new Date() }]), ST)')).unassessed, 1);
  // Most at risk first; within a category, the most recent first
  assert.deepEqual(s.threatened.map(t => [t.i, t.code]), [[0, 'CR'], [3, 'VU'], [2, 'VU']]);
  assert.deepEqual(s.nearThreatened.map(t => [t.i, t.code]), [[6, 'NT']]);            // the next step down, listed apart
  // Families: parrots (2 of yours threatened, of 3) before pigeons (1, of 1)
  assert.deepEqual(s.families.map(f => [f.familyEn, f.mine, f.threatened]), [['Parrots', 2, 3], ['Pigeons', 1, 1]]);
});

test('threatenedNear_: threatened birds reported near you that you haven\'t seen, most at risk first, each once', () => {
  const reply = { species: [{ code: 'dova', loc: 'A wood', date: '2026-12-01' }, { code: 'macb', loc: 'A forest', date: '2026-11-20' }, { code: 'macb', loc: 'Again', date: '2026-11-21' },
    { code: 'dovb', loc: 'Common', date: '2026-12-01' }, { code: 'maca', loc: 'Seen already', date: '2026-12-02' }, { code: 'nope', loc: 'Unknown', date: '2026-12-02' }] };
  ctx.TR = reply;
  const n = plain(run('threatenedNear_(TR, ST, new Set([0]))'));
  assert.deepEqual(n.map(x => [x.i, x.code, x.loc]), [[1, 'EN', 'A forest'], [3, 'VU', 'A wood']]);
  // Near Threatened ones too, after the threatened
  ctx.TR = { species: reply.species.concat([{ code: 'crowb', loc: 'A field', date: '2026-12-05' }]) };
  assert.deepEqual(plain(run('threatenedNear_(TR, ST, new Set([0]))')).map(x => x.code), ['EN', 'VU', 'NT']);
  assert.deepEqual(plain(run('threatenedNear_(null, ST, new Set())')), []);
});

// ---- Your photos, family collections, the calendar, and Plan my trip ----
test('mediaFor_: your Macaulay Library numbers for one species, newest first, each once', () => {
  ctx.CL = run('loadChecklist_(DATA)');
  ctx.MR = [['Scientific Name', 'Common Name', 'Date', 'Location', 'ML Catalog Numbers'],
    ['Ardea cinerea', 'Grey Heron', '2024-01-02', 'Hyde Park', 'ML111111 ML222222'],
    ['Ardea cinerea', 'Grey Heron', '2025-06-01', 'Doñana', '333333'],
    ['Ardea cinerea', 'Grey Heron', '2025-07-01', 'Doñana', ''],
    ['Pandion haliaetus', 'Osprey', '2025-07-01', 'Doñana', 'ML444444'],
    ['Ardea cinerea', 'Grey Heron', '2025-08-01', 'Doñana', 'ML111111']];
  ctx.MI = { bySci: run('CL').bySci, byCommon: run('CL').byCommon, fixes: new Map() };
  const m = plain(run('mediaFor_(MR, MI, 0)'));
  assert.deepEqual(m.map(x => x.id), ['333333', '111111', '222222']);        // newest first; a number repeated later is kept once, with its first date
  assert.deepEqual(m[0], { id: '333333', date: '2025-06-01', loc: 'Doñana' });
  assert.deepEqual(plain(run('mediaFor_([["Scientific Name"], ["Ardea cinerea"]], MI, 0)')), []);   // no media column
});

test('familyProgress_: each family seen, how much of it, the closest to complete first, with what\'s missing', () => {
  ctx.CL = run('loadChecklist_(DATA)');
  const f = plain(run('familyProgress_([{ i: 0 }, { i: 4 }, { i: 2 }], CL)'));
  assert.deepEqual(f.map(x => [x.family, x.seen, x.total]), [['Pandionidae', 1, 1], ['Corvidae', 1, 2], ['Ardeidae', 1, 2]]);   // a tie: by English name
  assert.deepEqual(f[2].missing, [1]);                                       // the Great Egret
});

test('calendarOf_: a row per month and a square per day, shaded against the best day, with the busiest days', () => {
  ctx.CD = [{ date: '2026-02-03', species: 40 }, { date: '2026-02-04', species: 10 }, { date: '2025-02-03', species: 99 }];
  const c = plain(run('calendarOf_(CD, 2026)'));
  assert.equal(c.months.length, 12);
  assert.equal(c.months[1].length, 28);
  assert.deepEqual([c.months[1][2].level, c.months[1][3].level, c.months[1][4].level], [4, 1, 0]);
  assert.deepEqual([c.max, c.daysOut, c.top[0].date], [40, 2, '2026-02-03']);
  assert.equal(plain(run('calendarOf_(CD, 2028)')).months[1].length, 29);    // a leap year
});

test('Plan my trip: places gathered from sightings, the AI\'s plan checked, and a plan by code alone', () => {
  ctx.START = { lat: 51.5, lng: 0 };
  ctx.SIGHT = [{ i: 1, lat: 51.52, lng: 0, loc: 'Marsh', hotspot: 'L1' }, { i: 2, lat: 51.52, lng: 0, loc: 'Marsh', hotspot: 'L1' },
    { i: 3, lat: 51.6, lng: 0.1, loc: 'Wood', hotspot: 'L2' }, { i: 2, lat: 51.6, lng: 0.1, loc: 'Wood', hotspot: 'L2' }, { i: 4, lat: 52.5, lng: 0, loc: 'Far away' }];
  const c = plain(run('planCandidates_(SIGHT, START, 12)'));
  ctx.C = c;
  assert.deepEqual(c.places.map(p => [p.id, p.name, p.birds.length]), [['P1', 'Marsh', 2], ['P2', 'Wood', 2], ['P3', 'Far away', 1]]);
  assert.equal(c.places[0].km, 2.2);
  assert.equal(c.between[0][0], 0);
  assert.equal(run('legMinutes_(10, "car")'), 30);                          // 13 km of road at 40 km/h, and 10 minutes to park
  assert.equal(run('legMinutes_(4, "foot")'), 78);
  ctx.NAMES = i => ({ 1: 'Bittern', 2: 'Bearded Reedling', 3: 'Hawfinch', 4: 'Dotterel' })[i];
  // A good plan: kept, with a reason naming only birds at that stop
  const ok = plain(run('checkPlan_({ stops: [{ id: "P1", minutes: 60, why: "Bittern in the reeds." }, { id: "P2", minutes: 60, why: "Hawfinch in the hornbeams." }] }, C.places, C.between, { hours: 4, travel: "car" }, NAMES)'));
  assert.equal(ok.ok, true);
  assert.deepEqual(ok.route.stops.map(s => s.birds.length), [2, 1]);          // the reedling counted once, at the first stop
  assert.deepEqual(ok.route.stops[1].alsoHere, [2]);
  assert.equal(ok.route.lifers, 3);
  // A made-up place and a repeat are dropped; a reason naming a bird from somewhere else is left out
  const fix = plain(run('checkPlan_({ stops: [{ id: "P9", minutes: 60 }, { id: "P2", minutes: 60, why: "Bittern here!" }, { id: "P2", minutes: 30 }] }, C.places, C.between, { hours: 4, travel: "car" }, NAMES)'));
  assert.deepEqual([fix.route.stops.length, fix.route.stops[0].why, fix.notes], [1, '', ['wrongbird']]);
  // Too long for the time: the last stops go
  const long = plain(run('checkPlan_({ stops: [{ id: "P1", minutes: 90 }, { id: "P2", minutes: 90 }, { id: "P3", minutes: 90 }] }, C.places, C.between, { hours: 4, travel: "car" }, NAMES)'));
  assert.deepEqual([long.route.stops.map(s => s.id), long.notes], [['P1', 'P2'], ['shortened']]);
  assert.equal(run('checkPlan_({ stops: [] }, C.places, C.between, { hours: 4, travel: "car" }, NAMES)').ok, false);
  // By code alone: the most new birds for the time, within the time
  const g = plain(run('greedyPlan_(C.places, C.between, { hours: 2, travel: "foot" })'));
  assert.deepEqual(g.stops.map(s => [s.id, s.minutes]), [['P1', 34]]);    // the stop shortened to fit two hours' walking
  assert.ok(g.minutes <= 120);
  assert.deepEqual(plain(run('greedyPlan_(C.places, C.between, { hours: 4, travel: "car" })')).stops.map(s => s.id), ['P1', 'P2']);
  assert.equal(run('greedyPlan_(C.places, C.between, { hours: 0.1, travel: "foot" })'), null);
  // Public transport: 20 km/h (a third more than the straight line), and 10 minutes' waiting for each bus or train
  assert.equal(run('legMinutes_(10, "transit")'), 49);                 // 10 × 1.3 / 20 × 60 = 39, + 10
  assert.ok(run('legMinutes_(10, "transit")') < run('legMinutes_(10, "foot")') && run('legMinutes_(10, "transit")') > run('legMinutes_(10, "car")'));
});

test('Plan a trip\'s start: coordinates read here, UK postcodes (whole or half) for postcodes.io, anything else a place for Photon', () => {
  const P = t => plain(run('parseStart_(' + JSON.stringify(t) + ')'));
  assert.deepEqual(P('51.539, -0.1426'), { kind: 'coords', lat: 51.539, lng: -0.1426 });
  assert.deepEqual(P('51.53N 0.14W'), { kind: 'coords', lat: 51.53, lng: -0.14 });
  assert.deepEqual(P('-33.86 151.21'), { kind: 'coords', lat: -33.86, lng: 151.21 });
  assert.equal(P('95, 10'), null);                                   // off the globe
  assert.deepEqual(P('sw1a1aa'), { kind: 'postcode', code: 'SW1A 1AA' });
  assert.deepEqual(P(' RM13  9AA '), { kind: 'postcode', code: 'RM13 9AA' });
  assert.deepEqual(P('NW1'), { kind: 'outcode', code: 'NW1' });
  assert.deepEqual(P('Rainham Marshes'), { kind: 'place', q: 'Rainham Marshes' });
  assert.equal(P('   '), null);
});

test('Photon\'s places: a name and where it is, each once, at most five', () => {
  const f = (name, extra, lng, lat) => ({ geometry: { coordinates: [lng, lat] }, properties: Object.assign({ name }, extra) });
  const list = plain(run('photonPlaces_(' + JSON.stringify({ features: [
    f('Rainham Marshes', { county: 'Havering', state: 'England', country: 'United Kingdom' }, 0.205, 51.51),
    f('London', { city: 'London', state: 'England', country: 'United Kingdom' }, -0.12, 51.5),
    f('London', { city: 'London', state: 'England', country: 'United Kingdom' }, -0.13, 51.51),
    f('', { country: 'X' }, 1, 1), { properties: { name: 'No position' } }] }) + ')'));
  assert.deepEqual(list, [{ label: 'Rainham Marshes, Havering, United Kingdom', lat: 51.51, lng: 0.205 },
    { label: 'London, United Kingdom', lat: 51.5, lng: -0.12 }]);
  assert.equal(plain(run('photonPlaces_({ features: [{ geometry: { coordinates: [-4.2, 57.1] }, properties: { name: "Cairngorms", state: "Scotland", country: "United Kingdom" } }] })'))[0].label,
    'Cairngorms, Scotland, United Kingdom');                       // no town: the region instead
});

test('dailyPick_: ten birds, five by picture and five by ear taking turns, the same for the same day', () => {
  // The same seeded numbers for the same words (the page uses its own; any will do for the test)
  ctx.seededRandom_ = text => { let h = 2166136261; for (const c of text) h = Math.imul(h ^ c.charCodeAt(0), 16777619) >>> 0;
    return () => { h = Math.imul(h ^ (h >>> 15), 2246822507) >>> 0; h = Math.imul(h ^ (h >>> 13), 3266489909) >>> 0; return ((h ^= h >>> 16) >>> 0) / 4294967296; }; };
  ctx.DP = Array.from({ length: 30 }, (_, k) => ({ sci: 'Genus s' + k, common: 'Bird ' + k }));
  ctx.EAR = sp => Number(sp.sci.slice(7)) % 3 === 0;                       // a recording for every third bird
  const a = plain(run('dailyPick_(DP, EAR, 5, seededRandom_("daily 2026-11-30"))'));
  assert.equal(a.length, 10);
  assert.deepEqual(a.map(x => x.ear), [false, true, false, true, false, true, false, true, false, true]);
  assert.ok(a.filter(x => x.ear).every(x => Number(x.sp.sci.slice(7)) % 3 === 0));
  assert.equal(new Set(a.map(x => x.sp.sci)).size, 10);                    // no bird twice
  assert.deepEqual(plain(run('dailyPick_(DP, EAR, 5, seededRandom_("daily 2026-11-30"))')), a);   // the same all day
  // Too few recordings: pictures make up the rest
  const few = plain(run('dailyPick_(DP, sp => sp.sci === "Genus s0", 5, seededRandom_("x"))'));
  assert.deepEqual([few.length, few.filter(x => x.ear).length], [10, 1]);
});

test('a mixed quiz is saved and played again exactly: a recording for the birds by ear, none for the pictures', () => {
  ctx.CL = run('loadChecklist_(DATA)');
  const s = run('CL').species;
  ctx.MQ = { by: 'mixed', mode: 'choice', level: 'hard', about: "Today's quiz", score: 3,
    birds: [s[0], s[1], s[2], s[3]], options: [[s[0], s[1]], [s[1], s[0]], [s[2], s[3]], [s[3], s[2]]],
    recordings: [null, { id: 111 }, null, { id: 222 }] };
  const rec = plain(run('quizRecord_(MQ, CL)'));
  assert.deepEqual(rec.sounds, ['', '111', '', '222']);
  assert.match(run('quizTitle_(' + JSON.stringify(rec) + ')'), /by picture and by ear/);
  ctx.SND = { [s[1].sci]: [{ id: 111 }], [s[3].sci]: [{ id: 999 }, { id: 222 }] };
  const back = plain(run('quizFromRecord_(' + JSON.stringify(rec) + ', CL, SND)'));
  assert.deepEqual(back.recordings, [null, { id: 111 }, null, { id: 222 }]);
});

// ---- Your first sighting, practising mistakes, and where two lists differ by region ----
test('firstSighting_: the earliest record with a position (the time breaks a tie)', () => {
  ctx.CL = run('loadChecklist_(DATA)');
  ctx.FI = { bySci: run('CL').bySci, byCommon: run('CL').byCommon, fixes: new Map() };
  ctx.FR = [['Scientific Name', 'Common Name', 'Date', 'Time', 'Latitude', 'Longitude', 'Location'],
    ['Ardea cinerea', '', '2024-05-02', '07:00 AM', '51.5', '-0.1', 'Hyde Park'],
    ['Ardea cinerea', '', '2024-05-01', '09:00 AM', '52.2', '1.6', 'Minsmere'],
    ['Ardea cinerea', '', '2024-05-01', '06:30 AM', '', '', 'No position'],
    ['Ardea cinerea', '', '2024-05-01', '08:00 AM', '52.3', '1.6', 'Dunwich'],
    ['Pandion haliaetus', '', '2020-01-01', '08:00 AM', '1', '1', 'Elsewhere']];
  assert.deepEqual(plain(run('firstSighting_(FR, FI, 0)')), { lat: 52.3, lng: 1.6, date: '2024-05-01', loc: 'Dunwich' });
  assert.equal(run('firstSighting_(FR, FI, 3)'), null);
  // On the range map: a star, with when and where
  const svg = run('rangeMapSvg_([], null, [[52.3, 1.6]], { lat: 52.3, lng: 1.6, label: "First seen 1 May 2024, Dunwich" })');
  assert.match(svg, /<path class="first" d="M[^"]+Z"><title>First seen 1 May 2024, Dunwich<\/title>/);
});

test('practiceAfter_: wrong joins the list (or starts again), two right answers take it off', () => {
  let p = plain(run('practiceAfter_({}, "Ardea alba", false)'));
  assert.deepEqual(p, { 'Ardea alba': 0 });
  ctx.PL = p; p = plain(run('practiceAfter_(PL, "Ardea alba", true)'));
  assert.deepEqual(p, { 'Ardea alba': 1 });
  ctx.PL = p; assert.deepEqual(plain(run('practiceAfter_(PL, "Ardea alba", false)')), { 'Ardea alba': 0 });   // wrong again: back to the start
  ctx.PL = p; assert.deepEqual(plain(run('practiceAfter_(PL, "Ardea alba", true)')), {});                    // right twice: done
  ctx.PL = p; assert.deepEqual(plain(run('practiceAfter_(PL, "Pandion haliaetus", true)')), { 'Ardea alba': 1 });   // right on a bird not on the list: nothing
});

test('regionDiff_ and the walls\' region filter: where two lists differ, by where the birds breed', () => {
  ctx.CL = run('loadChecklist_(DATA)');
  // Only theirs: Grey Heron (Europe, Asia, Africa) and Great Egret (Europe, Africa, S America); only yours: Common Raven (Europe, N America)
  const d = plain(run('regionDiff_([0, 1], [3], CL)'));
  assert.deepEqual(d.slice(0, 2), [{ region: 'Europe', theirs: 2, mine: 1 }, { region: 'Africa', theirs: 2, mine: 0 }]);
  assert.ok(!d.some(x => x.region === 'Worldwide' || x.region === 'Antarctic'));
  assert.deepEqual(plain(run('filterBirds_([0, 1, 3], { region: "Asia" }, () => "", CL)')), [0]);
});

test('placeDiff_: each friend against you for one place\'s birds, the most to gain first, and the birds any friend has', () => {
  ctx.PLACE = [0, 1, 2, 3, 4];
  ctx.ME = new Set([0, 3, 9]);
  ctx.FRS = [{ code: 'A', name: 'Ana', has: i => [0, 1, 2].includes(i) }, { code: 'J', name: 'Jasper', has: i => [1, 2, 4, 3].includes(i) }];
  const d = plain(run('placeDiff_(PLACE, ME, FRS)'));
  assert.deepEqual(d.rows.map(r => [r.name, r.theirs, r.mine, r.both]), [['Jasper', [1, 2, 4], [0], 1], ['Ana', [1, 2], [3], 1]]);
  assert.deepEqual(d.anyTheirs, [{ i: 1, who: ['Ana', 'Jasper'] }, { i: 2, who: ['Ana', 'Jasper'] }, { i: 4, who: ['Jasper'] }]);
  assert.deepEqual(d.onlyMine, []);                                          // Ana has seen 0 and Jasper 3
  assert.deepEqual(plain(run('placeDiff_(PLACE, ME, FRS.slice(0, 1))')).onlyMine, [3]);
  assert.equal(d.mineHere, 2);                                               // the bird seen elsewhere (9) isn't one of the place's
});

test('myCountries_: the countries with most days out first, for the top of a country menu', () => {
  ctx.ALLCC = [['AU', 'Australia'], ['FR', 'France'], ['TH', 'Thailand'], ['GB', 'United Kingdom']];
  ctx.OUT = ['GB', 'TH', 'GB', 'AU', 'GB', 'TH', '', 'XX'].map(country => ({ country }));
  assert.deepEqual(plain(run('myCountries_(ALLCC, OUT)')).map(c => c[0]), ['GB', 'TH', 'AU']);      // not XX: it isn't in the list
  assert.deepEqual(plain(run('myCountries_(ALLCC, OUT, 1)')), [['GB', 'United Kingdom']]);
  assert.deepEqual(plain(run('myCountries_(ALLCC, undefined)')), []);
});

test('sharing states: each lifer\'s states as places in the shared list, read back into a friend\'s lifers', () => {
  ctx.SD = { lifers: [{ i: 0 }, { i: 4 }, { i: 1 }], stats: { species: { 0: { states: ['AU-VIC', 'AU-NSW'] }, 4: { states: ['AU-VIC'] }, 1: { states: [] } } } };
  assert.deepEqual(plain(run('sharedStates_(SD)')), { 'AU-VIC': [0, 1], 'AU-NSW': [0] });
  ctx.CL = run('loadChecklist_(DATA)');
  const f = run('friendLifers_({ name: "J", birds: [["graher1", "2024-01-01", "AU"], ["osprey", "", "AU"], ["Corvus corax", "", "US"]], states: { "AU-VIC": [0, 1], "US-CA": [2], "AU-QLD": [9] } }, CL)');
  assert.equal(f.states, true);
  assert.deepEqual([...f.lifers.get(0).states], ['AU-VIC']);
  assert.deepEqual([...f.lifers.get(3).states], ['US-CA']);
  assert.equal(run('friendLifers_({ name: "A", birds: [["osprey", "", ""]] }, CL)').states, false);   // not shared
  assert.equal(run('seenIn_(["AU-VIC"], "AU")'), true);                  // a state is in its country
  assert.equal(run('seenIn_(["AU-VIC"], "AU-VIC")'), true);
  assert.equal(run('seenIn_(["AU-VICX"], "AU-VIC")'), false);
  assert.equal(run('seenIn_(undefined, "AU")'), false);
});

const call = (fn, ...args) => { ctx.ARGS = args; return plain(run(fn + '(...ARGS)')); };
test('the year story\'s Share menu: a few words about the year and a link, for each social site', () => {
  const r = call('storyPosts_', { year: 2026, species: 1234, lifers: 602 }, 'https://example.org/ll/');
  assert.equal(r.text, 'My 2026 in birds: 1,234 species, 602 of them new to me. Made with Life List');
  assert.deepEqual(r.posts.map(p => p.name), ['WhatsApp', 'Facebook', 'X', 'Bluesky']);
  const by = Object.fromEntries(r.posts.map(p => [p.name, new URL(p.url)]));
  assert.equal(by.WhatsApp.searchParams.get('text'), r.text + ' https://example.org/ll/');
  assert.equal(by.Facebook.searchParams.get('u'), 'https://example.org/ll/');
  assert.equal(by.X.searchParams.get('text'), r.text);
  assert.equal(by.X.searchParams.get('url'), 'https://example.org/ll/');
  assert.equal(by.Bluesky.searchParams.get('text'), r.text + ' https://example.org/ll/');
  // No lifers that year: just the species
  assert.equal(call('storyPosts_', { year: 2025, species: 80, lifers: 0 }, 'x').text, 'My 2025 in birds: 80 species. Made with Life List');
});
