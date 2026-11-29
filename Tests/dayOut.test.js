// Tests for "A day out": a day's (or a trip's) checklists put back together
// (outings_, dayReport_ and dayCurve_ in docs/js/dashboard-data.js).
// Run with:   node --test

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const ctx = vm.createContext({});
for (const f of ['LifeList.gs', 'NameFixesAssistant.gs', 'AskYourList.gs', 'docs/js/dashboard-data.js']) {
  vm.runInContext(fs.readFileSync(path.join(__dirname, '..', f), 'utf8'), ctx, { filename: f });
}
const run = e => vm.runInContext(e, ctx);
const plain = x => JSON.parse(JSON.stringify(x));

// A tiny checklist: four species
const SPECIES = ['Turdus merula', 'Erithacus rubecula', 'Botaurus stellaris', 'Circus cyaneus'];
ctx.INDEX = {
  bySci: new Map(SPECIES.map((s, i) => [s.toLowerCase(), i])),
  byCommon: new Map(), fixes: new Map(),
};

// An eBird export, with the columns a day out reads (the full export has more)
const HEAD = ['Submission ID', 'Common Name', 'Scientific Name', 'Count', 'State/Province', 'County', 'Location', 'Latitude', 'Longitude',
  'Date', 'Time', 'Protocol', 'Duration (Min)', 'Distance Traveled (km)'];
const row = (sub, sci, date, time, loc, lat, lng, extra) => Object.assign([sub, '', sci, 'X', 'GB-ENG', 'Suffolk', loc, lat, lng, date, time,
  'eBird - Traveling Count', '60', '2.5'], extra || {});
const ROWS = [HEAD,
  // 9 May: three lists, given out of order; the third has no time
  row('S2', 'Botaurus stellaris', '2026-05-09', '01:30 PM', 'Minsmere', '52.24', '1.62'),
  row('S2', 'Turdus merula', '2026-05-09', '01:30 PM', 'Minsmere', '52.24', '1.62'),
  row('S1', 'Turdus merula', '2026-05-09', '07:05 AM', 'Dunwich', '52.27', '1.63'),
  row('S1', 'Erithacus rubecula', '2026-05-09', '07:05 AM', 'Dunwich', '52.27', '1.63'),
  row('S1', 'Turdus sp.', '2026-05-09', '07:05 AM', 'Dunwich', '52.27', '1.63'),          // not a species: left out
  row('S3', 'Circus cyaneus', '2026-05-09', '', 'Somewhere private', '52.10', '1.40', { 11: 'eBird - Casual Observation', 12: '', 13: '' }),
  // 10 May and 12 May: the same trip (one day off in between), then France: a new trip
  row('S4', 'Turdus merula', '2026-05-10', '09:00 AM', 'Walberswick', '52.31', '1.66'),
  row('S5', 'Erithacus rubecula', '2026-05-12', '09:00 AM', 'Southwold', '52.33', '1.68'),
  row('S6', 'Turdus merula', '2026-05-13', '09:00 AM', 'Calais', '50.95', '1.86', { 4: 'FR-HDF', 5: 'Pas-de-Calais' }),
];
ctx.ROWS = ROWS;
ctx.LIFERS = new Map([[2, 'S2'], [3, 'S3'], [0, 'S0-earlier']]);      // bittern and harrier were lifers this day; blackbird long before

