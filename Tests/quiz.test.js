// Tests for the bird quiz (quizPool_, quizOptions_ and quizCheck_ in docs/js/dashboard-data.js).
// Run with:   node --test

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const ctx = vm.createContext({});
for (const f of ['LifeList.gs', 'NameFixesAssistant.gs', 'docs/js/dashboard-data.js']) {
  vm.runInContext(fs.readFileSync(path.join(__dirname, '..', f), 'utf8'), ctx, { filename: f });
}
const run = e => vm.runInContext(e, ctx);
const plain = x => JSON.parse(JSON.stringify(x));
ctx.AVILIST = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'docs', 'data', 'avilist.json'), 'utf8'));
run('var CL = loadChecklist_(AVILIST)');
const sp = sci => { ctx.S = sci.toLowerCase(); return run('CL.species[CL.bySci.get(S)]'); };
const check = (typed, sci) => { ctx.QUIZ_TYPED = typed; ctx.QUIZ_SP = sp(sci); return plain(run('quizCheck_(QUIZ_TYPED, QUIZ_SP, CL)')); };   // (not "SP": LifeList.gs has a constant of that name)
// A fixed sequence instead of Math.random, so results are repeatable
const rnd = () => { let n = 0; return () => ((n = (n * 9301 + 49297) % 233280) / 233280); };

test('typed answers: exact names, other names, scientific names, any capitals or accents', () => {
  assert.deepEqual(check('Eurasian Bullfinch', 'Pyrrhula pyrrhula'), { correct: true, note: '' });
  assert.deepEqual(check('  eurasian   BULLFINCH ', 'Pyrrhula pyrrhula'), { correct: true, note: '' });
  assert.deepEqual(check('Pyrrhula pyrrhula', 'Pyrrhula pyrrhula'), { correct: true, note: '' });
  assert.deepEqual(check('Gray Heron', 'Ardea cinerea'), { correct: true, note: '' });          // grey or gray
  assert.equal(check('Grey Tinamou', 'Tinamus tao').correct, true);
  assert.equal(check('Ruppells Vulture', 'Gyps rueppelli').correct, true);                       // no accent or apostrophe needed
});

test('typed answers: a small spelling slip is forgiven, and said', () => {
  assert.deepEqual(check('Eurasian Bulfinch', 'Pyrrhula pyrrhula'), { correct: true, note: 'spelled Eurasian Bullfinch' });
  assert.equal(check('Eurasain Bullfinch', 'Pyrrhula pyrrhula').correct, true);   // two slips in 18 letters
  assert.equal(check('Eurasian Bluefinch', 'Pyrrhula pyrrhula').correct, false);  // three: too far
  assert.equal(check('Eurasian Chaffinch', 'Pyrrhula pyrrhula').correct, false);  // a different bird
  assert.equal(check('', 'Pyrrhula pyrrhula').correct, false);
});

test('typed answers: the name without its first word counts, unless another bird has that name', () => {
  assert.deepEqual(check('Bullfinch', 'Pyrrhula pyrrhula'), { correct: true, note: 'in full, Eurasian Bullfinch' });
  assert.equal(check('Kingfisher', 'Alcedo atthis').correct, true);             // Common Kingfisher
  // "Gull" alone is too short to count
  assert.equal(check('Gull', 'Larus marinus').correct, false);
});

test('multiple choice: four different names including the answer; "hard" picks the same family first', () => {
  ctx.POOL = ['Pyrrhula pyrrhula', 'Fringilla coelebs', 'Chloris chloris', 'Carduelis carduelis', 'Ardea cinerea', 'Anas platyrhynchos', 'Corvus corax']
    .map(s => sp(s));
  ctx.ANS = ctx.POOL[0];
  ctx.RND = rnd();
  const hard = plain(run('quizOptions_(ANS, POOL, "hard", RND)'));
  assert.equal(hard.length, 4);
  assert.ok(hard.some(o => o.sci === 'Pyrrhula pyrrhula'));
  assert.ok(hard.every(o => o.family === 'Fringillidae'), 'all finches: ' + hard.map(o => o.common));
  assert.equal(new Set(hard.map(o => o.common)).size, 4);
  ctx.RND = rnd();
  const easy = plain(run('quizOptions_(ANS, POOL, "easy", RND)'));
  assert.equal(easy.length, 4);
  assert.ok(easy.some(o => o.sci === 'Pyrrhula pyrrhula'));
});

