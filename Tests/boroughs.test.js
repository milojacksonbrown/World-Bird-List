// London's boroughs on the Find birds map (REDESIGN.md, block 3): their own names, and outlines that fit together.
// eBird has no list for a borough, so Find birds filters London's list to the one you click: an outline with a gap
// beside its neighbour would drop the birds seen in the gap, and an overlap would count them in both.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const file = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'docs', 'data', 'regions', 'GB.json'), 'utf8'));
const boroughs = Object.entries(file.regions).filter(([, r]) => r.sub && r.in === 'GB-LND');

function inRing(ring, x, y) {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [xi, yi] = ring[i], [xj, yj] = ring[j];
    if ((yi > y) !== (yj > y) && x < (xj - xi) * (y - yi) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}
const inPolys = (polys, x, y) => polys.some(p => inRing(p[0], x, y) && !p.slice(1).some(h => inRing(h, x, y)));

test('London has its 33 boroughs, each with its own name, as parts of London', () => {
  assert.equal(boroughs.length, 33);
  const names = boroughs.map(([, r]) => r.name);
  for (const n of ['Camden', 'Westminster', 'City of London', 'Richmond upon Thames', 'Havering']) assert.ok(names.includes(n), n);
  assert.equal(new Set(names).size, 33);
  assert.equal(file.regions['GB-LND'].name, 'London');               // eBird's London is still one county
  assert.ok(!file.regions['GB-LND'].sub);
});

test('neighbouring boroughs meet with no gaps or overlaps (checked every 60 m or so, finer than a pixel at zoom 12)', () => {
  const boxes = boroughs.map(([, r]) => {
    let x0 = 180, x1 = -180, y0 = 90, y1 = -90;
    r.polys.forEach(p => p[0].forEach(([x, y]) => { x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); }));
    return { polys: r.polys, x0, x1, y0, y1 };
  });
  const X0 = Math.min(...boxes.map(b => b.x0)), X1 = Math.max(...boxes.map(b => b.x1)), Y0 = Math.min(...boxes.map(b => b.y0)), Y1 = Math.max(...boxes.map(b => b.y1));
  const dx = 0.0009, dy = 0.00055;                                    // about 60 m each way at London's latitude
  const count = (x, y) => boxes.reduce((n, b) => n + (x >= b.x0 && x <= b.x1 && y >= b.y0 && y <= b.y1 && inPolys(b.polys, x, y) ? 1 : 0), 0);
  let overlaps = 0, gaps = 0;
  for (let x = X0 + dx / 2; x < X1; x += dx) {
    for (let y = Y0 + dy / 2; y < Y1; y += dy) {
      const n = count(x, y);
      if (n > 1) overlaps++;
      // In none, but with boroughs all round it (a little way off in every direction): a gap between them, not outside London
      else if (n === 0 && [[1, 0], [-1, 0], [0, 1], [0, -1]].every(([a, b]) => count(x + a * dx * 3, y + b * dy * 3) > 0)) gaps++;
    }
  }
  assert.deepEqual({ overlaps, gaps }, { overlaps: 0, gaps: 0 });
});
