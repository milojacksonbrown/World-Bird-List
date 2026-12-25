// The Hide (docs/hide/), its habitats in turn: is each day fair, are its names and stickers real, and is it only linked as a test?
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const DOCS = path.join(__dirname, '..', 'docs'), read = f => fs.readFileSync(path.join(DOCS, f), 'utf8');
const { birdVolume } = require('../docs/hide/models.js');
const BIRDS = require('../docs/hide/birds.js');
const { WATCH, DAILY, plan, whereIs, straysOf, settles, habitatOn, sceneOn } = require('../docs/hide/day.js');
const HABITATS = [require('../docs/hide/wetland.js'), require('../docs/hide/forest.js'), require('../docs/hide/jungle.js'), require('../docs/hide/coast.js'), require('../docs/hide/grassland.js')];
const poolOf = place => BIRDS.filter(b => (b.habitats || []).includes(place.id));
// Each test below is run for every habitat
const each = (name, fn) => HABITATS.forEach(place => test(place.id + ': ' + name, () => fn(place, poolOf(place), straysOf(place))));
const DAYS = Array.from({ length: 60 }, (_, k) => new Date(Date.UTC(2026, 11, 1 + k)).toISOString().slice(0, 10));

each('the same date gives everyone the same day, and another date another', place => {
  const steps = d => JSON.stringify(plan(d, place).visits);
  assert.equal(steps('2026-12-25'), steps('2026-12-25'));
  assert.notEqual(steps('2026-12-25'), steps('2026-12-26'));
});

each('coming back brings a different fifteen, with all sorts each day; at least two scarce birds every day, rare ones about one day in ten, and every bird comes in time', (place, POOL) => {
  const { RARITY } = require('../docs/hide/day.js'), kinds = Math.min(6, new Set(POOL.map(b => b.where[0])).size), days = {}, many = Array.from({ length: 600 }, (_, k) => new Date(Date.UTC(2026, 0, 1 + k)).toISOString().slice(0, 10));
  for (const d of DAYS) {
    const birds = plan(d, place).birds;
    assert.equal(new Set(birds).size, 15, d);
    assert.ok(birds.filter(b => b.rarity === 'scarce').length >= 2, d + ' has fewer than two scarce birds');
    assert.ok(new Set(birds.map(b => b.where[0])).size >= kinds, d + ' has too few kinds of bird');
  }
  assert.ok(new Set(DAYS.map(d => plan(d, place).birds.map(b => b.id).sort().join())).size > 50, 'the days are shuffled, not the same few sets');
  for (const d of many) for (const b of plan(d, place).birds) days[b.id] = (days[b.id] || 0) + 1;
  for (const b of POOL) {
    assert.ok(days[b.id], b.id + ' never comes');
    if (b.when === 'night') continue;                   // (night birds: their own test)
    if (b.rarity === 'scarce') assert.ok(days[b.id] / many.length > RARITY.scarce.chance && days[b.id] / many.length < 0.65, b.id + ' (scarce) comes on ' + days[b.id] + ' of ' + many.length + ' days');
    else if (b.rarity) assert.ok(Math.abs(days[b.id] / many.length - RARITY[b.rarity].chance) < 0.06, b.id + ' (' + b.rarity + ') comes on ' + days[b.id] + ' of ' + many.length + ' days');
    else assert.ok(days[b.id] / many.length > 0.3, b.id + ' (common) comes on only ' + days[b.id] + ' of ' + many.length + ' days');
  }
});

each('on each of 60 days every common bird comes back several times, not always to the same spot, a scarce or rare one once or twice, a night bird only while it is dark, and there is always something to find', place => {
  const { DARK } = require('../docs/hide/day.js');
  for (const d of DAYS) {
    const day = plan(d, place);
    for (const b of day.birds) {
      const visits = day.visits[b.id] || [];
      if (b.when === 'night') {                         // (only at dawn or dusk, and then only in the dark part)
        assert.ok(DARK[day.time], d + ': ' + b.id + ' comes on a day watch');
        assert.ok(visits.length >= 1 && visits.every(v => v.from >= DARK[day.time][0] && v.from < DARK[day.time][1]), d + ': ' + b.id + ' comes outside the dark');
        continue;
      }
      if (b.rarity) {                                   // (a scarce or rare bird: once or twice, inside the watch)
        assert.ok(visits.length >= 1 && visits.length <= (b.rarity === 'rare' ? 1 : 2), d + ': ' + b.id + ' (' + b.rarity + ') comes ' + visits.length + ' times');
        assert.ok(visits.every(v => v.from >= 15 && v.to <= WATCH - 10), d + ': ' + b.id + ' comes too near the start or end');
        continue;
      }
      assert.ok(visits.length >= 4, d + ': ' + b.id + ' comes ' + visits.length + ' times');
      assert.ok(new Set(visits.map(v => v.spot.id)).size >= 2, d + ': ' + b.id + ' uses one spot only');
    }
    let quiet = 0;
    for (let t = 0; t < WATCH; t++) if (!day.birds.some(b => whereIs(day, b, t))) quiet++;
    assert.ok(quiet <= 6, d + ': nothing about for ' + quiet + ' s');
  }
});

each('the vagrant comes once, for long enough, after the start and well before the end; and every one gets its day', (place, POOL, STRAYS) => {
  // (vagrants are dealt like the birds, a whole round of them in turn: twice that many days always holds one whole round)
  const seen = new Set(), days = Array.from({ length: Math.max(60, STRAYS.length * 2) }, (_, k) => new Date(Date.UTC(2026, 11, 1 + k)).toISOString().slice(0, 10));
  for (const d of days) {
    const day = plan(d, place), visits = day.visits[day.vagrant.id];
    seen.add(day.vagrant.id);
    assert.equal(visits.length, 1, d);
    assert.ok(visits[0].from >= 40 && visits[0].to <= WATCH - 40, d + ': ' + visits[0].from + ' to ' + visits[0].to);
    assert.ok(visits[0].to - visits[0].from >= 20, d);
  }
  assert.equal(seen.size, STRAYS.length);
});

