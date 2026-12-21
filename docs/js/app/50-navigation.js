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

  // ---------- The groups: Your birds, Go birding, Play & share (and your data), from the menu's own headings ----------
  // Home's doors move between groups; the buttons at the top of a section show just its group's sections, after a
  // way back Home. Each group remembers the section you were last on, so going back to it carries on where you were.
  const navGroups = [];
  [...$('#section-nav').children].forEach(el => {
    if (el.classList.contains('nav-group')) navGroups.push({ name: el.textContent.trim(), head: el, data: el.classList.contains('nav-data'), links: [] });
    else if (el.matches('a') && navGroups.length) navGroups[navGroups.length - 1].links.push(el);
  });
  const groupOf = id => navGroups.find(g => g.links.some(a => a.getAttribute('href') === '#' + id));
  const GROUP_LAST_KEY = 'lifelist.groupLast';
  const lastIn = (() => { try { return JSON.parse(localStorage.getItem(GROUP_LAST_KEY)) || {}; } catch (e) { return {}; } })();
  /** A group's section to open: the one you were last on there, else its first. */
  function groupStart(g) {
    const last = lastIn[g.name], ok = id => g.links.some(a => a.getAttribute('href') === '#' + id && !a.hidden);
    return last && ok(last) ? last : (g.links.find(a => !a.hidden) || g.links[0]).getAttribute('href').slice(1);
  }

  // ---------- Phones: a tab bar at the bottom: Home, then a tab a group ----------
  // Each goes to its group (where you were last); the buttons at the top of the section move within it.
  const homeLink = $('#section-nav a[href="#home-plate"]');
  const tabGroups = navGroups.filter(g => !g.data);
  const tabBar = document.createElement('nav');
  tabBar.className = 'tab-bar';
  tabBar.setAttribute('aria-label', 'Home and the groups');
  tabBar.hidden = true;
  tabBar.innerHTML = '<div class="tab-row">' +
    '<button type="button" class="tab tab-home" data-tab-home style="' + esc(homeLink.getAttribute('style') || '') + '">' + homeLink.querySelector('.nav-badge').outerHTML + '<span class="tab-label">Home</span></button>' +
    tabGroups.map(g => {
      // Its picture: the group's first section's, except Play & share, which has Test yourself's bulb, and Your birds,
      // which has a bird of its own (The count's chart is its first section's), as on Home's doors
      const first = (g.links.find(a => a.getAttribute('href') === '#quiz-plate')) || g.links[0];
      const pic = first.getAttribute('href') === '#count-plate' ? BIRDS_BADGE : first.querySelector('.nav-badge').outerHTML;
      return '<button type="button" class="tab" data-tab-group="' + navGroups.indexOf(g) + '" style="' + esc(first.getAttribute('style') || '') + '">' +
        pic + '<span class="tab-label">' + esc(g.name) + '</span></button>';
    }).join('') + '</div>';
  document.body.append(tabBar);
  // ---------- Wider screens: the same row of Home and the groups, at the top of the section buttons ----------
  // (Before, a section's buttons offered only Home and its own group's sections, so going from Your birds to Go
  // birding meant going back to Home first; a phone's tab bar always had them all.) Its group's sections sit below.
  const groupRow = document.createElement('div');
  groupRow.className = 'nav-groups';
  groupRow.setAttribute('role', 'group');
  groupRow.setAttribute('aria-label', 'Home and the groups');
  groupRow.innerHTML = tabBar.querySelector('.tab-row').innerHTML.replace(/class="tab( tab-home)?"/g, (m, home) => 'class="nav-group-tab' + (home ? ' tab-home' : '') + '"')
    .replace(/class="tab-label"/g, 'class="nav-label"');
  $('#section-nav').prepend(groupRow);
  [tabBar, groupRow].forEach(bar => bar.addEventListener('click', e => {
    if (e.target.closest('[data-tab-home]')) { showSection('home-plate', { push: true, scroll: true }); return; }
    const b = e.target.closest('[data-tab-group]');
    if (b) showSection(groupStart(navGroups[+b.dataset.tabGroup]), { push: true, scroll: true });
  }));

  const navLinks = [...document.querySelectorAll('#section-nav a')];
  navLinks.forEach(a => { a.title = a.textContent.trim(); });    // its name as a tooltip, for when only the pictures show

  // ---------- One section at a time ----------
  // The buttons open a section and the page shows just that one (the count with "at a glance" beside
  // it counts as one). The address says which (…#explore-plate), so a link opens it and Back goes to
  // the one before. Every way of going to a section comes through showSection.
  const SECTIONS = navLinks.map(a => a.getAttribute('href').slice(1));
  const holderOf = id => id === 'count-plate' ? $('.top-pair') : $('#' + id);   // what's shown for it
  let openSection = 'home-plate';
  const isSection = id => SECTIONS.includes(id) && $('#' + id) && !$('#' + id).hidden;
  const sectionName = id => ((navLinks.find(a => a.getAttribute('href') === '#' + id) || {}).textContent || '').trim();

  let navQuietUntil = 0;                                // till then, scrolling doesn't slide the bar away (a jump in progress)
  /** Opens a section. opts.push: a new entry in the history (a click); opts.scroll: bring it into view. */
  let restick = () => {};                      // measures the space under the stuck buttons again (set below, where they stick)
  function showSection(id, opts) {
    opts = opts || {};
    if (!isSection(id)) id = 'home-plate';
    const changed = id !== openSection || !$('main').classList.contains('single');
    openSection = id;
    $('main').classList.add('single');
    // Map sections go up to 1280 px wide on a big screen, reading sections stay at 980 (REDESIGN.md, Page width)
    $('main').classList.toggle('wide', ['explore-plate', 'plan-plate', 'day-plate'].includes(id));
    document.querySelectorAll('main > .plate, main > .top-pair').forEach(el => el.classList.toggle('current', el === holderOf(id)));
    navLinks.forEach(a => { a.classList.toggle('here', a.getAttribute('href') === '#' + id); a.toggleAttribute('aria-current', a.classList.contains('here')); });
    miniLinks.forEach((a, n) => {
      a.hidden = navLinks[n].hidden;                     // the same sections as the full buttons
      a.classList.toggle('here', a.getAttribute('href') === '#' + id);
      if (a.classList.contains('here')) miniNav.scrollTo({ left: a.offsetLeft - miniNav.clientWidth / 2 + a.offsetWidth / 2, behavior: 'smooth' });
    });
    tabBar.hidden = false;
    const here = groupOf(id);
    // The buttons: Home, then this group's sections only (none on Home itself: its doors are the way on)
    $('#section-nav').classList.toggle('at-home', id === 'home-plate');
    navLinks.forEach(a => a.classList.toggle('off-group', a !== homeLink && !(here && here.links.includes(a))));
    navGroups.forEach(g => g.head.classList.toggle('off-group', g !== here));
    $('#section-nav').classList.toggle('few', !!here && here.links.filter(a => !a.hidden).length < 4);    // a phone: side by side, not a grid
    const hereLink = navLinks.find(a => a.classList.contains('here')), nav = $('#section-nav');     // in view, if the row scrolls sideways
    if (hereLink && nav.scrollWidth > nav.clientWidth) { const r = hereLink.getBoundingClientRect(); nav.scrollTo({ left: nav.scrollLeft + r.left - nav.getBoundingClientRect().left - nav.clientWidth / 2 + r.width / 2 }); }
    if (here) { lastIn[here.name] = id; try { localStorage.setItem(GROUP_LAST_KEY, JSON.stringify(lastIn)); } catch (e) { /* not remembered */ } }
    [tabBar, groupRow].forEach(bar => {
      bar.querySelectorAll('[data-tab-group]').forEach(b => { const on = navGroups[+b.dataset.tabGroup] === here; b.classList.toggle('here', on); b.toggleAttribute('aria-current', on); });
      const home = bar.querySelector('[data-tab-home]');
      home.classList.toggle('here', id === 'home-plate'); home.toggleAttribute('aria-current', id === 'home-plate');
    });
    if (id === 'home-plate' || id === 'friends-plate') freshenFriends();           // friends' lists, if fetched a while ago
    if (id === 'home-plate' || id === 'quiz-plate') syncSoon();                    // games finished on your other devices
    if (id === 'home-plate' && typeof renderHome === 'function') renderHome();     // today's games and your places, as they stand now
    if (id === 'world-plate') drawWorldMap();
    if (id === 'years-plate') drawYears();
    if (id === 'day-plate') drawPendingDayMap();
    if (id === 'quiz-plate') loadSounds();               // the recordings, ready for a quiz by ear (fetched only once someone's here)
    if (location.hash !== '#' + id) history[opts.push ? 'pushState' : 'replaceState'](null, '', '#' + id);
    renderPager(id);
    if (changed) sectionShown(id);
    if (changed) setTimeout(() => { flyClockTick(); gameClocksTick(); }, 0);      // a game's clock stops or starts at once, not at its next tick
    restick();                                 // the space kept under the buttons, for this group's buttons and this section
    if (opts.scroll) {
      navQuietUntil = Date.now() + 1200;                // the bar stays in view while this jump scrolls
      // The section's top, just clear of the buttons. On a wider screen they stick at the top of the window, shrunk, so
      // the space they'll take is measured shrunk (a fixed scroll margin left the section's heading part under them);
      // on a phone the section's own scroll margin already allows for the strip
      const nav = $('#section-nav'), target = holderOf(id);
      const wide = matchMedia('(min-width: 760px)').matches;
      let clear = parseFloat(getComputedStyle(target).scrollMarginTop) || 0;
      if (wide) {
        const was = nav.classList.contains('stuck');
        if (!was) nav.classList.add('stuck');                    // measured as it will be, then put back (no paint between)
        clear = Math.max(clear, (parseFloat(getComputedStyle(nav).top) || 0) + nav.offsetHeight + 16);
        if (!was) nav.classList.remove('stuck');
      }
      const top = target.getBoundingClientRect().top + scrollY - clear;
      if (Math.abs(scrollY - top) > 4) window.scrollTo({ top, behavior: 'smooth' });
    }
  }

  /** The world map, drawn the first time Where in the world is looked at (and again for a new list): saves the page
   *  reading a 2.5 MB file and drawing every country while it first loads, when most visits start on Home. */
  function drawWorldMap() {
    if (!mapFor || mapDrawnFor === mapFor) return;
    mapDrawnFor = mapFor;
    renderMap(mapFor).then(() => { if (map) map.invalidateSize(); redrawTrail(); });
  }

  /** Through the years, drawn the first time it's opened (and again for a new list): its four charts, the calendar and
   *  the year in birds took about half a second on a phone at every start, for a section most visits never open. */
  function drawYears() {
    if (!yearsFor || yearsDrawnFor === yearsFor) return;
    yearsDrawnFor = yearsFor;
    renderCharts(yearsFor);
    renderYearInBirds(yearsFor);               // a year's highlights, the latest year first
    renderCalendar(yearsFor);                  // and its days out as a calendar
  }

  /** A section that was hidden has just appeared: maps measure themselves again, and the route redraws. */
  function sectionShown(id) {
    const holder = holderOf(id);
    holder.classList.remove('section-in'); void holder.offsetWidth; holder.classList.add('section-in');   // a gentle fade in
    // It rises 6 px as it fades in, and the route below is drawn on the first frame, from where it is then: draw it
    // again once it has settled, or the route round the title keeps a kink 6 px out of place until something redraws it
    const settled = e => { if (e.target !== holder) return; holder.removeEventListener('animationend', settled); redrawTrail(); };
    holder.addEventListener('animationend', settled);
    requestAnimationFrame(() => {
      if (id === 'world-plate' && typeof map !== 'undefined' && map) map.invalidateSize();
      if (id === 'day-plate' && dayMap) dayMap.invalidateSize();
      if (id === 'plan-plate' && planMap) planMap.invalidateSize();
      if (id === 'explore-plate') {
        if (xMap) xMap.invalidateSize();
        // First look (the map is made now, not as the page loads): the whole world, fitted to its real size
        if (!xMap || (!$('#explore-result').innerHTML.trim() && !exploreLast)) exploreMapWorld();
      }
      redrawTrail();
    });
  }

  /** Under the open section: the ones either side of it in its group, to move through them without going back up. */
  function renderPager(id) {
    const g = groupOf(id), open = SECTIONS.filter(sid => isSection(sid) && g && groupOf(sid) === g), at = open.indexOf(id);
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
    const a = e.target.closest('#section-nav a, .mini-nav a, #section-pager a, .title-link');
    if (a && a.classList.contains('title-link') && $('#dashboard').hidden) { e.preventDefault(); return; }   // no Home yet: the title stays put
    if (!a || $('#dashboard').hidden) return;
    e.preventDefault();                                  // no jump to a hidden element: open it instead
    showSection(a.getAttribute('href').slice(1), { push: true, scroll: true });
  });

  // ---------- The bar at the top as you scroll ----------
  // At the top of a section the full buttons are part of the page, and scroll away with it. Once they're out of sight the
  // bar sticks ("stuck": a slim row of pictures), out of the way ("away") while the page moves, and it slides in when you
  // stop. So it never changes size where you can see it, and a small wobble of the thumb doesn't send it in and out.
  // It stays put while a jump you asked for is scrolling (a section opened from the bar) and while the keyboard is in it.
  // (REDESIGN.md, Navigation)
  {
    const REST = 220, WOBBLE = 8;                         // ms without scrolling that count as stopped; px that don't count as scrolling
    const nav = $('#section-nav');
    let lastY = scrollY, moved = 0, touching = false, restTimer = 0, gap = 0;
    const isStuck = () => nav.classList.contains('stuck');
    const nextShown = () => { let n = nav.nextElementSibling; while (n && !n.offsetParent) n = n.nextElementSibling; return n; };
    // How much of the top of the window the bar covers, for things that stick under it (Find birds' search): 0 while it's away
    const barSpace = () => document.documentElement.style.setProperty('--bar-space',
      isStuck() && !nav.classList.contains('away') ? nav.offsetHeight + 8 + 'px' : '0px');
    const setAway = on => { if (nav.classList.contains('away') !== on) { nav.classList.toggle('away', on); barSpace(); } };
    /** A change made at once, with no slide (it's out of sight, or swapped for the full buttons). */
    const atOnce = change => { nav.style.transition = 'none'; change(); void nav.offsetWidth; nav.style.transition = ''; };
    // Shrinking to pictures must not move anything: the bar keeps its full height in the page (the
    // difference becomes space beneath it, up where it started), so the sections, the route and the
    // stickers stay exactly where they are, and nothing redraws as it sticks or unsticks.
    const setStuck = on => atOnce(() => {
      const next = nextShown(), at = () => (next ? next.getBoundingClientRect().top + scrollY : 0);
      if (!on) { nav.classList.remove('stuck', 'away'); nav.style.marginBottom = ''; barSpace(); return; }
      const full = nav.offsetHeight, before = at();
      gap = next ? next.getBoundingClientRect().top - nav.getBoundingClientRect().bottom : 0;
      nav.classList.add('stuck', 'away');
      barSpace();
      if (full <= nav.offsetHeight) return;
      // Touching margins merge (the larger wins, even a margin of something inside the next section), so the space
      // isn't added up but measured: more than enough first, then less by however far that moved the section
      const trial = full - nav.offsetHeight + 200;
      nav.style.marginBottom = trial + 'px';
      nav.style.marginBottom = (trial - (at() - before)) + 'px';
    });
    /** Where the foot of the full buttons is in the window, or would be if they weren't stuck. */
    const fullFoot = () => { const next = nextShown(); return isStuck() && next ? next.getBoundingClientRect().top - gap : nav.getBoundingClientRect().bottom; };
    const stopped = () => {
      if (touching) return;                               // a finger resting on the page is still scrolling it: wait for it to lift
      const jumped = navQuietUntil > 0; navQuietUntil = 0; moved = 0;
      if (!nav.offsetParent) return;
      // A jump can end with only the feet of the full buttons in view: the slim row takes over
      if (!isStuck() && jumped && nav.getBoundingClientRect().top < 0) setStuck(true);
      if (isStuck()) setAway(false);
    };
    const waitForRest = () => { clearTimeout(restTimer); restTimer = setTimeout(stopped, REST); };
    addEventListener('scroll', () => {
      const y = scrollY, dy = y - lastY; lastY = y;
      waitForRest();
      if (!nav.offsetParent) return;                      // Home: no bar
      const foot = fullFoot();
      if (!isStuck()) { if (foot <= 0) setStuck(true); return; }
      if (dy < 0 && foot > 0) { setStuck(false); return; }         // back up to where the full buttons are
      if (Date.now() < navQuietUntil || nav.querySelector(':focus-visible')) return;
      moved += Math.abs(dy);
      if (moved >= WOBBLE) setAway(true);
    }, { passive: true });
    addEventListener('touchstart', () => { touching = true; }, { passive: true });
    const lifted = e => { if (!e.touches.length) { touching = false; waitForRest(); } };
    addEventListener('touchend', lifted, { passive: true });
    addEventListener('touchcancel', lifted, { passive: true });
    nav.addEventListener('focusin', () => { if (nav.querySelector(':focus-visible')) setAway(false); });
    // Another section, or a new window size, changes its full height: measure the space beneath it again
    restick = () => {
      if (!isStuck()) return;
      const away = nav.classList.contains('away');
      setStuck(false);
      if (nav.offsetParent && nav.getBoundingClientRect().top < 0) { setStuck(true); if (!away) atOnce(() => setAway(false)); }
    };
    addEventListener('resize', restick);
  }


  // ---------- Tabs inside a section (Through the years, Families, Compare): one panel at a time, remembered ----------
  // <div class="switch sub-tabs" role="tablist" data-remember="lifelist.tab.x"><button role="tab" data-tab="a" aria-controls="panel-a">…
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

  // Links to other sites (Wikipedia, eBird, GBIF…) open in a new tab, so your list stays open behind them.
  // Done once here, as a link is clicked, so a link added anywhere in the app later does the same.
  // (true: runs before the link's own handlers; noopener: the other site can't control this page)
  document.addEventListener('click', e => {
    const a = e.target.closest && e.target.closest('a[href]');
    if (a && /^https?:$/.test(a.protocol) && a.origin !== location.origin) { a.target = '_blank'; a.rel = 'noopener'; }
  }, true);
