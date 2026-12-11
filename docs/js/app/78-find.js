  // ===== Part: Find a bird, from anywhere: one search box under the title. (docs/js/app/78-find.js) =====
  // Type a bird and see, for each match: whether it's on your list (first seen, where, how often), which of your friends
  // have seen it, and its fact file a press away. Arrow keys move through the results; Escape closes them.
  const findInput = $('#bird-find-input'), findOut = $('#bird-find-results'), findSay = $('#bird-find-count');
  function findBirds() {
    const q = findInput.value;
    if (!current || plainName_(q).length < 2) { findOut.hidden = true; findOut.innerHTML = ''; findSay.textContent = ''; return; }
    const mine = new Map(current.d.lifers.map(l => [l.i, l])), stats = (current.d.stats && current.d.stats.species) || {};
    const friends = readStore(FRIENDS_KEY, []).map(f => readFriend(f.code)).filter(Boolean);
    const found = findBirds_(q, checklist, new Set(mine.keys()), 8);
    findSay.textContent = found.length ? found.length + ' bird' + (found.length === 1 ? '' : 's') + ' found' : 'No bird by that name';
    findOut.innerHTML = found.length ? found.map(i => {
      const sp = checklist.species[i], l = mine.get(i), st = stats[i];
      const who = friends.filter(r => r.friend.lifers.has(i)).map(r => r.friend.name);
      const yours = l ? 'On your list: first seen ' + date(l.date) + (st && st.firstCountry ? ', ' + countryName(st.firstCountry) : '') +
        (st && st.checklists ? ' · on ' + num(st.checklists) + ' checklist' + (st.checklists === 1 ? '' : 's') : '') : 'Not on your list yet';
      return '<li><button type="button" class="find-bird' + (l ? ' seen' : '') + '" data-find-sci="' + esc(sp.sci) + '">' + birdIcon(sp.sci, sp.family, sp.order, 40) +
        '<span class="find-text"><span class="find-name">' + esc(sp.common) + ' <i>' + esc(sp.sci) + '</i></span>' +
        '<span class="find-mine">' + esc(yours) + '</span>' +
        (who.length ? '<span class="find-friends">Seen by ' + esc(who.slice(0, 4).join(', ')) + (who.length > 4 ? ' and ' + num(who.length - 4) + ' more' : '') + '</span>' : '') +
        '</span></button></li>';
    }).join('') : '<li class="find-none">No bird by that name. Try part of it, e.g. "kingfisher".</li>';
    findOut.hidden = false;
  }
  findInput.addEventListener('input', findBirds);
  findInput.addEventListener('focus', () => { if (findInput.value) findBirds(); });
  findOut.addEventListener('click', e => {
    const b = e.target.closest('[data-find-sci]');
    if (b) { openFactFile(b.dataset.findSci, b); findOut.hidden = true; }
  });
  $('#bird-find').addEventListener('keydown', e => {
    const items = [...findOut.querySelectorAll('[data-find-sci]')], at = items.indexOf(document.activeElement);
    if (e.key === 'Escape') { findOut.hidden = true; findInput.focus(); return; }
    if (e.key === 'Enter' && e.target === findInput && items.length) { e.preventDefault(); items[0].click(); return; }
    if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp' || !items.length || findOut.hidden) return;
    e.preventDefault();
    if (e.key === 'ArrowDown') (items[at + 1] || items[0]).focus();
    else if (at <= 0) findInput.focus(); else items[at - 1].focus();
  });
  // A click anywhere else closes the results
  document.addEventListener('click', e => { if (!e.target.closest('#bird-find')) findOut.hidden = true; });

  // On a phone the search's hint is short ("Find a bird"): the long one was cut off mid-word ("…friends wh")
  (() => {
    const input = $('#bird-find-input'), long = input.placeholder, narrow = matchMedia('(max-width: 640px)');
    const fit = () => { input.placeholder = narrow.matches ? 'Find a bird' : long; };
    fit();
    if (narrow.addEventListener) narrow.addEventListener('change', fit);
  })();
