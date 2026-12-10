// Tests for the poster's layout of birds (posterLayout_ in docs/js/dashboard-data.js): whatever the number of
// birds, every name fits whole (never cut short with "…"), nothing overlaps, nothing leaves its space or covers
// the map, and no text is smaller than the paper's readable minimum. Run with:   node --test
// Names are real ones from AviList (the longest included), measured with a simple model of the font's widths.

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const ctx = vm.createContext({});
vm.runInContext(fs.readFileSync(path.join(__dirname, '..', 'docs/js/dashboard-data.js'), 'utf8'), ctx, { filename: 'dashboard-data.js' });
const layout = o => ctx.posterLayout_(o);
const wrapCount = (w, s, width) => ctx.wrapCount_(w, s, width);

// A model of Source Sans at 100 px: narrow letters narrower, capitals and m/w wider
const charW = ch => (/[iljtf.,'\-]/.test(ch) ? 28 : /[mwMW]/.test(ch) ? 80 : /[A-Z]/.test(ch) ? 62 : 52);
const measure = t => [...t].reduce((a, ch) => a + charW(ch), 0);
const nameOf = (t, sci) => Object.assign({ text: t, words: t.split(/\s+/).map(measure), space: 22 }, sci ? { sci: measure(sci) * 0.92 } : {});

// Real names: AviList's species, the longest first so every test meets them
const avilist = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'docs/data/avilist.json'), 'utf8'));
const NAMES = avilist.species.map(s => s[1]).filter(Boolean);
const SCI = new Map(avilist.species.map(s => [s[1], s[0]]));
const LONGEST = NAMES.slice().sort((a, b) => measure(b) - measure(a));
const FAMS = avilist.families.map(f => (Array.isArray(f) ? f[1] || f[0] : f.en || f.name || String(f))).filter(Boolean);

/** n birds in families of a few each (like a real trip), the longest names among them. */
function groupsOf(n, perFamily) {
  const groups = [];
  for (let k = 0; k < n; k++) {
    if (k % perFamily === 0) groups.push({ label: nameOf(String(FAMS[groups.length % FAMS.length]).toUpperCase()), items: [] });
    const t = k % 3 === 0 ? LONGEST[k % 200] : NAMES[(k * 37) % NAMES.length];
    groups[groups.length - 1].items.push(nameOf(t, SCI.get(t)));
  }
  return groups;
}

// The poster's space for birds (card units), with the route map in its top right corner
const SPACE = { W: 1088, H: 1100, inset: { w: 364, h: 424 } };
const MIN = { A4: 13.5, A3: 9.6, A2: 6.8 };            // 6.5 pt on each paper, in card units

