// Tests for the bird fact files and sticker icons (factFile_, stickerFor_ and
// birdAlbumUrl_ in docs/js/dashboard-data.js), and for the files they rely on.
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
const call = (fn, ...args) => { ctx.ARGS = args; return plain(run(fn + '(...ARGS)')); };

const STICKERS = { cdn: 'https://cdn.example/x@abc/', credit: 'Illustration: Bird Album / huashu-bird-sticker, CC BY 4.0',
  none: ['Raphus cucullatus'], pages: { 'Anas crecca': 'eurasian-teal', 'Corvus lost': null } };
const EAGLE = { sci: 'Aquila audax', common: 'Wedge-tailed Eagle', family: 'Accipitridae', familyEn: 'Kites, Hawks, and Eagles',
  order: 'Accipitriformes', iucn: 'LC', code: 'wetea1', regions: ['Australasia'], extinct: false };

test('stickers: a thumbnail kept with the site and the full picture on the pinned CDN', () => {
  assert.deepEqual(call('stickerFor_', EAGLE, STICKERS), {
    thumb: 'stickers/Aquila_audax.webp',
    full: 'https://cdn.example/x@abc/stickers/Accipitriformes/Accipitridae/Aquila_audax.webp',
  });
  assert.equal(call('stickerFor_', { sci: 'Raphus cucullatus', order: 'Columbiformes', family: 'Columbidae' }, STICKERS), null);
  assert.equal(call('stickerFor_', EAGLE, null), null);                 // stickers.json didn't load: silhouettes
});

test('Bird Album pages: named from the English name, with stored exceptions', () => {
  assert.equal(call('birdAlbumUrl_', { sci: 'X y', common: "Darwin's Nothura" }, STICKERS), 'https://birdalbum.com/birds/darwins-nothura/');
  assert.equal(call('birdAlbumUrl_', { sci: 'X z', common: 'Rüppell’s Vulture' }, STICKERS), 'https://birdalbum.com/birds/ruppells-vulture/');
  assert.equal(call('birdAlbumUrl_', { sci: 'Anas crecca', common: 'Green-winged Teal' }, STICKERS), 'https://birdalbum.com/birds/eurasian-teal/');
  assert.equal(call('birdAlbumUrl_', { sci: 'Corvus lost', common: 'Lost Crow' }, STICKERS), '');
});

test('wingspan: measured as a range, an estimate said so, centimetres under a metre, and the folded wing where there is none', () => {
  const span = row => call('factFile_', EAGLE, row, { stickers: STICKERS }).size.find(x => /Wingspan|Folded wing/.test(x.label));
  assert.deepEqual(span({ wingspan: 75, wingspanMin: 74, wingspanMax: 75.7, wingspanEstimated: false }), { label: 'Wingspan', value: '74–76 cm', source: 'Fox et al. 2026' });
  assert.equal(span({ wingspan: 26.5, wingspanMin: 26.5, wingspanMax: 26.5, wingspanEstimated: false }).value, '27 cm');
  assert.equal(span({ wingspan: 34.2, wingspanMin: 30, wingspanMax: 38, wingspanEstimated: true }).value, 'about 34 cm (estimated from wing length)');
  assert.equal(span({ wingspan: 235, wingspanMin: 230, wingspanMax: 240, wingspanEstimated: false }).value, '2.3–2.4 m');
  assert.deepEqual(span({ wing: 172.5 }), { label: 'Folded wing', value: '172.5 mm', source: 'AVONET' });   // a pheasant, say: no wingspan data
  assert.equal(span({}), undefined);
});

test('a fact file: names, status, size and life facts with their sources, and my records', () => {
  const row = { seen: true, firstSeen: '2026-04-13', firstPlace: 'The Forts Walk', checklists: 3, countries: ['Australia'], places: ['Queensland'],
    mass: 3368.4, massSource: 'AVONET', wing: 617.7, wingspan: 207, wingspanMin: 182, wingspanMax: 232, wingspanEstimated: false,
    tail: 380, beak: 60.2, habitat: 'Forest', diet: 'Vertebrate', lifestyle: 'Aerial',
    migration: 'Sedentary', elevationMin: 0, elevationMax: 2500, rangeSize: 9046000, clutchMax: 3, nest: ['Platform'],
    islandOnly: false, restrictedRange: false, flightless: false };
  const f = call('factFile_', EAGLE, row, { lifer: { checklist: 'S123' }, range: 'australia and New Guinea.', stickers: STICKERS });
  assert.equal(f.iucnName, 'Least Concern');
  assert.equal(f.threatened, false);
  assert.deepEqual(f.size.map(x => [x.label, x.value, x.source]), [
    ['Weight', '3.4 kg', 'AVONET'], ['Wingspan', '1.82–2.32 m', 'Fox et al. 2026'], ['Tail', '380 mm', 'AVONET'], ['Beak', '60.2 mm', 'AVONET']]);
  assert.deepEqual(f.life.map(x => x.value), ['Forest', 'Vertebrate', 'Aerial', 'Sedentary', '0–2,500 m', '9 million km²', 'up to 3 eggs', 'Platform']);
  assert.deepEqual(f.records, { firstSeen: '2026-04-13', firstPlace: 'The Forts Walk', checklist: 'S123', checklists: 3, countries: ['Australia'], places: ['Queensland'] });
  assert.deepEqual(f.links.map(l => l.label), ['eBird', 'Bird Album']);
  assert.equal(f.range, 'Australia and New Guinea.');
  assert.deepEqual(f.tags, []);
});

test('nest: the type if recorded, else where the nest is, else "Not recorded"', () => {
  const nest = row => call('factFile_', EAGLE, row, {}).life.find(x => x.label === 'Nest');
  assert.deepEqual(nest({ nest: ['Platform'], nestSite: ['Tree'] }), { label: 'Nest', value: 'Platform', source: 'BIRDBASE', nest: ['Platform'] });
  assert.deepEqual(nest({ nest: [], nestSite: ['Tree'] }), { label: 'Nest', value: 'In trees', source: 'BIRDBASE', sites: ['Tree'] });
  assert.equal(nest({ nest: [], nestSite: ['Shrub', 'Tree'] }).value, 'In shrubs or in trees');
  assert.equal(nest({ nest: [], nestSite: ["Other animal's nest"] }).value, "In other animals' nests");
  assert.deepEqual(nest({ nest: [], nestSite: [] }), { label: 'Nest', value: 'Not recorded', source: '', missing: true });
});

test('every nest site in the trait data has a drawing', () => {
  const nctx = vm.createContext({});
  vm.runInContext(fs.readFileSync(path.join(__dirname, '..', 'docs', 'js', 'nest-icons.js'), 'utf8'), nctx, { filename: 'nest-icons.js' });
  const ICONS = vm.runInContext('NEST_SITE_ICONS_', nctx);
  const missing = data('traits.json').values.nestSite.filter(n => !ICONS[n]);
  assert.deepEqual(missing, []);
});

test('a fact file leaves out what isn\'t known, and flags what matters for conservation', () => {
  const sp = { sci: 'Strigops habroptilus', common: 'Kakapo', family: 'Strigopidae', order: 'Psittaciformes', iucn: 'CR', code: '', regions: ['Australasia'] };
  const f = call('factFile_', sp, { seen: false, mass: 1600, massSource: 'BIRDBASE', flightless: true, islandOnly: true, restrictedRange: true, nest: [] }, { stickers: STICKERS });
  assert.deepEqual(f.size.map(x => [x.label, x.value, x.source]), [['Weight', '1.6 kg', 'BIRDBASE']]);   // nothing else known
  assert.deepEqual(f.life.map(x => [x.label, x.value]), [['Nest', 'Not recorded']]);   // the Nest row is never left out
  assert.equal(f.records, null);
  assert.equal(f.threatened, true);
  assert.deepEqual(f.tags, ['Breeds only on islands', 'Restricted range (under 50,000 km²)', 'Flightless']);
  assert.deepEqual(f.links.map(l => l.label), ['Bird Album']);          // no eBird code
  // A made-up checklist ID (the sample data's) isn't linked
  assert.equal(call('factFile_', EAGLE, { seen: true, firstSeen: '2026-01-01' }, { lifer: { checklist: 'sample-1' } }).records.checklist, '');
});

