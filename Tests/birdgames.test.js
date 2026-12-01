// Tests for Field notes, Pecking Order and GISS (docs/js/birdgames.js), on the real checklist and traits.
// Run with:   node --test

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const ctx = vm.createContext({});
for (const f of ['LifeList.gs', 'NameFixesAssistant.gs', 'docs/js/dashboard-data.js', 'docs/js/birdgames.js']) {
  vm.runInContext(fs.readFileSync(path.join(__dirname, '..', f), 'utf8'), ctx, { filename: f });
}
const run = e => vm.runInContext(e, ctx);
const read = f => JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'docs/data', f), 'utf8'));
ctx.CL = run('loadChecklist_')(read('avilist.json'));
ctx.TR = run('unpackTraits_')(read('traits.json'));
const CL = ctx.CL, TR = ctx.TR;
const bySci = sci => CL.species.find(sp => sp.sci === sci);

test('Field notes: the same bird for everyone on a day (the first, the Common Kestrel), and no bird twice before every one has had its turn', () => {
  const pool = run('notesPool_(CL, TR)');
  assert.ok(pool.length >= 300, 'a big pool of well-known birds: ' + pool.length);
  const bird = (p, d) => run('notesBird_')(p, d, CL);
  assert.equal(bird(pool, '2026-12-05'), bird(pool, '2026-12-05'));
  // The first day's is chosen by hand: a bird most people know
  assert.equal(CL.species[bird(pool, '2026-12-01')].common, 'Common Kestrel');
  const seen = new Set();
  for (let d = 0; d < pool.length; d++) {
    const day = new Date(Date.UTC(2026, 11, 1 + d)).toISOString().slice(0, 10);
    seen.add(bird(pool, day));
  }
  assert.equal(seen.size, pool.length, 'every bird once in ' + pool.length + ' days');
});

test('Field notes: five hints in order (size, where, family, picture, name), for every bird in the pool, none giving the name away before its family', () => {
  const clues = run('notesClues_'), robin = bySci('Erithacus rubecula');
  const all = clues(robin, TR.get(robin.sci), CL), c = all.map(x => x.text);
  assert.equal(all.map(x => x.kind).join(), 'size,travel,family,picture,name');
  assert.match(c[0], /^A wingspan of about \d+ cm; weighs about \d+ g\.$/);
  assert.match(c[1], /found in /);
  assert.match(c[2], /^One of the .*\(Muscicapidae\)\.$/);
  assert.equal(c[4], 'Its name: E _ _ _ _ _ _ _   R _ _ _ _');
  run('notesPool_(CL, TR)').forEach(i => {
    const sp = CL.species[i], list = clues(sp, TR.get(sp.sci), CL);
    assert.ok(list.length >= 4 && list.length <= 5, sp.common + ' has ' + list.length + ' hints');
    const words = String(sp.common).toLowerCase().split(/[\s-]+/).filter(w => w.length > 3);
    list.filter(x => x.kind === 'size' || x.kind === 'travel').map(x => x.text)
      .forEach(cl => words.forEach(w => assert.ok(!cl.toLowerCase().includes(w + ' ') && !cl.toLowerCase().endsWith(w + '.'), sp.common + ': "' + cl + '" gives away "' + w + '"')));
  });
});