test('a day out: stops in time order (no time last), what each added, and lifers', () => {
  const r = plain(run('dayReport_(ROWS, INDEX, "2026-05-09", "2026-05-09", LIFERS)'));
  assert.deepEqual(r.stops.map(s => [s.sub, s.time, s.added, s.lifers]), [
    ['S1', 7 * 60 + 5, [0, 1], []],
    ['S2', 13 * 60 + 30, [2], [2]],               // the blackbird was already counted at S1
    ['S3', null, [3], [3]],
  ]);
  assert.deepEqual(r.stops[0].species, [0, 1]);   // "Turdus sp." isn't a species
  assert.equal(r.stops[2].protocol, 'Casual Observation');
  assert.equal(r.stops[0].protocol, 'Traveling Count');
  assert.deepEqual(r.species.map(x => [x.i, x.stops, x.lifer]), [[0, [0, 1], false], [1, [0], false], [2, [1], true], [3, [2], true]]);
  assert.equal(r.totals.species, 4);
  assert.equal(r.totals.lifers, 2);
  assert.equal(r.totals.stops, 3);
  assert.equal(r.totals.days, 1);
  assert.equal(r.totals.untimed, 1);
  assert.equal(r.totals.kmLogged, 5);             // two travelling counts of 2.5 km; the casual list has none
  assert.equal(r.totals.kmByCar, 0);              // 2.5 km in an hour: on foot
  assert.equal(r.totals.kmOnFoot, 5);
  assert.equal(r.totals.fieldMinutes, 120);
  assert.ok(r.totals.kmBetween > 20 && r.totals.kmBetween < 30);   // Dunwich → Minsmere → the private place, as the crow flies
  assert.equal(r.highlights.best, 0);             // the first stop with the most species (2)
  assert.deepEqual(r.highlights.firstLifer, { i: 2, stop: 1 });
  assert.equal(r.highlights.onlyOnce, 3);         // all but the blackbird
  assert.equal(r.highlights.start, 7 * 60 + 5);
  assert.equal(r.highlights.end, 13 * 60 + 30 + 60);
  assert.equal(r.highlights.bestDay, null);       // one day: no best day
});

test('a trip: several days together, with its best day', () => {
  const r = plain(run('dayReport_(ROWS, INDEX, "2026-05-09", "2026-05-12", LIFERS)'));
  assert.deepEqual(r.stops.map(s => s.sub), ['S1', 'S2', 'S3', 'S4', 'S5']);
  assert.equal(r.totals.days, 3);
  assert.equal(r.totals.species, 4);
  assert.deepEqual(r.highlights.bestDay, { date: '2026-05-09', species: 4 });
  assert.equal(r.highlights.start, null);         // "in the field from … to …" is for a single day
});

test('a day with nothing, and a file without the extra columns', () => {
  const none = plain(run('dayReport_(ROWS, INDEX, "2020-01-01", "2020-01-01", LIFERS)'));
  assert.equal(none.stops.length, 0);
  assert.equal(none.totals.kmOnFoot, null);
  assert.equal(none.totals.kmLogged, null);
  // The sample-style export: no protocol, duration or distance columns
  ctx.SHORT = ROWS.map(r => r.slice(0, 11));
  const r = plain(run('dayReport_(SHORT, INDEX, "2026-05-09", "2026-05-09", LIFERS)'));
  assert.equal(r.totals.stops, 3);
  assert.equal(r.totals.kmOnFoot, null);          // unknown, not 0
  assert.equal(r.totals.kmLogged, null);
  assert.equal(r.stops[0].minutes, null);
  assert.equal(plain(run('dayReport_(null, INDEX, "2026-05-09", "2026-05-09", LIFERS)')).stops.length, 0);
});

test('the species-through-the-day line: running totals, with an untimed list at the end of the day', () => {
  const pts = plain(run('dayCurve_(dayReport_(ROWS, INDEX, "2026-05-09", "2026-05-12", LIFERS))'));
  assert.deepEqual(pts.map(p => [p.x, p.y, p.untimed]), [
    [425, 2, false], [810, 3, false],
    [870, 4, true],                               // no time: after the last timed list (13:30 + 60 min)
    [1440 + 540, 4, false], [2 * 1440 + 540, 4, false],   // later days carry on from 1440 a day
  ]);
});