// ---------- the files themselves ----------
const data = f => JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'docs', 'data', f), 'utf8'));

test('every living species with a sticker has its thumbnail, and the CDN is pinned to one commit', () => {
  const st = data('stickers.json'), avilist = data('avilist.json');
  assert.match(st.cdn, /^https:\/\/cdn\.jsdelivr\.net\/gh\/alchaincyf\/huashu-bird-sticker@[0-9a-f]{40}\/$/);
  assert.match(st.credit, /CC BY 4\.0/);
  const none = new Set(st.none);
  const missing = avilist.species.filter(r => !none.has(r[0]))
    .filter(r => !fs.existsSync(path.join(__dirname, '..', 'docs', 'stickers', r[0].replace(/ /g, '_') + '.webp')));
  assert.deepEqual(missing.map(r => r[0]), []);
  const living = avilist.species.filter(r => !r[7]).length;
  const livingWithout = avilist.species.filter(r => !r[7] && none.has(r[0])).length;
  assert.ok(livingWithout / living < 0.01, livingWithout + ' living species have no sticker');
});

test('AviList range text is there for nearly every species', () => {
  const r = data('ranges.json'), avilist = data('avilist.json');
  assert.ok(Object.keys(r.ranges).length > avilist.species.length * 0.95);
  assert.match(r.ranges['Aquila audax'], /Australia/);
});

// ---------- the range map (GBIF records by season) ----------

/** Builds a tiny Mapbox Vector Tile by hand: one layer, point features with properties. */
function mvt(features, extent = 4096) {
  const varint = n => { const out = []; do { let b = n % 128; n = Math.floor(n / 128); if (n) b |= 128; out.push(b); } while (n); return out; };
  const zz = n => (n < 0 ? -2 * n - 1 : 2 * n);
  const field = (num, type, bytes) => [...varint(num * 8 + type), ...(type === 2 ? varint(bytes.length) : []), ...bytes];
  const str = s => [...Buffer.from(s)];
  const keys = ['total', 'geohash'], values = [];
  const valueIndex = v => { let i = values.findIndex(x => x === v); if (i < 0) { values.push(v); i = values.length - 1; } return i; };
  const feats = features.map(f => {
    const tags = [0, valueIndex(f.total), 1, valueIndex(f.geohash)];
    const geom = [1 + 8 * 1, zz(f.x), zz(f.y)];                // MoveTo, one point
    return field(2, 2, [...field(2, 2, tags.flatMap(varint)), ...field(3, 0, varint(1)), ...field(4, 2, geom.flatMap(varint))]);
  });
  const vals = values.map(v => field(4, 2, typeof v === 'number' ? field(5, 0, varint(v)) : field(1, 2, str(v))));
  const layer = [...field(15, 0, varint(2)), ...field(1, 2, str('occurrence')), ...feats.flat(),
    ...keys.flatMap(k => field(3, 2, str(k))), ...vals.flat(), ...field(5, 0, varint(extent))];
  return new Uint8Array(field(3, 2, layer));
}

test('readMvtPoints_: reads points and their properties from a vector tile', () => {
  ctx.BUF = mvt([{ x: 10, y: 20, total: 5, geohash: 'gcp' }, { x: 300, y: 7, total: 70000, geohash: 'u10' }], 1024);
  ctx.TextDecoder = TextDecoder;
  const t = plain(run('readMvtPoints_(BUF)'));
  assert.equal(t.extent, 1024);
  assert.deepEqual(t.points.map(p => [p.x, p.y, p.total, p.props.geohash]), [[10, 20, 5, 'gcp'], [300, 7, 70000, 'u10']]);
});

test('geohashBox_ and mercator_: grid cells and the map projection', () => {
  const b = call('geohashBox_', 'gcp');                   // London
  assert.ok(b.lat[0] < 51.5 && b.lat[1] > 51.5 && b.lon[0] < -0.1 && b.lon[1] > -0.1);
  assert.equal(call('geohashBox_', 'a!'), null);
  assert.deepEqual(call('mercator_', 0, 0), [0.5, 0.5]);
  const [x, y] = call('mercator_', 85, 180);
  assert.equal(x, 1);
  assert.ok(y >= 0 && y < 0.005);                          // the map stops at 85°N
});

test('seasonCells_: June–July, December–January or both, and strays left out for common birds', () => {
  const f = (geohash, total) => ({ props: { geohash }, total });
  const cells = call('seasonCells_', [f('gcp', 900000), f('u10', 2), f('gcq', 5)], [f('gcp', 400000), f('ezs', 300000)]);
  assert.deepEqual(cells.map(c => [c.hash, c.season]).sort(), [['ezs', 'december'], ['gcp', 'both']]);   // 2 and 5 records: strays
  const rare = call('seasonCells_', [f('u10', 1)], [f('u10', 2), f('gcp', 1)]);
  assert.deepEqual(rare.map(c => [c.hash, c.season]).sort(), [['gcp', 'december'], ['u10', 'both']]);   // a rare bird keeps them all
});

test('seasonCells_: a few winter records in a busy summer cell don\'t make it year-round', () => {
  const f = (geohash, total) => ({ props: { geohash }, total });
  // Like the Hobby in southern England: 3,000 summer records, 8 in winter (stragglers, mistakes, wrong dates)
  const hobby = call('seasonCells_', [f('gcp', 3000), f('u10', 400)], [f('gcp', 8), f('u10', 60)]);
  assert.deepEqual(hobby.map(c => [c.hash, c.season]).sort(), [['gcp', 'june'], ['u10', 'both']]);   // 60 of 400 is enough
  // And the other way round: a winter visitor with a few summer records
  assert.deepEqual(call('seasonCells_', [f('ezs', 5)], [f('ezs', 900)]).map(c => c.season), ['december']);
});

test('rangeMapSvg_: the cells by season, your sightings, and a frame around the range', () => {
  const box = (lat, lon) => ({ lat: [lat, lat + 1.4], lon: [lon, lon + 1.4] });
  const cells = [{ hash: 'a', box: box(51, -1), season: 'both', total: 9 }, { hash: 'b', box: box(64, -20), season: 'june', total: 9 }];
  const world = { features: [{ geometry: { type: 'Polygon', coordinates: [[[-10, 50], [2, 50], [2, 60], [-10, 60], [-10, 50]]] } }] };
  const svg = call('rangeMapSvg_', cells, world, [[52.6, 1.2]]);
  assert.match(svg, /^<svg class="range-map" viewBox="[-\d. ]+"/);
  assert.equal((svg.match(/<g class="june" filter="url\(#range-smooth\)"><rect/g) || []).length, 1);   // each season smoothed on its own
  assert.equal((svg.match(/<g class="both" filter="url\(#range-smooth\)"><rect/g) || []).length, 1);
  assert.match(svg, /<feGaussianBlur stdDeviation="[\d.]+"\/><feColorMatrix/);
  assert.equal((svg.match(/<circle/g) || []).length, 1);
  assert.match(svg, /class="land" d="M/);
  const [, , w, h] = svg.match(/viewBox="([^"]+)"/)[1].split(' ').map(Number);
  assert.ok(Math.abs(w / h - 1.5) < 0.01);                   // always 3:2
  assert.equal(call('rangeMapSvg_', [], world, []), '');     // nothing to show
});

test('sightings are kept per species, rounded to about 10 km, for the map', () => {
  ctx.ROWS = [['Submission ID', 'Common Name', 'Scientific Name', 'Latitude', 'Longitude', 'Date'],
    ['S1', 'Gray Heron', 'Ardea cinerea', '51.5074', '-0.1278', '2024-01-01'],
    ['S2', 'Gray Heron', 'Ardea cinerea', '51.5099', '-0.1301', '2024-01-02'],
    ['S3', 'Gray Heron', 'Ardea cinerea', 'x', '', '2024-01-03']];
  ctx.AVILIST = data('avilist.json');
  run('var CL = loadChecklist_(AVILIST); var IDX = { bySci: CL.bySci, byCommon: CL.byCommon, fixes: new Map() }');
  const heron = run('CL.bySci.get("ardea cinerea")');
  const st = run('speciesStats_(ROWS, IDX)').species[heron];
  assert.deepEqual(plain([...st.points.values()]), [[51.5, -0.1]]);    // two nearby records, one point; the bad one ignored
});

