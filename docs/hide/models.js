// The Hide: the shapes of its birds and plants, as small 3D models made of coloured blocks (the birds themselves are in birds.js). No page in here, so Tests/hide.test.js can
// read it too. lib/ply2d.js draws a model as a pile of flat slices ("sprite stacking"), from any side and at any size.
// Directions: a bird faces +y; z is up. One block is about 2.5 cm.
(function (root, P) {
  'use strict';

  /** A random-looking number from 0 to 1 that's the same every time for the same two numbers. */
  const speck = (a, b) => { const n = Math.sin(a * 127.1 + b * 311.7) * 43758.5453; return n - Math.floor(n); };
  /** Fills an egg shape: centre, then how far it reaches each way. `colour` is a colour, or a function giving one. */
  function egg(v, cx, cy, cz, rx, ry, rz, colour) {
    for (let z = Math.floor(cz - rz); z <= cz + rz; z++) for (let y = Math.floor(cy - ry); y <= cy + ry; y++) for (let x = Math.floor(cx - rx); x <= cx + rx; x++) {
      if (((x - cx) / rx) ** 2 + ((y - cy) / ry) ** 2 + ((z - cz) / rz) ** 2 <= 1) { const q = typeof colour === 'function' ? colour(x, y, z) : colour; if (q) v.set(x, y, z, q); }
    }
    return v;
  }
  const EYE = [20, 20, 22], BLACK = [34, 34, 40];
  /** A colour that may be one colour, or a pattern: a function giving one. */
  const tint = (q, ...at) => (typeof q === 'function' ? q(...at) : q);

  /** A heron's signatures: its neck shot out and down, stabbing the water ('stab'), or stretched up, bill to the sky ('sky'). */
  function heronPose(c, how) {
    const L = c.leg || 8, long = c.long || 8, sky = how === 'sky', top = L + 8 + c.neck, v = P.createVolume(11, 40, L + c.neck + (sky ? 24 : 18));
    v.fillBox(3, 9, 0, 3, 9, L, c.legs).fillBox(7, 11, 0, 7, 11, L, c.legs);
    if (c.knees) v.fillBox(3, 9, L >> 1, 3, 9, (L >> 1) + 1, c.knees).fillBox(7, 11, L >> 1, 7, 11, (L >> 1) + 1, c.knees);
    egg(v, 5, 9, L + 3, 4, 9, 4.6, (x, y, z) => tint(c.back, x, y, z - L));
    egg(v, 5, 15, L + 4, 2.6, 3.4, 4, c.chest || c.front);
    if (sky) {                                                            // upright and thin, the bill straight up: a reed among reeds
      for (let z = L + 5; z <= top; z++) egg(v, 5, 16, z, c.thick, c.thick, 1, c.front);
      egg(v, 5, 16.5, top + 1.5, 2.1, 2.4, 2.4, (x, y, z) => tint(c.head, x, y + 2, z - top));
      for (let k = 0; k < long; k++) { const q = tint(c.bill, k); v.set(5, 17, top + 4 + k, q); if (k < long / 2) v.set(5, 16, top + 4 + k, q); }
      return v.set(3, 17, top + 2, EYE).set(7, 17, top + 2, EYE);
    }
    const hy = 29, hz = 3;                                                // the head down at the water, well out in front
    for (let k = 0; k <= 12; k++) egg(v, 5, 17 + (hy - 2 - 17) * k / 12, L + 5 + (hz + 1 - L - 5) * k / 12, c.thick, c.thick, 1, c.front);
    egg(v, 5, hy, hz + 1, 2, 2.6, 2, (x, y, z) => tint(c.head, x, y - hy + 18.5, z - hz));
    for (let k = 0; k < long; k++) { const q = tint(c.bill, k); v.set(5, Math.min(39, hy + 2 + (k >> 1)), Math.max(0, hz - (k >> 1)), q); }
    return v.set(3, hy + 1, hz + 2, EYE).set(7, hy + 1, hz + 2, EYE);
  }

  // ---------- The body shapes, each recoloured for its birds. `feed`: head down, looking for food (or, for a few, the name of a
  // signature pose: a duck's 'upend', a heron's 'stab' and 'sky', a songbird's 'flash', a gamebird's 'display' and 'wings', a
  // wader's 'wingsup'; day.js HABITS) ----------
  const SHAPES = {
    /** Low on the water, with a round head and a flat bill. Feeding, it dips its head; up-ending, it's all tail. */
    duck(c, feed) {
      const v = P.createVolume(13, 25, 17);
      if (feed === 'upend') { egg(v, 6, 10, 4, 5, 6, 7, (x, y, z) => (z > 8 ? c.tail : tint(c.flank, x, y, z))); return v.fillBox(5, 7, 10, 7, 9, 14, c.tail); }
      egg(v, 6, 10, 3.5, 5.2, 9.5, 4.6, (x, y, z) => (y > 14 ? c.breast : y < 3 ? c.tail : z > 5.5 ? tint(c.back, x, y, z) : tint(c.flank, x, y, z)));
      v.fillBox(5, 0, 5, 7, 2, 7, c.tail);
      if (feed) { egg(v, 6, 19.5, 3.4, 2.8, 3.2, 3, c.head); return v.fillBox(5, 22, 1, 7, 24, 1, c.bill).set(3, 20, 4, EYE).set(9, 20, 4, EYE); }   // (head down, bill in the water)
      v.fillBox(5, 16, 6, 7, 18, 8, c.collar);
      if (c.crest) v.fillBox(5, 13, 8, 7, 15, 12, c.crest);
      egg(v, 6, 18, 10.5, 2.8, 3.2, 3.2, c.head);
      return v.fillBox(5, 21, 9, 7, 24, 9, c.bill).set(3, 19, 11, EYE).set(9, 19, 11, EYE);
    },
    /** Low on the water with a slim upright neck, a crest and a dagger bill. */
    grebe(c) {
      const v = P.createVolume(11, 27, 23);
      egg(v, 5, 10, 2.5, 4.4, 9.5, 3.8, (x, y, z) => (z > 3.5 ? tint(c.back, x, y, z) : c.flank));
      egg(v, 5, 16.5, 10, 1.5, 1.7, 7, (x, y) => (y > 16 ? c.front : c.nape || c.back));
      egg(v, 5, 17.5, 16.5, 2.2, 3, 2.2, (x, y, z) => (z > 17 ? c.crest : c.front));
      if (!c.plain) v.fillBox(3, 14, 14, 3, 16, 16, c.ruff).fillBox(7, 14, 14, 7, 16, 16, c.ruff).fillBox(4, 13, 18, 4, 15, 20, c.crest).fillBox(6, 13, 18, 6, 15, 20, c.crest);
      return v.fillBox(5, 20, 16, 5, 26, 16, c.bill).set(3, 19, 17, [170, 40, 30]).set(7, 19, 17, [170, 40, 30]);
    },
    /** Long legs, a slim neck: `bill` gives its height at each step out from the face; `legs` how long they are. */
    wader(c, how) {
      const feed = how === true;                                      // ('wingsup' is standing, wings raised)
      const L = c.leg, v = P.createVolume(11, 34, L + 20);
      v.fillBox(3, 9, 0, 3, 9, L, c.legs).fillBox(7, 10, 0, 7, 10, L, c.legs);
      egg(v, 5, 9, L + 3, 3.8, 8, 3.8, (x, y, z) => (z >= L + 2 && c.wing(x, y, z - L) ? c.dark : y > 13 && c.breast ? c.breast : tint(c.body, x, y, z - L)));
      const hy = feed ? 21 : 17.5, hz = feed ? L - 2 : L + 11;
      for (let k = 0; k <= 8; k++) egg(v, 5, 14 + (hy - 14) * k / 8, L + 4 + (hz - L - 4) * k / 8, 1.5, 1.6, 1.8, (x, y) => (y < 16 && !feed ? c.nape : c.front || c.breast || c.body));
      egg(v, 5, hy, hz, 1.7, 2.6, 2, (x, y, z) => (z > hz || y < hy - 1.5 ? c.nape : c.front || c.body));
      if (c.shield) v.fillBox(4, Math.round(hy + 2), Math.round(hz) + 1, 6, Math.round(hy + 2), Math.round(hz) + 2, c.shield);
      c.bill.forEach((z, k) => v.set(5, Math.round(hy + 2.5) + k, Math.round(hz) + z - (feed ? k >> 1 : 0), tint(c.billColour, k)));
      if (c.crest) for (let k = 0; k < 7; k++) v.set(5, Math.round(hy) - 2 - k, Math.round(hz) + 2 + (k >> 1), c.crest);
      if (how === 'wingsup') for (const x of [1, 9]) for (let z = L + 5; z <= L + 17; z++) for (let y = 4; y <= 12 - Math.max(0, z - L - 13); y++)   // both wings held straight up
        v.set(x, y, z, c.wing(x, y, z - L) ? c.dark : tint(c.body, x, y, z - L));
      return v.set(3, Math.round(hy + 1), Math.round(hz), EYE).set(7, Math.round(hy + 1), Math.round(hz), EYE);
    },
    /** Tall: long legs, a long neck and a dagger of a bill. Feeding, it draws its neck in and leans out. A stork, flamingo or
     *  crane has longer legs (`leg`), a bill that's bent (`bend`, its height at each step) or spoon-ended, or a crown. */
    heron(c, feed) {
      if (feed === 'stab' || feed === 'sky') return heronPose(c, feed);
      const L = c.leg || 8, neck = feed ? Math.max(5, c.neck >> 1) : c.neck, top = L + 8 + neck, out = feed ? 5 : 0, v = P.createVolume(11, 40, L + c.neck + 18);
      v.fillBox(3, 9, 0, 3, 9, L, c.legs).fillBox(7, 11, 0, 7, 11, L, c.legs);
      if (c.knees) v.fillBox(3, 9, L >> 1, 3, 9, (L >> 1) + 1, c.knees).fillBox(7, 11, L >> 1, 7, 11, (L >> 1) + 1, c.knees);
      egg(v, 5, 9, L + 3, 4, 9, 4.6, (x, y, z) => tint(c.back, x, y, z - L));
      egg(v, 5, 15, L + 4, 2.6, 3.4, 4, c.chest || c.front);
      for (let z = L + 5; z <= top; z++) egg(v, 5, 17 + out * (z - L - 5) / neck + Math.sin((z - L - 5) / neck * Math.PI) * (c.curl || 1.6), z, c.thick, c.thick, 1, c.front);
      egg(v, 5, 18.5 + out, top + 1.5, 2.1, 3.6, 2, (x, y, z) => tint(c.head, x, y - out, z - top));
      if (c.crest) v.fillBox(5, 11 + out - (c.hammer || 0), top + 2, 5, 15 + out, top + 2 + (c.hammer ? 1 : 0), c.crest);
      if (c.crown) for (let k = 0; k < 40; k++) { const a = speck(k, 3) * 6.283, r = 2 + speck(k, 4) * 2; v.set(Math.round(5 + Math.cos(a) * r * 0.8), Math.round(17 + out + Math.sin(a) * r), top + 4 + Math.round(speck(k, 5) * 3), c.crown); }
      const long = c.long || 8;
      for (let k = 0; k < long; k++) {
        const z = top + 1 + (c.bend ? c.bend[k] : Math.round(k * (feed ? -0.4 : c.tilt || 0))), q = tint(c.bill, k);
        v.set(5, 22 + out + k, z, q);
        if (k < long / 2 || c.deep) v.set(5, 22 + out + k, z + 1, q);
        if (c.spoon && k > long - 4) v.fillBox(3, 22 + out + k, z, 7, 22 + out + k, z, q);
      }
      return v.set(3, 20 + out, top + 2, EYE).set(7, 20 + out, top + 2, EYE);
    },
    /** Small and upright, big-headed, with a dagger bill. */
    kingfisher(c) {
      const v = P.createVolume(11, 20, 17);
      egg(v, 5, 6, 5.5, 3.6, 4.2, 5.4, (x, y, z) => (y > 6 ? tint(c.front, x, y, z) : tint(c.back, x, y, z)));
      v.fillBox(4, 0, 0, 6, 3, 2, c.tail || c.back);
      egg(v, 5, 8.5, 12, 3.6, 4, 3.4, (x, y, z) => (z < 10.5 && y > (c.collar ? 3 : 9) ? c.throat : tint(c.head, x, y, z)));
      if (c.crest) for (let k = 0; k < 5; k++) v.fillBox(4, 4 + k, 14, 6, 4 + k, 16 - (k & 1), c.crest);
      v.fillBox(1, 7, 11, 1, 10, 11, c.cheek || c.front).fillBox(9, 7, 11, 9, 10, 11, c.cheek || c.front);
      v.fillBox(5, 12, 11, 5, 18, 11, c.bill).fillBox(5, 12, 12, 5, 15, 12, c.bill);
      return v.set(1, 9, 12, EYE).set(9, 9, 12, EYE).set(2, 9, 12, EYE).set(8, 9, 12, EYE);
    },
    /** Small and round, on thin legs, its tail as long as `tail`: with a moustache, a crest or a long bill if it has one. */
    songbird(c, feed) {
      const T = c.tail, v = P.createVolume(11, T + 26, 22), y0 = T + 5, dip = feed === true ? 3 : 0;
      v.fillBox(4, y0, 0, 4, y0, 3, c.legs).fillBox(6, y0, 0, 6, y0, 3, c.legs);
      egg(v, 5, y0, 7, 3.6, 5.2, 3.9, (x, y, z) => (z > 7 && Math.abs(x - 5) > 1 && c.wing && y < y0 + 2 ? c.wing(x, y - y0, z) : z > 7.5 ? tint(c.back, x, y, z) : tint(c.belly, x, y, z)));
      const lean = feed === 'swingL' ? -1 : feed === 'swingR' ? 1 : 0;                                // (a motmot's tail, swung up or down like a pendulum)
      for (let k = 0; k < T; k++) { const back = c.cocked ? 4 + (k >> 2) : 4 + k, up = c.cocked ? 8 + k : 6 - (k >> 3), dz = Math.round(lean * k * 0.5); v.fillBox(4, y0 - back, Math.max(0, up + dz), 6, y0 - back, Math.max(0, up + dz) + 1, c.tailColour(k)); }       // (`cocked`: held straight up)
      egg(v, 5, y0 + 5, 12 - dip, 3, 3.2, 3, (x, y, z) => (z < 10.6 - dip && y > y0 + 4 ? c.throat : tint(c.head, x, y, z + dip)));
      for (let k = 0; k < c.bill; k++) v.set(5, y0 + 8 + k, 12 - dip - Math.round(k * k * (c.curve || 0)), c.billColour);
      if (c.moustache) v.fillBox(2, y0 + 6, 8 - dip, 2, y0 + 7, 12 - dip, c.moustache).fillBox(8, y0 + 6, 8 - dip, 8, y0 + 7, 12 - dip, c.moustache);
      if (c.crest) for (let k = 0; k < 6; k++) v.fillBox(5, y0 + 5 - k, 14 - dip, 5, y0 + 5 - k, 19 - dip - (k >> 1), c.crest).set(5, y0 + 5 - k, 19 - dip - (k >> 1), c.plainCrest ? c.crest : EYE);
      if (c.mask) v.fillBox(2, y0 + 5, 12 - dip, 2, y0 + 7, 12 - dip, EYE).fillBox(8, y0 + 5, 12 - dip, 8, y0 + 7, 12 - dip, EYE);
      if (feed === 'flash') for (const x of [0, 1, 9, 10]) for (let y = -3; y <= 3; y++) for (let z = 8; z <= 13; z++) {   // the wings lifted out from its sides, the shoulders puffed up
        if (Math.abs(y) + Math.abs(z - 10.5) > 4.5) continue;
        v.set(x, y0 + y, z, c.wing ? c.wing(x, z >= 10 ? 0 : z === 9 ? -2 : -3, z) : tint(c.back, x, y, z));
      }
      return v.set(2, y0 + 6, 13 - dip, EYE).set(8, y0 + 6, 13 - dip, EYE);
    },
    /** A bird of prey on a perch: upright, broad-shouldered, hook-billed, its tail hanging behind. */
    raptor(c) {
      const v = P.createVolume(15, 28, 28);
      v.fillBox(5, 15, 0, 5, 16, 4, c.legs).fillBox(9, 15, 0, 9, 16, 4, c.legs);
      for (let k = 0; k < c.tail; k++) v.fillBox(5, Math.round(10 - k * 0.8), Math.max(0, Math.round(6 - k * 0.6)), 9, Math.round(11 - k * 0.8), Math.max(0, Math.round(7 - k * 0.6)), c.tailColour);
      egg(v, 7, 14, 11, 4.4, 4.8, 7.6, (x, y, z) => (y > 14 ? tint(c.belly, x, y, z) : c.back));
      for (const x of [2, 3, 11, 12]) for (let z = 5; z < 18; z++) v.fillBox(x, 8 + (z >> 3), z, x, 14 + (z > 13 ? 1 : 0), z, c.wing(1 - (z - 5) / 13));
      egg(v, 7, 15.5, 20.5, 3.3, 3.8, 3.5, c.head);
      v.fillBox(7, 19, 20, 7, 20, 21, c.billColour).set(7, 21, 20, c.billColour).set(7, 21, 19, BLACK);
      return v.set(4, 17, 21, EYE).set(10, 17, 21, EYE);
    },
    /** A parrot on a branch: upright and stocky, with a big head, a hooked bill and a tail that hangs straight down (`tail` long,
     *  for a macaw). `face`: a bare patch round the eye. */
    parrot(c) {
      const T = c.tail, lift = Math.max(0, Math.round(T * 0.75) - 5), v = P.createVolume(13, 20, lift + 26);
      v.fillBox(4, 12, lift, 4, 13, lift + 2, c.legs).fillBox(8, 12, lift, 8, 13, lift + 2, c.legs);
      for (let k = 0; k < T; k++) v.fillBox(5 + (k > T * 0.7 ? 1 : 0), 7 - (k >> 3), Math.max(0, lift + 5 - Math.round(k * 0.78)), 7 - (k > T * 0.7 ? 1 : 0), 8 - (k >> 3), Math.max(0, lift + 5 - Math.round(k * 0.78)), c.tailColour(k / Math.max(1, T - 1)));
      egg(v, 6, 10, lift + 9, 4, 4, 6, (x, y, z) => (Math.abs(x - 6) > 2.4 && y < 12 ? tint(c.wing, x, y, z - lift) : y > 10 ? tint(c.belly, x, y, z - lift) : tint(c.back, x, y, z - lift)));
      egg(v, 6, 11.5, lift + 17, 3.4, 3.6, 3.4, (x, y, z) => (c.face && y > 12 && Math.abs(x - 6) > 1.4 && z > lift + 15.6 && z < lift + 18.6 ? c.face : tint(c.head, x, y, z - lift)));
      v.fillBox(5, 15, lift + 15, 7, 16, lift + 18, c.bill).fillBox(6, 17, lift + 14, 6, 17, lift + 17, c.bill).set(6, 16, lift + 14, c.bill);
      return v.set(3, 13, lift + 18, EYE).set(9, 13, lift + 18, EYE);
    },
    /** A toucan or hornbill on a branch: a long, deep bill as big as its head (`bill` long; `billColour(k)`, from the face, 0, to
     *  the tip, 1), a short tail, and for a hornbill a `casque` on top of the bill. */
    bigbill(c) {
      const B = c.bill, T = c.tail || 6, v = P.createVolume(13, B + 22, 30);
      v.fillBox(4, 10, 0, 4, 11, 3, c.legs).fillBox(8, 10, 0, 8, 11, 3, c.legs);
      for (let k = 0; k < T; k++) v.fillBox(5, 6 - (k >> 1), Math.max(0, 7 - k), 7, 7 - (k >> 1), Math.max(0, 8 - k), c.tailColour);
      egg(v, 6, 9, 10, 4, 4.4, 6.4, (x, y, z) => (Math.abs(x - 6) > 2.6 && y < 11 ? tint(c.wing, x, y, z) : y > 9 ? tint(c.belly, x, y, z) : tint(c.back, x, y, z)));
      egg(v, 6, 11, 18, 3.2, 3.4, 3.2, (x, y, z) => (c.face && y > 11 && Math.abs(x - 6) > 1.4 && z > 17 && z < 20 ? c.face : tint(c.head, x, y, z)));
      for (let k = 0; k < B; k++) {
        const p = k / Math.max(1, B - 1), top = 20 - Math.round(p * 1.6), low = Math.round(15 + p * 3.4 + p * p * 0.6), w = p < 0.5 ? 1 : 0;
        v.fillBox(6 - w, 14 + k, Math.min(low, top), 6 + w, 14 + k, top, c.billColour(p));
        if (c.casque && p < 0.65) v.fillBox(6 - w, 14 + k, top + 1, 6 + w, 14 + k, top + 3 - Math.round(p * 3), tint(c.casque, p));
      }
      return v.set(3, 12, 19, EYE).set(9, 12, 19, EYE);
    },
    /** An anhinga on a perch: upright, its wings held out to dry. */
    drying(c) {
      const v = P.createVolume(43, 26, 34);
      v.fillBox(20, 13, 0, 20, 14, 3, c.legs).fillBox(23, 13, 0, 23, 14, 3, c.legs);
      for (let k = 0; k < 11; k++) v.fillBox(20, Math.round(9 - k * 0.7), Math.max(0, 5 - (k >> 1)), 23, Math.round(10 - k * 0.7), Math.max(1, 6 - (k >> 1)), k > 9 ? [150, 128, 100] : BLACK);
      egg(v, 21.5, 12, 9, 3.4, 4, 6.4, BLACK);
      for (const side of [-1, 1]) for (let x = 3; x < 20; x++) for (let z = Math.round(15 - x * 0.1); z > 4 + x * 0.28 - (x % 3); z--) v.set(Math.round(21.5 + side * x), 11, z, z > 11 && (x + z) % 3 ? c.silver : BLACK);
      for (let z = 14; z < 27; z++) egg(v, 21.5, 14 + Math.sin((z - 14) / 13 * Math.PI) * 2, z, 1.2, 1.4, 1, BLACK);
      egg(v, 21.5, 15.5, 27.5, 1.6, 2.6, 1.6, BLACK);
      return v.fillBox(21, 18, 28, 21, 24, 28, c.bill).set(20, 16, 28, [200, 60, 50]).set(23, 16, 28, [200, 60, 50]);
    },
    /** Upright, black above and white below, with a deep triangle of a bill. */
    auk(c) {
      const v = P.createVolume(13, 22, 23);
      v.fillBox(4, 8, 0, 4, 11, 1, c.legs).fillBox(8, 8, 0, 8, 11, 1, c.legs);
      egg(v, 6, 8, 8, 4.8, 5.4, 7.4, (x, y, z) => (y > 9 && z < 14 ? c.belly : c.back));
      egg(v, 6, 10, 17, 3.6, 4, 3.8, (x, y, z) => (z > 19 || y < 8 || Math.abs(x - 6) < 1 && y < 12 ? c.back : c.face));
      for (let k = 0; k < 6; k++) v.fillBox(5, 13 + k, 15, 7, 13 + k, 19 - (k * 2 >> 2), k < 2 ? c.billBase : k === 2 ? c.stripe || [240, 208, 90] : c.bill);
      return v.set(2, 11, 18, EYE).set(10, 11, 18, EYE).set(3, 12, 18, EYE).set(9, 12, 18, EYE);
    },
    /** A gull or a tern: white below, grey or dark above (`back`), long wings crossed past the tail with dark tips (`tip`), on short
     *  legs (`leg`). A tern has a black `cap`, a forked tail (`fork`) and a slimmer build; a fulmar a thick neck and a stubby bill. */
    gull(c, feed) {
      const L = c.leg || 5, slim = c.cap ? 0.82 : 1, v = P.createVolume(13, 32, L + 20);
      v.fillBox(4, 13, 0, 4, 13, L, c.legs).fillBox(8, 13, 0, 8, 13, L, c.legs);
      egg(v, 6, 14, L + 5, 4.2 * slim, 8, 4.4 * slim, (x, y, z) => (z > L + 6.5 && (Math.abs(x - 6) > 1.8 || z > L + 8.5) ? tint(c.back, x, y, z) : tint(c.belly, x, y, z)));
      for (let k = 0; k < 10; k++) { const w = k < 4 ? 2 : 1; v.fillBox(6 - w, 10 - k, Math.round(L + 9 - k * 0.3), 6 + w, 10 - k, Math.round(L + 9.5 - k * 0.3), k > 4 ? tint(c.tip, k - 3) : tint(c.back, 6, 10 - k, L + 9)); }   // the folded wings, running back past the tail to dark tips
      v.fillBox(5, 4, L + 5, 7, 7, L + 6, c.belly);                                                // the tail, under the wings
      if (c.fork) for (let k = 0; k < 4; k++) v.set(5 - (k >> 1), 3 - k, L + 5, c.belly).set(7 + (k >> 1), 3 - k, L + 5, c.belly);
      const hy = feed ? 23 : 21, hz = feed ? L + 5 : L + 11;
      egg(v, 6, 19, L + 8, 2.6 * (c.thick || 1), 2.6, 3, c.neck || c.belly);
      egg(v, 6, hy, hz, 2.9 * slim, 3.3, 3, (x, y, z) => (c.cap && z > hz - 0.5 && y < hy + 2 ? c.cap : tint(c.head || c.belly, x, y, z)));
      for (let k = 0; k < (c.bill || 4); k++) {
        const z = hz - (feed ? k >> 1 : 0);
        v.set(6, hy + 3 + k, z, tint(c.billColour, k));
        if (k < 2 || c.deep) v.set(6, hy + 3 + k, z - 1, tint(c.billColour, k));
      }
      if (c.plume) for (let k = 0; k < 6; k++) v.set(3, hy + 2 - (k >> 1), hz - 1 - k, c.plume).set(9, hy + 2 - (k >> 1), hz - 1 - k, c.plume);       // (an Inca tern's moustache)
      return v.set(4, hy + 1, hz + 1, EYE).set(8, hy + 1, hz + 1, EYE);
    },
    /** An owl on a branch: a big round head on an upright body, its face a dish round two large eyes. */
    owl(c) {
      const v = P.createVolume(17, 18, 29);
      v.fillBox(5, 9, 0, 6, 12, 1, [200, 180, 130]).fillBox(10, 9, 0, 11, 12, 1, [200, 180, 130]).fillBox(6, 2, 0, 10, 4, 5, (typeof c.back === 'function' ? c.back(8, 3, 3) : c.back));
      egg(v, 8, 8, 9, 5.6, 5, 9, (x, y, z) => (y > 9 && Math.abs(x - 8) < 4.6 ? tint(c.belly, x, y, z) : tint(c.back, x, y, z)));
      egg(v, 8, 9, 20, 6, 5.4, 5.4, (x, y, z) => (y > 11 ? (Math.hypot(Math.abs(x - 8) - 2.6, z - 20) < 3.4 ? c.face : tint(c.back, x, y, z)) : tint(c.back, x, y, z)));
      if (c.bow) v.fillBox(5, 13, 15, 7, 14, 16, c.bow).fillBox(9, 13, 15, 11, 14, 16, c.bow);
      if (c.tufts) for (const x of [3, 12]) v.fillBox(x, 9, 24, x + 1, 10, 28, c.tufts);
      for (const x of [5, 10]) { v.fillBox(x, 14, 20, x + 1, 14, c.small ? 20 : 21, c.eyes); if (c.eyes[0] > 100) v.set(x + (x > 8 ? 0 : 1), 14, 20, EYE); }
      for (const x of [2, 14]) v.fillBox(x, 12, 20, x, 12, 21, c.eyes);
      return v.fillBox(8, 14, 17, 8, 15, 19, c.bill);
    },
    /** A bird that climbs: upright against a trunk in front of it, propped on its tail (unless it's `short`). `feed`: pecking. */
    climber(c, feed) {
      const v = P.createVolume(11, 26, 27), dip = feed ? 3 : 0;
      if (!c.short) for (let k = 0; k < 8; k++) v.fillBox(4, 4 + (k >> 2), 7 - k, 6, 5 + (k >> 2), 7 - k, c.tail);
      else v.fillBox(4, 4, 2, 6, 5, 4, c.tail);
      egg(v, 5, 6, 10, 3.6, 3.8, 6.4, (x, y, z) => (y > 7 ? tint(c.belly, x, y, z) : tint(c.back, x, y, z)));
      v.fillBox(3, 9, 6, 3, 11, 6, [110, 104, 96]).fillBox(7, 9, 7, 7, 11, 7, [110, 104, 96]);
      egg(v, 5, 7 + dip, 18, 2.9, 3.4, 3, (x, y, z) => tint(c.head, x, y - dip, z));
      if (c.crest) for (let k = 0; k < 5; k++) v.fillBox(5, 7 + dip - k, 20, 5, 7 + dip - k, 23 - (k > 2 ? 1 : 0), c.crest);
      for (let k = 0; k < c.bill; k++) v.set(5, 10 + dip + k, 18, c.billColour);
      v.fillBox(5, 10 + dip, 17, 5, 11 + dip, 17, c.billColour);
      return v.set(2, 9 + dip, 19, EYE).set(8, 9 + dip, 19, EYE);
    },
    /** A bird of the forest floor: plump on strong legs, with a long tail, a fan (`fan`: its colour from the middle, 0, to the
     *  edge, 1), or a lyre. Feeding, it pecks at the ground. */
    gamebird(c, feed) {
      if (feed === 'display') c = Object.assign({}, c, { fan: c.display || c.fan || (r => (r > 0.55 ? [244, 242, 234] : r > 0.35 ? [232, 226, 212] : tint(c.belly, 0, 0, 0))) });   // all its white feathers turned out
      const L = c.leg, T = c.tail, y0 = T + 9, v = P.createVolume(35, T + 34, L + 34), m = 17;
      v.fillBox(m - 2, y0, 0, m - 2, y0, L, c.legs).fillBox(m + 2, y0 + 1, 0, m + 2, y0 + 1, L, c.legs);
      egg(v, m, y0, L + 5, 5, 9, 5.2, (x, y, z) => (z > L + 4 ? tint(c.back, x, y, z - L) : tint(c.belly, x, y, z - L)));
      for (let k = 0; k < T; k++) v.fillBox(m - 1, y0 - 8 - k, L + 6 - (k >> 3), m + 1, y0 - 8 - k, L + 7 - (k >> 3), c.tailColour(k));
      if (c.fan) for (let x = -15; x <= 15; x++) for (let z = 0; z <= 16; z++) { const r = Math.hypot(x, z) / 16; if (r <= 1 && r > 0.15) v.fillBox(m + x, y0 - 8 - (r > 0.6 ? 1 : 0), L + 5 + z, m + x, y0 - 8, L + 5 + z, c.fan(r)); }
      if (c.lyre) for (let k = 0; k < 22; k++) {                                                                               // two broad outer feathers that curl at the ends, and lace between
        const z = L + 6 + k, w = 3 + Math.sin(k / 21 * Math.PI * 0.8) * 9 + (k > 17 ? (k - 17) * 1.2 : 0);
        for (const s of [-1, 1]) { v.fillBox(m + Math.round(s * w) - (s < 0 ? 1 : 0), y0 - 8 - (k >> 2), z, m + Math.round(s * w) + (s > 0 ? 1 : 0), y0 - 7 - (k >> 2), z, k % 5 === 0 ? [120, 74, 52] : [206, 170, 136]); }
        for (let x = -8; x <= 8; x += 2) if (Math.abs(x) < w - 1 && (x + k) % 3) v.set(m + x, y0 - 8 - (k >> 2), z, [222, 220, 216]);
      }
      if (feed === 'wings') for (const s of [-1, 1]) for (let w = 6; w <= 13; w++) for (let y = -6; y <= 5; y++) {            // its wings out to the sides
        const z = L + 6 + Math.round((w - 6) * 0.5) - (Math.abs(y + 0.5) > 4 + (13 - w) * 0.3 ? 99 : 0);
        if (z > 0) v.set(m + s * w, y0 + y, z, c.wingFlash ? (w > 8 ? c.wingFlash : tint(c.back, w, y, 5)) : tint(c.back, w, y, 5));
      }
      const hy = feed === true ? y0 + 14 : feed === 'display' ? y0 + 6 : y0 + 9, hz = feed === true ? 4 : feed === 'display' ? L + 13 : L + 16;
      for (let k = 0; k <= 9; k++) { const p = k / 9; egg(v, m, y0 + 6 + (hy - y0 - 6) * p, L + 7 + (hz - L - 7) * p, 2.4 - p * 0.7, 2.4 - p * 0.6, 1.8, (x, y, z) => (k < 3 ? tint(c.neck, x, y, z - L) : k < 5 ? c.collar : tint(c.neck, x, y, z - L))); }
      egg(v, m, hy + 1, hz + 1, 2.3, 3, 2.3, (x, y, z) => (Math.abs(x - m) > 1 && y > hy && (c.brow ? z > hz + 1.6 : z < hz + 2.4) ? c.cheek : c.head));
      if (c.crest) for (let k = 0; k < 6; k++) v.fillBox(m - 1, Math.round(hy) - 1 - k, Math.round(hz) + 3 - (k >> 1), m + 1, Math.round(hy) - k, Math.round(hz) + 3 - (k >> 1), c.crest);
      if (c.wattle) v.fillBox(m, Math.round(hy) + 3, Math.round(hz) - 3, m, Math.round(hy) + 4, Math.round(hz) - 1, c.wattle);
      return v.fillBox(m, Math.round(hy) + 4, Math.round(hz) + 1, m, Math.round(hy) + 5, Math.round(hz) + 1, c.billColour).set(m - 2, Math.round(hy) + 2, Math.round(hz) + 2, EYE).set(m + 2, Math.round(hy) + 2, Math.round(hz) + 2, EYE);
    },
  };

  /** The bird on the wing: `beat` is how high its wings are, from 1 (up) to -1 (down). */
  function flying(b, beat) {
    const f = b.fly, S = f.span, len = f.body, mid = 25, v = P.createVolume(S * 2 + 9, 48, 2 * Math.round(S * 0.8) + 13), cx = S + 4, cz = Math.round(S * 0.8) + 6;
    egg(v, cx, mid, cz, len * 0.28, len, len * 0.3, (x, y, z) => (z >= cz ? f.back : f.belly));
    for (let k = 0; k < f.tail; k++) v.fillBox(cx - 1 - (k >> 2), Math.round(mid - len) - k, cz, cx + 1 + (k >> 2), Math.round(mid - len) - k, cz, f.tailColour || f.back);
    if (f.trail) v.fillBox(cx - 1, Math.round(mid - len) - f.trail, cz - 1, cx - 1, Math.round(mid - len) + 2, cz - 1, f.legs).fillBox(cx + 1, Math.round(mid - len) - f.trail, cz - 1, cx + 1, Math.round(mid - len) + 2, cz - 1, f.legs);
    const face = Math.round(mid + len * 0.8 + f.neck);
    for (let y = mid; y <= face; y++) v.fillBox(cx - 1, y, cz, cx + 1, y, cz + 1, f.front || f.belly);
    egg(v, cx, face, cz + 1, 2.2, 3, 2.2, f.head);
    for (let k = 0; k < f.bill; k++) v.set(cx, face + 3 + k, cz + 1, f.billColour);
    for (const side of [-1, 1]) for (let x = 1; x <= S; x++) {
      const part = x / S, chord = f.chord * (part < 0.5 ? 1 : f.round ? 1.15 - part * 0.3 : 1.7 - part * 1.4), z = cz + 1 + Math.round(beat * (part < 0.5 ? x * 0.75 : S * 0.375 + (x - S / 2) * (beat > 0 ? 0.45 : 0.9)));
      const front = mid + len * 0.45 - part * f.chord * 0.5, colour = f.wing(part);
      v.fillBox(cx + side * x, Math.round(front - chord), z, cx + side * x, Math.round(front), z, colour).fillBox(cx + side * x, Math.round(front - chord), z - 1, cx + side * x, Math.round(front) - 1, z - 1, f.under ? f.under(part) : colour);
    }
    return v;
  }

  // ---------- The birds ----------
  /** The poses only some birds' signatures need (day.js HABITS), by signature. */
  const SIGNS = { upend: ['upend'], stab: ['strike'], sky: ['sky'], flash: ['flash'], display: ['puff'], wings: ['leap', 'whirr'], wingsup: ['wingsup'], hang: ['hang', 'headdown'], swingL: ['swing'], swingR: ['swing'] }, signPoses = b => Object.keys(SIGNS).filter(k => SIGNS[k].includes(b.habit));
  /** A bird's model: 'stand', 'feed', on a 'perch' in a tree, or flying with its wings 'up', 'level' or 'down'. */
  /** A model turned upside down (hanging under a twig, or coming down a trunk head first). */
  function upsideDown(v) {
    const u = P.createVolume(v.w, v.l, v.h);
    for (let z = 0; z < v.h; z++) for (let y = 0; y < v.l; y++) for (let x = 0; x < v.w; x++) { const q = v.get(x, y, z); if (q) u.set(x, y, v.h - 1 - z, q.color); }
    return u;
  }
  const birdVolume = (b, pose) => (pose === 'hang' ? upsideDown(SHAPES[b.perchShape || b.shape](b.perched || b.colours, false)) : pose === 'perch' ? SHAPES[b.perchShape || b.shape](b.perched || b.colours, false) : pose === 'stand' || pose === 'feed' || SIGNS[pose] ? SHAPES[b.shape](b.colours, pose === 'stand' ? false : pose === 'feed' || pose) : flying(b, { up: 1, level: 0.15, down: -0.7 }[pose])).build({ normals: true, name: b.id + pose });

  // ---------- Plants, and what else birds hide behind ----------
  const LEDGES = [[-44, 24], [-14, 31], [22, 26], [46, 34], [-30, 50], [6, 57], [36, 49], [-12, 79], [22, 72]];     // a cliff's ledges, across from its middle and how high
  const PERCHES = [[-27, 52], [-12, 69], [13, 76], [28, 60]];                                             // across from the trunk, and how high, in the tree's own blocks
  const tones = (three, seed) => (x, y, z) => { const s = speck(x * 3 + z, y * 5 + seed); return s > 0.7 ? three[0] : s > 0.3 ? three[1] : three[2]; };
  function trunk(seed, r, high, bark) {
    const wide = r * 2 + 13, m = wide >> 1, v = P.createVolume(wide, wide, high);
    for (let z = 0; z < high; z++) for (let y = 0; y < wide; y++) for (let x = 0; x < wide; x++) {
      const a = Math.atan2(y - m, x - m), root = Math.max(0, 9 - z) * (0.25 + 0.35 * Math.max(0, Math.cos(a * 4 + seed))), d = Math.hypot(x - m, y - m), R = r + root + Math.sin(a * 5 + seed) * 0.5 - z / high;
      if (d <= R && d > R - 3) v.set(x, y, z, bark(x, y, z));
    }
    return v;
  }
  function crown(seed, three) {
    const v = P.createVolume(59, 41, 62).fillCylinder(29, 20, 0, 26, 2.6, [104, 80, 56]), leaf = tones(three, seed);
    for (let k = 0; k < 8; k++) egg(v, 14 + speck(k, seed) * 30, 13 + speck(seed, k) * 14, 22 + speck(k, seed + 3) * 24, 9 + speck(k, 5) * 5, 9, 9 + speck(k, 6) * 5, leaf);
    return egg(v, 29, 20, 40, 17, 14, 16, leaf);
  }
  function shrub(seed, three, berry) {
    const v = P.createVolume(46, 26, 32), leaf = tones(three, seed);
    for (let k = 0; k < 7; k++) egg(v, 9 + speck(k, seed) * 27, 9 + speck(seed, k) * 8, 6 + speck(k, 3) * 10, 8, 7, 7 + speck(k, 6) * 3, leaf);
    egg(v, 22, 13, 17, 12, 9, 12, leaf);
    for (let k = 0; k < 26; k++) { const x = 6 + Math.floor(speck(k, seed + 2) * 34), z = 5 + Math.floor(speck(seed + 2, k) * 20); for (let y = 0; y < 13; y++) if (v.get ? v.get(x, y, z) : false) { v.set(x, y, z, berry); break; } }
    return v;
  }
  function meadowOf(seed, three, flowers, tall) {
    const v = P.createVolume(40, 18, tall ? 58 : 34);
    for (let k = 0; k < 170; k++) {
      const a = speck(k, seed) * 6.283, r = Math.sqrt(speck(seed, k + 7)), x = Math.round(19 + Math.cos(a) * r * (tall ? 14 : 17)), y = Math.round(8.5 + Math.sin(a) * r * 8), h = (tall ? 26 : 12) + Math.floor(speck(k + 3, seed + 5) * (tall ? 28 : 20) * (1 - r * 0.4));
      const stem = three[Math.floor(speck(k, seed + 9) * 3)], lean = (speck(k, 1) - 0.5) / 3;
      for (let z = 0; z < h; z++) v.set(x + (z > 8 ? Math.round(lean * (z - 8)) : 0), y, z, stem);
      const tip = x + Math.round(lean * (h - 8));
      if (k % 4 === 0) v.fillBox(tip, y, h - 4, tip, y, h - 1, flowers[2]);                            // seed heads
      if (k % 9 === 0) v.fillBox(tip, y, h - 1, tip + 1, y, h, flowers[k % 2]);
    }
    return v;
  }
  function leafy(seed, three) {
    const v = COVER.snag(seed, 118), leaf = tones(three, seed), foot = 37;
    // The trunk carries on up into the crown, with two boughs, clear of the limbs birds sit on
    const bark = (x, y, z) => (speck(x + y * 3, z) > 0.6 ? [124, 104, 84] : [102, 84, 68]);
    for (let z = 60; z < 104; z++) egg(v, foot + Math.sin(z / 15 + seed) * 2 * Math.min(1, z / 70), 12, z, 2.4, 2.4, 1, bark);
    for (const side of [-1, 1]) for (let k = 0; k <= 30; k++) egg(v, foot + side * k * 0.6, 12, 80 + k * 0.6, 1.4, 1.4, 1.4, bark);
    for (let k = 0; k < 9; k++) egg(v, foot - 24 + speck(k, seed) * 48, 12, 92 + speck(seed, k) * 14, 11, 9, 9, leaf);
    return egg(v, foot, 12, 101, 24, 11, 14, leaf);
  }
  const COVER = {
    /** A clump of reeds: thin stems of different heights, some with brown seed heads. */
    reeds(seed) {
      const v = P.createVolume(40, 18, 46);
      for (let k = 0; k < 150; k++) {
        const a = speck(k, seed) * 6.283, r = Math.sqrt(speck(seed, k + 7)), x = Math.round(19 + Math.cos(a) * r * 16), y = Math.round(8.5 + Math.sin(a) * r * 8), h = 24 + Math.floor(speck(k + 3, seed + 5) * 19);
        const stem = speck(k, seed + 9) > 0.45 ? [150, 160, 84] : speck(k, seed + 2) > 0.5 ? [112, 138, 70] : [194, 172, 108], lean = (speck(k, 1) - 0.5) / 4;
        for (let z = 0; z < h; z++) v.set(x + (z > 16 ? Math.round(lean * (z - 16)) : 0), y, z, stem);
        const tip = x + Math.round(lean * (h - 18));
        if (k % 5 === 0) v.fillBox(tip, y, h - 7, tip + 1, y + 1, h - 1, [104, 66, 40]);
      }
      return v;
    },
    /** A tussock of grass, on dry ground. */
    grass(seed) {
      const v = P.createVolume(30, 12, 16);
      for (let k = 0; k < 90; k++) {
        const x = 3 + Math.floor(speck(k, seed) * 24), y = 1 + Math.floor(speck(seed + 4, k) * 10), h = 5 + Math.floor(speck(k, seed + 8) * 10), lean = (speck(k, 3) - 0.5) / 2;
        for (let z = 0; z < h; z++) v.set(Math.round(x + lean * z), y, z, speck(k, seed + 1) > 0.5 ? [138, 160, 84] : [174, 178, 108]);
      }
      return v;
    },
    /** A round willow on a short trunk, its leaves nearly to the ground. */
    tree(seed) {
      const v = P.createVolume(59, 41, 62);
      v.fillCylinder(29, 20, 0, 26, 2.6, [104, 80, 56]);
      const leaf = (x, y, z) => { const s = speck(x * 3 + z, y * 5 + seed); return s > 0.7 ? [132, 162, 88] : s > 0.3 ? [98, 136, 72] : [72, 110, 60]; };
      for (let k = 0; k < 8; k++) egg(v, 14 + speck(k, seed) * 30, 13 + speck(seed, k) * 14, 22 + speck(k, seed + 3) * 24, 9 + speck(k, 5) * 5, 9, 9 + speck(k, 6) * 5, leaf);
      return egg(v, 29, 20, 40, 17, 14, 16, leaf);
    },
    /** An old, mostly bare tree, for perching in: its limbs end level at PERCHES, with a few leaves between. */
    snag(seed, high = 82) {
      const v = P.createVolume(75, 25, high), bark = (x, y, z) => (speck(x + y * 3, z) > 0.6 ? [124, 104, 84] : speck(z, x) > 0.85 ? [146, 128, 106] : [102, 84, 68]), foot = 37;
      for (let z = 0; z < 70; z++) egg(v, foot + Math.sin(z / 15 + seed) * 2 * (z / 70), 12, z, 3.6 - z / 30, 3.4 - z / 30, 1, bark);
      PERCHES.forEach(([dx, h], n) => {                    // out and up from the trunk, then level where a bird sits
        const from = h - 6 - Math.abs(dx) * 0.55, end = dx + Math.sign(dx) * 7;
        for (let k = 0; k <= 60; k++) { const p = k / 60, x = foot + end * p, z = Math.min(h - 1, from + (h - from) * p * 1.35), r = 1.9 - p * 0.9; egg(v, x, 12 + (n % 2 ? 1 : -1) * p * 2, z, r, r, r, bark); }
        for (let k = 0; k < 7; k++) v.set(Math.round(foot + end * 0.55 + Math.sign(dx) * k * 0.7), 12, Math.round(from + (h - from) * 0.74 - k), bark(k, n, 1));       // a broken twig
      });
      for (let k = 0; k < 6; k++) {                        // leaves, on the lower part of each limb
        const [dx, h] = PERCHES[[0, 3, 0, 3, 1, 2][k]], p = 0.3 + (k >> 1) * 0.17, from = h - 6 - Math.abs(dx) * 0.55;
        egg(v, foot + dx * 1.2 * p, 14, from + (h - from) * p, 5 + speck(k, 4) * 2, 4, 3.2, (x, y, z) => { const s = speck(x * 3 + z, y * 5 + k); return s > 0.7 ? [140, 160, 92] : s > 0.35 ? [108, 138, 78] : null; });
      }
      return v;
    },
    /** A boulder with a little moss on top. */
    rock(seed) {
      const v = P.createVolume(33, 23, 17), stone = (x, y, z) => (z > 11 && speck(x, y + seed) > 0.35 ? [122, 134, 82] : speck(x + z, y * 3 + seed) > 0.6 ? [150, 146, 136] : [128, 124, 116]);
      egg(v, 17, 11, 1, 14, 11, 13 + seed % 3, stone);
      return egg(v, 8, 12, 1, 8, 9, 8 + seed % 4, stone);
    },
    /** Lily pads on the water, some in flower. */
    lilies(seed) {
      const v = P.createVolume(48, 34, 5);
      for (let k = 0; k < 13; k++) {
        const cx = 5 + speck(k, seed) * 37, cy = 5 + speck(seed + 2, k) * 23, r = 2.6 + speck(k, seed + 6) * 2;
        for (let y = -5; y <= 5; y++) for (let x = -5; x <= 5; x++) if (x * x + y * y <= r * r && !(x > 0 && Math.abs(y) < 1)) v.set(Math.round(cx + x), Math.round(cy + y), 0, speck(k, 4) > 0.5 ? [98, 142, 82] : [120, 160, 92]);
        if (k % 4 === 0) v.fillBox(cx | 0, cy | 0, 1, (cx | 0) + 2, (cy | 0) + 2, 2, [240, 196, 206]).set((cx | 0) + 1, (cy | 0) + 1, 3, [244, 220, 120]);
      }
      return v;
    },
    /** A hole in a trunk, where a bird nests: dark, in a rim of worn bark. It sits in front of the trunk's own model. */
    hole() { const v = P.createVolume(9, 3, 12); egg(v, 4, 1, 6, 4.4, 1.4, 5.8, [86, 66, 50]); return egg(v, 4, 1, 6, 3.5, 1.6, 4.9, [22, 16, 14]); },
    // ---------- The coast's ----------
    /** A sea cliff, face on: bands of rock, ledges where seabirds stand (LEDGES: across from its middle, and how high), streaked white
     *  below them, and turf on top. Its ends fall away. `wide` for a narrow stack out at sea. */
    cliff(seed, wide = 120) {
      const H = 112, D = 24, v = P.createVolume(wide, D, H), m = wide / 2, ledges = LEDGES.filter(([dx]) => Math.abs(dx) < m - 12);
      const rock = (x, z, y) => {                         // bands of rock, cracked from top to bottom, darker where it's wet near the sea
        const s = speck(x + seed * 7, z + y), band = Math.floor((z + x * 0.35 + Math.sin(x / 9 + seed) * 4) / 6) % 4, crack = speck((x + (z >> 3)) >> 1, seed) > 0.92;
        const c = crack || s > 0.9 ? [84, 80, 76] : band === 0 ? [140, 130, 114] : band === 1 ? [120, 112, 100] : band === 2 ? [132, 124, 110] : [154, 144, 126];
        return z < 8 ? c.map(q => q * 0.7 | 0) : c;
      };
      for (let x = 0; x < wide; x++) {
        const end = Math.min(x, wide - 1 - x), top = Math.round(H * Math.min(1, 0.45 + end / 22) - 4 * Math.abs(Math.sin(x / 11 + seed)) - 3 * speck(x >> 2, seed));
        const streak = speck(x, seed + 1) > 0.72 ? 4 + speck(seed, x) * 12 : 0;               // the white of droppings, running down below a ledge
        for (let z = 0; z < top; z++) {
          const face = D - 4 - Math.round(2.5 * Math.sin(x / 13 + seed) + 2 * Math.sin(z / 11 + x / 23) + (speck(x >> 2, z >> 2) > 0.7 ? 1 : 0));
          const white = streak && ledges.some(([dx, h]) => Math.abs(x - m - dx) < 8 && z < h - 2 && z > h - 2 - streak);
          for (let y = Math.max(0, face - 5); y <= face; y++) v.set(x, y, z, z > top - 4 ? (speck(x, y + z) > 0.4 ? [104, 138, 70] : [130, 156, 84]) : white && y === face ? [232, 230, 218] : rock(x, z, y));
        }
      }
      ledges.forEach(([dx, h], k) => { const w = 6 + (k * 5) % 4; v.fillBox(Math.round(m + dx - w), D - 7, h - 3, Math.round(m + dx + w), D - 1, h - 1, [150, 142, 126]); });
      return v;
    },
    stack(seed) { return COVER.cliff(seed + 3, 48); },
    /** Marram grass on the dunes: tough, pale, arching blades, in a clump a bird can slip behind. */
    marram(seed) {
      const v = P.createVolume(40, 18, 30);
      for (let k = 0; k < 110; k++) {
        const a = speck(k, seed) * 6.283, r = Math.sqrt(speck(seed, k + 7)), x0 = 19 + Math.cos(a) * r * 16, y = Math.round(8.5 + Math.sin(a) * r * 8), h = 10 + Math.floor(speck(k + 3, seed + 5) * 12);
        const blade = speck(k, seed + 9) > 0.55 ? [184, 186, 124] : speck(k, seed + 2) > 0.45 ? [158, 166, 102] : [214, 200, 146], lean = (x0 - 19) / 16 * 0.5 + (speck(k, 1) - 0.5) * 0.4;
        for (let z = 0; z < h; z++) v.set(Math.round(x0 + lean * z * z / h), y, z, blade);
      }
      return v;
    },
    /** A rock on the shore, dark and wet, with brown wrack round its foot. */
    wrack(seed) {
      const v = P.createVolume(35, 25, 16), stone = (x, y, z) => (z < 4 ? (speck(x, y + seed) > 0.4 ? [112, 84, 44] : [86, 68, 40]) : speck(x + z, y * 3 + seed) > 0.6 ? [96, 98, 92] : [76, 80, 76]);
      egg(v, 18, 12, 1, 15, 11, 12 + seed % 3, stone);
      return egg(v, 8, 13, 1, 8, 9, 7 + seed % 4, stone);
    },
    post() { return P.createVolume(5, 5, 30).fillBox(1, 1, 0, 3, 3, 29, [122, 96, 68]).fillBox(1, 1, 27, 3, 3, 29, [150, 124, 92]); },
    /** A dead branch lying in the water. */
    branch(seed) {
      const v = P.createVolume(60, 14, 26);
      for (let x = 2; x < 58; x++) egg(v, x, 7, 2 + x * 0.22 + Math.sin(x / 7 + seed) * 1.5, 1.2, 1.6 + (58 - x) / 30, 1.6 + (58 - x) / 30, [112, 92, 72]);
      for (let k = 0; k < 9; k++) v.set(38 + k, 7 - (k >> 1), 11 + k, [112, 92, 72]).set(39 + k, 7 - (k >> 1), 11 + k, [98, 80, 62]);
      return v;
    },
    // ---------- The forest's ----------
    /** The foot of a great tree, going up out of sight. Oak, pine and birch differ in their bark. */
    oak(seed) { return trunk(seed, 9, 176, (x, y, z) => (speck((x + y) >> 1, z >> 3) > 0.62 ? [78, 66, 52] : speck(x, z + seed) > 0.8 ? [128, 134, 84] : [116, 98, 76])); },
    pine(seed) { return trunk(seed, 7, 176, (x, y, z) => (speck((x * 2 + y) >> 2, z >> 2) > 0.55 ? [110, 66, 46] : z > 50 ? [196, 120, 74] : [152, 96, 66])); },
    birch(seed) { return trunk(seed, 5, 176, (x, y, z) => (z < 7 ? [84, 76, 70] : speck((x + y) >> 2, z >> 1) > 0.84 ? [66, 62, 60] : speck(x, z) > 0.8 ? [212, 206, 196] : [234, 230, 222])); },
    /** A fir: tiers of dark needles down to the ground. */
    fir(seed) {
      const v = P.createVolume(47, 47, 84).fillCylinder(23, 23, 0, 12, 2.6, [98, 70, 50]);
      for (let z = 7; z < 83; z++) { const tier = (z - 7) % 13, r = (1 - (z - 7) / 78) * 21 * (1 - tier / 26) + 1; for (let y = -23; y <= 23; y++) for (let x = -23; x <= 23; x++) { const d = Math.hypot(x, y); if (d < r + speck(x + seed, y) * 1.6 && d > r - 6) { const s = speck(x * 3 + z, y * 5 + seed); v.set(23 + x, 23 + y, z, tier < 2 ? [44, 74, 56] : s > 0.72 ? [104, 138, 92] : s > 0.3 ? [72, 110, 76] : [56, 90, 66]); } } }
      return v;
    },
    /** Broad crowns for the distance: green, or gold. */
    beech(seed) { return crown(seed, [[132, 166, 84], [98, 140, 66], [74, 112, 56]]); },
    gold(seed) { return crown(seed, [[244, 200, 88], [224, 164, 58], [190, 124, 48]]); },
    /** A bush, with berries. */
    bush(seed) { return shrub(seed, [[124, 158, 84], [92, 130, 68], [70, 104, 58]], [206, 58, 52]); },
    goldbush(seed) { return shrub(seed, [[236, 188, 84], [208, 146, 60], [170, 108, 50]], [178, 50, 46]); },
    /** Ferns, arching out from the middle. */
    fern(seed) {
      const v = P.createVolume(40, 24, 24), tones = [[116, 154, 72], [92, 132, 62], [140, 170, 86]];
      for (let k = 0; k < 18; k++) {
        const a = speck(k, seed) * 6.283, long = 11 + speck(seed, k) * 7, q = tones[k % 3];
        for (let n = 0; n < 22; n++) { const p = n / 21, r = p * long, x = 19.5 + Math.cos(a) * r, y = 11.5 + Math.sin(a) * r * 0.55, z = Math.sin(p * 2.3) * (13 + speck(k, 5) * 8), w = Math.round(Math.sin(p * 3) * 2); for (let s = -w; s <= w; s++) v.set(Math.round(x - Math.sin(a) * s), Math.round(y + Math.cos(a) * s * 0.55), Math.max(0, Math.round(z - Math.abs(s) * 0.5)), s ? q : [70, 100, 52]); }
      }
      return v;
    },
    /** A sawn stump, its rings showing, with moss on one side. */
    stump(seed) {
      const v = P.createVolume(21, 21, 17);
      for (let z = 0; z < 16; z++) for (let y = 0; y < 21; y++) for (let x = 0; x < 21; x++) { const d = Math.hypot(x - 10, y - 10), r = 6.4 + Math.max(0, 4 - z) * 0.8 + speck(Math.round(Math.atan2(y - 10, x - 10) * 2), seed) * 1.2; if (d <= r) v.set(x, y, z, z === 15 ? (Math.round(d) % 2 ? [206, 168, 116] : [178, 138, 90]) : x < 7 && speck(y, z) > 0.4 ? [110, 134, 70] : speck(x + y, z >> 2) > 0.6 ? [84, 66, 50] : [112, 88, 66]); }
      return v;
    },
    /** A fallen trunk, mossy on top. */
    log(seed) {
      const v = P.createVolume(76, 18, 17);
      for (let x = 2; x < 74; x++) for (let y = 0; y < 18; y++) for (let z = 0; z < 17; z++) { const d = Math.hypot(y - 8.5, z - 6.5); if (d <= 6.6 + Math.sin(x / 9 + seed) * 0.5) v.set(x, y, z, x < 3 || x > 72 ? (Math.round(d) % 2 ? [206, 168, 116] : [178, 138, 90]) : z > 9 && speck(x, y + seed) > 0.25 ? [118, 142, 74] : speck(x >> 2, y + z) > 0.6 ? [84, 66, 50] : [108, 86, 64]); }
      return v.fillBox(54, 7, 12, 56, 9, 16, [96, 76, 58]);
    },
    /** Bluebells, or toadstools. */
    bluebells(seed) { const v = P.createVolume(40, 18, 10); for (let k = 0; k < 80; k++) { const x = 2 + Math.floor(speck(k, seed) * 36), y = 1 + Math.floor(speck(seed, k) * 16), h = 4 + Math.floor(speck(k, 2) * 4); v.fillBox(x, y, 0, x, y, h - 1, [104, 146, 78]).fillBox(x, y, h - 1, Math.min(39, x + (k & 1)), y, h, k % 3 ? [112, 116, 206] : [146, 138, 224]); } return v; },
    toadstools(seed) { const v = P.createVolume(24, 14, 9); for (let k = 0; k < 6; k++) { const x = 4 + Math.floor(speck(k, seed) * 16), y = 3 + Math.floor(speck(seed, k) * 8), h = 2 + Math.floor(speck(k, 3) * 4); v.fillBox(x, y, 0, x, y, h, [238, 230, 214]); egg(v, x, y, h + 1, 2.4, 2.4, 1.5, (a, b) => (speck(a, b + k) > 0.8 ? [250, 244, 232] : [206, 54, 42])); } return v; },
    // ---------- The jungle's ----------
    /** A rainforest giant: pale bark, and buttress roots like fins running out across the ground. */
    kapok(seed) {
      const r = 8, high = 176, wide = r * 2 + 25, m = wide >> 1, v = P.createVolume(wide, wide, high);
      const bark = (x, y, z) => (speck((x + y) >> 1, z >> 2) > 0.7 ? [150, 146, 128] : speck(x, z + seed) > 0.86 ? [120, 140, 90] : [190, 184, 166]);
      for (let z = 0; z < high; z++) for (let y = 0; y < wide; y++) for (let x = 0; x < wide; x++) {
        const d = Math.hypot(x - m, y - m), a = Math.atan2(y - m, x - m), R = r + Math.sin(a * 5 + seed) * 0.6 - z / high;
        if (d <= R && d > R - 3) { v.set(x, y, z, bark(x, y, z)); continue; }
        if (z < 18) for (let f = 0; f < 5; f++) {                        // five fins, highest at the trunk, running out to nothing
          const fa = f * 1.2566 + seed, along = (x - m) * Math.cos(fa) + (y - m) * Math.sin(fa), off = Math.abs(-(x - m) * Math.sin(fa) + (y - m) * Math.cos(fa));
          if (off < 1.2 && along > r - 2 && along < r + 11 && z < 18 * (1 - (along - r + 2) / 13)) v.set(x, y, z, bark(x, y, z));
        }
      }
      return v;
    },
    /** A palm: a slim ringed trunk, leaning a little, and a crown of drooping fronds. */
    palm(seed) {
      const v = P.createVolume(61, 61, 112), lean = (speck(seed, 2) - 0.5) * 0.25, top = 96;
      for (let z = 0; z < top; z++) egg(v, 30 + z * lean, 30, z, 2.2, 2.2, 1, z % 6 === 0 ? [120, 104, 80] : [150, 132, 100]);
      const cx = 30 + top * lean;
      for (let k = 0; k < 11; k++) {
        const a = k / 11 * 6.283 + speck(k, seed), long = 20 + speck(seed, k) * 8, q = k % 2 ? [70, 130, 60] : [96, 150, 70];
        for (let n = 0; n < 30; n++) { const p = n / 29, r = p * long, x = cx + Math.cos(a) * r, y = 30 + Math.sin(a) * r, z = top + 4 + Math.sin(p * 2) * 7 - p * p * 16, w = Math.round(Math.sin(p * 3) * 2.4);
          for (let s2 = -w; s2 <= w; s2++) v.set(Math.round(x - Math.sin(a) * s2), Math.round(y + Math.cos(a) * s2), Math.round(z - Math.abs(s2) * 0.6), q); }
      }
      return v;
    },
    /** Big broad leaves, as solid as an umbrella: a bird on the floor can slip right behind them. */
    bigleaf(seed) {
      const v = P.createVolume(44, 24, 34);
      for (let k = 0; k < 8; k++) {
        const a = (k / 8 - 0.5) * 2.6 + (speck(k, seed) - 0.5) * 0.4, tall = 18 + speck(seed, k) * 12, cx = 22 + Math.sin(a) * tall * 0.55, cz = tall, q = k % 2 ? [56, 120, 60] : [74, 146, 70];
        for (let z = 0; z < cz - 6; z++) v.set(Math.round(22 + Math.sin(a) * z * 0.5), 12, z, [90, 140, 70]);          // its stalk
        egg(v, cx, 12 + (k % 3 - 1) * 3, cz, 7, 2, 8, (x, y, z) => (Math.abs(x - cx) < 0.6 ? [140, 190, 110] : q));
      }
      return v;
    },
    /** A heliconia: tall paddle leaves and hanging red and yellow flowers, for small birds to sit in. */
    heliconia(seed) {
      const v = shrub(seed, [[96, 160, 80], [70, 136, 64], [54, 110, 56]], [226, 50, 40]);
      for (let k = 0; k < 5; k++) { const x = 8 + Math.floor(speck(k, seed + 7) * 30), z = 14 + Math.floor(speck(seed + 7, k) * 12);
        for (let n = 0; n < 6; n++) v.fillBox(x + (n % 2), 6, z - n * 2, x + (n % 2) + 1, 7, z - n * 2, n % 2 ? [250, 210, 50] : [226, 50, 40]); }
      return v;
    },
    /** Rainforest crowns for the distance. */
    canopy(seed) { return crown(seed, [[84, 150, 74], [56, 120, 60], [40, 92, 50]]); },
    /** The tree to perch in, in the rainforest: dark glossy leaves, and lianas hanging from it. */
    jungleperch(seed) {
      const v = leafy(seed, [[96, 156, 76], [62, 124, 60], [44, 96, 50]]);
      for (let k = 0; k < 7; k++) { const x = 8 + Math.floor(speck(k, seed + 3) * 58), long = 20 + Math.floor(speck(seed + 3, k) * 40);
        if (PERCHES.some(([dx]) => Math.abs(37 + dx - x) < 6)) continue;                     // (never in front of where a bird sits)
        for (let z = 0; z < long; z++) v.set(x + Math.round(Math.sin(z / 9 + k) * 1.2), 11 + (k % 3), 96 - z, z % 5 ? [90, 110, 60] : [70, 140, 60]); }
      return v;
    },
    // ---------- The grassland's ----------
    /** A clump of long meadow grass gone to seed, with a few flowers in it: what grassland birds slip away behind. */
    meadow(seed) { return meadowOf(seed, [[150, 170, 86], [176, 182, 104], [124, 150, 72]], [[230, 200, 80], [200, 80, 90], [240, 240, 230]]); },
    /** ...and the same, dry and golden, on the savanna. */
    goldmeadow(seed) { return meadowOf(seed, [[214, 186, 112], [196, 164, 92], [226, 204, 136]], [[240, 226, 180], [176, 120, 70], [214, 186, 112]]); },
    /** The clumps birds slip away behind: taller and narrower, so they hide a stork without hiding the field beyond. */
    tallmeadow(seed) { return meadowOf(seed, [[150, 170, 86], [176, 182, 104], [124, 150, 72]], [[230, 200, 80], [200, 80, 90], [240, 240, 230]], true); },
    tallgoldmeadow(seed) { return meadowOf(seed, [[214, 186, 112], [196, 164, 92], [226, 204, 136]], [[240, 226, 180], [176, 120, 70], [214, 186, 112]], true); },
    /** A tussock of dry grass, on the savanna. */
    goldgrass(seed) {
      const v = P.createVolume(30, 12, 16);
      for (let k = 0; k < 90; k++) {
        const x = 3 + Math.floor(speck(k, seed) * 24), y = 1 + Math.floor(speck(seed + 4, k) * 10), h = 5 + Math.floor(speck(k, seed + 8) * 10), lean = (speck(k, 3) - 0.5) / 2;
        for (let z = 0; z < h; z++) v.set(Math.round(x + lean * z), y, z, speck(k, seed + 1) > 0.5 ? [206, 178, 104] : [186, 156, 90]);
      }
      return v;
    },
    /** A termite mound of red earth, taller than a person. */
    mound(seed) {
      const v = P.createVolume(26, 22, 40), earth = (x, y, z) => (speck(x * 2 + z, y + seed) > 0.62 ? [150, 92, 60] : speck(x, z * 3) > 0.8 ? [186, 120, 80] : [170, 106, 70]);
      for (let z = 0; z < 38; z++) egg(v, 13 + Math.sin(z / 9 + seed) * 1.4, 11, z, 11 - z * 0.24 + (z < 4 ? 2 : 0), 9 - z * 0.18, 1, earth);
      return egg(v, 19, 11, 10, 4, 4, 9, earth);
    },
    /** An umbrella thorn: the same limbs to perch on as the others, under a flat-topped crown. */
    acacia(seed) {
      const v = COVER.snag(seed, 118), leaf = tones([[150, 158, 84], [116, 130, 66], [90, 104, 56]], seed), foot = 37, bark = (x, y, z) => (speck(x + y * 3, z) > 0.6 ? [96, 80, 66] : [76, 62, 52]);
      for (let z = 60; z < 96; z++) egg(v, foot + Math.sin(z / 15 + seed) * 2 * Math.min(1, z / 70), 12, z, 2.2, 2.2, 1, bark);
      for (const side of [-1, 1]) for (let k = 0; k <= 30; k++) egg(v, foot + side * k * 0.9, 12, 86 + k * 0.3, 1.3, 1.3, 1.3, bark);
      for (let k = 0; k < 10; k++) egg(v, foot - 30 + speck(k, seed) * 60, 12, 98 + speck(seed, k) * 5, 9, 9, 3.6, leaf);
      return egg(v, foot, 12, 100, 33, 11, 4.5, leaf);
    },
    /** The tree to perch in, in leaf: the same limbs as the wetland's, under a full crown. */
    perch(seed) { return leafy(seed, [[140, 168, 92], [106, 144, 74], [80, 116, 60]]); },
    goldperch(seed) { return leafy(seed, [[244, 200, 88], [224, 164, 58], [190, 124, 48]]); },
  };
  const coverVolume = (kind, seed) => COVER[kind](seed).build({ normals: true, name: kind });

  root.HideModels = { PERCHES, LEDGES, SHAPES, COVER, birdVolume, signPoses, coverVolume, speck };
  if (typeof module === 'object') module.exports = root.HideModels;
})(typeof window === 'object' ? window : globalThis, typeof Ply2d === 'object' ? Ply2d : require('./lib/ply2d.js'));
