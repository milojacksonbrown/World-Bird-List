// The Hide's fifth habitat: grassland, in three layouts that take turns: a hay meadow in summer, a savanna at sundown, and a prairie
// on a misty morning. Measured as the wetland is (wetland.js): x left to right, z how far away, in blocks of about 2.5 cm. Its birds
// use the open ground, the fence posts, the tops of the long grass, a lone tree, and the sky. There's no water: ducks stay away.
(function (root, M) {
  'use strict';
  const { speck } = M, mix = (a, b, k) => a.map((v, i) => Math.round(v + (b[i] - v) * k));

  /** The ground: grass in patches of three colours (`grass`), mown short near the hide, with flowers dotted through it (`flowers`)
   *  and a worn track (`track`: where it crosses the near edge, and how far it leans each block away). */
  const fieldOf = ({ grass, flowers, track, earth }) => (x, z) => {
    const s = speck(x, z), patch = Math.sin(x / 53 + Math.sin(z / 41) * 2) + Math.sin(z / 37 + x / 89), wob = 4 * Math.sin(z / 17) + 3 * Math.sin(z / 7 + 1);
    if (track && Math.abs(x - track[0] - (z - 120) * track[1] - wob) < 10 + z * 0.012) return [s > 0.7 ? mix(earth, [255, 255, 255], 0.15) : earth, false];
    if (s > 0.985 && z > 160) return [flowers[Math.floor(speck(z, x) * flowers.length)], false];
    const c = patch > 0.7 ? grass[0] : patch > -0.5 ? grass[1] : grass[2];
    return [z < 150 ? mix(c, [255, 255, 255], 0.06) : s > 0.8 ? mix(c, [40, 50, 20], 0.12) : c, false];
  };
  // The sky: big, with three spots high up for the birds of prey, and one low over the far side of the field
  const SKIES = [['sky-back', 'air', -120, 690, 420, null, 95], ['sky-right', 'air', 320, 620, 270, null, 105], ['sky-left', 'air', -280, 530, 230, null, 90], ['sky-low', 'air', 60, 760, 380, null, 30]];

  /** A layout. `tree`: [kind, x, z, how big], the lone tree to perch in. `plants`: for each kind, [x, z, how big]. `spots`: [name,
   *  kind, its middle x and z, how far they wander, `behind` (the long grass they can slip away behind), how high they stand]. */
  function layout({ scene, field, sky, haze, far, tree, plants, spots }) {
    const PLANTS = [], SPOTS = [];
    for (const kind of Object.keys(plants)) plants[kind].forEach(([x, z, size]) => {
      const hides = /meadow/.test(kind) && spots.some(p => p[5] && p[5][0] === x && p[5][1] === z);                // the long grass birds slip behind stands tall enough to hide a stork
      PLANTS.push({ kind: hides ? 'tall' + kind : kind, x, z, size });
    });
    const [kind, tx, tz, big] = tree;
    PLANTS.push({ kind, x: tx, z: tz, size: big });
    M.PERCHES.forEach(([dx, h], k) => SPOTS.push({ id: 'tree-' + (k + 1), kind: 'tree', x: tx + dx * big, z: tz - 3, reach: 0, y: h * big }));
    spots.concat(SKIES).forEach(([id, kind, x, z, reach, behind, y]) => {
      const s = { id, kind, x, z, reach, y: y || 0 };
      if (behind) { s.behind = behind; s.coverZ = behind[1] + 20; s.cover = behind[0] * s.coverZ / behind[1]; }
      SPOTS.push(s);
    });
    return { name: 'Grassland', id: 'grassland', scene, ground: fieldOf(field), PLANTS, SPOTS, SKY: sky, HAZE: haze, FAR: far, STAMP: 'Ciconia_ciconia', EDGE: 1.1 };
  }
  /** The spots on the posts and on the long grass, from the plants they stand on. */
  const posts = (list, names) => list.map(([x, z, size], k) => [names[k], 'post', x, z - 1, 0, null, Math.round(30 * size)]);
  const stems = (list, names) => list.map(([x, z, size], k) => [names[k], 'stem', x, z - 1, 10, null, Math.round(28 * size)]);

  // A hay meadow in June, on a clear day: an oak alone in the field, a fence running away to the left, a hedge along the back
  const meadowPosts = [[-205, 240, 1], [-180, 270, 1], [-155, 300, 1], [-130, 330, 1.05], [-105, 360, 1.05]];
  const meadowStems = [[-128, 150, 1.1], [60, 150, 1], [-30, 144, 0.9]];
  const meadow = layout({
    scene: 'meadow', sky: [[146, 190, 226], [182, 210, 230], [214, 226, 226]], haze: [208, 220, 222], far: [[150, 172, 120], [112, 146, 92]],
    field: { grass: [[150, 176, 92], [132, 164, 80], [166, 180, 100]], flowers: [[240, 230, 90], [232, 72, 70], [246, 246, 236], [170, 120, 200]], track: [70, 0.25], earth: [170, 148, 108] },
    tree: ['perch', 220, 440, 1.6],
    plants: {
      meadow: [[-180, 160, 1.1], [-128, 150, 1.1], [-30, 144, 0.9], [60, 150, 1], [150, 156, 1.1], [230, 166, 1.2], [60, 312, 1.2], [-190, 345, 1.2], [200, 352, 1.2], [-80, 492, 1.4], [240, 592, 1.5], [340, 472, 1.4]],
      grass: [[-60, 128, 1], [100, 130, 1.1], [-230, 200, 1.2], [20, 260, 1.1], [260, 300, 1.2], [-300, 420, 1.3], [40, 420, 1.3]],
      post: meadowPosts,
      bush: [[-420, 760, 1.8], [-330, 770, 1.9], [-240, 764, 1.8], [-150, 772, 2], [-60, 766, 1.8], [30, 774, 1.9], [120, 768, 1.8], [400, 770, 1.9], [490, 762, 1.8], [-510, 770, 1.9]],
      tree: [[-620, 900, 2.6], [-200, 920, 2.4], [260, 910, 2.6], [700, 900, 2.5], [-1000, 900, 2.6]],
    },
    spots: [
      ['field-mid', 'floor', 20, 300, 50, [60, 312]], ['field-left', 'floor', -150, 330, 40, [-190, 345]], ['field-right', 'floor', 160, 340, 40, [200, 352]],
      ['field-far', 'floor', -40, 480, 60, [-80, 492]], ['field-back', 'floor', 220, 580, 60, [240, 592]], ['field-wide', 'floor', 300, 460, 40, [340, 472]],
      ...posts(meadowPosts, ['post-one', 'post-two', 'post-three', 'post-four', 'post-five']),
      ...stems(meadowStems, ['grass-left', 'grass-right', 'grass-mid']),
    ],
  });

  // A savanna at sundown: dry golden grass, a flat-topped acacia, termite mounds, and a few old posts of a boundary
  const savannaPosts = [[120, 236, 1], [150, 262, 1.05], [-210, 280, 1.1], [300, 330, 1.1]];
  const savannaStems = [[-40, 142, 0.9], [120, 150, 1], [40, 146, 0.9]];
  const savanna = layout({
    scene: 'savanna', sky: [[120, 140, 190], [222, 170, 140], [248, 204, 140]], haze: [236, 200, 160], far: [[176, 150, 120], [150, 130, 100]],
    field: { grass: [[214, 186, 112], [200, 168, 96], [190, 160, 104]], flowers: [[236, 226, 190], [170, 110, 70]], track: [-60, -0.2], earth: [176, 120, 84] },
    tree: ['acacia', -200, 470, 1.6],
    plants: {
      goldmeadow: [[-200, 158, 1.1], [-140, 152, 1.1], [-40, 142, 0.9], [40, 146, 0.9], [120, 150, 1], [210, 162, 1.2], [20, 252, 1.15], [-30, 330, 1.2], [180, 360, 1.3], [-290, 380, 1.3], [-170, 532, 1.4], [430, 620, 1.5], [240, 672, 1.5]],
      goldgrass: [[-80, 126, 1], [80, 128, 1], [250, 230, 1.2], [-150, 260, 1.1], [0, 420, 1.3], [380, 420, 1.3]],
      mound: [[330, 400, 1.3], [-60, 560, 1.5]],
      post: savannaPosts,
      acacia: [[-700, 900, 1.5], [180, 920, 1.3], [620, 890, 1.6]],
    },
    spots: [
      ['field-near', 'floor', -10, 240, 40, [20, 252]], ['field-mid', 'floor', -70, 320, 40, [-30, 330]], ['field-right', 'floor', 140, 350, 40, [180, 360]], ['field-left', 'floor', -250, 370, 30, [-290, 380]],
      ['field-far', 'floor', -130, 520, 60, [-170, 532]], ['field-wide', 'floor', 390, 610, 40, [430, 620]], ['field-back', 'floor', 200, 660, 60, [240, 672]],
      ...posts(savannaPosts, ['post-one', 'post-two', 'post-left', 'post-wide']),
      ...stems(savannaStems, ['grass-left', 'grass-right', 'grass-mid']),
    ],
  });

  // A prairie on a misty morning: grass to the horizon, an old dead tree, and a long fence running across
  const prairiePosts = [[-140, 300, 1], [-90, 302, 1], [-40, 304, 1], [10, 306, 1], [60, 308, 1], [110, 310, 1]];
  const prairieStems = [[-60, 144, 0.9], [60, 148, 0.9], [-100, 200, 1.1]];
  const prairie = layout({
    scene: 'prairie', sky: [[176, 186, 190], [198, 204, 204], [220, 222, 216]], haze: [214, 218, 214], far: [[160, 170, 150], [140, 154, 128]],
    field: { grass: [[160, 168, 104], [146, 158, 94], [176, 172, 116]], flowers: [[214, 170, 210], [246, 236, 160]], track: null, earth: [150, 130, 100] },
    tree: ['snag', 240, 470, 1.7],
    plants: {
      meadow: [[-220, 162, 1.1], [-160, 154, 1.1], [-100, 200, 1.1], [-60, 144, 0.9], [60, 148, 0.9], [170, 160, 1.1], [250, 172, 1.2], [-200, 250, 1.1], [170, 262, 1.1], [-260, 420, 1.3], [-20, 400, 1.3], [180, 410, 1.3], [-120, 560, 1.5], [100, 600, 1.5]],
      goldmeadow: [[300, 360, 1.2], [-340, 560, 1.4]],
      grass: [[-100, 126, 1], [110, 130, 1], [0, 220, 1.1], [-300, 320, 1.2], [320, 280, 1.2]],
      post: prairiePosts,
      tree: [[-700, 900, 2.4], [400, 920, 2.2], [900, 900, 2.5]],
    },
    spots: [
      ['field-near', 'floor', -160, 240, 30, [-200, 250]], ['field-right', 'floor', 130, 250, 30, [170, 262]], ['field-mid', 'floor', -60, 390, 50, [-20, 400]], ['field-wide', 'floor', 140, 400, 40, [180, 410]],
      ['field-left', 'floor', -220, 410, 30, [-260, 420]], ['field-far', 'floor', -160, 550, 60, [-120, 560]], ['field-back', 'floor', 60, 590, 60, [100, 600]],
      ...posts(prairiePosts, ['post-one', 'post-two', 'post-three', 'post-four', 'post-five', 'post-six']),
      ...stems(prairieStems, ['grass-left', 'grass-right', 'grass-far']),
    ],
  });

  root.HideGrassland = {
    name: 'Grassland', id: 'grassland', HOME: 'open grassland', SCENES: [meadow, savanna, prairie],
    // Where a visitor from another habitat would settle, for each kind of spot it uses at home (nothing of the water's)
    LIKE: { mud: ['floor'], bank: ['floor'], shallow: ['floor'], edge: ['stem'], bush: ['stem'], stump: ['post'], cliff: ['floor'], trunk: ['tree'] },
    // ...and those that wouldn't surprise anyone here
    ORDINARY: ['lapwing', 'heron', 'egret', 'blackbird', 'robin', 'hoopoe', 'crownedcrane', 'curlew', 'whimbrel', 'goshawk'],
  };
  if (typeof module === 'object') module.exports = root.HideGrassland;
})(typeof window === 'object' ? window : globalThis, typeof HideModels === 'object' ? HideModels : require('./models.js'));
