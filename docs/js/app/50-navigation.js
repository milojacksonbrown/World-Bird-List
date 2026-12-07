  // ===== Part: Getting around: section pictures, the first-screen tiles, the buttons, one section at a time. (docs/js/app/50-navigation.js) =====
  // ---------- Each section's title gets its button's picture (one drawing, so the two always match) ----------
  document.querySelectorAll('#section-nav a').forEach(a => {
    const sec = $(a.getAttribute('href')), h2 = sec && $('#' + sec.getAttribute('aria-labelledby'));
    const badge = a.querySelector('.nav-badge');
    if (!h2 || !badge || h2.querySelector('.plate-badge')) return;
    const copy = badge.cloneNode(true);
    copy.classList.add('plate-badge');
    copy.setAttribute('aria-hidden', 'true');
    copy.style.cssText = a.getAttribute('style') || '';       // its tint and accent colour
    h2.prepend(copy);
  });

  // ---------- Before a file is chosen: a tile per section, with its picture; each opens the sample there ----------
  document.querySelectorAll('[data-preview]').forEach(b => {
    const a = $('#section-nav a[href="#' + b.dataset.preview + '"]'), badge = a && a.querySelector('.nav-badge');
    if (!badge) return;
    const copy = badge.cloneNode(true);
    copy.setAttribute('aria-hidden', 'true');
    b.style.cssText = a.getAttribute('style') || '';
    b.prepend(copy);
  });
  $('#preview').addEventListener('click', e => {
    const b = e.target.closest('[data-preview]');
    if (!b) return;
    if (!$('#dashboard').hidden) { goToSection($('#' + b.dataset.preview)); return; }
    // Load the sample; once it's drawn, the page goes to the section named in the address (as for a shared link)
    history.replaceState(null, '', '#' + b.dataset.preview);
    $('#sample').click();
  });

  // ---------- Section buttons: highlight the section being read ----------
  // A section counts as "being read" once its top passes a line a third of the way down the window.
  // Phones: the buttons aren't kept at the top (nine tiles would fill the screen), so once they've
  // scrolled away a slim strip of their pictures slides in instead, scrolling sideways if need be.
  // A copy for fingers only: screen readers and the keyboard use the full buttons.
  const miniNav = document.createElement('div');
  miniNav.className = 'mini-nav';
  miniNav.setAttribute('aria-hidden', 'true');
  miniNav.innerHTML = [...document.querySelectorAll('#section-nav a')].map(a =>
    '<a href="' + a.getAttribute('href') + '" tabindex="-1" title="' + esc(a.textContent.trim()) + '" style="' + esc(a.getAttribute('style') || '') + '">' +
    a.querySelector('.nav-badge').outerHTML + '</a>').join('');
  document.body.append(miniNav);
  const miniLinks = [...miniNav.querySelectorAll('a')];

  // ---------- Phones: a tab bar at the bottom, one tab a group ----------
  // Your birds, Go birding, Play & share (and a small one for your data), from the menu's own groups, so the two can't
  // disagree. A group with one section goes straight there; one with more opens a short list of them above the bar.
  // (It takes the place of the strip of pictures at the top.)
  const navGroups = [];
  [...$('#section-nav').children].forEach(el => {
    if (el.classList.contains('nav-group')) navGroups.push({ name: el.textContent.trim(), data: el.classList.contains('nav-data'), links: [] });
    else if (el.matches('a') && navGroups.length) navGroups[navGroups.length - 1].links.push(el);
  });
  const groupOf = id => navGroups.find(g => g.links.some(a => a.getAttribute('href') === '#' + id));
  const tabBar = document.createElement('nav');
  tabBar.className = 'tab-bar';
  tabBar.setAttribute('aria-label', 'Sections, by group');
  tabBar.hidden = true;
  tabBar.innerHTML = '<div class="tab-sheet" hidden></div><div class="tab-row">' + navGroups.map((g, k) => {
    const first = g.links[0];
    return '<button type="button" class="tab' + (g.data ? ' tab-data' : '') + '" data-tab-group="' + k + '"' + (g.links.length > 1 ? ' aria-expanded="false"' : '') + ' style="' + esc(first.getAttribute('style') || '') + '">' +
      (g.data ? '<span class="tab-icon" aria-hidden="true">⚙</span>' : first.querySelector('.nav-badge').outerHTML) + '<span class="tab-label">' + esc(g.data ? 'Data' : g.name) + '</span></button>';
  }).join('') + '</div>';
  document.body.append(tabBar);
  const tabSheet = tabBar.querySelector('.tab-sheet');
  const closeSheet = () => { tabSheet.hidden = true; tabBar.querySelectorAll('[aria-expanded]').forEach(b => b.setAttribute('aria-expanded', 'false')); };
  tabBar.addEventListener('click', e => {
    const b = e.target.closest('[data-tab-group]');
    if (!b) return;
    const g = navGroups[+b.dataset.tabGroup];
    if (g.links.length === 1) { closeSheet(); showSection(g.links[0].getAttribute('href').slice(1), { push: true, scroll: true }); return; }
    const open = b.getAttribute('aria-expanded') === 'true';
    closeSheet();
    if (open) return;
    tabSheet.innerHTML = '<p class="tab-sheet-title">' + esc(g.name) + '</p>' + g.links.filter(a => !a.hidden).map(a =>
      '<a href="' + a.getAttribute('href') + '" style="' + esc(a.getAttribute('style') || '') + '"' + (a.classList.contains('here') ? ' aria-current="true" class="here"' : '') + '>' +
      a.querySelector('.nav-badge').outerHTML + '<span>' + esc(a.textContent.trim()) + '</span></a>').join('');
    tabSheet.hidden = false;
    b.setAttribute('aria-expanded', 'true');
    const firstLink = tabSheet.querySelector('a');
    if (firstLink && e.detail === 0) firstLink.focus();                  // (opened from the keyboard: into the list)
  });
  document.addEventListener('click', e => { if (!tabSheet.hidden && !e.target.closest('.tab-bar')) closeSheet(); });
  document.addEventListener('keydown', e => { if (e.key === 'Escape' && !tabSheet.hidden) { closeSheet(); tabBar.querySelector('.tab[aria-expanded]')?.focus(); } });

  const navLinks = [...document.querySelectorAll('#section-nav a')];
  navLinks.forEach(a => { a.title = a.textContent.trim(); });    // its name as a tooltip, for when only the pictures show

  // ---------- One section at a time ----------
  // The buttons open a section and the page shows just that one (the count with "at a glance" beside
  // it counts as one). The address says which (…#explore-plate), so a link opens it and Back goes to
  // the one before. Every way of going to a section comes through showSection.
  const SECTIONS = navLinks.map(a => a.getAttribute('href').slice(1));
  const holderOf = id => id === 'count-plate' ? $('.top-pair') : $('#' + id);   // what's shown for it
  let openSection = 'count-plate';
  const isSection = id => SECTIONS.includes(id) && $('#' + id) && !$('#' + id).hidden;
  const sectionName = id => ((navLinks.find(a => a.getAttribute('href') === '#' + id) || {}).textContent || '').trim();

  /** Opens a section. opts.push: a new entry in the history (a click); opts.scroll: bring it into view. */
  function showSection(id, opts) {
    opts = opts || {};
    if (!isSection(id)) id = 'count-plate';
    const changed = id !== openSection || !$('main').classList.contains('single');
    openSection = id;
    $('main').classList.add('single');
    document.querySelectorAll('main > .plate, main > .top-pair').forEach(el => el.classList.toggle('current', el === holderOf(id)));
    navLinks.forEach(a => { a.classList.toggle('here', a.getAttribute('href') === '#' + id); a.toggleAttribute('aria-current', a.classList.contains('here')); });
    miniLinks.forEach((a, n) => {
      a.hidden = navLinks[n].hidden;                     // the same sections as the full buttons
      a.classList.toggle('here', a.getAttribute('href') === '#' + id);
      if (a.classList.contains('here')) miniNav.scrollTo({ left: a.offsetLeft - miniNav.clientWidth / 2 + a.offsetWidth / 2, behavior: 'smooth' });
    });
    tabBar.hidden = false;
    closeSheet();
    const here = groupOf(id);
    tabBar.querySelectorAll('[data-tab-group]').forEach(b => { const on = navGroups[+b.dataset.tabGroup] === here; b.classList.toggle('here', on); b.toggleAttribute('aria-current', on); });
    if (id === 'count-plate' && typeof renderToday === 'function') renderToday();     // the daily games, as they stand now
        if (location.hash !== '#' + id) history[opts.push ? 'pushState' : 'replaceState'](null, '', '#' + id);
    renderPager(id);
    if (changed) sectionShown(id);
    if (opts.scroll) {
      // Wide screens: the top of the page area (the sidebar and the section side by side); otherwise the section
      const wide = getComputedStyle($('#section-nav')).flexDirection === 'column';
      const target = wide ? $('main') : holderOf(id);
      const top = target.getBoundingClientRect().top + scrollY - (wide ? 8 : parseFloat(getComputedStyle(target).scrollMarginTop) || 0);
      if (Math.abs(scrollY - top) > 4) window.scrollTo({ top, behavior: 'smooth' });
    }
  }

  /** A section that was hidden has just appeared: maps measure themselves again, and the route redraws. */
  function sectionShown(id) {
    const holder = holderOf(id);
    holder.classList.remove('section-in'); void holder.offsetWidth; holder.classList.add('section-in');   // a gentle fade in
    requestAnimationFrame(() => {
      if (id === 'world-plate' && typeof map !== 'undefined' && map) map.invalidateSize();
      if (id === 'day-plate' && dayMap) dayMap.invalidateSize();
      if (id === 'explore-plate' && xMap) {
        xMap.invalidateSize();
        if (!$('#explore-result').innerHTML.trim() && !exploreLast) exploreMapWorld();   // first look: the whole world, fitted to its real size
      }
      redrawTrail();
    });
  }

  /** Under the open section: the ones either side of it, to move through them without going back up. */
  function renderPager(id) {
    const open = SECTIONS.filter(isSection), at = open.indexOf(id);
    const link = (sid, dir) => sid ? '<a href="#' + sid + '" class="pager-' + dir + '">' + (dir === 'prev' ? '<span aria-hidden="true">←</span> ' : '') +
      '<span class="pager-label">' + (dir === 'prev' ? 'Previous' : 'Next') + '</span><span class="pager-name">' + esc(sectionName(sid)) + '</span>' +
      (dir === 'next' ? ' <span aria-hidden="true">→</span>' : '') + '</a>' : '<span></span>';
    $('#section-pager').innerHTML = link(open[at - 1], 'prev') + link(open[at + 1], 'next');
  }

  // The buttons, the strip, the pager and the address itself
  window.addEventListener('hashchange', () => {
    const id = location.hash.slice(1);
    if (!$('#dashboard').hidden && SECTIONS.includes(id)) showSection(id, { scroll: true });
  });
  document.addEventListener('click', e => {
    const a = e.target.closest('#section-nav a, .mini-nav a, #section-pager a, .tab-sheet a');
    if (!a || $('#dashboard').hidden) return;
    e.preventDefault();                                  // no jump to a hidden element: open it instead
    showSection(a.getAttribute('href').slice(1), { push: true, scroll: true });
  });

  if (window.IntersectionObserver) {
    // Stuck: its top has reached the 8 px it sticks at (the CSS shrinks it to pictures then)
    const nav = $('#section-nav');
    // Shrinking to pictures must not move anything: the bar keeps its full height in the page (the
    // difference becomes space beneath it, up where it started), so the sections, the route and the
    // stickers stay exactly where they are, and nothing redraws as it sticks or unsticks.
    const setStuck = on => {
      if (nav.classList.contains('stuck') === on) return;
      const full = on ? nav.offsetHeight : 0;
      nav.classList.toggle('stuck', on);
      if (!on || full <= nav.offsetHeight) { nav.style.marginBottom = ''; return; }
      // The space touches the next section's top margin, and touching margins merge (the larger wins),
      // so that margin is part of the sum
      let next = nav.nextElementSibling;
      while (next && !next.offsetParent) next = next.nextElementSibling;
      const theirs = next ? parseFloat(getComputedStyle(next).marginTop) || 0 : 0;
      nav.style.marginBottom = (full - nav.offsetHeight + theirs) + 'px';
    };
    new IntersectionObserver(([e]) => setStuck(e.intersectionRatio < 1 && e.boundingClientRect.top < 10),
      { threshold: [1], rootMargin: '-9px 0px 0px 0px' }).observe(nav);
    // A new window size changes its full height: measure the space beneath it again
    addEventListener('resize', () => { if (nav.classList.contains('stuck')) { nav.classList.remove('stuck'); nav.style.marginBottom = ''; setStuck(true); } });
    // The strip shows once the full buttons are above the top of the window
    new IntersectionObserver(([e]) => miniNav.classList.toggle('show', !e.isIntersecting && e.boundingClientRect.top < 0)).observe(nav);
  }


  // ---------- Tabs inside a section (Explore, Through the years, Families): one panel at a time, remembered ----------
  // <div class="sub-tabs" role="tablist" data-remember="lifelist.tab.x"><button role="tab" data-tab="a" aria-controls="panel-a">…
  // A panel's tab says when it's chosen (a "subtab" event on the tab list), so it can be drawn only when it's looked at.
  function chooseSubTab(list, name, focus) {
    const tabs = [...list.querySelectorAll('[role="tab"]')];
    const tab = tabs.find(t => t.dataset.tab === name) || tabs[0];
    tabs.forEach(t => {
      const on = t === tab;
      t.setAttribute('aria-selected', String(on));
      t.tabIndex = on ? 0 : -1;
      const panel = document.getElementById(t.getAttribute('aria-controls'));
      if (panel) panel.hidden = !on;
    });
    if (focus) tab.focus();
    if (list.dataset.remember) { try { localStorage.setItem(list.dataset.remember, tab.dataset.tab); } catch (e) { /* not remembered */ } }
    list.dispatchEvent(new CustomEvent('subtab', { detail: tab.dataset.tab }));
    redrawTrail();
  }
  /** The tab a list was left on (or its first), chosen again: called as a section is drawn. */
  function restoreSubTab(list) {
    let name = '';
    try { name = list.dataset.remember ? localStorage.getItem(list.dataset.remember) || '' : ''; } catch (e) { name = ''; }
    chooseSubTab(list, name);
  }
  document.addEventListener('click', e => {
    const t = e.target.closest('.sub-tabs [role="tab"]');
    if (t) chooseSubTab(t.closest('.sub-tabs'), t.dataset.tab);
  });
  document.addEventListener('keydown', e => {
    const t = e.target.closest && e.target.closest('.sub-tabs [role="tab"]');
    if (!t || !['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(e.key)) return;
    e.preventDefault();
    const tabs = [...t.closest('.sub-tabs').querySelectorAll('[role="tab"]')], k = tabs.indexOf(t);
    const next = e.key === 'Home' ? 0 : e.key === 'End' ? tabs.length - 1 : (k + (e.key === 'ArrowRight' ? 1 : tabs.length - 1)) % tabs.length;
    chooseSubTab(t.closest('.sub-tabs'), tabs[next].dataset.tab, true);
  });