/** Every check the layout must pass; returns a list of problems (empty when all's well). */
function problems(L, o) {
  const out = [], boxes = [], groups = o.groups, inset = o.inset;
  const inside = (b, what) => {
    if (b.x < -0.5 || b.y < -0.5 || b.x + b.w > o.W + 0.5 || b.y + b.h > o.H + 0.5) out.push(what + ' leaves the space');
    if (inset && b.x + b.w > o.W - inset.w && b.y < inset.h) out.push(what + ' covers the map');
  };
  L.heads.forEach(h => {
    const b = { x: h.x, y: h.y, w: h.w, h: h.rule - h.y };
    const label = groups[h.gi].label, fits = wrapCount(label.words, label.space, h.w * 100 / h.f) <= h.lines;
    if (!fits) out.push('heading ' + label.text + ' does not fit');
    if (h.f < o.minFont - 1e-9) out.push('heading too small');
    inside(b, 'heading ' + label.text); boxes.push([b, 'heading ' + label.text]);
  });
  L.items.forEach(it => {
    const name = groups[it.gi].items[it.k];
    const parts = [];
    if (it.sticker) parts.push({ x: it.sticker.cx - it.sticker.s / 2, y: it.sticker.cy - it.sticker.s / 2, w: it.sticker.s, h: it.sticker.s });
    if (it.dot) parts.push({ x: it.dot.cx - it.dot.r, y: it.dot.cy - it.dot.r, w: 2 * it.dot.r, h: 2 * it.dot.r });
    if (it.text) {
      const t = it.text, width = t.w * 100 / t.f;
      // Whole: no word wider than its space, and no more lines than allowed (so wrapText never adds "…")
      if (!name.words.every(w => w <= width) || wrapCount(name.words, name.space, width) > t.lines) out.push(name.text + ' is cut short');
      // The scientific name: on its own line under a big sticker, or after the name on its line in columns
      if (t.sci && t.align === 'center' && name.sci > width) out.push(name.text + '\'s scientific name is cut short');
      if (t.sci && t.align !== 'center' && measure(name.text) + 2 * name.space + name.sci > width) out.push(name.text + '\'s line is too long with its scientific name');
      if (t.f < o.minFont - 1e-9) out.push(name.text + ' is too small');
      const lines = wrapCount(name.words, name.space, width), used = Math.min(t.w, (measure(name.text) + 0) * t.f / 100);
      const x = t.align === 'center' ? t.x - t.w / 2 : t.x;
      const sciLine = t.sci && t.align === 'center' ? 1 : 0, wide = t.sci && t.align !== 'center' ? (measure(name.text) + 2 * name.space + name.sci) * t.f / 100 : used;
      parts.push({ x, y: t.y - t.f * 0.8, w: t.align === 'center' ? t.w : wide, h: t.f * 0.8 + (lines - 1 + sciLine) * t.lh + t.f * 0.25 });
    }
    const b = parts.reduce((a, p) => ({ x: Math.min(a.x, p.x), y: Math.min(a.y, p.y), w: Math.max(a.x + a.w, p.x + p.w) - Math.min(a.x, p.x), h: Math.max(a.y + a.h, p.y + p.h) - Math.min(a.y, p.y) }));
    inside(b, name.text); boxes.push([b, name.text]);
  });
  // The numbered key: each badge sits on its sticker, big enough to read; each entry's name whole, its number before it
  L.items.forEach(it => {
    if (!it.badge) return;
    const b = it.badge, st = it.sticker;
    if (b.f < o.minFont - 1e-9) out.push('number ' + b.n + ' too small');
    if (b.y - b.f * 0.8 < st.cy + st.s / 2 - 0.5) out.push('number ' + b.n + ' over its sticker');
    const w = String(b.n).length * 0.6 * b.f, nb = { x: b.cx - w / 2, y: b.y - b.f * 0.8, w, h: b.f };
    inside(nb, 'number ' + b.n); boxes.push([nb, 'number ' + b.n]);
  });
  (L.keyItems || []).forEach(e => {
    const name = groups[e.gi].items[e.k], t = e.text, width = t.w * 100 / t.f;
    if (!name.words.every(w => w <= width) || wrapCount(name.words, name.space, width) > t.lines) out.push('key: ' + name.text + ' is cut short');
    if (t.f < o.minFont - 1e-9) out.push('key: ' + name.text + ' is too small');
    const lines = wrapCount(name.words, name.space, width), used = Math.min(t.w, measure(name.text) * t.f / 100);
    const b = { x: e.numX - e.numW, y: t.y - t.f * 0.8, w: t.x + used - (e.numX - e.numW), h: t.f * 0.8 + (lines - 1) * t.lh + t.f * 0.25 };
    inside(b, 'key: ' + name.text); boxes.push([b, 'key: ' + name.text]);
  });
  // Nothing overlaps (a hair of give, for rounding)
  for (let a = 0; a < boxes.length && out.length < 5; a++) for (let b = a + 1; b < boxes.length; b++) {
    const [p, pn] = boxes[a], [q, qn] = boxes[b];
    if (p.x < q.x + q.w - 0.5 && q.x < p.x + p.w - 0.5 && p.y < q.y + q.h - 0.5 && q.y < p.y + p.h - 0.5) { out.push(pn + ' overlaps ' + qn); break; }
  }
  const total = groups.reduce((a, g) => a + g.items.length, 0);
  if (L.fits && L.items.length !== total) out.push('fits, but shows ' + L.items.length + ' of ' + total);
  if (!L.fits && L.items.length + L.more !== total) out.push('shown and "more" do not add up');
  return out;
}

for (const paper of ['A4', 'A3', 'A2']) {
  test('on ' + paper + ', from 1 bird to 900: every name whole, nothing overlapping, nothing off the page or over the map', () => {
    for (const n of [1, 2, 5, 12, 25, 42, 60, 90, 140, 225, 320, 450, 640, 900]) {
      const o = Object.assign({ groups: groupsOf(n, 4), minFont: MIN[paper], names: true }, SPACE);
      const L = layout(o);
      assert.deepEqual(problems(L, o), [], paper + ', ' + n + ' birds (' + L.mode + ')');
    }
  });
}

test('the layout suits the number: big stickers for a day out, small ones in columns for a trip, a checklist for a year', () => {
  const at = n => layout(Object.assign({ groups: groupsOf(n, 4), minFont: MIN.A3, names: true }, SPACE));
  assert.equal(at(25).mode, 'grid');
  assert.ok(at(25).size >= 48);
  assert.equal(at(140).mode, 'rows');
  assert.equal(at(450).mode, 'list');
});

test('too many to name at the readable size: as many as fit, and "…and N more" in the last place', () => {
  const o = Object.assign({ groups: groupsOf(900, 4), minFont: MIN.A4, names: true }, SPACE);
  const L = layout(o);
  assert.equal(L.fits, false);
  assert.ok(L.more > 0 && L.items.length > 100);
  assert.ok(L.moreAt && L.moreAt.y <= o.H);
  assert.deepEqual(problems(L, o), []);
  // On bigger paper, smaller type is still readable, so more of them fit
  const big = layout(Object.assign({}, o, { minFont: MIN.A2 }));
  assert.ok(big.items.length > L.items.length);
});