each('two birds never share a spot, and none jumps from place to place while it is in view', place => {
  for (const d of DAYS.slice(0, 12)) {
    const day = plan(d, place), all = Object.values(day.visits).flat();
    all.forEach((v, i) => all.slice(i + 1).forEach(w => assert.ok(v.spot !== w.spot || v.to <= w.from || w.to <= v.from, d + ': ' + v.spot.id)));
    for (const b of [...day.birds, day.vagrant]) for (let t = 0, was = null; t < WATCH; t += 0.05) {
      const at = whereIs(day, b, t);
      if (at && was) assert.ok(Math.hypot(at.x - was.x, at.y - was.y, at.z - was.z) < 26, d + ': ' + b.id + ' jumps at ' + t.toFixed(2));
      was = at;
    }
  }
});

each('the three layouts take turns, and in each every spot can be looked round to, with real cover to slip behind', place => {
  const cover = { wetland: ['reeds'], forest: ['fern'], jungle: ['bigleaf'], coast: ['marram', 'wrack'], grassland: ['tallmeadow', 'tallgoldmeadow'] }[place.id];
  assert.equal(place.SCENES.length, 3);
  DAYS.slice(1).forEach((d, k) => assert.notEqual(plan(d, place).place, plan(DAYS[k], place).place));
  for (const c of place.SCENES) {
    assert.equal(new Set(c.SPOTS.map(s => s.id)).size, c.SPOTS.length);
    for (const s of c.SPOTS) {
      if (s.kind !== 'air') assert.ok(Math.abs(s.x) + s.reach <= s.z * 0.98, c.scene + ': ' + s.id + ' is out of sight');
      if (s.behind) assert.ok(c.PLANTS.some(p => cover.includes(p.kind) && p.x === s.behind[0] && p.z === s.behind[1]), c.scene + ': ' + s.id + ' has nothing to hide behind');
      if (['post', 'stem'].includes(s.kind)) assert.ok(c.PLANTS.some(p => (s.kind === 'post' ? ['post'] : ['reeds', 'meadow', 'goldmeadow']).includes(p.kind) && Math.abs(p.x - s.x) < 32 && Math.abs(p.z - s.z) < 5), c.scene + ': ' + s.id + ' is in mid-air');
      if (s.kind === 'trunk') assert.ok(c.PLANTS.some(p => ['oak', 'pine', 'birch', 'kapok'].includes(p.kind) && Math.abs(p.x - s.x) < 30 && Math.abs(p.z - 3 - s.z) < 1), c.scene + ': ' + s.id + ' is on no tree');
      if (['mud', 'bank', 'water'].includes(s.kind)) assert.equal(c.ground(s.x, s.z)[1], s.kind === 'water', c.scene + ': ' + s.id);
    }
  }
});

test('the forest and the jungle have holes in their trees, on the side facing the hide, used only by birds that nest in them, and used', () => {
  const nesters = /Strigiformes|Piciformes|Psittaciformes|Trogoniformes|Paridae|Sittidae|Muscicapidae|Furnariidae/;
  for (const b of BIRDS) if (b.where.includes('hole')) assert.match(b.family, nesters, b.id);
  for (const place of HABITATS.filter(h => h.id === 'forest' || h.id === 'jungle')) {
    assert.ok(BIRDS.filter(b => (b.habitats || []).includes(place.id) && b.where.includes('hole')).length >= 8, place.id);
    for (const c of place.SCENES) {
      const holes = c.SPOTS.filter(s => s.kind === 'hole');
      assert.equal(holes.length, 2, c.scene);
      for (const s of holes) {
        const hole = c.PLANTS.find(p => p.kind === 'hole' && Math.abs(p.z - 2 - s.z) < 0.01), tree = hole && c.PLANTS.find(p => ['oak', 'pine', 'birch', 'kapok'].includes(p.kind) && Math.abs(Math.atan2(p.x, p.z) - Math.atan2(hole.x, hole.z)) < 0.001);
        assert.ok(tree && tree.z > hole.z, c.scene + ': ' + s.id + ' is in no tree');                                   // straight in front of a trunk, as seen from the hide
        assert.equal(s.cover, s.x, s.id);                                                                                // (it slips back into it)
      }
    }
    const used = DAYS.map(d => Object.values(plan(d, place).visits).flat().filter(v => v.spot.kind === 'hole').length);
    assert.ok(used.filter(Boolean).length >= DAYS.length / 2, place.id + ': ' + used);
  }
});

test('the coast has a sea cliff in every layout, with seabirds on its ledges, and birds of the open sea out over the water', () => {
  const coast = HABITATS.find(h => h.id === 'coast'), pool = BIRDS.filter(b => (b.habitats || []).includes('coast'));
  for (const c of coast.SCENES) {
    const ledges = c.SPOTS.filter(s => s.kind === 'cliff');
    assert.ok(ledges.length >= 6, c.scene + ': ' + ledges.length);
    for (const s of ledges) assert.ok(c.PLANTS.some(p => /cliff|stack/.test(p.kind) && Math.abs(Math.atan2(p.x, p.z) - Math.atan2(s.x, s.z)) < 0.4 && p.z > s.z), c.scene + ': ' + s.id + ' is on no cliff');
    assert.ok(c.SEA && c.HEADLAND, c.scene + ': the sea runs out to the horizon');
    assert.ok(c.SPOTS.some(s => s.kind === 'air' && s.z > 700 && s.y < 50), c.scene + ': somewhere low over the open sea');
  }
  assert.ok(pool.filter(b => b.where[0] === 'cliff').length >= 6);
  assert.ok(pool.filter(b => /Procellariiformes|Sulidae|Fregatidae|Stercorariidae/.test(b.family)).length >= 5);                 // shearwaters, petrels, albatrosses, gannets...
});