test('names in other languages: one file per language, in AviList order, with the picker list', () => {
  const avilist = data('avilist.json');
  const langs = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'docs', 'data', 'names', 'languages.json'), 'utf8'));
  assert.ok(langs.languages.length >= 40);
  assert.match(langs.source, /IOC World Bird List/);
  const bull = avilist.species.findIndex(s => s[0] === 'Pyrrhula pyrrhula');
  for (const [code, name] of [['fr', 'Bouvreuil pivoine'], ['de', 'Gimpel'], ['es', 'Camachuelo común']]) {
    const f = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'docs', 'data', 'names', code + '.json'), 'utf8'));
    assert.equal(f.count, avilist.species.length, code + ' is out of step with avilist.json: rebuild with tools/build-names.js');
    assert.equal(f.names[bull], name);
  }
});

test('sounds: each recording gets a label and the credit its licence asks for', () => {
  const s = call('soundInfo_', { id: '757203', type: 'song', length: '0:19', rec: 'nick talbot', cnt: 'Australia',
    lic: 'https://creativecommons.org/licenses/by-nc-sa/4.0/', file: 'https://xeno-canto.org/757203/download' });
  assert.equal(s.label, 'Song · 0:19 · Australia');
  assert.equal(s.credit, 'XC757203 by nick talbot, CC BY-NC-SA 4.0');
  assert.equal(s.page, 'https://xeno-canto.org/757203');
  assert.equal(call('soundInfo_', { id: '1', type: 'alarm call, flight call', lic: '' }).type, 'Call');
  assert.equal(call('soundInfo_', { id: '2', type: 'emus', lic: '' }).type, 'Sound');     // anything else
});

test('Explore: recent sightings become the species you haven\'t seen, by family', () => {
  ctx.AVILIST = data('avilist.json');
  run('var CLX = loadChecklist_(AVILIST)');
  const idx = sci => run('CLX.bySci.get("' + sci.toLowerCase() + '")');
  const code = sci => run('CLX.species[' + idx(sci) + '].code');
  ctx.REPLY = { ok: true, species: [
    { code: code('Erithacus rubecula'), date: '2026-11-17', loc: 'Minsmere RSPB' },
    { code: code('Pyrrhula pyrrhula'), date: '2026-11-16', loc: '' },
    { code: code('Panurus biarmicus'), date: '2026-11-15', loc: 'Minsmere RSPB' },
    { code: 'notacode9', date: '2026-11-15', loc: '' }] };
  ctx.SEEN = new Set([idx('Erithacus rubecula')]);
  const r = plain(run('exploreList_(REPLY, CLX, SEEN)'));
  assert.equal(r.total, 3);
  assert.equal(r.newCount, 2);                        // the robin is already on the list
  assert.equal(r.unmatched, 1);
  assert.deepEqual(r.families.map(f => [f.familyLatin, f.birds.map(b => b.common)]),
    [['Panuridae', ['Bearded Reedling']], ['Fringillidae', ['Eurasian Bullfinch']]]);   // checklist order
  assert.deepEqual(r.families[1].birds[0], { i: idx('Pyrrhula pyrrhula'), sci: 'Pyrrhula pyrrhula', common: 'Eurasian Bullfinch', date: '2026-11-16', loc: '' });
  assert.equal(plain(run('exploreList_(null, CLX, SEEN)')).total, 0);
  // Rarities: the birds you've seen are listed too, marked, but still don't count as new
  const all = plain(run('exploreList_(REPLY, CLX, SEEN, { all: true })'));
  assert.equal(all.newCount, 2);
  const robin = all.families.flatMap(f => f.birds).find(b => b.sci === 'Erithacus rubecula');
  assert.equal(robin.seen, true);
  assert.equal(all.families.flatMap(f => f.birds).filter(b => b.seen).length, 1);
});

test('Explore: new birds become map pins, one per place, busiest first; birders\' own places marked, no position no pin', () => {
  ctx.AVILIST = data('avilist.json');
  run('var CLX = loadChecklist_(AVILIST)');
  const code = sci => run('CLX.species[CLX.bySci.get("' + sci.toLowerCase() + '")].code');
  ctx.REPLY = { ok: true, species: [
    { code: code('Pyrrhula pyrrhula'), date: '2026-11-16', loc: 'Dunwich Heath', lat: 52.25, lng: 1.62, hotspot: 'L22' },
    { code: code('Panurus biarmicus'), date: '2026-11-15', loc: 'Minsmere RSPB', lat: 52.2472, lng: 1.6204, hotspot: 'L11' },
    { code: code('Botaurus stellaris'), date: '2026-11-14', loc: 'Minsmere RSPB', lat: 52.2472, lng: 1.6204, hotspot: 'L11' },
    { code: code('Cygnus columbianus'), date: '2026-11-13', loc: '' }] };              // no position from eBird
  const pins = plain(run('explorePins_(exploreList_(REPLY, CLX, new Set()).families)'));
  assert.deepEqual(pins.map(p => [p.loc, p.hotspot, p.birds.map(b => b.common).sort()]), [
    ['Minsmere RSPB', 'L11', ['Bearded Reedling', 'Eurasian Bittern']],
    ['Dunwich Heath', 'L22', ['Eurasian Bullfinch']]]);
  ctx.REPLY2 = { ok: true, species: [{ code: code('Pyrrhula pyrrhula'), date: '2026-11-16', loc: 'Back garden', lat: 52.1, lng: 1.4, personal: true }] };
  const mine = plain(run('explorePins_(exploreList_(REPLY2, CLX, new Set()).families)'));
  assert.deepEqual([mine[0].loc, mine[0].hotspot, mine[0].personal], ['Back garden', '', true]);   // a birder's own place: a pin, no hotspot link
  assert.deepEqual([pins[0].lat, pins[0].lng], [52.2472, 1.6204]);
  assert.deepEqual(plain(run('explorePins_(null)')), []);
});

test('Explore filtered to a borough: only the birds last reported inside it', () => {
  // A small box round Minsmere: Dunwich Heath, a little to the north, is outside; the swan has no position at all
  ctx.BOX = [[[[1.619, 52.246], [1.622, 52.246], [1.622, 52.249], [1.619, 52.249], [1.619, 52.246]]]];
  const inside = plain(run('[...exploreInArea_(exploreList_(REPLY, CLX, new Set()).families, areaOf_(BOX))]'));
  assert.deepEqual(inside.map(sci => plain(run('CLX.species[CLX.bySci.get("' + sci.toLowerCase() + '")].common'))).sort(), ['Bearded Reedling', 'Eurasian Bittern']);
  assert.deepEqual(plain(run('[...exploreInArea_(null, areaOf_(BOX))]')), []);
});

test('Explore by place: each place with its birds, busiest first, and birds with no place last', () => {
  const places = plain(run('explorePlaces_(exploreList_(REPLY, CLX, new Set()).families)'));
  assert.deepEqual(places.map(p => [p.loc, p.birds.map(b => b.common).sort()]), [
    ['Minsmere RSPB', ['Bearded Reedling', 'Eurasian Bittern']],
    ['Dunwich Heath', ['Eurasian Bullfinch']],
    ['', ['Tundra Swan']]]);                                  // eBird gave no position: under no place, at the end
  assert.equal(places[0].birds[0].date !== undefined, true);   // the list's own bird, with everything it shows
  assert.deepEqual(plain(run('explorePlaces_(null)')), []);
});

