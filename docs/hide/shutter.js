// The inside of the hide, before you look out: a dim plank room in the scene's own pixels, with a shutter over the slot and a
// shelf below it. Three layers, one behind another: the shutter (outside), the wall with its slot, and the nearer things (side
// walls, roof, floor, shelf). The nearer ones shift more as the mouse moves, and grow faster as you lean in, which gives it depth.
(function () {
  'use strict';
  const { speck, cloud, paint, mix, times, sheet } = HidePixels, P = Ply2d;
  const WOOD = [148, 106, 68], GAP = [44, 28, 18], LIGHT = [255, 236, 190];
  /** Bare boards: `along` runs with the grain, `across` counts pixels over it, each board `wide`. */
  function boards(along, across, wide, seed) {
    const n = Math.floor(across / wide), s = across - n * wide, end = Math.floor(along + speck(n, seed) * 200);
    if (s < 1 || ((end % 118) + 118) % 118 < 1) return GAP;
    let q = times(WOOD, 0.8 + speck(n * 3, seed) * 0.26);
    const grain = cloud(along / 5 + n * 9, across * 1.7, 3, seed + n % 7);
    q = times(q, grain > 0.68 ? 0.84 : grain < 0.26 ? 1.08 : 1);
    if (s < 2) q = times(q, 1.14);                         // light catches each board's top edge
    const knot = Math.hypot((((along + speck(n, 9) * 160) % 97 + 97) % 97 - 40) / 2.2, s - wide / 2);
    if (knot < 1.7) q = times(q, 0.66);
    return q;
  }
  const egg = (v, cx, cy, cz, rx, ry, rz, q) => { for (let z = 0; z < 2 * cz; z++) for (let y = 0; y < 2 * cy; y++) for (let x = 0; x < 2 * cx; x++) if (((x - cx) / rx) ** 2 + ((y - cy) / ry) ** 2 + ((z - cz) / rz) ** 2 <= 1) v.set(x, y, z, q); };
  const model = (w, d, h, fill) => (name, gone) => () => { const v = P.createVolume(w, d, h); fill(v, gone); return v.build({ normals: true, name }); };
  // What's on the shelf, built of blocks like everything outside
  const THINGS = [
    ['book', -0.75, 0.5, model(26, 20, 6, v => v.fillBox(1, 1, 0, 24, 18, 0, [104, 64, 38]).fillBox(2, 2, 1, 23, 17, 3, [232, 214, 172]).fillBox(1, 1, 1, 2, 18, 3, [96, 58, 34]).fillBox(1, 1, 4, 24, 18, 4, [126, 80, 48]).fillBox(8, 7, 4, 18, 12, 4, [232, 214, 172]))],
    ['glasses', -0.25, -0.3, model(26, 26, 11, v => {
      for (const cx of [7, 18]) for (let y = 1; y < 25; y++) { const r = y < 5 ? 3 : y < 11 ? 3.4 : y < 21 ? 4.4 : 5; for (let x = -5; x <= 5; x++) for (let z = -5; z <= 5; z++) if (x * x + z * z <= r * r) v.set(cx + x, y, 5 + z, y === 24 && x * x + z * z < 14 ? [120, 158, 172] : y < 5 || y > 21 ? [36, 38, 40] : [62, 82, 66]); }
      v.fillBox(10, 9, 5, 15, 16, 7, [44, 48, 48]);
    })],
    ['sandwich', 0.25, -0.25, model(28, 22, 18, (v, gone) => {                                                          // a lunch box, open, with a sandwich and an apple in it
      const tin = [70, 122, 150], bread = [224, 188, 128], crust = [168, 116, 66];
      v.fillBox(1, 3, 0, 26, 20, 0, tin).fillBox(2, 4, 1, 25, 19, 1, [226, 220, 204]).fillBox(1, 3, 1, 1, 20, 5, tin).fillBox(26, 3, 1, 26, 20, 5, tin).fillBox(1, 3, 1, 26, 3, 5, tin).fillBox(1, 20, 1, 26, 20, 5, tin);
      v.fillBox(1, 1, 5, 26, 2, 16, tin).fillBox(3, 3, 7, 24, 3, 14, [104, 156, 180]).fillBox(12, 20, 3, 15, 21, 4, [206, 208, 204]);
      if (!gone) for (let x = 3; x < 17; x++) for (let z = 2; z < 11; z++) v.fillBox(x, 9, z, x, 17, z, z < 5 || z > 7 ? (x === 3 || x === 16 ? crust : bread) : z === 5 ? [112, 162, 78] : z === 6 ? [204, 74, 58] : [240, 206, 96]);
      egg(v, 21, 13, 6, 3.4, 3.4, 3.6, [196, 52, 44]);
      v.fillBox(21, 13, 10, 21, 13, 11, [90, 64, 40]);
    })],
    ['tea', 0.75, 0, model(13, 13, 30, (v, gone) => { v.fillCylinder(6, 6, 0, 19, 4.6, [48, 98, 80]).fillCylinder(6, 6, 0, 1, 4.8, [186, 188, 184]).fillCylinder(6, 6, 12, 13, 4.8, [222, 206, 160]).fillCylinder(6, 6, 20, 21, 4.4, [186, 188, 184]); if (gone) v.fillCylinder(6, 6, 21, 22, 3, [40, 44, 44]); else v.fillCylinder(6, 6, 22, 28, 3.6, [206, 208, 204]).fillCylinder(6, 6, 24, 24, 3.8, [150, 152, 150]); })],
  ];

  const INK = [92, 70, 52], PIN = [178, 64, 48], LEFT = [232, 166, 92];                    // (LEFT: the wall clock's time still to go, a sunset orange)
  const scribble = (pen, x, y, w, seed) => { pen.fillStyle = 'rgb(' + INK + ')'; for (let k = 0; k < w; k++) if (speck(k, seed) > 0.22) pen.fillRect(x + k, y + (speck(k, seed + 1) > 0.75 ? 1 : 0), 1, 1); };

  /** Puts the hide over `el`; `picture` draws a block model (view.js). Returns fit(cell), to draw it at a size of pixel;
   *  open(), which swings the shutter up; out() and back(), which lean out through the slot to the scene and come in again; use(),
   *  for when a snack's had; time(spent, until), which sets the clock on the wall; and `props`, where each thing on the shelf is
   *  (and the poster and the note, if there's room for them on the wall). */
  window.hideShutter = function (el, picture, habitat) {
    el.setAttribute('role', 'img');
    el.setAttribute('aria-label', 'The inside of a wooden bird hide, its shutter closed. A notebook, binoculars, a packed lunch and a flask are on the shelf, and a poster of birds and a clock are on the wall');
    const flap = document.createElement('canvas'), still = matchMedia('(prefers-reduced-motion: reduce)');
    let layers = [], W = 0, H = 0, slot = null, face = null, busy = false, raised = 0, size = 1, props = [], board = null, memo = null, chalked = null, again = false;
    let dial = null, spent = 0, until = 300;                                                       // the wall clock: where it is, and the time it shows
    const eaten = {};

    /** A wall poster, crowded with birds: rough little shapes in their own colours, in rows. */
    function poster(w, h) {
      const c = sheet(w, h, 3), pen = c.getContext('2d'), cols = Math.floor((w - 6) / 10), rows = Math.max(2, Math.floor((h - 8) / 10)), wide = (w - 6) / cols, tall = (h - 8) / rows;
      pen.fillStyle = 'rgb(' + INK + ')';
      pen.fillRect(Math.round(w * 0.28), 3, Math.round(w * 0.44), 2);                                                             // its title
      const flock = HideBirds.filter(b => b.shape && (b.habitats || []).includes(habitat));
      for (let k = 0; k < cols * rows; k++) {
        const bird = flock[k * 7 % flock.length], shot = size => picture('poster-' + bird.id, () => HideModels.birdVolume(bird, 'stand'), size, speck(k, 8) > 0.5 ? 1.2 : -1.2, 0, true);
        const first = extent(shot(0.3)), p = extent(shot(Math.min(0.5, 0.3 * Math.min((wide - 1) / first.w, (tall - 2) / first.h))));
        pen.drawImage(p.img, p.x, p.y, p.w, p.h, Math.round(3 + wide * (k % cols + 0.5) - p.w / 2), Math.round(6 + tall * (Math.floor(k / cols) + 1) - 1 - p.h), p.w, p.h);
      }
      return c;
    }
    // Chalk lettering for the friends' board, three pixels by five (smaller than the tags', to fit the wall)
    const CHALK = { '0': '111101101101111', '1': '010110010010111', '2': '111001111100111', '3': '111001011001111', '4': '101101111001001', '5': '111100111001111', '6': '111100111101111', '7': '111001010010010', '8': '111101111101111', '9': '111101111001111', A: '010101111101101', B: '110101110101110', C: '011100100100011', D: '110101101101110', E: '111100110100111', F: '111100110100100', G: '011100101101011', H: '101101111101101', I: '111010010010111', J: '001001001101010', K: '101101110101101', L: '100100100100111', M: '101111111101101', N: '110101101101101', O: '010101101101010', P: '110101110100100', Q: '010101101110011', R: '110101110101101', S: '011100010001110', T: '111010010010010', U: '101101101101111', V: '101101101101010', W: '101101111111101', X: '101101010101101', Y: '101101010010010', Z: '111001010100111', '*': '010111010101000' };
    const chalk = (pen, words, x, y, colour) => { pen.fillStyle = 'rgb(' + colour + ')'; [...words].forEach((l, n) => [...(CHALK[l] || '')].forEach((on, k) => { if (on === '1') pen.fillRect(x + n * 4 + k % 3, y + Math.floor(k / 3), 1, 1); })); };
    // You and your friends, in order (game.js gives them, from Lyrebird): each one's name, the different birds in their notebook, and how
    // many of those are scarce, rare and vagrants. Never which birds.
    let friends = [];
    const SLATE = [44, 56, 50], FRAME = [120, 84, 52], WHITE = [226, 224, 208], GOLD = [236, 196, 96], GREEN = [150, 210, 146], RED = [244, 132, 112], BLUE = [150, 192, 240];
    /** A blackboard `w` by `h`, in its wooden frame (`rim` pixels), smudged where it's been wiped. */
    const slate = (w, h, rim = 2) => paint(w, h, (x, y) => {
      const edge = Math.min(x, y, w - 1 - x, h - 1 - y);
      if (edge < rim) return times(FRAME, edge === 0 ? 0.62 : edge === rim - 1 ? 0.85 : 1);
      return mix(SLATE, WHITE, cloud(x, y, 7, 4) * 0.12 + (speck(x, y + 7) > 0.97 ? 0.1 : 0));
    });
    const dab = (pen, x, y, col) => { pen.fillStyle = 'rgb(' + col + ')'; pen.fillRect(x - 1, y - 2, 3, 5); pen.fillRect(x - 2, y - 1, 5, 3); };   // a round dab of chalk, like a seal
    /** Who's on the board on the wall: the top three; or, if you're further down, the top two and then you. */
    function onTheWall() {
      const at = friends.findIndex(f => f.you);
      return at < 3 ? friends.slice(0, 3).map(f => ({ f })) : [{ f: friends[0] }, { f: friends[1] }, { f: friends[at], gap: true }];
    }
    /** The little chalkboard on the wall: each one's different birds, then (in green chalk, like the notebook's green seals)
     *  how many are scarce and (in red, like its red ones) rare. Your own row in gold; after a dotted line if you're lower down. */
    function chalkboard() {
      const rows = onTheWall(), w = 54, h = 19 + rows.length * 7 + (rows.some(r => r.gap) ? 2 : 0), c = slate(w, h), pen = c.getContext('2d');
      const right = (words, end, y, col) => chalk(pen, words, end - words.length * 4 + 1, y, col);          // figures lined up on the right
      chalk(pen, 'FRIENDS', Math.round((w - 27) / 2), 4, WHITE);
      pen.fillStyle = 'rgba(226, 224, 208, 0.5)'; pen.fillRect(4, 11, w - 8, 1);
      dab(pen, 40, 14, GREEN); dab(pen, 49, 14, RED);
      rows.forEach(({ f, gap }, k) => {
        const y = 19 + k * 7 + (gap ? 2 : 0), col = f.you ? GOLD : WHITE;
        if (gap) { pen.fillStyle = 'rgba(226, 224, 208, 0.45)'; for (let x = 4; x < w - 4; x += 2) pen.fillRect(x, y - 3, 1, 1); }   // (others between)
        chalk(pen, f.name.slice(0, 4), 4, y, col);
        right(String(f.birds), 33, y, col);                                              // (room for a hundred birds or more after a four-letter name)
        right(String(f.scarce), 42, y, GREEN);
        right(String(f.rare), 51, y, RED);
      });
      return c;
    }
    /** The full board, for the card: everyone, in the bigger lettering, with their places, and vagrants too (in blue); a key at the foot. */
    function bigBoard() {
      const w = 128, h = 30 + friends.length * 9 + 12, c = document.createElement('canvas');
      c.width = w; c.height = h;
      const pen = c.getContext('2d'), say = (words, x, y, col) => HidePixels.write(pen, words, x, y, 1, col), right = (words, end, y, col) => say(words, end - words.length * 6 + 2, y, col);
      say('FRIENDS\' NOTEBOOKS', Math.round((w - 18 * 6 + 1) / 2), 2, WHITE);
      pen.fillStyle = 'rgba(226, 224, 208, 0.5)'; pen.fillRect(0, 11, w, 1);
      dab(pen, 88, 19, GREEN); dab(pen, 105, 19, RED); dab(pen, 122, 19, BLUE);
      friends.forEach((f, k) => {
        const y = 28 + k * 9, col = f.you ? GOLD : WHITE;
        say(String(k + 1), 0, y, col);
        say(f.name.slice(0, 7), 9, y, col);
        right(String(f.birds), 73, y, col);
        right(String(f.scarce), 90, y, GREEN);
        right(String(f.rare), 107, y, RED);
        right(String(f.vagrants), 124, y, BLUE);
      });
      const foot = h - 6;
      [['SCARCE', GREEN], ['RARE', RED], ['VAGRANTS', BLUE]].reduce((x, [word, col]) => { dab(pen, x + 2, foot + 2, col); chalk(pen, word, x + 6, foot, WHITE); return x + 6 + word.length * 4 + 7; }, 6);
      return c;
    }
    /** The part of a picture that has anything in it. */
    function extent({ img }) {
      const d = img.getContext('2d').getImageData(0, 0, img.width, img.height).data;
      let x0 = img.width, y0 = img.height, x1 = 0, y1 = 0;
      for (let y = 0; y < img.height; y++) for (let x = 0; x < img.width; x++) if (d[(y * img.width + x) * 4 + 3]) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); }
      return { img, x: x0, y: y0, w: Math.max(1, x1 - x0 + 1), h: Math.max(1, y1 - y0 + 1) };
    }
    /** Somebody's sightings, jotted down and ticked. */
    function note(w, h) {
      const c = sheet(w, h, 9), pen = c.getContext('2d');
      for (let y = 6, k = 0; y < h - 4; y += 4, k++) { scribble(pen, 6, y, Math.round((w - 10) * (0.6 + speck(k, 2) * 0.4)), k * 5 + 40); if (k !== 2) { pen.fillStyle = 'rgb(' + PIN + ')'; pen.fillRect(3, y, 1, 1); pen.fillRect(4, y - 1, 1, 1); } }
      return c;
    }
    /** The wall clock, a timer for the watch: the whole face is the time there is, and a slice of colour, sweeping round from twelve
     *  like a hand, is the time that's left (`spent` seconds of `until`); five marks for the minutes, and one hand at the slice's
     *  edge. In the last half minute its rim goes red. */
    function clockFace(r) {
      const d = r * 2 + 3, c = document.createElement('canvas'), hand = Math.min(1, spent / until) * Math.PI * 2, low = until - spent <= 30;
      c.width = c.height = d;
      const pen = c.getContext('2d'), m = r + 1, dot = (x, y, col) => { pen.fillStyle = 'rgb(' + col + ')'; pen.fillRect(Math.round(m + x), Math.round(m + y), 1, 1); };
      for (let y = -r - 1; y <= r + 1; y++) for (let x = -r - 1; x <= r + 1; x++) {
        const far = Math.hypot(x, y), a = (Math.atan2(x, -y) + Math.PI * 2) % (Math.PI * 2);
        if (far > r + 0.5) continue;
        if (far > r - 1.5) dot(x, y, low ? PIN : times(WOOD, far > r - 0.5 ? 0.6 : 0.9));                                    // the rim
        else dot(x, y, a >= hand ? LEFT : [240, 230, 204]);                                                                   // the face; the time left
      }
      for (let k = 0; k < 5; k++) { const a = k / 5 * Math.PI * 2; for (const s of k ? [r - 2] : [r - 2, r - 3]) dot(Math.sin(a) * s, -Math.cos(a) * s, INK); }   // (twelve's mark a little longer)
      for (let s = 0; s <= r - 2; s += 0.5) dot(Math.sin(hand) * s, -Math.cos(hand) * s, INK);
      return c;
    }
    /** Puts the clock's face on the wall where it hangs, and on the enlarged copy of the wall, if there is one. */
    function tickOn(wall) {
      if (!dial) return;
      const pen = wall.getContext('2d'), c = clockFace(dial.r), x = dial.x - dial.r - 1, y = dial.y - dial.r - 1;
      pen.clearRect(x, y, c.width, c.height); pen.putImageData(dial.under, x, y); pen.drawImage(c, x, y);
      if (layers[1] && layers[1] !== wall) { const by = layers[1].width / W, big = layers[1].getContext('2d'); big.imageSmoothingEnabled = false; big.clearRect(x * by, y * by, c.width * by, c.height * by); big.drawImage(wall, x, y, c.width, c.height, x * by, y * by, c.width * by, c.height * by); }
    }
    /** Pins a paper to a wall, a little crooked (`slope`), over its own shadow. */
    function hang(wall, paper, x, y, slope) {
      const pen = wall.getContext('2d'), drop = k => Math.round((k - paper.width / 2) * slope), dark = document.createElement('canvas'), d = dark.getContext('2d');
      dark.width = paper.width; dark.height = paper.height;
      d.drawImage(paper, 0, 0); d.globalCompositeOperation = 'source-in'; d.fillStyle = 'rgba(26, 14, 8, 0.45)'; d.fillRect(0, 0, dark.width, dark.height);
      for (const [img, off] of [[dark, 2], [paper, 0]]) for (let k = 0; k < paper.width; k++) pen.drawImage(img, k, 0, 1, paper.height, x + k + (off >> 1), y + drop(k) + off, 1, paper.height);
      for (const k of [2, paper.width - 4]) { pen.fillStyle = 'rgb(' + PIN + ')'; pen.fillRect(x + k, y + drop(k) + 1, 2, 2); pen.fillStyle = 'rgb(236, 150, 128)'; pen.fillRect(x + k, y + drop(k) + 1, 1, 1); }
    }

    function fit(cell) {
      if (busy) { again = true; return; }                                                  // (drawn again once it's still)
      size = cell;
      W = Math.ceil(el.clientWidth / cell); H = Math.ceil(el.clientHeight / cell);
      const tall = H > W, cx = W / 2, cy = H * 0.44, hw = W * (tall ? 0.455 : 0.39), up = cy - H * 0.09, down = H * 0.79 - cy;      // the end wall: its middle, and how far it reaches
      const deep = tall ? 0.34 : 0.42, sx = hw * 0.9, plank = Math.max(9, Math.round(H / 19));
      slot = { x0: Math.round(cx - sx), x1: Math.round(cx + sx), y0: Math.round(cy - up * 0.27), y1: Math.round(cy + down * deep) };
      const { x0, x1, y0, y1 } = slot, rim = 5, lit = (x, y) => 1 - Math.min(0.3, Math.hypot((x - cx) / W, (y - cy) / H) * 0.5);
      const wall = paint(W, H, (x, y) => {
        if (x >= x0 && x < x1 && y >= y0 && y < y1) return null;
        // The slot's own thickness: you see the top of its sill, and the dark underside and sides of its frame
        if (x >= x0 - rim && x < x1 + rim && y >= y0 - rim && y < y1 + rim + 2) {
          const b = y - y1, t = y0 - 1 - y, l = x0 - 1 - x, r = x - x1, most = Math.max(b, t, l, r);
          return b === most ? times(mix(WOOD, LIGHT, 0.34), b === rim + 1 ? 0.7 : speck(x >> 2, y) > 0.8 ? 0.9 : 1.02) : times(WOOD, t === most ? 0.4 : 0.58);
        }
        let q = boards(x, y, plank, 1);
        const frame = x >= x0 - 13 && x < x1 + 13 && y >= y0 - 13 && y < y1 + 10;                                                // a frame of heavier timber round it
        if (frame) { q = times(boards(y < y0 || y > y1 ? x : y, 5, 40, 4), 1.12); if (x === x0 - 13 || y === y0 - 13) q = times(q, 1.2); if (x === x1 + 12) q = GAP; }
        else if (y >= y0 - 16 && y < y1 + 14 && x >= x0 - 13 && x < x1 + 17) q = times(q, 0.62);                                  // and its shadow
        else if ((y % plank === plank >> 1) && Math.abs(((x + 37) % 118) - 59) < 1) q = [196, 190, 178];                           // nail heads
        return times(q, lit(x, y));
      });
      // Pinned up in the gap above the slot: a poster of birds, and somebody's note
      const room = y0 - 15 - (cy - up), tallest = Math.floor(Math.min(room - 7, 46));
      board = memo = dial = chalked = null;
      if (tallest > 18) {
        // Left to right: the poster, the friends' board, the clock and the note (pushed along to the corner, if that's what it takes)
        const board_ = chalkboard(), nw = Math.round(tallest * 0.62), nh = Math.round(tallest * 0.74), L = Math.round(cx - hw * 0.9);
        const most = Math.min(Math.round(tallest * 2.4), Math.round(hw * 0.98)), roomFor = at => at - L - board_.width - 4 - 4 - 17 - 4;
        const noteAt = roomFor(Math.round(cx + hw * 0.46)) >= tallest * 1.4 ? Math.round(cx + hw * 0.46) : Math.round(cx + hw * 0.93) - nw;
        const w = Math.min(most, roomFor(noteAt)), top = Math.round(cy - up + 3);
        hang(wall, poster(w, tallest), L, top, 0.045);
        const slateAt = L + w + 4;
        hang(wall, board_, slateAt, top + 1, -0.02);
        chalked = { name: 'friends', x: (slateAt + board_.width / 2) * cell, top: (top + 1) * cell, bottom: (top + board_.height + 2) * cell };   // (everyone's board, when it's clicked)
        board = { name: 'poster', x: (L + w / 2) * cell, top: top * cell, bottom: (top + tallest + 3) * cell };   // (today's birds, when it's clicked: game.js)
        hang(wall, note(nw, nh), noteAt, top + 4, -0.07);
        memo = { name: 'note', x: (noteAt + nw / 2) * cell, top: (top + 4) * cell, bottom: (top + 4 + nh + 1) * cell };   // (how to play, when it's clicked)
        // and between them, a clock, on its own shadow
        const from = slateAt + board_.width + 3, to = noteAt - 4, r = Math.floor(Math.min((to - from) / 2 - 1, tallest * 0.36));
        if (r >= 7) {
          const x = Math.round((from + to) / 2), y = top + r + 3, pen = wall.getContext('2d');
          pen.fillStyle = 'rgba(26, 14, 8, 0.45)';
          for (let dy = -r; dy <= r; dy++) { const half = Math.floor(Math.sqrt(r * r - dy * dy)); pen.fillRect(x - half + 1, y + dy + 2, half * 2 + 1, 1); }
          dial = { x, y, r, under: pen.getImageData(x - r - 1, y - r - 1, r * 2 + 3, r * 2 + 3) };
        }
      }
      const near = paint(W, H, (x, y) => {
        const u = (x + 0.5 - cx) / hw, v = (y + 0.5 - cy) / (y < cy ? up : down), m = Math.max(Math.abs(u), Math.abs(v));
        if (m < 1) return null;
        const away = 1 / m, side = Math.abs(u) > Math.abs(v), long = away * 420, shade = 0.34 + away * away * 0.5;                  // darker towards you, away from the slot
        if (m < 1 + 1.6 / hw) return times(GAP, 0.8);                                                                             // the corners
        if (side) return times(boards(long + (u > 0 ? 60 : 0), (v / m + 1) * plank * 7, plank, u > 0 ? 2 : 3), shade * 0.92);
        if (v < 0) { const beam = ((long % 62) + 62) % 62 < 15; return times(boards(beam ? u / m * 200 : long, beam ? 6 : (u / m + 1) * plank * 9, plank, 5), beam ? shade * 1.12 : shade * 0.62); }   // rafters across the roof
        return times(boards(long, (u / m + 1) * plank * 8, plank, 6), shade * 0.82);
      });
      // The shelf, sticking out towards you under the slot, on two brackets, with its shadow on the wall
      const pen = near.getContext('2d'), sy = y1 + 12, out = Math.max(12, Math.round(H * 0.06)), sw = Math.round(hw * 0.94), wider = Math.round(out * 0.42), thick = 5;
      pen.fillStyle = 'rgba(24, 14, 8, 0.4)';
      pen.fillRect(Math.round(cx - sw), sy + out + thick, sw * 2, 8);
      for (const k of [-0.66, 0.66]) pen.drawImage(paint(7, 22, (x, y) => (x + 1 < 7 - y / 5 ? times(WOOD, x < 1 ? 0.9 : 0.55) : null)), Math.round(cx + k * sw) - 3, sy + out + thick);
      pen.drawImage(paint(sw * 2 + wider * 2, out + thick, (x, y) => {
        const over = Math.round(y / out * wider), left = wider - Math.min(over, wider);
        if (x < left || x >= sw * 2 + wider * 2 - left) return null;
        return y >= out ? times(boards(x, 4 + (y - out), 30, 8), y === out ? 1.2 : 0.74) : mix(boards(x, y + 3, Math.ceil(out / 2) + 1, 7), LIGHT, 0.16 * (1 - y / out));
      }), Math.round(cx - sw - wider), sy);
      const big = Math.max(0.6, Math.min(1.7, H / 200, sw / 2 / 40));                                        // evenly spaced, with air between them
      props = [];
      for (const [name, at, yaw, make] of THINGS) {
        const key = 'shelf-' + name + (eaten[name] ? '-gone' : ''), p = picture(key, make(key, eaten[name]), big, yaw, 0), px = Math.round(cx + at * sw), py = Math.round(sy + out * 0.72);
        pen.fillStyle = 'rgba(30, 18, 10, 0.32)';
        pen.fillRect(px - Math.round(11 * big), py - 1, Math.round(23 * big), 3);
        pen.drawImage(p.img, px - p.ax, py - p.ay);
        props.push({ name, x: px * cell, top: (py - p.ay) * cell, bottom: (sy + out + thick) * cell });                       // where it is, for its button (game.js)
      }
      // The shutter's outer boards, with daylight in the cracks
      face = paint(x1 - x0, y1 - y0, (x, y) => {
        const w = x1 - x0, h = y1 - y0, wide = Math.max(8, Math.round(h / 6));
        if (y >= h - 2 || x < 1 || x >= w - 1) return LIGHT;
        if (y % wide === 0 && y > 0) return speck(x >> 3, y) > 0.35 ? LIGHT : GAP;
        const bat = [0.2, 0.5, 0.8].some(k => Math.abs(x - w * k) < 4), edge = [0.2, 0.5, 0.8].some(k => Math.round(x - w * k) === 4);
        return edge ? times(GAP, 0.9) : times(bat ? boards(y, 5, 40, 9) : boards(x, y, wide, 10), bat ? 0.72 : 0.52);
      });
      flap.width = W; flap.height = H;
      layers = [flap, wall, near].map(blown);
      layers.forEach((c, k) => { c.className = 'hide-layer' + (glides ? ' glides' : ''); c.style.cssText = 'width:' + W * cell + 'px;height:' + H * cell + 'px;transform-origin:' + (cx / W * 100) + '% ' + ((y0 + y1) / 2 / H * 100) + '%;z-index:' + k; });
      tickOn(wall);
      wallPaper = wall;
      el.replaceChildren(...layers);
      swing(raised);
      lean(at[0], at[1]);
    }
    // With a mouse, the layers glide as it moves, by less than a screen pixel at a time. Enlarged by the browser they could only
    // move in whole screen pixels, each layer ticking over at its own moment, which looked like a jitter. So they're enlarged here
    // first, still in hard-edged squares, and the browser is left free to place them between pixels
    const glides = matchMedia('(hover: hover)').matches && !still.matches;
    function blown(c) {
      if (!glides) return c;
      const big = document.createElement('canvas'), by = Math.round(size * (window.devicePixelRatio || 1));
      big.width = c.width * by; big.height = c.height * by;
      enlarge(c, big);
      return big;
    }
    function enlarge(from, to) { const pen = to.getContext('2d'); pen.imageSmoothingEnabled = false; pen.clearRect(0, 0, to.width, to.height); pen.drawImage(from, 0, 0, to.width, to.height); }
    /** The shutter part way up: 0 is shut, 1 is out of sight. It's hinged along the top and swings away from you. */
    function swing(p) {
      const pen = flap.getContext('2d'), { x0, x1, y0, y1 } = slot, w = x1 - x0, h = y1 - y0, a = p * 1.85, D = h * 3.2;
      pen.clearRect(0, 0, W, H);
      pen.imageSmoothingEnabled = false;
      let last = y0;
      for (let k = 0; k < h; k++) {
        const s = D / (D + k * Math.sin(a)), y = Math.round(y0 + k * Math.cos(a) * s);
        if (k && y <= last) continue;
        pen.drawImage(face, 0, k, w, 1, Math.round((x0 + x1) / 2 - w * s / 2), y, Math.round(w * s), 1);
        last = y;
      }
      if (layers[0] !== flap) enlarge(flap, layers[0]);
      layers.slice(1).forEach(c => { c.style.filter = 'brightness(' + (0.74 + 0.36 * Math.min(1, p * 1.3)).toFixed(2) + ')'; });          // daylight comes in
    }
    /** Runs step(0 to 1) in so many jumps, like frames of a sprite. */
    const play = (took, steps, step) => new Promise(done => {
      let start = 0, was = -1;
      requestAnimationFrame(function go(t) {
        start = start || t;
        const k = Math.min(steps, Math.floor((t - start) / took * steps));
        if (k !== was) step((was = k) / steps);
        if (k < steps) requestAnimationFrame(go); else done();
      });
    });
    const lean = (x, y) => layers.forEach((c, k) => { c.style.translate = (x * [1, 2, 7][k]).toFixed(3) + 'px ' + (y * [0.5, 1, 4][k]).toFixed(3) + 'px'; });
    // The layers ease towards where the mouse puts them, a little each frame, and stop once they're there
    let to = [0, 0], at = [0, 0], last = 0;
    const glide = t => {
      const k = 1 - Math.exp(-Math.min(50, t - last) / 90);
      last = t;
      at = at.map((v, n) => (Math.abs(to[n] - v) < 0.002 ? to[n] : v + (to[n] - v) * k));
      lean(at[0], at[1]);
      if (at[0] !== to[0] || at[1] !== to[1]) requestAnimationFrame(glide); else last = 0;
    };
    const move = e => {
      if (busy || still.matches || e.pointerType !== 'mouse') return;
      const r = el.getBoundingClientRect(), resting = !last;
      to = [0.5 - (e.clientX - r.left) / r.width, 0.5 - (e.clientY - r.top) / r.height];
      if (resting) { last = performance.now(); requestAnimationFrame(glide); }
    };
    el.parentElement.addEventListener('pointermove', move);

    /** Leaning out through the slot (0 is inside, 1 is out): nearer things pass you sooner. */
    const leanTo = p => {
      const e = p * p;
      layers.forEach((c, k) => { c.style.transform = 'scale(' + (1 + e * [2.2, 2.2, 4.4][k]).toFixed(3) + ')'; });
      el.style.opacity = p < 0.7 ? 1 : (1 - (p - 0.7) / 0.3).toFixed(2);
      el.style.visibility = p === 1 ? 'hidden' : '';
    };
    /** Does something that moves, with no resizing or parallax meanwhile. */
    const moving = async (took, steps, step) => { busy = true; if (still.matches) step(1); else await play(took, steps, step); busy = false; if (again) { again = false; fit(size); } };
    const open = async () => { raised = 1; await moving(800, 16, p => swing(p * p * (3 - 2 * p))); el.setAttribute('aria-label', 'The inside of a wooden bird hide, looking out through the slot'); };
    const out = () => moving(550, 18, leanTo), back = () => moving(420, 14, p => leanTo(1 - p));
    let wallPaper = null;
    /** Sets the wall clock: `spent` seconds gone of the `until` there are. */
    const time = (s, u) => { spent = s; until = u; if (wallPaper) tickOn(wallPaper); };
    /** Uses up a snack: it's gone from the shelf. */
    const use = name => { eaten[name] = true; fit(size); };
    /** For the screen checks: the wall clock as drawn, its size, the colour of its rim, a number that changes with its face, and how
     *  much of its face is the colour of the time left. */
    const peek = () => {
      if (!dial || !layers[1]) return null;
      const c = layers[1], by = c.width / W, pen = c.getContext('2d'), at = (x, y) => [...pen.getImageData(Math.floor(x * by), Math.floor(y * by), 1, 1).data].slice(0, 3);
      const d = pen.getImageData(Math.floor((dial.x - dial.r) * by), Math.floor((dial.y - dial.r) * by), Math.ceil((dial.r * 2 + 1) * by), Math.ceil((dial.r * 2 + 1) * by)).data;
      let face = 7;
      for (let k = 0; k < d.length; k++) face = (face * 31 + d[k]) >>> 0;
      const w = wallPaper.getContext('2d').getImageData(dial.x - dial.r, dial.y - dial.r, dial.r * 2 + 1, dial.r * 2 + 1).data;
      let lit = 0, all = 0;
      for (let k = 0; k < w.length; k += 4) { const orange = w[k] === LEFT[0] && w[k + 1] === LEFT[1] && w[k + 2] === LEFT[2], cream = w[k] === 240 && w[k + 1] === 230; if (orange || cream) { all++; if (orange) lit++; } }
      return { r: dial.r, rim: at(dial.x + dial.r + 0.5, dial.y + 0.5), face, left: all ? +(lit / all).toFixed(2) : 0 };
    };
    return { fit, open, out, back, use, time, peek, get props() { return props.concat(board || [], chalked || [], memo || []); }, bigBoard, slate, set friends(list) { friends = list; }, get onTheWall() { return onTheWall().map(r => (r.gap ? '… ' : '') + r.f.name); } };
  };
})();
