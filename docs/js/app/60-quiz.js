  // ===== Part: Test yourself: the quiz. (docs/js/app/60-quiz.js) =====
  // ---------- Test yourself: name your lifers from their stickers ----------
  const QUIZ_LENGTH = 10;
  let quiz = null;                     // { mode, level, birds, i, score, missed, answered, options }
  let quizRun = 0;                     // goes up on each Start and Reset, so a reply from an older one is ignored
  const quizBestKey = (mode, level, by) => 'lifelist.quizBest.' + (by === 'sound' ? 'sound.' : '') + mode + (mode === 'choice' ? '.' + level : '');
  const readBest = k => { try { return Number(localStorage.getItem(k)) || 0; } catch (e) { return 0; } };
  // Is this question by ear? (A whole quiz by ear, or a mixed one's questions that have a recording)
  const byEar = () => quiz.by === 'sound' || (quiz.by === 'mixed' && !!(quiz.recordings && quiz.recordings[quiz.i]));
  const quizSetting = name => (document.querySelector('input[name="' + name + '"]:checked') || {}).value;

  // ---------- Today's quiz: five of your lifers, the same all day; a streak of days in a row ----------
  // Ten birds a day: five by picture and five by ear, taking turns, and always hard (the wrong names are lookalikes from the same family)
  const DAILY_KEY = 'lifelist.dailyQuiz', DAILY_LENGTH = 10, DAILY_EACH = 5;
  const todayIso = () => isoDay_(new Date());
  const readDaily = () => { try { return JSON.parse(localStorage.getItem(DAILY_KEY)) || null; } catch (e) { return null; } };
  function renderDaily() {
    const box = $('#quiz-daily'), rec = readDaily(), today = todayIso();
    if (!current) { box.innerHTML = ''; return; }
    const y = new Date(); y.setDate(y.getDate() - 1);
    const streak = rec && (rec.last === today || rec.last === isoDay_(y)) ? rec.streak : 0;
    const done = rec && rec.scores && rec.scores[today] !== undefined ? rec.scores[today] : undefined;      // today's score, if played
    box.innerHTML = '<div><strong>Today\'s quiz</strong> <span class="ai-note">' + DAILY_LENGTH + ' of your lifers, ' + DAILY_EACH + ' by picture and ' + DAILY_EACH +
      ' by ear, with lookalike names: the same all day</span></div>' +
      '<p class="quiz-daily-state">' + (done !== undefined ? 'Done today: ' + done + ' out of ' + DAILY_LENGTH + '. ' : '') +
        (streak ? '<strong>' + streak + ' day' + (streak === 1 ? '' : 's') + ' in a row</strong>' + (done === undefined ? ': play today to keep it going.' : '.') : 'Play every day to build a streak.') +
        (rec && rec.best > 1 ? ' Your longest: ' + rec.best + ' days.' : '') + '</p>' +
      '<button type="button" class="button' + (done === undefined ? ' primary' : '') + ' small" id="quiz-daily-start">' + (done === undefined ? 'Play today\'s quiz' : 'Play it again') + '</button>';
  }
  $('#quiz-daily').addEventListener('click', async e => {
    if (!e.target.closest('#quiz-daily-start') || !current) return;
    const run = ++quizRun;
    const day = todayIso(), pool = quizPool_(current.d.lifers, checklist, stickers);
    if (pool.length < 4) { $('#quiz-best').textContent = 'Today\'s quiz needs at least four lifers with pictures.'; return; }
    const sounds = await loadSounds();
    if (run !== quizRun) return;
    const pick = dailyPick_(pool, sp => (sounds[sp.sci] || []).length > 0, DAILY_EACH, seeded('daily ' + day));
    const rnd = seeded('daily options ' + day);
    quiz = { mode: 'choice', level: 'hard', by: pick.some(x => x.ear) ? 'mixed' : 'picture', pool, birds: pick.map(x => x.sp), daily: day,
      allOptions: pick.map(x => quizOptions_(x.sp, pool, 'hard', rnd, y => birdShape_(y.family, y.order))),
      // one recording for each bird asked by ear (the same one all day), none for the pictures
      recordings: pick.map(x => { if (!x.ear) return null; const rs = sounds[x.sp.sci]; return rs[Math.floor(rnd() * rs.length)]; }),
      i: 0, score: 0, missed: [], about: 'Today\'s quiz', scopeText: '', scopeSize: pool.length };
    $('#quiz-setup').hidden = true;
    $('#quiz-game').hidden = false;
    quizQuestion();
  });

  // ---------- Practise your mistakes: every bird got wrong in any quiz, until it's named right twice ----------
  const PRACTICE_KEY = 'lifelist.quizPractice', PRACTICE_LENGTH = 10;
  const readPractice = () => { try { return JSON.parse(localStorage.getItem(PRACTICE_KEY)) || {}; } catch (e) { return {}; } };
  function notePractice(sp, correct) {
    try { localStorage.setItem(PRACTICE_KEY, JSON.stringify(practiceAfter_(readPractice(), sp.sci, correct))); } catch (e) { /* not kept */ }
  }
  /** The birds waiting to be practised that this list can ask (lifers with a picture). */
  const practicePool = () => { const list = readPractice(); return current ? quizPool_(current.d.lifers, checklist, stickers).filter(sp => sp.sci in list) : []; };
  function renderPractice() {
    const box = $('#quiz-practice'), birds = practicePool();
    box.innerHTML = !current || !birds.length ? '' :
      '<div><strong>Practise your mistakes</strong> <span class="ai-note">' + num(birds.length) + ' bird' + (birds.length === 1 ? '' : 's') +
        ' you\'ve got wrong. Each goes once you name it right twice.</span></div>' +
      '<button type="button" class="button small" id="quiz-practice-start">Practise ' + (birds.length > PRACTICE_LENGTH ? PRACTICE_LENGTH + ' of them' : birds.length === 1 ? 'it' : 'them') + '</button>';
  }
  $('#quiz-practice').addEventListener('click', e => {
    if (!e.target.closest('#quiz-practice-start') || !current) return;
    quizRun++;
    const pool = quizPool_(current.d.lifers, checklist, stickers), birds = shuffled_(practicePool(), Math.random).slice(0, PRACTICE_LENGTH);
    if (!birds.length) return;
    quiz = { mode: 'choice', level: 'hard', by: 'picture', pool, birds, practice: true,
      allOptions: birds.map(sp => quizOptions_(sp, pool, 'hard', Math.random, y => birdShape_(y.family, y.order))),
      recordings: null, i: 0, score: 0, missed: [], about: 'Practising mistakes', scopeText: '', scopeSize: pool.length };
    $('#quiz-setup').hidden = true;
    $('#quiz-game').hidden = false;
    quizQuestion();
  });

  function quizReset() {
    renderDaily();
    renderPractice();
    quiz = null;
    $('#quiz-game').hidden = true;
    $('#quiz-setup').hidden = false;
    quizSettingsChanged();
  }
  function quizSettingsChanged() {
    const mode = quizSetting('quiz-mode'), level = quizSetting('quiz-level'), by = quizSetting('quiz-by');
    $('#quiz-level').hidden = mode !== 'choice';                 // difficulty is about the four names
    const best = readBest(quizBestKey(mode, level, by));
    $('#quiz-best').textContent = best ? 'Your best this way: ' + best + ' out of ' + QUIZ_LENGTH + '.' : '';
  }
  document.querySelectorAll('#quiz-setup input').forEach(r => r.addEventListener('change', quizSettingsChanged));

  // Reset: back to how the plate looks when the page loads (settings, "Quiz me on" and any round in progress)
  $('#quiz-reset').addEventListener('click', () => {
    quizRun++;
    $('#quiz-game').querySelectorAll('audio').forEach(a => a.pause());
    $('#quiz-game').innerHTML = '';
    document.querySelectorAll('#quiz-setup input[type=radio]').forEach(r => { r.checked = r.defaultChecked; });
    $('#quiz-about').value = '';
    $('#quiz-start').disabled = false;
    quizReset();
  });

  $('#quiz-start').addEventListener('click', async () => {
    if (!current) return;
    const run = ++quizRun;
    const by = quizSetting('quiz-by');
    const pool = quizPool_(current.d.lifers, checklist, stickers);
    // "Quiz me on…": the request goes through Lyrebird as an Ask your list question, and the
    // checked query picks which of your lifers to ask about (and the wrong answers come from the same group)
    const about = $('#quiz-about').value.trim();
    let scope = null, scopeText = '';
    if (about) {
      const btn = $('#quiz-start');
      btn.disabled = true;
      $('#quiz-best').textContent = 'Working out which birds you mean…';
      try {
        const ans = queryFromLyrebird_(await askLyrebird({ action: 'query', question: ('Which species have I seen that match: ' + about).slice(0, ASK.MAX_QUESTION) }));
        if (ans.status !== 'query') throw new Error(ans.reason || 'that couldn\'t be turned into a group of birds');
        const s = quizScopeQuery_(ans.query);
        if (s.problem) throw new Error(s.problem);
        const res = runQuery_(s.query, await askTables());
        const sciCol = res.columns.findIndex(c => c.field === 'scientific');
        scope = new Set(res.rows.map(r => r[sciCol]));
        scopeText = describeQuery_(s.query).split(', ')[0];     // just which birds (not the sort order or limit)
      } catch (e) {
        if (run !== quizRun) return;     // reset while Lyrebird was working
        $('#quiz-best').textContent = 'Sorry: ' + e.message;
        return;
      } finally { btn.disabled = false; }
    }
    // By ear: only birds with a recording are asked about (any bird in the group can still be a wrong answer)
    const sounds = by === 'sound' ? await loadSounds() : {};
    if (run !== quizRun) return;       // reset while Lyrebird was working
    const askable = pool.filter(sp => (!scope || scope.has(sp.sci)) && (by !== 'sound' || (sounds[sp.sci] || []).length));
    if (askable.length < 4) {
      $('#quiz-best').textContent = scope
        ? 'Only ' + askable.length + ' of your lifers match "' + about + '"' + (by === 'sound' ? ' and have a recording' : '') + '. A quiz needs at least four.'
        : by === 'sound' ? 'The sound quiz needs at least four lifers with recordings.' : 'The quiz needs at least four lifers with pictures.';
      return;
    }
    const birds = shuffled_(askable, Math.random).slice(0, QUIZ_LENGTH);
    // The four choices come from the same group as the question: "owls" gets four owls
    const choices = scope ? pool.filter(sp => scope.has(sp.sci)) : pool;
    const mode = quizSetting('quiz-mode'), level = quizSetting('quiz-level');
    quiz = { mode, level, by, pool: choices, birds,
      // the names offered for every bird, chosen now, so the quiz can be saved and played again exactly by a friend
      allOptions: mode === 'choice' ? birds.map(sp => quizOptions_(sp, choices, level, Math.random, x => birdShape_(x.family, x.order))) : null,
      // one recording per bird, chosen at random from its song and call
      recordings: by === 'sound' ? birds.map(sp => { const rs = sounds[sp.sci]; return rs[Math.floor(Math.random() * rs.length)]; }) : null,
      i: 0, score: 0, missed: [], about, scopeText, scopeSize: askable.length };
    $('#quiz-setup').hidden = true;
    $('#quiz-game').hidden = false;
    quizQuestion();
  });

  function quizQuestion() {
    const sp = quiz.birds[quiz.i], st = stickerFor_(sp, stickers);
    quiz.answered = false;
    quiz.options = quiz.mode === 'choice' ? quiz.allOptions[quiz.i] : null;
    const next = quiz.birds[quiz.i + 1];
    if (next) new Image().src = stickerFor_(next, stickers).full;   // fetch the next picture while this one is answered
    const rec = byEar() ? soundInfo_(quiz.recordings[quiz.i]) : null;
    $('#quiz-game').innerHTML =
      '<div class="quiz-top"><span>Bird ' + (quiz.i + 1) + ' of ' + quiz.birds.length + '</span><span>Score: ' + quiz.score + '</span></div>' +
      // What was typed, and how many birds it matched; how it was read (the checked search) on hover
      (quiz.scopeText ? '<p class="quiz-scope" title="Read as: ' + esc(quiz.scopeText) + '">Quizzing you on “' + esc(quiz.about) + '”: ' +
        num(quiz.scopeSize) + ' of your lifers</p>' : '') +
      // A friend's quiz: exactly as they played it
      (quiz.replay ? '<p class="quiz-scope">' + esc(quiz.replay.label) + '</p>' : '') +
      (quiz.practice ? '<p class="quiz-scope">Practising the birds you\'ve got wrong, with lookalike names</p>' : '') +
      (quiz.daily ? '<p class="quiz-scope">Today\'s quiz: ' + (byEar() ? 'by ear' : 'by picture') + ', with lookalike names</p>' : '') +
      (rec
        // By ear: the recording, and its credit (the XC number links to the species, so it's added after answering)
        ? '<div class="quiz-sound"><div class="quiz-sound-icon" aria-hidden="true">♪</div>' +
            '<audio controls autoplay preload="auto" src="' + esc(rec.file) + '"></audio>' +
            '<p class="sound-credit">' + esc(rec.type) + ' · recording ' + esc(rec.credit.replace(/^XC\d+ /, '')) + '</p>' +
            // Not every recording plays everywhere (a large WAV on a phone, say): another of the bird's, or a free skip
            '<p class="sound-fallback">' + (quizOtherRecording(sp) ? '<button type="button" class="text-button" data-sound-other>Not playing? Try another recording</button>'
              : '<button type="button" class="text-button" data-sound-skip>Not playing? Skip this bird (it won\'t count)</button>') + '</p></div>' +
          '<figure class="quiz-picture quiz-reveal" hidden><img decoding="sync" src="' + esc(st.full) + '" alt="" width="300" height="300"></figure>'
        : '<figure class="quiz-picture"><img decoding="sync" src="' + esc(st.full) + '" alt="A bird to name" width="300" height="300"></figure>') +
      '<p class="quiz-ask">' + (rec ? 'Which bird is singing?' : 'What\'s this bird?') + '</p>' +
      (quiz.mode === 'choice'
        ? '<div class="quiz-options">' + quiz.options.map((o, n) =>
            '<button type="button" class="button quiz-option" data-n="' + n + '">' + esc(o.common) +
              (localName(o.i) ? '<span class="quiz-local" lang="' + esc(names.lang) + '">' + esc(localName(o.i)) + '</span>' : '') + '</button>').join('') + '</div>'
        : '<form class="quiz-typed" autocomplete="off"><label for="quiz-input" class="visually-hidden">The bird\'s name</label>' +
          '<input id="quiz-input" type="text" maxlength="80" placeholder="e.g. Eurasian Bullfinch">' +
          '<button type="submit" class="button primary">Check</button>' +
          '<button type="button" class="button quiz-giveup">I don\'t know</button></form>') +
      '<div class="quiz-feedback" aria-live="polite"></div>' +
      '<div class="quiz-nav" hidden><button type="button" class="button primary quiz-next">' +
        (quiz.i + 1 < quiz.birds.length ? 'Next bird' : 'See your score') + '</button></div>';
    const input = $('#quiz-input');
    if (input) input.focus({ preventScroll: true });
    // A recording that can't be played (the browser says so): straight on to the bird's other one
    // (only for this question's own recording, still on screen: an earlier one can report failing after it's gone)
    const audio = $('#quiz-game .quiz-sound audio'), asked = quiz.i, round = quiz;
    if (audio) audio.addEventListener('error', () => { if (quiz === round && quiz.i === asked && audio.isConnected && !quiz.answered) quizSoundFallback(); }, { once: true });
  }

  // ---------- Sounds that won't play ----------
  // xeno-canto sends each recording whole (it can't be fetched a piece at a time), and about one in ten is a large WAV,
  // so a recording can fail to load or play, more often on a phone. The bird's other recording is tried, then a skip.
  /** The bird's next recording not yet tried on this question, or null. */
  function quizOtherRecording(sp) {
    const tried = (quiz.tried = quiz.tried || {})[quiz.i] || [String((quiz.recordings[quiz.i] || {}).id)];
    return ((soundsData || {})[sp.sci] || []).find(r => !tried.includes(String(r.id))) || null;   // (the recordings, loaded for the quiz)
  }
  function quizSoundFallback() {
    if (!quiz.recordings || !quiz.recordings[quiz.i]) return;          // a question by picture: nothing to swap
    const sp = quiz.birds[quiz.i], other = quizOtherRecording(sp);
    if (other) {
      quiz.tried[quiz.i] = (quiz.tried[quiz.i] || [String(quiz.recordings[quiz.i].id)]).concat([String(other.id)]);
      quiz.recordings[quiz.i] = other;
      quizQuestion();
      return;
    }
    const box = $('#quiz-game .sound-fallback');
    if (box) box.innerHTML = 'This bird\'s recordings won\'t play here. <button type="button" class="text-button" data-sound-skip>Skip it (it won\'t count)</button>';
  }
  /** A bird whose recordings won't play: left out of the round altogether, as if it had never been asked. */
  function quizSkipBird() {
    ['birds', 'recordings', 'allOptions'].forEach(k => { if (Array.isArray(quiz[k])) quiz[k].splice(quiz.i, 1); });
    if (quiz.tried) { const t = {}; Object.keys(quiz.tried).forEach(k => { const n = +k; if (n < quiz.i) t[n] = quiz.tried[k]; else if (n > quiz.i) t[n - 1] = quiz.tried[k]; }); quiz.tried = t; }
    $('#quiz-game').querySelectorAll('audio').forEach(a => a.pause());
    if (quiz.i >= quiz.birds.length) quizEnd(); else quizQuestion();
  }
  // One recording at a time: starting one pauses the others (the two birds compared, or the question's own)
  $('#quiz-game').addEventListener('play', e => {
    $('#quiz-game').querySelectorAll('audio').forEach(a => { if (a !== e.target) a.pause(); });
  }, true);
  $('#quiz-game').addEventListener('click', e => {
    if (e.target.closest('[data-sound-other]')) quizSoundFallback();
    else if (e.target.closest('[data-sound-skip]')) quizSkipBird();
  });

  /** A recording to play under a bird in the comparison, with its credit (xeno-canto's licences ask for it). */
  function compareSound(r, sp) {
    if (!r) return '<p class="sound-credit quiz-compare-none">No recording of the ' + esc(sp.common) + ' to compare</p>';
    const rec = soundInfo_(r);
    return '<div class="quiz-compare-sound"><audio controls preload="none" src="' + esc(rec.file) + '" aria-label="' + esc(rec.type + ' of the ' + sp.common) + '"></audio>' +
      '<p class="sound-credit">' + esc(rec.type) + ' · <a href="' + esc(rec.page) + '">' + esc(rec.credit.split(',')[0]) + '</a>,' + esc(rec.credit.slice(rec.credit.indexOf(',') + 1)) + '</p></div>';
  }
  /** The picked bird's recording to set beside the one heard: the same kind (song for song, call for call) if it has one. */
  function likeFor(sp, heard) {
    const rs = (soundsData || {})[sp.sci] || [], kind = soundInfo_(heard).type;
    return rs.find(r => soundInfo_(r).type === kind) || rs[0] || null;
  }
  /** A wrong answer: the bird you picked beside the right one, each with its fact file, to see how they differ.
   *  By ear (heard: the recording asked about), each has a recording beneath it: the one you heard under the answer,
   *  and one of the bird you picked, so the two can be played in turn. */
  function quizCompare(picked, right, heard) {
    const fig = (sp, label, r) => {
      const st = stickerFor_(sp, stickers);
      return '<figure class="quiz-compare-bird">' + (st ? '<img decoding="sync" src="' + esc(st.full) + '" alt="' + esc(sp.common) + '" width="160" height="160" loading="lazy">' : birdIcon(sp.sci, sp.family, sp.order, 120)) +
        '<figcaption><span class="quiz-compare-label">' + label + '</span>' + birdButton(sp.sci, esc(sp.common)) + '<span class="sci">' + esc(sp.sci) + '</span></figcaption>' +
        (heard ? compareSound(r, sp) : '') + '</figure>';
    };
    return '<div class="quiz-compare' + (heard ? ' by-ear' : '') + '">' + fig(picked, 'You picked', heard && likeFor(picked, heard)) + fig(right, 'The answer', heard) + '</div>' +
      '<p class="quiz-more">Open their fact files to compare: ' + birdButton(picked.sci, esc(picked.common)) + ' · ' + birdButton(right.sci, esc(right.common)) + '</p>';
  }

  function quizAnswer(correct, note, picked) {
    if (quiz.answered) return;
    quiz.answered = true;
    const sp = quiz.birds[quiz.i];
    if (correct) quiz.score++; else quiz.missed.push(sp);
    notePractice(sp, correct);                                    // wrong: one to practise; right: a step towards leaving the list
    $('#quiz-game .quiz-top span:last-child').textContent = 'Score: ' + quiz.score;
    if (byEar()) {                                                // reveal the bird, and the full credit
      const fig = $('#quiz-game .quiz-reveal');
      if (fig) { fig.hidden = false; fig.querySelector('img').alt = sp.common; }
      const rec = soundInfo_(quiz.recordings[quiz.i]), credit = $('#quiz-game .quiz-sound .sound-credit');
      if (credit) credit.innerHTML = esc(rec.type) + ' · <a href="' + esc(rec.page) + '">' + esc(rec.credit.split(',')[0]) + '</a>,' + esc(rec.credit.slice(rec.credit.indexOf(',') + 1));
    }
    $('#quiz-game .quiz-feedback').innerHTML = (correct
      ? '<p class="quiz-right">Correct' + (note ? ' (' + esc(note) + ')' : '') + '!</p>'
      : '<p class="quiz-wrong">Not this time. It\'s ' + (/^[aeiou]/i.test(sp.common) ? 'an' : 'a') + ' <strong>' + esc(sp.common) + '</strong>' +
        (picked && picked.sci !== sp.sci ? ', not ' + (/^[aeiou]/i.test(picked.common) ? 'an' : 'a') + ' ' + esc(picked.common) : '') + '.</p>') +
      (!correct && picked && picked.sci !== sp.sci ? quizCompare(picked, sp, byEar() ? quiz.recordings[quiz.i] : null)
        : '<p class="quiz-more">' + birdButton(sp.sci, 'Open the ' + esc(sp.common) + ' fact file') + '</p>');
    // By ear and wrong: the two birds side by side, each with its recording, take the place of the player and the big picture
    if (byEar() && !correct && picked && picked.sci !== sp.sci) {
      const top = $('#quiz-game .quiz-sound'), fig = $('#quiz-game .quiz-reveal');
      if (top) { top.querySelector('audio').pause(); top.hidden = true; }
      if (fig) fig.hidden = true;
    }
    $('#quiz-game').querySelectorAll('.quiz-option, .quiz-typed input, .quiz-typed button').forEach(b => { b.disabled = true; });
    if (quiz.options) quiz.options.forEach((o, n) => {
      const b = $('#quiz-game .quiz-option[data-n="' + n + '"]');
      if (o.sci === sp.sci) b.classList.add('right');
    });
    $('#quiz-game .quiz-nav').hidden = false;
    $('#quiz-game .quiz-next').focus({ preventScroll: true });
  }

  function quizEnd() {
    const key = quizBestKey(quiz.mode, quiz.level, quiz.by), apart = quiz.replay || quiz.daily || quiz.practice;
    const best = apart ? 0 : readBest(key), newBest = !apart && quiz.score > best;
    let daily = null;
    if (quiz.daily) {                                  // today's quiz: the streak
      daily = dailyAfter_(readDaily(), quiz.daily, quiz.score);
      try { localStorage.setItem(DAILY_KEY, JSON.stringify(daily)); } catch (e) { /* not kept */ }
      gameFinished();                                   // and on your other devices
    }
    if (newBest) { try { localStorage.setItem(key, String(quiz.score)); } catch (e) { /* storage blocked: no record kept */ } }
    $('#quiz-game').innerHTML =
      '<div class="quiz-result"><p class="quiz-final">' + quiz.score + ' out of ' + quiz.birds.length + '</p>' +
      '<p>' + (quiz.practice ? (() => { const left = practicePool().length; return left ? num(left) + ' bird' + (left === 1 ? '' : 's') + ' still to practise.' : '<strong>All practised!</strong> Nothing left to go over.'; })()
        : daily ? '<strong>' + daily.streak + ' day' + (daily.streak === 1 ? '' : 's') + ' in a row.</strong> Come back tomorrow for ten more.'
        : newBest ? 'A new best!' : best ? 'Your best this way: ' + best + '.' : '') + '</p>' +
      (quiz.missed.length
        ? '<p class="quiz-missed-title">Birds to look at again:</p><ul class="quiz-missed">' + quiz.missed.map(sp =>
            '<li>' + birdIcon(sp.sci, sp.family, sp.order, 36) + birdButton(sp.sci, esc(sp.common)) + '</li>').join('') + '</ul>'
        : '<p>You named every one.</p>') +
      '<div class="quiz-friends-result" aria-live="polite"></div>' +
      '<p class="quiz-again"><button type="button" class="button primary ' + (quiz.daily || quiz.practice ? 'quiz-change">' + (quiz.practice ? 'Back to the quizzes' : 'A full round of ten') : 'quiz-replay">' + (quiz.replay ? 'A quiz of my own' : 'Play again')) + '</button> ' +
      '<button type="button" class="button quiz-change">Change the settings</button></p></div>';
    if (!quiz.practice) quizShared(quiz);              // friends: shared with them, a challenge, or how you did on theirs (practice stays yours)
  }

  $('#quiz-game').addEventListener('click', e => {
    if (!quiz) return;
    const t = e.target.closest('button');
    if (!t) return;
    if (t.classList.contains('quiz-option')) {
      const pick = quiz.options[Number(t.dataset.n)], sp = quiz.birds[quiz.i];
      if (pick.sci !== sp.sci) t.classList.add('wrong');
      quizAnswer(pick.sci === sp.sci, '', checklist.species[pick.i]);
    } else if (t.classList.contains('quiz-giveup')) quizAnswer(false, '');
    else if (t.classList.contains('quiz-next')) {
      quiz.i++;
      if (quiz.i < quiz.birds.length) quizQuestion(); else quizEnd();
      $('#quiz-plate').scrollIntoView({ block: 'nearest' });
    } else if (t.classList.contains('quiz-replay')) { quizReset(); $('#quiz-start').click(); }
    else if (t.classList.contains('quiz-change')) quizReset();
  });
  $('#quiz-game').addEventListener('submit', e => {
    e.preventDefault();
    if (!quiz || quiz.answered) return;
    const typed = $('#quiz-input').value;
    if (!typed.trim()) return;
    const res = quizCheck_(typed, quiz.birds[quiz.i], checklist, localName(quiz.birds[quiz.i].i) ? [localName(quiz.birds[quiz.i].i)] : []);
    const named = res.correct ? null : quizNamed_(typed, checklist);              // a real bird, just not this one?
    quizAnswer(res.correct, res.note, named === null ? null : checklist.species[named]);
  });

