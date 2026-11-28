  // ===== Part: Friends: your list shared under a code, friends added by theirs, and two lists compared (docs/js/app/75-friends.js) =====

  // What this browser remembers: your shared list's code and edit key (the key is what lets you update or
  // delete it, so it never leaves this device except to Lyrebird), and the friends you've added.
  const SHARE_KEY = 'lifelist.share', FRIENDS_KEY = 'lifelist.friends';
  const readStore = (k, fallback) => { try { return JSON.parse(localStorage.getItem(k)) || fallback; } catch (e) { return fallback; } };
  const writeStore = (k, v) => { try { if (v === null) localStorage.removeItem(k); else localStorage.setItem(k, JSON.stringify(v)); } catch (e) { /* not remembered */ } };
  const FRIEND_CODE = /^[A-Z]{3,8}-[0-9ABCDEFGHJKMNPQRSTVWXYZ]{4}-[0-9ABCDEFGHJKMNPQRSTVWXYZ]{4}$/;   // as Lyrebird's SHARE_CODE_
  const tidyCode = c => String(c || '').toUpperCase().replace(/\s+/g, '').replace(/[^A-Z0-9-]/g, '');
  const shareLink = code => location.origin + location.pathname + '?friend=' + encodeURIComponent(code);
  const isSample = () => !current || /^Sample/.test(current.label || '');
  const friendCache = new Map();                 // code -> { summary, updated }, fetched this visit
  let comparing = null;                          // the friend being compared (their code)
  let pendingFriend = null;                      // a friend's link opened before a list was loaded

  // ---------- Your list, shared ----------
  function renderShareMine() {
    const box = $('#share-mine'), mine = readStore(SHARE_KEY, null);
    if (!mine) {
      box.innerHTML = '<h3>Share your list</h3>' + (isSample()
        ? '<p class="ai-note">Load your own eBird file to share your list. (You can still add friends and compare them with the sample.)</p>'
        : '<p>Choose a name your friends will know you by. You\'ll get a code to send them.</p>' +
          '<form id="share-form" class="friend-form"><label for="share-name">Display name</label><div class="friend-form-row">' +
          '<input id="share-name" type="text" maxlength="40" autocomplete="nickname" placeholder="e.g. Milo">' +
          '<button type="submit" class="button primary">Create my code</button></div></form><p id="share-note" class="ai-note" aria-live="polite"></p>');
      return;
    }
    const stale = current && !isSample() && current.d.lifers.length !== mine.species;
    box.innerHTML = '<h3>Your shared list</h3>' +
      '<p class="share-code-big"><span>' + esc(mine.code) + '</span></p>' +
      '<p class="ai-note">Shared as <strong>' + esc(mine.name) + '</strong>, ' + num(mine.species) + ' species, updated ' + esc(date(new Date(mine.updated))) + '.</p>' +
      '<div class="share-mine-actions">' +
        '<button type="button" class="button small" data-friends-act="copy">Copy link</button>' +
        (navigator.share ? '<button type="button" class="button small" data-friends-act="send">' + SHARE_ICON + 'Send…</button>' : '') +
        (!isSample() ? '<button type="button" class="button small' + (stale ? ' primary' : '') + '" data-friends-act="update">Update with this file</button>' : '') +
        '<button type="button" class="text-button" data-friends-act="stop">Stop sharing</button></div>' +
      (stale ? '<p class="ai-note">This file has ' + num(current.d.lifers.length) + ' species; your shared list has ' + num(mine.species) + '. Update it so your friends see your latest.</p>' : '') +
      '<p id="share-note" class="ai-note" aria-live="polite"></p>';
  }

  async function sendMine(code, editKey, name) {
    const summary = shareSummary_(current.d, checklist, name);
    const reply = await askLyrebird(Object.assign({ action: 'share', op: 'put', summary }, code ? { code, editKey } : {}));
    if (!reply || !reply.ok) throw new Error((reply && reply.message) || 'no answer');
    writeStore(SHARE_KEY, { code: reply.code, editKey: editKey || reply.editKey, name: summary.name, species: summary.totals.species, updated: reply.updated || Date.now() });
  }

  $('#share-mine').addEventListener('submit', async e => {
    if (e.target.id !== 'share-form') return;
    e.preventDefault();
    const name = $('#share-name').value.trim(), note = $('#share-note');
    if (!name) { note.textContent = 'Please choose a display name first.'; return; }
    note.textContent = 'Making your code…';
    try { await sendMine('', '', name); renderShareMine(); }
    catch (err) { note.textContent = 'Sorry, your list couldn\'t be shared just now (' + err.message + ').'; }
  });

  $('#share-mine').addEventListener('click', async e => {
    const act = e.target.closest('[data-friends-act]'), mine = readStore(SHARE_KEY, null);
    if (!act || !mine) return;
    const note = () => $('#share-note');
    const what = act.dataset.friendsAct;
    if (what === 'copy') {
      try { await navigator.clipboard.writeText(shareLink(mine.code)); note().textContent = 'Link copied. Send it to a friend.'; }
      catch (err) { note().textContent = 'Your link: ' + shareLink(mine.code); }
    } else if (what === 'send') {
      navigator.share({ title: 'My life list', text: 'Compare your bird list with mine on Life List', url: shareLink(mine.code) }).catch(() => { /* closed */ });
    } else if (what === 'update') {
      note().textContent = 'Updating…';
      try { await sendMine(mine.code, mine.editKey, mine.name); renderShareMine(); note().textContent = 'Updated: your friends now see your latest list.'; }
      catch (err) { note().textContent = 'Sorry, it couldn\'t be updated just now (' + err.message + ').'; }
    } else if (what === 'stop') {
      // Deleting is permanent, so it asks first, in the page
      note().innerHTML = 'Delete your shared list? Friends with your code won\'t be able to see it any more. ' +
        '<button type="button" class="button small" data-friends-act="stop-yes">Delete it</button> <button type="button" class="text-button" data-friends-act="stop-no">Keep it</button>';
    } else if (what === 'stop-no') {
      note().textContent = '';
    } else if (what === 'stop-yes') {
      try {
        const reply = await askLyrebird({ action: 'share', op: 'delete', code: mine.code, editKey: mine.editKey });
        if (!reply || (!reply.ok && reply.error !== 'not-found')) throw new Error((reply && reply.message) || 'no answer');
        writeStore(SHARE_KEY, null);
        renderShareMine();
      } catch (err) { note().textContent = 'Sorry, it couldn\'t be deleted just now (' + err.message + ').'; }
    }
  });

  // ---------- Friends ----------
  async function fetchFriend(code) {
    if (friendCache.has(code)) return friendCache.get(code);
    const reply = await askLyrebird({ action: 'share', op: 'get', code });
    if (!reply || !reply.ok) throw new Error((reply && reply.message) || 'no answer');
    const got = { summary: reply.summary, updated: reply.updated };
    friendCache.set(code, got);
    return got;
  }

  function renderFriendList() {
    const friends = readStore(FRIENDS_KEY, []);
    $('#friend-list').innerHTML = friends.map(f => '<li><button type="button" class="friend-chip" data-friend="' + esc(f.code) + '" aria-pressed="' + (f.code === comparing) + '">' +
      esc(f.name) + '</button><button type="button" class="text-button friend-remove" data-remove="' + esc(f.code) + '" aria-label="Remove ' + esc(f.name) + '">×</button></li>').join('');
  }

  async function addFriend(raw) {
    const code = tidyCode(raw), note = $('#friend-note');
    if (!FRIEND_CODE.test(code)) { note.textContent = 'That doesn\'t look like a code: it\'s a word and eight letters or numbers, e.g. SWIFT-K7Q4-M2XD.'; return; }
    const mine = readStore(SHARE_KEY, null);
    if (mine && mine.code === code) { note.textContent = 'That\'s your own code.'; return; }
    note.textContent = 'Finding their list…';
    try {
      const got = await fetchFriend(code);
      const friends = readStore(FRIENDS_KEY, []).filter(f => f.code !== code);
      friends.push({ code, name: String(got.summary.name || 'A friend').slice(0, 40) });
      writeStore(FRIENDS_KEY, friends);
      note.textContent = '';
      $('#friend-code').value = '';
      compareWith(code);
    } catch (err) { note.textContent = 'Sorry, that list couldn\'t be found (' + err.message + ').'; }
  }

  $('#friend-form').addEventListener('submit', e => { e.preventDefault(); addFriend($('#friend-code').value); });
  $('#friend-list').addEventListener('click', e => {
    const pick = e.target.closest('[data-friend]'), drop = e.target.closest('[data-remove]');
    if (pick) compareWith(pick.dataset.friend);
    if (drop) {
      writeStore(FRIENDS_KEY, readStore(FRIENDS_KEY, []).filter(f => f.code !== drop.dataset.remove));
      if (comparing === drop.dataset.remove) { comparing = null; $('#friend-compare').innerHTML = ''; }
      renderFriendList();
      redrawTrail();
    }
  });

  // ---------- Two lists compared ----------
  async function compareWith(code) {
    comparing = code;
    renderFriendList();
    const box = $('#friend-compare');
    box.innerHTML = '<p class="working">Fetching their list…</p>' + skeleton('rows', 3);
    let got;
    try { got = await fetchFriend(code); } catch (err) {
      box.innerHTML = '<p class="ai-note">Sorry, their list couldn\'t be fetched just now (' + esc(err.message) + ').</p>';
      return;
    }
    if (comparing !== code || !current) return;
    const friend = friendLifers_(got.summary, checklist), mineIdx = current.d.lifers.map(l => l.i);
    const c = compareLists_(mineIdx, friend.lifers, checklist), who = esc(friend.name);
    const ageDays = Math.round((Date.now() - got.updated) / 86400000);
    const bird = (i, extra) => { const sp = checklist.species[i]; return '<li>' + birdIcon(sp.sci, sp.family, sp.order, 32) + '<span>' + birdButton(sp.sci, esc(sp.common)) + localNameHtml(i) +
      (extra ? '<span class="explore-when">' + extra + '</span>' : '') + '</span></li>'; };
    const theirWhen = i => { const f = friend.lifers.get(i); return f && f.date ? esc(date(new Date(f.date + 'T12:00:00'))) + (f.cc ? ' · ' + esc(countryName(f.cc)) : '') : ''; };
    const SHOW = 60, list = (ids, extra) => '<ul class="friend-birds">' + ids.slice(0, SHOW).map(i => bird(i, extra && extra(i))).join('') + '</ul>' +
      (ids.length > SHOW ? '<p class="ai-note">And ' + num(ids.length - SHOW) + ' more.</p>' : '');
    const most = Math.max(1, ...c.families.slice(0, 8).map(f => Math.max(f.mine, f.theirs)));
    box.innerHTML =
      '<h3 class="friend-head">You and ' + who + '</h3>' +
      '<p class="ai-note">' + who + '\'s list was updated ' + (ageDays <= 0 ? 'today' : ageDays === 1 ? 'yesterday' : num(ageDays) + ' days ago') +
        (ageDays > 30 ? ': it may have grown since, as it changes only when they load a newer eBird file.' : '.') +
        (friend.unknown ? ' ' + num(friend.unknown) + ' of their species aren\'t on AviList by that name, so they aren\'t compared.' : '') + '</p>' +
      '<div class="stats friend-stats">' +
        '<div class="stat kind-species"><span class="n">' + num(mineIdx.length) + '</span><span class="label">You</span></div>' +
        '<div class="stat kind-place"><span class="n">' + num(friend.lifers.size) + '</span><span class="label">' + who + '</span></div>' +
        '<div class="stat kind-other"><span class="n">' + num(c.both) + '</span><span class="label">Seen by both</span></div>' +
        '<div class="stat kind-lifer"><span class="n">' + num(c.onlyTheirs.length) + '</span><span class="label">New for you</span><span class="of">seen by ' + who + ', not you</span></div></div>' +
      (c.onlyTheirs.length ? '<section class="friend-block"><h4>Seen by ' + who + ', not by you <span>' + num(c.onlyTheirs.length) + '</span></h4>' + list(c.onlyTheirs, theirWhen) + '</section>' : '') +
      (c.families.length ? '<section class="friend-block"><h4>Where your lists differ most</h4><ul class="friend-families">' + c.families.slice(0, 8).map(f =>
        '<li><span class="ff-name">' + esc(f.family) + '</span><span class="ff-bars"><span class="bar mine" style="width:' + (f.mine / most * 100).toFixed(1) + '%"></span>' +
        '<span class="bar theirs" style="width:' + (f.theirs / most * 100).toFixed(1) + '%"></span></span><span class="ff-figs">' + num(f.mine) + ' · ' + num(f.theirs) + '</span></li>').join('') +
        '</ul><p class="ai-note"><span class="key mine"></span> You <span class="key theirs"></span> ' + who + '</p></section>' : '') +
      (c.onlyMine.length ? '<details class="friend-block"><summary>Seen by you, not by ' + who + ' (' + num(c.onlyMine.length) + ')</summary>' + list(c.onlyMine) + '</details>' : '');
    redrawTrail();
  }

  // ---------- When a list is drawn, and a friend's link ----------
  /** Called as the dashboard is drawn: your share card, your friends, and a friend's link waiting to be opened. */
  function renderFriends() {
    renderShareMine();
    renderFriendList();
    if (pendingFriend) {
      const code = pendingFriend;
      pendingFriend = null;
      addFriend(code).then(() => showSection('friends-plate', { push: true, scroll: true }));
    } else if (comparing) compareWith(comparing);
  }

  // A friend's link (…?friend=SWIFT-K7Q4-M2XD): kept until a list is loaded, then they're added and compared.
  // The code is taken out of the address, so it isn't left in the history or shared on by accident.
  (function friendLink() {
    const code = tidyCode(new URLSearchParams(location.search).get('friend'));
    if (!FRIEND_CODE.test(code)) return;
    pendingFriend = code;
    history.replaceState(null, '', location.pathname + location.hash);
    fetchFriend(code).then(got => {
      const invite = $('#friend-invite');
      invite.textContent = String(got.summary.name || 'A friend') + ' would like to compare bird lists with you. Load your eBird file (or try the sample) and you\'ll see how yours compare.';
      invite.hidden = false;
    }).catch(() => { /* shown once a list is loaded */ });
  })();
