// The Hide's view: draws a habitat as seen through the slot, near things larger and sliding past faster than far ones, by
// eye or through binoculars. Models are drawn once at each size they're needed, then kept as pictures, so a frame is only
// placing pictures.
(function () {
  'use strict';
  const M = HideModels, P = Ply2d;
  const EYE = 50, LEAN = 80, ZOOM = 3.4;                   // how high the eye is, how far you lean along the slot as you look round (blocks), and how much binoculars enlarge
  const SQUASH = 0.2;
  const clamp = (v, a, b) => Math.min(b, Math.max(a, v)), pack = (r, g, b) => (255 << 24 | b << 16 | g << 8 | r) >>> 0;
  const BAYER = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5];

  window.createHideView = function (place, birds) {
    const buffer = document.createElement('canvas'), pen = buffer.getContext('2d', { willReadFrequently: true });
    const test = document.createElement('canvas'), testPen = test.getContext('2d', { willReadFrequently: true });
    const { SKY, HAZE } = place;
    let W = 0, H = 0, F = 1, image = null, pixels = null;
    const look = { yaw: 0, pitch: 0, zoom: 1 };              // where you're looking: round, down (in the eye's own pixels from the horizon), and how close

    // ---------- Pictures of the models ----------
    const L = Math.hypot(-0.5, 0.45, 0.8), LIGHT = [-0.5 / L, 0.45 / L, 0.8 / L];
    const drawn = new Map(), volumes = new Map();
    const volume = (key, make) => { if (!volumes.has(key)) volumes.set(key, make()); return volumes.get(key); };
    /** A model at a size and a turn, as a picture: { img, ax, ay } with the point its feet stand on. */
    function picture(key, make, size, yaw, haze, fine) {
      const id = key + '|' + size.toFixed(3) + '|' + yaw.toFixed(2);
      if (drawn.has(id)) return drawn.get(id);
      // Small birds (`fine`) are drawn two or three times as large, then reduced, keeping any pixel a beak or leg only partly fills: drawn
      // straight to size, anything thinner than a pixel came and went as the bird moved
      const by = !fine || size > 1.3 ? 1 : size > 0.65 ? 2 : 3, scale = size * by;
      const vol = volume(key, make), c = Math.cos(yaw) * scale, s = Math.sin(yaw) * scale, m = [c, -s, 0, s, c, 0, 0, 0, scale], [px, py] = vol.pivot;
      const half = Math.ceil(Math.hypot(vol.w, vol.l) * scale / 2) + 3, up = Math.ceil(vol.h * scale + half * SQUASH) + 3, w = half * 2, h = up + Math.ceil(half * SQUASH) + 3;
      const stage = P.createStage(w, h);
      stage.clearFull(0);
      const shade = (r, g, b, nx, ny, nz) => {
        const lit = Math.max(0, (nx * LIGHT[0] + ny * LIGHT[1] + nz * LIGHT[2]) / scale), k = 0.7 + Math.round(lit * 4) / 4 * 0.42;
        return pack(...[r, g, b].map((q, n) => clamp(Math.round(q * k * (1 - haze) + HAZE[n] * haze), 0, 255)));
      };
      P.drawVolumeInverse(stage, vol, { M: m, bx: -(m[0] * px + m[1] * py), by: -(m[3] * px + m[4] * py), bz: 0, partId: 1 }, { originX: half, originY: up, squash: SQUASH, lift: 1, light: P.makeLight([-0.5, 0.45, 0.8], SQUASH), shadeFn: shade });
      if (fine) { const got = reduce(stage.buf32, w, h, half, up, by, size > 0.6); drawn.set(id, got); return got; }
      if (scale > 0.75) P.applyOutlines(stage, { outlineCol: pack(58, 56, 44), creaseCol: pack(80, 80, 58) });
      const img = document.createElement('canvas');
      img.width = w; img.height = h;
      img.getContext('2d').putImageData(new ImageData(new Uint8ClampedArray(stage.buf32.buffer), w, h), 0, 0);
      const got = { img, ax: half, ay: up };
      drawn.set(id, got);
      return got;
    }
    /** A picture made `by` times smaller, with a dark line round the outside (never over the bird) if `line`. */
    function reduce(from, w, h, ax, ay, by, line) {
      const x0 = Math.floor(ax / by) + 2, y0 = Math.floor(ay / by) + 2, W2 = x0 + Math.ceil((w - ax) / by) + 2, H2 = y0 + Math.ceil((h - ay) / by) + 2, out = new Uint32Array(W2 * H2);
      for (let y = 0; y < H2; y++) for (let x = 0; x < W2; x++) {
        let n = 0, r = 0, g = 0, b = 0;
        for (let j = 0; j < by; j++) for (let i = 0; i < by; i++) {
          const X = (x - x0) * by + ax + i, Y = (y - y0) * by + ay + j, c = X < 0 || Y < 0 || X >= w || Y >= h ? 0 : from[Y * w + X];
          if (c) { n++; r += c & 255; g += c >> 8 & 255; b += c >> 16 & 255; }
        }
        if (n >= Math.min(2, by)) out[y * W2 + x] = pack(r / n, g / n, b / n);
      }
      if (line) {
        const solid = out.slice(), dark = pack(44, 42, 36);
        for (let y = 1; y < H2 - 1; y++) for (let x = 1; x < W2 - 1; x++) { const k = y * W2 + x; if (!solid[k] && (solid[k - 1] || solid[k + 1] || solid[k - W2] || solid[k + W2])) out[k] = dark; }
      }
      const img = document.createElement('canvas');
      img.width = W2; img.height = H2;
      img.getContext('2d').putImageData(new ImageData(new Uint8ClampedArray(out.buffer), W2, H2), 0, 0);
      return { img, ax: x0, ay: y0 };
    }
    const haze = z => clamp((z - 260) / 1500, 0, 0.42);
    const plants = place.PLANTS.map((p, k) => Object.assign({ y: 0, key: p.kind + (k % 3), make: () => M.coverVolume(p.kind, k % 3), wet: p.z > 200 && place.ground(p.x, p.z - 14)[1] }, p));
    const plantPicture = (p, close) => picture(p.key, p.make, Math.min(3.2, F * (close ? ZOOM : 1) * p.size / p.z), 0, haze(p.z));
    /** A bird's picture: sizes go up in steps of a tenth (more for one flying) and turns in 16ths, so it needs only a few. */
    function birdPicture(bird, at) {
      const want = F * look.zoom * bird.size / at.z, step = at.flying ? 1.16 : 1.1, scale = Math.pow(step, Math.round(Math.log(want) / Math.log(step)));
      return picture(bird.id + at.pose, () => M.birdVolume(bird, at.pose), scale, Math.round(at.yaw * 8 / Math.PI) * Math.PI / 8, haze(at.z) * 0.6, true);
    }

    // ---------- The ground, once, as a map: 2 blocks to a pixel ----------
    const GX = 1400, GZ0 = 60, GZ1 = 1100, gw = GX, gh = (GZ1 - GZ0) / 2, land = new Uint32Array(gw * gh), wet = new Uint8Array(gw * gh);
    for (let j = 0; j < gh; j++) for (let i = 0; i < gw; i++) {
      const z = GZ0 + j * 2, [c, w] = place.ground((i - gw / 2) * 2, z), h = haze(z);
      land[j * gw + i] = pack(...c.map((q, n) => Math.round(q * (1 - h) + HAZE[n] * h)));
      wet[j * gw + i] = w ? 1 : 0;
    }
    const bright = c => pack(Math.min(255, (c & 255) + 34), Math.min(255, (c >> 8 & 255) + 28), Math.min(255, (c >> 16 & 255) + 24));

    // ---------- Seeing ----------
    /** Where a point of the place is on the picture: [across, down, how many pixels a block is]. */
    const onScreen = (x, y, z) => { const k = F * look.zoom; return [W / 2 + k * ((x - LEAN * look.yaw) / z - look.yaw), H / 2 + look.zoom * (F * (EYE - y) / z - look.pitch), k / z]; };
    const restPitch = () => H * 0.12;                       // by eye, the horizon sits above the middle
    function resize(w, h) {
      if (w === W && h === H) return;
      buffer.width = W = w; buffer.height = H = h;
      const f = Math.min(h * 1.12, w * 1.35);
      if (Math.abs(f - F) > 0.5) { F = f; drawn.clear(); }
      image = pen.createImageData(W, H); pixels = new Uint32Array(image.data.buffer);
      look.pitch = look.zoom === 1 ? restPitch() : look.pitch;
      clampLook();
    }
    function clampLook() {
      const half = W / 2 / F / look.zoom;
      look.yaw = clamp(look.yaw, -Math.max(0.05, place.EDGE - 0.12 - half), Math.max(0.05, place.EDGE - 0.12 - half));
      look.pitch = look.zoom === 1 ? restPitch() : clamp(look.pitch, restPitch() - H / 2 * 0.95, restPitch() + H / 2 * 0.9);
    }
    // The skyline: hills and a line of trees, or at the coast the sea's flat horizon, with a headland at one end (HEADLAND: where its
    // far end is, where it drops to the sea, and its lighthouse)
    const [cape, drop, light] = place.HEADLAND || [], headland = a => Math.max(0, Math.min(1, (a - cape) / (drop - cape) * 1.6, (drop - a) / (drop - cape) * 9));
    const hill = place.SEA ? a => headland(a) * (11 + 2 * Math.sin(a * 37) + Math.sin(a * 91)) : a => 7 + 4 * Math.sin(a * 5.1 + 1) + 3 * Math.sin(a * 11.7);
    const copse = place.SEA ? a => (Math.abs(a - light) < 0.007 ? 9 + headland(a) * 11 : 0) : a => 2.5 + 2.2 * Math.abs(Math.sin(a * 23)) + 1.8 * Math.abs(Math.sin(a * 61 + 1));
    function backdrop(t) {
      const k = F * look.zoom, far = Math.round(onScreen(0, 0, 1e6)[1]), u = F / 230;
      const hills = new Float32Array(W), trees = new Float32Array(W);
      for (let x = 0; x < W; x++) { const a = look.yaw + (x - W / 2) / k; hills[x] = far - hill(a) * u * look.zoom; trees[x] = far - copse(a) * u * look.zoom; }
      const [c1, c2] = (place.FAR || [[168, 188, 182], [138, 164, 142]]).map(c => pack(...c)), sky = SKY.map(c => pack(...c));
      const tower = [pack(236, 232, 222), pack(196, 64, 52)];
      for (let y = 0; y < H; y++) {
        const row = y * W, down = (y - H / 2) / look.zoom + look.pitch;      // in the eye's own pixels below the horizon
        if (down <= 0.5) {
          const part = clamp(1 + down / (H * 0.45), 0, 1) * 2;
          if (place.SEA) {                                 // (the lighthouse stands above the headland, white and red; the rest down to the horizon is sea)
            for (let x = 0; x < W; x++) pixels[row + x] = y >= far ? c2 : y >= hills[x] ? c1 : y >= trees[x] ? ((far - y) / (u * look.zoom * 2.4) | 0) % 2 ? tower[1] : tower[0] : sky[Math.min(2, Math.floor(part + BAYER[(y & 3) << 2 | x & 3] / 16))];
            continue;
          }
          for (let x = 0; x < W; x++) pixels[row + x] = y >= trees[x] ? c2 : y >= hills[x] ? c1 : sky[Math.min(2, Math.floor(part + BAYER[(y & 3) << 2 | x & 3] / 16))];
          continue;
        }
        const z = F * EYE / down, j = Math.floor((z - GZ0) / 2);
        if (j >= gh || z > 900) { for (let x = 0; x < W; x++) pixels[row + x] = c2; continue; }
        const step = z / k / 2, base = Math.max(0, j) * gw, shimmer = Math.floor(t * 1.5 + z / 9);
        let u2 = (z * (look.yaw - W / 2 / k) + LEAN * look.yaw) / 2 + gw / 2;
        for (let x = 0; x < W; x++, u2 += step) {
          const i = clamp(u2 | 0, 0, gw - 1), c = land[base + i];
          pixels[row + x] = wet[base + i] && ((i >> 3) * 7 + shimmer * 13 + (j >> 1) * 5) % 47 === 0 ? bright(c) : c;
        }
      }
      pen.putImageData(image, 0, 0);
    }
    /** Everything standing in the place now, farthest first: plants, and the birds given as [{ bird, at }]. */
    function things(birds) {
      const list = plants.map(p => ({ p, z: p.z })).concat(birds.map(b => ({ b, z: b.at.z })));
      return list.sort((a, b) => b.z - a.z);
    }
    /** Where a thing's picture goes: { img, x, y, w, h }, or null if it's out of view. */
    function placed(o) {
      const it = o.p || o.b.at, pic = o.p ? plantPicture(o.p, look.zoom > 1.6) : birdPicture(o.b.bird, it), [x, y, k] = onScreen(it.x, it.y, it.z), size = o.p ? o.p.size : o.b.bird.size;
      const grow = o.p ? k * size / Math.min(3.2, F * (look.zoom > 1.6 ? ZOOM : 1) * size / it.z) : 1;
      const w = Math.round(pic.img.width * grow), h = Math.round(pic.img.height * grow), left = Math.round(x - pic.ax * grow), top = Math.round(y - pic.ay * grow);
      if (left > W || left + w < 0 || top > H || top + h < 0) return null;
      const foot = Math.round(y), sink = it.sink ? Math.round((foot - top) * it.sink) : 0;                       // diving: lower, and cut off at the water
      return { img: pic.img, x: left, y: top + sink, w, h: sink ? Math.max(1, foot - top - sink) : h, foot, fade: it.fade === undefined ? 1 : it.fade, cut: sink ? (foot - top - sink) / h : 1 };
    }
    const put = (to, r, dx, dy) => to.drawImage(r.img, 0, 0, r.img.width, Math.max(1, r.img.height * r.cut), r.x + dx, r.y + dy, r.w, r.h);
    let shown = [];                                         // what was last drawn, to look things up in
    function draw(t, birds) {
      clampLook();
      backdrop(t);
      pen.imageSmoothingEnabled = false;
      shown = things(birds).map(o => ({ o, r: placed(o) })).filter(s => s.r);
      for (const { o, r } of shown) {
        const wetFoot = o.p ? o.p.wet : !o.b.at.flying && o.b.at.y === 0 && place.ground(o.b.at.x, o.b.at.z)[1];
        if (!wetFoot) continue;                              // its reflection, broken up a little by ripples
        pen.save();
        pen.globalAlpha = 0.2;
        pen.translate(0, r.foot * 2); pen.scale(1, -1);
        put(pen, r, Math.round(Math.sin(t * 1.3 + r.foot)), 0);
        pen.restore();
      }
      for (const { r } of shown) { pen.globalAlpha = r.fade; put(pen, r, 0, 0); }
      pen.globalAlpha = 1;
    }
    /** How much of each bird in view shows: [{ bird, at, part (0 to 1), x, y (its middle), r }], after draw(). */
    function seen() {
      return shown.filter(s => s.o.b).map(s => {
        const { r } = s, count = () => { const d = testPen.getImageData(0, 0, r.w, r.h).data; let n = 0; for (let i = 3; i < d.length; i += 4) if (d[i] > 40) n++; return n; };
        test.width = r.w; test.height = r.h;
        put(testPen, r, -r.x, -r.y);
        const all = count();
        testPen.globalCompositeOperation = 'destination-out';
        shown.slice(shown.indexOf(s) + 1).forEach(n => put(testPen, n.r, -r.x, -r.y));
        testPen.fillRect(-r.x - 1e4, 0, 1e4, 1e4); testPen.fillRect(W - r.x, 0, 1e4, 1e4); testPen.fillRect(0, -r.y - 1e4, 1e4, 1e4); testPen.fillRect(0, H - r.y, 1e4, 1e4);
        return { bird: s.o.b.bird, at: s.o.b.at, part: count() / Math.max(1, all), x: r.x + r.w / 2, y: r.foot - (r.foot - r.y) * 0.42, r };
      });
    }
    return {
      buffer, look, resize, draw, seen, onScreen, picture, ZOOM,
      /** Where each bird was last drawn, cheaply (no counting of what shows): [{ bird, r }]. */
      boxes: () => shown.filter(s => s.o.b).map(s => ({ bird: s.o.b.bird, r: s.r })),
      get F() { return F; },
      /** The direction a point of the picture is in: { yaw, pitch }. */
      aim: (x, y) => ({ yaw: look.yaw + (x - W / 2) / F / look.zoom, pitch: look.pitch + (y - H / 2) / look.zoom }),
      /** Draws every plant's picture, and builds every bird's model, ahead of time, for `ms` at a go. True once done. */
      prepare: (() => {
        let jobs = null, size = 0;
        return ms => {
          if (size !== F) { size = F; jobs = plants.flatMap(p => [() => plantPicture(p, false), () => plantPicture(p, true)])
            .concat(birds.flatMap(b => (b.shape ? ['stand', 'feed'].concat(M.signPoses(b)) : []).concat(b.perches ? 'perch' : [], 'up', 'level', 'down').map(pose => () => volume(b.id + pose, () => M.birdVolume(b, pose))))); }
          const stop = performance.now() + ms;
          while (jobs.length && performance.now() < stop) jobs.pop()();
          return !jobs.length;
        };
      })(),
    };
  };
})();