test('Explore search: names starting with the text first, then words, then anywhere; pins before places', () => {
  ctx.ITEMS = [
    { name: 'Suffolk', kind: 'county' }, { name: 'West Sussex', kind: 'county' }, { name: 'Sussex', kind: 'county' },
    { name: 'Minsmere RSPB', kind: 'pin' }, { name: 'Minas Gerais', kind: 'state' }, { name: 'Côte d\'Ivoire', kind: 'country' },
    { name: 'East Suffolk Marshes', kind: 'pin' }];
  const names = q => plain(run('placeSearch_(ITEMS, ' + JSON.stringify(q) + ', 8)')).map(x => x.name);
  assert.deepEqual(names('suss'), ['Sussex', 'West Sussex']);                 // starts with, then a later word
  assert.deepEqual(names('SUFF'), ['Suffolk', 'East Suffolk Marshes']);
  assert.deepEqual(names('min'), ['Minsmere RSPB', 'Minas Gerais']);          // the pin on the map first
  assert.deepEqual(names('cote d'), ['Côte d\'Ivoire']);                      // accents and apostrophes don't matter
  ctx.MORE = [{ name: 'Nord', kind: 'state' }, { name: 'Norfolk', kind: 'county' }, { name: 'Norway', kind: 'country' },
    { name: 'Florida', kind: 'state', where: 'Puerto Rico' }, { name: 'Florida', kind: 'state', where: 'United States', home: true }];
  assert.deepEqual(plain(run('placeSearch_(MORE, "florida", 8)')).map(x => x.where), ['United States', 'Puerto Rico']);   // where you've birded first
  assert.deepEqual(plain(run('placeSearch_(MORE, "nor", 8)')).map(x => x.name), ['Norway', 'Nord', 'Norfolk']);   // countries, then states, then counties
  ctx.BIRDS = [{ name: 'Hen Harrier', kind: 'bird' }, { name: 'Henan', kind: 'state' }, { name: 'Northern Harrier', kind: 'bird' }];
  assert.deepEqual(plain(run('placeSearch_(BIRDS, "hen", 8)')).map(x => x.name), ['Henan', 'Hen Harrier']);           // places before birds, when equally good
  assert.deepEqual(plain(run('placeSearch_(BIRDS, "harrier", 8)')).map(x => x.name), ['Hen Harrier', 'Northern Harrier']);   // a bird's later word
  assert.deepEqual(names('s'), []);                                            // too short to search
  assert.equal(plain(run('placeSearch_(ITEMS, "s", 2)')).length, 0);
  assert.equal(plain(run('placeSearch_(ITEMS, "ss", 2)')).length, 2);         // at most max
});

test('Explore areas: inside or near the edge counts; inside a neighbour does not; offshore goes to the nearest land', () => {
  // Two squares side by side (1 degree each, near 56°N): "Here" on the left, a neighbour on the right; sea elsewhere
  run('var HERE = areaOf_([[[[0, 56], [1, 56], [1, 57], [0, 57], [0, 56]], [[0.4, 56.4], [0.6, 56.4], [0.6, 56.6], [0.4, 56.6], [0.4, 56.4]]]]);' +
      'var NEXT = areaOf_([[[[1, 56], [2, 56], [2, 57], [1, 57], [1, 56]]]]);');
  const ok = (lat, lng, sea) => run('placeInArea_(' + lat + ', ' + lng + ', HERE, [HERE, NEXT], 2' + (sea ? ', ' + sea : '') + ')');
  assert.equal(ok(56.2, 0.2), true);           // inside
  assert.equal(ok(56.5, 0.5), true);           // in the hole with nothing there (a lake): Here is the nearest land
  run('var ENCLAVE = areaOf_([[[[0.4, 56.4], [0.6, 56.4], [0.6, 56.6], [0.4, 56.6], [0.4, 56.4]]]]);');
  assert.equal(run('placeInArea_(56.5, 0.5, HERE, [HERE, NEXT, ENCLAVE], 2)'), false);   // the hole is another area (an enclave)
  assert.equal(ok(56.5, 1.02), true);          // just over the border (about 1.2 km): outlines are approximate
  assert.equal(ok(56.5, 1.1), false);          // well inside the neighbour (about 6 km)
  assert.equal(ok(56.5, -0.2), true);          // 12 km out to sea, and Here is the nearest land
  assert.equal(ok(56.5, -0.2, 10), false);     // ... but not if offshore sightings must be within 10 km
  assert.equal(ok(55.9, 0.2), true);           // off the south coast, nearest to Here
  assert.equal(ok(55.9, 1.8), false);          // off the south coast, nearer the neighbour's shore
  assert.equal(run('inArea_(HERE, 56.2, 0.2)'), true);
  assert.equal(run('inArea_(null, 56.2, 0.2)'), false);
  assert.ok(Math.abs(run('kmFromArea_(HERE, 56.5, -0.1, 50)') - 6.2) < 0.3);   // 0.1° of longitude at 56.5°N is about 6.2 km
  assert.equal(run('kmFromArea_(HERE, 56.5, -3, 50)'), Infinity);              // clearly further than asked about
});

test('Explore search groups: hotspots, places and birds kept apart, the best-matching group first', () => {
  ctx.MIXED = [
    { name: 'Suffolk', kind: 'county' }, { name: 'West Suffolk Marshes', kind: 'pin' }, { name: 'Sufflé Warbler', kind: 'bird' },
    { name: 'Eurasian Bittern', kind: 'bird', home: true }, { name: 'Bittern Hide', kind: 'pin' }, { name: 'Little Bittern', kind: 'bird' },
    { name: 'Henan', kind: 'state' }, { name: 'Hen Harrier', kind: 'bird' }, { name: 'Norway', kind: 'country' }];
  const groups = q => plain(run('searchGroups_(MIXED, ' + JSON.stringify(q) + ', 5)')).map(g => g.label + ': ' + g.items.map(x => x.name).join(', '));
  assert.deepEqual(groups('suff'), ['Places: Suffolk', 'Birds: Sufflé Warbler', 'Pinned on the map: West Suffolk Marshes']);   // the starts-with matches first
  assert.deepEqual(groups('bittern'), ['Pinned on the map: Bittern Hide', 'Birds: Eurasian Bittern, Little Bittern']);    // yours first within the birds
  // eBird hotspots are a group of their own; a place wins a tie with them, and among hotspots the most-birded comes first
  ctx.HS = [{ kind: 'hotspot', name: 'Suffolk Water Park', weight: 67 }, { kind: 'hotspot', name: 'Suffolk Coast NNR', weight: 250 },
    { kind: 'county', name: 'Suffolk' }];
  assert.deepEqual(plain(run('searchGroups_(HS, "suff", 5)')).map(g => g.label + ': ' + g.items.map(x => x.name).join(', ')),
    ['Places: Suffolk', 'eBird hotspots: Suffolk Coast NNR, Suffolk Water Park']);
  assert.deepEqual(groups('hen'), ['Places: Henan', 'Birds: Hen Harrier']);                                                // equally good: places before birds
  // Places where you've birded before far-off ones, even bigger ones: "nor" finds Norfolk before North Korea
  ctx.NOR = [{ name: 'North Korea', kind: 'country' }, { name: 'Norway', kind: 'country' }, { name: 'Norfolk', kind: 'county', home: true }];
  assert.deepEqual(plain(run('searchGroups_(NOR, "nor", 5)'))[0].items.map(x => x.name), ['Norfolk', 'Norway', 'North Korea']);
  assert.deepEqual(groups('x'), []);
  assert.equal(plain(run('searchGroups_(MIXED, "e", 5)')).length, 0);
});

test('other-names.json: other names GBIF uses, for AviList species it doesn\'t know by name', () => {
  const avilist = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'docs', 'data', 'avilist.json'), 'utf8'));
  const other = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'docs', 'data', 'other-names.json'), 'utf8'));
  const living = new Set(avilist.species.filter(s => !s[7]).map(s => s[0]));
  const all = new Set(avilist.species.map(s => s[0]));
  for (const [sci, alt] of Object.entries(other.renamed)) {
    assert.ok(living.has(sci), sci + ' is a living AviList species');
    assert.ok(!all.has(alt), alt + ' (for ' + sci + ') is not another AviList species\' name');
  }
  for (const sci of Object.keys(other.splitFrom)) {
    assert.ok(living.has(sci), sci + ' is a living AviList species');
    assert.ok(!(sci in other.renamed), sci + ' is a renaming or a split, not both');
  }
  // The examples that found the problem
  assert.equal(other.renamed['Trichoglossus concinnus'], 'Glossopsitta concinna');   // Musk Lorikeet
  assert.equal(other.splitFrom['Butorides atricapilla'], 'Butorides striata');       // Little Heron, from Striated Heron
  assert.equal(other.renamed['Fringillaria capensis'], 'Emberiza capensis');         // Cape Bunting, moved genus
  assert.equal(other.renamed['Strigops habroptilus'], 'Strigops habroptila');        // Kakapo, spelled differently
});

