// The Hide's fourth habitat: a coast, in three layouts that take turns: a sandy cove under a cliff, a rocky shore with a sea stack,
// and a shingle spit at sundown. The sea runs out to the horizon, with a headland and its lighthouse off to one side. Measured as
// the wetland is (wetland.js): x left to right, z how far away, in blocks of about 2.5 cm. Its birds use the cliff's ledges, the
// open sea and the sky over it, the water inshore, the rocks, the tideline and the posts of the groynes.
(function (root, M) {
  'use strict';
  const { speck, LEDGES } = M, mix = (a, b, k) => a.map((v, i) => Math.round(v + (b[i] - v) * k));

  /** The shore: dunes in front, then sand (dry, then wet), the surf, and the sea, deeper and darker further out. `line` is how far
   *  off the sea's edge is; `rocks` are ovals of rock (middle, then how far they reach each way), fringed with wrack. */
  const shoreOf = ({ line, rocks, sand, sea }) => (x, z) => {
    const s = speck(x, z), wob = 5 * Math.sin(x / 31) + 4 * Math.sin(x / 13 + 2), edge = line + wob * 2 + 14 * Math.sin(x / 97);
    const rock = Math.max(-1, ...rocks.map(r => 1 - Math.hypot((x - r.x) / r.rx, (z - r.z) / r.rz) + 0.08 * Math.sin(x / 7 + z / 5)));
    if (rock > 0.18) return [s > 0.72 ? [70, 74, 66] : s > 0.3 ? [100, 100, 92] : [86, 92, 76], false];
    if (rock > 0) return [s > 0.5 ? [120, 88, 46] : [98, 76, 42], false];                                  // wrack round the rocks
    if (z < 150 + wob * 2) return [s > 0.6 ? [172, 180, 112] : mix(sand, [190, 190, 140], 0.4), false];     // the dunes, with marram
    if (z < edge - 40) return [s > 0.86 ? mix(sand, [120, 110, 96], 0.3) : sand, false];
    if (z < edge) return [s > 0.8 ? mix(sand, [110, 104, 96], 0.45) : mix(sand, [120, 116, 104], 0.3), false];       // wet sand
    if (z < edge + 9) return [s > 0.3 ? [236, 240, 234] : [204, 222, 220], true];                                  // the surf
    const wave = Math.sin(z / 7 + Math.sin(x / 29) * 1.6), deep = Math.min(1, (z - edge) / 420);
    return [wave > 0.92 ? [196, 218, 220] : mix(sea[0], sea[1], deep), true];
  };
  // The sky: two spots high up, and two low over the open sea, where the seabirds pass far out
  const SKIES = [['sky-back', 'air', -120, 690, 420, null, 95], ['sky-right', 'air', 320, 620, 270, null, 105], ['out-far', 'air', 60, 780, 400, null, 34], ['out-left', 'air', -260, 660, 200, null, 46]];

  /** A layout. `plants`: for each kind, [x, z, how big]. `cliffs`: [kind (cliff or stack), x, z, how big]; seabirds stand on its
   *  ledges, which face the hide. `spots`: [name, kind, its middle x and z, how far they wander, `behind` (the rock or marram they can
   *  slip away behind), how high they stand]. */
  function layout({ scene, shore, sky, haze, far, headland, plants, cliffs, spots }) {
    const PLANTS = [], SPOTS = [];
    for (const kind of Object.keys(plants)) plants[kind].forEach(([x, z, size]) => {
      const hides = kind === 'wrack' && spots.some(p => p[5] && p[5][0] === x && p[5][1] === z);                    // the rocks birds slip behind are boulders
      PLANTS.push({ kind, x, z, size: size * (hides ? 1.8 : 1) });
    });
    cliffs.forEach(([kind, x, z, size]) => {
      PLANTS.push({ kind, x, z, size, wet: false });                                          // (too tall to show in the water without spilling onto the sand)
      const half = kind === 'stack' ? 24 : 60;
      LEDGES.filter(([dx]) => Math.abs(dx) < half - 12).forEach(([dx, h], k) => {
        const lx = x + dx * size, lz = z - 9 * size, d = (lz - 3) / lz;                         // on the ledge, along your line of sight
        SPOTS.push({ id: kind + '-' + (SPOTS.filter(s => s.kind === 'cliff').length + 1), kind: 'cliff', x: lx * d, z: lz - 3, reach: 4 * size, y: (h - 1) * size, face: dx < 0 ? 1 : -1 });
      });
    });
    const [tx, tz, big] = plants.snag[0];
    M.PERCHES.forEach(([dx, h], k) => SPOTS.push({ id: 'tree-' + (k + 1), kind: 'tree', x: tx + dx * big, z: tz - 3, reach: 0, y: h * big }));
    spots.concat(SKIES).forEach(([id, kind, x, z, reach, behind, y]) => {
      const s = { id, kind, x, z, reach, y: y || 0 };
      if (behind) { s.behind = behind; s.coverZ = behind[1] + 20; s.cover = behind[0] * s.coverZ / behind[1]; s.hides = 1.05; }   // (a rock hides a gull; a cormorant, at 1.1, would show over it, so flies in and out)
      SPOTS.push(s);
    });
    return { name: 'Coast', id: 'coast', scene, ground: shoreOf(shore), PLANTS, SPOTS, SKY: sky, HAZE: haze, FAR: far, SEA: true, HEADLAND: headland, STAMP: 'Fratercula_arctica', EDGE: 1.1 };
  }

  // A sandy cove on a clear day: the cliff on the left, rocks on the right, a groyne running down into the sea
  const cove = layout({
    scene: 'cove', sky: [[150, 192, 222], [184, 212, 228], [214, 228, 232]], haze: [206, 222, 228], far: [[128, 140, 120], [74, 128, 150]], headland: [-1.5, -0.78, -0.86],
    shore: { line: 360, sand: [224, 210, 170], sea: [[96, 156, 164], [56, 104, 130]], rocks: [{ x: 250, z: 330, rx: 90, rz: 30 }, { x: 330, z: 420, rx: 60, rz: 24 }, { x: -150, z: 400, rx: 50, rz: 18 }] },
    plants: {
      snag: [[170, 330, 1.6]],
      marram: [[-170, 150, 0.96], [-110, 142, 0.88], [-20, 138, 0.72], [80, 146, 0.88], [190, 156, 0.96], [-240, 160, 1.04]],
      wrack: [[290, 336, 1.1], [366, 428, 1], [-180, 410, 0.9]],
      post: [[-20, 230, 1], [-10, 262, 1], [0, 294, 1], [10, 326, 1], [20, 358, 1]],
    },
    cliffs: [['cliff', -320, 540, 1.6]],
    spots: [
      ['sea-mid', 'water', 30, 470, 70], ['sea-right', 'water', 200, 520, 60], ['sea-left', 'water', -110, 470, 50], ['sea-back', 'water', 60, 600, 80], ['sea-wide', 'water', 340, 520, 40],
      ['rock-near', 'mud', 240, 322, 30, [290, 336]], ['rock-far', 'mud', 330, 416, 18, [366, 428]], ['rock-left', 'mud', -148, 398, 14, [-180, 410]], ['sand-mid', 'mud', -80, 280, 50], ['sand-right', 'mud', 120, 300, 40],
      ['tide-mid', 'shallow', -40, 352, 50], ['tide-right', 'shallow', 130, 358, 40], ['tide-left', 'shallow', -200, 356, 30], ['tide-far', 'shallow', 60, 368, 30],
      ['post-near', 'post', -20, 229, 0, null, 30], ['post-mid', 'post', 0, 293, 0, null, 30], ['post-far', 'post', 20, 357, 0, null, 30], ['post-two', 'post', -10, 261, 0, null, 30],
    ],
  });

  // A rocky shore under mist, with a sea stack standing off it, and the cliff on the right
  const stack = layout({
    scene: 'stack', sky: [[176, 188, 196], [196, 204, 208], [214, 218, 216]], haze: [208, 214, 214], far: [[132, 140, 134], [92, 124, 136]], headland: [1.5, 0.8, 0.9],
    shore: { line: 330, sand: [196, 186, 160], sea: [[90, 140, 148], [62, 102, 122]], rocks: [{ x: -200, z: 300, rx: 110, rz: 34 }, { x: 60, z: 280, rx: 70, rz: 22 }, { x: -40, z: 380, rx: 60, rz: 20 }, { x: 220, z: 360, rx: 80, rz: 26 }] },
    plants: {
      snag: [[-170, 330, 1.6]],
      marram: [[-120, 146, 0.88], [-30, 140, 0.8], [70, 146, 0.88], [160, 152, 0.96], [-220, 156, 0.96]],
      wrack: [[-262, 308, 1.1], [98, 290, 1], [-74, 390, 0.9], [265, 370, 1], [-160, 316, 0.9]],
      post: [[110, 236, 1], [130, 266, 1.05], [-80, 230, 1]],
    },
    cliffs: [['cliff', 360, 600, 1.6], ['stack', -60, 640, 1.4]],
    spots: [
      ['sea-mid', 'water', 60, 440, 60], ['sea-left', 'water', -200, 430, 50], ['sea-right', 'water', 140, 470, 40], ['sea-back', 'water', -150, 560, 70], ['sea-near', 'water', 100, 380, 40],
      ['rock-left', 'mud', -210, 296, 40, [-262, 308]], ['rock-mid', 'mud', 60, 278, 26, [98, 290]], ['rock-far', 'mud', -40, 378, 22, [-74, 390]], ['rock-right', 'mud', 225, 358, 30, [265, 370]], ['rock-near', 'mud', -130, 304, 20, [-160, 316]],
      ['tide-mid', 'shallow', 0, 324, 40], ['tide-right', 'shallow', 140, 330, 30], ['tide-left', 'shallow', -110, 334, 30], ['tide-far', 'shallow', -190, 338, 26],
      ['post-near', 'post', -80, 229, 0, null, 30], ['post-right', 'post', 110, 235, 0, null, 30], ['post-two', 'post', 130, 265, 0, null, 31],
    ],
  });

  // A shingle spit at sundown: a long low beach out to the right, the cliff across the bay on the left, a line of old posts
  const spit = layout({
    scene: 'spit', sky: [[132, 150, 190], [224, 176, 150], [246, 206, 150]], haze: [232, 204, 176], far: [[150, 130, 124], [104, 116, 140]], headland: [-1.5, -0.9, -1],
    shore: { line: 380, sand: [190, 172, 150], sea: [[150, 146, 160], [84, 98, 132]], rocks: [{ x: -90, z: 340, rx: 50, rz: 18 }, { x: 160, z: 450, rx: 70, rz: 24 }] },
    plants: {
      snag: [[-60, 340, 1.7]],
      marram: [[-180, 152, 0.96], [-90, 144, 0.8], [10, 140, 0.8], [110, 148, 0.88], [220, 160, 1.04]],
      wrack: [[-116, 348, 0.9], [199, 458, 1], [300, 300, 1.2]],
      post: [[60, 260, 1], [100, 280, 1], [140, 300, 1.05], [180, 320, 1.05], [-180, 300, 1.1]],
    },
    cliffs: [['cliff', -360, 640, 1.6]],
    spots: [
      ['sea-mid', 'water', -30, 470, 70], ['sea-right', 'water', 300, 560, 40], ['sea-left', 'water', -180, 480, 50], ['sea-back', 'water', 40, 600, 80], ['sea-near', 'water', 80, 420, 40],
      ['rock-left', 'mud', -88, 336, 16], ['rock-right', 'mud', 165, 446, 22, [199, 458]], ['shingle-mid', 'mud', 10, 300, 50], ['shingle-right', 'mud', 230, 300, 40], ['shingle-left', 'mud', -200, 260, 40],
      ['tide-mid', 'shallow', 20, 374, 50], ['tide-right', 'shallow', 200, 380, 30], ['tide-left', 'shallow', -150, 378, 40], ['tide-far', 'shallow', 100, 384, 30],
      ['post-one', 'post', 60, 259, 0, null, 30], ['post-two', 'post', 100, 279, 0, null, 30], ['post-three', 'post', 140, 299, 0, null, 31], ['post-four', 'post', 180, 319, 0, null, 31], ['post-left', 'post', -180, 299, 0, null, 33],
    ],
  });

  root.HideCoast = {
    name: 'Coast', id: 'coast', HOME: 'a coast', SCENES: [cove, stack, spit],
    // Where a visitor from another habitat would settle, for each kind of spot it uses at home
    LIKE: { floor: ['mud'], bank: ['mud'], edge: ['shallow'], stump: ['post'], bush: ['post'], stem: ['post'] },
    ROOM: 1.1,                                    // (the biggest visitor its rocks can hide: a capercaillie, at 1.2, would stand out)
    // ...and those that wouldn't surprise anyone here
    ORDINARY: ['heron', 'egret', 'mallard', 'avocet', 'lapwing', 'kingfisher', 'harrier', 'greatblue', 'stilt', 'blackbird', 'robin', 'wren', 'pheasant', 'goshawk'],
  };
  if (typeof module === 'object') module.exports = root.HideCoast;
})(typeof window === 'object' ? window : globalThis, typeof HideModels === 'object' ? HideModels : require('./models.js'));
