// The page: loads the checklist, reads the eBird file, shows the results.
// All the calculations are in dashboard-data.js (tested); this file only displays them.
// Wrapped in a function so its names can't clash with the shared LifeList.js code.

(() => {
  const $ = sel => document.querySelector(sel);
  const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c =>
    ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const num = n => Number(n).toLocaleString('en-GB');
  const pct = x => (x * 100).toFixed(1) + '%';
  const date = d => d ? d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' }) : 'date unknown';
  const status = msg => { $('#status').textContent = msg || ''; };

  // Country outlines: Natural Earth (public domain), pinned to a fixed release
  // Country outlines for the zoomable maps: built from the same detailed Natural Earth data, simplified the same way,
  // as the states and counties (tools/build-world.js), so coasts and borders line up at any zoom
  const WORLD_URL = 'data/world.json';
  // The small whole-world range maps in fact files use Natural Earth's coarse outlines: lighter to draw, and plenty at that size
  const COARSE_WORLD_URL = 'https://cdn.jsdelivr.net/gh/nvkelso/natural-earth-vector@v5.1.2/geojson/ne_110m_admin_0_countries.geojson';
  const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  // Colours come from styles.css, so the charts and map match the page
  const css = name => getComputedStyle(document.documentElement).getPropertyValue(name).trim();

  let checklist = null, matching = null, countries = null, stickers = null;
  let charts = [], map = null, countryLayer = null, countryShapes = null;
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
  function saveFixes(fixes) {
    try { localStorage.setItem(FIXES_KEY, JSON.stringify([...fixes])); } catch (e) { status('Your browser blocked saving fixes, so they will last until you reload.'); }
    sessionFixes = fixes;
  }
  let sessionFixes = null;             // fallback if storage is blocked
  const getFixes = () => { const f = loadFixes(); return f.size || !sessionFixes ? f : sessionFixes; };

  async function init() {
    status('Loading the AviList checklist…');
    try {
      const res = await fetch('data/avilist.json');
      if (!res.ok) throw new Error('HTTP ' + res.status);
      checklist = loadChecklist_(await res.json());
      // Which species have a sticker (huashu-bird-sticker); without it, the silhouettes are used
      fetch('data/stickers.json').then(r => r.ok ? r.json() : null).then(st => { stickers = st; if (current) { renderLifers(); renderAsk(); } }).catch(() => {});
      // Country names for "Ask your list"; if they don't load, countries show as codes
      fetch('data/countries.json').then(r => r.ok ? r.json() : null).then(c => { countries = c && loadCountries_(c); }).catch(() => {});
      $('#citation').innerHTML = 'Checklist: ' + esc(checklist.citation).replace(/(https:\/\/doi\.org\/\S+)/, '<a href="$1">$1</a>') +
        '. Licensed under <a href="https://creativecommons.org/licenses/by/4.0/">CC BY 4.0</a>; converted to a smaller format for this site.';
      $('#controls').hidden = false;
      status('');
      redrawTrail();                         // the footer credit just grew: redraw the route to fit
    } catch (e) {
      status('Sorry, the checklist could not be loaded (' + e.message + '). Please try reloading the page.');
    }
  }

  function show(text, label, keepPlace) {
    if (!keepPlace) { $('#lifer-search').value = ''; lifersShown = LIFERS_FIRST; lastAsk = null; zoomed = null; }   // a new file starts fresh
    try {
      const rows = parseCsvText_(text);
      const d = buildDashboard_(rows, checklist, getFixes());
      current = { text, label, d, rows };       // rows: kept for the trip generator, which reads every checklist again
      render(d, label, keepPlace);
      status('');
    } catch (e) {
      status(e.message);
    }
  }

  function render(d, label, keepPlace) {
    const t = d.totals;
    $('#source-label').textContent = label;
    $('#stats').innerHTML = [
      // Each card's top edge says what kind of number it is (styles.css: kind-species, kind-place…)
      ['Species', num(t.species), 'of ' + num(t.worldSpecies) + ' living species · ' + pct(t.worldPct), 'species'],
      ['Families', num(t.families), 'of ' + num(t.worldFamilies), 'species'],
      ['Orders', num(t.orders), 'of ' + num(t.worldOrders), 'species'],
      ['Countries', num(t.countries), 'where you\'ve recorded a species', 'place'],
      ['Threatened', num(t.threatened), 'species listed Vulnerable or worse (IUCN)', 'species'],
      ['Records', num(t.records), num(t.skipped) + ' not countable (sp., slashes, hybrids)', 'other'],
    ].map(([label, n, of, kind]) =>
      '<div class="stat kind-' + kind + '"><span class="n">' + n + '</span><span class="label">' + esc(label) + '</span><span class="of">' + esc(of) + '</span></div>'
    ).join('');

    renderLifers();
    renderAsk();                               // re-runs the last question on the new numbers (e.g. after a fix)

    renderNameFixes(d);
    namesCheck(d, keepPlace);                  // names to check: a pop-up first, after a new file
    quizReset();                               // a new file: back to the start screen
    $('#explore-result').innerHTML = '';
    setupExplore();                            // Explore starts on the country of your latest lifer

    $('main').classList.remove('single');      // every section visible while it's drawn, so maps and charts measure true
    $('#dashboard').hidden = false;     // must be visible before the map and charts measure their size
    renderRegions(d);
    renderCharts(d);
    renderMap(d);
    setupDayOut(d);                            // Trip generator: its choices, nothing shown until one is picked
    renderGlance(d);                           // at a glance: latest lifer, this year, latest trip
    redrawTrail();                             // the page is taller now: redraw the decorative route
    warmUp();                                  // fetch what fact files and questions need, in the background
    // Then just one section: the one the address names (a link, or a preview tile), else the one that was open,
    // else The count; a new file brings it into view
    const linked = location.hash.slice(1);
    showSection(!keepPlace && SECTIONS.includes(linked) ? linked : keepPlace ? openSection : 'count-plate', { scroll: !keepPlace });
  }

  // ---------- Through the years: lifers' charts, or every species' (two at a time keeps the page shorter) ----------
  function setYearsMode(mode) {
    const sw = $('.years-switch');
    sw.dataset.mode = mode;
    sw.querySelectorAll('button').forEach(b => { b.setAttribute('aria-checked', String(b.dataset.ymode === mode)); b.tabIndex = b.dataset.ymode === mode ? 0 : -1; });
    $('#years-plate .charts').dataset.show = mode;
  }
  $('.years-switch').addEventListener('click', e => { const b = e.target.closest('button[data-ymode]'); if (b) setYearsMode(b.dataset.ymode); });
  $('.years-switch').addEventListener('keydown', e => {
    if (!['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'].includes(e.key)) return;
    e.preventDefault();
    setYearsMode($('.years-switch').dataset.mode === 'lifers' ? 'all' : 'lifers');
    $('.years-switch [data-ymode="' + $('.years-switch').dataset.mode + '"]').focus();
  });

  /**
   * Scrolls to a section, then checks again once the page has settled (maps, charts and stickers
   * above it can still be growing) and finishes the move if it's drifted.
   */
  function goToSection(sec) {
    if (!sec || sec.hidden) return;
    showSection(sec.id, { push: true, scroll: true });
  }

  // ---------- At a glance: three cards at the top, each a way into its section ----------
  function renderGlance(d) {
    const box = $('#glance'), o = d.outings || {}, lifer = d.lifers[0], year = (o.years || [])[0];
    const trip = (o.trips || [])[0], day = (o.days || []).find(x => x.lists >= 2) || (o.days || [])[0];
    const yearLifers = year ? d.lifers.filter(l => new Date(l.date).getFullYear() === year.year).length : 0;
    const KIND = { lifer: 'lifer', year: 'time', trip: 'place' };       // the top edge: what kind of thing each card is
    const card = (cls, label, body, attrs) => '<button type="button" class="glance-card ' + cls + ' kind-' + KIND[cls] + '" ' + attrs + '><span class="glance-label">' + esc(label) + '</span>' + body + '</button>';
    const cards = [];
    if (lifer) cards.push(card('lifer', 'Latest lifer', birdIcon(lifer.sci, lifer.familyLatin, lifer.order, 56) +
      '<span class="glance-main">' + esc(lifer.common) + '</span><span class="glance-sub">' + esc(date(lifer.date)) + (lifer.place ? ' · ' + esc(shortLoc(lifer.place)) : '') + '</span>',
      'data-sci="' + esc(lifer.sci) + '"'));
    if (year) cards.push(card('year', year.year === new Date().getFullYear() ? year.year + ' so far' : 'Your ' + year.year, '<span class="glance-big">' + num(year.species) + '</span><span class="glance-main">species</span>' +
      '<span class="glance-sub">' + num(yearLifers) + ' lifer' + (yearLifers === 1 ? '' : 's') + ' · ' + num(year.days) + ' day' + (year.days === 1 ? '' : 's') + ' out</span>',
      'data-glance-go="' + year.from + '|' + year.to + '"'));
    const latest = trip && (!day || trip.to >= day.date) ? trip : null;
    if (latest) cards.push(card('trip', 'Latest trip', '<span class="glance-main">' + esc(countryName(latest.country)) + '</span><span class="glance-sub">' + esc(rangeText(latest.from, latest.to)) + ' · ' + num(latest.species) + ' species</span>',
      'data-glance-go="' + latest.from + '|' + latest.to + '"'));
    else if (day) cards.push(card('trip', 'Latest day out', '<span class="glance-main">' + esc(shortDay(day.date)) + '</span><span class="glance-sub">' + num(day.species) + ' species</span>',
      'data-glance-go="' + day.date + '|' + day.date + '"'));
    box.innerHTML = cards.join('');
    box.hidden = !cards.length;
  }
  $('#glance').addEventListener('click', e => {
    const c = e.target.closest('.glance-card');
    if (!c) return;
    if (c.dataset.sci) { openFactFile(c.dataset.sci, c); return; }
    if (c.dataset.glanceGo) {                       // the year or the trip, in the Trip generator
      const [from, to] = c.dataset.glanceGo.split('|');
      showDayOut(from, to);
      goToSection($('#day-plate'));
    }
  });

  // ---------- Latest lifers: the newest few, Show all / Show fewer, and a search ----------
  const LIFERS_FIRST = 10, LIFERS_STEPS = [50, 100];   // shown at first; then these, or all
  let lifersShown = LIFERS_FIRST;

  /**
   * A bird's icon: its sticker (a small copy kept with the site), or, if it has none or the
   * picture doesn't load, a silhouette of its family's body shape (bird-icons.js).
   */
  function birdIcon(sci, familyLatin, order, size) {
    const shape = birdShape_(familyLatin, order);
    const sp = sci && checklist.species[checklist.bySci.get(String(sci).toLowerCase())];
    const st = sp && stickerFor_(sp, stickers);
    if (st) {
      return '<span class="icon sticker" data-shape="' + esc(shape) + '" data-size="' + size + '"><img src="' + esc(st.thumb) +
        '" width="' + size + '" height="' + size + '" alt="" loading="lazy" decoding="async"></span>';
    }
    return '<span class="icon" title="' + esc(SHAPES[shape].label) + '">' + birdIconSvg_(shape, size) + '</span>';
  }
  // ---------- Map pins: a teardrop with its tip on the spot ----------
  /**
   * A Leaflet icon shaped like a map pin: `width` across, in `fill`, edged in `ring` (white, or gold for a lifer),
   * with an optional number in its head. The tip of the pin is the exact place.
   */
  const PIN_PATH = 'M12 0.5C5.6 0.5 0.5 5.6 0.5 12c0 8.6 11.5 19.5 11.5 19.5S23.5 20.6 23.5 12C23.5 5.6 18.4 0.5 12 0.5z';   // tip at (12, 31.5)
  function pinIcon(width, fill, ring, label, ringWidth) {
    const w = Math.round(width), h = Math.round(width * 4 / 3);
    const text = label === undefined || label === '' ? '' : '<text x="12" y="13.2" text-anchor="middle" dominant-baseline="middle" ' +
      'font-family="' + esc(css('--sans')) + '" font-weight="700" font-size="' + (String(label).length > 2 ? 7.5 : 9.5) + '" fill="#fff">' + esc(String(label)) + '</text>';
    return L.divIcon({
      className: 'map-pin', iconSize: [w, h], iconAnchor: [w / 2, h], popupAnchor: [0, -h + 4], tooltipAnchor: [0, -h + 4],
      html: '<svg viewBox="-1 -1 26 34" width="' + w + '" height="' + h + '" aria-hidden="true">' +
        '<path d="' + PIN_PATH + '" fill="' + fill +
        '" stroke="' + ring + '" stroke-width="' + (ringWidth || 1.6) + '"/>' + text + '</svg>',
    });
  }

  // ---------- Stickers fitted into their circles ----------
  // The stickers are square pictures with the bird filling about 95% of the square, so a circle cuts its
  // corners off: spread wings and long tails were pressed against the edge or clipped. And the picture is
  // centred by its outline, so a long tail or neck pulls the body to one side (a parrot's sits up to 17% off).
  // So each sticker is measured once when it loads: it's nudged most of the way back to the middle by its
  // weight (the centre of its opaque pixels), then shrunk until its furthest point sits inside the circle.
  // The same numbers place it in the saved picture. (Lists without circles are left as they are.)
  const BALANCE_PULL = 0.7;                  // how much of the way back to the middle (all the way can crop a long tail)
  const FIT_RADIUS = 0.5;                    // the furthest point of the bird, as a share of the picture's width (inside the circle, with a margin)
  const stickerBalance = new Map();          // image address -> { x, y, scale }: x and y as fractions of its width
  function balanceOf(img) {
    const key = img.currentSrc || img.src;
    if (stickerBalance.has(key)) return stickerBalance.get(key);
    let out = { x: 0, y: 0, scale: 1 };
    try {
      const n = 48, c = document.createElement('canvas');
      c.width = c.height = n;
      const g = c.getContext('2d', { willReadFrequently: true });
      // The pictures aren't square (from 1.85 times wider than tall to 0.6): measured as the page shows them,
      // whole and in proportion in a square box (object-fit: contain), never stretched
      const f = containIn(img, n);
      g.drawImage(img, f.x, f.y, f.w, f.h);
      const d = g.getImageData(0, 0, n, n).data;
      let sx = 0, sy = 0, sa = 0;
      for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) { const a = d[(y * n + x) * 4 + 3]; sx += x * a; sy += y * a; sa += a; }
      if (sa) {
        // Where the middle will be (as a fraction of the picture), after the nudge
        const mx = 0.5 + ((sx / sa + 0.5) / n - 0.5) * BALANCE_PULL, my = 0.5 + ((sy / sa + 0.5) / n - 0.5) * BALANCE_PULL;
        let far = 0;                         // the bird's furthest point from it
        for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
          if (d[(y * n + x) * 4 + 3] > 40) far = Math.max(far, Math.hypot((x + 0.5) / n - mx, (y + 0.5) / n - my));
        }
        const scale = far > FIT_RADIUS ? FIT_RADIUS / far : 1;
        out = { x: (0.5 - mx) * scale, y: (0.5 - my) * scale, scale };
      }
    } catch (e) { /* a picture from elsewhere can't be read: left as it is */ }
    stickerBalance.set(key, out);
    return out;
  }
  /** Where a picture sits, whole and in proportion, in a square of the given size: { x, y, w, h }. */
  function containIn(img, size) {
    const iw = img.naturalWidth || img.width || 1, ih = img.naturalHeight || img.height || 1, k = size / Math.max(iw, ih);
    return { x: (size - iw * k) / 2, y: (size - ih * k) / 2, w: iw * k, h: ih * k };
  }
  const balanceImg = img => {
    const b = balanceOf(img);
    if (b.x || b.y || b.scale !== 1) img.style.transform = 'translate(' + (b.x * 100).toFixed(1) + '%, ' + (b.y * 100).toFixed(1) + '%) scale(' + b.scale.toFixed(3) + ')';
  };
  // Load events don't bubble: listen on the way down, for stickers in circles
  document.addEventListener('load', e => {
    if (e.target.tagName === 'IMG' && e.target.closest && e.target.closest('.day-family .icon.sticker, .share-bird .icon.sticker')) balanceImg(e.target);
  }, true);

  // A sticker that fails to load is swapped for the silhouette (error events don't bubble, so this listens on the way down)
  document.addEventListener('error', e => {
    const box = e.target.closest && e.target.closest('.icon.sticker');
    if (!box) return;
    box.classList.remove('sticker');
    box.innerHTML = birdIconSvg_(box.dataset.shape, Number(box.dataset.size) || 26);
  }, true);

  /** An IUCN Red List category as a coloured badge (green for Least Concern through to red for Critically Endangered). */
  const IUCN_CODES = ['LC', 'NT', 'VU', 'EN', 'CR', 'EW', 'EX', 'DD'];
  const iucnBadge = code => {
    const c = String(code || '').split(' ')[0].toUpperCase();
    return IUCN_CODES.includes(c) ? '<span class="iucn iucn-' + c + '" title="' + esc(IUCN_NAMES_[c]) + '">' + c + '</span>' : esc(code);
  };

  /** A bird's name as a button that opens its fact file. */
  /**
   * Grey shapes where results are about to appear (a list of birds, or lines of text), so the page
   * doesn't jump when they arrive. Decoration only: the words beside them say what's happening.
   */
  const skeleton = (kind, n) => '<div class="skeleton ' + kind + '" aria-hidden="true">' + Array.from({ length: n }, (_, k) => kind === 'rows'
    ? '<div class="sk-row"><span class="sk-dot"></span><span class="sk-lines"><span class="sk-bar" style="width:' + (55 + (k * 17) % 35) + '%"></span><span class="sk-bar short"></span></span></div>'
    : '<span class="sk-bar" style="width:' + (k === n - 1 ? 60 : 92 + (k * 3) % 8) + '%"></span>').join('') + '</div>';
  const birdButton = (sci, inner) => '<button type="button" class="bird-link" data-sci="' + esc(sci) + '">' + inner + '</button>';

  function liferItem(l) {
    return '<li><span class="date">' + esc(date(l.date)) + '</span>' +
      '<span class="who">' + birdIcon(l.sci, l.familyLatin, l.order, 30) +
        '<span>' + birdButton(l.sci, '<span class="name">' + esc(l.common) + '</span>') + localNameHtml(l.i) + ' <span class="sci">' + esc(l.sci) + '</span></span></span>' +
      // Link only real eBird checklist IDs ("S123…"); the sample data's are made up
      '<span class="where">' + (/^S\d+$/.test(l.checklist)
        ? '<a href="https://ebird.org/checklist/' + encodeURIComponent(l.checklist) + '">' + esc(l.place || 'eBird checklist') + '</a>'
        : esc(l.place)) + '</span></li>';
  }

  function renderLifers() {
    const all = current ? current.d.lifers : [];
    const q = $('#lifer-search').value.trim();
    const matches = filterLifers_(all, q);
    const shown = q ? matches : matches.slice(0, lifersShown);   // a search shows every match
    $('#lifers').innerHTML = shown.map(liferItem).join('') ||
      '<li class="none">' + (q ? 'No lifers match “' + esc(q) + '”.' : 'No countable species found in this file.') + '</li>';
    $('#lifer-count').textContent = q
      ? num(matches.length) + ' lifer' + (matches.length === 1 ? '' : 's') + ' match “' + q + '”'
      : 'Showing ' + num(shown.length) + ' of ' + num(all.length) + ' lifers';
    // Below the list: longer lists to choose from, and Show fewer once it's longer than the first 10.
    // Show fewer is also at the top, so a long list can be closed without scrolling to its end.
    const longer = !q && shown.length > LIFERS_FIRST;
    const options = q ? [] : LIFERS_STEPS.filter(n => n > shown.length && n < all.length)
      .map(n => '<button type="button" class="button small" data-show="' + n + '" aria-controls="lifers">Show latest ' + n + '</button>')
      .concat(shown.length < all.length ? ['<button type="button" class="button small" data-show="all" aria-controls="lifers">Show all ' + num(all.length) + '</button>'] : []);
    $('#lifers-more').innerHTML = options.join('') +
      (longer ? '<button type="button" class="button small lifers-fewer" data-show="fewer" aria-controls="lifers">Show fewer</button>' : '');
    $('.lifer-tools .lifers-fewer').hidden = !longer;
  }

  $('#lifer-search').addEventListener('input', renderLifers);
  // One handler for every Show button, at the top and the bottom of the list
  $('#lifers-title').closest('section').addEventListener('click', e => {
    const b = e.target.closest('[data-show]');
    if (!b || !current) return;
    const v = b.dataset.show, total = current.d.lifers.length;
    lifersShown = v === 'fewer' ? LIFERS_FIRST : v === 'all' ? total : Number(v);
    renderLifers();
    redrawTrail();                                           // the page changed height
    // after collapsing a long list, bring the section back into view
    if (v === 'fewer') $('#lifers-title').scrollIntoView({ block: 'nearest' });
  });

  // ---------- Trip generator: one day's checklists (or a trip's) put back together ----------
  // A picture of the day rather than a table: the stops on a map in the order you went, the species
  // adding up through the day, and every bird as its sticker, lifers ringed in gold. Worked out in the
  // browser from the export (dayReport_ in dashboard-data.js); only the optional write-up leaves it.
  let dayRange = null;                       // { from, to } being shown
  let dayData = null;                        // its report (dayReport_)
  let dayMap = null, dayMarkers = [];
  let dayStory = null;                       // { key, html }: the write-up for the range shown, if asked for
  let wallMode = 'all';                      // the sticker wall: every bird, or just the lifers

  const isoDate = s => new Date(s + 'T12:00:00');
  const longDay = s => isoDate(s).toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
  const shortDay = s => isoDate(s).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });
  /** "19th March – 22nd April 2026", "17th–23rd July 2026" or "9th May 2026": the share card's date line. */
  function ordinalRange(from, to) {
    if (wholeYear_(from, to)) return String(wholeYear_(from, to));            // a whole year: just the year
    const nth = n => n + (n % 100 >= 11 && n % 100 <= 13 ? 'th' : ['th', 'st', 'nd', 'rd'][n % 10] || 'th');
    const a = isoDate(from), b = isoDate(to), month = d => d.toLocaleDateString('en-GB', { month: 'long' });
    if (from === to) return nth(a.getDate()) + ' ' + month(a) + ' ' + a.getFullYear();
    if (a.getFullYear() !== b.getFullYear()) return nth(a.getDate()) + ' ' + month(a) + ' ' + a.getFullYear() + ' – ' + nth(b.getDate()) + ' ' + month(b) + ' ' + b.getFullYear();
    if (a.getMonth() !== b.getMonth()) return nth(a.getDate()) + ' ' + month(a) + ' – ' + nth(b.getDate()) + ' ' + month(b) + ' ' + b.getFullYear();
    return nth(a.getDate()) + '–' + nth(b.getDate()) + ' ' + month(b) + ' ' + b.getFullYear();
  }
  /** "17–23 July 2026", "28 June – 3 July 2026", or one long date for a single day. */
  function rangeText(from, to) {
    if (from === to) return longDay(from);
    if (wholeYear_(from, to)) return String(wholeYear_(from, to));            // a whole year: just the year
    const a = isoDate(from), b = isoDate(to), month = d => d.toLocaleDateString('en-GB', { month: 'long' });
    if (a.getFullYear() !== b.getFullYear()) return shortDay(from) + ' – ' + shortDay(to);
    if (a.getMonth() !== b.getMonth()) return a.getDate() + ' ' + month(a) + ' – ' + b.getDate() + ' ' + month(b) + ' ' + b.getFullYear();
    return a.getDate() + '–' + b.getDate() + ' ' + month(b) + ' ' + b.getFullYear();
  }
  const hhmm = m => String(Math.floor(m / 60) % 24).padStart(2, '0') + ':' + String(Math.round(m) % 60).padStart(2, '0');
  const kmText = k => (k < 10 ? (Math.round(k * 10) / 10).toLocaleString('en-GB') : num(Math.round(k))) + ' km';
  const minsText = m => (m >= 60 ? Math.floor(m / 60) + ' h ' + (m % 60 ? (m % 60) + ' min' : '') : m + ' min').trim();
  const stateName = code => (exploreRegions ? regionName(code) : code);
  /** A stop's place, for headlines: its county, else its state, else its country. */
  const placeOf = s => s.county || (s.state.length > 2 ? stateName(s.state) : '') || countryName(s.state.slice(0, 2));
  /** A location name without eBird's "(-36.83, 144.27)" coordinates at the end. */
  const tidyLoc = s => String(s || '').replace(/\s*\((-?\d+\.\d+,\s*-?\d+\.\d+|approx\.)\)\s*$/, '');
  /** A short name for labels: up to the first comma ("Epsom, Victoria, AU" -> "Epsom"). */
  const shortLoc = s => tidyLoc(s).split(',')[0].trim();

  /** Under "Distance travelled": its two parts (between stops, as the crow flies; on the checklists themselves, and how much of that was driven). */
  /** The share symbol (three linked dots), as used for sharing across phones and computers. */
  const SHARE_ICON = '<svg class="share-icon" viewBox="0 0 24 24" aria-hidden="true" focusable="false"><circle cx="18" cy="5" r="2.6"/><circle cx="6" cy="12" r="2.6"/>' +
    '<circle cx="18" cy="19" r="2.6"/><path d="M8.3 10.8 15.7 6.3M8.3 13.2l7.4 4.5"/></svg>';

  const distanceNote = t => [t.kmBetween >= 0.5 ? kmText(t.kmBetween) + ' between stops' : '',
    t.kmLogged ? kmText(t.kmLogged) + ' on checklists' + (t.kmByCar >= 0.5 ? ' (' + kmText(t.kmByCar) + ' by car)' : '') : '']
    .filter(Boolean).join(' · ');

  function setupDayOut(d) {
    const days = (d.outings && d.outings.days) || [];
    $('#day-plate').hidden = !days.length;
    $('#section-nav a[href="#day-plate"]').hidden = !days.length;
    dayStory = null;
    if (!days.length) return;
    // Quick picks: your latest day, your biggest days (two lists or more if there are any) and your latest trips
    const multi = days.filter(x => x.lists >= 2);
    const biggest = (multi.length ? multi : days).slice().sort((a, b) => b.species - a.species || (a.date < b.date ? 1 : -1)).slice(0, 5);
    const trips = (d.outings.trips || []).slice(0, 5);
    const latest = days[0];                                   // the most recent day with a checklist
    // One dropdown, in three groups (the value is "from|to")
    const option = (from, to, text, species) => '<option value="' + from + '|' + to + '">' + esc(text) + ' · ' + num(species) + ' species</option>';
    $('#day-pick').innerHTML = '<option value="">Choose a day or trip</option>' +
      '<optgroup label="Your latest day">' + option(latest.date, latest.date, shortDay(latest.date), latest.species) + '</optgroup>' +
      '<optgroup label="Your biggest days">' + biggest.map(x => option(x.date, x.date, shortDay(x.date), x.species)).join('') + '</optgroup>' +
      (trips.length ? '<optgroup label="Your trips">' + trips.map(t => option(t.from, t.to, countryName(t.country) + ', ' + rangeText(t.from, t.to), t.species)).join('') + '</optgroup>' : '') +
      ((d.outings.years || []).length ? '<optgroup label="Your years">' + d.outings.years.map(y => option(y.from, y.to, y.year + ' in birds', y.species)).join('') + '</optgroup>' : '');
    const oldest = days[days.length - 1].date, newest = days[0].date;
    ['#day-from', '#day-to'].forEach(s => { $(s).min = oldest; $(s).max = newest; });
    clearDayOut();                                            // empty until you choose (a new file clears the last one's)
  }

  // Reset: nothing chosen and nothing shown (no report, map or write-up), the dropdown and dates cleared
  /** The Trip generator with nothing chosen: how it starts, and what Reset goes back to. */
  function clearDayOut() {
    dayMapRun++;                                         // a map still loading stops itself
    if (dayMap) { dayMap.remove(); dayMap = null; }
    dayMarkers = []; dayData = null; dayRange = null; dayStory = null; wallMode = 'all';
    $('#day-pick').value = '';
    $('#day-from').value = ''; $('#day-to').value = '';
    $('#day-report').innerHTML = '';
    redrawTrail();
  }
  $('#day-reset').addEventListener('click', clearDayOut);

  $('#day-pick').addEventListener('change', e => {
    const [from, to] = e.target.value.split('|');
    if (from) showDayOut(from, to);
  });
  $('#day-form').addEventListener('submit', e => {
    e.preventDefault();
    const from = $('#day-from').value, to = $('#day-to').value || from;
    if (from) showDayOut(from <= to ? from : to, from <= to ? to : from);
  });

  function showDayOut(from, to) {
    if (!current) return;
    dayRange = { from, to };
    $('#day-from').value = from;
    $('#day-to').value = from === to ? '' : to;
    // The dropdown shows the choice if it's one of its own, or "Choose a day or trip" for other dates
    const pick = $('#day-pick');
    pick.value = [...pick.options].some(o => o.value === from + '|' + to) ? from + '|' + to : '';
    const liferAt = new Map(current.d.lifers.map(l => [l.i, l.checklist]));
    const index = { bySci: checklist.bySci, byCommon: checklist.byCommon, fixes: getFixes() };
    dayData = dayReport_(current.rows, index, from, to, liferAt);
    renderDayOut(dayData);
  }

  function renderDayOut(r) {
    const box = $('#day-report');
    if (!r.stops.length) {
      box.innerHTML = '<p class="ai-note">No checklists on ' + esc(rangeText(r.from, r.to)) + '. Try one of your biggest days above.</p>';
      redrawTrail();
      return;
    }
    const t = r.totals, h = r.highlights, single = r.from === r.to;
    const days = current.d.outings.days;
    const at = days.findIndex(x => x.date === r.from);
    const older = single && at >= 0 ? days[at + 1] : null, newer = single && at > 0 ? days[at - 1] : null;
    // The title is the place: "A to B", or "A day out in A" if it all happened in one place. A trip is named
    // after its one county (or province) if every list was in it ("A trip in Suffolk"), else its country
    const countries = [...new Set(r.stops.map(s => s.state.slice(0, 2)).filter(Boolean))];
    const first = r.stops[0], last = r.stops[r.stops.length - 1];
    const area = single ? null : tripArea_(r.stops), year = wholeYear_(r.from, r.to);
    const where = year ? year + ' in birds' : !single ? 'A trip in ' + (area ? area.county || stateName(area.state) : countries.map(cc => countryInSentence_(cc, countryName(cc))).join(' and '))
      : placeOf(first) === placeOf(last) ? 'A day out in ' + placeOf(first) : placeOf(first) + ' to ' + placeOf(last);
    // Under it: the states or provinces (up to four) and the country, for a trip as for a day; across
    // several countries just the countries (up to six), as states from all over read as a jumble
    const regions = countries.length > 1 ? [] : [...new Set(r.stops.map(s => s.state).filter(s => s.length > 2))].slice(0, 4).map(stateName);
    const whereLine = regions.join(', ') + (regions.length ? ', ' : '') + countries.slice(0, countries.length > 6 ? 5 : 6).map(countryName).join(', ') +
      (countries.length > 6 ? ' and ' + num(countries.length - 5) + ' more' : '');
    const story = dayStory && dayStory.key === r.from + '|' + r.to ? dayStory.html : '';
    const stat = (n, label, of, kind) => '<div class="stat kind-' + kind + '"><span class="n">' + n + '</span><span class="label">' + esc(label) + '</span>' + (of ? '<span class="of">' + esc(of) + '</span>' : '') + '</div>';
    const birdName = i => checklist.species[i].common;

    // Highlights: a few things worth knowing, in words
    const cards = [];
    if (h.best !== null) cards.push(['place', 'Best stop', shortLoc(r.stops[h.best].loc) + ' · ' + num(r.stops[h.best].species.length) + ' species', h.best]);
    if (h.firstLifer) {
      const s = r.stops[h.firstLifer.stop];
      cards.push(['lifer', t.lifers > 1 ? 'First lifer' : 'Lifer', birdName(h.firstLifer.i) + ' · ' + shortLoc(s.loc) + (s.time !== null ? ', ' + hhmm(s.time) : ''), h.firstLifer.stop]);
    }
    if (h.bestDay) cards.push(['time', 'Best day', shortDay(h.bestDay.date) + ' · ' + num(h.bestDay.species) + ' species']);
    else if (h.start !== null) cards.push(['time', 'In the field', hhmm(h.start) + ' to ' + hhmm(h.end) + (t.fieldMinutes ? ' · ' + minsText(t.fieldMinutes) + ' of checklists' : '')]);

    // Every bird, as its sticker, by family (in checklist order); lifers ringed in gold
    const families = new Map();
    r.species.slice().sort((a, b) => a.i - b.i).forEach(x => {
      const sp = checklist.species[x.i];
      if (!families.has(sp.family)) families.set(sp.family, { name: sp.familyEn || sp.family, latin: sp.family, birds: [] });
      families.get(sp.family).birds.push(x);
    });
    const wall = [...families.values()].map(f => '<section class="day-family' + (f.birds.some(x => x.lifer) ? ' has-lifer' : '') + '"><h4>' + esc(f.name) + '</h4><ul>' + f.birds.map(x => {
      const sp = checklist.species[x.i];
      return '<li' + (x.lifer ? ' class="lifer"' : '') + ' data-stops="' + x.stops.join(' ') + '">' + birdButton(sp.sci, birdIcon(sp.sci, sp.family, sp.order, 64) +
        '<span class="day-bird-name">' + esc(sp.common) + localNameHtml(sp.i) + '</span>' + (x.lifer ? '<span class="visually-hidden"> (lifer)</span>' : '')) + '</li>';
    }).join('') + '</ul></section>').join('');

    box.innerHTML =
      '<div class="day-head"><div><p class="day-when">' + esc(rangeText(r.from, r.to)) + (whereLine ? ' · ' + esc(whereLine) : '') + '</p>' +
        '<h3 class="day-title">' + esc(where) + '</h3></div>' +
        (single ? '<div class="day-nav">' +
          (older ? '<button type="button" class="button small" data-go="' + older.date + '" aria-label="Previous day out, ' + esc(shortDay(older.date)) + '">‹ ' + esc(shortDay(older.date).replace(/ \d{4}$/, '')) + '</button>' : '') +
          (newer ? '<button type="button" class="button small" data-go="' + newer.date + '" aria-label="Next day out, ' + esc(shortDay(newer.date)) + '">' + esc(shortDay(newer.date).replace(/ \d{4}$/, '')) + ' ›</button>' : '') + '</div>' : '') + '</div>' +
      '<div class="stats day-stats">' +
        stat(num(t.species), 'Species', '', 'species') +
        stat(num(t.lifers), t.lifers === 1 ? 'Lifer' : 'Lifers', t.lifers ? 'ringed in gold below' : '', 'lifer') +
        stat(num(t.stops), t.stops === 1 ? 'Stop' : 'Stops', [t.lists > t.stops ? 'from ' + num(t.lists) + ' checklists' : '', t.days > 1 ? 'over ' + t.days + ' days' : ''].filter(Boolean).join(' '), 'place') +
        stat(kmText(t.kmTravelled), 'Distance travelled', distanceNote(t), 'place') + '</div>' +
      '<div class="day-actions"><button type="button" class="button small" data-day-act="story">Write it up</button>' +
        '<button type="button" class="button small share-button" data-day-act="image">' + SHARE_ICON + 'Share trip</button></div>' +
      '<div class="day-story-box">' + story + '</div>' +
      // On wide screens the route stays in view beside the birds as they scroll (styles.css)
      '<div class="day-split"><figure class="day-route"><figcaption>The route <span class="day-base" role="group" aria-label="Under the route">' +
        ['map', 'satellite'].map(b => '<button type="button" class="text-button" data-base="' + b + '" aria-pressed="' + (dayBase === b) + '">' + (b === 'map' ? 'Map' : 'Satellite') + '</button>').join('') +
        '</span></figcaption><div id="day-map" class="day-map"></div>' +
        '<p class="map-hint">Stops are numbered in the order you visited them and joined by straight lines (eBird\'s export has no GPS tracks). ' +
        'Click a stop for its list' + (t.untimed ? '; ' + num(t.untimed) + ' list' + (t.untimed === 1 ? ' has' : 's have') + ' no start time, so ' + (t.untimed === 1 ? 'it comes' : 'they come') + ' last in ' + (t.days > 1 ? 'their day' : 'the day') : '') + '.</p></figure>' +
      '<div class="day-birds"><div class="day-highlights">' + cards.map(([tone, label, text, stop]) =>
        '<div class="day-card kind-' + tone + '"><span class="label">' + esc(label) + '</span>' +
        (stop !== undefined ? '<button type="button" class="text-button" data-stop="' + stop + '">' + esc(text) + '</button>' : '<span>' + esc(text) + '</span>') + '</div>').join('') + '</div>' +
      '<div class="day-sub-row"><h4 class="day-sub">Everything you saw <span>' + (t.lifers ? 'Lifers have a gold ring. ' : '') + 'Click a bird for its fact file.</span></h4>' +
        // All birds, or just the lifers (the same switch as the stickers' at the top of the page)
        (t.lifers ? '<div class="mode-switch day-wall-switch" role="radiogroup" aria-label="Show in the sticker wall" data-mode="' + (wallMode === 'lifers' ? 'lifers' : 'all') + '">' +
          '<button type="button" role="radio" data-mode="lifers" aria-checked="' + (wallMode === 'lifers') + '" tabindex="' + (wallMode === 'lifers' ? 0 : -1) + '">Lifers (' + num(t.lifers) + ')</button>' +
          '<button type="button" role="radio" data-mode="all" aria-checked="' + (wallMode !== 'lifers') + '" tabindex="' + (wallMode !== 'lifers' ? 0 : -1) + '">All birds (' + num(t.species) + ')</button></div>' : '') +
      '</div>' +
      '<div class="day-wall' + (t.lifers && wallMode === 'lifers' ? ' lifers-only' : '') + '" id="day-wall">' + wall + '</div></div></div>' +
      // And again at the end, once you've seen it all: the same card, from a bigger button
      '<div class="day-share-end"><button type="button" class="button primary share-button" data-day-act="image">' + SHARE_ICON + 'Share this ' +
        (single ? 'day' : 'trip') + '</button><p>A card for your phone, or a poster to print.</p></div>';
    drawDayMap(r).catch(e => console.error('Trip generator: the map could not be drawn', e));
    redrawTrail();
  }

  $('#day-report').addEventListener('click', e => {
    const go = e.target.closest('[data-go]');
    if (go) { showDayOut(go.dataset.go, go.dataset.go); return; }
    const stop = e.target.closest('[data-stop]');
    if (stop && dayMarkers[Number(stop.dataset.stop)]) {
      const m = dayMarkers[Number(stop.dataset.stop)];
      $('#day-map').scrollIntoView({ behavior: 'smooth', block: 'center' });
      dayMap.setView(m.getLatLng(), Math.max(dayMap.getZoom(), 11), { animate: false });   // still, so the popup can move the map to fit
      m.openPopup();
      return;
    }
    const base = e.target.closest('[data-base]');
    if (base) { setDayBase(base.dataset.base); return; }
    const mode = e.target.closest('.day-wall-switch button[data-mode]');
    if (mode) { setWallMode(mode.dataset.mode); return; }
    const act = e.target.closest('[data-day-act]');
    if (act && act.dataset.dayAct === 'story') writeDayStory(act);
    if (act && act.dataset.dayAct === 'image') saveDayImage(act);
  });

  /** The sticker wall: every bird, or just the lifers (kept as you move between days). */
  function setWallMode(mode) {
    wallMode = mode;
    const sw = $('#day-report .day-wall-switch'), wall = $('#day-wall');
    if (!sw || !wall) return;
    sw.dataset.mode = mode;
    sw.querySelectorAll('button').forEach(b => { b.setAttribute('aria-checked', String(b.dataset.mode === mode)); b.tabIndex = b.dataset.mode === mode ? 0 : -1; });
    wall.classList.toggle('lifers-only', mode === 'lifers');
    redrawTrail();
  }
  $('#day-report').addEventListener('keydown', e => {
    if (!e.target.closest('.day-wall-switch') || !['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'].includes(e.key)) return;
    e.preventDefault();
    setWallMode(wallMode === 'all' ? 'lifers' : 'all');
    $('#day-report .day-wall-switch [data-mode="' + wallMode + '"]').focus();
  });

  /** One stop's popup: when, how, what it added, and its checklist on eBird. */
  function stopPopup(r, s, n) {
    // A visit can be several lists at one place (Merlin saves each bird as its own): their time span and how many
    const how = [s.lists > 1 ? s.lists + ' checklists' : s.protocol, s.minutes ? minsText(s.minutes) : '', s.km !== null ? kmText(s.km) + (s.byCar ? ' (by car)' : '') : ''].filter(Boolean).join(', ');
    const MAX = 10, added = s.added.map(i => checklist.species[i].common);
    const when = s.time === null ? 'No start time' : hhmm(s.time) + (s.lists > 1 && s.endTime > s.time ? '–' + hhmm(s.endTime) : '');
    const real = s.subs.filter(x => /^S\d+$/.test(x));       // real eBird checklists (the sample's are made up)
    return '<div class="pin-popup"><strong>' + (n + 1) + '. ' + esc(tidyLoc(s.loc)) + '</strong>' +
      '<p>' + when + (r.totals.days > 1 ? ' · ' + esc(shortDay(s.date)) : '') + (how ? ' · ' + esc(how) : '') + '</p>' +
      '<p>' + num(s.species.length) + ' species' + (n ? ', ' + num(s.added.length) + ' new' : '') + (s.lifers.length ? ', ' + num(s.lifers.length) + ' lifer' + (s.lifers.length === 1 ? '' : 's') : '') + '</p>' +
      (n && added.length ? '<p class="day-pop-new">New here: ' + esc(added.slice(0, MAX).join(', ')) + (added.length > MAX ? ' and ' + num(added.length - MAX) + ' more' : '') + '</p>' : '') +
      (real.length === 1 ? '<p class="pin-links"><a href="https://ebird.org/checklist/' + encodeURIComponent(real[0]) + '" target="_blank" rel="noopener">The checklist on eBird</a></p>'
        : real.length ? '<p class="pin-links">The checklists on eBird: ' + real.map((x, k) => '<a href="https://ebird.org/checklist/' + encodeURIComponent(x) + '" target="_blank" rel="noopener">' + (k + 1) + '</a>').join(' · ') + '</p>' : '') + '</div>';
  }

  // What's under the route: a topographic map or satellite pictures, both from Esri, free to show with their
  // credits. (CARTO's street map, tried first, now needs a key.) The browser asks Esri for the area on screen.
  const DAY_BASES = {
    map: { url: 'https://server.arcgisonline.com/ArcGIS/rest/services/World_Topo_Map/MapServer/tile/{z}/{y}/{x}',
      credit: 'Map © <a href="https://www.esri.com/">Esri</a> and its partners, OpenStreetMap contributors and the GIS User Community' },
    satellite: { url: 'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}',
      credit: 'Imagery © <a href="https://www.esri.com/">Esri</a>, Maxar, Earthstar Geographics and the GIS User Community' },
  };
  let dayBase = 'map', dayTiles = null;
  try { if (localStorage.getItem('lifelist.dayBase') === 'satellite') dayBase = 'satellite'; } catch (e) { /* storage blocked: the street map */ }
  function setDayBase(name) {
    dayBase = name;
    try { localStorage.setItem('lifelist.dayBase', name); } catch (e) { /* not remembered */ }
    document.querySelectorAll('[data-base]').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.base === name)));
    if (!dayMap || !dayTiles) return;
    // A new layer rather than setUrl: Leaflet's redraw after setUrl asks for tiles at the map's exact zoom
    // (8.25, with our quarter-step zooms), which the server doesn't have, so the map came back blank
    const map = dayMap;
    dayTiles.remove();
    dayTiles = addDayTiles(map, () => {});
  }

  /** The street map or satellite tiles under the route (onFail: what to draw if they won't load). */
  function addDayTiles(map, onFail) {
    const base = DAY_BASES[dayBase] || DAY_BASES.map;
    let failures = 0;
    return L.tileLayer(base.url, { attribution: base.credit, maxZoom: 18 })
      .on('tileerror', () => { if (++failures >= 4) onFail(); })
      .addTo(map).bringToBack();
  }

    /** The route: each stop numbered, sized by its species, joined in order, over a street map or satellite pictures. */
  let dayMapRun = 0;                         // goes up with each drawing, so a slower, older one stops itself
  async function drawDayMap(r) {
    const run = ++dayMapRun;
    if (dayMap) { dayMap.remove(); dayMap = null; }
    if (!window.L || !$('#day-map')) return;
    // Everything the map needs first (the world, and the states of the countries visited), then draw it in one go
    const countries = [...new Set(r.stops.map(s => s.state.slice(0, 2)).filter(Boolean))];
    const [world, files] = await Promise.all([loadWorld().catch(() => null), Promise.all(countries.map(cc => regionFile(cc)))]);
    if (run !== dayMapRun || !$('#day-map')) return;
    const map = L.map('day-map', { minZoom: 1, maxZoom: 18, zoomSnap: 0.25, scrollWheelZoom: false });
    if (window.ResizeObserver) {                        // follows its box's size; stops once this map is replaced or cleared
      const watch = new ResizeObserver(() => { if (dayMap === map) map.invalidateSize(); else watch.disconnect(); });
      watch.observe($('#day-map'));
    }
    map.attributionControl.setPrefix(false);
    dayMap = map;
    // Leaflet needs a view before anything is drawn on it: the stops, with a margin
    const placed = r.stops.map((s, n) => ({ s, n })).filter(x => x.s.lat !== null && x.s.lng !== null);
    const pts = placed.map(x => [x.s.lat, x.s.lng]);
    if (pts.length) map.fitBounds(L.latLngBounds(pts), { padding: [28, 28], maxZoom: 13 });
    else map.setView([20, 10], 1.25);
    wheelWhenWanted(map);
    map.createPane('daystops').style.zIndex = 450;
    // Underneath: a street map or satellite pictures (your choice, remembered); the outlines if they can't load
    let outlined = false;
    const outlines = () => {
      if (outlined || dayMap !== map) return;
      outlined = true;
      if (world) L.geoJSON(world, { interactive: false, style: () => ({ color: css('--rule'), weight: 0.6, fillColor: css('--paper'), fillOpacity: 1 }) }).addTo(map).bringToBack();
      files.forEach(file => {
        if (!file) return;
        const tops = Object.values(file.regions).filter(x => !x.in && x.polys && x.polys.length);
        L.geoJSON({ type: 'FeatureCollection', features: tops.map(x => ({ type: 'Feature', properties: {}, geometry: { type: 'MultiPolygon', coordinates: x.polys } })) },
          { interactive: false, style: () => ({ color: css('--rule'), weight: 0.8, fill: false }) }).addTo(map);
      });
    };
    dayTiles = addDayTiles(map, outlines);
    const most = Math.max(1, ...r.stops.map(s => s.species.length));
    if (placed.length > 1) L.polyline(placed.map(x => [x.s.lat, x.s.lng]), { color: css('--trail'), weight: 2, opacity: 0.8, dashArray: '5 6', interactive: false }).addTo(map);
    dayMarkers = [];
    placed.forEach(({ s, n }) => {
      const size = 22 + 12 * Math.sqrt(s.species.length / most);           // a bigger pin for more species
      const m = L.marker([s.lat, s.lng], { pane: 'daystops', keyboard: true, title: (n + 1) + '. ' + tidyLoc(s.loc),
        icon: pinIcon(size, css('--rust'), s.lifers.length ? '#c9a227' : '#fff', n + 1, s.lifers.length ? 2.6 : 1.6) });
      m.bindTooltip(esc((n + 1) + '. ' + tidyLoc(s.loc)) + ' · ' + num(s.species.length) + ' species', { direction: 'top' });
      m.bindPopup(() => stopPopup(r, s, n), { maxWidth: 280 });
      // While a stop's popup is open, its birds stand out in the sticker wall
      m.on('popupopen', () => markWall(n));
      m.on('popupclose', () => markWall(null));
      m.addTo(map);
      dayMarkers[n] = m;
    });
  }
  function markWall(n) {
    const wall = $('#day-wall');
    if (!wall) return;
    wall.classList.toggle('filtered', n !== null);
    wall.querySelectorAll('li[data-stops]').forEach(li => li.classList.toggle('on', n !== null && li.dataset.stops.split(' ').includes(String(n))));
  }

  /** The summary the write-up is made from: only these go to Lyrebird (and on to an AI model). */
  function dayOutline(r) {
    const single = r.from === r.to, birds = r.species.map(x => checklist.species[x.i]);
    // The places, as specific as the title: a day's stops; a trip's one area if it had one, else its states; then the country
    const area = single ? null : tripArea_(r.stops), countries = [...new Set(r.stops.map(s => s.state.slice(0, 2)).filter(Boolean))];
    const places = [...new Set((single ? r.stops.map(placeOf) : area ? [area.county || stateName(area.state)]
      : r.stops.map(s => (s.state.length > 2 ? stateName(s.state) : ''))).concat(single ? [] : countries.map(countryName)))].filter(Boolean).slice(0, 8);
    return {
      when: rangeText(r.from, r.to).slice(0, 60), places: places.map(p => p.slice(0, 80)),
      species: r.totals.species, stops: r.totals.stops, days: r.totals.days, liferCount: r.totals.lifers,
      lifers: r.species.filter(x => x.lifer).slice(0, 20).map(x => checklist.species[x.i].common),
      birds: birds.filter(sp => THREATENED_.test(sp.iucn || '')).slice(0, 12).map(sp => sp.common),
      kmOnFoot: r.totals.kmOnFoot, kmBetween: Math.round(r.totals.kmBetween), kmTravelled: Math.round(r.totals.kmTravelled),   // Lyrebird rounds them as a person would
      best: r.highlights.best !== null ? { place: tidyLoc(r.stops[r.highlights.best].loc).slice(0, 80), species: r.stops[r.highlights.best].species.length } : null,
    };
  }

  /** Asks Lyrebird for a write-up of a trip; remembers it for the page (dayStory) and returns it. Throws if it can't. */
  async function aiStory(r) {
    const reply = await askLyrebird({ action: 'story', outing: dayOutline(r) });
    if (!reply || !reply.ok) throw new Error((reply && reply.message) || 'no answer');
    if (reply.status !== 'story') throw new Error(reply.reason || 'the write-up couldn\'t be used');
    dayStory = { key: r.from + '|' + r.to, text: reply.story, html: '<blockquote class="day-story">' + esc(reply.story) + '</blockquote>' +
      '<p class="ai-note">Written by an AI model' + (reply.backup ? ' (the backup one)' : '') + ' from a short summary of this ' + (r.totals.days > 1 ? 'trip' : 'day') +
      ' (dates, places, totals and lifers; never your checklists), and checked to use only its numbers and names. Worth a read before you share it.</p>' };
    return reply.story;
  }

  async function writeDayStory(btn) {
    const r = dayData, box = $('#day-report .day-story-box');
    btn.disabled = true;
    box.innerHTML = '<p class="working">Writing it up…</p>' + skeleton('text', 3);
    try {
      await aiStory(r);
      if (dayData !== r) return;                      // another day was picked meanwhile
      box.innerHTML = dayStory.html;
    } catch (e) {
      if (dayData === r) box.innerHTML = '<p class="ai-note">Sorry, it couldn\'t be written just now (' + esc(e.message) + ').</p>';
    } finally {
      btn.disabled = false;
      redrawTrail();
    }
  }

  // ---------- The trip as a picture, to share or save: drawn on a canvas, in the site's own style ----------
  // cors: for a picture from the stickers' CDN (it allows it), so the canvas can still be saved
  const loadImage = (src, cors) => new Promise(ok => { const im = new Image(); if (cors) im.crossOrigin = 'anonymous'; im.onload = () => ok(im); im.onerror = () => ok(null); im.src = src; });

  /** Text wrapped to a width, at most `lines` lines (the last one ending "…" if it had to be cut). */
  function wrapText(c, text, width, lines) {
    const words = String(text).split(/\s+/), out = [];
    let line = '';
    words.forEach(w => {
      const next = line ? line + ' ' + w : w;
      if (c.measureText(next).width > width && line) { out.push(line); line = w; } else line = next;
    });
    if (line) out.push(line);
    if (out.length > lines) { out.length = lines; out[lines - 1] = out[lines - 1].replace(/\s*\S*$/, '') + '…'; }
    return out;
  }

  // ---------- The preview: the card as it will be saved, then Download, or Share on a phone ----------
  let shareCard = null;                      // { blob, name, title, url } being previewed
  function showSharePreview(blob, name, title, heading) {
    if (shareCard) URL.revokeObjectURL(shareCard.url);
    shareCard = { blob, name, title, url: URL.createObjectURL(blob) };
    $('#share-title').textContent = heading;
    $('#share-img').src = shareCard.url;
    $('#share-img').alt = 'The card: ' + title;
    // Share… only where the browser can hand a picture to the phone's share sheet (Messages, WhatsApp, Instagram…)
    const file = window.File ? new File([blob], name, { type: 'image/png' }) : null;
    $('#share-send').hidden = !(file && navigator.canShare && navigator.canShare({ files: [file] }));
    const dlg = $('#share-preview');
    if (!dlg.open) dlg.showModal();
    $('#share-download').focus();
  }
  /** The picture to save or share: the preview itself for the phone card; a poster drawn again at print size. */
  async function finalCanvas() {
    if (!shareEdit) return null;
    if (shareEdit.format !== 'poster') return drawCard(shareEdit, 'preview');
    $('#share-busy').textContent = 'Drawing your poster at print size…';
    try { return await drawCard(shareEdit, 'full'); } finally { $('#share-busy').textContent = ''; }
  }
  const cardFileName = ext => (shareCard ? shareCard.name : 'day-out.png').replace(/\.png$/, '') + (shareEdit && shareEdit.format === 'poster' ? '-poster-' + shareEdit.paper : '') + '.' + ext;
  function saveBlob(blob, name) {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = name;
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 4000);
  }
  async function withButton(btn, job) {
    btn.disabled = true;
    try { await job(); } catch (e) { $('#share-busy').textContent = 'Sorry, it couldn\'t be made (' + e.message + ').'; } finally { btn.disabled = false; }
  }
  $('#share-download').addEventListener('click', e => withButton(e.currentTarget, async () => {
    const c = await finalCanvas();
    if (c) saveBlob(await canvasBlob(c), cardFileName('png'));
  }));
  // PDF: the picture on a page of exactly its size (A-paper for a poster). jsPDF is fetched the first time it's needed
  let pdfLoading = null;
  const loadPdf = () => (pdfLoading = pdfLoading || new Promise((ok, fail) => {
    const sc = document.createElement('script');
    sc.src = 'https://cdnjs.cloudflare.com/ajax/libs/jspdf/2.5.1/jspdf.umd.min.js';
    sc.onload = () => (window.jspdf ? ok(window.jspdf.jsPDF) : fail(new Error('the PDF maker didn\'t load')));
    sc.onerror = () => { pdfLoading = null; fail(new Error('the PDF maker couldn\'t be fetched')); };
    document.head.appendChild(sc);
  }));
  $('#share-pdf').addEventListener('click', e => withButton(e.currentTarget, async () => {
    const [JsPDF, c] = await Promise.all([loadPdf(), finalCanvas()]);
    if (!c) return;
    const poster = shareEdit.format === 'poster', size = poster ? PAPER[shareEdit.paper].mm : [c.width * 0.75, c.height * 0.75];
    const pdf = new JsPDF({ orientation: 'portrait', unit: poster ? 'mm' : 'pt', format: size });
    pdf.addImage(c.toDataURL('image/jpeg', 0.92), 'JPEG', 0, 0, size[0], size[1]);
    saveBlob(pdf.output('blob'), cardFileName('pdf'));
  }));
  $('#share-send').addEventListener('click', e => withButton(e.currentTarget, async () => {
    const c = await finalCanvas();
    if (!c) return;
    try { await navigator.share({ files: [new File([await canvasBlob(c)], cardFileName('png'), { type: 'image/png' })], title: shareEdit.title }); }
    catch (err) { /* closed the share sheet, or it couldn't share: the preview stays open */ }
  }));
  $('#share-close').addEventListener('click', () => $('#share-preview').close());
  $('#share-preview').addEventListener('click', e => { if (e.target === e.currentTarget) e.currentTarget.close(); });   // a click outside the card
  $('#share-preview').addEventListener('close', () => {
    clearTimeout(shareTimer); shareDrawing++; shareEdit = null;
    if (shareCard) { URL.revokeObjectURL(shareCard.url); shareCard = null; }
    $('#share-img').removeAttribute('src');
    const btn = shareOpener && document.contains(shareOpener) ? shareOpener : $('#day-report [data-day-act="image"]');
    if (btn) btn.focus({ preventScroll: true });
  });

  /**
   * The outline behind a card's collage: the smallest area that holds the whole trip (its county, else its
   * state or province, else its country or countries), drawn pale so the birds stay clear, with the stops.
   */
  async function cardArea(r) {
    const countries = [...new Set(r.stops.map(s => s.state.slice(0, 2)).filter(Boolean))];
    const states = [...new Set(r.stops.map(s => s.state))];
    let polys = [];
    const regionPolys = async code => {
      const file = await regionFile(code.slice(0, 2)), hit = file && fileRegionFor(file, code);
      return hit ? hit[1].polys || [] : [];
    };
    const area = tripArea_(r.stops);
    if (area && area.county) {                         // the county, by its eBird code (matched by name)
      const c = ((exploreRegions && exploreRegions.counties[area.state]) || []).find(x => tidyName(x[1]) === tidyName(area.county));
      if (c) polys = await regionPolys(c[0]);
    }
    if (!polys.length && states.length === 1 && states[0].length > 2) polys = await regionPolys(states[0]);
    if (!polys.length) {
      const world = await loadWorld().catch(() => null);
      ((world && world.features) || []).forEach(f => { if (countries.includes(countryCode_(f.properties))) polys.push(...polysOf(f.geometry)); });
    }
    // Only the parts near the stops, so a country's far-off islands or territories don't shrink the rest
    const pts = r.stops.filter(s => s.lat !== null && s.lng !== null);
    if (pts.length && polys.length > 1) {
      const la = pts.map(s => s.lat), lo = pts.map(s => s.lng);
      const padY = Math.max(2, (Math.max(...la) - Math.min(...la)) * 0.6), padX = Math.max(2, (Math.max(...lo) - Math.min(...lo)) * 0.6);
      const box = [Math.min(...lo) - padX, Math.min(...la) - padY, Math.max(...lo) + padX, Math.max(...la) + padY];
      const near = polys.filter(p => { const a = areaOf_([p]); return a.maxX >= box[0] && a.minX <= box[2] && a.maxY >= box[1] && a.minY <= box[3]; });
      if (near.length) polys = near;
    }
    return { polys, pts };
  }
  async function drawCardArea(g, r, x, y, w, h, strong) {
    const { polys, pts } = await cardArea(r).catch(() => ({ polys: [], pts: [] }));
    if (!polys.length) return;
    const a = areaOf_(polys);
    const k = Math.cos(((a.minY + a.maxY) / 2) * Math.PI / 180);            // so the shape isn't stretched east to west
    const scale = Math.min((w * 0.92) / ((a.maxX - a.minX) * k || 1), (h * 0.92) / ((a.maxY - a.minY) || 1));
    const ox = x + (w - (a.maxX - a.minX) * k * scale) / 2, oy = y + (h - (a.maxY - a.minY) * scale) / 2;
    const P = (lat, lng) => [ox + (lng - a.minX) * k * scale, oy + (a.maxY - lat) * scale];
    g.save();
    // The area: a warm grey (from the page's ink), with a faint edge so the coast reads as a shape
    g.beginPath();
    polys.forEach(poly => poly.forEach(ring => ring.forEach(([lng, lat], i) => { const [px, py] = P(lat, lng); if (i) g.lineTo(px, py); else g.moveTo(px, py); })));
    g.globalAlpha = strong ? 0.34 : 0.28;                  // a little stronger in print colours
    g.fillStyle = g.landColour || '#6f6a60';
    g.fill('evenodd');
    g.globalAlpha = strong ? 0.5 : 0.35;
    g.strokeStyle = g.landColour || '#6f6a60';
    g.lineWidth = 1.5;
    g.lineJoin = 'round';
    g.stroke();
    // The stops as map pins (the same teardrop as on the maps), tip on the spot. Stops closer together than a
    // pin's width share one pin (a little bigger for more), so a busy town is one clear pin, not a pile
    const SPACE = 16, groups = [];
    pts.forEach(s => {
      const [px, py] = P(s.lat, s.lng);
      const near = groups.find(c => Math.hypot(c.x - px, c.y - py) < SPACE);
      if (near) { near.n++; near.x += (px - near.x) / near.n; near.y += (py - near.y) / near.n; } else groups.push({ x: px, y: py, n: 1 });
    });
    const pin = new Path2D(PIN_PATH);
    g.globalAlpha = strong ? 0.72 : 0.6;
    g.fillStyle = g.pinColour || css('--rust');
    g.strokeStyle = '#fff';
    groups.forEach(c => {
      const pw = Math.min(26, 16 + 4 * Math.sqrt(c.n - 1)), k2 = pw / 24;
      g.save();
      g.translate(c.x - 12 * k2, c.y - 31.5 * k2);
      g.scale(k2, k2);
      g.lineWidth = 1.6 / k2;                              // the same white edge at any size
      g.fill(pin);
      g.stroke(pin);
      g.restore();
    });
    g.restore();
  }

  // ---------- The card: a phone version (1080 × 1350) or a poster (A-paper shaped), drawn on a canvas ----------
  // Paper sizes for the poster, and the width each is drawn at: 300 dpi for A4, a little less for A3 and A2 so the
  // picture stays inside what phones' browsers allow (about 16.7 million pixels)
  const PAPER = { A4: { mm: [210, 297], px: 2480 }, A3: { mm: [297, 420], px: 2894 }, A2: { mm: [420, 594], px: 3386 } };
  const paperPixels = p => { const w = PAPER[p].px; return [w, Math.round(w * Math.SQRT2)]; };
  // Poster styles: the same layout, in four looks (colours, fonts, border). Field guide is the site's own.
  // colours override the page's CSS colours by name; land is the map's grey; disc is the paper behind each sticker.
  const POSTER_STYLES = {
    field: { name: 'Field guide', border: 'double' },
    modern: { name: 'Modern', border: 'single', upperTitle: true, titleWeight: 700, titleFont: 'sans', serif: "'Source Sans 3', system-ui, sans-serif", land: '#8f8f8b', disc: 'rgba(240, 240, 237, 0.75)',
      colours: { '--paper': '#ffffff', '--card': '#ffffff', '--ink': '#1d1d1b', '--ink-soft': '#5c5c58', '--rule': '#1d1d1b', '--green': '#1d1d1b', '--green-soft': '#1d1d1b', '--rust': '#c0392b', '--trail': '#c0392b' } },
    vintage: { name: 'Vintage plate', border: 'ornate', serif: "'Cormorant Garamond', Georgia, serif", font: 'Cormorant Garamond', land: '#8a6a42', disc: 'rgba(241, 230, 204, 0.6)',
      colours: { '--paper': '#e6d8b8', '--card': '#f1e6cc', '--ink': '#3b2a1a', '--ink-soft': '#6b5236', '--rule': '#8a6a42', '--green': '#4a2f17', '--green-soft': '#6b4a2a', '--rust': '#8b3a1e', '--trail': '#8b3a1e' } },
    forest: { name: 'Forest', border: 'double', dark: true, land: '#a9c2b2', disc: 'rgba(244, 238, 225, 0.94)',
      colours: { '--paper': '#0c2219', '--card': '#123026', '--ink': '#f1ead8', '--ink-soft': '#c9bfa6', '--rule': '#5b7a68', '--green': '#e9d9a6', '--green-soft': '#a9c2b2', '--rust': '#e0a37c', '--trail': '#e0a37c' } },
  };
  /** A style's own font, fetched from Google Fonts the first time it's used (the site's two fonts are always there). */
  const styleFonts = new Map();
  function loadStyleFont(style) {
    if (!style.font) return Promise.resolve();
    if (!styleFonts.has(style.font)) {
      const link = document.createElement('link');
      link.rel = 'stylesheet';
      link.href = 'https://fonts.googleapis.com/css2?family=' + style.font.replace(/ /g, '+') + ':ital,wght@0,500;0,600;0,700;1,500&display=swap';
      document.head.appendChild(link);
      styleFonts.set(style.font, new Promise(ok => { link.onload = ok; link.onerror = ok; })
        .then(() => Promise.all(['600 60px', 'italic 500 27px', '500 24px'].map(f => document.fonts.load(f + " '" + style.font + "'").catch(() => {})))));
    }
    return styleFonts.get(style.font);
  }

  // The options each format starts with (all of them can be changed in the preview)
  const CARD_DEFAULTS = {
    // names: true (every bird), false (none), or 'auto' (where they fit: the phone card as it always was)
    phone: { families: false, names: 'auto', circles: true, highlights: false, print: false, map: 'behind' },
    poster: { families: true, names: true, circles: true, highlights: true, print: true, map: 'inset' },
  };

  /** A trip's highlights in words, as on the page: [label, text] pairs. */
  function highlightItems(r) {
    const h = r.highlights, t = r.totals, out = [];
    if (h.best !== null) out.push(['Best stop', shortLoc(r.stops[h.best].loc) + ' · ' + num(r.stops[h.best].species.length) + ' species']);
    if (h.firstLifer) out.push([t.lifers > 1 ? 'First lifer' : 'Lifer', checklist.species[h.firstLifer.i].common]);
    if (h.bestDay) out.push(['Best day', shortDay(h.bestDay.date) + ' · ' + num(h.bestDay.species) + ' species']);
    else if (h.start !== null) out.push(['In the field', hhmm(h.start) + ' to ' + hhmm(h.end)]);
    return out;
  }

  /** The card's border: the site's double rule, a single fine line, or a double rule with corner ornaments. */
  function drawFrame(g, W, H, M, kind, col) {
    const box = d => [M - d, M - d, W - 2 * (M - d), H - 2 * (M - d)];
    g.save();
    g.strokeStyle = col('--rule');
    if (kind === 'single') {
      g.lineWidth = 1.5; g.strokeRect(...box(28));
    } else {
      g.lineWidth = 2; g.strokeRect(...box(24)); g.strokeRect(...box(32));
      if (kind === 'ornate') {
        // A fine third line inside, and a small diamond in each corner between the rules
        g.lineWidth = 0.8; g.strokeRect(...box(18));
        g.fillStyle = col('--rule');
        [[M - 28, M - 28], [W - M + 28, M - 28], [M - 28, H - M + 28], [W - M + 28, H - M + 28]].forEach(([x, y]) => {
          g.beginPath(); g.moveTo(x, y - 9); g.lineTo(x + 9, y); g.lineTo(x, y + 9); g.lineTo(x - 9, y); g.closePath(); g.fill();
          g.beginPath(); g.arc(x, y, 3.2, 0, 2 * Math.PI); g.fillStyle = col('--card'); g.fill(); g.fillStyle = col('--rule');
        });
      }
    }
    g.restore();
  }

  /** A small five-pointed gold star, edged in white so it shows on any background (a lifer, when there are no circles). */
  function drawStar(g, x, y, r) {
    g.save();
    g.beginPath();
    for (let k = 0; k < 10; k++) {
      const a = -Math.PI / 2 + k * Math.PI / 5, rr = k % 2 ? r * 0.45 : r;
      g.lineTo(x + rr * Math.cos(a), y + rr * Math.sin(a));
    }
    g.closePath();
    g.fillStyle = '#c9a227'; g.fill();
    g.lineWidth = Math.max(1, r * 0.16); g.strokeStyle = '#fff'; g.lineJoin = 'round'; g.stroke();
    g.restore();
  }

  /**
   * One bird on the card: its sticker in a paper disc (balanced and fitted, as on the page), gold-ringed if a lifer.
   * circles false: no disc and no ring, just the bird on the paper (its sticker has a see-through background),
   * a little bigger since it no longer has to fit inside a circle.
   */
  function drawSticker(g, im, lifer, cxm, cym, size, col, circles) {
    if (circles === false) {
      if (im) {
        const b = balanceOf(im), box = size * 0.96, f = containIn(im, box);
        g.drawImage(im, cxm - box / 2 + b.x / b.scale * box + f.x, cym - box / 2 + b.y / b.scale * box + f.y, f.w, f.h);
      }
      if (lifer) drawStar(g, cxm + size * 0.38, cym - size * 0.36, Math.max(6, size * 0.11));   // no ring to show it: a gold star
      return;
    }
    g.save();
    g.beginPath(); g.arc(cxm, cym, size / 2, 0, 2 * Math.PI);
    g.fillStyle = g.discColour || 'rgba(244, 238, 225, 0.5)'; g.fill();   // the paper colour, a little see-through: an outline behind shows
    g.clip();
    if (im) {
      // As on the page: a 64px square box in a 72px circle, the picture whole and in proportion inside it, then balanced
      const b = balanceOf(im), box = size * 64 / 72, inner = box * b.scale, f = containIn(im, inner);
      g.drawImage(im, cxm - inner / 2 + b.x * box + f.x, cym - inner / 2 + b.y * box + f.y, f.w, f.h);
    }
    g.restore();
    g.beginPath(); g.arc(cxm, cym, size / 2 - Math.max(1, size * 0.02), 0, 2 * Math.PI);
    g.lineWidth = lifer ? Math.max(3, size * 0.06) : Math.max(1, size * 0.012);
    g.strokeStyle = lifer ? '#c9a227' : col('--rule'); g.stroke();
  }

  /** The inset map (poster's corner, or the phone's if chosen): the area, the route in order, numbered pins. */
  async function drawInsetMap(g, r, x, y, w, h, col, sans) {
    g.save();
    g.fillStyle = col('--card'); g.fillRect(x, y, w, h);
    g.strokeStyle = col('--rule'); g.lineWidth = 1.5; g.strokeRect(x, y, w, h);
    g.fillStyle = col('--ink-soft'); g.font = '600 15px ' + sans;
    g.fillText('THE ROUTE', x + 14, y + 26);
    const { polys, pts } = await cardArea(r).catch(() => ({ polys: [], pts: [] }));
    if (polys.length) {
      const a = areaOf_(polys), pad = 22, top = 40;
      const k = Math.cos(((a.minY + a.maxY) / 2) * Math.PI / 180);
      const sc = Math.min((w - 2 * pad) / ((a.maxX - a.minX) * k || 1), (h - top - pad) / ((a.maxY - a.minY) || 1));
      const ox = x + (w - (a.maxX - a.minX) * k * sc) / 2, oy = y + top + (h - top - pad - (a.maxY - a.minY) * sc) / 2;
      const P = (lat, lng) => [ox + (lng - a.minX) * k * sc, oy + (a.maxY - lat) * sc];
      g.beginPath();
      polys.forEach(poly => poly.forEach(ring => ring.forEach(([lng, lat], i) => { const [px, py] = P(lat, lng); if (i) g.lineTo(px, py); else g.moveTo(px, py); })));
      g.globalAlpha = 0.24; g.fillStyle = g.landColour || '#6f6a60'; g.fill('evenodd');
      g.globalAlpha = 0.75; g.strokeStyle = g.landColour || '#6f6a60'; g.lineWidth = 1.2; g.lineJoin = 'round'; g.stroke();
      g.globalAlpha = 1;
      // The route, stop to stop, then the pins (numbered while there are few enough to read)
      g.beginPath();
      pts.forEach((s, i) => { const [px, py] = P(s.lat, s.lng); if (i) g.lineTo(px, py); else g.moveTo(px, py); });
      g.setLineDash([5, 5]); g.strokeStyle = col('--trail'); g.lineWidth = 1.8; g.stroke(); g.setLineDash([]);
      const groups = [];
      pts.forEach(s => {
        const [px, py] = P(s.lat, s.lng), n = r.stops.indexOf(s) + 1;
        const near = groups.find(c => Math.hypot(c.x - px, c.y - py) < 14);
        if (near) near.n++; else groups.push({ x: px, y: py, n: 1, first: n });
      });
      const pin = new Path2D(PIN_PATH), numbered = groups.length <= 30;
      groups.forEach(c => {
        const pw = numbered ? 22 : 15, k2 = pw / 24;
        g.save(); g.translate(c.x - 12 * k2, c.y - 31.5 * k2); g.scale(k2, k2);
        g.fillStyle = col('--rust'); g.fill(pin); g.lineWidth = 1.6 / k2; g.strokeStyle = '#fff'; g.stroke(pin);
        if (numbered) { g.fillStyle = '#fff'; g.font = '700 ' + (String(c.first).length > 2 ? 7.5 : 9.5) + 'px ' + sans; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(String(c.first), 12, 13); }
        g.restore();
      });
    }
    g.restore();
  }

  /**
   * Draws the card for a trip on a canvas. opts: { r, title, story, onlyLifers, hidden, order, custom,
   * format: 'phone' | 'poster', paper, families, names, highlights, showStory, print, map: 'behind' | 'inset' | 'none', birdedBy }.
   * quality 'full' draws a poster at print size with the full-size stickers; otherwise a quick preview.
   * The numbers are always the trip's real totals; everything else is the visitor's to change.
   */
  async function drawCard(opts, quality) {
    const r = opts.r, poster = opts.format === 'poster', full = quality === 'full';
    await (document.fonts && document.fonts.ready);
    // Drawn in card units: the phone card is 1080 × 1350; the poster is A-paper shaped (1 : √2), 1240 units wide
    const W = poster ? 1240 : 1080, H = poster ? Math.round(1240 * Math.SQRT2) : 1350, M = poster ? 76 : 56;
    const scale = poster ? (full ? PAPER[opts.paper].px / W : 0.62) : 1;
    const c = document.createElement('canvas');
    c.width = Math.round(W * scale); c.height = Math.round(H * scale);
    const g = c.getContext('2d');
    g.scale(scale, scale);
    // The style (posters only; the phone card is always the site's own look) and its font, if it has one
    const style = poster ? POSTER_STYLES[opts.style] || POSTER_STYLES.field : POSTER_STYLES.field;
    await loadStyleFont(style);
    // Print colours: a touch stronger, so pale rules and small grey text don't fade away on paper (not on a dark style)
    const PRINT = { '--ink-soft': '#4a443a', '--rule': '#a8987a' };
    const col = name => (style.colours && style.colours[name]) || (opts.print && !style.dark && PRINT[name]) || css(name);
    const serif = style.serif || css('--serif'), sans = css('--sans');
    const titleFont = style.titleFont === 'sans' ? sans : serif;
    g.landColour = style.land || '#6f6a60';                    // read by the map drawings
    g.pinColour = col('--rust');
    g.discColour = style.disc || 'rgba(244, 238, 225, 0.5)';  // read by drawSticker
    // A plate: the paper, a card, and the style's border
    g.fillStyle = col('--paper'); g.fillRect(0, 0, W, H);
    g.fillStyle = col('--card'); g.fillRect(M - 24, M - 24, W - 2 * (M - 24), H - 2 * (M - 24));
    drawFrame(g, W, H, M, style.border, col);
    const t = r.totals, single = r.from === r.to, title = opts.title;
    let y = M + 24;
    // Just the dates ("19th March – 22nd April 2026"), smaller if long, cut short with "…" if it still won't fit
    g.fillStyle = col('--ink-soft');
    const whenText = ordinalRange(r.from, r.to), fitW = W - 2 * M - 16;
    let px = 26;
    do { g.font = px + 'px ' + sans; } while (g.measureText(whenText).width > fitW && --px > 19);
    g.fillText(g.measureText(whenText).width > fitW ? wrapText(g, whenText, fitW, 1)[0] : whenText, M + 8, y);
    g.fillStyle = col('--green'); g.font = (style.titleWeight || 600) + ' ' + (poster ? 60 : 50) + 'px ' + titleFont;
    wrapText(g, style.upperTitle ? title.toUpperCase() : title, W - 2 * M - 16, 2).forEach(line => { y += poster ? 72 : 62; g.fillText(line, M + 8, y); });
    // The numbers, in boxes like "The count"
    y += 34;
    const stats = [[num(t.species), 'Species'], [num(t.lifers), t.lifers === 1 ? 'Lifer' : 'Lifers'], [num(t.stops), t.stops === 1 ? 'Stop' : 'Stops'],
      [kmText(t.kmTravelled), 'Distance travelled']];
    const bw = (W - 2 * M - 16) / 4;
    stats.forEach(([n, label], k) => {
      const x = M + 8 + k * bw;
      g.strokeStyle = col('--rule'); g.lineWidth = 1.5; g.strokeRect(x, y, bw - 12, 124);
      let np = 52;                                         // the number, smaller if it's too wide too ("56,561 km" for a year)
      do { g.font = '600 ' + np + 'px ' + sans; } while (g.measureText(n).width > bw - 12 - 30 && --np > 26);
      g.fillStyle = col('--green'); g.fillText(n, x + 18, y + 64);
      let lp = 28;                                         // the label, smaller if it's too wide for its box ("Distance travelled")
      do { g.font = lp + 'px ' + serif; } while (g.measureText(label).width > bw - 12 - 30 && --lp > 16);
      g.fillStyle = col('--ink'); g.fillText(label, x + 18, y + 104);
    });
    y += 156;
    // What goes along the bottom: the write-up, the highlights, "Birded by"
    const story = opts.showStory ? String(opts.story || '').trim() : '';
    g.font = 'italic 27px ' + serif;
    const storyLines = story ? wrapText(g, story, W - 2 * M - 16, 5) : [];
    const hl = opts.highlights ? highlightItems(r) : [], hlH = hl.length ? 104 : 0;
    const by = String(opts.birdedBy || '').trim(), byH = by ? 40 : 0;
    // What the sticker wall is showing (every bird, or just the lifers), less any the visitor took off
    const onlyLifers = opts.onlyLifers;
    const birds = orderedBirds(opts).filter(x => !opts.hidden.has(x.i)), n = birds.length;
    const areaX = M + 8, areaW = W - 2 * M - 16;
    const areaH = H - M - 40 - y - (storyLines.length ? storyLines.length * 38 + 30 : 0) - hlH - byH;
    // The map: behind the birds (pale), or as an inset in a column of its own
    let birdsW = areaW, insetBottom = 0;                       // birds beside the inset map are narrower; below it, full width
    if (opts.map === 'inset') {
      const iw = poster ? 340 : 280, ih = Math.min(Math.round(iw * 1.2), areaH);
      birdsW = areaW - iw - 24;
      insetBottom = ih + 16;
      await drawInsetMap(g, r, areaX + birdsW + 24, y, iw, ih, col, sans);
    } else if (opts.map === 'behind') {
      await drawCardArea(g, r, areaX, y, birdsW, areaH, opts.print);
    }
    // Each bird's sticker (the full-size picture for a print-size poster), or its family's silhouette if it has none
    const silhouette = sp => 'data:image/svg+xml,' + encodeURIComponent(birdIconSvg_(birdShape_(sp.family, sp.order), 96).replace(/currentColor/g, col('--green-soft')));
    const imgs = await Promise.all(birds.map(x => {
      const sp = checklist.species[x.i], st = stickerFor_(sp, stickers);
      const first = !st ? Promise.resolve(null) : poster && full ? loadImage(st.full, true).then(im => im || loadImage(st.thumb)) : loadImage(st.thumb);
      return first.then(im => im || loadImage(silhouette(sp)));
    }));
    const minNamed = poster ? 56 : 96;                       // big enough for a name to be read
    // Names: every bird (the stickers shrink to make room), none, or (the phone card's default) where they fit
    const showNames = s => opts.names === true || (opts.names === 'auto' && s >= minNamed);
    const nameFont = s => (poster ? Math.max(12, Math.min(17, s * 0.16)) : s >= 96 ? 16 : Math.max(11, s * 0.17));
    // The phone card's names at full size are as they always were (16px, 46 below); smaller ones scale with the sticker
    const nameSpec = s => (!poster && s >= 96 ? { f: 16, row: 46, off: 20, lh: 19 }
      : { f: nameFont(s), row: nameFont(s) * 2.4 + 8, off: nameFont(s) + 4, lh: nameFont(s) * 1.2 });
    let usedH;
    if (opts.families) {
      // A field-guide plate: each family under its own heading, its birds in a row (or rows) beneath
      const fams = [];
      birds.forEach((x, k) => {
        const sp = checklist.species[x.i];
        let f = fams.find(q => q.family === sp.family);
        if (!f) { f = { family: sp.family, name: sp.familyEn || sp.family, first: x.i, items: [] }; fams.push(f); }
        f.first = Math.min(f.first, x.i);
        f.items.push(k);
      });
      fams.sort((a, b) => a.first - b.first);
      // The families flow like words in a line: each a block (its heading over its birds), small ones side by
      // side, a big one taking whole rows, so 35 families don't need 35 lines of headings
      const headH = 24, headFont = '600 13px ' + sans;
      g.font = headFont;
      fams.forEach(f => { f.label = f.name.toUpperCase(); f.labelW = g.measureText(f.label).width; });
      const layout = s => {
        const wn = showNames(s), gap = Math.max(4, s * 0.12), cell = s + gap, rowH = s + (wn ? nameFont(s) * 2.4 + 8 : gap);
        const blockGap = Math.max(14, cell * 0.45), lineGap = Math.max(6, s * 0.1);
        const placed = [];
        let x = 0, lineY = 0, lineH = 0;
        const widthAt = yy => (yy < insetBottom ? birdsW : areaW);       // the line's width: beside the inset map, or below it
        fams.forEach(f => {
          let lineW = widthAt(lineY), perRow = Math.max(1, Math.floor((lineW + gap) / cell));
          const k = f.items.length;
          let rows = Math.ceil(k / perRow);
          let w = Math.min(lineW, Math.max(Math.min(k, perRow) * cell - gap, Math.min(f.labelW, lineW)));
          if (x > 0 && x + w > lineW) {
            lineY += lineH + lineGap; x = 0; lineH = 0;
            lineW = widthAt(lineY); perRow = Math.max(1, Math.floor((lineW + gap) / cell)); rows = Math.ceil(k / perRow);
            w = Math.min(lineW, Math.max(Math.min(k, perRow) * cell - gap, Math.min(f.labelW, lineW)));
          }
          const h = headH + rows * rowH;
          placed.push({ f, x, y: lineY, w, perRow });
          x += w + blockGap;
          lineH = Math.max(lineH, h);
          if (rows > 1) { lineY += lineH + lineGap; x = 0; lineH = 0; }          // a big family: the next starts a new line
        });
        return { wn, gap, cell, rowH, placed, height: lineY + lineH };
      };
      let L = null;
      for (let s = poster ? 150 : 130; s >= 8; s -= 2) { L = layout(s); L.size = s; if (L.height <= areaH) break; }
      const size = L.size, named = L.wn;
      L.placed.forEach(({ f, x, y: by, w, perRow }) => {
        const bx = areaX + x, top = y + by;
        g.fillStyle = col('--ink-soft'); g.font = headFont;
        g.fillText(wrapText(g, f.label, w, 1)[0], bx, top + 15);
        g.strokeStyle = col('--rule'); g.lineWidth = 1; g.beginPath(); g.moveTo(bx, top + 20.5); g.lineTo(bx + w, top + 20.5); g.stroke();
        f.items.forEach((k, j) => {
          const bird = birds[k], sx = bx + (j % perRow) * L.cell, sy = top + headH + Math.floor(j / perRow) * L.rowH;
          drawSticker(g, imgs[k], bird.lifer, sx + size / 2, sy + size / 2, size, col, opts.circles);
          if (named) {
            const nf = nameFont(size);
            g.fillStyle = col('--ink'); g.font = nf + 'px ' + sans; g.textAlign = 'center';
            wrapText(g, checklist.species[bird.i].common, L.cell - 4, 2).forEach((line, l) => g.fillText(line, sx + size / 2, sy + size + nf + 4 + l * nf * 1.2));
            g.textAlign = 'start';
          }
        });
      });
      const yy = y + L.height;
      usedH = yy - y;
    } else {
      // A collage: as big as the space allows, centred, with names when they're big enough to read
      let size = 8, cols = 1, named = false;
      for (let s = poster ? 190 : 170; s >= 8; s -= 2) {
        const wn = showNames(s), gapX = Math.max(4, s * 0.12), rowH = s + (wn ? nameSpec(s).row : Math.max(4, s * 0.12));
        const cc = Math.max(1, Math.floor((birdsW + gapX) / (s + gapX))), rows = Math.ceil(n / cc);
        if (rows * rowH <= areaH) { size = s; cols = cc; named = wn; break; }
      }
      const gapX = Math.max(4, size * 0.12), rowH = size + (named ? nameSpec(size).row : Math.max(4, size * 0.12));
      const used = Math.min(cols, n) * (size + gapX) - gapX, left = areaX + (birdsW - used) / 2;   // centred across its space
      birds.forEach((x, k) => {
        const sx = left + (k % cols) * (size + gapX), sy = y + Math.floor(k / cols) * rowH;
        drawSticker(g, imgs[k], x.lifer, sx + size / 2, sy + size / 2, size, col, opts.circles);
        if (named) {
          const ns = nameSpec(size);
          g.fillStyle = col('--ink'); g.font = ns.f + 'px ' + sans; g.textAlign = 'center';
          wrapText(g, checklist.species[x.i].common, size + gapX - 6, 2).forEach((line, l) => g.fillText(line, sx + size / 2, sy + size + ns.off + l * ns.lh));
          g.textAlign = 'start';
        }
      });
      usedH = Math.ceil(n / cols) * rowH;
    }
    y += usedH + 8;
    if (t.lifers) {                                          // what marks a lifer: a gold ring, or (no circles) a gold star
      g.fillStyle = col('--ink-soft'); g.font = 'italic 22px ' + serif;
      const mark = opts.circles === false ? 'star' : 'ring';
      const note = onlyLifers ? (opts.hidden.size ? 'Lifers' : t.lifers === 1 ? 'The lifer' : 'All ' + num(t.lifers) + ' lifers') + (single ? ' of the day' : ' of the trip')
        : t.lifers === 1 ? 'The lifer has a gold ' + mark : 'Lifers have a gold ' + mark;
      g.fillText(note, W - M - 8 - g.measureText(note).width, Math.min(y + 14, H - M - 40 - hlH - byH));
    }
    // The write-up, if there is one
    if (storyLines.length) {
      y += 18;
      g.fillStyle = col('--ink'); g.font = 'italic 27px ' + serif;
      storyLines.forEach(line => { y += 38; g.fillText(line, M + 8, y); });
    }
    // The highlights: a band along the bottom
    if (hl.length) {
      const hy = H - M - 24 - byH - hlH + 12, cw = areaW / hl.length;
      g.strokeStyle = col('--rule'); g.lineWidth = 1.5; g.beginPath(); g.moveTo(areaX, hy); g.lineTo(areaX + areaW, hy); g.stroke();
      hl.forEach(([label, text], k) => {
        const hx = areaX + k * cw;
        g.fillStyle = col('--ink-soft'); g.font = '600 15px ' + sans; g.fillText(label.toUpperCase(), hx, hy + 30);
        g.fillStyle = col('--ink'); g.font = '24px ' + serif;
        wrapText(g, text, cw - 20, 2).forEach((line, l) => g.fillText(line, hx, hy + 62 + l * 28));
      });
    }
    // "Birded by …", at the foot
    if (by) {
      g.fillStyle = col('--ink-soft'); g.font = 'italic 22px ' + serif;
      const line = 'Birded by ' + by;
      g.fillText(line, W - M - 8 - g.measureText(line).width, H - M - 4);
    }
    return c;
  }
  const canvasBlob = (c, type, q) => new Promise(ok => c.toBlob(ok, type || 'image/png', q));

  // ---------- Share trip: the card in a preview, with its title and birds to change before saving it ----------
  let shareEdit = null;                      // { r, title, onlyLifers, hidden: Set of species numbers left off }
  let shareOpener = null;                      // which Share button opened the preview, to go back to it
  async function saveDayImage(btn) {
    const r = dayData;
    if (!r || !r.stops.length) return;
    shareOpener = btn;
    btn.disabled = true;
    try {
      const story = dayStory && dayStory.key === r.from + '|' + r.to ? dayStory.text : '';
      let name = '';
      try { name = localStorage.getItem('lifelist.birdedBy') || ''; } catch (e) { /* not remembered */ }
      shareEdit = Object.assign({ r, title: $('#day-report .day-title').textContent, onlyLifers: wallMode === 'lifers' && r.totals.lifers > 0, hidden: new Set(),
        order: 'family', custom: null, story, format: 'phone', paper: 'A3', style: 'field', showStory: !!story, birdedOn: false, name, birdedBy: '' }, CARD_DEFAULTS.phone);
      const blob = await canvasBlob(await drawCard(shareEdit, 'preview'));
      showSharePreview(blob, 'day-out-' + r.from + (r.to !== r.from ? '-to-' + r.to : '') + '.png', shareEdit.title,
        r.totals.days > 1 || r.from !== r.to ? 'Your trip card' : 'Your day card');
      fillShareEditor();
    } catch (e) {
      $('#day-report .day-story-box').insertAdjacentHTML('beforeend', '<p class="ai-note">Sorry, the picture couldn\'t be made (' + esc(e.message) + ').</p>');
    } finally {
      btn.disabled = false;
    }
  }

  /**
   * The birds the card can show, in the order chosen: by family (checklist order), lifers first, A–Z, or the
   * visitor's own (dragged in the picker). The ones left off are still in the list, so they can go back in place.
   */
  function orderedBirds(e) {
    const all = e.r.species.filter(x => !e.onlyLifers || x.lifer), name = x => checklist.species[x.i].common;
    if (e.order === 'custom' && e.custom) {
      const at = new Map(e.custom.map((i, k) => [i, k]));
      return all.slice().sort((a, b) => (at.has(a.i) ? at.get(a.i) : 1e9) - (at.has(b.i) ? at.get(b.i) : 1e9) || a.i - b.i);
    }
    if (e.order === 'az') return all.slice().sort((a, b) => name(a).localeCompare(name(b)));
    if (e.order === 'lifers') return all.slice().sort((a, b) => (b.lifer - a.lifer) || a.i - b.i);
    return all.slice().sort((a, b) => a.i - b.i);
  }

  /** The format switch, paper size and option boxes, as shareEdit has them. */
  function showCardOptions() {
    const e = shareEdit, sw = $('#share-preview .share-format');
    sw.dataset.mode = e.format;
    sw.querySelectorAll('button').forEach(b => { b.setAttribute('aria-checked', String(b.dataset.format === e.format)); b.tabIndex = b.dataset.format === e.format ? 0 : -1; });
    $('#share-paper-box').hidden = $('#share-style-box').hidden = e.format !== 'poster';
    $('#share-paper').value = e.paper;
    $('#share-style').value = e.style;
    const [pw, ph] = paperPixels(e.paper);
    $('#share-format-note').textContent = e.format === 'poster'
      ? 'For printing: ' + num(pw) + ' × ' + num(ph) + ' px, drawn with the full-size stickers when you download.'
      : 'For phones and social media: 1,080 × 1,350 px.';
    document.querySelectorAll('#share-preview [data-opt]').forEach(b => {
      b.checked = e[b.dataset.opt] === true;
      b.indeterminate = e[b.dataset.opt] === 'auto';      // names "where they fit": half-ticked
      b.title = b.indeterminate ? 'Where they fit (click for every bird)' : '';
    });
    $('#share-map').value = e.map;
    $('#share-birdedby').value = e.name;
    $('#share-birdedby').disabled = !e.birdedOn;
    $('#share-pdf').textContent = 'Download PDF';
  }
  const syncBirdedBy = () => { shareEdit.birdedBy = shareEdit.birdedOn ? shareEdit.name : ''; };

  /** The editor beside the preview: the title, and every bird on the card as a sticker to leave off or put back. */
  function fillShareEditor() {
    const e = shareEdit;
    showCardOptions();
    $('#share-title-input').value = e.title;
    $('#share-story').value = e.story;
    $('#share-story-note').textContent = '';
    const birds = orderedBirds(e);
    $('#share-order').value = e.order;
    // "Lifers first" only means something when the card has lifers and other birds
    $('#share-order option[value="lifers"]').hidden = e.onlyLifers || !e.r.species.some(x => x.lifer) || e.r.species.every(x => x.lifer);
    makeSortable();
    $('#share-birds-list').innerHTML = birds.map(x => {
      const sp = checklist.species[x.i];
      return '<button type="button" class="share-bird' + (x.lifer ? ' lifer' : '') + '" data-i="' + x.i + '" aria-pressed="true" title="' + esc(sp.common) + '">' +
        birdIcon(sp.sci, sp.family, sp.order, 40) + '<span>' + esc(sp.common) + '</span></button>';
    }).join('');
    showShareCount();
  }
  function showShareCount() {
    const all = $('#share-birds-list').children.length, shown = all - shareEdit.hidden.size;
    $('#share-count').textContent = shown === all ? 'all ' + num(all) : num(shown) + ' of ' + num(all);
    $('#share-all').hidden = !shareEdit.hidden.size;
  }
  // Redraw the card a moment after a change (typing a title, or clicking several birds in a row)
  let shareTimer = 0, shareDrawing = 0;
  function redrawShare() {
    clearTimeout(shareTimer);
    shareTimer = setTimeout(async () => {
      if (!shareEdit) return;
      const run = ++shareDrawing;
      $('#share-img').classList.add('updating');
      try {
        const blob = await canvasBlob(await drawCard(shareEdit, 'preview'));
        if (run !== shareDrawing || !shareEdit) return;          // a newer change is already being drawn
        const keep = shareCard ? shareCard.name : 'day-out.png';
        if (shareCard) URL.revokeObjectURL(shareCard.url);
        shareCard = { blob, name: keep, title: shareEdit.title, url: URL.createObjectURL(blob) };
        $('#share-img').src = shareCard.url;
        $('#share-img').alt = 'The card: ' + shareEdit.title;
      } finally {
        if (run === shareDrawing) $('#share-img').classList.remove('updating');
      }
    }, 350);
  }
  $('#share-title-input').addEventListener('input', e => {
    if (!shareEdit) return;
    shareEdit.title = e.target.value.trim() || $('#day-report .day-title').textContent;   // empty: back to the usual title
    redrawShare();
  });
  $('#share-birds-list').addEventListener('click', e => {
    const b = e.target.closest('.share-bird');
    if (!b || !shareEdit) return;
    if (b.dataset.dragged) { delete b.dataset.dragged; return; }   // the end of a drag, not a click
    const i = Number(b.dataset.i), off = !shareEdit.hidden.has(i);
    if (off) shareEdit.hidden.add(i); else shareEdit.hidden.delete(i);
    b.setAttribute('aria-pressed', String(!off));
    showShareCount();
    redrawShare();
  });
  // Format: Phone or Poster, each with its own sensible defaults (which can then be changed)
  function setCardFormat(format) {
    if (!shareEdit || shareEdit.format === format) return;
    Object.assign(shareEdit, { format }, CARD_DEFAULTS[format]);
    syncBirdedBy();
    showCardOptions();
    redrawShare();
  }
  $('#share-preview .share-format').addEventListener('click', e => { const b = e.target.closest('[data-format]'); if (b) setCardFormat(b.dataset.format); });
  $('#share-preview .share-format').addEventListener('keydown', e => {
    if (!shareEdit || !['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'].includes(e.key)) return;
    e.preventDefault();
    setCardFormat(shareEdit.format === 'phone' ? 'poster' : 'phone');
    $('#share-preview .share-format [data-format="' + shareEdit.format + '"]').focus();
  });
  $('#share-paper').addEventListener('change', e => { if (!shareEdit) return; shareEdit.paper = e.target.value; showCardOptions(); });   // the preview looks the same; the download is bigger
  document.querySelectorAll('#share-preview [data-opt]').forEach(box => box.addEventListener('change', () => {
    if (!shareEdit) return;
    shareEdit[box.dataset.opt] = box.checked;
    $('#share-birdedby').disabled = !shareEdit.birdedOn;
    if (box.dataset.opt === 'birdedOn' && box.checked && !shareEdit.name) $('#share-birdedby').focus();
    syncBirdedBy();
    redrawShare();
  }));
  $('#share-map').addEventListener('change', e => { if (!shareEdit) return; shareEdit.map = e.target.value; redrawShare(); });
  $('#share-style').addEventListener('change', e => { if (!shareEdit) return; shareEdit.style = e.target.value; redrawShare(); });
  $('#share-birdedby').addEventListener('input', e => {
    if (!shareEdit) return;
    shareEdit.name = e.target.value.trim();
    try { localStorage.setItem('lifelist.birdedBy', shareEdit.name); } catch (err) { /* not remembered */ }   // kept in this browser only
    syncBirdedBy();
    redrawShare();
  });

  // The write-up: the visitor's own words, or the AI's (then theirs to change)
  $('#share-story').addEventListener('input', e => {
    if (!shareEdit) return;
    shareEdit.story = e.target.value;
    redrawShare();
  });
  $('#share-story-ai').addEventListener('click', async () => {
    if (!shareEdit) return;
    const edit = shareEdit, btn = $('#share-story-ai'), note = $('#share-story-note');
    btn.disabled = true;
    note.textContent = 'Writing it up…';
    try {
      const text = await aiStory(edit.r);
      if (shareEdit !== edit) return;                  // the preview was closed meanwhile
      edit.story = text;
      $('#share-story').value = text;
      const pageBox = $('#day-report .day-story-box');                   // the page shows it too
      if (pageBox && dayData === edit.r) pageBox.innerHTML = dayStory.html;
      note.textContent = 'Written by an AI model from this trip\'s totals, places and lifers, and checked against them. Change it as you like.';
      redrawShare();
    } catch (err) {
      if (shareEdit === edit) note.textContent = 'Sorry, it couldn\'t be written just now (' + err.message + ').';
    } finally {
      btn.disabled = false;
    }
  });

  $('#share-order').addEventListener('change', e => {
    if (!shareEdit) return;
    // Custom starts from the order on screen, so switching to it changes nothing until a bird is dragged
    if (e.target.value === 'custom' && !shareEdit.custom) shareEdit.custom = orderedBirds(shareEdit).map(x => x.i);
    shareEdit.order = e.target.value;
    fillShareEditor();
    redrawShare();
  });

  // Your own order: drag a bird to a new place in the picker, in any order (the menu then says "Your own order").
  // SortableJS does the dragging: a copy follows the pointer and the others slide aside, with a mouse, a
  // trackpad or a finger (on a touchscreen after a short hold, so the list can still be scrolled).
  let shareSort = null;
  function makeSortable() {
    if (shareSort || !window.Sortable) return;
    shareSort = Sortable.create($('#share-birds-list'), {
      animation: 160, forceFallback: true, fallbackTolerance: 4, delay: 180, delayOnTouchOnly: true,
      ghostClass: 'share-ghost', chosenClass: 'share-chosen', dragClass: 'share-drag',
      onEnd: ev => {
        if (!shareEdit || ev.oldIndex === ev.newIndex) return;
        shareEdit.custom = [...$('#share-birds-list').children].map(b => Number(b.dataset.i));
        shareEdit.order = 'custom';
        $('#share-order').value = 'custom';
        // A drag isn't a click: don't let it leave the bird off
        ev.item.dataset.dragged = '1';
        setTimeout(() => { delete ev.item.dataset.dragged; }, 0);
        redrawShare();
      },
    });
  }

  $('#share-all').addEventListener('click', () => {
    if (!shareEdit) return;
    shareEdit.hidden.clear();
    document.querySelectorAll('#share-birds-list .share-bird').forEach(b => b.setAttribute('aria-pressed', 'true'));
    showShareCount();
    redrawShare();
  });

  // ---------- Bird sounds: recordings from xeno-canto, streamed from there when played ----------
  let soundsLoading = null, soundsData = null;           // soundsData: set once loaded
  const loadSounds = () => (soundsLoading = soundsLoading || fetch('data/sounds.json')
    .then(r => (r.ok ? r.json() : null)).then(j => (soundsData = (j && j.species) || {})).catch(() => (soundsData = {})));
  /** A player for one recording, with its credit (required by its licence). */
  const soundPlayer = r => {
    const s = soundInfo_(r);
    return '<div class="sound"><div class="sound-label">' + esc(s.label) + '</div>' +
      '<audio controls preload="none" src="' + esc(s.file) + '"></audio>' +
      '<div class="sound-credit"><a href="' + esc(s.page) + '">' + esc(s.credit.split(',')[0]) + '</a>,' + esc(s.credit.slice(s.credit.indexOf(',') + 1)).replace(/(CC [A-Z-]+ [\d.]+)$/, s.licenceUrl ? '<a href="' + esc(s.licenceUrl) + '">$1</a>' : '$1') + '</div></div>';
  };
  // Only one recording plays at a time, anywhere on the page
  document.addEventListener('play', e => { document.querySelectorAll('audio').forEach(a => { if (a !== e.target) a.pause(); }); }, true);

  // ---------- Bird names in other languages (IOC World Bird List, via huashu-bird-sticker) ----------
  // Pick a language and every bird's name in it is shown beside the English one: in the lifer
  // list, answers, fact files and the quiz (where typed answers in it count too). One small file
  // per language (docs/data/names/), fetched when chosen; the choice is kept in this browser.
  const NAMES_KEY = 'lifelist.namesLang';
  const names = { lang: '', label: '', list: null, langs: [] };
  const localName = i => (names.list && i !== undefined && i !== null && names.list[i]) || '';
  const localNameHtml = i => (localName(i) ? ' <span class="local-name" lang="' + esc(names.lang) + '">' + esc(localName(i)) + '</span>' : '');
  async function setNamesLang(code) {
    const l = names.langs.find(x => x.code === code);
    if (!l) { Object.assign(names, { lang: '', label: '', list: null }); }
    else {
      try {
        const res = await fetch('data/names/' + encodeURIComponent(code) + '.json');
        const data = await res.json();
        if (data.count !== checklist.species.length) throw new Error('names file out of date');
        Object.assign(names, { lang: code, label: l.english, list: data.names });
      } catch (e) { status('Sorry, the ' + l.english + ' names could not be loaded (' + e.message + ').'); return; }
    }
    try { localStorage.setItem(NAMES_KEY, names.lang); } catch (e) { /* not remembered */ }
    $('#names-lang').value = names.lang;
    if (current) { renderLifers(); renderAsk(); }
    if ($('#factfile').open && factOpener) openFactFile(factOpener.dataset.sci, factOpener);
  }
  fetch('data/names/languages.json').then(r => (r.ok ? r.json() : null)).then(data => {
    if (!data) return;
    names.langs = data.languages;
    $('#names-lang').insertAdjacentHTML('beforeend', data.languages.map(l =>
      '<option value="' + esc(l.code) + '">' + esc(l.english) + (l.native && l.native !== l.english ? ' · ' + esc(l.native) : '') + '</option>').join(''));
    $('.names-lang').hidden = false;
    let saved = '';
    try { saved = localStorage.getItem(NAMES_KEY) || ''; } catch (e) { /* none */ }
    if (saved) setNamesLang(saved);
  }).catch(() => {});
  $('#names-lang').addEventListener('change', e => setNamesLang(e.target.value));

  // ---------- Fact files: click a bird for everything known about it ----------
  let rangesLoading = null, rangesData = null;           // rangesData: set once loaded
  const loadRanges = () => (rangesLoading = rangesLoading || fetch('data/ranges.json')
    .then(r => r.ok ? r.json() : null).then(j => (rangesData = (j && j.ranges) || {})).catch(() => (rangesData = {})));
  let factOpener = null;                 // the button that opened it, to return focus there

  async function openFactFile(sci, opener) {
    const sp = checklist.species[checklist.bySci.get(String(sci).toLowerCase())];
    if (!sp || !current) return;
    factOpener = opener || null;
    const dlg = $('#factfile');
    $('#factfile-body').innerHTML = '<p class="working">Opening the fact file…</p>' + skeleton('text', 5);
    if (!dlg.open) dlg.showModal();
    // The sizes and facts are needed to draw it; AviList's range text (1.9 MB) and the sounds (4 MB)
    // are slotted in when they arrive, so the fact file never waits for them. (They're usually
    // here already: warmUp fetches them while the visitor looks at the dashboard.)
    const [data, other] = await Promise.all([askTables(), loadOtherNames()]);
    const row = data.species.find(r => r.scientific === sp.sci);
    const lifer = current.d.lifers.find(l => l.sci === sp.sci);
    const f = factFile_(sp, row, { lifer, range: (rangesData && rangesData[sp.sci]) || '', stickers });
    $('#factfile-body').innerHTML = factFileHtml(f, row, (soundsData && soundsData[sp.sci]) || [], other.splitFrom[sp.sci]);
    $('#factfile-body').dataset.sci = sp.sci;
    fitFactFileBird(f, row);
    const st = current.d.stats && current.d.stats.species && current.d.stats.species[sp.i];
    drawRangeMap(sp, st && st.points ? [...st.points.values()] : []);
    const stillOpen = () => dlg.open && $('#factfile-body').dataset.sci === sp.sci;
    if (!rangesData) loadRanges().then(ranges => {
      const text = factFile_(sp, row, { lifer, range: ranges[sp.sci] || '', stickers }).range;
      if (stillOpen() && $('#ff-range-slot')) $('#ff-range-slot').innerHTML = rangeBlock(text);
    });
    wikiFor(sp).then(w => {
      if (!stillOpen() || !$('#ff-wiki')) return;
      if (!w) {                                             // no article that's surely this bird: just the habits
        $('#ff-wiki').remove();
        if (!$('.ff-about .ff-habits')) $('.ff-about').remove();
        return;
      }
      $('#ff-wiki').innerHTML = '<p>' + esc(w.text) + '</p><p class="ff-credit">From Wikipedia: <a href="' + esc(w.url) + '">' + esc(w.title) + '</a>, ' +
        '<a href="https://creativecommons.org/licenses/by-sa/4.0/">CC BY-SA 4.0</a>.</p>';
    });
    if (!soundsData) loadSounds().then(sounds => {
      if (stillOpen() && $('#ff-sounds-slot')) $('#ff-sounds-slot').innerHTML = soundsBlock(sounds[sp.sci] || []);
    });
  }

  /**
   * "About the bird": Wikipedia's summary (slotted in when it arrives) and the habits paragraph,
   * written by code from the trait data. Grey lines hold Wikipedia's place while it loads.
   */
  const aboutBlock = f => '<section class="ff-block ff-about"><h3>About the bird</h3><div id="ff-wiki" class="ff-wiki">' + skeleton('text', 3) + '</div>' +
    (f.habits ? '<p class="ff-habits">' + esc(f.habits) + ' <span class="src">BIRDBASE · AVONET</span></p>' : '') + '</section>';

  // Wikipedia's summary of a species: asked for by its scientific name (which also finds renamed
  // species), then by its English name if that didn't find this bird. Remembered for the visit.
  // Only the species' name goes to Wikipedia. wikiSummary_ checks the article really is this bird.
  const wikiCache = new Map();
  function wikiFor(sp) {
    if (wikiCache.has(sp.sci)) return wikiCache.get(sp.sci);
    const ask = title => fetch('https://en.wikipedia.org/api/rest_v1/page/summary/' + encodeURIComponent(title.replace(/ /g, '_')) + '?redirect=true')
      .then(r => (r.ok ? r.json() : null)).catch(() => null);
    const p = ask(sp.sci).then(page => wikiSummary_(sp, page) || ask(sp.common).then(page2 => wikiSummary_(sp, page2)));
    wikiCache.set(sp.sci, p);
    p.then(w => { if (!w) wikiCache.delete(sp.sci); });      // nothing found (or offline): try again next time
    return p;
  }

  /** The fact file's "Where it lives" (AviList's range text) and "Sounds" sections. */
  const rangeBlock = text => (text ? '<section class="ff-block ff-range"><h3>Where it lives</h3><p>' + esc(text) + ' <span class="src">AviList</span></p></section>' : '');
  const soundsBlock = recs => (recs.length ? '<section class="ff-block ff-sounds"><h3>Sounds</h3><div class="sounds">' + recs.map(soundPlayer).join('') + '</div>' +
    '<p class="ff-credit">Recordings from <a href="https://xeno-canto.org">xeno-canto</a>, shared by their recordists.</p></section>' : '');

  // ---------- Getting ready for what's likely next ----------
  // Once the dashboard has drawn, while the visitor looks at it: fetch what fact files and
  // questions need (about 1 MB, compressed), build the question tables, and wake Lyrebird.
  // Apps Script takes a few seconds to answer its first request after a quiet spell; a plain
  // visit to its address (no AI, nothing counted) gets that wait over before anyone asks.
  let warmedUp = false;
  function warmUp() {
    if (warmedUp) return;
    warmedUp = true;
    const later = window.requestIdleCallback ? f => requestIdleCallback(f, { timeout: 4000 }) : f => setTimeout(f, 2000);
    later(() => {
      // (Only Apps Script needs waking; the Cloudflare Worker, when there is one, answers straight away.)
      if (LYREBIRD_URL && !LYREBIRD_FAST_URL) fetch(LYREBIRD_URL, { mode: 'no-cors' }).catch(() => {});
      askTables().catch(() => {});
      loadOtherNames(); loadRanges(); loadSounds();
      loadCoarseWorld().catch(() => {});        // for fact files' range maps
    });
  }

  // ---------- The range map: GBIF records by season, drawn in the page's own colours ----------
  // GBIF (gbif.org) gathers bird records from eBird, museums and other surveys. Its map service
  // sends the records for a species and months as a grid of cells (vector tiles); zoom 1 is four
  // tiles, cells of about 150 km. Two seasons, so eight small requests, made only when a fact file opens.
  // Only eBird's records are asked for: eBird's reviewers check unusual sightings (a Hobby in
  // December, say), so far fewer mistakes and wrong dates get through than in GBIF's other sources.
  // A species with no eBird records on GBIF falls back to every source.
  const GBIF = 'https://api.gbif.org/';
  const EBIRD_ON_GBIF = '4fa7b334-ce0d-4e88-aaae-2e0c138d049e';     // "EOD – eBird Observation Dataset"
  const gbifKeys = new Map(), rangeCache = new Map();
  // Some AviList species are under another name on GBIF (renamed, or spelled differently), or are
  // recent splits GBIF still files under the species they were split from: tools/build-other-names.js
  let otherNamesLoading = null;
  const loadOtherNames = () => (otherNamesLoading = otherNamesLoading || fetch('data/other-names.json')
    .then(r => (r.ok ? r.json() : null)).catch(() => null).then(j => j || { renamed: {}, splitFrom: {} }));
  /** GBIF's key for one name, by strict match; asked again as a bird if the name is also a plant or insect. */
  const gbifMatch = name => ['', '&kingdom=Animalia&class=Aves'].reduce((found, extra) => found.then(key => key ||
    fetch(GBIF + 'v1/species/match?rank=SPECIES&strict=true' + extra + '&name=' + encodeURIComponent(name))
      .then(r => (r.ok ? r.json() : null))
      .then(m => (m && m.usageKey && m.rank === 'SPECIES' && m.matchType === 'EXACT' ? m.acceptedUsageKey || m.usageKey : null))), Promise.resolve(null));
  /** { key, as }: GBIF's key for a species, and the other name it was found under (if any). */
  async function gbifKey(sci) {
    if (!gbifKeys.has(sci)) {
      gbifKeys.set(sci, (async () => {
        const key = await gbifMatch(sci);
        if (key) return { key, as: '' };
        const other = (await loadOtherNames()).renamed[sci];
        const otherKey = other ? await gbifMatch(other) : null;
        return { key: otherKey, as: otherKey ? other : '' };
      })());
    }
    return gbifKeys.get(sci);
  }
  async function seasonTiles(key, months, dataset) {
    const tiles = await Promise.all([[0, 0], [0, 1], [1, 0], [1, 1]].map(async ([x, y]) => {
      const res = await fetch(GBIF + 'v2/map/occurrence/adhoc/1/' + x + '/' + y + '.mvt?taxonKey=' + key + '&' + months +
        (dataset ? '&datasetKey=' + dataset : '') +
        '&basisOfRecord=HUMAN_OBSERVATION&occurrenceStatus=PRESENT&hasGeospatialIssue=false&mode=GEO_CENTROID&srs=EPSG:3857');
      if (!res.ok) throw new Error('GBIF ' + res.status);
      const buf = new Uint8Array(await res.arrayBuffer());
      return buf.length ? readMvtPoints_(buf).points : [];
    }));
    return tiles.flat();
  }
  // Range maps already drawn are remembered in this browser for a month (the 40 most recent),
  // so opening the same bird again needs no GBIF requests. Only the grid squares are kept.
  const RANGE_STORE = 'lifelist.rangeMaps.v1', RANGE_KEEP = 40, RANGE_DAYS = 30;
  const rangeStore = () => { try { return JSON.parse(localStorage.getItem(RANGE_STORE) || '{}'); } catch (e) { return {}; } };
  function savedRange(sci) {
    const r = rangeStore()[sci];
    if (!r || Date.now() - r.t > RANGE_DAYS * 864e5) return null;
    const cells = r.cells.map(([hash, season, total]) => ({ hash, box: geohashBox_(hash), season, total })).filter(c => c.box);
    return { cells, key: r.key, ebird: r.ebird, as: r.as };
  }
  function saveRange(sci, range) {
    if (!range.key) return;                                  // not found on GBIF: ask again next time
    try {
      const all = rangeStore();
      all[sci] = { t: Date.now(), key: range.key, ebird: range.ebird, as: range.as, cells: range.cells.map(c => [c.hash, c.season, c.total]) };
      const keep = Object.keys(all).sort((a, b) => all[b].t - all[a].t).slice(0, RANGE_KEEP);
      localStorage.setItem(RANGE_STORE, JSON.stringify(Object.fromEntries(keep.map(k => [k, all[k]]))));
    } catch (e) { /* storage full or blocked: the map is just fetched again next time */ }
  }
  function loadRange(sci) {
    const saved = !rangeCache.has(sci) && savedRange(sci);
    if (saved) rangeCache.set(sci, Promise.resolve(saved));
    if (!rangeCache.has(sci)) {
      const p = gbifKey(sci).then(async ({ key, as }) => {
        if (!key) return { cells: [], key: null };
        const seasons = dataset => Promise.all([seasonTiles(key, 'month=6,7', dataset), seasonTiles(key, 'month=12&month=1', dataset)]);
        let [june, december] = await seasons(EBIRD_ON_GBIF), ebird = true;
        if (!june.length && !december.length) { [june, december] = await seasons(null); ebird = false; }
        return { cells: seasonCells_(june, december), key, ebird, as };
      });
      p.then(r => saveRange(sci, r), () => rangeCache.delete(sci));   // remembered; or, if it failed, tried again next time
      rangeCache.set(sci, p);
    }
    return rangeCache.get(sci);
  }
  let worldShapes = null;
  const loadWorld = () => (worldShapes = worldShapes || (countryShapes ? Promise.resolve(countryShapes)
    : fetch(WORLD_URL).then(r => r.json())));
  let coarseWorld = null;
  const loadCoarseWorld = () => (coarseWorld = coarseWorld || fetch(COARSE_WORLD_URL).then(r => r.json()));

  async function drawRangeMap(sp, sightings) {
    const box = $('#ff-map');
    if (!box) return;
    try {
      const [range, world, other] = await Promise.all([loadRange(sp.sci), loadCoarseWorld(), loadOtherNames()]);
      if ($('#ff-map') !== box) return;                      // another bird was opened meanwhile
      // A recent split: GBIF still files its records under the species it was split from
      const parent = !range.cells.length && other.splitFrom[sp.sci];
      const parentSp = parent && checklist.species[checklist.bySci.get(parent.toLowerCase())];
      const splitNote = parent ? 'No range map yet: this species was recently split from ' +
        (parentSp ? esc(parentSp.common) + ' (<i>' + esc(parent) + '</i>)' : '<i>' + esc(parent) + '</i>') +
        ', and GBIF still files its records under that species.' : '';
      if (!range.cells.length && !sightings.length) {
        box.innerHTML = '<p class="ai-note">' + (splitNote || 'No mapped records for this species on GBIF.') + '</p>';
        return;
      }
      box.innerHTML = rangeMapSvg_(range.cells, world, sightings);
      if (splitNote) $('#ff-map-credit').innerHTML = splitNote + ' Only your own sightings are shown.';
      else if (range.key) $('#ff-map-credit').innerHTML = (range.ebird ? 'eBird records' : 'Records (none from eBird, so from all sources)') +
        ', via <a href="https://www.gbif.org/species/' + range.key + '">GBIF.org</a>' +
        (range.as ? ', where it\'s listed as <i>' + esc(range.as) + '</i>' : '') + '. ' +
        'June–July is summer in the north and winter in the south.';
    } catch (e) {
      if ($('#ff-map') === box) box.innerHTML = '<p class="ai-note">The map couldn\'t be loaded just now (' + esc(e.message) + ').</p>';
    }
  }

  /** For a recent split with no measurements of its own: why, in place of a gap. */
  function splitSizeNote(f, parent) {
    if (!parent || f.size.some(x => x.label === 'Wingspan' || x.label === 'Folded wing')) return '';
    const p = checklist.species[checklist.bySci.get(parent.toLowerCase())];
    return '<p class="ai-note">' + (f.size.length ? 'No measurements' : 'No size facts') + ' of its own yet: it was recently split from ' +
      (p ? esc(p.common) : '<i>' + esc(parent) + '</i>') + ', and the published datasets still measure them together.</p>';
  }

  /** Nest types, each with its drawing (nest-icons.js) where it has one. */
  const nestWithIcons = types => types.map(t => '<span class="with-nest">' +
    (NEST_ICONS_[t] ? '<span class="icon nest" title="' + esc(NEST_ICONS_[t].label) + '">' + nestIconSvg_(t, 20) + '</span>' : '') + esc(t) + '</span>');

  // ---------- Size comparison: the bird beside a person, or beside a hand if it's small ----------
  const PERSON_MM = 1750, HAND_MM = 190;
  const PERSON = '<circle cx="30" cy="11" r="9.5"/><path d="M19 24c5-2.5 17-2.5 22 0 3 1.2 4.6 3.8 5 7l4 30c.4 3.2-3.6 4.2-4.6 1.2L41 37v24l-1.6 63c-.1 3.4-6.8 3.4-7 0L30.6 74h-1.2l-1.8 50c-.2 3.4-6.9 3.4-7 0L19 61V37l-4.4 25.2c-1 3-5 2-4.6-1.2l4-30c.4-3.2 2-5.8 5-7Z"/>';     // 128 tall
  // An open hand, palm on, fingers spread a little (one smooth outline): about 100 wide, 128 tall
  const HAND = '<path d="M36 128 C27 126 21 116 19 104 C17 96 12 86 7 77 C2 68 -2 60 1 55 C4 50 9 51 12 56 C16 63 21 72 25 79 C27 82 29 80 30 74 L17.6 19.6 A6.6 6.6 0 0 1 30.4 16.4 L43 62 Q44.5 65 46 60 L43.2 6.4 A6.8 6.8 0 0 1 56.8 5.6 L60 59 Q61.5 63 63 60 L69.6 13.1 A6.5 6.5 0 0 1 82.4 14.9 L76 63 Q77.5 67 79 64 L89.2 27.4 A6 6 0 0 1 100.8 30.6 L91 68 C92 80 92 98 88 111 C83 122 73 128 60 128 C50 128 43 129 36 128Z"/>';

  // Where the bird is inside a sticker (the pictures have transparent space around the bird), as
  // fractions of the picture: { l, t, r, b }. Measured once per bird from its small thumbnail.
  const birdBoxes = new Map();
  function birdBox(thumb) {
    if (!birdBoxes.has(thumb)) {
      birdBoxes.set(thumb, new Promise(done => {
        const img = new Image();
        img.onload = () => {
          try {
            const n = img.naturalWidth, m = img.naturalHeight, c = document.createElement('canvas');
            c.width = n; c.height = m;
            const g = c.getContext('2d'); g.drawImage(img, 0, 0);
            const a = g.getImageData(0, 0, n, m).data;
            let l = n, r = -1, t = m, b = -1;
            for (let y = 0; y < m; y++) for (let x = 0; x < n; x++) {
              if (a[(y * n + x) * 4 + 3] > 24) { if (x < l) l = x; if (x > r) r = x; if (y < t) t = y; if (y > b) b = y; }
            }
            done(r < 0 ? null : { l: l / n, t: t / m, r: (r + 1) / n, b: (b + 1) / m, aspect: m / n });   // aspect: the picture's height ÷ width
          } catch (e) { done(null); }
        };
        img.onerror = () => done(null);
        img.src = thumb;
      }));
    }
    return birdBoxes.get(thumb);
  }

  // The size comparison. box: where the bird is in its picture (birdBox), so its feet can stand on
  // the ground line and its length can be measured from the bird, not the picture.
  function sizeComparison(f, row, box) {
    const len = estimateLength_(row, birdShape_(f.familyLatin, f.order));
    if (!len || !f.sticker) return '';
    const bb = box || { l: 0.1, t: 0.1, r: 0.9, b: 0.95, aspect: 1 };   // a guess until it's measured
    const small = len <= 200, refMm = small ? HAND_MM : PERSON_MM, H = 150;   // a hand only for birds of 20 cm or less
    const px = H / refMm;                                      // pixels per millimetre
    const w = Math.max(6, len * px / Math.max(0.2, bb.r - bb.l));   // picture width that makes the bird itself to scale
    const h = w * bb.aspect;                                   // the pictures aren't square
    const inset = small ? Math.round(5 * H / 128) : 0;        // room for the hand's thumb, which reaches left
    const refW = (small ? 103 : 64) * H / 128 + inset;
    const tall = Math.max(H, (bb.b - bb.t) * h), ground = tall + 4;   // room for whichever is taller, so nothing is cut off
    const birdX = refW + 14 - bb.l * w, birdY = ground - bb.b * h;   // the bird's feet on the ground line
    const cm = len >= 1000 ? (len / 1000).toFixed(1).replace(/\.0$/, '') + ' m' : Math.round(len / 10) + ' cm';
    // Just the picture: the length is in its label for screen readers, and in a tooltip
    return '<figure class="ff-size" title="About ' + esc(cm) + ' long (estimated)">' +
      '<svg viewBox="0 ' + Math.round(ground - tall - 2) + ' ' + Math.round(refW + 18 + Math.max((bb.r - bb.l) * w, 40)) + ' ' + Math.round(tall + 6) + '" preserveAspectRatio="xMinYMax meet"' +
        ' role="img" aria-label="' + esc(f.common) + ', about ' + esc(cm) + ' long, to scale beside ' + (small ? 'a hand' : 'a person') + '">' +
        '<g class="ref" transform="translate(' + inset + ' ' + Math.round(ground - H) + ') scale(' + (H / 128).toFixed(3) + ')">' + (small ? HAND : PERSON) + '</g>' +
        '<image href="' + esc(f.sticker.full) + '" x="' + birdX.toFixed(1) + '" y="' + birdY.toFixed(1) + '" width="' + w.toFixed(1) + '" height="' + h.toFixed(1) + '"/>' +
        '<line class="ground" x1="0" x2="100%" y1="' + ground + '" y2="' + ground + '"/>' +
      '</svg></figure>';
  }

  // Once the bird's place in its picture is measured: redraw the size comparison with its feet on
  // the line, and lift the fact file's picture so the bird's head lines up with its name
  async function fitFactFileBird(f, row) {
    if (!f.sticker) return;
    const box = await birdBox(f.sticker.thumb);
    const body = $('#factfile-body');
    if (!box || !body || !body.querySelector('#factfile-title') || $('#factfile-title').textContent !== f.common) return;   // another bird is open
    const size = body.querySelector('.ff-size');
    if (size) size.outerHTML = sizeComparison(f, row, box);
    const pic = body.querySelector('.ff-picture img');
    if (pic) {
      const h = pic.getBoundingClientRect().height || 260;
      pic.style.marginTop = -Math.round(box.t * h) + 'px';
      pic.style.marginBottom = -Math.round((1 - box.b) * h) + 'px';
    }
  }

  function factFileHtml(f, row, recordings, splitFrom) {
    const list = (title, facts) => facts.length ? '<section class="ff-block"><h3>' + esc(title) + '</h3><dl>' +
      facts.map(x => '<div><dt>' + esc(x.label) + '</dt><dd>' +
        (x.label === 'Main habitat' && HABITAT_ICONS_[x.value] ? '<span class="icon habitat">' + habitatIconSvg_(x.value, 20) + '</span>' + esc(x.value)
          : x.nest ? nestWithIcons(x.nest).join(' <span class="or">or</span> ')
            : x.sites ? x.sites.map((st, i) => '<span class="with-nest">' + (NEST_SITE_ICONS_[st] ? '<span class="icon nest" title="' + esc(NEST_SITE_ICONS_[st].label) + '">' +
                nestSiteIconSvg_(st, 20) + '</span>' : '') + esc(nestSiteWords_(st, i > 0)) + '</span>').join(' <span class="or">or</span> ') + ' <span class="or">(type not recorded)</span>'
            : x.missing ? '<span class="not-recorded">' + esc(x.value) + '</span>'
            : esc(x.value)) +
        (x.source ? ' <span class="src">' + esc(x.source) + '</span>' : '') + '</dd></div>').join('') + '</dl></section>' : '';
    const rec = f.records;
    const records = rec
      ? '<section class="ff-block ff-mine"><h3>Your records</h3><dl>' +
        '<div><dt>First seen</dt><dd>' + esc(date(new Date(rec.firstSeen + 'T12:00:00'))) +
          (rec.firstPlace ? ' · ' + (rec.checklist ? '<a href="https://ebird.org/checklist/' + encodeURIComponent(rec.checklist) + '">' + esc(rec.firstPlace) + '</a>' : esc(rec.firstPlace)) : '') + '</dd></div>' +
        '<div><dt>On your checklists</dt><dd>' + num(rec.checklists) + '</dd></div>' +
        (rec.countries.length ? '<div><dt>Countries</dt><dd>' + esc(rec.countries.join(', ')) + '</dd></div>' : '') +
        (rec.places.length ? '<div><dt>Places</dt><dd>' + esc(rec.places.slice(0, 12).join(', ')) + (rec.places.length > 12 ? ' and ' + num(rec.places.length - 12) + ' more' : '') + '</dd></div>' : '') +
        '</dl></section>'
      : '<section class="ff-block ff-mine"><h3>Your records</h3><p class="ai-note">Not on your list yet.</p></section>';
    const regions = f.worldwide ? 'Found worldwide' : f.regions.join(', ');
    return '<div class="ff-top">' +
        '<figure class="ff-picture">' + (f.sticker
          ? '<img src="' + esc(f.sticker.full) + '" alt="Illustration of a ' + esc(f.common) + '" width="320" height="320">' +
            '<figcaption><span class="ai-label">AI illustration</span> ' + esc(stickers.credit.replace(/, CC BY 4.0$/, '')) +
              ' · <a href="https://creativecommons.org/licenses/by/4.0/">CC BY 4.0</a></figcaption>'
          : '<div class="ff-none">' + birdIconSvg_(birdShape_(f.familyLatin, f.order), 96) + '<p class="ai-note">No illustration for this species.</p></div>') +
        '</figure>' +
        '<div class="ff-head"><h2 id="factfile-title">' + esc(f.common) + '</h2>' +
          (localName(f.i) ? '<p class="ff-local" lang="' + esc(names.lang) + '">' + esc(localName(f.i)) + ' <span class="src">' + esc(names.label) + '</span></p>' : '') +
          '<p class="sci">' + esc(f.sci) + '</p>' +
          '<p class="ff-family">' + esc(f.family) + ' · <span class="sci">' + esc(f.familyLatin) + '</span> · ' + esc(f.order) + '</p>' +
          (f.iucn ? '<p class="ff-iucn">' + iucnBadge(f.iucn) + ' ' + esc(f.iucnName) + ' <span class="src">IUCN Red List</span></p>' : '') +
          (f.tags.length ? '<p class="ff-tags">' + f.tags.map(t => '<span class="tag">' + esc(t) + '</span>').join('') + '</p>' : '') +
          (regions ? '<p class="ff-regions"><strong>Regions:</strong> ' + esc(regions) + '</p>' : '') +
        '</div></div>' +
      aboutBlock(f) +
      '<div id="ff-range-slot">' + rangeBlock(f.range) + '</div>' +
      '<section class="ff-block"><h3>Range map</h3><div id="ff-map" class="ff-map"><p class="working">Loading the map…</p></div>' +
        '<ul class="ff-legend"><li><span class="sw june"></span>Recorded in June–July</li><li><span class="sw december"></span>December–January</li>' +
        '<li><span class="sw both"></span>Year-round</li>' + (f.seen ? '<li><span class="sw mine"></span>Your sightings</li>' : '') + '</ul>' +
        '<p id="ff-map-credit" class="ff-credit"></p></section>' +
      '<div class="ff-grid"><div>' + list('Size', f.size) + splitSizeNote(f, splitFrom) + sizeComparison(f, row) + '</div>' + list('Life', f.life) + '</div>' +
      '<div id="ff-sounds-slot">' + soundsBlock(recordings || []) + '</div>' +
      records +
      (f.links.length ? '<p class="ff-links">More: ' + f.links.map(l => '<a href="' + esc(l.url) + '">' + esc(l.label) + '</a>').join(' · ') + '</p>' : '');
  }

  // Any bird name button on the page opens its fact file
  document.addEventListener('click', e => {
    const b = e.target.closest && e.target.closest('.bird-link');
    if (b) openFactFile(b.dataset.sci, b);
  });
  $('#factfile-close').addEventListener('click', () => $('#factfile').close());
  $('#factfile').addEventListener('click', e => { if (e.target === e.currentTarget) e.currentTarget.close(); });   // a click outside the card
  $('#factfile').addEventListener('close', () => {
    // Closing the card (button, Esc or a click outside) silences any recording still playing in it
    $('#factfile').querySelectorAll('audio').forEach(a => a.pause());
    if (factOpener && document.contains(factOpener)) factOpener.focus();
  });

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
    const a = e.target.closest('#section-nav a, .mini-nav a, #section-pager a');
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

  // ---------- Test yourself: name your lifers from their stickers ----------
  const QUIZ_LENGTH = 10;
  let quiz = null;                     // { mode, level, birds, i, score, missed, answered, options }
  let quizRun = 0;                     // goes up on each Start and Reset, so a reply from an older one is ignored
  const quizBestKey = (mode, level, by) => 'lifelist.quizBest.' + (by === 'sound' ? 'sound.' : '') + mode + (mode === 'choice' ? '.' + level : '');
  const readBest = k => { try { return Number(localStorage.getItem(k)) || 0; } catch (e) { return 0; } };
  const quizSetting = name => (document.querySelector('input[name="' + name + '"]:checked') || {}).value;

  function quizReset() {
    quiz = null;
    $('#quiz-game').hidden = true;
    $('#quiz-setup').hidden = false;
    quizSettingsChanged();
  }
  function quizSettingsChanged() {
    const mode = quizSetting('quiz-mode'), level = quizSetting('quiz-level'), by = quizSetting('quiz-by');
    $('#quiz-level').hidden = mode !== 'choice';                 // difficulty is about the four names
    const best = readBest(quizBestKey(mode, level, by));
    $('#quiz-best').textContent = best ? 'Your best this way: ' + best + ' out of ' + QUIZ_LENGTH + '.' : '';
  }
  document.querySelectorAll('#quiz-setup input').forEach(r => r.addEventListener('change', quizSettingsChanged));

  // Reset: back to how the plate looks when the page loads (settings, "Quiz me on" and any round in progress)
  $('#quiz-reset').addEventListener('click', () => {
    quizRun++;
    $('#quiz-game').querySelectorAll('audio').forEach(a => a.pause());
    $('#quiz-game').innerHTML = '';
    document.querySelectorAll('#quiz-setup input[type=radio]').forEach(r => { r.checked = r.defaultChecked; });
    $('#quiz-about').value = '';
    $('#quiz-start').disabled = false;
    quizReset();
  });

  $('#quiz-start').addEventListener('click', async () => {
    if (!current) return;
    const run = ++quizRun;
    const by = quizSetting('quiz-by');
    const pool = quizPool_(current.d.lifers, checklist, stickers);
    // "Quiz me on…": the request goes through Lyrebird as an Ask your list question, and the
    // checked query picks which of your lifers to ask about (and the wrong answers come from the same group)
    const about = $('#quiz-about').value.trim();
    let scope = null, scopeText = '';
    if (about) {
      const btn = $('#quiz-start');
      btn.disabled = true;
      $('#quiz-best').textContent = 'Working out which birds you mean…';
      try {
        const ans = queryFromLyrebird_(await askLyrebird({ action: 'query', question: ('Which species have I seen that match: ' + about).slice(0, ASK.MAX_QUESTION) }));
        if (ans.status !== 'query') throw new Error(ans.reason || 'that couldn\'t be turned into a group of birds');
        const s = quizScopeQuery_(ans.query);
        if (s.problem) throw new Error(s.problem);
        const res = runQuery_(s.query, await askTables());
        const sciCol = res.columns.findIndex(c => c.field === 'scientific');
        scope = new Set(res.rows.map(r => r[sciCol]));
        scopeText = describeQuery_(s.query).split(', ')[0];     // just which birds (not the sort order or limit)
      } catch (e) {
        if (run !== quizRun) return;     // reset while Lyrebird was working
        $('#quiz-best').textContent = 'Sorry: ' + e.message;
        return;
      } finally { btn.disabled = false; }
    }
    // By ear: only birds with a recording are asked about (any bird in the group can still be a wrong answer)
    const sounds = by === 'sound' ? await loadSounds() : {};
    if (run !== quizRun) return;       // reset while Lyrebird was working
    const askable = pool.filter(sp => (!scope || scope.has(sp.sci)) && (by !== 'sound' || (sounds[sp.sci] || []).length));
    if (askable.length < 4) {
      $('#quiz-best').textContent = scope
        ? 'Only ' + askable.length + ' of your lifers match "' + about + '"' + (by === 'sound' ? ' and have a recording' : '') + '. A quiz needs at least four.'
        : by === 'sound' ? 'The sound quiz needs at least four lifers with recordings.' : 'The quiz needs at least four lifers with pictures.';
      return;
    }
    const birds = shuffled_(askable, Math.random).slice(0, QUIZ_LENGTH);
    // The four choices come from the same group as the question: "owls" gets four owls
    const choices = scope ? pool.filter(sp => scope.has(sp.sci)) : pool;
    quiz = { mode: quizSetting('quiz-mode'), level: quizSetting('quiz-level'), by, pool: choices, birds,
      // one recording per bird, chosen at random from its song and call
      recordings: by === 'sound' ? birds.map(sp => { const rs = sounds[sp.sci]; return rs[Math.floor(Math.random() * rs.length)]; }) : null,
      i: 0, score: 0, missed: [], about, scopeText, scopeSize: askable.length };
    $('#quiz-setup').hidden = true;
    $('#quiz-game').hidden = false;
    quizQuestion();
  });

  function quizQuestion() {
    const sp = quiz.birds[quiz.i], st = stickerFor_(sp, stickers);
    quiz.answered = false;
    quiz.options = quiz.mode === 'choice'
      ? quizOptions_(sp, quiz.pool, quiz.level, Math.random, x => birdShape_(x.family, x.order)) : null;
    const next = quiz.birds[quiz.i + 1];
    if (next) new Image().src = stickerFor_(next, stickers).full;   // fetch the next picture while this one is answered
    const rec = quiz.by === 'sound' ? soundInfo_(quiz.recordings[quiz.i]) : null;
    $('#quiz-game').innerHTML =
      '<div class="quiz-top"><span>Bird ' + (quiz.i + 1) + ' of ' + quiz.birds.length + '</span><span>Score: ' + quiz.score + '</span></div>' +
      // What was typed, and how many birds it matched; how it was read (the checked search) on hover
      (quiz.scopeText ? '<p class="quiz-scope" title="Read as: ' + esc(quiz.scopeText) + '">Quizzing you on “' + esc(quiz.about) + '”: ' +
        num(quiz.scopeSize) + ' of your lifers</p>' : '') +
      (rec
        // By ear: the recording, and its credit (the XC number links to the species, so it's added after answering)
        ? '<div class="quiz-sound"><div class="quiz-sound-icon" aria-hidden="true">♪</div>' +
            '<audio controls autoplay src="' + esc(rec.file) + '"></audio>' +
            '<p class="sound-credit">' + esc(rec.type) + ' · recording ' + esc(rec.credit.replace(/^XC\d+ /, '')) + '</p></div>' +
          '<figure class="quiz-picture quiz-reveal" hidden><img src="' + esc(st.full) + '" alt="" width="300" height="300"></figure>'
        : '<figure class="quiz-picture"><img src="' + esc(st.full) + '" alt="A bird to name" width="300" height="300"></figure>') +
      '<p class="quiz-ask">' + (rec ? 'Which bird is singing?' : 'What\'s this bird?') + '</p>' +
      (quiz.mode === 'choice'
        ? '<div class="quiz-options">' + quiz.options.map((o, n) =>
            '<button type="button" class="button quiz-option" data-n="' + n + '">' + esc(o.common) +
              (localName(o.i) ? '<span class="quiz-local" lang="' + esc(names.lang) + '">' + esc(localName(o.i)) + '</span>' : '') + '</button>').join('') + '</div>'
        : '<form class="quiz-typed" autocomplete="off"><label for="quiz-input" class="visually-hidden">The bird\'s name</label>' +
          '<input id="quiz-input" type="text" maxlength="80" placeholder="e.g. Eurasian Bullfinch">' +
          '<button type="submit" class="button primary">Check</button>' +
          '<button type="button" class="button quiz-giveup">I don\'t know</button></form>') +
      '<div class="quiz-feedback" aria-live="polite"></div>' +
      '<div class="quiz-nav" hidden><button type="button" class="button primary quiz-next">' +
        (quiz.i + 1 < quiz.birds.length ? 'Next bird' : 'See your score') + '</button></div>';
    const input = $('#quiz-input');
    if (input) input.focus({ preventScroll: true });
  }

  function quizAnswer(correct, note) {
    if (quiz.answered) return;
    quiz.answered = true;
    const sp = quiz.birds[quiz.i];
    if (correct) quiz.score++; else quiz.missed.push(sp);
    $('#quiz-game .quiz-top span:last-child').textContent = 'Score: ' + quiz.score;
    if (quiz.by === 'sound') {                                    // reveal the bird, and the full credit
      const fig = $('#quiz-game .quiz-reveal');
      if (fig) { fig.hidden = false; fig.querySelector('img').alt = sp.common; }
      const rec = soundInfo_(quiz.recordings[quiz.i]), credit = $('#quiz-game .quiz-sound .sound-credit');
      if (credit) credit.innerHTML = esc(rec.type) + ' · <a href="' + esc(rec.page) + '">' + esc(rec.credit.split(',')[0]) + '</a>,' + esc(rec.credit.slice(rec.credit.indexOf(',') + 1));
    }
    $('#quiz-game .quiz-feedback').innerHTML = (correct
      ? '<p class="quiz-right">Correct' + (note ? ' (' + esc(note) + ')' : '') + '!</p>'
      : '<p class="quiz-wrong">Not this time. It\'s ' + (/^[aeiou]/i.test(sp.common) ? 'an' : 'a') + ' <strong>' + esc(sp.common) + '</strong>.</p>') +
      '<p class="quiz-more">' + birdButton(sp.sci, 'Open the ' + esc(sp.common) + ' fact file') + '</p>';
    $('#quiz-game').querySelectorAll('.quiz-option, .quiz-typed input, .quiz-typed button').forEach(b => { b.disabled = true; });
    if (quiz.options) quiz.options.forEach((o, n) => {
      const b = $('#quiz-game .quiz-option[data-n="' + n + '"]');
      if (o.sci === sp.sci) b.classList.add('right');
    });
    $('#quiz-game .quiz-nav').hidden = false;
    $('#quiz-game .quiz-next').focus({ preventScroll: true });
  }

  function quizEnd() {
    const key = quizBestKey(quiz.mode, quiz.level, quiz.by), best = readBest(key), newBest = quiz.score > best;
    if (newBest) { try { localStorage.setItem(key, String(quiz.score)); } catch (e) { /* storage blocked: no record kept */ } }
    $('#quiz-game').innerHTML =
      '<div class="quiz-result"><p class="quiz-final">' + quiz.score + ' out of ' + quiz.birds.length + '</p>' +
      '<p>' + (newBest ? 'A new best!' : best ? 'Your best this way: ' + best + '.' : '') + '</p>' +
      (quiz.missed.length
        ? '<p class="quiz-missed-title">Birds to look at again:</p><ul class="quiz-missed">' + quiz.missed.map(sp =>
            '<li>' + birdIcon(sp.sci, sp.family, sp.order, 36) + birdButton(sp.sci, esc(sp.common)) + '</li>').join('') + '</ul>'
        : '<p>You named every one.</p>') +
      '<p class="quiz-again"><button type="button" class="button primary quiz-replay">Play again</button> ' +
      '<button type="button" class="button quiz-change">Change the settings</button></p></div>';
  }

  $('#quiz-game').addEventListener('click', e => {
    if (!quiz) return;
    const t = e.target.closest('button');
    if (!t) return;
    if (t.classList.contains('quiz-option')) {
      const pick = quiz.options[Number(t.dataset.n)], sp = quiz.birds[quiz.i];
      if (pick.sci !== sp.sci) t.classList.add('wrong');
      quizAnswer(pick.sci === sp.sci, '');
    } else if (t.classList.contains('quiz-giveup')) quizAnswer(false, '');
    else if (t.classList.contains('quiz-next')) {
      quiz.i++;
      if (quiz.i < quiz.birds.length) quizQuestion(); else quizEnd();
      $('#quiz-plate').scrollIntoView({ block: 'nearest' });
    } else if (t.classList.contains('quiz-replay')) $('#quiz-start').click();
    else if (t.classList.contains('quiz-change')) quizReset();
  });
  $('#quiz-game').addEventListener('submit', e => {
    e.preventDefault();
    if (!quiz || quiz.answered) return;
    const typed = $('#quiz-input').value;
    if (!typed.trim()) return;
    const res = quizCheck_(typed, quiz.birds[quiz.i], checklist, localName(quiz.birds[quiz.i].i) ? [localName(quiz.birds[quiz.i].i)] : []);
    quizAnswer(res.correct, res.note);
  });

  // ---------- Explore: birds reported in a place lately that aren't on your list ----------
  // Pick a country, then a state and county if you like; Lyrebird asks eBird which species have
  // been reported there in the last 30 days, and the page lists the ones you haven't seen.
  let exploreRegions = null;
  const exploreLoading = fetch('data/explore-regions.json').then(r => (r.ok ? r.json() : null)).then(d => { exploreRegions = d; return d; }).catch(() => null);
  const optionsHtml = (list, first) => (first ? '<option value="">' + esc(first) + '</option>' : '') +
    list.map(([code, name]) => '<option value="' + esc(code) + '">' + esc(name) + '</option>').join('');

  async function setupExplore() {
    const R = await exploreLoading;
    if (!R || !current) { $('#explore-plate').hidden = !R; return; }
    // Start on the country of your most recent lifer
    const recent = current.d.lifers.find(l => l.place);
    const st = recent && current.d.stats && current.d.stats.species[recent.i];
    const lastState = st && [...(st.states || [])].pop();
    const cc = lastState ? lastState.slice(0, 2) : 'GB';
    $('#explore-country').innerHTML = optionsHtml(R.countries);
    setPicker(R.countries.some(c => c[0] === cc) ? cc : R.countries[0][0]);
    exploreMapWorld();
  }

  // ---------- Explore's own map: click any country, then a state (and a county where eBird has them) ----------
  // Separate from the main map, which is about your list: this one is for choosing somewhere to explore.
  // The state shapes are the same files the main map zooms into (docs/data/regions/, Natural Earth);
  // their codes are the international ones eBird also uses, so most match directly, and the rest
  // (and counties) are matched by name. Every way of choosing a place (the map, the search box,
  // the menus, the trail, the main map's Explore links) goes through exploreGo, so they all agree.
  let xMap = null, xWorld = null, xStates = null;
  let xPins = null, xPinByKey = new Map();   // the sighting pins for the place being explored
  let xPinList = [];                         // the same pins' details, for the search box
  let xBirdPins = null, xBirdMarkers = [];   // one bird's other places ("See other places"), in green
  let exploreRegion = '';                    // the eBird region code being shown
  let exploreSource = null;                  // how eBird was asked about it: { region } or { near: { lat, lng, km } }
  let exploreArea = null;                    // its outline and its neighbours', to keep only sightings inside it
  const tidyName = t => String(t || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z]/g, '');
  const xStyle = { color: () => css('--rule'), base: () => css('--paper'), hover: () => css('--green-soft'), picked: () => css('--season-june') || '#e0a37c' };

  /** Makes the Explore map the first time it's needed. False if it can't be drawn (no Leaflet, or no world shapes). */
  async function ensureXMap() {
    if (xMap) return true;
    if (!window.L || !$('#explore-map')) return false;
    const world = await loadWorld().catch(() => null);
    if (!world) { $('#explore-map').hidden = true; return false; }
    if (xMap) return true;                                 // made while this one waited
    xMap = L.map('explore-map', { worldCopyJump: true, minZoom: 1, maxZoom: 11, zoomSnap: 0.25, attributionControl: false, scrollWheelZoom: false });
    if (window.ResizeObserver) new ResizeObserver(() => xMap && xMap.invalidateSize()).observe($('#explore-map'));   // wider or narrower as results come and go
    xMap.createPane('xpins').style.zIndex = 450;            // pins above the shapes, however they're redrawn
    wheelWhenWanted(xMap);
    xWorld = L.geoJSON(world, {
      style: () => ({ color: xStyle.color(), weight: 0.6, fillColor: xStyle.base(), fillOpacity: 1 }),
      onEachFeature: (f, layer) => {
        const cc = countryCode_(f.properties);
        layer.bindTooltip(esc(countryName(cc)), { sticky: true });
        layer.on('click', () => exploreGo(cc));
      },
    }).addTo(xMap);
    // A bird's name in a pin's popup goes to that bird in the list
    xMap.on('popupopen', e => e.popup.getElement().querySelectorAll('[data-goto]').forEach(b =>
      b.addEventListener('click', () => scrollToBird(b.dataset.goto))));
    return true;
  }

  /**
   * Zooming with the scroll wheel, without catching the page's scroll as it passes over a map:
   * a trackpad pinch (which browsers send as a scroll with Ctrl held), or a scroll with ⌘ or Ctrl,
   * zooms at once; a plain scroll zooms once the map has been clicked, until the pointer leaves it.
   */
  function wheelWhenWanted(m) {
    const box = m.getContainer();
    m.on('click', () => m.scrollWheelZoom.enable());
    box.addEventListener('mouseleave', () => m.scrollWheelZoom.disable());
    box.addEventListener('wheel', e => {
      if ((e.ctrlKey || e.metaKey) && !m.scrollWheelZoom.enabled()) {
        e.preventDefault();                                // not the browser's own page zoom
        m.scrollWheelZoom.enable();                        // the rest of the pinch zooms the map
      }
    }, { passive: false, capture: true });
  }

  /** The whole world again (from the trail, or Reset). Any results and pins stay. */
  async function exploreMapWorld() {
    if (!(await ensureXMap())) return;
    if (xStates) { xStates.remove(); xStates = null; }
    xWorld.setStyle({ fillColor: xStyle.base(), fillOpacity: 1, opacity: 1 });
    xMap.invalidateSize();
    xMap.fitBounds([[-55, -168], [78, 180]]);
    exploreTrail('');
  }

  async function regionFile(cc) {
    if (!regionFiles.has(cc)) {
      try { const res = await fetch('data/regions/' + cc + '.json'); regionFiles.set(cc, res.ok ? await res.json() : null); }
      catch (e) { regionFiles.set(cc, null); }
    }
    return regionFiles.get(cc);
  }

  /** eBird's code for a state on the map: the same code if eBird has it, else matched by name, else none. */
  function ebirdState(cc, code, name) {
    const states = exploreRegions.states[cc] || [];
    return (states.find(s => s[0] === code) || states.find(s => tidyName(s[1]) === tidyName(name)) || [])[0] || '';
  }

  /** The other way: the map file's [code, region] for an eBird state or county, by code, else by name. */
  function fileRegionFor(file, code) {
    if (!file) return null;
    const parts = code.split('-'), all = Object.entries(file.regions);
    const pick = (list, guess, name) => list.find(([k]) => k === guess) || list.find(([, r]) => tidyName(r.name) === tidyName(name)) || null;
    const state = pick(all.filter(([, r]) => !r.in), parts[0] + '-' + parts[1], regionName(parts[0] + '-' + parts[1]));
    if (parts.length === 2 || !state) return parts.length === 2 ? state : null;
    return pick(all.filter(([, r]) => r.in === state[0]), parts[0] + '-' + parts[2], regionName(code));
  }

  /** eBird's code for a shape clicked on the map (a county eBird doesn't list: its state). */
  function codeForShape(cc, file, parent, p) {
    if (!parent) return ebirdState(cc, p.code, p.name) || cc;
    const state = ebirdState(cc, parent, (file.regions[parent] || {}).name);
    const county = (exploreRegions.counties[state] || []).find(c => tidyName(c[1]) === tidyName(p.name));
    return county ? county[0] : state || cc;
  }

  // Outlines, worked out once each, for checking sightings are inside the place
  const polysOf = g => (!g ? [] : g.type === 'Polygon' ? [g.coordinates] : g.type === 'MultiPolygon' ? g.coordinates : []);
  const areaCache = new WeakMap();
  const areaOfRegion = r => { if (!areaCache.has(r)) areaCache.set(r, areaOf_(r.polys || [])); return areaCache.get(r); };
  let worldAreas = null;
  async function countryAreas() {
    if (!worldAreas) {
      const world = await loadWorld();
      const polys = new Map();
      (world.features || []).forEach(f => { const cc = countryCode_(f.properties); polys.set(cc, (polys.get(cc) || []).concat(polysOf(f.geometry))); });
      worldAreas = new Map([...polys].map(([cc, p]) => [cc, areaOf_(p)]));
    }
    return worldAreas;
  }

  /**
   * Where an eBird code is: its outline (sightings must be inside it), its neighbours' (a sighting
   * inside one of those doesn't count), and how to draw it. Null parts where the map has no shape.
   */
  async function placeShape(code) {
    const parts = code.split('-'), cc = parts[0];
    const countries = await countryAreas().catch(() => new Map());
    const abroad = [...countries].filter(([c]) => c !== cc).map(([, a]) => a);
    const file = await regionFile(cc);
    // How far outside the outline a coastal sighting may be: outlines get coarser from county to country
    if (parts.length === 1) return { file, area: countries.get(cc) || null, neighbours: abroad, parent: null, picked: null, marginKm: 10 };
    const hit = fileRegionFor(file, code);
    if (!hit || !(hit[1].polys || []).length) return { file, area: null, neighbours: [], parent: null, picked: null };
    const [fcode, r] = hit, regions = Object.entries(file.regions).filter(([, x]) => (x.polys || []).length);
    // Neighbours are only the areas eBird lists separately: one it doesn't (the Isles of Scilly) is part of another (Cornwall)
    const ebStates = new Set((exploreRegions.states[cc] || []).map(s => tidyName(s[1])));
    const ebCounties = new Set((exploreRegions.counties[parts[0] + '-' + parts[1]] || []).map(c => tidyName(c[1])));
    const separate = ([k, x]) => (x.in ? ebCounties.has(tidyName(x.name)) : ebStates.has(tidyName(x.name)) || !!ebirdState(cc, k, x.name));
    if (parts.length === 2) {
      const hasCounties = (exploreRegions.counties[code] || []).length && regions.some(([, x]) => x.in === fcode);
      return { file, area: areaOfRegion(r), parent: hasCounties ? fcode : null, picked: hasCounties ? null : fcode, marginKm: 5,
        neighbours: regions.filter(([k, x]) => !x.in && k !== fcode && separate([k, x])).map(([, x]) => areaOfRegion(x)).concat(abroad) };
    }
    return { file, area: areaOfRegion(r), parent: r.in, picked: fcode, marginKm: 2,
      neighbours: regions.filter(([k, x]) => k !== fcode && k !== r.in && (x.in === r.in || !x.in) && separate([k, x])).map(([, x]) => areaOfRegion(x)).concat(abroad) };
  }

  /** Draws a country's states, or one state's counties, with one picked (filled in colour). */
  function drawShapes(cc, file, parent, picked) {
    const all = Object.entries(file.regions);
    const shapes = all.filter(([, r]) => (parent ? r.in === parent : !r.in) && r.polys && r.polys.length);
    xWorld.setStyle(f => (countryCode_(f.properties) === cc ? { fillOpacity: 0, opacity: 0 } : { fillColor: xStyle.base(), fillOpacity: 0.4, opacity: 0.4 }));
    if (xStates) xStates.remove();
    xStates = L.geoJSON({ type: 'FeatureCollection', features: shapes.map(([code, r]) =>
      ({ type: 'Feature', properties: { code, name: r.name }, geometry: { type: 'MultiPolygon', coordinates: r.polys } })) }, {
      style: f => ({ color: f.properties.code === picked ? css('--green') : xStyle.color(), weight: f.properties.code === picked ? 2 : 0.8,
        fillColor: f.properties.code === picked ? xStyle.picked() : xStyle.base(), fillOpacity: f.properties.code === picked ? 0.45 : 1 }),
      onEachFeature: (f, layer) => {
        layer.bindTooltip(esc(f.properties.name), { sticky: true });
        layer.on('click', () => exploreGo(codeForShape(cc, file, parent, f.properties)));
      },
    }).addTo(xMap);
    return xStates;
  }

  /** The map for a place: its country's states (or its state's counties), it picked, zoomed to fit. */
  async function showPlaceOnMap(code, shape) {
    if (!(await ensureXMap())) return;
    const cc = code.slice(0, 2);
    xMap.invalidateSize();
    if (!shape || !shape.file) {                           // no states file: just the country, outlined
      if (xStates) { xStates.remove(); xStates = null; }
      xWorld.setStyle(f => (countryCode_(f.properties) === cc ? { fillColor: xStyle.picked(), fillOpacity: 1, opacity: 1 } : { fillColor: xStyle.base(), fillOpacity: 0.4, opacity: 0.4 }));
      xWorld.eachLayer(l => { if (countryCode_(l.feature.properties) === cc) xMap.fitBounds(l.getBounds(), { maxZoom: 6 }); });
      return;
    }
    const layer = drawShapes(cc, shape.file, shape.parent, shape.picked);
    const a = shape.area;
    const fit = code.length > 2 && a && isFinite(a.minX) ? L.latLngBounds([a.minY, a.minX], [a.maxY, a.maxX]) : layer.getBounds();
    if (fit.isValid()) xMap.fitBounds(fit, { padding: [16, 16], maxZoom: code.split('-').length === 3 ? 10 : 8 });
  }

  /**
   * Go to a place, by its eBird code (GB, GB-SCT or GB-SCT-EDH): the menus filled in, the trail,
   * the map drawn and zoomed to it, and its new birds asked for (all at once, not one after another).
   */
  let goRun = 0;
  async function exploreGo(code, opts) {
    if (!exploreRegions || !code || !current) return;
    opts = opts || {};
    const go = ++goRun;
    clearTimeout(pickerTimer);
    clearNearMe();
    setPicker(code);
    exploreTrail(code);
    if (!opts.keepSearch) { $('#explore-search').value = ''; hideSuggestions(); }
    if (opts.scroll) showSection('explore-plate', { push: true, scroll: true });
    const shapeP = placeShape(code).catch(() => null);
    // A bird searched for: its places in this area; otherwise the area's new birds
    const searching = opts.bird ? exploreBirdSearch(code, shapeP, opts.bird) : exploreSearch(code, shapeP);
    const shape = await shapeP;
    if (go === goRun) await showPlaceOnMap(code, shape);
    return searching;
  }

  // ---------- Sighting pins: where each new bird was last reported ----------
  // One pin per place, bigger with more new birds: an eBird hotspot, or a birder's own place (eBird's
  // "personal location"), shown as eBird shows it on the checklist but with no hotspot page to link to.
  const mapsLink = p => 'https://www.google.com/maps/search/?api=1&query=' + p.lat + ',' + p.lng;
  const hotspotLink = p => 'https://ebird.org/hotspot/' + encodeURIComponent(p.hotspot);
  function clearPins() {
    if (xPins) { xPins.remove(); xPins = null; }
    xPinByKey = new Map();
    xPinList = [];
    clearBirdPins();
    $('#explore-search').placeholder = SEARCH_HINT;
  }
  // The search box's hint: once there are pins, it can find their hotspots too
  const SEARCH_HINT = $('#explore-search').placeholder;
  function clearBirdPins() {
    if (xBirdPins) { xBirdPins.remove(); xBirdPins = null; }
    xBirdMarkers = [];
  }
  const linksHtml = p => (p.personal ? '<p class="pin-personal">A birder\'s own eBird location, not a hotspot.</p>' : '') +
    '<p class="pin-links"><a href="' + esc(mapsLink(p)) + '" target="_blank" rel="noopener">Open in Google Maps</a>' +
    (p.hotspot ? ' · <a href="' + esc(hotspotLink(p)) + '" target="_blank" rel="noopener">eBird hotspot page</a>' : '') + '</p>';
  /** Moves the map to a pin, opens its popup, and brings the map into view. */
  function goToMarker(m) {
    $('#explore-map').scrollIntoView({ behavior: 'smooth', block: 'center' });
    xMap.setView(m.getLatLng(), Math.max(xMap.getZoom(), 8));
    m.openPopup();
  }
  let pinsRare = false;                      // the pins are rarities, not new birds
  const pinWhat = n => pinsRare ? rarities(n) : 'new bird' + (n === 1 ? '' : 's');
  function pinPopup(pin, sci) {
    const MAX = 8, shown = pin.birds.slice(0, MAX);
    return '<div class="pin-popup"><strong>' + esc(pin.loc || 'A reported sighting') + '</strong>' +
      '<p>' + num(pin.birds.length) + ' ' + pinWhat(pin.birds.length) + ' last reported here:</p><ul>' +
      shown.map(b => '<li' + (b.sci === sci ? ' class="pin-this"' : '') + '><button type="button" class="pin-bird" data-goto="' + esc(b.sci) + '">' + esc(b.common) + '</button></li>').join('') +
      (pin.birds.length > MAX ? '<li class="pin-more">and ' + num(pin.birds.length - MAX) + ' more</li>' : '') + '</ul>' +
      linksHtml(pin) + '</div>';
  }
  function drawPins(pins, rare) {
    clearPins();
    pinsRare = !!rare;
    xPinList = pins;
    if (pins.length) $('#explore-search').placeholder = 'Another place, hotspot, bird or pin on the map';
    if (!xMap || !pins.length) return;
    const most = pins[0].birds.length;
    xPins = L.featureGroup(pins.map(pin => {
      const m = L.marker([pin.lat, pin.lng], { pane: 'xpins', keyboard: true, title: pin.loc || 'A reported sighting',
        icon: pinIcon(18 + 10 * Math.sqrt(pin.birds.length / most), css('--rust') || '#9a4a26', '#fff') });
      m.bindTooltip(esc(pin.loc || 'A reported sighting') + ': ' + num(pin.birds.length) + (pinsRare ? ' ' + rarities(pin.birds.length) : ' new'), { direction: 'top' });
      m.bindPopup(() => pinPopup(pin, m.highlight || ''), { maxWidth: 260 });
      m.on('popupclose', () => { m.highlight = ''; });
      xPinByKey.set(pin.key, m);
      return m;
    })).addTo(xMap);
    const b = xPins.getBounds();                         // keep the map where it is if every pin is already in view
    if (b.isValid() && !xMap.getBounds().contains(b)) xMap.fitBounds(b, { padding: [20, 20], maxZoom: 9 });
  }
  /** A bird's 📍 button: up to the map, centred on its pin, with its popup open and the bird marked. */
  function showPin(key, sci) {
    const m = xPinByKey.get(key);
    if (!m) return;
    m.highlight = sci;
    goToMarker(m);
  }

  // ---------- "See other places": everywhere one bird was reported in the place, in the last 30 days ----------
  // eBird's list of the place's birds gives each one's latest sighting only, so the rest are asked
  // for one bird at a time, when wanted (one request, not one per bird up front).
  /** One species' places from Lyrebird, kept to the area being explored (eBird sometimes files neighbouring ones under it). */
  function speciesPlaces(reply) {
    const places = reply.places.filter(insideHere);
    return { places, away: reply.places.length - places.length };
  }
  const exploreDate = d => { const t = new Date(String(d) + 'T12:00:00'); return isNaN(t) ? String(d || '') : date(t); };
  /** The list of a species' places, newest first, each with its 📍 (and the just-outside ones counted). */
  function placesListHtml(reply) {
    const { places, away } = speciesPlaces(reply);
    return (places.length
        ? '<p>Reported at ' + num(places.length) + ' place' + (places.length === 1 ? '' : 's') + ' in the last ' + reply.days + ' days' +
            (places.length > 1 ? ', latest first:' : ':') + '</p><ol>' +
          places.map((p, n) => '<li>' + esc(p.loc || 'A reported sighting') + ' <span class="explore-when">' + esc(exploreDate(p.date)) + '</span> ' +
            '<button type="button" class="text-button explore-pin" data-bpin="' + n + '" aria-label="Show ' + esc(p.loc || 'this place') + ' on the map">📍 Map</button></li>').join('') + '</ol>'
        : '<p>No places to show.</p>') +
      (away && !(exploreSource || {}).near ? '<p class="explore-when">' + num(away) + ' more place' + (away === 1 ? '' : 's') + ' just outside ' + esc(inSentence(exploreRegion)) + ' not shown.</p>' : '');
  }
  /** Pins for a species' places (green for "See other places", rust for a bird searched for), the map fitted to them. */
  function markPlaces(places, common, colour, radius) {
    clearBirdPins();
    if (!xMap || !places.length) return;
    xBirdMarkers = places.map(p => L.marker([p.lat, p.lng], { pane: 'xpins', keyboard: true, title: p.loc || 'A reported sighting',
      icon: pinIcon(radius * 3, colour, '#fff') }).bindTooltip(esc(p.loc || 'A reported sighting'), { direction: 'top' })
      .bindPopup('<div class="pin-popup"><strong>' + esc(p.loc || 'A reported sighting') + '</strong><p>' + esc(common) + ' reported here ' + esc(exploreDate(p.date)) + '.</p>' + linksHtml(p) + '</div>', { maxWidth: 260 }));
    xBirdPins = L.featureGroup(xBirdMarkers).addTo(xMap);
    const b = xBirdPins.getBounds();
    if (b.isValid() && !xMap.getBounds().contains(b)) xMap.fitBounds(b, { padding: [20, 20], maxZoom: 9 });
  }

  // ---------- A bird searched for: where it's been reported in the area, in the last 30 days ----------
  let exploreBird = null;                    // the species being shown (a checklist species), or null
  async function exploreBirdSearch(region, shapeP, sp) {
    const run = ++exploreRun, out = $('#explore-result'), name = inSentence(region);
    exploreRegion = region; exploreArea = null; exploreSource = { region }; exploreBird = sp;
    out.innerHTML = '<p class="working">Finding where ' + esc(sp.common) + ' has been reported in ' + esc(name) + ' lately…</p>' + skeleton('rows', 4);
    clearPins();
    $('#explore-loading').hidden = false;
    try {
      let [reply, shape] = await Promise.all([askLyrebird({ action: 'recent', region, species: sp.code }), shapeP]);
      if (run !== exploreRun) return;
      if (!reply || !reply.ok || !Array.isArray(reply.places)) throw new Error((reply && reply.message) || 'no answer');
      exploreArea = shape && shape.area ? shape : null;
      // An area eBird files nothing under: ask around its outline instead (as for its new birds)
      const near = !reply.places.length && region.length > 2 && circleAround(exploreArea);
      if (near) {
        const around = await askLyrebird({ action: 'recent', near, species: sp.code });
        if (run !== exploreRun) return;
        if (around && around.ok && Array.isArray(around.places)) { reply = around; exploreSource = { near }; }
      }
      const { places } = speciesPlaces(reply);
      const mine = current.d.lifers.find(l => l.i === sp.i);
      // Nothing here: offer the bigger areas it's in (the state, then the country)
      const parts = region.split('-'), wider = parts.slice(0, -1).map((_, k) => parts.slice(0, k + 1).join('-')).reverse();
      out.innerHTML = '<div class="explore-bird-head">' + birdIcon(sp.sci, sp.family, sp.order, 56) + '<div><h3>' + birdButton(sp.sci, esc(sp.common)) + localNameHtml(sp.i) +
          ' <span class="sci">' + esc(sp.sci) + '</span></h3><p class="explore-when">' +
          (mine ? 'On your list since ' + esc(date(mine.date)) : 'Not on your list yet') + ' · in ' + esc(name) + '</p></div></div>' +
        (places.length ? placesListHtml(reply)
          : '<p>No reports of ' + esc(sp.common) + ' in ' + esc(name) + ' in the last ' + reply.days + ' days.' +
            (wider.length ? ' Try a bigger area: ' + wider.map(c => '<button type="button" class="text-button" data-bird-in="' + esc(c) + '">' +
              esc(inSentence(c)) + '</button>').join(' or ') + '.' : '') + '</p>');
      markPlaces(places, sp.common, css('--rust') || '#9a4a26', 7);
    } catch (err) {
      if (run !== exploreRun) return;
      out.innerHTML = '<p class="ai-note">Sorry, its sightings couldn\'t be fetched just now (' + esc(err.message) + ').</p>';
    } finally {
      if (run === exploreRun) $('#explore-loading').hidden = true;
      redrawTrail();
    }
  }

  async function showOtherPlaces(btn) {
    const li = btn.closest('li'), box = li.querySelector('.explore-places');
    const open = !box.hidden;
    document.querySelectorAll('#explore-result .explore-places').forEach(b => { b.hidden = true; b.innerHTML = ''; });
    document.querySelectorAll('#explore-result .explore-more').forEach(b => { b.setAttribute('aria-expanded', 'false'); b.textContent = 'See other places'; });
    clearBirdPins();
    if (open) return;                                    // the second click closes it
    const run = exploreRun, sci = btn.dataset.sci, common = btn.dataset.common;
    btn.setAttribute('aria-expanded', 'true');
    btn.textContent = 'Hide other places';
    box.hidden = false;
    box.innerHTML = '<p class="working">Finding everywhere it\'s been reported…</p>' + skeleton('text', 3);
    try {
      const reply = await askLyrebird(Object.assign({ action: 'recent', species: btn.dataset.code }, exploreSource || { region: exploreRegion }));
      if (run !== exploreRun || box.hidden) return;      // a new search, or closed, meanwhile
      if (!reply || !reply.ok || !Array.isArray(reply.places)) throw new Error((reply && reply.message) || 'no answer');
      const { places } = speciesPlaces(reply);
      box.innerHTML = placesListHtml(reply);
      markPlaces(places, common, css('--green-soft') || '#4f7a5a', 6);
      redrawTrail();
    } catch (err) {
      if (run !== exploreRun || box.hidden) return;
      box.innerHTML = '<p class="ai-note">Sorry, the other places couldn\'t be fetched just now (' + esc(err.message) + ').</p>';
    }
  }

  $('#explore-result').addEventListener('click', e => {
    const more = e.target.closest('.explore-more');
    if (more) { showOtherPlaces(more); return; }
    const wider = e.target.closest('[data-bird-in]');
    if (wider && exploreBird) { exploreGo(wider.dataset.birdIn, { bird: exploreBird, keepSearch: true }); return; }
    const bp = e.target.closest('[data-bpin]');
    if (bp) { const m = xBirdMarkers[Number(bp.dataset.bpin)]; if (m) goToMarker(m); return; }
    const b = e.target.closest('[data-pin]');
    if (b) showPin(b.dataset.pin, b.dataset.sci);
  });

  // ---------- Search for a place: any country, state or county, or a hotspot pinned on the map ----------
  let placeItems = null;                 // every place Explore knows (about 4,200), made on first use
  function allPlaces() {
    if (placeItems || !exploreRegions) return placeItems || [];
    const R = exploreRegions, stateName = new Map();
    // Countries where you've seen birds, so their places come first when names are equal ("Florida")
    const home = new Set(current && current.d.stats ? Object.values(current.d.stats.species).flatMap(st => [...(st.states || [])].map(x => String(x).slice(0, 2))) : []);
    placeItems = R.countries.map(([code, name]) => ({ kind: 'country', code, name, where: 'Country', home: home.has(code) }));
    Object.entries(R.states).forEach(([cc, list]) => list.forEach(([code, name]) => {
      stateName.set(code, name);
      placeItems.push({ kind: 'state', code, name, where: countryName(cc), home: home.has(cc) });
    }));
    Object.entries(R.counties).forEach(([state, list]) => list.forEach(([code, name]) =>
      placeItems.push({ kind: 'county', code, name, where: (stateName.get(state) || state) + ', ' + countryName(state.slice(0, 2)), home: home.has(state.slice(0, 2)) })));
    return placeItems;
  }
  // Every species with an eBird code, so a bird can be searched for too: yours first ("bittern" finds the one
  // you've seen before the other eight), then the rest. Made again for each new list.
  let birdItems = null, birdItemsFor = null;
  const allBirds = () => {
    if (birdItems && birdItemsFor === current) return birdItems;
    const mine = new Set(current ? current.d.lifers.map(l => l.i) : []);
    birdItemsFor = current;
    return (birdItems = checklist.species.filter(sp => sp.code && !sp.extinct)
      .map(sp => ({ kind: 'bird', name: sp.common, where: sp.sci, i: sp.i, home: mine.has(sp.i) })));
  };
  // eBird's hotspots, for the state being explored (or the country, if it has no states, or around you):
  // asked for once you start searching, not before, and kept for the visit. England alone has 15,000.
  const hotspotLists = new Map();          // key → { status: 'loading' | 'ready' | 'failed', items, more }
  function hotspotScope() {
    if (exploreLast && exploreLast.spot && exploreLast.spot.scope) return exploreLast.spot.scope;   // still the list it came from
    if (exploreLast && exploreLast.nearMe) {
      const n = exploreLast.nearMe;
      return { key: 'near:' + n.lat + ',' + n.lng, ask: { near: n }, name: 'near you', region: '' };
    }
    const code = (exploreLast && exploreLast.scope) || pickerCode();
    if (!code) return null;
    const region = code.split('-').slice(0, 2).join('-');
    return { key: region, ask: { region }, name: inSentence(region), region };
  }
  function hotspotsFor(scope) {
    if (!scope) return null;
    let got = hotspotLists.get(scope.key);
    if (got) return got;
    got = { status: 'loading', items: [], more: false };
    hotspotLists.set(scope.key, got);
    askLyrebird(Object.assign({ action: 'hotspots' }, scope.ask)).then(reply => {
      if (!reply || !reply.ok || !Array.isArray(reply.hotspots)) throw new Error((reply && reply.message) || 'no answer');
      got.items = reply.hotspots.map(([id, name, lat, lng, species, area]) => ({ kind: 'hotspot', id, name, lat, lng, species, weight: species, scope,
        where: (species ? num(species) + ' species' : 'eBird hotspot') + ' · ' + (area ? regionName(area) : scope.region ? regionName(scope.region) : 'near you') }));
      got.more = !!reply.more;
      got.status = 'ready';
    }).catch(() => { got.status = 'failed'; hotspotLists.delete(scope.key); })
      .then(() => { if (document.activeElement === $('#explore-search') && $('#explore-search').value.trim().length >= 2) showSuggestions(); });
    return got;
  }
  $('#explore-search').addEventListener('focus', () => hotspotsFor(hotspotScope()));

  let suggestions = [], suggestAt = -1;
  function showSuggestions() {
    const typed = $('#explore-search').value;
    const hs = hotspotsFor(hotspotScope());
    const hotspots = hs && hs.status === 'ready' ? hs.items : [];
    const listed = new Set(hotspots.map(h => h.id));
    // A pinned hotspot is found in the hotspots group (where choosing it shows all its birds); the pins
    // group keeps birders' own places, and hotspots outside the list being searched
    const pins = xPinList.filter(p => !p.hotspot || !listed.has(p.hotspot)).map(p => ({ kind: 'pin', key: p.key, name: p.loc || 'A reported sighting',
      where: (p.personal ? 'A birder\'s own place' : 'Hotspot') + ' on the map · ' + num(p.birds.length) + ' ' + pinWhat(p.birds.length) }));
    // In groups (pins, hotspots, places, birds), each under its heading, the best-matching group first
    const groups = searchGroups_(pins.concat(hotspots, allPlaces(), allBirds()), typed, 5);
    const loadingNote = hs && hs.status === 'loading' && typed.trim().length >= 2
      ? '<li class="xs-head" role="presentation">eBird hotspots</li><li class="xs-none">Finding the hotspots in ' + esc(hotspotScope().name) + '…</li>' : '';
    suggestions = groups.flatMap(g => g.items);
    suggestAt = suggestions.length ? 0 : -1;
    const list = $('#explore-suggest');
    let n = 0;
    const optionHtml = x => {
      const k = n++;
      return '<li role="option" id="xs-' + k + '" data-n="' + k + '"' + (k === suggestAt ? ' aria-selected="true"' : '') + '>' +
        (x.kind === 'pin' ? '📍 ' : x.kind === 'hotspot' ? '<span class="xs-spot" aria-hidden="true">◉</span> ' : x.kind === 'bird' ? birdIcon(x.where, checklist.species[x.i].family, checklist.species[x.i].order, 22) + ' ' : '') +
        '<strong>' + esc(x.name) + '</strong> <span' + (x.kind === 'bird' ? ' class="sci"' : '') + '>' + esc(x.where) + '</span></li>';
    };
    list.innerHTML = suggestions.length || loadingNote
      ? groups.map(g => '<li class="xs-head" role="presentation">' + esc(g.label) + '</li>' + g.items.map(optionHtml).join('')).join('') + loadingNote
      : (typed.trim().length >= 2 ? '<li class="xs-none">No places, hotspots or birds match that</li>' : '');
    list.hidden = !list.innerHTML;
    $('#explore-search').setAttribute('aria-expanded', String(!list.hidden));
    $('#explore-search').setAttribute('aria-activedescendant', suggestAt >= 0 ? 'xs-' + suggestAt : '');
  }
  function moveSuggestion(by) {
    if (!suggestions.length) return;
    suggestAt = (suggestAt + by + suggestions.length) % suggestions.length;
    document.querySelectorAll('#explore-suggest [role=option]').forEach((li, n) => li.setAttribute('aria-selected', String(n === suggestAt)));
    $('#explore-search').setAttribute('aria-activedescendant', 'xs-' + suggestAt);
  }
  function hideSuggestions() {
    $('#explore-suggest').hidden = true;
    $('#explore-search').setAttribute('aria-expanded', 'false');
  }
  async function chooseSuggestion(x) {
    if (!x) return;
    hideSuggestions();
    $('#explore-search').value = x.name;
    if (x.kind === 'pin') { showPin(x.key, ''); return; }
    if (x.kind === 'hotspot') { exploreHotspot(x); return; }
    if (x.kind === 'bird') { exploreGo(pickerCode(), { bird: checklist.species[x.i], keepSearch: true }); return; }   // where it's been, in the area chosen
    exploreGo(x.code, { keepSearch: true });
  }
  $('#explore-search').addEventListener('input', showSuggestions);
  $('#explore-search').addEventListener('keydown', e => {
    if (e.key === 'ArrowDown') { e.preventDefault(); if ($('#explore-suggest').hidden) showSuggestions(); else moveSuggestion(1); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); moveSuggestion(-1); }
    else if (e.key === 'Enter') { e.preventDefault(); chooseSuggestion(suggestions[suggestAt]); }
    else if (e.key === 'Escape') hideSuggestions();
  });
  $('#explore-search').addEventListener('blur', () => setTimeout(hideSuggestions, 150));
  $('#explore-suggest').addEventListener('mousedown', e => {      // mousedown: before the box loses focus
    const li = e.target.closest('[data-n]');
    if (!li) return;
    e.preventDefault();
    chooseSuggestion(suggestions[Number(li.dataset.n)]);
  });

  /** "World › United Kingdom › Scotland › Edinburgh": where you are, each step a way back up. */
  function exploreTrail(code) {
    const parts = code ? code.split('-') : [];
    const steps = parts.map((_, n) => parts.slice(0, n + 1).join('-')).map(c => [c, c.length === 2 ? countryName(c) : regionName(c)]);
    $('#explore-trail').innerHTML = (steps.length ? '<button type="button" class="text-button" data-xgo="world">World</button>' : '<span>Click a country, or search</span>') +
      steps.map((s, i) => ' › ' + (i < steps.length - 1 ? '<button type="button" class="text-button" data-xgo="' + esc(s[0]) + '">' + esc(s[1]) + '</button>' : '<strong>' + esc(s[1]) + '</strong>')).join('');
  }
  $('#explore-trail').addEventListener('click', e => {
    const b = e.target.closest('[data-xgo]');
    if (!b) return;
    if (b.dataset.xgo === 'world') { clearNearMe(); exploreMapWorld(); } else exploreGo(b.dataset.xgo);
  });

  // ---------- The menus: they follow the map and the search, and choosing in them goes there ----------
  function exploreCountryChanged() {
    const R = exploreRegions, cc = $('#explore-country').value;
    $('#explore-state').innerHTML = optionsHtml((R.states[cc] || []), 'All of it');
    $('#explore-state').disabled = !(R.states[cc] || []).length;
    exploreStateChanged();
  }
  function exploreStateChanged() {
    const list = exploreRegions.counties[$('#explore-state').value] || [];
    $('#explore-county').innerHTML = optionsHtml(list, 'All of it');
    $('#explore-county-box').hidden = !list.length;
  }
  /** Fills in the three menus for an eBird code, without going anywhere. */
  function setPicker(code) {
    const parts = code.split('-');
    $('#explore-country').value = parts[0];
    exploreCountryChanged();
    if (parts.length >= 2) { $('#explore-state').value = parts[0] + '-' + parts[1]; exploreStateChanged(); }
    if (parts.length === 3) $('#explore-county').value = code;
  }
  const pickerCode = () => $('#explore-county').value || $('#explore-state').value || $('#explore-country').value;
  // A short pause after a menu changes, so choosing a country then a state asks eBird once, not twice
  let pickerTimer = 0;
  const pickerChanged = () => { clearTimeout(pickerTimer); pickerTimer = setTimeout(() => exploreGo(pickerCode()), 600); };
  $('#explore-country').addEventListener('change', () => { exploreCountryChanged(); pickerChanged(); });
  $('#explore-state').addEventListener('change', () => { exploreStateChanged(); pickerChanged(); });
  $('#explore-county').addEventListener('change', pickerChanged);
  $('#explore-form').addEventListener('submit', e => { e.preventDefault(); exploreGo(pickerCode()); });

  /** A place's name as it reads mid-sentence: "the United Kingdom", "Suffolk". */
  const inSentence = code => (code.length === 2 ? countryInSentence_(code, regionName(code)) : regionName(code));
  const regionName = code => {
    const R = exploreRegions, all = R.countries.concat(R.states[code.slice(0, 2)] || [], ...Object.values(R.counties));
    const hit = all.find(r => r[0] === code);
    return hit ? hit[1] : code;
  };

  let exploreRun = 0;                  // goes up on each search and Reset, so a reply from an older one is ignored
  $('#explore-reset').addEventListener('click', () => {
    exploreRun++;
    goRun++;
    clearTimeout(pickerTimer);
    $('#explore-result').innerHTML = '';
    $('#explore-search').value = '';
    hideSuggestions();
    clearPins();
    clearNearMe();
    exploreArea = null;
    exploreLast = null;
    $('#explore-loading').hidden = true;
    setupExplore();                      // the country of your latest lifer, and the world map
  });

  /** Takes you to a bird in the list (from a pin's popup), and briefly highlights it. */
  function scrollToBird(sci) {
    const li = [...document.querySelectorAll('#explore-result li[data-sci]')].find(x => x.dataset.sci === sci);
    if (!li) return;
    li.scrollIntoView({ behavior: 'smooth', block: 'center' });
    li.classList.remove('flash');
    void li.offsetWidth;                 // restart the highlight if it's already running
    li.classList.add('flash');
  }

  /** One bird in the list: its picture, name, latest sighting (with its pin), and "See other places". */
  function exploreBirdLi(b, pinOf, rare) {
    const sp = checklist.species[b.i];
    return '<li data-sci="' + esc(b.sci) + '">' + birdIcon(b.sci, sp.family, sp.order, 32) + '<div class="explore-bird">' + birdButton(b.sci, esc(b.common)) +
      (rare && !b.seen ? '<span class="explore-new">New for you</span>' : '') + localNameHtml(b.i) +
      '<span class="explore-when">Last reported ' + esc(exploreDay(b.date)) + (b.loc ? ' · ' + esc(b.loc) : '') + '</span>' +
      // The links on a row of their own, always in the same order, so they line up from card to card
      '<span class="explore-actions">' +
      (sp.code ? '<button type="button" class="text-button explore-more" aria-expanded="false" data-code="' + esc(sp.code) + '" data-sci="' + esc(b.sci) + '" data-common="' + esc(b.common) + '">See other places</button>' : '') +
      (pinOf && pinOf.has(b.sci) ? '<button type="button" class="text-button explore-pin" data-pin="' + esc(pinOf.get(b.sci)) + '" data-sci="' + esc(b.sci) + '"' +
        ' aria-label="Show where ' + esc(b.common) + ' was last reported on the map">📍 Map</button>' : '') + '</span>' +
      (sp.code ? '<div class="explore-places" hidden></div>' : '') + '</div></li>';
  }
  const exploreDay = d => { const t = new Date(String(d) + 'T12:00:00'); return isNaN(t) ? String(d || '') : date(t); };   // the raw date if it can't be read

  /** A circle around an area's outline, for eBird's "near a point" (null if it's wider than eBird's 50 km). */
  function circleAround(shape) {
    const a = shape && shape.area;
    if (!a || !isFinite(a.minX)) return null;
    const lat = (a.minY + a.maxY) / 2, lng = (a.minX + a.maxX) / 2;
    const km = Math.ceil(Math.hypot((a.maxX - a.minX) * 111.32 * Math.cos(lat * Math.PI / 180), (a.maxY - a.minY) * 110.57) / 2 + 2);
    return km <= 50 ? { lat, lng, km } : null;
  }

  /**
   * Is a sighting inside the place being explored? Yes if the map has no outline for it. One with no
   * position (rare: eBird gave a bad one): yes if eBird filed it under the place, but not if it came
   * from the circle around it (it could be anywhere in that).
   */
  const insideHere = o => (o.lat === undefined || o.lat === null) ? !(exploreSource || {}).near
    : !exploreArea || placeInArea_(o.lat, o.lng, exploreArea.area, exploreArea.neighbours, exploreArea.marginKm, (exploreSource || {}).near ? 10 : Infinity);

  /** Asks eBird (through Lyrebird) for a place's birds, keeps the ones inside it, and lists and pins the new ones. */
  // New for you (the birds you haven't seen) or Rarities (what eBird flags as unusual there, seen or not)
  let exploreMode = 'new';
  let exploreLast = null;              // the last area listed, to list again when the switch changes: { region, shapeP }, { nearMe } or { spot, scope }
  const rarities = n => n === 1 ? 'rarity' : 'rarities';

  /**
   * Asks eBird (through Lyrebird) for a place's birds, keeps the ones inside it, and lists and pins
   * the new ones (or the rarities). With other.nearMe ({ lat, lng, km }), the birds around you instead;
   * with other.spot (a hotspot from the search box), the birds reported at that one hotspot.
   */
  async function exploreSearch(region, shapeP, other) {
    other = other || {};
    const nearMe = other.nearMe, spot = other.spot;
    exploreLast = nearMe ? { nearMe } : spot ? { spot, scope: other.scope } : { region, shapeP };
    const run = ++exploreRun, out = $('#explore-result'), rare = exploreMode === 'rare';
    const name = nearMe ? 'your area' : spot ? spot.name : inSentence(region);
    const where = nearMe ? 'within ' + nearMe.km + ' km of you' : (spot ? 'at ' : 'in ') + name;
    exploreBird = null;
    exploreRegion = nearMe ? '' : spot ? other.scope || '' : region;
    exploreArea = null;
    out.innerHTML = '<p class="working">Asking eBird ' + (rare ? 'about rarities' : 'what\'s been seen') + ' ' + esc(where) + ' lately…</p>' + skeleton('rows', 6);
    clearPins();
    $('#explore-loading').hidden = false;
    try {
      const ask = Object.assign({ action: 'recent' }, nearMe ? { near: nearMe } : { region: spot ? spot.id : region }, rare ? { notable: true } : {});
      let [reply, shape] = await Promise.all([askLyrebird(ask), shapeP]);
      if (run !== exploreRun) return;     // reset, or another place picked, while eBird was answering
      if (!reply || !reply.ok) throw new Error((reply && reply.message) || 'no answer');
      if (rare && !reply.notable) throw new Error('this Lyrebird is too old to know about rarities');
      exploreArea = !nearMe && !spot && shape && shape.area ? shape : null;
      // "See other places" from a hotspot looks across its state (or around you, if that's where it came from)
      exploreSource = nearMe ? { near: nearMe } : spot ? (spot.scope && spot.scope.ask.near ? { near: spot.scope.ask.near } : { region: exploreRegion }) : { region };
      // Some areas have nothing filed under them (eBird counts all of Lothian as "Edinburgh"): then ask
      // for everything within a circle around the area's outline, and keep what's inside it
      // (for rarities, an empty list is just a quiet month, so there's no telling: ask anyway)
      const near = !nearMe && !spot && !(reply.species || []).length && region.length > 2 && circleAround(exploreArea);
      if (near) {
        const around = await askLyrebird(Object.assign({ action: 'recent', near }, rare ? { notable: true } : {}));
        if (run !== exploreRun) return;
        if (around && around.ok && (around.species || []).length) { reply = around; exploreSource = { near }; }
      }
      // eBird sometimes files a sighting under a neighbouring area: only the ones inside this one count
      // (around you, everything eBird found within the circle counts)
      const all = reply.species || [];
      const inside = nearMe || spot ? all : all.filter(insideHere), outside = exploreSource.near || spot ? [] : all.filter(o => !insideHere(o));
      const seen = new Set(current.d.lifers.map(l => l.i)), opts = { all: rare };
      const r = exploreList_({ species: inside }, checklist, seen, opts), away = exploreList_({ species: outside }, checklist, seen, opts);
      const pins = explorePins_(r.families);
      const pinOf = new Map();                       // which pin each bird is on
      pins.forEach(p => p.birds.forEach(b => pinOf.set(b.sci, p.key)));
      const awayBirds = away.families.flatMap(f => f.birds);
      const shown = r.families.reduce((n, f) => n + f.birds.length, 0);
      const pinsLine = pins.length && !spot ? ' The map shows where they were last reported: ' + num(pins.length) + ' place' + (pins.length === 1 ? '' : 's') + '.' : '';
      const summary = rare
        ? '<strong>' + num(shown) + ' ' + rarities(shown) + '</strong> reported ' + esc(where) + ' in the last ' + reply.days + ' days' +
          (shown ? ', ' + num(r.newCount) + ' of ' + (shown === 1 ? 'it' : 'them') + ' new for you.' : '.') + (shown ? pinsLine : '')
        : '<strong>' + num(r.newCount) + ' of the ' + num(r.total) + ' species</strong> reported ' + esc(where) + ' in the last ' + reply.days + ' days ' +
          (r.newCount === 1 ? 'is' : 'are') + ' new for you.' + pinsLine;
      out.innerHTML = '<p class="explore-summary">' + summary + '</p>' +
        (spot ? '<p class="ai-note">' + (spot.species ? num(spot.species) + ' species have been recorded here altogether. ' : '') +
          '<a href="' + esc(hotspotLink({ hotspot: spot.id })) + '" target="_blank" rel="noopener">' + esc(spot.name) + ' on eBird</a> · ' +
          '<a href="' + esc(mapsLink(spot)) + '" target="_blank" rel="noopener">Google Maps</a></p>' : '') +
        (rare && shown ? '<p class="ai-note">eBird flags a sighting as notable when the bird is unusual for the place or the time of year. Many haven\'t been checked by its reviewers yet.</p>' : '') +
        (exploreSource.near && !nearMe && !spot ? '<p class="ai-note">eBird doesn\'t file any sightings under ' + esc(name) + ' (it counts them as part of a neighbouring area), so these are the sightings within ' + esc(name) + '\'s boundary.</p>' : '') +
        (r.families.length ? r.families.map(f =>
          '<section class="explore-family kind-' + (rare ? 'species' : 'lifer') + '"><h3>' + esc(f.family) + ' <span class="sci">' + esc(f.familyLatin) + '</span></h3><ul>' +
          f.birds.map(b => exploreBirdLi(b, pinOf, rare)).join('') + '</ul></section>').join('')
          : '<p class="ai-note">' + (rare ? 'No rarities reported ' + esc(where) + ' lately.' : r.total ? 'You\'ve seen every species reported here lately. Impressive!' : 'Nothing reported ' + esc(where) + ' in the last ' + reply.days + ' days.') + '</p>') +
        (awayBirds.length ? '<details class="explore-away"><summary>' + num(awayBirds.length) + ' more ' + (rare ? rarities(awayBirds.length) : 'new bird' + (awayBirds.length === 1 ? '' : 's')) +
            ' last reported just outside ' + esc(name) + '</summary><p class="ai-note">eBird counts these as ' + esc(name) + ' birds, but their latest sighting was just over the boundary. ' +
            'Use "See other places" to check whether they\'ve also been seen inside ' + esc(name) + '.</p><ul>' + awayBirds.map(b => exploreBirdLi(b, null, rare)).join('') + '</ul></details>' : '');
      drawPins(pins, rare);
      if (nearMe) showNearMe(nearMe);
      if (spot && xMap) xMap.setView([spot.lat, spot.lng], 11);
    } catch (err) {
      if (run !== exploreRun) return;
      out.innerHTML = '<p class="ai-note">Sorry, the sightings couldn\'t be fetched just now (' + esc(err.message) + ').</p>';
    } finally {
      if (run === exploreRun) $('#explore-loading').hidden = true;
      redrawTrail();
    }
  }

  // The switch: list the same area again, the other way
  function setExploreMode(mode) {
    exploreMode = mode;
    const sw = $('.explore-mode');
    sw.dataset.mode = mode;
    sw.querySelectorAll('button').forEach(b => { b.setAttribute('aria-checked', String(b.dataset.xmode === mode)); b.tabIndex = b.dataset.xmode === mode ? 0 : -1; });
    if (exploreLast && exploreLast.nearMe) exploreSearch(null, null, { nearMe: exploreLast.nearMe });
    else if (exploreLast && exploreLast.spot) exploreSearch(null, null, { spot: exploreLast.spot, scope: exploreLast.scope });
    else if (exploreLast && exploreLast.region) exploreSearch(exploreLast.region, exploreLast.shapeP);
  }
  $('.explore-mode').addEventListener('click', e => {
    const b = e.target.closest('button[data-xmode]');
    if (b && b.dataset.xmode !== exploreMode) setExploreMode(b.dataset.xmode);
  });
  $('.explore-mode').addEventListener('keydown', e => {
    if (!['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'].includes(e.key)) return;
    e.preventDefault();
    setExploreMode(exploreMode === 'new' ? 'rare' : 'new');
    $('.explore-mode [data-xmode="' + exploreMode + '"]').focus();
  });

  // ---------- One hotspot, chosen in the search box: the birds reported there ----------
  function exploreHotspot(h) {
    goRun++;
    clearTimeout(pickerTimer);
    clearPins();
    const scope = h.scope && h.scope.region;
    if (scope) {
      exploreTrail(scope);                 // the state (or country) it's in, then the hotspot
      $('#explore-trail').innerHTML = $('#explore-trail').innerHTML.replace(/<strong>(.*?)<\/strong>$/, '<button type="button" class="text-button" data-xgo="' + esc(scope) + '">$1</button>') +
        ' › <strong>' + esc(h.name) + '</strong>';
    } else {
      $('#explore-trail').innerHTML = '<button type="button" class="text-button" data-xgo="world">World</button> › Around you › <strong>' + esc(h.name) + '</strong>';
    }
    exploreSearch(null, null, { spot: h, scope: scope || '' });
  }

  // ---------- Around me: the birds within 25 km of where you are ----------
  // Your browser asks you first. The position is rounded to 2 decimal places (about a kilometre)
  // before it leaves the page, and only goes to Lyrebird (and on to eBird); nothing keeps it.
  const NEAR_ME_KM = 25;
  let xNearCircle = null;
  function clearNearMe() { if (xNearCircle) { xNearCircle.remove(); xNearCircle = null; } }
  async function showNearMe(near) {
    if (!(await ensureXMap())) return;
    if (xStates) { xStates.remove(); xStates = null; }
    xWorld.setStyle({ fillColor: xStyle.base(), fillOpacity: 1, opacity: 1 });
    clearNearMe();
    xNearCircle = L.circle([near.lat, near.lng], { radius: near.km * 1000, color: css('--green') || '#2f5d46', weight: 1.5, fill: false, dashArray: '4 4', interactive: false }).addTo(xMap);
    xMap.invalidateSize();
    xMap.fitBounds(xNearCircle.getBounds(), { padding: [12, 12] });
  }
  $('#explore-near').addEventListener('click', () => {
    const out = $('#explore-result');
    if (!navigator.geolocation) { out.innerHTML = '<p class="ai-note">This browser can\'t tell where you are. Search for a place instead.</p>'; return; }
    const run = ++goRun;
    exploreRun++;                        // anything still on its way from before is ignored
    clearPins();
    $('#explore-search').value = '';
    hideSuggestions();
    $('#explore-trail').innerHTML = '<button type="button" class="text-button" data-xgo="world">World</button> › <strong>Around you</strong>';
    out.innerHTML = '<p class="working">Finding where you are (your browser will ask first)…</p>';
    navigator.geolocation.getCurrentPosition(pos => {
      if (run !== goRun) return;
      const round = x => Math.round(x * 100) / 100;
      exploreSearch(null, null, { nearMe: { lat: round(pos.coords.latitude), lng: round(pos.coords.longitude), km: NEAR_ME_KM } });
    }, err => {
      if (run !== goRun) return;
      out.innerHTML = '<p class="ai-note">' + (err.code === 1 ? 'No problem: your location stays private. Search for a place instead.' : 'Your location couldn\'t be found just now. Search for a place instead.') + '</p>';
    }, { maximumAge: 10 * 60 * 1000, timeout: 15000 });
  });

  // ---------- Names to check: suggestions, Accept, Don't count it, Undo ----------
  const commonName = sci => { const i = checklist.bySci.get(String(sci).toLowerCase()); return i === undefined ? '' : checklist.species[i].common; };

  function renderNameFixes(d) {
    const fixes = getFixes();
    $('#unmatched-plate').hidden = !d.unmatched.length && !fixes.size;
    $('#section-nav a[href="#unmatched-plate"]').hidden = $('#unmatched-plate').hidden;   // no button for a hidden section
    $('#unmatched').innerHTML = d.unmatched.map((u, i) =>
      '<li data-i="' + i + '">' +
        '<div class="um-name"><span class="sci">' + esc(u.sci) + '</span> ' + esc(u.common) +
          ' <span class="n">· ' + num(u.n) + ' record' + (u.n === 1 ? '' : 's') + '</span></div>' +
        '<div class="um-actions">' +
          '<button type="button" class="button small" data-act="suggest">Suggest a match</button>' +
          '<button type="button" class="text-button" data-act="ignore">Don\'t count it</button>' +
        '</div>' +
        '<div class="um-result" aria-live="polite"></div>' +
      '</li>'
    ).join('') || (fixes.size ? '<li class="all-fixed">Every name now matches an AviList species.</li>' : '');

    $('#fixes').hidden = !fixes.size;
    $('#fixes-list').innerHTML = [...fixes].map(([from, to]) =>
      '<li><span class="sci">' + esc(from) + '</span> → ' +
        (to === 'IGNORE' ? 'not counted' : esc(commonName(to)) + ' <span class="sci">' + esc(to) + '</span>') +
        ' <button type="button" class="text-button" data-act="undo" data-key="' + esc(from) + '">Undo</button></li>'
    ).join('');
  }

  // ---------- Names to check, first: straight after a file loads, as a pop-up ----------
  // A name that doesn't match is left out of every total, so it's worth sorting out before looking
  // around. The Names to check section itself moves into the pop-up (so its buttons work as ever)
  // and back to the bottom of the page when the pop-up closes: by Later, ×, Esc, or by itself once
  // the last name is fixed or set aside.
  const namesDialog = $('#names-dialog'), namesHome = $('#unmatched-plate').parentNode;
  function namesCheck(d, keepPlace) {
    if (!namesDialog.open) {
      if (keepPlace || !d.unmatched.length || typeof namesDialog.showModal !== 'function') return;
      $('#names-lead').textContent = 'Your list is ready. First, ' + (d.unmatched.length === 1 ? 'one eBird name doesn\'t' : num(d.unmatched.length) + ' eBird names don\'t') +
        ' match an AviList species, so ' + (d.unmatched.length === 1 ? 'it\'s' : 'they\'re') + ' left out of your totals for now.';
      $('#unmatched-plate').classList.add('in-dialog');
      $('#names-slot').append($('#unmatched-plate'));
      $('#unmatched-title').after($('#names-lead'));        // under the heading, while it's in here
      namesDialog.showModal();
      return;
    }
    // Open already: a fix was just made. All done? Say so, then close by itself.
    if (!d.unmatched.length) {
      $('#names-lead').textContent = 'All sorted: every name now matches, and your totals include them.';
      setTimeout(() => { if (namesDialog.open) namesDialog.close(); }, 1600);
    }
  }
  namesDialog.addEventListener('close', () => {
    namesDialog.prepend($('#names-lead'));
    $('#unmatched-plate').classList.remove('in-dialog');
    namesHome.insertBefore($('#unmatched-plate'), $('#section-pager'));   // back to its place, last of the sections
    redrawTrail();
  });
  $('#names-later').addEventListener('click', () => namesDialog.close());
  $('#names-close').addEventListener('click', () => namesDialog.close());
  namesDialog.addEventListener('click', e => { if (e.target === namesDialog) namesDialog.close(); });   // a click outside it

  /** Sends a request to Lyrebird, the AI middleman. Throws if it can't be reached. */
  async function askLyrebird(payload) {
    // The fast Lyrebird (Cloudflare Worker) first, then the Apps Script one if the first can't be
    // reached, replies with an error, or couldn't reach the AI (two places, so one failing isn't fatal).
    // A real answer, including "today's limit is reached" or "not a valid question", is final.
    const urls = [LYREBIRD_FAST_URL, LYREBIRD_URL].filter(Boolean);
    if (!urls.length) throw new Error('the AI isn\'t set up on this site yet');
    let problem = null;
    for (const url of urls) {
      try {
        // text/plain keeps this a "simple" request, which both accept from other websites
        const res = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'text/plain;charset=utf-8' }, body: JSON.stringify(payload) });
        if (!res.ok) throw new Error('the AI service replied with an error (HTTP ' + res.status + ')');
        const reply = await res.json();
        if (reply.ok === false && ['ai-unavailable', 'not-configured', 'ebird-unavailable'].includes(reply.error) && url !== urls.at(-1)) {
          problem = new Error(reply.message || reply.error);
          continue;                                    // the other Lyrebird may manage it
        }
        return reply;
      } catch (e) { problem = e; }
    }
    throw problem;
  }

  // Shown when Lyrebird's first-choice model was out of quota or busy and a backup answered
  const backupNote = model => '<p class="backup-note">Answered by a backup AI model (' +
    esc(String(model || 'unknown').replace(/^groq:/, '')) + '), which may be less accurate. Worth a closer look.</p>';

  async function suggest(li, u) {
    const btn = li.querySelector('[data-act="suggest"]'), out = li.querySelector('.um-result');
    btn.disabled = true;
    out.innerHTML = '<p class="working">Comparing with AviList…</p>';
    await new Promise(r => setTimeout(r, 30));          // let the page update before the slow step
    if (!matching) matching = speciesForMatching_(checklist);
    const ebird = { sci: u.sci, common: u.common };
    const prep = prepareSuggestion_(ebird, matching);   // string matching and shortlist, on this computer
    let d = prep.final, backup = null;
    if (!d) {
      out.innerHTML = '<p class="working">Checking with Lyrebird…</p>';
      let ans;
      try {
        const reply = await askLyrebird({ action: 'nameFix', ebird, shortlist: prep.shortlist.map(c => ({ sci: c.sci, common: c.common })) });
        ans = answerFromLyrebird_(reply, prep.shortlist);
        backup = reply.backup ? reply.model : null;
      } catch (e) {
        ans = { status: 'error', reason: e.message };
      }
      d = suggestionFromAnswer_(prep.str, ans);
    }
    btn.disabled = false;
    btn.textContent = 'Suggest again';
    out.innerHTML = (d.sci
      ? '<div class="suggestion"><span class="conf conf-' + d.confidence.toLowerCase() + '">' + esc(d.confidence) + '</span> ' +
          '<strong>' + esc(commonName(d.sci)) + '</strong> <span class="sci">' + esc(d.sci) + '</span>' +
          '<p class="why">' + esc(d.reason) + '</p>' + (backup ? backupNote(backup) : '') +
          '<button type="button" class="button small primary" data-act="accept" data-sci="' + esc(d.sci) + '">Accept</button></div>'
      : '<div class="suggestion"><strong>No confident match found.</strong><p class="why">' + esc(d.reason) + '</p></div>') +
      othersHtml(prep.shortlist, d.sci);
    redrawTrail();
  }

  /**
   * "Other candidates": the whole shortlist (most similar names first, then the same
   * genus), each with Use this, plus a search box for any AviList species. So the
   * right species can always be reached, even when the AI is wrong or unavailable.
   */
  function othersHtml(shortlist, suggested) {
    const rows = shortlist.map(c =>
      '<li><span><strong>' + esc(c.common) + '</strong> <span class="sci">' + esc(c.sci) + '</span>' +
        (c.sci === suggested ? ' <span class="tag">suggested</span>' : '') + '</span>' +
        '<button type="button" class="text-button" data-act="accept" data-sci="' + esc(c.sci) + '">Use this</button></li>'
    ).join('');
    return '<details class="others"><summary>' + (suggested ? 'Not right? Other candidates' : 'Choose a species') + '</summary>' +
      (rows ? '<ul class="cands">' + rows + '</ul>' : '') +
      '<div class="search-row">' +
        '<label>Or search AviList <input class="search" type="text" list="avilist-names" autocomplete="off" placeholder="Type a species name"></label>' +
        '<button type="button" class="button small" data-act="use-search">Use this</button>' +
      '</div>' +
      '<p class="search-msg" aria-live="polite"></p>' +
    '</details>';
  }

  // The search box's suggestions: every AviList species. Built the first time it's needed,
  // so the page doesn't create 11,000 options for visitors who never open it.
  function fillSpeciesNames() {
    const list = $('#avilist-names');
    if (list.options.length) return;
    list.innerHTML = checklist.species.filter(s => !s.extinct)
      .map(s => '<option value="' + esc(searchLabel_(s)) + '"></option>').join('');
  }

  function useSearch(li, u) {
    const input = li.querySelector('.search'), msg = li.querySelector('.search-msg');
    const s = findSpecies_(checklist, input.value);
    if (!s) { msg.textContent = 'No AviList species by that name. Pick one from the suggestions as you type.'; return; }
    applyFix(u.sci, s.sci);
  }

  function applyFix(ebirdSci, to) {
    const fixes = getFixes();
    if (to) fixes.set(ebirdSci.toLowerCase(), to); else fixes.delete(ebirdSci.toLowerCase());
    saveFixes(fixes);
    show(current.text, current.label, true);            // recalculate everything, staying in place
  }

  $('#unmatched-plate').addEventListener('click', e => {
    const btn = e.target.closest('button[data-act]');
    if (!btn || !current) return;
    const li = btn.closest('li[data-i]');
    const u = li ? current.d.unmatched[Number(li.dataset.i)] : null;
    if (btn.dataset.act === 'suggest' && u) suggest(li, u);
    if (btn.dataset.act === 'accept' && u) applyFix(u.sci, btn.dataset.sci);
    if (btn.dataset.act === 'ignore' && u) applyFix(u.sci, 'IGNORE');
    if (btn.dataset.act === 'use-search' && u) useSearch(li, u);
    if (btn.dataset.act === 'undo') applyFix(btn.dataset.key, null);
  });
  // Enter in a search box does the same as its Use this button
  $('#unmatched-plate').addEventListener('keydown', e => {
    if (e.key !== 'Enter' || !e.target.matches('.search') || !current) return;
    e.preventDefault();
    const li = e.target.closest('li[data-i]');
    useSearch(li, current.d.unmatched[Number(li.dataset.i)]);
  });
  // Opening "Other candidates" fills the search suggestions (once) and makes the page taller
  $('#unmatched-plate').addEventListener('toggle', e => {
    if (e.target.matches('details.others') && e.target.open) fillSpeciesNames();
    redrawTrail();
  }, true);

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
      '<div class="understood"><span class="label">Understood as</span>' + esc(describeQuery_(q)) +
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
        ? '<p class="ask-more">To see more, add how many to your question, e.g. “… show 100”.</p>' : '');
    redrawTrail();
  }

  async function ask(question) {
    const text = String(question || '').trim();
    if (!text || !current) return;
    const btn = $('#ask-button'), out = $('#ask-result');
    btn.disabled = true;
    out.innerHTML = '<p class="working">Asking Lyrebird…</p>' + skeleton('rows', 4);
    let ans;
    try {
      const reply = await askLyrebird({ action: 'query', question: text.slice(0, ASK.MAX_QUESTION) });
      ans = queryFromLyrebird_(reply);
      ans.backup = reply.backup ? reply.model : null;
    } catch (e) {
      ans = { status: 'error', reason: e.message };
    }
    btn.disabled = false;
    if (ans.status === 'query') {
      lastAsk = ans;
      renderAsk();
      return;
    }
    lastAsk = null;
    const why = {
      cannot: 'That question can\'t be answered from your list yet.',
      invalid: 'The AI\'s answer didn\'t pass the checks, so it wasn\'t run.',
      error: 'Lyrebird couldn\'t answer just now.',
    }[ans.status];
    out.innerHTML = '<p class="ask-problem"><strong>' + esc(why) + '</strong> ' + esc(ans.reason) +
      (ans.status === 'error' ? '' : '<br>Try asking about species, families, orders, countries, states and counties, years or months.') + '</p>';
    redrawTrail();
  }

  $('#ask-form').addEventListener('submit', e => { e.preventDefault(); ask($('#ask-input').value); });
  document.querySelector('.ask-examples').addEventListener('click', e => {
    const chip = e.target.closest('.chip');
    if (!chip) return;
    $('#ask-input').value = chip.textContent;
    ask(chip.textContent);
  });

  // ---------- Plate II: region bars and the Oceans card ----------
  function renderRegions(d) {
    const bar = r =>
      '<div class="row"><span class="name">' + esc(r.name) + '</span>' +
      '<span class="figs">' + num(r.seen) + ' / ' + num(r.total) + ' · ' + pct(r.pct) + '</span></div>' +
      '<div class="track" aria-hidden="true"><div class="fill" style="width:' + (r.pct * 100).toFixed(2) + '%"></div></div>';
    const land = d.regions.filter(r => r.name !== 'Oceans');
    const sea = d.regions.find(r => r.name === 'Oceans');
    $('#region-bars').innerHTML = land.map(r => '<li>' + bar(r) + '</li>').join('') +
      (sea ? '<li class="sea">' + bar(sea) + '<span class="note">Seabirds found at sea or on remote islands, so not shaded on the map.</span></li>' : '');
  }

  // ---------- Plate III: lifers per year and per month ----------
  function renderCharts(d) {
    charts.forEach(c => c.destroy());
    charts = [];
    if (!window.Chart) { $('.charts').textContent = 'The charts could not load (no internet?).'; return; }
    const ink = css('--ink-soft'), rule = css('--rule');
    Chart.defaults.font.family = css('--sans');
    const plural = (n, word) => n + ' ' + (word === 'species' || n === 1 ? word : word + 's');   // "species" is the same either way
    const title = word => (word === 'species' ? 'Species' : word[0].toUpperCase() + word.slice(1) + 's');

    // Bars, with an optional dashed checklists line on its own scale (right-hand axis)
    const chart = (labels, data, colour, unit, checklists) => {
      const datasets = [{ label: title(unit), data, backgroundColor: colour, borderRadius: 2, maxBarThickness: 40, order: 2 }];
      const scales = {
        x: { grid: { display: false }, ticks: { color: ink } },
        y: { beginAtZero: true, ticks: { color: ink, precision: 0 }, grid: { color: rule } },
      };
      if (checklists) {
        datasets.push({ type: 'line', label: 'Checklists', data: checklists, yAxisID: 'y2', order: 1,
          borderColor: ink, backgroundColor: ink, borderDash: [5, 4], borderWidth: 1.5, pointRadius: 2, tension: 0.25 });
        scales.y2 = { position: 'right', beginAtZero: true, grid: { display: false }, ticks: { color: ink, precision: 0 } };
      }
      return {
        type: 'bar',
        data: { labels, datasets },
        options: {
          responsive: true, maintainAspectRatio: false, animation: false,
          plugins: {
            legend: { display: !!checklists, position: 'bottom', labels: { color: ink, boxWidth: 14, boxHeight: 10 } },
            tooltip: { callbacks: { label: c => plural(c.parsed.y, c.dataset.type === 'line' ? 'checklist' : unit) } },
          },
          scales,
        },
      };
    };

    // Every year from the first to the last, including quiet years
    const ys = Object.keys(d.checklistsPerYear).concat(Object.keys(d.perYear)).map(Number).sort((a, b) => a - b);
    const years = ys.length ? Array.from({ length: ys[ys.length - 1] - ys[0] + 1 }, (_, i) => ys[0] + i) : [];
    const byYear = obj => years.map(y => obj[y] || 0);

    charts.push(new Chart($('#chart-years'), chart(years.map(String), byYear(d.perYear), css('--green-soft'), 'lifer')));
    charts.push(new Chart($('#chart-months'), chart(MONTHS, Array.from(d.perMonth), css('--rust'), 'lifer')));
    charts.push(new Chart($('#chart-sp-years'), chart(years.map(String), byYear(d.speciesPerYear), css('--map-3'), 'species', byYear(d.checklistsPerYear))));
    charts.push(new Chart($('#chart-sp-months'), chart(MONTHS, Array.from(d.speciesPerMonth), css('--map-2'), 'species', Array.from(d.checklistsPerMonth))));
  }

  // ---------- Plate II: the progress map ----------
  async function renderMap(d) {
    if (!window.L) { $('#map').textContent = 'The map could not load (no internet?). The figures beside it still work.'; return; }
    const byRegion = new Map(d.regions.map(r => [r.name, r]));
    const speciesIn = new Map(d.countries.map(c => [c.code, c.species]));
    await loadTotals();
    // Birded countries shaded by the share of eBird's recorded species seen there; unbirded stay plain
    const scale = shadeScale(d.countries.map(c => c.species));
    const totalOf = cc => (regionTotals && regionTotals.regions && regionTotals.regions[cc]) || null;

    if (!map) {
      map = L.map('map', { worldCopyJump: true, minZoom: 1, maxZoom: 6, zoomSnap: 0.25, scrollWheelZoom: false })
        .setView([20, 10], 1.25);
      map.attributionControl.setPrefix(false)
        .addAttribution('Outlines: <a href="https://www.naturalearthdata.com/">Natural Earth</a>');
      wheelWhenWanted(map);
    }
    if (!countryShapes) {
      try {
        const res = await (worldShapes || fetch(WORLD_URL).then(r => { if (!r.ok) throw new Error('HTTP ' + r.status); return r.json(); }));
        countryShapes = res;
      } catch (e) {
        $('.map-note').textContent = 'Country outlines could not load (no internet?). The figures beside the map still work.';
        return;
      }
    }
    if (countryLayer) countryLayer.remove();
    if (stateLayer) { stateLayer.remove(); stateLayer = null; }
    countryLayer = L.geoJSON(countryShapes, {
      style: f => ({
        fillColor: scale.fill(speciesIn.get(countryCode_(f.properties)), totalOf(countryCode_(f.properties))), fillOpacity: 1, color: css('--rule'), weight: 0.6,
      }),
      onEachFeature: (f, layer) => {
        const p = f.properties, region = regionForCountry_(p), r = byRegion.get(region);
        const n = speciesIn.get(countryCode_(p)), t = totalOf(countryCode_(p));
        if (n) layer.on('click', () => openCountry(countryCode_(p)));          // zoom in to its regions
        layer.bindTooltip('<strong>' + esc(p.NAME) + '</strong><br>' +
          (n ? num(n) + (t ? ' of ' + num(t) + ' species (' + pct(Math.min(1, n / t)) + ')' : ' species recorded here') +
            '<br><em>Click to see its regions</em>' : 'Not birded yet') +
          (r ? '<br><span class="tip-region">' + esc(region) + ': ' + num(r.seen) + ' of ' + num(r.total) +
            ' regional species seen (' + pct(r.pct) + ')</span>' : ''), { sticky: true });
      },
    }).addTo(map);
    map.invalidateSize();
    if (!map._fittedWorld) {          // first time only, so a zoom the visitor chose is kept on redraws
      map.fitBounds([[-55, -168], [78, 180]]);
      map._fittedWorld = true;
    }

    $('#map-legend').innerHTML = scale.legend;
    // A button per birded country: another way in, for phones and keyboards
    $('#map-countries').innerHTML = d.countries.length ? '<span class="lead">See the regions of:</span>' +
      d.countries.map(c => '<button type="button" class="chip" data-cc="' + esc(c.code) + '">' + esc(countryName(c.code)) + '</button>').join('') : '';
    if (zoomed) openCountry(zoomed.cc);              // redrawn after a change (e.g. a name fix): stay zoomed in
  }

  /**
   * How the map is shaded, and its legend. With eBird's totals: five fixed bands of
   * the share of the species recorded in a place that you've seen there, the same
   * on the world map and inside a country, so a shade always means the same thing.
   * A birded place with no total gets its own shade, rather than a guess. Without
   * the totals file: species seen, on a square-root scale up to the best place.
   * @param {number[]} counts  species seen in each birded place (for the fallback scale)
   */
  const PCT_BANDS = [5, 10, 20, 40];               // upper edges, in %; the fifth band is 40% or more
  function shadeScale(counts) {
    const colour = n => css(n ? '--map-' + n : '--map-none');
    const key = (c, words) => '<span class="key"><span class="swatch" style="background:' + c + '"></span>' + words + '</span>';
    if (regionTotals) {
      const band = p => 1 + PCT_BANDS.filter(edge => p >= edge).length;
      return {
        fill: (n, total) => !n ? colour(0) : total ? colour(band(100 * n / total)) : css('--map-unknown'),
        legend: key(colour(0), 'not birded') +
          [1, 2, 3, 4, 5].map(k => key(colour(k), k === 1 ? 'under ' + PCT_BANDS[0] + '%'
            : k === 5 ? PCT_BANDS[3] + '%+' : PCT_BANDS[k - 2] + '–' + PCT_BANDS[k - 1] + '%')).join('') +
          '<span class="key">of the species recorded there (eBird)</span>' + key(css('--map-unknown'), 'birded, no eBird total'),
      };
    }
    const most = Math.max(0, ...counts);
    const shade = n => (!n || !most) ? 0 : Math.max(1, Math.min(5, Math.ceil(Math.sqrt(n / most) * 5)));
    const upTo = k => Math.round(most * (k / 5) ** 2);
    return {
      fill: n => colour(shade(n)),
      legend: key(colour(0), 'not birded') +
        [1, 2, 3, 4, 5].map(k => key(colour(k), 'up to ' + num(Math.max(1, upTo(k))))).join('') + '<span class="key">species</span>',
    };
  }

  /** A country's English name: from countries.json, else the map's own, else its code. */
  function countryName(cc) {
    if (countries && countries.byCode[cc]) return countries.byCode[cc].name;
    const f = countryShapes && countryShapes.features.find(x => countryCode_(x.properties) === cc);
    return f ? f.properties.NAME : cc;
  }

  /** The totals file, fetched once: optional, so without it there are no % bars and states show as codes. */
  let totalsLoading = null;
  function loadTotals() {
    totalsLoading = totalsLoading || fetch('data/region-totals.json')
      .then(res => res.ok ? res.json() : null).catch(() => null)
      .then(t => { regionTotals = t; $('#totals-credit').hidden = !t; });   // credit eBird whenever its totals are used
    return totalsLoading;
  }

  // ---------- Zooming into a country: its states, provinces or regions ----------
  async function openCountry(cc) {
    if (!map || !current) return;
    zoomed = { cc };
    let file = regionFiles.get(cc);
    if (file === undefined) {                       // fetched the first time, then kept
      try { const res = await fetch('data/regions/' + cc + '.json'); file = res.ok ? await res.json() : null; }
      catch (e) { file = null; }
      regionFiles.set(cc, file);
    }
    await loadTotals();
    if (!zoomed || zoomed.cc !== cc) return;        // the visitor moved on while it loaded
    const { level, shapes, unmapped } = countryRegions_(file, current.d.stats, cc, regionTotals);
    // The same % bands as the world map (or, without totals, the country's own species scale)
    const scale = shadeScale(shapes.map(s => s.species).concat(unmapped.map(s => s.species)));

    countryLayer.setStyle(f => countryCode_(f.properties) === cc ? { fillOpacity: 0, opacity: 0 } : { fillOpacity: 0.35, opacity: 0.5 });
    if (stateLayer) stateLayer.remove();
    stateLayer = L.geoJSON({ type: 'FeatureCollection', features: shapes.map(s =>
      ({ type: 'Feature', properties: s, geometry: { type: 'MultiPolygon', coordinates: s.polys } })) }, {
      // A group (Sulawesi, Leinster...) is drawn as its parts: lines in its own colour, so it reads as one region
      style: f => { const fill = scale.fill(f.properties.species, f.properties.total);
        // (a slightly thicker line also covers hairline gaps where simplified neighbours don't quite meet)
        return { fillColor: fill, fillOpacity: 1, color: f.properties.group ? fill : css('--rule'), weight: f.properties.group ? 1.6 : 0.6 }; },
      onEachFeature: (f, layer) => {
        const s = f.properties;
        layer.bindTooltip('<strong>' + esc(s.name) + '</strong><br>' + (s.species
          ? num(s.species) + (s.total ? ' of ' + num(s.total) : '') + ' species · ' + num(s.lifers) + ' lifer' + (s.lifers === 1 ? '' : 's')
          : 'Not birded yet' + (s.total ? ' · ' + num(s.total) + ' species recorded there' : '')), { sticky: true });
      },
    }).addTo(map);
    // Fit the birded regions (the whole country if none are drawn)
    const birded = L.featureGroup();
    stateLayer.eachLayer(l => { if (l.feature.properties.species) birded.addLayer(L.geoJSON(l.feature)); });
    const bounds = birded.getLayers().length ? birded.getBounds() : stateLayer.getBounds();
    if (bounds.isValid()) map.fitBounds(bounds, { padding: [16, 16], maxZoom: 6 });

    $('#map-legend').innerHTML = scale.legend;
    renderCountryPanel(cc, level, shapes.filter(s => s.species).concat(unmapped.map(u => Object.assign({ unmapped: true }, u))));
    redrawTrail();
  }

  /**
   * Beside the map: the country's birded counties or regions, most species first, and a way back.
   * Like the world bars, a bar shows the share of the species recorded there (eBird's total) you've seen;
   * where no total is known there's no bar, so nothing looks complete that isn't.
   */
  function renderCountryPanel(cc, level, rows) {
    rows.sort((a, b) => b.species - a.species);
    const unit = level === 'counties' ? ['county', 'counties'] : ['region', 'regions'];
    const anyTotals = rows.some(r => r.total);
    $('#region-bars').innerHTML =
      '<li class="country-head"><button type="button" class="text-button" data-act="world">← Back to world</button>' +
        '<span class="country-title">' + esc(countryName(cc)) + ' <button type="button" class="text-button explore-link" data-explore="' + esc(cc) + '">Explore new birds here</button></span>' +
        '<span class="note">' + num(rows.length) + ' ' + unit[rows.length === 1 ? 0 : 1] + ' birded. ' +
        (anyTotals ? 'Bars show how many of the species ever recorded there (eBird) you\'ve seen.' : 'Shaded by species recorded.') + '</span></li>' +
      rows.map(r => {
        const pctSeen = r.total ? Math.min(1, r.species / r.total) : null;
        const ebirdCode = exploreCodeFor(cc, level, r);
        return '<li><div class="row"><span class="name">' + esc(r.name) + (r.unmapped ? ' <span class="note">(not on the map)</span>' : '') +
            (ebirdCode ? ' <button type="button" class="text-button explore-link" data-explore="' + esc(ebirdCode) + '">Explore</button>' : '') + '</span>' +
          '<span class="figs">' + num(r.species) + (r.total ? ' / ' + num(r.total) + ' · ' + pct(pctSeen) : ' species') +
          ' · ' + num(r.lifers) + ' lifer' + (r.lifers === 1 ? '' : 's') + '</span></div>' +
          (pctSeen === null ? '' : '<div class="track" aria-hidden="true"><div class="fill" style="width:' + (pctSeen * 100).toFixed(2) + '%"></div></div>') + '</li>';
      }).join('');
  }

  function closeCountry() {
    zoomed = null;
    if (stateLayer) { stateLayer.remove(); stateLayer = null; }
    renderRegions(current.d);
    renderMap(current.d);
    map.fitBounds([[-55, -168], [78, 180]]);
    redrawTrail();
  }

  $('#region-bars').addEventListener('click', e => {
    if (e.target.closest('[data-act="world"]')) closeCountry();
    const x = e.target.closest('[data-explore]');
    if (x) exploreAt(x.dataset.explore);
  });

  /**
   * A map row's eBird region code, for Explore: state rows already use eBird's codes; counties on
   * the map come from Natural Earth, so they're matched to eBird's counties by name.
   */
  function exploreCodeFor(cc, level, r) {
    if (!exploreRegions) return '';
    if (level !== 'counties') return /^[A-Z]{2}-[A-Z0-9]+$/.test(r.code || '') ? r.code : '';
    const tidy = t => String(t).toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z]/g, '');
    for (const [state, list] of Object.entries(exploreRegions.counties)) {
      if (state.slice(0, 2) !== cc) continue;
      const hit = list.find(c => tidy(c[1]) === tidy(r.name));
      if (hit) return hit[0];
    }
    return '';
  }

  /** The main map's "Explore" links: Explore, at that place, scrolled into view. */
  function exploreAt(code) { exploreGo(code, { scroll: true }); }
  $('#map-countries').addEventListener('click', e => {
    const b = e.target.closest('button[data-cc]');
    if (b) { openCountry(b.dataset.cc); $('#map').scrollIntoView({ behavior: 'smooth', block: 'center' }); }
  });


  /** Reads an eBird file chosen with the button or dropped on the page (in the browser: never uploaded). */
  function readFile(file) {
    if (!file) return;
    if (/\.zip$/i.test(file.name)) {
      status('That\'s the .zip from eBird. Please unzip it first and upload the MyEBirdData.csv file inside.');
      return;
    }
    if (!/\.csv$/i.test(file.name) && !/csv/.test(file.type)) {
      status('That doesn\'t look like a .csv file. Please use the MyEBirdData.csv file from eBird.');
      return;
    }
    status('Reading ' + file.name + '…');
    const reader = new FileReader();
    reader.onload = () => show(reader.result, 'Your life list, from ' + file.name);
    reader.onerror = () => status('Sorry, that file could not be read.');
    reader.readAsText(file);
  }

  $('#file').addEventListener('change', e => {
    readFile(e.target.files[0]);
    e.target.value = '';   // allow choosing the same file again
  });

  // Drag and drop: a file dragged anywhere over the page shows a drop target, and dropping it
  // reads it like the button. Only once the page is ready (the buttons are showing).
  // Counting enters and leaves, since moving over child elements fires both.
  let dragDepth = 0;
  const draggingFiles = e => e.dataTransfer && [...e.dataTransfer.types].includes('Files');
  const ready = () => !$('#controls').hidden;
  const dropZone = on => { document.body.classList.toggle('dragging', on); if (!on) dragDepth = 0; };
  window.addEventListener('dragenter', e => {
    if (!draggingFiles(e) || !ready()) return;
    e.preventDefault();
    dragDepth++;
    dropZone(true);
  });
  window.addEventListener('dragover', e => {
    if (!draggingFiles(e)) return;
    e.preventDefault();                          // without this the browser opens the file instead
    e.dataTransfer.dropEffect = ready() ? 'copy' : 'none';
  });
  window.addEventListener('dragleave', e => {
    if (!draggingFiles(e)) return;
    if (--dragDepth <= 0) dropZone(false);
  });
  window.addEventListener('drop', e => {
    if (!draggingFiles(e)) return;
    e.preventDefault();
    dropZone(false);
    if (!ready()) return;
    if (e.dataTransfer.files.length > 1) status('Please drop just one file: MyEBirdData.csv.');
    else { readFile(e.dataTransfer.files[0]); window.scrollTo({ top: 0, behavior: 'smooth' }); }
  });

  $('#sample').addEventListener('click', async () => {
    status('Loading the sample data…');
    try {
      const res = await fetch('data/sample-ebird.csv');
      if (!res.ok) throw new Error('HTTP ' + res.status);
      show(await res.text(), 'Sample data: the author\'s own life list');
    } catch (e) {
      status('Sorry, the sample data could not be loaded (' + e.message + ').');
    }
  });

  // ---------- Decoration: a dotted "expedition route" behind the page ----------
  // Measures where the title, sections and footer are, then draws a smooth winding
  // line through the gaps between them (the sections hide it as it passes behind).
  // Mountain at the start, forest at a bend partway down, lake at the end.
  // Each icon is drawn in a 24 x 24 box. ax, ay = the point that sits on the route
  // (bottom centre for things standing on the ground, the middle for the X).
  const ICONS = {
    signpost: { ax: 12, ay: 23, art:
      '<rect x="10.8" y="2.5" width="2.4" height="20.5" fill="#b08b5e"/>' +
      '<path d="M9 3.6 h10 l3 2.4 -3 2.4 h-10 Z" fill="#e7cfa4"/>' +                      // points right
      '<path d="M15 9.4 h-10.5 l-3 2.4 3 2.4 h10.5 Z" fill="#e7cfa4"/>' +                // points left
      '<path d="M9.5 15.4 h8.5 l2.6 2.1 -2.6 2.1 h-8.5 Z" fill="#e7cfa4" transform="rotate(-16 12 17.5)"/>' +   // points up-right
      '<path d="M7 23 h10" fill="none"/>' },
    mountain: { ax: 12, ay: 21, art:
      '<path d="M1 21 L8.5 6 L12.5 13 L15.5 9 L23 21 Z" fill="#e3d8c0"/>' +
      '<path d="M8.5 6 L6.7 9.6 L8.4 8.9 L10.1 10 Z" fill="#fbf8f1" stroke-width="0.8"/>' },
    forest: { ax: 12, ay: 22, art:
      '<path d="M2 20 L4.6 12 L7.2 20 Z M6.5 19 L9.5 8 L12.5 19 Z M12 19.5 L15.8 5 L19.6 19.5 Z" fill="#a9cf9f"/>' +
      '<path d="M4.6 20 v2 M9.5 19 v3 M15.8 19.5 v2.5" fill="none"/>' },
    lake: { ax: 12, ay: 21, art:
      '<ellipse cx="13" cy="17" rx="10" ry="4.2" fill="#c9d8d4"/>' +
      '<path d="M8 17 h4 M14 18.6 h4" fill="none" stroke-width="0.8"/>' +
      '<path d="M2.5 15 q0.8 -5 -0.4 -8.5 M4.2 15 q0.4 -4 2.2 -6.2 M3.3 15 v-5" fill="none" stroke-width="0.9"/>' },
    x: { ax: 12, ay: 12, art:                                                            // "X marks the spot"
      '<path d="M5.5 5.5 L18.5 18.5 M18.5 5.5 L5.5 18.5" fill="none" stroke="#b23a28" stroke-width="3.2"/>' },
  };
  const ICON_SCALE = 2.2;

  /** A smooth curve through the points (Catmull-Rom spline as cubic Béziers). */
  function smoothPath(pts) {
    const f = n => Math.round(n * 10) / 10;
    return pts.reduce((d, p, i) => {
      if (i === 0) return 'M' + f(p[0]) + ',' + f(p[1]);
      const p0 = pts[i - 2] || pts[i - 1], p1 = pts[i - 1], p3 = pts[i + 1] || p;
      const c1 = [p1[0] + (p[0] - p0[0]) / 6, p1[1] + (p[1] - p0[1]) / 6];
      const c2 = [p[0] - (p3[0] - p1[0]) / 6, p[1] - (p3[1] - p1[1]) / 6];
      return d + ' C' + [c1, c2, p].map(q => f(q[0]) + ',' + f(q[1])).join(' ');
    }, '');
  }

  function drawTrail() {
    const svg = $('#trail');
    if (!svg) return;
    const W = document.documentElement.clientWidth;
    // Measure the page without the old drawing or the old sticker layer (both are as tall as the page
    // was, so after a long list they'd hold it open), then give both the new height
    const scatter = $('#lifer-scatter');
    svg.style.height = '0px';
    scatter.style.height = '0px';
    const H = document.documentElement.scrollHeight;
    scatter.style.height = H + 'px';
    const box = el => { const r = el.getBoundingClientRect(); return { top: r.top + scrollY, bottom: r.bottom + scrollY, left: r.left, right: r.right }; };
    const clampX = x => Math.max(10, Math.min(W - 10, x));

    const title = box($('h1')), lede = box($('.lede'));
    // What the route goes round: the title, each section (and the snapshot cards), the footer. Boxes
    // side by side (The count beside the snapshot, on wide screens) count as one.
    // Wide screens, one section open: the sidebar and the section beside it are one block, so the route
    // goes round both (never across the buttons); the sidebar is sticky, so the block is measured from main
    const sidebar = !$('#dashboard').hidden && getComputedStyle($('#section-nav')).flexDirection === 'column';
    const mainBlock = () => { const m = box($('main')), nav = $('#section-nav').getBoundingClientRect(); return Object.assign(m, { top: m.top + 32, bottom: m.bottom - 32, left: nav.left }); };
    const parts = (sidebar ? [box($('.masthead')), mainBlock(), box($('.colophon'))]
      : [$('.masthead'), ...[...document.querySelectorAll('#preview, main:not([hidden]) .plate:not([hidden]), main:not([hidden]) .glance:not([hidden])')].filter(el => el.offsetParent), $('.colophon')].map(box)).reduce((all, b) => {
        const last = all[all.length - 1];
        if (last && b.top < last.bottom - 1) Object.assign(last, { top: Math.min(last.top, b.top), bottom: Math.max(last.bottom, b.bottom), left: Math.min(last.left, b.left), right: Math.max(last.right, b.right) });
        else all.push(b);
        return all;
      }, []);
    // The width the sections take (the widest of them: a pair side by side is narrower each)
    const mids = parts.slice(1, -1);
    const content = mids.length ? { left: Math.min(...mids.map(p => p.left)), right: Math.max(...mids.map(p => p.right)) }
      : { left: Math.max(16, (W - 948) / 2), right: Math.min(W - 16, (W + 948) / 2) };
    const out = side => side > 0 ? clampX(content.right + Math.min(56, (W - content.right) * 0.55))
                                 : clampX(content.left - Math.min(56, content.left * 0.55));
    const marginRoom = Math.min(content.left, W - content.right);   // space beside the sections

    const pts = [], icons = [];
    const stopAt = (x, y, icon) => { pts.push([x, y]); if (icon) icons.push([icon, x, y]); };

    // 1. Around the title, where the decoration is seen most.
    //    Wide screens: signpost (bottom left) -> mountain -> over the title -> forest -> lake -> down.
    //    Narrow screens: signpost -> over the title -> down (no room beside the text for more).
    const top = parts[0].top + 14, mid = (title.left + title.right) / 2;
    if (lede.left > 150) {
      const L = lede.left - 80, R = lede.right + 80;
      stopAt(L + 20, parts[0].bottom - 50, 'signpost');
      stopAt(L - 40, title.bottom + 40, 'mountain');
      pts.push([L + 10, top + 34], [mid - 120, top + 6], [mid + 120, top + 10], [R - 10, title.top + 14]);
      stopAt(R + 24, title.bottom + 30, 'forest');
      stopAt(R - 6, lede.bottom + 70, 'lake');
    } else {
      stopAt(clampX(title.left - 50), title.bottom + 8, 'signpost');
      pts.push([mid - 70, top + 4], [mid + 70, top + 8], [clampX(title.right + 36), title.top + 34]);
    }
    pts.push([out(1), parts[0].bottom - 30]);

    // 2. Gentle S-curves across each gap between sections, alternating direction,
    //    and down the margins in between
    let dir = -1;                                             // first crossing goes right to left
    const sideStops = [];
    for (let i = 0; i < parts.length - 1; i++) {
      const y = (parts[i].bottom + parts[i + 1].top) / 2;
      const from = dir < 0 ? content.right - 40 : content.left + 40;
      const to = dir < 0 ? content.left + 40 : content.right - 40;
      pts.push([from, y + 3], [(from + to) / 2, y - 5], [to, y + 2]);
      if (i < parts.length - 2) {
        // Down the side of the next section. Each bend's shape depends on the points either side of it,
        // so in a very long section (every lifer, a long trip) one point far down would pull the curves
        // near the title out of shape. Instead: reach the side near the top, as on a short page, then
        // follow the margin down with a gentle bend every 500 px or so.
        const next = parts[i + 1], tall = next.bottom - next.top;
        const stop = [out(dir), next.top + Math.min(tall * 0.45, 260)];
        pts.push(stop);
        sideStops.push(stop);
        const legs = Math.floor((next.bottom - 220 - stop[1]) / 500);
        for (let k = 1; k <= legs; k++) {
          const y2 = stop[1] + (next.bottom - 220 - stop[1]) * k / (legs + 1);
          pts.push([clampX(out(dir) + dir * (k % 2 ? 9 : -9)), y2]);
        }
      }
      dir = -dir;
    }

    // 3. Round the side of the footer text, ending below it: X marks the spot
    const foot = parts[parts.length - 1];
    const side = -dir;                                        // the side the last crossing finished on
    const end = [clampX(W / 2 + side * 150), foot.bottom - 20];
    pts.push([out(side), foot.bottom - 44], [clampX(end[0] + side * 70), foot.bottom - 24], end);
    icons.push(['x', end[0], end[1]]);
    if (sideStops.length >= 2 && marginRoom >= 60) {          // forest and lake at bends, if they fit beside the sections
      const f = sideStops[Math.floor((sideStops.length - 1) / 2)];
      const l = sideStops[sideStops.length - 1];
      icons.push(['forest', f[0], f[1]], ['lake', l[0], l[1]]);
    }

    svg.setAttribute('width', W);
    svg.setAttribute('height', H);
    svg.setAttribute('viewBox', '0 0 ' + W + ' ' + H);
    svg.style.height = H + 'px';
    // Each icon is drawn twice: first a slightly fatter "halo" in the paper colour (hides the
    // route behind it, so the icon looks solid), then the icon itself.
    const s = ICON_SCALE, half = 12 * s;
    const place = ([name, x, y]) => {
      const ic = ICONS[name];
      const cx = Math.max(half + 2, Math.min(W - half - 2, x));          // keep icons on screen
      return 'translate(' + Math.round(cx - ic.ax * s) + ',' + Math.round(y - ic.ay * s) + ') scale(' + s + ')';
    };
    svg.innerHTML = '<path class="route" d="' + smoothPath(pts) + '"/>' +
      icons.map(ic =>
        '<g transform="' + place(ic) + '">' +
          '<g class="halo">' + ICONS[ic[0]].art + '</g>' +
          '<g class="icon" stroke="#5e574b" stroke-width="1" stroke-linejoin="round" stroke-linecap="round">' + ICONS[ic[0]].art + '</g>' +
        '</g>'
      ).join('');
  }

  // Redraw whenever the layout can change: first load, fonts arriving, new data, resizing
  let trailFrame = 0;
  const redrawTrail = () => { cancelAnimationFrame(trailFrame); trailFrame = requestAnimationFrame(() => { drawTrail(); drawScatter(); }); };
  $('#about').addEventListener('toggle', redrawTrail);   // the footer grew or shrank: the route and stickers move to fit

  // ---------- Decoration: your latest lifers' stickers, scattered in the margins ----------
  // Like stickers in a field notebook: the newest lifers, tilted, in the empty space either side
  // of the page. Only where there is room (wide screens), never over the content. A seeded random
  // number generator keeps each bird in the same place every time the page is redrawn.
  // Where the stickers go. The places are fixed (the birds in them are random each load):
  // 16 down the page, plus set places around the title card and the footer. Each place is the
  // centre of a sticker: x from the page's centre (c) or across a margin (left/right, 0 = by the
  // page, 1 = the window edge); y in pixels below the top of the title card (or the footer).
  // "in" and "out" keep a sticker inside or outside the dotted route.
  const SCATTER_BODY = 16;
  const HEAD_PLACES = [
    { c: -265, y: 80, where: 'in' },          // beside the heading, left
    { c: -305, y: 280, where: 'in' },         // by the buttons, left
    { left: 0.45, y: 255, where: 'out' },     // left margin
    { left: 0.35, y: 455, where: 'any' },     // left margin, lower
    { c: 315, y: 80, where: 'in' },           // beside the heading, right
    { c: 290, y: 300, where: 'in' },          // by the buttons, right, inside the route
    { right: 0.55, y: 350, where: 'out' },    // right margin, outside the route
  ];
  const FOOT_PLACES = [{ left: 0.5, y: 40, where: 'any' }, { right: 0.5, y: 95, where: 'any' }];
  const SCATTER_ALL = SCATTER_BODY + HEAD_PLACES.length + FOOT_PLACES.length;
  // Once a sticker has popped in, drop the animation so hovering can straighten it
  $('#lifer-scatter').addEventListener('animationend', e => e.target.classList.remove('pop'));
  let scatterKey = '';
  // A fresh random choice of birds each time a file is shown (their places stay the same);
  // kept while it's on screen, so resizing the window doesn't reshuffle them.
  let scatterPick = null;                // { text, birds }
  function seeded(text) {
    let h = 2166136261;
    for (const ch of text) h = Math.imul(h ^ ch.charCodeAt(0), 16777619);
    return () => { h = Math.imul(h ^ (h >>> 15), 2246822507); h = Math.imul(h ^ (h >>> 13), 3266489909); h ^= h >>> 16; return (h >>> 0) / 4294967296; };
  }
  function drawScatter() {
    const box = $('#lifer-scatter');
    if (!current || !stickers || $('#dashboard').hidden) { box.innerHTML = ''; scatterKey = ''; $('#sticker-controls').hidden = true; return; }
    // The switch and Shuffle only where there's room for stickers (set first: it changes the title card's height)
    const roomy = document.documentElement.clientWidth >= 760;           // the same rule as the stickers themselves
    if ($('#sticker-controls').hidden === roomy) $('#sticker-controls').hidden = !roomy;
    // A new file, the other kind of bird, or Shuffle: pick again (a name fix keeps them)
    if (!scatterPick || scatterPick.text !== current.text || scatterPick.mode !== stickerMode) {
      const pool = stickerMode === 'all'
        ? checklist.species.filter(sp => !sp.extinct && stickerFor_(sp, stickers))       // any living bird with a sticker
        : current.d.lifers.filter(l => stickerFor_(checklist.species[l.i], stickers));
      for (let i = pool.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [pool[i], pool[j]] = [pool[j], pool[i]]; }   // shuffle
      scatterPick = { text: current.text, mode: stickerMode, birds: pool.slice(0, SCATTER_ALL) };
      scatterKey = '';                                           // new birds: let them pop in
    }
    const birds = scatterPick.birds;
    const main = $('main').getBoundingClientRect(), top = $('.masthead').getBoundingClientRect().top + scrollY;
    const headBottom = $('#dashboard').getBoundingClientRect().top + scrollY;
    const footTop = $('.colophon').getBoundingClientRect().top + scrollY;
    const pageBottom = document.documentElement.scrollHeight;
    const left = main.left + 16, right = main.right - 16, width = document.documentElement.clientWidth;
    const gutter = Math.min(left, width - right) - 20;          // room either side of the page
    const key = birds.map(b => b.sci).join() + '|' + Math.round(width) + '|' + Math.round(footTop);
    if (key === scatterKey) return;                              // nothing has moved
    const fresh = !scatterKey;                                   // first time: let them pop in
    scatterKey = key;
    // Stickers round the title and the footer only need open space there (each is checked to stay on
    // screen and off the words); the ones down the sides need a margin wide enough to hold them.
    // So: none on phones, title and footer ones on anything wider, and the side ones where there's room.
    if (width < 760 || !birds.length) { box.innerHTML = ''; return; }
    const margins = gutter >= 70;
    const size = Math.min(124, Math.max(0, gutter) * 0.9);     // never wider than the margin

    // What a sticker mustn't cover: the words (not their full-width blocks), buttons, the route's icons
    const pageBox = r => ({ l: r.left, r: r.right, t: r.top + scrollY, b: r.bottom + scrollY });
    const textBox = el => { const rg = document.createRange(); rg.selectNodeContents(el); return pageBox(rg.getBoundingClientRect()); };
    const blocked = [];
    [...document.querySelectorAll('.masthead > *, .colophon > *')].filter(el => el.offsetParent && !el.hidden).forEach(el => {
      if (el.id === 'controls') [...el.children, ...el.querySelectorAll('.binoculars')].forEach(c => blocked.push(pageBox(c.getBoundingClientRect())));
      else if (el.tagName === 'DETAILS') blocked.push(el.open ? pageBox(el.getBoundingClientRect()) : textBox(el.querySelector('summary')));
      else if (el.textContent.trim()) blocked.push(textBox(el));
    });
    document.querySelectorAll('#trail > g').forEach(g => blocked.push(pageBox(g.getBoundingClientRect())));
    const clear = (x, y, s, gap) => blocked.every(o => x + s + gap < o.l || x - gap > o.r || y + s + gap < o.t || y - gap > o.b);

    // The dotted route, as points on the page, to tell "inside the loop" from "outside it"
    const route = $('#trail .route'), routePts = [];
    if (route && route.getTotalLength) {
      const m = route.getScreenCTM(), len = route.getTotalLength();
      for (let d = 0; d <= len; d += 8) {
        const p = route.getPointAtLength(d).matrixTransform(m);
        routePts.push([p.x, p.y + scrollY]);
      }
    }
    const insideRoute = (cx, cy) => {
      const xs = routePts.filter(p => Math.abs(p[1] - cy) < 10).map(p => p[0]);
      return xs.some(x => x < cx) && xs.some(x => x > cx);     // the route on both sides of it
    };

    // A set place, turned into a spot on this screen. If it would touch text, an icon or another
    // sticker (or be on the wrong side of the route), the nearest clear spot is used instead,
    // searching outwards in rings. Always the same answer for the same layout.
    const placeSpot = (pl, s, y0) => {
      const cx = pl.c !== undefined ? width / 2 + pl.c
        : pl.left !== undefined ? left - 12 - (left - 24) * pl.left
          : right + 12 + (width - right - 24) * pl.right;
      const cy = y0 + pl.y;
      const edge = 6 + s * 0.14;                                  // room for its tilt, which makes it a little wider
      const ok = (x, y) => x >= edge && x + s <= width - edge && clear(x, y, s, 14) &&
        (pl.where === 'any' || insideRoute(x + s / 2, y + s / 2) === (pl.where === 'in'));
      for (let r = 0; r <= 180; r += 12) {
        const tries = r ? Math.max(8, Math.round(r / 4)) : 1;
        for (let a = 0; a < tries; a++) {
          const x = cx - s / 2 + r * Math.cos(2 * Math.PI * a / tries), y = cy - s / 2 + r * Math.sin(2 * Math.PI * a / tries);
          if (ok(x, y)) { blocked.push({ l: x, r: x + s, t: y, b: y + s }); return [x, y]; }
        }
      }
      return null;                                                 // no room: leave this one out
    };

    // Down the page: alternating sides, evenly spaced, with a random place, size and tilt in each slot
    const nHead = HEAD_PLACES.length, nFoot = FOOT_PLACES.length;
    // As many as fit without crowding: about one per sticker's height, alternating sides (a single short
    // section has room for fewer than the whole page did), up to SCATTER_BODY
    const bodyN = Math.max(2, Math.min(SCATTER_BODY, Math.floor((footTop - headBottom) / (size * 1.15))));
    const step = (footTop - headBottom - size) / bodyN;
    box.style.height = pageBottom + 'px';
    const headPlaced = [];                                       // where the title-card stickers landed, for the hint
    box.innerHTML = birds.map((b, i) => {
      const rnd = seeded('place ' + i);                           // the place's own numbers: the same every load
      const part = i < nHead ? 'head' : i < nHead + nFoot ? 'foot' : 'body';
      let x, y, s;
      if (part === 'body') {
        const k = i - nHead - nFoot, onLeft = k % 2 === 0;
        if (!margins || k >= bodyN) return '';
        s = Math.round(size * (0.8 + rnd() * 0.2));
        const room = Math.max(0, gutter - s);
        x = onLeft ? left - 12 - s - rnd() * room : right + 12 + rnd() * room;
        y = headBottom + step * (k + 0.2 + rnd() * 0.6);
      } else {
        // By the title and the footer they aren't squeezed into a margin, so they keep a steady size
        s = Math.round(76 + rnd() * 22);
        const spot = part === 'head' ? placeSpot(HEAD_PLACES[i], s, top) : placeSpot(FOOT_PLACES[i - nHead], s, footTop);
        if (!spot) return '';
        [x, y] = spot;
        if (part === 'head') headPlaced.push({ x, y, s });
      }
      const turn = Math.round((rnd() * 2 - 1) * 14);
      const st = stickerFor_(checklist.species[b.i], stickers);
      // A button that opens the bird's fact file. Out of the tab order: the lifer list has the same birds for keyboards.
      return '<button type="button" class="scatter-sticker bird-link' + (fresh ? ' pop' : '') + '" data-sci="' + esc(b.sci) + '" tabindex="-1"' +
        ' title="' + esc(b.common) + '" style="left:' + Math.round(x) + 'px;top:' + Math.round(y) + 'px;width:' + s + 'px;height:' + s + 'px;--turn:' + turn + 'deg;animation-delay:' + (i * 60) + 'ms">' +
        '<img src="' + esc(st.thumb) + '" alt="" width="' + s + '" height="' + s + '"></button>';
    }).join('') + stickerHint(headPlaced, routePts, clear, width);
  }

  // A hint that the stickers can be clicked: "click me" and a dotted arrow pointing at the
  // leftmost sticker by the title (where eyes usually land first). The label goes on whichever
  // side of the bird is clear of text, other stickers and the dotted route. Shown every time the
  // page loads, until a sticker is clicked on that page. (Remembering the click for good, and then
  // for the browser tab, both made it look as if it had stopped working.)
  let hintDone = false;
  function stickerHint(placed, routePts, clear, width) {
    if (!placed.length || hintDone) return '';
    const p = placed.reduce((a, b) => (b.x < a.x ? b : a));
    const cx = p.x + p.s / 2, cy = p.y + p.s / 2, W = 74, H = 24;      // the bird's centre; the label's size
    const awayFromRoute = (x, y) => routePts.every(([rx, ry]) => Math.hypot(rx - x, ry - y) > 14);
    // Where the label could go, nearest first: below, below-right, right, above, below-left
    const options = [[cx - W / 2, p.y + p.s + 34], [p.x + p.s * 0.75, p.y + p.s + 26], [p.x + p.s + 30, cy - H / 2],
      [cx - W / 2, p.y - H - 34], [p.x - W - 6, p.y + p.s + 26]];
    for (const [lx, ly] of options) {
      if (lx < 6 || lx + W > width - 6 || !clear(lx, ly, Math.max(W, H), 6)) continue;
      // The arrow: from the label's nearest edge to just outside the bird, bowed a little
      const ax = Math.max(lx, Math.min(lx + W, cx)), ay = ly + H / 2 < cy ? ly + H : ly + H / 2 > cy + p.s / 2 ? ly : ly + H / 2;
      const d = Math.hypot(cx - ax, cy - ay), ux = (cx - ax) / d, uy = (cy - ay) / d;
      const bx = cx - ux * p.s * 0.48, by = cy - uy * p.s * 0.48;      // stop at the bird's edge
      const mx = (ax + bx) / 2 - uy * 12, my = (ay + by) / 2 + ux * 12;
      const label = [[lx, ly], [lx + W, ly], [lx, ly + H], [lx + W, ly + H], [lx + W / 2, ly + H / 2]];
      const arrow = [0.25, 0.5, 0.75, 1].map(t => [(1 - t) ** 2 * ax + 2 * (1 - t) * t * mx + t * t * bx, (1 - t) ** 2 * ay + 2 * (1 - t) * t * my + t * t * by]);
      if (!label.concat(arrow).every(([x, y]) => awayFromRoute(x, y))) continue;   // keep off the red dotted line
      // Arrowhead: two short strokes back from the tip
      const hx = bx - mx, hy = by - my, hl = Math.hypot(hx, hy) || 1;
      const head = [28, -28].map(deg => {
        const r = deg * Math.PI / 180, vx = -hx / hl, vy = -hy / hl;
        return 'M' + bx.toFixed(1) + ' ' + by.toFixed(1) + 'l' + (8 * (vx * Math.cos(r) - vy * Math.sin(r))).toFixed(1) + ' ' + (8 * (vx * Math.sin(r) + vy * Math.cos(r))).toFixed(1);
      }).join('');
      return '<svg class="sticker-hint-arrow" aria-hidden="true" style="left:0;top:0" width="1" height="1">' +
          '<path class="hint-line" d="M' + ax.toFixed(1) + ' ' + ay.toFixed(1) + 'Q' + mx.toFixed(1) + ' ' + my.toFixed(1) + ' ' + bx.toFixed(1) + ' ' + by.toFixed(1) + '"/>' +
          '<path class="hint-head" d="' + head + '"/></svg>' +
        '<div class="sticker-hint" style="left:' + Math.round(lx) + 'px;top:' + Math.round(ly) + 'px;width:' + W + 'px;height:' + H + 'px">click me</div>';
    }
    return '';                                                       // nowhere clear: no hint
  }
  $('#lifer-scatter').addEventListener('click', e => {
    if (!e.target.closest('.scatter-sticker')) return;
    hintDone = true;                                                 // until the page is loaded again
    document.querySelectorAll('#lifer-scatter .sticker-hint, #lifer-scatter .sticker-hint-arrow').forEach(h => h.remove());
  });
  // Stickers of: your lifers or all birds (remembered in this browser), and Shuffle
  const STICKER_MODE_KEY = 'lifelist.stickerMode';
  let stickerMode = 'lifers';
  try { if (localStorage.getItem(STICKER_MODE_KEY) === 'all') stickerMode = 'all'; } catch (e) { /* not remembered */ }
  function showStickerMode() {
    $('#sticker-controls .mode-switch').dataset.mode = stickerMode;
    $('#sticker-controls .mode-switch').querySelectorAll('button').forEach(b => {
      b.setAttribute('aria-checked', String(b.dataset.mode === stickerMode));
      b.tabIndex = b.dataset.mode === stickerMode ? 0 : -1;        // one tab stop; arrow keys switch
    });
  }
  function setStickerMode(mode) {
    stickerMode = mode;
    try { localStorage.setItem(STICKER_MODE_KEY, mode); } catch (e) { /* not remembered */ }
    showStickerMode();
    drawScatter();                                               // a different kind of bird: picks again
  }
  showStickerMode();
  $('#sticker-controls .mode-switch').addEventListener('click', e => {
    const b = e.target.closest('button[data-mode]');
    if (b && b.dataset.mode !== stickerMode) setStickerMode(b.dataset.mode);
  });
  $('#sticker-controls .mode-switch').addEventListener('keydown', e => {
    if (!['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'].includes(e.key)) return;
    e.preventDefault();
    setStickerMode(stickerMode === 'all' ? 'lifers' : 'all');
    $('#sticker-controls .mode-switch [data-mode="' + stickerMode + '"]').focus();
  });
  $('#sticker-shuffle').addEventListener('click', () => { scatterPick = null; drawScatter(); });

  addEventListener('resize', redrawTrail);
  if (document.fonts && document.fonts.ready) document.fonts.ready.then(redrawTrail);
  // …and whenever the page's height changes for any other reason (text appearing or
  // disappearing, sections shown or hidden), so the route always fits the final layout
  if (window.ResizeObserver) new ResizeObserver(redrawTrail).observe(document.body);

  init();
  redrawTrail();
})();