test('About the bird: a habits paragraph written by code from the trait data, only from what it has', () => {
  const h = t => run('habitsText_(' + JSON.stringify(t) + ')');
  assert.equal(h({ migration: 'Migratory', habitat: 'Wetland', diet: 'Invertebrate', lifestyle: 'Ground', nest: ['Cup'], nestSite: ['Tree'], clutchMax: 5 }),
    'A migrant of wetlands. It feeds mainly on invertebrates, usually on the ground. It builds a cup nest in trees, laying up to 5 eggs.');
  assert.equal(h({ migration: 'Sedentary', habitat: 'Forest', diet: 'Fruit', nest: ['Tree cavity'], nestSite: ['Tree'] }), 'A resident of forests. It feeds mainly on fruit. It nests in a tree hole.');   // not "a tree hole in trees"
  // Cuckoos, and birds that lay without a nest
  assert.equal(h({ diet: 'Invertebrate', nest: ['Other bird\'s nest'], clutchMax: 18 }), 'It feeds mainly on invertebrates. It lays its eggs in other birds\' nests.');   // 18 is a season's, not a clutch
  assert.equal(h({ nest: ['No nest'], nestSite: ['Rock'], clutchMax: 1 }), 'It lays up to 1 egg without building a nest, on rock.');
  // Island-only and flightless; and nothing at all when there's no data
  assert.equal(h({ habitat: 'Forest', islandOnly: true, flightless: true }), 'A bird of forests that breeds only on islands, and it cannot fly.');
  assert.equal(h({}), '');
  assert.equal(h(null), '');
});

test('About the bird: Wikipedia\'s summary only when the article is about this species, cut at a sentence', () => {
  const sp = { common: 'Grey-capped Pygmy Woodpecker' };
  const page = (title, extract, type) => ({ type: type || 'standard', title, extract, content_urls: { desktop: { page: 'https://en.wikipedia.org/wiki/' + title.replace(/ /g, '_') } } });
  ctx.WIKI_SP = sp;
  const w = p => plain(run('wikiSummary_(WIKI_SP, ' + JSON.stringify(p) + ')'));
  // The same bird, capitals and grey/gray aside
  const ok = w(page('Gray-capped pygmy woodpecker', 'The gray-capped pygmy woodpecker is a small woodpecker. It lives in Asia.'));
  assert.deepEqual(ok, { text: 'The gray-capped pygmy woodpecker is a small woodpecker. It lives in Asia.', title: 'Gray-capped pygmy woodpecker',
    url: 'https://en.wikipedia.org/wiki/Gray-capped_pygmy_woodpecker' });
  // A redirect to another species (a split filed under its parent), a disambiguation page, no text: none
  assert.equal(w(page('Little heron', 'The little heron is a small heron.')), null);
  assert.equal(w(page('Grey-capped pygmy woodpecker', 'May refer to:', 'disambiguation')), null);
  assert.equal(w(page('Grey-capped pygmy woodpecker', '')), null);
  // Hawaiian names: Wikipedia writes the ʻokina, AviList doesn't
  ctx.WIKI_AKO = { common: 'Akohekohe' };
  assert.ok(plain(run('wikiSummary_(WIKI_AKO, ' + JSON.stringify(page('ʻĀkohekohe', 'The ʻākohekohe is a Hawaiian honeycreeper.')) + ')')));
  // One of its other names will do
  assert.ok(plain(run('wikiSummary_(WIKI_SP, ' + JSON.stringify(page('Speckled woodpecker', 'A bird.')) + ', ["Speckled Woodpecker"])')));
  // A decimal point isn't the end of a sentence: nothing is lost from the middle
  const robin = 'The robin is small. Measuring 10.5–12.5 cm (4.1–4.9 in) in length, it has a red cap. It sings.';
  assert.equal(w(page('Grey-capped pygmy woodpecker', robin)).text, robin);
  // A long summary is cut at the end of a sentence, at about 110 words
  const long = Array.from({ length: 30 }, (_, i) => 'Sentence number ' + (i + 1) + ' has six words.').join(' ');
  const cut = w(page('Grey-capped pygmy woodpecker', long)).text;
  assert.ok(cut.endsWith('.') && cut.split(' ').length <= 110 && cut.split(' ').length > 90, cut.split(' ').length + ' words');
});

test('Milestones: the first lifer, every 100th (and the 10th, 50th, 150th, 250th and 750th), round numbers of families, and each new country, newest first', () => {
  const d = (y, m, day) => new Date(y, m - 1, day);
  // 250 lifers over a year, in 25 families of 10 (so the 10th and 25th families come along the way)
  ctx.MS_LIFERS = Array.from({ length: 250 }, (_, k) => ({ i: k, common: 'Bird ' + (k + 1), familyLatin: 'Fam' + Math.floor(k / 10),
    family: 'Family ' + Math.floor(k / 10), date: d(2025, 1, 1 + k) }));
  ctx.MS_COUNTRIES = { GB: { firstVisit: d(2025, 1, 1) }, TH: { firstVisit: d(2025, 7, 16) }, XX: { firstVisit: null } };
  const m = plain(run('milestones_(MS_LIFERS, MS_COUNTRIES, c => ({ GB: "United Kingdom", TH: "Thailand" })[c] || c)'));
  const keys = m.map(x => x.key);
  for (const k of ['lifers:1', 'families:1', 'lifers:10', 'lifers:50', 'lifers:100', 'lifers:150', 'lifers:200', 'lifers:250', 'families:10', 'families:25', 'country:GB', 'country:TH']) assert.ok(keys.includes(k), k);
  for (const k of ['lifers:2', 'lifers:25', 'lifers:300', 'country:XX']) assert.ok(!keys.includes(k), k);
  assert.deepEqual((({ title, detail }) => [title, detail])(m.find(x => x.key === 'lifers:1')), ['Your first lifer', 'Bird 1']);
  assert.deepEqual([...run('LIFER_STEPS_')].slice(0, 13), [1, 10, 50, 100, 150, 200, 250, 300, 400, 500, 600, 700, 750]);
  assert.ok(run('LIFER_STEPS_.includes(1100) && LIFER_STEPS_.includes(2300) && !LIFER_STEPS_.includes(1250)'));
  const l250 = m.find(x => x.key === 'lifers:250');
  assert.deepEqual([l250.title, l250.detail], ['Your 250th lifer', 'Bird 250']);
  const f10 = m.find(x => x.key === 'families:10');
  assert.deepEqual([f10.title, f10.detail], ['Your 10th family', 'Family 9 (Bird 91)']);
  assert.deepEqual((({ title, detail }) => [title, detail])(m.find(x => x.key === 'families:1')), ['Your first family', 'Family 0 (Bird 1)']);       // the bird that brought the 10th family
  assert.deepEqual(m.filter(x => x.kind === 'country').map(x => x.title + ': ' + x.detail), ['A new country: your 2nd: Thailand', 'Your first country: United Kingdom']);
  // Newest first; undated lifers are left out
  assert.equal(m[0].key, 'lifers:250');
  assert.deepEqual(plain(run('milestones_([{ i: 0, common: "A", familyLatin: "F", family: "F", date: null }], {})')), []);
  // A family of one species isn't named twice: the 10th family here is the Osprey's
  ctx.MS_OSPREY = Array.from({ length: 10 }, (_, k) => ({ i: k, common: k === 9 ? 'Osprey' : 'Bird ' + k, familyLatin: 'F' + k,
    family: k === 9 ? 'Osprey' : 'Family ' + k, date: d(2025, 1, 1 + k) }));
  assert.equal(plain(run('milestones_(MS_OSPREY, {})')).find(x => x.key === 'families:10').detail, 'Osprey');
  assert.equal(run('ordinal_(1) + ordinal_(2) + ordinal_(3) + ordinal_(11) + ordinal_(22) + ordinal_(113)'), '1st2nd3rd11th22nd113th');
});

test('Next milestones: how close you are to your next lifer and family milestones', () => {
  ctx.NX = Array.from({ length: 649 }, (_, k) => ({ i: k, familyLatin: 'F' + (k % 109), date: new Date(2025, 0, 1) }));
  assert.deepEqual(plain(run('nextMilestones_(NX)')), [
    { kind: 'lifers', next: 700, toGo: 51, have: 649, prev: 600, title: 'Your 700th lifer' },
    { kind: 'families', next: 125, toGo: 16, have: 109, prev: 100, title: 'Your 125th family' }]);
  // At the very start: the first of each
  assert.deepEqual(plain(run('nextMilestones_([])')).map(x => [x.title, x.toGo]), [['Your first lifer', 1], ['Your first family', 1]]);
  // Exactly on a milestone: the next one, all of the way still to go
  ctx.NX = Array.from({ length: 100 }, (_, k) => ({ i: k, familyLatin: 'F', date: new Date(2025, 0, 1) }));
  assert.deepEqual(plain(run('nextMilestones_(NX)'))[0], { kind: 'lifers', next: 150, toGo: 50, have: 100, prev: 100, title: 'Your 150th lifer' });
});

