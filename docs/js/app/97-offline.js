  // ===== Part: Offline: the site as an installable app, and your list kept on this device if you choose (docs/js/app/97-offline.js) =====

  // The offline helper (docs/sw.js): only on a secure address (GitHub Pages, or localhost)
  if ('serviceWorker' in navigator && (location.protocol === 'https:' || location.hostname === 'localhost')) {
    navigator.serviceWorker.register('sw.js').catch(() => { /* no offline copy: the site works as before */ });
  }

  // Your list, kept only if you tick the box: in this browser's own storage (IndexedDB, which holds
  // big files), never sent anywhere. Opening the site without signal then opens your list too.
  const savedDb = () => new Promise((resolve, reject) => {
    const open = indexedDB.open('lifelist', 1);
    open.onupgradeneeded = () => open.result.createObjectStore('lists');
    open.onsuccess = () => resolve(open.result);
    open.onerror = () => reject(open.error);
  });
  const savedDo = (mode, act) => savedDb().then(db => new Promise((resolve, reject) => {
    const tx = db.transaction('lists', mode), req = act(tx.objectStore('lists'));
    tx.oncomplete = () => resolve(req && req.result);
    tx.onerror = () => reject(tx.error);
  }));
  const getSaved = () => savedDo('readonly', s => s.get('mine')).catch(() => null);
  const putSaved = rec => savedDo('readwrite', s => s.put(rec, 'mine')).catch(() => status('This browser wouldn\'t keep the list (its storage may be blocked).'));
  const dropSaved = () => savedDo('readwrite', s => s.delete('mine')).catch(() => null);

  let lastOwnFile = null;                                    // your own file as last read ({ text, name }), not the sample
  async function showSavedChoice() {
    const rec = window.indexedDB ? await getSaved() : null;
    $('#keep-box').hidden = !window.indexedDB;
    $('#keep-list').checked = !!rec;
    $('#saved-list').hidden = !rec;
    if (rec) $('#saved-about').textContent = rec.name + ', kept ' + date(new Date(rec.saved));
  }
  /** A file of yours was read: keep it too, if the box is ticked, and send it to your other devices, if that one is. */
  function ownFileRead(text, name) {
    lastOwnFile = { text, name };
    if ($('#keep-list').checked) putSaved({ text, name, saved: Date.now() }).then(showSavedChoice);
    sendList();
  }

  // ---------- Your list on all your devices ----------
  // Your eBird file, sealed on this device with a key made from your edit key (sealList_), kept by Lyrebird with your
  // code, and opened by your other devices with the same key. Lyrebird can't read it. The newer file always wins: a
  // device that loads a newer file sends it; a device that sees a newer one is kept loads it.
  const SYNC_LIST_KEY = 'lifelist.syncList', SYNC_MARK_KEY = 'lifelist.syncedMark';
  const keepGet = k => { try { return localStorage.getItem(k); } catch (e) { return null; } };
  const keepSet = (k, v) => { try { if (v === null) localStorage.removeItem(k); else localStorage.setItem(k, v); } catch (e) { /* not kept */ } };
  /** true (ticked), false (unticked here), or null (not chosen: on once another of your devices has a list kept). */
  const syncChoice = () => { const v = keepGet(SYNC_LIST_KEY); return v === 'on' ? true : v === 'off' ? false : null; };
  const setSyncChoice = on => keepSet(SYNC_LIST_KEY, on ? 'on' : 'off');
  const syncedMark = () => keepGet(SYNC_MARK_KEY) || '';
  const ownList = () => current && lastOwnFile && current.text === lastOwnFile.text;
  function showSyncChoice() {
    const mine = readStore(SHARE_KEY, null), on = syncChoice() === true;
    $('#sync-list').checked = on;
    $('#sync-note').innerHTML = mine ? (on ? 'Linked with your code, ' + esc(mine.code) + '.' : '')
      : on ? 'Next, once your list is open: make your code in Friends (Play &amp; share). It\'s what links your devices.'
      : 'Already using Life List on another device? Open its device link here, or <button type="button" class="text-button" data-device-paste>paste your device key</button>.';
  }
  let sendingList = false;
  /** Sends the list open here to your other devices: if it's your own file, newer than the one kept, and you've chosen to. */
  async function sendList() {
    const mine = readStore(SHARE_KEY, null);
    if (syncChoice() !== true || !ownList() || sendingList) return;
    if (!mine) { status('To have your list on your other devices, make your code in Friends (Play & share). It\'s what links them.'); return; }
    const mark = listMark_(current.rows);
    if (mark <= syncedMark()) return;
    sendingList = true;
    try {
      const data = await sealList_(lastOwnFile.text, lastOwnFile.name, mine.editKey);
      const reply = await askLyrebird({ action: 'share', op: 'file', code: mine.code, editKey: mine.editKey, data, mark });
      if (!reply || !reply.ok) throw new Error((reply && reply.message) || 'no answer');
      if (reply.kept) { keepSet(SYNC_MARK_KEY, reply.mark); status('Your list is on your other devices now.'); }
      else { sendingList = false; pullList(reply.mark); }                     // one of them has a newer list: that one comes here
    } catch (e) { status('Your list couldn\'t be sent to your other devices just now (' + e.message + '). It\'ll try again next time.'); }
    sendingList = false;
  }
  let pullingList = false;
  /** Another of your devices has a list kept (its mark): if it's newer than the one here, it's opened and loaded. */
  async function pullList(theirMark) {
    const mine = readStore(SHARE_KEY, null);
    if (!mine || !theirMark || syncChoice() === false || pullingList) return;
    if (theirMark <= (ownList() ? listMark_(current.rows) : current ? syncedMark() : '')) return;
    pullingList = true;
    try {
      const reply = await askLyrebird({ action: 'share', op: 'file', code: mine.code, editKey: mine.editKey });
      if (!reply || !reply.ok) throw new Error((reply && reply.message) || 'no answer');
      const got = await openList_(reply.data, mine.editKey);
      await appReady;                                                          // the checklist, to read it with
      if (syncChoice() === null) setSyncChoice(true);                         // your other device chose it: this one follows
      keepSet(SYNC_MARK_KEY, reply.mark);
      lastOwnFile = { text: got.text, name: got.name };
      if ($('#keep-list').checked) putSaved({ text: got.text, name: got.name, saved: Date.now() }).then(showSavedChoice);
      show(got.text, 'Your life list, from ' + got.name + ' (from your other device)', !!current);
      status('Your latest list arrived from your other device' + (got.saved ? ' (loaded there ' + date(new Date(got.saved)) + ')' : '') + '.');
      showSyncChoice();
    } catch (e) { if (!current) status('Your list couldn\'t be fetched from your other devices just now (' + e.message + ').'); }
    pullingList = false;
  }
  /** At the start, and when this device takes on your code: is a list kept for your devices? */
  async function checkKeptList() {
    const mine = readStore(SHARE_KEY, null);
    if (!mine || syncChoice() === false) return;
    try {
      const reply = await askLyrebird({ action: 'share', op: 'mine', code: mine.code, editKey: mine.editKey });
      if (reply && reply.ok && reply.mine) takeFixes(reply.mine.fixes);          // your name fixes first, so your list arrives with them
      if (reply && reply.ok && reply.fileMark) pullList(reply.fileMark);
    } catch (e) { /* no signal: the list kept on this device, if any, is still there */ }
  }
  $('#sync-list').addEventListener('change', e => {
    setSyncChoice(e.target.checked);
    showSyncChoice();
    if (e.target.checked) { sendList(); checkKeptList(); }
  });
  $('#keep-list').addEventListener('change', async e => {
    if (e.target.checked) {
      if (lastOwnFile) { await putSaved(Object.assign({ saved: Date.now() }, lastOwnFile)); showSavedChoice(); }
      else status('Tick kept: your list will be kept when you next open your eBird file.');
    } else { await dropSaved(); showSavedChoice(); status('Your kept list has been removed from this device.'); }
  });
  $('#saved-open').addEventListener('click', async () => {
    const rec = await getSaved();
    if (rec) { lastOwnFile = { text: rec.text, name: rec.name }; show(rec.text, 'Your life list, from ' + rec.name + ' (kept on this device)'); }
  });
  showSavedChoice();
  showSyncChoice();
  // Your list kept on this device opens by itself, as an app would (Load another file is still there); then, if your
  // other devices keep a newer one, that one follows
  (async () => {
    const rec = window.indexedDB ? await getSaved() : null;
    if (rec) await appReady;
    if (rec && !current) { lastOwnFile = { text: rec.text, name: rec.name }; show(rec.text, 'Your life list, from ' + rec.name + ' (kept on this device)'); }
    checkKeptList();
  })();
  // Back in the app with no list open yet (one may have arrived from your other device since); with a list open,
  // the check comes with your friends and settings (syncMine)
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible' && !current) checkKeptList(); });

  // ---------- Install the app ----------
  // Browsers don't always offer to install a site themselves (Chrome waits until it's been used a
  // while; an iPhone never does), so the page offers it: the browser's own prompt where it has one,
  // or the steps on an iPhone or iPad, where websites can't install themselves. Hidden once installed.
  const installed = () => matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
  const isApple = /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);   // iPads say "Mac"
  let installPrompt = null;
  function showInstall() {
    $('#install').hidden = installed() || !(installPrompt || isApple);
  }
  window.addEventListener('beforeinstallprompt', e => {      // Android and computers: keep the browser's prompt for our button
    e.preventDefault();
    installPrompt = e;
    showInstall();
  });
  window.addEventListener('appinstalled', () => { installPrompt = null; $('#install').hidden = true; });
  $('#install-button').addEventListener('click', async () => {
    if (installPrompt) {
      installPrompt.prompt();
      const choice = await installPrompt.userChoice.catch(() => null);
      if (choice && choice.outcome === 'accepted') $('#install').hidden = true;
      installPrompt = null;                                    // each prompt can only be used once
      showInstall();
    } else {                                                   // iPhone or iPad: the steps, shown or hidden again
      const steps = $('#install-ios');
      steps.hidden = !steps.hidden;
      $('#install-button').setAttribute('aria-expanded', String(!steps.hidden));
    }
    redrawTrail();
  });
  showInstall();

