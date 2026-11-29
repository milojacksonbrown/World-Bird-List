  // ===== Part: Names to check, and its pop-up after a file loads. (docs/js/app/80-names-to-check.js) =====
  // ---------- Names to check: suggestions, Accept, Don't count it, Undo ----------
  const commonName = sci => { const i = checklist.bySci.get(String(sci).toLowerCase()); return i === undefined ? '' : checklist.species[i].common; };

  function renderNameFixes(d) {
    const fixes = getFixes();
    $('#unmatched-plate').hidden = !d.unmatched.length && !fixes.size;
    $('#section-nav a[href="#unmatched-plate"]').hidden = $('#unmatched-plate').hidden;   // no button for a hidden section
    // Its button says which it is: names still to check (and how many), or only the fixes you've made (to undo one)
    $('#section-nav a[href="#unmatched-plate"] .nav-label').textContent = d.unmatched.length ? 'Names to check (' + d.unmatched.length + ')' : 'Your name fixes';
    $('#unmatched').innerHTML = d.unmatched.map((u, i) =>
      '<li data-i="' + i + '">' +
        '<div class="um-name"><span class="sci">' + esc(u.sci) + '</span> ' + esc(u.common) +
          ' <span class="n">· ' + num(u.n) + ' record' + (u.n === 1 ? '' : 's') + '</span></div>' +
        '<div class="um-actions">' +
          '<button type="button" class="button small" data-act="suggest">Suggest a match</button>' +
          '<button type="button" class="text-button" data-act="ignore">Don\'t count it</button>' +
        '</div>' +
        '<div class="um-result" aria-live="polite"></div>' +
      '</li>'
    ).join('') || (fixes.size ? '<li class="all-fixed">Every name now matches an AviList species.</li>' : '');

    $('#fixes').hidden = !fixes.size;
    $('#fixes-list').innerHTML = [...fixes].map(([from, to]) =>
      '<li><span class="sci">' + esc(from) + '</span> → ' +
        (to === 'IGNORE' ? 'not counted' : esc(commonName(to)) + ' <span class="sci">' + esc(to) + '</span>') +
        ' <button type="button" class="text-button" data-act="undo" data-key="' + esc(from) + '">Undo</button></li>'
    ).join('');
  }

  // ---------- Names to check, first: straight after a file loads, as a pop-up ----------
  // A name that doesn't match is left out of every total, so it's worth sorting out before looking
  // around. The Names to check section itself moves into the pop-up (so its buttons work as ever)
  // and back to the bottom of the page when the pop-up closes: by Later, ×, Esc, or by itself once
  // the last name is fixed or set aside.
  const namesDialog = $('#names-dialog'), namesHome = $('#unmatched-plate').parentNode;
  function namesCheck(d, keepPlace) {
    if (!namesDialog.open) {
      if (keepPlace || !d.unmatched.length || typeof namesDialog.showModal !== 'function') return;
      $('#names-lead').textContent = 'Your list is ready. First, ' + (d.unmatched.length === 1 ? 'one eBird name doesn\'t' : num(d.unmatched.length) + ' eBird names don\'t') +
        ' match an AviList species, so ' + (d.unmatched.length === 1 ? 'it\'s' : 'they\'re') + ' left out of your totals for now.';
      $('#unmatched-plate').classList.add('in-dialog');
      $('#names-slot').append($('#unmatched-plate'));
      $('#unmatched-title').after($('#names-lead'));        // under the heading, while it's in here
      namesDialog.showModal();
      return;
    }
    // Open already: a fix was just made. All done? Say so, then close by itself.
    if (!d.unmatched.length) {
      $('#names-lead').textContent = 'All sorted: every name now matches, and your totals include them.';
      setTimeout(() => { if (namesDialog.open) namesDialog.close(); }, 1600);
    }
  }
  namesDialog.addEventListener('close', () => {
    namesDialog.querySelector('.ff-scroll').prepend($('#names-lead'));
    $('#unmatched-plate').classList.remove('in-dialog');
    namesHome.insertBefore($('#unmatched-plate'), $('#section-pager'));   // back to its place, last of the sections
    redrawTrail();
  });
  $('#names-later').addEventListener('click', () => namesDialog.close());
  $('#names-close').addEventListener('click', () => namesDialog.close());
  namesDialog.addEventListener('click', e => { if (e.target === namesDialog) namesDialog.close(); });   // a click outside it

  /** Sends a request to Lyrebird, the AI middleman. Throws if it can't be reached. */
  async function askLyrebird(payload) {
    // The fast Lyrebird (Cloudflare Worker) first, then the Apps Script one if the first can't be
    // reached, replies with an error, or couldn't reach the AI (two places, so one failing isn't fatal).
    // A real answer, including "today's limit is reached" or "not a valid question", is final.
    const urls = [LYREBIRD_FAST_URL, LYREBIRD_URL].filter(Boolean);
    if (!urls.length) throw new Error('the AI isn\'t set up on this site yet');
    let problem = null;
    for (const url of urls) {
      try {
        // text/plain keeps this a "simple" request, which both accept from other websites
        const res = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'text/plain;charset=utf-8' }, body: JSON.stringify(payload) });
        if (!res.ok) throw new Error('the AI service replied with an error (HTTP ' + res.status + ')');
        const reply = await res.json();
        if (reply.ok === false && ['ai-unavailable', 'not-configured', 'ebird-unavailable'].includes(reply.error) && url !== urls.at(-1)) {
          problem = new Error(reply.message || reply.error);
          continue;                                    // the other Lyrebird may manage it
        }
        return reply;
      } catch (e) { problem = e; }
    }
    throw problem;
  }

  // Shown when Lyrebird's first-choice model was out of quota or busy and a backup answered
  const backupNote = model => '<p class="backup-note">Answered by a backup AI model (' +
    esc(String(model || 'unknown').replace(/^groq:/, '')) + '), which may be less accurate. Worth a closer look.</p>';

  async function suggest(li, u) {
    const btn = li.querySelector('[data-act="suggest"]'), out = li.querySelector('.um-result');
    btn.disabled = true;
    out.innerHTML = '<p class="working">Comparing with AviList…</p>';
    await new Promise(r => setTimeout(r, 30));          // let the page update before the slow step
    if (!matching) matching = speciesForMatching_(checklist);
    const ebird = { sci: u.sci, common: u.common };
    const prep = prepareSuggestion_(ebird, matching);   // string matching and shortlist, on this computer
    let d = prep.final, backup = null;
    if (!d) {
      out.innerHTML = '<p class="working">Checking with Lyrebird…</p>';
      let ans;
      try {
        const reply = await askLyrebird({ action: 'nameFix', ebird, shortlist: prep.shortlist.map(c => ({ sci: c.sci, common: c.common })) });
        ans = answerFromLyrebird_(reply, prep.shortlist);
        backup = reply.backup ? reply.model : null;
      } catch (e) {
        ans = { status: 'error', reason: e.message };
      }
      d = suggestionFromAnswer_(prep.str, ans);
    }
    btn.disabled = false;
    btn.textContent = 'Suggest again';
    out.innerHTML = (d.sci
      ? '<div class="suggestion"><span class="conf conf-' + d.confidence.toLowerCase() + '">' + esc(d.confidence) + '</span> ' +
          '<strong>' + esc(commonName(d.sci)) + '</strong> <span class="sci">' + esc(d.sci) + '</span>' +
          '<p class="why">' + esc(d.reason) + '</p>' + (backup ? backupNote(backup) : '') +
          '<button type="button" class="button small primary" data-act="accept" data-sci="' + esc(d.sci) + '">Accept</button></div>'
      : '<div class="suggestion"><strong>No confident match found.</strong><p class="why">' + esc(d.reason) + '</p></div>') +
      othersHtml(prep.shortlist, d.sci);
    redrawTrail();
  }

  /**
   * "Other candidates": the whole shortlist (most similar names first, then the same
   * genus), each with Use this, plus a search box for any AviList species. So the
   * right species can always be reached, even when the AI is wrong or unavailable.
   */
  function othersHtml(shortlist, suggested) {
    const rows = shortlist.map(c =>
      '<li><span><strong>' + esc(c.common) + '</strong> <span class="sci">' + esc(c.sci) + '</span>' +
        (c.sci === suggested ? ' <span class="tag">suggested</span>' : '') + '</span>' +
        '<button type="button" class="text-button" data-act="accept" data-sci="' + esc(c.sci) + '">Use this</button></li>'
    ).join('');
    return '<details class="others"><summary>' + (suggested ? 'Not right? Other candidates' : 'Choose a species') + '</summary>' +
      (rows ? '<ul class="cands">' + rows + '</ul>' : '') +
      '<div class="search-row">' +
        '<label>Or search AviList <input class="search" type="text" list="avilist-names" autocomplete="off" placeholder="Type a species name"></label>' +
        '<button type="button" class="button small" data-act="use-search">Use this</button>' +
      '</div>' +
      '<p class="search-msg" aria-live="polite"></p>' +
    '</details>';
  }

  // The search box's suggestions: every AviList species. Built the first time it's needed,
  // so the page doesn't create 11,000 options for visitors who never open it.
  function fillSpeciesNames() {
    const list = $('#avilist-names');
    if (list.options.length) return;
    list.innerHTML = checklist.species.filter(s => !s.extinct)
      .map(s => '<option value="' + esc(searchLabel_(s)) + '"></option>').join('');
  }

  function useSearch(li, u) {
    const input = li.querySelector('.search'), msg = li.querySelector('.search-msg');
    const s = findSpecies_(checklist, input.value);
    if (!s) { msg.textContent = 'No AviList species by that name. Pick one from the suggestions as you type.'; return; }
    applyFix(u.sci, s.sci);
  }

  function applyFix(ebirdSci, to) {
    const fixes = getFixes();
    if (to) fixes.set(ebirdSci.toLowerCase(), to); else fixes.delete(ebirdSci.toLowerCase());
    saveFixes(fixes);
    show(current.text, current.label, true);            // recalculate everything, staying in place
  }

  $('#unmatched-plate').addEventListener('click', e => {
    const btn = e.target.closest('button[data-act]');
    if (!btn || !current) return;
    const li = btn.closest('li[data-i]');
    const u = li ? current.d.unmatched[Number(li.dataset.i)] : null;
    if (btn.dataset.act === 'suggest' && u) suggest(li, u);
    if (btn.dataset.act === 'accept' && u) applyFix(u.sci, btn.dataset.sci);
    if (btn.dataset.act === 'ignore' && u) applyFix(u.sci, 'IGNORE');
    if (btn.dataset.act === 'use-search' && u) useSearch(li, u);
    if (btn.dataset.act === 'undo') applyFix(btn.dataset.key, null);
  });
  // Enter in a search box does the same as its Use this button
  $('#unmatched-plate').addEventListener('keydown', e => {
    if (e.key !== 'Enter' || !e.target.matches('.search') || !current) return;
    e.preventDefault();
    const li = e.target.closest('li[data-i]');
    useSearch(li, current.d.unmatched[Number(li.dataset.i)]);
  });
  // Opening "Other candidates" fills the search suggestions (once) and makes the page taller
  $('#unmatched-plate').addEventListener('toggle', e => {
    if (e.target.matches('details.others') && e.target.open) fillSpeciesNames();
    redrawTrail();
  }, true);