test('Friends: what\'s shared is names, dates and countries only, and two lists compare by species and family', () => {
  ctx.AVILIST = data('avilist.json');
  run('var CLF = loadChecklist_(AVILIST)');
  const idx = sci => run('CLF.bySci.get("' + sci.toLowerCase() + '")');
  const robin = idx('Erithacus rubecula'), wren = idx('Pyrrhula pyrrhula'), crow = idx('Corvus corone'), swan = idx('Cygnus olor');
  ctx.SH_D = { lifers: [{ i: robin, date: new Date(2025, 0, 2) }, { i: wren, date: new Date(2025, 2, 4) }],
    stats: { species: { [robin]: { firstCountry: 'GB' }, [wren]: { firstCountry: 'FR' } } }, totals: { families: 2, countries: 2 } };
  const sh = plain(run('shareSummary_(SH_D, CLF, " Milo ", new Date(2026, 10, 28))'));
  assert.deepEqual(sh, { v: 1, name: 'Milo', made: '2026-11-28', totals: { species: 2, families: 2, countries: 2 },
    birds: [[run('CLF.species[' + robin + '].code'), '2025-01-02', 'GB'], [run('CLF.species[' + wren + '].code'), '2025-03-04', 'FR']] });
  // A friend's list, read safely: codes and scientific names both work; junk is skipped; unknown names are counted
  ctx.FR_S = { name: 'James', made: '2026-11-20', birds: [[run('CLF.species[' + robin + '].code'), '2025-06-01', 'GB'], ['Corvus corone', '2024-01-01', 'GB'],
    ['Cygnus olor', 'not a date', 'nowhere'], ['notabird9', '', ''], 'junk', [42]] };
  run('var FR = friendLifers_(FR_S, CLF)');
  assert.equal(run('FR.name'), 'James');
  assert.equal(run('FR.lifers.size'), 3);
  assert.equal(run('FR.unknown'), 1);
  assert.deepEqual(plain(run('FR.lifers.get(' + swan + ')')), { date: '', cc: '' });       // a bad date or country isn't passed on
  // Compared: one shared (the robin), one only mine (the wren), two only theirs (crow, swan)
  const c = plain(run('compareLists_([' + robin + ', ' + wren + '], FR.lifers, CLF)'));
  assert.equal(c.both, 1);
  assert.deepEqual(c.onlyMine, [wren]);
  assert.deepEqual(c.onlyTheirs, [swan, crow].sort((a, b) => a - b));
  assert.ok(c.families.every(f => f.mine !== f.theirs) && c.families.length === 3);
});

test('Friends: totals counted as yours are, the latest trip shared without places, and its possible lifers', () => {
  ctx.AVILIST = data('avilist.json');
  run('var CLF = loadChecklist_(AVILIST)');
  const idx = sci => run('CLF.bySci.get("' + sci.toLowerCase() + '")');
  const robin = idx('Erithacus rubecula'), hoopoe = idx('Upupa epops'), beeEater = idx('Merops apiaster');
  const code = i => run('CLF.species[' + i + '].code');
  // Your trip: species in the order first seen, countries from the stops' states, no places
  ctx.REPORT = { from: '2025-04-10', to: '2025-04-14', stops: [{ state: 'ES-AN', loc: 'Doñana', lat: 37, lng: -6 }, { state: 'ES-AN' }, { state: 'PT-08' }],
    species: [{ i: hoopoe }, { i: robin }, { i: beeEater }] };
  const trip = plain(run('shareTrip_(REPORT, CLF)'));
  assert.deepEqual(trip, { from: '2025-04-10', to: '2025-04-14', countries: ['ES', 'PT'], birds: [code(hoopoe), code(robin), code(beeEater)] });
  assert.ok(!JSON.stringify(trip).includes('Doñana'));
  assert.equal(run('shareTrip_({ from: "2025-01-01", to: "2025-01-01", stops: [], species: [] }, CLF)'), null);
  // A friend's trip: the birds on it you haven't seen
  ctx.FT = { trip: Object.assign({}, trip, { birds: trip.birds.concat(['notabird9']) }) };
  ctx.MINE = new Set([robin]);
  assert.deepEqual(plain(run('friendTrip_(FT, CLF, MINE)')), { from: '2025-04-10', to: '2025-04-14', countries: ['ES', 'PT'], birds: [hoopoe, robin, beeEater], newForMe: [hoopoe, beeEater] });
  assert.equal(run('friendTrip_({ trip: { from: "soon", to: "2025-01-01", birds: [] } }, CLF, MINE)'), null);
  assert.equal(run('friendTrip_({}, CLF, MINE)'), null);
  // A friend's totals: families and countries counted from their species
  ctx.FL = new Map([[robin, { cc: 'GB' }], [hoopoe, { cc: 'ES' }], [beeEater, { cc: 'ES' }]]);
  assert.deepEqual(plain(run('friendTotals_(FL, CLF)')), { species: 3, families: 3, countries: 2 });
  // Shared keys back to species: codes and scientific names, unknown ones counted
  assert.deepEqual(plain(run('speciesFromKeys_(["' + code(robin) + '", "Upupa epops", "nope1", "' + code(robin) + '"], CLF)')), { found: [robin, hoopoe], unknown: 1 });
});


test('Friends: birds filtered by first country and by rarity (IUCN status, that level or rarer)', () => {
  ctx.FCL = { species: [{ iucn: 'LC' }, { iucn: 'NT' }, { iucn: 'VU' }, { iucn: 'EN' }, { iucn: 'CR (PE)' }, { iucn: '' }] };
  ctx.FCC = i => ['GB', 'ES', 'ES', 'TH', 'TH', ''][i];
  const f = q => plain(run('filterBirds_([0, 1, 2, 3, 4, 5], ' + JSON.stringify(q) + ', FCC, FCL)'));
  assert.deepEqual(f({}), [0, 1, 2, 3, 4, 5]);
  assert.deepEqual(f({ cc: 'ES' }), [1, 2]);
  assert.deepEqual(f({ rarity: 'NT' }), [1, 2, 3, 4]);
  assert.deepEqual(f({ rarity: 'VU' }), [2, 3, 4]);
  assert.deepEqual(f({ rarity: 'EN' }), [3, 4]);
  assert.deepEqual(f({ cc: 'TH', rarity: 'VU' }), [3, 4]);
  assert.deepEqual(plain(run('birdCountries_([0, 1, 2, 3, 4, 5], FCC)')), [{ cc: 'ES', n: 2 }, { cc: 'TH', n: 2 }, { cc: 'GB', n: 1 }]);
});

