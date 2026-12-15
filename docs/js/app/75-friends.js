  // ===== Part: Friends: your list shared under a code, friends added by theirs, a leaderboard, what's new, their latest trips (docs/js/app/75-friends.js) =====

  // What this browser remembers: your shared list's code and edit key (the key is what lets you update or
  // delete it, so it never leaves this device except to Lyrebird), and the friends you've added
  // ({code, name, seen}: seen is the update of theirs you last looked at, so a newer one can be flagged).
  const SHARE_KEY = 'lifelist.share', FRIENDS_KEY = 'lifelist.friends', COMPARING_KEY = 'lifelist.comparing';
  const readStore = (k, fallback) => { try { return JSON.parse(localStorage.getItem(k)) || fallback; } catch (e) { return fallback; } };
  const SYNC_KEY = 'lifelist.synced';           // { changed: when your friends or settings last changed here }
  const putStore = (k, v) => { try { if (v === null) localStorage.removeItem(k); else localStorage.setItem(k, JSON.stringify(v)); } catch (e) { /* not remembered */ } };
  // Your friends and settings, changed here, are kept on Lyrebird for your other devices (a moment later, once)
  const writeStore = (k, v) => { putStore(k, v); if (k === FRIENDS_KEY || k === SHARE_KEY) changedHere(); };
  const FRIEND_CODE = /^[A-Z]{3,12}-[0-9ABCDEFGHJKMNPQRSTVWXYZ]{4}-[0-9ABCDEFGHJKMNPQRSTVWXYZ]{4}$/;   // as Lyrebird's SHARE_CODE_
  const tidyCode = c => String(c || '').toUpperCase().replace(/\s+/g, '').replace(/[^A-Z0-9-]/g, '');
  const shareLink = code => location.origin + location.pathname + '?friend=' + encodeURIComponent(code);
  const isSample = () => !current || /^Sample/.test(current.label || '');
  const friendCache = new Map();                 // code -> { summary, updated, since } or { gone: true }, fetched this visit
  let comparing = null;                          // the friend being compared (their code)
  let pendingFriend = null;                      // a friend's link opened before a list was loaded
  const ago = t => { const n = Math.round((Date.now() - t) / 86400000); return n <= 0 ? 'today' : n === 1 ? 'yesterday' : n < 60 ? num(n) + ' days ago' : date(new Date(t)); };
  const countryList = ccs => ccs.map(cc => esc(countryName(cc))).join(', ');
  const mySpecies = () => new Set(current ? current.d.lifers.map(l => l.i) : []);

  /** A friend's shared list, read into checklist species (once per update of theirs). */
  const readCache = new Map();
  function readFriend(code) {
    const got = friendCache.get(code);
    if (!got || got.gone) return null;
    const key = code + '@' + got.updated;
    if (!readCache.has(key)) {
      const friend = friendLifers_(got.summary, checklist);
      readCache.set(key, { friend, totals: friendTotals_(friend.lifers, checklist), added: got.since ? speciesFromKeys_(got.since.added, checklist).found : [] });
    }
    return Object.assign({ code, updated: got.updated, since: got.since, summary: got.summary }, readCache.get(key));
  }
  /** Each friend's lifers in a year (for the year's story), from their lists as fetched this visit. */
  function friendsYearLifers(year) {
    return readStore(FRIENDS_KEY, []).map(f => {
      const r = readFriend(f.code);
      if (!r) return null;
      let n = 0;
      r.friend.lifers.forEach(l => { if (String(l.date).slice(0, 4) === String(year)) n++; });
      return { name: f.name || r.friend.name, lifers: n };
    }).filter(Boolean);
  }
  /** True if a friend has updated since you last looked, with species added. */
  const hasNew = f => { const r = readFriend(f.code); return !!(r && r.added.length && r.updated > (f.seen || 0)); };

  // ---------- Your list, shared ----------
  const DEVICE_PASTE = '<p class="device-paste ai-note">Already sharing on another device (or in the app)? <button type="button" class="text-button" data-device-paste>Paste your device key</button> to use the same code and friends here.</p>';
  // What friends can see beyond your species: each a short title, with what it shares underneath. Shown
  // together in one box, so they're easy to find when setting up and easy to change later.
  const SHARE_CHOICES = [
    { id: 'share-trip', key: 'trip', on: true, title: 'My latest trip', detail: 'Its dates, countries and birds, but no places' },
    { id: 'share-states', key: 'states', on: true, title: 'States and provinces', detail: 'Where I\'ve seen each bird, by eBird\'s region codes only, so friends can compare a state' },
    { id: 'share-together', key: 'together', on: false, title: 'Days we birded together', detail: 'A scrambled fingerprint of each outing\'s day and place, never the place itself. It works with friends who tick this too' },
    { id: 'share-names', key: 'names', on: false, title: 'Names of my best place and checklist', detail: 'Otherwise just their county. Leave this off if it\'s your home or garden' },
  ];
  const shareChoices = mine => '<fieldset class="share-choices"><legend>What your friends can see</legend>' +
    '<p class="ai-note">Your species always. Then, if you choose:</p>' +
    SHARE_CHOICES.map(c => '<label class="share-choice"><input type="checkbox" id="' + c.id + '"' + ((mine ? mine[c.key] : c.on) ? ' checked' : '') + '>' +
      '<span><strong>' + c.title + '</strong><span class="share-choice-detail">' + c.detail + '</span></span></label>').join('') +
    '</fieldset>';
  const AUTO_NOTE = 'Your shared list updates by itself whenever you load a newer eBird file.';
  function renderShareMine() {
    const box = $('#share-mine'), mine = readStore(SHARE_KEY, null);
    if (!mine) {
      box.innerHTML = '<h3>Share your list</h3>' + (isSample()
        ? '<p class="ai-note">Load your own eBird file to share your list. (You can still add friends and compare them with the sample.)</p>' + DEVICE_PASTE
        : '<p>Choose a name your friends will know you by. You\'ll get a code to send them. <button type="button" class="text-button" data-fold="privacy">What\'s shared, and how to delete it</button></p>' +
          '<form id="share-form" class="friend-form"><label for="share-name">Display name</label><div class="friend-form-row">' +
          '<input id="share-name" type="text" maxlength="40" autocomplete="nickname" placeholder="e.g. Milo">' +
          '<button type="submit" class="button primary">Create my code</button></div>' +
          shareChoices(null) + birdPicker() + colourPicker('green') +
          '<p class="ai-note">' + AUTO_NOTE + '</p></form>' +
          '<p id="share-note" class="ai-note" aria-live="polite"></p>' + DEVICE_PASTE);
      return;
    }
    const stale = current && !isSample() && current.d.lifers.length !== mine.species;
    box.innerHTML = '<h3>Your shared list</h3>' +
      '<p class="share-code-big">' + avatar(lookOf({ you: true }), 44, mine.name) + '<span class="share-code">' + esc(mine.code) + '</span></p>' +
      '<p class="ai-note">Shared as <strong>' + esc(mine.name) + '</strong>, ' + num(mine.species) + ' species' +
        (mine.trip && mine.tripText ? ' and your latest trip (' + esc(mine.tripText) + ')' : '') + ', updated ' + esc(date(new Date(mine.updated))) + '.' +
        (!isSample() ? ' ' + AUTO_NOTE : '') + '</p>' +
      '<div class="share-mine-actions">' +
        '<button type="button" class="button small" data-friends-act="copy">Copy link</button>' +
        (navigator.share ? '<button type="button" class="button small" data-friends-act="send">' + SHARE_ICON + 'Send…</button>' : '') +
        (!isSample() ? '<button type="button" class="button small' + (stale ? ' primary' : '') + '" data-friends-act="update">Update with this file</button>' : '') +
        '<button type="button" class="text-button" data-friends-act="device">Use on another device</button>' +
        (!isSample() ? '<button type="button" class="text-button" data-friends-act="recode">Change my code</button>' : '') +
        '<button type="button" class="text-button" data-friends-act="stop">Stop sharing</button></div>' +
      '<p id="sync-state" class="sync-state"></p>' +
      '<div id="recode-box" hidden></div><div id="device-box" class="device-box" hidden></div>' +
      (!isSample() ? '<div class="share-look-now">' + colourPicker(mine.colour || lookOf({ you: true }).colour) + '</div>' +
        shareChoices(mine) : '') +
      '<p class="ai-note"><button type="button" class="text-button" data-fold="privacy">What\'s shared, and how to delete it</button></p>' +
      (stale ? '<p class="ai-note">This file has ' + num(current.d.lifers.length) + ' species; your shared list has ' + num(mine.species) + '. Update it so your friends see your latest.</p>' : '') +
      '<p id="share-note" class="ai-note" aria-live="polite"></p>';
    renderSyncState();
  }

  // ---------- Your code's bird: picked from a wall of your own birds, or a surprise ----------
  let codeChoices = [], codeWord = '';             // '' = surprise me
  const PICK_FIRST = 32;
  function birdPicker() {
    const hasSticker = i => !!stickerFor_(checklist.species[i], stickers);
    codeChoices = shareWordChoices_(current.d.lifers, checklist, hasSticker, 80);
    codeWord = '';
    const tile = (c, k) => codeTile(c, k >= PICK_FIRST);
    const mineCount = codeChoices.filter(c => c.mine).length;
    return '<fieldset class="code-pick"><legend>Your code\'s bird</legend>' +
      '<p class="ai-note">Pick one of your birds to start your code; the rest is random. ' +
        (mineCount < codeChoices.length ? 'Your list has ' + num(mineCount) + ' to choose from, so some well-known birds (faded) fill the wall.' : '') + '</p>' +
      '<label class="code-search-label"><span class="visually-hidden">Search for a bird</span><input type="search" class="code-search" placeholder="Search for a bird, e.g. Puffin" autocomplete="off"></label>' +
      '<div class="code-birds code-results" role="radiogroup" aria-label="Birds found" hidden></div>' +
      '<div class="code-birds code-wall" role="radiogroup" aria-label="Your code\'s bird">' +
        '<button type="button" class="code-bird surprise" role="radio" aria-checked="true" data-word=""><span class="code-dice" aria-hidden="true">?</span><span class="code-word">Surprise me</span></button>' +
        codeChoices.map(tile).join('') + '</div>' +
      (codeChoices.length > PICK_FIRST ? '<button type="button" class="text-button" data-code-more>Show all ' + num(codeChoices.length) + ' birds</button>' : '') +
      '<p class="code-preview">Your code will look like <strong id="code-preview">a bird from your list, then 8 random letters and numbers</strong></p></fieldset>';
  }
  function codeTile(c, hidden) {
    const sp = checklist.species[c.i];
    return '<button type="button" class="code-bird' + (c.mine ? '' : ' extra') + '" role="radio" aria-checked="' + (c.word === codeWord && codeWord !== '') + '" data-word="' + c.word + '" data-i="' + c.i + '"' +
      ' title="' + esc(sp.common) + (c.mine ? '' : ' (not on your list yet)') + '"' + (hidden ? ' hidden' : '') + '>' +
      birdIcon(sp.sci, sp.family, sp.order, 56) + '<span class="code-word">' + c.word + '</span>' +
      (c.found ? '<span class="code-name">' + esc(sp.common) + '</span>' : '') + '</button>';
  }

  // Search for a bird: any living bird whose name matches, your own first; one per code word
  const plainName = s => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z ]+/g, ' ').replace(/\s+/g, ' ').trim();
  $('#share-mine').addEventListener('input', e => {
    if (!e.target.classList.contains('code-search')) return;
    const box = e.target.closest('.code-pick'), q = plainName(e.target.value);
    const results = box.querySelector('.code-results'), wall = box.querySelector('.code-wall'), more = box.querySelector('[data-code-more]');
    if (q.length < 2) { results.hidden = true; wall.hidden = false; if (more) more.hidden = false; return; }
    const mine = mySpecies(), seen = new Map();
    checklist.species.forEach(sp => {
      if (sp.extinct) return;
      const name = plainName(sp.common), at = (' ' + name).indexOf(' ' + q);
      if (at < 0 && !name.includes(q)) return;
      const word = shareWord_(sp.common);
      if (!/^[A-Z]{3,12}$/.test(word)) return;
      const c = { word, i: sp.i, mine: mine.has(sp.i), found: true, rank: (mine.has(sp.i) ? 0 : 2) + (at >= 0 ? 0 : 1) };
      const had = seen.get(word);
      if (!had || c.rank < had.rank) seen.set(word, c);
    });
    const found = [...seen.values()].sort((a, b) => a.rank - b.rank || a.word.localeCompare(b.word)).slice(0, 24);
    results.innerHTML = found.length ? found.map(c => codeTile(c, false)).join('') : '<p class="ai-note">No bird by that name. Try another, or pick from the wall.</p>';
    results.hidden = false;
    wall.hidden = true;
    if (more) more.hidden = true;
    redrawTrail();
  });
  // Enter in the search box picks the first bird found, rather than sending the form
  $('#share-mine').addEventListener('keydown', e => {
    if (e.key !== 'Enter' || !e.target.classList.contains('code-search')) return;
    e.preventDefault();
    const first = e.target.closest('.code-pick').querySelector('.code-results:not([hidden]) .code-bird');
    if (first) first.click();
  });

  $('#share-mine').addEventListener('click', e => {
    const pick = e.target.closest('.code-bird'), more = e.target.closest('[data-code-more]');
    if (more) { $('#share-mine').querySelectorAll('.code-wall .code-bird[hidden]').forEach(b => { b.hidden = false; }); more.remove(); redrawTrail(); return; }
    if (!pick) return;
    codeWord = pick.dataset.word;
    codeBirdI = pick.dataset.i ? Number(pick.dataset.i) : null;
    $('#share-mine').querySelectorAll('.code-bird').forEach(b => b.setAttribute('aria-checked', String(b === pick)));
    $('#code-preview').textContent = codeWord ? codeWord + '-····-····' : 'a bird from your list, then 8 random letters and numbers';
  });

  /** The bird picked, or for Surprise me one of the birds on the wall at random (your own, where there are any). */
  let codeBirdI = null;                           // the species picked (its picture becomes yours)
  function chosenWord(avoid) {
    if (codeWord) return codeWord;
    const own = codeChoices.filter(c => c.mine && c.word !== avoid), pool = own.length ? own : codeChoices.filter(c => c.word !== avoid);
    const c = pool.length ? pool[Math.floor(Math.random() * pool.length)] : null;
    codeBirdI = c ? c.i : null;
    return c ? c.word : '';
  }
  const keyOf = i => (i === null || i === undefined ? undefined : checklist.species[i].code || checklist.species[i].sci);

  // ---------- Your colour: a swatch, shown on your card and round your picture ----------
  let codeColour = 'green';
  function colourPicker(current) {
    codeColour = current || codeColour;
    return '<fieldset class="colour-pick"><legend>Your colour</legend><div class="colour-swatches" role="radiogroup" aria-label="Your colour">' +
      SHARE_COLOURS_.map(([id, hex]) => '<button type="button" class="colour-swatch" role="radio" aria-checked="' + (id === codeColour) + '" data-colour="' + id + '" style="--swatch:' + hex + '" title="' + id + '">' +
        '<span class="visually-hidden">' + id + '</span></button>').join('') + '</div></fieldset>';
  }
  $('#share-mine').addEventListener('click', async e => {
    const sw = e.target.closest('[data-colour]');
    if (!sw) return;
    codeColour = sw.dataset.colour;
    sw.parentElement.querySelectorAll('[data-colour]').forEach(b => b.setAttribute('aria-checked', String(b === sw)));
    // On a list already shared, the new colour is saved straight away
    const mine = readStore(SHARE_KEY, null);
    if (!mine || isSample() || !sw.closest('.share-look-now')) return;
    $('#share-note').textContent = 'Changing your colour…';
    try { await sendMine(mine.code, mine.editKey, mine.name, mine.trip, '', mine.names, { colour: codeColour, bird: mine.bird }); renderShareMine(); $('#share-note').textContent = 'Your colour is changed.'; }
    catch (err) { $('#share-note').textContent = 'Sorry, your colour couldn\'t be changed just now (' + err.message + ').'; }
  });

  /** How someone appears: their colour and picture (avatar), from their shared list, or yours from what you chose. */
  const hasStickerI = i => !!stickerFor_(checklist.species[i], stickers);
  function lookOf(person) {
    if (person.you) {
      const mine = readStore(SHARE_KEY, null);
      return mine ? shareLook_({ look: { colour: mine.colour, bird: mine.bird } }, mine.code, checklist, hasStickerI) : { colour: 'green', hex: SHARE_COLOURS_[0][1], i: null };
    }
    return shareLook_(person.summary, person.code, checklist, hasStickerI);
  }
  function avatar(look, size, name) {
    const sp = look.i !== null && look.i !== undefined ? checklist.species[look.i] : null;
    return '<span class="avatar" style="--person:' + look.hex + ';--size:' + size + 'px" aria-hidden="true">' +
      (sp ? birdIcon(sp.sci, sp.family, sp.order, Math.round(size * 0.9)) : '<span class="avatar-letter">' + esc(String(name || '?').trim().charAt(0).toUpperCase()) + '</span>') + '</span>';
  }

  /** Your bests (day, trip, place, most-logged bird), worked out once per file. */
  let bestsFor = null, bestsCache = null;
  function myBests() {
    if (bestsFor !== current) {
      bestsFor = current;
      bestsCache = bests_(current.d, current.rows, { bySci: checklist.bySci, byCommon: checklist.byCommon, fixes: getFixes() }, checklist);
    }
    return bestsCache;
  }

  /** Your latest trip (the one Your trips opens on), as friends will see it. */
  function myTrip() {
    const o = latestOuting_(current.d.outings);
    if (!o) return null;
    const index = { bySci: checklist.bySci, byCommon: checklist.byCommon, fixes: getFixes() };
    return shareTrip_(dayReport_(current.rows, index, o.from, o.to, new Map()), checklist);
  }

  // ---------- Birding together: your outings as scrambled fingerprints (a day and a square about 2 km across) ----------
  let spotsFor = null, spotsCache = null, hashCache = null;
  function mySpots() {
    if (spotsFor !== current) {
      spotsFor = current; hashCache = null;
      spotsCache = outingSpots_(current.rows, { bySci: checklist.bySci, byCommon: checklist.byCommon, fixes: getFixes() });
    }
    return spotsCache;
  }
  /** SHA-256 of a fingerprint, cut to 10 hex characters: enough that two outings never match by chance. */
  async function togetherHash(key) {
    const b = await crypto.subtle.digest('SHA-256', new TextEncoder().encode('lifelist-together|' + key));
    return [...new Uint8Array(b).slice(0, 5)].map(x => x.toString(16).padStart(2, '0')).join('');
  }
  /** Every key your outings look for (each square and the 8 around it), scrambled once per file. */
  async function myHashes() {
    const spots = mySpots();
    if (!hashCache) {
      const keys = [...new Set(spots.flatMap(togetherNear_))], map = new Map();
      for (let k = 0; k < keys.length; k += 2000) {
        const part = keys.slice(k, k + 2000), hs = await Promise.all(part.map(togetherHash));
        part.forEach((key, j) => map.set(key, hs[j]));
      }
      hashCache = map;
    }
    return hashCache;
  }
  async function myTogether() { const map = await myHashes(); return mySpots().map(s => map.get(s.key)); }

  /** The date of your newest lifer in this file ("2026-11-03"), to tell a newer file from an older one. */
  const newestLifer = () => current.d.lifers.reduce((m, l) => { const d = l.date ? isoDay_(l.date) : ''; return d > m ? d : m; }, '');
  /** A newer file loaded (more species, or a newer lifer than the list you shared): your shared list updates by itself. */
  let autoFor = null;
  async function autoUpdateMine() {
    const mine = readStore(SHARE_KEY, null);
    if (!mine || !current || isSample() || autoFor === current) return;
    autoFor = current;
    const newer = current.d.lifers.length > (mine.species || 0) || (mine.latest && newestLifer() > mine.latest);
    if (!newer) return;
    try {
      await sendMine(mine.code, mine.editKey, mine.name, mine.trip, '', mine.names);
      renderShareMine();
      $('#share-note').textContent = 'Your shared list was updated with this file: ' + num(current.d.lifers.length) + ' species.';
    } catch (e) { /* the Update button is still there */ }
  }

  async function sendMine(code, editKey, name, withTrip, word, names, look, together, states) {
    const trip = withTrip ? myTrip() : null, was = readStore(SHARE_KEY, null) || {};
    const withTogether = together === undefined ? !!was.together : !!together;
    const withStates = states === undefined ? !!was.states : !!states;
    const lk = look || { colour: was.colour, bird: was.bird };
    const summary = shareSummary_(current.d, checklist, name, undefined, trip, Object.assign({}, myBests(), { names: !!names }),
      lk.colour || lk.bird ? Object.assign({}, lk.colour ? { colour: lk.colour } : {}, lk.bird ? { bird: lk.bird } : {}) : null);
    if (was.wants) summary.wants = was.wants;                       // your most-wanted birds stay on your list
    if (withTogether) summary.together = await myTogether();
    if (withStates) summary.states = sharedStates_(current.d);          // the states each bird was seen in, if you chose
    const reply = await askLyrebird(Object.assign({ action: 'share', op: 'put', summary }, code ? { code, editKey } : word ? { word } : {}));
    if (!reply || !reply.ok) throw new Error((reply && reply.message) || 'no answer');
    writeStore(SHARE_KEY, { code: reply.code, editKey: editKey || reply.editKey, name: summary.name, species: summary.totals.species,
      trip: !!withTrip, names: !!names, together: withTogether, states: withStates, latest: newestLifer(), colour: lk.colour, bird: lk.bird, tripText: trip ? rangeText(trip.from, trip.to) : '', updated: reply.updated || Date.now() });
    renderBoard();                                 // your name on the leaderboard
    renderWants();                                 // and you can choose your most-wanted birds
  }

  $('#share-mine').addEventListener('submit', async e => {
    if (e.target.id !== 'share-form') return;
    e.preventDefault();
    const name = $('#share-name').value.trim(), note = $('#share-note');
    if (!name) { note.textContent = 'Please choose a display name first.'; return; }
    note.textContent = 'Making your code…';
    const word = chosenWord();
    try {
      await sendMine('', '', name, $('#share-trip').checked, word, $('#share-names').checked, { colour: codeColour, bird: keyOf(codeBirdI) }, $('#share-together').checked, $('#share-states').checked);
      showSyncChoice(); sendList();                                            // your list to your other devices, if you chose that
      renderShareMine();
      tellAdded(readStore(FRIENDS_KEY, []).map(f => f.code));          // friends you'd already added can now add you back
    }
    catch (err) { note.textContent = 'Sorry, your list couldn\'t be shared just now (' + err.message + ').'; }
  });

  // Ticking or unticking one of What your friends can see, on a list already shared, updates it straight away
  $('#share-mine').addEventListener('change', async e => {
    const mine = readStore(SHARE_KEY, null), id = e.target.id;
    if (!['share-trip', 'share-names', 'share-together', 'share-states'].includes(id) || !mine || isSample()) return;
    const on = e.target.checked, trip = id === 'share-trip' ? on : mine.trip, names = id === 'share-names' ? on : mine.names;
    const together = id === 'share-together' ? on : !!mine.together, states = id === 'share-states' ? on : !!mine.states;
    const say = id === 'share-trip' ? (on ? ['Adding your latest trip…', 'Your latest trip is shared.'] : ['Taking your latest trip off…', 'Your latest trip is no longer shared.'])
      : id === 'share-states' ? (on ? ['Adding the states…', 'Friends can now compare your lists for a state.'] : ['Taking the states off…', 'Your list no longer says which states you saw each bird in.'])
      : id === 'share-together' ? (on ? ['Adding your outings\' fingerprints…', 'Friends who tick it too can now find the days you birded together.'] : ['Taking the fingerprints off…', 'Your outings are no longer matched with friends\'.'])
      : (on ? ['Adding the names…', 'Your best place and checklist are named.'] : ['Taking the names off…', 'Your best place and checklist show just their area.']);
    $('#share-note').textContent = say[0];
    try {
      await sendMine(mine.code, mine.editKey, mine.name, trip, '', names, undefined, together, states);
      renderShareMine(); $('#share-note').textContent = say[1];
      if (id === 'share-together' && comparing) renderTogether(comparing);
    }
    catch (err) { e.target.checked = !on; $('#share-note').textContent = 'Sorry, that couldn\'t be changed just now (' + err.message + ').'; }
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
      try { await sendMine(mine.code, mine.editKey, mine.name, mine.trip, '', mine.names); renderShareMine(); note().textContent = 'Updated: your friends now see your latest list.'; }
      catch (err) { note().textContent = 'Sorry, it couldn\'t be updated just now (' + err.message + ').'; }
    } else if (what === 'device') {
      // Your code on another device: a link (computers, Android) or a device key to paste (an iPhone's app)
      const box = $('#device-box');
      box.innerHTML = '<p><strong>Use your code on another device</strong>, with your friends, colour and settings.</p>' +
        '<div class="share-mine-actions"><button type="button" class="button small" data-device-copy="link">Copy the device link</button>' +
        '<button type="button" class="button small" data-device-copy="key">Copy the device key</button></div>' +
        '<p class="ai-note">Open the link on your other device, or paste the key there (in Friends, press Paste). On an iPhone, copy the key in Safari, then paste it in the app. ' +
        '<strong>Keep both private:</strong> they work like a password, letting whoever has them change or delete your shared list. Send them only to yourself, never to friends (they need just your code).</p>';
      box.hidden = !box.hidden;
      redrawTrail();
    } else if (what === 'recode') {
      // A new code: the same wall of your birds (or another surprise); the old code stops working
      const box = $('#recode-box');
      box.innerHTML = birdPicker() + '<p class="ai-note">Friends who have your current code will need the new one: your list moves to it, and the old code stops working.</p>' +
        '<div class="share-mine-actions"><button type="button" class="button small primary" data-friends-act="recode-yes">Change it</button>' +
        '<button type="button" class="text-button" data-friends-act="recode-no">Keep ' + esc(mine.code) + '</button></div>';
      box.hidden = false;
      act.hidden = true;
      redrawTrail();
    } else if (what === 'recode-no') {
      renderShareMine();
      redrawTrail();
    } else if (what === 'recode-yes') {
      act.disabled = true;
      note().textContent = 'Making your new code…';
      try {
        const reply = await askLyrebird({ action: 'share', op: 'recode', code: mine.code, editKey: mine.editKey, word: chosenWord(mine.code.split('-')[0]) });
        if (!reply || !reply.ok) throw new Error((reply && reply.message) || 'no answer');
        writeStore(SHARE_KEY, Object.assign(mine, { code: reply.code }));
        // Your picture follows your code's new bird
        await sendMine(reply.code, mine.editKey, mine.name, mine.trip, '', mine.names, { colour: mine.colour, bird: keyOf(codeBirdI) }).catch(() => {});
        renderShareMine();
        note().textContent = 'Your new code is ' + reply.code + '. Send it (or the link) to your friends again.';
        redrawTrail();
      } catch (err) { act.disabled = false; note().textContent = 'Sorry, your code couldn\'t be changed just now (' + err.message + ').'; }
    } else if (what === 'stop') {
      // Deleting is permanent, so it asks first, in the page
      note().innerHTML = 'Delete your shared list? Friends with your code won\'t be able to see it any more, and your other devices will stop keeping your list in step. ' +
        '<button type="button" class="button small" data-friends-act="stop-yes">Delete it</button> <button type="button" class="text-button" data-friends-act="stop-no">Keep it</button>';
    } else if (what === 'stop-no') {
      note().textContent = '';
    } else if (what === 'stop-yes') {
      try {
        const reply = await askLyrebird({ action: 'share', op: 'delete', code: mine.code, editKey: mine.editKey });
        if (!reply || (!reply.ok && reply.error !== 'not-found')) throw new Error((reply && reply.message) || 'no answer');
        writeStore(SHARE_KEY, null);
        try { localStorage.removeItem('lifelist.syncedMark'); } catch (e) { /* */ }
        renderShareMine();
        renderBoard();
        showSyncChoice();
      } catch (err) { note().textContent = 'Sorry, it couldn\'t be deleted just now (' + err.message + ').'; }
    }
  });

  // ---------- Friends: fetched together, kept for this visit ----------
  async function fetchFriend(code) {
    if (friendCache.has(code) && !friendCache.get(code).gone) return friendCache.get(code);
    const reply = await askLyrebird({ action: 'share', op: 'get', code });
    if (!reply || !reply.ok) throw new Error((reply && reply.message) || 'no answer');
    const got = { summary: reply.summary, updated: reply.updated, since: reply.since || null };
    friendCache.set(code, got);
    return got;
  }

  // ---------- Adding back: when you add someone, they're told, and you're added to their friends next time they look ----------
  /** Tells Lyrebird you've added these codes (only once you share a list of your own, so they have something to add). */
  function tellAdded(codes) {
    const mine = readStore(SHARE_KEY, null);
    if (!mine) return;
    codes.filter(c => c !== mine.code).forEach(code => askLyrebird({ action: 'share', op: 'follow', code, from: mine.code, editKey: mine.editKey }).catch(() => { /* next time */ }));
  }
  /** Who has added you since you last looked: they're added to your friends, and named in a note. */
  async function addBack() {
    const mine = readStore(SHARE_KEY, null);
    if (!mine) return [];
    try {
      const reply = await askLyrebird({ action: 'share', op: 'followers', code: mine.code, editKey: mine.editKey });
      const have = new Set(readStore(FRIENDS_KEY, []).map(f => f.code));
      const fresh = reply && reply.ok ? reply.codes.filter(c => !have.has(c) && c !== mine.code) : [];
      if (fresh.length) writeStore(FRIENDS_KEY, readStore(FRIENDS_KEY, []).concat(fresh.map(code => ({ code, name: 'A friend', seen: 0, addedBack: true }))));
      return fresh;
    } catch (e) { return []; }
  }

  // ---------- The same code and friends on every device: kept on Lyrebird, read back with your edit key ----------
  let keepTimer = null;
  function changedHere() {
    putStore(SYNC_KEY, { changed: Date.now() });
    clearTimeout(keepTimer);
    keepTimer = setTimeout(keepMine, 1500);
  }
  const settingsOf = m => ({ name: m.name || '', trip: !!m.trip, names: !!m.names, ...(m.together ? { together: true } : {}), ...(m.states ? { states: true } : {}), ...(m.colour ? { colour: m.colour } : {}), ...(m.bird ? { bird: m.bird } : {}), ...(m.wants ? { wants: m.wants } : {}) });
  // ---------- The day's games on every device ----------
  // Finished games travel with your friends and settings, so a game played on your phone shows as done (with its
  // result, its finished board and your streak) on your laptop too, and the other way round.
  const GAME_STORES = { flyway: ['lifelist.flywayDays', 'lifelist.flywayStreak'], notes: ['lifelist.notesDays', 'lifelist.notesStreak'], giss: ['lifelist.gissDays', 'lifelist.gissStreak'] };
  const QUIZ_STORE = 'lifelist.dailyQuiz';
  const gamesHere = () => Object.assign({ quiz: readStore(QUIZ_STORE, null) },
    Object.fromEntries(Object.entries(GAME_STORES).map(([g, [daysKey, streakKey]]) => [g, { days: finishedDays_(readStore(daysKey, {}), 7), streak: readStore(streakKey, null) }])));
  /** Takes in your other devices' finished games; says what changed here, and whether this device has some they don't. */
  function takeGames(there) {
    there = there || {};
    const changed = new Set();
    let behind = false;
    const sameStreak = (a, b) => JSON.stringify(a || null) === JSON.stringify(b || null);
    const quizHere = readStore(QUIZ_STORE, null), quiz = mergeStreak_(quizHere, there.quiz);
    if (!sameStreak(quiz, quizHere)) { putStore(QUIZ_STORE, quiz); changed.add('quiz'); }
    if (!sameStreak(quiz, there.quiz)) behind = true;
    Object.entries(GAME_STORES).forEach(([g, [daysKey, streakKey]]) => {
      const t = there[g] || {}, m = mergeGameDays_(readStore(daysKey, {}), t.days);
      if (m.took.length) { putStore(daysKey, m.days); changed.add(g); }
      if (m.behind) behind = true;
      const streakHere = readStore(streakKey, null), streak = mergeStreak_(streakHere, t.streak);
      if (!sameStreak(streak, streakHere)) { putStore(streakKey, streak); changed.add(g); }
      if (!sameStreak(streak, t.streak)) behind = true;
    });
    return { changed, behind };
  }
  /** Games finished on another device have arrived: a game left unfinished here shows them finished, and so does Home. */
  function gamesArrived(changed) {
    const doneIn = (key, day) => !!((readStore(key, {}) || {})[day] || {}).done;
    if (changed.has('flyway') && fly && !fly.done && doneIn('lifelist.flywayDays', fly.day)) { fly = null; flyPick = []; }
    if (changed.has('notes') && notes && !notes.mine && !notes.done && doneIn('lifelist.notesDays', notes.day)) notes = null;
    if (changed.has('giss') && shapes && shapes.daily && !shapes.done && doneIn('lifelist.gissDays', shapes.day)) shapes = null;
    const shown = id => !!$('#quiz-plate').offsetParent && !$('#games-' + id).hidden;
    renderDaily();
    if (changed.has('flyway') && shown('flyway')) renderFlyway();
    if (changed.has('notes') && shown('notes')) renderNotes();
    if (changed.has('giss') && shown('shapes')) renderShapes();
    if ($('#home-plate').offsetParent) renderHome();
  }
  // ---------- Name fixes on every device ----------
  // The fixes you've made in Names to check travel with your settings, as one set: the most recently changed set wins,
  // so a fix undone on one device is undone on the others too.
  const FIXES_AT_KEY = 'lifelist.fixesAt';
  const fixesAt = () => readStore(FIXES_AT_KEY, 0) || 0;
  function fixesMadeHere() { putStore(FIXES_AT_KEY, Date.now()); gameFinished(); }
  const fixesToKeep = () => fixesAt() ? { fixes: { at: fixesAt(), list: [...getFixes()] } } : {};
  /** Your other devices' fixes: taken if newer than this device's (and the list redrawn with them). True if this device's are newer. */
  function takeFixes(there) {
    const at = (there && there.at) || 0;
    if (there && at > fixesAt()) {
      saveFixes(new Map(there.list || []), true);
      putStore(FIXES_AT_KEY, at);
      if (current) show(current.text, current.label, true);
      return false;
    }
    return fixesAt() > at;
  }

  // ---------- Whether this device is in step with your others: a line on your shared list's card ----------
  const SYNC_STATE_KEY = 'lifelist.syncState';
  const agoShort = t => { const m = Math.round((Date.now() - t) / 60000); return m < 1 ? 'just now' : m < 60 ? m + ' min ago' : m < 1440 ? Math.round(m / 60) + ' h ago' : date(new Date(t)); };
  function renderSyncState() {
    const box = $('#sync-state'), state = readStore(SYNC_STATE_KEY, null);
    if (!box) return;
    const file = typeof syncChoice === 'function' && syncChoice() === true;
    box.innerHTML = state && state.at
      ? '<span class="sync-tick" aria-hidden="true">✓</span> <span><strong>In step with your other devices</strong>: friends, settings, name fixes and today\'s games' +
        (file ? ', and your eBird file' : '') + '. Checked ' + esc(agoShort(state.at)) + '.' +
        (file ? '' : ' <span class="ai-note">To keep your eBird file in step too, tick <em>On all my devices</em> under Load another file.</span>') + '</span>'
      : '<span>Not checked with your other devices yet: it happens when Home, Friends or Test yourself opens.</span>';
  }

  /** A game finished here: once things settle, your other devices are told (after taking in theirs, so none is lost). */
  let gamesTimer = null;
  function gameFinished() { clearTimeout(gamesTimer); gamesTimer = setTimeout(syncMine, 1500); }

  /** Sends your friends and settings to Lyrebird (only once you share a list: it's kept with your code). */
  async function keepMine() {
    const mine = readStore(SHARE_KEY, null);
    if (!mine) return;
    const changed = readStore(SYNC_KEY, {}).changed || Date.now();
    try {
      await askLyrebird({ action: 'share', op: 'keep', code: mine.code, editKey: mine.editKey,
        mine: { friends: readStore(FRIENDS_KEY, []).map(f => Object.assign({ code: f.code, name: f.name, seen: f.seen || 0 }, f.tripSeen ? { tripSeen: f.tripSeen } : {})), settings: settingsOf(mine), changed, games: gamesHere(), ...fixesToKeep() } });
    } catch (e) { /* kept next time */ }
  }
  /**
   * Brings this device up to date: whichever is newer, what's kept on Lyrebird or what changed here, wins.
   * Follows your code if you changed it on another device; forgets it if you stopped sharing there.
   */
  async function syncMine() {
    const mine = readStore(SHARE_KEY, null);
    if (!mine) return;
    syncedAt = Date.now();
    let reply;
    try { reply = await askLyrebird({ action: 'share', op: 'mine', code: mine.code, editKey: mine.editKey }); } catch (e) { return; }
    if (!reply) return;
    if (!reply.ok) {
      if (reply.error === 'not-found') {
        putStore(SHARE_KEY, null);
        $('#friend-note').textContent = 'Your shared list was deleted on another device, so this one no longer shares it.';
      }
      return;
    }
    if (reply.code !== mine.code) { mine.code = reply.code; putStore(SHARE_KEY, mine); }      // you changed your code elsewhere
    const here = readStore(SYNC_KEY, {}).changed || 0, there = reply.mine ? reply.mine.changed || 0 : -1;
    putStore(SYNC_STATE_KEY, { at: Date.now() }); renderSyncState();
    const fixesBehind = takeFixes(reply.mine && reply.mine.fixes);
    const games = takeGames(reply.mine && reply.mine.games);
    if (reply.fileMark) pullList(reply.fileMark);                            // a newer list from your other device
    sendList();                                                               // or this one's, if it's newer
    if (games.changed.size) gamesArrived(games.changed);
    if (reply.mine && there > here) {
      putStore(FRIENDS_KEY, reply.mine.friends);
      putStore(SHARE_KEY, Object.assign(mine, reply.mine.settings));
      putStore(SYNC_KEY, { changed: there });
      if (games.behind || fixesBehind) keepMine();
    } else if (here > there || !reply.mine || games.behind || fixesBehind) keepMine();
  }

  // ---------- Using your code on another device: a link, or a device key to paste (an iPhone's app can't open links) ----------
  const DEVICE_KEY = /([A-Z]{3,12}-[0-9A-Z]{4}-[0-9A-Z]{4})\.([0-9a-f]{32})/;
  const deviceKeyOf = mine => mine.code + '.' + mine.editKey;
  const deviceLink = mine => location.origin + location.pathname + '#device=' + deviceKeyOf(mine);
  /** Shows a note where it can be seen: by the upload buttons before a list is loaded, and in Friends after. */
  function deviceNote(html) {
    const invite = $('#friend-invite');
    invite.innerHTML = html;
    invite.hidden = false;
    if (current) $('#friend-note').innerHTML = html;
  }
  /** Takes on a code from another device (checked with its edit key), with its friends and settings. */
  async function useDevice(code, editKey, sure) {
    const mine = readStore(SHARE_KEY, null);
    if (mine && mine.code === code) { deviceNote('This device already uses your code, ' + esc(code) + '.'); return; }
    if (mine && !sure) {
      pendingDevice = { code, editKey };
      deviceNote('This device shares a different list (' + esc(mine.code) + '). Use ' + esc(code) + ' here instead? ' +
        '<button type="button" class="button small" data-device-yes>Use ' + esc(code) + '</button> <button type="button" class="text-button" data-device-no>Keep ' + esc(mine.code) + '</button>');
      return;
    }
    try {
      const reply = await askLyrebird({ action: 'share', op: 'mine', code, editKey });
      if (!reply || !reply.ok) throw new Error((reply && reply.message) || 'no answer');
      const list = await askLyrebird({ action: 'share', op: 'get', code: reply.code });
      const kept = reply.mine || { friends: [], settings: {} };
      takeFixes(kept.fixes);                                                    // your name fixes, before your list arrives
      const summary = (list && list.summary) || {};
      putStore(SHARE_KEY, Object.assign({ code: reply.code, editKey, name: summary.name || '', species: summary.totals ? summary.totals.species : 0,
        updated: (list && list.updated) || Date.now(), trip: !!summary.trip }, kept.settings));
      // Friends from both: the ones kept with your code, and any added on this device before
      const have = new Map(kept.friends.map(f => [f.code, f]));
      readStore(FRIENDS_KEY, []).forEach(f => { if (!have.has(f.code) && f.code !== reply.code) have.set(f.code, f); });
      putStore(FRIENDS_KEY, [...have.values()]);
      putStore(SYNC_KEY, { changed: kept.changed || 0 });
      if (have.size > kept.friends.length) changedHere();                     // this device's own friends are kept too
      deviceNote('This device now uses your code, ' + esc(reply.code) + (summary.name ? ', shared as ' + esc(summary.name) : '') + ', with your ' + num(have.size) + ' friend' + (have.size === 1 ? '' : 's') + '.');
      if (current) { renderShareMine(); refreshFriends(); }
      showSyncChoice();
      if (reply.fileMark) pullList(reply.fileMark);                           // your list, if your other device keeps it there
    } catch (err) { deviceNote('Sorry, that device key couldn\'t be used (' + esc(err.message) + '). Copy it again from your other device.'); }
  }
  let pendingDevice = null;
  document.addEventListener('click', e => {
    if (e.target.closest('[data-device-yes]') && pendingDevice) { const p = pendingDevice; pendingDevice = null; useDevice(p.code, p.editKey, true); }
    if (e.target.closest('[data-device-no]')) { pendingDevice = null; deviceNote('Kept this device\'s code.'); }
  });
  /** A device key copied from your other device: in the clipboard, or typed. */
  async function pasteDevice() {
    try {
      const m = String(await navigator.clipboard.readText()).match(DEVICE_KEY);
      if (!m) { deviceNote('There\'s no device key to paste: on your other device, open Friends, press Use on another device, then Copy the device key.'); return; }
      useDevice(m[1], m[2]);
    } catch (e) { deviceNote('Your browser didn\'t allow pasting. Open the device link on this device instead.'); }
  }

  /** Every friend's list not yet fetched, in one request; then the leaderboard and their trips. */
  let refreshing = false, fetchedAt = 0;
  async function refreshFriends(force) {
    if (force) friendCache.clear();
    fetchedAt = Date.now();
    await syncMine();                              // your friends and settings, as on your other devices
    const added = await addBack();
    const codes = readStore(FRIENDS_KEY, []).map(f => f.code).filter(c => !friendCache.has(c));
    const board = $('#friend-board');
    let problem = '';
    if (codes.length) {
      refreshing = true;
      board.hidden = false;
      board.innerHTML = '<p class="working">Fetching your friends\' lists…</p>' + skeleton('rows', Math.min(4, codes.length + 1));
      try {
        const reply = await askLyrebird({ action: 'share', op: 'many', codes: codes.slice(0, 50) });
        if (!reply || !reply.ok) throw new Error((reply && reply.message) || 'no answer');
        reply.lists.forEach(l => friendCache.set(l.code, l.summary ? { summary: l.summary, updated: l.updated, since: l.since || null } : { gone: true }));
        // A friend who has changed their display name shows the new one
        writeStore(FRIENDS_KEY, readStore(FRIENDS_KEY, []).map(f => { const r = readFriend(f.code); return r ? Object.assign(f, { name: r.friend.name }) : f; }));
      } catch (err) { problem = err.message; }
      refreshing = false;
    }
    await fetchQuizzes();
    renderBoard();
    if (added.length) {
      const names = added.map(c => (readFriend(c) ? readFriend(c).friend.name : null)).filter(Boolean);
      if (names.length) $('#friend-note').textContent = names.join(', ').replace(/, ([^,]*)$/, ' and $1') + (names.length === 1 ? ' has' : ' have') + ' added you, so ' + (names.length === 1 ? 'they\'re' : 'they\'re all') + ' on your friends list too.';
    }
    if (problem) board.insertAdjacentHTML('beforeend', '<p class="ai-note">Sorry, some of your friends\' lists couldn\'t be fetched just now (' + esc(problem) + ').</p>');
    renderTrips();
    renderFriendList();
    renderBoxes();
  }

  /**
   * Friends' lists are fetched once and kept while the page is open, and an app on a phone can stay open for
   * days. So they're fetched again when the app comes back after a while away, or when Friends or Home is opened.
   */
  const FRIENDS_FRESH = 15 * 60 * 1000;
  function freshenFriends() {
    if (!current || refreshing || !fetchedAt || Date.now() - fetchedAt < FRIENDS_FRESH) return;
    if (!readStore(FRIENDS_KEY, []).length) return;
    refreshFriends(true).then(() => { if (location.hash.replace('#', '') === 'home-plate' || !location.hash) renderHome(); });
  }
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') { freshenFriends(); syncSoon(); } });
  /** Your other devices' games (and friends and settings): checked when the app comes back or a games screen opens, at most once a minute. */
  let syncedAt = 0;
  function syncSoon() {
    if (!current || Date.now() - syncedAt < 60000) return;
    syncedAt = Date.now();
    syncMine();
  }

  function renderFriendList() {
    const friends = readStore(FRIENDS_KEY, []);
    $('#friend-list').innerHTML = friends.map(f => {
      const gone = friendCache.has(f.code) && friendCache.get(f.code).gone;
      const r = readFriend(f.code);
      return '<li' + (gone ? ' class="gone"' : '') + '><button type="button" class="friend-chip" data-friend="' + esc(f.code) + '" aria-pressed="' + (f.code === comparing) + '">' +
        (r ? avatar(lookOf(r), 24, f.name) : '') + esc(f.name) + (hasNew(f) ? '<span class="friend-dot" title="New birds since you last looked"><span class="visually-hidden"> (new birds)</span></span>' : '') +
        (gone ? ' <span class="ai-note">(no longer shared)</span>' : '') + '</button>' +
        '<button type="button" class="text-button friend-remove" data-remove="' + esc(f.code) + '" aria-label="Remove ' + esc(f.name) + '">×</button></li>';
    }).join('');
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
      friends.push({ code, name: String(got.summary.name || 'A friend').slice(0, 40), seen: 0 });
      writeStore(FRIENDS_KEY, friends);
      tellAdded([code]);
      note.textContent = '';
      $('#friend-code').value = '';
      renderBoard();
      renderTrips();
      fetchQuizzes();                               // their quizzes, to try
      showBox('compare'); chooseSubTab($('#compare-tabs'), 'one');
      await compareWith(code);
    } catch (err) { note.textContent = 'Sorry, that list couldn\'t be found (' + err.message + ').'; }
  }

  $('#friend-form').addEventListener('submit', e => { e.preventDefault(); addFriend($('#friend-code').value); });
  // Paste: a code copied from a message (on an iPhone, from Safari into the app)
  if (navigator.clipboard && navigator.clipboard.readText) {
    const paste = document.createElement('button');
    Object.assign(paste, { type: 'button', className: 'button', textContent: 'Paste' });
    $('#friend-form .friend-form-row').insertBefore(paste, $('#friend-form button[type="submit"]'));
    paste.addEventListener('click', async () => {
      try {
        const text = await navigator.clipboard.readText(), dev = String(text).match(DEVICE_KEY);
        if (dev) { useDevice(dev[1], dev[2]); return; }                     // your own device key: your code, here
        const m = String(text).toUpperCase().match(/[A-Z]{3,12}-[0-9A-Z]{4}-[0-9A-Z]{4}/);
        if (!m) { $('#friend-note').textContent = 'There\'s no code to paste: copy your friend\'s code (or link) first.'; return; }
        $('#friend-code').value = m[0];
        addFriend(m[0]);
      } catch (e) { $('#friend-note').textContent = 'Your browser didn\'t allow pasting: type or long-press to paste the code instead.'; }
    });
  }
  $('#friends-plate').addEventListener('click', e => {
    const pick = e.target.closest('[data-friend]'), drop = e.target.closest('[data-remove]'), again = e.target.closest('[data-friends-refresh]');
    if (pick) {
      compareWith(pick.dataset.friend);
      showBox('compare', !pick.closest('#friend-list')); chooseSubTab($('#compare-tabs'), 'one');
    }
    if (again) refreshFriends(true);
    if (drop) {
      writeStore(FRIENDS_KEY, readStore(FRIENDS_KEY, []).filter(f => f.code !== drop.dataset.remove));
      if (comparing === drop.dataset.remove) { comparing = null; $('#friend-compare').innerHTML = ''; }
      renderFriendList();
      renderBoard();
      renderTrips();
      renderBoxes();
      redrawTrail();
    }
  });

  // ---------- The leaderboard: you and your friends, by species ----------
  // What the leaderboard ranks by. Each gives a number, a label, and a line about it; bests come from each
  // person's shared list (a friend who shared before bests existed shows a dash until they update)
  const METRICS = [
    ['species', 'Species'], ['year', 'Lifers this year'], ['month', 'Lifers this month'], ['rare-year', 'Rarest this year'], ['rare-month', 'Rarest this month'], ['families', 'Families'], ['countries', 'Countries'],
    ['day', 'Best day'], ['trip', 'Best trip'], ['place', 'Best place'], ['checklist', 'Best checklist'], ['logged', 'Most-logged bird'], ['quiz', 'Best quiz'],
  ];
  let boardMetric = 'species';
  const where = cc => (cc ? esc(countryName(cc)) : '');
  /** A place or checklist's area: its name (if shared), county and country, e.g. "Minsmere RSPB, Suffolk, United Kingdom". */
  const spot = x => [x.name, x.county && x.county !== x.name ? x.county : '', x.cc ? countryName(x.cc) : ''].filter(Boolean).map(esc).join(', ');
  function metricOf(r, m) {
    const t = r.totals, b = r.bests || {};
    if (m === 'species') return { n: t.species, label: 'species', of: num(t.families) + (t.families === 1 ? ' family · ' : ' families · ') + num(t.countries) + (t.countries === 1 ? ' country' : ' countries') };
    if (m === 'families') return { n: t.families, label: 'families', of: num(t.species) + ' species' };
    if (m === 'countries') return { n: t.countries, label: 'countries', of: num(t.species) + ' species' };
    if (m === 'day') return b.day ? { n: b.day.species, label: 'species in a day', of: esc(date(new Date(b.day.date + 'T12:00:00'))) + (b.day.cc ? ' · ' + where(b.day.cc) : '') } : null;
    if (m === 'trip') return b.trip ? { n: b.trip.species, label: 'species on one trip', of: esc(rangeText(b.trip.from, b.trip.to)) + (b.trip.countries.length ? ' · ' + countryList(b.trip.countries) : '') } : null;
    if (m === 'place') return b.place ? { n: b.place.species, label: 'species at one place', of: spot(b.place) } : null;
    if (m === 'checklist') return b.checklist ? { n: b.checklist.species, label: 'species on one checklist', of: esc(date(new Date(b.checklist.date + 'T12:00:00'))) + (spot(b.checklist) ? ' · ' + spot(b.checklist) : '') } : null;
    if (m === 'rare-year' || m === 'rare-month') {
      const now = new Date(), period = now.getFullYear() + (m === 'rare-month' ? '-' + String(now.getMonth() + 1).padStart(2, '0') : '');
      const firsts = r.you ? current.d.lifers.map(l => ({ i: l.i, date: l.date ? isoDay_(l.date) : '' })) : [...readFriend(r.code).friend.lifers].map(([i, v]) => ({ i, date: v.date }));
      const best = rarestLifer_(firsts, period, checklist);
      if (!best) return { n: 0, big: 'None yet', label: 'no lifers ' + (m === 'rare-year' ? 'this year' : 'this month') + ' so far' };
      const sp = checklist.species[best.i], status = IUCN_NAMES_[best.status] || 'Not assessed';
      return { n: rarity_(sp), big: esc(sp.common), label: status + (best.regions ? ' · lives in ' + best.regions + ' world region' + (best.regions === 1 ? '' : 's') : ''),
        of: esc(date(new Date(best.date + 'T12:00:00'))) + ' · ' + birdButton(sp.sci, 'fact file'), icon: birdIcon(sp.sci, sp.family, sp.order, 40) };
    }
    if (m === 'year' || m === 'month') {
      const now = new Date(), period = now.getFullYear() + (m === 'month' ? '-' + String(now.getMonth() + 1).padStart(2, '0') : '');
      const firsts = r.you ? current.d.lifers.map(l => ({ i: l.i, date: l.date ? isoDay_(l.date) : '' })) : [...readFriend(r.code).friend.lifers].map(([i, v]) => ({ i, date: v.date }));
      const p = periodLifers_(firsts, period), sp = p.newest && checklist.species[p.newest.i];
      return { n: p.n, label: 'lifer' + (p.n === 1 ? '' : 's') + ' ' + (m === 'year' ? 'in ' + now.getFullYear() : 'in ' + now.toLocaleDateString('en-GB', { month: 'long' })),
        of: sp ? 'Latest: ' + birdButton(sp.sci, esc(sp.common)) : 'None yet', icon: sp ? birdIcon(sp.sci, sp.family, sp.order, 40) : '' };
    }
    if (m === 'quiz') {
      const best = bestQuiz_(quizList.filter(q => q.code === r.code));
      return best ? { n: best.quiz.score, label: 'out of ' + best.quiz.birds.length + ' in a quiz', of: esc(quizTitle_(best.quiz)) } : null;
    }
    if (m === 'logged') {
      const i = b.logged && speciesFromKeys_([b.logged.key], checklist).found[0];
      if (i === undefined) return null;
      const sp = checklist.species[i];
      return { n: b.logged.lists, label: 'checklists with one bird', of: birdButton(sp.sci, esc(sp.common)), icon: birdIcon(sp.sci, sp.family, sp.order, 40) };
    }
    return null;
  }

  function renderBoard() {
    const box = $('#friend-board'), friends = readStore(FRIENDS_KEY, []);
    if (refreshing) return;                        // drawn when the lists arrive
    if (!friends.length || !current) { box.hidden = true; box.innerHTML = ''; renderMilestonesFeed(); return; }
    const mine = readStore(SHARE_KEY, null), t = current.d.totals;
    const people = [{ you: true, code: mine && mine.code, name: (mine && mine.name) || 'You', totals: { species: current.d.lifers.length, families: t.families, countries: t.countries }, bests: myBests() }]
      .concat(friends.map(f => { const r = readFriend(f.code); return r && { code: f.code, summary: r.summary, name: r.friend.name, totals: r.totals, bests: r.summary.bests || null, updated: r.updated, fresh: hasNew(f), added: r.added.length }; }).filter(Boolean));
    people.forEach(p => { p.m = metricOf(p, boardMetric); });
    const rows = people.sort((a, b) => (b.m ? b.m.n : -1) - (a.m ? a.m.n : -1) || (a.you ? -1 : b.you ? 1 : 0));
    let rank = 0;
    box.hidden = false;
    box.innerHTML = '<div class="friend-board-head"><h3>You and your friends</h3><button type="button" class="text-button" data-friends-refresh>Refresh</button></div>' +
      '<div class="milestone-filter board-metrics" role="group" aria-label="Rank by">' + METRICS.map(([k, label]) =>
        '<button type="button" class="milestone-chip" data-metric="' + k + '" aria-pressed="' + (boardMetric === k) + '">' + esc(label) + '</button>').join('') + '</div>' +
      '<ol class="friend-ranks">' + rows.map(r => {
        const m = r.m, place = m ? ++rank : null;
        const lk = lookOf(r);
        return '<li class="friend-rank' + (r.you ? ' you' : '') + (m ? '' : ' none') + '" style="--accent:' + lk.hex + '">' +
          '<span class="rank"' + (place ? ' aria-label="Number ' + place + '"' : '') + '>' + (place || '–') + '</span>' +
          '<span class="who">' + avatar(lk, 30, r.name) + (r.you ? esc(r.name) + (r.name !== 'You' ? ' <span class="ai-note">(you)</span>' : '') :
            '<button type="button" class="bird-link" data-friend="' + esc(r.code) + '">' + esc(r.name) + '</button>') +
            (r.fresh ? ' <span class="friend-new">+' + num(r.added) + ' new</span>' : '') + '</span>' +
          (m ? (m.icon ? '<span class="rank-bird">' + m.icon + '</span>' : '') + (m.big ? '<span class="n big-text">' + m.big + '</span>' : '<span class="n">' + num(m.n) + '</span>') + '<span class="label">' + m.label + '</span>' +
            (m.of ? '<span class="of">' + m.of + '</span>' : '')
            : '<span class="of none-yet">Not shared yet: they\'ll show here once they update their list.</span>') +
          '<span class="of when">' + (r.you ? 'From this file' : 'Updated ' + esc(ago(r.updated))) + '</span></li>';
      }).join('') + '</ol>' +
      '<p class="ai-note">Your numbers are from the file loaded now; each friend\'s are from the last time they updated their shared list. A best place or checklist shows its county and country; its name only if its birder chose to share it.</p>';
    renderMilestonesFeed();
  }
  $('#friend-board').addEventListener('click', e => {
    const chip = e.target.closest('[data-metric]');
    if (!chip) return;
    boardMetric = chip.dataset.metric;
    renderBoard();
  });

  // ---------- Three boxes, one open at a time: The count, Compare, Explore together (quizzes and games: Test yourself's Leaderboard) ----------
  const BOX_KEY = 'lifelist.friendsBox', BOXES = ['count', 'compare', 'explore'];
  let openBox = BOXES.includes(readStore(BOX_KEY, 'count')) ? readStore(BOX_KEY, 'count') : 'count';
  // ---------- Friends' trips: flagged as new until you've looked ----------
  const tripKey = t => t.from + '|' + t.to;
  /** Friends whose latest trip (with birds you haven't seen) you haven't looked at yet. */
  function unseenTrips() {
    if (!current) return [];
    const mine = mySpecies();
    return readStore(FRIENDS_KEY, []).filter(f => {
      const r = readFriend(f.code), t = r && friendTrip_(r.summary, checklist, mine);
      return t && t.newForMe.length && f.tripSeen !== tripKey(t);
    });
  }
  let tripsNewNow = new Set();                     // friends' codes whose trip is new on this look (kept marked until you leave)
  /** Opening Explore together: its new trips are marked "New trip" and put first, and count as seen from now on. */
  function lookAtTrips() {
    const fresh = unseenTrips();
    tripsNewNow = new Set(fresh.map(f => f.code));
    if (!fresh.length) return;
    const friends = readStore(FRIENDS_KEY, []), mine = mySpecies();
    friends.forEach(f => {
      if (!tripsNewNow.has(f.code)) return;
      const r = readFriend(f.code), t = r && friendTrip_(r.summary, checklist, mine);
      if (t) f.tripSeen = tripKey(t);
    });
    writeStore(FRIENDS_KEY, friends);
  }

  function showBox(name, scroll) {
    if (name === 'explore' && openBox !== 'explore') { lookAtTrips(); renderTrips(); }
    else if (name !== 'explore') tripsNewNow = new Set();
    openBox = name;
    putStore(BOX_KEY, name);
    renderBoxes();
    if (scroll) $('#friend-boxes').scrollIntoView({ behavior: 'smooth', block: 'start' });
    redrawTrail();
  }
  /** The tiles (with a badge where there's something new) and the open box; none until you have a friend. */
  /** What's new from friends, for Home's Play & share door: lists with new birds, trips not looked at, quizzes sent to you. */
  function friendsNews() {
    const friends = readStore(FRIENDS_KEY, []), mine = readStore(SHARE_KEY, null);
    if (!current || !friends.length) return { friends: friends.length, fresh: 0, trips: 0, forMe: 0 };
    return { friends: friends.length, fresh: friends.filter(hasNew).length, trips: unseenTrips().length,
      forMe: mine ? quizOriginals().filter(q => (q.quiz.to || []).includes(mine.code) && !triedIt(q)).length : 0 };
  }
  // Your code and Add a friend: open while you're setting up; folded into one line once you've shared your list and
  // have a friend, so the three boxes are the first thing you see (on a phone they'd otherwise fill the screen).
  // Folded once, as you finish setting up (or on arriving set up); after that it stays as you leave it.
  let setupFolded = false;
  function renderSetup(friends, mine) {
    const box = $('#friends-setup'), ready = !!current && !!mine && friends.length > 0;
    $('#friends-setup-summary').innerHTML = ready
      ? '<span class="setup-code">Your code <strong>' + esc(mine.code) + '</strong></span><span class="setup-sep" aria-hidden="true">·</span>' +
        '<span>' + num(friends.length) + ' friend' + (friends.length === 1 ? '' : 's') + '</span><span class="setup-more">Share or add a friend</span>'
      : 'Your shared list and friends';
    box.classList.toggle('ready', ready);
    if (ready && !setupFolded) { box.open = false; setupFolded = true; }
    if (!ready) { box.open = true; setupFolded = false; }
  }

  function renderBoxes() {
    const friends = readStore(FRIENDS_KEY, []), has = !!current && friends.length > 0, mine = readStore(SHARE_KEY, null);
    renderSetup(friends, mine);
    $('#friend-boxes').hidden = !has;
    BOXES.forEach(b => {
      $('#fbox-' + b).hidden = !has || b !== openBox;
      $('#fbox-tab-' + b).setAttribute('aria-selected', String(b === openBox));
    });
    if (!has) return;
    // Explore together already open (as you left it) when a friend's new trip arrives: it's in view, so it's seen now
    if (openBox === 'explore' && unseenTrips().length) { lookAtTrips(); renderTrips(); }
    const badge = (b, text) => { const el = $('#fbox-tab-' + b + ' .fbox-badge'); el.textContent = text || ''; el.hidden = !text; };
    const fresh = friends.filter(hasNew).length;
    badge('count', fresh ? fresh + ' new' : '');
    const trips = unseenTrips().length;
    badge('explore', trips ? trips + ' new trip' + (trips === 1 ? '' : 's') : '');
  }
  $('#friend-boxes').addEventListener('click', e => { const t = e.target.closest('[data-fbox]'); if (t) showBox(t.dataset.fbox); });
  // Arrow keys move between the tiles, as tabs do
  $('#friend-boxes').addEventListener('keydown', e => {
    if (!['ArrowLeft', 'ArrowRight'].includes(e.key)) return;
    const k = (BOXES.indexOf(openBox) + (e.key === 'ArrowRight' ? 1 : BOXES.length - 1)) % BOXES.length;
    showBox(BOXES[k]);
    $('#fbox-tab-' + BOXES[k]).focus();
  });

  // ---------- Planning a trip together: Explore with a friend ----------
  /** The friend chosen in Explore's "With", for its list: their name and the species they've seen (null for just you). */
  function exploreFriend() {
    const code = $('#explore-with').value, r = code && readFriend(code);
    return r ? { name: r.friend.name, lifers: r.friend.lifers } : null;
  }
  /** Explore's "With" menu: your friends (shown once you have one). */
  function exploreWithMenu() {
    const sel = $('#explore-with'), had = sel.value, friends = readStore(FRIENDS_KEY, []).filter(f => readFriend(f.code));
    sel.innerHTML = '<option value="">Just me</option>' + friends.map(f => '<option value="' + esc(f.code) + '">' + esc(readFriend(f.code).friend.name) + '</option>').join('');
    sel.value = friends.some(f => f.code === had) ? had : '';
    $('.explore-with').hidden = !friends.length;
  }
  /** From Friends: plan a trip with a friend, in Find birds. */
  document.addEventListener('click', e => {
    const plan = e.target.closest('[data-plan-with]');
    if (!plan) return;
    exploreWithMenu();
    $('#explore-with').value = plan.dataset.planWith;
    showSection('explore-plate', { push: true, scroll: true });
    if (typeof exploreAgain === 'function') exploreAgain();
  });
  function renderPlan() {
    const box = $('#friend-plan'), friends = readStore(FRIENDS_KEY, []).filter(f => readFriend(f.code));
    box.hidden = !current || !friends.length;
    box.innerHTML = box.hidden ? '' : '<h3>Plan a trip together</h3><p class="ai-note">Pick a friend, then any place in Find birds (or Around me): it marks the birds reported there lately that would be new for you both, just for you, or just for them.</p>' +
      '<div class="milestone-filter">' + friends.map(f => { const r = readFriend(f.code); return '<button type="button" class="milestone-chip" style="--accent:' + lookOf(r).hex + '" data-plan-with="' + esc(f.code) + '">' +
        avatar(lookOf(r), 18, r.friend.name) + 'With ' + esc(r.friend.name) + '</button>'; }).join('') + '</div>';
  }

  // ---------- Most wanted: your bogey bird and the birds you most want to see, and your friends' ----------
  let wantsEditing = false, wantsTarget = 'bogey';
  const wantsOf = summary => { const w = (summary && summary.wants) || {}; return { bogey: w.bogey || '', list: Array.isArray(w.list) ? w.list : [] }; };
  const keyI = k => (k ? speciesFromKeys_([k], checklist).found[0] : undefined);
  function wantTile(k, tags) {
    const i = keyI(k);
    if (i === undefined) return '';
    const sp = checklist.species[i];
    return '<li class="want">' + birdIcon(sp.sci, sp.family, sp.order, 48) + '<span class="want-text">' + birdButton(sp.sci, esc(sp.common)) +
      (tags || []).map(t => '<span class="want-tag ' + t[0] + '">' + t[1] + '</span>').join('') + '</span></li>';
  }
  function renderWants() {
    const box = $('#friend-wants'), mine = readStore(SHARE_KEY, null), friends = readStore(FRIENDS_KEY, []);
    box.hidden = !current || !friends.length;
    if (box.hidden) { box.innerHTML = ''; return; }
    const seen = mySpecies(), my = mine ? wantsOf({ wants: mine.wants }) : { bogey: '', list: [] }, myAll = new Set([my.bogey, ...my.list].filter(Boolean));
    // Each friend's wants, marked where you can help (you've seen it) or you're after it too
    const theirs = friends.map(f => { const r = readFriend(f.code); return r && { r, w: wantsOf(r.summary) }; }).filter(x => x && (x.w.bogey || x.w.list.length));
    const myAllI = new Set([...myAll].map(keyI));          // compared as birds, however each list names them
    const tags = k => { const i = keyI(k), t = []; if (i !== undefined && seen.has(i)) t.push(['seen', 'you\'ve seen it']); if (i !== undefined && myAllI.has(i)) t.push(['both', 'you want it too']); return t; };
    const helped = theirs.reduce((n, x) => n + [x.w.bogey, ...x.w.list].filter(k => k && seen.has(keyI(k))).length, 0);
    box.innerHTML = '<h3>Most wanted</h3>' +
      '<div class="wants-mine">' + (mine
        ? '<p class="wants-head">Yours ' + (wantsEditing ? '' : '<button type="button" class="text-button" data-wants-edit>' + (myAll.size ? 'Change' : 'Choose them') + '</button>') + '</p>' +
          (myAll.size ? '<ul class="wants-list">' + (my.bogey ? wantTile(my.bogey, [['bogey', 'bogey bird']]) : '') + my.list.map(k => wantTile(k)).join('') + '</ul>'
            : '<p class="ai-note">Your bogey bird (the one that keeps getting away) and up to five more you\'d love to see. Your friends see them, and you see theirs.</p>') +
          (wantsEditing ? wantsEditor(my) : '')
        : '<p class="ai-note">Share your list (at the top of Friends) to tell your friends the birds you most want to see.</p>') + '</div>' +
      (theirs.length ? (helped ? '<p class="ai-note">You\'ve seen ' + num(helped) + ' of the birds your friends most want: worth telling them where.</p>' : '') +
        theirs.map(({ r, w }) => '<div class="wants-friend" style="--accent:' + lookOf(r).hex + '"><p class="wants-head">' + avatar(lookOf(r), 24, r.friend.name) + esc(r.friend.name) + '</p><ul class="wants-list">' +
          (w.bogey ? wantTile(w.bogey, [['bogey', 'bogey bird']].concat(tags(w.bogey))) : '') + w.list.map(k => wantTile(k, tags(k))).join('') + '</ul></div>').join('')
        : '<p class="ai-note">None of your friends has chosen theirs yet.</p>');
  }
  function wantsEditor(my) {
    return '<div class="wants-editor"><div class="milestone-filter" role="group" aria-label="Choosing">' +
      '<button type="button" class="milestone-chip kind-lifer" data-wants-target="bogey" aria-pressed="' + (wantsTarget === 'bogey') + '">Bogey bird</button>' +
      '<button type="button" class="milestone-chip kind-species" data-wants-target="list" aria-pressed="' + (wantsTarget === 'list') + '">Most wanted (' + my.list.length + ' of 5)</button></div>' +
      '<input type="search" class="code-search wants-search" placeholder="Search for a bird, e.g. Wallcreeper" autocomplete="off" aria-label="Search for a bird">' +
      '<div class="code-birds wants-results"></div>' +
      (my.bogey || my.list.length ? '<p class="ai-note">Tap one of yours above to take it off. </p>' : '') +
      '<p><button type="button" class="button small primary" data-wants-done>Done</button></p></div>';
  }
  async function saveWants(w) {
    const mine = readStore(SHARE_KEY, null);
    if (!mine) return;
    writeStore(SHARE_KEY, Object.assign(mine, { wants: w }));            // kept for your other devices too
    renderWants();
    try {
      const reply = await askLyrebird({ action: 'share', op: 'patch', code: mine.code, editKey: mine.editKey, wants: w });
      if (!reply || !reply.ok) throw new Error((reply && reply.message) || 'no answer');
    } catch (err) { $('#friend-wants .wants-mine').insertAdjacentHTML('beforeend', '<p class="ai-note">Sorry, your friends couldn\'t be told just now (' + esc(err.message) + ').</p>'); }
  }
  $('#friend-wants').addEventListener('click', e => {
    const mine = readStore(SHARE_KEY, null), my = mine ? wantsOf({ wants: mine.wants }) : null;
    const t = e.target.closest('[data-wants-target]'), pick = e.target.closest('.wants-results [data-word]');
    if (e.target.closest('[data-wants-edit]')) { wantsEditing = true; renderWants(); return; }
    if (e.target.closest('[data-wants-done]')) { wantsEditing = false; renderWants(); return; }
    if (t) { wantsTarget = t.dataset.wantsTarget; renderWants(); return; }
    if (pick && my) {
      const k = keyOf(Number(pick.dataset.i));
      if (wantsTarget === 'bogey') my.bogey = k;
      else if (!my.list.includes(k) && my.list.length < 5) my.list.push(k);
      saveWants({ bogey: my.bogey, list: my.list.filter(x => x !== my.bogey) });
      return;
    }
    // While choosing, tapping one of yours takes it off
    const yours = wantsEditing && e.target.closest('.wants-mine .want');
    if (yours && my && !e.target.closest('.bird-link')) {
      const k = keyOf(checklist.bySci.get(yours.querySelector('.bird-link').dataset.sci.toLowerCase()));
      saveWants({ bogey: my.bogey === k ? '' : my.bogey, list: my.list.filter(x => x !== k) });
    }
  });
  $('#friend-wants').addEventListener('input', e => {
    if (!e.target.classList.contains('wants-search')) return;
    const q = plainName(e.target.value), out = $('#friend-wants .wants-results'), seen = mySpecies();
    if (q.length < 2) { out.innerHTML = ''; return; }
    // Birds you haven't seen first (what you want to see), then ones you have
    const found = checklist.species.filter(sp => !sp.extinct && plainName(sp.common).includes(q))
      .sort((a, b) => seen.has(a.i) - seen.has(b.i) || plainName(a.common).indexOf(q) - plainName(b.common).indexOf(q)).slice(0, 18);
    out.innerHTML = found.length ? found.map(sp => '<button type="button" class="code-bird' + (seen.has(sp.i) ? ' extra' : '') + '" data-word="x" data-i="' + sp.i + '" title="' + esc(sp.common) + '">' +
      birdIcon(sp.sci, sp.family, sp.order, 48) + '<span class="code-name">' + esc(sp.common) + '</span></button>').join('') : '<p class="ai-note">No bird by that name.</p>';
  });

  // ---------- Quizzes with friends: your results shared, challenges, and playing a friend's quiz exactly ----------
  let quizList = [];                               // [{code, id, at, quiz}]: yours and your friends' recent quizzes
  async function fetchQuizzes() {
    const mine = readStore(SHARE_KEY, null), codes = readStore(FRIENDS_KEY, []).map(f => f.code).concat(mine ? [mine.code] : []);
    if (!codes.length) { quizList = []; renderQuizzes(); return; }
    try {
      const reply = await askLyrebird({ action: 'share', op: 'quizzes', codes: codes.slice(0, 50) });
      if (reply && reply.ok) quizList = Array.isArray(reply.quizzes) ? reply.quizzes : [];
    } catch (e) { /* shown next time */ }
    renderQuizzes();
  }
  /** Whose quiz: you, a friend (by their shared name), or someone not on your list. */
  function quizWho(code) {
    const mine = readStore(SHARE_KEY, null);
    if (mine && code === mine.code) return { you: true, name: 'You', look: lookOf({ you: true }) };
    const r = readFriend(code);
    return r ? { name: r.friend.name, look: lookOf(r) } : { name: 'Someone', look: shareLook_({}, code, checklist, hasStickerI) };
  }
  const repliesTo = q => quizList.filter(x => x.quiz.reply && x.quiz.reply.code === q.code && x.quiz.reply.id === q.id);
  const scoreOf = q => q.quiz.score + '/' + q.quiz.birds.length;
  /** The quizzes to show: the ones people set themselves (not their answers to others'), newest first. */
  const quizOriginals = () => quizList.filter(q => !q.quiz.reply).sort((a, b) => b.at - a.at);
  function triedIt(q) { const mine = readStore(SHARE_KEY, null); return !!mine && repliesTo(q).some(x => x.code === mine.code); }

  let quizzesAll = false;
  function renderQuizzes() {
    renderQuizInvites();
    const box = $('#friend-quizzes'), mine = readStore(SHARE_KEY, null), all = quizOriginals();
    box.hidden = !all.length || !current;
    renderQuizBoard();
    renderBoxes();
    if (box.hidden) { box.innerHTML = ''; return; }
    const shown = quizzesAll ? all : all.slice(0, 6);
    box.innerHTML = '<h3>Recent quizzes</h3><p class="ai-note">Everyone\'s recent quizzes. Try a friend\'s and you get exactly the same birds, names and recordings.</p>' +
      '<ul class="quiz-cards">' + shown.map(q => {
        const who = quizWho(q.code), replies = repliesTo(q), forMe = mine && (q.quiz.to || []).includes(mine.code) && !triedIt(q);
        return '<li class="quiz-card" style="--accent:' + who.look.hex + '">' + avatar(who.look, 30, who.name) +
          '<span class="quiz-card-text"><span class="quiz-card-who">' + (who.you ? 'Your quiz' : esc(who.name) + '\u2019s quiz') +
            (forMe ? ' <span class="friend-new">challenged you</span>' : '') + '</span>' +
          '<span class="quiz-card-what">' + esc(quizTitle_(q.quiz)) + '</span>' +
          '<span class="quiz-card-scores"><strong>' + scoreOf(q) + '</strong> · ' + esc(ago(q.at)) +
            replies.map(x => ' · ' + esc(quizWho(x.code).name) + ' <strong>' + scoreOf(x) + '</strong>').join('') + '</span></span>' +
          (!who.you && !triedIt(q) ? '<button type="button" class="button small primary" data-quiz-try="' + esc(q.code) + '|' + esc(q.id) + '">Try it</button>' : '') + '</li>';
      }).join('') + '</ul>' +
      (all.length > 6 ? '<button type="button" class="text-button" data-quizzes-more>' + (quizzesAll ? 'Show the latest only' : 'Show all ' + num(all.length)) + '</button>' : '');
  }
  /** The Leaderboard's first tab: you and your friends by the share of birds named right, all time, over everyone's recent quizzes. */
  let quizAllTime = null, quizAllFor = '';                     // Lyrebird's totals, and the friends and quizzes they were fetched for
  function renderQuizBoard() {
    const box = $('#friend-quiz-board'), mine = readStore(SHARE_KEY, null), friends = readStore(FRIENDS_KEY, []);
    if (!current) { box.innerHTML = ''; return; }
    if (!mine || !friends.length) {
      box.innerHTML = '<p class="ai-note">' + (mine ? 'Add a friend in Friends and you\'ll see how you both do in the quiz.' : 'Share your list in Friends and your quiz results go on a board with your friends\'.') + '</p>';
      return;
    }
    const codes = friends.map(x => x.code).concat([mine.code]).slice(0, 50);
    const wanted = codes.join() + '|' + Math.max(0, ...quizList.map(q => q.at));      // again after a new quiz
    if (wanted !== quizAllFor && box.offsetParent) {
      quizAllFor = wanted;
      allTimeTotals('quiz', codes).then(list => { if (quizAllFor === wanted) { quizAllTime = list; renderQuizBoard(); } });
    }
    const rows = quizTable_(quizAllTime || quizTotals_(quizList));
    box.innerHTML = '<h3>Quiz scores with friends</h3>' + (rows.length
      ? '<ol class="fly-board-list">' + rows.map(r => {
          const who = quizWho(r.code);
          return '<li class="' + (who.you ? 'you' : '') + '"><span class="fly-place">' + (r.place ? num(r.place) : '–') + '</span>' + avatar(who.look, 26, who.name) +
            '<span class="fly-who">' + esc(who.name) + '</span><span class="fly-hint-count"></span><span class="fly-time fly-share">' + Math.round(100 * r.right / r.asked) + '%</span>' +
            '<span class="fly-legacy">' + num(r.right) + ' of ' + num(r.asked) + ' birds right · ' + countOf(r.games, 'quiz', 'quizzes') +
            (r.toGo ? ' · ' + num(r.toGo) + ' birds to go' : '') + '</span></li>';
        }).join('') + '</ol><p class="ai-note">The best share of birds named right, ' + (quizAllTime ? 'over every quiz' : 'over each person\'s last 20 quizzes') + '. You\'re placed once you\'ve been asked ' + QUIZ_RANK_FROM_ + '.</p>'
      : '<p class="ai-note">No quizzes yet. Play one and it\'s shared with your friends, to try and to be challenged with.</p>');
  }
  /** In Test yourself: friends' quizzes you haven't tried, challenges first. */
  function renderQuizInvites() {
    const box = $('#quiz-friends'), mine = readStore(SHARE_KEY, null);
    const untried = quizOriginals().filter(q => !(mine && q.code === mine.code) && !triedIt(q))
      .sort((a, b) => ((b.quiz.to || []).includes(mine && mine.code) - (a.quiz.to || []).includes(mine && mine.code)) || b.at - a.at).slice(0, 3);
    box.hidden = !untried.length || !current;
    box.innerHTML = box.hidden ? '' : '<p class="quiz-friends-head">From your friends</p><ul class="quiz-cards">' + untried.map(q => {
      const who = quizWho(q.code), forMe = mine && (q.quiz.to || []).includes(mine.code);
      return '<li class="quiz-card" style="--accent:' + who.look.hex + '">' + avatar(who.look, 28, who.name) +
        '<span class="quiz-card-text"><span class="quiz-card-who">' + esc(who.name) + (forMe ? ' challenged you' : ' tried a quiz') + '</span>' +
        '<span class="quiz-card-what">' + esc(quizTitle_(q.quiz)) + ': <strong>' + scoreOf(q) + '</strong></span></span>' +
        '<button type="button" class="button small primary" data-quiz-try="' + esc(q.code) + '|' + esc(q.id) + '">Try the same quiz</button></li>';
    }).join('') + '</ul>';
  }
  document.addEventListener('click', e => {
    const tryIt = e.target.closest('[data-quiz-try]');
    if (tryIt) { const [code, id] = tryIt.dataset.quizTry.split('|'); playFriendQuiz(code, id); }
    if (e.target.closest('[data-quizzes-more]')) { quizzesAll = !quizzesAll; renderQuizzes(); redrawTrail(); }
  });

  /** A friend's quiz, played exactly as they did. */
  async function playFriendQuiz(code, id) {
    const q = quizList.find(x => x.code === code && x.id === id);
    if (!q || !current) return;
    const sounds = q.quiz.by === 'sound' || q.quiz.by === 'mixed' ? await loadSounds() : {};
    const built = quizFromRecord_(q.quiz, checklist, sounds);
    showSection('quiz-plate', { push: true, scroll: true });
    chooseSubTab($('#games-tabs'), 'quiz');              // (it may be the Leaderboard that's open)
    if (built.problem) { $('#quiz-best').textContent = 'Sorry: ' + built.problem; return; }
    const who = quizWho(code);
    quizRun++;
    quiz = { mode: q.quiz.mode, level: q.quiz.level, by: q.quiz.by, pool: built.birds, birds: built.birds, allOptions: built.options, recordings: built.recordings,
      i: 0, score: 0, missed: [], about: q.quiz.about, scopeText: '', scopeSize: 0,
      replay: { code, id, name: who.name, label: who.name + '\u2019s quiz: ' + quizTitle_(q.quiz) + '. They named ' + scoreOf(q) + '.' } };
    $('#quiz-setup').hidden = true;
    $('#quiz-game').hidden = false;
    quizQuestion();
  }

  /** When a quiz ends: shared with your friends (if you share a list), then a challenge, or how you did on a friend's. */
  async function quizShared(done) {
    const box = $('#quiz-game .quiz-friends-result'), mine = readStore(SHARE_KEY, null);
    if (!box) return;
    if (!mine) { box.innerHTML = '<p class="ai-note">Share your list in Friends and your quizzes are shared with your friends too, to try and to be challenged with.</p>'; return; }
    const rec = Object.assign(quizRecord_({ by: done.by, mode: done.mode, level: done.level, about: done.about, birds: done.birds, options: done.allOptions,
      recordings: done.recordings, score: done.score }, checklist), done.replay ? { reply: { code: done.replay.code, id: done.replay.id } } : {});
    box.innerHTML = '<p class="working">Sharing with your friends…</p>';
    let saved;
    try {
      saved = await askLyrebird({ action: 'share', op: 'quiz', code: mine.code, editKey: mine.editKey, quiz: rec });
      if (!saved || !saved.ok) throw new Error((saved && saved.message) || 'no answer');
    } catch (err) { box.innerHTML = '<p class="ai-note">Sorry, this quiz couldn\'t be shared just now (' + esc(err.message) + ').</p>'; return; }
    quizList.unshift({ code: mine.code, id: saved.id, at: saved.at || Date.now(), quiz: rec });
    renderQuizzes();
    if (done.replay) {
      // How everyone did on this quiz
      const orig = quizList.find(x => x.code === done.replay.code && x.id === done.replay.id);
      const rows = [orig].concat(repliesTo(orig)).filter(Boolean);
      box.innerHTML = '<p class="quiz-vs-head">' + esc(done.replay.name) + '\u2019s quiz</p><ul class="quiz-vs">' + rows.map(x => {
        const who = quizWho(x.code);
        return '<li>' + avatar(who.look, 26, who.name) + '<span>' + esc(who.you ? 'You' : who.name) + '</span><strong>' + scoreOf(x) + '</strong></li>';
      }).join('') + '</ul>';
      return;
    }
    const friends = readStore(FRIENDS_KEY, []).filter(f => readFriend(f.code));
    box.innerHTML = '<p class="ai-note">Shared with your friends.</p>' + (friends.length ? '<div class="quiz-challenge" data-quiz-id="' + saved.id + '">' +
      '<p class="quiz-friends-head">Challenge a friend to the same quiz</p><div class="milestone-filter">' +
      friends.map(f => { const r = readFriend(f.code); return '<button type="button" class="milestone-chip" style="--accent:' + lookOf(r).hex + '" data-challenge="' + esc(f.code) + '" aria-pressed="false">' +
        avatar(lookOf(r), 18, r.friend.name) + esc(r.friend.name) + '</button>'; }).join('') + '</div>' +
      '<p><button type="button" class="button small primary" data-challenge-send>Send the challenge</button></p></div>' : '');
    box.dataset.rec = JSON.stringify(rec);
  }
  document.addEventListener('click', async e => {
    const chip = e.target.closest('[data-challenge]'), send = e.target.closest('[data-challenge-send]');
    if (chip) chip.setAttribute('aria-pressed', String(chip.getAttribute('aria-pressed') !== 'true'));
    if (!send) return;
    const box = send.closest('.quiz-challenge'), mine = readStore(SHARE_KEY, null), rec = JSON.parse(send.closest('.quiz-friends-result').dataset.rec);
    const to = [...box.querySelectorAll('[data-challenge][aria-pressed="true"]')].map(b => b.dataset.challenge);
    if (!to.length) { box.insertAdjacentHTML('beforeend', '<p class="ai-note">Pick a friend (or a few) first.</p>'); return; }
    send.disabled = true;
    try {
      const reply = await askLyrebird({ action: 'share', op: 'quiz', code: mine.code, editKey: mine.editKey, id: box.dataset.quizId, quiz: Object.assign({}, rec, { to }) });
      if (!reply || !reply.ok) throw new Error((reply && reply.message) || 'no answer');
      const names = to.map(c => quizWho(c).name);
      box.innerHTML = '<p class="quiz-right">Challenge sent to ' + esc(names.join(', ').replace(/, ([^,]*)$/, ' and $1')) + '. They\'ll see it in Test yourself.</p>';
      const q = quizList.find(x => x.id === box.dataset.quizId);
      if (q) q.quiz.to = to;
    } catch (err) { send.disabled = false; box.insertAdjacentHTML('beforeend', '<p class="ai-note">Sorry, it couldn\'t be sent just now (' + esc(err.message) + ').</p>'); }
  });

  // ---------- Your friends' milestones: the latest across all of them ----------
  let feedAll = false;
  function renderMilestonesFeed() {
    const box = $('#friend-milestones');
    const all = !current ? [] : readStore(FRIENDS_KEY, []).flatMap(f => {
      const r = readFriend(f.code);
      if (!r) return [];
      const who = r.friend.name, whose = who + '\u2019s', lk = lookOf(r);
      return friendMilestones_(r.friend.lifers, checklist).map(m => Object.assign({}, m, { who, lk,
        title: m.title.replace(/^Your /, whose + ' ').replace(/: your /, ': ' + whose + ' ') }));
    }).sort((a, b) => b.date - a.date);
    box.hidden = !all.length;
    if (!all.length) { box.innerHTML = ''; return; }
    const kind = { lifers: 'kind-lifer', families: 'kind-species', country: 'kind-place' };
    // Filters, as The count's milestones: by kind (all of them, in date order, at first), and by friend
    const people = [...new Map(all.map(m => [m.who, m.lk])).entries()];
    if (feedWho && !people.some(([w]) => w === feedWho)) feedWho = '';
    const byWho = feedWho ? all.filter(m => m.who === feedWho) : all;
    const counts = { lifers: 0, families: 0, country: 0 };
    byWho.forEach(m => counts[m.kind]++);
    if (feedKind !== 'all' && !counts[feedKind]) feedKind = 'all';
    const picked = feedKind === 'all' ? byWho : byWho.filter(m => m.kind === feedKind);
    const whole = feedAll || feedKind !== 'all' || feedWho;          // one kind or one friend: all of them
    const shown = whole ? picked.slice(0, 120) : picked.slice(0, 6);
    const FILTERS = [['all', 'All', byWho.length, ''], ['lifers', 'Lifers', counts.lifers, 'kind-lifer'], ['families', 'Families', counts.families, 'kind-species'],
      ['country', 'Countries', counts.country, 'kind-place']];
    box.innerHTML = '<h3>Your friends\' milestones</h3><div class="feed-filters">' +
      '<span class="feed-label" aria-hidden="true">Show</span><div class="milestone-filter" role="group" aria-label="Show milestones for">' + FILTERS.filter(([k, , n]) => k === 'all' || n).map(([k, label, n, cls]) =>
        '<button type="button" class="milestone-chip ' + cls + '" data-fkind="' + k + '" aria-pressed="' + (feedKind === k) + '">' + esc(label) + ' <span>' + num(n) + '</span></button>').join('') + '</div>' +
      (people.length > 1 ? '<span class="feed-label" aria-hidden="true">Whose</span><div class="milestone-filter feed-people" role="group" aria-label="Show milestones of">' +
        '<button type="button" class="milestone-chip" data-fwho="" aria-pressed="' + !feedWho + '">Everyone</button>' +
        people.map(([w, lk]) => '<button type="button" class="milestone-chip" style="--accent:' + lk.hex + '" data-fwho="' + esc(w) + '" aria-pressed="' + (feedWho === w) + '">' + avatar(lk, 18, w) + esc(w) + '</button>').join('') + '</div>' : '') +
      '</div>' +
      '<ol class="milestone-list">' + shown.map(m => {
        const sp = m.i !== undefined && checklist.species[m.i];
        return '<li class="milestone ' + kind[m.kind] + '">' + (sp ? birdIcon(sp.sci, sp.family, sp.order, 40) : '<span class="milestone-mark" aria-hidden="true">' + num(m.n) + '</span>') +
          '<span class="milestone-text"><span class="milestone-title">' + avatar(m.lk, 18, m.who) + esc(m.title) + '</span><span class="milestone-detail">' +
          (sp ? birdButton(sp.sci, esc(m.detail)) : esc(countryName(m.key.split(':')[1]) || m.detail)) + '</span><span class="milestone-date">' + esc(date(m.date)) + '</span></span></li>';
      }).join('') + '</ol>' +
      (!feedWho && feedKind === 'all' && picked.length > 6 ? '<button type="button" class="text-button" data-feed-more>' + (feedAll ? 'Show the latest only' : 'Show all ' + num(Math.min(picked.length, 120))) + '</button>' : '');
  }
  let feedKind = 'all', feedWho = '';
  $('#friend-milestones').addEventListener('click', e => {
    const k = e.target.closest('[data-fkind]'), w = e.target.closest('[data-fwho]');
    if (k) feedKind = k.dataset.fkind;
    else if (w) feedWho = w.dataset.fwho;
    else if (e.target.closest('[data-feed-more]')) feedAll = !feedAll;
    else return;
    renderMilestonesFeed();
    redrawTrail();
  });

  // ---------- Your friends' birds near you: the ones they've seen and you haven't, reported nearby lately ----------
  let nearKm = 25;
  function renderNear() {
    const box = $('#friend-near'), friends = readStore(FRIENDS_KEY, []).filter(f => readFriend(f.code));
    box.hidden = !friends.length || !current;
    if (box.hidden) { box.innerHTML = ''; return; }
    box.innerHTML = '<h3>Your friends\' birds near you</h3>' +
      '<p class="ai-note">Birds your friends have seen and you haven\'t, reported on eBird near you in the last 30 days: where to go to see them.</p>' +
      '<div class="near-go"><label>Within <select data-near-km>' + [10, 25, 50].map(k => '<option value="' + k + '"' + (k === nearKm ? ' selected' : '') + '>' + k + ' km</option>').join('') + '</select></label>' +
      '<button type="button" class="button small primary" data-near-go>Look near me</button></div><div class="near-result" aria-live="polite"></div>';
  }
  $('#friend-near').addEventListener('change', e => { if (e.target.matches('[data-near-km]')) nearKm = Number(e.target.value); });
  $('#friend-near').addEventListener('click', e => {
    if (!e.target.closest('[data-near-go]')) return;
    const out = $('#friend-near .near-result');
    if (!navigator.geolocation) { out.innerHTML = '<p class="ai-note">This browser can\'t tell where you are.</p>'; return; }
    out.innerHTML = '<p class="working">Finding where you are (your browser will ask first)…</p>';
    navigator.geolocation.getCurrentPosition(async pos => {
      const round = x => Math.round(x * 100) / 100;
      const here = { lat: round(pos.coords.latitude), lng: round(pos.coords.longitude) };
      out.innerHTML = '<p class="working">Asking eBird what\'s been seen within ' + nearKm + ' km…</p>' + skeleton('rows', 3);
      // Who has seen each bird you haven't
      const mine = mySpecies(), seenBy = new Map();
      readStore(FRIENDS_KEY, []).forEach(f => { const r = readFriend(f.code); if (r) r.friend.lifers.forEach((v, i) => { if (!mine.has(i)) seenBy.set(i, (seenBy.get(i) || []).concat(r.friend.name)); }); });
      try {
        const reply = await askLyrebird({ action: 'recent', near: Object.assign({ km: nearKm }, here) });
        if (!reply || !reply.ok) throw new Error((reply && reply.message) || 'no answer');
        const found = birdsNear_(reply, checklist, new Set(seenBy.keys()), here);
        out.innerHTML = !found.length ? '<p class="ai-note">None of your friends\' birds that you haven\'t seen have been reported within ' + nearKm + ' km lately. Try a wider circle, or Explore.</p>' :
          '<p class="ai-note">' + num(found.length) + ' of them, nearest first:</p><ul class="friend-birds near-list">' + found.map(b => {
            const sp = checklist.species[b.i], whoSaw = seenBy.get(b.i);
            const map = b.lat !== null ? ' · <a href="https://www.openstreetmap.org/?mlat=' + b.lat + '&mlon=' + b.lng + '#map=14/' + b.lat + '/' + b.lng + '" target="_blank" rel="noopener">map</a>' : '';
            return '<li>' + birdIcon(sp.sci, sp.family, sp.order, 40) + '<span>' + birdButton(sp.sci, esc(sp.common)) +
              '<span class="explore-when">' + esc(b.loc || 'A private place') + (b.km !== null ? ' · ' + (b.km < 10 ? b.km.toFixed(1) : num(Math.round(b.km))) + ' km' : '') +
              (b.date ? ' · ' + esc(date(new Date(b.date.slice(0, 10) + 'T12:00:00'))) : '') + map + '</span>' +
              '<span class="explore-when">Seen by ' + esc(whoSaw.slice(0, 3).join(', ')) + (whoSaw.length > 3 ? ' and ' + num(whoSaw.length - 3) + ' more' : '') + '</span></span></li>';
          }).join('') + '</ul>';
      } catch (err) { out.innerHTML = '<p class="ai-note">Sorry, eBird couldn\'t be asked just now (' + esc(err.message) + ').</p>'; }
      redrawTrail();
    }, err => {
      out.innerHTML = '<p class="ai-note">' + (err.code === 1 ? 'No problem: your location stays private.' : 'Your location couldn\'t be found just now.') + '</p>';
    }, { maximumAge: 10 * 60 * 1000, timeout: 15000 });
  });

  // ---------- Their latest trips: the birds on them you haven't seen, and the whole trip ----------
  /** A trip's birds: the ones new for you, with the whole trip (in the order seen, new ones in gold) a click away. */
  function tripBirds(trip) {
    const marked = new Set(trip.newForMe);
    return '<div data-trip-part="new">' + (trip.newForMe.length ? birdList(trip.newForMe) : '<p class="ai-note">You\'ve seen every bird on it.</p>') + '</div>' +
      '<div data-trip-part="all" hidden><p class="ai-note">All ' + num(trip.birds.length) + ', in the order they were seen' + (trip.newForMe.length ? '; the gold ones would be new for you' : '') + '.</p>' +
        birdWall(trip.birds, null, marked) + '</div>' +
      '<button type="button" class="text-button" data-trip-all>See the whole trip (' + num(trip.birds.length) + ' species)</button>';
  }
  $('#friends-plate').addEventListener('click', e => {
    const btn = e.target.closest('[data-trip-all]');
    if (!btn) return;
    const box = btn.parentElement, all = box.querySelector('[data-trip-part="all"]'), showAll = all.hidden;
    all.hidden = !showAll;
    box.querySelector('[data-trip-part="new"]').hidden = showAll;
    btn.textContent = showAll ? 'Just the birds new for you' : 'See the whole trip (' + num(all.querySelectorAll('li').length) + ' species)';
    redrawTrail();
  });

  function renderTrips() {
    const box = $('#friend-trips');
    if (refreshing) return;
    renderNear();
    renderWants();
    renderPlan();
    exploreWithMenu();
    const mine = mySpecies();
    const trips = !current ? [] : readStore(FRIENDS_KEY, []).map(f => { const r = readFriend(f.code), trip = r && friendTrip_(r.summary, checklist, mine); return trip && { r, trip }; })
      .filter(Boolean).sort((a, b) => (a.trip.to < b.trip.to ? 1 : -1));
    box.hidden = !trips.length;
    if (!trips.length) { box.innerHTML = ''; return; }
    // New trips come first in the box (it's what the tile's "new trip" badge is about), each marked and open
    const isNew = x => tripsNewNow.has(x.r.code), fresh = trips.filter(isNew).length;
    trips.sort((a, b) => isNew(b) - isNew(a));
    const panel = $('#fbox-explore');
    if (fresh) panel.prepend(box); else $('#friend-wants').after(box);
    box.classList.toggle('has-new', !!fresh);
    box.innerHTML = '<h3>Your friends\' latest trips' + (fresh ? ' <span class="friend-trip-newcount">' + num(fresh) + ' new</span>' : '') + '</h3>' +
      '<p class="ai-note">When a friend shares a trip, the birds they saw that you haven\'t show here: possible lifers if you go there too. ' +
      'A trip is marked new (and counted on the Explore together tile) until you\'ve looked at it.</p>' +
      trips.map(x => { const { r, trip } = x; return '<details class="friend-trip' + (isNew(x) ? ' is-new' : '') + '"' + (trips.length === 1 || isNew(x) ? ' open' : '') + ' style="--accent:' + lookOf(r).hex + '"><summary>' +
        (isNew(x) ? '<span class="friend-trip-tag">New trip</span>' : '') + avatar(lookOf(r), 24, r.friend.name) + '<strong>' + esc(r.friend.name) + '</strong> · ' +
        (trip.countries.length ? countryList(trip.countries) + ' · ' : '') + esc(rangeText(trip.from, trip.to)) + ' · ' + num(trip.birds.length) + ' species, ' +
        (trip.newForMe.length ? '<b class="friend-tripnew">' + num(trip.newForMe.length) + ' new for you</b>' : 'none new for you') + '</summary>' +
        tripBirds(trip) + '</details>'; }).join('');
    redrawTrail();
  }

  // ---------- Two lists compared ----------
  function birdList(ids, extra) {
    if (ids.length > 12) return birdWall(ids);          // a long list: a sticker wall instead
    return '<ul class="friend-birds">' + ids.map(i => {
      const sp = checklist.species[i], more = extra && extra(i);
      return '<li>' + birdIcon(sp.sci, sp.family, sp.order, 32) + '<span>' + birdButton(sp.sci, esc(sp.common)) + localNameHtml(i) +
        (more ? '<span class="explore-when">' + more + '</span>' : '') + '</span></li>';
    }).join('') + '</ul>';
  }

  /** Birds as a sticker wall, like the share card's: each opens its fact file, its name on hover; the first WALL shown, the rest on request. */
  const WALL = 40;
  function birdWall(ids, extra, marked) {
    return '<ul class="friend-wall">' + ids.map(i => {
      const sp = checklist.species[i], more = extra && extra(i), isNew = marked && marked.has(i);
      const label = sp.common + (more ? ' (' + more + ')' : '') + (isNew ? ', new for you' : '');
      return '<li' + (isNew ? ' class="new-for-you"' : '') + '>' + '<button type="button" class="bird-link" data-sci="' + esc(sp.sci) + '" title="' + esc(label) + '" aria-label="' + esc(label) + '">' +
        birdIcon(sp.sci, sp.family, sp.order, 64) + '</button></li>';
    }).join('') + '</ul>' +
      (ids.length > WALL ? '<button type="button" class="text-button friend-wall-more" data-wall-more>Show all ' + num(ids.length) + '</button>' : '');
  }
  $('#friends-plate').addEventListener('click', e => {
    const more = e.target.closest('[data-wall-more]');
    if (!more) return;
    const wall = more.previousElementSibling, all = wall.classList.toggle('all');
    more.textContent = all ? 'Show fewer' : 'Show all ' + num(wall.children.length);
    redrawTrail();
  });

  /** An example bird for a family: one with a sticker if there is one, preferring a bird only they have seen (one to look out for). */
  /**
   * A family's examples: a bird only you have seen and a bird only they have (either may be missing), each with a
   * sticker if there is one; `lead` is whoever is ahead in that family, whose bird gets the picture.
   * @return {{mine:?number, theirs:?number, lead:'mine'|'theirs'}}
   */
  function familyExamples(f, theirs, mine) {
    const hasSticker = i => !!stickerFor_(checklist.species[i], stickers);
    const pick = list => (list.length ? list.find(hasSticker) ?? list[0] : null);
    const ex = { mine: pick(f.members.filter(i => mine.has(i) && !theirs.has(i))), theirs: pick(f.members.filter(i => theirs.has(i) && !mine.has(i))) };
    ex.lead = (f.theirs >= f.mine && ex.theirs !== null) || ex.mine === null ? 'theirs' : 'mine';
    return ex;
  }

  // ---------- Compare by place: every friend's list and yours, for the birds of one country, state or province ----------
  // A friend's shared list says only which country each bird was first seen in, so a place is compared by its birds:
  // eBird's list of every species recorded there (through Lyrebird), and who of you has seen each one, anywhere.
  let placeHidden = new Set(), placeLast = null;                     // friends left out by the filter; the last place's answer
  let placeThere = true;                                             // only birds each of you saw in the place (friends who share their states)
  let placeMenuFor = null, placeOpen = null;                         // the list the menu was made for; the friend whose birds are open ('' none)
  async function setupPlacePicker() {
    const R = await exploreLoading;
    if (!R || !current || placeMenuFor === current) return;
    const before = placeMenuFor && $('#place-country').value;
    placeMenuFor = current;
    $('#place-country').innerHTML = countryOptions(R.countries);       // yours first, so it starts on the one you bird in most
    if (before) $('#place-country').value = before;
    placeStates();
  }
  function placeStates() {
    const list = (exploreRegions && exploreRegions.states[$('#place-country').value]) || [];
    $('#place-state').innerHTML = '<option value="">All of it</option>' + list.map(([c, n]) => '<option value="' + esc(c) + '">' + esc(n) + '</option>').join('');
    $('#place-state').disabled = !list.length;
  }
  $('#place-country').addEventListener('change', placeStates);
  $('#compare-tabs').addEventListener('subtab', e => { if (e.detail === 'place') setupPlacePicker(); });
  $('#place-form').addEventListener('submit', async e => {
    e.preventDefault();
    const region = $('#place-state').value || $('#place-country').value, out = $('#place-result');
    if (!region || !current) return;
    const name = $('#place-state').value ? $('#place-state').selectedOptions[0].textContent + ', ' + $('#place-country').selectedOptions[0].textContent : $('#place-country').selectedOptions[0].textContent;
    out.innerHTML = '<p class="working">Asking eBird which birds have been recorded in ' + esc(name) + '…</p>' + skeleton('rows', 3);
    try {
      const reply = await askLyrebird({ action: 'species', region });
      if (!reply || !reply.ok) throw new Error((reply && reply.message) || 'no answer');
      const idx = codeIndex(), place = [...new Set(reply.species.map(c => idx.get(c)).filter(i => i !== undefined && !checklist.species[i].extinct))];
      placeLast = { name, place, region };
      placeOpen = null;
      drawPlace();
    } catch (err) { out.innerHTML = '<p class="ai-note">Sorry, eBird couldn\'t be asked just now (' + esc(err.message) + ').</p>'; }
  });
  function drawPlace() {
    const out = $('#place-result');
    if (!placeLast || !current) return;
    const all = readStore(FRIENDS_KEY, []).map(f => readFriend(f.code)).filter(Boolean);
    // Only birds seen there: you, from your own file's states; friends who share theirs; the rest are named, not counted
    const there = placeThere, region = placeLast.region, stats = (current.d.stats && current.d.stats.species) || {};
    const noStates = there ? all.filter(r => !r.friend.states) : [];
    const shown = all.filter(r => !placeHidden.has(r.code) && !noStates.includes(r));
    const mine = new Set(current.d.lifers.map(l => l.i).filter(i => !there || seenIn_((stats[i] || {}).states, region)));
    const d = placeDiff_(placeLast.place, mine, shown.map(r => ({ code: r.code, name: r.friend.name,
      has: there ? i => { const l = r.friend.lifers.get(i); return !!l && seenIn_(l.states, region); } : i => r.friend.lifers.has(i) })));
    // One friend's birds are open from the start: the one with most to gain from, or whoever you opened last
    const openCode = placeOpen === '' ? '' : (d.rows.find(x => x.code === placeOpen) || d.rows[0] || {}).code;
    const most = Math.max(1, ...d.rows.map(x => Math.max(x.theirs.length, x.mine.length)));
    const bar = (n, cls, label) => '<span class="fd-row"><span class="fd-track"><span class="fd-bar ' + cls + '" style="width:' + Math.max(n ? 2 : 0, n / most * 100).toFixed(1) +
      '%"></span></span><span class="fd-fig"><span class="visually-hidden">' + label + ' </span>' + num(n) + '</span></span>';
    out.innerHTML = '<p class="explore-summary"><strong>' + esc(placeLast.name) + '</strong>: ' + num(placeLast.place.length) + ' species recorded by eBird birders. You\'ve seen ' + num(d.mineHere) +
        ' of them ' + (there ? 'there' : 'anywhere') + '.</p>' +
      '<label class="friend-check place-there"><input type="checkbox" data-place-there' + (there ? ' checked' : '') + '> Only birds each of you saw in ' + esc(placeLast.name.split(',')[0]) +
        ' (otherwise, the place\'s birds seen anywhere)</label>' +
      (noStates.length ? '<p class="ai-note">' + esc(noStates.map(r => r.friend.name).join(', ')) + (noStates.length === 1 ? ' hasn\'t' : ' haven\'t') +
        ' shared the states they\'ve seen birds in, so ' + (noStates.length === 1 ? 'isn\'t' : 'aren\'t') + ' counted here. Untick the box above to compare the place\'s birds seen anywhere.</p>' : '') +
      (all.length > 1 ? '<div class="place-filter" role="group" aria-label="Which friends">Friends: ' + all.map(r => '<label class="place-friend"><input type="checkbox" data-place-friend="' + esc(r.code) + '"' +
        (placeHidden.has(r.code) ? '' : ' checked') + '> ' + esc(r.friend.name) + '</label>').join('') + '</div>' : '') +
      (d.rows.length ? '<p class="fd-key"><span class="key mine"></span>Only you <span class="key theirs"></span>Only them</p><ul class="place-rows">' + d.rows.map(x =>
        '<li><details' + (x.code === openCode ? ' open' : '') + '><summary class="place-row"><span class="place-name">' + esc(x.name) + '</span>' + bar(x.mine.length, 'mine', 'Only you') + bar(x.theirs.length, 'theirs', 'Only ' + x.name) +
          '<span class="place-both">' + num(x.both) + ' both</span></summary><div class="place-walls" data-place-code="' + esc(x.code) + '">' + (x.code === openCode ? placeWalls(x) : '') + '</div></details></li>').join('') + '</ul>' +
        // Two friends or more: all of them together too, both ways round
        (shown.length > 1 ? '<section class="place-walls place-all"><h3>You and ' + (shown.length === 2 ? 'both friends' : 'all ' + num(shown.length) + ' friends') + '</h3><h4>Seen by any of them, not by you <span>' + num(d.anyTheirs.length) + '</span></h4>' +
          (d.anyTheirs.length ? birdWall(d.anyTheirs.map(x => x.i), i => 'seen by ' + d.anyTheirs.find(x => x.i === i).who.join(', ')) : NO_BIRDS) +
          '<h4>Seen by you, not by any of them <span>' + num(d.onlyMine.length) + '</span></h4>' + (d.onlyMine.length ? birdWall(d.onlyMine) : NO_BIRDS) + '</section>' : '')
        : '<p class="ai-note">No friends chosen.</p>') +
      '<p class="ai-note">Birds of a place are the species eBird birders have recorded there. ' + (there ? 'Seen there uses the states each bird was seen in (your file, and the friends who share theirs).'
        : 'Who has seen each counts anywhere.') + (shown.length > 1 ? ' Tap a friend to see the birds between the two of you.' : '') + '</p>';
    redrawTrail();
  }
  /** The place's birds only one of you has seen: theirs, then yours. x: a row of placeDiff_. */
  const NO_BIRDS = '<p class="ai-note">None.</p>';
  function placeWalls(x) {
    const who = esc(x.name);
    return '<h4>Seen by ' + who + ', not by you <span>' + num(x.theirs.length) + '</span></h4>' + (x.theirs.length ? birdWall(x.theirs) : NO_BIRDS) +
      '<h4>Seen by you, not by ' + who + ' <span>' + num(x.mine.length) + '</span></h4>' + (x.mine.length ? birdWall(x.mine) : NO_BIRDS);
  }
  // A friend tapped: theirs open, anyone else's closed (the lists drawn only for the one that's open)
  $('#place-result').addEventListener('click', e => {
    const row = e.target.closest('.place-row');
    if (!row) return;
    e.preventDefault();
    const code = row.parentElement.querySelector('.place-walls').dataset.placeCode, top = row.getBoundingClientRect().top;
    placeOpen = row.parentElement.open ? '' : code;
    drawPlace();
    const again = [...document.querySelectorAll('#place-result .place-walls[data-place-code]')].find(b => b.dataset.placeCode === code).previousElementSibling;
    again.focus({ preventScroll: true });
    window.scrollBy({ top: again.getBoundingClientRect().top - top, behavior: 'instant' });       // the row stays under your finger
  });
  $('#place-result').addEventListener('change', e => {
    if (e.target.closest('[data-place-there]')) { placeThere = e.target.checked; drawPlace(); return; }
    const c = e.target.closest('[data-place-friend]');
    if (!c) return;
    if (c.checked) placeHidden.delete(c.dataset.placeFriend); else placeHidden.add(c.dataset.placeFriend);
    drawPlace();
  });

  /** The two walls, filtered by the country and rarity chosen. */
  let wallState = null;
  function drawWalls() {
    const box = $('#friend-compare .friend-walls');
    if (!box || !wallState) return;
    const w = wallState, f = { cc: box.querySelector('[data-fw="cc"]').value, rarity: box.querySelector('[data-fw="rarity"]').value, region: box.querySelector('[data-fw="region"]').value };
    const theirs = filterBirds_(w.theirs, f, w.theirCc, checklist), mine = filterBirds_(w.mine, f, w.myCc, checklist);
    const filtered = f.cc || f.rarity || f.region;
    // The region rows above: the one chosen is marked
    document.querySelectorAll('#friend-compare [data-fw-region]').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.fwRegion === f.region)));
    const none = '<p class="ai-note">None' + (filtered ? ' with these filters' : '') + '.</p>';
    box.querySelector('[data-fw-list="theirs"]').innerHTML = '<h4>Seen by ' + w.who + ', not by you <span>' + num(theirs.length) + (filtered ? ' of ' + num(w.theirs.length) : '') + '</span></h4>' +
      (theirs.length ? birdWall(theirs, w.theirWhenText) : none);
    box.querySelector('[data-fw-list="mine"]').innerHTML = '<h4>Seen by you, not by ' + w.who + ' <span>' + num(mine.length) + (filtered ? ' of ' + num(w.mine.length) : '') + '</span></h4>' +
      (mine.length ? birdWall(mine) : none);
    redrawTrail();
  }
  $('#friend-compare').addEventListener('change', e => { if (e.target.closest('[data-fw]')) drawWalls(); });
  // A region in "Where your lists differ": the walls below show just the birds of that region (again: all of them)
  $('#friend-compare').addEventListener('click', e => {
    const b = e.target.closest('[data-fw-region]'), sel = $('#friend-compare [data-fw="region"]');
    if (!b || !sel) return;
    sel.value = sel.value === b.dataset.fwRegion ? '' : b.dataset.fwRegion;
    drawWalls();
    $('#friend-compare .friend-walls').scrollIntoView({ behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth', block: 'start' });
  });

  async function compareWith(code) {
    comparing = code;
    writeStore(COMPARING_KEY, code);
    renderFriendList();
    const box = $('#friend-compare');
    box.innerHTML = '<p class="working">Fetching their list…</p>' + skeleton('rows', 3);
    try { await fetchFriend(code); } catch (err) {
      box.innerHTML = '<p class="ai-note">Sorry, their list couldn\'t be fetched just now (' + esc(err.message) + ').</p>';
      return;
    }
    if (comparing !== code || !current) return;
    const r = readFriend(code), friend = r.friend, mineIdx = current.d.lifers.map(l => l.i), mine = new Set(mineIdx);
    const c = compareLists_(mineIdx, friend.lifers, checklist), who = esc(friend.name);
    const trip = friendTrip_(r.summary, checklist, mine);
    const days = Math.round((Date.now() - r.updated) / 86400000);
    const theirWhenText = i => { const f = friend.lifers.get(i); return f && f.date ? date(new Date(f.date + 'T12:00:00')) + (f.cc ? ', ' + countryName(f.cc) : '') : ''; };
    const theirWhen = i => { const f = friend.lifers.get(i); return f && f.date ? esc(date(new Date(f.date + 'T12:00:00'))) + (f.cc ? ' · ' + esc(countryName(f.cc)) : '') : ''; };
    const most = Math.max(1, ...c.families.slice(0, 8).map(f => Math.max(f.mine, f.theirs)));
    // Looked at: their newest update is no longer flagged as new
    const friends = readStore(FRIENDS_KEY, []), me = friends.find(f => f.code === code), wasNew = !!me && hasNew(me);
    if (me) { me.seen = r.updated; writeStore(FRIENDS_KEY, friends); }
    // The two long lists, as sticker walls, with a filter by first country and by rarity
    const myStats = (current.d.stats && current.d.stats.species) || {};
    const theirCc = i => (friend.lifers.get(i) || {}).cc || '', myCc = i => (myStats[i] && myStats[i].firstCountry) || '';
    const allCc = c.onlyTheirs.map(theirCc).concat(c.onlyMine.map(myCc));
    const places = birdCountries_(allCc.map((_, k) => k), k => allCc[k]);
    // Where your lists differ, by where the birds live (AviList's regions): theirs and yours, side by side
    const regions = regionDiff_(c.onlyTheirs, c.onlyMine, checklist), REGION_ROWS = 6;
    const regionMost = Math.max(1, ...regions.map(x => Math.max(x.theirs, x.mine)));
    const regionBlock = regions.length ? '<section class="friend-block kind-place friend-regions"><h4>Where your lists differ <span>by where the birds live</span></h4>' +
      '<p class="fd-key"><span class="key mine"></span>Only you <span class="key theirs"></span>Only ' + who + '</p><ul class="region-diff">' +
      regions.slice(0, REGION_ROWS).map(x => {
        const bar = (n, cls, label) => '<span class="fd-row"><span class="fd-track"><span class="fd-bar ' + cls + '" style="width:' + Math.max(n ? 2 : 0, n / regionMost * 100).toFixed(1) +
          '%"></span></span><span class="fd-fig"><span class="visually-hidden">' + label + ' </span>' + num(n) + '</span></span>';
        return '<li><button type="button" class="region-row" data-fw-region="' + esc(x.region) + '" aria-pressed="false"><span class="region-name">' + esc(x.region) + '</span>' +
          bar(x.mine, 'mine', 'Only you') + bar(x.theirs, 'theirs', 'Only ' + friend.name) + '</button></li>';
      }).join('') + '</ul><p class="ai-note">Birds counted in each region they breed in. Tap one to see just those birds below.</p></section>' : '';
    const walls = (c.onlyTheirs.length || c.onlyMine.length) ? '<section class="friend-block friend-walls kind-lifer">' +
      '<div class="fw-filters"><label>Country <select data-fw="cc"><option value="">All countries</option>' +
        places.map(p => '<option value="' + esc(p.cc) + '">' + esc(countryName(p.cc)) + ' (' + num(p.n) + ')</option>').join('') + '</select></label>' +
      '<label>Birds of <select data-fw="region"><option value="">Anywhere</option>' +
        regions.map(x => '<option value="' + esc(x.region) + '">' + esc(x.region) + '</option>').join('') + '</select></label>' +
      '<label>Rarity <select data-fw="rarity"><option value="">Any</option><option value="NT">Near Threatened or rarer</option>' +
        '<option value="VU">Threatened (Vulnerable or worse)</option><option value="EN">Endangered or worse</option></select></label></div>' +
      '<div data-fw-list="theirs"></div><div data-fw-list="mine"></div>' +
      '<p class="ai-note">Country is where each bird was first seen (by ' + who + ' for theirs, by you for yours); Birds of is where it breeds. Rarity is the bird\'s IUCN Red List status.</p></section>' : '';
    wallState = { who, theirs: c.onlyTheirs, mine: c.onlyMine, theirCc, myCc, theirWhenText };
    box.innerHTML =
      '<h3 class="friend-head">' + avatar(lookOf(r), 40, friend.name) + 'You and ' + who + '</h3>' +
      (readStore(FRIENDS_KEY, []).length > 1 ? '<p class="ai-note">Tap a friend\'s name (on the leaderboard or in your friends list) to compare with them instead.</p>' : '') +
      '<p class="ai-note">' + who + '\'s list was updated ' + ago(r.updated) +
        (days > 30 ? ': it may have grown since, as it changes only when they load a newer eBird file.' : '.') +
        (friend.unknown ? ' ' + num(friend.unknown) + ' of their species aren\'t on AviList by that name, so they aren\'t compared.' : '') + '</p>' +
      '<div class="stats friend-stats">' +
        '<div class="stat kind-species"><span class="n">' + num(mineIdx.length) + '</span><span class="label">You</span></div>' +
        '<div class="stat kind-place"><span class="n">' + num(friend.lifers.size) + '</span><span class="label">' + who + '</span></div>' +
        '<div class="stat kind-other"><span class="n">' + num(c.both) + '</span><span class="label">Seen by both</span></div>' +
        '<div class="stat kind-lifer"><span class="n">' + num(c.onlyTheirs.length) + '</span><span class="label">New for you</span><span class="of">seen by ' + who + ', not you</span></div></div>' +
      '<div id="friend-together"></div>' +
      (r.added.length ? '<section class="friend-block kind-lifer' + (wasNew ? ' fresh' : '') + '"><h4>New on ' + who + '\'s list <span>' + num(r.added.length) + ' at their latest update' +
        (r.since && r.since.updated ? ' (the one before was ' + esc(date(new Date(r.since.updated))) + ')' : '') + '</span></h4>' +
        birdList(r.added, i => [theirWhen(i), mine.has(i) ? '' : 'new for you too'].filter(Boolean).join(' · ')) + '</section>' : '') +
      (trip ? '<section class="friend-block kind-place"><h4>' + who + '\'s latest trip <span>' + (trip.countries.length ? countryList(trip.countries) + ', ' : '') + esc(rangeText(trip.from, trip.to)) +
        ', ' + num(trip.birds.length) + ' species</span></h4>' +
        (trip.newForMe.length ? '<p class="ai-note">' + num(trip.newForMe.length) + ' of them would be new for you:</p>' : '') + tripBirds(trip) + '</section>' : '') +
      regionBlock + walls +
      (c.families.length ? '<section class="friend-block kind-other"><h4>Where your lists differ most</h4>' +
        '<p class="fd-key"><span class="key mine"></span>You <span class="key theirs"></span>' + who + '</p><ul class="friend-families">' +
        c.families.slice(0, 8).map(f => {
          const ex = familyExamples(f, friend.lifers, mine), lead = ex[ex.lead] ?? f.members[0], sp = checklist.species[lead];
          const eg = (i, whose) => { const b = checklist.species[i]; return birdButton(b.sci, esc(b.common)) + ' <span class="fd-who">(only ' + whose + ')</span>'; };
          const egs = [ex.mine !== null ? eg(ex.mine, 'you') : '', ex.theirs !== null ? eg(ex.theirs, who) : ''].filter(Boolean);
          const row = (who2, n, cls) => '<span class="fd-row"><span class="fd-track"><span class="fd-bar ' + cls + '" style="width:' + Math.max(n ? 2 : 0, n / most * 100).toFixed(1) +
            '%"></span></span><span class="fd-fig"><span class="visually-hidden">' + who2 + ' </span>' + num(n) + '</span></span>';
          return '<li>' + birdIcon(sp.sci, sp.family, sp.order, 40) + '<span class="fd-body"><span class="fd-name">' + esc(f.family) +
            (egs.length ? '<span class="fd-eg">e.g. ' + egs.join(' · ') + '</span>' : '') + '</span>' + row('You', f.mine, 'mine') + row(friend.name, f.theirs, 'theirs') + '</span></li>';
        }).join('') + '</ul></section>' : '') +
      '';
    drawWalls();
    renderTogether(code);
    renderFriendList();
    if (wasNew) renderBoard();
    redrawTrail();
  }

  /** The days you birded with the friend you're comparing: your outings that match theirs, when you've both ticked it. */
  async function renderTogether(code) {
    const box = $('#friend-together'), r = readFriend(code);
    if (!box || !r || !current) return;
    const who = esc(r.friend.name), mine = readStore(SHARE_KEY, null), theirs = Array.isArray(r.summary.together) ? r.summary.together : null;
    const tick = '“Find the days my friends and I birded together”';
    if (!mine || !mine.together) {
      box.innerHTML = theirs && mine && !isSample() ? '<p class="ai-note friend-together-ask">' + who + ' is matching outings with friends. Tick ' + tick + ' on your card to see the days you birded together.</p>' : '';
      return;
    }
    if (!theirs) { box.innerHTML = '<p class="ai-note friend-together-ask">When ' + who + ' ticks ' + tick + ' too, the days you birded together show here.</p>'; return; }
    box.innerHTML = '<p class="working">Looking for the days you birded together…</p>';
    const map = await myHashes(), set = new Set(theirs);
    if (comparing !== code) return;
    const t = togetherWith_(mySpots(), key => set.has(map.get(key)), current.d.lifers.map(l => ({ i: l.i, date: l.date ? isoDay_(l.date) : '' })));
    const day = d => esc(date(new Date(d + 'T12:00:00')));
    box.innerHTML = !t ? '<p class="ai-note friend-together-ask">No days birding together found yet. An outing counts when you were both within about 2 km of each other on the same day.</p>'
      : '<section class="friend-block kind-species friend-together"><h4>Birding together <span>' + num(t.days) + ' day' + (t.days === 1 ? '' : 's') + ' · ' + num(t.species.length) + ' species</span></h4>' +
        '<p class="ai-note">Your first day out together: ' + day(t.first.date) + (t.first.loc ? ' at ' + esc(t.first.loc) : '') +
          (t.days > 1 ? '. The most recent: ' + day(t.last.date) + (t.last.loc ? ' at ' + esc(t.last.loc) : '') : '') + '. The species are from your own lists on those days.</p>' +
        (t.lifers.length ? '<p class="ai-note">' + num(t.lifers.length) + ' of your lifers came on a day out with ' + who + ':</p>' +
          birdList(t.lifers, i => { const l = current.d.lifers.find(x => x.i === i); return l && l.date ? esc(date(l.date)) : ''; }) : '') + '</section>';
  }

  // ---------- When a list is drawn, and a friend's link ----------
  /** Called as the dashboard is drawn: your share card, your friends (fetched together), and a friend's link waiting to be opened. */
  function renderFriends() {
    restoreSubTab($('#compare-tabs'));               // One friend, or By place, as you left it
    renderShareMine();
    autoUpdateMine();
    renderFriendList();
    refreshFriends().then(() => {
      if ($('#games-tab-board').getAttribute('aria-selected') === 'true') restoreSubTab($('#board-tabs'));   // its names and pictures, now they're here
      flyFriends();                                 // (and a Flyway finish that couldn't be sent at the time, offline, goes now)
      if (pendingFriend) {
        const code = pendingFriend;
        pendingFriend = null;
        addFriend(code).then(() => { showBox('compare'); chooseSubTab($('#compare-tabs'), 'one'); showSection('friends-plate', { push: true, scroll: true }); });
      } else {
        // A comparison is always open: the friend you looked at last, else one with new birds, else your first friend
        const friends = readStore(FRIENDS_KEY, []).filter(f => readFriend(f.code));
        const last = readStore(COMPARING_KEY, null);
        const pick = comparing || (friends.some(f => f.code === last) && last) || (friends.find(hasNew) || friends[0] || {}).code;
        if (pick) compareWith(pick);
      }
    });
  }

  // A friend's link (…?friend=SWIFT-K7Q4-M2XD): kept until a list is loaded, then they're added and compared.
  // The code is taken out of the address, so it isn't left in the history or shared on by accident.
  // Copying your device link or key, and pasting a key on this device
  document.addEventListener('click', async e => {
    const copy = e.target.closest('[data-device-copy]'), paste = e.target.closest('[data-device-paste]'), mine = readStore(SHARE_KEY, null);
    if (paste) { pasteDevice(); return; }
    if (!copy || !mine) return;
    const text = copy.dataset.deviceCopy === 'link' ? deviceLink(mine) : deviceKeyOf(mine);
    try { await navigator.clipboard.writeText(text); copy.textContent = 'Copied'; } catch (err) { $('#share-note').textContent = text; }
  });
  document.addEventListener('click', async e => {
    const btn = e.target.closest('[data-copy-code]');
    if (!btn) return;
    try { await navigator.clipboard.writeText(btn.dataset.copyCode); btn.textContent = 'Copied'; } catch (err) { btn.textContent = btn.dataset.copyCode; }
  });
  (function deviceLinkOpened() {
    const m = location.hash.startsWith('#device=') && decodeURIComponent(location.hash.slice(8)).match(DEVICE_KEY);
    if (!location.hash.startsWith('#device=')) return;
    history.replaceState(null, '', location.pathname + location.search);        // out of the address and the history
    if (!m) return;
    const apple = /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
    const inApp = matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
    useDevice(m[1], m[2]).then(() => {
      if (apple && !inApp) $('#friend-invite').insertAdjacentHTML('beforeend', ' <span class="invite-app">Using the Life List app too? <button type="button" class="button small" data-copy-code="' +
        esc(m[1] + '.' + m[2]) + '">Copy the device key</button> then open the app, go to Friends and press Paste.</span>');
    });
  })();

  (function friendLink() {
    const code = tidyCode(new URLSearchParams(location.search).get('friend'));
    if (!FRIEND_CODE.test(code)) return;
    pendingFriend = code;
    history.replaceState(null, '', location.pathname + location.hash);
    fetchFriend(code).then(got => {
      const invite = $('#friend-invite');
      invite.textContent = String(got.summary.name || 'A friend') + ' would like to compare bird lists with you. Load your eBird file (or try the sample) and you\'ll see how yours compare.';
      // On an iPhone or iPad, links open in Safari, never the home-screen app (which keeps its own, separate list),
      // so the code is offered to copy into the app
      const apple = /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
      const inApp = matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
      if (apple && !inApp) {
        invite.insertAdjacentHTML('beforeend', ' <span class="invite-app">Using the Life List app? <button type="button" class="button small" data-copy-code="' + esc(code) + '">Copy the code</button> ' +
          'then open the app, go to Friends and press Paste.</span>');
      }
      invite.hidden = false;
    }).catch(() => { /* shown once a list is loaded */ });
  })();
