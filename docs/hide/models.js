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

  // ---------- The body shapes, each recoloured for its birds. `feed`: head down, looking for food ----------
  const SHAPES = {
    /** Low on the water, with a round head and a flat bill. Feeding, it tips up. */
    duck(c, feed) {
      const v = P.createVolume(13, 25, 17);
      if (feed) { egg(v, 6, 10, 4, 5, 6, 7, (x, y, z) => (z > 8 ? c.tail : tint(c.flank, x, y, z))); return v.fillBox(5, 7, 10, 7, 9, 14, c.tail); }
      egg(v, 6, 10, 3.5, 5.2, 9.5, 4.6, (x, y, z) => (y > 14 ? c.breast : y < 3 ? c.tail : z > 5.5 ? tint(c.back, x, y, z) : tint(c.flank, x, y, z)));
      v.fillBox(5, 0, 5, 7, 2, 7, c.tail).fillBox(5, 16, 6, 7, 18, 8, c.collar);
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
    wader(c, feed) {
      const L = c.leg, v = P.createVolume(11, 34, L + 20);
      v.fillBox(3, 9, 0, 3, 9, L, c.legs).fillBox(7, 10, 0, 7, 10, L, c.legs);
      egg(v, 5, 9, L + 3, 3.8, 8, 3.8, (x, y, z) => (z >= L + 2 && c.wing(x, y, z - L) ? c.dark : y > 13 && c.breast ? c.breast : tint(c.body, x, y, z - L)));
      const hy = feed ? 21 : 17.5, hz = feed ? L - 2 : L + 11;
      for (let k = 0; k <= 8; k++) egg(v, 5, 14 + (hy - 14) * k / 8, L + 4 + (hz - L - 4) * k / 8, 1.5, 1.6, 1.8, (x, y) => (y < 16 && !feed ? c.nape : c.front || c.breast || c.body));
      egg(v, 5, hy, hz, 1.7, 2.6, 2, (x, y, z) => (z > hz || y < hy - 1.5 ? c.nape : c.front || c.body));
      if (c.shield) v.fillBox(4, Math.round(hy + 2), Math.round(hz) + 1, 6, Math.round(hy + 2), Math.round(hz) + 2, c.shield);
      c.bill.forEach((z, k) => v.set(5, Math.round(hy + 2.5) + k, Math.round(hz) + z - (feed ? k >> 1 : 0), tint(c.billColour, k)));
      if (c.crest) for (let k = 0; k < 7; k++) v.set(5, Math.round(hy) - 2 - k, Math.round(hz) + 2 + (k >> 1), c.crest);
      return v.set(3, Math.round(hy + 1), Math.round(hz), EYE).set(7, Math.round(hy + 1), Math.round(hz), EYE);
    },
    /** Tall: long legs, a long neck and a dagger of a bill. Feeding, it draws its neck in and leans out. A stork, flamingo or
     *  crane has longer legs (`leg`), a bill that's bent (`bend`, its height at each step) or spoon-ended, or a crown. */
    heron(c, feed) {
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
      egg(v, 5, 8.5, 12, 3.6, 4, 3.4, (x, y, z) => (z < 10.5 && y > (c.collar ? 3 : 9) ? c.throat : c.head));
      if (c.crest) for (let k = 0; k < 5; k++) v.fillBox(4, 4 + k, 14, 6, 4 + k, 16 - (k & 1), c.crest);
      v.fillBox(1, 7, 11, 1, 10, 11, c.cheek || c.front).fillBox(9, 7, 11, 9, 10, 11, c.cheek || c.front);
      v.fillBox(5, 12, 11, 5, 18, 11, c.bill).fillBox(5, 12, 12, 5, 15, 12, c.bill);
      return v.set(1, 9, 12, EYE).set(9, 9, 12, EYE).set(2, 9, 12, EYE).set(8, 9, 12, EYE);
    },
    /** Small and round, on thin legs, its tail as long as `tail`: with a moustache, a crest or a long bill if it has one. */
    songbird(c, feed) {
      const T = c.tail, v = P.createVolume(11, T + 26, 22), y0 = T + 5, dip = feed ? 3 : 0;
      v.fillBox(4, y0, 0, 4, y0, 3, c.legs).fillBox(6, y0, 0, 6, y0, 3, c.legs);
      egg(v, 5, y0, 7, 3.6, 5.2, 3.9, (x, y, z) => (z > 7 && Math.abs(x - 5) > 1 && c.wing && y < y0 + 2 ? c.wing(x, y - y0, z) : z > 7.5 ? c.back : c.belly));
      for (let k = 0; k < T; k++) v.fillBox(4, y0 - 4 - k, 6 - (k >> 3), 6, y0 - 4 - k, 7 - (k >> 3), c.tailColour(k));
      egg(v, 5, y0 + 5, 12 - dip, 3, 3.2, 3, (x, y, z) => (z < 10.6 - dip && y > y0 + 4 ? c.throat : c.head));
      for (let k = 0; k < c.bill; k++) v.set(5, y0 + 8 + k, 12 - dip - Math.round(k * k * (c.curve || 0)), c.billColour);
      if (c.moustache) v.fillBox(2, y0 + 6, 8 - dip, 2, y0 + 7, 12 - dip, c.moustache).fillBox(8, y0 + 6, 8 - dip, 8, y0 + 7, 12 - dip, c.moustache);
      if (c.crest) for (let k = 0; k < 6; k++) v.fillBox(5, y0 + 5 - k, 14 - dip, 5, y0 + 5 - k, 19 - dip - (k >> 1), c.crest).set(5, y0 + 5 - k, 19 - dip - (k >> 1), c.plainCrest ? c.crest : EYE);
      if (c.mask) v.fillBox(2, y0 + 5, 12 - dip, 2, y0 + 7, 12 - dip, EYE).fillBox(8, y0 + 5, 12 - dip, 8, y0 + 7, 12 - dip, EYE);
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
      for (let k = 0; k < 6; k++) v.fillBox(5, 13 + k, 15, 7, 13 + k, 19 - (k * 2 >> 2), k < 2 ? c.billBase : k === 2 ? [240, 208, 90] : c.bill);
      return v.set(2, 11, 18, EYE).set(10, 11, 18, EYE).set(3, 12, 18, EYE).set(9, 12, 18, EYE);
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
  /** A bird's model: 'stand', 'feed', on a 'perch' in a tree, or flying with its wings 'up', 'level' or 'down'. */
  const birdVolume = (b, pose) => (pose === 'perch' ? SHAPES[b.perchShape || b.shape](b.perched || b.colours, false) : pose === 'stand' || pose === 'feed' ? SHAPES[b.shape](b.colours, pose === 'feed') : flying(b, { up: 1, level: 0.15, down: -0.7 }[pose])).build({ normals: true, name: b.id + pose });

  // ---------- Plants, and what else birds hide behind ----------
  const PERCHES = [[-27, 52], [-12, 69], [13, 76], [28, 60]];                                             // across from the trunk, and how high, in the tree's own blocks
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
    snag(seed) {
      const v = P.createVolume(75, 25, 82), bark = (x, y, z) => (speck(x + y * 3, z) > 0.6 ? [124, 104, 84] : speck(z, x) > 0.85 ? [146, 128, 106] : [102, 84, 68]), foot = 37;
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
    post() { return P.createVolume(5, 5, 30).fillBox(1, 1, 0, 3, 3, 29, [122, 96, 68]).fillBox(1, 1, 27, 3, 3, 29, [150, 124, 92]); },
    /** A dead branch lying in the water. */
    branch(seed) {
      const v = P.createVolume(60, 14, 26);
      for (let x = 2; x < 58; x++) egg(v, x, 7, 2 + x * 0.22 + Math.sin(x / 7 + seed) * 1.5, 1.2, 1.6 + (58 - x) / 30, 1.6 + (58 - x) / 30, [112, 92, 72]);
      for (let k = 0; k < 9; k++) v.set(38 + k, 7 - (k >> 1), 11 + k, [112, 92, 72]).set(39 + k, 7 - (k >> 1), 11 + k, [98, 80, 62]);
      return v;
    },
  };
  const coverVolume = (kind, seed) => COVER[kind](seed).build({ normals: true, name: kind });

  root.HideModels = { PERCHES, SHAPES, COVER, birdVolume, coverVolume, speck };
  if (typeof module === 'object') module.exports = root.HideModels;
})(typeof window === 'object' ? window : globalThis, typeof Ply2d === 'object' ? Ply2d : require('./lib/ply2d.js'));