test('Friends: a code\'s bird is chosen from your own birds, one per word, filled with well-known birds at random', () => {
  ctx.AVILIST = data('avilist.json');
  run('var CLF = loadChecklist_(AVILIST)');
  const idx = sci => run('CLF.bySci.get("' + sci.toLowerCase() + '")');
  assert.equal(run('shareWord_("European Robin")'), 'ROBIN');
  assert.equal(run('shareWord_("European Bee-eater")'), 'BEEEATER');
  assert.equal(run('shareWord_("ʻIʻiwi")'), 'IIWI');
  // Every word offered is one Lyrebird accepts
  const { shareWords } = require('../tools/build-share-words.js');
  const accepted = new Set(shareWords(ctx.AVILIST));
  ctx.LIF = ['Erithacus rubecula', 'Luscinia megarhynchos', 'Turdus merula', 'Alcedo atthis'].map(s => ({ i: idx(s) }));   // robin, nightingale, blackbird, kingfisher
  const few = plain(run('shareWordChoices_(LIF, CLF, () => true, 10, () => 0.5)'));
  assert.equal(few.length, 10);
  assert.deepEqual(few.slice(0, 4).map(c => [c.word, c.mine]), [['ROBIN', true], ['NIGHTINGALE', true], ['BLACKBIRD', true], ['KINGFISHER', true]]);
  assert.ok(few.slice(4).every(c => !c.mine));                                       // the rest filled from well-known birds
  assert.equal(new Set(few.map(c => c.word)).size, 10);                               // no word twice
  assert.ok(few.every(c => accepted.has(c.word)), few.map(c => c.word).join(' '));
  // Two birds with the same word: one choice, the one with a sticker
  ctx.TWO = [{ i: idx('Turdus viscivorus') }, { i: idx('Turdus philomelos') }];          // Mistle and Song Thrush
  ctx.STK = i => i === idx('Turdus philomelos');
  const two = plain(run('shareWordChoices_(TWO, CLF, STK, 1, () => 0.5)'));
  assert.deepEqual(two.map(c => [c.word, c.i]), [['THRUSH', idx('Turdus philomelos')]]);
  // Every well-known bird is on AviList, with a word Lyrebird accepts
  assert.ok(run('SHARE_FALLBACK_.every(s => CLF.bySci.has(s.toLowerCase()))'));
  assert.ok(plain(run('SHARE_FALLBACK_.map(s => shareWord_(CLF.species[CLF.bySci.get(s.toLowerCase())].common))')).every(w => accepted.has(w)));
});

test('Friends: your bests (day, trip, place, most-logged bird), a friend\'s milestones, and their birds near you', () => {
  ctx.AVILIST = data('avilist.json');
  run('var CLF = loadChecklist_(AVILIST)');
  const idx = sci => run('CLF.bySci.get("' + sci.toLowerCase() + '")');
  const robin = idx('Erithacus rubecula'), hoopoe = idx('Upupa epops'), beeEater = idx('Merops apiaster');
  // Bests: the biggest day and trip from the outings, the place with most species (by name, not shared), the bird on most checklists
  ctx.BD = { outings: { days: [{ date: '2025-04-11', species: 30, country: 'ES' }, { date: '2025-05-01', species: 12, country: 'GB' }],
    trips: [{ from: '2025-04-10', to: '2025-04-14', species: 61, country: 'ES' }] },
    stats: { species: { [robin]: { checklists: 40 }, [hoopoe]: { checklists: 3 } } } };
  ctx.BR = [['Submission ID', 'Common Name', 'Scientific Name', 'Location', 'State/Province', 'County', 'Date'],
    ['S1', 'European Robin', 'Erithacus rubecula', 'My garden', 'GB-ENG', 'Suffolk', '2025-05-01'],
    ['S2', 'Eurasian Hoopoe', 'Upupa epops', 'Doñana', 'ES-AN', 'Huelva', '2025-04-11'],
    ['S3', 'European Bee-eater', 'Merops apiaster', 'Doñana', 'ES-AN', 'Huelva', '2025-04-12'],
    ['S1', 'Eurasian Hoopoe', 'Upupa epops', 'My garden', 'GB-ENG', 'Suffolk', '2025-05-01'],
    ['S3', 'Greater Flamingo', 'Phoenicopterus roseus', 'Doñana', 'ES-AN', 'Huelva', '2025-04-12']];
  const b = plain(run('bests_(BD, BR, { bySci: CLF.bySci, byCommon: CLF.byCommon, fixes: new Map() }, CLF)'));
  assert.deepEqual(b.day, { date: '2025-04-11', species: 30, cc: 'ES' });
  assert.deepEqual(b.trip, { from: '2025-04-10', to: '2025-04-14', species: 61, countries: ['ES'] });
  assert.deepEqual(b.place, { species: 3, cc: 'ES', state: 'ES-AN', county: 'Huelva', name: 'Doñana' });     // two lists at one place
  assert.deepEqual(b.checklist, { species: 2, date: '2025-05-01', cc: 'GB', state: 'GB-ENG', county: 'Suffolk', name: 'My garden' });
  // A location's name is shared only if you choose
  ctx.BB = b;
  assert.ok(!('name' in plain(run('sharedSpot_(BB.place, false)'))));
  assert.equal(plain(run('sharedSpot_(BB.place, true)')).name, 'Doñana');
  assert.deepEqual([b.logged.i, b.logged.lists], [robin, 40]);
  // A friend's milestones, from their first dates and countries
  ctx.FL2 = new Map([[robin, { date: '2020-05-01', cc: 'GB' }], [hoopoe, { date: '2024-04-10', cc: 'ES' }], [beeEater, { date: '', cc: '' }]]);
  const ms = plain(run('friendMilestones_(FL2, CLF)'));
  assert.deepEqual(ms.map(m => m.key), ['country:ES', 'country:GB', 'families:1', 'lifers:1']);   // newest first; undated left out
  // Their birds near you: once each, at the nearest place, nearest first
  ctx.NR = { species: [{ code: run('CLF.species[' + hoopoe + '].code'), loc: 'Far', date: '2026-11-20', lat: 51.0, lng: 0 },
    { code: run('CLF.species[' + hoopoe + '].code'), loc: 'Near', date: '2026-11-21', lat: 51.45, lng: 0 },
    { code: run('CLF.species[' + beeEater + '].code'), loc: 'Somewhere', date: '2026-11-19', lat: 51.6, lng: 0 },
    { code: run('CLF.species[' + robin + '].code'), loc: 'Garden', date: '2026-11-22', lat: 51.5, lng: 0 }] };
  ctx.WANT = new Set([hoopoe, beeEater]);
  const near = plain(run('birdsNear_(NR, CLF, WANT, { lat: 51.5, lng: 0 })'));
  assert.deepEqual(near.map(x => [x.i, x.loc]), [[hoopoe, 'Near'], [beeEater, 'Somewhere']]);
  assert.ok(near[0].km > 5 && near[0].km < 6);
});

