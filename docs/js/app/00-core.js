// The page: loads the checklist, reads the eBird file, shows the results.
// All the calculations are in dashboard-data.js (tested); this file only displays them.
// Wrapped in a function so its names can't clash with the shared LifeList.js code.

(() => {
  // Lucide's map pin and map (ISC licence), for buttons: a drawing in the button's own colour, never an emoji (REDESIGN.md, Icons)
  const PIN_ICON = '<svg class="ui-icon" viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M20 10c0 5-5.5 10.2-7.4 11.8a1 1 0 0 1-1.2 0C9.5 20.2 4 15 4 10a8 8 0 0 1 16 0"/><circle cx="12" cy="10" r="3"/></svg>';
  // Your birds' own picture, a perched bird with a gold wing (drawn for Life List, in icon style B; the beak is part of the outline, so it sits flush on the face): the group's tab and
  // Home's door. Before, they borrowed The count's chart, so the group and its first section looked the same
  const BIRDS_BADGE = '<span class="nav-badge" style="--disc:var(--birds-disc);--deep:var(--birds-deep);--wash:var(--birds-wash)"><svg class="nav-icon" viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path class="f" d="M4.2 14.8c0-3.5 2.9-6 6.6-6h1.3c.5-2.5 2.4-4.1 4.7-4.1 1.9 0 3.4 1.1 3.9 2.7L23 8.1l-2.5.9c0 4.3-3.6 8.1-9.1 8.1H8.8l-5.6 2.6 2.1-3.4c-.7-.4-1.1-1-1.1-1.5z"/><path d="M4.2 14.8c0-3.5 2.9-6 6.6-6h1.3c.5-2.5 2.4-4.1 4.7-4.1 1.9 0 3.4 1.1 3.9 2.7L23 8.1l-2.5.9c0 4.3-3.6 8.1-9.1 8.1H8.8l-5.6 2.6 2.1-3.4c-.7-.4-1.1-1-1.1-1.5z"/><path class="gk" d="M7.6 11.6c2.4-.6 5.2.1 6.8 2.2-1.8 1.8-5.1 2.2-7.7.9 0-1.2.3-2.2.9-3.1z"/><circle cx="16.9" cy="7.3" r=".45" stroke-width="1.3"/><path d="M10.6 17.9v2.5M13.4 17.6v2.8"/><path class="k" d="M7.5 20.6h9.5"/></svg></span>';
  const MAP_ICON = '<svg class="ui-icon" viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M14.1 5.9 9.9 3.8a2 2 0 0 0-1.8 0L3.6 6A1 1 0 0 0 3 7v12.4a.6.6 0 0 0 .9.5l4.2-2.1a2 2 0 0 1 1.8 0l4.2 2.1a2 2 0 0 0 1.8 0l4.5-2.3a1 1 0 0 0 .6-.9V4.6a.6.6 0 0 0-.9-.5l-4.2 2.1a2 2 0 0 1-1.8 0z"/><path d="M15 6v15M9 3v15"/></svg>';
  const SEARCH_ICON = '<svg class="ui-icon" viewBox="0 0 24 24" aria-hidden="true" focusable="false"><circle cx="11" cy="11" r="8"/><path d="m21 21-4.3-4.3"/></svg>';
  // ===== Part: The basics every part uses (helpers, the checklist, loading a file), and drawing the dashboard. (docs/js/app/00-core.js) =====
  const $ = sel => document.querySelector(sel);
  const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c =>
    ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  // One number and one date formatter, made once: toLocaleString builds a new one on every call, and a calendar
  // or a long list calls it thousands of times (it showed up as a fifth of a second on a phone)
  const NUM = new Intl.NumberFormat('en-GB'), DATE = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });
  const num = n => NUM.format(Number(n));
  const pct = x => (x * 100).toFixed(1) + '%';
  const date = d => d && !isNaN(d) ? DATE.format(d) : 'date unknown';     // (a broken date would make it throw)
  const status = msg => { $('#status').textContent = msg || ''; };

  // Country outlines: Natural Earth (public domain), pinned to a fixed release
  // Country outlines for the zoomable maps: built from the same detailed Natural Earth data, simplified the same way,
  // as the states and counties (tools/build-world.js), so coasts and borders line up at any zoom
  const WORLD_URL = 'data/world.json';
  // The small whole-world range maps in fact files use Natural Earth's coarse outlines: lighter to draw, and plenty at that size
  const COARSE_WORLD_URL = 'https://cdn.jsdelivr.net/gh/nvkelso/natural-earth-vector@v5.1.2/geojson/ne_110m_admin_0_countries.geojson';
  const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  // Colours come from styles.css, so the charts and map match the page
  // (read once each and remembered: asking the browser for its styles makes it work out the whole page's layout first,
  // and the charts ask dozens of times; the colours never change while the page is open)
  const cssSeen = new Map();
  const css = name => { if (!cssSeen.has(name)) cssSeen.set(name, getComputedStyle(document.documentElement).getPropertyValue(name).trim()); return cssSeen.get(name); };

  let checklist = null, matching = null, countries = null, stickers = null;
  let charts = [], map = null, countryLayer = null, countryShapes = null;
  let mapFor = null, mapDrawnFor = null;              // the list the world map is for, and the one it was last drawn for (it's drawn when first looked at)
  let yearsFor = null, yearsDrawnFor = null;          // the same for Through the years: its charts, calendar and year in birds
  let stateLayer = null, zoomed = null;                 // zoomed: {cc, name} of the country whose regions are shown
  const regionFiles = new Map();                        // cc -> its docs/data/regions file (null if it didn't load)
  let regionTotals;                                     // species recorded per region, from eBird (tools/fetch-region-totals.js); null if absent
  let current = null;                  // { text, label, d }: the file shown, so fixes can recalculate it

  // Name fixes the visitor has accepted: eBird scientific name (lower case) -> AviList name or 'IGNORE'.
  // Kept in their own browser; wrapped in try because browser storage can be blocked.
  const FIXES_KEY = 'lifelist.fixes';
  function loadFixes() {
    try { return new Map(JSON.parse(localStorage.getItem(FIXES_KEY) || '[]')); } catch (e) { return new Map(); }
  }
  // fromElsewhere: fixes made on your other device, arriving (not sent back); otherwise a fix made here, which your
  // other devices are told about (75-friends.js), the newest set of fixes winning
  function saveFixes(fixes, fromElsewhere) {
    try { localStorage.setItem(FIXES_KEY, JSON.stringify([...fixes])); } catch (e) { status('Your browser blocked saving fixes, so they will last until you reload.'); }
    sessionFixes = fixes;
    if (!fromElsewhere) fixesMadeHere();
  }
  let sessionFixes = null;             // fallback if storage is blocked
  const getFixes = () => { const f = loadFixes(); return f.size || !sessionFixes ? f : sessionFixes; };

  // Ready once the checklist has loaded: a list can't be read before then. Anything that opens a list by itself
  // (your kept list, one from your other device) waits for this, so it never races the page's own start
  let appReadyNow;
  const appReady = new Promise(resolve => { appReadyNow = resolve; });
  async function init() {
    status('Loading the AviList checklist…');
    // Which species have a sticker (huashu-bird-sticker); without it, the silhouettes are used. Asked for alongside the
    // checklist, and a list that opens by itself waits for both, so your stickers are there from the first draw. If it
    // arrives after a list is already showing (one you loaded straight away), the places with stickers are drawn again.
    const stickersIn = fetch('data/stickers.json').then(r => r.ok ? r.json() : null).catch(() => null).then(st => {
      stickers = st;
      if (st && current) { renderLifers(); renderAsk(); if (typeof renderHome === 'function') renderHome(); }
    });
    // Country names (milestones, Ask your list, trips): the same, so "A new country: Kenya", not "KE". If they
    // don't load, countries show as codes; if they come late, the places that name countries are drawn again.
    const countriesIn = fetch('data/countries.json').then(r => r.ok ? r.json() : null).catch(() => null).then(c => {
      countries = c && loadCountries_(c);
      if (countries && current) {
        renderMilestones(current.d, current.label, true); renderGlance(current.d); renderOnThisDay(current.d); renderAsk();
        if (typeof renderHome === 'function') renderHome();
      }
    });
    try {
      const res = await fetch('data/avilist.json');
      if (!res.ok) throw new Error('HTTP ' + res.status);
      checklist = loadChecklist_(await res.json());
      $('#citation').innerHTML = 'Checklist: ' + esc(checklist.citation).replace(/(https:\/\/doi\.org\/\S+)/, '<a href="$1">$1</a>') +
        '. Licensed under <a href="https://creativecommons.org/licenses/by/4.0/">CC BY 4.0</a>; converted to a smaller format for this site.';
      $('#controls').hidden = false;
      status('');
      redrawTrail();                         // the footer credit just grew: redraw the route to fit
      Promise.all([stickersIn, countriesIn]).then(appReadyNow);
    } catch (e) {
      status('Sorry, the checklist could not be loaded (' + e.message + '). Please try reloading the page.');
    }
  }

  function show(text, label, keepPlace) {
    if (!keepPlace) { $('#lifer-search').value = ''; lifersShown = LIFERS_FIRST; lastAsk = null; followOn = null; zoomed = null; }   // a new file starts fresh
    try {
      const rows = parseCsvText_(text);
      const tidy = tidyEbirdRows_(rows);         // any eBird download, or one a spreadsheet has saved, reads the same
      const d = buildDashboard_(rows, checklist, getFixes());
      fileNote(tidy, /^Sample/.test(label || ''));
      if (!keepPlace) sinceLastTime(d, /^Sample/.test(label || ''));
      current = { text, label, d, rows };       // rows: kept for the trip generator, which reads every checklist again
      render(d, label, keepPlace);
      status('');
      openPendingBird();                         // a link to a bird's fact file, opened before a list was loaded
    } catch (e) {
      status(e.message);
    }
  }

  /** Says what the page had to do to read a file (dates a spreadsheet changed), and what it couldn't (missing columns, unreadable dates). */
  function fileNote(t, sample) {
    const box = $('#file-note'), notes = [];
    const fresh = '<strong>To fix it:</strong> download it again from eBird (My eBird → Download my data) and load the file straight from the download, without opening it in a spreadsheet first.';
    if (!sample && t.missing.includes('State/Province')) {
      notes.push('<strong>This file has no State/Province column</strong>, so countries, the map and places are empty. It may be one of eBird\'s shorter downloads, ' +
        'such as the life list, rather than <strong>Download my data</strong>, which has every column.');
    } else if (!sample && t.missing.length) {
      notes.push('This file has no ' + t.missing.join(' or ') + ' column, so Your trips and Explore\'s map have less to go on.');
    }
    if (t.undated) {
      notes.push('<strong>' + num(t.undated) + ' record' + (t.undated === 1 ? ' has a date' : 's have dates') + ' this page couldn\'t read</strong>' +
        (t.example ? ' (for example “' + esc(t.example.slice(0, 30)) + '”)' : '') + ', so ' + (t.undated === 1 ? 'it\'s' : 'they\'re') +
        ' left out of first sightings, years and trips.');
    }
    if (t.converted && !t.undated && (t.order || t.buddhist)) {             // numbered dates in a spreadsheet's style
      notes.push('This file\'s dates weren\'t written the way eBird writes them, so a spreadsheet has probably saved it. They were read as ' +
        (t.order || 'year-month-day') + (t.buddhist ? ', with Thai (Buddhist) years turned into the usual calendar' : '') +
        '. If any look wrong, there\'s a fix below.');
    }
    if (notes.length) notes.push(fresh);
    box.innerHTML = notes.map(n => '<p>' + n + '</p>').join('');
    box.hidden = !notes.length;
  }

  // ---------- Since last time: your new lifers since this device last loaded your list ----------
  const LAST_KEY = 'lifelist.lastList';
  function sinceLastTime(d, sample) {
    const box = $('#since-note');
    box.hidden = true;
    if (sample) return;
    let last = null;
    try { last = JSON.parse(localStorage.getItem(LAST_KEY)); } catch (e) { /* none */ }
    try { localStorage.setItem(LAST_KEY, JSON.stringify({ at: Date.now(), keys: d.lifers.map(l => checklist.species[l.i].sci) })); } catch (e) { /* not kept */ }
    if (!last || !Array.isArray(last.keys) || !last.keys.length) return;
    const fresh = newSince_(d.lifers, last.keys, checklist);
    if (!fresh.length) return;
    const SHOW = 12;
    box.innerHTML = '<button type="button" class="since-close" aria-label="Close">×</button>' +
      '<p><strong>' + num(fresh.length) + ' new lifer' + (fresh.length === 1 ? '' : 's') + '</strong> since you last loaded your list here (' + esc(date(new Date(last.at))) + '):</p>' +
      '<ul class="since-birds">' + fresh.slice(0, SHOW).map(l => { const sp = checklist.species[l.i];
        return '<li>' + birdIcon(sp.sci, sp.family, sp.order, 36) + '<span>' + birdButton(sp.sci, esc(sp.common)) + '<span class="since-when">' + esc(date(l.date)) + '</span></span></li>'; }).join('') + '</ul>' +
      (fresh.length > SHOW ? '<p class="since-more">and ' + num(fresh.length - SHOW) + ' more, in Latest lifers.</p>' : '');
    box.hidden = false;
  }
  $('#since-note').addEventListener('click', e => { if (e.target.closest('.since-close')) { $('#since-note').hidden = true; redrawTrail(); } });

  /**
   * Where the list came from, under the title: a small chip, the file's name and (if so) where it was kept, rather than
   * a sentence ("Your life list, from MyEBirdData.csv (kept on this device)" took two lines on a phone).
   */
  function showSource(label) {
    const m = String(label || '').match(/^Your life list, from (.+?)(?: \((kept on this device|from your other device)\))?$/);
    const sample = /^Sample data/.test(label || '');
    const file = m ? m[1] : sample ? 'Sample data' : String(label || '');
    const where = m && m[2] ? m[2][0].toUpperCase() + m[2].slice(1) : sample ? 'The author\'s own list' : '';
    $('#source-label').innerHTML = '<svg class="source-icon" viewBox="0 0 20 20" aria-hidden="true"><path d="M5 2.5h6.5L16 7v10.5H5z"/><path d="M11.5 2.5V7H16M7.5 11h6M7.5 14h4"/></svg>' +
      '<span class="source-file">' + esc(file) + '</span>' + (where ? '<span class="source-where">' + esc(where) + '</span>' : '');
    $('#source-label').title = label || '';
  }

  function render(d, label, keepPlace) {
    const t = d.totals;
    showSource(label);
    $('#bird-find').hidden = false;
    $('#stats').innerHTML = [
      // Each card's top edge says what kind of number it is (styles.css: kind-species, kind-place…).
      // Some are a way in: to a section, or to a list just below the cards
      ['Species', num(t.species), 'of ' + num(t.worldSpecies) + ' living species · ' + pct(t.worldPct), 'species', 'go:lifers-plate', 'See them in Latest lifers'],
      ['Families', num(t.families), 'of ' + num(t.worldFamilies), 'species', 'list:families', 'Your collections, and the ones to find'],
      ['Orders', num(t.orders), 'of ' + num(t.worldOrders), 'species'],
      ['Countries', num(t.countries), 'where you\'ve recorded a species', 'place', 'go:world-plate', 'See them on the map'],
      ['Threatened', num(t.threatened), 'species listed Vulnerable or worse (IUCN)', 'species', t.threatened ? 'list:threatened' : '', 'See which they are'],
      ['Records', num(t.records), num(t.skipped) + ' not countable (sp., slashes, hybrids)', 'other'],
    ].map(([label, n, of, kind, act, more]) => {
      const inner = '<span class="n">' + n + '</span><span class="label">' + esc(label) + '</span><span class="of">' + esc(of) + '</span>';
      return act ? '<button type="button" class="stat stat-go kind-' + kind + '" data-stat="' + act + '"' + (act.startsWith('list:') ? ' aria-expanded="false" aria-controls="count-detail"' : '') + '>' +
        inner + '<span class="stat-more">' + esc(more) + ' ' + (act.startsWith('list:') ? '▾' : '→') + '</span></button>'
        : '<div class="stat kind-' + kind + '">' + inner + '</div>';
    }).join('');
    renderCountDetail();                       // a list opened from a card stays open, redrawn for this file

    renderLifers();
    renderAsk();                               // re-runs the last question on the new numbers (e.g. after a fix)

    renderNameFixes(d);
    renderStatus(d);                           // How your birds are doing (93-status)
    namesCheck(d, keepPlace);                  // names to check: a pop-up first, after a new file
    quizReset();                               // a new file: back to the start screen
    restoreSubTab($('#games-tabs'));           // Quiz or Flyway, as you left it
    $('#explore-result').innerHTML = '';
    setupExplore();                            // Explore starts on the country of your latest lifer

    $('main').classList.remove('single');      // every section visible while it's drawn, so maps and charts measure true
    // The title area folds down to the title (its upload buttons and help have done their job), in this same
    // step, before anything below is measured or scrolled to, so nothing moves afterwards
    document.body.classList.add('loaded');
    $('#dashboard').hidden = false;     // must be visible before the map and charts measure their size
    renderRegions(d);
    mapFor = d;                                // the world map: drawn when Where in the world is first opened, not now (a big file, many shapes)
    setupDayOut(d);                            // Your trips: its choices, nothing shown until one is picked
    renderGlance(d);                           // at a glance: latest lifer, this year, latest trip
    renderOnThisDay(d);                        // Through the years: this date in earlier years
    yibYear = null; yearsFor = d;              // its charts, calendar and year in birds: drawn when first opened (drawYears)
    restoreSubTab($('#years-tabs'));           // on the tab you were last on
    renderMilestones(d, label, keepPlace);     // milestones, and any that are new since the last visit
    renderFriends();                           // Friends: your shared list, and the friend you're comparing with
    redrawTrail();                             // the page is taller now: redraw the decorative route
    warmUp();                                  // fetch what fact files and questions need, in the background
    // Then just one section: the one the address names (a link, or a preview tile), else the one that was open,
    // else Home; a new file brings it into view
    const linked = location.hash.slice(1);
    showSection(!keepPlace && SECTIONS.includes(linked) ? linked : keepPlace ? openSection : 'home-plate', { scroll: !keepPlace });
  }

  // "Load another file": the title area opens again, with the upload buttons, at the top of the page
  $('#change-file').addEventListener('click', () => {
    document.body.classList.remove('loaded');
    window.scrollTo({ top: 0, behavior: 'smooth' });
    redrawTrail();
  });

