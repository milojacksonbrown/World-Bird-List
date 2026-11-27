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
  /** A file of yours was read: keep it too, if the box is ticked. */
  function ownFileRead(text, name) {
    lastOwnFile = { text, name };
    if ($('#keep-list').checked) putSaved({ text, name, saved: Date.now() }).then(showSavedChoice);
  }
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

