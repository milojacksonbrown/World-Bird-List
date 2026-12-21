// The Hide's day: which birds come, where and when. It's all worked out from the date before you start, so everyone gets
// the same birds at the same moments, and where a bird is depends only on the clock. No page in here (Tests/hide.test.js).
(function (root, BIRDS) {
  'use strict';
  const WATCH = 300;                                      // a watch lasts five minutes
  const SNACKS = { tea: { seconds: 30, cost: 50 }, sandwich: { seconds: 60, cost: 100 } };   // more time, for points: each once a day
  const LONGEST = WATCH + SNACKS.tea.seconds + SNACKS.sandwich.seconds;                       // so the birds' day is planned this far
  const FLY = 5;                                          // seconds to fly in or away
  const DIVE = 0.45;                                      // seconds to slip under the water, or come up
  const POINTS = { first: 100, wrong: 25, least: 25, vagrant: 250, unaided: 25, second: 2 };   // each bird; less for each wrong name; the vagrant; more for naming it first time without the guidebook; each second left once all ten are found

  /** Random numbers that come out the same for the same words. */
  function dice(words) {
    let h = 1779033703;
    for (const ch of words) h = Math.imul(h ^ ch.charCodeAt(0), 3432918353), h = h << 13 | h >>> 19;
    return () => { h = h + 0x6D2B79F5 | 0; let t = Math.imul(h ^ h >>> 15, 1 | h); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
  }

  /** One visit: where, from when to when, how it comes and goes, and its wandering: [time, x] at each turn. */
  function visit(bird, spot, from, to, roll) {
    const v = { spot, from, to, side: roll() < 0.5 ? -1 : 1, away: roll() < 0.5 ? -1 : 1, steps: [] };
    const covered = spot.cover !== undefined;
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
  /** The ten birds a place has on a date: its whole pool, shuffled and dealt out like cards, so none comes back until every hand
   *  has been played; then shuffled again. Dealt by the kind of spot they use, so each day has some of every sort. */
  function deal(date, place) {
    const pool = BIRDS.filter(b => (b.habitats || []).includes(place.id)), hands = Math.floor(pool.length / 10), number = dayNumber(date);
    const cards = shuffled(pool, dice('the hide deals ' + place.id + ' ' + Math.floor(number / hands))).slice(0, hands * 10).sort((a, b) => (a.where[0] < b.where[0] ? -1 : a.where[0] > b.where[0] ? 1 : 0));
    return cards.filter((_, k) => k % hands === number % hands);
  }
  /** The whole day in a habitat: { date, place (which of its layouts, taking turns), birds, vagrant, visits: { a bird's id: its visits } } */
  function plan(date, habitat) {
    const place = habitat.SCENES[dayNumber(date) % habitat.SCENES.length];
    const roll = dice('the hide ' + place.name + ' ' + date), birds = deal(date, place), strays = BIRDS.filter(b => (b.strays || []).includes(place.id)), vagrant = strays[Math.floor(roll() * strays.length)], visits = {}, taken = [];
    const free = (bird, from, to) => {
      const empty = place.SPOTS.filter(s => !taken.some(k => k.spot === s && k.from < to + 1 && k.to > from - 1));
      const up = bird.perches && roll() < bird.perches ? empty.filter(s => s.kind === 'tree') : [], open = up.length ? up : empty.filter(s => bird.where.includes(s.kind));
      return open[Math.floor(roll() * open.length)];
    };
    const add = (bird, from) => {
      const stay = 3 + bird.stay[0] + roll() * (bird.stay[1] - bird.stay[0]), spot = free(bird, from, from + stay + 2);
      if (!spot) return null;
      const v = visit(bird, spot, from, from + stay, roll);
      taken.push(v);
      (visits[bird.id] = visits[bird.id] || []).push(v);
      return v;
    };
    // The vagrant first, so its spot is kept for it: once, after you've settled in and well before the end
    add(vagrant, 45 + roll() * 150);
    // Then everyone else, in an order that changes daily: the first few are there as the shutter opens
    const order = shuffled(birds, roll);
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
    const heading = last.nx === last.x ? v.away : Math.sign(last.nx - last.x);
    const at = { x, y: height, z: depth(s, x), yaw: -heading * Math.PI / 2 * (moving ? 1 : 0.8), pose: s.kind === 'tree' ? 'perch' : 'stand', spot: s, flying: false };
    if (s.kind === 'air') return Object.assign(at, { y: height + Math.sin(t * 0.7) * 16, pose: Math.floor(t / 2.6) % 3 ? 'up' : flap, flying: true });
    if (!moving && last.feed && t > last.t + last.took + 0.6) {
      if (bird.dives) {                                    // under it goes, and up again before it moves on
        const next = v.steps[v.steps.indexOf(last) + 1], up = next ? next.t : gone;
        at.sink = Math.min(1, Math.max(0, Math.min(t - last.t - last.took - 0.6, up - t) / DIVE));
        return at.sink < 1 ? at : null;
      }
      if (bird.shape !== 'kingfisher' && bird.shape !== 'auk') at.pose = 'feed'; }
    if (!moving && s.kind === 'stem') at.y += Math.sin(t * 2) * 0.8;                                        // the stem sways
    return at;
  }

  /** What naming a bird is worth after so many wrong names, and whether you looked in the guidebook. */
  /** Is the day's vagrant still 'coming', 'here' (until it takes off), or 'gone'? */
  function vagrantAt(day, t) {
    const v = (day.visits[day.vagrant.id] || [])[0];
    return !v || t >= (v.leave === 'fly' ? v.to - FLY : v.to) ? 'gone' : t < v.from ? 'coming' : 'here';
  }
  /** What to say once all ten are named: only worth staying if the vagrant's here or on its way. */
  function offer(state, spare) {
    const bank = spare ? 'finish and bank ' + spare + ' points for the time left' : 'finish';
    if (state === 'gone') return 'That\'s all ten, and the rare bird has been and gone. Time to ' + bank + '.';
    return 'That\'s all ten. ' + (state === 'here' ? 'There\'s a rare bird out there now, worth ' + POINTS.vagrant + ' points. Look for it' : 'A rare bird is still to come, worth ' + POINTS.vagrant + ' points. Stay for it') + ', or ' + bank + '.';
  }
  const worth = (vagrant, wrong, read) => (vagrant ? Math.max(POINTS.vagrant - wrong * POINTS.wrong * 2, 100) : Math.max(POINTS.first - wrong * POINTS.wrong, POINTS.least)) + (wrong || read ? 0 : POINTS.unaided);

  root.HideDay = { vagrantAt, offer, WATCH, LONGEST, SNACKS, POINTS, plan, whereIs, worth, dice };
  if (typeof module === 'object') module.exports = root.HideDay;
})(typeof window === 'object' ? window : globalThis, typeof HideBirds === 'object' ? HideBirds : require('./birds.js'));