each('each layout has a tree to perch in; ducks, waders and the like never use it, and it is not empty for long', place => {
  const never = /Anseriformes|Podicipediformes|Phoenicopteriformes|Charadriiformes|Rallidae/;
  for (const b of BIRDS) if (b.perches) assert.ok(!never.test(b.family), b.id);
  place.SCENES.forEach(c => { const n = c.SPOTS.filter(s => s.kind === 'tree').length; assert.ok(n >= 4 && n % 4 === 0, c.scene + ': ' + n); });           // four places on each tree
  const used = DAYS.map(d => Object.values(plan(d, place).visits).flat().filter(v => v.spot.kind === 'tree').length);
  assert.ok(Math.min(...used) >= 1, 'some day nobody perches');
});

test('the birds in reserve, for the mountains and the desert: real names and families, a sticker, a model in every pose, and none of them in the game yet', () => {
  const RESERVE = require('../docs/hide/reserve.js'), list = JSON.parse(read('data/avilist.json')), stickers = JSON.parse(read('data/stickers.json')), common = new Map(list.species.map(s => [s[1], s]));
  for (const place of ['mountain', 'desert']) assert.ok(RESERVE.filter(b => b.habitats[0] === place).length >= 12, place);
  for (const b of RESERVE) {
    assert.ok(!BIRDS.some(g => g.id === b.id || g.sci === b.sci), b.id + ' is in the game already');
    assert.equal(new Set(b.names).size, 4, b.id);
    b.names.forEach(n => assert.ok(common.has(n), n + ' is in AviList'));
    const s = common.get(b.names[0]), f = list.families[s[3]];
    assert.equal(s[0], b.sci, b.id);
    assert.equal(b.family, list.orders[f[2]] + '/' + f[0], b.id);
    assert.ok(!(stickers.none || []).includes(b.sci) && fs.existsSync(path.join(DOCS, 'stickers', b.sci.replace(' ', '_') + '.webp')), b.sci);
    for (const pose of [...(b.shape ? ['stand', 'feed'] : []), ...(b.perchShape || b.perches ? ['perch'] : []), 'up', 'level', 'down']) assert.ok(birdVolume(b, pose), b.id + ' ' + pose);
  }
  assert.ok(!read('hide/index.html').includes('reserve.js'), 'the game does not load them');
});

test('the birds and vagrants: names and families as AviList has them, four different choices each, a sticker, and a model', () => {
  const list = JSON.parse(read('data/avilist.json')), stickers = JSON.parse(read('data/stickers.json')), common = new Map(list.species.map(s => [s[1], s]));
  assert.equal(new Set(BIRDS.map(b => b.id)).size, BIRDS.length, 'each is there once');
  for (const place of HABITATS) {
    const POOL = poolOf(place);
    assert.ok(POOL.length >= 30, place.id);
    straysOf(place).forEach(v => assert.ok(!(v.habitats || []).includes(place.id) && !POOL.some(b => b.names.includes(v.names[0])) && settles(v, place).length, place.id + ': ' + v.id + ' would be no surprise here, or has nowhere to go'));
  }
  for (const b of BIRDS) {
    assert.equal(new Set(b.names).size, 4);
    b.names.forEach(n => assert.ok(common.has(n), n + ' is in AviList'));
    const sp = common.get(b.names[0]), fam = list.families[sp[3]];
    assert.equal(sp[0], b.sci);
    assert.equal(b.family, list.orders[fam[2]] + '/' + fam[0]);
    assert.ok(!(stickers.none || []).includes(b.sci) && fs.existsSync(path.join(DOCS, 'stickers', b.sci.replace(' ', '_') + '.webp')), b.sci);
    for (const pose of [...(b.shape ? ['stand', 'feed'] : []), ...(b.perches ? ['perch'] : []), 'up', 'level', 'down']) assert.ok(birdVolume(b, pose).h > 0);
    for (const place of HABITATS.filter(h => (b.habitats || []).includes(h.id))) assert.ok(place.SCENES.every(c => c.SPOTS.some(s => b.where.includes(s.kind))), b.id + ' has somewhere to go');
  }
  assert.ok(read('hide/game.js').includes("'" + stickers.cdn + "stickers/'"), 'the stickers come from the same place as the app\'s');
});

test('the habitats take turns by the day, and most vagrants are birds of the other habitat', () => {
  const ids = HABITATS.map(h => h.id), days = Array.from({ length: 6 }, (_, k) => habitatOn('2026-12-2' + k, HABITATS).habitat.id);
  days.slice(1).forEach((h, k) => assert.notEqual(h, days[k]));
  for (const place of HABITATS) {
    const strays = straysOf(place), home = strays.filter(b => (b.habitats || []).some(h => h !== place.id && ids.includes(h)));
    assert.ok(home.length >= strays.length / 2, place.id + ': ' + home.length + ' of ' + strays.length);
  }
  assert.ok(straysOf(HABITATS[1]).some(b => b.id === 'bittern') && straysOf(HABITATS[0]).some(b => b.id === 'crossbill'), 'a bittern can turn up in the forest, a crossbill at the wetland');
});

