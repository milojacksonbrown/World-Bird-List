  // ===== Part: Field notes, Pecking Order and GISS, in Test yourself. (docs/js/app/66-games.js) =====
  // The rules and the clues are in docs/js/birdgames.js; this part draws the games and keeps your progress in this
  // browser. Field notes is daily, the same bird for everyone, with a streak and a board with friends (fewest clues);
  // Pecking Order keeps your best streak (and your friends' best, on a board); GISS keeps your best round.
  const NOTES_KEY = 'lifelist.notesDays', NOTES_STREAK_KEY = 'lifelist.notesStreak', SIZES_KEY = 'lifelist.sizes', SHAPES_KEY = 'lifelist.silhouettes';
  const hasSticker = sp => !!stickerFor_(sp, stickers);
  let notesPool = null, sizesPool = null, knownPool = null;
  let notesBefore = null, knownBefore = null;          // the daily games' birds as they were before GAMES_SPREAD_FROM (birdgames.js)
  // The best-known birds in order (tools/build-known.js): fetched once; null if it couldn't be had, and asked for again next time
  let knownLoading = null;
  function loadKnown() {
    knownLoading = knownLoading || fetch('data/known.json').then(r => (r.ok ? r.json() : null)).catch(() => null)
      .then(k => { if (k && Array.isArray(k.species)) return k.species; knownLoading = null; return null; });
    return knownLoading;
  }

  /** The trait data and the pools of birds the games draw from (fetched once). false if the traits couldn't be had. */
  // How the bird families are related (the Open Tree of Life), for Field notes and the bird wheel: fetched once
  let treeIdx = null, treeLoading = null;
  function loadTree() {
    treeLoading = treeLoading || fetch('data/tree.json').then(r => (r.ok ? r.json() : null)).catch(() => null)
      .then(t => { treeIdx = t && t.tree ? treeIndex_(t.tree) : null; return treeIdx; });
    return treeLoading;
  }
  async function gamesReady() {
    const [known] = await Promise.all([loadKnown(), loadTraits(), loadTree()]);
    if (!traits || !traits.size || !known) return false;         // (without the list, today's birds wouldn't be everyone's)
    notesPool = notesPool || notesPool_(checklist, traits, hasSticker, known);
    notesBefore = notesBefore || notesPool_(checklist, traits, hasSticker);
    knownBefore = knownBefore || gamesKnown_(checklist, 400, hasSticker);
    sizesPool = sizesPool || sizesPool_(checklist, traits, hasSticker, known);
    knownPool = knownPool || gamesKnown_(checklist, 400, hasSticker, known);
    return true;
  }
  const gamePic = (sp, size, cls, alt) => {
    const st = stickerFor_(sp, stickers);
    return st ? '<img decoding="sync" class="' + (cls || '') + '" src="' + esc(st.full) + '" alt="' + esc(alt || '') + '" width="' + size + '" height="' + size + '">' : birdIcon(sp.sci, sp.family, sp.order, size);
  };
  const gameLink = sp => '<button type="button" class="text-button bird-link" data-sci="' + esc(sp.sci) + '">' + esc(sp.common) + '</button>';
  const gamesNoData = '<p class="ai-note">The bird data these games need couldn\'t be fetched just now. Try again in a moment.</p>';

  /** A board of friends' results: rows of { code, place, … }, with what to show for each. */
  function gamesBoard(title, list, cells, empty) {
    const mine = readStore(SHARE_KEY, null), friends = readStore(FRIENDS_KEY, []);
    const who = code => code === mine.code ? { name: 'You', you: true } : (friends.find(x => x.code === code) || { name: 'A friend' });
    return '<h3>' + esc(title) + '</h3>' + (list && list.length
      ? '<ol class="fly-board-list">' + list.map(r => {
          const w = who(r.code), look = w.you ? lookOf({ you: true }) : (readFriend(r.code) ? lookOf(readFriend(r.code)) : null);
          return '<li class="' + (w.you ? 'you' : '') + '"><span class="fly-place">' + num(r.place) + '</span>' + (look ? avatar(look, 26, w.name) : '') +
            '<span class="fly-who">' + esc(w.name) + '</span>' + cells(r) + '</li>';
        }).join('') + '</ol>'
      : '<p class="ai-note">' + esc(empty) + '</p>');
  }
  /** Who's on a board: you and your friends (null, with a note in each box, if you don't share or have no friends yet). */
  function gamesCodes(boxes, game) {
    const mine = readStore(SHARE_KEY, null), friends = readStore(FRIENDS_KEY, []);
    if (mine && friends.length) return friends.map(x => x.code).concat([mine.code]).slice(0, 50);
    boxes.forEach(b => { b.hidden = false; b.innerHTML = '<p class="ai-note">' + (mine ? 'Add a friend in Friends and you\'ll see how you both did at ' + game + '.' : 'Share your list in Friends and your ' + game + ' results go on a board with your friends\'.') + '</p>'; });
    return null;
  }

  // ---------- All time: every day you and your friends have played, added up ----------
  /** Lyrebird's totals for one game (null if it couldn't be asked). */
  async function allTimeTotals(game, codes) {
    try {
      const reply = await askLyrebird({ action: 'share', op: 'totals', game, day: isoDay_(new Date()), codes });
      return reply && reply.ok && Array.isArray(reply.results) ? reply.results : null;
    } catch (e) { return null; }
  }
  const countOf = (n, one, many) => num(n) + ' ' + (n === 1 ? one : many);
  const tenth = n => (Math.round(n * 10) / 10).toLocaleString('en-GB');
  // What each game says about someone's days: how many, how well on average, and the time they've spent
  const ALL_TIME_LINE = {
    flyway: r => countOf(r.games, 'board', 'boards') + ' · ' + flywayHintsText_(Math.round(r.total / r.games)) + ' each · ' + spentText_(r.seconds) + ' in all',
    notes: r => countOf(r.games, 'bird', 'birds') + ' · ' + tenth(r.total / r.games) + ' tries each · ' + spentText_(r.seconds) + ' in all',
    giss: r => countOf(r.games, 'day', 'days') + ' · ' + tenth(r.total / r.games) + ' / 30 each · ' + spentText_(r.seconds) + ' in all',
    sizes: r => (r.games ? countOf(r.games, 'day', 'days') + ' · ' + tenth(r.total / r.games) + ' on average · ' + countOf(r.wins, 'win', 'wins') : ''),
  };
  /** The all-time board under a game's today board ('' if it couldn't be had, so today's still shows on its own). */
  async function allTimeBoard(game, codes) {
    const totals = await allTimeTotals(game, codes), list = totals && allTimeTable_(game, totals);
    if (!list || !list.length) return '';
    return '<div class="all-time">' + gamesBoard(game === 'sizes' ? 'Longest streaks ever' : 'All time', list,
      r => '<span class="fly-hint-count">' + (game === 'sizes' ? num(r.high) + ' in a row' : countOf(r.wins, 'win', 'wins')) + '</span><span class="fly-time"></span>' +
        (ALL_TIME_LINE[game](r) ? '<span class="fly-legacy">' + esc(ALL_TIME_LINE[game](r)) + '</span>' : ''), '') +
      (game === 'sizes' ? '' : '<p class="ai-note">Most days won first, then the better average. A day counts as won once it\'s over, if two or more of you played.</p>') + '</div>';
  }

  // ---------- Field notes: one mystery bird a day (or, any time, one from your own list) ----------
  // Guess the bird: each guess goes on the tree of birds beside it (order, family, genus), so every guess narrows it
  // down. Five hints can be taken (size, where it's found, family, picture, then the letters of its name). Every guess
  // and every hint is a try; fewest tries wins. Two ways to play: today's bird, the same for everyone (with a streak and
  // a board with friends), or a bird from your own lifers, as often as you like (nothing kept or sent).
  const NOTES_MODE_KEY = 'lifelist.notesMode', NOTES_MINE_KEY = 'lifelist.notesMine';

  // ---------- The clock for Field notes and GISS: only while the game is on screen (as Flyway's) ----------
  // Each counts the seconds its game has been in front of you (active), pausing whenever it isn't: another tab,
  // game or section, another app, the phone put down. (They used to count from the game's first opening, so a look
  // in the morning and an answer in the evening said "750 min".) runFrom is when the clock last started; it's
  // never saved, so a game picked up again later starts its clock from then.
  /** Adds the time since the clock last started to the game's total, keeping it running. */
  function clockBank(g) {
    if (!g || g.runFrom === null || g.runFrom === undefined) return;
    const now = Date.now();
    g.active = (g.active || 0) + Math.max(0, (now - g.runFrom) / 1000);
    g.runFrom = now;
  }
  /** Starts or pauses a game's clock to match whether it's on screen; a pause is saved. */
  function clockMatch(g, onScreen, save) {
    if (!g) return;
    const run = !g.done && onScreen;
    if (run && (g.runFrom === null || g.runFrom === undefined)) g.runFrom = Date.now();
    else if (run) clockBank(g);           // (added up every tick, so a phone's clock changing, e.g. a new time zone, costs two seconds at most)
    else if (g.runFrom !== null && g.runFrom !== undefined) { clockBank(g); g.runFrom = null; save(); }
  }
  /** Pauses a game's clock and saves its time, before another game takes its place (a switch of mode or round). */
  function clockStop(g, save) {
    if (!g || g.runFrom === null || g.runFrom === undefined) return;
    clockBank(g); g.runFrom = null; save();
  }
  /** The seconds a game has been played for, now (at least one). */
  const clockSeconds = g => { clockBank(g); return Math.max(1, Math.round(g.active || 0)); };
  /** Whether a game's panel is in front of you: Test yourself open on its tab, the page showing. */
  const gameOnScreen = id => !document.hidden && !!$(id) && !$(id).hidden && !!$('#quiz-plate').offsetParent;
  function gameClocksTick() {
    if (notes) clockMatch(notes, gameOnScreen('#games-notes'), notesSave);
    if (shapes && shapes.daily) clockMatch(shapes, gameOnScreen('#games-shapes'), gissSave);
  }
  document.addEventListener('visibilitychange', gameClocksTick);
  setInterval(gameClocksTick, 2000);                                // (leaving the tab or section is noticed within a couple of seconds)
  // The rules a saved game was played under: one saved under others starts again (unless it's finished).
  // 2: clues reordered (1 December 2026); 3: the tree, with five hints (also 1 December 2026)
  const NOTES_CLUES_V = 3;
  let notesMode = flyRead(NOTES_MODE_KEY) === 'mine' ? 'mine' : 'daily';
  // { v, day, i, mine, hints (taken), letters (of the name, after the last hint), guesses: [species number], log ('h' a hint, 'g' a wrong guess),
  //   started, done, gaveUp, seconds, sent }
  let notes = null;
  const notesTries = () => notes.guesses.length + notes.hints + (notes.letters || 0) + (notes.done && !notes.gaveUp ? 1 : 0);
  const notesToday = () => isoDay_(new Date());
  const notesKeep = () => ({ v: NOTES_CLUES_V, i: notes.i, hints: notes.hints, letters: notes.letters || 0, guesses: notes.guesses, log: notes.log,
    started: notes.started, done: notes.done, gaveUp: !!notes.gaveUp, seconds: notes.seconds, active: notes.active || 0, revealed: notes.revealed || 0 });
  function notesSave() {
    if (notes.mine) { flyWrite(NOTES_MINE_KEY, notesKeep()); return; }
    const days = flyRead(NOTES_KEY) || {};
    days[notes.day] = Object.assign(notesKeep(), { sent: !!notes.sent });
    Object.keys(days).sort().slice(0, -366).forEach(k => delete days[k]);      // a year's worth, for Earlier birds
    flyWrite(NOTES_KEY, days);
  }
  const notesFresh = (i, more) => Object.assign({ v: NOTES_CLUES_V, day: notesToday(), i, hints: 0, letters: 0, guesses: [], log: [], started: Date.now(), done: false, seconds: 0, sent: false }, more);
  /** Your lifers that make a good mystery bird: with a sticker, and a weight for the size hint. */
  const notesMinePool = () => quizPool_(current.d.lifers, checklist, stickers).filter(sp => { const t = traits.get(sp.sci); return t && t.mass; }).map(sp => sp.i);
  /** Starts (or picks up) a game. day: an earlier day's bird, from Earlier birds (it never goes on today's board or your streak). */
  async function notesStart(fresh, earlier) {
    if (!(await gamesReady())) return null;
    clockStop(notes, notesSave);                                 // the game being left keeps the time it was played
    if (notesMode === 'mine' && !earlier) {
      const pool = notesMinePool(), kept = flyRead(NOTES_MINE_KEY), saved = kept && kept.v === NOTES_CLUES_V ? kept : null;
      if (pool.length >= 5) {
        // The game you left, if it's unfinished; else a new bird (not the one just played)
        const resume = !fresh && saved && !saved.done && pool.includes(saved.i);
        const i = resume ? saved.i : pool.filter(x => !saved || x !== saved.i)[Math.floor(Math.random() * (pool.length - 1))];
        notes = resume ? Object.assign({ mine: true, day: notesToday() }, saved) : notesFresh(i, { mine: true });
        notes.all = notesClues_(checklist.species[notes.i], traits.get(checklist.species[notes.i].sci), checklist);
        notesSave();
        return notes;
      }
      notesMode = 'daily';                                       // too few of your own birds yet: today's bird instead
    }
    const day = earlier || notesToday(), kept = (flyRead(NOTES_KEY) || {})[day], past = day !== notesToday();
    // (an earlier day you finished keeps the bird you had, whatever the list of birds says now)
    const i = past && kept && kept.done && checklist.species[kept.i] ? kept.i : notesDaily_(notesPool, day, checklist, notesBefore);
    // A game saved under other rules starts again; a finished one is kept (its result may be on the board)
    const saved = kept && kept.i === i && (kept.v === NOTES_CLUES_V || kept.done) ? kept : null;
    notes = Object.assign(notesFresh(i), saved || {}, { day, past });
    if (!Array.isArray(notes.guesses) || notes.guesses.some(g => typeof g !== 'number')) notes.guesses = [];   // (an old finished game's guesses)
    notes.log = notes.log || [];
    notes.all = notesClues_(checklist.species[i], traits.get(checklist.species[i].sci), checklist);
    if (!past || saved) notesSave();                             // (an earlier bird only looked at isn't "started")
    return notes;
  }
  // Every earlier day's bird, to play any time, as Flyway's Earlier boards: named once you've finished it
  let notesArchiveOpen = false;
  $('#notes-game').addEventListener('toggle', e => { if (e.target.classList && e.target.classList.contains('fly-archive')) notesArchiveOpen = e.target.open; }, true);
  function notesArchive() {
    const days = flywayArchive_(NOTES_FIRST, notesToday()), mine = flyRead(NOTES_KEY) || {};
    if (!days.length || notes.mine) return '';
    return '<details class="fly-archive"' + (notes.past || notesArchiveOpen ? ' open' : '') + '><summary>Earlier birds <span class="ai-note">' + num(days.length) + '</span></summary><ul>' +
      days.map(d => {
        const r = mine[d], sp = r && r.done && checklist.species[r.i];
        return '<li><button type="button" class="text-button' + (d === notes.day ? ' on' : '') + '" data-notes-day="' + d + '">' +
          esc(new Date(d + 'T12:00:00').toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' })) + '</button>' +
          (sp ? ' <span class="ai-note">' + (r.gaveUp ? '' : '<span class="fly-tick" aria-label="named">✓</span> ') + esc(sp.common) + '</span>'
            : r && ((r.guesses || []).length || r.hints) ? ' <span class="ai-note">started</span>' : '') + '</li>';
      }).join('') + '</ul></details>';
  }

  /** The name hint as letter tiles, word by word with a clear gap between words, and how many words there are. */
  function notesNameTiles(name, shown) {
    const words = notesReveal_(name, shown).split('   ');
    const said = words.map(w => w.split(' ').map(ch => (ch === '_' ? 'blank' : ch)).join(' ')).join(', then ');
    return 'Its name' + (words.length > 1 ? ' <span class="notes-word-count">(' + words.length + ' words)</span>' : '') + ':' +
      '<span class="notes-name-tiles" role="img" aria-label="' + esc(words.length + (words.length === 1 ? ' word: ' : ' words: ') + said) + '">' +
      words.map(w => '<span class="notes-word">' + w.split(' ').map(ch =>
        ch === '-' ? '<span class="notes-hyphen">-</span>' : '<span class="notes-tile' + (ch === '_' ? ' blank' : '') + '">' + (ch === '_' ? '' : esc(ch)) + '</span>').join('') + '</span>').join('') + '</span>';
  }

  /** The hints taken so far, and the birds that still fit them and the guesses. */
  const notesShown = () => notes.all.slice(0, notes.done ? notes.all.length : notes.hints);
  function notesFitList() {
    const answer = checklist.species[notes.i], guesses = notes.guesses.map(g => checklist.species[g]);
    return notesCandidates(notesStillFit_(checklist, traits, notes.all.slice(0, notes.hints), answer, guesses, treeIdx));
  }

  /** What a wrong guess says: from the real tree when it's loaded, else from the checklist's order, family and genus. */
  const notesSay = (g, sp) => (treeIdx && treeIdx.tip.has(sp.family) && treeIdx.tip.has(g.family) ? notesTreeFeedback_(treeIdx, g, sp, traits) : notesFeedback_(g, sp, traits));
  let notesOrderOf = null;                                       // family -> its order, for where an order's branch begins
  /**
   * The tree, growing upwards: roots ("all birds") at the bottom; the trunk is the mystery bird's line of ancestors
   * (from the real family tree), green as far as the guesses have placed it, then dashed up to the "?"; each wrong
   * guess grows a branch off the trunk where it parts from the mystery bird (low for a distant bird, high for a close
   * one), red, or orange if it's close; the order, family and genus are named on the trunk once known.
   */
  function notesTree(sp) {
    const guesses = notes.guesses.map(g => checklist.species[g]), latest = notes.guesses[notes.guesses.length - 1];
    const familyHint = notes.all.slice(0, notes.hints).some(c => c.kind === 'family');
    const useTree = !!(treeIdx && treeIdx.tip.has(sp.family) && guesses.every(g => treeIdx.tip.has(g.family)));
    // The line: positions 0 (all birds) to top (its family), then its genus (top + 1)
    const line = useTree ? treeLineage_(treeIdx, sp.family) : [0, 1, 2];
    const top = line.length - 1;
    const split = g => useTree ? notesSplit_(treeIdx, g, sp) : (() => { const l = notesShared_(g, sp); return { at: l === 3 ? top + 1 : l === 2 ? top : l === 1 ? 1 : 0, kind: l === 3 ? 'genus' : l === 2 ? 'family' : l === 1 ? 'near' : 'far' }; })();
    const known = notes.done ? top + 1 : Math.max(familyHint ? top : 0, ...guesses.map(g => split(g).at), 0);
    // Where its order's branch begins: the lowest point on the line with only its order's families above it
    if (!notesOrderOf) { notesOrderOf = new Map(); checklist.species.forEach(x => notesOrderOf.set(x.family, x.order)); }
    const orderAt = useTree ? line.findIndex(n => treeIdx.tips[n].every(f => notesOrderOf.get(f) === sp.order)) : 1;
    const label = at => at === top + 1 ? 'Genus <i>' + esc(notesGenus_(sp)) + '</i>'
      : at === top ? 'Family · ' + esc(sp.familyEn || sp.family) + ' <i>' + esc(sp.family) + '</i>'
      : at === orderAt ? 'Order · ' + esc(((NOTES_ORDER_EN_[sp.order] || sp.order).charAt(0).toUpperCase() + (NOTES_ORDER_EN_[sp.order] || sp.order).slice(1))) + ' <i>' + esc(sp.order) + '</i>' : '';
    // The heights shown: the ground, each branching, and the order, family and genus once they're known
    const at = new Set([0]);
    guesses.forEach(g => at.add(split(g).at));
    if (orderAt >= 0 && orderAt <= known) at.add(orderAt);
    if (known >= top) at.add(top);
    if (known >= top + 1) at.add(top + 1);
    const rows = [...at].filter(a => a <= known).sort((a, b) => b - a);
    const fit = notes.done ? 0 : notesFitList().length;
    const leaf = (g, side) => {
      const k = split(g).kind, why = notesSay(g, sp);
      const limb = side === 'right' ? 'M0 26 C 18 26, 14 8, 34 8' : 'M34 26 C 16 26, 20 8, 0 8';
      return '<div class="gtree-leaf ' + (k === 'far' ? 'far' : 'near') + (g.i === latest && !notes.done ? ' latest' : '') + '">' +
        '<svg class="gtree-limb" viewBox="0 0 34 30" aria-hidden="true"><path d="' + limb + '"/></svg>' +
        '<span class="gtree-pill">' + birdIcon(g.sci, g.family, g.order, 22) + '<span><span class="gtree-name">' + esc(g.common) + '</span><span class="gtree-why">' + esc(why) + '</span></span></span></div>';
    };
    const body = rows.map((a, r) => {
      const off = guesses.filter(g => split(g).at === a), side = r % 2 ? 'left' : 'right', other = side === 'left' ? 'right' : 'left';
      const lab = a ? label(a) : '';
      const leaves = off.map(g => leaf(g, side)).join('');
      const sides = { [side]: leaves, [other]: lab ? '<span class="gtree-label">' + lab + '</span>' : '' };
      return '<div class="gtree-row' + (off.length ? ' branching' : '') + '"><div class="gtree-side left">' + sides.left + '</div><div class="gtree-trunk"><span class="gtree-knot"></span></div>' +
        '<div class="gtree-side right">' + sides.right + '</div></div>';
    }).join('');
    const crown = notes.done
      ? '<div class="gtree-crown found">' + gamePic(sp, 72, 'gtree-bird', sp.common) + '<span class="gtree-label found">' + esc(sp.common) + ' <i>' + esc(sp.sci) + '</i></span></div>'
      : '<div class="gtree-crown">' +
        // Once you've reached its family, its picture, blurred (its colours, not its shape: everyone knows a parrot's
        // shape), less blurred once you've reached its genus (free: earned by getting close, so the last guesses aren't blind)
        (known >= top ? '<span class="gtree-shadow ' + (known > top ? 'genus' : 'family') + '" title="' + (known > top ? 'You\'ve found its genus' : 'You\'ve found its family') + '">' +
          gamePic(sp, 96, 'gtree-shadow-pic', known > top ? 'The mystery bird, a little blurred' : 'The mystery bird, very blurred') + '</span>' : '') +
        '<span class="gtree-mystery"><strong>?</strong> ' + (fit <= 1 ? 'only one bird fits' : '<strong>' + num(fit) + '</strong> birds still fit') + '</span>' +
        (known >= top ? '<span class="gtree-shadow-note">' + (known > top ? 'Genus found: a little clearer' : 'Family found: a blurry clue') + '</span>' : '') + '</div>';
    return '<div class="gtree' + (notes.done && !notes.gaveUp ? ' complete' : '') + '" role="img" aria-label="' + esc('The tree so far: ' + (guesses.length ? guesses.map(g => g.common + ', ' + notesSay(g, sp).split('. ')[0].toLowerCase()).join('; ') : 'no guesses yet')) + '">' +
      crown + (notes.done ? '' : '<div class="gtree-unknown" aria-hidden="true"></div>') + body +
      '<div class="gtree-ground"><span>All birds</span></div></div>' +
      '<p class="ntree-key"><span class="on">the mystery bird\'s line</span><span class="close">close: a neighbouring family, or the same family or genus</span><span class="wrong">a more distant branch</span></p>';
  }

  let notesLastKind = '';                                       // how close the last guess was ('near' or 'far'), for its result's colour
  /** The status strip: birds still fit, the furthest the tree's got (order, family or genus), and the tries so far. */
  function notesStatus(sp) {
    const guesses = notes.guesses.map(g => checklist.species[g]), familyHint = notes.all.slice(0, notes.hints).some(c => c.kind === 'family');
    const useTree = !!(treeIdx && treeIdx.tip.has(sp.family) && guesses.every(g => treeIdx.tip.has(g.family)));
    const top = useTree ? treeLineage_(treeIdx, sp.family).length - 1 : 2;
    const known = Math.max(familyHint ? top : 0, ...guesses.map(g => (useTree ? notesSplit_(treeIdx, g, sp).at : notesShared_(g, sp) === 3 ? top + 1 : notesShared_(g, sp) === 2 ? top : notesShared_(g, sp))), 0);
    const where = known > top ? 'Genus ' + notesGenus_(sp) : known === top ? (sp.familyEn || sp.family).split(/,| and /)[0] : guesses.some(g => g.order === sp.order) ? (NOTES_ORDER_EN_[sp.order] || sp.order) : '';
    const fit = notesFitList().length, tries = notesTries();
    return (fit <= 1 ? 'one bird fits' : '<strong>' + num(fit) + '</strong> still fit') + (where ? ' · ' + esc(where.charAt(0).toUpperCase() + where.slice(1)) : '') + ' · ' + (tries === 1 ? '1 try' : num(tries) + ' tries');
  }

  async function renderNotes(say) {
    const box = $('#notes-game');
    if (!current) return;
    if (!notes || !!notes.mine !== (notesMode === 'mine') || (!notes.mine && !notes.past && notes.day !== notesToday())) await notesStart();
    if (!notes) { box.innerHTML = gamesNoData; return; }
    const sp = checklist.species[notes.i], streak = flyRead(NOTES_STREAK_KEY);
    const date = new Date(notes.day + 'T12:00:00').toLocaleDateString('en-GB', { day: 'numeric', month: 'long' });
    // The hints taken: words; the picture, the bird's sticker; the name, with the letters shown so far (all of it once done)
    const hintText = c => c.kind === 'picture' ? gamePic(sp, 120, 'notes-clue-pic', 'The mystery bird') + '<span class="visually-hidden">' + esc(c.text) + '</span>'
      : c.kind === 'name' ? notesNameTiles(sp.common, notes.done ? notesHidden_(sp.common) : notes.letters || 0) : esc(c.text);
    const shown = notesShown();
    const hints = shown.length ? '<h3 class="notes-sub">Hints</h3><ol class="notes-clues">' + shown.map((c, k) =>
      '<li class="notes-' + c.kind + (k >= notes.hints ? ' extra' : '') + (k === notes.hints - 1 && !notes.done ? ' latest' : '') + '">' + hintText(c) + '</li>').join('') + '</ol>' : '';
    const tries = notesTries(), triesSaid = n => n === 1 ? '1 try' : num(n) + ' tries';
    let body;
    if (notes.done) {
      const pattern = notesPattern_(notes.log, notes.gaveUp);
      const how = notes.guesses.length + (notes.guesses.length === 1 ? ' wrong guess' : ' wrong guesses') + ', ' + (notes.hints + (notes.letters || 0)) + (notes.hints + (notes.letters || 0) === 1 ? ' hint' : ' hints');
      const text = 'Life List Field notes, ' + date + ': ' + pattern + (notes.gaveUp ? '' : ' (' + triesSaid(tries) + ')');
      body = '<div class="notes-answer">' + gamePic(sp, 140, 'notes-pic', sp.common) +
        '<p class="notes-was">' + (notes.gaveUp ? 'It was the ' : 'Yes: the ') + gameLink(sp) + '.</p>' +
        '<p>' + (notes.gaveUp ? (notes.mine || notes.past ? 'Try another one.' : 'Better luck tomorrow.') : 'Got it in ' + triesSaid(tries) + ' (' + how + '), in ' + flyTime(notes.seconds) + '.') + '</p>' +
        '<p class="fly-pattern">' + pattern + '</p>' +
        (notes.past ? '<p class="ai-note">An earlier bird: it doesn\'t count towards your streak or the boards with friends.</p>' : '') +
        (!notes.mine && !notes.past && streak && streak.last === notes.day ? '<p>' + num(streak.streak) + ' day' + (streak.streak === 1 ? '' : 's') + ' in a row. A new bird tomorrow.</p>' : '') +
        (notes.mine ? '<p><button type="button" class="button primary" data-notes="another">Another of your birds</button></p>'
          : '<p><button type="button" class="button" data-notes="copy" data-text="' + esc(text) + '">Copy your result</button> <span class="notes-copied ai-note" aria-live="polite"></span></p>') + '</div>';
    } else {
      const left = notes.all.length - notes.hints, lettersLeft = notesHidden_(sp.common) - (notes.letters || 0);
      body = '<form class="notes-form quiz-typed" autocomplete="off"><label for="notes-input" class="visually-hidden">Your guess: the bird\'s name</label>' +
        '<div class="notes-pick"><input id="notes-input" type="text" maxlength="80" placeholder="Start typing a bird, e.g. Mallard" role="combobox" aria-expanded="false" aria-controls="notes-suggest" aria-autocomplete="list">' +
        '<ul id="notes-suggest" class="bird-find-results notes-suggest" role="listbox" aria-label="Birds to guess" hidden></ul></div>' +
        '<button type="submit" class="button primary">Guess</button></form>' +
        '<p class="notes-actions">' + (left > 0 ? '<button type="button" class="button" data-notes="hint">Take a hint <span class="notes-left">(' + left + ' left)</span></button> '
          : lettersLeft > 0 ? '<button type="button" class="button" data-notes="hint">Show a letter</button> ' : '') +
        (notes.giveUpAsk
          ? '<span class="fly-giveup-ask">Show the answer? <button type="button" class="button small" data-notes="giveup-yes">Yes</button> <button type="button" class="button small" data-notes="giveup-no">No</button></span>'
          : '<button type="button" class="text-button" data-notes="giveup">I give up</button>') + '</p>' +
        '<p class="notes-tries">' + triesSaid(tries) + ' so far</p>';
    }
    const enoughMine = notesMinePool().length >= 5;
    const modes = '<fieldset class="quiz-choice notes-modes"><legend class="visually-hidden">Which bird</legend>' +
      '<label><input type="radio" name="notes-mode" value="daily"' + (notes.mine ? '' : ' checked') + '> Today\'s bird <span class="quiz-optional">(everyone\'s)</span></label>' +
      '<label><input type="radio" name="notes-mode" value="mine"' + (notes.mine ? ' checked' : '') + (enoughMine ? '' : ' disabled') + '> From your list <span class="quiz-optional">(any time)</span></label></fieldset>';
    box.innerHTML = modes + '<p class="notes-head"><strong>Field notes</strong> · ' + (notes.mine ? 'one of your birds' : esc(date)) + '</p>' +
      (notes.past ? '<p class="fly-past">An earlier bird · <button type="button" class="text-button" data-notes="today">Back to today\'s</button></p>' : '') +
      '<p class="caption notes-intro">Name the mystery bird in as few tries as you can. Each wrong guess branches off its family tree, and the higher the branch, the closer you are. Hints help, but they count as tries too.</p>' +
      // (on a phone, a strip pinned at the top: how many birds still fit, what's known, the tries so far)
      (notes.done ? '' : '<p class="notes-status" aria-hidden="true"><strong>?</strong> ' + notesStatus(sp) + '</p>') +
      notesTree(sp) + hints +
      // The guess box, its buttons, and what the last guess said: together, and on a phone fixed to the bottom of the
      // screen, so a guess never needs a scroll; the result pops up just above the box, coloured as the tree is
      '<div class="notes-bar' + (notes.done ? ' done' : '') + '"><p class="notes-say' + (say && notesLastKind ? ' ' + notesLastKind + ' fresh' : say ? ' fresh' : '') + '" aria-live="polite">' + (say || '') + '</p>' + body + '</div>' + notesArchive();
    notesLastKind = '';
    if (!notes.done) { const input = $('#notes-input'); if (input && say !== undefined) input.focus({ preventScroll: true }); }
    // Its picture, newly unblurred a step (its family reached, then its genus): shown big in the middle of the screen,
    // so it isn't missed down at the guess box, then it flies to its place at the top of the tree. Once per step per bird,
    // and only straight after a guess or hint (not when you come back to a game in progress)
    const shadow = box.querySelector('.gtree-shadow'), level = shadow ? (shadow.classList.contains('genus') ? 2 : 1) : 0;
    if (level > (notes.revealed || 0)) {
      notes.revealed = level;
      notesSave();
      if (say !== undefined && !notes.done) notesRevealPop(sp, level, shadow);
    }
  }

  /** The pop-up: the blurred picture, big, with what's been found; it closes on a tap, a key or after a moment. */
  function notesRevealPop(sp, level, target) {
    document.querySelectorAll('.notes-reveal').forEach(x => x.remove());
    const kind = level === 2 ? 'genus' : 'family';
    const pop = document.createElement('div');
    pop.className = 'notes-reveal';
    pop.setAttribute('role', 'status');
    pop.innerHTML = '<div class="notes-reveal-card ' + kind + '"><span class="notes-reveal-pic">' + gamePic(sp, 200, '', 'The mystery bird, ' + (level === 2 ? 'a little' : 'very') + ' blurred') + '</span>' +
      '<p class="notes-reveal-title">' + (level === 2 ? 'Right genus: <i>' + esc(notesGenus_(sp)) + '</i>' : 'You\'ve found its family') + '</p>' +
      '<p class="notes-reveal-sub">' + (level === 2 ? 'Here it is, a little clearer' : esc(sp.familyEn || sp.family) + '. Here\'s a blurry look at it') + '</p></div>';
    document.body.append(pop);
    const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
    let closed = false;
    const close = () => {
      if (closed) return;
      closed = true;
      clearTimeout(timer);
      document.removeEventListener('keydown', close, true);
      const pic = pop.querySelector('.notes-reveal-pic'), to = target && target.isConnected && target.getBoundingClientRect(), from = pic.getBoundingClientRect();
      pop.classList.add('closing');
      // Flies to its place at the top of the tree (if that's on screen), shrinking as it goes; else it just fades
      if (!calm && to && to.width && to.bottom > 0 && to.top < innerHeight && pic.animate) {
        const dx = to.left + to.width / 2 - (from.left + from.width / 2), dy = to.top + to.height / 2 - (from.top + from.height / 2);
        pic.animate([{ transform: 'none' }, { transform: 'translate(' + dx + 'px,' + dy + 'px) scale(' + (to.width / from.width) + ')' }], { duration: 520, easing: 'cubic-bezier(.4,0,.2,1)', fill: 'forwards' });
      }
      setTimeout(() => pop.remove(), calm ? 200 : 540);
    };
    const timer = setTimeout(close, 2600);
    pop.addEventListener('click', close);
    document.addEventListener('keydown', close, true);         // typing the next guess closes it too
  }

  /** The next hint; after the last (the name), one more of its letters. */
  function notesHint() {
    if (notes.hints < notes.all.length) notes.hints++;
    else if ((notes.letters || 0) < notesHidden_(checklist.species[notes.i].common)) notes.letters = (notes.letters || 0) + 1;
    else return;
    notes.log.push('h');
  }
  function notesFinish(gaveUp) {
    notes.done = true;
    notes.gaveUp = !!gaveUp;
    notes.seconds = clockSeconds(notes);             // the time it was on screen, not since it was first opened
    if (!gaveUp && !notes.mine && !notes.past) flyWrite(NOTES_STREAK_KEY, dailyAfter_(flyRead(NOTES_STREAK_KEY), notes.day, 1));
    notesSave();
    if (!gaveUp && !notes.mine && !notes.past) setTimeout(notesSend, 0);
    if (!notes.mine && !notes.past) gameFinished();                 // and on your other devices
  }

  /** The birds a guess can be: any bird for today's, only your lifers when the bird is from your own list. */
  function notesCandidates(list) {
    if (!notes || !notes.mine) return list;
    const mine = new Set(current.d.lifers.map(l => l.i));
    return list.filter(i => mine.has(i));
  }

  // As you type, every bird it could be by name (as Find a bird finds them; for your own list, only your birds), less
  // the ones already guessed: those that still fit the tree and the hints first, marked, then the ones ruled out
  function notesSuggest() {
    const input = $('#notes-input'), out = $('#notes-suggest');
    if (!input || !out) return;
    const fits = new Set(notesFitList()), guessed = new Set(notes.guesses);
    const named = notesCandidates(findBirds_(input.value, checklist, new Set(current.d.lifers.map(l => l.i)), 20000)).filter(i => !guessed.has(i));
    const found = named.filter(i => fits.has(i)).concat(named.filter(i => !fits.has(i))).slice(0, 8);
    out.innerHTML = found.map(i => {
      const sp = checklist.species[i], ok = fits.has(i);
      return '<li role="option" aria-selected="false"><button type="button" class="find-bird' + (ok ? ' fits' : ' ruled-out') + '" data-notes-guess="' + esc(sp.common) + '" tabindex="-1">' +
        birdIcon(sp.sci, sp.family, sp.order, 28) + '<span class="find-name">' + esc(sp.common) + ' <i>' + esc(sp.sci) + '</i></span>' +
        '<span class="notes-fit-tag">' + (ok ? 'fits' : 'ruled out') + '</span></button></li>';
    }).join('');
    out.hidden = !found.length;
    input.setAttribute('aria-expanded', String(!!found.length));
  }
  $('#notes-game').addEventListener('input', e => { if (e.target.id === 'notes-input') notesSuggest(); });
  // Today's bird or one of your own: each keeps its own game, so switching back finds it as you left it
  $('#notes-game').addEventListener('change', async e => {
    if (e.target.name !== 'notes-mode') return;
    notesMode = e.target.value === 'mine' ? 'mine' : 'daily';
    flyWrite(NOTES_MODE_KEY, notesMode);
    clockStop(notes, notesSave);                       // the game being left keeps the time it was played
    notes = null;
    await renderNotes();
    notesFriends();
  });
  $('#notes-game').addEventListener('keydown', e => {
    const out = $('#notes-suggest');
    if (!out || out.hidden || !e.target.closest('.notes-pick')) return;
    const items = [...out.querySelectorAll('[data-notes-guess]')], at = items.indexOf(document.activeElement);
    if (e.key === 'Escape') { out.hidden = true; $('#notes-input').focus(); return; }
    if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return;
    e.preventDefault();
    if (e.key === 'ArrowDown') (items[at + 1] || items[0]).focus();
    else if (at <= 0) $('#notes-input').focus(); else items[at - 1].focus();
  });
  document.addEventListener('click', e => { const out = $('#notes-suggest'); if (out && !e.target.closest('.notes-pick')) out.hidden = true; });

  $('#notes-game').addEventListener('submit', e => {
    e.preventDefault();
    if (!notes || notes.done) return;
    const typed = $('#notes-input').value.trim();
    if (!typed) return;
    const sp = checklist.species[notes.i];
    if (quizCheck_(typed, sp, checklist, localName(sp.i) ? [localName(sp.i)] : []).correct) { notesFinish(false); renderNotes(); return; }
    const named = quizNamed_(typed, checklist);
    if (named === null || named === undefined) { renderNotes('"' + esc(typed) + '" isn\'t a bird name I know: try its full name. (That didn\'t cost a try.)'); return; }
    if (notes.guesses.includes(named)) { renderNotes(esc(checklist.species[named].common) + ' is already on the tree.'); return; }
    notes.guesses.push(named);
    notes.log.push('g');
    notesSave();
    const gk = treeIdx && treeIdx.tip.has(sp.family) && treeIdx.tip.has(checklist.species[named].family) ? notesSplit_(treeIdx, checklist.species[named], sp).kind : notesShared_(checklist.species[named], sp) >= 2 ? 'near' : 'far';
    notesLastKind = gk === 'far' ? 'far' : 'near';
    renderNotes('Not the ' + esc(checklist.species[named].common) + '. ' + esc(notesSay(checklist.species[named], sp)));
  });
  $('#notes-game').addEventListener('click', async e => {
    const pick = e.target.closest('[data-notes-guess]');
    if (pick && notes && !notes.done) { $('#notes-input').value = pick.dataset.notesGuess; $('#notes-game form').requestSubmit(); return; }
    const old = e.target.closest('[data-notes-day]');
    if (old) { await notesStart(false, old.dataset.notesDay); await renderNotes(); $('#notes-game').scrollIntoView({ block: 'start' }); return; }
    const b = e.target.closest('[data-notes]');
    if (!b || !notes) return;
    const what = b.dataset.notes;
    if (what === 'today') { await notesStart(); await renderNotes(); $('#notes-game').scrollIntoView({ block: 'start' }); return; }
    if (what === 'hint') { notesHint(); notesSave(); renderNotes(''); }
    else if (what === 'giveup') { notes.giveUpAsk = true; renderNotes(); }
    else if (what === 'giveup-no') { notes.giveUpAsk = false; renderNotes(); }
    else if (what === 'giveup-yes') { notes.giveUpAsk = false; notesFinish(true); renderNotes(); }
    else if (what === 'another') { await notesStart(true); renderNotes(); }
    else if (what === 'copy') {
      try { await navigator.clipboard.writeText(b.dataset.text); $('#notes-game .notes-copied').textContent = 'Copied: send it to a friend.'; }
      catch (err) { $('#notes-game .notes-copied').textContent = b.dataset.text; }
    }
  });

  async function notesSend() {
    const mine = readStore(SHARE_KEY, null);
    if (!mine || !notes || notes.mine || notes.past || !notes.done || notes.sent || notes.gaveUp) return;
    try {
      // (Lyrebird keeps it as "clues": every try counts, up to 40)
      const reply = await askLyrebird({ action: 'share', op: 'score', game: 'notes', code: mine.code, editKey: mine.editKey, day: notes.day,
        clues: Math.min(40, notesTries()), seconds: notes.seconds, bird: checklist.species[notes.i].sci });
      if (reply && reply.ok) { notes.sent = true; notesSave(); }
    } catch (e) { /* sent next time it's opened */ }
    notesFriends();
  }
  // Today's board with friends: under the game, and on the Leaderboard (it's today's bird's, whichever way you're playing)
  async function notesFriends() {
    const here = $('#notes-friends'), boxes = [here, $('#friend-notes')];
    if (!current || !(await gamesReady())) return;
    const codes = gamesCodes(boxes, 'Field notes');
    if (notes && notes.mine) here.hidden = true;                            // your own birds: just for you
    if (!codes) return;
    if (notes && !notes.mine && !notes.past && notes.done && !notes.sent && !notes.gaveUp) { notesSend(); return; }
    const day = notesToday(), bird = checklist.species[notesDaily_(notesPool, day, checklist, notesBefore)];
    let list = null;
    try {
      const reply = await askLyrebird({ action: 'share', op: 'scores', game: 'notes', day, codes });
      if (!reply || !reply.ok) throw new Error('no answer');
      list = notesRank_(reply.results.filter(r => r.bird === bird.sci));
    } catch (e) { list = null; }
    const html = gamesBoard('Today\'s Field notes with friends', list,
      r => '<span class="fly-hint-count">' + (r.clues === 1 ? '1 try' : num(r.clues) + ' tries') + '</span><span class="fly-time">' + flyTime(r.seconds) + '</span>',
      list ? 'No one has named today\'s bird yet.' : 'Today\'s results couldn\'t be fetched just now.') +
      '<p class="ai-note">Fewest tries first; the quickest among equals. Only your first go counts.</p>';
    here.innerHTML = html;
    boxes[1].innerHTML = html + await allTimeBoard('notes', codes);          // the Leaderboard has all time too
    boxes[1].hidden = false;
    here.hidden = !!(notes && notes.mine);
  }

  // ---------- Pecking Order: a streak of right answers ----------
  let sizes = null;                     // { streak, round, picked (0|1|null) }
  // Your best streak ever and today's (day, today), and what's been sent of each
  const sizesRec = () => {
    const rec = Object.assign({ best: 0, sent: 0, day: '', today: 0, todaySent: 0 }, flyRead(SIZES_KEY) || {}), d = isoDay_(new Date());
    return rec.day === d ? rec : Object.assign(rec, { day: d, today: 0, todaySent: 0 });       // a new day: today's best starts again
  };
  /** A streak reached: kept as your best ever and today's if it beats them (and sent to friends). Returns whether it's a new best ever. */
  function sizesKeep(streak) {
    const rec = sizesRec(), ever = streak > rec.best, today = streak > rec.today;
    if (ever) rec.best = streak;
    if (today) rec.today = streak;
    flyWrite(SIZES_KEY, rec);
    if (ever || today) sizesSend();
    return ever;
  }
  const sizesUnsent = rec => rec.best > (rec.sent || 0) || rec.today > (rec.todaySent || 0);
  async function renderSizes(fresh) {
    const box = $('#sizes-game');
    if (!current) return;
    if (!(await gamesReady())) { box.innerHTML = gamesNoData; return; }
    if (!sizes || fresh) sizes = { streak: 0, round: sizesRound_(sizesPool, traits, checklist, 0, Math.random), picked: null };
    const r = sizes.round, rec = sizesRec();
    if (!r) { box.innerHTML = gamesNoData; return; }
    const birds = [r.a, r.b].map(i => checklist.species[i]);
    const answered = sizes.picked !== null, right = answered && sizes.picked === r.answer;
    const cards = birds.map((sp, k) => {
      const cls = answered ? (k === r.answer ? ' right' : k === sizes.picked ? ' wrong' : '') : '';
      return '<button type="button" class="sizes-card' + cls + '" data-sizes-pick="' + k + '"' + (answered ? ' disabled' : '') + '>' +
        gamePic(sp, 140, 'sizes-pic', '') + '<span class="sizes-name">' + esc(sp.common) + '</span>' +
        (answered ? '<span class="sizes-value">' + esc(r.measure.show(r.values[k])) + '</span>' : '') + '</button>';
    }).join('<span class="sizes-or" aria-hidden="true">or</span>');
    const verdict = !answered ? '' : right
      ? '<p class="quiz-right">Right! ' + num(sizes.streak) + ' in a row.</p><button type="button" class="button primary" data-sizes="next">Next pair</button>'
      : '<p class="quiz-wrong">Not this time: your streak ends at ' + num(sizes.streak) + '.</p>' +
        (sizes.newBest ? '<p class="quiz-right">A new best!</p>' : '') + '<button type="button" class="button primary" data-sizes="again">Start again</button>';
    box.innerHTML = '<p class="quiz-top"><span>Streak: <strong>' + num(sizes.streak) + '</strong></span><span>Today\'s best: <strong>' + num(Math.max(rec.today, sizes.streak)) + '</strong></span>' +
      '<span>Your best ever: <strong>' + num(Math.max(rec.best, sizes.streak)) + '</strong></span></p>' +
      '<p class="quiz-ask">' + esc(r.measure.ask) + '</p><div class="sizes-pair">' + cards + '</div>' +
      '<div class="sizes-verdict" aria-live="polite">' + verdict + '</div>' +
      '<p class="ai-note sizes-note">Sizes are averages from AVONET (weight, tail and beak, measured on museum birds), wingspans from the Avian wingspan database, and clutch sizes from BIRDBASE. The pairs get closer the longer your streak.</p>';
    if (answered) { const next = box.querySelector('[data-sizes="next"], [data-sizes="again"]'); if (next) next.focus({ preventScroll: true }); }
  }
  $('#sizes-game').addEventListener('click', e => {
    const pick = e.target.closest('[data-sizes-pick]'), go = e.target.closest('[data-sizes]');
    if (pick && sizes && sizes.picked === null) {
      sizes.picked = +pick.dataset.sizesPick;
      if (sizes.picked === sizes.round.answer) sizes.streak++;
      else sizes.newBest = sizesKeep(sizes.streak);
      renderSizes();
    } else if (go && go.dataset.sizes === 'next') {
      // A right answer: keep going, the next pair a little closer (your best is saved as it grows)
      sizesKeep(sizes.streak);
      sizes.round = sizesRound_(sizesPool, traits, checklist, sizes.streak, Math.random);
      sizes.picked = null; sizes.newBest = false;
      renderSizes();
    } else if (go && go.dataset.sizes === 'again') renderSizes(true);
  });
  let sizesSending = false;
  async function sizesSend() {
    const mine = readStore(SHARE_KEY, null), rec = sizesRec();
    if (!mine || !sizesUnsent(rec) || !rec.best || sizesSending) return;
    sizesSending = true;
    try {
      const reply = await askLyrebird(Object.assign({ action: 'share', op: 'score', game: 'sizes', code: mine.code, editKey: mine.editKey, best: rec.best },
        rec.today ? { day: rec.day, today: rec.today } : {}));
      if (reply && reply.ok) flyWrite(SIZES_KEY, Object.assign(sizesRec(), { sent: rec.best, todaySent: rec.today }));
    } catch (e) { /* sent next time */ }
    sizesSending = false;
    sizesFriends();
  }
  async function sizesFriends() {
    const boxes = [$('#sizes-friends'), $('#friend-sizes')], codes = gamesCodes(boxes, 'Pecking Order');
    if (!codes) return;
    const rec = sizesRec();
    if (rec.best && sizesUnsent(rec) && !sizesSending) { sizesSend(); return; }
    // Two boards: today's longest streaks (a fresh start every day), and the longest each of you has ever had
    const fetchBoard = async day => {
      try {
        const reply = await askLyrebird(Object.assign({ action: 'share', op: 'scores', game: 'sizes', codes }, day ? { day } : {}));
        if (!reply || !reply.ok) throw new Error('no answer');
        return sizesRank_(reply.results);
      } catch (e) { return null; }
    };
    const [today, ever] = await Promise.all([fetchBoard(rec.day), fetchBoard('')]);
    const streak = r => '<span class="fly-hint-count">' + (r.best === 1 ? '1 in a row' : num(r.best) + ' in a row') + '</span>';
    const all = await allTimeBoard('sizes', codes);            // with the days behind each streak, if they can be had
    const html = '<div class="sizes-boards"><div>' + gamesBoard('Today\'s longest streaks', today, streak, today ? 'No one has a streak today yet.' : 'Today\'s streaks couldn\'t be fetched just now.') + '</div>' +
      '<div>' + (all || gamesBoard('Longest streaks ever', ever, streak, ever ? 'No one has a streak yet.' : 'The streaks couldn\'t be fetched just now.')) + '</div></div>';
    boxes.forEach(b => { b.innerHTML = html; b.hidden = false; });
  }

  // ---------- GISS: name the shape ----------
  // Two ways to play: today's ten (the same for everyone, once a day, with a streak and a board with friends), or
  // practice, as often as you like, from your lifers or from well-known birds.
  const SHAPES_LENGTH = 10, GISS_DAYS_KEY = 'lifelist.gissDays', GISS_STREAK_KEY = 'lifelist.gissStreak', GISS_MODE_KEY = 'lifelist.gissMode';
  let gissMode = flyRead(GISS_MODE_KEY) === 'practice' ? 'practice' : 'daily';
  let shapes = null;                    // { daily, day, from, birds, options, k, stage, score, picked (index or null), got: [points], started, done, seconds, sent }
  function shapesPool(from) {
    if (from === 'lifers' && current) {
      const mine = quizPool_(current.d.lifers, checklist, stickers).map(sp => sp.i);
      if (mine.length >= 12) return mine;
    }
    return knownPool;
  }
  const gissToday = () => isoDay_(new Date());
  function gissSave() {
    if (!shapes || !shapes.daily) return;
    const days = flyRead(GISS_DAYS_KEY) || {};
    days[shapes.day] = { k: shapes.k, stage: shapes.stage, score: shapes.score, picked: shapes.picked, got: shapes.got, started: shapes.started, done: !!shapes.done, seconds: shapes.seconds || 0, active: shapes.active || 0, sent: !!shapes.sent };
    Object.keys(days).sort().slice(0, -60).forEach(k => delete days[k]);
    flyWrite(GISS_DAYS_KEY, days);
  }
  /** Today's ten (where you left them), or a fresh practice round. */
  function gissStart(fresh) {
    if (shapes && shapes.daily) clockStop(shapes, gissSave);     // today's ten keep the time they were played
    if (gissMode === 'daily') {
      const day = gissToday(), round = gissDaily_(knownPool, checklist, day, knownBefore), saved = (flyRead(GISS_DAYS_KEY) || {})[day];
      shapes = Object.assign({ daily: true, day, from: 'known', birds: round.birds, options: round.options, k: 0, stage: 0, score: 0, picked: null, got: [], started: Date.now() }, saved || {});
      return;
    }
    const rec = flyRead(SHAPES_KEY) || { best: 0, from: 'lifers' };
    const from = fresh && fresh.from ? fresh.from : (shapes && !shapes.daily && shapes.from) || rec.from || 'lifers';
    const pool = shapesPool(from), round = gissPractice_(pool, checklist, SHAPES_LENGTH, Math.random);
    shapes = { daily: false, from: pool === knownPool ? 'known' : 'lifers', birds: round.birds, options: round.options, k: 0, stage: 0, score: 0, picked: null, got: [] };
  }
  async function renderShapes(fresh) {
    const box = $('#shapes-game');
    if (!current) return;
    if (!(await gamesReady())) { box.innerHTML = gamesNoData; return; }
    if (!shapes || fresh || shapes.daily !== (gissMode === 'daily') || (shapes.daily && shapes.day !== gissToday())) gissStart(fresh);
    const rec = flyRead(SHAPES_KEY) || { best: 0, from: 'lifers' };
    const modes = '<fieldset class="quiz-choice notes-modes"><legend class="visually-hidden">Which round</legend>' +
      '<label><input type="radio" name="giss-mode" value="daily"' + (shapes.daily ? ' checked' : '') + '> Today\'s ten <span class="quiz-optional">(everyone\'s)</span></label>' +
      '<label><input type="radio" name="giss-mode" value="practice"' + (shapes.daily ? '' : ' checked') + '> Practice <span class="quiz-optional">(any time)</span></label></fieldset>';
    const enoughLifers = quizPool_(current.d.lifers, checklist, stickers).length >= 12;
    const choose = shapes.daily ? '' : '<fieldset class="quiz-choice shapes-from"><legend>Birds from</legend>' +
      '<label><input type="radio" name="shapes-from" value="lifers"' + (shapes.from === 'lifers' ? ' checked' : '') + (enoughLifers ? '' : ' disabled') + '> Your lifers</label>' +
      '<label><input type="radio" name="shapes-from" value="known"' + (shapes.from === 'known' ? ' checked' : '') + '> Well-known birds</label></fieldset>';
    const max = SHAPES_LENGTH * SILHOUETTE_POINTS[0];
    if (shapes.k >= shapes.birds.length) {
      if (shapes.daily) {
        const pattern = gissPattern_(shapes.got), streak = flyRead(GISS_STREAK_KEY);
        const date = new Date(shapes.day + 'T12:00:00').toLocaleDateString('en-GB', { day: 'numeric', month: 'long' });
        const text = 'Life List GISS, ' + date + ': ' + pattern + ' (' + shapes.score + '/' + max + ')';
        box.innerHTML = modes + '<div class="quiz-result"><p class="quiz-ask">' + num(shapes.score) + ' points out of ' + num(max) + '</p>' +
          '<p class="fly-pattern">' + pattern + '</p>' +
          (streak && streak.last === shapes.day ? '<p>' + num(streak.streak) + ' day' + (streak.streak === 1 ? '' : 's') + ' in a row. Ten new shapes tomorrow; practise any time.</p>' : '') +
          '<p><button type="button" class="button" data-shapes="copy" data-text="' + esc(text) + '">Copy your result</button> <span class="giss-copied ai-note" aria-live="polite"></span></p></div>';
        return;
      }
      const best = Math.max(rec.best || 0, shapes.score);
      box.innerHTML = modes + '<div class="quiz-result"><p class="quiz-ask">' + num(shapes.score) + ' points out of ' + num(max) + '</p>' +
        (shapes.score > (rec.best || 0) && shapes.score ? '<p class="quiz-right">Your best yet!</p>' : '<p>Your best: ' + num(best) + '.</p>') +
        '<button type="button" class="button primary" data-shapes="again">Play again</button></div>' + choose;
      return;
    }
    const sp = checklist.species[shapes.birds[shapes.k]], answered = shapes.picked !== null;
    const stage = answered ? 2 : shapes.stage, opts = shapes.options[shapes.k];
    const buttons = opts.map(i => {
      const o = checklist.species[i], cls = answered ? (i === sp.i ? ' right' : i === shapes.picked ? ' wrong' : '') : '';
      return '<button type="button" class="button quiz-option' + cls + '" data-shapes-pick="' + i + '"' + (answered ? ' disabled' : '') + '>' + esc(o.common) + '</button>';
    }).join('');
    const right = answered && shapes.picked === sp.i, got = right ? SILHOUETTE_POINTS[shapes.stage] : 0;
    box.innerHTML = modes + '<p class="quiz-top"><span>' + (shapes.daily ? 'Today\'s ten · ' : '') + 'Bird ' + num(shapes.k + 1) + ' of ' + num(shapes.birds.length) + '</span><span>' + num(shapes.score) + ' points</span></p>' +
      '<figure class="quiz-picture shapes-picture stage-' + stage + '">' + gamePic(sp, 300, 'shapes-pic', answered ? sp.common : 'A bird\'s silhouette to name') + '</figure>' +
      '<p class="quiz-ask">' + (answered ? (right ? 'Right! +' + got + (got === 1 ? ' point' : ' points') : 'It\'s the ' + esc(sp.common)) : ['Whose shape is this?', 'A little clearer…', 'Now in full'][stage]) + '</p>' +
      '<div class="quiz-options">' + buttons + '</div>' +
      '<p class="shapes-actions">' + (answered
        ? '<button type="button" class="button primary" data-shapes="next">' + (shapes.k + 1 < shapes.birds.length ? 'Next bird' : 'See your score') + '</button> ' + gameLink(sp)
        : shapes.stage < 2 ? '<button type="button" class="button" data-shapes="clearer">Show it clearer (' + SILHOUETTE_POINTS[shapes.stage + 1] + (SILHOUETTE_POINTS[shapes.stage + 1] === 1 ? ' point' : ' points') + ' then)</button>' : '') + '</p>' +
      '<p class="ai-note">' + SILHOUETTE_POINTS.join(', ') + ' points for a bird named from its shape, a blurry picture or the clear one.' + (shapes.daily ? ' Today\'s ten are the same for everyone, once a day.' : '') + '</p>' + choose;
    if (answered) { const next = box.querySelector('[data-shapes="next"]'); if (next) next.focus({ preventScroll: true }); }
  }
  function gissFinish() {
    if (shapes.daily) {
      shapes.done = true;
      shapes.seconds = clockSeconds(shapes);         // the time it was on screen, not since it was first opened
      flyWrite(GISS_STREAK_KEY, dailyAfter_(flyRead(GISS_STREAK_KEY), shapes.day, 1));
      gissSave();
      setTimeout(gissSend, 0);
      gameFinished();
    } else {
      const rec = flyRead(SHAPES_KEY) || { best: 0 };
      flyWrite(SHAPES_KEY, Object.assign(rec, { best: Math.max(rec.best || 0, shapes.score), from: shapes.from }));
    }
  }
  $('#shapes-game').addEventListener('click', async e => {
    const pick = e.target.closest('[data-shapes-pick]'), go = e.target.closest('[data-shapes]');
    if (pick && shapes && shapes.picked === null) {
      shapes.picked = +pick.dataset.shapesPick;
      const pts = shapes.picked === shapes.birds[shapes.k] ? SILHOUETTE_POINTS[shapes.stage] : 0;
      shapes.score += pts;
      shapes.got = (shapes.got || []).concat([pts]);
      gissSave();
      renderShapes();
    } else if (go && go.dataset.shapes === 'clearer') { shapes.stage = Math.min(2, shapes.stage + 1); gissSave(); renderShapes(); }
    else if (go && go.dataset.shapes === 'next') {
      shapes.k++; shapes.stage = 0; shapes.picked = null;
      if (shapes.k >= shapes.birds.length) gissFinish(); else gissSave();
      renderShapes();
    } else if (go && go.dataset.shapes === 'again') renderShapes(true);
    else if (go && go.dataset.shapes === 'copy') {
      try { await navigator.clipboard.writeText(go.dataset.text); $('#shapes-game .giss-copied').textContent = 'Copied: send it to a friend.'; }
      catch (err) { $('#shapes-game .giss-copied').textContent = go.dataset.text; }
    }
  });
  $('#shapes-game').addEventListener('change', e => {
    if (e.target.name === 'giss-mode') {
      gissMode = e.target.value === 'practice' ? 'practice' : 'daily';
      flyWrite(GISS_MODE_KEY, gissMode);
      shapes = null;
      renderShapes();
      gissFriends();
      return;
    }
    if (e.target.name !== 'shapes-from') return;
    const rec = flyRead(SHAPES_KEY) || { best: 0 };
    flyWrite(SHAPES_KEY, Object.assign(rec, { from: e.target.value }));
    renderShapes({ from: e.target.value });
  });

  async function gissSend() {
    const mine = readStore(SHARE_KEY, null);
    if (!mine || !shapes || !shapes.daily || !shapes.done || shapes.sent) return;
    try {
      const reply = await askLyrebird({ action: 'share', op: 'score', game: 'giss', code: mine.code, editKey: mine.editKey, day: shapes.day, points: shapes.score, seconds: shapes.seconds });
      if (reply && reply.ok) { shapes.sent = true; gissSave(); }
    } catch (e) { /* sent next time */ }
    gissFriends();
  }
  // Today's board with friends: under the game (on today's ten), and on the Leaderboard
  async function gissFriends() {
    const here = $('#shapes-friends'), boxes = [here, $('#friend-giss')];
    if (!current || !(await gamesReady())) return;
    const codes = gamesCodes(boxes, 'GISS');
    here.hidden = gissMode !== 'daily';
    if (!codes) return;
    const day = gissToday(), saved = (flyRead(GISS_DAYS_KEY) || {})[day];
    if (saved && saved.done && !saved.sent && shapes && shapes.daily && shapes.day === day) { gissSend(); return; }
    let list = null;
    try {
      const reply = await askLyrebird({ action: 'share', op: 'scores', game: 'giss', day, codes });
      if (!reply || !reply.ok) throw new Error('no answer');
      list = gissRank_(reply.results);
    } catch (e) { list = null; }
    const html = gamesBoard('Today\'s GISS with friends', list,
      r => '<span class="fly-hint-count">' + num(r.points) + ' / 30</span><span class="fly-time">' + flyTime(r.seconds) + '</span>',
      list ? 'No one has played today\'s ten yet.' : 'Today\'s results couldn\'t be fetched just now.') +
      '<p class="ai-note">Most points first; the quickest among equals. Only your first go counts.</p>';
    here.innerHTML = html;
    boxes[1].innerHTML = html + await allTimeBoard('giss', codes);
    boxes[1].hidden = false;
    here.hidden = gissMode !== 'daily';
  }

  // The Leaderboard: each board fetched when its tab is chosen
  $('#board-tabs').addEventListener('subtab', e => {
    if (e.detail === 'quizzes') renderQuizBoard();
    if (e.detail === 'flyway') flyFriends();
    if (e.detail === 'notes') notesFriends();
    if (e.detail === 'sizes') sizesFriends();
    if (e.detail === 'giss') gissFriends();
  });

  // Each game is drawn when its tab is chosen; the section's Reset button starts the one on screen again
  $('#games-tabs').addEventListener('subtab', e => {
    if (e.detail === 'notes') { renderNotes(); notesFriends(); }
    if (e.detail === 'sizes') { renderSizes(); sizesFriends(); }
    if (e.detail === 'shapes') { renderShapes(); gissFriends(); }
    if (e.detail === 'board') restoreSubTab($('#board-tabs'));                // the board you looked at last
    $('#quiz-reset').hidden = e.detail === 'board';                           // nothing there to start again
  });
  $('#quiz-reset').addEventListener('click', () => {
    const on = name => $('#games-tab-' + name).getAttribute('aria-selected') === 'true';
    if (on('sizes')) renderSizes(true);
    if (on('shapes')) {
      // Today's ten start again (unless the result's been sent: it stays on the board); practice, a new round
      if (shapes && shapes.daily && !shapes.sent) { const days = flyRead(GISS_DAYS_KEY) || {}; delete days[shapes.day]; flyWrite(GISS_DAYS_KEY, days); shapes = null; renderShapes(); }
      else if (shapes && !shapes.daily) renderShapes(true);
    }
    if (on('notes') && notes && notes.mine) { notesStart(true).then(() => renderNotes('A new bird.')); return; }
    if (on('notes') && notes && notes.past) {
      // An earlier bird, from the first clue again
      const days = flyRead(NOTES_KEY) || {}, day = notes.day;
      delete days[day];
      flyWrite(NOTES_KEY, days);
      notes = null;
      notesStart(false, day).then(() => renderNotes('Started again.'));
      return;
    }
    if (on('notes') && notes && !notes.sent) {
      // Today's bird from the first clue again (a result already sent stays on the board with friends)
      const days = flyRead(NOTES_KEY) || {};
      delete days[notes.day];
      flyWrite(NOTES_KEY, days);
      notes = null;
      renderNotes('Started again.');
    }
  });
