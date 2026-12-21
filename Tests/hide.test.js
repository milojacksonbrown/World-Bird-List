// The Hide (docs/hide/), a test of one habitat: is each day fair, are its names and stickers real, and is it only linked as a test?
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const DOCS = path.join(__dirname, '..', 'docs'), read = f => fs.readFileSync(path.join(DOCS, f), 'utf8');
const { birdVolume } = require('../docs/hide/models.js');
const place = require('../docs/hide/wetland.js');
const BIRDS = require('../docs/hide/birds.js');
const POOL = BIRDS.filter(b => (b.habitats || []).includes(place.id)), STRAYS = BIRDS.filter(b => (b.strays || []).includes(place.id));
const { WATCH, plan, whereIs, worth } = require('../docs/hide/day.js');
const DAYS = Array.from({ length: 60 }, (_, k) => new Date(Date.UTC(2026, 11, 1 + k)).toISOString().slice(0, 10));

test('the same date gives everyone the same day, and another date another', () => {
  const steps = d => JSON.stringify(plan(d, place).visits);
  assert.equal(steps('2026-12-25'), steps('2026-12-25'));
  assert.notEqual(steps('2026-12-25'), steps('2026-12-26'));
});

test('coming back brings a different ten: the whole pool is dealt out before any bird is seen again, and each day has all sorts', () => {
  const hands = Math.floor(POOL.length / 10), number = d => Date.parse(d + 'T00:00:00Z') / 864e5, rounds = {};
  for (const d of DAYS) {
    const birds = plan(d, place).birds;
    assert.equal(new Set(birds).size, 10, d);
    assert.ok(new Set(birds.map(b => b.where[0])).size >= 6, d + ' has too few kinds of bird');
    (rounds[Math.floor(number(d) / hands)] = rounds[Math.floor(number(d) / hands)] || []).push(...birds.map(b => b.id));
  }
  for (const seen of Object.values(rounds)) assert.equal(new Set(seen).size, seen.length);
  assert.ok(new Set(DAYS.map(d => plan(d, place).birds.map(b => b.id).sort().join())).size > 50, 'the hands are shuffled, not the same few sets');
});

test('on each of 60 days every bird comes back several times, not always to the same spot, and there is always something to find', () => {
  for (const d of DAYS) {
    const day = plan(d, place);
    for (const b of day.birds) {
      const visits = day.visits[b.id] || [];
      assert.ok(visits.length >= 4, d + ': ' + b.id + ' comes ' + visits.length + ' times');
      assert.ok(new Set(visits.map(v => v.spot.id)).size >= 2, d + ': ' + b.id + ' uses one spot only');
    }
    let quiet = 0;
    for (let t = 0; t < WATCH; t++) if (!day.birds.some(b => whereIs(day, b, t))) quiet++;
    assert.ok(quiet <= 6, d + ': nothing about for ' + quiet + ' s');
  }
});

test('the vagrant comes once, for long enough, after the start and well before the end; and every one gets its day', () => {
  const seen = new Set();
  for (const d of DAYS) {
    const day = plan(d, place), visits = day.visits[day.vagrant.id];
    seen.add(day.vagrant.id);
    assert.equal(visits.length, 1, d);
    assert.ok(visits[0].from >= 40 && visits[0].to <= WATCH - 40, d + ': ' + visits[0].from + ' to ' + visits[0].to);
    assert.ok(visits[0].to - visits[0].from >= 20, d);
  }
  assert.equal(seen.size, STRAYS.length);
});

