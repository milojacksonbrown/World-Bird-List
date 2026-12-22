// The Hide's notebook: a scuffed brown ring binder with parchment pages, drawn in the same size of pixel as the scene. Its
// cover swings open on the spine and shut again. Only the pictures and the movement: game.js says what's on the pages.
//   HideBook.dress(book, cell)          gives a book's pages their paper (`cell`: how many CSS pixels make one drawn pixel)
//   await HideBook.swing(book, cell, 1) opens the cover (-1 shuts it)
//   HideBook.tab(id, cell)              a page's tab: a coloured tab with a little picture of its habitat, as a canvas
//   HideBook.frame(kind, size, seed)    a bird's frame, `size` pixels square: in pencil, or for a medal (gold, silver, bronze, wood)
(function () {
  'use strict';
  const { speck, cloud, paint, mix, times, write } = HidePixels;
  const LEATHER = [122, 78, 46], WORN = [184, 138, 92], DARK = [70, 42, 26], PAPER = [236, 218, 176], STAIN = [204, 172, 118], STEEL = [176, 178, 176];

  /** The leather: blotchy, dark at the rim, rubbed pale at the edges and corners, with a few scratches. */
  function leather(x, y, W, H) {
    const edge = Math.min(x, y, W - 1 - x, H - 1 - y), corner = Math.min(Math.hypot(x, y), Math.hypot(W - x, y), Math.hypot(x, H - y), Math.hypot(W - x, H - y));
    const tone = Math.round((cloud(x, y, 22, 1) * 0.6 + cloud(x, y, 6, 2) * 0.4) * 5) / 5;
    let q = times(LEATHER, 0.8 + tone * 0.4);
    if (edge < 1) q = DARK;
    else if (edge < 3 + cloud(x, y, 7, 3) * 3 && speck(x, y) > 0.45 || corner < 9 + cloud(x, y, 5, 4) * 8 && speck(x, y) > 0.3) q = mix(q, WORN, 0.65);
    else if (cloud(x + y * 0.4, y * 7 - x, 30, 6) > 0.86 && speck(x, y) > 0.35) q = mix(q, WORN, 0.45);                        // scratches
    else if (speck(x * 3, y) > 0.965) q = times(q, 0.78);
    return q;
  }
  /** Binoculars, seen from the front, for the cover (one book for every habitat): is (u, v), each 0 to 1 across the stamp, solid? */
  function binoculars(u, v) {
    const barrel = cx => {
      const d = Math.abs(u - cx);
      if (v >= 0.06 && v < 0.16) return d < 0.075;                                                                 // the eyepiece
      if (v >= 0.16 && v < 0.46) return d < 0.11;                                                                  // the narrow top
      if (v >= 0.46 && v < 0.84) return d < 0.155;                                                                 // the wide body
      return v >= 0.84 && Math.hypot(d / 0.155, (v - 0.84) / 0.08) < 1;                                            // its rounded end
    };
    const bridge = v >= 0.26 && v < 0.4 && u > 0.3 && u < 0.7, hinge = Math.hypot(u - 0.5, v - 0.33) < 0.075;
    return barrel(0.29) || barrel(0.71) || bridge || hinge;
  }
  let made = {};
  function cover(W, H) {
    const key = W + ' ' + H;
    if (made.key === key) return made.pic;
    const c = paint(W, H, (x, y) => {
      if (x < 9) return times(leather(x, y, W, H), x === 8 ? 0.55 : x > 5 ? 0.85 : 0.72);                                        // the spine, and its crease
      const inset = x === 14 || x === W - 6 || y === 5 || y === H - 6, within = x >= 14 && x <= W - 6 && y >= 5 && y <= H - 6;
      if (inset && within && (x + y) % 5 < 3) return [206, 168, 118];                                                            // stitching
      return leather(x, y, W, H);
    }), pen = c.getContext('2d');
    // A paper label, a little crooked and grubby
    const big = Math.max(1, Math.floor(W * 0.55 / 54)), lw = 54 * big + 12, lh = 5 * big + 12, lx = Math.round((W + 8 - lw) / 2), ly = Math.round(H * 0.24);
    pen.drawImage(paint(lw, lh, (x, y) => (Math.min(x, y, lw - 1 - x, lh - 1 - y) < 1 ? (speck(x, y) > 0.25 ? DARK : null) : mix(PAPER, STAIN, Math.round(cloud(x, y, 9, 8) * 4) / 4 * 0.8))), lx, ly);
    write(pen, 'NOTEBOOK', lx + 9, ly + 6, big, DARK);
    // Binoculars, stamped in: a dark shape with a lit lower edge
    const s = Math.round(Math.min(W * 0.5, H * 0.4)), solid = (x, y) => x >= 0 && y >= 0 && x < s && y < s && binoculars((x + 0.5) / s, (y + 0.5) / s);
    pen.drawImage(paint(s, s, (x, y) => (solid(x, y) ? (speck(x, y) > 0.08 ? times(DARK, 0.9) : null) : solid(x - 1, y - 1) ? mix(LEATHER, WORN, 0.6) : null)), Math.round((W + 8 - s) / 2), Math.round(H * 0.44));
    made = { key, pic: c };
    return c;
  }
  /** A page on its board: parchment with a ragged edge, stains, and rings down the spine side (`left`: the left-hand page). */
  function page(W, H, left) {
    const seed = left ? 11 : 12, holes = [0.16, 0.5, 0.84].map(k => Math.round(H * k)), cx = left ? W * 0.3 : W * 0.74, cy = left ? H * 0.86 : H * 0.95;
    return paint(W, H, (x, y) => {
      const s = left ? W - 1 - x : x, out = W - 1 - s, ragged = 4 + Math.floor(cloud(x + y, x - y, 5, seed) * 2.6);              // s: from the spine; out: from the outside edge
      for (const h of holes) {                             // a ring: half of it on this page, going into its hole
        const r = Math.hypot((s + 0.5) / 10, (y - h) / 4.6);
        if (r > 0.72 && r <= 1.02) return y < h - 1 ? [222, 224, 220] : STEEL;
        if (r > 1.02 && r < 1.2 && y > h) return [120, 92, 60];
        if (Math.hypot(s - 10, y - h - 1) < 2.2) return [74, 54, 38];
      }
      if (out < ragged || y < ragged || y >= H - ragged) return leather(x, y, W * (left ? 2 : 1), H);
      const edge = Math.min(out - ragged, y - ragged, H - 1 - ragged - y);
      let q = mix(PAPER, STAIN, Math.round((cloud(x, y, 26, seed) * 0.6 + cloud(x, y, 8, seed + 1) * 0.4) * 5) / 5 * 0.42);
      if (edge < 1) q = [168, 132, 84];
      else if (edge < 3 + cloud(x, y, 6, seed + 2) * 4) q = mix(q, STAIN, 0.55);
      if (s < 4) q = times(q, 0.72 + s * 0.06);                                                                                 // the dip into the spine
      const mug = Math.abs(Math.hypot(x - cx, y - cy) - Math.min(W * 0.14, 24));                                                // where someone put a mug down
      if (mug < 1.3 && cloud(x, y, 9, 21) > 0.35) q = mix(q, [166, 122, 74], 0.4);
      return speck(x, y * 3) > 0.985 ? times(q, 0.86) : q;
    });
  }
  /** On a phone the two pages are run into one, so the paper goes on the book itself. */
  const isWide = book => book.querySelector('.hide-page-left').offsetWidth > 0;
  function dress(book, cell) {
    const wide = isWide(book);
    (wide ? [...book.querySelectorAll(':scope > .hide-page-left, :scope > .hide-page-right')] : [book]).forEach(p => {
      p.style.backgroundImage = 'url(' + page(Math.round(p.offsetWidth / cell), Math.round(p.offsetHeight / cell), wide && p.classList.contains('hide-page-left')).toDataURL() + ')';
    });
  }

  /** Swings the cover over the book's right-hand page (all of it, on a phone), hinged on the spine. A dozen steps, like a sprite. */
  function swing(book, cell, way) {
    const at = (isWide(book) ? book.querySelector('.hide-page-right') : book).getBoundingClientRect(), W = Math.round(at.width / cell), H = Math.round(at.height / cell), front = cover(W, H), over = Math.round(H * 0.2);
    const c = document.createElement('canvas'), pen = c.getContext('2d'), x0 = Math.round(W * 1.45), D = W * 4, STEPS = way > 0 ? 13 : 8, TOOK = way > 0 ? 620 : 300;
    const inner = isWide(book) ? page(W, H, true) : null;                                                                        // on a phone the cover swings away off the side
    c.width = x0 + W + 8; c.height = H + over * 2;
    c.className = 'hide-cover';
    c.setAttribute('aria-hidden', 'true');
    c.style.cssText = 'left:' + (at.left - x0 * cell) + 'px;top:' + (at.top - over * cell) + 'px;width:' + c.width * cell + 'px;height:' + c.height * cell + 'px';
    pen.imageSmoothingEnabled = false;
    function draw(p) {
      const a = p * Math.PI * 0.999, cos = Math.cos(a), sin = Math.sin(a), mid = over + H / 2;
      pen.clearRect(0, 0, c.width, c.height);
      if (p < 1) { pen.fillStyle = 'rgba(46, 28, 14, ' + (0.5 * (1 - p)).toFixed(2) + ')'; pen.fillRect(x0, over, W, H); }       // its shadow, on the page
      for (let sx = 0; sx < c.width; sx++) {
        const dx = sx + 0.5 - x0, below = D * cos + dx * sin, u = D * dx / below;
        if (!(u >= 0 && u < W) || D - u * sin <= 0) continue;
        const s = D / (D - u * sin), h = Math.round(H * s), y = Math.round(mid - h / 2);
        if (cos > 0 || inner) pen.drawImage(cos > 0 ? front : inner, cos > 0 ? Math.floor(u) : W - 1 - Math.floor(u), 0, 1, H, sx, y, 1, h);
        else { pen.fillStyle = 'rgb(' + STAIN + ')'; pen.fillRect(sx, y, 1, h); }
        pen.fillStyle = 'rgba(30, 18, 8, ' + (sin * 0.42).toFixed(2) + ')';                                                      // darker as it turns from the light
        pen.fillRect(sx, y, 1, h);
      }
    }
    draw(way > 0 ? 0 : 1);
    book.append(c);
    return new Promise(done => {
      let start = 0, was = -1, seen = false;
      requestAnimationFrame(function step(t) {
        if (!c.isConnected) return done(false);           // (the watch ended, and took the card with it)
        if (!seen) { seen = true; return requestAnimationFrame(step); }                                                           // (shown shut for a moment first)
        start = start || t;
        const k = Math.min(STEPS, Math.floor((t - start) / TOOK * STEPS)), p = k / STEPS, e = p < 0.5 ? 2 * p * p : 1 - 2 * (1 - p) * (1 - p);
        if (k !== was) { was = k; draw(way > 0 ? e : 1 - e); }
        if (k < STEPS) return requestAnimationFrame(step);
        if (way > 0) c.remove();
        done(true);
      });
    });
  }
  // The tabs: each habitat's colour, and a picture of what it's like, not of its birds. 1 is the cream all of them are drawn in;
  // the other numbers are each tab's own colours
  const CREAM = [244, 234, 206];
  const TABS = {
    wetland: [[92, 122, 64], { 2: [118, 74, 38], 3: [176, 214, 232] },           // reedmace over water
      ['.2.....2...', '.2..2..2...', '.2..2..2.2.', '.1..2..1.2.', '.1..1..1.2.', '..1.1.1..1.', '..1.1.1..1.', '..1.1.1.1..', '...........', '3333...3333', '..3333333..']],
    forest: [[46, 86, 54], { 2: [150, 104, 62] },                                // a pine
      ['.....1.....', '....111....', '...11111...', '....111....', '...11111...', '..1111111..', '...11111...', '..1111111..', '.111111111.', '.....2.....', '.....2.....']],
    jungle: [[58, 140, 66], { 2: [196, 150, 92], 3: [34, 92, 44] },            // a palm, its fronds hanging
      ['..11...11..', '.1..1.1..1.', '1...111...1', '...1.2.1...', '..1..2..1..', '.....2.....', '.....2.....', '....2......', '....2......', '....2......', '.333333333.']],
    coast: [[48, 100, 148], { 2: [200, 64, 50], 4: [250, 214, 92], 5: [126, 108, 90], 3: [255, 255, 255] },   // a lighthouse on a cliff
      ['....4......', '...111.....', '...141.....', '...111.....', '...222.....', '...111.....', '...222.....', '..55555....', '.5555555...', '55555555.3.', '555555553.3']],
    grassland: [[178, 140, 58], { 4: [226, 104, 48] },                         // tall grass under the sun
      ['.......444.', '......44444', '.......444.', '...........', '.1.....1...', '.1..1..1.1.', '1.1.1.1.11.', '1.11.11.1.1', '.1.1.1.1.1.', '11111111111', '...........']],
    vagrants: [[160, 76, 46], {},                                                 // somewhere else
      ['...........', '...11111...', '..11...11..', '.......11..', '......11...', '.....11....', '.....11....', '...........', '.....11....', '.....11....', '...........']],
  };
  /** A tab: its colour, a darker rim, and its picture. */
  function tab(id, cell) {
    const [colour, inks, rows] = TABS[id] || TABS.vagrants, W = 17, H = 17;
    const c = paint(W, H, (x, y) => {
      const edge = Math.min(x, y, W - 1 - x, H - 1 - y);
      if (edge === 0 && (x === 0 || x === W - 1) && (y === 0 || y === H - 1)) return null;
      if (edge === 0) return times(colour, 0.62);
      const k = (rows[y - 3] || '')[x - 3];
      return k === '1' ? CREAM : inks[k] || times(colour, speck(x, y * 3) > 0.9 ? 0.92 : 1);
    });
    c.setAttribute('aria-hidden', 'true');
    c.style.width = W * cell + 'px'; c.style.height = H * cell + 'px';
    return c;
  }
  // The frames round the birds: drawn by hand, so a line wanders a pixel in or out now and then. Pencil for a bird not found
  // yet, a little broken; for a medal three pixels thick, shaded, gold and silver catching the light here and there, wood grained
  const FRAMES = { gold: [214, 162, 30], silver: [172, 178, 186], bronze: [176, 106, 53], wood: [122, 82, 48], now: [70, 48, 34] }, LEAD = [122, 102, 82];
  function frame(kind, size, seed) {
    const W = size, colour = FRAMES[kind], thick = kind === 'pencil' ? 1 : kind === 'now' ? 2 : 3;
    return paint(W, W, (x, y) => {
      const sides = [x, y, W - 1 - x, W - 1 - y], e = Math.min(...sides), side = sides.indexOf(e), along = side % 2 ? x : y;
      const wob = speck(along >> 2, seed * 7 + side * 13) > 0.72 ? 1 : 0, d = e - wob;           // (a stretch of line a pixel further in)
      if (d < 0 || d >= thick || Math.min(x, W - 1 - x) + Math.min(y, W - 1 - y) < 1) return null;
      if (kind === 'pencil') return speck(x * 7 + y, seed) > 0.06 ? LEAD : null;
      if (kind === 'wood') return times(colour, d === 0 ? 0.7 : (along + seed * 3 + d) % 5 === 0 ? 0.8 : d === 2 ? 1.15 : 1);
      if ((kind === 'gold' || kind === 'silver') && d === 1 && speck(along, seed + side) > 0.86) return mix(colour, [255, 255, 255], 0.55);
      return d === 0 ? times(colour, 0.7) : d === 2 ? mix(colour, [255, 255, 255], 0.25) : colour;
    });
  }
  window.HideBook = { dress, swing, tab, frame };
})();
