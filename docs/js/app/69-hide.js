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

