  // ===== Part: The Hide, a game on a page of its own (docs/hide/), opened over the app. (docs/js/app/69-hide.js) =====
  // It fills the screen, as dragging to look round would fight with the page's scrolling. It's in a frame, so its keys, styles
  // and drawing can't get mixed up with the app's, and it's only loaded when it's opened. The link still works on its own (in a
  // new tab, say): it's the same page.
  const hideBox = $('#hide-dialog'), hideIsOpen = () => hideBox.open;
  $('#hide-link').addEventListener('click', e => {
    if (e.metaKey || e.ctrlKey || e.shiftKey) return;               // asked for in a new tab or window
    e.preventDefault();
    if (hideBox.open) return;
    const frame = document.createElement('iframe');
    frame.title = 'The Hide';
    frame.src = 'hide/';
    frame.addEventListener('load', () => frame.focus());
    hideBox.replaceChildren(frame);
    hideBox.showModal();
    flyClockTick(); gameClocksTick();                               // another game's clock waits meanwhile
    // A step in the history that is the game, so the phone's Back leaves it and not the app
    history.pushState({ hide: true }, '', location.href);
  });
  function shutHide() {
    if (!hideBox.open) return;
    hideBox.close();
    hideBox.replaceChildren();
    flyClockTick(); gameClocksTick();
    gameFinished();                                                 // its notebook, to your other devices
    $('#hide-link').focus({ preventScroll: true });
  }
  window.addEventListener('popstate', shutHide);
  // Its cross, and Escape or Back on some phones, step back too, so the history never keeps a game that isn't there
  const leaveHide = () => { if (hideBox.open) history.back(); };
  window.addEventListener('message', e => { if (e.origin === location.origin && e.data === 'leave the hide') leaveHide(); });
  hideBox.addEventListener('cancel', e => { e.preventDefault(); leaveHide(); });

  // ---------- The Hide on the Leaderboard: you and your friends, by numbers only ----------
  // The Hide sends Lyrebird how many different birds are in your notebook and how many of them are scarce, rare and vagrants, and
  // how today's watch went (docs/hide/game.js). Never which birds, so nobody's finds are spoiled: those stay in each notebook.
  const HIDE_SCORE = 'lifelist.hide.score', HIDE_SENT = 'lifelist.hide.sent';
  /** Your Hide numbers, as the Hide last kept them, sent here if it couldn't send them itself (no signal as it closed, say). */
  async function hideScoreSend(mine) {
    let said = null;
    try { said = localStorage.getItem(HIDE_SCORE); } catch (e) { return null; }
    let score = null;
    try { score = JSON.parse(said); } catch (e) { return null; }
    if (!score || !score.book) return null;
    if (mine && localStorage.getItem(HIDE_SENT) !== said) {
      try {
        const reply = await askLyrebird(Object.assign({ action: 'share', op: 'score', game: 'hide', code: mine.code, editKey: mine.editKey }, score));
        if (reply && reply.ok) localStorage.setItem(HIDE_SENT, said);
      } catch (e) { /* sent next time */ }
    }
    return score;
  }
  /** Scarce, rare and vagrants, each after a dab of its colour (`all`: zeros too, so the columns line up). */
  function hideMarks(n, all) {
    const one = (kind, count, word) => (count || all ? '<span class="hide-mark ' + kind + '">' + num(count || 0) + '<span class="visually-hidden"> ' + word + '</span></span>' : '');
    return '<span class="hide-marks">' + one('scarce', n.scarce, 'scarce') + one('rare', n.rare, 'rare') + one('vagrant', n.vagrants ?? n.vagrant, n.vagrant !== undefined ? 'vagrant' : 'vagrants') + '</span>';
  }
  async function hideFriends() {
    const box = $('#friend-hide');
    if (!current || !(await gamesReady())) return;
    const codes = gamesCodes([box], 'Hide');
    if (!codes) return;
    const mine = readStore(SHARE_KEY, null), day = isoDay_(new Date()), score = await hideScoreSend(mine);
    let rows = null;
    try {
      const reply = await askLyrebird({ action: 'share', op: 'scores', game: 'hide', day, codes });
      if (!reply || !reply.ok || !Array.isArray(reply.results)) throw new Error('no answer');
      rows = reply.results.filter(r => r.code !== mine.code);
      const me = reply.results.find(r => r.code === mine.code) || { code: mine.code };
      // You: from this device if it knows better (just played, say), or from Lyrebird if your devices together know more
      const more = (a, b, by) => (!a ? b : !b ? a : (b[by] > a[by] ? b : a));
      rows.push(score ? Object.assign({}, me, { book: more(me.book, score.book, 'species') }, score.day === day && score.today ? { today: more(me.today, score.today, 'named') } : {}) : me);
    } catch (e) { rows = null; }
    if (typeof HideNotebook !== 'object') rows = null;                                     // (its page part couldn't be loaded)
    const placed = by => (rows ? HideNotebook.rank(rows, by).map((r, k) => Object.assign({ place: k + 1 }, r)) : null);
    const today = placed('today'), books = placed('book');
    box.innerHTML = gamesBoard('Today\'s Hide with friends', today,
      r => '<span class="fly-hint-count">' + num(r.today.named - r.today.vagrant) + ' / 15</span><span class="fly-time">' + hideMarks(r.today) + '</span>',
      rows ? 'No one has kept watch today yet.' : 'Today\'s watches couldn\'t be fetched just now.') +
      '<p class="ai-note">Most birds named first. Everyone has their own birds, so it gives nothing away: which ones stays in each notebook.</p>' +
      (books && books.length ? '<div class="all-time">' + gamesBoard('Notebooks', books,
        r => '<span class="fly-hint-count">' + num(r.book.species) + ' birds' + hideMarks(r.book, true) + '</span><span class="fly-time"></span>' +
          '<span class="fly-legacy">' + num(r.book.watches) + (r.book.watches === 1 ? ' watch' : ' watches') + '</span>', '') +
        '<p class="ai-note">Different birds in each notebook, and how many of them are scarce (green), rare (red) and vagrants (blue).</p></div>' : '');
    box.hidden = false;
  }

