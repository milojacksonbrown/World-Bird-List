// The Hide's first habitat: a wetland, in three layouts that take turns by the day. Each says where the land and water are, what
// grows there, the spots birds use, and the colours of its sky. Another habitat would be another file like this one.
// Seen from the hide: x is left to right, z how far away, both in blocks (about 2.5 cm). Only what's within about x = 0.98 z
// can be looked round to, so every spot has to be (Tests/hide.test.js).
(function (root, M) {
  'use strict';
  const { speck } = M, mix = (a, b, k) => a.map((v, i) => Math.round(v + (b[i] - v) * k));

  /** The ground of a layout, from its islands (ovals of mud and grass: middle, then how far they reach each way), with a bank in
   *  front and a far shore. `water` tints the water. Gives ground(x, z): [its colour, whether it's water]. */
  const groundOf = (islands, water) => (x, z) => {
    const s = speck(x, z), wob = 5 * Math.sin(x / 31) + 4 * Math.sin(x / 13 + 2), wet = c => [water ? mix(c, water, 0.3) : c, true];
    const shore = Math.max(...islands.map(i => 1 - Math.hypot((x - i.x) / i.rx, (z - i.z) / i.rz) + 0.08 * Math.sin(x / 17 + i.x)), (z - 800 - wob * 3) / 60, (140 + wob * 2 - z) / 45);
    if (shore > 0.3) return [s > 0.82 ? [140, 162, 92] : s > 0.2 ? [156, 176, 104] : [170, 186, 116], false];
    if (shore > 0) return [s > 0.8 ? [150, 128, 94] : [172, 148, 110], false];
    if (shore > -0.12) return wet([134, 158, 150]);                                                     // shallows
    const wave = Math.sin(z / 5 + Math.sin(x / 23) * 1.4);
    return wet(wave > 0.93 ? [158, 194, 198] : wave > 0.2 ? [116, 162, 174] : [108, 154, 168]);
  };
  const FAR = {                                             // the far shore, much the same everywhere
    reeds: [[140, 806, 2], [215, 800, 2.1], [300, 808, 2], [-480, 806, 2.1], [-560, 800, 2], [700, 800, 2.1], [780, 806, 2], [860, 800, 2.1], [-800, 806, 2], [-880, 800, 2.1]],
    tree: [[-740, 880, 2.6], [-420, 900, 2.3], [-60, 910, 2.6], [240, 890, 2.2], [620, 900, 2.6], [1000, 880, 2.5], [-1010, 900, 2.6]],
  };
  const SKIES = [['sky-back', 'air', -120, 690, 420, null, 95], ['sky-right', 'air', 320, 620, 270, null, 105], ['sky-left', 'air', -280, 530, 230, null, 90]];

  /** A layout. `plants`: for each kind, [x, z, how big]; nearer ones hide whatever passes behind them. `spots`, where birds come:
   *  [name, kind, its middle x and z, how far they wander, `behind` (the clump of reeds they can slip away behind), how high they
   *  perch]. Two birds never share one. */
  function layout({ scene, islands, water, sky, haze, plants, spots }) {
    const PLANTS = [];
    for (const from of [plants, FAR]) for (const kind of Object.keys(from)) from[kind].forEach(([x, z, size]) => PLANTS.push({ kind, x, z, size }));
    const [tx, tz, big] = plants.snag[0], tree = M.PERCHES.map(([dx, h], k) => ['tree-' + (k + 1), 'tree', tx + dx * big, tz - 3, 0, null, h * big]);       // the ends of its limbs
    const pads = (plants.lilies || []).map(([x, z, size], k) => ['pads-' + (k + 1), 'pads', x, z - 4, Math.round(14 * size)]);                   // a patch of lilies, to walk across (a jacana's)
    const SPOTS = spots.concat(SKIES, tree, pads).map(([id, kind, x, z, reach, behind, y]) => {
      const s = { id, kind, x, z, reach, y: y || 0 };
      // Behind means along your line of sight from the hide, not straight back on the map: a little further off, in the same direction
      if (behind) { s.behind = behind; s.coverZ = behind[1] + 20; s.cover = behind[0] * s.coverZ / behind[1]; }
      return s;
    });
    return { name: 'Wetland', id: 'wetland', scene, ground: groundOf(islands, water), PLANTS, SPOTS, SKY: sky, HAZE: haze, EDGE: 1.1 };      // EDGE: how far round the place goes (radians)
  }

  // Reedbeds round pools, on a clear day
  const reedbed = layout({
    scene: 'reedbed', sky: [[164, 194, 208], [190, 210, 214], [216, 222, 212]], haze: [206, 218, 214],
    islands: [{ x: -330, z: 430, rx: 130, rz: 44 }, { x: 50, z: 330, rx: 120, rz: 26 }, { x: 420, z: 540, rx: 180, rz: 52 }, { x: -150, z: 670, rx: 200, rz: 46 }, { x: 265, z: 340, rx: 90, rz: 26 }, { x: -600, z: 600, rx: 130, rz: 50 }],
    plants: {
      snag: [[46, 348, 1.7]],
      reeds: [[-175, 158, 1.25], [-128, 150, 1.1], [-20, 142, 0.8], [84, 150, 1.05], [176, 160, 1.25], [212, 172, 1.1], [-400, 402, 1.5], [-352, 398, 1.35], [-245, 420, 1.4], [-420, 450, 1.5],
        [118, 316, 1.15], [150, 330, 1.25], [-52, 338, 1.1], [215, 334, 1.2], [315, 332, 1.3], [285, 512, 1.6], [330, 505, 1.5], [378, 500, 1.35], [560, 530, 1.6],
        [-330, 650, 1.9], [-270, 640, 1.8], [-205, 636, 1.9], [-90, 640, 1.8], [-30, 648, 1.9], [30, 655, 1.7], [-680, 570, 1.7], [-610, 560, 1.8], [-540, 566, 1.6]],
      grass: [[-90, 128, 1], [28, 124, 1.1], [126, 130, 1], [-210, 140, 1.2], [-300, 446, 1.3], [40, 338, 1.2], [440, 560, 1.4], [270, 356, 1.2], [-150, 690, 1.6]],
      tree: [[470, 568, 1.5], [-640, 620, 1.6]], rock: [[-290, 400, 1.1], [16, 316, 1], [345, 545, 1.2], [236, 232, 1]],
      post: [[-92, 236, 1], [-70, 240, 0.8], [196, 268, 1.05], [-335, 373, 1.2], [330, 400, 1.2]], branch: [[-190, 290, 1.1], [390, 440, 1.3]],
      lilies: [[-60, 400, 1.2], [200, 430, 1.3]],
    },
    spots: [
      ['open-left', 'water', -160, 500, 90, [-245, 420]], ['open-mid', 'water', 60, 440, 80, [150, 330]], ['near-left', 'water', -40, 250, 60, [-128, 150]], ['near-right', 'water', 140, 240, 60, [176, 160]],
      ['far-right', 'water', 130, 580, 90, [30, 655]], ['wide-right', 'water', 340, 430, 40, [315, 332]],
      ['bar-left', 'mud', 0, 322, 34, [-52, 338]], ['bar-right', 'mud', 85, 334, 32, [118, 316]], ['isle-left', 'mud', -285, 422, 18, [-245, 420]], ['isle-near', 'mud', 265, 346, 26, [315, 332]], ['isle-right', 'mud', 425, 516, 30, [378, 500]],
      ['bank-mid', 'bank', 50, 130, 22, [84, 150]], ['bank-left', 'bank', -74, 130, 22, [-128, 150]],
      ['shallow-left', 'shallow', -250, 382, 28, [-245, 420]], ['shallow-mid', 'shallow', 88, 300, 40, [150, 330]], ['shallow-right', 'shallow', 390, 486, 36, [378, 500]], ['shallow-back', 'shallow', 100, 636, 50, [30, 655]],
      ['edge-left', 'edge', -240, 407, 40, [-245, 420]], ['edge-right', 'edge', 385, 488, 40, [378, 500]], ['edge-back', 'edge', -240, 624, 66, [-270, 640]], ['edge-near', 'edge', 108, 304, 26, [118, 316]],
      ['post-left', 'post', -92, 235, 0, null, 30], ['post-right', 'post', 196, 267, 0, null, 31], ['post-far', 'post', -335, 372, 0, null, 36], ['post-wide', 'post', 330, 399, 0, null, 36],
      ['stem-left', 'stem', -128, 148, 12, null, 30], ['stem-mid', 'stem', 150, 328, 14, null, 36], ['stem-isle', 'stem', -352, 396, 16, null, 38], ['stem-right', 'stem', 145, 158, 6, null, 30], ['stem-near', 'stem', 215, 332, 14, null, 35],
    ],
  });

  // A broad lake at sunrise: more open water, low islands, reeds only in clumps
  const lake = layout({
    scene: 'lake', water: [214, 176, 160], sky: [[172, 184, 208], [222, 204, 198], [246, 222, 186]], haze: [230, 216, 200],
    islands: [{ x: 0, z: 470, rx: 170, rz: 42 }, { x: -270, z: 350, rx: 100, rz: 32 }, { x: 230, z: 302, rx: 100, rz: 28 }, { x: 235, z: 575, rx: 130, rz: 44 }, { x: -500, z: 690, rx: 150, rz: 44 }, { x: 65, z: 720, rx: 120, rz: 36 }],
    plants: {
      snag: [[64, 488, 2]],
      reeds: [[-150, 162, 1.2], [-60, 148, 1.25], [150, 154, 1.2], [-70, 462, 1.5], [-20, 455, 1.4], [95, 468, 1.5], [-330, 338, 1.4], [-285, 335, 1.35], [-205, 345, 1.25],
        [175, 292, 1.25], [285, 290, 1.3], [170, 556, 1.6], [300, 552, 1.5], [-560, 664, 1.8], [-440, 666, 1.7], [10, 704, 1.7], [130, 706, 1.8]],
      grass: [[-100, 126, 1], [20, 124, 1.1], [90, 132, 0.9], [-240, 372, 1.2], [225, 322, 1.1], [30, 492, 1.4], [250, 598, 1.5], [60, 738, 1.6]],
      tree: [[-50, 500, 1.5], [330, 606, 1.6]], rock: [[70, 446, 1.1], [-255, 326, 0.9], [300, 316, 1], [-20, 224, 0.9], [10, 232, 0.7]],
      post: [[-40, 226, 1], [-62, 246, 1], [-84, 266, 1], [150, 236, 1], [-300, 420, 1.2], [190, 420, 1.2]], lilies: [[60, 330, 1.2], [-120, 300, 1.1], [120, 380, 1.2]],
    },
    spots: [
      ['open-left', 'water', -410, 560, 36, [-205, 345]], ['open-right', 'water', 200, 420, 60, [95, 468]], ['near-left', 'water', 5, 246, 50, [-60, 148]], ['near-right', 'water', 80, 256, 55, [150, 154]],
      ['far-right', 'water', 275, 650, 50, [300, 552]], ['far-left', 'water', -335, 480, 40, [-285, 335]],
      ['isle-left', 'mud', -245, 352, 22, [-285, 335]], ['isle-right', 'mud', 228, 306, 24, [285, 290]], ['isle-mid', 'mud', 38, 474, 30, [95, 468]], ['isle-far', 'mud', 232, 572, 24, [170, 556]], ['isle-back', 'mud', 70, 716, 26, [130, 706]],
      ['bank-mid', 'bank', 50, 130, 30, [150, 154]], ['bank-left', 'bank', -105, 130, 18, [-60, 148]],
      ['shallow-left', 'shallow', -215, 312, 36, [-285, 335]], ['shallow-mid', 'shallow', 30, 424, 50, [-20, 455]], ['shallow-right', 'shallow', 205, 268, 22, [175, 292]], ['shallow-far', 'shallow', 235, 528, 40, [170, 556]],
      ['edge-left', 'edge', -205, 331, 34, [-205, 345]], ['edge-mid', 'edge', -45, 443, 48, [-70, 462]], ['edge-right', 'edge', 170, 540, 40, [170, 556]], ['edge-back', 'edge', -490, 640, 28, [-440, 666]],
      ['post-near', 'post', -40, 225, 0, null, 30], ['post-right', 'post', 150, 235, 0, null, 30], ['post-left', 'post', -300, 419, 0, null, 36], ['post-far', 'post', 190, 419, 0, null, 36],
      ['stem-near', 'stem', -60, 146, 12, null, 34], ['stem-right', 'stem', 142, 152, 6, null, 34], ['stem-isle', 'stem', 175, 290, 12, null, 35], ['stem-mid', 'stem', -20, 453, 14, null, 40], ['stem-left', 'stem', -205, 343, 12, null, 35],
    ],
  });

  // A slow channel between willow banks, with lilies, under soft cloud
  const channel = layout({
    scene: 'channel', water: [96, 128, 104], sky: [[178, 190, 192], [200, 208, 204], [220, 222, 210]], haze: [208, 214, 206],
    islands: [{ x: -300, z: 360, rx: 175, rz: 62 }, { x: 310, z: 420, rx: 175, rz: 66 }, { x: 20, z: 560, rx: 130, rz: 34 }, { x: -380, z: 620, rx: 220, rz: 60 }, { x: 400, z: 680, rx: 220, rz: 56 }],
    plants: {
      snag: [[200, 432, 1.9]],
      reeds: [[-140, 150, 1.25], [-50, 146, 1.2], [150, 158, 1.3], [-265, 312, 1.3], [-175, 336, 1.3], [-140, 356, 1.2], [170, 392, 1.35], [240, 368, 1.35], [345, 366, 1.4], [-50, 548, 1.6], [70, 546, 1.6],
        [-470, 590, 1.7], [-360, 592, 1.6], [-250, 600, 1.7], [280, 660, 1.8], [350, 642, 1.8], [560, 648, 1.8]],
      grass: [[-40, 126, 1], [80, 130, 1.1], [-110, 134, 1], [-225, 356, 1.3], [290, 400, 1.3], [10, 580, 1.4], [-320, 640, 1.5], [420, 700, 1.6]],
      tree: [[-330, 402, 1.4], [370, 470, 1.5], [20, 592, 1.3], [-470, 660, 1.8], [-200, 652, 1.6], [560, 720, 1.9], [240, 724, 1.7]],
      rock: [[-215, 306, 0.9], [285, 350, 0.9], [110, 220, 0.9]], post: [[60, 232, 1], [-30, 262, 1], [130, 300, 1.1], [-20, 420, 1.2]], branch: [[-90, 220, 0.9], [110, 480, 1.3]],
      lilies: [[0, 330, 1.3], [-70, 380, 1.3], [80, 400, 1.4], [30, 206, 1], [-110, 460, 1.5]],
    },
    spots: [
      ['near-left', 'water', -20, 300, 60, [-50, 146]], ['near-right', 'water', 60, 250, 55, [150, 158]], ['mid-right', 'water', 40, 450, 70, [170, 392]], ['mid-left', 'water', -80, 470, 60, [-140, 356]], ['back-right', 'water', 150, 600, 80, [70, 546]], ['back-left', 'water', -335, 490, 35, [-360, 592]],
      ['left-bank', 'mud', -220, 330, 22, [-175, 336]], ['right-bank', 'mud', 288, 376, 18, [240, 368]], ['isle', 'mud', 10, 560, 32, [70, 546]], ['far-left', 'mud', -415, 606, 20, [-360, 592]], ['far-right', 'mud', 502, 662, 22, [560, 648]],
      ['bank-mid', 'bank', 75, 130, 28, [150, 158]], ['bank-left', 'bank', -95, 130, 16, [-140, 150]],
      ['shallow-left', 'shallow', -215, 292, 30, [-265, 312]], ['shallow-right', 'shallow', 180, 348, 34, [170, 392]], ['shallow-isle', 'shallow', 10, 516, 46, [-50, 548]], ['shallow-far', 'shallow', -390, 556, 35, [-470, 590]],
      ['edge-left', 'edge', -195, 318, 34, [-175, 336]], ['edge-right', 'edge', 240, 354, 34, [240, 368]], ['edge-isle', 'edge', 60, 534, 50, [70, 546]], ['edge-far', 'edge', -370, 576, 36, [-360, 592]],
      ['post-near', 'post', 60, 231, 0, null, 30], ['post-left', 'post', -30, 261, 0, null, 30], ['post-right', 'post', 130, 299, 0, null, 33], ['post-far', 'post', -20, 419, 0, null, 36],
      ['stem-near', 'stem', -50, 144, 12, null, 33], ['stem-left', 'stem', -175, 334, 14, null, 36], ['stem-right', 'stem', 240, 366, 14, null, 38], ['stem-side', 'stem', 142, 156, 8, null, 35], ['stem-isle', 'stem', -50, 546, 14, null, 44],
    ],
  });

  root.HideWetland = {
    name: 'Wetland', id: 'wetland', HOME: 'a wetland', SCENES: [reedbed, lake, channel],
    // Where a visitor from another habitat would settle, for each kind of spot it uses at home
    LIKE: { floor: ['mud', 'bank'], bush: ['stem'], stump: ['post'], cliff: ['mud'] },
    // ...and those that wouldn't surprise anyone here
    ORDINARY: ['robin', 'wren', 'blackbird', 'bluetit', 'longtailed', 'goldcrest', 'pheasant', 'woodcock', 'bullfinch', 'redstart', 'eurasianjay', 'chickadee', 'tawnyowl', 'goshawk', 'blackheadedgull', 'herringgull', 'cormorant', 'oystercatcher', 'curlew', 'ringedplover'],
  };
  if (typeof module === 'object') module.exports = root.HideWetland;
})(typeof window === 'object' ? window : globalThis, typeof HideModels === 'object' ? HideModels : require('./models.js'));
