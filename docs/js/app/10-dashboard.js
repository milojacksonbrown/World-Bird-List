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
    const newest = latestOuting_(o);                      // the same outing Your trips opens on
    const yearLifers = year ? d.lifers.filter(l => new Date(l.date).getFullYear() === year.year).length : 0;
    const KIND = { lifer: 'lifer', year: 'time', trip: 'place' };       // the top edge: what kind of thing each card is
    const card = (cls, label, body, attrs) => '<button type="button" class="glance-card ' + cls + ' kind-' + KIND[cls] + '" ' + attrs + '><span class="glance-label">' + esc(label) + '</span>' + body + '</button>';
    const cards = [];
    if (lifer) cards.push(card('lifer', 'Latest lifer', birdIcon(lifer.sci, lifer.familyLatin, lifer.order, 56) +
      '<span class="glance-main">' + esc(lifer.common) + '</span><span class="glance-sub">' + esc(date(lifer.date)) + (lifer.place ? ' · ' + esc(shortLoc(lifer.place)) : '') + '</span>',
      'data-sci="' + esc(lifer.sci) + '"'));
    // This year: species seen, how many were new for you, days out, and the year before at the same date
    const thisYear = year && year.year === new Date().getFullYear(), before = year && (o.years || []).find(y => y.year === year.year - 1);
    const today = new Date(), md = String(today.getMonth() + 1).padStart(2, '0') + '-' + String(today.getDate()).padStart(2, '0');
    const lastAtDate = thisYear && before ? yearSoFar_(before, md) : 0;
    if (year) cards.push(card('year', thisYear ? year.year + ' so far' : 'Your ' + year.year, '<span class="glance-big">' + num(year.species) + '</span><span class="glance-main">species seen' + (thisYear ? ' this year' : '') + '</span>' +
      '<span class="glance-sub">' + (yearLifers ? num(yearLifers) + ' of them new for you · ' : '') + num(year.days) + ' day' + (year.days === 1 ? '' : 's') + ' out</span>' +
      (thisYear && before ? '<span class="glance-sub glance-compare">' + (lastAtDate ? 'By this date in ' + before.year + ': ' + num(lastAtDate) + ' species' : 'None by this date in ' + before.year) + '</span>' : ''),
      'data-glance-go="' + year.from + '|' + year.to + '"'));
    const latest = newest && newest.trip, day = newest && newest.day;
    if (latest) cards.push(card('trip', 'Latest trip', '<span class="glance-main">' + esc(countryName(latest.country)) + '</span><span class="glance-sub">' + esc(rangeText(latest.from, latest.to)) + ' · ' + num(latest.species) + ' species</span>',
      'data-glance-go="' + latest.from + '|' + latest.to + '"'));
    else if (day) cards.push(card('trip', 'Latest day out', '<span class="glance-main">' + esc(shortDay(day.date)) + '</span><span class="glance-sub">' + num(day.species) + ' species</span>',
      'data-glance-go="' + day.date + '|' + day.date + '"'));
    box.innerHTML = cards.join('');
    box.hidden = false;
    renderHome();
  }

  // ---------- Home: three doors, one a group, each with its headline and what's new today ----------
  // The first screen once a list is loaded: Your birds (the count and the latest lifer), Go birding (your saved
  // places) and Play & share (today's four games, and your friends). A door opens its group's first section;
  // the buttons inside it go straight to the thing they name. Drawn again each time Home is opened, so today's
  // games are as they stand now.
  function renderHome() {
    const box = $('#home-doors');
    if (!box || !current) return;
    renderHomeStory();                          // December and January: your year in birds, as a story (92-year-story)
    const d = current.d, t = d.totals, lifer = d.lifers[0];
    const monthBefore = lifer && lifer.date ? new Date(lifer.date).getTime() - 30 * 86400000 : 0;
    const moreLifers = lifer ? d.lifers.slice(1).filter(l => l.date && new Date(l.date).getTime() >= monthBefore).length : 0;
    const link = href => $('#section-nav a[href="' + href + '"]');
    // A section's own badge, in its own colours (the count's red line, Test yourself's yellow bulb), whatever the door's colour
    const badge = href => { const a = link(href); return a ? a.querySelector('.nav-badge').outerHTML.replace('<span class="nav-badge"', '<span class="nav-badge" style="' + esc(a.getAttribute('style') || '') + '"') : ''; };
    const plural = (n, one, many) => num(n) + ' ' + (n === 1 ? one : many);
    // A door: its name (to the group, where you were last), what's new there (a small flag), and its headline
    // Its top edge follows the colour key: gold for Your birds (your lifers), purple for Play & share (today's games),
    // and green for Go birding: a small bend (green is "species" in the key), for the outdoors
    const KIND = { 'count-plate': 'kind-lifer', 'explore-plate': 'kind-species', 'quiz-plate': 'kind-time' };
    const door = (first, name, news, body, cls) => '<div class="home-door ' + KIND[first] + (cls ? ' ' + cls : '') + '" data-door="' + first + '">' +
      '<button type="button" class="home-door-go" data-door-group="' + first + '">' + badge('#' + first) + '<span class="home-door-name">' + esc(name) + '</span>' +
        (news ? '<span class="home-news">' + esc(news) + '</span>' : '') + '<span class="home-door-arrow" aria-hidden="true">→</span></button>' +
      body + '</div>';
    let places = [];
    try { places = JSON.parse(localStorage.getItem('lifelist.places')) || []; } catch (e) { places = []; }
    const fn = typeof friendsNews === 'function' ? friendsNews() : { friends: 0, fresh: 0, trips: 0, forMe: 0 };
    const friendNews = [fn.fresh && plural(fn.fresh, 'friend with new birds', 'friends with new birds'), fn.trips && plural(fn.trips, 'new trip', 'new trips'),
      fn.forMe && plural(fn.forMe, 'quiz for you', 'quizzes for you')].filter(Boolean);
    const unmatched = d.unmatched.length;
    $('#home-date').textContent = new Date().toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long' });
    box.innerHTML =
      door('count-plate', 'Your birds', '',
        '<div class="home-birds"><div class="home-figures"><span class="home-big">' + num(t.species) + '</span><span class="home-main">species</span>' +
          '<span class="home-sub">' + plural(t.families, 'family', 'families') + ' · ' + plural(t.countries, 'country', 'countries') + '</span>' +
          (unmatched ? '<button type="button" class="home-chip home-names" data-door-go="unmatched-plate">' + badge('#unmatched-plate') + '<span>Check ' + plural(unmatched, 'name', 'names') + '</span></button>' : '') +
        '</div>' +
        (lifer ? '<div class="home-lifer-col"><button type="button" class="home-lifer" data-home-sci="' + esc(lifer.sci) + '">' + birdIcon(lifer.sci, lifer.familyLatin, lifer.order, 132) +
          '<span class="home-chip-label">Latest lifer</span><span class="home-lifer-name">' + esc(lifer.common) + '</span>' +
          '<span class="home-sub">' + esc(date(lifer.date)) + '</span></button>' +
          // The others from the 30 days before it: a way on to Latest lifers
          (moreLifers ? '<button type="button" class="home-chip home-more-lifers" data-door-go="lifers-plate">+' + num(moreLifers) + ' more that month</button>' : '') + '</div>' : '') + '</div>', 'has-lifer') +
      door('explore-plate', 'Go birding', '',
        (places.length
          ? '<span class="home-big">' + num(places.length) + '</span><span class="home-main">saved place' + (places.length === 1 ? '' : 's') + '</span>' +
            '<span class="home-sub">See what\'s about, and what would be new for you</span>' +
            '<span class="home-chips">' + places.slice(0, 3).map(p => '<button type="button" class="home-chip" data-home-place="' + esc(p.key) + '">' + esc(p.name) + '</button>').join('') + '</span>'
          : '<span class="home-main">Where next?</span><span class="home-sub">See what\'s been seen anywhere in the world lately, and what would be new for you</span>') +
        '<span class="home-chips"><button type="button" class="home-chip" data-home-explore="find">🔍 Find birds</button>' +
          '<button type="button" class="home-chip" data-home-explore="near">📍 Around me</button>' +
          '<button type="button" class="home-chip" data-home-explore="plan">🗺️ Plan a trip</button></span>') +
      door('quiz-plate', 'Play & share', friendNews.join(' · '), '<div id="today-card" class="home-today"></div>' +
        '<button type="button" class="home-chip home-friends" data-door-go="friends-plate">' + badge('#friends-plate') +
          '<span>' + (fn.friends ? plural(fn.friends, 'friend', 'friends') + ': compare and challenge' : 'Share your list with friends') + '</span></button>');
    renderToday();
  }
  // ---------- A first-visit tour of Home: a pointer on each door in turn (and the tab bar on a phone), shown once ----------
  // Next or Skip; Escape skips; going anywhere else ends it. Remembered in this browser, so it's only ever seen once.
  const TOUR_KEY = 'lifelist.toured';
  let tourEnd = null;
  function homeTour() {
    try { if (localStorage.getItem(TOUR_KEY)) return; } catch (e) { return; }
    if (tourEnd || $('#home-plate').offsetParent === null) return;
    const dlg = $('#names-dialog');
    if (dlg && dlg.open) { dlg.addEventListener('close', () => setTimeout(homeTour, 400), { once: true }); return; }    // after Names to check
    const door = id => $('#home-doors [data-door="' + id + '"]');
    const steps = [
      { el: () => door('count-plate'), title: 'Your birds', text: 'Your count, your maps, your lifers and your trips.' },
      { el: () => door('explore-plate'), title: 'Go birding', text: 'See what\'s about anywhere in the world, and plan a trip.' },
      { el: () => door('quiz-plate'), title: 'Play & share', text: 'Today\'s four games, and your friends.' },
    ];
    if (matchMedia('(max-width: 759px)').matches) steps.push({ el: () => $('.tab-bar'), above: true, title: 'Getting around', text: 'These tabs bring you back to Home, or straight to a group, where you left off.' });
    else steps.push({ el: () => $('#home-plate h2'), title: 'Getting around', text: 'Inside a group, the buttons at the top move between its sections, and Home brings you back here.' });
    let k = 0;
    const clear = () => { document.querySelectorAll('.tour-tip').forEach(x => x.remove()); document.querySelectorAll('.tour-on').forEach(x => x.classList.remove('tour-on')); };
    tourEnd = () => { try { localStorage.setItem(TOUR_KEY, '1'); } catch (e) { /* shown again next time */ } clear(); document.removeEventListener('keydown', onKey); tourEnd = null; };
    const onKey = e => { if (e.key === 'Escape') tourEnd(); };
    document.addEventListener('keydown', onKey);
    const show = () => {
      clear();
      const st = steps[k], el = st.el();
      if (!el) { tourEnd(); return; }
      el.classList.add('tour-on');
      const tip = document.createElement('div');
      tip.className = 'tour-tip' + (st.above ? ' above' : '');
      tip.setAttribute('role', 'dialog');
      tip.setAttribute('aria-label', 'A quick tour, ' + (k + 1) + ' of ' + steps.length);
      tip.innerHTML = '<p><strong>' + esc(st.title) + '.</strong> ' + esc(st.text) + '</p><p class="tour-actions"><span class="tour-count">' + (k + 1) + ' of ' + steps.length + '</span>' +
        (k < steps.length - 1 ? '<button type="button" class="text-button" data-tour="skip">Skip</button>' : '') +
        '<button type="button" class="button small primary" data-tour="next">' + (k < steps.length - 1 ? 'Next' : 'Got it') + '</button></p>';
      el.append(tip);
      if (!st.above) el.scrollIntoView({ block: 'center', behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
      tip.querySelector('[data-tour="next"]').focus({ preventScroll: true });
    };
    document.addEventListener('click', function onClick(e) {
      const b = e.target.closest('[data-tour]');
      if (!tourEnd) { document.removeEventListener('click', onClick, true); return; }
      if (!b) return;
      e.preventDefault(); e.stopPropagation();
      if (b.dataset.tour === 'skip' || k === steps.length - 1) tourEnd(); else { k++; show(); }
    }, true);
    show();
  }
  /** Going anywhere but Home ends the tour (it isn't offered again). */
  function endHomeTour() { if (tourEnd) tourEnd(); }

  $('#home-doors').addEventListener('click', e => {
    const sci = e.target.closest('[data-home-sci]'), place = e.target.closest('[data-home-place]'), game = e.target.closest('[data-today]');
    const xp = e.target.closest('[data-home-explore]');
    if (sci) { openFactFile(sci.dataset.homeSci, sci); return; }
    if (place) {
      let p = null;
      try { p = (JSON.parse(localStorage.getItem('lifelist.places')) || []).find(x => x.key === place.dataset.homePlace); } catch (e) { p = null; }
      showSection('explore-plate', { push: true, scroll: true });
      chooseSubTab($('#explore-tabs'), 'find');
      if (p && p.spot) exploreHotspot(p.spot); else if (p) exploreGo(p.region);
      return;
    }
    if (xp) {
      showSection('explore-plate', { push: true, scroll: true });
      chooseSubTab($('#explore-tabs'), xp.dataset.homeExplore === 'plan' ? 'plan' : 'find');
      if (xp.dataset.homeExplore === 'near') $('#explore-near').click();
      else if (xp.dataset.homeExplore === 'find') $('#explore-search').focus({ preventScroll: true });
      return;
    }
    if (game) {
      showSection('quiz-plate', { push: true, scroll: true });
      chooseSubTab($('#games-tabs'), game.dataset.today);
      return;
    }
    if (e.target.closest('.tour-tip')) return;                 // the tour's own words: not a way through the door
    const direct = e.target.closest('[data-door-go]');
    if (direct) { showSection(direct.dataset.doorGo, { push: true, scroll: true }); return; }
    // The door's name, or anywhere else on it: its group, at the section you were last on there
    const door = e.target.closest('[data-door-group]') || (!e.target.closest('button, a') && e.target.closest('[data-door]'));
    if (door) showSection(groupStart(groupOf(door.dataset.doorGroup || door.dataset.door)), { push: true, scroll: true });
  });

  // ---------- Today: the daily games, each done or not yet, a press from playing ----------
  // The games that bring people back each day, on Home's Play & share door rather than left inside Test yourself
  // Each game's icon and colour, borrowed from its tile in Test yourself, so the two always match
  const gameTile = tab => $('#games-tab-' + tab);
  const gameIcon = tab => { const i = gameTile(tab) && gameTile(tab).querySelector('.fbox-icon'); return i ? i.outerHTML : ''; };
  const gameKind = tab => { const t = gameTile(tab); return t ? [...t.classList].filter(c => c.startsWith('kind-')).join(' ') : ''; };
  function renderToday() {
    const box = $('#today-card');
    if (!box) return;
    const day = isoDay_(new Date()), read = k => { try { return JSON.parse(localStorage.getItem(k)) || null; } catch (e) { return null; } };
    const quiz = read('lifelist.dailyQuiz'), fly = (read('lifelist.flywayDays') || {})[day], notes = (read('lifelist.notesDays') || {})[day], giss = (read('lifelist.gissDays') || {})[day];
    // Each game today: its result once finished (a score, or the time taken), with a tick; nothing at all until then
    const time = t => Math.floor((t || 0) / 60) + ':' + String(Math.round(t || 0) % 60).padStart(2, '0');
    const quizDone = quiz && quiz.scores && quiz.scores[day] !== undefined;
    const games = [
      { tab: 'quiz', name: 'Quiz', done: quizDone, result: quizDone ? quiz.scores[day] + '/10' : '' },
      { tab: 'flyway', name: 'Flyway', done: !!(fly && fly.done), gaveUp: !!(fly && fly.gaveUp), result: fly && fly.done ? time(fly.seconds) : '' },
      { tab: 'notes', name: 'Field notes', done: !!(notes && notes.done), gaveUp: !!(notes && notes.gaveUp), result: notes && notes.done ? time(notes.seconds) : '' },
      { tab: 'shapes', name: 'GISS', done: !!(giss && giss.done), result: giss && giss.done ? giss.score + '/30' : '' },
    ];
    const said = g => !g.done ? '' : g.gaveUp ? 'gave up' : g.result + ' ✓';
    const left = games.filter(g => !g.done).length;
    // The same on Test yourself's tiles
    games.forEach(g => {
      const tile = $('#games-tab-' + g.tab);
      if (!tile) return;
      let flag = tile.querySelector('.game-today');
      if (!flag) { flag = document.createElement('span'); flag.className = 'game-today'; tile.append(flag); }
      flag.textContent = g.done ? 'Today: ' + said(g) : '';
      flag.hidden = !g.done;
      flag.classList.toggle('played', g.done && !g.gaveUp);
    });
    box.innerHTML = '<span class="home-big">' + num(4 - left) + ' of 4</span><span class="home-main">of today\'s games played</span>' +
      '<span class="home-sub">' + (left ? 'New ones each day' : 'All four played: new ones tomorrow') + '</span>' +
      '<span class="today-games">' + games.map(g =>
        '<button type="button" class="today-game ' + gameKind(g.tab) + (g.done && !g.gaveUp ? ' played' : g.done ? ' gave-up' : '') + '" data-today="' + g.tab + '"' +
          ' aria-label="' + esc(g.name + (g.done ? ': ' + (g.gaveUp ? 'gave up' : g.result + ', done') : ': not played yet')) + '">' + gameIcon(g.tab) +
          '<span class="today-name">' + esc(g.name) + '</span>' + (g.done ? '<span class="today-state">' + esc(said(g)) + '</span>' : '') + '</button>').join('') + '</span>';
  }
  $('#glance').addEventListener('click', e => {
    const c = e.target.closest('.glance-card');
    if (!c) return;
    if (c.dataset.sci) { openFactFile(c.dataset.sci, c); return; }
    if (c.dataset.glanceGo) {                       // the year or the trip, in Your trips
      const [from, to] = c.dataset.glanceGo.split('|');
      showDayOut(from, to);
      goToSection($('#day-plate'));
    }
  });

  // ---------- On this day: your days out and lifers on today's date in earlier years ----------
  function renderOnThisDay(d) {
    const box = $('#on-this-day'), t = onThisDay_(d.lifers, (d.outings && d.outings.days) || [], new Date());
    box.hidden = !t.days.length && !t.lifers.length;
    if (box.hidden) { box.innerHTML = ''; return; }
    const [m, dd] = t.md.split('-').map(Number), when = new Date(2000, m - 1, dd).toLocaleDateString('en-GB', { day: 'numeric', month: 'long' });
    const yearsAgo = y => { const n = new Date().getFullYear() - y; return n === 1 ? 'a year ago' : n + ' years ago'; };
    box.innerHTML = '<h3 id="on-this-day-title">' + (t.soon ? 'Coming up: ' + esc(when) : 'On this day, ' + esc(when)) + '</h3>' +
      (t.days.length ? '<ul class="otd-days">' + t.days.map(x => '<li><button type="button" class="text-button" data-otd-day="' + x.date + '">' + esc(date(new Date(x.date + 'T12:00:00'))) + '</button> ' +
        '<span>' + yearsAgo(Number(x.date.slice(0, 4))) + (x.country ? ', in ' + esc(countryName(x.country)) : '') + ': ' + num(x.species) + ' species</span></li>').join('') + '</ul>' : '') +
      (t.lifers.length ? '<p class="otd-lifers-head">Lifers on this date:</p><ul class="otd-lifers">' + t.lifers.map(l => { const sp = checklist.species[l.i];
        return '<li>' + birdIcon(sp.sci, sp.family, sp.order, 36) + '<span>' + birdButton(sp.sci, esc(sp.common)) + '<span class="since-when">' + l.date.getFullYear() + '</span></span></li>'; }).join('') + '</ul>' : '') +
      (t.days.length ? '<p class="ai-note">A date opens that day in Your trips.</p>' : '');
  }
  $('#on-this-day').addEventListener('click', e => {
    const b = e.target.closest('[data-otd-day]');
    if (b) { showDayOut(b.dataset.otdDay, b.dataset.otdDay); goToSection($('#day-plate')); }
  });

  // ---------- Your year in birds: a year's highlights, with its card made by Your trips ----------
  let yibYear = null;
  function renderYearInBirds(d) {
    const box = $('#year-in-birds'), years = ((d.outings && d.outings.years) || []).map(y => y.year);
    if (!years.length) { box.innerHTML = '<p class="ai-note">No dated days out in this file yet.</p>'; return; }
    if (!years.includes(yibYear)) yibYear = years[0];
    const y = yearInBirds_(d, yibYear, checklist), MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
    const bird = l => { const sp = checklist.species[l.i]; return birdButton(sp.sci, esc(sp.common)); };
    const day = s => esc(date(new Date(s + 'T12:00:00')));
    const row = (label, html) => html ? '<div><dt>' + esc(label) + '</dt><dd>' + html + '</dd></div>' : '';
    box.innerHTML = '<div class="yib-head"><h3 id="year-in-birds-title">Your year in birds</h3>' +
      '<label class="yib-pick"><span class="visually-hidden">Year</span><select data-yib-year>' + years.map(v => '<option' + (v === yibYear ? ' selected' : '') + '>' + v + '</option>').join('') + '</select></label></div>' +
      '<p class="yib-totals"><strong>' + num(y.species) + '</strong> species · <strong>' + num(y.lifers) + '</strong> lifers · <strong>' + num(y.days) + '</strong> days out · <strong>' +
        num(y.lists) + '</strong> checklists' + (y.countries.length ? ' · <strong>' + num(y.countries.length) + '</strong> countr' + (y.countries.length === 1 ? 'y' : 'ies') : '') + '</p>' +
      '<dl class="yib-list">' +
        row('Best day', y.bestDay && '<button type="button" class="text-button" data-yib-day="' + y.bestDay.date + '">' + day(y.bestDay.date) + '</button>, ' + num(y.bestDay.species) + ' species' +
          (y.bestDay.country ? ' in ' + esc(countryName(y.bestDay.country)) : '')) +
        row('Best trip', y.bestTrip && '<button type="button" class="text-button" data-yib-trip="' + y.bestTrip.from + '|' + y.bestTrip.to + '">' + esc(countryName(y.bestTrip.country)) + ', ' +
          esc(rangeText(y.bestTrip.from, y.bestTrip.to)) + '</button>, ' + num(y.bestTrip.species) + ' species') +
        row('Rarest lifer', y.rarest && bird(y.rarest) + ' · ' + esc(IUCN_NAMES_[y.rarest.status] || 'Least Concern') + ', ' + day(y.rarest.date)) +
        row('First lifer', y.first && bird(y.first) + ' · ' + esc(date(y.first.date))) +
        row('Latest lifer', y.last && y.last !== y.first && bird(y.last) + ' · ' + esc(date(y.last.date))) +
        row('Best month', y.busiest && esc(MONTHS[y.busiest.month]) + ', ' + num(y.busiest.n) + ' lifer' + (y.busiest.n === 1 ? '' : 's')) +
        row('Countries', y.countries.length && esc(y.countries.map(countryName).join(', '))) +
      '</dl>' +
      '<p><button type="button" class="button small primary" data-yib-story="' + yibYear + '">▶ Play ' + yibYear + ' as a story</button> ' +
        '<button type="button" class="button small" data-yib-card="' + yibYear + '-01-01|' + yibYear + '-12-31">Make a card of ' + yibYear + '</button> ' +
        '<span class="ai-note">Opens the year in Your trips: its route, sticker wall and a card to save or share.</span></p>';
  }
  $('#year-in-birds').addEventListener('change', e => { if (e.target.matches('[data-yib-year]')) { yibYear = Number(e.target.value); renderYearInBirds(current.d); renderCalendar(current.d); } });

  // ---------- A year of days out as a calendar: a row per month, a square per day, darker for more species ----------
  // The same year as Year in birds. A square opens that day in Your trips; the busiest days are buttons too
  // (for keyboards and screen readers, which get the calendar as one described picture).
  const MONTH_ABBR = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  function renderCalendar(d) {
    const box = $('#years-calendar'), years = ((d.outings && d.outings.years) || []).map(y => y.year);
    if (!years.length) { box.innerHTML = '<p class="ai-note">No dated days out in this file yet.</p>'; return; }
    if (!years.includes(yibYear)) yibYear = years[0];
    const c = calendarOf_((d.outings && d.outings.days) || [], yibYear), day = s => date(new Date(s + 'T12:00:00'));
    box.innerHTML = '<div class="yib-head"><h3>Days out in ' + yibYear + '</h3>' +
      '<label class="yib-pick"><span class="visually-hidden">Year</span><select data-cal-year>' + years.map(v => '<option' + (v === yibYear ? ' selected' : '') + '>' + v + '</option>').join('') + '</select></label></div>' +
      '<p class="yib-totals"><strong>' + num(c.daysOut) + '</strong> days out' + (c.max ? ' · the most species in a day: <strong>' + num(c.max) + '</strong>' : '') + '</p>' +
      '<div class="cal-wrap"><div class="cal" role="img" aria-label="Calendar of ' + yibYear + ': ' + num(c.daysOut) + ' days out' + (c.top[0] ? ', the busiest ' + esc(day(c.top[0].date)) + ' with ' + num(c.top[0].species) + ' species' : '') + '.">' +
        c.months.map((m, k) => '<div class="cal-row"><span class="cal-m">' + MONTH_ABBR[k] + '</span>' + m.map(x =>
          '<span class="cal-d l' + x.level + '"' + (x.level ? ' data-cal-day="' + x.date + '" title="' + esc(day(x.date)) + ': ' + num(x.species) + ' species"' : ' title="' + esc(day(x.date)) + '"') + '></span>').join('') + '</div>').join('') +
      '</div></div>' +
      '<p class="cal-key" aria-hidden="true">Fewer <span class="cal-d l1"></span><span class="cal-d l2"></span><span class="cal-d l3"></span><span class="cal-d l4"></span> more species</p>' +
      (c.top.length ? '<p class="cal-top">Busiest days: ' + c.top.map(x => '<button type="button" class="text-button" data-cal-day="' + x.date + '">' + esc(day(x.date)) + '</button> (' + num(x.species) + ')').join(', ') + '</p>' : '') +
      '<p class="ai-note">Each square is a day; a coloured one opens that day in Your trips.</p>';
  }
  $('#years-calendar').addEventListener('change', e => { if (e.target.matches('[data-cal-year]')) { yibYear = Number(e.target.value); renderCalendar(current.d); renderYearInBirds(current.d); } });
  $('#years-calendar').addEventListener('click', e => {
    const c = e.target.closest('[data-cal-day]');
    if (c) { showDayOut(c.dataset.calDay, c.dataset.calDay); goToSection($('#day-plate')); }
  });
  $('#year-in-birds').addEventListener('click', e => {
    const b = e.target.closest('[data-yib-day], [data-yib-trip], [data-yib-card]');
    if (!b) return;
    const [from, to] = (b.dataset.yibDay ? b.dataset.yibDay + '|' + b.dataset.yibDay : b.dataset.yibTrip || b.dataset.yibCard).split('|');
    showDayOut(from, to);
    goToSection($('#day-plate'));
  });

  // ---------- The count's cards: a way into a section, or a list just below them ----------
  const GAPS_FIRST = 24;
  let countList = '', gapsAll = false, famsAll = false;
  function renderCountDetail() {
    const box = $('#count-detail');
    document.querySelectorAll('#stats [data-stat^="list:"]').forEach(b => b.setAttribute('aria-expanded', String(b.dataset.stat === 'list:' + countList)));
    box.hidden = !countList || !current;
    if (box.hidden) { box.innerHTML = ''; redrawTrail(); return; }
    const d = current.d;
    if (countList === 'threatened') {
      const RANK = { CR: 0, EN: 1, VU: 2 };
      const list = d.lifers.map(l => ({ l, sp: checklist.species[l.i] })).filter(x => THREATENED_.test(x.sp.iucn))
        .sort((a, b) => RANK[a.sp.iucn.slice(0, 2)] - RANK[b.sp.iucn.slice(0, 2)] || a.sp.common.localeCompare(b.sp.common));
      box.innerHTML = '<h3>Your threatened species</h3><p class="ai-note">The ' + num(list.length) + ' birds you\'ve seen that the IUCN Red List lists as Vulnerable, Endangered or Critically Endangered, the most threatened first.</p>' +
        '<ul class="threat-list">' + list.map(({ l, sp }) => '<li>' + birdIcon(sp.sci, sp.family, sp.order, 40) + '<span>' + birdButton(sp.sci, esc(sp.common)) +
          '<span class="threat-status">' + esc(IUCN_NAMES_[sp.iucn.slice(0, 2)] || sp.iucn) + ' · first seen ' + esc(date(l.date)) + '</span></span></li>').join('') + '</ul>';
    } else {
      // Families: two tabs, the ones you've seen (how complete each collection is) and the ones you haven't
      const mine = new Set(Object.keys((d.stats && d.stats.countries) || {}).map(cc => countries && countries.byCode[cc] && countries.byCode[cc].region).filter(Boolean));
      const gaps = familyGaps_(d.lifers, checklist, mine), near = gaps.filter(g => g.near.length).length;
      const have = familyProgress_(d.lifers, checklist), complete = have.filter(f => f.seen === f.total).length;
      const shown = gapsAll ? gaps : gaps.slice(0, GAPS_FIRST), shownHave = famsAll ? have : have.slice(0, GAPS_FIRST);
      box.innerHTML = '<div class="sub-tabs" role="tablist" aria-label="Families" data-remember="lifelist.tab.families">' +
          '<button type="button" role="tab" id="fam-tab-have" data-tab="have" aria-controls="fam-have">Your families <span class="tab-count">' + num(have.length) + '</span></button>' +
          '<button type="button" role="tab" id="fam-tab-gaps" data-tab="gaps" aria-controls="fam-gaps">Not seen yet <span class="tab-count">' + num(gaps.length) + '</span></button>' +
          '<button type="button" role="tab" id="fam-tab-wheel" data-tab="wheel" aria-controls="fam-wheel">Bird wheel</button></div>' +
        '<div id="fam-have" role="tabpanel" aria-labelledby="fam-tab-have"><h3>Your family collections</h3>' +
          '<p class="ai-note">How much of each family you\'ve seen, the closest to complete first' + (complete ? ': ' + num(complete) + ' complete' : '') + '. Open one for the birds you\'re missing.</p>' +
          '<ul class="fam-list">' + shownHave.map(f => '<li><details data-fam="' + esc(f.family) + '"><summary><span class="fam-name">' + esc(f.familyEn) + ' <i>' + esc(f.family) + '</i></span>' +
            '<span class="fam-bar" role="img" aria-label="' + num(f.seen) + ' of ' + num(f.total) + '"><span style="width:' + (f.seen / f.total * 100).toFixed(1) + '%"></span></span>' +
            '<span class="fam-n">' + num(f.seen) + ' of ' + num(f.total) + (f.seen === f.total ? ' ✓' : '') + '</span></summary><div class="fam-missing"></div></details></li>').join('') + '</ul>' +
          (have.length > GAPS_FIRST ? '<p class="count-detail-more"><button type="button" class="text-button" data-fams-all>' + (famsAll ? 'Show fewer' : 'Show all ' + num(have.length)) + '</button></p>' : '') + '</div>' +
        '<div id="fam-gaps" role="tabpanel" aria-labelledby="fam-tab-gaps"><h3>Families you haven\'t seen yet <span class="ai-note">' + num(gaps.length) + ' of ' + num(d.totals.worldFamilies) + '</span></h3>' +
        '<p class="ai-note">' + (near ? num(near) + ' of them live in parts of the world you\'ve already birded (marked), so they\'re the nearest to find; they come first, biggest families first. ' : '') +
        'Each has an example: its most widespread bird.</p>' +
        '<ul class="gap-list">' + shown.map(g => { const sp = checklist.species[g.example];
          return '<li>' + birdIcon(sp.sci, sp.family, sp.order, 40) + '<span><span class="gap-name">' + esc(g.familyEn) + ' <i>' + esc(g.family) + '</i>' +
            (g.near.length ? '<span class="gap-near">Where you\'ve birded</span>' : '') + '</span>' +
            '<span class="gap-where">' + num(g.species) + ' species · ' + esc(g.regions.join(', ') || 'Worldwide') + ' · e.g. ' + birdButton(sp.sci, esc(sp.common)) + '</span></span></li>'; }).join('') + '</ul>' +
        (gaps.length > GAPS_FIRST ? '<p class="count-detail-more"><button type="button" class="text-button" data-gaps-all>' + (gapsAll ? 'Show fewer' : 'Show all ' + num(gaps.length)) + '</button></p>' : '') + '</div>' +
        // The bird wheel: every family, as the family tree arranges them (app.js: 67-wheel), drawn when its tab is chosen
        '<div id="fam-wheel" role="tabpanel" aria-labelledby="fam-tab-wheel"><h3>The bird wheel</h3><div id="bird-wheel" class="bird-wheel"></div></div>';
      box.querySelector('.sub-tabs').addEventListener('subtab', e => { if (e.detail === 'wheel') drawWheel(); });
      restoreSubTab(box.querySelector('.sub-tabs'));
    }
    redrawTrail();
  }
  $('#stats').addEventListener('click', e => {
    const b = e.target.closest('[data-stat]');
    if (!b) return;
    const [kind, what] = b.dataset.stat.split(':');
    if (kind === 'go') { goToSection($('#' + what)); return; }
    countList = countList === what ? '' : what;
    gapsAll = false;
    renderCountDetail();
  });
  $('#count-detail').addEventListener('click', e => {
    if (e.target.closest('[data-gaps-all]')) { gapsAll = !gapsAll; renderCountDetail(); }
    if (e.target.closest('[data-fams-all]')) { famsAll = !famsAll; renderCountDetail(); }
  });
  // A family opened: the birds in it you haven't seen, drawn only then (the biggest families have hundreds)
  $('#count-detail').addEventListener('toggle', e => {
    const det = e.target;
    if (!det.matches || !det.matches('details[data-fam]') || !det.open || det.dataset.drawn) return;
    det.dataset.drawn = '1';
    const f = familyProgress_(current.d.lifers, checklist).find(x => x.family === det.dataset.fam);
    const MAX = 60, list = f ? f.missing : [];
    det.querySelector('.fam-missing').innerHTML = list.length
      ? '<p class="ai-note">Not seen yet:</p><ul class="fam-missing-list">' + list.slice(0, MAX).map(i => { const sp = checklist.species[i]; return '<li>' + birdButton(sp.sci, esc(sp.common)) + '</li>'; }).join('') + '</ul>' +
        (list.length > MAX ? '<p class="ai-note">And ' + num(list.length - MAX) + ' more.</p>' : '')
      : '<p class="ai-note">You\'ve seen every one. A complete family!</p>';
    redrawTrail();
  }, true);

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
      return '<span class="icon sticker" data-shape="' + esc(shape) + '" data-size="' + size + '"><img src="' + esc(st.thumb) + '" data-full="' + esc(st.full) +
        '" width="' + size + '" height="' + size + '" alt="" loading="lazy" decoding="async"></span>';
    }
    return '<span class="icon" title="' + esc(SHAPES[shape].label) + '">' + birdIconSvg_(shape, size) + '</span>';
  }
  // ---------- Stickers shown big, made sharp ----------
  // A sticker starts as the small thumbnail kept with the site (96 px: it shows at once, and without signal). Where one
  // is drawn big (72 px or more, and more pixels than the thumbnail has on this screen), the full-size sticker is fetched
  // as it comes into view and takes its place once loaded, so it's never blank. Small ones (lists, sticker walls) stay
  // thumbnails, so a wall of eighty birds doesn't fetch eighty big pictures on a phone.
  const SHARP_MIN = 72, THUMB_PX = 96;
  const sharpen = img => {
    const want = img.clientWidth;
    if (!img.dataset.full || img.classList.contains('sharp') || want < SHARP_MIN || want * (window.devicePixelRatio || 1) <= THUMB_PX * 1.15) return;
    const big = new Image(), full = img.dataset.full;
    img.classList.add('sharp');
    big.decoding = 'async';
    big.onload = () => { if (img.isConnected) img.src = full; };
    big.src = full;
  };
  const sharpSeen = 'IntersectionObserver' in window
    ? new IntersectionObserver(es => es.forEach(e => { if (e.isIntersecting && e.target.clientWidth) { sharpSeen.unobserve(e.target); sharpen(e.target); } }), { rootMargin: '200px' }) : null;
  const sharpWatch = root => root.querySelectorAll && root.querySelectorAll('img[data-full]:not(.sharp)').forEach(img => (sharpSeen ? sharpSeen.observe(img) : sharpen(img)));
  if ('MutationObserver' in window) new MutationObserver(ms => ms.forEach(m => m.addedNodes.forEach(n => { if (n.nodeType === 1) { if (n.matches('img[data-full]')) sharpWatch(n.parentNode); else sharpWatch(n); } }))).observe(document.body, { childList: true, subtree: true });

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
    if (!next.length && milestonesKind !== 'all') return '';
    const kind = { lifers: 'kind-lifer', families: 'kind-species' };
    return '<div class="milestone-next" aria-label="Next milestones">' + (milestonesKind === 'all' ? goalCard(d) : '') + next.map(m => {
      const done = m.next > m.prev ? (m.have - m.prev) / (m.next - m.prev) : 0;
      return '<div class="milestone-next-card ' + kind[m.kind] + '"><span class="milestone-title">Next up</span>' +
        '<span class="milestone-detail"><strong>' + num(m.toGo) + '</strong> to go to ' + esc(m.title.replace(/^Your/, 'your')) + '</span>' +
        '<span class="milestone-bar" role="img" aria-label="' + num(m.have) + ' of ' + num(m.next) + '"><span style="width:' + (done * 100).toFixed(1) + '%"></span></span>' +
        '<span class="milestone-date">' + num(m.have) + ' so far</span></div>';
    }).join('') + '</div>';
  }
  // ---------- A goal for the year: new lifers, or species seen, by 31 December ----------
  const GOAL_KEY = 'lifelist.goal';
  const readGoal = () => { try { return JSON.parse(localStorage.getItem(GOAL_KEY)) || null; } catch (e) { return null; } };
  let goalEditing = false;
  function goalHave(d, kind) {
    const y = new Date().getFullYear();
    if (kind === 'lifers') return d.lifers.filter(l => l.date && l.date.getFullYear() === y).length;
    const yr = ((d.outings && d.outings.years) || []).find(x => x.year === y);
    return yr ? yr.species : 0;
  }
  function goalCard(d) {
    const y = new Date().getFullYear(), g = readGoal(), live = g && g.year === y && !goalEditing;
    const what = k => (k === 'lifers' ? 'new lifers' : 'species seen');
    if (!live) {
      return '<form class="milestone-next-card goal-card kind-time" data-goal-form><span class="milestone-title">A goal for ' + y + '</span>' +
        '<span class="goal-set"><input type="number" min="1" max="11000" step="1" required aria-label="How many" value="' + (g && g.n ? g.n : '') + '" placeholder="e.g. 700">' +
        '<select aria-label="Of what"><option value="species"' + (g && g.kind === 'species' ? ' selected' : '') + '>species seen this year</option>' +
        '<option value="lifers"' + (g && g.kind === 'lifers' ? ' selected' : '') + '>new lifers this year</option></select></span>' +
        '<span class="goal-buttons"><button type="submit" class="button small">Set the goal</button>' + (goalEditing ? ' <button type="button" class="text-button" data-goal-cancel>Cancel</button>' : '') + '</span></form>';
    }
    const have = goalHave(d, g.kind), p = goalProgress_(have, g.n, new Date());
    const pace = p.done ? 'Done: you\'ve reached it!' : p.ahead >= 0 ? num(p.ahead) + ' ahead of an even pace' : num(-p.ahead) + ' behind an even pace';
    return '<div class="milestone-next-card goal-card kind-time"><span class="milestone-title">Your ' + y + ' goal</span>' +
      '<span class="milestone-detail"><strong>' + num(g.n) + '</strong> ' + what(g.kind) + (p.done ? '' : ': <strong>' + num(p.toGo) + '</strong> to go') + '</span>' +
      '<span class="milestone-bar" role="img" aria-label="' + num(have) + ' of ' + num(g.n) + '"><span style="width:' + Math.min(100, have / g.n * 100).toFixed(1) + '%"></span></span>' +
      '<span class="milestone-date">' + num(have) + ' so far · ' + esc(pace) + (p.done || !p.daysLeft ? '' : ' · about ' + p.perWeek + ' a week for the ' + num(p.daysLeft) + ' days left') + '</span>' +
      '<span class="goal-buttons"><button type="button" class="text-button" data-goal-edit>Change</button> <button type="button" class="text-button" data-goal-clear>Clear</button></span></div>';
  }
  $('#milestones').addEventListener('submit', e => {
    const f = e.target.closest('[data-goal-form]');
    if (!f) return;
    e.preventDefault();
    const n = Math.round(Number(f.querySelector('input').value));
    if (!(n > 0)) return;
    try { localStorage.setItem(GOAL_KEY, JSON.stringify({ year: new Date().getFullYear(), kind: f.querySelector('select').value, n })); } catch (err) { /* not kept */ }
    goalEditing = false;
    renderMilestones(current.d, current.label, true);
  });

  $('#milestones').addEventListener('click', e => {
    if (!current) return;
    if (e.target.closest('[data-goal-edit]')) { goalEditing = true; renderMilestones(current.d, current.label, true); return; }
    if (e.target.closest('[data-goal-cancel]')) { goalEditing = false; renderMilestones(current.d, current.label, true); return; }
    if (e.target.closest('[data-goal-clear]')) { try { localStorage.removeItem(GOAL_KEY); } catch (err) { /* */ } renderMilestones(current.d, current.label, true); return; }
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