test('multiple choice: with only a few lifers, it offers as many as there are', () => {
  ctx.POOL = ['Pyrrhula pyrrhula', 'Ardea cinerea'].map(s => sp(s));
  ctx.ANS = ctx.POOL[0];
  ctx.RND = rnd();
  assert.equal(plain(run('quizOptions_(ANS, POOL, "hard", RND)')).length, 2);
});

test('the quiz asks only about lifers that have a sticker', () => {
  ctx.LIF = [{ i: sp('Pyrrhula pyrrhula').i }, { i: sp('Ardea cinerea').i }];
  ctx.ST = { cdn: 'x/', none: ['Ardea cinerea'] };
  assert.deepEqual(plain(run('quizPool_(LIF, CL, ST)')).map(s => s.sci), ['Pyrrhula pyrrhula']);
});

test('typed answers: the bird\'s name in the language chosen on the page counts too', () => {
  ctx.QUIZ_SP = sp('Pyrrhula pyrrhula');
  ctx.QUIZ_OTHER = ['Bouvreuil pivoine'];
  const typed = t => { ctx.QUIZ_TYPED = t; return plain(run('quizCheck_(QUIZ_TYPED, QUIZ_SP, CL, QUIZ_OTHER)')); };
  assert.deepEqual(typed('bouvreuil pivoine'), { correct: true, note: '' });
  assert.equal(typed('Bouvreuil pivione').correct, true);            // a slip, forgiven
  assert.equal(typed('Pinson des arbres').correct, false);           // a different bird
});

test('the quiz leaderboard: best share named right first, 30 birds asked to be placed, equal results sharing a place', () => {
  const q = (code, score, birds) => ({ code, quiz: { score, birds: Array(birds).fill('x') } });
  ctx.QUIZZES = [q('A', 7, 10), q('A', 4, 5), q('E', 0, 0)];
  assert.deepEqual(plain(run('quizTotals_(QUIZZES)')), [{ code: 'A', games: 2, right: 11, asked: 15 }]);      // E has no birds, so isn't listed
  ctx.TOTALS = [['A', 5, 40, 50], ['B', 30, 210, 300], ['C', 1, 10, 10], ['D', 5, 40, 50], ['E', 10, 80, 100]].map(([code, games, right, asked]) => ({ code, games, right, asked }));
  assert.deepEqual(plain(run('quizTable_(TOTALS)')).map(r => [r.place, r.code, r.toGo]),
    [[1, 'E', 0], [2, 'A', 0], [2, 'D', 0], [4, 'B', 0], [null, 'C', 20]]);      // C's one perfect round doesn't top it; nor do B's many birds
  assert.deepEqual(plain(run('quizTable_(undefined)')), []);
});

test('all-time boards: most days won, then the better average (fewest tries, most points); Pecking Order by longest streak', () => {
  ctx.ALL = [{ code: 'A', games: 4, total: 12, wins: 2, high: 5 }, { code: 'B', games: 2, total: 4, wins: 2, high: 3 }, { code: 'C', games: 9, total: 18, wins: 0, high: 9 }, { code: 'D', games: 0, total: 0, wins: 0, high: 9 }];
  const order = g => plain(run('allTimeTable_("' + g + '", ALL)')).map(r => r.place + r.code).join(' ');
  assert.equal(order('notes'), '1B 2A 3C');                       // 2 tries each beats 3
  assert.equal(order('giss'), '1A 2B 3C');                        // 3 points each beats 2
  assert.equal(order('sizes'), '1C 1D 3A 4B');
  assert.deepEqual([45, 600, 3900, 7200, 400000].map(x => run('spentText_(' + x + ')')), ['1 min', '10 min', '1 h 5 min', '2 h', '111 h']);
});
