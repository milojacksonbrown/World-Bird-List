  // ===== Part: Flyway, the daily word-search of birds, in Test yourself. (docs/js/app/65-flyway.js) =====
  // The board comes from docs/js/flyway.js (flywayThemes_ and flywayPuzzle_), seeded by the date: everyone gets the
  // same one. A family one day, a habitat the next. Every earlier board can be played too (the archive): a date always
  // gives back the same board. Your progress on each board is kept in this browser; only today's counts for the streak
  // and the board with friends.
  const FLY_DAYS_KEY = 'lifelist.flywayDays', FLY_OLD_KEY = 'lifelist.flyway', FLY_STREAK_KEY = 'lifelist.flywayStreak', FLY_HOW_KEY = 'lifelist.flywayHow';
  let fly = null;                       // the board being played: { day, p, found:Set, order:[k], levels:{k:1|2}, hints (halves), started, done, seconds, sent, traveller }
  let flyPick = [];                     // the squares traced so far: [[row, col], …]
  let flyDragging = false, flyMoved = false;
  let flyJust = -1, flySweep = false, flyArrive = false;
  let flyGiveUpAsk = false, flyOpening = false;             // "I give up" pressed once: asking to be sure   // …and the board just finished (the bird lands, the eggs hatch)   // the word just found (its sticker pops); the flyway just found (it lights up)
  let flyThemes = null;
  const flyToday = () => isoDay_(new Date());
  const flyRead = k => { try { return JSON.parse(localStorage.getItem(k)) || null; } catch (e) { return null; } };
  const flyWrite = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) { /* not kept */ } };
  /** Every board's progress, by day (the old single-board record is taken in once). */
  function flyDays() {
    const days = flyRead(FLY_DAYS_KEY) || {}, old = flyRead(FLY_OLD_KEY);
    if (old && old.day && !days[old.day]) {
      days[old.day] = { found: old.found || [], order: old.found || [], levels: Object.fromEntries((old.hinted || []).map(k => [k, 2])), hints: (old.hints || 0) * 2,
        started: old.started, done: !!old.done, seconds: old.seconds || 0, sent: !!old.sent };
      try { localStorage.removeItem(FLY_OLD_KEY); } catch (e) { /* */ }
      flyWrite(FLY_DAYS_KEY, days);
    }
    return days;
  }
  function flySave() {
    const days = flyDays();
    flyClockBank();
    days[fly.day] = { board: flyBoardSig(fly.p), found: [...fly.found], order: fly.order, levels: fly.levels, hints: fly.hints, started: fly.started, done: fly.done, seconds: fly.seconds, sent: !!fly.sent,
      opened: !!fly.opened, active: fly.active || 0,
      ...(fly.gaveUp ? { gaveUp: true, revealed: fly.revealed } : {}) };
    flyWrite(FLY_DAYS_KEY, days);
  }

  // ---------- The clock: only while the board's revealed and on screen ----------
  // It runs from the moment "Reveal" is pressed, and pauses whenever the board isn't in front of you: another tab or
  // section, another app, the phone put down. (It used to run from the board's first opening, so a look in the morning
  // and a finish in the evening counted all day.)
  /** Adds the time since the clock last started to the total (and keeps it running if it was). */
  function flyClockBank() {
    if (!fly || fly.runFrom === null || fly.runFrom === undefined) return;
    const now = Date.now();
    fly.active = (fly.active || 0) + Math.max(0, (now - fly.runFrom) / 1000);
    fly.runFrom = now;
  }
  /** Whether the board is in front of you: Test yourself open on the Flyway tab, the page showing. */
  const flyOnScreen = () => !document.hidden && !!$('#games-flyway') && !$('#games-flyway').hidden && !!$('#quiz-plate').offsetParent;
  /** Starts or pauses the clock to match what's on screen. */
  function flyClockTick() {
    if (!fly) return;
    const run = fly.opened && !fly.done && flyOnScreen();
    if (run && (fly.runFrom === null || fly.runFrom === undefined)) fly.runFrom = Date.now();
    else if (run) flyClockBank();         // (added up every tick, so a phone's clock changing, e.g. a new time zone, costs two seconds at most)
    else if (!run && fly.runFrom !== null && fly.runFrom !== undefined) { flyClockBank(); fly.runFrom = null; flySave(); }
  }
  /** The seconds the board has been played for, now. */
  const flySeconds = () => { flyClockBank(); return Math.max(1, Math.round(fly.active || 0)); };
  document.addEventListener('visibilitychange', flyClockTick);
  setInterval(flyClockTick, 2000);                                  // (leaving the tab or section is noticed within a couple of seconds)

  /** A found bird's sticker while the board's being played: the picture only (no name, even on hover). */
  const flyPic = (sp, size) => { const st = stickerFor_(sp, stickers); return st ? '<span class="icon sticker"><img decoding="sync" src="' + esc(st.thumb) + '" width="' + size + '" height="' + size + '" alt=""></span>' : ''; };

  /** What a board is (its words), so progress saved for one is never put on another. */
  const flyBoardSig = p => (p ? p.words.map(w => w.word).join(',') : '');

  /** A day's board, and your progress on it (the themes need the checklist, and the trait data for habitats). */
  async function flywayBoard(day) {
    await loadTraits();
    flyThemes = flyThemes || flywayThemes_(checklist, traits);
    // The day's theme comes in a four-day round (a habitat, a group, a family, a country), and its board from the date.
    // A country's birds come from eBird's list for it (through Lyrebird, remembered for a week): if that can't be had,
    // a group's board stands in
    let theme = flywayDayTheme_(flyThemes, FLYWAY_FIRST, day);
    if (theme && theme.kind === 'country') {
      try {
        const reply = await askLyrebird({ action: 'species', region: theme.code });
        if (!reply || !reply.ok) throw new Error('no list');
        const idx = codeIndex();
        theme = flywayCountryTheme_({ code: theme.code, span: theme.span, clue: theme.clue }, reply.species.map(c => idx.get(c)).filter(i => i !== undefined), checklist, traits);
        if (theme.birds.length < 6) throw new Error('too few');
      } catch (e) {
        const groups = flyThemes.filter(t => t.kind === 'group');
        theme = groups[Math.floor(seeded('flyway stand-in ' + day)() * groups.length)] || flyThemes[0];      // the same stand-in for everyone that day
      }
    }
    const p = (theme && flywayPuzzle_([theme], '', seeded('flyway ' + day))) || flywayPuzzle_(flyThemes, '', seeded('flyway ' + day));
    // Progress saved for this day, if it's for this very board (a board can change: new bird data, a new order of rounds)
    const saved = flyDays()[day] || {}, s = saved.board === flyBoardSig(p) ? saved : {};
    const b = { day, p, found: new Set(s.found || []), order: s.order || [], levels: s.levels || {}, hints: s.hints || 0,
      started: s.started || Date.now(), done: !!s.done, seconds: s.seconds || 0, sent: !!s.sent, gaveUp: !!s.gaveUp, revealed: s.revealed || [],
      // The clock: only time spent with the board open on screen counts (active, in seconds), from when it's revealed.
      // (A board saved before there was a reveal, part played, is taken as revealed; its time starts again from now)
      opened: !!s.opened || !!s.done || (s.found || []).length > 0, active: s.active || 0, runFrom: null };
    // The bird flying the route to its nest: any bird with a picture, a different one each day (the same all day)
    const pick = seeded('flyway traveller ' + day), withSticker = checklist.species.filter(sp => !sp.extinct && stickerFor_(sp, stickers));
    b.traveller = withSticker.length ? withSticker[Math.floor(pick() * withSticker.length)].i : (p && p.words.find(w => !w.span).i);
    return b;
  }
  /** The board on screen: today's unless an earlier one was chosen from the archive. */
  async function flywayToday(day) {
    const want = day || (fly && fly.day !== flyToday() && fly.past ? fly.day : flyToday());
    if (fly && fly.day === want) return fly;
    fly = await flywayBoard(want);
    fly.past = want !== flyToday();
    if (!fly.done && !(flyDays()[want] || {}).started) flySave();
    flyPick = [];
    return fly;
  }

  // The end of the route: a nest with three eggs, drawn like the route's own icons (soft fills, a thin outline);
  // when the board's done, the eggs have hatched
  const FLY_NEST_BOWL = '<path d="M2.2 12.6 Q12 10.6 21.8 12.6 Q21 19.6 12 20.3 Q3 19.6 2.2 12.6 Z" fill="#b9875a"/>' +
    '<path d="M3.6 14.8 Q12 13.2 20.4 14.8 M5 17.2 Q12 16 19 17.2" fill="none" stroke="#7d5636" stroke-width="0.8"/>' +
    '<path d="M2.2 12.6 l-1.4 -1.1 M21.8 12.6 l1.5 -0.9 M6 19.2 l-1.6 1.1 M18 19.2 l1.6 1.1" fill="none" stroke="#7d5636" stroke-width="0.8"/>';
  const flyNest = hatched => '<svg viewBox="0 0 24 24" width="44" height="44" aria-hidden="true" focusable="false">' +
    '<g stroke="#5e574b" stroke-width="1" stroke-linejoin="round" stroke-linecap="round">' + (hatched
      // three chicks, beaks open, with bits of shell (the eggs are drawn too, for the moment they crack)
      ? '<g class="eggs"><ellipse cx="8.4" cy="11.6" rx="2.6" ry="3.2" fill="#fbf8f1"/><ellipse cx="15.6" cy="11.6" rx="2.6" ry="3.2" fill="#fbf8f1"/><ellipse cx="12" cy="10.4" rx="2.7" ry="3.4" fill="#ffffff"/></g>' +
        '<g class="chicks"><circle cx="7.6" cy="10.6" r="2.6" fill="#f6d55c"/><circle cx="16.4" cy="10.6" r="2.6" fill="#f6d55c"/><circle cx="12" cy="8.8" r="2.9" fill="#f9df72"/>' +
        '<path d="M12 9.3 l1.8 0.5 -1.8 0.6 Z M7.6 11 l1.6 0.4 -1.6 0.5 Z M16.4 11 l1.6 0.4 -1.6 0.5 Z" fill="#e58c2e" stroke-width="0.6"/>' +
        '<circle cx="11.2" cy="8.2" r="0.45" fill="#3b352c" stroke="none"/><circle cx="6.9" cy="10" r="0.4" fill="#3b352c" stroke="none"/><circle cx="15.7" cy="10" r="0.4" fill="#3b352c" stroke="none"/>' +
        '<path d="M4.4 12.2 l1 -1.3 0.9 1 0.9 -1.1 0.7 1.4 M15.4 12.3 l0.8 -1.2 0.9 0.9 1 -1 0.8 1.3" fill="#fbf8f1" stroke-width="0.6"/></g>'
      : '<ellipse cx="8.4" cy="11.6" rx="2.6" ry="3.2" fill="#fbf8f1"/><ellipse cx="15.6" cy="11.6" rx="2.6" ry="3.2" fill="#fbf8f1"/><ellipse cx="12" cy="10.4" rx="2.7" ry="3.4" fill="#ffffff"/>') +
    FLY_NEST_BOWL + '</g></svg>';

  /** The migration: a dotted route across the top, a nest at the end, and a bird flying it as words are found. */
  function flyRoute(f) {
    const p = f.p, done = f.found.size, total = p.words.length, at = done / total, sp = checklist.species[f.traveller];
    // The bird glides from where it was to where it's got to (the board is drawn afresh, so it's told where it came from).
    // On the last word it lands on the nest, shakes, fades away, and then the eggs hatch (styles.css)
    const arriving = flyArrive, from = f.lastAt === undefined ? at : f.lastAt;
    flyArrive = false;
    f.lastAt = at;
    const pos = a => (a >= 1 ? 'calc(100% - 50px)' : 'calc(' + (a * 76).toFixed(1) + '% + 2px)');
    return '<div class="fly-route">' +
      '<span class="visually-hidden">' + num(done) + ' of ' + num(total) + ' words found: the bird is ' + Math.round(at * 100) + '% of the way to its nest.</span>' +
      '<svg class="fly-path" viewBox="0 0 400 40" preserveAspectRatio="none" aria-hidden="true">' +
        // The route runs on under the nest, so a finished board's line is red the whole way
        '<path class="todo" d="M14 26 C 90 6, 150 36, 210 20 S 340 8, 390 24"/>' +
        '<path class="done" pathLength="1" stroke-dasharray="' + (at >= 1 ? '1 0' : at.toFixed(3) + ' 1') + '" d="M14 26 C 90 6, 150 36, 210 20 S 340 8, 390 24"/></svg>' +
      '<span class="fly-start" aria-hidden="true"></span>' +
      '<span class="fly-home' + (f.done && !f.gaveUp ? ' reached' + (arriving ? ' hatching' : '') : '') + '" aria-hidden="true">' + flyNest(f.done && !f.gaveUp) + '</span>' +
      // Once the board's done and the bird has landed, it's gone: only the nest and its chicks
      (f.done && !arriving ? '' : '<button type="button" class="fly-bird bird-link' + (from !== at ? ' gliding' : '') + (arriving ? ' arriving' : '') + '" data-sci="' + esc(sp.sci) + '" ' +
        'style="left:' + pos(at) + ';--from:' + pos(from) + '" title="Today\'s traveller: ' + esc(sp.common) + '" ' +
        'aria-label="Today\'s traveller: ' + esc(sp.common) + '. Open its fact file">' + birdIcon(sp.sci, sp.family, sp.order, 34) + '</button>') + '</div>';
  }

  /** How to play: folded away, open by itself on a first visit; a tiny board with a word being traced. */
  function flyHow() {
    let seen = false;
    try { seen = !!localStorage.getItem(FLY_HOW_KEY); localStorage.setItem(FLY_HOW_KEY, '1'); } catch (e) { seen = true; }
    // A tiny board tracing BARN (from Barn Owl, as it would be in an owl round)
    const mini = [['B', 'K', 'T'], ['O', 'A', 'E'], ['L', 'R', 'N']], route = [[0, 0], [1, 1], [2, 1], [2, 2]];
    return '<details class="fly-how"' + (seen ? '' : ' open') + '><summary>How to play</summary><div class="fly-how-body">' +
      '<svg class="fly-how-demo" viewBox="0 0 300 300" aria-hidden="true"><polyline class="trace" pathLength="1" points="' + route.map(([r, c]) => (c * 100 + 50) + ',' + (r * 100 + 50)).join(' ') + '"/>' +
        mini.map((row, r) => row.map((ch, c) => { const n = route.findIndex(([a, b]) => a === r && b === c);
          return '<g class="' + (n >= 0 ? 'on d' + n : '') + '"><circle cx="' + (c * 100 + 50) + '" cy="' + (r * 100 + 50) + '" r="38"/>' +
            '<text x="' + (c * 100 + 50) + '" y="' + (r * 100 + 62) + '">' + ch + '</text></g>'; }).join('')).join('') + '</svg>' +
      '<ul><li>Find the birds hidden in the letters, and the <strong>flyway</strong>: the word that links them, crossing the board.</li>' +
        '<li>Drag or tap through neighbouring letters, then <strong>Enter</strong>. Every letter is used once.</li>' +
        '<li>Family rounds: the word that tells a bird apart (Barn Owl → BARN). Other rounds: the kind of bird (Tawny Owl → OWL).</li>' +
        '<li><strong>Hint</strong>: a first letter (½), then the whole word. Fewest hints wins with friends.</li></ul></div></details>';
  }

  async function renderFlyway(say) {
    const box = $('#flyway-game');
    if (!current) { box.innerHTML = ''; return; }
    const f = await flywayToday();
    if (!f.p) { box.innerHTML = '<p class="ai-note">This board couldn\'t be made. Try another day.</p>'; return; }
    const p = f.p, flock = p.words.filter(w => !w.span), done = f.done;
    const spanK = p.words.findIndex(w => w.span), sweep = flySweep;
    flySweep = false;
    const cellWord = new Map();
    p.words.forEach((w, k) => w.cells.forEach(([r, c], n) => cellWord.set(r + ',' + c, { k, n })));
    const picked = new Set(flyPick.map(([r, c]) => r + ',' + c));
    // Not revealed yet: the nest and a button, the clue and letters hidden until it's pressed (the clock starts then)
    if (!f.opened && !done) {
      box.innerHTML = flyHow() +
        (f.past ? '<p class="fly-past">' + esc(date(new Date(f.day + 'T12:00:00'))) + '\'s board, from the archive · <button type="button" class="text-button" data-fly="today">Back to today\'s</button></p>' : '') +
        '<div class="fly-cover' + (flyOpening ? ' opening' : '') + '"><span class="fly-home fly-cover-nest' + (flyOpening ? ' hatching' : '') + '" aria-hidden="true">' + flyNest(true) + '</span>' +
        '<p class="fly-cover-say">' + (f.past ? 'This board' : 'Today\'s flyway') + ' is waiting. The clock starts when you reveal it, and only runs while it\'s on your screen.</p>' +
        '<button type="button" class="button primary" data-fly="reveal">' + (f.past ? 'Reveal this flyway' : 'Reveal today\'s flyway') + '</button></div>' + flyArchive(f);
      return;
    }
    flyClockTick();
    const line = (cells, cls) => '<polyline class="' + cls + '"' + (/sweep/.test(cls) ? ' pathLength="1"' : '') + ' points="' + cells.map(([r, c]) => (c * 100 + 50) + ',' + (r * 100 + 50)).join(' ') + '"/>';
    box.innerHTML = flyHow() +
      (f.past ? '<p class="fly-past">' + esc(date(new Date(f.day + 'T12:00:00'))) + '\'s board, from the archive · <button type="button" class="text-button" data-fly="today">Back to today\'s</button></p>' : '') +
      '<p class="fly-clue">' + esc(p.clue) + '</p>' +
      '<p class="fly-kind-note">' + ({
        family: 'A family round: each answer is the word that tells a bird apart (Barn Owl → BARN)',
        habitat: 'A habitat round: each answer is the kind of bird (Tawny Owl → OWL)',
        group: 'A group round: each answer is the kind of bird (Peregrine Falcon → FALCON)',
        country: 'A country round: each answer is the kind of bird, among those most special to the country (Kea → KEA)',
      }[p.kind] || '') + '</p>' + flyRoute(f) +
      '<p class="fly-count">' + num([...f.found].filter(k => !p.words[k].span).length) + ' of ' + num(flock.length) + ' birds · ' +
        (f.found.has(spanK) ? 'flyway found' : 'flyway to find') + '</p>' +
      '<div class="fly-board"><svg class="fly-lines" viewBox="0 0 ' + FLYWAY_COLS * 100 + ' ' + FLYWAY_ROWS * 100 + '" aria-hidden="true">' +
          p.words.map((w, k) => f.found.has(k) ? line(w.cells, w.span ? 'span' + (sweep ? ' sweep' : '') : 'flock') : '').join('') +
          (flyPick.length > 1 ? line(flyPick, 'pick') : '') + '</svg>' + flyStickers(f) +
        '<div class="fly-grid" role="grid" aria-label="The letters, ' + FLYWAY_ROWS + ' rows of ' + FLYWAY_COLS + '">' +
        p.grid.map((row, r) => '<div class="fly-row" role="row">' + row.map((ch, c) => {
          const { k, n } = cellWord.get(r + ',' + c), found = f.found.has(k), w = p.words[k], level = f.levels[k];
          const hint = !found && (level === 2 || (level === 1 && n === 0));
          const cls = found ? (w.span ? ' span' + (sweep ? ' sweep' : '') : ' flock') : picked.has(r + ',' + c) ? ' picked' : hint ? ' hinted' : '';
          return '<button type="button" role="gridcell" class="fly-cell' + cls + '" data-r="' + r + '" data-c="' + c + '"' + (sweep && w.span ? ' style="--d:' + n + '"' : '') +
            (r === 0 && c === 0 ? '' : ' tabindex="-1"') +
            ' aria-label="' + ch + ', row ' + (r + 1) + ', column ' + (c + 1) + (found ? ', found' : picked.has(r + ',' + c) ? ', chosen' : hint ? ', hinted' : '') + '"' +
            (found ? ' aria-disabled="true"' : '') + '>' + ch + '</button>';
        }).join('') + '</div>').join('') + '</div></div>' +
      '<p class="fly-picking" aria-live="polite">' + (flyPick.length ? esc(flyPick.map(([r, c]) => p.grid[r][c]).join('')) : '') + '</p>' +
      '<p class="fly-say" role="status">' + (say || '') + '</p>' +
      (done ? '' : '<div class="fly-actions">' +
        '<button type="button" class="button" data-fly="undo"' + (flyPick.length ? '' : ' disabled') + ' aria-label="Undo the last letter">Undo</button>' +
        '<button type="button" class="button" data-fly="clear"' + (flyPick.length ? '' : ' disabled') + '>Clear</button>' +
        '<button type="button" class="button primary fly-enter" data-fly="check"' + (flyPick.length > 1 ? '' : ' disabled') + '>Enter</button>' +
        '<button type="button" class="button" data-fly="hint">Hint' + (f.hints ? ' <span class="fly-hints">' + (f.hints / 2).toString().replace('.5', '½').replace(/^0½/, '½') + '</span>' : '') + '</button></div>' +
        // Really stuck: every answer filled in (asked twice, so it's never pressed by accident)
        (flyGiveUpAsk ? '<p class="fly-giveup">Show all the answers? This board won\'t count for your streak or with friends. ' +
            '<button type="button" class="button small" data-fly="giveup-yes">Show the answers</button> <button type="button" class="text-button" data-fly="giveup-no">Keep going</button></p>'
          : '<p class="fly-giveup"><button type="button" class="text-button" data-fly="giveup">I give up</button></p>')) +
      (f.found.size ? '<ul class="fly-found">' + p.words.filter((w, k) => f.found.has(k)).sort((a, b) => b.span - a.span).map(w => {
        if (w.span) return '<li class="span"><strong>' + esc(w.word) + '</strong><span>the flyway</span></li>';
        // While the board's being played, just the word and its sticker: a full name or a fact file would give the round away
        // (Tawny Owl says owls; its fact file says forest). Both open up once it's done, or given up
        const sp = checklist.species[w.i];
        if (!done) return '<li class="locked">' + flyPic(sp, 28) + '<strong>' + esc(w.word) + '</strong></li>';
        return '<li>' + birdIcon(sp.sci, sp.family, sp.order, 28) + '<strong>' + esc(w.word) + '</strong>' + birdButton(sp.sci, esc(sp.common)) + '</li>';
      }).join('') + '</ul>' : '') +
      (done ? flyDone(f) : '') + flyArchive(f);
  }

  /** The end of a board: the time, the hints, the streak, and a line of squares to send to friends. */
  function flyDone(f) {
    const p = f.p, streak = flyRead(FLY_STREAK_KEY), time = flyTime(f.seconds);
    const pattern = flywayPattern_(p, f.order, f.levels, f.revealed);
    const text = 'Flyway ' + date(new Date(f.day + 'T12:00:00')) + ': ' + p.span + '\n🪺 ' + pattern + '\n' + (f.gaveUp ? 'gave up' : time + ', ' + flywayHintsText_(f.hints));
    return '<div class="fly-done">' + (f.gaveUp
        ? '<p><strong>The answers:</strong> ' + esc(p.span) + ', and the birds shown above. ' + num(f.found.size - f.revealed.length) + ' of ' + num(p.words.length) + ' found yourself.</p>'
        : '<p><strong>Flyway complete:</strong> ' + esc(p.span) + ' in ' + time + ', ' + esc(flywayHintsText_(f.hints)) + '.</p>') +
      '<p class="fly-pattern" aria-label="Words in the order found: green without a hint, yellow with one, white given away; the star is the flyway">' + esc(pattern) + '</p>' +
      (!f.past && !f.gaveUp && streak && streak.streak ? '<p>' + num(streak.streak) + ' day' + (streak.streak === 1 ? '' : 's') + ' in a row' + (streak.best > streak.streak ? ' (your longest: ' + num(streak.best) + ')' : '') + '. A new board tomorrow.</p>' : '') +
      (f.past ? '<p class="ai-note">A board from the archive: it doesn\'t count towards your streak or today\'s board with friends.</p>' : '') +
      '<p><button type="button" class="button small" data-fly="copy" data-text="' + esc(text) + '">Copy your result</button> <span class="ai-note fly-copied" aria-live="polite"></span></p></div>';
  }

  /** Every earlier board, newest first, with a tick on the ones finished. */
  // Whether "Earlier boards" is open: kept when the board is drawn again (a redraw would otherwise snap it shut)
  let flyArchiveOpen = false;
  $('#flyway-game').addEventListener('toggle', e => { if (e.target.classList && e.target.classList.contains('fly-archive')) flyArchiveOpen = e.target.open; }, true);
  function flyArchive(f) {
    const days = flywayArchive_(FLYWAY_FIRST, flyToday()), mine = flyDays();
    if (!days.length) return '';
    return '<details class="fly-archive"' + (f.past || flyArchiveOpen ? ' open' : '') + '><summary>Earlier boards <span class="ai-note">' + num(days.length) + '</span></summary><ul>' +
      days.map(d => '<li><button type="button" class="text-button' + (d === f.day ? ' on' : '') + '" data-fly-day="' + d + '">' + esc(date(new Date(d + 'T12:00:00'))) + '</button>' +
        (mine[d] && mine[d].done ? ' <span class="fly-tick" aria-label="finished">✓</span>' : mine[d] && mine[d].found && mine[d].found.length ? ' <span class="ai-note">started</span>' : '') + '</li>').join('') + '</ul></details>';
  }

  /**
   * The birds found, as stickers. Beside the board on a wide screen, level with their word (left or right, by which half
   * it's in), staying as a collection, each opening its fact file. On a phone there's no room beside it, so only the
   * bird just found pops up over its word, then fades (styles.css).
   */
  function flyStickers(f) {
    const p = f.p, just = flyJust, GAP = 20.5;                     // a 96 px sticker and some air: 20.5% of the 560 px board
    flyJust = -1;
    // Where each would like to go (level with its word, on its half's side), then placed so none overlap: on its own
    // side if there's room, else the other side, else just below the last one on the side with more room
    const want = p.words.map((w, k) => {
      if (w.span || !f.found.has(k)) return null;
      const sp = checklist.species[w.i], st = stickerFor_(sp, stickers);
      if (!st) return null;
      const row = w.cells.reduce((n, [r]) => n + r, 0) / w.cells.length, col = w.cells.reduce((n, [, c]) => n + c, 0) / w.cells.length;
      return { k, sp, st, top: (row + 0.5) / FLYWAY_ROWS * 100, side: col < (FLYWAY_COLS - 1) / 2 ? 'left' : 'right', centre: (col + 0.5) / FLYWAY_COLS * 100 };
    }).filter(Boolean).sort((a, b) => a.top - b.top);
    const last = { left: -Infinity, right: -Infinity }, other = s => (s === 'left' ? 'right' : 'left');
    want.forEach(x => {
      if (x.top >= last[x.side] + GAP) { /* room where it wants to be */ }
      else if (x.top >= last[other(x.side)] + GAP) x.side = other(x.side);
      else { x.side = last.left <= last.right ? 'left' : 'right'; x.top = last[x.side] + GAP; }
      last[x.side] = x.top;
    });
    // Every other sticker on a side sits a little further out, so a side reads as a scattered collection, not a column
    const count = { left: 0, right: 0 };
    want.forEach(x => { x.out = count[x.side]++ % 2 ? 40 : 0; });
    return want.map(x => {
      const turn = ((x.sp.i * 37) % 21) - 10, style = 'top:' + x.top.toFixed(1) + '%;--x:' + x.centre.toFixed(1) + '%;--turn:' + turn + 'deg;--out:' + x.out + 'px';
      // Locked (a picture, no name, no fact file) until the board's done: the name or fact file would give the round away
      if (!f.done) return '<span class="fly-sticker locked ' + x.side + (x.k === just ? ' just' : '') + '" style="' + style + '" aria-hidden="true"><img decoding="sync" src="' + esc(x.st.thumb) + '" alt="" width="96" height="96"></span>';
      return '<button type="button" class="fly-sticker bird-link ' + x.side + '" data-sci="' + esc(x.sp.sci) + '" tabindex="-1" style="' + style + '" ' +
        'title="' + esc(x.sp.common) + '" aria-label="' + esc(x.sp.common) + '"><img decoding="sync" src="' + esc(x.st.thumb) + '" alt="" width="96" height="96"></button>';
    }).join('');
  }

  /** A traced path, checked: a bird of the flock, the flyway, the right word along other squares, or nothing. */
  function flyCheck() {
    const f = fly, p = f.p;
    if (flyPick.length < 2) return;
    const got = flywayFind_(p, flyPick), letters = flyPick.map(([r, c]) => p.grid[r][c]).join('');
    flyPick = [];
    let say;
    if (got && typeof got === 'object') {                            // a word found (not 'backwards' or 'elsewhere')
      const k = p.words.indexOf(got);
      if (f.found.has(k)) say = esc(got.word) + ': already found.';
      else {
        f.found.add(k);
        f.order = f.order.concat([k]);
        if (got.span) flySweep = true; else flyJust = k;
        const left = p.words.length - f.found.size;
        say = got.span ? '<strong>The flyway!</strong> ' + esc(got.word) + ' crosses the board.' : '<strong>' + esc(got.word) + '</strong> ✓';   // no full name till it's done
        if (left) say += ' <span class="visually-hidden">' + num(left) + ' to go.</span>';
        if (!left) {                                                   // the board's done
          f.done = true;
          flyArrive = true;
          f.seconds = flySeconds();
          if (!f.past) { flyWrite(FLY_STREAK_KEY, dailyAfter_(flyRead(FLY_STREAK_KEY), f.day, 1)); setTimeout(flySend, 0); gameFinished(); }   // onto today's board with friends
        }
      }
      flySave();
    } else if (got === 'backwards') say = 'Right letters, but the wrong way round: words read from their first letter.';
    else if (got === 'elsewhere') say = esc(letters) + ' is one of the words, but along other letters. Try another way through.';
    else say = esc(letters) + ' isn\'t one of the words.';
    renderFlyway(say);
  }

  /** A square chosen: added if it's next to the last one, or the last one again to step back. */
  function flyAdd(r, c) {
    const f = fly, k = f.p.words.findIndex(w => w.cells.some(([a, b]) => a === r && b === c));
    if (f.found.has(k)) return false;
    const at = flyPick.findIndex(([a, b]) => a === r && b === c);
    if (at >= 0) { if (at === flyPick.length - 2) flyPick.pop(); return true; }      // back over the last square: undo it
    const last = flyPick[flyPick.length - 1];
    if (last && (Math.abs(last[0] - r) > 1 || Math.abs(last[1] - c) > 1)) flyPick = [];  // not a neighbour: start again from here
    flyPick.push([r, c]);
    return true;
  }
  const cellAt = (x, y) => { const el = document.elementFromPoint(x, y); return el && el.closest && el.closest('.fly-cell'); };

  // Drag through letters (mouse, finger or pen); a release checks the word. Or tap letters one by one, then Enter.
  $('#flyway-game').addEventListener('pointerdown', e => {
    const cell = e.target.closest('.fly-cell');
    if (!cell || !fly || fly.done) return;
    e.preventDefault();
    flyDragging = true; flyMoved = false;
    const r = +cell.dataset.r, c = +cell.dataset.c, last = flyPick[flyPick.length - 1];
    if (last && last[0] === r && last[1] === c && flyPick.length > 1) { flyDragging = false; flyCheck(); return; }   // the last letter tapped again: check
    flyAdd(r, c);
    renderFlyway();
  });
  document.addEventListener('pointermove', e => {
    if (!flyDragging) return;
    const cell = cellAt(e.clientX, e.clientY);
    if (!cell) return;
    const r = +cell.dataset.r, c = +cell.dataset.c, last = flyPick[flyPick.length - 1];
    if (last && last[0] === r && last[1] === c) return;
    if (last && (Math.abs(last[0] - r) > 1 || Math.abs(last[1] - c) > 1)) return;    // dragging past: wait for a neighbour
    if (flyAdd(r, c)) { flyMoved = true; renderFlyway(); }
  });
  document.addEventListener('pointerup', () => {
    if (!flyDragging) return;
    flyDragging = false;
    if (flyMoved && flyPick.length > 1) flyCheck();                 // a drag ends: check it (a tap waits for more)
  });
  // The keyboard: arrows move between letters, Enter or Space chooses one (Enter on the last one checks), Backspace undoes one
  $('#flyway-game').addEventListener('keydown', e => {
    const cell = e.target.closest('.fly-cell');
    if (!cell) return;
    const r = +cell.dataset.r, c = +cell.dataset.c;
    const move = { ArrowUp: [-1, 0], ArrowDown: [1, 0], ArrowLeft: [0, -1], ArrowRight: [0, 1] }[e.key];
    const focusAt = (nr, nc) => {
      const old = $('#flyway-game .fly-cell[tabindex="0"]'), next = $('#flyway-game .fly-cell[data-r="' + nr + '"][data-c="' + nc + '"]');
      if (old) old.tabIndex = -1;
      if (next) { next.tabIndex = 0; next.focus(); }
    };
    if (move) { e.preventDefault(); cell.tabIndex = -1; focusAt(Math.min(FLYWAY_ROWS - 1, Math.max(0, r + move[0])), Math.min(FLYWAY_COLS - 1, Math.max(0, c + move[1]))); return; }
    if (e.key === 'Backspace') { e.preventDefault(); flyPick.pop(); renderFlyway(); focusAt(r, c); return; }
    if (e.key !== 'Enter' && e.key !== ' ') return;
    e.preventDefault();
    const last = flyPick[flyPick.length - 1];
    if (last && last[0] === r && last[1] === c && flyPick.length > 1) flyCheck(); else { flyAdd(r, c); renderFlyway(); }
    focusAt(r, c);
  });
  $('#flyway-game').addEventListener('click', async e => {
    const day = e.target.closest('[data-fly-day]');
    if (day) { await flywayToday(day.dataset.flyDay); renderFlyway(); $('#flyway-game').scrollIntoView({ block: 'start' }); return; }
    const b = e.target.closest('[data-fly]');
    if (!b || !fly) return;
    const what = b.dataset.fly;
    if (what === 'check') flyCheck();
    else if (what === 'reveal' && !flyOpening) {
      // The eggs wobble and hatch, the nest fades, and the board appears: the clock starts now
      flyOpening = true;
      renderFlyway();
      const reduce = window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches;
      setTimeout(() => { flyOpening = false; fly.opened = true; fly.runFrom = null; flySave(); renderFlyway(); flyClockTick(); }, reduce ? 0 : 1500);
    }
    else if (what === 'clear') { flyPick = []; renderFlyway(); }
    else if (what === 'undo') { flyPick.pop(); renderFlyway(); }
    else if (what === 'today') { await flywayToday(flyToday()); renderFlyway(); }
    else if (what === 'giveup') { flyGiveUpAsk = true; renderFlyway(); }
    else if (what === 'giveup-no') { flyGiveUpAsk = false; renderFlyway(); }
    else if (what === 'giveup-yes') {
      // Every word not found yet, filled in: the board ends, without the streak, the board with friends, or a hatching
      flyGiveUpAsk = false;
      const left = fly.p.words.map((w, k) => k).filter(k => !fly.found.has(k));
      fly.revealed = left;
      left.forEach(k => fly.found.add(k));
      fly.order = fly.order.concat(left);
      fly.gaveUp = true; fly.done = true;
      fly.seconds = flySeconds();
      flyPick = [];
      flySave();
      if (!fly.past) gameFinished();
      renderFlyway('Here are the answers. A new board tomorrow.');
    }
    else if (what === 'hint') {
      const h = flywayHint_(fly.p, fly.found, fly.levels);
      if (!h) { renderFlyway('Every word left is outlined already.'); return; }
      fly.levels = Object.assign({}, fly.levels, { [h.k]: h.level });
      fly.hints++;                                                   // in halves: a first letter, then the rest of the word
      flySave();
      renderFlyway(h.level === 1 ? 'The ringed letter starts one of the words.' : 'The ringed letters are that whole word.');
    } else if (what === 'copy') {
      try { await navigator.clipboard.writeText(b.dataset.text); $('#flyway-game .fly-copied').textContent = 'Copied: send it to a friend.'; }
      catch (err) { $('#flyway-game .fly-copied').textContent = b.dataset.text; }
    }
  });
  $('#games-tabs').addEventListener('subtab', e => { if (e.detail === 'flyway') { renderFlyway(); flyFriends(); } });

  // ---------- Today's Flyway with friends: fewest hints first, and only then the quickest ----------
  // A finished board is sent to Lyrebird with your code (only the first finish counts); friends' results come back by theirs.
  // Hints are sent in halves (a first letter is half a hint).
  const flyTime = s => Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0');
  let flySending = false;                                          // a send on its way: never two at once
  async function flySend() {
    const mine = readStore(SHARE_KEY, null), b = fly;
    if (!mine || !b || !b.done || b.sent || b.past || b.gaveUp || flySending) return;     // a board given up on isn't sent
    flySending = true;
    try {
      const reply = await askLyrebird({ action: 'share', op: 'flyway', code: mine.code, editKey: mine.editKey, day: b.day, seconds: b.seconds, hints: b.hints, board: b.p.span });
      if (reply && reply.ok) { b.sent = true; flySave(); }
    } catch (e) { /* sent next time the board is opened */ }
    flySending = false;
    flyFriends();
  }
  let flyResults = null;                                           // { day, list } of today's results, ranked
  let flyAsk = 0;                                                  // the latest look: an older answer arriving after it isn't drawn
  async function flyFriends() {
    const ask = ++flyAsk;
    const boxes = [$('#flyway-friends'), $('#friend-flyway')], mine = readStore(SHARE_KEY, null), friends = readStore(FRIENDS_KEY, []);
    if (!current) return;
    if (!mine || !friends.length) {
      boxes.forEach(b => { b.hidden = false; });
      boxes[0].innerHTML = boxes[1].innerHTML = '<p class="ai-note">' + (mine ? 'Add a friend in Friends and you\'ll see how you both did on today\'s Flyway.' : 'Share your list in Friends and your Flyway results go on a board with your friends\'.') + '</p>';
      return;
    }
    const today = await flywayBoard(flyToday());
    if (today.done && !today.sent && !today.gaveUp && fly && fly.day === today.day) { flySend(); return; }   // not sent yet (offline when it was finished): sent first
    if (flySending) return;                                        // the send redraws the board once it's done
    try {
      const reply = await askLyrebird({ action: 'share', op: 'flyways', day: today.day, codes: friends.map(x => x.code).concat([mine.code]).slice(0, 50) });
      if (!reply || !reply.ok) throw new Error((reply && reply.message) || 'no answer');
      flyResults = { day: today.day, list: flywayRank_(reply.results.filter(r => r.board === today.p.span)) };
    } catch (e) { flyResults = null; }
    if (ask !== flyAsk) return;                                    // a newer look has begun (after a send, say): its answer is the one to show
    const who = code => code === mine.code ? { name: 'You', you: true } : (friends.find(x => x.code === code) || { name: 'A friend' });
    const html = '<h3>Today\'s Flyway with friends</h3>' + (flyResults && flyResults.list.length
      ? '<ol class="fly-board-list">' + flyResults.list.map(r => {
          const w = who(r.code), look = w.you ? lookOf({ you: true }) : (readFriend(r.code) ? lookOf(readFriend(r.code)) : null);
          return '<li class="' + (w.you ? 'you' : '') + '"><span class="fly-place">' + num(r.place) + '</span>' + (look ? avatar(look, 26, w.name) : '') +
            '<span class="fly-who">' + esc(w.name) + '</span><span class="fly-hint-count">' + esc(flywayHintsText_(r.hints)) + '</span>' +
            '<span class="fly-time">' + flyTime(r.seconds) + '</span></li>';
        }).join('') + '</ol>'
      : '<p class="ai-note">' + (flyResults ? 'No one has finished today\'s board yet.' : 'Today\'s results couldn\'t be fetched just now.') + '</p>') +
      '<p class="ai-note">Fewest hints first; the quickest among equal hints. Only your first finish counts.</p>';
    boxes.forEach(b => { b.innerHTML = html; b.hidden = false; });
    const all = await allTimeBoard('flyway', friends.map(x => x.code).concat([mine.code]).slice(0, 50));       // the Leaderboard has all time too
    if (ask === flyAsk) $('#friend-flyway').innerHTML = html + all;
  }

  // The section's Reset button: on the Flyway tab, the board on screen starts again (found words, hints and the clock).
  // A result already sent stays on the board with friends: Lyrebird keeps only a first finish
  $('#quiz-reset').addEventListener('click', async () => {
    if ($('#games-tab-flyway').getAttribute('aria-selected') !== 'true' || !fly) return;
    const days = flyDays(), sent = !!(days[fly.day] && days[fly.day].sent);
    delete days[fly.day];
    flyWrite(FLY_DAYS_KEY, days);
    const day = fly.day;
    fly = null; flyPick = []; flyGiveUpAsk = false;
    await flywayToday(day);
    fly.sent = sent;                                               // never sent twice
    flySave();
    renderFlyway('Started again.');
  });
