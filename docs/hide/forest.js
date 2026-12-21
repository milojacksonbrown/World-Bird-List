// The Hide's second habitat: a forest, in three layouts that take turns: an oak glade in spring, a misty pinewood, and a birch
// wood in autumn with a stream. Measured as the wetland is (wetland.js): x left to right, z how far away, in blocks of about 2.5 cm.
// Its birds use the floor, bushes, stumps (and logs), the trunks of the great trees, and the limbs of the trees to perch in.
(function (root, M) {
  'use strict';
  const { speck } = M, mix = (a, b, k) => a.map((v, i) => Math.round(v + (b[i] - v) * k));
  const HIGH = { bush: 28, goldbush: 28, stump: 15.5, log: 12.5 }, THICK = { oak: 9, pine: 7, birch: 5 };                    // how high a bird sits on one, and how thick a trunk is, in the model's own blocks

  /** The forest floor: moss and litter in soft patches, sunlit where the trees open out, with a stream if there is one. */
  const floorOf = ({ moss, litter, sun, stream }) => (x, z) => {
    const s = speck(x, z), patch = Math.sin(x / 47 + Math.sin(z / 61) * 2) + Math.sin(z / 38 + x / 90), light = Math.sin(x / 83 + 1.3) * Math.sin(z / 104 + 0.6);
    if (stream) {
      const off = Math.abs(z - stream - 22 * Math.sin(x / 120) - 7 * Math.sin(x / 37));
      if (off < 20) return [s > 0.93 ? [204, 220, 220] : Math.sin(z / 4 + x / 19) > 0.4 ? [116, 154, 160] : [100, 138, 148], true];
      if (off < 27) return [s > 0.6 ? [150, 138, 118] : [124, 110, 90], false];
    }
    const base = patch > 0.5 ? moss : patch > -0.4 ? mix(moss, litter, 0.5) : litter;
    return [mix(base, light > 0.25 ? sun : base.map(v => v * 0.8), (light > 0.25 ? 0.4 : 0) + (s > 0.8 ? 0.22 : s < 0.2 ? 0.1 : 0)), false];
  };

  /** A layout. `plants` as in the wetland. `climbs`: the trunks birds climb, as [kind, its x and z, how big, which side they're on
   *  (-1 left, 1 right), how high]. `tops`: the bushes, stumps and logs they sit on, as [kind, x, z, how big, how far they move
   *  along]. `floor`: where they walk, as [x, z, how far, the bush or fern they can slip behind]. */
  function layout({ scene, ground, sky, haze, far, distance, plants, climbs, tops, floor }) {
    const PLANTS = [], SPOTS = [], put = (kind, x, z, size) => PLANTS.push({ kind, x, z, size });
    for (const from of [plants, distance]) for (const kind of Object.keys(from)) from[kind].forEach(([x, z, size]) => {
      const hides = kind === 'fern' && floor.some(f => f[3] && f[3][0] === x && f[3][1] === z);                                  // the ferns birds slip behind are bigger
      put(kind, x, z, size * (hides ? 1.45 : 1));
    });
    climbs.forEach(([kind, x, z, size, side, y], k) => {
      put(kind, x, z, size);
      SPOTS.push({ id: 'trunk-' + (k + 1), kind: 'trunk', x: x + side * THICK[kind] * size, z: z - 3, reach: 0, y, face: -side });
      if (k % 2) {                                         // a hole in the trunk on the side facing the hide, lower down: a bird that nests in one looks out, and goes back in
        const d = Math.hypot(x, z), out = (THICK[kind] * size + 1) / d, high = Math.round(y * 0.6), hx = x - x * out, hz = z - z * out;      // (towards the hide, not just nearer)
        PLANTS.push({ kind: 'hole', x: hx, z: hz, size, y: high });
        SPOTS.push({ id: 'hole-' + (k + 1), kind: 'hole', x: hx * (hz - 2) / hz, z: hz - 2, reach: 0, y: high + 3 * size, cover: hx * (hz - 2) / hz, hole: true });
      }
    });
    tops.forEach(([kind, x, z, size, reach], k) => {
      put(kind, x, z, size);
      SPOTS.push({ id: kind + '-' + (k + 1), kind: /bush/.test(kind) ? 'bush' : 'stump', x, z: z - 2, reach, y: HIGH[kind] * size });
    });
    floor.forEach(([x, z, reach, behind], k) => {
      const s = { id: 'floor-' + (k + 1), kind: 'floor', x, z, reach, y: 0 };
      if (behind) { s.behind = behind; s.coverZ = behind[1] + 20; s.cover = behind[0] * s.coverZ / behind[1]; s.low = true; }     // behind along your line of sight
      SPOTS.push(s);
    });
    PLANTS.filter(p => /perch|snag/.test(p.kind)).forEach((p, n) => M.PERCHES.forEach(([dx, h], k) => SPOTS.push({ id: 'tree-' + (n * 4 + k + 1), kind: 'tree', x: p.x + dx * p.size, z: p.z - 3, reach: 0, y: h * p.size })));
    return { name: 'Forest', id: 'forest', scene, ground: floorOf(ground), PLANTS, SPOTS, SKY: sky, HAZE: haze, FAR: far, STAMP: 'Strix_aluco', EDGE: 1.1 };
  }
  /** A wall of trees all the way round, far off: [kind, how far, how big, how many, how scattered]. */
  function ring(rows) {
    const all = {};
    rows.forEach(([kind, z, size, count, seed]) => { for (let k = 0; k < count; k++) (all[kind] = all[kind] || []).push([Math.round((k + 0.5 + (speck(k, seed) - 0.5) * 0.7) / count * 2.2 * z - 1.1 * z), Math.round(z + (speck(seed, k) - 0.5) * 60), size * (0.88 + speck(k, seed + 1) * 0.24)]); });
    return all;
  }

  // An oak glade in spring: bluebells, ferns, and sun coming down through the gap
  const glade = layout({
    scene: 'glade', sky: [[190, 214, 208], [212, 226, 200], [230, 232, 196]], haze: [206, 220, 184], far: [[150, 178, 140], [112, 146, 100]],
    ground: { moss: [122, 152, 80], litter: [146, 124, 86], sun: [206, 206, 118] },
    distance: ring([['beech', 900, 2.9, 15, 1], ['beech', 760, 2.4, 12, 5], ['oak', 700, 2.4, 9, 3]]),
    plants: {
      perch: [[82, 420, 1.7], [-330, 530, 2]],
      fern: [[-190, 210, 1.2], [-70, 175, 1], [120, 200, 1.1], [235, 330, 1.3], [-110, 330, 1.1], [-265, 400, 1.3], [330, 420, 1.4], [0, 470, 1.4], [205, 520, 1.6], [-235, 560, 1.6]],
      bluebells: [[-120, 150, 1], [40, 160, 1.1], [170, 170, 1], [-20, 250, 1.3], [45, 310, 1.4], [-120, 310, 1.3], [-130, 370, 1.4], [150, 440, 1.6], [280, 500, 1.7], [-60, 420, 1.5]],
      toadstools: [[-34, 196, 1], [196, 262, 1.1]],
    },
    climbs: [['oak', -262, 300, 1.7, 1, 56], ['oak', -150, 430, 2, -1, 74], ['oak', 12, 580, 2.3, 1, 84], ['oak', 172, 360, 1.7, -1, 60], ['oak', 372, 480, 2, -1, 78]],
    tops: [['bush', -150, 240, 1, 9], ['bush', 60, 250, 0.9, 9], ['bush', 268, 390, 1.3, 11], ['bush', -80, 500, 1.6, 12], ['bush', 240, 600, 1.8, 13],
      ['stump', -22, 215, 1, 0], ['stump', 205, 290, 1.1, 0], ['log', -30, 370, 1.4, 34], ['log', 300, 560, 1.7, 36]],
    floor: [[0, 170, 34, [-70, 175]], [80, 215, 26, [120, 200]], [-60, 285, 26, [-110, 330]], [120, 330, 26, [235, 330]], [-265, 350, 22, [-265, 400]], [40, 440, 34, [0, 470]], [260, 460, 34, [330, 420]], [150, 550, 36, [205, 520]], [-290, 580, 28, [-235, 560]]],
  });

  // A pinewood in morning mist: tall red trunks, dark firs, and a dead pine to perch in
  const pinewood = layout({
    scene: 'pinewood', sky: [[196, 206, 212], [214, 218, 218], [228, 226, 216]], haze: [212, 218, 214], far: [[164, 182, 176], [122, 148, 138]],
    ground: { moss: [112, 136, 84], litter: [158, 116, 80], sun: [206, 178, 128] },
    distance: ring([['fir', 900, 3, 20, 2], ['fir', 780, 2.6, 14, 7], ['pine', 700, 2.4, 12, 4]]),
    plants: {
      snag: [[-70, 400, 1.8], [330, 560, 2.2]],
      fir: [[-420, 470, 2.2], [225, 640, 2.6], [-200, 690, 2.6]],
      fern: [[-160, 190, 1.1], [90, 180, 1], [215, 250, 1.2], [-170, 330, 1.2], [40, 340, 1], [280, 420, 1.4], [-20, 520, 1.5], [180, 520, 1.6], [-300, 580, 1.7]],
      rock: [[-60, 230, 1], [150, 300, 1.2], [-300, 420, 1.4]], toadstools: [[24, 190, 1.1], [-110, 260, 1.2], [180, 340, 1.4]],
    },
    climbs: [['pine', -215, 260, 1.7, 1, 54], ['pine', 55, 470, 2.1, -1, 80], ['pine', 150, 370, 1.8, 1, 62], ['pine', 262, 330, 1.7, -1, 56], ['pine', -240, 540, 2.2, 1, 88]],
    tops: [['bush', -110, 215, 0.9, 8], ['bush', 160, 235, 1, 9], ['bush', -262, 370, 1.2, 10], ['bush', 0, 590, 1.8, 13], ['bush', 432, 480, 1.5, 11],
      ['stump', 30, 230, 1.1, 0], ['stump', -110, 360, 1.3, 0], ['log', 80, 290, 1.2, 30], ['log', -160, 480, 1.5, 34]],
    floor: [[10, 165, 34, [90, 180]], [-105, 180, 24, [-160, 190]], [130, 205, 24, [215, 250]], [-205, 300, 22, [-170, 330]], [-20, 335, 26, [40, 340]], [215, 420, 30, [280, 420]], [120, 520, 34, [180, 520]], [-90, 540, 34, [-20, 520]], [-350, 560, 30, [-300, 580]]],
  });

  // A birch wood in autumn: white trunks, gold leaves, and a stream running through
  const birchwood = layout({
    scene: 'birchwood', sky: [[176, 200, 214], [206, 214, 210], [236, 224, 192]], haze: [232, 218, 184], far: [[204, 182, 132], [186, 150, 92]],
    ground: { moss: [160, 150, 84], litter: [190, 140, 78], sun: [236, 200, 118], stream: 300 },
    distance: ring([['gold', 900, 2.9, 15, 3], ['gold', 770, 2.4, 11, 8], ['birch', 700, 2.4, 12, 6]]),
    plants: {
      goldperch: [[-60, 430, 1.75], [350, 520, 2]],
      fern: [[-140, 180, 1], [70, 170, 1], [190, 205, 1.1], [-230, 370, 1.3], [60, 380, 1.3], [260, 400, 1.4], [30, 540, 1.6], [-170, 560, 1.6]],
      rock: [[-90, 312, 1.1], [120, 290, 1.2], [-290, 330, 1.2]], toadstools: [[-20, 180, 1.1], [130, 222, 1.1], [-160, 390, 1.4]],
      birch: [[-120, 640, 2.3], [170, 620, 2.3], [-420, 560, 2.2]],
    },
    climbs: [['birch', -235, 262, 1.7, 1, 56], ['birch', 45, 400, 1.9, 1, 70], ['birch', 165, 390, 1.9, -1, 66], ['birch', -190, 470, 2.1, 1, 82], ['birch', 240, 270, 1.7, -1, 54]],
    tops: [['goldbush', -160, 230, 0.95, 9], ['goldbush', 100, 222, 0.9, 8], ['goldbush', 290, 450, 1.5, 12], ['goldbush', -310, 430, 1.4, 11], ['goldbush', 90, 590, 1.8, 13],
      ['stump', -40, 222, 1.1, 0], ['stump', 265, 350, 1.3, 0], ['log', -110, 350, 1.3, 30], ['log', 200, 510, 1.6, 34]],
    floor: [[10, 165, 34, [70, 170]], [-90, 190, 24, [-140, 180]], [150, 235, 22, [190, 205]], [-185, 365, 26, [-230, 370]], [10, 368, 26, [60, 380]], [215, 400, 28, [260, 400]], [-30, 520, 34, [30, 540]], [-240, 540, 34, [-170, 560]], [140, 480, 30]],
  });

  root.HideForest = {
    name: 'Forest', id: 'forest', SCENES: [glade, pinewood, birchwood],
    // Where a visitor from another habitat would settle, for each kind of spot it uses at home
    LIKE: { mud: ['floor'], bank: ['floor'], shallow: ['floor'], edge: ['floor'], stem: ['bush'], post: ['stump'], cliff: ['floor'] },
    HOME: 'a forest',
    ORDINARY: ['heron', 'greenheron', 'kingfisher'],                                                                           // and those that wouldn't surprise anyone here
  };
  if (typeof module === 'object') module.exports = root.HideForest;
})(typeof window === 'object' ? window : globalThis, typeof HideModels === 'object' ? HideModels : require('./models.js'));