test('outings: days newest first, and trips of days in a row in one country', () => {
  const o = plain(run('outings_(ROWS, INDEX)'));
  assert.deepEqual(o.days.map(d => [d.date, d.lists, d.species, d.country]), [
    ['2026-05-13', 1, 1, 'FR'], ['2026-05-12', 1, 1, 'GB'], ['2026-05-10', 1, 1, 'GB'], ['2026-05-09', 3, 4, 'GB']]);
  assert.deepEqual(o.days[3].counties, ['Suffolk']);
  assert.deepEqual(o.trips, [{ from: '2026-05-09', to: '2026-05-12', days: 4, lists: 5, species: 4, country: 'GB' }]);   // France is a separate (single) day
  assert.deepEqual(plain(run('outings_([], INDEX)')), { days: [], trips: [], years: [] });
  // Years: each calendar year with a checklist, for "A year in birds"
  assert.deepEqual(o.years, [{ year: 2026, from: '2026-01-01', to: '2026-12-31', days: 4, lists: 6, species: 4,
    curve: [['05-09', 4], ['05-10', 4], ['05-12', 4], ['05-13', 4]] }]);            // species so far, day by day
  assert.equal(run('wholeYear_("2026-01-01", "2026-12-31")'), 2026);
  assert.equal(run('wholeYear_("2026-01-01", "2026-12-30")'), null);
  assert.equal(run('wholeYear_("2026-03-19", "2026-04-22")'), null);
});

test('the distance between two points, as the crow flies', () => {
  assert.ok(Math.abs(run('kmBetween_({ lat: 51.5, lng: -0.12 }, { lat: 48.86, lng: 2.35 })') - 343) < 3);   // London to Paris
  assert.equal(run('kmBetween_({ lat: 10, lng: 10 }, { lat: 10, lng: 10 })'), 0);
});

test('distance: a list faster than anyone walks while birding counts as driven', () => {
  // 49 km in 5 hours (9.8 km/h: driving round a reserve), and 1 km in 36 minutes (on foot)
  ctx.DRIVE = [HEAD,
    row('D1', 'Turdus merula', '2026-06-05', '10:15 AM', 'Treatment plant', '-38.0', '144.6', { 12: '300', 13: '49' }),
    row('D2', 'Erithacus rubecula', '2026-06-05', '03:42 PM', 'Park', '-37.9', '144.6', { 12: '36', 13: '1' }),
    row('D3', 'Botaurus stellaris', '2026-06-05', '04:30 PM', 'Somewhere', '-37.9', '144.7', { 12: '', 13: '3' })];   // no duration: can't tell, so on foot
  const r = plain(run('dayReport_(DRIVE, INDEX, "2026-06-05", "2026-06-05", LIFERS)'));
  assert.equal(r.totals.kmLogged, 53);
  assert.equal(r.totals.kmByCar, 49);
  assert.equal(r.totals.kmOnFoot, 4);
  assert.deepEqual(r.stops.map(s => s.byCar), [true, false, false]);
});

test('Merlin-style sightings: single-bird lists one after another at one place are one visit', () => {
  // A garden (three lists within a few metres), a park 3 km away (two lists), then back to the garden
  ctx.MERLIN = [HEAD,
    row('M1', 'Turdus merula', '2026-08-01', '07:05 AM', 'Garden', '52.2400', '1.6200', { 11: 'eBird - Incidental', 12: '', 13: '' }),
    row('M2', 'Erithacus rubecula', '2026-08-01', '07:20 AM', 'Garden', '52.2401', '1.6201', { 11: 'eBird - Incidental', 12: '', 13: '' }),
    row('M3', 'Turdus merula', '2026-08-01', '07:40 AM', 'Garden', '52.2402', '1.6199', { 11: 'eBird - Incidental', 12: '', 13: '' }),
    row('M4', 'Botaurus stellaris', '2026-08-01', '10:00 AM', 'Park', '52.2650', '1.6300', { 11: 'eBird - Incidental', 12: '', 13: '' }),
    row('M5', 'Circus cyaneus', '2026-08-01', '10:30 AM', 'Park', '52.2651', '1.6301', { 12: '30', 13: '1' }),
    row('M6', 'Turdus merula', '2026-08-01', '05:00 PM', 'Garden', '52.2400', '1.6200', { 11: 'eBird - Incidental', 12: '', 13: '' })];
  const r = plain(run('dayReport_(MERLIN, INDEX, "2026-08-01", "2026-08-01", LIFERS)'));
  assert.deepEqual(r.stops.map(s => [s.subs, s.species, s.time, s.endTime]), [
    [['M1', 'M2', 'M3'], [0, 1], 425, 460],     // the garden, 07:05–07:40: blackbird and robin (the blackbird twice, counted once)
    [['M4', 'M5'], [2, 3], 600, 660],           // the park, 10:00–11:00 (the second list lasted 30 minutes)
    [['M6'], [0], 1020, 1020],                  // back in the garden hours later: a new visit
  ]);
  assert.equal(r.stops[0].protocol, 'Incidental');
  assert.equal(r.stops[1].protocol, '');        // a mix of incidental and travelling
  assert.equal(r.totals.stops, 3);
  assert.equal(r.totals.lists, 6);
  assert.equal(r.totals.species, 4);
  assert.equal(r.totals.kmLogged, 1);           // distance still counted list by list
  assert.equal(r.highlights.best, 0);           // the garden and the park both have 2: the first wins
  assert.equal(r.highlights.end, 1020);
  // The same spot, but more than an hour apart (a night walk, then the morning): two visits
  ctx.NIGHT = [HEAD,
    row('N1', 'Turdus merula', '2026-08-02', '12:05 AM', 'Hill', '52.2400', '1.6200', { 12: '49', 13: '0.5' }),
    row('N2', 'Erithacus rubecula', '2026-08-02', '07:20 AM', 'Hill', '52.2400', '1.6200')];
  assert.equal(plain(run('dayReport_(NIGHT, INDEX, "2026-08-02", "2026-08-02", LIFERS)')).stops.length, 2);
});

