// The Hide's third habitat: a jungle, in three layouts that take turns: a river through the rainforest, a clearing where a giant
// has fallen, and a ridge in the cloud. Measured as the wetland is (wetland.js): x left to right, z how far away, in blocks of about 2.5 cm.
// Its birds use the floor, bushes (heliconias), stumps (and logs), the trunks of the giants, and the limbs of the trees to perch in.
(function (root, M) {
  'use strict';
  const { speck } = M, mix = (a, b, k) => a.map((v, i) => Math.round(v + (b[i] - v) * k));
  const HIGH = { heliconia: 28, stump: 15.5, log: 12.5 }, THICK = { kapok: 8 };                    // how high a bird sits on one, and how thick a trunk is, in the model's own blocks

  /** The rainforest floor: leaf litter and moss in soft patches, sunlit where the trees open out, with a stream if there is one. */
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
      const hides = kind === 'bigleaf' && floor.some(f => f[3] && f[3][0] === x && f[3][1] === z);                                  // (the leaves a bird slips behind)
      put(kind, x, z, size);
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
      SPOTS.push({ id: kind + '-' + (k + 1), kind: kind === 'heliconia' ? 'bush' : 'stump', x, z: z - 2, reach, y: HIGH[kind] * size });
    });
    floor.forEach(([x, z, reach, behind], k) => {
      const s = { id: 'floor-' + (k + 1), kind: 'floor', x, z, reach, y: 0 };
      if (behind) { s.behind = behind; s.coverZ = behind[1] + 20; s.cover = behind[0] * s.coverZ / behind[1]; s.low = true; }     // behind along your line of sight
      SPOTS.push(s);
    });
    PLANTS.filter(p => /perch|snag/.test(p.kind)).forEach((p, n) => M.PERCHES.forEach(([dx, h], k) => SPOTS.push({ id: 'tree-' + (n * 4 + k + 1), kind: 'tree', x: p.x + dx * p.size, z: p.z - 3, reach: 0, y: h * p.size })));
    return { name: 'Jungle', id: 'jungle', scene, ground: floorOf(ground), PLANTS, SPOTS, SKY: sky, HAZE: haze, FAR: far, STAMP: 'Ramphastos_sulfuratus', EDGE: 1.1 };
  }
  /** A wall of trees all the way round, far off: [kind, how far, how big, how many, how scattered]. */
  function ring(rows) {
    const all = {};
    rows.forEach(([kind, z, size, count, seed]) => { for (let k = 0; k < count; k++) (all[kind] = all[kind] || []).push([Math.round((k + 0.5 + (speck(k, seed) - 0.5) * 0.7) / count * 2.2 * z - 1.1 * z), Math.round(z + (speck(seed, k) - 0.5) * 60), size * (0.88 + speck(k, seed + 1) * 0.24)]); });
    return all;
  }

  // A river through the rainforest: kapok giants with buttress roots, palms, and a slow river
  const riverbank = layout({
    scene: 'riverbank', sky: [[200, 214, 200], [214, 222, 196], [226, 226, 190]], haze: [196, 212, 180], far: [[110, 150, 100], [70, 116, 70]],
    ground: { moss: [96, 136, 64], litter: [136, 104, 70], sun: [180, 190, 100], stream: 330 },
    distance: ring([['canopy', 900, 3.1, 16, 2], ['canopy', 760, 2.6, 12, 6], ['palm', 700, 2.2, 10, 4]]),
    plants: {
      jungleperch: [[-40, 430, 1.8], [-340, 560, 2]],
      palm: [[-420, 470, 2], [300, 620, 2.4], [-120, 650, 2.3], [430, 520, 2]],
      bigleaf: [[-150, 180, 1], [-50, 175, 1], [215, 245, 1.1], [-245, 300, 1.2], [-40, 290, 1], [270, 430, 1.3], [-50, 520, 1.4], [170, 540, 1.5], [-210, 560, 1.5]],
      rock: [[-80, 345, 1.2], [140, 320, 1.1]],
    },
    climbs: [['kapok', -230, 270, 1.7, 1, 56], ['kapok', 150, 380, 1.9, -1, 66], ['kapok', -190, 450, 2.1, 1, 80], ['kapok', 360, 470, 2, -1, 74], ['kapok', 20, 600, 2.3, 1, 86]],
    tops: [['heliconia', -110, 225, 0.95, 9], ['heliconia', 175, 222, 0.95, 9], ['heliconia', -300, 400, 1.3, 11], ['heliconia', 250, 500, 1.6, 12], ['heliconia', -60, 590, 1.8, 13],
      ['stump', -20, 215, 1.1, 0], ['stump', 230, 330, 1.2, 0], ['log', -170, 360, 1.3, 30], ['log', -10, 410, 1.6, 34]],
    floor: [[0, 165, 34, [-50, 175]], [-95, 185, 24, [-150, 180]], [150, 250, 26, [215, 245]], [-180, 300, 26, [-245, 300]], [30, 285, 24, [-40, 290]], [210, 430, 30, [270, 430]], [-120, 520, 34, [-50, 520]], [110, 540, 34, [170, 540]], [-280, 560, 28, [-210, 560]]],
  });

  // A clearing where a giant has fallen: sun on the floor, logs, heliconias in flower, and the wall of forest all round
  const clearing = layout({
    scene: 'clearing', sky: [[178, 206, 222], [206, 222, 214], [232, 230, 196]], haze: [214, 224, 196], far: [[120, 160, 104], [80, 124, 74]],
    ground: { moss: [120, 150, 70], litter: [150, 114, 72], sun: [220, 210, 120] },
    distance: ring([['canopy', 900, 3, 16, 5], ['canopy', 740, 2.5, 12, 9], ['kapok', 700, 2.4, 9, 3]]),
    plants: {
      jungleperch: [[-60, 420, 1.75], [340, 540, 2]],
      palm: [[-400, 520, 2.2], [200, 640, 2.4], [-240, 660, 2.4]],
      bigleaf: [[-140, 180, 1], [70, 170, 1], [190, 210, 1.1], [-240, 330, 1.2], [40, 330, 1.1], [260, 400, 1.3], [20, 540, 1.5], [-180, 560, 1.5]],
      rock: [[-90, 300, 1.1]],
    },
    climbs: [['kapok', -235, 262, 1.7, 1, 56], ['kapok', 165, 380, 1.9, -1, 66], ['kapok', -120, 470, 2.1, 1, 82], ['kapok', 250, 280, 1.7, -1, 54], ['kapok', 90, 620, 2.3, -1, 86]],
    tops: [['heliconia', -160, 230, 0.95, 9], ['heliconia', 110, 222, 0.9, 8], ['heliconia', 300, 470, 1.5, 12], ['heliconia', -320, 430, 1.4, 11], ['heliconia', 0, 600, 1.8, 13],
      ['stump', -40, 222, 1.1, 0], ['stump', 230, 350, 1.3, 0], ['log', -100, 350, 1.4, 34], ['log', 150, 480, 1.7, 36]],
    floor: [[10, 165, 34, [70, 170]], [-90, 190, 24, [-140, 180]], [140, 215, 22, [190, 210]], [-190, 330, 26, [-240, 330]], [-20, 330, 26, [40, 330]], [210, 400, 28, [260, 400]], [-40, 540, 34, [20, 540]], [-250, 560, 30, [-180, 560]], [140, 470, 30]],
  });

  // A ridge in the cloud: everything dimmer and greener, palms and giants fading into the mist
  const misty = layout({
    scene: 'misty', sky: [[200, 210, 206], [214, 220, 214], [224, 226, 218]], haze: [210, 218, 212], far: [[150, 172, 156], [116, 146, 124]],
    ground: { moss: [92, 128, 70], litter: [124, 100, 72], sun: [160, 170, 110] },
    distance: ring([['canopy', 900, 3, 18, 7], ['palm', 780, 2.6, 14, 1], ['kapok', 700, 2.4, 10, 8]]),
    plants: {
      jungleperch: [[-70, 400, 1.8], [330, 560, 2.2]],
      palm: [[-420, 470, 2.2], [225, 640, 2.6], [-200, 690, 2.6], [120, 300, 1.5]],
      bigleaf: [[-40, 180, 1], [-160, 190, 1.1], [215, 250, 1.2], [-250, 310, 1.2], [40, 340, 1], [280, 420, 1.4], [-20, 520, 1.5], [180, 520, 1.6], [-140, 640, 1.7]],
      rock: [[-60, 230, 1], [-300, 420, 1.4]],
    },
    climbs: [['kapok', -215, 260, 1.7, 1, 54], ['kapok', 55, 470, 2.1, -1, 80], ['kapok', -300, 470, 1.8, 1, 62], ['kapok', 262, 330, 1.7, -1, 56], ['kapok', -240, 540, 2.2, 1, 88]],
    tops: [['heliconia', -110, 215, 0.9, 8], ['heliconia', 160, 235, 1, 9], ['heliconia', -262, 370, 1.2, 10], ['heliconia', 0, 590, 1.8, 13], ['heliconia', 432, 480, 1.5, 11],
      ['stump', 30, 230, 1.1, 0], ['stump', -110, 360, 1.3, 0], ['log', 80, 290, 1.2, 30], ['log', -200, 400, 1.4, 30]],
    floor: [[10, 165, 34, [-40, 180]], [-105, 180, 24, [-160, 190]], [130, 205, 24, [215, 250]], [-205, 300, 22, [-250, 310]], [-20, 335, 26, [40, 340]], [215, 420, 30, [280, 420]], [120, 520, 34, [180, 520]], [-90, 540, 34, [-20, 520]], [-200, 620, 30, [-140, 640]]],
  });

  root.HideJungle = {
    name: 'Jungle', id: 'jungle', SCENES: [riverbank, clearing, misty],
    // Where a visitor from another habitat would settle, for each kind of spot it uses at home
    LIKE: { mud: ['floor'], bank: ['floor'], shallow: ['floor'], edge: ['floor'], stem: ['bush'], post: ['stump'], cliff: ['floor'] },
    HOME: 'a jungle',
    ORDINARY: ['greenheron', 'kingfisher'],                                                                           // and those that wouldn't surprise anyone here
  };
  if (typeof module === 'object') module.exports = root.HideJungle;
})(typeof window === 'object' ? window : globalThis, typeof HideModels === 'object' ? HideModels : require('./models.js'));