test('no points: how a bird was named shows as its medal, on the card, at the end of the day and in How to play', () => {
  const game = read('hide/game.js'), day = read('hide/day.js');
  assert.equal(DAILY, 15);
  assert.doesNotMatch(game + day, /points|POINTS|PTS|\.cost\b|worth\(/, 'nothing scores points any more, and nothing costs them');
  assert.match(game, /HideNotebook\.medal\(Math\.max\(wrong \+ 1, read \? 2 : 1\)\)/, 'a bird just named gets the medal its tries earn (looked up: silver at best)');
  assert.doesNotMatch(game, /Your medals/, 'the end of the day shows its medals as frames, not as a line of words');
  assert.match(game, /class="hide-frame' \+ \(m \? '' : ' missed'\) \+ '"' \+ \(m \? ' data-medal="' \+ m/, 'each bird found sits in its medal frame at the end of the day');
  assert.match(game, /\['gold', 'Gold: first try'\]/, 'How to play shows the gold frame and what it means');
});

test('the powers: the tea makes you Caffeinated (birdsong) for 20 s, the sandwich is Food for thought (two names) for a minute; once each, one at a time, and no more time', () => {
  const { POWERS, LONGEST } = require('../docs/hide/day.js'), game = read('hide/game.js');
  assert.deepEqual(POWERS, { tea: { name: 'Caffeinated', seconds: 20 }, sandwich: { name: 'Food for thought', seconds: 60 } });
  assert.ok(LONGEST > WATCH, 'the birds are planned past sunset');
  assert.doesNotMatch(game, /until \+=/, 'nothing makes the watch longer: five minutes for everyone');
  assert.match(game, /const busy = POWERS\[name\] && active\(\)/, 'one power at a time');
  assert.match(game, /if \(found\.has\(bird\.id\)\) continue;/, 'only birds not found yet sing');
  assert.match(game, /slice\(0, Math\.max\(0, left\.length - 2\)\)/, 'two names are left');
  assert.match(game, /filter\(n => n !== bird\.names\[0\]\)/, 'never the right one crossed out');
});

each('the vagrant: still to come, here, then gone; and you are only asked to stay for it when it can still be seen', place => {
  const { vagrantAt, offer } = require('../docs/hide/day.js');
  for (const d of DAYS.slice(0, 30)) {
    const day = plan(d, place), v = day.visits[day.vagrant.id][0], seen = t => !!whereIs(day, day.vagrant, t);
    assert.equal(vagrantAt(day, 0), 'coming');
    assert.equal(vagrantAt(day, v.from + 1), 'here');
    assert.equal(vagrantAt(day, v.to), 'gone');
    let was = 'coming';
    for (let t = 0; t < WATCH; t++) { const now = vagrantAt(day, t); if (seen(t)) assert.notEqual(now, 'coming', d + ' at ' + t); assert.ok(!(was === 'gone' && now !== 'gone')); was = now; }
    assert.equal(was, 'gone', 'gone before the light is');
  }
  assert.match(offer('here'), /all fifteen.*out there now.*or finish/);
  assert.match(offer('coming'), /still to come/);
  assert.match(offer('gone'), /been and gone/); assert.doesNotMatch(offer('gone'), /Stay|Look/);
});

test('the light goes as the watch does, by the time of day: dusk plain at first and darker by the end, dawn the other way, day plain; never too dark to tell birds apart', () => {
  const { tint } = require('../docs/hide/light.js'), sum = c => c[0] + c[1] + c[2];
  assert.deepEqual(tint(0), [1, 1, 1], 'dusk, if no time is given');
  for (const [time, way] of [['dusk', -1], ['dawn', 1], ['day', 0]]) {
    let was = sum(tint(0, time));
    for (let k = 0; k <= 100; k++) {
      const c = tint(k / 100, time);
      assert.ok(Math.min(...c) >= 0.69, time + ' at ' + k + '%: ' + c);
      assert.ok(way < 0 ? sum(c) <= was + 1e-9 : way > 0 ? sum(c) >= was - 1e-9 : sum(c) === 3, time + ' goes the wrong way at ' + k + '%');
      was = sum(c);
    }
  }
  assert.ok(sum(tint(1, 'dusk')) < 2.4 && sum(tint(0, 'dawn')) < 2.4, 'dusk ends dark, and dawn starts dark');
  assert.deepEqual(tint(1, 'dawn'), [1, 1, 1], 'dawn ends in plain day');
});

test('night birds come only at dawn and dusk: never on a day watch; one or two at most; where a habitat has a common one, every dawn and dusk has a night bird', () => {
  const many = Array.from({ length: 300 }, (_, k) => new Date(Date.UTC(2026, 0, 1 + k)).toISOString().slice(0, 10));
  for (const place of HABITATS) {
    const common = BIRDS.some(b => b.when === 'night' && !b.rarity && (b.habitats || []).includes(place.id));
    let some = 0;
    for (const d of many) {
      const day = plan(d, place), owls = day.birds.filter(b => b.when === 'night');
      if (day.time === 'day') assert.equal(owls.length, 0, place.id + ' ' + d + ': a night bird on a day watch');
      else { assert.ok(owls.length <= 2, place.id + ' ' + d); if (common) assert.ok(owls.length >= 1, place.id + ' ' + d + ': a dark watch with no night bird'); if (owls.length) some++; }
    }
    assert.ok(some > 0, place.id + ' never has a night bird');
  }
});

test('the time of day takes turns with each visit to a habitat, so every scene has each time within nine visits; the day says which', () => {
  const { timeOn, TIMES } = require('../docs/hide/day.js');
  for (let start = 0; start < 30; start++) {
    const seen = new Set();
    for (let turn = start; turn < start + 9; turn++) seen.add(turn % 3 + ' ' + timeOn(turn));
    assert.equal(seen.size, 9, 'from visit ' + start);
  }
  assert.deepEqual(TIMES, ['dawn', 'day', 'dusk']);
  for (const d of DAYS.slice(0, 20)) assert.ok(TIMES.includes(plan(d, HABITATS[0]).time), d);
});

test('one link, in Test yourself, with its pixel binoculars, and a way back; the app does not save it for offline; no longer called a test', () => {
  const page = read('index.html'), at = page.indexOf('href="hide/"');
  assert.equal(page.split('href="hide/"').length, 2);
  assert.ok(at > page.indexOf('id="quiz-plate"') && at < page.indexOf('id="games-quiz"'));
  assert.match(page.slice(at - 60, at + 900), /class="hide-link game-hide"[\s\S]*class="hide-binoculars"/);
  assert.doesNotMatch(page.slice(at, at + 900), /test/i);
  assert.match(read('hide/index.html'), /href="\.\.\/#quiz-plate"/);
  for (const f of ['sw.js', 'manifest.webmanifest']) assert.ok(!/hide\//.test(read(f)), f);
  assert.doesNotMatch(read('hide/index.html'), /noindex|\(a test\)/, 'search engines may list it now');
});

test('the notebook and seat travel to your other devices with the day\'s games, and closing The Hide sends them', () => {
  const friends = read('js/app/75-friends.js'), hide = read('js/app/69-hide.js');
  assert.match(friends, /HIDE_BOOK = 'lifelist\.hide\.notebook', HIDE_SEAT = 'lifelist\.hide\.seat'/, 'the same keys as the game\'s');
  assert.equal(require('../docs/hide/notebook.js').KEY, 'lifelist.hide.notebook');
  assert.match(friends, /gamesHere = \(\) => Object\.assign\(\{ quiz: readStore\(QUIZ_STORE, null\) \}, hideHere\(\)/);
  assert.match(friends, /mergeHideBook_\(\{ days: hideBook\(\), seat \}, there\.hide\)/);
  assert.match(hide.slice(hide.indexOf('function shutHide')), /gameFinished\(\)/);
});

test('the library is kept with its licence and where they came from', () => {
  for (const f of fs.readdirSync(path.join(DOCS, 'hide/lib'))) {
    const top = read('hide/lib/' + f).slice(0, 2000);
    assert.match(top, /MIT License/); assert.match(top, /Copyright \(c\) 2026/); assert.match(top, /at commit [0-9a-f]{40}/);
  }
});

// ---------- The notebook ----------
const NOTEBOOK = require('../docs/hide/notebook.js');
const memory = () => { const m = new Map(); return { getItem: k => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)) }; };

test('the notebook keeps a day once written, and only the first watch of a day counts', () => {
  const store = memory();
  let book = NOTEBOOK.load(store);
  assert.deepEqual(book, { edition: NOTEBOOK.EDITION, days: {} });
  assert.equal(NOTEBOOK.watched(book, '2026-12-22'), false);
  NOTEBOOK.save(store, NOTEBOOK.jot(book, '2026-12-22', 'grassland', []));          // the shutter opens: the day's watch has begun
  book = NOTEBOOK.load(store);
  assert.equal(NOTEBOOK.watched(book, '2026-12-22'), true, 'coming back the same day is practice');
  assert.equal(NOTEBOOK.watched(book, '2026-12-23'), false, 'a new day is a new watch');
});

test('the official Hide starts everyone afresh, once: a notebook from the test is put aside, one from after is kept', () => {
  const store = memory();
  store.setItem(NOTEBOOK.KEY, JSON.stringify({ days: { '2026-12-22': { place: 'wetland', birds: ['heron'], tries: { heron: 1 } } } }));
  let book = NOTEBOOK.load(store);
  assert.deepEqual(book.days, {}, 'the test\'s notebook is started afresh');
  NOTEBOOK.save(store, NOTEBOOK.jot(book, '2026-12-24', 'forest', ['robin'], { robin: 1 }));
  book = NOTEBOOK.load(store);
  assert.deepEqual(Object.keys(book.days), ['2026-12-24'], 'and from then on it keeps');
});

test('it opened on 24 December 2026 in the forest, by day, and the habitats take turns from there', () => {
  const { habitatOn, timeOn, sceneOn, LAUNCH, TIMES } = require('../docs/hide/day.js');
  assert.equal(LAUNCH, '2026-12-24');
  const first = habitatOn(LAUNCH, HABITATS);
  assert.equal(first.habitat.id, 'forest');
  assert.equal(timeOn(first.turn), 'day');
  assert.equal(sceneOn(LAUNCH, first.habitat, HABITATS), first.habitat.SCENES[0]);
  assert.deepEqual(['2026-12-25', '2026-12-26', '2026-12-27', '2026-12-28', '2026-12-29'].map(d => habitatOn(d, HABITATS).habitat.id), ['jungle', 'coast', 'grassland', 'wetland', 'forest']);
  for (const d of ['2026-11-30', '2026-12-01', '2026-12-23']) assert.ok(TIMES.includes(timeOn(habitatOn(d, HABITATS).turn)) && sceneOn(d, habitatOn(d, HABITATS).habitat, HABITATS), d + ': days before it still work, for the test page');
});

test('everyone has the same place and time of day, and each seat its own birds and vagrant', () => {
  const { habitatOn } = require('../docs/hide/day.js'), { habitat, turn } = habitatOn('2026-12-24', HABITATS);
  const a = plan('2026-12-24', habitat, turn, 'k3j9x2ab'), b = plan('2026-12-24', habitat, turn, 'q81mz7pe'), again = plan('2026-12-24', habitat, turn, 'k3j9x2ab');
  assert.equal(a.place, b.place);
  assert.equal(a.time, b.time);
  assert.notDeepEqual(a.birds.map(x => x.id).sort(), b.birds.map(x => x.id).sort(), 'two seats, two different fifteens');
  assert.deepEqual(again.birds.map(x => x.id), a.birds.map(x => x.id), 'the same seat, the same birds: a practice watch is the same day again');
  assert.deepEqual(again.visits, a.visits);
  const seats = Array.from({ length: 40 }, (_, k) => 'seat' + k);
  assert.ok(new Set(seats.map(s => plan('2026-12-24', habitat, turn, s).vagrant.id)).size > 5, 'and vagrants of their own');
  assert.match(read('hide/game.js'), /localStorage\.setItem\('lifelist\.hide\.seat'/, 'the seat is kept on the device');
});

test('the notebook tallies each bird: how often, the first day, and where', () => {
  const book = { days: {} };
  NOTEBOOK.jot(book, '2026-12-23', 'coast', ['stonechat', 'puffin']);
  NOTEBOOK.jot(book, '2026-12-21', 'grassland', ['stonechat']);
  NOTEBOOK.jot(book, '2026-12-22', 'grassland', ['stonechat', 'skylark']);
  const t = NOTEBOOK.tally(book);
  assert.deepEqual(t.get('stonechat'), { times: 3, first: '2026-12-21', places: ['grassland', 'coast'], best: null });
  assert.deepEqual(t.get('puffin'), { times: 1, first: '2026-12-23', places: ['coast'], best: null });
  assert.deepEqual(NOTEBOOK.summary(book), { watches: 3, best: 2 }, 'the most birds found in one watch');
});

test('the notebook keeps each bird\'s best try, and gives it a medal: gold first time, silver, bronze, then wood', () => {
  const book = { days: {} };
  NOTEBOOK.jot(book, '2026-12-20', 'wetland', ['heron', 'mallard'], { heron: 3, mallard: 5 });
  NOTEBOOK.jot(book, '2026-12-21', 'wetland', ['heron'], { heron: 1 });
  NOTEBOOK.jot(book, '2026-12-22', 'wetland', ['heron'], { heron: 2 });
  const t = NOTEBOOK.tally(book);
  assert.equal(t.get('heron').best, 1, 'a later day can only improve a medal, never lose it');
  assert.equal(t.get('mallard').best, 5);
  assert.deepEqual([1, 2, 3, 4, 9, 0].map(NOTEBOOK.medal), ['gold', 'silver', 'bronze', 'wood', 'wood', null]);
});

test('the book has a tab for each habitat with all its birds, seen or not, and a Vagrants tab for birds seen away from home; it copes with a broken store', () => {
  const book = { days: {} };
  NOTEBOOK.jot(book, '2026-12-22', 'grassland', ['skylark', 'hoopoe'], { skylark: 1, hoopoe: 2 });
  NOTEBOOK.jot(book, '2026-12-23', 'coast', ['heron'], { heron: 1 });
  const tabs = NOTEBOOK.tabs(book, BIRDS, HABITATS);
  assert.deepEqual(tabs.map(t => t.id), HABITATS.map(h => h.id).concat('vagrants'));
  for (const h of HABITATS) assert.equal(tabs.find(t => t.id === h.id).birds.length, poolOf(h).length, h.id);
  assert.equal(tabs.find(t => t.id === 'grassland').birds.find(e => e.bird.id === 'skylark').seen.best, 1);
  assert.equal(tabs.find(t => t.id === 'wetland').birds.find(e => e.bird.id === 'mallard').seen, null);
  for (const h of HABITATS) {                                                                       // commons first, then scarce, then rare
    const ranks = tabs.find(t => t.id === h.id).birds.map(e => ({ scarce: 1, rare: 2 })[e.bird.rarity] || 0);
    assert.deepEqual(ranks, ranks.slice().sort((a, b) => a - b), h.id);
  }
  assert.deepEqual(tabs.find(t => t.id === 'vagrants').birds.map(e => e.bird.id), ['hoopoe', 'heron'], 'a bird with no home, and a heron at the coast');
  assert.deepEqual(NOTEBOOK.load({ getItem: () => '{nonsense' }), { edition: NOTEBOOK.EDITION, days: {} });
  assert.deepEqual(NOTEBOOK.load({ getItem: () => { throw new Error('no storage'); } }), { edition: NOTEBOOK.EDITION, days: {} });
  assert.equal(NOTEBOOK.save({ setItem: () => { throw new Error('full'); } }, book), false);
});

test('the notebook can tell which scene any past day had, for its postcards: the one that day\'s watch was in', () => {
  for (const d of DAYS) {
    const { habitat, turn } = habitatOn(d, HABITATS);
    assert.equal(sceneOn(d, habitat, HABITATS), plan(d, habitat, turn).place, d);                    // a habitat's own day
    const other = HABITATS.find(h => h !== habitat);
    assert.equal(sceneOn(d, other, HABITATS), plan(d, other).place, d);                              // a day picked for another, as the test page can
  }
  // and each habitat's three scenes all come round
  HABITATS.forEach(h => assert.equal(new Set(DAYS.filter(d => habitatOn(d, HABITATS).habitat === h).map(d => sceneOn(d, h, HABITATS))).size, 3, h.id));
  // and there's a postcard for every scene
  HABITATS.forEach(h => h.SCENES.forEach(sc => assert.ok(fs.existsSync(path.join(DOCS, 'hide', 'postcards', h.id + '-' + sc.scene + '.png')), h.id + '-' + sc.scene)));
});

test('a bird only comes and goes behind cover big enough to hide it: a cormorant flies to and from the coast\'s rocks', () => {
  const coast = HABITATS.find(h => h.id === 'coast');
  for (const d of DAYS) {
    const day = plan(d, coast), big = day.birds.concat(day.vagrant).filter(b => b.size > 1.05);
    for (const b of big) for (const v of day.visits[b.id] || []) if (v.spot.hides) assert.ok(v.enter === 'fly' && v.leave === 'fly', d + ' ' + b.id + ' at ' + v.spot.id);
  }
});

test('everything in the game box is in the hide\'s pixel lettering, with every character its words use', () => {
  const game = read('hide/game.js'), html = read('hide/index.html');
  assert.match(game, /\$\('#open'\)\.innerHTML = penned\(/, 'the shutter button');
  assert.match(game, /\$\('#back'\)\.insertAdjacentHTML\('beforeend', penned\(/, 'Back inside');
  assert.doesNotMatch(html, /<\/svg>Back inside|>Open the shutter<\/button>/, 'neither keeps words in the app\'s font');
  assert.doesNotMatch(game, /<h2 id="card-title">/, 'every card heading is lettered');
  const pixels = read('hide/pixels.js'), have = new Set(Object.keys(eval('(' + pixels.match(/const LETTERS = (\{[^\n]*\});/)[1] + ')')).concat(' '));
  const words = BIRDS.flatMap(b => b.names.concat(b.sci, b.clue));
  const missing = new Set(words.join(' ').toUpperCase().split('').filter(ch => !have.has(ch) && !/[A-Z0-9]/.test(ch)));
  assert.deepEqual([...missing], [], 'a bird\'s name, scientific name or clue uses a character the lettering can\'t draw');
});

test('one notebook for every habitat, so its cover has binoculars, not a habitat\'s bird', () => {
  const book = read('hide/book.js');
  assert.match(book, /function binoculars\(u, v\)/);
  assert.doesNotMatch(book + read('hide/game.js'), /STAMP|stamp\(/);
});

test('every bird has its notebook picture, drawn by hand in pixels, that fits its square and uses only colours it names', () => {
  const { SPRITES, INK } = require('../docs/hide/sprites.js');
  for (const b of BIRDS) {
    const s = SPRITES[b.id];
    assert.ok(s, b.id + ' has no notebook picture');
    const ink = Object.assign({}, INK, s.p);
    assert.ok(s.r.length && s.r.length <= 16, b.id + ': at most 16 rows');
    s.r.forEach((row, k) => {
      assert.ok(row.length <= 16, b.id + ': row ' + k + ' is wider than 16');
      for (const ch of row) assert.ok(ch === '.' || ink[ch], b.id + ': no colour for "' + ch + '"');
    });
  }
  assert.deepEqual(Object.keys(SPRITES).filter(id => !BIRDS.some(b => b.id === id)), [], 'no picture for a bird the game doesn\'t have');
  assert.match(read('hide/index.html'), /<script src="sprites.js"><\/script>/);
  assert.match(read('hide/game.js'), /HidePixels\.sprite\(b\.id\)/, 'the notebook draws them');
});

test('a bird found, tapped in the notebook, shows a Fact file button that opens the site\'s fact file for it, by a name the site knows', () => {
  const game = read('hide/game.js'), css = read('hide/hide.css');
  assert.match(game, /data-bird="' \+ esc\(b\.names\[0\]\)/, 'found birds carry their name');
  assert.match(game, /data-facts="' \+ esc\(b\.dataset\.bird\)/, 'a tapped bird\'s tag has a Fact file button');
  assert.doesNotMatch(game, /TAP AGAIN FOR FACT FILE/, 'no second tap on the bird itself');
  assert.match(css, /-webkit-tap-highlight-color: transparent/, 'no blue flash where a finger taps');
  assert.match(game, /window\.open\('\.\.\/\?bird='/, 'in a tab of its own, so the watch carries on');
  const vm = require('node:vm'), fs = require('node:fs'), path = require('node:path'), ctx = vm.createContext({});
  for (const f of ['LifeList.gs', 'NameFixesAssistant.gs', 'docs/js/dashboard-data.js']) vm.runInContext(fs.readFileSync(path.join(__dirname, '..', f), 'utf8'), ctx);
  ctx.raw = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'docs/data/avilist.json'), 'utf8'));
  ctx.names = BIRDS.map(b => [b.names[0], b.sci]);
  assert.equal(vm.runInContext('var cl = loadChecklist_(raw); names.filter(([n, s]) => { const i = birdByName_(n, cl); return i < 0 || cl.species[i].sci !== s; }).map(x => x[0]).join(", ")', ctx), '', 'every name finds its own fact file');
});

test('the birds hard to see for real are scarce or rare, by habitat (4 and 2 in a pool of about 30, 5 and 3 in one of about 40), and each gets its wax seal in the notebook', () => {
  for (const id of ['wetland', 'grassland', 'forest', 'jungle', 'coast']) {
    const pool = BIRDS.filter(b => (b.habitats || []).includes(id)), count = k => pool.filter(b => b.rarity === k).length;
    assert.deepEqual([count('scarce'), count('rare')], pool.length < 35 ? [4, 2] : [5, 3], id);
  }
  assert.ok(BIRDS.every(b => [undefined, 'scarce', 'rare'].includes(b.rarity)));
  assert.ok(!BIRDS.some(b => b.strays && b.rarity), 'a vagrant is a vagrant, not rare');
  const game = read('hide/game.js');
  assert.match(read('hide/pixels.js'), /function seal\(kind, turn\)/);
  assert.match(game, /HidePixels\.seal\(rarity\(b\), turn\)/, 'each tile has its seal');
  assert.match(game, /esc\(words \+ ', ' \+ rarity\(b\)/, 'and says it, for those who can\'t see the colour');
  assert.doesNotMatch(game + read('hide/day.js'), /rare bird/i, 'the vagrant is called the vagrant, so "rare" means one thing');
});

test('the poster on the wall shows the birds about today in a muddle of the day\'s own, the vagrant last, and a seal only on the ones found; the notebook no longer pins them', () => {
  const game = read('hide/game.js');
  assert.match(read('hide/index.html'), /data-prop="poster"/);
  assert.match(read('hide/shutter.js'), /name: 'poster'/, 'the hide says where the poster hangs');
  assert.match(game, /function aboutToday\(\)/);
  assert.match(game, /day\.birds\.slice\(\)\.sort\(\(a, b\) => muddle\(a\) - muddle\(b\)\)/, 'in an order that gives nothing away');
  assert.match(game, /\(m && b !== v \? seal\(b\) : ''\)/, 'a seal only once it is found');
  assert.doesNotMatch(game, /pinned' : ''\)|ABOUT TODAY'\] : \[\]/, 'no pins in the notebook');
});

test('the note on the wall opens How to play, its tag wrapping rather than running off a narrow screen', () => {
  const game = read('hide/game.js');
  assert.match(read('hide/index.html'), /data-prop="note"/);
  assert.match(read('hide/shutter.js'), /name: 'note'/, 'the hide says where the note hangs');
  assert.match(game, /else if \(name === 'note'\) howTo\(\)/);
  assert.match(game, /p\.name === 'note' \? 'HOW TO PLAY'/);
});

for (const habitat of HABITATS) test(habitat.id + ' birds have signatures, done now and then and never two at once: a quiet spell either side, at most one a visit, about fifteen a watch', () => {
  const { HABITS } = require('../docs/hide/day.js'), counts = [];
  for (const b of BIRDS.filter(b => b.habit)) {
    assert.ok(HABITS[b.habit], b.id + ' has a signature day.js knows');
    for (const pose of require('../docs/hide/models.js').signPoses(b)) assert.ok(birdVolume(b, pose), b.id + ' can be drawn ' + pose);
  }
  for (const d of DAYS) {
    const day = plan(d, habitat), signs = Object.values(day.visits).flat().filter(v => v.habit).map(v => v.habit).sort((a, b) => a.from - b.from);
    counts.push(signs.length);
    signs.forEach((h, k) => { assert.ok(h.from > 8 && h.to < WATCH, d + ' within the watch'); if (k) assert.ok(h.from - signs[k - 1].to >= 8 - 1e-9, d + ' a quiet spell between'); });
    for (const v of Object.values(day.visits).flat()) {                            // the wandering still joins up, and stays inside the visit
      v.steps.forEach((s, k) => { if (k) assert.ok(Math.abs(s.x - v.steps[k - 1].nx) < 1e-9 && s.t >= v.steps[k - 1].t + v.steps[k - 1].took - 1e-9, d + ' steps join up'); });
      const last = v.steps[v.steps.length - 1];
      assert.ok(last.t + last.took <= v.to + 0.5, d + ' and end in time');                 // (a walk into cover takes at least 0.4 s, so may end a moment late, as before)
    }
    for (const b of day.birds.concat(day.vagrant)) for (let t = 0; t < WATCH; t += 0.5) whereIs(day, b, t);
  }
  counts.sort((a, b) => a - b);
  assert.ok(counts[0] >= 6 && counts[counts.length - 1] <= 24 && counts[counts.length >> 1] >= 10 && counts[counts.length >> 1] <= 20, 'a sensible number a watch: ' + counts.join());
});

test('a jacana or lapwing dashing about stays on its lily patch or mud: never more than its spot reaches from the middle', () => {
  const wetland = HABITATS[0];
  let seen = 0;
  for (const d of DAYS) {
    const day = plan(d, wetland);
    for (const b of day.birds.concat(day.vagrant).filter(b => b.habit === 'trot' || b.habit === 'run')) for (const v of day.visits[b.id] || []) if (v.habit) {
      seen++;
      for (let t = v.habit.from; t < v.habit.to; t += 0.1) { const at = whereIs(day, b, t); assert.ok(Math.abs(at.x - v.spot.x) <= v.spot.reach + 4.01, b.id + ' ' + d + ' stays on its spot'); }
    }
  }
  assert.ok(seen > 10, 'they dash about now and then: ' + seen);
});

test('a heron at its signature stands still: frozen, leaning, then a stab', () => {
  const wetland = HABITATS[0];
  for (const d of DAYS) {
    const day = plan(d, wetland);
    for (const b of day.birds.filter(b => b.habit === 'strike')) for (const v of day.visits[b.id]) if (v.habit) {
      const at = [0.1, 0.5, 0.75, 0.95].map(p => whereIs(day, b, v.habit.from + (v.habit.to - v.habit.from) * p));
      assert.deepEqual(at.map(a => a.pose), ['feed', 'feed', 'stab', 'stand']);
      assert.ok(at.every(a => Math.abs(a.x - at[0].x) < 1e-9), 'it stays where it is');
      return;
    }
  }
  assert.fail('no heron struck in sixty days');
});

test('the friends\' board: only numbers about your notebook (different birds; how many scarce, rare and vagrants; watches; today\'s watch), ranked most birds first', () => {
  const N = require('../docs/hide/notebook.js'), lives = (b, h) => (b.habitats || []).includes(h), by = kind => BIRDS.find(b => b.rarity === kind && lives(b, 'forest'));
  const common = BIRDS.filter(b => !b.rarity && lives(b, 'forest')), away = BIRDS.find(b => !b.rarity && lives(b, 'wetland') && !lives(b, 'forest'));
  const book = { edition: N.EDITION, days: {
    '2026-12-24': { place: 'forest', birds: [common[0].id, common[1].id, by('scarce').id], tries: {} },
    '2026-12-25': { place: 'forest', birds: [common[0].id, by('rare').id, away.id], tries: {} } } };    // the robin again: still one bird
  const s = N.standing(book, BIRDS, '2026-12-25');
  assert.deepEqual(s.book, { species: 5, scarce: 1, rare: 1, vagrants: 1, watches: 2 });
  assert.deepEqual(s.today, { named: 3, scarce: 0, rare: 1, vagrant: 1 });
  assert.equal(N.standing(book, BIRDS, '2026-12-26').today, null);                                        // no watch that day
  assert.ok(!JSON.stringify(s).includes(common[0].id), 'which birds never leave the notebook');
  const rows = [{ code: 'A', book: { species: 9, rare: 0, scarce: 2, vagrants: 0 } }, { code: 'B', book: { species: 9, rare: 1, scarce: 0, vagrants: 0 } }, { code: 'C', book: { species: 12, rare: 0, scarce: 0, vagrants: 0 } }, { code: 'D' }];
  assert.deepEqual(N.rank(rows, 'book').map(r => r.code), ['C', 'B', 'A']);                               // most birds; then the most rare; nobody without a notebook
  // The Hide sends only these numbers, and only off the test page; the site sends what it couldn't
  const game = read('hide/game.js'), site = read('js/app/69-hide.js');
  assert.match(game, /op: 'score', game: 'hide'[\s\S]*JSON\.parse\(said\)/);
  assert.match(game, /const real = !\['day', 'seat', 'place', 'time', 'at'\]/);
  assert.match(site, /op: 'scores', game: 'hide'/);
});

test('two copies of the notebook put together lose nothing: every day, every bird, each at its fewest tries', () => {
  const N = require('../docs/hide/notebook.js');
  const laptop = { '2026-12-24': { place: 'forest', birds: ['robin', 'wren'], tries: { robin: 2, wren: 1 } } };
  const phone = { '2026-12-24': { place: 'forest', birds: [], tries: {} }, '2026-12-25': { place: 'jungle', birds: ['potoo'], tries: { potoo: 3 } } };
  assert.deepEqual(N.combine(phone, laptop), { '2026-12-24': { place: 'forest', birds: ['robin', 'wren'], tries: { robin: 2, wren: 1 } }, '2026-12-25': phone['2026-12-25'] });
  assert.deepEqual(N.combine(laptop, { '2026-12-24': { place: 'forest', birds: ['robin'], tries: { robin: 1 } } })['2026-12-24'].tries, { robin: 1, wren: 1 });
});