test('two birds never share a spot, and none jumps from place to place while it is in view', () => {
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

test('the three layouts take turns, and in each every spot can be looked round to, with real reeds to slip behind', () => {
  assert.equal(place.SCENES.length, 3);
  DAYS.slice(1).forEach((d, k) => assert.notEqual(plan(d, place).place, plan(DAYS[k], place).place));
  for (const c of place.SCENES) {
    assert.equal(new Set(c.SPOTS.map(s => s.id)).size, c.SPOTS.length);
    assert.ok(fs.existsSync(path.join(DOCS, 'stickers', c.STAMP + '.webp')));
    for (const s of c.SPOTS) {
      if (s.kind !== 'air') assert.ok(Math.abs(s.x) + s.reach <= s.z * 0.98, c.scene + ': ' + s.id + ' is out of sight');
      if (s.behind) assert.ok(c.PLANTS.some(p => p.kind === 'reeds' && p.x === s.behind[0] && p.z === s.behind[1]), c.scene + ': ' + s.id + ' has nothing to hide behind');
      if (['post', 'stem'].includes(s.kind)) assert.ok(c.PLANTS.some(p => p.kind === (s.kind === 'post' ? 'post' : 'reeds') && Math.abs(p.x - s.x) < 32 && Math.abs(p.z - s.z) < 5), c.scene + ': ' + s.id + ' is in mid-air');
      if (['mud', 'bank', 'water'].includes(s.kind)) assert.equal(c.ground(s.x, s.z)[1], s.kind === 'water', c.scene + ': ' + s.id);
    }
  }
});

test('each layout has a tree to perch in; ducks, waders and the like never use it, and it is not empty for long', () => {
  const never = /Anseriformes|Podicipediformes|Phoenicopteriformes|Charadriiformes|Rallidae/;
  for (const b of BIRDS) if (b.perches) assert.ok(!never.test(b.family), b.id);
  place.SCENES.forEach(c => assert.equal(c.SPOTS.filter(s => s.kind === 'tree').length, 4));
  const used = DAYS.map(d => Object.values(plan(d, place).visits).flat().filter(v => v.spot.kind === 'tree').length);
  assert.ok(Math.min(...used) >= 1, 'some day nobody perches');
});

test('the birds and vagrants: names and families as AviList has them, four different choices each, a sticker, and a model', () => {
  const list = JSON.parse(read('data/avilist.json')), stickers = JSON.parse(read('data/stickers.json')), common = new Map(list.species.map(s => [s[1], s]));
  assert.equal(new Set(BIRDS.map(b => b.id)).size, BIRDS.length, 'each is there once');
  assert.ok(POOL.length >= 30);
  STRAYS.forEach(v => assert.ok(!(v.habitats || []).includes(place.id) && !POOL.some(b => b.names.includes(v.names[0])), v.id + ' would be no surprise here'));
  for (const b of BIRDS) {
    assert.equal(new Set(b.names).size, 4);
    b.names.forEach(n => assert.ok(common.has(n), n + ' is in AviList'));
    const sp = common.get(b.names[0]), fam = list.families[sp[3]];
    assert.equal(sp[0], b.sci);
    assert.equal(b.family, list.orders[fam[2]] + '/' + fam[0]);
    assert.ok(!(stickers.none || []).includes(b.sci) && fs.existsSync(path.join(DOCS, 'stickers', b.sci.replace(' ', '_') + '.webp')), b.sci);
    for (const pose of [...(b.shape ? ['stand', 'feed'] : []), ...(b.perches ? ['perch'] : []), 'up', 'level', 'down']) assert.ok(birdVolume(b, pose).h > 0);
    assert.ok(place.SCENES.every(c => c.SPOTS.some(s => b.where.includes(s.kind))), b.id + ' has somewhere to go');
  }
  assert.ok(read('hide/game.js').includes("'" + stickers.cdn + "stickers/'"), 'the stickers come from the same place as the app\'s');
});

test('a wrong name costs points but a bird is always worth something, and the vagrant is worth the most', () => {
  assert.deepEqual([0, 1, 2, 3].map(n => worth(false, n, true)), [100, 75, 50, 25]);
  assert.deepEqual([0, 1].map(n => worth(false, n, false)), [125, 75], 'more for naming it first time without the guidebook');
  assert.ok(worth(true, 0) > 200 && worth(true, 3) >= 100);
});

test('snacks: extra time costs points, the birds keep coming for all of it, and it can never earn more than it costs', () => {
  const { SNACKS, LONGEST } = require('../docs/hide/day.js');
  assert.equal(LONGEST, WATCH + Object.values(SNACKS).reduce((n, s) => n + s.seconds, 0));
  for (const s of Object.values(SNACKS)) assert.ok(s.cost > 0 && s.seconds > 0);
  for (const d of DAYS.slice(0, 20)) { const day = plan(d, place); let quiet = 0; for (let t = WATCH; t < LONGEST; t++) if (!day.birds.some(b => whereIs(day, b, t))) quiet++; assert.ok(quiet <= 6, d + ': nothing about for ' + quiet + ' s'); }
  assert.match(read('hide/game.js'), /Math\.max\(0, Math\.floor\(WATCH - clock\)\) \* POINTS\.second/, 'the points for time left leave out bought time');
});

test('the vagrant: still to come, here, then gone; and you are only asked to stay for it when it can still be seen', () => {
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
  assert.match(offer('here', 80), /out there now.*bank 80 points/);
  assert.match(offer('coming', 80), /still to come/);
  assert.match(offer('gone', 80), /been and gone/); assert.doesNotMatch(offer('gone', 80), /Stay|Look/);
  assert.doesNotMatch(offer('gone', 0), /0 points/);
});

test('the light goes as the watch does: plain at first, darker by the end, never too dark to tell birds apart, and a snack gives some back', () => {
  const { tint } = require('../docs/hide/light.js'), { SNACKS } = require('../docs/hide/day.js'), sum = c => c[0] + c[1] + c[2];
  assert.deepEqual(tint(0), [1, 1, 1]);
  let was = 3;
  for (let k = 0; k <= 100; k++) { const c = tint(k / 100); assert.ok(sum(c) <= was + 1e-9 && Math.min(...c) >= 0.69, 'at ' + k + '%: ' + c); was = sum(c); }
  assert.ok(sum(tint(1)) < 2.4, 'dusk is darker');
  const t = WATCH * 0.9;
  assert.ok(sum(tint(t / (WATCH + SNACKS.tea.seconds))) > sum(tint(t / WATCH)), 'tea puts the sun back up');
});

test('while it is being tested: one link, in Test yourself, that says so, and a way back; the app does not save it for offline, and search engines are asked not to list it', () => {
  const page = read('index.html'), at = page.indexOf('href="hide/"');
  assert.equal(page.split('href="hide/"').length, 2);
  assert.ok(at > page.indexOf('id="quiz-plate"') && at < page.indexOf('id="games-quiz"'));
  assert.match(page.slice(at, at + 700), /still being tested/);
  assert.match(read('hide/index.html'), /href="\.\.\/#quiz-plate"/);
  for (const f of ['sw.js', 'manifest.webmanifest']) assert.ok(!/hide\//.test(read(f)), f);
  assert.match(read('hide/index.html'), /<meta name="robots" content="noindex">/);
});

test('the library is kept with its licence and where they came from', () => {
  for (const f of fs.readdirSync(path.join(DOCS, 'hide/lib'))) {
    const top = read('hide/lib/' + f).slice(0, 2000);
    assert.match(top, /MIT License/); assert.match(top, /Copyright \(c\) 2026/); assert.match(top, /at commit [0-9a-f]{40}/);
  }
});
