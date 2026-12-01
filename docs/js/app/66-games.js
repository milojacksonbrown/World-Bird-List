  // ===== Part: Field notes, Pecking Order and GISS, in Test yourself. (docs/js/app/66-games.js) =====
  // The rules and the clues are in docs/js/birdgames.js; this part draws the games and keeps your progress in this
  // browser. Field notes is daily, the same bird for everyone, with a streak and a board with friends (fewest clues);
  // Pecking Order keeps your best streak (and your friends' best, on a board); GISS keeps your best round.
  const NOTES_KEY = 'lifelist.notesDays', NOTES_STREAK_KEY = 'lifelist.notesStreak', SIZES_KEY = 'lifelist.sizes', SHAPES_KEY = 'lifelist.silhouettes';
  const hasSticker = sp => !!stickerFor_(sp, stickers);
  let notesPool = null, sizesPool = null, knownPool = null;

  /** The trait data and the pools of birds the games draw from (fetched once). false if the traits couldn't be had. */
  async function gamesReady() {
    await loadTraits();
    if (!traits || !traits.size) return false;
    notesPool = notesPool || notesPool_(checklist, traits, hasSticker);
    sizesPool = sizesPool || sizesPool_(checklist, traits, hasSticker);
    knownPool = knownPool || gamesKnown_(checklist, 400, hasSticker);
    return true;
  }
  const gamePic = (sp, size, cls, alt) => {
    const st = stickerFor_(sp, stickers);
    return st ? '<img class="' + (cls || '') + '" src="' + esc(st.full) + '" alt="' + esc(alt || '') + '" width="' + size + '" height="' + size + '">' : birdIcon(sp.sci, sp.family, sp.order, size);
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

  // ---------- Field notes: one mystery bird a day (or, any time, one from your own list) ----------
  // Two ways to play: today's bird, the same for everyone (with a streak and a board with friends), or a bird from your
  // own lifers, as often as you like (nothing kept or sent). The one on screen is `notes`; each keeps its own game.
  const NOTES_MODE_KEY = 'lifelist.notesMode', NOTES_MINE_KEY = 'lifelist.notesMine';
  // Which order the clues come in: a game saved with another order starts again (unless it's finished), as its clue
  // count would show different clues. 2: the family third, and the picture before the name (1 December 2026)
  const NOTES_CLUES_V = 2;
  let notesMode = flyRead(NOTES_MODE_KEY) === 'mine' ? 'mine' : 'daily';
  let notes = null;                     // { day, i, clues (how many shown), letters (of the name, shown after the last clue), guesses: [{ i, text, said }], started, done, gaveUp, seconds, sent }
  // What a day cost: every clue seen, and every letter shown after them
  const notesCost = () => notes.clues + (notes.letters || 0);
  const notesToday = () => isoDay_(new Date());
  function notesSave() {
    if (notes.mine) { flyWrite(NOTES_MINE_KEY, { v: NOTES_CLUES_V, i: notes.i, clues: notes.clues, letters: notes.letters || 0, guesses: notes.guesses, started: notes.started, done: notes.done, gaveUp: !!notes.gaveUp, seconds: notes.seconds }); return; }
    const days = flyRead(NOTES_KEY) || {};
    days[notes.day] = { v: NOTES_CLUES_V, i: notes.i, clues: notes.clues, letters: notes.letters || 0, guesses: notes.guesses, started: notes.started, done: notes.done, gaveUp: !!notes.gaveUp, seconds: notes.seconds, sent: !!notes.sent };
    Object.keys(days).sort().slice(0, -60).forEach(k => delete days[k]);       // the latest 60 days are plenty
    flyWrite(NOTES_KEY, days);
  }
  /** Your lifers that make a good mystery bird: with a sticker, and enough trait data for the clues. */
  const notesMinePool = () => quizPool_(current.d.lifers, checklist, stickers).filter(sp => { const t = traits.get(sp.sci); return t && t.mass && t.habitat && t.diet; }).map(sp => sp.i);
  async function notesStart(fresh) {
    if (!(await gamesReady())) return null;
    if (notesMode === 'mine') {
      const pool = notesMinePool(), kept = flyRead(NOTES_MINE_KEY), saved = kept && kept.v === NOTES_CLUES_V ? kept : null;
      if (pool.length >= 5) {
        // The game you left, if it's unfinished; else a new bird (not the one just played)
        const i = !fresh && saved && !saved.done && pool.includes(saved.i) ? saved.i : pool.filter(x => !saved || x !== saved.i)[Math.floor(Math.random() * (pool.length - 1))];
        notes = i === (saved && saved.i) && !fresh && !saved.done ? Object.assign({ mine: true, day: notesToday() }, saved)
          : { mine: true, day: notesToday(), i, clues: 1, letters: 0, guesses: [], started: Date.now(), done: false, seconds: 0 };
        notes.all = notesClues_(checklist.species[notes.i], traits.get(checklist.species[notes.i].sci), checklist);
        notesSave();
        return notes;
      }
      notesMode = 'daily';                                       // too few of your own birds yet: today's bird instead
    }
    const day = notesToday(), i = notesBird_(notesPool, day), kept = (flyRead(NOTES_KEY) || {})[day];
    // A game saved with the clues in another order starts again; a finished one is kept (its result may be on the board)
    const saved = kept && (kept.v === NOTES_CLUES_V || kept.done) ? kept : null;
    const sp = checklist.species[i];
    notes = saved && saved.i === i ? Object.assign({ day, letters: 0 }, saved) : { day, i, clues: 1, letters: 0, guesses: [], started: Date.now(), done: false, seconds: 0, sent: false };
    notes.all = notesClues_(sp, traits.get(sp.sci), checklist);
    notesSave();
    return notes;
  }

  /** The name clue as letter tiles, word by word with a clear gap between words, and how many words there are. */
  function notesNameTiles(name, shown) {
    const words = notesReveal_(name, shown).split('   ');
    const said = words.map(w => w.split(' ').map(ch => (ch === '_' ? 'blank' : ch)).join(' ')).join(', then ');
    return 'Its name' + (words.length > 1 ? ' <span class="notes-word-count">(' + words.length + ' words)</span>' : '') + ':' +
      '<span class="notes-name-tiles" role="img" aria-label="' + esc(words.length + (words.length === 1 ? ' word: ' : ' words: ') + said) + '">' +
      words.map(w => '<span class="notes-word">' + w.split(' ').map(ch =>
        ch === '-' ? '<span class="notes-hyphen">-</span>' : '<span class="notes-tile' + (ch === '_' ? ' blank' : '') + '">' + (ch === '_' ? '' : esc(ch)) + '</span>').join('') + '</span>').join('') + '</span>';
  }

  async function renderNotes(say) {
    const box = $('#notes-game');
    if (!current) return;
    if (!notes || !!notes.mine !== (notesMode === 'mine') || (!notes.mine && notes.day !== notesToday())) await notesStart();
    if (!notes) { box.innerHTML = gamesNoData; return; }
    const sp = checklist.species[notes.i], streak = flyRead(NOTES_STREAK_KEY);
    const date = new Date(notes.day + 'T12:00:00').toLocaleDateString('en-GB', { day: 'numeric', month: 'long' });
    const shown = notes.done ? notes.all.length : notes.clues;
    // Each clue: its words; the picture clue, the bird's sticker; the name, with the letters shown so far (all of it once done)
    const clueText = c => c.kind === 'picture' ? gamePic(sp, 120, 'notes-clue-pic', 'The mystery bird') + '<span class="visually-hidden">' + esc(c.text) + '</span>'
      : c.kind === 'name' ? notesNameTiles(sp.common, notes.done ? notesHidden_(sp.common) : notes.letters || 0) : esc(c.text);
    const clueList = '<ol class="notes-clues">' + notes.all.slice(0, shown).map((c, k) =>
      '<li class="notes-' + c.kind + (k >= notes.clues ? ' extra' : '') + (k === notes.clues - 1 && !notes.done ? ' latest' : '') + '">' + clueText(c) + '</li>').join('') + '</ol>';
    // How many birds the clues so far still fit (any bird a fact isn't known for is kept in)
    // (from your own list, only your own birds: the mystery bird is always one of them)
    const fit = notes.done ? 0 : notesCandidates(notesStillFit_(checklist, traits, notes.all.slice(0, notes.clues))).length;
    const fitLine = notes.done ? '' : '<p class="notes-fit" aria-live="polite">' + (fit <= 1 ? 'Only one bird fits the clues now.' : '<strong>' + num(fit) + '</strong> birds still fit the clues' +
      (notes.clues < notes.all.length ? ': the next one narrows it down.' : '.')) + '</p>';
    const guesses = notes.guesses.length ? '<ul class="notes-guesses">' + notes.guesses.map(g =>
      '<li><span class="notes-cross" aria-hidden="true">✗</span> <strong>' + esc(g.i >= 0 ? checklist.species[g.i].common : g.text) + '</strong> ' + esc(g.said) + '</li>').join('') + '</ul>' : '';
    let body;
    if (notes.done) {
      const pattern = notesPattern_(notesCost(), notes.all.length, notes.gaveUp), lettersSaid = notes.letters ? ' and ' + notes.letters + (notes.letters === 1 ? ' letter' : ' letters') : '';
      const text = 'Life List Field notes, ' + date + ': ' + pattern + (notes.gaveUp ? '' : ' (clue ' + notes.clues + ' of ' + notes.all.length + lettersSaid + ')');
      body = '<div class="notes-answer">' + gamePic(sp, 140, 'notes-pic', sp.common) +
        '<p class="notes-was">' + (notes.gaveUp ? 'It was the ' : 'Yes: the ') + gameLink(sp) + '.</p>' +
        '<p>' + (notes.gaveUp ? (notes.mine ? 'Try another one.' : 'Better luck tomorrow.') : 'Got it on clue ' + notes.clues + ' of ' + notes.all.length + lettersSaid + ', in ' + flyTime(notes.seconds) + '.') + '</p>' +
        '<p class="fly-pattern">' + pattern + '</p>' +
        (!notes.mine && streak && streak.last === notes.day ? '<p>' + num(streak.streak) + ' day' + (streak.streak === 1 ? '' : 's') + ' in a row. A new bird tomorrow.</p>' : '') +
        (notes.mine ? '<p><button type="button" class="button primary" data-notes="another">Another of your birds</button></p>'
          : '<p><button type="button" class="button" data-notes="copy" data-text="' + esc(text) + '">Copy your result</button> <span class="notes-copied ai-note" aria-live="polite"></span></p>') + '</div>';
    } else {
      body = '<form class="notes-form quiz-typed" autocomplete="off"><label for="notes-input" class="visually-hidden">Your guess: the bird\'s name</label>' +
        '<div class="notes-pick"><input id="notes-input" type="text" maxlength="80" placeholder="Start typing a bird, e.g. Barn Owl" role="combobox" aria-expanded="false" aria-controls="notes-suggest" aria-autocomplete="list">' +
        '<ul id="notes-suggest" class="bird-find-results notes-suggest" role="listbox" aria-label="Birds to guess" hidden></ul></div>' +
        '<button type="submit" class="button primary">Guess</button></form>' +
        '<p class="notes-actions">' + (notes.clues < notes.all.length ? '<button type="button" class="button" data-notes="clue">Next clue</button> '
          : (notes.letters || 0) < notesHidden_(sp.common) ? '<button type="button" class="button" data-notes="clue">Show a letter</button> ' : '') +
        (notes.giveUpAsk
          ? '<span class="fly-giveup-ask">Show the answer? <button type="button" class="button small" data-notes="giveup-yes">Yes</button> <button type="button" class="button small" data-notes="giveup-no">No</button></span>'
          : '<button type="button" class="text-button" data-notes="giveup">I give up</button>') + '</p>';
    }
    const enoughMine = notesMinePool().length >= 5;
    const modes = '<fieldset class="quiz-choice notes-modes"><legend class="visually-hidden">Which bird</legend>' +
      '<label><input type="radio" name="notes-mode" value="daily"' + (notes.mine ? '' : ' checked') + '> Today\'s bird <span class="quiz-optional">(everyone\'s)</span></label>' +
      '<label><input type="radio" name="notes-mode" value="mine"' + (notes.mine ? ' checked' : '') + (enoughMine ? '' : ' disabled') + '> From your list <span class="quiz-optional">(any time)</span></label></fieldset>';
    box.innerHTML = modes + '<p class="notes-head"><strong>Field notes</strong> · ' + (notes.mine ? 'one of your birds' : esc(date)) + '</p>' +
      '<p class="caption notes-intro">A mystery bird, a clue at a time. Guess whenever you like: the fewer clues, the better. A wrong guess shows the next clue.</p>' +
      clueList + fitLine + guesses + '<p class="notes-say" aria-live="polite">' + (say || '') + '</p>' + body;
    if (!notes.done) { const input = $('#notes-input'); if (input && say !== undefined) input.focus({ preventScroll: true }); }
  }

  /** The next clue; after the last (the name), one more of its letters. */
  function notesNextClue() {
    if (notes.clues < notes.all.length) notes.clues++;
    else notes.letters = Math.min((notes.letters || 0) + 1, notesHidden_(checklist.species[notes.i].common));
  }
  function notesFinish(gaveUp) {
    notes.done = true;
    notes.gaveUp = !!gaveUp;
    notes.seconds = Math.max(1, Math.round((Date.now() - notes.started) / 1000));
    if (!gaveUp && !notes.mine) flyWrite(NOTES_STREAK_KEY, dailyAfter_(flyRead(NOTES_STREAK_KEY), notes.day, 1));
    notesSave();
    if (!gaveUp && !notes.mine) setTimeout(notesSend, 0);
  }

  /** The birds a guess can be: any bird for today's, only your lifers when the bird is from your own list. */
  function notesCandidates(list) {
    if (!notes || !notes.mine) return list;
    const mine = new Set(current.d.lifers.map(l => l.i));
    return list.filter(i => mine.has(i));
  }

  // As you type, the birds it could be (as Find a bird finds them, yours first): pick one to guess it
  function notesSuggest() {
    const input = $('#notes-input'), out = $('#notes-suggest');
    if (!input || !out) return;
    // Only birds that still fit the clues so far (a fact the data doesn't have never rules one out)
    const shown = notes.all.slice(0, notes.clues);
    const found = findBirds_(input.value, checklist, new Set(current.d.lifers.map(l => l.i)), notes.mine ? 20000 : 600)
      .filter(i => notesFits_(checklist.species[i], traits.get(checklist.species[i].sci), shown));
    found.splice(0, found.length, ...notesCandidates(found).slice(0, 6));
    out.innerHTML = found.map(i => {
      const sp = checklist.species[i];
      return '<li role="option" aria-selected="false"><button type="button" class="find-bird" data-notes-guess="' + esc(sp.common) + '" tabindex="-1">' +
        birdIcon(sp.sci, sp.family, sp.order, 28) + '<span class="find-name">' + esc(sp.common) + ' <i>' + esc(sp.sci) + '</i></span></button></li>';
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
    if (named === null || named === undefined) { renderNotes('"' + esc(typed) + '" isn\'t a bird name I know: try its full name. (That didn\'t cost a clue.)'); return; }
    const said = notesFeedback_(checklist.species[named], sp, traits);
    notes.guesses.push({ i: named, text: typed, said });
    notesNextClue();
    notesSave();
    renderNotes('Not that one. ' + esc(said) + (notes.letters ? ' Here\'s another letter.' : ' Here\'s another clue.'));
  });
  $('#notes-game').addEventListener('click', async e => {
    const pick = e.target.closest('[data-notes-guess]');
    if (pick && notes && !notes.done) { $('#notes-input').value = pick.dataset.notesGuess; $('#notes-game form').requestSubmit(); return; }
    const b = e.target.closest('[data-notes]');
    if (!b || !notes) return;
    const what = b.dataset.notes;
    if (what === 'clue') { notesNextClue(); notesSave(); renderNotes(''); }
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
    if (!mine || !notes || !notes.done || notes.sent || notes.gaveUp) return;
    try {
      const reply = await askLyrebird({ action: 'share', op: 'score', game: 'notes', code: mine.code, editKey: mine.editKey, day: notes.day,
        clues: notesCost(), seconds: notes.seconds, bird: checklist.species[notes.i].sci });
      if (reply && reply.ok) { notes.sent = true; notesSave(); }
    } catch (e) { /* sent next time it's opened */ }
    notesFriends();
  }
  // Today's board with friends: under the game, and in Friends' Challenges (it's today's bird's, whichever way you're playing)
  async function notesFriends() {
    const here = $('#notes-friends'), boxes = [here, $('#friend-notes')];
    if (!current || !(await gamesReady())) return;
    const codes = gamesCodes(boxes, 'Field notes');
    if (notes && notes.mine) here.hidden = true;                            // your own birds: just for you
    if (!codes) return;
    if (notes && !notes.mine && notes.done && !notes.sent && !notes.gaveUp) { notesSend(); return; }
    const day = notesToday(), bird = checklist.species[notesBird_(notesPool, day)];
    let list = null;
    try {
      const reply = await askLyrebird({ action: 'share', op: 'scores', game: 'notes', day, codes });
      if (!reply || !reply.ok) throw new Error('no answer');
      list = notesRank_(reply.results.filter(r => r.bird === bird.sci));
    } catch (e) { list = null; }
    const html = gamesBoard('Today\'s Field notes with friends', list,
      r => '<span class="fly-hint-count">' + (r.clues === 1 ? '1 clue' : num(r.clues) + ' clues') + '</span><span class="fly-time">' + flyTime(r.seconds) + '</span>',
      list ? 'No one has named today\'s bird yet.' : 'Today\'s results couldn\'t be fetched just now.') +
      '<p class="ai-note">Fewest clues first; the quickest among equals. Only your first go counts.</p>';
    boxes.forEach(b => { b.innerHTML = html; });
    boxes[1].hidden = false;
    here.hidden = !!(notes && notes.mine);
  }

  // ---------- Pecking Order: a streak of right answers ----------
  let sizes = null;                     // { streak, round, picked (0|1|null) }
  const sizesRec = () => flyRead(SIZES_KEY) || { best: 0, sent: 0 };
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
    box.innerHTML = '<p class="quiz-top"><span>Streak: <strong>' + num(sizes.streak) + '</strong></span><span>Your best: <strong>' + num(Math.max(rec.best, sizes.streak)) + '</strong></span></p>' +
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
      else {
        const rec = sizesRec();
        sizes.newBest = sizes.streak > rec.best;
        if (sizes.newBest) { flyWrite(SIZES_KEY, Object.assign(rec, { best: sizes.streak })); sizesSend(); }
      }
      renderSizes();
    } else if (go && go.dataset.sizes === 'next') {
      // A right answer: keep going, the next pair a little closer (your best is saved as it grows)
      const rec = sizesRec();
      if (sizes.streak > rec.best) { flyWrite(SIZES_KEY, Object.assign(rec, { best: sizes.streak })); sizesSend(); }
      sizes.round = sizesRound_(sizesPool, traits, checklist, sizes.streak, Math.random);
      sizes.picked = null; sizes.newBest = false;
      renderSizes();
    } else if (go && go.dataset.sizes === 'again') renderSizes(true);
  });
  let sizesSending = false;
  async function sizesSend() {
    const mine = readStore(SHARE_KEY, null), rec = sizesRec();
    if (!mine || rec.best <= (rec.sent || 0) || sizesSending) return;
    sizesSending = true;
    try {
      const reply = await askLyrebird({ action: 'share', op: 'score', game: 'sizes', code: mine.code, editKey: mine.editKey, best: rec.best });
      if (reply && reply.ok) flyWrite(SIZES_KEY, Object.assign(sizesRec(), { sent: rec.best }));
    } catch (e) { /* sent next time */ }
    sizesSending = false;
    sizesFriends();
  }
  async function sizesFriends() {
    const boxes = [$('#sizes-friends'), $('#friend-sizes')], codes = gamesCodes(boxes, 'Pecking Order');
    if (!codes) return;
    const rec = sizesRec();
    if (rec.best > (rec.sent || 0) && !sizesSending) { sizesSend(); return; }
    let list = null;
    try {
      const reply = await askLyrebird({ action: 'share', op: 'scores', game: 'sizes', codes });
      if (!reply || !reply.ok) throw new Error('no answer');
      list = sizesRank_(reply.results);
    } catch (e) { list = null; }
    const html = gamesBoard('Longest streaks with friends', list, r => '<span class="fly-hint-count">' + (r.best === 1 ? '1 in a row' : num(r.best) + ' in a row') + '</span>',
      list ? 'No one has a streak yet.' : 'The streaks couldn\'t be fetched just now.');
    boxes.forEach(b => { b.innerHTML = html; b.hidden = false; });
  }

  // ---------- GISS: name the shape ----------
  const SHAPES_LENGTH = 10;
  let shapes = null;                    // { from, birds, options, k, stage, score, picked (index or null) }
  function shapesPool(from) {
    if (from === 'lifers' && current) {
      const mine = quizPool_(current.d.lifers, checklist, stickers).map(sp => sp.i);
      if (mine.length >= 12) return mine;
    }
    return knownPool;
  }
  async function renderShapes(fresh) {
    const box = $('#shapes-game');
    if (!current) return;
    if (!(await gamesReady())) { box.innerHTML = gamesNoData; return; }
    const rec = flyRead(SHAPES_KEY) || { best: 0, from: 'lifers' };
    if (!shapes || fresh) {
      const from = fresh && fresh.from ? fresh.from : (shapes && shapes.from) || rec.from || 'lifers';
      const pool = shapesPool(from), round = silhouetteRound_(pool, checklist, SHAPES_LENGTH, Math.random);
      shapes = { from: pool === knownPool ? 'known' : 'lifers', birds: round.birds, options: round.options, k: 0, stage: 0, score: 0, picked: null };
    }
    const enoughLifers = quizPool_(current.d.lifers, checklist, stickers).length >= 12;
    const choose = '<fieldset class="quiz-choice shapes-from"><legend>Birds from</legend>' +
      '<label><input type="radio" name="shapes-from" value="lifers"' + (shapes.from === 'lifers' ? ' checked' : '') + (enoughLifers ? '' : ' disabled') + '> Your lifers</label>' +
      '<label><input type="radio" name="shapes-from" value="known"' + (shapes.from === 'known' ? ' checked' : '') + '> Well-known birds</label></fieldset>';
    if (shapes.k >= shapes.birds.length) {
      const best = Math.max(rec.best || 0, shapes.score), max = SHAPES_LENGTH * SILHOUETTE_POINTS[0];
      box.innerHTML = '<div class="quiz-result"><p class="quiz-ask">' + num(shapes.score) + ' points out of ' + num(max) + '</p>' +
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
    box.innerHTML = '<p class="quiz-top"><span>Bird ' + num(shapes.k + 1) + ' of ' + num(shapes.birds.length) + '</span><span>' + num(shapes.score) + ' points</span></p>' +
      '<figure class="quiz-picture shapes-picture stage-' + stage + '">' + gamePic(sp, 300, 'shapes-pic', answered ? sp.common : 'A bird\'s silhouette to name') + '</figure>' +
      '<p class="quiz-ask">' + (answered ? (right ? 'Right! +' + got + (got === 1 ? ' point' : ' points') : 'It\'s the ' + esc(sp.common)) : ['Whose shape is this?', 'A little clearer…', 'Now in full'][stage]) + '</p>' +
      '<div class="quiz-options">' + buttons + '</div>' +
      '<p class="shapes-actions">' + (answered
        ? '<button type="button" class="button primary" data-shapes="next">' + (shapes.k + 1 < shapes.birds.length ? 'Next bird' : 'See your score') + '</button> ' + gameLink(sp)
        : shapes.stage < 2 ? '<button type="button" class="button" data-shapes="clearer">Show it clearer (' + SILHOUETTE_POINTS[shapes.stage + 1] + (SILHOUETTE_POINTS[shapes.stage + 1] === 1 ? ' point' : ' points') + ' then)</button>' : '') + '</p>' +
      '<p class="ai-note">' + SILHOUETTE_POINTS.join(', ') + ' points for a bird named from its shape, a blurry picture or the clear one.</p>' + choose;
    if (answered) { const next = box.querySelector('[data-shapes="next"]'); if (next) next.focus({ preventScroll: true }); }
  }
  $('#shapes-game').addEventListener('click', e => {
    const pick = e.target.closest('[data-shapes-pick]'), go = e.target.closest('[data-shapes]');
    if (pick && shapes && shapes.picked === null) {
      shapes.picked = +pick.dataset.shapesPick;
      if (shapes.picked === shapes.birds[shapes.k]) shapes.score += SILHOUETTE_POINTS[shapes.stage];
      renderShapes();
    } else if (go && go.dataset.shapes === 'clearer') { shapes.stage = Math.min(2, shapes.stage + 1); renderShapes(); }
    else if (go && go.dataset.shapes === 'next') {
      shapes.k++; shapes.stage = 0; shapes.picked = null;
      if (shapes.k >= shapes.birds.length) { const rec = flyRead(SHAPES_KEY) || { best: 0 }; flyWrite(SHAPES_KEY, Object.assign(rec, { best: Math.max(rec.best || 0, shapes.score), from: shapes.from })); }
      renderShapes();
    } else if (go && go.dataset.shapes === 'again') renderShapes(true);
  });
  $('#shapes-game').addEventListener('change', e => {
    if (e.target.name !== 'shapes-from') return;
    const rec = flyRead(SHAPES_KEY) || { best: 0 };
    flyWrite(SHAPES_KEY, Object.assign(rec, { from: e.target.value }));
    renderShapes({ from: e.target.value });
  });

  // Friends' Challenges: each board fetched when its tab is chosen
  $('#challenge-tabs').addEventListener('subtab', e => {
    if (e.detail === 'flyway') flyFriends();
    if (e.detail === 'notes') notesFriends();
    if (e.detail === 'sizes') sizesFriends();
  });

  // Each game is drawn when its tab is chosen; the section's Reset button starts the one on screen again
  $('#games-tabs').addEventListener('subtab', e => {
    if (e.detail === 'notes') { renderNotes(); notesFriends(); }
    if (e.detail === 'sizes') { renderSizes(); sizesFriends(); }
    if (e.detail === 'shapes') renderShapes();
  });
  $('#quiz-reset').addEventListener('click', () => {
    const on = name => $('#games-tab-' + name).getAttribute('aria-selected') === 'true';
    if (on('sizes')) renderSizes(true);
    if (on('shapes')) renderShapes(true);
    if (on('notes') && notes && notes.mine) { notesStart(true).then(() => renderNotes('A new bird.')); return; }
    if (on('notes') && notes && !notes.sent) {
      // Today's bird from the first clue again (a result already sent stays on the board with friends)
      const days = flyRead(NOTES_KEY) || {};
      delete days[notes.day];
      flyWrite(NOTES_KEY, days);
      notes = null;
      renderNotes('Started again.');
    }
  });