test('Friends: how someone appears: the colour they chose, else a steady one from their code; their bird, else one from their code\'s word', () => {
  ctx.AVILIST = data('avilist.json');
  run('var CLF = loadChecklist_(AVILIST)');
  const idx = sci => run('CLF.bySci.get("' + sci.toLowerCase() + '")');
  const chosen = plain(run('shareLook_({ look: { colour: "plum", bird: "Erithacus rubecula" } }, "GODWIT-1234-5678", CLF)'));
  assert.deepEqual(chosen, { colour: 'plum', hex: '#7a3f8f', i: idx('Erithacus rubecula') });
  // Nothing chosen: a bird whose name ends in GODWIT, and the same colour every time for the same code
  const a = plain(run('shareLook_({}, "GODWIT-1234-5678", CLF)')), b = plain(run('shareLook_({}, "GODWIT-1234-5678", CLF)'));
  assert.deepEqual(a, b);
  assert.equal(run('shareWord_(CLF.species[' + a.i + '].common)'), 'GODWIT');
  assert.ok(plain(run('SHARE_COLOURS_.map(c => c[0])')).includes(a.colour));
  // A colour Lyrebird doesn't know falls back to the steady one
  assert.equal(plain(run('shareLook_({ look: { colour: "neon" } }, "GODWIT-1234-5678", CLF)')).colour, a.colour);
  // The page's colours are the ones Lyrebird accepts
  const gs = fs.readFileSync(path.join(__dirname, '..', 'Lyrebird', 'Lyrebird.gs'), 'utf8');
  assert.deepEqual(JSON.parse(gs.match(/const SHARE_COLOURS_ = (\[[^\]]*\]);/)[1].replace(/'/g, '"')), plain(run('SHARE_COLOURS_.map(c => c[0])')));
});

test('Quizzes: saved exactly (birds, names offered, recordings), played again the same, described, and a best picked', () => {
  ctx.AVILIST = data('avilist.json');
  run('var CLF = loadChecklist_(AVILIST)');
  const sp = sci => 'CLF.species[CLF.bySci.get("' + sci.toLowerCase() + '")]';
  const four = ['Erithacus rubecula', 'Upupa epops', 'Merops apiaster', 'Cygnus olor'];
  run('var QZ = { by: "sound", mode: "choice", level: "hard", about: "Spain", birds: [' + four.map(sp) + '], options: [' + four.map(x => '[' + sp(x) + ', ' + sp('Pica pica') + ']') + '],' +
    ' recordings: [{ id: 11 }, { id: 22 }, { id: 33 }, { id: 44 }], score: 3 }');
  const rec = plain(run('quizRecord_(QZ, CLF)'));
  assert.deepEqual([rec.birds.length, rec.options[0].length, rec.sounds, rec.score, rec.level], [4, 2, ['11', '22', '33', '44'], 3, 'hard']);
  // Played again: the same birds, names and recordings (found by their xeno-canto number)
  ctx.REC = rec;
  ctx.SOUNDS = Object.fromEntries(four.map((x, n) => [x, [{ id: 9 }, { id: (n + 1) * 11 }]]));
  const again = run('quizFromRecord_(REC, CLF, SOUNDS)');
  assert.equal(again.problem, '');
  assert.deepEqual(plain(again.birds.map(b => b.sci)), four);
  assert.deepEqual(plain(again.recordings.map(r => r.id)), [11, 22, 33, 44]);
  assert.equal(again.options[2][1].sci, 'Pica pica');
  assert.ok(run('quizFromRecord_(Object.assign({}, REC, { birds: ["nope1"].concat(REC.birds.slice(1)) }), CLF, SOUNDS)').problem);
  assert.equal(run('quizTitle_(REC)'), 'Spain · by ear · lookalike names');
  assert.equal(run('quizTitle_({ by: "picture", mode: "typed" })'), 'own lifers · by picture · names typed');
  // The best: highest share named, the latest if tied
  ctx.QS = [{ at: 1, quiz: { score: 7, birds: Array(10) } }, { at: 3, quiz: { score: 9, birds: Array(10) } }, { at: 2, quiz: { score: 9, birds: Array(10) } }];
  assert.equal(run('bestQuiz_(QS).at'), 3);
  assert.equal(run('bestQuiz_([])'), null);
});

test('Quiz: a typed wrong answer is matched to the bird it names, to show beside the right one', () => {
  ctx.AVILIST = data('avilist.json');
  run('var CLF = loadChecklist_(AVILIST)');
  const idx = sci => run('CLF.bySci.get("' + sci.toLowerCase() + '")');
  assert.equal(run('quizNamed_("  eurasian blackcap ", CLF)'), idx('Sylvia atricapilla'));
  assert.equal(run('quizNamed_("Blackcap", CLF)'), null);                  // Eurasian or Bush Blackcap: no guessing
  assert.equal(run('quizNamed_("Thrush Nightingale", CLF)'), idx('Luscinia luscinia'));
  assert.equal(run('quizNamed_("Grey Heron", CLF)'), idx('Ardea cinerea'));
  assert.equal(run('quizNamed_("Gray Heron", CLF)'), idx('Ardea cinerea'));
  assert.equal(run('quizNamed_("sylvia borin", CLF)'), idx('Sylvia borin'));
  assert.equal(run('quizNamed_("a small brown bird", CLF)'), null);
});

test('Friends: lifers this year and this month, from first dates, with the newest', () => {
  ctx.FS = [{ i: 1, date: '2026-11-03' }, { i: 2, date: '2026-11-20' }, { i: 3, date: '2026-02-01' }, { i: 4, date: '2025-11-30' }, { i: 5, date: '' }];
  assert.deepEqual(plain(run('periodLifers_(FS, "2026")')), { n: 3, newest: { i: 2, date: '2026-11-20' } });
  assert.deepEqual(plain(run('periodLifers_(FS, "2026-11")')), { n: 2, newest: { i: 2, date: '2026-11-20' } });
  assert.deepEqual(plain(run('periodLifers_(FS, "2024")')), { n: 0, newest: null });
});

test('Friends: the rarest lifer in a period: IUCN status first, then the fewest world regions', () => {
  ctx.RCL = { species: [{ iucn: 'LC', regions: ['EU', 'AS', 'AF'] }, { iucn: 'LC', regions: ['AU'] }, { iucn: 'VU', regions: ['EU', 'AS'] }, { iucn: 'EN (PE)', regions: ['SA'] }] };
  ctx.RF = [{ i: 0, date: '2026-11-02' }, { i: 1, date: '2026-11-05' }, { i: 2, date: '2026-03-01' }, { i: 3, date: '2025-01-01' }];
  assert.deepEqual(plain(run('rarestLifer_(RF, "2026-11", RCL)')), { i: 1, date: '2026-11-05', status: 'LC', regions: 1 });   // one region beats three
  assert.equal(run('rarestLifer_(RF, "2026", RCL)').i, 2);                                                                   // Vulnerable beats both
  assert.equal(run('rarestLifer_(RF, "2025", RCL)').status, 'EN');
  assert.equal(run('rarestLifer_(RF, "2024", RCL)'), null);
});

test('pictureWidth_: a bird beside a person, to scale: its length across, but never standing taller than such a bird stands', () => {
  const w = (len, box, fam) => ctx.pictureWidth_(len, box, fam);
  // Side on, wide: its width in the picture is its length (a 550 mm duck filling 80% of the picture's width)
  const duck = { l: 0.1, t: 0.3, r: 0.9, b: 0.9, aspect: 0.7 };
  assert.ok(Math.abs(w(550, duck, 'Anatidae') - 550 / 0.8) < 1);
  // Standing, tall and narrow: a 1.3 m flamingo stands about 1.37 m, not the 3 m its narrow width alone would make it
  const flamingo = { l: 0.35, t: 0.05, r: 0.65, b: 0.95, aspect: 1.6 }, fw = w(1300, flamingo, 'Phoenicopteridae');
  const tall = (box, width) => (box.b - box.t) * box.aspect * width;
  assert.ok(Math.abs(tall(flamingo, fw) - 1300 * 1.05) < 1, 'flamingo stands ' + Math.round(tall(flamingo, fw)) + ' mm');
  assert.ok(tall(flamingo, fw) < 1750, 'shorter than a person');
  // An upright owl stands no taller than it is long; an ostrich much taller than its length
  const upright = { l: 0.25, t: 0.05, r: 0.75, b: 0.95, aspect: 1.3 };
  assert.ok(tall(upright, w(600, upright, 'Strigidae')) <= 600.5);
  assert.ok(tall(upright, w(1600, upright, 'Struthionidae')) > 2000);
});

test('How to recognise it: Wikipedia\'s Description section, its first sentences, without the measurements', () => {
  const article = [
    'The common eider is a large sea duck.', '', '== Taxonomy ==', 'Named by Linnaeus in 1758.', '=== Subspecies ===', 'Six are recognised.',
    '== Description ==', '',
    'The common eider is the largest of the four eider species, measuring 50 to 71 cm (19+1⁄2 to 28 in) in length, weighs 0.81 to 3.04 kg.',
    'It is distinguished by its bulky shape and large, wedge-shaped bill. The male is distinct, with its black and white plumage and green nape.',
    '=== Plumage ===', 'The female is a brown bird, but can still be readily distinguished from all ducks, except other eider species, on the basis of size and head shape.',
    '== Ecology ==', 'It eats mussels.'].join('\n');
  const r = plain(run('wikiRecognise_(' + JSON.stringify(article) + ')'));
  assert.equal(r.heading, 'Description');
  assert.match(r.text, /^It is distinguished by its bulky shape/);           // the sizes left out: the fact file shows them
  assert.match(r.text, /The female is a brown bird/);                           // a subsection's text kept, its heading not
  assert.ok(!/Plumage|mussels|Linnaeus/.test(r.text));
  // Shortened, at a sentence's end
  const long = plain(run('wikiRecognise_(' + JSON.stringify(article) + ', 20)'));
  assert.equal(long.text, 'It is distinguished by its bulky shape and large, wedge-shaped bill.');
  // "Identification" counts too; no such section, or too little, is nothing
  assert.equal(plain(run('wikiRecognise_("== Identification ==\\nA small brown bird with a pale eye-ring, a thin dark bill and a short notched tail.")')).heading, 'Identification');
  assert.equal(run('wikiRecognise_("== Behaviour ==\\nIt sings at dawn from a high perch over the reeds and scrub.")'), null);
  assert.equal(run('wikiRecognise_("== Description ==\\nSmall and brown.")'), null);
  // Fractions as one character
  assert.match(plain(run('wikiRecognise_("== Description ==\\nIts tail is long, about 4+3⁄4 in, and the bird is a slim, pale grey songbird of open woodland.")')).text, /4¾ in/);
});
