  // ===== Part: Through the years, At a glance, Latest lifers, and the map pin shape. (docs/js/app/10-dashboard.js) =====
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
    const newest = latestOuting_(o);                      // the same outing the Trip generator opens on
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
    const latest = newest && newest.trip, day = newest && newest.day;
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
    // Something to press at least 24 px square (WCAG 2.2's smallest target), however small the pin is drawn
    const W = Math.max(24, w), H = Math.max(24, h);
    const text = label === undefined || label === '' ? '' : '<text x="12" y="13.2" text-anchor="middle" dominant-baseline="middle" ' +
      'font-family="' + esc(css('--sans')) + '" font-weight="700" font-size="' + (String(label).length > 2 ? 7.5 : 9.5) + '" fill="#fff">' + esc(String(label)) + '</text>';
    return L.divIcon({
      className: 'map-pin', iconSize: [W, H], iconAnchor: [W / 2, H], popupAnchor: [0, -h + 4], tooltipAnchor: [0, -h + 4],
      html: '<svg viewBox="-1 -1 26 34" width="' + w + '" height="' + h + '" style="margin:' + (H - h) + 'px auto 0" aria-hidden="true">' +
        '<path d="' + PIN_PATH + '" fill="' + fill +
        '" stroke="' + ring + '" stroke-width="' + (ringWidth || 1.6) + '"/>' + text + '</svg>',
    });
  }

  // ---------- Milestones: your 500th lifer, your 100th family, a new country ----------
  // The latest few as cards under The count (their top edge in the colour key: gold lifers, green
  // families, red places), and the rest a click away. Which ones you've already seen is remembered
  // in this browser, so a new file that crosses one says so. Never for the sample data.
  const MILESTONES_KEY = 'lifelist.milestones';
  let milestonesAll = false;
  let milestonesKind = 'all';                // the filter: all (in date order), or just lifers, families or countries
  function renderMilestones(d, label, keepPlace) {
    const list = milestones_(d.lifers, (d.stats && d.stats.countries) || {}, countryName);
    const box = $('#milestones');
    box.hidden = !list.length;
    const kind = { lifers: 'kind-lifer', families: 'kind-species', country: 'kind-place' };
    const card = m => {
      const sp = m.i !== undefined && checklist.species[m.i];
      return '<li class="milestone ' + kind[m.kind] + '">' + (sp ? birdIcon(sp.sci, sp.family, sp.order, 40) : '<span class="milestone-mark" aria-hidden="true">' + num(m.n) + '</span>') +
        '<span class="milestone-text"><span class="milestone-title">' + esc(m.title) + '</span><span class="milestone-detail">' +
        (sp ? birdButton(sp.sci, esc(m.detail)) : esc(m.detail)) + '</span><span class="milestone-date">' + esc(date(m.date)) + '</span></span></li>';
    };
    const counts = { lifers: 0, families: 0, country: 0 };
    list.forEach(m => counts[m.kind]++);
    const picked = milestonesKind === 'all' ? list : list.filter(m => m.kind === milestonesKind);
    // All kinds: the latest six, then the rest a click away; one kind: every one of them, oldest included
    const whole = milestonesAll || milestonesKind !== 'all';
    const shown = whole ? picked : picked.slice(0, 6);
    const FILTERS = [['all', 'All', list.length, ''], ['lifers', 'Lifers', counts.lifers, 'kind-lifer'], ['families', 'Families', counts.families, 'kind-species'],
      ['country', 'Countries', counts.country, 'kind-place']];
    box.innerHTML = '<div class="milestones-top"><h2 class="milestones-head">Milestones <span>' + num(list.length) + ' so far</span></h2>' +
      '<div class="milestone-filter" role="group" aria-label="Show milestones for">' + FILTERS.filter(([k, , n]) => k === 'all' || n).map(([k, label, n, cls]) =>
        '<button type="button" class="milestone-chip ' + cls + '" data-mkind="' + k + '" aria-pressed="' + (milestonesKind === k) + '">' + esc(label) + ' <span>' + num(n) + '</span></button>').join('') +
      '</div></div>' + nextUp(d) + '<ol class="milestone-list">' + shown.map(card).join('') + '</ol>' +
      (milestonesKind === 'all' && picked.length > 6 ? '<button type="button" class="text-button milestones-more">' + (milestonesAll ? 'Show the latest only' : 'Show all ' + num(picked.length)) + '</button>' : '');
    // New since the last visit? (Only for your own files, and not the first time: then everything would be "new")
    if (keepPlace) return;
    const news = $('#milestone-news');
    news.hidden = true;
    if (/^Sample/.test(label || '')) return;
    let seen = null;
    try { seen = JSON.parse(localStorage.getItem(MILESTONES_KEY) || 'null'); } catch (e) { seen = null; }
    const fresh = Array.isArray(seen) ? list.filter(m => !seen.includes(m.key)) : [];
    try { localStorage.setItem(MILESTONES_KEY, JSON.stringify(list.map(m => m.key))); } catch (e) { /* not remembered: fine */ }
    if (!fresh.length) return;
    news.innerHTML = '<svg class="milestone-star" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 2.5l2.9 6.1 6.6.8-4.9 4.6 1.3 6.6L12 17.3l-5.9 3.3 1.3-6.6-4.9-4.6 6.6-.8z"/></svg>' +
      '<span><strong>New since your last visit:</strong> ' + fresh.slice(0, 3).map(m => esc(m.title) + ', ' + esc(m.detail)).join('; ') +
      (fresh.length > 3 ? ' and ' + num(fresh.length - 3) + ' more' : '') + '.</span><button type="button" class="text-button" aria-label="Close">×</button>';
    news.hidden = false;
  }
  /** "Next up": how close you are to your next lifer and family milestones, with a bar for how far you've come. */
  function nextUp(d) {
    // All: both; Lifers or Families: just that one; Countries: none (there's no "next" country to count towards)
    const next = nextMilestones_(d.lifers).filter(m => milestonesKind === 'all' || m.kind === milestonesKind);
    if (!next.length) return '';
    const kind = { lifers: 'kind-lifer', families: 'kind-species' };
    return '<div class="milestone-next" aria-label="Next milestones">' + next.map(m => {
      const done = m.next > m.prev ? (m.have - m.prev) / (m.next - m.prev) : 0;
      return '<div class="milestone-next-card ' + kind[m.kind] + '"><span class="milestone-title">Next up</span>' +
        '<span class="milestone-detail"><strong>' + num(m.toGo) + '</strong> to go to ' + esc(m.title.replace(/^Your/, 'your')) + '</span>' +
        '<span class="milestone-bar" role="img" aria-label="' + num(m.have) + ' of ' + num(m.next) + '"><span style="width:' + (done * 100).toFixed(1) + '%"></span></span>' +
        '<span class="milestone-date">' + num(m.have) + ' so far</span></div>';
    }).join('') + '</div>';
  }
  $('#milestones').addEventListener('click', e => {
    if (!current) return;
    const chip = e.target.closest('[data-mkind]');
    if (chip) {                                    // a filter: just that kind (still newest first), from the latest few again
      milestonesKind = chip.dataset.mkind;
      milestonesAll = false;
      renderMilestones(current.d, current.label, true);
      redrawTrail();
      return;
    }
    if (!e.target.closest('.milestones-more')) return;
    milestonesAll = !milestonesAll;
    renderMilestones(current.d, current.label, true);
    redrawTrail();
  });
  $('#milestone-news').addEventListener('click', e => { if (e.target.closest('button')) { $('#milestone-news').hidden = true; redrawTrail(); } });