test('Field notes: a flightless bird says so; regions are spelled out', () => {
  const clues = run('notesClues_'), ostrich = bySci('Struthio camelus'), c = clues(ostrich, TR.get(ostrich.sci), CL).map(x => x.text);
  assert.ok(c.some(x => /can't fly/i.test(x)), c.join(' | '));
  const killdeer = bySci('Charadrius vociferus'), k = clues(killdeer, TR.get(killdeer.sci), CL).map(x => x.text).join(' ');
  assert.ok(!/ N America/.test(k) && /North America/.test(k), k);
});

test('Field notes: after the name clue, letters fill in one at a time, the same ones for everyone, until the name is whole', () => {
  const reveal = run('notesReveal_'), hidden = run('notesHidden_');
  assert.equal(reveal('Lesser Scaup', 0), 'L _ _ _ _ _   S _ _ _ _');
  assert.equal(reveal('Lesser Scaup', 3), reveal('Lesser Scaup', 3));
  assert.equal((reveal('Lesser Scaup', 3).match(/_/g) || []).length, hidden('Lesser Scaup') - 3);
  assert.equal(reveal('Lesser Scaup', hidden('Lesser Scaup')), 'L e s s e r   S c a u p');
  // Each word's first letter shows from the start, after a hyphen too
  assert.match(reveal('Black-capped Chickadee', 0), /^B _ _ _ _ - c _ _ _ _ _   C _/);
});

test('Field notes: the tree places the mystery bird from the guesses, and only birds that still fit stay (the answer always among them)', () => {
  const shared = run('notesShared_'), depth = run('notesDepth_'), still = run('notesStillFit_'), treeFits = run('notesTreeFits_');
  const scaup = bySci('Aythya affinis'), owl = bySci('Tyto alba'), mallard = bySci('Anas platyrhynchos'), tufted = bySci('Aythya fuligula');
  assert.equal(shared(owl, scaup), 0);
  assert.equal(shared(mallard, scaup), 2);                                                  // same family, different genus
  assert.equal(shared(tufted, scaup), 3);                                                   // same genus
  assert.equal(depth(scaup, [owl, mallard]), 2);
  // After Mallard: ducks, but not dabbling ducks (Anas); after Tufted Duck too: an Aythya, not the Tufted Duck
  assert.ok(treeFits(bySci('Aythya marila'), scaup, [mallard, tufted]) && !treeFits(bySci('Anas crecca'), scaup, [mallard]) && !treeFits(tufted, scaup, [tufted]));
  const n = guesses => still(CL, TR, [], scaup, guesses).length;
  assert.ok(n([]) > n([owl]) && n([owl]) > n([owl, mallard]) && n([owl, mallard]) > n([owl, mallard, tufted]), [n([]), n([owl]), n([owl, mallard]), n([owl, mallard, tufted])].join(' > '));
  // Hints narrow it too (size, where, family), and a fact the data lacks never rules a bird out
  const clues = run('notesClues_'), fits = run('notesFits_'), all = clues(scaup, TR.get(scaup.sci), CL);
  assert.ok(!fits(bySci('Erithacus rubecula'), TR.get('Erithacus rubecula'), all.slice(0, 1)), 'a robin is far lighter than a scaup');
  assert.ok(fits(bySci('Erithacus rubecula'), null, all.slice(0, 1)), 'no trait data: not ruled out');
  // For every bird in the pool, a run of guesses never rules the answer out
  const pool = run('notesPool_(CL, TR)'), tryBirds = [owl, mallard, tufted, bySci('Passer domesticus'), bySci('Corvus corax')].filter(Boolean);
  pool.slice(0, 150).forEach(i => {
    const sp = CL.species[i], g = tryBirds.filter(x => x.i !== sp.i);
    assert.ok(still(CL, TR, clues(sp, TR.get(sp.sci), CL), sp, g).includes(sp.i), sp.common);
  });
});

test('Field notes: a wrong guess says how far down the tree it goes with the mystery bird, and heavier or lighter', () => {
  const fb = run('notesFeedback_'), robin = bySci('Erithacus rubecula');
  assert.match(fb(bySci('Luscinia megarhynchos'), robin, TR), /^Same family, different genus\./);
  assert.match(fb(bySci('Parus major'), robin, TR), /^Same order, different family\./);
  assert.match(fb(bySci('Cygnus olor'), robin, TR), /^A different order\. The mystery bird is lighter\.$/);
  assert.equal(run('notesBranches_')(robin).map(b => b.latin).join(' > '), 'Aves > Passeriformes > Muscicapidae > Erithacus');
  assert.ok(Object.keys(run('NOTES_ORDER_EN_')).length === new Set(CL.species.map(sp => sp.order)).size, 'every order has a plain-English name');
});

test('Field notes: fewest tries first, then the quickest; the squares give nothing away', () => {
  const r = run('notesRank_')([{ code: 'a', clues: 3, seconds: 20 }, { code: 'b', clues: 2, seconds: 300 }, { code: 'c', clues: 3, seconds: 20 }]);
  assert.deepEqual(r.map(x => x.code + x.place), ['b1', 'a2', 'c2']);
  assert.equal(run('notesPattern_')(['g', 'h', 'g'], false), '⬜🟨⬜🟩');
  assert.equal(run('notesPattern_')(['g', 'g'], true), '⬜⬜ ✖');
});

test('Pecking Order: two birds of different families that differ, the pairs closer as the streak grows', () => {
  const pool = run('sizesPool_(CL, TR)'), round = run('sizesRound_'), rnd = run('gamesSeed_')('sizes test');
  for (const streak of [0, 4, 8, 15]) {
    for (let k = 0; k < 200; k++) {
      const r = round(pool, TR, CL, streak, rnd);
      assert.ok(r, 'a round at streak ' + streak);
      const [va, vb] = r.values;
      assert.notEqual(CL.species[r.a].family, CL.species[r.b].family);
      assert.equal(r.answer, vb > va ? 1 : 0);
      if (r.measure.key !== 'clutchMax') {
        const ratio = Math.max(va, vb) / Math.min(va, vb);
        if (streak < 3) assert.ok(ratio >= 2, 'easy at first: ' + ratio);
        if (streak >= 10) assert.ok(ratio < 2, 'close later on: ' + ratio);
      }
    }
  }
  const measures = new Set(Array.from({ length: 300 }, () => round(pool, TR, CL, 5, rnd).measure.key));
  assert.deepEqual([...measures].sort(), ['beak', 'clutchMax', 'mass', 'tail', 'wingspan']);
});

test('Pecking Order: best streaks ranked, longest first', () => {
  assert.deepEqual(run('sizesRank_')([{ code: 'a', best: 4 }, { code: 'b', best: 9 }, { code: 'c', best: 4 }]).map(x => x.code + x.place), ['b1', 'a2', 'c2']);
});

test('GISS: ten different birds, each with four names from four families, the right one among them', () => {
  const pool = run('sizesPool_(CL, TR)'), r = run('silhouetteRound_')(pool, CL, 10, run('gamesSeed_')('shapes'));
  assert.equal(new Set(r.birds).size, 10);
  r.birds.forEach((b, k) => {
    assert.equal(r.options[k].length, 4);
    assert.ok(r.options[k].includes(b));
    assert.equal(new Set(r.options[k].map(i => CL.species[i].family)).size, 4);
  });
});

test('weights read naturally', () => {
  const g = run('gamesGrams_');
  assert.equal(g(8.36), '8.4 g');
  assert.equal(g(17.7), '18 g');
  assert.equal(g(820), '820 g');
  assert.equal(g(10600), '10.6 kg');
});
