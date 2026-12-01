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

test('Field notes: the same bird for everyone on a day, and no bird twice before every one has had its turn', () => {
  const pool = run('notesPool_(CL, TR)');
  assert.ok(pool.length >= 300, 'a big pool of well-known birds: ' + pool.length);
  const bird = run('notesBird_');
  assert.equal(bird(pool, '2026-12-05'), bird(pool, '2026-12-05'));
  const seen = new Set();
  for (let d = 0; d < pool.length; d++) {
    const day = new Date(Date.UTC(2026, 11, 1 + d)).toISOString().slice(0, 10);
    seen.add(bird(pool, day));
  }
  assert.equal(seen.size, pool.length, 'every bird once in ' + pool.length + ' days');
});

test('Field notes: clues go from vague to telling (the picture and the name last), and every bird in the pool has at least six', () => {
  const clues = run('notesClues_'), robin = bySci('Erithacus rubecula');
  const c = clues(robin, TR.get(robin.sci), CL).map(x => x.text);
  assert.equal(clues(robin, TR.get(robin.sci), CL).map(x => x.kind).slice(-3).join(), 'family,picture,name');
  assert.match(c[0], /^Lives /);
  assert.match(c[1], /^Eats mainly /);
  assert.match(c[2], /^Weighs about \d+ g, with a wingspan of about \d+ cm\.$/);
  assert.match(c[c.length - 3], /^One of the .*\(Muscicapidae\)\.$/);
  assert.equal(c[c.length - 1], 'Its name: E _ _ _ _ _ _ _   R _ _ _ _');
  // No clue before the family gives the name away
  run('notesPool_(CL, TR)').forEach(i => {
    const sp = CL.species[i], all = clues(sp, TR.get(sp.sci), CL).map(x => x.text);
    assert.ok(all.length >= 6, sp.common + ' has ' + all.length + ' clues');
    const words = String(sp.common).toLowerCase().split(/[\s-]+/).filter(w => w.length > 3);
    all.slice(0, -3).forEach(cl => words.forEach(w => assert.ok(!cl.toLowerCase().includes(w + ' ') && !cl.toLowerCase().endsWith(w + '.'), sp.common + ': "' + cl + '" gives away "' + w + '"')));
  });
});

test('Field notes: a flightless bird says so; regions are spelled out; nests aren\'t said twice', () => {
  const clues = run('notesClues_'), ostrich = bySci('Struthio camelus'), c = clues(ostrich, TR.get(ostrich.sci), CL).map(x => x.text);
  assert.ok(c.some(x => /can't fly/.test(x)), c.join(' | '));
  const killdeer = bySci('Charadrius vociferus'), k = clues(killdeer, TR.get(killdeer.sci), CL).map(x => x.text).join(' ');
  assert.ok(!/ N America|on the ground, on the ground/.test(k), k);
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

test('Field notes: the birds to pick from narrow to the family once it\'s said, and to the regions once they are', () => {
  const clues = run('notesClues_'), fits = run('notesFits_');
  const scaup = bySci('Aythya affinis'), all = clues(scaup, TR.get(scaup.sci), CL), upTo = kind => all.slice(0, all.findIndex(c => c.kind === kind) + 1);
  const mallard = bySci('Anas platyrhynchos'), tufted = bySci('Aythya fuligula'), robin = bySci('Erithacus rubecula');
  assert.ok(fits(robin, scaup, all.slice(0, 2)), 'nothing narrowed before the regions and family');
  assert.ok(!fits(tufted, scaup, upTo('travel')), 'Tufted Duck isn\'t found in North America');
  assert.ok(fits(mallard, scaup, upTo('travel')));
  assert.ok(!fits(robin, scaup, upTo('family')) && fits(mallard, scaup, upTo('family')));
  assert.ok(fits(scaup, scaup, all), 'the answer always fits');
  // ...for every bird in the pool
  run('notesPool_(CL, TR)').forEach(i => { const sp = CL.species[i]; assert.ok(fits(sp, sp, clues(sp, TR.get(sp.sci), CL)), sp.common); });
});

test('Field notes: a wrong guess says how close it was', () => {
  const fb = run('notesFeedback_'), robin = bySci('Erithacus rubecula');
  assert.match(fb(bySci('Luscinia megarhynchos'), robin, TR), /^Right family, wrong bird\./);
  assert.match(fb(bySci('Parus major'), robin, TR), /^Right order, but a different family\./);
  assert.match(fb(bySci('Cygnus olor'), robin, TR), /^A different family\. The mystery bird is lighter\.$/);
});

test('Field notes: fewest clues first, then the quickest; the squares give nothing away', () => {
  const r = run('notesRank_')([{ code: 'a', clues: 3, seconds: 20 }, { code: 'b', clues: 2, seconds: 300 }, { code: 'c', clues: 3, seconds: 20 }]);
  assert.deepEqual(r.map(x => x.code + x.place), ['b1', 'a2', 'c2']);
  assert.equal(run('notesPattern_(3, 7, false)'), '⬜⬜🟩');
  assert.equal(run('notesPattern_(7, 7, true)'), '⬜⬜⬜⬜⬜⬜⬜ ✖');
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
