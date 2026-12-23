// The Hide's paintbox, for things drawn flat in pixels: the inside of the hide (shutter.js) and the notebook (book.js).
(function () {
  'use strict';
  // Random-looking numbers, worked out once: a picture needs a million of them, and must be there as soon as it's asked for
  const SPECKS = Float32Array.from({ length: 65536 }, (_, k) => HideModels.speck(k & 255, k >> 8)), speck = (a, b) => SPECKS[(b & 255) << 8 | a & 255];
  const clamp = v => Math.max(0, Math.min(255, Math.round(v)));
  /** Smooth, cloudy randomness from 0 to 1: patches about `size` across. */
  function cloud(x, y, size, seed) {
    const X = Math.floor(x / size), Y = Math.floor(y / size), ease = t => t * t * (3 - 2 * t), fx = ease(x / size - X), fy = ease(y / size - Y), at = (a, b) => speck(a + seed * 17, b + seed * 5);
    return (at(X, Y) * (1 - fx) + at(X + 1, Y) * fx) * (1 - fy) + (at(X, Y + 1) * (1 - fx) + at(X + 1, Y + 1) * fx) * fy;
  }
  /** A picture W by H, each pixel's colour from colour(x, y), or none. */
  function paint(W, H, colour) {
    const c = document.createElement('canvas'), pen = c.getContext('2d');
    c.width = W; c.height = H;
    const d = pen.createImageData(W, H);
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const q = colour(x, y); if (q) { const i = (y * W + x) * 4; d.data[i] = clamp(q[0]); d.data[i + 1] = clamp(q[1]); d.data[i + 2] = clamp(q[2]); d.data[i + 3] = 255; } }
    pen.putImageData(d, 0, 0);
    return c;
  }
  const mix = (a, b, k) => a.map((v, i) => v + (b[i] - v) * k), times = (a, k) => a.map(v => v * k);
  // Lettering, five pixels by five: capitals, figures and a few signs
  const LETTERS = { '"': '0101001010000000000000000', '(': '0001000100001000010000010', ')': '0100000100001000010001000', '!': '0010000100001000000000100', ';': '0000000100000000010001000', '/': '0000100010001000100010000', '’': '0010000100000000000000000', ':': '0000000100000000010000000', '.': '0000000000000000000000100', ',': '0000000000000000010001000', '<': '0001000100010000010000010', '>': '0100000100000100010001000', 'F': '1111110000111101000010000', 'J': '0011100010000101001001100', 'M': '1000111011101011000110001', 'Q': '0111010001101011001001101', 'R': '1111010001111101001010001', 'V': '1000110001100010101000100', 'X': '1000101010001000101010001', 'Y': '1000101010001000010000100', 'Z': '1111100010001000100011111', '2': '1111000001011101000011111', '4': '1001010010111110001000010', '7': '1111100010001000100001000', '8': '0111010001011101000101110', '9': '0111010001011110000101110', '?': '0111010001001100000000100', 'A': '0111010001111111000110001', 'B': '1111010001111101000111110', 'C': '0111110000100001000001111', 'D': '1111010001100011000111110', 'E': '1111110000111101000011111', 'G': '0111110000100111000101111', 'H': '1000110001111111000110001', 'I': '1111100100001000010011111', 'K': '1000110010111001001010001', 'L': '1000010000100001000011111', 'N': '1000111001101011001110001', 'O': '0111010001100011000101110', 'P': '1111010001111101000010000', 'S': '0111110000011100000111110', 'T': '1111100100001000010000100', 'U': '1000110001100011000101110', 'W': '1000110001101011101110001', '0': '0111010011101011100101110', '1': '0010001100001000010001110', '3': '1111000001011100000111110', '5': '1111110000111100000111110', '6': '0111010000111101000101110', '+': '0000000100011100010000000', '-': '0000000000011100000000000', "'": '0010000100000000000000000' };
  /** Writes `words` in a colour, from x, y, each pixel `big` across; a few specks have worn off. */
  function write(pen, words, x, y, big, colour) {
    pen.fillStyle = 'rgb(' + colour + ')';
    [...words].forEach((l, n) => [...(LETTERS[l] || '')].forEach((on, k) => { if (on === '1' && (big === 1 || speck(n * 9 + k, 5) > 0.04)) pen.fillRect(x + n * 6 * big + (k % 5) * big, y + Math.floor(k / 5) * big, big, big); }));
  }
  const PAPER = [226, 208, 166], INK = [70, 48, 34];
  /** Old paper: yellowed at the edges, creased where it was folded, a corner gone. */
  const sheet = (w, h, seed) => paint(w, h, (x, y) => {
    const edge = Math.min(x, y, w - 1 - x, h - 1 - y);
    if (x + (h - 1 - y) < 4 || edge < 1 && speck(x, y + seed) > 0.72) return null;
    const q = mix(PAPER, [190, 158, 108], Math.round(cloud(x, y, 9, seed) * 4) / 4 * 0.45 + (edge < 2 ? 0.3 : 0));
    return x === w >> 1 || y === h >> 1 ? times(q, 0.9) : q;
  });
  /** A paper tag pointing up at its thing, with a line or two of lettering. Its tip is in the middle, or `at` that many pixels
   *  along (for a tag pushed in from an edge, still pointing at its thing). Lines after the first are red, unless `plain` (one
   *  thing said, broken onto lines to fit). */
  function tag(lines, seed, at, plain) {
    const w = Math.max(...lines.map(l => l.length)) * 6 + 13, h = lines.length * 8 + 7, up = 7, mid = at === undefined ? w >> 1 : Math.max(up + 2, Math.min(w - up - 3, Math.round(at))), c = paint(w, h + up, (x, Y) => {
      const y = Y - up;
      const tip = pointer(x - mid, Y, up, 1);                                                                                   // pointing up at its thing
      if (tip) return tip === 1 ? [120, 88, 56] : PAPER;
      if (y < 0) return null;
      if (Math.min(x, w - 1 - x) + y < 4) return null;                                                                          // its two cut corners
      const edge = Math.min(x, w - 1 - x, y < 1 && Math.abs(x - mid) < up - 1 ? 9 : y, h - 1 - y, Math.min(x, w - 1 - x) + y - 4);
      if (edge < 1) return [120, 88, 56];
      return mix(PAPER, [190, 158, 108], Math.round(cloud(x, y, 8, seed) * 4) / 4 * 0.4 + (edge < 2 && speck(x, y) > 0.4 ? 0.35 : 0));
    }), pen = c.getContext('2d');
    lines.forEach((l, k) => write(pen, l, Math.round((w - l.length * 6 + 1) / 2), up + 5 + k * 8, 1, k && !plain ? [150, 58, 40] : INK));
    return c;
  }
  /** The tag's pointed top, `up` tall, its tip at the top: 1 on its edge (`line` thick), 2 inside it, or 0 outside. `dx` from the
   *  middle, `Y` down from the tip. */
  function pointer(dx, Y, up, line) {
    if (Y >= up) return 0;
    const half = Y + 0.5, d = Math.abs(dx + 0.5);
    return d > half ? 0 : d > half - line * 1.5 ? 1 : 2;
  }
  /** A tag like that with a heading and smaller lines under it: drawn at twice the detail (show it at half size), so the small
   *  lines are half the height of the heading and still whole pixels. `heading` and `lines` are lists of lines. */
  function fineTag(heading, lines, seed) {
    const w = Math.max(...heading.map(l => l.length * 12), ...lines.map(l => l.length * 6)) + 22, top = heading.length * 14, h = 10 + top + 6 + lines.length * 8 + 10, up = 14, c = paint(w, h + up, (x, Y) => {
      const y = Y - up, mid = w >> 1;
      const tip = pointer(x - mid, Y, up, 2);                                                                                   // pointing up at its thing
      if (tip) return tip === 1 ? [120, 88, 56] : PAPER;
      if (y < 0) return null;
      if (Math.min(x, w - 1 - x) + y < 8) return null;                                                                          // its two cut corners
      const edge = Math.min(x, w - 1 - x, y < 2 && Math.abs(x - mid) < up - 2 ? 9 : y, h - 1 - y, Math.min(x, w - 1 - x) + y - 8);
      if (edge < 2) return [120, 88, 56];
      return mix(PAPER, [190, 158, 108], Math.round(cloud(x >> 1, y >> 1, 8, seed) * 4) / 4 * 0.4 + (edge < 4 && speck(x >> 1, y >> 1) > 0.4 ? 0.35 : 0));
    }), pen = c.getContext('2d');
    heading.forEach((l, k) => write(pen, l, Math.round((w - l.length * 12 + 2) / 2), up + 9 + k * 14, 2, INK));
    lines.forEach((l, k) => write(pen, l, Math.round((w - l.length * 6 + 1) / 2), up + 11 + top + k * 8, 1, [150, 58, 40]));
    return c;
  }
  /** Words broken into lines of at most `most` letters (a word longer than that gets a line to itself). */
  function wrap(words, most) {
    const out = [];
    for (const word of words.split(' ')) { const last = out[out.length - 1]; if (last && (last + ' ' + word).length <= most) out[out.length - 1] = last + ' ' + word; else out.push(word); }
    return out;
  }
  /** A line of lettering on its own, as a picture. */
  function words(line, big, colour) {
    const c = document.createElement('canvas');
    c.width = line.length * 6 * big - big; c.height = 5 * big;
    write(c.getContext('2d'), line, 0, 0, big, colour);
    return c;
  }
  /** A sheet of the same paper to put a card on: torn all round, and pinned at the top. */
  function card(w, h, seed) {
    const c = paint(w, h, (x, y) => {
      const edge = Math.min(x, y, w - 1 - x, h - 1 - y), torn = Math.floor(cloud(x + y, x - y, 4, seed) * 2.8), cut = x + (h - 1 - y);
      if (edge < torn || cut < 9) return null;
      if (edge < torn + 1 || cut < 10) return [150, 112, 70];
      const q = mix([234, 219, 182], [198, 166, 114], Math.round(cloud(x, y, 24, seed) * 5) / 5 * 0.3 + (edge < 6 + cloud(x, y, 9, seed + 1) * 6 ? 0.28 : 0));
      return speck(x, y * 3) > 0.985 ? times(q, 0.88) : q;
    }), pen = c.getContext('2d');
    for (const x of [7, w - 11]) { pen.fillStyle = 'rgb(110, 34, 26)'; pen.fillRect(x + 1, 7, 4, 4); pen.fillStyle = 'rgb(178, 64, 48)'; pen.fillRect(x, 6, 4, 4); pen.fillStyle = 'rgb(236, 150, 128)'; pen.fillRect(x + 1, 7, 1, 1); }
    return c;
  }
  /** A notebook bird (sprites.js) as an 18-pixel square: the bird at the bottom, a dark line round it. With `shape` (a colour), only
   *  its outline, filled in that colour: a bird not found yet. Null if the bird has no sprite. */
  const hex = h => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16)), LINE = [58, 46, 36];
  function sprite(id, shape) {
    const s = window.HideSprites && HideSprites.SPRITES[id];
    if (!s) return null;
    const ink = Object.assign({}, HideSprites.INK, s.p), xs = [], ys = [];
    s.r.forEach((row, y) => [...row].forEach((ch, x) => { if (ch !== '.') { xs.push(x); ys.push(y); } }));
    const left = Math.min(...xs), top = Math.min(...ys);                                   // (in the middle of its square, whatever its shape)
    const dx = Math.floor((18 - (Math.max(...xs) - left + 1)) / 2) - left, dy = Math.floor((18 - (Math.max(...ys) - top + 1)) / 2) - top;
    const at = (x, y) => { const ch = (s.r[y - dy] || '')[x - dx]; return ch && ch !== '.' ? ch : null; };
    const near = (p, q) => Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]) < 130;
    const lost = (x, y) => [[1, 0], [-1, 0], [0, 1], [0, -1]].filter(([a, b]) => { const c = at(x + a, y + b); return near(hex(ink.e), c && c !== 'e' ? hex(ink[c]) : LINE); }).length >= 3;
    return paint(18, 18, (x, y) => {
      const ch = at(x, y);
      if (ch === 'e' && !shape && lost(x, y)) return [244, 240, 230];   // (an eye as dark as the face round it: a light one, so it's seen)
      if (ch) return shape || hex(ink[ch]);
      return at(x - 1, y) || at(x + 1, y) || at(x, y - 1) || at(x, y + 1) ? (shape || LINE) : null;
    });
  }
  /** A wax seal for how hard a bird is to see: grey for common, green for scarce, red for rare, each with a star pressed in.
   *  A rough round blob with a darker rim and a light catch at the top left. The star is drawn by hand, upright and the same in
   *  every seal, like one stamp pressed each time; `turn` (0, 1 or 2) only changes where the wax ran at the edge. */
  const STAR = ['...#...', '...#...', '#######', '.#####.', '..###..', '.##.##.', '.#...#.'];
  const WAX = { common: [[150, 148, 150], [96, 94, 100], [208, 206, 206]], scarce: [[74, 140, 82], [40, 92, 50], [150, 204, 148]], rare: [[196, 50, 42], [122, 26, 24], [240, 128, 108]] };
  function seal(kind, turn) {
    const [wax, rim, shine] = WAX[kind], N = 15, c = 7, star = (x, y) => (STAR[y - c + 3] || '')[x - c + 3] === '#';
    const edge = a => 6.6 + 0.3 * Math.sin(7 * a + turn * 2) + 0.2 * Math.sin(3 * a + 1 + turn);              // (round, a little uneven where the wax ran)
    return paint(N, N, (x, y) => {
      const dx = x - c, dy = y - c, r = Math.hypot(dx, dy), e = edge(Math.atan2(dy, dx));
      if (r > e) return null;
      if (r > e - 1.1) return rim;                                                                        // (its lip)
      if (star(x, y)) return rim;                                                                         // (pressed in)
      if (r > e - 2.1) return dx + dy < -6.5 ? shine : mix(wax, rim, 0.25);                               // (the ring inside the lip, catching the light at the top left)
      return wax;
    });
  }
  window.HidePixels = { words, card, speck, cloud, paint, mix, times, write, sheet, tag, fineTag, wrap, sprite, seal };
})();