test('trip titles: one area if every stop is in it, else the country; "the" where English needs it', () => {
  const area = stops => plain(run('tripArea_(' + JSON.stringify(stops) + ')'));
  const at = (state, county) => ({ state, county });
  assert.deepEqual(area([at('GB-ENG', 'Suffolk'), at('GB-ENG', 'Suffolk')]), { state: 'GB-ENG', county: 'Suffolk' });   // "A trip in Suffolk"
  assert.equal(area([at('GB-ENG', 'West Sussex'), at('GB-ENG', 'West Sussex'), at('GB-ENG', 'London')]), null);           // a day in London too: the country
  assert.deepEqual(area([at('TH-50', ''), at('TH-50', '')]), { state: 'TH-50', county: '' });                           // no counties: the province
  assert.equal(area([at('TH-50', ''), at('TH-76', '')]), null);
  assert.equal(area([at('GB', '')]), null);                                                                              // only a country: nothing smaller to name
  assert.equal(area([]), null);
  assert.equal(run('countryInSentence_("GB", "United Kingdom")'), 'the United Kingdom');
  assert.equal(run('countryInSentence_("FK", "Falkland Is.")'), 'the Falkland Is.');
  assert.equal(run('countryInSentence_("TH", "Thailand")'), 'Thailand');
  assert.equal(run('countryInSentence_("CZ", "Czechia")'), 'Czechia');
});

test('distance travelled: the straight lines between stops plus the distance logged on checklists, always both', () => {
  // A long trip with no logged distance, and the same trip with one 14 km walk added: the walk mustn't hide the journey
  const far = (extra) => [HEAD,
    row('F1', 'Turdus merula', '2026-03-19', '08:00 AM', 'Melbourne', '-37.81', '144.96', { 11: 'eBird - Incidental', 12: '', 13: '' }),
    row('F2', 'Erithacus rubecula', '2026-04-22', '08:00 AM', 'Darwin', '-12.46', '130.84', { 11: 'eBird - Incidental', 12: '', 13: '' })].concat(extra || []);
  ctx.FAR = far();
  const a = plain(run('dayReport_(FAR, INDEX, "2026-03-01", "2026-05-30", LIFERS)')).totals;
  assert.ok(a.kmBetween > 3100 && a.kmBetween < 3200);          // Melbourne to Darwin, as the crow flies
  assert.equal(a.kmLogged, null);
  assert.equal(a.kmTravelled, a.kmBetween);
  ctx.FAR2 = far([row('F3', 'Botaurus stellaris', '2026-04-25', '08:00 AM', 'Melbourne', '-37.81', '144.96', { 12: '240', 13: '14' })]);
  const b = plain(run('dayReport_(FAR2, INDEX, "2026-03-01", "2026-05-30", LIFERS)')).totals;
  assert.ok(b.kmBetween > 6200);                                 // there and back
  assert.equal(b.kmLogged, 14);
  assert.equal(Math.round(b.kmTravelled), Math.round(b.kmBetween + 14));
});

