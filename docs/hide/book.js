// The Hide's guidebook: a scuffed brown ring binder with parchment pages, drawn in the same size of pixel as the scene. Its
// cover swings open on the spine and shut again. Only the pictures and the movement: game.js says what's on the pages.
//   HideBook.stamp(sticker)             picks the bird on the cover, a different one for each habitat
//   HideBook.dress(book, cell)          gives a book's pages their paper (`cell`: how many CSS pixels make one drawn pixel)
//   await HideBook.swing(book, cell, 1) opens the cover (-1 shuts it)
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
  const bird = new Image();                               // stamped on the cover, as a shape: one that lives here
  const stamp = file => { bird.src = '../stickers/' + file + '.webp'; };
  let made = {};
  function cover(W, H) {
    const key = W + ' ' + H + bird.complete;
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
    write(pen, 'GUIDEBOOK', lx + 6, ly + 6, big, DARK);
    // The bird, stamped in: a dark shape with a lit lower edge
    if (bird.naturalWidth) {
      const s = Math.round(Math.min(W * 0.5, H * 0.4)), t = document.createElement('canvas'), tp = t.getContext('2d', { willReadFrequently: true });
      t.width = t.height = s;
      tp.drawImage(bird, 0, 0, s, s);
      const px = tp.getImageData(0, 0, s, s).data, solid = (x, y) => x >= 0 && y >= 0 && x < s && y < s && px[(y * s + x) * 4 + 3] > 140;
      pen.drawImage(paint(s, s, (x, y) => (solid(x, y) ? (speck(x, y) > 0.08 ? times(DARK, 0.9) : null) : solid(x - 1, y - 1) ? mix(LEATHER, WORN, 0.6) : null)), Math.round((W + 8 - s) / 2), Math.round(H * 0.44));
    }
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
    (wide ? [...book.children] : [book]).forEach(p => {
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
  window.HideBook = { stamp, dress, swing };
})();
