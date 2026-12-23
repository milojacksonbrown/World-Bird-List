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
  const RARITY = { scarce: { chance: 1 / 4, visits: 2, stay: 0.8 }, rare: { chance: 1 / 10, visits: 1, stay: 0.7 } };
  const odds = b => RARITY[b.rarity];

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

  const dayNumber = date => Math.round(Date.parse(date + 'T00:00:00Z') / 864e5);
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
  const habitatOn = (date, habitats) => ({ habitat: habitats[dayNumber(date) % habitats.length], turn: Math.floor(dayNumber(date) / habitats.length) });
  /** Which of a habitat's scenes a day had there: by the habitats' taking turns, or, on a day picked for a habitat whose turn it
   *  wasn't (as the test page can), by the date alone, as plan() does. */
  const sceneOn = (date, habitat, habitats) => { const o = habitatOn(date, habitats); return habitat.SCENES[(o.habitat === habitat ? o.turn : dayNumber(date)) % habitat.SCENES.length]; };
  /** The fifteen birds a place has on one of its turns: the scarce and rare ones whose day it is (each by its own chance), and
   *  common ones for the rest, picked across the kinds of spot they use so each day has some of every sort. */
  function deal(number, place) {
    const pool = poolOf(place), luck = dice('the hide rarities ' + place.id + ' ' + number);
    const shy = pool.filter(b => odds(b) && luck() < odds(b).chance).slice(0, 4);
    const common = shuffled(pool.filter(b => !odds(b)), dice('the hide deals ' + place.id + ' ' + number)).sort((a, b) => (a.where[0] < b.where[0] ? -1 : a.where[0] > b.where[0] ? 1 : 0));
    const n = DAILY - shy.length, from = luck();                    // (spaced evenly, from a different place each day, so every one gets its turns)
    return shy.concat(Array.from({ length: n }, (_, k) => common[Math.floor((k + from) * common.length / n)]));
  }
  /** The whole day in a habitat: { date, place (which of its layouts, taking turns), birds, vagrant, visits: { a bird's id: its visits } } */
  function plan(date, habitat, turn = dayNumber(date)) {
    const place = habitat.SCENES[turn % habitat.SCENES.length], strays = straysOf(habitat);
    const roll = dice('the hide ' + place.name + ' ' + date), birds = deal(turn, place),
      vagrant = shuffled(strays, dice('the hide strays ' + place.id + ' ' + Math.floor(turn / strays.length)))[turn % strays.length], visits = {}, taken = [];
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
    // The scarce and rare ones next, at times of their own: once or twice in the watch, never at the very start or the end
    birds.filter(odds).forEach(bird => {
      let t = 20 + roll() * 120, left = odds(bird).visits;
      while (left && t < WATCH - 40) { const v = add(bird, t); if (v) { left--; t = v.to + 50 + roll() * 60; } else t += 4; }
    });
    // Then everyone else, in an order that changes daily: the first few are there as the shutter opens
    const order = shuffled(birds.filter(b => !odds(b)), roll);
    order.forEach((bird, k) => {
      let t = k < 3 ? -8 : k * 5 - 8 + roll() * 6;
      while (t < LONGEST - 6) { const v = add(bird, t); t = v ? v.to + 7 + roll() * 11 : t + 4; }
    });
    return { date, place, birds, vagrant, visits };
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
    if (s.kind === 'air') return Object.assign(at, { y: height + Math.sin(t * 0.7) * 16, pose: Math.floor(t / 2.6) % 3 ? 'up' : flap, flying: true });
    if (s.kind === 'trunk') {                              // hopping up the trunk and back down, stopping to peck
      const from = v.from + FLY, p = Math.min(1, Math.max(0, (t - from) / Math.max(1, gone - from)));
      return Object.assign(at, { yaw: -heading * Math.PI / 2, y: height + Math.round(Math.min(p, 1 - p) * 12) * 2, pose: t % 4.5 > 3 && Math.floor(t * 6) % 2 ? 'feed' : 'stand' });
    }
    if (s.hole) at.yaw = v.away * 0.5;                     // (at a hole, it looks out, and a little to one side)
    if (s.low || s.hole) {                                 // in low cover, it ducks down into it as it gets there, and comes up out of it (or into its hole)
      const out = v.enter === 'cover' ? 1 - (t - v.from) / DUCK : 0, back = v.leave === 'cover' ? 1 - (gone - t) / DUCK : 0;
      if (Math.max(out, back) > 0) at.sink = Math.min(1, Math.max(out, back));
      if (s.hole && bird.size >= 0.9) at.sink = Math.max(at.sink || 0, HOLE);   // (a big bird looks out of its hole, head and shoulders; a small one sits at the way in)
    }
    if (!moving && last.feed && t > last.t + last.took + 0.6) {
      if (bird.dives) {                                    // under it goes, and up again before it moves on
        const next = v.steps[v.steps.indexOf(last) + 1], up = next ? next.t : gone;
        at.sink = Math.min(1, Math.max(0, Math.min(t - last.t - last.took - 0.6, up - t) / DIVE));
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

  root.HideDay = { habitatOn, sceneOn, straysOf, settles, vagrantAt, offer, WATCH, LONGEST, POWERS, DAILY, RARITY, plan, whereIs, dice };
  if (typeof module === 'object') module.exports = root.HideDay;
})(typeof window === 'object' ? window : globalThis, typeof HideBirds === 'object' ? HideBirds : require('./birds.js'));
