// The Hide's day: which birds come, where and when. It's all worked out from the date before you start, so everyone gets
// the same birds at the same moments, and where a bird is depends only on the clock. No page in here (Tests/hide.test.js).
(function (root, BIRDS) {
  'use strict';
  const WATCH = 300;                                      // a watch lasts five minutes
  const DAILY = 15;                                       // birds in a place each day (and a vagrant)
  // The things on the shelf, each once a day and one at a time: the tea makes you Caffeinated (you hear the birds you haven't
  // found calling), and the sandwich is Food for thought (naming a bird, two names to choose from instead of four).
  const POWERS = { tea: { name: 'Caffeinated', seconds: 20 }, sandwich: { name: 'Food for thought', seconds: 60 } };
  const LONGEST = WATCH + 90;                             // the birds' day is planned this far (past sunset, as when snacks bought time: less would reshuffle every day's birds)
  const FLY = 5;                                          // seconds to fly in or away
  const DIVE = 0.45;                                      // seconds to slip under the water, or come up
  // Birds that are hard to see for real are hard to see here: a scarce one comes on about one day in four, a rare one about one in
  // ten, and when they do they come only once or twice, and don't stay long. The rest are common, and come and go all watch.
  // Every day has at least two scarce ones, though, so there's always something worth waiting for.
  const SCARCE = 2;
  const RARITY = { scarce: { chance: 1 / 4, visits: 2, stay: 0.8 }, rare: { chance: 1 / 10, visits: 1, stay: 0.7 } };
  const odds = b => RARITY[b.rarity];
  // Each bird's signature (birds.js `habit`): what it does now and then, between its ordinary wandering and feeding. How long it
  // takes, and the kinds of spot it can do it at (`wet`: only over water). To keep the watch calm, only one bird in the place
  // does its signature at a time, with a QUIET spell either side, each bird at most once a visit, and only on some visits.
  const HABITS = {
    upend: { lasts: 4, at: ['water'] },                                   // a dabbling duck: tail up, head under
    strike: { lasts: 5, at: ['shallow', 'edge', 'mud', 'bank', 'floor'] },   // a heron, stork or egret: frozen, leaning, then a stab
    sky: { lasts: 7, at: ['edge', 'stem', 'shallow'] },                   // a bittern: bill to the sky, lost among the reeds
    sweep: { lasts: 6, at: ['shallow', 'mud'] },                          // a spoonbill, avocet or flamingo: head down, swinging side to side
    plunge: { lasts: 3.5, at: ['post'], wet: true },                      // a kingfisher: off its post into the water, and back
    pounce: { lasts: 5, at: ['air'] },                                    // a harrier: drops into the reeds, and up again
    snatch: { lasts: 4, at: ['air'] },                                    // a fish eagle or kite: swoops to the water and snatches
    dance: { lasts: 4, at: ['mud', 'bank', 'floor', 'shallow'] },        // a crane: bows and jumps
    sally: { lasts: 3, at: ['stem', 'post', 'tree', 'stump', 'bush', 'cliff'] },                    // a bee-eater: out after an insect and back to its perch
    trot: { lasts: 4, at: ['pads', 'mud'] },                              // a jacana or gallinule: a quick trot across the lilies, tail flicking
    flash: { lasts: 3.5, at: ['stem', 'tree', 'post'] },                  // a red-winged blackbird: puffed up, its red shoulders spread
    run: { lasts: 4, at: ['mud', 'bank', 'floor', 'shallow'] },                      // a lapwing or ground hornbill: a dash, a stop, a peck, and back
    // The grassland's
    hover: { lasts: 6, at: ['air'] },                                     // a kestrel: hangs still in the air, then drops into the grass
    song: { lasts: 8, at: ['floor', 'stem', 'tree'] },                            // a skylark or bobolink: up and up, singing, hangs there, floats down
    drop: { lasts: 3.5, at: ['post', 'tree', 'stump'] },                           // an owl or roller: down off its perch into the grass, and back
    crouch: { lasts: 6, at: ['floor'] },                                  // a partridge: down low in the grass, frozen
    bob: { lasts: 3, at: ['post', 'tree', 'stump', 'bush', 'floor', 'cliff'] },                              // a little owl: bobbing up and down at you
    stamp: { lasts: 3.5, at: ['floor', 'mud', 'shallow'] },                                 // a secretarybird: stamping at something in the grass
    puff: { lasts: 6, at: ['floor'] },                                    // a great bustard: turned into a great puff of white feathers
    leap: { lasts: 3, at: ['floor'] },                                    // a little bustard: a jump, its wings flashing white
    whirr: { lasts: 3, at: ['floor'] },                                   // a pheasant: up tall, a whirr of its wings
    wingsup: { lasts: 3, at: ['floor', 'post'] },                         // an upland sandpiper: wings held straight up a moment
    // The forest's
    drum: { lasts: 2.5, at: ['trunk'] },                                  // a woodpecker: a rattle of pecks on the trunk
    headdown: { lasts: 4, at: ['trunk'] },                                // a nuthatch: down the trunk head first, and back
    creep: { lasts: 6, at: ['trunk'] },                                   // a treecreeper: creeping up and up, then flying down to the foot
    stare: { lasts: 5, at: ['tree', 'hole', 'cliff', 'stump'] },                            // an owl: turns its face round to stare at you
    hang: { lasts: 3.5, at: ['tree', 'bush'] },                           // a tit or crossbill: upside down under a twig
    flit: { lasts: 2.5, at: ['bush', 'tree', 'stump'] },                           // a goldcrest: hovering at the tip of a twig
    toss: { lasts: 4, at: ['floor'] },                                    // a thrush, robin or lyrebird: flicking the leaves aside
    rock: { lasts: 6, at: ['floor'] },                                    // a woodcock: rocking to and fro as it walks
    bury: { lasts: 4, at: ['floor'] },                                    // a jay: pushing an acorn into the ground
    strut: { lasts: 6, at: ['floor'] },                                   // a turkey or capercaillie: strutting to and fro, tail fanned
    // The jungle's
    hop: { lasts: 3, at: ['tree', 'bush'] },                              // a toucan or manakin: a hop or two along the branch, and back
    moonwalk: { lasts: 4, at: ['bush', 'tree'] },                         // a red-capped manakin: sliding backwards along its twig
    swing: { lasts: 4, at: ['stump', 'tree'] },                           // a motmot: its long tail swinging like a clock's pendulum
    // The coast's
    dive: { lasts: 4, at: ['air'] },                                      // a gannet: wings folded, straight down into the sea, and up again
    swoop: { lasts: 5, at: ['air'] },                                     // a shearwater or albatross: down low over the waves on still wings, and up
    patter: { lasts: 5, at: ['air'] },                                    // a storm petrel: fluttering just over the sea, feet pattering on it
    under: { lasts: 7, at: ['water'] },                                   // a sea duck or loon: under, and up again a little way off
    hoverdive: { lasts: 5, at: ['shallow'] },                             // a tern: up, hanging in the air, then headlong into the water
  };
  const QUIET = 8, OFTEN = 0.6;                            // seconds of nobody's signature either side of one; the share of visits that have one

  /** Random numbers that come out the same for the same words. */
  function dice(words) {
    let h = 1779033703;
    for (const ch of words) h = Math.imul(h ^ ch.charCodeAt(0), 3432918353), h = h << 13 | h >>> 19;
    return () => { h = h + 0x6D2B79F5 | 0; let t = Math.imul(h ^ h >>> 15, 1 | h); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
  }

  /** One visit: where, from when to when, how it comes and goes, and its wandering: [time, x] at each turn. */
  function visit(bird, spot, from, to, roll) {
    const v = { spot, from, to, side: roll() < 0.5 ? -1 : 1, away: roll() < 0.5 ? -1 : 1, steps: [] };
    const covered = spot.cover !== undefined && (!spot.low || bird.shape === 'songbird' || bird.shape === 'kingfisher') && !(bird.size > spot.hides);   // (a fern hides a robin, not a turkey; a rock, only what it's big enough for)
    v.enter = covered && roll() < 0.5 ? 'cover' : 'fly';
    v.leave = covered && roll() < 0.5 ? 'cover' : 'fly';
    let x = v.enter === 'cover' ? spot.cover : spot.x + (roll() * 2 - 1) * spot.reach, t = v.enter === 'fly' ? from + FLY : from;
    const pace = spot.kind === 'air' ? 62 : spot.kind === 'water' ? 15 : spot.kind === 'stem' ? 9 : 13, end = v.leave === 'fly' ? to - FLY : to;
    v.pace = pace;
    const go = (nx, when) => { const took = Math.max(0.4, Math.abs(nx - x) / pace); v.steps.push({ t: when, x, nx, took, feed: spot.kind !== 'air' && roll() < 0.45 }); x = nx; return when + took; };
    while (t < end - 5) {
      const nx = spot.x + (roll() * 2 - 1) * spot.reach;
      if (!spot.reach) { v.steps.push({ t, x, nx: x, took: 0, feed: false }); break; }
      if (Math.abs(nx - x) / pace > end - t - (v.leave === 'cover' ? Math.abs(spot.cover - nx) / pace : 0)) { t += 1; continue; }     // no time to get there before it's off
      t = go(nx, t) + (spot.kind === 'air' ? 0 : 1 + roll() * 3);
    }
    if (v.leave === 'cover') { const walk = Math.abs(spot.cover - x) / pace; const off = Math.max(v.steps.length ? v.steps[v.steps.length - 1].t + v.steps[v.steps.length - 1].took : from + (v.enter === 'fly' ? FLY : 0), end - walk); v.to = off + walk; go(spot.cover, off); }
    if (!v.steps.length) v.steps.push({ t: from, x, nx: x, took: 0, feed: false });
    v.landing = v.steps[0].x;
    return v;
  }

  // The time of day takes turns with each visit to a habitat (dawn, day, dusk), a step further on every third visit: there are three
  // scenes too, and in plain turns each would always have the same time. This way each scene has each time within nine visits.
  const TIMES = ['dawn', 'day', 'dusk'];
  // Night birds (`when: 'night'`) come only while it's dark: the first part of a dawn watch, and the last part of a dusk one. On a day
  // watch they don't come at all. A scarce or rare one comes only on its own chance; then it's one or two of them, and where a
  // habitat has a common night bird, at least that.
  const DARK = { dawn: [-8, 100], dusk: [222, Infinity] }, NIGHT = 2;
  const night = b => b.when === 'night';
  // (a step on, so the first watch, on LAUNCH, is by day)
  const mod = (a, n) => ((a % n) + n) % n;
  const timeOn = turn => TIMES[mod(turn + Math.floor(turn / 3) + 1, TIMES.length)];
  const dayNumber = date => Math.round(Date.parse(date + 'T00:00:00Z') / 864e5);
  // The Hide opened on LAUNCH, in the forest: the habitats' turns count from then (days before it, as the test page can ask for, count back)
  const LAUNCH = '2026-12-24', FIRST = 1;                                         // (FIRST: the forest, second in the list of habitats)
  const since = date => dayNumber(date) - dayNumber(LAUNCH) + FIRST;
  const shuffled = (list, roll) => list.map(b => [roll(), b]).sort((a, b) => a[0] - b[0]).map(x => x[1]);
  const poolOf = place => BIRDS.filter(b => (b.habitats || []).includes(place.id));
  /** The kinds of spot a bird would use in a place: its own, or the nearest thing to them if it's a long way from home (as long as
   *  it's no bigger than the place has ROOM to hide). */
  function settles(bird, place) {
    const here = new Set(place.SCENES[0].SPOTS.map(s => s.kind)), fits = !place.ROOM || bird.size <= place.ROOM;
    return bird.where.flatMap(k => (here.has(k) ? [k] : fits && (place.LIKE || {})[k] || []));
  }
  /** The birds that could be a place's vagrant: those of the other habitats, if they'd find somewhere to settle, would be a
   *  surprise there, and aren't one of the wrong names it already uses. */
  function straysOf(place) {
    const said = new Set(poolOf(place).flatMap(b => b.names));
    return BIRDS.filter(b => ((b.strays || []).includes(place.id) || b.habitats && !b.habitats.includes(place.id) && !(place.ORDINARY || []).includes(b.id)) && !said.has(b.names[0]) && settles(b, place).length);
  }
  /** Which habitat a date is for: they take turns. `turn` counts that habitat's own days. */
  const habitatOn = (date, habitats) => ({ habitat: habitats[mod(since(date), habitats.length)], turn: Math.floor(since(date) / habitats.length) });
  /** Which of a habitat's scenes a day had there: by the habitats' taking turns, or, on a day picked for a habitat whose turn it
   *  wasn't (as the test page can), by the date alone, as plan() does. */
  const sceneOn = (date, habitat, habitats) => { const o = habitatOn(date, habitats); return habitat.SCENES[mod(o.habitat === habitat ? o.turn : dayNumber(date), habitat.SCENES.length)]; };
  /** The fifteen birds a place has on one of its turns: the scarce and rare ones whose day it is (each by its own chance, and
   *  more scarce ones if that left fewer than SCARCE), and common ones for the rest, picked across the kinds of spot they use so
   *  each day has some of every sort. */
  function deal(number, place, time, seat = '') {
    const all = poolOf(place), luck = dice('the hide rarities ' + place.id + ' ' + number + seat), pool = all.filter(b => !night(b));
    // (a scarce or rare night bird only on its own chance, as by day; then one or two of those, and a common one if none came up)
    const owls = DARK[time] ? shuffled(all.filter(night), luck).filter(b => !odds(b) || luck() < odds(b).chance) : [];
    const dark = owls.slice(0, owls.length > 1 && luck() < 0.4 ? NIGHT : 1);
    const shy = pool.filter(b => odds(b) && luck() < odds(b).chance).slice(0, 4);
    const more = shuffled(pool.filter(b => b.rarity === 'scarce' && !shy.includes(b)), luck);
    while (shy.filter(b => b.rarity === 'scarce').length < SCARCE && more.length) shy.push(more.pop());
    const common = shuffled(pool.filter(b => !odds(b)), dice('the hide deals ' + place.id + ' ' + number + seat)).sort((a, b) => (a.where[0] < b.where[0] ? -1 : a.where[0] > b.where[0] ? 1 : 0));
    const n = DAILY - dark.length - shy.length, from = luck();      // (spaced evenly, from a different place each day, so every one gets its turns)
    const picked = Array.from({ length: n }, (_, k) => common[Math.floor((k + from) * common.length / n)]);
    // Every kind of spot has a bird: a kind the even spacing stepped over takes the place of one from the kind with most
    for (const kind of new Set(common.map(b => b.where[0]))) {
      if (picked.some(b => b.where[0] === kind)) continue;
      const most = picked.reduce((m, b) => { m[b.where[0]] = (m[b.where[0]] || 0) + 1; return m; }, {}), big = Object.keys(most).sort((x, y) => most[y] - most[x])[0];
      picked[picked.findIndex(b => b.where[0] === big)] = common.find(b => b.where[0] === kind);
    }
    return dark.concat(shy, picked);
  }
  /** The whole day in a habitat: { date, place (which of its layouts, taking turns), time (of day: dawn, day or dusk), birds, vagrant,
   *  visits: { a bird's id: its visits } }. Everyone has the same place and time; `seat`, a player's own (game.js keeps one on each
   *  device), deals them their own birds and vagrant, and their own times for them. */
  function plan(date, habitat, turn = dayNumber(date), seat = '') {
    const place = habitat.SCENES[mod(turn, habitat.SCENES.length)], strays = straysOf(habitat);
    const ahead = [...seat].reduce((n, ch) => n * 31 + ch.charCodeAt(0), 0) % strays.length, lap = turn + ahead;    // (each seat a different way round the vagrants)
    const time = timeOn(turn), roll = dice('the hide ' + place.name + ' ' + date + seat), birds = deal(turn, place, time, seat),
      vagrant = shuffled(strays, dice('the hide strays ' + place.id + ' ' + Math.floor(lap / strays.length) + seat))[mod(lap, strays.length)], visits = {}, taken = [];
    const free = (bird, from, to) => {
      const empty = place.SPOTS.filter(s => !taken.some(k => k.spot === s && k.from < to + 1 && k.to > from - 1));
      const where = settles(bird, habitat), up = bird.perches && roll() < bird.perches ? empty.filter(s => s.kind === 'tree') : [], open = up.length ? up : empty.filter(s => where.includes(s.kind));
      return open[Math.floor(roll() * open.length)];
    };
    const add = (bird, from) => {
      const [least, most] = bird === vagrant ? [24, 28] : bird.stay, stay = 3 + (least + roll() * (most - least)) * (bird === vagrant ? 1 : (odds(bird) || {}).stay || 1), spot = free(bird, from, from + stay + 2);
      if (!spot) return null;
      const v = visit(bird, spot, from, from + stay, roll);
      taken.push(v);
      (visits[bird.id] = visits[bird.id] || []).push(v);
      return v;
    };
    // The vagrant first, so its spot is kept for it: once, after you've settled in and well before the end
    add(vagrant, 45 + roll() * 150);
    // The night birds while it's dark: as the watch starts at dawn, as it ends at dusk
    birds.filter(night).forEach(bird => {
      const [from, to] = DARK[time];
      let t = from + roll() * 10, left = odds(bird) ? odds(bird).visits : 3;
      while (left && t < Math.min(to, LONGEST) - 6) { const v = add(bird, t); if (v) { left--; t = v.to + 8 + roll() * 12; } else t += 4; }
    });
    // The scarce and rare ones next, at times of their own: once or twice in the watch, never at the very start or the end
    birds.filter(b => odds(b) && !night(b)).forEach(bird => {
      let t = 20 + roll() * 120, left = odds(bird).visits;
      while (left && t < WATCH - 40) { const v = add(bird, t); if (v) { left--; t = v.to + 50 + roll() * 60; } else t += 4; }
    });
    // Then everyone else, in an order that changes daily: the first few are there as the shutter opens
    const order = shuffled(birds.filter(b => !odds(b) && !night(b)), roll);
    order.forEach((bird, k) => {
      let t = k < 3 ? -8 : k * 5 - 8 + roll() * 6;
      while (t < LONGEST - 6) { const v = add(bird, t); t = v ? v.to + 7 + roll() * 11 : t + 4; }
    });
    const day = { date, place, time, birds, vagrant, visits, seat };
    habits(day);
    return day;
  }

  /** Signatures for the day, by dice of their own, so the birds, their spots and their times stay as they were: a visit with one
   *  gets `habit` { kind, from, to }. */
  function habits(day) {
    const roll = dice('the hide habits ' + day.place.name + ' ' + day.date + (day.seat || '')), done = [];
    // (the scarce and rare ones choose first, and always try: they come so seldom that seeing one at it is a treat)
    const all = [day.vagrant].concat(day.birds).flatMap(b => (HABITS[b.habit] ? (day.visits[b.id] || []).map(v => [b, v]) : [])).sort((p, q) => !!odds(q[0]) - !!odds(p[0]) || p[1].from - q[1].from);
    for (const [bird, v] of all) {
      const h = HABITS[bird.habit];
      if (roll() > (odds(bird) ? 1 : OFTEN) || !h.at.includes(v.spot.kind) || h.wet && !(day.place.ground && day.place.ground(v.spot.x, v.spot.z)[1])) continue;
      const from = room(v, h.lasts, roll, t => t > 8 && t + h.lasts < WATCH && !done.some(d => t < d.to + QUIET && t + h.lasts > d.from - QUIET));
      if (from === null) continue;
      v.habit = { kind: bird.habit, from, to: from + h.lasts };
      done.push(v.habit);
    }
  }
  /** When in a visit a bird could stop for `lasts` seconds, as it gets to one of the places it wanders to (the rest of its wandering
   *  put back to make room, and the end of it left out if there's no time for it), or null if there's nowhere `ok` says will do. */
  function room(v, lasts, roll, ok) {
    const end = v.leave === 'fly' ? v.to - FLY : v.to, cover = v.leave === 'cover' && v.steps.length > 1 ? v.steps[v.steps.length - 1] : null, wander = cover ? v.steps.slice(0, -1) : v.steps;
    const tries = shuffled(wander.map((s, k) => k), roll);
    for (const k of tries) {
      const s = wander[k], at = Math.max(s.t + s.took, v.enter === 'fly' ? v.from + FLY : v.from) + 0.3, next = k + 1 < wander.length ? wander[k + 1].t : cover ? cover.t : end, gap = next - at;
      if (gap >= lasts + 1.5) { const t = at + roll() * (gap - lasts - 1.5); if (ok(t)) return t; continue; }    // time enough as it is
      if (!ok(at)) continue;
      const later = wander.slice(k + 1).map(w => Object.assign({}, w, { t: w.t + lasts + 0.6 - gap }));
      const fits = () => {
        const last = later[later.length - 1], done = last ? last.t + last.took : at + lasts + 0.6, x = last ? last.nx : s.nx;
        if (!cover) return done <= end - 0.5 ? {} : null;
        const took = Math.max(0.4, Math.abs(cover.nx - x) / v.pace);
        return end - took >= done ? { t: end - took, x, took } : null;
      };
      let walk;
      while (!(walk = fits()) && later.length) later.pop();
      if (!walk) continue;
      v.steps = wander.slice(0, k + 1).concat(later, cover ? [Object.assign({}, cover, walk)] : []);
      return at;
    }
    return null;
  }
  /** How far under (the water, or down into the reeds) a bird is that goes down at `a` of the way through and is back up by `b`:
   *  a fifth of a second each way, as a diver. */
  const under_ = (p, a, b) => Math.max(0, Math.min(1, (p - a) / 0.08, (b - p) / 0.08));
  /** Down out of the sky into the reeds or grass, a moment out of sight, and up again (`p` from 0 to 1). */
  function pounce(at, p, flap) {
    const under = under_(p, 0.28, 0.62);
    if (under >= 1) return null;
    const down = p <= 0.28 ? ease(p / 0.28) : p < 0.62 ? 1 : 1 - ease((p - 0.62) / 0.38);
    return Object.assign(at, { y: at.y * (1 - down), pose: p < 0.62 ? 'up' : flap }, under ? { sink: under } : {});
  }
  /** A bird at its signature, `p` of the way through it (null while it's out of sight: under the water, or down in the reeds). */
  function doing(kind, at, p, t, v, flap) {
    const s = at.spot, arc = Math.sin(p * Math.PI), inward = Math.sign(s.x - at.x) || v.away;      // (a dash goes towards the middle of its spot, not off the edge)
    const reach = d => Math.min(d, Math.max(4, s.reach));
    if (kind === 'upend') return Object.assign(at, { pose: p > 0.12 && p < 0.88 ? 'upend' : 'feed' });
    if (kind === 'strike') return Object.assign(at, { pose: p < 0.7 ? 'feed' : p < 0.84 ? 'stab' : 'stand' });
    if (kind === 'sky') return Object.assign(at, { pose: 'sky', yaw: at.yaw * 0.4 });                             // (turned a little more to you)
    if (kind === 'sweep') return Object.assign(at, { pose: 'feed', yaw: at.yaw + Math.sin(t * 3) * 0.45 });
    if (kind === 'plunge' || kind === 'drop') {                                                               // down it goes, under (or into the grass), and back up to its perch
      const under = under_(p, 0.26, 0.58);                                                                     // (slipping under, as a diver does, not blinking out)
      if (under >= 1) return null;
      const down = p <= 0.26 ? ease(p / 0.26) : p < 0.58 ? 1 : p < 0.88 ? 1 - ease((p - 0.58) / 0.3) : 0;
      return Object.assign(at, { y: s.y * (1 - down), pose: !down ? at.pose : p < 0.58 ? 'level' : flap, flying: down > 0 && !under, yaw: down ? -v.away * Math.PI / 2 : at.yaw }, under ? { sink: under } : {});
    }
    if (kind === 'pounce') return pounce(at, p, flap);
    if (kind === 'hover') {                                                                                    // hanging still, wings going hard, then down on something
      const held = s.y + Math.sin(v.habit.from * 0.7) * 16, q = (p - 0.45) / 0.55;                          // (at the height it was at, as it stopped)
      if (p >= 0.45) return pounce(Object.assign(at, q < 0.62 ? { y: held } : {}), q, flap);                     // (back up to where it'd have drifted to, by the time it's up)
      return Object.assign(at, { y: held, pose: Math.floor(t * 9) % 2 ? 'up' : 'down' });
    }
    if (kind === 'song') {                                                                                     // up and up, hanging there singing, and floating down
      const high = p < 0.3 ? ease(p / 0.3) : p < 0.75 ? 1 : 1 - ease((p - 0.75) / 0.25);
      if (high < 0.03) return at;
      return Object.assign(at, { y: s.y + high * 45 + (p > 0.3 && p < 0.75 ? Math.sin(t * 5) : 0), pose: p > 0.75 ? 'up' : Math.floor(t * 8) % 2 ? 'up' : 'down', flying: true });
    }
    if (kind === 'crouch') return Object.assign(at, { sink: 0.45 * Math.min(1, p / 0.12, (1 - p) / 0.12) });
    if (kind === 'bob') return p > 0.1 && p < 0.9 ? Object.assign(at, { y: at.y + (Math.floor(t * 4) % 2) * 2 }) : at;
    if (kind === 'stamp') { const up = Math.floor(t * 4) % 2; return Object.assign(at, { pose: up ? 'stand' : 'feed', y: at.y + up * 1.5 }); }
    if (kind === 'puff') return Object.assign(at, { pose: p > 0.1 && p < 0.9 ? 'display' : at.pose, yaw: at.yaw * 0.5 });
    if (kind === 'leap') {                                                                                     // one jump, wings out
      const hop = Math.max(0, Math.sin(p * Math.PI));
      return Object.assign(at, hop > 0.15 ? { y: at.y + hop * 8, pose: 'wings', flying: true, yaw: at.yaw * 0.5 } : { pose: 'stand' });   // (turned to you, to show its wings)
    }
    if (kind === 'whirr') return Object.assign(at, p > 0.25 && p < 0.6 ? { pose: Math.floor(t * 10) % 2 ? 'wings' : 'stand', y: at.y + 1, yaw: at.yaw * 0.5 } : { pose: 'stand' });
    if (kind === 'drum') return Object.assign(at, { pose: Math.floor(t * 14) % 2 ? 'feed' : 'stand' });
    if (kind === 'headdown') return Object.assign(at, { pose: p < 0.88 ? 'hang' : at.pose, y: at.y - 10 * arc });
    if (kind === 'creep') {                                                                                    // up in little hops, then down to the foot on the wing
      if (p < 0.7) return Object.assign(at, { y: at.y + 14 * (Math.floor(p / 0.7 * 7) / 7), pose: Math.floor(t * 3) % 2 ? 'feed' : 'stand' });
      return Object.assign(at, { y: at.y + 14 * (1 - ease((p - 0.7) / 0.3)), pose: flap, flying: true });
    }
    if (kind === 'stare') return Object.assign(at, { yaw: p > 0.1 && p < 0.9 ? 0 : at.yaw * 0.5 });          // (face on)
    if (kind === 'hang') return p > 0.1 && p < 0.9 ? Object.assign(at, { pose: 'hang', y: at.y - 6 }) : at;   // (hanging from where its feet were)
    if (kind === 'flit') return arc < 0.1 ? at : Object.assign(at, { y: at.y + 6 * arc, x: at.x + v.away * 3 * arc, pose: Math.floor(t * 12) % 2 ? 'up' : 'down', flying: true });
    if (kind === 'toss') return Object.assign(at, { pose: Math.floor(t * 3) % 3 ? 'feed' : 'stand', x: at.x + (Math.floor(t * 3) % 2 ? 1 : -1) * 1.5 * Math.min(1, arc * 3) });
    if (kind === 'rock') return Object.assign(at, { x: at.x + Math.sin(t * Math.PI * 2.5) * 1.5 });
    if (kind === 'bury') return Object.assign(at, { pose: p > 0.15 && p < 0.85 ? 'feed' : 'stand', y: at.y + (Math.floor(t * 4) % 2 && p > 0.15 && p < 0.85 ? 0.8 : 0) });
    if (kind === 'strut') { const step = Math.sin(p * Math.PI * 2); return Object.assign(at, { x: at.x + step * 6, yaw: (Math.cos(p * Math.PI * 2) > 0 ? -1 : 1) * Math.PI / 2 * 0.7 }); }
    if (kind === 'hop') return Object.assign(at, { x: at.x + v.away * 9 * arc, y: at.y + Math.abs(Math.sin(p * Math.PI * 3)) * 6 });
    if (kind === 'moonwalk') {                                                                                 // facing one way, sliding the other in tiny steps, then a hop back
      const facing = -Math.sign(at.yaw) || v.away, back = p < 0.75 ? Math.floor(p / 0.75 * 8) / 8 : 1 - (p - 0.75) / 0.25;
      return Object.assign(at, { x: at.x - facing * 12 * back });
    }
    if (kind === 'swing') return p > 0.08 && p < 0.92 ? Object.assign(at, { pose: Math.floor(t * 2) % 2 ? 'swingL' : 'swingR', yaw: at.yaw * 0.6 }) : at;
    if (kind === 'dive') {                                                                                     // faster and steeper than a pounce, wings shut
      const under = under_(p, 0.22, 0.55);
      if (under >= 1) return null;
      const down = p <= 0.22 ? (p / 0.22) ** 2 : p < 0.55 ? 1 : 1 - ease((p - 0.55) / 0.45);
      return Object.assign(at, { y: at.y * (1 - down), pose: p < 0.55 ? 'level' : flap }, under ? { sink: under } : {});
    }
    if (kind === 'swoop') return Object.assign(at, { y: at.y * (1 - 0.85 * ease(arc)), pose: arc > 0.2 ? 'level' : at.pose });
    if (kind === 'patter') {                                                                                   // down to the water, hanging there, wings fluttering
      const low = p < 0.2 ? ease(p / 0.2) : p < 0.8 ? 1 : 1 - ease((p - 0.8) / 0.2);
      return Object.assign(at, { y: at.y * (1 - low) + 3 * low + (low > 0.9 ? Math.floor(t * 8) % 2 : 0), pose: low > 0.5 ? (Math.floor(t * 12) % 2 ? 'up' : 'down') : at.pose });
    }
    if (kind === 'hoverdive') {
      const under = under_(p, 0.62, 0.74);
      if (under >= 1) return null;
      const high = p < 0.25 ? ease(p / 0.25) : p < 0.5 ? 1 : p < 0.62 ? 1 - ((p - 0.5) / 0.12) ** 2 : 0;
      const pose = p < 0.25 ? flap : p < 0.5 ? (Math.floor(t * 10) % 2 ? 'up' : 'down') : p < 0.62 ? 'level' : p < 0.85 ? flap : at.pose;
      return Object.assign(at, { y: at.y + 30 * high + (p >= 0.74 && p < 0.85 ? 3 * Math.sin((p - 0.74) / 0.11 * Math.PI) : 0), pose, flying: p < 0.85 && !under, yaw: p < 0.62 ? -v.away * Math.PI / 2 : at.yaw }, under ? { sink: under } : {});
    }
    if (kind === 'under') {                                                                                    // gone a few seconds; up a little way along, and back
      const under = under_(p, 0.1, 0.65);
      if (under >= 1) return null;
      const off = p < 0.4 ? 0 : p < 0.75 ? 1 : 1 - (p - 0.75) / 0.25;
      return Object.assign(at, { x: at.x + inward * reach(8) * off }, under ? { sink: under } : {});
    }
    if (kind === 'wingsup') return Object.assign(at, { pose: p > 0.1 && p < 0.85 ? 'wingsup' : at.pose });
    if (kind === 'snatch') return Object.assign(at, { y: at.y * (1 - ease(arc) * 0.96), pose: p < 0.5 ? 'up' : flap });
    if (kind === 'dance') {                                                                                    // a bow, a jump, a bow, a jump
      const hop = Math.max(0, Math.sin(p * Math.PI * 4));
      return Object.assign(at, hop > 0.1 ? { y: at.y + hop * 6, pose: 'stand', flying: true } : { pose: 'feed' });
    }
    if (kind === 'trot') {                                                                                     // quick steps out and back, the tail bobbing as it goes
      const out = Math.sin(p * Math.PI);
      return Object.assign(at, { x: at.x + inward * reach(16) * out, pose: Math.floor(t * 5) % 2 ? 'stand' : 'feed', yaw: -(p < 0.5 ? inward : -inward) * Math.PI / 2 });
    }
    if (kind === 'flash') return Object.assign(at, { pose: p > 0.1 && p < 0.9 ? 'flash' : at.pose, yaw: at.yaw * 0.5 });   // (turned a little more to you, to show it off)
    if (kind === 'run') {                                                                                      // a dash, a stop, a peck, and back
      const out = p < 0.2 ? ease(p / 0.2) : p < 0.75 ? 1 : 1 - ease((p - 0.75) / 0.25), moving = p < 0.2 || p > 0.75;
      return Object.assign(at, { x: at.x + inward * reach(14) * out, pose: p > 0.45 && p < 0.62 ? 'feed' : 'stand', yaw: moving ? -(p < 0.5 ? inward : -inward) * Math.PI / 2 : at.yaw });
    }
    if (kind === 'sally') {                                                                                    // out, snap, and back to the same perch
      if (arc < 0.08) return at;
      return Object.assign(at, { x: at.x + v.away * 18 * arc, y: at.y + 10 * arc, pose: flap, flying: true, yaw: (p < 0.5 ? -v.away : v.away) * Math.PI / 2 });
    }
    return at;
  }

  /** How far away a bird is at a point of its spot: further back as it nears its cover, so it goes behind. */
  function depth(s, x) {
    if (!s.coverZ || s.cover === undefined) return s.z;
    return s.z + (s.coverZ - s.z) * Math.min(1, Math.max(0, 1 - Math.abs(x - s.cover) / Math.max(20, Math.abs(s.x - s.cover) - s.reach + 12)));
  }
  const HOLE = 0.4, DUCK = 0.7;                                      // how far a big bird sits down in its hole; seconds to duck down into a fern, or come up out of one
  const ease = p => p * p * (3 - 2 * p);
  /** Where a bird is at a moment: { x, y, z, yaw, pose, spot }, or null while it's away (or under the water). */
  function whereIs(day, bird, t) {
    const v = (day.visits[bird.id] || []).find(k => t >= k.from && t < k.to);
    if (!v) return null;
    const s = v.spot, height = s.y || 0, beats = ['up', 'level', 'down', 'level'], flap = beats[Math.floor(t * bird.beat * 4 / 2) % 4];
    const air = (p, side, x) => {                         // p: 0 is far off and high, 1 is at the spot
      const e = ease(p), far = 1 - e;
      // (all the way out of sight: over the far shore, small, and lost in the haze)
      return { x: x + side * far * 820, y: height + far * 210 + Math.sin(e * Math.PI) * 14, z: depth(s, x) + far * 900, yaw: 0, pose: flap, spot: s, flying: true, fade: Math.min(1, e / 0.12) };
    };
    if (v.enter === 'fly' && t < v.from + FLY) return Object.assign(air((t - v.from) / FLY, v.side, v.landing), { yaw: v.side * Math.PI / 2 });
    const last = v.steps.filter(k => k.t <= t).pop() || v.steps[0], gone = v.leave === 'fly' ? v.to - FLY : v.to;
    const p = last.took ? Math.min(1, Math.max(0, (t - last.t) / last.took)) : 1, x = last.x + (last.nx - last.x) * p, moving = p < 1;
    if (v.leave === 'fly' && t >= gone) { const end = v.steps[v.steps.length - 1].nx; return Object.assign(air(1 - (t - gone) / FLY, v.away, end), { yaw: -v.away * Math.PI / 2 }); }
    const heading = s.face || (last.nx === last.x ? v.away : Math.sign(last.nx - last.x));
    const at = { x, y: height, z: depth(s, x), yaw: -heading * Math.PI / 2 * (moving ? 1 : 0.8), pose: s.kind === 'tree' || !bird.shape ? 'perch' : 'stand', spot: s, flying: false };     // (a parrot or an owl always perches)
    const h = v.habit, signing = h && t >= h.from && t < h.to;
    if (s.kind === 'air') { Object.assign(at, { y: height + Math.sin(t * 0.7) * 16, pose: Math.floor(t / 2.6) % 3 ? 'up' : flap, flying: true }); return signing ? doing(h.kind, at, (t - h.from) / (h.to - h.from), t, v, flap) : at; }
    if (s.kind === 'trunk') {                              // hopping up the trunk and back down, stopping to peck
      const from = v.from + FLY, p = Math.min(1, Math.max(0, (t - from) / Math.max(1, gone - from)));
      Object.assign(at, { yaw: -heading * Math.PI / 2, y: height + Math.round(Math.min(p, 1 - p) * 12) * 2, pose: t % 4.5 > 3 && Math.floor(t * 6) % 2 ? 'feed' : 'stand' });
      return signing ? doing(h.kind, at, (t - h.from) / (h.to - h.from), t, v, flap) : at;
    }
    if (s.hole) at.yaw = v.away * 0.5;                     // (at a hole, it looks out, and a little to one side)
    if (s.low || s.hole) {                                 // in low cover, it ducks down into it as it gets there, and comes up out of it (or into its hole)
      const out = v.enter === 'cover' ? 1 - (t - v.from) / DUCK : 0, back = v.leave === 'cover' ? 1 - (gone - t) / DUCK : 0;
      if (Math.max(out, back) > 0) at.sink = Math.min(1, Math.max(out, back));
      if (s.hole && bird.size >= 0.9) at.sink = Math.max(at.sink || 0, HOLE);   // (a big bird looks out of its hole, head and shoulders; a small one sits at the way in)
    }
    if (signing) return doing(h.kind, at, (t - h.from) / (h.to - h.from), t, v, flap);
    if (!moving && last.feed && t > last.t + last.took + 0.6) {
      if (bird.dives) {                                    // under it goes, and up again before it moves on
        const next = v.steps[v.steps.indexOf(last) + 1], up = next ? next.t : gone;
        const down = Math.max(last.t + last.took + 0.6, h && h.to > last.t ? h.to : 0);           // (after a signature at this stop, it goes under fresh, not halfway)
        at.sink = Math.min(1, Math.max(0, Math.min(t - down, up - t) / DIVE));
        return at.sink < 1 ? at : null;
      }
      if (bird.shape && bird.shape !== 'kingfisher' && bird.shape !== 'auk') at.pose = 'feed'; }
    if (!moving && s.kind === 'stem') at.y += Math.sin(t * 2) * 0.8;                                        // the stem sways
    return at;
  }

  /** Is the day's vagrant still 'coming', 'here' (until it takes off), or 'gone'? */
  function vagrantAt(day, t) {
    const v = (day.visits[day.vagrant.id] || [])[0];
    return !v || t >= (v.leave === 'fly' ? v.to - FLY : v.to) ? 'gone' : t < v.from ? 'coming' : 'here';
  }
  /** What to say once all fifteen are named: only worth staying if the vagrant's here or on its way. */
  function offer(state) {
    if (state === 'gone') return 'That\'s all fifteen, and the vagrant has been and gone. Time to finish.';
    return 'That\'s all fifteen. ' + (state === 'here' ? 'The vagrant is out there now. Look for it' : 'The vagrant is still to come. Stay for it') + ', or finish.';
  }

  root.HideDay = { habitatOn, sceneOn, timeOn, TIMES, DARK, LAUNCH, straysOf, settles, vagrantAt, offer, WATCH, LONGEST, POWERS, DAILY, RARITY, HABITS, plan, whereIs, dice };
  if (typeof module === 'object') module.exports = root.HideDay;
})(typeof window === 'object' ? window : globalThis, typeof HideBirds === 'object' ? HideBirds : require('./birds.js'));