test('without names, stickers alone: every bird, as big as fits', () => {
  for (const n of [5, 225, 900]) {
    const o = Object.assign({ groups: groupsOf(n, 4), minFont: MIN.A3, names: false }, SPACE);
    const L = layout(o);
    assert.equal(L.items.length, n);
    assert.ok(L.items.every(it => !it.text));
    assert.deepEqual(problems(L, o), [], n + ' stickers');
  }
});

test('one group with no heading (families off): rows centred, every name whole', () => {
  const o = Object.assign({ groups: [{ label: null, items: groupsOf(30, 30)[0].items }], minFont: MIN.A3, names: true }, SPACE);
  const L = layout(o);
  assert.equal(L.heads.length, 0);
  assert.deepEqual(problems(L, o), []);
});

test('a column\'s heading never sits alone at its foot', () => {
  const o = Object.assign({ groups: groupsOf(320, 4), minFont: MIN.A3, names: true }, SPACE);
  const L = layout(o);
  L.heads.forEach(h => {
    const first = L.items.find(it => it.gi === h.gi);
    assert.ok(first, 'a heading with its birds');
    assert.ok(first.text.x - h.x < h.w, 'its first bird is in the same column');
  });
});

test('place names on a poster: eBird\'s "--" as a dash, a note in brackets dropped, up to the first comma', () => {
  const tidy = t => ctx.placeLabel_(t);
  assert.equal(tidy('Kaeng Krachan NP--stream crossings 1–3'), 'Kaeng Krachan NP – stream crossings 1–3');
  assert.equal(tidy('Western Treatment Plant (restricted access)'), 'Western Treatment Plant');
  assert.equal(tidy('Epsom, Victoria, AU'), 'Epsom');
  assert.equal(tidy('Stop (51.5012, -0.1420)'), 'Stop');
  assert.equal(tidy(''), '');
});

test('with scientific names: each fits too, under its bird or after its name, whatever the number', () => {
  for (const n of [5, 42, 140, 450]) {
    const o = Object.assign({ groups: groupsOf(n, 4), minFont: MIN.A3, names: true, sci: true }, SPACE);
    const L = layout(o);
    assert.ok(L.items.every(it => it.text.sci), n + ' birds, scientific names on');
    assert.deepEqual(problems(L, o), [], n + ' birds (' + L.mode + ')');
  }
});

test('a numbered key: stickers bigger than with names beneath, every number on its bird, every name in the key whole', () => {
  for (const [n, paper] of [[5, 'A3'], [42, 'A3'], [90, 'A4'], [120, 'A3'], [150, 'A2']]) {     // (a key takes about 90 birds on A4, 120 on A3, 150 on A2)
    const o = Object.assign({ groups: groupsOf(n, 4), minFont: MIN[paper], names: true, key: true, digitW: 56 }, SPACE);
    const L = layout(o), plain = layout(Object.assign({}, o, { key: false }));
    assert.equal(L.mode, 'key', n + ' birds');
    assert.equal(L.keyItems.length, n);
    assert.deepEqual([...L.items].map(it => it.badge.n).sort((a, b) => a - b), Array.from({ length: n }, (_, k) => k + 1), 'numbered 1 to ' + n);
    // the key's numbers match the stickers' (the same bird under each number)
    const at = new Map(L.items.map(it => [it.gi + ':' + it.k, it.badge.n]));
    assert.ok(L.keyItems.every(e => at.get(e.gi + ':' + e.k) === e.n), 'each number is the same bird in the key');
    assert.ok(L.size >= (plain.size || 0), n + ' birds: stickers at least as big as named beneath');
    assert.ok(L.keyItems.every(e => e.text.y > L.keyRule), 'the key below its rule');
    // numbered as the plate is read: each number further down its column, or in a column to the right
    const byN = [...L.items].sort((a, b) => a.badge.n - b.badge.n);
    assert.ok(byN.every((it, j) => !j || it.sticker.cy > byN[j - 1].sticker.cy || it.sticker.cx > byN[j - 1].sticker.cx), 'numbers follow on');
    assert.ok([...L.keyItems].every((e, j) => e.n === j + 1), 'the key in number order');
    assert.deepEqual(problems(L, o), [], n + ' birds, keyed');
  }
});

test('too many birds for a key at a readable size: named the usual way instead, and it says so', () => {
  const o = Object.assign({ groups: groupsOf(640, 4), minFont: MIN.A3, names: true, key: true, digitW: 56 }, SPACE);
  const L = layout(o);
  assert.equal(L.keyFallback, true);
  assert.notEqual(L.mode, 'key');
  assert.deepEqual(problems(L, o), []);
});