test('latest outing: your latest trip, unless you\'ve had a day out since; a day out has two lists if there is one', () => {
  ctx.OUT = { trips: [{ from: '2026-11-24', to: '2026-11-25' }], days: [{ date: '2026-11-25', lists: 3 }, { date: '2026-11-20', lists: 2 }] };
  assert.deepEqual(plain(run('latestOuting_(OUT)')), { from: '2026-11-24', to: '2026-11-25', trip: { from: '2026-11-24', to: '2026-11-25' }, day: null });
  ctx.OUT = { trips: [{ from: '2026-09-04', to: '2026-09-06' }], days: [{ date: '2026-11-27', lists: 1 }, { date: '2026-10-02', lists: 4 }] };
  assert.deepEqual(plain(run('latestOuting_(OUT)')).from, '2026-10-02');                 // a day out since the trip (the one-list day doesn't count)
  ctx.OUT = { trips: [], days: [{ date: '2026-11-27', lists: 1 }] };
  assert.equal(plain(run('latestOuting_(OUT)')).to, '2026-11-27');                        // only single lists: the latest
  assert.equal(run('latestOuting_({ trips: [], days: [] })'), null);
});

test('order seen: the birds by the first stop each was seen at; birds from the same stop in taxonomic order', () => {
  ctx.SEEN = [{ i: 50, stops: [2] }, { i: 10, stops: [0, 3] }, { i: 30, stops: [1] }, { i: 5, stops: [1, 2] }, { i: 40, stops: [0] }];
  assert.deepEqual(plain(run('seenOrder_(SEEN)')).map(x => x.i), [10, 40, 5, 30, 50]);
  assert.deepEqual(plain(run('SEEN')).map(x => x.i), [50, 10, 30, 5, 40]);          // a new array: the trip's own order is untouched
  assert.deepEqual(plain(run('seenOrder_(null)')), []);
});


test('Birding together: outings as a day and a 2 km square, matched with a friend\'s on the same day nearby', () => {
  const spots = plain(run('outingSpots_(ROWS, INDEX)'));
  assert.equal(spots.length, 6);                                                     // one per day and square
  assert.equal(spots[0].date, '2026-05-13');                                         // newest first
  const minsmere = spots.find(s => s.loc === 'Minsmere');
  assert.equal(minsmere.key, '2026-05-09|2612|81');
  assert.deepEqual(minsmere.species.sort(), [0, 2]);
  assert.equal(plain(run('togetherNear_(' + JSON.stringify(minsmere) + ')')).length, 9);   // its square and the 8 around it
  // A friend's list from the square between Minsmere and Dunwich that day: both of your lists that day match
  ctx.THEIRS = new Set(['2026-05-09|2612|82']);
  ctx.MYLIFERS = [{ i: 2, date: '2026-05-09' }, { i: 3, date: '2026-05-09' }, { i: 0, date: '2020-01-01' }];
  const t = plain(run('togetherWith_(outingSpots_(ROWS, INDEX), k => THEIRS.has(k), MYLIFERS)'));
  assert.equal(t.days, 1);
  assert.equal(t.outings, 2);
  assert.deepEqual(t.species.sort(), [0, 1, 2]);                                     // yours, from your lists there
  assert.deepEqual(t.lifers, [2]);                                                   // the bittern: the harrier was elsewhere
  assert.equal(t.first.date, '2026-05-09');
  // The same place on another day, or another place that day, isn't together
  ctx.THEIRS = new Set(['2026-05-08|2612|81', '2026-05-09|2700|81']);
  assert.equal(run('togetherWith_(outingSpots_(ROWS, INDEX), k => THEIRS.has(k), MYLIFERS)'), null);
});
