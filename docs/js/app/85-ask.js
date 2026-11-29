  // ===== Part: Ask your list. (docs/js/app/85-ask.js) =====
  // ---------- Ask your list: question -> Lyrebird -> checked query -> run here ----------
  let lastAsk = null;                  // { query, reason, backup } of the last answered question
  let askCache = null;                 // { d, data }: the tables for the file shown

  // Size, range, habitat, diet… for every species (AVONET and BIRDBASE): fetched once, when first asked
  let traitsLoading = null, traits = null;
  function loadTraits() {
    traitsLoading = traitsLoading || fetch('data/traits.json')
      .then(res => res.ok ? res.json() : null).catch(() => null)
      .then(t => { traits = t ? unpackTraits_(t) : null; $('#traits-credit').hidden = !t; });
    return traitsLoading;
  }

  async function askTables() {
    await Promise.all([loadTotals(), loadTraits()]);   // eBird totals for places; traits for species
    if (!askCache || askCache.d !== current.d || askCache.countries !== countries || askCache.totals !== regionTotals || askCache.traits !== traits) {
      askCache = { d: current.d, countries, totals: regionTotals, traits, data: askData_(current.d, checklist, countries, regionTotals, traits) };
    }
    return askCache.data;
  }

  // Tables whose rows are birds (a species, family or order) get a silhouette in the first column
  const BIRD_TABLES = ['species', 'families', 'orders'];

  /** One table cell, formatted by the kind of value; `kind` adds a silhouette (bird-icons.js). */
  function askCell(col, v, kind) {
    const empty = v === null || v === undefined || v === '' || (Array.isArray(v) && !v.length);
    const cls = col.type === 'number' ? ' class="num"' : '';
    if (empty) return '<td' + cls + '>—</td>';
    let text;
    if (col.type === 'date') text = date(new Date(v + 'T12:00:00'));
    else if (col.type === 'number') text = col.field === 'pctSeen' ? Number(v).toFixed(1) + '%' : col.field === 'year' ? String(v) : num(v);
    else if (col.type === 'yesno') text = v ? 'Yes' : 'No';
    else if (col.type === 'list') text = v.join(', ');
    else text = v;
    const latin = ['scientific', 'familyLatin', 'order'].includes(col.field);
    const words = latin ? '<span class="sci">' + esc(text) + '</span>' : esc(text);
    if (col.field === 'iucn') return '<td>' + iucnBadge(v) + '</td>';
    if (col.field === 'nest') return '<td>' + nestWithIcons(v).join(' ') + '</td>';     // each nest type with its drawing
    // Habitats get a small drawing (habitat-icons.js)
    if (col.field === 'habitat' && HABITAT_ICONS_[v]) {
      return '<td><span class="with-icon"><span class="icon habitat" title="' + esc(HABITAT_ICONS_[v].label) + '">' +
        habitatIconSvg_(v, 20) + '</span>' + words + '</span></td>';
    }
    if (!kind) return '<td' + cls + '>' + words + '</td>';
    // Species rows: the bird's sticker, and its name opens the fact file. Families and orders: a silhouette.
    return '<td' + cls + '><span class="with-icon">' + birdIcon(kind.sci, kind.familyLatin, kind.order, 28) +
      (kind.sci ? birdButton(kind.sci, words) + localNameHtml(checklist.bySci.get(String(kind.sci).toLowerCase())) : words) + '</span></td>';
  }

  async function renderAsk() {
    if (!lastAsk || !current) return;
    const data = await askTables();
    if (!lastAsk || !current) return;                    // cleared while the totals loaded
    const q = lastAsk.query, res = runQuery_(q, data);
    const noun = ASK_TABLES_[q.table].noun[res.total === 1 ? 0 : 1];
    const sciCol = q.table === 'species' ? res.columns.findIndex(c => c.field === 'scientific') : -1;   // species rows open fact files
    $('#ask-result').innerHTML =
      '<div class="understood"><span class="label">Understood as</span>' + (lastAsk.followed ? '<span class="followed">Following on from “' + esc(lastAsk.followed) + '”: </span>' : '') + esc(describeQuery_(q)) +
        (lastAsk.backup ? backupNote(lastAsk.backup) : '') +
        '<span class="total">' + (!res.total ? 'None found'
          : res.total > res.rows.length ? 'Showing ' + num(res.rows.length) + ' of ' + num(res.total) + ' ' + ASK_TABLES_[q.table].noun[1] + ' found'
            : num(res.total) + ' ' + noun + ' found') + '</span></div>' +
      (res.rows.length
        ? '<div class="table-wrap"><table class="ask-table"><thead><tr>' +
            res.columns.map(c => '<th' + (c.type === 'number' ? ' class="num"' : '') + ' scope="col">' + esc(c.label) + '</th>').join('') +
          '</tr></thead><tbody>' +
            res.rows.map((r, ri) => '<tr>' + r.map((v, i) => i === 0 && BIRD_TABLES.includes(q.table)
              ? askCell(res.columns[i], v, Object.assign({ sci: sciCol >= 0 ? r[sciCol] : '' }, res.kinds[ri])) : askCell(res.columns[i], v)).join('') + '</tr>').join('') +
          '</tbody></table></div>'
        : '') +
      // Only when the question didn't say how many: a hint that more can be asked for
      (res.total > res.rows.length && q.limit === ASK.DEFAULT_LIMIT
        ? '<p class="ask-more">To see more, add how many to your question, e.g. “… show 100”.</p>' : '') +
      followBox();
    redrawTrail();
  }

  // ---------- Follow-ups: a box of their own under each answer ("and which of those were in Spain?") ----------
  // Lyrebird is given the question before and the checked query it became, and the new query is checked like any other.
  // The main box above always starts a new question.
  let followOn = null;                             // { question, query } of the answer shown
  let followProblem = '';                          // why a follow-up couldn't be answered (the answer before stays)
  const followBox = () => '<form class="ask-followup" data-ask-followup>' +
    '<label for="ask-followup-input">Ask a follow-up about these results</label>' +
    '<div class="ask-followup-row"><input id="ask-followup-input" type="text" maxlength="300" autocomplete="off" placeholder="e.g. and which of those were in Spain?">' +
    '<button type="submit" class="button">Ask</button></div>' + (followProblem ? '<p class="ask-problem">' + followProblem + '</p>' : '') + '</form>';
  $('#ask-result').addEventListener('submit', e => {
    if (!e.target.matches('[data-ask-followup]')) return;
    e.preventDefault();
    ask($('#ask-followup-input').value, false);
  });

  async function ask(question, fresh) {
    const text = String(question || '').trim();
    if (!text || !current) return;
    const previous = !fresh && followOn ? followOn : null;
    const btn = $('#ask-button'), out = $('#ask-result');
    btn.disabled = true;
    followProblem = '';
    if (previous) {                                  // a follow-up: the answer stays in view while the next one comes
      const f = out.querySelector('[data-ask-followup]');
      f.querySelectorAll('input, button').forEach(x => { x.disabled = true; });
      f.insertAdjacentHTML('beforeend', '<p class="working">Asking Lyrebird…</p>');
    } else out.innerHTML = '<p class="working">Asking Lyrebird…</p>' + skeleton('rows', 4);
    let ans;
    try {
      const reply = await askLyrebird(Object.assign({ action: 'query', question: text.slice(0, ASK.MAX_QUESTION) }, previous ? { previous } : {}));
      ans = queryFromLyrebird_(reply);
      ans.backup = reply.backup ? reply.model : null;
      ans.followed = previous ? previous.question : '';
    } catch (e) {
      ans = { status: 'error', reason: e.message };
    }
    btn.disabled = false;
    if (ans.status === 'query') {
      lastAsk = ans;
      followOn = { question: text, query: ans.query };
      renderAsk();
      return;
    }
    const why = {
      cannot: 'That question can\'t be answered from your list yet.',
      invalid: 'The AI\'s answer didn\'t pass the checks, so it wasn\'t run.',
      error: 'Lyrebird couldn\'t answer just now.',
    }[ans.status];
    if (previous && lastAsk) {                       // a follow-up that couldn't be answered: the answer before stays, with why
      followProblem = '<strong>' + esc(why) + '</strong> ' + esc(ans.reason);
      renderAsk();
      return;
    }
    lastAsk = null;
    followOn = null;
    out.innerHTML = '<p class="ask-problem"><strong>' + esc(why) + '</strong> ' + esc(ans.reason) +
      (ans.status === 'error' ? '' : '<br>Try asking about species, families, orders, countries, states and counties, years or months.') + '</p>';
    redrawTrail();
  }

  $('#ask-form').addEventListener('submit', e => { e.preventDefault(); ask($('#ask-input').value, true); });   // always a new question
  document.querySelector('.ask-examples').addEventListener('click', e => {
    const chip = e.target.closest('.chip');
    if (!chip) return;
    $('#ask-input').value = chip.textContent;
    ask(chip.textContent, true);                     // an example is always a question of its own
  });

